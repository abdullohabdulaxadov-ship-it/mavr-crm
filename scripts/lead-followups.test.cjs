const test = require('node:test'); const assert = require('node:assert');
const F = require('../server/services/leadFollowups');
test.after(() => setImmediate(() => process.exit(process.exitCode || 0)));
const now = Date.parse('2026-12-23T10:00:00Z');
const c = (at, created, x = {}) => ({ type: 'follow-up-reminder', reminderAt: at, createdAt: created, text: 'Bog\'lanish: x\nTest vaqti', ...x });
test('eslatma vaqti', () => {
    assert.equal(F.dueReminder([], now), null);
    assert.equal(F.dueReminder([c('2026-12-23T10:05:00Z', 'a')], now), null, 'hali erta');
    assert.ok(F.dueReminder(JSON.stringify([c('2026-12-23T09:59:00Z', 'a')]), now));
    assert.equal(F.dueReminder([c('2026-12-23T05:00:00Z', 'a')], now), null, 'juda eski');
    assert.equal(F.dueReminder([c('2026-12-23T09:59:00Z', 'a'), c('2026-12-24T09:00:00Z', 'b')], now), null, 'yangisi almashtirgan');
    assert.equal(F.dueReminder([c('2026-12-23T09:59:00Z', 'a', { done: true })], now), null);
});
test('yuborish: menejerga bir marta, yopilgan lidga yo\'q', async () => {
    const seen = new Set(), out = [];
    const db = { query: async () => ({ rows: [
        { id: '1', name: 'A<b>', phone: '901112233', status: 'yangi-lidlar', manager_id: 'm', comments: [c('2026-12-23T09:59:00Z', 'a')] },
        { id: '2', name: 'B', phone: '', status: 'muvaffaqiyatsiz-sotuv', manager_id: 'm', comments: [c('2026-12-23T09:59:00Z', 'a')] }] }) };
    const o = { db, now, recipient: async () => ({ chat_id: 5 }), escapeHtml: s => s.replace(/</g, '&lt;'), sendOnce: async (k, key, u, t) => { if (seen.has(key)) return false; seen.add(key); out.push(t); return true; } };
    assert.equal(await F.run(o), 1); assert.equal(await F.run(o), 0);
    assert.match(out[0], /A&lt;b>/); assert.match(out[0], /\+998901112233/); assert.match(out[0], /Test vaqti/);
});
