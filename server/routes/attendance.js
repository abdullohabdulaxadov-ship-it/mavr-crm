// HR — «Davomat va vaqt nazorati» API'si (Clockster integratsiyasi, server/services/clockster.js).
//
//   GET  /api/attendance/status            — ulanish holati (token, oxirgi sinxron, xato)
//   POST /api/attendance/sync              — hozir sinxronlash (xodimlar + 7 kun)
//   GET  /api/attendance/settings          — grafiklar, ta'tillar, bog'lanishlar
//   PUT  /api/attendance/settings          — saqlash (tekshirib, normallashtirib)
//   GET  /api/attendance/clockster-users   — Clockster xodimlari (bog'lash uchun)
//   GET  /api/attendance/day?date=         — jonli doska: vidjetlar + har xodim bo'yicha kun
//   GET  /api/attendance/range?from=&to=&dept=&status=  — jadval / eksport (kun × xodim)
//   GET  /api/attendance/employee/:id?month=YYYY-MM     — shaxsiy kartochka: kalendar, rasmlar, jami
//   GET  /api/attendance/feed?date=&limit=  — jonli faollik lentasi
//   GET  /api/attendance/stream            — SSE: punch / sync / sync-error / settings hodisalari
//   POST /api/clockster/webhook            — Clockster webhook (imzo tekshiriladi, JWT'siz)
//
// Ko'rish va sozlash: admin, boshliq (CRM'da HR bo'limi shu rollarga ochiq).

const express = require('express');
const { authRequired } = require('../middleware/auth');
const { pool } = require('../db');
const clockster = require('../services/clockster');
const calc = require('../services/attendanceCalc');

const router = express.Router();
const webhookRouter = express.Router();

const ATTENDANCE_ROLES = new Set(['admin', 'boshliq']);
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

router.use(authRequired, attendanceAccess);

router.get('/status', async (req, res) => {
    try {
        const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM attendance_marks WHERE local_date = $1', [clockster.localNow().date]);
        const cusers = await clockster.getClocksterUsers();
        res.json({ ...clockster.getStatus(), marksToday: rows[0]?.n || 0, clocksterUsers: cusers.users.length, clocksterUsersSyncedAt: cusers.syncedAt });
    } catch (err) {
        console.error('GET /api/attendance/status', err);
        res.status(500).json({ error: 'Holatni olishda xatolik' });
    }
});

router.post('/sync', async (req, res) => {
    const result = await clockster.pollOnce({ full: true });
    if (result.reason === 'not_configured') return res.status(409).json({ error: "Clockster API token hali sozlanmagan (.env → CLOCKSTER_TOKEN)" });
    if (result.reason === 'rate_budget') return res.status(429).json({ error: `Clockster API limiti tugashiga yaqin — ${result.waitSeconds} soniyadan keyin qayta urinib ko'ring` });
    if (result.skipped) return res.status(409).json({ error: 'Sinxronlash allaqachon ketmoqda — bir oz kuting' });
    if (!result.ok) return res.status(502).json({ error: result.error });
    res.json(result);
});

router.get('/settings', async (req, res) => {
    try {
        res.json({ settings: await clockster.getSettings(), departments: calc.ATTENDANCE_DEPARTMENTS.map(({ key, label }) => ({ key, label })), defaults: calc.DEFAULT_SCHEDULE });
    } catch (err) {
        console.error('GET /api/attendance/settings', err);
        res.status(500).json({ error: 'Sozlamalarni olishda xatolik' });
    }
});

router.put('/settings', async (req, res) => {
    try {
        const settings = await clockster.saveSettings(req.body?.settings || req.body || {}, req.user?.email || req.user?.id || '');
        res.json({ settings });
    } catch (err) {
        console.error('PUT /api/attendance/settings', err);
        res.status(500).json({ error: 'Sozlamalarni saqlashda xatolik' });
    }
});

router.get('/clockster-users', async (req, res) => {
    try {
        res.json(await clockster.getClocksterUsers());
    } catch (err) {
        console.error('GET /api/attendance/clockster-users', err);
        res.status(500).json({ error: "Clockster xodimlarini olishda xatolik" });
    }
});

router.get('/day', async (req, res) => {
    try {
        const now = clockster.localNow();
        const date = dateParam(req.query.date, now.date);
        const { settings, staff, dataSince } = await loadContext();
        const linked = staff.filter(s => s.clocksterUserId);
        const grouped = groupMarks(await loadMarks(date, date, linked.map(s => s.clocksterUserId)));
        const rows = linked.map(s => {
            const summary = daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
            return { employee: publicEmployee(s), schedule: s.schedule, scheduleText: scheduleText(s.schedule), summary };
        }).sort((a, b) => (LIVE_ORDER.indexOf(a.summary.liveStatus) - LIVE_ORDER.indexOf(b.summary.liveStatus)) || a.employee.name.localeCompare(b.employee.name));
        res.json({
            date,
            today: now.date,
            nowMinutes: now.minutes,
            board: calc.summarizeBoard(rows.map(r => r.summary)),
            rows,
            unlinked: staff.length - linked.length,
            status: clockster.getStatus(),
        });
    } catch (err) {
        console.error('GET /api/attendance/day', err);
        res.status(500).json({ error: "Davomat ma'lumotini olishda xatolik" });
    }
});

router.get('/range', async (req, res) => {
    try {
        const now = clockster.localNow();
        const to = dateParam(req.query.to, now.date);
        const from = dateParam(req.query.from, to);
        if (from > to) return res.status(400).json({ error: "Boshlanish sanasi tugash sanasidan keyin bo'lmasin" });
        if (calc.daysBetween(from, to) >= MAX_RANGE_DAYS) return res.status(400).json({ error: `Oraliq ${MAX_RANGE_DAYS} kundan oshmasin` });
        const dept = String(req.query.dept || '');
        const status = String(req.query.status || '');
        const { settings, staff, dataSince } = await loadContext();
        const linked = staff.filter(s => s.clocksterUserId && (!dept || dept === 'all' || s.deptKey === dept));
        const grouped = groupMarks(await loadMarks(from, to, linked.map(s => s.clocksterUserId)));
        const rows = [];
        for (let date = to; date >= from; date = calc.addDays(date, -1)) {
            for (const s of linked) {
                const summary = daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
                if (summary.result === 'future' || summary.result === 'no-data') continue;
                if (status === 'late' && summary.result !== 'late') continue;
                if (status === 'absent' && summary.result !== 'absent') continue;
                const { marks, schedule, ...rest } = summary;
                rows.push({ employeeId: s.id, scheduleText: scheduleText(s.schedule), ...rest, marksCount: marks.length });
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
        const now = clockster.localNow();
        const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(req.query.month || '')) ? String(req.query.month) : now.date.slice(0, 7);
        const { settings, staff, dataSince } = await loadContext();
        const s = staff.find(x => x.id === String(req.params.id));
        if (!s) return res.status(404).json({ error: 'Xodim topilmadi' });
        const from = `${month}-01`;
        const [y, m] = month.split('-').map(Number);
        const to = `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
        const grouped = groupMarks(await loadMarks(from, to, s.clocksterUserId ? [s.clocksterUserId] : []));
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
        const now = clockster.localNow();
        const date = dateParam(req.query.date, now.date);
        const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 40));
        const { settings, staff, byClockster } = await loadContext();
        const byCid = new Map(staff.filter(s => s.clocksterUserId).map(s => [s.clocksterUserId, s]));
        const grouped = groupMarks(await loadMarks(date, date));
        const items = [];
        for (const [key, marks] of grouped) {
            const cid = Number(key.split('|')[0]);
            const s = byCid.get(cid);
            const cu = byClockster.get(cid);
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
                    employeeId: s?.id || '',
                    name: s?.name || cu?.name || mark.userName || `Clockster #${cid}`,
                    avatar: s?.avatar || cu?.photo || '',
                    linked: Boolean(s),
                });
                prev = mark.status;
            }
        }
        items.sort((a, b) => b.minutes - a.minutes || b.id - a.id);
        res.json({ date, items: items.slice(0, limit) });
    } catch (err) {
        console.error('GET /api/attendance/feed', err);
        res.status(500).json({ error: 'Faollik lentasini olishda xatolik' });
    }
});

// ── Jonli kanal (SSE) ───────────────────────────────────────────────────────
const streamClients = new Set();
clockster.bus.on('event', event => {
    const chunk = `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`;
    for (const res of streamClients) {
        try { res.write(chunk); } catch { /* uzilgan ulanish 'close' da o'chiriladi */ }
    }
});

router.get('/stream', (req, res) => {
    if (streamClients.size >= 200) return res.status(503).json({ error: "Jonli ulanishlar soni to'lgan" });
    res.status(200).set({
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write(`retry: 5000\nevent: hello\ndata: ${JSON.stringify({ type: 'hello', status: clockster.getStatus() })}\n\n`);
    streamClients.add(res);
    const heartbeat = setInterval(() => { try { res.write(': ping\n\n'); } catch { /* ignore */ } }, 20000);
    req.on('close', () => {
        clearInterval(heartbeat);
        streamClients.delete(res);
    });
});

// ── Clockster webhook ───────────────────────────────────────────────────────
webhookRouter.post('/webhook', (req, res) => {
    const { webhookSecret } = clockster.config();
    if (!webhookSecret) return res.status(503).json({ error: 'Webhook sozlanmagan' });
    const ok = clockster.verifyWebhookSignature({
        rawBody: req.rawBody,
        timestamp: req.get('X-Clockster-Timestamp'),
        signature: req.get('X-Clockster-Signature'),
        secret: webhookSecret,
    });
    if (!ok) return res.status(400).json({ error: "Imzo noto'g'ri yoki muddati o'tgan" });
    const delivery = req.get('X-Clockster-Delivery') || (req.body?.id !== undefined ? `id:${req.body.id}` : '');
    const fresh = clockster.rememberDelivery(delivery);
    res.status(202).json({ ok: true, duplicate: !fresh });
    if (fresh) setImmediate(() => { clockster.handleWebhookEvent(req.body).catch(err => console.warn('[clockster webhook]', err.message)); });
});

module.exports = { router, webhookRouter };
