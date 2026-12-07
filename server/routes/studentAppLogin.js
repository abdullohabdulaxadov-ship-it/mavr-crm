'use strict';
// GET /api/students/:id/app-login — holat (login, parol bormi, standart taklif); parol/hash qaytarilmaydi
// PUT /api/students/:id/app-login {login, password?, platformCourseId?} — rol va «o'zining o'quvchisi» serverda tekshiriladi
const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const svc = require('../services/studentAppLogin').createService({ pool });

const r = express.Router();
const h = fn => async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try { res.json(await fn(req)); }
    catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
        // Xato matnida ham parol bo'lmasin — faqat yo'l va kod
        console.error('[student-app-login]', req.method, req.params.id, err.code || err.message);
        res.status(500).json({ error: 'Serverda xatolik' });
    }
};
// POST /api/students/app-login/auto-all — logini yo'q barcha o'quvchilarga login = telefon, parol = oxirgi 4 raqam (faqat rahbariyat)
r.post('/app-login/auto-all', authRequired, h(req => require('../services/studentAppLogin').autoCreateAll(pool, req.user)));
r.get('/:id/app-login', authRequired, h(req => svc.get(req.params.id, req.user)));
r.put('/:id/app-login', authRequired, h(req => svc.set(req.params.id, req.body, req.user)));

module.exports = r;
