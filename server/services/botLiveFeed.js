'use strict';
// Jonli kuzatuv (Abdulloh, 2026-12-07 06:28: «sotuv bo'limi harakati tracking bo'lib kelib tursin — admin,
// ROP, sotuv menejerining o'ziga, boshqaruvchiga; kim keldi, kim kelmadi; HR botdan ariza ham»).
// Kalitlar (standart O'CHIQ):
//   notify.leadLive     — lid harakatlari: yangi lid, menejerga biriktirildi/almashdi, bosqich o'zgardi.
//                         Menejerga — o'ziga biriktirilgan lid; ROP'ga — o'z jamoasi (salesTeams) va menejersiz lidlar;
//                         rahbariyatga (admin: rahbar, boshqaruvchi) — hammasi. Telefon raqami yuborilmaydi.
//   notify.staffArrivals — xodimlar davomati (Face ID): har kelgan / ketgan xodim — rahbariyatga, sotuvchilar — o'z ROP'iga ham;
//                         kechikkan alohida belgilanadi; ish boshlanishidan 30 daq keyin «kelmaganlar» ro'yxati.
//   notify.hrApplications — HR botdan yangi ariza (hr_candidates) — rahbariyat va HR xodimlariga.
// Birinchi ishga tushishda lidlarning hozirgi holati jim yoziladi (eski harakatlar to'kilmaydi).

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const data = require('./botData');
const { pool } = require('../db');

const esc = s => tg.escapeHtml(String(s ?? ''));
const STAGE = {
    'yangi-lidlar': 'Yangi lid', 'boglanishga-urinilmoqda': 'Urinilmoqda', 'malumot-berildi': "Bog'lanildi", boglanildi: "Bog'lanildi",
    'level-testga-yozildi': 'Tashrifga yozildi', 'testga-yozildi': 'Testga yozildi', kelmadi: 'Kelmadi', 'testga-kelmadi': 'Testga kelmadi',
    'test-topshirdi': 'Test topshirdi', 'yonalish-tanlandi': "Yo'nalish tanlandi", 'sinov-darsida': 'Sinov darsida',
    'qaror-jarayonida': 'Qaror jarayonida', 'tolov-kutilyapti': "To'lov kutilyapti", 'tolov-jarayonida': "To'lov jarayonida",
    'tolov-yopildi': "To'lov yopildi", 'muvaffaqiyatsiz-sotuv': 'Muvaffaqiyatsiz sotuv', 'sifatsiz-lidlar': 'Sifatsiz lid',
};
const ICON = { 'tolov-yopildi': '💰', 'tolov-jarayonida': '💳', 'level-testga-yozildi': '📅', 'sinov-darsida': '🎓', 'muvaffaqiyatsiz-sotuv': '❌', 'sifatsiz-lidlar': '🗑', kelmadi: '⚠️' };
const stage = s => STAGE[s] || s || '—';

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
async function leadLive(ctx) {
    await initState();
    const { rows: [{ n: known }] } = await pool.query('SELECT COUNT(*)::int AS n FROM bot_lead_state');
    const { rows } = await pool.query(`SELECT l.id, l.name, l.status, l.manager_id, l.source, l.language, (l.created_at > now() - interval '15 minutes') AS fresh,
        s.status AS old_status, s.manager_id AS old_manager, (s.lead_id IS NOT NULL) AS seen, h.name AS manager_name
        FROM leads l LEFT JOIN bot_lead_state s ON s.lead_id = l.id LEFT JOIN hr_employees h ON h.id = l.manager_id
        WHERE l.deleted_at IS NULL AND l.updated_at > now() - interval '3 days'
          AND (s.lead_id IS NULL OR s.status <> COALESCE(l.status,'') OR s.manager_id <> COALESCE(l.manager_id,''))
        ORDER BY l.updated_at LIMIT 300`);
    if (!rows.length) return 0;
    const save = r => pool.query(`INSERT INTO bot_lead_state (lead_id, status, manager_id) VALUES ($1,$2,$3)
        ON CONFLICT (lead_id) DO UPDATE SET status = EXCLUDED.status, manager_id = EXCLUDED.manager_id, seen_at = now()`, [r.id, r.status || '', r.manager_id || '']);
    if (!known) { for (const r of rows) await save(r); return 0; } // birinchi marta — jim yoziladi
    const [admins, rops, sales, teamMap] = await Promise.all([recipients(['admin']), recipients(['rop']), recipients(['sales']), teams()]);
    let n = 0;
    // Ommaviy o'zgarish (import, 2+6 sinxronizatsiyasi va h.k.) — har lid uchun emas, bitta jamlangan xabar
    if (rows.length > 15) {
        const fresh = rows.filter(r => !r.seen && r.fresh).length;
        const staged = rows.filter(r => r.seen && (r.old_status || '') !== (r.status || '')).length;
        for (const r of rows) await save(r);
        if (!fresh && !staged) return 0;
        const text = `📦 <b>Lidlarda ommaviy o'zgarish</b> (import yoki sinxronizatsiya)\n\n🆕 Yangi lidlar: <b>${fresh}</b>\n🔄 Bosqichi o'zgargan: <b>${staged}</b>\n\nBatafsil — CRM → Lidlar`;
        const key = `${ctx.now.date}:${Math.floor(ctx.now.minutes / 5)}`;
        const seen = new Set();
        for (const u of [...admins, ...rops]) { if (seen.has(u.chat_id)) continue; seen.add(u.chat_id); if (await sendOnce('lead-bulk', `${key}:${u.telegram_id}`, u.chat_id, text)) n += 1; }
        const perManager = new Map();
        for (const r of rows) if (r.manager_id && ((!r.seen && r.fresh) || (r.seen && (r.old_manager || '') !== r.manager_id))) perManager.set(r.manager_id, (perManager.get(r.manager_id) || 0) + 1);
        for (const [mid, cnt] of perManager) {
            const m = sales.find(u => u.employee_id === mid) || rops.find(u => u.employee_id === mid);
            if (m && await sendOnce('lead-mine-bulk', `${key}:${mid}`, m.chat_id, `📥 <b>Sizga ${cnt} ta lid biriktirildi</b>\n\nCRM → Lidlar bo'limida ko'ring va tezroq bog'laning ⚡️`)) n += 1;
        }
        return n;
    }
    for (const r of rows) {
        await save(r);
        const events = [];
        if (!r.seen) { if (!r.fresh) continue; events.push({ kind: 'new', text: `🆕 <b>Yangi lid</b>: ${esc(r.name)}\n📍 Manba: ${esc(r.source || '—')}${r.manager_name ? `\n👤 Menejer: <b>${esc(r.manager_name)}</b>` : "\n⚠️ Menejer biriktirilmagan"}` }); }
        else {
            if ((r.old_manager || '') !== (r.manager_id || '') && r.manager_id)
                events.push({ kind: 'assign', text: `👤 <b>${esc(r.name)}</b> lidi <b>${esc(r.manager_name || '—')}</b>ga biriktirildi` });
            if ((r.old_status || '') !== (r.status || ''))
                events.push({ kind: 'stage', text: `${ICON[r.status] || '🔄'} <b>${esc(r.name)}</b>: ${esc(stage(r.old_status))} → <b>${esc(stage(r.status))}</b>${r.manager_name ? `\n👤 ${esc(r.manager_name)}` : ''}` });
        }
        for (const ev of events) {
            const key = `${r.id}:${ev.kind}:${r.status}:${r.manager_id}`;
            const ropIds = ropsOf(r.manager_id, teamMap);
            const to = [...admins, ...rops.filter(u => ropIds === null || ropIds.includes(u.employee_id))];
            // Menejerning o'ziga — faqat unga biriktirilganda (o'zi qilgan bosqich o'zgarishi unga qaytarilmaydi)
            if ((ev.kind === 'assign' || ev.kind === 'new') && r.manager_id) {
                const m = sales.find(u => u.employee_id === r.manager_id) || rops.find(u => u.employee_id === r.manager_id);
                if (m) await sendOnce('lead-mine', key, m.chat_id, `📥 <b>Sizga yangi lid biriktirildi</b>\n\n👤 ${esc(r.name)}\n📍 Manba: ${esc(r.source || '—')}\n\n5 daqiqa ichida bog'laning — tezlik sotuvning yarmi ⚡️`);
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
    return n;
}

module.exports = { run, _parts: { leadLive, staffArrivals, hrApplications } };
