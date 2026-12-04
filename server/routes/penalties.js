// 2-vazifa, 4-bosqich: jarimalar API (services/penalties.js).
// Ruxsat HR bo'limi bilan bir xil: admin, boshliq, HR, ROP (Administrator — yo'q).
// Qo'lda jarima xabari bot navbatida bir marta yuboriladi. Bekor qilish
// xabari alohida ruxsat kaliti yoqilgandagina yuboriladi.
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const { pool } = require('../db');
const penalties = require('../services/penalties');
const botSettings = require('../services/botSettings');

const router = express.Router();
const PENALTY_ROLES = ['admin', 'boshliq', 'hr', 'hr-menejer', 'rop'];

function access(req, res, next) {
    if (req.user?.realRole === 'administrator') return res.status(403).json({ error: "Jarimalar bo'limiga ruxsat yo'q" });
    if (!PENALTY_ROLES.includes(req.user?.role || '')) return res.status(403).json({ error: "Jarimalar bo'limiga ruxsat yo'q" });
    return next();
}

async function withActor(req, res, next) {
    let name = '';
    try {
        const { rows } = await pool.query('SELECT name FROM users WHERE id = $1', [req.user?.id]);
        name = rows[0]?.name || '';
    } catch { /* ism topilmasa login yoziladi */ }
    req.actorName = String(name || req.user?.email || '').slice(0, 120);
    next();
}

function fail(res, err, where) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(where, err);
    res.status(500).json({ error: 'Jarimalarda xatolik' });
}

const handle = (where, fn) => async (req, res) => {
    try {
        res.json(await fn(req));
    } catch (err) {
        fail(res, err, where);
    }
};

// Xodimga xabar — javobni kutdirmaydi, xato bo'lsa jim o'tkaziladi
async function notifyEmployee(employeeId, text) {
    try {
        if (process.env.SALARY_MANUAL_PENALTY_NOTIFY !== 'on') return false;
        const settings = await botSettings.getBotSettings();
        if (!settings.enabled || !settings.notify.manualPenalty) return false;
        const tg = require('../services/telegramApi');
        if (!tg.isConfigured()) return false;
        const ident = require('../services/botIdentity');
        const user = await ident.recipientByEmployeeId(employeeId);
        if (!user?.chat_id) return false;
        await tg.sendMessage(user.chat_id, text);
        return true;
    } catch (err) {
        console.warn('[jarimalar] xabar yuborilmadi:', err.message);
        return false;
    }
}

const money = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so'm`;
const safe = value => require('../services/telegramApi').escapeHtml(String(value || ''));

// O'z-o'ziga xizmat (Jamoa App «Jarimalarim»): xodim faqat o'zining jarimalarini ko'radi
router.get('/me', authRequired, handle('GET /api/penalties/me', async req => {
    const emp = await require('../services/faceAttendance').employeeOf(require('../db').pool, req.user);
    // HR yozuviga (login) bog'lanmagan akkaunt (masalan yangi HR/targetolog): 403 o'rniga bo'sh ro'yxat —
    // o'z ma'lumotini o'qish, boshqalarnikini emas.
    if (!emp) {
        const month = String(req.query.month || '') || new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 7);
        return { month, penalties: [], unlinked: true, summary: { total: 0, count: 0, late: 0, manual: 0, cancelled: 0, byEmployee: [] } };
    }
    return penalties.listPenalties({ month: String(req.query.month || ''), employeeId: emp.id, kind: '', status: '' });
}));

router.use(authRequired, withActor, access);

router.get('/', handle('GET /api/penalties', req => penalties.listPenalties({
    month: String(req.query.month || ''), employeeId: String(req.query.employeeId || ''),
    kind: String(req.query.kind || ''), status: String(req.query.status || ''),
})));

router.post('/', clientVersionRequired, handle('POST /api/penalties', async req => {
    const penalty = await penalties.addManualPenalty(req.body || {}, req.actorName);
    return { ok: true, penalty };
}));

router.post('/:id/cancel', clientVersionRequired, handle('POST /api/penalties/:id/cancel', async req => {
    // 7-bosqich: avto (kechikish) jarimani faqat HR/admin bekor qiladi; sabab majburiy, tarixga yoziladi
    const hrV2 = require('../services/hrV2');
    await hrV2.guardCancel(pool, req.user, req.params.id);
    const penalty = await penalties.cancelPenalty(req.params.id, req.body?.reason, req.actorName);
    await hrV2.logEvent(pool, penalty.id, 'cancelled', req.actorName, penalty.cancelReason).catch(() => {});
    notifyEmployee(penalty.employeeId,
        `✅ <b>Jarima bekor qilindi</b>\n\nSana: <b>${penalty.date}</b>\nSumma: <b>${money(penalty.amount)}</b>`
        + `\nSabab: ${safe(penalty.cancelReason)}`
        + `${penalty.reversalDate ? `\nJarima qaytimi maoshga ${penalty.reversalDate} sanada yoziladi.` : ''}`);
    return { ok: true, penalty };
}));

// Davomat bo'yicha kechikish jarimalarini qayta hisoblash (bir kun uchun)
router.post('/recalc', clientVersionRequired,
    handle('POST /api/penalties/recalc', req => penalties.recalcLatePenalties(String(req.body?.date || '') || undefined)));

module.exports = router;
