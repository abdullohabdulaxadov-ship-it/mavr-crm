// 2+6 jadvali → CRM: takroriy sinxron (/two-six/sync). Eski bir martalik import o'chirilgan (410). Faqat rahbariyat.
const express = require('express');
const { authRequired } = require('../middleware/auth');
const importer = require('../services/importTwoSix');
const sync26 = require('../services/sync26');

const router = express.Router();
const { clientVersionRequired } = require('../services/clientVersion');
// Sinxron: faqat asosiy admin va boshqaruvchi/boshliq; «administrator» (qabulxona, cheklangan admin) — yo'q
const SYNC_ROLES = new Set(['admin', 'boshqaruvchi', 'boshliq']);
const canSync = u => Boolean(u) && !u.imp && SYNC_ROLES.has(u.realRole || u.role);

// Bir martalik import (2026-12-03) o'chirildi — o'rnini /two-six/sync bosadi. Sabab: qayta ishga tushirilsa lid holatini,
// chegirma/boshlash sanasini qayta yozadi, hisoblarni bekor qilib qayta yozadi, qo'lda qo'shilgan A-guruh a'zoliklarini
// arxivlaydi, noyabr davomatini CRM belgilari ustidan yozadi va qo'lda kiritilgan to'lov ustiga Yonda qo'shadi.
router.post('/two-six', authRequired, (req, res) => {
    if (!canSync(req.user)) return res.status(403).json({ error: "Faqat rahbariyat (admin, boshqaruvchi)" });
    res.status(410).json({ error: "Bir martalik import o'chirilgan — «2+6 jadvalidan sinxron» (/api/import/two-six/sync) dan foydalaning", code: 'IMPORT26_RETIRED' });
});
router.post('/two-six/fix-lead-payments', authRequired, clientVersionRequired, async (req, res) => {
    if (!canSync(req.user)) return res.status(403).json({ error: "Faqat rahbariyat (admin, boshqaruvchi)" });
    try { res.json(await importer.fixLeadPayments()); } catch (err) { res.status(500).json({ error: err.message }); }
});
// Takroriy sinxron: jadvalning hozirgi holati → CRM (faqat qo'shish/yangilash; CRM'dagi qo'lda kiritilganlar ustidan yozmaydi).
// dryRun standart true — natija ko'rsatiladi, hech narsa saqlanmaydi.
router.post('/two-six/sync', authRequired, clientVersionRequired, express.json({ limit: '4mb' }), async (req, res) => {
    if (!canSync(req.user)) return res.status(403).json({ error: "Faqat rahbariyat (admin, boshqaruvchi)" });
    try {
        const body = req.body || {};
        res.json(await sync26.run({ rows: body.rows, attendance: body.attendance, asOf: body.asOf, links: body.links, studentLinks: body.studentLinks, decisions: body.decisions, dryRun: body.dryRun !== false },
            `${sync26.ACTOR} (${req.user.name || req.user.email || req.user.id})`, req.user.id));
    } catch (err) {
        console.error('[sync26]', err);
        res.status(err.status || 500).json({ error: err.message });
    }
});
module.exports = router;
module.exports.canSync = canSync;
