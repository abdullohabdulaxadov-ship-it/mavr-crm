// HR xodim yozuvi (hrEmployees[], create-user employee) maydon turlari — QAT'IY: matn maydonlari faqat satr
// (yoki null/undefined), langs — satr yoki satrlar massivi. Obyekt/massiv/raqam kelsa ({"":"admin"}) Postgres uni
// JSON matn qilib yozadi va normName qavs/qo'shtirnoqni olib tashlab 'admin' ko'radi (maosh turi o'zgaradi) —
// shuning uchun bunday qiymat HAR QANDAY rol (admin ham) uchun qabul qilinmaydi.
'use strict';

const HR_TEXT_FIELDS = ['id', 'name', 'firstName', 'lastName', 'role', 'position', 'department', 'login', 'phone', 'email',
    'status', 'gender', 'birthDate', 'startDate', 'joinDate', 'cardNumber', 'passportSeries', 'pinfl', 'address', 'lang',
    'trialGroupLink', 'avatar', 'photo'];
// Yozuv maydoni → hr_employees ustuni (PATCH da noto'g'ri qiymat o'rniga eskisi olinadi)
const COL = {
    id: 'id', name: 'name', firstName: 'first_name', lastName: 'last_name', role: 'role', department: 'department',
    login: 'login', phone: 'phone', email: 'email', status: 'status', gender: 'gender', birthDate: 'birth_date',
    startDate: 'start_date', joinDate: 'join_date', cardNumber: 'card_number', passportSeries: 'passport_series',
    pinfl: 'pinfl', address: 'address', lang: 'lang', trialGroupLink: 'trial_group_link', avatar: 'avatar',
};

const isText = v => v === undefined || v === null || typeof v === 'string';
const isLangs = v => v === undefined || v === null || typeof v === 'string' || (Array.isArray(v) && v.every(x => typeof x === 'string'));
// id: satr; eski klientlar raqamli id yuborishi mumkin — chekli butun son satrga aylantiriladi (tur aralashmaydi)
const normId = v => typeof v === 'string' ? v : (typeof v === 'number' && Number.isSafeInteger(v) ? String(v) : null);

// Yozuvdagi turi noto'g'ri maydonlar ro'yxati (id alohida tekshiriladi)
function badFields(e) {
    const bad = HR_TEXT_FIELDS.filter(k => k !== 'id' && !isText(e[k]));
    if (!isLangs(e.langs)) bad.push('langs');
    return bad;
}

function typeError(message) { return Object.assign(new Error(message), { status: 400, code: 'HR_BAD_TYPE' }); }

// PATCH /api/state hrEmployees: yozuv obyekt bo'lmasa yoki id satr bo'lmasa — 400 (yozuvni aniqlab bo'lmaydi;
// oddiy klient buni hech qachon yubormaydi). Boshqa maydon turi noto'g'ri bo'lsa — shu yozuv uchun bazadagi eski
// qiymat (yangi yozuvda bo'sh) saqlanadi va warning qaytadi; yangi yozuvning ismi noto'g'ri bo'lsa — yozuv qo'shilmaydi.
function sanitizeHrEmployeesPatch(employees, prevRows) {
    const warnings = [];
    if (!Array.isArray(employees)) return { employees, warnings };
    const prevById = new Map((prevRows || []).map(r => [String(r.id), r]));
    const out = [];
    for (const e of employees) {
        if (!e || typeof e !== 'object' || Array.isArray(e)) throw typeError("Xodim yozuvi noto'g'ri (obyekt emas)");
        const id = normId(e.id);
        if (id === null || !id.trim()) throw typeError("Xodim ID noto'g'ri (satr bo'lishi kerak)");
        const bad = badFields(e);
        if (!bad.length) { out.push(id === e.id ? e : { ...e, id }); continue; }
        const prev = prevById.get(id);
        if (!prev && bad.includes('name')) { warnings.push(`«${id}» — noto'g'ri turdagi ism, yozuv qo'shilmadi`); continue; }
        const next = { ...e, id };
        for (const k of bad) {
            if (k === 'langs') next.langs = prev ? String(prev.langs || '').split(',').filter(Boolean) : undefined;
            else if (COL[k]) next[k] = prev ? (prev[COL[k]] ?? '') : '';
            else delete next[k];
        }
        warnings.push(`«${prev?.name || id}» — noto'g'ri turdagi maydon(lar) (${bad.join(', ')}) e'tiborsiz qoldirildi`);
        out.push(next);
    }
    return { employees: out, warnings };
}

// Oxirgi himoya (saveHrEmployeesData / createHrUserAccount): satr bo'lmagan qiymat bazaga hech qachon yozilmaydi
function assertHrEmployeeTypes(e) {
    if (!e || typeof e !== 'object' || Array.isArray(e) || typeof e.id !== 'string' || badFields(e).length)
        throw typeError("Xodim ma'lumotlari noto'g'ri turda");
}

module.exports = { HR_TEXT_FIELDS, isText, isLangs, normId, badFields, sanitizeHrEmployeesPatch, assertHrEmployeeTypes, typeError };
