// 7-vazifa: «Guruhlar» boshqaruv moduli — o'quv guruhlari, a'zolik (o'quvchi ↔ guruh) va tarix.
// Ma'lumotlar alohida jadvallarda (json_data emas): har bir amal bitta qatorga tegadi, shuning
// uchun bir nechta xodim bir vaqtda ishlasa ham bir-birining o'zgarishini bosib ketmaydi.
//   study_groups         — guruh (data JSONB), sales_lang/sales_number — sotuvdagi raqamli guruh bilan bog'lanish
//   study_group_members  — o'quvchi a'zoligi: active | frozen | archived (+ sabab, muzlatish, o'tkazish)
//   study_group_events   — tarix, izohlar va eslatmalar (kind: comment | note | task | member-added | ...)
// Sozlamalar (kurslar narxi bilan, xonalar sig'imi bilan) — json_data.studySettings.
//
// «Bitta tizim»: sotuvdagi raqamli guruhlar (englishGroups / pmtGroups / langGroups — A12, PMT 12, R3 ...)
// shu yerdagi guruhlarga bog'lanadi. Nomi «A-4», «PMT-1» kabi bo'lgan guruh saqlanganda sotuvdagi
// tegishli yozuv (kunlar, vaqt, ustoz) avtomatik yangilanadi; bog'lanmagan sotuv guruhlari ro'yxat
// ochilganda guruhga aylantiriladi; lid orqali shu guruhga yozilgan o'quvchi (student.group = 'A12')
// guruh a'zolari ro'yxatiga avtomatik tushadi (bir marta — olib tashlangan qayta qo'shilmaydi).

const { pool } = require('../db');
const salesGroups = require('./pmtGroups');

const LEAD_LANGS = ['english', 'russian', 'pmt', 'german', 'korean', 'math', 'native', 'homework', 'programming'];
const LANG_LABELS = {
    english: 'Ingliz tili', russian: 'Rus tili', pmt: 'PMT', german: 'Nemis tili', korean: 'Koreys tili',
    math: 'Matematika', native: 'Ona tili', homework: 'Vazifaga yordam', programming: 'Dasturlash',
};
// Klientdagi SALES_GROUP_NAME_PREFIXES bilan bir xil
const SALES_PREFIXES = { english: 'A', russian: 'R', german: 'N', korean: 'K', math: 'M', native: 'O', homework: 'V', programming: 'D' };
const GROUP_DAYS = ['toq', 'juft', 'daily', 'custom'];
const DAYS_WEEKDAYS = { toq: [1, 3, 5], juft: [2, 4, 6], daily: [1, 2, 3, 4, 5, 6] };
const MEMBER_STATUSES = ['active', 'frozen', 'archived'];
// sms — guruhga yuborilgan SMS tarixga yoziladi (Izohlarda ko'rinmaydi)
const NOTE_KINDS = ['comment', 'note', 'task', 'sms'];
const REMOVAL_REASONS = ["O'qishni tashladi", "Boshqa o'quv markaziga o'tdi", 'Narx qimmatlik qildi', "Vaqt to'g'ri kelmadi", 'Uzoqlik qildi', "O'qishni tugatdi", 'Boshqa'];
const DEFAULT_DURATION = 90;
const SETTINGS_KEY = 'studySettings';

const DEFAULT_COURSES = [
    { id: 'c-english', name: 'Ingliz tili', lang: 'english', price: 0, lessonsPerMonth: 12 },
    { id: 'c-two-six', name: '2+6 Loyihasi', lang: 'english', price: 0, lessonsPerMonth: 12 },
    { id: 'c-pmt', name: 'Prezident maktabiga tayyorlov (PMT)', lang: 'pmt', price: 0, lessonsPerMonth: 12 },
    ...['russian', 'german', 'korean', 'math', 'native', 'homework', 'programming']
        .map(lang => ({ id: `c-${lang}`, name: LANG_LABELS[lang], lang, price: 0, lessonsPerMonth: 12 })),
];
// 6-bosqich: markazdagi xonalar (har biri 16 o'rin) va dars slotlari
const V2_ROOM_NUMBERS = [1, 2, 4, 5, 7, 8, 9, 10, 16];
const ROOM_CAPACITY = 16;
const LESSON_SLOTS = ['09:00', '10:30', '14:00', '15:30', '17:00'];
const DEFAULT_ROOMS = V2_ROOM_NUMBERS.map(n => ({ id: `room-${n}`, name: `${n}-xona`, capacity: ROOM_CAPACITY }));
// Guruhning Telegram havolasi (majburiy): https://t.me/...
const TELEGRAM_LINK_RE = /^https:\/\/t\.me\/[A-Za-z0-9_+\-/]{3,120}$/;

const text = (value, max) => (value === null || value === undefined || typeof value === 'object'
    ? '' : String(value).replace(/\s+/g, ' ').trim().slice(0, max));
const longText = (value, max) => (value === null || value === undefined || typeof value === 'object'
    ? '' : String(value).replace(/\r\n/g, '\n').trim().slice(0, max));
const int = (value, min, max, fallback = null) => {
    const n = Number(value);
    return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

function isDate(value) {
    const s = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function isTime(value) {
    return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(value || ''));
}

// Toshkent bo'yicha bugungi sana (server UTC da ishlaydi)
function todayTashkent(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function addMinutes(time, minutes) {
    if (!isTime(time)) return '';
    const [h, m] = time.split(':').map(Number);
    const total = h * 60 + m + minutes;
    if (total >= 24 * 60) return '';
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

function newId(prefix) {
    return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

function badRequest(message, status = 400, extra = {}) {
    const err = new Error(message);
    err.status = status;
    Object.assign(err, extra);
    return err;
}

// ── Sozlamalar ──

function normalizeCourse(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const name = text(src.name, 80);
    if (!name) return null;
    return {
        id: text(src.id, 40) || newId('c-'),
        name,
        lang: LEAD_LANGS.includes(src.lang) ? src.lang : '',
        price: 0, // 2026-12-23 (Abdulloh): kursga narx bog'lanmaydi — narx har o'quvchining o'zida (data.discounts)
        lessonsPerMonth: int(Number(src.lessonsPerMonth), 1, 31, 12),
        archived: Boolean(src.archived),
    };
}

function normalizeRoom(raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const name = text(src.name, 40);
    if (!name) return null;
    return {
        id: text(src.id, 40) || newId('room-'),
        name,
        capacity: src.capacity === '' || src.capacity === null || src.capacity === undefined ? null : int(Number(src.capacity), 1, 500, null),
    };
}

function uniqueById(list) {
    const seen = new Set();
    return list.filter(item => item && !seen.has(item.id) && seen.add(item.id));
}

function normalizeSettings(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const courses = Array.isArray(src.courses) ? uniqueById(src.courses.slice(0, 100).map(normalizeCourse)) : DEFAULT_COURSES.map(normalizeCourse);
    const rooms = Array.isArray(src.rooms) ? uniqueById(src.rooms.slice(0, 100).map(normalizeRoom)) : DEFAULT_ROOMS.map(normalizeRoom);
    const n = src.notify && typeof src.notify === 'object' ? src.notify : {};
    return {
        courses,
        rooms,
        // Ota-onalarga avtomatik xabarlar — admin yoqmaguncha hech narsa yuborilmaydi
        notify: {
            absenceTelegram: Boolean(n.absenceTelegram),
            absenceSms: Boolean(n.absenceSms),
            debtTelegram: Boolean(n.debtTelegram),
            debtSms: Boolean(n.debtSms),
            enabledSince: Object.fromEntries(['absenceTelegram', 'absenceSms', 'debtTelegram', 'debtSms']
                .map(key => [key, isDate(n.enabledSince?.[key]) ? n.enabledSince[key] : ''])),
        },
        // 3-bosqich: avtomatik hisob shu sanadan boshlanadigan 30 kunlik davrlar uchun yoziladi (bo'sh bo'lsa —
        // birinchi hisoblashda bugungi sana qo'yiladi), shuning uchun avval to'lagan o'quvchilar birdan qarzdor bo'lmaydi
        billing: { startDate: isDate(src.billing?.startDate) ? src.billing.startDate : '' },
        updatedAt: text(src.updatedAt, 40),
        updatedBy: text(src.updatedBy, 120),
    };
}

async function getSettings(client = pool) {
    const { rows } = await client.query('SELECT data FROM json_data WHERE key = $1', [SETTINGS_KEY]);
    return normalizeSettings(rows[0]?.data);
}

async function saveSettings(input, actor) {
    const next = normalizeSettings({ ...input, updatedAt: new Date().toISOString(), updatedBy: actor });
    await ensureStudyTables();
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-settings']);
        const previous = await getSettings(client);
        for (const channel of ['absenceTelegram', 'absenceSms', 'debtTelegram', 'debtSms']) {
            // Activation dates are server-owned; enabling never replays old debt.
            next.notify.enabledSince[channel] = next.notify[channel]
                ? (previous.notify[channel] && previous.notify.enabledSince[channel] || todayTashkent())
                : previous.notify.enabledSince[channel];
        }
        const { rows } = await client.query(`SELECT data FROM study_groups WHERE deleted_at IS NULL`);
        const usedRooms = new Set(rows.map(r => r.data?.roomId).filter(Boolean));
        const usedCourses = new Set(rows.map(r => r.data?.courseId).filter(Boolean));
        const missingRoom = [...usedRooms].find(id => !next.rooms.some(room => room.id === id));
        if (missingRoom) throw badRequest("Guruhlarda ishlatilayotgan xonani o'chirib bo'lmaydi");
        const missingCourse = [...usedCourses].find(id => !next.courses.some(course => course.id === id));
        if (missingCourse) throw badRequest("Guruhlarda ishlatilayotgan kursni o'chirib bo'lmaydi — uni «arxiv» qiling");
        await client.query(
            `INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
            [SETTINGS_KEY, JSON.stringify(next)]
        );
        await client.query('COMMIT');
        return next;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

// ── Jadvallar ──

let tablesReady = null;
function ensureStudyTables() {
    if (!tablesReady) {
        tablesReady = pool.query(`
            CREATE TABLE IF NOT EXISTS study_groups (
                id TEXT PRIMARY KEY,
                seq BIGINT GENERATED BY DEFAULT AS IDENTITY (START WITH 1001),
                data JSONB NOT NULL DEFAULT '{}'::jsonb,
                sales_lang TEXT,
                sales_number INTEGER,
                deleted_at TIMESTAMPTZ,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX IF NOT EXISTS study_groups_sales_slot
                ON study_groups (sales_lang, sales_number) WHERE deleted_at IS NULL AND sales_lang IS NOT NULL;
            CREATE TABLE IF NOT EXISTS study_group_members (
                id TEXT PRIMARY KEY,
                group_id TEXT NOT NULL,
                student_id TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'active',
                start_date DATE,
                end_date DATE,
                data JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX IF NOT EXISTS study_group_members_live
                ON study_group_members (group_id, student_id) WHERE status <> 'archived';
            CREATE INDEX IF NOT EXISTS study_group_members_student ON study_group_members (student_id);
            CREATE TABLE IF NOT EXISTS study_trial_slots (
                lead_id TEXT PRIMARY KEY REFERENCES leads(id),
                lead_lang TEXT NOT NULL,
                student_id TEXT NOT NULL UNIQUE REFERENCES students(id) DEFERRABLE INITIALLY DEFERRED,
                group_id TEXT NOT NULL REFERENCES study_groups(id),
                trial_date DATE NOT NULL,
                time_start TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'scheduled',
                attendance TEXT,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS study_trial_slots_group_day
                ON study_trial_slots (group_id, trial_date) WHERE status = 'scheduled';
            CREATE TABLE IF NOT EXISTS study_trial_followups (
                lead_id TEXT PRIMARY KEY REFERENCES leads(id),
                student_id TEXT NOT NULL REFERENCES students(id) DEFERRABLE INITIALLY DEFERRED,
                manager_id TEXT NOT NULL DEFAULT '',
                outcome TEXT NOT NULL,
                text TEXT NOT NULL,
                done BOOLEAN NOT NULL DEFAULT FALSE,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS study_trial_followups_manager_open
                ON study_trial_followups (manager_id, updated_at DESC) WHERE done = FALSE;
            CREATE TABLE IF NOT EXISTS study_group_events (
                id BIGSERIAL PRIMARY KEY,
                group_id TEXT,
                student_id TEXT,
                kind TEXT NOT NULL,
                text TEXT NOT NULL DEFAULT '',
                data JSONB NOT NULL DEFAULT '{}'::jsonb,
                actor TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS study_group_events_group ON study_group_events (group_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS study_group_events_student ON study_group_events (student_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS study_notify_identity ON study_group_events ((data->>'deliveryKey'),(data->>'channel'),id DESC) WHERE kind='notify';
            CREATE INDEX IF NOT EXISTS study_absence_jobs ON study_group_events (group_id,student_id,(data->>'date'),id DESC) WHERE kind='absence-job';
            CREATE TABLE IF NOT EXISTS study_attendance (
                group_id TEXT NOT NULL,
                student_id TEXT NOT NULL,
                date DATE NOT NULL,
                status TEXT NOT NULL,
                note TEXT NOT NULL DEFAULT '',
                marked_by TEXT NOT NULL DEFAULT '',
                marked_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                PRIMARY KEY (group_id, student_id, date)
            );
            CREATE INDEX IF NOT EXISTS study_attendance_student ON study_attendance (student_id, date);
            CREATE TABLE IF NOT EXISTS study_ledger (
                id BIGSERIAL PRIMARY KEY,
                student_id TEXT NOT NULL,
                group_id TEXT,
                member_id TEXT,
                kind TEXT NOT NULL,
                amount BIGINT NOT NULL,
                period_index INTEGER,
                date DATE NOT NULL,
                method TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                voided_at TIMESTAMPTZ,
                voided_by TEXT NOT NULL DEFAULT '',
                void_reason TEXT NOT NULL DEFAULT ''
            );
            CREATE UNIQUE INDEX IF NOT EXISTS study_ledger_charge_live ON study_ledger (member_id, period_index) WHERE kind = 'charge' AND voided_at IS NULL;
            CREATE INDEX IF NOT EXISTS study_ledger_student ON study_ledger (student_id, date);
            ALTER TABLE study_ledger ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ;
            -- To'lov atributi: kassa jurnali himoyalagan to'lov yozuviga tegmasdan, hisobot/maoshda boshqa (to'g'ri) a'zolikka hisoblash.
            -- Faqat 2+6 sinxroni yozadi (o'tkazishdek yopilgan import arxivi); bo'sh bo'lsa hamma natija avvalgidek.
            CREATE TABLE IF NOT EXISTS study_payment_attribution (
                ledger_id BIGINT PRIMARY KEY REFERENCES study_ledger(id) ON DELETE RESTRICT,
                student_id TEXT NOT NULL,
                from_group_id TEXT, from_member_id TEXT,
                group_id TEXT NOT NULL, member_id TEXT NOT NULL,
                reason TEXT NOT NULL, created_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                data JSONB NOT NULL DEFAULT '{}'::jsonb
            );
            CREATE INDEX IF NOT EXISTS study_payment_attribution_group ON study_payment_attribution (group_id);
            CREATE TABLE IF NOT EXISTS study_grades (
                group_id TEXT NOT NULL,
                student_id TEXT NOT NULL,
                date DATE NOT NULL,
                homework SMALLINT,
                activity SMALLINT,
                note TEXT NOT NULL DEFAULT '',
                graded_by TEXT NOT NULL DEFAULT '',
                graded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                PRIMARY KEY (group_id, student_id, date)
            );
            CREATE TABLE IF NOT EXISTS study_exams (
                id BIGSERIAL PRIMARY KEY,
                group_id TEXT NOT NULL,
                title TEXT NOT NULL,
                date DATE NOT NULL,
                max_score INTEGER NOT NULL DEFAULT 100,
                results JSONB NOT NULL DEFAULT '{}'::jsonb,
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                deleted_at TIMESTAMPTZ
            );
            CREATE INDEX IF NOT EXISTS study_exams_group ON study_exams (group_id, date DESC);
            CREATE TABLE IF NOT EXISTS study_materials (
                id BIGSERIAL PRIMARY KEY,
                group_id TEXT NOT NULL,
                kind TEXT NOT NULL,
                title TEXT NOT NULL,
                url TEXT NOT NULL,
                description TEXT NOT NULL DEFAULT '',
                due_date DATE,
                file_name TEXT NOT NULL DEFAULT '',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                deleted_at TIMESTAMPTZ
            );
            CREATE INDEX IF NOT EXISTS study_materials_group ON study_materials (group_id, created_at DESC);
        `).catch(err => {
            tablesReady = null;
            throw err;
        });
    }
    return tablesReady;
}

async function tx(fn) {
    await ensureStudyTables();
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // One order for schedule/capacity/membership/billing writers, including
        // create (there is no group row to lock yet) and opposite transfers.
        // Provider submission uses this same order for a final state recheck.
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

async function logEvent(client, { groupId = null, studentId = null, kind, text: body = '', data = {}, actor = '' }) {
    const { rows } = await client.query(
        `INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
         VALUES ($1, $2, $3, $4, $5, $6) RETURNING id, group_id, student_id, kind, text, data, actor, created_at`,
        [groupId, studentId, kind, longText(body, 2000), JSON.stringify(data || {}), text(actor, 120)]
    );
    return rowToEvent(rows[0]);
}

function rowToEvent(r) {
    return {
        id: String(r.id), groupId: r.group_id || '', studentId: r.student_id || '', kind: r.kind,
        text: r.text || '', data: r.data || {}, actor: r.actor || '', createdAt: r.created_at?.toISOString?.() || r.created_at,
    };
}

// ── Sotuvdagi raqamli guruhlar bilan bog'lanish ──

// «A-4», «a4», «PMT-1», «PMT 12» → { lang, number } (kurs yo'nalishi mos bo'lsa)
function salesSlotFromName(name, courseLang) {
    const value = String(name || '').trim();
    let lang = '';
    let number = null;
    const pmt = /^PMT\s*[-–\s]?\s*(\d{1,2})$/i.exec(value);
    if (pmt) {
        lang = 'pmt';
        number = Number(pmt[1]);
    } else {
        const m = /^([A-Za-z])\s*[-–\s]?\s*(\d{1,2})$/.exec(value);
        if (m) {
            lang = Object.keys(SALES_PREFIXES).find(key => SALES_PREFIXES[key] === m[1].toUpperCase()) || '';
            number = Number(m[2]);
        }
    }
    if (!lang || !(number >= salesGroups.PMT_GROUP_MIN && number <= salesGroups.PMT_GROUP_MAX)) return null;
    return lang === courseLang ? { lang, number } : null;
}

function salesGroupName(lang, number) {
    return lang === 'pmt' ? `PMT ${number}` : `${SALES_PREFIXES[lang] || 'A'}${number}`;
}

const compactName = value => String(value || '').toUpperCase().replace(/[\s\-–_]/g, '');

function salesJsonKey(lang) {
    return lang === 'pmt' ? 'pmtGroups' : lang === 'english' ? 'englishGroups' : 'langGroups';
}

async function readJson(client, key, fallback) {
    const { rows } = await client.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0]?.data ?? fallback;
}

async function writeJson(client, key, data) {
    await client.query(
        `INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [key, JSON.stringify(data)]
    );
}

// Sotuvdagi ro'yxatni o'qib, mutate(list) bilan o'zgartirib, normalizator orqali saqlaydi; yangi ro'yxatni qaytaradi
async function mutateSalesList(client, lang, mutate) {
    const key = salesJsonKey(lang);
    if (key === 'langGroups') {
        const all = await readJson(client, key, {});
        const safe = all && typeof all === 'object' && !Array.isArray(all) ? all : {};
        const list = mutate(Array.isArray(safe[lang]) ? safe[lang] : []);
        const next = salesGroups.normalizeLangGroups({ ...safe, [lang]: list });
        await writeJson(client, key, next);
        return { key, lang, value: next };
    }
    const raw = await readJson(client, key, []);
    const list = mutate(Array.isArray(raw) ? raw : []);
    const next = key === 'pmtGroups' ? salesGroups.normalizePmtGroups(list) : salesGroups.normalizeEnglishGroups(list);
    await writeJson(client, key, next);
    return { key, lang, value: next };
}

function salesEntryFromGroup(group, number) {
    const days = group.days === 'toq' || group.days === 'juft' ? group.days : '';
    const base = {
        number, days, timeStart: group.timeStart || '', timeEnd: addMinutes(group.timeStart, group.duration || DEFAULT_DURATION),
        updatedAt: group.updatedAt || new Date().toISOString(), updatedBy: group.updatedBy || '',
    };
    return group.salesLang === 'pmt'
        ? { ...base, englishTeacherId: group.teacherId || '', mathTeacherId: group.secondTeacherId || '' }
        : { ...base, teacherId: group.teacherId || '' };
}

async function syncSalesSlot(client, group, previous) {
    const changes = [];
    if (previous?.salesLang && (previous.salesLang !== group?.salesLang || previous.salesNumber !== group?.salesNumber)) {
        changes.push(await mutateSalesList(client, previous.salesLang, list => list.filter(g => Number(g?.number) !== previous.salesNumber)));
    }
    if (group?.salesLang && !group.archived) {
        const entry = salesEntryFromGroup(group, group.salesNumber);
        changes.push(await mutateSalesList(client, group.salesLang, list => [...list.filter(g => Number(g?.number) !== group.salesNumber), entry]));
    } else if (group?.salesLang && group.archived) {
        changes.push(await mutateSalesList(client, group.salesLang, list => list.filter(g => Number(g?.number) !== group.salesNumber)));
    }
    return changes;
}

// ── Guruh ──

function weekdaysFor(days, custom) {
    if (DAYS_WEEKDAYS[days]) return DAYS_WEEKDAYS[days];
    if (days !== 'custom') return [];
    const list = Array.isArray(custom) ? custom.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 7) : [];
    return [...new Set(list)].sort((a, b) => a - b);
}

// Formadan kelgan guruh. strict — yangi guruh / tahrirlashda majburiy maydonlar tekshiriladi
// requireLink — Telegram havola majburiymi (yangi guruh: ha; mavjud guruhni tahrirlash: yo'q, faqat ogohlantirish)
// Guruh havolasiga xodim/xizmat chatlarining ma'lum havolalari (Boshqaruv, Sotuv, Mavr School/Students …) qo'yilmaydi
function assertNotServiceLink(link) {
    if (link && require('./botRequiredChats').isServiceLink(link)) {
        throw badRequest("Bu xodimlar/xizmat kanali yoki guruhi havolasi — o'quv guruhiga qo'yib bo'lmaydi. O'quvchilar guruhining havolasini kiriting");
    }
}

function normalizeGroupInput(input, settings, { strict = true, requireLink = true } = {}) {
    const src = input && typeof input === 'object' ? input : {};
    const name = text(src.name, 40);
    const courseId = text(src.courseId, 40);
    const course = settings.courses.find(c => c.id === courseId);
    const teacherId = text(src.teacherId, 100);
    const days = GROUP_DAYS.includes(src.days) ? src.days : '';
    const weekdays = weekdaysFor(days, src.weekdays);
    const timeStart = isTime(src.timeStart) ? src.timeStart : '';
    const roomId = text(src.roomId, 40);
    const startDate = isDate(src.startDate) ? src.startDate : '';
    const endDate = isDate(src.endDate) ? src.endDate : '';
    const telegramLink = text(src.telegramLink, 200);
    if (telegramLink && !TELEGRAM_LINK_RE.test(telegramLink)) throw badRequest("Telegram havola https://t.me/... ko'rinishida bo'lishi kerak");
    assertNotServiceLink(telegramLink);
    // D-G1n: ochilayotgan (to'planayotgan) guruh — ochilish sanasi «hali belgilanmagan» bo'lishi mumkin
    // 2026-12-15 (Abdulloh): «Ochilayotgan» holati boshlanish sanasidan qat'i nazar — «Guruh ochildi» belgilanmaguncha turadi
    const opening = Boolean(src.opening);
    if (strict) {
        if (!telegramLink && requireLink && !opening) throw badRequest('Guruhning Telegram havolasini kiriting (majburiy)');
        if (!name) throw badRequest('Guruh nomini kiriting');
        if (!course) throw badRequest('Kursni tanlang');
        if (!teacherId && !opening) throw badRequest("O'qituvchini tanlang (ochilayotgan guruhda keyin belgilasa ham bo'ladi)");
        if (!days) throw badRequest('Dars kunlarini tanlang');
        if (!weekdays.length) throw badRequest('Maxsus grafik uchun hafta kunlarini belgilang');
        if (!timeStart) throw badRequest('Darsning boshlanish vaqtini kiriting');
        if (!startDate && !opening) throw badRequest('Guruh boshlanish sanasini kiriting');
        if (!endDate && !opening) throw badRequest('Guruh tugash sanasini kiriting');
        if (endDate < startDate) throw badRequest('Tugash sanasi boshlanish sanasidan oldin bo\'lishi mumkin emas');
    }
    // Guruhning Telegram chat'i (bot qo'shilgan guruh) — o'quvchi ilovasida majburiy a'zolik uchun.
    // Maydon kelmasa (eski formalar, Jamoa App) — saqlangan qiymat o'zgarmaydi; '' — bog'lanish uziladi.
    const hasChat = Object.prototype.hasOwnProperty.call(src, 'telegramChatId');
    const telegramChatId = hasChat ? String(src.telegramChatId ?? '').trim() : '';
    // Faqat kanonik manfiy ID (bot_groups.chat_id ko'rinishi): «-0100…», «+…», bo'sh joy rad etiladi
    if (telegramChatId && !/^-[1-9]\d{4,19}$/.test(telegramChatId)) throw badRequest("Telegram guruh noto'g'ri tanlangan");
    if (roomId && !settings.rooms.some(r => r.id === roomId)) throw badRequest('Xona topilmadi');
    const tags = Array.isArray(src.tags)
        ? [...new Set(src.tags.map(t => text(t, 30)).filter(Boolean))].slice(0, 10)
        : [];
    return {
        name,
        courseId: course ? course.id : courseId,
        teacherId,
        secondTeacherId: text(src.secondTeacherId, 100),
        level: text(src.level, 30),
        target: src.target == null || src.target === '' ? null : int(Number(src.target), 1, 200, 12),
        days,
        weekdays,
        timeStart,
        duration: int(Number(src.duration), 15, 360, DEFAULT_DURATION),
        roomId,
        tags,
        startDate,
        endDate,
        telegramLink,
        ...(hasChat ? { telegramChatId } : {}),
        archived: Boolean(src.archived),
        ...(opening ? { opening: true } : {}),
    };
}

function groupStatus(group, today = todayTashkent()) {
    if (group.archived) return 'finished';
    if (group.opening) return 'upcoming';
    if (group.endDate && group.endDate < today) return 'finished';
    if (group.startDate && group.startDate > today) return 'upcoming';
    return 'active';
}

function rowToGroup(r, extra = {}) {
    const data = r.data || {};
    return {
        ...data,
        id: r.id,
        seq: Number(r.seq),
        salesLang: r.sales_lang || '',
        salesNumber: r.sales_number || null,
        pinnedBy: Array.isArray(data.pinnedBy) ? data.pinnedBy : [],
        tags: Array.isArray(data.tags) ? data.tags : [],
        weekdays: Array.isArray(data.weekdays) ? data.weekdays : [],
        status: groupStatus(data),
        createdAt: r.created_at?.toISOString?.() || r.created_at,
        updatedAt: data.updatedAt || (r.updated_at?.toISOString?.() || r.updated_at),
        ...extra,
    };
}

// Bir xonada, kesishgan kunlarda, kesishgan vaqtda dars o'tadigan faol / kutilayotgan guruh
function findRoomConflict(group, others, today = todayTashkent()) {
    if (!group.roomId || !group.timeStart) return null;
    const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const start = toMin(group.timeStart);
    const end = start + (group.duration || DEFAULT_DURATION);
    for (const other of others) {
        if (other.id === group.id || other.roomId !== group.roomId || !other.timeStart) continue;
        if (groupStatus(other, today) === 'finished') continue;
        if (group.endDate && other.startDate && other.startDate > group.endDate) continue;
        if (other.endDate && group.startDate && group.startDate > other.endDate) continue;
        const shared = (other.weekdays || []).some(d => (group.weekdays || []).includes(d));
        if (!shared) continue;
        const oStart = toMin(other.timeStart);
        const oEnd = oStart + (other.duration || DEFAULT_DURATION);
        if (start < oEnd && oStart < end) return other;
    }
    return null;
}

async function loadGroups(client, { includeDeleted = false } = {}) {
    const { rows } = await client.query(
        `SELECT * FROM study_groups ${includeDeleted ? '' : 'WHERE deleted_at IS NULL'} ORDER BY seq`
    );
    return rows;
}

async function lockGroup(client, id) {
    const { rows } = await client.query('SELECT * FROM study_groups WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [id]);
    if (!rows[0]) throw badRequest('Guruh topilmadi', 404);
    return rows[0];
}

// J-AcadGroupEdit: faqat xona va Telegram havolasi (sotuvdagi raqamli guruhdan avtomatik yaratilgan guruhda
// sana/kurs bo'lmasligi mumkin — to'liq saveGroup strict tekshiruvidan o'tmaydi). Xona bandligi tekshiriladi.
// Faqat so'rovda KELGAN maydonlar yangilanadi (roomId yuborilmasa xona bo'shatilmaydi); o'zgarish guruh tarixiga yoziladi.
async function setGroupSlot(id, input, actor) {
    return tx(async client => {
        const settings = await getSettings(client);
        const row = await lockGroup(client, id);
        const has = k => input && Object.prototype.hasOwnProperty.call(input, k) && input[k] !== undefined && input[k] !== null;
        if (!has('roomId') && !has('telegramLink')) throw badRequest("O'zgartiriladigan maydon yo'q (roomId yoki telegramLink)");
        const prev = row.data || {};
        const patch = {};
        if (has('roomId')) {
            const roomId = text(input.roomId, 40);
            if (roomId && !settings.rooms.some(r => r.id === roomId)) throw badRequest('Xona topilmadi');
            patch.roomId = roomId;
        }
        if (has('telegramLink')) {
            const telegramLink = text(input.telegramLink, 200);
            if (!telegramLink || !TELEGRAM_LINK_RE.test(telegramLink)) throw badRequest("Telegram havola https://t.me/... ko'rinishida bo'lishi kerak");
            assertNotServiceLink(telegramLink);
            patch.telegramLink = telegramLink;
        }
        const changed = Object.keys(patch).filter(k => String(prev[k] || '') !== String(patch[k] || ''));
        if (!changed.length) return { group: rowToGroup(row), changed: [] };
        const data = { ...prev, ...patch, updatedAt: new Date().toISOString(), updatedBy: actor };
        if (changed.includes('roomId') && data.roomId) {
            const others = (await loadGroups(client)).map(r => rowToGroup(r));
            const conflict = findRoomConflict({ ...rowToGroup(row), ...data, id }, others);
            if (conflict) {
                const room = settings.rooms.find(r => r.id === data.roomId)?.name || '';
                throw badRequest(`${room} bu vaqtda band: «${conflict.name}» guruhi (${conflict.timeStart})`, 409, { code: 'ROOM_BUSY' });
            }
        }
        const { rows: [next] } = await client.query('UPDATE study_groups SET data = $2, updated_at = now() WHERE id = $1 RETURNING *', [id, JSON.stringify(data)]);
        const roomName = rid => settings.rooms.find(r => r.id === rid)?.name || rid || "yo'q";
        const parts = changed.map(k => k === 'roomId' ? `Xona: ${roomName(prev.roomId)} → ${roomName(data.roomId)}` : 'Telegram havola yangilandi');
        await logEvent(client, { groupId: id, kind: 'group-updated', text: `O'zgartirildi: ${parts.join(', ')}`, actor,
            data: Object.fromEntries(changed.map(k => [k, { from: prev[k] || '', to: data[k] || '' }])) });
        return { group: rowToGroup(next), changed };
    });
}

const GROUP_FIELD_LABELS = {
    name: 'Nomi', courseId: 'Kurs', teacherId: "O'qituvchi", secondTeacherId: 'Ikkinchi ustoz', days: 'Kunlar',
    weekdays: 'Hafta kunlari', timeStart: 'Vaqt', duration: 'Davomiyligi', roomId: 'Xona', tags: 'Teglar',
    startDate: 'Boshlanish sanasi', endDate: 'Tugash sanasi', archived: 'Holati', telegramChatId: 'Telegram guruh (bot)',
};

// Guruhga Telegram chatni bog'lash huquqi: asosiy admin va boshqaruvchi (ROP, qabulxona, boshliq — yo'q)
function canLinkTelegramChat(user) {
    const real = String(user?.realRole || user?.role || '');
    return real === 'admin' || real === 'boshqaruvchi';
}

async function saveGroup({ id = null, input, actor, force = false, user = null, effectiveFrom = null }) {
    let revokeAfter = null;
    const result = await saveGroupTx({ id, input, actor, force, user, effectiveFrom, setRevoke: v => { revokeAfter = v; } });
    if (revokeAfter) await require('./botRequiredChats').revokeForGroup(revokeAfter.groupId, [revokeAfter]);
    return result;
}

async function saveGroupTx({ id, input, actor, force, user, effectiveFrom, setRevoke }) {
    let revokeAfter = null; let startNotify = null;
    const out = await tx(async client => {
        const settings = await getSettings(client);
        const clean = normalizeGroupInput(input, settings, { strict: true, requireLink: !id });
        const course = settings.courses.find(c => c.id === clean.courseId);
        const slot = salesSlotFromName(clean.name, course?.lang || '');
        const prevRow = id ? await lockGroup(client, id) : null;
        const prev = prevRow ? rowToGroup(prevRow) : null;
        const now = new Date().toISOString();
        const data = {
            ...(prevRow?.data || {}),
            ...clean,
            salesLang: slot?.lang || '',
            salesNumber: slot?.number || null,
            migrated: false,
            updatedAt: now,
            updatedBy: actor,
            ...(prevRow ? {} : { createdAt: now, createdBy: actor, pinnedBy: [] }),
        };
        // Dars kunlari tarixi: kunlar o'zgarsa eski grafik saqlanadi, yangisi «Qaysi sanadan» (standart — bugun) amal qiladi
        const schedule = prevRow ? scheduleChange(prevRow.data || {}, data, { effectiveFrom, actor, today: todayTashkent(), at: now }) : null;
        if (schedule) {
            if (schedule.from < todayTashkent() && !canBackdateSchedule(user)) {
                throw badRequest("Dars kunlarini o'tgan sanadan faqat admin yoki boshliq o'zgartira oladi — bugungi sanani tanlang", 403);
            }
            const locked = await scheduleLockedUntil(client, id, prevRow.data || {});
            if (locked && schedule.from <= locked) {
                throw badRequest(`${locked} gacha ustoz maoshi tasdiqlangan — dars kunlarini eng erta ${shiftDate(locked, 1)} dan o'zgartirish mumkin`, 400, { code: 'SCHEDULE_LOCKED', lockedUntil: locked });
            }
            data.scheduleHistory = schedule.history;
        }
        // Retain every known assignee so a former teacher's draft can be
        // flagged for manual reconciliation after a handover.
        data.payrollTeacherIds = [...new Set([
            ...(Array.isArray(prevRow?.data?.payrollTeacherIds) ? prevRow.data.payrollTeacherIds : []),
            prev?.teacherId, prev?.secondTeacherId, data.teacherId, data.secondTeacherId,
        ].filter(value => typeof value === 'string' && value))];
        if(prev && ((prev.teacherId||'')!==data.teacherId
            || (prev.secondTeacherId||'')!==data.secondTeacherId || prev.courseId!==data.courseId)) {
            // No dated lesson-instructor history exists in legacy rows. A handover
            // month needs explicit reconciliation, even if the old teacher had no rate.
            data.payrollReviewMonths=[...new Set([...(Array.isArray(prevRow.data.payrollReviewMonths)?prevRow.data.payrollReviewMonths:[]),todayTashkent().slice(0,7)])];
            data.payrollReviewBefore=todayTashkent().slice(0,7);
        }
        if (slot) {
            const { rows } = await client.query(
                `SELECT id, data FROM study_groups WHERE sales_lang = $1 AND sales_number = $2 AND deleted_at IS NULL AND id <> $3`,
                [slot.lang, slot.number, id || '']
            );
            if (rows[0]) throw badRequest(`«${salesGroupName(slot.lang, slot.number)}» guruhi allaqachon bor: ${rows[0].data?.name || ''}`, 409);
        }
        if (!force && !data.archived) {
            const others = (await loadGroups(client)).map(r => rowToGroup(r));
            const conflict = findRoomConflict({ ...data, id: id || '' }, others);
            if (conflict) {
                const room = settings.rooms.find(r => r.id === data.roomId)?.name || '';
                throw badRequest(`${room} bu vaqtda band: «${conflict.name}» guruhi (${conflict.timeStart})`, 409, { code: 'ROOM_BUSY' });
            }
        }
        // Telegram chat (o'quvchi ilovasida majburiy a'zolik): faqat admin va boshqaruvchi bog'laydi/almashtiradi/uzadi;
        // allowlist — chat nomida guruh kodi bo'lishi shart; xizmat chatlari (ID) rad etiladi
        const rc = require('./botRequiredChats');
        const prevChat = rc.canonChatId(prevRow?.data?.telegramChatId);
        if (Object.prototype.hasOwnProperty.call(clean, 'telegramChatId') && clean.telegramChatId !== prevChat) {
            if (!canLinkTelegramChat(user)) throw badRequest("Telegram guruhni faqat admin yoki boshqaruvchi bog'lay oladi", 403);
            if (clean.telegramChatId) {
                const problem = await rc.chatLinkProblem(clean.telegramChatId, clean.name);
                if (problem) throw badRequest(problem.message);
            }
            // Eski chat uchun bot yaratgan havola bekor qilinadi (tranzaksiyadan keyin)
            const oldInvite = prevRow?.data?.telegramBotInvite;
            if (oldInvite?.link) revokeAfter = { groupId: id, chatId: oldInvite.chatId || prevChat, link: oldInvite.link };
            delete data.telegramBotInvite;
        }
        // Guruh arxivlandi — bot yaratgan havola bekor qilinadi (chat bog'lanishi saqlanadi; qayta ochilsa yangisi yaratiladi)
        if (prevRow && data.archived && !prevRow.data?.archived && data.telegramBotInvite?.link) {
            revokeAfter = { groupId: id, chatId: data.telegramBotInvite.chatId || prevChat, link: data.telegramBotInvite.link };
            delete data.telegramBotInvite;
        }
        const groupId = id || newId('g_');
        let row;
        if (prevRow) {
            ({ rows: [row] } = await client.query(
                `UPDATE study_groups SET data = $2, sales_lang = $3, sales_number = $4, updated_at = now() WHERE id = $1 RETURNING *`,
                [groupId, JSON.stringify(data), slot?.lang || null, slot?.number || null]
            ));
        } else {
            ({ rows: [row] } = await client.query(
                `INSERT INTO study_groups (id, data, sales_lang, sales_number) VALUES ($1, $2, $3, $4) RETURNING *`,
                [groupId, JSON.stringify(data), slot?.lang || null, slot?.number || null]
            ));
        }
        const group = rowToGroup(row);
        const salesChanges = await syncSalesSlot(client, group, prev);
        if (prev) {
            const changed = Object.keys(GROUP_FIELD_LABELS)
                .filter(key => JSON.stringify(prev[key] ?? '') !== JSON.stringify(group[key] ?? ''))
                .map(key => GROUP_FIELD_LABELS[key]);
            if (changed.length) await logEvent(client, { groupId, kind: 'group-updated', text: `O'zgartirildi: ${changed.join(', ')}`, actor });
            if (schedule) await logEvent(client, { groupId, kind: 'schedule-changed', actor,
                text: `Dars kunlari: ${weekdaysText(schedule.previous)} → ${weekdaysText(schedule.next)} (${schedule.from} dan)`,
                data: { from: schedule.from, previous: schedule.previous, next: schedule.next } });
        } else {
            await logEvent(client, { groupId, kind: 'group-created', text: `Guruh ochildi: ${group.name}`, actor });
        }
        if (group.startDate && group.startDate >= todayTashkent() && (!prev || group.startDate !== prev.startDate)) startNotify = group;
        const warnings = clean.telegramLink ? [] : ["Guruhning Telegram havolasi yo'q — qo'shib qo'ying"];
        if (schedule) warnings.push(...await scheduleChangeWarnings(client, group, schedule));
        return { group, salesChanges, warnings, ...(schedule ? { scheduleChange: { from: schedule.from, previous: schedule.previous, next: schedule.next } } : {}) };
    });
    setRevoke(revokeAfter);
    if (startNotify) notifyGroupStart(startNotify).catch(e => console.warn('[group-start]', e.code || e.message));
    return out;
}

// v4: guruh boshlanish sanasi belgilansa / o'zgarsa — vaqtinchalik (Darsga yozildi) o'quvchilarga bot eslatmasi va guruh chatiga xabar
async function notifyGroupStart(group) {
    if (!String(process.env.TELEGRAM_BOT_TOKEN || '').trim()) return;
    const tg = require('./telegramApi');
    const [y, m, d] = group.startDate.split('-');
    const text = `📅 ${group.name || 'Guruh'}: darslar ${Number(d)}.${m}.${y} kuni${group.timeStart ? ' soat ' + group.timeStart + ' da' : ''} boshlanadi. Kutib qolamiz!`;
    const { rows } = await pool.query(`SELECT DISTINCT b.chat_id FROM study_group_members m JOIN bot_users b ON b.student_id = m.student_id
        WHERE m.group_id = $1 AND m.status <> 'archived' AND b.kind = 'student' AND b.active AND NOT b.blocked`, [group.id]).catch(() => ({ rows: [] }));
    for (const r of rows) { try { await tg.sendMessage(r.chat_id, text); } catch { /* */ } }
    if (group.telegramChatId) { try { await tg.sendMessage(group.telegramChatId, text); } catch { /* */ } }
}

// Maosh tasdiqlangan oxirgi kun: guruhning study_payroll_months (oy oxirigacha) va guruh ustozlarining tasdiqlangan/
// to'langan payrolls (date_end). Shu kungacha (shu kun ham) dars kunlarini o'zgartirib bo'lmaydi. '' — tasdiqlangan maosh yo'q.
async function scheduleLockedUntil(client, groupId, data) {
    let until = '';
    const { rows: [t] } = await client.query(`SELECT to_regclass('study_payroll_months') IS NOT NULL AS spm, to_regclass('payrolls') IS NOT NULL AS pr`);
    if (t?.spm) {
        const { rows: [r] } = await client.query('SELECT MAX(month) AS m FROM study_payroll_months WHERE group_id = $1', [groupId]);
        if (r?.m && /^\d{4}-\d{2}$/.test(r.m)) until = monthBounds(r.m).end;
    }
    const teachers = [...new Set([data?.teacherId, data?.secondTeacherId, ...(Array.isArray(data?.payrollTeacherIds) ? data.payrollTeacherIds : [])]
        .filter(v => typeof v === 'string' && v))];
    if (t?.pr && teachers.length) {
        const { rows: [r] } = await client.query(`SELECT MAX(date_end)::text AS d FROM payrolls WHERE employee_id = ANY($1::text[]) AND status IN ('approved','paid')`, [teachers]);
        if (r?.d && r.d > until) until = r.d;
    }
    return until;
}

// O'tgan sanadan o'zgartirish huquqi: faqat admin va boshliq (qabulxona-administrator va ROP — faqat bugundan)
function canBackdateSchedule(user) {
    return ['admin', 'boshliq'].includes(user?.role) && user?.realRole !== 'administrator';
}

// Ikki grafik (tarix) `until` gacha (shu kun ham) biror sanada farq qiladimi — birinchi farq sanasi yoki ''
function firstScheduleDiff(groupA, groupB, until, startDate = '') {
    if (!until) return '';
    const ha = scheduleHistoryOf(groupA), hb = scheduleHistoryOf(groupB);
    const points = [...new Set(['0000-01-01', ...ha.map(e => e.from), ...hb.map(e => e.from)].filter(Boolean))].sort();
    for (let i = 0; i < points.length; i++) {
        const segEnd = points[i + 1] ? shiftDate(points[i + 1], -1) : '9999-12-31';
        const at = startDate && points[i] < startDate ? startDate : points[i];
        if (at > segEnd || at > until) continue;
        if (!sameWeekdays(daysOn(groupA, at, ha), daysOn(groupB, at, hb))) return at;
    }
    return '';
}

// O'tgan sanadan o'zgartirilganda ogohlantirishlar (tranzaksiya ichida: jadval bo'lmasa so'rov yuborilmaydi)
async function scheduleChangeWarnings(client, group, schedule, today = todayTashkent()) {
    if (schedule.from >= today) return [];
    const out = [`Dars kunlari o'tgan sanadan (${schedule.from}) o'zgartirildi — shu kundan boshlab davomat va ustoz maoshi yangi kunlar bo'yicha hisoblanadi`];
    const { rows } = await client.query(`SELECT date::text AS date, COUNT(*)::int AS n FROM study_attendance
        WHERE group_id = $1 AND date BETWEEN $2::date AND $3::date GROUP BY date`, [group.id, schedule.from, today]);
    const history = scheduleHistoryOf(group);
    const off = rows.filter(r => !isLessonWeekday(group, r.date, history));
    if (off.length) out.push(`${off.reduce((n, r) => n + r.n, 0)} ta davomat belgisi (${off.map(r => r.date).sort().join(', ')}) endi dars kuni bo'lmagan sanalarda — o'chirilmadi, lekin hisobga kirmaydi`);
    const { rows: [t] } = await client.query("SELECT to_regclass('study_payroll_months') IS NOT NULL AS present");
    if (t?.present) {
        const { rows: months } = await client.query('SELECT month FROM study_payroll_months WHERE group_id = $1 AND month >= $2 ORDER BY month',
            [group.id, schedule.from.slice(0, 7)]);
        if (months.length) out.push(`Tasdiqlangan maosh (${months.map(r => r.month).join(', ')}) o'zgarmaydi — kerak bo'lsa qayta tasdiqlang`);
    }
    return out;
}

// Ma'lumot to'g'rilash (UI'siz): guruhning dars kunlari tarixini to'liq yozish. entries — [{ from, days?|weekdays, timeStart?, duration? }].
// Bugun amaldagi yozuv guruhning hozirgi kunlariga mos bo'lishi shart (hozirgi grafik bu funksiya bilan o'zgarmaydi).
// opts.client — chaqiruvchining tranzaksiyasi (masalan 2+6 sinxroni); bo'lmasa o'z tranzaksiyasi. opts.dryRun — yozmaydi.
async function setScheduleHistory(groupId, entries, actor, { client = null, dryRun = false, today = todayTashkent() } = {}) {
    if (!Array.isArray(entries) || !entries.length) throw badRequest("Dars kunlari tarixi bo'sh");
    if (entries.length > SCHEDULE_HISTORY_MAX) throw badRequest('Dars kunlari tarixi juda uzun');
    const at = new Date().toISOString();
    const history = normalizeScheduleHistory(entries.map(e => ({ ...e, by: e?.by || actor, at: e?.at || at })));
    if (history.length !== entries.length) throw badRequest("Dars kunlari tarixida noto'g'ri yoki takror sana/kunlar bor");
    if (history.some(e => e.from > today)) throw badRequest("Dars kunlari tarixida kelajak sana bo'lishi mumkin emas");
    await ensureStudyTables();
    const run = async c => {
        const row = await lockGroup(c, groupId);
        const data = row.data || {};
        const current = scheduleOn({ scheduleHistory: history }, today).weekdays;
        if (!sameWeekdays(current, data.weekdays)) {
            throw badRequest(`Tarixning bugungi yozuvi (${weekdaysText(current)}) guruhning hozirgi kunlariga (${weekdaysText(data.weekdays)}) mos emas`, 409);
        }
        const previous = scheduleHistoryOf(data);
        const strip = list => JSON.stringify(list.map(({ by, at: a, ...e }) => e));
        if (strip(previous) === strip(history)) return { group: rowToGroup(row), history: previous, previous, changed: false };
        // Tasdiqlangan maosh davriga tegsa — 409 (dryRun'da ogohlantirish)
        const locked = await scheduleLockedUntil(c, groupId, data);
        const touched = firstScheduleDiff(data, { ...data, scheduleHistory: history }, locked, data.startDate || '');
        const lockMsg = touched ? `Tarix ${touched} sanasidagi dars kunlarini o'zgartiradi, lekin ${locked} gacha ustoz maoshi tasdiqlangan` : '';
        if (dryRun) return { group: rowToGroup(row), history, previous, changed: true, dryRun: true,
            ...(touched ? { lockedUntil: locked, warnings: [lockMsg] } : {}) };
        if (touched) throw badRequest(lockMsg, 409, { code: 'SCHEDULE_LOCKED', lockedUntil: locked });
        const next = { ...data, scheduleHistory: history };
        const { rows: [saved] } = await c.query('UPDATE study_groups SET data = $2, updated_at = now() WHERE id = $1 RETURNING *', [groupId, JSON.stringify(next)]);
        await logEvent(c, { groupId, kind: 'schedule-changed', actor,
            text: `Dars kunlari tarixi yozildi: ${history.map(e => `${e.from || 'boshidan'} — ${weekdaysText(e.weekdays)}`).join('; ')}`,
            data: { source: 'setScheduleHistory', previous, next: history } });
        return { group: rowToGroup(saved), history, previous, changed: true };
    };
    return client ? run(client) : tx(run);
}

// Ma'lumot to'g'rilash (UI'siz): oy uchun aniq dars sanalari. dates — o'sha oyning sanalari; [] — override o'chiriladi.
// Kelajak sana — 400; tasdiqlangan maosh davridagi dars sanalarini o'zgartirsa — 409 (dryRun'da ogohlantirish); idempotent.
async function setLessonDateOverrides(groupId, month, dates, actor, { client = null, dryRun = false, today = todayTashkent() } = {}) {
    monthBounds(month);
    if (!Array.isArray(dates) || dates.length > 31) throw badRequest("Sanalar ro'yxati noto'g'ri");
    if (dates.some(d => !isDate(d) || d.slice(0, 7) !== month)) throw badRequest(`Sanalar ${month} oyiga tegishli bo'lishi kerak`);
    const next = [...new Set(dates)].sort();
    if (next.some(d => d > today)) throw badRequest("Kelajak sana bo'lishi mumkin emas");
    // Faqat tugagan oylar: joriy yoki kelajak oyga aniq sanalar qo'yilsa, oyning qolgan darslari ro'yxatdan tushib qoladi
    if (month >= today.slice(0, 7)) throw badRequest("Aniq dars sanalari faqat tugagan oylar uchun qo'yiladi (joriy yoki kelajak oy emas)");
    await ensureStudyTables();
    const run = async c => {
        const row = await lockGroup(c, groupId);
        const data = row.data || {};
        const previous = lessonDateOverride(data, month) || [];
        if (previous.join() === next.join()) return { group: rowToGroup(row), month, dates: previous, previous, changed: false };
        const overrides = { ...(data.lessonDateOverrides && typeof data.lessonDateOverrides === 'object' ? data.lessonDateOverrides : {}) };
        if (next.length) overrides[month] = next; else delete overrides[month];
        const nextData = { ...data, lessonDateOverrides: overrides };
        const locked = await scheduleLockedUntil(c, groupId, data);
        const before = lessonDates(data, month).filter(d => d <= locked), after = lessonDates(nextData, month).filter(d => d <= locked);
        const lockMsg = locked && before.join() !== after.join() ? `${month} dars sanalari ${locked} gacha tasdiqlangan ustoz maoshi davriga tegadi` : '';
        if (dryRun) return { group: rowToGroup(row), month, dates: next, previous, changed: true, dryRun: true,
            ...(lockMsg ? { lockedUntil: locked, warnings: [lockMsg] } : {}) };
        if (lockMsg) throw badRequest(lockMsg, 409, { code: 'SCHEDULE_LOCKED', lockedUntil: locked });
        if (!Object.keys(overrides).length) delete nextData.lessonDateOverrides;
        const { rows: [saved] } = await c.query('UPDATE study_groups SET data = $2, updated_at = now() WHERE id = $1 RETURNING *', [groupId, JSON.stringify(nextData)]);
        await logEvent(c, { groupId, kind: 'schedule-changed', actor,
            text: next.length ? `${month} dars sanalari — aniq ro'yxat (${next.length} ta): ${next.map(d => d.slice(8)).join(', ')}`
                : `${month} dars sanalari aniq ro'yxati olib tashlandi (dars kunlari naqshi bo'yicha)`,
            data: { source: 'setLessonDateOverrides', month, previous, next } });
        return { group: rowToGroup(saved), month, dates: next, previous, changed: true };
    };
    return client ? run(client) : tx(run);
}

async function setEnrollLock(id, locked, actor) {
    return tx(async client => {
        const row = await lockGroup(client, id);
        const data = { ...(row.data || {}) };
        if (locked) data.enrollLocked = { by: actor, at: new Date().toISOString() }; else delete data.enrollLocked;
        const { rows: [saved] } = await client.query('UPDATE study_groups SET data = $2, updated_at = now() WHERE id = $1 RETURNING *', [id, JSON.stringify(data)]);
        await logEvent(client, { groupId: id, kind: locked ? 'enroll-locked' : 'enroll-unlocked', text: locked ? "Qabul yopildi (qulf)" : 'Qabul ochildi', actor });
        return rowToGroup(saved);
    });
}

// 2026-12-13: guruh o'chirilmaydi — avval arxivga o'tadi; arxivdagini butunlay o'chirish faqat boshqaruvchi va rahbar
async function deleteGroup(id, actor, user = null) {
    const cur = await tx(async client => rowToGroup(await lockGroup(client, id)));
    if (!cur.archived) {
        return tx(async client => {
            const row = await lockGroup(client, id);
            const data = { ...(row.data || {}), archived: true, archivedAt: new Date().toISOString(), archivedBy: actor };
            await client.query('UPDATE study_groups SET data = $2, updated_at = now() WHERE id = $1', [id, JSON.stringify(data)]);
            await client.query(
                `UPDATE study_group_members SET status = 'archived', end_date = COALESCE(end_date, $2::date),
                    data = data || $3::jsonb, updated_at = now()
                 WHERE group_id = $1 AND status <> 'archived'`,
                [id, todayTashkent(), JSON.stringify({ removal: { reason: 'Guruh arxivlandi', by: actor, at: new Date().toISOString() } })]
            );
            await logEvent(client, { groupId: id, kind: 'group-archived', text: `Guruh arxivga o'tkazildi: ${data.name || ''}`, actor });
            return { archived: true, salesChanges: [] };
        });
    }
    if (user && !['admin', 'boshliq', 'boshqaruvchi'].includes(user.role)) throw badRequest("Arxivdagi guruhni faqat boshqaruvchi yoki rahbar butunlay o'chira oladi", 403);
    let inv = null;
    const out = await tx(async client => {
        const row = await lockGroup(client, id);
        const group = rowToGroup(row);
        inv = row.data?.telegramBotInvite?.link ? row.data.telegramBotInvite : null;
        await client.query('UPDATE study_groups SET deleted_at = now(), updated_at = now() WHERE id = $1', [id]);
        await client.query(
            `UPDATE study_group_members SET status = 'archived', end_date = COALESCE(end_date, $2::date),
                data = data || $3::jsonb, updated_at = now()
             WHERE group_id = $1 AND status <> 'archived'`,
            [id, todayTashkent(), JSON.stringify({ removal: { reason: "Guruh o'chirildi", by: actor, at: new Date().toISOString() } })]
        );
        const salesChanges = group.salesLang
            ? [await mutateSalesList(client, group.salesLang, list => list.filter(g => Number(g?.number) !== group.salesNumber))]
            : [];
        await logEvent(client, { groupId: id, kind: 'group-deleted', text: `Guruh o'chirildi: ${group.name}`, actor });
        return { salesChanges };
    });
    // Guruh o'chirildi — bot yaratgan havola bekor qilinadi (xato bo'lsa pending'da qoladi)
    if (inv) await require('./botRequiredChats').revokeForGroup(id, [{ chatId: inv.chatId, link: inv.link }]);
    return out;
}

async function togglePin(id, userId) {
    return tx(async client => {
        const row = await lockGroup(client, id);
        const pinned = new Set(Array.isArray(row.data?.pinnedBy) ? row.data.pinnedBy : []);
        if (pinned.has(userId)) pinned.delete(userId); else pinned.add(userId);
        const { rows: [next] } = await client.query(
            `UPDATE study_groups SET data = jsonb_set(data, '{pinnedBy}', $2::jsonb) WHERE id = $1 RETURNING *`,
            [id, JSON.stringify([...pinned])]
        );
        return rowToGroup(next);
    });
}

// ── Mavjud sotuv guruhlari va lid orqali qo'shilgan o'quvchilarni bog'lash (takrorlansa ham xavfsiz) ──

async function reconcile(client) {
    await client.query(`SELECT pg_advisory_xact_lock(hashtext('study_groups_reconcile'))`);
    const settings = await getSettings(client);
    const groups = await loadGroups(client, { includeDeleted: false });
    const linked = new Set(groups.filter(r => r.sales_lang).map(r => `${r.sales_lang}|${r.sales_number}`));
    const english = await readJson(client, 'englishGroups', []);
    const pmt = await readJson(client, 'pmtGroups', []);
    const langs = await readJson(client, 'langGroups', {});
    const sources = [
        ...(Array.isArray(english) ? english : []).map(g => ({ lang: 'english', g })),
        ...(Array.isArray(pmt) ? pmt : []).map(g => ({ lang: 'pmt', g })),
        ...salesGroups.LANG_GROUP_KEYS.flatMap(lang => (Array.isArray(langs?.[lang]) ? langs[lang] : []).map(g => ({ lang, g }))),
    ];
    let created = 0;
    for (const { lang, g } of sources) {
        const number = salesGroups.normalizePmtGroupNumber(g?.number);
        if (!number || linked.has(`${lang}|${number}`)) continue;
        const course = settings.courses.find(c => c.id === `c-${lang}` && !c.archived) || settings.courses.find(c => c.lang === lang);
        const toMin = t => (isTime(t) ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : null);
        const duration = toMin(g.timeEnd) !== null && toMin(g.timeStart) !== null && toMin(g.timeEnd) > toMin(g.timeStart)
            ? toMin(g.timeEnd) - toMin(g.timeStart) : DEFAULT_DURATION;
        const days = g.days === 'toq' || g.days === 'juft' ? g.days : '';
        const now = new Date().toISOString();
        const data = {
            name: salesGroupName(lang, number),
            courseId: course?.id || '',
            teacherId: lang === 'pmt' ? text(g.englishTeacherId, 100) : text(g.teacherId, 100),
            secondTeacherId: lang === 'pmt' ? text(g.mathTeacherId, 100) : '',
            days, weekdays: weekdaysFor(days), timeStart: isTime(g.timeStart) ? g.timeStart : '', duration,
            roomId: '', tags: [], startDate: '', endDate: '', archived: false,
            salesLang: lang, salesNumber: number, migrated: true, pinnedBy: [],
            createdAt: now, createdBy: 'Sotuv guruhlaridan', updatedAt: now, updatedBy: 'Sotuv guruhlaridan',
        };
        const id = newId('g_');
        await client.query(
            `INSERT INTO study_groups (id, data, sales_lang, sales_number) VALUES ($1, $2, $3, $4)`,
            [id, JSON.stringify(data), lang, number]
        );
        await logEvent(client, { groupId: id, kind: 'group-created', text: `Sotuvdagi ${data.name} guruhidan ko'chirildi`, actor: 'Tizim' });
        linked.add(`${lang}|${number}`);
        created++;
    }

    // Lid orqali guruhga yozilgan o'quvchilar (student.group = 'A12' / 'PMT 12') — bir marta a'zo qilinadi
    const live = (await loadGroups(client)).filter(r => r.sales_lang);
    if (!live.length) return { createdGroups: created, addedMembers: 0 };
    const bySnapshot = new Map(live.map(r => [`${r.sales_lang}|${compactName(salesGroupName(r.sales_lang, r.sales_number))}`, r]));
    const { rows: students } = await client.query(`SELECT id, group_name, subject, extra_data FROM students`);
    const { rows: existing } = await client.query(`SELECT group_id, student_id FROM study_group_members`);
    const known = new Set(existing.map(r => `${r.group_id}|${r.student_id}`));
    let added = 0;
    for (const s of students) {
        const extra = s.extra_data || {};
        if (extra.isStaffDemo || !s.group_name) continue;
        const group = bySnapshot.get(`${s.subject || 'english'}|${compactName(s.group_name)}`);
        if (!group || known.has(`${group.id}|${s.id}`)) continue;
        const startDate = isDate(extra.startDate) ? extra.startDate : null;
        await client.query(
            `INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data)
             VALUES ($1, $2, $3, $4, $5, $6) ON CONFLICT DO NOTHING`,
            [newId('m_'), group.id, s.id, extra.frozen ? 'frozen' : 'active', startDate, JSON.stringify({ auto: true })]
        );
        await logEvent(client, { groupId: group.id, studentId: s.id, kind: 'member-added', text: "Sotuvdan guruhga yozilgan o'quvchi qo'shildi", actor: 'Tizim' });
        known.add(`${group.id}|${s.id}`);
        added++;
    }
    return { createdGroups: created, addedMembers: added };
}

// Authorization needs an explicit unique login link, never a display-name guess.
async function hrIdsForUser(client, userId) {
    const { rows } = await client.query(
        `SELECT he.id FROM users u
         JOIN hr_employees he ON COALESCE(TRIM(he.login), '') <> ''
             AND LOWER(TRIM(he.login)) = LOWER(TRIM(u.email))
         WHERE u.id = $1`,
        [userId]
    );
    return rows.length === 1 ? [rows[0].id] : [];
}

function teacherOwnsGroup(group, hrIds) {
    return hrIds.includes(group.teacherId) || (group.secondTeacherId && hrIds.includes(group.secondTeacherId));
}

async function listGroups(user) {
    return tx(async client => {
        const sync = await reconcile(client);
        const settings = await getSettings(client);
        let groups = (await loadGroups(client)).map(r => rowToGroup(r));
        if (user.role === 'teacher') {
            const hrIds = await hrIdsForUser(client, user.id);
            groups = groups.filter(g => teacherOwnsGroup(g, hrIds));
        }
        const { rows: counts } = await client.query(
            `SELECT m.group_id, m.status, COUNT(*)::int AS n FROM study_group_members m
             JOIN students s ON s.id = m.student_id
             WHERE m.status <> 'archived' GROUP BY m.group_id, m.status`
        );
        const byGroup = new Map();
        counts.forEach(r => {
            const c = byGroup.get(r.group_id) || { active: 0, frozen: 0 };
            c[r.status] = r.n;
            byGroup.set(r.group_id, c);
        });
        groups = groups.map(g => ({ ...g, counts: byGroup.get(g.id) || { active: 0, frozen: 0 } }));
        return { settings, groups, sync, today: todayTashkent() };
    });
}

async function getGroupDetail(id, user) {
    await ensureStudyTables();
    const client = await pool.connect();
    try {
        const { rows } = await client.query('SELECT * FROM study_groups WHERE id = $1 AND deleted_at IS NULL', [id]);
        if (!rows[0]) throw badRequest('Guruh topilmadi', 404);
        const group = rowToGroup(rows[0]);
        if (user.role === 'teacher' && !teacherOwnsGroup(group, await hrIdsForUser(client, user.id))) {
            throw badRequest("Bu guruh sizga biriktirilmagan", 403);
        }
        const { rows: members } = await client.query(
            `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra,
                    COALESCE(hm.name, sm.name, '') AS manager_name, COALESCE(hm.avatar, '') AS manager_avatar,
                    COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''), '') AS manager_id, COALESCE(l.id, '') AS lead_id
             FROM study_group_members m JOIN students s ON s.id = m.student_id
             LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
             LEFT JOIN sales_managers sm ON sm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
             LEFT JOIN hr_employees hm ON hm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
             WHERE m.group_id = $1 ORDER BY m.created_at`,
            [id]
        );
        const { rows: events } = await client.query(
            `SELECT * FROM study_group_events WHERE group_id = $1 ORDER BY created_at DESC, id DESC LIMIT 400`,
            [id]
        );
        const missed = await missedByStudent(client, id, todayTashkent(), group);
        // 3-bosqich: shu guruh a'zolari uchun hisoblar yetib olinadi, har o'quvchining umumiy balansi qo'shiladi
        const settings = await getSettings(client);
        const memberObjs = members.map(rowToMember);
        await accrueCharges(client, memberObjs, new Map([[group.id, group]]), settings);
        const visibleGroups = user.role === 'teacher' ? [...(await groupsForUser(client, user)).keys()] : null;
        const balances = await balancesFor(client, [...new Set(memberObjs.map(m => m.studentId))], visibleGroups);
        const course = settings.courses.find(c => c.id === group.courseId);
        const today = todayTashkent();
        return {
            group,
            members: memberObjs.map((m, i) => ({
                ...m,
                // 2026-12-16 (Abdulloh): har o'quvchining sotuv menejeri (kimniki)
                managerName: members[i]?.manager_name || '', managerId: members[i]?.manager_id || '', leadId: members[i]?.lead_id || '', managerAvatar: String(members[i]?.manager_avatar || '').startsWith('data:') ? '' : (members[i]?.manager_avatar || ''),
                missed30: missed.get(m.studentId) || 0,
                balance: balances.get(m.studentId)?.balance ?? 0,
                dueDate: balances.get(m.studentId)?.dueDate || '',
                hasLedger: Boolean(balances.get(m.studentId)?.hasLedger),
                price: effectivePrice(m, today), // null — narx yozilmagan
                discount: activeDiscount(m, today),
            })),
            events: events.map(rowToEvent),
            today: todayTashkent(),
            risk: { threshold: RISK_THRESHOLD, windowDays: RISK_WINDOW_DAYS },
            // Dars kunlari tarixi: tahrir oynasidagi «Qaysi sanadan?» chegaralari (server baribir tekshiradi)
            schedule: user.role === 'teacher' ? undefined : { lockedUntil: await scheduleLockedUntil(client, id, rows[0].data || {}), canBackdate: canBackdateSchedule(user) },
        };
    } finally {
        client.release();
    }
}

function rowToMember(r) {
    const extra = r.student_extra || {};
    // pg DATE ni mahalliy yarim tunda Date qilib beradi — toISOString (UTC) bir kun oldinga surib yuboradi
    const date = v => (v instanceof Date
        ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
        : (v ? String(v).slice(0, 10) : ''));
    return {
        id: r.id, groupId: r.group_id, studentId: r.student_id, status: r.status,
        startDate: date(r.start_date), endDate: date(r.end_date), data: r.data || {},
        name: r.student_name || '', phone: r.student_phone || '', parentPhone: extra.parentPhone || '',
        avatarUrl: require('./studentAvatar').effectiveStudentAvatar(extra, r.student_id, r.student_name) || '',
        // 2+6 o'quvchi (yagona manba: twoSixActivation.is26 — students.extra_data / a'zolik data.program)
        twoSix: require('./twoSixActivation').is26(extra, [r.data]),
        createdAt: r.created_at?.toISOString?.() || r.created_at,
    };
}

// 2+6 o'quvchi: guruh tegi '2+6' yoki o'quvchining o'zi 2+6 (twoSixActivation.is26) — ekranda alohida bo'lim + Face ID belgisi
const isTwoSixGroup = group => (group?.tags || []).includes('2+6');
const isTwoSixMember = (group, member) => isTwoSixGroup(group) || Boolean(member?.twoSix);
// Rahbar qarori: 2+6 o'quvchiga ham ustoz/yordamchi dars davomatini (study_attendance) belgilaydi — dars shu bilan yopiladi
// va maosh hisoblanadi. Face ID (twosix_faceid) — alohida belgi, uni faqat /api/v2/twosix/faceid/* (platforma, sotuv,
// qabulxona, admin) yozadi; ustoz ekranida u faqat ko'rish uchun. Shu sabab Face ID ustoz uchun doim «qulflangan».
const twoSixFaceLockedFor = user => ['teacher', 'assistant', 'yordamchi'].includes(user?.role);

// ── A'zolik amallari ──

async function roomCapacityCheck(client, group, settings, force) {
    // 2026-12-13: sig'im hech qachon qo'shishni to'smaydi (ekranda faqat «To'lgan» ko'rinadi)
    return;
    // eslint-disable-next-line no-unreachable
    const room = settings.rooms.find(r => r.id === group.roomId);
    if (!room?.capacity || force) return;
    const { rows: [c] } = await client.query(
        `SELECT COUNT(*)::int AS n FROM study_group_members m JOIN students s ON s.id = m.student_id
         WHERE m.group_id = $1 AND m.status = 'active'`, [group.id]
    );
    if (c.n >= room.capacity) {
        throw badRequest(`Diqqat! ${room.name} sig'imi to'ldi (${c.n}/${room.capacity}). Qo'shimcha joy yo'q`, 409,
            { code: 'ROOM_FULL', capacity: room.capacity, count: c.n });
    }
}

async function loadStudent(client, studentId) {
    const { rows } = await client.query('SELECT id, name, phone, group_name, subject, teacher_id, extra_data FROM students WHERE id = $1', [studentId]);
    if (!rows[0]) throw badRequest("O'quvchi topilmadi", 404);
    return rows[0];
}

async function otherLiveMemberships(client, studentId, exceptMemberId) {
    const { rows } = await client.query(
        `SELECT m.*, g.data AS group_data, g.sales_lang, g.sales_number FROM study_group_members m
         JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL
         WHERE m.student_id = $1 AND m.status <> 'archived' AND m.id <> $2`,
        [studentId, exceptMemberId || '']
    );
    return rows;
}

// O'quvchining asosiy guruh maydonlari (ustoz kabineti, davomat, maosh shu maydonlardan o'qiydi)
function studentFieldsForGroup(group, settings) {
    const course = settings.courses.find(c => c.id === group.courseId);
    const lang = course?.lang || '';
    const core = {
        group: group.salesLang ? salesGroupName(group.salesLang, group.salesNumber) : group.name,
        teacherId: group.teacherId || '',
        subject: lang,
    };
    const extra = { studyGroupId: group.id, status: 'active' };
    const snapshot = { number: group.salesNumber, days: group.days, timeStart: group.timeStart, timeEnd: addMinutes(group.timeStart, group.duration || DEFAULT_DURATION) };
    if (group.salesLang === 'pmt') Object.assign(extra, { pmtGroup: snapshot, mathTeacherId: group.secondTeacherId || '' });
    else if (group.salesLang) extra.englishGroup = snapshot;
    return { core, extra };
}

async function applyStudentPatch(client, studentId, { core = {}, extra = {} }) {
    const { rows: [row] } = await client.query(
        `UPDATE students SET
            group_name = COALESCE($2, group_name),
            teacher_id = COALESCE($3, teacher_id),
            subject = COALESCE(NULLIF($4, ''), subject),
            extra_data = COALESCE(extra_data, '{}'::jsonb) || $5::jsonb
         WHERE id = $1
         RETURNING id, group_name, teacher_id, subject, extra_data`,
        [studentId, core.group ?? null, core.teacherId ?? null, core.subject ?? '', JSON.stringify(extra)]
    );
    if (!row) return null;
    const e = row.extra_data || {};
    return {
        id: row.id, group: row.group_name, teacherId: row.teacher_id, subject: row.subject,
        ...Object.fromEntries(Object.keys(extra).map(k => [k, e[k]])),
    };
}

async function addMember(groupId, { studentId, startDate, force, monthlyPrice }, actor) {
    const price = parseMonthlyPrice(monthlyPrice);
    const settings = await getSettings();
    return tx(async client => {
        const group = rowToGroup(await lockGroup(client, groupId));
        if (group.status === 'finished') throw badRequest("Tugatilgan guruhga o'quvchi qo'shib bo'lmaydi");
        const student = await loadStudent(client, text(studentId, 100));
        const { rows: dup } = await client.query(
            `SELECT 1 FROM study_group_members WHERE group_id = $1 AND student_id = $2 AND status <> 'archived'`, [groupId, student.id]
        );
        if (dup.length) throw badRequest("O'quvchi bu guruhda allaqachon bor", 409);
        await roomCapacityCheck(client, group, settings, force);
        const start = isDate(startDate) ? startDate : todayTashkent();
        const id = newId('m_');
        const { rows: [row] } = await client.query(
            `INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data)
             VALUES ($1, $2, $3, 'active', $4, $5) RETURNING *`,
            [id, groupId, student.id, start, JSON.stringify({ addedBy: actor, ...(price === null ? {} : { discounts: [priceRecord(price, start, actor)] }) })]
        );
        const others = await otherLiveMemberships(client, student.id, id);
        const studentPatch = others.length ? null : await applyStudentPatch(client, student.id, studentFieldsForGroup(group, settings));
        await logEvent(client, { groupId, studentId: student.id, kind: 'member-added', text: `${student.name} guruhga qo'shildi (${start} dan)`, actor });
        return { member: rowToMember({ ...row, student_name: student.name, student_phone: student.phone, student_extra: student.extra_data }), studentPatch };
    });
}

// 2026-12-23 (Abdulloh): adashib chiqarilgan o'quvchini o'z o'rniga qaytarish — boshlangan sanasi, davomati va hisoblari o'zgarmaydi
async function restoreMember(groupId, memberId, actor) {
    const settings = await getSettings();
    return tx(async client => {
        const group = rowToGroup(await lockGroup(client, groupId));
        const m = await lockMember(client, groupId, memberId);
        if (m.status !== 'archived') throw badRequest("O'quvchi guruhda turibdi", 409);
        const { rows: dup } = await client.query(`SELECT 1 FROM study_group_members WHERE group_id = $1 AND student_id = $2 AND status <> 'archived'`, [groupId, m.student_id]);
        if (dup.length) throw badRequest("O'quvchi bu guruhda allaqachon bor", 409);
        const others = await otherLiveMemberships(client, m.student_id, memberId);
        if (others.length) throw badRequest("O'quvchi boshqa guruhda o'qiyapti", 409);
        const data = { ...(m.data || {}) };
        if (data.removal) { data.removalHistory = [...(data.removalHistory || []), { ...data.removal, restoredAt: new Date().toISOString(), restoredBy: actor }]; delete data.removal; }
        const { rows: [row] } = await client.query(`UPDATE study_group_members SET status = 'active', end_date = NULL, data = $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`, [memberId, JSON.stringify(data)]);
        const studentPatch = await applyStudentPatch(client, m.student_id, studentFieldsForGroup(group, settings));
        await logEvent(client, { groupId, studentId: m.student_id, kind: 'member-added', text: `${m.student_name} guruhga qaytarildi (davomati saqlangan)`, actor });
        return { member: rowToMember({ ...m, ...row }), studentPatch };
    });
}

async function lockMember(client, groupId, memberId) {
    const { rows } = await client.query(
        `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra
         FROM study_group_members m JOIN students s ON s.id = m.student_id
         WHERE m.id = $1 AND m.group_id = $2 FOR UPDATE OF m`,
        [memberId, groupId]
    );
    if (!rows[0]) throw badRequest("A'zolik topilmadi", 404);
    return rows[0];
}

function parseStudentArchive(body, today=todayTashkent()) {
    const validId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(value);
    const validRevision=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)
        && Number.isFinite(Date.parse(value))&&new Date(value).toISOString()===value;
    if(!body||typeof body!=='object'||Array.isArray(body)
        ||Object.keys(body).some(key=>!['reason','note','date','memberships'].includes(key))
        ||!REMOVAL_REASONS.includes(body.reason)||!isDate(body.date)||body.date>today
        ||body.note!==undefined&&(typeof body.note!=='string'||body.note.length>500||/[\x00-\x1f\x7f]/.test(body.note))
        ||!Array.isArray(body.memberships)||body.memberships.length<1||body.memberships.length>20)
        throw badRequest('Arxiv uchun sabab, sana va aniq a’zoliklarni ko‘rsating');
    const seen=new Set();
    for(const item of body.memberships){
        if(!item||typeof item!=='object'||Array.isArray(item)
            ||Object.keys(item).some(key=>!['groupId','memberId','revision'].includes(key))
            ||!validId(item.groupId)||!validId(item.memberId)||!validRevision(item.revision)
            ||seen.has(item.memberId))throw badRequest('Arxiv a’zoligi yoki versiyasi noto‘g‘ri');
        seen.add(item.memberId);
    }
    return {reason:body.reason,note:body.note?.trim()||'',date:body.date,
        memberships:body.memberships.slice().sort((a,b)=>a.groupId.localeCompare(b.groupId)||a.memberId.localeCompare(b.memberId))};
}

async function removeMemberInTx(client, groupId, memberId, { reason, note, date }, actor, expectedStudentId = null, expectedRevision = null) {
        const m = await lockMember(client, groupId, memberId);
        if(expectedStudentId!==null&&m.student_id!==expectedStudentId)throw badRequest('A’zolik boshqa talabaga tegishli',403);
        if(expectedRevision!==null&&m.updated_at?.toISOString?.()!==expectedRevision)
            throw badRequest('A’zolik o‘zgargan. Profilni yangilang.',409);
        if (m.status === 'archived') throw badRequest("O'quvchi allaqachon guruhdan chiqarilgan");
        const why = REMOVAL_REASONS.includes(reason) ? reason : 'Boshqa';
        const end = isDate(date) ? date : todayTashkent();
        if(expectedStudentId!==null&&m.start_date&&end<rowToMember(m).startDate)
            throw badRequest('Oxirgi dars sanasi a’zolik boshlanishidan oldin bo‘lishi mumkin emas');
        const removal = { reason: why, note: longText(note, 500), by: actor, at: new Date().toISOString() };
        const { rows: [row] } = await client.query(
            `UPDATE study_group_members SET status = 'archived', end_date = $2, data = data || $3::jsonb, updated_at = now()
             WHERE id = $1 RETURNING *`,
            [memberId, end, JSON.stringify({ removal })]
        );
        // v4: vaqtinchalik (Darsga yozildi) o'quvchi guruhdan chiqarilsa — lid avtomatik «Muvaffaqiyatsiz sotuv», sabab shu oynadagi
        if (m.data?.temporary && m.data?.fromLeadId) {
            const { rows: [ld] } = await client.query('SELECT id, language, extra_data FROM leads WHERE id = $1 AND deleted_at IS NULL', [m.data.fromLeadId]);
            if (ld && !ld.extra_data?.activeStudentId) {
                const why2 = `${why}${removal.note ? ' — ' + removal.note : ''}`;
                await client.query('SAVEPOINT enroll_lead');
                try {
                    await require('../db').upsertLeadWithClient(client, { id: ld.id, status: 'muvaffaqiyatsiz-sotuv', cancelReason: why2, failedSaleReason: why2,
                        enroll: { ...(ld.extra_data?.enroll || {}), removedAt: new Date().toISOString(), removedReason: why2 } }, ld.language, { actor: { name: actor }, requireVersion: false });
                    await client.query('RELEASE SAVEPOINT enroll_lead');
                } catch (e) { await client.query('ROLLBACK TO SAVEPOINT enroll_lead'); console.warn('[enroll] lead fail', e.code || e.message); }
            }
        }
        const others = await otherLiveMemberships(client, m.student_id, memberId);
        const studentPatch = others.length ? null
            : await applyStudentPatch(client, m.student_id, { extra: {
                status: why === "O'qishni tugatdi" ? 'graduated' : 'inactive', studyGroupId: '' } });
        await logEvent(client, {
            groupId, studentId: m.student_id, kind: 'member-removed',
            text: `${m.student_name} guruhdan chiqarildi: ${why}${removal.note ? ` — ${removal.note}` : ''}`, actor,
        });
        return { member: rowToMember({ ...m, ...row }), studentPatch };
}

async function removeMember(groupId, memberId, input, actor) {
    return tx(client=>removeMemberInTx(client,groupId,memberId,input,actor));
}

async function archiveStudentMemberships(studentId,body,user,actor) {
    if(typeof studentId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(studentId))throw badRequest('Talaba IDsi noto‘g‘ri');
    if(!['admin','rop','boshliq'].includes(user?.role))throw badRequest('Talabani arxivlashga ruxsat yo‘q',403);
    const input=parseStudentArchive(body);
    return tx(async client=>{
        const {rows:[student]}=await client.query('SELECT id,name FROM students WHERE id=$1 FOR UPDATE',[studentId]);
        if(!student)throw badRequest('Talaba topilmadi',404);
        const affected=[];
        for(const item of input.memberships){
            const result=await removeMemberInTx(client,item.groupId,item.memberId,input,actor,studentId,item.revision);
            affected.push({groupId:item.groupId,memberId:result.member.id,status:'archived'});
        }
        const audit=await logEvent(client,{studentId,kind:'student-archive',actor,
            text:`${student.name} uchun ${affected.length} ta guruh a’zoligi arxivlandi: ${input.reason}`,
            data:{reason:input.reason,note:input.note,date:input.date,memberships:affected}});
        return {studentId,affected,auditId:audit.id};
    });
}

async function freezeMember(groupId, memberId, { from, until, reason }, actor) {
    return tx(async client => {
        const m = await lockMember(client, groupId, memberId);
        if (m.status !== 'active') throw badRequest("Faqat faol o'quvchini muzlatish mumkin");
        const start = isDate(from) ? from : todayTashkent();
        const end = isDate(until) && until >= start ? until : '';
        const freeze = { from: start, until: end, reason: longText(reason, 300), by: actor, at: new Date().toISOString() };
        const history = [...(Array.isArray(m.data?.freezeHistory) ? m.data.freezeHistory : []), freeze];
        const { rows: [row] } = await client.query(
            `UPDATE study_group_members SET status = 'frozen', data = data || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
            [memberId, JSON.stringify({ freeze, freezeHistory: history })]
        );
        const others = (await otherLiveMemberships(client, m.student_id, memberId)).filter(o => o.status === 'active');
        const studentPatch = others.length ? null
            : await applyStudentPatch(client, m.student_id, { extra: { frozen: true, frozenAt: Date.now() } });
        await logEvent(client, {
            groupId, studentId: m.student_id, kind: 'member-frozen',
            text: `${m.student_name} muzlatildi: ${start}${end ? ` — ${end}` : ''}${freeze.reason ? ` (${freeze.reason})` : ''}`, actor,
        });
        return { member: rowToMember({ ...m, ...row }), studentPatch };
    });
}

async function trialMember(groupId, memberId, { from, on = true }, actor) {
    return tx(async client => {
        const m = await lockMember(client, groupId, memberId);
        if (!['active', 'frozen'].includes(m.status)) throw badRequest("Faqat jonli a’zolik uchun");
        const today = todayTashkent();
        const hist = Array.isArray(m.data?.trialHistory) ? m.data.trialHistory : [];
        const open = hist.length && !hist[hist.length - 1].endedAt;
        let next;
        if (on) { if (open) throw badRequest("O'quvchi allaqachon «Sinovda»"); next = [...hist, { from: isDate(from) ? from : today, by: actor, at: new Date().toISOString() }]; }
        else { if (!open) throw badRequest("O'quvchi «Sinovda» emas"); next = hist.map((f, i) => (i === hist.length - 1 ? { ...f, endedAt: today, endedBy: actor } : f)); }
        const { rows: [row] } = await client.query(`UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
            [memberId, JSON.stringify({ trialHistory: next, trial: on ? next[next.length - 1] : null })]);
        await logEvent(client, { groupId, studentId: m.student_id, kind: on ? 'member-trial' : 'member-trial-end', text: `${m.student_name}: ${on ? '«Sinovda» (oylik hisoblanmaydi)' : '«Faol» — sinov tugadi'}`, actor });
        return { member: rowToMember({ ...m, ...row }) };
    });
}

async function unfreezeMember(groupId, memberId, actor, { force = false } = {}) {
    const settings = await getSettings();
    return tx(async client => {
        const m = await lockMember(client, groupId, memberId);
        if (m.status !== 'frozen') throw badRequest("O'quvchi muzlatilmagan");
        const group = rowToGroup(await lockGroup(client, groupId));
        await roomCapacityCheck(client, group, settings, force);
        const today = todayTashkent();
        const history = (Array.isArray(m.data?.freezeHistory) ? m.data.freezeHistory : []).map((f, i, all) =>
            (i === all.length - 1 && !f.endedAt ? { ...f, endedAt: today } : f));
        const { rows: [row] } = await client.query(
            `UPDATE study_group_members SET status = 'active', data = (data - 'freeze') || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
            [memberId, JSON.stringify({ freezeHistory: history })]
        );
        const studentPatch = await applyStudentPatch(client, m.student_id, { extra: { frozen: false, frozenAt: null } });
        await logEvent(client, { groupId, studentId: m.student_id, kind: 'member-unfrozen', text: `${m.student_name} muzlatishdan chiqarildi`, actor });
        return { member: rowToMember({ ...m, ...row }), studentPatch };
    });
}

function parseBulkTransfer(body) {
    const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some(key => !['toGroupId', 'date', 'requestKey', 'memberships'].includes(key)))
        throw badRequest('Ommaviy ko‘chirish so‘rovi noto‘g‘ri');
    if (!validId(body.toGroupId)) throw badRequest('Yangi guruhni tanlang');
    if (!isDate(body.date)) throw badRequest('Ko‘chirish sanasini tekshiring');
    if (typeof body.requestKey !== 'string' || !/^[a-f0-9]{32}$/.test(body.requestKey))
        throw badRequest('Ommaviy amal kaliti noto‘g‘ri');
    if (!Array.isArray(body.memberships) || body.memberships.length < 2 || body.memberships.length > 50)
        throw badRequest('Ko‘chirish uchun 2–50 ta a’zolikni tanlang');
    const seen = new Set(), students = new Set();
    const memberships = body.memberships.map(item => {
        if (!item || typeof item !== 'object' || Array.isArray(item)
            || Object.keys(item).some(key => !['groupId', 'memberId', 'studentId'].includes(key))
            || !validId(item.groupId) || !validId(item.memberId) || !validId(item.studentId))
            throw badRequest('A’zolik ma’lumotlari noto‘g‘ri');
        if (item.groupId === body.toGroupId) throw badRequest('Boshqa guruhni tanlang');
        const pair = `${item.groupId}:${item.memberId}`;
        if (seen.has(pair) || students.has(item.studentId)) throw badRequest('Takror a’zolik yoki o‘quvchi tanlangan');
        seen.add(pair); students.add(item.studentId);
        return { groupId: item.groupId, memberId: item.memberId, studentId: item.studentId };
    }).sort((a, b) => `${a.groupId}:${a.memberId}`.localeCompare(`${b.groupId}:${b.memberId}`));
    return { toGroupId: body.toGroupId, date: body.date, requestKey: body.requestKey, memberships };
}

// v4: o'tkazishda vaqtinchalik holat, toifa va ochiq sinov (yangi guruhda shu kundan davom etadi) saqlanadi
function carryTemp(data, day, actor) {
    const d = data || {}; if (!d.temporary && !d.fromLeadId) return {};
    const out = {};
    for (const k of ['temporary', 'enroll', 'fromLeadId', 'program', 'confirmedAt']) if (d[k] !== undefined) out[k] = d[k];
    const hist = Array.isArray(d.trialHistory) ? d.trialHistory : [];
    if (hist.length && !hist[hist.length - 1].endedAt) { const t = { from: day, by: actor, at: new Date().toISOString(), reason: 'transfer' }; out.trialHistory = [t]; out.trial = t; }
    return out;
}

// Ko'chirilganda o'quvchining o'z narxi ham ko'chadi (ilgari yo'qolib, standart kurs narxiga qaytib qolardi)
function carryPrice(data, day) {
    const list = (Array.isArray(data?.discounts) ? data.discounts : []).filter(d => d && !d.removedAt && (!d.until || d.until >= day));
    return list.length ? { discounts: list } : {};
}

async function transferMemberInTx(client, settings, groupId, memberId, { toGroupId, date, force }, actor) {
        const m = await lockMember(client, groupId, memberId);
        if (!['active', 'frozen'].includes(m.status)) throw badRequest("Faqat jonli a’zolikni ko‘chirish mumkin", 409);
        if (!toGroupId || toGroupId === groupId) throw badRequest("Boshqa guruhni tanlang");
        const from = rowToGroup(await lockGroup(client, groupId));
        const target = rowToGroup(await lockGroup(client, toGroupId));
        if (target.status === 'finished') throw badRequest("Tugatilgan guruhga o'tkazib bo'lmaydi");
        const { rows: dup } = await client.query(
            `SELECT 1 FROM study_group_members WHERE group_id = $1 AND student_id = $2 AND status <> 'archived'`, [toGroupId, m.student_id]
        );
        if (dup.length) throw badRequest("O'quvchi tanlangan guruhda allaqachon bor", 409);
        await roomCapacityCheck(client, target, settings, force);
        const day = isDate(date) ? date : todayTashkent();
        const at = new Date().toISOString();
        // 3-bosqich: eski guruhdagi joriy davrning ishlatilmagan kunlari qaytariladi (yangi guruhda davr shu kundan boshlanadi)
        const credit = await transferCredit(client, rowToMember(m), from, settings, day, target.name, actor);
        await client.query(
            `UPDATE study_group_members SET status = 'archived', end_date = $2, data = data || $3::jsonb, updated_at = now() WHERE id = $1`,
            [memberId, day, JSON.stringify({ removal: { reason: "Boshqa guruhga o'tkazildi", by: actor, at }, transferTo: toGroupId })]
        );
        const newMemberId = newId('m_');
        const { rows: [row] } = await client.query(
            `INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data)
             VALUES ($1, $2, $3, 'active', $4, $5) RETURNING *`,
            [newMemberId, toGroupId, m.student_id, day, JSON.stringify({ transferFrom: groupId, addedBy: actor, ...carryPrice(m.data, day), ...carryTemp(m.data, day, actor) })]
        );
        // v4: vaqtinchalik (Darsga yozildi) o'quvchi — lid kartasidagi guruh yangilanadi
        if (m.data?.temporary && m.data?.fromLeadId) {
            await client.query(`UPDATE leads SET extra_data = jsonb_set(extra_data, '{enroll}', COALESCE(extra_data->'enroll','{}'::jsonb) || $2::jsonb, true), updated_at = now() WHERE id = $1`,
                [m.data.fromLeadId, JSON.stringify({ groupId: toGroupId, memberId: newMemberId, groupName: target.name || '', transferredAt: at })]);
        }
        const studentPatch = await applyStudentPatch(client, m.student_id, studentFieldsForGroup(target, settings));
        await logEvent(client, { groupId, studentId: m.student_id, kind: 'member-transferred', text: `${m.student_name} «${target.name}» guruhiga o'tkazildi (${day})${credit ? ` — ishlatilmagan kunlar uchun ${fmtSum(credit.amount)} so'm qaytarildi` : ''}`, actor });
        await logEvent(client, { groupId: toGroupId, studentId: m.student_id, kind: 'member-added', text: `${m.student_name} «${from.name}» guruhidan o'tkazildi (${day})`, actor });
        return { member: rowToMember({ ...row, student_name: m.student_name, student_phone: m.student_phone, student_extra: m.student_extra }), studentPatch };
}

async function transferMember(groupId, memberId, input, actor) {
    const settings = await getSettings();
    return tx(client => transferMemberInTx(client, settings, groupId, memberId, input, actor));
}

async function bulkTransferMembers(body, user, actor) {
    if (!user || !['admin', 'rop', 'boshliq'].includes(user.role) || !user.id) throw badRequest('Ruxsat yo‘q', 403);
    const input = parseBulkTransfer(body);
    const signature = JSON.stringify({ toGroupId: input.toGroupId, date: input.date, memberships: input.memberships });
    return tx(async client => {
        const { rows: [prior] } = await client.query(`SELECT data FROM study_group_events WHERE kind = 'bulk-transfer'
            AND data->>'requestKey' = $1 AND data->>'actorId' = $2 ORDER BY id DESC LIMIT 1`, [input.requestKey, user.id]);
        if (prior) {
            if (prior.data?.signature !== signature) throw badRequest('Amal kaliti boshqa ma’lumot bilan ishlatilgan', 409);
            return prior.data.result;
        }
        const settings = await getSettings(client);
        const target = rowToGroup(await lockGroup(client, input.toGroupId));
        if (target.status === 'finished' || input.date < todayTashkent()
            || target.startDate && input.date < target.startDate
            || target.endDate && input.date > target.endDate)
            throw badRequest('Yangi guruh muddati yoki ko‘chirish sanasi mos emas', 409);
        const transferred = [];
        for (const item of input.memberships) {
            const result = await transferMemberInTx(client, settings, item.groupId, item.memberId,
                { toGroupId: input.toGroupId, date: input.date, force: false }, actor);
            if (result.member.studentId !== item.studentId) throw badRequest('A’zolik o‘quvchisi o‘zgargan', 409);
            transferred.push({ studentId: item.studentId, fromGroupId: item.groupId,
                fromMemberId: item.memberId, toGroupId: input.toGroupId, toMemberId: result.member.id });
        }
        const output = { ok: true, toGroupId: input.toGroupId, date: input.date, transferred };
        await logEvent(client, { groupId: input.toGroupId, kind: 'bulk-transfer', actor,
            text: `${transferred.length} o‘quvchi ommaviy ko‘chirildi`,
            data: { actorId: user.id, requestKey: input.requestKey, signature, result: output } });
        return output;
    });
}

// ── Izohlar, guruh eslatmalari va vazifalar ──

async function addNote(groupId, { kind, studentId, text: body, dueAt }, actor) {
    if (!NOTE_KINDS.includes(kind)) throw badRequest("Noma'lum yozuv turi");
    const clean = longText(body, 2000);
    if (!clean) throw badRequest('Matnni kiriting');
    return tx(async client => {
        await lockGroup(client, groupId);
        if (studentId) {
            const { rows } = await client.query(`SELECT 1 FROM study_group_members WHERE group_id = $1 AND student_id = $2`, [groupId, studentId]);
            if (!rows.length) throw badRequest("O'quvchi bu guruhda emas", 404);
        }
        const data = kind === 'task'
            ? { dueAt: /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2})?$/.test(String(dueAt || '')) ? dueAt : '', done: false }
            : {};
        if (kind === 'task' && !data.dueAt) throw badRequest('Eslatma sanasini kiriting');
        return logEvent(client, { groupId, studentId: studentId || null, kind, text: clean, data, actor });
    });
}

async function setTaskDone(groupId, eventId, done, actor) {
    return tx(async client => {
        const { rows } = await client.query(
            `SELECT * FROM study_group_events WHERE id = $1 AND group_id = $2 AND kind = 'task' FOR UPDATE`, [eventId, groupId]
        );
        if (!rows[0]) throw badRequest('Eslatma topilmadi', 404);
        const data = { ...(rows[0].data || {}), done: Boolean(done), doneAt: done ? new Date().toISOString() : '', doneBy: done ? actor : '' };
        const { rows: [row] } = await client.query(
            `UPDATE study_group_events SET data = $2 WHERE id = $1 RETURNING *`, [eventId, JSON.stringify(data)]
        );
        return rowToEvent(row);
    });
}

async function groupAccessForUser(groupId, user, client = pool) {
    await ensureStudyTables();
    const { rows } = await client.query('SELECT * FROM study_groups WHERE id = $1 AND deleted_at IS NULL', [groupId]);
    if (!rows[0]) throw badRequest('Guruh topilmadi', 404);
    const group = rowToGroup(rows[0]);
    if (user.role === 'teacher' && !teacherOwnsGroup(group, await hrIdsForUser(client, user.id))) {
        throw badRequest("Bu guruh sizga biriktirilmagan", 403);
    }
    return group;
}

// ── 2-bosqich: davomat ──
// Holatlar: present (bor edi), absent (sababsiz yo'q), excused (sababli), late (kechikdi).
// Belgilash: faqat guruhning dars kunlarida, bugun yoki o'tgan sanaga, o'quvchi o'sha kuni guruhda bo'lsa
// va muzlatilmagan bo'lsa. Oxirgi 30 kunda 3 tadan ko'p dars qoldirgan (yo'q + sababli) o'quvchi —
// «xavf ostida»: ROP / admin / ustozga CRM bildirishnomasi chiqadi.
const ATTENDANCE_STATUSES = ['present', 'absent', 'excused', 'late'];
const ATTENDANCE_MISSED = ['absent', 'excused'];
const ATTENDANCE_LABELS = { present: 'bor edi', absent: 'darsga kelmadi', excused: 'sababli kelmadi', late: 'darsga kechikdi' };
const RISK_WINDOW_DAYS = 30;
const RISK_THRESHOLD = 3;
const MARK_ROLES = ['admin', 'rop', 'boshliq', 'teacher'];

function dateWeekday(date) {
    const w = new Date(`${date}T00:00:00Z`).getUTCDay();
    return w === 0 ? 7 : w;
}

function shiftDate(date, days) {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

function monthBounds(month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw badRequest("Oy noto'g'ri ko'rsatilgan");
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

// ── Dars kunlari tarixi (data.scheduleHistory) ──
// Rahbar qoidasi: guruh kunlari o'zgarsa ham eski davomat tarixi (va ustoz maoshi) o'z kuchida qoladi.
// [{ from: '' | 'YYYY-MM-DD', days, weekdays: [1..7], timeStart, duration, by, at }] — from bo'yicha o'sish tartibida;
// har yozuv o'z `from` kunidan keyingi yozuvning `from` kunigacha amal qiladi ('' — boshidan).
// Tarixi yo'q guruh — hozirgi `weekdays` bilan (orqaga moslik). Birinchi yozuvdan oldingi sanalar — birinchi yozuv bo'yicha.
// Kelajak sanadan rejalashtirish yo'q: `from` ≤ bugun, ya'ni bugun amaldagi yozuv = guruhning hozirgi kunlari.
const SCHEDULE_HISTORY_MAX = 60;
const WEEKDAY_SHORT = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'];
const weekdaysText = list => (Array.isArray(list) ? list : []).map(d => WEEKDAY_SHORT[d] || d).join('-') || 'hamma kun';
// Guruhdagi weekdays — massiv bo'lmasa yoki noto'g'ri qiymatlar bo'lsa xavfsiz: faqat 1..7 butun sonlar ([] — hamma kun)
const safeWeekdays = list => (Array.isArray(list) ? [...new Set(list.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 7))] : []);
const sameWeekdays = (a, b) => safeWeekdays(a).sort((x, y) => x - y).join() === safeWeekdays(b).sort((x, y) => x - y).join();

function normalizeScheduleEntry(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const from = raw.from === '' || raw.from === null || raw.from === undefined ? '' : (isDate(raw.from) ? raw.from : null);
    if (from === null) return null;
    const preset = GROUP_DAYS.includes(raw.days) ? raw.days : '';
    // weekdays: [] (aniq bo'sh, preset yo'q) — «hamma kun» davri (kunlari belgilanmagan eski guruh); seed yozuvi uchun
    const allDays = Array.isArray(raw.weekdays) && !raw.weekdays.length && !DAYS_WEEKDAYS[preset];
    const weekdays = Array.isArray(raw.weekdays) && raw.weekdays.length ? weekdaysFor('custom', raw.weekdays) : weekdaysFor(preset);
    if (!allDays && (!weekdays.length || (Array.isArray(raw.weekdays) && raw.weekdays.length !== weekdays.length))) return null;
    const days = allDays ? '' : Object.entries(DAYS_WEEKDAYS).find(([, w]) => sameWeekdays(w, weekdays))?.[0] || 'custom';
    const entry = { from, days, weekdays };
    if (isTime(raw.timeStart)) entry.timeStart = raw.timeStart;
    const duration = int(Number(raw.duration), 15, 360, null);
    if (duration) entry.duration = duration;
    if (text(raw.by, 120)) entry.by = text(raw.by, 120);
    if (text(raw.at, 40)) entry.at = text(raw.at, 40);
    return entry;
}

// Bir xil `from` — oxirgisi qoladi; tartiblanadi
function normalizeScheduleHistory(list) {
    const byFrom = new Map();
    for (const raw of Array.isArray(list) ? list : []) {
        const e = normalizeScheduleEntry(raw);
        if (e) byFrom.set(e.from, e);
    }
    return [...byFrom.values()].sort((a, b) => a.from.localeCompare(b.from)).slice(-SCHEDULE_HISTORY_MAX);
}

function scheduleHistoryOf(group) {
    return Array.isArray(group?.scheduleHistory) && group.scheduleHistory.length ? normalizeScheduleHistory(group.scheduleHistory) : [];
}

// Sanada amalda bo'lgan grafik: { from, days, weekdays, timeStart?, duration? }
function scheduleOn(group, date, history = scheduleHistoryOf(group)) {
    if (!history.length) {
        return { from: '', days: group?.days || '', weekdays: safeWeekdays(group?.weekdays),
            timeStart: group?.timeStart || '', duration: group?.duration || DEFAULT_DURATION };
    }
    let hit = history[0];
    for (const e of history) { if (e.from <= date) hit = e; else break; }
    return hit;
}

// Sanadagi dars kunlari (hafta kunlari 1=Du … 7=Ya) — barcha tarixiy hisoblar shu orqali
function daysOn(group, date, history) {
    return scheduleOn(group, date, history).weekdays;
}

// Oy bo'yicha aniq dars sanalari (data.lessonDateOverrides = { 'YYYY-MM': ['YYYY-MM-DD', …] }): berilgan oyda dars kunlari
// AYNAN shu ro'yxat (haftalik naqsh va boshlanish/tugash o'rniga) — jadvalda naqsh bilan ifodalab bo'lmaydigan oylar uchun.
function lessonDateOverride(group, month) {
    const list = group?.lessonDateOverrides?.[month];
    if (!Array.isArray(list) || !list.length) return null;
    return [...new Set(list.filter(d => isDate(d) && d.slice(0, 7) === month))].sort();
}

function isLessonWeekday(group, date, history) {
    const ov = lessonDateOverride(group, String(date).slice(0, 7));
    if (ov) return ov.includes(date);
    const wd = daysOn(group, date, history);
    return !wd.length || wd.includes(dateWeekday(date));
}

// Sana guruhning dars kunimi (boshlanish/tugash va sanadagi grafik) — lessonDates bilan bir xil qoida
function isLessonDate(group, date, history) {
    if (!isDate(date)) return false;
    const ov = lessonDateOverride(group, date.slice(0, 7));
    if (ov) return ov.includes(date);
    if (group?.startDate && date < group.startDate) return false;
    if (group?.endDate && date > group.endDate) return false;
    return isLessonWeekday(group, date, history);
}

// Oyning dars kunlari (sanadagi grafik va guruh boshlanish/tugash sanalari ichida)
function lessonDates(group, month) {
    const { start, end } = monthBounds(month);
    const ov = lessonDateOverride(group, month);
    if (ov) return ov;
    const history = scheduleHistoryOf(group);
    const out = [];
    for (let d = start; d <= end; d = shiftDate(d, 1)) {
        if (group.startDate && d < group.startDate) continue;
        if (group.endDate && d > group.endDate) continue;
        if (!isLessonWeekday(group, d, history)) continue;
        out.push(d);
    }
    return out;
}

// Guruh kunlari o'zgarganda tarixga yozish. Eski grafik (tarix bo'sh bo'lsa — from '' bilan) saqlanadi,
// `from` va undan keyingi yozuvlar yangi grafik bilan almashtiriladi. Kunlar o'zgarmagan bo'lsa — null.
function scheduleChange(prevData, nextData, { effectiveFrom, actor = '', today = todayTashkent(), at = new Date().toISOString() } = {}) {
    if (sameWeekdays(prevData?.weekdays, nextData?.weekdays)) return null;
    const from = effectiveFrom === undefined || effectiveFrom === null || effectiveFrom === '' ? today : String(effectiveFrom);
    if (!isDate(from)) throw badRequest("«Qaysi sanadan» sanasi noto'g'ri");
    if (from > today) throw badRequest("Dars kunlarini kelajak sanadan o'zgartirib bo'lmaydi — bugun yoki o'tgan sanani tanlang");
    let history = scheduleHistoryOf(prevData);
    if (!history.length) {
        // Eski xulq aynan saqlanadi: weekdays bo'sh/massiv emas — «hamma kun» davri (seed yo'qolmaydi)
        const prevWeekdays = safeWeekdays(prevData?.weekdays);
        const seed = normalizeScheduleEntry({ from: '', days: prevWeekdays.length ? prevData?.days : '', weekdays: prevWeekdays,
            timeStart: prevData?.timeStart, duration: prevData?.duration });
        if (seed) history = [seed];
    }
    const previous = scheduleOn(prevData, from, history).weekdays;
    history = history.filter(e => e.from < from);
    const entry = normalizeScheduleEntry({ from, days: nextData.days, weekdays: nextData.weekdays,
        timeStart: nextData.timeStart, duration: nextData.duration, by: actor, at });
    if (!entry) throw badRequest('Dars kunlarini tanlang');
    const last = history[history.length - 1];
    if (!last || !sameWeekdays(last.weekdays, entry.weekdays)) history.push(entry);
    return { from, previous, next: entry.weekdays, history: history.slice(-SCHEDULE_HISTORY_MAX) };
}

// O'quvchi shu sanada muzlatilganmi (hozirgi va o'tgan muzlatishlar)
function isFrozenOn(member, date) {
    const history = Array.isArray(member?.data?.freezeHistory) ? member.data.freezeHistory : [];
    return history.some(f => f?.from && date >= f.from && (!f.until || date <= f.until) && (!f.endedAt || date < f.endedAt));
}

// 2026-12-13: «Sinovda» — guruhdagi o'quvchi sinov davrida; shu kunlar uchun oylik hisoblanmaydi (davomat belgilanadi)
function isTrialOn(member, date) {
    const history = Array.isArray(member?.data?.trialHistory) ? member.data.trialHistory : [];
    return history.some(f => f?.from && date >= f.from && (!f.endedAt || date < f.endedAt));
}

function memberCoversDate(member, date) {
    if (member.endDate && member.data?.transferTo && date >= member.endDate) return false;
    return (!member.startDate || member.startDate <= date) && (!member.endDate || member.endDate >= date);
}

function rowToMark(r) {
    const d = r.date instanceof Date
        ? `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, '0')}-${String(r.date.getDate()).padStart(2, '0')}`
        : String(r.date).slice(0, 10);
    return { studentId: r.student_id, date: d, status: r.status, note: r.note || '', markedBy: r.marked_by || '', markedAt: r.marked_at?.toISOString?.() || r.marked_at };
}

async function getAttendance(groupId, month, user) {
    const group = await groupAccessForUser(groupId, user);
    const { start, end } = monthBounds(month);
    const [{ rows }, { rows: memRows }] = await Promise.all([
        pool.query(`SELECT * FROM study_attendance WHERE group_id = $1 AND date BETWEEN $2 AND $3`, [groupId, start, end]),
        pool.query(`SELECT m.student_id, m.data, s.extra_data AS student_extra FROM study_group_members m JOIN students s ON s.id = m.student_id
                    WHERE m.group_id = $1 AND m.status <> 'archived'`, [groupId]),
    ]);
    // 2+6 o'quvchilar va ularning Face ID belgilari (twosix_faceid) — ustoz ekranlarida «faqat ko'rish» bo'limi uchun
    const twoSixIds = memRows.filter(r => isTwoSixMember(group, { twoSix: require('./twoSixActivation').is26(r.student_extra || {}, [r.data]) })).map(r => r.student_id);
    let face = [];
    if (twoSixIds.length) {
        try {
            const { rows: fr } = await pool.query(`SELECT student_id, date::text AS date, source FROM twosix_faceid
                WHERE student_id = ANY($1) AND revoked_at IS NULL AND date BETWEEN $2 AND $3`, [twoSixIds, start, end]);
            face = fr.map(r => ({ studentId: r.student_id, date: r.date, source: r.source }));
        } catch (e) { if (e.code !== '42P01') throw e; }
    }
    // Markaz dam olish kunlari davomat jadvalida ko'rinmaydi (hisob-kitob lessonDates bo'yicha qoladi)
    const lessons = lessonDates(group, month).filter(d => !require('./holidays').isHoliday(d));
    const marks = rows.map(rowToMark);
    // Dars kuni bo'lmagan sanadagi MAVJUD belgilar (masalan kunlar o'zgarishidan yoki sinxrondan) — oynada alohida, o'chirish/o'zgartirish uchun
    const offDays = [...new Set(marks.map(m => m.date).filter(d => !lessons.includes(d)))].sort();
    return { month, lessons, offDays, marks, today: todayTashkent(),
        twoSix: { groupTag: isTwoSixGroup(group), studentIds: twoSixIds, face, faceLocked: twoSixFaceLockedFor(user), locked: false } };
}

// Qoldirilgan darslar (xavf): faqat dars kunlaridagi belgilar — dars kuni bo'lmagan sanadagi belgi sanalmaydi
async function missedCount(client, groupId, studentId, today = todayTashkent(), group = null) {
    return (await missedByStudent(client, groupId, today, group)).get(studentId) || 0;
}

async function loadMembersOfStudent(client, groupId, studentId) {
    const { rows } = await client.query(
        `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra
         FROM study_group_members m JOIN students s ON s.id = m.student_id
         WHERE m.group_id = $1 AND m.student_id = $2`, [groupId, studentId]
    );
    return rows.map(rowToMember);
}

// offDayMark — shu sanada MAVJUD belgi bor: dars kuni bo'lmasa ham uni o'zgartirish/o'chirish mumkin (yangi off-day belgi — yo'q)
function checkLessonDate(group, date, today, { offDayMark = false } = {}) {
    if (!isDate(date)) throw badRequest("Sana noto'g'ri");
    if (date > today) throw badRequest("Kelajakdagi darsga davomat qo'yib bo'lmaydi");
    if (offDayMark) return;
    const ov = lessonDateOverride(group, date.slice(0, 7));
    if (ov) { if (!ov.includes(date)) throw badRequest('Bu kun guruhning dars kuni emas'); return; }
    if (group.startDate && date < group.startDate) throw badRequest('Guruh bu sanada hali boshlanmagan');
    if (group.endDate && date > group.endDate) throw badRequest('Guruh bu sanada tugagan');
    // Sanadagi grafik bo'yicha (dars kunlari tarixi): eski davrdagi dars kuniga ham belgi qo'yiladi/o'zgartiriladi
    if (!isLessonWeekday(group, date)) throw badRequest('Bu kun guruhning dars kuni emas');
}

async function auditAttendance(client, groupId, member, date, previous, next, actor, bulk = false) {
    if ((previous?.status || '') === (next?.status || '') && (previous?.note || '') === (next?.note || '')) return;
    const label = value => ATTENDANCE_LABELS[value] || 'belgilanmagan';
    await logEvent(client, {
        groupId, studentId: member.studentId, kind: 'attendance', actor,
        text: `${member.name}: ${date} — ${label(previous?.status)} → ${label(next?.status)}`,
        data: { date, previousStatus: previous?.status || '', previousNote: previous?.note || '',
            status: next?.status || '', note: next?.note || '', bulk },
    });
}

async function markAttendance(groupId, { studentId, date, status, note }, user, actor) {
    await groupAccessForUser(groupId, user);
    if (user.role === 'sales_manager') {
        const { rows: [own] } = await pool.query(`SELECT 1 FROM students s
            LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id'
            JOIN user_sales_manager_links k ON k.user_id = $2
            WHERE s.id = $1 AND COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) = k.manager_id LIMIT 1`, [String(studentId || ''), user.id]);
        if (!own) throw badRequest("Bu o'quvchi sizniki emas — faqat o'zingiz olib kelgan o'quvchiga davomat qilasiz", 403);
    }
    const today = todayTashkent();
    checkLessonDate({}, date, today, { offDayMark: true }); // sana/kelajak; dars kuni — tranzaksiyada (mavjud belgi bilan)
    const clear = !status;
    if (!clear && !ATTENDANCE_STATUSES.includes(status)) throw badRequest("Davomat holati noto'g'ri");
    const result = await tx(async client => {
        // Serialize a day's single/bulk edits, including the initially absent row.
        await lockGroup(client, groupId);
        const group = await groupAccessForUser(groupId, user, client);
        const sid = text(studentId, 100);
        const { rows: prevRows } = await client.query(
            `SELECT * FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date = $3`, [groupId, sid, date]
        );
        const prev = prevRows[0] ? rowToMark(prevRows[0]) : null;
        // Dars kuni bo'lmagan sanada faqat mavjud belgini o'zgartirish/o'chirish mumkin
        const offDay = !isLessonDate(group, date);
        checkLessonDate(group, date, today, { offDayMark: offDay && Boolean(prev) });
        const members = await loadMembersOfStudent(client, groupId, sid);
        let member = members.find(m => memberCoversDate(m, date));
        // A'zolik davri tashqarisidagi off-day belgi — faqat o'chiriladi (UI ham faqat «o'chirish» beradi)
        if (!member && offDay && prev && clear) member = members[0] || { studentId: sid, name: '' };
        if (!member && offDay && prev) throw badRequest("O'quvchi bu sanada guruhda bo'lmagan — dars kuni bo'lmagan sanadagi bu belgini faqat o'chirish mumkin", 409);
        if (!member) throw badRequest("O'quvchi bu sanada guruhda bo'lmagan", 404);
        if (!clear && !offDay && isFrozenOn(member, date)) throw badRequest("O'quvchi bu sanada muzlatilgan");
        let mark = null;
        if (clear) {
            await client.query(`DELETE FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date = $3`, [groupId, member.studentId, date]);
        } else {
            const { rows: [row] } = await client.query(
                `INSERT INTO study_attendance (group_id, student_id, date, status, note, marked_by, marked_at)
                 VALUES ($1, $2, $3, $4, $5, $6, now())
                 ON CONFLICT (group_id, student_id, date) DO UPDATE SET status = EXCLUDED.status, note = EXCLUDED.note,
                     marked_by = EXCLUDED.marked_by, marked_at = now()
                 RETURNING *`,
                [groupId, member.studentId, date, status, longText(note, 300), actor]
            );
            mark = rowToMark(row);
        }
        await auditAttendance(client, groupId, member, date, prev, mark, actor);
        const missed = await missedCount(client, groupId, member.studentId, today, group);
        let notify = null;
        // Dars kuni bo'lmagan sanadagi belgi «Kelmadi» qilinsa — ota-onaga xabar yo'q (risk ham sanamaydi)
        if (!clear && !offDay && status === 'absent' && prev?.status !== 'absent') {
            notify = await logEvent(client, {groupId,studentId:member.studentId,kind:'absence-job',actor:'Tizim',
                text:'Davomat xabari navbatga qo‘yildi',data:{date}});
        }
        return { mark, missed, atRisk: missed > RISK_THRESHOLD, notify };
    });
    // 4-bosqich: «Yo'q» belgilanganda ota-onaga xabar (sozlamada yoqilgan bo'lsa) — javobni kutdirmaydi
    const { notify, ...response } = result;
    if (notify && process.env.STUDY_SCHEDULER !== 'off') {
        runAbsenceJobs().catch(err => console.warn('[guruhlar] ota-onaga xabar:', err.message));
    }
    return response;
}

// Ustun sarlavhasi: shu kuni belgilanmagan barcha (muzlatilmagan) o'quvchilarni «bor edi» qilish
async function markAllPresent(groupId, { date }, user, actor) {
    const group = await groupAccessForUser(groupId, user);
    const today = todayTashkent();
    checkLessonDate(group, date, today);
    return tx(async client => {
        await lockGroup(client, groupId);
        checkLessonDate(await groupAccessForUser(groupId, user, client), date, today);
        const { rows } = await client.query(
            `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra
             FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.group_id = $1`, [groupId]
        );
        // «Hammasi keldi» 2+6 o'quvchilarni ham belgilaydi (faqat study_attendance; Face ID — twosix_faceid ga tegmaydi)
        const eligible = new Map(rows.map(rowToMember).filter(m => memberCoversDate(m, date) && !isFrozenOn(m, date)).map(m => [m.studentId, m]));
        let count = 0;
        for (const m of eligible.values()) {
            const res = await client.query(
                `INSERT INTO study_attendance (group_id, student_id, date, status, marked_by) VALUES ($1, $2, $3, 'present', $4)
                 ON CONFLICT DO NOTHING RETURNING *`, [groupId, m.studentId, date, actor]
            );
            count += res.rowCount;
            if (res.rowCount) await auditAttendance(client, groupId, m, date, null, rowToMark(res.rows[0]), actor, true);
        }
        return { count };
    });
}

// Xavf ostidagi o'quvchilar (oxirgi 30 kunda 3 tadan ko'p qoldirgan) — ROP / admin / boshliq hammasini, ustoz o'z guruhlarini ko'radi
async function getAlerts(user) {
    await ensureStudyTables();
    const today = todayTashkent();
    // Har belgi alohida olinadi: dars kuni bo'lmagan sanadagi belgi (dars kunlari tarixi bo'yicha) sanalmaydi
    const { rows: marks } = await pool.query(
        `SELECT a.group_id, a.student_id, a.date::text AS date, g.data AS group_data, s.name AS student_name
         FROM study_attendance a
         JOIN study_groups g ON g.id = a.group_id AND g.deleted_at IS NULL
         JOIN students s ON s.id = a.student_id
         WHERE a.status = ANY($1) AND a.date > $2 AND a.date <= $3
           AND EXISTS (SELECT 1 FROM study_group_members m WHERE m.group_id = a.group_id AND m.student_id = a.student_id AND m.status <> 'archived')`,
        [ATTENDANCE_MISSED, shiftDate(today, -RISK_WINDOW_DAYS), today]
    );
    const agg = new Map();
    for (const r of marks) {
        if (!isLessonDate(r.group_data || {}, r.date)) continue;
        const k = `${r.group_id}|${r.student_id}`;
        const a = agg.get(k) || { ...r, missed: 0, last_date: '' };
        a.missed += 1;
        if (r.date > a.last_date) a.last_date = r.date;
        agg.set(k, a);
    }
    const rows = [...agg.values()].filter(r => r.missed > RISK_THRESHOLD).sort((a, b) => b.missed - a.missed);
    let alerts = rows.map(r => ({
        groupId: r.group_id, groupName: r.group_data?.name || '', teacherId: r.group_data?.teacherId || '', secondTeacherId: r.group_data?.secondTeacherId || '',
        studentId: r.student_id, studentName: r.student_name || '', missed: r.missed, lastDate: r.last_date,
    }));
    if (user.role === 'teacher') {
        const hrIds = await hrIdsForUser(pool, user.id);
        alerts = alerts.filter(a => hrIds.includes(a.teacherId) || (a.secondTeacherId && hrIds.includes(a.secondTeacherId)));
    }
    return { alerts, threshold: RISK_THRESHOLD, windowDays: RISK_WINDOW_DAYS };
}

// Guruh profilida har o'quvchi yonida: oxirgi 30 kunda nechta dars qoldirgani
async function missedByStudent(client, groupId, today = todayTashkent(), group = null) {
    const g = group || (await client.query('SELECT data FROM study_groups WHERE id = $1', [groupId])).rows[0]?.data || {};
    const { rows } = await client.query(
        `SELECT student_id, date::text AS date FROM study_attendance
         WHERE group_id = $1 AND status = ANY($2) AND date > $3 AND date <= $4`,
        [groupId, ATTENDANCE_MISSED, shiftDate(today, -RISK_WINDOW_DAYS), today]
    );
    const history = scheduleHistoryOf(g);
    const out = new Map();
    for (const r of rows) if (isLessonDate(g, r.date, history)) out.set(r.student_id, (out.get(r.student_id) || 0) + 1);
    return out;
}

// ── 3-bosqich: to'lovlar va avtomatik hisob ──
// study_ledger: charge (30 kunlik davr uchun hisob, −), payment (kassa, +), credit (o'tkazishda ishlatilmagan kunlar, +).
// Davr o'quvchining guruhdagi birinchi kunidan boshlab faol kunlar bilan sanaladi: muzlatilgan kunlar hisobga
// kirmaydi (davr «to'xtab turadi»). Har yangi davr boshida narx (chegirma bo'lsa — chegirmali) hisobga yoziladi,
// lekin faqat hisob boshlanish sanasidan (billing.startDate) keyingi davrlar. Balans = to'lov + kredit − hisob;
// manfiy bo'lsa o'quvchi qarzdor (qizil nuqta). Hisoblar o'qishda «yetib olinadi» (takrorlanmaydi: unique index).
const PAYMENT_METHODS = ['cash', 'card', 'payme', 'click', 'bank'];
const PAYMENT_METHOD_LABELS = { cash: 'Naqd', card: 'Karta', payme: 'Payme', click: 'Click', bank: "Bank o'tkazmasi", yonda: 'Yonda (2+6)' };
const BILLING_PERIOD_DAYS = 30;
const PAYMENT_MIN = 1000;
const PAYMENT_MAX = 100000000;

const fmtSum = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

async function billingStartDate(client) {
    const settings = await getSettings(client);
    if (settings.billing.startDate) return settings.billing.startDate;
    const today = todayTashkent();
    await client.query(
        `INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [SETTINGS_KEY, JSON.stringify(normalizeSettings({ ...settings, billing: { startDate: today } }))]
    );
    return today;
}

// O'quvchining O'Z oylik narxi (data.discounts). Kurs/guruhning standart narxi YO'Q (Abdulloh, 2026-12-23):
// narx yozilmagan bo'lsa null — bunday o'quvchiga hisob ham, qarz ham yozilmaydi.
function effectivePrice(member, date) {
    const hit = activeDiscount(member, date);
    if (hit) return Number(hit.price) || 0;
    // Sana birinchi narxdan oldin (masalan boshlanish sanasi orqaga surilgan) — o'sha birinchi narx
    const live = (Array.isArray(member?.data?.discounts) ? member.data.discounts : []).filter(d => d && !d.removedAt && d.from).sort((a, b) => String(a.from).localeCompare(String(b.from)));
    return live.length && date < live[0].from ? Number(live[0].price) || 0 : null;
}

// Kiritilayotgandagi narx: '' / null / undefined — narx hali aytilmagan (null)
function parseMonthlyPrice(value) {
    if (value === undefined || value === null || value === '') return null;
    const n = Number(value);
    if (!Number.isSafeInteger(n) || n < 0 || n > PAYMENT_MAX || (n > 0 && n < 1000)) throw badRequest("Oylik narx noto'g'ri");
    return n;
}
const priceRecord = (price, from, actor, reason = 'Oylik narx') => ({ id: newId('d_'), price, from, until: '', reason, by: actor, at: new Date().toISOString() });

function activeDiscount(member, date) {
    const discounts = Array.isArray(member?.data?.discounts) ? member.data.discounts : [];
    return [...discounts].reverse().find(d => d && !d.removedAt && d.from <= date && (!d.until || date <= d.until)) || null;
}

// A'zolikning oxirgi hisoblanadigan kuni: bugun, guruh tugashi, chiqarilgan bo'lsa — chiqish kunidan oldingi kun
function billingWindow(member, group, today, billingStart) {
    let first = member.startDate || billingStart;
    if (group.startDate && first < group.startDate) first = group.startDate;
    let last = today;
    if (group.endDate && group.endDate < last) last = group.endDate;
    if (member.status === 'archived' && member.endDate) {
        // o'tkazilganda o'tkazish kuni yangi guruhga tegishli; chiqarilganda oxirgi dars kuni hisobga kiradi
        const until = member.data?.transferTo ? shiftDate(member.endDate, -1) : member.endDate;
        if (until < last) last = until;
    }
    return { first, last };
}

// Davr boshlanish kunlari: [{ periodIndex, date }] — muzlatilgan kunlar sanalmaydi
function chargeSchedule(member, first, last) {
    const out = [];
    if (!first || !last || first > last) return out;
    let active = 0;
    for (let d = first; d <= last; d = shiftDate(d, 1)) {
        if (isFrozenOn(member, d) || isTrialOn(member, d)) continue;
        if (active % BILLING_PERIOD_DAYS === 0) out.push({ periodIndex: active / BILLING_PERIOD_DAYS, date: d });
        active++;
    }
    return out;
}

function activeDaysBetween(member, first, last) {
    let active = 0;
    for (let d = first; d <= last; d = shiftDate(d, 1)) if (!isFrozenOn(member, d) && !isTrialOn(member, d)) active++;
    return active;
}

// Kutilgan davrlar bilan solishtiradi: yo'qlari yoziladi; endi amalda bo'lmagan (o'tkazish / muzlatish / chiqish
// sababli) yoki sanasi siljigan davr hisobi avtomatik bekor qilinadi — o'quvchi ikki marta to'lamaydi
async function accrueCharges(client, members, groupsById, settings, today = todayTashkent()) {
    const billingStart = await billingStartDate(client);
    let inserted = 0;
    for (const m of members) {
        const group = groupsById.get(m.groupId);
        if (!group) continue;
        const course = settings.courses.find(c => c.id === group.courseId);
        const { first, last } = billingWindow(m, group, today, billingStart);
        // Boshlanish sanasi noma'lum (sotuvdan avtomatik qo'shilgan) o'quvchi uchun joriy davr eski tizimda to'langan deb
        // hisoblanadi — birinchi hisob 30 kundan keyin yoziladi (yuklangan kuniyoq hamma qarzdor bo'lib qolmasin)
        // data.billFrom — migratsiya orqali qo'shilgan a'zolik (masalan PMT sinov → a'zo): shu sanadan oldin
        // boshlangan davrlar eski tizimda hisoblangan deb olinadi, o'tgan oylar uchun qarz yozilmaydi
        const billFrom = isDate(m.data?.billFrom) ? m.data.billFrom : '';
        const expected = new Map(chargeSchedule(m, first, last)
            .filter(p => p.date >= billingStart && (m.startDate || p.periodIndex > 0) && (!billFrom || p.date >= billFrom))
            .map(p => [p.periodIndex, p.date]));
        const { rows: existing } = await client.query(
            `SELECT id, period_index, date, created_by FROM study_ledger WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL`, [m.id]
        );
        for (const row of existing) {
            const date = rowToMark({ date: row.date }).date;
            // 2+6 / Kelajak kasblari o'quvchisiga narxsiz (eski standart kurs narxi bilan) yozilgan avtomatik hisob — bekor
            const program = m.data?.program === '2+6' || m.twoSix || ['2+6', 'kk'].includes(m.data?.enroll?.category);
            if (program && row.created_by === 'Tizim' && effectivePrice(m, date) === null) {
                await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = 'Tizim', void_reason = $2 WHERE id = $1`,
                    [row.id, "O'quvchiga narx yozilmagan — standart kurs narxi bekor qilindi"]);
                continue;
            }
            if (expected.get(row.period_index) === date) {
                expected.delete(row.period_index);
                continue;
            }
            await client.query(
                `UPDATE study_ledger SET voided_at = now(), voided_by = 'Tizim', void_reason = $2 WHERE id = $1`,
                [row.id, "Davr o'zgardi (o'tkazish, muzlatish yoki chiqish)"]
            );
        }
        for (const [periodIndex, date] of expected) {
            const amount = effectivePrice(m, date);
            if (amount === null) continue; // narx yozilmagan — hisob yo'q; narx kiritilganda shu davr ham yoziladi
            const res = await client.query(
                `INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by)
                 VALUES ($1, $2, $3, 'charge', $4, $5, $6, $7, 'Tizim') ON CONFLICT DO NOTHING`,
                [m.studentId, m.groupId, m.id, amount, periodIndex, date,
                    `${group.name} — ${periodIndex + 1}-davr`]
            );
            inserted += res.rowCount;
        }
    }
    return inserted;
}

function rowToEntry(r) {
    return {
        id: String(r.id), studentId: r.student_id, groupId: r.group_id || '', memberId: r.member_id || '', kind: r.kind,
        amount: Number(r.amount), periodIndex: r.period_index, date: rowToMark({ date: r.date }).date, method: r.method || '',
        note: r.note || '', createdBy: r.created_by || '', createdAt: r.created_at?.toISOString?.() || r.created_at,
        voided: Boolean(r.voided_at), voidedBy: r.voided_by || '', voidReason: r.void_reason || '',
    };
}

// Talaba balansi: FIFO bo'yicha eng eski to'lanmagan hisob sanasi — «to'lov muddati»
function summarizeLedger(entries) {
    const live = entries.filter(e => !e.voided).sort((a, b) => a.date.localeCompare(b.date) || Number(a.id) - Number(b.id));
    // adjust — boshqa tizimdan (modme) ko'chirilgan boshlang'ich balans: musbat — oldindan to'lov, manfiy — qarz
    const charges = live.filter(e => e.kind === 'charge' || e.kind === 'debit' || (e.kind === 'adjust' && e.amount < 0)).map(e => (e.kind === 'adjust' ? { ...e, amount: -e.amount } : e));
    const credits = live.filter(e => e.kind === 'payment' || e.kind === 'credit' || (e.kind === 'adjust' && e.amount > 0));
    const refunds = live.filter(e => e.kind === 'refund');
    const charged = charges.reduce((s, e) => s + e.amount, 0);
    const refunded = refunds.reduce((s, e) => s + e.amount, 0);
    const paid = credits.reduce((s, e) => s + e.amount, 0) - refunded;
    let covered = paid;
    let dueDate = '';
    for (const c of charges) {
        if (covered >= c.amount) covered -= c.amount;
        else { dueDate = c.date; break; }
    }
    const payments = live.filter(e => e.kind === 'payment');
    return {
        charged, paid, grossReceived: payments.reduce((s,e)=>s+e.amount,0), refunded,
        manualDebit: live.filter(e=>e.kind==='debit').reduce((s,e)=>s+e.amount,0),
        balance: paid - charged, dueDate: paid - charged < 0 ? dueDate : '',
        lastPaymentDate: payments.length ? payments[payments.length - 1].date : '',
        lastChargeDate: charges.length ? charges[charges.length - 1].date : '',
        hasLedger: live.length > 0,
    };
}

async function balancesFor(client, studentIds = null, groupIds = null) {
    const where = [], params = [];
    if (studentIds) { params.push(studentIds); where.push(`student_id = ANY($${params.length})`); }
    if (groupIds) { params.push(groupIds); where.push(`COALESCE(a.group_id, l.group_id) = ANY($${params.length})`); }
    // to'lov atributi (study_payment_attribution) bo'lsa — samarali guruh/a'zolik (oxirgi ustun nomi ustun turadi)
    const { rows } = await client.query(`SELECT l.*, COALESCE(a.group_id, l.group_id) AS group_id, COALESCE(a.member_id, l.member_id) AS member_id
        FROM study_ledger l LEFT JOIN study_payment_attribution a ON a.ledger_id = l.id${where.length ? ' WHERE ' + where.join(' AND ').replace(/\bstudent_id =/, 'l.student_id =') : ''}`, params);
    const byStudent = new Map();
    rows.map(rowToEntry).forEach(e => {
        if (!byStudent.has(e.studentId)) byStudent.set(e.studentId, []);
        byStudent.get(e.studentId).push(e);
    });
    return new Map([...byStudent].map(([id, entries]) => [id, summarizeLedger(entries)]));
}

async function loadLiveMembers(client, where = '', params = []) {
    const { rows } = await client.query(
        `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra
         FROM study_group_members m
         JOIN students s ON s.id = m.student_id
         JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL
         ${where}`, params
    );
    return rows.map(rowToMember);
}

async function groupsMap(client) {
    return new Map((await loadGroups(client)).map(r => [r.id, rowToGroup(r)]));
}

async function groupsForUser(client, user) {
    if (!['admin', 'rop', 'boshliq', 'sales_manager', 'teacher'].includes(user?.role)) throw badRequest("Ruxsat yo'q", 403);
    const groups = await groupsMap(client);
    if (user.role !== 'teacher') return groups;
    const hrIds = await hrIdsForUser(client, user.id);
    return new Map([...groups].filter(([, g]) => teacherOwnsGroup(g, hrIds)));
}

// «Qarzdorlar» va ro'yxatlar uchun: barcha o'quvchilar balansi (avval hisoblar yetib olinadi)
// 2-vazifa, 7-bosqich: kunlik yakun uchun o'quv jarayoni kesimi (21:00 hisoboti va guruh xabarlari)
async function dailySummary(date = todayTashkent()) {
    await ensureStudyTables();
    const tomorrow = shiftDate(date, 1);
    const [groupsRes, attRes, payRes, newRes] = await Promise.all([
        pool.query('SELECT * FROM study_groups WHERE deleted_at IS NULL'),
        pool.query('SELECT group_id, status FROM study_attendance WHERE date = $1', [date]),
        pool.query(`SELECT COALESCE(SUM(amount) FILTER (WHERE kind='payment'),0)::bigint AS gross,
            COALESCE(SUM(amount) FILTER (WHERE kind='refund'),0)::bigint AS refunded,
            COUNT(*) FILTER (WHERE kind='payment') AS payment_count,
            COUNT(*) FILTER (WHERE kind='refund') AS refund_count
            FROM study_ledger WHERE kind IN ('payment','refund') AND voided_at IS NULL AND date=$1`, [date]),
        pool.query("SELECT COUNT(*)::int AS n FROM study_group_members WHERE status = 'active' AND start_date = $1", [date]),
    ]);
    const groups = groupsRes.rows.map(r => rowToGroup(r));
    const lessonOn = day => groups.filter(g => g.status === 'active'
        && isLessonDate(g, day) && !require('./holidays').isHoliday(day)
        // kunlari belgilanmagan guruh kunlik hisobotga kirmaydi (eski xulq)
        && (daysOn(g, day).length > 0 || Boolean(lessonDateOverride(g, day.slice(0, 7)))));
    const todayGroups = lessonOn(date);
    const markedGroups = new Set(attRes.rows.map(r => r.group_id));
    const counts = { present: 0, absent: 0, excused: 0, late: 0 };
    for (const row of attRes.rows) if (row.status in counts) counts[row.status] += 1;

    // Qarzdorlar: manfiy balans (hisob bilan yuritiladigan o'quvchilar)
    // Qarzdor: balansi manfiy; "eskirgan" — qarz boshlangan sanadan 7 kundan ko'p o'tgan
    const debtors = { count: 0, sum: 0, overdue: 0 };
    try {
        const { balances } = await getBalances({role:'boshliq',id:'system-daily-summary'});
        const limit = shiftDate(date, -7);
        for (const value of Object.values(balances || {})) {
            const debt = Number(value?.balance) < 0 ? -Number(value.balance) : 0;
            if (!debt) continue;
            debtors.count += 1;
            debtors.sum += debt;
            if (value?.dueDate && value.dueDate <= limit) debtors.overdue += 1;
        }
    } catch (err) {
        console.warn('[kunlik yakun] balanslar:', err.message);
    }

    const gross=BigInt(payRes.rows[0]?.gross??0),refund=BigInt(payRes.rows[0]?.refunded??0);
    const safe=BigInt(Number.MAX_SAFE_INTEGER),net=gross-refund;
    if(gross<0n||refund<0n||gross>safe||refund>safe||net>safe||net< -safe)
        throw badRequest('Kunlik kassa summasi qo‘lda tekshirilishi kerak',409);
    const grossReceived=Number(gross),refunded=Number(refund);
    return {
        date,
        lessons: { today: todayGroups.length, marked: todayGroups.filter(g => markedGroups.has(g.id)).length, tomorrow: lessonOn(tomorrow).length },
        attendance: counts,
        payments: { grossReceived, refunded, net:grossReceived-refunded,
            sum:grossReceived-refunded, count:Number(payRes.rows[0]?.payment_count)||0,
            refundCount:Number(payRes.rows[0]?.refund_count)||0 },
        newMembers: newRes.rows[0]?.n || 0,
        debtors,
        groups: { total: groups.length, active: groups.filter(g => g.status === 'active').length },
    };
}

async function getBalances(user) {
    return tx(async client => {
        const groups = await groupsForUser(client, user);
        const ids = user.role === 'teacher' ? [...groups.keys()] : null;
        const settings = await getSettings(client);
        const members = await loadLiveMembers(client, ids ? 'WHERE m.group_id = ANY($1)' : '', ids ? [ids] : []);
        await accrueCharges(client, members, groups, settings);
        const balances = await balancesFor(client, null, ids);
        return { balances: Object.fromEntries(balances), billingStart: (await getSettings(client)).billing.startDate, today: todayTashkent() };
    });
}

async function getMemberLedger(groupId, memberId, user) {
    await groupAccessForUser(groupId, user);
    return tx(async client => {
        const settings = await getSettings(client);
        const { rows } = await client.query(
            `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra
             FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.id = $1 AND m.group_id = $2`, [memberId, groupId]
        );
        if (!rows[0]) throw badRequest("A'zolik topilmadi", 404);
        const member = rowToMember(rows[0]);
        const groups = await groupsForUser(client, user);
        const visibleGroups = user.role === 'teacher' ? [...groups.keys()] : null;
        const studentMembers = await loadLiveMembers(client,
            'WHERE m.student_id = $1' + (visibleGroups ? ' AND m.group_id = ANY($2)' : ''),
            visibleGroups ? [member.studentId, visibleGroups] : [member.studentId]);
        await accrueCharges(client, studentMembers, groups, settings);
        const { rows: entries } = await client.query(
            `SELECT l.*, COALESCE(a.group_id, l.group_id) AS group_id, COALESCE(a.member_id, l.member_id) AS member_id
             FROM study_ledger l LEFT JOIN study_payment_attribution a ON a.ledger_id = l.id
             WHERE l.student_id = $1${visibleGroups ? ' AND COALESCE(a.group_id, l.group_id) = ANY($2)' : ''} ORDER BY l.date DESC, l.id DESC`,
            visibleGroups ? [member.studentId, visibleGroups] : [member.studentId]
        );
        const list = entries.map(rowToEntry);
        const group = groups.get(groupId);
        const course = settings.courses.find(c => c.id === group?.courseId);
        const today = todayTashkent();
        return {
            member, entries: list, summary: summarizeLedger(list),
            price: { course: null, effective: effectivePrice(member, today), discount: activeDiscount(member, today) },
            groupNames: Object.fromEntries([...groups].map(([id, g]) => [id, g.name])),
            billingStart: (await getSettings(client)).billing.startDate, today,
        };
    });
}

async function recordPayment(groupId, memberId, { amount, method, date, note, twoSixActivatedAt }, actor, actorUser = null) {
    const sum = Math.round(Number(amount));
    if (!Number.isFinite(sum) || sum < PAYMENT_MIN || sum > PAYMENT_MAX) throw badRequest(`To'lov summasi ${fmtSum(PAYMENT_MIN)} dan ${fmtSum(PAYMENT_MAX)} so'mgacha bo'lishi kerak`);
    if (!PAYMENT_METHODS.includes(method)) throw badRequest("To'lov turini tanlang");
    const today = todayTashkent();
    const day = isDate(date) ? date : today;
    if (day > today) throw badRequest("Kelajakdagi sana bilan to'lov kiritib bo'lmaydi");
    return tx(async client => {
        const {rows:[cashMarker]}=await client.query("SELECT data FROM json_data WHERE key='task9Cash' FOR SHARE");
        if(cashMarker?.data?.enabled===true)throw badRequest('To‘lovni yangi kassa oynasidan kiriting',409);
        const m = await lockMember(client, groupId, memberId);
        // 2+6: to'lovda faollashish sanasi majburiy (yagona manba students.extra_data.twoSixActivatedAt)
        const TSA = require('./twoSixActivation');
        if (TSA.is26(m.student_extra, [m.data]) && !TSA.activatedAt(m.student_extra)) {
            if (!twoSixActivatedAt) throw Object.assign(badRequest('2+6 loyihasida qaysi sanadan faollashdi? Sanani kiriting', 409), { code: 'TWOSIX_ACTIVATION_REQUIRED' });
            TSA.checkDate(twoSixActivatedAt, today);
            await TSA.save(client, m.student_id, twoSixActivatedAt, actorUser || { name: actor }, 'kassa');
        }
        const { rows: [row] } = await client.query(
            `INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by)
             VALUES ($1, $2, $3, 'payment', $4, $5, $6, $7, $8) RETURNING *`,
            [m.student_id, groupId, memberId, sum, day, method, longText(note, 300), actor]
        );
        await logEvent(client, {
            groupId, studentId: m.student_id, kind: 'payment',
            text: `${m.student_name} ${fmtSum(sum)} so'm to'ladi (${PAYMENT_METHOD_LABELS[method]}${day !== today ? `, ${day}` : ''})`, data: { amount: sum, method, date: day }, actor,
        });
        const balance = (await balancesFor(client, [m.student_id])).get(m.student_id);
        return { entry: rowToEntry(row), summary: balance };
    });
}

// Bekor qilish (storno): yozuv o'chirilmaydi — voided_at/voided_by/void_reason + «payment-voided» audit hodisasi.
// Kassa jurnali triggerlari (study_cash_ledger_guard) faqat shu maydonlarni o'zgartirishga ruxsat beradi; chek saqlanadi.
// voidEntryInTx — tashqi tranzaksiya ichida (masalan 2+6 sinxroni) xuddi shu tekshiruvlar bilan.
// opts.syncImportOnly (faqat 2+6 sinxroni): kassa rejimi (task9Cash) yoqilgan bo'lsa ham kassa jurnalidan TASHQARI yozuvni
// (kassa operatsiyasi, cheki va qaytarish so'rovi yo'q) bekor qilishga ruxsat; UI voidEntry siyosati o'zgarmaydi.
async function voidEntryInTx(client, groupId, entryId, reason, actor, data = {}, opts = {}) {
    const why = longText(reason, 300);
    if (!why) throw badRequest('Bekor qilish sababini yozing');
    const {rows:[cashMarker]}=await client.query("SELECT data FROM json_data WHERE key='task9Cash' FOR SHARE");
    const { rows } = await client.query(
        `SELECT l.*, s.name AS student_name FROM study_ledger l JOIN students s ON s.id = l.student_id
         WHERE l.id = $1 AND l.group_id = $2 FOR UPDATE OF l`, [entryId, groupId]
    );
    const e = rows[0];
    if (!e) throw badRequest('Yozuv topilmadi', 404);
    if (e.voided_at) throw badRequest('Yozuv allaqachon bekor qilingan');
    if (!['payment', 'credit'].includes(e.kind)) throw badRequest("Faqat to'lov yoki kreditni bekor qilish mumkin");
    if(cashMarker?.data?.enabled===true&&e.kind==='payment') {
        let outside = false;
        if (opts.syncImportOnly) {
            const { rows: [j] } = await client.query(`SELECT
                (to_regclass('study_cash_operations') IS NOT NULL AND EXISTS(SELECT 1 FROM study_cash_operations WHERE ledger_id = $1)) AS op,
                (to_regclass('study_receipts') IS NOT NULL AND EXISTS(SELECT 1 FROM study_receipts WHERE payment_ledger_id = $1)) AS receipt,
                (to_regclass('study_refund_requests') IS NOT NULL AND EXISTS(SELECT 1 FROM study_refund_requests WHERE original_payment_id = $1)) AS refund`, [e.id]);
            // opts.allowJournaled — rahbar ruxsat bergan aniq import yozuvi (sinxron tekshirgan): chek va kassa operatsiyasi saqlanadi
            outside = !j.refund && ((!j.op && !j.receipt) || opts.allowJournaled === true);
        }
        if (!outside) throw badRequest('To‘lovni bekor qilish o‘rniga tekshiriladigan qaytarish jarayonidan foydalaning',409);
    }
    if (e.kind === 'payment')
        await require('./salaryPaymentVoidGuard').assertCashVoidAllowed(client,e.id);
    await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1`, [entryId, actor, why]);
    await logEvent(client, { groupId, studentId: e.student_id, kind: 'payment-voided', text: `${e.student_name}: ${fmtSum(e.amount)} so'mlik to'lov bekor qilindi — ${why}`, data, actor });
    return { summary: (await balancesFor(client, [e.student_id])).get(e.student_id) };
}

async function voidEntry(groupId, entryId, reason, actor) {
    if (!longText(reason, 300)) throw badRequest('Bekor qilish sababini yozing');
    return tx(client => voidEntryInTx(client, groupId, entryId, reason, actor));
}

async function setDiscount(groupId, memberId, { price, from, until, reason }, actor) {
    const sum = Math.round(Number(price));
    if (!Number.isFinite(sum) || sum < 0 || sum > PAYMENT_MAX) throw badRequest("Chegirmali narx noto'g'ri");
    if (!isDate(from)) throw badRequest('Chegirma boshlanish sanasini kiriting');
    if (until && (!isDate(until) || until < from)) throw badRequest("Chegirma tugash sanasi noto'g'ri");
    return tx(async client => {
        const m = await lockMember(client, groupId, memberId);
        const discount = { id: newId('d_'), price: sum, from, until: until || '', reason: longText(reason, 300), by: actor, at: new Date().toISOString() };
        const discounts = [...(Array.isArray(m.data?.discounts) ? m.data.discounts : []), discount];
        const { rows: [row] } = await client.query(
            `UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
            [memberId, JSON.stringify({ discounts })]
        );
        await logEvent(client, {
            groupId, studentId: m.student_id, kind: 'discount',
            text: `${m.student_name}: chegirmali narx ${fmtSum(sum)} so'm (${from} dan${until ? ` ${until} gacha` : ''})${discount.reason ? ` — ${discount.reason}` : ''}`, actor,
        });
        // Allaqachon yozilgan hisoblar ham yangi narxga keltiriladi (yozuv o'zi qoladi — xabar yuborilgani, id saqlanadi)
        const repriced = await repriceMemberCharges(client, groupId, { ...m, ...row }, from, until || '', actor);
        return { member: rowToMember({ ...m, ...row }), discount, repriced };
    });
}

async function repriceMemberCharges(client, groupId, memberRow, from, until, actor) {
    const { rows: [g] } = await client.query('SELECT * FROM study_groups WHERE id = $1', [groupId]);
    const member = rowToMember(memberRow);
    const { rows } = await client.query(`SELECT id, amount, date FROM study_ledger WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL`, [member.id]);
    let n = 0;
    for (const r of rows) {
        const date = rowToMark({ date: r.date }).date;
        if (date < from || (until && date > until)) continue;
        const amount = effectivePrice(member, date);
        if (amount === null || Number(r.amount) === amount) continue;
        await client.query(`UPDATE study_ledger SET amount = $2, note = COALESCE(note, '') || $3 WHERE id = $1`, [r.id, amount, ` · narx ${fmtSum(amount)} ga yangilandi`]);
        n++;
    }
    if (n) await logEvent(client, { groupId, studentId: memberRow.student_id, kind: 'discount', text: `${memberRow.student_name || ''}: ${n} ta hisob yangi narxga keltirildi`, actor });
    return n;
}

// O'quvchining oylik narxi (tranzaksiya ichida). Birinchi marta yozilsa — a'zolik boshidan amal qiladi (yozilmay turgan
// davrlar ham hisoblanadi), keyingi o'zgarish — faqat ko'rsatilgan/bugungi sanadan.
async function setMemberPriceInTx(client, groupId, memberId, { price, from, onlyIfUnset = false }, actor) {
    const sum = parseMonthlyPrice(price);
    if (sum === null) throw badRequest('Oylik narxni kiriting');
    const row0 = await lockMember(client, groupId, memberId);
    const m = rowToMember(row0); const today = todayTashkent();
    const list = Array.isArray(row0.data?.discounts) ? row0.data.discounts : [];
    const had = list.some(d => d && !d.removedAt && (!d.until || d.until >= today));
    if (had && onlyIfUnset) throw badRequest("Narx allaqachon yozilgan — uni admin yoki ROP o'zgartiradi", 409);
    const start = isDate(from) ? from : (had ? today : (m.startDate && m.startDate < today ? m.startDate : today));
    const discounts = [...list, priceRecord(sum, had ? start : (m.startDate && m.startDate < start ? m.startDate : start), actor)];
    const { rows: [row] } = await client.query(`UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
        [memberId, JSON.stringify({ discounts })]);
    await logEvent(client, { groupId, studentId: m.studentId, kind: 'discount', text: `${m.name}: oylik narx ${fmtSum(sum)} so'm (${discounts[discounts.length - 1].from} dan)`, actor });
    const full = { ...row0, ...row };
    const repriced = await repriceMemberCharges(client, groupId, full, discounts[discounts.length - 1].from, '', actor);
    const group = rowToGroup(await lockGroup(client, groupId));
    if (m.status !== 'archived') await accrueCharges(client, [rowToMember(full)], new Map([[group.id, group]]), await getSettings(client));
    return { member: rowToMember(full), price: sum, repriced };
}
const setMemberPrice = (groupId, memberId, input, actor) => tx(client => setMemberPriceInTx(client, groupId, memberId, input, actor));

// A'zolik boshlanish sanasini oldinroqqa to'g'rilash (Abdulloh, 2026-12-23: o'quvchi kech kiritilgan bo'lsa).
// Shu kundan davomat ochiladi va oylik davr ham shu kundan sanaladi.
async function setMemberStart(groupId, memberId, { date } = {}, actor) {
    if (!isDate(date)) throw badRequest("Sana noto'g'ri");
    return tx(async client => {
        const row0 = await lockMember(client, groupId, memberId);
        const m = rowToMember(row0);
        if (m.status === 'archived') throw badRequest("O'quvchi guruhdan chiqarilgan", 409);
        if (!m.startDate || date >= m.startDate) throw badRequest("Faqat hozirgi boshlanish sanasidan oldingi kunga o'zgartiriladi", 409);
        if (date > todayTashkent()) throw badRequest("Sana kelajakda bo'lmasin");
        const group = rowToGroup(await lockGroup(client, groupId));
        if (group.startDate && date < group.startDate) throw badRequest('Guruh bu sanada hali ochilmagan', 409);
        const { rows: busy } = await client.query(`SELECT 1 FROM study_group_members WHERE student_id = $1 AND id <> $2
            AND start_date < $4::date AND COALESCE(end_date, 'infinity'::date) > $3::date LIMIT 1`, [m.studentId, memberId, date, m.startDate]);
        if (busy.length) throw badRequest("Bu kunlarda o'quvchi boshqa guruhda bo'lgan", 409);
        // Boshlanish kunidan yozilgan narx ham yangi sanadan amal qiladi
        const discounts = Array.isArray(m.data?.discounts) ? m.data.discounts.map(d => (d && !d.removedAt && d.from === m.startDate ? { ...d, from: date } : d)) : null;
        const { rows: [row] } = await client.query(`UPDATE study_group_members SET start_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
            [memberId, date, JSON.stringify({ ...(discounts ? { discounts } : {}), startFixed: { from: m.startDate, to: date, by: actor, at: new Date().toISOString() } })]);
        await logEvent(client, { groupId, studentId: m.studentId, kind: 'member-start', text: `${m.name}: boshlanish sanasi ${m.startDate} → ${date}`, actor });
        const member = rowToMember({ ...row0, ...row });
        await accrueCharges(client, [member], new Map([[group.id, group]]), await getSettings(client));
        return { member };
    });
}

async function repriceMember(groupId, memberId, actor) {
    return tx(async client => { const m = await lockMember(client, groupId, memberId); return { repriced: await repriceMemberCharges(client, groupId, m, '0000-01-01', '', actor) }; });
}

async function removeDiscount(groupId, memberId, discountId, actor) {
    return tx(async client => {
        const m = await lockMember(client, groupId, memberId);
        const discounts = Array.isArray(m.data?.discounts) ? m.data.discounts : [];
        const target = discounts.find(d => d.id === discountId && !d.removedAt);
        if (!target) throw badRequest('Chegirma topilmadi', 404);
        const next = discounts.map(d => (d.id === discountId ? { ...d, removedAt: new Date().toISOString(), removedBy: actor } : d));
        const { rows: [row] } = await client.query(
            `UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1 RETURNING *`,
            [memberId, JSON.stringify({ discounts: next })]
        );
        await logEvent(client, { groupId, studentId: m.student_id, kind: 'discount', text: `${m.student_name}: ${fmtSum(target.price)} so'mlik chegirma bekor qilindi`, actor });
        return { member: rowToMember({ ...m, ...row }) };
    });
}

// O'tkazishda: eski guruhdagi joriy davrning ishlatilmagan kunlari uchun kredit (ikki marta to'lamaslik uchun)
async function transferCredit(client, member, group, settings, transferDate, targetName, actor) {
    const billingStart = await billingStartDate(client);
    await accrueCharges(client, [{ ...member, status: 'archived', endDate: transferDate, data: { ...(member.data || {}), transferTo: 'pending' } }], new Map([[group.id, group]]), settings);
    const { first } = billingWindow(member, group, transferDate, billingStart);
    const lastUsed = shiftDate(transferDate, -1);
    if (!first || first > lastUsed) return null;
    const active = activeDaysBetween(member, first, lastUsed);
    const used = active % BILLING_PERIOD_DAYS;
    if (!active || used === 0) return null;
    const periodIndex = Math.floor((active - 1) / BILLING_PERIOD_DAYS);
    const { rows } = await client.query(
        `SELECT amount FROM study_ledger WHERE member_id = $1 AND period_index = $2 AND kind = 'charge' AND voided_at IS NULL`, [member.id, periodIndex]
    );
    const charge = Number(rows[0]?.amount || 0);
    if (!charge) return null;
    const remaining = BILLING_PERIOD_DAYS - used;
    const credit = Math.round((charge * remaining) / BILLING_PERIOD_DAYS);
    if (credit <= 0) return null;
    const { rows: [row] } = await client.query(
        `INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, note, created_by)
         VALUES ($1, $2, $3, 'credit', $4, $5, $6, $7) RETURNING *`,
        [member.studentId, group.id, member.id, credit, transferDate,
            `«${targetName}» guruhiga o'tkazildi: «${group.name}»dagi ishlatilmagan ${remaining} kun qaytarildi`, actor]
    );
    return rowToEntry(row);
}

// ── 4-bosqich: baholash, imtihonlar, materiallar, ota-onaga xabarlar, dars soatlari, modme importi ──
const GRADE_MIN = 1;
const GRADE_MAX = 5;
const MATERIAL_KINDS = ['video', 'pdf', 'homework', 'link'];
const EXAM_MAX_SCORE = 1000;

function gradeValue(v) {
    if (v === '' || v === null || v === undefined) return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < GRADE_MIN || n > GRADE_MAX) throw badRequest(`Baho ${GRADE_MIN} dan ${GRADE_MAX} gacha bo'lishi kerak`);
    return n;
}

function rowToGrade(r) {
    return { studentId: r.student_id, date: rowToMark({ date: r.date }).date, homework: r.homework, activity: r.activity, note: r.note || '', gradedBy: r.graded_by || '' };
}

async function getGrades(groupId, month, user) {
    const group = await groupAccessForUser(groupId, user);
    const { start, end } = monthBounds(month);
    const { rows } = await pool.query(`SELECT * FROM study_grades WHERE group_id = $1 AND date BETWEEN $2 AND $3`, [groupId, start, end]);
    return { month, lessons: lessonDates(group, month), grades: rows.map(rowToGrade), today: todayTashkent() };
}

async function setGrade(groupId, { studentId, date, homework, activity, note }, user, actor) {
    const group = await groupAccessForUser(groupId, user);
    checkLessonDate(group, date, todayTashkent());
    const hw = gradeValue(homework);
    const act = gradeValue(activity);
    const memo = longText(note, 300);
    return tx(async client => {
        await lockGroup(client, groupId);
        checkLessonDate(await groupAccessForUser(groupId, user, client), date, todayTashkent());
        const members = await loadMembersOfStudent(client, groupId, text(studentId, 100));
        const member = members.find(m => memberCoversDate(m, date));
        if (!member) throw badRequest("O'quvchi bu sanada guruhda bo'lmagan", 404);
        if (isFrozenOn(member, date)) throw badRequest("O'quvchi bu sanada muzlatilgan");
        const previous = (await client.query('SELECT * FROM study_grades WHERE group_id=$1 AND student_id=$2 AND date=$3', [groupId, member.studentId, date])).rows[0];
        const next = hw === null && act === null && !memo ? null : {homework:hw,activity:act,note:memo};
        if (JSON.stringify(previous ? {homework:previous.homework,activity:previous.activity,note:previous.note} : null) === JSON.stringify(next))
            return {grade:previous ? rowToGrade(previous) : null};
        await logEvent(client, {groupId,studentId:member.studentId,kind:'grade',actor,
            text:`${member.name}: ${date} — baho ${next ? 'yangilandi' : 'tozalandi'}`,
            data:{date,previous:previous ? {homework:previous.homework,activity:previous.activity,note:previous.note} : null,next}});
        if (hw === null && act === null && !memo) {
            await client.query(`DELETE FROM study_grades WHERE group_id = $1 AND student_id = $2 AND date = $3`, [groupId, member.studentId, date]);
            return { grade: null };
        }
        const { rows: [row] } = await client.query(
            `INSERT INTO study_grades (group_id, student_id, date, homework, activity, note, graded_by, graded_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, now())
             ON CONFLICT (group_id, student_id, date) DO UPDATE SET homework = EXCLUDED.homework, activity = EXCLUDED.activity,
                 note = EXCLUDED.note, graded_by = EXCLUDED.graded_by, graded_at = now()
             RETURNING *`,
            [groupId, member.studentId, date, hw, act, memo, actor]
        );
        return { grade: rowToGrade(row) };
    });
}

function rowToExam(r) {
    return { id: String(r.id), groupId: r.group_id, title: r.title, date: rowToMark({ date: r.date }).date, maxScore: r.max_score, results: r.results || {}, createdBy: r.created_by || '', createdAt: r.created_at?.toISOString?.() || r.created_at };
}

async function listExams(groupId, user) {
    await groupAccessForUser(groupId, user);
    const { rows } = await pool.query(`SELECT * FROM study_exams WHERE group_id = $1 AND deleted_at IS NULL ORDER BY date DESC, id DESC`, [groupId]);
    return { exams: rows.map(rowToExam) };
}

async function createExam(groupId, { title, date, maxScore }, user, actor) {
    await groupAccessForUser(groupId, user);
    const name = text(title, 80);
    if (!name) throw badRequest('Imtihon nomini kiriting');
    if (!isDate(date)) throw badRequest('Imtihon sanasini kiriting');
    const max = int(Number(maxScore), 1, EXAM_MAX_SCORE, null);
    if (!max) throw badRequest(`Maksimal ball 1 dan ${EXAM_MAX_SCORE} gacha`);
    return tx(async client => {
        const { rows: [row] } = await client.query(
            `INSERT INTO study_exams (group_id, title, date, max_score, created_by) VALUES ($1, $2, $3, $4, $5) RETURNING *`,
            [groupId, name, date, max, actor]
        );
        await logEvent(client, { groupId, kind: 'exam', text: `Imtihon qo'shildi: ${name} (${date}, ${max} ball)`, actor });
        return { exam: rowToExam(row) };
    });
}

async function saveExamResults(groupId, examId, { results }, user, actor) {
    await groupAccessForUser(groupId, user);
    const input = results && typeof results === 'object' && !Array.isArray(results) ? results : null;
    if (!input) throw badRequest("Natijalar noto'g'ri");
    return tx(async client => {
        const { rows } = await client.query(`SELECT * FROM study_exams WHERE id = $1 AND group_id = $2 AND deleted_at IS NULL FOR UPDATE`, [examId, groupId]);
        if (!rows[0]) throw badRequest('Imtihon topilmadi', 404);
        const exam = rowToExam(rows[0]);
        const { rows: memberRows } = await client.query(`SELECT DISTINCT student_id FROM study_group_members WHERE group_id = $1`, [groupId]);
        const allowed = new Set(memberRows.map(r => r.student_id));
        const next = { ...exam.results };
        for (const [studentId, raw] of Object.entries(input)) {
            if (!allowed.has(studentId)) continue;
            if (raw === '' || raw === null || raw === undefined) { delete next[studentId]; continue; }
            const score = Number(raw);
            if (!Number.isFinite(score) || score < 0 || score > exam.maxScore) throw badRequest(`Ball 0 dan ${exam.maxScore} gacha bo'lishi kerak`);
            next[studentId] = Math.round(score * 10) / 10;
        }
        const { rows: [row] } = await client.query(`UPDATE study_exams SET results = $2 WHERE id = $1 RETURNING *`, [examId, JSON.stringify(next)]);
        await logEvent(client, { groupId, kind: 'exam', text: `${exam.title}: natijalar kiritildi (${Object.keys(next).length} ta o'quvchi)`, actor });
        return { exam: rowToExam(row) };
    });
}

async function deleteExam(groupId, examId, actor) {
    return tx(async client => {
        const { rows } = await client.query(
            `UPDATE study_exams SET deleted_at = now() WHERE id = $1 AND group_id = $2 AND deleted_at IS NULL RETURNING *`, [examId, groupId]
        );
        if (!rows[0]) throw badRequest('Imtihon topilmadi', 404);
        await logEvent(client, { groupId, kind: 'exam', text: `Imtihon o'chirildi: ${rows[0].title}`, actor });
        return {};
    });
}

function rowToMaterial(r) {
    return {
        id: String(r.id), groupId: r.group_id, kind: r.kind, title: r.title, url: r.url, description: r.description || '',
        dueDate: r.due_date ? rowToMark({ date: r.due_date }).date : '', fileName: r.file_name || '', createdBy: r.created_by || '',
        createdAt: r.created_at?.toISOString?.() || r.created_at,
    };
}

async function listMaterials(groupId, user) {
    await groupAccessForUser(groupId, user);
    const { rows } = await pool.query(`SELECT * FROM study_materials WHERE group_id = $1 AND deleted_at IS NULL ORDER BY created_at DESC`, [groupId]);
    return { materials: rows.map(rowToMaterial) };
}

async function addMaterial(groupId, { kind, title, url, description, dueDate, fileName }, user, actor) {
    await groupAccessForUser(groupId, user);
    if (!MATERIAL_KINDS.includes(kind)) throw badRequest('Material turini tanlang');
    const name = text(title, 120);
    if (!name) throw badRequest('Material nomini kiriting');
    const link = String(url || '').trim().slice(0, 1000);
    if (!/^https?:\/\/\S+$/i.test(link) && !/^\/uploads\/[\w.-]+$/.test(link)) throw badRequest("Havola (https://...) yoki yuklangan fayl kerak");
    const due = kind === 'homework' && isDate(dueDate) ? dueDate : null;
    return tx(async client => {
        const { rows: [row] } = await client.query(
            `INSERT INTO study_materials (group_id, kind, title, url, description, due_date, file_name, created_by)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
            [groupId, kind, name, link, longText(description, 1000), due, text(fileName, 200), actor]
        );
        await logEvent(client, { groupId, kind: 'material', text: `Material qo'shildi: ${name}`, actor });
        return { material: rowToMaterial(row) };
    });
}

async function deleteMaterial(groupId, materialId, user, actor) {
    await groupAccessForUser(groupId, user);
    return tx(async client => {
        const { rows } = await client.query(`SELECT * FROM study_materials WHERE id = $1 AND group_id = $2 AND deleted_at IS NULL FOR UPDATE`, [materialId, groupId]);
        if (!rows[0]) throw badRequest('Material topilmadi', 404);
        if (!['admin', 'rop', 'boshliq'].includes(user.role) && rows[0].created_by !== actor) throw badRequest("Faqat o'zingiz qo'shgan materialni o'chira olasiz", 403);
        await client.query(`UPDATE study_materials SET deleted_at = now() WHERE id = $1`, [materialId]);
        await logEvent(client, { groupId, kind: 'material', text: `Material o'chirildi: ${rows[0].title}`, actor });
        return {};
    });
}

async function setParentContact(groupId, memberId, { parentName, parentPhone }, actor) {
    return tx(async client => {
        const m = await lockMember(client, groupId, memberId);
        const extra = { parentName: text(parentName, 120), parentPhone: phoneText(parentPhone) };
        const studentPatch = await applyStudentPatch(client, m.student_id, { extra });
        await logEvent(client, { groupId, studentId: m.student_id, kind: 'member-contact', text: `${m.student_name}: ota-ona kontakti yangilandi${extra.parentPhone ? ` (${extra.parentPhone})` : ''}`, actor });
        return { studentPatch };
    });
}

function phoneText(value) {
    return String(value ?? '').replace(/[^\d+\-() ]/g, '').replace(/\s+/g, ' ').trim().slice(0, 25);
}

// Ota-onaga xabar: faqat «Kurslar va xonalar» sozlamasida yoqilgan kanal orqali (standart holatda hammasi o'chiq)
async function notifyParents(kind, { studentId, groupId, text: body, date = todayTashkent(), deliveryKey = '', jobId = '', expectedDebt }) {
    const settings = await getSettings();
    const wantTg = Boolean(settings.notify[`${kind}Telegram`]);
    const wantSms = Boolean(settings.notify[`${kind}Sms`]);
    if (!wantTg && !wantSms) return { sent: [], complete: false, blocked: ['disabled'] };
    const { rows } = await pool.query(`SELECT name, phone, extra_data FROM students WHERE id = $1`, [studentId]);
    const student = rows[0];
    if (!student) return { sent: [], complete: false, blocked: ['student-missing'] };
    const sent = [], blocked = [];
    if (wantTg) {
        const since = settings.notify.enabledSince[`${kind}Telegram`];
        if (!student.extra_data?.parentPhone) blocked.push('parent-phone-missing');
        else if (!since || date < since) blocked.push('outside-activation-window');
        else if (!deliveryKey) blocked.push('delivery-key-required');
        else {
            const parents = require('./studyParents').createService({ pool });
            // Initialize before acquiring a delivery connection/intent lock.
            await parents.ensureSchema();
            const guard = client => notificationGuard(client,{kind,channel:'Telegram',date,groupId,studentId,jobId,deliveryKey,expectedDebt});
            const status = await sendParentSmsOnce(deliveryKey, { studentId, groupId, body, channel: 'Telegram', send: async deliveryClient => {
                const tg = require('./telegramApi');
                if (!tg.isConfigured()) throw Object.assign(new Error('Telegram sozlanmagan'), { smsNotAccepted: true });
                let receipt;
                const linked = await parents.withRecipient(studentId, async link => {
                    // Direct one-attempt send; no stale queued chat, no blind network retry.
                    receipt = await tg.call('sendMessage', { chat_id: link.chatId, text: body }, { attempts: 1,timeoutMs:10000 });
                }, deliveryClient, guard);
                if (!linked) throw Object.assign(new Error('Ota-ona ulanishi tasdiqlanmagan'), { smsNotAccepted: true });
                return receipt;
            } });
            if (status === 'accepted') sent.push('Telegram');
            else blocked.push(status);
        }
    }
    if (wantSms) {
        let phone = String(student.extra_data?.parentPhone || '').replace(/\D/g, '');
        if (phone.length === 9) phone = '998' + phone;
        const since = settings.notify.enabledSince[`${kind}Sms`];
        if (!/^998\d{9}$/.test(phone)) blocked.push('parent-phone-missing');
        else if (!since || date < since) blocked.push('outside-activation-window');
        else if (!deliveryKey) blocked.push('delivery-key-required');
        else {
            const status = await sendParentSmsOnce(deliveryKey, { studentId, groupId, body,
                guard:client=>notificationGuard(client,{kind,channel:'SMS',date,groupId,studentId,jobId,deliveryKey,expectedDebt}) });
            if (status === 'accepted') sent.push('SMS');
            else blocked.push(status);
        }
    }
    return { sent, complete: sent.length > 0 && blocked.length === 0, blocked };
}

// Intent is durable BEFORE the provider call. A crash/network timeout has an
// unknown outcome, not a retryable failure. Existing audit table, no migration.
async function sendParentSmsOnce(key, { studentId, groupId, body, channel = 'SMS', send = null, guard = null }) {
    const client = await pool.connect();
    let locked = false;
    const attemptId = newId('attempt_');
    let providerId = '';
    const record = status => logEvent(client, { groupId, studentId, kind: 'notify', actor: 'Tizim',
        text: `Ota-ona ${channel}: ${status}`, data: { deliveryKey: key, channel, status, attemptId, providerId } });
    try {
        const { rows } = await client.query('SELECT pg_try_advisory_lock(hashtext($1)) AS locked', [`study-notify:${channel}:${key}`]);
        locked = Boolean(rows[0]?.locked);
        if (!locked) return 'in-progress';
        const { rows: previous } = await client.query(
            `SELECT data FROM study_group_events WHERE kind = 'notify' AND data->>'deliveryKey' = $1 AND data->>'channel' = $2 ORDER BY id DESC LIMIT 1`, [key, channel]);
        const status = previous[0]?.data?.status;
        if (status === 'accepted' || status === 'suppressed') return 'accepted';
        if (status === 'pending' || status === 'unknown') return 'unknown';
        await record('pending');
        try {
            let receipt;
            if (send) receipt = await send(client);
            else {
                // Serialize every parent-phone write through provider acceptance.
                // The earlier lookup may be stale after waiting for Telegram.
                await client.query('BEGIN');
                try {
                    if(guard)await guard(client);
                    const current = await client.query('SELECT extra_data FROM students WHERE id=$1 FOR UPDATE', [studentId]);
                    let phone = String(current.rows[0]?.extra_data?.parentPhone || '').replace(/\D/g, '');
                    if (phone.length === 9) phone = '998' + phone;
                    if (!/^998\d{9}$/.test(phone)) throw Object.assign(new Error('Ota-ona raqami topilmadi'), { smsNotAccepted: true });
                    receipt = await require('./eskiz').sendSms(phone, body);
                    await client.query('COMMIT');
                } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
            }
            const id=String(receipt?.id || receipt?.message_id || '');
            if(/^[A-Za-z0-9_-]{1,100}$/.test(id))providerId=id;
        } catch (err) {
            // Only explicit provider rejection proves no SMS was accepted.
            const failed = err.smsNotAccepted === true || (Number(err.status) >= 400 && Number(err.status) < 500);
            const outcome=err.notificationCancelled?'cancelled':failed?'failed':'unknown';
            await record(outcome);
            return outcome;
        }
        await record('accepted');
        return 'accepted';
    } finally {
        if (locked) await client.query('SELECT pg_advisory_unlock(hashtext($1))', [`study-notify:${channel}:${key}`]).catch(() => {});
        client.release();
    }
}

async function notificationGuard(client,{kind,channel,date,groupId,studentId,jobId,deliveryKey,expectedDebt}) {
    // Same ordering as all academic/settings/billing writers. Serialize the
    // final decision through provider submission, not just the earlier lookup.
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))',['study-group-writes']);
    const settings=await getSettings(client), key=`${kind}${channel==='SMS'?'Sms':'Telegram'}`;
    const cancel=()=>{throw Object.assign(new Error('Xabar shartlari o‘zgargan; yuborilmadi'),{smsNotAccepted:true,notificationCancelled:true});};
    if(!settings.notify[key] || !settings.notify.enabledSince[key] || date<settings.notify.enabledSince[key])cancel();
    await lockGroup(client,groupId);
    if(kind==='absence') {
        if(!jobId)cancel();
        const {rows}=await client.query(`SELECT a.status,e.id FROM study_attendance a JOIN study_group_events e
            ON e.group_id=a.group_id AND e.student_id=a.student_id AND e.kind='absence-job' AND e.data->>'date'=a.date::text
            WHERE a.group_id=$1 AND a.student_id=$2 AND a.date=$3 ORDER BY e.id DESC LIMIT 1`,[groupId,studentId,date]);
        if(rows[0]?.status!=='absent'||String(rows[0]?.id)!==String(jobId))cancel();
    }else if(kind==='debt'){
        const balance=(await balancesFor(client,[studentId])).get(studentId)?.balance;
        if(!Number.isFinite(balance)||balance>=0||(expectedDebt!==undefined&&expectedDebt!==-balance))cancel();
        const chargeId=/^debt:(\d+)$/.exec(deliveryKey)?.[1];
        if(chargeId){
            const charge=(await client.query("SELECT id FROM study_ledger WHERE id=$1 AND group_id=$2 AND student_id=$3 AND kind='charge' AND voided_at IS NULL",[chargeId,groupId,studentId])).rows[0];
            if(!charge)cancel();
        }
    }
}

async function runAbsenceJobs() {
    await ensureStudyTables();
    const settings=await getSettings();
    const since=['absenceSms','absenceTelegram'].filter(c=>settings.notify[c]).map(c=>settings.notify.enabledSince[c]).filter(Boolean).sort()[0];
    if(!since)return{checked:0};
    // Jobs exist only for new transitions after this feature is deployed. Old
    // attendance/note audits are deliberately never imported into the outbox.
    const {rows}=await pool.query(`SELECT
        e.id,e.group_id,e.student_id,e.data->>'date' AS date,s.name,g.data->>'name' AS group_name,g.data AS group_data
        FROM study_group_events e JOIN study_attendance a ON a.group_id=e.group_id AND a.student_id=e.student_id AND a.date::text=e.data->>'date'
        JOIN students s ON s.id=e.student_id JOIN study_groups g ON g.id=e.group_id AND g.deleted_at IS NULL
        WHERE e.kind='absence-job' AND a.status='absent' AND e.data->>'completedAt' IS NULL AND e.data->>'date'>=$1
        AND NOT EXISTS(SELECT 1 FROM study_group_events newer WHERE newer.kind='absence-job' AND newer.group_id=e.group_id
            AND newer.student_id=e.student_id AND newer.data->>'date'=e.data->>'date' AND newer.id>e.id)
        ORDER BY COALESCE(e.data->>'attemptedAt',e.created_at::text),e.id LIMIT 200`,[since]);
    for(const r of rows){
        // Dars kuni bo'lmagan sana (dars kunlari tarixi) — xabar yuborilmaydi, ish yopiladi
        if(!isLessonDate(r.group_data||{},r.date)){await pool.query("UPDATE study_group_events SET data=data||jsonb_build_object('completedAt',now()::text,'skipped','off-day') WHERE id=$1",[r.id]);continue;}
        await pool.query("UPDATE study_group_events SET data=data||jsonb_build_object('attemptedAt',now()::text) WHERE id=$1",[r.id]);
        const result=await notifyParents('absence',{studentId:r.student_id,groupId:r.group_id,date:r.date,jobId:String(r.id),
        deliveryKey:`absence:${r.group_id}:${r.student_id}:${r.date}`,
        text:`Hurmatli ota-ona! Farzandingiz ${r.name} ${r.date} kuni «${r.group_name}» guruhidagi darsga kelmadi. Mavriyat o'quv markazi.`});
        if(result.complete)await pool.query("UPDATE study_group_events SET data=data||jsonb_build_object('completedAt',now()::text) WHERE id=$1",[r.id]);
    }
    return {checked:rows.length};
}

function deliveryAdmin(user) {
    if(!['admin','boshliq'].includes(user?.role)||user?.realRole==='administrator')throw badRequest('Xabar nazorati faqat vakolatli admin uchun',403);
}
async function deliveryQueue(user) {
    deliveryAdmin(user);await ensureStudyTables();
    const {rows}=await pool.query(`SELECT * FROM (SELECT DISTINCT ON(data->>'deliveryKey',data->>'channel')
        id,group_id,student_id,data,created_at FROM study_group_events WHERE kind='notify'
        ORDER BY data->>'deliveryKey',data->>'channel',id DESC) latest
        WHERE data->>'status' IN ('pending','unknown') ORDER BY id DESC LIMIT 200`);
    return {rows:rows.map(r=>({id:String(r.id),groupId:r.group_id,studentId:r.student_id,createdAt:r.created_at,
        channel:r.data.channel,status:r.data.status,deliveryKey:r.data.deliveryKey,attemptId:r.data.attemptId||'',providerId:r.data.providerId||''}))};
}
async function resolveDelivery(input,user,actor) {
    deliveryAdmin(user);await ensureStudyTables();
    const reason=longText(input.reason,500);
    if(!['accepted','suppressed'].includes(input.status)||reason.length<10||!/^\d+$/.test(String(input.eventId)))
        throw badRequest('Holat va kamida 10 belgili tekshiruv izohini kiriting. Noma’lum xabar qayta yuborilmaydi');
    const client=await pool.connect();let key;
    try{
        const selected=(await client.query("SELECT * FROM study_group_events WHERE id=$1 AND kind='notify'",[input.eventId])).rows[0];
        if(!selected)throw badRequest('Xabar topilmadi',404);
        key=`study-notify:${selected.data.channel}:${selected.data.deliveryKey}`;
        await client.query('SELECT pg_advisory_lock(hashtext($1))',[key]);
        const latest=(await client.query("SELECT id,data FROM study_group_events WHERE kind='notify' AND data->>'deliveryKey'=$1 AND data->>'channel'=$2 ORDER BY id DESC LIMIT 1",[selected.data.deliveryKey,selected.data.channel])).rows[0];
        if(String(latest.id)!==String(input.eventId)||!['pending','unknown'].includes(latest.data.status))throw badRequest('Xabar holati yangilangan. Qayta oching',409);
        await logEvent(client,{groupId:selected.group_id,studentId:selected.student_id,kind:'notify',actor,
            text:`Admin xabar tekshiruvi: ${reason}`,data:{...latest.data,status:input.status,resolvedEventId:String(latest.id),reason}});
        return {ok:true};
    }finally{if(key)await client.query('SELECT pg_advisory_unlock(hashtext($1))',[key]).catch(()=>{});client.release();}
}

// Kunlik ish (soat 10:00 dan keyin bir marta): hisoblarni yetib olish va yangi davr boshlangan qarzdorlarning
// ota-onasiga eslatma (yoqilgan bo'lsa). Har bir hisob faqat bir marta ko'rib chiqiladi (notified_at).
let schedulerTimer = null;
let lastDailyRun = '';

function tashkentHour(now = new Date()) {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', hour12: false }).format(now));
}

async function runDailyJobs({ force = false, now = new Date() } = {}) {
    const today = todayTashkent(now);
    if (!force && (tashkentHour(now) < 10 || lastDailyRun === today)) return { skipped: true };
    const accrued = await tx(async client => {
        const settings = await getSettings(client);
        return accrueCharges(client, await loadLiveMembers(client), await groupsMap(client), settings);
    });
    const settings = await getSettings();
    const { rows } = await pool.query(
        `SELECT l.id, l.student_id, l.group_id, l.amount, l.date, s.name AS student_name, g.data AS group_data
         FROM study_ledger l JOIN students s ON s.id = l.student_id JOIN study_groups g ON g.id = l.group_id
         WHERE l.kind = 'charge' AND l.voided_at IS NULL AND l.notified_at IS NULL AND l.date <= $1`, [today]
    );
    const enabled = settings.notify.debtTelegram || settings.notify.debtSms;
    const balances = rows.length ? await balancesFor(pool, [...new Set(rows.map(r => r.student_id))]) : new Map();
    let reminders = 0;
    const remindedStudents = new Set();
    let pending = false;
    for (const r of rows) {
        const b = balances.get(r.student_id);
        let complete = false;
        if (enabled && Number(r.amount) > 0 && b && b.balance < 0 && !remindedStudents.has(r.student_id)) {
            remindedStudents.add(r.student_id);
            const res = await notifyParents('debt', {
                studentId: r.student_id, groupId: r.group_id,
                date: rowToMark({ date: r.date }).date, deliveryKey: `debt:${r.id}`,
                expectedDebt:-b.balance,
                text: `Hurmatli ota-ona! ${r.student_name}ning «${r.group_data?.name || ''}» guruhidagi navbatdagi o'quv davri boshlandi. To'lov: ${fmtSum(-b.balance)} so'm. Mavriyat o'quv markazi.`,
            });
            if (res.sent.length) reminders++;
            complete = Boolean(res.complete);
        }
        if (complete) await pool.query(`UPDATE study_ledger SET notified_at = now() WHERE id = $1`, [r.id]);
        else if (enabled && b?.balance < 0) pending = true;
    }
    if (!pending) lastDailyRun = today;
    return { accrued, checked: rows.length, reminders, notifyEnabled: enabled, pending };
}

function startStudyScheduler() {
    if (schedulerTimer || process.env.STUDY_SCHEDULER === 'off') return;
    schedulerTimer = setInterval(() => {
        ensureStudyTables().then(async () => {await runAbsenceJobs();await runDailyJobs();}).catch(err => console.warn('[guruhlar] kunlik ish:', err.message));
    }, 10 * 60 * 1000);
    if (schedulerTimer.unref) schedulerTimer.unref();
}

// Canonical attendance facts shared by lesson-hours and payroll reporting.
function groupLessonFacts(group, members, marks, month, today = todayTashkent()) {
    const marked = new Map();
    for (const r of marks) {
        if ((r.group_id || r.groupId) !== group.id) continue;
        const date = rowToMark(r).date;
        if (!marked.has(date)) marked.set(date, new Set());
        marked.get(date).add(r.student_id || r.studentId);
    }
    return lessonDates(group, month).filter(date=>date<=today).map(date=>{
        const studentIds = [...new Set(members.filter(m=>m.groupId===group.id && memberCoversDate(m,date) && !isFrozenOn(m,date)).map(m=>m.studentId))];
        const set = marked.get(date) || new Set();
        const held = studentIds.some(id=>set.has(id));
        return { date, studentIds, held, closed: held && studentIds.every(id=>set.has(id)), duration: group.duration || DEFAULT_DURATION };
    });
}

// Ustoz dars soatlari: rejadagi (bugungacha), o'tilgan va to'liq yopilgan darslar
async function teachersReport(month, user) {
    await ensureStudyTables();
    const { start, end } = monthBounds(month);
    const today = todayTashkent();
    let groups = (await loadGroups(pool)).map(r => rowToGroup(r));
    let hrIds = null;
    if (user.role === 'teacher') {
        hrIds = await hrIdsForUser(pool, user.id);
        groups = groups.filter(g => teacherOwnsGroup(g, hrIds));
    }
    if (!groups.length) return { month, rows: [] };
    const ids = groups.map(g => g.id);
    const { rows: marks } = await pool.query(
        `SELECT group_id, student_id, date FROM study_attendance WHERE group_id = ANY($1) AND date BETWEEN $2 AND $3`, [ids, start, end]
    );
    const { rows: memberRows } = await pool.query(
        `SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra
         FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.group_id = ANY($1)`, [ids]
    );
    const members = memberRows.map(rowToMember);
    const rows = [];
    for (const g of groups) {
        const lessons = groupLessonFacts(g, members, marks, month, today);
        const held = lessons.filter(l=>l.held).length;
        const closed = lessons.filter(l=>l.closed).length;
        const hours = Math.round((closed * (g.duration || DEFAULT_DURATION)) / 6) / 10;
        const heldHours = Math.round((held * (g.duration || DEFAULT_DURATION)) / 6) / 10;
        for (const teacherId of new Set([g.teacherId, g.secondTeacherId].filter(id => id && (!hrIds || hrIds.includes(id))))) {
            rows.push({ teacherId, groupId: g.id, groupName: g.name, duration: g.duration || DEFAULT_DURATION, scheduled: lessons.length, held, closed, hours, heldHours });
        }
    }
    return { month, rows };
}

// ── Modme'dan import: har qator — guruhdagi bitta o'quvchi (guruh maydonlari takrorlanadi) ──
async function importFromModme(rows, actor) {
    if (!Array.isArray(rows) || !rows.length) throw badRequest("Import uchun qatorlar yuborilmadi");
    if (rows.length > 3000) throw badRequest("Bir martada ko'pi bilan 3000 qator");
    return tx(async client => {
        const stats = { groupsCreated: 0, studentsCreated: 0, membersAdded: 0, balances: 0, warnings: [] };
        let settings = await getSettings(client);
        const groupsByName = new Map((await loadGroups(client)).map(r => rowToGroup(r)).map(g => [compactName(g.name), g]));
        const { rows: studentRows } = await client.query(`SELECT id, name, phone, group_name, teacher_id, extra_data FROM students`);
        const byPhone = new Map();
        const byName = new Map();
        studentRows.forEach(s => {
            const digits = String(s.phone || '').replace(/\D/g, '').slice(-9);
            if (digits.length === 9 && !byPhone.has(digits)) byPhone.set(digits, s);
            const n = text(s.name, 200).toLowerCase();
            if (n && !byName.has(n)) byName.set(n, s);
        });
        const today = todayTashkent();
        for (const [i, row] of rows.entries()) {
            const line = i + 2;
            const g = row?.group || {};
            const st = row?.student || {};
            const groupName = text(g.name, 40);
            if (!groupName) { stats.warnings.push(`${line}-qator: guruh nomi yo'q`); continue; }
            let group = groupsByName.get(compactName(groupName));
            if (!group) {
                // yangi xona bo'lsa sozlamaga qo'shiladi
                let roomId = text(g.roomId, 40);
                const roomName = text(g.roomName, 40);
                if (!roomId && roomName) {
                    const existing = settings.rooms.find(r => r.name.toLowerCase() === roomName.toLowerCase());
                    if (existing) roomId = existing.id;
                    else {
                        const room = normalizeRoom({ name: roomName });
                        settings = normalizeSettings({ ...settings, rooms: [...settings.rooms, room] });
                        await client.query(`INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [SETTINGS_KEY, JSON.stringify(settings)]);
                        roomId = room.id;
                    }
                }
                const courseId = settings.courses.some(c => c.id === g.courseId) ? g.courseId : 'c-english';
                // Importda Telegram chat bog'lanmaydi (bot_groups / xizmat chati tekshiruvi faqat guruh oynasida)
                const { telegramChatId: _skipChat, telegramBotInvite: _skipInvite, ...gIn } = g;
                const clean = normalizeGroupInput({ ...gIn, name: groupName, courseId, roomId }, settings, { strict: false });
                const course = settings.courses.find(c => c.id === clean.courseId);
                let slot = salesSlotFromName(clean.name, course?.lang || '');
                if (slot) {
                    const { rows: taken } = await client.query(`SELECT 1 FROM study_groups WHERE sales_lang = $1 AND sales_number = $2 AND deleted_at IS NULL`, [slot.lang, slot.number]);
                    if (taken.length) slot = null;
                }
                const now = new Date().toISOString();
                const data = { ...clean, salesLang: slot?.lang || '', salesNumber: slot?.number || null, migrated: false, imported: 'modme', pinnedBy: [], createdAt: now, createdBy: actor, updatedAt: now, updatedBy: actor };
                const id = newId('g_');
                const { rows: [created] } = await client.query(
                    `INSERT INTO study_groups (id, data, sales_lang, sales_number) VALUES ($1, $2, $3, $4) RETURNING *`,
                    [id, JSON.stringify(data), slot?.lang || null, slot?.number || null]
                );
                group = rowToGroup(created);
                if (slot) await syncSalesSlot(client, group, null);
                await logEvent(client, { groupId: id, kind: 'group-created', text: `Modme'dan import qilindi: ${group.name}`, actor });
                groupsByName.set(compactName(group.name), group);
                stats.groupsCreated++;
                if (!clean.teacherId) stats.warnings.push(`${line}-qator: «${groupName}» guruhining o'qituvchisi topilmadi — keyin tahrirlang`);
            }
            const name = text(st.name, 120);
            if (!name) continue;
            const digits = String(st.phone || '').replace(/\D/g, '').slice(-9);
            let student = (digits.length === 9 && byPhone.get(digits)) || byName.get(name.toLowerCase());
            const course = settings.courses.find(c => c.id === group.courseId);
            if (!student) {
                const id = newId('s_');
                const extra = { source: 'modme', startDate: isDate(st.joinedAt) ? st.joinedAt : (group.startDate || today), studyGroupId: group.id, status: 'active' };
                await client.query(
                    `INSERT INTO students (id, name, phone, group_name, subject, teacher_id, extra_data) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
                    [id, name, text(st.phone, 30), group.salesLang ? salesGroupName(group.salesLang, group.salesNumber) : group.name, course?.lang || 'english', group.teacherId || '', JSON.stringify(extra)]
                );
                student = { id, name, phone: st.phone, extra_data: extra };
                if (digits.length === 9) byPhone.set(digits, student);
                byName.set(name.toLowerCase(), student);
                stats.studentsCreated++;
            }
            const { rows: live } = await client.query(
                `SELECT id FROM study_group_members WHERE group_id = $1 AND student_id = $2 AND status <> 'archived'`, [group.id, student.id]
            );
            let memberId = live[0]?.id;
            if (!memberId) {
                memberId = newId('m_');
                await client.query(
                    `INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1, $2, $3, 'active', $4, $5)`,
                    [memberId, group.id, student.id, isDate(st.joinedAt) ? st.joinedAt : (group.startDate || null), JSON.stringify({ imported: 'modme', addedBy: actor })]
                );
                stats.membersAdded++;
            }
            const balance = Math.round(Number(st.balance));
            if (Number.isFinite(balance) && balance !== 0) {
                const { rows: done } = await client.query(
                    `SELECT 1 FROM study_ledger WHERE student_id = $1 AND group_id = $2 AND kind = 'adjust' AND voided_at IS NULL`, [student.id, group.id]
                );
                if (!done.length) {
                    await client.query(
                        `INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, note, created_by)
                         VALUES ($1, $2, $3, 'adjust', $4, $5, $6, $7)`,
                        [student.id, group.id, memberId, balance, today, "Modme'dan ko'chirilgan boshlang'ich balans", actor]
                    );
                    stats.balances++;
                }
            }
        }
        return stats;
    });
}

// 6-bosqich migratsiyasi: saqlangan sozlamalardagi xonalar o'chirilmaydi — yetishmaganlari qo'shiladi,
// 16 o'rin sig'imi berilmagan xonalarga qo'yiladi. Telegram havolalar (A1–A11) ixtiyoriy xarita bilan yoziladi.
async function migrateRoomsV2(client = pool) {
    await ensureStudyTables();
    const settings = await getSettings(client);
    const rooms = settings.rooms.map(r => ({ ...r }));
    let changed = 0;
    for (const n of V2_ROOM_NUMBERS) {
        const has = rooms.find(r => r.id === `room-${n}` || String(r.name).replace(/\D/g, '') === String(n));
        if (!has) { rooms.push({ id: `room-${n}`, name: `${n}-xona`, capacity: ROOM_CAPACITY }); changed++; }
        else if (!has.capacity) { has.capacity = ROOM_CAPACITY; changed++; }
    }
    if (changed) {
        await client.query(`INSERT INTO json_data (key, data) VALUES ($2, $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
            [JSON.stringify({ ...settings, rooms, updatedAt: new Date().toISOString(), updatedBy: '6-bosqich migratsiyasi' }), SETTINGS_KEY]);
    }
    return changed;
}
// Guruh nomini kalitga keltirish: «A1», «A-1», «a 1», «A–1» → «A1» (boshqa nomlar o'zgarishsiz, bo'shliqsiz katta harf)
function telegramNameKey(name) {
    const v = String(name || '').trim();
    const m = /^([A-Za-z]+)\s*[-–—_\s]?\s*(\d{1,3})$/.exec(v);
    return m ? `${m[1].toUpperCase()}${Number(m[2])}` : v.toUpperCase().replace(/\s+/g, ' ');
}
// Mavjud guruhlarga Telegram havola — FAQAT havolasi bo'sh guruhlarga (idempotent: qayta ishga tushirilsa hech narsa o'zgarmaydi)
async function setTelegramLinks(map, client = pool) {
    return (await setTelegramLinksReport(map, client)).updated.length;
}
async function setTelegramLinksReport(map, client = pool, opts = {}) {
    const dryRun = Boolean(opts.dryRun);
    const want = new Map();
    for (const [name, link] of Object.entries(map || {})) if (TELEGRAM_LINK_RE.test(String(link))) want.set(telegramNameKey(name), String(link));
    const { rows } = await client.query(`SELECT id, data->>'name' AS name, COALESCE(data->>'telegramLink','') AS link FROM study_groups WHERE deleted_at IS NULL`);
    const out = { updated: [], skipped: [], missing: [] };
    for (const [key, link] of want) {
        const hits = rows.filter(g => telegramNameKey(g.name) === key);
        if (!hits.length) { out.missing.push(key); continue; }
        for (const g of hits) {
            if (g.link) { out.skipped.push({ name: g.name, link: g.link }); continue; }
            if (!dryRun) {
                const r = await client.query(`UPDATE study_groups SET data = data || jsonb_build_object('telegramLink', $2::text), updated_at = now()
                    WHERE id = $1 AND COALESCE(data->>'telegramLink','') = ''`, [g.id, link]);
                if (!r.rowCount) { out.skipped.push({ name: g.name, link: '(parallel)' }); continue; }
            }
            out.updated.push({ name: g.name, link });
        }
    }
    return out;
}

module.exports = { getSettings, repriceMember, rowToGroup, groupStatus,
    canLinkTelegramChat,
    setGroupSlot,
    V2_ROOM_NUMBERS, ROOM_CAPACITY, LESSON_SLOTS, TELEGRAM_LINK_RE, migrateRoomsV2, setTelegramLinks, setTelegramLinksReport, telegramNameKey,
    groupsForUser, hrIdsForUser, groupLessonFacts, balancesFor,
    GRADE_MIN, GRADE_MAX, MATERIAL_KINDS, EXAM_MAX_SCORE,
    getGrades, setGrade, listExams, createExam, saveExamResults, deleteExam, listMaterials, addMaterial, deleteMaterial,
    setParentContact, notifyParents, runAbsenceJobs, deliveryQueue, resolveDelivery, runDailyJobs, startStudyScheduler, teachersReport, importFromModme,
    PAYMENT_METHODS, PAYMENT_METHOD_LABELS, BILLING_PERIOD_DAYS, PAYMENT_MIN, PAYMENT_MAX,
    effectivePrice, parseMonthlyPrice, priceRecord, setMemberStart, setMemberPrice, setMemberPriceInTx, activeDiscount, billingWindow, chargeSchedule, activeDaysBetween, summarizeLedger, transferCredit,
    dailySummary,
    accrueCharges, rowToMember,
    getBalances, getMemberLedger, recordPayment, voidEntry, voidEntryInTx, setDiscount, removeDiscount,
    setEnrollLock, ATTENDANCE_STATUSES, ATTENDANCE_MISSED, RISK_WINDOW_DAYS, RISK_THRESHOLD, MARK_ROLES,
    dateWeekday, shiftDate, monthBounds, lessonDates, isFrozenOn, isTrialOn, trialMember, memberCoversDate, checkLessonDate,
    normalizeScheduleHistory, scheduleHistoryOf, scheduleOn, daysOn, isLessonWeekday, isLessonDate, scheduleChange, setScheduleHistory, weekdaysText, scheduleLockedUntil, canBackdateSchedule, firstScheduleDiff, lessonDateOverride, setLessonDateOverrides,
    getAttendance, markAttendance, markAllPresent, getAlerts,
    LEAD_LANGS, SALES_PREFIXES, GROUP_DAYS, DAYS_WEEKDAYS, MEMBER_STATUSES, REMOVAL_REASONS, DEFAULT_COURSES, DEFAULT_ROOMS,
    todayTashkent, isDate, isTime, addMinutes, normalizeSettings, normalizeGroupInput, groupStatus, salesSlotFromName,
    salesGroupName, compactName, salesEntryFromGroup, weekdaysFor, findRoomConflict,
    ensureStudyTables, getSettings, saveSettings, saveGroup, deleteGroup, togglePin, listGroups, getGroupDetail,
    addMember, restoreMember, removeMember, archiveStudentMemberships, freezeMember, unfreezeMember, transferMember, transferMemberInTx, bulkTransferMembers,
    addNote, setTaskDone, groupAccessForUser, reconcile,
    parseBulkTransfer,
    parseStudentArchive,
};
