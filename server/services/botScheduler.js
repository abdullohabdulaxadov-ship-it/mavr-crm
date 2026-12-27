// Telegram bot — avtomatik xabarlar (eslatma, ogohlantirish, hisobot).
//
// Har daqiqada bir marta «tik» bo'ladi va shu daqiqada bajarilishi kerak bo'lgan ishlar
// yuboriladi. Har bir xabar `bot_sent` jadvalida belgilanadi, shuning uchun server qayta
// ishga tushsa ham bir xil eslatma IKKI MARTA ketmaydi.
//
// Hech narsa «Bot sozlamalari»dagi `enabled` yoqilmaguncha yuborilmaydi; har bir tur alohida
// `notify.*` bayrog'i bilan ham boshqariladi. Sozlamalar CRM'dan o'zgartiriladi.
//
// Ish turlari:
//   ish boshlanishi / ish yakuni  — sotuv menejerlari va ROP
//   dars oldi eslatmasi           — o'qituvchiga (guruh boshlanishidan N daqiqa oldin)
//   davomat belgilanmadi          — dars tugagach N daqiqadan keyin
//   lid eslatmalari (SLA)         — menejerga bitta yig'ma xabar
//   kechikish                     — Face ID belgisiga qarab xodimning o'ziga
//   yangi to'lov                  — rahbariyatga, g'alaba xabari sotuv guruhiga
//   kunlik hisobot                — rahbariyatga (belgilangan vaqtda)
//   guruhga motivatsiya           — umumiy guruhga

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const { getBotSettings } = require('./botSettings');
const davomat = require('./davomat');
const { pool } = require('../db');
const penalties = require('./penalties');
const data = require('./botData');
const handlers = require('./botHandlers');
const { leadLangLabel } = require('./leadLangs');

const state = {
    running: false,
    timer: null,
    lastTickAt: null,
    lastError: null,
    sentToday: 0,
    lastActions: [],
};

const MOTIVATION = [
    "Yangi kun — yangi imkoniyat. Bugungi rejani belgilab, birinchi qo'ng'iroqni ertaroq qiling! 💪",
    "Har bir «yo'q» sizni «ha»ga yaqinlashtiradi. Bugun ko'proq urinib ko'ring! 🚀",
    "Mijoz eshitilishni xohlaydi — avval savol bering, keyin taklif qiling. 🎧",
    "Kichik qadamlar katta natija beradi: bugun rejaning 1/20 qismini bajaring. 📈",
    "Tez javob — yutuq yarmi. Yangi lidga 5 daqiqada qo'ng'iroq qiling! ⏱",
    "Bugun jamoa bo'lib harakat qilamiz. Savolingiz bo'lsa — so'rang, yordam beramiz! 🤝",
    "Kayfiyat ham natijaga ta'sir qiladi. Tabassum bilan boshlang! 😊",
];

function hhmmToMinutes(value) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || ''));
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

// Vaqt kelganini bir marta aniqlash: belgilangan daqiqadan o'tgan, lekin 30 daqiqadan
// oshmagan bo'lsa (server o'chib qolib, keyin yonganda ham ish bajariladi)
function isDue(nowMinutes, targetHhmm, windowMinutes = 30) {
    const target = hhmmToMinutes(targetHhmm);
    if (target === null) return false;
    return nowMinutes >= target && nowMinutes < target + windowMinutes;
}

// Bitta odamga xabar. Bloklagan bo'lsa — belgilanadi va boshqa urinilmaydi.
async function sendTo(botUser, text, extra = {}) {
    if (!botUser?.chat_id) return false;
    try {
        await tg.sendMessage(botUser.chat_id, text, extra);
        state.sentToday += 1;
        return true;
    } catch (err) {
        if (err.unreachable) {
            await ident.markBlocked(botUser.telegram_id, true);
            console.warn(`[bot] ${botUser.name || botUser.telegram_id} botni bloklagan — xabar yuborilmaydi`);
        } else {
            console.warn('[bot] xabar yuborilmadi:', err.message);
        }
        return false;
    }
}

async function sendToChat(chatId, text) {
    if (!chatId) return false;
    try {
        await tg.sendMessage(chatId, text);
        state.sentToday += 1;
        return true;
    } catch (err) {
        console.warn('[bot] guruhga xabar yuborilmadi:', err.message);
        return false;
    }
}

// Bir marta yuboriladigan xabar (kind + kalit bo'yicha)
async function sendOnce(kind, key, botUser, text, extra = {}) {
    if (!await ident.rememberSent(kind, key, botUser?.chat_id || 0)) return false;
    const ok = await sendTo(botUser, text, extra);
    if (!ok) await ident.forgetSent(kind, key);   // keyingi safar qayta urinib ko'rish uchun
    return ok;
}

async function sendOnceToChat(kind, key, chatId, text) {
    if (!await ident.rememberSent(kind, key, chatId)) return false;
    const ok = await sendToChat(chatId, text);
    if (!ok) await ident.forgetSent(kind, key);
    return ok;
}

// ── Ishlar ──────────────────────────────────────────────────────────────────

// Ish boshlanishi: motivatsiya + kunlik reja
async function jobWorkdayStart(ctx) {
    if (!ctx.settings.notify.workdayStart || !isDue(ctx.now.minutes, ctx.settings.workdayStart)) return 0;
    let count = 0;
    for (const user of await ident.recipientsByRole(['sales', 'rop'])) {
        const text = [
            `☀️ <b>Xayrli tong, ${tg.escapeHtml(user.name || '')}!</b>`,
            '',
            MOTIVATION[new Date(ctx.now.date).getDate() % MOTIVATION.length],
            '',
            "Bugungi rejangizni belgilang: «📞 Bugungi vazifalar» tugmasida yangi lidlar va kechiktirilganlar ro'yxati bor.",
        ].join('\n');
        if (await sendOnce('workday-start', `${ctx.now.date}:${user.telegram_id}`, user, text)) count += 1;
    }
    return count;
}

// Ish yakuni: hisobot va CRM'ni tartibga solish eslatmasi
async function jobWorkdayEnd(ctx) {
    if (!ctx.settings.notify.workdayEnd || !isDue(ctx.now.minutes, ctx.settings.workdayEnd)) return 0;
    let count = 0;
    for (const user of await ident.recipientsByRole(['sales', 'rop'])) {
        let stats = null;
        try { stats = await data.salesStats(user.employee_id); } catch { /* ma'lumot bo'lmasa ham eslatma ketadi */ }
        const text = [
            '🌇 <b>Ish kuni yakunlanmoqda</b>',
            stats ? `\nBugungi natijangiz: <b>${data.money(stats.today.sum)}</b> · ${stats.today.deals} bitim` : '',
            '',
            "Ketishdan oldin: CRM'dagi lidlar holatini yangilang, izohlarni yozing va ertangi rejani belgilang.",
        ].filter(Boolean).join('\n');
        if (await sendOnce('workday-end', `${ctx.now.date}:${user.telegram_id}`, user, text)) count += 1;
    }
    return count;
}

// Dars oldi eslatmasi va «davomat belgilanmadi» turtkisi
async function jobLessons(ctx) {
    const teachers = await ident.recipientsByRole(['teacher', 'assistant']);
    if (!teachers.length) return 0;
    let count = 0;
    for (const user of teachers) {
        if (!user.employee_id) continue;
        let day;
        try { day = await data.teacherDay(user.employee_id, ctx.now.date); } catch { continue; }

        if (ctx.settings.notify.lessonReminder && ctx.settings.lessonReminderMinutes >= 0) {
            for (const g of day.todayGroups) {
                const start = hhmmToMinutes(g.timeStart);
                if (start === null) continue;
                const fireAt = start - ctx.settings.lessonReminderMinutes;
                if (ctx.now.minutes < fireAt || ctx.now.minutes >= start) continue;
                const text = [
                    `⏰ <b>Dars boshlanishiga ${Math.max(0, start - ctx.now.minutes)} daqiqa qoldi</b>`,
                    '',
                    `Guruh: <b>${tg.escapeHtml(g.name)}</b> (${tg.escapeHtml(g.kind)})`,
                    `Vaqt: ${tg.escapeHtml(g.timeStart || '')}–${tg.escapeHtml(g.timeEnd || '')}`,
                ].join('\n');
                if (await sendOnce('lesson-soon', `${ctx.now.date}:${user.employee_id}:${g.name}`, user, text)) count += 1;
            }
        }

        if (process.env.BOT_ATTENDANCE_REMIND === '1' && ctx.settings.notify.attendanceNotMarked && (day.todayGroups.length || day.personal.length)) {
            const ends = day.todayGroups.map(g => hhmmToMinutes(g.timeEnd)).filter(v => v !== null);
            const lastEnd = ends.length ? Math.max(...ends) : null;
            const fireAt = lastEnd === null ? null : lastEnd + ctx.settings.attendanceReminderMinutes;
            if (fireAt !== null && ctx.now.minutes >= fireAt && ctx.now.minutes < fireAt + 120) {
                const marked = day.marked;
                if (marked.marked < marked.total) {
                    const text = [
                        '✅ <b>Davomatni belgilashni unutmang!</b>',
                        '',
                        `Bugungi darslar tugadi, lekin davomat ${marked.marked}/${marked.total} o'quvchi uchun belgilangan.`,
                        "CRM → «Ustozlar kabineti» → «Davomat» bo'limida belgilang.",
                    ].join('\n');
                    if (await sendOnce('attendance-mark', `${ctx.now.date}:${user.employee_id}`, user, text)) count += 1;
                }
            }
        }
    }
    return count;
}

// Lid eslatmalari: bosqichda belgilangan vaqtdan ko'p turgan lidlar — menejerga bitta yig'ma xabar
async function jobLeadReminders(ctx) {
    if (!ctx.settings.notify.leadReminders) return 0;
    const managers = await ident.recipientsByRole(['sales']);
    let count = 0;
    for (const user of managers) {
        if (!user.employee_id) continue;
        let tasks;
        try { tasks = await data.salesTasks(user.employee_id); } catch { continue; }
        const fresh = [];
        for (const item of [...tasks.fresh, ...tasks.overdue]) {
            const key = `${item.lead.id}:${item.lead.status}`;
            if (await ident.rememberSent('lead-sla', key, user.chat_id)) fresh.push(item);
        }
        if (!fresh.length) continue;
        const lines = ['📌 <b>Diqqat talab qiladigan lidlar</b>', ''];
        for (const item of fresh.slice(0, 10)) {
            const stage = handlers.STAGE_LABELS[item.lead.status] || item.lead.status;
            lines.push(`• <b>${tg.escapeHtml(item.lead.name || 'Nomsiz')}</b> — ${tg.escapeHtml(stage)}, ${handlers.formatAge(item.mins)}`
                + (item.lead.phone ? `\n   ${tg.escapeHtml(item.lead.phone)}` : ''));
        }
        if (fresh.length > 10) lines.push(`<i>…yana ${fresh.length - 10} ta</i>`);
        lines.push('', "To'liq ro'yxat: «📞 Bugungi vazifalar».");
        if (await sendTo(user, lines.join('\n'))) count += 1;
    }
    return count;
}

// 7-bosqich: ish boshlanishidan N daqiqa oldin (standart 10) — har xodimning o'z jadvali bo'yicha (09:00 → 08:50).
// Dam olish kuni, tasdiqlangan ruxsat (jumladan uydan ishlash) va allaqachon kelganlarga yuborilmaydi.
const preWorkText = (minutes, start) => `⏰ <b>${minutes} daqiqadan keyin ish boshlanadi</b> (${start}).\n\nFace ID orqali «Keldim» belgisini qo'yishni unutmang.`;
async function jobPreWork(ctx) {
    if (!ctx.settings.notify.preWorkReminder || !(await davomat.isActive())) return 0;
    let board;
    try { board = await data.attendanceToday(); } catch { return 0; }
    const before = ctx.settings.preWorkReminderMinutes || 10;
    let count = 0;
    for (const row of board.rows) {
        const s = row.summary;
        const start = hhmmToMinutes(s.schedule?.start);
        if (start === null || s.isDayOff || s.onLeave || s.firstIn) continue;
        if (!(ctx.now.minutes >= start - before && ctx.now.minutes < start)) continue;
        if (await penalties.isExcusedDay(row.employee.id, ctx.now.date)) continue;
        const user = await ident.recipientByEmployeeId(row.employee.id);
        if (!user) continue;
        if (await sendOnce('pre-work', `${ctx.now.date}:${row.employee.id}`, user, preWorkText(before, s.schedule.start))) count += 1;
    }
    return count;
}

// Kechikish: Face ID belgisiga qarab xodimning o'ziga (jarima summasi sozlamada bo'lsa qo'shiladi)
async function jobLateArrivals(ctx) {
    if (!ctx.settings.notify.latePenalty || !(await davomat.isActive())) return 0;
    // 4-bosqich: jarima CRM'dagi «Jarimalar» bo'limiga ham yoziladi (kuniga bir marta)
    let board;
    try { board = await data.attendanceToday(); } catch { return 0; }
    let count = 0;
    for (const row of board.rows) {
        const s = row.summary;
        if (!s.lateMinutes || !s.firstIn || s.onLeave) continue;
        if (await penalties.isExcusedDay(row.employee.id, ctx.now.date)) continue; // uydan ishlash / ruxsat
        { const until = await require('./ruxsat').lateAllowance(pool, row.employee.id, ctx.now.date);
            const m = /^(\d{1,2}):(\d{2})/.exec(String(s.firstIn || ''));
            if (until != null && m && Number(m[1]) * 60 + Number(m[2]) <= until) continue; } // tasdiqlangan kech qolish ruxsati
        // Jarima botga ulanmagan xodimga ham yoziladi (rahbar qarori: hamma xodimga, admin/boshqaruvchidan tashqari);
        // xabar esa faqat botga ulanganlarga ketadi
        const penalty = await penalties.recordLatePenalty({ employeeId: row.employee.id,
            date: ctx.now.date, minutes: s.lateMinutes, rule: ctx.settings.penalties, arrivedAt: s.firstIn,
            note: `Kelgan vaqt ${s.firstIn}, ish boshlanishi ${s.schedule.start}` })
            .catch(error => { console.warn('[late-penalty] yozilmadi:', error.code || error.message); return null; });
        const user = await ident.recipientByEmployeeId(row.employee.id);
        if (!user) continue;
        const amount = penalty?.amount || 0;
        const lines = [
            `⚠️ <b>Bugun ishga ${s.lateMinutes} daqiqa kechikdingiz</b>`,
            '',
            `Kelgan vaqt: <b>${s.firstIn}</b> · ish boshlanishi: ${s.schedule.start}`,
        ];
        if (amount > 0) {
            const nth = await penalties.employeeMonth(row.employee.id, ctx.now.date.slice(0, 7))
                .then(m => m.penalties.filter(p => p.kind === 'late' && p.status === 'active').length).catch(() => 0);
            lines.push('', nth ? `Bu oydagi ${nth}-kechikish — <b>${data.money(amount)}</b> jarima yozildi.` : `Jarima: <b>${data.money(amount)}</b>`);
            if (penalty?.salaryEffectiveDate && penalty.salaryEffectiveDate !== ctx.now.date)
                lines.push(`Oylikka qo‘llanadigan sana: <b>${penalty.salaryEffectiveDate}</b>`);
        }
        lines.push('', "Sabab bo'lsa rahbaringizga ma'lum qiling.");
        if (await sendOnce('late', `${ctx.now.date}:${row.employee.id}`, user, lines.join('\n'))) count += 1;
    }
    return count;
}

async function jobManualPenalties(ctx) {
    if (!ctx.settings.notify.manualPenalty || process.env.SALARY_MANUAL_PENALTY_NOTIFY !== 'on') return 0;
    const pending = await penalties.pendingManualNotifications();
    let count = 0;
    for (const penalty of pending) {
        const user = await ident.recipientByEmployeeId(penalty.employeeId);
        if (!user) continue;
        const lines = [`⚠️ Sizga <b>${data.money(penalty.amount)}</b> jarima yozildi.`,
            `Sabab: ${tg.escapeHtml(penalty.reason)}`];
        if (penalty.salaryEffectiveDate !== penalty.date)
            lines.push(`Oylikka qo‘llanadigan sana: <b>${penalty.salaryEffectiveDate}</b>`);
        else lines.push('Joriy maoshingizdan chegiriladi.');
        lines.push('Batafsil ma’lumot CRM tizimida.');
        if (await sendOnce('manual-penalty', penalty.id, user, lines.join('\n'))) {
            await penalties.markManualNotificationSent(penalty.id);
            count += 1;
        }
    }
    return count;
}

// Yangi to'lov: rahbariyatga xabar, sotuv guruhiga g'alaba xabari
async function jobPayments(ctx) {
    if (!ctx.settings.notify.paymentCreated && !ctx.settings.notify.salesWin) return 0;
    const leads = await data.allLeads();
    const today = ctx.now.date;
    const fresh = leads.filter(l => (l.status === 'tolov-yopildi' || data.isPartialInProgress(l))
        && data.leadRankingDateKey(l) === today);
    if (!fresh.length) return 0;

    const admins = await ident.recipientsByRole(['admin', 'rop']);
    const employees = await ident.listBotUsers();
    const byEmployee = new Map(employees.map(u => [u.employee_id, u]));
    let count = 0;

    for (const lead of fresh) {
        const amount = data.leadAmount(lead);
        const key = `${lead.id}:${lead.status}:${Math.round(amount)}`;
        if (!await ident.rememberSent('payment', key, 0)) continue;
        const manager = byEmployee.get(lead.managerId);
        const direction = lead.englishDirection?.direction || '';
        const langLabel = leadLangLabel(lead.language);

        if (ctx.settings.notify.paymentCreated) {
            const text = [
                manager ? `👤 <b>${tg.escapeHtml(manager.name || '')}</b>` : '',
                lead.status === 'tolov-yopildi' ? '💰 <b>Yangi to\'lov qabul qilindi</b>' : '💵 <b>Qisman to\'lov tushdi</b>',
                `Mijoz: <b>${tg.escapeHtml(lead.name || '—')}</b>`,
                `Summa: <b>${data.money(amount)}</b>`,
                `Yo'nalish: ${tg.escapeHtml(langLabel)}${direction ? ` · ${tg.escapeHtml(direction)}` : ''}`,
            ].filter(Boolean).join('\n');
            for (const admin of admins) {
                if (await sendTo(admin, text)) count += 1;
            }
        }

        if (ctx.settings.notify.salesWin && ctx.settings.salesGroupChatId && lead.status === 'tolov-yopildi') {
            const text = [
                '🎉 <b>Ajoyib sotuv!</b>',
                '',
                manager ? `Bizning sotuv menejerimiz <b>${tg.escapeHtml(manager.name || '')}</b> navbatdagi shartnomani imzoladi!` : 'Navbatdagi shartnoma imzolandi!',
                `💰 Kurs: ${tg.escapeHtml(direction || langLabel || '—')} | Summa: <b>${data.money(amount)}</b>`,
                '',
                'Barakalla! Shu tempda davom etamiz! 🚀',
            ].join('\n');
            if (await sendToChat(ctx.settings.salesGroupChatId, text)) count += 1;
        }
    }
    return count;
}

// Kunlik katta hisobot (to'liq tarkibi keyingi bosqichda kengayadi)
async function jobDailyReport(ctx) {
    if (!ctx.settings.notify.dailyReport || !isDue(ctx.now.minutes, ctx.settings.dailyReportAt, 60)) return 0;
    let text;
    try { text = await handlers.adminReportText(); } catch { return 0; }
    let count = 0;
    for (const user of await ident.recipientsByRole(['admin'])) {
        if (await sendOnce('daily-report', `${ctx.now.date}:${user.telegram_id}`, user, text)) count += 1;
    }
    return count;
}

// Kun yakunida guruhlarga: umumiy guruhga qisqacha natija, sotuv guruhiga menejerlar reytingi.
// Ikkalasi ham standart holatda o'chiq — «Bot sozlamalari»dan yoqiladi.
async function jobDailyGroups(ctx) {
    if (!isDue(ctx.now.minutes, ctx.settings.dailyReportAt, 60)) return 0;
    let count = 0;
    const posts = [
        ['groupDailySummary', ctx.settings.mainGroupChatId, 'group-daily', handlers.groupDailySummaryText],
        ['groupSalesSummary', ctx.settings.salesGroupChatId, 'group-sales', handlers.salesDailySummaryText],
    ];
    for (const [flag, chatId, kind, build] of posts) {
        if (!ctx.settings.notify[flag] || !chatId) continue;
        try {
            const text = await build();
            if (await sendOnceToChat(kind, ctx.now.date, chatId, text)) count += 1;
        } catch (err) {
            console.error(`[bot] «${kind}» xabari:`, err.message);
        }
    }
    return count;
}

// Umumiy guruhga kunlik motivatsion xabar
async function jobGroupMotivation(ctx) {
    if (!ctx.settings.notify.groupMotivation || !ctx.settings.mainGroupChatId) return 0;
    if (!isDue(ctx.now.minutes, ctx.settings.groupMotivationAt)) return 0;
    const text = `☀️ <b>Xayrli tong, jamoa!</b>\n\n${MOTIVATION[new Date(ctx.now.date).getDate() % MOTIVATION.length]}`;
    return await sendOnceToChat('group-motivation', ctx.now.date, ctx.settings.mainGroupChatId, text) ? 1 : 0;
}

// Yordamchi ustoz: yangi yozilish / bekor qilish (har biri bir marta) va mashg'ulotdan oldin eslatma
async function jobAssistantSessions(ctx) {
    if (!ctx.settings.notify.assistantSessions) return 0;
    const assistants = await ident.recipientsByRole(['assistant']);
    if (!assistants.length) return 0;
    const assist = require('./assistantSessions');
    const byId = new Map(assistants.filter(u => u.employee_id).map(u => [String(u.employee_id), u]));
    const end = new Date(`${ctx.now.date}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + assist.BOOK_AHEAD_DAYS);
    let list;
    try { list = await assist.listBookings({ from: ctx.now.date, to: end.toISOString().slice(0, 10) }); } catch { return 0; }
    const day = d => (d === ctx.now.date ? 'bugun' : d.split('-').reverse().join('.'));
    let count = 0;
    for (const b of list) {
        const user = byId.get(String(b.assistantId));
        if (!user) continue;
        const who = tg.escapeHtml(b.studentName || "O'quvchi");
        if (b.status === 'booked') {
            const text = ["🆕 <b>Sizga yangi o'quvchi yozildi</b>", '',
                `O'quvchi: <b>${who}</b>${b.studentPhone ? ` · ${tg.escapeHtml(b.studentPhone)}` : ''}`,
                `Vaqt: <b>${day(b.date)}, ${b.start}–${b.end}</b>`,
                ...(b.topic ? [`Mavzu: ${tg.escapeHtml(b.topic)}`] : []),
                '', 'Mavzuga oldindan tayyorlanib keling.'].join('\n');
            if (await sendOnce('assist-booked', String(b.id), user, text)) count += 1;
            const start = hhmmToMinutes(b.start);
            if (b.date === ctx.now.date && start !== null && ctx.now.minutes >= start - 15 && ctx.now.minutes < start) {
                const soon = [`⏰ <b>Mashg'ulotga ${Math.max(0, start - ctx.now.minutes)} daqiqa qoldi</b>`, '',
                    `O'quvchi: <b>${who}</b> · ${b.start}–${b.end}`, b.topic ? `Mavzu: ${tg.escapeHtml(b.topic)}` : '']
                    .filter(Boolean).join('\n');
                if (await sendOnce('assist-soon', String(b.id), user, soon)) count += 1;
            }
        } else if (b.status === 'cancelled') {
            // Faqat oldin «yozildi» xabari borgan bo'lsa — bekor qilingani haqida ham aytiladi
            if (!await ident.wasSent('assist-booked', String(b.id))) continue;
            const text = ["🚫 <b>Mashg'ulot bekor qilindi</b>", '',
                `O'quvchi: <b>${who}</b>`, `Vaqt: ${day(b.date)}, ${b.start}–${b.end}`, '', "Bu vaqt yana bo'sh — boshqa o'quvchi yozilishi mumkin."].join('\n');
            if (await sendOnce('assist-cancelled', String(b.id), user, text)) count += 1;
        }
    }
    return count;
}


// 8-bosqich: oyning oxirgi kunidan 1–2 kun oldin boshqaruvchiga hisoblagich rasmlari eslatmasi (enabled ga bo'ysunadi)
async function jobKommunalReminder(ctx) {
    const kom = require('./kommunalV2');
    if (ctx.now.minutes < 10 * 60) return 0;
    const all = await kom.readingsAll(pool);
    const st = kom.lockState(ctx.now, all, '');
    if (!st.remind) return 0;
    const month = ctx.now.date.slice(0, 7);
    const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const deadline = `${kom.lastDay(month)}-${MON[Number(month.slice(5)) - 1]}`;
    const { rows } = await pool.query(`SELECT b.* FROM bot_users b JOIN users u ON u.id = b.user_id WHERE u.role = 'boshqaruvchi' AND b.active AND NOT b.blocked`);
    let count = 0;
    for (const user of rows) if (await sendOnce('kommunal', `${ctx.now.date}:${user.telegram_id}`, user, kom.reminderText(deadline))) count += 1;
    return count;
}

const JOBS = [
    ['assistant-sessions', jobAssistantSessions],
    ['workday-start', jobWorkdayStart],
    ['workday-end', jobWorkdayEnd],
    ['lessons', jobLessons],
    ['lead-reminders', jobLeadReminders],
    // Menejer o'zi qo'ygan lid eslatmasi — vaqti kelganda (har daqiqa)
    ['lead-followups', () => require('./leadFollowups').run({ sendOnce, recipient: ident.recipientByEmployeeId, escapeHtml: tg.escapeHtml })],
    ['pre-work', jobPreWork],
    ['late', jobLateArrivals],
    ['manual-penalties', jobManualPenalties],
    ['payments', jobPayments],
    ['daily-report', jobDailyReport],
    ['daily-groups', jobDailyGroups],
    ['group-motivation', jobGroupMotivation],
    ['kommunal-reminder', jobKommunalReminder],
    ['study-groups', ctx => require('./botStudyGroups').run(ctx)],
    ['team-vibes', ctx => require('./botTeamVibes').run(ctx)],
    ['team-ops', ctx => require('./botTeamOps').run(ctx)],
    ['student-msgs', ctx => require('./botStudentMsgs').run(ctx)],
    ['live-feed', ctx => require('./botLiveFeed').run(ctx)],
    ['staff-groups', ctx => require('./staffGroups').run(ctx)],
    ['morning-calls', ctx => require('./botMorningCalls').run(ctx)],
    ['att-report', ctx => require('./botAttReport').run(ctx)],
    ['sales-checklist', ctx => require('./botSalesChecklist').run(ctx)],
];

// Markaz dam olish kunlari (services/holidays.js) yuborilmaydigan ishlar: dars, davomat, ish kuni va lid eslatmalari
const HOLIDAY_OFF = new Set(['workday-start', 'workday-end', 'lessons', 'lead-reminders', 'pre-work', 'late', 'daily-groups', 'group-motivation',
    'team-vibes', 'morning-calls', 'att-report', 'sales-checklist']);

// Bitta tsikl. `options.now` — sinov uchun ({date, minutes}); `options.only` — bitta ish nomi.
async function runTick(options = {}) {
    if (state.running) return { skipped: true, reason: 'busy' };
    const settings = await getBotSettings();
    if (!settings.enabled && !options.force) return { skipped: true, reason: 'disabled' };
    if (!tg.isConfigured()) return { skipped: true, reason: 'not_configured' };
    state.running = true;
    const now = options.now || davomat.localNow();
    const ctx = { settings, now };
    const actions = [];
    const holiday = require('./holidays').isHoliday(now.date);
    try {
        for (const [name, job] of JOBS) {
            if (options.only && options.only !== name) continue;
            if (holiday && HOLIDAY_OFF.has(name)) continue;
            try {
                const sent = await job(ctx);
                if (sent) actions.push({ job: name, sent });
            } catch (err) {
                console.error(`[bot] «${name}» ishida xato:`, err.message);
                actions.push({ job: name, error: err.message });
            }
        }
        state.lastTickAt = new Date().toISOString();
        state.lastError = null;
        state.lastActions = actions;
        return { ok: true, at: state.lastTickAt, date: now.date, minutes: now.minutes, actions };
    } catch (err) {
        state.lastError = { at: new Date().toISOString(), message: err.message };
        return { ok: false, error: err.message };
    } finally {
        state.running = false;
    }
}

let cleanupDay = '';
function start() {
    if (state.timer) return;
    if (!tg.isConfigured()) return;
    setTimeout(() => require('./metaSheetLeads').renumberOnce().catch(err => console.error('[metaSheetLeads] raqam:', err.message)), 15000);
    state.timer = setInterval(() => {
        runTick().catch(err => console.error('[bot] rejalashtiruvchi xatosi:', err.message));
        require('./metaSheetLeads').dailySummary().catch(err => console.error('[metaSheetLeads] yakun:', err.message));
        if (!require('./holidays').isHoliday(davomat.localNow().date)) require('./metaSheetLeads').remindUntaken().catch(err => console.error('[metaSheetLeads] eslatma:', err.message));
        const today = davomat.localNow().date;
        if (cleanupDay !== today) {
            cleanupDay = today;
            state.sentToday = 0;
            ident.cleanupSent().catch(() => {});
        }
    }, 60 * 1000);
    if (state.timer.unref) state.timer.unref();
    console.log('[bot] avtomatik xabarlar rejalashtiruvchisi yoqildi (har daqiqa tekshiradi)');
}

function getSchedulerStatus() {
    return {
        running: state.running,
        lastTickAt: state.lastTickAt,
        lastError: state.lastError,
        sentToday: state.sentToday,
        lastActions: state.lastActions,
        jobs: JOBS.map(([name]) => name),
    };
}

module.exports = {
    preWorkText,
    MOTIVATION,
    hhmmToMinutes,
    isDue,
    runTick,
    start,
    getSchedulerStatus,
    _jobs: { jobAssistantSessions, jobWorkdayStart, jobWorkdayEnd, jobLessons, jobLeadReminders, jobLateArrivals,
        jobManualPenalties, jobPayments, jobDailyReport, jobGroupMotivation, jobKommunalReminder },
};
