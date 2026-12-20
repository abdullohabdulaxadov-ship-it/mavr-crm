// Qulflarni vaqtincha ochish API (services/lockUnlock.js).
//   GET  /api/locks/locked  — rahbar ko'radigan qulflangan xodimlar (admin/boshqaruvchi — hammasi, ROP — o'z jamoasi)
//   POST /api/locks/unlock  — { userId | employeeId, type: 'lead' | 'survey', minutes: 5 | 15 | 30 } · kuniga 3 marta
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const { pool } = require('../db');
const locks = require('../services/lockUnlock');

const router = express.Router();
const handle = (where, fn) => async (req, res) => {
    try { res.json(await fn(req)); } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message, code: err.code || '' });
        console.error(where, err);
        res.status(500).json({ error: 'Qulf amalida xatolik' });
    }
};
router.get('/locked', authRequired, handle('GET /api/locks/locked', req => locks.lockedList(pool, req.user)));
router.post('/unlock', authRequired, clientVersionRequired, handle('POST /api/locks/unlock', req => locks.unlock(pool, req.user, req.body || {})));

// Sotuvchi davomat qulfi (services/attLock.js)
router.get('/attendance-mine', authRequired, handle('GET /api/locks/attendance-mine', req => require('../services/attLock').mine(pool, req.user)));
router.post('/attendance-snooze', authRequired, clientVersionRequired, handle('POST /api/locks/attendance-snooze', req => require('../services/attLock').snooze(pool, req.user, req.body || {})));

module.exports = router;
