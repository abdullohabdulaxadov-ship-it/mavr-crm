'use strict';
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const { pool } = require('../db');
const payroll = require('../services/salaryPayroll').createService({ pool });
const { todayTashkent, monthBounds } = require('../services/penalties');

const router = express.Router();
router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); }, authRequired);
const err = (res, error) => {
    if ([400, 401, 403, 404, 409, 422].includes(error.status))
        return res.status(error.status).json({ error: error.message });
    console.error('[salary] request failed', { code: error.code || 'INTERNAL' });
    res.status(500).json({ error: 'Maosh ma’lumotlarini yuklab bo‘lmadi' });
};
const handle = fn => async (req, res) => {
    try { res.json(await fn(req)); } catch (error) { err(res, error); }
};
const pinActor = (req, res, next) => req.headers['x-salary-actor-id'] === req.user?.id ? next()
    : res.status(409).json({ error: 'Akkaunt almashgan. Amalni qayta tekshiring.' });
const period = req => {
    const current = todayTashkent().slice(0, 7);
    const { start, end } = monthBounds(current);
    return { start: String(req.query.start || start), end: String(req.query.end || todayTashkent()) };
};

router.get('/me', handle(req => { const p = period(req); return payroll.mine(p.start, p.end, req.user); }));
router.get('/options', handle(req => payroll.options(req.user)));
router.get('/employees/:id', handle(req => { const p = period(req);
    return payroll.preview(req.params.id, p.start, p.end, req.user); }));
router.get('/settings/:ownerKind/:ownerId', handle(req =>
    payroll.config(req.params.ownerKind, req.params.ownerId, req.user)));
router.put('/settings', clientVersionRequired, pinActor,
    handle(req => payroll.saveConfig(req.body, req.user)));
router.post('/adjustments', clientVersionRequired, pinActor,
    handle(req => payroll.addAdjustment(req.body, req.user)));
router.get('/refund-reviews/:refundId', handle(req =>
    payroll.refundReview(req.params.refundId, req.user)));
router.post('/refund-reviews', clientVersionRequired, pinActor,
    handle(req => payroll.resolveRefundReview(req.body, req.user)));
router.post('/approve', clientVersionRequired, pinActor,
    handle(req => payroll.approve(req.body, req.user)));
router.post('/:id/paid', clientVersionRequired, pinActor,
    handle(req => payroll.markPaid(req.params.id, req.body, req.user)));

module.exports = { router, payroll };
