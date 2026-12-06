// Analitika — YAGONA server hisobi: Desktop D-N1 (Sotuv va marketing · Ta'lim · Moliya · Xodimlar) va
// Jamoa App J-AnSales / J-AnAcad / J-AnStaff / J-AnFin / J-Analytics (Hisobotlar) shu yerdan oladi — ikkala ilovada bir xil raqam.
// Og'ir hisob SQL'da; mijozga butun state yuborilmaydi. Qo'lda ko'rsatkich kiritish olib tashlangan (kanvas J-ManualMetric):
// manbasi yo'q ko'rsatkich null qaytadi (ekranda «—» / «Kiritilmagan» / «Ma'lumot yo'q» — kanvas matni).
const leadBoard = require('./leadBoard');
const ROLE_MENU = require('../../js/roleMenu');
const COURSE_IDS = new Set(require('../../js/leadStagesV2').COURSES.map(c => c.id).filter(Boolean));

const err = (status, message, code) => Object.assign(new Error(message), { status, code });
// Kim ko'radi: faqat rahbariyat kaliti (admin, boshliq, boshqaruvchi). Qabulxona administratori (realRole administrator) — yo'q;
// ROP, sotuv, ustoz, HR, targetolog va boshqalar — 403 (kanvas «ROLLAR»: ROP / Administrator — Analitika yopiq)
const canView = user => ROLE_MENU.roleKeyOf(user) === 'admin' && user?.realRole !== 'administrator';

const PERIODS = new Set(['day', 'week', 'month', 'quarter']);
const MONTHLY_TARGET = 33000000; // server/services/botData.js bilan bir xil (salesPlan.totalAmount bo'lmasa)
const REFUND = 'Pul qaytarish (Refund)';

// Toshkent sanasi
const todayTk = () => new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 10);
function range(period) {
    const to = todayTk();
    const [y, m, d] = to.split('-').map(Number);
    const p = PERIODS.has(period) ? period : 'month';
    let from = to;
    if (p === 'week') { const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay() || 7; from = new Date(Date.UTC(y, m - 1, d - dow + 1)).toISOString().slice(0, 10); }
    else if (p === 'month') from = `${to.slice(0, 7)}-01`;
    else if (p === 'quarter') from = `${y}-${String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0')}-01`;
    return { period: p, from, to };
}
const courseOf = q => (COURSE_IDS.has(String(q.course || '')) ? String(q.course) : '');
const pct1 = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
const inRange = (ds, r) => { const s = String(ds || '').slice(0, 10); return s >= r.from && s <= r.to; };

async function getJson(pool, key, fb) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0]?.data ?? fb;
}
const arr = v => (Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : []));

// ── Indekslar (sahifa < 1 s) ────────────────────────────────────────────────
async function migrate(pool) {
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_created_live_idx ON leads (created_at) WHERE deleted_at IS NULL`);
    await pool.query(`CREATE INDEX IF NOT EXISTS study_attendance_date_idx ON study_attendance (date)`);
    // LINKED_SQL (funnel, D-S5 ham): «o'quvchi kartasi shu lidga bog'langan» — har lidda o'quvchilarni skanerlamasin
    await pool.query(`CREATE INDEX IF NOT EXISTS students_leadref_idx ON students ((extra_data->'leadRef'->>'id'))`);
    await pool.query(`CREATE INDEX IF NOT EXISTS study_ledger_kind_date_idx ON study_ledger (kind, date) WHERE voided_at IS NULL`);
}

// Menejerlar samaradorligi (J-AnSales): lid · yopilgan (to'lov qilgan o'quvchi) · o'quvchi.
// Lid×o'quvchi skanerlamaslik uchun: o'quvchilarning leadRef id va telefon (9 raqam) to'plamlari BIR MARTA olinadi,
// keyin «= ANY(...)» (natija LINKED_SQL / funnel closedSum qoidasi bilan bir xil).
async function managersOf(pool, W, params) {
    const sets = async paidOnly => {
        const { rows: [x] } = await pool.query(`SELECT COALESCE(array_agg(DISTINCT s.extra_data->'leadRef'->>'id') FILTER (WHERE s.extra_data->'leadRef'->>'id' IS NOT NULL), '{}') AS ids,
                COALESCE(array_agg(DISTINCT mavr_phone9(s.phone)) FILTER (WHERE length(mavr_phone9(s.phone)) = 9), '{}') AS phones
              FROM students s ${paidOnly ? `WHERE EXISTS (SELECT 1 FROM study_ledger x WHERE x.student_id = s.id AND x.kind = 'payment' AND x.voided_at IS NULL)` : ''}`);
        return x;
    };
    const [all, paid] = await Promise.all([sets(false), sets(true)]);
    const p = [...params, all.ids, all.phones, paid.ids, paid.phones]; const n = params.length;
    const ph = `(CASE WHEN length(mavr_phone9(leads.phone)) = 9 THEN mavr_phone9(leads.phone) END)`;
    const { rows } = await pool.query(`SELECT COALESCE(NULLIF(leads.manager_id, ''), '-') AS mid, COUNT(*)::int AS leads,
            COUNT(*) FILTER (WHERE leads.stage = 'aylandi' OR leads.id = ANY($${n + 1}) OR ${ph} = ANY($${n + 2}))::int AS won,
            COUNT(*) FILTER (WHERE leads.id = ANY($${n + 3}) OR ${ph} = ANY($${n + 4}))::int AS closed
          FROM leads WHERE ${W} GROUP BY 1`, p);
    return rows;
}

// ── Sotuv va marketing ─────────────────────────────────────────────────────
// Jami lid, konversiya, yopilgan summa, kanallar, rad sabablari — D-S5 Statistika bilan BITTA funksiya (leadBoard.funnel)
async function sales(pool, user, q = {}) {
    const r = range(q.period); const course = courseOf(q);
    const f = await leadBoard.funnel(pool, user, { course, from: r.from, to: r.to, sourcesLimit: '6' });
    const { params, where } = leadBoard.buildFilters({ course, from: r.from, to: r.to }, { all: true });
    const W = where.join(' AND ');
    const [fc, mg] = await Promise.all([
        // Birinchi aloqa tezligi: lid CRM'ga tushgandan «Yangi» bosqichidan birinchi chiqishigacha (lead_audit), eski firstContactAt ham
        // (audit bir marta guruhlanadi — har lid uchun alohida subso'rov emas; audit lid yaratilgandan keyin, shuning uchun created_at >= from)
        pool.query(`WITH l AS (SELECT id, created_at, extra_data->>'firstContactAt' AS fca FROM leads WHERE ${W}),
                a AS (SELECT a.lead_id, MIN(a.created_at) AS fc FROM lead_audit a JOIN l ON l.id = a.lead_id
                       WHERE a.action = 'updated' AND a.created_at >= $${params.length + 1}::date
                         AND a.snapshot->'before'->>'stage' = 'yangi' AND COALESCE(a.snapshot->'after'->>'stage', 'yangi') <> 'yangi' GROUP BY 1),
                t AS (SELECT l.created_at, COALESCE(CASE WHEN l.fca ~ '^\\d{12,14}$' THEN to_timestamp(l.fca::bigint / 1000.0) END, a.fc) AS fc
                      FROM l LEFT JOIN a ON a.lead_id = l.id)
              SELECT COUNT(*)::int AS n, AVG(EXTRACT(EPOCH FROM (fc - created_at)) / 60) AS avg FROM t WHERE fc IS NOT NULL AND fc >= created_at`, [...params, r.from]),
        managersOf(pool, W, params),
    ]);
    const nm = await pool.query(`SELECT id, name FROM hr_employees WHERE COALESCE(name, '') <> '' UNION ALL SELECT id, name FROM sales_managers WHERE COALESCE(name, '') <> ''`);
    const names = Object.fromEntries(nm.rows.map(x => [x.id, x.name])); // sales_managers ustun (oxirida), bo'lmasa HR xodimi
    const managers = mg.filter(x => x.mid !== '-').map(x => ({ id: x.mid, name: names[x.mid] || "Noma'lum menejer", leads: x.leads, closed: x.closed, won: x.won }))
        .sort((a, b) => b.won - a.won || b.closed - a.closed || b.leads - a.leads);
    return {
        ...r, course,
        total: f.total, won: f.won, conversion: f.conversion, closedSum: f.closedSum,
        firstContactMin: fc.rows[0].n ? Math.round(Number(fc.rows[0].avg)) : null, firstContactN: fc.rows[0].n,
        sources: f.sources, reasons: f.dropped.reasons, steps: f.steps, managers,
    };
}

// ── Ta'lim (Student Success) ────────────────────────────────────────────────
// Davomat — yangi guruh davomati (study_attendance): keldi/kechikdi = keldi; sababli hisobga kirmaydi.
// Ketganlar — muzlatilgan yoki guruhdan chiqarilgan (o'tkazish va guruh o'chirilishi emas) a'zoliklar.
const LEFT_SQL = `(m.status = 'frozen' OR (m.status = 'archived' AND NOT (m.data ? 'transferTo')
    AND COALESCE(m.data->'removal'->>'reason', '') NOT IN ('Guruh o''chirildi', 'Boshqa guruhga o''tkazildi')))`;
const LEFT_DATE = `COALESCE(CASE WHEN m.status = 'frozen' THEN NULLIF(m.data->'freeze'->>'from', '')::date END, m.end_date, m.updated_at::date)`;
// O'tkazilgan (transferTo) yoki guruhi o'chirilgan a'zolik — churn ham emas, bazaga ham kirmaydi (o'quvchi boshqa a'zolikda davom etadi)
const MOVED_SQL = `(m.status = 'archived' AND (m.data ? 'transferTo' OR COALESCE(m.data->'removal'->>'reason', '') IN ('Guruh o''chirildi', 'Boshqa guruhga o''tkazildi')))`;
const NOT_DEMO = `COALESCE(s.extra_data->>'isStaffDemo', '') <> 'true'`;
function groupFilter(course, params) {
    if (!course) return 'TRUE';
    params.push('c-' + course); return `g.data->>'courseId' = $${params.length}`;
}
async function attendance(pool, r, course) {
    const p = [r.from, r.to]; const gf = groupFilter(course, p);
    const { rows: [a] } = await pool.query(`SELECT COUNT(*) FILTER (WHERE a.status IN ('present', 'late'))::int AS pr,
            COUNT(*) FILTER (WHERE a.status IN ('present', 'late', 'absent'))::int AS tot,
            COUNT(*) FILTER (WHERE a.status = 'absent')::int AS ab,
            COUNT(DISTINCT (a.group_id, a.date))::int AS lessons
        FROM study_attendance a JOIN study_groups g ON g.id = a.group_id JOIN students s ON s.id = a.student_id
        WHERE a.date BETWEEN $1 AND $2 AND ${gf} AND ${NOT_DEMO}`, p);
    return { present: a.pr, total: a.tot, absent: a.ab, lessons: a.lessons, rate: pct1(a.pr, a.tot) };
}
async function churn(pool, r, course) {
    const p = [r.from, r.to]; const gf = groupFilter(course, p);
    const { rows: [c] } = await pool.query(`SELECT
            COUNT(*) FILTER (WHERE ${LEFT_SQL} AND ${LEFT_DATE} BETWEEN $1 AND $2)::int AS left,
            COUNT(*) FILTER (WHERE COALESCE(m.start_date, m.created_at::date) <= $2 AND (m.status = 'active' OR ${LEFT_DATE} >= $1)
                AND NOT ${MOVED_SQL})::int AS base
        FROM study_group_members m JOIN study_groups g ON g.id = m.group_id JOIN students s ON s.id = m.student_id
        WHERE ${gf} AND ${NOT_DEMO}`, p);
    return { left: c.left, base: c.base, rate: c.base ? pct1(c.left, c.base) : null };
}
async function acad(pool, user, q = {}) {
    const r = range(q.period); const course = courseOf(q);
    const p2 = [r.from, r.to]; const gf2 = groupFilter(course, p2);
    const p3 = []; const gf3 = groupFilter(course, p3);
    const [att, ch, risk, weeks] = await Promise.all([
        attendance(pool, r, course), churn(pool, r, course),
        // Surunkali dars qoldirayotganlar: oxirgi 3 ta belgilangan darsdan keldi < 50% (faol a'zolar)
        pool.query(`WITH x AS (SELECT a.student_id, a.status, ROW_NUMBER() OVER (PARTITION BY a.student_id ORDER BY a.date DESC) AS rn
                FROM study_attendance a JOIN study_groups g ON g.id = a.group_id
                JOIN study_group_members m ON m.group_id = a.group_id AND m.student_id = a.student_id AND m.status = 'active'
                WHERE a.status IN ('present', 'late', 'absent') AND ${gf3})
            SELECT s.name, COUNT(*)::int AS t, COUNT(*) FILTER (WHERE x.status IN ('present', 'late'))::int AS p
              FROM x JOIN students s ON s.id = x.student_id WHERE x.rn <= 3 AND ${NOT_DEMO}
             GROUP BY s.id, s.name HAVING COUNT(*) >= 3 AND COUNT(*) FILTER (WHERE x.status IN ('present', 'late')) * 2 < COUNT(*)
             ORDER BY 3, 1 LIMIT 12`, p3),
        // Churn — qaysi haftada: shu davrda ketganlar, guruhga kirganidan necha hafta o'tib
        pool.query(`SELECT GREATEST(1, CEIL((${LEFT_DATE} - COALESCE(m.start_date, m.created_at::date) + 1) / 7.0))::int AS w, COUNT(*)::int AS n
              FROM study_group_members m JOIN study_groups g ON g.id = m.group_id JOIN students s ON s.id = m.student_id
             WHERE ${LEFT_SQL} AND ${LEFT_DATE} BETWEEN $1 AND $2 AND ${gf2} AND ${NOT_DEMO} GROUP BY 1`, p2),
    ]);
    const wk = [['1-2 hafta', 0], ['3-4 hafta', 0], ['5-8 hafta', 0], ['9+ hafta', 0]];
    weeks.rows.forEach(({ w, n }) => { wk[w <= 2 ? 0 : w <= 4 ? 1 : w <= 8 ? 2 : 3][1] += n; });
    return {
        ...r, course,
        // Manbasi yo'q (Student App vazifa/video/level ma'lumoti CRM'ga kelmaydi, qo'lda kiritish olib tashlangan)
        homework: null, videoRetention: null, levelUp: null,
        attendance: att, churn: ch,
        atRisk: risk.rows.map(x => ({ name: x.name, rate: Math.round(x.p / x.t * 100), present: x.p, total: x.t })),
        churnWeeks: wk.map(([label, count]) => ({ label, count })),
    };
}

// ── Xodimlar ───────────────────────────────────────────────────────────────
// Bo'lim: hr_employees.department bo'lmasa — lavozimdan (Akademik / Sotuv / ...)
function deptOf(e) {
    if (String(e.department || '').trim()) return String(e.department).trim();
    const r = String(e.role || '').toLowerCase();
    if (/oqituvchi|teacher|yordamchi|head-of-teachers/.test(r)) return 'Akademik';
    if (/sotuv|rop|sales/.test(r)) return 'Sotuv';
    if (/target|marketolog/.test(r)) return 'Marketing';
    if (/^hr/.test(r)) return 'HR';
    if (/admin|boshliq|boshqaruvchi|rahbar|direktor|qabulxona/.test(r)) return 'Boshqaruv';
    if (/tozalovchi/.test(r)) return 'Xizmat';
    return 'Boshqa';
}
async function staff(pool, user, q = {}) {
    const r = range(q.period);
    const [{ rows: emps }, tr] = await Promise.all([
        pool.query(`SELECT id, name, role, department, status, COALESCE(NULLIF(join_date, ''), NULLIF(start_date, '')) AS jd FROM hr_employees`),
        // Teacher Retention Rate: ustoz guruhlaridagi a'zoliklar — hozir faol / jami (o'tkazilganlar va o'chirilgan guruh hisobga olinmaydi)
        pool.query(`SELECT g.data->>'teacherId' AS tid, COUNT(*)::int AS t, COUNT(*) FILTER (WHERE m.status = 'active')::int AS a
              FROM study_group_members m JOIN study_groups g ON g.id = m.group_id JOIN students s ON s.id = m.student_id
             WHERE COALESCE(g.data->>'teacherId', '') <> '' AND ${NOT_DEMO}
               AND NOT (m.status = 'archived' AND (m.data ? 'transferTo' OR COALESCE(m.data->'removal'->>'reason', '') IN ('Guruh o''chirildi', 'Boshqa guruhga o''tkazildi')))
             GROUP BY 1`),
    ]);
    const dep = {};
    emps.forEach(e => { const d = deptOf(e); dep[d] ||= { t: 0, i: 0 }; dep[d].t++; if (e.status === 'inactive') dep[d].i++; });
    const departments = Object.entries(dep).map(([name, s]) => ({ name, total: s.t, inactive: s.i, rate: pct1(s.i, s.t) })).sort((a, b) => b.rate - a.rate || b.total - a.total);
    const tt = emps.length, ti = emps.filter(e => e.status === 'inactive').length;
    const now = Date.parse(r.to + 'T00:00:00Z');
    const days = emps.filter(e => e.status !== 'inactive' && /^\d{4}-\d{2}-\d{2}/.test(e.jd || '')).map(e => (now - Date.parse(String(e.jd).slice(0, 10) + 'T00:00:00Z')) / 864e5).filter(v => v >= 0);
    const tnames = Object.fromEntries([...emps.map(e => [e.id, e.name]), ...(await pool.query('SELECT id, name FROM teachers')).rows.map(t => [t.id, t.name])].reverse());
    const teachers = tr.rows.map(x => ({ id: x.tid, name: tnames[x.tid] || x.tid, total: x.t, active: x.a, rate: pct1(x.a, x.t) })).sort((a, b) => b.rate - a.rate || b.total - a.total);
    return {
        ...r,
        // Ketish sanasi saqlanmaydi — turnover davrga bog'liq emas (hozirgi nofaol / jami xodim)
        turnover: pct1(ti, tt), staffTotal: tt, staffInactive: ti,
        tenureMonths: days.length ? Math.round(days.reduce((a, b) => a + b, 0) / days.length / 30 * 10) / 10 : null,
        departments, teachers,
        roles: Object.entries(emps.filter(e => e.status !== 'inactive').reduce((o, e) => { const k = ROLE_MENU.hrRoleLabel(e.role); o[k] = (o[k] || 0) + 1; return o; }, {}))
            .map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
    };
}

// ── Moliya ─────────────────────────────────────────────────────────────────
// Kanvas J-AnFin: «Eski to'lov va Cash Flow yozuvlari asosida» — LTV, birinchi/takroriy xarid, refund eski payments + cashFlow'dan.
// CAC: reklama sarfi (D-M1 kunlik sarf, $) / o'quvchiga aylangan target lidlar — Marketing bilan bir xil ta'rif.
// ROMI: sarf $ da, tushum so'mda — kurs yo'q, hisoblanmaydi (null).
async function adSpend(pool, r) {
    const all = await getJson(pool, 'targetDailyAdSpend', {});
    let s = 0;
    Object.values(all && typeof all === 'object' ? all : {}).forEach(m => Object.entries(m && typeof m === 'object' ? m : {}).forEach(([d, v]) => { if (inRange(d, r)) s += Number(v?.budget) || 0; }));
    return Math.round(s * 100) / 100;
}
// Pul harakatlari — YAGONA manba (Moliya va ROP hisoboti bir xil): eski yozuvlar (payments, cashFlow) + yangi guruh kassasi (study_ledger)
const PAYS_SQL = `SELECT student_id, paid::bigint AS amt, left(date, 10)::date AS d FROM payments
        WHERE COALESCE(student_id, '') <> '' AND COALESCE(paid, 0) > 0 AND date ~ '^\\d{4}-\\d{2}-\\d{2}'
    UNION ALL SELECT student_id, amount, date FROM study_ledger WHERE kind = 'payment' AND voided_at IS NULL AND amount > 0`;
async function moneyIn(pool, r) {
    const [{ rows: [x] }, { rows: [lr] }, cfRaw] = await Promise.all([
        // Birinchi xarid — o'quvchining eng birinchi to'lovi shu davrga tushgan; takroriy — davrdagi qolgan to'lovlar
        pool.query(`WITH p AS (${PAYS_SQL}), o AS (SELECT amt, d, ROW_NUMBER() OVER (PARTITION BY student_id ORDER BY d) AS rn FROM p)
            SELECT COALESCE(SUM(amt) FILTER (WHERE rn = 1), 0)::bigint AS first, COALESCE(SUM(amt) FILTER (WHERE rn > 1), 0)::bigint AS repeat,
                   COUNT(*)::int AS n FROM o WHERE d BETWEEN $1 AND $2`, [r.from, r.to]),
        pool.query(`SELECT COUNT(*)::int AS n, COALESCE(SUM(amount), 0)::bigint AS s FROM study_ledger
            WHERE kind = 'refund' AND voided_at IS NULL AND date BETWEEN $1 AND $2`, [r.from, r.to]),
        getJson(pool, 'cashFlow', []),
    ]);
    const cf = arr(cfRaw);
    const cfRef = cf.filter(t => t?.type === 'chiqim' && t.purpose === REFUND && inRange(t.date, r));
    const cfSales = cf.filter(t => t?.type === 'kirim' && ['sotuv', 'ichki-sotuv'].includes(t.category) && inRange(t.date, r)).length;
    const refund = { count: lr.n + cfRef.length, sum: Number(lr.s) + cfRef.reduce((a, t) => a + (Number(t.amount) || 0), 0) };
    const sales = x.n + cfSales;
    return { first: Number(x.first), repeat: Number(x.repeat), refund, refundRate: sales ? pct1(refund.count, sales) : null };
}
async function fin(pool, user, q = {}) {
    const r = range(q.period);
    const [ltv, m, spend, tw] = await Promise.all([
        // LTV (eski): eski to'lovlar jadvali bo'yicha o'quvchi boshiga jami (kanvas yorlig'i)
        pool.query(`SELECT AVG(t)::bigint AS v FROM (SELECT SUM(paid) AS t FROM payments WHERE COALESCE(student_id, '') <> '' GROUP BY student_id HAVING SUM(paid) > 0) z`),
        moneyIn(pool, r),
        adSpend(pool, r),
        leadBoard.funnel(pool, user, { course: '', from: r.from, to: r.to, kind: 'target' }).catch(() => null),
    ]);
    return {
        ...r,
        ltv: Number(ltv.rows[0].v) || 0,
        cac: spend && tw?.won ? Math.round(spend / tw.won * 100) / 100 : null, cacCurrency: 'USD', adSpend: spend,
        romi: null,
        refundRate: m.refundRate,
        firstPurchase: m.first, repeatPurchase: m.repeat,
        refund: m.refund,
    };
}

// ── Hisobotlar (Jamoa J-Analytics): rol × davr ──────────────────────────────
// Faqat avtomatik manbali ko'rsatkichlar qiymat oladi; qolganlari (telefoniya, qo'lda bo'lganlar) — null («—»).
const REPORT_ROLES = ['sotuv-menejeri', 'rop', 'marketolog', 'oqituvchi', 'yordamchi', 'akademik-rahbar', 'bosh-nazoratchi', 'hr-menejer', 'boshqaruvchi', 'qabulxona', 'tozalovchi'];
const M = (label, value, kind = 'n') => ({ label, value, kind });
async function planAmount(pool) { const p = await getJson(pool, 'salesPlan', {}); return Number(p?.totalAmount) || MONTHLY_TARGET; }
async function reports(pool, user, q = {}) {
    const role = REPORT_ROLES.includes(q.role) ? q.role : 'sotuv-menejeri';
    const period = ['day', 'week', 'month'].includes(q.period) ? q.period : 'day';
    const r = range(period);
    const out = { ...r, role, items: [], leaderboard: null, roles: null };
    const mPlan = await planAmount(pool);
    const plan = period === 'month' ? mPlan : period === 'week' ? mPlan / 24 * 5 : mPlan / 24; // eski CRM: kunlik = oylik / 24, haftalik = 5 kun
    if (role === 'sotuv-menejeri' || role === 'rop') {
        const s = await sales(pool, user, { period });
        if (role === 'sotuv-menejeri') {
            if (period === 'day') out.items = [M('Kunlik yopilgan sotuv summasi', s.closedSum, 'som'), M("Bajarilgan qo'ng'iroqlar soni", null), M('Gaplashilgan daqiqalar', null), M("Yangi lidlar bilan bog'lanish tezligi", s.firstContactMin, 'min')];
            else if (period === 'week') out.items = [M('Shaxsiy rejaning bajarilishi', plan ? Math.round(s.closedSum / plan * 100) : null, 'pct0'), M('Voronka konversiyasi', s.conversion ?? 0, 'pct')];
            else out.items = [M('Jami olib kelingan sof tushum', s.closedSum, 'som'), M('Oylik shaxsiy KPI yakuni', plan ? Math.round(s.closedSum / plan * 100) : null, 'pct0')];
        } else if (period === 'day') {
            const per = s.managers.map(m => m.leads); const top = s.reasons[0];
            out.items = [M('Jami sotuv summasi (Fakt)', s.closedSum, 'som'), M('Kunlik reja (Plan)', Math.round(plan), 'som'), M('Lidlar taqsimlanishi (max/min)', per.length ? `${Math.max(...per)} / ${Math.min(...per)}` : '0 / 0', 't'), M("Eng ko'p uchragan rad sababi", top ? `${top.reason} (${top.count})` : "Yo'q", 't')];
        } else if (period === 'week') {
            out.leaderboard = s.managers.map(m => ({ name: m.name, value: m.won })).sort((a, b) => b.value - a.value);
            let bn = null, worst = 101;
            for (let i = 1; i < s.steps.length; i++) if (s.steps[i - 1].count > 0) { const x = s.steps[i].count / s.steps[i - 1].count * 100; if (x < worst) { worst = x; bn = s.steps[i].label; } }
            out.items = [M('Voronkadagi tiqilib qolgan bosqich', bn ? `${bn} (${worst.toFixed(0)}%)` : null, 't')];
        } else {
            const { refund: rf } = await moneyIn(pool, r);
            const day = Number(r.to.slice(8)); const [y, m] = r.to.split('-').map(Number); const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
            out.items = [M('Oylik reja yakuni', plan ? Math.round(s.closedSum / plan * 100) : null, 'pct0'), M('Refund summasi', rf.sum, 'som'), M('Kelgusi oy uchun prognoz', Math.round(s.closedSum / Math.max(1, day) * dim), 'som')];
        }
    } else if (role === 'marketolog') {
        const [s, spend] = await Promise.all([sales(pool, user, { period }), adSpend(pool, r)]);
        if (period === 'day') out.items = [M('Sarflangan reklama budjeti', spend, 'usd'), M('Jami lidlar soni', s.total), M('Bitta lidning tannarxi (CPL)', s.total && spend ? Math.round(spend / s.total * 100) / 100 : null, 'usd')];
        else if (period === 'week') {
            const tl = s.sources.filter(x => /target|reklama|ads/i.test(x.source)).reduce((a, x) => a + x.count, 0);
            out.items = [M('Jami lidlar (davr fakti)', s.total), M('"Maqsadli" arizalar foizi', pct1(tl, s.total) ?? 0, 'pct')];
        } else { const f = await fin(pool, user, { period }); out.items = [M('CAC', f.cac, 'usd'), M('ROMI', f.romi, 'pct')]; }
    } else if (role === 'oqituvchi') {
        const a = await attendance(pool, r, '');
        if (period === 'day') out.items = [M("O'tilgan (belgilangan) darslar soni", a.lessons), M('Davomat (Attendance Rate)', a.rate, 'pct'), M("O'quvchilar bergan kunlik reyting", null)];
        else if (period === 'week') out.items = [M('Umumiy faollik koeffitsiyenti', a.rate, 'pct'), M("Syllabus bo'yicha ketish", null), M('Oraliq nazorat (Quiz) natijasi', null)];
        else { const c = await churn(pool, r, ''); out.items = [M("O'quvchilarni saqlab qolish (Retention)", c.rate == null ? null : Math.round((100 - c.rate) * 10) / 10, 'pct'), M("Maosh uchun o'tilgan darslar soni", a.lessons)]; }
    } else if (role === 'yordamchi') {
        out.items = (period === 'day' ? ['Tekshirilgan uy vazifalari soni', 'Tekshirish tezligi (SLA)', 'Chatlardagi faollik'] : period === 'week' ? ['"Xavfli guruh" o\'quvchilari soni', 'Haftalik vazifa topshirish foizi'] : ["Oylik o'rtacha topshirish koeffitsiyenti", 'Kurator CSAT']).map(l => M(l, null));
    } else if (role === 'akademik-rahbar') {
        const a = await attendance(pool, r, '');
        if (period === 'day') out.items = [M('Umumiy davomat', a.rate, 'pct'), M('Qolib ketgan darslar', a.absent), M('Kechikayotgan uy vazifalari', null)];
        else if (period === 'week') out.items = [M('Umumiy faollik koeffitsiyenti', a.rate, 'pct'), M('Akademik muammoli keyslar', null)];
        else { const c = await churn(pool, r, ''); out.items = [M('Churn Rate', c.rate, 'pct'), M('Level Up qilgan talabalar', null), M('Akademik tarkib KPI (davomat asosida)', a.rate, 'pct')]; }
    } else if (role === 'bosh-nazoratchi') {
        out.items = (period === 'day' ? ["Eshitilgan audio-qo'ng'iroqlar", 'Kuratorlar fikrlarining sifati', 'Tizim xatolari'] : period === 'week' ? ['Qoidabuzarliklar', 'Sifat Indeksi (Quality Score)'] : ["Xizmat ko'rsatish sifati", "Jarima/rag'batlantirish soni"]).map(l => M(l, null));
    } else if (role === 'hr-menejer') {
        if (period === 'day') out.items = [M("Ko'rib chiqilgan rezyumelar", null), M('Suhbatlar soni', null)];
        else if (period === 'week') out.items = [M('Ochiq vakansiyalar', null), M('Yangi xodimlar adaptatsiyasi', null)];
        else { const s = await staff(pool, user, { period }); out.items = [M("Xodimlar qo'nimdorligi (Turnover)", s.turnover ?? 0, 'pct'), M('Kelgusi oy rekruting rejasi', null)]; out.roles = s.roles; }
    }
    // boshqaruvchi / qabulxona / tozalovchi — kanvasda ko'rsatkich belgilanmagan: items bo'sh
    return out;
}

const TABS = { sales, acad, staff, fin };
// Sessiya vaqt zonasi doim Toshkent: «$from::date», «created_at::date», LEFT_DATE va funnel filtrlari server/baza TZ'iga
// (Railway — UTC) bog'liq bo'lmasin. Asosiy pool sozlamasi bilan alohida kichik pool (ulanish parametri TimeZone) —
// so'rovlar parallel qoladi (bitta ulanishda navbatga tushmaydi), asosiy pool sessiyalariga tegilmaydi.
let tkPool = null;
function tashkentPool(pool) {
    if (!pool?.options?.connectionString || typeof pool.query !== 'function') return pool; // testdagi soxta pool
    if (!tkPool) {
        const { Pool } = require('pg');
        tkPool = new Pool({ ...pool.options, max: 6, options: '-c TimeZone=Asia/Tashkent' });
        tkPool.on('error', e => console.error('[analytics] pool:', e.message));
    }
    return tkPool;
}
const inTashkent = (pool, fn) => fn(tashkentPool(pool));
async function summary(pool, user, q = {}) {
    if (!canView(user)) throw err(403, "Analitikaga ruxsat yo'q", 'ANALYTICS_FORBIDDEN');
    if (!Object.hasOwn(TABS, String(q.tab))) throw err(400, "Bo'lim noto'g'ri");
    return inTashkent(pool, p => TABS[q.tab](p, user, q));
}
async function report(pool, user, q = {}) {
    if (!canView(user)) throw err(403, "Analitikaga ruxsat yo'q", 'ANALYTICS_FORBIDDEN');
    return inTashkent(pool, p => reports(p, user, q));
}

module.exports = { migrate, summary, report, canView, range, deptOf, REPORT_ROLES };
