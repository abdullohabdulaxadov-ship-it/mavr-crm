'use strict';
// Vaqtinchalik Face ID ozodligi (Abdulloh, 2026-12-16): Face ID'dan o'ta olmayotgan xodim belgilangan sanagacha
// Face ID qulfidan, kechikish va kelmagan kun jarimalaridan ozod. Muddati o'tgach o'zi bekor bo'ladi.
const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
const LIST = [
    { name: /^\s*omina\b/i, until: '2026-12-23', note: 'Omina (sotuv) — Face ID o\'tmayapti, 1 hafta' },
    { name: /^\s*muhammad\s+abdullayev\b/i, until: '2026-12-26', note: 'Muhammad (sotuv, yangi) — birinchi kunlari Face ID ishlamadi' },
];
// Yengil rejim (Abdulloh, 2026-12-25): Keldim/Ketdim rasm bilan bosiladi, lekin lokatsiya kelmasa yoki yuz tanilmasa ham
// QABUL QILINADI (izohda sababi yoziladi). Aniq GPS binodan tashqarini ko'rsatsa — baribir rad.
const EASY = [
    { employeeId: 'hr1798115831179', until: '2027-01-31', note: 'Muhammad Abdullayev — iPhone lokatsiya bermayapti' },
];
const isEasyFace = (employeeId, day = today()) => EASY.some(x => x.employeeId === String(employeeId || '') && day <= x.until);
function isTempExemptName(name, day = today()) {
    return LIST.some(x => x.name.test(String(name || '')) && day <= x.until);
}
module.exports = { isTempExemptName, isEasyFace, LIST, EASY };
