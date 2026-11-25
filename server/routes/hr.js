// HR bo'limi — Vakansiya voronkasi API'si.
//
//   POST /api/hr/webhook        — Telegram boti arizani shu yerga yuboradi
//                                 (X-Webhook-Secret bilan himoyalangan)
//   GET  /api/hr/candidates     — CRM uchun nomzodlar ro'yxati (JWT)
//   PATCH /api/hr/candidates/:id— bosqichni o'zgartirish / izoh (JWT)
//   DELETE /api/hr/candidates/:id
//   GET  /api/hr/stages         — ustunlar ro'yxati (bir joydan boshqarish uchun)

const express = require('express');
const { authRequired } = require('../middleware/auth');
const { webhookSecretRequired } = require('../middleware/webhook');
const {
    HR_STAGES, listCandidates, insertCandidate, updateCandidate, deleteCandidate,
} = require('../services/hrCandidates');

const router = express.Router();

// Vakansiya voronkasini faqat HR va rahbariyat ko'radi
const HR_ROLES = ['admin', 'boshliq', 'hr', 'hr-menejer', 'rop'];
function hrAccess(req, res, next) {
    // 5-vazifa: Administrator HR bo'limiga kirmaydi
    if (req.user?.realRole === 'administrator') return res.status(403).json({ error: 'Vakansiya bo\'limiga ruxsat yo\'q' });
    const role = req.user?.role || '';
    if (HR_ROLES.includes(role)) return next();
    return res.status(403).json({ error: 'Vakansiya bo\'limiga ruxsat yo\'q' });
}

// ── Bot -> CRM ──────────────────────────────────────────────────────────────
router.post('/webhook', webhookSecretRequired, async (req, res) => {
    try {
        const body = req.body || {};
        const result = await insertCandidate(body);
        console.log(`[hr] ${result.duplicate ? 'YANGILANDI' : 'YANGI NOMZOD'}  ` +
            `ism="${body.full_name || body.fullName}" vakansiya="${body.vacancy_name || '-'}" id=${result.id}`);
        res.status(result.duplicate ? 200 : 201).json({ ok: true, id: result.id, duplicate: result.duplicate });
    } catch (err) {
        console.error('[hr] webhook XATO:', err.message);
        res.status(400).json({ ok: false, error: err.message });
    }
});

// ── CRM ────────────────────────────────────────────────────────────────────
router.get('/stages', authRequired, (req, res) => {
    res.json({ stages: HR_STAGES });
});

router.get('/candidates', authRequired, hrAccess, async (req, res) => {
    try {
        res.json({ stages: HR_STAGES, candidates: await listCandidates() });
    } catch (err) {
        console.error('GET /api/hr/candidates', err);
        res.status(500).json({ error: 'Nomzodlarni olishda xatolik' });
    }
});

router.patch('/candidates/:id', authRequired, hrAccess, async (req, res) => {
    try {
        const updated = await updateCandidate(req.params.id, req.body || {});
        if (!updated) return res.status(404).json({ error: 'Nomzod topilmadi' });
        res.json({ ok: true, candidate: updated });
    } catch (err) {
        console.error('PATCH /api/hr/candidates', err);
        res.status(500).json({ error: 'Saqlashda xatolik' });
    }
});

router.delete('/candidates/:id', authRequired, hrAccess, async (req, res) => {
    try {
        const ok = await deleteCandidate(req.params.id);
        if (!ok) return res.status(404).json({ error: 'Nomzod topilmadi' });
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/hr/candidates', err);
        res.status(500).json({ error: 'O\'chirishda xatolik' });
    }
});

module.exports = router;
