// Guruh dars kunlari tarixi — DB sinovi. Faqat bir martalik (tashlab yuboriladigan) baza nusxasi bilan:
//   GROUP_DAYS_TEST_DB=1 DATABASE_URL=postgres://...crm_nusxa DATABASE_SSL=false node --test scripts/group-days-db.test.cjs
// Sinov o'zi yaratgan guruh/o'quvchilarni oxirida o'chiradi. Sana: bugun ≥ 2026-12-01 deb hisoblanadi.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
if (!process.env.GROUP_DAYS_TEST_DB || !process.env.DATABASE_URL) { test("dars kunlari tarixi DB sinovi (GROUP_DAYS_TEST_DB yo'q — o'tkazildi)", { skip: true }, () => {}); return; }
process.env.STUDY_SCHEDULER = 'off';
const { pool } = require('../server/db');
const sg = require('../server/services/studyGroups');
const { presentCounts } = require('../server/services/salaryPayroll');
const TOQ = [1, 3, 5], JUFT = [2, 4, 6];
const tag = `gd${Date.now().toString(36)}`;
const ADMIN = { id: 'gd-admin', role: 'admin', realRole: 'admin' };
const created = { groups: [], students: [], payrolls: [] };
const ROP = { id: 'gd-rop', role: 'rop', realRole: 'rop' };

async function makeGroup(name, extra = {}) {
    const id = `g_${tag}_${created.groups.length}`;
    const data = { name, courseId: 'c-english', teacherId: 'gd-teacher', days: 'toq', weekdays: TOQ, timeStart: '14:00', duration: 90,
        roomId: '', tags: [], startDate: '2026-10-01', endDate: '2027-06-30', telegramLink: 'https://t.me/+gdtest', archived: false, ...extra };
    await pool.query('INSERT INTO study_groups (id, data) VALUES ($1, $2)', [id, JSON.stringify(data)]);
    created.groups.push(id);
    return id;
}
async function addStudent(groupId, n) {
    const sid = `s_${tag}_${created.students.length}`;
    await pool.query(`INSERT INTO students (id, name, phone) VALUES ($1, $2, '')`, [sid, `Sinov ${tag} ${n}`]);
    await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date) VALUES ($1, $2, $3, 'active', '2026-10-01')`, [`m_${sid}`, groupId, sid]);
    created.students.push(sid);
    return sid;
}
const mark = (gid, sid, date, status = 'present') => pool.query(`INSERT INTO study_attendance (group_id, student_id, date, status, marked_by)
    VALUES ($1, $2, $3, $4, 'Sinov') ON CONFLICT (group_id, student_id, date) DO UPDATE SET status = EXCLUDED.status`, [gid, sid, date, status]);
const report = async (month, gid) => (await sg.teachersReport(month, ADMIN)).rows.find(r => r.groupId === gid);
const editInput = (row, patch) => ({ ...row.data, ...patch });

test.before(async () => { await sg.ensureStudyTables(); });
test.after(async () => {
    await pool.query('DELETE FROM study_attendance WHERE group_id = ANY($1)', [created.groups]);
    await pool.query('DELETE FROM study_payroll_months WHERE group_id = ANY($1)', [created.groups]).catch(() => {});
    if (created.payrolls.length) await pool.query('DELETE FROM payrolls WHERE id = ANY($1::uuid[])', [created.payrolls]);
    await pool.query('DELETE FROM study_group_events WHERE group_id = ANY($1)', [created.groups]);
    await pool.query('DELETE FROM study_group_members WHERE group_id = ANY($1)', [created.groups]);
    await pool.query('DELETE FROM study_groups WHERE id = ANY($1)', [created.groups]);
    await pool.query('DELETE FROM students WHERE id = ANY($1)', [created.students]);
    setImmediate(() => process.exit(process.exitCode || 0));
});

test("kun o'zgarishi (o'tgan sanadan): eski oy maoshi saqlanadi, chegara oyida ikkala davr, tarix + audit", async () => {
    const gid = await makeGroup(`Sinov kunlar ${tag}`);
    const s1 = await addStudent(gid, 1), s2 = await addStudent(gid, 2);
    // Oktabr (toq): 5, 7, 9 — ikkalasi; noyabr toq davri: 2, 13; noyabr juft davri: 17, 28
    for (const d of ['2026-10-05', '2026-10-07', '2026-10-09', '2026-11-02', '2026-11-13', '2026-11-17', '2026-11-28']) { await mark(gid, s1, d); await mark(gid, s2, d); }
    const oct0 = await report('2026-10', gid), nov0 = await report('2026-11', gid);
    assert.equal(oct0.closed, 3);
    assert.equal(nov0.closed, 2, 'toq: 2 va 13 (17, 28 — toq emas)');

    const { rows: [row] } = await pool.query('SELECT * FROM study_groups WHERE id = $1', [gid]);
    // kelajak sana rad
    await assert.rejects(sg.saveGroup({ id: gid, input: editInput(row, { days: 'juft', weekdays: JUFT }), actor: 'Sinov', user: ADMIN, effectiveFrom: '2099-01-01' }), e => e.status === 400);
    const res = await sg.saveGroup({ id: gid, input: editInput(row, { days: 'juft', weekdays: JUFT }), actor: 'Sinov', user: ADMIN, effectiveFrom: '2026-11-16' });
    assert.deepEqual(res.scheduleChange, { from: '2026-11-16', previous: TOQ, next: JUFT });
    assert.deepEqual(res.group.scheduleHistory.map(e => [e.from, e.weekdays]), [['', TOQ], ['2026-11-16', JUFT]]);
    assert.ok(res.warnings.some(w => /o'tgan sanadan/.test(w)));
    const { rows: ev } = await pool.query(`SELECT text, data FROM study_group_events WHERE group_id = $1 AND kind = 'schedule-changed'`, [gid]);
    assert.equal(ev.length, 1);
    assert.match(ev[0].text, /Du-Chor-Ju → Se-Pay-Sha \(2026-11-16 dan\)/);

    const oct1 = await report('2026-10', gid), nov1 = await report('2026-11', gid);
    assert.deepEqual({ s: oct1.scheduled, h: oct1.held, c: oct1.closed }, { s: oct0.scheduled, h: oct0.held, c: oct0.closed }, 'oktabr o\'zgarmadi');
    assert.equal(nov1.closed, 4, 'noyabr: 2, 13 (toq davri) + 17, 28 (juft davri)');
    // Tarixsiz hisob (eski xato) — oktabr 0 bo'lardi
    assert.ok(!sg.lessonDates({ ...res.group, scheduleHistory: [] }, '2026-10').includes('2026-10-05'), 'tarixsiz — oktabr darslari yo\'qolardi');

    // checkLessonDate orqali davomat: eski davrdagi dars kuniga ustoz/admin belgi qo'ya oladi
    await sg.markAttendance(gid, { studentId: s1, date: '2026-11-09', status: 'absent' }, ADMIN, 'Sinov');
    await sg.markAttendance(gid, { studentId: s1, date: '2026-11-09', status: 'present' }, ADMIN, 'Sinov');
    await assert.rejects(sg.markAttendance(gid, { studentId: s1, date: '2026-11-23', status: 'present' }, ADMIN, 'Sinov'), /dars kuni emas/);
    await sg.markAttendance(gid, { studentId: s1, date: '2026-11-24', status: 'present' }, ADMIN, 'Sinov');
    const att = await sg.getAttendance(gid, '2026-11', ADMIN);
    assert.ok(att.lessons.includes('2026-11-09') && att.lessons.includes('2026-11-24') && !att.lessons.includes('2026-11-23'));
    assert.deepEqual(att.offDays, []);
});

test("tarixsiz guruh o'zgarmaydi; kunlarsiz tahrir tarix yozmaydi", async () => {
    const gid = await makeGroup(`Sinov tarixsiz ${tag}`);
    const before = await sg.getAttendance(gid, '2026-11', ADMIN);
    const { rows: [row] } = await pool.query('SELECT * FROM study_groups WHERE id = $1', [gid]);
    const res = await sg.saveGroup({ id: gid, input: editInput(row, { timeStart: '15:30' }), actor: 'Sinov', user: ADMIN, effectiveFrom: '2026-11-16' });
    assert.equal(res.group.scheduleHistory, undefined);
    assert.equal(res.scheduleChange, undefined);
    assert.deepEqual((await sg.getAttendance(gid, '2026-11', ADMIN)).lessons, before.lessons);
});

test("off-day mavjud belgi: oynada ko'rinadi, o'zgartirish/o'chirish mumkin, yangisi yo'q; maosh va Student App sanamaydi", async () => {
    const gid = await makeGroup(`Sinov offday ${tag}`, { startDate: '2026-11-01' });
    const s1 = await addStudent(gid, 'o1');
    await mark(gid, s1, '2026-12-01'); // seshanba — toq guruhda dars kuni emas (sinxron yozgan ✓)
    await mark(gid, s1, '2026-12-02');
    const att = await sg.getAttendance(gid, '2026-12', ADMIN);
    assert.deepEqual(att.offDays, ['2026-12-01']);
    assert.ok(!att.lessons.includes('2026-12-01'));
    // yangi off-day belgi — yo'q
    const s2 = await addStudent(gid, 'o2');
    await assert.rejects(sg.markAttendance(gid, { studentId: s2, date: '2026-12-01', status: 'present' }, ADMIN, 'Sinov'), /dars kuni emas/);
    // maosh: «keldi» soni off-day'ni sanamaydi
    const { rows } = await pool.query(`SELECT group_id, student_id, date::text AS date FROM study_attendance WHERE group_id = $1 AND status IN ('present','late')`, [gid]);
    const { rows: [g] } = await pool.query('SELECT id, data FROM study_groups WHERE id = $1', [gid]);
    const members = [{ groupId: gid, studentId: s1, startDate: '2026-10-01', data: {} }];
    assert.equal(presentCounts(rows, new Map([[gid, { ...g.data, id: gid }]]), members, sg).get(`${gid}|${s1}|2026-12`), 1, 'eski GROUP BY 2 sanardi');
    // Student App heldDates filtri
    assert.deepEqual(['2026-12-01', '2026-12-02'].filter(d => sg.isLessonDate(g.data, d)), ['2026-12-02']);
    // mavjud off-day belgini o'zgartirish va o'chirish
    const changed = await sg.markAttendance(gid, { studentId: s1, date: '2026-12-01', status: 'absent' }, ADMIN, 'Sinov');
    assert.equal(changed.mark.status, 'absent');
    await sg.markAttendance(gid, { studentId: s1, date: '2026-12-01', status: '' }, ADMIN, 'Sinov');
    assert.deepEqual((await sg.getAttendance(gid, '2026-12', ADMIN)).offDays, []);
});

test('setScheduleHistory: hozirgi kunlarga mos bo\'lmasa 409; dryRun yozmaydi; yozadi va takror — o\'zgarishsiz', async () => {
    const gid = await makeGroup(`Sinov set ${tag}`, { days: 'juft', weekdays: JUFT, startDate: '2026-11-01' });
    const entries = [{ from: '2026-11-01', weekdays: TOQ }, { from: '2026-12-01', days: 'juft' }];
    await assert.rejects(sg.setScheduleHistory(gid, [{ from: '2026-11-01', weekdays: TOQ }], 'Sinov'), e => e.status === 409);
    await assert.rejects(sg.setScheduleHistory(gid, [{ from: '2099-01-01', weekdays: JUFT }], 'Sinov'), e => e.status === 400);
    await assert.rejects(sg.setScheduleHistory(gid, [{ from: '2026-11-01', weekdays: [9] }], 'Sinov'), e => e.status === 400);
    const dry = await sg.setScheduleHistory(gid, entries, 'Sinov', { dryRun: true });
    assert.equal(dry.changed, true);
    assert.equal((await pool.query('SELECT data FROM study_groups WHERE id = $1', [gid])).rows[0].data.scheduleHistory, undefined);
    const r = await sg.setScheduleHistory(gid, entries, 'Sinov');
    assert.equal(r.changed, true);
    assert.equal(sg.lessonDates(r.group, '2026-11').length, 13, 'noyabr — toq');
    assert.equal((await sg.setScheduleHistory(gid, entries, 'Boshqa')).changed, false);
    const { rows: ev } = await pool.query(`SELECT count(*)::int n FROM study_group_events WHERE group_id = $1 AND kind = 'schedule-changed'`, [gid]);
    assert.equal(ev[0].n, 1);
});

test("effectiveFrom: o'tgan sana faqat admin/boshliq; tasdiqlangan maosh oyidan oldin — hech kim (400)", async () => {
    const gid = await makeGroup(`Sinov lock ${tag}`);
    const { rows: [row] } = await pool.query('SELECT * FROM study_groups WHERE id = $1', [gid]);
    const juft = editInput(row, { days: 'juft', weekdays: JUFT });
    await assert.rejects(sg.saveGroup({ id: gid, input: juft, actor: 'ROP', user: ROP, effectiveFrom: '2026-11-20' }), e => e.status === 403 && /admin yoki boshliq/.test(e.message));
    // guruh maoshi noyabr uchun tasdiqlangan (study_payroll_months)
    await pool.query(`CREATE TABLE IF NOT EXISTS study_payroll_months (group_id text NOT NULL, month text NOT NULL, data jsonb NOT NULL, PRIMARY KEY(group_id,month))`);
    await pool.query(`INSERT INTO study_payroll_months (group_id, month, data) VALUES ($1, '2026-11', '{"versions":[]}')`, [gid]);
    await assert.rejects(sg.saveGroup({ id: gid, input: juft, actor: 'Admin', user: ADMIN, effectiveFrom: '2026-11-20' }),
        e => e.status === 400 && e.code === 'SCHEDULE_LOCKED' && /2026-11-30 gacha ustoz maoshi tasdiqlangan — dars kunlarini eng erta 2026-12-01/.test(e.message));
    const detail = await sg.getGroupDetail(gid, ADMIN);
    assert.deepEqual(detail.schedule, { lockedUntil: '2026-11-30', canBackdate: true });
    assert.equal((await sg.getGroupDetail(gid, ROP)).schedule.canBackdate, false);
    const ok = await sg.saveGroup({ id: gid, input: juft, actor: 'Admin', user: ADMIN, effectiveFrom: '2026-12-01' });
    assert.equal(ok.scheduleChange.from, '2026-12-01');
    // ROP — bugungi sanadan mumkin
    const { rows: [row2] } = await pool.query('SELECT * FROM study_groups WHERE id = $1', [gid]);
    const r2 = await sg.saveGroup({ id: gid, input: editInput(row2, { days: 'toq', weekdays: TOQ }), actor: 'ROP', user: ROP });
    assert.equal(r2.scheduleChange.from, sg.todayTashkent());
});

test('effectiveFrom: ustozning tasdiqlangan payrolls davri ham chegara; setScheduleHistory 409 / dryRun ogohlantirish', async () => {
    const { rows: [emp] } = await pool.query('SELECT id FROM hr_employees ORDER BY id LIMIT 1');
    const gid = await makeGroup(`Sinov lock2 ${tag}`, { teacherId: emp.id, days: 'juft', weekdays: JUFT, startDate: '2026-11-01' });
    const pid = require('node:crypto').randomUUID();
    await pool.query(`INSERT INTO payrolls (id, employee_id, date_start, date_end, status, basis_hash, fixed_amount, new_kpi_amount, old_kpi_amount,
        teacher_amount, bonus_amount, penalty_amount, advance_amount, total_amount, approved_by)
        VALUES ($1, $2, '2026-11-01', '2026-11-15', 'approved', $3, 0,0,0,0,0,0,0,0, 'Sinov')`, [pid, emp.id, 'a'.repeat(64)]);
    created.payrolls.push(pid);
    const { rows: [row] } = await pool.query('SELECT * FROM study_groups WHERE id = $1', [gid]);
    await assert.rejects(sg.saveGroup({ id: gid, input: editInput(row, { days: 'toq', weekdays: TOQ }), actor: 'Admin', user: ADMIN, effectiveFrom: '2026-11-10' }),
        e => e.code === 'SCHEDULE_LOCKED' && /2026-11-15 gacha/.test(e.message));
    const entries = [{ from: '2026-11-01', days: 'toq' }, { from: '2026-12-01', days: 'juft' }];
    const dry = await sg.setScheduleHistory(gid, entries, 'Sinov', { dryRun: true });
    assert.equal(dry.lockedUntil, '2026-11-15');
    assert.match(dry.warnings[0], /2026-11-01 sanasidagi dars kunlarini o'zgartiradi, lekin 2026-11-15 gacha/);
    await assert.rejects(sg.setScheduleHistory(gid, entries, 'Sinov'), e => e.status === 409 && e.code === 'SCHEDULE_LOCKED');
    // tasdiqlangan davrga tegmaydigan tarix — yoziladi
    const r = await sg.setScheduleHistory(gid, [{ from: '2026-11-01', days: 'juft' }, { from: '2026-11-20', days: 'toq' }, { from: '2026-12-01', days: 'juft' }], 'Sinov');
    assert.equal(r.changed, true);
});

test("off-day belgi: «Kelmadi» — absence-job va risk yo'q; getAlerts/missed30 off-day sanamaydi; a'zolikdan tashqarida faqat o'chirish", async () => {
    const gid = await makeGroup(`Sinov risk ${tag}`, { startDate: '2026-11-01' }); // toq: Du/Chor/Ju
    const s1 = await addStudent(gid, 'r1');
    const off = ['2026-11-10', '2026-11-17', '2026-11-24', '2026-12-01']; // seshanbalar
    for (const d of off) await mark(gid, s1, d, 'present');
    for (const d of off) {
        const r = await sg.markAttendance(gid, { studentId: s1, date: d, status: 'absent' }, ADMIN, 'Sinov');
        assert.equal(r.missed, 0, 'off-day «Kelmadi» qoldirilgan dars emas');
        assert.equal(r.atRisk, false);
    }
    const { rows: [jobs] } = await pool.query(`SELECT count(*)::int n FROM study_group_events WHERE group_id = $1 AND kind = 'absence-job'`, [gid]);
    assert.equal(jobs.n, 0, 'ota-onaga xabar navbatga qo\'yilmadi');
    assert.ok(!(await sg.getAlerts(ADMIN)).alerts.some(a => a.groupId === gid));
    assert.equal((await sg.getGroupDetail(gid, ADMIN)).members.find(m => m.studentId === s1).missed30, 0);
    // dars kunlarida 4 ta «Kelmadi» — xavf (taqqoslash)
    for (const d of ['2026-11-09', '2026-11-16', '2026-11-23', '2026-11-30']) await sg.markAttendance(gid, { studentId: s1, date: d, status: 'absent' }, ADMIN, 'Sinov');
    const al = (await sg.getAlerts(ADMIN)).alerts.find(a => a.groupId === gid);
    assert.equal(al.missed, 4);
    assert.equal(al.lastDate, '2026-11-30');
    const { rows: [jobs2] } = await pool.query(`SELECT count(*)::int n FROM study_group_events WHERE group_id = $1 AND kind = 'absence-job'`, [gid]);
    assert.equal(jobs2.n, 4);
    // a'zolik davri tashqarisidagi off-day belgi: o'zgartirish — 409, o'chirish — mumkin
    const s2 = await addStudent(gid, 'r2');
    await pool.query(`UPDATE study_group_members SET start_date = '2026-12-02' WHERE student_id = $1`, [s2]);
    await mark(gid, s2, '2026-12-01', 'present');
    await assert.rejects(sg.markAttendance(gid, { studentId: s2, date: '2026-12-01', status: 'absent' }, ADMIN, 'Sinov'), e => e.status === 409 && /faqat o'chirish/.test(e.message));
    await sg.markAttendance(gid, { studentId: s2, date: '2026-12-01', status: '' }, ADMIN, 'Sinov');
    assert.equal((await pool.query('SELECT count(*)::int n FROM study_attendance WHERE student_id = $1', [s2])).rows[0].n, 0);
});

test("setLessonDateOverrides: audit, idempotent, kelajak/boshqa oy 400, tasdiqlangan maosh 409 (dryRun ogohlantirish), [] — o'chirish", async () => {
    const gid = await makeGroup(`Sinov ov ${tag}`, { days: 'toq', weekdays: TOQ, startDate: '2026-11-01' });
    const dates = ['2026-11-18', '2026-11-20', '2026-11-24', '2026-11-25', '2026-11-26', '2026-11-27', '2026-11-28', '2026-11-30'];
    await assert.rejects(sg.setLessonDateOverrides(gid, '2026-11', ['2026-12-01'], 'Sinov'), e => e.status === 400);
    await assert.rejects(sg.setLessonDateOverrides(gid, '2026-11', ['2026-11-31'], 'Sinov'), e => e.status === 400);
    await assert.rejects(sg.setLessonDateOverrides(gid, '2099-01', ['2099-01-02'], 'Sinov'), e => e.status === 400 && /Kelajak/.test(e.message));
    const r = await sg.setLessonDateOverrides(gid, '2026-11', [...dates].reverse(), 'Sinov');
    assert.equal(r.changed, true);
    assert.deepEqual(r.group.lessonDateOverrides, { '2026-11': dates });
    assert.deepEqual((await sg.getAttendance(gid, '2026-11', ADMIN)).lessons, dates);
    assert.equal((await sg.setLessonDateOverrides(gid, '2026-11', dates, 'Boshqa')).changed, false);
    const { rows: ev } = await pool.query(`SELECT text FROM study_group_events WHERE group_id = $1 AND kind = 'schedule-changed'`, [gid]);
    assert.equal(ev.length, 1);
    assert.match(ev[0].text, /2026-11 dars sanalari — aniq ro'yxat \(8 ta\): 18, 20, 24/);
    // maosh tasdiqlangan — o'zgartirish 409, dryRun ogohlantiradi
    await pool.query(`INSERT INTO study_payroll_months (group_id, month, data) VALUES ($1, '2026-11', '{"versions":[]}')`, [gid]);
    const dry = await sg.setLessonDateOverrides(gid, '2026-11', [], 'Sinov', { dryRun: true });
    assert.equal(dry.lockedUntil, '2026-11-30');
    assert.match(dry.warnings[0], /tasdiqlangan/);
    await assert.rejects(sg.setLessonDateOverrides(gid, '2026-11', [], 'Sinov'), e => e.status === 409 && e.code === 'SCHEDULE_LOCKED');
    await pool.query('DELETE FROM study_payroll_months WHERE group_id = $1', [gid]);
    const off = await sg.setLessonDateOverrides(gid, '2026-11', [], 'Sinov');
    assert.equal(off.group.lessonDateOverrides, undefined);
    assert.equal((await sg.getAttendance(gid, '2026-11', ADMIN)).lessons[0], '2026-11-02');
});
