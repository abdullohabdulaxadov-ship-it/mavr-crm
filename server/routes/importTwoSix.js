// Bir martalik: 2+6 jadvalidan CRM'ga ko'chirish (faqat rahbariyat). dryRun — tekshiruv, hech narsa saqlanmaydi.
const express = require('express');
const { authRequired } = require('../middleware/auth');
const importer = require('../services/importTwoSix');
const sync26 = require('../services/sync26');
const { clientVersionRequired } = require('../services/clientVersion');
// Sinxron: faqat asosiy admin va boshqaruvchi/boshliq; «administrator» (qabulxona, cheklangan admin) — yo'q
const SYNC_ROLES = new Set(['admin', 'boshqaruvchi', 'boshliq']);
const canSync = u => Boolean(u) && !u.imp && SYNC_ROLES.has(u.realRole || u.role);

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
// Takroriy sinxron: jadvalning hozirgi holati → CRM (faqat qo'shish/yangilash; CRM'dagi qo'lda kiritilganlar ustidan yozmaydi).
// dryRun standart true — natija ko'rsatiladi, hech narsa saqlanmaydi.
router.post('/two-six/sync', authRequired, clientVersionRequired, express.json({ limit: '4mb' }), async (req, res) => {
    if (!canSync(req.user)) return res.status(403).json({ error: "Faqat rahbariyat (admin, boshqaruvchi)" });
    try {
        const body = req.body || {};
        res.json(await sync26.run({ rows: body.rows, attendance: body.attendance, asOf: body.asOf, links: body.links, dryRun: body.dryRun !== false },
            `${sync26.ACTOR} (${req.user.name || req.user.email || req.user.id})`, req.user.id));
    } catch (err) {
        console.error('[sync26]', err);
        res.status(err.status || 500).json({ error: err.message });
    }
});
module.exports = router;
module.exports.canSync = canSync;
