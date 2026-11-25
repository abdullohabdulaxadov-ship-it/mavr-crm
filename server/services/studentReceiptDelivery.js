'use strict';

const { randomUUID } = require('node:crypto');
const { checked, receiptIdOK } = require('./studentReceipts');
const parentService = require('./studyParents');
const telegramApi = require('./telegramApi');

const line = value => String(value == null ? '' : value).replace(/[\r\n\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200);
const result = row => ({ state: row.state, reason: row.reason || null });
const receiptColumns = `r.id::text,r.snapshot_version,r.snapshot,r.snapshot_hash,
    l.id::text AS payment_id,l.student_id,l.group_id,l.kind,l.amount::text,l.date::text,l.voided_at`;
const validStudent = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const reviewKeyOK = value => typeof value === 'string'
    && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);

function message(receipt) {
    const s = receipt.snapshot;
    return [
        `${line(s.issuerName)} — to‘lov cheki (fiskal chek emas)`,
        `Talaba: ${line(s.studentName)}`,
        `Guruh: ${line(s.groupName || s.groupId)}`,
        `Sana: ${s.paidDate}`,
        `Summa: ${s.amount.toLocaleString('en-US').replace(/,/g, ' ')} so‘m`,
        `To‘lov usuli: ${line(s.method)}`,
        `Chek ID: ${receipt.id}`,
    ].join('\n');
}

function createService({ pool, parents = parentService.createService({ pool }), telegram = telegramApi }) {
    if (!pool || !parents || !telegram) throw new TypeError('Receipt delivery dependencies are required');
    async function processOne(receiptId) {
        if (!receiptIdOK(receiptId)) throw Object.assign(new Error('Chek ID noto‘g‘ri'), { status: 400 });
        const client = await pool.connect();
        const lockKey = `study-receipt-delivery:${receiptId}`;
        let locked = false;
        try {
            const lock = await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [lockKey]);
            locked = lock.rows[0]?.locked === true;
            if (!locked) return { state: 'in-progress', reason: null };

            let intent;
            await client.query('BEGIN');
            try {
                const { rows } = await client.query(`SELECT receipt_id::text,student_id,state,reason
                    FROM study_receipt_deliveries WHERE receipt_id=$1::uuid FOR UPDATE`, [receiptId]);
                intent = rows[0];
                if (intent?.state === 'pending') {
                    intent.attemptId = randomUUID();
                    await client.query(`UPDATE study_receipt_deliveries
                        SET state='sending',attempt_id=$2,updated_at=now(),reason=NULL
                        WHERE receipt_id=$1::uuid AND state='pending'`, [receiptId, intent.attemptId]);
                }
                await client.query('COMMIT');
            } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
            if (!intent) return { state: 'missing', reason: null };
            if (intent.state !== 'pending') return result(intent);

            let state = 'held';
            let reason = 'not-configured';
            let providerId = null;
            let providerStarted = false;
            try {
                if (telegram.isConfigured()) {
                    const linked = await parents.withRecipient(intent.student_id, async link => {
                        const { rows: [config] } = await client.query(`SELECT data->>'enabled'='true' AS enabled
                            FROM json_data WHERE key='task9ReceiptDelivery' FOR SHARE`);
                        if (!config?.enabled) { reason = 'disabled'; return; }
                        const { rows: [row] } = await client.query(`SELECT ${receiptColumns}
                            FROM study_receipts r JOIN study_ledger l ON l.id=r.payment_ledger_id
                            WHERE r.id=$1::uuid AND l.student_id=$2 FOR SHARE OF r,l`, [receiptId, intent.student_id]);
                        if (!row) { reason = 'receipt-missing'; return; }
                        const receipt = checked(row, intent.student_id);
                        if (receipt.voided) { reason = 'voided'; return; }
                        providerStarted = true;
                        const accepted = await telegram.call('sendMessage',
                            { chat_id: link.chatId, text: message(receipt) }, { attempts: 1, timeoutMs: 10000 });
                        providerId = /^[0-9]{1,32}$/.test(String(accepted?.message_id || ''))
                            ? String(accepted.message_id) : null;
                        if (providerId) { state = 'accepted'; reason = null; }
                        else { state = 'unknown'; reason = 'provider-uncertain'; }
                    }, client);
                    if (!linked) reason = 'parent-unverified';
                }
            } catch (error) {
                if (providerStarted) {
                    state = Number(error.status) >= 400 && Number(error.status) < 500 ? 'rejected' : 'unknown';
                    reason = state === 'rejected' ? 'provider-rejected' : 'provider-uncertain';
                } else reason = 'preflight-failed';
            }
            const { rows: [saved] } = await client.query(`UPDATE study_receipt_deliveries
                SET state=$3,reason=$4,provider_id=$5,accepted_at=CASE WHEN $3='accepted' THEN now() ELSE NULL END,
                    updated_at=now()
                WHERE receipt_id=$1::uuid AND attempt_id=$2::uuid AND state='sending'
                RETURNING state,reason`, [receiptId, intent.attemptId, state, reason, providerId]);
            return saved ? result(saved) : { state: 'unknown', reason: 'state-conflict' };
        } finally {
            if (locked) await client.query('SELECT pg_advisory_unlock(hashtext($1))', [lockKey]).catch(() => {});
            client.release();
        }
    }
    async function processPending(limit = 10) {
        if (!Number.isInteger(limit) || limit < 1 || limit > 25) throw new TypeError('Receipt delivery batch limit must be 1–25');
        const { rows } = await pool.query(`SELECT d.receipt_id::text FROM study_receipt_deliveries d
            WHERE d.state='pending' AND EXISTS (SELECT 1 FROM json_data
                WHERE key='task9ReceiptDelivery' AND data->>'enabled'='true')
            ORDER BY d.created_at,d.receipt_id LIMIT $1`, [limit]);
        const processed = [];
        for (const row of rows) processed.push({ receiptId: row.receipt_id, ...await processOne(row.receipt_id) });
        return processed;
    }
    async function review(studentId, receiptId, body, key, user) {
        const fail = (message, status = 400) => Object.assign(new Error(message), { status });
        if (!user?.id || !validStudent(user.id)) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!['admin', 'rop', 'boshliq'].includes(user.role)) throw fail('Chek yuborishini tekshirishga ruxsat yo‘q', 403);
        if (!validStudent(studentId) || !receiptIdOK(receiptId) || !reviewKeyOK(key)) throw fail('Tekshiruv identifikatori noto‘g‘ri');
        if (!body || typeof body !== 'object' || Array.isArray(body)
            || Object.keys(body).some(field => !['expectedState', 'note'].includes(field))
            || !['held', 'unknown', 'rejected', 'sending'].includes(body.expectedState)
            || typeof body.note !== 'string' || body.note.trim().length < 10 || body.note.trim().length > 500
            || /[\u0000-\u001f\u007f]/.test(body.note)) throw fail('Tekshiruv izohi yoki holati noto‘g‘ri');
        const note = body.note.trim(), client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [lock] } = await client.query('SELECT pg_try_advisory_xact_lock(hashtext($1)) AS locked',
                [`study-receipt-delivery:${receiptId}`]);
            if (!lock?.locked) throw fail('Chek yuborilishi hali davom etmoqda', 409);
            const { rows: [row] } = await client.query(`SELECT ${receiptColumns},d.state,d.attempt_id::text
                FROM study_receipt_deliveries d JOIN study_receipts r ON r.id=d.receipt_id
                JOIN study_ledger l ON l.id=r.payment_ledger_id
                WHERE d.receipt_id=$1::uuid AND d.student_id=$2 FOR UPDATE OF d`, [receiptId, studentId]);
            if (!row) throw fail('Chek yuborish yozuvi topilmadi', 404);
            checked(row, studentId);
            const { rows: [existing] } = await client.query(`SELECT id::text,text,actor,data,created_at
                FROM study_group_events WHERE student_id=$1 AND kind='receipt-delivery-review'
                    AND data->>'receiptId'=$2 ORDER BY id DESC LIMIT 1`, [studentId, receiptId]);
            if (existing) {
                if (existing.data?.intentKey !== key || existing.data?.actorId !== user.id
                    || existing.data?.state !== body.expectedState || existing.text !== note)
                    throw fail('Bu chek yuborilishi avval tekshirilgan; yangi xabar yuborilmaydi', 409);
                await client.query('COMMIT');
                return { receiptId, state: existing.data.state, auditId: existing.id,
                    note: existing.text, reviewedAt: existing.created_at?.toISOString?.() || existing.created_at,
                    reviewer: existing.actor || null };
            }
            if (row.state !== body.expectedState) throw fail('Chek yuborish holati o‘zgargan. Qayta tekshiring', 409);
            const { rows: [actor] } = await client.query('SELECT id,name FROM users WHERE id=$1', [user.id]);
            if (!actor) throw fail('CRM akkaunti topilmadi', 401);
            const data = JSON.stringify({ receiptId, intentKey: key, actorId: user.id,
                state: row.state, attemptId: row.attempt_id || null });
            const { rows: [event] } = await client.query(`INSERT INTO study_group_events(student_id,group_id,kind,text,data,actor)
                VALUES($1,$2,$3,$4,$5::jsonb,$6) RETURNING id::text,text,actor,data,created_at`,
                [studentId, row.group_id, 'receipt-delivery-review', note, data, actor.name || '']);
            await client.query('COMMIT');
            return { receiptId, state: row.state, auditId: event.id, note,
                reviewedAt: event.created_at?.toISOString?.() || event.created_at,
                reviewer: event.actor || null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { processOne, processPending, review };
}

module.exports = { createService, message };
