const test = require('node:test'); const assert = require('node:assert');
const mock = (f, exports) => { const id = require.resolve(f); require.cache[id] = { id, filename: id, loaded: true, exports }; };
const calls = [], sent = [], log = new Set(); const member = {};
const users = [{ telegram_id: 1, chat_id: 1, name: 'Rahbar', role: 'admin', kind: 'employee', active: true, employee_id: '' }, { telegram_id: 2, chat_id: 2, name: 'Dildora', role: 'sales', kind: 'employee', active: true, employee_id: 'm1' }, { telegram_id: 3, chat_id: 3, name: 'Ustoz', role: 'teacher', kind: 'employee', active: true, employee_id: 't' }];
const G = (id, name) => ({ id, data: { name, telegramChatId: '-100' + id, ...(name === 'D1' ? { teacherId: 't' } : {}) } });
mock('../server/db', { pool: { query: async (sql, p) => {
    if (/FROM study_groups WHERE/.test(sql)) return { rows: [G('1111', 'D1'), G('2222', 'K1')] };
    if (/FROM bot_groups/.test(sql)) return { rows: [{ id: '-1001111', title: 'D1 | Nemis' }, { id: '-1002222', title: 'K1 | Koreys' }] };
    if (/SELECT DISTINCT m.group_id/.test(sql)) return { rows: p[0] === 'm1' ? [{ group_id: '2222' }] : [] };
    if (/FROM bot_sent/.test(sql)) return { rows: [...log].map(x => { const [kind, dedupe_key] = x.split('|'); return { kind, dedupe_key }; }) };
    if (/b\.role = 'teacher'/.test(sql)) return { rows: users.filter(u => u.role === 'teacher') };
    if (/SELECT b\.\* FROM bot_users/.test(sql)) return { rows: users.filter(u => p[0].includes(u.role)) };
    return { rows: [] };
} } });
mock('../server/services/telegramApi', { getMe: async () => ({ id: 99 }), escapeHtml: s => String(s), deleteMessage: async (c, m) => { calls.push(['del', c, m]); }, sendMessage: async (c, t) => { sent.push([String(c), t]); },
    call: async (m, p) => { calls.push([m, p]); if (m === 'createChatInviteLink') return { invite_link: 'https://t.me/+x' + p.chat_id.slice(-1) }; if (m === 'getChatMember' && p.user_id === 99) return { status: 'administrator', can_delete_messages: true, can_pin_messages: true }; if (m === 'getChatMember') return { status: member[p.chat_id + ':' + p.user_id] || 'left' }; return true; } });
mock('../server/services/botIdentity', { getBotUser: async id => users.find(u => u.telegram_id === id), rememberSent: async (k, d) => !!log.add(`${k}|${d}`), forgetSent: async () => {}, wasSent: async () => false });
mock('../server/services/botRequiredChats', { serviceChatIds: async () => new Set(), canonChatId: String, chatTitleMatchesGroup: () => true, botChatStatus: async () => ({ admin: true, canInvite: true }), resolvedChats: async () => [{ key: 'boshqaruv', chatId: '-9' }] });
mock('../server/services/botSettings', { getBotSettings: async () => ({ notify: { staffGroups: true } }) });
mock('../server/services/botGate', { invalidate() {} });
const S = require('../server/services/staffGroups');
test('talablar: rahbar — hammasi, menejer — o\'quvchisi bor guruh, ustoz — yo\'q', async () => {
    const r = async p => (await S.requirements({ kind: 'employee', ...p })).map(x => x.title);
    assert.deepEqual(await r({ role: 'admin' }), ['D1 guruhi', 'K1 guruhi']); assert.deepEqual(await r({ role: 'reception' }), ['D1 guruhi', 'K1 guruhi']);
    assert.deepEqual(await r({ role: 'sales', employeeId: 'm1' }), ['K1 guruhi']); assert.deepEqual(await r({ role: 'teacher' }), []);
});
test('xabarlar bir marta: Boshqaruv, rahbar, menejer', async () => {
    const ctx = { settings: { notify: { staffGroups: true } } };
    assert.equal(await S.run(ctx), 3); assert.equal(await S.run(ctx), 0);
    const by = Object.fromEntries(sent); assert.match(by['-9'], /Nemis tili: .*D1[\s\S]*Koreys tili: .*K1/); assert.match(by['2'], /K1/); assert.doesNotMatch(by['2'], /D1/);
});
test('kirishi bilan anonim, kirish xabari o\'chadi; ustoz begona guruhda tegilmaydi', async () => {
    calls.length = 0;
    await S.onChatMember({ chat: { id: -1002222 }, new_chat_member: { status: 'member', user: { id: 2 } } });
    assert.ok(calls.some(c => c[0] === 'promoteChatMember' && c[1].is_anonymous && c[1].user_id === 2));
    await S.onJoinMessage({ chat: { id: -1002222 }, message_id: 5, new_chat_members: [{ id: 2 }] }); assert.ok(calls.some(c => c[0] === 'del' && c[2] === 5));
    calls.length = 0;
    await S.onChatMember({ chat: { id: -1002222 }, new_chat_member: { status: 'member', user: { id: 3 } } }); await S.onJoinMessage({ chat: { id: -1002222 }, message_id: 6, new_chat_members: [{ id: 3 }] });
    assert.equal(calls.length, 0);
});
test("ustoz o'z guruhida: anonim EMAS admin, «Ustoz» yorlig'i, faqat botda bor huquqlar", async () => {
    calls.length = 0;
    await S.onChatMember({ chat: { id: -1001111 }, new_chat_member: { status: 'member', user: { id: 3 } } });
    const p = calls.find(c => c[0] === 'promoteChatMember')[1];
    assert.deepEqual(p, { chat_id: '-1001111', user_id: 3, can_manage_chat: true, can_delete_messages: true, can_pin_messages: true, is_anonymous: false });
    assert.equal(calls.find(c => c[0] === 'setChatAdministratorCustomTitle')[1].custom_title, 'Ustoz');
});
