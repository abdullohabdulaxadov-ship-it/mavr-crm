// 2-vazifa, 5-bosqich: ruxsat so'rovlari API (services/leaveRequests.js).
// Ruxsat jarimalar bo'limi bilan bir xil: admin, boshliq, HR, HR-menejer, ROP (Administrator — yo'q).
// Qaror qabul qilinganda xodimga Telegram xabari ketadi (bot yoqilgan va «Ruxsat so'rovlari» belgilangan bo'lsa)
// va rahbarlarga borgan tugmali xabar yakuniy ko'rinishga o'tadi.
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const { pool } = require('../db');
const leaves = require('../services/leaveRequests');

const router = express.Router();
const LEAVE_ROLES = ['admin', 'boshliq', 'hr', 'hr-menejer', 'rop'];

function access(req, res, next) {
    if (req.user?.realRole === 'administrator') return res.status(403).json({ error: "Ruxsatlar bo'limiga ruxsat yo'q" });
    if (!LEAVE_ROLES.includes(req.user?.role || '')) return res.status(403).json({ error: "Ruxsatlar bo'limiga ruxsat yo'q" });
    return next();
}

async function withActor(req, res, next) {
    let name = '';
    try {
        const { rows } = await pool.query('SELECT name FROM users WHERE id = $1', [req.user?.id]);
        name = rows[0]?.name || '';
    } catch { /* ism topilmasa login yoziladi */ }
    req.actorName = String(name || req.user?.email || '').slice(0, 120);
    next();
}

function fail(res, err, where) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(where, err);
    res.status(500).json({ error: 'Ruxsatlarda xatolik' });
}

const handle = (where, fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    } catch (err) {
        fail(res, err, where);
    }
};

// Qarordan keyin: xodimga xabar + rahbarlardagi tugmali xabarni yopish (javob kutilmaydi)
const announce = request => leaves.announceDecision(request).catch(() => {});

router.use(authRequired, withActor, access);

router.get('/', handle('GET /api/leaves', req => leaves.listRequests({
    month: String(req.query.month || ''), status: String(req.query.status || ''),
    employeeId: String(req.query.employeeId || ''), kind: String(req.query.kind || ''),
})));

// CRM'dan ruxsat berish: standart holatda darhol tasdiqlangan (HR o'zi yozadi), `pending: true` bilan —
// ko'rib chiqishga qo'yiladi
router.post('/', clientVersionRequired, handle('POST /api/leaves', async req => {
    const request = await leaves.createRequest(req.body || {}, {
        source: 'crm',
        createdBy: req.actorName,
        status: req.body?.pending ? 'pending' : 'approved',
    });
    if (request.status === 'approved') leaves.notifyDecision(request).catch(() => {});
    return { ok: true, request };
}));

router.post('/:id/approve', clientVersionRequired, handle('POST /api/leaves/:id/approve', async req => {
    const request = await leaves.decideRequest(req.params.id, { status: 'approved', actor: req.actorName, note: req.body?.note });
    announce(request);
    return { ok: true, request };
}));

router.post('/:id/reject', clientVersionRequired, handle('POST /api/leaves/:id/reject', async req => {
    const note = String(req.body?.reason || req.body?.note || '').trim();
    if (note.length < 3) {
        const err = new Error('Rad etish sababini yozing');
        err.status = 400;
        throw err;
    }
    const request = await leaves.decideRequest(req.params.id, { status: 'rejected', actor: req.actorName, note });
    announce(request);
    return { ok: true, request };
}));

router.post('/:id/cancel', clientVersionRequired, handle('POST /api/leaves/:id/cancel', async req => {
    const request = await leaves.cancelRequest(req.params.id, { actor: req.actorName, reason: req.body?.reason });
    announce(request);
    return { ok: true, request };
}));

module.exports = router;
