'use strict';
// 5-bosqich: oylik maosh hisobi (oy oxirida hisob, keyingi oyning 1-sanasida to'lov).
// Qoidalar js/salaryRules.js da; bu yerda faqat bazadagi haqiqiy ma'lumot yig'iladi. Ma'lumot bo'lmasa — null + aniq sabab (row.missing).
const R = require('../../js/salaryRules');
// Rahbar/boshqaruvchi fiks summasi faqat serverda (server/config/topPay.js); qolganlari salaryRules.FIXED dan
const FIXED = Object.freeze({ ...R.FIXED, ...require('../config/topPay') });
const ROLE_MENU = require('../../js/roleMenu');
const sg = require('./studyGroups');
const leadBoard = require('./leadBoard');

const httpError = (status, message) => Object.assign(new Error(message), { status });

// HR'dagi rol matni → maosh turi: yagona qoida js/salaryRules.js roleKind/salaryKindOf da (HR himoyasi bilan umumiy)
const kindOf = R.roleKind;
const KIND_L = { rahbar: 'Rahbar', boshqaruvchi: 'Boshqaruvchi', qabulxona: 'Qabulxona', yordamchi: 'Yordamchi ustoz', tozalovchi: 'Tozalovchi', ustoz: 'Oʻqituvchi', sotuv: 'Sotuv menejeri', rop: 'ROP' };
const fmt = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function json(pool, key, fallback) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0] ? rows[0].data : fallback;
}

const monthIndex = (start, month) => { const [y1, m1] = start.slice(0, 7).split('-').map(Number); const [y2, m2] = month.split('-').map(Number); return (y2 - y1) * 12 + (m2 - m1) + 1; };

// Hisob og'ir (butun oy, hamma xodim) — 60 soniya kesh; qoida o'zgarsa tozalanadi
const CACHE = new Map();
const TTL = 60 * 1000;
function invalidate() { CACHE.clear(); }
async function compute(pool, month, { fresh = false } = {}) {
    if (!/^\d{4}-\d{2}$/.test(month)) throw httpError(400, "Oy noto'g'ri");
    const c = CACHE.get(month);
    if (!fresh && c && Date.now() - c.at < TTL) return c.promise;
    const promise = computeRaw(pool, month);
    CACHE.set(month, { at: Date.now(), promise });
    promise.catch(() => CACHE.delete(month));
    return promise;
}

async function computeRaw(pool, month) {
    const { start, end } = sg.monthBounds(month);
    const today = sg.todayTashkent();
    // Kechikish jarimasi — penalties.js dagi yagona qoida (yoqilgan, boshlanish sanasidan keyin, admin/boshqaruvchi emas)
    const P = require('./penalties');
    const lateRule = await P.lateRule();
    const lateOn = P.lateActive(lateRule);
    const lateWhere = await P.lateSql(lateRule);
    const [emps, groupsR, membersR, attR, ledR, faceR, stuR, penR, rates, ropRules, teams] = await Promise.all([
        pool.query(`SELECT e.id, e.name, e.role, e.status, e.login, u.id AS user_id, COALESCE(NULLIF(u.avatar, ''), e.avatar, '') AS avatar FROM hr_employees e
            LEFT JOIN LATERAL (SELECT id, avatar FROM users WHERE e.login <> '' AND LOWER(email) = LOWER(e.login) LIMIT 1) u ON TRUE
            WHERE COALESCE(e.status,'active') NOT IN ('fired','inactive','archived','deleted')`),
        pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL`),
        pool.query(`SELECT id, group_id, student_id, status, start_date::text AS start_date, end_date::text AS end_date, data FROM study_group_members`),
        pool.query(`SELECT group_id, student_id, date::text AS date, status FROM study_attendance WHERE date BETWEEN $1::date AND $2::date`, [start, end]),
        pool.query(`SELECT student_id, member_id, kind, amount, period_index, date::text AS date FROM study_ledger WHERE voided_at IS NULL AND date <= $1::date`, [end]),
        pool.query(`SELECT student_id, date::text AS date FROM twosix_faceid WHERE revoked_at IS NULL AND date BETWEEN $1::date AND $2::date`, [start, end]).catch(() => ({ rows: [] })),
        pool.query(`SELECT s.id, s.name, s.extra_data, l.manager_id FROM students s LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' WHERE NOT ${require('./staffDemo').staffDemoSql('s')}`),
        pool.query(`SELECT employee_id, SUM(amount)::bigint AS sum FROM staff_penalties WHERE status = 'active'${lateWhere} AND date BETWEEN $1::date AND $2::date GROUP BY employee_id`, [start, end]).catch(() => ({ rows: [] })),
        json(pool, 'teacherRates', {}), json(pool, 'ropSalaryRules', {}), leadBoard.getTeams(pool),
    ]);
    const empRows = emps.rows.filter(e => !R.isExcluded(e.name));
    const groups = new Map(groupsR.rows.map(r => [r.id, { id: r.id, ...(r.data || {}) }]));
    const students = new Map(stuR.rows.map(r => [r.id, r]));
    const sName = id => students.get(id)?.name || id;
    const pen = new Map(penR.rows.map(r => [r.employee_id, Number(r.sum)]));
    const inMonth = d => d >= start && d <= end;
    const is26 = (m, st) => st?.extra_data?.program === '2+6' || m.data?.program === '2+6';
    // O'quvchi qachondan hisoblanadi: 2+6 — faollashish sanasi (students.extra_data.twoSixActivatedAt, yagona manba),
    // boshqalar — faollashgan (guruhga qo'shilgan) sana. 2+6 da sana yo'q bo'lsa — noAct (o'qituvchiga 0).
    const actOf = m => { const v = String(students.get(m.student_id)?.extra_data?.twoSixActivatedAt || ''); return /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''; };
    const noAct = m => is26(m, students.get(m.student_id)) && !actOf(m);
    const fromOf = m => { const s0 = String(m.start_date || '').slice(0, 10); const a = is26(m, students.get(m.student_id)) ? actOf(m) : ''; return a && a > s0 ? a : s0; };
    const members = membersR.rows.filter(m => m.start_date && String(m.start_date).slice(0, 10) <= end && (!m.end_date || m.end_date >= start));
    const presentBy = new Map();
    attR.rows.forEach(a => { if (a.status === 'present') { const k = a.group_id + '|' + a.student_id; (presentBy.get(k) || presentBy.set(k, new Set()).get(k)).add(a.date); } });
    const ledBy = new Map();
    ledR.rows.forEach(e => { (ledBy.get(e.student_id) || ledBy.set(e.student_id, []).get(e.student_id)).push(e); });
    const faceBy = new Map();
    faceR.rows.forEach(f => faceBy.set(f.student_id, (faceBy.get(f.student_id) || new Set()).add(f.date)));
    const lessonsFor = (m, g, from = fromOf(m)) => { return sg.lessonDates(g, month).filter(d => d >= from && (!m.end_date || d <= m.end_date)); };
    const attendedIn = (m, lessons) => { const set = presentBy.get(m.group_id + '|' + m.student_id); return set ? lessons.filter(d => set.has(d)).length : 0; };
    const paidTotal = sid => (ledBy.get(sid) || []).filter(e => e.kind === 'payment').reduce((a, e) => a + Number(e.amount), 0);
    const empById = new Map(empRows.map(e => [e.id, e]));

    // ── Sotuv ko'rsatkichlari (menejer → aylanma, yangi o'quvchilar, qoldiq, 2+6 ulushi)
    const sales = {};
    const S = id => (sales[id] ||= { id, turnover: 0, newStudents: [], lateRemainders: [], retention: [], sales: 0, missing: [] });
    let noManager = 0;
    for (const [sid, st] of students) {
        const mgr = st.manager_id;
        const led = ledBy.get(sid) || [];
        const pays = led.filter(e => e.kind === 'payment');
        const monthPaid = pays.filter(e => inMonth(e.date)).reduce((a, e) => a + Number(e.amount), 0);
        if (!mgr) { if (monthPaid) noManager++; continue; }
        // Aylanma — oy ichidagi hamma to'lov (undirilgan eski qarz ham shu oyga)
        if (monthPaid) S(mgr).turnover += monthPaid;
        // tarix a'zoligi (2+6 jadvalidan, hisobsiz) — sotuv emas
        for (const m of members.filter(x => x.student_id === sid && !x.data?.historyOnly)) {
            const first = led.find(e => e.kind === 'charge' && e.member_id === m.id && Number(e.period_index) === 0);
            const firstAmt = first ? Number(first.amount) : 0;
            const paidUntil = d => pays.filter(e => e.date <= d).reduce((a, e) => a + Number(e.amount), 0);
            const startMonth = fromOf(m).slice(0, 7);
            const g = groups.get(m.group_id);
            if (startMonth === month) {
                S(mgr).sales++;
                const paid = paidUntil(end);
                const share = firstAmt ? Math.min(1, paid / firstAmt) : (paid > 0 ? null : 0);
                S(mgr).newStudents.push({ studentId: sid, name: sName(sid), group: g?.name || '', firstAmount: firstAmt, paid, share: share ?? 0,
                    amount: Math.round(R.SALES.newStudent * (share ?? 0)), note: share == null ? "1-oy summasi (hisob yozuvi) yo'q" : paid === 0 ? "to'lamagan — 0" : share < 1 ? `qisman: ${fmt(paid)} / ${fmt(firstAmt)}` : "1-oy to'liq" });
            } else if (startMonth < month && firstAmt) {
                const prevEnd = sg.shiftDate(start, -1);
                const before = Math.min(firstAmt, paidUntil(prevEnd)), now = Math.min(firstAmt, paidUntil(end));
                if (before > 0 && before < firstAmt && now > before) {
                    const share = (now - before) / firstAmt;
                    S(mgr).lateRemainders.push({ studentId: sid, name: sName(sid), group: g?.name || '', share, amount: Math.round(R.SALES.newStudent * share), note: `1-oy qoldig'i undirildi: ${fmt(now - before)}` });
                }
            }
            const idx = monthIndex(fromOf(m), month);
            if (is26(m, st) && !noAct(m) && idx >= 2 && idx <= 8 && g) {
                const lessons = lessonsFor(m, g);
                const face = faceBy.get(sid);
                const fl = face ? lessons.filter(d => face.has(d)).length : 0;
                const base = idx === 2 ? R.SALES.retention.month2 : R.SALES.retention.month3to8;
                S(mgr).retention.push({ studentId: sid, name: sName(sid), group: g.name, programMonth: idx, monthLessons: lessons.length, faceLessons: fl,
                    amount: lessons.length ? Math.round(base * Math.min(fl, lessons.length) / lessons.length) : 0 });
            }
        }
    }
    const top = R.topSeller(Object.values(sales));

    // ROP jamoasi: Jamoalar sozlamasi (salesTeams) → bo'sh bo'lsa tasdiqlangan ro'yxat (ism bo'yicha)
    const teamOf = e => {
        const set = Array.isArray(teams[e.id]) ? teams[e.id].map(String) : [];
        if (set.length) return { ids: set, source: 'jamoalar' };
        const f = R.ropPresetFor(e.name);
        if (!f?.preset.team) return { ids: [], source: '' };
        const ids = f.preset.team.map(n => empRows.find(x => R.nameMatches(n, x.name))?.id).filter(Boolean);
        return { ids, source: 'qoida', missingNames: f.preset.team.filter(n => !empRows.some(x => R.nameMatches(n, x.name))) };
    };

    const rows = [];
    for (const e of empRows) {
        const kind = R.salaryKindOf(e);
        const row = { id: e.id, name: e.name, role: e.role, kind, kindLabel: KIND_L[kind] || e.role || '—', avatar: e.avatar || '', userId: e.user_id || null,
            gross: null, forecast: null, rule: '', items: [], students: [], missing: [], breakdown: null };
        if (!kind) {
            row.rule = 'qoida yoʻq';
            row.missing.unshift(`Rol aniqlanmadi («${e.role || '—'}») — HR'da rolni toʻgʻrilang`);
        } else if (FIXED[kind] != null) {
            row.gross = row.forecast = FIXED[kind];
            row.rule = `${fmt(FIXED[kind])} fiks`;
            row.items.push({ label: 'Fiks oylik', amount: FIXED[kind] });
            row.breakdown = { fix: FIXED[kind] };
        } else if (kind === 'ustoz') {
            const own = Number(rates[e.id]) || null;
            const rate = own || R.teacherRateFor(e.name);
            const ids = new Set([e.id, e.user_id].filter(Boolean));
            const myGroups = [...groups.values()].filter(g => ids.has(g.teacherId) || (g.payrollTeacherIds || []).some(x => ids.has(x)));
            const list = [];
            for (const m of members) {
                const g = groups.get(m.group_id);
                if (!g || !myGroups.includes(g)) continue;
                // Maxraj — guruhdagi (qo'shilgandan beri) oydagi darslar; 2+6 da surat — faqat faollashish sanasidan keyin kelganlari
                const lessons = lessonsFor(m, g, String(m.start_date).slice(0, 10));
                const na = noAct(m);
                const counted = is26(m, students.get(m.student_id)) ? R.twoSixLessons(lessons, actOf(m)) : lessons;
                const attended = na ? 0 : attendedIn(m, counted);
                const left = m.status !== 'active' && m.end_date && m.end_date <= end && paidTotal(m.student_id) === 0;
                const remaining = lessons.filter(d => d > today).length;
                list.push({ studentId: m.student_id, name: sName(m.student_id), group: g.name, monthLessons: lessons.length, attended, remaining: na ? 0 : remaining, left, program: is26(m, students.get(m.student_id)) ? '2+6' : '',
                    ...(is26(m, students.get(m.student_id)) ? { twoSixActivatedAt: actOf(m) || null, noActivation: na } : {}) });
            }
            row.rule = rate ? `${fmt(rate)} × oʻquvchi × kelgan / oydagi darslar` : 'stavka belgilanmagan';
            if (!myGroups.length) row.missing.unshift('Guruh biriktirilmagan');
            else if (!list.length) row.missing.unshift('Guruhlarida bu oy faol oʻquvchi yoʻq');
            const na26 = list.filter(s => s.noActivation).length;
            if (na26) row.missing.push(`${na26} ta 2+6 oʻquvchida faollashish sanasi kiritilmagan — ular uchun 0`);
            if (!list.some(s => s.monthLessons) && list.length) row.missing.push('Guruh jadvali (dars kunlari) belgilanmagan');
            if (list.length && !list.some(s => s.attended) && start <= today) row.missing.push('Bu oy davomat hali belgilanmagan');
            if (rate) {
                const t = R.teacherPay(rate, list.map(s => s.left ? { ...s, attended: 0 } : s));
                row.students = t.rows.map(s => ({ ...s, note: s.noActivation ? `${R.TWOSIX_NO_DATE} — 0` : s.left ? "toʻlovsiz chiqib ketgan — 0"
                    : `${s.attended}/${s.monthLessons} dars${s.twoSixActivatedAt ? ` · 2+6 ${s.twoSixActivatedAt} dan` : ''}` }));
                row.gross = t.total;
                row.forecast = R.teacherPay(rate, list.map(s => s.left ? { ...s, attended: 0 } : { ...s, attended: s.attended + s.remaining })).total;
                row.items.push({ label: `Stavka ${fmt(rate)} × ${list.length} oʻquvchi × davomat`, amount: t.total });
            } else {
                row.missing.unshift(own === null && !R.teacherRateFor(e.name) ? 'Stavka belgilanmagan — admin xodim maoshida kiritadi' : 'Stavka belgilanmagan');
                row.students = list.map(s => ({ ...s, amount: null, note: `${s.attended}/${s.monthLessons} dars` }));
            }
            row.breakdown = { rate: rate || null, rateSource: own ? 'admin' : rate ? 'qoida' : null, students: list.length, groups: myGroups.map(g => g.name), rows: row.students };
        } else if (kind === 'sotuv') {
            const s = sales[e.id] || S(e.id);
            const p = R.salesPay({ turnover: s.turnover, newStudents: s.newStudents, lateRemainders: s.lateRemainders, retention: s.retention, isTop: top === e.id });
            const ret = s.retention.reduce((a, r) => a + r.amount, 0);
            row.gross = row.forecast = p.total;
            row.rule = 'fiks 500 000 / 1 000 000 (≥ 6 mln) + 80 000 / yangi + 2+6 ulushi + bonus';
            row.items.push({ label: `Fiks (aylanma ${fmt(s.turnover)} ${s.turnover >= R.SALES.turnoverThreshold ? '≥' : '<'} 6 000 000)`, amount: p.fix });
            row.items.push({ label: `Yangi oʻquvchilar: ${s.newStudents.length} ta × 80 000 (toʻlov ulushiga)`, amount: s.newStudents.reduce((a, x) => a + x.amount, 0) });
            if (s.lateRemainders.length) row.items.push({ label: `1-oy qoldigʻi undirilgan: ${s.lateRemainders.length} ta`, amount: s.lateRemainders.reduce((a, x) => a + x.amount, 0) });
            row.items.push({ label: `2+6 ulushi: ${s.retention.length} ta (Face ID darslariga)`, amount: ret });
            row.items.push({ label: top === e.id ? 'Bonus: ≥30 sotuv ichida eng katta aylanma' : `Bonus (≥30 sotuv kerak, hozir ${s.sales})`, amount: p.top });
            row.students = [...s.newStudents.map(x => ({ ...x, type: 'yangi' })), ...s.lateRemainders.map(x => ({ ...x, type: 'qoldiq' })), ...s.retention.map(x => ({ ...x, type: '2+6', note: `${x.programMonth}-oy · Face ID ${x.faceLessons}/${x.monthLessons}` }))];
            if (!students.size || ![...students.values()].some(st => st.manager_id === e.id)) row.missing.push('Bu menejerga biriktirilgan oʻquvchi yoʻq (lid → oʻquvchi zanjiri)');
            row.breakdown = { ...p, retention: ret, turnover: s.turnover, sales: s.sales, newStudents: s.newStudents.length, lateRemainders: s.lateRemainders.length };
        } else if (kind === 'rop') {
            const rule = R.ropRuleFor(e, ropRules);
            const team = teamOf(e);
            if (!rule) { row.rule = 'Qoida kiritilmagan'; row.missing.unshift('ROP qoidasi kiritilmagan — admin qoʻshadi'); }
            if (!team.ids.length) row.missing.unshift('Jamoa biriktirilmagan (Lidlar → Jamoalar)');
            (team.missingNames || []).forEach(n => row.missing.push(`Jamoadagi «${n}» HR roʻyxatida topilmadi`));
            const ids = new Set(team.ids);
            const ropNoAct = members.filter(m => ids.has(students.get(m.student_id)?.manager_id) && noAct(m)).length;
            if (ropNoAct) row.missing.push(`${ropNoAct} ta 2+6 oʻquvchida faollashish sanasi kiritilmagan — hisobga kirmadi`);
            const list = members.filter(m => ids.has(students.get(m.student_id)?.manager_id) && !noAct(m) && fromOf(m) <= end).map(m => {
                const g = groups.get(m.group_id); const lessons = g ? lessonsFor(m, g) : [];
                return { studentId: m.student_id, name: sName(m.student_id), group: g?.name || '', manager: empById.get(students.get(m.student_id)?.manager_id)?.name || '', programMonth: monthIndex(fromOf(m), month),
                    monthLessons: lessons.length, attended: attendedIn(m, lessons), remaining: lessons.filter(d => d > today).length };
            });
            if (rule) {
                const p = R.ropPay(rule, list);
                const pf = R.ropPay(rule, list.map(s => ({ ...s, attended: s.attended + s.remaining, remaining: 0 })));
                row.gross = p.total; row.forecast = pf.total;
                row.rule = `${fmt(rule.fix)} + ${fmt(rule.perStudent)} / oʻquvchi (${rule.maxMissed ? `${rule.maxMissed} tagacha qoldirish — toʻliq` : 'qoldirishsiz toʻliq'}, aks holda × kelgan / darslar)`;
                row.items.push({ label: 'Fiks', amount: p.fix });
                row.items.push({ label: `Jamoa oʻquvchilari: ${list.length} ta × ${fmt(rule.perStudent)} (davomatga)`, amount: p.perStudent });
                row.students = p.rows.map(s => ({ ...s, note: `${s.attended}/${s.monthLessons} dars · ${s.missed} qoldirgan${s.manager ? ' · ' + s.manager : ''}` }));
                row.breakdown = { ...p, rows: undefined, rule };
            } else row.breakdown = { rule: null };
            row.teamIds = team.ids;
            row.team = team.ids.map(id => empById.get(id)?.name).filter(Boolean);
        }
        if (!e.user_id) row.missing.push('CRM akkauntiga bogʻlanmagan (HR login yoʻq yoki mos kelmaydi) — xodim oʻz maoshini koʻra olmaydi');
        row.penalties = pen.get(e.id) || 0;
        if (row.penalties) row.items.push({ label: 'Jarimalar', amount: -row.penalties });
        row.net = row.gross == null ? null : row.gross - row.penalties;
        if (row.forecast != null) row.forecast -= row.penalties;
        rows.push(row);
    }
    const ORDER = ['rahbar', 'boshqaruvchi', 'rop', 'sotuv', 'ustoz', 'yordamchi', 'qabulxona', 'tozalovchi', ''];
    rows.sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || String(a.name).localeCompare(String(b.name)));
    const notes = [];
    const paidNoAct = [...students.values()].filter(st => st.extra_data?.program === '2+6' && !/^\d{4}-\d{2}-\d{2}$/.test(String(st.extra_data?.twoSixActivatedAt || '')) && paidTotal(st.id) > 0).length;
    if (paidNoAct) notes.push(`${paidNoAct} ta 2+6 oʻquvchida faollashish sanasi yoʻq (toʻlov qilgan) — «Sanalarni kiritish» orqali kiriting`);
    if (noManager) notes.push(`${noManager} ta oʻquvchining bu oy toʻlovi bor, lekin menejeri aniqlanmadi — hech kimning aylanmasiga kirmadi`);
    return { month, payDate: R.payDate(month), computedAt: new Date().toISOString(), lateEnabled: lateOn, top, notes, rows };
}

const totals = rows => ({ fund: rows.reduce((a, r) => a + (Number(r.net) || 0), 0), forecast: rows.reduce((a, r) => a + (Number(r.forecast ?? r.net) || 0), 0), count: rows.length, missing: rows.filter(r => r.gross == null).length });

async function myEmployeeIds(pool, user) {
    const mine = new Set();
    const { rows } = await pool.query(`SELECT id, name FROM hr_employees WHERE login <> '' AND LOWER(login) = LOWER($1)`, [String(user.email || '')]);
    rows.forEach(r => mine.add(r.id));
    const linked = (await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id=$1', [String(user.id)]).catch(() => ({ rows: [] }))).rows[0]?.manager_id;
    if (linked) mine.add(linked);
    if (!mine.size && user.id) {
        // Zaxira: CRM akkaunt ismi HR ismi bilan to'liq mos (apostrof/registrsiz)
        const u = (await pool.query('SELECT name FROM users WHERE id = $1', [String(user.id)])).rows[0];
        const n = R.normName(u?.name);
        if (n && n.includes(' ')) {
            const all = (await pool.query(`SELECT id, name FROM hr_employees WHERE COALESCE(status,'active') NOT IN ('fired','inactive')`)).rows;
            all.filter(e => R.normName(e.name) === n).forEach(e => mine.add(e.id));
        }
    }
    return mine;
}

function raceOf(rows, meId) {
    const min = R.SALES.topMinSales;
    const list = rows.filter(r => r.kind === 'sotuv').map(r => ({ id: r.id, name: r.name, avatar: r.avatar || '', sales: r.breakdown?.sales || 0, turnover: r.breakdown?.turnover || 0 }))
        .sort((a, b) => (Number(b.sales >= min) - Number(a.sales >= min)) || b.turnover - a.turnover || String(a.name).localeCompare(String(b.name)));
    const i = list.findIndex(x => x.id === meId);
    return { min, top: list.slice(0, 3), rank: i < 0 ? null : i + 1, count: list.length };
}
// Rahbar qarori (2026-12-05): boshqaruvchi (va HR) rahbar va boshqaruvchi maoshini ko'rmaydi — «Tez orada».
// Faqat asosiy admin (realRole admin) ko'radi. Summalar, tafsilot va jamiga ham kirmaydi (ayirib topib bo'lmasin).
const HIDDEN_KINDS = new Set(['rahbar', 'boshqaruvchi']);
const seesTopPay = user => user?._seesTopPay != null ? !!user._seesTopPay : String(user?.realRole || user?.role || '') === 'admin';
function maskTopPay(user, rows) {
    if (seesTopPay(user)) return rows;
    return rows.map(r => HIDDEN_KINDS.has(r.kind) ? { id: r.id, name: r.name, role: r.role, kind: r.kind, kindLabel: r.kindLabel, avatar: r.avatar, userId: r.userId,
        hidden: true, rule: 'Tez orada', gross: null, forecast: null, net: null, penalties: null, items: [], students: [], missing: [], breakdown: null } : r);
}
async function preview(pool, user, month) {
    const key = ROLE_MENU.roleKeyOf(user);
    const all = await compute(pool, month);
    if (key === 'admin' || key === 'hr') {
        const rows = maskTopPay(user, all.rows);
        return { ...all, rows, scope: 'all', totals: totals(rows.filter(r => !r.hidden)) };
    }
    // Xodim — faqat o'zi; ROP — o'zi + jamoasi
    const mine = await myEmployeeIds(pool, user);
    const own = all.rows.filter(r => mine.has(r.id));
    const ids = new Set(own.map(r => r.id));
    if (key === 'rop') own.forEach(r => (r.teamIds || []).forEach(id => ids.add(id)));
    const rows = maskTopPay(user, all.rows.filter(r => ids.has(r.id)));
    // D-R1c «Bonus poygasi»: sotuv menejeriga — top-3 (≥30 sotuv avval, keyin aylanma) va oʻz oʻrni. Summalarga taʼsir qilmaydi.
    const race = own.some(r => r.kind === 'sotuv') ? raceOf(all.rows, own[0].id) : undefined;
    return { ...all, notes: [], scope: key === 'rop' ? 'team' : 'self', me: own[0]?.id || null, ...(race ? { race } : {}),
        unlinked: own.length ? null : 'Akkauntingiz HR yozuviga bogʻlanmagan — HR menejerga ayting (HR → xodim → login)', rows, totals: totals(rows) };
}

async function setRate(pool, user, employeeId, rate) {
    if (ROLE_MENU.roleKeyOf(user) !== 'admin') throw httpError(403, 'Faqat admin');
    const r = Number(rate);
    if (!Number.isFinite(r) || r < 0 || r > 10000000) throw httpError(400, "Stavka noto'g'ri");
    const rates = await json(pool, 'teacherRates', {});
    rates[String(employeeId)] = r;
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('teacherRates', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(rates)]);
    invalidate();
    return { ok: true };
}
async function setRopRule(pool, user, employeeId, rule) {
    if (ROLE_MENU.roleKeyOf(user) !== 'admin') throw httpError(403, 'Faqat admin');
    const clean = { fix: Math.max(0, Number(rule?.fix) || 0), perStudent: Math.max(0, Number(rule?.perStudent) || 0), fromMonth: Math.max(1, Number(rule?.fromMonth) || 1), maxMissed: Math.max(0, Number(rule?.maxMissed) || 0) };
    const rules = await json(pool, 'ropSalaryRules', {});
    rules[String(employeeId)] = clean;
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('ropSalaryRules', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(rules)]);
    invalidate();
    return { ok: true, rule: clean };
}

module.exports = { maskTopPay, seesTopPay, HIDDEN_KINDS, compute, preview, setRate, setRopRule, kindOf, invalidate };
