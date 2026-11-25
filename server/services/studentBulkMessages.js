'use strict';
const { createHash, randomUUID } = require('node:crypto');
const parentService = require('./studyParents');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const validKey = value => typeof value === 'string' && /^[a-f0-9]{32}$/.test(value);
const digest = value => createHash('sha256').update(value).digest('hex');
const phoneValid = value => {
    const digits = String(value || '').replace(/\D/g, '');
    return /^998\d{9}$/.test(digits) || /^\d{9}$/.test(digits);
};

function parseDraft(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some(key => !['studentIds', 'channel', 'audience', 'body', 'requestKey'].includes(key)))
        throw fail('Xabar qoralamasi noto‘g‘ri');
    if (!Array.isArray(body.studentIds) || body.studentIds.length < 1 || body.studentIds.length > 20
        || body.studentIds.some(id => !validId(id))) throw fail('1–20 nafar o‘quvchini tanlang');
    const studentIds = [...body.studentIds].sort();
    if (new Set(studentIds).size !== studentIds.length) throw fail('Takror o‘quvchi tanlangan');
    if (!['sms', 'telegram'].includes(body.channel)) throw fail('Xabar kanalini tanlang');
    if (!['student', 'parent'].includes(body.audience)
        || body.channel === 'telegram' && body.audience !== 'parent')
        throw fail('Telegram faqat tasdiqlangan ota-ona ulanishi uchun');
    if (typeof body.body !== 'string' || !body.body.trim() || body.body.trim().length > 500
        || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(body.body)) throw fail('Xabar matnini tekshiring (500 belgigacha)');
    if (!validKey(body.requestKey))
        throw fail('Xabar so‘rovi kaliti noto‘g‘ri');
    return { studentIds, channel: body.channel, audience: body.audience, body: body.body.trim(), requestKey: body.requestKey };
}

function createService({ pool, enabled = () => process.env.TASK10_BULK_SEND_ENABLED === 'true',
    workerEnabled = () => process.env.TASK10_BULK_WORKER_ENABLED === 'true',
    sms = require('./eskiz'), telegram = require('./telegramApi'),
    parents = parentService.createService({ pool }),
    smsReady = () => Boolean(process.env.ESKIZ_EMAIL && process.env.ESKIZ_PASSWORD) }) {
    let schemaReady;
    function ensureSchema() {
        if (!schemaReady) schemaReady = (async () => {
            const client = await pool.connect();
            try {
                await client.query('BEGIN');
                await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-bulk-message-schema']);
                await client.query(require('./studyBulkMessageSchema'));
                await client.query('COMMIT');
            } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
            finally { client.release(); }
        })().catch(error => { schemaReady = null; throw error; });
        return schemaReady;
    }
    async function draft(body, user) {
        if (!user || !validId(user.id) || !['admin', 'rop', 'boshliq'].includes(user.role))
            throw fail('Ommaviy xabarni faqat vakolatli xodim tayyorlaydi', 403);
        const input = parseDraft(body);
        const signature = JSON.stringify([input.studentIds, input.channel, input.audience, input.body]);
        await ensureSchema();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            const { rows: [existing] } = await client.query(`SELECT actor_id,signature,result
                FROM study_bulk_message_drafts WHERE request_key=$1 FOR UPDATE`, [input.requestKey]);
            if (existing) {
                if (existing.actor_id !== user.id || existing.signature !== signature)
                    throw fail('Qoralama kaliti boshqa xabarga ishlatilgan', 409);
                await client.query('COMMIT'); return existing.result;
            }
            const { rows: [prior] } = await client.query(`SELECT data FROM study_group_events
                WHERE kind='bulk-message-draft' AND data->>'requestKey'=$1 AND data->>'actorId'=$2
                ORDER BY id DESC LIMIT 1`, [input.requestKey, user.id]);
            if (prior) {
                if (prior.data?.signature !== signature) throw fail('Qoralama kaliti boshqa xabarga ishlatilgan', 409);
                await client.query('COMMIT'); return prior.data.result;
            }
            const { rows: students } = await client.query(`SELECT id,phone,extra_data FROM students
                WHERE id=ANY($1::text[]) ORDER BY id FOR SHARE`, [input.studentIds]);
            if (students.length !== input.studentIds.length) throw fail('Tanlangan o‘quvchilardan biri topilmadi. Ro‘yxatni yangilang.', 409);
            const outcomes = students.map(student => {
                const phone = input.audience === 'parent' ? student.extra_data?.parentPhone : student.phone;
                const heldReason = input.channel === 'telegram' ? 'parent-link-recheck-required'
                    : phoneValid(phone) ? null : 'phone-missing';
                return { studentId: student.id, state: heldReason ? 'held' : 'draft', heldReason };
            });
            const result = { ok: true, requestKey: input.requestKey, sent: 0, count: outcomes.length,
                ready: outcomes.filter(item => item.state === 'draft').length,
                held: outcomes.filter(item => item.state === 'held').length,
                note: 'Faqat qoralama. SMS yoki Telegram yuborilmagan.' };
            await client.query(`INSERT INTO study_bulk_message_drafts
                (request_key,actor_id,channel,audience,body,student_ids,signature,result)
                VALUES ($1,$2,$3,$4,$5,$6::text[],$7,$8::jsonb)`, [input.requestKey, user.id, input.channel,
                input.audience, input.body, input.studentIds, signature, JSON.stringify(result)]);
            for (const item of outcomes) {
                await client.query(`INSERT INTO study_group_events(student_id,kind,text,data,actor)
                    VALUES($1,'bulk-message-draft',$2,$3::jsonb,$4)`, [item.studentId,
                    'Ommaviy xabar qoralamasi (yuborilmagan)', JSON.stringify({ requestKey: input.requestKey,
                        actorId: user.id, signature, channel: input.channel, audience: input.audience,
                        body: input.body, state: item.state, heldReason: item.heldReason, result }),
                    String(user.name || user.email || user.id).slice(0, 120)]);
            }
            await client.query('COMMIT'); return result;
        } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
        finally { client.release(); }
    }
    const canReview = user => user && validId(user.id) && ['admin', 'rop', 'boshliq'].includes(user.role);
    const canApprove = user => user && validId(user.id) && ['admin', 'boshliq'].includes(user.role);
    async function recipientRows(client, ids) {
        const { rows } = await client.query(`SELECT s.id,s.phone,s.extra_data,
            r.revision::text AS student_revision,l.chat_id::text,l.phone_hash,
            l.revision::text AS link_revision
            FROM students s LEFT JOIN study_parent_revisions r ON r.student_id=s.id
            LEFT JOIN study_parent_links l ON l.student_id=s.id AND l.active
            WHERE s.id=ANY($1::text[]) ORDER BY s.id FOR UPDATE OF s`, [ids]);
        return rows;
    }
    function address(row, channel, audience) {
        if (channel === 'sms') {
            const number = parentService.phone(audience === 'parent' ? row.extra_data?.parentPhone : row.phone);
            return number ? { destination: `sms:${number}` } : { reason: 'phone-missing' };
        }
        const parentPhone = parentService.phone(row.extra_data?.parentPhone);
        if (!parentPhone || !row.chat_id || row.student_revision !== row.link_revision
            || parentService.digest(parentPhone) !== row.phone_hash) return { reason: 'parent-unverified' };
        return { destination: `telegram:${row.chat_id}` };
    }
    function parseApproval(body) {
        if (!body || typeof body !== 'object' || Array.isArray(body)
            || Object.keys(body).some(key => !['expectedCount', 'confirmation'].includes(key))
            || !Number.isInteger(body.expectedCount) || body.expectedCount < 1 || body.expectedCount > 20
            || body.confirmation !== 'YUBORISH') throw fail('Yuborish tasdig‘i noto‘g‘ri');
        return body.expectedCount;
    }
    async function approve(requestKey, body, user) {
        if (!canApprove(user)) throw fail('Ommaviy yuborishni faqat admin tasdiqlaydi', 403);
        if (!validKey(requestKey)) throw fail('Qoralama kaliti noto‘g‘ri');
        const expectedCount = parseApproval(body);
        if (!enabled() || !workerEnabled()) throw fail('Ommaviy yuborish hozir o‘chiq', 409);
        await ensureSchema(); await parents.ensureSchema();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            const { rows: [job] } = await client.query(`SELECT * FROM study_bulk_message_drafts
                WHERE request_key=$1 FOR UPDATE`, [requestKey]);
            if (!job) throw fail('Qoralama topilmadi. Qayta yarating.', 404);
            if (job.student_ids.length !== expectedCount) throw fail('Tanlanganlar soni o‘zgargan', 409);
            if (job.state === 'approved') {
                const { rows: deliveries } = await client.query(`SELECT state FROM study_bulk_message_deliveries
                    WHERE request_key=$1`, [requestKey]);
                await client.query('COMMIT');
                return { ok: true, requestKey, state: 'approved', queued: deliveries.filter(row => row.state === 'pending').length,
                    held: deliveries.filter(row => row.state === 'held').length, sent: deliveries.filter(row => row.state === 'accepted').length };
            }
            if (job.state !== 'draft') throw fail('Qoralama yuborishga tayyor emas', 409);
            const rows = await recipientRows(client, job.student_ids);
            if (rows.length !== expectedCount) throw fail('O‘quvchi ro‘yxati o‘zgargan. Qoralamani qayta yarating.', 409);
            const grouped = new Map();
            for (const row of rows) {
                const resolved = address(row, job.channel, job.audience);
                const recipient = resolved.destination || `held:${row.id}`;
                if (!grouped.has(recipient)) grouped.set(recipient, { ids: [], reason: resolved.reason || null });
                grouped.get(recipient).ids.push(row.id);
            }
            let queued = 0, held = 0;
            for (const [recipient, item] of grouped) {
                const state = item.reason ? 'held' : 'pending';
                if (state === 'held') held++; else queued++;
                await client.query(`INSERT INTO study_bulk_message_deliveries
                    (request_key,recipient_hash,student_ids,state,reason) VALUES ($1,$2,$3::text[],$4,$5)`,
                [requestKey, digest(`${requestKey}:${recipient}`), item.ids, state, item.reason]);
            }
            await client.query(`UPDATE study_bulk_message_drafts SET state='approved',approved_by=$2,approved_at=now()
                WHERE request_key=$1`, [requestKey, user.id]);
            await client.query('COMMIT');
            return { ok: true, requestKey, state: 'approved', queued, held, sent: 0 };
        } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
        finally { client.release(); }
    }
    async function status(requestKey, user) {
        if (!canReview(user)) throw fail('Xabar holatini ko‘rishga ruxsat yo‘q', 403);
        if (!validKey(requestKey)) throw fail('Qoralama kaliti noto‘g‘ri');
        await ensureSchema();
        const client = await pool.connect();
        try {
            const { rows: [job] } = await client.query(`SELECT actor_id,channel,audience,body,student_ids,state,created_at,
                approved_by,approved_at FROM study_bulk_message_drafts WHERE request_key=$1`, [requestKey]);
            if (!job || job.actor_id !== user.id && !canApprove(user)) throw fail('Qoralama topilmadi', 404);
            const { rows } = await client.query(`SELECT state,count(*)::int AS count FROM study_bulk_message_deliveries
                WHERE request_key=$1 GROUP BY state`, [requestKey]);
            return { ok: true, requestKey, ...job, counts: Object.fromEntries(rows.map(row => [row.state, row.count])),
                sendingEnabled: enabled(), workerEnabled: workerEnabled(),
                providerReady: job.channel === 'sms' ? smsReady() : telegram.isConfigured() };
        } finally { client.release(); }
    }
    // A committed 'sending' state is deliberately never retried automatically: a
    // process could stop after the provider accepted the message but before its reply.
    async function processOne() {
        if (!enabled()) return { processed: false, reason: 'disabled' };
        await ensureSchema(); await parents.ensureSchema();
        const client = await pool.connect();
        let locked = false, deliveryId = null, started = false;
        try {
            const lock = await client.query("SELECT pg_try_advisory_lock(hashtext($1)) AS acquired", ['study-bulk-delivery-worker']);
            if (!lock.rows[0].acquired) return { processed: false, reason: 'busy' };
            locked = true;
            await client.query('BEGIN');
            const { rows: [item] } = await client.query(`SELECT d.id,d.request_key,d.recipient_hash,d.student_ids,
                j.channel,j.audience,j.body FROM study_bulk_message_deliveries d
                JOIN study_bulk_message_drafts j ON j.request_key=d.request_key AND j.state='approved'
                WHERE d.state='pending' ORDER BY d.created_at,d.id LIMIT 1 FOR UPDATE OF d SKIP LOCKED`);
            if (!item) { await client.query('COMMIT'); return { processed: false, reason: 'empty' }; }
            deliveryId = item.id;
            const configured = item.channel === 'sms' ? smsReady() : telegram.isConfigured();
            if (!configured) { await client.query('COMMIT'); return { processed: false, reason: 'provider-unconfigured' }; }
            const attemptId = randomUUID();
            await client.query(`UPDATE study_bulk_message_deliveries SET state='sending',attempt_id=$2,updated_at=now()
                WHERE id=$1 AND state='pending'`, [deliveryId, attemptId]);
            await client.query('COMMIT');
            started = true;
            await client.query('BEGIN');
            const rows = await recipientRows(client, item.student_ids);
            const resolved = rows.map(row => address(row, item.channel, item.audience));
            if (rows.length !== item.student_ids.length || resolved.some(row => !row.destination)
                || new Set(resolved.map(row => row.destination)).size !== 1
                || digest(`${item.request_key}:${resolved[0].destination}`) !== item.recipient_hash) {
                await client.query(`UPDATE study_bulk_message_deliveries SET state='held',reason='recipient-changed',
                    updated_at=now() WHERE id=$1 AND state='sending'`, [deliveryId]);
                await client.query('COMMIT');
                return { processed: true, state: 'held', id: deliveryId };
            }
            const destination = resolved[0].destination.split(':').slice(1).join(':');
            let response;
            if (item.channel === 'sms') response = await sms.sendSms(destination, item.body);
            else response = await telegram.call('sendMessage', { chat_id: destination, text: item.body,
                link_preview_options: { is_disabled: true } }, { attempts: 1 });
            const providerId = item.channel === 'sms' ? response?.id ?? response?.data?.id
                : response?.message_id;
            const state = providerId == null ? 'unknown' : 'accepted';
            await client.query(`UPDATE study_bulk_message_deliveries SET state=$2,provider_id=$3,
                reason=$4,updated_at=now() WHERE id=$1 AND state='sending'`,
            [deliveryId, state, providerId == null ? null : String(providerId).slice(0, 120),
                providerId == null ? 'provider-response-ambiguous' : null]);
            await client.query('COMMIT');
            return { processed: true, state, id: deliveryId };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            if (started && deliveryId != null) {
                // A provider timeout, DB failure after acceptance, or crashed process
                // all require human reconciliation; no automatic second send.
                const state = error.smsNotAccepted || error.unreachable || error.status >= 400 && error.status < 500
                    ? 'rejected' : 'unknown';
                await client.query(`UPDATE study_bulk_message_deliveries SET state=$2,reason=$3,updated_at=now()
                    WHERE id=$1 AND state='sending'`, [deliveryId, state,
                    state === 'rejected' ? 'provider-rejected' : 'provider-result-unknown']).catch(() => {});
                return { processed: true, state, id: deliveryId };
            }
            throw error;
        } finally {
            if (locked) await client.query("SELECT pg_advisory_unlock(hashtext($1))", ['study-bulk-delivery-worker']).catch(() => {});
            client.release();
        }
    }
    return { draft, approve, status, processOne, ensureSchema };
}

module.exports = { createService, parseDraft };
