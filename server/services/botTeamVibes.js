'use strict';
// Jamoa guruhlariga kayfiyat va tantana xabarlari (Abdulloh, 2026-12-07 — Domwork vibes.js + recognition.js asosida).
// Chatlar: «Sotuv bo'limi» va «Mavr Family» (botRequiredChats.resolvedChats; sotuv uchun bo'lmasa salesGroupChatId).
// Ikki kalit, standart holatda O'CHIQ:
//   notify.teamVibes  — sotuv guruhi: dushanba 09:30 hafta starti (o'tgan hafta bitimlari + yetakchi), boshqa kunlar
//                       10:00 tong, 13:30 latifa, 18:00 «qaynoq soat», oyning oxirgi 3 kunida 11:00 sanoq;
//                       Family: juma 09:00 tabrik, ish boshlagan kuni (start_date = bugun) 09:30 yangi xodimni kutib olish.
//   notify.teamAwards — sotuv guruhi: har kuni 20:30 kun yetakchisi, shanba 20:30 hafta yetakchisi,
//                       oyning oxirgi kuni 20:30 oy yetakchisi. Faqat ism va bitimlar soni — summa va reja foizi
//                       guruhda aytilmaydi (Domwork 15-noy qarori bilan bir xil).
// Yakshanba — dam (xabar yo'q). Har xabar bot_sent orqali bir marta; kechikkan tik 45 daqiqa ichida yetib oladi.

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = require('./botRequiredChats');
const data = require('./botData');
const { pool } = require('../db');

const esc = s => tg.escapeHtml(String(s ?? ''));
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';
function weekdayOf(dayKey) { const d = new Date(dayKey + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
function shiftDay(dayKey, n) { const d = new Date(dayKey + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function dayIndex(dayKey) { return Math.floor(Date.parse(dayKey + 'T00:00:00Z') / 86400000); }
const rotate = (list, dayKey, shift = 0) => list[(dayIndex(dayKey) + shift) % list.length];
function daysLeftInMonth(dayKey) {
    const [y, m, d] = dayKey.split('-').map(Number);
    return new Date(Date.UTC(y, m, 0)).getUTCDate() - d;
}

const MORNING = [
    "Bugun kimdir aynan sizning qo'ng'irog'ingizni kutyapti. Birinchi qo'ng'iroqni hozir qiling! 📞",
    "Yangi lidga 5 daqiqada javob — yarim g'alaba. Tezlik bugungi qurolimiz ⚡️",
    "Har bir «yo'q» keyingi «ha»ga bir qadam. Bugun ko'proq urinamiz! 🚀",
    "Avval tinglang, keyin taklif qiling. Mijoz eshitilganini his qilsa — ishonadi 🎧",
    "Kecha qolib ketgan «o'ylab ko'raman»larni bugun birinchi bo'lib eslaymiz 🔁",
    "Kichik maqsad qo'ying: tushgacha 2 ta sinov darsi. Qolgani o'zi keladi 🎯",
    "Tabassum telefon orqali ham eshitiladi. Yaxshi kayfiyat bilan boshlaymiz 😊",
];
const JOKES = [
    "Mijoz: «Narxi qimmat ekan». Menejer: «To'g'ri, bilim arzon bo'lsa, hamma professor bo'lardi-da!» 😄",
    "Menejer kechqurun uyda ham telefon jiringlasa «Assalomu alaykum, Mavr o'quv markazi!» deb javob beradi. Bu kasb kasalligi 😅",
    "— Nega ingliz tilini o'rganyapsan? — Sotuv menejeri qo'ng'iroq qildi, rad etishga inglizchasi yetmadi 😂",
    "Eng qisqa ertak: «Mijoz birinchi qo'ng'iroqdayoq to'lov qildi». Oxiri 🙃",
    "Sotuvchining 3 holati: qo'ng'iroq qilyapti, qo'ng'iroq kutyapti, qo'ng'iroq haqida gapiryapti 📱",
    "«Keyinroq qo'ng'iroq qiling» — bu «hozir emas», «hech qachon» emas. Shunday ekan, keyinroq qo'ng'iroq qilamiz 😉",
    "Mijoz: «O'ylab ko'raman». Menejer: «Zo'r, o'ylash ham dars — birinchisi bepul!» 🤓",
];
const EVENING = [
    "🔥 <b>Qaynoq soat!</b>\n\nKunning eng samarali vaqti boshlandi — odamlar ishdan bo'shadi va telefonni ko'tarishadi. Ochiq lidlarni hozir qo'ng'iroq qilamiz! 📞",
    "🔥 <b>18:00 — qaynoq soat</b>\n\nBugun gaplashilmagan har bir lidga bitta qo'ng'iroq. Kun hali tugamadi 💪",
    "🔥 <b>Kechki finish!</b>\n\nBugungi natijani bir bitim bilan yopsak-chi? Eng iliq lidingizni eslang va qo'ng'iroq qiling 🎯",
];
const FRIDAY = [
    "🌿 <b>Juma muborak, Mavr oilasi!</b>\n\nHaftaning eng barakali kuni. Bir-birimizga yaxshi tilaklar tilaymiz — hammangizga rahmat! 🤲",
    "🌿 <b>Juma ayyomingiz muborak!</b>\n\nBu hafta qilgan har bir ishingiz uchun rahmat. Dam olish kunlari kuch to'plang! ☀️",
    "🌿 <b>Muborak juma, jamoa!</b>\n\nOila, sog'liq va baraka tilaymiz. Birga bo'lganimizdan xursandmiz 🤝",
];

// Davr bo'yicha yetakchilar (faqat sotuv menejerlari va ROP, kamida 1 bitim)
async function leaders(period, dayKey) {
    const [leads, { rows: emps }] = await Promise.all([
        data.allLeads(),
        pool.query("SELECT id, name FROM hr_employees WHERE COALESCE(status,'active') <> 'inactive' AND role IN ('sotuv-menejeri','rop')"),
    ]);
    return emps.map(e => ({ name: e.name, ...data.salesOfManager(leads, e.id, period, dayKey) }))
        .filter(x => x.deals > 0).sort((a, b) => b.deals - a.deals || b.sum - a.sum);
}

async function chatsOf(settings) {
    const list = await rc.resolvedChats().catch(() => []);
    const id = key => list.find(c => c.key === key)?.chatId || '';
    return { sales: id('sotuv') || settings.salesGroupChatId || '', family: id('family') };
}

async function sendOnce(kind, key, chatId, text) {
    if (!chatId || !await ident.rememberSent(kind, key, chatId)) return false;
    try { await tg.sendMessage(chatId, text); return true; } catch (err) {
        console.warn(`[bot] jamoa guruhiga (${kind}) yuborilmadi:`, err.message);
        if (!err.unreachable) await ident.forgetSent(kind, key);
        return false;
    }
}

async function vibes(ctx, chats) {
    const date = ctx.now.date, day = weekdayOf(date), t = ctx.now.minutes;
    const at = (h, m, w = 45) => t >= h * 60 + m && t < h * 60 + m + w;
    let n = 0;
    const send = async (kind, chatId, text) => { if (await sendOnce(kind, date, chatId, text)) n += 1; };
    if (day === 5 && at(9, 0)) await send('vibe-friday', chats.family, rotate(FRIDAY, date));
    if (at(9, 30, 120)) {
        const { rows } = await pool.query(`SELECT id, name FROM hr_employees WHERE COALESCE(status,'active') <> 'inactive'
            AND (start_date = $1 OR join_date = $1)`, [date]);
        for (const e of rows) {
            const text = `👋 <b>Jamoamizga yangi a'zo!</b>\n\n<b>${esc(e.name)}</b> bugundan biz bilan. Xush kelibsiz! 🎉\n\nKeling, birga zo'r natijalarga erishamiz 🤝`;
            if (await sendOnce('vibe-welcome', `${date}:${e.id}`, chats.family, text)) n += 1;
        }
    }
    if (day === 1 && at(9, 30)) {
        const prevSat = shiftDay(date, -2);
        const top = await leaders('haftalik', prevSat);
        const deals = top.reduce((s, x) => s + x.deals, 0);
        await send('vibe-monday', chats.sales, `☀️ <b>Yangi hafta — yangi imkoniyatlar!</b>\n\n📊 O'tgan hafta: <b>${deals} ta yangi bitim</b>`
            + (top[0] ? `\n🏆 Hafta yetakchisi: <b>${esc(firstName(top[0].name))}</b> — qoyil!` : '')
            + "\n\nBu hafta o'tganidan kuchliroq bo'ladi. Har kim o'ziga bitta maqsad qo'ysin 🎯\nOmad, jamoa! 💪");
    }
    if (day !== 1 && at(10, 0)) await send('vibe-morning', chats.sales, `☀️ <b>Xayrli tong, jamoa!</b>\n\n${esc(rotate(MORNING, date))}`);
    if (at(13, 30)) await send('vibe-joke', chats.sales, `😄 <b>Kayfiyat uchun bir latifa</b>\n\n${esc(rotate(JOKES, date))}`);
    const left = daysLeftInMonth(date);
    if (left <= 2 && at(11, 0)) await send('vibe-monthend', chats.sales, `⏳ <b>${left === 0 ? 'Bugun oyning oxirgi kuni!' : 'Oy tugashiga ' + left + ' kun qoldi!'}</b>\n\n`
        + (left === 0 ? "Oxirgi kun — oxirgi imkoniyat. Hamma «o'ylab ko'raman»larga bugun qo'ng'iroq! 📞🔥" : "Har bir to'lov hisobda. «Keyinroq»larni hozir eslaymiz 📞"));
    if (at(18, 0)) await send('vibe-evening', chats.sales, rotate(EVENING, date));
    return n;
}

function awardText(title, top) {
    const medal = ['🥇', '🥈', '🥉'];
    return [`🏆 <b>${title}</b>`, '', ...top.slice(0, 3).map((x, i) => `${medal[i]} <b>${esc(firstName(x.name))}</b> — ${x.deals} ta bitim`),
        '', 'Tabriklaymiz! Qarsaklar 👏👏👏'].join('\n');
}
async function awards(ctx, chats) {
    const date = ctx.now.date, day = weekdayOf(date), t = ctx.now.minutes;
    if (t < 20 * 60 + 30 || t >= 21 * 60 + 15) return 0;
    let n = 0;
    const post = async (kind, period, title) => {
        if (await ident.wasSent(kind, date)) return;
        const top = await leaders(period, date);
        if (top.length && await sendOnce(kind, date, chats.sales, awardText(title, top))) n += 1;
    };
    await post('award-day', 'kunlik', 'Kun yetakchilari');
    if (day === 6) await post('award-week', 'haftalik', 'Hafta yetakchilari');
    if (daysLeftInMonth(date) === 0) await post('award-month', 'oylik', 'Oy yetakchilari');
    return n;
}

async function run(ctx) {
    const f = ctx.settings.notify;
    if (!f.teamVibes && !f.teamAwards) return 0;
    if (weekdayOf(ctx.now.date) === 7) return 0;
    const chats = await chatsOf(ctx.settings);
    let n = 0;
    if (f.teamVibes) n += await vibes(ctx, chats);
    if (f.teamAwards && chats.sales) n += await awards(ctx, chats);
    return n;
}

module.exports = { run, leaders, MORNING, JOKES, EVENING, FRIDAY };
