'use strict';
process.env.BOT_ATTENDANCE_REMIND = '1'; // test: eslatmalar yoqiq holatda tekshiriladi
// Ustozlar guruhi, guruh nazorati, offboard, sotuv murabbiyi, ROP jonli (botTeamOps.js). Baza va Telegram soxta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const sentKeys = new Set();
const st = {};
function reset() {
    sentKeys.clear(); sent.length = 0; calls.length = 0;
    Object.assign(st, {
        newMembers: [{ id: 'm1', student: 'Ali <Vali>', lead_id: 'L1', g: { name: 'A3', teacherId: 'e1', timeStart: '15:30' } }], trials: [], tracked: [],
        groups: [{ id: 'g1', data: { name: 'A3', weekdays: [6], timeStart: '15:30', duration: 90, teacherId: 'e1', telegramChatId: '-100500000003' } },
            { id: 'g2', data: { name: 'A4', weekdays: [6], timeStart: '09:00', teacherId: 'e1' } }],
        counts: { total: 3, marked: 1 },
        botGroups: [{ chat_id: '-100500000003', title: 'A-3 | Beginner' }, { chat_id: '-100500000004', title: 'A-4 | Mavr' }],
        inactive: [{ telegram_id: 55, id: 'x1', name: 'Ketgan Xodim' }],
        users: { reception: [{ telegram_id: 9, chat_id: 9, name: 'Qabul Xodim' }], rop: [{ telegram_id: 1, chat_id: 1, name: 'Rop' }], admin: [{ telegram_id: 2, chat_id: 2, name: 'Boss' }], sales: [{ telegram_id: 3, chat_id: 3, name: 'Dilnoza K', employee_id: 'e9' }] },
    });
}
const pool = {
    async query(sql, p = []) {
        if (/INSERT INTO bot_sent/.test(sql)) { const k = p[0] + '|' + p[1]; if (sentKeys.has(k)) return { rowCount: 0, rows: [] }; sentKeys.add(k); return { rowCount: 1, rows: [] }; }
        if (/SELECT 1 FROM bot_sent/.test(sql)) return { rowCount: sentKeys.has(p[0] + '|' + p[1]) ? 1 : 0, rows: [] };
        if (/DELETE FROM bot_sent/.test(sql)) { sentKeys.delete(p[0] + '|' + p[1]); return { rowCount: 1, rows: [] }; }
        if (/CREATE TABLE IF NOT EXISTS bot_reminder_msgs/.test(sql)) return { rows: [] };
        if (/INSERT INTO bot_reminder_msgs/.test(sql)) { st.tracked.push({ key: p[0], chat_id: p[1], message_id: p[2] }); return { rows: [] }; }
        if (/DELETE FROM bot_reminder_msgs WHERE created_at/.test(sql)) return { rows: [] };
        if (/DELETE FROM bot_reminder_msgs/.test(sql)) { const out = st.tracked.filter(t => t.key === p[0]); st.tracked = st.tracked.filter(t => t.key !== p[0]); return { rows: out }; }
        if (/FROM study_trial_slots t JOIN/.test(sql)) return { rows: st.trials };
        if (/FROM leads l JOIN hr_employees/.test(sql)) return { rows: p[0] ? [{ name: 'Menejer Bonu' }] : [] };
        if (/FROM study_group_members m JOIN study_groups/.test(sql)) return { rows: st.newMembers };
        if (/AS total/.test(sql)) return { rows: [st.counts] };
        if (/FROM study_groups/.test(sql)) return { rows: st.groups };
        if (/SELECT id FROM hr_employees WHERE id = ANY/.test(sql)) return { rows: (st.gone || []).map(id => ({ id })) };
        if (/SELECT name FROM hr_employees/.test(sql)) return { rows: [{ name: 'Ustoz Nodira' }] };
        if (/FROM bot_users b JOIN hr_employees/.test(sql)) return { rows: st.inactive };
        if (/FROM bot_users WHERE employee_id/.test(sql)) return { rows: [{ telegram_id: 77 }] };
        if (/FROM bot_users WHERE role = ANY/.test(sql)) return { rows: p[0].flatMap(r => st.users[r] || []) };
        if (/kind = 'channel'/.test(sql)) return { rows: [] };
        if (/FROM bot_groups/.test(sql)) return { rows: st.botGroups.map(g => ({ ...g, kind: 'supergroup' })) };
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { ustozlar: '-100700000009', family: '-100700000002', school: '-100700000010', exchange: '-100700000011', boshqaruv: '-100700000012', qabulxona: '-100700000013' } } }] };
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true,
    exports: { pool, getLeads: async () => [], getHrEmployeesData: async () => [], LEAD_LANGUAGES: [] } };
const tg = require('../server/services/telegramApi');
const sent = [], calls = [];
tg.isConfigured = () => true;
tg.call = async (m, p) => { calls.push([m, p]); if (m === 'getChatMember') return { status: String(p.chat_id) === '-100700000010' ? 'member' : 'member' }; if (m === 'getChat') throw new Error('x'); return true; };
tg.sendMessage = async (chatId, text) => { sent.push({ chatId: String(chatId), text }); return { message_id: sent.length }; };
const data = require('../server/services/botData');
data.salesTasks = async () => ({ overdue: [{ lead: { name: 'Lid 1' }, mins: 300 }], fresh: [], trials: [], payments: [] });
const ops = require('../server/services/botTeamOps');
const S = f => ({ notify: f });
const SAT = '2026-12-12';

test('yangi o\'quvchi va sinov darsi → Exchange, ustoz belgilanadi, menejer ismi', async () => {
    reset();
    st.trials = [{ lead_id: 'L2', d: '2026-12-14', time_start: '15:30', student: 'Sinov Bola', g: { name: 'A3', teacherId: 'e1' } }];
    await ops.run({ settings: S({ teachersNewStudent: true }), now: { date: SAT, minutes: 700 } });
    await ops.run({ settings: S({ teachersNewStudent: true }), now: { date: SAT, minutes: 701 } });
    assert.equal(sent.length, 2);
    assert.ok(sent.every(s => s.chatId === '-100700000011'));
    assert.match(sent[0].text, /tg:\/\/user\?id=77/);
    assert.match(sent[0].text, /Ali &lt;Vali&gt;[\s\S]*Biriktirdi: <b>Menejer Bonu/);
    assert.match(sent[1].text, /sinov darsi[\s\S]*2–3 dars/);
});

test('davomat: boshlangandan har 2 daqiqa Exchange; 10-daq Boshqaruv+Qabulxona; belgilangach o\'chadi', async () => {
    reset();
    const ctx = m => ({ settings: S({ teachersAttendance: true }), now: { date: SAT, minutes: m } });
    await ops.run(ctx(15 * 60 + 29));
    assert.equal(sent.length, 0, 'darsdan oldin');
    await ops.run(ctx(15 * 60 + 30)); await ops.run(ctx(15 * 60 + 31)); await ops.run(ctx(15 * 60 + 32));
    assert.equal(sent.filter(s => s.chatId === '-100700000011').length, 2);
    await ops.run(ctx(15 * 60 + 40));
    assert.ok(sent.some(s => s.chatId === '-100700000012'));
    const q = sent.find(s => s.chatId === '-100700000013');
    assert.match(q.text, /tg:\/\/user\?id=9/);
    st.counts = { total: 3, marked: 3 };
    await ops.run(ctx(15 * 60 + 42));
    const del = calls.filter(c => c[0] === 'deleteMessage');
    assert.equal(del.length, 3, 'faqat Exchange eslatmalari o\'chadi');
    assert.ok(del.every(c => c[1].chat_id === '-100700000011'));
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
