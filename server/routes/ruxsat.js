// Ruxsat so'rash va kelmagan kun jarimasi API (services/ruxsat.js).
//   Xodim: GET /me, POST /me/absent, POST /me/late, POST /me/explain
//   Admin/boshqaruvchi: GET /admin, GET /count, POST /permits/:id/decide, POST /absence/decide, PUT /settings
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const { pool } = require('../db');
const ruxsat = require('../services/ruxsat');

const router = express.Router();
const handle = (where, fn) => async (req, res) => {
    try { res.json(await fn(req)); } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message, code: err.code || '' });
        console.error(where, err);
        res.status(500).json({ error: 'Ruxsat so‘rashda xatolik' });
    }
};
async function withName(req) {
    try { const { rows } = await pool.query('SELECT name FROM users WHERE id=$1', [req.user?.id]); return { ...req.user, name: rows[0]?.name || '' }; }
    catch { return req.user; }
}
const w = [authRequired, clientVersionRequired];

// So'rovnoma qulfi (majburiy izoh) rahbar tomonidan vaqtincha ochilgan bo'lsa — explain bo'sh (services/lockUnlock.js)
router.get('/me', authRequired, handle('GET /api/ruxsat/me', async req => require('../services/lockUnlock').applySurvey(pool, req.user, await ruxsat.me(pool, req.user))));
router.post('/me/absent', ...w, handle('POST absent', req => ruxsat.requestAbsent(pool, req.user, req.body)));
router.post('/me/late', ...w, handle('POST late', req => ruxsat.requestLate(pool, req.user, req.body)));
router.post('/me/explain', ...w, handle('POST explain', req => ruxsat.explain(pool, req.user, req.body)));
router.get('/admin', authRequired, handle('GET admin', req => ruxsat.admin(pool, req.user, new Date(), String(req.query.month || ''))));
router.get('/count', authRequired, handle('GET count', async req => (ruxsat.canApprove(req.user) ? ruxsat.pendingCount(pool) : { permits: 0, absences: 0 })));
router.post('/permits/:id/decide', ...w, handle('POST decide', async req => ruxsat.decidePermit(pool, await withName(req), req.params.id, req.body)));
router.post('/absence/decide', ...w, handle('POST absence', async req => ruxsat.decideAbsence(pool, await withName(req), req.body)));
router.put('/settings', ...w, handle('PUT settings', req => ruxsat.saveSettings(pool, req.user, req.body)));

module.exports = router;
