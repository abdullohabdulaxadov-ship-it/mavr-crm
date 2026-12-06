'use strict';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const MANAGERS = new Set(['admin', 'rop', 'boshliq']);
const ACADEMIC_KINDS = Object.freeze([
    'member-added', 'member-removed', 'member-frozen', 'member-unfrozen',
    'member-transferred', 'attendance', 'grade', 'exam', 'profile-note',
]);
const MANAGER_KINDS = Object.freeze([...ACADEMIC_KINDS,
    'student-archive', 'profile-note-state', 'payment', 'payment-voided',
    'refund', 'discount', 'adjust', 'profile-edit', 'student-payment',
    'student-debit', 'student-refund-request', 'student-refund-approve',
    'student-refund-reject', 'twosix-activation',
    // 2+6 jadvali sinxroni: to'lov a'zolikka ko'chirildi, takror hisob bekor, tarix a'zoligi kengaytirildi
    'payment-moved', 'payment-attributed', 'charges-voided', 'member-history-extended', 'member-start-aligned',
]);
const LEDGER_KINDS = new Set(['charge', 'payment', 'credit', 'adjust', 'debit', 'refund']);

function validate(studentId, user, query) {
    if (!user?.id || !validId(user.id)) throw fail('Avtorizatsiya talab qilinadi', 401);
    if (!MANAGERS.has(user.role) && user.role !== 'teacher') throw fail('Talaba tarixiga ruxsat yo‘q', 403);
    if (!validId(studentId)) throw fail('Talaba IDsi noto‘g‘ri');
    if (!query || typeof query !== 'object' || Array.isArray(query)
        || Object.keys(query).some(key => !['before', 'limit'].includes(key))
        || Object.values(query).some(value => typeof value !== 'string')) throw fail('Tarix filtri noto‘g‘ri');
    const limit = query.limit === undefined ? 20 : Number(query.limit);
    if (!Number.isInteger(limit) || limit < 1 || limit > 50
        || query.limit !== undefined && !/^[1-9]\d?$/.test(query.limit)) throw fail('Tarix soni noto‘g‘ri');
    const before = query.before || null;
    if (before !== null && (!/^[1-9]\d{0,18}$/.test(before)
        || BigInt(before) > 9223372036854775807n)) throw fail('Tarix sahifasi noto‘g‘ri');
    return { limit, before };
}

function createService({ pool, groups }) {
    async function monthlyBalances(studentId, user, query = {}) {
        if (!user?.id || !validId(user.id)) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!MANAGERS.has(user.role)) throw fail('Talaba moliyaviy tarixiga ruxsat yo‘q', 403);
        if (!validId(studentId)) throw fail('Talaba IDsi noto‘g‘ri');
        if (!query || typeof query !== 'object' || Array.isArray(query)
            || Object.keys(query).some(key => !['before', 'limit'].includes(key))
            || Object.values(query).some(value => typeof value !== 'string')) throw fail('Oy filtri noto‘g‘ri');
        const limit = query.limit === undefined ? 12 : Number(query.limit);
        if (!Number.isInteger(limit) || limit < 1 || limit > 12
            || query.limit !== undefined && !/^[1-9]\d?$/.test(query.limit)) throw fail('Oylar soni noto‘g‘ri');
        const before = query.before || null;
        if (before !== null && !/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(before)) throw fail('Oy kursori noto‘g‘ri');
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [student] } = await client.query('SELECT id,extra_data FROM students WHERE id=$1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            const { rows } = await client.query(`WITH monthly AS (
                    SELECT to_char(date,'YYYY-MM') AS month,
                        SUM(CASE WHEN voided_at IS NOT NULL THEN 0
                            WHEN kind IN ('payment','credit','adjust') THEN amount
                            WHEN kind IN ('charge','debit','refund') THEN -amount ELSE 0 END) AS delta,
                        SUM(CASE WHEN kind IN ('payment','credit','adjust','charge','debit','refund') THEN 0 ELSE 1 END) AS invalid_count
                    FROM study_ledger WHERE student_id=$1 GROUP BY to_char(date,'YYYY-MM')
                ), balances AS (
                    SELECT month,delta,SUM(delta) OVER (ORDER BY month) AS closing,
                        SUM(invalid_count) OVER (ORDER BY month) AS invalid_count
                    FROM monthly
                ) SELECT month,delta::text,closing::text,invalid_count::text FROM balances
                WHERE ($2::text IS NULL OR month<$2) ORDER BY month DESC LIMIT $3`, [studentId, before, limit + 1]);
            const items = rows.slice(0, limit).map(row => {
                const delta = Number(row.delta), closing = Number(row.closing);
                if (!/^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(row.month || '')
                    || !/^-?\d+$/.test(row.delta || '') || !/^-?\d+$/.test(row.closing || '')
                    || !Number.isSafeInteger(delta) || !Number.isSafeInteger(closing)
                    || row.invalid_count !== '0') throw fail('Oylik balans tekshirilishi kerak', 409);
                return { month: row.month, delta, closing };
            });
            const debt = student.extra_data?.debtAmount;
            const legacyOpeningUnresolved = debt != null && debt !== 0 && debt !== '0';
            await client.query('COMMIT');
            return { studentId, basis: 'posted-study-ledger-only', legacyOpeningUnresolved,
                items, nextBefore: rows.length > limit ? items.at(-1).month : null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function sms(studentId, user, query = {}) {
        const { limit, before } = validate(studentId, user, query);
        if (!MANAGERS.has(user.role)) throw fail('SMS tarixiga ruxsat yo‘q', 403);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [student] } = await client.query('SELECT id FROM students WHERE id=$1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            const { rows } = await client.query(`SELECT e.id::text,e.student_id,e.group_id,
                    g.data->>'name' AS group_name,e.data->>'status' AS status,e.created_at
                FROM study_group_events e LEFT JOIN study_groups g ON g.id=e.group_id
                WHERE e.student_id=$1 AND e.kind='notify' AND e.data->>'channel'='SMS'
                  AND ($2::bigint IS NULL OR e.id<$2::bigint)
                ORDER BY e.id DESC LIMIT $3`, [studentId, before, limit + 1]);
            const known = new Set(['pending', 'accepted', 'unknown', 'failed', 'cancelled', 'suppressed']);
            const items = rows.slice(0, limit).map(row => {
                if (row.student_id !== studentId) throw fail('SMS yozuvi tekshirilishi kerak', 409);
                return { id: row.id, groupId: row.group_id || null, groupName: row.group_name || null,
                    status: known.has(row.status) ? row.status : 'unknown',
                    createdAt: row.created_at?.toISOString?.() || row.created_at };
            });
            await client.query('COMMIT');
            return { studentId, basis: 'study-group-notify-only', items,
                nextBefore: rows.length > limit ? items.at(-1).id : null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function calls(studentId, user, query = {}) {
        const { limit, before } = validate(studentId, user, query);
        if (!MANAGERS.has(user.role)) throw fail('Qo‘ng‘iroqlar tarixiga ruxsat yo‘q', 403);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [student] } = await client.query('SELECT id,extra_data FROM students WHERE id=$1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            const ref = student.extra_data?.leadRef;
            const empty = relation => ({ studentId, relation, integration: 'manual-only', audioAvailable: false,
                items: [], nextBefore: null });
            if (!ref) { await client.query('COMMIT'); return empty('not-linked'); }
            if (!validId(ref.id) || typeof ref.lang !== 'string' || !/^[a-z0-9_-]{1,30}$/i.test(ref.lang)) {
                await client.query('COMMIT'); return empty('invalid-link');
            }
            const { rows: [lead] } = await client.query('SELECT id,language FROM leads WHERE id=$1', [ref.id]);
            if (!lead) { await client.query('COMMIT'); return empty('missing-lead'); }
            if (lead.language !== ref.lang) { await client.query('COMMIT'); return empty('language-mismatch'); }
            // Only private file keys may be played. Never select or return old public URLs.
            const { rows } = await client.query(`SELECT recording.ordinal::text AS ordinal,
                    recording.item->>'id' AS recording_id,
                    recording.item->>'fileKey' AS file_key,
                    left(recording.item->>'fileName',160) AS file_name,
                    left(recording.item->>'duration',20) AS duration,
                    left(recording.item->>'source',30) AS source,
                    left(recording.item->>'uploadedBy',120) AS uploaded_by,
                    left(recording.item->>'createdAt',40) AS created_at
                FROM json_data j CROSS JOIN LATERAL
                    jsonb_array_elements(CASE WHEN jsonb_typeof(j.data)='array' THEN j.data ELSE '[]'::jsonb END)
                    WITH ORDINALITY AS recording(item,ordinal)
                WHERE j.key='callRecordings' AND recording.item->>'leadId'=$1
                  AND recording.item->>'lang'=$2
                  AND recording.item->>'source'='manual'
                  AND ($3::bigint IS NULL OR recording.ordinal<$3::bigint)
                ORDER BY recording.ordinal DESC LIMIT $4`, [ref.id, ref.lang, before, limit + 1]);
            const items = rows.slice(0, limit).map(row => ({ id: row.ordinal,
                recordingId: /^rec-[A-Za-z0-9_-]{1,100}$/.test(row.recording_id || '') ? row.recording_id : null,
                audioAvailable: /^rec-[A-Za-z0-9_-]{1,100}$/.test(row.recording_id || '')
                    && /^[A-Za-z0-9_-]+\.(?:mp3|wav|m4a|aac|ogg|webm)$/i.test(row.file_key || ''),
                fileName: row.file_name ? row.file_name.split(/[\\/]/).at(-1) || null : null,
                durationSeconds: row.duration !== null && row.duration !== ''
                    && Number.isSafeInteger(Number(row.duration)) && Number(row.duration) >= 0
                    ? Number(row.duration) : null,
                source: row.source === 'manual' ? 'manual' : 'unknown',
                uploadedBy: row.uploaded_by || null,
                createdAt: row.created_at || null }));
            await client.query('COMMIT');
            return { studentId, relation: 'exact', leadId: lead.id, integration: 'manual-only',
                audioAvailable: items.some(item => item.audioAvailable), items,
                nextBefore: rows.length > limit ? items.at(-1).id : null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function leadJourney(studentId, user, query = {}) {
        const { limit, before } = validate(studentId, user, query);
        if (!MANAGERS.has(user.role)) throw fail('Lid tarixiga ruxsat yo‘q', 403);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [student] } = await client.query('SELECT id,extra_data FROM students WHERE id=$1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            const ref = student.extra_data?.leadRef;
            const empty = relation => ({ studentId, relation, leadId: null, items: [], nextBefore: null });
            if (!ref) { await client.query('COMMIT'); return empty('not-linked'); }
            if (!validId(ref.id) || typeof ref.lang !== 'string' || !/^[a-z0-9_-]{1,30}$/i.test(ref.lang)) {
                await client.query('COMMIT'); return empty('invalid-link');
            }
            const { rows: [lead] } = await client.query('SELECT id,language,status,deleted_at FROM leads WHERE id=$1', [ref.id]);
            if (!lead) { await client.query('COMMIT'); return empty('missing-lead'); }
            if (lead.language !== ref.lang) { await client.query('COMMIT'); return empty('language-mismatch'); }
            const { rows } = await client.query(`SELECT id::text,action,actor_name,created_at FROM lead_audit
                WHERE lead_id=$1 AND ($2::bigint IS NULL OR id<$2::bigint)
                ORDER BY id DESC LIMIT $3`, [ref.id, before, limit + 1]);
            const items = rows.slice(0, limit).map(row => ({ id: row.id,
                action: typeof row.action === 'string' && row.action.length <= 80 ? row.action : 'unknown',
                actor: typeof row.actor_name === 'string' && row.actor_name.length <= 120 ? row.actor_name : null,
                createdAt: row.created_at?.toISOString?.() || row.created_at }));
            await client.query('COMMIT');
            return { studentId, relation: 'exact', leadId: lead.id, language: lead.language,
                status: lead.status || null, deleted: !!lead.deleted_at, items,
                nextBefore: rows.length > limit ? items.at(-1).id : null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function ledger(studentId, user, query = {}) {
        const { limit, before } = validate(studentId, user, query);
        if (!MANAGERS.has(user.role)) throw fail('Talaba moliyaviy tarixiga ruxsat yo‘q', 403);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [student] } = await client.query('SELECT id FROM students WHERE id=$1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            const PA = await require('./paymentAttribution').attribution(client); // 2+6 to'lov atributi — samarali guruh
            const { rows } = await client.query(`SELECT l.id::text,l.student_id,${PA.group()} AS group_id,
                    g.data->>'name' AS group_name,l.kind,l.amount::text,l.date::text,l.voided_at
                FROM study_ledger l${PA.join()} LEFT JOIN study_groups g ON g.id=${PA.group()}
                WHERE l.student_id=$1 AND ($2::bigint IS NULL OR l.id<$2::bigint)
                ORDER BY l.id DESC LIMIT $3`, [studentId, before, limit + 1]);
            const items = rows.slice(0, limit).map(row => {
                const amount = Number(row.amount);
                if (row.student_id !== studentId || !LEDGER_KINDS.has(row.kind)
                    || !/^-?\d+$/.test(row.amount) || !Number.isSafeInteger(amount)
                    || row.kind !== 'adjust' && amount < 0)
                    throw fail('Moliyaviy tarix yozuvi tekshirilishi kerak', 409);
                return { id: row.id, groupId: row.group_id || null, groupName: row.group_name || null,
                    kind: row.kind, amount, date: row.date, voided: !!row.voided_at };
            });
            await client.query('COMMIT');
            return { studentId, basis: 'posted-study-ledger-only', items,
                nextBefore: rows.length > limit ? items.at(-1).id : null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function audit(studentId, user, query = {}) {
        const { limit, before } = validate(studentId, user, query);
        const teacher = user.role === 'teacher';
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [student] } = await client.query('SELECT id FROM students WHERE id=$1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            let groupIds = [];
            if (teacher) {
                const hrIds = await groups.hrIdsForUser(client, user.id);
                if (!Array.isArray(hrIds) || hrIds.length !== 1 || !validId(hrIds[0]))
                    throw fail('Guruh sizga biriktirilmagan', 403);
                const { rows } = await client.query(`SELECT DISTINCT m.group_id FROM study_group_members m
                    JOIN study_groups g ON g.id=m.group_id
                    WHERE m.student_id=$1 AND g.deleted_at IS NULL
                      AND (g.data->>'teacherId'=$2 OR g.data->>'secondTeacherId'=$2)`, [studentId, hrIds[0]]);
                groupIds = rows.map(row => row.group_id);
                if (!groupIds.length) throw fail('Talaba sizning guruhingizda emas', 403);
            }
            const { rows } = await client.query(`SELECT e.id::text,e.student_id,e.group_id,
                    g.data->>'name' AS group_name,e.kind,e.text,e.actor,e.created_at
                FROM study_group_events e LEFT JOIN study_groups g ON g.id=e.group_id
                WHERE e.student_id=$1 AND (NOT $2::boolean OR e.group_id=ANY($3::text[]))
                  AND e.kind=ANY($4::text[])
                  AND (NOT $2::boolean OR e.kind<>'profile-note'
                    OR (e.data->>'visibility'='academic'
                      AND COALESCE(e.data->>'hidden','false')<>'true'))
                  AND ($5::bigint IS NULL OR e.id<$5::bigint)
                ORDER BY e.id DESC LIMIT $6`,
            [studentId, teacher, groupIds, teacher ? ACADEMIC_KINDS : MANAGER_KINDS, before, limit + 1]);
            const items = rows.slice(0, limit).map(row => ({
                id: row.id, kind: row.kind, groupId: row.group_id || null,
                groupName: row.group_name || null, text: row.text || '',
                actor: row.actor || null,
                createdAt: row.created_at?.toISOString?.() || row.created_at,
            }));
            await client.query('COMMIT');
            return { studentId, items, nextBefore: rows.length > limit ? items.at(-1).id : null };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { audit, ledger, monthlyBalances, leadJourney, calls, sms };
}

module.exports = { createService, validate, ACADEMIC_KINDS, MANAGER_KINDS };
