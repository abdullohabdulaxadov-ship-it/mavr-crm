'use strict';
// O'quvchi bot qulfi (2026-12-06): Mavr School + Mavr Students + o'quvchining HAR BIR faol guruhining
// Telegram guruhi. Bog'lanmagan guruh talab qilinmaydi. Telegram va baza soxta (mock) — haqiqiy so'rov yo'q.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const groups = []; // { id, data, member: true }
const botGroups = [{ chat_id: '-100500000009', title: 'Boshqaruv A3', kind: 'supergroup' }, { chat_id: '-100500000010', title: 'Mavr Updates kanali (yangi)', kind: 'supergroup' },
    { chat_id: '-100500000011', title: '2+6 Leadlar arxiv', kind: 'channel' }, { chat_id: '-100500000012', title: 'Mavr School B1-14', kind: 'supergroup' },
    { chat_id: '-100500000003', title: 'B1-14 · A5 · B2 · Mavr', kind: 'supergroup' }, { chat_id: '-100500000004', title: 'PMT-2 · B3 guruh', kind: 'supergroup' },
    { chat_id: '-100500000013', title: 'Mavr HR jamoasi', kind: 'supergroup' }, { chat_id: '-100500000014', title: 'A2 · Mavr English', kind: 'supergroup' },
    { chat_id: '-100500000015', title: 'Ustozlar bilan B1', kind: 'supergroup' }, { chat_id: '-100500000016', title: 'Marketing & Target', kind: 'supergroup' }];
const noInvite = new Set();
let revokeFails = false;
let botUserQueries = 0;
const updates = [];
const pool = {
    async query(sql, params = []) {
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { school: '-100500000001', students: '-100500000002' } } }] };
        if (/FROM bot_groups/.test(sql)) {
            let rows = botGroups;
            if (/chat_id = \$1/.test(sql)) rows = rows.filter(r => String(r.chat_id) === String(params[0]));
            if (/kind = 'channel'/.test(sql)) rows = rows.filter(r => r.kind === 'channel');
            return { rows };
        }
        if (/UPDATE bot_groups/.test(sql)) return { rows: [] };
        if (/FROM bot_users/.test(sql)) { botUserQueries++; return { rows: [{ telegram_id: 777, username: '', active: true, blocked: false, linked_at: null }] }; }
        if (/FROM study_group_members/.test(sql)) return { rows: groups.filter(g => g.student === params[0]).map(g => ({ id: g.id, data: g.data })) };
        if (/SELECT data->'telegramBotInvite' AS inv/.test(sql)) {
            const g = groups.find(x => x.id === params[0]);
            return { rows: g ? [{ inv: g.data.telegramBotInvite || null, pending: g.data.telegramBotInvitePending || null }] : [] };
        }
        if (/UPDATE study_groups/.test(sql)) {
            updates.push(params);
            const g = groups.find(x => x.id === params[0]);
            if (g && /'telegramBotInvite', \$2/.test(sql)) g.data.telegramBotInvite = JSON.parse(params[1]);
            else if (g && /\|\| \$2::jsonb\) WHERE/.test(sql)) g.data.telegramBotInvitePending = [...(g.data.telegramBotInvitePending || []), ...JSON.parse(params[1])];
            else if (g && /telegramBotInvitePending/.test(sql)) g.data.telegramBotInvitePending = JSON.parse(params[1]);
            return { rows: [] };
        }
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
        if (p.user_id === 999) return { status: botAdminIn.has(String(p.chat_id)) ? 'administrator' : 'member', can_invite_users: !noInvite.has(String(p.chat_id)) };
        if (!botAdminIn.has(String(p.chat_id))) throw new Error('Bad Request: member list is inaccessible');
        return { status: members.has(`${p.chat_id}:${p.user_id}`) ? 'member' : 'left' };
    }
    if (method === 'createChatInviteLink') return { invite_link: `https://t.me/+bot${String(p.chat_id).slice(-1)}` };
    if (method === 'getChat') { const g = botGroups.find(r => String(r.chat_id) === String(p.chat_id)); if (!g) throw new Error('chat not found'); return { id: p.chat_id, title: g.title, type: g.kind }; }
    if (method === 'revokeChatInviteLink') { if (revokeFails) throw new Error('Too Many Requests: retry later'); return { invite_link: p.invite_link, is_revoked: true }; }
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

test("BLOKER: xizmat chati (ID: sozlama map) guruhga bog'langan bo'lsa — talab ham, havola ham yo'q", async () => {
    botAdminIn.add('-100500000003'); rc.forgetChat('-100500000003');
    groups.length = 0;
    groups.push({ id: 'gB', student: 's2', data: { name: 'A4', telegramChatId: '-100500000001' } }); // Mavr School kanali (map)
    groups.push({ id: 'gC', student: 's2', data: { name: 'A5', telegramChatId: '-100500000003' } }); // oddiy o'quv guruhi
    const ids = await rc.serviceChatIds();
    assert.ok(ids.has('-100500000001') && ids.has('-100500000002') && ids.has('-100500000011'));
    assert.ok(!ids.has('-100500000003'));
    calls.length = 0;
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's2' }, 778, { force: true });
    assert.deepEqual(r.required.filter(c => c.group).map(c => c.key), ['group:gC']);
    assert.ok(!calls.some(([m, p]) => m === 'createChatInviteLink' && String(p.chat_id) === '-100500000001'));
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

test("QA-3: nom sinonimlari bo'yicha chetlatish yo'q; kanallar xizmat", async () => {
    const ids = await rc.serviceChatIds();
    assert.ok(!ids.has('-100500000010'), "«Mavr Updates kanali» guruhi nom bo'yicha chetlatilmaydi (allowlist himoya qiladi)");
    assert.ok(!ids.has('-100500000015'), '«Ustozlar bilan B1» chetlatilmaydi');
    assert.ok(ids.has('-100500000011'), 'kanal');
});

test('ALLOWLIST: chat nomida guruh kodi', async () => {
    const m = rc.chatTitleMatchesGroup;
    assert.equal(m('A2 · Mavr English', 'A2'), true);
    assert.equal(m('Ustozlar bilan B1', 'B1'), true);
    assert.equal(m('Family English A9', 'A9'), true);
    assert.equal(m('Holiday English', 'A9'), false);
    assert.equal(m('Mavr HR jamoasi', 'A2'), false);
    assert.equal(m('Marketing & Target', 'A2'), false);
    assert.equal(m('A21 guruh', 'A2'), false);
    assert.equal(m('XA2', 'A2'), false);
    assert.equal(m('pmt-1 matematika', 'PMT 1'), true);
    assert.equal((await rc.chatLinkProblem('-100500000013', 'A2'))?.code, 'name'); // HR nomli chat
    assert.match((await rc.chatLinkProblem('-100500000013', 'A2')).message, /nomida “A2” bo'lishi kerak/);
    assert.equal((await rc.chatLinkProblem('-100500000016', 'A2'))?.code, 'name'); // Marketing & Target
    assert.equal(await rc.chatLinkProblem('-100500000014', 'A2'), null);
    assert.equal(await rc.chatLinkProblem('-100500000015', 'B1'), null);
    assert.equal((await rc.chatLinkProblem('-100500000001', 'A2'))?.code, 'service');
    assert.equal((await rc.chatLinkProblem('-100500000011', '2'))?.code, 'service');
    assert.equal((await rc.chatLinkProblem('-100599999999', 'A2'))?.code, 'nobot');
});

test("ALLOWLIST himoyasi: chat nomi guruhga mos emas (bog'lanib qolgan / nomi o'zgargan) → talab ham havola ham yo'q", async () => {
    groups.length = 0;
    groups.push({ id: 'gH', student: 's6', data: { name: 'A2', telegramChatId: '-100500000013' } }); // «Mavr HR jamoasi»
    botAdminIn.add('-100500000013');
    calls.length = 0;
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's6' }, 782, { force: true });
    assert.ok(!r.required.some(c => c.group));
    assert.ok(!calls.some(([mm]) => mm === 'createChatInviteLink'));
});

test("can_invite_users yo'q → talab yo'q (o'quvchi qulfda qolmasin)", async () => {
    groups.length = 0;
    groups.push({ id: 'gI', student: 's7', data: { name: 'A2', telegramChatId: '-100500000014' } });
    botAdminIn.add('-100500000014'); noInvite.add('-100500000014'); rc.forgetChat('-100500000014');
    let r = await rc.check({ kind: 'student', role: 'student', studentId: 's7' }, 783, { force: true });
    assert.ok(!r.required.some(c => c.group));
    noInvite.delete('-100500000014'); rc.forgetChat('-100500000014');
    r = await rc.check({ kind: 'student', role: 'student', studentId: 's7' }, 783, { force: true });
    assert.deepEqual(r.required.filter(c => c.group).map(c => c.key), ['group:gI']);
});

test('havola 24 soatdan eski → yangisi yaratiladi, eskisi revokeChatInviteLink bilan bekor', async () => {
    groups.length = 0;
    const old = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    groups.push({ id: 'gJ', student: 's8', data: { name: 'A2', telegramChatId: '-100500000014', telegramBotInvite: { chatId: '-100500000014', link: 'https://t.me/+eski', at: old } } });
    calls.length = 0;
    const r = await rc.check({ kind: 'student', role: 'student', studentId: 's8' }, 784, { force: true });
    assert.equal(r.required.find(c => c.key === 'group:gJ').invite, 'https://t.me/+bot4');
    assert.ok(calls.some(([mm, p]) => mm === 'revokeChatInviteLink' && p.invite_link === 'https://t.me/+eski'));
    assert.equal(await rc.revokeInvite('-100500000014', 'https://t.me/+x'), true);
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

test('single-flight: 12 parallel so\'rov → 1 create, 1 revoke', async () => {
    groups.length = 0;
    const old = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    const data = { name: 'A2', telegramChatId: '-100500000014', telegramBotInvite: { chatId: '-100500000014', link: 'https://t.me/+eski2', at: old } };
    groups.push({ id: 'gP', student: 's11', data });
    calls.length = 0;
    const links = await Promise.all(Array.from({ length: 12 }, () => rc._botInviteFor('gP', '-100500000014', JSON.parse(JSON.stringify(data)))));
    assert.equal(new Set(links).size, 1);
    assert.equal(calls.filter(([m]) => m === 'createChatInviteLink').length, 1);
    assert.equal(calls.filter(([m]) => m === 'revokeChatInviteLink').length, 1);
    // Keyingi chaqiruv (eskirgan data bilan ham) bazadagi yangi havolani oladi — yangi create yo'q
    calls.length = 0;
    assert.equal(await rc._botInviteFor('gP', '-100500000014', data), links[0]);
    assert.equal(calls.filter(([m]) => m === 'createChatInviteLink').length, 0);
});

test('revoke xato bersa eski havola pending\'da qoladi va keyin qayta bekor qilinadi', async () => {
    groups.length = 0;
    const old = new Date(Date.now() - 25 * 3600 * 1000).toISOString();
    groups.push({ id: 'gQ', student: 's12', data: { name: 'A2', telegramChatId: '-100500000014', telegramBotInvite: { chatId: '-100500000014', link: 'https://t.me/+eski3', at: old } } });
    revokeFails = true;
    await rc._botInviteFor('gQ', '-100500000014', groups[0].data);
    assert.deepEqual(groups[0].data.telegramBotInvitePending.map(x => x.link), ['https://t.me/+eski3']);
    assert.equal(await rc.revokeForGroup('gQ', [{ chatId: '-100500000014', link: 'https://t.me/+eski4' }]), false);
    assert.equal(groups[0].data.telegramBotInvitePending.length, 2);
    revokeFails = false;
    calls.length = 0;
    await rc._botInviteFor('gQ', '-100500000014', groups[0].data);
    assert.deepEqual(calls.filter(([m]) => m === 'revokeChatInviteLink').map(([, p]) => p.invite_link).sort(), ['https://t.me/+eski3', 'https://t.me/+eski4']);
    assert.equal(groups[0].data.telegramBotInvitePending.length, 0);
});

test("nom mosligi: o'zbekcha apostroflar («O‘quvchilar», «Oʻ», «O'»)", () => {
    const m = rc.chatTitleMatchesGroup;
    assert.equal(m("O'quvchilar A2", 'O‘quvchilar A2'), true);
    assert.equal(m('Oʻquvchilar · A2', "O'quvchilar A2"), true);
    assert.equal(m('O’quvchilar A2', 'Oʻquvchilar A2'), true);
    assert.equal(m('Ustozlar', "O'quvchilar A2"), false);
});
