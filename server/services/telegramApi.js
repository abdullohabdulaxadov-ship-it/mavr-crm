// Telegram Bot API bilan ishlashning umumiy qatlami (@Mavroy_bot — CRM ichidagi ko'p rolli bot).
//
// Kutubxona ishlatilmaydi: loyihaning qolgan qismi kabi oddiy `fetch`. Modul faqat "quvur" —
// u CRM ma'lumotlari haqida hech narsa bilmaydi, faqat xabar yuboradi va Telegram cheklovlarini
// hisobga oladi.
//
// Cheklovlar (Telegram hujjati): bitta suhbatga sekundiga ~1 xabar, guruhga daqiqasiga ~20,
// umumiy ~30/sek. Shu sabab barcha chiquvchi xabarlar NAVBAT orqali yuboriladi: har suhbat
// uchun alohida oraliq, umumiy oqim uchun ham oraliq. 429 kelsa `retry_after` kutiladi,
// 5xx qayta urilinadi, 4xx (bloklangan, chat topilmadi) qayta urinilmaydi — bunday chat
// «yetib bo'lmaydigan» deb belgilanadi va chaqiruvchiga xabar qilinadi.
//
// .env: TELEGRAM_BOT_TOKEN (majburiy), TELEGRAM_BOT_WEBHOOK_SECRET (webhook sarlavhasi uchun).

// Sinovda soxta Telegram serveriga yo'naltirish uchun TELEGRAM_API_BASE ishlatiladi
const apiBase = () => String(process.env.TELEGRAM_API_BASE || 'https://api.telegram.org').replace(/\/+$/, '');
const { timingSafeEqual } = require('node:crypto');

// Navbat oraliqlari (millisekund)
const GLOBAL_GAP_MS = 40;        // umumiy oqim: ~25 xabar/sek
const PRIVATE_GAP_MS = 1100;     // bitta shaxsiy suhbat: ~1 xabar/sek
const GROUP_GAP_MS = 3100;       // guruh: ~20 xabar/daqiqa
const MAX_ATTEMPTS = 3;
const TEXT_LIMIT = 4096;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function config() {
    return {
        token: String(process.env.TELEGRAM_BOT_TOKEN || '').trim(),
        webhookSecret: String(process.env.TELEGRAM_BOT_WEBHOOK_SECRET || '').trim(),
    };
}

function isConfigured() {
    return Boolean(config().token);
}

class TelegramError extends Error {
    constructor(message, status, description, retryAfter = 0) {
        super(message);
        this.status = status;
        this.description = description;
        this.retryAfter = retryAfter;
        // Bloklangan, o'chirilgan yoki topilmagan suhbat — qayta urinishdan foyda yo'q
        this.unreachable = status === 403 || /chat not found|user is deactivated|bot was blocked/i.test(description || '');
    }
}

// Telegram metodini chaqiradi. Navbatdan tashqari (getMe, setWebhook kabi boshqaruv
// chaqiruvlari) to'g'ridan-to'g'ri ishlatiladi; xabar yuborish uchun `send*` funksiyalari bor.
async function call(method, payload = {}, options = {}) {
    const { token } = config();
    if (!token) throw new TelegramError('TELEGRAM_BOT_TOKEN sozlanmagan', 0, 'not_configured');
    const attempts = options.attempts || MAX_ATTEMPTS;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        let res;
        let data;
        try {
            res = await fetch(`${apiBase()}/bot${token}/${method}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(payload),
                signal: AbortSignal.timeout(options.timeoutMs || 20000),
            });
            data = await res.json().catch(() => ({}));
        } catch (err) {
            if (attempt === attempts) throw new TelegramError(`Telegram bilan aloqa yo'q: ${err.message}`, 0, 'network');
            await sleep(500 * attempt);
            continue;
        }
        if (data?.ok) return data.result;

        const retryAfter = Number(data?.parameters?.retry_after) || 0;
        const err = new TelegramError(`${method}: ${data?.description || res.status}`, res.status, data?.description || '', retryAfter);
        if (res.status === 429) {
            if (attempt === attempts) throw err;
            await sleep((retryAfter || 2 * attempt) * 1000);
            continue;
        }
        if (res.status >= 500) {
            if (attempt === attempts) throw err;
            await sleep(1000 * attempt);
            continue;
        }
        throw err;   // 4xx — qayta urinilmaydi
    }
    throw new TelegramError(`${method}: urinishlar tugadi`, 0, 'retries_exhausted');
}

// Yuborish funksiyalari Telegram'ni shu havola orqali chaqiradi — sinovda almashtirish uchun
const transport = { call };

// ── Chiquvchi navbat ────────────────────────────────────────────────────────
// Har bir suhbat o'z zanjirida ketma-ket yuboriladi, umumiy oqim ham tekislanadi.
const chatQueues = new Map();   // chatId -> { chain: Promise, lastAt: number }
let globalNextAt = 0;

function isGroupChat(chatId) {
    return String(chatId).startsWith('-');
}

async function waitTurn(chatId) {
    const now = Date.now();
    const gap = isGroupChat(chatId) ? GROUP_GAP_MS : PRIVATE_GAP_MS;
    const q = chatQueues.get(String(chatId)) || { lastAt: 0 };
    const at = Math.max(now, q.lastAt + gap, globalNextAt);
    q.lastAt = at;
    chatQueues.set(String(chatId), q);
    globalNextAt = at + GLOBAL_GAP_MS;
    if (at > now) await sleep(at - now);
}

// Navbat yozuvlari cheksiz o'smasin — bir soatdan beri tegilmaganlari tozalanadi
function sweepQueues() {
    const chegara = Date.now() - 60 * 60 * 1000;
    for (const [key, q] of chatQueues) if (q.lastAt < chegara) chatQueues.delete(key);
}

function enqueue(chatId, task) {
    const key = String(chatId);
    const q = chatQueues.get(key) || { lastAt: 0 };
    chatQueues.set(key, q);
    const chain = (q.chain || Promise.resolve()).then(async () => {
        await waitTurn(key);
        return task();
    }, async () => {
        await waitTurn(key);
        return task();
    });
    q.chain = chain.catch(() => {});
    if (chatQueues.size > 500) sweepQueues();
    return chain;
}

// ── Matn va tugmalar ────────────────────────────────────────────────────────
function escapeHtml(text) {
    return String(text ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

// 4096 belgidan uzun xabar bo'laklarga bo'linadi — bo'linish joyi imkon qadar qator oxiri
function splitText(text, limit = TEXT_LIMIT) {
    const parts = [];
    let rest = String(text ?? '');
    while (rest.length > limit) {
        let cut = rest.lastIndexOf('\n', limit);
        if (cut < limit * 0.5) cut = limit;
        parts.push(rest.slice(0, cut));
        rest = rest.slice(cut).replace(/^\n/, '');
    }
    if (rest) parts.push(rest);
    return parts.length ? parts : [''];
}

const inlineKeyboard = rows => ({ inline_keyboard: rows });
const replyKeyboard = (rows, options = {}) => ({
    keyboard: rows, resize_keyboard: true, is_persistent: true, ...options,
});
const removeKeyboard = () => ({ remove_keyboard: true });
const contactButton = text => replyKeyboard([[{ text, request_contact: true }]], { one_time_keyboard: true });

// ── Yuborish ────────────────────────────────────────────────────────────────
// Xato chaqiruvchiga qaytariladi (ko'pincha u faqat loglaydi), lekin `unreachable`
// bayrog'i bilan — bloklangan foydalanuvchini o'chirib qo'yish uchun.
async function sendMessage(chatId, text, extra = {}) {
    const parts = splitText(text);
    let last = null;
    for (let i = 0; i < parts.length; i++) {
        const payload = {
            chat_id: chatId,
            text: parts[i],
            parse_mode: 'HTML',
            link_preview_options: { is_disabled: true },
            ...(i === parts.length - 1 ? extra : {}),
        };
        last = await enqueue(chatId, () => transport.call('sendMessage', payload));
    }
    // O'quvchi/ota-onaga yuborilgan xabar CRM tarixiga (D-O2l) — xato yuborishga ta'sir qilmaydi
    try { setImmediate(() => require('./studentMessageLog').logTelegram(chatId, text, true, 'Bot')); } catch { /* ixtiyoriy */ }
    return last;
}

function editMessageText(chatId, messageId, text, extra = {}) {
    return enqueue(chatId, () => transport.call('editMessageText', {
        chat_id: chatId, message_id: messageId, text: splitText(text)[0],
        parse_mode: 'HTML', link_preview_options: { is_disabled: true }, ...extra,
    }));
}

function deleteMessage(chatId, messageId) {
    return enqueue(chatId, () => transport.call('deleteMessage', { chat_id: chatId, message_id: messageId }));
}

// Tugma bosilganda Telegram "soat"ini to'xtatish uchun — navbatsiz, darhol
function answerCallbackQuery(callbackQueryId, text = '', showAlert = false) {
    return call('answerCallbackQuery', { callback_query_id: callbackQueryId, text, show_alert: showAlert })
        .catch(() => null);
}

function sendChatAction(chatId, action = 'typing') {
    return call('sendChatAction', { chat_id: chatId, action }).catch(() => null);
}

// ── Webhook boshqaruvi ──────────────────────────────────────────────────────
function getMe() {
    return call('getMe');
}

function getWebhookInfo() {
    return call('getWebhookInfo');
}

function setWebhook(url, secretToken, allowedUpdates = ['message', 'callback_query', 'my_chat_member', 'chat_member']) {
    return call('setWebhook', {
        url,
        secret_token: secretToken || undefined,
        allowed_updates: allowedUpdates,
        drop_pending_updates: false,
        max_connections: 40,
    });
}

function deleteWebhook() {
    return call('deleteWebhook', { drop_pending_updates: false });
}

// Webhook so'rovi haqiqatan Telegram'dan kelganini tekshiradi (setWebhook'dagi secret_token)
function verifyWebhookRequest(headerValue) {
    const { webhookSecret } = config();
    if (!webhookSecret) return false;
    const expected = Buffer.from(webhookSecret, 'utf8');
    const got = Buffer.from(typeof headerValue === 'string' ? headerValue : '', 'utf8');
    return got.length === expected.length && timingSafeEqual(got, expected);
}

module.exports = {
    TelegramError,
    config,
    isConfigured,
    call,
    escapeHtml,
    splitText,
    inlineKeyboard,
    replyKeyboard,
    removeKeyboard,
    contactButton,
    sendMessage,
    editMessageText,
    deleteMessage,
    answerCallbackQuery,
    sendChatAction,
    getMe,
    getWebhookInfo,
    setWebhook,
    deleteWebhook,
    verifyWebhookRequest,
    _internal: { chatQueues, isGroupChat, transport },
};
