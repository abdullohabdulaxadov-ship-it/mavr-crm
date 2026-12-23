const test = require('node:test'); const assert = require('node:assert');
const mock = (f, exports) => { const id = require.resolve(f); require.cache[id] = { id, filename: id, loaded: true, exports }; };
const keys = new Set(), sent = [];
const G = (id, d) => ({ id, data: { name: id, opening: true, startDate: '2026-12-16', timeStart: '14:00', duration: 90, weekdays: [1, 3, 5], ...d } });
const M = { D2: [{ id: '1', name: 'Ali <b>', status: 'absent', note: 'Kasal', manager_id: 'm1', manager: 'Dildora' }, { id: '2', name: 'Vali', status: 'absent', note: '', manager_id: 'm1', manager: 'Dildora' },
    { id: '3', name: 'Keldi', status: 'present', manager_id: 'm1', manager: 'Dildora' }, { id: '4', name: 'Belgisiz', status: null, manager_id: '', manager: null }], D9: [{ id: '9', name: 'X', status: null, manager_id: '' }] };
mock('../server/db', { pool: { query: async (sql, p) => (/FROM study_groups WHERE/.test(sql) ? { rows: [G('D2'), G('D9', { startDate: '' }), G('A1', { opening: false })] } : { rows: M[p[0]] }) } });
mock('../server/services/botIdentity', { recipientByEmployeeId: async () => ({ telegram_id: 7 }), wasSent: async (k, d) => keys.has(k + d), rememberSent: async (k, d) => !keys.has(k + d) && !!keys.add(k + d), forgetSent: async (k, d) => keys.delete(k + d) });
mock('../server/services/telegramApi', { escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), sendMessage: async (c, t) => { sent.push([String(c), t]); } });
const R = require('../server/services/botAttReport');
test.after(() => setImmediate(() => process.exit(process.exitCode || 0)));
test('dars tugagach 15 daqiqadan keyin, bir marta, sabablar bilan', async () => {
    const ctx = m => ({ now: { date: '2026-12-23', minutes: m }, settings: { salesGroupChatId: '-5', notify: {} } });
    assert.equal(await R.run(ctx(944)), 0); assert.equal(await R.run(ctx(945)), 1); assert.equal(await R.run(ctx(946)), 0);
    const [c, t] = sent[0]; assert.equal(c, '-5');
    assert.match(t, /Keldi: <b>1<\/b> · ❌ Kelmadi: <b>2<\/b> · ⏳ Belgilanmagan: <b>1/);
    assert.match(t, /user\?id=7">Dildora[\s\S]*Ali &lt;b&gt; — <b>Kasal<\/b>[\s\S]*Vali — sababi yozilmagan[\s\S]*Menejeri yo'q<\/b>: Belgisiz/);
});
