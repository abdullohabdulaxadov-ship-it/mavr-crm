'use strict';
// Ustozlar guruhi, guruh nazorati, offboard, sotuv murabbiyi, ROP jonli (botTeamOps.js). Baza va Telegram soxta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const sentKeys = new Set();
const st = {};
function reset() {
    sentKeys.clear(); sent.length = 0; calls.length = 0;
    Object.assign(st, {
        newMembers: [{ id: 'm1', student: 'Ali <Vali>', g: { name: 'A3', teacherId: 'e1', timeStart: '15:30' } }],
        groups: [{ id: 'g1', data: { name: 'A3', weekdays: [6], timeStart: '15:30', duration: 90, teacherId: 'e1', telegramChatId: '-100500000003' } },
            { id: 'g2', data: { name: 'A4', weekdays: [6], timeStart: '09:00', teacherId: 'e1' } }],
        counts: { total: 3, marked: 1 },
        botGroups: [{ chat_id: '-100500000003', title: 'A-3 | Beginner' }, { chat_id: '-100500000004', title: 'A-4 | Mavr' }],
        inactive: [{ telegram_id: 55, id: 'x1', name: 'Ketgan Xodim' }],
        users: { rop: [{ telegram_id: 1, chat_id: 1, name: 'Rop' }], admin: [{ telegram_id: 2, chat_id: 2, name: 'Boss' }], sales: [{ telegram_id: 3, chat_id: 3, name: 'Dilnoza K', employee_id: 'e9' }] },
    });
}
const pool = {
    async query(sql, p = []) {
        if (/INSERT INTO bot_sent/.test(sql)) { const k = p[0] + '|' + p[1]; if (sentKeys.has(k)) return { rowCount: 0, rows: [] }; sentKeys.add(k); return { rowCount: 1, rows: [] }; }
        if (/SELECT 1 FROM bot_sent/.test(sql)) return { rowCount: sentKeys.has(p[0] + '|' + p[1]) ? 1 : 0, rows: [] };
        if (/DELETE FROM bot_sent/.test(sql)) { sentKeys.delete(p[0] + '|' + p[1]); return { rowCount: 1, rows: [] }; }
        if (/FROM study_group_members m\s+JOIN study_groups/.test(sql)) return { rows: st.newMembers };
        if (/AS total/.test(sql)) return { rows: [st.counts] };
        if (/FROM study_groups/.test(sql)) return { rows: st.groups };
        if (/SELECT id FROM hr_employees WHERE id = ANY/.test(sql)) return { rows: (st.gone || []).map(id => ({ id })) };
        if (/SELECT name FROM hr_employees/.test(sql)) return { rows: [{ name: 'Ustoz Nodira' }] };
        if (/FROM bot_users b JOIN hr_employees/.test(sql)) return { rows: st.inactive };
        if (/FROM bot_users WHERE employee_id/.test(sql)) return { rows: [{ telegram_id: 77 }] };
        if (/FROM bot_users WHERE role = ANY/.test(sql)) return { rows: p[0].flatMap(r => st.users[r] || []) };
        if (/kind = 'channel'/.test(sql)) return { rows: [] };
        if (/FROM bot_groups/.test(sql)) return { rows: st.botGroups.map(g => ({ ...g, kind: 'supergroup' })) };
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { ustozlar: '-100700000009', family: '-100700000002', school: '-100700000010' } } }] };
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true,
    exports: { pool, getLeads: async () => [], getHrEmployeesData: async () => [], LEAD_LANGUAGES: [] } };
const tg = require('../server/services/telegramApi');
const sent = [], calls = [];
tg.isConfigured = () => true;
tg.call = async (m, p) => { calls.push([m, p]); if (m === 'getChatMember') return { status: String(p.chat_id) === '-100700000010' ? 'member' : 'member' }; if (m === 'getChat') throw new Error('x'); return true; };
tg.sendMessage = async (chatId, text) => { sent.push({ chatId: String(chatId), text }); return {}; };
const data = require('../server/services/botData');
data.salesTasks = async () => ({ overdue: [{ lead: { name: 'Lid 1' }, mins: 300 }], fresh: [], trials: [], payments: [] });
const ops = require('../server/services/botTeamOps');
const S = f => ({ notify: f });
const SAT = '2026-12-12';

test('yangi o\'quvchi → Ustozlar guruhi, ustoz eslatiladi, HTML xavfsiz, bir marta', async () => {
    reset();
    await ops.run({ settings: S({ teachersNewStudent: true }), now: { date: SAT, minutes: 700 } });
    await ops.run({ settings: S({ teachersNewStudent: true }), now: { date: SAT, minutes: 701 } });
    assert.equal(sent.length, 1);
    assert.equal(sent[0].chatId, '-100700000009');
    assert.match(sent[0].text, /tg:\/\/user\?id=77/);
    assert.match(sent[0].text, /Ali &lt;Vali&gt;/);
});

test('davomat belgilanmagan: dars tugagach 30 daqiqadan keyin, faqat bugungi guruh', async () => {
    reset();
    const ctx = m => ({ settings: S({ teachersAttendance: true }), now: { date: SAT, minutes: m } });
    await ops.run(ctx(17 * 60 + 10));
    assert.equal(sent.filter(s => /A3/.test(s.text)).length, 0, '30 daqiqa o\'tmagan');
    await ops.run(ctx(17 * 60 + 31));
    assert.ok(sent.some(s => /A3.*1\/3/s.test(s.text)));
    st.counts = { total: 3, marked: 3 }; sent.length = 0; sentKeys.clear();
    await ops.run(ctx(17 * 60 + 31));
    assert.equal(sent.filter(s => /A3/.test(s.text)).length, 0);
});

test('guruh nazorati: 10:00 da ROP va rahbarga, bog\'lanmagan guruh nomzod chat bilan', async () => {
    reset();
    await ops.run({ settings: S({ groupWatch: true }), now: { date: SAT, minutes: 601 } });
    assert.deepEqual(sent.map(s => s.chatId).sort(), ['1', '2']);
    assert.match(sent[0].text, /A4<\/b> — bot qo'shilgan «A-4 \| Mavr»/);
    assert.doesNotMatch(sent[0].text, /A3<\/b>/);
});

test('offboard: faqat xodim chatlaridan kick, o\'quvchilar kanalidan emas; bir marta', async () => {
    reset();
    await ops.run({ settings: S({ offboard: true }), now: { date: '2026-12-13', minutes: 100 } });
    const bans = calls.filter(c => c[0] === 'banChatMember').map(c => String(c[1].chat_id));
    assert.ok(bans.includes('-100700000009') && bans.includes('-100700000002'));
    assert.ok(!bans.includes('-100700000010'), 'Mavr School kanaliga tegilmaydi');
    assert.equal(calls.filter(c => c[0] === 'unbanChatMember').length, bans.length);
    const before = calls.length;
    await ops.run({ settings: S({ offboard: true }), now: { date: '2026-12-13', minutes: 101 } });
    assert.equal(calls.length, before);
});

test('sotuv murabbiyi 15:00; yakshanba jim', async () => {
    reset();
    await ops.run({ settings: S({ salesCoach: true }), now: { date: SAT, minutes: 905 } });
    assert.equal(sent.length, 1); assert.match(sent[0].text, /Dilnoza, 1 ta lid/);
    reset();
    await ops.run({ settings: S({ salesCoach: true }), now: { date: '2026-12-13', minutes: 905 } });
    assert.equal(sent.length, 0);
});

test('ishdan ketgan menejerga lid ma\'lumoti bormaydi; 4+ o\'quvchi — bitta jamlangan xabar', async () => {
    reset(); st.gone = ['e9'];
    await ops.run({ settings: S({ salesCoach: true }), now: { date: SAT, minutes: 905 } });
    assert.equal(sent.length, 0);
    st.gone = [];
    reset();
    st.newMembers = [1, 2, 3, 4, 5].map(i => ({ id: 'b' + i, student: 'O' + i, g: { name: 'A5', teacherId: 'e1' } }));
    await ops.run({ settings: S({ teachersNewStudent: true }), now: { date: SAT, minutes: 700 } });
    assert.equal(sent.length, 1); assert.match(sent[0].text, /5<\/b> ta yangi/);
});
