const crypto = require('crypto');
const express = require('express');
const { insertLead, getLeads } = require('../db');
const { authRequired } = require('../middleware/auth');
const { sendLeadToCapi } = require('../services/capiWebhook');

const router = express.Router();
const GRAPH_API_VERSION = process.env.META_GRAPH_API_VERSION || 'v23.0';

function getCsv(value) {
    return new Set(String(value || '').split(',').map(item => item.trim()).filter(Boolean));
}

function requireConfig(config) {
    const missing = Object.entries(config).filter(([, value]) => !value).map(([key]) => key);
    if (missing.length) throw new Error(`Meta integratsiyasi sozlanmagan: ${missing.join(', ')}`);
    return config;
}

function getWebhookConfig() {
    return requireConfig({
        appSecret: process.env.META_APP_SECRET,
        verifyToken: process.env.META_WEBHOOK_VERIFY_TOKEN,
    });
}

// Meta Instant Forms tarixini o'qish uchun webhook maxfiy kalitlari kerak
// emas. Tiklash oqimini webhook konfiguratsiyasidan ajratib saqlaymiz:
// Page ID va Page Access Token tarixiy formalar/lidlarni o'qish uchun yetarli.
function getPageConfig() {
    return requireConfig({
        pageToken: process.env.META_PAGE_ACCESS_TOKEN,
        pageId: process.env.META_PAGE_ID,
    });
}

function getLeadConfig() {
    return {
        ...getWebhookConfig(),
        ...getPageConfig(),
    };
}

function verifyMetaSignature(req, appSecret) {
    const signature = String(req.headers['x-hub-signature-256'] || '');
    if (!signature.startsWith('sha256=') || !req.rawBody) return false;
    const expected = `sha256=${crypto.createHmac('sha256', appSecret).update(req.rawBody).digest('hex')}`;
    const actual = Buffer.from(signature);
    const target = Buffer.from(expected);
    return actual.length === target.length && crypto.timingSafeEqual(actual, target);
}

function mapFieldData(fieldData = []) {
    const fields = new Map();
    for (const item of fieldData) {
        const name = String(item?.name || '').toLowerCase();
        const value = Array.isArray(item?.values) ? item.values[0] : '';
        if (name && value != null) fields.set(name, String(value).trim());
    }
    const firstName = fields.get('first_name') || '';
    const lastName = fields.get('last_name') || '';
    const name = fields.get('full_name') || fields.get('name') || `${firstName} ${lastName}`.trim();
    return {
        name: name || 'Meta lid',
        phone: fields.get('phone_number') || fields.get('phone') || fields.get('telefon') || '',
        email: fields.get('email') || '',
    };
}

// Sotuv yo'nalishlari — server/db.js → LEAD_LANGUAGES bilan bir xil
const META_LEAD_LANGUAGES = ['english', 'russian', 'pmt', 'german', 'korean', 'math', 'native', 'homework', 'programming'];

function languageForForm(formId) {
    if (getCsv(process.env.META_PMT_FORM_IDS).has(String(formId))) return 'pmt';
    if (getCsv(process.env.META_RUSSIAN_FORM_IDS).has(String(formId))) return 'russian';
    if (getCsv(process.env.META_ENGLISH_FORM_IDS).has(String(formId))) return 'english';
    return META_LEAD_LANGUAGES.includes(process.env.META_DEFAULT_LANGUAGE) ? process.env.META_DEFAULT_LANGUAGE : 'english';
}

function recoveryLanguageForForm(form) {
    const id = String(form?.id || '');
    const russianIds = getCsv(process.env.META_RUSSIAN_FORM_IDS);
    const englishIds = getCsv(process.env.META_ENGLISH_FORM_IDS);
    const pmtIds = getCsv(process.env.META_PMT_FORM_IDS);
    if ([russianIds, englishIds, pmtIds].filter(ids => ids.has(id)).length > 1) {
        throw new Error(`Meta forma ${id} bir paytda bir nechta yo'nalish ro'yxatiga kiritilgan`);
    }
    if (pmtIds.has(id)) return { language: 'pmt', mappingSource: 'environment' };
    if (russianIds.has(id)) return { language: 'russian', mappingSource: 'environment' };
    if (englishIds.has(id)) return { language: 'english', mappingSource: 'environment' };

    // Faqat admin preview oynasida qulay tavsiya. Apply paytida admin har
    // bir formani aniq tasdiqlaydi; bu taxmin o'z-o'zidan import qilmaydi.
    const name = String(form?.name || '').toLowerCase();
    if (/\bpmt\b|prezident|президент/.test(name)) return { language: 'pmt', mappingSource: 'name-inference' };
    if (/\b(rus|ru)\b|рус|domwork/.test(name)) return { language: 'russian', mappingSource: 'name-inference' };
    if (/\b(eng|en)\b|english|ingliz|homework/.test(name)) return { language: 'english', mappingSource: 'name-inference' };
    return { language: '', mappingSource: 'unmapped' };
}

async function fetchMetaLead(leadgenId, config) {
    const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(leadgenId)}`);
    url.searchParams.set('fields', 'id,created_time,ad_id,form_id,field_data');
    url.searchParams.set('access_token', config.pageToken);
    const response = await fetch(url);
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data?.error?.message || `Meta Lead API xatosi (HTTP ${response.status})`);
    return data;
}

async function importLead(leadgenId, expectedPageId, config) {
    const metaLead = await fetchMetaLead(leadgenId, config);
    if (config.pageId && String(expectedPageId || metaLead.page_id || '') !== String(config.pageId)) {
        throw new Error('Webhook boshqa Facebook Page uchun keldi');
    }
    const contact = mapFieldData(metaLead.field_data);
    // fbLeadId — CAPI.uz'ning "Facebook Lead Ads (instant forma)" uchun
    // maxsus atributsiya maydoni (server/services/capiWebhook.js orqali
    // Meta Conversions API'ga yuboriladi).
    const result = await insertLead({
        ...contact,
        language: languageForForm(metaLead.form_id),
        source: 'Target',
        externalId: metaLead.id || leadgenId,
        status: 'yangi-lidlar',
        leadType: 'target',
        createdAt: metaLead.created_time,
        date: formatMetaDate(metaLead.created_time),
        fbLeadId: metaLead.id || leadgenId,
    });
    return result;
}

function formatMetaDate(value) {
    const date = value ? new Date(value) : new Date();
    if (Number.isNaN(date.getTime())) return new Date().toLocaleDateString('uz-UZ');
    return new Intl.DateTimeFormat('uz-UZ', {
        timeZone: 'Asia/Tashkent', day: '2-digit', month: '2-digit', year: 'numeric'
    }).format(date);
}

function normalizePhone(value) {
    const digits = String(value || '').replace(/\D/g, '');
    return digits.length >= 9 ? digits.slice(-9) : digits;
}

async function fetchGraphCollection(pathname, fields, token) {
    const first = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${pathname}`);
    first.searchParams.set('fields', fields);
    first.searchParams.set('limit', '100');
    first.searchParams.set('access_token', token);
    const rows = [];
    const seenPages = new Set();
    let next = first.toString();
    let pageCount = 0;
    while (next) {
        if (++pageCount > 1000) throw new Error('Meta pagination xavfsizlik chegarasidan oshdi');
        if (seenPages.has(next)) throw new Error('Meta pagination takroriy manzil qaytardi');
        seenPages.add(next);
        const pageUrl = new URL(next);
        if (pageUrl.protocol !== 'https:' || pageUrl.hostname !== 'graph.facebook.com') {
            throw new Error('Meta pagination manzili xavfsiz emas');
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 30000);
        let response;
        try {
            response = await fetch(pageUrl, { signal: controller.signal });
        } catch (err) {
            if (err.name === 'AbortError') throw new Error('Meta Graph API javob vaqti tugadi');
            throw err;
        } finally {
            clearTimeout(timer);
        }
        const data = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(data?.error?.message || `Meta Graph API xatosi (HTTP ${response.status})`);
        if (Array.isArray(data.data)) rows.push(...data.data);
        if (rows.length > 100000) throw new Error('Meta lidlar soni xavfsizlik chegarasidan oshdi');
        next = data?.paging?.next || '';
    }
    return rows;
}

async function getRecoveryForms(config) {
    const configuredIds = new Set([
        ...getCsv(process.env.META_RUSSIAN_FORM_IDS),
        ...getCsv(process.env.META_ENGLISH_FORM_IDS),
    ]);
    let discovered = [];
    try {
        discovered = await fetchGraphCollection(
            `${encodeURIComponent(config.pageId)}/leadgen_forms`,
            'id,name,status',
            config.pageToken
        );
    } catch (err) {
        // Form IDlar Railway'da aniq berilgan bo'lsa discovery xatosi tiklashni
        // to'xtatmasin; aks holda xatoni yuqoriga chiqaramiz.
        if (!configuredIds.size) throw err;
        console.warn('[Meta recovery] Page formalari ro\'yxati olinmadi:', err.message);
    }
    const byId = new Map(discovered.map(form => [String(form.id), form]));
    configuredIds.forEach(id => {
        if (!byId.has(String(id))) byId.set(String(id), { id: String(id), name: `Form ${id}`, status: 'configured' });
    });
    if (!byId.size) throw new Error('Meta Lead Form topilmadi');
    return [...byId.values()];
}

async function fetchHistoricalMetaLeads(config, selectedFormIds = null) {
    const allForms = await getRecoveryForms(config);
    const selected = selectedFormIds ? new Set([...selectedFormIds].map(String)) : null;
    const forms = selected ? allForms.filter(form => selected.has(String(form.id))) : allForms;
    if (!forms.length) throw new Error('Tiklash uchun Meta forma tanlanmadi');
    const leads = [];
    const errors = [];
    // Meta limitlariga bosim bermaslik uchun bir vaqtda ko'pi bilan 4 forma.
    for (let i = 0; i < forms.length; i += 4) {
        const chunk = forms.slice(i, i + 4);
        const results = await Promise.all(chunk.map(async form => {
            try {
                const items = await fetchGraphCollection(
                    `${encodeURIComponent(form.id)}/leads`,
                    'id,created_time,ad_id,form_id,field_data',
                    config.pageToken
                );
                return { form, items };
            } catch (error) {
                return { form, error };
            }
        }));
        for (const result of results) {
            if (result.error) {
                errors.push({ formId: String(result.form.id), formName: result.form.name || '', error: result.error.message });
            } else {
                result.items.forEach(item => leads.push({ ...item, form_id: item.form_id || result.form.id }));
            }
        }
    }
    if (errors.length && selectedFormIds) {
        throw new Error(`Meta formalarning ayrimlari o'qilmadi: ${errors.map(item => `${item.formName || item.formId}: ${item.error}`).join('; ')}`);
    }
    return { forms, leads, errors };
}

async function buildRecoveryPreview(selectedFormIds = null) {
    const config = getPageConfig();
    const historical = await fetchHistoricalMetaLeads(config, selectedFormIds);
    const current = await getLeads();
    const allCurrent = Object.values(current || {}).flat();
    const externalIds = new Set(allCurrent.map(lead => String(lead.externalId || '')).filter(Boolean));
    const phones = new Set(allCurrent.map(lead => normalizePhone(lead.phone)).filter(Boolean));
    const missing = [];
    const seenMetaIds = new Set();
    let matchedByExternalId = 0;
    let matchedByPhone = 0;
    for (const metaLead of historical.leads) {
        const externalId = String(metaLead.id || '');
        const contact = mapFieldData(metaLead.field_data);
        const phone = normalizePhone(contact.phone);
        if (externalId && (externalIds.has(externalId) || seenMetaIds.has(externalId))) {
            matchedByExternalId++;
            continue;
        }
        if (externalId) seenMetaIds.add(externalId);
        const phoneAlreadyExists = Boolean(phone && phones.has(phone));
        if (phoneAlreadyExists) matchedByPhone++;
        // Meta submission ID authoritative. Bir oilaning umumiy telefoni yoki
        // qayta arizasi haqiqiy lid bo'lishi mumkin, shu sabab telefon match
        // warning bo'ladi, avtomatik skip emas.
        missing.push({ metaLead, contact, phoneAlreadyExists });
    }
    return {
        config,
        ...historical,
        currentCount: allCurrent.length,
        matchedByExternalId,
        matchedByPhone,
        missing
    };
}

function recoveryAdminRequired(req, res, next) {
    if (!['admin', 'rop', 'boshliq'].includes(req.user?.role)) {
        return res.status(403).json({ error: 'Meta tiklash faqat admin yoki ROP uchun' });
    }
    next();
}

// Meta integratsiyasi holati — nima sozlangan, nima yetishmayotganini
// ko'rsatadi. Maxfiy qiymatlar HECH QACHON qaytarilmaydi, faqat bor/yo'q
// va uzunlik. Page token haqiqatan ishlayotgani Graph API orqali sinaladi.
router.get('/status', authRequired, recoveryAdminRequired, async (_req, res) => {
    const bor = v => ({ sozlangan: Boolean(v), uzunlik: v ? String(v).length : 0 });
    const env = {
        META_APP_SECRET: bor(process.env.META_APP_SECRET),
        META_WEBHOOK_VERIFY_TOKEN: bor(process.env.META_WEBHOOK_VERIFY_TOKEN),
        META_PAGE_ACCESS_TOKEN: bor(process.env.META_PAGE_ACCESS_TOKEN),
        META_PAGE_ID: bor(process.env.META_PAGE_ID),
    };
    const yetishmayapti = Object.entries(env).filter(([, v]) => !v.sozlangan).map(([k]) => k);

    const natija = {
        webhookUrl: 'https://mavriyat.uz/api/meta/webhook',
        graphVersion: GRAPH_API_VERSION,
        env,
        yetishmayapti,
        tayyor: yetishmayapti.length === 0,
        formaTillari: {
            russian: [...getCsv(process.env.META_RUSSIAN_FORM_IDS)],
            english: [...getCsv(process.env.META_ENGLISH_FORM_IDS)],
            pmt: [...getCsv(process.env.META_PMT_FORM_IDS)],
            standart: languageForForm(null),
        },
    };

    // Page token haqiqatda ishlayaptimi va webhookga obuna bo'lganmi?
    if (env.META_PAGE_ACCESS_TOKEN.sozlangan && env.META_PAGE_ID.sozlangan) {
        try {
            const url = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(process.env.META_PAGE_ID)}`);
            url.searchParams.set('fields', 'id,name');
            url.searchParams.set('access_token', process.env.META_PAGE_ACCESS_TOKEN);
            const r = await fetch(url);
            const d = await r.json().catch(() => ({}));
            natija.sahifa = r.ok
                ? { ok: true, id: d.id, nomi: d.name }
                : { ok: false, xato: d?.error?.message || `HTTP ${r.status}` };

            if (r.ok) {
                const subUrl = new URL(`https://graph.facebook.com/${GRAPH_API_VERSION}/${encodeURIComponent(process.env.META_PAGE_ID)}/subscribed_apps`);
                subUrl.searchParams.set('access_token', process.env.META_PAGE_ACCESS_TOKEN);
                const sr = await fetch(subUrl);
                const sd = await sr.json().catch(() => ({}));
                const ilovalar = Array.isArray(sd.data) ? sd.data : [];
                natija.obuna = {
                    ok: sr.ok,
                    ilovalar: ilovalar.map(a => ({ nomi: a.name, maydonlar: a.subscribed_fields || [] })),
                    leadgenBor: ilovalar.some(a => (a.subscribed_fields || []).includes('leadgen')),
                    xato: sr.ok ? undefined : (sd?.error?.message || `HTTP ${sr.status}`),
                };
            }
        } catch (err) {
            natija.sahifa = { ok: false, xato: err.message };
        }
    }

    res.json(natija);
});

router.get('/recovery/preview', authRequired, recoveryAdminRequired, async (_req, res) => {
    try {
        const preview = await buildRecoveryPreview();
        const perForm = new Map(preview.forms.map(form => [String(form.id), {
            ...form,
            leadCount: 0,
            missingCount: 0,
            phoneMatchCount: 0
        }]));
        preview.leads.forEach(lead => {
            const stat = perForm.get(String(lead.form_id));
            if (stat) stat.leadCount++;
        });
        preview.missing.forEach(item => {
            const stat = perForm.get(String(item.metaLead.form_id));
            if (stat) {
                stat.missingCount++;
                if (item.phoneAlreadyExists) stat.phoneMatchCount++;
            }
        });
        preview.errors.forEach(item => {
            const stat = perForm.get(String(item.formId));
            if (stat) stat.error = item.error;
        });
        res.json({
            ok: true,
            forms: [...perForm.values()].map(form => ({
                id: String(form.id), name: form.name || '', status: form.status || '',
                ...recoveryLanguageForForm(form),
                leadCount: form.leadCount, missingCount: form.missingCount,
                phoneMatchCount: form.phoneMatchCount, error: form.error || ''
            })),
            formErrors: preview.errors,
            metaLeadCount: preview.leads.length,
            currentLeadCount: preview.currentCount,
            matchedByExternalId: preview.matchedByExternalId,
            matchedByPhone: preview.matchedByPhone,
            missingCount: preview.missing.length,
            sampleNames: preview.missing.slice(0, 8).map(item => item.contact.name)
        });
    } catch (err) {
        console.error('GET /api/meta/recovery/preview', err.message);
        res.status(400).json({ error: err.message || 'Meta lidlarni tekshirishda xatolik' });
    }
});

router.post('/recovery/apply', authRequired, recoveryAdminRequired, async (_req, res) => {
    try {
        const rawMappings = _req.body?.formLanguages;
        if (!rawMappings || typeof rawMappings !== 'object' || Array.isArray(rawMappings)) {
            return res.status(400).json({ error: 'Har bir Meta forma uchun til tanlanishi kerak' });
        }
        const formLanguages = {};
        Object.entries(rawMappings).forEach(([formId, language]) => {
            if (META_LEAD_LANGUAGES.includes(language)) formLanguages[String(formId)] = language;
        });
        const selectedIds = new Set(Object.keys(formLanguages));
        if (!selectedIds.size) return res.status(400).json({ error: 'Tiklash uchun kamida bitta Meta forma tanlang' });
        const preview = await buildRecoveryPreview(selectedIds);
        const includePhoneMatches = _req.body?.includePhoneMatches === true;
        const candidates = includePhoneMatches
            ? preview.missing
            : preview.missing.filter(item => !item.phoneAlreadyExists);
        let inserted = 0;
        let duplicate = 0;
        let restored = 0;
        const errors = [];
        for (const item of candidates) {
            try {
                const metaLead = item.metaLead;
                const result = await insertLead({
                    ...item.contact,
                    language: formLanguages[String(metaLead.form_id)],
                    source: 'Target',
                    externalId: metaLead.id,
                    status: 'yangi-lidlar',
                    leadType: 'target',
                    createdAt: metaLead.created_time,
                    date: formatMetaDate(metaLead.created_time)
                });
                if (result.restored) restored++;
                else if (result.duplicate) duplicate++;
                else inserted++;
            } catch (err) {
                errors.push({ externalId: String(item.metaLead.id || ''), error: err.message });
            }
        }
        res.json({
            ok: true,
            inserted,
            restored,
            duplicate,
            failed: errors.length,
            skippedPhoneMatches: includePhoneMatches ? 0 : preview.missing.length - candidates.length,
            errors: errors.slice(0, 20)
        });
    } catch (err) {
        console.error('POST /api/meta/recovery/apply', err.message);
        res.status(400).json({ error: err.message || 'Meta lidlarni tiklashda xatolik' });
    }
});

// Meta webhook endpointini tasdiqlash. Meta `hub.challenge` qiymatini aynan qaytarishni kutadi.
router.get('/webhook', (req, res) => {
    try {
        const { verifyToken } = getWebhookConfig();
        if (req.query['hub.mode'] === 'subscribe' && req.query['hub.verify_token'] === verifyToken) {
            console.log('[meta] Webhook TASDIQLANDI');
            return res.status(200).send(String(req.query['hub.challenge'] || ''));
        }
        console.warn('[meta] Webhook tasdiqlash RAD ETILDI — verify token mos kelmadi');
        return res.sendStatus(403);
    } catch (err) {
        console.error('[meta] Webhook SOZLANMAGAN:', err.message);
        return res.status(503).send('Meta webhook sozlanmagan');
    }
});

router.post('/webhook', async (req, res) => {
    // Kelgan hodisa jimgina yo'qolmasligi uchun har bir qadam logga tushadi.
    const entries = Array.isArray(req.body?.entry) ? req.body.entry : [];
    const leadgenSoni = entries.reduce((n, e) =>
        n + (e?.changes || []).filter(c => c?.field === 'leadgen').length, 0);
    console.log(`[meta] Webhook KELDI  entry=${entries.length} leadgen=${leadgenSoni}`);

    try {
        const config = getLeadConfig();
        if (!verifyMetaSignature(req, config.appSecret)) {
            console.warn('[meta] RAD: imzo mos kelmadi (META_APP_SECRET noto\'g\'ri bo\'lishi mumkin)');
            return res.sendStatus(401);
        }
        for (const entry of entries) {
            for (const change of entry?.changes || []) {
                if (change?.field !== 'leadgen' || !change?.value?.leadgen_id) continue;
                const natija = await importLead(change.value.leadgen_id, change.value.page_id || entry.id, config);
                console.log(natija?.duplicate
                    ? `[meta] DUBLIKAT  leadgen=${change.value.leadgen_id} id=${natija.id}`
                    : `[meta] LID YARATILDI  leadgen=${change.value.leadgen_id} id=${natija?.id}`);
                // CRM javobini kutmasdan (otib yuborish) — CAPI.uz sekin
                // ishlasa ham Meta webhook javobi kechikmaydi.
                if (!natija?.duplicate && natija?.lead) sendLeadToCapi(natija.lead);
            }
        }
        return res.status(200).send('EVENT_RECEIVED');
    } catch (err) {
        // Meta 5xx javobda webhookni qayta yuboradi; externalId dublikatlarni bloklaydi.
        console.error('[meta] XATO:', err.message);
        return res.status(500).send('Meta lead import failed');
    }
});

// ── Meta forma → Google Sheet → CRM/Telegram (2+6 target) ──────────────────
const metaSheetLeads = require('../services/metaSheetLeads');
const { webhookSecretRequired } = require('../middleware/webhook');

function sheetSecretRequired(req, res, next) {
    const want = process.env.META_SHEET_SECRET || '';
    if (want && String(req.headers['x-sheet-secret'] || '') === want) return next();
    return webhookSecretRequired(req, res, next);
}

router.post('/sheet-lead', sheetSecretRequired, async (req, res) => {
    try {
        const rows = Array.isArray(req.body?.rows) ? req.body.rows : [req.body?.row || req.body];
        const results = [];
        for (const row of rows) results.push(await metaSheetLeads.intake(row));
        res.json({ ok: true, results });
    } catch (err) {
        console.error('POST /api/meta/sheet-lead', err);
        res.status(500).json({ ok: false, error: err.message });
    }
});

router.post('/sheet-lead/settings', authRequired, async (req, res) => {
    if (!['admin', 'boshliq'].includes(req.user?.role)) return res.status(403).json({ error: 'Faqat rahbariyat' });
    const patch = {};
    if (req.body?.channelId !== undefined) patch.channelId = String(req.body.channelId || '').trim();
    if (req.body?.groupId !== undefined) patch.groupId = String(req.body.groupId || '').trim();
    res.json({ ok: true, settings: await metaSheetLeads.saveSettings(patch), targets: await metaSheetLeads.targets() });
});

// Holat: kanal/guruh topildimi (sir talab qiladi)
router.get('/sheet-lead/status', sheetSecretRequired, async (_req, res) => {
    const { pool } = require('../db');
    const { rows } = await pool.query('SELECT chat_id, title FROM bot_groups WHERE active = TRUE').catch(() => ({ rows: [] }));
    res.json({ ok: true, targets: await metaSheetLeads.targets(), botChats: rows });
});

// ── So'rovnoma botlari → CRM/«Sotuv bo'limi» (Men olaman, jamoalar bo'yicha) ──
const surveyLeads = require('../services/surveyLeads');
function surveySecretRequired(req, res, next) {
    const want = process.env.SURVEY_LEADS_SECRET || '';
    if (want && String(req.headers['x-survey-secret'] || '') === want) return next();
    return res.status(401).json({ error: 'kalit' });
}
router.post('/survey-lead', surveySecretRequired, async (req, res) => {
    try { res.json(await surveyLeads.intake(req.body || {})); }
    catch (err) { console.error('POST /api/meta/survey-lead', err); res.status(500).json({ ok: false, error: err.message }); }
});
router.post('/survey-import', surveySecretRequired, async (req, res) => {
    try { res.json(await surveyLeads.importBatch(Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 300) : [])); }
    catch (err) { console.error('POST /api/meta/survey-import', err); res.status(500).json({ ok: false, error: err.message }); }
});
router.post('/survey-rename', surveySecretRequired, async (req, res) => {
    const from = String(req.body?.from || '').trim(), to = String(req.body?.to || '').trim();
    if (!from || !to) return res.status(400).json({ error: 'from/to' });
    try { res.json({ ok: true, ...(await surveyLeads.renameInstitution(from, to)) }); } catch (err) { res.status(500).json({ ok: false, error: err.message }); }
});
router.get('/survey-lead/status', surveySecretRequired, async (_req, res) => {
    res.json({ ok: true, groupId: await surveyLeads.groupId(), rops: { west: await surveyLeads.ropIdOf('west'), south: await surveyLeads.ropIdOf('south') } });
});

module.exports = router;
