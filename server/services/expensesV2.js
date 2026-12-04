// D-F5: Xarajatlar — Postgres jadvali + kommunal va doimiy xarajatlar (oy bo'yicha avtomatik qatorlar)
const kom = require('./kommunalV2');

const CATS = ['ijara', 'kommunal', 'reklama', 'kitob', 'ofis', 'boshqa'];
const SOURCES = ['Kassa (naqd)', 'Bank', 'Karta'];
const isMonth = m => /^\d{4}-\d{2}$/.test(String(m || ''));
const bad = (msg, status = 400) => Object.assign(new Error(msg), { status });

let ready = null;
function ensure(pool) {
    if (!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS expenses (
        id BIGSERIAL PRIMARY KEY, date DATE NOT NULL, category TEXT NOT NULL, amount BIGINT NOT NULL CHECK (amount > 0),
        source TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '', by_name TEXT NOT NULL DEFAULT '', by_id TEXT NOT NULL DEFAULT '',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ)`).then(() => pool.query('CREATE INDEX IF NOT EXISTS expenses_date ON expenses (date) WHERE deleted_at IS NULL'))
        .then(() => pool.query("ALTER TABLE expenses ADD COLUMN IF NOT EXISTS receipt_url TEXT NOT NULL DEFAULT ''")).catch(e => { ready = null; throw e; });
    return ready;
}
function guard(user) { if (!kom.canEdit(user)) throw bad("Xarajatlarni faqat rahbar yoki boshqaruvchi koʻradi", 403); }

// Avtomatik qatorlar: doimiy xarajatlar (ijara, Paynet, kanstovar) va hisoblagichdan kommunal — oy oxiri sanasi bilan
async function autoRows(pool, month) {
    const s = await kom.getSettings(pool, month);
    const c = kom.compute(month, await kom.readingsAll(pool), s);
    const date = `${month}-${String(kom.lastDay(month)).padStart(2, '0')}`;
    const cat = id => (id === 'ijara' ? 'ijara' : 'ofis');
    const rows = s.fixed.filter(f => Number(f.amount) > 0).map(f => ({ id: `auto:${f.id}`, auto: true, date, category: cat(f.id), amount: Math.round(Number(f.amount)), source: 'Bank', note: `${f.label} (doimiy)`, by: 'Avtomatik' }));
    if (c.kommunal != null) rows.push({ id: 'auto:kommunal', auto: true, date, category: 'kommunal', amount: c.kommunal, source: 'Bank', note: 'Kommunal (svet + suv, hisoblagichdan)', by: 'Avtomatik' });
    return rows;
}

async function list(pool, user, month) {
    guard(user); await ensure(pool);
    if (!isMonth(month)) throw bad("Oy notoʻgʻri");
    const { rows } = await pool.query(`SELECT id, to_char(date,'YYYY-MM-DD') AS date, category, amount, source, note, by_name, receipt_url FROM expenses
        WHERE deleted_at IS NULL AND to_char(date,'YYYY-MM') = $1 ORDER BY date DESC, id DESC`, [month]);
    const manual = rows.map(r => ({ id: String(r.id), auto: false, date: r.date, category: r.category, amount: Number(r.amount), source: r.source, note: r.note, by: r.by_name, receiptUrl: r.receipt_url || '' }));
    const items = [...manual, ...(await autoRows(pool, month))];
    const totals = Object.fromEntries(CATS.map(k => [k, items.filter(i => i.category === k).reduce((a, i) => a + i.amount, 0)]));
    return { month, items, totals, total: items.reduce((a, i) => a + i.amount, 0), categories: CATS, sources: SOURCES };
}

async function add(pool, user, body, actor) {
    guard(user); await ensure(pool);
    const amount = Math.round(Number(body?.amount));
    const date = String(body?.date || '').slice(0, 10);
    if (!Number.isSafeInteger(amount) || amount <= 0) throw bad("Summa notoʻgʻri");
    if (!CATS.includes(body?.category)) throw bad("Kategoriya notoʻgʻri");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw bad("Sana notoʻgʻri");
    const source = SOURCES.includes(body?.source) ? body.source : '';
    const { rows: [r] } = await pool.query(`INSERT INTO expenses (date, category, amount, source, note, by_name, by_id, receipt_url) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [date, body.category, amount, source, String(body?.note || '').slice(0, 300), String(actor || user.name || '').slice(0, 120), String(user.id || ''),
            /^\/uploads\/[\w./-]+$/.test(String(body?.receiptUrl || '')) ? body.receiptUrl : '']);
    return { ok: true, id: String(r.id) };
}

async function remove(pool, user, id) {
    guard(user); await ensure(pool);
    if (!/^\d+$/.test(String(id))) throw bad("Avtomatik qator oʻchirilmaydi — kommunal sahifasida oʻzgartiring");
    const r = await pool.query('UPDATE expenses SET deleted_at = now() WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (!r.rowCount) throw bad('Topilmadi', 404);
    return { ok: true };
}

module.exports = { CATS, SOURCES, ensure, list, add, remove, autoRows };
