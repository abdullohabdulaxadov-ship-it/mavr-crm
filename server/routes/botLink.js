// Bot majburiyati: xodimning @mavriy_bot ulanishi (raqamsiz, bir martalik havola — Domwork sxemasi).
const express = require('express');
const { authRequired } = require('../middleware/auth');
const botGate = require('../services/botGate');
const linkRequests = require('../services/botLinkRequests');

const router = express.Router();

router.get('/status', authRequired, async (req, res) => {
    try {
        const status = await botGate.statusForUser(req.user.id, { force: req.query.force === '1' });
        const ready = !!(await botGate.botUsername().catch(() => ''));
        res.json({ enabled: botGate.isEnabled() && ready, linked: !!status.linked,
            complete: status.linked && status.complete !== false, missing: status.missing || [], required: status.required || [], blocked: !!status.blocked, username: status.username || '' });
    } catch (err) {
        console.error('[bot-link] status xatosi:', err.message);
        res.json({ enabled: botGate.isEnabled(), linked: true, blocked: false });
    }
});

// Yangi bir martalik havola + QR (15 daqiqa)
router.post('/create', authRequired, async (req, res) => {
    try {
        if (req.user.role === 'student') return res.status(403).json({ error: "Xodim hisobi bilan kiring" });
        res.json(await linkRequests.create('user', req.user.id));
    } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message });
        console.error('[bot-link] create xatosi:', err.message);
        res.status(500).json({ error: "Havola yaratilmadi. Qayta urinib ko'ring." });
    }
});

module.exports = router;
