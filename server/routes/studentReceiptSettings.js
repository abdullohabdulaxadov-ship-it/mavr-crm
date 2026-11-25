'use strict';

const express = require('express');

function createReceiptSettingsRouter({ authRequired, settings,
    getClientVersion = require('../services/clientVersion').getClientVersion }) {
    if (!authRequired || !settings) throw new TypeError('Receipt settings router dependencies are required');
    const router = express.Router();
    router.use((req, res, next) => { res.set('Cache-Control', 'private, no-store'); next(); },
        authRequired, (req, res, next) => {
            if (!['admin', 'boshliq'].includes(req.user?.role) || req.user?.realRole === 'administrator')
                return res.status(403).json({ error: 'Chek kanalini boshqarishga ruxsat yo‘q' });
            next();
        });
    const handle = operation => async (req, res) => {
        try { res.json(await operation(req)); }
        catch (error) {
            const status = Number.isInteger(error.status) && error.status >= 400 && error.status < 500
                ? error.status : 500;
            if (status === 500) console.error('[receipt-settings]', error);
            res.status(status).json({ error: status === 500 ? 'Chek kanali sozlamasida xatolik' : error.message });
        }
    };
    router.get('/settings', handle(req => settings.get(req.user)));
    router.put('/settings', (req, res, next) => {
        if (req.headers['x-client-version'] !== getClientVersion())
            return res.status(409).json({ error: 'Sahifa eskirgan. Yangilang' });
        if (req.headers['x-cash-actor-id'] !== req.user?.id)
            return res.status(403).json({ error: 'CRM akkaunti mos kelmadi' });
        next();
    }, handle(req => settings.set(req.body, req.user)));
    return router;
}

module.exports = { createReceiptSettingsRouter };
