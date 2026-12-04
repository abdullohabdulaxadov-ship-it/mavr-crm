// D-H2: davomat vaqti Asia/Tashkent devor soatida; 09:12 da kelgan xodim — «Kechikdi» (grafik 09:00 + 5 daq imtiyoz)
const test = require('node:test');
const assert = require('node:assert');
const calc = require('../server/services/attendanceCalc');
const face = require('../server/services/faceAttendance');
const { LATE } = require('../js/salaryRules');

test('UTC lahza Toshkent vaqtiga o\'giriladi', () => {
    assert.strictEqual(face.tashkentDatetime('2026-12-04T04:12:00Z'), '2026-12-04T09:12:00+05:00');
});

test('09:12 da kelgan xodim kechikdi, 09:04 — o\'z vaqtida', () => {
    const schedule = { start: '09:00', end: '18:00', graceMinutes: LATE.graceMinutes };
    const day = dt => calc.summarizeDay({ date: '2026-12-04', marks: [{ id: 'm1', user_id: 'e1', datetime: dt, status: 'in' }], schedule, leaves: [], today: '2026-12-04', nowMinutes: 11 * 60, dedupeSeconds: 60, dataSince: '2026-12-01' });
    const late = day(face.tashkentDatetime('2026-12-04T04:12:00Z'));
    assert.strictEqual(late.firstIn, '09:12');
    assert.strictEqual(late.result, 'late');
    assert.ok(late.lateMinutes > 0);
    assert.strictEqual(day('2026-12-04T09:04:00+05:00').result, 'on-time');
});
