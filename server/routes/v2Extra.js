// V2: Maoshlar (5-bosqich), xonalar/slotlar va muassasalar (6-bosqich)
const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const salary = require('../services/salaryV2');
const inst = require('../services/institutions');
const sg = require('../services/studyGroups');
const hr = require('../services/hrV2');

const h = (label, fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (err) { if (!err.status) console.error(label, err); res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik' }); }
};
const w = [authRequired, clientVersionRequired];
const r = express.Router();
const curMonth = () => sg.todayTashkent().slice(0, 7);
r.get('/salary', authRequired, h('GET salary', req => salary.preview(pool, req.user, /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : curMonth())));
r.put('/salary/teacher-rate', ...w, h('PUT rate', req => salary.setRate(pool, req.user, req.body?.employeeId, req.body?.rate)));
r.put('/salary/rop-rule', ...w, h('PUT rop', req => salary.setRopRule(pool, req.user, req.body?.employeeId, req.body?.rule)));
r.get('/institutions', authRequired, h('GET inst', req => inst.list(pool, req.user)));
r.post('/institutions', ...w, h('POST inst', req => inst.add(pool, req.user, req.body)));
r.get('/institutions/:id', authRequired, h('GET inst one', req => inst.detail(pool, req.user, req.params.id)));
r.put('/institutions/:id', ...w, h('PUT inst', req => inst.update(pool, req.user, req.params.id, req.body)));
// Xonalar bandligi: slotlar × xonalar, to'qnashuvlar
r.get('/rooms', authRequired, h('GET rooms', async () => {
    const settings = await sg.getSettings();
    const { rows } = await pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL`);
    const today = sg.todayTashkent();
    const groups = rows.map(x => ({ id: x.id, ...(x.data || {}) })).filter(g => !g.archived && (!g.endDate || g.endDate >= today));
    return { slots: sg.LESSON_SLOTS, rooms: settings.rooms, groups: groups.map(g => ({ id: g.id, name: g.name, roomId: g.roomId || '', timeStart: g.timeStart || '', duration: g.duration || 90, weekdays: g.weekdays || [], telegramLink: g.telegramLink || '' })),
        conflicts: groups.map(g => { const c = sg.findRoomConflict(g, groups, today); return c ? { a: g.name, b: c.name, roomId: g.roomId } : null; }).filter(Boolean) };
}));
// 7-bosqich: jarima qoidalari, Jarimalarim + e'tiroz, jarima tarixi, xodim kartochkasi, maxfiy ma'lumot jurnali
const actor = async req => {
    try { const { rows } = await pool.query('SELECT name FROM users WHERE id = $1', [req.user?.id]); return String(rows[0]?.name || req.user?.email || '').slice(0, 120); }
    catch { return String(req.user?.email || ''); }
};
r.get('/penalty-rules', authRequired, h('GET rules', () => hr.listRules(pool)));
r.post('/penalty-rules', ...w, h('POST rule', async req => hr.addRule(pool, req.user, req.body, await actor(req))));
r.put('/penalty-rules/late-effective', ...w, h('PUT late eff', req => hr.setLateEffective(pool, req.user, req.body?.date || '')));
r.get('/my-penalties', authRequired, h('GET my pen', req => hr.myPenalties(pool, req.user, String(req.query.month || ''))));
r.post('/penalties/:id/dispute', ...w, h('POST dispute', async req => hr.dispute(pool, req.user, req.params.id, req.body, await actor(req))));
r.get('/penalties/:id/history', authRequired, h('GET pen hist', req => hr.history(pool, req.user, req.params.id)));
r.get('/penalty-disputes', authRequired, h('GET disputes', req => hr.listDisputes(pool, req.user, String(req.query.status || 'pending'))));
r.post('/penalty-disputes/:id/decide', ...w, h('POST decide', async req => hr.decide(pool, req.user, req.params.id, req.body, await actor(req))));
r.get('/hr/staff/:id', authRequired, h('GET staff', req => hr.staffProfile(pool, req.user, req.params.id)));
r.post('/hr/staff/:id/reveal', ...w, h('POST reveal', async req => hr.reveal(pool, req.user, req.params.id, String(req.body?.field || ''), await actor(req))));
r.delete('/hr/staff/:id/sessions/:sid', ...w, h('DEL staff session', req => hr.endSession(pool, req.user, req.params.id, req.params.sid)));
module.exports = r;
