// HR davomat yadrosi: ish grafiklari, ta'tillar va vaqt. Belgilar Mavr'ning o'z Face ID tizimidan
// (server/services/faceAttendance) keladi. 2026-12-02 dan Clockster integratsiyasi olib tashlandi.
//
// Sozlamalar json_data 'attendanceSettings' da (avvalgidek): umumiy/bo'lim/xodim grafiklari, ta'tillar, takroriy belgilar oynasi.

const { pool } = require('../db');
const calc = require('./attendanceCalc');
const face = require('./faceAttendance');

const bus = face.bus;
const TIMEZONE = 'Asia/Tashkent';

// Toshkent bo'yicha hozirgi sana va daqiqa — server UTC da ishlaydi
function localNow(timezone = TIMEZONE, date = new Date()) {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
        timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(date).map(p => [p.type, p.value]));
    return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

async function initAttendanceSchema() {
    await face.initSchema(pool);
    face.cleanupPhotos(pool).catch(err => console.warn('[davomat] rasm tozalash:', err.message));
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

// O'z vaqtini qo'lda kiritish ruxsatini (selfReportTime) faqat admin/boshqaruvchi o'zgartiradi
const SELF_REPORT_ROLES = new Set(['admin', 'boshqaruvchi', 'boshliq']);
function canEditSelfReport(user) { return Boolean(user) && SELF_REPORT_ROLES.has(user.role) && user.realRole !== 'administrator'; }

async function saveSettings(raw, author, user = null) {
    if (user && !canEditSelfReport(user)) raw = { ...(raw || {}), selfReportTime: (await getSettings()).selfReportTime };
    const settings = calc.normalizeAttendanceSettings({ ...raw, updatedAt: new Date().toISOString(), updatedBy: author || '' });
    await writeJson('attendanceSettings', settings);
    bus.emit('event', { type: 'settings' });
    return settings;
}

// Kuzatuv boshlangan sana — birinchi Face ID belgisi kuni. Undan oldingi belgisiz kunlar «ma'lumot yo'q».
async function getTrackingSince() {
    return face.trackingSince(pool);
}

// Doskadagi «holat» qatori uchun
async function getStatus() {
    const [{ rows: [counts] }, since] = await Promise.all([
        pool.query(`SELECT
            (SELECT COUNT(*)::int FROM face_att_faces WHERE state='approved') AS approved,
            (SELECT COUNT(*)::int FROM face_att_faces WHERE state='pending') AS pending,
            (SELECT COUNT(*)::int FROM hr_employees WHERE COALESCE(status,'active')<>'inactive') AS staff`),
        getTrackingSince(),
    ]);
    return { source: 'faceid', timezone: TIMEZONE, facesApproved: counts.approved, facesPending: counts.pending, staff: counts.staff, trackingSince: since };
}

// Face ID davomat ishga tushganmi: kamida bitta tasdiqlangan yuz yoki belgi bor
async function isActive() {
    const { rows: [r] } = await pool.query(`SELECT EXISTS(SELECT 1 FROM face_att_faces WHERE state='approved')
        OR EXISTS(SELECT 1 FROM face_att_marks WHERE ok) AS on`);
    return Boolean(r?.on);
}

const NOT_ACTIVE_TEXT = "Face ID davomat hali ishga tushmagan — xodimlar telefonida mavriyat.uz/davomat sahifasini ochib, yuz namunasini topshirishi kerak.";

module.exports = { bus, TIMEZONE, NOT_ACTIVE_TEXT, isActive, localNow, initAttendanceSchema, getSettings, saveSettings, getTrackingSince, getStatus };
