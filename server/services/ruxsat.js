'use strict';
// Ruxsat so'rash va kelmagan kun jarimasi (direktor qoidalari, 2026-12-07).
//   1) «Ishga kelmaslik» arizasi: kelgusi 7 kun ichidan 1–3 ish kuni, sana >= bugun+2 (ertangi kun QULF), sabab majburiy.
//   2) «Ishga kech qolish» arizasi: bugun yoki keyingi ish kuni, ish boshlanishidan kamida 1 soat oldin; ish boshlanguncha
//      tasdiqlanmasa — 'expired' (ruxsat berilmagan, kechikish jarimasi odatdagidek).
//   3) Tasdiq: faqat admin va boshqaruvchi. Tasdiqlangan «kelmaslik» kunlari davomatda ta'til kabi (attendanceQuery.leaves).
//   4) Kun oxiri: Keldim yo'q, ruxsat yo'q ish kuni → staff_absence_days 'pending' → admin pop-up «Javob so'raganmi?».
//      Ha → 'excused' (kun ruxsat), Yo'q → darhol jarima, ertasi 08:00 gacha javob yo'q → avto jarima.
//   5) Jarimalangan kun uchun xodimdan majburiy izoh (kirishda) — izoh rahbariyatga va jarima yozuviga ko'rinadi.
// Ozodlar: admin va boshqaruvchi (penalties.lateExemptIds — LATE_EXEMPT bilan yagona ro'yxat).

const { randomUUID } = require('crypto');
const t = require('./faceAttendance/time');

const DEFAULT_AMOUNT = 100000;
const DAY_END_FALLBACK = 20 * 60;   // grafik oxiri topilmasa — 20:00
const AUTO_PENALTY_AT = 8 * 60;     // ertasi kuni 08:00 (Toshkent)
const LATE_LEAD_MIN = 60;           // kech qolish arizasi — ish boshlanishidan kamida 1 soat oldin
const APPROVE_ROLES = new Set(['admin', 'boshqaruvchi']);

const SCHEMA = `
CREATE TABLE IF NOT EXISTS staff_permits (
 id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('absent','late')),
 dates DATE[] NOT NULL, until_clock TEXT NOT NULL DEFAULT '', reason TEXT NOT NULL DEFAULT '',
 status TEXT NOT NULL DEFAULT 'pending', created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), created_by TEXT NOT NULL DEFAULT '',
 decided_by TEXT NOT NULL DEFAULT '', decided_at TIMESTAMPTZ, decision_note TEXT NOT NULL DEFAULT '', seen_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS staff_permits_emp ON staff_permits(employee_id, created_at DESC);
CREATE INDEX IF NOT EXISTS staff_permits_status ON staff_permits(status, created_at DESC);
CREATE TABLE IF NOT EXISTS staff_absence_days (
 employee_id TEXT NOT NULL, local_date DATE NOT NULL, state TEXT NOT NULL DEFAULT 'pending',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), decided_by TEXT NOT NULL DEFAULT '', decided_at TIMESTAMPTZ,
 penalty_id TEXT, explanation TEXT NOT NULL DEFAULT '', explained_at TIMESTAMPTZ,
 PRIMARY KEY (employee_id, local_date)
);
CREATE INDEX IF NOT EXISTS staff_absence_days_state ON staff_absence_days(state, local_date);
`;
let ready = null;
function initSchema(pool) { if (!ready) ready = pool.query(SCHEMA).catch(e => { ready = null; throw e; }); return ready; }

const fail = (status, message, code) => Object.assign(new Error(message), { status, code });
const clean = (v, max) => String(v == null || typeof v === 'object' ? '' : v).replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const roleKey = user => require('../../js/roleMenu').roleKeyOf(user);
const canApprove = user => Boolean(user) && APPROVE_ROLES.has(roleKey(user)) && user.realRole !== 'administrator';
const day = v => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : String(v || '').slice(0, 10));
const addDays = (d, n) => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

// ── Sozlama (jarima summasi) ───────────────────────────────────────────────
async function getSettings(pool) {
    try {
        const { rows } = await pool.query("SELECT data FROM json_data WHERE key='ruxsatSettings'");
        const a = Math.round(Number(rows[0]?.data?.absentAmount));
        return { absentAmount: Number.isSafeInteger(a) && a >= 0 ? a : DEFAULT_AMOUNT };
    } catch { return { absentAmount: DEFAULT_AMOUNT }; }
}
async function saveSettings(pool, user, body) {
    if (!canApprove(user)) throw fail(403, 'Faqat admin yoki boshqaruvchi');
    const a = Math.round(Number(body?.absentAmount));
    if (!Number.isSafeInteger(a) || a < 0 || a > 10000000) throw fail(400, 'Jarima summasi noto‘g‘ri');
    await pool.query(`INSERT INTO json_data(key,data) VALUES('ruxsatSettings',$1::jsonb)
        ON CONFLICT (key) DO UPDATE SET data=EXCLUDED.data`, [JSON.stringify({ absentAmount: a })]);
    return { absentAmount: a };
}

// ── Xodim konteksti (grafik, ta'til) ───────────────────────────────────────
async function staffContext() {
    const aq = require('./attendanceQuery');
    return aq.loadContext();
}
async function staffOf(employeeId) {
    const { staff, settings, dataSince } = await staffContext();
    return { s: staff.find(x => x.id === String(employeeId)) || null, settings, dataSince };
}
function workInfo(s, date) {
    const calc = require('./attendanceCalc');
    const sch = calc.scheduleForDate(s.schedule, date);
    const off = calc.isDayOff(sch, date);
    return { off, start: t.parseClock(sch.start), end: t.parseClock(sch.end), startText: sch.start, endText: sch.end };
}

// ── Xodim: arizalar ────────────────────────────────────────────────────────
// Kelgusi 7 kun: har biri {date, off, locked}; ertangi kun doim qulf («juda kech»)
async function absentOptions(s, now) {
    const today = t.tashkentDate(now);
    const out = [];
    for (let i = 1; i <= 7; i++) {
        const d = addDays(today, i);
        const w = workInfo(s, d);
        out.push({ date: d, off: w.off, locked: i < 2 });
    }
    return out;
}

function validateAbsentDates(dates, opts) {
    const list = [...new Set((Array.isArray(dates) ? dates : []).map(String))];
    if (list.length < 1 || list.length > 3) throw fail(400, '1 tadan 3 tagacha kun tanlang', 'count');
    for (const d of list) {
        if (!t.isDate(d)) throw fail(400, 'Sana noto‘g‘ri');
        const o = opts.find(x => x.date === d);
        if (!o) throw fail(400, 'Faqat kelgusi 7 kun ichidagi sanani tanlang', 'range');
        if (o.locked) throw fail(409, 'Bu kun uchun ruxsat so‘rashga juda kech', 'too_late');
        if (o.off) throw fail(400, 'Dam olish kuni uchun ruxsat kerak emas', 'day_off');
    }
    return list.sort();
}

async function employee(pool, user) {
    return require('./faceAttendance').requireEmployee(pool, user);
}

async function requestAbsent(pool, user, body, now = new Date()) {
    await initSchema(pool);
    const emp = await employee(pool, user);
    const { s } = await staffOf(emp.id);
    if (!s) throw fail(403, 'Xodim topilmadi');
    const dates = validateAbsentDates(body?.dates, await absentOptions(s, now));
    const reason = clean(body?.reason, 500);
    if (reason.length < 3) throw fail(400, 'Sababni yozing', 'reason_required');
    const clash = (await pool.query(`SELECT 1 FROM staff_permits WHERE employee_id=$1 AND kind='absent'
        AND status IN ('pending','approved') AND dates && $2::date[] LIMIT 1`, [emp.id, dates])).rows[0];
    if (clash) throw fail(409, 'Bu kunlarga ariza allaqachon yuborilgan', 'duplicate');
    const id = randomUUID();
    await pool.query(`INSERT INTO staff_permits(id,employee_id,kind,dates,reason,created_by) VALUES($1,$2,'absent',$3::date[],$4,$5)`,
        [id, emp.id, dates, reason, String(user.email || user.id || '')]);
    notifyApprovers(`📝 <b>${esc(emp.name)}</b> ishga kelmaslik uchun ruxsat so‘radi: ${dates.join(', ')}\nSabab: ${esc(reason)}\n\nShu yerdan tasdiqlang yoki CRM / Jamoa App → HR → Davomat → «Ruxsat arizalari».`, id);
    return { ok: true, id, dates };
}

// Keyingi ish kuni (bugundan keyin, 7 kun ichida)
function nextWorkDay(s, today) {
    for (let i = 1; i <= 7; i++) { const d = addDays(today, i); if (!workInfo(s, d).off) return d; }
    return null;
}

async function requestLate(pool, user, body, now = new Date()) {
    await initSchema(pool);
    const emp = await employee(pool, user);
    const { s } = await staffOf(emp.id);
    if (!s) throw fail(403, 'Xodim topilmadi');
    const today = t.tashkentDate(now);
    const date = String(body?.date || today);
    const allowed = [today, nextWorkDay(s, today)].filter(Boolean);
    if (!allowed.includes(date)) throw fail(400, 'Faqat bugungi yoki keyingi ish kuni uchun so‘rash mumkin', 'range');
    const w = workInfo(s, date);
    if (w.off || w.start == null) throw fail(400, 'Bu kun dam olish kuni', 'day_off');
    const nowMin = t.tashkentMinutes(now);
    if (date === today && nowMin >= w.start)
        throw fail(409, 'Siz allaqachon kechga qoldingiz — ruxsat so‘rashga juda kech. Sizga jarima qo‘llanildi', 'already_late');
    if (date === today && nowMin > w.start - LATE_LEAD_MIN)
        throw fail(409, `Ish boshlanishiga (${w.startText}) 1 soatdan kam qoldi — ruxsat so‘rashga juda kech. Ariza ish boshlanishidan kamida 1 soat oldin yuboriladi`, 'too_late');
    const until = t.parseClock(body?.until);
    if (until == null) throw fail(400, 'Qachongacha kelishingizni kiriting (SS:DD)', 'until_required');
    if (until <= w.start) throw fail(400, `Vaqt ish boshlanishidan (${w.startText}) keyin bo‘lsin`, 'until_bad');
    if (w.end != null && until >= w.end) throw fail(400, 'Bu vaqt ish tugashidan keyin — «Ishga kelmaslik» arizasini yuboring', 'until_bad');
    const reason = clean(body?.reason, 500);
    if (reason.length < 3) throw fail(400, 'Sababni yozing', 'reason_required');
    const dup = (await pool.query(`SELECT 1 FROM staff_permits WHERE employee_id=$1 AND kind='late' AND status IN ('pending','approved')
        AND dates && ARRAY[$2::date] LIMIT 1`, [emp.id, date])).rows[0];
    if (dup) throw fail(409, 'Bu kun uchun ariza allaqachon yuborilgan', 'duplicate');
    const id = randomUUID();
    await pool.query(`INSERT INTO staff_permits(id,employee_id,kind,dates,until_clock,reason,created_by) VALUES($1,$2,'late',ARRAY[$3::date],$4,$5,$6)`,
        [id, emp.id, date, t.clock(until), reason, String(user.email || user.id || '')]);
    notifyApprovers(`⏱ <b>${esc(emp.name)}</b> ${date} kuni ${t.clock(until)} gacha kech qolish uchun ruxsat so‘radi (grafik ${w.startText}).\nSabab: ${esc(reason)}\nIsh boshlanguncha tasdiqlanmasa — rad hisoblanadi.`, id);
    return { ok: true, id, date, until: t.clock(until) };
}

// Ish boshlangan, lekin hali «kutilmoqda» kech qolish arizalari → 'expired'
async function expireLate(pool, now = new Date()) {
    await initSchema(pool);
    const today = t.tashkentDate(now);
    const rows = (await pool.query(`SELECT id, employee_id, to_char(dates[1],'YYYY-MM-DD') AS d FROM staff_permits
        WHERE kind='late' AND status='pending' AND dates[1] <= $1::date`, [today])).rows;
    if (!rows.length) return 0;
    const { staff } = await staffContext();
    let n = 0;
    for (const r of rows) {
        const s = staff.find(x => x.id === r.employee_id);
        const start = s ? workInfo(s, r.d).start : null;
        if (r.d < today || start == null || t.tashkentMinutes(now) >= start) {
            n += (await pool.query(`UPDATE staff_permits SET status='expired', decided_by='Tizim', decided_at=NOW(),
                decision_note='Ish boshlanguncha tasdiqlanmadi' WHERE id=$1 AND status='pending'`, [r.id])).rowCount;
        }
    }
    return n;
}

async function rowsToPermits(pool, rows) {
    return rows.map(r => ({
        id: r.id, employeeId: r.employee_id, name: r.name || r.employee_id, role: r.role || '', kind: r.kind,
        dates: (r.dates || []).map(day), until: r.until_clock, reason: r.reason, status: r.status,
        createdAt: r.created_at, decidedBy: r.decided_by, decidedAt: r.decided_at, note: r.decision_note,
    }));
}

const NOTICE = {
    expired: 'Ruxsat berilmadi deb hisoblandi, jarima qo‘llanildi',
    rejected: 'Ruxsat rad etildi',
    approved: 'Ruxsat tasdiqlandi',
};

async function me(pool, user, now = new Date()) {
    await initSchema(pool);
    await expireLate(pool, now).catch(() => 0);
    const emp = await require('./faceAttendance').employeeOf(pool, user);
    const base = { canApprove: canApprove(user), amount: (await getSettings(pool)).absentAmount };
    if (!emp) return { linked: false, ...base, permits: [], explain: [], notices: [], absentOptions: [], lateDates: [] };
    const { s } = await staffOf(emp.id);
    const today = t.tashkentDate(now);
    const permits = await rowsToPermits(pool, (await pool.query(`SELECT * FROM staff_permits WHERE employee_id=$1 ORDER BY created_at DESC LIMIT 20`, [emp.id])).rows);
    const explain = await pendingExplanations(pool, emp.id);
    const notices = permits.filter(p => ['expired', 'rejected', 'approved'].includes(p.status) && p.decidedAt
        && Date.now() - new Date(p.decidedAt).getTime() < 3 * 864e5).slice(0, 5)
        .map(p => ({ id: p.id, status: p.status, text: NOTICE[p.status], kind: p.kind, dates: p.dates }));
    const lateDates = s ? [today, nextWorkDay(s, today)].filter(Boolean).map(d => {
        const w = workInfo(s, d);
        const left = d === today ? w.start - t.tashkentMinutes(now) : Infinity;
        return { date: d, start: w.startText, end: w.endText, off: w.off,
            state: w.off ? 'off' : left <= 0 ? 'started' : left < LATE_LEAD_MIN ? 'too_late' : 'ok' };
    }) : [];
    return { linked: true, ...base, today, permits, explain, notices, absentOptions: s ? await absentOptions(s, now) : [], lateDates,
        permitToday: permits.some(p => p.kind === 'absent' && p.status === 'approved' && p.dates.includes(today)) };
}

// ── Rahbariyat: arizalar ───────────────────────────────────────────────────
async function decidePermit(pool, user, id, body, now = new Date()) {
    if (!canApprove(user)) throw fail(403, 'Ruxsatni faqat admin yoki boshqaruvchi tasdiqlaydi');
    await initSchema(pool);
    await expireLate(pool, now);
    const act = String(body?.action || '');
    if (!['approve', 'reject'].includes(act)) throw fail(400, 'Noto‘g‘ri amal');
    const note = clean(body?.note, 300);
    const by = String(user.name || user.email || user.id || '');
    const r = (await pool.query(`UPDATE staff_permits SET status=$2, decided_by=$3, decided_at=NOW(), decision_note=$4
        WHERE id=$1 AND status='pending' RETURNING *`, [String(id), act === 'approve' ? 'approved' : 'rejected', by, note])).rows[0];
    if (!r) {
        const cur = (await pool.query('SELECT status FROM staff_permits WHERE id=$1', [String(id)])).rows[0];
        if (!cur) throw fail(404, 'Ariza topilmadi');
        throw fail(409, cur.status === 'expired' ? 'Ish boshlandi — ariza vaqtida tasdiqlanmadi (rad hisoblandi)' : 'Bu ariza bo‘yicha qaror allaqachon qabul qilingan', 'decided');
    }
    if (act === 'approve') {
        // Tasdiqlangan kunlardagi avto kechikish / kelmaslik jarimalari bekor qilinadi (ruxsatli kun — jarima yo'q)
        const dates = (r.dates || []).map(day);
        const kinds = r.kind === 'absent' ? ['late', 'absent'] : ['late'];
        const pens = (await pool.query(`SELECT id, to_char(date,'YYYY-MM-DD') AS d FROM staff_penalties WHERE employee_id=$1 AND status='active'
            AND kind = ANY($2::text[]) AND date = ANY($3::date[])`, [r.employee_id, kinds, dates]).catch(() => ({ rows: [] }))).rows;
        const penalties = require('./penalties');
        for (const p of pens) await penalties.cancelPenalty(String(p.id), 'Ruxsat tasdiqlandi', by).catch(() => {});
        if (r.kind === 'absent') await pool.query(`UPDATE staff_absence_days SET state='excused', decided_by=$2, decided_at=NOW()
            WHERE employee_id=$1 AND local_date = ANY($3::date[]) AND state='pending'`, [r.employee_id, by, dates]);
    }
    notifyOwner(pool, r);
    return { ok: true, status: r.status, permit: r };
}

// ── Kun oxiri: kelmaganlar ─────────────────────────────────────────────────
// Bugun (grafik oxiri yoki 20:00 dan keyin) va kecha: Keldim yo'q, ruxsat yo'q ish kuni → 'pending'
async function scanDay(pool, now = new Date()) {
    await initSchema(pool);
    const calc = require('./attendanceCalc');
    const aq = require('./attendanceQuery');
    const today = t.tashkentDate(now);
    const nowMin = t.tashkentMinutes(now);
    const { staff, settings, dataSince } = await staffContext();
    const exempt = new Set(await require('./penalties').lateExemptIds(pool));
    const ids = staff.filter(s => !exempt.has(s.id)).map(s => s.trackId);
    if (!ids.length) return 0;
    const since = await scanSince(pool, today);
    let created = 0;
    for (const date of [addDays(today, -1), today]) {
        if (date < since) continue;
        const grouped = aq.groupMarks(await aq.loadMarks(date, date, ids));
        for (const s of staff) {
            if (exempt.has(s.id)) continue;
            // Face ID yuzi tasdiqlanmagan xodim belgi qo'ya olmaydi — «kelmadi» deb hisoblanmaydi, jarima yo'q
            if (s.faceState !== 'approved') continue;
            const w = workInfo(s, date);
            if (w.off) continue;
            if (date === today && nowMin < (w.end != null ? Math.max(w.end, 0) : DAY_END_FALLBACK)) continue;
            const marks = grouped.get(`${s.trackId}|${date}`) || [];
            const sm = calc.summarizeDay({ date, marks, schedule: s.schedule, leaves: s.leaves, today, nowMinutes: date === today ? nowMin : null,
                dedupeSeconds: settings.dedupeSeconds, dataSince });
            if (sm.result !== 'absent') continue;
            created += (await pool.query(`INSERT INTO staff_absence_days(employee_id,local_date,created_at) VALUES($1,$2,$3)
                ON CONFLICT DO NOTHING`, [s.id, date, now])).rowCount;
        }
    }
    return created;
}

// Tizim faqat birinchi ishga tushgan kundan boshlab kuzatadi (eski tarix jarimalanmaydi)
async function scanSince(pool, today) {
    await pool.query(`INSERT INTO json_data(key,data) VALUES('ruxsatSince',$1::jsonb) ON CONFLICT (key) DO NOTHING`, [JSON.stringify({ date: today })]);
    const { rows } = await pool.query("SELECT data FROM json_data WHERE key='ruxsatSince'");
    return t.isDate(rows[0]?.data?.date) ? rows[0].data.date : today;
}

async function penalize(pool, employeeId, date, by, auto) {
    const { absentAmount } = await getSettings(pool);
    const penalties = require('./penalties');
    const p = absentAmount > 0 ? await penalties.recordAbsentPenalty({ employeeId, date, amount: absentAmount,
        note: auto ? 'Kelmagan kun — rahbariyat ertasi 08:00 gacha javob bermadi (avto)' : `Kelmagan kun — javob so‘ramagan (${by})`, actor: by }) : null;
    const r = await pool.query(`UPDATE staff_absence_days SET state=$3, decided_by=$4, decided_at=NOW(), penalty_id=$5
        WHERE employee_id=$1 AND local_date=$2 AND state='pending'`, [employeeId, date, auto ? 'auto_penalized' : 'penalized', by, p?.id || null]);
    return { penalized: r.rowCount > 0, penaltyId: p?.id || null };
}

async function decideAbsence(pool, user, body, now = new Date()) {
    if (!canApprove(user)) throw fail(403, 'Faqat admin yoki boshqaruvchi');
    await initSchema(pool);
    const employeeId = String(body?.employeeId || ''), date = String(body?.date || '');
    if (!t.isDate(date)) throw fail(400, 'Sana noto‘g‘ri');
    const answer = String(body?.answer || '');
    if (!['yes', 'no'].includes(answer)) throw fail(400, 'Javobni tanlang');
    const row = (await pool.query(`SELECT state FROM staff_absence_days WHERE employee_id=$1 AND local_date=$2`, [employeeId, date])).rows[0];
    if (!row) throw fail(404, 'Yozuv topilmadi');
    if (row.state !== 'pending') throw fail(409, 'Bu kun bo‘yicha qaror allaqachon qabul qilingan', 'decided');
    const by = String(user.name || user.email || user.id || '');
    if (answer === 'yes') {
        await pool.query(`UPDATE staff_absence_days SET state='excused', decided_by=$3, decided_at=NOW() WHERE employee_id=$1 AND local_date=$2 AND state='pending'`, [employeeId, date, by]);
        return { ok: true, state: 'excused' };
    }
    const r = await penalize(pool, employeeId, date, by, false);
    return { ok: true, state: 'penalized', penaltyId: r.penaltyId };
}

// Avto jarima (idempotent): faqat oxirgi 08:00 dan OLDIN yaratilgan (admin kamida bir marta ko'ra olgan) javobsiz yozuvlar.
// 08:00 dan keyin yaratilgani (masalan kechagi kun uchun kechikkan tekshiruv) keyingi 08:00 gacha yoki admin javobigacha kutadi.
async function autoPenalize(pool, now = new Date()) {
    await initSchema(pool);
    const today = t.tashkentDate(now);
    const cutoffDay = t.tashkentMinutes(now) >= AUTO_PENALTY_AT ? today : addDays(today, -1);
    const cutoff = t.atTashkent(cutoffDay, AUTO_PENALTY_AT);
    const rows = (await pool.query(`SELECT employee_id, to_char(local_date,'YYYY-MM-DD') AS d FROM staff_absence_days
        WHERE state='pending' AND local_date < $1::date AND created_at < $2`, [today, cutoff])).rows;
    let n = 0;
    for (const r of rows) if ((await penalize(pool, r.employee_id, r.d, 'Tizim', true)).penalized) n++;
    return n;
}

async function pendingExplanations(pool, employeeId) {
    const { absentAmount } = await getSettings(pool);
    const rows = (await pool.query(`SELECT to_char(a.local_date,'YYYY-MM-DD') AS d, p.amount FROM staff_absence_days a
        LEFT JOIN staff_penalties p ON p.id::text = a.penalty_id
        WHERE a.employee_id=$1 AND a.state IN ('penalized','auto_penalized') AND a.explanation=''
            AND (a.penalty_id IS NULL OR p.status='active') ORDER BY a.local_date`, [employeeId])).rows;
    return rows.map(r => ({ date: r.d, amount: Number(r.amount) || absentAmount }));
}

async function explain(pool, user, body) {
    await initSchema(pool);
    const emp = await employee(pool, user);
    const date = String(body?.date || '');
    if (!t.isDate(date)) throw fail(400, 'Sana noto‘g‘ri');
    const text = clean(body?.text, 1000);
    if (text.length < 3) throw fail(400, 'Kelmaganligingiz sababini yozing', 'text_required');
    const r = (await pool.query(`UPDATE staff_absence_days SET explanation=$3, explained_at=NOW()
        WHERE employee_id=$1 AND local_date=$2 AND state IN ('penalized','auto_penalized') AND explanation='' RETURNING penalty_id`, [emp.id, date, text])).rows[0];
    if (!r) throw fail(409, 'Bu kun uchun izoh kerak emas yoki allaqachon yozilgan');
    if (r.penalty_id) await pool.query(`UPDATE staff_penalties SET note = left(note || ' · Xodim izohi: ' || $2, 1000) WHERE id::text=$1`, [r.penalty_id, text]).catch(() => {});
    return { ok: true };
}

// Admin ko'rinishi: kutilayotgan arizalar, kun oxiri pop-up ro'yxati, kelmagan kunlar tarixi
async function admin(pool, user, now = new Date(), month = '') {
    if (!canApprove(user)) throw fail(403, 'Faqat admin yoki boshqaruvchi');
    await initSchema(pool);
    await expireLate(pool, now).catch(() => 0);
    const join = 'LEFT JOIN hr_employees he ON he.id = x.employee_id';
    const pending = await rowsToPermits(pool, (await pool.query(`SELECT x.*, he.name, he.role FROM staff_permits x ${join} WHERE x.status='pending' ORDER BY x.dates[1], x.created_at`)).rows);
    const recent = await rowsToPermits(pool, (await pool.query(`SELECT x.*, he.name, he.role FROM staff_permits x ${join} WHERE x.status<>'pending' ORDER BY x.decided_at DESC NULLS LAST LIMIT 50`)).rows);
    const m = t.isMonth(month) ? month : t.tashkentDate(now).slice(0, 7);
    const absRows = (await pool.query(`SELECT x.*, to_char(x.local_date,'YYYY-MM-DD') AS d, he.name, he.role, p.amount, p.status AS pstatus
        FROM staff_absence_days x ${join} LEFT JOIN staff_penalties p ON p.id::text = x.penalty_id
        WHERE x.state='pending' OR to_char(x.local_date,'YYYY-MM') = $1 ORDER BY x.local_date DESC, he.name`, [m])).rows;
    const absences = absRows.map(r => ({ employeeId: r.employee_id, name: r.name || r.employee_id, role: r.role || '', date: r.d, state: r.state,
        decidedBy: r.decided_by, amount: r.amount != null ? Number(r.amount) : null, penaltyActive: r.pstatus === 'active',
        explanation: r.explanation, explainedAt: r.explained_at }));
    return { pending, recent, absences, dayEnd: absences.filter(a => a.state === 'pending'), settings: await getSettings(pool) };
}

async function pendingCount(pool) {
    await initSchema(pool);
    const r = (await pool.query(`SELECT (SELECT count(*) FROM staff_permits WHERE status='pending')::int AS p,
        (SELECT count(*) FROM staff_absence_days WHERE state='pending')::int AS a`)).rows[0];
    return { permits: r.p, absences: r.a };
}

// ── Davomatga ulanish: tasdiqlangan kelmaslik kunlari va «Ha, ruxsat bergandim» kunlari ta'til kabi ──
async function approvedLeaveDays(pool) {
    try {
        await initSchema(pool);
        const rows = (await pool.query(`SELECT employee_id, to_char(d,'YYYY-MM-DD') AS d FROM staff_permits, unnest(dates) d
            WHERE kind='absent' AND status='approved'
            UNION SELECT employee_id, to_char(local_date,'YYYY-MM-DD') FROM staff_absence_days WHERE state='excused'`)).rows;
        const map = {};
        for (const r of rows) (map[r.employee_id] = map[r.employee_id] || []).push({ from: r.d, to: r.d, type: 'ruxsat' });
        return map;
    } catch { return {}; }
}

// Kechikish uchun tasdiqlangan ruxsat: «until» (daqiqa) yoki null
async function lateAllowance(pool, employeeId, date) {
    try {
        await initSchema(pool);
        const r = (await pool.query(`SELECT until_clock FROM staff_permits WHERE employee_id=$1 AND kind='late' AND status='approved'
            AND dates && ARRAY[$2::date] LIMIT 1`, [String(employeeId), date])).rows[0];
        return r ? t.parseClock(r.until_clock) : null;
    } catch { return null; }
}
async function hasApprovedAbsent(pool, employeeId, date) {
    try {
        await initSchema(pool);
        return Boolean((await pool.query(`SELECT 1 FROM staff_permits WHERE employee_id=$1 AND kind='absent' AND status='approved'
            AND dates && ARRAY[$2::date] UNION SELECT 1 FROM staff_absence_days WHERE employee_id=$1 AND local_date=$2 AND state='excused' LIMIT 1`,
        [String(employeeId), date])).rows[0]);
    } catch { return false; }
}

// ── Bot xabari (kam va zarur: faqat yangi ariza; DRYRUN'ga rioya) ──────────
const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const dryLog = [];
// Bot orqali tasdiqlash (Abdulloh, 2026-12-17): ariza kartasida «Tasdiqlash / Rad etish» tugmalari (rxa:/rxr:)
const permitKeyboard = id => ({ inline_keyboard: [[{ text: '✅ Tasdiqlash', callback_data: `rxa:${id}` }, { text: '❌ Rad etish', callback_data: `rxr:${id}` }]] });
const isDry = () => process.env.FACE_FLOW_BOT_DRYRUN === '1' || process.env.STUDENT_APP_BOT_DRYRUN === '1' || !String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
function notifyApprovers(text, permitId) {
    if (isDry()) { dryLog.push(text); if (dryLog.length > 100) dryLog.shift(); return Promise.resolve({ dry: true }); }
    return (async () => {
        try {
            const list = await require('./botIdentity').recipientsByRole(['admin', 'boshqaruvchi']);
            const tg = require('./telegramApi');
            const extra = permitId ? { reply_markup: permitKeyboard(permitId) } : {};
            const seen = new Set();
            for (const u of list) {
                const chat = u.chat_id || u.telegram_id;
                if (!chat || seen.has(String(chat))) continue; seen.add(String(chat));
                await tg.sendMessage(chat, text, extra).catch(() => {});
            }
        } catch (e) { console.warn('[ruxsat] bot:', e.message); }
    })();
}
// Qaror xodimga botdan boradi (ilova yoki bot — qaysidan tasdiqlansa ham)
async function notifyOwner(pool, r) {
    if (isDry()) { dryLog.push(`owner:${r.employee_id}:${r.status}`); return; }
    try {
        const owner = await require('./botIdentity').recipientByEmployeeId(r.employee_id);
        if (!owner?.chat_id) return;
        const what = r.kind === 'absent' ? `ishga kelmaslik (${(r.dates || []).map(day).join(', ')})` : `kech qolish (${(r.dates || []).map(day).join(', ')}, ${r.until_clock} gacha)`;
        const text = r.status === 'approved' ? `✅ Ruxsat berildi: ${what}.` : `❌ Ruxsat berilmadi: ${what}.${r.decision_note ? `\nIzoh: ${esc(r.decision_note)}` : ''}`;
        await require('./telegramApi').sendMessage(owner.chat_id, text);
    } catch (e) { console.warn('[ruxsat] owner:', e.message); }
}

// ── Rejalashtiruvchi: har 10 daqiqada (penalties scheduler bilan bir joyda ishga tushadi) ──
async function tick(pool, now = new Date()) {
    const a = await expireLate(pool, now);
    const b = await scanDay(pool, now);
    const c = await autoPenalize(pool, now);
    return { expired: a, scanned: b, autoPenalized: c };
}
let timer = null;
function startScheduler(pool) {
    if (timer || process.env.RUXSAT_SCHEDULER === 'off') return;
    timer = setInterval(() => tick(pool).catch(e => console.warn('[ruxsat] tick:', e.message)), 10 * 60 * 1000);
    if (timer.unref) timer.unref();
}

module.exports = { initSchema, getSettings, saveSettings, requestAbsent, requestLate, expireLate, me, decidePermit, scanDay, decideAbsence,
    autoPenalize, pendingExplanations, explain, admin, pendingCount, approvedLeaveDays, lateAllowance, hasApprovedAbsent, tick, startScheduler,
    canApprove, dryLog, DEFAULT_AMOUNT, LATE_LEAD_MIN };
