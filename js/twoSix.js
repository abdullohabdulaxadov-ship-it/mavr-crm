// Mavr 2+6 dasturi va Kitoblar — yagona model (server, desktop CRM va Jamoa App).
// 2+6 ishtirokchisi — mavjud lid (leads, language='english', extra.program). Import (server/services/
// importTwoSix.js) yozgan maydonlar o'zgartirilmaydi: program, twoSixStatus (jadvaldagi matn),
// twoSixConfirmedAt. Yangi kanonik bosqich extra.twoSixStage da saqlanadi; bo'lmasa twoSixStatus'dan olinadi.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_TWOSIX = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    const CATEGORIES = [
        { id: '', label: 'Hammasi' },
        { id: '2+6', label: '2+6 dasturi' },
        { id: 'kasblar', label: 'Kelajak kasblari' },
        { id: 'ilm-fan', label: 'Ilm-fan' },
        { id: 'naqd', label: "Naqd to'lov" },
    ];
    const CATEGORY_IDS = CATEGORIES.filter(c => c.id).map(c => c.id);

    const STAGES = [
        { id: 'kutilmoqda', label: "Ro'yxatdan o'tish kutilmoqda", short: "Ro'yxatdan o'tish kk" },
        { id: 'otdi', label: "Ro'yxatdan o'tdi", short: "Ro'yxatdan o'tdi" },
        { id: 'tasdiqlandi', label: 'Tasdiqlandi', short: 'Tasdiqlandi' },
        { id: 'tolov', label: "To'lov qildi", short: "To'lov qildi" },
        { id: 'bekor', label: 'Bekor qildi', short: 'Bekor qildi' },
    ];
    const STAGE_IDS = STAGES.map(s => s.id);
    const STAGE_LABEL = Object.fromEntries(STAGES.map(s => [s.id, s.label]));

    // Google jadvalidagi (import) holat matni → bosqich
    const SHEET_STATUS_TO_STAGE = {
        "Ro'yxatdan o'tish kk": 'kutilmoqda',
        "Ro'yxatdan o'tdi": 'otdi',
        'Tasdiqlandi': 'tasdiqlandi',
        'Atkaz qildi': 'bekor',
        'Bekor qildi': 'bekor',
        'K-Kasblar': 'bekor',
    };

    // Lid toifasi: import «K-Kasblar» deb belgilaganlar — Kelajak kasblari
    function categoryOf(lead) {
        const l = lead || {};
        if (CATEGORY_IDS.includes(l.twoSixCategory)) return l.twoSixCategory;
        if (l.twoSixStatus === 'K-Kasblar') return 'kasblar';
        if (l.program === '2+6') return '2+6';
        // 2026-12-07: «Yo'nalish tanlandi»da tanlangan yo'nalish — lid avtomatik o'sha toifaga tushadi
        const DIR = { '2+6 loyihasi': '2+6', 'Kelajak kasblari': 'kasblar', 'Ilm-fan': 'ilm-fan', "Naqd to'lovchi": 'naqd' };
        const d = DIR[String(l.englishDirection?.direction || '')];
        if (d) return d;
        return '';
    }
    const isParticipant = lead => Boolean(categoryOf(lead));

    function stageOf(lead) {
        const l = lead || {};
        if ((typeof l.activeStudentId === 'string' && l.activeStudentId) || ['tolov-jarayonida', 'tolov-yopildi'].includes(l.status)) return 'tolov';
        if (STAGE_IDS.includes(l.twoSixStage)) return l.twoSixStage;
        if (SHEET_STATUS_TO_STAGE[l.twoSixStatus]) return SHEET_STATUS_TO_STAGE[l.twoSixStatus];
        if (['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'].includes(l.status)) return 'bekor';
        return 'kutilmoqda';
    }

    // ── Face ID subsidiya ──────────────────────────────────────────────────
    const PRICE = 660000;
    const LEGACY_PRICE = 612000; // 26 eski o'quvchi
    const RISK_THRESHOLD = 0.7;

    // subsidiya (oy) = narx × Face ID darslar / oydagi darslar (kalendardan)
    function monthSubsidy({ price, faceLessons, monthLessons, blocked }) {
        if (blocked) return 0;
        if (!monthLessons || faceLessons == null) return null;
        return Math.round(price * Math.min(faceLessons, monthLessons) / monthLessons);
    }
    // 1–2-oy Face ID davomati < 70% → 3-oydan boshlab subsidiya 0
    function blockedFromMonth3(firstTwo) {
        const lessons = firstTwo.reduce((a, m) => a + (m.monthLessons || 0), 0);
        if (!lessons) return null; // ma'lumot yo'q
        const face = firstTwo.reduce((a, m) => a + (m.faceLessons || 0), 0);
        return face / lessons < RISK_THRESHOLD;
    }

    // ── Kitoblar ───────────────────────────────────────────────────────────
    const BOOK_PRICE = 40000;
    const BOOK_PARTS = [
        { id: 'p1', label: 'A1 · Part 1', level: 'A1' },
        { id: 'p2', label: 'A2 · Part 2', level: 'A2' },
        { id: 'p3', label: 'A2 · Part 3', level: 'A2' },
        { id: 'p4', label: 'B1 · Part 4', level: 'B1' },
    ];
    // Oqim: menejerda → topshirildi (qabulxonaga) → qabul (kassa + chek) → berildi; «Mos emas» → menejerda
    const BOOK_STATES = {
        menejerda: 'Menejerda', topshirildi: 'Qabulxona tasdig\'i kutilmoqda', qabul: 'Qabulxonada ✓', berildi: 'Kitob berildi',
    };
    const BOOK_HOLD_DAYS = 3;

    const CERT_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

    return {
        CATEGORIES, CATEGORY_IDS, STAGES, STAGE_IDS, STAGE_LABEL, SHEET_STATUS_TO_STAGE,
        categoryOf, isParticipant, stageOf,
        PRICE, LEGACY_PRICE, RISK_THRESHOLD, monthSubsidy, blockedFromMonth3,
        BOOK_PRICE, BOOK_PARTS, BOOK_STATES, BOOK_HOLD_DAYS, CERT_LEVELS,
    };
});
