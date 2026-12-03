// 8-bosqich: Moliya → Kommunal (D-F7, J2-Kommunal). 3 hisoblagich (svet eski/yangi taraf, suv), har oy ko'rsatkich +
// rasm (majburiy), sarf va summa avtomatik; doimiy xarajatlar (ijara, Paynet, kanstovar). Kirituvchi — boshqaruvchi.
// Oyning oxirgi kuni 12:00 dan 3 ta rasm yuklanmaguncha boshqaruvchi kabineti qulflanadi.
'use strict';
const MENU = require('../../js/roleMenu');

const METERS = [
    { id: 'svet_old', label: 'Svet · eski taraf', emoji: '💡', unit: 'kVt·s', tariff: 'svet', base: 104942.48 },
    { id: 'svet_new', label: 'Svet · yangi taraf', emoji: '💡', unit: 'kVt·s', tariff: 'svet', base: 33419.72 },
    { id: 'suv', label: 'Suv', emoji: '🚰', unit: 'm³', tariff: 'suv', base: 182.80 },
];
const DEFAULTS = {
    tariffs: { svet: 1200, suv: 25000 },
    fixed: [
        { id: 'ijara', emoji: '🏢', label: 'Ijara', amount: 10000000, note: 'har oy' },
        { id: 'paynet', emoji: '💳', label: 'Paynet', amount: 100000, note: 'har oy' },
        { id: 'kanstovar', emoji: '🖊', label: 'Kanstovar', amount: 2000000, note: 'oʻrtacha', approx: true },
    ],
    managerName: 'Shokirbek',
    since: '',
};
const LOCK_MINUTES = 12 * 60;

const httpError = (status, message) => Object.assign(new Error(message), { status });
const round2 = n => Math.round(Number(n) * 100) / 100;
const isMonth = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const lastDay = month => { const [y, m] = month.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).getUTCDate(); };
const prevMonth = month => { const [y, m] = month.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; };
const canEdit = user => ['admin', 'boshqaruvchi'].includes(String(user?.realRole || user?.role || '').toLowerCase()) || MENU.roleKeyOf(user) === 'admin';
const isManager = user => String(user?.realRole || user?.role || '').toLowerCase() === 'boshqaruvchi';

let ready = null;
function ensure(pool) {
    ready = ready || pool.query(`
        CREATE TABLE IF NOT EXISTS kommunal_settings (id TEXT PRIMARY KEY, data JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ DEFAULT NOW());
        CREATE TABLE IF NOT EXISTS kommunal_readings (
            month TEXT NOT NULL, meter TEXT NOT NULL, value NUMERIC(14,2) NOT NULL, photo_url TEXT NOT NULL,
            by_id TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (month, meter));
        CREATE TABLE IF NOT EXISTS cleaner_marks (
            day DATE NOT NULL, room TEXT NOT NULL, user_id TEXT NOT NULL, user_name TEXT NOT NULL DEFAULT '',
            at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY (day, room));
    `).catch(e => { ready = null; throw e; });
    return ready;
}

async function getSettings(pool, nowMonth) {
    await ensure(pool);
    const { rows: [r] } = await pool.query("SELECT data FROM kommunal_settings WHERE id = 'main'");
    const d = r?.data || {};
    const s = { ...DEFAULTS, ...d, tariffs: { ...DEFAULTS.tariffs, ...(d.tariffs || {}) }, fixed: Array.isArray(d.fixed) ? d.fixed : DEFAULTS.fixed };
    if (!s.since && nowMonth) { // qulf tarixiy oylar uchun ishlamasin — birinchi ishga tushgan oydan boshlab
        s.since = nowMonth;
        await pool.query(`INSERT INTO kommunal_settings (id, data) VALUES ('main', $1) ON CONFLICT (id) DO UPDATE SET data = kommunal_settings.data || $1`, [JSON.stringify({ since: nowMonth })]);
    }
    return s;
}

// Sof hisob (sinovlanadi): oy boshi = oldingi oy oxiri yoki boshlang'ich ko'rsatkich
function compute(month, readings, settings) {
    const meters = METERS.map(m => {
        const cur = readings.find(r => r.month === month && r.meter === m.id) || null;
        const prev = readings.filter(r => r.meter === m.id && r.month < month).sort((a, b) => b.month.localeCompare(a.month))[0];
        const start = prev ? Number(prev.value) : m.base;
        const end = cur ? Number(cur.value) : null;
        const usage = end == null ? null : round2(end - start);
        const tariff = settings.tariffs[m.tariff];
        return { ...m, start, end, usage, tariff, sum: usage == null ? null : Math.round(usage * tariff),
            photoUrl: cur?.photo_url || '', by: cur?.by_name || '', at: cur?.at || null };
    });
    const svet = meters.slice(0, 2).every(m => m.usage != null) ? meters[0].sum + meters[1].sum : null;
    const suv = meters[2].sum;
    const kommunal = svet != null && suv != null ? svet + suv : null;
    const fixedTotal = settings.fixed.reduce((a, f) => a + (Number(f.amount) || 0), 0);
    return { month, meters, svet, suv, kommunal, fixedTotal, total: kommunal == null ? null : kommunal + fixedTotal,
        photos: meters.filter(m => m.photoUrl).length };
}

// Qulf: oy M ning oxirgi kuni 12:00 dan (yoki undan keyin) M uchun 3 ta rasm bo'lmasa
function lockState(now, readings, since) {
    const month = now.date.slice(0, 7);
    const day = Number(now.date.slice(8, 10));
    const done = m => METERS.every(x => readings.some(r => r.month === m && r.meter === x.id && r.photo_url));
    const prev = prevMonth(month);
    if ((!since || prev >= since) && !done(prev)) return { locked: true, month: prev };
    if (day === lastDay(month) && now.minutes >= LOCK_MINUTES && !done(month)) return { locked: true, month };
    const daysLeft = lastDay(month) - day;
    return { locked: false, month, remind: (daysLeft === 1 || daysLeft === 2) && !done(month) };
}

async function readingsAll(pool) {
    await ensure(pool);
    return (await pool.query('SELECT month, meter, value, photo_url, by_name, at FROM kommunal_readings ORDER BY month')).rows;
}

async function overview(pool, user, month, now) {
    const s = await getSettings(pool, now.date.slice(0, 7));
    const all = await readingsAll(pool);
    const m = isMonth(month) ? month : now.date.slice(0, 7);
    const deadline = `${lastDay(m)}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][Number(m.slice(5)) - 1]} 12:00`;
    return { ...compute(m, all, s), tariffs: s.tariffs, fixed: s.fixed, managerName: s.managerName, deadline,
        lock: lockState(now, all, s.since), canEdit: canEdit(user) };
}

async function saveReading(pool, user, body, actorName) {
    if (!canEdit(user)) throw httpError(403, 'Faqat boshqaruvchi kiritadi');
    const { month, meter, value, photoUrl } = body || {};
    if (!isMonth(month)) throw httpError(400, 'Oy notoʻgʻri');
    const m = METERS.find(x => x.id === meter);
    if (!m) throw httpError(400, 'Hisoblagich notoʻgʻri');
    const v = Number(String(value ?? '').replace(/\s/g, '').replace(',', '.'));
    if (!Number.isFinite(v) || v < 0) throw httpError(400, 'Koʻrsatkich notoʻgʻri');
    if (!/^\/uploads\/[\w.-]+$/.test(String(photoUrl || ''))) throw httpError(400, 'Hisoblagich rasmi majburiy');
    const all = await readingsAll(pool);
    const prev = all.filter(r => r.meter === m.id && r.month < month).sort((a, b) => b.month.localeCompare(a.month))[0];
    const start = prev ? Number(prev.value) : m.base;
    if (v < start) throw httpError(400, `Koʻrsatkich oy boshidan (${start}) kam boʻlishi mumkin emas`);
    await pool.query(`INSERT INTO kommunal_readings (month, meter, value, photo_url, by_id, by_name) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (month, meter) DO UPDATE SET value = EXCLUDED.value, photo_url = EXCLUDED.photo_url, by_id = EXCLUDED.by_id, by_name = EXCLUDED.by_name, at = NOW()`,
    [month, m.id, round2(v), photoUrl, String(user.id || ''), String(actorName || '').slice(0, 120)]);
    return { ok: true };
}

async function saveFixed(pool, user, body) {
    if (!canEdit(user)) throw httpError(403, 'Ruxsat yoʻq');
    const s = await getSettings(pool);
    const patch = {};
    if (Array.isArray(body?.fixed)) {
        patch.fixed = s.fixed.map(f => { const n = body.fixed.find(x => x.id === f.id); const a = Number(n?.amount); return n && Number.isFinite(a) && a >= 0 ? { ...f, amount: Math.round(a) } : f; });
    }
    if (body?.tariffs) {
        patch.tariffs = { ...s.tariffs };
        for (const k of ['svet', 'suv']) { const a = Number(body.tariffs[k]); if (Number.isFinite(a) && a > 0) patch.tariffs[k] = a; }
    }
    await pool.query(`INSERT INTO kommunal_settings (id, data) VALUES ('main', $1) ON CONFLICT (id) DO UPDATE SET data = kommunal_settings.data || $1, updated_at = NOW()`, [JSON.stringify(patch)]);
    return { ok: true };
}

// Tozalovchi: xonalar ro'yxati, belgilash vaqti saqlanadi
const CLEAN_ROOMS = [
    { id: 'kirish', label: 'Kirish va kutish zali', note: 'ish boshida' },
    { id: 'qabulxona', label: 'Qabulxona', note: 'ish boshida' },
    { id: 'dars-a', label: '1, 2, 4, 5-xonalar', rooms: ['1', '2', '4', '5'], note: 'darslar orasida' },
    { id: 'dars-b', label: '7, 8, 9, 10, 16-xonalar', rooms: ['7', '8', '9', '10', '16'], note: 'darslar orasida' },
    { id: 'wc', label: 'Hojatxona', note: 'har 2 soatda' },
    { id: 'ofis', label: 'Ofis xonalari (3, 6, 11–15, 17)', note: '18:30 dan keyin' },
];
async function cleaning(pool, day, busyRooms = []) {
    await ensure(pool);
    const { rows } = await pool.query('SELECT room, user_name, at FROM cleaner_marks WHERE day = $1', [day]);
    return { day, items: CLEAN_ROOMS.map(r => { const m = rows.find(x => x.room === r.id); const busy = (r.rooms || []).filter(x => busyRooms.includes(x));
        return { ...r, done: !!m, at: m?.at || null, by: m?.user_name || '', busy }; }) };
}
async function markClean(pool, user, day, room, done, name) {
    const role = String(user?.realRole || user?.role || '').toLowerCase();
    if (!['tozalovchi', 'employee', 'admin', 'boshqaruvchi'].includes(role) && MENU.roleKeyOf(user) !== 'admin') throw httpError(403, 'Ruxsat yoʻq');
    if (!CLEAN_ROOMS.some(r => r.id === room)) throw httpError(400, 'Xona notoʻgʻri');
    await ensure(pool);
    if (done === false) await pool.query('DELETE FROM cleaner_marks WHERE day = $1 AND room = $2', [day, room]);
    else await pool.query(`INSERT INTO cleaner_marks (day, room, user_id, user_name) VALUES ($1,$2,$3,$4) ON CONFLICT (day, room) DO UPDATE SET user_id = EXCLUDED.user_id, user_name = EXCLUDED.user_name, at = NOW()`, [day, room, String(user.id || ''), String(name || '').slice(0, 120)]);
    return { ok: true };
}

const reminderText = deadline => `📸 Oy oxiri yaqin! Ehtiyot shart hisoblagichlarni bugun ham rasmga olib qoʻying. ${deadline} esdan chiqsa — shu rasmlar ishlatiladi (sugʻurta).`;


// Qulf serverda ham: boshqaruvchi qulflangan bo'lsa — faqat kommunal, kirish va davomat API'lari ochiq, qolgani 423.
// (GET /api/state — ilova qobig'i yuklanishi va qulf ekranini ko'rsatish uchun ochiq qoladi.)
const LOCK_OPEN = ['/api/v2/kommunal', '/api/v2/my-day', '/api/upload', '/api/auth', '/api/bot-link', '/api/attendance', '/api/face-attendance'];
let lockCache = { at: 0, v: null };
const dropLockCache = () => { lockCache = { at: 0, v: null }; };
function lockMiddleware({ pool, jwtVerify, localNow, ttl = 15000 }) {
    return async (req, res, next) => {
        const path = req.originalUrl.split('?')[0];
        if (!path.startsWith('/api/')) return next();
        if (LOCK_OPEN.some(p => path === p || path.startsWith(p + '/'))) return next();
        if (path === '/api/state' && req.method === 'GET') return next();
        const header = req.headers.authorization || '';
        if (!header.startsWith('Bearer ')) return next();
        let payload;
        try { payload = jwtVerify(header.slice(7)); } catch { return next(); }
        if (!isManager(payload)) return next();
        try {
            if (!lockCache.v || Date.now() - lockCache.at > ttl) {
                const now = localNow();
                const s = await getSettings(pool, now.date.slice(0, 7));
                lockCache = { at: Date.now(), v: lockState(now, await readingsAll(pool), s.since) };
            }
            if (!lockCache.v.locked) return next();
            return res.status(423).json({ error: 'KOMMUNAL_LOCKED', month: lockCache.v.month,
                message: 'Kabinet qulflangan: 3 ta hisoblagich rasmini yuklang — shundan keyin ochiladi.' });
        } catch (err) {
            console.error('[kommunal-lock] tekshiruv xatosi:', err.message);
            return next();
        }
    };
}

module.exports = { lockMiddleware, dropLockCache, LOCK_OPEN, METERS, DEFAULTS, CLEAN_ROOMS, compute, lockState, lastDay, prevMonth, overview, saveReading, saveFixed, cleaning, markClean, readingsAll, getSettings, reminderText, isManager, canEdit, ensure };
