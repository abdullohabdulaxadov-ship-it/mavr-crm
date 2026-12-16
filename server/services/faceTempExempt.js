'use strict';
// Vaqtinchalik Face ID ozodligi (Abdulloh, 2026-12-16): Face ID'dan o'ta olmayotgan xodim belgilangan sanagacha
// Face ID qulfidan, kechikish va kelmagan kun jarimalaridan ozod. Muddati o'tgach o'zi bekor bo'ladi.
const LIST = [
    { name: /^\s*omina\b/i, until: '2026-12-23', note: 'Omina (sotuv) — Face ID o\'tmayapti, 1 hafta' },
];
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
function isTempExemptName(name, day = today()) {
    return LIST.some(x => x.name.test(String(name || '')) && day <= x.until);
}
module.exports = { isTempExemptName, LIST };
