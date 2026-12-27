// Telegram bot uchun CRM ma'lumotini yig'ish: sotuv, lidlar, guruhlar, to'lovlar, davomat.
//
// Hisob-kitob CRM'dagi (js/app.js) bilan BIR XIL bo'lishi shart — shu sabab summani aniqlash,
// davrlarga bo'lish va bonus chegaralari o'sha yerdagidek ko'chirilgan. Farqi: sana Toshkent
// vaqti bo'yicha olinadi (server UTC da ishlaydi), brauzerdagi mahalliy vaqt emas.

const { pool, getLeads, getHrEmployeesData, LEAD_LANGUAGES } = require('../db');
const davomat = require('./davomat');
const calc = require('./attendanceCalc');
const attendanceQuery = require('./attendanceQuery');
const paymentMethods = require('./paymentMethods');

const TZ = 'Asia/Tashkent';

// ── Sana yordamchilari (hammasi Toshkent bo'yicha) ──────────────────────────
function todayKey() {
    return davomat.localNow().date;
}

// ISO vaqt yoki 'YYYY-MM-DD' → Toshkentdagi kun
function dateKeyOf(value) {
    if (!value) return '';
    const s = String(value);
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    const d = new Date(s);
    if (Number.isNaN(d.getTime())) return '';
    return davomat.localNow(TZ, d).date;
}

// Dushanbadan boshlanadigan hafta
function weekStartKey(dayKey = todayKey()) {
    const [y, m, d] = dayKey.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    const dow = dt.getUTCDay() === 0 ? 7 : dt.getUTCDay();
    return calc.addDays(dayKey, -(dow - 1));
}

const monthKeyOf = dayKey => String(dayKey || '').slice(0, 7);
const monthStartOf = dayKey => `${monthKeyOf(dayKey)}-01`;

// 1 500 000 → «1 500 000 so'm»
function money(value) {
    const n = Math.round(Number(value) || 0);
    // ru-RU ajratgichi buzilmas boshliq (NBSP) — Telegram matnida oddiy boshliqqa almashtiriladi
    return n.toLocaleString('ru-RU').split(" ").join(" ").split(" ").join(" ") + " so'm";
}

function shortMoney(value) {
    const n = Math.round(Number(value) || 0);
    if (n >= 1000000) return `${(n / 1000000).toFixed(n % 1000000 ? 1 : 0)} mln`;
    if (n >= 1000) return `${Math.round(n / 1000)} ming`;
    return String(n);
}

// ── Sotuv: CRM bilan bir xil hisob ──────────────────────────────────────────
const MONTHLY_TARGET = 33000000;
const AVG_CHECK = 1500000;
const DAILY_TARGET = 1375000;
const WEEKLY_TARGET = DAILY_TARGET * 5;

const DAILY_BONUSES = [
    { label: 'Obed', threshold: 1800000, icon: '🍽' },
    { label: 'Obed + 30 000', threshold: 2500000, icon: '🍽' },
    { label: 'Obed + 60 000', threshold: 3000000, icon: '🍽' },
];
const MONTHLY_BONUSES = [
    { label: 'iPhone 17 Pro', threshold: 120000000, icon: '📱' },
    { label: 'MacBook', threshold: 160000000, icon: '💻' },
    { label: '$2 000 pul mukofoti', threshold: 220000000, icon: '💰' },
    { label: '2 kishilik Umra + $500', threshold: 300000000, icon: '🕋' },
];

function isPartialInProgress(lead) {
    return lead?.status === 'tolov-jarayonida'
        && lead?.paymentSurvey?.paymentType === 'partial'
        && Number(lead.paymentSurvey.paidAmount) > 0;
}

function leadAmount(lead) {
    if (isPartialInProgress(lead)) return Number(lead.paymentSurvey.paidAmount) || 0;
    const amount = lead?.paymentClosedSurvey?.actualAmount
        || lead?.paymentClosedSurvey?.totalAmount
        || lead?.paymentSurvey?.totalAmount
        || AVG_CHECK;
    return Number(amount) || AVG_CHECK;
}

function leadRankingDateKey(lead) {
    if (isPartialInProgress(lead)) return dateKeyOf(lead.paymentSurvey?.lastPaymentDate || lead.createdAt);
    return dateKeyOf(lead?.paymentClosedSurvey?.closedDate || lead?.closedDate || lead?.createdAt);
}

function inPeriod(dayKey, period, today = todayKey()) {
    if (!dayKey) return false;
    if (period === 'kunlik') return dayKey === today;
    if (period === 'haftalik') return dayKey >= weekStartKey(today) && dayKey <= today;
    return monthKeyOf(dayKey) === monthKeyOf(today);
}

// Menejerning davr bo'yicha sotuvi: yopilgan bitimlar + qisman to'lovlar (CRM reytingi kabi)
function salesOfManager(leads, managerId, period, today = todayKey()) {
    let sum = 0;
    let deals = 0;
    for (const lead of leads) {
        if (managerId !== 'all' && lead.managerId !== managerId) continue;
        const closed = lead.status === 'tolov-yopildi';
        const partial = isPartialInProgress(lead);
        if (!closed && !partial) continue;
        if (!inPeriod(leadRankingDateKey(lead), period, today)) continue;
        sum += leadAmount(lead);
        if (closed) deals += 1;
    }
    return { sum, deals };
}

// getLeads() yo'nalishlarga ajratilgan obyekt qaytaradi ({english:[], russian:[], pmt:[]}) — bitta ro'yxatga yig'amiz
async function allLeads(options = {}) {
    const buckets = await getLeads(options);
    return Array.isArray(buckets) ? buckets : Object.values(buckets || {}).flat();
}

async function readJson(key, fallback) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0]?.data ?? fallback;
}

// ROP belgilagan individual oylik reja (belgilanmagan bo'lsa — oldingi oydan ko'chadi)
async function individualPlan(managerId, monthKey = monthKeyOf(todayKey())) {
    const all = await readJson('individualSalesPlans', {});
    const own = (all && typeof all === 'object' ? all[managerId] : null) || {};
    if (own[monthKey]) return { ...own[monthKey], month: monthKey };
    if (typeof own.totalAmount === 'number' || typeof own.dealsCount === 'number') return { ...own, month: monthKey, legacy: true };
    const prior = Object.keys(own).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= monthKey).sort().pop();
    if (prior) return { ...own[prior], month: monthKey, carriedOverFrom: prior };
    return { totalAmount: 0, dealsCount: 0, month: monthKey };
}

// Sotuv menejerining shaxsiy ko'rsatkichlari
async function salesStats(managerId) {
    const today = todayKey();
    const leads = await allLeads();
    const day = salesOfManager(leads, managerId, 'kunlik', today);
    const week = salesOfManager(leads, managerId, 'haftalik', today);
    const month = salesOfManager(leads, managerId, 'oylik', today);
    const plan = await individualPlan(managerId, monthKeyOf(today));
    const planAmount = Number(plan.totalAmount) || 0;
    return {
        today: day,
        week,
        month,
        plan: { amount: planAmount, deals: Number(plan.dealsCount) || 0, month: plan.month, carriedOverFrom: plan.carriedOverFrom || '' },
        percent: planAmount > 0 ? Math.round((month.sum * 100) / planAmount) : null,
        targets: { daily: DAILY_TARGET, weekly: WEEKLY_TARGET, monthly: MONTHLY_TARGET },
        dailyBonus: DAILY_BONUSES.filter(b => day.sum >= b.threshold).pop() || null,
        nextDailyBonus: DAILY_BONUSES.find(b => day.sum < b.threshold) || null,
        monthlyBonus: MONTHLY_BONUSES.filter(b => month.sum >= b.threshold).pop() || null,
        nextMonthlyBonus: MONTHLY_BONUSES.find(b => month.sum < b.threshold) || null,
    };
}

// ── Lid vazifalari ──────────────────────────────────────────────────────────
// CRM'da «keyingi aloqa sanasi» maydoni yo'q, shu sabab vazifalar mavjud ma'lumotdan
// keltirib chiqariladi: bosqichda qancha turgani (SLA), bugungi sinov darsi va to'lov muddati.
// Chegaralar CRM'dagi LEAD_SLA_RULES bilan bir xil (daqiqada).
const SLA_MINUTES = {
    'yangi-lidlar': 30,
    'boglanishga-urinilmoqda': 120,
    boglanildi: 360,
    'malumot-berildi': 720,
    'qaror-jarayonida': 1440,
    'tolov-jarayonida': 360,
};

function slaEnteredAt(lead) {
    const value = lead.slaStageEnteredAt || lead.statusChangedAt || lead.updatedAt || lead.createdAt || lead.date;
    const t = value ? new Date(value).getTime() : NaN;
    return Number.isFinite(t) ? t : Date.now();
}

function minutesInStage(lead, nowMs = Date.now()) {
    return Math.max(0, Math.round((nowMs - slaEnteredAt(lead)) / 60000));
}

async function salesTasks(managerId) {
    const today = todayKey();
    const leads = (await allLeads({ managerId })).filter(l => !['tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'].includes(l.status));
    const nowMs = Date.now();
    const fresh = [];
    const overdue = [];
    const trials = [];
    const payments = [];
    for (const lead of leads) {
        const mins = minutesInStage(lead, nowMs);
        if (lead.status === 'yangi-lidlar') fresh.push({ lead, mins });
        const limit = SLA_MINUTES[lead.status];
        if (limit !== undefined && mins >= limit && lead.status !== 'yangi-lidlar') overdue.push({ lead, mins, limit });
        else if (lead.status === 'yangi-lidlar' && mins >= SLA_MINUTES['yangi-lidlar']) overdue.push({ lead, mins, limit });
        const trialKey = dateKeyOf(lead.trialLessonAt);
        if (trialKey === today) trials.push({ lead, at: lead.trialLessonAt });
        const dueKey = dateKeyOf(lead.paymentSurvey?.nextPaymentDate);
        if (dueKey && dueKey <= today && lead.status === 'tolov-jarayonida') payments.push({ lead, dueKey });
    }
    const byAge = (a, b) => b.mins - a.mins;
    return {
        total: leads.length,
        fresh: fresh.sort(byAge),
        overdue: overdue.sort(byAge),
        trials,
        payments,
    };
}

// ── ROP: bo'lim ko'rinishi ──────────────────────────────────────────────────
function isQualityLead(lead, today = todayKey()) {
    if (lead.status === 'tolov-jarayonida' || lead.status === 'tolov-yopildi') return true;
    if (lead.status === 'sifatsiz-lidlar') return false;
    if (lead.status === 'boglanishga-urinilmoqda') {
        const created = dateKeyOf(lead.createdAt || lead.date);
        if (created && calc.daysBetween(created, today) < 4) return false;
    }
    return true;
}

async function ropOverview() {
    const today = todayKey();
    const [leads, employees] = await Promise.all([allLeads(), getHrEmployeesData()]);
    const managers = (Array.isArray(employees) ? employees : [])
        .filter(e => e && e.status !== 'inactive' && ['sotuv-menejeri', 'rop'].includes(e.role))
        .map(e => {
            const day = salesOfManager(leads, e.id, 'kunlik', today);
            const month = salesOfManager(leads, e.id, 'oylik', today);
            const open = leads.filter(l => l.managerId === e.id && !['tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'].includes(l.status)).length;
            return { id: e.id, name: e.name || e.id, role: e.role, today: day, month, open };
        })
        .sort((a, b) => b.today.sum - a.today.sum || b.month.sum - a.month.sum);

    const todayLeads = leads.filter(l => dateKeyOf(l.createdAt || l.date) === today);
    const quality = todayLeads.filter(l => isQualityLead(l, today)).length;
    const dept = salesOfManager(leads, 'all', 'kunlik', today);
    const deptMonth = salesOfManager(leads, 'all', 'oylik', today);
    const plan = await readJson('salesPlan', {});
    const planAmount = Number(plan?.totalAmount) || MONTHLY_TARGET;

    return {
        today: dept,
        month: deptMonth,
        planAmount,
        percent: planAmount > 0 ? Math.round((deptMonth.sum * 100) / planAmount) : null,
        managers,
        flow: {
            total: todayLeads.length,
            quality,
            qualityPercent: todayLeads.length ? Math.round((quality * 100) / todayLeads.length) : null,
            unassigned: todayLeads.filter(l => !l.managerId).length,
            byLang: LEAD_LANGUAGES.map(lang => ({ lang, count: todayLeads.filter(l => l.language === lang).length })),
        },
    };
}

// ── Davomat (bo'lim yoki hamma) ─────────────────────────────────────────────
async function attendanceToday(deptKey = null) {
    const { settings, staff, dataSince } = await attendanceQuery.loadContext();
    const now = davomat.localNow();
    const list = deptKey ? staff.filter(s => s.deptKey === deptKey) : staff;
    const ids = list.map(s => s.trackId).filter(Boolean);
    const grouped = attendanceQuery.groupMarks(await attendanceQuery.loadMarks(now.date, now.date, ids));
    const rows = list.map(s => ({
        employee: s,
        summary: attendanceQuery.daySummary(s, grouped, now.date, now, settings.dedupeSeconds, dataSince),
    }));
    return { date: now.date, rows, board: calc.summarizeBoard(rows.map(r => r.summary)) };
}

// ── O'qituvchi: guruhlar va dars jadvali ────────────────────────────────────
// Guruh kunlari: «toq» — dushanba/chorshanba/juma, «juft» — seshanba/payshanba/shanba.
const ODD_DAYS = [1, 3, 5];
const EVEN_DAYS = [2, 4, 6];
const WEEKDAY_NAMES = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];

function groupDays(days) {
    return days === 'juft' ? EVEN_DAYS : ODD_DAYS;
}

function groupDaysText(days) {
    return days === 'juft' ? 'Se · Pa · Sha' : 'Du · Chor · Ju';
}

async function teacherGroups(employeeId) {
    const [english, pmt] = await Promise.all([readJson('englishGroups', []), readJson('pmtGroups', [])]);
    const out = [];
    for (const g of Array.isArray(english) ? english : []) {
        if (String(g.teacherId || '') !== String(employeeId)) continue;
        out.push({ name: `A${g.number}`, kind: 'Ingliz tili', days: g.days, timeStart: g.timeStart, timeEnd: g.timeEnd });
    }
    for (const g of Array.isArray(pmt) ? pmt : []) {
        const mine = String(g.englishTeacherId || '') === String(employeeId) || String(g.mathTeacherId || '') === String(employeeId);
        if (!mine) continue;
        out.push({
            name: `PMT-${g.number}`, kind: String(g.mathTeacherId || '') === String(employeeId) ? 'PMT (matematika)' : 'PMT (ingliz tili)',
            days: g.days, timeStart: g.timeStart, timeEnd: g.timeEnd,
        });
    }
    return out.sort((a, b) => String(a.timeStart).localeCompare(String(b.timeStart)));
}

async function teacherStudents(employeeId) {
    const { rows } = await pool.query(`
        SELECT id, name, group_name, subject, lesson_day_of_week, lesson_time, extra_data
        FROM students s WHERE (teacher_id = $1 OR assistant_teacher_id = $1) AND NOT ${require('./staffDemo').staffDemoSql('s')} ORDER BY name
    `, [employeeId]);
    return rows;
}

function weekdayOfKey(dayKey) {
    return calc.weekdayOf(dayKey);   // 1 — dushanba … 7 — yakshanba
}

// Bugungi darslar: guruhlar + shu ustozga biriktirilgan o'quvchilarning shaxsiy darslari
async function teacherDay(employeeId, dayKey = todayKey()) {
    const dow = require('./holidays').isHoliday(dayKey) ? 0 : weekdayOfKey(dayKey); // 0 — dam olish kuni: dars yo'q
    const [groups, students] = await Promise.all([teacherGroups(employeeId), teacherStudents(employeeId)]);
    const todayGroups = groups.filter(g => groupDays(g.days).includes(dow));
    const personal = students.filter(s => Number(s.lesson_day_of_week) === dow && s.lesson_time);
    const marked = await attendanceMarkedToday(employeeId, dayKey, students.map(s => s.id));
    return { date: dayKey, weekday: WEEKDAY_NAMES[weekdayOfKey(dayKey)], groups, todayGroups, personal, students, marked };
}

// Shu kunda davomat belgilanganmi (main_attendance / assistant_attendance)
async function attendanceMarkedToday(employeeId, dayKey, studentIds) {
    if (!studentIds.length) return { marked: 0, total: 0 };
    const attKey = `${monthKeyOf(dayKey)}_${employeeId}`;
    const day = String(Number(dayKey.slice(8, 10)));
    const { rows } = await pool.query(`
        SELECT COUNT(*)::int AS n FROM (
            SELECT student_id FROM main_attendance WHERE att_key = $1 AND day = $2 AND student_id = ANY($3::text[])
            UNION
            SELECT student_id FROM assistant_attendance WHERE att_key = $1 AND day = $2 AND student_id = ANY($3::text[])
        ) t
    `, [attKey, day, studentIds]);
    return { marked: rows[0]?.n || 0, total: studentIds.length };
}

// ── Qabulxona: bugungi akademik holat ───────────────────────────────────────
async function academicToday(dayKey = todayKey()) {
    const dow = require('./holidays').isHoliday(dayKey) ? 0 : weekdayOfKey(dayKey);
    const { rows: groups } = await pool.query(`
        SELECT g.id, g.data,
               (SELECT COUNT(*)::int FROM study_group_members m WHERE m.group_id = g.id AND m.status = 'active') AS members,
               (SELECT COUNT(DISTINCT a.student_id)::int FROM study_attendance a WHERE a.group_id = g.id AND a.date = $1::date) AS marked
          FROM study_groups g
         WHERE g.deleted_at IS NULL AND COALESCE((g.data->>'archived')::boolean, false) = false
    `, [dayKey]).catch(() => ({ rows: [] }));
    const today = groups.filter(g => Array.isArray(g.data?.weekdays) && g.data.weekdays.map(Number).includes(dow));
    const teacherIds = [...new Set(today.map(g => g.data?.teacherId).filter(Boolean))];
    const { rows: teachers } = teacherIds.length
        ? await pool.query('SELECT id, name FROM hr_employees WHERE id = ANY($1)', [teacherIds])
        : { rows: [] };
    const { rows: bk } = await pool.query(
        `SELECT status, COUNT(*)::int AS n FROM assistant_bookings WHERE date = $1::date AND status <> 'cancelled' GROUP BY status`, [dayKey])
        .catch(() => ({ rows: [] }));
    const count = st => bk.find(r => r.status === st)?.n || 0;
    return {
        date: dayKey,
        groups: today.map(g => ({
            name: g.data?.name || '', timeStart: g.data?.timeStart || '',
            teacher: teachers.find(t => t.id === g.data?.teacherId)?.name || '',
            members: g.members, marked: g.marked,
        })).sort((x, y) => x.timeStart.localeCompare(y.timeStart)),
        assistant: { total: bk.reduce((n, r) => n + r.n, 0), booked: count('booked'), done: count('done'), missed: count('missed') },
    };
}

// ── O'quvchi ────────────────────────────────────────────────────────────────
async function studentOverview(studentId) {
    const { rows } = await pool.query('SELECT * FROM students WHERE id = $1', [studentId]);
    const s = rows[0];
    if (!s) return null;
    const extra = (s.extra_data && typeof s.extra_data === 'object') ? s.extra_data : {};
    let teacherName = '';
    if (s.teacher_id) {
        const t = await pool.query('SELECT name FROM teachers WHERE id = $1', [s.teacher_id]);
        teacherName = t.rows[0]?.name || '';
        if (!teacherName) {
            const e = await pool.query('SELECT name FROM hr_employees WHERE id = $1', [s.teacher_id]);
            teacherName = e.rows[0]?.name || '';
        }
    }
    const today = todayKey();
    const attKey = `${monthKeyOf(today)}_${s.teacher_id || ''}`;
    const att = await pool.query(`
        SELECT present, COUNT(*)::int AS n FROM (
            SELECT present FROM main_attendance WHERE att_key = $1 AND student_id = $2
            UNION ALL
            SELECT present FROM assistant_attendance WHERE att_key = $1 AND student_id = $2
        ) t GROUP BY present
    `, [attKey, studentId]);
    const present = att.rows.find(r => r.present === true)?.n || 0;
    const absent = att.rows.find(r => r.present === false)?.n || 0;
    return {
        student: { id: s.id, name: s.name, group: s.group_name || '', subject: s.subject || '', teacherName },
        lesson: {
            weekday: Number(s.lesson_day_of_week) ? WEEKDAY_NAMES[Number(s.lesson_day_of_week)] : '',
            time: s.lesson_time || '', duration: s.lesson_duration || '',
            telegramGroupLink: extra.telegramGroupLink || '',
        },
        payment: {
            paid: Number(extra.paidAmount) || 0,
            debt: Number(extra.debtAmount) || 0,
            dueDate: extra.paymentDueDate || '',
            lastPaymentDate: extra.lastPaymentDate || '',
            startDate: extra.startDate || '',
        },
        attendance: { month: monthKeyOf(today), present, absent },
    };
}

// ── Rahbariyat: bugungi qisqa yakun ─────────────────────────────────────────
async function adminToday() {
    const today = todayKey();
    const [leads, attendance] = await Promise.all([allLeads(), attendanceToday()]);
    const closedToday = leads.filter(l => l.status === 'tolov-yopildi' && leadRankingDateKey(l) === today);
    const partialToday = leads.filter(l => isPartialInProgress(l) && leadRankingDateKey(l) === today);
    const cash = [...closedToday, ...partialToday].reduce((sum, l) => sum + leadAmount(l), 0);
    const todayLeads = leads.filter(l => dateKeyOf(l.createdAt || l.date) === today);
    const quality = todayLeads.filter(l => isQualityLead(l, today)).length;
    const byDirection = {};
    for (const l of closedToday) {
        const dir = l.englishDirection?.direction || l.language || '—';
        byDirection[dir] = (byDirection[dir] || 0) + leadAmount(l);
    }
    // 6-bosqich: pul qaysi usulda tushgani (naqd/karta/Payme/Click/bank)
    const byMethod = paymentMethods.sumByMethod([...closedToday, ...partialToday].map(l => ({ lead: l, amount: leadAmount(l) })));
    const students = await pool.query("SELECT COUNT(*)::int AS n FROM students WHERE (extra_data->>'startDate') = $1", [today]);
    return {
        date: today,
        cash: { sum: cash, deals: closedToday.length, partial: partialToday.length, byDirection, byMethod },
        leads: { total: todayLeads.length, quality, qualityPercent: todayLeads.length ? Math.round((quality * 100) / todayLeads.length) : null, unassigned: todayLeads.filter(l => !l.managerId).length },
        attendance: attendance.board,
        attendanceRows: attendance.rows,
        newStudents: students.rows[0]?.n || 0,
    };
}

module.exports = {
    TZ,
    allLeads,
    academicToday,
    MONTHLY_TARGET,
    AVG_CHECK,
    DAILY_TARGET,
    WEEKLY_TARGET,
    DAILY_BONUSES,
    MONTHLY_BONUSES,
    WEEKDAY_NAMES,
    todayKey,
    dateKeyOf,
    weekStartKey,
    monthKeyOf,
    monthStartOf,
    money,
    shortMoney,
    isPartialInProgress,
    leadAmount,
    leadRankingDateKey,
    inPeriod,
    salesOfManager,
    individualPlan,
    salesStats,
    minutesInStage,
    salesTasks,
    isQualityLead,
    ropOverview,
    attendanceToday,
    groupDays,
    groupDaysText,
    teacherGroups,
    teacherStudents,
    teacherDay,
    attendanceMarkedToday,
    studentOverview,
    adminToday,
    readJson,
};
