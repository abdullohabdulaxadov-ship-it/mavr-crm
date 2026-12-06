'use strict';
// Jamoa guruhlariga kayfiyat va yetakchilar (botTeamVibes.js). Baza va Telegram soxta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');

const sentKeys = new Set();
let emps = [], leadsList = [];
const pool = {
    async query(sql, p = []) {
        if (/INSERT INTO bot_sent/.test(sql)) { const k = p[0] + '|' + p[1]; if (sentKeys.has(k)) return { rowCount: 0, rows: [] }; sentKeys.add(k); return { rowCount: 1, rows: [] }; }
        if (/SELECT 1 FROM bot_sent/.test(sql)) return { rowCount: sentKeys.has(p[0] + '|' + p[1]) ? 1 : 0, rows: [] };
        if (/DELETE FROM bot_sent/.test(sql)) { sentKeys.delete(p[0] + '|' + p[1]); return { rowCount: 1, rows: [] }; }
        if (/start_date = \$1/.test(sql)) return { rows: emps.filter(e => e.start_date === p[0]) };
        if (/FROM hr_employees/.test(sql)) return { rows: emps.filter(e => ['sotuv-menejeri', 'rop'].includes(e.role)) };
        if (/FROM json_data/.test(sql)) return { rows: [{ data: { map: { sotuv: '-100700000001', family: '-100700000002' } } }] };
        if (/FROM bot_groups/.test(sql)) return { rows: [] };
        throw new Error('kutilmagan SQL: ' + sql);
    },
};
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true,
    exports: { pool, getLeads: async () => leadsList, getHrEmployeesData: async () => emps, LEAD_LANGUAGES: [] } };
const tg = require('../server/services/telegramApi');
const sent = [];
tg.isConfigured = () => true;
tg.call = async () => { throw new Error('yo\'q'); };
tg.sendMessage = async (chatId, text) => { sent.push({ chatId, text }); return {}; };
const vibes = require('../server/services/botTeamVibes');

const S = f => ({ salesGroupChatId: '', notify: { teamVibes: false, teamAwards: false, ...f } });
const lead = (managerId, date, amount = 1000000) => ({ managerId, status: 'tolov-yopildi', paymentClosedAt: date + 'T10:00:00+05:00', statusChangedAt: date + 'T10:00:00+05:00', updatedAt: date + 'T10:00:00+05:00', date, createdAt: date, amount, paymentAmount: amount, price: amount });
function reset() { sent.length = 0; sentKeys.clear(); emps = [{ id: 'm1', name: 'Dilnoza Karimova', role: 'sotuv-menejeri' }, { id: 'm2', name: 'Bekzod T', role: 'rop' }, { id: 'n', name: 'Yangi Xodim', role: 'teacher', start_date: '2026-12-11' }]; leadsList = []; }

test('juma: Family tabrigi + yangi xodim, sotuvga tong; takror yo\'q', async () => {
    reset();
    const ctx = { settings: S({ teamVibes: true }), now: { date: '2026-12-11', minutes: 9 * 60 + 40 } };
    await vibes.run(ctx);
    assert.deepEqual(sent.map(s => s.chatId).sort(), ['-100700000002', '-100700000002']);
    assert.ok(sent.some(s => /Yangi Xodim/.test(s.text)));
    await vibes.run({ ...ctx, now: { date: '2026-12-11', minutes: 10 * 60 + 5 } });
    assert.equal(sent.length, 3);
    assert.equal(sent[2].chatId, '-100700000001');
    await vibes.run({ ...ctx, now: { date: '2026-12-11', minutes: 10 * 60 + 6 } });
    assert.equal(sent.length, 3);
});

test('yakshanba — jim; o\'chiq — jim', async () => {
    reset();
    await vibes.run({ settings: S({ teamVibes: true, teamAwards: true }), now: { date: '2026-12-13', minutes: 18 * 60 + 1 } });
    await vibes.run({ settings: S({}), now: { date: '2026-12-12', minutes: 18 * 60 + 1 } });
    assert.equal(sent.length, 0);
});

test('yetakchilar: 20:30, faqat ism va bitimlar, summa yo\'q; shanba hafta ham', async () => {
    reset();
    leadsList = [lead('m1', '2026-12-12'), lead('m1', '2026-12-12'), lead('m2', '2026-12-12'), lead('m2', '2026-12-08')];
    await vibes.run({ settings: S({ teamAwards: true }), now: { date: '2026-12-12', minutes: 20 * 60 + 31 } });
    assert.equal(sent.length, 2, 'kun + hafta');
    assert.match(sent[0].text, /Eng ko'p bitim:<\/b>\n🥇 Dilnoza — 2 ta bitim/);
    assert.match(sent[0].text, /Eng ko'p sotuv \(summa\):<\/b>\n🥇 /);
    assert.doesNotMatch(sent.map(s => s.text).join(), /Karimova|so'm|000/);
    await vibes.run({ settings: S({ teamAwards: true }), now: { date: '2026-12-12', minutes: 20 * 60 + 40 } });
    assert.equal(sent.length, 2);
});

test('latifa: oy kuni bo\'yicha, oy ichida takrorlanmaydi; qaynoq soat 14:00', async () => {
    const seen = new Set();
    for (let d = 1; d <= 31; d++) seen.add(vibes.jokeOf('2026-12-' + String(d).padStart(2, '0')));
    assert.equal(seen.size, 31);
    assert.ok(vibes.jokeOf('2027-03-05'), 'fayl yo\'q oyda ham eng so\'nggisi');
    reset();
    await vibes.run({ settings: S({ teamVibes: true }), now: { date: '2026-12-10', minutes: 14 * 60 + 2 } });
    assert.ok(sent.some(s => /Qaynoq soat|qaynoq soat/.test(s.text) && /maktab/i.test(s.text)));
});
