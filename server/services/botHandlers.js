// Telegram bot mantiqi: kelgan yangilanishni (update) o'qiydi va javob qaytaradi.
//
// Kirish: /start → «Raqamni yuborish» → CRM'dan topiladi → roliga qarab menyu.
// Rolni bot emas, CRM belgilaydi (server/services/botIdentity.js) va har murojaatda qayta o'qiladi,
// shuning uchun CRM'da lavozim o'zgarsa menyu ham o'zi o'zgaradi.
//
// Bu fayl faqat SO'ROVGA javob beradi. O'z tashabbusi bilan xabar yuborish (eslatma, hisobot)
// alohida rejalashtiruvchi modulda bo'ladi va sozlamalardagi «enabled» bilan boshqariladi.
// Ma'lumotning o'zi server/services/botData.js dan olinadi (hisob CRM'dagi bilan bir xil).

const linkRequests = require('./botLinkRequests');
const reqChats = require('./botRequiredChats');

// Majburiy kanal/guruhlar uchun shaxs (rol + HR lavozimi)
async function personOf(botUser) {
    if (!botUser) return null;
    if (botUser.kind === 'student') return { kind: 'student', role: 'student', studentId: botUser.student_id || '' };
    if (botUser.user_id) {
        const p = await ident.findPersonByUserId(botUser.user_id).catch(() => null);
        if (p) return p;
    }
    return { kind: botUser.kind, role: botUser.role };
}
async function missingChats(botUser, force = false) {
    try {
        const person = await personOf(botUser);
        return person ? (await reqChats.check(person, botUser.telegram_id, { force })).missing : [];
    } catch (err) {
        console.error('[bot] kanal tekshiruvi:', err.message);
        return [];
    }
}
async function sendChatsPrompt(chatId, botUser, missing) {
    await tg.sendMessage(chatId, reqChats.promptText(missing, botUser.kind === 'student'), { reply_markup: reqChats.promptMarkup(missing) });
}
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const davomat = require('./davomat');
const attendanceQuery = require('./attendanceQuery');
const penalties = require('./penalties');
const salaryPayroll = require('./salaryPayroll').createService({ pool: require('../db').pool });
const leaves = require('./leaveRequests');
const studyGroups = require('./studyGroups');
const parents = require('./studyParents').createService({ pool: require('../db').pool });
const data = require('./botData');
const { leadLangLabel } = require('./leadLangs');

// ── Tugmalar ────────────────────────────────────────────────────────────────
const BTN = {
    // umumiy
    attendance: '⏰ Davomatim',
    myPenalties: '💸 Jarimalarim',
    mySalary: '💵 Mening maoshim',
    leaveRequest: '🌴 Ruxsat so\'rash',
    profile: '👤 Profil',
    help: '❓ Yordam',
    share: '📱 Raqamni yuborish',
    // sotuv menejeri
    mySales: '💼 Sotuvlarim',
    myKpi: '🎯 KPI va bonus',
    myTasks: '📞 Bugungi vazifalar',
    // ROP
    deptToday: "📈 Bo'lim bugun",
    deptManagers: '👥 Menejerlar',
    deptLeads: '🆕 Lidlar oqimi',
    deptAttendance: "⏰ Bo'lim davomati",
    // o'qituvchi
    schedule: '📅 Dars jadvalim',
    lessonAttendance: '✅ Davomat holati',
    // rahbariyat
    report: '📊 Bugungi hisobot',
    cash: '💰 Kassa',
    allAttendance: '👥 Davomat',
    salesDept: "📈 Sotuv bo'limi",
    adminLeads: '🗂 Lidlar',
    adminGroups: '🏫 Guruhlar',
    salesResults: '🏆 Sotuv natijalari',
    // o'quvchi
    myLessons: '📅 Darslarim',
    myPayments: "💳 To'lovlarim",
    myVisits: '📋 Davomatim',
    appPassword: '🔑 Ilova paroli',
    guides: "📚 Qo'llanmalar",
    // qabulxona
    academicToday: "🎓 Akademik bo'lim",
    // yordamchi ustoz
    mySessions: "🗓 Mashg'ulotlarim",
};

const LIVE_LABELS = {
    working: 'Ishda', late: 'Kechikdi', lunch: 'Tushlikda', left: 'Ketgan', absent: 'Kelmadi (sababsiz)',
    'not-arrived': 'Hali kelmagan', 'day-off': 'Dam olish kuni', leave: "Ta'tilda", 'no-data': "Ma'lumot yo'q",
};
const RESULT_LABELS = {
    'on-time': "O'z vaqtida", late: 'Kechikdi', absent: 'Kelmadi (sababsiz)', 'day-off': 'Dam olish kuni',
    leave: "Ta'tilda", 'not-arrived': 'Hali kelmagan', future: '—', 'no-data': "Ma'lumot yo'q",
};
const STATUS_EMOJI = {
    working: '🟢', 'on-time': '🟢', late: '🟡', lunch: '🍽', left: '⚪️', absent: '🔴',
    'not-arrived': '⏳', 'day-off': '🛌', leave: '🌴', 'no-data': '➖', future: '➖',
};
const STAGE_LABELS = {
    'yangi-lidlar': 'Yangi lid', 'boglanishga-urinilmoqda': "Urinilmoqda",
    boglanildi: "Bog'lanildi", 'malumot-berildi': "Bog'lanildi",
    'level-testga-yozildi': 'Tashrifga yozildi', 'testga-yozildi': 'Testga yozildi',
    kelmadi: 'Kelmadi', 'testga-kelmadi': 'Testga kelmadi', 'test-topshirdi': 'Test topshirdi',
    'yonalish-tanlandi': "Yo'nalish tanlandi", 'sinov-darsida': 'Sinov darsida',
    'qaror-jarayonida': 'Qaror jarayonida', 'tolov-kutilyapti': "To'lov kutilyapti",
    'tolov-jarayonida': "To'lov jarayonida", 'tolov-yopildi': "To'lov yopildi",
};

const WELCOME = 'Assalomu alaykum! Bu — <b>Mavriyat CRM</b> boti.\n\n'
    + 'Sizni tanishim uchun telefon raqamingizni yuboring. Pastdagi <b>«📱 Raqamni yuborish»</b> tugmasini bosing '
    + '— raqamingiz CRM bazasidan qidiriladi.';
const HOW_TO_LINK = 'Assalomu alaykum! Bu — <b>Mavriyat CRM</b> boti.\n\n'
    + '<b>Xodim:</b> CRM\'ga kiring — chiqqan oynadagi <b>«Telegram\'da Start bosish»</b> tugmasini bosing yoki QR kodni skanerlang.\n'
    + '<b>O\'quvchi:</b> Mavr ilovasiga kiring — xuddi shunday tugma chiqadi.\n'
    + '<b>Ota-ona:</b> administrator bergan maxsus havolani oching.\n\n'
    + 'Telefon raqam yuborish shart emas.';
const NOT_FOUND = 'Sizning raqamingiz tizimda ro\'yxatga olinmagan. Iltimos, administratorga murojaat qiling.';
const NOT_OWN_CONTACT = 'Iltimos, boshqa odamning emas, <b>o\'z</b> raqamingizni yuboring — «📱 Raqamni yuborish» tugmasi orqali.';
const INACTIVE = 'Sizning hisobingiz CRM\'da faol emas. Administratorga murojaat qiling.';
const NEED_START = HOW_TO_LINK;

// ── Menyular ────────────────────────────────────────────────────────────────
const MENUS = {
    // 2026-12-15 (Abdulloh): rahbariyatga Davomatim / Jarimalarim / Ruxsat so'rash kerak emas — Lidlar, Guruhlar, Sotuv natijalari
    admin: [[BTN.report, BTN.cash], [BTN.allAttendance, BTN.salesDept], [BTN.adminLeads, BTN.adminGroups], [BTN.salesResults, BTN.mySalary], [BTN.profile, BTN.help], [BTN.guides]],
    rop: [[BTN.deptToday, BTN.deptManagers], [BTN.deptLeads, BTN.deptAttendance], [BTN.attendance, BTN.myPenalties], [BTN.mySalary, BTN.leaveRequest], [BTN.profile, BTN.help], [BTN.guides]],
    sales: [[BTN.mySales, BTN.myKpi], [BTN.myTasks, BTN.attendance], [BTN.mySalary, BTN.myPenalties], [BTN.leaveRequest, BTN.profile], [BTN.guides, BTN.help]],
    teacher: [[BTN.schedule, BTN.lessonAttendance], [BTN.attendance, BTN.myPenalties], [BTN.mySalary, BTN.leaveRequest], [BTN.profile, BTN.help], [BTN.guides]],
    assistant: [[BTN.mySessions, BTN.schedule], [BTN.attendance, BTN.myPenalties], [BTN.mySalary, BTN.leaveRequest], [BTN.profile, BTN.help], [BTN.guides]],
    reception: [[BTN.deptToday, BTN.deptLeads], [BTN.academicToday, BTN.cash], [BTN.attendance, BTN.myPenalties], [BTN.mySalary, BTN.leaveRequest], [BTN.profile, BTN.help], [BTN.guides]],
    employee: [[BTN.attendance, BTN.myPenalties], [BTN.mySalary, BTN.leaveRequest], [BTN.profile, BTN.help], [BTN.guides]],
    student: [[BTN.myLessons, BTN.myPayments], [BTN.myVisits, BTN.profile], [BTN.appPassword, BTN.help]],
};

function menuFor(role) {
    const rows = MENUS[role] || MENUS.employee;
    return tg.replyKeyboard(rows.map(row => row.map(text => ({ text }))));
}

function roleGreeting(botUser) {
    const label = ident.BOT_ROLE_LABELS[botUser.role] || 'Foydalanuvchi';
    return `✅ Tanidim: <b>${tg.escapeHtml(botUser.name || 'Xodim')}</b>\nRol: <b>${tg.escapeHtml(label)}</b>`;
}

function helpText(botUser) {
    const rows = MENUS[botUser.role] || MENUS.employee;
    const lines = ['<b>Bot nima qila oladi</b>', ''];
    const about = {
        [BTN.report]: 'bugungi kassa, lidlar, davomat va yangi o\'quvchilar',
        [BTN.cash]: 'bugungi tushum va yo\'nalishlar bo\'yicha bo\'linishi',
        [BTN.allAttendance]: 'bugun kim ishda, kim kechikdi, kim kelmadi',
        [BTN.salesDept]: 'bo\'lim rejasi va menejerlar kesimi',
        [BTN.adminLeads]: "target, organik va promo lidlar kurslar bo'yicha: yangi va biriktirilmaganlar",
        [BTN.adminGroups]: "ochilayotgan va mavjud guruhlar tillar bo'yicha: o'quvchilar soni va ustoz",
        [BTN.salesResults]: "bugun har bir sotuvchi: ishlagan lidlar, darsga yozgani, sotuv, kechikish, CRM faolligi",
        [BTN.deptToday]: 'bo\'limning bugungi sotuvi va oylik reja bajarilishi',
        [BTN.deptManagers]: 'har bir menejer: bugungi sotuv, oylik, ochiq lidlar',
        [BTN.deptLeads]: 'bugun kelgan lidlar, sifatli ulushi, taqsimlanmaganlari',
        [BTN.deptAttendance]: 'sotuv bo\'limi xodimlarining keldi-ketdisi',
        [BTN.mySales]: 'kunlik, haftalik va oylik shaxsiy sotuvingiz',
        [BTN.myKpi]: 'oylik reja bajarilishi va bonuslar',
        [BTN.myTasks]: 'bugun qo\'ng\'iroq qilish kerak bo\'lgan lidlar',
        [BTN.schedule]: 'bugungi va haftalik guruhlaringiz',
        [BTN.lessonAttendance]: 'bugungi davomat belgilandimi',
        [BTN.attendance]: 'shaxsiy keldi-ketdingiz (Face ID) va oylik yakun',
        [BTN.myPenalties]: 'shu oydagi jarimalaringiz va sabablari',
        [BTN.mySalary]: 'joriy maosh hisobingiz va tasdiqlangan vedomost',
        [BTN.leaveRequest]: "ta'til, kasallik yoki shaxsiy sabab uchun kun so'rash",
        [BTN.myLessons]: 'dars kuni, vaqti va ustozingiz',
        [BTN.myPayments]: 'to\'lov holati, qarz va keyingi to\'lov sanasi',
        [BTN.myVisits]: 'shu oydagi darslarga qatnashuvingiz',
        [BTN.appPassword]: 'Mavr ilovasi logini va parolini tiklash',
        [BTN.profile]: 'CRM\'dagi ma\'lumotlaringiz',
        [BTN.mySessions]: "bugungi va keyingi 7 kundagi yordamchi mashg'ulotlaringiz: o'quvchi, vaqt, mavzu",
        [BTN.academicToday]: "bugungi guruh darslari, davomat belgilanishi va yordamchi ustoz mashg'ulotlari",
    };
    for (const row of rows) {
        for (const btn of row) {
            if (about[btn]) lines.push(`• ${btn} — ${about[btn]}`);
        }
    }
    lines.push('', 'Buyruqlar: /start — qayta kirish, /menu — menyu, /help — shu yordam.',
        '', "Ma'lumot noto'g'ri bo'lsa administratorga ayting — bot CRM'dagi ma'lumotni ko'rsatadi.");
    return lines.join('\n');
}

// ── Formatlash ──────────────────────────────────────────────────────────────
function humanDuration(minutes) {
    const m = Math.max(0, Math.round(Number(minutes) || 0));
    if (!m) return '0 daq';
    const h = Math.floor(m / 60);
    return h ? `${h} soat${m % 60 ? ` ${m % 60} daq` : ''}` : `${m} daq`;
}

function formatDate(dateKey) {
    const [y, m, d] = String(dateKey || '').split('-');
    return y ? `${d}.${m}.${y}` : String(dateKey || '');
}

function formatAge(minutes) {
    if (minutes < 60) return `${minutes} daq`;
    if (minutes < 60 * 24) return `${Math.floor(minutes / 60)} soat`;
    return `${Math.floor(minutes / 1440)} kun`;
}

const esc = value => tg.escapeHtml(value ?? '');
const stageLabel = status => STAGE_LABELS[status] || status || '—';

function leadLine(lead, extra = '') {
    const phone = lead.phone ? ` · ${esc(lead.phone)}` : '';
    return `• <b>${esc(lead.name || 'Nomsiz lid')}</b>${phone}${extra ? ` — ${extra}` : ''}`;
}

function profileText(botUser) {
    const lines = [
        `<b>${esc(botUser.name || '—')}</b>`,
        `Rol: ${esc(ident.BOT_ROLE_LABELS[botUser.role] || botUser.role)}`,
        `Telefon: ${esc(botUser.phone || '—')}`,
    ];
    if (botUser.kind === 'employee') lines.push(`CRM xodim ID: <code>${esc(botUser.employee_id || '—')}</code>`);
    if (botUser.kind === 'student') lines.push(`CRM o'quvchi ID: <code>${esc(botUser.student_id || '—')}</code>`);
    lines.push('', `Bog'langan: ${formatDate(String(botUser.linked_at).slice(0, 10))}`);
    return lines.join('\n');
}

// ── Xodim davomati ──────────────────────────────────────────────────────────
// 4-bosqich: xodimning shu oydagi jarimalari (kechikish — avtomatik, qolgani — CRM'dan qo'lda)
async function myPenaltiesText(botUser) {
    if (botUser.kind !== 'employee' || !botUser.employee_id) return "Bu bo'lim faqat xodimlar uchun.";
    const { penalties: list, total, count, month } = await penalties.employeeMonth(botUser.employee_id);
    const active = list.filter(p => p.status === 'active');
    if (!active.length) {
        return `💸 <b>Jarimalar — ${esc(month)}</b>\n\nShu oyda jarimangiz yo'q. Barakalla!`;
    }
    const lines = [`💸 <b>Jarimalar — ${esc(month)}</b>`, '', `Jami: <b>${data.money(total)}</b> (${count} ta)`, ''];
    active.slice(0, 20).forEach(p => {
        const extra = p.kind === 'late' && p.minutes ? ` (${p.minutes} daq)` : '';
        lines.push(`• ${formatDate(p.date)} — <b>${data.money(p.amount)}</b> · ${esc(p.reason)}${extra}`);
        if (p.note) lines.push(`   <i>${esc(p.note)}</i>`);
    });
    if (active.length > 20) lines.push(`<i>…yana ${active.length - 20} ta</i>`);
    const cancelled = list.filter(p => p.status === 'cancelled');
    if (cancelled.length) lines.push('', `<i>Bekor qilingan: ${cancelled.length} ta</i>`);
    lines.push('', "Savol bo'lsa rahbaringizga murojaat qiling.");
    return lines.join('\n');
}

async function mySalaryText(botUser) {
    if (botUser.kind !== 'employee' || !botUser.employee_id) return "Bu bo‘lim faqat tasdiqlangan xodimlar uchun.";
    const today = penalties.todayTashkent();
    const result = await salaryPayroll.botMine(botUser.employee_id, `${today.slice(0, 7)}-01`, today);
    if (result.hidden) return `💵 <b>Mening maoshim</b>\n\n${esc(result.employee.name)} · ${today.slice(0, 7)}\nTez orada.`;
    if (!result.totals || result.issues.length)
        return `💵 <b>Mening maoshim</b>\n\n${esc(result.employee.name)} · ${today.slice(0, 7)}\nHisoblash uchun stavka yoki dalillar tekshirilishi kerak. Batafsil ma’lumot CRM shaxsiy kabinetingizda.`;
    const t = result.totals;
    const lines = [`📊 <b>Joriy maosh hisobotingiz</b>`, '',
        `👤 Xodim: <b>${esc(result.employee.name)}</b>`,
        `🗓 Davr: ${result.period.start} — ${result.period.end}`,
        `Holat: ${result.status === 'paid' ? 'To‘langan' : result.status === 'approved' ? 'Tasdiqlangan' : 'Kutilmoqda'}`,
        '', `💵 Asosiy fiksa: ${data.money(t.fixed)}`,
        `🎯 Yangi o‘quvchilar KPI: ${data.money(t.newKpi)}`,
        `🔄 Eski o‘quvchilar KPI: ${data.money(t.oldKpi)}`,
        `👩‍🏫 Dars/o‘quvchi haqi: ${data.money(t.teacher)}`,
        `🎁 Bonuslar: ${data.money(t.bonus)}`,
        `⚠️ Jarimalar: −${data.money(t.penalty)}`,
        `↩️ Jarima qaytimi: ${data.money(t.penaltyReversal || 0)}`,
        `💳 Avanslar: −${data.money(t.advance)}`, '',
        `💰 <b>Jami hisoblangan: ${data.money(t.total)}</b>`];
    const detail = result.items.filter(item => item.kind === 'penalty').slice(0, 10);
    if (detail.length) lines.push('', '<b>Jarimalar:</b>', ...detail.map(item =>
        `• ${formatDate(item.sourceDate)} ${esc(item.detail?.reason || 'Jarima')}: −${data.money(-item.amount)}`));
    lines.push('', 'Batafsil ma’lumot CRM shaxsiy kabinetida.');
    return lines.join('\n');
}

async function attendanceText(botUser) {
    if (botUser.kind !== 'employee' || !botUser.employee_id) return "Bu bo'lim faqat xodimlar uchun.";
    if (!(await davomat.isActive())) return davomat.NOT_ACTIVE_TEXT;
    const today = davomat.localNow().date;
    const day = await attendanceQuery.employeeDay(botUser.employee_id, today);
    if (!day) return "CRM'da sizning xodim yozuvingiz topilmadi. Administratorga murojaat qiling.";
    if (day.employee.faceState !== 'approved') {
        return day.employee.faceState === 'pending'
            ? 'Yuz namunangiz rahbariyat tasdig\'ini kutmoqda. Tasdiqlangach davomatni telefoningizda mavriyat.uz/davomat sahifasida belgilaysiz.'
            : 'Yuz namunangiz hali yo\'q — telefoningizda mavriyat.uz/davomat sahifasini oching va yuzingizni ro\'yxatdan o\'tkazing.';
    }

    const s = day.summary;
    const monthStart = `${today.slice(0, 7)}-01`;
    const month = await attendanceQuery.employeeRange(botUser.employee_id, monthStart, today);
    const totals = (month?.days || []).reduce((acc, d) => {
        acc.worked += d.workedMinutes || 0;
        acc.late += d.lateMinutes || 0;
        if (d.result === 'late') acc.lateDays += 1;
        if (d.result === 'on-time') acc.onTimeDays += 1;
        if (d.result === 'absent') acc.absentDays += 1;
        return acc;
    }, { worked: 0, late: 0, lateDays: 0, onTimeDays: 0, absentDays: 0 });

    const lines = [
        `<b>Bugun — ${formatDate(today)}</b>`,
        `${STATUS_EMOJI[s.liveStatus] || ''} Holat: <b>${esc(LIVE_LABELS[s.liveStatus] || s.liveStatus)}</b>`,
        `Ish grafigi: ${(s.schedule || day.employee.schedule).start}–${(s.schedule || day.employee.schedule).end}`,
        `Kelgan: ${s.firstIn || '—'}   Ketgan: ${s.lastOut || '—'}`,
    ];
    if (s.lateMinutes) lines.push(`Kechikish: <b>${s.lateMinutes} daqiqa</b>`);
    if (s.lunchMinutes) lines.push(`Tushlik: ${humanDuration(s.lunchMinutes)}${s.lunchOverMinutes ? ` (me'yordan ${s.lunchOverMinutes} daq ortiq)` : ''}`);
    if (s.workedMinutes) lines.push(`Ishlangan: ${humanDuration(s.workedMinutes)}`);

    lines.push('', `<b>Shu oy (${formatDate(monthStart)} – ${formatDate(today)})</b>`,
        `Ishlangan: ${humanDuration(totals.worked)}`,
        `O'z vaqtida: ${totals.onTimeDays} kun · Kechikkan: ${totals.lateDays} kun · Kelmagan: ${totals.absentDays} kun`);
    if (totals.late) lines.push(`Jami kechikish: <b>${totals.late} daqiqa</b>`);
    return lines.join('\n');
}

// ── Sotuv menejeri ──────────────────────────────────────────────────────────
async function salesText(botUser) {
    const st = await data.salesStats(botUser.employee_id);
    const lines = [
        `<b>Sotuvlaringiz — ${formatDate(data.todayKey())}</b>`,
        '',
        `Bugun: <b>${data.money(st.today.sum)}</b> · ${st.today.deals} bitim`,
        `Hafta: <b>${data.money(st.week.sum)}</b> · ${st.week.deals} bitim`,
        `Oy: <b>${data.money(st.month.sum)}</b> · ${st.month.deals} bitim`,
    ];
    if (st.plan.amount) {
        lines.push('', `Oylik reja: ${data.money(st.plan.amount)}`,
            `Bajarildi: <b>${st.percent}%</b> · qoldi ${data.money(Math.max(0, st.plan.amount - st.month.sum))}`);
    } else {
        lines.push('', `Kunlik me'yor: ${data.money(st.targets.daily)}`);
    }
    if (st.dailyBonus) lines.push('', `${st.dailyBonus.icon} Bugungi bonus: <b>${esc(st.dailyBonus.label)}</b>`);
    else if (st.nextDailyBonus) lines.push('', `${st.nextDailyBonus.icon} «${esc(st.nextDailyBonus.label)}» bonusiga ${data.money(st.nextDailyBonus.threshold - st.today.sum)} qoldi`);
    return lines.join('\n');
}

async function kpiText(botUser) {
    const st = await data.salesStats(botUser.employee_id);
    const lines = [`<b>KPI va bonuslar — ${esc(st.plan.month)}</b>`, ''];
    if (st.plan.amount) {
        const bar = Math.max(0, Math.min(10, Math.round((st.month.sum / st.plan.amount) * 10)));
        lines.push(`Reja: ${data.money(st.plan.amount)}${st.plan.deals ? ` · ${st.plan.deals} bitim` : ''}`,
            `Fakt: ${data.money(st.month.sum)} · ${st.month.deals} bitim`,
            `${'▰'.repeat(bar)}${'▱'.repeat(10 - bar)} <b>${st.percent}%</b>`);
        if (st.plan.carriedOverFrom) lines.push(`<i>Reja ${esc(st.plan.carriedOverFrom)} oyidan ko'chirilgan</i>`);
    } else {
        lines.push(`Sizga individual reja belgilanmagan. Umumiy me'yor: ${data.money(st.targets.monthly)}`,
            `Fakt: ${data.money(st.month.sum)} · ${st.month.deals} bitim`);
    }
    lines.push('', '<b>Kunlik bonuslar</b>');
    for (const b of data.DAILY_BONUSES) {
        lines.push(`${st.today.sum >= b.threshold ? '✅' : '▫️'} ${b.icon} ${esc(b.label)} — ${data.shortMoney(b.threshold)}`);
    }
    lines.push('', '<b>Oylik mukofotlar</b>');
    for (const b of data.MONTHLY_BONUSES) {
        lines.push(`${st.month.sum >= b.threshold ? '✅' : '▫️'} ${b.icon} ${esc(b.label)} — ${data.shortMoney(b.threshold)}`);
    }
    return lines.join('\n');
}

async function tasksText(botUser) {
    const t = await data.salesTasks(botUser.employee_id);
    const lines = [`<b>Bugungi vazifalar — ${formatDate(data.todayKey())}</b>`, ''];
    if (!t.total) return lines.concat('Sizda ochiq lid yo\'q.').join('\n');

    if (t.fresh.length) {
        lines.push(`🚨 <b>Yangi lidlar (${t.fresh.length})</b> — darhol qo'ng'iroq qiling`);
        for (const x of t.fresh.slice(0, 7)) lines.push(leadLine(x.lead, `${formatAge(x.mins)} oldin`));
        if (t.fresh.length > 7) lines.push(`<i>…yana ${t.fresh.length - 7} ta</i>`);
        lines.push('');
    }
    if (t.overdue.length) {
        lines.push(`⏳ <b>Kechiktirilgan (${t.overdue.length})</b> — bosqichda uzoq turibdi`);
        for (const x of t.overdue.slice(0, 7)) lines.push(leadLine(x.lead, `${esc(stageLabel(x.lead.status))}, ${formatAge(x.mins)}`));
        if (t.overdue.length > 7) lines.push(`<i>…yana ${t.overdue.length - 7} ta</i>`);
        lines.push('');
    }
    if (t.trials.length) {
        lines.push(`🎓 <b>Bugun sinov darsi (${t.trials.length})</b>`);
        for (const x of t.trials.slice(0, 7)) lines.push(leadLine(x.lead));
        lines.push('');
    }
    if (t.payments.length) {
        lines.push(`💳 <b>To'lov muddati keldi (${t.payments.length})</b>`);
        for (const x of t.payments.slice(0, 7)) lines.push(leadLine(x.lead, `muddat ${formatDate(x.dueKey)}`));
        lines.push('');
    }
    if (lines.length <= 2) lines.push("Bugun shoshilinch vazifa yo'q — barcha lidlar o'z vaqtida ishlangan. 👍");
    lines.push(`<i>Jami ochiq lidlar: ${t.total} ta</i>`);
    return lines.join('\n');
}

// ── ROP ─────────────────────────────────────────────────────────────────────
async function deptTodayText() {
    const o = await data.ropOverview();
    const active = o.managers.filter(m => m.today.sum > 0).length;
    const lines = [
        `<b>Sotuv bo'limi — ${formatDate(data.todayKey())}</b>`,
        '',
        `Bugungi sotuv: <b>${data.money(o.today.sum)}</b> · ${o.today.deals} bitim`,
        `Oylik: <b>${data.money(o.month.sum)}</b> · ${o.month.deals} bitim`,
        `Reja: ${data.money(o.planAmount)} · bajarildi <b>${o.percent ?? 0}%</b>`,
        '',
        `Bugun sotuv qilgan menejerlar: ${active} / ${o.managers.length}`,
        `Bugun kelgan lidlar: ${o.flow.total} ta${o.flow.qualityPercent !== null ? ` · sifatli ${o.flow.qualityPercent}%` : ''}`,
    ];
    if (o.flow.unassigned) lines.push(`⚠️ Menejerga biriktirilmagan: <b>${o.flow.unassigned} ta</b>`);
    return lines.join('\n');
}

async function deptManagersText() {
    const o = await data.ropOverview();
    if (!o.managers.length) return "CRM'da sotuv menejerlari yo'q.";
    const lines = [`<b>Menejerlar — ${formatDate(data.todayKey())}</b>`, ''];
    for (const m of o.managers) {
        lines.push(`<b>${esc(m.name)}</b>`,
            `   bugun ${data.money(m.today.sum)} · ${m.today.deals} bitim`,
            `   oylik ${data.money(m.month.sum)} · ochiq lidlar ${m.open} ta`);
    }
    return lines.join('\n');
}

// Qabulxona: markazning bugungi akademik holati (hamma guruhlar)
async function academicTodayText() {
    const a = await data.academicToday();
    const lines = [`<b>Akademik bo'lim — ${formatDate(a.date)}</b>`, ''];
    if (!a.groups.length) lines.push("Bugun guruh darsi yo'q.");
    else {
        lines.push(`<b>Bugungi guruhlar: ${a.groups.length} ta</b>`);
        for (const g of a.groups) {
            const mark = g.marked >= g.members && g.members ? '✅' : g.marked ? '🟡' : '⏳';
            lines.push(`${mark} <b>${esc(g.name)}</b> ${esc(g.timeStart || '')}${g.teacher ? ` · ${esc(g.teacher)}` : ''} — davomat ${g.marked}/${g.members}`);
        }
    }
    const b = a.assistant;
    lines.push('', "<b>Yordamchi ustoz mashg'ulotlari</b>",
        b.total ? `Bugun: ${b.total} ta · o'tdi ${b.done} · kelmadi ${b.missed} · kutilmoqda ${b.booked}` : "Bugun yozilgan o'quvchi yo'q.");
    return lines.join('\n');
}

async function deptLeadsText() {
    const o = await data.ropOverview();
    const f = o.flow;
    const lines = [
        `<b>Lidlar oqimi — ${formatDate(data.todayKey())}</b>`,
        '',
        `Bugun kelgan: <b>${f.total} ta</b>`,
        `Sifatli: ${f.quality} ta${f.qualityPercent !== null ? ` (${f.qualityPercent}%)` : ''}`,
        `Biriktirilmagan: ${f.unassigned} ta`,
        '',
        '<b>Yo\'nalishlar bo\'yicha</b>',
    ];
    // 4-vazifa: yo'nalishlar ko'p — faqat bugun lid kelganlari ko'rsatiladi
    const withLeads = f.byLang.filter(l => l.count > 0);
    for (const l of withLeads) lines.push(`• ${leadLangLabel(l.lang)}: ${l.count} ta`);
    if (!withLeads.length) lines.push("• Bugun lid kelmagan");
    return lines.join('\n');
}

function attendanceListText(title, rows) {
    const lines = [`<b>${title}</b>`, ''];
    const order = ['late', 'working', 'lunch', 'left', 'not-arrived', 'absent', 'leave', 'day-off', 'no-data'];
    const sorted = [...rows].sort((a, b) => order.indexOf(a.summary.liveStatus) - order.indexOf(b.summary.liveStatus));
    for (const r of sorted) {
        const s = r.summary;
        const extra = s.lateMinutes ? ` (+${s.lateMinutes} daq)` : '';
        const times = s.firstIn ? ` · ${s.firstIn}${s.lastOut ? `–${s.lastOut}` : ''}` : '';
        lines.push(`${STATUS_EMOJI[s.liveStatus] || '•'} <b>${esc(r.employee.name)}</b> — ${esc(LIVE_LABELS[s.liveStatus] || s.liveStatus)}${extra}${times}`);
    }
    if (rows.length === 0) lines.push("Ma'lumot yo'q.");
    return lines.join('\n');
}

async function deptAttendanceText() {
    if (!(await davomat.isActive())) return davomat.NOT_ACTIVE_TEXT;
    const a = await data.attendanceToday('sales');
    const head = `Sotuv bo'limi davomati — ${formatDate(a.date)}`;
    const board = a.board;
    return `${attendanceListText(head, a.rows)}\n\n<i>Ishda ${board.working}/${board.total} · kechikkan ${board.late} · kelmagan ${board.absent}</i>`;
}

// ── O'qituvchi ──────────────────────────────────────────────────────────────
async function scheduleText(botUser) {
    const day = await data.teacherDay(botUser.employee_id);
    const lines = [`<b>Dars jadvali — ${day.weekday}, ${formatDate(day.date)}</b>`, ''];
    if (!day.groups.length && !day.students.length) {
        return "Sizga hali guruh yoki o'quvchi biriktirilmagan. Akademik bo'lim «Ingliz tili guruhlari» yoki «PMT guruhlari» sahifasida biriktiradi.";
    }
    if (day.todayGroups.length) {
        lines.push('<b>Bugungi guruhlar</b>');
        for (const g of day.todayGroups) lines.push(`• <b>${esc(g.name)}</b> ${esc(g.timeStart || '')}–${esc(g.timeEnd || '')} · ${esc(g.kind)}`);
    } else {
        lines.push("Bugun guruh darsi yo'q.");
    }
    if (day.personal.length) {
        lines.push('', '<b>Bugungi shaxsiy darslar</b>');
        for (const s of day.personal) lines.push(`• ${esc(s.name)} — ${esc(s.lesson_time)}${s.group_name ? ` (${esc(s.group_name)})` : ''}`);
    }
    if (day.groups.length) {
        lines.push('', '<b>Haftalik guruhlaringiz</b>');
        for (const g of day.groups) lines.push(`• ${esc(g.name)} — ${data.groupDaysText(g.days)} · ${esc(g.timeStart || '')}–${esc(g.timeEnd || '')}`);
    }
    lines.push('', `<i>Jami o'quvchilaringiz: ${day.students.length} ta</i>`);
    return lines.join('\n');
}

// Yordamchi ustoz: bugungi va keyingi 7 kundagi mashg'ulotlari
const SESSION_STATUS = { booked: '🕒 Kutilmoqda', done: "✅ O'tdi", missed: '🔴 Kelmadi', cancelled: '🚫 Bekor' };
async function assistantSessionsText(botUser) {
    if (!botUser.employee_id) return "Bu bo'lim faqat yordamchi ustozlar uchun.";
    const assist = require('./assistantSessions');
    const today = penalties.todayTashkent();
    const end = new Date(`${today}T00:00:00Z`);
    end.setUTCDate(end.getUTCDate() + 7);
    const list = (await assist.listBookings({ assistantId: botUser.employee_id, from: today, to: end.toISOString().slice(0, 10) }))
        .filter(b => b.status !== 'cancelled');
    const lines = [`🗓 <b>Mashg'ulotlarim</b> (${assist.SESSION_MINUTES} daqiqadan)`, ''];
    if (!list.length) {
        lines.push("Keyingi 7 kunda hali hech kim yozilmagan.", '',
            "Bo'sh vaqtlaringizni CRM → «Yordamchi mashg'ulotlari» bo'limida belgilang — o'quvchilar ilovadan yoziladi.");
        return lines.join('\n');
    }
    let day = '';
    for (const b of list) {
        if (b.date !== day) {
            day = b.date;
            lines.push(`${lines.length > 2 ? '\n' : ''}<b>${b.date === today ? 'Bugun' : formatDate(b.date)}</b>`);
        }
        lines.push(`• ${esc(b.start)}–${esc(b.end)} — <b>${esc(b.studentName || "O'quvchi")}</b> · ${SESSION_STATUS[b.status] || esc(b.status)}`
            + (b.topic ? `\n   Mavzu: ${esc(b.topic)}` : ''));
    }
    lines.push('', "Mashg'ulotdan keyin CRM'da «O'tdi» yoki «Kelmadi» deb belgilang.");
    return lines.join('\n');
}

async function lessonAttendanceText(botUser) {
    const day = await data.teacherDay(botUser.employee_id);
    if (!day.students.length) return "Sizga hali o'quvchi biriktirilmagan.";
    const { marked, total } = day.marked;
    const lines = [`<b>Davomat holati — ${formatDate(day.date)}</b>`, ''];
    if (!day.todayGroups.length && !day.personal.length) {
        lines.push("Bugun darsingiz yo'q, davomat ham talab qilinmaydi.");
    } else if (marked >= total) {
        lines.push(`✅ Bugungi davomat to'liq belgilangan (${marked}/${total} o'quvchi).`);
    } else {
        lines.push(`⚠️ Bugungi davomat hali belgilanmagan: <b>${marked}/${total}</b> o'quvchi.`,
            '', "CRM → «Ustozlar kabineti» → «Davomat» bo'limida belgilang.");
    }
    lines.push('', `<i>Shu oy: ${esc(data.monthKeyOf(day.date))}</i>`);
    return lines.join('\n');
}

// ── Rahbariyat ──────────────────────────────────────────────────────────────
// 2-vazifa, 7-bosqich: kunlik yakunning to'liq tarkibi.
// Bitta manba — shu yerda yig'iladi: kassa (sotuv + guruh to'lovlari + usullar), lidlar, sotuv bo'limi,
// o'quv jarayoni (darslar, davomat, qarzdorlar), xodimlar (davomat, jarima, ruxsat) va ertangi kun.
// Xato bergan bo'lim hisobotni buzmaydi — o'sha qism tushib qoladi.
async function dailyDigest() {
    const [base, rop, study, fines, leaveDay] = await Promise.all([
        data.adminToday(),
        data.ropOverview().catch(() => null),
        studyGroups.dailySummary().catch(err => { console.warn('[yakun] guruhlar:', err.message); return null; }),
        penalties.dayTotals().catch(() => null),
        leaves.daySummary().catch(() => null),
    ]);
    return { base, rop, study, fines, leaveDay };
}

function digestCashLines(d) {
    const sales = d.base.cash;
    const study = d.study?.payments;
    const lines = [
        '<b>💰 Kassa</b>',
        `Sotuv qaydi: <b>${data.money(sales.sum)}</b> · ${sales.deals} bitim${sales.partial ? ` · ${sales.partial} qisman` : ''}`,
    ];
    if (study) {
        lines.push(`Guruh — Qabul qilingan: <b>${data.money(study.grossReceived)}</b> · ${study.count} ta`);
        lines.push(`Qaytarilgan: <b>${data.money(study.refunded)}</b> · ${study.refundCount} ta`);
        lines.push(`Guruh sof: <b>${data.money(study.net)}</b>`);
        lines.push('<i>Sotuv raqami lid holatidan olingan, kassa tranzaksiyasi emas; manbalar takrorlanishi mumkin. Umumiy jami hisoblanmadi.</i>');
    }
    if (sales.byMethod?.length) {
        lines.push(`Usullar: ${sales.byMethod.map(m => `${esc(m.label)} ${data.shortMoney(m.sum)}`).join(' · ')}`);
    }
    const dirs = Object.entries(sales.byDirection || {}).sort((a, b) => b[1] - a[1]).slice(0, 4);
    if (dirs.length) lines.push(`Yo'nalishlar: ${dirs.map(([name, sum]) => `${esc(name)} ${data.shortMoney(sum)}`).join(' · ')}`);
    if (d.rop) {
        lines.push(`Oylik reja: <b>${d.rop.percent ?? 0}%</b> (${data.shortMoney(d.rop.month.sum)} / ${data.shortMoney(d.rop.planAmount)})`);
    }
    return lines;
}

function digestLeadLines(d) {
    const l = d.base.leads;
    const lines = [
        '<b>🆕 Lidlar</b>',
        `Kelgan: ${l.total} ta${l.qualityPercent !== null ? ` · sifatli ${l.quality} ta (${l.qualityPercent}%)` : ''}`,
    ];
    if (l.unassigned) lines.push(`⚠️ Biriktirilmagan: <b>${l.unassigned} ta</b>`);
    return lines;
}

function digestSalesLines(d) {
    if (!d.rop) return [];
    const top = d.rop.managers.filter(m => m.today.sum > 0).slice(0, 5);
    const lines = ['<b>💼 Sotuv bo\'limi</b>', `Bugun: <b>${data.money(d.rop.today.sum)}</b> · ${d.rop.today.deals} bitim`];
    if (top.length) {
        for (const m of top) lines.push(`• ${esc(m.name)}: ${data.money(m.today.sum)} (${m.today.deals})`);
    } else {
        lines.push("Bugun yopilgan bitim yo'q.");
    }
    const idle = d.rop.managers.filter(m => m.today.sum === 0).length;
    if (idle) lines.push(`Bugun sotuvsiz menejerlar: ${idle} ta`);
    return lines;
}

function digestStudyLines(d) {
    const s = d.study;
    if (!s) return [];
    const lines = ['<b>🎓 O\'quv jarayoni</b>'];
    const notMarked = Math.max(0, s.lessons.today - s.lessons.marked);
    lines.push(`Darslar: ${s.lessons.today} ta · davomat belgilangan ${s.lessons.marked} ta${notMarked ? ` · ⚠️ belgilanmagan ${notMarked} ta` : ''}`);
    const missed = s.attendance.absent + s.attendance.excused;
    if (s.attendance.present || missed || s.attendance.late) {
        lines.push(`O'quvchilar: keldi ${s.attendance.present}${s.attendance.late ? ` · kechikdi ${s.attendance.late}` : ''}${missed ? ` · kelmadi ${missed} (sababli ${s.attendance.excused})` : ''}`);
    }
    if (s.debtors.count) {
        lines.push(`Qarzdorlar: <b>${s.debtors.count} ta</b> · ${data.money(s.debtors.sum)}${s.debtors.overdue ? ` · 7 kundan oshgan ${s.debtors.overdue} ta` : ''}`);
    }
    if (s.newMembers) lines.push(`Guruhga qo'shilganlar: ${s.newMembers} ta`);
    return lines;
}

function digestStaffLines(d) {
    const b = d.base.attendance;
    // Kun yakunida «ishda» emas, «kelgan» muhim: kutilganlar — dam olish va ta'tildagilarsiz
    const lines = ['<b>👥 Xodimlar</b>',
        `Kelgan: ${b.arrived}/${b.expected} · o'z vaqtida ${b.onTime} · kechikkan ${b.late} · kelmagan ${b.absent}`];
    const onLeave = d.leaveDay?.onLeave || [];
    if (onLeave.length) lines.push(`Ta'tilda: ${onLeave.length} ta (${onLeave.slice(0, 3).map(x => esc(x.name)).join(', ')}${onLeave.length > 3 ? '…' : ''})`);
    else if (b.leave) lines.push(`Ta'tilda: ${b.leave} ta`);
    if (d.fines?.count) lines.push(`Jarimalar: <b>${data.money(d.fines.sum)}</b> · ${d.fines.count} ta`);
    if (d.leaveDay?.pending) lines.push(`⏳ Javob kutayotgan ruxsat so'rovi: <b>${d.leaveDay.pending} ta</b>`);
    return lines;
}

function digestTomorrowLines(d) {
    const lines = [];
    if (d.study?.lessons.tomorrow) lines.push('<b>📅 Ertaga</b>', `Darslar: ${d.study.lessons.tomorrow} ta`);
    if (d.base.newStudents) lines.push('', `🎓 Bugungi yangi o'quvchilar: ${d.base.newStudents} ta`);
    return lines;
}

// Rahbariyat uchun to'liq yakun (21:00 va /report)
async function adminReportText() {
    const d = await dailyDigest();
    const wd = new Date(`${d.base.date}T00:00:00Z`).getUTCDay();
    const weekday = data.WEEKDAY_NAMES[wd === 0 ? 7 : wd] || '';
    const blocks = [
        [`📊 <b>Kunlik yakun — ${formatDate(d.base.date)}${weekday ? `, ${weekday}` : ''}</b>`],
        digestCashLines(d),
        digestLeadLines(d),
        digestSalesLines(d),
        digestStudyLines(d),
        digestStaffLines(d),
        digestTomorrowLines(d),
    ].filter(block => block.length);
    return blocks.map(block => block.join('\n')).join('\n\n');
}

// Umumiy guruhga qisqa yakun (raqamlar — shaxsiy ma'lumotsiz)
async function groupDailySummaryText() {
    const d = await dailyDigest();
    const lines = [
        `🏁 <b>Bugungi yakun — ${formatDate(d.base.date)}</b>`,
        '',
        `💰 Sotuv qaydi: <b>${data.money(d.base.cash.sum)}</b>`,
    ];
    if(d.study?.payments){
        lines.push(`🎓 Guruh sof: <b>${data.money(d.study.payments.net)}</b> · qaytarilgan ${data.money(d.study.payments.refunded)}`);
        lines.push('<i>Sotuv raqami lid holatidan olingan; manbalar takrorlanishi mumkin. Umumiy jami hisoblanmadi.</i>');
    }
    lines.push(`🆕 Yangi lidlar: ${d.base.leads.total} ta${d.base.leads.qualityPercent !== null ? ` (sifatli ${d.base.leads.qualityPercent}%)` : ''}`);
    if (d.study) lines.push(`🎓 Darslar: ${d.study.lessons.today} ta · davomat belgilangan ${d.study.lessons.marked} ta`);
    if (d.base.newStudents) lines.push(`🥳 Yangi o'quvchilar: ${d.base.newStudents} ta`);
    lines.push('', 'Mehnatingiz uchun rahmat, jamoa!');
    return lines.join('\n');
}

// Sotuv guruhiga kunlik natija (menejerlar reytingi)
async function salesDailySummaryText() {
    const rop = await data.ropOverview();
    const top = rop.managers.filter(m => m.today.sum > 0).slice(0, 7);
    const lines = [`🏆 <b>Sotuv bo'limi — bugungi natija</b>`, ''];
    if (top.length) {
        const medals = ['🥇', '🥈', '🥉'];
        top.forEach((m, i) => lines.push(`${medals[i] || `${i + 1}.`} ${esc(m.name)} — <b>${data.money(m.today.sum)}</b> (${m.today.deals})`));
    } else {
        lines.push("Bugun yopilgan bitim bo'lmadi — ertaga hammasi qo'limizda!");
    }
    lines.push('', `Bo'lim bugun: <b>${data.money(rop.today.sum)}</b>`,
        `Oylik reja: ${rop.percent ?? 0}% (${data.shortMoney(rop.month.sum)} / ${data.shortMoney(rop.planAmount)})`);
    return lines.join('\n');
}

async function adminCashText() {
    const r = await data.adminToday();
    const lines = [
        `<b>Sotuv qaydlari — ${formatDate(r.date)}</b>`,
        '',
        `Lid holati bo‘yicha summa (kassa cheki emas): <b>${data.money(r.cash.sum)}</b>`,
        `Yopilgan bitimlar: ${r.cash.deals} ta`,
    ];
    if (r.cash.partial) lines.push(`Qisman to'lovlar: ${r.cash.partial} ta`);
    const dirs = Object.entries(r.cash.byDirection);
    if (dirs.length) {
        lines.push('', "<b>Yo'nalishlar bo'yicha</b>");
        for (const [name, sum] of dirs.sort((a, b) => b[1] - a[1])) lines.push(`• ${esc(name)}: ${data.money(sum)}`);
    }
    if (r.cash.byMethod?.length) {
        lines.push('', "<b>To'lov usullari bo'yicha</b>");
        for (const m of r.cash.byMethod) lines.push(`• ${esc(m.label)}: ${data.money(m.sum)} (${m.count} ta)`);
    }
    return lines.join('\n');
}

async function adminAttendanceText() {
    if (!(await davomat.isActive())) return davomat.NOT_ACTIVE_TEXT;
    const a = await data.attendanceToday();
    const b = a.board;
    return `${attendanceListText(`Davomat — ${formatDate(a.date)}`, a.rows)}\n\n<i>Ishda ${b.working}/${b.total} · o'z vaqtida ${b.onTime} · kechikkan ${b.late} · kelmagan ${b.absent}</i>`;
}

// ── O'quvchi ────────────────────────────────────────────────────────────────
async function studentLessonsText(botUser) {
    const info = await data.studentOverview(botUser.student_id);
    if (!info) return "CRM'da sizning yozuvingiz topilmadi. Administratorga murojaat qiling.";
    const lines = [`<b>Darslarim</b>`, '', `O'quvchi: <b>${esc(info.student.name)}</b>`];
    if (info.student.group) lines.push(`Guruh: ${esc(info.student.group)}`);
    if (info.student.teacherName) lines.push(`Ustoz: ${esc(info.student.teacherName)}`);
    if (info.lesson.weekday || info.lesson.time) {
        lines.push(`Dars: ${esc(info.lesson.weekday || '')} ${esc(info.lesson.time || '')}${info.lesson.duration ? ` · ${esc(String(info.lesson.duration))} daq` : ''}`);
    }
    if (info.payment.startDate) lines.push(`Boshlagan sana: ${formatDate(info.payment.startDate)}`);
    if (info.lesson.telegramGroupLink) lines.push('', `Guruh havolasi: ${esc(info.lesson.telegramGroupLink)}`);
    return lines.join('\n');
}

async function studentPaymentsText(botUser) {
    const info = await data.studentOverview(botUser.student_id);
    if (!info) return "CRM'da sizning yozuvingiz topilmadi.";
    const p = info.payment;
    const lines = [`<b>To'lovlarim</b>`, ''];
    lines.push(`To'langan: <b>${data.money(p.paid)}</b>`);
    if (p.debt > 0) {
        lines.push(`Qarz: <b>${data.money(p.debt)}</b>`);
        if (p.dueDate) lines.push(`To'lash muddati: <b>${formatDate(p.dueDate)}</b>`);
    } else {
        lines.push('Qarz: yo\'q ✅');
    }
    if (p.lastPaymentDate) lines.push(`Oxirgi to'lov: ${formatDate(p.lastPaymentDate)}`);
    lines.push('', "<i>Savol bo'lsa administratorga murojaat qiling.</i>");
    return lines.join('\n');
}

// O'quvchi o'zi (kontakt bilan tasdiqlangan chat): ilova parolini telefonning oxirgi 4 raqamiga qaytaradi
async function studentAppPasswordText(botUser) {
    if (!botUser.student_id) return "CRM'da sizning yozuvingiz topilmadi.";
    try {
        const r = await require('./studentAppLogin').resetToDefault(require('../db').pool, botUser.student_id);
        const web = String(process.env.STUDENT_APP_WEB_URL || 'https://mavriyat.uz/student/').trim();
        return [`🔑 <b>Mavr ilovasiga kirish</b>`, '', `Login: <code>${esc(r.login)}</code>`, `Parol: <code>${esc(r.password)}</code>`, '',
            `Parol telefon raqamingizning oxirgi 4 raqami. Eski qurilmalardan chiqarildingiz — shu ma'lumot bilan qayta kiring.`, `Ilova: ${esc(web)}`].join('\n');
    } catch (err) {
        return `Parolni tiklab bo'lmadi: ${esc(err.status ? err.message : 'serverda xato')}. Sotuv menejeringizga murojaat qiling.`;
    }
}

async function studentAttendanceText(botUser) {
    const info = await data.studentOverview(botUser.student_id);
    if (!info) return "CRM'da sizning yozuvingiz topilmadi.";
    const a = info.attendance;
    const lines = [`<b>Davomatim — ${esc(a.month)}</b>`, ''];
    if (!a.present && !a.absent) {
        lines.push("Shu oy uchun hali davomat belgilanmagan.");
    } else {
        lines.push(`Qatnashgan: <b>${a.present}</b> dars`, `Qoldirgan: <b>${a.absent}</b> dars`);
        if (a.absent > 3) lines.push('', "⚠️ Bir oyda 3 tadan ortiq dars qoldirdingiz. Iltimos, darslarni qoldirmang.");
    }
    return lines.join('\n');
}

// ── Tugma → javob ───────────────────────────────────────────────────────────
// ── Ruxsat so'rash (2-vazifa, 5-bosqich) ────────────────────────────────────
// Oqim `bot_users.state` da saqlanadi: {leave:{step,kind,from,to,at}}; yarim soat ichida tugatilmasa unutiladi.
// Bu yerdagi xabarlar — odam tugmani bosgani uchun ketadigan javoblar, shuning uchun ular botning
// umumiy `enabled` kalitiga bog'liq emas (avtomatik tarqatma emas). CRM'dan qabul qilingan qaror esa
// «Bot sozlamalari» dagi kalitlar bilan boshqariladi.
const LEAVE_FLOW_TTL = 30 * 60 * 1000;
const LEAVE_STATUS_LABELS = { pending: "ko'rib chiqilmoqda", approved: 'tasdiqlandi', rejected: 'rad etildi', cancelled: 'bekor qilindi' };
const LEAVE_STATUS_EMOJI = { pending: '⏳', approved: '✅', rejected: '❌', cancelled: '🚫' };
const LEAVE_APPROVER_ROLES = ['admin', 'rop'];

function stateOf(botUser) {
    const s = botUser?.state;
    return s && typeof s === 'object' && !Array.isArray(s) ? { ...s } : {};
}

async function patchBotState(botUser, patch) {
    const next = { ...stateOf(botUser), ...patch };
    for (const [key, value] of Object.entries(patch)) if (value === null) delete next[key];
    botUser.state = await ident.setBotState(botUser.telegram_id, next);
    return botUser.state;
}

const setLeaveFlow = (botUser, leave) => patchBotState(botUser, { leave: leave ? { ...leave, at: Date.now() } : null });

function clearLeaveFlow(botUser) {
    const s = stateOf(botUser);
    if (!s.leave && !s.leaveReject) return null;
    return patchBotState(botUser, { leave: null, leaveReject: null });
}

function leaveFlow(botUser) {
    const s = stateOf(botUser).leave;
    if (!s || !s.at || Date.now() - Number(s.at) > LEAVE_FLOW_TTL) return null;
    return s;
}

function leaveKindKeyboard() {
    const rows = leaves.LEAVE_KINDS.map(k => [{ text: `${k.emoji} ${k.label}`, callback_data: `lv:k:${k.key}` }]);
    rows.push([{ text: '✖️ Bekor qilish', callback_data: 'lv:x' }]);
    return tg.inlineKeyboard(rows);
}

function leaveDatesKeyboard() {
    return tg.inlineKeyboard([
        [{ text: 'Bugun', callback_data: 'lv:d:0' }, { text: 'Ertaga', callback_data: 'lv:d:1' }],
        [{ text: 'Bugun va ertaga', callback_data: 'lv:d:2' }],
        [{ text: '✖️ Bekor qilish', callback_data: 'lv:x' }],
    ]);
}

function leaveRequestCard(request) {
    return [
        "🌴 <b>Yangi ruxsat so'rovi</b>",
        '',
        `Xodim: <b>${esc(request.employeeName || request.employeeId)}</b>`,
        `Tur: <b>${leaves.kindEmoji(request.kind)} ${esc(request.kindLabel)}</b>`,
        `Sanalar: <b>${leaves.rangeText(request)}</b> (${request.days} kun)`,
        `Sabab: ${esc(request.reason)}`,
    ].join('\n');
}

// «Ruxsat so'rash» tugmasi: oxirgi so'rovlar + tur tanlash
async function startLeaveFlow(botUser, chatId) {
    if (botUser.kind !== 'employee' || !botUser.employee_id) {
        await tg.sendMessage(chatId, "Ruxsat so'rovi faqat xodimlar uchun.", { reply_markup: menuFor(botUser.role) });
        return null;
    }
    const mine = await leaves.employeeRequests(botUser.employee_id, 5);
    const lines = [
        "🌴 <b>Ruxsat so'rash</b>",
        '',
        "Ta'til, kasallik yoki shaxsiy sabab uchun kun so'rashingiz mumkin.",
        "Rahbar tasdiqlasa, o'sha kunlar davomatda «Ta'tilda» bo'lib belgilanadi.",
    ];
    if (mine.length) {
        lines.push('', "<b>Oxirgi so'rovlaringiz</b>");
        for (const r of mine) {
            lines.push(`${LEAVE_STATUS_EMOJI[r.status] || ''} ${leaves.rangeText(r)} · ${esc(r.kindLabel)} — ${LEAVE_STATUS_LABELS[r.status] || r.status}`);
        }
    }
    lines.push('', 'Qaysi sabab bilan ruxsat kerak?');
    await setLeaveFlow(botUser, { step: 'kind' });
    const keyboard = leaveKindKeyboard();
    const pending = mine.find(r => r.status === 'pending');
    if (pending) {
        keyboard.inline_keyboard.unshift([{ text: `🗑 So'rovni bekor qilish (${leaves.rangeText(pending)})`, callback_data: `lv:c:${pending.id}` }]);
    }
    await tg.sendMessage(chatId, lines.join('\n'), { reply_markup: keyboard });
    return null;
}

function askLeaveDates(chatId, flow) {
    return tg.sendMessage(chatId, [
        `${leaves.kindEmoji(flow.kind)} <b>${esc(leaves.kindLabel(flow.kind))}</b>`,
        '',
        'Qaysi kunlarga? Tugmadan tanlang yoki sanani yozing:',
        '<code>30.09.2026</code> — bitta kun',
        '<code>30.09.2026 - 02.10.2026</code> — bir necha kun',
    ].join('\n'), { reply_markup: leaveDatesKeyboard() });
}

function askLeaveReason(chatId, flow) {
    const range = leaves.rangeText({ from: flow.from, to: flow.to });
    const days = leaves.daysBetween(flow.from, flow.to);
    return tg.sendMessage(chatId, [
        `${leaves.kindEmoji(flow.kind)} <b>${esc(leaves.kindLabel(flow.kind))}</b> · <b>${range}</b> (${days} kun)`,
        '',
        'Endi sababni qisqacha yozing — rahbar shuni ko\'radi.',
    ].join('\n'), { reply_markup: tg.inlineKeyboard([[{ text: '✖️ Bekor qilish', callback_data: 'lv:x' }]]) });
}

// So'rovni yaratish va rahbarlarga tugmali xabar yuborish
async function submitLeaveRequest(botUser, chatId, flow) {
    let request;
    try {
        request = await leaves.createRequest(
            { employeeId: botUser.employee_id, kind: flow.kind, from: flow.from, to: flow.to, reason: flow.reason },
            { source: 'bot', createdBy: botUser.name || '', status: 'pending' });
    } catch (err) {
        await clearLeaveFlow(botUser);
        await tg.sendMessage(chatId, `⚠️ ${esc(err.message || "So'rov yuborilmadi")}`, { reply_markup: menuFor(botUser.role) });
        return null;
    }
    await clearLeaveFlow(botUser);
    const sent = await notifyLeaveApprovers(botUser, request);
    await tg.sendMessage(chatId, [
        "📨 <b>So'rov yuborildi</b>",
        '',
        `Tur: <b>${leaves.kindEmoji(request.kind)} ${esc(request.kindLabel)}</b>`,
        `Sanalar: <b>${leaves.rangeText(request)}</b> (${request.days} kun)`,
        `Sabab: ${esc(request.reason)}`,
        '',
        sent ? 'Rahbar ko\'rib chiqadi — javob kelganda xabar beramiz.' : "So'rov qayd etildi, rahbariyat uni CRM'dan ko'rib chiqadi.",
    ].join('\n'), { reply_markup: menuFor(botUser.role) });
    return request;
}

async function notifyLeaveApprovers(botUser, request) {
    const roles = ['sales', 'rop'].includes(botUser.role) ? LEAVE_APPROVER_ROLES : ['admin'];
    let list = [];
    try {
        list = (await ident.recipientsByRole(roles)).filter(u => Number(u.telegram_id) !== Number(botUser.telegram_id));
    } catch { /* rahbar topilmasa CRM orqali ko'riladi */ }
    if (!list.length) return 0;
    const keyboard = tg.inlineKeyboard([[
        { text: '✅ Tasdiqlash', callback_data: `lva:${request.id}` },
        { text: '❌ Rad etish', callback_data: `lvr:${request.id}` },
    ]]);
    const card = leaveRequestCard(request);
    const refs = [];
    for (const user of list) {
        try {
            const res = await tg.sendMessage(user.chat_id, card, { reply_markup: keyboard });
            if (res?.message_id) refs.push({ chatId: user.chat_id, messageId: res.message_id });
        } catch { /* bloklagan rahbar — o'tkazib yuboriladi */ }
    }
    await leaves.rememberMessages(request.id, refs).catch(() => {});
    return refs.length;
}

// Rahbarning qarori (tugma yoki rad etish sababi yozilgandan keyin)
async function applyLeaveDecision(botUser, id, status, note, chatId) {
    let request;
    try {
        request = await leaves.decideRequest(id, { status, actor: botUser.name || '', note });
    } catch (err) {
        await tg.sendMessage(chatId, `⚠️ ${esc(err.message)}`, { reply_markup: menuFor(botUser.role) });
        return null;
    }
    // CRM'dagi kabi: tasdiqlangan ruxsat kunlaridagi avto kechikish jarimasi bekor (routes/leaves.js bilan yagona funksiya)
    if (status === 'approved') await leaves.cancelLateForApprovedLeave(request, botUser.name || 'Bot').catch(e => console.error('[bot] late cancel', e.message));
    await leaves.closeApproverMessages(request, leaves.summaryText(request)).catch(() => {});
    try {
        const owner = await ident.recipientByEmployeeId(request.employeeId);
        if (owner?.chat_id) await tg.sendMessage(owner.chat_id, leaves.decisionText(request));
    } catch { /* xodim botni bloklagan bo'lishi mumkin */ }
    await tg.sendMessage(chatId, status === 'approved'
        ? `✅ Tasdiqladingiz: <b>${esc(request.employeeName || request.employeeId)}</b> · ${leaves.rangeText(request)}`
        : `❌ Rad etdingiz: <b>${esc(request.employeeName || request.employeeId)}</b> · ${leaves.rangeText(request)}`,
    { reply_markup: menuFor(botUser.role) });
    return request;
}

// Oqim davomida yozilgan matn (sana, sabab yoki rad etish sababi). true — matn oqimga tegishli.
async function handleLeaveText(botUser, chatId, text) {
    const st = stateOf(botUser);
    if (st.leaveReject?.id) {
        const reason = String(text || '').trim();
        if (reason.length < 3) {
            await tg.sendMessage(chatId, 'Rad etish sababini yozing (kamida 3 harf).');
            return true;
        }
        await patchBotState(botUser, { leaveReject: null });
        await applyLeaveDecision(botUser, st.leaveReject.id, 'rejected', reason, chatId);
        return true;
    }
    const flow = leaveFlow(botUser);
    if (!flow) return false;
    if (flow.step === 'dates') {
        const parsed = leaves.parseDateInput(text);
        if (!parsed) {
            await tg.sendMessage(chatId, 'Sanani tushunmadim. Masalan: <code>30.09.2026</code> yoki <code>30.09.2026 - 02.10.2026</code>.',
                { reply_markup: leaveDatesKeyboard() });
            return true;
        }
        const next = { ...flow, step: 'reason', from: parsed.from, to: parsed.to };
        await setLeaveFlow(botUser, next);
        await askLeaveReason(chatId, next);
        return true;
    }
    if (flow.step === 'reason') {
        const reason = String(text || '').trim();
        if (reason.length < 3) {
            await tg.sendMessage(chatId, 'Sababni qisqacha yozing (kamida 3 harf).');
            return true;
        }
        await submitLeaveRequest(botUser, chatId, { ...flow, reason });
        return true;
    }
    return false;
}

// «lv:…» tugmalari — so'rov beruvchi xodim uchun
async function handleLeaveCallback(query, botUser, data) {
    const chatId = query.message?.chat?.id || botUser.chat_id;
    const messageId = query.message?.message_id;
    const [, op = '', ...rest] = String(data).split(':');
    const arg = rest.join(':');

    if (op === 'x') {
        await clearLeaveFlow(botUser);
        await tg.answerCallbackQuery(query.id, 'Bekor qilindi');
        if (messageId) await tg.editMessageText(chatId, messageId, "So'rov bekor qilindi.", { reply_markup: { inline_keyboard: [] } }).catch(() => {});
        return null;
    }

    if (op === 'c') {
        let request = null;
        try {
            request = await leaves.getRequest(arg);
        } catch { /* topilmadi */ }
        if (!request || request.employeeId !== botUser.employee_id) {
            await tg.answerCallbackQuery(query.id, "Bu so'rov sizniki emas", true);
            return null;
        }
        try {
            const cancelled = await leaves.cancelRequest(arg, { actor: botUser.name || '', reason: "Xodim o'zi bekor qildi" });
            await leaves.closeApproverMessages(cancelled, leaves.summaryText(cancelled)).catch(() => {});
            await tg.answerCallbackQuery(query.id, 'Bekor qilindi');
            if (messageId) await tg.editMessageText(chatId, messageId, `🚫 So'rov bekor qilindi: ${leaves.rangeText(cancelled)}`, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
        } catch (err) {
            await tg.answerCallbackQuery(query.id, err.message || 'Bekor qilinmadi', true);
        }
        return null;
    }

    if (op === 'k') {
        if (!leaves.LEAVE_KIND_KEYS.includes(arg)) {
            await tg.answerCallbackQuery(query.id);
            return null;
        }
        const flow = { step: 'dates', kind: arg };
        await setLeaveFlow(botUser, flow);
        await tg.answerCallbackQuery(query.id);
        if (messageId) await tg.editMessageText(chatId, messageId, `${leaves.kindEmoji(arg)} <b>${esc(leaves.kindLabel(arg))}</b> tanlandi.`, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
        await askLeaveDates(chatId, flow);
        return null;
    }

    if (op === 'd') {
        const flow = leaveFlow(botUser);
        if (!flow?.kind) {
            await tg.answerCallbackQuery(query.id, "Qaytadan boshlang", true);
            return null;
        }
        const today = leaves.todayTashkent();
        const range = arg === '1' ? { from: leaves.shiftDate(today, 1), to: leaves.shiftDate(today, 1) }
            : arg === '2' ? { from: today, to: leaves.shiftDate(today, 1) }
                : { from: today, to: today };
        const next = { ...flow, step: 'reason', ...range };
        await setLeaveFlow(botUser, next);
        await tg.answerCallbackQuery(query.id);
        if (messageId) await tg.editMessageText(chatId, messageId, `Sanalar: <b>${leaves.rangeText(range)}</b>`, { reply_markup: { inline_keyboard: [] } }).catch(() => {});
        await askLeaveReason(chatId, next);
        return null;
    }

    await tg.answerCallbackQuery(query.id);
    return null;
}

// «lva:<id>» / «lvr:<id>» — rahbarning tasdiqlash yoki rad etish tugmasi
async function handleLeaveDecisionCallback(query, botUser, data) {
    const chatId = query.message?.chat?.id || botUser.chat_id;
    const [prefix, id = ''] = String(data).split(':');
    if (!LEAVE_APPROVER_ROLES.includes(botUser.role)) {
        await tg.answerCallbackQuery(query.id, "Bu so'rovni faqat rahbar ko'rib chiqadi", true);
        return null;
    }
    if (prefix === 'lva') {
        await tg.answerCallbackQuery(query.id, 'Tasdiqlanmoqda…');
        await applyLeaveDecision(botUser, id, 'approved', '', chatId);
        return null;
    }
    await patchBotState(botUser, { leaveReject: { id: String(id), at: Date.now() } });
    await tg.answerCallbackQuery(query.id);
    await tg.sendMessage(chatId, "❌ Rad etish sababini yozing — xodim shuni ko'radi.");
    return null;
}

// «rxa:<id>» / «rxr:<id>» — ruxsat arizasi (kelmaslik / kech qolish) botdan tasdiqlanadi.
// Huquq CRM'dagi bilan bir xil: services/ruxsat.decidePermit (faqat admin va boshqaruvchi).
async function permitApprover(botUser) {
    const { pool } = require('../db');
    let role = '';
    if (botUser.user_id) role = (await pool.query('SELECT role FROM users WHERE id=$1', [botUser.user_id]).catch(() => ({ rows: [] }))).rows[0]?.role || '';
    if (!role && botUser.employee_id) role = (await pool.query('SELECT role FROM hr_employees WHERE id=$1', [botUser.employee_id]).catch(() => ({ rows: [] }))).rows[0]?.role || '';
    return { id: botUser.user_id || botUser.employee_id || '', role, name: botUser.name || 'Bot' };
}
async function handlePermitCallback(query, botUser, data) {
    const ruxsat = require('./ruxsat');
    const { pool } = require('../db');
    const [prefix, id = ''] = String(data).split(':');
    const user = await permitApprover(botUser);
    if (!ruxsat.canApprove(user)) {
        await tg.answerCallbackQuery(query.id, 'Ruxsatni faqat admin yoki boshqaruvchi tasdiqlaydi', true);
        return null;
    }
    const msg = query.message;
    try {
        await ruxsat.decidePermit(pool, user, id, { action: prefix === 'rxa' ? 'approve' : 'reject' });
    } catch (err) {
        await tg.answerCallbackQuery(query.id, err.message || 'Xatolik', true);
        if (msg?.message_id && err.code === 'decided') await tg.editMessageText(msg.chat.id, msg.message_id, `${esc(msg.text || '')}\n\nℹ️ ${esc(err.message)}`).catch(() => {});
        return null;
    }
    await tg.answerCallbackQuery(query.id, prefix === 'rxa' ? '✅ Tasdiqlandi' : '❌ Rad etildi');
    if (msg?.message_id) await tg.editMessageText(msg.chat.id, msg.message_id,
        `${esc(msg.text || '')}\n\n${prefix === 'rxa' ? '✅ Tasdiqladi' : '❌ Rad etdi'}: <b>${esc(user.name)}</b>`).catch(() => {});
    return null;
}

const SECTIONS = {
    [BTN.profile]: async botUser => profileText(botUser),
    [BTN.help]: async botUser => helpText(botUser),
    [BTN.guides]: async () => require('./botGuides').listAnswer(),
    [BTN.attendance]: attendanceText,
    [BTN.mySales]: salesText,
    [BTN.myKpi]: kpiText,
    [BTN.myTasks]: tasksText,
    [BTN.deptToday]: deptTodayText,
    [BTN.deptManagers]: deptManagersText,
    [BTN.deptLeads]: deptLeadsText,
    [BTN.deptAttendance]: deptAttendanceText,
    [BTN.schedule]: scheduleText,
    [BTN.myPenalties]: myPenaltiesText,
    [BTN.mySalary]: mySalaryText,
    [BTN.lessonAttendance]: lessonAttendanceText,
    [BTN.report]: adminReportText,
    [BTN.cash]: adminCashText,
    [BTN.allAttendance]: adminAttendanceText,
    [BTN.salesDept]: deptTodayText,
    [BTN.adminLeads]: () => require('./botAdminViews').leadsText(),
    [BTN.adminGroups]: () => require('./botAdminViews').groupsStart(),
    [BTN.salesResults]: () => require('./botAdminViews').salesResultsText({ ropOverview: data.ropOverview, attendanceToday: data.attendanceToday }),
    [BTN.myLessons]: studentLessonsText,
    [BTN.myPayments]: studentPaymentsText,
    [BTN.myVisits]: studentAttendanceText,
    [BTN.appPassword]: studentAppPasswordText,
    [BTN.academicToday]: academicTodayText,
    [BTN.mySessions]: assistantSessionsText,
};

// Har bir tugma qaysi rollarga ochiq — boshqa rol o'sha matnni yozsa ham javob bermaydi
function allowedButtons(role) {
    const rows = MENUS[role] || MENUS.employee;
    return new Set(rows.flat());
}

// ── Yangilanishni ishlash ───────────────────────────────────────────────────
async function handleUpdate(update) {
    try {
        if (update?.my_chat_member) return await handleChatMember(update.my_chat_member);
        // Majburiy kanal/guruhdan chiqdi yoki qo'shildi — keshni tozalaymiz, CRM qulfi darhol yangilanadi
        if (update?.chat_member) {
            const uid = update.chat_member.new_chat_member?.user?.id;
            if (uid) { reqChats.forget(uid); require('./botGate').invalidate(); }
            await require('./staffGroups').onChatMember(update.chat_member).catch(err => console.warn('[bot] staff-groups:', err.message));
            return null;
        }
        if (update?.callback_query) return await handleCallback(update.callback_query);
        if (update?.message) return await handleMessage(update.message);
    } catch (err) {
        console.error('[bot] xato:', err.message);
    }
    return null;
}

// Bot guruhga qo'shilgan/chiqarilgan — guruh ro'yxati CRM sozlamalarida ko'rinadi
async function handleChatMember(event) {
    const chat = event.chat || {};
    // Shaxsiy suhbat: odam botni bloklasa/o'chirsa — CRM qulflanadi (bot majburiyati), qayta yoqsa — ochiladi
    if (chat.type === 'private') {
        const status = event.new_chat_member?.status || '';
        const telegramId = event.from?.id || chat.id;
        if (['kicked', 'left'].includes(status)) await ident.markBlocked(telegramId, true);
        else if (status === 'member') await ident.markBlocked(telegramId, false);
        return null;
    }
    if (!['group', 'supergroup', 'channel'].includes(chat.type)) return null;
    const status = event.new_chat_member?.status || '';
    reqChats.forgetChat(chat.id); require('./botGate').invalidate(); // bot huquqi o'zgardi — admin holati va qulf keshi yangilansin
    if (['member', 'administrator'].includes(status)) {
        await ident.upsertGroup(chat.id, chat.title || '', chat.type || '');
        console.log(`[bot] guruhga qo'shildi: ${chat.title || ''} (${chat.id})`);
        require('./staffGroups').onBotRights(event).catch(err => console.warn('[bot] staff-groups:', err.message)); // fonda
    } else if (['left', 'kicked'].includes(status)) {
        await ident.deactivateGroup(chat.id);
        console.log(`[bot] guruhdan chiqarildi: ${chat.title || ''} (${chat.id})`);
    }
    return null;
}

async function handleCallback(query) {
    const data = String(query.data || '');
    const from = query.from || {};
    let botUser = await ident.getBotUser(from.id);
    if (botUser) botUser = await ident.refreshPerson(botUser);
    if (!botUser || !botUser.active) {
        await tg.answerCallbackQuery(query.id, NEED_START, true);
        return null;
    }
    try {
        if (data === 'req:check') {
            reqChats.forget(from.id);
            const missing = await missingChats(botUser, true);
            require('./botGate').invalidate();
            if (missing.length) {
                await tg.answerCallbackQuery(query.id, "Hali a'zo emassiz: " + missing.map(c => c.title).join(', '), true);
                // Xabardagi ro'yxat ham yangilanadi (o'quvchi guruhlari bilan birga)
                if (query.message?.message_id) await tg.editMessageText(query.message.chat.id, query.message.message_id,
                    reqChats.promptText(missing, botUser.kind === 'student'), { reply_markup: reqChats.promptMarkup(missing) }).catch(() => {});
                return null;
            }
            await tg.answerCallbackQuery(query.id, "✅ Hammasi joyida!");
            if (query.message?.message_id) await tg.editMessageText(query.message.chat.id, query.message.message_id, "✅ Hamma kanal va guruhlarga a'zo bo'ldingiz.").catch(() => {});
            await tg.sendMessage(from.id, `🎉 To'liq faollashdingiz! ${botUser.kind === 'student' ? "Ilova" : "CRM"} ochildi.\n\n${roleGreeting(botUser)}\n\n${helpText(botUser)}`, { reply_markup: menuFor(botUser.role) });
            return null;
        }
        if (require('./surveyLeads').isOurCallback(data)) return await require('./surveyLeads').handleTake(query, botUser);
        if (require('./metaSheetLeads').isOurCallback(data)) return await require('./metaSheetLeads').handleTake(query, botUser);
        if (data.startsWith('ag:') && botUser.role === 'admin') return await require('./botAdminViews').groupsCallback(query, botUser, data);
        if (data.startsWith('lv:')) return await handleLeaveCallback(query, botUser, data);
        if (data.startsWith('lva:') || data.startsWith('lvr:')) return await handleLeaveDecisionCallback(query, botUser, data);
        if (require('./botSalesChecklist').isOurCallback(data)) return await require('./botSalesChecklist').handleCallback(query, botUser, data);
        if (data.startsWith('rxa:') || data.startsWith('rxr:')) return await handlePermitCallback(query, botUser, data);
        if (require('./botGuides').isOurCallback(data)) return await require('./botGuides').handleCallback(query, botUser, data);
    } catch (err) {
        console.error('[bot] tugma xatosi:', data, err.message);
        await tg.answerCallbackQuery(query.id, "Xatolik bo'ldi, qaytadan urinib ko'ring", true);
        return null;
    }
    await tg.answerCallbackQuery(query.id);
    return null;
}

async function handleMessage(message) {
    const chat = message.chat || {};
    const from = message.from || {};
    if (from.is_bot) return null;

    // Guruhda bot faqat /id ga javob beradi (sozlamalarga guruh ID sini qo'yish uchun)
    if (chat.type !== 'private') {
        // Guruh nomi o'zgardi — allowlist (chat nomida guruh kodi) shu nom bilan tekshiriladi
        if (typeof message.new_chat_title === 'string' && ['group', 'supergroup'].includes(chat.type)) {
            await ident.upsertGroup(chat.id, message.new_chat_title, chat.type);
            reqChats.forgetChat(chat.id); require('./botGate').invalidate();
            return null;
        }
        if (message.new_chat_members?.length) { await require('./staffGroups').onJoinMessage(message).catch(err => console.warn('[bot] staff-groups:', err.message)); return null; }
        const text = String(message.text || '');
        if (/^\/id(@\w+)?$/.test(text.trim())) {
            await tg.sendMessage(chat.id, `Bu guruhning ID si: <code>${chat.id}</code>\nUni CRM → «Bot sozlamalari»ga qo'ying.`);
            return null;
        }
        await require('./botQuestions').handleGroupMessage(message); // Boshqaruv guruhidagi savolga reply
        return null;
    }

    const text = String(message.text || '').trim();
    const command = /^\/(\w+)/.exec(text)?.[1] || '';
    // Bayram/tadbir e'loni: rahbariyat «/guruhlarga <matn>» → barcha bog'langan o'quv guruhlariga (botStudentMsgs.broadcast)
    if (command === 'guruhlarga') {
        const me = await ident.getBotUser(from.id);
        if (!me || !me.active || me.role !== 'admin') { await tg.sendMessage(chat.id, "Bu buyruq faqat rahbariyat uchun."); return null; }
        const body = text.replace(/^\/guruhlarga(@\w+)?\s*/, '').trim();
        if (!body) { await tg.sendMessage(chat.id, "E'lon matnini buyruqdan keyin yozing:\n<code>/guruhlarga Ertaga Mustaqillik kuni munosabati bilan darslar bo'lmaydi</code>"); return null; }
        if (body.length > 1500) { await tg.sendMessage(chat.id, "Matn juda uzun (1500 belgigacha)."); return null; }
        const r = await require('./botStudentMsgs').broadcast(body, `${chat.id}:${message.message_id}`);
        if (r.duplicate) return null;
        await tg.sendMessage(chat.id, `✅ E'lon ${r.ok}/${r.total} ta o'quv guruhiga yuborildi.`);
        return null;
    }
    // CRM / Student App'dagi bir martalik havola (ul_/sl_) — raqamsiz ulash (Domwork sxemasi)
    if (linkRequests.isLinkStart(text)) {
        const result = await linkRequests.claim(message);
        if (result.ok) {
            const u = result.botUser;
            const missing = await missingChats(u, true);
            if (missing.length) {
                await tg.sendMessage(chat.id, '✅ Telegram Mavr hisobingizga ulandi.', { reply_markup: tg.removeKeyboard() });
                await sendChatsPrompt(chat.id, u, missing);
            } else {
                await tg.sendMessage(chat.id, `✅ Tayyor! Telegram Mavr hisobingizga ulandi.\n\n${u.kind === 'student'
                    ? "Ilovaga qayting — oyna o'zi yopiladi."
                    : "CRM'dagi oyna o'zi yopiladi — u yerda hech narsa bosish shart emas."}\n\n${roleGreeting(u)}\n\n${helpText(u)}`,
                    { reply_markup: menuFor(u.role) });
            }
        } else {
            const msgs = {
                expired: "Havola eskirgan yoki ishlatilgan. CRM'dagi (ilovadagi) oynada «Yangi havola» ni bosing.",
                occupied: "Bu Telegram hisobi boshqa CRM hisobiga ulangan. Administrator eski ulanishni uzsin.",
                inactive: INACTIVE,
                invalid: "Havolani o'z Telegram akkauntingizda oching.",
            };
            await tg.sendMessage(chat.id, msgs[result.code] || msgs.expired, { reply_markup: tg.removeKeyboard() });
        }
        return null;
    }
    const parentStart = /^\/start(?:@\w+)?\s+parent_([A-Za-z0-9_-]{43})$/.exec(text);
    if (parentStart) {
        const result = await parents.begin(message, parentStart[1]);
        await tg.sendMessage(chat.id, result.ok
            ? 'Ota-ona ulanishini tasdiqlash uchun pastdagi tugma orqali o‘z telefon raqamingizni yuboring. Raqam CRMdagi ota-ona raqamiga mos bo‘lishi kerak. Bekor qilish: /cancel'
            : 'Havola yaroqsiz, eskirgan yoki urinishlar cheklangan. Admin orqali yangi havola oling.',
            { reply_markup: result.ok ? tg.contactButton(BTN.share) : tg.removeKeyboard() });
        return null;
    }
    // Malformed parent payloads must not silently become CRM-registration intents.
    if (/^\/start(?:@\w+)?\s+parent_/.test(text)) {
        await tg.sendMessage(chat.id, 'Ota-ona havolasi yaroqsiz. Admin orqali yangi havola oling.');
        return null;
    }
    if (command === 'cancel') await parents.cancel(message);
    const telegramId = from.id;
    let botUser = await ident.getBotUser(telegramId);

    // Kontakt — kirish nuqtasi
    if (message.contact) {
        const parentResult = await parents.verifyContact(message);
        if (parentResult.handled) {
            const messages = { linked: 'Ota-ona Telegram hisobi tasdiqlandi. Yoqilgan davomat va to‘lov eslatmalari shu yerga keladi.',
                'phone-mismatch': 'Raqam CRMdagi ota-ona raqamiga mos emas. Admin bilan bog‘laning.',
                'self-contact-required': NOT_OWN_CONTACT, 'attempt-limit': 'Urinishlar cheklangan. Admin orqali yangi havola oling.' };
            await tg.sendMessage(chat.id, messages[parentResult.code] || 'Ulanish muddati tugagan. Ota-ona uchun admindan yangi havola oling; CRM akkaunti uchun /start bosing.',
                { reply_markup: tg.removeKeyboard() });
            return null;
        }
        if (Number(message.contact.user_id) !== Number(telegramId)) {
            await tg.sendMessage(chat.id, NOT_OWN_CONTACT, { reply_markup: tg.contactButton(BTN.share) });
            return null;
        }
        // CRM hisobiga raqam bilan ulanish yo'q — faqat CRM/ilovadagi havola orqali (raqamlar farq qilishi mumkin)
        await parents.cancel(message);
        await tg.sendMessage(chat.id, botUser ? 'Siz allaqachon ulangansiz.' : HOW_TO_LINK, { reply_markup: botUser ? menuFor(botUser.role) : tg.removeKeyboard() });
        return null;
    }

    if (!botUser) {
        if (command === 'start' && await parents.hasLink(message)) {
            await tg.sendMessage(chat.id, 'Ota-ona ulanishi faol. Yoqilgan eslatmalar shu yerga keladi.', { reply_markup: tg.removeKeyboard() });
        } else if (['start','menu','help'].includes(command)) {
            await tg.sendMessage(chat.id, HOW_TO_LINK, { reply_markup: tg.removeKeyboard() });
        } else if (command === 'cancel') {
            await tg.sendMessage(chat.id, 'Ulanish bekor qilindi.', { reply_markup: tg.removeKeyboard() });
        } else if (!command) {
            await tg.sendMessage(chat.id, HOW_TO_LINK);
        }
        return null;
    }

    if (command === 'start') await parents.crmIntent(message);

    // CRM'dagi rol/holat o'zgargan bo'lsa yangilanadi
    botUser = await ident.refreshPerson(botUser);
    await ident.touchBotUser(telegramId, from.username || '');
    if (botUser.blocked) await ident.markBlocked(telegramId, false);

    if (!botUser.active) {
        await tg.sendMessage(chat.id, INACTIVE, { reply_markup: tg.removeKeyboard() });
        return null;
    }

    if (['start', 'menu', 'help'].includes(command)) await clearLeaveFlow(botUser);

    // Majburiy kanal/guruhlarga a'zo bo'lmaguncha bot to'liq ishlamaydi
    const missing = await missingChats(botUser, command === 'start');
    if (missing.length) {
        await sendChatsPrompt(chat.id, botUser, missing);
        return null;
    }

    if (command === 'start') {
        await tg.sendMessage(chat.id, `${roleGreeting(botUser)}\n\n${helpText(botUser)}`, { reply_markup: menuFor(botUser.role) });
        return null;
    }
    if (command === 'menu') {
        await tg.sendMessage(chat.id, 'Menyu:', { reply_markup: menuFor(botUser.role) });
        return null;
    }
    if (command === 'help') {
        await tg.sendMessage(chat.id, helpText(botUser), { reply_markup: menuFor(botUser.role) });
        return null;
    }
    if (command === 'id') {
        await tg.sendMessage(chat.id, `Sizning Telegram ID: <code>${telegramId}</code>`);
        return null;
    }
    // Rahbariyat uchun /report — kunlik yakunni istalgan vaqtda
    if (command === 'report' && botUser.role === 'admin') {
        await tg.sendChatAction(chat.id);
        await tg.sendMessage(chat.id, await adminReportText(), { reply_markup: menuFor(botUser.role) });
        return null;
    }

    // Ruxsat so'rash oqimi: tugma bosilsa oqim boshlanadi, oqim ichidagi erkin matn shu yerda o'qiladi
    const menuButtons = allowedButtons(botUser.role);
    if (text === BTN.leaveRequest && menuButtons.has(text)) return await startLeaveFlow(botUser, chat.id);
    if (!menuButtons.has(text) && await handleLeaveText(botUser, chat.id, text)) return null;

    const handler = SECTIONS[text];
    if (handler && allowedButtons(botUser.role).has(text)) {
        await tg.sendChatAction(chat.id);
        let answer;
        try {
            answer = await handler(botUser);
        } catch (err) {
            console.error('[bot] bo\'lim xatosi:', text, err.message);
            answer = "Ma'lumotni olishda xatolik bo'ldi. Birozdan keyin qayta urinib ko'ring.";
        }
        if (answer && typeof answer === 'object') await tg.sendMessage(chat.id, answer.text, { reply_markup: answer.reply_markup || menuFor(botUser.role) });
        else await tg.sendMessage(chat.id, answer, { reply_markup: menuFor(botUser.role) });
        return null;
    }

    await tg.sendMessage(chat.id, 'Pastdagi tugmalardan birini tanlang.', { reply_markup: menuFor(botUser.role) });
    return null;
}

module.exports = {
    notifyLeaveApprovers,
    applyLeaveDecision,
    BTN,
    MENUS,
    RESULT_LABELS,
    LIVE_LABELS,
    STATUS_EMOJI,
    STAGE_LABELS,
    menuFor,
    allowedButtons,
    helpText,
    profileText,
    attendanceText,
    assistantSessionsText,
    salesText,
    kpiText,
    tasksText,
    deptTodayText,
    deptManagersText,
    deptLeadsText,
    deptAttendanceText,
    scheduleText,
    lessonAttendanceText,
    adminReportText,
    dailyDigest,
    groupDailySummaryText,
    salesDailySummaryText,
    adminCashText,
    adminAttendanceText,
    studentLessonsText,
    studentPaymentsText,
    studentAttendanceText,
    humanDuration,
    formatDate,
    formatAge,
    handleUpdate,
    handleMessage,
    handleChatMember,
    handleCallback,
    startLeaveFlow,
    handleLeaveText,
    handleLeaveCallback,
    handleLeaveDecisionCallback,
    _texts: { WELCOME, NOT_FOUND, NOT_OWN_CONTACT, INACTIVE, NEED_START },
};
