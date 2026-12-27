'use strict';
// O'quvchilar, ota-onalar va o'quv guruhlariga qo'shimcha xabarlar (Abdulloh, 2026-12-07: 13 band ma'qullandi).
// QOIDA: tug'ilgan kun haqida HECH QANDAY xabar yo'q (Abdulloh, 2026-12-07).
// Har biri Bot sozlamalarida alohida kalit (standart O'CHIQ):
//   O'quvchiga (botga ulangan bo'lsa, shaxsiy):
//     studentAbsence  — darsga kelmadi (davomatda «kelmadi» qo'yilgach); ketma-ket 2 marta bo'lsa ustozga ham
//     studentPayment  — to'lov kuni va 3 kun o'tib hali to'lanmagan bo'lsa (10:00); faqat o'quvchiga, guruhga hech qachon
//     studentHomework — 19:00: bugungi darsda uy vazifasi bahosi qo'yilmagan yoki 1–2 bo'lsa
//     studentGrade    — ustoz baho qo'ygach («vazifa 5, faollik 4»)
//     studentTrial    — sinov darsi kuni 08:30 eslatma
//     studentMonth    — oyning oxirgi kuni 19:00: davomat %, o'rtacha baho, coin
//   Ota-onaga: parentWeekly — shanba 19:30 haftalik qisqa hisobot (study_parent_links orqali tasdiqlangan ota-ona)
//     (Farzandi kelmadi / to'lov eslatmasi — mavjud «Guruhlar → Sozlamalar → ota-onaga xabarlar» tizimida: absenceTelegram, debtTelegram)
//   O'quv guruhi chatiga:
//     groupExamTop  — imtihonda eng yuqori 3 ball (hamma natija kiritilgach yoki 2 kundan keyin 19:00)
//     groupSchedule — CRM'da dars kunlari/sanalari o'zgarsa darhol e'lon
//     groupMonth    — oyning oxirgi kuni 19:30: guruh davomati % va «Oy yulduzi» (eng ko'p coin)
//   Bayram/tadbir e'lonlari — rahbariyat botga «/guruhlarga <matn>» yozadi (botHandlers.js).

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = require('./botRequiredChats');
const { pool } = require('../db');

const esc = s => tg.escapeHtml(String(s ?? ''));
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';
function shiftDay(dayKey, n) { const d = new Date(dayKey + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }
function weekdayOf(dayKey) { const d = new Date(dayKey + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
const lastDayOfMonth = k => { const [y, m] = k.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); };
const inWindow = (t, h, m, w = 45) => t >= h * 60 + m && t < h * 60 + m + w;

async function sendOnce(kind, key, chatId, text) {
    if (!chatId || !await ident.rememberSent(kind, key, chatId)) return false;
    try { await tg.sendMessage(chatId, text); return true; } catch (err) {
        if (!err.unreachable) await ident.forgetSent(kind, key);
        return false;
    }
}
async function studentUsers(ids) {
    if (!ids.length) return new Map();
    const { rows } = await pool.query('SELECT * FROM bot_users WHERE student_id = ANY($1) AND active AND NOT blocked', [ids]);
    return new Map(rows.map(r => [r.student_id, r]));
}
async function linkedGroupChats() {
    const { rows } = await pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL AND COALESCE(data->>'telegramChatId','') <> ''
        AND COALESCE((data->>'archived')::boolean, false) = false`).catch(() => ({ rows: [] }));
    const service = await rc.serviceChatIds().catch(() => new Set());
    return rows.map(r => ({ id: r.id, data: r.data || {}, chatId: rc.canonChatId(r.data?.telegramChatId) }))
        .filter(g => g.chatId && !service.has(g.chatId));
}
async function monthCoins(studentIds, from, to) {
    const { rows: [h] } = await pool.query("SELECT data FROM json_data WHERE key = 'studentProgressHistory'");
    const hist = h?.data && typeof h.data === 'object' ? h.data : {};
    const out = new Map();
    for (const id of studentIds) {
        let c = 0;
        for (const [d, v] of Object.entries(hist[id] || {})) if (d >= from && d <= to) c += Number(v?.coins) || 0;
        out.set(id, c);
    }
    return out;
}

// ── O'quvchiga ──
async function absence(ctx) {
    if (process.env.BOT_ATTENDANCE_REMIND !== '1') return 0; // 2026-12-07: davomat xabarlari vaqtincha o'chiq (BOT_ATTENDANCE_REMIND=1 bilan yoqiladi)
    const { rows } = await pool.query(`SELECT a.student_id, a.group_id, a.date::text AS d, s.name, g.data AS g FROM study_attendance a
        JOIN students s ON s.id = a.student_id JOIN study_groups g ON g.id = a.group_id
        WHERE a.status = 'absent' AND a.date = $1::date AND a.marked_at > now() - interval '3 hours'`, [ctx.now.date]);
    const users = await studentUsers([...new Set(rows.map(r => r.student_id))]);
    let n = 0;
    for (const r of rows) {
        const u = users.get(r.student_id);
        if (u && await sendOnce('stu-absent', `${r.d}:${r.group_id}:${r.student_id}`, u.chat_id,
            `😔 <b>${esc(firstName(r.name))}, bugun darsda ko'rinmadingiz</b>\n\n👥 ${esc(r.g?.name)}${r.g?.timeStart ? ' · ' + esc(r.g.timeStart) : ''}\n\nHammasi joyidami? Qoldirgan mavzuni ustozingizdan yoki darslikdan ko'rib oling. Keyingi darsda kutamiz! 🤝`)) n += 1;
        // Ketma-ket 2 marta — ustozga
        const { rows: prev } = await pool.query(`SELECT status FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date < $3::date
            ORDER BY date DESC LIMIT 1`, [r.group_id, r.student_id, r.d]);
        if (prev[0]?.status === 'absent' && r.g?.teacherId) {
            const t = await ident.recipientByEmployeeId(r.g.teacherId);
            if (t && await sendOnce('stu-absent2', `${r.d}:${r.group_id}:${r.student_id}`, t.chat_id,
                `⚠️ <b>${esc(r.name)}</b> (${esc(r.g?.name)}) ketma-ket 2 darsni qoldirdi.\n\nO'quvchi yoki ota-onasi bilan bog'lanib, sababini bilib qo'ying 📞`)) n += 1;
        }
    }
    return n;
}

async function payment(ctx) {
    if (!inWindow(ctx.now.minutes, 10, 0, 60)) return 0;
    const sg = require('./studyGroups');
    const { rows } = await pool.query(`SELECT DISTINCT m.student_id, s.name FROM study_group_members m JOIN students s ON s.id = m.student_id
        JOIN bot_users b ON b.student_id = m.student_id AND b.active AND NOT b.blocked WHERE m.status = 'active'`);
    if (!rows.length) return 0;
    const balances = await sg.balancesFor(pool, rows.map(r => r.student_id));
    const users = await studentUsers(rows.map(r => r.student_id));
    let n = 0;
    for (const r of rows) {
        const b = balances.get(r.student_id);
        if (!b || !(b.balance < 0) || !b.dueDate) continue;
        const late = b.dueDate === shiftDay(ctx.now.date, -3);
        if (b.dueDate !== ctx.now.date && !late) continue;
        const text = late
            ? `💳 <b>${esc(firstName(r.name))}, to'lov hali qilinmagan</b>\n\nO'qish davri to'lovi 3 kun oldin boshlangan edi. Iltimos, qabulxonada yoki ilovada to'lovni amalga oshiring 🙏`
            : `💳 <b>${esc(firstName(r.name))}, bugun to'lov kuni</b>\n\nNavbatdagi o'qish davri boshlandi. To'lovni qabulxonada yoki ilovada amalga oshirishingiz mumkin. Rahmat! 🙂`;
        if (await sendOnce('stu-pay', `${b.dueDate}:${late ? 'late' : 'day'}:${r.student_id}`, users.get(r.student_id)?.chat_id, text)) n += 1;
    }
    return n;
}

async function homework(ctx) {
    if (!inWindow(ctx.now.minutes, 19, 0, 60)) return 0;
    // Faqat ustoz bugun baholagan guruhlar: baho qo'yilmagan yoki 1–2
    const { rows } = await pool.query(`SELECT m.student_id, m.group_id, s.name, g.data AS g, gr.homework FROM study_group_members m
        JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
        LEFT JOIN study_grades gr ON gr.group_id = m.group_id AND gr.student_id = m.student_id AND gr.date = $1::date
        WHERE m.status = 'active' AND EXISTS (SELECT 1 FROM study_grades x WHERE x.group_id = m.group_id AND x.date = $1::date AND x.homework IS NOT NULL)
          AND (gr.homework IS NULL OR gr.homework <= 2)
          AND EXISTS (SELECT 1 FROM study_attendance a WHERE a.group_id = m.group_id AND a.student_id = m.student_id AND a.date = $1::date AND a.status IN ('present','late'))
          AND (gr.homework IS NOT NULL OR (SELECT COUNT(*) FROM study_grades x WHERE x.group_id = m.group_id AND x.date = $1::date AND x.homework IS NOT NULL)
               >= (SELECT COUNT(*) FROM study_attendance a WHERE a.group_id = m.group_id AND a.date = $1::date AND a.status IN ('present','late')) * 0.8)`, [ctx.now.date]);
    const users = await studentUsers([...new Set(rows.map(r => r.student_id))]);
    let n = 0;
    for (const r of rows) {
        if (await sendOnce('stu-hw', `${ctx.now.date}:${r.group_id}:${r.student_id}`, users.get(r.student_id)?.chat_id,
            `📚 <b>${esc(firstName(r.name))}, bugungi uy vazifasi bajarilmagan</b>\n\n👥 ${esc(r.g?.name)}\n\nKechqurun 30 daqiqa ajrating — keyingi darsga tayyor bo'lib keling. Siz uddalaysiz! 💪`)) n += 1;
    }
    return n;
}

async function grades(ctx) {
    const { rows } = await pool.query(`SELECT gr.student_id, gr.group_id, gr.date::text AS d, gr.homework, gr.activity, s.name, g.data AS g FROM study_grades gr
        JOIN students s ON s.id = gr.student_id JOIN study_groups g ON g.id = gr.group_id
        WHERE gr.graded_at > now() - interval '30 minutes' AND gr.graded_at < now() - interval '3 minutes'
          AND (gr.homework IS NOT NULL OR gr.activity IS NOT NULL)`);
    const users = await studentUsers([...new Set(rows.map(r => r.student_id))]);
    let n = 0;
    for (const r of rows) {
        const parts = [];
        if (r.homework !== null) parts.push(`uy vazifasi — <b>${r.homework}</b>`);
        if (r.activity !== null) parts.push(`faollik — <b>${r.activity}</b>`);
        const top = Math.max(r.homework || 0, r.activity || 0);
        const tail = top >= 5 ? "A'lo! Shunday davom eting 🌟" : top >= 4 ? 'Yaxshi natija! 👏' : "Keyingi darsda yanada yaxshiroq bo'ladi 💪";
        if (await sendOnce('stu-grade', `${r.d}:${r.group_id}:${r.student_id}`, users.get(r.student_id)?.chat_id,
            `📝 <b>${esc(firstName(r.name))}, ustozingiz baholadi</b>\n\n👥 ${esc(r.g?.name)} · ${esc(r.d)}\n${parts.join(', ')}\n\n${tail}`)) n += 1;
    }
    return n;
}

async function trial(ctx) {
    if (!inWindow(ctx.now.minutes, 8, 30, 90) || require('./holidays').isHoliday(ctx.now.date)) return 0;
    const { rows } = await pool.query(`SELECT t.lead_id, t.student_id, t.time_start, s.name, g.data AS g FROM study_trial_slots t
        JOIN students s ON s.id = t.student_id JOIN study_groups g ON g.id = t.group_id
        WHERE t.status = 'scheduled' AND t.trial_date = $1::date`, [ctx.now.date]).catch(() => ({ rows: [] }));
    const users = await studentUsers(rows.map(r => r.student_id));
    let n = 0;
    for (const r of rows) {
        if (await sendOnce('stu-trial', `${ctx.now.date}:${r.lead_id}`, users.get(r.student_id)?.chat_id,
            `🎓 <b>${esc(firstName(r.name))}, bugun sinov darsingiz!</b>\n\n👥 Guruh: ${esc(r.g?.name)}\n🕒 Soat: <b>${esc(r.time_start || r.g?.timeStart || '')}</b>\n📍 Mavr o'quv markazi\n\nDaftar va ruchka olib, 10 daqiqa oldinroq keling. Sizni kutamiz! 🤝`)) n += 1;
    }
    return n;
}

async function monthStats(groupIds, from, to) {
    const { rows } = await pool.query(`SELECT a.student_id, a.group_id, COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE a.status IN ('present','late'))::int AS came FROM study_attendance a
        WHERE a.group_id = ANY($1) AND a.date BETWEEN $2::date AND $3::date GROUP BY a.student_id, a.group_id`, [groupIds, from, to]);
    const { rows: gr } = await pool.query(`SELECT student_id, group_id, AVG(COALESCE(homework, activity))::numeric(3,1) AS avg FROM study_grades
        WHERE group_id = ANY($1) AND date BETWEEN $2::date AND $3::date AND (homework IS NOT NULL OR activity IS NOT NULL) GROUP BY student_id, group_id`, [groupIds, from, to]);
    return { att: rows, grades: gr };
}

async function month(ctx) {
    if (ctx.now.date !== lastDayOfMonth(ctx.now.date) || !inWindow(ctx.now.minutes, 19, 0, 60)) return 0;
    const from = ctx.now.date.slice(0, 8) + '01';
    const { rows: members } = await pool.query(`SELECT m.student_id, m.group_id, s.name, g.data AS g FROM study_group_members m
        JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL
        JOIN bot_users b ON b.student_id = m.student_id AND b.active AND NOT b.blocked WHERE m.status = 'active'`);
    if (!members.length) return 0;
    const st = await monthStats([...new Set(members.map(m => m.group_id))], from, ctx.now.date);
    const coins = await monthCoins([...new Set(members.map(m => m.student_id))], from, ctx.now.date);
    const users = await studentUsers([...new Set(members.map(m => m.student_id))]);
    let n = 0;
    for (const m of members) {
        const a = st.att.find(x => x.student_id === m.student_id && x.group_id === m.group_id);
        const g = st.grades.find(x => x.student_id === m.student_id && x.group_id === m.group_id);
        if (!a && !g) continue;
        const pct = a?.total ? Math.round(a.came * 100 / a.total) : null;
        const lines = [`📊 <b>${esc(firstName(m.name))}, oylik natijangiz</b>`, '', `👥 ${esc(m.g?.name)}`];
        if (pct !== null) lines.push(`✅ Davomat: <b>${pct}%</b> (${a.came}/${a.total} dars)`);
        if (g?.avg) lines.push(`📝 O'rtacha baho: <b>${g.avg}</b>`);
        lines.push(`🪙 Shu oyda coin: <b>${coins.get(m.student_id) || 0}</b>`, '',
            pct !== null && pct >= 90 ? "Zo'r oy bo'ldi — tabriklaymiz! 🏆" : "Yangi oyda bundan ham yaxshiroq natija kutamiz! 💪");
        if (await sendOnce('stu-month', `${from}:${m.group_id}:${m.student_id}`, users.get(m.student_id)?.chat_id, lines.join('\n'))) n += 1;
    }
    return n;
}

// ── Ota-onaga: haftalik hisobot ──
async function parentWeekly(ctx) {
    if (weekdayOf(ctx.now.date) !== 6 || !inWindow(ctx.now.minutes, 19, 30, 60)) return 0;
    const { rows: links } = await pool.query(`SELECT l.student_id, l.chat_id, s.name FROM study_parent_links l JOIN students s ON s.id = l.student_id
        WHERE l.active`).catch(() => ({ rows: [] }));
    if (!links.length) return 0;
    const from = shiftDay(ctx.now.date, -5);
    let n = 0;
    for (const l of links) {
        const { rows: [a] } = await pool.query(`SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE status IN ('present','late'))::int AS came
            FROM study_attendance WHERE student_id = $1 AND date BETWEEN $2::date AND $3::date`, [l.student_id, from, ctx.now.date]);
        const { rows: [g] } = await pool.query(`SELECT AVG(homework)::numeric(3,1) AS hw, AVG(activity)::numeric(3,1) AS act,
            COUNT(*) FILTER (WHERE homework <= 2)::int AS weak FROM study_grades
            WHERE student_id = $1 AND date BETWEEN $2::date AND $3::date`, [l.student_id, from, ctx.now.date]);
        if (!a?.total && !g?.hw && !g?.act) continue;
        const lines = [`👨‍👩‍👧 <b>Hurmatli ota-ona!</b>`, '', `${esc(l.name)}ning shu haftadagi natijalari:`, ''];
        if (a?.total) lines.push(`✅ Davomat: <b>${a.came}/${a.total}</b> dars`);
        if (g?.hw) lines.push(`📚 Uy vazifasi (o'rtacha): <b>${g.hw}</b>`);
        if (g?.act) lines.push(`🙋 Darsdagi faollik (o'rtacha): <b>${g.act}</b>`);
        if (g?.weak) lines.push(`⚠️ Bajarilmagan yoki past baholangan vazifalar: ${g.weak} ta`);
        lines.push('', "Savollar bo'lsa — markazimizga murojaat qiling. Mavr o'quv markazi");
        if (await sendOnce('parent-week', `${ctx.now.date}:${l.student_id}:${l.chat_id}`, l.chat_id, lines.join('\n'))) n += 1;
    }
    return n;
}

// ── O'quv guruhi chatiga ──
async function examTop(ctx, groups) {
    if (!groups.length || !inWindow(ctx.now.minutes, 9, 0, 12 * 60)) return 0;
    const byId = new Map(groups.map(g => [g.id, g]));
    const { rows } = await pool.query(`SELECT e.id, e.group_id, e.title, e.date::text AS d, e.max_score, e.results,
        (SELECT COUNT(*)::int FROM study_group_members m WHERE m.group_id = e.group_id AND m.status = 'active') AS members
        FROM study_exams e WHERE e.deleted_at IS NULL AND e.group_id = ANY($1) AND e.date >= $2::date`, [[...byId.keys()], shiftDay(ctx.now.date, -7)]);
    let n = 0;
    for (const e of rows) {
        const res = Object.entries(e.results || {}).map(([id, v]) => [id, Number(typeof v === 'object' ? v?.score : v)]).filter(([, v]) => Number.isFinite(v));
        if (!res.length) continue;
        const ready = res.length >= e.members || (e.d <= shiftDay(ctx.now.date, -2) && ctx.now.minutes >= 19 * 60);
        if (!ready) continue;
        const top = res.sort((a, b) => b[1] - a[1]).slice(0, 3);
        const { rows: names } = await pool.query('SELECT id, name FROM students WHERE id = ANY($1)', [top.map(t => t[0])]);
        const medal = ['🥇', '🥈', '🥉'];
        const text = [`🏆 <b>Imtihon natijalari: ${esc(e.title)}</b>`, '', `👥 ${esc(byId.get(e.group_id).data.name)}`, '',
            ...top.map(([id, v], i) => `${medal[i]} ${esc(firstName(names.find(x => x.id === id)?.name))} — <b>${v}</b> / ${e.max_score}`),
            '', "Tabriklaymiz! Qolganlar ham o'z natijasini ustozdan bilib olishi mumkin 💪"].join('\n');
        if (await sendOnce('grp-exam', String(e.id), byId.get(e.group_id).chatId, text)) n += 1;
    }
    return n;
}

async function schedule(ctx, groups) {
    if (!groups.length) return 0;
    const byId = new Map(groups.map(g => [g.id, g]));
    const { rows } = await pool.query(`SELECT id, group_id, text FROM study_group_events WHERE kind = 'schedule-changed' AND group_id = ANY($1)
        AND created_at > now() - interval '30 minutes' AND created_at < now() - interval '2 minutes'`, [[...byId.keys()]]);
    let n = 0;
    for (const r of rows) {
        const g = byId.get(r.group_id);
        const text = `📢 <b>Diqqat! Dars jadvali o'zgardi</b>\n\n👥 ${esc(g.data.name)}\n🗓 ${esc(r.text)}${g.data.timeStart ? `\n🕒 Dars vaqti: <b>${esc(g.data.timeStart)}</b>` : ''}\n\nSavollar bo'lsa — ustozingizga yozing.`;
        if (await sendOnce('grp-schedule', String(r.id), g.chatId, text)) n += 1;
    }
    return n;
}

async function groupMonth(ctx, groups) {
    if (!groups.length || ctx.now.date !== lastDayOfMonth(ctx.now.date) || !inWindow(ctx.now.minutes, 19, 30, 60)) return 0;
    const from = ctx.now.date.slice(0, 8) + '01';
    const st = await monthStats(groups.map(g => g.id), from, ctx.now.date);
    let n = 0;
    for (const g of groups) {
        const att = st.att.filter(a => a.group_id === g.id);
        const total = att.reduce((s, a) => s + a.total, 0), came = att.reduce((s, a) => s + a.came, 0);
        const { rows: members } = await pool.query(`SELECT s.id, s.name FROM study_group_members m JOIN students s ON s.id = m.student_id
            WHERE m.group_id = $1 AND m.status = 'active'`, [g.id]);
        const coins = await monthCoins(members.map(m => m.id), from, ctx.now.date);
        const star = members.map(m => ({ name: m.name, c: coins.get(m.id) || 0 })).filter(x => x.c > 0).sort((a, b) => b.c - a.c)[0];
        if (!total && !star) continue;
        const lines = ['📅 <b>Oy yakuni</b>', '', `👥 ${esc(g.data.name)}`];
        if (total) lines.push(`✅ Guruh davomati: <b>${Math.round(came * 100 / total)}%</b>`);
        if (star) lines.push(`🌟 Oy yulduzi: <b>${esc(firstName(star.name))}</b> — ${star.c} coin`);
        lines.push('', "Hammangizga rahmat! Yangi oyda yangi marralar sari 🚀");
        if (await sendOnce('grp-month', `${from}:${g.id}`, g.chatId, lines.join('\n'))) n += 1;
    }
    return n;
}

// Rahbariyat /guruhlarga buyrug'i — bayram/tadbir e'loni barcha bog'langan o'quv guruhlariga
async function broadcast(text, dedupeKey = '') {
    if (dedupeKey && !await ident.rememberSent('grp-bcast', dedupeKey, 0)) return { ok: 0, total: 0, duplicate: true };
    const groups = await linkedGroupChats();
    let ok = 0;
    for (const g of groups) { try { await tg.sendMessage(g.chatId, `📢 ${esc(text)}\n\n<i>Mavr o'quv markazi</i>`); ok += 1; } catch (err) { console.warn('[bot] e\'lon:', g.data.name, err.message); } }
    return { ok, total: groups.length };
}

// CRM'dan (rahbariyat) HTML e'lon — tanlangan yoki barcha bog'langan o'quv guruhlariga, bir nechta xabar ketma-ket
async function announce(messages, groupIds = []) {
    let groups = await linkedGroupChats();
    if (groupIds.length) groups = groups.filter(g => groupIds.includes(g.id) || groupIds.includes(String(g.data.name)));
    const out = [];
    for (const g of groups) {
        let sent = 0, error = '';
        for (const m of messages) {
            try { await tg.sendMessage(g.chatId, m); sent += 1; } catch (err) { error = err.message; break; }
        }
        out.push({ group: g.data.name, sent, error });
    }
    return { groups: out };
}

const PARTS = [
    ['studentAbsence', absence], ['studentPayment', payment], ['studentHomework', homework], ['studentGrade', grades],
    ['studentTrial', trial], ['studentMonth', month], ['parentWeekly', parentWeekly],
];
const GROUP_PARTS = [['groupExamTop', examTop], ['groupSchedule', schedule], ['groupMonth', groupMonth]];
async function run(ctx) {
    const f = ctx.settings.notify;
    let n = 0;
    for (const [flag, fn] of PARTS) {
        if (!f[flag]) continue;
        try { n += await fn(ctx); } catch (err) { console.error(`[bot] ${flag}:`, err.message); }
    }
    if (GROUP_PARTS.some(([flag]) => f[flag])) {
        const groups = await linkedGroupChats();
        for (const [flag, fn] of GROUP_PARTS) {
            if (!f[flag]) continue;
            try { n += await fn(ctx, groups); } catch (err) { console.error(`[bot] ${flag}:`, err.message); }
        }
    }
    return n;
}

module.exports = { run, broadcast, announce, _parts: { absence, payment, homework, grades, trial, month, parentWeekly, examTop, schedule, groupMonth } };
