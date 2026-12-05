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

async function getMoves(pool) {
    const { rows } = await pool.query(`SELECT data FROM json_data WHERE key = 'cashMoves'`);
    const d = rows[0]?.data;
    return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
}

const MOVE_TYPES = ['open', 'expense', 'collection'];
// Idempotent: mijoz yuborgan id (Idempotency-Key) bilan qayta yuborilsa — o'sha yozuv qaytadi
async function addMove(pool, user, body, byName, key) {
    access(user);
    const type = String(body?.type || '');
    if (!MOVE_TYPES.includes(type)) throw httpError(400, "Harakat turi noto'g'ri");
    const amount = Math.round(Number(body?.amount));
    if (!Number.isFinite(amount) || amount < 0 || (type !== 'open' && amount <= 0) || amount > 1e10) throw httpError(400, "Summa noto'g'ri");
    const note = String(body?.note || '').trim().slice(0, 200);
    if (type === 'expense' && !note) throw httpError(400, 'Chiqim sababini yozing');
    const d = sg.todayTashkent();
    const id = /^[A-Za-z0-9_-]{8,80}$/.test(String(key || '')) ? String(key) : `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`INSERT INTO json_data (key, data) VALUES ('cashMoves', '{}'::jsonb) ON CONFLICT (key) DO NOTHING`);
        const { rows } = await client.query(`SELECT data FROM json_data WHERE key = 'cashMoves' FOR UPDATE`);
        const all = rows[0]?.data || {}; const list = Array.isArray(all[d]) ? all[d] : [];
        const dup = list.find(m => m.id === id);
        if (dup) { await client.query('COMMIT'); return { move: dup, duplicate: true }; }
        const shifts = await getShifts(client);
        if (shifts[d]) throw httpError(409, 'Smena yopilgan');
        if (type === 'open' && list.some(m => m.type === 'open')) throw httpError(409, 'Smena allaqachon ochilgan');
        if (type !== 'open' && !list.some(m => m.type === 'open')) throw httpError(409, 'Avval smenani oching');
        if (type !== 'open') {
            const cur = await day(pool, user, d);
            if (amount > cur.drawer) throw httpError(409, `Kassada yetarli naqd yo'q (${cur.drawer})`);
        }
        const move = { id, type, amount, note, at: new Date().toISOString(), by: user.id, byName: String(byName || '').slice(0, 120) };
        await client.query(`UPDATE json_data SET data = data || jsonb_build_object($1::text, $2::jsonb) WHERE key = 'cashMoves'`, [d, JSON.stringify([...list, move])]);
        await client.query('COMMIT');
        return { move };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

// Davr (bugun/kecha/hafta) bo'yicha kassa harakatlari: to'lovlar, kitob puli, smena, chiqim, inkassatsiya
async function moves(pool, user, range) {
    access(user);
    const t = sg.todayTashkent();
    const add = (s, k) => { const x = new Date(s + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + k); return x.toISOString().slice(0, 10); };
    const days = range === 'kecha' ? [add(t, -1)] : range === 'hafta' ? [0, 1, 2, 3, 4, 5, 6].map(k => add(t, -k)) : [t];
    const out = [];
    for (const d of days) {
        const x = await day(pool, user, d);
        x.payments.forEach(p => out.push({ at: p.at, date: d, kind: 'payment', what: `To'lov: ${p.studentName}`, type: p.method, amount: p.amount }));
        x.books.forEach(b => out.push({ at: b.at, date: d, kind: 'book', what: `Kitob: ${b.studentName}`, type: 'Naqd', amount: b.amount }));
        x.moves.forEach(m => out.push({ at: m.at, date: d, kind: m.type, what: m.type === 'open' ? "Smena ochildi · boshlang'ich qoldiq" : m.type === 'collection' ? `Inkassatsiya → ${m.note || 'bank'}` : m.note,
            type: m.type === 'expense' ? 'Xarajat' : m.type === 'collection' ? 'Inkassatsiya' : '', amount: m.type === 'open' ? m.amount : -m.amount, by: m.byName }));
        if (x.shift) out.push({ at: x.shift.closedAt, date: d, kind: 'close', what: 'Smena yopildi', type: '', amount: 0, by: x.shift.closedByName });
    }
    out.sort((a, b) => new Date(b.at) - new Date(a.at));
    return { range: range || 'bugun', days, items: out };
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
    // D-F1: smena ochilishi, chiqim (xarajat) va inkassatsiya — json_data 'cashMoves' → { 'YYYY-MM-DD': [move] }
    const moves = (await getMoves(pool))[d] || [];
    const open = moves.find(m => m.type === 'open') || null;
    const opening = open ? open.amount : 0;
    const outflow = moves.filter(m => m.type === 'expense' || m.type === 'collection').reduce((a, m) => a + m.amount, 0);
    const drawer = shift ? 0 : opening + cashTotal - outflow;
    return { date: d, payments, books, total, bookTotal, cashTotal, drawer, shift, opening, open, outflow, moves };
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
    // «Kassadagi pul» — D-F1 «Kassada hozir» bilan bir xil formula: boshlangʻich + naqd + kitob puli − chiqim − inkassatsiya (smena yopilsa 0)
    const cur = mm === today.slice(0, 7) ? await day(pool, user, today) : null;
    return { month: mm, today, drawer: cur ? cur.drawer : (todayOpen ? todayOpen[1] : 0), todayClosed: !!shifts[today], todayShift: shifts[today] || null,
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

module.exports = { day, closeShift, shiftStatus, addMove, moves, ROLES };
