// Lid bosqichlari (Kanban ustunlari) — js/app.js dagi LEAD_COLUMN_SETS /
// normalizeLeadStatus bilan AYNAN bir xil bo'lishi shart. Bir nechta joyda
// (public sales API, CAPI.uz chiqish integratsiyasi) ishlatiladi, shuning
// uchun bitta umumiy joyga chiqarilgan.
//
// Sotuv bo'limi uchta yo'nalishdan iborat (leads.language):
//   • english — "🇬🇧 Ingliz tili"
//   • russian — "🇷🇺 Rus tili"   (hozircha Ingliz tili bilan bir xil bosqichlar)
//   • pmt     — "🎓 PMT" (Prezident maktabiga tayyorlov) — o'z voronkasi
// `id` bazadagi qiymat (leads.status) — o'zgartirilmaydi.

const LANGUAGE_STAGES = [
    { id: 'yangi-lidlar', label: 'Yangi lidlar' },
    { id: 'boglanishga-urinilmoqda', label: "Urinilmoqda" },
    { id: 'malumot-berildi', label: "Bog'lanildi" },
    { id: 'level-testga-yozildi', label: 'Tashrifga yozildi' },
    { id: 'kelmadi', label: 'Kelmadi' },
    { id: 'test-topshirdi', label: 'Test topshirdi' },
    { id: 'yonalish-tanlandi', label: "Yo'nalish tanlandi" },
    { id: 'sinov-darsida', label: 'Sinov darsida' },
    { id: 'qaror-jarayonida', label: 'Qaror jarayonida' },
    { id: 'keyin-oqimoqchi', label: "Keyin o'qimoqchi" },
    { id: 'tolov-jarayonida', label: "To'lov jarayonida" },
    { id: 'tolov-yopildi', label: "To'lov yopildi" },
    { id: 'muvaffaqiyatsiz-sotuv', label: 'Muvaffaqiyatsiz sotuv' },
    { id: 'sifatsiz-lidlar', label: 'Sifatsiz lid' },
];

// 4-vazifa: yangi yo'nalishlar ham Ingliz tili bilan bir xil bosqichlarda
const STAGE_SETS = {
    english: LANGUAGE_STAGES,
    russian: LANGUAGE_STAGES,
    german: LANGUAGE_STAGES,
    korean: LANGUAGE_STAGES,
    math: LANGUAGE_STAGES,
    native: LANGUAGE_STAGES,
    homework: LANGUAGE_STAGES,
    programming: LANGUAGE_STAGES,
    pmt: [
        { id: 'yangi-lidlar', label: 'Yangi lidlar' },
        { id: 'boglanishga-urinilmoqda', label: "Urinilmoqda" },
        { id: 'boglanildi', label: "Aloqa o'rnatildi / Saralandi" },
        { id: 'testga-yozildi', label: 'Testga yozildi' },
        { id: 'testga-kelmadi', label: 'Testga kelmadi' },
        { id: 'test-topshirdi', label: 'Test topshirdi' },
        { id: 'sinov-darsida', label: 'Sinov darsida' },
        { id: 'qaror-jarayonida', label: 'Qaror jarayonida' },
    { id: 'keyin-oqimoqchi', label: "Keyin o'qimoqchi" },
        { id: 'tolov-kutilyapti', label: "To'lov kutilyapti" },
        { id: 'tolov-jarayonida', label: "To'lov jarayonida" },
        { id: 'tolov-yopildi', label: "To'lov yopildi" },
        { id: 'muvaffaqiyatsiz-sotuv', label: 'Muvaffaqiyatsiz sotuv' },
        { id: 'sifatsiz-lidlar', label: 'Sifatsiz lid' },
    ],
};

const LANGS = Object.keys(STAGE_SETS);

// Voronkaga kirmaydigan (yakuniy salbiy) bosqichlar
const FUNNEL_EXCLUDED = new Set(['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar']);

// Barcha yo'nalishlardagi bosqichlar
const ALL_STAGES = (() => {
    const seen = new Map();
    for (const lang of LANGS) {
        for (const stage of STAGE_SETS[lang]) if (!seen.has(stage.id)) seen.set(stage.id, stage);
    }
    return [...seen.values()];
})();

const FUNNEL_STAGES = ALL_STAGES.filter(s => !FUNNEL_EXCLUDED.has(s.id));
const EXTRA_STAGES = ALL_STAGES.filter(s => FUNNEL_EXCLUDED.has(s.id));
const ALL_STAGE_IDS = new Set(ALL_STAGES.map(s => s.id));
const STAGE_LABEL_BY_ID = new Map(ALL_STAGES.map(s => [s.id, s.label]));

// Bir yo'nalishda bor bosqich boshqasida bo'lmasligi mumkin — lid ustunsiz
// qolib ketmasligi uchun eng yaqin bosqichga tushiriladi (js/app.js bilan bir xil).
const LANGUAGE_FALLBACK = {
    'boglanildi': 'malumot-berildi',
    'testga-yozildi': 'level-testga-yozildi',
    'testga-kelmadi': 'kelmadi',
    'tolov-kutilyapti': 'tolov-jarayonida',
};

const STAGE_FALLBACK = {
    english: LANGUAGE_FALLBACK,
    russian: LANGUAGE_FALLBACK,
    pmt: {
        'malumot-berildi': 'boglanildi',
        'level-testga-yozildi': 'testga-yozildi',
        'kelmadi': 'testga-kelmadi',
        'yonalish-tanlandi': 'sinov-darsida',
    },
};

function langKey(lang) {
    return LANGS.includes(lang) ? lang : 'english';
}

function getStages(lang) {
    return STAGE_SETS[langKey(lang)];
}

// `lang` berilsa — status shu yo'nalishning bosqichlariga moslanadi.
function normalizeLeadStatus(status, lang) {
    let id = status;
    if (!id || id === 'new' || id === 'organic' || id === 'target') id = 'yangi-lidlar';
    if (!ALL_STAGE_IDS.has(id)) id = 'yangi-lidlar';
    if (lang !== undefined) {
        const key = langKey(lang);
        if (!STAGE_SETS[key].some(s => s.id === id)) {
            id = STAGE_FALLBACK[key][id] || 'yangi-lidlar';
        }
    }
    return id;
}

module.exports = {
    STAGE_SETS, FUNNEL_STAGES, EXTRA_STAGES, ALL_STAGES, ALL_STAGE_IDS,
    STAGE_LABEL_BY_ID, getStages, normalizeLeadStatus,
};
