'use strict';
// Sotuv menejeri kunlik nazorat ro'yxati (ROP Sayyidislom taklifi, Abdulloh 2026-12-17: «ixchamlashtirib qilish kerak»).
// notify.salesChecklist (standart YOQIQ). Yakshanba — dam.
//   1) Kuniga 7 marta (09:30 … 18:30) bitta ixcham xabar: bugungi reja (kamida 5 ta ro'yxatdan o'tish),
//      ro'yxatdan o'tgan-u tasdiqlanmaganlar (telefon qiling), tasdiqlangan-u to'lamaganlar (sababini so'rang),
//      bugungi guruhlar va davomat holati.
//   2) Har bugungi guruh (menejerning o'quvchilari bor) uchun davomat eslatmasi: dars boshlanishidan 15 daq oldin
//      va dars tugagach; «✅ Davomat qildim» bosilmaguncha (yoki CRM'da davomat qilinmaguncha) har 30 daqiqada qaytadi.
// Ma'lumot: 2+6 bosqichlari (js/twoSix.js) — kutilmoqda → otdi (ro'yxatdan o'tdi) → tasdiqlandi → tolov.

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const TS = require('../../js/twoSix');
const { pool } = require('../db');

const DAILY_PLAN = 5;
const SLOTS = [570, 660, 750, 840, 930, 1020, 1110]; // 09:30, 11:00, 12:30, 14:00, 15:30, 17:00, 18:30
const SLOT_WINDOW = 20;
const REPEAT_MIN = 30;
const MAX_LIST = 5;

const esc = s => tg.escapeHtml(String(s ?? ''));
const firstName = s => String(s || '').trim().split(/\s+/)[0] || '';
const hhmm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toMin = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
function weekdayOf(dayKey) { const d = new Date(dayKey + 'T12:00:00Z').getUTCDay(); return d === 0 ? 7 : d; }
const parse = v => { if (v && typeof v === 'object') return v; try { return JSON.parse(v || '{}'); } catch { return {}; } };

async function salesUsers() {
    const users = (await ident.recipientsByRole(['sales'])).filter(u => u.employee_id && u.chat_id);
    if (!users.length) return [];
    const { rows } = await pool.query("SELECT id FROM hr_employees WHERE id = ANY($1) AND status = 'inactive'", [users.map(u => u.employee_id)]);
    const gone = new Set(rows.map(r => r.id));
    return users.filter(u => !gone.has(u.employee_id));
}

// Menejerning 2+6 / toifali lidlari bosqichlar bo'yicha
async function pipeline(managerId, today) {
    const { rows } = await pool.query(`SELECT id, name, status, extra_data FROM leads WHERE deleted_at IS NULL AND manager_id = $1`, [managerId]);
    const out = { registeredToday: 0, waiting: 0, notConfirmed: [], notPaid: [] };
    for (const r of rows) {
        const l = { ...parse(r.extra_data), status: r.status };
        if (!TS.isParticipant(l)) continue;
        const st = TS.stageOf(l);
        if (st === 'kutilmoqda') out.waiting += 1;
        if (st !== 'kutilmoqda' && st !== 'bekor' && l.twoSixRegisteredAt === today) out.registeredToday += 1;
        if (st === 'otdi') out.notConfirmed.push(r.name || 'Nomsiz');
        if (st === 'tasdiqlandi') out.notPaid.push(r.name || 'Nomsiz');
    }
    return out;
}

// Bugun darsi bor, ichida shu menejerning faol o'quvchisi bor guruhlar + bugungi davomat soni
async function todayGroups(managerId, today) {
    const dow = weekdayOf(today);
    const { rows } = await pool.query(`
        SELECT g.id, g.data,
               COUNT(DISTINCT m.student_id)::int AS mine,
               (SELECT COUNT(DISTINCT a.student_id)::int FROM study_attendance a WHERE a.group_id = g.id AND a.date = $2::date) AS marked
          FROM study_groups g
          JOIN study_group_members m ON m.group_id = g.id AND m.status = 'active'
          JOIN students s ON s.id = m.student_id
          LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
         WHERE g.deleted_at IS NULL AND COALESCE((g.data->>'archived')::boolean, false) = false
           AND COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) = $1
         GROUP BY g.id, g.data`, [managerId, today]).catch(() => ({ rows: [] }));
    return rows.map(r => {
        const d = parse(r.data);
        const start = toMin(d.timeStart);
        const days = Array.isArray(d.weekdays) ? d.weekdays.map(Number) : [];
        return { id: r.id, name: d.name || d.title || r.id, start, end: start === null ? null : start + (Number(d.duration) || 90), mine: r.mine, marked: r.marked, today: days.includes(dow) };
    }).filter(g => g.today && g.start !== null).sort((a, b) => a.start - b.start);
}

const doneKey = (date, groupId, employeeId) => `${date}:${groupId}:${employeeId}`;
async function isDone(date, groupId, employeeId) { return ident.wasSent('sc-att-done', doneKey(date, groupId, employeeId)); }

function checklistText(u, p, groups) {
    const lines = [`📋 <b>${esc(firstName(u.name))}, bugungi asosiy ishlar</b>`, ''];
    const planOk = p.registeredToday >= DAILY_PLAN;
    lines.push(`🎯 Reja: bugun ro'yxatdan o'tdi <b>${p.registeredToday}/${DAILY_PLAN}</b>${planOk ? ' ✅' : ` — kamida ${DAILY_PLAN} ta o'quvchi chaqiring`}${p.waiting ? ` (kutilmoqda: ${p.waiting})` : ''}`);
    const list = arr => arr.slice(0, MAX_LIST).map(esc).join(', ') + (arr.length > MAX_LIST ? ` va yana ${arr.length - MAX_LIST}` : '');
    if (p.notConfirmed.length) lines.push(`📞 Tasdiqlanmagan: <b>${p.notConfirmed.length}</b> — qo'ng'iroq qilib aniqlang: ${list(p.notConfirmed)}`);
    if (p.notPaid.length) lines.push(`💳 To'lov qilmagan: <b>${p.notPaid.length}</b> — nega to'lamayapti, so'rang: ${list(p.notPaid)}`);
    if (groups.length) lines.push(`👥 Bugungi guruhlar: ${groups.map(g => `${esc(g.name)} ${hhmm(g.start)} ${g.marked ? '✅' : '❌'}`).join(' · ')}`);
    lines.push('', 'CRM → Lidlar (2+6)');
    return lines.join('\n');
}

async function sendOnce(kind, key, chatId, text, extra) {
    if (!await ident.rememberSent(kind, key, chatId)) return false;
    try { await tg.sendMessage(chatId, text, extra || {}); return true; } catch (err) {
        if (!err.unreachable) await ident.forgetSent(kind, key);
        return false;
    }
}

async function run(ctx) {
    if (!ctx.settings.notify.salesChecklist) return 0;
    const date = ctx.now.date, t = ctx.now.minutes;
    if (weekdayOf(date) === 7) return 0;
    const slot = SLOTS.find(s => t >= s && t < s + SLOT_WINDOW);
    let n = 0;
    for (const u of await salesUsers()) {
        let groups = [];
        try { groups = await todayGroups(u.employee_id, date); } catch { /* guruhsiz */ }
        if (slot !== undefined) {
            try {
                const p = await pipeline(u.employee_id, date);
                if (await sendOnce('sc-list', `${date}:${slot}:${u.employee_id}`, u.chat_id, checklistText(u, p, groups))) n += 1;
            } catch (err) { console.error('[bot] salesChecklist:', err.message); }
        }
        // Davomat: darsdan 15 daq oldin boshlab, «Qildim» bosilguncha har 30 daqiqada (dars tugagach 3 soatgacha)
        for (const g of groups) {
            if (t < g.start - 15 || t > g.end + 180) continue;
            if (await isDone(date, g.id, u.employee_id)) continue;
            const after = t >= g.end;
            if (!after && t >= g.start) continue; // dars vaqtida bezovta qilinmaydi
            if (after && g.marked >= g.mine) continue; // dars tugagan va hammasi belgilangan
            const step = Math.floor((t - (g.start - 15)) / REPEAT_MIN);
            const text = after
                ? `✅ <b>${esc(g.name)}</b> darsi tugadi (${hhmm(g.end)}). Davomatni qildingizmi? Belgilangan: ${g.marked}/${g.mine}`
                : `⏰ <b>${esc(g.name)}</b> — dars ${hhmm(g.start)} da. Yangi o'quvchilaringiz qo'shilganmi, davomatini qiling.`;
            const kb = { reply_markup: tg.inlineKeyboard([[{ text: '✅ Davomat qildim', callback_data: `sca:${g.id}:${date}` }]]) };
            if (await sendOnce('sc-att', `${date}:${g.id}:${u.employee_id}:${step}`, u.chat_id, text, kb)) n += 1;
        }
    }
    return n;
}

// «sca:<guruh>:<sana>» — menejer davomatni qildim deb belgiladi: shu guruh bo'yicha eslatma to'xtaydi
async function handleCallback(query, botUser, data) {
    const [, groupId = '', date = ''] = String(data).split(':');
    if (botUser.employee_id && groupId && date) await ident.rememberSent('sc-att-done', doneKey(date, groupId, botUser.employee_id), botUser.chat_id || 0);
    await tg.answerCallbackQuery(query.id, '👍 Rahmat! Bu guruh bo‘yicha eslatma to‘xtadi');
    if (query.message?.message_id) await tg.editMessageText(query.message.chat.id, query.message.message_id, `${esc(query.message.text || '')}\n\n✅ Davomat qilindi`).catch(() => {});
    return null;
}
const isOurCallback = data => String(data || '').startsWith('sca:');

module.exports = { run, handleCallback, isOurCallback, _parts: { pipeline, todayGroups, checklistText }, DAILY_PLAN, SLOTS };
