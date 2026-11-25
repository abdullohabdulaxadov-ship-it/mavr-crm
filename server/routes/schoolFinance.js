'use strict';
const express = require('express');
const { getSchoolFinance } = require('../services/schoolFinance');

// Dependencies are supplied by the application; tests never start the CRM database bootstrap.
function createSchoolFinanceRouter({ authRequired, pool, directory, groups }) {
    const router = express.Router();
    router.get('/', authRequired, async (req, res) => {
        res.set('Cache-Control', 'private, no-store');
        try { res.json(await getSchoolFinance({ pool, directory, groups }, req.user, req.query)); }
        catch (err) {
            if (err.status) return res.status(err.status).json({ error: err.message });
            console.error('[school-finance] read failed', { code: err.code || 'INTERNAL' });
            res.status(500).json({ error: 'Maktab moliyasini yuklab bo\'lmadi. Qayta urinib ko\'ring.' });
        }
    });
    return router;
}
module.exports = { createSchoolFinanceRouter };
