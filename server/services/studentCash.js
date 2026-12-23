'use strict';
const { createHash, randomUUID } = require('node:crypto');
const receiptSnapshot = require('./receiptSnapshot');
const TSA = require('./twoSixActivation');
const error = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const METHODS = Object.freeze(['cash', 'card', 'bank', 'payme', 'click', 'uzum', 'humo']);

function authorize(studentId, user, query = {}, operation = 'payment') {
    if (!user || !validId(user.id)) throw error('Avtorizatsiya talab qilinadi', 401);
    if (!['admin', 'rop', 'boshliq'].includes(user.role)
        && !(user.role === 'sales_manager' && operation === 'payment')) throw error('Kassa amaliga ruxsat yo‘q', 403);
    if (!validId(studentId) || !object(query) || Object.keys(query).length) throw error('Talaba yoki so‘rov noto‘g‘ri');
}
async function assertSalesPaymentScope(client, student, user, lock = false) {
    if (user.role !== 'sales_manager') return;
    const leadRef = student.extra_data?.leadRef;
    if (!validId(leadRef?.id) || typeof leadRef.lang !== 'string') throw error('Bu talaba sizning lidingizga biriktirilmagan', 403);
    const { rows: [lead] } = await client.query(`SELECT l.id FROM leads l
        JOIN user_sales_manager_links link ON link.manager_id=l.manager_id
        WHERE l.id=$1 AND l.language=$2 AND l.deleted_at IS NULL
          AND (l.extra_data->>'activeStudentId'=$3
            -- «Darsga yozildi» (vaqtinchalik): lid hali aylanmagan — to'lovning o'zi faollashtiradi
            OR (COALESCE(l.extra_data->>'activeStudentId','')='' AND l.extra_data->'enroll'->>'studentId'=$3))
          AND link.user_id=$4
        ${lock ? 'FOR UPDATE OF l, link' : ''}`, [leadRef.id, leadRef.lang, student.id, user.id]);
    if (!lead) throw error('Bu talaba sizning lidingizga biriktirilmagan', 403);
}
function validDate(value) {
    if (typeof value !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const parsed = new Date(value + 'T00:00:00Z');
    return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function parsePayment(body, key, today) {
    if (!object(body) || Object.keys(body).some(k => !['groupId', 'memberId', 'amount', 'method', 'date', 'note', 'twoSixActivatedAt', 'monthlyPrice'].includes(k))
        || !validId(body.groupId) || !validId(body.memberId)) throw error('To‘lov guruhi yoki ma’lumotlari noto‘g‘ri');
    if (typeof key !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)) throw error('To‘lov so‘rovining UUID kaliti talab qilinadi');
    const raw = body.amount;
    if (typeof raw !== 'number' && !(typeof raw === 'string' && /^[1-9]\d*$/.test(raw))) throw error('Summani butun so‘mda kiriting');
    const amount = Number(raw);
    if (!Number.isSafeInteger(amount) || amount < 1000 || amount > 100000000) throw error('To‘lov 1 000 dan 100 000 000 so‘mgacha bo‘lishi kerak');
    if (!METHODS.includes(body.method)) throw error('To‘lov usulini tanlang');
    if (!validDate(body.date) || !validDate(today) || body.date > today) throw error('To‘lov sanasi noto‘g‘ri yoki kelajakda');
    if (body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 300 || /[\x00-\x1f\x7f]/.test(body.note))) throw error('To‘lov izohi noto‘g‘ri');
    // 2+6 faollashish sanasi (platforma sanasi): orqa sana mumkin, kelajak emas
    if (body.twoSixActivatedAt !== undefined && (!validDate(body.twoSixActivatedAt) || body.twoSixActivatedAt > today || body.twoSixActivatedAt < '2024-01-01'))
        throw error('2+6 faollashish sanasi noto‘g‘ri yoki kelajakda', 400, 'TWOSIX_ACTIVATION_FUTURE');
    return { groupId: body.groupId, memberId: body.memberId, amount, method: body.method, date: body.date,
        note: (body.note || '').trim(), intentKey: key.toLowerCase(), ...(body.twoSixActivatedAt ? { twoSixActivatedAt: body.twoSixActivatedAt } : {}),
        ...(body.monthlyPrice === undefined || body.monthlyPrice === null ? {} : { monthlyPrice: body.monthlyPrice }) };
}
function parseDebit(body, key, today) {
    if (!object(body) || Object.keys(body).some(k => !['groupId','memberId','amount','date','reason'].includes(k))
        || !validId(body.groupId) || !validId(body.memberId)) throw error('Qarz a’zoligi yoki maydonlari noto‘g‘ri');
    if (typeof key !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(key)) throw error('So‘rovning UUID kaliti talab qilinadi');
    if (typeof body.amount !== 'number' && !(typeof body.amount === 'string' && /^[1-9]\d*$/.test(body.amount))) throw error('Summani butun so‘mda kiriting');
    const amount=Number(body.amount);
    if (!Number.isSafeInteger(amount) || amount<1 || amount>100000000) throw error('Qarz 1 dan 100 000 000 so‘mgacha bo‘lishi kerak');
    if (!validDate(body.date) || !validDate(today) || body.date>today) throw error('Qarz sanasi noto‘g‘ri yoki kelajakda');
    if (typeof body.reason!=='string' || !body.reason.trim() || body.reason.length>500 || /[\x00-\x1f\x7f]/.test(body.reason)) throw error('Qarz sababini yozing (500 belgigacha)');
    return {groupId:body.groupId,memberId:body.memberId,amount,date:body.date,method:'',note:body.reason.trim(),intentKey:key.toLowerCase()};
}
function intentHash(studentId, input, operation = 'payment') {
    return createHash('sha256').update(JSON.stringify([operation, studentId, input.groupId, input.memberId,
        input.amount, input.method, input.date, input.note])).digest('hex');
}
function postedBalance(entries) {
    const live = entries.filter(e => !e.voided_at && !e.voided);
    let balance = 0;
    for (const e of live) {
        if (!['charge', 'payment', 'credit', 'adjust', 'debit', 'refund'].includes(e.kind)) throw Error('Unknown ledger kind');
        if (typeof e.amount !== 'number' && !(typeof e.amount === 'string' && /^-?\d+$/.test(e.amount))) throw Error('Invalid ledger amount');
        const amount = Number(e.amount);
        if (!Number.isSafeInteger(amount) || e.kind !== 'adjust' && amount < 0) throw Error('Invalid ledger amount');
        balance += ['charge', 'debit', 'refund'].includes(e.kind) ? -amount : amount;
        if (!Number.isSafeInteger(balance)) throw Error('Unsafe ledger total');
    }
    return live.some(e => ['charge', 'debit', 'adjust'].includes(e.kind))
        ? { amount: balance, basis: 'posted-ledger' } : { amount: null, basis: 'unknown-dues' };
}
function todayTashkent(now) {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
    const part = key => parts.find(p => p.type === key).value;
    return `${part('year')}-${part('month')}-${part('day')}`;
}
function membershipBalance(entries, extra) {
    const debt = extra?.debtAmount;
    return debt != null && ![0, '0'].includes(debt) && !entries.some(e => e.kind === 'adjust' && !e.voided_at)
        ? { amount: null, basis: 'legacy-opening-unknown' } : postedBalance(entries);
}
// A future membership has no posted charge yet. Only a known first-period
// tariff covered by real, non-voided cash can close the linked sales stage.
// This projection never becomes a ledger balance or a receipt.
function futurePrepayment(member, entries, today, extra) {
    if (member.status !== 'active' || !validDate(member.start_date) || member.start_date <= today)
        return { eligible: false, basis: 'not-future' };
    if (extra?.debtAmount != null && ![0, '0'].includes(extra.debtAmount)
        && !entries.some(e => e.kind === 'adjust' && !e.voided_at))
        return { eligible: false, basis: 'legacy-opening-unknown' };
    const live = entries.filter(e => !e.voided_at && !e.voided);
    if (live.some(e => !['payment', 'refund'].includes(e.kind)))
        return { eligible: false, basis: 'posted-or-manual-dues' };
    const discounts = Array.isArray(member.data?.discounts) ? member.data.discounts : [];
    const discount = [...discounts].reverse().find(d => d && !d.removedAt
        && d.from <= member.start_date && (!d.until || member.start_date <= d.until));
    const price = discount ? Number(discount.price) : NaN; // narx faqat o'quvchining o'zidan
    if (!Number.isSafeInteger(price) || price <= 0 || price > 100000000)
        return { eligible: false, basis: 'unknown-tariff' };
    const freezes = Array.isArray(member.data?.freezeHistory) ? member.data.freezeHistory : [];
    if (freezes.some(f => f?.from && member.start_date >= f.from
        && (!f.until || member.start_date <= f.until) && (!f.endedAt || member.start_date < f.endedAt)))
        return { eligible: false, basis: 'frozen-at-start' };
    let paid = 0;
    for (const entry of live) {
        const amount = Number(entry.amount);
        if (!Number.isSafeInteger(amount) || amount < 0) throw Error('Invalid ledger amount');
        paid += entry.kind === 'payment' ? amount : -amount;
        if (!Number.isSafeInteger(paid)) throw Error('Unsafe ledger total');
    }
    return { eligible: paid >= price, basis: 'first-period-prepayment', paid, firstPeriodPrice: price };
}
async function closeLinkedLeadIfEligible(client, student, user, today, expectedGroupId, upsertLeadWithClient, expectedLeadId = null) {
    if (!upsertLeadWithClient) return { closed: false, reason: 'CASH_UNAVAILABLE' };
    const leadRef = student.extra_data?.leadRef;
    if (!validId(leadRef?.id) || typeof leadRef.lang !== 'string'
        || expectedLeadId && leadRef.id !== expectedLeadId) return { closed: false, reason: 'LEAD_LINK_REVIEW' };
    const { rows: [lead] } = await client.query(`SELECT id,language,status,updated_at,extra_data
        FROM leads WHERE id=$1 AND deleted_at IS NULL FOR UPDATE`, [leadRef.id]);
    if (lead?.language !== leadRef.lang || lead.extra_data?.activeStudentId !== student.id
        || lead.extra_data?.activeSelection?.groupId !== expectedGroupId)
        return { closed: false, reason: 'LEAD_LINK_REVIEW' };
    if (lead.status === 'tolov-yopildi') return { closed: true, leadTransition: null, alreadyClosed: true };
    if (lead.status !== 'tolov-jarayonida') return { closed: false, reason: 'LEAD_STAGE_REVIEW' };
    const { rows: members } = await client.query(`SELECT m.id,m.group_id,m.status,m.start_date::text,m.data,g.data AS group_data
        FROM study_group_members m JOIN study_groups g ON g.id=m.group_id
        WHERE m.student_id=$1 AND g.deleted_at IS NULL ORDER BY m.id LIMIT 501 FOR UPDATE OF m`, [student.id]);
    if (members.length > 500) return { closed: false, reason: 'MEMBERSHIP_REVIEW' };
    const selected = members.find(m => m.group_id === expectedGroupId && m.status === 'active');
    if (!selected) return { closed: false, reason: 'MEMBERSHIP_REVIEW' };
    // to'lov atributi (2+6 sinxroni): samarali guruh/a'zolik — CRM balansi bilan bir xil
    const PA = await require('./paymentAttribution').attribution(client);
    const { rows: ledger } = await client.query(`SELECT ${PA.member()} AS member_id,${PA.group()} AS group_id,l.kind,l.amount::text,l.voided_at
        FROM study_ledger l${PA.join()} WHERE l.student_id=$1 AND l.date<=$2::date ORDER BY l.id`, [student.id, today]);
    const memberKeys = new Set(members.map(m => `${m.id}\u0000${m.group_id}`));
    if (ledger.some(e => !e.voided_at && !memberKeys.has(`${e.member_id}\u0000${e.group_id}`)))
        return { closed: false, reason: 'UNMATCHED_LEDGER_REVIEW' };
    const { rows: [settings] } = await client.query("SELECT data FROM json_data WHERE key='studySettings'");
    const courses = Array.isArray(settings?.data?.courses) ? settings.data.courses : [];
    for (const member of members) {
        const entries = ledger.filter(e => e.member_id === member.id && e.group_id === member.group_id);
        if (member.status === 'archived' || member.status === 'frozen') {
            if (entries.length) {
                const balance = membershipBalance(entries, student.extra_data);
                if (balance.amount === null || balance.amount < 0)
                    return { closed: false, reason: 'OTHER_GROUP_DEBT' };
            }
            continue;
        }
        if (member.status !== 'active') return { closed: false, reason: 'MEMBERSHIP_REVIEW' };
        const course = courses.find(c => c?.id === member.group_data?.courseId);
        if (member.start_date > today) {
            const future = futurePrepayment(member, entries, today, student.extra_data);
            if (!future.eligible) return { closed: false, reason: future.basis };
        } else {
            const balance = membershipBalance(entries, student.extra_data);
            if (balance.amount === null || balance.amount < 0)
                return { closed: false, reason: 'UNPAID_DUES' };
        }
    }
    const selectedPayments = ledger.filter(e => e.member_id === selected.id && e.group_id === selected.group_id
        && !e.voided_at && e.kind === 'payment');
    if (!selectedPayments.length) return { closed: false, reason: 'NO_PAYMENT' };
    await upsertLeadWithClient(client, { id: lead.id, updatedAt: lead.updated_at,
        status: 'tolov-yopildi' }, lead.language, { actor: user, canonicalCashClose: true });
    return { closed: true, leadTransition: { id: lead.id, status: 'tolov-yopildi' } };
}
function createService({ pool, enabled = false, now = () => new Date(), upsertLeadWithClient = null }) {
    async function options(studentId, user, query = {}) {
        authorize(studentId, user, query);
        if (enabled !== true) throw error('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
        const today = todayTashkent(now()), client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [config] } = await client.query("SELECT data FROM json_data WHERE key='task9Cash'");
            if (config?.data?.enabled !== true) throw error('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
            const { rows: [student] } = await client.query('SELECT id,name,extra_data FROM students WHERE id=$1', [studentId]);
            if (!student) throw error('Talaba topilmadi', 404);
            await assertSalesPaymentScope(client, student, user);
            const { rows: [actor] } = await client.query('SELECT id FROM users WHERE id=$1', [user.id]);
            if (!actor) throw error('CRM akkaunti topilmadi', 401);
            const { rows: members } = await client.query(`SELECT m.id,m.group_id,m.status,m.data AS member_data,g.data AS group_data FROM study_group_members m
                JOIN study_groups g ON g.id=m.group_id WHERE m.student_id=$1 AND g.deleted_at IS NULL ORDER BY m.group_id,m.id LIMIT 501`, [studentId]);
            if (members.length > 500) throw error('Guruhlar ro‘yxati qo‘lda tekshirilishi kerak', 409, 'MEMBERSHIP_REVIEW');
            const PA = await require('./paymentAttribution').attribution(client);
            const { rows: ledger } = await client.query(`SELECT ${PA.member()} AS member_id,${PA.group()} AS group_id,l.kind,l.amount::text,l.voided_at FROM study_ledger l${PA.join()}
                WHERE l.student_id=$1 AND ${PA.member()}=ANY($2::text[]) AND l.date<=$3::date ORDER BY l.id`, [studentId, members.map(m => m.id), today]);
            const memberships = members.map(m => {
                const balance = membershipBalance(ledger.filter(e => e.member_id === m.id && e.group_id === m.group_id), student.extra_data);
                const statusKnown = ['active', 'frozen', 'archived'].includes(m.status);
                const limit = m.status === 'archived' ? Math.min(100000000, Math.max(0, -(balance.amount ?? 0))) : 100000000;
                const canPay = statusKnown && limit >= 1000;
                return { groupId: m.group_id, memberId: m.id, groupName: typeof m.group_data?.name === 'string' ? m.group_data.name : null,
                    status: m.status, balance: { ...balance, scope: 'membership', memberId: m.id }, canPay,
                    canDebit: user.role !== 'sales_manager' && ['active','frozen'].includes(m.status),
                    maxPaymentAmount: canPay ? limit : null, reason: canPay ? null : statusKnown ? 'ARCHIVED_DEBT_REVIEW' : 'MEMBERSHIP_UNKNOWN' };
            });
            const labels = ['Naqd pul', 'Plastik kartasi', 'Bank hisobi', 'Payme', 'Click', 'Uzum', 'Humo'];
            const program26 = TSA.is26(student.extra_data, members.map(m => m.member_data));
            const twoSix = program26 ? { program: true, activatedAt: TSA.activatedAt(student.extra_data) || null,
                required: !TSA.activatedAt(student.extra_data), question: '2+6 loyihasida qaysi sanadan faollashdi?' } : null;
            const result = { student: { id: student.id, name: student.name }, actorId: actor.id, today, memberships, twoSix,
                methods: METHODS.map((id, i) => ({ id, label: labels[i] })), minPaymentAmount: 1000 };
            await client.query('COMMIT'); return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    }
    async function write(operation, studentId, body, key, user, query = {}) {
        authorize(studentId, user, query, operation);
        if (enabled !== true) throw error('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
        const time = now(), today = todayTashkent(time), input = operation==='payment' ? parsePayment(body,key,today) : parseDebit(body,key,today), hash = intentHash(studentId,input,operation);
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query("SET LOCAL lock_timeout = '5s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            if (upsertLeadWithClient) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const { rows: [config] } = await client.query("SELECT data FROM json_data WHERE key='task9Cash'");
            if (config?.data?.enabled !== true) throw error('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
            const { rows: [student] } = await client.query('SELECT id,name,extra_data FROM students WHERE id=$1 FOR UPDATE', [studentId]);
            if (!student) throw error('Talaba topilmadi', 404);
            await assertSalesPaymentScope(client, student, user, true);
            const { rows: [group] } = await client.query('SELECT id,data FROM study_groups WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [input.groupId]);
            if (!group) throw error('Guruh topilmadi', 404);
            const { rows: [member] } = await client.query('SELECT id,student_id,group_id,status,data FROM study_group_members WHERE id=$1 FOR UPDATE', [input.memberId]);
            if (!member || member.student_id !== studentId || member.group_id !== group.id) throw error('Talaba guruhga mos kelmaydi', 403);
            // 2+6: to'lov kiritilayotganda faollashish sanasi majburiy (bir marta; keyin admin tahrirlaydi)
            if (operation === 'payment' && TSA.is26(student.extra_data, [member.data])
                && !TSA.activatedAt(student.extra_data) && !input.twoSixActivatedAt)
                throw error('2+6 loyihasida qaysi sanadan faollashdi? Sanani kiriting', 409, 'TWOSIX_ACTIVATION_REQUIRED');
            if (!['active', 'frozen', 'archived'].includes(member.status)) throw error('Guruhdagi holat tekshirilishi kerak', 409, 'MEMBERSHIP_UNKNOWN');
            const { rows: [actor] } = await client.query('SELECT id,name FROM users WHERE id=$1', [user.id]);
            // 2026-12-23 (Abdulloh): standart narx yo'q — narxsiz o'quvchidan to'lov olinayotganda oylik narx so'raladi
            if (operation === 'payment' && member.status !== 'archived') {
                const sg = require('./studyGroups');
                const own = (Array.isArray(member.data?.discounts) ? member.data.discounts : []).some(d => d && !d.removedAt && (!d.until || d.until >= today));
                if (!own) {
                    if (input.monthlyPrice === undefined) throw error('Bu o‘quvchiga oylik narx yozilmagan. Narxni kiriting', 409, 'PRICE_REQUIRED');
                    await sg.setMemberPriceInTx(client, group.id, member.id, { price: input.monthlyPrice }, String(actor?.name || user.id).slice(0, 120));
                }
            }
            if (!actor) throw error('CRM akkaunti topilmadi', 401);
            const { rows: claimed } = await client.query(`INSERT INTO study_cash_intents(actor_id,intent_key,operation,student_id,payload_hash)
                VALUES($1,$2,$3,$4,$5) ON CONFLICT(actor_id,intent_key) DO NOTHING RETURNING intent_key`, [user.id,input.intentKey,operation,studentId,hash]);
            if (!claimed.length) {
                const { rows: [stored] } = await client.query('SELECT operation,student_id,payload_hash,result FROM study_cash_intents WHERE actor_id=$1 AND intent_key=$2', [user.id, input.intentKey]);
                if (stored?.operation !== operation || stored.student_id !== studentId || stored.payload_hash !== hash) throw error('So‘rov kaliti boshqa amalga ishlatilgan',409,'INTENT_CONFLICT');
                if (!stored.result) throw error('To‘lov so‘rovi hali yakunlanmagan', 409, 'INTENT_PENDING');
                await client.query('COMMIT'); return stored.result;
            }
            const PA = await require('./paymentAttribution').attribution(client);
            const { rows: before } = await client.query(`SELECT l.kind,l.amount::text,l.voided_at FROM study_ledger l${PA.join()}
                WHERE l.student_id=$1 AND ${PA.group()}=$2 AND ${PA.member()}=$3 AND l.date<=$4::date ORDER BY l.id`, [studentId, group.id, member.id, today]);
            const balanceOf = entries => membershipBalance(entries, student.extra_data);
            const balanceBefore = balanceOf(before);
            if (member.status === 'archived' && (operation!=='payment' || balanceBefore.amount === null || balanceBefore.amount >= 0 || input.amount > -balanceBefore.amount)) {
                throw error('Arxivlangan guruhda faqat aniq mavjud qarz qabul qilinadi', 409, 'ARCHIVED_DEBT_REVIEW');
            }
            const { rows: [entry] } = await client.query(`INSERT INTO study_ledger(student_id,group_id,member_id,kind,amount,date,method,note,created_by)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id::text`,
            [studentId,group.id,member.id,operation,input.amount,input.date,input.method,input.note,actor.name||'']);
            await client.query('INSERT INTO study_cash_operations(ledger_id,kind,actor_id) VALUES($1,$2,$3)', [entry.id,operation,user.id]);
            if (operation === 'payment' && input.twoSixActivatedAt && TSA.is26(student.extra_data, [member.data]) && !TSA.activatedAt(student.extra_data))
                await TSA.save(client, studentId, input.twoSixActivatedAt, { id: user.id, name: actor.name }, 'kassa');
            let receiptId=null;
            if (operation==='payment') {
            const { rows: [settings] } = await client.query("SELECT data FROM json_data WHERE key='studySettings'");
            const course = Array.isArray(settings?.data?.courses) ? settings.data.courses.find(c => c?.id === group.data?.courseId) : null;
            const groupName = typeof group.data?.name === 'string' ? group.data.name : null;
            const courseName = typeof course?.name === 'string' ? course.name : null;
            const cashierName = typeof actor.name === 'string' ? actor.name : '';
            if (typeof student.name !== 'string' || !student.name.trim() || student.name.length > 200
                || groupName?.length > 200 || courseName?.length > 200 || cashierName.length > 120)
                throw error('Chekdagi ism yoki kurs nomi juda uzun. Ma’lumotni tekshiring', 409, 'RECEIPT_NAME_INVALID');
            const snapshot = { version: 1, fiscal: false, issuerName: 'Mavriyat', studentId, studentName: student.name,
                groupId: group.id, groupName,
                courseName,
                amount: input.amount, method: input.method, paidDate: input.date, transactionId: entry.id,
                cashierId: user.id, cashierName, capturedAt: time.toISOString() };
            receiptId = randomUUID(); const serialized = receiptSnapshot.canonicalJson(snapshot);
            await client.query(`INSERT INTO study_receipts(id,payment_ledger_id,snapshot_version,snapshot,snapshot_hash)
                VALUES($1,$2,1,$3::jsonb,$4)`, [receiptId, entry.id, serialized, receiptSnapshot.digest(snapshot)]);
            await client.query(`INSERT INTO study_receipt_deliveries(receipt_id,student_id,state)
                SELECT $1::uuid,$2,'pending' WHERE COALESCE(
                    (SELECT data->>'enabled'='true' FROM json_data WHERE key='task9ReceiptDelivery'),false)`, [receiptId, studentId]);
            }
            const { rows: [audit] } = await client.query(`INSERT INTO study_group_events(student_id,group_id,kind,data,actor)
                VALUES($1,$2,$3,$4::jsonb,$5) RETURNING id::text`,
            [studentId,group.id,'student-'+operation,JSON.stringify({actorId:user.id,transactionId:entry.id,receiptId,intentKey:input.intentKey}),actor.name||'']);
            const balanceAfter = balanceOf([...before, { kind:operation,amount:input.amount }]);
            let leadTransition = null;
            // 2026-12-21: «To'lov qildi» — vaqtinchalik (Darsga yozildi) o'quvchining to'lovi uni o'zi faollashtiradi
            let activatedNow = false;
            if (operation === 'payment' && member.status === 'active' && member.data?.temporary === true && validId(member.data?.fromLeadId) && upsertLeadWithClient) {
                const { rows: [lead] } = await client.query('SELECT * FROM leads WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [member.data.fromLeadId]);
                const en = lead?.extra_data?.enroll || {};
                if (lead && en.studentId === studentId && !lead.extra_data?.activeStudentId) {
                    const { rows: [mrow] } = await client.query('SELECT * FROM study_group_members WHERE id=$1', [member.id]);
                    await require('./studentEnroll').activateInTx(client, { lead, en, m: mrow, user: { ...user, name: actor.name }, date: input.date, upsertLeadWithClient, via: 'kassa' });
                    activatedNow = true;
                }
            }
            if (operation === 'payment' && member.status === 'active') {
                const close = await closeLinkedLeadIfEligible(client, student, user, today, group.id, upsertLeadWithClient);
                leadTransition = close.leadTransition || null;
            }
            const result = { ...(activatedNow ? { activated: true } : {}), intentKey: input.intentKey, transaction: { id:entry.id,kind:operation,studentId,groupId:group.id,memberId:member.id,
                amount: input.amount, method:input.method,date:input.date,note:input.note,...(operation==='debit'?{reason:input.note}:{}) },receiptId,auditId:audit.id,
                balance: { ...balanceAfter, scope: 'membership', memberId: member.id,
                    asOf: time.toISOString(), historical: true }, archivedDebtCollection: member.status === 'archived', leadTransition };
            await client.query('UPDATE study_cash_intents SET result=$3::jsonb WHERE actor_id=$1 AND intent_key=$2', [user.id, input.intentKey, JSON.stringify(result)]);
            await client.query('COMMIT'); return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    }
    async function reconcile(studentId, body, user, query = {}) {
        authorize(studentId, user, query);
        if (enabled !== true) throw error('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
        if (!object(body) || Object.keys(body).sort().join(',') !== 'groupId,leadId'
            || !validId(body.leadId) || !validId(body.groupId)) throw error('Lid va guruhni tekshiring');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query("SET LOCAL lock_timeout = '5s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const { rows: [config] } = await client.query("SELECT data FROM json_data WHERE key='task9Cash'");
            if (config?.data?.enabled !== true) throw error('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
            const { rows: [student] } = await client.query('SELECT id,name,extra_data FROM students WHERE id=$1 FOR UPDATE', [studentId]);
            if (!student) throw error('Talaba topilmadi', 404);
            await assertSalesPaymentScope(client, student, user, true);
            const result = await closeLinkedLeadIfEligible(client, student, user, todayTashkent(now()),
                body.groupId, upsertLeadWithClient, body.leadId);
            await client.query('COMMIT');
            return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    }
    return { payment:(...args)=>write('payment',...args), debit:(...args)=>write('debit',...args), options, reconcile };
}
module.exports = { METHODS,authorize,parsePayment,parseDebit,intentHash,postedBalance,membershipBalance,futurePrepayment,todayTashkent,createService };
