'use strict';
const { authorize, METHODS } = require('./studentCash');
const { digest } = require('./receiptSnapshot');
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const receiptIdOK = value => typeof value === 'string'
    && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(value);
const object = value => value && typeof value === 'object' && !Array.isArray(value);
const DELIVERY_REASONS = new Set(['not-configured', 'disabled', 'receipt-missing', 'voided',
    'provider-uncertain', 'parent-unverified', 'provider-rejected', 'preflight-failed', 'state-conflict']);
const iso = value => value instanceof Date ? value.toISOString() : typeof value === 'string' ? value : null;

function checked(row, studentId) {
    if (!row || row.student_id !== studentId) throw fail('Chek topilmadi', 404);
    const s = row.snapshot;
    if (!object(s) || row.snapshot_version !== 1 || s.version !== 1 || s.fiscal !== false
        || s.studentId !== studentId || s.groupId !== row.group_id || s.transactionId !== String(row.payment_id)
        || !Number.isSafeInteger(s.amount) || s.amount < 1000 || s.amount !== Number(row.amount)
        || row.kind !== 'payment' || ![...METHODS, 'yonda'].includes(s.method)
        || !/^\d{4}-\d{2}-\d{2}$/.test(s.paidDate || '') || s.paidDate !== row.date
        || typeof s.studentName !== 'string' || !s.studentName.trim() || s.studentName.length > 200
        || typeof s.issuerName !== 'string' || !s.issuerName.trim() || s.issuerName.length > 120
        || typeof s.cashierName !== 'string' || s.cashierName.length > 120
        || s.groupName != null && (typeof s.groupName !== 'string' || s.groupName.length > 200)
        || s.courseName != null && (typeof s.courseName !== 'string' || s.courseName.length > 200)
        || typeof row.snapshot_hash !== 'string' || digest(s) !== row.snapshot_hash)
        throw fail('Chek yozuvi tekshiruvi muvaffaqiyatsiz. Ma’lumotlarni tekshiring', 409);
    const deliveryState = row.delivery_state || null;
    return { id: row.id, transactionId: String(row.payment_id), voided: !!row.voided_at,
        deliveryState,
        deliveryAudit: deliveryState ? {
            state: deliveryState,
            reason: row.delivery_reason == null ? null
                : DELIVERY_REASONS.has(row.delivery_reason) ? row.delivery_reason : 'unknown',
            attempted: row.delivery_attempted === true,
            createdAt: iso(row.delivery_created_at), updatedAt: iso(row.delivery_updated_at),
            acceptedAt: iso(row.delivery_accepted_at)
        } : null,
        snapshot: { version: 1, fiscal: false, issuerName: s.issuerName, studentId: s.studentId,
            studentName: s.studentName, groupId: s.groupId, groupName: s.groupName || null,
            courseName: s.courseName || null, amount: s.amount, method: s.method, paidDate: s.paidDate,
            cashierId: s.cashierId, cashierName: s.cashierName, capturedAt: s.capturedAt } };
}

function createService({ pool, pdfRenderer = require('./studentReceiptPdf').render }) {
    async function transaction(fn) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const result = await fn(client); await client.query('COMMIT'); return result;
        } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
        finally { client.release(); }
    }
    const columns = `r.id::text,r.snapshot_version,r.snapshot,r.snapshot_hash,
        l.id::text AS payment_id,l.student_id,l.group_id,l.kind,l.amount::text,l.date::text,
        l.voided_at,d.state AS delivery_state,d.reason AS delivery_reason,
        d.attempt_id IS NOT NULL AS delivery_attempted,d.created_at AS delivery_created_at,
        d.updated_at AS delivery_updated_at,d.accepted_at AS delivery_accepted_at`;
    async function read(studentId, receiptId, user, query = {}) {
        authorize(studentId, user, query);
        if (!receiptIdOK(receiptId)) throw fail('Chek ID noto‘g‘ri');
        return transaction(async client => {
            const { rows: [row] } = await client.query(`SELECT ${columns} FROM study_receipts r
                JOIN study_ledger l ON l.id=r.payment_ledger_id
                LEFT JOIN study_receipt_deliveries d ON d.receipt_id=r.id
                WHERE r.id=$1::uuid AND l.student_id=$2`, [receiptId, studentId]);
            const receipt = checked(row, studentId);
            if (!receipt.deliveryState) return { ...receipt, actorId: user.id, deliveryReview: null };
            const { rows: [review] } = await client.query(`SELECT id::text,text,actor,data,created_at
                FROM study_group_events WHERE student_id=$1 AND kind='receipt-delivery-review'
                    AND data->>'receiptId'=$2 ORDER BY id DESC LIMIT 1`, [studentId, receiptId]);
            if (!review) return { ...receipt, actorId: user.id, deliveryReview: null };
            if (!/^[1-9]\d*$/.test(review.id || '') || typeof review.text !== 'string'
                || review.text.length > 500 || typeof review.actor !== 'string' || review.actor.length > 120
                || !['held', 'unknown', 'rejected', 'sending'].includes(review.data?.state))
                throw fail('Chek yuborish tekshiruvi noto‘g‘ri', 409);
            return { ...receipt, actorId: user.id, deliveryReview: { auditId: review.id, state: review.data.state,
                note: review.text, reviewer: review.actor, reviewedAt: iso(review.created_at) } };
        });
    }
    async function list(studentId, user, query = {}) {
        authorize(studentId, user, {});
        if (!object(query) || Object.keys(query).some(key => !['before', 'limit'].includes(key))
            || Object.values(query).some(value => typeof value !== 'string')) throw fail('Chek filtri noto‘g‘ri');
        const limit = query.limit === undefined ? 20 : Number(query.limit);
        if (!Number.isInteger(limit) || limit < 1 || limit > 25 || query.limit !== undefined && !/^\d{1,2}$/.test(query.limit))
            throw fail('Cheklar soni noto‘g‘ri');
        const before = query.before || null;
        if (before !== null && (!/^[1-9]\d{0,18}$/.test(before) || BigInt(before) > 9223372036854775807n))
            throw fail('Chek sahifasi noto‘g‘ri');
        return transaction(async client => {
            const { rows } = await client.query(`SELECT ${columns} FROM study_receipts r
                JOIN study_ledger l ON l.id=r.payment_ledger_id
                LEFT JOIN study_receipt_deliveries d ON d.receipt_id=r.id
                WHERE l.student_id=$1 AND ($2::bigint IS NULL OR l.id<$2::bigint)
                ORDER BY l.id DESC LIMIT $3`, [studentId, before, limit + 1]);
            const visible = rows.slice(0, limit).map(row => checked(row, studentId));
            return { items: visible, nextBefore: rows.length > limit ? visible.at(-1).transactionId : null };
        });
    }
    async function pdf(studentId, receiptId, user, query = {}) {
        return pdfRenderer(await read(studentId, receiptId, user, query));
    }
    return { read, list, pdf };
}
module.exports = { createService, checked, receiptIdOK };
