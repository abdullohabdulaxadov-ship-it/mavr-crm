'use strict';
// Majburiy kanal va guruhlar (Abdulloh, 2026-12-03). @mavriy_bot'ga ulangandan keyin ham
// to'liq faollashish uchun har bir rol o'ziga tegishli kanal/guruhlarga a'zo bo'lishi SHART:
//   • o'quvchi:            Mavr School, Mavr Students
//   • har qanday xodim:    Mavr School, Mavr Students, Mavr Updates, Mavr Family
//   • Boshqaruv guruhi:    rahbariyat, ROP, HR, marketolog
//   • Qabulxona guruhi:    qabulxona administratori, rahbariyat
//   • ROP qo'shimcha:      Sotuv bo'limi, Exchange, Ustozlar, Yordamchi ustozlar (hammasi)
//   • rahbariyat qo'shimcha: Sotuv bo'limi, Exchange, Yordamchi ustozlar
//   • sotuv menejeri:      Sotuv bo'limi, Exchange
//   • ustoz:               Ustozlar, Exchange
//   • yordamchi ustoz:     Yordamchi ustozlar, Ustozlar, Exchange
// A'zolik Telegram getChatMember orqali tekshiriladi — buning uchun bot har bir kanal/guruhda
// administrator bo'lishi kerak. Bot hali qo'shilmagan (chat ID noma'lum) talab hisobga olinmaydi.
const { pool } = require('../db');
const tg = require('./telegramApi');

const CHATS = [
    { key: 'school', title: 'Mavr School', invite: 'https://t.me/MavrSchool', username: '@MavrSchool', match: ['mavr school', 'our school', 'mavrschool'], audience: ['student', 'staff'] },
    { key: 'students', title: 'Mavr Students', invite: 'https://t.me/+m7xP6TcNbOZjZTZl', match: ['mavr students', 'our students'], audience: ['student', 'staff'] },
    { key: 'updates', title: 'Mavr Updates', invite: 'https://t.me/+7iuzHFyhSWRhNjRl', match: ['mavr updates', 'updates', 'yangiliklar'], audience: ['staff'] },
    { key: 'family', title: 'Mavr Family', invite: 'https://t.me/+1V_eiK0SF-BiMzky', match: ['mavr family', 'family'], audience: ['staff'] },
    { key: 'boshqaruv', title: 'Boshqaruv', invite: 'https://t.me/+jKh_al9vINRlZmI1', match: ['boshqaruv', 'management', 'rahbariyat'], audience: ['admin', 'rop', 'hr', 'marketing'] },
    { key: 'sotuv', title: "Sotuv bo'limi", invite: 'https://t.me/+OLHGfLSRGMU2ZThl', match: ["sotuv bo'limi", 'sotuv', 'sales'], audience: ['admin', 'rop', 'sales'] },
    { key: 'exchange', title: 'Exchange', invite: 'https://t.me/+BwpZTWcpmUk1NDMy', match: ['exchange'], audience: ['admin', 'rop', 'sales', 'teacher', 'assistant'] },
    { key: 'ustozlar', title: 'Ustozlar', invite: 'https://t.me/+StBTwB32mRY5NGY1', match: ['ustozlar', 'teachers'], audience: ['rop', 'teacher', 'assistant'] },
    { key: 'qabulxona', title: 'Qabulxona', invite: 'https://t.me/+ev29eKsrHoUyNmE1', match: ['qabulxona'], audience: ['admin', 'reception'] },
    { key: 'yordamchilar', title: 'Yordamchi ustozlar', invite: 'https://t.me/+S1cJXAMeyZpmMDBi', match: ['yordamchi ustozlar', 'yordamchi', 'assistant'], audience: ['admin', 'rop', 'assistant'] },
];

const OK_TTL = 3 * 60 * 1000; // chat_member yangilanishi kelsa darhol tozalanadi
const BAD_TTL = 15 * 1000;
const memberCache = new Map(); // `${chatId}:${tgId}` → { ok, at }

// Shaxs (botIdentity person yoki bot_users qatori) → auditoriyalar
function audiencesOf(p) {
    const role = p.role || '';
    const hrRole = String(p.hrRole || p.hr_role || '').toLowerCase();
    const userRole = String(p.userRole || p.user_role || '').toLowerCase();
    if (role === 'student' || p.kind === 'student') return new Set(['student']);
    const set = new Set(['staff']);
    if (['admin', 'rop', 'sales', 'teacher', 'assistant', 'reception'].includes(role)) set.add(role);
    if (hrRole === 'hr' || hrRole.startsWith('hr-') || userRole === 'hr') set.add('hr');
    if (['marketolog', 'targetolog', 'marketing'].includes(hrRole) || ['targetolog', 'marketing', 'marketolog'].includes(userRole)) set.add('marketing');
    return set;
}

const norm = s => String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();

// Talab → chat ID: avval sozlamadagi qo'lda tanlangan ID, bo'lmasa bot qo'shilgan guruh/kanal nomi bo'yicha
async function settings() {
    const { rows } = await pool.query("SELECT data FROM json_data WHERE key = 'botRequiredChats'").catch(() => ({ rows: [] }));
    const d = rows[0]?.data;
    return d && typeof d === 'object' ? d : {};
}
async function saveMapping(map) {
    const clean = {};
    for (const c of CHATS) if (/^-?\d{5,20}$/.test(String(map?.[c.key] || ''))) clean[c.key] = String(map[c.key]);
    const data = { ...(await settings()), map: clean };
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('botRequiredChats', $1)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(data)]);
    memberCache.clear();
    return data;
}

let resolvedCache = { at: 0, value: null };
async function resolvedChats(force = false) {
    if (!force && resolvedCache.value && Date.now() - resolvedCache.at < 60 * 1000) return resolvedCache.value;
    const s = await settings();
    const map = s.map || {};
    const { rows: groups } = await pool.query('SELECT chat_id, title FROM bot_groups WHERE active = TRUE').catch(() => ({ rows: [] }));
    const used = new Set(Object.values(map).map(String));
    // Aniqroq nomlilar birinchi: "Assistant Teachers Group" Ustozlar emas, Yordamchi ustozlar
    const PRIORITY = ['yordamchilar', 'qabulxona', 'students', 'school', 'updates', 'family', 'boshqaruv', 'sotuv', 'exchange', 'ustozlar'];
    const byKey = {};
    for (const c of [...CHATS].sort((a, b) => PRIORITY.indexOf(a.key) - PRIORITY.indexOf(b.key))) {
        let chatId = map[c.key] ? String(map[c.key]) : '';
        let title = '';
        if (!chatId) {
            // Faqat nomi aynan mos kelsa (taxminiy moslash noto'g'ri chatga qulflab qo'yishi mumkin) —
            // boshqa hollarda rahbariyat Sozlamalar → Telegram bot'da chatni o'zi tanlaydi
            const byWord = groups.find(g => !used.has(String(g.chat_id)) && norm(g.title) === norm(c.title));
            if (byWord) { chatId = String(byWord.chat_id); title = byWord.title; used.add(chatId); }
        }
        if (!chatId && c.username) {
            try { const chat = await tg.call('getChat', { chat_id: c.username }); if (chat?.id) { chatId = String(chat.id); title = chat.title || ''; } } catch { /* bot hali qo'shilmagan */ }
        }
        if (chatId && !title) title = groups.find(g => String(g.chat_id) === chatId)?.title || '';
        byKey[c.key] = { ...c, chatId, chatTitle: title };
    }
    const out = CHATS.map(c => byKey[c.key]);
    resolvedCache = { at: Date.now(), value: out };
    return out;
}

function requiredFor(person, chats) {
    const aud = audiencesOf(person);
    return chats.filter(c => c.audience.some(a => aud.has(a)));
}

async function isMember(chatId, telegramId, force) {
    const key = `${chatId}:${telegramId}`;
    const hit = memberCache.get(key);
    if (!force && hit && Date.now() - hit.at < (hit.ok ? OK_TTL : BAD_TTL)) return hit.ok;
    let ok;
    try {
        const m = await tg.call('getChatMember', { chat_id: chatId, user_id: Number(telegramId) });
        ok = ['creator', 'administrator', 'member'].includes(m?.status) || (m?.status === 'restricted' && m?.is_member !== false);
    } catch (err) {
        // Bot admin emas yoki chat topilmadi — tekshirib bo'lmaydi, hech kimni qulflamaymiz
        console.error('[bot-chats] getChatMember:', chatId, err.message);
        ok = null;
    }
    if (ok !== null) memberCache.set(key, { ok, at: Date.now() });
    return ok;
}

// → { required:[...], missing:[{key,title,invite}], unknown:[...] }
async function check(person, telegramId, { force = false } = {}) {
    if (!tg.isConfigured() || !telegramId) return { required: [], missing: [], unknown: [] };
    const chats = requiredFor(person, await resolvedChats());
    const missing = [], unknown = [];
    await Promise.all(chats.map(async c => {
        if (!c.chatId) { unknown.push(c); return; }
        const ok = await isMember(c.chatId, telegramId, force);
        if (ok === null) unknown.push(c);
        else if (!ok) missing.push(c);
    }));
    const order = c => CHATS.findIndex(x => x.key === c.key);
    missing.sort((a, b) => order(a) - order(b));
    const pub = c => ({ key: c.key, title: c.title, invite: c.invite });
    return { required: chats.map(pub), missing: missing.map(pub), unknown: unknown.map(pub) };
}

function forget(telegramId) {
    for (const k of memberCache.keys()) if (k.endsWith(':' + telegramId)) memberCache.delete(k);
}

// Bot xabari: qo'shilish tugmalari + "Tekshirish"
function promptMarkup(missing) {
    return tg.inlineKeyboard([
        ...missing.map(c => [{ text: `➕ ${c.title}`, url: c.invite }]),
        [{ text: "✅ A'zo bo'ldim — tekshirish", callback_data: 'req:check' }],
    ]);
}
function promptText(missing, isStudent) {
    return `Oxirgi qadam: to'liq faollashish uchun quyidagi ${missing.length > 1 ? 'kanal va guruhlarga' : 'kanalga'} a'zo bo'ling:\n\n`
        + missing.map(c => `• ${c.title}`).join('\n')
        + `\n\nA'zo bo'lgach «✅ A'zo bo'ldim — tekshirish» ni bosing. ${isStudent ? 'Ilova' : "CRM"} shundan keyin ochiladi.`;
}

module.exports = { CHATS, audiencesOf, resolvedChats, requiredFor, check, forget, saveMapping, settings, promptMarkup, promptText };
