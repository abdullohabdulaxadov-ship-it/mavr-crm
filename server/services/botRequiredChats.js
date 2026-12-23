'use strict';
// Majburiy kanal va guruhlar (Abdulloh, 2026-12-03). @mavriy_bot'ga ulangandan keyin ham
// to'liq faollashish uchun har bir rol o'ziga tegishli kanal/guruhlarga a'zo bo'lishi SHART:
//   • o'quvchi:            Mavr School, Mavr Students
//   • har qanday xodim:    Mavr School, Mavr Students, Mavr Updates, Mavr Family
//   • Boshqaruv guruhi:    rahbariyat, ROP, HR, marketolog
//   • Qabulxona guruhi:    qabulxona administratori, rahbariyat
//   • ROP qo'shimcha:      Sotuv bo'limi, Exchange, Ustozlar, Yordamchi ustozlar (hammasi)
//   • rahbariyat qo'shimcha: Sotuv bo'limi, Exchange, Yordamchi ustozlar
//   • sotuv menejeri:      Sotuv bo'limi, Exchange
//   • ustoz:               Ustozlar, Exchange
//   • yordamchi ustoz:     o'z tilining «Yordamchi ustozlar» guruhi, Ustozlar, Exchange
//   • 3 ta «Yordamchi ustozlar» guruhi (ingliz, nemis, koreys): rahbariyat, ROP va sotuv menejerlari — hammasi
//   • o'quvchi qo'shimcha (Abdulloh, 2026-12-06): o'zining HAR BIR faol guruhining Telegram guruhi —
//     guruhga CRM'da «Telegram guruh (bot)» bog'langan bo'lsa (study_groups.data.telegramChatId).
//     Bog'lanmagan guruh vaqtincha talab qilinmaydi.
// A'zolik Telegram getChatMember orqali tekshiriladi — buning uchun bot har bir kanal/guruhda
// administrator bo'lishi kerak. Bot hali qo'shilmagan (chat ID noma'lum) yoki tekshira olmaydigan
// (admin emas) talab hisobga olinmaydi — fail-open: hech kim asossiz qulflanib qolmasin.
const { pool } = require('../db');
const tg = require('./telegramApi');

const CHATS = [
    { key: 'school', title: 'Mavr School', invite: 'https://t.me/MavrSchool', username: '@MavrSchool', match: ['mavr school', 'our school', 'mavrschool'], audience: ['student', 'staff'] },
    { key: 'students', title: 'Mavr Students', invite: 'https://t.me/+m7xP6TcNbOZjZTZl', match: ['mavr students', 'our students'], audience: ['student', 'staff'] },
    { key: 'updates', title: 'Mavr Updates', invite: 'https://t.me/+7iuzHFyhSWRhNjRl', match: ['mavr updates', 'updates', 'yangiliklar'], audience: ['staff'] },
    { key: 'family', title: 'Mavr Family', invite: 'https://t.me/+1V_eiK0SF-BiMzky', match: ['mavr family', 'family'], audience: ['staff'] },
    { key: 'boshqaruv', title: 'Boshqaruv', invite: 'https://t.me/+jKh_al9vINRlZmI1', match: ['boshqaruv', 'management', 'rahbariyat'], audience: ['admin', 'rop', 'hr', 'marketing'] },
    { key: 'sotuv', title: "Sotuv bo'limi", invite: 'https://t.me/+OLHGfLSRGMU2ZThl', match: ["sotuv bo'limi", 'sotuv', 'sales'], audience: ['admin', 'rop', 'sales'] },
    { key: 'exchange', title: 'Exchange', invite: 'https://t.me/+BwpZTWcpmUk1NDMy', match: ['exchange'], audience: ['admin', 'rop', 'sales', 'teacher', 'assistant'] },
    { key: 'ustozlar', title: 'Ustozlar', invite: 'https://t.me/+StBTwB32mRY5NGY1', match: ['ustozlar', 'teachers'], audience: ['rop', 'teacher', 'assistant'] },
    { key: 'qabulxona', title: 'Qabulxona', invite: 'https://t.me/+ev29eKsrHoUyNmE1', match: ['qabulxona'], audience: ['admin', 'reception'] },
// Yordamchi ustozlar — til bo'yicha 3 guruh (Abdulloh, 2026-12-23): rahbariyat, ROP, sotuv menejerlari va o'sha tilning yordamchi ustozi
    { key: 'yordamchilar', title: 'Yordamchi ustozlar | Ingliz', invite: 'https://t.me/+S1cJXAMeyZpmMDBi', match: ['yordamchi ustozlar', 'yordamchi', 'assistant'], audience: ['admin', 'rop', 'sales', 'assistant-english'] },
    { key: 'yordamchi_nemis', title: 'Yordamchi ustozlar | Nemis', invite: 'https://t.me/+djTy4lKd9txkMGE1', match: ['yordamchi ustozlar | nemis'], audience: ['admin', 'rop', 'sales', 'assistant-german'] },
    { key: 'yordamchi_koreys', title: 'Yordamchi ustozlar | Koreys', invite: 'https://t.me/+QjQzVeEL5uJjNDU1', match: ['yordamchi ustozlar | koreys'], audience: ['admin', 'rop', 'sales', 'assistant-korean'] },
];

const OK_TTL = 3 * 60 * 1000; // chat_member yangilanishi kelsa darhol tozalanadi
const BAD_TTL = 15 * 1000;
const memberCache = new Map(); // `${chatId}:${tgId}` → { ok, at }

// Shaxs (botIdentity person yoki bot_users qatori) → auditoriyalar
function audiencesOf(p) {
    const role = p.role || '';
    const hrRole = String(p.hrRole || p.hr_role || '').toLowerCase();
    const userRole = String(p.userRole || p.user_role || '').toLowerCase();
    if (role === 'student' || p.kind === 'student') return new Set(['student']);
    const set = new Set(['staff']);
    if (['admin', 'rop', 'sales', 'teacher', 'assistant', 'reception'].includes(role)) set.add(role);
    if (role === 'assistant') (Array.isArray(p.langs) && p.langs.length ? p.langs : ['english']).forEach(l => set.add(`assistant-${l}`));
    if (hrRole === 'hr' || hrRole.startsWith('hr-') || userRole === 'hr') set.add('hr');
    if (['marketolog', 'targetolog', 'marketing'].includes(hrRole) || ['targetolog', 'marketing', 'marketolog'].includes(userRole)) set.add('marketing');
    return set;
}

const norm = s => String(s || '').toLowerCase().replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim();

// Talab → chat ID: avval sozlamadagi qo'lda tanlangan ID, bo'lmasa bot qo'shilgan guruh/kanal nomi bo'yicha
async function settings() {
    const { rows } = await pool.query("SELECT data FROM json_data WHERE key = 'botRequiredChats'").catch(() => ({ rows: [] }));
    const d = rows[0]?.data;
    return d && typeof d === 'object' ? d : {};
}
async function saveMapping(map) {
    const clean = {};
    for (const c of CHATS) if (/^-?\d{5,20}$/.test(String(map?.[c.key] || ''))) clean[c.key] = String(map[c.key]);
    const data = { ...(await settings()), map: clean };
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('botRequiredChats', $1)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(data)]);
    memberCache.clear();
    return data;
}

let resolvedCache = { at: 0, value: null };
async function resolvedChats(force = false) {
    if (!force && resolvedCache.value && Date.now() - resolvedCache.at < 60 * 1000) return resolvedCache.value;
    const s = await settings();
    const map = s.map || {};
    const { rows: groups } = await pool.query('SELECT chat_id, title FROM bot_groups WHERE active = TRUE').catch(() => ({ rows: [] }));
    const used = new Set(Object.values(map).map(String));
    // Aniqroq nomlilar birinchi: "Assistant Teachers Group" Ustozlar emas, Yordamchi ustozlar
    const PRIORITY = ['yordamchi_nemis', 'yordamchi_koreys', 'yordamchilar', 'qabulxona', 'students', 'school', 'updates', 'family', 'boshqaruv', 'sotuv', 'exchange', 'ustozlar'];
    const byKey = {};
    for (const c of [...CHATS].sort((a, b) => PRIORITY.indexOf(a.key) - PRIORITY.indexOf(b.key))) {
        let chatId = map[c.key] ? String(map[c.key]) : '';
        let title = '';
        if (!chatId) {
            // Faqat nomi aynan mos kelsa (taxminiy moslash noto'g'ri chatga qulflab qo'yishi mumkin) —
            // boshqa hollarda rahbariyat Sozlamalar → Telegram bot'da chatni o'zi tanlaydi
            const byWord = groups.find(g => !used.has(String(g.chat_id)) && norm(g.title) === norm(c.title));
            if (byWord) { chatId = String(byWord.chat_id); title = byWord.title; used.add(chatId); }
        }
        if (!chatId && c.username) {
            try { const chat = await tg.call('getChat', { chat_id: c.username }); if (chat?.id) { chatId = String(chat.id); title = chat.title || ''; } } catch { /* bot hali qo'shilmagan */ }
        }
        if (chatId && !title) title = groups.find(g => String(g.chat_id) === chatId)?.title || '';
        byKey[c.key] = { ...c, chatId, chatTitle: title };
    }
    const out = CHATS.map(c => byKey[c.key]);
    resolvedCache = { at: Date.now(), value: out };
    return out;
}

// Xodim / xizmat chatlari — o'quv guruhiga HECH QACHON bog'lanmaydi, o'quvchidan talab qilinmaydi va ular
// uchun taklif havolasi yaratilmaydi (QA bloker: ROP guruhni «Boshqaruv»ga bog'lab, havola o'quvchilarga ketgan):
//   • CHATS (Mavr School/Students kanallari va barcha xodim kanal/guruhlari) — sozlama map + nom bo'yicha topilgan
//   • bot sozlamalari: mainGroupChatId, salesGroupChatId
//   • lid chatlari: TELEGRAM_LEAD_GROUP_CHAT_ID, 2+6 Meta lid kanali/guruhi (metaSheetLeads.targets)
// Chat ID kanonik ko'rinishi: «-0100…», «+…», bo'sh joy — bir xil raqam bir xil satr bo'ladi
function canonChatId(v) {
    const raw = String(v ?? '').trim();
    if (!/^[-+]?\d{1,24}$/.test(raw)) return '';
    try { const s = String(BigInt(raw)); return /^-?[1-9]\d{4,19}$/.test(s) ? s : ''; } catch { return ''; }
}
const normId = canonChatId;
// Xodim/xizmat chatlarining ma'lum havolalari (CHATS invite + username) — guruh telegramLink'iga qo'yib bo'lmaydi
function canonLink(v) {
    let s = String(v || '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^(www\.)?telegram\.(me|dog)\//, 't.me/');
    s = s.replace(/[?#].*$/, '').replace(/\/+$/, '').replace(/^t\.me\/joinchat\//, 't.me/+').replace(/^t\.me\/s\//, 't.me/');
    return s;
}
const SERVICE_LINKS = new Set(CHATS.flatMap(c => [c.invite, c.username ? 'https://t.me/' + c.username.replace(/^@/, '') : '']).filter(Boolean).map(canonLink));
function isServiceLink(link) { return !!link && SERVICE_LINKS.has(canonLink(link)); }
async function serviceChatIds() {
    const ids = new Set();
    const add = v => { const id = normId(v); if (id) ids.add(id); };
    const s = await settings().catch(() => ({}));
    Object.values(s.map || {}).forEach(add);
    try { (await resolvedChats()).forEach(c => add(c.chatId)); } catch { /* */ }
    try {
        const b = await require('./botSettings').getBotSettings();
        add(b.mainGroupChatId); add(b.salesGroupChatId);
    } catch { /* */ }
    add(process.env.TELEGRAM_LEAD_GROUP_CHAT_ID);
    add(process.env.META_LEADS_CHANNEL_ID); add(process.env.META_LEADS_GROUP_ID);
    // 2+6 Meta lid chatlari: sozlamada aniq tanlangani doim xizmat; nom bo'yicha avtomatik topilgani (metaSheetLeads
    // «lid/lead» qoidasi — «Holiday English» kabi o'quv guruhiga ham mos kelib qolishi mumkin) faqat guruh bo'lmasa
    try {
        const msl = require('./metaSheetLeads');
        const ms = await msl.settings().catch(() => ({}));
        add(ms.channelId); add(ms.groupId);
        const t = await msl.targets();
        add(t.groupId);
        const auto = normId(t.channelId);
        if (auto && !ids.has(auto)) {
            const { rows } = await pool.query('SELECT kind FROM bot_groups WHERE chat_id = $1', [auto]);
            if (!['group', 'supergroup'].includes(rows[0]?.kind)) add(auto);
        }
    } catch { /* */ }
    // Kanallar hech qachon o'quv guruhi emas. Nom sinonimlari bo'yicha chetlatish YO'Q (QA-3: false positive) —
    // asosiy himoya allowlist: chat nomida guruh kodi bo'lishi shart (chatTitleMatchesGroup)
    try {
        const { rows } = await pool.query("SELECT chat_id FROM bot_groups WHERE kind = 'channel'");
        rows.forEach(r => add(r.chat_id));
    } catch { /* */ }
    return ids;
}

// ALLOWLIST (QA-3): Telegram chat o'quv guruhiga faqat chat nomida guruh kodi (CRM guruh nomi, masalan «A2»,
// «PMT 1», «B1-14») alohida token sifatida uchrasa bog'lanadi. Katta-kichik harf farqsiz; harf/raqam
// chegaralari orasidagi «-», «_», «·», «.», bo'sh joy ixtiyoriy («PMT 1» = «PMT-1» = «pmt1»), lekin oldi va
// orqasida boshqa harf/raqam bo'lmasligi kerak («A2» ≠ «A21», «XA2»).
function groupCodeTokens(name) {
    return String(name || '').toLowerCase().normalize('NFKC').replace(/['‘’ʻʼ`]/g, ' ').match(/\p{L}+|\p{N}+/gu) || [];
}
function chatTitleMatchesGroup(title, groupName) {
    const tokens = groupCodeTokens(groupName);
    if (!tokens.length) return false;
    const esc = t => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const sep = "[\\s\\-–—_·.:/|'‘’ʻʼ`]*";
    const re = new RegExp(`(?<![\\p{L}\\p{N}])${tokens.map(esc).join(sep)}(?![\\p{L}\\p{N}])`, 'iu');
    return re.test(String(title || '').normalize('NFKC'));
}

// O'quvchining faol guruhlari → Telegram guruh talablari (kalit group:<id>)
let botIdCache = { at: 0, value: 0 };
async function botId() {
    if (botIdCache.value && Date.now() - botIdCache.at < 6 * 3600 * 1000) return botIdCache.value;
    try { const me = await tg.getMe(); if (me?.id) botIdCache = { at: Date.now(), value: Number(me.id) }; } catch { /* */ }
    return botIdCache.value;
}
// Bot shu chatda admin va taklif havolasi yarata oladimi (getChatMember — bot o'zi)
const botStatusCache = new Map(); // chatId → { at, value }
async function botChatStatus(chatId, { force = false } = {}) {
    const hit = botStatusCache.get(String(chatId));
    if (!force && hit && Date.now() - hit.at < 5 * 60 * 1000) return hit.value;
    let value;
    try {
        const id = await botId();
        if (!id) throw new Error('getMe');
        const m = await tg.call('getChatMember', { chat_id: chatId, user_id: id });
        value = { status: m?.status || '', admin: ['administrator', 'creator'].includes(m?.status),
            canInvite: m?.status === 'creator' || (m?.status === 'administrator' && m?.can_invite_users === true) };
        // Chat nomi o'zgargan bo'lsa (allowlist nomga bog'liq) — bot_groups yangilanadi
        try {
            const chat = await tg.call('getChat', { chat_id: chatId });
            if (chat && typeof chat.title === 'string') {
                value.title = chat.title;
                await pool.query('UPDATE bot_groups SET title = $2, kind = COALESCE(NULLIF($3, \'\'), kind), updated_at = NOW() WHERE chat_id = $1 AND (title <> $2 OR kind = \'\')',
                    [chatId, chat.title, chat.type || '']).catch(() => {});
            }
        } catch { /* nom yangilanmadi — eski nom bilan */ }
    } catch (err) {
        value = { status: 'unknown', admin: false, canInvite: false, error: err.message };
    }
    botStatusCache.set(String(chatId), { at: Date.now(), value });
    return value;
}
// Guruh talabi havolasi DOIM bog'langan chatdan (telegramChatId) — bot o'zi qo'shimcha taklif havolasi yaratadi
// (createChatInviteLink: asosiy havola bekor qilinmaydi), chatId bilan birga guruh yozuviga keshlaydi.
// Qo'lda yozilgan data.telegramLink ishlatilmaydi (QA bloker: unga xodim chati havolasi qo'yilsa o'quvchilarga ketardi)
// Single-flight: bir guruh+chat uchun bir vaqtdagi so'rovlar bitta create/revoke'ni kutadi (12 parallel → 1 create).
// Holat har safar bazadan qayta o'qiladi (chaqiruvchidagi `data` eskirgan bo'lishi mumkin).
const inviteFlights = new Map(); // `${groupId}:${chatId}` → Promise<link>
function botInviteFor(groupId, chatId, data) {
    const cached = data?.telegramBotInvite;
    const fresh = cached && Date.now() - new Date(cached.at || 0).getTime() < INVITE_TTL_MS;
    if (fresh && canonChatId(cached.chatId) === canonChatId(chatId) && cached.link && !(data?.telegramBotInvitePending || []).length) return Promise.resolve(cached.link);
    const key = `${groupId}:${canonChatId(chatId)}`;
    if (inviteFlights.has(key)) return inviteFlights.get(key);
    const flight = inviteFlight(groupId, chatId).finally(() => inviteFlights.delete(key));
    inviteFlights.set(key, flight);
    return flight;
}
async function inviteFlight(groupId, chatId) {
    const { rows } = await pool.query(`SELECT data->'telegramBotInvite' AS inv, data->'telegramBotInvitePending' AS pending FROM study_groups WHERE id = $1`, [groupId]);
    const cached = rows[0]?.inv || null;
    let pending = Array.isArray(rows[0]?.pending) ? rows[0].pending : [];
    // Oldin bekor qilinmay qolgan havolalarni qayta bekor qilishga urinish
    if (pending.length) pending = await retryPending(groupId, pending);
    const fresh = cached && Date.now() - new Date(cached.at || 0).getTime() < INVITE_TTL_MS;
    // Chat o'zgarsa yoki 24 soat o'tsa — yangisi (qo'lda bekor qilingan havola ham shu bilan tiklanadi)
    if (fresh && canonChatId(cached.chatId) === canonChatId(chatId) && cached.link) return cached.link;
    const st = await botChatStatus(chatId);
    if (!st.canInvite) return '';
    let link = '';
    try {
        const r = await tg.call('createChatInviteLink', { chat_id: chatId, name: 'Mavr ilova' });
        link = r?.invite_link || '';
    } catch (err) {
        console.error('[bot-chats] createChatInviteLink:', chatId, err.message);
        return '';
    }
    if (!link) return '';
    await pool.query(`UPDATE study_groups SET data = data || jsonb_build_object('telegramBotInvite', $2::jsonb) WHERE id = $1`,
        [groupId, JSON.stringify({ chatId: String(chatId), link, at: new Date().toISOString() })]).catch(() => {});
    if (cached?.link && cached.chatId && !(await revokeInvite(cached.chatId, cached.link))) {
        await addPendingRevoke(groupId, [{ chatId: String(cached.chatId), link: cached.link }]);
    }
    return link;
}
// Bekor qilinmay qolgan (Telegram xatosi) havolalar guruh yozuvida saqlanadi — keyingi safar qayta urinish
async function addPendingRevoke(groupId, items) {
    if (!items.length) return;
    await pool.query(`UPDATE study_groups SET data = jsonb_set(data, '{telegramBotInvitePending}',
        COALESCE(data->'telegramBotInvitePending', '[]'::jsonb) || $2::jsonb) WHERE id = $1`, [groupId, JSON.stringify(items)]).catch(() => {});
}
async function retryPending(groupId, pending) {
    const left = [];
    for (const it of pending) if (!(await revokeInvite(it.chatId, it.link))) left.push(it);
    await pool.query(`UPDATE study_groups SET data = jsonb_set(data, '{telegramBotInvitePending}', $2::jsonb) WHERE id = $1`,
        [groupId, JSON.stringify(left)]).catch(() => {});
    return left;
}
// Guruh saqlanganda (chat almashdi/uzildi, arxivlandi/o'chirildi): bekor qilish, xato bo'lsa pending'ga
async function revokeForGroup(groupId, items) {
    const failed = [];
    for (const it of items) if (it?.link && !(await revokeInvite(it.chatId, it.link))) failed.push({ chatId: String(it.chatId), link: it.link });
    await addPendingRevoke(groupId, failed);
    return failed.length === 0;
}
const INVITE_TTL_MS = 24 * 3600 * 1000;
// Bot yaratgan havolani bekor qilish (chat almashtirilganda/uzilganda, 24 soatlik yangilashda)
async function revokeInvite(chatId, link) {
    if (!chatId || !link || !tg.isConfigured()) return false;
    try { await tg.call('revokeChatInviteLink', { chat_id: chatId, invite_link: link }, { attempts: 1, timeoutMs: 8000 }); return true; }
    catch (err) {
        // Havola allaqachon bekor qilingan / topilmagan — qayta urinishdan foyda yo'q
        if (/INVITE_HASH_EXPIRED|invite link.*(revoked|not found|expired)|chat not found/i.test(err.message)) return true;
        console.error('[bot-chats] revokeChatInviteLink:', chatId, err.message); return false;
    }
}
// Guruhga chatni bog'lash mumkinmi (saqlash va CRM ro'yxati uchun yagona qoida)
async function chatLinkProblem(chatId, groupName) {
    const id = canonChatId(chatId);
    if (!id) return { code: 'bad', message: "Telegram guruh noto'g'ri tanlangan" };
    if ((await serviceChatIds()).has(id)) return { code: 'service', message: "Bu xodimlar/xizmat chati (kanal yoki xodimlar guruhi) — o'quv guruhiga bog'lab bo'lmaydi. O'quvchilar guruhining Telegram chatini tanlang" };
    const { rows } = await pool.query('SELECT title, kind FROM bot_groups WHERE chat_id = $1 AND active = TRUE', [id]);
    if (!rows[0]) return { code: 'nobot', message: 'Bu Telegram guruhda bot yoʻq — avval @mavriy_bot ni guruhga qoʻshing' };
    if (!chatTitleMatchesGroup(rows[0].title, groupName)) {
        return { code: 'name', message: `Telegram guruh nomida “${groupName}” bo'lishi kerak — Telegram'da guruh nomini o'zgartiring` };
    }
    return null;
}

// Yangi guruh ochilganda Telegram chatini o'zi bog'lash (Abdulloh, 2026-12-23): bot admin bo'lgan, hech qaysi guruhga
// bog'lanmagan va nomida guruh kodi bor chat AYNAN BITTA bo'lsa. PMT guruhlariga tegilmaydi. Qaytadi: { chatId, title } | { reason }
async function autoLinkChat(groupId) {
    const { rows: [g] } = await pool.query(`SELECT data->>'name' AS name, data->>'telegramChatId' AS chat, sales_lang FROM study_groups WHERE id = $1 AND deleted_at IS NULL`, [groupId]);
    if (!g || g.chat || g.sales_lang === 'pmt' || /^\s*PMT/i.test(g.name || '')) return { reason: 'skip' };
    const service = await serviceChatIds();
    const { rows } = await pool.query(`SELECT chat_id::text AS id, title FROM bot_groups WHERE active = TRUE AND kind IS DISTINCT FROM 'channel' AND kind IS DISTINCT FROM 'private'
        AND NOT EXISTS (SELECT 1 FROM study_groups s WHERE s.deleted_at IS NULL AND s.data->>'telegramChatId' = bot_groups.chat_id::text)`);
    // Nomi yangi almashtirilgan chat bazada eski nom bilan turishi mumkin — nom Telegram'dan qayta olinadi
    const found = (await Promise.all(rows.filter(r => !service.has(r.id)).map(async r => {
        const st = await botChatStatus(r.id, { force: true });
        const title = st.title || r.title;
        return st.admin && chatTitleMatchesGroup(title, g.name) ? { chatId: r.id, title } : null;
    }))).filter(Boolean);
    if (found.length !== 1) return { reason: found.length ? 'many' : 'none' };
    const { rowCount } = await pool.query(`UPDATE study_groups SET data = data || jsonb_build_object('telegramChatId', $2::text), updated_at = now()
        WHERE id = $1 AND COALESCE(data->>'telegramChatId', '') = '' AND deleted_at IS NULL`, [groupId, found[0].chatId]);
    if (!rowCount) return { reason: 'skip' };
    require('./staffGroups').reset();
    return found[0];
}

async function studentGroupChats(studentId) {
    if (!studentId) return [];
    const { rows } = await pool.query(`
        SELECT g.id, g.data FROM study_group_members m JOIN study_groups g ON g.id = m.group_id
         WHERE m.student_id = $1 AND m.status = 'active' AND g.deleted_at IS NULL
           AND COALESCE(g.data->>'archived', 'false') <> 'true'
           AND COALESCE(NULLIF(g.data->>'endDate', ''), '9999-12-31') >= to_char(NOW() AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD')
           AND (m.end_date IS NULL OR m.end_date >= (NOW() AT TIME ZONE 'Asia/Tashkent')::date)
         ORDER BY m.created_at`, [String(studentId)]);
    const seen = new Set();
    const out = [];
    const service = rows.some(g => g.data?.telegramChatId) ? await serviceChatIds() : new Set();
    for (const g of rows) {
        const chatId = canonChatId(g.data?.telegramChatId);
        if (!chatId || seen.has(chatId)) continue; // bog'lanmagan guruh — talab yo'q
        seen.add(chatId);
        // Himoya qatlami: xodim/xizmat chati bog'lanib qolgan bo'lsa — talab ham, havola ham yo'q
        if (service.has(chatId)) { console.error('[bot-chats] guruhga xizmat chati bog\'langan, e\'tiborsiz:', g.id, chatId); continue; }
        // Bot admin bo'lmasa a'zolikni tekshira olmaydi; taklif havolasi yarata olmasa o'quvchi qulfda qolib ketadi —
        // ikkala holda ham talab qilinmaydi (CRM oynasidagi ogohlantirish bilan bir xil)
        const st = await botChatStatus(chatId);
        if (!st.admin || !st.canInvite) continue;
        // Allowlist himoyasi: chat nomi (bot bilgan oxirgi nom) guruh kodiga mos kelmasa — talab ham, havola ham yo'q
        const { rows: bg } = await pool.query('SELECT title FROM bot_groups WHERE chat_id = $1 AND active = TRUE', [chatId]);
        if (!bg[0] || !chatTitleMatchesGroup(bg[0].title, g.data?.name)) { console.error('[bot-chats] chat nomi guruhga mos emas, e\'tiborsiz:', g.id, chatId); continue; }
        const invite = await botInviteFor(g.id, chatId, g.data);
        out.push({ key: `group:${g.id}`, title: `${g.data?.name || 'Guruh'} guruhi`, invite, chatId, group: true, audience: ['student'] });
    }
    return out;
}

function requiredFor(person, chats) {
    const aud = audiencesOf(person);
    return chats.filter(c => c.audience.some(a => aud.has(a)));
}

async function isMember(chatId, telegramId, force) {
    const key = `${chatId}:${telegramId}`;
    const hit = memberCache.get(key);
    if (!force && hit && Date.now() - hit.at < (hit.ok ? OK_TTL : BAD_TTL)) return hit.ok;
    let ok;
    try {
        const m = await tg.call('getChatMember', { chat_id: chatId, user_id: Number(telegramId) });
        ok = ['creator', 'administrator', 'member'].includes(m?.status) || (m?.status === 'restricted' && m?.is_member !== false);
    } catch (err) {
        // Bot admin emas yoki chat topilmadi — tekshirib bo'lmaydi, hech kimni qulflamaymiz
        console.error('[bot-chats] getChatMember:', chatId, err.message);
        ok = null;
    }
    if (ok !== null) memberCache.set(key, { ok, at: Date.now() });
    return ok;
}

// → { required:[...], missing:[{key,title,invite}], unknown:[...] }
// all: true — hisobot uchun hammasi (navbatga bo'linmaydi)
async function check(person, telegramId, { force = false, all = false } = {}) {
    if (!tg.isConfigured() || !telegramId) return { required: [], missing: [], unknown: [] };
    if (person?.role === 'assistant' && !person.langs) {
        const { rows } = await pool.query('SELECT lang, langs FROM hr_employees WHERE id = $1', [String(person.employeeId || person.employee_id || '')]).catch(() => ({ rows: [] }));
        const langs = String(rows[0]?.langs || rows[0]?.lang || '').split(',').map(x => x.trim().toLowerCase()).filter(Boolean);
        person = { ...person, langs };
    }
    const chats = requiredFor(person, await resolvedChats());
    if (person?.studentId && audiencesOf(person).has('student')) {
        try { chats.push(...await studentGroupChats(person.studentId)); }
        catch (err) { console.error('[bot-chats] o\'quvchi guruhlari:', err.message); }
    }
    if (person && !audiencesOf(person).has('student')) {
        try { chats.push(...await require('./staffGroups').requirements(person)); }
        catch (err) { console.error('[bot-chats] xodim guruhlari:', err.message); }
    }
    const missing = [], unknown = [];
    const state = new Map();
    await Promise.all(chats.map(async c => {
        if (!c.chatId) { unknown.push(c); return; }
        const ok = await isMember(c.chatId, telegramId, force);
        state.set(c.key, ok);
        if (ok && c.staffGroup) require('./staffGroups').hide(c.chatId, telegramId).catch(() => {}); // a'zo bo'ldi — anonim
        if (ok === null) unknown.push(c);
        else if (!ok) missing.push(c);
    }));
    // Tartib: avval kanallar (CHATS tartibida), keyin o'quvchi guruhlari
    const order = c => { const i = CHATS.findIndex(x => x.key === c.key); return i < 0 ? CHATS.length + chats.indexOf(c) : i; };
    missing.sort((a, b) => order(a) - order(b));
    // Xodim guruhlari bo'lib so'raladi: bir safar 3 ta, keyingisi 1 soatdan so'ng (staffJoinStage.js)
    if (!all && person && !audiencesOf(person).has('student')) {
        const staged = c => c.staffGroup || /^yordamchi/.test(c.key);
        const now = new Set(await require('./staffJoinStage').pick(telegramId, missing.filter(staged)).catch(err => { console.error('[bot-chats] navbat:', err.message); return []; }));
        for (let i = missing.length - 1; i >= 0; i -= 1) if (staged(missing[i]) && !now.has(missing[i])) missing.splice(i, 1);
    }
    const pub = c => ({ key: c.key, title: c.title, invite: c.invite || '', ...(c.group ? { kind: 'guruh', group: true } : {}) });
    // Tekshirib bo'lmaydigan (bot admin emas / chat noma'lum) talab ro'yxatda ko'rsatilmaydi — qulflamaydi
    const required = chats.filter(c => state.get(c.key) !== null && state.has(c.key)).map(c => ({ ...pub(c), member: state.get(c.key) === true }));
    return { required, missing: missing.map(pub), unknown: unknown.map(pub) };
}

function forgetChat(chatId) {
    botStatusCache.delete(String(chatId));
    for (const k of memberCache.keys()) if (k.startsWith(chatId + ':')) memberCache.delete(k);
}

function forget(telegramId) {
    for (const k of memberCache.keys()) if (k.endsWith(':' + telegramId)) memberCache.delete(k);
}

// Bot xabari: qo'shilish tugmalari + "Tekshirish"
function promptMarkup(missing) {
    return tg.inlineKeyboard([
        ...missing.filter(c => c.invite).map(c => [{ text: `➕ ${c.title}`, url: c.invite }]),
        [{ text: "✅ A'zo bo'ldim — tekshirish", callback_data: 'req:check' }],
    ]);
}
const CHANNEL_KEYS = new Set(['school', 'students', 'updates']);
function chatsWord(missing) {
    const ch = missing.filter(c => CHANNEL_KEYS.has(c.key)).length;
    const gr = missing.length - ch;
    if (ch && gr) return 'kanal va guruhlarga';
    if (ch) return ch > 1 ? 'kanallarga' : 'kanalga';
    return gr > 1 ? 'guruhlarga' : 'guruhga';
}
function promptText(missing, isStudent) {
    return `Oxirgi qadam: to'liq faollashish uchun quyidagi ${chatsWord(missing)} a'zo bo'ling:\n\n`
        + missing.map(c => `• ${tg.escapeHtml(c.title)}${c.invite ? '' : " — havolani ustozingizdan so'rang"}`).join('\n')
        + `\n\nA'zo bo'lgach «✅ A'zo bo'ldim — tekshirish» ni bosing. ${isStudent ? 'Ilova' : "CRM"} shundan keyin ochiladi.`;
}

module.exports = { CHATS, audiencesOf, studentGroupChats, botChatStatus, forgetChat, serviceChatIds, chatsWord, canonChatId, isServiceLink, chatTitleMatchesGroup, chatLinkProblem, autoLinkChat, revokeInvite, revokeForGroup, _botInviteFor: botInviteFor, resolvedChats, requiredFor, check, forget, saveMapping, settings, promptMarkup, promptText };
