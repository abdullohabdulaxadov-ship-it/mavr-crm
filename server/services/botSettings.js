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
    mainGroupChatId: '',
    salesGroupChatId: '',
    // Kechikish jarimasi: chegaradan keyingi har daqiqa uchun `perMinute`, ustiga `fixed`,
    // kuniga ko'pi bilan `maxPerDay` (0 — cheklov yo'q). Summalar so'mda.
    // 5-bosqich (Abdulloh): Face ID +5 daqiqadan keyin; oyda 1-chi 30 000, keyingilari 50 000 — hamma rol.
    // lateEnabled standart holatda o'chiq: admin Bot sozlamalarida yoqadi (jonli bazada darrov jarima yozilmasin)
    penalties: { lateEnabled: false, mode: 'monthly-tier', graceMinutes: 5,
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
        // Kun yakunida guruhlarga xabar — standart holatda o'chiq
        groupDailySummary: false, groupSalesSummary: false,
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
        mainGroupChatId: chatIdValue(s.mainGroupChatId),
        salesGroupChatId: chatIdValue(s.salesGroupChatId),
        penalties: {
            lateEnabled: Boolean(p.lateEnabled),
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
    next.updatedAt = new Date().toISOString();
    next.updatedBy = String(author || '');
    await pool().query(`
        INSERT INTO json_data (key, data) VALUES ('botSettings', $1::jsonb)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data
    `, [JSON.stringify(next)]);
    return next;
}

module.exports = { DEFAULT_BOT_SETTINGS, normalizeBotSettings, getBotSettings, saveBotSettings, clampTime, chatIdValue };
