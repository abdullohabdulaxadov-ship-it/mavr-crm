'use strict';
// O'quv guruhlarining Telegram guruhlariga avtomatik xabarlar (Abdulloh, 2026-12-07 — Domwork botiga o'xshab).
// Guruh CRM'da «Telegram guruh (bot)» bilan bog'langan bo'lishi kerak (study_groups.data.telegramChatId).
// Har bir tur Bot sozlamalarida alohida kalit bilan yoqiladi, standart holatda O'CHIQ:
//   notify.studyLessonReminder — dars boshlanishidan N daqiqa oldin guruhga eslatma
//   notify.studyAttendance     — dars tugagach davomat yakuni (faqat sonlar — kelmaganlar nomi aytilmaydi)
//   notify.studyHomework       — guruhga uy vazifasi (material turi «homework») qo'shilsa — guruhga e'lon
//   notify.studyRating         — shanba 18:00 da haftaning top-3 coin to'plaganlari (faqat ismi)
// To'lov, qarz va boshqa shaxsiy ma'lumot guruhga HECH QACHON yuborilmaydi.
// Xodim/xizmat chatlari (serviceChatIds) o'quv guruhi sifatida ishlatilmaydi.
// Har xabar bot_sent orqali bir marta: server qayta ishga tushsa ham takrorlanmaydi.

const { pool } = require('../db');
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = require('./botRequiredChats');

const SITE = 'https://mavriyat.uz';
const esc = s => tg.escapeHtml(String(s ?? ''));
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
function toMinutes(v) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim());
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}
function weekdayOf(dayKey) { const d = new Date(dayKey + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
function shiftDay(dayKey, n) { const d = new Date(dayKey + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';

// Bugun dars bo'ladigan, faol va bot bog'langan guruhlar
async function linkedGroups() {
    const { rows } = await pool.query(`SELECT id, data FROM study_groups
        WHERE deleted_at IS NULL AND COALESCE(data->>'telegramChatId', '') <> ''
          AND COALESCE((data->>'archived')::boolean, false) = false`).catch(() => ({ rows: [] }));
    if (!rows.length) return [];
    const service = await rc.serviceChatIds().catch(() => new Set());
    const out = [];
    for (const r of rows) {
        const chatId = rc.canonChatId(r.data?.telegramChatId);
        if (!chatId || service.has(chatId)) continue;
        out.push({ id: r.id, data: r.data || {}, chatId });
    }
    return out;
}
function activeOn(g, dayKey) {
    const d = g.data;
    if (d.startDate && d.startDate > dayKey) return false;
    if (d.endDate && d.endDate < dayKey) return false;
    return true;
}
function lessonToday(g, dayKey) {
    if (require('./holidays').isHoliday(dayKey)) return false;
    const days = Array.isArray(g.data.weekdays) ? g.data.weekdays.map(Number) : [];
    return activeOn(g, dayKey) && days.includes(weekdayOf(dayKey)) && toMinutes(g.data.timeStart) !== null;
}

async function sendGroupOnce(kind, key, chatId, text) {
    if (!await ident.rememberSent(kind, key, chatId)) return false;
    try { await tg.sendMessage(chatId, text); return true; } catch (err) {
        console.warn(`[bot] o'quv guruhiga (${kind}) yuborilmadi:`, err.message);
        if (!err.unreachable) await ident.forgetSent(kind, key); // bot chiqarilgan bo'lsa qayta urinilmaydi
        return false;
    }
}

// ── Matnlar ────────────────────────────────────────────────────────────────
function lessonText(g, left) {
    return [
        '⏰ <b>Bugun dars bor!</b>',
        '',
        `👥 Guruh: <b>${esc(g.data.name)}</b>`,
        `🕒 Boshlanishi: <b>${esc(g.data.timeStart)}</b> (${left} daqiqa qoldi)`,
        '',
        "Kechikmang va uy vazifasini bajarib keling 📚",
    ].join('\n');
}
function attendanceText(g, a) {
    const came = a.present + a.late;
    const lines = ['✅ <b>Bugungi dars yakunlandi</b>', '', `👥 ${esc(g.data.name)}`, `📊 Darsda: <b>${came} / ${a.total}</b> o'quvchi`];
    if (a.late) lines.push(`⏱ Kechikkanlar: ${a.late} ta`);
    lines.push('', came === a.total && a.total > 0 ? "Bugun hamma keldi — zo'r! 🔥" : "Kelganlarga rahmat! Keyingi darsda hammani kutamiz 👏");
    return lines.join('\n');
}
function homeworkText(g, m) {
    const url = /^\/uploads\//.test(m.url) ? SITE + m.url : m.url;
    const lines = ['📚 <b>Yangi uy vazifasi</b>', '', `👥 ${esc(g.data.name)}`, `📝 <b>${esc(m.title)}</b>`];
    if (m.description) lines.push('', esc(String(m.description).slice(0, 600)));
    if (m.due) lines.push('', `📅 Topshirish muddati: <b>${esc(m.due)}</b>`);
    if (url) lines.push(`🔗 ${esc(url)}`);
    return lines.join('\n');
}
function ratingText(g, top) {
    const medal = ['🥇', '🥈', '🥉'];
    return ['🏆 <b>Hafta yulduzlari</b>', '', `👥 ${esc(g.data.name)}`, '',
        ...top.map((t, i) => `${medal[i]} ${esc(t.name)} — <b>${t.coins}</b> coin`),
        '', "Tabriklaymiz! Keyingi hafta sizning ismingiz shu yerda bo'lsin 💪"].join('\n');
}

// ── Ishlar ────────────────────────────────────────────────────────────────
async function jobLessonReminder(ctx, groups) {
    const before = ctx.settings.studyLessonReminderMinutes;
    let n = 0;
    for (const g of groups) {
        if (!lessonToday(g, ctx.now.date)) continue;
        const start = toMinutes(g.data.timeStart);
        if (ctx.now.minutes < start - before || ctx.now.minutes >= start - 5) continue;
        if (await sendGroupOnce('study-lesson', `${ctx.now.date}:${g.id}`, g.chatId, lessonText(g, start - ctx.now.minutes))) n += 1;
    }
    return n;
}

async function jobAttendance(ctx, groups) {
    let n = 0;
    for (const g of groups) {
        if (!lessonToday(g, ctx.now.date)) continue;
        const end = toMinutes(g.data.timeStart) + (Number(g.data.duration) || 90);
        // Ustoz davomatni darsdan keyin belgilashi mumkin — 15 daqiqadan 3 soatgacha kutiladi
        if (ctx.now.minutes < end + 15 || ctx.now.minutes > end + 180) continue;
        const { rows } = await pool.query(`SELECT a.status, COUNT(*)::int AS n FROM study_attendance a
            JOIN study_group_members m ON m.group_id = a.group_id AND m.student_id = a.student_id AND m.status = 'active'
            WHERE a.group_id = $1 AND a.date = $2::date GROUP BY a.status`, [g.id, ctx.now.date]);
        const { rows: [mem] } = await pool.query(`SELECT COUNT(*)::int AS n FROM study_group_members WHERE group_id = $1 AND status = 'active'`, [g.id]);
        const c = st => rows.find(r => r.status === st)?.n || 0;
        const marked = rows.reduce((s, r) => s + r.n, 0);
        const total = mem?.n || 0;
        if (!total || marked < total) continue; // to'liq belgilanmaguncha kutiladi
        const a = { present: c('present'), late: c('late'), total };
        if (process.env.BOT_ATTENDANCE_REMIND !== '1') continue; // 2026-12-07: davomat natijasi vaqtincha yuborilmaydi
        if (await sendGroupOnce('study-attendance', `${ctx.now.date}:${g.id}`, g.chatId, attendanceText(g, a))) n += 1;
    }
    return n;
}

async function jobHomework(ctx, groups) {
    if (!groups.length) return 0;
    const byId = new Map(groups.map(g => [g.id, g]));
    // Faqat yangi vazifalar (30 daqiqa ichida, o'chirib qo'yishga 2 daqiqa vaqt) — sozlama yoqilganda eski arxiv guruhga to'kilmaydi
    const { rows } = await pool.query(`SELECT id, group_id, title, url, description, to_char(due_date, 'YYYY-MM-DD') AS due
        FROM study_materials WHERE kind = 'homework' AND deleted_at IS NULL AND group_id = ANY($1::text[])
          AND created_at > now() - interval '30 minutes' AND created_at < now() - interval '2 minutes' ORDER BY id`, [[...byId.keys()]]);
    let n = 0;
    for (const m of rows) {
        const g = byId.get(m.group_id);
        if (!g || !activeOn(g, ctx.now.date)) continue;
        if (await sendGroupOnce('study-homework', String(m.id), g.chatId, homeworkText(g, m))) n += 1;
    }
    return n;
}

async function jobRating(ctx, groups) {
    if (weekdayOf(ctx.now.date) !== 6 || ctx.now.minutes < 18 * 60 || ctx.now.minutes > 20 * 60) return 0;
    const monday = shiftDay(ctx.now.date, -5);
    const { rows: [h] } = await pool.query("SELECT data FROM json_data WHERE key = 'studentProgressHistory'");
    const history = h?.data && typeof h.data === 'object' ? h.data : {};
    let n = 0;
    for (const g of groups) {
        if (!activeOn(g, ctx.now.date)) continue;
        const { rows: members } = await pool.query(`SELECT s.id, s.name FROM study_group_members m JOIN students s ON s.id = m.student_id
            WHERE m.group_id = $1 AND m.status = 'active'`, [g.id]);
        const scored = members.map(s => {
            let coins = 0;
            for (const [day, v] of Object.entries(history[s.id] || {})) if (day >= monday && day <= ctx.now.date) coins += Number(v?.coins) || 0;
            return { name: firstName(s.name), coins };
        }).filter(x => x.coins > 0 && x.name).sort((a, b) => b.coins - a.coins).slice(0, 3);
        if (!scored.length) continue;
        if (await sendGroupOnce('study-rating', `${ctx.now.date}:${g.id}`, g.chatId, ratingText(g, scored))) n += 1;
    }
    return n;
}

async function run(ctx) {
    const f = ctx.settings.notify;
    if (!f.studyLessonReminder && !f.studyAttendance && !f.studyHomework && !f.studyRating) return 0;
    const groups = await linkedGroups();
    if (!groups.length) return 0;
    let n = 0;
    if (f.studyLessonReminder) n += await jobLessonReminder(ctx, groups);
    if (f.studyAttendance) n += await jobAttendance(ctx, groups);
    if (f.studyHomework) n += await jobHomework(ctx, groups);
    if (f.studyRating) n += await jobRating(ctx, groups);
    return n;
}

module.exports = { run, linkedGroups, lessonToday, lessonText, attendanceText, homeworkText, ratingText, _jobs: { jobLessonReminder, jobAttendance, jobHomework, jobRating } };
