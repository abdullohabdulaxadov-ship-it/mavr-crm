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
const SAL = require('../services/studentAppLogin');
// GET /api/students/app-login/audit — kirish holati hisoboti (faqat rahbariyat)
r.get('/app-login/audit', authRequired, h(req => SAL.audit(pool, req.user)));
// POST /api/students/:id/app-login/reset — parolni standartga (telefonning oxirgi 4 raqami) qaytarish; parol javobda yo'q
r.post('/:id/app-login/reset', authRequired, h(async req => {
    const { rows: [row] } = await pool.query('SELECT id, extra_data FROM students WHERE id = $1', [String(req.params.id || '')]);
    if (!row) throw Object.assign(new Error("O'quvchi topilmadi"), { status: 404 });
    if (!(await SAL.canManageRow(pool, pool, req.user, row))) throw Object.assign(new Error("Bu o'quvchiga ruxsat yo'q"), { status: 403 });
    const name = req.user?.name || req.user?.email || 'Xodim';
    const res = await SAL.resetToDefault(pool, row.id, { byId: String(req.user.id), byName: String(name) });
    // O'quvchi botga ulangan bo'lsa — unga ham aytiladi
    let bot = 'not-linked';
    try {
        const rcp = await require('../services/botIdentity').recipientByStudentId(row.id);
        if (rcp?.chat_id && String(process.env.TELEGRAM_BOT_TOKEN || '').trim()) {
            await require('../services/telegramApi').sendMessage(rcp.chat_id, `🔑 <b>Ilova paroli yangilandi</b>\nLogin: <code>${res.login}</code>\nParol: <code>${res.password}</code>`);
            bot = 'sent';
        }
    } catch { bot = 'failed'; }
    return { ok: true, login: res.login, loginIsPhone: res.loginIsPhone, passwordHint: "telefonning oxirgi 4 raqami", bot };
}));
r.get('/:id/app-login', authRequired, h(req => svc.get(req.params.id, req.user)));
r.put('/:id/app-login', authRequired, h(req => svc.set(req.params.id, req.body, req.user)));

module.exports = r;
