'use strict';
// Xodimlar davomati: yuz (Face ID) + Mavr binosi lokatsiyasi (GPS yoki ofis interneti) bilan kelish/tushlik/ketish.
// Clockster o'rniga (2026-12-02, direktor qarori). Yuz serverda tekshiriladi (vendor/face-api, tashqi xizmatsiz) —
// texnologiya Domwork jamoa ilovasidan (myhomework server/services/staffAttendance) olingan.
//
// Belgilar face_att_marks jadvalida; HR doskasi, Telegram bot va jarimalar ularni attendanceQuery orqali o'qiydi
// (Clockster belgisi bilan bir xil shakl: { id, datetime: '2026-12-02T08:58:10+05:00', status: in|out|break }).

const { randomUUID, randomInt } = require('crypto');
const { EventEmitter } = require('events');
const rules = require('./rules');
const t = require('./time');
const png = require('./png');

const bus = new EventEmitter();
bus.setMaxListeners(200);

const MANAGE_ROLES = new Set(['admin', 'boshliq', 'boshqaruvchi', 'hr', 'hr-menejer']);
const SETTINGS_KEY = 'faceAttendanceSettings';
const FRAME_W = 360, FRAME_H = 480;     // brauzer har doim shu o'lchamda (3x4) yuboradi
const MAX_PNG_BYTES = 1.5 * 1024 * 1024;
const CHALLENGE_TTL_SECONDS = 180;
const MAX_CHECKS_PER_DAY = 20;
const MAX_FACE_ATTEMPTS_PER_DAY = 8;
const REPLAY_DISTANCE = 0.02;           // yuz belgilari deyarli aynan bir xil — qayta yuborilgan rasm
const REPLAY_HAMMING = 12;              // rasm xeshi (256 bit) deyarli bir xil — qayta yuborilgan rasm
const TURNED_MATCH_THRESHOLD = 0.7;     // burilgan yuz to'g'ri yuzdan biroz farq qiladi
const KIND_LABELS = { in: 'Keldim', out: 'Ketdim', break: 'Tushlikka chiqdim' };
const inFlight = new Set();

function error(status, message, code) { return Object.assign(new Error(message), { status, code }); }

const SCHEMA = `
CREATE TABLE IF NOT EXISTS face_att_photos (
 id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, purpose TEXT NOT NULL CHECK(purpose IN ('enroll','check')),
 mime TEXT NOT NULL, data BYTEA NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS face_att_photos_age ON face_att_photos(purpose, created_at);
CREATE TABLE IF NOT EXISTS face_att_faces (
 employee_id TEXT PRIMARY KEY, descriptors JSONB NOT NULL, photo_id TEXT,
 state TEXT NOT NULL CHECK(state IN ('pending','approved','rejected')),
 submitted_by TEXT, reviewed_by TEXT, reviewed_at TIMESTAMPTZ, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS face_att_challenges (
 id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, direction TEXT NOT NULL,
 expires_at TIMESTAMPTZ NOT NULL, used_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS face_att_challenges_emp ON face_att_challenges(employee_id, expires_at);
CREATE TABLE IF NOT EXISTS face_att_marks (
 id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, local_date DATE NOT NULL, datetime TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('in','out','break')), ok BOOLEAN NOT NULL, reason TEXT NOT NULL DEFAULT '',
 lat DOUBLE PRECISION, lng DOUBLE PRECISION, accuracy INTEGER, distance_m INTEGER, location_method TEXT NOT NULL DEFAULT '',
 face_distance DOUBLE PRECISION, yaw_delta DOUBLE PRECISION, descriptor JSONB, frame_hash TEXT, photo_id TEXT,
 source TEXT NOT NULL DEFAULT 'faceid', note TEXT NOT NULL DEFAULT '', created_by TEXT NOT NULL DEFAULT '',
 ip TEXT NOT NULL DEFAULT '', user_agent TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS face_att_marks_emp_date ON face_att_marks(employee_id, local_date);
CREATE INDEX IF NOT EXISTS face_att_marks_date ON face_att_marks(local_date) WHERE ok;
-- O'z vaqtini qo'lda kiritish (istisno xodimlar): datetime = xodim kiritgan vaqt, verified_at = haqiqiy Face ID vaqti
ALTER TABLE face_att_marks ADD COLUMN IF NOT EXISTS self_reported BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE face_att_marks ADD COLUMN IF NOT EXISTS reported_time TEXT;
ALTER TABLE face_att_marks ADD COLUMN IF NOT EXISTS verified_at TEXT;
`;

async function initSchema(pool) {
    await pool.query(SCHEMA);
}

async function transaction(pool, fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const out = await fn(client);
        await client.query('COMMIT');
        return out;
    } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
    } finally {
        client.release();
    }
}

// ── Sozlamalar ───────────────────────────────────────────────────────────────

async function getSettings(db) {
    const row = (await db.query('SELECT data FROM json_data WHERE key=$1', [SETTINGS_KEY])).rows[0];
    return rules.normalizeSettings(row?.data);
}

async function saveSettings(db, user, raw) {
    requireManage(user);
    const s = rules.normalizeSettings({ ...(raw || {}), updatedAt: new Date().toISOString(), updatedBy: user?.email || user?.id || '' });
    await db.query('INSERT INTO json_data(key,data) VALUES($1,$2) ON CONFLICT(key) DO UPDATE SET data=EXCLUDED.data', [SETTINGS_KEY, JSON.stringify(s)]);
    return s;
}

// O'z vaqtini qo'lda kiritish huquqi: json_data 'attendanceSettings'.selfReportTime[employeeId] === true
// (HR → Davomat → ⚙ Sozlamalar → xodim «Grafik» oynasi; faqat admin/boshqaruvchi o'zgartiradi).
async function selfReportAllowed(db, employeeId) {
    const row = (await db.query("SELECT data FROM json_data WHERE key='attendanceSettings'")).rows[0];
    const map = row?.data?.selfReportTime;
    return Boolean(map && typeof map === 'object' && map[String(employeeId)] === true);
}

function addDays(date, n) {
    return new Date(Date.parse(`${date}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
}
function markMinutes(datetime) { return t.parseClock(String(datetime || '').slice(11, 16)); }

// Kecha Keldim bor, Ketdim yo'q (oxirgi belgi in yoki break) → { date, status, time }
async function openYesterday(db, employeeId, today) {
    const date = addDays(today, -1);
    const last = await lastOkMark(db, employeeId, date);
    return last && (last.status === 'in' || last.status === 'break') ? { date, status: last.status, time: String(last.datetime).slice(11, 16) } : null;
}

// Xodim kiritgan vaqtni tekshirish (server tomonda). Natija: { date, minutes, clock } yoki xato.
//   bugun: hozirdan kech emas, bugungi oxirgi belgidan erta emas;
//   kecha (forDate='yesterday'): faqat Ketdim, kechagi oxirgi belgidan erta emas, 23:59 gacha.
async function resolveReported(db, emp, kind, body, now) {
    const raw = body?.reportedTime == null ? '' : String(body.reportedTime).trim();
    const yesterday = body?.forDate === 'yesterday';
    if (body?.forDate != null && body.forDate !== '' && !yesterday) throw error(400, 'Noto‘g‘ri sana');
    if (!raw && !yesterday) return null;
    if (!(await selfReportAllowed(db, emp.id))) throw error(403, 'Sizga vaqtni qo‘lda kiritish ruxsat etilmagan', 'self_report_forbidden');
    const today = t.tashkentDate(now);
    if (yesterday) {
        if (kind !== 'out') throw error(400, 'Kechagi kun uchun faqat «Ketdim» kiritiladi');
        const open = await openYesterday(db, emp.id, today);
        if (!open) throw error(409, 'Kecha ochiq qolgan «Keldim» yo‘q', 'wrong_order');
        const minutes = t.parseClock(raw);
        if (minutes == null) throw error(400, 'Ketgan vaqtingizni kiriting (SS:DD)');
        if (minutes < t.parseClock(open.time)) throw error(400, `Vaqt kechagi oxirgi belgidan (${open.time}) erta bo‘lmasin`);
        return { date: open.date, minutes, clock: t.clock(minutes) };
    }
    const minutes = t.parseClock(raw);
    if (minutes == null) throw error(400, 'Vaqt noto‘g‘ri (SS:DD)');
    if (minutes > t.tashkentMinutes(now)) throw error(400, 'Kiritilgan vaqt hozirgi vaqtdan kech bo‘lmasin');
    const last = await lastOkMark(db, emp.id, today);
    if (last && minutes < markMinutes(last.datetime)) throw error(400, `Vaqt oldingi belgidan (${String(last.datetime).slice(11, 16)}) erta bo‘lmasin`);
    return { date: today, minutes, clock: t.clock(minutes) };
}

// ── Kim? ─────────────────────────────────────────────────────────────────────

function canManage(user) { return MANAGE_ROLES.has(user?.role) && user?.realRole !== 'administrator'; }
function requireManage(user) { if (!canManage(user)) throw error(403, 'Faqat rahbariyat o‘zgartira oladi'); }

// CRM foydalanuvchisi (users.email = login) → HR xodimi (hr_employees.login)
async function employeeOf(db, user) {
    const login = String(user?.email || '').trim();
    if (!login || user?.role === 'student') return null;
    return (await db.query("SELECT id,name,role,phone FROM hr_employees WHERE login=$1 AND COALESCE(status,'active')<>'inactive' LIMIT 1", [login])).rows[0] || null;
}

async function requireEmployee(db, user) {
    const emp = await employeeOf(db, user);
    if (!emp) throw error(403, 'Sizning akkauntingiz HR xodimiga biriktirilmagan. Rahbariyat bilan bog‘laning');
    return emp;
}

// ── Rasm ─────────────────────────────────────────────────────────────────────

// Kadr: aniq 360x480 PNG. Dalil rasmi aynan yuz tekshirilgan kadrning o'zi.
function frame(dataUrl) {
    let buf, img;
    try { buf = png.dataUrlToBuffer(dataUrl); } catch (e) { throw error(400, 'Rasm yuborilmadi'); }
    if (buf.length > MAX_PNG_BYTES) throw error(400, 'Rasm juda katta');
    try { img = png.decodePng(buf, { width: FRAME_W, height: FRAME_H }); }
    catch (e) { throw error(400, e.size ? 'Rasm o‘lchami noto‘g‘ri. Sahifani yangilab qayta urinib ko‘ring' : 'Rasm formati noto‘g‘ri'); }
    return { buf, img };
}

async function savePhoto(db, employeeId, purpose, data) {
    const id = randomUUID();
    await db.query('INSERT INTO face_att_photos(id,employee_id,purpose,mime,data) VALUES($1,$2,$3,$4,$5)', [id, employeeId, purpose, 'image/png', data]);
    return id;
}

async function analyzeSafe(analyzer, buf) {
    try { return await analyzer.analyze(buf); }
    catch (e) {
        if (e.status) throw e;
        if (/PNG/.test(e.message)) throw error(400, 'Rasm formati noto‘g‘ri');
        console.error('[face-attendance] yuz tahlili xatosi:', e.message);
        throw error(503, 'Yuzni tekshirib bo‘lmadi. Birozdan keyin qayta urinib ko‘ring');
    }
}

function withLock(key, fn) {
    if (inFlight.has(key)) return Promise.reject(error(429, 'Oldingi urinish hali tekshirilmoqda. Biroz kuting'));
    inFlight.add(key);
    return Promise.resolve().then(fn).finally(() => inFlight.delete(key));
}

// ── Yuz namunasi ─────────────────────────────────────────────────────────────

// 2-3 ta to'g'ri qaragan kadr: hammasida bitta yuz va bir-biriga mos bo'lishi shart.
async function buildDescriptors(db, analyzer, employeeId, frames, revealName, allowLookalike = false) {
    if (!Array.isArray(frames) || frames.length < 2 || frames.length > 3) throw error(400, '2 yoki 3 ta rasm kerak');
    const parsed = frames.map(frame);
    const descriptors = [];
    for (const f of parsed) {
        const r = await analyzeSafe(analyzer, f.buf);
        if (r.faces !== 1) throw error(422, rules.reasonText(r.faces > 1 ? 'many_faces' : 'no_face'));
        descriptors.push(r.descriptor);
    }
    for (let i = 0; i < descriptors.length; i++) for (let j = i + 1; j < descriptors.length; j++) {
        if (analyzer.distance(descriptors[i], descriptors[j]) > analyzer.MATCH_THRESHOLD) {
            throw error(422, 'Rasmlar bir-biriga mos kelmadi. Yorug‘ joyda, to‘g‘ri qarab qayta oling');
        }
    }
    const others = (await db.query(`SELECT f.employee_id,f.descriptors,he.name FROM face_att_faces f LEFT JOIN hr_employees he ON he.id=f.employee_id
        WHERE f.state='approved' AND f.employee_id<>$1`, [employeeId])).rows;
    const other = others.find(o => analyzer.bestDistance(descriptors[0], o.descriptors) <= analyzer.MATCH_THRESHOLD);
    if (other && !allowLookalike) {
        throw error(409, revealName ? `Bu yuz boshqa xodimga (${other.name || other.employee_id}) biriktirilgan`
            : 'Bu yuz boshqa xodimga biriktirilgan. Rahbariyat bilan bog‘laning');
    }
    return { descriptors, evidence: parsed[0].buf };
}

async function storeFace(pool, analyzer, { employeeId, frames, state, by, allowLookalike = false }) {
    const { descriptors, evidence } = await buildDescriptors(pool, analyzer, employeeId, frames, state === 'approved', allowLookalike);
    return transaction(pool, async db => {
        const old = (await db.query('SELECT photo_id,state FROM face_att_faces WHERE employee_id=$1 FOR UPDATE', [employeeId])).rows[0];
        if (state === 'pending' && old?.state === 'approved') throw error(409, 'Yuz namunangiz allaqachon tasdiqlangan');
        const photoId = await savePhoto(db, employeeId, 'enroll', evidence);
        const approved = state === 'approved';
        await db.query(`INSERT INTO face_att_faces(employee_id,descriptors,photo_id,state,submitted_by,reviewed_by,reviewed_at)
            VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(employee_id) DO UPDATE SET descriptors=EXCLUDED.descriptors,photo_id=EXCLUDED.photo_id,
            state=EXCLUDED.state,submitted_by=EXCLUDED.submitted_by,reviewed_by=EXCLUDED.reviewed_by,reviewed_at=EXCLUDED.reviewed_at,updated_at=NOW()`,
            [employeeId, JSON.stringify(descriptors), photoId, state, by, approved ? by : null, approved ? new Date() : null]);
        if (old?.photo_id) await db.query("DELETE FROM face_att_photos WHERE id=$1 AND purpose='enroll'", [old.photo_id]);
        bus.emit('event', { type: 'face', employeeId, state });
        return { state, photoId };
    });
}

// Xodim o'zi yuboradi → rahbariyat tasdiqlaydi
async function submitOwnFace(pool, analyzer, user, body) {
    const emp = await requireEmployee(pool, user);
    const current = (await pool.query('SELECT state FROM face_att_faces WHERE employee_id=$1', [emp.id])).rows[0];
    if (current?.state === 'approved') throw error(409, 'Yuz namunangiz allaqachon tasdiqlangan. O‘zgartirish uchun rahbariyatga murojaat qiling');
    const tries = (await pool.query(`SELECT COUNT(*)::int AS n FROM face_att_photos WHERE employee_id=$1 AND purpose='enroll'
        AND created_at > NOW() - INTERVAL '1 day'`, [emp.id])).rows[0].n;
    if (tries >= MAX_FACE_ATTEMPTS_PER_DAY) throw error(429, 'Bugun yuz namunasi juda ko‘p yuborildi. Ertaga qayta urinib ko‘ring');
    if (analyzer.hasCapacity && !analyzer.hasCapacity(3)) throw error(503, 'Hozir tekshiruv navbati band. Bir daqiqadan keyin qayta urinib ko‘ring');
    return withLock('face:' + emp.id, () => storeFace(pool, analyzer, { employeeId: emp.id, frames: body?.frames, state: 'pending', by: String(user.id) }));
}

// Rahbariyat xodim uchun o'zi oladi → darhol tasdiqlangan
async function enrollFor(pool, analyzer, user, employeeId, body) {
    requireManage(user);
    const emp = (await pool.query('SELECT id FROM hr_employees WHERE id=$1', [String(employeeId)])).rows[0];
    if (!emp) throw error(404, 'Xodim topilmadi');
    return withLock('face:' + emp.id, () => storeFace(pool, analyzer, { employeeId: emp.id, frames: body?.frames, state: 'approved', by: String(user.id),
        // 2026-12-23 (Abdulloh): rasmni admin/boshqaruvchi bergan bo'lsa «boshqa xodimga o'xshaydi» deb to'silmaydi —
        // kimning rasmi ekanini rahbar biladi. HR va xodimning o'zi yuborganda tekshiruv qoladi.
        allowLookalike: ['admin', 'boshqaruvchi', 'boshliq'].includes(user?.role) }));
}

async function reviewFace(pool, user, employeeId, decision) {
    requireManage(user);
    if (!['approve', 'reject', 'reset'].includes(decision)) throw error(400, 'Noto‘g‘ri amal');
    if (decision === 'reset') {
        const r = await pool.query('DELETE FROM face_att_faces WHERE employee_id=$1 RETURNING photo_id', [String(employeeId)]);
        if (r.rows[0]?.photo_id) await pool.query('DELETE FROM face_att_photos WHERE id=$1', [r.rows[0].photo_id]);
        bus.emit('event', { type: 'face', employeeId, state: 'none' });
        return { state: 'none' };
    }
    const state = decision === 'approve' ? 'approved' : 'rejected';
    const r = await pool.query(`UPDATE face_att_faces SET state=$2,reviewed_by=$3,reviewed_at=NOW(),updated_at=NOW()
        WHERE employee_id=$1 RETURNING state`, [String(employeeId), state, String(user.id)]);
    if (!r.rowCount) throw error(404, 'Yuz namunasi topilmadi');
    bus.emit('event', { type: 'face', employeeId, state });
    return { state };
}

async function faces(pool, user) {
    requireManage(user);
    const rows = (await pool.query(`SELECT he.id,he.name,he.role,he.login,f.state,f.photo_id,f.updated_at,f.reviewed_at
        FROM hr_employees he LEFT JOIN face_att_faces f ON f.employee_id=he.id
        WHERE COALESCE(he.status,'active')<>'inactive' ORDER BY (f.state='pending') DESC NULLS LAST, he.name`)).rows;
    return rows.map(r => ({ id: r.id, name: r.name, role: r.role, hasLogin: Boolean(String(r.login || '').trim()),
        state: r.state || 'none', photoId: r.photo_id || null, updatedAt: r.updated_at, reviewedAt: r.reviewed_at }));
}

// ── Belgilash ────────────────────────────────────────────────────────────────

function tashkentDatetime(at) {
    const local = new Date(new Date(at).getTime() + t.OFFSET_MS).toISOString().slice(0, 19);
    return `${local}+05:00`;
}

async function lastOkMark(db, employeeId, date) {
    return (await db.query(`SELECT status,datetime FROM face_att_marks WHERE employee_id=$1 AND local_date=$2 AND ok
        ORDER BY datetime DESC, created_at DESC LIMIT 1`, [employeeId, date])).rows[0] || null;
}

async function me(pool, user, now = new Date()) {
    const date = t.tashkentDate(now);
    // Bog'lanmagan akkaunt: 403 o'rniga bo'sh holat (UI «HR xodimiga biriktirilmagan» kartasini ko'rsatadi)
    const emp = await employeeOf(pool, user);
    if (!emp) return { employee: null, linked: false, face: 'none', date, last: null, next: [], today: [], message: 'Sizning akkauntingiz HR xodimiga biriktirilmagan. Rahbariyat bilan bog‘laning' };
    const [face, last, settings, todays, selfReport] = await Promise.all([
        pool.query('SELECT state FROM face_att_faces WHERE employee_id=$1', [emp.id]).then(r => r.rows[0]),
        lastOkMark(pool, emp.id, date),
        getSettings(pool),
        pool.query(`SELECT status,datetime,source,self_reported,verified_at FROM face_att_marks WHERE employee_id=$1 AND local_date=$2 AND ok ORDER BY datetime`, [emp.id, date]).then(r => r.rows),
        selfReportAllowed(pool, emp.id),
    ]);
    const yesterdayOpen = selfReport ? await openYesterday(pool, emp.id, date) : null;
    return {
        employee: { id: emp.id, name: emp.name },
        face: face?.state || 'none',
        date,
        last: last ? last.status : null,
        next: rules.nextAllowed(last?.status),
        today: todays.map(m => ({ status: m.status, label: KIND_LABELS[m.status], time: String(m.datetime).slice(11, 16), source: m.source,
            selfReported: Boolean(m.self_reported), verifiedTime: m.self_reported && m.verified_at ? String(m.verified_at).slice(11, 16) : '' })),
        // Faqat flagli xodimlar uchun: o'z vaqtini kiritish va kecha ochiq qolgan Keldim
        selfReport,
        yesterdayOpen,
        nowClock: t.tashkentClock(now),
        office: { name: settings.office.name, radius: settings.office.radius, lat: settings.office.lat, lng: settings.office.lng },
        checkTurnDirection: settings.checkTurnDirection,
    };
}

async function challenge(pool, user, now = new Date()) {
    const emp = await requireEmployee(pool, user);
    await pool.query("DELETE FROM face_att_challenges WHERE expires_at < NOW() - INTERVAL '1 day'");
    const n = (await pool.query('SELECT COUNT(*)::int AS n FROM face_att_challenges WHERE employee_id=$1 AND expires_at > $2',
        [emp.id, new Date(now.getTime() - 86400000)])).rows[0].n;
    if (n >= 40) throw error(429, 'Bugungi urinishlar soni tugadi. Rahbariyat bilan bog‘laning');
    const id = randomUUID();
    const direction = randomInt(2) ? 'left' : 'right';
    await pool.query('INSERT INTO face_att_challenges(id,employee_id,direction,expires_at) VALUES($1,$2,$3,$4)',
        [id, emp.id, direction, new Date(now.getTime() + CHALLENGE_TTL_SECONDS * 1000)]);
    return { id, direction, expiresIn: CHALLENGE_TTL_SECONDS };
}

// body: { kind: in|out|break, challenge, frame, turned, location: {lat,lng,accuracy} }
async function check(pool, analyzer, user, body, meta = {}) {
    const emp = await requireEmployee(pool, user);
    const kind = String(body?.kind || '');
    if (!['in', 'out', 'break'].includes(kind)) throw error(400, 'Noto‘g‘ri belgi turi');
    return withLock('check:' + emp.id, () => checkLocked(pool, analyzer, emp, kind, body, meta));
}

async function checkLocked(pool, analyzer, emp, kind, body, meta) {
    const now = meta.now || new Date();
    const today = t.tashkentDate(now);
    const settings = await getSettings(pool);
    const tries = (await pool.query('SELECT COUNT(*)::int AS n FROM face_att_marks WHERE employee_id=$1 AND local_date=$2', [emp.id, today])).rows[0].n;
    const easy = require('../faceTempExempt').isEasyFace(emp.id, today); // yengil rejim — lokatsiya/yuz sababli rad etilmaydi
    if (!easy && tries >= MAX_CHECKS_PER_DAY) throw error(429, 'Bugungi urinishlar soni tugadi. Rahbariyat bilan bog‘laning');
    // O'z vaqtini kiritish (flagsiz xodim yuborsa — 403). reported: { date, minutes, clock } | null
    const reported = await resolveReported(pool, emp, kind, body, now);
    const date = reported ? reported.date : today;
    const yesterdayMode = date !== today;
    const last = await lastOkMark(pool, emp.id, date);
    if (!yesterdayMode && !rules.nextAllowed(last?.status).includes(kind)) throw error(409, rules.reasonText('wrong_order'), 'wrong_order');
    const face = (await pool.query("SELECT descriptors FROM face_att_faces WHERE employee_id=$1 AND state='approved'", [emp.id])).rows[0];
    if (!face) throw error(409, rules.reasonText('no_face_profile'), 'no_face_profile');
    const ch = (await pool.query('SELECT direction,expires_at,used_at FROM face_att_challenges WHERE id=$1 AND employee_id=$2',
        [String(body?.challenge || ''), emp.id])).rows[0];
    if (!ch || ch.used_at || new Date(ch.expires_at) < now) throw error(409, 'Urinish vaqti tugadi. Qaytadan boshlang', 'challenge');
    const front = frame(body?.frame), turnedFrame = frame(body?.turned);
    if (analyzer.hasCapacity && !analyzer.hasCapacity(2)) throw error(503, 'Hozir tekshiruv navbati band. Bir necha soniyadan keyin qayta urinib ko‘ring');
    const frameHash = png.dhash(front.img);

    // Joylashuv: GPS bino radiusida yoki so'rov ofis internetidan (IP ro'yxati) kelgan.
    const gps = rules.checkLocation(settings, body?.location);
    const viaIp = rules.ipAllowed(meta.ip, settings.officeIps);
    const locOk = gps.ok || viaIp;
    const lat = Number(body?.location?.lat), lng = Number(body?.location?.lng);
    // Bino tashqarisidagi urinishda aniq koordinata saqlanmaydi (ko'pincha uy manzili) — faqat masofa.
    const record = { lat: locOk && Number.isFinite(lat) ? lat : null, lng: locOk && Number.isFinite(lng) ? lng : null,
        accuracy: gps.accuracy ?? null, distance: gps.distance ?? null, method: gps.ok ? 'gps' : viaIp ? 'ip' : '',
        faceDistance: null, yawDelta: null, descriptor: null };

    let reason = locOk ? '' : (gps.reason === 'low_accuracy' && !settings.officeIps.length ? 'low_accuracy_phone' : gps.reason);
    let frontResult = null;
    if (!reason) {
        frontResult = await analyzeSafe(analyzer, front.buf);
        if (!frontResult.faces || !frontResult.descriptor) reason = 'no_face';
    }
    if (!reason) {
        record.descriptor = frontResult.descriptor;
        record.faceDistance = analyzer.bestDistance(frontResult.descriptor, face.descriptors);
        if (!(record.faceDistance <= analyzer.MATCH_THRESHOLD)) reason = 'mismatch';
    }
    if (!reason) {
        const recent = (await pool.query(`SELECT descriptor,frame_hash FROM face_att_marks WHERE employee_id=$1
            AND (descriptor IS NOT NULL OR frame_hash IS NOT NULL) ORDER BY created_at DESC LIMIT 120`, [emp.id])).rows;
        if (recent.some(r => (r.descriptor && analyzer.distance(frontResult.descriptor, r.descriptor) < REPLAY_DISTANCE)
            || (r.frame_hash && png.hamming(frameHash, r.frame_hash) <= REPLAY_HAMMING))) reason = 'replay';
    }
    if (!reason) {
        // Ikkinchi kadr: faqat shu odam ekanini taniydi (bosh burilishi/yo'nalishi endi talab qilinmaydi)
        const turned = await analyzeSafe(analyzer, turnedFrame.buf);
        record.yawDelta = Number.isFinite(turned?.yaw) && Number.isFinite(frontResult?.yaw) ? Math.abs(turned.yaw - frontResult.yaw) : null;
        if (!turned?.faces || !turned.descriptor) reason = 'no_face_turned';
        else if (!(analyzer.bestDistance(turned.descriptor, face.descriptors) <= TURNED_MATCH_THRESHOLD)) reason = 'mismatch';
    }

    let easyNote = '';
    if (easy && reason && reason !== 'outside') { easyNote = `Yengil rejim: ${rules.reasonText(reason)}`.slice(0, 300); reason = ''; }
    const id = randomUUID();
    await transaction(pool, async db => {
        await db.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['face_att:' + emp.id]);
        const used = await db.query('UPDATE face_att_challenges SET used_at=NOW() WHERE id=$1 AND used_at IS NULL', [String(body.challenge)]);
        if (!used.rowCount) throw error(409, 'Urinish vaqti tugadi. Qaytadan boshlang', 'challenge');
        if (!reason) {
            const lastTx = await lastOkMark(db, emp.id, date);
            const allowed = yesterdayMode ? ['in', 'break'].includes(lastTx?.status) : rules.nextAllowed(lastTx?.status).includes(kind);
            if (!allowed) throw error(409, rules.reasonText('wrong_order'), 'wrong_order');
            if (reported && lastTx && reported.minutes < markMinutes(lastTx.datetime)) throw error(409, rules.reasonText('wrong_order'), 'wrong_order');
        }
        const verifiedAt = tashkentDatetime(now);
        const markDatetime = reported && !reason ? `${date}T${reported.clock}:00+05:00` : verifiedAt;
        // Dalil rasmi — tekshirilgan kadrning o'zi (2 barobar kichraytirilgan). Bino tashqarisida rasm saqlanmaydi.
        const photoId = locOk || easyNote ? await savePhoto(db, emp.id, 'check', png.encodePng(png.halve(front.img))) : null;
        await db.query(`INSERT INTO face_att_marks(id,employee_id,local_date,datetime,status,ok,reason,lat,lng,accuracy,distance_m,location_method,
            face_distance,yaw_delta,descriptor,frame_hash,photo_id,source,created_by,ip,user_agent,self_reported,reported_time,verified_at,note)
            VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'faceid',$18,$19,$20,$21,$22,$23,$24)`,
            [id, emp.id, reason ? today : date, reason ? verifiedAt : markDatetime, kind, !reason, reason, record.lat, record.lng, record.accuracy, record.distance, record.method,
                Number.isFinite(record.faceDistance) ? record.faceDistance : null, record.yawDelta,
                record.descriptor ? JSON.stringify(record.descriptor) : null, locOk ? frameHash : null, photoId, String(meta.userId || ''),
                String(meta.ip || '').slice(0, 64), String(meta.userAgent || '').slice(0, 300),
                Boolean(reported) && !reason, reported ? reported.clock : null, verifiedAt, easyNote]);
    });
    if (reason) {
        bus.emit('event', { type: 'attempt', employeeId: emp.id, kind, reason });
        return { ok: false, reason, message: rules.reasonText(reason), distance: record.distance };
    }
    bus.emit('event', { type: 'mark', employeeId: emp.id, kind, date });
    return { ok: true, kind, label: KIND_LABELS[kind], clock: reported ? reported.clock : t.tashkentClock(now), date, distance: record.distance,
        selfReported: Boolean(reported), verifiedClock: t.tashkentClock(now),
        faceScore: Number.isFinite(record.faceDistance) ? Math.max(0, Math.min(100, Math.round((1 - record.faceDistance) * 100))) : null };
}

// Rahbariyat qo'lda belgi qo'yadi (telefon buzilgan, internet yo'q va h.k.) — sababi bilan, jurnalda ko'rinadi.
async function manualMark(pool, user, body) {
    requireManage(user);
    // 7-bosqich: Face ID belgisini qo'lda qo'yish — faqat admin (Boshqaruvchi = admin)
    if (require('../../../js/roleMenu').roleKeyOf(user) !== 'admin') throw error(403, 'Face ID belgisini qo‘lda faqat admin qo‘yadi');
    const employeeId = String(body?.employeeId || '');
    const date = String(body?.date || '');
    const clock = String(body?.time || '');
    const kind = String(body?.kind || '');
    const note = String(body?.note || '').trim().slice(0, 300);
    if (!t.isDate(date) || t.parseClock(clock) == null) throw error(400, 'Sana yoki vaqt noto‘g‘ri');
    if (!['in', 'out', 'break'].includes(kind)) throw error(400, 'Noto‘g‘ri belgi turi');
    if (!note) throw error(400, 'Sababini yozing');
    const emp = (await pool.query('SELECT id FROM hr_employees WHERE id=$1', [employeeId])).rows[0];
    if (!emp) throw error(404, 'Xodim topilmadi');
    const id = randomUUID();
    await pool.query(`INSERT INTO face_att_marks(id,employee_id,local_date,datetime,status,ok,source,note,created_by)
        VALUES($1,$2,$3,$4,$5,TRUE,'manual',$6,$7)`, [id, emp.id, date, `${date}T${clock}:00+05:00`, kind, note, String(user.email || user.id)]);
    bus.emit('event', { type: 'mark', employeeId: emp.id, kind, date });
    return { ok: true, id };
}

async function deleteMark(pool, user, id) {
    requireManage(user);
    const r = await pool.query('UPDATE face_att_marks SET ok=FALSE, reason=$2 WHERE id=$1 AND ok RETURNING employee_id,local_date',
        [String(id), `bekor qilindi: ${String(user.email || user.id)}`]);
    if (!r.rowCount) throw error(404, 'Belgi topilmadi');
    bus.emit('event', { type: 'mark', employeeId: r.rows[0].employee_id });
    return { ok: true };
}

// ── O'qish (HR doskasi, bot, jarimalar) ──────────────────────────────────────

// Clockster belgisi bilan bir xil shakl (attendanceCalc shu shaklni kutadi)
async function loadMarks(pool, from, to, employeeIds = null) {
    const params = [from, to];
    let filter = '';
    if (Array.isArray(employeeIds)) {
        if (!employeeIds.length) return [];
        params.push(employeeIds.map(String));
        filter = 'AND employee_id = ANY($3::text[])';
    }
    const { rows } = await pool.query(`SELECT id,employee_id,to_char(local_date,'YYYY-MM-DD') AS local_date,datetime,status,source,photo_id,note,self_reported,verified_at
        FROM face_att_marks WHERE ok AND local_date BETWEEN $1 AND $2 ${filter} ORDER BY datetime`, params);
    return rows.map(r => ({
        id: r.id, employee_id: r.employee_id, local_date: r.local_date, datetime: r.datetime, status: r.status,
        source: r.source, note: r.note, photo_url: r.photo_id ? `/api/face-attendance/photos/${r.photo_id}` : '',
        self_reported: Boolean(r.self_reported), verified_at: r.self_reported ? String(r.verified_at || '') : '',
    }));
}

// Kuzatuv boshlangan sana: birinchi muvaffaqiyatli belgi kuni (undan oldingi kunlar «ma'lumot yo'q»)
async function trackingSince(pool) {
    const r = (await pool.query("SELECT to_char(MIN(local_date),'YYYY-MM-DD') AS d FROM face_att_marks WHERE ok")).rows[0];
    return r?.d || '';
}

async function attempts(pool, user, date) {
    requireManage(user);
    const d = t.isDate(date) ? date : t.tashkentDate();
    const rows = (await pool.query(`SELECT m.id,m.employee_id,he.name,m.datetime,m.status,m.ok,m.reason,m.distance_m,m.location_method,
        m.face_distance,m.photo_id,m.source,m.note,m.self_reported,m.verified_at FROM face_att_marks m LEFT JOIN hr_employees he ON he.id=m.employee_id
        WHERE m.local_date=$1 ORDER BY m.datetime DESC LIMIT 500`, [d])).rows;
    return rows.map(r => ({ id: r.id, employeeId: r.employee_id, name: r.name || r.employee_id, time: String(r.datetime).slice(11, 16),
        status: r.status, label: KIND_LABELS[r.status], ok: r.ok, reason: r.reason, reasonText: r.ok ? '' : (rules.REASONS[r.reason] || r.reason),
        distance: r.distance_m, method: r.location_method, source: r.source, note: r.note,
        selfReported: Boolean(r.self_reported), verifiedTime: r.self_reported && r.verified_at ? String(r.verified_at).slice(11, 16) : '',
        faceScore: r.face_distance == null ? null : Math.max(0, Math.min(100, Math.round((1 - r.face_distance) * 100))),
        photoUrl: r.photo_id ? `/api/face-attendance/photos/${r.photo_id}` : '' }));
}

async function photo(pool, user, id) {
    const row = (await pool.query('SELECT employee_id,mime,data FROM face_att_photos WHERE id=$1', [String(id)])).rows[0];
    if (!row) throw error(404, 'Rasm topilmadi');
    if (!canManage(user)) {
        const emp = await employeeOf(pool, user);
        if (!emp || emp.id !== row.employee_id) throw error(403, 'Ruxsat yo‘q');
    }
    return row;
}

// Eski tekshiruv rasmlari (sozlamadagi muddatdan eski) o'chiriladi; yuz namunasi rasmlari qoladi.
async function cleanupPhotos(pool) {
    const s = await getSettings(pool);
    const r = await pool.query(`DELETE FROM face_att_photos WHERE purpose='check' AND created_at < NOW() - ($1 || ' days')::interval`, [String(s.photoRetentionDays)]);
    if (r.rowCount) await pool.query('UPDATE face_att_marks SET photo_id=NULL WHERE photo_id IS NOT NULL AND photo_id NOT IN (SELECT id FROM face_att_photos)');
    return r.rowCount;
}

// Faqat yuz tekshiruvi (bino tekshiruvisiz) — ish safari / javob so'rash oqimlari uchun (realflow.js).
// Natija: { reason, front, frameHash, descriptor, faceDistance, yawDelta }. Challenge ishlatilgan deb belgilanadi.
async function verifyFaceOnly(pool, analyzer, emp, body, now = new Date()) {
    const face = (await pool.query("SELECT descriptors FROM face_att_faces WHERE employee_id=$1 AND state='approved'", [emp.id])).rows[0];
    if (!face) throw error(409, rules.reasonText('no_face_profile'), 'no_face_profile');
    const ch = (await pool.query('SELECT direction,expires_at,used_at FROM face_att_challenges WHERE id=$1 AND employee_id=$2',
        [String(body?.challenge || ''), emp.id])).rows[0];
    if (!ch || ch.used_at || new Date(ch.expires_at) < now) throw error(409, 'Urinish vaqti tugadi. Qaytadan boshlang', 'challenge');
    const front = frame(body?.frame), turnedFrame = frame(body?.turned);
    const settings = await getSettings(pool);
    const used = await pool.query('UPDATE face_att_challenges SET used_at=NOW() WHERE id=$1 AND used_at IS NULL', [String(body.challenge)]);
    if (!used.rowCount) throw error(409, 'Urinish vaqti tugadi. Qaytadan boshlang', 'challenge');
    const out = { reason: '', front, frameHash: png.dhash(front.img), descriptor: null, faceDistance: null, yawDelta: null };
    const fr = await analyzeSafe(analyzer, front.buf);
    if (!fr.faces || !fr.descriptor) { out.reason = 'no_face'; return out; }
    out.descriptor = fr.descriptor;
    out.faceDistance = analyzer.bestDistance(fr.descriptor, face.descriptors);
    if (!(out.faceDistance <= analyzer.MATCH_THRESHOLD)) { out.reason = 'mismatch'; return out; }
    const recent = (await pool.query(`SELECT descriptor,frame_hash FROM face_att_marks WHERE employee_id=$1
        AND (descriptor IS NOT NULL OR frame_hash IS NOT NULL) ORDER BY created_at DESC LIMIT 120`, [emp.id])).rows;
    if (recent.some(r => (r.descriptor && analyzer.distance(fr.descriptor, r.descriptor) < REPLAY_DISTANCE)
        || (r.frame_hash && png.hamming(out.frameHash, r.frame_hash) <= REPLAY_HAMMING))) { out.reason = 'replay'; return out; }
    const turned = await analyzeSafe(analyzer, turnedFrame.buf);
    out.yawDelta = Number.isFinite(turned?.yaw) && Number.isFinite(fr?.yaw) ? Math.abs(turned.yaw - fr.yaw) : null;
    if (!turned?.faces || !turned.descriptor) out.reason = 'no_face_turned';
    else if (!(analyzer.bestDistance(turned.descriptor, face.descriptors) <= TURNED_MATCH_THRESHOLD)) out.reason = 'mismatch';
    return out;
}

module.exports = {
    bus, initSchema, transaction, getSettings, saveSettings, canManage, employeeOf,
    submitOwnFace, enrollFor, reviewFace, faces, me, challenge, check, manualMark, deleteMark,
    loadMarks, trackingSince, selfReportAllowed, openYesterday, attempts, photo, cleanupPhotos, tashkentDatetime, KIND_LABELS,
    FRAME_W, FRAME_H, verifyFaceOnly, savePhoto, withLock, requireEmployee, lastOkMark, error,
};
