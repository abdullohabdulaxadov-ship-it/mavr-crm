const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const analytics = require('../services/analytics');

const router = express.Router();
const handle = (label, fn) => async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json(await fn(req)); }
    catch (err) {
        if (!err.status) console.error(label, err);
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik', code: err.code });
    }
};

// GET /api/analytics/summary?tab=sales|acad|staff|fin&period=day|week|month|quarter&course=english — Desktop D-N1 va Jamoa J-An* bir xil
router.get('/summary', authRequired, handle('GET /api/analytics/summary', req => analytics.summary(pool, req.user, req.query)));
// GET /api/analytics/reports?role=sotuv-menejeri&period=day|week|month — Jamoa J-Analytics «Hisobotlar»
router.get('/reports', authRequired, handle('GET /api/analytics/reports', req => analytics.report(pool, req.user, req.query)));

module.exports = router;
