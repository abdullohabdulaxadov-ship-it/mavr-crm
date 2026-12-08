// Meta Lead Ads → Google Sheet → CRM + Telegram.
//
// Oqim (Abdulloh, 2026-12-05):
//   1. Meta o'z integratsiyasi bilan formadagi lidni "2+6 Leadlar (Meta)" jadvaliga yozadi.
//   2. Jadvaldagi Apps Script har daqiqada yangi qatorlarni POST /api/meta/sheet-lead ga yuboradi.
//   3. Bu modul: CRM'da lid yaratadi (manba "Target", menejersiz), keyin
//        • lidlar kanaliga tartib raqami bilan arxiv xabari,
//        • "Sotuv bo'limi" guruhiga "✅ Men olaman" tugmasi bilan xabar yuboradi.
//   4. Birinchi bosgan sotuv menejeri lidni oladi: CRM'da unga biriktiriladi,
//      guruh va kanal xabari "→ Ism" deb yangilanadi, tugma yo'qoladi.
//
// Kanal: json_data.metaSheetLeads.channelId yoki META_LEADS_CHANNEL_ID.
// Guruh: botRequiredChats → 'sotuv' (yoki json_data.metaSheetLeads.groupId).

const { pool, insertLead, getLeadById, upsertLead } = require('../db');
const tg = require('./telegramApi');
const reqChats = require('./botRequiredChats');

const CB_PREFIX = 'mlt:';
const TAKER_ROLES = new Set(['sales', 'rop', 'admin']);
const MAX_UNTOUCHED = 3; // «Yangi lidlar»da shuncha ishlanmagan lid bo'lsa — yangi lid olinmaydi

let ready = null;
function ensureSchema() {
    if (!ready) {
        ready = pool.query(`
            CREATE TABLE IF NOT EXISTS meta_sheet_leads (
                seq            SERIAL PRIMARY KEY,
                meta_lead_id   TEXT UNIQUE NOT NULL,
                lead_id        TEXT NOT NULL,
                language       TEXT NOT NULL DEFAULT '',
                summary        TEXT NOT NULL DEFAULT '',
                channel_id     TEXT NOT NULL DEFAULT '',
                channel_msg_id BIGINT,
                group_id       TEXT NOT NULL DEFAULT '',
                group_msg_id   BIGINT,
                taken_by_tg    BIGINT,
                taken_by_name  TEXT NOT NULL DEFAULT '',
                taken_at       TIMESTAMPTZ,
                created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
            )`).then(() => pool.query('ALTER TABLE meta_sheet_leads ADD COLUMN IF NOT EXISTS remind_msg_id BIGINT, ADD COLUMN IF NOT EXISTS day_no INT')).catch(err => { ready = null; throw err; });
    }
    return ready;
}

async function settings() {
    const { rows } = await pool.query("SELECT data FROM json_data WHERE key = 'metaSheetLeads'").catch(() => ({ rows: [] }));
    const d = rows[0]?.data && typeof rows[0].data === 'object' ? rows[0].data : {};
    return d;
}

async function targets() {
    const s = await settings();
    let channelId = String(s.channelId || process.env.META_LEADS_CHANNEL_ID || '').trim();
    if (!channelId) {
        // Bot admin qilingan kanal nomida "lid/lead" bo'lsa — o'zi topadi
        const { rows } = await pool.query('SELECT chat_id, title FROM bot_groups WHERE active = TRUE').catch(() => ({ rows: [] }));
        const hit = rows.find(r => /l[ie]+a?d/i.test(String(r.title || '')) && String(r.chat_id).startsWith('-100'));
        if (hit) channelId = String(hit.chat_id);
    }
    let groupId = String(s.groupId || process.env.META_LEADS_GROUP_ID || '').trim();
    if (!groupId) {
        const chats = await reqChats.resolvedChats().catch(() => []);
        groupId = String(chats.find(c => c.key === 'sotuv')?.chatId || '');
    }
    // Vaqtincha faqat kanalga (Abdulloh, 2026-12-09): Sotuv bo'limi guruhiga «Men olaman» xabari yuborilmaydi.
    // Yoqish/o'chirish: Railway env META_LEADS_GROUP_OFF=1 yoki json_data.metaSheetLeads.groupOff = true.
    if (process.env.META_LEADS_GROUP_OFF === '1' || s.groupOff === true) groupId = '';
    return { channelId, groupId };
}

const LANGS = [
    { re: /nemis|german|deutsch|\bde\b/i, code: 'german', label: '🇩🇪 Nemis' },
    { re: /koreys|korean|\bkr\b/i, code: 'korean', label: '🇰🇷 Koreys' },
    { re: /ingliz|english|\ben\b/i, code: 'english', label: '🇬🇧 Ingliz' },
];
function detectLanguage(...texts) {
    const hay = texts.filter(Boolean).join(' ');
    return LANGS.find(l => l.re.test(hay)) || { code: 'english', label: '🌐 Til noma\'lum' };
}

// Jadval sarlavhalari Meta tilida keladi (полное_имя, номер_телефона, yoshingiz_nechada ...)
function pick(row, ...keys) {
    const lower = {};
    for (const [k, v] of Object.entries(row || {})) lower[String(k).toLowerCase().trim()] = v;
    for (const k of keys) {
        const hit = Object.keys(lower).find(x => x === k || x.includes(k));
        if (hit && String(lower[hit] ?? '').trim()) return String(lower[hit]).trim();
    }
    return '';
}

function cleanPhone(raw) {
    const s = String(raw || '').replace(/^p:/i, '').trim();
    const d = s.replace(/\D/g, '');
    if (d.length === 9) return '+998' + d;          // 93 441 15 05
    if (d.length === 12 && d.startsWith('998')) return '+' + d;
    return s;
}

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const TZ_DAY = `(created_at AT TIME ZONE 'Asia/Tashkent')::date`;
function dayStr(d) {
    return new Date(d || Date.now()).toLocaleDateString('ru-RU', { timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric' });
}
function label(rec) { return `${dayStr(rec.created_at)} · №${rec.day_no || rec.seq}`; }
function card(rec, extra = '') {
    return `📅 <b>${label(rec)}</b> · ${esc(rec.language)}\n${rec.summary}${extra}`;
}

const takeKeyboard = seq => ({ inline_keyboard: [[{ text: '✅ Men olaman', callback_data: `${CB_PREFIX}${seq}` }]] });

async function intake(row) {
    await ensureSchema();
    const metaId = String(pick(row, 'id') || '').replace(/^l:/i, '');
    if (!metaId) return { ok: false, error: 'id yo\'q' };
    const isTest = /test lead|dummy/i.test(JSON.stringify(row));

    const existing = await pool.query('SELECT seq, lead_id FROM meta_sheet_leads WHERE meta_lead_id = $1', [metaId]);
    if (existing.rows[0]) return { ok: true, duplicate: true, seq: existing.rows[0].seq };

    // Andijon filtri: boshqa viloyatdagilar lid sifatida olinmaydi
    if (Object.values(row).some(v => /boshqa viloyat|tumandanman/i.test(String(v || '')))) return { ok: true, skipped: 'boshqa viloyat' };

    const name = pick(row, 'ism', 'полное_имя', 'full_name', 'full name', 'name') || 'Meta lid';
    const phone = cleanPhone(pick(row, 'telefon', 'номер_телефона', 'phone_number', 'phone'));
    // Profildan avtomatik to'ldirilgan ism/raqam (yozilganidan farq qilsa, ikkalasini ham ko'rsatamiz)
    const autoName = pick(row, 'полное_имя', 'full_name', 'full name');
    const autoPhone = cleanPhone(pick(row, 'номер_телефона', 'phone_number'));
    const altName = autoName && autoName !== name ? autoName : '';
    const altPhone = autoPhone && autoPhone.replace(/\D/g, '') !== String(phone || '').replace(/\D/g, '') ? autoPhone : '';
    const cityOk = Object.values(row).some(v => /shahardaman|andijonda yashayman/i.test(String(v || ''))) || /^ha$/i.test(pick(row, 'shahar'));
    const igUser = pick(row, 'instagram').replace(/^@/, '');
    const age = pick(row, 'yoshingiz', 'возраст', 'age');
    const adset = pick(row, 'adset_name');
    const adName = pick(row, 'ad_name');
    const campaign = pick(row, 'campaign_name');
    const platform = pick(row, 'platform');
    const lang = detectLanguage(adset, campaign, adName);
    const viaSite = String(metaId).startsWith('ig:');
    const srcText = !viaSite ? 'Target orqali — Instagram forma to\'ldirgan'
        : String(metaId).startsWith('ig:web') ? 'Target (Direct) orqali — sayt orqali ro\'yxatdan o\'tgan'
        : 'Instagram izoh/Direct orqali — sayt orqali ro\'yxatdan o\'tgan';

    const noteParts = [`Manba: ${srcText}`, cityOk && 'Andijon shahridan: Ha', igUser && `Instagram username: ${igUser}`, altName && `Profildagi ism: ${altName}`, altPhone && `Profildagi raqam: ${altPhone}`, lang.label.replace(/^\S+\s/, ''), age && `Yosh: ${age}`, adset && `To'plam: ${adset}`, adName && `Reklama: ${adName}`, platform && `Platforma: ${platform}`].filter(Boolean);

    let leadId = '';
    if (!isTest) {
        const res = await insertLead({
            name, phone, language: lang.code, source: 'Target', externalId: `meta:${metaId}`,
            leadType: 'target', note: noteParts.join(' · '), fbLeadId: metaId,
            utmSource: platform || 'meta', utmCampaign: campaign, utmContent: adName,
        });
        leadId = res.id;
    }

    const summary = [
        `📍 ${esc(srcText)}`,
        cityOk && `🏙 Andijon shahridanmi: Ha`,
        `👤 ${esc(name)}`,
        igUser && `📷 Instagram username: <a href="https://instagram.com/${esc(igUser)}">${esc(igUser)}</a>`,
        altName && `👤 Profilda: ${esc(altName)}`,
        `📞 ${esc(phone || '—')}`,
        altPhone && `📞 Profilda: ${esc(altPhone)}`,
        age && `🎂 ${esc(age)}`,
        adName && `🎬 ${esc(adName)}`,
        isTest && '🧪 <i>Meta test lidi — CRM\'ga yozilmadi</i>',
    ].filter(Boolean).join('\n');

    const ins = await pool.query(
        `INSERT INTO meta_sheet_leads (meta_lead_id, lead_id, language, summary) VALUES ($1, $2, $3, $4) RETURNING *`,
        [metaId, leadId, lang.label, summary]);
    const rec = (await pool.query(
        `UPDATE meta_sheet_leads SET day_no = (SELECT COUNT(*) FROM meta_sheet_leads m WHERE (m.created_at AT TIME ZONE 'Asia/Tashkent')::date = $2::date AND m.seq <= $1)
         WHERE seq = $1 RETURNING *`, [ins.rows[0].seq, ins.rows[0].created_at.toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })])).rows[0];

    const { channelId, groupId } = await targets();
    if (channelId) {
        const m = await tg.sendMessage(channelId, card(rec, '\n\n⏳ <i>Menejer kutilmoqda</i>')).catch(err => { console.error('[metaSheetLeads] kanal:', err.message); return null; });
        if (m?.message_id) await pool.query('UPDATE meta_sheet_leads SET channel_id = $1, channel_msg_id = $2 WHERE seq = $3', [channelId, m.message_id, rec.seq]);
    }
    if (groupId) {
        const m = await tg.sendMessage(groupId, `🔥 <b>Yangi 2+6 lid</b>\n${card(rec)}`, { reply_markup: takeKeyboard(rec.seq) }).catch(err => { console.error('[metaSheetLeads] guruh:', err.message); return null; });
        if (m?.message_id) await pool.query('UPDATE meta_sheet_leads SET group_id = $1, group_msg_id = $2 WHERE seq = $3', [groupId, m.message_id, rec.seq]);
    }
    console.log(`[metaSheetLeads] #${rec.seq} ${lang.code} lead=${leadId || 'test'} kanal=${channelId ? 'ha' : 'YO\'Q'} guruh=${groupId ? 'ha' : 'YO\'Q'}`);
    return { ok: true, seq: rec.seq, leadId };
}

function isOurCallback(data) {
    return String(data || '').startsWith(CB_PREFIX);
}

async function handleTake(query, botUser) {
    await ensureSchema();
    const seq = Number(String(query.data).slice(CB_PREFIX.length));
    if (!TAKER_ROLES.has(botUser.role) || !botUser.employee_id) {
        await tg.answerCallbackQuery(query.id, 'Lidni faqat sotuv bo\'limi xodimi oladi', true);
        return null;
    }
    const who = botUser.name || query.from?.first_name || 'Menejer';
    // 2026-12-07 (Abdulloh): menejerda «Yangi lidlar» ustunida 3 ta va undan ko'p ishlanmagan lid turgan bo'lsa —
    // yangi lid olish taqiqlanadi va nima qilish kerakligi shaxsiy xabarda tushuntiriladi.
    if (botUser.role === 'sales') {
        const { rows: [{ n }] } = await pool.query(
            `SELECT COUNT(*)::int AS n FROM leads WHERE deleted_at IS NULL AND manager_id = $1
               AND COALESCE(status, '') = ANY($2)`, [String(botUser.employee_id), ['yangi-lidlar', '', 'new', 'organic', 'target']]);
        if (n >= MAX_UNTOUCHED) {
            await tg.answerCallbackQuery(query.id, `⛔ Sizda ${n} ta lid hali «Yangi lidlar»da turibdi. Avval ularni ishlang — keyin yangi lid olasiz.`, true);
            await tg.sendMessage(query.from.id, [
                `⛔ <b>Yangi lid olish vaqtincha yopiq</b>`,
                ``,
                `Sizda <b>${n} ta lid</b> hali «Yangi lidlar» ustunida turibdi — ya'ni ular bilan ishlanmagan ko'rinadi.`,
                ``,
                `Iltimos, zudlik bilan <b>kompyuterdan (mavriyat.uz)</b> yoki <b>telefondan (Jamoa ilovasi)</b> kiring va har biri bo'yicha:`,
                `📞 qo'ng'iroq qilgan bo'lsangiz — kerakli ustunga o'tkazing (Urinilmoqda: oldi / olmadi, Tashrif…);`,
                `📝 gaplashganingizni izohda qisqa yozib qo'ying.`,
                ``,
                `Jarayon to'liq yoritilsa, rahbariyat va ROP har bir lid qayerda turganini ko'radi — bu sizning natijangiz va bonusingiz uchun ham muhim. Yangi lidlar ${MAX_UNTOUCHED} tadan kam qolishi bilan yana «✅ Men olaman» ishlaydi.`,
            ].join('\n')).catch(() => {});
            return null;
        }
    }
    // Atomar: faqat birinchi bosgan oladi
    const { rows } = await pool.query(
        `UPDATE meta_sheet_leads SET taken_by_tg = $1, taken_by_name = $2, taken_at = NOW()
         WHERE seq = $3 AND taken_by_tg IS NULL RETURNING *`,
        [query.from.id, who, seq]);
    const rec = rows[0];
    if (!rec) {
        const cur = await pool.query('SELECT taken_by_name FROM meta_sheet_leads WHERE seq = $1', [seq]);
        await tg.answerCallbackQuery(query.id, cur.rows[0] ? `Bu lidni ${cur.rows[0].taken_by_name} oldi` : 'Lid topilmadi', true);
        return null;
    }

    if (rec.lead_id) {
        try {
            const lead = await getLeadById(rec.lead_id);
            if (lead && !lead.managerId) {
                await upsertLead({ ...lead, managerId: String(botUser.employee_id) }, lead.language, { id: botUser.user_id || '', name: who });
            }
        } catch (err) {
            console.error('[metaSheetLeads] CRM biriktirish:', err.message);
        }
    }

    const time = new Date().toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
    const tag = `\n\n✅ <b>${esc(who)}</b> oldi · ${time}`;
    if (rec.group_id && rec.group_msg_id) await tg.editMessageText(rec.group_id, rec.group_msg_id, `🔥 <b>2+6 lid</b>\n${card(rec, tag)}`).catch(() => {});
    if (rec.channel_id && rec.channel_msg_id) await tg.editMessageText(rec.channel_id, rec.channel_msg_id, card(rec, `\n\n→ <b>${esc(who)}</b> · ${time}`)).catch(() => {});
    if (rec.group_id && rec.remind_msg_id) await tg.deleteMessage(rec.group_id, rec.remind_msg_id).catch(() => {});
    await tg.answerCallbackQuery(query.id, '✅ Lid sizga biriktirildi. CRM\'da ko\'rinadi.');
    return null;
}

// 10 daqiqada hech kim olmasa — guruhga eslatma (bir marta)
async function remindUntaken() {
    await ensureSchema();
    const { rows } = await pool.query(
        `UPDATE meta_sheet_leads SET taken_by_name = taken_by_name
         WHERE taken_by_tg IS NULL AND group_msg_id IS NOT NULL
           AND created_at < NOW() - INTERVAL '10 minutes' AND created_at > NOW() - INTERVAL '11 minutes'
           AND EXTRACT(HOUR FROM created_at AT TIME ZONE 'Asia/Tashkent') BETWEEN 9 AND 20
         RETURNING seq, group_id, group_msg_id, day_no, created_at`);
    for (const r of rows) {
        const m = await tg.sendMessage(r.group_id, `⏰ <b>${label(r)}</b> lidni 10 daqiqadan beri hech kim olmadi!`, { reply_to_message_id: Number(r.group_msg_id) }).catch(() => null);
        const mid = m?.message_id || m?.result?.message_id;
        if (mid) {
            const { rows: t } = await pool.query('UPDATE meta_sheet_leads SET remind_msg_id = $1 WHERE seq = $2 RETURNING taken_by_tg', [mid, r.seq]);
            if (t[0]?.taken_by_tg) await tg.deleteMessage(r.group_id, mid).catch(() => {});
        }
    }
}

// Kun yakuni: Toshkent bo'yicha yangi kun boshlanganda kechagi hisobot kanalga
async function dailySummary() {
    await ensureSchema();
    const st = await settings();
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
    if (!st.lastSummaryDay) { await saveSettings({ lastSummaryDay: today }); return; }
    if (st.lastSummaryDay >= today) return;
    await saveSettings({ lastSummaryDay: today });
    const { rows } = await pool.query(
        `SELECT COUNT(*)::int AS n, COUNT(taken_by_tg)::int AS taken FROM meta_sheet_leads WHERE ${TZ_DAY} = ($1::date - 1)`, [today]);
    const { channelId } = await targets();
    if (!channelId) return;
    const y = new Date(Date.parse(today + 'T12:00:00+05:00') - 864e5);
    const { n, taken } = rows[0];
    await tg.sendMessage(channelId, `📊 <b>${dayStr(y)} — kun yakuni</b>\nBugun jami <b>${n} ta</b> lid keldi.${n ? `\nMenejer olgan: ${taken} ta` : ''}\n\n— Yangi kun: raqamlar №1 dan boshlanadi —`).catch(err => console.error('[metaSheetLeads] yakun:', err.message));
}

// Bir martalik: eski lidlarni kun bo'yicha raqamlab, xabarlarni tahrirlash
async function renumberOnce() {
    await ensureSchema();
    const st = await settings();
    if (st.renumberedV1) return;
    await saveSettings({ renumberedV1: true });
    await pool.query(`UPDATE meta_sheet_leads t SET day_no = x.n FROM (
        SELECT seq, ROW_NUMBER() OVER (PARTITION BY ${TZ_DAY} ORDER BY seq) AS n FROM meta_sheet_leads) x WHERE t.seq = x.seq`);
    const { rows } = await pool.query('SELECT * FROM meta_sheet_leads ORDER BY seq');
    for (const rec of rows) {
        const time = rec.taken_at ? new Date(rec.taken_at).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' }) : '';
        const who = esc(rec.taken_by_name || '');
        if (rec.group_id && rec.group_msg_id) {
            await tg.editMessageText(rec.group_id, rec.group_msg_id, rec.taken_by_tg
                ? `🔥 <b>2+6 lid</b>\n${card(rec, `\n\n✅ <b>${who}</b> oldi · ${time}`)}`
                : `🔥 <b>Yangi 2+6 lid</b>\n${card(rec)}`, rec.taken_by_tg ? {} : { reply_markup: takeKeyboard(rec.seq) }).catch(() => {});
        }
        if (rec.channel_id && rec.channel_msg_id) {
            await tg.editMessageText(rec.channel_id, rec.channel_msg_id, card(rec, rec.taken_by_tg ? `\n\n→ <b>${who}</b> · ${time}` : '\n\n⏳ <i>Menejer kutilmoqda</i>')).catch(() => {});
        }
    }
    console.log(`[metaSheetLeads] ${rows.length} ta lid qayta raqamlandi`);
}

async function saveSettings(patch) {
    const data = { ...(await settings()), ...patch };
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('metaSheetLeads', $1)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(data)]);
    return data;
}

module.exports = { dailySummary, renumberOnce, intake, isOurCallback, handleTake, remindUntaken, settings, saveSettings, targets, detectLanguage, ensureSchema };
