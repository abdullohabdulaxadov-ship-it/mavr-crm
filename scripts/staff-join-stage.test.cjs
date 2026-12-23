const test = require('node:test'); const assert = require('node:assert');
const id = require.resolve('../server/db'); let saved = null;
require.cache[id] = { id, filename: id, loaded: true, exports: { pool: { query: async (s, p) => { if (/INSERT/.test(s)) saved = JSON.parse(p[0]); return { rows: [] }; } } } };
const S = require('../server/services/staffJoinStage');
const L = n => Array.from({ length: n }, (_, i) => ({ key: 'g' + (i + 1) })); const k = a => a.map(x => x.key).join();
test("3 tadan, orada 1 soat; boshlanishdan oldin so'ralmaydi", async () => {
    const t = S.START_AT, all = L(7), H = S.GAP_MS;
    assert.equal(k(await S.pick(1, all, t - 1)), '');
    assert.equal(k(await S.pick(1, all, t)), 'g1,g2,g3');
    assert.equal(k(await S.pick(1, all.slice(2), t + 5)), 'g3');
    assert.equal(k(await S.pick(1, all.slice(3), t + 10)), '');
    assert.equal(k(await S.pick(1, all.slice(3), t + H)), '');
    assert.equal(k(await S.pick(1, all.slice(3), t + 10 + H)), 'g4,g5,g6');
    assert.equal(k(await S.pick(2, all, t + 1)), 'g1,g2,g3');
    assert.equal(k(await S.pick(3, [], t + 1)), '');
    await S._flush(); assert.deepEqual(saved['2'].keys, ['g1', 'g2', 'g3']);
});
