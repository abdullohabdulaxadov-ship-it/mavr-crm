// Mavriyat.uz — ma'lumotlar (API + cache)

const STORAGE_KEYS = {
    users: 'mv_users',
    currentUser: 'mv_currentUser',
    teachers: 'mv_teachers',
    salesManagers: 'mv_salesManagers',
    students: 'mv_students',
    timetable: 'mv_timetable',
    mainAttendance: 'mv_mainAttendance',
    assistantAttendance: 'mv_assistantAttendance',
    salary: 'mv_salary',
    payments: 'mv_payments',
    leads: 'mv_leads',
    salesLeadStats: 'mv_sales_lead_stats',
    hrEmployees: 'mv_hr_employees',
    bookRoadmap: 'mv_book_roadmap',
    mobileContent: 'mv_mobile_content',
    scripts: 'mv_scripts',
    bonusHistory: 'mv_bonus_history',
    bonusData: 'mv_bonus_data',
    salesPlan: 'mv_sales_plan',
    cashFlow: 'mv_cash_flow',
    orgChart: 'mv_org_chart',
    manualMetrics: 'mv_manual_metrics',
    liveGrades: 'mv_live_grades',
    demoStudentId: 'mv_demo_student_id',
    studentMessages: 'mv_student_messages',
    peerMessages: 'mv_peer_messages',
    studentActivity: 'mv_student_activity',
    shopOrders: 'mv_shop_orders',
    guides: 'mv_guides',
    individualSalesPlans: 'mv_individual_sales_plans',
    targetMonitoringPlan: 'mv_target_monitoring_plan',
    targetDailyAdSpend: 'mv_target_daily_ad_spend',
    // 11-vazifa: PMT guruhlari (PMT 1–50: dars kunlari, soati, ustozlari)
    pmtGroups: 'mv_pmt_groups',
    // 24-vazifa: Ingliz tili guruhlari (A1–A50: dars kunlari, soati, ustozi)
    englishGroups: 'mv_english_groups',
    // 4-vazifa: boshqa yo'nalishlar guruhlari { russian: [...], german: [...], ... }
    langGroups: 'mv_lang_groups',
    // 6-vazifa: «Maktablar» katalogi (faqat o'qiladi — yozish /api/schools orqali, setCachedItem bilan)
    schoolDirectory: 'mv_school_directory',
    archive: 'mv_archive'
};
// Top-level `const` klassik skriptda ham window xossasi bo'lmaydi — V2 modullari (v2Screens/v2Student/v2Acad)
// window.STORAGE_KEYS orqali o'qiydi; aks holda getItem(undefined) → doim bo'sh ro'yxat edi.
if (typeof window !== 'undefined') window.STORAGE_KEYS = STORAGE_KEYS;

const CACHE_KEY_MAP = {
    [STORAGE_KEYS.teachers]: 'teachers',
    [STORAGE_KEYS.salesManagers]: 'salesManagers',
    [STORAGE_KEYS.students]: 'students',
    [STORAGE_KEYS.timetable]: 'timetable',
    [STORAGE_KEYS.mainAttendance]: 'mainAttendance',
    [STORAGE_KEYS.assistantAttendance]: 'assistantAttendance',
    [STORAGE_KEYS.payments]: 'payments',
    [STORAGE_KEYS.leads]: 'leads',
    [STORAGE_KEYS.salesLeadStats]: 'salesLeadStats',
    [STORAGE_KEYS.hrEmployees]: 'hrEmployees',
    [STORAGE_KEYS.bookRoadmap]: 'bookRoadmap',
    [STORAGE_KEYS.mobileContent]: 'mobileContent',
    [STORAGE_KEYS.scripts]: 'scripts',
    [STORAGE_KEYS.bonusHistory]: 'bonusHistory',
    [STORAGE_KEYS.bonusData]: 'bonusData',
    [STORAGE_KEYS.salesPlan]: 'salesPlan',
    [STORAGE_KEYS.cashFlow]: 'cashFlow',
    [STORAGE_KEYS.orgChart]: 'orgChart',
    [STORAGE_KEYS.manualMetrics]: 'manualMetrics',
    [STORAGE_KEYS.liveGrades]: 'liveGrades',
    [STORAGE_KEYS.demoStudentId]: 'demoStudentId',
    [STORAGE_KEYS.studentMessages]: 'studentMessages',
    [STORAGE_KEYS.peerMessages]: 'peerMessages',
    [STORAGE_KEYS.studentActivity]: 'studentActivity',
    [STORAGE_KEYS.shopOrders]: 'shopOrders',
    [STORAGE_KEYS.guides]: 'guides',
    [STORAGE_KEYS.individualSalesPlans]: 'individualSalesPlans',
    [STORAGE_KEYS.targetMonitoringPlan]: 'targetMonitoringPlan',
    [STORAGE_KEYS.targetDailyAdSpend]: 'targetDailyAdSpend',
    [STORAGE_KEYS.pmtGroups]: 'pmtGroups',
    [STORAGE_KEYS.englishGroups]: 'englishGroups',
    [STORAGE_KEYS.langGroups]: 'langGroups',
    [STORAGE_KEYS.schoolDirectory]: 'schoolDirectory',
    [STORAGE_KEYS.archive]: 'archive'
};

const PATCH_KEY_MAP = Object.fromEntries(
    Object.entries(CACHE_KEY_MAP).map(([k, v]) => [v, k])
);

let _cache = {};
let _apiReady = false;
// initStorage migratsiyalari vaqtida true — setItem faqat keshga yozadi.
let _bootLocalOnly = false;

const SALARY_RATES = {
    60: 300000,
    30: 150000,
    15: 75000
};

const DAYS_UZ = ['Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];

const SCHEDULE_PATTERNS = {
    mwf: { label: 'Dushanba, Chorshanba, Juma', days: [1, 3, 5] },
    tts: { label: 'Seshanba, Payshanba, Shanba', days: [2, 4, 6] }
};

// O'quv yo'nalishlari (fanlar) — Sotuv bo'limidagi LEAD_LANGS bilan bir xil
// kalitlar: 'english' | 'russian' | 'pmt' (Prezident maktabiga tayyorlov).
const SUBJECTS = {
    english: { label: 'Ingliz tili', flag: '🇬🇧' },
    russian: { label: 'Rus tili', flag: '🇷🇺' },
    pmt: { label: 'PMT', flag: '🎓' },
    // 4-vazifa: yangi yo'nalishlar
    german: { label: 'Nemis tili', flag: '🇩🇪' },
    korean: { label: 'Koreys tili', flag: '🇰🇷' },
    math: { label: 'Matematika', flag: '🧮' },
    native: { label: 'Ona tili', flag: '📚' },
    homework: { label: 'Vazifaga yordam', flag: '✏️' },
    programming: { label: 'Dasturlash', flag: '💻' },
};

function getItem(key, fallback) {
    if (key === STORAGE_KEYS.salesManagers) {
        const hremps = getItem(STORAGE_KEYS.hrEmployees, []);
        const merged = hremps.filter(e =>
            e.role === 'Sotuv menejeri' ||
            e.role === 'sotuv_menejeri' ||
            e.role === 'sotuv-menejeri'
        );
        return merged.length > 0 ? merged : fallback || [];
    }

    const cacheKey = CACHE_KEY_MAP[key];
    if (cacheKey && _cache[cacheKey] !== undefined) {
        // Buzilgan lidlar keshini hech qachon qaytarmaymiz — aks holda uni
        // o'qib-o'zgartirib-yozadigan kod bazadagi lidlarni yo'q qilardi.
        if (key === STORAGE_KEYS.leads && !isValidLeadsShape(_cache[cacheKey])) {
            console.error('[storage] Lidlar keshi buzilgan — saqlash bloklanadi');
            return fallback;
        }
        return _cache[cacheKey];
    }
    if (key === STORAGE_KEYS.currentUser) {
        try {
            const raw = localStorage.getItem(key);
            return raw ? JSON.parse(raw) : fallback;
        } catch {
            return fallback;
        }
    }
    return fallback;
}

function setItem(key, value) {
    const cacheKey = CACHE_KEY_MAP[key];
    if (cacheKey) {
        // Lidlar serverda "hammasini o'chirib, qaytadan yozish" tamoyili
        // bo'yicha saqlanadi — shu sabab noto'g'ri shakldagi qiymat butun
        // bazani yo'q qilishi mumkin. Bunday yozuvni umuman yo'ldan qaytaramiz.
        if (key === STORAGE_KEYS.leads && !isValidLeadsShape(value)) {
            console.error('[storage] Noto\'g\'ri shakldagi lidlar ro\'yxati — saqlash bekor qilindi', value);
            showSaveError('Lidlarni saqlab bo\'lmadi (ma\'lumot buzilgan). Sahifani yangilang.');
            return;
        }
        _cache[cacheKey] = value;
        // Lidlar generic /api/state snapshoti orqali yuborilmaydi. Har bir
        // lid apiSaveLead/apiDeleteLead bilan row-level saqlanadi.
        if (key === STORAGE_KEYS.leads) return;
        if (_apiReady && !_bootLocalOnly) {
            // Qaytarilgan promise — bir xil kalit (masalan "teachers") uchun
            // ketma-ket bir necha joyda saqlash chaqirilsa (initStorage
            // ichidagi migratsiyalar kabi), chaqiruvchi buni kutib, keyingi
            // yozuv avvalgisi tugagandan SO'NG yuborilishini ta'minlashi
            // mumkin — aks holda ikkita PATCH so'rovi tarmoqda bir-birini
            // "poyga" qilib, oxirgisi emas, tasodifan tezroq kelgani
            // g'olib chiqishi (eski qiymat yangisini bosib qo'yishi) mumkin
            // edi.
            return apiPatchState({ [cacheKey]: value }).catch(err => {
                console.error('Saqlash xatoligi:', err.message);
                showSaveError(err.message);
            });
        }
        return;
    }
    if (key === STORAGE_KEYS.currentUser) {
        if (value) localStorage.setItem(key, JSON.stringify(value));
        else localStorage.removeItem(key);
    }
}

// Serverdagi maxsus endpoint muvaffaqiyatli tugagandan keyin ekrandagi
// ma'lumotni yangilash uchun. Bu funksiya PATCH /api/state yubormaydi.
function setCachedItem(key, value) {
    const cacheKey = CACHE_KEY_MAP[key];
    if (cacheKey) {
        _cache[cacheKey] = value;
        return;
    }
    if (key === STORAGE_KEYS.currentUser) {
        setItem(key, value);
    }
}

function showSaveError(msg) {
    if (typeof document === 'undefined') return;
    let el = document.getElementById('saveErrorToast');
    if (!el) {
        el = document.createElement('div');
        el.id = 'saveErrorToast';
        el.className = 'save-error-toast';
        document.body.appendChild(el);
    }
    el.textContent = 'Saqlash xatoligi: ' + msg;
    el.style.display = 'block';
    setTimeout(() => { el.style.display = 'none'; }, 4000);
}

// Lidlar obyekti haqiqiy ({english:[], russian:[], pmt?:[]}) ko'rinishdami?
// Server `saveLeads` klient yuborgan ro'yxatni to'g'ridan-to'g'ri bazaga
// yozgani uchun, buzilgan (masalan `{}` yoki `null`) qiymat keshga tushib
// qolsa, keyingi har qanday saqlash bazadagi lidlarni o'chirib yuborishi
// mumkin edi. Shu sabab bunday qiymat na keshga yoziladi, na serverga.
function isValidLeadsShape(value) {
    return Boolean(value)
        && typeof value === 'object'
        && Array.isArray(value.english)
        && Array.isArray(value.russian);
}

// ── Sotuv bo'limining yo'nalishlari ─────────────────────────────────────────
// leads.language qiymatlari. PMT avval 'russian' kaliti ostida edi — "Rus tili"
// alohida bo'lim bo'lgach o'z 'pmt' kalitiga ko'chdi. Server bilan bir xil:
// server/db.js → LEAD_LANGUAGES. Bu fayl app.js dan OLDIN yuklanadi, shuning
// uchun app.js ning ishga tushishida bajariladigan kod ham bularni ko'radi.
// 4-vazifa: Nemis tili, Koreys tili, Matematika, Ona tili, Vazifaga yordam, Dasturlash qo'shildi.
const LEAD_LANGS = ['english', 'russian', 'pmt', 'german', 'korean', 'math', 'native', 'homework', 'programming'];
const LEAD_LANG_META = {
    english: { label: 'Ingliz tili', icon: '🇬🇧', flag: 'images/flags/gb.svg' },
    russian: { label: 'Rus tili', icon: '🇷🇺', flag: 'images/flags/ru.svg' },
    pmt: { label: 'PMT', icon: '🎓' },
    german: { label: 'Nemis tili', icon: '🇩🇪', flag: 'images/flags/de.svg' },
    korean: { label: 'Koreys tili', icon: '🇰🇷', flag: 'images/flags/kr.svg' },
    math: { label: 'Matematika', icon: '🧮' },
    native: { label: 'Ona tili', icon: '📚' },
    homework: { label: 'Vazifaga yordam', icon: '✏️' },
    programming: { label: 'Dasturlash', icon: '💻' },
};

// 4-vazifa: PMT'dan boshqa BARCHA sotuv yo'nalishlari Ingliz tili bilan bir xil voronkaga va
// bir xil o'tish majburiyatlariga ega (maktab ma'lumoti, anketa, test, natija, yo'nalish,
// guruh, qaror sabablari, to'lov oynalari, muvaffaqiyatsiz/sifatsiz sabablar). PMT o'zgarmaydi.
function isEnglishFlowLang(lang) {
    return lang !== 'pmt' && LEAD_LANGS.includes(lang);
}

function leadLangKey(lang) {
    return LEAD_LANGS.includes(lang) ? lang : 'english';
}

function leadLangLabel(lang, withIcon = false) {
    const meta = LEAD_LANG_META[leadLangKey(lang)];
    return withIcon ? `${meta.icon} ${meta.label}` : meta.label;
}

// Tugma/yorliq belgisi: bayroq rasmi (bo'lsa) yoki emoji
function leadLangIconHtml(lang, style = '') {
    const meta = LEAD_LANG_META[leadLangKey(lang)];
    return meta.flag
        ? `<img src="${meta.flag}" alt="" class="subject-flag"${style ? ` style="${style}"` : ''}>`
        : `<span class="subject-emoji" aria-hidden="true">${meta.icon}</span>`;
}

// <select> uchun barcha yo'nalishlar (tanlangani belgilanadi)
function leadLangOptionsHtml(selected, langs = LEAD_LANGS) {
    const current = LEAD_LANGS.includes(selected) ? selected : '';
    return langs.map(lang => `<option value="${lang}"${lang === current ? ' selected' : ''}>${leadLangLabel(lang, true)}</option>`).join('');
}

// ── Xodimning yo'nalishlari (1, 2 yoki 3 ta) ────────────────────────────────
// Istalgan roldagi xodim bir vaqtda bir nechta yo'nalishda ishlashi mumkin —
// bu `employee.langs` (kanonik tartibli massiv) da saqlanadi. Eski yozuvlarda
// langs yo'q: asosiy ustozda til lavozim satirining o'zida ("ingliz-oqituvchi"/
// "rus-oqituvchi"), qolgan barcha rollarda "lang" maydonida. Server bilan AYNAN
// bir xil qoidalar: server/db.js → employeeLangsFromRecord.
// "oqituvchi", "ingliz-oqituvchi", "rus-oqituvchi" — barchasi asosiy ustoz;
// "yordamchi" — yordamchi ustoz.
const MAIN_TEACHER_ROLES = ['oqituvchi', 'ingliz-oqituvchi', 'rus-oqituvchi'];

function isMainTeacherRole(role) {
    return MAIN_TEACHER_ROLES.includes(role);
}

// Eski (bitta qiymatli) maydonlardan aniq ko'rinib turgan yo'nalish — lavozim
// nomidagi til yoki haqiqiy "lang" qiymati. Aniq bo'lmasa null.
function _employeeLegacyLang(employee) {
    if (employee?.role === 'rus-oqituvchi') return 'russian';
    if (employee?.role === 'ingliz-oqituvchi') return 'english';
    return LEAD_LANGS.includes(employee?.lang) ? employee.lang : null;
}

// Har doim bo'sh bo'lmagan, LEAD_LANGS tartibidagi ro'yxat.
function getEmployeeLangs(employee) {
    const raw = Array.isArray(employee?.langs)
        ? employee.langs
        : String(employee?.langs || '').split(',');
    const picked = new Set(raw.map(v => String(v || '').trim()).filter(Boolean).map(leadLangKey));
    const legacy = _employeeLegacyLang(employee);
    if (picked.size) {
        // Himoya: HR tahrirlash oynasi (hozircha bitta tanlovli) yozuvni
        // `...emp` bilan ko'chirib, faqat lang/role'ni o'zgartiradi — eski
        // langs ro'yxati o'zgarishsiz qolib, yangi tanlovni "bosib" qo'ymasligi
        // uchun lang/role'dagi aniq yo'nalish ro'yxatda bo'lmasa, o'shaning
        // o'zi olinadi. Ro'yxatni yozuvchi kod lang = langs[0] qilib saqlaydi.
        if (legacy && !picked.has(legacy)) return [legacy];
        return LEAD_LANGS.filter(lang => picked.has(lang));
    }
    return [legacy || leadLangKey(employee?.lang)];
}

function employeeHasLang(employee, lang) {
    return getEmployeeLangs(employee).includes(leadLangKey(lang));
}

// Keshdagi lidlar — har doim uchala yo'nalish massivi bilan (eski keshda yoki
// yangilanmagan server javobida 'pmt' bo'lmasligi mumkin).
function getLeadBuckets() {
    const leads = getItem(STORAGE_KEYS.leads, null) || {};
    for (const lang of LEAD_LANGS) if (!Array.isArray(leads[lang])) leads[lang] = [];
    return leads;
}

function allLeadsFlat(leads) {
    return LEAD_LANGS.flatMap(lang => leads?.[lang] || []);
}

async function refreshLeadsFromApi() {
    const leads = await apiFetchLeads();
    if (!isValidLeadsShape(leads)) {
        throw new Error('Serverdan lidlar ro\'yxati noto\'g\'ri formatda keldi');
    }
    for (const lang of LEAD_LANGS) if (!Array.isArray(leads[lang])) leads[lang] = [];
    _cache.leads = leads;
    return leads;
}

// ── Lidlar: fon rejimida sahifalab yuklash + inkremental sinxron ───────────────────────────
// Boshlang'ich /api/state endi lidlarsiz (?lite=1). Lidlar 400 tadan sahifalab keladi (har sahifa
// kichik — JSON o'qish asosiy oqimni uzoq band qilmaydi), keyin har 30 soniyada faqat o'zgarganlar
// (GET /api/leads?sync=1&since=kursor; o'zgarish bo'lmasa 204 — 0 bayt). Chala/xato javob — jim qayta urinish.
const _leadSync = { cursor: '', ready: false, loading: null, denied: false };

function emptyLeadBuckets() {
    return Object.fromEntries(LEAD_LANGS.map(lang => [lang, []]));
}

function leadsAreReady() {
    return _leadSync.ready;
}

function whenLeadsReady() {
    return _leadSync.ready ? Promise.resolve(true) : loadAllLeads();
}

function getLeadSyncCursor() {
    return _leadSync.cursor;
}

function setLeadSyncCursor(cursor) {
    if (typeof cursor === 'string' && cursor) _leadSync.cursor = cursor;
}

const _sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Lidlar brauzerda (IndexedDB) saqlanadi: keyingi ochilishda 9 MB to'liq yuklash o'rniga faqat o'zgarganlari.
// Server — yagona manba: saqlangan nusxa darhol ko'rsatiladi va shu zahoti serverdan o'zgarishlar olinadi.
const _ldb = { name: 'mavr-desk', st: 'leads', lastSaved: '' };
function _idbOpen() { return new Promise((res, rej) => { if (!window.indexedDB) return rej(new Error('no idb')); const r = indexedDB.open(_ldb.name, 1); r.onupgradeneeded = () => r.result.createObjectStore(_ldb.st); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
function _leadKey() { const u = typeof getCurrentUser === 'function' ? getCurrentUser() : null; return `${u?.id || u?.email || 'u'}|${u?.role || ''}`; }
async function _idbGetLeads() { try { const db = await _idbOpen(); return await new Promise(res => { const t = db.transaction(_ldb.st).objectStore(_ldb.st).get(_leadKey()); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); }); } catch { return null; } }
async function saveLeadsLocal() {
    if (!_leadSync.ready || !_leadSync.cursor || _leadSync.denied || _ldb.lastSaved === _leadSync.cursor) return;
    try { const db = await _idbOpen(); const cur = _leadSync.cursor; await new Promise(res => { const tx = db.transaction(_ldb.st, 'readwrite'); tx.objectStore(_ldb.st).put({ cursor: cur, leads: _cache.leads, at: Date.now() }, _leadKey()); tx.oncomplete = res; tx.onerror = res; }); _ldb.lastSaved = cur; } catch { /* jim */ }
}
setInterval(() => { saveLeadsLocal(); }, 60000);
window.addEventListener('pagehide', () => { saveLeadsLocal(); });

function loadAllLeads() {
    if (_leadSync.loading) return _leadSync.loading;
    _leadSync.loading = (async () => {
        const saved = await _idbGetLeads();
        if (saved?.cursor && saved.leads && typeof saved.leads === 'object' && Date.now() - (saved.at || 0) < 7 * 864e5 && isValidLeadsShape(saved.leads)) {
            for (const lang of LEAD_LANGS) if (!Array.isArray(saved.leads[lang])) saved.leads[lang] = [];
            _cache.leads = saved.leads; _leadSync.cursor = saved.cursor; _leadSync.ready = true; _ldb.lastSaved = saved.cursor;
            if (typeof syncLeadServerVersions === 'function') syncLeadServerVersions(saved.leads);
            try { window.dispatchEvent(new CustomEvent('mavr:leads-ready')); } catch { /* eski brauzer */ }
            setTimeout(() => { if (typeof runLeadsPoll === 'function') runLeadsPoll(); }, 300);
            return true;
        }
        for (let attempt = 0; ; attempt++) {
            try {
                const fresh = emptyLeadBuckets();
                let cursor = '';
                for (let more = true; more;) {
                    const page = await apiFetchLeadsPage(cursor, { full: true });
                    if (!page || !Array.isArray(page.leads) || typeof page.cursor !== 'string') {
                        const err = new Error('bad page'); err.code = 'BAD_BODY'; throw err;
                    }
                    for (const lead of page.leads) fresh[leadLangKey(lead.language)].push(lead);
                    cursor = page.cursor || cursor;
                    more = Boolean(page.more);
                    if (more) await _sleep(0); // sahifalar orasida brauzer chizishga ulgursin
                }
                // Avvalgi tartib (yangi yaratilgan — birinchi) saqlanadi
                for (const lang of LEAD_LANGS) {
                    const keyed = fresh[lang].map(l => [Date.parse(l.createdAt || '') || 0, String(l.date || ''), l]);
                    keyed.sort((a, b) => b[0] - a[0] || (b[1] < a[1] ? -1 : b[1] > a[1] ? 1 : 0));
                    fresh[lang] = keyed.map(x => x[2]);
                }
                // Yuklash davomida lokal yaratilgan (hali serverga yetmagan) lidlar yo'qolmasin
                const cached = _cache.leads;
                if (cached && typeof cached === 'object') {
                    const ids = new Set(LEAD_LANGS.flatMap(lang => fresh[lang].map(l => String(l.id))));
                    for (const lang of LEAD_LANGS) {
                        for (const l of cached[lang] || []) if (l?.id && !ids.has(String(l.id)) && !l.updatedAt) fresh[lang].unshift(l);
                    }
                }
                _cache.leads = fresh;
                _leadSync.cursor = cursor;
                _leadSync.ready = true;
                if (typeof syncLeadServerVersions === 'function') syncLeadServerVersions(fresh);
                try { window.dispatchEvent(new CustomEvent('mavr:leads-ready')); } catch { /* eski brauzer */ }
                setTimeout(() => saveLeadsLocal(), 2000);
                return true;
            } catch (err) {
                if (err?.status === 401 || err?.status === 403) {
                    // Bu rolga lidlar ko'rinmaydi — bo'sh ro'yxat, so'rovlar takrorlanmaydi
                    _leadSync.denied = true;
                    _leadSync.ready = true;
                    return false;
                }
                await _sleep(Math.min(30000, 1500 * 2 ** Math.min(attempt, 5)));
            }
        }
    })();
    return _leadSync.loading;
}

// Server o'zgarishlarini keshga qo'llash. true — ekranda biror narsa o'zgardi.
function applyLeadDelta(changed, removed) {
    const buckets = _cache.leads && typeof _cache.leads === 'object' ? _cache.leads : (_cache.leads = emptyLeadBuckets());
    for (const lang of LEAD_LANGS) if (!Array.isArray(buckets[lang])) buckets[lang] = [];
    const where = new Map();
    for (const lang of LEAD_LANGS) buckets[lang].forEach((l, i) => { if (l?.id) where.set(String(l.id), [lang, i]); });
    const drop = new Set((removed || []).map(String).filter(id => where.has(id)));
    const add = [];
    let changedAny = drop.size > 0;
    for (const lead of changed || []) {
        if (!lead?.id) continue;
        const id = String(lead.id);
        const lang = leadLangKey(lead.language);
        const at = where.get(id);
        if (at && at[0] === lang) {
            const cur = buckets[lang][at[1]];
            if (cur && cur.updatedAt === lead.updatedAt && cur.status === lead.status && cur.managerId === lead.managerId) continue;
            buckets[lang][at[1]] = lead;
        } else {
            if (at) drop.add(id);
            add.push([lang, lead]);
        }
        changedAny = true;
    }
    if (drop.size) for (const lang of LEAD_LANGS) buckets[lang] = buckets[lang].filter(l => !drop.has(String(l?.id)));
    for (const [lang, lead] of add) buckets[lang].unshift(lead);
    return changedAny;
}

async function initStorage() {
    try {
        let state = null;
        // Sekin/uzilgan aloqada jim qayta urinish (avval chala javob bo'sh {} holat bo'lib qolardi)
        for (let attempt = 0; ; attempt++) {
            try { state = await apiLoadState(); break; }
            catch (err) {
                if (err?.status === 401 || err?.status === 403 || attempt >= 2) throw err;
                await _sleep(1500 * (attempt + 1));
            }
        }
        if (!state || typeof state !== 'object' || !Array.isArray(state.students)) {
            const err = new Error("Serverdan ma'lumot to'liq kelmadi"); err.code = 'BAD_BODY'; throw err;
        }
        _cache = { ...state };
        if (isValidLeadsShape(state.leads)) {
            _leadSync.ready = true; // eski server (lite'ni bilmaydi) — lidlar holat ichida keldi
        } else {
            _cache.leads = emptyLeadBuckets();
            delete _cache.leadsDeferred;
        }
        _apiReady = true;
        // Ketma-ket await qilinadi — bir nechtasi bir vaqtda "teachers" (yoki
        // boshqa) kalitiga PATCH yuborsa, tarmoqda poyga bo'lib, birining
        // natijasi ikkinchisinikini bosib qo'yishining oldi olinadi.
        // Yuklanishda serverga HECH NARSA yozilmaydi (PATCH /api/state yo'q):
        // migratsiyalar faqat lokal keshni normallashtiradi. Aks holda har
        // kirishda "Saqlash xatoligi" (BULK_DELETE_BLOCKED, STUDENT_CASH_LOCKED,
        // 403) toast'lari chiqardi. Eski ustoz yozuvlari o'chirilmaydi —
        // ro'yxatlar baribir HR bo'yicha filtrlanadi (filterTeachersByTypeAndSubject).
        // Keshdagi foydalanuvchi (ism, avatar) eskirib qolmasin — fonda yangilanadi.
        try {
            const oldAv = getItem(STORAGE_KEYS.currentUser, null)?.avatar || '';
            if (typeof apiMe === 'function') apiMe().then(u => {
                if (u && oldAv && u.avatar && u.avatar !== oldAv && typeof document !== 'undefined') {
                    document.querySelectorAll('img').forEach(img => { if (img.getAttribute('src') === oldAv) img.setAttribute('src', u.avatar); });
                }
            }).catch(() => {});
        } catch { /* jim */ }
        _bootLocalOnly = true;
        try {
            await migrateTeachers();
            await migrateStudents();
            await migrateSalesManagersHREmployees();
        } finally {
            _bootLocalOnly = false;
        }
    } catch (err) {
        console.error('API ulanmadi:', err.message);
        _apiReady = false;
        if (err.status === 401 && !window.location.pathname.includes('login')) {
            clearSession();
            window.location.href = 'login.html';
        }
        throw err;
    }
}

function generateTimeSlots() {
    const slots = [];
    for (let h = 8; h <= 23; h++) {
        for (let m = 0; m < 60; m += 15) {
            if (h === 23 && m > 45) break;
            slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
        }
    }
    return slots;
}

// 5-vazifa: huquq tekshiruvlari uchun «effektiv» rol — Boshqaruvchi va Administrator admin sifatida
// ko'rinadi (server ham xuddi shunday: server/middleware/auth.js). Asl rol realRole da — ko'rsatish
// va Administrator cheklovlari (Marketing / HR / Analitika) uchun.
const ADMIN_ALIAS_ROLES = ['boshqaruvchi', 'administrator'];

function getCurrentUser() {
    const user = getItem(STORAGE_KEYS.currentUser, null);
    if (!user) return user;
    const realRole = user.realRole || user.role;
    if (ADMIN_ALIAS_ROLES.includes(realRole)) return { ...user, role: 'admin', realRole };
    // Yordamchi ustoz — ustoz huquqlari bilan (server/middleware/auth.js bilan bir xil)
    if (realRole === 'yordamchi') return { ...user, role: 'teacher', realRole };
    return user;
}

function getRealRole(user = getCurrentUser()) {
    return user?.realRole || user?.role || '';
}

// Rahbar qarori: xodimlar ro'yxati, tuzilma va xodim HR yozuvlarini faqat admin, boshqaruvchi va HR o'zgartiradi
// (ROP va boshqalar — faqat ko'radi). Server ham shu qoidani tekshiradi (routes/state.js canEditHrRoster).
function canEditHrRoster(user = getCurrentUser()) {
    const real = getRealRole(user);
    return (user?.role === 'admin' && real !== 'administrator') || real === 'hr' || real === 'hr-menejer';
}

// HR (admin/boshqaruvchi emas) uchun oddiy bo'lmagan xodimlar ID'lari — server hisoblaydi (server/services/hrAccess.js)
function getHrLockedIds() {
    return Array.isArray(_cache.hrLockedIds) ? _cache.hrLockedIds : [];
}

function isRestrictedAdministrator(user = getCurrentUser()) {
    return getRealRole(user) === 'administrator';
}

function setCurrentUser(user) {
    if (user) {
        setItem(STORAGE_KEYS.currentUser, user);
    } else {
        clearSession();
    }
}

function requireAuth() {
    const user = getCurrentUser();
    if (!user) {
        window.location.href = 'login.html';
        return null;
    }
    return user;
}

async function migrateSalesManagersHREmployees() {
    const sm = window.localStorage.getItem(STORAGE_KEYS.salesManagers);
    if (!sm) return;
    try {
        const parsedSM = JSON.parse(sm);
        if (Array.isArray(parsedSM) && parsedSM.length > 0) {
            let hr = getItem(STORAGE_KEYS.hrEmployees, []);
            for (const sp of parsedSM) {
                if (!hr.find(h => h.id === sp.id)) {
                    hr.push({
                        ...sp,
                        role: 'Sotuv menejeri',
                        status: 'Kompaniyada',
                        joinedDate: new Date().toLocaleDateString('uz-UZ'),
                        phone: ''
                    });
                }
            }
            await setItem(STORAGE_KEYS.hrEmployees, hr);
        }
        window.localStorage.removeItem(STORAGE_KEYS.salesManagers);
    } catch (e) { }
}

function formatMoney(amount) {
    return new Intl.NumberFormat('uz-UZ').format(amount) + ' so\'m';
}

function getMonthKey(date) {
    const d = date instanceof Date ? date : new Date(date);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
}

function slotKey(date, time, teacherId) {
    return `${date}_${time}_${teacherId || 'all'}`;
}

// Bir xil "teachers" kalitiga ketma-ket bir necha migratsiya funksiyasi
// yozishi mumkin (bu, cleanOrphanTeachers) — har biri await qilinib
// ketma-ket ishlatilishi kerak, aks holda ularning PATCH so'rovlari
// tarmoqda "poyga" qilib, birining natijasi ikkinchisinikini bosib
// qo'yishi mumkin edi (masalan boshqa joyda to'g'irlangan subject
// qiymati shu eski migratsiya yozuvi bilan qayta noto'g'irga aylanib
// qolardi).
async function migrateTeachers() {
    const teachers = getItem(STORAGE_KEYS.teachers, null);
    if (!teachers) return;
    const hrEmployees = getItem(STORAGE_KEYS.hrEmployees, []);
    let changed = false;
    teachers.forEach((t, i) => {
        if (!t.schedulePattern) { t.schedulePattern = i % 2 === 0 ? 'mwf' : 'tts'; changed = true; }
        if (!t.lessonDuration) { t.lessonDuration = 15; changed = true; }
        if (!t.subject) {
            // HR xodimlar ro'yxatida bo'lsa — uning birinchi yo'nalishi
            // (ingliz/rus/PMT); aks holda eski (namuna ma'lumotlar) taxmini.
            const emp = hrEmployees.find(e => e.id === t.id);
            t.subject = emp
                ? getEmployeeLangs(emp)[0]
                : ((t.name && t.name.includes('Rus')) || t.id === 't3' ? 'russian' : 'english');
            changed = true;
        }
    });
    if (changed) await setItem(STORAGE_KEYS.teachers, teachers);
}

// HR da yo'q eski ustoz yozuvlarini teachers jadvalidan o'chiradi
async function cleanOrphanTeachers() {
    const teachers = getItem(STORAGE_KEYS.teachers, null);
    if (!teachers || !teachers.length) return;
    const hrEmployees = getItem(STORAGE_KEYS.hrEmployees, []);
    const hrIds = new Set(hrEmployees.map(e => e.id));
    const cleaned = teachers.filter(t => hrIds.has(t.id));
    if (cleaned.length < teachers.length) {
        await setItem(STORAGE_KEYS.teachers, cleaned);
    }
}

async function migrateStudents() {
    const students = getItem(STORAGE_KEYS.students, null);
    if (!students) return;
    let changed = false;
    students.forEach(s => {
        if (!s.subject) {
            s.subject = normalizeSubject(s.group || s.subject);
            changed = true;
        }
    });
    if (changed) await setItem(STORAGE_KEYS.students, students);
}

function normalizeSubject(val) {
    if (!val) return 'english';
    const v = String(val).toLowerCase();
    // server/db.js → normalizeLeadLanguage bilan bir xil tartib (PMT birinchi)
    if (v === 'pmt' || v.includes('pmt') || v.includes('prezident')) return 'pmt';
    if (v.includes('rus') || v === 'russian') return 'russian';
    return 'english';
}

function getSubjectLabel(key) {
    return SUBJECTS[key] ? `${SUBJECTS[key].flag} ${SUBJECTS[key].label}` : key;
}

function filterTeachersByTypeAndSubject(type, subject) {
    const storedOfType = getItem(STORAGE_KEYS.teachers, []).filter(t => t.type === type);

    // Faqat "Xodimlar ro'yxati"da bor ustozlarni ko'rsatamiz. Asosiy ustoz —
    // "oqituvchi"/"ingliz-oqituvchi"/"rus-oqituvchi" lavozimlari, yordamchi —
    // "yordamchi" (31-ish: yordamchi ham til bo'yicha alohida). Yo'nalish
    // endi xodimning barcha yo'nalishlari (getEmployeeLangs) bo'yicha
    // tekshiriladi — bir xodim bir nechta yo'nalish ro'yxatida ko'rinishi mumkin.
    if (type === 'asosiy' || type === 'yordamchi') {
        const roleMatches = type === 'asosiy'
            ? e => isMainTeacherRole(e.role)
            : e => e.role === 'yordamchi';
        const hrEmployees = getItem(STORAGE_KEYS.hrEmployees, [])
            .filter(e => roleMatches(e) && e.status !== 'inactive' && employeeHasLang(e, subject));
        const hrIds = new Set(hrEmployees.map(e => e.id));
        // Saqlangan yozuv HR xodimida shu yo'nalish bo'lsa olinadi (yozuvdagi
        // subject boshqa bo'lsa ham) va so'ralgan yo'nalish bilan qaytariladi.
        const storedInHr = storedOfType
            .filter(t => hrIds.has(t.id))
            .map(t => ((t.subject || 'english') === subject ? t : { ...t, subject }));
        const storedIds = new Set(storedInHr.map(t => t.id));
        const hrTeachers = hrEmployees.map(e => ({
            id: e.id,
            name: e.name,
            type,
            subject,
            phone: e.phone || '',
            login: e.login || '',
            _fromHr: true
        }));
        return [...storedInHr, ...hrTeachers.filter(t => !storedIds.has(t.id))];
    }

    return storedOfType.filter(t => (t.subject || 'english') === subject);
}

function getLessonDaysInMonth(year, month, patternKey) {
    const pattern = SCHEDULE_PATTERNS[patternKey] || SCHEDULE_PATTERNS.mwf;
    const totalDays = getDaysInMonth(year, month);
    const lessonDays = [];
    for (let d = 1; d <= totalDays; d++) {
        const dow = new Date(year, month - 1, d).getDay();
        if (pattern.days.includes(dow)) lessonDays.push(d);
    }
    return lessonDays;
}

function isLessonDay(year, month, day, patternKey) {
    const dow = new Date(year, month - 1, day).getDay();
    const pattern = SCHEDULE_PATTERNS[patternKey] || SCHEDULE_PATTERNS.mwf;
    return pattern.days.includes(dow);
}

// 10-vazifa: yordamchi ustoz uchun dars kunlari qat'iy haftalik patternga
// (mwf/tts) bog'lanmagan — istalgan kunni belgilay oladi. Lekin maosh
// shu songa bog'liq bo'lgani uchun (calculateKpiSalary) oyiga qancha kun
// belgilash mumkinligiga baribir chegara kerak — bu chegara asosiy
// ustozning haftalik (3 kun/hafta) patterni o'sha oyda necha kun bersa,
// aynan shunga (taxminan 12-13) teng qilib avtomatik hisoblanadi.
function getFlexibleAttendanceCap(year, month) {
    return Math.round(getDaysInMonth(year, month) * 3 / 7);
}

function getMonthlyBaseSalary(duration) {
    return SALARY_RATES[duration] || SALARY_RATES[15];
}

function countStudentLessons(attBlock, studentId, lessonDays) {
    const sa = attBlock[studentId] || {};
    return lessonDays.filter(d => sa[d]).length;
}

function getStudentsForTeacher(teacher, role) {
    const subject = teacher.subject || 'english';
    const students = getItem(STORAGE_KEYS.students, []);
    const isAssistant = role === 'assistant' || teacher.type === 'yordamchi';
    if (isAssistant) {
        return students.filter(s =>
            s.assistantTeacherId === teacher.id && (s.subject || 'english') === subject
        );
    }
    return students.filter(s =>
        s.teacherId === teacher.id && (s.subject || 'english') === subject
    );
}

function calculateKpiSalary(teacher, monthVal, attendanceStore, students) {
    const [year, month] = monthVal.split('-').map(Number);
    const pattern = teacher.schedulePattern || 'mwf';
    const duration = teacher.lessonDuration || 15;
    const monthlyBase = getMonthlyBaseSalary(duration);
    // 10-vazifa: yordamchi ustoz istalgan kunni belgilay oladi (haftalik
    // patternga bog'lanmagan), shuning uchun "kutilgan darslar soni" ham
    // pattern kunlaridan emas, avtomatik oylik chegaradan olinadi — va har
    // bir o'quvchi uchun HAQIQIY belgilangan (istalgan kundagi) darslar
    // soni shu chegarada cheklanadi (UI cheklovi chetlab o'tilsa ham,
    // maosh hech qachon normadan oshmasligi uchun).
    const isAssistant = teacher.type === 'yordamchi';
    const lessonDays = isAssistant ? null : getLessonDaysInMonth(year, month, pattern);
    const expectedPerStudent = isAssistant ? getFlexibleAttendanceCap(year, month) : lessonDays.length;
    const attBlock = attendanceStore[`${monthVal}_${teacher.id}`] || {};
    const perLesson = expectedPerStudent > 0 ? monthlyBase / expectedPerStudent : 0;

    const studentList = students || getStudentsForTeacher(teacher);
    let total = 0;
    let totalLessons = 0;
    const perStudent = studentList.map(s => {
        const rawLessons = isAssistant
            ? Object.values(attBlock[s.id] || {}).filter(Boolean).length
            : countStudentLessons(attBlock, s.id, lessonDays);
        const lessons = Math.min(rawLessons, expectedPerStudent);
        const earned = Math.round(perLesson * lessons);
        total += earned;
        totalLessons += lessons;
        return { id: s.id, name: s.name, lessons, earned, maxEarned: monthlyBase };
    });

    const maxPossible = monthlyBase * studentList.length;
    const kpiPercent = maxPossible > 0 ? Math.round((total / maxPossible) * 100) : 0;

    return {
        expected: expectedPerStudent,
        completed: totalLessons,
        studentCount: studentList.length,
        perLesson,
        monthlyBase,
        total,
        maxPossible,
        kpiPercent,
        perStudent,
        lessonDays: lessonDays || [],
        duration,
        pattern: isAssistant ? null : pattern,
        patternLabel: isAssistant ? `Istalgan kun (oyiga ${expectedPerStudent} tagacha)` : (SCHEDULE_PATTERNS[pattern]?.label || '')
    };
}

// Chaqiruvchilarning aksariyati bu promise'ni kutmaydi (fire-and-forget,
// avvalgidek) — lekin bootApp'dagi o'z-o'zini tuzatish kabi joylar endi
// await qilib, saqlash haqiqatan ham serverga yetganiga ishonch hosil
// qilishi mumkin.
async function updateTeacher(id, fields) {
    const teachers = getItem(STORAGE_KEYS.teachers, []);
    const idx = teachers.findIndex(t => t.id === id);
    if (idx >= 0) {
        teachers[idx] = { ...teachers[idx], ...fields };
        return setItem(STORAGE_KEYS.teachers, teachers);
    }
    // 3-vazifa: Xodimlar ro'yxatida bor, lekin STORAGE_KEYS.teachers'da hali
    // haqiqiy yozuvi yo'q "virtual" ustoz uchun (filterTeachersByTypeAndSubject
    // shu HR yozuvidan vaqtincha sintez qilib ko'rsatadigan, _fromHr belgili
    // yozuv) — bu funksiya avval hech narsa saqlamasdi, chunki faqat MAVJUD
    // yozuvni yangilar, yangisini hech qachon yaratmasdi. Shu sabab "Ustoz
    // ish jadvalini sozlash"da saqlash tashqi ko'rinishda ishlagandek
    // tuyulardi-yu, aslida hech narsa saqlanmasdi — keyin "Sinov darsi"
    // oynasida xuddi shu ustoz "topilmadi" deb chiqardi.
    const employees = getItem(STORAGE_KEYS.hrEmployees, []);
    const emp = employees.find(e => e.id === id);
    const inferredType = emp?.role === 'yordamchi' ? 'yordamchi' : 'asosiy';
    // Asosiy ustozda til HR lavozim satirining o'zida ("ingliz-oqituvchi"/
    // "rus-oqituvchi"), yordamchi ustozda esa alohida "lang" maydonida
    // saqlanadi (filterTeachersByTypeAndSubject'dagi kabi) — faqat
    // rol bo'yicha aniqlash yordamchi ustozlar uchun doim 'english'ga
    // tushib qolardi, garchi ular rus tilida ishlasa ham. Endi barcha
    // qoidalar getEmployeeLangs'da; bir nechta yo'nalish bo'lsa — birinchisi.
    const inferredSubject = getEmployeeLangs(emp)[0];
    teachers.push({
        id,
        name: emp?.name || '',
        type: inferredType,
        subject: inferredSubject,
        phone: emp?.phone || '',
        login: emp?.login || '',
        ...fields
    });
    return setItem(STORAGE_KEYS.teachers, teachers);
}

function updateStudent(id, fields) {
    const students = getItem(STORAGE_KEYS.students, []);
    const idx = students.findIndex(s => s.id === id);
    if (idx >= 0) {
        students[idx] = { ...students[idx], ...fields };
        setItem(STORAGE_KEYS.students, students);
    }
}
