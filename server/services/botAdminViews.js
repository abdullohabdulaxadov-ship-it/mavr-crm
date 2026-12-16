'use strict';
// 2026-12-15 (Abdulloh): rahbariyat botidagi yangi tugmalar —
//   «🗂 Lidlar»          — tur (target / organik / promo) × kurs: ishlatilmagan (yangi) va biriktirilmagan lidlar
//   «🏫 Guruhlar»        — Ochilayotgan / Mavjud / Hammasi → til → guruhlar: o'quvchi soni, ustoz
//   «🏆 Sotuv natijalari» — bugun har bir sotuvchi: ishlagan lidlar, qo'ng'iroq urinishlari, darsga yozgani, sotuv, keldi/kechikdi, CRM'dagi oxirgi faollik
const tg = require('./telegramApi');
const { pool } = require('../db');

const esc = v => tg.escapeHtml(String(v ?? ''));
const LANGS = ['english', 'german', 'korean', 'pmt'];
const LNAME = { english: '🇬🇧 Ingliz', german: '🇩🇪 Nemis', korean: '🇰🇷 Koreys', pmt: '💼 PMT' };
const TYPES = [['target', '🎯 Target'], ['organic', '🌱 Organik'], ['promo', '🎁 Promo']];
const CLOSED = ['tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
const todayKey = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const hm = d => d ? new Date(new Date(d).getTime() + 5 * 3600e3).toISOString().slice(11, 16) : '';
const norm = s => String(s || '').toLowerCase().replace(/\s+/g, ' ').trim();

// ── Lidlar ──
async function leadsText() {
    const today = todayKey();
    const { rows } = await pool.query(`SELECT COALESCE(NULLIF(lower(lead_type),''),'organic') AS t, COALESCE(language,'') AS l, status,
        (COALESCE(manager_id,'') = '') AS free, ((created_at + interval '5 hours')::date = $1::date) AS today
        FROM leads WHERE deleted_at IS NULL`, [today]);
    const lines = [`🗂 <b>Lidlar — ${today.slice(8, 10)}.${today.slice(5, 7)}</b>`, '<i>yangi = hali ishlatilmagan · biriktirilmagan = menejeri yo\'q (ochiq lidlar)</i>'];
    for (const [t, tl] of TYPES) {
        const all = rows.filter(r => (t === 'organic' ? !['target', 'promo'].includes(r.t) : r.t === t));
        const open = all.filter(r => !CLOSED.includes(r.status));
        const fresh = open.filter(r => r.status === 'yangi-lidlar').length;
        const free = open.filter(r => r.free).length;
        const td = all.filter(r => r.today).length;
        lines.push('', `${tl}: yangi <b>${fresh}</b> · biriktirilmagan <b>${free}</b> · bugun kelgan ${td}`);
        for (const l of LANGS) {
            const o = open.filter(r => r.l === l);
            if (!o.length && !all.some(r => r.l === l && r.today)) continue;
            lines.push(`   ${LNAME[l]}: yangi ${o.filter(r => r.status === 'yangi-lidlar').length} · biriktirilmagan ${o.filter(r => r.free).length} · ochiq ${o.length}`);
        }
    }
    const total = rows.filter(r => !CLOSED.includes(r.status));
    lines.push('', `Jami ochiq: <b>${total.length}</b> · yangi ${total.filter(r => r.status === 'yangi-lidlar').length} · biriktirilmagan ${total.filter(r => r.free).length}`);
    return lines.join('\n');
}

// ── Guruhlar ──
const ST_NAME = { upcoming: '🟡 Ochilayotgan', active: '🟢 Mavjud', all: '📚 Hammasi' };
function stKeyboard() {
    return tg.inlineKeyboard([[{ text: ST_NAME.upcoming, callback_data: 'ag:s:upcoming' }, { text: ST_NAME.active, callback_data: 'ag:s:active' }, { text: ST_NAME.all, callback_data: 'ag:s:all' }]]);
}
async function groupsData() {
    const sg = require('./studyGroups');
    const [{ rows: gs }, settings, { rows: mem }, { rows: emps }] = await Promise.all([
        pool.query('SELECT * FROM study_groups WHERE deleted_at IS NULL'),
        sg.getSettings ? sg.getSettings().catch(() => ({})) : {},
        pool.query("SELECT group_id, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE data->>'temporary' = 'true')::int AS t FROM study_group_members WHERE status <> 'archived' GROUP BY group_id"),
        pool.query('SELECT id, name FROM hr_employees'),
    ]);
    const { rows: stu } = await pool.query(`SELECT m.group_id, s.name, m.data->>'temporary' AS temp, COALESCE(hm.name, sm.name, '') AS manager
        FROM study_group_members m JOIN students s ON s.id = m.student_id
        LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
        LEFT JOIN sales_managers sm ON sm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
        LEFT JOIN hr_employees hm ON hm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
        WHERE m.status <> 'archived' ORDER BY s.name`).catch(() => ({ rows: [] }));
    const courses = settings?.courses || [];
    const rooms = settings?.rooms || [];
    return gs.map(r => sg.rowToGroup ? sg.rowToGroup(r) : { ...(r.data || {}), id: r.id }).filter(g => g && !g.archived).map(g => {
        const c = courses.find(x => x.id === g.courseId);
        const n = String(g.name || '').trim();
        let lang = String(c?.lang || g.salesLang || '').toLowerCase();
        if (!LANGS.includes(lang)) lang = /^PMT/i.test(n) ? 'pmt' : /^D\s*\d/i.test(n) ? 'german' : /^K\s*\d/i.test(n) ? 'korean' : /^A\s*-?\d/i.test(n) ? 'english' : '';
        const st = g.opening ? 'upcoming' : (sg.groupStatus ? sg.groupStatus(g) : 'active');
        const m = mem.find(x => x.group_id === g.id) || {};
        return { ...g, students: stu.filter(x => x.group_id === g.id), lang, st: st === 'upcoming' ? 'upcoming' : st === 'finished' ? 'finished' : 'active', n: m.n || 0, tmp: m.t || 0,
            teacher: emps.find(e => e.id === g.teacherId)?.name || '', room: rooms.find(x => x.id === g.roomId) };
    }).filter(g => g.st !== 'finished');
}
async function groupsCallback(query, botUser, data) {
    const [, op, st = 'all', lang = ''] = String(data).split(':');
    const chatId = query.message?.chat?.id || botUser.chat_id;
    const mid = query.message?.message_id;
    const list = (await groupsData()).filter(g => st === 'all' || g.st === st);
    let text; let kb;
    if (op === 's') {
        text = `🏫 <b>${ST_NAME[st] || 'Guruhlar'} guruhlar</b> — tilni tanlang`;
        const row = LANGS.map(l => ({ text: `${LNAME[l]} · ${list.filter(g => g.lang === l).length}`, callback_data: `ag:l:${st}:${l}` }));
        kb = tg.inlineKeyboard([row.slice(0, 2), row.slice(2), [{ text: '‹ Orqaga', callback_data: 'ag:b' }]]);
    } else if (op === 'l') {
        const gs = list.filter(g => g.lang === lang).sort((a, b) => String(a.name).localeCompare(String(b.name), 'uz', { numeric: true }));
        const total = gs.reduce((s, g) => s + g.n, 0);
        const lines = [`🏫 <b>${ST_NAME[st] || ''} · ${LNAME[lang] || lang}</b> — ${gs.length} ta guruh, ${total} o'quvchi`, ''];
        for (const g of gs) {
            const cap = Number(g.target) || g.room?.capacity || 0;
            const when = g.st === 'upcoming' ? ` · 🚀 ${g.startDate ? `${g.startDate.slice(8, 10)}.${g.startDate.slice(5, 7)}` : 'sana yo\'q'}` : '';
            lines.push(`<b>${esc(g.name)}</b>${g.level ? ` · ${esc(g.level)}` : ''} — 👥 <b>${g.n}</b>${cap ? `/${cap}` : ''}${g.tmp ? ` (${g.tmp} vaqtinchalik)` : ''}`);
            lines.push(`   👨‍🏫 ${esc(g.teacher || 'Ustoz belgilanmagan')}${g.timeStart ? ` · ${esc(g.days === 'toq' ? 'Toq' : g.days === 'juft' ? 'Juft' : '')} ${esc(g.timeStart)}` : ''}${g.room?.name ? ` · ${esc(g.room.name)}` : ''}${when}`);
            // 2026-12-16 (Abdulloh): har o'quvchi — kimniki (sotuv menejeri)
            (g.students || []).forEach((x, i) => lines.push(`      ${i + 1}. ${esc(x.name)}${x.temp === 'true' ? ' ⏳' : ''} — <i>${esc(x.manager ? x.manager.split(' ')[0] : 'menejer yo\'q')}</i>`));
            lines.push('');
        }
        if (!gs.length) lines.push("Bu tilda guruh yo'q.");
        if ((g => g)(gs).some(g => g.students?.length)) lines.push("⏳ — vaqtinchalik (to'lov kutilmoqda)");
        // Telegram 4096 belgi chegarasi: uzun ro'yxat bir nechta xabarga bo'linadi (oxirgisi tugmalar bilan)
        const chunks = []; let cur = '';
        for (const ln of lines) { if ((cur + ln).length > 3800) { chunks.push(cur); cur = ''; } cur += ln + '\n'; }
        chunks.push(cur);
        if (chunks.length > 1) {
            await tg.answerCallbackQuery(query.id);
            for (const c of chunks.slice(0, -1)) await tg.sendMessage(chatId, c);
            await tg.sendMessage(chatId, chunks[chunks.length - 1], { reply_markup: tg.inlineKeyboard([[{ text: '‹ Tillar', callback_data: `ag:s:${st}` }, { text: '‹ Boshiga', callback_data: 'ag:b' }]]) });
            return null;
        }
        text = chunks[0];
        kb = tg.inlineKeyboard([[{ text: '‹ Tillar', callback_data: `ag:s:${st}` }, { text: '‹ Boshiga', callback_data: 'ag:b' }]]);
    } else {
        text = '🏫 <b>Guruhlar</b> — qaysi ro\'yxat kerak?';
        kb = stKeyboard();
    }
    await tg.answerCallbackQuery(query.id);
    if (mid) await tg.editMessageText(chatId, mid, text, { reply_markup: kb }).catch(() => tg.sendMessage(chatId, text, { reply_markup: kb }));
    else await tg.sendMessage(chatId, text, { reply_markup: kb });
    return null;
}
async function groupsStart() {
    return { text: '🏫 <b>Guruhlar</b> — qaysi ro\'yxat kerak?', reply_markup: stKeyboard() };
}

// ── Sotuv natijalari (bugun) ──
async function salesResultsText(deps) {
    const today = todayKey();
    const { rows: emps } = await pool.query("SELECT id, name, role, status FROM hr_employees WHERE COALESCE(status,'') <> 'inactive' AND role IN ('sotuv-menejeri','rop')");
    const [{ rows: audit }, { rows: comm }, { rows: sess }, rop, att] = await Promise.all([
        pool.query(`SELECT actor_name, COUNT(DISTINCT lead_id)::int AS leads,
              COUNT(DISTINCT lead_id) FILTER (WHERE snapshot->'after'->>'status' = 'sinov-darsida' AND COALESCE(snapshot->'before'->>'status','') <> 'sinov-darsida')::int AS enrolled
            FROM lead_audit WHERE (created_at + interval '5 hours')::date = $1::date GROUP BY actor_name`, [today]),
        pool.query(`SELECT c->>'author' AS author, COUNT(*)::int AS n, COUNT(*) FILTER (WHERE c->>'type' = 'contact-fail')::int AS fail
            FROM leads l, jsonb_array_elements(CASE WHEN left(btrim(l.comments::text), 1) = '[' THEN l.comments::jsonb ELSE '[]'::jsonb END) c
            WHERE l.deleted_at IS NULL AND l.updated_at > now() - interval '2 days'
              AND (CASE WHEN (c->>'createdAt') ~ '^\\d{4}-\\d{2}-\\d{2}T' THEN (((c->>'createdAt')::timestamptz + interval '5 hours')::date = $1::date) ELSE false END)
            GROUP BY 1`, [today]).catch(() => ({ rows: [] })),
        pool.query(`SELECT u.name, MAX(s.last_seen) AS last FROM sessions s JOIN users u ON u.id = s.user_id
            WHERE (s.last_seen + interval '5 hours')::date = $1::date GROUP BY u.name`, [today]).catch(() => ({ rows: [] })),
        deps.ropOverview().catch(() => null),
        deps.attendanceToday().catch(() => null),
    ]);
    const by = (list, key, name) => list.filter(x => norm(x[key]) === norm(name));
    const rowsOut = emps.map(e => {
        const a = by(audit, 'actor_name', e.name).reduce((s, x) => ({ leads: s.leads + x.leads, enrolled: s.enrolled + x.enrolled }), { leads: 0, enrolled: 0 });
        const c = by(comm, 'author', e.name).reduce((s, x) => ({ n: s.n + x.n, fail: s.fail + x.fail }), { n: 0, fail: 0 });
        const last = by(sess, 'name', e.name).map(x => x.last).sort().pop();
        const m = rop?.managers?.find(x => x.id === e.id);
        const at = att?.rows?.find(r => String(r.employee?.trackId) === String(e.id))?.summary;
        return { e, ...a, notes: c.n, fail: c.fail, last, deals: m?.today?.deals || 0, sum: m?.today?.sum || 0, at };
    }).sort((x, y) => y.sum - x.sum || y.deals - x.deals || y.leads - x.leads);
    const money = v => `${Math.round(v).toLocaleString('ru-RU').replace(/,/g, ' ')} so'm`;
    const lines = [`🏆 <b>Sotuv natijalari — ${today.slice(8, 10)}.${today.slice(5, 7)}</b>`, ''];
    for (const r of rowsOut) {
        const s = r.at;
        const atTxt = !s ? '' : s.firstIn ? `${s.lateMinutes ? `🟡 kechikdi +${s.lateMinutes} daq` : '🟢 o\'z vaqtida'} (${s.firstIn}${s.lastOut ? `–${s.lastOut}` : ''})` : (s.liveStatus === 'absent' ? '🔴 kelmadi' : s.liveStatus === 'day-off' ? '🛌 dam olish' : s.liveStatus === 'leave' ? "🌴 ta'tilda" : '⏳ hali kelmagan');
        lines.push(`<b>${esc(r.e.name)}</b>${r.e.role === 'rop' ? ' (ROP)' : ''}`);
        lines.push(`   📋 Ishlagan lid: <b>${r.leads}</b> · 📵 olmagan: ${r.fail} · 💬 izoh: ${r.notes}`);
        lines.push(`   🎓 Darsga yozgan: <b>${r.enrolled}</b> · 💰 Sotuv: <b>${r.deals}</b>${r.sum ? ` (${money(r.sum)})` : ''}`);
        lines.push(`   ${atTxt || '⏰ davomat yo\'q'}${r.last ? ` · 💻 CRM'da oxirgi: ${hm(r.last)}` : ''}`);
        lines.push('');
    }
    if (!rowsOut.length) lines.push("Sotuv xodimlari topilmadi.");
    const tot = rowsOut.reduce((s, r) => ({ l: s.l + r.leads, d: s.d + r.deals, s: s.s + r.sum, e: s.e + r.enrolled }), { l: 0, d: 0, s: 0, e: 0 });
    lines.push(`Jami: lid ${tot.l} · darsga yozildi ${tot.e} · sotuv ${tot.d}${tot.s ? ` (${money(tot.s)})` : ''}`);
    return lines.join('\n').slice(0, 4000);
}

module.exports = { leadsText, groupsStart, groupsCallback, salesResultsText, isOurCallback: d => String(d).startsWith('ag:') };
