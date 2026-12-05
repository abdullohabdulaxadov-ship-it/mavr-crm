const express = require('express');
const { getSmsHistory, addSmsHistoryEntries } = require('../db');
const { authRequired } = require('../middleware/auth');
const eskiz = require('../services/eskiz');
const { canSms } = require('../services/marketing');

const router = express.Router();

// Bir so'rovda yuborilishi mumkin bo'lgan maksimal qabul qiluvchilar soni —
// Eskiz'ga bir vaqtda haddan tashqari ko'p so'rov yubormaslik va CRM
// tomonida so'rov cho'zilib ketmasligi uchun.
const MAX_RECIPIENTS_PER_REQUEST = 500;

// Yakka / avtomatik / guruh SMS — 9e55262 dagi kabi har bir kirgan xodimga ochiq (lidga SMS, avto login SMS, level test
// eslatmasi, guruh SMS, sotuvning SMS bo'limi). Yangi cheklov FAQAT ommaviy rassilkaga (canSms: admin/boshqaruvchi/targetolog;
// ROP — rahbar hal qilguncha eski holatda, ya'ni ruxsat bor — marketing.js SMS_MASS).
// Ommaviylik SERVERDA aniqlanadi, klient yuborgan belgiga ishonilmaydi:
//  - noyob to'g'ri raqamlar soni MASS_THRESHOLD dan ko'p bo'lsa — ommaviy (audience qanday bo'lmasin);
//  - D-M2 auditoriyalari (Lidlar/O'quvchilar/Qarzdorlar/Ota-onalar) — raqam soni qanday bo'lmasin ommaviy;
//  - guruh SMS (audience guruh-*) — guruhni boshqara oladigan rollarga (admin/rop/boshliq) chegarasiz, boshqalarga — umumiy qoida;
//  - bo'laklab aylanib o'tmaslik uchun: ommaviy huquqi yo'q xodim bir soatda ROLLING_LIMIT tadan ko'p noyob raqamga yubora olmaydi.
const MASS_THRESHOLD = 20;
const ROLLING_LIMIT = 200; const ROLLING_MS = 36e5;
const MASS_AUDIENCES = new Set(['Lidlar', "O'quvchilar", 'Qarzdorlar', 'Ota-onalar']);
const GROUP_ROLES = new Set(['admin', 'rop', 'boshliq']); // server/routes/groups.js MANAGE_ROLES bilan bir xil
const isGroupSms = (req, aud) => /^guruh-(student|parent)$/.test(String(aud || '')) && GROUP_ROLES.has(req.user?.role);
function massOf(req, count, audience) {
    if (isGroupSms(req, audience)) return false;
    return count > MASS_THRESHOLD || MASS_AUDIENCES.has(String(audience || ''));
}
const recent = new Map(); // userKey → [{t, n}]
const userKey = req => String(req.user?.id || req.user?.email || '');
function usedLastHour(req) {
    const now = Date.now(); const arr = (recent.get(userKey(req)) || []).filter(x => now - x.t < ROLLING_MS);
    recent.set(userKey(req), arr); return arr.reduce((a, x) => a + x.n, 0);
}
const massForbidden = res => res.status(403).json({ error: "Ommaviy SMS rassilkaga ruxsat yo'q (faqat admin, boshqaruvchi yoki targetolog)", code: 'SMS_MASS_FORBIDDEN' });
// Ommaviy bo'lsa — ruxsat, aks holda soatlik limit; true qaytsa so'rov davom etadi
function guard(req, res, count, audience) {
    if (massOf(req, count, audience)) { if (!canSms(req.user)) { massForbidden(res); return false; } return true; }
    if (canSms(req.user) || isGroupSms(req, audience)) return true;
    if (usedLastHour(req) + count > ROLLING_LIMIT) { res.status(429).json({ error: `Bir soatda ${ROLLING_LIMIT} tadan ortiq raqamga SMS yuborib bo'lmaydi (ommaviy rassilka — targetolog yoki admin orqali)`, code: 'SMS_RATE_LIMIT' }); return false; }
    return true;
}
// Stend/test: SMS_DRY_RUN=1 bo'lsa Eskiz'ga umuman murojaat qilinmaydi (haqiqiy SMS ketmaydi)
const dryRun = () => /^(1|true|yes)$/i.test(String(process.env.SMS_DRY_RUN || ''));

// Kimga ketishini oldindan ko'rish va /send uchun YAGONA tozalash: telefon tekshiruvi, takrorlar (bitta raqamga bitta SMS)
function sanitize(recipients, text) {
    const seen = new Set(); const ok = []; const invalid = []; const dup = [];
    for (const r of recipients) {
        const raw = String(r?.phone || '').trim();
        const digits = eskiz.normalizePhone(raw);
        const base = { id: r?.id || null, type: r?.type || null, name: String(r?.name || '').trim().slice(0, 80), raw, digits, message: String(r?.message || '').trim() || text };
        if (!eskiz.isValidUzPhone(digits)) { invalid.push(base); continue; }
        if (seen.has(digits)) { dup.push(base); continue; }
        seen.add(digits); ok.push(base);
    }
    return { ok, invalid, dup };
}
const mask = d => d ? '+' + d.slice(0, 5) + '***' + d.slice(-2) : '';
const pub = r => ({ id: r.id, type: r.type, name: r.name, phone: mask(r.digits) });
function previewOf(recipients, text) {
    const { ok, invalid, dup } = sanitize(recipients, text);
    const seg = t => Math.max(1, Math.ceil(t.length / (/[^\x00-\x7F]/.test(t) ? 70 : 160)));
    return { total: recipients.length, valid: ok.length, invalid: invalid.map(pub), duplicates: dup.map(pub), segments: ok.reduce((a, r) => a + seg(r.message), 0), sample: ok.slice(0, 5).map(r => ({ ...pub(r), message: r.message })), dryRun: dryRun() };
}

router.get('/balance', authRequired, async (req, res) => {
    try {
        if (dryRun()) return res.json({ dryRun: true, balance: null });
        res.json(await eskiz.getBalance());
    } catch (err) {
        console.error('GET /api/sms/balance', err);
        res.status(500).json({ error: err.message || 'Balansni olishda xatolik' });
    }
});

router.get('/history', authRequired, async (req, res) => {
    try {
        const limit = req.query.limit ? Number(req.query.limit) : 200;
        res.json(await getSmsHistory(limit));
    } catch (err) {
        console.error('GET /api/sms/history', err);
        res.status(500).json({ error: 'Tarixni yuklashda xatolik' });
    }
});

router.post('/preview', authRequired, (req, res) => {
    const { recipients, message, audience } = req.body || {};
    const text = String(message || '').trim();
    if (!Array.isArray(recipients) || recipients.length === 0) return res.status(400).json({ error: 'Qabul qiluvchilar tanlanmagan' });
    if (recipients.length > MAX_RECIPIENTS_PER_REQUEST) return res.status(400).json({ error: `Bir martada eng ko'pi bilan ${MAX_RECIPIENTS_PER_REQUEST} ta qabul qiluvchi tanlanishi mumkin` });
    const pv = previewOf(recipients, text);
    const mass = massOf(req, pv.valid, audience);
    if (mass && !canSms(req.user)) return massForbidden(res);
    res.json({ ...pv, mass });
});

router.post('/send', authRequired, async (req, res) => {
    try {
        const { recipients, message, audience } = req.body || {};
        const text = String(message || '').trim();
        if (!text) return res.status(400).json({ error: 'Xabar matni bo\'sh' });
        if (!Array.isArray(recipients) || recipients.length === 0) {
            return res.status(400).json({ error: "Qabul qiluvchilar tanlanmagan" });
        }
        if (recipients.length > MAX_RECIPIENTS_PER_REQUEST) {
            return res.status(400).json({
                error: `Bir martada eng ko'pi bilan ${MAX_RECIPIENTS_PER_REQUEST} ta qabul qiluvchi tanlanishi mumkin`
            });
        }

        // Server tomonda tozalash: preview chiqarib tashlagan noto'g'ri va takror raqamlar bu yerda ham chiqariladi
        const { ok, invalid, dup } = sanitize(recipients, text);
        if (!guard(req, res, ok.length, audience)) return;
        const results = [];
        for (const r of invalid) results.push({ phone: r.raw, name: r.name, status: 'error', error: r.raw ? `Noto'g'ri telefon raqami: ${r.raw}` : 'Telefon raqami yo\'q', recipientId: r.id, recipientType: r.type, message: r.message });
        const skipped = dup.map(r => ({ phone: r.raw, name: r.name, status: 'skipped', error: 'Takror raqam — bitta SMS yuborildi', recipientId: r.id, recipientType: r.type }));
        if (!canSms(req.user) && !isGroupSms(req, audience)) { const k = userKey(req); recent.set(k, [...(recent.get(k) || []), { t: Date.now(), n: ok.length }]); }
        for (const r of ok) {
            // 24-vazifa: qabul qiluvchi o'z matnini olib kelishi mumkin ({sinov_guruh} kabi o'rin egallovchilar
            // CRM tomonida har kim uchun alohida almashtiriladi). Kelmasa — umumiy matn.
            const base = { phone: r.raw, name: r.name, recipientId: r.id, recipientType: r.type, message: r.message };
            try {
                const resp = dryRun() ? { id: null, dryRun: true } : await eskiz.sendSms(r.raw, r.message);
                results.push({ ...base, status: 'sent', eskizId: resp?.id || null });
            } catch (err) {
                results.push({ ...base, status: 'error', error: err.message || 'Nomalum xatolik' });
            }
        }
        const sentCount = results.filter(r => r.status === 'sent').length;
        const extra = { sent: sentCount, failed: results.length - sentCount, skipped: skipped.length, results: [...results, ...skipped] };

        // Sinov rejimi: tarixga yozilmaydi, hech kimga SMS ketmagan
        if (dryRun()) return res.json({ ok: true, dryRun: true, ...extra });
        // Tarixda har kimga aynan nima ketgani ko'rinishi kerak — umumiy
        // shablon emas, o'sha odamga yuborilgan matn.
        await addSmsHistoryEntries(results.map(r => ({
            ...r,
            message: r.message || text,
            audience: audience || null,
            sentBy: req.user?.email || req.user?.id || null,
        })));

        res.json({ ok: true, ...extra });
    } catch (err) {
        console.error('POST /api/sms/send', err);
        res.status(500).json({ error: err.message || 'SMS yuborishda xatolik' });
    }
});

module.exports = router;
