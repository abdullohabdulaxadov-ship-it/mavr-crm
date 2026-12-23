'use strict';
// Dars yakuni (Abdulloh, 2026-12-23): ochilayotgan guruhda dars tugagach 15 daqiqadan keyin «Sotuv bo'limi» guruhiga —
// kim kelmadi va nega (menejerlar bo'yicha), kim belgilanmay qoldi. Har guruh/kun bir marta. Kalit: notify.attendanceReport (standart YOQIQ).
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const { pool } = require('../db');

const AFTER_MIN = 15, WINDOW = 60;
const esc = s => tg.escapeHtml(String(s ?? ''));
const toMin = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const uzDate = d => `${Number(d.slice(8))}-${MON[Number(d.slice(5, 7)) - 1]}`;
const NO_REASON = "sababi yozilmagan";

async function openingGroups(date) {
    const sg = require('./studyGroups');
    const { rows } = await pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL AND COALESCE((data->>'archived')::boolean, false) = false`);
    return rows.map(r => ({ ...(r.data || {}), id: r.id }))
        .filter(g => g.opening && toMin(g.timeStart) !== null && Array.isArray(g.weekdays) && g.weekdays.length && sg.isLessonDate(g, date))
        .map(g => ({ ...g, start: toMin(g.timeStart), end: toMin(g.timeStart) + (Number(g.duration) || 90) }));
}

// O'sha kungi belgilar (chiqarilgan/o'tkazilganlar ham) + belgilanmagan faol a'zolar
async function rowsOf(groupId, date) {
    const { rows } = await pool.query(`
        SELECT s.id, s.name, a.status, a.note, COALESCE(NULLIF(l.manager_id, ''), NULLIF(s.extra_data->>'managerId', ''), '') AS manager_id, h.name AS manager
          FROM students s
          LEFT JOIN study_attendance a ON a.student_id = s.id AND a.group_id = $1 AND a.date = $2::date
          LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
          LEFT JOIN hr_employees h ON h.id = COALESCE(NULLIF(l.manager_id, ''), NULLIF(s.extra_data->>'managerId', '')) AND COALESCE(h.status, 'active') <> 'inactive'
         WHERE a.status IS NOT NULL OR EXISTS (SELECT 1 FROM study_group_members m WHERE m.group_id = $1 AND m.student_id = s.id AND m.status = 'active'
               AND (m.start_date IS NULL OR m.start_date <= $2::date) AND (m.end_date IS NULL OR m.end_date >= $2::date))
         ORDER BY s.name`, [groupId, date]);
    return rows;
}

function text(g, date, rows, tagOf = () => '') {
    const came = rows.filter(r => r.status === 'present' || r.status === 'late').length;
    const abs = rows.filter(r => r.status === 'absent' || r.status === 'excused'), none = rows.filter(r => !r.status);
    const by = list => { const m = new Map(); for (const r of list) { const k = r.manager ? r.manager_id : ''; if (!m.has(k)) m.set(k, []); m.get(k).push(r); }
        return [...m].sort((a, b) => Number(!a[0]) - Number(!b[0]) || b[1].length - a[1].length); };
    const who = (k, l) => (k ? `👤 ${tagOf(k, l[0].manager) || `<b>${esc(l[0].manager)}</b>`}` : "⚠️ <b>Menejeri yo'q</b>");
    const out = [`🏁 <b>${esc(g.name)}</b> darsi tugadi — ${uzDate(date)}, ${hhmm(g.start)}–${hhmm(g.end)}`, `✅ Keldi: <b>${came}</b> · ❌ Kelmadi: <b>${abs.length}</b>${none.length ? ` · ⏳ Belgilanmagan: <b>${none.length}</b>` : ''}`];
    if (abs.length) { out.push('', "❌ <b>Kelmaganlar va sabablari</b>"); for (const [k, l] of by(abs)) out.push(who(k, l), ...l.map(r => `   • ${esc(r.name)} — ${r.note ? `<b>${esc(r.note)}</b>` : NO_REASON}`)); }
    if (none.length) { out.push('', '⏳ <b>Davomati qilinmagan</b>'); for (const [k, l] of by(none)) out.push(`${who(k, l)}: ${l.map(r => esc(r.name)).join(', ')}`); }
    if (none.length || abs.some(r => !r.note)) out.push('', "Menejerlar: qolganlarini CRM'da belgilang va kelmaganlarning sababini yozing.");
    else if (!abs.length) out.push('', 'Hamma keldi 👏');
    return out.join('\n');
}

async function build(date, groups) {
    const out = [];
    for (const g of groups || await openingGroups(date)) {
        const rows = await rowsOf(g.id, date);
        // Boshlanish sanasi qo'yilmagan va davomat ham yo'q — guruh hali boshlanmagan
        if (!rows.length || (!g.startDate && !rows.some(r => r.status))) continue;
        const tags = new Map();
        for (const id of new Set(rows.map(r => r.manager_id).filter(Boolean))) tags.set(id, (await ident.recipientByEmployeeId(id))?.telegram_id || '');
        out.push({ groupId: g.id, group: g.name, end: g.end, text: text(g, date, rows, (id, n) => (tags.get(id) ? `<a href="tg://user?id=${Number(tags.get(id))}">${esc(n)}</a>` : '')) });
    }
    return out;
}

async function run(ctx) {
    if (ctx.settings.notify.attendanceReport === false) return 0;
    const { date, minutes: t } = ctx.now;
    const due = [];
    for (const g of await openingGroups(date)) if (t >= g.end + AFTER_MIN && t < g.end + AFTER_MIN + WINDOW && !await ident.wasSent('att-report', `${date}:${g.id}`)) due.push(g);
    if (!due.length) return 0;
    const chat = String(ctx.settings.salesGroupChatId || '') || String((await require('./botRequiredChats').resolvedChats().catch(() => [])).find(c => c.key === 'sotuv')?.chatId || '');
    if (!chat) return 0;
    let n = 0;
    for (const m of await build(date, due)) {
        const key = `${date}:${m.groupId}`;
        if (!await ident.rememberSent('att-report', key, chat)) continue;
        try { await tg.sendMessage(chat, m.text); n += 1; } catch (err) { console.warn('[bot] att-report:', err.message); if (!err.unreachable) await ident.forgetSent('att-report', key); }
    }
    return n;
}

module.exports = { run, build, text, openingGroups, rowsOf };
