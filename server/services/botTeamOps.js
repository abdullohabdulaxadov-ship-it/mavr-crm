'use strict';
// Jamoa ishiga oid bot xabarlari (Abdulloh, 2026-12-07 — Domwork events/scheduler/groupWatch/offboard/salesCoach/live asosida).
// Har bir tur Bot sozlamalarida alohida kalit (standart O'CHIQ):
//   notify.teachersNewStudent — yangi o'quvchi / sinov darsi → «Exchange» guruhiga (ustoz belgilanadi, menejer ismi bilan)
//   notify.teachersAttendance — dars boshlangandan har 2 daq «Exchange»da ustozni belgilab; belgilangach o'chiriladi;
//                               10-daqiqada Boshqaruv va Qabulxona (qabulxona xodimlari belgilanadi) guruhlariga
//   notify.groupWatch         — har kuni 10:00: botsiz/bog'lanmagan o'quv guruhlari → ROP va rahbariyatga shaxsiy xabar
//   notify.offboard           — HR'da «ishdan ketgan» (status=inactive) xodim botga ulangan bo'lsa, xodim
//                               kanal/guruhlaridan chiqariladi (kick: ban + darhol unban — keyin qaytib qo'shilishi mumkin)
//   notify.salesCoach         — sotuv menejeriga 15:00 da muddati o'tgan lidlar bo'lsa turtki (shaxsiy; ertalabki reja «Ish boshlanishi» xabarida)
//   notify.ropLive            — ROP'ga 10:00–20:00 har soat lidlar holati (shaxsiy; yangi lid, menejersiz yoki muddati o'tgan lid bo'lsa)
// Yakshanba — dam (offboard bundan mustasno). Har xabar bot_sent orqali bir marta.

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = require('./botRequiredChats');
const data = require('./botData');
const { pool } = require('../db');

const esc = s => tg.escapeHtml(String(s ?? ''));
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';
function weekdayOf(dayKey) { const d = new Date(dayKey + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
function toMinutes(v) { const m = /^(\d{1,2}):(\d{2})$/.exec(String(v || '').trim()); return m ? Number(m[1]) * 60 + Number(m[2]) : null; }

async function sendOnce(kind, key, chatId, text) {
    if (!chatId || !await ident.rememberSent(kind, key, chatId)) return false;
    try { await tg.sendMessage(chatId, text); return true; } catch (err) {
        console.warn(`[bot] (${kind}) yuborilmadi:`, err.message);
        if (!err.unreachable) await ident.forgetSent(kind, key);
        return false;
    }
}
async function staffChat(key) {
    const list = await rc.resolvedChats().catch(() => []);
    return list.find(c => c.key === key)?.chatId || '';
}
async function teacherMention(employeeId) {
    const { rows } = await pool.query('SELECT name FROM hr_employees WHERE id = $1', [employeeId || '']);
    const name = rows[0]?.name || '';
    const bu = employeeId ? await ident.recipientByEmployeeId(employeeId) : null;
    if (!name) return '';
    return bu?.telegram_id ? `<a href="tg://user?id=${Number(bu.telegram_id)}">${esc(name)}</a>` : `<b>${esc(name)}</b>`;
}
// Ishdan ketgan (HR status=inactive) xodimga lid ma'lumoti bormasin
async function staffRecipients(roles) {
    const users = await ident.recipientsByRole(roles);
    const ids = users.map(u => u.employee_id).filter(Boolean);
    if (!ids.length) return users;
    const { rows } = await pool.query("SELECT id FROM hr_employees WHERE id = ANY($1) AND status = 'inactive'", [ids]);
    const gone = new Set(rows.map(r => r.id));
    return users.filter(u => !gone.has(u.employee_id));
}
async function activeGroups() {
    const { rows } = await pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL
        AND COALESCE((data->>'archived')::boolean, false) = false`).catch(() => ({ rows: [] }));
    return rows.map(r => ({ id: r.id, data: r.data || {} }));
}

// ── 4. Exchange guruhi: yangi o'quvchi / sinov darsi va davomat (Abdulloh, 2026-12-07) ──
async function managerName(leadId) {
    if (!leadId) return '';
    const { rows } = await pool.query(`SELECT h.name FROM leads l JOIN hr_employees h ON h.id = l.manager_id WHERE l.id = $1`, [leadId]);
    return rows[0]?.name || '';
}
function studentLine(name, g, manager) {
    return `👤 <b>${esc(name)}</b>\n👥 Guruh: <b>${esc(g?.name)}</b>${g?.timeStart ? ` · ${esc(g.timeStart)}` : ''}`
        + (manager ? `\n💼 Biriktirdi: <b>${esc(manager)}</b>` : '');
}
async function newStudents(ctx) {
    const chat = await staffChat('exchange');
    if (!chat) return 0;
    let n = 0;
    // Faqat yangi yozuvlar (2–30 daqiqa oldin) — kalit yoqilganda eski ro'yxat to'kilmaydi
    const { rows } = await pool.query(`SELECT m.id, s.name AS student, s.extra_data->'leadRef'->>'id' AS lead_id, g.data AS g
        FROM study_group_members m JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL JOIN students s ON s.id = m.student_id
        WHERE m.status = 'active' AND m.created_at > now() - interval '30 minutes' AND m.created_at < now() - interval '2 minutes'
          AND NOT EXISTS (SELECT 1 FROM study_trial_slots t WHERE t.student_id = m.student_id AND t.group_id = m.group_id AND t.status = 'scheduled')
        ORDER BY m.created_at`);
    const byGroup = new Map();
    for (const r of rows) { const k = r.g?.name || ''; if (!byGroup.has(k)) byGroup.set(k, []); byGroup.get(k).push(r); }
    for (const [name, list] of byGroup) {
        const who = await teacherMention(list[0].g?.teacherId);
        if (list.length >= 4) { // ommaviy import — bitta jamlangan xabar
            const fresh = [];
            for (const r of list) if (await ident.rememberSent('teach-new', String(r.id), chat)) fresh.push(r);
            if (!fresh.length) continue;
            try { await tg.sendMessage(chat, `🎓 ${who || 'Ustoz'}, <b>${esc(name)}</b> guruhingizga <b>${fresh.length}</b> ta yangi o'quvchi qo'shildi:\n${fresh.slice(0, 20).map(r => '• ' + esc(r.student)).join('\n')}${fresh.length > 20 ? `\n… yana ${fresh.length - 20} ta` : ''}`); n += 1; }
            catch (err) { console.warn('[bot] teach-new:', err.message); }
            continue;
        }
        for (const r of list) {
            const text = `🎓 ${who || 'Ustoz'}, guruhingizga yangi o'quvchi qo'shildi!\n\n${studentLine(r.student, r.g, await managerName(r.lead_id))}\n\nIliq kutib oling — birinchi dars taassuroti eng muhimi 🤝`;
            if (await sendOnce('teach-new', String(r.id), chat, text)) n += 1;
        }
    }
    // Sinov darsiga yozilganlar
    const { rows: trials } = await pool.query(`SELECT t.lead_id, t.trial_date::text AS d, t.time_start, s.name AS student, g.data AS g
        FROM study_trial_slots t JOIN study_groups g ON g.id = t.group_id JOIN students s ON s.id = t.student_id
        WHERE t.status = 'scheduled' AND t.created_at > now() - interval '30 minutes' AND t.created_at < now() - interval '2 minutes'`)
        .catch(() => ({ rows: [] }));
    for (const r of trials) {
        const who = await teacherMention(r.g?.teacherId);
        const text = `🧪 ${who || 'Ustoz'}, guruhingizga sinov darsi uchun o'quvchi biriktirildi!\n\n${studentLine(r.student, r.g, await managerName(r.lead_id))}\n📅 Birinchi sinov darsi: <b>${esc(r.d)}</b>${r.time_start ? ' · ' + esc(r.time_start) : ''}\n\nO'quvchi 2–3 dars kelib ko'radi. Iliq kutib oling — qaror shu darslarda qilinadi 🤝`;
        if (await sendOnce('teach-trial', `${r.lead_id}:${r.d}`, chat, text)) n += 1;
    }
    return n;
}

// Davomat: dars boshlangandan to'liq belgilanmaguncha har 2 daqiqada Exchange'da ustozni belgilab eslatadi;
// belgilangach eslatmalar o'chiriladi. 10-daqiqada belgilanmagan bo'lsa — Boshqaruv va Qabulxona guruhlariga.
let msgTable = null;
function initMsgTable() {
    if (!msgTable) msgTable = pool.query(`CREATE TABLE IF NOT EXISTS bot_reminder_msgs (key TEXT NOT NULL, chat_id TEXT NOT NULL,
        message_id BIGINT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (chat_id, message_id))`).catch(e => { msgTable = null; throw e; });
    return msgTable;
}
async function sendTracked(kind, key, chatId, text, trackKey) {
    if (!chatId || !await ident.rememberSent(kind, key, chatId)) return false;
    try {
        const m = await tg.sendMessage(chatId, text);
        if (m?.message_id && trackKey) await pool.query('INSERT INTO bot_reminder_msgs (key, chat_id, message_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING', [trackKey, String(chatId), m.message_id]).catch(e => console.warn('[bot] eslatma id saqlanmadi:', e.message));
        return true;
    } catch (err) { console.warn(`[bot] (${kind}) yuborilmadi:`, err.message); if (!err.unreachable) await ident.forgetSent(kind, key); return false; }
}
async function clearTracked(trackKey) {
    const { rows } = await pool.query('DELETE FROM bot_reminder_msgs WHERE key = $1 RETURNING chat_id, message_id', [trackKey]);
    for (const r of rows) { try { await tg.call('deleteMessage', { chat_id: r.chat_id, message_id: Number(r.message_id) }, { attempts: 1 }); } catch { /* allaqachon o'chgan */ } }
    return rows.length;
}
async function receptionMentions() {
    const users = await staffRecipients(['reception']);
    return users.map(u => `<a href="tg://user?id=${Number(u.telegram_id)}">${esc(firstName(u.name))}</a>`).join(', ');
}
// 2026-12-07 (Abdulloh): davomat eslatmalari vaqtincha O'CHIQ (PMT davomati hali to'g'rilanmagan — juda ko'p xabar).
// Yoqish: Railway'da BOT_ATTENDANCE_REMIND=1. O'chiq paytda Exchange'ga ketgan eslatmalar chatdan o'chiriladi.
async function attendanceMissing(ctx) {
    const exchange = await staffChat('exchange');
    if (!exchange) return 0;
    await initMsgTable();
    if (process.env.BOT_ATTENDANCE_REMIND !== '1') {
        const { rows } = await pool.query("SELECT DISTINCT key FROM bot_reminder_msgs WHERE key LIKE 'att:%'").catch(() => ({ rows: [] }));
        for (const r of rows) await clearTracked(r.key).catch(() => {});
        return 0;
    }
    // Eski (1 kundan oshgan) eslatma yozuvlari tozalanadi — xabarlarning o'zi chatda qoladi
    await pool.query("DELETE FROM bot_reminder_msgs WHERE created_at < now() - interval '1 day'").catch(() => {});
    if (require('./holidays').isHoliday(ctx.now.date)) return 0;
    const dow = weekdayOf(ctx.now.date);
    let n = 0;
    for (const g of await activeGroups()) {
        const d = g.data;
        if (!(Array.isArray(d.weekdays) && d.weekdays.map(Number).includes(dow))) continue;
        if ((d.startDate && d.startDate > ctx.now.date) || (d.endDate && d.endDate < ctx.now.date)) continue;
        const start = toMinutes(d.timeStart);
        if (start === null) continue;
        const end = start + (Number(d.duration) || 90);
        const trackKey = `att:${ctx.now.date}:${g.id}`;
        if (ctx.now.minutes < start || ctx.now.minutes > end + 240) continue; // belgilangach o'chirish 4 soatgacha
        const { rows: [c] } = await pool.query(`SELECT
            (SELECT COUNT(*)::int FROM study_group_members WHERE group_id = $1 AND status = 'active'
               AND (start_date IS NULL OR start_date <= $2::date) AND (end_date IS NULL OR end_date >= $2::date)) AS total,
            (SELECT COUNT(*)::int FROM study_attendance a JOIN study_group_members m ON m.group_id = a.group_id AND m.student_id = a.student_id AND m.status = 'active'
               AND (m.start_date IS NULL OR m.start_date <= $2::date) AND (m.end_date IS NULL OR m.end_date >= $2::date)
               WHERE a.group_id = $1 AND a.date = $2::date) AS marked`, [g.id, ctx.now.date]);
        if (!c.total) continue;
        if (c.marked >= c.total) { await clearTracked(trackKey); continue; }
        if (ctx.now.minutes > end) continue; // dars tugagach eslatma to'xtaydi (xabarlar belgilanguncha turadi)
        const since = ctx.now.minutes - start;
        const who = await teacherMention(d.teacherId);
        const text = `⏰ ${who || 'Ustoz'}, <b>${esc(d.name)}</b> guruhining ${esc(d.timeStart)} dagi darsi boshlandi — davomatni belgilang! (${c.marked}/${c.total})\n\nBelgilanmagan dars hisobotga va maoshga tushmaydi 🙏`;
        if (await sendTracked('att-remind', `${ctx.now.date}:${g.id}:${Math.floor(since / 2)}`, exchange, text, trackKey)) n += 1;
        if (since >= 10) {
            const boshqaruv = await staffChat('boshqaruv');
            const alert = `🚨 <b>${esc(d.name)}</b> guruhi darsi ${esc(d.timeStart)} da boshlangan, ${since} daqiqa o'tdi — ${who || 'ustoz'} davomatni hali belgilamadi (${c.marked}/${c.total}). Zudlik bilan ogohlantirilsin!`;
            if (await sendTracked('att-boss', `${ctx.now.date}:${g.id}`, boshqaruv, alert, null)) n += 1;
            const qabul = await staffChat('qabulxona');
            const rec = await receptionMentions();
            const qtext = `🚨 ${rec || 'Qabulxona'}, <b>${esc(d.name)}</b> guruhi (${esc(d.timeStart)}) darsida davomat ${since} daqiqadan beri belgilanmagan. ${who || 'Ustoz'}ga dars xonasiga kirib, tezroq davomat qilishini ogohlantiring!`;
            if (await sendTracked('att-recep', `${ctx.now.date}:${g.id}`, qabul, qtext, null)) n += 1;
        }
    }
    return n;
}

// ── 5. Guruh nazorati va ishdan ketganlar ─────────────────────────────────
async function groupWatch(ctx) {
    if (ctx.now.minutes < 600 || ctx.now.minutes >= 660) return 0;
    const { rows: chats } = await pool.query(`SELECT chat_id, title FROM bot_groups WHERE active`).catch(() => ({ rows: [] }));
    const service = await rc.serviceChatIds().catch(() => new Set());
    const groups = (await activeGroups()).filter(g => !(g.data.endDate && g.data.endDate < ctx.now.date));
    const problems = [];
    for (const g of groups) {
        const id = rc.canonChatId(g.data.telegramChatId);
        if (!id) {
            const candidate = chats.find(c => !service.has(rc.canonChatId(c.chat_id)) && rc.chatTitleMatchesGroup(c.title, g.data.name));
            problems.push(`• <b>${esc(g.data.name)}</b> — ${candidate ? `bot qo'shilgan «${esc(candidate.title)}» chati bor, CRM'da bog'lanmagan` : 'Telegram guruhiga bot qo\'shilmagan'}`);
        } else if (!chats.some(c => rc.canonChatId(c.chat_id) === id)) {
            problems.push(`• <b>${esc(g.data.name)}</b> — bog'langan chatda bot endi yo'q`);
        }
    }
    if (!problems.length) return 0;
    const text = ['📋 <b>Botsiz o\'quv guruhlari</b>', '', ...problems.slice(0, 25), problems.length > 25 ? `… yana ${problems.length - 25} ta` : null, '',
        "Bot guruhda bo'lmasa, o'quvchilarga dars eslatmasi, uy vazifasi va davomat natijasi bormaydi.",
        "👉 @mavriy_bot ni guruhga qo'shing → admin qiling → CRM → Guruhlar → «Telegram guruh (bot)»ni tanlang."].filter(x => x !== null).join('\n');
    let n = 0;
    for (const u of await staffRecipients(['rop', 'admin'])) if (await sendOnce('group-watch', `${ctx.now.date}:${u.telegram_id}`, u.chat_id, text)) n += 1;
    return n;
}

async function offboard(ctx) {
    const { rows } = await pool.query(`SELECT b.telegram_id, h.id, h.name FROM bot_users b JOIN hr_employees h ON h.id = b.employee_id
        WHERE b.employee_id <> '' AND h.status = 'inactive'`);
    if (!rows.length) return 0;
    const chats = (await rc.resolvedChats().catch(() => [])).filter(c => c.chatId && c.audience.some(a => a !== 'student'));
    // Mavr School / Students kanallari o'quvchilar uchun ham — ulardan chiqarilmaydi
    const staffOnly = chats.filter(c => !c.audience.includes('student'));
    let n = 0;
    for (const r of rows) {
        if (await ident.wasSent('offboard', String(r.id))) continue;
        if (await ident.wasSent('offboard-try', `${r.id}:${ctx.now.date}:${Math.floor(ctx.now.minutes / 60)}`)) continue;
        const removed = [];
        let failed = false;
        for (const c of staffOnly) {
            let m; try { m = await tg.call('getChatMember', { chat_id: c.chatId, user_id: Number(r.telegram_id) }); } catch { failed = true; continue; }
            if (!['member', 'restricted'].includes(m?.status)) continue; // admin/creator'ga tegilmaydi
            try {
                await tg.call('banChatMember', { chat_id: c.chatId, user_id: Number(r.telegram_id), revoke_messages: false });
                await tg.call('unbanChatMember', { chat_id: c.chatId, user_id: Number(r.telegram_id), only_if_banned: true });
                removed.push(c.title);
            } catch (err) { failed = true; console.warn('[bot] offboard:', c.title, err.message); }
        }
        // Xato bo'lsa (bot hali admin emas va h.k.) — keyingi daqiqalarda qayta uriniladi, lekin soatiga bir marta
        if (!failed) await ident.rememberSent('offboard', String(r.id), 0);
        else await ident.rememberSent('offboard-try', `${r.id}:${ctx.now.date}:${Math.floor(ctx.now.minutes / 60)}`, 0);
        if (removed.length) {
            n += 1;
            const text = `🚪 <b>${esc(r.name)}</b> ishdan ketgan deb belgilangani uchun xodim guruhlaridan chiqarildi:\n${removed.map(t => '• ' + esc(t)).join('\n')}`;
            for (const u of await staffRecipients(['admin'])) await sendOnce('offboard-note', `${r.id}:${u.telegram_id}`, u.chat_id, text);
        }
    }
    return n;
}

// ── 6. Sotuv murabbiyi va ROP jonli kuzatuvi ──────────────────────────────
async function salesCoach(ctx) {
    const t = ctx.now.minutes;
    if (t < 900 || t >= 930) return 0;
    let n = 0;
    for (const u of await staffRecipients(['sales'])) {
        if (!u.employee_id) continue;
        let tasks; try { tasks = await data.salesTasks(u.employee_id); } catch { continue; }
        // Ertalabki reja allaqachon «Ish boshlanishi» xabarida bor — bu yerda faqat tushdan keyingi turtki
        if (tasks.overdue.length) {
            const top = tasks.overdue.slice(0, 5).map(x => `• ${esc(x.lead.name || x.lead.phone || 'Lid')} — ${Math.round(x.mins / 60)} soat`);
            const text = [`⏳ <b>${esc(firstName(u.name))}, ${tasks.overdue.length} ta lid kutib qoldi</b>`, '', ...top,
                tasks.overdue.length > 5 ? `… va yana ${tasks.overdue.length - 5} ta (CRM'da)` : '', '', "Kun yarmi o'tdi — hozir 20 daqiqa ajratib, shularni yopib qo'ying 💪"].filter(Boolean).join('\n');
            if (await sendOnce('coach-pm', `${ctx.now.date}:${u.telegram_id}`, u.chat_id, text)) n += 1;
        }
    }
    return n;
}

async function ropLive(ctx) {
    const h = Math.floor(ctx.now.minutes / 60);
    if (h < 10 || h > 20 || ctx.now.minutes % 60 > 10) return 0;
    const rop = await data.ropOverview();
    const { rows: [last] } = await pool.query(`SELECT COUNT(*)::int AS n FROM leads WHERE deleted_at IS NULL AND created_at > now() - interval '1 hour'`)
        .catch(() => ({ rows: [{ n: null }] }));
    const overdue = (await Promise.all(rop.managers.map(m => data.salesTasks(m.id).then(t => ({ name: m.name, n: t.overdue.length })).catch(() => ({ name: m.name, n: 0 })))))
        .filter(x => x.n > 0).sort((a, b) => b.n - a.n);
    if (!last?.n && !rop.flow.unassigned && !overdue.length) return 0;
    const lines = [`🕐 <b>Soat ${String(h).padStart(2, '0')}:00 · lidlar holati</b>`, ''];
    if (last?.n !== null) lines.push(`📥 So'nggi 1 soatda: <b>${last.n}</b> ta lid`);
    lines.push(`📊 Bugun: ${rop.flow.total} ta lid, sifatli ${rop.flow.qualityPercent ?? '—'}%`);
    if (rop.flow.unassigned) lines.push(`⚠️ Menejersiz: <b>${rop.flow.unassigned}</b> ta`);
    lines.push(`🤝 Bugun yopilgan: <b>${rop.today.deals}</b> ta bitim`);
    if (overdue.length) lines.push('', "⏰ <b>Muddati o'tgan lidlar:</b>", ...overdue.slice(0, 8).map(x => `• ${esc(x.name)} — ${x.n} ta`));
    const text = lines.join('\n');
    let n = 0;
    for (const u of await staffRecipients(['rop'])) if (await sendOnce('rop-live', `${ctx.now.date}:${h}:${u.telegram_id}`, u.chat_id, text)) n += 1;
    return n;
}

const PARTS = [
    ['teachersNewStudent', newStudents, true], ['teachersAttendance', attendanceMissing, false],
    ['groupWatch', groupWatch, true], ['offboard', offboard, false],
    ['salesCoach', salesCoach, true], ['ropLive', ropLive, true],
];
async function run(ctx) {
    const f = ctx.settings.notify;
    const sunday = weekdayOf(ctx.now.date) === 7 || require('./holidays').isHoliday(ctx.now.date);
    let n = 0;
    for (const [flag, fn, restOnSunday] of PARTS) {
        if (!f[flag] || (sunday && restOnSunday)) continue;
        try { n += await fn(ctx); } catch (err) { console.error(`[bot] ${flag}:`, err.message); }
    }
    return n;
}

module.exports = { run, _parts: { newStudents, attendanceMissing, groupWatch, offboard, salesCoach, ropLive } };
