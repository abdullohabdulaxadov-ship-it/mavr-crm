// Guruh dars kunlari tarixi (data.scheduleHistory) — birlik sinovlari (bazasiz).
// Rahbar qoidasi: guruh kuni o'zgarsa ham eski davomat tarixi va ustoz maoshi o'z kuchida qoladi.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
process.env.DATABASE_URL ||= 'postgres://sinov@127.0.0.1:1/ulanmaydi'; // pool faqat so'rovda ulanadi — bu yerda so'rov yo'q
const sg = require('../server/services/studyGroups');
test.after(() => setImmediate(() => process.exit(process.exitCode || 0)));

const TOQ = [1, 3, 5], JUFT = [2, 4, 6];
// Eski algoritm (tarixsiz): hozirgi weekdays bo'yicha
const oldLessonDates = (group, month) => {
    const { start, end } = sg.monthBounds(month);
    const out = [];
    for (let d = start; d <= end; d = sg.shiftDate(d, 1)) {
        if (group.startDate && d < group.startDate) continue;
        if (group.endDate && d > group.endDate) continue;
        if ((group.weekdays || []).length && !group.weekdays.includes(sg.dateWeekday(d))) continue;
        out.push(d);
    }
    return out;
};
const err = re => e => e.status === 400 && re.test(e.message);

test("tarixsiz guruh: lessonDates va checkLessonDate o'zgarmagan", () => {
    const groups = [
        { weekdays: TOQ, startDate: '2026-09-01', endDate: '2027-06-01' },
        { weekdays: JUFT, startDate: '2026-11-10' },
        { weekdays: [] },
        { weekdays: TOQ, scheduleHistory: [] },
        { weekdays: [1, 2, 3, 4, 5, 6], endDate: '2026-11-20' },
    ];
    for (const g of groups) for (const m of ['2026-09', '2026-10', '2026-11', '2026-12', '2027-02']) {
        assert.deepEqual(sg.lessonDates(g, m), oldLessonDates(g, m), JSON.stringify({ g, m }));
    }
    sg.checkLessonDate({ weekdays: TOQ }, '2026-11-02', '2026-12-07');
    assert.throws(() => sg.checkLessonDate({ weekdays: TOQ }, '2026-11-03', '2026-12-07'), err(/dars kuni emas/));
    assert.deepEqual(sg.daysOn({ weekdays: JUFT }, '2020-01-01'), JUFT);
});

test('scheduleChange: eski grafik saqlanadi, yangisi sanadan; standart — bugun; kelajak/noto\'g\'ri sana rad', () => {
    const prev = { days: 'toq', weekdays: TOQ, timeStart: '14:00', duration: 90 };
    const next = { days: 'juft', weekdays: JUFT, timeStart: '14:00', duration: 90 };
    const c = sg.scheduleChange(prev, next, { effectiveFrom: '2026-11-16', today: '2026-12-07', actor: 'Admin' });
    assert.equal(c.from, '2026-11-16');
    assert.deepEqual(c.previous, TOQ);
    assert.deepEqual(c.history.map(e => [e.from, e.days, e.weekdays]), [['', 'toq', TOQ], ['2026-11-16', 'juft', JUFT]]);
    assert.equal(c.history[1].by, 'Admin');
    // standart — bugun (Toshkent)
    assert.equal(sg.scheduleChange(prev, next, { today: '2026-12-07' }).from, '2026-12-07');
    assert.equal(sg.scheduleChange(prev, next, { effectiveFrom: '', today: '2026-12-07' }).from, '2026-12-07');
    // kunlar o'zgarmagan (faqat vaqt) — tarix yozilmaydi
    assert.equal(sg.scheduleChange(prev, { ...prev, timeStart: '15:30' }, { today: '2026-12-07' }), null);
    assert.equal(sg.scheduleChange({ weekdays: [5, 3, 1] }, { weekdays: TOQ }, { today: '2026-12-07' }), null);
    assert.throws(() => sg.scheduleChange(prev, next, { effectiveFrom: '2026-12-08', today: '2026-12-07' }), err(/kelajak/));
    assert.throws(() => sg.scheduleChange(prev, next, { effectiveFrom: '2026-02-30', today: '2026-12-07' }), err(/noto'g'ri/));
});

test("scheduleChange: qayta o'zgartirish — keyingi yozuvlar almashtiriladi, bir xil kunlar qo'shilmaydi", () => {
    const g1 = { weekdays: JUFT, scheduleHistory: sg.scheduleChange({ weekdays: TOQ }, { weekdays: JUFT }, { effectiveFrom: '2026-11-16', today: '2026-12-07' }).history };
    // 10-noyabrdan daily: 16-noyabrdagi yozuv o'chadi
    const c2 = sg.scheduleChange(g1, { weekdays: [1, 2, 3, 4, 5, 6] }, { effectiveFrom: '2026-11-10', today: '2026-12-07' });
    assert.deepEqual(c2.history.map(e => e.from), ['', '2026-11-10']);
    assert.deepEqual(c2.previous, TOQ, '10-noyabrda amalda bo\'lgan — toq');
    // Qaytarish: 16-noyabrdan yana toq → oldingi yozuv bilan bir xil, yangi yozuv kerak emas
    const c3 = sg.scheduleChange(g1, { weekdays: TOQ }, { effectiveFrom: '2026-11-16', today: '2026-12-07' });
    assert.deepEqual(c3.history.map(e => [e.from, e.weekdays]), [['', TOQ]]);
});

test('davr chegarasi: oy o\'rtasida kun o\'zgarsa ikkala davr to\'g\'ri; eski oy o\'zgarmaydi', () => {
    const history = sg.scheduleChange({ weekdays: TOQ }, { weekdays: JUFT }, { effectiveFrom: '2026-11-16', today: '2026-12-07' }).history;
    const g = { id: 'g1', weekdays: JUFT, startDate: '2026-10-01', duration: 90, scheduleHistory: history };
    assert.deepEqual(sg.lessonDates(g, '2026-10'), oldLessonDates({ weekdays: TOQ, startDate: '2026-10-01' }, '2026-10'), 'oktabr — toq');
    assert.deepEqual(sg.lessonDates(g, '2026-11'), ['2026-11-02', '2026-11-04', '2026-11-06', '2026-11-09', '2026-11-11', '2026-11-13',
        '2026-11-17', '2026-11-19', '2026-11-21', '2026-11-24', '2026-11-26', '2026-11-28']);
    assert.deepEqual(sg.lessonDates(g, '2026-12'), oldLessonDates({ weekdays: JUFT }, '2026-12'), 'dekabr — juft');
    // Maosh faktlari: ikkala davrdagi belgilar ham hisobga kiradi
    const members = [{ groupId: 'g1', studentId: 's1', startDate: '2026-10-01', data: {} }, { groupId: 'g1', studentId: 's2', startDate: '2026-10-01', data: {} }];
    const marks = ['2026-11-02', '2026-11-13', '2026-11-17', '2026-11-28'].flatMap(date => [{ group_id: 'g1', student_id: 's1', date }, { group_id: 'g1', student_id: 's2', date }])
        .concat([{ group_id: 'g1', student_id: 's1', date: '2026-11-04' }]);
    const facts = sg.groupLessonFacts(g, members, marks, '2026-11', '2026-12-07');
    assert.equal(facts.length, 12);
    assert.equal(facts.filter(f => f.held).length, 5);
    assert.deepEqual(facts.filter(f => f.closed).map(f => f.date), ['2026-11-02', '2026-11-13', '2026-11-17', '2026-11-28']);
    // Tarixsiz (hozirgi juft) hisob — eski xato: toq davrdagi darslar yo'qolardi
    const lost = sg.groupLessonFacts({ ...g, scheduleHistory: undefined }, members, marks, '2026-11', '2026-12-07');
    assert.deepEqual(lost.filter(f => f.closed).map(f => f.date), ['2026-11-17', '2026-11-28']);
});

test("checkLessonDate: eski davrdagi dars kuniga ruxsat; chegara kuni yangi davrga tegishli", () => {
    const g = { weekdays: JUFT, scheduleHistory: [{ from: '', weekdays: TOQ }, { from: '2026-11-16', weekdays: JUFT }] };
    const today = '2026-12-07';
    sg.checkLessonDate(g, '2026-11-13', today);
    sg.checkLessonDate(g, '2026-10-05', today);
    sg.checkLessonDate(g, '2026-11-17', today);
    assert.throws(() => sg.checkLessonDate(g, '2026-11-16', today), err(/dars kuni emas/), 'dushanba 16-noyabr — yangi (juft) davr');
    assert.throws(() => sg.checkLessonDate(g, '2026-11-12', today), err(/dars kuni emas/), 'payshanba — toq davrda dars yo\'q');
    assert.throws(() => sg.checkLessonDate(g, '2026-11-23', today), err(/dars kuni emas/));
    assert.throws(() => sg.checkLessonDate(g, '2026-12-08', today), err(/Kelajak/));
});

test('normalizeScheduleHistory: tartib, takror sana (oxirgisi), noto\'g\'ri yozuvlar tashlanadi; birinchi yozuvdan oldin — birinchi', () => {
    const h = sg.normalizeScheduleHistory([
        { from: '2026-12-01', days: 'juft' }, { from: '2026-11-01', weekdays: [5, 1, 3] }, { from: '2026-11-01', weekdays: [1, 3, 5] },
        { from: '2026-13-01', weekdays: TOQ }, { from: '2026-10-01', weekdays: [8] }, { from: '2026-10-02', weekdays: [] }, null, 'x',
        { from: '2026-10-05', weekdays: [1, 4] },
    ]);
    // weekdays: [] — «hamma kun» davri (kunlari belgilanmagan eski guruh), tashlanmaydi
    assert.deepEqual(h.map(e => [e.from, e.days, e.weekdays]), [['2026-10-02', '', []], ['2026-10-05', 'custom', [1, 4]], ['2026-11-01', 'toq', TOQ], ['2026-12-01', 'juft', JUFT]]);
    const g = { weekdays: JUFT, scheduleHistory: h.slice(1) };
    assert.deepEqual(sg.daysOn(g, '2026-01-01'), [1, 4]);
    assert.deepEqual(sg.daysOn(g, '2026-11-30'), TOQ);
    assert.deepEqual(sg.daysOn(g, '2026-12-01'), JUFT);
    assert.equal(sg.weekdaysText(TOQ), 'Du-Chor-Ju');
});

test('Toshkent sanasi: UTC 2026-11-30 20:30 → 2026-12-01 (bugun standart sanasi)', () => {
    const now = new Date('2026-11-30T20:30:00Z');
    assert.equal(sg.todayTashkent(now), '2026-12-01');
    const c = sg.scheduleChange({ weekdays: TOQ }, { weekdays: JUFT }, { today: sg.todayTashkent(now) });
    assert.equal(c.from, '2026-12-01');
});

test("maosh (student-percent + attendanceOnly): «keldi» soni faqat dars kunlari (tarixli) va a'zolik davrida", () => {
    const { presentCounts } = require('../server/services/salaryPayroll');
    const g = { id: 'g1', startDate: '2026-10-01', weekdays: JUFT, scheduleHistory: [{ from: '', weekdays: TOQ }, { from: '2026-11-16', weekdays: JUFT }] };
    const members = [
        { groupId: 'g1', studentId: 's1', startDate: '2026-10-01', data: {} },
        { groupId: 'g1', studentId: 's2', startDate: '2026-11-10', data: { freezeHistory: [{ from: '2026-11-24', until: '2026-11-28' }] } },
    ];
    const rows = [
        { group_id: 'g1', student_id: 's1', date: '2026-11-02' },  // dushanba, toq davri — ✓
        { group_id: 'g1', student_id: 's1', date: '2026-11-03' },  // seshanba, toq davri — dars kuni emas
        { group_id: 'g1', student_id: 's1', date: '2026-11-17' },  // seshanba, juft davri — ✓
        { group_id: 'g1', student_id: 's1', date: '2026-11-23' },  // dushanba, juft davri — dars kuni emas
        { group_id: 'g1', student_id: 's1', date: '2026-09-30' },  // guruh boshlanishidan oldin
        { group_id: 'g1', student_id: 's2', date: '2026-11-04' },  // a'zolikdan oldin
        { group_id: 'g1', student_id: 's2', date: '2026-11-19' },  // ✓
        { group_id: 'g1', student_id: 's2', date: '2026-11-26' },  // muzlatilgan
        { group_id: 'g1', student_id: 's3', date: '2026-11-19' },  // a'zo emas
        { group_id: 'gX', student_id: 's1', date: '2026-11-19' },  // boshqa guruh
    ];
    const got = presentCounts(rows, new Map([['g1', g]]), members, sg);
    assert.deepEqual(Object.fromEntries(got), { 'g1|s1|2026-11': 2, 'g1|s2|2026-11': 1 });
    // Oldingi xulq (GROUP BY — hamma «keldi»): s1 — 4 (noyabr), s2 — 3 edi
});

test('isLessonDate: Student App heldDates filtri — off-day belgisi o\'tilgan dars hisoblanmaydi', () => {
    const a10 = { weekdays: TOQ, startDate: '2026-11-01' }; // A10/A6 kabi toq guruh: 2026-12-01 — seshanba
    assert.equal(sg.isLessonDate(a10, '2026-12-01'), false);
    assert.equal(sg.isLessonDate(a10, '2026-12-02'), true);
    assert.equal(sg.isLessonDate(a10, '2026-10-30'), false, 'boshlanishdan oldin');
    assert.equal(sg.isLessonDate({ weekdays: JUFT, scheduleHistory: [{ from: '', weekdays: TOQ }, { from: '2026-11-16', weekdays: JUFT }] }, '2026-11-13'), true, 'eski davr');
    const held = ['2026-11-30', '2026-12-01', '2026-12-02'].map(date => ({ group_id: 'g', date }));
    assert.deepEqual(held.filter(r => sg.isLessonDate(a10, r.date)).map(r => r.date), ['2026-11-30', '2026-12-02']);
});

test('checkLessonDate: mavjud off-day belgisi — o\'zgartirish/o\'chirishga ruxsat; kelajak baribir yo\'q', () => {
    const g = { weekdays: TOQ, startDate: '2026-11-01' };
    assert.throws(() => sg.checkLessonDate(g, '2026-12-01', '2026-12-07'), err(/dars kuni emas/));
    sg.checkLessonDate(g, '2026-12-01', '2026-12-07', { offDayMark: true });
    assert.throws(() => sg.checkLessonDate(g, '2026-12-08', '2026-12-07', { offDayMark: true }), err(/Kelajak/));
});

test("weekdays bo'sh (hamma kun) guruh: kun belgilansa eski davr «hamma kun» bo'lib qoladi", () => {
    const c = sg.scheduleChange({ days: '', weekdays: [] }, { days: 'toq', weekdays: TOQ }, { effectiveFrom: '2026-11-16', today: '2026-12-07' });
    assert.deepEqual(c.history.map(e => [e.from, e.weekdays]), [['', []], ['2026-11-16', TOQ]]);
    const g = { weekdays: TOQ, startDate: '2026-11-10', scheduleHistory: c.history };
    assert.deepEqual(sg.lessonDates(g, '2026-11').slice(0, 8), ['2026-11-10', '2026-11-11', '2026-11-12', '2026-11-13', '2026-11-14', '2026-11-15', '2026-11-16', '2026-11-18']);
    // weekdays umuman yo'q (eski yozuv) — ham hamma kun
    assert.deepEqual(sg.scheduleChange({ days: 'toq' }, { weekdays: JUFT }, { effectiveFrom: '2026-11-16', today: '2026-12-07' }).history[0].weekdays, []);
    assert.equal(sg.weekdaysText([]), 'hamma kun');
});

test('isLessonDate: massiv bo\'lmagan / noto\'g\'ri weekdays xavfsiz', () => {
    assert.equal(sg.isLessonDate({ weekdays: '1,3,5' }, '2026-12-01'), true, 'massiv emas — hamma kun (eski null xulqi)');
    assert.equal(sg.isLessonDate({ weekdays: null }, '2026-12-01'), true);
    assert.equal(sg.isLessonDate({ weekdays: ['1', '3', '5'] }, '2026-12-01'), false, 'satr raqamlar ham ishlaydi');
    assert.equal(sg.isLessonDate({ weekdays: ['1', '3', '5'] }, '2026-12-02'), true);
    assert.equal(sg.isLessonDate(null, '2026-12-02'), true);
    assert.equal(sg.isLessonDate({ weekdays: TOQ }, 'x'), false);
});

test('firstScheduleDiff va canBackdateSchedule', () => {
    const old = { weekdays: JUFT };
    const next = { weekdays: JUFT, scheduleHistory: [{ from: '2026-11-01', weekdays: TOQ }, { from: '2026-12-01', weekdays: JUFT }] };
    assert.equal(sg.firstScheduleDiff(old, next, '2026-11-30', '2026-11-01'), '2026-11-01');
    assert.equal(sg.firstScheduleDiff(old, next, '2026-10-31', '2026-11-01'), '', 'tasdiqlangan oy guruh boshlanishidan oldin');
    assert.equal(sg.firstScheduleDiff(old, next, '', ''), '');
    assert.equal(sg.firstScheduleDiff(old, { weekdays: JUFT, scheduleHistory: [{ from: '', weekdays: JUFT }, { from: '2026-12-05', weekdays: TOQ }] }, '2026-11-30'), '');
    assert.equal(sg.canBackdateSchedule({ role: 'admin', realRole: 'admin' }), true);
    assert.equal(sg.canBackdateSchedule({ role: 'boshliq' }), true);
    assert.equal(sg.canBackdateSchedule({ role: 'rop' }), false);
    assert.equal(sg.canBackdateSchedule({ role: 'admin', realRole: 'administrator' }), false);
});

test("lessonDateOverrides: oy uchun aniq sanalar naqsh o'rniga (A9 noyabr kabi) — barcha iste'molchilar", () => {
    const A9NOV = ['2026-11-18', '2026-11-20', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-30'];
    const g = { id: 'a9', weekdays: TOQ, startDate: '2026-11-01', scheduleHistory: [{ from: '', weekdays: JUFT }, { from: '2026-12-01', weekdays: TOQ }],
        lessonDateOverrides: { '2026-11': [...A9NOV].reverse().concat(['2026-12-02', 'x']) } };
    assert.deepEqual(sg.lessonDates(g, '2026-11'), A9NOV, 'aynan ro\'yxat (boshqa oy va noto\'g\'ri qiymat tashlanadi)');
    assert.deepEqual(sg.lessonDates(g, '2026-12').slice(0, 3), ['2026-12-02', '2026-12-04', '2026-12-07'], 'dekabr — naqsh');
    assert.equal(sg.isLessonDate(g, '2026-11-24'), true);
    assert.equal(sg.isLessonDate(g, '2026-11-17'), false, 'naqshda bor, ro\'yxatda yo\'q');
    sg.checkLessonDate(g, '2026-11-18', '2026-12-07');
    assert.throws(() => sg.checkLessonDate(g, '2026-11-19', '2026-12-07'), err(/dars kuni emas/));
    const members = [{ groupId: 'a9', studentId: 's1', startDate: '2026-11-01', data: {} }];
    const facts = sg.groupLessonFacts(g, members, [{ group_id: 'a9', student_id: 's1', date: '2026-11-24' }, { group_id: 'a9', student_id: 's1', date: '2026-11-17' }], '2026-11', '2026-12-07');
    assert.equal(facts.length, 8);
    assert.deepEqual(facts.filter(f => f.closed).map(f => f.date), ['2026-11-24']);
    const { presentCounts } = require('../server/services/salaryPayroll');
    assert.equal(presentCounts([{ group_id: 'a9', student_id: 's1', date: '2026-11-24' }, { group_id: 'a9', student_id: 's1', date: '2026-11-17' }],
        new Map([['a9', g]]), members, sg).get('a9|s1|2026-11'), 1);
    // bo'sh ro'yxat — override yo'q (naqsh)
    assert.deepEqual(sg.lessonDates({ ...g, lessonDateOverrides: { '2026-11': [] } }, '2026-11')[0], '2026-11-03');
});
