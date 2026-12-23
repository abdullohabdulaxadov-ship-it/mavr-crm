'use strict';
// Jonli kuzatuv (Abdulloh, 2026-12-07 06:28: «sotuv bo'limi harakati tracking bo'lib kelib tursin — admin,
// ROP, sotuv menejerining o'ziga, boshqaruvchiga; kim keldi, kim kelmadi; HR botdan ariza ham»).
// Kalitlar (standart O'CHIQ):
//   notify.leadLive     — lid harakatlari: yangi lid, menejerga biriktirildi/almashdi, bosqich o'zgardi.
//                         Menejerga — o'ziga biriktirilgan lid; ROP'ga — o'z jamoasi (salesTeams) va menejersiz lidlar;
//                         rahbariyatga (admin: rahbar, boshqaruvchi) — hammasi. Telefon — faqat lid berilgani haqidagi xabarda (2026-12-23).
//   notify.staffArrivals — xodimlar davomati (Face ID): har kelgan / ketgan xodim — rahbariyatga, sotuvchilar — o'z ROP'iga ham;
//                         kechikkan alohida belgilanadi; ish boshlanishidan 30 daq keyin «kelmaganlar» ro'yxati.
//   notify.hrApplications — HR botdan yangi ariza (hr_candidates) — rahbariyat va HR xodimlariga.
// Birinchi ishga tushishda lidlarning hozirgi holati jim yoziladi (eski harakatlar to'kilmaydi).

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const data = require('./botData');
const { pool } = require('../db');

const esc = s => tg.escapeHtml(String(s ?? ''));
// Doskadagi (2026-12-07) birlashgan ustun va punkt nomlari bilan
const STAGE = {
    'yangi-lidlar': 'Yangi lid', 'boglanishga-urinilmoqda': 'Urinilmoqda · Telefonni olmadi', 'malumot-berildi': 'Urinilmoqda · Oldi, gaplashdik',
    boglanildi: 'Urinilmoqda · Oldi, gaplashdik', 'level-testga-yozildi': 'Tashrif · Yozildi', 'testga-yozildi': 'Tashrif · Yozildi',
    kelmadi: 'Tashrif · Kelmadi', 'testga-kelmadi': 'Tashrif · Kelmadi', 'test-topshirdi': 'Tashrif · Keldi', 'yonalish-tanlandi': "Tashrif · Keldi (yo'nalish tanlandi)",
    'sinov-darsida': 'Darsga yozildi', 'qaror-jarayonida': "Qarorda · O'ylab ko'ryapti", 'keyin-oqimoqchi': "Keyin o'qimoqchi",
    'tolov-kutilyapti': "To'lov · Qarzdor", 'tolov-jarayonida': "Faollashtirish · To'lov", 'tolov-yopildi': "To'lov · To'liq to'landi",
    'muvaffaqiyatsiz-sotuv': 'Muvaffaqiyatsiz sotuv', 'sifatsiz-lidlar': 'Sifatsiz lid',
};
const ICON = { 'tolov-yopildi': '💰', 'tolov-jarayonida': '💳', 'level-testga-yozildi': '📅', 'sinov-darsida': '🎓', 'muvaffaqiyatsiz-sotuv': '❌', 'sifatsiz-lidlar': '🗑', kelmadi: '⚠️' };
const stage = s => STAGE[s] || s || '—';

// Lid tafsilotlari (Abdulloh, 2026-12-07 16:13: turi, tanlangan punkt va sabablar ham chiqsin). Telefon raqami yo'q.
const TYPE = { organic: 'Organik', target: 'Target', promo: 'Promo' };
const SURVEY = { level: 'Daraja', who: 'Kim uchun', age: 'Yoshi', gender: 'Jinsi', region: 'Hudud', goal: 'Maqsad', purpose: 'Maqsad', school: 'Maktab', grade: 'Sinf' };
function parseJson(v, d) { if (v && typeof v === 'object') return v; try { return JSON.parse(v || ''); } catch { return d; } }
function leadType(r) {
    const t = TYPE[String(r.lead_type || '').toLowerCase()] || '';
    const src = String(r.source || '').trim();
    return [t, src && src.toLowerCase() !== t.toLowerCase() ? src : ''].filter(Boolean).join(' · ') || '—';
}
function detailLines(r) {
    const x = parseJson(r.extra_data, {}) || {};
    const comments = (parseJson(r.comments, []) || []).filter(c => c && typeof c === 'object').sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || '')));
    const out = [];
    const st = r.status;
    if (st === 'boglanishga-urinilmoqda') {
        const cf = [...comments].reverse().find(c => c.type === 'contact-fail');
        if (cf?.reason || cf?.text) out.push(`📵 Natija: <b>${esc(cf.reason || cf.text)}</b>`);
    }
    if (st === 'sifatsiz-lidlar' && x.sifatsizReason?.label) out.push(`🗒 Sabab: <b>${esc(x.sifatsizReason.label)}</b>`);
    if (st === 'muvaffaqiyatsiz-sotuv' && (x.failedSaleReason?.label || x.failedReason)) out.push(`🗒 Sabab: <b>${esc(x.failedSaleReason?.label || x.failedReason)}</b>`);
    if (st === 'yonalish-tanlandi' && x.direction) out.push(`🎯 Yo'nalish: <b>${esc(x.direction)}</b>`);
    if ((st === 'level-testga-yozildi' || st === 'testga-yozildi') && x.pmtTest?.testDate) out.push(`📅 Tashrif: <b>${esc(x.pmtTest.testDate)}${x.pmtTest.testTime ? ' ' + esc(x.pmtTest.testTime) : ''}</b>`);
    if (st === 'malumot-berildi' || st === 'boglanildi') {
        const sv = x.connectedSurvey || x.englishSurvey || {};
        const parts = Object.entries(sv).filter(([k, v]) => SURVEY[k] && v && typeof v !== 'object').slice(0, 5).map(([k, v]) => `${SURVEY[k]}: ${esc(v)}`);
        if (parts.length) out.push(`📝 ${parts.join(' · ')}`);
    }
    if (st === 'tolov-yopildi' || st === 'tolov-jarayonida') {
        const amt = Number(x.paymentAmount || x.amount || 0);
        if (amt > 0) out.push(`💵 Summa: <b>${amt.toLocaleString('ru-RU').replace(/,/g, ' ')} so'm</b>`);
    }
    const last = [...comments].reverse().find(c => (c.type === 'comment' || !c.type) && String(c.text || '').trim());
    if (last) out.push(`💬 «${esc(String(last.text).trim().slice(0, 200))}»${last.author ? ` — ${esc(last.author)}` : ''}`);
    return out;
}

// 2026-12-15 (Abdulloh): «Darsga yozildi» / Faollashtirish xabarida guruh ma'lumotlari ham kelsin
const CAT = { '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' };
const DAYS = { toq: 'Toq · Du-Chor-Ju', juft: 'Juft · Se-Pa-Sha', daily: 'Har kuni' };
const WD = ['Ya', 'Du', 'Se', 'Cho', 'Pa', 'Ju', 'Sha'];
const uzDate = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${Number(m[3])}-${['yanvar','fevral','mart','aprel','may','iyun','iyul','avgust','sentabr','oktabr','noyabr','dekabr'][Number(m[2]) - 1]}` : ''; };
async function enrollLines(r) {
    const x = parseJson(r.extra_data, {}) || {};
    const e = x.enroll;
    if (!e?.groupId || !['sinov-darsida', 'tolov-jarayonida'].includes(r.status)) return [];
    try {
        const sg = require('./studyGroups');
        const { rows: [row] } = await pool.query('SELECT * FROM study_groups WHERE id = $1', [e.groupId]);
        if (!row) return e.groupName ? [`🏫 Guruh: <b>${esc(e.groupName)}</b>`] : [];
        const g = sg.rowToGroup ? sg.rowToGroup(row) : { ...(row.data || {}), id: row.id };
        const opening = (sg.groupStatus ? sg.groupStatus(g) : (g.opening ? 'upcoming' : 'active')) === 'upcoming';
        const [{ rows: [t] }, { rows: [cnt] }] = await Promise.all([
            pool.query('SELECT name FROM hr_employees WHERE id = $1', [g.teacherId || '']),
            pool.query("SELECT COUNT(*)::int AS n, COUNT(*) FILTER (WHERE data->>'temporary' = 'true')::int AS t FROM study_group_members WHERE group_id = $1 AND status <> 'archived'", [g.id]).catch(() => ({ rows: [{}] })),
        ]);
        let room = '';
        try { const st = sg.getSettings ? await sg.getSettings() : null; room = (st?.rooms || []).find(q => q.id === g.roomId)?.name || ''; } catch { /* xona ixtiyoriy */ }
        const dur = Number(g.duration) || 90;
        const tEnd = g.timeStart ? (m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`)(Number(g.timeStart.slice(0, 2)) * 60 + Number(g.timeStart.slice(3, 5)) + dur) : '';
        const days = DAYS[g.days] || (Array.isArray(g.weekdays) && g.weekdays.length ? g.weekdays.map(d => WD[d] || d).join('-') : '');
        const out = [`🏫 Guruh: <b>${esc(g.name || e.groupName || '—')}</b>${opening ? ' · 🟡 ochilayotgan' : ''}${g.level ? ` · ${esc(g.level)}` : ''}`];
        const sched = [days, g.timeStart ? `${g.timeStart}–${tEnd}` : '', room].filter(Boolean).join(' · ');
        if (sched) out.push(`🗓 ${esc(sched)}`);
        out.push(`👨‍🏫 Ustoz: <b>${esc(t?.name || 'belgilanmagan')}</b>`);
        if (opening) out.push(`🚀 Ochilish: <b>${esc(uzDate(g.startDate) || 'sana belgilanmagan')}</b>`);
        else if (g.startDate) out.push(`📅 Boshlangan: ${esc(uzDate(g.startDate))}`);
        if (cnt?.n != null) out.push(`👥 Guruhda: <b>${cnt.n}</b> o'quvchi${cnt.t ? ` (${cnt.t} vaqtinchalik)` : ''}`);
        const cat = CAT[e.category] || e.category;
        if (cat) out.push(`🏷 Toifa: <b>${esc(cat)}</b>${e.category !== 'naqd' ? (e.confirmedAt ? ` · tasdiqlangan ${esc(uzDate(e.confirmedAt))}` : (e.registered ? ' · ro\'yxatdan o\'tgan' : ' · tasdiqlanmagan')) : ''}`);
        return out;
    } catch { return e.groupName ? [`🏫 Guruh: <b>${esc(e.groupName)}</b>`] : []; }
}

async function sendOnce(kind, key, chatId, text) {
    if (!chatId || !await ident.rememberSent(kind, key, chatId)) return false;
    try { await tg.sendMessage(chatId, text); return true; } catch (err) {
        if (!err.unreachable) await ident.forgetSent(kind, key);
        return false;
    }
}
// Ishdan ketgan (HR status=inactive) xodimga hech narsa bormaydi
async function recipients(roles) {
    const users = await ident.recipientsByRole(roles);
    const ids = users.map(u => u.employee_id).filter(Boolean);
    if (!ids.length) return users;
    const { rows } = await pool.query("SELECT id FROM hr_employees WHERE id = ANY($1) AND status = 'inactive'", [ids]);
    const gone = new Set(rows.map(r => r.id));
    return users.filter(u => !gone.has(u.employee_id));
}
async function teams() {
    try { return await require('./staffTeam').effectiveTeams(pool); } catch { return {}; }
}
function ropsOf(managerId, teamMap) {
    if (!managerId) return null; // menejersiz — hamma ROP
    return Object.entries(teamMap).filter(([rop, list]) => rop === managerId || list.includes(managerId)).map(([rop]) => rop);
}

// ── 1. Lidlar ──
let stateReady = null;
function initState() {
    if (!stateReady) stateReady = pool.query(`CREATE TABLE IF NOT EXISTS bot_lead_state (lead_id TEXT PRIMARY KEY, status TEXT NOT NULL DEFAULT '',
        manager_id TEXT NOT NULL DEFAULT '', seen_at TIMESTAMPTZ NOT NULL DEFAULT now())`).catch(e => { stateReady = null; throw e; });
    return stateReady;
}
// 2026-12-23 (Abdulloh): bir menejerga birdaniga bir nechta lid berilsa — har biriga emas, bitta xabar: ism va telefon ro'yxati
const phoneText = v => { let d = String(v || '').replace(/\D/g, ''); if (d.length === 9) d = '998' + d; return d ? `+${d}` : ''; };
const leadRow = (r, i) => `${i + 1}. ${esc(r.name || 'Nomsiz')} — ${[r.phone, r.phone2].map(phoneText).filter(Boolean).join(', ') || "telefoni yo'q"}`;
const isGiven = r => Boolean(r.manager_id) && (r.seen ? (r.old_manager || '') !== r.manager_id : Boolean(r.fresh));
function givenText(list, forManager) {
    const n = list.length, body = list.map(leadRow).join('\n');
    return forManager ? `📥 <b>Sizga ${n} ta lid biriktirildi</b>\n\n${body}\n\nTezroq bog'laning — tezlik sotuvning yarmi ⚡️`
        : `👤 <b>${esc(list[0].manager_name || 'Menejer')}</b>\n📥 Lid berildi: <b>${n} ta</b>\n\n${body}`;
}
const HOLD_MS = 20000; // ommaviy berish hali davom etayotgan bo'lsa — keyingi daqiqada hammasi birga
async function leadLive(ctx) {
    await initState();
    const { rows: [{ n: known }] } = await pool.query('SELECT COUNT(*)::int AS n FROM bot_lead_state');
    const { rows: found } = await pool.query(`SELECT l.id, l.name, l.phone, l.phone2, l.updated_at, l.status, l.manager_id, l.source, l.language, l.lead_type, l.extra_data, l.comments, (l.created_at > now() - interval '15 minutes') AS fresh,
        s.status AS old_status, s.manager_id AS old_manager, (s.lead_id IS NOT NULL) AS seen, h.name AS manager_name
        FROM leads l LEFT JOIN bot_lead_state s ON s.lead_id = l.id LEFT JOIN hr_employees h ON h.id = l.manager_id
        WHERE l.deleted_at IS NULL AND l.updated_at > now() - interval '3 days'
          AND (s.lead_id IS NULL OR s.status <> COALESCE(l.status,'') OR s.manager_id <> COALESCE(l.manager_id,''))
        ORDER BY l.updated_at LIMIT 300`);
    const hot = new Set(found.filter(r => known && isGiven(r) && r.updated_at && Date.now() - new Date(r.updated_at).getTime() < HOLD_MS).map(r => r.manager_id));
    const rows = found.filter(r => !(hot.has(r.manager_id) && isGiven(r)));
    if (!rows.length) return 0;
    const save = r => pool.query(`INSERT INTO bot_lead_state (lead_id, status, manager_id) VALUES ($1,$2,$3)
        ON CONFLICT (lead_id) DO UPDATE SET status = EXCLUDED.status, manager_id = EXCLUDED.manager_id, seen_at = now()`, [r.id, r.status || '', r.manager_id || '']);
    if (!known) { for (const r of rows) await save(r); return 0; } // birinchi marta — jim yoziladi
    const [admins, rops, sales, teamMap] = await Promise.all([recipients(['admin']), recipients(['rop']), recipients(['sales']), teams()]);
    let n = 0;
    const given = new Map();
    for (const r of rows) if (isGiven(r)) { if (!given.has(r.manager_id)) given.set(r.manager_id, []); given.get(r.manager_id).push(r); }
    const listed = new Set();
    for (const [mid, list] of given) {
        if (list.length < 2) continue;
        list.forEach(r => listed.add(r.id));
        const key = `${ctx.now.date}:${mid}:${require('crypto').createHash('sha1').update(list.map(r => r.id).sort().join()).digest('hex').slice(0, 16)}`;
        const me = sales.find(u => u.employee_id === mid) || rops.find(u => u.employee_id === mid);
        if (me && await sendOnce('lead-given-mine', key, me.chat_id, givenText(list, true))) n += 1;
        const ropIds = ropsOf(mid, teamMap); const seen = new Set();
        for (const u of [...admins, ...rops.filter(x => ropIds === null || ropIds.includes(x.employee_id))]) {
            if (seen.has(u.chat_id) || u.employee_id === mid) continue; seen.add(u.chat_id);
            if (await sendOnce('lead-given', `${key}:${u.telegram_id}`, u.chat_id, givenText(list, false))) n += 1;
        }
    }
    // Ommaviy o'zgarish (import, 2+6 sinxronizatsiyasi va h.k.) — har lid uchun emas, bitta jamlangan xabar
    if (rows.length > 15) {
        const fresh = rows.filter(r => !r.seen && r.fresh && !listed.has(r.id)).length;
        const staged = rows.filter(r => r.seen && (r.old_status || '') !== (r.status || '')).length;
        for (const r of rows) await save(r);
        const text = `📦 <b>Lidlarda ommaviy o'zgarish</b> (import yoki sinxronizatsiya)\n\n🆕 Yangi lidlar: <b>${fresh}</b>\n🔄 Bosqichi o'zgargan: <b>${staged}</b>\n\nBatafsil — CRM → Lidlar`;
        const key = `${ctx.now.date}:${Math.floor(ctx.now.minutes / 5)}`;
        const seen = new Set();
        if (fresh || staged) for (const u of [...admins, ...rops]) { if (seen.has(u.chat_id)) continue; seen.add(u.chat_id); if (await sendOnce('lead-bulk', `${key}:${u.telegram_id}`, u.chat_id, text)) n += 1; }
        for (const [mid, list] of given) { // bittadan berilganlar (ko'plari yuqorida ro'yxat bo'lib ketgan)
            if (list.length !== 1) continue;
            const m = sales.find(u => u.employee_id === mid) || rops.find(u => u.employee_id === mid);
            if (m && await sendOnce('lead-given-mine', `${key}:${mid}`, m.chat_id, givenText(list, true))) n += 1;
        }
        return n;
    }
    for (const r of rows) {
        await save(r);
        const events = [];
        // 2026-12-23 (Abdulloh): xabar boshida — sotuv menejerining ismi (kimga aloqadorligi darhol ko'rinsin)
        const head = r.manager_name ? `👤 <b>${esc(r.manager_name)}</b>` : r.manager_id ? '' : '⚠️ <b>Menejer biriktirilmagan</b>';
        if (!r.seen) { if (!r.fresh || listed.has(r.id)) continue; events.push({ kind: 'new', text: `${head ? head + '\n' : ''}🆕 <b>Yangi lid</b>: ${esc(r.name)}\n📍 Turi: <b>${esc(leadType(r))}</b>` }); }
        else {
            if ((r.old_manager || '') !== (r.manager_id || '') && r.manager_id && !listed.has(r.id))
                events.push({ kind: 'assign', text: `${head ? head + '\n' : ''}📥 Lid berildi: <b>${esc(r.name)}</b>${phoneText(r.phone) ? ` — ${phoneText(r.phone)}` : ''}` });
            if ((r.old_status || '') !== (r.status || '') && !isQuiet(r.id))
                events.push({ kind: 'stage', text: [head, `${ICON[r.status] || '🔄'} <b>${esc(r.name)}</b>: ${esc(stage(r.old_status))} → <b>${esc(stage(r.status))}</b>`,
                    `📍 ${esc(leadType(r))}`, ...(await enrollLines(r)), ...detailLines(r)].filter(Boolean).join('\n') });
        }
        for (const ev of events) {
            const key = `${r.id}:${ev.kind}:${r.status}:${r.manager_id}`;
            const ropIds = ropsOf(r.manager_id, teamMap);
            const to = [...admins, ...rops.filter(u => ropIds === null || ropIds.includes(u.employee_id))];
            // Menejerning o'ziga — faqat unga biriktirilganda (o'zi qilgan bosqich o'zgarishi unga qaytarilmaydi)
            if ((ev.kind === 'assign' || ev.kind === 'new') && r.manager_id) {
                const m = sales.find(u => u.employee_id === r.manager_id) || rops.find(u => u.employee_id === r.manager_id);
                if (m) await sendOnce('lead-mine', key, m.chat_id, `📥 <b>Sizga yangi lid biriktirildi</b>\n\n👤 ${esc(r.name)}${phoneText(r.phone) ? `\n📞 ${phoneText(r.phone)}` : ''}\n📍 Turi: ${esc(leadType(r))}\n\n5 daqiqa ichida bog'laning — tezlik sotuvning yarmi ⚡️`);
            }
            const seen = new Set();
            for (const u of to) {
                if (seen.has(u.chat_id) || u.employee_id === r.manager_id) continue;
                seen.add(u.chat_id);
                if (await sendOnce('lead-live', `${key}:${u.telegram_id}`, u.chat_id, ev.text)) n += 1;
            }
        }
    }
    return n;
}

// ── 2. Xodimlar davomati ──
async function staffArrivals(ctx) {
    let board;
    try { board = await data.attendanceToday(); } catch { return 0; }
    const [admins, rops, teamMap] = await Promise.all([recipients(['admin']), recipients(['rop']), teams()]);
    let n = 0;
    const date = ctx.now.date;
    const toMin = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
    const missing = [];
    let earliest = null;
    for (const row of board.rows) {
        const s = row.summary, e = row.employee;
        if (s.isDayOff || s.onLeave) continue;
        const start = toMin(s.schedule?.start);
        if (start !== null && (earliest === null || start < earliest)) earliest = start;
        const ropIds = ropsOf(e.id, teamMap) || [];
        const to = [...admins, ...rops.filter(u => ropIds.includes(u.employee_id) && u.employee_id !== e.id)];
        if (s.firstIn) {
            const text = s.lateMinutes > 0
                ? `⚠️ <b>${esc(e.name)}</b> ${s.lateMinutes} daqiqa kechikib keldi — ${esc(s.firstIn)} (ish ${esc(s.schedule.start)} da)`
                : `✅ <b>${esc(e.name)}</b> keldi — ${esc(s.firstIn)}`;
            for (const u of to) if (await sendOnce('staff-in', `${date}:${e.id}:${u.telegram_id}`, u.chat_id, text)) n += 1;
            if (s.lastOut) {
                const out = s.earlyLeaveMinutes > 0
                    ? `🏃 <b>${esc(e.name)}</b> ${s.earlyLeaveMinutes} daqiqa erta ketdi — ${esc(s.lastOut)} (ish ${esc(s.schedule.end || '')} gacha)`
                    : `🏁 <b>${esc(e.name)}</b> ishdan ketdi — ${esc(s.lastOut)}`;
                for (const u of to) if (await sendOnce('staff-out', `${date}:${e.id}:${u.telegram_id}`, u.chat_id, out)) n += 1;
            }
        } else if (start !== null && ctx.now.minutes >= start + 30) missing.push({ e, start: s.schedule.start, ropIds });
    }
    // Kelmaganlar: eng erta ish boshlanishidan 30 daqiqa keyin, keyin har bir o'zgacha vaqtdagi xodim uchun alohida
    if (missing.length) {
        const byStart = new Map();
        for (const m of missing) { if (!byStart.has(m.start)) byStart.set(m.start, []); byStart.get(m.start).push(m); }
        for (const [start, list] of byStart) {
            const text = [`🚫 <b>Ishga kelmaganlar</b> (ish ${esc(start)} da boshlangan, Face ID belgisi yo'q):`, '', ...list.map(m => `• ${esc(m.e.name)}${m.e.deptLabel ? ` — ${esc(m.e.deptLabel)}` : ''}`)].join('\n');
            for (const u of admins) if (await sendOnce('staff-absent', `${date}:${start}:${u.telegram_id}`, u.chat_id, text)) n += 1;
            for (const u of rops) {
                const mine = list.filter(m => m.ropIds.includes(u.employee_id) && m.e.id !== u.employee_id);
                if (!mine.length) continue;
                const t = [`🚫 <b>Jamoangizdan ishga kelmaganlar</b> (ish ${esc(start)} da):`, '', ...mine.map(m => `• ${esc(m.e.name)}`)].join('\n');
                if (await sendOnce('staff-absent', `${date}:${start}:${u.telegram_id}`, u.chat_id, t)) n += 1;
            }
        }
    }
    return n;
}

// ── 2b. Jarimalar (Abdulloh, 2026-12-17: «kimdir jarimaga tushsa — admin va boshqaruvchiga xabar») ──
// staff_penalties'ga yangi tushgan faol jarima (kechikish, kelmagan kun, qo'lda) — rahbariyatga (admin roli = rahbar + boshqaruvchi).
// Har jarima har oluvchiga bir marta. Oxirgi 3 soat (bot o'chib-yonsa eski jarimalar to'kilmaydi).
const PEN_KIND = { late: '⏰ Kechikish', absent: '🚫 Ishga kelmagan kun', manual: '✍️ Qo\'lda qo\'yilgan' };
const som = n => `${Number(n || 0).toLocaleString('ru-RU').replace(/\u00a0/g, ' ')} so'm`;
async function staffPenalties() {
    const { rows } = await pool.query(`SELECT p.id, p.kind, p.amount, p.minutes, p.reason, p.note, p.created_by, to_char(p.date,'DD.MM.YYYY') AS d,
        COALESCE(e.name, p.employee_id) AS name FROM staff_penalties p LEFT JOIN hr_employees e ON e.id::text = p.employee_id::text
        WHERE p.status='active' AND p.created_at > now() - interval '3 hours' ORDER BY p.created_at`).catch(() => ({ rows: [] }));
    if (!rows.length) return 0;
    const admins = await recipients(['admin']);
    let n = 0;
    for (const r of rows) {
        const text = [`💸 <b>Jarima</b> — ${esc(r.name)}`, '',
            `${PEN_KIND[r.kind] || esc(r.kind)} · ${esc(r.d)}${r.minutes ? ` · ${r.minutes} daqiqa` : ''}`,
            `Summa: <b>${som(r.amount)}</b>`,
            r.reason ? `Sabab: ${esc(r.reason)}` : '', r.kind === 'manual' && r.created_by ? `Qo'ydi: ${esc(r.created_by)}` : '',
        ].filter(Boolean).join('\n');
        const seen = new Set();
        for (const u of admins) {
            if (seen.has(u.chat_id)) continue; seen.add(u.chat_id);
            if (await sendOnce('staff-penalty', `${r.id}:${u.telegram_id}`, u.chat_id, text)) n += 1;
        }
    }
    return n;
}

// ── 3. HR botdan ariza ──
async function hrApplications() {
    const { rows } = await pool.query(`SELECT id, full_name, vacancy_name, contact_phone, address, birth_year FROM hr_candidates
        WHERE created_at > now() - interval '30 minutes' ORDER BY created_at`).catch(() => ({ rows: [] }));
    if (!rows.length) return 0;
    const admins = await recipients(['admin']);
    const { rows: hr } = await pool.query(`SELECT b.* FROM bot_users b JOIN hr_employees h ON h.id = b.employee_id
        WHERE b.active AND NOT b.blocked AND LOWER(h.role) IN ('hr','hr-menejer') AND COALESCE(h.status,'active') <> 'inactive'`).catch(() => ({ rows: [] }));
    const to = [...admins, ...hr];
    let n = 0;
    for (const r of rows) {
        const text = [`📝 <b>Yangi ishga ariza</b> (HR bot)`, '', `👤 <b>${esc(r.full_name)}</b>`, r.vacancy_name ? `💼 Vakansiya: ${esc(r.vacancy_name)}` : '',
            r.birth_year ? `🎂 Yili: ${esc(r.birth_year)}` : '', r.address ? `📍 ${esc(r.address)}` : '', r.contact_phone ? `📞 ${esc(r.contact_phone)}` : '',
            '', "Batafsil: CRM → HR → Nomzodlar"].filter(x => x !== '').join('\n').replace('\n\nBatafsil', '\n\nBatafsil');
        const seen = new Set();
        for (const u of to) {
            if (seen.has(u.chat_id)) continue; seen.add(u.chat_id);
            if (await sendOnce('hr-app', `${r.id}:${u.telegram_id}`, u.chat_id, text)) n += 1;
        }
    }
    return n;
}

async function run(ctx) {
    const f = ctx.settings.notify;
    let n = 0;
    for (const [flag, fn] of [['leadLive', leadLive], ['staffArrivals', staffArrivals], ['hrApplications', hrApplications]]) {
        if (!f[flag]) continue;
        try { n += await fn(ctx); } catch (err) { console.error(`[bot] ${flag}:`, err.message); }
    }
    // Jarimalar — davomat xabarlari bilan bir kalitda (kechikish xabari kelayotgan joyga jarima ham keladi)
    if (f.staffArrivals) { try { n += await staffPenalties(); } catch (err) { console.error('[bot] staffPenalties:', err.message); } }
    return n;
}

// 2026-12-20 (Abdulloh): sotuvchining guruhdagi harakatlari (davomat, natija, guruh almashtirish, chiqarish) —
// darhol admin/boshqaruvchi va o'sha menejerning ROP(lar)iga
async function whoName(userId) {
    if (!userId) return '';
    try {
        const { rows: [r] } = await pool.query(`SELECT COALESCE(NULLIF(h.name,''), NULLIF(sm.name,''), NULLIF(u.name,''), u.email) AS n FROM users u
            LEFT JOIN user_sales_manager_links k ON k.user_id = u.id LEFT JOIN hr_employees h ON h.id = k.manager_id LEFT JOIN sales_managers sm ON sm.id = k.manager_id
            WHERE u.id = $1 LIMIT 1`, [userId]);
        return r?.n || '';
    } catch { return ''; }
}
async function salesAction(managerId, text, key = '', actorUserId = '') {
    try {
        if (text.includes('{WHO}')) text = text.split('{WHO}').join(esc(await whoName(actorUserId) || 'Xodim'));
        const [admins, rops, teamMap] = await Promise.all([recipients(['admin']), recipients(['rop']), teams()]);
        const ropIds = ropsOf(managerId, teamMap);
        const to = [...admins, ...rops.filter(u => ropIds === null || ropIds.includes(u.employee_id))];
        const seen = new Set(); const k = key || `${Date.now()}`;
        for (const u of to) {
            if (seen.has(u.chat_id) || (managerId && u.employee_id === managerId)) continue;
            seen.add(u.chat_id);
            await sendOnce('sales-action', `${k}:${u.telegram_id}`, u.chat_id, text);
        }
    } catch (e) { console.warn('[salesAction]', e.code || e.message); }
}
// Bitta o'quvchi (kartochka) bo'yicha ketma-ket harakatlar 25 soniya ichida bitta xabarga jamlanadi
const CARD_BUF = new Map(); const QUIET_LEADS = new Map();
function salesCard({ card, managerId = '', actorUserId = '', title = '', line = '', leadId = '' }) {
    if (leadId) QUIET_LEADS.set(leadId, Date.now());
    const k = `${actorUserId}:${card}`;
    let b = CARD_BUF.get(k);
    if (!b) { b = { managerId, actorUserId, title, lines: [], leadIds: new Set() }; CARD_BUF.set(k, b); }
    if (!b.title && title) b.title = title;
    if (managerId && !b.managerId) b.managerId = managerId;
    if (leadId) b.leadIds.add(leadId);
    if (line && !b.lines.includes(line)) b.lines.push(line);
    clearTimeout(b.timer);
    b.timer = setTimeout(() => {
        CARD_BUF.delete(k);
        for (const id of b.leadIds) QUIET_LEADS.set(id, Date.now());
        const text = `👤 <b>{WHO}</b>\n${b.title.replace(/^👤 /, '🎓 ')}\n\n${b.lines.join('\n')}`;
        void salesAction(b.managerId, text, `card:${k}:${Date.now()}`, b.actorUserId);
    }, 25000);
    b.timer.unref?.();
}
const isQuiet = id => { const t = QUIET_LEADS.get(id); if (!t) return false; if (Date.now() - t > 10 * 60000) { QUIET_LEADS.delete(id); return false; } return true; };
module.exports = { run, salesAction, salesCard, whoName, enrollLines, detailLines, leadType, _parts: { leadLive, staffArrivals, staffPenalties, hrApplications } };
