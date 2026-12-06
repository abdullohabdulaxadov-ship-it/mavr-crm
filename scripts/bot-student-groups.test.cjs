'use strict';
// O'quvchi bot qulfi (2026-12-06): Mavr School + Mavr Students + o'quvchining HAR BIR faol guruhining
// Telegram guruhi. Bog'lanmagan guruh talab qilinmaydi. Telegram va baza soxta (mock) — haqiqiy so'rov yo'q.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const groups = []; // { id, data, member: true }
const botGroups = [{ chat_id: '-100500000009', title: 'Boshqaruv' }, { chat_id: '-100500000010', title: 'Mavr Updates kanali (yangi)' },
    { chat_id: '-100500000011', title: '2+6 Leadlar arxiv', kind: 'channel' }, { chat_id: '-100500000012', title: 'Mavr School B1-14', kind: 'supergroup' }];
let botUserQueries = 0;
const updates = [];
const pool = {
    async query(sql, params = []) {
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { school: '-100500000001', students: '-100500000002' } } }] };
        if (/FROM bot_groups/.test(sql)) return { rows: botGroups };
        if (/FROM bot_users/.test(sql)) { botUserQueries++; return { rows: [{ telegram_id: 777, username: '', active: true, blocked: false, linked_at: null }] }; }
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
    // Qo'lda yozilgan telegramLink ishlatilmaydi — havola DOIM bog'langan chatdan (bot yaratadi)
    assert.equal(r.missing[1].invite, 'https://t.me/+bot3');
    assert.equal(r.missing[2].invite, 'https://t.me/+bot4');
    assert.ok(calls.some(([m]) => m === 'createChatInviteLink'));
    assert.ok(!calls.some(([m]) => m === 'exportChatInviteLink'), 'asosiy havola bekor qilinmasin');
    assert.equal(updates.length, 2); // chatId bilan keshlandi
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

test("BLOKER: xodim/xizmat chati guruhga bog'langan bo'lsa — talab ham, havola ham yo'q", async () => {
    botAdminIn.add('-100500000003'); rc.forgetChat('-100500000003');
    botAdminIn.add('-100500000009');
    groups.length = 0;
    groups.push({ id: 'gA', student: 's2', data: { name: 'A3', telegramChatId: '-100500000009' } }); // «Boshqaruv» (nom bo'yicha)
    groups.push({ id: 'gB', student: 's2', data: { name: 'A4', telegramChatId: '-100500000001' } }); // Mavr School kanali (map)
    groups.push({ id: 'gC', student: 's2', data: { name: 'A5', telegramChatId: '-100500000003' } }); // oddiy o'quv guruhi
    const ids = await rc.serviceChatIds();
    assert.ok(ids.has('-100500000009') && ids.has('-100500000001') && ids.has('-100500000002'));
    assert.ok(!ids.has('-100500000003'));
    calls.length = 0;
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's2' }, 778, { force: true });
    assert.deepEqual(r.required.filter(c => c.group).map(c => c.key), ['group:gC']);
    assert.ok(!calls.some(([m, p]) => m === 'createChatInviteLink' && ['-100500000009', '-100500000001'].includes(String(p.chat_id))));
});

test("bot admin emas → talab yo'q (botChatStatus().admin false)", async () => {
    botAdminIn.delete('-100500000003'); rc.forgetChat('-100500000003');
    // getChatMember (o'quvchi) ishlasa ham — bot admin emasligi sababli talab qilinmaydi
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's2' }, 778, { force: true });
    assert.ok(!r.required.some(c => c.group));
    botAdminIn.add('-100500000003'); rc.forgetChat('-100500000003');
});

test('bot matni: kanal/guruh so\'zi', () => {
    assert.equal(rc.chatsWord([{ key: 'students' }]), 'kanalga');
    assert.equal(rc.chatsWord([{ key: 'school' }, { key: 'students' }]), 'kanallarga');
    assert.equal(rc.chatsWord([{ key: 'group:a', group: true }]), 'guruhga');
    assert.equal(rc.chatsWord([{ key: 'group:a' }, { key: 'group:b' }]), 'guruhlarga');
    assert.equal(rc.chatsWord([{ key: 'students' }, { key: 'group:a' }]), 'kanal va guruhlarga');
    assert.match(rc.promptText([{ key: 'group:a', title: 'A1 guruhi', invite: 'https://t.me/+x' }], true), /quyidagi guruhga a'zo/);
});

test('force=1 throttle: o\'quvchi bo\'yicha 5 s ichida 1 ta haqiqiy tekshiruv', async () => {
    const gate = require('../server/services/botGate');
    const before = botUserQueries;
    await gate.statusForStudent('s9', { force: true });
    await gate.statusForStudent('s9', { force: true });
    await gate.statusForStudent('s9', { force: true });
    assert.equal(botUserQueries - before, 1);
    gate.invalidate(); // chat_member yangilanishi — keyingi force darhol tekshiradi
    await gate.statusForStudent('s9', { force: true });
    assert.equal(botUserQueries - before, 2);
});

test("BLOKER-2: telegramLink'ga xodim chati havolasi qo'yilsa ham o'quvchiga ketmaydi", async () => {
    groups.length = 0;
    groups.push({ id: 'gL', student: 's3', data: { name: 'B2', telegramChatId: '-100500000003', telegramLink: 'https://t.me/+jKh_al9vINRlZmI1' } });
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's3' }, 779, { force: true });
    const g = r.required.find(c => c.key === 'group:gL');
    assert.ok(g && g.invite !== 'https://t.me/+jKh_al9vINRlZmI1' && /^https:\/\/t\.me\/\+bot/.test(g.invite));
    assert.ok(!JSON.stringify(r).includes('jKh_al9vINRlZmI1'));
    // Chat o'zgarsa — keshlangan havola emas, yangi chatniki
    const g2 = { id: 'gM', student: 's4', data: { name: 'B3', telegramChatId: '-100500000004', telegramBotInvite: { chatId: '-100500000003', link: 'https://t.me/+old' } } };
    groups.push(g2);
    const r2 = await rc.check({ kind: 'student', role: 'student', studentId: 's4' }, 780, { force: true });
    assert.equal(r2.required.find(c => c.key === 'group:gM').invite, 'https://t.me/+bot4');
});

test('xizmat havolalari: CHATS invite/username variantlari aniqlanadi', () => {
    for (const l of ['https://t.me/+jKh_al9vINRlZmI1', 'https://t.me/joinchat/jKh_al9vINRlZmI1', 'https://telegram.me/+jKh_al9vINRlZmI1/', 'https://t.me/MavrSchool', 'https://t.me/mavrschool?x=1', 'https://t.me/+m7xP6TcNbOZjZTZl'])
        assert.equal(rc.isServiceLink(l), true, l);
    assert.equal(rc.isServiceLink('https://t.me/+studentGroupX1'), false);
});

test('chat ID kanonik: -0100… = -100…; xizmat taqqoslash kanonik', async () => {
    assert.equal(rc.canonChatId('-0100500000009'), '-100500000009');
    assert.equal(rc.canonChatId(' -100500000009 '), '-100500000009');
    assert.equal(rc.canonChatId('abc'), '');
    groups.length = 0;
    groups.push({ id: 'gZ', student: 's5', data: { name: 'Z', telegramChatId: '-0100500000009' } }); // «Boshqaruv» nol bilan
    calls.length = 0;
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's5' }, 781, { force: true });
    assert.ok(!r.required.some(c => c.group));
    assert.ok(!calls.some(([m]) => m === 'createChatInviteLink'));
});

test('xizmat chatlari: match sinonimlari va 2+6 lid kanallari; «Mavr School B1-14» o\'quv guruhi emas', async () => {
    const ids = await rc.serviceChatIds();
    assert.ok(ids.has('-100500000010'), 'updates sinonimi');
    assert.ok(ids.has('-100500000011'), 'lid kanali');
    assert.ok(!ids.has('-100500000012'), "o'quv guruhi nomida «Mavr School» bo'lishi mumkin");
});

test('force throttle: throttled bayrog\'i va retryAfterMs', async () => {
    const gate = require('../server/services/botGate');
    gate.invalidate();
    const a = await gate.statusForStudent('s10', { force: true });
    const b = await gate.statusForStudent('s10', { force: true });
    assert.ok(!a.throttled);
    assert.equal(b.throttled, true);
    assert.ok(b.retryAfterMs > 0 && b.retryAfterMs <= 5000);
});
