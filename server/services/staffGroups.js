'use strict';
// Xodimlar o'quv guruhlarining Telegram chatlarida (Abdulloh, 2026-12-23):
//   1) MAJBURIY A'ZOLIK (botGate → CRM qulfi): rahbariyat, ROP va qabulxona — CRM'ga bog'langan HAMMA o'quv guruhi;
//      sotuv menejeri — o'quvchisi (vaqtincha yozilgani ham) bor guruhlar. Bot admin bo'lmagan guruh talab qilinmaydi.
//   2) ANONIM: shu xodimlar guruhga kirishi bilan bot ularni anonim admin qiladi — a'zolar ro'yxatida o'quvchiga ko'rinmaydi,
//      yozsa guruh nomidan chiqadi. «… guruhga qo'shildi» xizmat xabari ham o'chiriladi. Guruhda faqat ustoz va o'quvchilar ko'rinadi.
//   3) XABAR: yangi guruh bog'lansa yoki menejer yangi guruhga o'quvchi yozsa — shaxsiyga havola; yangi guruhlar «Boshqaruv»ga ham.
//   4) Ishdan ketgan xodimning bot bergan anonim adminligi olinadi va guruhdan chiqariladi.
//   5) USTOZ: o'zi dars beradigan guruhda (teacherId / secondTeacherId) admin bo'ladi, «Ustoz» yorlig'i bilan va ANONIM EMAS —
//      o'quvchilar uni ko'rib turadi (Abdulloh, 2026-12-23).
// Kalit: notify.staffGroups (standart O'CHIQ — guruhlar bog'lab bo'lingach yoqiladi).
const { pool } = require('../db');
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = () => require('./botRequiredChats');

const ALL_ROLES = new Set(['admin', 'rop', 'reception']);
const HIDDEN_ROLES = new Set(['admin', 'rop', 'reception', 'sales']);
const esc = s => tg.escapeHtml(String(s ?? ''));
const enabled = async () => (await require('./botSettings').getBotSettings()).notify.staffGroups === true;

// Bog'langan faol o'quv guruhlari (bot admin): [{ id, name, chatId, invite }]
let cache = { at: 0, value: null, flight: null };
const reset = () => { cache = { at: 0, value: null, flight: null }; };
async function load() {
    const { rows } = await pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL AND COALESCE(data->>'telegramChatId', '') <> ''
        AND COALESCE(data->>'archived', 'false') <> 'true'
        AND COALESCE(NULLIF(data->>'endDate', ''), '9999-12-31') >= to_char(NOW() AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD')`);
    if (!rows.length) return [];
    const service = await rc().serviceChatIds();
    const { rows: bg } = await pool.query('SELECT chat_id::text AS id, title FROM bot_groups WHERE active = TRUE');
    const titles = new Map(bg.map(b => [b.id, b.title]));
    const out = (await Promise.all(rows.map(async r => {
        if (r.data?.salesLang === 'pmt' || /^\s*PMT/i.test(r.data?.name || '')) return null; // PMT — hozircha tegilmaydi (Abdulloh, 2026-12-23)
        const chatId = rc().canonChatId(r.data?.telegramChatId);
        if (!chatId || service.has(chatId) || !titles.has(chatId) || !rc().chatTitleMatchesGroup(titles.get(chatId), r.data?.name)) return null;
        const st = await rc().botChatStatus(chatId);
        if (!st.admin || !st.canInvite) return null;
        const invite = await staffInvite(r.id, chatId, r.data);
        return invite ? { id: r.id, name: r.data?.name || 'Guruh', chatId, invite, teachers: [r.data?.teacherId, r.data?.secondTeacherId].filter(Boolean).map(String) } : null;
    }))).filter(Boolean);
    return out.sort((a, b) => a.name.localeCompare(b.name, 'uz', { numeric: true }));
}
async function groups() {
    if (cache.value && Date.now() - cache.at < 60000) return cache.value;
    if (!cache.flight) cache.flight = load().then(v => { cache = { at: Date.now(), value: v, flight: null }; return v; }, e => { cache.flight = null; throw e; });
    return cache.flight;
}
// Xodimlar havolasi — doimiy (o'quvchilarniki 24 soatda almashadi, xabardagi havola esa eskirmasligi kerak)
async function staffInvite(groupId, chatId, data) {
    const c = data?.telegramStaffInvite;
    if (c?.link && String(c.chatId) === chatId) return c.link;
    try {
        const link = (await tg.call('createChatInviteLink', { chat_id: chatId, name: 'Xodimlar' }))?.invite_link || '';
        if (link) await pool.query(`UPDATE study_groups SET data = data || jsonb_build_object('telegramStaffInvite', $2::jsonb) WHERE id = $1`, [groupId, JSON.stringify({ chatId, link, at: new Date().toISOString() })]);
        return link;
    } catch (err) { console.warn('[staff-groups] havola:', chatId, err.message); return ''; }
}

async function managerGroupIds(employeeId) {
    if (!employeeId) return new Set();
    const { rows } = await pool.query(`SELECT DISTINCT m.group_id FROM study_group_members m JOIN students s ON s.id = m.student_id
        LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
        WHERE m.status = 'active' AND (m.end_date IS NULL OR m.end_date >= (NOW() AT TIME ZONE 'Asia/Tashkent')::date)
          AND COALESCE(NULLIF(l.manager_id, ''), NULLIF(s.extra_data->>'managerId', '')) = $1`, [String(employeeId)]);
    return new Set(rows.map(r => r.group_id));
}
async function groupsFor(person) {
    if (!person || person.kind === 'student') return [];
    if (ALL_ROLES.has(person.role)) return groups();
    if (person.role !== 'sales') return [];
    const mine = await managerGroupIds(person.employeeId || person.employee_id);
    return mine.size ? (await groups()).filter(g => mine.has(g.id)) : [];
}
// botRequiredChats.check uchun talablar
async function requirements(person) {
    if (!(await enabled())) return [];
    return (await groupsFor(person)).map(g => ({ key: `group:${g.id}`, title: `${g.name} guruhi`, invite: g.invite, chatId: g.chatId, group: true, staffGroup: true, audience: ['staff'] }));
}

// ── Anonim qilish ─────────────────────────────────────────────────────────
const RIGHTS = { is_anonymous: true, can_manage_chat: true, can_invite_users: true };
const done = new Map(); // `${chat}:${tg}` → { at, ok, error }
async function hide(chatId, telegramId, member = null) {
    const key = `${chatId}:${telegramId}`;
    const hit = done.get(key);
    if (hit && !member && Date.now() - hit.at < (hit.ok ? 6 * 3600e3 : 600e3)) return hit;
    const save = v => { const r = { at: Date.now(), ...v }; done.set(key, r); return r; };
    try {
        const m = member || await tg.call('getChatMember', { chat_id: chatId, user_id: Number(telegramId) });
        if (m.status === 'creator') return save({ ok: Boolean(m.is_anonymous), state: m.is_anonymous ? 'anonim' : 'egasi' });
        if (m.status === 'administrator' && m.is_anonymous) return save({ ok: true, state: 'anonim' });
        if (m.status === 'administrator' && m.can_be_edited === false) return save({ ok: false, state: 'boshqa-admin' });
        if (!['member', 'administrator'].includes(m.status)) return save({ ok: false, state: 'azo-emas' });
        const keep = m.status === 'administrator' ? Object.fromEntries(Object.entries(m).filter(([k, v]) => /^can_/.test(k) && k !== 'can_be_edited' && v === true)) : {};
        await tg.call('promoteChatMember', { chat_id: chatId, user_id: Number(telegramId), ...keep, ...RIGHTS });
        return save({ ok: true, state: 'anonim', now: true });
    } catch (err) { console.warn('[staff-groups] anonim:', chatId, telegramId, err.message); return save({ ok: false, state: 'xato', error: err.message }); }
}
// Ustoz — ochiq admin: ismi ko'rinadi, «Ustoz» yorlig'i bor. Guruhdan odam chiqarish huquqi berilmaydi.
const TEACHER_RIGHTS = ['can_manage_chat', 'can_delete_messages', 'can_pin_messages', 'can_invite_users', 'can_manage_video_chats'];
const TEACHER_TITLE = 'Ustoz';
const teaches = (g, u) => u?.role === 'teacher' && Boolean(u.employee_id) && g.teachers.includes(String(u.employee_id));
async function showTeacher(chatId, telegramId, member = null) {
    const key = `ustoz:${chatId}:${telegramId}`;
    const hit = done.get(key);
    if (hit && !member && Date.now() - hit.at < (hit.ok ? 6 * 3600e3 : 600e3)) return hit;
    const save = v => { const r = { at: Date.now(), ...v }; done.set(key, r); return r; };
    const id = { chat_id: chatId, user_id: Number(telegramId) };
    try {
        const m = member || await tg.call('getChatMember', id);
        if (m.status === 'creator') return save({ ok: !m.is_anonymous, state: 'egasi' });
        if (!['member', 'administrator'].includes(m.status)) return save({ ok: false, state: 'azo-emas' });
        if (m.status === 'administrator' && m.can_be_edited === false) return save({ ok: !m.is_anonymous, state: 'boshqa-admin' });
        const isAdmin = m.status === 'administrator';
        if (!isAdmin || m.is_anonymous) {
            const me = await tg.call('getChatMember', { chat_id: chatId, user_id: Number((await tg.getMe()).id) });
            const keep = isAdmin ? Object.keys(m).filter(k => /^can_/.test(k) && k !== 'can_be_edited' && m[k] === true) : [];
            const rights = Object.fromEntries([...new Set([...keep, ...TEACHER_RIGHTS])].filter(k => k === 'can_manage_chat' || me?.[k] === true).map(k => [k, true]));
            await tg.call('promoteChatMember', { ...id, ...rights, is_anonymous: false });
        }
        // Adminlik berilgandan so'ng Telegram uni bir necha soniyada ko'radi — yorliq kutib, qayta urinib qo'yiladi
        for (let i = 0; !m.custom_title && i < 3; i += 1) {
            try { await tg.call('setChatAdministratorCustomTitle', { ...id, custom_title: TEACHER_TITLE }); break; }
            catch (err) {
                if (i === 2 || !/not an administrator/i.test(err.message)) { console.warn('[staff-groups] yorliq:', chatId, err.message); return save({ ok: false, state: 'yorliqsiz', error: err.message }); }
                await new Promise(r => setTimeout(r, 2500));
            }
        }
        return save({ ok: true, state: 'ustoz-admin', now: !isAdmin || Boolean(m.is_anonymous) });
    } catch (err) { console.warn('[staff-groups] ustoz:', chatId, telegramId, err.message); return save({ ok: false, state: 'xato', error: err.message }); }
}
async function teacherUsers() {
    const { rows } = await pool.query(`SELECT b.* FROM bot_users b LEFT JOIN hr_employees h ON h.id = NULLIF(b.employee_id, '')
        WHERE b.active AND NOT b.blocked AND b.kind <> 'student' AND COALESCE(h.status, 'active') <> 'inactive' AND b.role = 'teacher'`);
    return rows;
}
async function showTeachers(chatId = '') {
    const all = (await groups()).filter(g => !chatId || g.chatId === chatId); const out = [];
    for (const u of await teacherUsers()) for (const g of all) {
        if (!teaches(g, u)) continue;
        if (chatId) done.delete(`ustoz:${chatId}:${u.telegram_id}`);
        out.push({ group: g.name, name: u.name, ...(await showTeacher(g.chatId, u.telegram_id)) });
    }
    return out;
}
async function hiddenStaff(telegramId) {
    const u = await ident.getBotUser(telegramId);
    if (!u || u.kind === 'student' || !u.active || !HIDDEN_ROLES.has(u.role)) return null;
    return u;
}
// chat_member hodisasi: xodim o'quv guruhiga kirdi
async function onChatMember(ev) {
    const m = ev?.new_chat_member; const uid = m?.user?.id;
    if (!uid || m.status !== 'member' || !(await enabled())) return;
    const g = (await groups()).find(x => x.chatId === String(ev.chat?.id));
    if (!g) return;
    if (await hiddenStaff(uid)) return void await hide(g.chatId, uid, m);
    const u = await ident.getBotUser(uid);
    if (u?.active && teaches(g, u)) await showTeacher(g.chatId, uid, m);
}
// «X guruhga qo'shildi» xizmat xabari — xodim bo'lsa o'chiriladi (ismi ko'rinmasin)
async function onJoinMessage(message) {
    const who = message?.new_chat_members || [];
    if (!who.length || !(await enabled())) return;
    const g = (await groups()).find(x => x.chatId === String(message.chat?.id));
    if (!g) return;
    const staff = await Promise.all(who.map(u => hiddenStaff(u.id)));
    if (staff.every(Boolean)) await tg.deleteMessage(g.chatId, message.message_id).catch(err => console.warn('[staff-groups] xizmat xabari:', g.name, err.message));
}

// Botga guruhda «Anonim qolish» + «Admin qo'shish» huquqi berildi — shu guruhdagi xodimlar darhol anonim qilinadi
async function onBotRights(ev) {
    const m = ev?.new_chat_member; const chatId = String(ev?.chat?.id || '');
    reset();
    if (m?.status !== 'administrator' || !m.is_anonymous || !m.can_promote_members || !(await enabled())) return 0;
    if (!(await groups()).some(g => g.chatId === chatId)) return 0;
    let n = 0;
    for (const u of await staffUsers()) { done.delete(`${chatId}:${u.telegram_id}`); if ((await hide(chatId, u.telegram_id)).now) n += 1; }
    await showTeachers(chatId);
    return n;
}
// Bot hamma guruhda anonim qila oladimi — xabarda shundagina va'da qilinadi
async function canHideAll(list) {
    const me = Number((await tg.getMe().catch(() => null))?.id) || 0;
    const r = await Promise.all(list.map(g => tg.call('getChatMember', { chat_id: g.chatId, user_id: me }).then(m => Boolean(m?.is_anonymous && m?.can_promote_members), () => false)));
    return r.length > 0 && r.every(Boolean);
}

async function staffUsers() {
    const { rows } = await pool.query(`SELECT b.* FROM bot_users b LEFT JOIN hr_employees h ON h.id = NULLIF(b.employee_id, '')
        WHERE b.active AND NOT b.blocked AND b.kind <> 'student' AND COALESCE(h.status, 'active') <> 'inactive' AND b.role = ANY($1)`, [[...HIDDEN_ROLES]]);
    return rows;
}
const person = u => ({ kind: u.kind, role: u.role, employeeId: u.employee_id });

// Holat: kim qaysi guruhga a'zo emas / anonim emas (yubormasdan, o'zgartirmasdan)
async function report() {
    const all = await groups(); const out = [];
    for (const u of await staffUsers()) {
        const need = await groupsFor(person(u)); const row = { name: u.name, role: u.role, need: need.length, missing: [], notHidden: [] };
        const st = await Promise.all(need.map(g => tg.call('getChatMember', { chat_id: g.chatId, user_id: Number(u.telegram_id) }).catch(() => null)));
        need.forEach((g, i) => { const m = st[i]; if (!m) return; if (['left', 'kicked'].includes(m.status)) row.missing.push(g.name); else if (!m.is_anonymous) row.notHidden.push(`${g.name}${m.status === 'member' ? '' : m.status === 'creator' ? ' (egasi)' : m.can_be_edited ? ' (admin)' : ' (boshqa admin qilgan)'}`); });
        out.push(row);
    }
    // Botning o'z huquqlari: anonim qila olishi uchun «Adminlar qo'shish» va «Anonim qolish» bo'lishi shart
    const me = Number((await tg.getMe().catch(() => null))?.id) || 0;
    const bot = await Promise.all(all.map(async g => { const m = await tg.call('getChatMember', { chat_id: g.chatId, user_id: me }).catch(() => null);
        return { name: g.name, promote: Boolean(m?.can_promote_members), anonymous: Boolean(m?.is_anonymous), del: Boolean(m?.can_delete_messages), invite: Boolean(m?.can_invite_users) }; }));
    const teachers = [];
    for (const u of await teacherUsers()) for (const g of all) {
        if (!teaches(g, u)) continue;
        const m = await tg.call('getChatMember', { chat_id: g.chatId, user_id: Number(u.telegram_id) }).catch(() => null);
        teachers.push({ group: g.name, name: u.name, status: m?.status || '?', anonymous: Boolean(m?.is_anonymous), title: m?.custom_title || '' });
    }
    return { groups: all.map(g => g.name), bot, staff: out, teachers };
}
// Hozir a'zo bo'lganlarni ham anonim qilish — hamma bog'langan guruhlar bo'yicha (o'quvchisi yo'q guruhdagi menejer ham)
let sweeping = false;
async function sweep() {
    if (sweeping) return { busy: true };
    sweeping = true;
    const sum = { hidden: 0, already: 0, problems: [] };
    try {
        const all = await groups();
        for (const u of await staffUsers()) for (const g of all) {
            const r = await hide(g.chatId, u.telegram_id);
            if (r.now) sum.hidden += 1; else if (r.ok) sum.already += 1; else if (r.state !== 'azo-emas') sum.problems.push(`${g.name}: ${u.name} — ${r.error || r.state}`);
        }
    } finally { sweeping = false; }
    sum.at = new Date().toISOString(); sweep.last = sum;
    return sum;
}

// ── Xabarlar ──────────────────────────────────────────────────────────────
const LANGS = [[/^D\s*-?\d/i, '🇩🇪 Nemis tili'], [/^K\s*-?\d/i, '🇰🇷 Koreys tili'], [/^PMT/i, '🏫 PMT'], [/^A\s*-?\d/i, '🇬🇧 Ingliz tili']];
function linksText(list) {
    const by = new Map(LANGS.map(l => [l[1], []])); by.set('📚 Boshqa', []);
    for (const g of list) by.get((LANGS.find(l => l[0].test(g.name)) || [0, '📚 Boshqa'])[1]).push(`<a href="${esc(g.invite)}">${esc(g.name)}</a>`);
    return [...by].filter(x => x[1].length).map(([k, v]) => `${k}: ${v.join(' · ')}`).join('\n');
}
const HIDE_NOTE = "🔒 Guruhda ismingiz ko'rinmaydi: bot sizni anonim qiladi, yozsangiz guruh nomidan chiqadi.";
function dmText(u, list, hidden = false) {
    return [`👥 <b>${list.length > 1 ? 'Guruhlarga' : 'Guruhga'} a'zo bo'ling</b>`, u.role === 'sales' ? "Bu yerda sizning o'quvchilaringiz bor. Guruh nomini bosib qo'shiling:" : "Guruh nomini bosib qo'shiling:", '',
        linksText(list), '', list.length > 3 ? "⚠️ Hammasiga birdan qo'shilmang, Telegram to'xtatib qo'yadi. CRM ularni 3 tadan so'raydi." : "⚠️ CRM ochilishi uchun a'zo bo'lish shart.", ...(hidden ? [HIDE_NOTE] : [])].join('\n');
}
function boardText(list, hidden = false) {
    return ["👥 <b>Yangi o'quv guruhlari — a'zo bo'ling</b>", "Boshqaruv, sotuv bo'limi rahbarlari va qabulxona hammasiga qo'shilishi shart. Guruh nomini bosing:", '', linksText(list), '',
        "Sotuv menejerlari o'quvchisi bor guruhlarga qo'shiladi, ularga havola shaxsiy boradi.", "⚠️ CRM bularni 3 tadan bo'lib so'raydi, a'zo bo'lmaguncha ochilmaydi.", ...(hidden ? [HIDE_NOTE] : [])].join('\n');
}
async function run(ctx) {
    if (ctx.settings.notify.staffGroups !== true) return 0;
    const all = await groups(); let n = 0;
    // Boshqaruv guruhiga — yangi bog'langan guruhlar bitta xabarda
    const { rows: log } = await pool.query("SELECT kind, dedupe_key FROM bot_sent WHERE kind = ANY($1)", [['staff-group-board', 'staff-group-dm', 'staff-group-gone']]);
    const sent = new Set(log.map(r => `${r.kind}|${r.dedupe_key}`));
    const fresh = all.filter(g => !sent.has(`staff-group-board|${g.id}:${g.chatId}`));
    if (fresh.length) {
        const board = String((await rc().resolvedChats().catch(() => [])).find(c => c.key === 'boshqaruv')?.chatId || '');
        if (board) { for (const g of fresh) await ident.rememberSent('staff-group-board', `${g.id}:${g.chatId}`, board);
            try { await tg.sendMessage(board, boardText(fresh, await canHideAll(fresh))); n += 1; } catch (err) { console.warn('[staff-groups] boshqaruv:', err.message); for (const g of fresh) await ident.forgetSent('staff-group-board', `${g.id}:${g.chatId}`); } }
    }
    // Shaxsiy: talab qilinadigan, hali a'zo bo'lmagan guruhlar — har guruh uchun bir marta, hammasi bitta xabarda
    for (const u of await staffUsers()) {
        const list = [];
        for (const g of await groupsFor(person(u))) {
            const key = `${g.id}:${g.chatId}:${u.telegram_id}`;
            if (sent.has(`staff-group-dm|${key}`)) continue;
            let m; try { m = await tg.call('getChatMember', { chat_id: g.chatId, user_id: Number(u.telegram_id) }); } catch { continue; }
            if (['left', 'kicked'].includes(m.status)) list.push(g); else { await ident.rememberSent('staff-group-dm', key, 0); await hide(g.chatId, u.telegram_id, m); }
        }
        if (!list.length) continue;
        for (const g of list) await ident.rememberSent('staff-group-dm', `${g.id}:${g.chatId}:${u.telegram_id}`, u.chat_id);
        try { await tg.sendMessage(u.chat_id, dmText(u, list, await canHideAll(list))); n += 1; } catch (err) { console.warn('[staff-groups] shaxsiy:', u.name, err.message); if (!err.unreachable) for (const g of list) await ident.forgetSent('staff-group-dm', `${g.id}:${g.chatId}:${u.telegram_id}`); }
        require('./botGate').invalidate();
    }
    await showTeachers().catch(err => console.warn('[staff-groups] ustozlar:', err.message));
    // Ishdan ketganlar: bot bergan anonim adminlik olinadi
    const { rows: gone } = await pool.query(`SELECT b.telegram_id, h.id, h.name FROM bot_users b JOIN hr_employees h ON h.id = b.employee_id WHERE b.employee_id <> '' AND h.status = 'inactive'`);
    for (const r of gone) {
        if (sent.has(`staff-group-gone|${r.id}:${all.length}`)) continue;
        for (const g of all) {
            try {
                const m = await tg.call('getChatMember', { chat_id: g.chatId, user_id: Number(r.telegram_id) });
                if (m.status !== 'administrator' || !m.can_be_edited || !m.is_anonymous) continue;
                await tg.call('promoteChatMember', { chat_id: g.chatId, user_id: Number(r.telegram_id), can_manage_chat: false });
                await tg.call('banChatMember', { chat_id: g.chatId, user_id: Number(r.telegram_id), revoke_messages: false });
                await tg.call('unbanChatMember', { chat_id: g.chatId, user_id: Number(r.telegram_id), only_if_banned: true });
            } catch (err) { console.warn('[staff-groups] ketgan xodim:', g.name, r.name, err.message); }
        }
        await ident.rememberSent('staff-group-gone', `${r.id}:${all.length}`, 0);
    }
    return n;
}

module.exports = { requirements, groups, groupsFor, hide, showTeachers, onBotRights, onChatMember, onJoinMessage, report, sweep, run, reset, dmText, boardText, linksText };
