// Sotuv yo'nalishlarining nomlari — Telegram bot va boshqa server matnlari uchun.
// Kalitlar server/db.js → LEAD_LANGUAGES va js/storage.js → LEAD_LANG_META bilan bir xil.
const LEAD_LANG_LABELS = {
    english: 'Ingliz tili',
    russian: 'Rus tili',
    pmt: 'PMT',
    german: 'Nemis tili',
    korean: 'Koreys tili',
    math: 'Matematika',
    native: 'Ona tili',
    homework: 'Vazifaga yordam',
    programming: 'Dasturlash',
};

function leadLangLabel(lang) {
    return LEAD_LANG_LABELS[lang] || String(lang || '');
}

module.exports = { LEAD_LANG_LABELS, leadLangLabel };
