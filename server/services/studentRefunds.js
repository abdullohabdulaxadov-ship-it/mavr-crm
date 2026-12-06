'use strict';
const { createHash, randomUUID } = require('node:crypto');
const { authorize, METHODS, membershipBalance, todayTashkent } = require('./studentCash');
const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
const numericId = value => typeof value === 'string' && /^[1-9]\d*$/.test(value) && Number.isSafeInteger(Number(value));
const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const reasonValid = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 500 && !/[\x00-\x1f\x7f]/.test(value);
function parseRequest(body, key) {
    if (!record(body) || Object.keys(body).some(k => !['originalPaymentId', 'amount', 'reason'].includes(k))
        || !numericId(body.originalPaymentId) || !Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > 100000000
        || !reasonValid(body.reason) || !uuid(key)) throw fail('Qaytarish so‘rovi noto‘g‘ri');
    return { originalPaymentId: body.originalPaymentId, amount: body.amount, reason: body.reason.trim(), intentKey: key.toLowerCase() };
}
function parseDecision(body, key) {
    if (!record(body) || Object.keys(body).some(k => !['decision', 'expectedRevision', 'reason', 'method'].includes(k))
        || !['approve', 'reject'].includes(body.decision) || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1
        || !reasonValid(body.reason) || !uuid(key)
        || (body.decision === 'approve' ? !METHODS.includes(body.method) : body.method !== undefined)) throw fail('Qaytarish qarori noto‘g‘ri');
    return { decision: body.decision, expectedRevision: body.expectedRevision, reason: body.reason.trim(),
        ...(body.decision === 'approve' ? { method: body.method } : {}), intentKey: key.toLowerCase() };
}
function authorizeApproval(user) {
    if (!user?.id) throw fail('Avtorizatsiya talab qilinadi', 401);
    if (!['admin', 'rop', 'boshliq'].includes(user.role) || user.realRole === 'administrator') throw fail('Qaytarishni tasdiqlashga ruxsat yo‘q', 403);
}
function parsePages(query = {}) {
    if (!record(query) || Object.keys(query).some(k => !['page','requestPage','pageSize'].includes(k))) throw fail('Sahifalash parametrlari noto‘g‘ri');
    const read = (name, fallback, max) => {
        if (query[name] === undefined) return fallback;
        if (typeof query[name] !== 'string' || !/^[1-9]\d*$/.test(query[name]) || Number(query[name]) > max)
            throw fail('Sahifalash parametrlari noto‘g‘ri');
        return Number(query[name]);
    };
    return { page:read('page',1,10000),requestPage:read('requestPage',1,10000),pageSize:read('pageSize',25,100) };
}

function createService({ pool, enabled = false, now = () => new Date() }) {
    const enabledCheck = () => { if (enabled !== true) throw fail('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED'); };
    const digest = parts => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
    async function transaction(payrollLock, work) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout='10s'");
            await client.query("SET LOCAL lock_timeout='5s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            if (payrollLock) await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['studyPayroll']);
            const { rows: [config] } = await client.query("SELECT data FROM json_data WHERE key='task9Cash'");
            if (config?.data?.enabled !== true) throw fail('Yangi kassa hali yoqilmagan', 409, 'CASH_DISABLED');
            const result = await work(client);
            await client.query('COMMIT'); return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    }
    async function context(client, studentId, originalId, user) {
        const { rows: [before] } = await client.query(`SELECT id::text,student_id,group_id,member_id FROM study_ledger WHERE id=$1`, [originalId]);
        if (!before) throw fail('Asl to‘lov topilmadi', 404);
        if (before.student_id !== studentId) throw fail('To‘lov bu talabaga tegishli emas', 403);
        const { rows: [student] } = await client.query('SELECT id,extra_data FROM students WHERE id=$1 FOR UPDATE', [studentId]);
        if (!student) throw fail('Talaba topilmadi', 404);
        const { rows: [group] } = await client.query('SELECT id FROM study_groups WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [before.group_id]);
        if (!group) throw fail('Asl guruh topilmadi', 404);
        const { rows: [member] } = await client.query('SELECT id,student_id,group_id FROM study_group_members WHERE id=$1 FOR UPDATE', [before.member_id]);
        if (!member || member.student_id !== studentId || member.group_id !== group.id) throw fail('To‘lov a’zoligi mos emas', 403);
        const { rows: [original] } = await client.query(`SELECT id::text,student_id,group_id,member_id,kind,amount::text,date::text,
            method,voided_at FROM study_ledger WHERE id=$1 FOR UPDATE`, [originalId]);
        if (!original || original.student_id !== studentId || original.group_id !== group.id || original.member_id !== member.id
            || original.kind !== 'payment' || original.voided_at || !Number.isSafeInteger(Number(original.amount)) || Number(original.amount) < 1)
            throw fail('Asl to‘lov qaytarishga yaroqsiz', 409, 'ORIGINAL_NOT_ELIGIBLE');
        const { rows: [managed] } = await client.query(`SELECT o.ledger_id FROM study_cash_operations o
            JOIN study_receipts r ON r.payment_ledger_id=o.ledger_id WHERE o.ledger_id=$1 AND o.kind='payment'`, [originalId]);
        if (!managed) throw fail('Tarixiy to‘lovning avvalgi qaytarishlari aniq bog‘lanmagan. Qo‘lda solishtiring.', 409, 'RECONCILIATION_REQUIRED');
        // 2+6 to'lov atributi: hisobotda boshqa guruhga hisoblanadigan to'lov — qaytarish va maosh tekshiruvi guruhi aniq emas
        const PA = await require('./paymentAttribution').attribution(client);
        if (PA.on) {
            const { rows: [attr] } = await client.query('SELECT group_id FROM study_payment_attribution WHERE ledger_id=$1', [originalId]);
            if (attr) throw fail('Bu to‘lov 2+6 sinxroni bilan boshqa guruhga atribut qilingan — qaytarishdan oldin rahbarga murojaat qiling', 409, 'ATTRIBUTED_PAYMENT_REVIEW');
        }
        const { rows: [actor] } = await client.query('SELECT id,name FROM users WHERE id=$1', [user.id]);
        if (!actor) throw fail('CRM akkaunti topilmadi', 401);
        return { student, group, member, original, actor };
    }
    async function claim(client, user, key, operation, studentId, hash) {
        const { rows: inserted } = await client.query(`INSERT INTO study_cash_intents(actor_id,intent_key,operation,student_id,payload_hash)
            VALUES($1,$2,$3,$4,$5) ON CONFLICT(actor_id,intent_key) DO NOTHING RETURNING intent_key`,
        [user.id,key,operation,studentId,hash]);
        if (inserted.length) return null;
        const { rows: [saved] } = await client.query(`SELECT operation,student_id,payload_hash,result FROM study_cash_intents
            WHERE actor_id=$1 AND intent_key=$2`, [user.id,key]);
        if (!saved || saved.operation !== operation || saved.student_id !== studentId || saved.payload_hash !== hash)
            throw fail('So‘rov kaliti boshqa amalga ishlatilgan', 409, 'INTENT_CONFLICT');
        if (!saved.result) throw fail('So‘rov hali yakunlanmagan', 409, 'INTENT_PENDING');
        return saved.result;
    }
    async function finish(client, user, key, result) {
        await client.query('UPDATE study_cash_intents SET result=$3::jsonb WHERE actor_id=$1 AND intent_key=$2',
            [user.id,key,JSON.stringify(result)]);
        return result;
    }
    async function audit(client, context, kind, data) {
        const { rows: [event] } = await client.query(`INSERT INTO study_group_events(student_id,group_id,kind,data,actor)
            VALUES($1,$2,$3,$4::jsonb,$5) RETURNING id::text`,
        [context.student.id,context.group.id,kind,JSON.stringify(data),context.actor.name || '']);
        return event.id;
    }
    async function available(client, original) {
        const { rows: [used] } = await client.query(`SELECT COALESCE(sum(amount),0)::text AS used FROM study_refund_requests
            WHERE original_payment_id=$1 AND state='approved'`, [original.id]);
        const remaining = Number(original.amount) - Number(used.used);
        if (!Number.isSafeInteger(remaining) || remaining < 0) throw fail('Qaytarish qoldig‘i tekshirilishi kerak', 409, 'RECONCILIATION_REQUIRED');
        return remaining;
    }
    async function options(studentId, user, query = {}) {
        authorize(studentId,user,{}); enabledCheck();
        const pages=parsePages(query), client=await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout='10s'");
            const { rows: [config] } = await client.query("SELECT data FROM json_data WHERE key='task9Cash'");
            if (config?.data?.enabled !== true) throw fail('Yangi kassa hali yoqilmagan',409,'CASH_DISABLED');
            const { rows: [student] } = await client.query('SELECT id,name FROM students WHERE id=$1',[studentId]);
            if (!student) throw fail('Talaba topilmadi',404);
            const { rows: [actor] } = await client.query('SELECT id FROM users WHERE id=$1',[user.id]);
            if (!actor) throw fail('CRM akkaunti topilmadi',401);
            const { rows: paid } = await client.query(`SELECT l.id::text,l.student_id,l.group_id,l.member_id,l.amount::text,l.date::text,l.method,
                g.data->>'name' AS group_name,r.id::text AS receipt_id,
                COALESCE((SELECT sum(rr.amount) FROM study_refund_requests rr WHERE rr.original_payment_id=l.id AND rr.state='approved'),0)::text AS used
                FROM study_ledger l JOIN study_cash_operations o ON o.ledger_id=l.id AND o.kind='payment'
                JOIN study_receipts r ON r.payment_ledger_id=l.id
                JOIN study_group_members m ON m.id=l.member_id AND m.student_id=$1 AND m.group_id=l.group_id
                JOIN study_groups g ON g.id=l.group_id AND g.deleted_at IS NULL
                WHERE l.student_id=$1 AND l.kind='payment' AND l.voided_at IS NULL
                ORDER BY l.date DESC,l.id DESC LIMIT $2 OFFSET $3`,
            [studentId,pages.pageSize+1,(pages.page-1)*pages.pageSize]);
            const { rows: requests } = await client.query(`SELECT q.id::text,q.original_payment_id::text,q.amount::text,q.reason,q.state,q.revision,
                q.requested_at,q.decided_at,l.date::text AS original_date
                FROM study_refund_requests q JOIN study_ledger l ON l.id=q.original_payment_id
                WHERE q.student_id=$1 AND l.student_id=$1 ORDER BY q.requested_at DESC,q.id DESC LIMIT $2 OFFSET $3`,
            [studentId,pages.pageSize+1,(pages.requestPage-1)*pages.pageSize]);
            const result = { student:{id:student.id,name:student.name},actorId:actor.id,today:todayTashkent(now()),
                canApprove:['admin','rop','boshliq'].includes(user.role) && user.realRole !== 'administrator',
                methods:METHODS.map((id,i)=>({id,label:['Naqd pul','Plastik kartasi','Bank hisobi','Payme','Click','Uzum','Humo'][i]})),
                payments:paid.slice(0,pages.pageSize).map(p=>({id:p.id,studentId:p.student_id,groupId:p.group_id,memberId:p.member_id,
                    groupName:p.group_name||null,amount:Number(p.amount),remaining:Number(p.amount)-Number(p.used),date:p.date,
                    method:p.method,receiptId:p.receipt_id})),
                requests:requests.slice(0,pages.pageSize).map(r=>({id:r.id,originalPaymentId:r.original_payment_id,amount:Number(r.amount),
                    reason:r.reason,state:r.state,revision:Number(r.revision),requestedAt:r.requested_at.toISOString(),
                    decidedAt:r.decided_at?.toISOString()||null,originalDate:r.original_date})),
                page:pages.page,requestPage:pages.requestPage,pageSize:pages.pageSize,
                hasMorePayments:paid.length>pages.pageSize,hasMoreRequests:requests.length>pages.pageSize };
            await client.query('COMMIT'); return result;
        } catch(err) { await client.query('ROLLBACK').catch(()=>{}); throw err; }
        finally { client.release(); }
    }
    async function request(studentId, body, key, user, query = {}) {
        authorize(studentId,user,query); enabledCheck();
        const input = parseRequest(body,key), hash = digest(['refund-request',studentId,input.originalPaymentId,input.amount,input.reason]);
        return transaction(false, async client => {
            const ctx = await context(client,studentId,input.originalPaymentId,user);
            const replay = await claim(client,user,input.intentKey,'refund-request',studentId,hash);
            if (replay) return replay;
            const remaining = await available(client,ctx.original);
            if (input.amount > remaining) throw fail('Qaytarish summasi qolgan to‘lovdan oshdi', 409, 'REFUND_EXCEEDS_REMAINING');
            const { rows: [created] } = await client.query(`INSERT INTO study_refund_requests(id,original_payment_id,student_id,group_id,member_id,amount,reason,requested_by)
                VALUES($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id::text,requested_at,revision`,
            [randomUUID(),input.originalPaymentId,studentId,ctx.group.id,ctx.member.id,input.amount,input.reason,user.id]);
            const auditId = await audit(client,ctx,'student-refund-request',
                { actorId:user.id,requestId:created.id,originalPaymentId:input.originalPaymentId,amount:input.amount,intentKey:input.intentKey });
            return finish(client,user,input.intentKey,{ id:created.id,originalPaymentId:input.originalPaymentId,amount:input.amount,
                reason:input.reason,state:'pending',revision:Number(created.revision),requestedAt:created.requested_at.toISOString(),
                remainingAtRequest:remaining,transaction:null,auditId,intentKey:input.intentKey });
        });
    }
    async function decide(studentId, requestId, body, key, user, query = {}) {
        authorize(studentId,user,query); authorizeApproval(user); enabledCheck();
        if (!uuid(requestId)) throw fail('Qaytarish so‘rovi IDsi noto‘g‘ri');
        const input = parseDecision(body,key), hash = digest(['refund-decision',studentId,requestId,input.decision,input.expectedRevision,input.reason,input.method || '']);
        return transaction(true, async client => {
            const { rows: [pointer] } = await client.query('SELECT student_id,original_payment_id::text FROM study_refund_requests WHERE id=$1', [requestId]);
            if (!pointer) throw fail('Qaytarish so‘rovi topilmadi', 404);
            if (pointer.student_id !== studentId) throw fail('Qaytarish boshqa talabaga tegishli', 403);
            const ctx = await context(client,studentId,pointer.original_payment_id,user);
            const { rows: [pending] } = await client.query(`SELECT id::text,original_payment_id::text,student_id,group_id,member_id,
                amount::text,reason,state,revision FROM study_refund_requests WHERE id=$1 FOR UPDATE`, [requestId]);
            if (!pending || pending.student_id !== studentId || pending.original_payment_id !== ctx.original.id
                || pending.group_id !== ctx.group.id || pending.member_id !== ctx.member.id) throw fail('Qaytarish konteksti mos emas', 403);
            const replay = await claim(client,user,input.intentKey,'refund-decision',studentId,hash);
            if (replay) return replay;
            if (pending.state !== 'pending' || Number(pending.revision) !== input.expectedRevision)
                throw fail('Qaytarish so‘rovi yangilangan. Qayta ko‘rib chiqing.', 409, 'REFUND_STALE');
            let transactionResult = null, reviewId = null;
            if (input.decision === 'approve') {
                if (Number(pending.amount) > await available(client,ctx.original))
                    throw fail('Qaytarish summasi qolgan to‘lovdan oshdi', 409, 'REFUND_EXCEEDS_REMAINING');
            }
            const state = input.decision === 'approve' ? 'approved' : 'rejected';
            await client.query(`UPDATE study_refund_requests SET state=$2,revision=revision+1,decided_by=$3,
                decided_at=now(),decision_reason=$4 WHERE id=$1`, [requestId,state,user.id,input.reason]);
            if (state === 'approved') {
                const date = todayTashkent(now());
                const { rows: [entry] } = await client.query(`INSERT INTO study_ledger(student_id,group_id,member_id,kind,amount,date,method,note,created_by)
                    VALUES($1,$2,$3,'refund',$4,$5,$6,$7,$8) RETURNING id::text`,
                [studentId,ctx.group.id,ctx.member.id,pending.amount,date,input.method,input.reason,ctx.actor.name || '']);
                await client.query(`INSERT INTO study_cash_operations(ledger_id,kind,actor_id,original_payment_id,refund_request_id)
                    VALUES($1,'refund',$2,$3,$4)`, [entry.id,user.id,ctx.original.id,requestId]);
                const month = ctx.original.date.slice(0,7);
                const { rows: [policy] } = await client.query("SELECT data FROM json_data WHERE key='studyPayroll'");
                const { rows: [payroll] } = await client.query(`SELECT data FROM study_payroll_months WHERE group_id=$1 AND month=$2`, [ctx.group.id,month]);
                const evidence = { originalPaymentId:ctx.original.id,originalPaymentDate:ctx.original.date,
                    policyRevision:policy?.data?.revision || null,
                    approvedVersionIds:Array.isArray(payroll?.data?.versions) ? payroll.data.versions.map(v=>v.id).filter(Boolean) : [] };
                reviewId = randomUUID();
                await client.query(`INSERT INTO study_cash_payroll_reviews(id,refund_entry_id,original_payment_id,group_id,earning_month,evidence)
                    VALUES($1,$2,$3,$4,$5,$6::jsonb)`, [reviewId,entry.id,ctx.original.id,ctx.group.id,month,JSON.stringify(evidence)]);
                transactionResult = { id:entry.id,kind:'refund',studentId,groupId:ctx.group.id,memberId:ctx.member.id,
                    originalPaymentId:ctx.original.id,amount:Number(pending.amount),method:input.method,date,reason:pending.reason };
            }
            const auditId = await audit(client,ctx,'student-refund-'+input.decision,
                { actorId:user.id,requestId,originalPaymentId:ctx.original.id,refundEntryId:transactionResult?.id || null,
                    reviewId,decisionReason:input.reason,intentKey:input.intentKey });
            const result = { id:requestId,originalPaymentId:ctx.original.id,state,revision:input.expectedRevision+1,
                transaction:transactionResult,reviewId,auditId,intentKey:input.intentKey };
            if (transactionResult) {
                const { rows: ledger } = await client.query(`SELECT kind,amount::text,voided_at FROM study_ledger
                    WHERE student_id=$1 AND group_id=$2 AND member_id=$3 AND date<=$4::date ORDER BY id`,
                [studentId,ctx.group.id,ctx.member.id,todayTashkent(now())]);
                result.balance = { ...membershipBalance(ledger,ctx.student.extra_data),scope:'membership',memberId:ctx.member.id,
                    historical:true,asOf:now().toISOString() };
            }
            return finish(client,user,input.intentKey,result);
        });
    }
    return { options, request, decide };
}

module.exports = { parseRequest, parseDecision, parsePages, authorizeApproval, createService };
