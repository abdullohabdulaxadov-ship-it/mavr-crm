// HR davomat moduli — Clockster Company API v3 integratsiyasi (https://api.clockster.com/openapi/v3.json).
//
// Clockster webhook'larida davomat hodisasi YO'Q (faqat user./location./department./position./task.),
// shuning uchun Face ID / mobil ilova belgilari GET /company/v3/attendance ni muntazam so'rash
// (polling) orqali olinadi: har CLOCKSTER_POLL_SECONDS (standart 60) soniyada kecha–bugun oynasi,
// har 10-marta 3 kunlik oyna (qurilma internetsiz qolib, keyin yuklagan belgilar uchun — hujjat
// shuni tavsiya qiladi) va ishga tushishda 7 kunlik oyna. Belgilar attendance_marks jadvaliga
// Clockster id si bo'yicha yoziladi (takror yozilmaydi — idempotent), yangilari jonli kanalga
// (SSE, /api/attendance/stream) uzatiladi. Webhook (user.* hodisalari) xodimlar ro'yxatini yangilaydi.
//
// .env: CLOCKSTER_TOKEN (Sozlamalar → API; kodda saqlanmaydi), CLOCKSTER_BASE_URL (standart
// https://api.clockster.com), CLOCKSTER_POLL_SECONDS, CLOCKSTER_WEBHOOK_SECRET, CLOCKSTER_TIMEZONE
// (standart Asia/Tashkent). Token bo'lmasa modul jim turadi (faqat holatda «ulanmagan»).

const crypto = require('crypto');
const { EventEmitter } = require('events');
const { pool } = require('../db');
const calc = require('./attendanceCalc');

const bus = new EventEmitter();
bus.setMaxListeners(200);

const API_PREFIX = '/company/v3';
const USER_AGENT = 'mavriyat-crm-hr/1.0';

function config() {
    const poll = Number(process.env.CLOCKSTER_POLL_SECONDS);
    return {
        token: String(process.env.CLOCKSTER_TOKEN || '').trim(),
        baseUrl: String(process.env.CLOCKSTER_BASE_URL || 'https://api.clockster.com').trim().replace(/\/+$/, ''),
        pollSeconds: Number.isFinite(poll) && poll >= 15 ? Math.min(poll, 3600) : 60,
        webhookSecret: String(process.env.CLOCKSTER_WEBHOOK_SECRET || '').trim(),
        timezone: String(process.env.CLOCKSTER_TIMEZONE || 'Asia/Tashkent').trim(),
    };
}

// Xotiradagi holat (sahifada «Ulanish holati» sifatida ko'rsatiladi)
const state = {
    company: null,
    lastPollAt: null,
    lastOkAt: null,
    lastError: null,
    lastUsersSyncAt: null,
    lastNewMarks: 0,
    // X-RateLimit-*: 100 so'rov/daqiqa butun token uchun — shu kalitni ishlatayotgan boshqa tizimlar bilan umumiy
    rate: { limit: null, remaining: null, resetAt: null, at: null },
    running: false,
    ticks: 0,
    timer: null,
};

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Toshkent (yoki CLOCKSTER_TIMEZONE) bo'yicha hozirgi sana va daqiqa — server UTC da ishlaydi
function localNow(timezone = config().timezone, date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(p => [p.type, p.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

// requestId — javobdagi error.request_id: Clockster yordamiga (info@clockster.com) murojaatda shu so'raladi
class ClocksterError extends Error {
    constructor(message, status, code, requestId = '') {
        super(message);
        this.status = status;
        this.code = code;
        this.requestId = requestId;
    }
}

function headerNumber(res, name) {
    const value = res.headers.get(name);
    return value === null || value === '' ? NaN : Number(value);
}

function readRateHeaders(res) {
    const limit = headerNumber(res, 'x-ratelimit-limit');
    const remaining = headerNumber(res, 'x-ratelimit-remaining');
    const reset = headerNumber(res, 'x-ratelimit-reset');
    if (!Number.isFinite(limit) && !Number.isFinite(remaining)) return;
    state.rate = {
        limit: Number.isFinite(limit) ? limit : state.rate.limit,
        remaining: Number.isFinite(remaining) ? remaining : state.rate.remaining,
        resetAt: Number.isFinite(reset) && reset > 0 ? new Date(reset * 1000).toISOString() : null,
        at: new Date().toISOString(),
    };
}

// 429: Retry-After (soniya), bo'lmasa X-RateLimit-Reset (unix vaqt), bo'lmasa o'sib boruvchi kutish
function retryDelaySeconds(res, attempt) {
    const after = headerNumber(res, 'retry-after');
    if (Number.isFinite(after) && after > 0) return after;
    const reset = headerNumber(res, 'x-ratelimit-reset');
    if (Number.isFinite(reset) && reset * 1000 > Date.now()) return Math.ceil(reset - Date.now() / 1000);
    return 2 * attempt;
}

// Zaxira: oxirgi javobda qolgan so'rovlar RATE_RESERVE dan kam bo'lsa, oyna yangilanguncha so'ralmaydi
// (hujjat: «rad etilishini kutmasdan, nolga yaqinlashganda sekinlashing»)
const RATE_RESERVE = 5;
function rateBudgetWaitSeconds(nowMs = Date.now()) {
    const { remaining, resetAt, at } = state.rate;
    if (remaining === null || remaining > RATE_RESERVE || !at) return 0;
    const until = resetAt ? Date.parse(resetAt) : Date.parse(at) + 60 * 1000;
    return until > nowMs ? Math.ceil((until - nowMs) / 1000) : 0;
}

// Bitta so'rov: 429 va 5xx qayta urinib ko'riladi (Retry-After / X-RateLimit-Reset / o'sib boruvchi kutish), 4xx — yo'q
async function request(path, query = {}, options = {}) {
    const { token, baseUrl } = config();
    if (!token) throw new ClocksterError('CLOCKSTER_TOKEN sozlanmagan', 0, 'not_configured');
    const url = new URL(`${baseUrl}${API_PREFIX}${path}`);
    for (const [key, value] of Object.entries(query)) {
        if (value === undefined || value === null || value === '') continue;
        url.searchParams.set(key, Array.isArray(value) ? value.join(',') : String(value));
    }
    const attempts = options.attempts || 3;
    for (let attempt = 1; attempt <= attempts; attempt++) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), options.timeoutMs || 20000);
        let res;
        try {
            res = await fetch(url, {
                method: options.method || 'GET',
                headers: {
                    Authorization: `Bearer ${token}`,
                    Accept: 'application/json',
                    'User-Agent': USER_AGENT,
                    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
                },
                body: options.body ? JSON.stringify(options.body) : undefined,
                signal: controller.signal,
            });
        } catch (err) {
            clearTimeout(timer);
            if (attempt === attempts) throw new ClocksterError(`Clockster bilan aloqa yo'q: ${err.name === 'AbortError' ? 'vaqt tugadi' : err.message}`, 0, 'network');
            await sleep(1000 * attempt);
            continue;
        }
        clearTimeout(timer);
        readRateHeaders(res);
        if (res.status === 429 || res.status >= 500) {
            if (attempt === attempts) {
                const body = await res.json().catch(() => ({}));
                const message = res.status === 429
                    ? "Clockster API limiti (100 so'rov/daqiqa) tugadi — shu kalitdan boshqa tizim ham foydalanayotgan bo'lishi mumkin"
                    : `Clockster javobi: HTTP ${res.status}`;
                throw new ClocksterError(message, res.status, body?.error?.code || (res.status === 429 ? 'rate_limited' : 'server_error'), body?.error?.request_id || '');
            }
            await res.body?.cancel?.().catch(() => {});
            await sleep(Math.min(60, retryDelaySeconds(res, attempt)) * 1000);
            continue;
        }
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
            const code = body?.error?.code || '';
            const message = res.status === 401
                ? "Clockster API token yaroqsiz yoki bekor qilingan (Sozlamalar → API da yangisini yarating)"
                : `Clockster rad etdi: HTTP ${res.status}${body?.error?.message ? ` — ${body.error.message}` : ''}`;
            throw new ClocksterError(message, res.status, code, body?.error?.request_id || '');
        }
        return body;
    }
    throw new ClocksterError("Clockster bilan aloqa yo'q", 0, 'network');
}

// Cursor sahifalash: barcha qatorlar (himoya uchun sahifalar soni cheklangan)
async function listAll(path, query = {}, maxPages = 200) {
    const rows = [];
    let cursor;
    for (let page = 0; page < maxPages; page++) {
        const body = await request(path, { ...query, cursor });
        rows.push(...(Array.isArray(body?.data) ? body.data : []));
        cursor = body?.meta?.next_cursor;
        if (!cursor) break;
    }
    return rows;
}

// ── Jadval va json_data ─────────────────────────────────────────────────────
async function initAttendanceSchema() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS attendance_marks (
            id BIGINT PRIMARY KEY,
            clockster_user_id BIGINT NOT NULL,
            local_date DATE NOT NULL,
            datetime TEXT NOT NULL,
            status TEXT NOT NULL,
            source TEXT DEFAULT '',
            location_title TEXT DEFAULT '',
            photo_url TEXT DEFAULT '',
            user_name TEXT DEFAULT '',
            raw JSONB NOT NULL DEFAULT '{}',
            first_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await pool.query('CREATE INDEX IF NOT EXISTS attendance_marks_date_idx ON attendance_marks (local_date)');
    await pool.query('CREATE INDEX IF NOT EXISTS attendance_marks_user_date_idx ON attendance_marks (clockster_user_id, local_date)');
}

async function readJson(key, fallback) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows.length ? rows[0].data : fallback;
}

async function writeJson(key, data) {
    await pool.query(
        'INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data',
        [key, JSON.stringify(data)]
    );
}

async function getSettings() {
    return calc.normalizeAttendanceSettings(await readJson('attendanceSettings', {}));
}

async function saveSettings(raw, author) {
    const settings = calc.normalizeAttendanceSettings({ ...raw, updatedAt: new Date().toISOString(), updatedBy: author || '' });
    await writeJson('attendanceSettings', settings);
    bus.emit('event', { type: 'settings' });
    return settings;
}

// Kuzatuv boshlangan sana: birinchi muvaffaqiyatli sinxron oynasining boshi (eng erta qiymat saqlanadi).
// Undan oldingi belgisiz kunlar hisobotda «kelmadi» emas, «ma'lumot yo'q» bo'ladi.
async function recordTrackingSince(dateKey) {
    const data = await readJson('clocksterSync', {});
    if (calc.isValidDate(data?.trackingSince) && data.trackingSince <= dateKey) return data.trackingSince;
    await writeJson('clocksterSync', { ...(data && typeof data === 'object' ? data : {}), trackingSince: dateKey });
    return dateKey;
}

async function getTrackingSince() {
    const data = await readJson('clocksterSync', {});
    return calc.isValidDate(data?.trackingSince) ? data.trackingSince : '';
}

async function getClocksterUsers() {
    const data = await readJson('clocksterUsers', {});
    return { syncedAt: data?.syncedAt || null, users: Array.isArray(data?.users) ? data.users : [] };
}

// Clockster xodimi → CRM'da ko'rsatish uchun ixcham shakl
function compactUser(u) {
    const name = [u.last_name, u.first_name, u.middle_name].filter(Boolean).join(' ').trim() || `#${u.id}`;
    return {
        id: Number(u.id),
        name,
        firstName: u.first_name || '',
        lastName: u.last_name || '',
        code: u.code || '',
        externalId: u.external_id || '',
        phone: u.phone || '',
        extraPhone: u.extra_phone || '',
        email: u.email || '',
        photo: u.photo || '',
        department: u.department?.title || '',
        position: u.position?.title || '',
        location: u.location?.title || '',
        dismissed: Boolean(u.dismissed_at || u.date_leave),
    };
}

async function syncUsers() {
    const users = await listAll('/users', { status: 'all', per_page: 100, include: ['department', 'position', 'location'] });
    const list = users.map(compactUser).sort((a, b) => a.name.localeCompare(b.name));
    const syncedAt = new Date().toISOString();
    await writeJson('clocksterUsers', { syncedAt, users: list });
    state.lastUsersSyncAt = syncedAt;
    return list.length;
}

function markPhoto(mark) {
    const list = Array.isArray(mark?.attachments) ? mark.attachments : [];
    const photo = list.find(a => a && a.url && (!a.format || /^(image\/|jpe?g|png|webp)/i.test(String(a.format))));
    return photo ? String(photo.url) : '';
}

// Belgilarni jadvalga yozadi. Yangi qo'shilganlar ro'yxati qaytadi (jonli kanal uchun).
async function upsertMarks(marks) {
    const inserted = [];
    for (const m of marks) {
        const t = calc.parseMarkTime(m?.datetime);
        const status = String(m?.status || '');
        if (!m || !Number.isSafeInteger(Number(m.id)) || !t || !['in', 'out', 'break'].includes(status)) continue;
        const userName = m.user ? [m.user.last_name, m.user.first_name].filter(Boolean).join(' ') : '';
        const { rows } = await pool.query(`
            INSERT INTO attendance_marks (id, clockster_user_id, local_date, datetime, status, source, location_title, photo_url, user_name, raw)
            VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
            ON CONFLICT (id) DO UPDATE SET
                datetime = EXCLUDED.datetime, status = EXCLUDED.status, source = EXCLUDED.source,
                location_title = EXCLUDED.location_title, photo_url = COALESCE(NULLIF(EXCLUDED.photo_url, ''), attendance_marks.photo_url),
                user_name = COALESCE(NULLIF(EXCLUDED.user_name, ''), attendance_marks.user_name), raw = EXCLUDED.raw, updated_at = NOW()
            WHERE attendance_marks.raw IS DISTINCT FROM EXCLUDED.raw
            RETURNING id, (xmax = 0) AS inserted
        `, [Number(m.id), Number(m.user_id), t.date, String(m.datetime), status, String(m.source || ''),
            String(m.location?.title || ''), markPhoto(m), userName, JSON.stringify(m)]);
        if (rows[0]?.inserted) inserted.push(m);
    }
    return inserted;
}

async function syncAttendance(fromDate, toDate) {
    const marks = await listAll('/attendance', { date_from: fromDate, date_to: toDate, per_page: 100, include: ['user', 'location', 'attachments'] });
    const inserted = await upsertMarks(marks);
    return { fetched: marks.length, inserted };
}

// Bitta so'rash tsikli. full=true — xodimlar ro'yxati va 7 kunlik oyna ham.
async function pollOnce(options = {}) {
    if (state.running) return { skipped: true };
    const { token } = config();
    if (!token) return { skipped: true, reason: 'not_configured' };
    const waitSeconds = rateBudgetWaitSeconds();
    if (waitSeconds) return { skipped: true, reason: 'rate_budget', waitSeconds };
    state.running = true;
    state.lastPollAt = new Date().toISOString();
    try {
        const today = localNow().date;
        const full = Boolean(options.full);
        if (full || !state.company) {
            const me = await request('/me');
            state.company = me?.data ? { id: me.data.id, title: me.data.title } : null;
        }
        const usersStale = !state.lastUsersSyncAt || Date.now() - Date.parse(state.lastUsersSyncAt) > 60 * 60 * 1000;
        if (full || usersStale || options.users) await syncUsers();
        state.ticks += 1;
        const days = full ? 7 : (state.ticks % 10 === 0 ? 3 : 1);
        const result = await syncAttendance(calc.addDays(today, -days), today);
        await recordTrackingSince(calc.addDays(today, -days));
        if (result.inserted.length && process.env.SALARY_CLOCKSTER_PENALTIES === 'on') {
            // Jarima botga ulanmagan xodim uchun ham Face ID belgisi kelganda hisoblanadi.
            const dates = [...new Set(result.inserted
                .map(mark => calc.parseMarkTime(mark.datetime)?.date).filter(Boolean))];
            for (const date of dates) {
                await require('./penalties').recalcLatePenalties(date)
                    .catch(error => console.warn('[clockster] jarima hisoblanmadi:', error.message));
            }
        }
        state.lastNewMarks = result.inserted.length;
        state.lastOkAt = new Date().toISOString();
        state.lastError = null;
        if (result.inserted.length) bus.emit('event', { type: 'punch', ids: result.inserted.map(m => Number(m.id)) });
        bus.emit('event', { type: 'sync', at: state.lastOkAt });
        return { ok: true, fetched: result.fetched, inserted: result.inserted.length, days };
    } catch (err) {
        state.lastError = { at: new Date().toISOString(), message: err.message, status: err.status || 0, code: err.code || '', requestId: err.requestId || '' };
        console.warn('[clockster]', err.message);
        bus.emit('event', { type: 'sync-error', message: err.message });
        return { ok: false, error: err.message };
    } finally {
        state.running = false;
    }
}

function startPolling() {
    const { token, pollSeconds } = config();
    if (!token) {
        console.log('[clockster] CLOCKSTER_TOKEN yo\'q — davomat sinxronlash o\'chiq');
        return;
    }
    if (state.timer) return;
    pollOnce({ full: true }).catch(() => {});
    state.timer = setInterval(() => { pollOnce().catch(() => {}); }, pollSeconds * 1000);
    if (state.timer.unref) state.timer.unref();
    console.log(`[clockster] davomat sinxronlash yoqildi (har ${pollSeconds} soniya)`);
}

function getStatus() {
    const { token, baseUrl, pollSeconds, webhookSecret, timezone } = config();
    return {
        configured: Boolean(token),
        apiHost: (() => { try { return new URL(baseUrl).host; } catch { return baseUrl; } })(),
        pollSeconds,
        webhookConfigured: Boolean(webhookSecret),
        timezone,
        company: state.company,
        lastPollAt: state.lastPollAt,
        lastOkAt: state.lastOkAt,
        lastError: state.lastError,
        lastUsersSyncAt: state.lastUsersSyncAt,
        lastNewMarks: state.lastNewMarks,
        rate: { limit: state.rate.limit, remaining: state.rate.remaining, at: state.rate.at },
        running: state.running,
    };
}

// ── Webhook imzosi ──────────────────────────────────────────────────────────
// X-Clockster-Signature: 'sha256=' + HMAC-SHA256(secret, `${timestamp}.${rawBody}`), X-Clockster-Timestamp —
// yuborilgan vaqt (soniya); 5 daqiqadan eski yetkazish qayta yuborish (replay) sifatida rad etiladi.
function verifyWebhookSignature({ rawBody, timestamp, signature, secret, toleranceSeconds = 300, nowMs = Date.now() }) {
    if (!secret || !rawBody || !timestamp || !signature) return false;
    let ts = Number(timestamp);
    if (!Number.isFinite(ts)) ts = Date.parse(String(timestamp)) / 1000;
    if (!Number.isFinite(ts)) return false;
    if (ts > 1e12) ts /= 1000;
    if (Math.abs(nowMs / 1000 - ts) > toleranceSeconds) return false;
    const body = Buffer.isBuffer(rawBody) ? rawBody : Buffer.from(String(rawBody));
    const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${timestamp}.`), body])).digest('hex');
    const given = String(signature).trim();
    const a = Buffer.from(expected);
    const b = Buffer.from(given);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Bir xil yetkazish (X-Clockster-Delivery / id) ikki marta kelsa — bir marta ishlanadi
const seenDeliveries = new Map();
function rememberDelivery(key) {
    if (!key) return true;
    if (seenDeliveries.has(key)) return false;
    seenDeliveries.set(key, Date.now());
    if (seenDeliveries.size > 2000) seenDeliveries.delete(seenDeliveries.keys().next().value);
    return true;
}

async function handleWebhookEvent(event) {
    const name = String(event?.event || '');
    if (name.startsWith('user.')) await pollOnce({ users: true });
    else if (name.startsWith('attendance')) await pollOnce();
}

module.exports = {
    bus,
    config,
    localNow,
    request,
    listAll,
    rateBudgetWaitSeconds,
    initAttendanceSchema,
    getSettings,
    saveSettings,
    getClocksterUsers,
    recordTrackingSince,
    getTrackingSince,
    compactUser,
    syncUsers,
    upsertMarks,
    syncAttendance,
    pollOnce,
    startPolling,
    getStatus,
    verifyWebhookSignature,
    rememberDelivery,
    handleWebhookEvent,
    ClocksterError,
};
