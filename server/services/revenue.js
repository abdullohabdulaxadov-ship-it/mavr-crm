// Tushum — YAGONA manba (D-F0 Umumiy, D-F1 Kassa, D-F4 Tushumlar, D-F6 Hisobot, J-RecCash).
// Ikki jadval birlashtiriladi: study_ledger (o'quvchi kassasi, kind='payment') va eski kassa jadvali `payments`
// (paid > 0). Qaytarilgan (voided) yozuvlar hisoblanmaydi. Sof foyda: tushum − (xarajatlar + maoshlar).
const sg = require('./studyGroups');

// Usullar (Abdulloh, 2026-12-13): faqat Naqd, Karta, Bank — Click/Payme/Uzum = Karta; 2+6 (Yonda, subsidiya) bank orqali = Bank
const METHOD = { naqd: 'Naqd', cash: 'Naqd', karta: 'Karta', card: 'Karta', terminal: 'Karta', humo: 'Karta', uzcard: 'Karta', click: 'Karta', payme: 'Karta', uzum: 'Karta', yonda: 'Bank', bank: 'Bank', transfer: 'Bank', subsidy: 'Bank', subsidiya: 'Bank' };
const COURSE = c => /2\+6|twosix|2-6/i.test(c) ? '2+6' : /pmt/i.test(c) ? 'PMT' : /eng|ingliz/i.test(c) ? 'Ingliz tili' : (c || '—');
// Til: guruh nomidan (A… ingliz, D… nemis, K… koreys, PMT…) yoki kurs id'sidan
const LANG = (g, c) => { const n = String(g || '').trim(); const k = String(c || '').toLowerCase();
    if (/^pmt/i.test(n) || /pmt/.test(k)) return 'pmt'; if (/^d\s*-?\d/i.test(n) || /german|nemis/.test(k)) return 'german';
    if (/^k\s*-?\d/i.test(n) || /korean|koreys/.test(k)) return 'korean'; return 'english'; };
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
        pool.query(`SELECT l.id, l.amount, l.method, l.note, to_char(l.date, 'YYYY-MM-DD') AS d, l.created_at, l.created_by, s.name AS student_name, l.student_id,
                           g.data->>'name' AS group_name, COALESCE(g.data->>'courseId', g.data->>'course', s.subject, '') AS course, u.name AS by_name,
                           CASE WHEN ld.extra_data->>'twoSixCategory' IN ('2+6', 'kasblar', 'ilm-fan') OR ld.extra_data->>'program' = '2+6' OR s.extra_data->>'program' = '2+6'
                                OR s.extra_data->>'twoSix' = 'true' THEN true ELSE false END AS two_six,
                           COALESCE(NULLIF(hm.name, ''), NULLIF(sm.name, ''), '') AS manager_name,
                           (SELECT COUNT(*) FROM study_ledger p2 WHERE p2.student_id = l.student_id AND p2.kind = 'payment' AND p2.voided_at IS NULL
                              AND (p2.date < l.date OR (p2.date = l.date AND p2.id <= l.id)))::int AS ordinal
                      FROM study_ledger l LEFT JOIN students s ON s.id = l.student_id LEFT JOIN study_groups g ON g.id = l.group_id
                      LEFT JOIN leads ld ON ld.id = s.extra_data->'leadRef'->>'id'
                      LEFT JOIN hr_employees hm ON hm.id = COALESCE(ld.manager_id, NULLIF(s.extra_data->>'managerId', ''))
                      LEFT JOIN sales_managers sm ON sm.id = COALESCE(ld.manager_id, NULLIF(s.extra_data->>'managerId', ''))
                      LEFT JOIN LATERAL (SELECT name FROM users WHERE id = l.created_by OR LOWER(email) = LOWER(l.created_by) ORDER BY (id = l.created_by) DESC LIMIT 1) u ON TRUE
                     WHERE l.kind = 'payment' AND l.voided_at IS NULL AND l.date BETWEEN $1::date AND $2::date`, [start, end]),
        pool.query(`SELECT p.id, p.paid, p.date, s.name AS student_name, COALESCE(s.subject, '') AS course
                      FROM payments p LEFT JOIN students s ON s.id = p.student_id
                     WHERE COALESCE(p.paid, 0) > 0 AND p.date ~ '^\\d{4}-\\d{2}-\\d{2}' AND substr(p.date, 1, 10) BETWEEN $1 AND $2`, [start, end]).catch(() => ({ rows: [] })),
    ]);
    const items = [
        ...led.rows.map(r => ({ id: String(r.id), source: 'ledger', date: r.d, at: r.created_at, studentName: r.student_name || '—', group: r.group_name || '',
            course: COURSE(String(r.course || '')), methodRaw: r.method || '', method: r.two_six && !/naqd|cash|karta|card|click|payme|uzum/i.test(r.method || '') ? 'Bank' : methodLabel(r.method), amount: Number(r.amount) || 0, note: r.note || '', by: cashierName(r.by_name, r.created_by),
            studentId: r.student_id || '', twoSix: !!r.two_six, lang: LANG(r.group_name, r.course), ordinal: r.ordinal || 1,
            // Oy: 2+6 — o'quvchining nechanchi to'lovi (1–2 Yonda, 3+ subsidiya); naqd — «Oylik». Sotuv menejeri faqat 2+6 ning 1–2-oyida
            oy: r.two_six ? `${r.ordinal || 1}-oy` : 'Oylik', subsidy: !!r.two_six && (r.ordinal || 1) >= 3,
            manager: r.two_six && (r.ordinal || 1) <= 2 ? (r.manager_name || '') : '' })),
        ...old.rows.map(r => ({ id: 'k:' + r.id, source: 'kassa', date: String(r.date).slice(0, 10), at: null, studentName: r.student_name || '—', group: '',
            course: COURSE(String(r.course || '')), methodRaw: 'naqd', method: 'Naqd', amount: Number(r.paid) || 0, note: '', by: '',
            studentId: '', twoSix: false, lang: LANG('', r.course), ordinal: 1, oy: 'Oylik', subsidy: false, manager: '' })),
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
    // Yangi Moliya (2026-12-21): usul (Naqd/Karta/Bank) va til bo'yicha yig'indilar
    const byMethod = { Naqd: 0, Karta: 0, Bank: 0 }; const byLang = {};
    items.forEach(x => { byMethod[x.method] = (byMethod[x.method] || 0) + x.amount;
        const L = (byLang[x.lang] ||= { total: 0, naqd: 0, karta: 0, yonda: 0, subsidy: 0 }); L.total += x.amount;
        if (x.twoSix) L[x.subsidy ? 'subsidy' : 'yonda'] += x.amount; else L[x.method === 'Karta' ? 'karta' : 'naqd'] += x.amount; });
    return { month: mm, items, total: items.reduce((a, x) => a + x.amount, 0), methods, byMethod, byLang };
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
