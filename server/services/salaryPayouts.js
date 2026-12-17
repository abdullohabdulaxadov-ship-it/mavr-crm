'use strict';
// Maosh tarixi va «Berildi» (rahbar, 2026-12-18): har xodim o'z kabinetida oylar bo'yicha hisobni ko'radi
// (qaysi oy nechta o'quvchi, necha pul). Admin «Berildi» qilsa — summa va hisob shu holatda muzlatiladi va tarixda qoladi.
const salary = require('./salaryV2');
const sg = require('./studyGroups');
const ROLE_MENU = require('../../js/roleMenu');

const FIRST_MONTH = '2026-11';
const httpError = (status, message) => Object.assign(new Error(message), { status });
const monthOK = m => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m || ''));
const isAdmin = user => ROLE_MENU.roleKeyOf(user) === 'admin';

let ready;
const ensure = pool => ready || (ready = pool.query(`CREATE TABLE IF NOT EXISTS salary_payouts (
    employee_id text NOT NULL, month text NOT NULL, amount bigint NOT NULL, paid_date date NOT NULL,
    note text NOT NULL DEFAULT '', snapshot jsonb NOT NULL DEFAULT '{}'::jsonb,
    paid_by text NOT NULL DEFAULT '', paid_by_name text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now(),
    log jsonb NOT NULL DEFAULT '[]'::jsonb, PRIMARY KEY (employee_id, month))`).catch(e => { ready = null; throw e; }));

function monthsUntil(last) {
    const out = [];
    let [y, m] = FIRST_MONTH.split('-').map(Number);
    const [ly, lm] = last.split('-').map(Number);
    while (y < ly || (y === ly && m <= lm)) { out.push(`${y}-${String(m).padStart(2, '0')}`); m++; if (m > 12) { m = 1; y++; } }
    return out.reverse();
}
const snap = row => ({ gross: row.gross, net: row.net, penalties: row.penalties, rule: row.rule, kind: row.kind,
    studentCount: (row.students || []).length, paidStudents: (row.students || []).filter(s => Number(s.amount) > 0).length,
    students: (row.students || []).map(s => ({ name: s.name, group: s.group, attended: s.attended, monthLessons: s.monthLessons, amount: s.amount, program: s.program || '' })) });

function summary(row, payout) {
    const live = row ? { gross: row.gross, net: row.net, penalties: row.penalties || 0, studentCount: (row.students || []).length,
        paidStudents: (row.students || []).filter(s => Number(s.amount) > 0).length, rule: row.rule, missing: row.missing || [] } : null;
    return { live, paid: payout ? { amount: Number(payout.amount), date: String(payout.paid_date).slice(0, 10), note: payout.note,
        by: payout.paid_by_name, at: payout.created_at, snapshot: payout.snapshot } : null };
}

async function history(pool, user, employeeId) {
    await ensure(pool);
    let id = String(employeeId || '');
    if (!isAdmin(user) && ROLE_MENU.roleKeyOf(user) !== 'hr') {
        const d = await salary.preview(pool, user, sg.todayTashkent().slice(0, 7));
        if (!d.me) throw httpError(403, 'Akkauntingiz HR yozuviga bogʻlanmagan');
        if (id && id !== d.me) throw httpError(403, 'Faqat oʻz maoshingiz');
        id = d.me;
    }
    if (!id) throw httpError(400, 'Xodimni tanlang');
    const months = monthsUntil(sg.todayTashkent().slice(0, 7));
    const { rows: pays } = await pool.query('SELECT * FROM salary_payouts WHERE employee_id = $1', [id]);
    const payBy = new Map(pays.map(p => [p.month, p]));
    const items = [];
    for (const month of months) {
        const all = await salary.compute(pool, month);
        const row = salary.maskTopPay(user, all.rows).find(r => r.id === id);
        if (row?.hidden) return { employeeId: id, hidden: true, items: [] };
        items.push({ month, payDate: all.payDate, current: month === months[0], ...summary(row, payBy.get(month)) });
    }
    return { employeeId: id, items };
}

async function markPaid(pool, user, body) {
    if (!isAdmin(user)) throw httpError(403, 'Faqat admin');
    await ensure(pool);
    const id = String(body?.employeeId || ''), month = String(body?.month || '');
    if (!id || !monthOK(month)) throw httpError(400, 'Xodim va oyni tanlang');
    if (month >= sg.todayTashkent().slice(0, 7)) throw httpError(400, 'Joriy oy hali yopilmagan — maosh oy tugagach beriladi');
    const date = String(body?.date || sg.todayTashkent());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > sg.todayTashkent()) throw httpError(400, 'Berilgan sana notoʻgʻri');
    const all = await salary.compute(pool, month, { fresh: true });
    const row = all.rows.find(r => r.id === id);
    if (!row) throw httpError(404, 'Xodim topilmadi');
    const amount = body?.amount == null || body.amount === '' ? row.net : Number(body.amount);
    if (!Number.isSafeInteger(amount) || amount < 0 || amount > 1e9) throw httpError(400, 'Summani aniq kiriting');
    const note = String(body?.note || '').trim().slice(0, 300);
    const by = String(user?.name || user?.email || '');
    const entry = { action: 'paid', amount, date, note, by, at: new Date().toISOString() };
    await pool.query(`INSERT INTO salary_payouts (employee_id, month, amount, paid_date, note, snapshot, paid_by, paid_by_name, log)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,jsonb_build_array($9::jsonb))
        ON CONFLICT (employee_id, month) DO UPDATE SET amount=EXCLUDED.amount, paid_date=EXCLUDED.paid_date, note=EXCLUDED.note,
            snapshot=EXCLUDED.snapshot, paid_by=EXCLUDED.paid_by, paid_by_name=EXCLUDED.paid_by_name, created_at=now(),
            log = salary_payouts.log || jsonb_build_array($9::jsonb)`,
    [id, month, amount, date, note, JSON.stringify(snap(row)), String(user?.id || ''), by, JSON.stringify(entry)]);
    return { ok: true, employeeId: id, month, amount, date };
}

async function unmark(pool, user, body) {
    if (!isAdmin(user)) throw httpError(403, 'Faqat admin');
    await ensure(pool);
    const { rowCount } = await pool.query('DELETE FROM salary_payouts WHERE employee_id = $1 AND month = $2', [String(body?.employeeId || ''), String(body?.month || '')]);
    if (!rowCount) throw httpError(404, 'Bu oy «berildi» qilinmagan');
    return { ok: true };
}

async function list(pool, user, month) {
    if (!isAdmin(user)) throw httpError(403, 'Faqat admin');
    await ensure(pool);
    const { rows } = await pool.query('SELECT employee_id, amount, paid_date::text AS date FROM salary_payouts WHERE month = $1', [String(month)]);
    return { month, items: rows.map(r => ({ employeeId: r.employee_id, amount: Number(r.amount), date: r.date })) };
}

module.exports = { history, markPaid, unmark, list, monthsUntil, FIRST_MONTH };
