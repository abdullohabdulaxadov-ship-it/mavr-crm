// Xodimlar uchun video qo'llanmalar (@mavriy_bot → «📚 Qo'llanmalar»).
// Har qo'llanma — video (mavriyat.uz dan) + izoh. Yangisini qo'shish: GUIDES ro'yxatiga yozuv.
const tg = require('./telegramApi');
const { pool } = require('../db');

const GUIDES = [
    {
        id: 'app',
        title: "📲 O'quvchini Student App'ga ulash",
        video: 'https://www.mavriyat.uz/images/mavr-ilovaga-ulash-qollanma.mp4',
        caption: `📲 <b>O'quvchini Mavr ilovasiga ulash — qo'llanma</b>

<b>O'quvchi qanday kiradi:</b>
• Sayt: <b>mavriyat.uz/student</b> yoki Android ilovamiz
• Login — CRM'dagi <b>telefon raqami</b>
• Parol — shu raqamning <b>oxirgi 4 ta raqami</b>

<b>Sizdan nima kerak:</b> faqat boshida bir martalik yordam. O'quvchini guruhga — «Darsga yozildi» bosqichiga o'tkazishingiz bilan kirish <b>avtomatik ochiladi</b>: to'lov qilmagan, 2+6 da hali tasdiqlanmagan, shunchaki darsga kelayotgan o'quvchi uchun ham. Har bir o'quvchini <b>birinchi darsdanoq</b> ulab bering.

💻 <b>CRM:</b> O'quvchilar → o'quvchi → «Ilova» → «Login berish» → Saqlash
📱 <b>Jamoa App:</b> o'quvchi profili → ⋯ Amallar → «Ilovaga kirish (platforma)»
🔑 <b>Parolni unutsa:</b> «Parolni yangilash» → «Parolni tiklash» — parol yana oxirgi 4 raqam. O'quvchi o'zi ham @mavriy_bot → «🔑 Ilova paroli» orqali tiklay oladi.`,
    },
];

function listMarkup() {
    return { inline_keyboard: GUIDES.map(g => [{ text: g.title, callback_data: 'gd:' + g.id }]) };
}

function listAnswer() {
    return { text: "📚 <b>Qo'llanmalar</b>\n\nKerakli mavzuni tanlang — video va qisqa yo'riqnoma keladi.", reply_markup: listMarkup() };
}

async function sendGuide(chatId, id) {
    const g = GUIDES.find(x => x.id === id);
    if (!g) return false;
    await tg.call('sendVideo', { chat_id: chatId, video: g.video, caption: g.caption, parse_mode: 'HTML', supports_streaming: true }, { timeoutMs: 60000 });
    return true;
}

function isOurCallback(data) { return String(data || '').startsWith('gd:'); }

async function handleCallback(query, botUser, data) {
    if (botUser.kind === 'student') { await tg.answerCallbackQuery(query.id); return null; }
    await tg.answerCallbackQuery(query.id, 'Yuborilmoqda…');
    await sendGuide(query.message?.chat?.id || query.from.id, data.slice(3));
    return null;
}

// Ommaviy yuborish: barcha faol xodimlarga (shaxsiy chat) va/yoki berilgan guruh chatlariga.
async function broadcast(id, { staff = false, chatIds = [], dryRun = false } = {}) {
    const g = GUIDES.find(x => x.id === id);
    if (!g) throw Object.assign(new Error("Qo'llanma topilmadi"), { status: 404 });
    const targets = [];
    if (staff) {
        const { rows } = await pool.query(`SELECT chat_id, name, role FROM bot_users
            WHERE active = TRUE AND blocked = FALSE AND kind <> 'student' AND COALESCE(role, '') NOT IN ('', 'student', 'parent')`);
        for (const r of rows) targets.push({ chatId: String(r.chat_id), name: r.name, role: r.role });
    }
    for (const c of chatIds) if (c) targets.push({ chatId: String(c), name: 'chat', role: 'group' });
    if (dryRun) return { ok: true, dryRun: true, count: targets.length, targets: targets.map(t => ({ name: t.name, role: t.role })) };
    let sent = 0; const failed = [];
    for (const t of targets) {
        try {
            await sendGuide(t.chatId, id); sent += 1;
            if (t.role !== 'group') {
                const menu = require('./botHandlers').menuFor;
                await tg.sendMessage(t.chatId, "📚 Endi bot menyusida <b>«Qo'llanmalar»</b> tugmasi bor — bu va keyingi video qo'llanmalar doim o'sha yerda.", menu ? { reply_markup: menu(t.role) } : {});
            }
        }
        catch (e) { failed.push({ name: t.name, error: String(e.message || e).slice(0, 120) }); }
        await new Promise(r => setTimeout(r, 120));
    }
    return { ok: true, sent, failed, count: targets.length };
}

module.exports = { GUIDES, listAnswer, isOurCallback, handleCallback, broadcast };
