'use strict';
// Jonli kuzatuv (botLiveFeed.js): lidlar, xodimlar davomati, HR arizalari. Baza va Telegram soxta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const sentKeys = new Set();
const st = {};
const pool = {
    async query(sql, p = []) {
        if (/INSERT INTO bot_sent/.test(sql)) { const k = p[0] + '|' + p[1]; if (sentKeys.has(k)) return { rowCount: 0, rows: [] }; sentKeys.add(k); return { rowCount: 1, rows: [] }; }
        if (/DELETE FROM bot_sent/.test(sql)) { sentKeys.delete(p[0] + '|' + p[1]); return { rowCount: 1, rows: [] }; }
        if (/CREATE TABLE IF NOT EXISTS bot_lead_state/.test(sql)) return { rows: [] };
        if (/COUNT\(\*\)::int AS n FROM bot_lead_state/.test(sql)) return { rows: [{ n: st.state.size }] };
        if (/INSERT INTO bot_lead_state/.test(sql)) { st.state.set(p[0], { status: p[1], manager_id: p[2] }); return { rows: [] }; }
        if (/FROM leads l LEFT JOIN bot_lead_state/.test(sql)) return { rows: st.leads.map(l => { const o = st.state.get(l.id); return { ...l, seen: !!o, old_status: o?.status, old_manager: o?.manager_id }; })
            .filter(l => !l.seen || l.old_status !== l.status || l.old_manager !== l.manager_id) };
        if (/FROM bot_users WHERE role = ANY/.test(sql)) return { rows: p[0].flatMap(r => st.users[r] || []) };
        if (/SELECT id FROM hr_employees WHERE id = ANY/.test(sql)) return { rows: [] };
        if (/FROM hr_candidates/.test(sql)) return { rows: st.apps };
        if (/FROM staff_penalties p/.test(sql)) return { rows: st.pens || [] };
        if (/JOIN hr_employees h ON h.id = b.employee_id/.test(sql)) return { rows: [{ telegram_id: 50, chat_id: 50, employee_id: 'hr1' }] };
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true, exports: { pool, getLeads: async () => [], getHrEmployeesData: async () => [] } };
require.cache[path.resolve(__dirname, '../server/services/staffTeam.js')] = { id: 'st', filename: 'st', loaded: true, exports: { effectiveTeams: async () => ({ rop1: ['m1'], rop2: ['m2'] }) } };
const tg = require('../server/services/telegramApi');
const sent = [];
tg.isConfigured = () => true;
tg.sendMessage = async (chatId, text) => { sent.push({ chatId: String(chatId), text }); return { message_id: 1 }; };
const data = require('../server/services/botData');
const feed = require('../server/services/botLiveFeed');
const S = f => ({ notify: f });
function reset() {
    sent.length = 0; sentKeys.clear();
    Object.assign(st, { state: new Map(), leads: [], apps: [],
        users: { admin: [{ telegram_id: 1, chat_id: 1, employee_id: 'boss' }], rop: [{ telegram_id: 2, chat_id: 2, employee_id: 'rop1' }, { telegram_id: 3, chat_id: 3, employee_id: 'rop2' }], sales: [{ telegram_id: 4, chat_id: 4, employee_id: 'm1' }] } });
}
const ctx = (m = 600) => ({ settings: S({ leadLive: true, staffArrivals: true, hrApplications: true }), now: { date: '2026-12-08', minutes: m } });

test('lid: birinchi marta jim; keyin bosqich — rahbar va o\'z ROP\'iga, menejerga emas; telefon yo\'q', async () => {
    reset();
    data.attendanceToday = async () => ({ rows: [] });
    st.leads = [{ id: 'L1', name: 'Ali', status: 'yangi-lidlar', manager_id: 'm1', manager_name: 'Dilnoza', source: 'Instagram', fresh: true }];
    await feed.run(ctx());
    assert.equal(sent.length, 0);
    st.leads[0].status = 'tolov-yopildi';
    await feed.run(ctx());
    assert.deepEqual(sent.map(s => s.chatId).sort(), ['1', '2']);
    assert.match(sent[0].text, /Yangi lid → <b>To'lov · To'liq to'landi/);
    assert.match(sent[0].text, /^👤 <b>Dilnoza<\/b>\n/); // sotuv menejerining ismi birinchi qatorda
    await feed.run(ctx());
    assert.equal(sent.length, 2);
});

test('yangi lid: menejerga «sizga biriktirildi», rahbar va ROP\'ga; menejersiz — hamma ROP', async () => {
    reset();
    data.attendanceToday = async () => ({ rows: [] });
    st.state.set('X', { status: 'a', manager_id: '' });
    st.leads = [{ id: 'L2', name: 'Vali', status: 'yangi-lidlar', manager_id: 'm1', manager_name: 'Dilnoza', fresh: true },
        { id: 'L3', name: 'Sobir', status: 'yangi-lidlar', manager_id: '', fresh: true }];
    await feed.run(ctx());
    assert.ok(sent.some(s => s.chatId === '4' && /Sizga yangi lid/.test(s.text)));
    const sobir = sent.filter(s => /Sobir/.test(s.text)).map(s => s.chatId).sort();
    assert.deepEqual(sobir, ['1', '2', '3']);
});

test('davomat: keldi/kechikdi/ketdi va kelmaganlar ro\'yxati', async () => {
    reset();
    st.state.set('X', { status: 'a', manager_id: '' });
    const sch = { start: '09:00', end: '18:00' };
    data.attendanceToday = async () => ({ rows: [
        { employee: { id: 'm1', name: 'Dilnoza' }, summary: { firstIn: '09:12', lateMinutes: 12, schedule: sch } },
        { employee: { id: 'm2', name: 'Bonu' }, summary: { firstIn: '', schedule: sch } },
        { employee: { id: 't1', name: 'Nodira' }, summary: { firstIn: '08:50', lastOut: '17:00', earlyLeaveMinutes: 60, schedule: sch } },
        { employee: { id: 'x', name: "Ta'tilda" }, summary: { onLeave: true, schedule: sch } },
    ] });
    await feed.run(ctx(9 * 60 + 31));
    const txt = sent.map(s => s.chatId + ':' + s.text).join('\n');
    assert.match(txt, /1:⚠️ <b>Dilnoza<\/b> 12 daqiqa kechikib/);
    assert.match(txt, /2:⚠️ <b>Dilnoza/);
    assert.match(txt, /1:🏃 <b>Nodira<\/b> 60 daqiqa erta ketdi/);
    assert.match(txt, /1:🚫 <b>Ishga kelmaganlar[\s\S]*Bonu/);
    assert.match(txt, /3:🚫 <b>Jamoangizdan[\s\S]*Bonu/);
    assert.doesNotMatch(txt, /Ta'tilda/);
});

test('HR ariza: rahbariyat va HR xodimiga', async () => {
    reset();
    st.state.set('X', { status: 'a', manager_id: '' });
    data.attendanceToday = async () => ({ rows: [] });
    st.apps = [{ id: 9, full_name: 'Aziza <K>', vacancy_name: 'Sotuv menejeri', contact_phone: '+998901234567' }];
    await feed.run(ctx());
    assert.deepEqual(sent.map(s => s.chatId).sort(), ['1', '50']);
    assert.match(sent[0].text, /Aziza &lt;K&gt;[\s\S]*Sotuv menejeri/);
});

test('ommaviy o\'zgarish (16+ lid): bitta jamlangan xabar, menejerga son bilan', async () => {
    reset();
    data.attendanceToday = async () => ({ rows: [] });
    st.state.set('X', { status: 'a', manager_id: '' });
    st.leads = Array.from({ length: 20 }, (_, i) => ({ id: 'B' + i, name: 'L' + i, status: 'tolov-jarayonida', manager_id: 'm1', fresh: true }));
    await feed.run(ctx());
    assert.deepEqual(sent.map(s => s.chatId).sort(), ['1', '2', '4']); // menejer, rahbar, o'z ROP'i — bittadan
    assert.match(sent.find(s => s.chatId === '1').text, /Lid berildi: <b>20 ta/);
    assert.match(sent.find(s => s.chatId === '4').text, /Sizga 20 ta lid[\s\S]*20\. L19/);
});

test('birdaniga bir nechta lid berilsa — bitta xabar, ism va telefon bilan; davom etayotgan bo\'lsa kutiladi', async () => {
    reset();
    data.attendanceToday = async () => ({ rows: [] });
    const L = (id, x) => ({ id, name: 'Lid ' + id, status: 'yangi-lidlar', manager_id: 'm1', manager_name: 'Dilnoza', phone: '90123456' + id, updated_at: new Date(Date.now() - 60000), ...x });
    for (const id of ['1', '2', '3']) st.state.set(id, { status: 'yangi-lidlar', manager_id: '' });
    st.leads = [L('1'), L('2'), L('3', { updated_at: new Date() })];
    await feed.run(ctx()); assert.equal(sent.length, 0, 'hali berilyapti');
    st.leads[2].updated_at = new Date(Date.now() - 60000);
    await feed.run(ctx());
    assert.deepEqual(sent.map(s => s.chatId).sort(), ['1', '2', '4']);
    assert.match(sent.find(s => s.chatId === '1').text, /^👤 <b>Dilnoza<\/b>\n📥 Lid berildi: <b>3 ta<\/b>\n\n1\. Lid 1 — \+998901234561\n2\./);
    await feed.run(ctx()); assert.equal(sent.length, 3);
    st.state.set('5', { status: 'yangi-lidlar', manager_id: '' }); st.leads.push(L('5')); sent.length = 0;
    await feed.run(ctx()); assert.match(sent.find(s => s.chatId === '1').text, /Lid berildi: <b>Lid 5<\/b> — \+998901234565/);
});

test('tafsilot: turi, olmadi sababi, sifatsiz sababi, tashrif vaqti, izoh', () => {
    const d = (o) => feed.detailLines({ ...o });
    assert.equal(feed.leadType({ lead_type: 'target', source: 'Instagram' }), 'Target · Instagram');
    assert.match(d({ status: 'boglanishga-urinilmoqda', comments: JSON.stringify([{ type: 'contact-fail', reason: "Telefon o'chiq", createdAt: '1' }]) }).join(), /Natija: <b>Telefon o'chiq/);
    assert.match(d({ status: 'sifatsiz-lidlar', extra_data: { sifatsizReason: { label: 'Raqam xato' } } }).join(), /Sabab: <b>Raqam xato/);
    assert.match(d({ status: 'level-testga-yozildi', extra_data: { pmtTest: { testDate: '2026-12-09', testTime: '15:00' } } }).join(), /Tashrif: <b>2026-12-09 15:00/);
    assert.match(d({ status: 'qaror-jarayonida', comments: [{ type: 'comment', text: 'Ertaga <qo\'ng\'iroq>', author: 'Nilufar', createdAt: '2' }] }).join(), /«Ertaga &lt;qo'ng'iroq&gt;» — Nilufar/);
});

test('jarima: rahbariyatga bir marta, summa va turi bilan', async () => {
    sent.length = 0;
    st.pens = [{ id: 77, kind: 'late', amount: 30000, minutes: 12, reason: '', d: '17.12.2026', name: 'Dilnoza <A>' }];
    const n = await feed._parts.staffPenalties();
    assert.ok(n >= 1);
    const t = sent[0].text;
    assert.match(t, /Jarima<\/b> — Dilnoza &lt;A&gt;/);
    assert.match(t, /Kechikish · 17\.12\.2026 · 12 daqiqa/);
    assert.match(t, /30 000 so'm/);
    const again = await feed._parts.staffPenalties();
    assert.equal(again, 0);
    st.pens = [];
});
