'use strict';
// Boshqaruv savol-javobi. Baza DATABASE_URL bo'lsa haqiqiy Postgres (SQL ham tekshiriladi), Telegram va uyg'otish soxta.
const test = require('node:test');
const assert = require('node:assert');
const path = require('node:path');
const skip = !process.env.BOT_Q_TEST_DB;
process.env.BOT_ANSWER_FIRE_DELAY_MS = '20';
test('savol → javob → uyg\'otish → qo\'shimcha savol → yopish', { skip }, async () => {
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: process.env.BOT_Q_TEST_DB });
    require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true, exports: { pool } };
    await pool.query('DROP TABLE IF EXISTS bot_questions');
    const stub = (f, e) => { const p = path.resolve(__dirname, '../server/services/' + f); require.cache[p] = { id: p, filename: p, loaded: true, exports: e }; };
    const users = { 1001: { role: 'rop', name: 'Rop <A>' }, 1002: { role: 'admin', name: 'Admin', username: 'Abdulloh_Mavriy' }, 1003: { role: 'sales', name: 'Begona' } };
    stub('botIdentity.js', { getBotUser: async id => users[id] ? { telegram_id: String(id), active: true, blocked: false, kind: 'staff', ...users[id] } : null });
    stub('botRequiredChats.js', { resolvedChats: async () => [{ key: 'boshqaruv', chatId: '-100700000012' }] });
    const sent = [], edits = []; let mid = 50;
    stub('telegramApi.js', { escapeHtml: s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
        sendMessage: async (c, t, x) => { sent.push({ c, t, x }); return { message_id: ++mid }; },
        editMessageText: async (c, m, t) => { edits.push({ m, t }); } });
    const fires = []; const realFetch = global.fetch;
    global.fetch = async (u, o) => { fires.push({ u, o }); return { ok: true, status: 200 }; };
    process.env.BOT_ANSWER_FIRE_URL = 'https://api.anthropic.com/v1/claude_code/routines/trig_x/fire'; process.env.BOT_ANSWER_FIRE_TOKEN = 't';
    const Q = require('../server/services/botQuestions');
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const msg = (from, id, to, text) => ({ chat: { id: -100700000012, type: 'supergroup' }, from: { id: from }, message_id: id, text, reply_to_message: { message_id: to, from: { is_bot: true } } });
    try {
        const a = await Q.ask({ key: 'q-1', text: 'Ali <b> o\'qiydimi?', tagTelegramIds: ['1001'] });
        assert.match(sent[0].t, /tg:\/\/user\?id=1001">Rop &lt;A&gt;<\/a>[\s\S]*Ali &lt;b&gt;/);
        await assert.rejects(Q.ask({ key: 'q-1', text: 'x', tagTelegramIds: ['1001'] }), { status: 409 });
        await assert.rejects(Q.claim(a.id), { status: 409 });
        assert.equal(await Q.handleGroupMessage(msg(1001, 200, 999, 'boshqa')), false);
        await Q.handleGroupMessage(msg(1003, 201, 51, 'begona javob'));
        assert.equal((await Q.list('answered')).length, 0);
        await Q.handleGroupMessage(msg(1001, 202, 51, ''));
        assert.match(sent.at(-1).t, /matn bilan/);
        await Q.handleGroupMessage(msg(1001, 203, 51, "o'qiydi"));
        await Q.handleGroupMessage(msg(1001, 203, 51, "o'qiydi")); // Telegram takrori
        await Q.handleGroupMessage(msg(1002, 204, 51, 'ha'));
        await wait(80);
        assert.equal(fires.length, 1);
        assert.equal(JSON.parse(fires[0].o.body).text, `Savol #${a.id} ga javob keldi.`);
        const c = await Q.claim(a.id);
        assert.deepEqual(c.answers.map(x => x.text), ["o'qiydi", 'ha']);
        await assert.rejects(Q.claim(a.id), { status: 409 });
        const f = await Q.reply(a.id, { text: 'Qaysi guruhda?' });
        assert.equal(f.status, 'open');
        assert.equal(sent.at(-1).x.reply_parameters.message_id, 204);
        assert.match(JSON.stringify(sent.at(-1)), /tg:\/\/user\?id=1001/); // qo'shimcha savolda ham belgilanadi
        await Q.handleGroupMessage(msg(1001, 205, mid, 'A5')); // qo'shimcha savolga reply
        assert.equal((await Q.list('answered')).length, 1);
        await Q.claim(a.id);
        await Q.handleGroupMessage(msg(1001, 206, 51, 'yo\'q, A6')); // ishlash paytida yangi javob
        assert.equal((await Q.reply(a.id, { text: 'Tuzatildi', close: true })).status, 'answered');
        await Q.claim(a.id);
        assert.equal((await Q.reply(a.id, { text: 'Tuzatildi', close: true })).status, 'done');
        const n = await Q.ask({ key: 'q-2', text: 'Nemis', tagTelegramIds: ['1002'] });
        assert.deepEqual(n.tags, ['Abdulloh Mavriy']);
        await pool.query(`UPDATE bot_questions SET tags = '[{"id":"1002","name":"Admin"}]' WHERE id = $1`, [n.id]);
        assert.deepEqual((await Q.refresh(n.id)).tags, ['Abdulloh Mavriy']);
        assert.equal(edits[0].m, mid);
        assert.match(edits[0].t, /id=1002">Abdulloh Mavriy<\/a>[\s\S]*Nemis/);
        await wait(60);
    } finally { global.fetch = realFetch; await pool.query('DROP TABLE IF EXISTS bot_questions'); await pool.end(); }
});
