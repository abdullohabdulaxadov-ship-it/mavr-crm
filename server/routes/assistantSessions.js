// Yordamchi ustoz mashg'ulotlari — xodimlar uchun API (/api/assistant-sessions).
//   yordamchi (realRole 'yordamchi'): o'z bo'sh vaqtlari va o'ziga yozilganlar
//   admin / boshliq / boshqaruvchi / administrator (qabulxona) / rop: hammasi
// O'quvchi tomoni: server/routes/studentApp.js (/api/student-app/assistant/*).

const express = require('express');
const { authRequired } = require('../middleware/auth');
const svc = require('../services/assistantSessions');

const router = express.Router();

const isManager = req => ['admin', 'boshliq', 'rop'].includes(req.user?.role);
const isAssistant = req => req.user?.realRole === 'yordamchi';

function send(res, err, label) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(label, err);
    return res.status(500).json({ error: 'Server xatoligi' });
}

// Qaysi yordamchi ustida ishlanayotgani: yordamchi — faqat o'zi; rahbar — ?assistantId
async function scope(req) {
    if (isAssistant(req)) {
        const id = await svc.assistantIdForUser(req.user);
        if (!id) { const e = new Error("HR'da sizning yordamchi ustoz yozuvingiz topilmadi"); e.status = 403; throw e; }
        return id;
    }
    if (isManager(req)) return String(req.query.assistantId || req.body?.assistantId || '') || null;
    const e = new Error("Ruxsat yo'q"); e.status = 403; throw e;
}

router.use(authRequired);

router.get('/config', async (req, res) => {
    try {
        const own = isAssistant(req) ? await svc.assistantIdForUser(req.user) : null;
        if (!own && !isManager(req)) return res.status(403).json({ error: "Ruxsat yo'q" });
        res.json({
            sessionMinutes: svc.SESSION_MINUTES, weeklyLimit: svc.WEEKLY_LIMIT, bookAheadDays: svc.BOOK_AHEAD_DAYS,
            myAssistantId: own, canManage: isManager(req),
            assistants: isManager(req) ? await svc.listAssistants() : [],
        });
    } catch (err) { send(res, err, 'GET /api/assistant-sessions/config'); }
});

router.get('/availability', async (req, res) => {
    try {
        const id = await scope(req);
        if (!id) return res.status(400).json({ error: 'assistantId kerak' });
        res.json({ assistantId: id, windows: await svc.getAvailability(id) });
    } catch (err) { send(res, err, 'GET /api/assistant-sessions/availability'); }
});

router.put('/availability', async (req, res) => {
    try {
        const id = await scope(req);
        if (!id) return res.status(400).json({ error: 'assistantId kerak' });
        res.json({ assistantId: id, windows: await svc.setAvailability(id, req.body?.windows) });
    } catch (err) { send(res, err, 'PUT /api/assistant-sessions/availability'); }
});

router.get('/bookings', async (req, res) => {
    try {
        const id = await scope(req);
        res.json({ bookings: await svc.listBookings({ assistantId: id, from: req.query.from, to: req.query.to }) });
    } catch (err) { send(res, err, 'GET /api/assistant-sessions/bookings'); }
});

router.patch('/bookings/:id', async (req, res) => {
    try {
        const id = await scope(req);
        const booking = await svc.setBookingStatus({
            bookingId: req.params.id, status: req.body?.status, note: req.body?.note,
            assistantId: isAssistant(req) ? id : null,
        });
        res.json({ booking });
    } catch (err) { send(res, err, 'PATCH /api/assistant-sessions/bookings/:id'); }
});

router.post('/bookings/:id/confirm', async (req, res) => {
    try {
        const id = await scope(req);
        res.json({ booking: await svc.confirmBooking({ bookingId: req.params.id, assistantId: isAssistant(req) ? id : null }) });
    } catch (err) { send(res, err, 'POST /api/assistant-sessions/bookings/:id/confirm'); }
});

// Bo'sh vaqtlar (qabulxona o'quvchini telefon orqali yozib qo'yishi uchun)
router.get('/free', async (req, res) => {
    try {
        if (!isManager(req)) return res.status(403).json({ error: "Ruxsat yo'q" });
        res.json({ slots: await svc.freeSlots({ from: req.query.from }) });
    } catch (err) { send(res, err, 'GET /api/assistant-sessions/free'); }
});

router.post('/bookings', async (req, res) => {
    try {
        if (!isManager(req)) return res.status(403).json({ error: "Ruxsat yo'q" });
        const { studentId, assistantId, date, start } = req.body || {};
        if (!studentId) return res.status(400).json({ error: "O'quvchi tanlanmagan" });
        const booking = await svc.book({ studentId, assistantId, date, start, createdBy: `staff:${req.user.id}` });
        res.status(201).json({ booking });
    } catch (err) { send(res, err, 'POST /api/assistant-sessions/bookings'); }
});

module.exports = router;
