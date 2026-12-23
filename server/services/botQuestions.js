'use strict';
// Boshqaruv guruhidagi savol-javob (Abdulloh, 2026-12-23): bot mas'ul xodimni belgilab savol yozadi, u reply bilan
// javob beradi, javob shu yerda saqlanadi va Claude vazifasi darhol uyg'otiladi (CRM'ni u to'g'rilaydi).
//   • Javob faqat belgilangan xodimdan yoki rahbariyatdan (admin) qabul qilinadi.
//   • Uyg'otish: BOT_ANSWER_FIRE_URL + BOT_ANSWER_FIRE_TOKEN (.env). Sozlanmagan bo'lsa javob baribir saqlanadi.
//   • Tashqariga faqat savol raqami ketadi — ism, telefon va javob matni ketmaydi.
// Holat: open (javob kutilmoqda) → answered (javob keldi) → working (o'qilmoqda) → open (qo'shimcha savol) | done.
const { pool } = require('../db');
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = require('./botRequiredChats');

const esc = s => tg.escapeHtml(String(s ?? ''));
const FIRE_DELAY_MS = Number(process.env.BOT_ANSWER_FIRE_DELAY_MS || 12000); // ketma-ket yozilgan javoblar bitta signal bo'lsin
const STALE = "interval '20 minutes'";
const fail = (status, message) => Object.assign(new Error(message), { status });

let ready = null;
function ensure() {
    if (!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS bot_questions (
        id SERIAL PRIMARY KEY,
        qkey TEXT UNIQUE NOT NULL,
        body TEXT NOT NULL,
        tags JSONB NOT NULL DEFAULT '[]'::jsonb,
        chat_id TEXT NOT NULL DEFAULT '',
        message_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
        answers JSONB NOT NULL DEFAULT '[]'::jsonb,
        status TEXT NOT NULL DEFAULT 'open',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at TIMESTAMPTZ NOT NULL DEFAULT now())`).catch(err => { ready = null; throw err; });
    return ready;
}
// CRM'dagi umumiy «Admin» nomi o'rniga odamning Telegram nomi (Abdulloh_Mavriy → Abdulloh Mavriy)
const displayName = u => (/^admin$/i.test(String(u.name || '').trim()) && u.username ? String(u.username).replace(/^@/, '').replace(/_+/g, ' ').trim() : u.name || '');
const mentions = tags => (tags || []).map(t => `<a href="tg://user?id=${Number(t.id)}">${esc(t.name)}</a>`).join(', ');
const questionText = (tags, body) => `❓ ${mentions(tags)}\n\n${esc(body)}\n\n<i>↩️ Shu xabarga «Javob berish» (reply) qilib yozing — CRM'ni o'zim to'g'rilayman.</i>`;
const view = r => ({ id: r.id, key: r.qkey, text: r.body, tags: (r.tags || []).map(t => t.name), answers: r.answers || [],
    status: r.status, createdAt: r.created_at, updatedAt: r.updated_at });

async function ask({ key, text, tagTelegramIds } = {}) {
    await ensure();
    const qkey = String(key || '').trim(), body = String(text || '').trim();
    if (!/^[\w-]{3,80}$/.test(qkey)) throw fail(400, "Savol kaliti noto'g'ri");
    if (!body || body.length > 2000) throw fail(400, "Savol matni 1–2000 belgi bo'lsin");
    const ids = [...new Set((Array.isArray(tagTelegramIds) ? tagTelegramIds : []).map(String))];
    if (!ids.length) throw fail(400, "Kimga savol ekani ko'rsatilmagan");
    const tags = [];
    for (const id of ids) {
        const u = /^\d{4,20}$/.test(id) ? await ident.getBotUser(id) : null;
        if (!u || !u.active || u.blocked || u.kind === 'student') throw fail(400, 'Xodim botga ulanmagan: ' + id);
        tags.push({ id: String(u.telegram_id), name: displayName(u) });
    }
    const chatId = (await rc.resolvedChats()).find(c => c.key === 'boshqaruv')?.chatId || '';
    if (!chatId) throw fail(409, "Boshqaruv guruhi botga biriktirilmagan");
    // Avval yozuv — bir xil kalit ikki marta yuborilmaydi
    const ins = await pool.query(`INSERT INTO bot_questions (qkey, body, tags, chat_id) VALUES ($1, $2, $3, $4)
        ON CONFLICT (qkey) DO NOTHING RETURNING *`, [qkey, body, JSON.stringify(tags), String(chatId)]);
    if (!ins.rows[0]) throw fail(409, 'Bu savol allaqachon yuborilgan');
    let msg;
    try {
        msg = await tg.sendMessage(chatId, questionText(tags, body));
    } catch (err) {
        await pool.query('DELETE FROM bot_questions WHERE id = $1', [ins.rows[0].id]);
        throw fail(502, 'Telegram: ' + err.message);
    }
    const { rows } = await pool.query(`UPDATE bot_questions SET message_ids = $2 WHERE id = $1 RETURNING *`,
        [ins.rows[0].id, JSON.stringify([msg.message_id])]);
    return view(rows[0]);
}

// Yuborilgan savoldagi ismlarni yangilash (xabar o'rnida tahrirlanadi)
async function refresh(id) {
    await ensure();
    const { rows } = await pool.query('SELECT * FROM bot_questions WHERE id = $1', [Number(id) || 0]);
    const q = rows[0];
    if (!q || !(q.message_ids || [])[0]) throw fail(404, 'Savol topilmadi');
    const tags = [];
    for (const t of q.tags || []) { const u = await ident.getBotUser(t.id); tags.push({ id: t.id, name: u ? displayName(u) : t.name }); }
    try { await tg.editMessageText(q.chat_id, q.message_ids[0], questionText(tags, q.body)); } catch (err) { throw fail(502, 'Telegram: ' + err.message); }
    const up = await pool.query('UPDATE bot_questions SET tags = $2 WHERE id = $1 RETURNING *', [q.id, JSON.stringify(tags)]);
    return view(up.rows[0]);
}

async function list(status) {
    await ensure();
    const { rows } = await pool.query(`SELECT * FROM bot_questions WHERE ($1 = '' OR status = $1) ORDER BY id`, [String(status || '')]);
    return rows.map(view);
}

// Bitta javobni ikki sessiya birga ishlamasin
async function claim(id) {
    await ensure();
    const { rows } = await pool.query(`UPDATE bot_questions SET status = 'working', updated_at = now()
        WHERE id = $1 AND (status = 'answered' OR (status = 'working' AND updated_at < now() - ${STALE})) RETURNING *`, [Number(id) || 0]);
    if (!rows[0]) throw fail(409, "Yangi javob yo'q yoki uni boshqa sessiya ishlayapti");
    return view(rows[0]);
}

// Qo'shimcha savolda mas'ul yana belgilanadi — aks holda guruhga kirib qaramaydi (Abdulloh, 2026-12-23).
// Claude javobi: close=true — hal bo'ldi, aks holda qo'shimcha savol (yana reply kutiladi)
async function reply(id, { text, close } = {}) {
    await ensure();
    const body = String(text || '').trim();
    if (!body || body.length > 2000) throw fail(400, "Matn 1–2000 belgi bo'lsin");
    const { rows } = await pool.query('SELECT * FROM bot_questions WHERE id = $1', [Number(id) || 0]);
    const q = rows[0];
    if (!q) throw fail(404, 'Savol topilmadi');
    const answers = q.answers || [];
    const to = answers.length ? answers[answers.length - 1].messageId : (q.message_ids || [])[0];
    const msg = await tg.sendMessage(q.chat_id, `${close ? '✅ ' : `❓ ${mentions(q.tags)}\n\n`}${esc(body)}${close ? '' : '\n\n<i>↩️ Shu xabarga reply qilib yozing.</i>'}`,
        to ? { reply_parameters: { message_id: Number(to), allow_sending_without_reply: true } } : {});
    // Shu orada yangi javob kelgan bo'lsa (answered) — holat o'zgarmaydi, u alohida ishlanadi
    const up = await pool.query(`UPDATE bot_questions SET message_ids = message_ids || $2::jsonb, updated_at = now(),
        status = CASE WHEN status = 'answered' THEN status ELSE $3 END WHERE id = $1 RETURNING *`,
    [q.id, JSON.stringify([msg.message_id]), close ? 'done' : 'open']);
    return view(up.rows[0]);
}

function fireConfig() {
    const url = String(process.env.BOT_ANSWER_FIRE_URL || '').trim(), token = String(process.env.BOT_ANSWER_FIRE_TOKEN || '').trim();
    return { url, token, ok: Boolean(token) && /^https:\/\/api\.anthropic\.com\/v1\/claude_code\/routines\/[\w-]+\/fire$/.test(url) };
}
async function fire(id) {
    const { url, token, ok } = fireConfig();
    if (!ok) { console.warn(`[bot] savol #${id}: javob saqlandi, uyg'otish sozlanmagan`); return false; }
    try {
        const res = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { Authorization: `Bearer ${token}`,
            'anthropic-version': '2023-06-01', 'anthropic-beta': 'experimental-cc-routine-2026-04-01', 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: `Savol #${Number(id)} ga javob keldi.` }) });
        console.log(`[bot] savol #${id}: uyg'otish ${res.status}`);
        return res.ok;
    } catch (err) { console.error(`[bot] savol #${id}: uyg'otilmadi —`, err.message); return false; }
}
const timers = new Map();
function scheduleFire(id) {
    clearTimeout(timers.get(id));
    const t = setTimeout(() => { timers.delete(id); fire(id); }, FIRE_DELAY_MS);
    t.unref?.();
    timers.set(id, t);
}

// Guruhdagi xabar bizning savolga reply bo'lsa — true qaytadi
async function handleGroupMessage(message) {
    const replied = message.reply_to_message;
    if (!replied?.from?.is_bot || !replied.message_id) return false;
    await ensure();
    const chatId = String(message.chat.id);
    const { rows } = await pool.query('SELECT * FROM bot_questions WHERE chat_id = $1 AND message_ids @> $2::jsonb LIMIT 1',
        [chatId, JSON.stringify([replied.message_id])]);
    const q = rows[0];
    if (!q) return false;
    const fromId = String(message.from?.id || '');
    const me = await ident.getBotUser(fromId);
    const allowed = me && me.active && (me.role === 'admin' || (q.tags || []).some(t => t.id === fromId));
    if (!allowed) return true;
    const back = { reply_parameters: { message_id: message.message_id, allow_sending_without_reply: true } };
    const text = String(message.text || message.caption || '').trim().slice(0, 3000);
    if (!text) { await tg.sendMessage(chatId, "Iltimos, javobni matn bilan yozing — ovozli xabar va rasmni o'qiy olmayman.", back); return true; }
    const answer = { from: fromId, name: displayName(me), text, messageId: message.message_id, at: new Date().toISOString() };
    // Telegram bir xabarni qayta yuborsa ikkinchi marta yozilmaydi
    const up = await pool.query(`UPDATE bot_questions SET answers = answers || $2::jsonb, status = 'answered', updated_at = now()
        WHERE id = $1 AND NOT answers @> $3::jsonb RETURNING id`, [q.id, JSON.stringify([answer]), JSON.stringify([{ messageId: message.message_id }])]);
    if (!up.rows[0]) return true;
    scheduleFire(q.id);
    await tg.sendMessage(chatId, '📝 Javobingizni oldim.', back).catch(() => {});
    return true;
}

module.exports = { ask, refresh, list, claim, reply, handleGroupMessage, fire, fireReady: () => fireConfig().ok };
