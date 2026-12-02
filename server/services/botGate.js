// Bot majburiyati: xodim va o'quvchi @mavriy_bot'da Start bosib, o'z raqamini tasdiqlamaguncha
// CRM (va Student App) ishlamaydi.
//
// Qoida (Abdulloh, 2026-12-03): HAMMA rol — rahbariyat ham — botga ulanishi shart.
//
// Yoqish: Railway'da BOT_GATE_ENABLED=1. O'chiq bo'lsa hech narsa bloklanmaydi, faqat holat
// ko'rsatiladi. Abdulloh (2026-12-03): darhol, hamma uchun yoqiladi.
//
// "Ulangan" deganda: bot_users jadvalida shu CRM hisobiga (user_id / student_id) bog'langan, faol va
// botni bloklamagan yozuv bor. Bog'lash TELEFON RAQAMISIZ (Domwork sxemasi): CRM/ilovadagi oynada
// bir martalik havola (QR) → Telegram'da Start → bot shu zahoti hisobga ulaydi (botLinkRequests.js).
// Botni bloklasa (my_chat_member: kicked yoki xabar yuborishda 403) — blocked=TRUE → qayta qulf.

const { pool } = require('../db');
const tg = require('./telegramApi');

const CACHE_MS = 30 * 1000;
const cache = new Map(); // key → { at, value }

function isEnabled() {
    return String(process.env.BOT_GATE_ENABLED || '').trim() === '1';
}

function phoneKeyOf(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    return digits.length >= 9 ? digits.slice(-9) : '';
}

let botUsernameCache = { at: 0, value: '' };
async function botUsername() {
    const fromEnv = String(process.env.TELEGRAM_BOT_USERNAME || '').replace(/^@/, '').trim();
    if (fromEnv) return fromEnv;
    if (botUsernameCache.value && Date.now() - botUsernameCache.at < 6 * 3600 * 1000) return botUsernameCache.value;
    try {
        if (!tg.isConfigured()) return '';
        const me = await tg.getMe();
        const name = me?.username || me?.result?.username || '';
        if (name) botUsernameCache = { at: Date.now(), value: name };
        return name;
    } catch {
        return botUsernameCache.value || '';
    }
}

async function botLink(payload = 'crm') {
    const name = await botUsername();
    return name ? `https://t.me/${name}?start=${payload}` : '';
}

function fromCache(key) {
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_MS) return hit.value;
    return null;
}

function remember(key, value) {
    cache.set(key, { at: Date.now(), value });
    if (cache.size > 2000) {
        const cutoff = Date.now() - CACHE_MS;
        for (const [k, v] of cache) if (v.at < cutoff) cache.delete(k);
    }
    return value;
}

function invalidate() {
    cache.clear();
}

function summarize(rows) {
    const live = rows.find(r => r.active && !r.blocked);
    if (live) return { linked: true, blocked: false, username: live.username || '', linkedAt: live.linked_at || null };
    const blockedRow = rows.find(r => r.blocked);
    return { linked: false, blocked: Boolean(blockedRow), username: blockedRow?.username || '', linkedAt: null };
}

// CRM xodimi (users jadvalidagi hisob) uchun holat
async function statusForUser(userId) {
    if (!userId) return { linked: false, blocked: false };
    const key = `u:${userId}`;
    const cached = fromCache(key);
    if (cached) return cached;

    const { rows } = await pool.query(`
        SELECT telegram_id, username, active, blocked, linked_at FROM bot_users
        WHERE kind <> 'student' AND user_id = $1
        ORDER BY (active AND NOT blocked) DESC, last_seen_at DESC
    `, [userId]);
    return remember(key, summarize(rows));
}

// O'quvchi (Student App) uchun holat
async function statusForStudent(studentId) {
    if (!studentId) return { linked: false, blocked: false };
    const key = `s:${studentId}`;
    const cached = fromCache(key);
    if (cached) return cached;
    const { rows } = await pool.query(`
        SELECT telegram_id, username, active, blocked, linked_at FROM bot_users
        WHERE student_id = $1
        ORDER BY (active AND NOT blocked) DESC, last_seen_at DESC
    `, [studentId]);
    return remember(key, summarize(rows));
}

// Qulfdan qat'i nazar ochiq yo'llar: kirish/chiqish, bot holati, webhooklar, ommaviy API
const OPEN_PREFIXES = [
    '/api/auth', '/api/bot-link', '/api/bot/webhook', '/api/public', '/api/telephony',
    '/api/meta', '/api/telegram', '/api/student-app', '/api/clockster', '/api/face-attendance',
];

// Express middleware: Bearer tokenli xodim so'rovlarini tekshiradi. Token yo'q yoki o'quvchi
// tokeni bo'lsa — o'tkazib yuboradi (ular o'z route'larida tekshiriladi).
function gateMiddleware(jwtVerify) {
    return async (req, res, next) => {
        if (!isEnabled()) return next();
        const path = req.originalUrl.split('?')[0];
        if (!path.startsWith('/api/')) return next();
        if (OPEN_PREFIXES.some(p => path === p || path.startsWith(p + '/'))) return next();
        const header = req.headers.authorization || '';
        if (!header.startsWith('Bearer ')) return next();
        let payload;
        try { payload = jwtVerify(header.slice(7)); } catch { return next(); }
        if (!payload?.id || payload.role === 'student') return next();
        try {
            // Bot sozlanmagan bo'lsa ulab bo'lmaydi — hech kimni qulflamaymiz
            if (!(await botUsername())) return next();
            const status = await statusForUser(payload.id);
            if (status.linked) return next();
            return res.status(423).json({
                error: 'BOT_LINK_REQUIRED',
                message: status.blocked
                    ? "Siz @mavriy_bot'ni bloklagansiz. Pastdagi tugma orqali botni qayta oching va Start bosing — CRM shundan keyin ochiladi."
                    : "CRM'dan foydalanish uchun Telegram'da @mavriy_bot'ga ulaning: pastdagi tugmani bosing (yoki QR kodni skanerlang) va Start bosing.",
                blocked: status.blocked,
            });
        } catch (err) {
            // Baza vaqtincha javob bermasa ish to'xtab qolmasin
            console.error('[bot-gate] tekshiruv xatosi:', err.message);
            return next();
        }
    };
}

module.exports = { botUsername, isEnabled, statusForUser, statusForStudent, gateMiddleware, botLink, invalidate, phoneKeyOf };
