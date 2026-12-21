'use strict';
// Sotuv menejeri kunlik nazorat ro'yxati (ROP Sayyidislom taklifi, Abdulloh 2026-12-17: «ixchamlashtirib qilish kerak»).
// notify.salesChecklist (standart YOQIQ). Yakshanba — dam.
//   1) Kuniga 7 marta (09:30 … 18:30) bitta ixcham xabar: bugungi reja (kamida 5 ta ro'yxatdan o'tish),
//      ro'yxatdan o'tgan-u tasdiqlanmaganlar (telefon qiling), tasdiqlangan-u to'lamaganlar (sababini so'rang),
//      bugungi guruhlar va davomat holati.
//   2) Har bugungi guruh (menejerning o'quvchilari bor) uchun davomat eslatmasi: dars boshlanishidan 15 daq oldin
//      va dars tugagach; «✅ Davomat qildim» bosilmaguncha (yoki CRM'da davomat qilinmaguncha) har 30 daqiqada qaytadi.
//   3) Har xabarda javob tugmalari: «✅ Hozir qilaman» · «⏰ 1 soatda qilaman» · «✔️ Qildim». 1 soat ichida javob
//      bo'lmasa — «Sotuv bo'limi» guruhida menejer belgilanib ogohlantiriladi (Sayyidislom, 01:21).
//   4) Har xabar va javob sales_checklist_msgs jadvalida — nechta xabar borgan, nechtasiga javob berilgan (stats()).
// Ma'lumot: 2+6 bosqichlari (js/twoSix.js) — kutilmoqda → otdi (ro'yxatdan o'tdi) → tasdiqlandi → tolov.

const tg = require('./telegramApi');
const ident = require('./botIdentity');
const TS = require('../../js/twoSix');
const { pool } = require('../db');

const rc = require('./botRequiredChats');
const { randomBytes } = require('crypto');

const DAILY_PLAN = 5;
const WARN_AFTER_MIN = 60;
let ready = null;
function initSchema() {
    if (!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS sales_checklist_msgs (
        id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, chat_id BIGINT NOT NULL, kind TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '',
        local_date DATE NOT NULL, sent_at TIMESTAMPTZ NOT NULL DEFAULT now(), message_id BIGINT,
        answer TEXT NOT NULL DEFAULT '', answered_at TIMESTAMPTZ, warned_at TIMESTAMPTZ);
        CREATE INDEX IF NOT EXISTS sales_checklist_msgs_open ON sales_checklist_msgs (local_date) WHERE answered_at IS NULL AND warned_at IS NULL;`)
        .catch(e => { ready = null; throw e; });
    return ready;
}
const ANSWERS = { now: '✅ Hozir qilaman', hour: '⏰ 1 soatda qilaman', done: '✔️ Qildim' };
const keyboard = (id, attendance) => tg.inlineKeyboard(attendance
    ? [[{ text: '✅ Davomat qildim', callback_data: `scl:done:${id}` }], [{ text: ANSWERS.now, callback_data: `scl:now:${id}` }, { text: ANSWERS.hour, callback_data: `scl:hour:${id}` }]]
    : [[{ text: ANSWERS.now, callback_data: `scl:now:${id}` }, { text: ANSWERS.hour, callback_data: `scl:hour:${id}` }], [{ text: ANSWERS.done, callback_data: `scl:done:${id}` }]]);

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

async function snoozed(employeeId, ref) {
    await initSchema();
    const { rowCount } = await pool.query(`SELECT 1 FROM sales_checklist_msgs WHERE employee_id = $1 AND ref = $2 AND answer = 'hour'
        AND answered_at > now() - interval '60 minutes' LIMIT 1`, [employeeId, ref]);
    return rowCount > 0;
}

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

async function sendTracked(kind, key, u, text, { ref = '', attendance = false, date }) {
    if (!await ident.rememberSent(kind, key, u.chat_id)) return false;
    const id = randomBytes(6).toString('hex');
    try {
        const res = await tg.sendMessage(u.chat_id, text, { reply_markup: keyboard(id, attendance) });
        await initSchema();
        await pool.query(`INSERT INTO sales_checklist_msgs (id, employee_id, chat_id, kind, ref, local_date, message_id) VALUES ($1,$2,$3,$4,$5,$6::date,$7)`,
            [id, u.employee_id, u.chat_id, kind, ref, date, res?.message_id || null]).catch(e => console.warn('[bot] sc save:', e.message));
        return true;
    } catch (err) {
        if (!err.unreachable) await ident.forgetSent(kind, key);
        return false;
    }
}

// 1 soat javobsiz qolgan xabarlar — «Sotuv bo'limi» guruhida menejerni belgilab ogohlantirish (har xabar bir marta)
// 2026-12-21 (Abdulloh): «Sotuv bo'limi» guruhidagi ogohlantirishlar vaqtincha O'CHIQ — xabarlar faqat lichkaga.
// Qayta yoqish: notify.salesChecklistGroupWarn = true (sozlamalar) yoki shu yerda GROUP_WARN = true.
const GROUP_WARN = false;
async function warnSilent(ctx) {
    if (!GROUP_WARN && ctx?.settings?.notify?.salesChecklistGroupWarn !== true) return 0;
    await initSchema();
    const { rows } = await pool.query(`SELECT m.id, m.employee_id, m.kind, b.telegram_id, b.name FROM sales_checklist_msgs m
        JOIN bot_users b ON b.employee_id = m.employee_id AND b.active
        WHERE m.answered_at IS NULL AND m.warned_at IS NULL AND m.sent_at < now() - make_interval(mins => $1) AND m.sent_at > now() - interval '6 hours'`, [WARN_AFTER_MIN]);
    if (!rows.length) return 0;
    let chat = ctx.settings.salesGroupChatId;
    if (!chat) chat = ((await rc.resolvedChats().catch(() => [])).find(c => c.key === 'sotuv') || {}).chatId;
    const byEmp = new Map();
    for (const r of rows) { if (!byEmp.has(r.employee_id)) byEmp.set(r.employee_id, { ...r, ids: [] }); byEmp.get(r.employee_id).ids.push(r.id); }
    let n = 0;
    for (const e of byEmp.values()) {
        await pool.query('UPDATE sales_checklist_msgs SET warned_at = now() WHERE id = ANY($1)', [e.ids]);
        if (!chat) continue;
        const who = `<a href="tg://user?id=${Number(e.telegram_id)}">${esc(e.name || 'Menejer')}</a>`;
        try { await tg.sendMessage(chat, `🔔 ${who}, sizga @mavriy_bot'dan xabar yuborilgan — lichkangizga qarang. 1 soat bo'ldi, javob bermadingiz.`); n += 1; }
        catch (err) { console.warn('[bot] sc warn:', err.message); }
    }
    return n;
}

// Statistika: menejer bo'yicha yuborilgan / javob berilgan / ogohlantirilgan (ROP hisobotlari uchun)
async function stats(fromDate, toDate) {
    await initSchema();
    const { rows } = await pool.query(`SELECT m.employee_id, COALESCE(e.name, m.employee_id) AS name, COUNT(*)::int AS sent,
        COUNT(m.answered_at)::int AS answered, COUNT(m.warned_at)::int AS warned,
        ROUND(AVG(EXTRACT(EPOCH FROM (m.answered_at - m.sent_at)) / 60))::int AS avg_minutes
        FROM sales_checklist_msgs m LEFT JOIN hr_employees e ON e.id = m.employee_id
        WHERE m.local_date BETWEEN $1::date AND $2::date GROUP BY 1, 2 ORDER BY sent DESC`, [fromDate, toDate]);
    return rows;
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
                if (await sendTracked('sc-list', `${date}:${slot}:${u.employee_id}`, u, checklistText(u, p, groups), { date })) n += 1;
            } catch (err) { console.error('[bot] salesChecklist:', err.message); }
        }
        // Davomat: darsdan 15 daq oldin boshlab, «Qildim» bosilguncha har 30 daqiqada (dars tugagach 3 soatgacha)
        for (const g of groups) {
            if (t < g.start - 15 || t > g.end + 180) continue;
            if (await isDone(date, g.id, u.employee_id)) continue;
            if (await snoozed(u.employee_id, g.id)) continue; // «1 soatda qilaman» — 1 soat jim
            const after = t >= g.end;
            if (!after && t >= g.start) continue; // dars vaqtida bezovta qilinmaydi
            if (after && g.marked >= g.mine) continue; // dars tugagan va hammasi belgilangan
            const step = Math.floor((t - (g.start - 15)) / REPEAT_MIN);
            const text = after
                ? `✅ <b>${esc(g.name)}</b> darsi tugadi (${hhmm(g.end)}). Davomatni qildingizmi? Belgilangan: ${g.marked}/${g.mine}`
                : `⏰ <b>${esc(g.name)}</b> — dars ${hhmm(g.start)} da. Yangi o'quvchilaringiz qo'shilganmi, davomatini qiling.`;
            if (await sendTracked('sc-att', `${date}:${g.id}:${u.employee_id}:${step}`, u, text, { ref: g.id, attendance: true, date })) n += 1;
        }
    }
    try { n += await warnSilent(ctx); } catch (err) { console.error('[bot] sc warnSilent:', err.message); }
    return n;
}

// «scl:<javob>:<xabar>» — menejer javobi. «Qildim» davomat xabarida shu guruh eslatmasini to'xtatadi;
// «1 soatda» — shu guruh/ro'yxat eslatmasi 1 soat jim turadi (qayta xabar keyingi navbatda keladi).
async function handleCallback(query, botUser, data) {
    const [, answer = '', id = ''] = String(data).split(':');
    if (!ANSWERS[answer]) { await tg.answerCallbackQuery(query.id); return null; }
    await initSchema();
    const { rows: [m] } = await pool.query(`UPDATE sales_checklist_msgs SET answer = $2, answered_at = COALESCE(answered_at, now())
        WHERE id = $1 AND employee_id = $3 RETURNING kind, ref, employee_id, to_char(local_date, 'YYYY-MM-DD') AS d`, [id, answer, botUser.employee_id || '']);
    if (m && m.kind === 'sc-att' && answer === 'done') {
        await ident.rememberSent('sc-att-done', doneKey(m.d, m.ref, m.employee_id), botUser.chat_id || 0);
    }
    await tg.answerCallbackQuery(query.id, answer === 'done' ? '👍 Rahmat!' : answer === 'now' ? '💪 Kutamiz!' : '⏰ Qabul qilindi — 1 soatda');
    if (query.message?.message_id) await tg.editMessageText(query.message.chat.id, query.message.message_id,
        `${esc(query.message.text || '')}\n\nJavob: <b>${ANSWERS[answer]}</b>`).catch(() => {});
    return null;
}
const isOurCallback = data => String(data || '').startsWith('scl:');

module.exports = { run, handleCallback, isOurCallback, stats, _parts: { pipeline, todayGroups, checklistText, warnSilent }, DAILY_PLAN, SLOTS };
