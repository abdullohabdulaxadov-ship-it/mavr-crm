// Qabulxona kunlik kassasi (J-RecCash): bugungi to'lovlar (study_ledger), kitob puli (book_cash) va smenani yopish.
// Smena yozuvi: json_data 'cashShifts' → { 'YYYY-MM-DD': { closedAt, closedBy, closedByName, total, book, count } }
const ROLE_MENU = require('../../js/roleMenu');
const sg = require('./studyGroups');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const ROLES = ['admin', 'boshqaruvchi', 'qabulxona'];
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
const METHOD = { naqd: 'Naqd', cash: 'Naqd', karta: 'Karta', card: 'Karta', click: 'Click', payme: 'Payme', bank: 'Bank', transfer: "O'tkazma" };

function access(user) {
    if (!ROLES.includes(ROLE_MENU.roleKeyOf(user))) throw httpError(403, "Kassaga ruxsat yo'q");
}

async function getShifts(pool) {
    const { rows } = await pool.query(`SELECT data FROM json_data WHERE key = 'cashShifts'`);
    const d = rows[0]?.data;
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
}

async function day(pool, user, date) {
    access(user);
    const d = isDate(date) ? date : sg.todayTashkent();
    const [pay, book, shifts] = await Promise.all([
        pool.query(`SELECT l.id, l.amount, l.method, l.note, l.created_at, s.name AS student_name, g.data->>'name' AS group_name
                      FROM study_ledger l LEFT JOIN students s ON s.id = l.student_id LEFT JOIN study_groups g ON g.id = l.group_id
                     WHERE l.kind = 'payment' AND l.voided_at IS NULL AND l.date = $1::date ORDER BY l.created_at DESC`, [d]),
        pool.query(`SELECT c.id, c.order_id, c.amount, c.receipt, c.created_at, o.state, s.name AS student_name
                      FROM book_cash c LEFT JOIN book_orders o ON o.id = c.order_id LEFT JOIN students s ON s.id = c.student_id
                     WHERE c.date = $1::date ORDER BY c.created_at DESC`, [d]),
        getShifts(pool),
    ]);
    const payments = pay.rows.map(r => ({ id: String(r.id), studentName: r.student_name || '—', group: r.group_name || '', amount: Number(r.amount) || 0,
        method: METHOD[String(r.method || '').toLowerCase()] || (r.method || 'Naqd'), note: r.note || '', at: r.created_at }));
    const books = book.rows.map(r => ({ id: String(r.id), orderId: r.order_id, studentName: r.student_name || r.receipt?.studentName || '—', item: r.receipt?.item || '',
        manager: r.receipt?.managerName || '', amount: Number(r.amount) || 0, given: r.state === 'berildi', at: r.created_at }));
    const total = payments.reduce((a, p) => a + p.amount, 0);
    const bookTotal = books.reduce((a, b) => a + b.amount, 0);
    return { date: d, payments, books, total, bookTotal, shift: shifts[d] || null };
}

async function closeShift(pool, user, date, closedByName) {
    access(user);
    const d = isDate(date) ? date : sg.todayTashkent();
    const cur = await day(pool, user, d);
    if (cur.shift) throw httpError(409, 'Smena allaqachon yopilgan');
    const rec = { closedAt: new Date().toISOString(), closedBy: user.id, closedByName: String(closedByName || '').slice(0, 120),
        total: cur.total, book: cur.bookTotal, count: cur.payments.length + cur.books.length };
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('cashShifts', jsonb_build_object($1::text, $2::jsonb))
                      ON CONFLICT (key) DO UPDATE SET data = json_data.data || jsonb_build_object($1::text, $2::jsonb)`, [d, JSON.stringify(rec)]);
    return { ...cur, shift: rec };
}

module.exports = { day, closeShift, ROLES };
