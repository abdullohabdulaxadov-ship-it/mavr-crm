// HR — «Davomat va vaqt nazorati» API'si. Belgilar Mavr'ning o'z Face ID tizimidan (server/services/faceAttendance,
// xodim telefonida yuz + Mavr binosi lokatsiyasi). 2026-12-02 da Clockster integratsiyasi olib tashlandi.
//
//   GET  /api/attendance/status            — Face ID holati (tasdiqlangan yuzlar, bugungi belgilar)
//   GET  /api/attendance/settings          — grafiklar, ta'tillar
//   PUT  /api/attendance/settings          — saqlash (tekshirib, normallashtirib)
//   GET  /api/attendance/day?date=         — jonli doska: vidjetlar + har xodim bo'yicha kun
//   GET  /api/attendance/range?from=&to=&dept=&status=  — jadval / eksport (kun × xodim)
//   GET  /api/attendance/employee/:id?month=YYYY-MM     — shaxsiy kartochka: kalendar, rasmlar, jami
//   GET  /api/attendance/feed?date=&limit=  — jonli faollik lentasi
//   GET  /api/attendance/stream            — SSE: mark / face / settings hodisalari
// Face ID'ning o'zi (yuz namunasi, belgilash, bino lokatsiyasi): /api/face-attendance (routes/faceAttendance.js).
//
// Ko'rish va sozlash: admin, boshliq (CRM'da HR bo'limi shu rollarga ochiq).

const express = require('express');
const { authRequired } = require('../middleware/auth');
const { pool } = require('../db');
const davomat = require('../services/davomat');
const calc = require('../services/attendanceCalc');

const router = express.Router();

const ATTENDANCE_ROLES = new Set(['admin', 'boshliq', 'hr', 'hr-menejer']);
function attendanceAccess(req, res, next) {
    // 5-vazifa: davomat — HR bo'limi; Administrator kirmaydi
    if (req.user?.realRole === 'administrator') return res.status(403).json({ error: "Davomat bo'limiga ruxsat yo'q" });
    if (ATTENDANCE_ROLES.has(req.user?.role)) return next();
    return res.status(403).json({ error: "Davomat bo'limiga ruxsat yo'q" });
}

const MAX_RANGE_DAYS = 93;

// Umumiy davomat hisobi (Telegram bot ham shu xizmatdan foydalanadi)
const {
    deptLabel, loadContext, loadMarks, groupMarks, publicEmployee, scheduleText, daySummary,
} = require('../services/attendanceQuery');

const dateParam = (value, fallback) => (calc.isValidDate(value) ? String(value) : fallback);
const LIVE_ORDER = ['late', 'working', 'lunch', 'left', 'not-arrived', 'absent', 'leave', 'day-off'];

// ── Rolga cheklangan yengil ko'rinishlar (HR davomat bo'limiga kirish bermaydi) ──
// ROP bosh sahifasi: faqat sotuv xodimlarining bugungi holati (id, ism, liveStatus).
// Qabulxona: faqat «davomat belgilanmagan guruhlar» soni. Boshqalar: bo'sh javob (403 emas).
const SALES_ROLES = new Set(['sotuv-menejeri', 'sales_manager', 'sales-manager', 'rop']);
router.get('/team-day', authRequired, async (req, res) => {
    try {
        const role = req.user?.role; const real = req.user?.realRole || role;
        const now = davomat.localNow();
        if (role === 'rop') {
            const { settings, staff, dataSince } = await loadContext();
            const sales = staff.filter(s => s.faceState === 'approved' && SALES_ROLES.has(String(s.role || '')));
            const grouped = groupMarks(await loadMarks(now.date, now.date, sales.map(s => s.trackId)));
            const rows = sales.map(s => ({ employee: { id: s.id, name: s.name }, summary: { liveStatus: daySummary(s, grouped, now.date, now, settings.dedupeSeconds, dataSince).liveStatus } }));
            return res.json({ date: now.date, rows });
        }
        if (real === 'administrator' || role === 'administrator') {
            const wd = ((new Date(now.date + 'T00:00:00Z').getUTCDay()) || 7);
            const hhmm = `${String(Math.floor(now.minutes / 60)).padStart(2, '0')}:${String(now.minutes % 60).padStart(2, '0')}`;
            const { rows } = await pool.query(
                `SELECT COUNT(*)::int AS n FROM study_groups g
                  WHERE g.deleted_at IS NULL AND COALESCE(g.data->>'status','active') = 'active'
                    AND COALESCE(g.data->'weekdays','[]'::jsonb) @> to_jsonb($1::int)
                    AND COALESCE(g.data->>'timeStart','99:99') <= $2
                    AND NOT EXISTS (SELECT 1 FROM study_attendance a WHERE a.group_id = g.id AND a.date = $3::date)`,
                [wd, hhmm, now.date]);
            return res.json({ date: now.date, unmarkedGroups: rows[0].n });
        }
        res.json({ date: now.date, rows: [] });
    } catch (err) {
        console.error('GET /api/attendance/team-day', err);
        res.status(500).json({ error: "Davomat ma'lumotini olishda xatolik" });
    }
});

// Ustoz bosh sahifasi: o'z guruhlaridagi o'quvchilar davomati (oy bo'yicha %), faqat o'ziniki.
router.get('/teacher-summary', authRequired, async (req, res) => {
    try {
        const month = /^\d{4}-\d{2}$/.test(String(req.query.month || '')) ? String(req.query.month) : davomat.localNow().date.slice(0, 7);
        let ids = [];
        if (req.user?.role === 'teacher') ids = await require('../services/studyGroups').hrIdsForUser(pool, req.user.id);
        if (!ids.length) return res.json({ month, percent: null, total: 0 });
        const { rows } = await pool.query(
            `SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE a.status IN ('present','late'))::int AS came
               FROM study_attendance a JOIN study_groups g ON g.id = a.group_id
              WHERE g.data->>'teacherId' = ANY($1) AND to_char(a.date, 'YYYY-MM') = $2`, [ids, month]);
        const { total, came } = rows[0];
        res.json({ month, total, came, percent: total ? Math.round(came / total * 1000) / 10 : null });
    } catch (err) {
        console.error('GET /api/attendance/teacher-summary', err);
        res.status(500).json({ error: "Davomat ma'lumotini olishda xatolik" });
    }
});

router.use(authRequired, attendanceAccess);

router.get('/status', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM face_att_marks WHERE ok AND local_date = $1', [davomat.localNow().date]);
        res.json({ ...(await davomat.getStatus()), marksToday: rows[0]?.n || 0 });
    } catch (err) {
        console.error('GET /api/attendance/status', err);
        res.status(500).json({ error: 'Holatni olishda xatolik' });
    }
});

router.get('/settings', async (req, res) => {
    try {
        res.json({ settings: await davomat.getSettings(), departments: calc.ATTENDANCE_DEPARTMENTS.map(({ key, label }) => ({ key, label })), defaults: calc.DEFAULT_SCHEDULE });
    } catch (err) {
        console.error('GET /api/attendance/settings', err);
        res.status(500).json({ error: 'Sozlamalarni olishda xatolik' });
    }
});

router.put('/settings', async (req, res) => {
    try {
        const settings = await davomat.saveSettings(req.body?.settings || req.body || {}, req.user?.email || req.user?.id || '', req.user);
        res.json({ settings });
    } catch (err) {
        console.error('PUT /api/attendance/settings', err);
        res.status(500).json({ error: 'Sozlamalarni saqlashda xatolik' });
    }
});

router.get('/day', async (req, res) => {
    try {
        const now = davomat.localNow();
        const date = dateParam(req.query.date, now.date);
        const { settings, staff, dataSince } = await loadContext();
        const linked = staff.filter(s => s.faceState === 'approved');
        const grouped = groupMarks(await loadMarks(date, date, linked.map(s => s.trackId)));
        const rows = linked.map(s => {
            const summary = daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
            return { employee: publicEmployee(s), schedule: summary.schedule, scheduleText: scheduleText(summary.schedule), summary };
        }).sort((a, b) => (LIVE_ORDER.indexOf(a.summary.liveStatus) - LIVE_ORDER.indexOf(b.summary.liveStatus)) || a.employee.name.localeCompare(b.employee.name));
        res.json({
            date,
            today: now.date,
            nowMinutes: now.minutes,
            board: calc.summarizeBoard(rows.map(r => r.summary)),
            rows,
            unlinked: staff.length - linked.length,
            status: await davomat.getStatus(),
        });
    } catch (err) {
        console.error('GET /api/attendance/day', err);
        res.status(500).json({ error: "Davomat ma'lumotini olishda xatolik" });
    }
});

router.get('/range', async (req, res) => {
    try {
        const now = davomat.localNow();
        const to = dateParam(req.query.to, now.date);
        const from = dateParam(req.query.from, to);
        if (from > to) return res.status(400).json({ error: "Boshlanish sanasi tugash sanasidan keyin bo'lmasin" });
        if (calc.daysBetween(from, to) >= MAX_RANGE_DAYS) return res.status(400).json({ error: `Oraliq ${MAX_RANGE_DAYS} kundan oshmasin` });
        const dept = String(req.query.dept || '');
        const status = String(req.query.status || '');
        const { settings, staff, dataSince } = await loadContext();
        const linked = staff.filter(s => s.faceState === 'approved' && (!dept || dept === 'all' || s.deptKey === dept));
        const grouped = groupMarks(await loadMarks(from, to, linked.map(s => s.trackId)));
        const rows = [];
        for (let date = to; date >= from; date = calc.addDays(date, -1)) {
            for (const s of linked) {
                const summary = daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
                if (summary.result === 'future' || summary.result === 'no-data') continue;
                if (status === 'late' && summary.result !== 'late') continue;
                if (status === 'absent' && summary.result !== 'absent') continue;
                const { marks, schedule, ...rest } = summary;
                rows.push({ employeeId: s.id, scheduleText: scheduleText(schedule), ...rest, marksCount: marks.length });
            }
        }
        res.json({ from, to, today: now.date, dataSince, employees: linked.map(publicEmployee), rows });
    } catch (err) {
        console.error('GET /api/attendance/range', err);
        res.status(500).json({ error: "Davomat jadvalini olishda xatolik" });
    }
});

router.get('/employee/:id', async (req, res) => {
    try {
        const now = davomat.localNow();
        const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month || '')) ? String(req.query.month) : now.date.slice(0, 7);
        const { settings, staff, dataSince } = await loadContext();
        const s = staff.find(x => x.id === String(req.params.id));
        if (!s) return res.status(404).json({ error: 'Xodim topilmadi' });
        const from = `${month}-01`;
        const [y, m] = month.split('-').map(Number);
        const to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
        const grouped = groupMarks(await loadMarks(from, to, [s.trackId]));
        const days = [];
        for (let date = from; date <= to; date = calc.addDays(date, 1)) {
            const { schedule, ...summary } = daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
            days.push(summary);
        }
        const totals = {
            workedMinutes: days.reduce((a, d) => a + d.workedMinutes, 0),
            lateMinutes: days.reduce((a, d) => a + d.lateMinutes, 0),
            earlyLeaveMinutes: days.reduce((a, d) => a + d.earlyLeaveMinutes, 0),
            lunchOverMinutes: days.reduce((a, d) => a + d.lunchOverMinutes, 0),
            onTimeDays: days.filter(d => d.result === 'on-time').length,
            lateDays: days.filter(d => d.result === 'late').length,
            absentDays: days.filter(d => d.result === 'absent').length,
            leaveDays: days.filter(d => d.result === 'leave').length,
        };
        const photos = days.flatMap(d => d.marks.filter(mk => mk.photo).map(mk => ({ date: d.date, time: mk.time, kind: mk.kind, url: mk.photo, location: mk.location })))
            .reverse()
            .slice(0, 120);
        res.json({ employee: publicEmployee(s), schedule: s.schedule, leaves: s.leaves, month, dataSince, days, totals, photos });
    } catch (err) {
        console.error('GET /api/attendance/employee', err);
        res.status(500).json({ error: "Xodim davomatini olishda xatolik" });
    }
});

router.get('/feed', async (req, res) => {
    try {
        const now = davomat.localNow();
        const date = dateParam(req.query.date, now.date);
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 40));
        const { settings, staff } = await loadContext();
        const byId = new Map(staff.map(s => [s.trackId, s]));
        const grouped = groupMarks(await loadMarks(date, date));
        const items = [];
        for (const [key, marks] of grouped) {
            const id = key.split('|')[0];
            const s = byId.get(id);
            const kept = calc.dedupeMarks(marks, settings.dedupeSeconds);
            let prev = null;
            for (const { mark, t } of kept) {
                items.push({
                    id: mark.id,
                    datetime: mark.datetime,
                    time: calc.formatClock(t.minutes),
                    minutes: t.minutes,
                    status: mark.status,
                    kind: calc.markKind(mark.status, prev),
                    source: mark.source,
                    location: mark.location?.title || '',
                    photo: mark.photoUrl || '',
                    selfReported: mark.selfReported === true,
                    verifiedTime: mark.selfReported === true ? String(mark.verifiedAt || '').slice(11, 16) : '',
                    employeeId: s?.id || '',
                    name: s?.name || mark.userName || id,
                    avatar: s?.avatar || '',
                    linked: Boolean(s),
                });
                prev = mark.status;
            }
        }
        items.sort((a, b) => b.minutes - a.minutes || String(b.id).localeCompare(String(a.id)));
        res.json({ date, items: items.slice(0, limit) });
    } catch (err) {
        console.error('GET /api/attendance/feed', err);
        res.status(500).json({ error: 'Faollik lentasini olishda xatolik' });
    }
});

// ── Jonli kanal (SSE) ───────────────────────────────────────────────────────
const streamClients = new Set();
davomat.bus.on('event', event => {
    const chunk = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of streamClients) {
        try { res.write(chunk); } catch { /* uzilgan ulanish 'close' da o'chiriladi */ }
    }
});

router.get('/stream', async (req, res) => {
    if (streamClients.size >= 200) return res.status(503).json({ error: "Jonli ulanishlar soni to'lgan" });
    res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write(`retry: 5000\nevent: hello\ndata: ${JSON.stringify({ type: 'hello', status: await davomat.getStatus().catch(() => ({})) })}\n\n`);
    streamClients.add(res);
    const heartbeat = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* ignore */ } }, 20000);
    req.on('close', () => {
        clearInterval(heartbeat);
        streamClients.delete(res);
    });
});

module.exports = { router };
