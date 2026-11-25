// 11-vazifa: "PMT guruhlari" (json_data → pmtGroups) — saqlashdan oldingi normalizator.
// Faqat admin / ROP / boshliq yozadi (server/routes/state.js → PATCH allowed ro'yxati);
// o'qish GET /api/state orqali barcha CRM rollariga boradi — sotuv menejeri PMT lidini
// "Sinov darsida" ustuniga o'tkazishda guruh tanlaydi (getStateForUser uni kesmaydi).
//
// Saqlanadigan shakl — massiv (ko'pi bilan 50 ta, `number` bo'yicha tartiblangan):
//   { number: 1..50, days: 'toq' | 'juft' | '', timeStart: 'HH:MM' | '', timeEnd: 'HH:MM' | '',
//     englishTeacherId: '', mathTeacherId: '', updatedAt: '', updatedBy: '' }
//  - number: butun son 1–50 (raqamli satr ham qabul qilinadi), noto'g'ri bo'lsa yozuv
//    tashlanadi; bir raqam takrorlansa OXIRGISI qoladi (eng so'nggi tahrir)
//  - days: faqat 'toq' (Dushanba/Chorshanba/Juma) yoki 'juft' (Seshanba/Payshanba/Shanba)
//  - timeStart / timeEnd: 'HH:MM' (00:00–23:59; brauzer soniya qo'shsa kesiladi), aks holda '';
//    tugash vaqti boshlanishdan keyin bo'lmasa timeEnd bo'shatiladi (guruh to'liq bo'lmay qoladi)
//  - matn maydonlari trim qilinadi, uzunligi cheklanadi; noma'lum maydonlar tashlanadi
// Massiv bo'lmagan qiymat rad etiladi — buzilgan so'rov barcha guruhlarni o'chirib yubormasin.
// js/app.js dagi PMT guruhi yordamchilari bilan bir xil qoidalar.
const PMT_GROUP_MIN = 1;
const PMT_GROUP_MAX = 50;
const PMT_GROUP_DAYS = ['toq', 'juft'];
const PMT_GROUP_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

function cleanText(value, max) {
    if (value === null || value === undefined || typeof value === 'object') return '';
    return String(value).trim().slice(0, max);
}

function normalizePmtGroupNumber(value) {
    let num = NaN;
    if (typeof value === 'number') num = value;
    else if (typeof value === 'string' && /^\d{1,2}$/.test(value.trim())) num = Number(value.trim());
    return Number.isInteger(num) && num >= PMT_GROUP_MIN && num <= PMT_GROUP_MAX ? num : null;
}

function normalizePmtGroupTime(value) {
    const match = /^(\d{2}:\d{2})(:\d{2})?$/.exec(cleanText(value, 16));
    return match && PMT_GROUP_TIME_RE.test(match[1]) ? match[1] : '';
}

function normalizePmtGroup(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const number = normalizePmtGroupNumber(raw.number);
    if (number === null) return null;
    const days = cleanText(raw.days, 10);
    const timeStart = normalizePmtGroupTime(raw.timeStart);
    let timeEnd = normalizePmtGroupTime(raw.timeEnd);
    if (timeStart && timeEnd && timeEnd <= timeStart) timeEnd = '';
    return {
        number,
        days: PMT_GROUP_DAYS.includes(days) ? days : '',
        timeStart,
        timeEnd,
        englishTeacherId: cleanText(raw.englishTeacherId, 100),
        mathTeacherId: cleanText(raw.mathTeacherId, 100),
        updatedAt: cleanText(raw.updatedAt, 40),
        updatedBy: cleanText(raw.updatedBy, 120),
    };
}

function normalizePmtGroups(input) {
    if (!Array.isArray(input)) throw new Error("PMT guruhlari ro'yxati noto'g'ri formatda");
    const byNumber = new Map();
    for (const raw of input) {
        const group = normalizePmtGroup(raw);
        if (group) byNumber.set(group.number, group);
    }
    return [...byNumber.values()].sort((a, b) => a.number - b.number);
}

// 24-vazifa: "Ingliz tili guruhlari" (json_data → englishGroups) — A1 … A50. Raqam (1–50),
// dars kunlari va vaqt qoidalari PMT guruhlari bilan aynan bir xil; ustoz bitta:
//   { number: 1..50, days: 'toq' | 'juft' | '', timeStart: 'HH:MM' | '', timeEnd: 'HH:MM' | '',
//     teacherId: '', updatedAt: '', updatedBy: '' }
// Yozish huquqi ham bir xil (admin / ROP / boshliq), o'qish — barcha CRM rollariga.
function normalizeEnglishGroup(raw) {
    const base = normalizePmtGroup(raw);
    if (!base) return null;
    return {
        number: base.number,
        days: base.days,
        timeStart: base.timeStart,
        timeEnd: base.timeEnd,
        teacherId: cleanText(raw.teacherId, 100),
        updatedAt: base.updatedAt,
        updatedBy: base.updatedBy,
    };
}

function normalizeEnglishGroups(input) {
    if (!Array.isArray(input)) throw new Error("Ingliz tili guruhlari ro'yxati noto'g'ri formatda");
    const byNumber = new Map();
    for (const raw of input) {
        const group = normalizeEnglishGroup(raw);
        if (group) byNumber.set(group.number, group);
    }
    return [...byNumber.values()].sort((a, b) => a.number - b.number);
}

// 4-vazifa: boshqa yo'nalishlar guruhlari (json_data → langGroups) — har biri Ingliz tili
// guruhlari bilan bir xil shaklda: { russian: [...], german: [...], ... }. Ingliz tili o'zi
// englishGroups da qoladi, PMT — pmtGroups da. Noma'lum kalitlar tashlanadi.
const LANG_GROUP_KEYS = ['russian', 'german', 'korean', 'math', 'native', 'homework', 'programming'];

function normalizeLangGroups(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new Error("Yo'nalish guruhlari noto'g'ri formatda");
    }
    const out = {};
    for (const key of LANG_GROUP_KEYS) {
        if (input[key] === undefined) continue;
        out[key] = normalizeEnglishGroups(input[key]);
    }
    return out;
}

module.exports = {
    LANG_GROUP_KEYS,
    normalizeLangGroups,
    PMT_GROUP_MIN,
    PMT_GROUP_MAX,
    PMT_GROUP_DAYS,
    normalizePmtGroupNumber,
    normalizePmtGroupTime,
    normalizePmtGroup,
    normalizePmtGroups,
    normalizeEnglishGroup,
    normalizeEnglishGroups,
};
