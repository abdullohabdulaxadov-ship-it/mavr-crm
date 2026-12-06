'use strict';
// O'quvchi bot qulfi (2026-12-06): Mavr School + Mavr Students + o'quvchining HAR BIR faol guruhining
// Telegram guruhi. Bog'lanmagan guruh talab qilinmaydi. Telegram va baza soxta (mock) — haqiqiy so'rov yo'q.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const groups = []; // { id, data, member: true }
const updates = [];
const pool = {
    async query(sql, params = []) {
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { school: '-100500000001', students: '-100500000002' } } }] };
        if (/FROM bot_groups/.test(sql)) return { rows: [] };
        if (/FROM study_group_members/.test(sql)) return { rows: groups.filter(g => g.student === params[0]).map(g => ({ id: g.id, data: g.data })) };
        if (/UPDATE study_groups/.test(sql)) { updates.push(params); return { rows: [] }; }
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true, exports: { pool } };

const tg = require('../server/services/telegramApi');
const members = new Set(); // `${chatId}:${userId}`
const botAdminIn = new Set(['-100500000001', '-100500000002', '-100500000003', '-100500000004']);
const calls = [];
tg.isConfigured = () => true;
tg.getMe = async () => ({ id: 999, username: 'mavriy_bot' });
tg.call = async (method, p) => {
    calls.push([method, p]);
    if (method === 'getChatMember') {
        if (p.user_id === 999) return { status: botAdminIn.has(String(p.chat_id)) ? 'administrator' : 'member', can_invite_users: true };
        if (!botAdminIn.has(String(p.chat_id))) throw new Error('Bad Request: member list is inaccessible');
        return { status: members.has(`${p.chat_id}:${p.user_id}`) ? 'member' : 'left' };
    }
    if (method === 'createChatInviteLink') return { invite_link: `https://t.me/+bot${String(p.chat_id).slice(-1)}` };
    throw new Error('kutilmagan Telegram chaqiruvi: ' + method);
};
const rc = require('../server/services/botRequiredChats');
const student = { kind: 'student', role: 'student', studentId: 's1' };

test("faqat 2 kanal: guruhga chat bog'lanmagan", async () => {
    groups.push({ id: 'g1', student: 's1', data: { name: 'B1-14', telegramLink: 'https://t.me/+b114' } });
    const r = await rc.check(student, 777, { force: true });
    assert.deepEqual(r.required.map(c => c.key), ['school', 'students']);
    assert.deepEqual(r.missing.map(c => c.title), ['Mavr School', 'Mavr Students']);
});

test("ikki guruh: ikkalasi ham talab, a'zolik holati bilan", async () => {
    groups[0].data.telegramChatId = '-100500000003';
    groups.push({ id: 'g2', student: 's1', data: { name: 'PMT-2', telegramChatId: '-100500000004' } }); // havolasiz → bot o'zi yaratadi
    members.add('-100500000001:777');
    const r = await rc.check(student, 777, { force: true });
    assert.deepEqual(r.required.map(c => [c.key, c.member]), [['school', true], ['students', false], ['group:g1', false], ['group:g2', false]]);
    assert.deepEqual(r.missing.map(c => c.title), ['Mavr Students', 'B1-14 guruhi', 'PMT-2 guruhi']);
    assert.equal(r.missing[1].invite, 'https://t.me/+b114');
    assert.equal(r.missing[2].invite, 'https://t.me/+bot4');
    assert.ok(calls.some(([m]) => m === 'createChatInviteLink'));
    assert.ok(!calls.some(([m]) => m === 'exportChatInviteLink'), 'asosiy havola bekor qilinmasin');
    assert.equal(updates.length, 1); // keshlandi
    // Bot matni: guruhlar bor, nomlar HTML-escape
    const text = rc.promptText(r.missing, true);
    assert.match(text, /B1-14 guruhi/);
    assert.match(text, /PMT-2 guruhi/);
});

test("hammasi a'zo → ochiladi; guruhdan chiqsa → yana qulf", async () => {
    ['-100500000002', '-100500000003', '-100500000004'].forEach(c => members.add(`${c}:777`));
    let r = await rc.check(student, 777, { force: true });
    assert.equal(r.missing.length, 0);
    members.delete('-100500000003:777');
    rc.forget(777); // chat_member yangilanishi
    r = await rc.check(student, 777);
    assert.deepEqual(r.missing.map(c => c.key), ['group:g1']);
});

test("bot admin bo'lmagan guruh tekshirilmaydi (fail-open), havolasiz guruh matni", async () => {
    botAdminIn.delete('-100500000003'); rc.forgetChat('-100500000003');
    const r = await rc.check(student, 777, { force: true });
    assert.ok(!r.required.some(c => c.key === 'group:g1'));
    assert.equal(r.missing.length, 0);
    const t = rc.promptText([{ key: 'group:x', title: 'A<1> guruhi', invite: '' }], true);
    assert.match(t, /A&lt;1&gt; guruhi — havolani ustozingizdan so'rang/);
    const kb = rc.promptMarkup([{ key: 'group:x', title: 'X', invite: '' }]);
    assert.equal(JSON.stringify(kb).includes('"url":""'), false);
});

test("xodim uchun o'quvchi guruhlari qo'shilmaydi", async () => {
    const r = await rc.check({ kind: 'employee', role: 'teacher', studentId: 's1' }, 777, { force: true });
    assert.ok(!r.required.some(c => String(c.key).startsWith('group:')));
});
