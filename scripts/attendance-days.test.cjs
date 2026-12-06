// Kunlar bo'yicha alohida vaqt va muqobil smenalar (attendanceCalc.scheduleForDate / summarizeDay)
const test = require('node:test');
const assert = require('node:assert/strict');
const calc = require('../server/services/attendanceCalc');

// 2026-12-07 — dushanba, 12-10 — payshanba, 12-12 — shanba, 12-13 — yakshanba
const MON = '2026-12-07', THU = '2026-12-10', SAT = '2026-12-12', SUN = '2026-12-13';
const mark = (date, hhmm, status = 'in', id = 1) => ({ id, status, datetime: `${date}T${hhmm}:00+05:00` });
const day = (schedule, date, marks, extra = {}) => calc.summarizeDay({ date, schedule, marks, today: '2026-12-31', ...extra });

const MARJONA = { start: '08:00', end: '12:00', lunchMinutes: 0, graceMinutes: 10, daysOff: [7],
    days: { 4: { start: '14:00', end: '18:00' } } };
const MUQADDAS = { start: '14:00', end: '18:00', lunchMinutes: 0, graceMinutes: 10, daysOff: [7],
    days: { 6: { shifts: [{ start: '14:00', end: '18:00' }, { start: '08:00', end: '12:00' }], lunchMinutes: 0 } } };

test('Marjona: payshanba 14:05 — kechikmagan (grace 10)', () => {
    const r = day(MARJONA, THU, [mark(THU, '14:05'), mark(THU, '18:00', 'out', 2)]);
    assert.equal(r.lateMinutes, 0);
    assert.equal(r.result, 'on-time');
    assert.equal(r.schedule.start, '14:00');
    assert.equal(r.earlyLeaveMinutes, 0);
    assert.equal(r.isDayOff, false);
});
test('Marjona: payshanba 14:15 — 15 daq kechikdi; 17:00 ketdi — 60 daq erta', () => {
    const r = day(MARJONA, THU, [mark(THU, '14:15'), mark(THU, '17:00', 'out', 2)]);
    assert.equal(r.lateMinutes, 15);
    assert.equal(r.earlyLeaveMinutes, 60);
});
test('Marjona: dushanba 08:20 — kechikdi 20 daq', () => {
    const r = day(MARJONA, MON, [mark(MON, '08:20')]);
    assert.equal(r.lateMinutes, 20);
    assert.equal(r.result, 'late');
    assert.equal(r.schedule.start, '08:00');
});
test('Marjona: payshanba 08:00 kelish — erta, kechikish emas', () => {
    const r = day(MARJONA, THU, [mark(THU, '08:00')]);
    assert.equal(r.lateMinutes, 0);
    assert.equal(r.result, 'on-time');
});
test('Marjona: yakshanba dam', () => {
    assert.equal(day(MARJONA, SUN, []).result, 'day-off');
});
test('Marjona: payshanba bugun 14:05 da hali kelmagan — not-arrived, 14:11 da absent', () => {
    assert.equal(day(MARJONA, THU, [], { today: THU, nowMinutes: 14 * 60 + 5 }).result, 'not-arrived');
    assert.equal(day(MARJONA, THU, [], { today: THU, nowMinutes: 14 * 60 + 11 }).result, 'absent');
    assert.equal(day(MARJONA, MON, [], { today: MON, nowMinutes: 8 * 60 + 11 }).result, 'absent');
});

test('Muqaddasoy: shanba 08:05 — 1-smena (08–12), kechikmagan', () => {
    const r = day(MUQADDAS, SAT, [mark(SAT, '08:05')]);
    assert.equal(r.lateMinutes, 0);
    assert.equal(r.schedule.start, '08:00');
    assert.equal(r.schedule.end, '12:00');
});
test('Muqaddasoy: shanba 14:25 — 2-smena, 25 daq kechikdi', () => {
    const r = day(MUQADDAS, SAT, [mark(SAT, '14:25')]);
    assert.equal(r.lateMinutes, 25);
    assert.equal(r.schedule.start, '14:00');
});
test('Muqaddasoy: shanba 11:00 — 1-smena, kechikdi (180 daq)', () => {
    const r = day(MUQADDAS, SAT, [mark(SAT, '11:00')]);
    assert.equal(r.schedule.start, '08:00');
    assert.equal(r.lateMinutes, 180);
});
test('Muqaddasoy: shanba 08:05–12:00 — erta ketish yo\'q; belgisiz o\'tgan shanba — absent', () => {
    const r = day(MUQADDAS, SAT, [mark(SAT, '08:05'), mark(SAT, '12:00', 'out', 2)]);
    assert.equal(r.earlyLeaveMinutes, 0);
    assert.equal(day(MUQADDAS, SAT, []).result, 'absent');
    // bugun: 08:15 da hali 2-smena bor — not-arrived; 14:11 dan keyin absent
    assert.equal(day(MUQADDAS, SAT, [], { today: SAT, nowMinutes: 8 * 60 + 15 }).result, 'not-arrived');
    assert.equal(day(MUQADDAS, SAT, [], { today: SAT, nowMinutes: 14 * 60 + 11 }).result, 'absent');
});
test('Muqaddasoy: dushanba 14:00 asosiy vaqt', () => {
    assert.equal(day(MUQADDAS, MON, [mark(MON, '14:20')]).lateMinutes, 20);
});

test('Orqaga moslik: days yo\'q grafik — natijalar va normalize o\'zgarmagan', () => {
    const old = { start: '09:00', end: '18:00', lunchStart: '13:00', lunchEnd: '14:00', lunchMinutes: 60, graceMinutes: 10, daysOff: [7] };
    const n = calc.normalizeSchedule(old);
    assert.deepEqual(n, { ...old, rotation: null });
    assert.equal('days' in n, false);
    assert.deepEqual(calc.scheduleForDate(old, THU), n);
    const r = day(old, MON, [mark(MON, '09:15'), mark(MON, '17:30', 'out', 2)]);
    assert.equal(r.lateMinutes, 15);
    assert.equal(r.earlyLeaveMinutes, 30);
    assert.deepEqual(r.schedule, n);
    assert.equal(day(old, SUN, []).result, 'day-off');
});
test('Validatsiya: noto\'g\'ri kun/vaqtlar tashlanadi', () => {
    const n = calc.normalizeSchedule({ start: '08:00', end: '12:00', days: {
        8: { start: '10:00', end: '11:00' }, 1: { start: '15:00', end: '14:00' }, 2: { start: '25:00' },
        3: { lunchMinutes: 999 }, 4: { start: '14:00', end: '18:00', lunchMinutes: 30 },
        5: { shifts: [{ start: '09:00', end: '08:00' }, 'x', { start: '13:00', end: '17:00' }] } } });
    assert.deepEqual(n.days, { 4: { start: '14:00', end: '18:00', lunchMinutes: 30 }, 5: { start: '13:00', end: '17:00', shifts: [{ start: '13:00', end: '17:00' }] } });
    assert.equal(calc.normalizeSchedule({ days: {} }).days ?? null, null);
    assert.equal(calc.normalizeSchedule({ days: [1, 2] }).days ?? null, null);
    // idempotent
    assert.deepEqual(calc.normalizeSchedule(n), n);
});
test('Meros: xodim grafigida days berilmasa bo\'lim days; days:null — o\'chiriladi', () => {
    const settings = { defaults: {}, byDepartment: { teachers: { days: { 4: { start: '14:00', end: '18:00' } } } },
        byEmployee: { a: { start: '08:00', end: '12:00' }, b: { start: '08:00', end: '12:00', days: null } } };
    const norm = calc.normalizeAttendanceSettings(settings);
    assert.deepEqual(calc.resolveSchedule(norm, 'teachers', 'a').days, { 4: { start: '14:00', end: '18:00' } });
    assert.equal(calc.resolveSchedule(norm, 'teachers', 'b').days ?? null, null);
    assert.equal(calc.summarizeDay({ date: '2026-12-10', schedule: calc.resolveSchedule(norm, 'teachers', 'b'), marks: [] }).schedule.start, '08:00');
});

test("O'z vaqtini kiritish: summarizeDay kiritilgan vaqt bilan hisoblaydi, Face ID vaqti izohda", () => {
    const S = { start: '09:00', end: '18:00', lunchMinutes: 0, graceMinutes: 10, daysOff: [] };
    const marks = [
        { id: 1, status: 'in', datetime: `${MON}T09:05:00+05:00`, selfReported: true, verifiedAt: `${MON}T09:42:00+05:00` },
        { id: 2, status: 'out', datetime: `${MON}T18:30:00+05:00` },
    ];
    const r = day(S, MON, marks);
    assert.equal(r.firstIn, '09:05');
    assert.equal(r.lateMinutes, 0); // 09:05 imtiyoz ichida (Face ID 09:42 hisobga olinmaydi)
    assert.equal(r.lastOut, '18:30');
    assert.equal(r.marks[0].selfReported, true);
    assert.equal(r.marks[0].verifiedTime, '09:42');
    assert.equal(r.marks[1].selfReported, false);
    assert.equal(r.marks[1].verifiedTime, '');
});

test("selfReportTime sozlamasi: faqat true qiymatlar saqlanadi", () => {
    const n = calc.normalizeAttendanceSettings({ selfReportTime: { a: true, b: 'yes', c: false } });
    assert.deepEqual(n.selfReportTime, { a: true });
    assert.deepEqual(calc.normalizeAttendanceSettings({}).selfReportTime, {});
});
