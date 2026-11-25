'use strict';
// Pure read model. No database, migrations, billing writes or notifications.
const { createHash } = require('node:crypto');

function dateKey(value) {
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
        const d = new Date(`${value}T00:00:00Z`);
        return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : '';
    }
    if (!(value instanceof Date) && !(typeof value === 'string' && /T.*(?:Z|[+-]\d{2}:\d{2})$/.test(value))) return '';
    const d = new Date(value);
    return Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(d) : '';
}
const money = value => Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : 0;
function exactFinancialAmount(value) {
    const amount = Number(value);
    if (value === null || value === undefined || value === '' || !Number.isSafeInteger(amount))
        throw new Error('Financial amount is not a safe integer');
    return amount;
}
const sum = values => values.reduce((a, b) => {
    const result = a + b;
    if (!Number.isSafeInteger(result)) throw new Error('Financial sum exceeds safe integer range');
    return result;
}, 0);

function receiptUrl(value) {
    // Evidence may only refer to an existing same-origin uploaded image or PDF.
    return typeof value === 'string' && /^\/uploads\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp|pdf)$/i.test(value) ? value : '';
}

function extractLeadPayments(lead, today) {
    const initial = lead.paymentSurvey || {};
    const closed = lead.paymentClosedSurvey || {};
    const previous = closed.previousPayment;
    const payments = [], issues = [], unresolved = [];
    const add = (part, amount, day, record, reason = '') => {
        if (!money(amount)) return;
        const date = dateKey(day);
        reason ||= !date ? 'payment-date-missing' : date > today ? 'future-payment' : '';
        const entry = { id: `lead:${lead.id}:${part}`, source: 'lead', amount: money(amount), date,
            method: record.paymentMethod || initial.paymentMethod || '',
            receiptUrl: receiptUrl(record.receiptUrl), sourceRef: record.sourcePaymentId || '' };
        if (reason) { issues.push(reason); unresolved.push({ ...entry, reason }); }
        else payments.push(entry);
    };
    const first = previous || initial;
    const firstDate = first.paidDate || first.lastPaymentDate;
    const copied = Object.prototype.hasOwnProperty.call(initial, 'paidAmount') && previous && Object.prototype.hasOwnProperty.call(previous, 'paidAmount');
    const conflict = copied && (Number(initial.paidAmount) !== Number(previous.paidAmount)
        || dateKey(initial.lastPaymentDate) !== dateKey(previous.paidDate));
    const received = Object.prototype.hasOwnProperty.call(closed, 'receivedAmount');
    if (conflict || (received && money(initial.paidAmount))) {
        issues.push('initial-payment-conflict');
        const evidence = money(first.paidAmount) ? first : initial;
        add('initial', evidence.paidAmount, evidence.paidDate || evidence.lastPaymentDate, evidence, 'initial-payment-conflict');
    }
    else add('initial', first.paidAmount, firstDate, first);
    if (received) {
        const conflict = ['closingPaidAmount', 'actualAmount'].some(k => Object.prototype.hasOwnProperty.call(closed, k) && Number(closed[k]) !== Number(closed.receivedAmount))
            || (closed.closedDate && dateKey(closed.closedDate) !== dateKey(closed.receivedDate));
        const reason = conflict ? 'closing-payment-conflict' : !['Ha', 'yes'].includes(closed.transferred) ? 'unconfirmed-payment' : '';
        add('closing', closed.receivedAmount, closed.receivedDate, closed, reason);
    } else if (Object.prototype.hasOwnProperty.call(closed, 'closingPaidAmount')) {
        add('closing', closed.closingPaidAmount, closed.closedDate, closed);
        if (money(closed.actualAmount) && money(closed.actualAmount) !== money(first.paidAmount) + money(closed.closingPaidAmount)) issues.push('cumulative-payment-conflict');
    } else if (closed.debtPaid === 'yes' && money(closed.debtAmount)) {
        add('closing', closed.debtAmount, closed.debtPaidDate, closed);
    } else if (money(closed.actualAmount) || closed.installmentReceived === 'yes') {
        // A cumulative total does not identify the amount/date of a distinct receipt.
        issues.push('unsupported-cumulative-payment');
        add('cumulative', closed.actualAmount, closed.closedDate, closed, 'unsupported-cumulative-payment');
    }
    return { payments, unresolved, issues: [...new Set(issues)] };
}

function schoolRef(lead) {
    const info = lead.pmtInfo || {};
    let school = String(info.school || '');
    if (school === 'xususiy') school = 'xususiy:' + String(info.privateSchool === 'Boshqa' ? info.privateSchoolOther || 'Boshqa' : info.privateSchool || 'Boshqa').trim();
    const grade = /^(\d{1,2})-sinf$/.exec(String(info.grade || ''));
    const letter = String(info.className || '').normalize('NFC').trim().toUpperCase();
    return { key: `${info.region || ''}|${school}`, classKey: grade ? `${Number(grade[1])}-${/^\p{L}{1,3}$/u.test(letter) ? letter : '?'}` : '?' };
}

function courseFor(lead, students, members, groups, courses) {
    const groupIds = members.filter(m => m.status !== 'archived' && students.some(s => s.id === m.studentId)).map(m => m.groupId);
    const active = [...new Set(groupIds.map(id => groups.find(g => g.id === id)?.courseId).filter(Boolean))];
    const direction = lead.englishDirection?.direction || lead.englishPayment?.direction || lead.paymentClosedSurvey?.englishDirection || '';
    if (active.length === 1 && active[0] !== 'c-english') return { id: active[0], ids: active };
    const id = direction.includes('2+6') ? 'c-two-six' : `c-${lead.language || 'english'}`;
    return { id, ids: [...new Set([...active, id])] };
}

function reconcilePayments(candidates, today, issues, options = {}) {
    const unique = new Map(), invalid = new Set(), reasons = new Map();
    const voidIds = new Set(candidates.filter(e => e.voided).map(e => e.id));
    const suppressed = new Set();
    for (const raw of candidates) {
        const date = dateKey(raw.date);
        if (!raw.voided && (!Number.isSafeInteger(Number(raw.amount)) || Number(raw.amount) === 0)) continue;
        const entry = { id: raw.id, source: raw.source, courseId: raw.courseId, groupId: raw.groupId || '',
            amount: Number.isSafeInteger(Number(raw.amount)) ? Number(raw.amount) : 0, date, method: String(raw.method || '').slice(0, 40),
            receiptUrl: receiptUrl(raw.receiptUrl), sourceRef: String(raw.sourceRef || '') };
        if (!raw.voided && (!date || date > today)) {
            const reason = !date ? 'payment-date-missing' : 'future-payment';
            issues.push(reason);
            invalid.add(entry.id); reasons.set(entry.id, reason);
        }
        const old = unique.get(entry.id);
        if (old && JSON.stringify(old) !== JSON.stringify(entry)) { invalid.add(entry.id); issues.push('source-record-conflict'); }
        else unique.set(entry.id, entry);
    }
    // Collapse connected explicit references, including chains and multiple mirrors.
    const links = new Map([...unique.keys()].map(id => [id, new Set()]));
    for (const entry of unique.values()) {
        if (!entry.sourceRef || !unique.has(entry.sourceRef)) continue;
        links.get(entry.id).add(entry.sourceRef);
        links.get(entry.sourceRef).add(entry.id);
    }
    const visited = new Set();
    for (const id of unique.keys()) {
        if (visited.has(id)) continue;
        const component = [], pending = [id];
        while (pending.length) {
            const next = pending.pop();
            if (visited.has(next)) continue;
            visited.add(next); component.push(unique.get(next));
            pending.push(...links.get(next));
        }
        if (component.some(e => voidIds.has(e.id))) { component.forEach(e => suppressed.add(e.id)); continue; }
        if (component.length < 2) continue;
        if (component.some(e => invalid.has(e.id) || e.amount !== component[0].amount || e.date !== component[0].date)) {
            component.forEach(e => invalid.add(e.id)); issues.push('source-record-conflict');
        } else {
            component.sort((a, b) => Number(b.source === 'ledger') - Number(a.source === 'ledger') || a.id.localeCompare(b.id));
            component.slice(1).forEach(e => suppressed.add(e.id));
        }
    }
    const byValue = new Map();
    for (const entry of unique.values()) {
        if (invalid.has(entry.id) || suppressed.has(entry.id)) continue;
        const key = `${entry.date}|${entry.amount}`;
        if (!byValue.has(key)) byValue.set(key, []);
        byValue.get(key).push(entry);
    }
    for (const entries of byValue.values()) {
        if (new Set(entries.map(e => e.source)).size <= 1) continue;
        issues.push('cross-source-overlap');
        // The posted journal is known cash, even when a legacy mirror is
        // ambiguous. Keep that subtotal, but never assert the old copy is a
        // duplicate without an explicit reference.
        const hasJournal = entries.some(e => e.source === 'ledger');
        entries.filter(e => !hasJournal || e.source !== 'ledger').forEach(e => { invalid.add(e.id); reasons.set(e.id, 'cross-source-overlap'); });
    }
    if (options.unresolved) options.unresolved.push(...[...unique.values()].filter(e => invalid.has(e.id) && !suppressed.has(e.id)).map(e => ({ ...e, reason: reasons.get(e.id) || 'source-record-conflict' })));
    return [...unique.values()].filter(e => !invalid.has(e.id) && !suppressed.has(e.id)).sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id));
}

function studentDebt(students, lead, ledger, payments, today) {
    const live = ledger.filter(e => !e.voided && dateKey(e.date) && dateKey(e.date) <= today);
    const hasBasis = live.some(e => ['charge','debit','adjust'].includes(e.kind));
    if (!hasBasis) {
        const debt = Math.max(0, ...students.map(s => money(s.debtAmount)), money(lead.paymentSurvey?.debtAmount));
        const dates = students.map(s => dateKey(s.paymentDueDate)).filter(Boolean).sort();
        const dueDate = dates[0] || dateKey(lead.paymentSurvey?.nextPaymentDate);
        const settled = lead.paymentClosedSurvey?.noDebtConfirmed === true && !students.some(s => money(s.debtAmount));
        return { debt: settled ? 0 : debt, dueDate, debtBasis: 'legacy' };
    }
    const charges = sum(live.filter(e => ['charge','debit'].includes(e.kind)).map(e => money(e.amount)));
    const adjustments = sum(live.filter(e => ['credit', 'adjust'].includes(e.kind)).map(e => Number(e.amount) || 0));
    const openingDate = live.filter(e => e.kind === 'adjust').map(e => dateKey(e.date)).sort().at(-1) || '';
    const settlement = sum(payments.filter(p => !openingDate || p.source === 'ledger' || p.date > openingDate).map(p => p.amount));
    const debt = Math.max(0, charges - adjustments - settlement);
    const dueDate = live.filter(e => ['charge','debit'].includes(e.kind) || (e.kind === 'adjust' && e.amount < 0)).map(e => dateKey(e.date)).sort()[0] || '';
    return { debt, dueDate: debt ? dueDate : '', debtBasis: 'ledger-current' };
}

function cashSummary(payments, today, filter) {
    const received = values => sum(values.filter(p => p.amount > 0).map(p => p.amount));
    const inPeriod = p => (!filter.dateFrom || p.date >= filter.dateFrom) && (!filter.dateTo || p.date <= filter.dateTo);
    const totalReceived = received(payments);
    const refunded = -sum(payments.filter(p => p.amount < 0).map(p => p.amount));
    const todayPayments=payments.filter(p=>p.date===today),periodPayments=payments.filter(inPeriod);
    const refundSum=values=>-sum(values.filter(p=>p.amount<0).map(p=>p.amount));
    const todayReceived=received(todayPayments),todayRefunded=refundSum(todayPayments);
    const periodReceived=received(periodPayments),periodRefunded=refundSum(periodPayments);
    return { totalReceived, refunded, netReceived: totalReceived - refunded,
        todayReceived,todayRefunded,todayNet:todayReceived-todayRefunded,
        periodReceived,periodRefunded,periodNet:periodReceived-periodRefunded };
}

function calculateSchoolFinance(snapshot, filter, now = new Date()) {
    const today = dateKey(now), rows = [], people = new Map();
    const courses = new Map(snapshot.courses.map(c => [c.id, { id: c.id, name: c.name, price: c.price || 0 }]));
    const leads = new Map(snapshot.leads.map(l => [l.id, l]));
    const groups = new Map(snapshot.groups.map(g => [g.id, g]));
    for (const student of snapshot.students) {
        if (student.isStaffDemo || student.demoForEmployeeId || student.isTrial) continue;
        const linked = leads.get(student.leadRef?.id);
        if (!linked || linked.deletedAt || (student.leadRef.lang && student.leadRef.lang !== linked.language)) continue;
        if (filter.leadId && linked.id !== filter.leadId) continue;
        const ref = schoolRef(linked);
        if (ref.key !== filter.key || (filter.classKey && ref.classKey !== filter.classKey)) continue;
        if (filter.studentId && student.id !== filter.studentId) continue;
        if (!people.has(linked.id)) people.set(linked.id, { lead: linked, students: [], ref });
        people.get(linked.id).students.push(student);
    }
    for (const person of people.values()) {
        const { lead, students, ref } = person;
        const ids = new Set(students.map(s => s.id));
        const course = courseFor(lead, students, snapshot.members, snapshot.groups, snapshot.courses);
        const extracted = extractLeadPayments(lead, today), issues = extracted.issues;
        if (ids.size > 1) issues.push('multiple-student-profiles');
        const ledger = snapshot.ledger.filter(e => ids.has(e.studentId)).map(e => ({ ...e, amount: exactFinancialAmount(e.amount) }));
        const ledgerPayments = ledger.filter(e => e.kind === 'payment' || e.kind === 'refund').map(e => ({
            ...e, id: `ledger:${e.id}`, source: 'ledger',
            amount: e.kind === 'refund' ? -money(e.amount) : Number(e.amount), courseId: groups.get(e.groupId)?.courseId || course.id,
        }));
        const legacy = snapshot.legacyPayments.filter(p => ids.has(p.studentId)).map(p => ({
            ...p, id: `legacy:${p.id}`, amount: exactFinancialAmount(p.paid), source: 'legacy', courseId: course.id,
        }));
        const refunds = (snapshot.refunds || []).filter(p => ids.has(p.studentId) || p.leadId === lead.id).map(p => ({
            ...p, id: `refund:${p.id}`, amount: -exactFinancialAmount(p.amount), source: 'refund', courseId: p.courseId || course.id,
        }));
        const candidates = [...extracted.payments.map(p => ({ ...p, courseId: course.id })), ...ledgerPayments, ...legacy, ...refunds];
        const unresolved = extracted.unresolved.map(p => ({ ...p, courseId: course.id }));
        const payments = reconcilePayments(candidates, today, issues, { unresolved });
        const settlements = reconcilePayments(candidates, today, [], { settlement: true });
        let balance;
        if (students.length === 1) balance = studentDebt(students, lead, ledger, settlements, today);
        else {
            if (extracted.payments.length) issues.push('debt-allocation-unresolved');
            const balances = students.map(student => {
                const ownLedger = ledger.filter(e => e.studentId === student.id);
                const ownIds = new Set(ownLedger.map(e => `ledger:${e.id}`));
                const ownLegacy = new Set(snapshot.legacyPayments.filter(e => e.studentId === student.id).map(e => `legacy:${e.id}`));
                const ownRefunds = new Set((snapshot.refunds || []).filter(e => e.studentId === student.id).map(e => `refund:${e.id}`));
                return studentDebt([student], {}, ownLedger, settlements.filter(e => ownIds.has(e.id) || ownLegacy.has(e.id) || ownRefunds.has(e.id)), today);
            });
            balance = { debt: sum(balances.map(b => b.debt)), dueDate: balances.filter(b => b.debt).map(b => b.dueDate).filter(Boolean).sort()[0] || '', debtBasis: 'per-profile' };
        }
        if (balance.debt && !balance.dueDate) issues.push('debt-date-missing');
        const courseIds = [...new Set([...course.ids, ...payments.map(p => p.courseId)])];
        courseIds.forEach(id => { if (!courses.has(id)) courses.set(id, { id, name: id.replace(/^c-/, ''), price: 0 }); });
        rows.push({ id: `lead:${lead.id}`, leadId: lead.id, lang: lead.language, name: lead.name || students[0]?.name || '',
            phone: lead.phone || students[0]?.phone || '', classKey: ref.classKey,
            studentIds: [...ids].sort(), courses: courseIds.map(id => courses.get(id)),
            groups: [...new Set(snapshot.members.filter(m => ids.has(m.studentId) && m.status !== 'archived').map(m => groups.get(m.groupId)?.name).filter(Boolean))],
            ...balance, debtScope: 'student-all-courses', payments, unresolved,
            issues: [...new Set(issues)], ...cashSummary(payments, today, filter) });
    }
    const inPeriod = p => (!filter.dateFrom || p.date >= filter.dateFrom) && (!filter.dateTo || p.date <= filter.dateTo);
    const q = String(filter.q || '').toLocaleLowerCase('uz');
    const filtered = rows.filter(row => !filter.courseId || row.courses.some(c => c.id === filter.courseId))
        .filter(row => !q || `${row.name} ${row.phone}`.toLocaleLowerCase('uz').includes(q)
            || (q.replace(/\D/g, '').length >= 3 && row.phone.replace(/\D/g, '').includes(q.replace(/\D/g, ''))))
        .filter(row => filter.debt === 'due' ? row.debt > 0 : filter.debt === 'clear' ? row.debt === 0 : true)
        .map(row => {
            const payments = row.payments.filter(p => !filter.courseId || p.courseId === filter.courseId);
            return { ...row, payments, unresolved: row.unresolved.filter(p => !filter.courseId || p.courseId === filter.courseId), ...cashSummary(payments, today, filter) };
        }).filter(row => !(filter.dateFrom || filter.dateTo) || [...row.payments, ...row.unresolved].some(inPeriod))
        .sort((a, b) => a.name.localeCompare(b.name, 'uz') || a.id.localeCompare(b.id));
    const allPayments = filtered.flatMap(row => row.payments);
    const summary = { students: filtered.length, ...cashSummary(allPayments, today, filter),
        debt: sum(filtered.map(row => row.debt)), isComplete: !filtered.some(row => row.issues.length) && !(snapshot.warnings || []).length };
    const courseRows = [...courses.values()].map(course => {
        const enrolled = filtered.filter(row => row.courses.some(c => c.id === course.id));
        const payments = allPayments.filter(p => p.courseId === course.id);
        return { ...course, students: enrolled.length, received: cashSummary(payments, today, filter).totalReceived,
            ...cashSummary(payments, today, filter) };
    }).filter(c => c.students || c.received).filter(c => !filter.courseId || c.id === filter.courseId);
    const snapshotVersion = createHash('sha256').update(JSON.stringify({ rows: filtered, summary, courses: courseRows, basis: snapshot.debtBasis, warnings: snapshot.warnings })).digest('hex').slice(0, 24);
    const evidencePage = filter.paymentPage || 1, offset = (evidencePage - 1) * 25;
    return { key: filter.key, classKey: filter.classKey, today, attribution: 'current-school-and-manager',
        summary, courses: courseRows, courseOptions: [...courses.values()].filter(c => rows.some(r => r.courses.some(x => x.id === c.id))), snapshotVersion,
        data: filtered.slice((filter.page - 1) * filter.pageSize, filter.page * filter.pageSize).map(row => ({ ...row,
            financeVersion: createHash('sha256').update(JSON.stringify(row)).digest('hex').slice(0, 24),
            payments: row.payments.slice(offset, offset + 25), unresolved: row.unresolved.slice(offset, offset + 25),
            paymentCount: row.payments.length, unresolvedCount: row.unresolved.length, evidencePage,
            hasMoreEvidence: Math.max(row.payments.length, row.unresolved.length) > offset + 25 })),
        pagination: { page: filter.page, pageSize: filter.pageSize, totalItems: filtered.length, totalPages: Math.ceil(filtered.length / filter.pageSize) },
        debtBasis: snapshot.debtBasis || 'posted-ledger', warnings: snapshot.warnings || [], generatedAt: now.toISOString() };
}

module.exports = { dateKey, receiptUrl, extractLeadPayments, schoolRef, reconcilePayments, studentDebt, calculateSchoolFinance };
