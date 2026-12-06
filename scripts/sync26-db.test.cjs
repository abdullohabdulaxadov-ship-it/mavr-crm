// 2+6 sinxron — DB sinovi. Faqat bir martalik (tashlab yuboriladigan) baza bilan ishga tushiring:
//   SYNC26_TEST_DB=1 DATABASE_URL=postgres://...crm_nusxa node --test scripts/sync26-db.test.cjs
// Bazada «A8» (juft) guruhi bo'lishi kerak.
const test = require('node:test');
const assert = require('node:assert');
if (!process.env.SYNC26_TEST_DB || !process.env.DATABASE_URL) { test('sync26 DB sinovi (SYNC26_TEST_DB yo\'q — o\'tkazildi)', { skip: true }, () => {}); return; }
const { pool } = require('../server/db');
const sync = require('../server/services/sync26');

const phone = `90${String(Date.now()).slice(-7)}`;
const name = `Sinovov Testbek${String(Date.now()).slice(-4).replace(/\d/g, d => 'abcdefghij'[d])}`;
const row = (extra = {}) => ({ n: name, p: phone, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi",
    pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }], start: '16.11.2026', g: '8-guruh', ...extra });
const run = (rows, att, dryRun = false) => sync.run({ rows, attendance: { [name]: { '2026-11': [{ group: '8-guruh', d: att }] } }, asOf: '2026-11-21', dryRun });

test('sinxron: dryRun saqlamaydi, apply yaratadi, ikkinchi marta 0, CRM belgisi saqlanadi', async () => {
    const before = (await pool.query('SELECT count(*)::int n FROM students')).rows[0].n;
    const dry = await run([row()], [17, 19], true);
    assert.ok(dry.totalChanges > 0);
    assert.strictEqual((await pool.query('SELECT count(*)::int n FROM students')).rows[0].n, before, 'dryRun hech narsa saqlamasligi kerak');

    const first = await run([row()], [17, 19]);
    assert.strictEqual(first.changes.leadsCreated, 1);
    assert.strictEqual(first.changes.studentsCreated, 1);
    assert.strictEqual(first.changes.membersCreated, 1);
    assert.strictEqual(first.changes.payments, 1);
    assert.strictEqual(first.changes.attendanceAdded, 3, '17, 19 — keldi; 21 — kelmadi');

    const again = await run([row()], [17, 19]);
    assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));

    // CRM'da ustoz 21-sanani «keldi» deb belgiladi; jadvalda 19 olib tashlandi
    const sid = (await pool.query(`SELECT id FROM students WHERE name = $1`, [name])).rows[0].id;
    await pool.query(`UPDATE study_attendance SET status = 'present', marked_by = 'Ustoz' WHERE student_id = $1 AND date = '2026-11-21'`, [sid]);
    // va qo'lda karta orqali qo'shimcha to'lov (dekabr) kiritdi — jadvalda dekabr ham shu summa bilan bor
    const m = (await pool.query(`SELECT id, group_id FROM study_group_members WHERE student_id = $1`, [sid])).rows[0];
    await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by)
        VALUES ($1,$2,$3,'payment',660000,'2026-11-20','card','qo''lda','Kassir')`, [sid, m.group_id, m.id]);
    const r2 = row({ pays: [...row().pays, { month: '2026-12', amount: 660000, date: '20.11.2026' }] });
    const third = await run([r2], [17]);
    assert.strictEqual(third.changes.attendanceUpdated, 1, '19 — jadval yozgani, yangilanadi');
    assert.strictEqual(third.changes.payments, 0, "qo'lda kiritilgan to'lov bilan moslashdi — ikkilanmaydi");
    assert.ok(third.conflicts.some(c => c.kind === 'davomat' && c.date === '2026-11-21'), 'CRM belgisi — ziddiyat');
    const st21 = (await pool.query(`SELECT status FROM study_attendance WHERE student_id = $1 AND date = '2026-11-21'`, [sid])).rows[0].status;
    assert.strictEqual(st21, 'present', 'CRM belgisi ustidan yozilmadi');
    assert.strictEqual((await run([r2], [17])).totalChanges, 0);
});

test("validatsiya: noto'g'ri sana/summa → 400 (500 emas)", async () => {
    await assert.rejects(sync.run({ rows: [row({ start: '31.02.2026' })] }), e => e.status === 400);
    await assert.rejects(sync.run({ rows: [row({ pays: [{ month: '2026-11', amount: 1e12, date: '18.11.2026' }] })] }), e => e.status === 400);
    await assert.rejects(sync.run({ rows: [row()], attendance: { [name]: { '2026-11': [{ group: '8-guruh', d: [40] }] } } }), e => e.status === 400);
});

test("ruxsat: qabulxona (administrator) va impersonatsiya — yo'q; admin/boshqaruvchi — ha", () => {
    const { canSync } = require('../server/routes/importTwoSix');
    assert.strictEqual(canSync({ role: 'admin', realRole: 'administrator' }), false);
    assert.strictEqual(canSync({ role: 'admin', realRole: 'admin', imp: { id: 'x' } }), false);
    assert.strictEqual(canSync({ role: 'admin', realRole: 'boshqaruvchi' }), true);
    assert.strictEqual(canSync({ role: 'admin', realRole: 'admin' }), true);
    assert.strictEqual(canSync({ role: 'teacher', realRole: 'teacher' }), false);
});

test("QA: qo'lda chiqarilgan a'zolik qayta yaratilmaydi, qarindosh telefoni, yopilgan lid, muzlatish, o'chirilgan belgi", async () => {
    const sfx = String(Date.now()).slice(-5).replace(/\d/g, d => 'klmnoprstu'[d]);
    const ph = `91${String(Date.now()).slice(-7)}`;
    const mk = (n, extra = {}) => ({ n, p: ph, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi",
        pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }], start: '16.11.2026', g: '8-guruh', ...extra });
    const A = `Qasimova Dilnoza${sfx}`;
    const att = { [A]: { '2026-11': [{ group: '8-guruh', d: [17, 19, 21] }] } };
    const first = await sync.run({ rows: [mk(A)], attendance: att, asOf: '2026-11-21', dryRun: false });
    assert.strictEqual(first.changes.membersCreated, 1);
    const sid = (await pool.query('SELECT id FROM students WHERE name = $1', [A])).rows[0].id;
    // ustoz 19-noyabr belgisini o'chirdi (audit izi bilan), a'zolik 21-noyabrdan muzlatildi, keyin qo'lda guruhdan chiqarildi
    const { rows: [mem] } = await pool.query('SELECT id, group_id FROM study_group_members WHERE student_id = $1', [sid]);
    await pool.query(`DELETE FROM study_attendance WHERE student_id = $1 AND date IN ('2026-11-19','2026-11-21')`, [sid]);
    await pool.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'attendance','',$3::jsonb,'Ustoz')`,
        [mem.group_id, sid, JSON.stringify({ date: '2026-11-19', previousStatus: 'present', status: '' })]);
    await pool.query(`UPDATE study_group_members SET data = data || $2::jsonb WHERE id = $1`, [mem.id, JSON.stringify({ freezeHistory: [{ from: '2026-11-21', until: '' }] })]);
    const r1 = await sync.run({ rows: [mk(A)], attendance: att, asOf: '2026-11-21', dryRun: false });
    assert.strictEqual(r1.changes.attendanceAdded, 0, "o'chirilgan va muzlatilgan kunlar qayta qo'shilmadi");
    assert.ok(r1.skipped.some(x => /o'chirilgan/.test(x.reason)) && r1.skipped.some(x => /muzlatilgan/.test(x.reason)));
    await pool.query(`UPDATE study_group_members SET status = 'archived', end_date = '2026-11-25', data = data || '{"removalReason":"kochdi"}'::jsonb WHERE id = $1`, [mem.id]);
    const r2 = await sync.run({ rows: [mk(A)], attendance: att, asOf: '2026-11-21', dryRun: false });
    assert.strictEqual(r2.changes.membersCreated, 0);
    assert.strictEqual(r2.changes.charges, 0);
    assert.ok(r2.conflicts.some(c => c.kind === "a'zolik arxivda"));
    // qarindosh: shu telefon, boshqa ism — qator qaysi tartibda kelsa ham noaniq, hech narsa yaratilmaydi
    const B = `Qasimova Mohira${sfx}`;
    for (const rows of [[mk(B), mk(A)], [mk(A), mk(B)]]) {
        const r = await sync.run({ rows, attendance: att, asOf: '2026-11-21', dryRun: true });
        assert.ok(r.ambiguous.some(x => x.name === B), JSON.stringify(r.ambiguous));
        assert.strictEqual(r.changes.leadsCreated, 0);
    }
    // links: 'new' — rahbar tasdiqlasa alohida lid yaratiladi
    const rn = await sync.run({ rows: [mk(B, { g: '' })], links: { [B]: 'new' }, dryRun: true });
    assert.strictEqual(rn.changes.leadsCreated, 1);
    // yopilgan lid: yangi qator, lid «muvaffaqiyatsiz» — o'quvchi yaratilmaydi
    const C = `Yopilgan Sinovbek${sfx}`;
    await sync.run({ rows: [mk(C, { p: `93${String(Date.now()).slice(-7)}`, g: '' })], dryRun: false });
    await pool.query(`UPDATE leads SET status = 'muvaffaqiyatsiz-sotuv' WHERE name = $1`, [C]);
    const rc = await sync.run({ rows: [mk(C, { p: (await pool.query('SELECT phone FROM leads WHERE name=$1', [C])).rows[0].phone })], dryRun: true });
    assert.strictEqual(rc.changes.studentsCreated, 0);
    assert.ok(rc.conflicts.some(c => c.kind === 'lid yopilgan'));
});

test("bugungi hali tugamagan darsga «kelmadi» qo'yilmaydi", async () => {
    const sg = require('../server/services/studyGroups');
    const T = sg.todayTashkent();
    const wd = sg.dateWeekday(T);
    const { rows: [g] } = await pool.query(`SELECT id, data FROM study_groups WHERE data->>'name' = 'A8'`);
    await pool.query(`UPDATE study_groups SET data = data || $2::jsonb WHERE id = $1`, [g.id, JSON.stringify({ weekdays: [wd], timeStart: '23:58', duration: 1 })]);
    try {
        const D = `Bugungi Sinovbek${String(Date.now()).slice(-4).replace(/\d/g, d => 'abcdefghij'[d])}`;
        const r = await sync.run({ rows: [{ n: D, p: `94${String(Date.now()).slice(-7)}`, st: 'Tasdiqlandi', pays: [], start: '', g: '8-guruh' }],
            attendance: { [D]: { [T.slice(0, 7)]: [{ group: '8-guruh', d: [] }] } }, asOf: T, dryRun: true });
        assert.strictEqual(r.changes.attendanceAdded, 0, 'bugungi dars hali tugamagan');
        const r0 = await sync.run({ rows: [{ n: D, p: '', st: 'Tasdiqlandi', pays: [], start: '', g: '8-guruh' }], dryRun: true });
        assert.strictEqual(r0.asOf, sg.shiftDate(T, -1), 'standart asOf — kecha');
    } finally {
        await pool.query(`UPDATE study_groups SET data = $2::jsonb WHERE id = $1`, [g.id, JSON.stringify(g.data)]);
        setImmediate(() => process.exit(0));
    }
});
