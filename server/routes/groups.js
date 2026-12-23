// 7-vazifa: «Guruhlar» moduli API (services/studyGroups.js).
// Ko'rish: admin, ROP, boshliq, sotuv menejeri (hammasi, faqat ko'radi), ustoz (faqat o'z guruhlari).
// Guruh, a'zolik va sozlamalarni o'zgartirish: admin, ROP, boshliq (Administrator / Boshqaruvchi tokenda admin).
// Izoh, guruh eslatmasi va vazifa (eslatma) yozish: ko'ra oladigan barcha rollar (ustoz — o'z guruhida).
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const sg = require('../services/studyGroups');
const { pool } = require('../db');
const payroll = require('../services/studyPayroll').createService({ pool, groups: sg });
const parents = require('../services/studyParents').createService({ pool });
const tg = require('../services/telegramApi');

const router = express.Router();

const VIEW_ROLES = ['admin', 'rop', 'boshliq', 'sales_manager', 'teacher'];
const MANAGE_ROLES = ['admin', 'rop', 'boshliq'];

const allow = (roles, error) => (req, res, next) => (roles.includes(req.user?.role) ? next() : res.status(403).json({ error }));
const view = allow(VIEW_ROLES, "Guruhlar bo'limiga ruxsat yo'q");
const manage = allow(MANAGE_ROLES, "Guruhlarni faqat admin yoki ROP o'zgartira oladi");

// Tarixga login emas, xodimning ismi yoziladi (tokenda ism yo'q) — so'rov davomida bir marta o'qiladi
async function withActor(req, res, next) {
    let name = '';
    try {
        const { rows } = await pool.query('SELECT name FROM users WHERE id = $1', [req.user?.id]);
        name = rows[0]?.name || '';
    } catch { /* ism topilmasa login yoziladi */ }
    req.actorName = String(name || req.user?.name || req.user?.email || '').slice(0, 120);
    next();
}
const actorName = req => req.actorName || String(req.user?.email || '').slice(0, 120);

function fail(res, err, where) {
    if (err.status) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}), ...(err.capacity ? { capacity: err.capacity, count: err.count } : {}) });
    console.error(where, err);
    res.status(500).json({ error: "Guruhlar bo'limida xatolik" });
}

const handle = (where, fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    } catch (err) {
        fail(res, err, where);
    }
};

router.use(authRequired, withActor);

router.get('/', view, handle('GET /api/groups', req => sg.listGroups(req.user)));

router.get('/settings', view, handle('GET /api/groups/settings', async () => ({ settings: await sg.getSettings() })));
router.put('/settings', manage, clientVersionRequired,
    handle('PUT /api/groups/settings', async req => ({ ok: true, settings: await sg.saveSettings(req.body?.settings, actorName(req)) })));

// 2-bosqich: xavf ostidagi o'quvchilar (CRM bildirishnomasi) — ROP / admin / boshliq / ustoz
router.get('/alerts', allow(sg.MARK_ROLES, "Ruxsat yo'q"), handle('GET /api/groups/alerts', req => sg.getAlerts(req.user)));

// 3-bosqich: barcha o'quvchilar balansi («Qarzdorlar», ro'yxatlar) — hisoblar avval yetib olinadi
router.get('/balances', view, handle('GET /api/groups/balances', req => sg.getBalances(req.user)));

// 4-bosqich: ustozlar dars soatlari (admin/ROP — hammasi, ustoz — o'zi), kunlik ish (sinov/qo'lda), modme importi
router.get('/teachers-report', allow(sg.MARK_ROLES, "Ruxsat yo'q"), handle('GET /api/groups/teachers-report', req => sg.teachersReport(String(req.query.month || ''), req.user)));
router.get('/payroll/config', handle('GET /api/groups/payroll/config', req => {
    req.res.set('Cache-Control', 'private, no-store');
    return payroll.config(req.user);
}));
router.post('/payroll/rules', clientVersionRequired, handle('POST /api/groups/payroll/rules', req => payroll.save(req.body || {}, req.user, actorName(req))));
router.post('/payroll/rules/retire', clientVersionRequired, handle('POST payroll rule retirement', req => payroll.retire(req.body || {}, req.user, actorName(req))));
router.get('/payroll/preview',handle('GET payroll confirmation preview',req=>{
    req.res.set('Cache-Control','private, no-store');
    return payroll.preview(String(req.query.groupId||''),String(req.query.month||''),req.user);
}));
router.post('/payroll/confirm',clientVersionRequired,handle('POST payroll confirmation',req=>payroll.confirm(req.body||{},req.user,actorName(req))));
router.post('/payroll/refund-review',clientVersionRequired,handle('POST payroll refund review',req=>payroll.resolveReview(req.body||{},req.user,actorName(req))));
router.get('/payroll/report', handle('GET /api/groups/payroll/report', req => {
    req.res.set('Cache-Control', 'private, no-store');
    return payroll.report(String(req.query.month || ''), req.user);
}));
router.get('/deliveries', handle('GET group deliveries', req => {
    req.res.set('Cache-Control','private, no-store');
    return sg.deliveryQueue(req.user);
}));
router.post('/deliveries/resolve',clientVersionRequired,handle('POST group delivery resolution',req=>sg.resolveDelivery(req.body||{},req.user,actorName(req))));
router.post('/run-daily', manage, clientVersionRequired, handle('POST /api/groups/run-daily', () => sg.runDailyJobs({ force: true })));
router.post('/import', manage, clientVersionRequired,
    handle('POST /api/groups/import', async req => ({ ok: true, ...(await sg.importFromModme(req.body?.rows, actorName(req))) })));

router.post('/members/bulk-transfer', manage, clientVersionRequired,
    handle('POST /api/groups/members/bulk-transfer', req => sg.bulkTransferMembers(req.body || {}, req.user, actorName(req))));

router.post('/', manage, clientVersionRequired,
    handle('POST /api/groups', async req => {
        const out = await sg.saveGroup({ input: req.body?.group, actor: actorName(req), force: Boolean(req.body?.force), user: req.user });
        // Telegram chat nomida guruh kodi bo'lsa — o'zi bog'lanadi (guruh ochilishiga xalaqit bermaydi)
        if (sg.canLinkTelegramChat(req.user) && !out.group.telegramChatId) {
            const link = await require('../services/botRequiredChats').autoLinkChat(out.group.id).catch(e => { console.warn('[auto-link]', e.message); return {}; });
            if (link.chatId) { out.group.telegramChatId = link.chatId; out.telegramLinked = link.title; }
        }
        return { ok: true, ...out };
    }));

// Guruh oynasi: «Telegram guruh (bot)» tanlovi. Ro'yxatda bot qo'shilgan guruh/superguruhlar (kanallar va ID bo'yicha
// xizmat chatlari kirmaydi); ?name=<guruh nomi> bo'lsa har biriga `matches` — allowlist: chat nomida guruh kodi.
// Mos kelmaganlari tanlovda o'chiq (izoh bilan). canLink — faqat admin/boshqaruvchi bog'lay oladi (boshqalarga faqat o'qish).
router.get('/telegram-chats', manage, handle('GET /api/groups/telegram-chats', async req => {
    const reqChats = require('../services/botRequiredChats');
    const groupName = String(req.query.name || '').slice(0, 40);
    const { rows } = await pool.query('SELECT chat_id, title, kind FROM bot_groups WHERE active = TRUE ORDER BY title, chat_id');
    const { rows: linked } = await pool.query(`SELECT id, data->>'name' AS name, data->>'telegramChatId' AS chat FROM study_groups
        WHERE deleted_at IS NULL AND COALESCE(data->>'telegramChatId', '') <> ''`);
    const configured = tg.isConfigured();
    const service = await reqChats.serviceChatIds();
    const chats = [];
    for (const r of rows) {
        let kind = r.kind || '';
        if (!kind && configured) {
            try {
                const chat = await tg.call('getChat', { chat_id: r.chat_id }, { attempts: 1, timeoutMs: 5000 });
                kind = chat?.type || '';
                if (kind) await pool.query('UPDATE bot_groups SET kind = $2 WHERE chat_id = $1', [r.chat_id, kind]);
            } catch { /* turi noma'lum — guruh deb ko'rsatamiz */ }
        }
        if (kind === 'channel' || kind === 'private' || service.has(String(r.chat_id))) continue;
        const st = configured ? await reqChats.botChatStatus(String(r.chat_id)) : { status: 'unknown', admin: false, canInvite: false };
        const title = st.title || r.title || String(r.chat_id);
        chats.push({ chatId: String(r.chat_id), title, kind: kind || 'group', botStatus: st.status, botAdmin: !!st.admin, botCanInvite: !!st.canInvite,
            matches: groupName ? reqChats.chatTitleMatchesGroup(title, groupName) : null,
            linkedGroups: linked.filter(g => String(g.chat) === String(r.chat_id)).map(g => ({ id: g.id, name: g.name || '' })) });
    }
    return { chats, botConfigured: configured, canLink: sg.canLinkTelegramChat(req.user) };
}));


// POST /api/groups/announce — guruh Telegram chatlariga video + matn + (ixtiyoriy) Student App ulanish ro'yxati.
// Faqat admin/boshqaruvchi. dryRun:true — hech narsa yubormaydi, matnlarni qaytaradi. Parol hech qachon chiqmaydi;
// login (telefon) faqat oxirgi 2 raqami bilan ko'rsatiladi.
router.post('/announce', authRequired, handle('POST /api/groups/announce', async req => {
    if (!sg.canLinkTelegramChat(req.user)) throw Object.assign(new Error('Faqat admin yoki boshqaruvchi'), { status: 403 });
    const b = req.body || {};
    const names = (Array.isArray(b.groupNames) ? b.groupNames : []).map(x => String(x).trim()).filter(Boolean).slice(0, 30);
    const caption = String(b.caption || '').slice(0, 1024);
    const videoUrl = String(b.videoUrl || '');
    if (videoUrl && !/^https:\/\/(www\.)?mavriyat\.uz\//.test(videoUrl)) throw Object.assign(new Error('Video faqat mavriyat.uz dan'), { status: 400 });
    const { rows: groups } = await pool.query(`SELECT id, data->>'name' AS name, data->>'telegramChatId' AS chat FROM study_groups
        WHERE deleted_at IS NULL AND data->>'name' = ANY($1::text[])`, [names]);
    const esc = tg.escapeHtml;
    const out = [];
    for (const name of names) {
        const g = groups.find(x => x.name === name);
        if (!g) { out.push({ name, error: 'guruh topilmadi' }); continue; }
        const { rows: st } = await pool.query(`SELECT s.name, s.phone, s.extra_data->>'appConnectedAt' AS conn, s.extra_data->>'login' AS login
            FROM study_group_members m JOIN students s ON s.id = m.student_id
            WHERE m.group_id = $1 AND m.status = 'active' ORDER BY s.name`, [g.id]);
        const mask = ph => { const d = String(ph || '').replace(/\D/g, ''); return d.length >= 9 ? `+998 •• ••• •• ${d.slice(-2)}` : '—'; };
        let roster = '';
        if (b.includeRoster) {
            const on = st.filter(x => x.conn).length;
            roster = [`📋 <b>${esc(name)} — Mavr ilovasi</b>`, `Ulangan: ${on} / ${st.length}`, '',
                ...st.map((x, i) => `${i + 1}. ${x.conn ? '✅' : '⏳'} ${esc(x.name || '')} — <code>${esc(mask(x.login || x.phone))}</code>`), '',
                '✅ — ilovaga kirgan · ⏳ — hali kirmagan', 'Login — o\'z telefon raqamingiz, parol — uning oxirgi 4 ta raqami.',
                'Kira olmasangiz: @mavriy_bot → «🔑 Ilova paroli»'].join('\n');
        }
        const item = { name, chat: g.chat || '', students: st.length, connected: st.filter(x => x.conn).length, roster };
        if (!g.chat) { item.error = 'Telegram chat bog\'lanmagan'; out.push(item); continue; }
        if (!b.dryRun) {
            try {
                if (videoUrl) await tg.call('sendVideo', { chat_id: g.chat, video: videoUrl, caption, parse_mode: 'HTML', supports_streaming: true }, { timeoutMs: 60000 });
                else if (caption) await tg.sendMessage(g.chat, caption);
                if (roster) await tg.sendMessage(g.chat, roster);
                item.sent = true;
            } catch (e) { item.error = String(e.message || e); }
        }
        out.push(item);
    }
    return { ok: true, dryRun: !!b.dryRun, groups: out };
}));

router.get('/:id', view, handle('GET /api/groups/:id', req => sg.getGroupDetail(req.params.id, req.user)));

// effectiveFrom — dars kunlari o'zgarsa yangi kunlar qaysi sanadan amal qiladi (standart: bugun, kelajak — yo'q); tarix data.scheduleHistory
router.put('/:id', manage, clientVersionRequired,
    handle('PUT /api/groups/:id', async req => ({ ok: true, ...(await sg.saveGroup({ id: req.params.id, input: req.body?.group, actor: actorName(req), force: Boolean(req.body?.force), user: req.user,
        effectiveFrom: req.body?.effectiveFrom ?? req.body?.group?.effectiveFrom ?? null })) })));

// J-AcadGroupEdit: xona + Telegram (sotuv raqamli guruhidan yaratilgan guruh uchun ham)
router.patch('/:id/slot', manage, clientVersionRequired,
    handle('PATCH /api/groups/:id/slot', async req => ({ ok: true, ...(await sg.setGroupSlot(req.params.id, req.body || {}, actorName(req))) })));

router.delete('/:id', manage, clientVersionRequired,
    handle('DELETE /api/groups/:id', async req => ({ ok: true, ...(await sg.deleteGroup(req.params.id, actorName(req), req.user)) })));

// 2026-12-20 (Abdulloh): ochilayotgan guruhga qulf — sotuvchilar yangi o'quvchi yoza olmaydi, ro'yxatni ko'radi
router.post('/:id/enroll-lock', authRequired, clientVersionRequired, handle('POST /api/groups/:id/enroll-lock', async req => {
    if (!['admin', 'boshqaruvchi', 'boshliq'].includes(req.user?.role)) { const e = new Error("Qulfni faqat admin yoki boshqaruvchi qo'yadi"); e.status = 403; throw e; }
    return { ok: true, group: await sg.setEnrollLock(req.params.id, Boolean(req.body?.locked), actorName(req)) };
}));

// Mahkamlash — har bir foydalanuvchining o'z ro'yxati uchun
router.post('/:id/pin', view, clientVersionRequired, handle('POST /api/groups/:id/pin', async req => {
    await sg.groupAccessForUser(req.params.id, req.user);
    return { ok: true, group: await sg.togglePin(req.params.id, req.user.id) };
}));

router.post('/:id/members', manage, clientVersionRequired,
    handle('POST /api/groups/:id/members', async req => ({ ok: true, ...(await sg.addMember(req.params.id, req.body || {}, actorName(req))) })));

// 3-bosqich: to'lovlar va chegirmalar (umumiy «/:action» marshrutidan oldin turishi shart)
router.get('/:id/members/:mid/ledger', view, handle('GET /api/groups/:id/members/:mid/ledger', req => sg.getMemberLedger(req.params.id, req.params.mid, req.user)));
router.post('/:id/members/:mid/payments', manage, clientVersionRequired,
    handle('POST /api/groups/:id/members/:mid/payments', async req => ({ ok: true, ...(await sg.recordPayment(req.params.id, req.params.mid, req.body || {}, actorName(req), { id: req.user?.id, name: actorName(req) })) })));
router.post('/:id/members/:mid/discounts', manage, clientVersionRequired,
    handle('POST /api/groups/:id/members/:mid/discounts', async req => ({ ok: true, ...(await sg.setDiscount(req.params.id, req.params.mid, req.body || {}, actorName(req))) })));
router.post('/:id/members/:mid/price', manage, clientVersionRequired,
    handle('POST /api/groups/:id/members/:mid/price', async req => ({ ok: true, ...(await sg.setMemberPrice(req.params.id, req.params.mid, { price: req.body?.price, from: req.body?.from }, actorName(req))) })));
router.post('/:id/members/:mid/reprice', manage, clientVersionRequired,
    handle('POST /api/groups/:id/members/:mid/reprice', async req => ({ ok: true, ...(await sg.repriceMember(req.params.id, req.params.mid, actorName(req))) })));
router.delete('/:id/members/:mid/discounts/:did', manage, clientVersionRequired,
    handle('DELETE /api/groups/:id/members/:mid/discounts/:did', async req => ({ ok: true, ...(await sg.removeDiscount(req.params.id, req.params.mid, req.params.did, actorName(req))) })));
router.patch('/:id/members/:mid/contact', manage, clientVersionRequired,
    handle('PATCH /api/groups/:id/members/:mid/contact', async req => ({ ok: true, ...(await sg.setParentContact(req.params.id, req.params.mid, req.body || {}, actorName(req))) })));

const parentAdmin = allow(['admin', 'boshliq'], 'Ota-ona ulanishini faqat admin boshqaradi');
async function parentStudent(req) {
    await sg.groupAccessForUser(req.params.id, req.user);
    const { rows } = await pool.query('SELECT student_id FROM study_group_members WHERE id=$1 AND group_id=$2', [req.params.mid, req.params.id]);
    if (!rows[0]) throw Object.assign(new Error('A’zolik topilmadi'), { status: 404 });
    return rows[0].student_id;
}
router.get('/:id/members/:mid/parent-link', parentAdmin, handle('GET parent link', async req => {
    req.res.set('Cache-Control', 'private, no-store');
    return parents.status(await parentStudent(req), req.user);
}));
router.post('/:id/members/:mid/parent-invite', parentAdmin, clientVersionRequired, handle('POST parent invite', async req => {
    req.res.set('Cache-Control', 'private, no-store');
    const studentId = await parentStudent(req);
    if (!tg.isConfigured()) throw Object.assign(new Error('Telegram bot sozlanmagan'), { status: 409 });
    const bot = await tg.getMe();
    if (!/^[A-Za-z0-9_]{5,32}$/.test(bot?.username || '')) throw Object.assign(new Error('Bot username aniqlanmadi'), { status: 502 });
    const invite = await parents.issue(studentId, req.user, actorName(req));
    return { url: `https://t.me/${bot.username}?start=parent_${invite.token}`, expiresAt: invite.expiresAt };
}));
router.delete('/:id/members/:mid/parent-link', parentAdmin, clientVersionRequired, handle('DELETE parent link', async req => parents.revoke(await parentStudent(req), req.user, actorName(req))));
router.post('/:id/ledger/:eid/void', manage, clientVersionRequired,
    handle('POST /api/groups/:id/ledger/:eid/void', async req => ({ ok: true, ...(await sg.voidEntry(req.params.id, req.params.eid, req.body?.reason, actorName(req))) })));

const memberAction = {
    remove: (req) => sg.removeMember(req.params.id, req.params.mid, req.body || {}, actorName(req)),
    restore: (req) => sg.restoreMember(req.params.id, req.params.mid, actorName(req)),
    freeze: (req) => sg.freezeMember(req.params.id, req.params.mid, req.body || {}, actorName(req)),
    unfreeze: (req) => sg.unfreezeMember(req.params.id, req.params.mid, actorName(req), { force: Boolean(req.body?.force) }),
    trial: (req) => sg.trialMember(req.params.id, req.params.mid, { from: req.body?.from, on: true }, actorName(req)),
    'start-date': (req) => sg.setMemberStart(req.params.id, req.params.mid, { date: req.body?.date }, actorName(req)),
    'trial-end': (req) => sg.trialMember(req.params.id, req.params.mid, { on: false }, actorName(req)),
    transfer: (req) => sg.transferMember(req.params.id, req.params.mid, req.body || {}, actorName(req)),
};
// D-G2x: «Bot — har bir o'quvchiga» — guruhning faol o'quvchilariga @mavriy_bot orqali shaxsiy xabar.
// 2026-12-13: Ingliz tili va boshqa kurslarda faqat o'quvchining o'ziga; PMT (va Kids) da ota-onaga ham.
router.post('/:id/bot-message', manage, clientVersionRequired, handle('POST /api/groups/:id/bot-message', async req => {
    const text = String(req.body?.text || '').trim();
    if (!text || text.length > 3000) { const e = new Error('Xabar matnini kiriting'); e.status = 400; throw e; }
    const { pool } = require('../db');
    const tg = require('../services/telegramApi');
    const detail = await sg.getGroupDetail(req.params.id, req.user);
    const g = detail.group || {};
    const settings = await sg.getSettings();
    const lang = (settings.courses || []).find(c => c.id === g.courseId)?.lang || g.salesLang || '';
    const toParents = lang === 'pmt' || /kids/i.test(String((settings.courses || []).find(c => c.id === g.courseId)?.name || ''));
    const ids = [...new Set((detail.members || []).filter(m => m.status === 'active' || m.status === 'frozen').map(m => m.studentId))];
    const { rows: su } = ids.length ? await pool.query("SELECT student_id, chat_id FROM bot_users WHERE student_id = ANY($1) AND active AND NOT blocked", [ids]) : { rows: [] };
    const { rows: pl } = ids.length && toParents ? await pool.query('SELECT student_id, chat_id FROM study_parent_links WHERE student_id = ANY($1) AND active', [ids]).catch(() => ({ rows: [] })) : { rows: [] };
    const safe = tg.escapeHtml(text);
    let sent = 0, failed = 0;
    for (const r of [...su, ...pl]) { try { await tg.sendMessage(String(r.chat_id), safe); sent++; } catch { failed++; } }
    const noBot = ids.filter(id => !su.some(r => r.student_id === id)).length;
    return { ok: true, sent, failed, noBot, total: ids.length, parents: toParents };
}));

router.post('/:id/members/:mid/:action', manage, clientVersionRequired, handle('POST /api/groups/:id/members/:mid/:action', async req => {
    const fn = memberAction[req.params.action];
    if (!fn) {
        const err = new Error("Noma'lum amal");
        err.status = 404;
        throw err;
    }
    return { ok: true, ...(await fn(req)) };
}));

// 2-bosqich: davomat — ko'rish: guruhni ko'ra oladiganlar; belgilash: admin / ROP / boshliq va guruh ustozi
router.get('/:id/attendance', view, handle('GET /api/groups/:id/attendance', req => sg.getAttendance(req.params.id, String(req.query.month || ''), req.user)));
const mark = allow(sg.MARK_ROLES, "Davomatni faqat ustoz, admin yoki ROP belgilaydi");
// 2026-12-18 (Abdulloh): sotuv menejeri ham davomat qiladi — faqat o'zi olib kelgan o'quvchiga (tekshiruv markAttendance ichida)
const markOrSales = allow([...sg.MARK_ROLES, 'sales_manager', 'administrator'], "Davomatni faqat ustoz, admin, ROP yoki o'quvchining sotuv menejeri belgilaydi");
router.put('/:id/attendance', markOrSales, clientVersionRequired,
    handle('PUT /api/groups/:id/attendance', async req => {
        const out = { ok: true, ...(await sg.markAttendance(req.params.id, req.body || {}, req.user, actorName(req))) };
        if (req.user?.role === 'sales_manager') void notifySalesAttendance(req).catch(() => {});
        return out;
    }));
// 2026-12-20: sotuvchi davomat qilsa — admin/boshqaruvchi va ROPga @mavriy_bot xabari
async function notifySalesAttendance(req) {
    const { pool } = require('../db');
    const b = req.body || {}; const sid = String(b.studentId || '');
    const { rows: [r] } = await pool.query(`SELECT s.name, g.data->>'name' AS gname, k.manager_id, s.extra_data->'leadRef'->>'id' AS lead_id FROM students s
        JOIN study_groups g ON g.id = $2 LEFT JOIN user_sales_manager_links k ON k.user_id = $3 WHERE s.id = $1`, [sid, req.params.id, req.user.id]);
    if (!r) return;
    const ST = { present: '✅ Keldi', late: '🕑 Kechikdi', absent: '❌ Kelmadi', excused: '❌ Kelmadi', '': '↺ belgi olib tashlandi' };
    const MON = ['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const d = String(b.date || ''); const dd = /^\d{4}-\d{2}-\d{2}$/.test(d) ? `${Number(d.slice(8))}-${MON[Number(d.slice(5, 7))]}` : d;
    const e = x => String(x ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    require('../services/botLiveFeed').salesCard({ card: sid, managerId: r.manager_id || '', actorUserId: req.user.id, leadId: r.lead_id || '',
        title: `👤 ${e(r.name)} · 🏫 ${e(r.gname)}`, line: `📋 ${e(dd)} davomat: ${ST[b.status || ''] || e(b.status)}${['absent', 'excused'].includes(b.status) ? ` · Sabab: ${String(b.note || '').trim() ? `<b>${e(String(b.note).trim().slice(0, 300))}</b>` : 'yozilmagan'}` : ''}` });
}
router.post('/:id/attendance/all-present', mark, clientVersionRequired,
    handle('POST /api/groups/:id/attendance/all-present', async req => ({ ok: true, ...(await sg.markAllPresent(req.params.id, req.body || {}, req.user, actorName(req))) })));

// 4-bosqich: baholash, imtihonlar, materiallar — ko'rish: guruhni ko'ra oladiganlar; yozish: admin / ROP / boshliq va ustoz
router.get('/:id/grades', view, handle('GET /api/groups/:id/grades', req => sg.getGrades(req.params.id, String(req.query.month || ''), req.user)));
router.put('/:id/grades', mark, clientVersionRequired,
    handle('PUT /api/groups/:id/grades', async req => ({ ok: true, ...(await sg.setGrade(req.params.id, req.body || {}, req.user, actorName(req))) })));
router.get('/:id/exams', view, handle('GET /api/groups/:id/exams', req => sg.listExams(req.params.id, req.user)));
router.post('/:id/exams', mark, clientVersionRequired,
    handle('POST /api/groups/:id/exams', async req => ({ ok: true, ...(await sg.createExam(req.params.id, req.body || {}, req.user, actorName(req))) })));
router.put('/:id/exams/:eid/results', mark, clientVersionRequired,
    handle('PUT /api/groups/:id/exams/:eid/results', async req => ({ ok: true, ...(await sg.saveExamResults(req.params.id, req.params.eid, req.body || {}, req.user, actorName(req))) })));
router.delete('/:id/exams/:eid', manage, clientVersionRequired,
    handle('DELETE /api/groups/:id/exams/:eid', async req => ({ ok: true, ...(await sg.deleteExam(req.params.id, req.params.eid, actorName(req))) })));
router.get('/:id/materials', view, handle('GET /api/groups/:id/materials', req => sg.listMaterials(req.params.id, req.user)));
router.post('/:id/materials', mark, clientVersionRequired,
    handle('POST /api/groups/:id/materials', async req => ({ ok: true, ...(await sg.addMaterial(req.params.id, req.body || {}, req.user, actorName(req))) })));
router.delete('/:id/materials/:matId', mark, clientVersionRequired,
    handle('DELETE /api/groups/:id/materials/:matId', async req => ({ ok: true, ...(await sg.deleteMaterial(req.params.id, req.params.matId, req.user, actorName(req))) })));

router.post('/:id/notes', view, clientVersionRequired, handle('POST /api/groups/:id/notes', async req => {
    await sg.groupAccessForUser(req.params.id, req.user);
    return { ok: true, event: await sg.addNote(req.params.id, req.body || {}, actorName(req)) };
}));

router.patch('/:id/tasks/:eid', view, clientVersionRequired, handle('PATCH /api/groups/:id/tasks/:eid', async req => {
    await sg.groupAccessForUser(req.params.id, req.user);
    return { ok: true, event: await sg.setTaskDone(req.params.id, req.params.eid, req.body?.done, actorName(req)) };
}));

// 4-bosqich: kunlik ish — hisoblarni yetib olish va (yoqilgan bo'lsa) ota-onaga to'lov eslatmasi
sg.startStudyScheduler();

module.exports = router;
