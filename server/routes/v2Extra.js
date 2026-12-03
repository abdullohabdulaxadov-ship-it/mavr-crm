// V2: Maoshlar (5-bosqich), xonalar/slotlar va muassasalar (6-bosqich)
const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const salary = require('../services/salaryV2');
const inst = require('../services/institutions');
const sg = require('../services/studyGroups');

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
// Xonalar bandligi: slotlar × xonalar, to'qnashuvlar
r.get('/rooms', authRequired, h('GET rooms', async () => {
    const settings = await sg.getSettings();
    const { rows } = await pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL`);
    const today = sg.todayTashkent();
    const groups = rows.map(x => ({ id: x.id, ...(x.data || {}) })).filter(g => !g.archived && (!g.endDate || g.endDate >= today));
    return { slots: sg.LESSON_SLOTS, rooms: settings.rooms, groups: groups.map(g => ({ id: g.id, name: g.name, roomId: g.roomId || '', timeStart: g.timeStart || '', duration: g.duration || 90, weekdays: g.weekdays || [], telegramLink: g.telegramLink || '' })),
        conflicts: groups.map(g => { const c = sg.findRoomConflict(g, groups, today); return c ? { a: g.name, b: c.name, roomId: g.roomId } : null; }).filter(Boolean) };
}));
module.exports = r;
