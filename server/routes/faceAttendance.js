// Face ID davomat API'si (server/services/faceAttendance). Clockster o'rniga, 2026-12-02.
//   Xodim:       GET /me · POST /me/challenge · POST /me/face (yuz namunasi) · POST /me/check (keldim/tushlik/ketdim)
//   Rahbariyat:  GET/PUT /settings · GET /faces · POST /employees/:id/face · POST /faces/:id/review
//                GET /attempts?date=&employeeId= · POST /manual · DELETE /marks/:id
//   Rasm:        GET /photos/:id (rahbariyat yoki rasm egasi)
const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const service = require('../services/faceAttendance');
const analyzer = require('../services/faceAttendance/face');

const router = express.Router();
router.use(authRequired);

function handle(fn) {
    return async (req, res) => {
        try {
            res.json(await fn(req));
        } catch (err) {
            if (err.status) return res.status(err.status).json({ error: err.message, code: err.code || undefined });
            console.error(`${req.method} /api/face-attendance${req.path}`, err);
            res.status(500).json({ error: 'Serverda xatolik' });
        }
    };
}
const meta = req => ({ ip: String(req.ip || '').replace(/^::ffff:/, ''), userAgent: req.get('user-agent') || '', userId: req.user?.id });

router.get('/me', handle(req => service.me(pool, req.user)));
router.post('/me/challenge', handle(req => service.challenge(pool, req.user)));
router.post('/me/face', handle(req => service.submitOwnFace(pool, analyzer, req.user, req.body)));
router.post('/me/check', handle(req => service.check(pool, analyzer, req.user, req.body, meta(req))));

// Real hayot oqimi (realflow.js): holat/so'rov, xodim javoblari, rahbariyat ro'yxati va qarorlari
const flow = require('../services/faceAttendance/realflow');
router.get('/me/status', handle(req => flow.status(pool, req.user)));
router.post('/me/flow', handle(req => flow.action(pool, analyzer, req.user, req.body, meta(req))));
router.get('/outside', handle(async req => ({ items: await flow.outsideList(pool, req.user, String(req.query.date || '')) })));
router.post('/outside/:id/review', handle(req => flow.review(pool, req.user, req.params.id, req.body)));

router.get('/settings', handle(async req => {
    if (!service.canManage(req.user)) throw Object.assign(new Error('Ruxsat yo‘q'), { status: 403 });
    return { settings: await service.getSettings(pool), yourIp: meta(req).ip };
}));
router.put('/settings', handle(async req => ({ settings: await service.saveSettings(pool, req.user, req.body?.settings || req.body) })));
router.get('/faces', handle(async req => ({ faces: await service.faces(pool, req.user) })));
router.post('/employees/:id/face', handle(req => service.enrollFor(pool, analyzer, req.user, req.params.id, req.body)));
router.post('/faces/:id/review', handle(req => service.reviewFace(pool, req.user, req.params.id, String(req.body?.decision || ''))));
router.get('/attempts', handle(async req => ({ attempts: await service.attempts(pool, req.user, String(req.query.date || ''), { employeeId: String(req.query.employeeId || '') }) })));
router.post('/manual', handle(req => service.manualMark(pool, req.user, req.body)));
router.delete('/marks/:id', handle(req => service.deleteMark(pool, req.user, req.params.id)));

router.get('/photos/:id', async (req, res) => {
    try {
        const row = await service.photo(pool, req.user, req.params.id);
        res.set('Cache-Control', 'private, max-age=86400');
        res.type(row.mime).send(row.data);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik' });
    }
});

module.exports = router;
