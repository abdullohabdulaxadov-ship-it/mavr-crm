// Yangi guruhga Telegram chatini o'zi bog'lash
const test = require('node:test'); const assert = require('node:assert');
const mock = (f, exports) => { const id = require.resolve(f); require.cache[id] = { id, filename: id, loaded: true, exports }; };
let name = 'A17', chat = null, chats = [], linked = null;
mock('../server/db', { pool: { query: async (sql, p) => {
    if (/SELECT data->>'name' AS name/.test(sql)) return { rows: [{ name, chat, sales_lang: null }] };
    if (/NOT EXISTS \(SELECT 1 FROM study_groups/.test(sql)) return { rows: chats.map(c => ({ id: c.id, title: c.old || c.title })) };
    if (/^UPDATE study_groups SET data = data \|\| jsonb_build_object\('telegramChatId'/.test(sql)) { linked = p; return { rowCount: 1, rows: [] }; }
    return { rows: [], rowCount: 0 };
} } });
mock('../server/services/telegramApi', { isConfigured: () => true, getMe: async () => ({ id: 9 }), call: async (m, p) => {
    const c = chats.find(x => x.id === p.chat_id); return m === 'getChat' ? { title: c.title, type: 'supergroup' } : { status: c.admin === false ? 'left' : 'administrator', can_invite_users: true }; } });
const R = require('../server/services/botRequiredChats');
const run = async (n, list, cur = null) => { name = n; chats = list; chat = cur; linked = null; return R.autoLinkChat('g1'); };
test("nomi yangilangan yagona chat bog'lanadi", async () => {
    const r = await run('A17', [{ id: '-1001', old: 'A-11 | Beginner', title: 'A17 | Beginner Group | Mavr' }, { id: '-1002', title: 'A1 | Mavr' }, { id: '-1003', title: 'A17 | eski', admin: false }]);
    assert.equal(r.chatId, '-1001'); assert.deepEqual(linked, ['g1', '-1001']);
});
test("ikkita mos / mos yo'q / PMT / allaqachon ulangan — tegilmaydi", async () => {
    assert.equal((await run('A17', [{ id: '-1', title: 'A17 a' }, { id: '-2', title: 'A-17 b' }])).reason, 'many');
    assert.equal((await run('A17', [{ id: '-1', title: 'A1' }])).reason, 'none');
    assert.equal((await run('PMT 6', [{ id: '-1', title: 'PMT 6' }])).reason, 'skip');
    assert.equal((await run('A17', [{ id: '-1', title: 'A17' }], '-5')).reason, 'skip'); assert.equal(linked, null);
});
