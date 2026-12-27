'use strict';
// Markaz dam olish kunlari (services/holidays.js): davomat, bot dars eslatmasi va pul hisobi
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const queries = [];
const pool = { query: async sql => { queries.push(sql); return { rows: [], rowCount: 0 }; }, connect: async () => { throw new Error('baza yo\'q'); }, on() {} };
require.cache[path.resolve(__dirname, '../server/db.js')] = { id: 'db', filename: 'db', loaded: true, exports: { pool } };
const { isHoliday } = require('../server/services/holidays');
const calc = require('../server/services/attendanceCalc');
const bsg = require('../server/services/botStudyGroups');
const sg = require('../server/services/studyGroups');
const OFF = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'], WORK = ['2026-12-28', '2026-12-29', '2026-12-30', '2027-01-04', '2027-01-05'];
const SCH = { start: '09:00', end: '18:00', graceMinutes: 10, daysOff: [7] };
const mark = (d, t) => ({ id: 1, status: 'in', datetime: `${d}T${t}:00+05:00` });

test('sanalar chegarasi', () => { OFF.forEach(d => assert.ok(isHoliday(d), d)); WORK.forEach(d => assert.ok(!isHoliday(d), d)); });
test('dam olish kuni: kelmagan «day-off», kech kelgan jarimasiz; ish kunlari avvalgidek', () => {
    for (const d of OFF) {
        assert.equal(calc.summarizeDay({ date: d, schedule: SCH, marks: [], today: '2027-01-06' }).result, 'day-off');
        assert.equal(calc.summarizeDay({ date: d, schedule: SCH, marks: [mark(d, '11:00')], today: '2027-01-06' }).lateMinutes, 0);
    }
    for (const d of WORK) {
        assert.equal(calc.summarizeDay({ date: d, schedule: SCH, marks: [], today: '2027-01-06' }).result, 'absent');
        assert.equal(calc.summarizeDay({ date: d, schedule: SCH, marks: [mark(d, '11:00')], today: '2027-01-06' }).lateMinutes, 120);
    }
    assert.ok(calc.isDayOff({ rotation: { anchor: '2026-12-31', workDays: 2, offDays: 2 } }, '2026-12-31'));
});
test('bot dars eslatmasi: dam olish kuni yo\'q, 4-yanvardan bor', () => {
    const g = { data: { weekdays: [1, 2, 3, 4, 5, 6], timeStart: '14:00' } };
    OFF.forEach(d => assert.equal(bsg.lessonToday(g, d), false, d));
    WORK.forEach(d => assert.equal(bsg.lessonToday(g, d), true, d));
});
test('pul hisobi asosi (lessonDates) o\'zgarmaydi', () => {
    const l = sg.lessonDates({ weekdays: [2, 4, 6] }, '2026-12');
    assert.ok(l.includes('2026-12-31'));
});
test('sotuvchi davomat qulfi dam olish kuni yo\'q', async () => {
    assert.deepEqual(await require('../server/services/attLock').pending(pool, null, new Date('2026-12-31T12:00:00Z')), []);
    assert.ok(!queries.some(q => /FROM study_group_members m/.test(q)));
});
