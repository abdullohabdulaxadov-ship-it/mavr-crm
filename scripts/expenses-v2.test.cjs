// D-F5: xarajatlar servisi — ruxsat va validatsiya (bazasiz, soxta pool)
const test = require('node:test');
const assert = require('node:assert');
const exp = require('../server/services/expensesV2');
const pool = { query: async () => ({ rows: [], rowCount: 0 }) };
test('xarajatlar: sotuv menejeriga ruxsat yo‘q', async () => {
    await assert.rejects(() => exp.list(pool, { role: 'sales_manager' }, '2026-12'), e => e.status === 403);
    await assert.rejects(() => exp.add(pool, { role: 'teacher' }, {}), e => e.status === 403);
});
test('xarajatlar: noto‘g‘ri summa/kategoriya rad etiladi', async () => {
    const u = { role: 'admin', realRole: 'admin' };
    await assert.rejects(() => exp.add(pool, u, { amount: 0, category: 'ijara', date: '2026-12-01' }), /Summa/);
    await assert.rejects(() => exp.add(pool, u, { amount: 5, category: 'x', date: '2026-12-01' }), /Kategoriya/);
    await assert.rejects(() => exp.remove(pool, u, 'auto:ijara'), /Avtomatik/);
});
