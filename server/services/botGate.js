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
const FORCE_GAP_MS = 5000;
const forcedAt = new Map(); // `s:<id>` → oxirgi majburiy (force) tekshiruv vaqti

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
    // Kanalga a'zo bo'lishni kutayotgan holat tezroq yangilansin
    const ttl = hit && hit.value?.linked && hit.value.complete === false ? 5000 : CACHE_MS;
    if (hit && Date.now() - hit.at < ttl) return hit.value;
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
    if (live) return { linked: true, blocked: false, username: live.username || '', linkedAt: live.linked_at || null, telegramId: String(live.telegram_id) };
    const blockedRow = rows.find(r => r.blocked);
    return { linked: false, blocked: Boolean(blockedRow), username: blockedRow?.username || '', linkedAt: null };
}

// Ilova ro'yxati uchun: kanal/guruh turi va kimlar uchunligi (botRequiredChats.CHATS dan)
const CHANNEL_KEYS = new Set(['school', 'students', 'updates']);
const AUD_NAMES = { student: "o'quvchilar", staff: 'hamma xodim', admin: 'rahbariyat', rop: 'ROP', hr: 'HR', marketing: 'marketing',
    sales: 'sotuv', teacher: 'ustozlar', assistant: 'yordamchilar', 'assistant-english': 'ingliz yordamchilari', 'assistant-german': 'nemis yordamchilari', 'assistant-korean': 'koreys yordamchilari', reception: 'qabulxona' };
function describeChats(list) {
    let all = [];
    try { all = require('./botRequiredChats').CHATS || []; } catch { /* */ }
    return (list || []).map(c => {
        const d = all.find(x => x.key === c.key);
        if (!d) return c;
        const aud = d.audience.includes('student') && d.audience.includes('staff') ? 'hamma uchun'
            : d.audience.map(a => AUD_NAMES[a] || a).join(', ');
        return { ...c, kind: CHANNEL_KEYS.has(c.key) ? 'kanal' : 'guruh', audience: aud };
    });
}

// Ulangan bo'lsa — majburiy kanal/guruhlar (botRequiredChats.js). missing bo'sh bo'lmasa qulf qoladi.
async function withChats(status, person, force) {
    if (!status.linked || !person) return { ...status, missing: [], complete: status.linked };
    try {
        const r = await require('./botRequiredChats').check(person, status.telegramId, { force });
        return { ...status, missing: r.missing, required: describeChats(r.required), complete: r.missing.length === 0 };
    } catch (err) {
        console.error('[bot-gate] kanal tekshiruvi:', err.message);
        return { ...status, missing: [], complete: true };
    }
}

// CRM xodimi (users jadvalidagi hisob) uchun holat
async function statusForUser(userId, { force = false } = {}) {
    if (!userId) return { linked: false, blocked: false, missing: [], complete: false };
    const key = `u:${userId}`;
    const cached = force ? null : fromCache(key);
    if (cached) return cached;

    const { rows } = await pool.query(`
        SELECT telegram_id, username, active, blocked, linked_at FROM bot_users
        WHERE kind <> 'student' AND user_id = $1
        ORDER BY (active AND NOT blocked) DESC, last_seen_at DESC
    `, [userId]);
    const base = summarize(rows);
    const person = base.linked ? await require('./botIdentity').findPersonByUserId(userId) : null;
    return remember(key, await withChats(base, person, force));
}

// O'quvchi (Student App) uchun holat
async function statusForStudent(studentId, { force = false } = {}) {
    if (!studentId) return { linked: false, blocked: false, missing: [], complete: false };
    const key = `s:${studentId}`;
    // ?force=1 (ilovadagi «tekshirish») — o'quvchi bo'yicha 5 s'da ko'pi bilan 1 ta haqiqiy Telegram tekshiruvi
    if (force) {
        const last = forcedAt.get(key) || 0;
        // Throttle paytida eski natija «tekshirildi» deb ko'rsatilmasin: throttled + qancha kutish kerakligi
        if (Date.now() - last < FORCE_GAP_MS && cache.has(key)) return { ...cache.get(key).value, throttled: true, retryAfterMs: FORCE_GAP_MS - (Date.now() - last) };
        forcedAt.set(key, Date.now());
        if (forcedAt.size > 5000) for (const [k, t] of forcedAt) if (Date.now() - t > FORCE_GAP_MS) forcedAt.delete(k);
    }
    const cached = force ? null : fromCache(key);
    if (cached) return cached;
    const { rows } = await pool.query(`
        SELECT telegram_id, username, active, blocked, linked_at FROM bot_users
        WHERE student_id = $1
        ORDER BY (active AND NOT blocked) DESC, last_seen_at DESC
    `, [studentId]);
    const base = summarize(rows);
    const person = base.linked ? { kind: 'student', role: 'student', studentId: String(studentId) } : null;
    return remember(key, await withChats(base, person, force));
}

// Qulfdan qat'i nazar ochiq yo'llar: kirish/chiqish, bot holati, webhooklar, ommaviy API
const OPEN_PREFIXES = [
    '/api/auth', '/api/bot-link', '/api/bot', '/api/public', '/api/telephony',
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
            if (status.linked && status.complete !== false) return next();
            if (status.linked) {
                return res.status(423).json({
                    error: 'BOT_CHATS_REQUIRED',
                    message: "Oxirgi qadam: quyidagi kanal va guruhlarga a'zo bo'ling — CRM shundan keyin ochiladi.",
                    missing: status.missing || [],
                    required: status.required || [],
                });
            }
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
