'use strict';
// Kitoblar (4 qism, 40 000): menejer pul oladi → «Qabulxonaga topshirdim» → qabulxona «Qabul qildim»
// (kitob puli kassasiga kirim + chek) yoki «Mos emas» (sabab, menejerga qaytadi) → «Kitob berildi».
// Kitob puli o'quvchi o'qish balansiga (study_ledger) YOZILMAYDI — alohida kassa jurnali (book_cash).
const { randomUUID } = require('crypto');
const TS = require('../../js/twoSix');
const ROLE_MENU = require('../../js/roleMenu');
const leadBoard = require('./leadBoard');
const sg = require('./studyGroups');
const receiptSnapshot = require('./receiptSnapshot');

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const roleKey = u => ROLE_MENU.roleKeyOf(u);
const actorName = u => u?.name || u?.email || 'Xodim';
const PART_IDS = TS.BOOK_PARTS.map(p => p.id);
const CASHIER_ROLES = ['admin', 'qabulxona', 'boshqaruvchi'];
const VIEW_ROLES = ['admin', 'qabulxona', 'boshqaruvchi', 'rop', 'sotuv'];

async function migrate(pool) {
    await sg.ensureStudyTables();
    await pool.query(`
        CREATE TABLE IF NOT EXISTS book_orders (
            id TEXT PRIMARY KEY, student_id TEXT NOT NULL, part TEXT NOT NULL, amount BIGINT NOT NULL,
            state TEXT NOT NULL CHECK (state IN ('menejerda','topshirildi','qabul','berildi')),
            manager_id TEXT NOT NULL DEFAULT '', manager_name TEXT NOT NULL DEFAULT '',
            taken_at TIMESTAMPTZ NOT NULL DEFAULT now(), handed_at TIMESTAMPTZ,
            accepted_at TIMESTAMPTZ, accepted_by TEXT NOT NULL DEFAULT '',
            given_at TIMESTAMPTZ, given_by TEXT NOT NULL DEFAULT '',
            reject_reason TEXT NOT NULL DEFAULT '', rejected_at TIMESTAMPTZ, rejected_by TEXT NOT NULL DEFAULT '',
            history JSONB NOT NULL DEFAULT '[]'
        );
        CREATE UNIQUE INDEX IF NOT EXISTS book_orders_student_part ON book_orders (student_id, part);
        CREATE INDEX IF NOT EXISTS book_orders_state ON book_orders (state, taken_at);
        CREATE TABLE IF NOT EXISTS book_cash (
            id BIGSERIAL PRIMARY KEY, order_id TEXT NOT NULL UNIQUE REFERENCES book_orders(id) ON DELETE RESTRICT,
            student_id TEXT NOT NULL, amount BIGINT NOT NULL CHECK (amount > 0), date DATE NOT NULL,
            cashier_id TEXT NOT NULL, cashier_name TEXT NOT NULL DEFAULT '',
            receipt_id UUID NOT NULL UNIQUE, receipt JSONB NOT NULL, receipt_hash TEXT NOT NULL,
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
    `);
}

async function myManagerId(pool, user) {
    const { rows } = await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [String(user.id)]);
    return rows[0]?.manager_id || '';
}

const hist = (state, user, note = '') => ({ at: new Date().toISOString(), state, by: actorName(user), note });

// Faol o'quvchilar + ularning kitob buyurtmalari
async function list(pool, user, query = {}) {
    const key = roleKey(user);
    if (!VIEW_ROLES.includes(key)) throw httpError(403, "Kitoblar bo'limiga ruxsat yo'q");
    const { rows: students } = await pool.query(`
        SELECT DISTINCT ON (s.id) s.id, s.name, s.extra_data->'leadRef'->>'id' AS lead_id, g.data->>'name' AS group_name, g.data->>'courseId' AS course_id,
               COALESCE(NULLIF(l.manager_id, ''), NULLIF(s.extra_data->>'managerId', ''),
                   (SELECT l2.manager_id FROM leads l2 WHERE l2.deleted_at IS NULL AND COALESCE(l2.manager_id, '') <> '' AND s.phone <> ''
                       AND right(regexp_replace(l2.phone, '\D', '', 'g'), 9) = right(regexp_replace(s.phone, '\D', '', 'g'), 9) ORDER BY l2.updated_at DESC LIMIT 1)) AS manager_id
        FROM study_group_members m JOIN students s ON s.id = m.student_id
        JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL
        LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id'
        WHERE m.status IN ('active','frozen') ORDER BY s.id, m.start_date DESC`);
    const { rows: orders } = await pool.query('SELECT * FROM book_orders ORDER BY taken_at');
    const { rows: hr } = await pool.query('SELECT id, name FROM hr_employees');
    const hrName = id => hr.find(h => h.id === id)?.name || '';
    let own = null;
    if (key === 'sotuv') own = await myManagerId(pool, user);
    const scope = key === 'rop' ? await leadBoard.scopeFor(pool, user) : null;
    const now = Date.now();
    const byStudent = new Map();
    orders.forEach(o => { if (!byStudent.has(o.student_id)) byStudent.set(o.student_id, []); byStudent.get(o.student_id).push(o); });
    const rows = [];
    for (const s of students) {
        const os = byStudent.get(s.id) || [];
        const given = os.filter(o => o.state === 'berildi');
        const open = os.find(o => o.state !== 'berildi');
        const nextPart = open?.part || PART_IDS.find(p => !os.some(o => o.part === p)) || null;
        const mgr = open?.manager_id || s.manager_id || '';
        if (own !== null && mgr !== own) continue;
        if (scope && !leadBoard.leadInScope(scope, { managerId: mgr })) continue;
        const base = { studentId: s.id, name: s.name, group: s.group_name || '', courseId: s.course_id || '', managerId: mgr, managerName: open?.manager_name || hrName(mgr) || '—' };
        if (open) {
            const days = Math.floor((now - new Date(open.taken_at).getTime()) / 864e5);
            rows.push({ ...base, orderId: open.id, part: open.part, state: open.state, amount: Number(open.amount), takenAt: open.taken_at,
                handedAt: open.handed_at, acceptedAt: open.accepted_at, rejectReason: open.reject_reason, waitDays: days,
                overdue: open.state === 'menejerda' && days > TS.BOOK_HOLD_DAYS, givenCount: given.length });
        } else if (nextPart) {
            rows.push({ ...base, orderId: null, part: nextPart, state: 'tolanmagan', amount: 0, givenCount: given.length, waitDays: null });
        }
        given.forEach(o => rows.push({ ...base, orderId: o.id, part: o.part, state: 'berildi', amount: Number(o.amount), givenAt: o.given_at, givenBy: o.given_by, givenRow: true }));
    }
    const tab = query.tab || 'waiting';
    let shown = rows.filter(r => tab === 'given' ? r.state === 'berildi' : tab === 'all' ? true : r.state !== 'berildi');
    if (PART_IDS.includes(query.part)) shown = shown.filter(r => r.part === query.part);
    if (query.state) shown = shown.filter(r => r.state === query.state);
    if (query.manager) shown = shown.filter(r => r.managerId === query.manager);
    const month = sg.todayTashkent().slice(0, 7);
    const today = sg.todayTashkent();
    const tz = v => v ? new Date(new Date(v).getTime() + 5 * 3600e3).toISOString().slice(0, 10) : '';
    const atMgr = rows.filter(r => r.state === 'menejerda');
    const stats = {
        waiting: rows.filter(r => r.state !== 'berildi').length,
        atManagers: { n: atMgr.length, sum: atMgr.reduce((a, r) => a + r.amount, 0) },
        handed: { n: rows.filter(r => r.state === 'topshirildi').length, sum: rows.filter(r => r.state === 'topshirildi').reduce((a, r) => a + r.amount, 0) },
        reception: rows.filter(r => r.state === 'qabul').reduce((a, r) => a + r.amount, 0),
        acceptedToday: orders.filter(o => tz(o.accepted_at) === today).reduce((a, o) => a + Number(o.amount), 0),
        readyToGive: rows.filter(r => r.state === 'qabul').length,
        givenMonth: orders.filter(o => o.state === 'berildi' && tz(o.given_at).slice(0, 7) === month).length,
        overdue: rows.filter(r => r.overdue).length,
    };
    const parts = TS.BOOK_PARTS.map(p => ({ ...p, given: orders.filter(o => o.part === p.id && o.state === 'berildi').length, stock: null }));
    return { rows: shown, stats, parts, price: TS.BOOK_PRICE, role: key,
        can: { own: ['sotuv', 'rop'].includes(key), take: ['admin', 'sotuv', 'rop'].includes(key), accept: CASHIER_ROLES.includes(key), give: CASHIER_ROLES.includes(key) } };
}

// Menejer pulni oldi
async function take(pool, user, body = {}) {
    const key = roleKey(user);
    if (!['admin', 'sotuv', 'rop'].includes(key)) throw httpError(403, "Kitob pulini menejer oladi");
    const part = String(body.part || '');
    if (!PART_IDS.includes(part)) throw httpError(400, "Kitob qismi noto'g'ri");
    const { rows: st } = await pool.query(`SELECT s.id, l.manager_id FROM students s LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' WHERE s.id = $1`, [String(body.studentId || '')]);
    if (!st[0]) throw httpError(404, "O'quvchi topilmadi");
    let managerId = key === 'sotuv' ? await myManagerId(pool, user) : String(body.managerId || st[0].manager_id || '');
    if (key === 'sotuv' && !managerId) throw httpError(403, "Sotuv menejeri profiliga bog'lanmagan");
    if (key === 'rop' && !leadBoard.leadInScope(await leadBoard.scopeFor(pool, user), { managerId })) throw httpError(403, 'Boshqa jamoa menejeri');
    const { rows: hr } = await pool.query('SELECT name FROM hr_employees WHERE id = $1', [managerId]);
    const id = 'bk_' + randomUUID().slice(0, 18);
    try {
        await pool.query(`INSERT INTO book_orders (id, student_id, part, amount, state, manager_id, manager_name, history)
            VALUES ($1,$2,$3,$4,'menejerda',$5,$6,$7)`, [id, st[0].id, part, TS.BOOK_PRICE, managerId, hr[0]?.name || actorName(user),
            JSON.stringify([hist('menejerda', user, 'Pul olindi')])]);
    } catch (e) { if (e.code === '23505') throw httpError(409, 'Bu qism uchun pul allaqachon olingan'); throw e; }
    return { ok: true, id };
}

async function transition(pool, user, id, from, to, extraSql, params, note) {
    const r = await pool.query(`UPDATE book_orders SET state = $2, ${extraSql}, history = history || $3::jsonb WHERE id = $1 AND state = ANY($4) RETURNING *`,
        [id, to, JSON.stringify([hist(to, user, note)]), from, ...params]);
    if (!r.rows[0]) throw httpError(409, "Holat allaqachon o'zgargan — sahifani yangilang");
    return r.rows[0];
}

// Menejer: «Qabulxonaga topshirdim» (bir nechta birdan)
async function handover(pool, user, ids) {
    const key = roleKey(user);
    if (!['admin', 'sotuv', 'rop'].includes(key)) throw httpError(403, "Ruxsat yo'q");
    const list = (Array.isArray(ids) ? ids : []).map(String).slice(0, 100);
    if (!list.length) throw httpError(400, 'Buyurtma tanlanmadi');
    const own = key === 'sotuv' ? await myManagerId(pool, user) : null;
    let n = 0;
    for (const id of list) {
        const { rows } = await pool.query('SELECT manager_id FROM book_orders WHERE id = $1', [id]);
        if (!rows[0]) continue;
        if (own !== null && rows[0].manager_id !== own) throw httpError(403, 'Bu pul boshqa menejerda');
        await transition(pool, user, id, ['menejerda'], 'topshirildi', `handed_at = now(), reject_reason = ''`, [], 'Qabulxonaga topshirildi');
        n++;
    }
    return { ok: true, count: n };
}

// Qabulxona: «Qabul qildim» → kassa kirimi + chek
async function accept(pool, user, id) {
    if (!CASHIER_ROLES.includes(roleKey(user))) throw httpError(403, "Kitob pulini qabulxona qabul qiladi");
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const r = await client.query(`UPDATE book_orders SET state = 'qabul', accepted_at = now(), accepted_by = $2, history = history || $3::jsonb
            WHERE id = $1 AND state IN ('topshirildi', 'menejerda') RETURNING *`, [id, actorName(user), JSON.stringify([hist('qabul', user, 'Kassaga kirim')])]);
        const o = r.rows[0];
        if (!o) throw httpError(409, "Faqat kutilayotgan kitob puli qabul qilinadi");
        const { rows: st } = await client.query('SELECT name FROM students WHERE id = $1', [o.student_id]);
        const date = sg.todayTashkent();
        const receiptId = randomUUID();
        const snapshot = { version: 1, kind: 'book', fiscal: false, issuerName: 'Mavriyat', studentId: o.student_id, studentName: st[0]?.name || '',
            item: TS.BOOK_PARTS.find(p => p.id === o.part)?.label || o.part, amount: Number(o.amount), method: 'naqd', paidDate: date,
            managerName: o.manager_name, cashierId: String(user.id || ''), cashierName: actorName(user).slice(0, 120), receiptId, capturedAt: new Date().toISOString() };
        await client.query(`INSERT INTO book_cash (order_id, student_id, amount, date, cashier_id, cashier_name, receipt_id, receipt, receipt_hash)
            VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8::jsonb,$9)`, [o.id, o.student_id, o.amount, date, String(user.id || ''), actorName(user), receiptId,
            receiptSnapshot.canonicalJson(snapshot), receiptSnapshot.digest(snapshot)]);
        await client.query('COMMIT');
        return { ok: true, receipt: snapshot };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

async function reject(pool, user, id, reason) {
    if (!CASHIER_ROLES.includes(roleKey(user))) throw httpError(403, "Ruxsat yo'q");
    const r = String(reason || '').trim().slice(0, 300);
    if (!r) throw httpError(400, 'Sabab majburiy');
    await transition(pool, user, id, ['topshirildi', 'menejerda'], 'menejerda', `reject_reason = $5, rejected_at = now(), rejected_by = $6, handed_at = NULL`, [r, actorName(user)], `Mos emas: ${r}`);
    return { ok: true };
}

async function give(pool, user, id) {
    if (!CASHIER_ROLES.includes(roleKey(user))) throw httpError(403, "Kitobni qabulxona beradi");
    await transition(pool, user, id, ['qabul'], 'berildi', `given_at = now(), given_by = $5`, [actorName(user)], 'Kitob berildi');
    return { ok: true };
}

// Admin: qog'oz ro'yxatdan o'tgan sanaga «kitob berildi» (pul olindi → kassa kirimi → berildi) bitta yozuv bilan
async function recordGiven(pool, user, body = {}) {
    if (roleKey(user) !== 'admin') throw httpError(403, 'Faqat admin');
    const part = String(body.part || 'p1'); if (!PART_IDS.includes(part)) throw httpError(400, "Kitob qismi noto'g'ri");
    const date = String(body.date || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw httpError(400, "Sana noto'g'ri");
    const method = body.method === 'click' ? 'click' : 'naqd';
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { rows: st } = await client.query(`SELECT s.id, s.name, COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId','')) AS mid FROM students s LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' WHERE s.id = $1`, [String(body.studentId || '')]);
        if (!st[0]) throw httpError(404, "O'quvchi topilmadi");
        const { rows: ex } = await client.query('SELECT id, state FROM book_orders WHERE student_id = $1 AND part = $2', [st[0].id, part]);
        if (ex[0]) throw httpError(409, `Bu qism allaqachon bor (${ex[0].state})`);
        const { rows: hr } = await client.query('SELECT name FROM hr_employees WHERE id = $1', [st[0].mid || '']);
        const id = 'bk_' + randomUUID().slice(0, 18); const at = `${date}T12:00:00+05:00`; const by = actorName(user);
        const h = [hist('berildi', user, `Qog'oz ro'yxatdan kiritildi · ${date} · ${method}`)];
        await client.query(`INSERT INTO book_orders (id, student_id, part, amount, state, manager_id, manager_name, taken_at, handed_at, accepted_at, accepted_by, given_at, given_by, history)
            VALUES ($1,$2,$3,$4,'berildi',$5,$6,$7,$7,$7,$8,$7,$8,$9)`, [id, st[0].id, part, TS.BOOK_PRICE, st[0].mid || '', hr[0]?.name || '', at, by, JSON.stringify(h)]);
        const receiptId = randomUUID();
        const snapshot = { version: 1, kind: 'book', fiscal: false, issuerName: 'Mavriyat', studentId: st[0].id, studentName: st[0].name || '',
            item: TS.BOOK_PARTS.find(p => p.id === part)?.label || part, amount: TS.BOOK_PRICE, method, paidDate: date,
            managerName: hr[0]?.name || '', cashierId: String(user.id || ''), cashierName: by.slice(0, 120), receiptId, capturedAt: new Date().toISOString() };
        await client.query(`INSERT INTO book_cash (order_id, student_id, amount, date, cashier_id, cashier_name, receipt_id, receipt, receipt_hash)
            VALUES ($1,$2,$3,$4::date,$5,$6,$7,$8::jsonb,$9)`, [id, st[0].id, TS.BOOK_PRICE, date, String(user.id || ''), by, receiptId, receiptSnapshot.canonicalJson(snapshot), receiptSnapshot.digest(snapshot)]);
        await client.query('COMMIT');
        return { ok: true, id };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

// O'quvchi profili uchun yagona manba: shu o'quvchining Kitoblar oqimidagi holati (har qism) va «Kitob berildi»
// amali kimga va qaysi buyurtmada mumkinligi (give() bilan bir xil qoida: CASHIER_ROLES, holat 'qabul').
// Eski profil belgisi (students.extra_data.bookGiven, oqimdan oldin qo'yilgan) — oqimda «berildi» bo'lmasa hisobga olinadi.
async function forStudent(pool, user, studentId) {
    const key = roleKey(user);
    if (!user || user.role === 'student' || !VIEW_ROLES.includes(key)) throw httpError(403, "Ruxsat yo'q");
    const { rows: [st] } = await pool.query(`SELECT id, COALESCE(extra_data->>'bookGiven', '') = 'true' AS legacy FROM students WHERE id = $1`, [String(studentId || '')]);
    if (!st) throw httpError(404, "O'quvchi topilmadi");
    const { rows: orders } = await pool.query('SELECT id, part, state, amount, given_at, given_by FROM book_orders WHERE student_id = $1', [st.id]);
    const parts = TS.BOOK_PARTS.map(p => {
        const o = orders.find(x => x.part === p.id);
        return { id: p.id, label: p.label, state: o ? o.state : 'tolanmagan', orderId: o?.id || null,
            givenAt: o?.given_at || null, givenBy: o?.given_by || '' };
    });
    const flowGiven = parts.filter(p => p.state === 'berildi');
    const ready = parts.find(p => p.state === 'qabul') || null;
    const open = parts.find(p => ['menejerda', 'topshirildi', 'qabul'].includes(p.state)) || null;
    const legacy = st.legacy && !flowGiven.length;
    return { studentId: st.id, parts, given: flowGiven.length > 0 || legacy, givenParts: flowGiven.map(p => p.id),
        lastGiven: flowGiven[flowGiven.length - 1] || null, legacy, open,
        canGive: CASHIER_ROLES.includes(key) && Boolean(ready), giveOrderId: CASHIER_ROLES.includes(key) && ready ? ready.orderId : null };
}

// Ro'yxatlar uchun: oqimda kamida bitta qism berilgan o'quvchilar
async function givenSet(client, ids) {
    if (!ids.length) return new Set();
    const { rows: [t] } = await client.query("SELECT to_regclass('book_orders') IS NOT NULL AS ok");
    if (!t?.ok) return new Set();
    const { rows } = await client.query(`SELECT DISTINCT student_id FROM book_orders WHERE state = 'berildi' AND student_id = ANY($1::text[])`, [ids]);
    return new Set(rows.map(r => r.student_id));
}

// ROP/admin uchun eslatma: menejer pulni 3 kundan ortiq ushlab turibdi
async function reminders(pool, user) {
    const key = roleKey(user);
    if (!['admin', 'rop'].includes(key)) throw httpError(403, "Ruxsat yo'q");
    const { rows } = await pool.query(`SELECT o.id, o.manager_id, o.manager_name, o.amount, o.taken_at, o.part, s.name AS student
        FROM book_orders o JOIN students s ON s.id = o.student_id WHERE o.state = 'menejerda' AND o.taken_at < now() - interval '${TS.BOOK_HOLD_DAYS} days' ORDER BY o.taken_at`);
    const scope = key === 'rop' ? await leadBoard.scopeFor(pool, user) : { all: true };
    return { items: rows.filter(r => leadBoard.leadInScope(scope, { managerId: r.manager_id })).map(r => ({ ...r, amount: Number(r.amount),
        days: Math.floor((Date.now() - new Date(r.taken_at).getTime()) / 864e5) })) };
}

async function receipt(pool, user, orderId) {
    if (!VIEW_ROLES.includes(roleKey(user))) throw httpError(403, "Ruxsat yo'q");
    const { rows } = await pool.query('SELECT receipt FROM book_cash WHERE order_id = $1', [orderId]);
    if (!rows[0]) throw httpError(404, 'Chek topilmadi');
    return rows[0].receipt;
}

module.exports = { recordGiven, migrate, list, take, handover, accept, reject, give, reminders, receipt, forStudent, givenSet };
