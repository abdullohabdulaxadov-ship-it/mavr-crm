// 2+6 dasturi va Kitoblar API (V2) — mantiq server/services/twoSix.js va books.js da
const express = require('express');
const db = require('../db');
const { pool } = db;
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const twoSix = require('../services/twoSix');
const books = require('../services/books');

const h = (label, fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (err) {
        if (!err.status) console.error(label, err);
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik', code: err.code });
    }
};
const w = [authRequired, clientVersionRequired];

const two = express.Router();
two.get('/list', authRequired, h('GET twosix/list', req => twoSix.list(pool, req.user, req.query)));
// Jamoa App admin bosh sahifasi: «2+6 dasturi — N oʻquvchi» (list bilan bir manba/scope)
two.get('/summary', authRequired, h('GET twosix/summary', async req => { const r = await twoSix.list(pool, req.user, {}); return { total: r.total, counts: r.counts, certStock: r.certStock }; }));
two.get('/lead/:id', authRequired, h('GET twosix/lead', req => twoSix.detail(pool, req.user, req.params.id)));
two.post('/lead/:id/stage', ...w, h('POST twosix/stage', req => twoSix.setStage(pool, db, req.user, req.params.id, req.body)));
two.post('/lead/:id/category', ...w, h('POST twosix/category', req => twoSix.setCategory(pool, db, req.user, req.params.id, req.body?.category)));
two.post('/lead/:id/comment', ...w, h('POST twosix/comment', req => twoSix.addComment(pool, db, req.user, req.params.id, req.body?.text)));
two.post('/lead/:id/test', ...w, h('POST twosix/test', req => twoSix.markTest(pool, db, req.user, req.params.id, req.body)));
// 2+6 faollashish sanasi (yagona manba: students.extra_data.twoSixActivatedAt)
const TSA = require('../services/twoSixActivation');
two.get('/activation/missing', authRequired, h('GET twosix/activation/missing', req => TSA.missing(pool, req.user)));
two.put('/activation/:studentId', ...w, h('PUT twosix/activation', req => TSA.adminSet(pool, req.user, req.params.studentId, req.body)));
two.get('/certs', authRequired, h('GET twosix/certs', req => twoSix.certs(pool, req.user)));
two.post('/certs', ...w, h('POST twosix/certs', req => twoSix.addCert(pool, req.user, req.body)));
two.delete('/certs/:id', ...w, h('DELETE twosix/certs', req => twoSix.deleteCert(pool, req.user, req.params.id)));
two.get('/certs/:id/photo', authRequired, async (req, res) => {
    try {
        const m = /^data:([^;]+);base64,(.*)$/.exec(await twoSix.certPhoto(pool, req.user, req.params.id));
        res.type(m[1]).send(Buffer.from(m[2], 'base64'));
    } catch (e) { res.status(e.status || 500).json({ error: e.message }); }
});
two.get('/faceid/stats', authRequired, h('GET twosix/faceid', req => twoSix.faceStats(pool, req.user, /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : undefined)));
two.get('/faceid/students', authRequired, h('GET twosix/faceid/students', req => twoSix.faceStudents(pool, req.user)));
two.post('/faceid/platform', ...w, h('POST twosix/faceid/platform', req => twoSix.platformMark(pool, req.user, req.body)));
two.post('/faceid/platform-import', ...w, h('POST twosix/faceid/platform-import', req => twoSix.platformImport(pool, req.user, req.body)));
two.get('/faceid/marks/:studentId', authRequired, h('GET twosix/faceid/marks', req => twoSix.faceMarks(pool, req.user, req.params.studentId, String(req.query.month || ''))));
// Avtomat import (brauzer/AI): X-Service-Key = TWOSIX_IMPORT_KEY; kalit sozlanmagan bo'lsa endpoint o'chiq
two.post('/faceid/import', (req, res, next) => {
    const key = process.env.TWOSIX_IMPORT_KEY || '';
    const got = String(req.headers['x-service-key'] || '');
    const crypto = require('crypto');
    if (!key || key.length < 16) return res.status(503).json({ error: 'Servis kaliti sozlanmagan' });
    const a = crypto.createHash('sha256').update(got).digest(), b = crypto.createHash('sha256').update(key).digest();
    if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Kalit noto\'g\'ri' });
    next();
}, h('POST twosix/faceid/import', req => twoSix.serviceImport(pool, req.body)));
// 2+6 sayti avtomat tekshiruvi (Chrome vazifasi): o'tganlar → ikki ✓, o'tmaganlar → ogohlantirish
const siteCheck = require('../services/twoSixSiteCheck');
const adminOnly = (req, res, next) => (require('../../js/roleMenu').roleKeyOf(req.user) === 'admin' ? next() : res.status(403).json({ error: 'Faqat admin' }));
two.post('/faceid/site-check', authRequired, adminOnly, h('POST twosix/faceid/site-check', req => siteCheck.check(req.user, req.body)));
two.get('/faceid/site-checks', authRequired, adminOnly, h('GET twosix/faceid/site-checks', req => siteCheck.recent(req.query.limit)));
two.post('/faceid/site-names', authRequired, adminOnly, h('POST twosix/faceid/site-names', req => siteCheck.setNames(req.body)));
two.post('/faceid/manual', ...w, h('POST twosix/faceid', req => twoSix.manualFaceId(pool, req.user, req.body)));
two.post('/faceid/:id/revoke', ...w, h('POST twosix/faceid/revoke', req => twoSix.revokeFaceId(pool, req.user, req.params.id, req.body?.reason)));
two.post('/price', ...w, h('POST twosix/price', req => twoSix.setPrice(pool, req.user, String(req.body?.studentId || ''), Boolean(req.body?.legacy))));

const bk = express.Router();
bk.get('/', authRequired, h('GET books', req => books.list(pool, req.user, req.query)));
bk.post('/take', ...w, h('POST books/take', req => books.take(pool, req.user, req.body)));
bk.post('/handover', ...w, h('POST books/handover', req => books.handover(pool, req.user, req.body?.ids)));
bk.post('/record-given', ...w, h('POST books/record-given', req => books.recordGiven(pool, req.user, req.body)));
bk.post('/:id/accept', ...w, h('POST books/accept', req => books.accept(pool, req.user, req.params.id)));
bk.post('/:id/reject', ...w, h('POST books/reject', req => books.reject(pool, req.user, req.params.id, req.body?.reason)));
bk.post('/:id/give', ...w, h('POST books/give', req => books.give(pool, req.user, req.params.id)));
bk.get('/student/:studentId', authRequired, h('GET books/student', req => books.forStudent(pool, req.user, req.params.studentId)));
bk.get('/reminders', authRequired, h('GET books/reminders', req => books.reminders(pool, req.user)));
bk.get('/:id/receipt', authRequired, h('GET books/receipt', req => books.receipt(pool, req.user, req.params.id)));

// Sidebar «ONLAYN» bloki: faqat CRM/Jamoa'da HOZIR faol ishlayotgan xodimlar (Abdulloh, 2026-12-07).
// Faollik — foydalanuvchi harakati (bosish, yozish, aylantirish) bo'lganda mijoz yuboradigan ping (sessions.last_active).
// Ochiq qolgan, lekin harakatsiz sahifa yoki Face ID «ishda» holati onlayn hisoblanmaydi.
const ONLINE_WINDOW_MIN = 3;
let activeColReady = null;
const ensureActiveCol = () => (activeColReady ||= pool.query("BEGIN; SET LOCAL lock_timeout = '3s'; ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_active TIMESTAMPTZ; COMMIT")
    .catch(e => { activeColReady = null; throw e; }));
const online = express.Router();
online.post('/ping', authRequired, h('POST online/ping', async req => {
    if (!req.user?.jti || req.user.role === 'student' || req.user.imp) return { ok: true };
    await ensureActiveCol();
    await pool.query(`UPDATE sessions SET last_active = now() WHERE jti = $1 AND (last_active IS NULL OR last_active < now() - interval '20 seconds')`, [req.user.jti]);
    return { ok: true };
}));
online.get('/', authRequired, h('GET online', async req => {
    await ensureActiveCol();
    const { rows } = await pool.query(`SELECT DISTINCT ON (u.id) u.id, u.name, u.avatar FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.last_active > now() - make_interval(mins => $1) AND u.role <> 'student' ORDER BY u.id, s.last_active DESC`, [ONLINE_WINDOW_MIN]);
    // data: URL avatarlar (2 MB gacha) javobni og'irlashtirmasin — havola beriladi
    const people = rows.map(r => ({ name: r.name, avatar: /^data:/.test(r.avatar || '') ? `/api/auth/avatar/${encodeURIComponent(r.id)}` : (r.avatar || '') }));
    // Haqiqiy rasmi bor xodimlar oldinda (avatar bo'lmasa — bosh harflar)
    const users = people.sort((a, b) => Number(!!b.avatar) - Number(!!a.avatar));
    return { count: users.length, users: users.slice(0, 5), ...(req.user?.role === 'student' ? {} : { all: users.slice(0, 100) }) };
}));

module.exports = { twoSixRouter: two, booksRouter: bk, onlineRouter: online };
