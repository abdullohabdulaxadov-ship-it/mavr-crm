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
        'sinov-darsida': 'tashrif', 'qaror-jarayonida': 'tashrif', 'tolov-kutilyapti': 'tashrif',
        'tolov-jarayonida': 'aylandi', 'tolov-yopildi': 'aylandi',
        'muvaffaqiyatsiz-sotuv': 'bekor', 'sifatsiz-lidlar': 'bekor',
    };

    const QUALITY_REASON = 'Sifatsiz lid';
    // Standart sabablar (Sozlamalarda o'zgartiriladi — json_data.leadCancelReasons)
    const DEFAULT_CANCEL_REASONS = [
        QUALITY_REASON, 'Qimmat', "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi',
        "Javob bermadi", 'Uzoq', 'Fikridan qaytdi',
    ];

    // Kurslar (Lidlar dropdown). value — leads.language; '' = Hammasi.
    const COURSES = [
        { id: '', label: 'Hammasi' },
        { id: 'english', label: 'Ingliz tili' },
        { id: 'german', label: 'Nemis tili' },
        { id: 'korean', label: 'Koreys tili' },
        { id: 'russian', label: 'Rus tili' },
        { id: 'math', label: 'Matematika' },
        { id: 'ielts', label: 'IELTS / CEFR' },
    ];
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
        STAGES, STAGE_IDS, CONVERTED, LABELS, STATUS_TO_STAGE, QUALITY_REASON,
        DEFAULT_CANCEL_REASONS, COURSES, DEFAULT_COURSE,
        stageOf, statusForStage, cancelReasonOf, lastCommentOf,
    };
});
