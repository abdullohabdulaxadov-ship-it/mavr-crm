const express = require('express');
const {
    insertLead, getLeads, getDeletedLeads, getLeadById, getSalesManagerIdForUser,
    upsertLead, softDeleteLead, restoreLead, LEAD_LANGUAGES
} = require('../db');
const { authRequired } = require('../middleware/auth');
const { webhookSecretRequired } = require('../middleware/webhook');
const { clientVersionRequired } = require('../services/clientVersion');
const { sendLeadToCapi } = require('../services/capiWebhook');

const router = express.Router();

const ALLOWED_SOURCES = new Set(['domwork', 'homework', 'organik']);

function resolveSource(body, req) {
    const fromBody = (body.source || '').toLowerCase().trim();
    const fromHeader = (req.headers['x-lead-source'] || '').toLowerCase().trim();

    // 2-ish: domain (Referer/Origin) dan avtomatik aniqlash
    const referer = (
        req.headers['referer'] || req.headers['referrer'] || req.headers['origin'] || ''
    ).toLowerCase();
    let fromReferer = '';
    if (referer.includes('domwork.uz')) fromReferer = 'domwork';
    else if (referer.includes('homeworkuz.uz') || referer.includes('homework.uz')) fromReferer = 'homework';

    const raw = fromBody || fromHeader || fromReferer || 'organik';
    if (!ALLOWED_SOURCES.has(raw)) return { error: 'Manba domwork, homework yoki organik bo\'lishi kerak' };
    if (raw === 'domwork') return { value: 'Domwork' };
    if (raw === 'homework') return { value: 'Homework' };
    return { value: 'Organik' };
}

router.post('/', webhookSecretRequired, async (req, res) => {
    try {
        const body = req.body || {};
        const name = body.name || body.fullName || body.ism;
        const phone = body.phone || body.tel || body.telefon || '';
        const externalId = body.externalId || body.external_id || body.id || null;
        // Kelgan so'rov nima bo'lganini ko'rish uchun — maydonlar mos kelmasa
        // lid jimgina yo'qolib ketmasin.
        console.log('[leads] KELDI  maydonlar=' + JSON.stringify(Object.keys(body)) +
            ` ism=${name ? 'bor' : 'YO\'Q'} tel=${phone ? 'bor' : 'YO\'Q'}`);
        if (!name?.trim()) {
            console.warn('[leads] RAD: ism yo\'q. Yuborilgan tana:', JSON.stringify(body).slice(0, 300));
            return res.status(400).json({ error: 'Ism kiritilishi shart' });
        }
        const sourceResult = resolveSource(body, req);
        if (sourceResult.error) {
            console.warn('[leads] RAD: manba noto\'g\'ri.', sourceResult.error,
                'body.source=' + (body.source || '-'), 'referer=' + (req.headers['referer'] || '-'));
            return res.status(400).json({ error: sourceResult.error });
        }

        // 2-ish: Domen orqali til aniqlash (source='Organik' bo'lsa ham ishlaydi)
        // Referer/Origin header source fieldidan USTUN turadi
        const referer = (
            req.headers['referer'] || req.headers['referrer'] || req.headers['origin'] || ''
        ).toLowerCase();
        let language = body.language || body.lang || body.til || body.subject || null;
        if (referer.includes('domwork.uz')) language = 'russian';
        else if (referer.includes('homeworkuz.uz') || referer.includes('homework.uz')) language = 'english';

        // 3-ish: Bog'lanish uchun qulay vaqt
        const contactTime = String(
            body.contactTime || body.contact_time || body.qulay_vaqt ||
            body.preferredTime || body.preferred_time || ''
        ).trim();

        // CAPI.uz (Meta Conversions API) integratsiyasi uchun — "target"
        // (reklama) tomonidan yuborilsa, shu maydonlar orqali lid qaysi
        // reklamadan kelganini keyinchalik Meta'ga to'g'ri bog'lab
        // beramiz. Kelmasa ham lid oddiy yaratilaveradi.
        const utmSource = body.utmSource || body.utm_source;
        const utmCampaign = body.utmCampaign || body.utm_campaign;
        const utmContent = body.utmContent || body.utm_content;
        const fbclid = body.fbclid;
        const fbLeadId = body.fbLeadId || body.fb_lead_id || body.leadId || body.lead_id;
        const ctwaClid = body.ctwaClid || body.ctwa_clid;
        const igUsername = body.igUsername || body.ig_username;

        const result = await insertLead({
            name: name.trim(), phone: String(phone).trim(),
            email: String(body.email || body.mail || '').trim(),
            language, source: sourceResult.value, externalId,
            date: body.date, status: body.status,
            leadType: body.leadType || body.lead_type || body.type,
            contactTime,
            // Landing sahifadan kelgan qo'shimcha ma'lumot (maqsad, daraja,
            // qulay vaqt) — menejer qo'ng'iroq qilishdan oldin ko'radi.
            phone2: String(body.phone2 || body.telegram || '').trim(),
            note: String(body.note || body.izoh || body.comment || '').trim(),
            utmSource, utmCampaign, utmContent, fbclid, fbLeadId, ctwaClid, igUsername,
        });
        if (result.duplicate) {
            console.log(`[leads] DUBLIKAT  id=${result.id} manba=${sourceResult.value}`);
            return res.status(200).json({ ok: true, id: result.id, duplicate: true });
        }
        console.log(`[leads] YARATILDI  id=${result.id} manba=${sourceResult.value} til=${language || '-'}`);
        res.status(201).json({ ok: true, id: result.id, lead: result.lead });
        // Javobdan keyin — CAPI.uz sekin ishlasa ham landing page/webhook
        // javobi kechikmaydi (CRM'ning asosiy oqimiga bog'liq emas).
        if (result.lead) sendLeadToCapi(result.lead);
    } catch (err) {
        console.error('POST /api/leads', err);
        res.status(500).json({ error: 'Lidni saqlashda xatolik' });
    }
});

function leadMutationRequired(req, res, next) {
    if (!['admin', 'rop', 'boshliq', 'sales_manager'].includes(req.user?.role)) {
        return res.status(403).json({ error: 'Lidlarni o\'zgartirish uchun ruxsat yo\'q' });
    }
    next();
}

function leadReadRequired(req, res, next) {
    // 8-vazifa: Targetolog faqat KO'RISH huquqiga ega - shu sabab shu yerga
    // (o'qish) qo'shildi, lekin leadMutationRequired/leadArchiveRequired'ga
    // qo'shilmadi, shuning uchun har qanday yozish/o'chirish/tiklash
    // so'rovi serverda ham 403 bilan rad etiladi.
    if (!['admin', 'rop', 'boshliq', 'sales_manager', 'targetolog'].includes(req.user?.role)) {
        return res.status(403).json({ error: 'Lidlarni ko\'rish uchun ruxsat yo\'q' });
    }
    next();
}

async function leadOwnershipRequired(req, res, next) {
    try {
        if (['admin', 'rop', 'boshliq'].includes(req.user?.role)) return next();
        const managerId = await getSalesManagerIdForUser(req.user?.id);
        if (!managerId) {
            return res.status(403).json({ error: 'Sotuv menejeri CRM profiliga bog\'lanmagan' });
        }
        const existing = await getLeadById(req.params.id);
        if (existing) {
            if (existing.deletedAt || existing.managerId !== managerId) {
                return res.status(403).json({ error: 'Bu lid boshqa menejerga tegishli' });
            }
            // 5-vazifa: sotuv menejeri o'z lidini boshqa bo'limga (Ingliz tili /
            // Rus tili / PMT) o'tkaza oladi. Menejerda o'sha yo'nalish bo'lmasa,
            // lidni o'zidan bo'shatadi (managerId = '') — yangi bo'lim menejerlari
            // biriktiradi. Bo'shatish FAQAT bo'lim haqiqatan o'zgarganda mumkin;
            // lidni boshqa menejerga to'g'ridan-to'g'ri berish hamon taqiqlangan.
            const languageChanged = req.method === 'PATCH'
                && Boolean(req.body?.language) && req.body.language !== existing.language;
            if (req.method === 'PATCH' && Object.prototype.hasOwnProperty.call(req.body?.lead || {}, 'managerId')) {
                const nextManagerId = String(req.body.lead.managerId || '');
                const releasingOnMove = languageChanged && nextManagerId === '';
                if (nextManagerId !== managerId && !releasingOnMove) {
                    return res.status(403).json({ error: 'Sotuv menejeri lid egasini o\'zgartira olmaydi' });
                }
            }
        } else if (req.method === 'PATCH') {
            if (String(req.body?.lead?.managerId || '') !== managerId) {
                return res.status(403).json({ error: 'Yangi lid faqat o\'zingizga biriktirilishi mumkin' });
            }
        } else {
            return res.status(404).json({ error: 'Lid topilmadi' });
        }
        req.salesManagerId = managerId;
        next();
    } catch (err) {
        console.error('Lid egasini tekshirishda xatolik', err);
        res.status(500).json({ error: 'Lid ruxsatini tekshirishda xatolik' });
    }
}

function leadArchiveRequired(req, res, next) {
    if (!['admin', 'rop', 'boshliq'].includes(req.user?.role)) {
        return res.status(403).json({ error: 'Lidlar arxiviga ruxsat yo\'q' });
    }
    next();
}

router.get('/deleted', authRequired, leadArchiveRequired, async (_req, res) => {
    try {
        res.json({ leads: await getDeletedLeads() });
    } catch (err) {
        console.error('GET /api/leads/deleted', err);
        res.status(500).json({ error: 'Lidlar arxivini olishda xatolik' });
    }
});

// CRM ichidagi barcha lid o'zgarishlari endi bitta qator bo'yicha yoziladi.
// Eski generic /api/state snapshot yo'li 200+ lidni yo'qotgan — bu endpoint
// boshqa lidlarning birortasiga tegmaydi.
// 17-vazifa: lidlarni fayldan ommaviy import qilish. CRM oynasi faylni o'qib tekshiradi va
// lidlarni bo'laklab yuboradi (bir so'rovda LEAD_IMPORT_CHUNK_MAX tagacha) — /api/leads
// daqiqasiga 60 so'rov chegarasiga tushmaslik va foizni haqiqiy ko'rsatish uchun.
// Har bir lid alohida saqlanadi (biri xato bo'lsa qolganlari o'tadi); mavjud ID li lid
// ustidan yozilmaydi; holat doim "yangi-lidlar"; sotuv menejeri faqat o'ziga biriktiradi.
const LEAD_IMPORT_CHUNK_MAX = 50;
const LEAD_IMPORT_ID_RE = /^l[A-Za-z0-9_-]{6,80}$/;
const LEAD_IMPORT_SOURCE_LABELS = { organic: 'Organik', target: 'Target (reklama)', promo: 'Promo' };
const LEAD_IMPORT_PMT_KEYS = ['region', 'school', 'privateSchool', 'privateSchoolOther', 'shift', 'grade', 'className', 'classLang'];

function importText(value, max) {
    return String(value === null || value === undefined ? '' : value).trim().slice(0, max);
}

// Mijozdan kelgan bitta lid → { id, lead } yoki { id, error }. Faqat ruxsat etilgan maydonlar olinadi.
function buildImportedLead(raw, language, actorName, now = new Date().toISOString()) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const id = importText(src.id, 100);
    if (!LEAD_IMPORT_ID_RE.test(id)) return { id, error: "Lid ID noto'g'ri" };
    const name = importText(src.name, 120);
    if (!name) return { id, error: 'Ism kiritilishi shart' };
    const phone = importText(src.phone, 40);
    if (phone.replace(/\D/g, '').length < 9) return { id, error: "Telefon raqami noto'g'ri" };
    const leadType = importText(src.leadType, 20);
    if (!Object.prototype.hasOwnProperty.call(LEAD_IMPORT_SOURCE_LABELS, leadType)) return { id, error: "Lid turi noto'g'ri" };
    const managerId = importText(src.managerId, 100);
    const lead = {
        id,
        name,
        phone,
        phone2: importText(src.phone2, 40),
        managerId,
        source: LEAD_IMPORT_SOURCE_LABELS[leadType],
        leadType,
        status: 'yangi-lidlar',
        comments: [],
        attachments: [],
        managerPhoto: null,
        createdAt: now,
        slaStageEnteredAt: now,
        managerAssignedAt: managerId ? now : null,
        date: importText(src.date, 20),
        importedAt: now,
    };
    // 18-vazifa: Ingliz tilida ham maktab ma'lumotlari (Hudud, Maktabi, ...)
    // 4-vazifa: maktab ma'lumoti barcha yo'nalishlarda (PMT va Ingliz tili oqimidagi hamma)
    if (LEAD_LANGUAGES.includes(language) && src.pmtInfo && typeof src.pmtInfo === 'object') {
        lead.pmtInfo = Object.fromEntries(LEAD_IMPORT_PMT_KEYS.map(key => [key, importText(src.pmtInfo[key], 120)]));
        lead.pmtInfo.updatedAt = now;
        lead.pmtInfo.updatedBy = actorName;
    }
    return { id, lead };
}

router.post('/import', authRequired, clientVersionRequired, leadMutationRequired, async (req, res) => {
    try {
        const language = req.body?.language;
        const items = req.body?.leads;
        if (!LEAD_LANGUAGES.includes(language)) {
            return res.status(400).json({ error: `Yo'nalish noto'g'ri: ${LEAD_LANGUAGES.join(', ')} dan biri bo'lishi kerak` });
        }
        if (!Array.isArray(items) || !items.length || items.length > LEAD_IMPORT_CHUNK_MAX) {
            return res.status(400).json({ error: `Bir so'rovda 1 dan ${LEAD_IMPORT_CHUNK_MAX} tagacha lid yuborilishi kerak` });
        }
        if (!['admin', 'rop', 'boshliq'].includes(req.user?.role)) {
            const ownManagerId = await getSalesManagerIdForUser(req.user?.id);
            if (!ownManagerId) {
                return res.status(403).json({ error: 'Sotuv menejeri CRM profiliga bog\'lanmagan' });
            }
            if (items.some(item => String(item?.managerId || '') !== ownManagerId)) {
                return res.status(403).json({ error: 'Yangi lid faqat o\'zingizga biriktirilishi mumkin' });
            }
        }
        const actorName = req.user?.name || req.user?.email || 'Admin';
        const results = [];
        const savedLeads = [];
        for (const item of items) {
            const built = buildImportedLead(item, language, actorName);
            if (built.error) {
                results.push({ id: built.id, ok: false, error: built.error });
                continue;
            }
            try {
                if (await getLeadById(built.lead.id)) {
                    results.push({ id: built.id, ok: false, error: 'Bu ID bilan lid allaqachon bor' });
                    continue;
                }
                const saved = await upsertLead(built.lead, language, req.user);
                results.push({ id: built.id, ok: true, lead: saved });
                savedLeads.push(saved);
            } catch (err) {
                results.push({ id: built.id, ok: false, error: err.message || 'Lidni saqlashda xatolik' });
            }
        }
        res.json({ ok: true, results });
        // Qo'lda qo'shilgan lid kabi — javobdan keyin (CAPI sekin bo'lsa ham import kechikmaydi)
        savedLeads.forEach(lead => sendLeadToCapi(lead));
    } catch (err) {
        console.error('POST /api/leads/import', err);
        res.status(500).json({ error: 'Lidlarni import qilishda xatolik' });
    }
});

router.patch('/:id', authRequired, clientVersionRequired, leadMutationRequired, leadOwnershipRequired, async (req, res) => {
    try {
        const lead = req.body?.lead;
        const language = req.body?.language;
        if (!lead || typeof lead !== 'object') {
            return res.status(400).json({ error: 'Lid ma\'lumoti yuborilishi shart' });
        }
        if (Object.prototype.hasOwnProperty.call(lead, 'comments') && !Array.isArray(lead.comments)) {
            return res.status(400).json({ error: 'Lid izohlari massiv bo\'lishi kerak' });
        }
        if (Object.prototype.hasOwnProperty.call(lead, 'attachments') && !Array.isArray(lead.attachments)) {
            return res.status(400).json({ error: 'Lid fayllari massiv bo\'lishi kerak' });
        }
        if (!LEAD_LANGUAGES.includes(language)) {
            return res.status(400).json({ error: `Yo'nalish noto'g'ri: ${LEAD_LANGUAGES.join(', ')} dan biri bo'lishi kerak` });
        }
        const saved = await upsertLead({ ...lead, id: req.params.id }, language, req.user);
        res.json({ ok: true, lead: saved });
        // Har bir saqlashda yuboriladi (faqat status o'zgarganda emas) —
        // CAPI.uz bir xil externalId+stage takrorlansa ham xato bermaydi
        // (hujjatga qarang), shuning uchun bu yerda soddalik uchun har
        // qanday o'zgarishda (status, telefon, summa va h.k.) yuboriladi.
        sendLeadToCapi(saved);
    } catch (err) {
        console.error('PATCH /api/leads/:id', err);
        res.status(err.status || 400).json({ error: err.message || 'Lidni saqlashda xatolik', code: err.code });
    }
});

// O'chirish hard-delete emas: row yashiriladi, snapshot auditda qoladi va
// arxivdan qayta tiklash PATCH orqali deleted_at ni tozalaydi.
router.delete('/:id', authRequired, clientVersionRequired, leadMutationRequired, leadOwnershipRequired, async (req, res) => {
    try {
        const deleted = await softDeleteLead(req.params.id, req.user);
        if (!deleted) return res.status(404).json({ error: 'Lid topilmadi' });
        res.json({ ok: true, lead: deleted });
    } catch (err) {
        console.error('DELETE /api/leads/:id', err);
        res.status(400).json({ error: err.message || 'Lidni o\'chirishda xatolik' });
    }
});

router.post('/:id/restore', authRequired, clientVersionRequired, leadArchiveRequired, async (req, res) => {
    try {
        const restored = await restoreLead(req.params.id, req.user);
        if (!restored) return res.status(404).json({ error: 'Lid topilmadi' });
        res.json({ ok: true, lead: restored });
    } catch (err) {
        console.error('POST /api/leads/:id/restore', err);
        res.status(400).json({ error: err.message || 'Lidni tiklashda xatolik' });
    }
});

router.get('/', authRequired, leadReadRequired, async (req, res) => {
    try {
        if (req.user.role === 'sales_manager') {
            const managerId = await getSalesManagerIdForUser(req.user.id);
            if (!managerId) return res.json(Object.fromEntries(LEAD_LANGUAGES.map(lang => [lang, []])));
            return res.json(await getLeads({ managerId }));
        }
        res.json(await getLeads());
    } catch (err) {
        console.error('GET /api/leads', err);
        res.status(500).json({ error: 'Lidlarni yuklashda xatolik' });
    }
});

module.exports = router;
