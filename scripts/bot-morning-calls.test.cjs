const test = require('node:test'); const assert = require('node:assert');
const mock = (f, exports) => { const id = require.resolve(f); require.cache[id] = { id, filename: id, loaded: true, exports }; };
const sentKeys = new Set(), sent = [];
const row = (id, name, mgr, marks, x = {}) => ({ student_id: id, group_id: 'g1', start_date: '2026-12-24', temporary: true, name, phone: '901234567', lead_status: 'sinov-darsida',
    g: { name: 'D2', timeStart: '14:00', weekdays: [2, 4, 6] }, manager_id: mgr, marks, ...x });
const students = [row('1', 'Ali <b>', 'm1', []), row('2', 'Vali', 'm2', ['absent', 'absent']), row('3', 'Keldi', 'm1', ['present']), row('4', 'Egasiz', 'gone', []),
    row('5', 'Bekor', 'm1', [], { lead_status: 'muvaffaqiyatsiz-sotuv' })];
mock('../server/db', { pool: { query: async (sql, p) => {
    if (/FROM study_group_members/.test(sql)) return { rows: students };
    if (/FROM hr_employees/.test(sql)) return { rows: [{ id: 'm1', name: 'Dildora' }, { id: 'm2', name: 'Bonu' }, { id: 'r1', name: 'Rahbar' }] };
    throw new Error(sql);
} } });
mock('../server/services/botIdentity', { recipientByEmployeeId: async id => ({ m1: { chat_id: 11, telegram_id: 11 }, r1: { chat_id: 21, telegram_id: 21 } })[id] || null,
    wasSent: async (k, d) => sentKeys.has(k + d), rememberSent: async (k, d) => !sentKeys.has(k + d) && !!sentKeys.add(k + d), forgetSent: async (k, d) => sentKeys.delete(k + d) });
mock('../server/services/telegramApi', { escapeHtml: s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'), sendMessage: async (c, t) => { sent.push([String(c), t]); } });
mock('../server/services/staffTeam', { effectiveTeams: async () => ({ r1: ['m1', 'm2'] }) });
mock('../server/services/botRequiredChats', { resolvedChats: async () => [{ key: 'sotuv', chatId: '-1' }, { key: 'boshqaruv', chatId: '-2' }] });
const M = require('../server/services/botMorningCalls'); const { reasonOf, phoneOf } = M;
test.after(() => setImmediate(() => process.exit(process.exitCode || 0)));
test('soat 9:00 — menejer, ROP, ikki guruh; bir marta', async () => {
    const ctx = (minutes, date = '2026-12-24') => ({ now: { date, minutes }, settings: { notify: {} } });
    assert.equal(await M.run(ctx(539)), 0); assert.equal(await M.run(ctx(540, '2026-12-25')), 0, 'dars kuni emas');
    assert.equal(await M.run(ctx(540)), 4); assert.equal(await M.run(ctx(541)), 0);
    const by = Object.fromEntries(sent);
    assert.match(by['11'], /Ali &lt;b&gt;/); assert.doesNotMatch(by['11'], /Vali|Keldi|Bekor/);
    assert.match(by['21'], /Dildora[\s\S]*Bonu|Bonu[\s\S]*Dildora/);
    assert.match(by['-1'], /tg:\/\/user\?id=11[\s\S]*Menejeri yo'q[\s\S]*Egasiz/);
    assert.match(by['-2'], /Rahbar/); assert.doesNotMatch(by['-2'], /Vali/);
});
test('kim ro\'yxatga tushadi', () => {
    const r = (marks, isNew = false) => reasonOf({ marks, isNew })?.kind || null;
    assert.equal(r([], true), 'new'); assert.equal(r([]), null);
    assert.equal(r(['absent']), 'new'); assert.equal(r(['absent', 'present']), null);
    assert.equal(r(['absent', 'absent', 'present']), 'missed'); assert.equal(r(['present', 'absent', 'absent']), null);
    assert.equal(r(['excused', 'absent', 'present']), 'missed');
    assert.match(reasonOf({ marks: ['absent', 'absent', 'absent'] }).text, /^3 dars/);
});
test('telefon', () => { assert.equal(phoneOf('901234567'), '+998 90 123 45 67'); assert.equal(phoneOf(''), "telefoni yo'q"); });
