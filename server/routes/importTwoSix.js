// Bir martalik: 2+6 jadvalidan CRM'ga ko'chirish (faqat rahbariyat). dryRun — tekshiruv, hech narsa saqlanmaydi.
const express = require('express');
const { authRequired } = require('../middleware/auth');
const importer = require('../services/importTwoSix');

const router = express.Router();
router.post('/two-six', authRequired, express.json({ limit: '2mb' }), async (req, res) => {
    if (!['admin', 'boshliq'].includes(req.user?.role)) return res.status(403).json({ error: "Faqat rahbariyat" });
    try {
        const body = req.body || {};
        res.json(await importer.run({ rows: body.rows, attendance: body.attendance, dryRun: body.dryRun !== false },
            `2+6 import (${req.user.name || req.user.email || req.user.id})`, req.user.id));
    } catch (err) {
        console.error('[import-26]', err);
        res.status(err.status || 500).json({ error: err.message });
    }
});
router.post('/two-six/fix-lead-payments', authRequired, async (req, res) => {
    if (!['admin', 'boshliq'].includes(req.user?.role)) return res.status(403).json({ error: "Faqat rahbariyat" });
    try { res.json(await importer.fixLeadPayments()); } catch (err) { res.status(500).json({ error: err.message }); }
});
module.exports = router;
