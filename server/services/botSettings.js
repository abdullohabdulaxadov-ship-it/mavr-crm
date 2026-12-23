// Telegram bot sozlamalari — json_data.botSettings kalitida saqlanadi.
// Vaqtlar Toshkent bo'yicha «HH:MM», hammasi CRM'dagi «Bot» sozlamalari oynasidan o'zgartiriladi.
// Avtomatik xabarlar (eslatma, hisobot, guruh xabarlari) `enabled` yoqilmaguncha YUBORILMAYDI —
// bot o'rnatilgach odamlarga kutilmaganda xabar ketib qolmasligi uchun.

const pool = () => require('../db').pool;

const DEFAULT_BOT_SETTINGS = {
    enabled: false,
    timezone: 'Asia/Tashkent',
    workdayStart: '08:00',
    workdayEnd: '18:00',
    dailyReportAt: '21:00',
    groupMotivationAt: '08:30',
    lessonReminderMinutes: 15,
    attendanceReminderMinutes: 10,
    preWorkReminderMinutes: 10,
    // O'quv guruhlariga dars eslatmasi — dars boshlanishidan necha daqiqa oldin
    studyLessonReminderMinutes: 60,
    mainGroupChatId: '',
    salesGroupChatId: '',
    // Kechikish jarimasi: chegaradan keyingi har daqiqa uchun `perMinute`, ustiga `fixed`,
    // kuniga ko'pi bilan `maxPerDay` (0 — cheklov yo'q). Summalar so'mda.
    // 5-bosqich (Abdulloh): Face ID +5 daqiqadan keyin; oyda 1-chi 30 000, keyingilari 50 000 — hamma rol.
    // lateEnabled standart (bo'sh sozlama) holatda o'chiq; jonli bazada server ishga tushganda BIR MARTA
    // yoqiladi (ensureLateAutoOn, rahbar qarori) — lateSince = yoqilgan kun (Toshkent), undan oldingi
    // kechikishlar uchun jarima yozilmaydi va hisobga kirmaydi (orqaga qarab jarima yo'q).
    // Admin va boshqaruvchiga kechikish jarimasi hech qachon yozilmaydi (penalties.js LATE_EXEMPT_ROLES).
    penalties: { lateEnabled: false, lateSince: '', lateAutoOnAt: '', mode: 'monthly-tier', graceMinutes: 5,
        firstAmount: 30000, nextAmount: 50000, perMinute: 0, fixed: 0, maxPerDay: 0 },
    notify: {
        workdayStart: true, workdayEnd: true, latePenalty: true, manualPenalty: true,
        // 7-bosqich: ish boshlanishidan 10 daqiqa oldin (masalan 08:50) har xodimga eslatma — `enabled` ga bo'ysunadi
        preWorkReminder: true,
        leadReminders: true, lessonReminder: true, attendanceNotMarked: true,
        paymentCreated: true, salesWin: true, groupMotivation: false, dailyReport: true,
        studentPayment: true, studentAbsence: true, leaveRequests: true,
        // Yordamchi ustoz: yangi yozilish, bekor qilish, mashg'ulotdan oldin eslatma
        assistantSessions: true,
        // 2+6 Face ID avtomat tekshiruvi (2026-12-19): o'tmaganlar haqida Sotuv/Boshqaruv/menejer/ustoz/guruh chatiga
        twoSixFaceAlerts: false,
        // Kun yakunida guruhlarga xabar — standart holatda o'chiq
        groupDailySummary: false, groupSalesSummary: false,
        // O'quv guruhlarining Telegram guruhlariga (botStudyGroups.js) — standart holatda o'chiq
        studyLessonReminder: false, studyAttendance: false, studyHomework: false, studyRating: false,
        // Jamoa guruhlariga (botTeamVibes.js): sotuv guruhi kayfiyati + Family, kun/hafta/oy yetakchilari — o'chiq
        teamVibes: false, teamAwards: false,
        // botTeamOps.js: Ustozlar guruhi, guruh nazorati, ishdan ketganlarni chiqarish, sotuv murabbiyi, ROP jonli
        // botStudentMsgs.js (studentAbsence va studentPayment yuqorida — endi shu modulda ishlaydi)
        studentHomework: false, studentGrade: false, studentTrial: false, studentMonth: false, parentWeekly: false,
        groupExamTop: false, groupSchedule: false, groupMonth: false,
        // botLiveFeed.js: lid harakatlari, xodimlar keldi/ketdi/kelmadi, HR botdan ariza
        leadLive: false, staffArrivals: false, hrApplications: false,
        teachersNewStudent: false, teachersAttendance: false, groupWatch: false, offboard: false, salesCoach: false, ropLive: false,
        // botSalesChecklist.js: sotuv menejeriga kunlik nazorat (reja 5, tasdiq, to'lov, guruh davomati) — YOQIQ
        salesChecklist: true,
        // botMorningCalls.js: 09:00 — bugun darsi bor, kelmayotgan/yangi o'quvchilarga qo'ng'iroq ro'yxati — YOQIQ
        morningCalls: true,
        // staffGroups.js: xodimlar o'quv guruhlari chatiga majburiy a'zo (CRM qulfi), anonim admin, havolalar — guruhlar bog'langach yoqiladi
        staffGroups: false,
        // botAttReport.js: ochilayotgan guruh darsi tugagach — kelmaganlar va sabablari «Sotuv bo'limi» guruhiga — YOQIQ
        attendanceReport: true,
    },
    updatedAt: '',
    updatedBy: '',
};

function clampTime(value, fallback) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(value || '').trim());
    if (!m) return fallback;
    const h = Number(m[1]);
    const min = Number(m[2]);
    if (h > 23 || min > 59) return fallback;
    return `${String(h).padStart(2, '0')}:${m[2]}`;
}

function clampInt(value, fallback, min, max) {
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
}

function chatIdValue(raw) {
    const s = String(raw ?? '').trim();
    return /^-?\d{5,20}$/.test(s) ? s : '';
}

const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
function todayTashkent(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function normalizeBotSettings(raw) {
    const d = DEFAULT_BOT_SETTINGS;
    const s = raw && typeof raw === 'object' ? raw : {};
    const p = s.penalties && typeof s.penalties === 'object' ? s.penalties : {};
    const n = s.notify && typeof s.notify === 'object' ? s.notify : {};
    const notify = {};
    for (const [key, def] of Object.entries(d.notify)) notify[key] = typeof n[key] === 'boolean' ? n[key] : def;
    return {
        enabled: Boolean(s.enabled),
        timezone: String(s.timezone || d.timezone),
        workdayStart: clampTime(s.workdayStart, d.workdayStart),
        workdayEnd: clampTime(s.workdayEnd, d.workdayEnd),
        dailyReportAt: clampTime(s.dailyReportAt, d.dailyReportAt),
        groupMotivationAt: clampTime(s.groupMotivationAt, d.groupMotivationAt),
        lessonReminderMinutes: clampInt(s.lessonReminderMinutes, d.lessonReminderMinutes, 0, 120),
        attendanceReminderMinutes: clampInt(s.attendanceReminderMinutes, d.attendanceReminderMinutes, 0, 240),
        preWorkReminderMinutes: clampInt(s.preWorkReminderMinutes, d.preWorkReminderMinutes, 1, 120),
        studyLessonReminderMinutes: clampInt(s.studyLessonReminderMinutes, d.studyLessonReminderMinutes, 10, 240),
        mainGroupChatId: chatIdValue(s.mainGroupChatId),
        salesGroupChatId: chatIdValue(s.salesGroupChatId),
        penalties: {
            lateEnabled: Boolean(p.lateEnabled),
            lateSince: isDay(p.lateSince) ? p.lateSince : '',
            lateAutoOnAt: typeof p.lateAutoOnAt === 'string' ? p.lateAutoOnAt.slice(0, 40) : '',
            mode: ['monthly-tier', 'per-minute'].includes(p.mode) ? p.mode
                : (Number(p.perMinute) || Number(p.fixed) ? 'per-minute' : 'monthly-tier'),
            graceMinutes: clampInt(p.graceMinutes, d.penalties.graceMinutes, 0, 240),
            firstAmount: clampInt(p.firstAmount, d.penalties.firstAmount, 0, 100000000),
            nextAmount: clampInt(p.nextAmount, d.penalties.nextAmount, 0, 100000000),
            perMinute: clampInt(p.perMinute, d.penalties.perMinute, 0, 1000000),
            fixed: clampInt(p.fixed, d.penalties.fixed, 0, 100000000),
            maxPerDay: clampInt(p.maxPerDay, d.penalties.maxPerDay, 0, 100000000),
        },
        notify,
        updatedAt: String(s.updatedAt || ''),
        updatedBy: String(s.updatedBy || ''),
    };
}

async function getBotSettings() {
    const { rows } = await pool().query("SELECT data FROM json_data WHERE key = 'botSettings'");
    return normalizeBotSettings(rows[0]?.data);
}

async function saveBotSettings(raw, author = '') {
    const next = normalizeBotSettings(raw);
    // Kechikish jarimasining boshlanish sanasi klientdan olinmaydi: o'chiq → yoqiq o'tishda bugun,
    // aks holda avvalgisi saqlanadi (o'chiq davrdagi kechikishlar keyin yoqilganda ham jarimaga aylanmaydi)
    const prev = await getBotSettings();
    const prevOn = prev.penalties.lateEnabled && prev.penalties.lateSince;
    next.penalties.lateSince = next.penalties.lateEnabled && !prevOn ? todayTashkent() : prev.penalties.lateSince;
    next.penalties.lateAutoOnAt = prev.penalties.lateAutoOnAt;
    next.updatedAt = new Date().toISOString();
    next.updatedBy = String(author || '');
    await pool().query(`
        INSERT INTO json_data (key, data) VALUES ('botSettings', $1::jsonb)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data
    `, [JSON.stringify(next)]);
    // Maosh hisobi (salaryV2) keshlanadi — kechikish qoidasi o'zgarsa darhol qayta hisoblansin
    try { require('./salaryV2').invalidate(); } catch { /* ixtiyoriy */ }
    return next;
}

// Rahbar qarori (bir martalik): avtomatik kechikish jarimasini jonli bazada yoqish. Faqat hali hech qachon
// ishlamagan bo'lsa (lateAutoOnAt bo'sh). Avval o'chiq bo'lgan — bugundan boshlab (orqaga qarab jarima yo'q);
// avval allaqachon yoqilgan bo'lsa — mavjud jarimalar o'zgarmasligi uchun boshlanish sanasi cheklanmaydi.
// Keyin admin sozlamada o'chirsa — qayta yoqilmaydi.
async function ensureLateAutoOn(now = new Date()) {
    const { rows } = await pool().query("SELECT data FROM json_data WHERE key = 'botSettings'");
    const raw = rows[0]?.data && typeof rows[0].data === 'object' ? rows[0].data : {};
    const cur = normalizeBotSettings(raw);
    if (cur.penalties.lateAutoOnAt) return { changed: false, penalties: cur.penalties };
    const wasOn = cur.penalties.lateEnabled;
    const penalties = { ...cur.penalties, lateEnabled: true,
        lateSince: wasOn ? (cur.penalties.lateSince || '2000-01-01') : todayTashkent(now),
        lateAutoOnAt: now.toISOString() };
    const next = { ...raw, penalties: { ...(raw.penalties || {}), ...penalties } };
    await pool().query(`
        INSERT INTO json_data (key, data) VALUES ('botSettings', $1::jsonb)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data
    `, [JSON.stringify(next)]);
    return { changed: true, penalties: normalizeBotSettings(next).penalties };
}

module.exports = { ensureLateAutoOn, todayTashkent, DEFAULT_BOT_SETTINGS, normalizeBotSettings, getBotSettings, saveBotSettings, clampTime, chatIdValue };
