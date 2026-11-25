'use strict';

const fail = message => Object.assign(new Error(message), { status: 400 });
const MAX_MONEY = 1_000_000_000;
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const money = value => Number.isSafeInteger(value) && value >= 0 && value <= MAX_MONEY;
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const range = (start, end) => {
    if (!validDate(start) || !validDate(end) || end < start) throw fail('Maosh sanalari noto‘g‘ri');
    const days = Math.round((Date.parse(`${end}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000);
    if (days > 62) throw fail('Maosh oralig‘i 63 kundan oshmasin');
    return { start, end };
};

function normalizeRate(raw, label) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)
        || !['off', 'fixed', 'percent'].includes(raw.mode)) throw fail(`${label} qoidasini tanlang`);
    if (raw.mode === 'off') return { mode: 'off', value: 0 };
    if (!Number.isSafeInteger(raw.value) || raw.value < 0
        || raw.value > (raw.mode === 'percent' ? 10000 : MAX_MONEY))
        throw fail(`${label} stavkasi noto‘g‘ri`);
    return { mode: raw.mode, value: raw.value };
}

function normalizeSettings(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)
        || Object.keys(raw).some(key => !['fixedAmount', 'newKpi', 'oldKpi', 'splitPolicy',
            'scope', 'teacher', 'absenceThreshold', 'fixedPlan'].includes(key))) throw fail('Maosh sozlamasi noto‘g‘ri');
    if (!money(raw.fixedAmount)) throw fail('Fiksa summasini aniq kiriting (0 bo‘lishi mumkin)');
    const fixedPlan = raw.fixedPlan == null ? null : raw.fixedPlan;
    if (fixedPlan && (typeof fixedPlan !== 'object' || Array.isArray(fixedPlan)
        || Object.keys(fixedPlan).sort().join(',') !== 'metAmount,missedAmount,targetNewStudents'
        || !Number.isSafeInteger(fixedPlan.targetNewStudents)
        || fixedPlan.targetNewStudents < 1 || fixedPlan.targetNewStudents > 10000
        || !money(fixedPlan.metAmount) || !money(fixedPlan.missedAmount)))
        throw fail('Fiksa rejasi chegarasi va summalarini tekshiring');
    const newKpi = normalizeRate(raw.newKpi, 'Yangi o‘quvchi KPI');
    const oldKpi = normalizeRate(raw.oldKpi, 'Eski o‘quvchi KPI');
    const splitPolicy = raw.splitPolicy || 'proportional';
    if (!['proportional', 'full-first'].includes(splitPolicy)) throw fail('Yarim to‘lov qoidasini tanlang');
    const scope = raw.scope || { mode: 'own', managerIds: [] };
    if (!['own', 'all', 'selected', 'direct-reception'].includes(scope.mode)
        || !Array.isArray(scope.managerIds) || scope.managerIds.length > 100
        || scope.managerIds.some(id => !validId(id))
        || new Set(scope.managerIds).size !== scope.managerIds.length)
        throw fail('Sotuvchilar qamrovi noto‘g‘ri');
    if (scope.mode === 'selected' && !scope.managerIds.length) throw fail('Sotuvchilarni tanlang');
    const teacher = raw.teacher || { mode: 'off', value: 0, attendanceOnly: false, expectedLessons: 12 };
    if (!['off', 'student-fixed', 'student-percent'].includes(teacher.mode)
        || !Number.isSafeInteger(teacher.value) || teacher.value < 0
        || teacher.value > (teacher.mode === 'student-percent' ? 10000 : MAX_MONEY)
        || typeof teacher.attendanceOnly !== 'boolean'
        || !Number.isInteger(teacher.expectedLessons) || teacher.expectedLessons < 1 || teacher.expectedLessons > 31)
        throw fail('Ustoz stavkasi va darslar sonini tekshiring');
    const courseRates = teacher.courseRates ?? [];
    if (!Array.isArray(courseRates) || courseRates.length > 100
        || courseRates.some(rate => !rate || typeof rate !== 'object' || Array.isArray(rate)
            || Object.keys(rate).sort().join(',') !== 'courseId,mode,value'
            || !validId(rate.courseId)
            || !['off','student-fixed','student-percent'].includes(rate.mode)
            || !Number.isSafeInteger(rate.value) || rate.value < 0
            || rate.value > (rate.mode === 'student-percent' ? 10000 : MAX_MONEY)
            || rate.mode === 'off' && rate.value !== 0)
        || new Set(courseRates.map(rate => rate.courseId)).size !== courseRates.length)
        throw fail('Kurs bo‘yicha ustoz stavkalarini tekshiring');
    const absenceThreshold = raw.absenceThreshold == null ? null : Number(raw.absenceThreshold);
    if (absenceThreshold !== null && (!Number.isInteger(absenceThreshold) || absenceThreshold < 0 || absenceThreshold > 31))
        throw fail('Davomat chegarasi noto‘g‘ri');
    return { fixedAmount: raw.fixedAmount, fixedPlan: fixedPlan && { ...fixedPlan },
        newKpi, oldKpi, splitPolicy,
        scope: { mode: scope.mode, managerIds: [...scope.managerIds].sort() },
        teacher: { mode: teacher.mode, value: teacher.value, attendanceOnly: teacher.attendanceOnly,
            expectedLessons: teacher.expectedLessons,
            courseRates: [...courseRates].sort((a,b) => a.courseId.localeCompare(b.courseId)) },
        absenceThreshold };
}

const entryDate = entry => String(entry.date).slice(0, 10);
const entryId = entry => String(entry.id);
function allocatePayments(entries, options = {}) {
    const active = entries.filter(entry => !entry.voided_at && !entry.voidedAt);
    if (active.some(entry => ['charge', 'payment', 'refund'].includes(entry.kind)
        && (!Number.isSafeInteger(Number(entry.amount)) || Number(entry.amount) <= 0)))
        return { allocations: [], issue: 'refund-or-invalid-ledger' };
    if (active.some(entry => ['charge', 'payment', 'refund'].includes(entry.kind)
        && (!validDate(entryDate(entry)) || !/^\d+$/.test(entryId(entry)))))
        return { allocations: [], issue: 'invalid-ledger-date-or-id' };
    const ordered = active.filter(entry => ['charge', 'payment', 'refund'].includes(entry.kind)).sort((a, b) => {
        const day = entryDate(a).localeCompare(entryDate(b));
        if (day) return day;
        const left = BigInt(entryId(a)), right = BigInt(entryId(b));
        return left < right ? -1 : left > right ? 1 : 0;
    });
    const charges = [], credits = [], allocations = [], paymentById = new Map();
    let firstChargeId = options.firstChargeId || null;
    const settle = (charge, credit, date) => {
        const portion = Math.min(charge.remaining, credit.remaining);
        if (!portion) return;
        const before = charge.amount - charge.remaining;
        charge.remaining -= portion; credit.remaining -= portion;
        const existing = credit.shares.get(charge) || 0;
        credit.shares.set(charge, existing + portion);
        allocations.push({ paymentId: entryId(credit.row), chargeId: entryId(charge.row),
            studentId: charge.row.student_id || charge.row.studentId, groupId: charge.row.group_id || charge.row.groupId,
            memberId: charge.row.member_id || charge.row.memberId, date,
            paymentDate: entryDate(credit.row), chargeDate: entryDate(charge.row),
            periodIndex: charge.row.period_index ?? charge.row.periodIndex,
            firstCharge: entryId(charge.row) === firstChargeId, chargeAmount: charge.amount,
            coveredBefore: before, coveredAfter: before + portion, portion });
    };
    for (const row of ordered) {
        const amount = Number(row.amount);
        if (row.kind === 'charge') {
            const charge = { row, amount, remaining: amount };
            if (firstChargeId === null) firstChargeId = entryId(row);
            charges.push(charge);
            for (const credit of credits) settle(charge, credit, entryDate(row));
        } else {
            if (row.kind === 'payment') {
                const credit = { row, remaining: amount, shares: new Map(), refunded: 0 };
                paymentById.set(entryId(row), credit);
                for (const charge of charges) settle(charge, credit, entryDate(row));
                if (credit.remaining) credits.push(credit);
                continue;
            }
            const originalId = String(row.original_payment_id ?? row.originalPaymentId ?? '');
            const credit = paymentById.get(originalId);
            if (!credit || amount > Number(credit.row.amount) - credit.refunded)
                return { allocations: [], issue: 'refund-source-unclear' };
            let remaining = amount;
            const unused = Math.min(credit.remaining, remaining);
            credit.remaining -= unused; remaining -= unused;
            const candidates = [...credit.shares].filter(([, covered]) => covered > 0)
                .map(([charge, covered]) => ({ charge, covered }));
            const review = { refundId: entryId(row), originalPaymentId: originalId,
                remaining, unused, candidates: candidates.map(({ charge, covered }) => ({
                    chargeId: entryId(charge.row), covered, chargeAmount: charge.amount,
                    chargeDate: entryDate(charge.row),
                    periodIndex: charge.row.period_index ?? charge.row.periodIndex,
                })) };
            const proposed = options.refundAllocations?.[entryId(row)];
            if (remaining > 0 && candidates.length !== 1 && proposed === undefined)
                return { allocations: [], issue: 'refund-charge-ambiguous', review };
            let targets;
            if (proposed !== undefined) {
                if (!Array.isArray(proposed) || proposed.length > 100
                    || proposed.some(item => !item || typeof item !== 'object'
                        || !Number.isSafeInteger(item.amount)
                        || item.amount < 1 || !candidates.some(candidate =>
                            entryId(candidate.charge.row) === String(item.chargeId)
                                && item.amount <= candidate.covered))
                    || new Set(proposed.map(item => String(item.chargeId))).size !== proposed.length
                    || proposed.reduce((sum, item) => sum + item.amount, 0) !== remaining)
                    return { allocations: [], issue: 'refund-allocation-invalid', review };
                targets = proposed.map(item => ({ charge: candidates.find(candidate =>
                    entryId(candidate.charge.row) === String(item.chargeId)).charge,
                portion: item.amount }));
            } else {
                targets = candidates.length === 1 && remaining <= candidates[0].covered
                    ? [{ charge: candidates[0].charge, portion: remaining }] : [];
            }
            for (const { charge, portion } of targets) {
                if (!portion) continue;
                const before = charge.amount - charge.remaining;
                charge.remaining += portion;
                const covered = credit.shares.get(charge);
                credit.shares.set(charge, covered - portion);
                allocations.push({ paymentId: entryId(row), originalPaymentId: originalId,
                    chargeId: entryId(charge.row), studentId: charge.row.student_id || charge.row.studentId,
                    groupId: charge.row.group_id || charge.row.groupId,
                    memberId: charge.row.member_id || charge.row.memberId, date: entryDate(row),
                    paymentDate: entryDate(row), chargeDate: entryDate(charge.row),
                    periodIndex: charge.row.period_index ?? charge.row.periodIndex,
                    firstCharge: entryId(charge.row) === firstChargeId, chargeAmount: charge.amount,
                    coveredBefore: before, coveredAfter: before - portion, portion: -portion });
                remaining -= portion;
            }
            if (remaining) return { allocations: [], issue: 'refund-source-unclear' };
            credit.refunded += amount;
        }
    }
    return { allocations, issue: null };
}

function kpiForAllocation(allocation, rate, splitPolicy = 'proportional', attendanceFactor = 1) {
    if (rate.mode === 'off') return 0;
    const before = allocation.coveredBefore, after = allocation.coveredAfter, price = allocation.chargeAmount;
    if (!(price > 0) || before < 0 || after < 0 || before > price || after > price || after === before)
        throw fail('KPI to‘lov ulushi noto‘g‘ri');
    if (!Number.isFinite(attendanceFactor) || attendanceFactor < 0 || attendanceFactor > 1)
        throw fail('Davomat ulushi noto‘g‘ri');
    if (rate.mode === 'percent') return Math.round(after * rate.value / 10000 * attendanceFactor)
        - Math.round(before * rate.value / 10000 * attendanceFactor);
    if (splitPolicy === 'full-first') return (after > 0 ? 1 : 0) * Math.round(rate.value * attendanceFactor)
        - (before > 0 ? 1 : 0) * Math.round(rate.value * attendanceFactor);
    return Math.round(rate.value * after / price * attendanceFactor)
        - Math.round(rate.value * before / price * attendanceFactor);
}

function fixedForRange(amount, start, end) {
    range(start, end);
    if (!money(amount)) throw fail('Fiksa summasi noto‘g‘ri');
    let date = new Date(`${start}T00:00:00Z`), total = 0;
    const last = new Date(`${end}T00:00:00Z`);
    while (date <= last) {
        const y = date.getUTCFullYear(), m = date.getUTCMonth();
        const daysInMonth = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
        total += amount / daysInMonth;
        date.setUTCDate(date.getUTCDate() + 1);
    }
    return Math.round(total);
}

module.exports = { validDate, validId, range, normalizeSettings, allocatePayments, kpiForAllocation, fixedForRange };
