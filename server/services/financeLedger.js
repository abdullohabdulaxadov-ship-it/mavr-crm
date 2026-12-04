// V2 Moliya (D-F1 Kassa, D-F4 Tushumlar, D-F6 Hisobot): oy to'lovlari jurnali (study_ledger), qarzdorlik va qaytarish so'rovlari.
// Faqat o'qish; to'lov qabul qilish/qaytarish mavjud o'quvchi kassasi (studentCash) orqali qoladi.
const ROLE_MENU = require('../../js/roleMenu');
const sg = require('./studyGroups');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const ROLES = ['admin', 'boshqaruvchi', 'qabulxona'];
const METHOD = { naqd: 'Naqd', cash: 'Naqd', karta: 'Karta', card: 'Karta', click: 'Click', payme: 'Payme', uzum: 'Uzum', yonda: 'Yonda (2+6)', bank: 'Bank', transfer: "O'tkazma" };
const COURSE = c => /2\+6|twosix|2-6/i.test(c) ? '2+6' : /pmt/i.test(c) ? 'PMT' : /eng|ingliz/i.test(c) ? 'Ingliz tili' : (c || '—');

async function ledger(pool, user, month) {
    if (!ROLES.includes(ROLE_MENU.roleKeyOf(user))) throw httpError(403, "Moliyaga ruxsat yo'q");
    const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : sg.todayTashkent().slice(0, 7);
    const { start, end } = sg.monthBounds(m);
    const [pay, debt, ref] = await Promise.all([
        pool.query(`SELECT l.id, l.amount, l.method, to_char(l.date, 'YYYY-MM-DD') AS d, l.created_at, l.created_by, s.name AS student_name, g.data->>'name' AS group_name,
                           COALESCE(g.data->>'courseId', g.data->>'course', s.subject, '') AS course, u.name AS by_name
                      FROM study_ledger l LEFT JOIN students s ON s.id = l.student_id LEFT JOIN study_groups g ON g.id = l.group_id
                      LEFT JOIN users u ON u.id = l.created_by
                     WHERE l.kind = 'payment' AND l.voided_at IS NULL AND l.date BETWEEN $1::date AND $2::date ORDER BY l.date DESC, l.created_at DESC LIMIT 500`, [start, end]),
        pool.query(`SELECT COALESCE(SUM(b), 0)::bigint AS debt, COUNT(*)::int AS n FROM (
                      SELECT SUM(CASE WHEN kind = 'charge' THEN amount WHEN kind = 'payment' THEN -amount ELSE 0 END) AS b
                        FROM study_ledger WHERE voided_at IS NULL GROUP BY student_id) x WHERE b > 0`),
        pool.query(`SELECT COUNT(*)::int AS n FROM study_refund_requests WHERE state = 'pending'`).catch(() => ({ rows: [{ n: null }] })),
    ]);
    const items = pay.rows.map(r => ({ id: String(r.id), date: r.d, at: r.created_at,
        studentName: r.student_name || '—', group: r.group_name || '', course: COURSE(String(r.course || '')),
        method: METHOD[String(r.method || '').toLowerCase()] || (r.method || '—'), amount: Number(r.amount) || 0, by: r.by_name || (r.created_by ? r.created_by : '') }));
    return { month: m, items, total: items.reduce((a, x) => a + x.amount, 0), debt: Number(debt.rows[0].debt) || 0, debtors: debt.rows[0].n, refunds: ref.rows[0].n };
}

module.exports = { ledger };
