// So'rovnoma botlari (talim-sorovnoma) → CRM + "Sotuv bo'limi" guruhi (Abdulloh, 2026-12-13).
//
// O'quvchi so'rovnoma botida «Hoziroq ariza qoldirish»ni bosib tasdiqlasa, talim-sorovnoma serveri
// POST /api/meta/survey-lead ga yuboradi. Bu modul:
//   1. CRM'da lid yaratadi (manba «So'rovnoma», menejersiz);
//   2. «Sotuv bo'limi» guruhiga jamoa nomi va «✅ Men olaman» tugmasi bilan xabar yuboradi.
// Jamoalar: west — G'arbiy (1-jamoa, ROP Sayyidislom Faxriddinov) — texnikumlar;
//           south — Janubiy (2-jamoa, ROP Abdulloh Rizayev) — maktablar (50-maktabdan tashqari);
//           '' — jamoasiz (har kim oladi).
// Tugmani faqat o'sha jamoa a'zosi (yoki ROP / admin) bosa oladi; 3 ta ishlanmagan lid qoidasi amal qiladi.
'use strict';
const { pool, insertLead, getLeadById, upsertLead } = require('../db');
const tg = require('./telegramApi');
const reqChats = require('./botRequiredChats');
const leadBoard = require('./leadBoard');

const CB_PREFIX = 'svl:';
const TAKER_ROLES = new Set(['sales', 'rop', 'admin']);
const MAX_UNTOUCHED = 3;
const TEAMS = {
    west: { label: "G'arbiy jamoa (1-jamoa · Sayyidislom Faxriddinov)", short: "G'arbiy jamoa", ropMatch: ['faxriddinov', 'fakhriddinov', 'sayyidislom', 'sayyid islom'] },
    south: { label: 'Janubiy jamoa (2-jamoa · Abdulloh Rizayev)', short: 'Janubiy jamoa', ropMatch: ['rizayev', 'rizaev'] },
};

let ready = null;
function ensureSchema() {
    if (!ready) {
        ready = pool.query(`CREATE TABLE IF NOT EXISTS survey_leads (
            seq SERIAL PRIMARY KEY, ext_id TEXT UNIQUE NOT NULL, lead_id TEXT NOT NULL DEFAULT '', team TEXT NOT NULL DEFAULT '',
            summary TEXT NOT NULL DEFAULT '', group_id TEXT NOT NULL DEFAULT '', group_msg_id BIGINT,
            taken_by_tg BIGINT, taken_by_name TEXT NOT NULL DEFAULT '', taken_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`)
            .catch(err => { ready = null; throw err; });
    }
    return ready;
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

async function settings() {
    const { rows } = await pool.query("SELECT data FROM json_data WHERE key = 'surveyLeads'").catch(() => ({ rows: [] }));
    return rows[0]?.data && typeof rows[0].data === 'object' ? rows[0].data : {};
}
async function groupId() {
    const s = await settings();
    let id = String(s.groupId || process.env.SURVEY_LEADS_GROUP_ID || '').trim();
    if (!id) {
        const chats = await reqChats.resolvedChats().catch(() => []);
        id = String(chats.find(c => c.key === 'sotuv')?.chatId || '');
    }
    return id;
}

// Jamoa ROP'ining hr_employees id si (ism bo'yicha; json_data.surveyLeads.rops.{west|south} bilan aniq berish mumkin)
async function ropIdOf(team) {
    const s = await settings();
    if (s.rops?.[team]) return String(s.rops[team]);
    const t = TEAMS[team]; if (!t) return '';
    const { rows } = await pool.query(`SELECT id, name, first_name, last_name, role FROM hr_employees WHERE COALESCE(status,'active') <> 'fired'`);
    const hit = rows.find(r => {
        const n = `${r.name} ${r.first_name} ${r.last_name}`.toLowerCase();
        return t.ropMatch.some(m => n.includes(m)) && /rop/i.test(String(r.role || ''));
    }) || rows.find(r => t.ropMatch.some(m => `${r.name} ${r.first_name} ${r.last_name}`.toLowerCase().includes(m)));
    return hit ? String(hit.id) : '';
}
async function inTeam(team, employeeId) {
    const rop = await ropIdOf(team);
    if (!rop) return true; // ROP topilmasa — hech kimni bloklamaymiz (fail-open)
    if (String(employeeId) === rop) return true;
    const teams = await leadBoard.getTeams(pool);
    return Array.isArray(teams[rop]) && teams[rop].map(String).includes(String(employeeId));
}

const LANG = { en: ['english', '🇬🇧 Ingliz tili'], de: ['german', '🇩🇪 Nemis tili'], kr: ['korean', '🇰🇷 Koreys tili'] };
const takeKeyboard = seq => ({ inline_keyboard: [[{ text: '✅ Men olaman', callback_data: `${CB_PREFIX}${seq}` }]] });
const head = (rec) => `🎓 <b>So'rovnoma lidi</b>${TEAMS[rec.team] ? ` · <b>${esc(TEAMS[rec.team].short)}</b> uchun` : ''}`;

// body: { id, team, name, phone, lang, origin, details[], tgUsername }
async function intake(b) {
    await ensureSchema();
    const ext = String(b.id || '').trim();
    if (!ext) return { ok: false, error: 'id yo\'q' };
    const dup = await pool.query('SELECT seq FROM survey_leads WHERE ext_id = $1', [ext]);
    if (dup.rows[0]) return { ok: true, duplicate: true, seq: dup.rows[0].seq };
    const team = TEAMS[b.team] ? b.team : '';
    const [langCode, langLabel] = LANG[b.lang] || ['english', '🌐 Til tanlanmagan'];
    const name = String(b.name || 'So\'rovnoma lidi').trim().slice(0, 120);
    const phone = String(b.phone || '').trim().slice(0, 40);
    const origin = String(b.origin || "So'rovnoma").trim().slice(0, 200);
    const details = (Array.isArray(b.details) ? b.details : []).map(x => String(x || '').trim().slice(0, 200)).filter(Boolean).slice(0, 12);
    const note = [`Manba: ${origin}`, langLabel.replace(/^\S+\s/, ''), ...details, TEAMS[team] && `Jamoa: ${TEAMS[team].short}`].filter(Boolean).join(' · ');
    const res = await insertLead({ name, phone, language: langCode, source: "So'rovnoma", externalId: `survey:${ext}`, leadType: 'sorovnoma', note });
    const summary = [
        `📍 ${esc(origin)}`,
        `👤 ${esc(name)}`,
        `📞 ${esc(phone || '—')}${b.tgUsername ? ` · @${esc(b.tgUsername)}` : ''}`,
        `${langLabel}`,
        ...details.map(d => `• ${esc(d)}`),
        TEAMS[team] && `👥 ${esc(TEAMS[team].label)}`,
    ].filter(Boolean).join('\n');
    const rec = (await pool.query(`INSERT INTO survey_leads (ext_id, lead_id, team, summary) VALUES ($1,$2,$3,$4) RETURNING *`, [ext, res.id || '', team, summary])).rows[0];
    const gid = await groupId();
    if (gid) {
        const m = await tg.sendMessage(gid, `${head(rec)}\n${summary}`, { reply_markup: takeKeyboard(rec.seq) }).catch(err => { console.error('[surveyLeads] guruh:', err.message); return null; });
        if (m?.message_id) await pool.query('UPDATE survey_leads SET group_id=$1, group_msg_id=$2 WHERE seq=$3', [gid, m.message_id, rec.seq]);
    }
    console.log(`[surveyLeads] #${rec.seq} team=${team || '-'} lead=${res.id} guruh=${gid ? 'ha' : 'YO\'Q'}`);
    return { ok: true, seq: rec.seq, leadId: res.id, duplicateLead: Boolean(res.duplicate) };
}

const isOurCallback = data => String(data || '').startsWith(CB_PREFIX);

async function handleTake(query, botUser) {
    await ensureSchema();
    const seq = Number(String(query.data).slice(CB_PREFIX.length));
    if (!TAKER_ROLES.has(botUser.role) || !botUser.employee_id) {
        await tg.answerCallbackQuery(query.id, 'Lidni faqat sotuv bo\'limi xodimi oladi', true);
        return null;
    }
    const cur = (await pool.query('SELECT * FROM survey_leads WHERE seq=$1', [seq])).rows[0];
    if (!cur) { await tg.answerCallbackQuery(query.id, 'Lid topilmadi', true); return null; }
    if (cur.taken_by_tg) { await tg.answerCallbackQuery(query.id, `Bu lidni ${cur.taken_by_name} oldi`, true); return null; }
    if (TEAMS[cur.team] && botUser.role !== 'admin' && !(await inTeam(cur.team, botUser.employee_id))) {
        await tg.answerCallbackQuery(query.id, `⛔ Bu lid boshqa jamoaga tegishli — ${TEAMS[cur.team].short}`, true);
        return null;
    }
    if (botUser.role === 'sales') {
        const { rows: [{ n }] } = await pool.query(
            `SELECT COUNT(*)::int AS n FROM leads WHERE deleted_at IS NULL AND manager_id = $1 AND COALESCE(status, '') = ANY($2)`,
            [String(botUser.employee_id), ['yangi-lidlar', '', 'new', 'organic', 'target']]);
        if (n >= MAX_UNTOUCHED) {
            await tg.answerCallbackQuery(query.id, `⛔ Sizda ${n} ta lid hali «Yangi lidlar»da turibdi. Avval ularni ishlang — keyin yangi lid olasiz.`, true);
            return null;
        }
    }
    const who = botUser.name || query.from?.first_name || 'Menejer';
    const { rows } = await pool.query(`UPDATE survey_leads SET taken_by_tg=$1, taken_by_name=$2, taken_at=NOW() WHERE seq=$3 AND taken_by_tg IS NULL RETURNING *`, [query.from.id, who, seq]);
    const rec = rows[0];
    if (!rec) { await tg.answerCallbackQuery(query.id, 'Bu lidni boshqa menejer oldi', true); return null; }
    if (rec.lead_id) {
        try {
            const lead = await getLeadById(rec.lead_id);
            if (lead && !lead.managerId) await upsertLead({ ...lead, managerId: String(botUser.employee_id) }, lead.language, { id: botUser.user_id || '', name: who });
        } catch (err) { console.error('[surveyLeads] CRM biriktirish:', err.message); }
    }
    const time = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
    if (rec.group_id && rec.group_msg_id) await tg.editMessageText(rec.group_id, rec.group_msg_id, `${head(rec)}\n${rec.summary}\n\n✅ <b>${esc(who)}</b> oldi · ${time}`).catch(() => {});
    await tg.answerCallbackQuery(query.id, '✅ Lid sizga biriktirildi. CRM\'da ko\'rinadi.');
    return null;
}

module.exports = { intake, isOurCallback, handleTake, settings, groupId, ropIdOf, ensureSchema, TEAMS };
