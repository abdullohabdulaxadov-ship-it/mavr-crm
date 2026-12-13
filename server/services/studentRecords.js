'use strict';
const { createHash } = require('node:crypto');
const error = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const columns = 'id,name,phone,extra_data,xmin::text AS row_version';
const legacyPhone = value => typeof value === 'string' ? value : Number.isSafeInteger(value) && value > 0 ? String(value) : '';

function authorize(id, user, query = {}) {
    if (!user || !validId(user.id)) throw error('Avtorizatsiya talab qilinadi', 401);
    if (!['admin', 'rop', 'boshliq'].includes(user.role)) throw error('Talabani tahrirlashga ruxsat yo‘q', 403);
    if (!validId(id) || !object(query) || Object.keys(query).length) throw error('Talaba yoki so‘rov noto‘g‘ri ko‘rsatilgan');
}
function parsePatch(body) {
    if (!object(body) || Object.keys(body).some(k => !['expectedRevision', 'fields'].includes(k))
        || typeof body.expectedRevision !== 'string' || !/^sr1_[a-f0-9]{64}$/.test(body.expectedRevision) || !object(body.fields)
        || !Object.keys(body.fields).length || Object.keys(body.fields).some(k => !['name', 'phone', 'parentPhone', 'phone2', 'address', 'parents'].includes(k))) throw error('Tahrirlash ma’lumotlari noto‘g‘ri');
    const fields = {};
    const normPhone = value => { if (!value) return ''; if (!/^[+\d ()-]+$/.test(value)) throw error('Telefon raqami noto‘g‘ri'); const digits = value.replace(/\D/g, ''); if (!/^(?:998)?\d{9}$/.test(digits)) throw error('Telefon raqami noto‘g‘ri'); return '+' + (digits.length === 9 ? '998' : '') + digits; };
    // D-O2e: ota-ona ro'yxati (otasi / onasi / boshqa) va manzil — hammasi ixtiyoriy
    if (Object.hasOwn(body.fields, 'parents')) {
        const list = body.fields.parents;
        if (!Array.isArray(list) || list.length > 6) throw error('Ota-ona ro‘yxati noto‘g‘ri');
        fields.parents = list.map(p => ({ role: String(p?.role || '').trim().slice(0, 30), name: String(p?.name || '').trim().slice(0, 80), phone: normPhone(String(p?.phone || '').trim()) })).filter(p => p.name || p.phone);
    }
    if (Object.hasOwn(body.fields, 'address')) { if (typeof body.fields.address !== 'string' || body.fields.address.length > 200) throw error('Manzil noto‘g‘ri'); fields.address = body.fields.address.trim(); }
    for (const [key, raw] of Object.entries(body.fields)) {
        if (key === 'parents' || key === 'address') continue;
        if (typeof raw !== 'string' || raw.length > 200 || /[\x00-\x1f\x7f]/.test(raw)) throw error('Maydon qiymati noto‘g‘ri');
        const value = raw.trim();
        if (key === 'name') {
            if (!value) throw error('F.I.Sh. kiritilishi kerak');
            fields.name = value;
        } else {
            if (!value) { fields[key] = ''; continue; }
            if (!/^[+\d ()-]+$/.test(value) || (value.match(/\+/g) || []).length > 1 || value.includes('+') && !value.startsWith('+')) throw error('Telefon raqami noto‘g‘ri');
            const digits = value.replace(/\D/g, '');
            if (!/^(?:998)?\d{9}$/.test(digits) || value.startsWith('+') && digits.length !== 12) throw error('Telefon raqami noto‘g‘ri');
            fields[key] = '+' + (digits.length === 9 ? '998' : '') + digits;
        }
    }
    return fields;
}
function snapshot(row) {
    return { id: row.id, name: row.name, phone: row.phone || '', parentPhone: object(row.extra_data) ? legacyPhone(row.extra_data.parentPhone) : '',
        phone2: object(row.extra_data) && typeof row.extra_data.phone2 === 'string' ? row.extra_data.phone2 : '',
        address: object(row.extra_data) && typeof row.extra_data.address === 'string' ? row.extra_data.address : '',
        parents: object(row.extra_data) && Array.isArray(row.extra_data.parents) ? row.extra_data.parents : [],
        recordRevision: 'sr1_' + createHash('sha256').update(JSON.stringify([row.id, row.name, row.phone, row.extra_data, row.row_version])).digest('hex') };
}
function createService({ pool }) {
    async function read(id, user, query = {}) {
        authorize(id, user, query);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [row] } = await client.query(`SELECT ${columns} FROM students WHERE id=$1`, [id]);
            if (!row) throw error('Talaba topilmadi', 404);
            const result = snapshot(row);
            await client.query('COMMIT'); return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    }
    async function edit(id, body, user, query = {}) {
        authorize(id, user, query);
        const fields = parsePatch(body), client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query("SET LOCAL lock_timeout = '5s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            // Parent bootstrap takes this lock before its index/trigger DDL.
            // Join the order without running ensureSchema or any DDL here.
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-parent-schema']);
            await client.query('LOCK TABLE students IN ROW EXCLUSIVE MODE');
            const { rows: [row] } = await client.query(`SELECT ${columns} FROM students WHERE id=$1 FOR UPDATE`, [id]);
            if (!row) throw error('Talaba topilmadi', 404);
            const current = snapshot(row);
            if (current.recordRevision !== body.expectedRevision) throw error('Talaba ma’lumotlari o‘zgargan. Qayta yuklab, tahrirni tekshiring.', 409, 'RECORD_STALE');
            if (Object.hasOwn(fields, 'parentPhone')) {
                const old = row.extra_data?.parentPhone;
                if (row.extra_data != null && !object(row.extra_data) || old != null && typeof old !== 'string' && !(Number.isSafeInteger(old) && old > 0)) throw error('Eski kontakt formati tekshirilishi kerak.', 409, 'LEGACY_CONTACT_UNKNOWN');
            }
            const changed = Object.keys(fields).filter(key => JSON.stringify(fields[key]) !== JSON.stringify(current[key]));
            if (!changed.length) { await client.query('COMMIT'); return { ...current, auditId: null }; }
            const has = key => changed.includes(key);
            if (has('parentPhone')) {
                const { rows: [guard] } = await client.query(`SELECT EXISTS (
                    SELECT 1 FROM pg_trigger t JOIN pg_proc p ON p.oid=t.tgfoid
                    JOIN pg_namespace n ON n.oid=p.pronamespace
                    JOIN pg_attribute a ON a.attrelid=t.tgrelid AND a.attname='extra_data'
                    WHERE t.tgrelid='public.students'::regclass AND t.tgname='study_parent_phone_update'
                      AND t.tgtype=17 AND t.tgattr::text=a.attnum::text AND t.tgqual IS NULL
                      AND NOT t.tgisinternal AND t.tgnargs=0 AND n.nspname='public'
                      AND p.proname='study_parent_phone_changed'
                      AND (t.tgenabled='A' OR t.tgenabled='O' AND current_setting('session_replication_role') IN ('origin','local'))
                ) AS ready`);
                if (!guard?.ready) throw error('Ota-ona ulanishini himoyalash xizmati tayyor emas. Admin bilan bog‘laning.', 409, 'PARENT_GUARD_UNAVAILABLE');
            }
            const { rows: [actor] } = await client.query('SELECT name FROM users WHERE id=$1', [user.id]);
            const { rows: [updated] } = await client.query(`UPDATE students SET
                name=CASE WHEN $2::boolean THEN $3::text ELSE name END,
                phone=CASE WHEN $4::boolean THEN $5::text ELSE phone END,
                extra_data=CASE WHEN $6::boolean THEN jsonb_set(COALESCE(extra_data,'{}'::jsonb),'{parentPhone}',to_jsonb($7::text),true) ELSE extra_data END
                WHERE id=$1 RETURNING ${columns}`, [id, has('name'), fields.name || '', has('phone'), fields.phone || '', has('parentPhone'), fields.parentPhone || '']);
            const extraPatch = {};
            for (const k of ['phone2', 'address', 'parents']) if (has(k)) extraPatch[k] = fields[k];
            let updated2 = updated;
            if (Object.keys(extraPatch).length) ({ rows: [updated2] } = await client.query(`UPDATE students SET extra_data = COALESCE(extra_data,'{}'::jsonb) || $2::jsonb WHERE id=$1 RETURNING ${columns}`, [id, JSON.stringify(extraPatch)]));
            const before = {}, after = {};
            for (const key of changed) { before[key] = current[key]; after[key] = fields[key]; }
            const { rows: [event] } = await client.query(`INSERT INTO study_group_events (student_id,kind,data,actor)
                VALUES ($1,'profile-edit',$2::jsonb,$3) RETURNING id::text`,
            [id, JSON.stringify({ actorId: user.id, before, after }), typeof actor?.name === 'string' ? actor.name.slice(0, 120) : '']);
            const result = { ...snapshot(updated2), auditId: event.id };
            await client.query('COMMIT'); return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    }
    return { read, edit };
}
module.exports = { createService };
