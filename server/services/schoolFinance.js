'use strict';
const calc = require('./schoolFinanceCalc');
const { projectCharges } = require('./schoolFinanceProjection');
const FINANCE_ROLES = ['admin', 'rop', 'boshliq', 'sales_manager'];
const error = (message, status = 400) => Object.assign(new Error(message), { status });

function parseFinanceQuery(raw, directory) {
    const allowed = ['key', 'classKey', 'studentId', 'leadId', 'paymentPage', 'courseId', 'q', 'debt', 'dateFrom', 'dateTo', 'page', 'pageSize'];
    if (Object.keys(raw).some(k => !allowed.includes(k)) || Object.values(raw).some(v => typeof v !== 'string')) throw error("Filtr noto'g'ri");
    const key = raw.key || '', parsed = directory.parseSchoolKey(key);
    if (!parsed || key.length > 256) throw error('Maktabni tanlang');
    const classKey = String(raw.classKey || '').normalize('NFC').toUpperCase();
    if (classKey && classKey !== '?' && !/^(?:[1-9]|10|11)-(?:\p{L}{1,3}|\?)$/u.test(classKey)) throw error('Sinf noto\'g\'ri');
    const integer = (value, fallback, max) => {
        if (value === undefined) return fallback;
        if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > max) throw error('Sahifa hajmi yoki raqami noto\'g\'ri');
        return Number(value);
    };
    const dateFrom = raw.dateFrom || '', dateTo = raw.dateTo || '';
    if ((dateFrom && calc.dateKey(dateFrom) !== dateFrom) || (dateTo && calc.dateKey(dateTo) !== dateTo) || (dateFrom && dateTo && dateFrom > dateTo)) throw error('Sana oralig\'i noto\'g\'ri');
    if ((raw.leadId || '').length > 100 || (raw.studentId || '').length > 100 || (raw.q || '').length > 100 || (raw.courseId || '').length > 100 || !['all', 'due', 'clear'].includes(raw.debt || 'all')) throw error('Qidiruv yoki filtr noto\'g\'ri');
    return { key, classKey, studentId: raw.studentId || '', leadId: raw.leadId || '', paymentPage: integer(raw.paymentPage, 1, 100000), courseId: raw.courseId || '', q: (raw.q || '').trim(), debt: raw.debt || 'all', dateFrom, dateTo,
        page: integer(raw.page, 1, 100000), pageSize: integer(raw.pageSize, 25, 50), region: parsed.region };
}

async function loadSnapshot(client, user, filter, groups) {
    let managerId = null;
    if (user.role === 'sales_manager') {
        const { rows } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
        managerId = rows[0]?.manager_id;
        if (!managerId) throw error('Sotuv menejeri profiliga bog\'lanmagan', 403);
    }
    // Scope is applied before any totals, course names, receipt records or pagination.
    const { rows } = await client.query(`
        SELECT s.id, s.name, s.phone, s.subject, s.group_name,
          jsonb_build_object('leadRef',s.extra_data->'leadRef','debtAmount',s.extra_data->'debtAmount',
            'paymentDueDate',s.extra_data->'paymentDueDate','isStaffDemo',s.extra_data->'isStaffDemo',
            'demoForEmployeeId',s.extra_data->'demoForEmployeeId','isTrial',s.extra_data->'isTrial') AS student_extra,
          l.id AS lead_id, l.name AS lead_name, l.phone AS lead_phone, l.language, l.status, l.manager_id,
          jsonb_build_object('pmtInfo',l.extra_data->'pmtInfo','paymentSurvey',l.extra_data->'paymentSurvey',
            'paymentClosedSurvey',l.extra_data->'paymentClosedSurvey','englishDirection',l.extra_data->'englishDirection',
            'englishPayment',l.extra_data->'englishPayment') AS lead_extra
        FROM students s JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id'
        WHERE l.deleted_at IS NULL AND l.extra_data->'pmtInfo'->>'region' = $1
          AND ($2::text IS NULL OR l.manager_id = $2)`, [filter.region, managerId]);
    const students = rows.map(r => ({ ...r.student_extra, id: r.id, name: r.name, phone: r.phone || '', subject: r.subject, group: r.group_name }));
    const leads = [...new Map(rows.map(r => [r.lead_id, { ...r.lead_extra, id: r.lead_id, name: r.lead_name,
        phone: r.lead_phone, language: r.language, status: r.status, managerId: r.manager_id }])).values()];
    const ids = students.map(s => s.id);
    const { rows: settingsRows } = await client.query("SELECT key,data FROM json_data WHERE key = ANY($1::text[])", [['studySettings', 'cashFlow']]);
    const settings = groups.normalizeSettings(settingsRows.find(r => r.key === 'studySettings')?.data || {});
    const cashFlow = settingsRows.find(r => r.key === 'cashFlow')?.data;
    const refunds = (Array.isArray(cashFlow) ? cashFlow : []).filter(t => t.type === 'chiqim'
        && t.purpose === 'Pul qaytarish (Refund)' && (ids.includes(t.studentId) || leads.some(l => l.id === t.leadId)))
        .map(t => ({ id: t.id, studentId: t.studentId, leadId: t.leadId, amount: t.amount, date: t.date, receiptUrl: t.receiptUrl }));
    const { rows: [tables] } = await client.query("SELECT to_regclass('study_ledger') AS ledger, to_regclass('study_group_members') AS members, to_regclass('study_groups') AS groups");
    const ledgerRows = tables?.ledger && ids.length ? (await client.query(`SELECT id::text,student_id,group_id,member_id,kind,amount::text,period_index,date::text,
        method,voided_at,to_jsonb(study_ledger)->>'receipt_url' AS receipt_url,to_jsonb(study_ledger)->>'source_ref' AS source_ref
        FROM study_ledger WHERE student_id = ANY($1::text[])`, [ids])).rows : [];
    const memberRows = tables?.members && ids.length ? (await client.query('SELECT id,student_id,group_id,status,start_date::text,end_date::text,data FROM study_group_members WHERE student_id = ANY($1::text[])', [ids])).rows : [];
    const groupIds = [...new Set([...ledgerRows, ...memberRows].map(r => r.group_id).filter(Boolean))];
    const groupRows = tables?.groups && groupIds.length ? (await client.query('SELECT id,data,deleted_at FROM study_groups WHERE id = ANY($1::text[])', [groupIds])).rows : [];
    const legacyRows = ids.length ? (await client.query('SELECT id,student_id,paid,date FROM payments WHERE student_id = ANY($1::text[])', [ids])).rows : [];
    return { students, leads, courses: settings.courses, settings, refunds,
        ledger: ledgerRows.map(r => ({ id: r.id, studentId: r.student_id, groupId: r.group_id, memberId: r.member_id, kind: r.kind,
            amount: Number(r.amount), periodIndex: r.period_index, date: r.date, method: r.method, voided: !!r.voided_at, receiptUrl: r.receipt_url, sourceRef: r.source_ref })),
        members: memberRows.map(r => ({ id: r.id, studentId: r.student_id, groupId: r.group_id, status: r.status, startDate: r.start_date, endDate: r.end_date, data: r.data || {} })),
        groups: groupRows.map(r => ({ ...r.data, id: r.id, deletedAt: r.deleted_at })),
        legacyPayments: legacyRows.map(r => ({ id: r.id, studentId: r.student_id, paid: r.paid, date: r.date })) };
}

async function getSchoolFinance({ pool, directory, groups }, user, raw, now = new Date()) {
    if (!FINANCE_ROLES.includes(user?.role)) throw error('Maktab moliyasiga ruxsat yo\'q', 403);
    const filter = parseFinanceQuery(raw, directory);
    const client = await pool.connect();
    try {
        await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        await client.query("SET LOCAL statement_timeout = '10s'");
        const snapshot = await loadSnapshot(client, user, filter, groups);
        const projected = projectCharges(snapshot, groups, calc.dateKey(now));
        const result = calc.calculateSchoolFinance(projected, filter, now);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { FINANCE_ROLES, parseFinanceQuery, loadSnapshot, getSchoolFinance };
