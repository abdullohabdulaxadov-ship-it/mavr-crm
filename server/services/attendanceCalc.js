// HR davomat moduli (Mavr Face ID) — sof hisoblash funksiyalari, tashqi bog'liqliksiz.
// Server (hisobotlar, jonli doska) va testlar shu faylni ishlatadi.
//
// Davomat belgisi (Face ID, server/services/faceAttendance): { id, user_id, datetime: '2026-09-19T08:02:15+05:00',
// status: 'in' | 'out' | 'break', source, attachments: [{ url }] }. `datetime` — belgi qo'yilgan joydagi
// devor soati va uning offseti, shuning uchun sana va vaqt satrning o'zidan o'qiladi (qayta
// hisoblanmaydi). Topshiriqdagi turlar bilan moslik: in → check_in / lunch_in (tanaffusdan keyin),
// out → check_out, break → lunch_out.
//
// Ish grafigi (HR sozlamalari): { start: '09:00', end: '18:00', lunchStart: '13:00', lunchEnd: '14:00',
// lunchMinutes: 60, graceMinutes: 10, daysOff: [7] } yoki siljuvchi grafik:
// { ..., rotation: { anchor: '2026-09-01', workDays: 2, offDays: 2 } } (anchor — birinchi ish kuni).
// Hafta kunlari: 1 = Dushanba … 7 = Yakshanba.
// Kunlar bo'yicha alohida vaqt (ixtiyoriy): days: { '4': { start: '14:00', end: '18:00', lunchMinutes: 0 } } —
// faqat o'zgacha kunlar yoziladi; qolgan kunlar asosiy start/end bilan. Dam kunlari baribir daysOff'da.
// Kun jadvalini olish uchun doim scheduleForDate(schedule, date) ishlatiladi.

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

const DEFAULT_SCHEDULE = Object.freeze({
    start: '09:00',
    end: '18:00',
    lunchStart: '13:00',
    lunchEnd: '14:00',
    lunchMinutes: 60,
    graceMinutes: 10,
    daysOff: [7],
    rotation: null,
    days: null,
});

const DAY_KEYS = ['1', '2', '3', '4', '5', '6', '7'];

// Kun bo'yicha o'zgacha vaqtlarni tekshiradi: noto'g'ri maydon tashlanadi, bo'sh kun olib tashlanadi.
// start/end va lunchStart/lunchEnd juft bo'lib, asosiy grafik bilan birga tekshiriladi (end > start).
function normalizeDays(raw, main) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    const out = {};
    for (const key of DAY_KEYS) {
        const d = raw[key];
        if (!d || typeof d !== 'object' || Array.isArray(d)) continue;
        const o = {};
        const t = k => (TIME_RE.test(text(d[k])) ? text(d[k]) : null);
        const st = t('start') || null;
        const en = t('end') || null;
        if (st || en) {
            const s2 = st || main.start;
            const e2 = en || main.end;
            if (timeToMinutes(e2) > timeToMinutes(s2)) { if (st) o.start = st; if (en) o.end = en; }
        }
        const ls = t('lunchStart');
        const le = t('lunchEnd');
        if (ls || le) {
            const a = ls || main.lunchStart;
            const b = le || main.lunchEnd;
            if (timeToMinutes(b) > timeToMinutes(a)) { if (ls) o.lunchStart = ls; if (le) o.lunchEnd = le; }
        }
        // Muqobil smenalar (masalan shanba 08–12 yoki 14–18): kun kelish vaqtiga eng yaqin smena bilan hisoblanadi
        if (Array.isArray(d.shifts)) {
            const seen = new Set();
            const shifts = d.shifts
                .map(x => ({ s: text(x?.start), e: text(x?.end) }))
                .filter(x => TIME_RE.test(x.s) && TIME_RE.test(x.e) && timeToMinutes(x.e) > timeToMinutes(x.s))
                .map(x => ({ start: x.s, end: x.e }))
                .filter(x => { const k = `${x.start}-${x.end}`; if (seen.has(k)) return false; seen.add(k); return true; })
                .sort((a, b) => timeToMinutes(a.start) - timeToMinutes(b.start))
                .slice(0, 4);
            if (shifts.length) { o.shifts = shifts; o.start = shifts[0].start; o.end = shifts[0].end; }
        }
        if (d.lunchMinutes !== undefined && d.lunchMinutes !== null && d.lunchMinutes !== '') {
            const n = Number(d.lunchMinutes);
            if (Number.isInteger(n) && n >= 0 && n <= 240) o.lunchMinutes = n;
        }
        if (Object.keys(o).length) out[key] = o;
    }
    return Object.keys(out).length ? out : null;
}

// Takroriy belgilar oynasi: shu vaqt ichidagi keyingi belgilar hisobga olinmaydi (faqat birinchisi)
const DEFAULT_DEDUPE_SECONDS = 120;

// Kunlik natija (hisobot, kalendar) va jonli holat (bugungi doska) nomlari
// 'no-data' — kuzatuv (birinchi Face ID belgisi) boshlanishidan oldingi, belgisiz kun: «kelmadi» deb hisoblanmaydi
const DAY_RESULTS = ['on-time', 'late', 'absent', 'day-off', 'leave', 'not-arrived', 'future', 'no-data'];
const LIVE_STATUSES = ['working', 'late', 'lunch', 'left', 'absent', 'not-arrived', 'day-off', 'leave', 'no-data'];

const text = v => (v === null || v === undefined ? '' : String(v).trim());

function timeToMinutes(value) {
    const t = text(value);
    if (!TIME_RE.test(t)) return null;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + m;
}

function isValidDate(value) {
    const m = DATE_RE.exec(text(value));
    if (!m) return false;
    const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
    const date = new Date(Date.UTC(y, mo - 1, d));
    return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d;
}

// 'YYYY-MM-DD' → 1 (Dushanba) … 7 (Yakshanba)
function weekdayOf(dateKey) {
    const [y, m, d] = text(dateKey).split('-').map(Number);
    const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
    return wd === 0 ? 7 : wd;
}

function addDays(dateKey, days) {
    const [y, m, d] = text(dateKey).split('-').map(Number);
    const date = new Date(Date.UTC(y, m - 1, d + days));
    return date.toISOString().slice(0, 10);
}

function daysBetween(fromKey, toKey) {
    const a = Date.UTC(...text(fromKey).split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
    const b = Date.UTC(...text(toKey).split('-').map((v, i) => (i === 1 ? Number(v) - 1 : Number(v))));
    return Math.round((b - a) / 86400000);
}

// Belgi vaqtini devor soati bo'yicha o'qiydi: { date: 'YYYY-MM-DD', minutes: 482.25, instant: ms }
function parseMarkTime(datetime) {
    const m = /^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?$/.exec(text(datetime));
    if (!m || !isValidDate(m[1])) return null;
    const minutes = Number(m[2]) * 60 + Number(m[3]) + (Number(m[4] || 0) / 60);
    const instant = Date.parse(m[5] ? datetime : `${datetime}Z`);
    return { date: m[1], minutes, instant: Number.isNaN(instant) ? null : instant };
}

// Grafikni tekshirib to'ldiradi: noto'g'ri qiymatlar asosiy (fallback) grafikdan olinadi
function normalizeSchedule(raw, fallback = DEFAULT_SCHEDULE) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const base = fallback || DEFAULT_SCHEDULE;
    const pickTime = key => (TIME_RE.test(text(src[key])) ? text(src[key]) : base[key]);
    const pickInt = (key, min, max) => {
        const n = Number(src[key]);
        return Number.isInteger(n) && n >= min && n <= max ? n : base[key];
    };
    let start = pickTime('start');
    let end = pickTime('end');
    if (timeToMinutes(end) <= timeToMinutes(start)) { start = base.start; end = base.end; }
    let lunchStart = pickTime('lunchStart');
    let lunchEnd = pickTime('lunchEnd');
    if (timeToMinutes(lunchEnd) <= timeToMinutes(lunchStart)) { lunchStart = base.lunchStart; lunchEnd = base.lunchEnd; }
    const daysOff = Array.isArray(src.daysOff)
        ? [...new Set(src.daysOff.map(Number).filter(n => Number.isInteger(n) && n >= 1 && n <= 7))].sort((a, b) => a - b)
        : [...(base.daysOff || [])];
    let rotation = base.rotation || null;
    if (src.rotation === null) rotation = null;
    else if (src.rotation && typeof src.rotation === 'object') {
        const workDays = Number(src.rotation.workDays);
        const offDays = Number(src.rotation.offDays);
        rotation = isValidDate(src.rotation.anchor) && Number.isInteger(workDays) && workDays >= 1 && workDays <= 14
            && Number.isInteger(offDays) && offDays >= 1 && offDays <= 14
            ? { anchor: text(src.rotation.anchor), workDays, offDays }
            : null;
    }
    const out = {
        start,
        end,
        lunchStart,
        lunchEnd,
        lunchMinutes: pickInt('lunchMinutes', 0, 240),
        graceMinutes: pickInt('graceMinutes', 0, 120),
        daysOff,
        rotation,
    };
    // days: berilmasa — asosiy (bo'lim/umumiy) grafikdan meros; null yoki {} — o'zgacha kun yo'q
    const days = src.days === undefined ? normalizeDays(base.days, out) : normalizeDays(src.days, out);
    if (days) out.days = days;
    else if (src.days !== undefined) out.days = null; // aniq bo'sh/null — meros olinmaydi
    return out;
}

// Shu sananing hafta kuniga mos kunlik grafik (days[weekday] asosiy qiymatlar ustiga yoziladi).
// days bo'lmasa — normalizeSchedule natijasining o'zi (eski xatti-harakat).
function scheduleForDate(schedule, dateKey) {
    const n = normalizeSchedule(schedule);
    const o = n.days && isValidDate(dateKey) ? n.days[String(weekdayOf(dateKey))] : null;
    if (!o) return n;
    const day = { ...n, ...o };
    if (timeToMinutes(day.end) <= timeToMinutes(day.start)) { day.start = n.start; day.end = n.end; }
    if (timeToMinutes(day.lunchEnd) <= timeToMinutes(day.lunchStart)) { day.lunchStart = n.lunchStart; day.lunchEnd = n.lunchEnd; }
    day.dayOverride = true;
    return day;
}

// Xodim uchun amaldagi grafik: umumiy → bo'lim → xodimning o'zi (har biri faqat berilgan maydonlarni almashtiradi)
function resolveSchedule(settings, departmentKey, employeeId) {
    const s = settings && typeof settings === 'object' ? settings : {};
    const base = normalizeSchedule(s.defaults, DEFAULT_SCHEDULE);
    const dept = s.byDepartment?.[departmentKey];
    const withDept = dept ? normalizeSchedule(dept, base) : base;
    const own = s.byEmployee?.[employeeId];
    return own ? normalizeSchedule(own, withDept) : withDept;
}

function isDayOff(schedule, dateKey) {
    if (require('./holidays').isHoliday(dateKey)) return true; // markazning dam olish kuni — hammaga
    if (schedule?.rotation) {
        const { anchor, workDays, offDays } = schedule.rotation;
        const diff = daysBetween(anchor, dateKey);
        const cycle = workDays + offDays;
        const pos = ((diff % cycle) + cycle) % cycle;
        return pos >= workDays;
    }
    return (schedule?.daysOff || []).includes(weekdayOf(dateKey));
}

function isOnLeave(leaves, dateKey) {
    return (Array.isArray(leaves) ? leaves : []).some(l => l && isValidDate(l.from) && isValidDate(l.to) && l.from <= dateKey && dateKey <= l.to);
}

// Bitta xodimning belgilari: vaqt bo'yicha tartiblanadi, oldingi hisobga olingan belgidan keyin
// `dedupeSeconds` ichida kelganlari tashlanadi (Face ID oldidan ketma-ket o'tish — faqat birinchisi)
function dedupeMarks(marks, dedupeSeconds = DEFAULT_DEDUPE_SECONDS) {
    const parsed = (Array.isArray(marks) ? marks : [])
        .map(m => ({ mark: m, t: parseMarkTime(m?.datetime) }))
        .filter(x => x.t && ['in', 'out', 'break'].includes(text(x.mark.status)))
        .sort((a, b) => (a.t.date === b.t.date ? a.t.minutes - b.t.minutes : (a.t.date < b.t.date ? -1 : 1)) || (Number(a.mark.id) || 0) - (Number(b.mark.id) || 0));
    const kept = [];
    for (const x of parsed) {
        const prev = kept[kept.length - 1];
        const gap = prev ? (x.t.date === prev.t.date ? (x.t.minutes - prev.t.minutes) * 60 : Infinity) : Infinity;
        if (prev && gap < dedupeSeconds) continue;
        kept.push(x);
    }
    return kept;
}

// Belgi turining ko'rinadigan nomi: tanaffusdan keyingi «in» — tushlikdan qaytdi
function markKind(status, previousStatus) {
    if (status === 'break') return 'lunch_out';
    if (status === 'out') return 'check_out';
    return previousStatus === 'break' ? 'lunch_in' : 'check_in';
}

// Bir kunlik hisob. options: { date, marks (shu xodim va shu kun), schedule, leaves, today, nowMinutes, dedupeSeconds,
//   dataSince — shu sanadan oldingi belgisiz kunlar 'no-data' (Face ID hali ishga tushmagan davr) }
// Natija: { date, firstIn, lastOut, workedMinutes, lunchMinutes, lunchOverMinutes, lateMinutes,
//           earlyLeaveMinutes, missingCheckout, isDayOff, onLeave, result, liveStatus, marks: [...] }
function summarizeDay(options) {
    const { date, schedule: rawSchedule, leaves = [], today, nowMinutes = null, dedupeSeconds = DEFAULT_DEDUPE_SECONDS, dataSince = '' } = options;
    const schedule = scheduleForDate(rawSchedule, date);
    const kept = dedupeMarks((options.marks || []).filter(m => parseMarkTime(m?.datetime)?.date === date), dedupeSeconds);
    const dayOff = isDayOff(schedule, date);
    const onLeave = isOnLeave(leaves, date);
    let start = timeToMinutes(schedule.start);
    let end = timeToMinutes(schedule.end);
    const isToday = date === today;
    const isPast = Boolean(today) && date < today;

    let state = 'out';
    let openedAt = null;
    let workedMinutes = 0;
    let lunchMinutes = 0;
    let firstIn = null;
    let lastOut = null;
    let prevStatus = null;
    const marks = [];
    for (const { mark, t } of kept) {
        const status = text(mark.status);
        marks.push({
            id: mark.id,
            status,
            kind: markKind(status, prevStatus),
            time: formatClock(t.minutes),
            minutes: t.minutes,
            datetime: mark.datetime,
            source: text(mark.source),
            location: text(mark.location?.title || mark.locationTitle),
            photo: firstPhoto(mark),
            // O'z vaqtini qo'lda kiritgan (datetime = kiritilgan vaqt); verifiedTime — haqiqiy Face ID vaqti
            selfReported: mark.selfReported === true,
            verifiedTime: mark.selfReported === true ? text(mark.verifiedAt).slice(11, 16) : '',
        });
        prevStatus = status;
        if (status === 'in') {
            if (firstIn === null) firstIn = t.minutes;
            if (state === 'break') lunchMinutes += t.minutes - openedAt;
            if (state !== 'in') { state = 'in'; openedAt = t.minutes; }
        } else if (status === 'break') {
            if (state === 'in') { workedMinutes += t.minutes - openedAt; state = 'break'; openedAt = t.minutes; }
            else if (state === 'out') { state = 'break'; openedAt = t.minutes; }
        } else if (status === 'out') {
            if (state === 'in') workedMinutes += t.minutes - openedAt;
            if (state === 'break') lunchMinutes += t.minutes - openedAt;
            state = 'out';
            openedAt = null;
            lastOut = t.minutes;
        }
    }
    // Bugun hali ochiq oraliq — hozirgi vaqtgacha; o'tgan kunda chiqish belgilanmagan bo'lsa ochiq qoladi
    let missingCheckout = false;
    if (state !== 'out' && openedAt !== null) {
        if (isToday && nowMinutes !== null && nowMinutes > openedAt) {
            if (state === 'in') workedMinutes += nowMinutes - openedAt;
            else lunchMinutes += nowMinutes - openedAt;
        } else if (!isToday) {
            missingCheckout = true;
        }
    }

    // Muqobil smenalar: birinchi «Keldim»ga eng yaqin smena (teng bo'lsa — ertaroq); belgi yo'q bo'lsa,
    // bugun «kelmadi» oxirgi smena boshlanishi + ruxsatdan keyin
    let shiftIndex = null;
    let absentAfter = start;
    if (Array.isArray(schedule.shifts) && schedule.shifts.length) {
        const list = schedule.shifts.map(x => ({ s: timeToMinutes(x.start), e: timeToMinutes(x.end) }));
        if (firstIn !== null) {
            shiftIndex = 0;
            list.forEach((x, i) => { if (Math.abs(firstIn - x.s) < Math.abs(firstIn - list[shiftIndex].s)) shiftIndex = i; });
        } else shiftIndex = 0;
        if (!marks.length) absentAfter = list[list.length - 1].s;
        if (shiftIndex !== null) { start = list[shiftIndex].s; end = list[shiftIndex].e; }
    }
    const grace = schedule.graceMinutes;
    const lateMinutes = firstIn !== null && !dayOff && firstIn > start + grace ? Math.round(firstIn - start) : 0;
    const earlyLeaveMinutes = state === 'out' && lastOut !== null && !dayOff && lastOut < end ? Math.round(end - lastOut) : 0;
    const lunchOverMinutes = Math.max(0, Math.round(lunchMinutes) - schedule.lunchMinutes);

    let result;
    if (!marks.length) {
        if (onLeave) result = 'leave';
        else if (dayOff) result = 'day-off';
        else if (dataSince && date < dataSince) result = 'no-data';
        else if (isPast) result = 'absent';
        else if (isToday) result = nowMinutes !== null && nowMinutes > absentAfter + grace ? 'absent' : 'not-arrived';
        else result = 'future';
    } else {
        result = lateMinutes > 0 ? 'late' : 'on-time';
    }

    let liveStatus;
    if (!marks.length) {
        liveStatus = result === 'future' ? 'not-arrived' : result;
        if (liveStatus === 'on-time' || liveStatus === 'late') liveStatus = 'absent';
    } else if (state === 'break') liveStatus = 'lunch';
    else if (state === 'out') liveStatus = 'left';
    else liveStatus = lateMinutes > 0 ? 'late' : 'working';

    const daySchedule = shiftIndex === null ? schedule
        : { ...schedule, start: schedule.shifts[shiftIndex].start, end: schedule.shifts[shiftIndex].end, shiftIndex };
    return {
        date,
        schedule: daySchedule,
        firstIn: firstIn === null ? '' : formatClock(firstIn),
        lastOut: lastOut === null || state !== 'out' ? '' : formatClock(lastOut),
        workedMinutes: Math.max(0, Math.round(workedMinutes)),
        lunchMinutes: Math.max(0, Math.round(lunchMinutes)),
        lunchOverMinutes,
        lateMinutes,
        earlyLeaveMinutes,
        missingCheckout,
        isDayOff: dayOff,
        onLeave,
        result,
        liveStatus,
        marks,
    };
}

function firstPhoto(mark) {
    const list = Array.isArray(mark?.attachments) ? mark.attachments : [];
    const photo = list.find(a => a && text(a.url) && (!a.format || /^(image\/|jpe?g|png|webp)/i.test(text(a.format))));
    return photo ? text(photo.url) : text(mark?.photoUrl || mark?.photo_url);
}

function formatClock(minutes) {
    const total = Math.floor(minutes);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

// Davomat bo'limlari (filtr va bo'lim grafigi uchun) — CRM'dagi HR lavozimidan aniqlanadi
const ATTENDANCE_DEPARTMENTS = [
    { key: 'sales', label: 'Sotuv', roles: ['sotuv-menejeri'] },
    { key: 'teachers', label: "O'qituvchilar", roles: ['oqituvchi', 'ingliz-oqituvchi', 'rus-oqituvchi', 'yordamchi', 'head-of-teachers'] },
    { key: 'admins', label: 'Administratorlar', roles: [] },
    { key: 'rop', label: 'ROP', roles: ['rop'] },
];

function departmentOfRole(role) {
    const found = ATTENDANCE_DEPARTMENTS.find(d => d.roles.includes(text(role)));
    return found ? found.key : 'admins';
}

// HR sozlamalari (json_data 'attendanceSettings'): umumiy grafik, bo'lim va xodim grafiklari,
// ta'tillar, eski Clockster bog'lanishlari (links — endi ishlatilmaydi, faqat saqlanadi) va takroriy belgilar oynasi.
function normalizeAttendanceSettings(raw) {
    const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
    const obj = v => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
    const id = v => text(v).slice(0, 100);
    const defaults = normalizeSchedule(src.defaults, DEFAULT_SCHEDULE);
    const byDepartment = {};
    for (const d of ATTENDANCE_DEPARTMENTS) {
        const dept = obj(src.byDepartment)[d.key];
        if (dept && typeof dept === 'object') byDepartment[d.key] = normalizeSchedule(dept, defaults);
    }
    const byEmployee = {};
    for (const [key, value] of Object.entries(obj(src.byEmployee)).slice(0, 1000)) {
        if (id(key) && value && typeof value === 'object') byEmployee[id(key)] = normalizeSchedule(value, defaults);
    }
    const leaves = {};
    for (const [key, list] of Object.entries(obj(src.leaves)).slice(0, 1000)) {
        const clean = (Array.isArray(list) ? list : [])
            .filter(l => l && isValidDate(l.from) && isValidDate(l.to) && text(l.from) <= text(l.to))
            .slice(0, 100)
            .map(l => ({ from: text(l.from), to: text(l.to), note: text(l.note).slice(0, 200) }));
        if (id(key) && clean.length) leaves[id(key)] = clean;
    }
    const links = {};
    const used = new Set();
    for (const [key, value] of Object.entries(obj(src.links)).slice(0, 1000)) {
        const cid = Number(value);
        if (!id(key) || !Number.isSafeInteger(cid) || cid <= 0 || used.has(cid)) continue;
        used.add(cid);
        links[id(key)] = cid;
    }
    // O'z vaqtini qo'lda kiritishi mumkin bo'lgan xodimlar: { [employeeId]: true }
    const selfReportTime = {};
    for (const [key, value] of Object.entries(obj(src.selfReportTime)).slice(0, 1000)) {
        if (id(key) && value === true) selfReportTime[id(key)] = true;
    }
    const dedupe = Number(src.dedupeSeconds);
    return {
        defaults,
        byDepartment,
        byEmployee,
        leaves,
        links,
        selfReportTime,
        dedupeSeconds: Number.isInteger(dedupe) && dedupe >= 0 && dedupe <= 600 ? dedupe : DEFAULT_DEDUPE_SECONDS,
        updatedAt: text(src.updatedAt).slice(0, 40),
        updatedBy: text(src.updatedBy).slice(0, 120),
    };
}

// Jonli doska vidjetlari: bugungi kun natijalaridan
function summarizeBoard(days) {
    const list = Array.isArray(days) ? days : [];
    const expected = list.filter(d => !['day-off', 'leave'].includes(d.liveStatus));
    return {
        total: list.length,
        expected: expected.length,
        atWork: list.filter(d => ['working', 'late', 'lunch'].includes(d.liveStatus)).length,
        arrived: list.filter(d => d.marks && d.marks.length).length,
        onTime: list.filter(d => d.result === 'on-time').length,
        late: list.filter(d => d.result === 'late').length,
        lunch: list.filter(d => d.liveStatus === 'lunch').length,
        absent: list.filter(d => d.liveStatus === 'absent').length,
        left: list.filter(d => d.liveStatus === 'left').length,
        dayOff: list.filter(d => d.liveStatus === 'day-off').length,
        leave: list.filter(d => d.liveStatus === 'leave').length,
    };
}

module.exports = {
    DEFAULT_SCHEDULE,
    DEFAULT_DEDUPE_SECONDS,
    DAY_RESULTS,
    LIVE_STATUSES,
    ATTENDANCE_DEPARTMENTS,
    departmentOfRole,
    normalizeAttendanceSettings,
    timeToMinutes,
    isValidDate,
    weekdayOf,
    addDays,
    daysBetween,
    parseMarkTime,
    normalizeSchedule,
    normalizeDays,
    scheduleForDate,
    resolveSchedule,
    isDayOff,
    isOnLeave,
    dedupeMarks,
    markKind,
    summarizeDay,
    summarizeBoard,
    formatClock,
};
