'use strict';

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const validUser = user => !!user && typeof user.id === 'string'
    && /^[A-Za-z0-9_-]{1,100}$/.test(user.id)
    && ['admin', 'boshliq'].includes(user.role) && user.realRole !== 'administrator';

function normalize(data) {
    if (data == null) return { enabled: false, revision: 0, updatedAt: null, updatedBy: null };
    if (typeof data !== 'object' || Array.isArray(data) || typeof data.enabled !== 'boolean'
        || !Number.isSafeInteger(data.revision) || data.revision < 0
        || data.revision > 1000000000) throw fail('Chek kanali sozlamasi tekshirilishi kerak', 409);
    return { enabled: data.enabled, revision: data.revision,
        updatedAt: typeof data.updatedAt === 'string' ? data.updatedAt : null,
        updatedBy: typeof data.updatedBy === 'string' ? data.updatedBy : null };
}

function createService({ pool, operatorReady = () => false, providerReady = () => false,
    now = () => new Date() }) {
    if (!pool) throw new TypeError('Receipt settings require a pool');
    const permitted = user => {
        if (!user?.id) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!validUser(user)) throw fail('Chek kanalini boshqarishga ruxsat yo‘q', 403);
    };
    const readiness = () => {
        let operator = false, provider = false;
        try { operator = operatorReady() === true; } catch (_) { /* fail closed */ }
        try { provider = providerReady() === true; } catch (_) { /* fail closed */ }
        return { operatorReady: operator, providerReady: provider };
    };
    const output = state => ({ ...state, ...readiness() });
    async function get(user) {
        permitted(user);
        const { rows: [row] } = await pool.query("SELECT data FROM json_data WHERE key='task9ReceiptDelivery'");
        return { ...output(normalize(row?.data)), actorId: user.id };
    }
    async function set(body, user) {
        permitted(user);
        if (!body || typeof body !== 'object' || Array.isArray(body)
            || Object.keys(body).some(key => !['enabled', 'expectedRevision', 'confirmation'].includes(key))
            || typeof body.enabled !== 'boolean' || !Number.isSafeInteger(body.expectedRevision)
            || body.expectedRevision < 0 || body.expectedRevision > 1000000000
            || body.confirmation !== undefined && typeof body.confirmation !== 'string')
            throw fail('Chek kanali so‘rovi noto‘g‘ri');
        if (body.enabled && body.confirmation !== 'CHEKLARNI YUBORISH')
            throw fail('Chek yuborishni yoqish alohida tasdiqlanishi kerak');
        const ready = readiness();
        if (body.enabled && (!ready.operatorReady || !ready.providerReady))
            throw fail('Chek yuborish ishga tayyor emas; operator va bot sozlamalarini tekshiring', 409);
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            // Serialize with the canonical cashier before choosing whether its
            // receipt enters the outbox. A setting change cannot split a commit.
            await client.query("SELECT pg_advisory_xact_lock(hashtext('study-group-writes'))");
            await client.query(`INSERT INTO json_data(key,data) VALUES('task9ReceiptDelivery',
                '{"enabled":false,"revision":0}'::jsonb) ON CONFLICT(key) DO NOTHING`);
            const { rows: [row] } = await client.query("SELECT data FROM json_data WHERE key='task9ReceiptDelivery' FOR UPDATE");
            const current = normalize(row?.data);
            if (current.revision !== body.expectedRevision)
                throw fail('Chek kanali sozlamasi boshqa oynada o‘zgargan. Qayta yuklang', 409);
            if (current.enabled === body.enabled) {
                await client.query('COMMIT'); return output(current);
            }
            const next = { enabled: body.enabled, revision: current.revision + 1,
                updatedAt: now().toISOString(), updatedBy: user.id };
            await client.query("UPDATE json_data SET data=$1::jsonb WHERE key='task9ReceiptDelivery'", [JSON.stringify(next)]);
            await client.query('COMMIT');
            return output(next);
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { get, set };
}

module.exports = { createService, normalize };
