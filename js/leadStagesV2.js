// Lidlar V2 — yagona bosqich modeli (server, desktop CRM va Jamoa App bitta fayldan foydalanadi).
//
// Yangi bosqichlar: Yangi → Urinilmoqda → Tashrifga yozildi, hamda Bekor (sabab majburiy).
// To'lov qilgan lid bosqich emas — «O'quvchiga aylantirish» amali (natija: `aylandi`).
//
// Bazadagi leads.status ESKI qiymatlari o'zgartirilmaydi (kassa/maosh/CAPI shu qiymatlarga
// tayanadi). Yangi bosqich eski status'dan hisoblanadi (STATUS_TO_STAGE) va leads.stage
// ustunida saqlanadi (Postgres trigger — server/db.js). Yangi UI bosqichni o'zgartirganda
// statusga shu bosqichning "saqlash qiymati" yoziladi (STAGE_TO_STATUS).
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_LEAD_STAGES = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const STAGES = [
        { id: 'yangi', label: 'Yangi' },
        { id: 'urinilmoqda', label: 'Urinilmoqda' },
        { id: 'tashrif', label: 'Tashrifga yozildi' },
        { id: 'bekor', label: 'Bekor' },
    ];
    const CONVERTED = { id: 'aylandi', label: "O'quvchiga aylandi" };
    const STAGE_IDS = STAGES.map(s => s.id);
    const LABELS = Object.fromEntries([...STAGES, CONVERTED].map(s => [s.id, s.label]));

    // Eski bosqich → yangi bosqich (hech qaysi eski qiymat o'chirilmaydi, faqat map qilinadi)
    const STATUS_TO_STAGE = {
        'new': 'yangi', 'organic': 'yangi', 'target': 'yangi', 'yangi-lidlar': 'yangi',
        'boglanishga-urinilmoqda': 'urinilmoqda', 'malumot-berildi': 'urinilmoqda', 'boglanildi': 'urinilmoqda',
        'level-testga-yozildi': 'tashrif', 'testga-yozildi': 'tashrif', 'kelmadi': 'tashrif',
        'testga-kelmadi': 'tashrif', 'test-topshirdi': 'tashrif', 'yonalish-tanlandi': 'tashrif',
        'sinov-darsida': 'tashrif', 'qaror-jarayonida': 'tashrif', 'keyin-oqimoqchi': 'tashrif', 'tolov-kutilyapti': 'tashrif',
        'tolov-jarayonida': 'aylandi', 'tolov-yopildi': 'aylandi',
        'muvaffaqiyatsiz-sotuv': 'bekor', 'sifatsiz-lidlar': 'bekor',
    };

    const QUALITY_REASON = 'Sifatsiz lid';
    // «Keyin o'qimoqchi» (Abdulloh, 2026-12-21): kamida 15 kundan keyin boshlamoqchi — sana va sabab majburiy
    const LATER_STATUS = 'keyin-oqimoqchi';
    const LATER_MIN_DAYS = 10;
    const LATER_REASONS = ["Hozir pul yo'q — keyinroq to'laydi", 'Maktab / imtihonlar tugashini kutyapti', "Ta'tildan / safardan keyin", 'Yangi oydan / yangi yildan boshlaydi',
        "Ota-onasi bilan maslahatlashib, keyinroq", "Hozir boshqa kursda o'qiyapti", "Vaqti to'g'ri kelmayapti — keyinroq bo'shaydi", "Kasal / sog'lig'i tiklanishini kutyapti", 'Guruh ochilishini kutyapti'];
    // Standart sabablar (Sozlamalarda o'zgartiriladi — json_data.leadCancelReasons)
    const DEFAULT_CANCEL_REASONS = [
        QUALITY_REASON, 'Qimmat', "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi',
        "Javob bermadi", 'Uzoq', 'Fikridan qaytdi',
    ];

    // Kurslar (Lidlar dropdown). value — leads.language; '' = Hammasi. Server bilan bir xil:
    // server/db.js → LEAD_LANGUAGES (barcha 9 yo'nalish, PMT ham).
    const COURSES = [
        { id: '', label: 'Hammasi' },
        { id: 'english', label: 'Ingliz tili' },
        { id: 'pmt', label: 'PMT' },
        { id: 'russian', label: 'Rus tili' },
        { id: 'german', label: 'Nemis tili' },
        { id: 'korean', label: 'Koreys tili' },
        { id: 'math', label: 'Matematika' },
        { id: 'native', label: 'Ona tili' },
        { id: 'homework', label: 'Vazifaga yordam' },
        { id: 'programming', label: 'Dasturlash' },
    ];

    // ── Kanban ustunlari = eski CRM bosqichlari (leads.status), har kurs uchun o'z ro'yxati va tartibi ──
    // Manba: js/app.js → LEAD_COLUMN_SETS (eski voronka). PMT'dan boshqa kurslar Ingliz tili ro'yxatida.
    const STATUS_LABELS = {
        'yangi-lidlar': 'Yangi lidlar', 'boglanishga-urinilmoqda': "Urinilmoqda",
        'malumot-berildi': "Bog'lanildi", 'boglanildi': "Aloqa o'rnatildi / Saralandi",
        'level-testga-yozildi': 'Tashrifga yozildi', 'testga-yozildi': 'Testga yozildi',
        'kelmadi': 'Tashrif · kelmadi', 'testga-kelmadi': 'Testga kelmadi', 'test-topshirdi': 'Test topshirdi',
        'yonalish-tanlandi': 'Tashrif · keldi', 'sinov-darsida': 'Darsga yozildi', 'qaror-jarayonida': "Qarorda · o'ylayapti", 'keyin-oqimoqchi': "Keyin o'qimoqchi",
        'tolov-kutilyapti': "To'lov kutilyapti", 'tolov-jarayonida': "Faollashtirish · to'lov", 'tolov-yopildi': "To'lov yopildi",
        'muvaffaqiyatsiz-sotuv': 'Muvaffaqiyatsiz sotuv', 'sifatsiz-lidlar': 'Sifatsiz lid',
    };
    const STATUS_COLORS = {
        'yangi-lidlar': '#27519F', 'boglanishga-urinilmoqda': '#3568C4', 'malumot-berildi': '#4F46E5', 'boglanildi': '#0891B2',
        'level-testga-yozildi': '#0891B2', 'testga-yozildi': '#0891B2', 'kelmadi': '#E11D48', 'testga-kelmadi': '#E11D48',
        'test-topshirdi': '#0D9488', 'yonalish-tanlandi': '#3568C4', 'sinov-darsida': '#16A34A', 'qaror-jarayonida': '#EA580C', 'keyin-oqimoqchi': '#7C3AED',
        'tolov-kutilyapti': '#F59E0B', 'tolov-jarayonida': '#D97706', 'tolov-yopildi': '#059669',
        'muvaffaqiyatsiz-sotuv': '#DC2626', 'sifatsiz-lidlar': '#64748B', boshqa: '#7C3AED',
    };
    const ENGLISH_FLOW = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'malumot-berildi', 'level-testga-yozildi', 'kelmadi',
        'test-topshirdi', 'yonalish-tanlandi', 'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi', 'tolov-jarayonida', 'tolov-yopildi',
        'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    const PMT_FLOW = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'boglanildi', 'testga-yozildi', 'testga-kelmadi',
        'test-topshirdi', 'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi', 'tolov-kutilyapti', 'tolov-jarayonida', 'tolov-yopildi',
        'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    // «Hammasi»: barcha kurslar bosqichlari bitta voronka tartibida
    const ALL_FLOW = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'malumot-berildi', 'boglanildi', 'level-testga-yozildi', 'testga-yozildi',
        'kelmadi', 'testga-kelmadi', 'test-topshirdi', 'yonalish-tanlandi', 'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi',
        'tolov-kutilyapti', 'tolov-jarayonida', 'tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    const OTHER_COLUMN = 'boshqa';
    // Eski/bo'sh qiymatlar eski CRM'dagidek «Yangi lidlar»ga (normalizeLeadStatus)
    const NEW_ALIASES = ['', 'new', 'organic', 'target'];
    const CANCEL_STATUSES = ['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    // To'lov bosqichlari — faqat to'lov oynasi (desktop eski oqimi) orqali; Jamoa'dan to'g'ridan-to'g'ri emas
    const PAYMENT_STATUSES = ['tolov-kutilyapti', 'tolov-jarayonida', 'tolov-yopildi'];
    // Bosqich tanlash ro'yxati (v4, 2026-12-15): telefon va kompyuterda bir xil; test bosqichi (ingliz) yo'q
    const PICK_LABELS = { 'boglanishga-urinilmoqda': 'Urinilmoqda · telefonni olmadi', 'malumot-berildi': 'Urinilmoqda · telefonni oldi', 'boglanildi': 'Urinilmoqda · telefonni oldi' };
    const PICK_EN = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'malumot-berildi', 'level-testga-yozildi', 'yonalish-tanlandi', 'kelmadi',
        'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi', 'tolov-jarayonida', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    const PICK_PMT = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'boglanildi', 'testga-yozildi', 'test-topshirdi', 'testga-kelmadi',
        'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi', 'tolov-jarayonida', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    function pickFlow(course) { return course === 'pmt' ? PICK_PMT : PICK_EN; }
    function pickLabel(id) { return PICK_LABELS[id] || STATUS_LABELS[id] || id; }
    function statusFlow(course) {
        if (!course) return ALL_FLOW;
        return course === 'pmt' ? PMT_FLOW : ENGLISH_FLOW;
    }
    // Ustunlar ro'yxati: kursning bosqichlari + oxirida «Boshqa» (noma'lum status — lid yashirin qolmaydi)
    function statusColumns(course) {
        return [...statusFlow(course).map(id => ({ id, label: STATUS_LABELS[id] })), { id: OTHER_COLUMN, label: 'Boshqa' }];
    }
    // Lid qaysi ustunda: status kursda bo'lsa — o'zi; bo'sh/new/organic/target — «Yangi lidlar»; aks holda «Boshqa»
    function statusColumnOf(status, course) {
        const st = String(status ?? '');
        const flow = statusFlow(course);
        if (flow.includes(st)) return st;
        if (NEW_ALIASES.includes(st)) return 'yangi-lidlar';
        return OTHER_COLUMN;
    }
    const DEFAULT_COURSE = 'english';

    function stageOf(lead) {
        const l = lead || {};
        if (typeof l.activeStudentId === 'string' && l.activeStudentId) return 'aylandi';
        return STATUS_TO_STAGE[String(l.status || '')] || 'yangi';
    }

    // Yangi bosqich → bazaga yoziladigan status (eski kod va hisobotlar tushunadigan qiymat)
    function statusForStage(stage, lang, reason) {
        if (stage === 'yangi') return 'yangi-lidlar';
        if (stage === 'urinilmoqda') return 'boglanishga-urinilmoqda';
        if (stage === 'tashrif') return lang === 'pmt' ? 'testga-yozildi' : 'level-testga-yozildi';
        if (stage === 'bekor') return reason === QUALITY_REASON ? 'sifatsiz-lidlar' : 'muvaffaqiyatsiz-sotuv';
        return null;
    }

    function cancelReasonOf(lead) {
        const l = lead || {};
        const pick = v => {
            if (typeof v === 'string' && v.trim()) return v.trim();
            if (v && typeof v === 'object') {
                const t = v.label || v.reason || v.name;
                if (typeof t === 'string' && t.trim()) return t.trim();
            }
            return '';
        };
        const direct = pick(l.cancelReason) || pick(l.failedSaleReason) || pick(l.failedReason)
            || pick(l.muvaffaqiyatsizReason) || pick(l.sifatsizReason) || pick(l.unqualifiedReason) || pick(l.lowQualityReason);
        if (direct) return direct;
        if (l.status === 'sifatsiz-lidlar') return QUALITY_REASON;
        const comments = Array.isArray(l.comments) ? l.comments : [];
        for (let i = comments.length - 1; i >= 0; i--) {
            const c = comments[i];
            if (c && (c.type === 'failed-sale' || c.type === 'sifatsiz-lid')) {
                const r = pick(c.reason) || String(c.text || '').replace(/^Muvaffaqiyatsiz sotuv\s*:\s*/i, '').trim();
                if (r) return r;
            }
        }
        return '';
    }

    function lastCommentOf(lead) {
        const comments = Array.isArray(lead?.comments) ? lead.comments : [];
        for (let i = comments.length - 1; i >= 0; i--) {
            const t = String(comments[i]?.text || '').trim();
            if (t) return t;
        }
        return '';
    }

    return {
        STAGES, STAGE_IDS, CONVERTED, LABELS, STATUS_TO_STAGE, QUALITY_REASON, LATER_STATUS, LATER_MIN_DAYS, LATER_REASONS,
        DEFAULT_CANCEL_REASONS, COURSES, DEFAULT_COURSE,
        STATUS_LABELS, STATUS_COLORS, OTHER_COLUMN, NEW_ALIASES, CANCEL_STATUSES, PAYMENT_STATUSES,
        statusFlow, statusColumns, statusColumnOf, pickFlow, pickLabel,
        stageOf, statusForStage, cancelReasonOf, lastCommentOf,
    };
});
