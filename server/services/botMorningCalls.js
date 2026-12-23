'use strict';
// Ertalabki qo'ng'iroq ro'yxati (Abdulloh, 2026-12-23): har kuni soat 09:00 da bugun darsi bor guruhlardagi
//   🆕 hali biror darsga kelmagan (yangi / ochilayotgan guruh) va 🚫 oxirgi 2 darsni ketma-ket qoldirgan o'quvchilar.
//   1) har sotuv menejeriga — faqat o'z o'quvchilari (vaqt, guruh, ism, telefon);
//   2) har ROP'ga — o'z jamoasi menejerlari bo'yicha; 3) «Sotuv bo'limi» guruhiga — hamma menejer belgilanib, to'liq ro'yxat;
//   4) «Boshqaruv» guruhiga — ROP'lar belgilanib, qisqa hisobot (faqat sonlar).
// Kalit: notify.morningCalls (standart YOQIQ). Dars bo'lmagan kun yoki ro'yxat bo'sh bo'lsa — hech narsa yuborilmaydi.
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const { pool } = require('../db');

const AT = 540, WINDOW = 40; // 09:00 (server o'chib yonsa 09:40 gacha)
const NEW_DAYS = 14;
const CLOSED = new Set(['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar', 'sifatsiz-lid']);
const esc = s => tg.escapeHtml(String(s ?? ''));
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';
const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const uzDate = d => `${Number(d.slice(8))}-${MON[Number(d.slice(5, 7)) - 1]}`;
function phoneOf(v) {
    let d = String(v || '').replace(/\D/g, ''); if (d.length === 9) d = '998' + d;
    return /^998\d{9}$/.test(d) ? `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}` : (d ? `+${d}` : 'telefoni yo\'q');
}

// marks — yangisidan eskisiga. null = qo'ng'iroq kerak emas
function reasonOf({ marks, isNew }) {
    const came = marks.some(s => s === 'present' || s === 'late');
    let missed = 0; for (const s of marks) { if (s !== 'absent' && s !== 'excused') break; missed += 1; }
    if (!marks.length) return isNew ? { kind: 'new', text: 'birinchi darsi' } : null;
    if (missed >= 2) return { kind: 'missed', text: `${missed} dars ketma-ket kelmadi` };
    if (!came && missed === 1) return { kind: 'new', text: 'birinchi darsiga kelmadi' };
    return null;
}

async function collect(date) {
    const sg = require('./studyGroups');
    const { rows } = await pool.query(`
        SELECT m.student_id, m.group_id, m.start_date::text AS start_date, (m.data->>'temporary') = 'true' AS temporary, s.name,
               COALESCE(NULLIF(l.phone, ''), s.phone) AS phone, l.status AS lead_status, g.data AS g,
               COALESCE(NULLIF(l.manager_id, ''), NULLIF(s.extra_data->>'managerId', ''), '') AS manager_id,
               ARRAY(SELECT a.status FROM study_attendance a WHERE a.student_id = m.student_id AND a.date < $1::date ORDER BY a.date DESC LIMIT 60) AS marks,
               EXISTS (SELECT 1 FROM study_attendance x WHERE x.group_id = g.id) AS held
          FROM study_group_members m
          JOIN students s ON s.id = m.student_id
          JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL AND COALESCE((g.data->>'archived')::boolean, false) = false
          LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
         WHERE m.status = 'active' AND (m.start_date IS NULL OR m.start_date <= $1::date) AND (m.end_date IS NULL OR m.end_date >= $1::date)`, [date]);
    const newFrom = new Date(Date.parse(date + 'T12:00:00Z') - NEW_DAYS * 864e5).toISOString().slice(0, 10);
    const seen = new Set(); const out = [];
    for (const r of rows) {
        const g = { ...(r.g || {}), id: r.group_id };
        if (CLOSED.has(r.lead_status) || !g.timeStart || !(Array.isArray(g.weekdays) && g.weekdays.length) || !sg.isLessonDate(g, date)) continue;
        if (g.opening && !g.startDate && r.held === false) continue; // ochilish sanasi yo'q, dars bo'lmagan — hali boshlanmagan
        const why = reasonOf({ marks: r.marks || [], isNew: Boolean(r.temporary || g.opening || (r.start_date && r.start_date >= newFrom)) });
        const k = `${r.student_id}:${r.group_id}`;
        if (!why || seen.has(k)) continue; seen.add(k);
        out.push({ name: r.name || 'Nomsiz', phone: phoneOf(r.phone), group: g.name || '', time: g.timeStart, managerId: r.manager_id, ...why });
    }
    return out.sort((a, b) => a.time.localeCompare(b.time) || a.group.localeCompare(b.group, 'uz', { numeric: true }) || a.name.localeCompare(b.name, 'uz'));
}

const count = list => { const n = list.filter(x => x.kind === 'new').length, m = list.length - n;
    return [n ? `🆕 ${n} yangi` : '', m ? `🚫 ${m} kelmayotgan` : ''].filter(Boolean).join(' · '); };
function listText(list) {
    const by = new Map();
    for (const x of list) { const k = `🕐 <b>${esc(x.time)}</b> · ${esc(x.group)}`; if (!by.has(k)) by.set(k, []); by.get(k).push(x); }
    return [...by].map(([h, arr]) => [h, ...arr.map(x => `${x.kind === 'new' ? '🆕' : '🚫'} ${esc(x.name)} — ${esc(x.phone)} <i>(${x.text})</i>`)].join('\n')).join('\n\n');
}
const tag = (u, name) => (u?.telegram_id ? `<a href="tg://user?id=${Number(u.telegram_id)}">${esc(name)}</a>` : `<b>${esc(name)}</b>`);

// Hamma xabarlar matni (yubormasdan) — yuborish ham, ko'rib chiqish (GET /api/bot/morning-calls) ham shundan
async function build(date, settings = {}) {
    const items = await collect(date);
    const { rows: emps } = await pool.query("SELECT id, name FROM hr_employees WHERE COALESCE(status, 'active') <> 'inactive'");
    // «Anonim ROP» — 3-komandaning vaqtinchalik (egasiz) rahbar yozuvi: xabarda jamoa nomi bilan
    const nameOf = new Map(emps.map(e => [String(e.id), /^anonim\b/i.test(e.name || '') ? '3-komanda' : e.name]));
    const teams = await require('./staffTeam').effectiveTeams(pool).catch(() => ({}));
    const byMgr = new Map(); const orphans = [];
    for (const x of items) { if (!nameOf.has(x.managerId)) { orphans.push(x); continue; } if (!byMgr.has(x.managerId)) byMgr.set(x.managerId, []); byMgr.get(x.managerId).push(x); }
    const mgrs = [...byMgr].map(([id, list]) => ({ id, name: nameOf.get(id), list })).sort((a, b) => a.name.localeCompare(b.name, 'uz'));
    const users = new Map();
    const ropIds = Object.keys(teams).filter(id => nameOf.has(id));
    for (const id of new Set([...mgrs.map(m => m.id), ...ropIds])) users.set(id, await ident.recipientByEmployeeId(id));
    const day = uzDate(date); const out = [];
    if (!items.length) return out;

    for (const m of mgrs) out.push({ to: m.name, kind: 'mgr', key: m.id, chatId: users.get(m.id)?.chat_id || '', user: users.get(m.id),
        text: `☎️ <b>${esc(firstName(m.name))}, bugun bog'laning — ${day}</b>\nQuyidagilarning bugun darsi bor. Darsgacha qo'ng'iroq qilib, kelishini aniqlang: <b>${m.list.length} ta</b> (${count(m.list)})\n\n${listText(m.list)}\n\nGaplashgach natijasini CRM'da izohga yozing.` });

    const inTeam = new Set(); const ropRows = [];
    for (const id of ropIds) {
        const mine = mgrs.filter(m => m.id === id || (teams[id] || []).map(String).includes(m.id));
        mine.forEach(m => inTeam.add(m.id));
        if (!mine.length) continue;
        ropRows.push({ id, name: nameOf.get(id), mine });
        const others = mine.filter(m => m.id !== id); // o'z o'quvchilari unga menejer sifatida alohida boradi
        if (others.length) out.push({ to: `ROP ${nameOf.get(id)}`, kind: 'rop', key: id, chatId: users.get(id)?.chat_id || '', user: users.get(id),
            text: `☎️ <b>Jamoangiz bugun bog'lanishi kerak — ${day}</b>\nJami: <b>${others.reduce((s, m) => s + m.list.length, 0)} ta</b> o'quvchi. Menejerlaringiz darsgacha qo'ng'iroq qilganini nazorat qiling.\n\n${others.map(m => `👤 <b>${esc(m.name)}</b> — ${m.list.length} ta\n${listText(m.list)}`).join('\n\n➖➖➖\n\n')}` });
    }
    const chats = await require('./botRequiredChats').resolvedChats().catch(() => []);
    const chat = k => String(chats.find(c => c.key === k)?.chatId || '');
    out.push({ to: "Sotuv bo'limi", kind: 'group', key: 'sotuv', chatId: String(settings.salesGroupChatId || '') || chat('sotuv'),
        text: `☎️ <b>Bugun bog'lanish kerak bo'lgan o'quvchilar — ${day}</b>\nJami <b>${items.length} ta</b> (${count(items)}). Har kim o'z ro'yxatiga darsgacha qo'ng'iroq qilsin.\n\n${
            [...mgrs.map(m => `👤 ${tag(users.get(m.id), m.name)} — ${m.list.length} ta\n${listText(m.list)}`), ...(orphans.length ? [`⚠️ <b>Menejeri yo'q</b> — ${orphans.length} ta\n${listText(orphans)}`] : [])].join('\n\n➖➖➖\n\n')}` });
    const line = m => `   • ${esc(m.name)} — <b>${m.list.length}</b> ta (${count(m.list)})`;
    const loose = mgrs.filter(m => !inTeam.has(m.id));
    out.push({ to: 'Boshqaruv', kind: 'group', key: 'boshqaruv', chatId: chat('boshqaruv'),
        text: [`⚠️ <b>Darsga kelmayotgan va yangi o'quvchilar — ${day}</b>`, `Bugun darsi bor <b>${items.length} ta</b> o'quvchi bilan bog'lanish kerak (${count(items)}).`, '',
            ...ropRows.flatMap(r => [`👤 ${tag(users.get(r.id), r.name)}`, ...r.mine.map(line), '']),
            ...(loose.length ? ['👥 <b>ROP biriktirilmagan menejerlar</b>', ...loose.map(line), ''] : []),
            ...(orphans.length ? [`❗️ Menejeri yo'q: <b>${orphans.length}</b> ta`, ''] : []),
            `Sotuv bo'limi rahbarlari: menejerlarni yig'ib ogohlantiring — darsgacha hammasi bilan bog'lanilsin. Ro'yxatlar menejerlarga va «Sotuv bo'limi» guruhiga yuborildi.`].join('\n') });
    return out;
}

async function run(ctx) {
    if (ctx.settings.notify.morningCalls === false) return 0;
    const t = ctx.now.minutes;
    if (t < AT || t >= AT + WINDOW) return 0;
    const date = ctx.now.date;
    if (await ident.wasSent('morning-calls-day', date)) return 0;
    let n = 0, failed = 0;
    for (const m of await build(date, ctx.settings)) {
        if (!m.chatId) { console.warn(`[bot] morning-calls: ${m.to} botga ulanmagan`); continue; }
        const key = `${date}:${m.kind}:${m.key}`;
        if (!await ident.rememberSent('morning-calls', key, m.chatId)) continue;
        try { await tg.sendMessage(m.chatId, m.text); n += 1; } catch (err) {
            console.warn(`[bot] morning-calls ${m.to}:`, err.message);
            if (err.unreachable) continue;
            failed += 1; await ident.forgetSent('morning-calls', key);
        }
    }
    if (!failed) await ident.rememberSent('morning-calls-day', date, 0);
    return n;
}

module.exports = { run, build, collect, reasonOf, phoneOf, listText };
