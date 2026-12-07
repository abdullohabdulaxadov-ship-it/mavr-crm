'use strict';
process.env.BOT_ATTENDANCE_REMIND = '1'; // test: davomat xabarlari yoqiq holatda tekshiriladi
// O'quvchi/ota-ona/o'quv guruhi xabarlari (botStudentMsgs.js). Baza va Telegram soxta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const sentKeys = new Set();
const st = {};
const pool = {
    async query(sql, p = []) {
        if (/INSERT INTO bot_sent/.test(sql)) { const k = p[0] + '|' + p[1]; if (sentKeys.has(k)) return { rowCount: 0, rows: [] }; sentKeys.add(k); return { rowCount: 1, rows: [] }; }
        if (/DELETE FROM bot_sent/.test(sql)) { sentKeys.delete(p[0] + '|' + p[1]); return { rowCount: 1, rows: [] }; }
        if (/WHERE a.status = 'absent' AND a.date/.test(sql)) return { rows: st.absent };
        if (/ORDER BY date DESC LIMIT 1/.test(sql)) return { rows: st.prev };
        if (/FROM bot_users WHERE student_id = ANY/.test(sql)) return { rows: p[0].filter(id => st.linked.includes(id)).map(id => ({ student_id: id, chat_id: 'c_' + id })) };
        if (/FROM bot_users WHERE employee_id/.test(sql)) return { rows: [{ chat_id: 't1', telegram_id: 1 }] };
        if (/SELECT DISTINCT m.student_id/.test(sql)) return { rows: st.payers };
        if (/FROM study_ledger/.test(sql)) return { rows: st.ledger };
        if (/FROM study_grades gr\s+JOIN students/.test(sql)) return { rows: st.graded };
        if (/FROM study_groups WHERE deleted_at IS NULL/.test(sql)) return { rows: st.groups };
        if (/FROM study_exams/.test(sql)) return { rows: st.exams };
        if (/SELECT id, name FROM students WHERE id = ANY/.test(sql)) return { rows: [{ id: 's1', name: 'Ali V' }, { id: 's2', name: 'Vali A' }, { id: 's3', name: 'Sobir X' }] };
        if (/kind = 'schedule-changed'/.test(sql)) return { rows: st.events };
        if (/kind = 'channel'/.test(sql)) return { rows: [] };
        if (/FROM bot_groups/.test(sql)) return { rows: [] };
        if (/FROM json_data/.test(sql)) return { rows: [{ data: {} }] };
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true, exports: { pool } };
const tg = require('../server/services/telegramApi');
const sent = [];
tg.isConfigured = () => true;
tg.call = async () => { throw new Error('x'); };
tg.sendMessage = async (chatId, text) => { sent.push({ chatId: String(chatId), text }); return { message_id: 1 }; };
const m = require('../server/services/botStudentMsgs');
const S = f => ({ notify: f });
const D = '2026-12-10';
function reset() {
    sent.length = 0; sentKeys.clear();
    Object.assign(st, { absent: [], prev: [], linked: ['s1', 's2'], payers: [], ledger: [], graded: [], exams: [], events: [],
        groups: [{ id: 'g1', data: { name: 'A3', timeStart: '15:30', telegramChatId: '-100500000003' } }] });
}

test('kelmadi: o\'quvchiga; ketma-ket 2 marta — ustozga ham; botga ulanmagan — jim', async () => {
    reset();
    st.absent = [{ student_id: 's1', group_id: 'g1', d: D, name: 'Ali V', g: { name: 'A3', teacherId: 'e1' } }, { student_id: 's9', group_id: 'g1', d: D, name: 'Yo\'q', g: { name: 'A3' } }];
    st.prev = [{ status: 'absent' }];
    await m.run({ settings: S({ studentAbsence: true }), now: { date: D, minutes: 1000 } });
    await m.run({ settings: S({ studentAbsence: true }), now: { date: D, minutes: 1001 } });
    assert.deepEqual(sent.map(s => s.chatId), ['c_s1', 't1']);
    assert.match(sent[1].text, /ketma-ket 2 darsni/);
});

test('to\'lov: to\'lov kuni va 3 kun o\'tib; faqat qarzdorga', async () => {
    reset();
    st.payers = [{ student_id: 's1', name: 'Ali V' }, { student_id: 's2', name: 'Vali A' }];
    st.ledger = [{ id: 1, student_id: 's1', kind: 'charge', amount: 440000, date: D }, { id: 2, student_id: 's2', kind: 'charge', amount: 440000, date: D }, { id: 3, student_id: 's2', kind: 'payment', amount: 440000, date: D }];
    await m.run({ settings: S({ studentPayment: true }), now: { date: D, minutes: 605 } });
    assert.deepEqual(sent.map(s => s.chatId), ['c_s1']);
    assert.match(sent[0].text, /bugun to'lov kuni/);
    await m.run({ settings: S({ studentPayment: true }), now: { date: '2026-12-13', minutes: 605 } });
    assert.match(sent[1].text, /hali qilinmagan/);
});

test('baho: o\'quvchiga vazifa va faollik bilan', async () => {
    reset();
    st.graded = [{ student_id: 's1', group_id: 'g1', d: D, homework: 5, activity: 4, name: 'Ali V', g: { name: 'A3' } }];
    await m.run({ settings: S({ studentGrade: true }), now: { date: D, minutes: 1000 } });
    assert.match(sent[0].text, /uy vazifasi — <b>5<\/b>, faollik — <b>4<\/b>[\s\S]*A'lo/);
});

test('imtihon top-3 guruhga (hamma kiritilgach), jadval o\'zgarishi guruhga', async () => {
    reset();
    st.exams = [{ id: 7, group_id: 'g1', title: 'Unit 1 test', d: D, max_score: 100, results: { s1: 80, s2: 95, s3: 60 }, members: 3 }];
    st.events = [{ id: 11, group_id: 'g1', text: 'Dars kunlari: Du, Cho, Ju → Se, Pa, Sha (2026-12-15 dan)' }];
    await m.run({ settings: S({ groupExamTop: true, groupSchedule: true }), now: { date: D, minutes: 700 } });
    assert.equal(sent.length, 2);
    assert.ok(sent.every(s => s.chatId === '-100500000003'));
    assert.match(sent[0].text, /🥇 Vali — <b>95<\/b>[\s\S]*🥈 Ali — <b>80/);
    assert.match(sent[1].text, /Dars jadvali o'zgardi/);
});

test('e\'lon: barcha bog\'langan guruhlarga, HTML xavfsiz', async () => {
    reset();
    const r = await m.broadcast('Ertaga <dars> yo\'q');
    assert.deepEqual(r, { ok: 1, total: 1 });
    assert.match(sent[0].text, /&lt;dars&gt;/);
});
