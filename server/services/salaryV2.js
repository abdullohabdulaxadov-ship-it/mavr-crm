'use strict';
// 5-bosqich: oylik maosh hisobi (oy oxirida hisob, keyingi oyning 1-sanasida to'lov).
// Qoidalar js/salaryRules.js da; bu yerda faqat bazadagi haqiqiy ma'lumot yig'iladi. Ma'lumot bo'lmasa — null («—»).
const R = require('../../js/salaryRules');
const ROLE_MENU = require('../../js/roleMenu');
const sg = require('./studyGroups');
const leadBoard = require('./leadBoard');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const norm = s => String(s || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').split(/\s+/)[0] || '';

function kindOf(role) {
    const r = String(role || '').toLowerCase();
    // 'admin' — tizimdagi rahbar (direktor) roli: 30 000 000; boshqaruvchi alohida 20 000 000
    if (['rahbar', 'direktor', 'boshliq', 'admin'].includes(r)) return 'rahbar';
    if (r === 'boshqaruvchi') return 'boshqaruvchi';
    if (r === 'administrator' || r === 'qabulxona') return 'qabulxona';
    if (r === 'yordamchi') return 'yordamchi';
    if (r === 'tozalovchi') return 'tozalovchi';
    if (r === 'rop') return 'rop';
    if (/^sotuv[-_]menejeri$/.test(r)) return 'sotuv';
    if (r.includes('oqituvchi') || r === 'teacher' || r === 'head-of-teachers') return 'ustoz';
    return '';
}

async function json(pool, key, fallback) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0] ? rows[0].data : fallback;
}

const monthIndex = (start, month) => { const [y1, m1] = start.slice(0, 7).split('-').map(Number); const [y2, m2] = month.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1) + 1; };

async function compute(pool, month) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw httpError(400, "Oy noto'g'ri");
    const { start, end } = sg.monthBounds(month);
    const lateOn = Boolean((await require('./botSettings').getBotSettings().catch(() => ({}))).penalties?.lateEnabled);
    const [emps, groupsR, membersR, attR, ledR, faceR, stuR, penR, rates, ropRules, teams] = await Promise.all([
        pool.query(`SELECT id, name, role, status FROM hr_employees WHERE COALESCE(status,'active') <> 'fired'`),
        pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL`),
        pool.query(`SELECT id, group_id, student_id, status, start_date::text AS start_date, end_date::text AS end_date, data FROM study_group_members`),
        pool.query(`SELECT group_id, student_id, date::text AS date, status FROM study_attendance WHERE date BETWEEN $1::date AND $2::date`, [start, end]),
        pool.query(`SELECT student_id, member_id, kind, amount, period_index, date::text AS date FROM study_ledger WHERE voided_at IS NULL AND date <= $1::date`, [end]),
        pool.query(`SELECT student_id, date::text AS date FROM twosix_faceid WHERE revoked_at IS NULL AND date BETWEEN $1::date AND $2::date`, [start, end]),
        pool.query(`SELECT s.id, s.extra_data, l.manager_id FROM students s LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id'`),
        pool.query(`SELECT employee_id, SUM(amount)::bigint AS sum FROM staff_penalties WHERE status = 'active'${lateOn ? '' : " AND kind <> 'late'"} AND date BETWEEN $1::date AND $2::date GROUP BY employee_id`, [start, end]).catch(() => ({ rows: [] })),
        json(pool, 'teacherRates', {}), json(pool, 'ropSalaryRules', {}), leadBoard.getTeams(pool),
    ]);
    const groups = new Map(groupsR.rows.map(r => [r.id, { id: r.id, ...(r.data || {}) }]));
    const students = new Map(stuR.rows.map(r => [r.id, r]));
    const pen = new Map(penR.rows.map(r => [r.employee_id, Number(r.sum)]));
    const inMonth = d => d >= start && d <= end;
    const members = membersR.rows.filter(m => m.start_date && m.start_date <= end && (!m.end_date || m.end_date >= start));
    const presentBy = new Map();
    attR.rows.forEach(a => { if (a.status === 'present') { const k = a.group_id + '|' + a.student_id; presentBy.set(k, (presentBy.get(k) || 0) + 1); } });
    const ledBy = new Map();
    ledR.rows.forEach(e => { (ledBy.get(e.student_id) || ledBy.set(e.student_id, []).get(e.student_id)).push(e); });
    const faceBy = new Map();
    faceR.rows.forEach(f => faceBy.set(f.student_id, (faceBy.get(f.student_id) || new Set()).add(f.date)));
    const lessonsFor = (m, g) => sg.lessonDates(g, month).filter(d => d >= m.start_date && (!m.end_date || d <= m.end_date));

    // Sotuv ko'rsatkichlari (menejer → aylanma, yangi o'quvchilar, ushlab qolish)
    const sales = {};
    const S = id => (sales[id] ||= { id, turnover: 0, newStudents: [], lateRemainders: 0, retention: [], sales: 0 });
    for (const [sid, st] of students) {
        const mgr = st.manager_id; if (!mgr) continue;
        const led = ledBy.get(sid) || [];
        const pays = led.filter(e => e.kind === 'payment');
        const monthPaid = pays.filter(e => inMonth(e.date)).reduce((a, e) => a + Number(e.amount), 0);
        if (monthPaid) S(mgr).turnover += monthPaid;
        for (const m of members.filter(x => x.student_id === sid)) {
            const first = led.find(e => e.kind === 'charge' && e.member_id === m.id && Number(e.period_index) === 0);
            const firstAmt = first ? Number(first.amount) : 0;
            const paidUntil = d => pays.filter(e => e.date <= d).reduce((a, e) => a + Number(e.amount), 0);
            const startMonth = m.start_date.slice(0, 7);
            if (startMonth === month) {
                S(mgr).sales++;
                // Birinchi oyda umuman to'lamagan (0 so'm) o'quvchi menejer bonusiga (40k/80k) kirmaydi
                const paidFirst = paidUntil(end);
                if (paidFirst > 0) S(mgr).newStudents.push({ studentId: sid, firstMonthPaidInFull: firstAmt > 0 && paidFirst >= firstAmt });
            } else if (startMonth < month && firstAmt) {
                const prevEnd = sg.shiftDate(start, -1);
                if (paidUntil(prevEnd) < firstAmt && paidUntil(end) >= firstAmt && paidUntil(prevEnd) > 0) S(mgr).lateRemainders++;
            }
            const program = st.extra_data?.program === '2+6' || m.data?.program === '2+6';
            const idx = monthIndex(m.start_date, month);
            if (program && idx >= 2 && idx <= 8) {
                const g = groups.get(m.group_id); if (!g) continue;
                const lessons = lessonsFor(m, g);
                const face = faceBy.get(sid);
                S(mgr).retention.push({ studentId: sid, programMonth: idx, monthLessons: lessons.length, faceLessons: face ? lessons.filter(d => face.has(d)).length : 0 });
            }
        }
    }
    const top = R.topSeller(Object.values(sales));

    const rows = [];
    for (const e of emps.rows) {
        const kind = kindOf(e.role);
        const row = { id: e.id, name: e.name, role: e.role, kind, gross: null, breakdown: null };
        if (R.FIXED[kind] != null) { row.gross = R.FIXED[kind]; row.breakdown = { fix: R.FIXED[kind] }; }
        else if (kind === 'ustoz') {
            const rate = Number(rates[e.id]) || R.TEACHER_RATES[norm(e.name)] || null;
            const list = [];
            for (const m of members) {
                const g = groups.get(m.group_id);
                if (!g || (g.teacherId !== e.id && !(g.payrollTeacherIds || []).includes(e.id))) continue;
                const lessons = lessonsFor(m, g);
                list.push({ studentId: m.student_id, group: g.name, monthLessons: lessons.length, attended: presentBy.get(m.group_id + '|' + m.student_id) || 0 });
            }
            if (rate) { const t = R.teacherPay(rate, list); row.gross = t.total; row.breakdown = { rate, students: list.length, rows: t.rows }; }
            else row.breakdown = { rate: null, students: list.length };
        } else if (kind === 'sotuv') {
            const s = sales[e.id] || S(e.id);
            const p = R.salesPay({ ...s, isTop: top === e.id });
            row.gross = p.total; row.breakdown = { ...p, turnover: s.turnover, sales: s.sales, newStudents: s.newStudents.length, lateRemainders: s.lateRemainders };
        } else if (kind === 'rop') {
            const rule = R.ropRuleFor(e, ropRules);
            if (rule) {
                const ids = new Set(teams[e.id] || []);
                const list = members.filter(m => m.status === 'active' && ids.has(students.get(m.student_id)?.manager_id)).map(m => ({
                    programMonth: monthIndex(m.start_date, month),
                    missed: attR.rows.filter(a => a.student_id === m.student_id && a.group_id === m.group_id && a.status !== 'present').length,
                }));
                const p = R.ropPay(rule, list); row.gross = p.total; row.breakdown = { ...p, rule };
            } else row.breakdown = { rule: null };
        }
        row.penalties = pen.get(e.id) || 0;
        row.net = row.gross == null ? null : row.gross - row.penalties;
        rows.push(row);
    }
    return { month, payDate: R.payDate(month), top, rows };
}

async function preview(pool, user, month) {
    const key = ROLE_MENU.roleKeyOf(user);
    const all = await compute(pool, month);
    if (key === 'admin' || key === 'hr') return all;
    // Boshqalar — faqat o'zi (sotuv: o'zi + jamoa reytingi umumiy summasiz)
    const { rows } = await pool.query(`SELECT id FROM hr_employees WHERE login <> '' AND LOWER(login) = LOWER($1)`, [String(user.email || '')]);
    const mine = new Set(rows.map(r => r.id));
    const linked = (await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id=$1', [String(user.id)])).rows[0]?.manager_id;
    if (linked) mine.add(linked);
    return { ...all, rows: all.rows.filter(r => mine.has(r.id)) };
}

async function setRate(pool, user, employeeId, rate) {
    if (ROLE_MENU.roleKeyOf(user) !== 'admin') throw httpError(403, 'Faqat admin');
    const r = Number(rate);
    if (!Number.isFinite(r) || r < 0 || r > 10000000) throw httpError(400, "Stavka noto'g'ri");
    const rates = await json(pool, 'teacherRates', {});
    rates[String(employeeId)] = r;
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('teacherRates', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(rates)]);
    return { ok: true };
}
async function setRopRule(pool, user, employeeId, rule) {
    if (ROLE_MENU.roleKeyOf(user) !== 'admin') throw httpError(403, 'Faqat admin');
    const clean = { fix: Math.max(0, Number(rule?.fix) || 0), perStudent: Math.max(0, Number(rule?.perStudent) || 0), fromMonth: Math.max(1, Number(rule?.fromMonth) || 1), maxMissed: Math.max(0, Number(rule?.maxMissed) || 0) };
    const rules = await json(pool, 'ropSalaryRules', {});
    rules[String(employeeId)] = clean;
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('ropSalaryRules', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(rules)]);
    return { ok: true, rule: clean };
}

module.exports = { compute, preview, setRate, setRopRule, kindOf };
