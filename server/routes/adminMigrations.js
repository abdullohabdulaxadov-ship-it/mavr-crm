// Admin-only ma'lumot migratsiyalari (idempotent): avval preview, keyin faqat preview'dagi id'lar bilan apply.
const express = require('express');
const { pool, upsertLeadWithClient } = require('../db');
const { authRequired } = require('../middleware/auth');
const sg = require('../services/studyGroups');
const pmt = require('../services/pmtMemberMigration').createService({ pool, groups: sg, upsertLeadWithClient });
const staffDemo = require('../services/staffDemo');
const staffLogins = require('../services/staffLogins');
const orphanDemo = require('../services/orphanStaffDemo');
const loginDupes = require('../services/studentLoginDupes');
const twoSixFlag = require('../services/twoSixFlagMigration');
const studentDelete = require('../services/studentDelete');
const atkazClose = require('../services/atkazClose');
const twoSixRebuild = require('../services/twoSixRebuild');

const r = express.Router();
const adminOnly = (req, res, next) => (req.user?.role === 'admin' && req.user?.realRole !== 'administrator'
    ? next() : res.status(403).json({ error: 'Faqat admin uchun' }));
const h = (label, fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (err) { if (!err.status) console.error(label, err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik' }); }
};
const ids = req => (Array.isArray(req.body?.ids) ? req.body.ids : null);

r.use(authRequired, adminOnly);
r.get('/pmt-members/preview', h('GET pmt preview', async () => { await sg.ensureStudyTables(); return pmt.preview(); }));
r.post('/pmt-members/apply', h('POST pmt apply', async req => { await sg.ensureStudyTables(); return pmt.apply(ids(req), req.user); }));
r.get('/staff-demo/preview', h('GET staff-demo preview', () => staffDemo.preview(pool)));
r.post('/staff-demo/apply', h('POST staff-demo apply', req => staffDemo.apply(pool, ids(req), req.user)));
r.post('/staff-demo/unhide', h('POST staff-demo unhide', req => staffDemo.unhide(pool, ids(req), req.user)));
// Akkaunti yo'q faol oddiy xodimlarga login (telefon) + parol (oxirgi 4 raqam) — parol javobda ko'rsatilmaydi
r.get('/staff-logins/preview', h('GET staff-logins preview', () => staffLogins.preview(pool)));
r.post('/staff-logins/apply', h('POST staff-logins apply', req => staffLogins.apply(pool, ids(req))));
// 2+6 lid aylantirilgan, lekin o'quvchi/a'zolikda program '2+6' yo'q — belgi qo'yish (tarifga tegmaydi)
r.get('/twosix-flag/preview', h('GET twosix-flag preview', async () => { await sg.ensureStudyTables(); return twoSixFlag.preview(pool); }));
r.post('/twosix-flag/apply', h('POST twosix-flag apply', async req => { await sg.ensureStudyTables(); return twoSixFlag.apply(pool, ids(req), req.user); }));

// HR'dan o'chirilgan xodimlarning demo o'quvchilari (demo_hr7, demo_hr8 …) — to'lovi/a'zoligi bo'lmasa o'chiriladi (arxivga)
r.get('/orphan-staff-demo/preview', h('GET orphan-staff-demo preview', () => orphanDemo.preview(pool)));
r.post('/orphan-staff-demo/apply', h('POST orphan-staff-demo apply', req => orphanDemo.apply(pool, ids(req), req.user)));

// Student App: bir xil login kalitiga ega o'quvchilar (faqat ko'rsatish — apply yo'q)
r.get('/student-login-dupes/preview', h('GET student-login-dupes preview', () => loginDupes.preview(pool)));

// O'quvchini butunlay o'chirish (dublikat/xato yozuv): avval check, keyin ism bilan tasdiqlab apply
r.get('/student-delete/:id/check', h('GET student-delete check', req => studentDelete.check(pool, req.params.id)));
r.post('/student-delete/:id/apply', h('POST student-delete apply', req => studentDelete.remove(pool, req.params.id, req.body?.confirmName, req.user)));
// «Atkaz qildi»: a'zolikni atkaz sanasi bilan yopish, hisoblarni bekor qilish, keyingi davomatni olib tashlash
r.post('/atkaz-close/preview', h('POST atkaz-close preview', req => atkazClose.run(pool, req.body?.items, req.user, false)));
r.post('/atkaz-close/apply', h('POST atkaz-close apply', req => atkazClose.run(pool, req.body?.items, req.user, true)));
// 2+6 moliyasini 2+6 saytidan qayta qurish (eski to'lovlar storno, 2 oy narx + 3-oydan 0, saytdagi to'lovlar)
r.post('/twosix-rebuild/preview', h('POST twosix-rebuild preview', async req => { await sg.ensureStudyTables(); return twoSixRebuild.run(pool, req.body?.items, req.user, false); }));
r.post('/twosix-rebuild/apply', h('POST twosix-rebuild apply', async req => { await sg.ensureStudyTables(); return twoSixRebuild.run(pool, req.body?.items, req.user, true); }));

// 3-komanda Google Sheets (CRM → jadval): holat, namuna va majburiy yuborish
r.get('/sheet3/status', authRequired, adminOnly, h('sheet3 status', async () => {
    const s3 = require('../services/sheet3Sync');
    return { configured: Boolean(process.env.SHEET3_WEBHOOK_URL), ...s3.state, timer: undefined };
}));
r.get('/sheet3/preview', authRequired, adminOnly, h('sheet3 preview', async req => {
    const rows = await require('../services/sheet3Sync').buildRows(pool);
    return { count: rows.length, sample: rows.slice(0, Number(req.query.n) || 5) };
}));
r.post('/sheet3/push', authRequired, adminOnly, h('sheet3 push', () => require('../services/sheet3Sync').push(pool, { force: true })));

module.exports = r;
