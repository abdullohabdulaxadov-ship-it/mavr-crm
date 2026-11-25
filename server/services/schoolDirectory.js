// 6-vazifa: Sotuv bo'limi «Maktablar» moduli — maktablar katalogi (json_data.schoolDirectory).
// Tuzilma: { schools: { "<tuman>|<maktab>": yozuv } }. Maktab kaliti lidning pmtInfo'si bilan bir xil:
// raqamli maktab — "12", xususiy maktab — "xususiy:<nomi>". Katalogda faqat qo'lda kiritilgan narsalar
// saqlanadi (ma'muriyat kontaktlari, hamkorlik holati, sinflar va sinf rahbarlari, qo'shilgan maktablar);
// lidlar statistikasi klientda lidlarning o'zidan jonli hisoblanadi.
// Har bir o'zgarish bitta maktab yozuviga tegadi va `FOR UPDATE` bilan tranzaksiyada bajariladi —
// ikki xodim bir vaqtda turli maktabni tahrirlasa ham bir-birining o'zgarishini bosib ketmaydi.

const { pool } = require('../db');

// Klientdagi PMT_INFO_OPTIONS.regions bilan bir xil (rollar/maktablar sinovi tekshiradi)
const SCHOOL_REGIONS = [
    'Andijon shahri', 'Xonobod shahri', 'Andijon tumani', 'Asaka tumani', 'Baliqchi tumani', 'Boʻston tumani',
    'Buloqboshi tumani', 'Izboskan tumani', 'Jalolquduq tumani', 'Marhamat tumani', 'Oltinkoʻl tumani',
    'Paxtaobod tumani', 'Qoʻrgʻontepa tumani', 'Shahrixon tumani', 'Ulugʻnor tumani', 'Xoʻjaobod tumani',
];
const SCHOOL_PARTNER_STATUSES = ['none', 'met', 'presentation', 'active'];
// Klientdagi PMT_INFO_OPTIONS.classNames (Ma'lum emas'siz) bilan bir xil
const SCHOOL_CLASS_LETTERS = [
    'A', 'B', 'D', 'E', 'F', 'G', 'H', 'I', 'J', 'K', 'L', 'M', 'N', 'O', 'P', 'Q',
    'R', 'S', 'T', 'U', 'V', 'X', 'Y', 'Z',
];
const SCHOOL_DEFAULT_COUNT = 80;          // har tumanda 1–80 raqamli maktablar ro'yxatda doim bor
const SCHOOL_NUMBER_MAX = 999;
const SCHOOL_PRIVATE_PREFIX = 'xususiy:';
const SCHOOL_MAX_RECORDS = 3000;
const SCHOOL_CLASS_SIZE_MAX = 60;
const KEY = 'schoolDirectory';

const text = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
// Telefon: raqamlar, +, bo'sh joy, qavs va chiziqcha; 25 belgigacha
const phone = value => String(value ?? '').replace(/[^\d+\-() ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 25);

function schoolKey(region, school) {
    return `${region}|${school}`;
}

// "<tuman>|12" yoki "<tuman>|xususiy:Nomi" → { region, school } | null
function parseSchoolKey(key) {
    const raw = String(key ?? '');
    const sep = raw.indexOf('|');
    if (sep < 0) return null;
    const region = raw.slice(0, sep);
    const school = raw.slice(sep + 1);
    if (!SCHOOL_REGIONS.includes(region)) return null;
    if (/^\d{1,3}$/.test(school)) {
        const n = Number(school);
        return n >= 1 && n <= SCHOOL_NUMBER_MAX && String(n) === school ? { region, school } : null;
    }
    if (school.startsWith(SCHOOL_PRIVATE_PREFIX)) {
        const name = text(school.slice(SCHOOL_PRIVATE_PREFIX.length), 120);
        return name && `${SCHOOL_PRIVATE_PREFIX}${name}` === school ? { region, school } : null;
    }
    return null;
}

function classKey(grade, letter) {
    return `${grade}-${letter}`;
}

function normalizeClassLetter(value) {
    const letter = String(value ?? '').normalize('NFC').trim().toUpperCase();
    return /^\p{L}{1,3}$/u.test(letter) ? letter : '';
}

function normalizeClass(input) {
    const src = input && typeof input === 'object' ? input : {};
    const grade = Number(src.grade);
    const letter = normalizeClassLetter(src.letter);
    if (!Number.isInteger(grade) || grade < 1 || grade > 11 || !letter) return null;
    const sizeRaw = src.size === '' || src.size === null || src.size === undefined ? null : Number(src.size);
    const size = Number.isFinite(sizeRaw) ? Math.min(SCHOOL_CLASS_SIZE_MAX, Math.max(0, Math.round(sizeRaw))) : null;
    return {
        grade, letter,
        teacherName: text(src.teacherName, 120),
        teacherPhone: phone(src.teacherPhone),
        size: size && size > 0 ? size : null,
    };
}

function normalizePerson(input, withSecondPhone = false, withTitle = false) {
    const src = input && typeof input === 'object' ? input : {};
    const person = { name: text(src.name, 120), phone: phone(src.phone ?? src.phone1) };
    if (withSecondPhone) person.phone2 = phone(src.phone2);
    if (withTitle) person.title = text(src.title, 80);
    return person;
}

// Bitta maktab yozuvi — noma'lum maydonlar tashlab yuboriladi, uzunliklar cheklanadi
function normalizeSchoolRecord(input, key) {
    const parsed = parseSchoolKey(key);
    if (!parsed) return null;
    const src = input && typeof input === 'object' ? input : {};
    const classes = {};
    const rawClasses = src.classes && typeof src.classes === 'object' ? src.classes : {};
    for (const value of Object.values(rawClasses)) {
        const cls = normalizeClass(value);
        if (cls) classes[classKey(cls.grade, cls.letter)] = cls;
    }
    return {
        region: parsed.region,
        school: parsed.school,
        name: text(src.name, 120),
        custom: Boolean(src.custom),
        director: normalizePerson(src.director, true),
        deputy: normalizePerson(src.deputy),
        extra: normalizePerson(src.extra, false, true),
        partnerStatus: SCHOOL_PARTNER_STATUSES.includes(src.partnerStatus) ? src.partnerStatus : 'none',
        note: text(src.note, 500),
        classes,
        updatedAt: text(src.updatedAt, 40),
        updatedBy: text(src.updatedBy, 120),
    };
}

function normalizeSchoolDirectory(raw) {
    const src = raw && typeof raw === 'object' && raw.schools && typeof raw.schools === 'object' ? raw.schools : {};
    const schools = {};
    for (const [key, value] of Object.entries(src).slice(0, SCHOOL_MAX_RECORDS)) {
        const record = normalizeSchoolRecord(value, key);
        if (record) schools[key] = record;
    }
    return { schools };
}

async function getSchoolDirectory() {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [KEY]);
    return normalizeSchoolDirectory(rows[0]?.data);
}

// Katalogni bitta tranzaksiyada o'zgartirish: mutate(schools) obyektni joyida o'zgartiradi
async function mutateSchoolDirectory(mutate) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query(`INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [KEY, JSON.stringify({ schools: {} })]);
        const { rows } = await client.query('SELECT data FROM json_data WHERE key = $1 FOR UPDATE', [KEY]);
        const directory = normalizeSchoolDirectory(rows[0]?.data);
        const result = await mutate(directory.schools);
        if (Object.keys(directory.schools).length > SCHOOL_MAX_RECORDS) {
            const err = new Error(`Katalogda ko'pi bilan ${SCHOOL_MAX_RECORDS} ta maktab bo'lishi mumkin`);
            err.status = 400;
            throw err;
        }
        await client.query('UPDATE json_data SET data = $2 WHERE key = $1', [KEY, JSON.stringify(directory)]);
        await client.query('COMMIT');
        return { directory, result };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

// Raqami 1–80 bo'lgan maktab va xususiy maktablar ro'yxatda doim bor; undan kattasi — faqat «qo'shilgan»
function isBuiltinSchool(school) {
    return /^\d+$/.test(school) && Number(school) <= SCHOOL_DEFAULT_COUNT;
}

// Import: bo'sh bo'lmagan maydonlar ustidan yoziladi, bo'shlari eski qiymatni saqlaydi; sinflar qo'shiladi
function mergeSchoolRecord(existing, incoming, key) {
    const base = normalizeSchoolRecord(existing || {}, key);
    const add = incoming && typeof incoming === 'object' ? incoming : {};
    const pick = (next, prev) => (next ? next : prev);
    const person = (prev, next, fields) => Object.fromEntries(fields.map(f => [f, pick(next?.[f], prev[f])]));
    const merged = {
        ...base,
        name: pick(text(add.name, 120), base.name),
        custom: base.custom || !isBuiltinSchool(base.school) || Boolean(add.custom),
        director: person(base.director, normalizePerson(add.director, true), ['name', 'phone', 'phone2']),
        deputy: person(base.deputy, normalizePerson(add.deputy), ['name', 'phone']),
        extra: person(base.extra, normalizePerson(add.extra, false, true), ['title', 'name', 'phone']),
        partnerStatus: SCHOOL_PARTNER_STATUSES.includes(add.partnerStatus) && add.partnerStatus !== 'none' ? add.partnerStatus : base.partnerStatus,
        classes: { ...base.classes },
    };
    const rawClasses = add.classes && typeof add.classes === 'object' ? Object.values(add.classes) : [];
    for (const value of rawClasses) {
        const cls = normalizeClass(value);
        if (!cls) continue;
        const k = classKey(cls.grade, cls.letter);
        const prev = merged.classes[k] || {};
        merged.classes[k] = {
            grade: cls.grade, letter: cls.letter,
            teacherName: pick(cls.teacherName, prev.teacherName || ''),
            teacherPhone: pick(cls.teacherPhone, prev.teacherPhone || ''),
            size: cls.size ?? prev.size ?? null,
        };
    }
    return merged;
}

module.exports = {
    SCHOOL_REGIONS, SCHOOL_PARTNER_STATUSES, SCHOOL_CLASS_LETTERS, SCHOOL_DEFAULT_COUNT, SCHOOL_PRIVATE_PREFIX,
    SCHOOL_MAX_RECORDS,
    schoolKey, parseSchoolKey, classKey, normalizeClassLetter, normalizeClass, normalizeSchoolRecord, normalizeSchoolDirectory,
    getSchoolDirectory, mutateSchoolDirectory, isBuiltinSchool, mergeSchoolRecord,
};
