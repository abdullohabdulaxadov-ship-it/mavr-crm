// Yordamchi ustoz mashg'ulotlari (bo'sh vaqt + bron).
//
// Qoidalar (Abdulloh, 2026-12-02):
//   - Yordamchi ustoz umumiy: istalgan yordamchi istalgan ingliz o'quvchisiga tushadi.
//   - Yordamchi haftalik bo'sh vaqtlarini belgilaydi (hafta kuni + boshlanish/tugash).
//   - Bo'sh vaqt 30 daqiqalik mashg'ulotlarga bo'linadi; bitta mashg'ulotga 1 o'quvchi.
//   - Faqat ingliz tili kursida o'qiyotgan (faol a'zo) o'quvchi yoziladi.
//   - O'quvchi bir haftada (Du–Ya, Toshkent vaqti) ko'pi bilan 3 marta yoziladi.
//
// Jadvallar:
//   assistant_availability — yordamchining haftalik bo'sh oynalari
//   assistant_bookings     — o'quvchi yozilgan mashg'ulotlar

const { pool } = require('../db');
const { getSettings, todayTashkent, isDate, isTime, dateWeekday, shiftDate } = require('./studyGroups');

const SESSION_MINUTES = 30;
const WEEKLY_LIMIT = 3;
const BOOK_AHEAD_DAYS = 14;
const MIN_LEAD_MINUTES = 60; // mashg'ulotdan kamida 1 soat oldin yoziladi / bekor qilinadi
const ACTIVE_STATUSES = ['booked', 'done', 'missed'];
const STAFF_STATUSES = ['booked', 'done', 'missed', 'cancelled'];

function fail(message, status = 400) {
    const err = new Error(message);
    err.status = status;
    return err;
}

let ready = null;
function ensureTables() {
    if (!ready) {
        ready = pool.query(`
            CREATE TABLE IF NOT EXISTS assistant_availability (
                id SERIAL PRIMARY KEY,
                assistant_id TEXT NOT NULL,
                weekday SMALLINT NOT NULL CHECK (weekday BETWEEN 1 AND 7),
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS assistant_availability_assistant ON assistant_availability (assistant_id);
            CREATE TABLE IF NOT EXISTS assistant_bookings (
                id SERIAL PRIMARY KEY,
                assistant_id TEXT NOT NULL,
                student_id TEXT NOT NULL,
                date DATE NOT NULL,
                start_time TEXT NOT NULL,
                end_time TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'booked',
                note TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX IF NOT EXISTS assistant_bookings_slot_live
                ON assistant_bookings (assistant_id, date, start_time) WHERE status <> 'cancelled';
            CREATE INDEX IF NOT EXISTS assistant_bookings_student ON assistant_bookings (student_id, date);
            ALTER TABLE assistant_bookings ADD COLUMN IF NOT EXISTS topic TEXT NOT NULL DEFAULT '';
            ALTER TABLE assistant_bookings ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
        `).catch(err => { ready = null; throw err; });
    }
    return ready;
}

// ── vaqt yordamchilari ────────────────────────────────────────────────────────
const toMin = t => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const toTime = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

function nowTashkent() {
    const parts = new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hour12: false,
    }).format(new Date());
    return { date: todayTashkent(), minutes: toMin(parts.replace(/^24/, '00')) };
}

function weekBounds(date) {
    const start = shiftDate(date, 1 - dateWeekday(date));
    return { start, end: shiftDate(start, 6) };
}

function isPast(date, time, leadMinutes = 0) {
    const now = nowTashkent();
    if (date !== now.date) return date < now.date;
    return toMin(time) < now.minutes + leadMinutes;
}

// ── yordamchilar ──────────────────────────────────────────────────────────────
function hasEnglish(emp) {
    const langs = String(emp.langs || '').split(',').map(s => s.trim()).filter(Boolean);
    if (langs.length) return langs.includes('english');
    return !emp.lang || emp.lang === 'english';
}

async function listAssistants() {
    const { rows } = await pool.query(
        `SELECT id, name, phone, login, lang, langs FROM hr_employees
          WHERE role = 'yordamchi' AND COALESCE(status, 'active') <> 'inactive' ORDER BY name`);
    return rows.filter(hasEnglish).map(r => ({ id: r.id, name: r.name, phone: r.phone || '', login: r.login || '' }));
}

// Kirgan xodim (users.email = hr_employees.login) qaysi yordamchi ekanini topadi
async function assistantIdForUser(user) {
    const login = String(user?.email || '').trim();
    if (!login) return null;
    const { rows } = await pool.query(
        `SELECT id FROM hr_employees WHERE role = 'yordamchi' AND lower(login) = lower($1)
          AND COALESCE(status, 'active') <> 'inactive' LIMIT 1`, [login]);
    return rows[0]?.id || null;
}

// ── bo'sh vaqtlar ─────────────────────────────────────────────────────────────
function normalizeWindows(input) {
    if (!Array.isArray(input)) throw fail("Bo'sh vaqtlar ro'yxati kerak");
    if (input.length > 60) throw fail("Bo'sh vaqtlar juda ko'p");
    const out = input.map((w, i) => {
        const weekday = Number(w?.weekday);
        const start = String(w?.start || '').trim();
        const end = String(w?.end || '').trim();
        if (!(weekday >= 1 && weekday <= 7)) throw fail(`${i + 1}-qator: hafta kuni noto'g'ri`);
        if (!isTime(start) || !isTime(end)) throw fail(`${i + 1}-qator: vaqt HH:MM ko'rinishida bo'lsin`);
        if (toMin(end) - toMin(start) < SESSION_MINUTES)
            throw fail(`${i + 1}-qator: oyna kamida ${SESSION_MINUTES} daqiqa bo'lsin`);
        return { weekday, start, end };
    }).sort((a, b) => a.weekday - b.weekday || toMin(a.start) - toMin(b.start));
    for (let i = 1; i < out.length; i++) {
        const a = out[i - 1], b = out[i];
        if (a.weekday === b.weekday && toMin(b.start) < toMin(a.end))
            throw fail("Bir kunda vaqt oynalari ustma-ust tushmasin");
    }
    return out;
}

async function getAvailability(assistantId) {
    await ensureTables();
    const { rows } = await pool.query(
        `SELECT weekday, start_time, end_time FROM assistant_availability
          WHERE assistant_id = $1 ORDER BY weekday, start_time`, [assistantId]);
    return rows.map(r => ({ weekday: r.weekday, start: r.start_time, end: r.end_time }));
}

async function setAvailability(assistantId, windows) {
    await ensureTables();
    const clean = normalizeWindows(windows);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('DELETE FROM assistant_availability WHERE assistant_id = $1', [assistantId]);
        for (const w of clean) {
            await client.query(
                'INSERT INTO assistant_availability (assistant_id, weekday, start_time, end_time) VALUES ($1,$2,$3,$4)',
                [assistantId, w.weekday, w.start, w.end]);
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
    return clean;
}

// ── o'quvchi ──────────────────────────────────────────────────────────────────
// O'quvchi ingliz tili kursida faol (arxivlanmagan) a'zomi
async function studentEnglishGroups(studentId) {
    const settings = await getSettings();
    const englishCourses = settings.courses.filter(c => c.lang === 'english').map(c => c.id);
    const { rows } = await pool.query(
        `SELECT g.id, g.data->>'name' AS name FROM study_group_members m
           JOIN study_groups g ON g.id = m.group_id
          WHERE m.student_id = $1 AND m.status = 'active' AND g.deleted_at IS NULL
            AND COALESCE((g.data->>'archived')::boolean, false) = false
            AND (g.data->>'courseId' = ANY($2) OR g.sales_lang = 'english')`,
        [String(studentId), englishCourses]);
    return rows;
}

async function weekCount(client, studentId, date) {
    const { start, end } = weekBounds(date);
    const { rows } = await client.query(
        `SELECT count(*)::int AS n FROM assistant_bookings
          WHERE student_id = $1 AND date BETWEEN $2 AND $3 AND status = ANY($4)`,
        [String(studentId), start, end, ACTIVE_STATUSES]);
    return rows[0].n;
}

// Keyingi 14 kunlik bo'sh mashg'ulotlar (hamma yordamchilar bo'yicha)
async function freeSlots({ from, days = BOOK_AHEAD_DAYS } = {}) {
    await ensureTables();
    const today = todayTashkent();
    const start = isDate(from) && from > today ? from : today;
    const span = Math.min(Math.max(Number(days) || BOOK_AHEAD_DAYS, 1), BOOK_AHEAD_DAYS);
    const end = shiftDate(start, span - 1);
    const assistants = await listAssistants();
    if (!assistants.length) return [];
    const ids = assistants.map(a => a.id);
    const { rows: windows } = await pool.query(
        `SELECT assistant_id, weekday, start_time, end_time FROM assistant_availability WHERE assistant_id = ANY($1)`, [ids]);
    const { rows: taken } = await pool.query(
        `SELECT assistant_id, to_char(date,'YYYY-MM-DD') AS date, start_time FROM assistant_bookings
          WHERE assistant_id = ANY($1) AND date BETWEEN $2 AND $3 AND status <> 'cancelled'`, [ids, start, end]);
    const takenSet = new Set(taken.map(t => `${t.assistant_id}|${t.date}|${t.start_time}`));
    const byId = new Map(assistants.map(a => [a.id, a]));
    const slots = [];
    for (let d = start; d <= end; d = shiftDate(d, 1)) {
        const wd = dateWeekday(d);
        for (const w of windows) {
            if (w.weekday !== wd) continue;
            for (let m = toMin(w.start_time); m + SESSION_MINUTES <= toMin(w.end_time); m += SESSION_MINUTES) {
                const time = toTime(m);
                if (takenSet.has(`${w.assistant_id}|${d}|${time}`)) continue;
                if (isPast(d, time, MIN_LEAD_MINUTES)) continue;
                const a = byId.get(w.assistant_id);
                slots.push({ assistantId: a.id, assistantName: a.name, date: d, start: time, end: toTime(m + SESSION_MINUTES) });
            }
        }
    }
    return slots.sort((a, b) => (a.date + a.start).localeCompare(b.date + b.start) || a.assistantName.localeCompare(b.assistantName));
}

function bookingRow(r) {
    return {
        id: r.id, assistantId: r.assistant_id, assistantName: r.assistant_name || '',
        studentId: r.student_id, studentName: r.student_name || '', studentPhone: r.student_phone || '', studentAvatar: r.student_id ? require('./studentAvatar').effectiveStudentAvatar(r.student_extra, r.student_id, r.student_name) : '',
        date: r.date, start: r.start_time, end: r.end_time, status: r.status, note: r.note || '', topic: r.topic || '',
        createdBy: r.created_by || '', confirmed: !!r.confirmed_at,
        groupName: r.group_name || '', teacherName: r.teacher_name || '',
    };
}

const BOOKING_SELECT = `
    SELECT b.id, b.assistant_id, b.student_id, to_char(b.date,'YYYY-MM-DD') AS date, b.start_time, b.end_time,
           b.status, b.note, b.topic, b.created_by, b.confirmed_at, e.name AS assistant_name, s.name AS student_name, s.phone AS student_phone,
           s.extra_data AS student_extra, sgx.group_name, sgx.teacher_name
      FROM assistant_bookings b
      LEFT JOIN hr_employees e ON e.id = b.assistant_id
      LEFT JOIN students s ON s.id = b.student_id
      -- J-AsstSession: o'quvchining faol guruhi (ingliz tili guruhi birinchi) va uning ustozi
      LEFT JOIN LATERAL (
        SELECT g.data->>'name' AS group_name, te.name AS teacher_name
          FROM study_group_members m
          JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL
          LEFT JOIN hr_employees te ON te.id = g.data->>'teacherId'
         WHERE m.student_id = b.student_id AND m.status = 'active'
         ORDER BY (g.sales_lang = 'english' OR g.data->>'courseId' ILIKE '%engl%') DESC NULLS LAST, m.start_date DESC NULLS LAST
         LIMIT 1) sgx ON true`;

async function studentOverview(studentId) {
    await ensureTables();
    const groups = await studentEnglishGroups(studentId);
    const today = todayTashkent();
    const { rows } = await pool.query(
        `${BOOKING_SELECT} WHERE b.student_id = $1 AND b.date >= $2 ORDER BY b.date, b.start_time`,
        [String(studentId), shiftDate(today, -30)]);
    const used = await weekCount(pool, studentId, today);
    return {
        eligible: groups.length > 0,
        reason: groups.length ? '' : "Yordamchi ustoz mashg'uloti faqat ingliz tili kursi o'quvchilari uchun",
        weeklyLimit: WEEKLY_LIMIT,
        usedThisWeek: used,
        sessionMinutes: SESSION_MINUTES,
        bookings: rows.map(bookingRow),
    };
}

async function book({ studentId, assistantId, date, start, topic = '', createdBy = 'student' }) {
    await ensureTables();
    if (!isDate(date) || !isTime(start)) throw fail("Sana yoki vaqt noto'g'ri");
    const groups = await studentEnglishGroups(studentId);
    if (!groups.length) throw fail("Faqat ingliz tili kursi o'quvchilari yozila oladi", 403);
    const today = todayTashkent();
    if (date > shiftDate(today, BOOK_AHEAD_DAYS - 1)) throw fail(`Ko'pi bilan ${BOOK_AHEAD_DAYS} kun oldinga yozilish mumkin`);
    if (isPast(date, start, MIN_LEAD_MINUTES)) throw fail("Bu vaqt o'tib ketgan yoki juda yaqin (kamida 1 soat oldin yoziling)");
    const assistants = await listAssistants();
    if (!assistants.some(a => a.id === assistantId)) throw fail('Yordamchi ustoz topilmadi', 404);
    const windows = await getAvailability(assistantId);
    const wd = dateWeekday(date);
    const s = toMin(start);
    const fits = windows.some(w => w.weekday === wd && s >= toMin(w.start) && s + SESSION_MINUTES <= toMin(w.end)
        && (s - toMin(w.start)) % SESSION_MINUTES === 0);
    if (!fits) throw fail("Yordamchi ustoz bu vaqtda bo'sh emas");

    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Bitta o'quvchining parallel so'rovlari limitni aylanib o'tmasin
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`assistant-booking:${studentId}`]);
        if (await weekCount(client, studentId, date) >= WEEKLY_LIMIT)
            throw fail(`Bir haftada ko'pi bilan ${WEEKLY_LIMIT} marta yozilish mumkin`, 409);
        const { rows: clash } = await client.query(
            `SELECT 1 FROM assistant_bookings WHERE student_id = $1 AND date = $2 AND start_time = $3 AND status <> 'cancelled'`,
            [String(studentId), date, start]);
        if (clash.length) throw fail('Bu vaqtga allaqachon yozilgansiz', 409);
        let id;
        try {
            const { rows } = await client.query(
                `INSERT INTO assistant_bookings (assistant_id, student_id, date, start_time, end_time, created_by, topic)
                 VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
                [assistantId, String(studentId), date, start, toTime(s + SESSION_MINUTES), createdBy, String(topic || '').trim().slice(0, 200)]);
            id = rows[0].id;
        } catch (err) {
            if (err.code === '23505') throw fail("Bu vaqtni boshqa o'quvchi band qildi, boshqasini tanlang", 409);
            throw err;
        }
        await client.query('COMMIT');
        const { rows } = await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [id]);
        return bookingRow(rows[0]);
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

async function cancelByStudent(studentId, bookingId) {
    await ensureTables();
    const { rows } = await pool.query(
        `SELECT id, to_char(date,'YYYY-MM-DD') AS date, start_time, status FROM assistant_bookings WHERE id = $1 AND student_id = $2`,
        [Number(bookingId), String(studentId)]);
    const b = rows[0];
    if (!b) throw fail('Yozilish topilmadi', 404);
    if (b.status !== 'booked') throw fail("Bu mashg'ulotni bekor qilib bo'lmaydi");
    if (isPast(b.date, b.start_time, MIN_LEAD_MINUTES)) throw fail("Mashg'ulotga 1 soatdan kam qoldi — bekor qilib bo'lmaydi");
    await pool.query(`UPDATE assistant_bookings SET status = 'cancelled', updated_at = now() WHERE id = $1`, [b.id]);
    return { ok: true };
}

// ── xodimlar (yordamchi, admin, qabulxona) ────────────────────────────────────
async function listBookings({ assistantId = null, from, to }) {
    await ensureTables();
    const today = todayTashkent();
    const f = isDate(from) ? from : shiftDate(today, -7);
    const t = isDate(to) ? to : shiftDate(today, BOOK_AHEAD_DAYS);
    const params = [f, t];
    let where = 'b.date BETWEEN $1 AND $2';
    if (assistantId) { params.push(assistantId); where += ` AND b.assistant_id = $${params.length}`; }
    const { rows } = await pool.query(`${BOOKING_SELECT} WHERE ${where} ORDER BY b.date, b.start_time`, params);
    return rows.map(bookingRow);
}

async function setBookingStatus({ bookingId, status, note, assistantId = null }) {
    await ensureTables();
    if (!STAFF_STATUSES.includes(status)) throw fail("Holat noto'g'ri");
    const params = [Number(bookingId)];
    let where = 'id = $1';
    if (assistantId) { params.push(assistantId); where += ' AND assistant_id = $2'; }
    const { rows } = await pool.query(`SELECT id FROM assistant_bookings WHERE ${where}`, params);
    if (!rows[0]) throw fail('Yozilish topilmadi', 404);
    await pool.query(
        `UPDATE assistant_bookings SET status = $2, note = COALESCE($3, note), updated_at = now() WHERE id = $1`,
        [rows[0].id, status, note == null ? null : String(note).slice(0, 500)]);
    const { rows: out } = await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [rows[0].id]);
    return bookingRow(out[0]);
}

// Yordamchi Student App'dan kelgan bronni tasdiqlaydi
async function confirmBooking({ bookingId, assistantId = null }) {
    await ensureTables();
    const params = [Number(bookingId)];
    let where = "id = $1 AND status = 'booked'";
    if (assistantId) { params.push(assistantId); where += ' AND assistant_id = $2'; }
    const { rows } = await pool.query(`UPDATE assistant_bookings SET confirmed_at = now(), updated_at = now() WHERE ${where} RETURNING id`, params);
    if (!rows[0]) throw fail('Yozilish topilmadi', 404);
    const { rows: out } = await pool.query(`${BOOKING_SELECT} WHERE b.id = $1`, [rows[0].id]);
    return bookingRow(out[0]);
}

module.exports = {
    SESSION_MINUTES, WEEKLY_LIMIT, BOOK_AHEAD_DAYS,
    ensureTables, listAssistants, assistantIdForUser, getAvailability, setAvailability,
    freeSlots, studentOverview, book, cancelByStudent, listBookings, setBookingStatus, confirmBooking,
    weekBounds, normalizeWindows,
};
