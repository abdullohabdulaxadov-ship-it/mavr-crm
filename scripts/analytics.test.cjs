// Analitika (D-N1 / Jamoa J-An*): ruxsat, davr oralig'i, bo'lim (bazasiz, soxta pool)
const test = require('node:test');
const assert = require('node:assert');
const an = require('../server/services/analytics');
const pool = { query: async () => ({ rows: [] }) };
test('analitika: faqat rahbariyat (admin/boshliq/boshqaruvchi) ko‘radi', async () => {
    for (const role of ['rop', 'sales_manager', 'teacher', 'yordamchi', 'hr', 'targetolog', 'tozalovchi', 'administrator']) {
        await assert.rejects(() => an.summary(pool, { role }, { tab: 'sales' }), e => e.status === 403, role);
        await assert.rejects(() => an.report(pool, { role }, {}), e => e.status === 403, role);
    }
    // Qabulxona administratori admin taxallusi bilan kirsa ham — yo'q
    await assert.rejects(() => an.summary(pool, { role: 'admin', realRole: 'administrator' }, { tab: 'fin' }), e => e.status === 403);
    for (const role of ['admin', 'boshliq', 'boshqaruvchi']) assert.ok(an.canView({ role, realRole: role }), role);
    for (const tab of ['x', 'constructor', '__proto__', 'toString']) await assert.rejects(() => an.summary(pool, { role: 'admin', realRole: 'admin' }, { tab }), e => e.status === 400, tab);
});
test('analitika: davr — hafta dushanbadan, oy/chorak boshidan, bugungacha', () => {
    const r = an.range('week'); const d = new Date(r.from + 'T00:00:00Z');
    assert.strictEqual(d.getUTCDay(), 1); assert.ok(r.from <= r.to);
    assert.match(an.range('month').from, /-01$/);
    assert.match(an.range('quarter').from, /-(01|04|07|10)-01$/);
    assert.strictEqual(an.range('day').from, an.range('day').to);
    assert.strictEqual(an.range('nonsense').period, 'month');
});
test('analitika: bo‘lim lavozimdan', () => {
    assert.strictEqual(an.deptOf({ role: 'ingliz-oqituvchi' }), 'Akademik');
    assert.strictEqual(an.deptOf({ role: 'sotuv-menejeri' }), 'Sotuv');
    assert.strictEqual(an.deptOf({ role: 'rop' }), 'Sotuv');
    assert.strictEqual(an.deptOf({ role: 'x', department: 'Ofis' }), 'Ofis');
});
