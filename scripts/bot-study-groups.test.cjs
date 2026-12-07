'use strict';
process.env.BOT_ATTENDANCE_REMIND = '1'; // test: davomat xabarlari yoqiq holatda tekshiriladi
// O'quv guruhlariga bot xabarlari (botStudyGroups.js). Baza va Telegram soxta — haqiqiy so'rov yo'q.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const sentKeys = new Set();
const db = { groups: [], attendance: [], members: [], materials: [], history: {} };
const pool = {
    async query(sql, p = []) {
        if (/INSERT INTO bot_sent/.test(sql)) { const k = p[0] + '|' + p[1]; if (sentKeys.has(k)) return { rowCount: 0, rows: [] }; sentKeys.add(k); return { rowCount: 1, rows: [] }; }
        if (/DELETE FROM bot_sent/.test(sql)) { sentKeys.delete(p[0] + '|' + p[1]); return { rowCount: 1, rows: [] }; }
        if (/FROM study_groups/.test(sql)) return { rows: db.groups };
        if (/FROM study_attendance/.test(sql)) {
            const m = new Map();
            for (const a of db.attendance.filter(a => a.group === p[0] && a.date === p[1])) m.set(a.status, (m.get(a.status) || 0) + 1);
            return { rows: [...m].map(([status, n]) => ({ status, n })) };
        }
        if (/COUNT\(\*\)::int AS n FROM study_group_members/.test(sql)) return { rows: [{ n: db.members.filter(m => m.group === p[0]).length }] };
        if (/FROM study_group_members m JOIN students/.test(sql)) return { rows: db.members.filter(m => m.group === p[0]).map(m => ({ id: m.id, name: m.name })) };
        if (/FROM study_materials/.test(sql)) return { rows: db.materials.filter(m => p[0].includes(m.group_id)) };
        if (/studentProgressHistory/.test(sql)) return { rows: [{ data: db.history }] };
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { family: '-100900000001' } } }] };
        if (/FROM bot_groups/.test(sql)) return { rows: [] };
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true, exports: { pool } };
const tg = require('../server/services/telegramApi');
const sent = [];
tg.isConfigured = () => true;
tg.call = async () => { throw new Error('getChat yo\'q'); };
tg.sendMessage = async (chatId, text) => { sent.push({ chatId, text }); return {}; };
process.env.TELEGRAM_LEAD_GROUP_CHAT_ID = '';
const bsg = require('../server/services/botStudyGroups');

const SAT = '2026-12-12'; // shanba
const settings = (flags) => ({ studyLessonReminderMinutes: 60, notify: { studyLessonReminder: false, studyAttendance: false, studyHomework: false, studyRating: false, ...flags } });
function reset() {
    sent.length = 0; sentKeys.clear();
    db.groups = [
        { id: 'g1', data: { name: 'A3', weekdays: [2, 4, 6], timeStart: '15:30', duration: 90, telegramChatId: '-100500000003', startDate: '2026-09-01', endDate: '2027-06-01' } },
        { id: 'g2', data: { name: 'Family xato', weekdays: [6], timeStart: '15:30', telegramChatId: '-100900000001' } }, // xizmat chati — taqiqlangan
        { id: 'g3', data: { name: 'A9', weekdays: [1], timeStart: '10:00', telegramChatId: '-100500000009' } },
    ];
    db.members = [{ group: 'g1', id: 's1', name: 'Ali Valiyev' }, { group: 'g1', id: 's2', name: 'Vali Aliyev' }, { group: 'g1', id: 's3', name: 'Sobir X' }];
    db.attendance = []; db.materials = []; db.history = {};
}

test('dars eslatmasi: faqat bugungi guruh, oynada, bir marta; xizmat chatiga hech qachon', async () => {
    reset();
    const ctx = { settings: settings({ studyLessonReminder: true }), now: { date: SAT, minutes: 14 * 60 + 40 } };
    assert.equal(await bsg.run(ctx), 1);
    assert.equal(await bsg.run(ctx), 0);
    assert.deepEqual(sent.map(s => s.chatId), ['-100500000003']);
    assert.match(sent[0].text, /15:30/);
    reset();
    assert.equal(await bsg.run({ ...ctx, now: { date: SAT, minutes: 14 * 60 } }), 0, 'oynadan oldin');
});

test('davomat: to\'liq belgilanmaguncha kutadi, faqat sonlar, ism yo\'q', async () => {
    reset();
    const ctx = { settings: settings({ studyAttendance: true }), now: { date: SAT, minutes: 17 * 60 + 30 } };
    db.attendance = [{ group: 'g1', date: SAT, status: 'present' }, { group: 'g1', date: SAT, status: 'absent' }];
    assert.equal(await bsg.run(ctx), 0);
    db.attendance.push({ group: 'g1', date: SAT, status: 'late' });
    assert.equal(await bsg.run(ctx), 1);
    assert.match(sent[0].text, /2 \/ 3/);
    assert.doesNotMatch(sent[0].text, /Ali|Vali|Sobir/);
});

test('uy vazifasi: yangi material guruhga, /uploads to\'liq havola', async () => {
    reset();
    db.materials = [{ id: 7, group_id: 'g1', title: 'Unit 5', url: '/uploads/u5.pdf', description: '<b>1-3</b> mashq', due: '2026-12-14' }, { id: 8, group_id: 'g2', title: 'x', url: 'https://a.b' }];
    const ctx = { settings: settings({ studyHomework: true }), now: { date: SAT, minutes: 600 } };
    assert.equal(await bsg.run(ctx), 1);
    assert.match(sent[0].text, /https:\/\/mavriyat\.uz\/uploads\/u5\.pdf/);
    assert.match(sent[0].text, /&lt;b&gt;1-3/);
    assert.equal(await bsg.run(ctx), 0);
});

test('reyting: shanba 18:00, haftalik top-3, faqat ism', async () => {
    reset();
    db.history = { s1: { '2026-12-08': { coins: 30 }, '2026-12-01': { coins: 999 } }, s2: { '2026-12-11': { coins: 50 } }, s3: {} };
    const ctx = { settings: settings({ studyRating: true }), now: { date: SAT, minutes: 18 * 60 + 1 } };
    assert.equal(await bsg.run(ctx), 1);
    assert.match(sent[0].text, /🥇 Vali — <b>50<\/b>[\s\S]*🥈 Ali — <b>30<\/b>/);
    assert.doesNotMatch(sent[0].text, /Sobir|Valiyev/);
    reset();
    assert.equal(await bsg.run({ ...ctx, now: { date: '2026-12-11', minutes: 18 * 60 + 1 } }), 0, 'juma emas');
});

test('hammasi o\'chiq — bazaga ham tegmaydi', async () => {
    reset();
    db.groups = null;
    assert.equal(await bsg.run({ settings: settings({}), now: { date: SAT, minutes: 600 } }), 0);
});
