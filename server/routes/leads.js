const express = require('express');
const {
    insertLead, getLeads, getLeadsDelta, getDeletedLeads, getLeadById, getSalesManagerIdForUser,
    upsertLead, softDeleteLead, restoreLead, LEAD_LANGUAGES
} = require('../db');
const { authRequired } = require('../middleware/auth');
const { webhookSecretRequired } = require('../middleware/webhook');
const { clientVersionRequired } = require('../services/clientVersion');
const { sendLeadToCapi } = require('../services/capiWebhook');
const { pool } = require('../db');
const leadBoard = require('../services/leadBoard');
const LEAD_STAGES_V2 = require('../../js/leadStagesV2');
const ROLE_MENU = require('../../js/roleMenu');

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

// V2 (D-Z3): Qabulxona (administrator) va Boshqaruvchi serverda 'admin' taxallusi bilan keladi —
// lidni o'zgartirish huquqi js/roleMenu.js matritsasidan (asl rol bo'yicha) olinadi.
function leadMutationRequired(req, res, next) {
    if (!['admin', 'rop', 'boshliq', 'sales_manager'].includes(req.user?.role)
        || !ROLE_MENU.can(ROLE_MENU.roleKeyOf(req.user), 'leads.stage')) {
        return res.status(403).json({ error: 'Lidlarni o\'zgartirish uchun ruxsat yo\'q' });
    }
    next();
}

// Lidni o'chirish — faqat admin (asl rol admin yoki boshliq)
function leadDeleteRequired(req, res, next) {
    if (!ROLE_MENU.can(ROLE_MENU.roleKeyOf(req.user), 'leads.delete')) {
        return res.status(403).json({ error: "Lidni o'chirish faqat admin uchun" });
    }
    next();
}

// ROP faqat o'z jamoasi lidlari bilan ishlaydi (ROPlar bir-birining jamoasini ko'rmaydi)
async function ropTeamCheck(req, res) {
    if (req.user?.role !== 'rop') return true;
    const scope = await leadBoard.scopeFor(pool, req.user);
    req.leadScope = scope;
    const existing = await getLeadById(req.params.id);
    if (existing && !leadBoard.leadInScope(scope, existing)) {
        res.status(403).json({ error: 'Bu lid boshqa jamoaga tegishli' });
        return false;
    }
    const nextManager = req.body?.lead && Object.prototype.hasOwnProperty.call(req.body.lead, 'managerId')
        ? String(req.body.lead.managerId || '') : null;
    if (nextManager !== null && !leadBoard.leadInScope(scope, { managerId: nextManager })) {
        res.status(403).json({ error: 'Lidni faqat o\'z jamoangiz menejeriga biriktira olasiz' });
        return false;
    }
    return true;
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
        if (req.user?.role === 'rop') return (await ropTeamCheck(req, res)) && next();
        if (['admin', 'boshliq'].includes(req.user?.role)) return next();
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
const LEAD_IMPORT_PMT_KEYS = ['region', 'school', 'institutionType', 'privateSchool', 'privateSchoolOther', 'shift', 'grade', 'className', 'classLang'];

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


// ── Lidlar V2 ───────────────────────────────────────────────────────────────
const v2Handle = (label, fn) => async (req, res) => {
    try { res.json(await fn(req)); }
    catch (err) {
        if (!err.status) console.error(label, err);
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Serverda xatolik', code: err.code });
    }
};
const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });

// Kanban doskasi: ustunlar soni + har ustundan sahifa (limit/offset), oxirgi izoh bilan
// 2026-12-07 (Abdulloh): sotuv menejeri biriktirilgan lidni 10 soat ichida «Yangi lidlar»dan boshqa ustunga
// o'tkazmasa — kabinet qulflanadi (faqat Lidlar sahifasi ochiq). Seshanba 2026-12-08 00:00 (Toshkent) dan.
// 2026-12-09: rahbar vaqtincha ochgan bo'lsa (services/lockUnlock.js) — active:false + unlockedUntil, tugagach qulf qaytadi.
router.get('/stale-mine', authRequired, async (req, res) => {
    try {
        res.json(await require('../services/lockUnlock').staleMine(pool, req.user));
    } catch (err) {
        console.error('GET /api/leads/stale-mine', err);
        res.status(500).json({ error: 'Tekshirib bo\'lmadi' });
    }
});

router.get('/board', authRequired, leadReadRequired, v2Handle('GET /api/leads/board', req => leadBoard.board(pool, req.user, req.query)));
// Statistika voronkasi: Yangi → Urinilmoqda → Tashrifga yozildi → O'quvchiga aylandi + Bekor sabablari
router.get('/funnel', authRequired, leadReadRequired, v2Handle('GET /api/leads/funnel', req => leadBoard.funnel(pool, req.user, req.query)));
// Statistika · Target: reklama lidlari — kurs/kampaniya/menejer/kun kesimida, sifat, tashrif, sotuv, sarf
router.get('/target-stats', authRequired, leadReadRequired, v2Handle('GET /api/leads/target-stats', req => leadBoard.targetStats(pool, req.user, req.query)));

router.get('/cancel-reasons', authRequired, v2Handle('GET /api/leads/cancel-reasons', async () => ({ reasons: await leadBoard.getCancelReasons(pool) })));
router.put('/cancel-reasons', authRequired, clientVersionRequired, leadDeleteRequired, v2Handle('PUT /api/leads/cancel-reasons', async req => ({ reasons: await leadBoard.setCancelReasons(pool, req.body?.reasons) })));

// Jamoalar: admin hammasini ko'radi va o'zgartiradi; ROP faqat o'z jamoasini ko'radi
router.get('/teams', authRequired, leadReadRequired, v2Handle('GET /api/leads/teams', async req => {
    const teams = await leadBoard.getTeams(pool);
    if (['admin', 'boshliq'].includes(req.user.realRole || req.user.role)) return { teams };
    if (req.user.role === 'rop') {
        const scope = await leadBoard.scopeFor(pool, req.user);
        return { teams: scope.ropId ? { [scope.ropId]: teams[scope.ropId] || [] } : {}, unconfigured: Boolean(scope.teamsUnconfigured) };
    }
    return { teams: {} };
}));
router.put('/teams', authRequired, clientVersionRequired, leadDeleteRequired, v2Handle('PUT /api/leads/teams', async req => ({ teams: await leadBoard.setTeams(pool, req.body?.teams) })));

// Bosqichni o'zgartirish: Bekor uchun sabab majburiy. O'quvchiga aylangan lid bosqichga qaytmaydi.
router.post('/:id/stage', authRequired, clientVersionRequired, leadMutationRequired, leadOwnershipRequired, v2Handle('POST /api/leads/:id/stage', async req => {
    const stage = String(req.body?.stage || '');
    if (!LEAD_STAGES_V2.STAGE_IDS.includes(stage)) throw httpError(400, "Bosqich noto'g'ri", 'BAD_STAGE');
    const existing = await getLeadById(req.params.id);
    if (!existing || existing.deletedAt) throw httpError(404, 'Lid topilmadi');
    if (LEAD_STAGES_V2.stageOf(existing) === 'aylandi') throw httpError(409, "Lid o'quvchiga aylantirilgan — bosqichi o'zgarmaydi", 'LEAD_CONVERTED');
    const patch = { updatedAt: req.body?.updatedAt || existing.updatedAt };
    if (stage === 'bekor') {
        const reason = String(req.body?.reason || '').trim();
        if (!reason) throw httpError(400, 'Bekor qilish sababi majburiy', 'REASON_REQUIRED');
        const allowed = await leadBoard.getCancelReasons(pool);
        if (!allowed.includes(reason)) throw httpError(400, "Sabab ro'yxatda yo'q", 'BAD_REASON');
        patch.cancelReason = reason;
        if (reason === LEAD_STAGES_V2.QUALITY_REASON) patch.sifatsizReason = reason; else patch.failedSaleReason = reason;
    } else if (existing.cancelReason) {
        patch.cancelReason = '';
    }
    patch.status = LEAD_STAGES_V2.statusForStage(stage, existing.language, patch.cancelReason);
    if (patch.status !== existing.status) {
        patch.statusChangedAt = new Date().toISOString();
        patch.slaStageEnteredAt = patch.statusChangedAt;
        patch.previousStatus = existing.status;
    }
    const comment = String(req.body?.comment || '').trim().slice(0, 1000);
    if (comment || stage === 'bekor') {
        patch.comments = [...(existing.comments || []), {
            id: 'c' + Date.now(), type: stage === 'bekor' ? (patch.status === 'sifatsiz-lidlar' ? 'sifatsiz-lid' : 'failed-sale') : 'manual',
            text: comment || `Bekor: ${patch.cancelReason}`, reason: patch.cancelReason || null,
            author: req.user?.name || req.user?.email || 'Admin', createdAt: new Date().toISOString(),
        }];
    }
    const saved = await upsertLead({ ...patch, id: req.params.id }, existing.language, req.user);
    sendLeadToCapi(saved);
    return { ok: true, lead: saved };
}));

// Eski CRM bosqichi (leads.status) bo'yicha ko'chirish — Kanban ustunlari va Jamoa App. Bosqich kursning
// voronkasida bo'lishi shart; Muvaffaqiyatsiz/Sifatsiz — sabab majburiy; to'lov bosqichlari faqat to'lov oynasi orqali.
router.post('/:id/status', authRequired, clientVersionRequired, leadMutationRequired, leadOwnershipRequired, v2Handle('POST /api/leads/:id/status', async req => {
    const status = String(req.body?.status || '');
    const existing = await getLeadById(req.params.id);
    if (!existing || existing.deletedAt) throw httpError(404, 'Lid topilmadi');
    if (!LEAD_STAGES_V2.statusFlow(existing.language).includes(status)) throw httpError(400, "Bosqich bu kurs voronkasida yo'q", 'BAD_STATUS');
    if (LEAD_STAGES_V2.PAYMENT_STATUSES.includes(status)) throw httpError(409, "To'lov bosqichi — CRM'dagi to'lov oynasi orqali", 'PAYMENT_FLOW');
    // 2026-12-21 (Abdulloh): sotuvchi adashsa bosqichni istalgan vaqt orqaga qaytara oladi — «Darsga yozildi» orqali
    // bog'langan o'quvchi bo'lsa: faol → vaqtinchalik, yangi bosqich «Darsga yozildi» emas → vaqtinchalik o'rni yopiladi (to'lovlar ledgerda qoladi)
    let versionAt = req.body?.updatedAt || existing.updatedAt;
    const viaEnroll = existing.enroll?.studentId && (!existing.activeStudentId || existing.activeStudentId === existing.enroll.studentId);
    if (viaEnroll && status !== existing.status) {
        const r = await require('../services/studentEnroll').syncEnrollOnStatus(pool, require('../db').upsertLeadWithClient, req.params.id, status, req.user);
        if (r.handled) { const fresh = await getLeadById(req.params.id); versionAt = fresh?.updatedAt || versionAt; }
    } else {
        if (typeof existing.activeStudentId === 'string' && existing.activeStudentId) throw httpError(409, "Lid o'quvchiga aylantirilgan — bosqichini admin o'zgartiradi", 'LEAD_CONVERTED');
        if (existing.status === 'tolov-yopildi' && status !== existing.status) throw httpError(409, "To'lov yopilgan — lid bosqichi bu yerdan o'zgarmaydi", 'PAYMENT_CLOSED');
    }
    const patch = { updatedAt: versionAt, status };
    if (status === LEAD_STAGES_V2.LATER_STATUS) {
        const d = String(req.body?.laterDate || '');
        const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());
        const minD = new Date(Date.parse(`${today}T00:00:00Z`) + LEAD_STAGES_V2.LATER_MIN_DAYS * 864e5).toISOString().slice(0, 10);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw httpError(400, 'Qachondan boshlamoqchi — sanani kiriting', 'LATER_DATE');
        if (d < minD) throw httpError(400, `Sana kamida ${LEAD_STAGES_V2.LATER_MIN_DAYS} kundan keyin bo'lishi kerak (${minD} dan) — yaqinroq bo'lsa «Qarorda»ga qo'ying`, 'LATER_DATE');
        const reason = String(req.body?.laterReason || '').trim().slice(0, 300);
        if (!reason) throw httpError(400, 'Sababni tanlang yoki yozing', 'LATER_REASON');
        patch.laterStart = d; patch.laterReason = reason;
        patch.comments = [...(existing.comments || []), { id: 'c' + Date.now(), type: 'later', text: `Keyin o'qimoqchi: ${d} dan boshlaydi. Sabab: ${reason}`, reason, laterStart: d,
            author: req.user?.name || '', createdAt: new Date().toISOString() }];
    }
    if (LEAD_STAGES_V2.CANCEL_STATUSES.includes(status)) {
        let reason = String(req.body?.reason || '').trim();
        if (!reason && status === 'sifatsiz-lidlar') reason = LEAD_STAGES_V2.QUALITY_REASON;
        if (!reason) throw httpError(400, 'Bekor qilish sababi majburiy', 'REASON_REQUIRED');
        const allowed = await leadBoard.getCancelReasons(pool);
        if (!allowed.includes(reason)) throw httpError(400, "Sabab ro'yxatda yo'q", 'BAD_REASON');
        patch.cancelReason = reason;
        if (status === 'sifatsiz-lidlar') patch.sifatsizReason = reason; else patch.failedSaleReason = reason;
        patch.comments = [...(existing.comments || []), {
            id: 'c' + Date.now(), type: status === 'sifatsiz-lidlar' ? 'sifatsiz-lid' : 'failed-sale',
            text: `${LEAD_STAGES_V2.STATUS_LABELS[status]}: ${reason}`, reason,
            author: req.user?.name || req.user?.email || 'Admin', createdAt: new Date().toISOString(),
        }];
    } else if (existing.cancelReason) patch.cancelReason = '';
    if (status !== existing.status) {
        patch.statusChangedAt = new Date().toISOString();
        patch.slaStageEnteredAt = patch.statusChangedAt;
        patch.previousStatus = existing.status;
    }
    const saved = await upsertLead({ ...patch, id: req.params.id }, existing.language, req.user);
    sendLeadToCapi(saved);
    return { ok: true, lead: saved };
}));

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
router.delete('/:id', authRequired, clientVersionRequired, leadDeleteRequired, async (req, res) => {
    try {
        const existing = await getLeadById(req.params.id);
        if (existing && LEAD_STAGES_V2.stageOf(existing) === 'aylandi') {
            return res.status(409).json({ error: "O'quvchiga aylantirilgan lidni o'chirib bo'lmaydi", code: 'LEAD_CONVERTED' });
        }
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

// GET /api/leads va inkremental sinxron uchun yagona ko'rish doirasi (avvalgi qoidalar bilan bir xil):
// sotuv menejeri — faqat o'z lidlari, ROP — o'z jamoasi (sozlangan bo'lsa), qolganlar — hammasi.
async function leadListScope(user) {
    if (user.role === 'sales_manager') {
        const managerId = await getSalesManagerIdForUser(user.id);
        return managerId ? { managerIds: [managerId] } : { none: true };
    }
    if (user.role === 'rop') return leadBoard.scopeFor(pool, user);
    return { all: true };
}

// Bitta lid (kartochka ochilganda / bitta lidni serverdan yangilash) — butun ro'yxatni yuklamasdan
router.get('/item/:id', authRequired, leadReadRequired, async (req, res) => {
    try {
        const scope = await leadListScope(req.user);
        const lead = await getLeadById(req.params.id);
        if (!lead || lead.deletedAt || scope.none || !leadBoard.leadInScope(scope, lead)) return res.status(404).json({ error: 'Lid topilmadi' });
        res.set('Cache-Control', 'no-store');
        res.json({ lead, language: lead.language });
    } catch (err) {
        console.error('GET /api/leads/item/:id', err);
        res.status(500).json({ error: 'Lidni yuklashda xatolik' });
    }
});

router.get('/', authRequired, leadReadRequired, async (req, res) => {
    try {
        // Inkremental sinxron: ?sync=1[&since=kursor][&limit=N]. since yo'q — boshlang'ich yuklash
        // sahifalab (har sahifa kichik — brauzer JSON'ni bo'laklab o'qiydi). O'zgarish yo'q — 204 (0 bayt).
        if (req.query.sync === '1') {
            res.set('Cache-Control', 'no-store');
            const scope = await leadListScope(req.user);
            const since = String(req.query.since || '');
            const full = !since || req.query.full === '1'; // boshlang'ich yuklashning keyingi sahifalari ham full=1
            if (scope.none) return !full ? res.status(204).end() : res.json({ leads: [], removed: [], cursor: '', more: false });
            const d = await getLeadsDelta({ since, limit: req.query.limit, full, scope });
            if (!full && !d.rows.length) return res.status(204).end();
            const leads = [], removed = [];
            for (const r of d.rows) {
                if (r.deleted || !leadBoard.leadInScope(scope, r.lead)) removed.push(r.lead.id);
                else leads.push(r.lead);
            }
            return res.json({ leads, removed: full ? [] : removed, cursor: d.cursor, more: d.more });
        }
        if (req.user.role === 'sales_manager') {
            const managerId = await getSalesManagerIdForUser(req.user.id);
            if (!managerId) return res.json(Object.fromEntries(LEAD_LANGUAGES.map(lang => [lang, []])));
            return res.json(await getLeads({ managerId }));
        }
        const all = await getLeads();
        if (req.user.role === 'rop') {
            const scope = await leadBoard.scopeFor(pool, req.user);
            if (!scope.all) for (const lang of Object.keys(all)) all[lang] = all[lang].filter(l => leadBoard.leadInScope(scope, l));
        }
        res.json(all);
    } catch (err) {
        console.error('GET /api/leads', err);
        res.status(500).json({ error: 'Lidlarni yuklashda xatolik' });
    }
});

module.exports = router;
