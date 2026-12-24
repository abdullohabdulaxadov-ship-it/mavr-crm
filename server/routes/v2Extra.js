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
r.get('/salary', authRequired, h('GET salary', async req => { const d = await salary.preview(pool, req.user, /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : curMonth()); if (req.query.me === '1' && d && Array.isArray(d.rows)) return { ...d, rows: d.rows.filter(x => x.id === d.me) }; return d; }));
const payouts = require('../services/salaryPayouts');
r.get('/salary/history', authRequired, h('GET salary history', req => payouts.history(pool, req.user, req.query.employeeId)));
r.get('/salary/payouts', authRequired, h('GET salary payouts', req => payouts.list(pool, req.user, req.query.month)));
r.put('/salary/payout', ...w, h('PUT salary payout', req => payouts.markPaid(pool, req.user, req.body)));
r.delete('/salary/payout', ...w, h('DELETE salary payout', req => payouts.unmark(pool, req.user, req.body)));
r.put('/salary/teacher-rate', ...w, h('PUT rate', req => salary.setRate(pool, req.user, req.body?.employeeId, req.body?.rate)));
r.put('/salary/rop-rule', ...w, h('PUT rop', req => salary.setRopRule(pool, req.user, req.body?.employeeId, req.body?.rule)));
// D-A4 darslik: Mavr English 1-qism ro'yxati (server/data/textbook/en-part1.json)
r.get('/textbook/:part', authRequired, (req, res) => {
    if (!/^en-part\d$/.test(req.params.part)) return res.status(404).json({ error: 'Topilmadi' });
    res.sendFile(require('path').join(__dirname, '..', 'data', 'textbook', req.params.part + '.json'), err => { if (err && !res.headersSent) res.status(404).json({ error: 'Topilmadi' }); });
});
// Ustoz darsligi (kanvas U-Darslik / D3-Darslik): har ustoz faqat o'z fanining kitobi
const tb = require('../services/textbooks');
r.get('/darslik', authRequired, h('GET darslik', req => tb.mine(req.user)));
r.get('/darslik/:book/:n', authRequired, h('GET darslik dars', req => tb.lesson(req.user, req.params.book, req.params.n)));
r.get('/darslik/:book/:n/homework', authRequired, h('GET darslik vazifa', req => tb.homework(req.user, req.params.book, req.params.n, req.query.group)));
// D-F0: kirim usullari — oy to'lovlari (study_ledger payment) usul bo'yicha
r.get('/finance/methods', authRequired, h('GET fin methods', async req => {
    const inc = await require('../services/revenue').month(pool, req.query.month);
    return { month: inc.month, ...inc.methods, total: inc.total };
}));
// D-F0/F6: oy yakuni — tushum (yagona manba), xarajat, maosh, sof foyda
r.get('/finance/summary', authRequired, h('GET fin summary', async req => {
    if (!['admin', 'boshqaruvchi'].includes(require('../../js/roleMenu').roleKeyOf(req.user))) throw Object.assign(new Error("Moliyaga ruxsat yo'q"), { status: 403 });
    return require('../services/revenue').summary(pool, req.user, String(req.query.month || ''));
}));
// D-B1 bosh sahifa: bugungi lidlar (Toshkent sanasi bo'yicha), 24 soat+ qo'ng'iroqsiz yangi lidlar,
// bugungi tushum (yagona manba — services/revenue.js) va oy bo'yicha sotuv (to'lovlar → lid menejeri).
// Avval bular brauzerda butun lidlar ro'yxatidan hisoblanardi: lidlar obyekt (til → massiv) bo'lgani
// uchun ro'yxat bo'sh qolib, «Bugungi lidlar 0», «Bugun tushum 0» chiqardi.
r.get('/home-summary', authRequired, h('GET home summary', async req => {
    const RM = require('../../js/roleMenu');
    const leadBoard = require('../services/leadBoard');
    const today = sg.todayTashkent();
    const { start, end } = sg.monthBounds(today.slice(0, 7));
    const scope = await leadBoard.scopeFor(pool, req.user);
    const sp = [];
    if (!scope.all && !scope.none) sp.push(scope.managerIds);
    // Biriktirilmagan so'rovnoma lidlari — faqat o'z jamoasi ROP'iga ($2)
    if (!scope.all && !scope.none && scope.includeUnassigned) sp.push(String(scope.surveyTeam || '-'));
    const scopeOn = col => { const t = col.includes('.') ? col.split('.')[0] + '.' : ''; return scope.all ? 'TRUE' : scope.none ? 'FALSE'
        : scope.includeUnassigned ? `(${col} = ANY($1) OR (COALESCE(${col},'') = '' AND (COALESCE(${t}source,'') <> 'So''rovnoma' OR COALESCE(${t}extra_data->>'surveyTeam','') = $2)))` : `${col} = ANY($1)`; };
    const scopeSql = scopeOn('manager_id');
    sp.push(today);
    const d = `$${sp.length}`;
    const key = RM.roleKeyOf(req.user);
    const finance = ['admin', 'boshqaruvchi', 'qabulxona'].includes(key);
    // Sotuv (yopilgan) — YAGONA manba: oy ichidagi to'lovlar (study_ledger, kind='payment', bekor qilinmagan),
    // o'quvchi → lid (students.extra_data.leadRef.id) → lid menejeri. Lid kartasidagi paymentClosedSurvey
    // summasi to'ldirilmaydi (to'lov kassada olinadi) — shuning uchun avval «0 soʻm» chiqardi.
    // Ko'rinish lid huquqi bo'yicha (leadBoard.scopeFor): admin — hammasi, ROP — o'z jamoasi, menejer — o'zi.
    const sp2 = [...sp.slice(0, sp.length - 1), start, end];
    const a = sp2.length - 1, b = sp2.length;
    const [leads, sales] = await Promise.all([
        pool.query(`SELECT COUNT(*) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Tashkent')::date = ${d}::date)::int AS today,
                COUNT(DISTINCT NULLIF(manager_id, '')) FILTER (WHERE (created_at AT TIME ZONE 'Asia/Tashkent')::date = ${d}::date)::int AS managers,
                COUNT(*) FILTER (WHERE stage = 'yangi' AND created_at < now() - interval '24 hours')::int AS stale
              FROM leads WHERE deleted_at IS NULL AND ${scopeSql}`, sp),
        pool.query(`SELECT ld.manager_id AS id, COALESCE(he.name, sm.name) AS name, COUNT(*)::int AS n, COALESCE(SUM(l.amount), 0)::float8 AS sum,
                COUNT(*) FILTER (WHERE ld.lead_type = 'target' OR ld.source ILIKE '%target%')::int AS tn,
                COALESCE(SUM(l.amount) FILTER (WHERE ld.lead_type = 'target' OR ld.source ILIKE '%target%'), 0)::float8 AS tsum
               FROM study_ledger l JOIN students s ON s.id = l.student_id
                JOIN leads ld ON ld.id = s.extra_data->'leadRef'->>'id'
                LEFT JOIN hr_employees he ON he.id = ld.manager_id LEFT JOIN sales_managers sm ON sm.id = ld.manager_id
               WHERE l.kind = 'payment' AND l.voided_at IS NULL AND l.date BETWEEN $${a}::date AND $${b}::date AND ${scopeOn('ld.manager_id')}
               GROUP BY 1, 2 ORDER BY n DESC, sum DESC, 2`, sp2),
    ]);
    // Menejerlar kesimi — faqat rahbariyat va ROP (o'z jamoasi); menejer — faqat o'zi, targetolog — faqat target jami
    const showMgrs = finance || key === 'rop';
    const named = showMgrs ? sales.rows.filter(x => x.name) : [];
    const sum = k => sales.rows.filter(x => x.id).reduce((acc, x) => acc + Number(x[k] || 0), 0); // menejersiz to'lovlar sotuvga kirmaydi (maosh oboroti kabi)
    const mid = key === 'sotuv' || req.user.role === 'sales_manager' ? (scope.managerIds || [])[0] : null;
    const mine = mid ? sales.rows.find(x => x.id === mid) : null;
    const [income, debt] = finance ? await Promise.all([
        require('../services/revenue').month(pool, today.slice(0, 7)),
        pool.query(`SELECT COUNT(*)::int AS n FROM (SELECT SUM(CASE WHEN kind = 'charge' THEN amount WHEN kind = 'payment' THEN -amount ELSE 0 END) AS b
                      FROM study_ledger WHERE voided_at IS NULL GROUP BY student_id) x WHERE b > 0`),
    ]) : [null, null];
    const todayItems = income ? income.items.filter(x => x.date === today) : [];
    // Bugungi davomat to'ldirish — D-B1 «Bugun belgilanmagan davomat [N] guruh» va J-AdminHome2 «Davomat to'ldirish [%]»
    // (bir manba: bugun dars kuni bo'lgan faol guruhlar × faol a'zolar × study_attendance belgilari; ustoz — o'z guruhlari)
    const tg = [...(await sg.groupsForUser(pool, req.user).catch(() => new Map())).values()].filter(g => g.status === 'active' && !g.archived && (g.weekdays || []).includes(sg.dateWeekday(today)) && (!g.startDate || g.startDate <= today));
    const tIds = tg.map(g => g.id);
    const attR = tIds.length ? (await pool.query(`SELECT m.group_id, COUNT(*)::int AS members, COUNT(a.student_id)::int AS marked
            FROM study_group_members m LEFT JOIN study_attendance a ON a.group_id = m.group_id AND a.student_id = m.student_id AND a.date = $2::date
           WHERE m.group_id = ANY($1) AND m.status = 'active' GROUP BY 1`, [tIds, today])).rows : [];
    const attendance = { groups: tIds.length, members: attR.reduce((x, r) => x + r.members, 0), marked: attR.reduce((x, r) => x + r.marked, 0),
        unmarkedGroups: tg.filter(g => { const r = attR.find(x => x.group_id === g.id); return r && r.marked < r.members; }).length };
    // D-B1 «Bugun darslar» — o'sha guruhlar (vaqt · nom · a'zolar · ustoz); avval brauzerdagi eski jadvaldan olinib «Bugun dars yoʻq» chiqardi
    const tNames = tg.length ? new Map((await pool.query(`SELECT id, name FROM hr_employees WHERE id = ANY($1)`, [tg.map(g => g.teacherId).filter(Boolean)])).rows.map(x => [x.id, x.name])) : new Map();
    attendance.lessons = tg.map(g => ({ id: g.id, time: String(g.timeStart || '').slice(0, 5), name: g.name || '', members: attR.find(x => x.group_id === g.id)?.members || 0,
        teacher: String(tNames.get(g.teacherId) || '').split(/\s+/)[0] })).sort((x, y) => x.time.localeCompare(y.time));
    attendance.pct = attendance.members ? Math.round(attendance.marked / attendance.members * 100) : null;
    return { today, leads: leads.rows[0], attendance,
        income: income ? { total: todayItems.reduce((acc, x) => acc + x.amount, 0), count: todayItems.length, month: income.total } : null,
        debtors: debt ? debt.rows[0].n : null,
        // D-B1 «Sotuv · oy» / J-AdminHome «Sotuv · yopilgan» — bir xil ro'yxat (to'lovlar soni va summasi)
        topManagers: named.slice(0, 3).map(x => ({ name: x.name, n: x.n, sum: x.sum })),
        sales: { count: showMgrs ? sum('n') : null, sum: showMgrs ? sum('sum') : null, managers: named.map(x => ({ id: x.id, name: x.name, n: x.n, sum: x.sum })),
            mine: mid ? { n: mine?.n || 0, sum: mine?.sum || 0 } : null,
            target: ['admin', 'targetolog', 'target'].includes(key) || req.user.role === 'targetolog' ? { n: sum('tn'), sum: sum('tsum') } : null } };
}));
// D-F1/F4/F6: oy to'lovlari jurnali, qarzdorlik va qaytarish so'rovlari
r.get('/finance/streams', authRequired, h('GET fin streams', req => require('../services/financeStreams').streams(pool, req.user, String(req.query.month || ''))));
r.get('/finance/ledger', authRequired, h('GET fin ledger', req => require('../services/financeLedger').ledger(pool, req.user, String(req.query.month || ''))));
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
// D-H2: kunlik davomat — kechikish xodimning o'z ish grafigi (attendanceCalc) + salaryRules.LATE.graceMinutes (+5 daq).
// Barcha vaqtlar Asia/Tashkent (davomat.localNow).
r.get('/hr/attendance-day', authRequired, h('GET att day', async req => {
    const key = require('../../js/roleMenu').roleKeyOf(req.user);
    if (!['admin', 'hr', 'boshqaruvchi'].includes(key)) throw Object.assign(new Error("Davomatga ruxsat yo'q"), { status: 403 });
    const aq = require('../services/attendanceQuery');
    const LATE = require('../../js/salaryRules').LATE;
    const now = require('../services/davomat').localNow();
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? req.query.date : now.date;
    const { settings, staff, dataSince } = await aq.loadContext();
    const grouped = aq.groupMarks(await aq.loadMarks(date, date, staff.map(s => s.trackId)));
    const rows = staff.map(s => {
        const sm = aq.daySummary({ ...s, schedule: { ...s.schedule, graceMinutes: LATE.graceMinutes } }, grouped, date, now, settings.dedupeSeconds, dataSince);
        return { id: s.id, name: s.name, role: s.role, start: sm.schedule.start, end: sm.schedule.end, firstIn: sm.firstIn, lastOut: sm.lastOut,
            lateMinutes: sm.lateMinutes, isDayOff: sm.isDayOff, onLeave: sm.onLeave, result: sm.result, liveStatus: sm.liveStatus };
    });
    return { date, today: now.date, graceMinutes: LATE.graceMinutes, rows };
}));
// D-A1: sinov darslari — guruh va vaqt sinov yozuvidan (study_trial_slots), qolgani lid yozuvidan
r.get('/trials', authRequired, h('GET trials', async req => {
    // Ustoz faqat o'z guruhlaridagi (asosiy yoki ikkinchi ustoz) sinov darslarini ko'radi
    // Filtr SQL ichida (LIMIT dan oldin) — boshqa ustozlarning yozuvlari limitni «yeb» qo'ymasin. Sahifalash: ?page=&pageSize= (≤1000)
    const tIds = req.user?.role === 'teacher' ? await sg.hrIdsForUser(pool, req.user.id) : null;
    const limit = Math.min(1000, Math.max(1, Number.parseInt(req.query.pageSize, 10) || 500));
    const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1); const offset = (page - 1) * limit;
    const { rows } = await pool.query(`SELECT l.id, l.name, l.phone, l.status, l.stage, l.language, l.extra_data->'trialLesson' AS tl, to_char(l.updated_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD') AS upd,
            t.group_id, to_char(t.trial_date, 'YYYY-MM-DD') AS trial_date, t.time_start, t.status AS slot_status, t.attendance,
            g.data->>'name' AS group_name, g.data->>'timeStart' AS group_time, e.name AS teacher,
            g.data->>'teacherId' AS tid, g.data->>'secondTeacherId' AS tid2
          FROM leads l
          LEFT JOIN study_trial_slots t ON t.lead_id = l.id
          LEFT JOIN study_groups g ON g.id = COALESCE(t.group_id, l.extra_data->'trialLesson'->>'groupId')
          LEFT JOIN hr_employees e ON e.id = g.data->>'teacherId'
         WHERE l.deleted_at IS NULL AND (t.lead_id IS NOT NULL OR l.status = 'sinov-darsida' OR l.extra_data ? 'trialLesson')
           AND ($1::text[] IS NULL OR g.data->>'teacherId' = ANY($1) OR g.data->>'secondTeacherId' = ANY($1) OR l.extra_data->'trialLesson'->>'teacherId' = ANY($1))
         ORDER BY t.trial_date DESC NULLS LAST, l.updated_at DESC LIMIT $2 OFFSET $3`, [tIds, limit + 1, offset]);
    const more = rows.length > limit; if (more) rows.pop();
    return { page, pageSize: limit, hasMore: more, items: rows.map(x => {
        const tl = x.tl || {};
        const att = String(x.attendance || tl.attendance?.status || tl.attendance || '');
        return { id: x.id, name: x.name || '—', phone: x.phone || '', language: x.language || '', group: x.group_name || tl.groupName || '', teacher: x.teacher || '',
            date: x.trial_date || tl.date || '', updated: x.upd || '', time: x.time_start || tl.time || x.group_time || '',
            state: /absent|kelmadi/.test(att) ? 'kelmadi' : (/present|keldi/.test(att) || /qaror/.test(String(x.status || x.stage))) ? 'keldi' : 'reja' };
    }) };
}));
// D-T2: davomat umumiy ko'rinishi — guruhlar × oy haftalari (Du–Ya), foiz = (keldi + kechikdi) / belgilangan.
// Ustoz — faqat o'z guruhlari (groupsForUser). Belgilanmagan darslar — bugungi dars kuni, belgisi yo'q faol a'zolar.
r.get('/attendance-overview', authRequired, h('GET att overview', async req => {
    const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : curMonth();
    const groups = [...(await sg.groupsForUser(pool, req.user)).values()].filter(g => g.status === 'active' && !g.archived);
    const ids = groups.map(g => g.id); const { start, end } = sg.monthBounds(month); const today = sg.todayTashkent();
    const [att, mem] = await Promise.all([
        ids.length ? pool.query(`SELECT group_id, student_id, to_char(date, 'YYYY-MM-DD') AS d, status FROM study_attendance WHERE group_id = ANY($1) AND date BETWEEN $2 AND $3`, [ids, start, end]) : { rows: [] },
        ids.length ? pool.query(`SELECT m.group_id, m.student_id, s.name FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.group_id = ANY($1) AND m.status = 'active'`, [ids]) : { rows: [] },
    ]);
    // Oy haftalari: 1-hafta — oyning 1-kuni tushgan Du–Ya haftasi
    const wd0 = (sg.dateWeekday(start) + 6) % 7; // 0 = Du
    const weekOf = d => Math.floor((Number(d.slice(8, 10)) - 1 + wd0) / 7);
    const nWeeks = weekOf(end) + 1;
    const ok = st => st === 'present' || st === 'late';
    const rows = groups.map(g => {
        const marks = att.rows.filter(x => x.group_id === g.id);
        const weeks = Array.from({ length: nWeeks }, (_, i) => { const w = marks.filter(x => weekOf(x.d) === i); return w.length ? Math.round(w.filter(x => ok(x.status)).length / w.length * 100) : null; });
        return { id: g.id, name: g.name, teacherId: g.teacherId || '', weeks, avg: marks.length ? Math.round(marks.filter(x => ok(x.status)).length / marks.length * 100) : null, marked: marks.length };
    }).sort((a, b) => String(a.name).localeCompare(String(b.name), 'uz', { numeric: true }));
    // O'quvchi bo'yicha (xavf: < 80%)
    const byStu = new Map();
    att.rows.forEach(x => { const k = x.student_id; const o = byStu.get(k) || { n: 0, ok: 0, unexcused: 0 }; o.n++; if (ok(x.status)) o.ok++; if (x.status === 'absent') o.unexcused++; byStu.set(k, o); });
    const names = new Map(mem.rows.map(x => [x.student_id, x.name]));
    const students = [...byStu].map(([id, o]) => ({ id, name: names.get(id) || '', pct: Math.round(o.ok / o.n * 100), unexcused: o.unexcused })).filter(x => x.name);
    // Bugun: dars kuni bo'lgan guruhlarning belgilanmagan faol a'zolari
    const todayWd = sg.dateWeekday(today);
    const unmarked = month === today.slice(0, 7) ? groups.filter(g => (g.weekdays || []).includes(todayWd)).reduce((a, g) => {
        const marked = new Set(att.rows.filter(x => x.group_id === g.id && x.d === today).map(x => x.student_id));
        return a + mem.rows.filter(m => m.group_id === g.id && !marked.has(m.student_id)).length; }, 0) : null;
    const all = att.rows.length;
    return { month, weeks: nWeeks, rows, students, avg: all ? Math.round(att.rows.filter(x => ok(x.status)).length / all * 100) : null,
        unmarked, risk: students.filter(x => x.pct < 80).length, unexcused: att.rows.filter(x => x.status === 'absent').length };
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
// D-H7/D-H7b: ROP jamoasi (faqat sotuv menejeri) va yangi jamoa avatari — admin/boshqaruvchi; HR faqat oddiy xodimga
r.get('/hr/rop-teams', authRequired, h('GET rop teams', req => require('../services/staffTeam').view(pool, req.user, String(req.query.employeeId || ''))));
r.put('/hr/staff/:id/team', ...w, h('PUT staff team', req => require('../services/staffTeam').setMember(pool, req.user, req.params.id, req.body?.ropId)));
r.put('/hr/staff/:id/name', ...w, h('PUT staff name', req => require('../services/staffTeam').setName(pool, req.user, req.params.id, req.body)));
r.put('/hr/staff/:id/avatar', ...w, h('PUT staff avatar', req => require('../services/staffTeam').setAvatar(pool, req.user, req.params.id, req.body?.avatar)));
r.put('/hr/staff/:id/gender', ...w, h('PUT staff gender', req => hr.setGender(pool, req.user, req.params.id, req.body?.gender)));
r.post('/hr/staff/:id/reveal', ...w, h('POST reveal', async req => hr.reveal(pool, req.user, req.params.id, String(req.body?.field || ''), await actor(req))));
r.delete('/hr/staff/:id/sessions/:sid', ...w, h('DEL staff session', req => hr.endSession(pool, req.user, req.params.id, req.params.sid)));

// 8-bosqich: Kommunal, boshqaruvchi/tozalovchi kabinetlari, onlayn ofis
const kom = require('../services/kommunalV2');
const officeSvc = require('../services/officeV2');
const davomat = require('../services/davomat');
const botData = require('../services/botData');
const toMin = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
// Hozir dars bo'layotgan guruhlar (xona raqami bo'yicha) — tozalovchi va onlayn ofis uchun
async function lessonsNow() {
    const now = davomat.localNow();
    const wd = ((new Date(now.date + 'T00:00:00Z').getUTCDay() + 6) % 7) + 1;
    const { rows } = await pool.query(`SELECT g.id, g.data, (SELECT COUNT(*) FROM study_group_members m WHERE m.group_id = g.id AND m.status = 'active')::int AS n
        FROM study_groups g WHERE g.deleted_at IS NULL`).catch(() => pool.query('SELECT id, data, 0 AS n FROM study_groups WHERE deleted_at IS NULL'));
    return rows.map(x => ({ id: x.id, n: x.n, ...(x.data || {}) }))
        .filter(g => !g.archived && g.roomId && g.timeStart && (g.weekdays || []).includes(wd) && toMin(g.timeStart) <= now.minutes && now.minutes < toMin(g.timeStart) + (g.duration || 90))
        .map(g => ({ room: String(g.roomId).replace(/^room-/, ''), name: g.name || '', students: g.n || 0, until: g.timeStart }));
}
const exp = require('../services/expensesV2');
r.get('/expenses', authRequired, h('GET expenses', req => exp.list(pool, req.user, String(req.query.month || davomat.localNow().date.slice(0, 7)))));
r.post('/expenses', ...w, h('POST expenses', async req => exp.add(pool, req.user, req.body, await actor(req))));
r.delete('/expenses/:id', ...w, h('DELETE expenses', req => exp.remove(pool, req.user, req.params.id)));
r.get('/kommunal', authRequired, h('GET kommunal', req => kom.overview(pool, req.user, String(req.query.month || ''), davomat.localNow())));
r.put('/kommunal/reading', ...w, h('PUT kommunal reading', async req => { const res = await kom.saveReading(pool, req.user, req.body, await actor(req)); kom.dropLockCache(); return res; }));
r.put('/kommunal/settings', ...w, h('PUT kommunal settings', req => kom.saveFixed(pool, req.user, req.body)));
r.get('/kommunal/lock', authRequired, h('GET kommunal lock', async req => {
    if (!kom.isManager(req.user)) return { locked: false };
    const s = await kom.getSettings(pool, davomat.localNow().date.slice(0, 7));
    return kom.lockState(davomat.localNow(), await kom.readingsAll(pool), s.since);
}));
r.get('/cleaning', authRequired, h('GET cleaning', async () => {
    const lessons = await lessonsNow();
    return { ...(await kom.cleaning(pool, davomat.localNow().date, lessons.map(l => l.room))), lessons };
}));
r.put('/cleaning/:room', ...w, h('PUT cleaning', async req => kom.markClean(pool, req.user, davomat.localNow().date, req.params.room, req.body?.done !== false, await actor(req))));
r.get('/office', authRequired, h('GET office', async req => ({ ...(await officeSvc.office(pool, req.user, { davomat, botData })), lessons: await lessonsNow() })));
// «Mening kunim»: keldim/ketish (Face ID), oy jarimasi, maosh (o'zi)
r.get('/my-day', authRequired, h('GET my-day', async req => {
    const aq = require('../services/attendanceQuery');
    const now = davomat.localNow();
    const { rows: [e] } = await pool.query(`SELECT id FROM hr_employees WHERE login <> '' AND LOWER(login) = LOWER($1) LIMIT 1`, [String(req.user.email || '')]);
    const day = e ? await aq.employeeDay(e.id, now.date).catch(() => null) : null;
    const pen = await hr.myPenalties(pool, req.user, now.date.slice(0, 7)).catch(() => null);
    const sal = await salary.preview(pool, { ...req.user, role: 'employee', realRole: 'employee', _seesTopPay: salary.seesTopPay(req.user) }, now.date.slice(0, 7)).catch(() => null);
    const mine = e ? sal?.rows?.find(x => x.id === e.id) : null;
    return { in: day?.summary?.firstIn || '', out: day?.summary?.lastOut || '', penalty: pen?.employee ? pen.total : null, salary: mine?.net ?? mine?.gross ?? null, payDate: sal?.payDate || '' };
}));
// D-K6: Face ID qulfi (desktop). Kompyuterda Face ID yo'q — faqat holat va telefonga eslatma.
// Rahbariyat (admin/boshqaruvchi) va xodim yozuvi yo'q akkauntlar uchun qulf yo'q.
const FACE_LOCK_FREE = ['admin', 'boshqaruvchi'];
r.get('/face-lock', authRequired, h('GET face lock', async req => {
    // Qulf va so'rovlar faqat FACE_LOCK_ENABLED=1 bo'lsa (realflow.status o'zi tekshiradi). Rahbariyat — qulfsiz.
    if (process.env.FACE_LOCK_ENABLED !== '1') return { mode: 'none', disabled: true };
    if (FACE_LOCK_FREE.includes(require('../../js/roleMenu').roleKeyOf(req.user))) return { mode: 'none', exempt: true };
    if (require('../services/faceTempExempt').isTempExemptName(req.user?.name)) return { mode: 'none', exempt: true, temp: true };
    const st = await require('../services/faceAttendance/realflow').status(pool, req.user);
    if (!st.linked) return { mode: 'none' };
    const mode = st.ask === 'start' ? 'in' : /^early/.test(st.ask || '') ? 'early' : /^after/.test(st.ask || '') ? 'out' : 'none';
    const url = `${req.protocol}://${req.get('host')}/jamoa#/myday`;
    return { mode, again: /_again$/.test(st.ask || ''), start: st.schedule?.start || '', end: st.schedule?.end || '', now: st.now, in: st.in, out: st.out,
        url, qr: mode === 'none' ? null : require('../services/botLinkRequests').qrPath(url) };
}));
const remindAt = new Map();
r.post('/face-lock/remind', ...w, h('POST face remind', async req => {
    const last = remindAt.get(req.user.id) || 0;
    if (Date.now() - last < 5 * 60e3) return { ok: true, sent: 0, throttled: true };
    remindAt.set(req.user.id, Date.now());
    const { rows: [e] } = await pool.query(`SELECT id FROM hr_employees WHERE login <> '' AND LOWER(login) = LOWER($1) LIMIT 1`, [String(req.user.email || '')]);
    if (!e) return { ok: true, sent: 0 };
    try {
        const to = await require('../services/botIdentity').recipientByEmployeeId(e.id);
        if (!to?.chat_id) return { ok: true, sent: 0 };
        const kind = req.body?.kind === 'out' ? '«Ketdim»' : '«Keldim»';
        await require('../services/telegramApi').sendMessage(to.chat_id, `📱 Mavr Jamoa'ni oching va Face ID — ${kind} belgisini qo'ying. Kompyuterdagi CRM shundan keyin o'zi ochiladi.`);
        return { ok: true, sent: 1 };
    } catch { return { ok: true, sent: 0 }; }
}));
// Qabulxona kunlik kassasi (J-RecCash)
const cashDay = require('../services/cashDay');
r.get('/cash/day', authRequired, h('GET cash day', req => cashDay.day(pool, req.user, req.query.date)));
r.get('/cash/shifts', authRequired, h('GET cash shifts', req => cashDay.shiftStatus(pool, req.user, String(req.query.month || ''))));
const cashActor = (req, res, next) => req.headers['x-cash-actor-id'] === req.user?.id ? next()
    : res.status(409).json({ error: 'Kassa akkaunti almashgan yoki aniqlanmagan. Sahifani yangilang.', code: 'CASH_ACTOR_CHANGED' });
r.get('/cash/moves', authRequired, h('GET cash moves', req => cashDay.moves(pool, req.user, String(req.query.range || ''))));
r.post('/cash/moves', ...w, cashActor, h('POST cash move', async req => cashDay.addMove(pool, req.user, req.body, await actor(req), req.headers['idempotency-key'])));
r.post('/cash/close', ...w, h('POST cash close', async req => cashDay.closeShift(pool, req.user, req.body?.date, await actor(req))));
// Qabulxona «Tashrif» (J-RecWalkin)
const walkin = require('../services/walkin');
r.get('/walkin/lookup', authRequired, h('GET walkin', req => walkin.lookup(pool, req.user, req.query.phone)));
r.post('/walkin/notify', ...w, h('POST walkin notify', async req => walkin.notify(pool, req.user, req.body?.leadId, await actor(req))));
module.exports = r;
