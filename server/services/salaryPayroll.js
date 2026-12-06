'use strict';
const { createHash, randomUUID } = require('node:crypto');
const calc = require('./salaryCalculator');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const approvedRole = user => ['admin', 'boshliq'].includes(user?.role) && user?.realRole !== 'administrator';
const employeeRole = role => {
    if (role === 'rop') return 'rop';
    if (role === 'sotuv-menejeri') return 'sales-manager';
    if (['oqituvchi', 'ingliz-oqituvchi', 'rus-oqituvchi', 'yordamchi', 'head-of-teachers'].includes(role)) return 'teacher';
    if (role === 'administrator') return 'reception';
    return 'other';
};
const hash = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const dateString = value => value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
const inRange = (date, start, end) => date >= start && date <= end;
const tashkentDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent',
    year: 'numeric',month: '2-digit',day: '2-digit' });
const nextDate = date => new Date(Date.parse(`${date}T00:00:00Z`) + 86400000)
    .toISOString().slice(0, 10);
function effectiveCashEntries(rows, approvedPeriods, end) {
    return rows.map(row => {
        if (!['payment', 'refund'].includes(row.kind)) return row;
        let effectiveDate = row.date;
        const postedOn = tashkentDate.format(new Date(row.created_at));
        for (const period of approvedPeriods) {
            if (inRange(effectiveDate, period.start, period.end)
                && new Date(row.created_at) > new Date(period.approved_at)) {
                const afterPeriod = nextDate(period.end);
                effectiveDate = postedOn > afterPeriod ? postedOn : afterPeriod;
            }
        }
        return { ...row, date: effectiveDate, originalDate: row.date };
    }).filter(row => row.date <= end);
}
const asAmount = value => {
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0 || n > 1_000_000_000) throw fail('Maosh summasi chegaradan oshdi', 409);
    return n;
};

// Rahbar qarori (2026-12-05): rahbar va boshqaruvchi maoshi (summa, vedomost, sozlama, qo'shimcha, tasdiq, to'lov)
// faqat asosiy admin (realRole 'admin') uchun. Boshqaruvchi ham approvedRole (admin taxallusi) bo'lgani uchun
// har bir amal xodim turiga qarab alohida tekshiriladi; aks holda 403 «Tez orada».
const TOP_SECRET = 'Tez orada';
const SV2 = () => require('./salaryV2');
const RULES = () => require('../../js/salaryRules');
const isTopEmployee = emp => SV2().HIDDEN_KINDS.has(RULES().salaryKindOf(emp));
const isTopRole = role => SV2().HIDDEN_KINDS.has(RULES().roleKind(role));
function guardTopEmployee(user, emp) {
    if (!SV2().seesTopPay(user) && isTopEmployee(emp)) throw fail(TOP_SECRET, 403);
}

// student-percent + attendanceOnly: «keldi/kechikdi» soni guruh|o'quvchi|oy bo'yicha — faqat dars kunlari (tarixli) va a'zolik davri
// (groupLessonFacts bilan bir xil qoida: memberCoversDate va muzlatilmagan). Dars kuni bo'lmagan sanadagi belgi sanalmaydi.
function presentCounts(rows, groupById, members, groups) {
    const out = new Map();
    for (const row of rows) {
        const group = groupById.get(row.group_id);
        if (!group || !groups.isLessonDate(group, row.date)) continue;
        if (!members.some(m => m.groupId === row.group_id && m.studentId === row.student_id
            && groups.memberCoversDate(m, row.date) && !groups.isFrozenOn(m, row.date))) continue;
        const key = `${row.group_id}|${row.student_id}|${row.date.slice(0, 7)}`;
        out.set(key, (out.get(key) || 0) + 1);
    }
    return out;
}

function createService({ pool, groups = require('./studyGroups'),
    ensurePenalties = () => require('./penalties').ensurePenaltyTable() }) {
    let schemaReady;
    async function ensureSchema() {
        if (!schemaReady) schemaReady = (async () => {
            await ensurePenalties();
            const c = await pool.connect();
            try {
                await c.query('BEGIN');
                await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['salary-schema']);
                await c.query(require('./salarySchema'));
                await c.query('COMMIT');
            } catch (error) { await c.query('ROLLBACK').catch(() => {}); throw error; }
            finally { c.release(); }
        })().catch(error => { schemaReady = null; throw error; });
        return schemaReady;
    }
    async function tx(write, fn) {
        await ensureSchema();
        const c = await pool.connect();
        try {
            await c.query(write ? 'BEGIN ISOLATION LEVEL SERIALIZABLE' : 'BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
            const result = await fn(c);
            await c.query('COMMIT');
            return result;
        } catch (error) { await c.query('ROLLBACK').catch(() => {}); throw error; }
        finally { c.release(); }
    }
    async function employee(c, id) {
        if (!calc.validId(id)) throw fail('Xodim ID noto‘g‘ri');
        const { rows: [row] } = await c.query('SELECT id,name,role,login,status FROM hr_employees WHERE id=$1', [id]);
        if (!row) throw fail('Xodim topilmadi', 404);
        return row;
    }
    async function ownEmployeeId(c, user) {
        if (!calc.validId(user?.id)) throw fail('CRM akkaunti topilmadi', 401);
        const { rows } = await c.query(`SELECT he.id FROM hr_employees he JOIN users u
            ON LOWER(TRIM(he.login))=LOWER(TRIM(u.email)) AND TRIM(he.login)<>''
            WHERE u.id=$1`, [user.id]);
        if (rows.length !== 1) throw fail('CRM loginiga bitta aniq HR xodimi biriktirilishi kerak', 403);
        return rows[0].id;
    }
    async function authorizedEmployee(c, employeeId, user) {
        if (!approvedRole(user) && await ownEmployeeId(c, user) !== employeeId)
            throw fail('Faqat o‘z maoshingizni ko‘ra olasiz', 403);
        return employee(c, employeeId);
    }
    async function guardTopOwner(c, user, ownerKind, ownerId) {
        if (SV2().seesTopPay(user)) return;
        if (ownerKind === 'employee') return guardTopEmployee(user, await employee(c, ownerId));
        if (isTopRole(ownerId)) throw fail(TOP_SECRET, 403);
        // Rol sozlamasi shu roldagi rahbar/boshqaruvchi maoshiga ham ta'sir qiladi (HR'da rol boshqacha yozilgan bo'lsa ham)
        const { rows } = await c.query('SELECT name,role FROM hr_employees WHERE role=$1', [ownerId]);
        if (rows.some(isTopEmployee)) throw fail(TOP_SECRET, 403);
    }
    async function latestSettings(c, emp, start, end) {
        const { rows } = await c.query(`SELECT id,owner_kind,owner_id,effective_from::text,rules,revision::text
            FROM salary_settings WHERE (owner_kind='employee' AND owner_id=$1)
                OR (owner_kind='role' AND owner_id=$2)
            ORDER BY effective_from DESC,id DESC`, [emp.id, emp.role]);
        const chosen = rows.find(row => row.owner_kind === 'employee' && row.effective_from <= start)
            || rows.find(row => row.owner_kind === 'role' && row.effective_from <= start);
        const issue = rows.some(row => row.effective_from > start && row.effective_from <= end)
            ? 'settings-change-within-period' : !chosen ? 'settings-missing' : null;
        return { chosen, issue };
    }
    async function salesManagerId(c, emp) {
        const { rows } = await c.query(`SELECT l.manager_id FROM hr_employees he
            JOIN users u ON LOWER(TRIM(u.email))=LOWER(TRIM(he.login)) AND TRIM(he.login)<>''
            JOIN user_sales_manager_links l ON l.user_id=u.id WHERE he.id=$1`, [emp.id]);
        return rows.length === 1 ? rows[0].manager_id : null;
    }
    async function refundAllocationMap(c, ledger) {
        const ids = [...new Set(ledger.filter(row => row.kind === 'refund').map(row => row.id))];
        if (!ids.length) return {};
        const { rows } = await c.query(`SELECT DISTINCT ON (refund_id) refund_id::text,allocations
            FROM salary_refund_resolutions WHERE refund_id=ANY($1::bigint[])
            ORDER BY refund_id,revision DESC`, [ids]);
        return Object.fromEntries(rows.map(row => [row.refund_id,row.allocations]));
    }
    const validLedgerId = value => typeof value === 'string' && /^\d{1,19}$/.test(value)
        && BigInt(value) > 0n && BigInt(value) <= 9223372036854775807n;
    async function refundContext(c, refundId) {
        const { rows: [refund] } = await c.query(`SELECT l.id::text,l.student_id,l.member_id,
            l.amount::text,l.date::text,l.voided_at,op.original_payment_id::text
            FROM study_ledger l JOIN study_cash_operations op
                ON op.ledger_id=l.id AND op.kind='refund'
            WHERE l.id=$1::bigint AND l.kind='refund'`, [refundId]);
        if (!refund || refund.voided_at || !refund.member_id)
            throw fail('Qaytarim topilmadi yoki bekor qilingan',404);
        const { rows: ledger } = await c.query(`SELECT l.id::text,l.student_id,l.group_id,
            l.member_id,l.kind,l.amount::text,l.period_index,l.date::text,l.voided_at,
            op.original_payment_id::text FROM study_ledger l
            LEFT JOIN study_cash_operations op ON op.ledger_id=l.id AND op.kind='refund'
            WHERE l.member_id=$1 AND l.student_id=$2
                AND (l.date<$3::date OR l.date=$3::date AND l.id<=$4::bigint)
            ORDER BY l.date,l.id`, [refund.member_id,refund.student_id,refund.date,refundId]);
        const allocations = await refundAllocationMap(c, ledger);
        delete allocations[refundId];
        const analysis = calc.allocatePayments(ledger, { refundAllocations: allocations });
        if (analysis.issue !== 'refund-charge-ambiguous'
            || analysis.review?.refundId !== refundId)
            throw fail('Avvalgi qaytarimni tekshiring yoki bu qaytarimga taqsimot kerak emas',409);
        const { rows: [current] } = await c.query(`SELECT revision,allocations
            FROM salary_refund_resolutions WHERE refund_id=$1::bigint
            ORDER BY revision DESC LIMIT 1`, [refundId]);
        return { refund, ledger, allocationMap: allocations, review: analysis.review,
            revision: current?.revision || 0, allocations: current?.allocations || [] };
    }
    async function refundReview(refundId, user) {
        if (!approvedRole(user)) throw fail('Qaytarim taqsimotini faqat rahbar ko‘radi',403);
        if (!validLedgerId(refundId)) throw fail('Qaytarim ID noto‘g‘ri');
        return tx(false, async c => {
            const context = await refundContext(c, refundId);
            return { refundId, studentId: context.refund.student_id,
                date: context.refund.date, amount: Number(context.refund.amount),
                revision: context.revision, allocations: context.allocations,
                ...context.review };
        });
    }
    async function resolveRefundReview(input, user) {
        if (!approvedRole(user)) throw fail('Qaytarim taqsimotini faqat rahbar tasdiqlaydi',403);
        const refundId = String(input?.refundId || '');
        const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
        if (!validLedgerId(refundId) || !Number.isInteger(input?.expectedRevision)
            || input.expectedRevision < 0 || !Array.isArray(input.allocations)
            || input.allocations.length < 1 || input.allocations.length > 100
            || input.allocations.some(row => !row || !validLedgerId(String(row.chargeId))
                || !Number.isSafeInteger(row.amount) || row.amount < 1)
            || reason.length < 10 || reason.length > 500)
            throw fail('Qaytarim ulushlari va sababini tekshiring');
        return tx(true, async c => {
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['study-group-writes']);
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',[`salary-refund:${refundId}`]);
            const context = await refundContext(c, refundId);
            if (context.revision !== input.expectedRevision)
                throw fail('Qaytarim taqsimoti yangilangan. Qayta oching',409);
            const { rows: [approved] } = await c.query(`SELECT p.id FROM payrolls p
                JOIN payroll_items pi ON pi.payroll_id=p.id
                WHERE $1::date BETWEEN p.date_start AND p.date_end
                    AND pi.student_id=$2 LIMIT 1`,
            [context.refund.date,context.refund.student_id]);
            if (approved) throw fail('Tasdiqlangan maosh davridagi qaytarim taqsimoti o‘zgartirilmaydi',409);
            const proposed = input.allocations.map(row => ({ chargeId: String(row.chargeId),
                amount: row.amount }));
            const result = calc.allocatePayments(context.ledger, { refundAllocations: {
                ...context.allocationMap, [refundId]: proposed,
            } });
            if (result.issue) throw fail('Qaytarim ulushi asl to‘lov va davrlarga mos kelmadi');
            const revision = context.revision + 1;
            await c.query(`INSERT INTO salary_refund_resolutions
                (id,refund_id,revision,allocations,reason,approved_by)
                VALUES($1,$2::bigint,$3,$4::jsonb,$5,$6)`,
            [randomUUID(),refundId,revision,JSON.stringify(proposed),reason,user.id]);
            return { ok: true, refundId, revision };
        });
    }
    function scopedLead(emp, rules, managerId, lead) {
        const kind = employeeRole(emp.role), scope = rules.scope;
        if (kind === 'sales-manager') return Boolean(managerId && lead.managerId === managerId);
        if (kind === 'reception') return scope.mode === 'direct-reception'
            && !lead.managerId && lead.receptionEmployeeId === emp.id
            && Boolean(lead.receptionVerifiedAt);
        if (kind !== 'rop') return false;
        if (scope.mode === 'all') return Boolean(lead.managerId);
        if (scope.mode === 'selected') return scope.managerIds.includes(lead.managerId);
        return Boolean(managerId && lead.managerId === managerId);
    }
    async function salesItems(c, emp, rules, start, end, issues, approvedPeriods) {
        const kind = employeeRole(emp.role);
        if (rules.newKpi.mode === 'off' && rules.oldKpi.mode === 'off' && !rules.fixedPlan)
            return { items: [], newStudents: 0 };
        if (!['rop', 'sales-manager', 'reception'].includes(kind)) {
            issues.push(rules.fixedPlan ? 'fixed-plan-role-invalid' : 'sales-kpi-role-invalid');
            return { items: [], newStudents: 0 };
        }
        if (kind === 'sales-manager' && rules.scope.mode !== 'own'
            || kind === 'reception' && rules.scope.mode !== 'direct-reception') {
            issues.push('sales-scope-invalid'); return { items: [], newStudents: 0 };
        }
        const managerId = await salesManagerId(c, emp);
        if ((kind === 'sales-manager' || rules.scope.mode === 'own') && !managerId) {
            issues.push('sales-manager-link-missing'); return { items: [], newStudents: 0 };
        }
        const { rows } = await c.query(`SELECT l.id::text,l.student_id,COALESCE(pa.group_id,l.group_id) AS group_id,COALESCE(pa.member_id,l.member_id) AS member_id,l.kind,
            l.amount::text,l.period_index,l.date::text,l.created_at,l.voided_at,
            op.original_payment_id::text,
            s.extra_data->'leadRef'->>'id' AS lead_id,
            lead.manager_id,lead.extra_data->>'receptionEmployeeId' AS reception_employee_id,
            lead.extra_data->>'receptionOriginVerifiedAt' AS reception_verified_at
            FROM study_ledger l JOIN students s ON s.id=l.student_id
            LEFT JOIN study_cash_operations op ON op.ledger_id=l.id AND op.kind='refund'
            LEFT JOIN study_payment_attribution pa ON pa.ledger_id=l.id
            LEFT JOIN leads lead ON lead.id=s.extra_data->'leadRef'->>'id'
                AND lead.language=s.extra_data->'leadRef'->>'lang'
            WHERE l.date <= $1::date AND l.kind IN ('charge','payment','refund')
                AND l.member_id IS NOT NULL ORDER BY l.student_id,l.date,l.id LIMIT 50001`, [end]);
        if (rows.length > 50000) {
            issues.push('sales-ledger-too-large'); return { items: [], newStudents: 0 };
        }
        const cashRows = effectiveCashEntries(rows, approvedPeriods, end);
        const refundAllocations = await refundAllocationMap(c, cashRows);
        const byStudent = new Map();
        for (const row of cashRows) {
            const lead = { managerId: row.manager_id || '', receptionEmployeeId: row.reception_employee_id || '',
                receptionVerifiedAt: row.reception_verified_at || '' };
            if (!scopedLead(emp, rules, managerId, lead)) continue;
            if (!byStudent.has(row.student_id)) byStudent.set(row.student_id, []);
            byStudent.get(row.student_id).push(row);
        }
        const studentIds = [...byStudent.keys()];
        const absence = new Map();
        if (rules.absenceThreshold !== null && studentIds.length) {
            const { rows: marks } = await c.query(`SELECT student_id,group_id,to_char(date,'YYYY-MM') AS month,
                count(*)::int AS missed FROM study_attendance
                WHERE student_id=ANY($1::text[]) AND status IN ('absent','excused') AND date <= $2::date
                GROUP BY student_id,group_id,to_char(date,'YYYY-MM')`, [studentIds, end]);
            for (const mark of marks) absence.set(`${mark.student_id}|${mark.group_id}|${mark.month}`, mark.missed);
        }
        const items = [];
        const newStudentPayments = new Map();
        for (const [studentId, entries] of byStudent) {
            const charges = entries.filter(row => row.kind === 'charge' && !row.voided_at)
                .sort((a, b) => a.date.localeCompare(b.date) || Number(a.id) - Number(b.id));
            const firstChargeId = charges[0]?.id;
            const byMember = new Map();
            for (const row of entries) {
                if (!byMember.has(row.member_id)) byMember.set(row.member_id, []);
                byMember.get(row.member_id).push(row);
            }
            for (const memberRows of byMember.values()) {
                const cashDateById = new Map(memberRows.map(row => [row.id,
                    row.originalDate || row.date]));
                const result = calc.allocatePayments(memberRows, { firstChargeId, refundAllocations });
                if (result.issue) {
                    issues.push(`${result.issue}:${studentId}${result.review?.refundId
                        ? `:${result.review.refundId}` : ''}`); continue;
                }
                for (const allocation of result.allocations) {
                    if (allocation.firstCharge) {
                        const current = newStudentPayments.get(studentId) || { firstDate: '', net: 0 };
                        if (allocation.portion > 0
                            && (!current.firstDate || allocation.date < current.firstDate))
                            current.firstDate = allocation.date;
                        current.net += allocation.portion;
                        newStudentPayments.set(studentId, current);
                    }
                    if (!inRange(allocation.date, start, end)) continue;
                    const rate = allocation.firstCharge ? rules.newKpi : rules.oldKpi;
                    if (rate.mode === 'off') continue;
                    const missed = absence.get(`${studentId}|${allocation.groupId}|${allocation.chargeDate.slice(0, 7)}`) || 0;
                    const factor = rules.absenceThreshold !== null && missed > rules.absenceThreshold
                        ? Math.max(0, 12 - missed) / 12 : 1;
                    const amount = calc.kpiForAllocation(allocation, rate, rules.splitPolicy, factor);
                    if (!amount) continue;
                    items.push({ sourceKey: `sales:${allocation.paymentId}:${allocation.chargeId}`,
                        kind: allocation.firstCharge ? 'new-kpi' : 'old-kpi', amount,
                        studentId, groupId: allocation.groupId, paymentId: allocation.paymentId,
                        sourceDate: allocation.date,
                        detail: { chargeId: allocation.chargeId, periodIndex: allocation.periodIndex,
                            originalCashDate: cashDateById.get(allocation.paymentId),
                            paidPortion: allocation.portion, chargeAmount: allocation.chargeAmount,
                            missed, factor, managerId: entries[0].manager_id || '' } });
                }
            }
        }
        return { items, newStudents: [...newStudentPayments.values()].filter(value =>
            value.net > 0 && inRange(value.firstDate, start, end)).length };
    }
    async function teacherItems(c, emp, rules, start, end, issues, approvedPeriods) {
        if (rules.teacher.mode === 'off'
            && !rules.teacher.courseRates.some(rate => rate.mode !== 'off')) return [];
        if (employeeRole(emp.role) !== 'teacher') { issues.push('teacher-rate-role-invalid'); return []; }
        const teacherRate = group => {
            const specific = rules.teacher.courseRates.find(rate => rate.courseId === group.courseId);
            return specific ? { ...rules.teacher, ...specific } : rules.teacher;
        };
        const { rows: groupRows } = await c.query(`SELECT id,data FROM study_groups
            WHERE data->>'teacherId'=$1 OR data->>'secondTeacherId'=$1
                OR COALESCE(data->'payrollTeacherIds','[]'::jsonb) ? $1 ORDER BY id`, [emp.id]);
        if (!groupRows.length) return [];
        const ids = groupRows.map(row => row.id);
        const groupById = new Map(groupRows.map(row => [row.id, { ...row.data, id: row.id }]));
        const { rows: memberRows } = await c.query(`SELECT group_id,student_id,start_date::text,end_date::text,data
            FROM study_group_members WHERE group_id=ANY($1::text[])`, [ids]);
        const marksFrom = `${start.slice(0, 7)}-01`;
        const { rows: marks } = await c.query(`SELECT group_id,student_id,date::text,status
            FROM study_attendance WHERE group_id=ANY($1::text[]) AND date BETWEEN $2::date AND $3::date`,
        [ids, marksFrom, end]);
        const members = memberRows.map(row => ({ groupId: row.group_id, studentId: row.student_id,
            startDate: row.start_date, endDate: row.end_date, data: row.data || {} }));
        const markMap = new Map(marks.map(row => [`${row.group_id}|${row.student_id}|${row.date}`, row.status]));
        const months = new Set();
        for (let date = new Date(`${marksFrom}T00:00:00Z`); date <= new Date(`${end}T00:00:00Z`);
            date.setUTCMonth(date.getUTCMonth() + 1)) months.add(date.toISOString().slice(0, 7));
        const { rows: [snapshotTable] } = await c.query("SELECT to_regclass('study_payroll_months') IS NOT NULL AS present");
        const { rows: snapshots } = snapshotTable.present
            ? await c.query(`SELECT group_id,month,data FROM study_payroll_months
                WHERE group_id=ANY($1::text[]) AND month BETWEEN $2 AND $3`,
            [ids,start.slice(0,7),end.slice(0,7)]) : { rows: [] };
        const reviewed = new Map(snapshots.map(row => [`${row.group_id}|${row.month}`,
            Array.isArray(row.data?.versions) ? row.data.versions.at(-1) : null]));
        const items = [];
        for (const row of groupRows) {
            const group = groupById.get(row.id);
            for (const month of months) {
                const currentTeacher = [group.teacherId, group.secondTeacherId].includes(emp.id);
                const version = reviewed.get(`${group.id}|${month}`);
                const manualReview = version?.source === 'manual-reviewed';
                const snapshotExists = reviewed.has(`${group.id}|${month}`);
                // Historical assignments have no dated lesson ownership. Past
                // periods require admin review; future periods belong to the new teacher.
                if (!currentTeacher && group.payrollReviewBefore && month > group.payrollReviewBefore
                    && !snapshotExists)
                    continue;
                if (snapshotExists && !['manual-reviewed','calculated'].includes(version?.source)) {
                    issues.push(`teacher-assignment-review:${group.id}:${month}`); continue;
                }
                if (group.payrollReviewMonths?.includes(month)
                    || group.payrollReviewBefore && month <= group.payrollReviewBefore || manualReview) {
                    const confirmed = manualReview && Array.isArray(version.rows)
                        ? version.rows?.find(entry => entry.teacherId === emp.id) : null;
                    if (!confirmed || !Number.isSafeInteger(confirmed.amount)
                        || confirmed.amount < 0 || confirmed.amount > 1_000_000_000) {
                        issues.push(`teacher-assignment-review:${group.id}:${month}`); continue;
                    }
                    const lastDay = new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).getUTCDate();
                    const from = Math.max(Number(start.slice(0,7) === month ? start.slice(8) : 1),1);
                    const until = Math.min(Number(end.slice(0,7) === month ? end.slice(8) : lastDay),lastDay);
                    if (until >= from) {
                        const amount = Math.round(confirmed.amount * until / lastDay)
                            - Math.round(confirmed.amount * (from - 1) / lastDay);
                        items.push({ sourceKey: `teacher-review:${group.id}:${month}`, kind: 'teacher',
                            amount, studentId: null, groupId: group.id, paymentId: null,
                            sourceDate: `${month}-${String(from).padStart(2,'0')}`,
                            detail: { reviewId: version.id, month, fullMonthAmount: confirmed.amount,
                                coveredDays: until - from + 1, daysInMonth: lastDay } });
                    }
                    continue;
                }
                if (!currentTeacher) {
                    issues.push(`teacher-assignment-review:${group.id}:${month}`); continue;
                }
                const rate = teacherRate(group);
                if (rate.mode !== 'student-fixed') continue;
                const facts = groups.groupLessonFacts(group, members, marks, month).filter(fact => fact.closed);
                const counts = new Map();
                for (const fact of facts) for (const studentId of fact.studentIds) {
                    const status = markMap.get(`${group.id}|${studentId}|${fact.date}`);
                    if (rate.attendanceOnly && !['present', 'late'].includes(status)) continue;
                    const prior = counts.get(studentId) || 0;
                    counts.set(studentId, prior + 1);
                    if (!inRange(fact.date, start, end)) continue;
                    const amount = Math.round(rate.value * Math.min(prior + 1, rate.expectedLessons)
                        / rate.expectedLessons)
                        - Math.round(rate.value * Math.min(prior, rate.expectedLessons)
                            / rate.expectedLessons);
                    if (!amount) continue;
                    items.push({ sourceKey: `teacher:${group.id}:${studentId}:${fact.date}`, kind: 'teacher', amount,
                        studentId, groupId: group.id, paymentId: null, sourceDate: fact.date,
                        detail: { lessonStatus: status, expectedLessons: rate.expectedLessons,
                            courseId: group.courseId } });
                }
            }
        }
        if (rules.teacher.mode === 'student-percent'
            || rules.teacher.courseRates.some(rate => rate.mode === 'student-percent')) {
            // to'lov atributi (study_payment_attribution, 2+6 sinxroni): kassa yozuviga tegmasdan samarali guruh/a'zolik
            const { rows: ledger } = await c.query(`SELECT l.id::text,l.student_id,COALESCE(pa.group_id,l.group_id) AS group_id,COALESCE(pa.member_id,l.member_id) AS member_id,l.kind,
                l.amount::text,l.date::text,l.created_at,l.voided_at,op.original_payment_id::text
                FROM study_ledger l LEFT JOIN study_cash_operations op
                    ON op.ledger_id=l.id AND op.kind='refund'
                LEFT JOIN study_payment_attribution pa ON pa.ledger_id=l.id
                WHERE COALESCE(pa.group_id,l.group_id)=ANY($1::text[]) AND l.member_id IS NOT NULL AND l.date <= $2::date
                    AND l.kind IN ('charge','payment','refund') ORDER BY l.date,l.id LIMIT 50001`, [ids, end]);
            if (ledger.length > 50000) { issues.push('teacher-ledger-too-large'); return items; }
            const cashRows = effectiveCashEntries(ledger, approvedPeriods, end);
            const refundAllocations = await refundAllocationMap(c, cashRows);
            const { rows: attendance } = await c.query(`SELECT group_id,student_id,date::text AS date FROM study_attendance
                WHERE group_id=ANY($1::text[]) AND date <= $2::date AND status IN ('present','late')`, [ids, end]);
            // Faqat sanadagi grafik (dars kunlari tarixi) bo'yicha dars kuni + o'quvchi o'sha kuni guruhda va muzlatilmagan
            const present = presentCounts(attendance, groupById, members, groups);
            const byMember = new Map();
            for (const row of cashRows) {
                if (!byMember.has(row.member_id)) byMember.set(row.member_id, []);
                byMember.get(row.member_id).push(row);
            }
            for (const [memberId, entries] of byMember) {
                const cashDateById = new Map(entries.map(row => [row.id,
                    row.originalDate || row.date]));
                const allocation = calc.allocatePayments(entries, { refundAllocations });
                if (allocation.issue) {
                    issues.push(`${allocation.issue}:${memberId}${allocation.review?.refundId
                        ? `:${allocation.review.refundId}` : ''}`); continue;
                }
                for (const share of allocation.allocations) {
                    if (!inRange(share.date, start, end)) continue;
                    const group = groupById.get(share.groupId);
                    const rate = group && teacherRate(group);
                    const paymentMonth = share.date.slice(0,7);
                    const chargeMonth = share.chargeDate.slice(0,7);
                    const reviewedVersion = reviewed.get(`${share.groupId}|${paymentMonth}`);
                    const manualReview = reviewedVersion?.source === 'manual-reviewed';
                    if (reviewed.has(`${share.groupId}|${paymentMonth}`)
                        && !['manual-reviewed','calculated'].includes(reviewedVersion?.source)) {
                        issues.push(`teacher-payment-assignment-review:${share.groupId}:${paymentMonth}`);
                        continue;
                    }
                    if (manualReview || group?.payrollReviewMonths?.includes(paymentMonth)
                        || group?.payrollReviewBefore && paymentMonth <= group.payrollReviewBefore)
                        continue;
                    if (group?.payrollReviewBefore && chargeMonth <= group.payrollReviewBefore) {
                        issues.push(`teacher-payment-assignment-review:${share.groupId}:${paymentMonth}`);
                        continue;
                    }
                    if (!group || ![group.teacherId,group.secondTeacherId].includes(emp.id)) continue;
                    if (rate.mode !== 'student-percent') continue;
                    const count = present.get(`${share.groupId}|${share.studentId}|${share.chargeDate.slice(0, 7)}`) || 0;
                    const factor = rate.attendanceOnly
                        ? Math.min(1, count / rate.expectedLessons) : 1;
                    const amount = calc.kpiForAllocation(share,
                        { mode: 'percent', value: rate.value }, 'proportional', factor);
                    if (!amount) continue;
                    items.push({ sourceKey: `teacher-payment:${share.paymentId}:${share.chargeId}`,
                        kind: 'teacher', amount, studentId: share.studentId, groupId: share.groupId,
                        paymentId: share.paymentId, sourceDate: share.date,
                        detail: { chargeId: share.chargeId, paidPortion: share.portion,
                            originalCashDate: cashDateById.get(share.paymentId),
                            attendedLessons: count, expectedLessons: rate.expectedLessons,
                            courseId: group.courseId } });
                }
            }
        }
        return items;
    }
    async function compute(c, emp, start, end) {
        calc.range(start, end);
        const { rows: approvedPeriods } = await c.query(`SELECT date_start::text AS start,
            date_end::text AS end,approved_at FROM payrolls WHERE employee_id=$1
            AND status IN ('approved','paid') ORDER BY date_start,date_end`, [emp.id]);
        const { chosen, issue } = await latestSettings(c, emp, start, end);
        const issues = issue ? [issue] : [];
        if (!chosen || issue) return { employee: { id: emp.id, name: emp.name, role: emp.role },
            period: { start, end }, status: 'draft', settingsId: chosen?.id || null, basisHash: null,
            items: [], totals: null, issues };
        const rules = calc.normalizeSettings(chosen.rules);
        const items = [];
        const sales = await salesItems(c, emp, rules, start, end, issues, approvedPeriods);
        const plan = rules.fixedPlan;
        const monthlyFixed = plan
            ? sales.newStudents >= plan.targetNewStudents ? plan.metAmount : plan.missedAmount
            : rules.fixedAmount;
        const fixed = calc.fixedForRange(monthlyFixed, start, end);
        items.push({ sourceKey: 'fixed', kind: 'fixed', amount: fixed, studentId: null,
            groupId: null, paymentId: null, sourceDate: start,
            detail: { monthlyAmount: monthlyFixed, ...(plan
                ? { newStudents: sales.newStudents, targetNewStudents: plan.targetNewStudents } : {}) } });
        items.push(...sales.items);
        items.push(...await teacherItems(c, emp, rules, start, end, issues, approvedPeriods));
        // Kechikish jarimasi — penalties.js dagi yagona qoida (salaryV2 bilan bir xil)
        const P = require('./penalties');
        const lateWhere = await P.lateSql(await P.lateRule(), c);
        const { rows: penalties } = await c.query(`SELECT id::text,date::text,
            COALESCE(salary_effective_date,date)::text AS effective_date,
            amount::text,reason,kind,created_by
            FROM staff_penalties WHERE employee_id=$1 AND status='active'${lateWhere}
                AND COALESCE(salary_effective_date,date) BETWEEN $2::date AND $3::date
                ORDER BY effective_date,id`, [emp.id, start, end]);
        for (const p of penalties) items.push({ sourceKey: `penalty:${p.id}`, kind: 'penalty',
            amount: -asAmount(Number(p.amount)), studentId: null, groupId: null,
            paymentId: null, sourceDate: p.effective_date,
            detail: { reason: p.reason, source: p.kind, actor: p.created_by, occurredOn: p.date } });
        const { rows: adjustments } = await c.query(`SELECT id::text,effective_date::text,kind,amount::text,
            reason,created_by,source_penalty_id::text
            FROM salary_adjustments WHERE employee_id=$1 AND voided_at IS NULL
                AND effective_date BETWEEN $2::date AND $3::date ORDER BY effective_date,id`, [emp.id, start, end]);
        for (const a of adjustments) items.push({ sourceKey: `adjustment:${a.id}`, kind: a.kind,
            amount: asAmount(Number(a.amount)) * (a.kind === 'advance' ? -1 : 1),
            studentId: null, groupId: null, paymentId: null, sourceDate: a.effective_date,
            detail: { reason: a.reason, actor: a.created_by,
                sourcePenaltyId: a.source_penalty_id || null } });
        const seen = new Set();
        for (const item of items) {
            if (seen.has(item.sourceKey)) issues.push('duplicate-payroll-source');
            seen.add(item.sourceKey);
        }
        const sum = kind => items.filter(item => item.kind === kind).reduce((n, item) => n + item.amount, 0);
        const totals = { fixed: sum('fixed'), newKpi: sum('new-kpi'), oldKpi: sum('old-kpi'),
            teacher: sum('teacher'), bonus: sum('bonus'), penalty: -sum('penalty'),
            penaltyReversal: sum('penalty-reversal'), advance: -sum('advance') };
        totals.total = totals.fixed + totals.newKpi + totals.oldKpi + totals.teacher
            + totals.bonus + totals.penaltyReversal - totals.penalty - totals.advance;
        for (const amount of Object.values(totals)) if (!Number.isSafeInteger(amount) || Math.abs(amount) > 10_000_000_000)
            issues.push('total-overflow');
        const basisHash = hash({ employeeId: emp.id, start, end, settingsId: chosen.id,
            revision: chosen.revision, items, issues });
        return { employee: { id: emp.id, name: emp.name, role: emp.role }, period: { start, end },
            status: 'draft', settingsId: chosen.id, basisHash, items, totals, issues: [...new Set(issues)] };
    }
    async function preview(employeeId, start, end, user) {
        calc.range(start, end);
        return tx(false, async c => {
            const emp = await authorizedEmployee(c, employeeId, user);
            // Rahbar qarori: rahbar va boshqaruvchi maoshini faqat asosiy admin ko'radi («Tez orada»)
            guardTopEmployee(user, emp);
            const { rows: [approved] } = await c.query(`SELECT id,status,version,approved_at,paid_at,paid_date
                FROM payrolls WHERE employee_id=$1 AND date_start=$2::date AND date_end=$3::date`, [employeeId, start, end]);
            if (approved) return readApproved(c, approved.id, emp);
            return compute(c, emp, start, end);
        });
    }
    async function readApproved(c, payrollId, emp) {
        const { rows: [p] } = await c.query(`SELECT * FROM payrolls WHERE id=$1 AND employee_id=$2`, [payrollId, emp.id]);
        if (!p) throw fail('Vedomost topilmadi', 404);
        const { rows } = await c.query(`SELECT source_key,kind,amount::text,student_id,group_id,payment_id::text,
            source_date::text,detail FROM payroll_items WHERE payroll_id=$1 ORDER BY source_date,id`, [p.id]);
        const items = rows.map(row => ({ sourceKey: row.source_key, kind: row.kind, amount: Number(row.amount),
            studentId: row.student_id, groupId: row.group_id, paymentId: row.payment_id,
            sourceDate: row.source_date, detail: row.detail }));
        return { employee: { id: emp.id, name: emp.name, role: emp.role },
            period: { start: dateString(p.date_start), end: dateString(p.date_end) },
            status: p.status, payrollId: p.id, version: p.version, basisHash: p.basis_hash,
            settingsId: p.settings_id, items,
            totals: { fixed: Number(p.fixed_amount), newKpi: Number(p.new_kpi_amount),
                oldKpi: Number(p.old_kpi_amount), teacher: Number(p.teacher_amount),
                bonus: Number(p.bonus_amount), penalty: Number(p.penalty_amount),
                penaltyReversal: Number(p.penalty_reversal_amount),
                advance: Number(p.advance_amount), total: Number(p.total_amount) },
            approvedAt: p.approved_at, paidAt: p.paid_at, paidDate: p.paid_date && dateString(p.paid_date),
            issues: [] };
    }
    async function mine(start, end, user) {
        calc.range(start, end);
        return tx(false, async c => {
            const id = await ownEmployeeId(c, user);
            const emp = await employee(c, id);
            guardTopEmployee(user, emp);
            const { rows: [approved] } = await c.query(`SELECT id FROM payrolls
                WHERE employee_id=$1 AND date_start=$2::date AND date_end=$3::date`, [id, start, end]);
            return approved ? readApproved(c, approved.id, emp) : compute(c, emp, start, end);
        });
    }
    // @mavriy_bot «Mening maoshim»: bot foydalanuvchisining CRM realRole'i yo'q — rahbar/boshqaruvchi turidagi
    // xodimga summa emas, «Tez orada» (rahbar o'z maoshini CRM'da ko'radi)
    async function botMine(employeeId, start, end) {
        calc.range(start, end);
        return tx(false, async c => {
            const emp = await employee(c, employeeId);
            if (isTopEmployee(emp)) return { employee: { id: emp.id, name: emp.name, role: emp.role },
                period: { start, end }, hidden: true, message: TOP_SECRET, items: [], totals: null, issues: [] };
            const { rows: [approved] } = await c.query(`SELECT id FROM payrolls
                WHERE employee_id=$1 AND date_start=$2::date AND date_end=$3::date`, [employeeId, start, end]);
            return approved ? readApproved(c, approved.id, emp) : compute(c, emp, start, end);
        });
    }
    async function config(ownerKind, ownerId, user) {
        if (!approvedRole(user)) throw fail('Maosh sozlamalariga ruxsat yo‘q', 403);
        if (!['role', 'employee'].includes(ownerKind) || !calc.validId(ownerId)) throw fail('Sozlama egasi noto‘g‘ri');
        return tx(false, async c => {
            if (ownerKind === 'employee') await employee(c, ownerId);
            await guardTopOwner(c, user, ownerKind, ownerId);
            const { rows } = await c.query(`SELECT id,effective_from::text,rules,revision::text,created_by,created_at
                FROM salary_settings WHERE owner_kind=$1 AND owner_id=$2 ORDER BY effective_from DESC LIMIT 50`,
            [ownerKind, ownerId]);
            return { ownerKind, ownerId, versions: rows };
        });
    }
    async function options(user) {
        if (!approvedRole(user)) throw fail('Maosh sozlamalariga ruxsat yo‘q', 403);
        return tx(false, async c => {
            const { rows: list } = await c.query(`SELECT id,name,role,status FROM hr_employees
                WHERE status IS DISTINCT FROM 'inactive' ORDER BY name,id LIMIT 1000`);
            const sees = SV2().seesTopPay(user);
            const employees = sees ? list : list.map(e => isTopEmployee(e) ? { ...e, hidden: true } : e);
            const { rows: managers } = await c.query(`SELECT id,name FROM sales_managers ORDER BY name,id LIMIT 500`);
            const courses = typeof groups.getSettings === 'function'
                ? (await groups.getSettings(c)).courses.map(course => ({ id: course.id,
                    name: course.name, archived: course.archived })) : [];
            return { employees, managers, courses, today: groups.todayTashkent() };
        });
    }
    async function saveConfig(input, user) {
        if (!approvedRole(user)) throw fail('Maosh sozlamalariga ruxsat yo‘q', 403);
        if (!input || !['role', 'employee'].includes(input.ownerKind)
            || !calc.validId(input.ownerId) || !calc.validDate(input.effectiveFrom))
            throw fail('Sozlama egasi va sanasini kiriting');
        const rules = calc.normalizeSettings(input.rules);
        const today = groups.todayTashkent();
        if (input.effectiveFrom < `${today.slice(0, 7)}-01`)
            throw fail('Joriy oydan oldingi sanaga stavka kiritilmaydi');
        return tx(true, async c => {
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['salary-settings']);
            await guardTopOwner(c, user, input.ownerKind, input.ownerId);
            const ownerRole = input.ownerKind === 'employee'
                ? (await employee(c, input.ownerId)).role : input.ownerId;
            if (rules.fixedPlan && !['rop','sales-manager','reception'].includes(employeeRole(ownerRole)))
                throw fail('Fiksa rejasi bu lavozimga tegishli emas');
            if (rules.teacher.courseRates.length) {
                if (employeeRole(ownerRole) !== 'teacher')
                    throw fail('Kurs stavkalari faqat ustoz lavozimiga tegishli');
                const courses = (await groups.getSettings(c)).courses;
                if (rules.teacher.courseRates.some(rate => !courses.some(course => course.id === rate.courseId)))
                    throw fail('Tanlangan kurs topilmadi');
            }
            const { rows: [previous] } = await c.query(`SELECT id,revision::text FROM salary_settings
                WHERE owner_kind=$1 AND owner_id=$2 AND effective_from=$3::date FOR UPDATE`,
            [input.ownerKind, input.ownerId, input.effectiveFrom]);
            if (previous && input.expectedRevision !== previous.revision
                || !previous && input.expectedRevision) throw fail('Stavka yangilangan. Qayta oching', 409);
            const { rows: [overlap] } = await c.query(`SELECT id FROM payrolls WHERE status IN ('approved','paid')
                AND date_end >= $1::date AND (employee_id=$2 OR $3='role'
                    AND employee_id IN (SELECT id FROM hr_employees WHERE role=$2)) LIMIT 1`,
            [input.effectiveFrom, input.ownerId, input.ownerKind]);
            if (overlap) throw fail('Tasdiqlangan oylikka ta’sir qiladigan stavka o‘zgartirilmaydi', 409);
            const revision = randomUUID();
            const { rows: [saved] } = await c.query(`INSERT INTO salary_settings
                (owner_kind,owner_id,effective_from,rules,revision,created_by)
                VALUES($1,$2,$3::date,$4::jsonb,$5,$6)
                ON CONFLICT(owner_kind,owner_id,effective_from) DO UPDATE SET
                rules=EXCLUDED.rules,revision=EXCLUDED.revision,created_by=EXCLUDED.created_by,created_at=now()
                RETURNING id,revision::text`, [input.ownerKind,input.ownerId,input.effectiveFrom,
                JSON.stringify(rules),revision,user.id]);
            return { ok: true, id: saved.id, revision: saved.revision };
        });
    }
    async function addAdjustment(input, user) {
        if (!approvedRole(user)) throw fail('Maosh qo‘shimchasiga ruxsat yo‘q', 403);
        if (!input || !calc.validId(input.employeeId) || !calc.validDate(input.date)
            || !['bonus', 'advance'].includes(input.kind) || !Number.isSafeInteger(input.amount)
            || input.amount < 1 || input.amount > 1_000_000_000
            || typeof input.reason !== 'string' || input.reason.trim().length < 5 || input.reason.length > 500)
            throw fail('Bonus yoki avans ma’lumotini tekshiring');
        return tx(true, async c => {
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`salary:${input.employeeId}`]);
            guardTopEmployee(user, await employee(c, input.employeeId));
            const { rows: [overlap] } = await c.query(`SELECT id FROM payrolls WHERE employee_id=$1
                AND $2::date BETWEEN date_start AND date_end LIMIT 1`, [input.employeeId,input.date]);
            if (overlap) throw fail('Tasdiqlangan davrga qo‘shimcha kiritilmaydi', 409);
            const id = randomUUID();
            await c.query(`INSERT INTO salary_adjustments
                (id,employee_id,effective_date,kind,amount,reason,created_by)
                VALUES($1,$2,$3::date,$4,$5,$6,$7)`, [id,input.employeeId,input.date,input.kind,
                input.amount,input.reason.trim(),user.id]);
            return { ok: true, id };
        });
    }
    async function approve(input, user) {
        if (!approvedRole(user)) throw fail('Maoshni faqat rahbar tasdiqlaydi', 403);
        if (!input || !calc.validId(input.employeeId)
            || !/^[a-f0-9]{64}$/.test(String(input.basisHash || '')))
            throw fail('Vedomostni qayta ko‘rib tasdiqlang');
        calc.range(input.start, input.end);
        if (input.end > groups.todayTashkent()) throw fail('Kelajakdagi davr tasdiqlanmaydi');
        return tx(true, async c => {
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`salary:${input.employeeId}`]);
            const emp = await employee(c, input.employeeId);
            guardTopEmployee(user, emp);
            const { rows: [existing] } = await c.query(`SELECT id FROM payrolls WHERE employee_id=$1
                AND daterange(date_start,date_end,'[]') && daterange($2::date,$3::date,'[]') LIMIT 1`,
            [emp.id,input.start,input.end]);
            if (existing) throw fail('Shu davr uchun tasdiqlangan maosh mavjud', 409);
            const preview = await compute(c, emp, input.start, input.end);
            if (preview.issues.length || !preview.basisHash || preview.basisHash !== input.basisHash)
                throw fail('Hisob yoki dalillar yangilangan. Vedomostni qayta tekshiring', 409);
            const id = randomUUID(), t = preview.totals;
            await c.query(`INSERT INTO payrolls
                (id,employee_id,date_start,date_end,status,basis_hash,settings_id,fixed_amount,
                new_kpi_amount,old_kpi_amount,teacher_amount,bonus_amount,penalty_amount,
                penalty_reversal_amount,advance_amount,total_amount,approved_by) VALUES
                ($1,$2,$3::date,$4::date,'approved',$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16)`,
            [id,emp.id,input.start,input.end,preview.basisHash,preview.settingsId,t.fixed,t.newKpi,
                t.oldKpi,t.teacher,t.bonus,t.penalty,t.penaltyReversal,t.advance,t.total,user.id]);
            for (const item of preview.items) await c.query(`INSERT INTO payroll_items
                (payroll_id,source_key,kind,amount,student_id,group_id,payment_id,source_date,detail)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8::date,$9::jsonb)`, [id,item.sourceKey,item.kind,
                item.amount,item.studentId,item.groupId,item.paymentId,item.sourceDate,JSON.stringify(item.detail)]);
            return { ok: true, id, status: 'approved', total: t.total };
        });
    }
    async function markPaid(id, input, user) {
        if (!approvedRole(user)) throw fail('Maosh to‘lovini faqat rahbar qayd etadi', 403);
        if (!/^[a-f0-9-]{36}$/.test(id) || !input || !calc.validDate(input.paidDate)
            || !['cash', 'bank'].includes(input.method) || !Number.isInteger(input.expectedVersion)
            || input.expectedVersion < 1 || typeof input.reference !== 'string'
            || input.reference.trim().length < 5 || input.reference.length > 200)
            throw fail('To‘lov sanasi, usuli va dalil raqamini kiriting');
        if (input.paidDate > groups.todayTashkent()) throw fail('Kelajakdagi to‘lovni qayd etmang');
        return tx(true, async c => {
            const { rows: [p] } = await c.query('SELECT employee_id FROM payrolls WHERE id=$1', [id]);
            if (!p) throw fail('Vedomost topilmadi', 404);
            guardTopEmployee(user, await employee(c, p.employee_id));
            await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`salary:${p.employee_id}`]);
            const { rows: [updated] } = await c.query(`UPDATE payrolls SET status='paid',paid_by=$3,
                paid_at=now(),paid_date=$4::date,paid_method=$5,paid_reference=$6,version=version+1
                WHERE id=$1 AND version=$2 AND status='approved' RETURNING id,version,total_amount::text`,
            [id,input.expectedVersion,user.id,input.paidDate,input.method,input.reference.trim()]);
            if (!updated) throw fail('Vedomost holati o‘zgargan. Qayta oching', 409);
            return { ok: true, id, status: 'paid', version: updated.version,
                total: Number(updated.total_amount), note: 'Bank/kassa to‘lovi bajarilgani dalil bilan qayd etildi' };
        });
    }
    return { ensureSchema, employee, mine, preview, botMine, config, options, saveConfig, addAdjustment,
        refundReview, resolveRefundReview,
        approve, markPaid, ownEmployeeId };
}

module.exports = { createService, employeeRole, approvedRole, presentCounts };
