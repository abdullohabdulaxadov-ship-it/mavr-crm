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
    setImmediate(() => process.exit(0));
});
