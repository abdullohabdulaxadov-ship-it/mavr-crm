// Telegram bot (@Mavroy_bot) — CRM ichidagi ko'p rolli bot.
//
//   POST /api/bot/webhook            — Telegram yangilanishlari (JWT'siz, secret_token bilan)
//   GET  /api/bot/status             — ulanish holati: token, webhook, bog'langanlar soni
//   POST /api/bot/webhook-setup      — webhook manzilini o'rnatish (admin bosadi)
//   POST /api/bot/webhook-remove     — webhook'ni o'chirish (bot xabar qabul qilmay qo'yadi)
//   GET  /api/bot/settings           — sozlamalar
//   PUT  /api/bot/settings           — sozlamalarni saqlash
//   GET  /api/bot/users              — botga bog'langan odamlar
//   DELETE /api/bot/users/:telegramId— bog'lanishni uzish
//   GET  /api/bot/groups             — bot qo'shilgan guruhlar
//
// Boshqaruv qismini faqat admin va boshliq ko'radi. Webhook'ning o'zi JWT talab qilmaydi —
// u Telegram'dan keladi va `X-Telegram-Bot-Api-Secret-Token` sarlavhasi bilan tekshiriladi.

const express = require('express');
const { pool } = require('../db');
const { authRequired } = require('../middleware/auth');
const tg = require('../services/telegramApi');
const ident = require('../services/botIdentity');
const { getBotSettings, saveBotSettings } = require('../services/botSettings');
const { localNow: davomatNow } = require('../services/davomat');
const { handleUpdate } = require('../services/botHandlers');
const scheduler = require('../services/botScheduler');

const router = express.Router();          // boshqaruv (JWT)
const webhookRouter = express.Router();   // Telegram (JWT'siz)

const ROLE_MENU = require('../../js/roleMenu');
const BOT_ADMIN_ROLES = new Set(['admin', 'boshliq']);
function botAdminAccess(req, res, next) {
    // 5-vazifa: bot sozlamalari xodimlar ro'yxati va intizom (jarima) qoidalarini o'z ichiga oladi — HR ishi
    // V2 (D-Z3): Sozlamalar faqat admin — Boshqaruvchi ham kirmaydi
    if (!ROLE_MENU.can(ROLE_MENU.roleKeyOf(req.user), 'settings')) return res.status(403).json({ error: "Bot sozlamalariga ruxsat yo'q" });
    if (BOT_ADMIN_ROLES.has(req.user?.role)) return next();
    return res.status(403).json({ error: "Bot sozlamalariga ruxsat yo'q" });
}

// ── Telegram webhook ────────────────────────────────────────────────────────
// Telegram javobni tez kutadi va kechiksa qayta yuboradi, shuning uchun darhol 200 qaytariladi,
// yangilanish esa fonda ishlanadi. Xatolar faqat logga tushadi (aks holda Telegram bir sutka
// davomida qayta-qayta yuboraveradi).
webhookRouter.post('/webhook', (req, res) => {
    if (!tg.isConfigured()) return res.sendStatus(503);
    if (!tg.verifyWebhookRequest(req.headers['x-telegram-bot-api-secret-token'])) {
        console.warn('[bot] RAD: webhook secret_token mos kelmadi');
        return res.sendStatus(401);
    }
    res.sendStatus(200);
    const update = req.body;
    setImmediate(() => { handleUpdate(update).catch(err => console.error('[bot] update xatosi:', err.message)); });
});

// ── Boshqaruv ───────────────────────────────────────────────────────────────
router.use(authRequired, botAdminAccess);

router.get('/status', async (req, res) => {
    try {
        const settings = await getBotSettings();
        const users = await ident.listBotUsers();
        const groups = await ident.listGroups();
        const byRole = {};
        for (const u of users) if (u.active) byRole[u.role] = (byRole[u.role] || 0) + 1;

        const out = {
            configured: tg.isConfigured(),
            webhookSecretSet: Boolean(tg.config().webhookSecret),
            settings,
            counts: { users: users.length, active: users.filter(u => u.active).length, byRole, groups: groups.filter(g => g.active).length },
            scheduler: scheduler.getSchedulerStatus(),
            bot: null,
            webhook: null,
            error: '',
        };
        if (out.configured) {
            try {
                out.bot = await tg.getMe();
                const info = await tg.getWebhookInfo();
                out.webhook = {
                    url: info.url || '', pending: info.pending_update_count || 0,
                    lastError: info.last_error_message || '', lastErrorAt: info.last_error_date || 0,
                    maxConnections: info.max_connections || 0,
                };
            } catch (err) {
                out.error = err.message;
            }
        }
        res.json(out);
    } catch (err) {
        console.error('GET /api/bot/status', err);
        res.status(500).json({ error: 'Bot holatini olishda xatolik' });
    }
});

router.post('/webhook-setup', async (req, res) => {
    try {
        if (!tg.isConfigured()) return res.status(409).json({ error: 'TELEGRAM_BOT_TOKEN sozlanmagan (.env)' });
        const secret = tg.config().webhookSecret;
        if (!secret) return res.status(409).json({ error: 'TELEGRAM_BOT_WEBHOOK_SECRET sozlanmagan (.env)' });
        const base = String(req.body?.baseUrl || '').trim().replace(/\/+$/, '');
        if (!/^https:\/\/[\w.-]+(:\d+)?$/.test(base)) return res.status(400).json({ error: "Manzil https:// bilan boshlanishi kerak" });
        const url = `${base}/api/bot/webhook`;
        await tg.setWebhook(url, secret);
        const info = await tg.getWebhookInfo();
        res.json({ ok: true, url, webhook: { url: info.url || '', pending: info.pending_update_count || 0 } });
    } catch (err) {
        res.status(502).json({ error: err.message });
    }
});

router.post('/webhook-remove', async (req, res) => {
    try {
        await tg.deleteWebhook();
        res.json({ ok: true });
    } catch (err) {
        res.status(502).json({ error: err.message });
    }
});

// Avtomatik xabarlarni hozir tekshirib ko'rish (sinov va qo'lda ishga tushirish uchun).
// `at` — «HH:MM» (o'sha vaqt kelgandek), `only` — bitta ish nomi, `force` — sozlamadagi
// «enabled» o'chiq bo'lsa ham ishlatish.
router.post('/run-jobs', async (req, res) => {
    try {
        const at = String(req.body?.at || '').trim();
        const m = /^(\d{1,2}):(\d{2})$/.exec(at);
        const now = m ? { date: String(req.body?.date || '') || davomatNow().date, minutes: Number(m[1]) * 60 + Number(m[2]) } : undefined;
        const result = await scheduler.runTick({ now, only: req.body?.only || '', force: Boolean(req.body?.force) });
        res.json(result);
    } catch (err) {
        console.error('POST /api/bot/run-jobs', err);
        res.status(500).json({ error: 'Ishlarni bajarishda xatolik' });
    }
});

router.get('/settings', async (req, res) => {
    try {
        res.json({ settings: await getBotSettings() });
    } catch (err) {
        console.error('GET /api/bot/settings', err);
        res.status(500).json({ error: 'Sozlamalarni olishda xatolik' });
    }
});

router.put('/settings', async (req, res) => {
    try {
        const settings = await saveBotSettings(req.body?.settings, req.user?.email || req.user?.id || '');
        res.json({ settings });
    } catch (err) {
        console.error('PUT /api/bot/settings', err);
        res.status(500).json({ error: 'Sozlamalarni saqlashda xatolik' });
    }
});

// O'quv guruhlariga e'lon (rahbariyat): { groupIds?: [] — bo'sh bo'lsa hamma bog'langan guruh, messages: [HTML matn, ...] }
// Xabarlar ketma-ket yuboriladi; Telegram HTML (b, i, a) qo'llanadi — matnni faqat rahbariyat kiritadi.
router.post('/group-announce', async (req, res) => {
    try {
        const messages = (Array.isArray(req.body?.messages) ? req.body.messages : []).map(m => String(m || '').trim()).filter(Boolean);
        if (!messages.length || messages.length > 5 || messages.some(m => m.length > 4000)) return res.status(400).json({ error: '1–5 ta xabar, har biri 4000 belgigacha' });
        const ids = Array.isArray(req.body?.groupIds) ? req.body.groupIds.map(String) : [];
        const result = await require('../services/botStudentMsgs').announce(messages, ids);
        res.json(result);
    } catch (err) {
        console.error('POST /api/bot/group-announce', err);
        res.status(500).json({ error: "E'lonni yuborishda xatolik" });
    }
});

// Qo'llanmani ommaviy yuborish: { staff: true, salesGroup: true, dryRun }
router.post('/guides/:id/send', async (req, res) => {
    try {
        const b = req.body || {};
        const chatIds = [];
        if (b.salesGroup) {
            const st = await require('../services/botSettings').getBotSettings();
            let id = st.salesGroupChatId;
            if (!id) { const chats = await require('../services/botRequiredChats').resolvedChats(false); id = (chats.find(c => c.key === 'sotuv') || {}).chatId || ''; }
            if (id) chatIds.push(id);
        }
        res.json(await require('../services/botGuides').broadcast(req.params.id, { staff: !!b.staff, chatIds, dryRun: !!b.dryRun }));
    } catch (err) {
        console.error('POST /api/bot/guides/send', err);
        res.status(err.status || 500).json({ error: err.message || 'Xatolik' });
    }
});

router.get('/users', async (req, res) => {
    try {
        const users = await ident.listBotUsers();
        res.json({
            users: users.map(u => ({
                telegramId: String(u.telegram_id), chatId: String(u.chat_id), phone: u.phone, role: u.role,
                roleLabel: ident.BOT_ROLE_LABELS[u.role] || u.role, kind: u.kind, name: u.name,
                username: u.username, employeeId: u.employee_id, studentId: u.student_id,
                active: u.active, blocked: u.blocked, linkedAt: u.linked_at, lastSeenAt: u.last_seen_at,
            })),
        });
    } catch (err) {
        console.error('GET /api/bot/users', err);
        res.status(500).json({ error: "Ro'yxatni olishda xatolik" });
    }
});

// Bot majburiyati: CRM'dagi har bir xodim hisobi botga ulanganmi (rahbariyat ko'radi)
router.get('/connection-report', async (req, res) => {
    try {
        const { rows } = await pool.query(`
            SELECT u.id, u.name, u.role, u.email, u.phone,
                   b.telegram_id, b.username, b.active AS bot_active, b.blocked, b.linked_at, b.last_seen_at, b.link_method
            FROM users u
            LEFT JOIN LATERAL (
                SELECT * FROM bot_users bu WHERE bu.kind <> 'student' AND bu.user_id = u.id
                ORDER BY (bu.active AND NOT bu.blocked) DESC, bu.last_seen_at DESC LIMIT 1
            ) b ON TRUE
            WHERE COALESCE(u.role, '') NOT IN ('student', 'parent')
            ORDER BY u.name
        `);
        const reqChats = require('../services/botRequiredChats');
        const ident2 = require('../services/botIdentity');
        const people = [];
        for (const r of rows) {
            let status = !r.telegram_id ? 'none' : r.blocked ? 'blocked' : !r.bot_active ? 'inactive' : 'linked';
            let missing = [];
            if (status === 'linked') {
                const person = await ident2.findPersonByUserId(r.id).catch(() => null);
                if (person) missing = (await reqChats.check(person, r.telegram_id, { all: true }).catch(() => ({ missing: [] }))).missing;
                if (missing.length) status = 'chats';
            }
            people.push(mapPerson(r, status, missing));
        }
        function mapPerson(r, status, missing) {
            return {
                userId: r.id, name: r.name || r.email || r.id, role: r.role, login: r.email || '', phone: r.phone || '',
                status, telegramId: r.telegram_id ? String(r.telegram_id) : '', username: r.username || '',
                linkedAt: r.linked_at, lastSeenAt: r.last_seen_at, missing: missing.map(c => c.title),
            };
        }
        res.json({
            enabled: require('../services/botGate').isEnabled(),
            total: people.length,
            linked: people.filter(p => p.status === 'linked').length,
            people,
        });
    } catch (err) {
        console.error('GET /api/bot/connection-report', err);
        res.status(500).json({ error: "Hisobotni olishda xatolik" });
    }
});

// Majburiy kanal/guruhlar: qaysi Telegram chatga bog'langani (bot admin bo'lgach nomidan topiladi)
router.get('/required-chats', async (req, res) => {
    try {
        const reqChats = require('../services/botRequiredChats');
        const chats = await reqChats.resolvedChats(true);
        const groups = await ident.listGroups();
        res.json({
            chats: chats.map(c => ({ key: c.key, title: c.title, invite: c.invite, audience: c.audience, chatId: c.chatId, chatTitle: c.chatTitle })),
            groups: groups.filter(g => g.active).map(g => ({ chatId: String(g.chat_id), title: g.title })),
        });
    } catch (err) {
        console.error('GET /api/bot/required-chats', err);
        res.status(500).json({ error: "Ro'yxatni olishda xatolik" });
    }
});
router.put('/required-chats', async (req, res) => {
    try {
        await require('../services/botRequiredChats').saveMapping(req.body?.map || {});
        require('../services/botGate').invalidate();
        res.json({ ok: true });
    } catch (err) {
        console.error('PUT /api/bot/required-chats', err);
        res.status(500).json({ error: 'Saqlashda xatolik' });
    }
});

router.delete('/users/:telegramId', async (req, res) => {
    try {
        await ident.unlinkBotUser(req.params.telegramId);
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/bot/users', err);
        res.status(500).json({ error: "Bog'lanishni uzishda xatolik" });
    }
});

router.get('/groups', async (req, res) => {
    try {
        const groups = await ident.listGroups();
        res.json({ groups: groups.map(g => ({ chatId: String(g.chat_id), title: g.title, active: g.active, addedAt: g.added_at })) });
    } catch (err) {
        console.error('GET /api/bot/groups', err);
        res.status(500).json({ error: "Guruhlarni olishda xatolik" });
    }
});

// Boshqaruv guruhidagi savol-javob (botQuestions.js)
const questions = require('../services/botQuestions');
const q = fn => async (req, res) => {
    try { res.json(await fn(req)); } catch (err) {
        if (!err.status) console.error('/api/bot/questions', err);
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Xatolik' });
    }
};
router.get('/questions', q(async req => ({ fireReady: questions.fireReady(), items: await questions.list(req.query.status) })));
router.post('/questions', q(req => questions.ask(req.body || {})));
router.post('/questions/:id/refresh', q(req => questions.refresh(req.params.id)));
router.post('/questions/:id/claim', q(req => questions.claim(req.params.id)));
router.post('/questions/:id/reply', q(req => questions.reply(req.params.id, req.body || {})));

// Ertalabki qo'ng'iroq ro'yxati — yubormasdan ko'rish (botMorningCalls.js)
router.get('/morning-calls', q(async req => {
    const sg = require('../services/studyGroups');
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : sg.todayTashkent();
    const items = await require('../services/botMorningCalls').build(date, await getBotSettings());
    return { date, items: items.map(({ user, chatId, ...m }) => ({ ...m, connected: Boolean(chatId) })) };
}));

// Dars yakuni ro'yxati — yubormasdan ko'rish (botAttReport.js)
router.get('/att-report', q(async req => {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || '')) ? String(req.query.date) : require('../services/studyGroups').todayTashkent();
    return { date, items: await require('../services/botAttReport').build(date) };
}));

// Xodimlar guruhiga bitta xabar (rahbariyat): { chat: 'sotuv' | 'boshqaruv', text (Telegram HTML), key } — bir key bir marta yuboriladi
router.post('/staff-message', q(async req => {
    const bad = m => Object.assign(new Error(m), { status: 400 });
    const { chat } = req.body || {}; const text = String(req.body?.text || '').trim(); const key = String(req.body?.key || '').slice(0, 80);
    if (!['sotuv', 'boshqaruv'].includes(chat)) throw bad('Guruh tanlanmagan');
    const del = Number(req.body?.deleteMessageId) || 0; // bot o'zi yozgan xabarni o'chirish
    if (!del) if (!text || text.length > 4000 || !key) throw bad('Matn (4000 belgigacha) va key kerak');
    let id = chat === 'sotuv' ? String((await getBotSettings()).salesGroupChatId || '') : '';
    const c = (await require('../services/botRequiredChats').resolvedChats()).find(x => x.key === chat);
    id = id || String(c?.chatId || '');
    if (!id) throw bad('Guruh botga bog\'lanmagan');
    if (del) return { ok: Boolean(await require('../services/telegramApi').deleteMessage(id, del)) };
    if (req.body.dryRun) return { ok: true, dryRun: true, chatId: id, title: c?.chatTitle || c?.title || '' };
    if (!await ident.rememberSent('staff-message', `${chat}:${key}`, id)) return { ok: false, already: true };
    try { const m = await require('../services/telegramApi').sendMessage(id, text); return { ok: true, messageId: m?.message_id || null }; } catch (e) { await ident.forgetSent('staff-message', `${chat}:${key}`); throw e; }
}));

// Xodimlar o'quv guruhlari chatida (staffGroups.js): holat va hozirgi a'zolarni anonim qilish (fonda)
router.get('/staff-groups', q(async req => {
    const s = require('../services/staffGroups');
    if (req.query.fresh === '1') s.reset();
    return { enabled: (await getBotSettings()).notify.staffGroups === true, lastSweep: s.sweep.last || null, ...(await s.report()) };
}));
router.post('/staff-groups/sweep', q(async () => { const s = require('../services/staffGroups'); s.sweep().catch(e => console.error('[staff-groups] sweep', e.message)); return { ok: true, started: true }; }));

module.exports = { router, webhookRouter };
