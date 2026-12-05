const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const marketing = require('../services/marketing');

const router = express.Router();
const handle = (label, fn) => async (req, res) => {
    try { res.set('Cache-Control', 'no-store'); res.json(await fn(req)); }
    catch (err) {
        if (!err.status) console.error(label, err);
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik', code: err.code });
    }
};

// GET /api/marketing/target?month=YYYY-MM&course=english — reja, fakt (sarf, lid, sifatli lid, CPL, CAC), kunlik qatorlar
router.get('/target', authRequired, handle('GET /api/marketing/target', req => marketing.summary(pool, req.user, req.query)));
// PUT /api/marketing/target/plan {month, budget, lidSoni, kvalLidSoni, kvalLidPct}
router.put('/target/plan', authRequired, handle('PUT /api/marketing/target/plan', req => marketing.savePlan(pool, req.user, req.body)));
// PUT /api/marketing/target/daily {date, budget, leadCount}
router.put('/target/daily', authRequired, handle('PUT /api/marketing/target/daily', req => marketing.saveDaily(pool, req.user, req.body)));

module.exports = router;
