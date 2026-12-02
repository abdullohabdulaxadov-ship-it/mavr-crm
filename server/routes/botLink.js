// Bot majburiyati: xodim @mavriy_bot'ga ulanganmi — CRM qulf oynasi shu bilan tekshiradi.
const express = require('express');
const { authRequired } = require('../middleware/auth');
const botGate = require('../services/botGate');

const router = express.Router();

router.get('/status', authRequired, async (req, res) => {
    try {
        botGate.invalidate();
        const status = await botGate.statusForUser(req.user.id);
        res.json({
            enabled: botGate.isEnabled(),
            linked: !!status.linked,
            blocked: !!status.blocked,
            botUrl: await botGate.botLink('crm'),
        });
    } catch (err) {
        console.error('[bot-link] status xatosi:', err.message);
        res.json({ enabled: botGate.isEnabled(), linked: true, blocked: false, botUrl: '' });
    }
});

module.exports = router;
