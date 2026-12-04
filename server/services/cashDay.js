// Qabulxona kunlik kassasi (J-RecCash): bugungi to'lovlar (study_ledger), kitob puli (book_cash) va smenani yopish.
// Smena yozuvi: json_data 'cashShifts' → { 'YYYY-MM-DD': { closedAt, closedBy, closedByName, total, book, count } }
const ROLE_MENU = require('../../js/roleMenu');
const sg = require('./studyGroups');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const ROLES = ['admin', 'boshqaruvchi', 'qabulxona'];
const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));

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
    const [inc, book, shifts] = await Promise.all([
        require('./revenue').day(pool, d),
        pool.query(`SELECT c.id, c.order_id, c.amount, c.receipt, c.created_at, o.state, s.name AS student_name
                      FROM book_cash c LEFT JOIN book_orders o ON o.id = c.order_id LEFT JOIN students s ON s.id = c.student_id
                     WHERE c.date = $1::date ORDER BY c.created_at DESC`, [d]),
        getShifts(pool),
    ]);
    // Tushum — yagona manba (services/revenue.js)
    const payments = inc.items.map(x => ({ id: x.id, studentName: x.studentName, group: x.group, amount: x.amount, method: x.method, note: x.note, at: x.at }));
    const books = book.rows.map(r => ({ id: String(r.id), orderId: r.order_id, studentName: r.student_name || r.receipt?.studentName || '—', item: r.receipt?.item || '',
        manager: r.receipt?.managerName || '', amount: Number(r.amount) || 0, given: r.state === 'berildi', at: r.created_at }));
    const total = payments.reduce((a, p) => a + p.amount, 0);
    const bookTotal = books.reduce((a, b) => a + b.amount, 0);
    // Naqd pul (kassa qutisi): naqd to'lovlar + kitob puli (book_cash — doim naqd). Smena yopilsa — topshirilgan, qutida 0.
    const cashTotal = inc.items.filter(x => require('./revenue').methodGroup(x.methodRaw) === 'naqd').reduce((a, x) => a + x.amount, 0) + bookTotal;
    const shift = shifts[d] || null;
    return { date: d, payments, books, total, bookTotal, cashTotal, drawer: shift ? 0 : cashTotal, shift };
}

// D-F0 «Kassadagi pul» / «Kutilmoqda»: oy ichida yopilmagan smenalar (bugundan oldingi kunlar) — topshirilmagan naqd
async function shiftStatus(pool, user, month) {
    access(user);
    const today = sg.todayTashkent();
    const mm = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : today.slice(0, 7);
    const { start, end } = sg.monthBounds(mm);
    const rev = require('./revenue');
    const [inc, book, shifts] = await Promise.all([
        rev.payments(pool, start, end),
        pool.query(`SELECT to_char(date, 'YYYY-MM-DD') AS d, SUM(amount)::bigint AS s FROM book_cash WHERE date BETWEEN $1::date AND $2::date GROUP BY 1`, [start, end]).catch(() => ({ rows: [] })),
        getShifts(pool),
    ]);
    const byDay = {};
    inc.filter(x => rev.methodGroup(x.methodRaw) === 'naqd').forEach(x => { byDay[x.date] = (byDay[x.date] || 0) + x.amount; });
    book.rows.forEach(r => { byDay[r.d] = (byDay[r.d] || 0) + (Number(r.s) || 0); });
    const open = Object.entries(byDay).filter(([d, v]) => v > 0 && !shifts[d] && d <= today).sort();
    const todayOpen = open.find(([d]) => d === today);
    const prev = open.filter(([d]) => d < today);
    return { month: mm, today, drawer: todayOpen ? todayOpen[1] : 0, todayClosed: !!shifts[today], todayShift: shifts[today] || null,
        pendingDays: prev.length, pending: prev.reduce((a, [, v]) => a + v, 0), closedTotal: Object.entries(shifts).filter(([d]) => d >= start && d <= end).reduce((a, [, x]) => a + (Number(x.total) || 0) + (Number(x.book) || 0), 0) };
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

module.exports = { day, closeShift, shiftStatus, ROLES };
