// Tushum — YAGONA manba (D-F0 Umumiy, D-F1 Kassa, D-F4 Tushumlar, D-F6 Hisobot, J-RecCash).
// Ikki jadval birlashtiriladi: study_ledger (o'quvchi kassasi, kind='payment') va eski kassa jadvali `payments`
// (paid > 0). Qaytarilgan (voided) yozuvlar hisoblanmaydi. Sof foyda: tushum − (xarajatlar + maoshlar).
const sg = require('./studyGroups');

const METHOD = { naqd: 'Naqd', cash: 'Naqd', karta: 'Karta', card: 'Karta', terminal: 'Karta', humo: 'Karta', uzcard: 'Karta', click: 'Click', payme: 'Payme', uzum: 'Uzum', yonda: 'Yonda (2+6)', bank: 'Bank', transfer: "O'tkazma" };
const COURSE = c => /2\+6|twosix|2-6/i.test(c) ? '2+6' : /pmt/i.test(c) ? 'PMT' : /eng|ingliz/i.test(c) ? 'Ingliz tili' : (c || '—');
const methodLabel = m => METHOD[String(m || '').toLowerCase()] || (m || 'Naqd');
// Usul guruhi (Kirim usullari kartasi)
function methodGroup(m) {
    const s = String(m || '').toLowerCase();
    if (!s || /naqd|cash/.test(s)) return 'naqd';
    if (/karta|card|terminal|humo|uzcard/.test(s)) return 'karta';
    if (/click|payme|uzum/.test(s)) return 'online';
    if (/yonda/.test(s)) return 'yonda';
    if (/subsid|davlat/.test(s)) return 'subsidy';
    return 'other';
}

// D-F1 «Kassir»: created_by → foydalanuvchi ismi (id yoki login bo'yicha). Topilmasa — matnli belgi
// (masalan «2+6 jadvalidan import»), lekin texnik id (uuid/u_xxx) ko'rsatilmaydi.
function cashierName(name, createdBy) {
    if (name) return String(name);
    const c = String(createdBy || '').trim();
    if (!c || /^[0-9a-f-]{20,}$/i.test(c) || /^[a-z0-9_.@+-]+$/i.test(c) && !/\s/.test(c)) return '';
    return c;
}

// [start, end] oralig'idagi barcha to'lovlar (yangi → eski)
async function payments(pool, start, end) {
    const [led, old] = await Promise.all([
        pool.query(`SELECT l.id, l.amount, l.method, l.note, to_char(l.date, 'YYYY-MM-DD') AS d, l.created_at, l.created_by, s.name AS student_name,
                           g.data->>'name' AS group_name, COALESCE(g.data->>'courseId', g.data->>'course', s.subject, '') AS course, u.name AS by_name
                      FROM study_ledger l LEFT JOIN students s ON s.id = l.student_id LEFT JOIN study_groups g ON g.id = l.group_id
                      LEFT JOIN LATERAL (SELECT name FROM users WHERE id = l.created_by OR LOWER(email) = LOWER(l.created_by) ORDER BY (id = l.created_by) DESC LIMIT 1) u ON TRUE
                     WHERE l.kind = 'payment' AND l.voided_at IS NULL AND l.date BETWEEN $1::date AND $2::date`, [start, end]),
        pool.query(`SELECT p.id, p.paid, p.date, s.name AS student_name, COALESCE(s.subject, '') AS course
                      FROM payments p LEFT JOIN students s ON s.id = p.student_id
                     WHERE COALESCE(p.paid, 0) > 0 AND p.date ~ '^\\d{4}-\\d{2}-\\d{2}' AND substr(p.date, 1, 10) BETWEEN $1 AND $2`, [start, end]).catch(() => ({ rows: [] })),
    ]);
    const items = [
        ...led.rows.map(r => ({ id: String(r.id), source: 'ledger', date: r.d, at: r.created_at, studentName: r.student_name || '—', group: r.group_name || '',
            course: COURSE(String(r.course || '')), methodRaw: r.method || '', method: methodLabel(r.method), amount: Number(r.amount) || 0, note: r.note || '', by: cashierName(r.by_name, r.created_by) })),
        ...old.rows.map(r => ({ id: 'k:' + r.id, source: 'kassa', date: String(r.date).slice(0, 10), at: null, studentName: r.student_name || '—', group: '',
            course: COURSE(String(r.course || '')), methodRaw: 'naqd', method: 'Naqd', amount: Number(r.paid) || 0, note: '', by: '' })),
    ];
    items.sort((a, b) => (b.date + (b.at ? new Date(b.at).toISOString() : '')).localeCompare(a.date + (a.at ? new Date(a.at).toISOString() : '')));
    return items;
}

async function month(pool, m) {
    const mm = /^\d{4}-\d{2}$/.test(String(m || '')) ? m : sg.todayTashkent().slice(0, 7);
    const { start, end } = sg.monthBounds(mm);
    const items = await payments(pool, start, end);
    const methods = { naqd: 0, karta: 0, online: 0, yonda: 0, subsidy: 0, other: 0 };
    items.forEach(x => { methods[methodGroup(x.methodRaw)] += x.amount; });
    return { month: mm, items, total: items.reduce((a, x) => a + x.amount, 0), methods };
}

async function day(pool, d) {
    const items = await payments(pool, d, d);
    return { date: d, items, total: items.reduce((a, x) => a + x.amount, 0) };
}

// Oy yakuni: tushum, xarajat (xarajatlar jadvali + avtomatik ijara/kommunal + maoshlar), sof foyda
async function summary(pool, user, mm) {
    const inc = await month(pool, mm);
    const exp = await require('./expensesV2').list(pool, user, inc.month).catch(() => null);
    const sal = await require('./salaryV2').compute(pool, inc.month).catch(() => null);
    // Rahbar qarori: rahbar/boshqaruvchi maoshi faqat asosiy admin uchun hisobga ko'rinadi (boshqalarga — ularsiz)
    const SV2 = require('./salaryV2');
    const salRows = sal ? SV2.maskTopPay(user, sal.rows).filter(r => !r.hidden) : [];
    const salaryHidden = !!sal && salRows.length < sal.rows.length;
    const salary = salRows.reduce((a, r) => a + (Number(r.net ?? r.gross) || 0), 0);
    const t = exp?.totals || {};
    const expense = (exp?.total || 0) + salary;
    return { month: inc.month, income: inc.total, count: inc.items.length, methods: inc.methods,
        expenses: { salary, ijara: t.ijara || 0, kommunal: t.kommunal || 0, reklama: t.reklama || 0, kitob: t.kitob || 0, ofis: t.ofis || 0, boshqa: t.boshqa || 0, total: expense },
        profit: inc.total - expense, ...(salaryHidden ? { salaryNote: 'rahbariyat maoshisiz' } : {}), hasData: inc.items.length > 0 || expense > 0 };
}

module.exports = { cashierName, payments, month, day, summary, methodGroup, COURSE, METHOD };
