'use strict';
const { dateKey } = require('./schoolFinanceCalc');

// Mirrors billing's pure schedule only. Never calls lazy accrual or changes ledger rows.
function projectCharges(snapshot, billing, today) {
    const start = dateKey(snapshot.settings?.billing?.startDate);
    const ledger = [...snapshot.ledger], warnings = [];
    if (!start) return { ...snapshot, debtBasis: 'posted-ledger', warnings: ['billing-start-missing'] };
    const ignored = new Set();
    for (const member of snapshot.members) {
        const group = snapshot.groups.find(g => g.id === member.groupId);
        if (!group || group.deletedAt) { warnings.push('billing-group-incomplete'); continue; }
        const course = snapshot.courses.find(c => c.id === group.courseId);
        if (!course) { warnings.push('billing-course-missing'); continue; }
        const { first, last } = billing.billingWindow(member, group, today, start);
        if (!dateKey(first) || !dateKey(last) || (Date.parse(last) - Date.parse(first)) / 86400000 > 3660) {
            warnings.push('billing-window-incomplete'); continue;
        }
        const expected = new Map(billing.chargeSchedule(member, first, last)
            .filter(p => p.date >= start && (member.startDate || p.periodIndex > 0)
                && (!/^\d{4}-\d{2}-\d{2}$/.test(member.data?.billFrom || '') || p.date >= member.data.billFrom)).map(p => [p.periodIndex, p.date]));
        for (const entry of snapshot.ledger.filter(e => e.memberId === member.id && e.kind === 'charge' && !e.voided)) {
            if (expected.get(entry.periodIndex) === dateKey(entry.date)) expected.delete(entry.periodIndex);
            else ignored.add(entry.id);
        }
        for (const [periodIndex, date] of expected) {
            const amount = billing.effectivePrice(member, date);
            if (amount === null) continue; // o'quvchiga narx yozilmagan — hisob yo'q
            ledger.push({ id: `projected:${member.id}:${periodIndex}`, studentId: member.studentId,
                groupId: member.groupId, memberId: member.id, kind: 'charge', periodIndex, date,
                amount, projected: true });
        }
    }
    return { ...snapshot, ledger: ledger.filter(e => !ignored.has(e.id)),
        debtBasis: warnings.length ? 'partial-projection' : 'read-only-projection', warnings: [...new Set(warnings)] };
}
module.exports = { projectCharges };
