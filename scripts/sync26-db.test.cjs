// 2+6 sinxron — DB sinovi. Faqat bir martalik (tashlab yuboriladigan) baza bilan ishga tushiring:
//   SYNC26_TEST_DB=1 DATABASE_URL=postgres://...crm_nusxa node --test scripts/sync26-db.test.cjs
// Bazada «A8» (juft) guruhi bo'lishi kerak.
const test = require('node:test');
const assert = require('node:assert');
if (!process.env.SYNC26_TEST_DB || !process.env.DATABASE_URL) { test('sync26 DB sinovi (SYNC26_TEST_DB yo\'q — o\'tkazildi)', { skip: true }, () => {}); return; }
const { pool } = require('../server/db');
const sync = require('../server/services/sync26');
test.after(() => setImmediate(() => process.exit(process.exitCode || 0)));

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
    }
});

test("QA-2: boshqa guruhdagi qo'lda arxiv, links 'new' idempotent, bitta lidni ikki qator, noto'g'ri links 400, eski import 410/403", async () => {
    const sfx = String(Date.now()).slice(-5).replace(/\d/g, d => 'klmnoprstu'[d]);
    const ph = `95${String(Date.now()).slice(-7)}`;
    const mk = (n, extra = {}) => ({ n, p: ph, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi",
        pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }], start: '16.11.2026', g: '8-guruh', ...extra });
    // 1) A8 da yaratilib, qo'lda arxivlangan; jadval endi 9-guruh deydi → yangi a'zolik/hisob yo'q
    const A = `Arxivova Sevara${sfx}`;
    await sync.run({ rows: [mk(A)], dryRun: false });
    const sid = (await pool.query('SELECT id FROM students WHERE name = $1', [A])).rows[0].id;
    await pool.query(`UPDATE study_group_members SET status = 'archived', end_date = '2026-11-25', data = data || '{"removalReason":"kochdi","removedBy":"Admin"}'::jsonb WHERE student_id = $1`, [sid]);
    const ledBefore = (await pool.query('SELECT count(*)::int n FROM study_ledger WHERE student_id = $1', [sid])).rows[0].n;
    const r1 = await sync.run({ rows: [mk(A, { g: '9-guruh' })], dryRun: false });
    assert.strictEqual(r1.changes.membersCreated, 0);
    assert.ok(r1.conflicts.some(c => c.kind === "a'zolik arxivda"), JSON.stringify(r1.conflicts));
    assert.strictEqual((await pool.query('SELECT count(*)::int n FROM study_ledger WHERE student_id = $1', [sid])).rows[0].n, ledBefore);
    // 2) links 'new' — 3 marta: 1-si yaratadi, keyingilari 0 (jadval kaliti bilan topiladi)
    const B = `Yangiyeva Zuhra${sfx}`;
    const rowsB = [mk(B, { g: '' })];
    const n1 = await sync.run({ rows: rowsB, links: { [B]: 'new' }, dryRun: false });
    assert.strictEqual(n1.changes.leadsCreated, 1);
    for (let i = 0; i < 2; i++) assert.strictEqual((await sync.run({ rows: rowsB, links: { [B]: 'new' }, dryRun: false })).totalChanges, 0);
    assert.strictEqual((await pool.query(`SELECT count(*)::int n FROM leads WHERE name = $1 AND deleted_at IS NULL`, [B])).rows[0].n, 1);
    // 3) Munira/Munisa: bitta lidni ikki qator da'vo qiladi — tartibdan qat'i nazar ikkalasi ham noaniq
    const M = `Sinovova Munira${sfx}`, M2 = `Sinovova Munisa${sfx}`;
    const ph2 = `96${String(Date.now()).slice(-7)}`;
    await sync.run({ rows: [mk(M, { p: ph2, g: '' })], dryRun: false });
    // bir telefon + to'liq ism mos (Munira/Munisa, egizaklar) — sinxron to'xtamaydi: ikkala qator noaniq, qolganlari ishlaydi
    await pool.query(`UPDATE leads SET extra_data = extra_data - 'twoSixSheetKey' WHERE name = $1`, [M]);
    const other = `Boshqa Qator${sfx}`;
    for (const rows of [[mk(M, { p: ph2, g: '' }), mk(M2, { p: ph2, g: '' }), mk(other, { p: '', g: '' })], [mk(M2, { p: ph2, g: '' }), mk(M, { p: ph2, g: '' }), mk(other, { p: '', g: '' })]]) {
        const r = await sync.run({ rows, dryRun: true });
        assert.ok([M, M2].every(n => r.ambiguous.some(x => x.name === n && /egizak/.test(x.candidates.join()))), JSON.stringify(r.ambiguous));
        assert.strictEqual(r.changes.leadsCreated, 1, "boshqa qator ishladi");
    }
    // links bilan har biri alohida lidga — qabul; ikkinchi ishga links kerak emas (kalit yozildi)
    const leadMid = (await pool.query(`SELECT id FROM leads WHERE name = $1`, [M])).rows[0].id;
    const tw = [mk(M, { p: ph2, g: '' }), mk(M2, { p: ph2, g: '' })];
    const rl = await sync.run({ rows: tw, links: { [M]: leadMid, [M2]: 'new' }, dryRun: false });
    assert.strictEqual(rl.ambiguous.length, 0, JSON.stringify(rl.ambiguous));
    assert.strictEqual(rl.changes.leadsCreated, 1);
    assert.ok(rl.students.some(x => x.name === M && x.actions.includes('lid: jadval kaliti (links)')));
    assert.strictEqual((await sync.run({ rows: tw, dryRun: false })).totalChanges, 0, "keyingi ishga links shart emas");
    // 4) links tekshiruvi — 400
    const leadM = (await pool.query(`SELECT id FROM leads WHERE name = $1`, [M])).rows[0].id;
    await assert.rejects(sync.run({ rows: [mk(M, { p: ph2 })], links: { [M]: 'l-yoq' } }), e => e.status === 400 && /topilmadi/.test(e.message));
    await assert.rejects(sync.run({ rows: [mk('Begona Odam', { p: '901112233' })], links: { 'Begona Odam': leadM } }), e => e.status === 400 && /mos emas/.test(e.message));
    await assert.rejects(sync.run({ rows: [mk(M, { p: ph2 }), mk(M2, { p: ph2 })], links: { [M]: leadM, [M2]: leadM } }), e => e.status === 400 && /(bir nechta|boshqa qatoriga)/.test(e.message));
    await assert.rejects(sync.run({ rows: [mk(M)], links: { 'Yo\'q Qator': leadM } }), e => e.status === 400);
    await assert.rejects(sync.run({ rows: [mk(M)], asOf: '2026-02-31' }), e => e.status === 400);
    // 5) 2+6 bosqichi qo'lda «bekor» — twoSixStatus ham yangilanmaydi
    await pool.query(`UPDATE leads SET extra_data = extra_data || '{"twoSixStage":"bekor"}'::jsonb WHERE id = $1`, [leadM]);
    const rb = await sync.run({ rows: [mk(M, { p: ph2, g: '', st: 'Tasdiqlandi' })], dryRun: true });
    assert.strictEqual(rb.changes.leadsUpdated, 0);
    assert.ok(rb.conflicts.some(c => c.kind === 'lid yopilgan'));
    // 6) eski import marshruti: 410 (rahbar), 403 (qabulxona)
    const router = require('../server/routes/importTwoSix');
    const layer = router.stack.find(l => l.route?.path === '/two-six' && l.route.methods.post);
    const call = user => new Promise(res => { const out = { status(c) { this.c = c; return this; }, json(b) { res({ c: this.c, b }); } }; layer.route.stack.slice(-1)[0].handle({ user }, out); });
    assert.strictEqual((await call({ role: 'admin', realRole: 'administrator' })).c, 403);
    assert.strictEqual((await call({ role: 'admin', realRole: 'admin' })).c, 410);
});

test("QA-3: takror qator 400, A-guruh arxivi + boshqa (T26) guruhda faol, kalit soxtalashtirish, kalit/links to'qnashuvi, qat'iy links", async () => {
    const db = require('../server/db');
    const sfx = String(Date.now()).slice(-5).replace(/\d/g, d => 'klmnoprstu'[d]);
    const ph = `97${String(Date.now()).slice(-7)}`;
    const mk = (n, extra = {}) => ({ n, p: ph, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi",
        pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }], start: '16.11.2026', g: '8-guruh', ...extra });
    // 1) bir xil qator ikki marta — 400 (links 'new' bilan ham)
    const D = `Takrorova Nilufar${sfx}`;
    await assert.rejects(sync.run({ rows: [mk(D), mk(` ${D}`, { p: `+998 ${ph}` })] }), e => e.status === 400 && /Takrorlangan/.test(e.message));
    await assert.rejects(sync.run({ rows: [mk(D), mk(D)], links: { [D]: 'new' } }), e => e.status === 400);
    assert.strictEqual((await pool.query('SELECT count(*)::int n FROM leads WHERE name = $1', [D])).rows[0].n, 0);
    // 2) A8 dan qo'lda chiqarilgan, lekin T26 (boshqa yo'nalish) guruhida faol — baribir ziddiyat, A9 ga qo'shilmaydi
    const A = `Ikkiyoqlama Kamola${sfx}`;
    await sync.run({ rows: [mk(A)], dryRun: false });
    const sid = (await pool.query('SELECT id FROM students WHERE name = $1', [A])).rows[0].id;
    await pool.query(`UPDATE study_group_members SET status = 'archived', end_date = '2026-11-25', data = data || '{"removalReason":"kochdi","removedBy":"Admin"}'::jsonb WHERE student_id = $1`, [sid]);
    const t26 = (await pool.query(`SELECT id FROM study_groups WHERE data->>'name' = 'T26' AND deleted_at IS NULL`)).rows[0].id;
    await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active','2026-11-26','{}'::jsonb)`, [`m_t26${sfx}`, t26, sid]);
    const r2 = await sync.run({ rows: [mk(A, { g: '9-guruh' })], dryRun: false });
    assert.strictEqual(r2.changes.membersCreated, 0);
    assert.ok(r2.conflicts.some(c => c.kind === "a'zolik arxivda"), JSON.stringify(r2.conflicts));
    // 3) twoSixSheetKey klientdan yozilmaydi (yangi lid ham, mavjud lid PATCH ham)
    const fake = `l_fake${sfx}`;
    await db.upsertLead({ id: fake, name: 'Soxta Kalit', phone: '', status: 'yangi-lidlar', twoSixSheetKey: 'x'.repeat(24), comments: [], attachments: [] }, 'english', { name: 'Klient' });
    assert.strictEqual((await pool.query(`SELECT extra_data->>'twoSixSheetKey' k FROM leads WHERE id = $1`, [fake])).rows[0].k, null);
    const leadA = (await pool.query(`SELECT id, updated_at FROM leads WHERE name = $1`, [A])).rows[0];
    const keyA = (await pool.query(`SELECT extra_data->>'twoSixSheetKey' k FROM leads WHERE id = $1`, [leadA.id])).rows[0].k;
    await db.upsertLead({ id: leadA.id, updatedAt: leadA.updated_at, twoSixSheetKey: 'boshqa' }, 'english', { name: 'Klient' });
    assert.strictEqual((await pool.query(`SELECT extra_data->>'twoSixSheetKey' k FROM leads WHERE id = $1`, [leadA.id])).rows[0].k, keyA, 'bazadagi kalit saqlandi');
    // 4) kalit mos, lekin CRM'da telefon o'zgargan — noaniq; kalit ↔ links to'qnashuvi — 400
    const B = `Kalitova Shahzoda${sfx}`;
    const phB = `98${String(Date.now()).slice(-7)}`;
    await sync.run({ rows: [mk(B, { p: phB, g: '' })], dryRun: false });
    const leadB = (await pool.query(`SELECT id FROM leads WHERE name = $1`, [B])).rows[0].id;
    await assert.rejects(sync.run({ rows: [mk(B, { p: phB, g: '' })], links: { [B]: leadA.id } }), e => e.status === 400 && /jadval kaliti/.test(e.message));
    await pool.query(`UPDATE leads SET phone = '+998900000001' WHERE id = $1`, [leadB]);
    const r4 = await sync.run({ rows: [mk(B, { p: phB, g: '' })], dryRun: true });
    assert.ok(r4.ambiguous.some(x => x.name === B && /kaliti/.test(x.candidates.join())), JSON.stringify(r4.ambiguous));
    // rahbar links bilan aynan shu lidni ko'rsatdi — tasdiq: lid topiladi, noaniq emas
    const r4b = await sync.run({ rows: [mk(B, { p: phB, g: '', st: 'Tasdiqlandi' })], links: { [B]: leadB }, dryRun: true });
    assert.ok(!r4b.ambiguous.some(x => x.name === B), JSON.stringify(r4b.ambiguous));
    assert.strictEqual(r4b.changes.leadsUpdated, 2, 'twoSixStatus + qayta tasdiqlangan lid izi');
    // 6) bir telefon + mos ism (boshqacha yozilgan) — noaniq, 400 emas
    const r6 = await sync.run({ rows: [mk(`Takrorova Nilufar${sfx}`), mk(`Taqrorova Nilufar${sfx}`)], dryRun: true });
    assert.strictEqual(r6.ambiguous.filter(x => /egizak/.test(x.candidates.join())).length, 2);
    // 8) QA: lid kaliti bor, lekin biriktirilgan o'quvchi begona (Dilnoza → Begonayev), qator «Dilshoda» deb links bilan
    const Dn = `Kalitli Dilnoza${sfx}`, Ds = `Kalitli Dilshoda${sfx}`;
    const phD = `99${String(Date.now()).slice(-7)}`;
    await sync.run({ rows: [mk(Dn, { p: phD })], dryRun: false });
    const leadD = (await pool.query(`SELECT id, extra_data->>'activeStudentId' sid FROM leads WHERE name = $1`, [Dn])).rows[0];
    await pool.query(`UPDATE students SET name = 'Begonayev Sardor', phone = '+998901110000' WHERE id = $1`, [leadD.sid]);
    await assert.rejects(sync.run({ rows: [mk(Ds, { p: phD })], links: { [Ds]: leadD.id } }), e => e.status === 400 && /Begonayev/.test(e.message));
    const r8 = await sync.run({ rows: [mk(Dn, { p: phD })], dryRun: true });
    assert.ok(r8.ambiguous.some(x => x.name === Dn && /Begonayev/.test(x.candidates.join())), JSON.stringify(r8.ambiguous));
    assert.strictEqual(r8.changes.payments + r8.changes.membersCreated + r8.changes.attendanceAdded, 0);
    // 9) CRM'da qisqa ism («Abubakir») — links bilan tasdiqlangach kalit + iz yoziladi, keyingi ishga links shart emas;
    //    CRM'da ism keyin o'zgarsa — yana noaniq
    const Full = `Dostonov Abubakir${sfx}`, phS = `33${String(Date.now()).slice(-7)}`;
    const lidS = `l_short${sfx}`;
    await db.upsertLead({ id: lidS, name: 'Abubakir', phone: `+998${phS}`, status: 'qaror-jarayonida', program: '2+6', twoSixStatus: 'Tasdiqlandi', comments: [], attachments: [] }, 'english', { name: 'Menejer' });
    const rowS = [mk(Full, { p: phS, g: '' })];
    assert.ok((await sync.run({ rows: rowS, dryRun: true })).ambiguous.some(x => x.name === Full));
    assert.ok((await sync.run({ rows: rowS, links: { [Full]: lidS }, dryRun: false })).students.some(x => x.actions.includes('lid: jadval kaliti (links)')));
    const again9 = await sync.run({ rows: rowS, dryRun: false });
    assert.strictEqual(again9.totalChanges, 0); assert.strictEqual(again9.ambiguous.length, 0);
    await pool.query(`UPDATE leads SET name = 'Abubakir Boshqa' WHERE id = $1`, [lidS]);
    assert.ok((await sync.run({ rows: rowS, dryRun: true })).ambiguous.some(x => x.name === Full), "CRM'da o'zgargan — qayta tasdiq kerak");
    // 7) davomatdagi ism ro'yxatda yo'q — ogohlantirish va taklif (avtomatik bog'lanmaydi)
    const E = `Abduraximova Oyshaxon${sfx}`;
    const r7 = await sync.run({ rows: [mk(E, { p: '', g: '' })], attendance: { [`Abduraximova Oishaxon${sfx}`]: { '2026-11': [{ group: '8-guruh', d: [17, 19] }] } }, dryRun: true });
    assert.deepStrictEqual(r7.attendanceUnmatched.map(u => [u.marks, u.suggestions]), [[2, [E]]]);
    assert.ok(r7.warnings.some(w => /ro'yxatda topilmadi/.test(w)));
    // 5) links: telefon mos emas, faqat familiya o'xshash — 400
    const C = `Ikkiyoqlama Mohira${sfx}`;
    await assert.rejects(sync.run({ rows: [mk(C, { p: '901234560', g: '' })], links: { [C]: leadA.id } }), e => e.status === 400 && /to'liq mos emas/.test(e.message));
});

test("QA-6: o'quvchi faqat lid bog'lanishi yoki studentLinks orqali (S4, S5, S7, S3b, S8e)", async () => {
    const db = require('../server/db');
    const sfx = String(Date.now()).slice(-5).replace(/\d/g, d => 'klmnoprstu'[d]);
    const ph = () => `9${String(Date.now() + Math.floor(Math.random() * 1e6)).slice(-8)}`;
    const mk = (n, p, extra = {}) => ({ n, p, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi",
        pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }], start: '16.11.2026', g: '8-guruh', ...extra });
    const a8 = (await pool.query(`SELECT id FROM study_groups WHERE data->>'name' = 'A8' AND deleted_at IS NULL`)).rows[0].id;
    const count = async (sql, args) => (await pool.query(sql, args)).rows[0].n;
    // S4: lidsiz, lekin ism + telefon mos o'quvchi bor (lidga bog'lanmagan) — avtomatik bog'lanmaydi, noaniq; studentLinks bilan tasdiq
    const n4 = `Lidsizova Kamola${sfx}`, p4 = ph(), s4 = `s_s4${sfx}`;
    await pool.query(`INSERT INTO students (id, name, phone, extra_data) VALUES ($1,$2,$3,'{}'::jsonb)`, [s4, n4, `+998${p4}`]);
    const r4 = await sync.run({ rows: [mk(n4, p4)], dryRun: true });
    assert.ok(r4.ambiguous.some(x => x.name === n4 && x.candidates.join().includes(s4)), JSON.stringify(r4.ambiguous));
    assert.strictEqual(r4.changes.payments + r4.changes.studentsCreated, 0);
    const r4b = await sync.run({ rows: [mk(n4, p4)], studentLinks: { [n4]: s4 }, dryRun: false });
    assert.strictEqual(r4b.changes.studentsCreated, 0); assert.strictEqual(r4b.changes.membersCreated, 1);
    assert.strictEqual(await count(`SELECT count(*)::int n FROM study_ledger WHERE student_id = $1 AND kind = 'payment'`, [s4]), 1);
    assert.strictEqual((await sync.run({ rows: [mk(n4, p4)], dryRun: false })).totalChanges, 0, 'keyingi ishga studentLinks shart emas');
    // S5: guruhda bir xil ismli (boshqa telefon) lidga bog'lanmagan o'quvchi — noaniq, unga to'lov yozilmaydi
    const n5 = `Guruhdosh Aziza${sfx}`, s5 = `s_s5${sfx}`;
    await pool.query(`INSERT INTO students (id, name, phone, extra_data) VALUES ($1,$2,'+998901234567','{}'::jsonb)`, [s5, n5]);
    await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active','2026-11-16','{}'::jsonb)`, [`m_s5${sfx}`, a8, s5]);
    const r5 = await sync.run({ rows: [mk(n5, ph())], dryRun: true });
    assert.ok(r5.ambiguous.some(x => x.name === n5 && x.candidates.join().includes(s5)), JSON.stringify(r5.ambiguous));
    assert.strictEqual(r5.changes.payments, 0);
    // studentLinks noto'g'ri — 400 (boshqa ism / boshqa lidga bog'langan)
    await assert.rejects(sync.run({ rows: [mk(`Boshqa Odamjon${sfx}`, ph())], studentLinks: { [`Boshqa Odamjon${sfx}`]: s5 } }), e => e.status === 400);
    await assert.rejects(sync.run({ rows: [mk(`Lidsizova Kamola${sfx}x`, ph())], studentLinks: { [`Lidsizova Kamola${sfx}x`]: s4 } }), e => e.status === 400 && /boshqa lidga/.test(e.message));
    // S7: egizaklar links bilan — ikkinchisiga birinchining o'quvchisi tanlanmaydi, alohida o'quvchi yaratiladi
    const t1 = `Egizakova Munira${sfx}`, t2 = `Egizakova Munisa${sfx}`, p7 = ph();
    await sync.run({ rows: [mk(t1, p7)], dryRun: false });
    const l1 = (await pool.query(`SELECT id, extra_data->>'activeStudentId' sid FROM leads WHERE name = $1`, [t1])).rows[0];
    const r7 = await sync.run({ rows: [mk(t1, p7), mk(t2, p7)], links: { [t1]: l1.id, [t2]: 'new' }, dryRun: false });
    assert.strictEqual(r7.changes.studentsCreated, 1, JSON.stringify(r7.ambiguous));
    const sid2 = (await pool.query(`SELECT id FROM students WHERE name = $1`, [t2])).rows[0].id;
    assert.notStrictEqual(sid2, l1.sid);
    assert.strictEqual(await count(`SELECT count(*)::int n FROM study_ledger WHERE student_id = $1 AND kind = 'payment'`, [l1.sid]), 1, "birinchi egizakka ikkinchi to'lov yozilmadi");
    // S3b: aka-uka bitta telefonda — lidga biriktirilgan o'quvchi «Karimov Sardor», qator «Karimov Jasur»: mos emas
    const p3 = ph(), sA = `s_s3${sfx}`, lA = `l_s3${sfx}`;
    await pool.query(`INSERT INTO students (id, name, phone, extra_data) VALUES ($1,$2,$3,$4::jsonb)`, [sA, `Karimov Sardor${sfx}`, `+998${p3}`, JSON.stringify({ leadRef: { id: lA, lang: 'english' } })]);
    await db.upsertLead({ id: lA, name: `Karimov Jasur${sfx}`, phone: `+998${p3}`, status: 'qaror-jarayonida', program: '2+6', twoSixStatus: 'Tasdiqlandi', comments: [], attachments: [] }, 'english', { name: 'Menejer' });
    const r3 = await sync.run({ rows: [mk(`Karimov Jasur${sfx}`, p3)], dryRun: true });
    assert.ok(r3.ambiguous.some(x => /Karimov Sardor/.test(x.candidates.join())), JSON.stringify(r3.ambiguous));
    assert.strictEqual(r3.changes.payments, 0);
    // S8e: kalitli lid CRM'da o'zgardi → links bilan qayta tasdiq → iz yangilanadi → keyingi ishga links shart emas
    const n8 = `Izli Shahnoza${sfx}`, p8 = ph();
    await sync.run({ rows: [mk(n8, p8, { g: '' })], dryRun: false });
    const l8 = (await pool.query(`SELECT id FROM leads WHERE name = $1`, [n8])).rows[0].id;
    await pool.query(`UPDATE leads SET name = $2 WHERE id = $1`, [l8, 'Shahnoza']);
    assert.ok((await sync.run({ rows: [mk(n8, p8, { g: '' })], dryRun: true })).ambiguous.some(x => x.name === n8));
    await sync.run({ rows: [mk(n8, p8, { g: '' })], links: { [n8]: l8 }, dryRun: false });
    const r8 = await sync.run({ rows: [mk(n8, p8, { g: '' })], dryRun: false });
    assert.strictEqual(r8.ambiguous.length, 0, JSON.stringify(r8.ambiguous)); assert.strictEqual(r8.totalChanges, 0);
});
