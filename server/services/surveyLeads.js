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
            .then(() => backfillTeams())
            .catch(err => { ready = null; throw err; });
    }
    return ready;
}

// Jamoa: texnikumlar va 50-maktab — G'arbiy (west), qolgan maktablar — Janubiy (south)
const TEAM_SQL = `CASE WHEN extra_data->'pmtInfo'->>'institutionType' = 'texnikum' OR extra_data->'pmtInfo'->>'school' = '50' THEN 'west' ELSE 'south' END`;
async function backfillTeams() {
    const r = await pool.query(`UPDATE leads SET extra_data = COALESCE(extra_data,'{}'::jsonb) || jsonb_build_object('surveyTeam', ${TEAM_SQL})
        WHERE source = 'So''rovnoma' AND COALESCE(extra_data->>'surveyTeam','') = ''`);
    if (r.rowCount) console.log(`[surveyLeads] jamoa belgilandi: ${r.rowCount} ta lid`);
    await pool.query(`UPDATE leads SET lead_type = 'sorovnoma' WHERE source = 'So''rovnoma' AND COALESCE(lead_type,'') <> 'sorovnoma'`);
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

const digits9 = p => String(p || '').replace(/\D/g, '').slice(-9);
// Raqam bo'yicha mavjud lid (o'chirilmagan): eng yangisi
async function findLeadByPhone(phone) {
    const k = digits9(phone); if (k.length < 9) return null;
    const { rows } = await pool.query(
        `SELECT id, manager_id FROM leads WHERE deleted_at IS NULL AND (RIGHT(regexp_replace(COALESCE(phone,''), '\\D', '', 'g'), 9) = $1 OR RIGHT(regexp_replace(COALESCE(phone2,''), '\\D', '', 'g'), 9) = $1)
         ORDER BY created_at DESC NULLS LAST LIMIT 1`, [k]);
    return rows[0] || null;
}
async function addComment(leadId, text) {
    try {
        const lead = await getLeadById(leadId); if (!lead) return;
        const c = { id: require('crypto').randomUUID(), type: 'note', text, author: 'Tizim', ts: Date.now(), date: new Date().toLocaleDateString('uz-UZ') };
        await upsertLead({ ...lead, comments: [...(lead.comments || []), c] }, lead.language, { id: '', name: "So'rovnoma boti" });
    } catch (err) { console.error('[surveyLeads] izoh:', err.message); }
}
// Lidga o'qish joyi (pmtInfo) — bo'sh bo'lsa to'ldiriladi; texnikum Muassasalar ro'yxatida yo'q bo'lsa qo'shiladi
async function ensureInstitution(pmt) {
    if (!pmt?.institutionType || pmt.institutionType === 'none' || !pmt.school) return;
    await pool.query(`INSERT INTO institutions (id, type, name, region, created_by)
        SELECT $1, $2, $3, $4, 'So''rovnoma' WHERE NOT EXISTS (SELECT 1 FROM institutions WHERE deleted_at IS NULL AND type = $2 AND LOWER(name) = LOWER($3))`,
        ['in_' + require('crypto').randomBytes(8).toString('hex'), pmt.institutionType, String(pmt.school).slice(0, 120), String(pmt.region || '').slice(0, 80)]).catch(err => console.error('[surveyLeads] muassasa:', err.message));
}
async function applyPmt(leadId, pmt) {
    if (!pmt || !pmt.school) return;
    try {
        await ensureInstitution(pmt);
        const lead = await getLeadById(leadId); if (!lead) return;
        const cur = lead.pmtInfo || {};
        if (cur.school) return;
        const clean = {}; for (const k of ['region', 'school', 'institutionType', 'shift', 'grade', 'className', 'classLang']) if (pmt[k]) clean[k] = String(pmt[k]).slice(0, 120);
        await upsertLead({ ...lead, pmtInfo: { ...cur, ...clean } }, lead.language, { id: '', name: "So'rovnoma boti" });
    } catch (err) { console.error('[surveyLeads] pmtInfo:', err.message); }
}
// Mijozga (so'rovnoma botida) — qaysi menejer bog'lanishini xabar qilish
async function notifyClient(extId, employeeId) {
    const url = process.env.SURVEY_URL || 'https://talim-sorovnoma-production.up.railway.app', sec = process.env.SURVEY_LEADS_SECRET;
    if (!sec || !extId || !employeeId) return;
    try {
        const e = (await pool.query('SELECT name, phone FROM hr_employees WHERE id = $1', [String(employeeId)])).rows[0] || {};
        const bu = (await pool.query('SELECT username, phone FROM bot_users WHERE employee_id = $1 AND active = TRUE ORDER BY telegram_id DESC LIMIT 1', [String(employeeId)]).catch(() => ({ rows: [] }))).rows[0] || {};
        await fetch(url.replace(/\/$/, '') + '/api/crm-taken', { method: 'POST', headers: { 'content-type': 'application/json', 'x-survey-secret': sec },
            body: JSON.stringify({ id: extId, name: e.name || '', phone: e.phone || bu.phone || '', username: bu.username || '' }) });
    } catch (err) { console.error('[surveyLeads] mijozga xabar:', err.message); }
}
const mgrName = async id => (await pool.query('SELECT name FROM hr_employees WHERE id = $1', [String(id)])).rows[0]?.name || '';

// Ommaviy ko'chirish: so'rovnomadagi raqam qoldirganlar → «Yangi lidlar» (guruhga xabarsiz).
// rows: [{ id, name, phone, lang, origin, details[], note }]
async function importBatch(rows) {
    let created = 0, existed = 0, skipped = 0;
    for (const b of rows || []) {
        const phone = String(b.phone || '').trim();
        if (!b.id || digits9(phone).length < 9) { skipped++; continue; }
        const dup = await pool.query(`SELECT id FROM leads WHERE external_id = $1 LIMIT 1`, [`survey:${b.id}`]);
        if (dup.rows[0] || await findLeadByPhone(phone)) { existed++; continue; }
        const langCode = (LANG[b.lang] || [])[0] || (['russian', 'pmt', 'math', 'native', 'programming', 'english'].includes(b.lang) ? b.lang : null);
        const note = [`Manba: ${String(b.origin || "So'rovnoma").slice(0, 200)}`, ...(Array.isArray(b.details) ? b.details : []).map(x => String(x).slice(0, 300))].filter(Boolean).join(' · ');
        const ins = await insertLead({ name: String(b.name || "So'rovnoma lidi").slice(0, 120), phone: phone.slice(0, 40), phone2: String(b.phone2 || '').slice(0, 40), language: langCode, source: "So'rovnoma", externalId: `survey:${b.id}`, leadType: 'sorovnoma', note });
        await applyPmt(ins.id, b.pmt);
        created++;
    }
    await backfillTeams();
    return { ok: true, created, existed, skipped };
}

// body: { id, team, name, phone, lang, origin, details[], tgUsername }
async function intake(b) {
    await ensureSchema();
    const ext = String(b.id || '').trim();
    if (!ext) return { ok: false, error: 'id yo\'q' };
    const dup = await pool.query('SELECT seq FROM survey_leads WHERE ext_id = $1', [ext]);
    if (dup.rows[0]) return { ok: true, duplicate: true, seq: dup.rows[0].seq };
    const team = TEAMS[b.team] ? b.team : (b.pmt?.school === '50' || b.pmt?.institutionType === 'texnikum' ? 'west' : '');
    const [langCode, langLabel] = LANG[b.lang] || ['english', '🌐 Til tanlanmagan'];
    const name = String(b.name || 'So\'rovnoma lidi').trim().slice(0, 120);
    const phone = String(b.phone || '').trim().slice(0, 40);
    const origin = String(b.origin || "So'rovnoma").trim().slice(0, 200);
    const details = (Array.isArray(b.details) ? b.details : []).map(x => String(x || '').trim().slice(0, 200)).filter(Boolean).slice(0, 12);
    const note = [`Manba: ${origin}`, langLabel.replace(/^\S+\s/, ''), ...details, TEAMS[team] && `Jamoa: ${TEAMS[team].short}`].filter(Boolean).join(' · ');
    // Shu raqam (yoki shu so'rovnoma) CRM'da bormi — bo'lsa yangi lid ochilmaydi, o'sha lid ishlatiladi
    const prevBySurvey = (await pool.query(`SELECT id, manager_id FROM leads WHERE deleted_at IS NULL AND external_id = $1 LIMIT 1`, [`survey:${ext}`])).rows[0];
    const prev = prevBySurvey || await findLeadByPhone(phone);
    let res;
    if (prev) { res = { id: prev.id, duplicate: true }; await addComment(prev.id, `🔁 Botdan qayta ariza qoldirdi (o'qish niyati jiddiy)\n${note}`); }
    else res = await insertLead({ name, phone, language: langCode, source: "So'rovnoma", externalId: `survey:${ext}`, leadType: 'sorovnoma', note });
    await applyPmt(res.id, b.pmt);
    await backfillTeams();
    const ownerId = prev?.manager_id ? String(prev.manager_id) : '';
    const summary = [
        `📍 ${esc(origin)}`,
        `👤 ${esc(name)}`,
        `📞 ${esc(phone || '—')}${b.tgUsername ? ` · @${esc(b.tgUsername)}` : ''}`,
        `${langLabel}`,
        ...details.map(d => `• ${esc(d)}`),
        TEAMS[team] && `👥 ${esc(TEAMS[team].label)}`,
    ].filter(Boolean).join('\n');
    const pub = summary.split('\n').filter(l => !l.startsWith('📞')).join('\n') + '\n📞 <i>Raqam «Men olaman» bosgan menejerga yuboriladi</i>';
    const rec = (await pool.query(`INSERT INTO survey_leads (ext_id, lead_id, team, summary) VALUES ($1,$2,$3,$4) RETURNING *`, [ext, res.id || '', team, summary])).rows[0];
    const gid = await groupId();
    if (ownerId) {
        // Lid allaqachon menejerda — avtomatik o'sha menejerga; guruhga belgi albatta boradi
        const who = await mgrName(ownerId) || 'menejer';
        await pool.query('UPDATE survey_leads SET taken_by_tg = 0, taken_by_name = $1, taken_at = NOW() WHERE seq = $2', [who, rec.seq]);
        if (gid) {
            const m = await tg.sendMessage(gid, `🔁 <b>Qayta ariza</b>${TEAMS[team] ? ` · ${esc(TEAMS[team].short)}` : ''}\n${summary}\n\n➡️ Bu raqam CRM'da bor — avtomatik <b>${esc(who)}</b>ga biriktirildi`).catch(() => null);
            if (m?.message_id) await pool.query('UPDATE survey_leads SET group_id=$1, group_msg_id=$2 WHERE seq=$3', [gid, m.message_id, rec.seq]);
        }
        const bu = (await pool.query('SELECT chat_id FROM bot_users WHERE employee_id = $1 AND active = TRUE LIMIT 1', [ownerId]).catch(() => ({ rows: [] }))).rows[0];
        if (bu?.chat_id) await tg.sendMessage(bu.chat_id, `🔁 <b>Sizning lidingiz qayta ariza qoldirdi!</b>\n${summary}\n\nTezroq qo'ng'iroq qiling.`).catch(() => {});
        notifyClient(ext, ownerId);
        console.log(`[surveyLeads] #${rec.seq} qayta ariza → ${who}`);
        return { ok: true, seq: rec.seq, leadId: res.id, autoAssigned: who };
    }
    if (gid) {
        const m = await tg.sendMessage(gid, `${head(rec)}\n${pub}`, { reply_markup: takeKeyboard(rec.seq) }).catch(err => { console.error('[surveyLeads] guruh:', err.message); return null; });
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
    const pubT = rec.summary.split('\n').filter(l => !l.startsWith('📞')).join('\n');
    if (rec.group_id && rec.group_msg_id) await tg.editMessageText(rec.group_id, rec.group_msg_id, `${head(rec)}\n${pubT}\n\n✅ <b>${esc(who)}</b> oldi · ${time}`).catch(() => {});
    // Menejerga shaxsan — to'liq ma'lumot (raqam, Telegram)
    await tg.sendMessage(query.from.id, `✅ <b>Siz oldingiz — so'rovnoma lidi</b>\n${rec.summary}\n\nMijozga ismingiz va raqamingiz yuborildi — tezroq qo'ng'iroq qiling.`).catch(() => {});
    notifyClient(rec.ext_id, botUser.employee_id);
    await tg.answerCallbackQuery(query.id, '✅ Lid sizga biriktirildi. CRM\'da ko\'rinadi. Mijozga sizning ismingiz va raqamingiz yuborildi.');
    return null;
}

// Muassasa nomini tuzatish (so'rovnoma lidlarida): pmtInfo.school, izohlar va Muassasalar ro'yxati
async function renameInstitution(from, to) {
    const a = await pool.query(`UPDATE leads SET extra_data = jsonb_set(extra_data, '{pmtInfo,school}', to_jsonb($2::text)), comments = replace(comments, $1, $2), updated_at = NOW()
        WHERE source = 'So''rovnoma' AND extra_data->'pmtInfo'->>'school' = $1`, [from, to]);
    const b = await pool.query(`UPDATE institutions SET name = $2 WHERE LOWER(name) = LOWER($1) AND deleted_at IS NULL
        AND NOT EXISTS (SELECT 1 FROM institutions WHERE LOWER(name) = LOWER($2) AND deleted_at IS NULL)`, [from, to]);
    await pool.query(`UPDATE institutions SET deleted_at = NOW() WHERE LOWER(name) = LOWER($1) AND deleted_at IS NULL`, [from]);
    return { leads: a.rowCount, institutions: b.rowCount };
}
module.exports = { renameInstitution, importBatch, findLeadByPhone, intake, isOurCallback, handleTake, settings, groupId, ropIdOf, ensureSchema, TEAMS };
