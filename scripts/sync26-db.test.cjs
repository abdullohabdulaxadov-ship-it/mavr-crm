// 2+6 sinxron — DB sinovi. Faqat bir martalik (tashlab yuboriladigan) baza bilan ishga tushiring:
//   SYNC26_TEST_DB=1 DATABASE_URL=postgres://...crm_nusxa node --test scripts/sync26-db.test.cjs
// Bazada «A8» (juft) guruhi bo'lishi kerak.
const test = require('node:test');
const assert = require('node:assert');
if (!process.env.SYNC26_TEST_DB || !process.env.DATABASE_URL) { test('sync26 DB sinovi (SYNC26_TEST_DB yo\'q — o\'tkazildi)', { skip: true }, () => {}); return; }
const { pool } = require('../server/db');
const sync = require('../server/services/sync26');
test.after(() => setImmediate(() => process.exit(process.exitCode || 0)));

// noyob ism/telefon (takror ishda oldingi qoldiqlar bilan to'qnashmasin) va oxirida tozalash
const rnd = n => Array.from(require('crypto').randomBytes(n), b => 'abcdefghijklmnopqrstuvwxyz'[b % 26]).join('');
const phone = `90${String(require('crypto').randomInt(1000000, 9999999))}`;
const name = `Sinovov Testbek${rnd(6)}`;
test.after(async () => {
    const { rows } = await pool.query(`SELECT id FROM students WHERE name = $1`, [name]).catch(() => ({ rows: [] }));
    for (const r of rows) await pool.query(`UPDATE students SET name = name || ' (sinov-qoldiq)' WHERE id = $1`, [r.id]).catch(() => {});
    await pool.query(`UPDATE leads SET deleted_at = now() WHERE name = $1`, [name]).catch(() => {});
});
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
    const { rows: [g] } = await pool.query(`SELECT id, data FROM study_groups WHERE data->>'name' = 'A8' AND deleted_at IS NULL`);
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
    await assert.rejects(sync.run({ rows: [mk(`Lidsizova Kamola${sfx}x`, ph())], studentLinks: { [`Lidsizova Kamola${sfx}x`]: s4 } }), e => e.status === 400 && /boshqa 2\+6 lidga/.test(e.message));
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

test("QA-7: B1 lidda o'quvchi bor, B2 boshqa lidga bog'langan nomzod, O1 qisqa ism, O2 leadRef faqat qo'llanganda, O3 boshqa til va ketgan", async () => {
    const sfx = String(Date.now()).slice(-5).replace(/\d/g, d => 'klmnoprstu'[d]);
    let seq = 0; const ph = () => `94${String(Date.now()).slice(-5)}${String(seq++).padStart(2, '0')}`;
    const mk = (n, p, extra = {}) => ({ n, p, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi",
        pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }], start: '16.11.2026', g: '8-guruh', ...extra });
    const q = async (s, a) => (await pool.query(s, a)).rows;
    const n = async (s, a) => Number((await q(s, a))[0].n);
    const a8 = (await q(`SELECT id FROM study_groups WHERE data->>'name' = 'A8' AND deleted_at IS NULL`))[0].id;
    const a9 = (await q(`SELECT id FROM study_groups WHERE data->>'name' = 'A9' AND deleted_at IS NULL`))[0].id;
    const addStudent = (id, name, phone, extra = {}) => pool.query(`INSERT INTO students (id, name, phone, extra_data) VALUES ($1,$2,$3,$4::jsonb)`, [id, name, phone ? `+998${phone}` : '', JSON.stringify(extra)]);
    const addLead = (id, name, phone, extra = {}, lang = 'english') => { const { status = 'qaror-jarayonida', ...ex } = extra; return pool.query(`INSERT INTO leads (id, name, phone, phone2, email, source, language, date, status, lead_type, comments, attachments, created_at, updated_at, extra_data)
        VALUES ($1,$2,$3,'','','Sinov',$4,'2026-11-01',$5,'','[]','[]',now(),now(),$6::jsonb)`, [id, name, `+998${phone}`, lang, status, JSON.stringify(ex)]); };
    const addMem = (sid, gid) => pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active','2026-11-16','{}'::jsonb)`, [`m_${sid}`, gid, sid]);
    const pays = sid => n(`SELECT count(*) n FROM study_ledger WHERE student_id=$1 AND kind='payment'`, [sid]);
    // B1: lidda S1 (A8, to'lagan) bor; studentLinks → S2 — 400, hech narsa yozilmaydi
    { const p = ph(), nm = `Juftov Bekzod${sfx}`, L = `l_b1${sfx}`, s1 = `s_b1a${sfx}`, s2 = `s_b1b${sfx}`;
        await addLead(L, nm, p, { program: '2+6', twoSixStatus: "To'lov qildi", activeStudentId: s1 });
        await addStudent(s1, nm, p, { leadRef: { id: L, lang: 'english' } }); await addMem(s1, a8);
        await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, created_by) VALUES ($1,$2,$3,'payment',660000,'2026-11-18','cash','Kassir')`, [s1, a8, `m_${s1}`]);
        await addStudent(s2, nm, p, {});
        await assert.rejects(sync.run({ rows: [mk(nm, p)], studentLinks: { [nm]: s2 }, dryRun: false }), e => e.status === 400 && /allaqachon boshqa o'quvchi/.test(e.message));
        assert.deepStrictEqual([await pays(s1), await pays(s2), await n(`SELECT count(*) n FROM study_group_members WHERE student_id=$1`, [s2])], [1, 0, 0]); }
    // B2: o'quvchi eski (2+6 bo'lmagan) ingliz lidiga bog'langan — noaniq, yangi o'quvchi yo'q; studentLinks bilan — eski leadRef saqlanadi
    { const p = ph(), nm = `Eskilid Nodira${sfx}`, Lo = `l_b2o${sfx}`, Ln = `l_b2n${sfx}`, s = `s_b2${sfx}`;
        await addLead(Lo, nm, p, { activeStudentId: s, status: 'tolov-yopildi' });
        await addStudent(s, nm, p, { leadRef: { id: Lo, lang: 'english' } }); await addMem(s, a8);
        await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, created_by) VALUES ($1,$2,$3,'payment',660000,'2026-11-18','cash','Kassir')`, [s, a8, `m_${s}`]);
        await addLead(Ln, nm, p, { program: '2+6', twoSixStatus: 'Tasdiqlandi' });
        const r = await sync.run({ rows: [mk(nm, p)], dryRun: true });
        assert.ok(r.ambiguous.some(x => x.name === nm && /boshqa lidga bog'langan: lid #l_b2o/.test(x.candidates.join())), JSON.stringify(r.ambiguous));
        assert.strictEqual(r.changes.studentsCreated + r.changes.payments + r.changes.membersCreated, 0);
        const ra = await sync.run({ rows: [mk(nm, p)], studentLinks: { [nm]: s }, dryRun: false });
        assert.strictEqual(ra.changes.studentsCreated, 0); assert.strictEqual(ra.changes.payments, 0); assert.strictEqual(ra.changes.studentsLinked, 1);
        const ex = (await q(`SELECT extra_data FROM students WHERE id=$1`, [s]))[0].extra_data;
        assert.strictEqual(ex.leadRef.id, Lo, 'eski bog\'lanish saqlandi'); assert.strictEqual(ex.twoSixLeadRef.id, Ln);
        assert.ok(await n(`SELECT count(*) n FROM lead_audit WHERE lead_id=$1 AND snapshot->>'field' = 'student.twoSixLeadRef'`, [Ln]) === 1);
        assert.strictEqual((await sync.run({ rows: [mk(nm, p)], dryRun: false })).totalChanges, 0, 'keyingi ishga studentLinks shart emas');
        // E8: eski lidning 660 000 to'lovi 2+6 lidni «to'lov yopildi» qilmaydi, paymentClosedSurvey yozilmaydi
        const ln = (await q(`SELECT status, extra_data FROM leads WHERE id=$1`, [Ln]))[0];
        assert.notStrictEqual(ln.status, 'tolov-yopildi'); assert.ok(!ln.extra_data.paymentClosedSurvey);
        assert.ok(ra.conflicts.some(c => c.kind === 'lid bosqichi'), JSON.stringify(ra.conflicts));
        // jadvalda yangi (dekabr) to'lov — Yonda sinxron yozadi va faqat shu summa bilan yopiladi
        const rd = await sync.run({ rows: [mk(nm, p, { pays: [{ month: '2026-11', amount: 660000, date: '18.11.2026' }, { month: '2026-12', amount: 500000, date: '02.12.2026' }] })], dryRun: false });
        assert.strictEqual(rd.changes.payments, 1);
        const ln2 = (await q(`SELECT status, extra_data FROM leads WHERE id=$1`, [Ln]))[0];
        assert.strictEqual(ln2.status, 'tolov-yopildi'); assert.strictEqual(ln2.extra_data.paymentClosedSurvey.actualAmount, 500000);
        // boshqa 2+6 lidga bog'langan o'quvchi — 400
        const nm2 = `Ikkinchi Nodira${sfx}`;
        await assert.rejects(sync.run({ rows: [mk(nm, ph())], links: { [nm]: 'new' }, studentLinks: { [nm]: s } }), e => e.status === 400 && /boshqa 2\+6 lidga/.test(e.message)); void nm2; }
    // O1: «Kamola» vs «Qisqaismova Kamola» bir telefon, A8 — noaniq; «Karimov» (faqat familiya) — har qanday aka-ukaga mos emas
    { const p = ph(), nm = `Qisqaismova Kamola${sfx}`, s = `s_o1${sfx}`;
        await addStudent(s, `Kamola${sfx}`, p, {}); await addMem(s, a8);
        const r = await sync.run({ rows: [mk(nm, p)], dryRun: true });
        assert.ok(r.ambiguous.some(x => x.name === nm), JSON.stringify(r.ambiguous)); assert.strictEqual(r.changes.studentsCreated, 0);
        const p2 = ph(), sk = `s_o1k${sfx}`;
        await addStudent(sk, `Karimovv${sfx}`, p2, {});
        await assert.rejects(sync.run({ rows: [mk(`Karimovv${sfx} Jasur`, p2)], studentLinks: { [`Karimovv${sfx} Jasur`]: sk } }), e => e.status === 400); }
    // O2: yopilgan lid va guruh ziddiyatida leadRef yozilmaydi
    { const p = ph(), nm = `Yopiqova Sabina${sfx}`, L = `l_o2${sfx}`, s = `s_o2${sfx}`;
        await addLead(L, nm, p, { program: '2+6', twoSixStatus: 'Tasdiqlandi', status: 'muvaffaqiyatsiz-sotuv' });
        await addStudent(s, nm, p, {});
        const r = await sync.run({ rows: [mk(nm, p)], studentLinks: { [nm]: s }, dryRun: false });
        assert.strictEqual(r.changes.studentsLinked, 0);
        assert.strictEqual((await q(`SELECT extra_data->'leadRef' r FROM students WHERE id=$1`, [s]))[0].r, null);
        const p2 = ph(), nm2 = `Boshqaguruh Zarina${sfx}`, s2 = `s_o2b${sfx}`;
        await addStudent(s2, nm2, p2, {}); await addMem(s2, a9);
        const r2 = await sync.run({ rows: [mk(nm2, p2)], studentLinks: { [nm2]: s2 }, dryRun: false });
        assert.ok(r2.conflicts.some(c => c.kind === 'guruh')); assert.strictEqual(r2.changes.studentsLinked, 0);
        assert.strictEqual((await q(`SELECT extra_data->'leadRef' r FROM students WHERE id=$1`, [s2]))[0].r, null); }
    // O3: rus lidiga bog'langan — noaniq (bog'lanmagan deb ko'rsatilmaydi), studentLinks bilan leadRef ustidan yozilmaydi; ketgan — 400
    { const p = ph(), nm = `Ruscha Malika${sfx}`, Lr = `l_o3r${sfx}`, s = `s_o3${sfx}`;
        await addLead(Lr, nm, p, { activeStudentId: s }, 'russian');
        await addStudent(s, nm, p, { leadRef: { id: Lr, lang: 'russian' } });
        const r0 = await sync.run({ rows: [mk(nm, p)], dryRun: true });
        assert.ok(r0.ambiguous.some(x => /russian/.test(x.candidates.join())), JSON.stringify(r0.ambiguous));
        await sync.run({ rows: [mk(nm, p)], studentLinks: { [nm]: s }, dryRun: false });
        const ex = (await q(`SELECT extra_data FROM students WHERE id=$1`, [s]))[0].extra_data;
        assert.strictEqual(ex.leadRef.id, Lr); assert.ok(ex.twoSixLeadRef?.id);
        const s2 = `s_o3l${sfx}`, nm2 = `Ketganova Shoira${sfx}`, p2 = ph();
        await addStudent(s2, nm2, p2, { status: 'left' });
        await assert.rejects(sync.run({ rows: [mk(nm2, p2)], studentLinks: { [nm2]: s2 } }), e => e.status === 400 && /faol emas/.test(e.message)); }
});

// ---- Rahbar qarorlari (2026-12-07): decisions.voidImportDuplicates, transfers, lessonDateOverrides
const qarorKit = async () => {
    const sfx = String(Date.now()).slice(-5).replace(/\d/g, d => 'klmnoprstu'[d]);
    let seq = 0; const ph = () => `88${String(Date.now()).slice(-5)}${String(seq++).padStart(2, '0')}`;
    const q = async (s, a) => (await pool.query(s, a)).rows;
    const gid = async nm => { const g = (await q(`SELECT id FROM study_groups WHERE data->>'name' = $1 AND deleted_at IS NULL`, [nm]))[0];
        if (!g) throw Object.assign(new Error(`sinov bazasida ${nm} guruhi yo'q (prep.js kerak)`), { code: 'NO_GROUP' }); return g.id; };
    const IMPORT = '2+6 import (admin)';
    // 3-dekabr importi yozgan kabi: lid (2+6, to'lov yopildi) + o'quvchi + a'zolik (2+6 tarifi)
    const person = async (tag, group, start = '2026-11-16') => {
        const p = ph(), n = `Qarorov ${tag}${sfx}`, L = `l_q${tag}${sfx}`, s = `s_q${tag}${sfx}`, m = `m_q${tag}${sfx}`;
        await pool.query(`INSERT INTO leads (id, name, phone, phone2, email, source, language, date, status, lead_type, comments, attachments, created_at, updated_at, extra_data)
            VALUES ($1,$2,$3,'','','Sinov','english','2026-11-01','tolov-yopildi','','[]','[]',now(),now(),$4::jsonb)`,
        [L, n, `+998${p}`, JSON.stringify({ program: '2+6', twoSixStatus: "To'lov qildi", activeStudentId: s })]);
        await pool.query(`INSERT INTO students (id, name, phone, extra_data) VALUES ($1,$2,$3,$4::jsonb)`, [s, n, `+998${p}`, JSON.stringify({ leadRef: { id: L, lang: 'english' }, program: '2+6' })]);
        await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active',$4,$5::jsonb)`,
            [m, await gid(group), s, start, JSON.stringify({ program: '2+6', addedBy: IMPORT, discounts: [{ id: `d_${tag}${sfx}`, price: 660000, from: start, until: '', reason: '2+6 tarifi' }] })]);
        return { n, p, L, s, m, g: await gid(group) };
    };
    const manualPay = (x, amount, date, method = 'card') => pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by)
        VALUES ($1,$2,$3,'payment',$4,$5,$6,'','Kassir')`, [x.s, x.g, x.m, amount, date, method]);
    // import yozgani: Yonda + kassa operatsiyasi + chek (kassa triggerlari bilan bitta tranzaksiyada)
    const importPay = async (x, amount, date, at = '2026-12-03T14:32:00+05:00', note = "2+6 — noyabr to'lovi (Yonda orqali)", journal = true) => {
        const c = await pool.connect();
        try {
            await c.query('BEGIN');
            const { rows: [e] } = await c.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by, created_at)
                VALUES ($1,$2,$3,'payment',$4,$5,'yonda',$6,$7,$8::timestamptz) RETURNING id::text`, [x.s, x.g, x.m, amount, date, note, IMPORT, at]);
            if (!journal) { await c.query('COMMIT'); return e.id; } // kassa jurnalidan tashqari import yozuvi
            await c.query(`INSERT INTO study_cash_operations(ledger_id,kind,actor_id) VALUES($1,'payment','sinov')`, [e.id]);
            const rs = require('../server/services/receiptSnapshot'); const snap = { version: 1, studentId: x.s, amount, paidDate: date, transactionId: e.id };
            await c.query(`INSERT INTO study_receipts(id,payment_ledger_id,snapshot_version,snapshot,snapshot_hash) VALUES($1,$2,1,$3::jsonb,$4)`,
                [require('crypto').randomUUID(), e.id, rs.canonicalJson(snap), rs.digest(snap)]);
            await c.query('COMMIT');
            return e.id;
        } catch (err) { await c.query('ROLLBACK'); throw err; } finally { c.release(); }
    };
    const mark = (x, g, date, status, by = IMPORT, at = '2026-12-03T14:32:00+05:00') => pool.query(`INSERT INTO study_attendance (group_id, student_id, date, status, marked_by, marked_at)
        VALUES ($1,$2,$3,$4,$5,$6::timestamptz)`, [g, x.s, date, status, by, at]);
    const row = (x, g, pays = [], extra = {}) => ({ n: x.n, p: x.p, src: 'Sinov', mg: '', reg: '10.11.2026', conf: '11.11.2026', st: "To'lov qildi", pays, start: '16.11.2026', g, ...extra });
    return { q, gid, person, manualPay, importPay, mark, row, IMPORT };
};

test('Qaror 2: 3-dekabr importi yozgan takror «Yonda» — faqat kassa jurnalidan tashqari yozuv storno (task9Cash yoqilgan ham), jurnaldagisi skip; qayta ishga 0', async () => {
    const K = await qarorKit();
    const { rows: [t9] } = await pool.query(`SELECT data FROM json_data WHERE key = 'task9Cash'`);
    try {
    const X = await K.person('Xteng', 'A8'), Y = await K.person('Yfarq', 'A8'), Z = await K.person('Zkun', 'A8'), V = await K.person('Vqolsiz', 'A8'), W = await K.person('Wroyxatsiz', 'A8'), C = await K.person('Ckassa', 'A8');
    const IMP = "2+6 — noyabr to'lovi (Yonda orqali)", AT = '2026-12-03T14:32:00+05:00';
    await K.manualPay(X, 660000, '2026-11-18'); const ix = await K.importPay(X, 660000, '2026-11-18', AT, IMP, false);
    await K.manualPay(Y, 609321, '2026-11-17', 'click'); const iy = await K.importPay(Y, 609231, '2026-11-17', AT, IMP, false);
    await K.manualPay(C, 660000, '2026-11-18'); const ic = await K.importPay(C, 660000, '2026-11-18'); // kassa operatsiyasi + chek — jurnalda
    await K.manualPay(Z, 660000, '2026-11-18'); const iz = await K.importPay(Z, 660000, '2026-11-18', '2026-12-05T10:00:00+05:00');
    const iv = await K.importPay(V, 660000, '2026-11-18');
    await K.manualPay(W, 660000, '2026-11-18'); const iw = await K.importPay(W, 660000, '2026-11-18');
    const P = d => [{ month: '2026-11', amount: d, date: '18.11.2026' }];
    const rows = [K.row(X, '8-guruh', P(660000)), K.row(Y, '8-guruh', [{ month: '2026-11', amount: 609231, date: '17.11.2026' }]), K.row(Z, '8-guruh', P(660000)), K.row(V, '8-guruh', P(660000)), K.row(W, '8-guruh', P(660000)), K.row(C, '8-guruh', P(660000))];
    // jonlidagi kabi: kassa rejimi yozuvlar yaratilgandan keyin yoqilgan (yangi to'lov yozuvi jurnalsiz kiritilmaydi)
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('task9Cash', '{"enabled":true}'::jsonb) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`);
    const decisions = { voidImportDuplicates: { month: '2026-11', names: [X.n, Y.n, Z.n, V.n, C.n] } };
    const run = dryRun => sync.run({ rows, decisions, asOf: '2026-11-21', dryRun });
    const voided = async () => (await K.q(`SELECT id::text FROM study_ledger WHERE id = ANY($1::bigint[]) AND voided_at IS NOT NULL ORDER BY id`, [[ix, iy, iz, iv, iw]])).map(r => r.id);

    const dry = await run(true);
    assert.strictEqual(dry.changes.paymentsVoided, 2); assert.strictEqual(dry.changes.voidedSum, 660000 + 609231);
    assert.deepStrictEqual(await voided(), [], 'dryRun hech narsani bekor qilmaydi');

    const r = await run(false);
    const V2 = r.decisions.voidImportDuplicates;
    assert.deepStrictEqual(V2.voided.map(x => x.entry.id).sort(), [ix, iy].sort());
    assert.deepStrictEqual(V2.sumDiffers.map(x => x.name), [Y.n], 'summa farqli juftlik alohida, baribir bekor qilinadi');
    assert.ok(V2.skipped.some(x => x.name === Z.n && /aniqlab bo'lmadi/.test(x.reason)), 'import kuni boshqa — taxmin qilinmaydi');
    assert.ok(V2.skipped.some(x => x.name === V.n && /qo'lda kiritilgan to'lov yo'q/.test(x.reason)));
    assert.ok(V2.notInList.some(x => x.name === W.n), "ro'yxatda yo'q — faqat ko'rsatiladi");
    assert.deepStrictEqual(V2.cashJournal.map(x => [x.name, x.entry.id, x.cashOperation, Boolean(x.receipt)]), [[C.n, ic, 'payment', true]], 'kassa jurnalidagi import yozuvi — tegilmadi');
    assert.ok(V2.skipped.some(x => x.name === C.n && /kassa jurnalida/.test(x.reason)));
    assert.strictEqual(r.changes.payments, 0, "bekor qilingan import o'rniga yangi Yonda yozilmaydi");
    assert.ok(!r.conflicts.some(c => [X.n, Y.n].includes(c.name) && (c.kind === "to'lov summasi" || c.kind === "to'lov ikkilangan (ehtimol)")), JSON.stringify(r.conflicts));
    assert.ok(r.conflicts.some(c => c.name === W.n && c.kind === "to'lov ikkilangan (ehtimol)"), "ro'yxatdan tashqari — avvalgidek ogohlantirish");
    assert.deepStrictEqual(await voided(), [ix, iy].sort((a, b) => a - b));
    const [e] = await K.q(`SELECT voided_by, void_reason, amount FROM study_ledger WHERE id = $1`, [ix]);
    assert.ok(e.void_reason.startsWith('2+6 import takrori') && /qo'lda kiritilgan: #\d+ 660 000 card 2026-11-18/.test(e.void_reason), e.void_reason);
    assert.strictEqual(e.voided_by, sync.ACTOR);
    assert.ok(/kassa jurnalidan tashqari yozuv/.test(e.void_reason), e.void_reason);
    // UI siyosati o'zgarmagan: task9Cash yoqilgan — oddiy voidEntry jurnalsiz to'lovni ham rad etadi
    const sg = require('../server/services/studyGroups');
    const { rows: [mp] } = await pool.query(`SELECT id::text, group_id FROM study_ledger WHERE student_id = $1 AND created_by = 'Kassir'`, [X.s]);
    await assert.rejects(sg.voidEntry(mp.group_id, mp.id, 'sinov', 'Kassir'), e3 => e3.status === 409);
    const ev = await K.q(`SELECT data FROM study_group_events WHERE kind = 'payment-voided' AND student_id = ANY($1)`, [[X.s, Y.s]]);
    assert.strictEqual(ev.length, 2); assert.strictEqual(ev[0].data.source, 'sync26');

    const again = await run(false);
    assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
    assert.deepStrictEqual(again.decisions.voidImportDuplicates.alreadyVoided.map(x => x.name).sort(), [X.n, Y.n].sort());
    await assert.rejects(sync.run({ rows, decisions: { voidImportDuplicates: { month: '2026-11', names: ['Yoq Odam'] } } }), e2 => e2.status === 400);
    } finally {
        if (t9) await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'task9Cash'`, [JSON.stringify(t9.data)]);
        else await pool.query(`DELETE FROM json_data WHERE key = 'task9Cash'`);
    }
});

test("Qaror 3: guruh o'tkazish CRM mantiqi bilan (sana — yangi guruhdagi birinchi ✓), 2+6 tarifi ko'chadi, eski guruhdagi import belgilari olinadi", async () => {
    const K = await qarorKit();
    const T = await K.person('Tutkaz', 'A8'), N = await K.person('Nsanasiz', 'A8');
    const a10 = await K.gid('A10');
    await K.mark(T, T.g, '2026-11-17', 'present'); await K.mark(T, T.g, '2026-11-19', 'present');
    await K.mark(T, T.g, '2026-11-21', 'present', 'Ustoz', '2026-11-21T15:00:00+05:00');
    await K.mark(T, T.g, '2026-11-24', 'absent'); // import, jadval inkor qilmaydi (A10 da 24 ✓ yo'q) — tarix sifatida qoladi
    const rows = [K.row(T, '10-guruh'), K.row(N, '10-guruh')];
    // 19 (Pay) — A10 dars kuni emas, lekin jadvalda ✓: A10 ga yoziladi va A8 dagi 19 import belgisini inkor qiladi
    // 8-guruhda 17 ✓ (jadval tasdiqlaydi — qoladi)
    const attendance = { [T.n]: { '2026-11': [{ group: '8-guruh', d: [17] }, { group: '10-guruh', d: [18, 19, 20] }] } };
    const decisions = { transfers: [{ name: T.n, from: 'A8', to: 'A10' }, { name: N.n, from: 'A8', to: 'A10' }] };
    const run = (dryRun, dec = decisions) => sync.run({ rows, attendance, decisions: dec, asOf: '2026-11-21', dryRun });

    const r = await run(false);
    const D = r.decisions.transfers;
    assert.strictEqual(r.changes.transfers, 1, JSON.stringify(D));
    assert.strictEqual(D.done[0].date, '2026-11-18');
    assert.ok(D.skipped.some(x => x.name === N.n && /sanasi aniqlanmadi/.test(x.reason)), 'yangi guruhda ✓ yo\'q — taxmin qilinmaydi');
    assert.ok(r.conflicts.some(c => c.name === N.n && c.kind === 'guruh'));
    const mem = await K.q(`SELECT group_id, status, start_date::text s, end_date::text e, data FROM study_group_members WHERE student_id = $1 ORDER BY start_date, status`, [T.s]);
    const old = mem.find(m => m.group_id === T.g), neu = mem.find(m => m.group_id === a10);
    assert.strictEqual(old.status, 'archived'); assert.strictEqual(old.e, '2026-11-18'); assert.strictEqual(old.data.transferTo, a10);
    assert.strictEqual(old.data.removal.reason, "Boshqa guruhga o'tkazildi");
    assert.strictEqual(neu.status, 'active'); assert.strictEqual(neu.s, '2026-11-18'); assert.strictEqual(neu.data.transferFrom, T.g);
    assert.deepStrictEqual(neu.data.discounts.map(d => [d.price, d.from, d.reason]), [[660000, '2026-11-18', '2+6 tarifi']]);
    assert.strictEqual(neu.data.program, '2+6');
    assert.strictEqual((await K.q(`SELECT count(*)::int n FROM study_group_events WHERE student_id = $1 AND kind = 'member-transferred'`, [T.s]))[0].n, 1);
    const att = await K.q(`SELECT group_id, date::text d, status, marked_by FROM study_attendance WHERE student_id = $1 ORDER BY date`, [T.s]);
    assert.deepStrictEqual(att.map(a => [a.group_id === a10 ? 'A10' : 'A8', a.d, a.status]),
        [['A8', '2026-11-17', 'present'], ['A10', '2026-11-18', 'present'], ['A10', '2026-11-19', 'present'], ['A10', '2026-11-20', 'present'],
            ['A8', '2026-11-21', 'present'], ['A8', '2026-11-24', 'absent']],
    "A8 19 (import, jadval inkor qiladi) olindi; 21 (ustoz) va 24 (asOf dan keyin — tozalanmaydi) saqlandi; jadval davomati A10 ga (19 — dars kuni bo'lmasa ham) yozildi");
    assert.ok(r.conflicts.some(c => c.kind === "davomat (o'tkazishdan keyin eski guruhda)" && c.date === '2026-11-21'));
    assert.ok(r.conflicts.some(c => c.kind === "davomat (o'tkazishdan keyin eski guruhda)" && c.date === '2026-11-24'));
    assert.strictEqual(D.done[0].safeDateSuggestion, '2026-11-25');
    assert.ok(r.offDayMarks.some(x => x.name === T.n && x.date === '2026-11-19' && x.action === 'yozildi'));
    assert.strictEqual((await K.q(`SELECT count(*)::int n FROM study_group_events WHERE student_id = $1 AND kind = 'attendance' AND data->>'status' = '' AND data->>'source' = 'sync26'`, [T.s]))[0].n, 1);
    const again = await run(false);
    assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
    assert.ok(again.decisions.transfers.already.some(x => x.name === T.n));
    assert.ok(again.conflicts.some(c => c.name === T.n && c.kind === "davomat (o'tkazishdan keyin eski guruhda)" && c.date === '2026-11-21'), "qayta ishga ham ko'rinadi");
    // sana qarorda berilsa — o'tkaziladi (dry-run)
    const dated = await run(true, { transfers: [{ name: N.n, from: 'A8', to: 'A10', date: '2026-11-20' }] });
    assert.strictEqual(dated.changes.transfers, 1); assert.strictEqual(dated.decisions.transfers.done[0].dateSource, 'qarorda berilgan');
    await assert.rejects(run(true, { transfers: [{ name: N.n, from: 'A8', to: 'A8' }] }), e => e.status === 400);
    await assert.rejects(run(true, { transfers: [{ name: N.n, from: 'A8', to: 'A99' }] }), e => e.status === 400);
});

test('Qaror 4: aniq dars sanalari (setLessonDateOverrides) shu tranzaksiyada, davomatdan oldin; tasdiqsiz import ✗ olinadi, jadvaldagi belgi qoladi', async () => {
    const K = await qarorKit();
    const sg = require('../server/services/studyGroups');
    const S = await K.person('Dkun', 'A9'), B = await K.person('Bbloksiz', 'A9');
    const a9 = S.g;
    const { rows: [g0] } = await pool.query(`SELECT data FROM study_groups WHERE id = $1`, [a9]);
    try {
        await K.mark(S, a9, '2026-11-16', 'absent');                 // Du, import ✗, jadvalda yo'q — olinadi
        await K.mark(S, a9, '2026-11-18', 'present');                // Chor, import ✓, jadvalda ✓ — qoladi (off-day)
        await K.mark(S, a9, '2026-11-20', 'present', 'Ustoz', '2026-11-20T15:00:00+05:00'); // qo'lda — ziddiyat
        await K.mark(S, a9, '2026-11-13', 'present');                // Ju, import ✓, jadvalda ✓ — qoladi
        await K.mark(B, a9, '2026-11-16', 'present');                // B ning noyabr bloki yo'q — tegilmaydi
        const rows = [K.row(S, '9-guruh'), K.row(B, '9-guruh')];
        const attendance = { [S.n]: { '2026-11': [{ group: '9-guruh', d: [13, 17, 18, 19, 21] }] } };
        const dates = ['2026-11-17', '2026-11-19', '2026-11-21'];
        const decisions = { lessonDateOverrides: [{ group: 'A9', month: '2026-11', dates }] };
        const run = dryRun => sync.run({ rows, attendance, decisions, asOf: '2026-11-21', dryRun });
        const dry = await run(true);
        assert.strictEqual(dry.changes.lessonDateOverrides, 1);
        assert.deepStrictEqual((await K.q(`SELECT data FROM study_groups WHERE id = $1`, [a9]))[0].data, g0.data, 'dryRun guruhni o\'zgartirmaydi');
        const r = await run(false);
        assert.deepStrictEqual(r.decisions.lessonDateOverrides.applied.map(x => [x.group, x.month, x.dates]), [['A9', '2026-11', dates]]);
        const [g1] = await K.q(`SELECT data FROM study_groups WHERE id = $1`, [a9]);
        assert.deepStrictEqual(g1.data.weekdays, g0.data.weekdays, "guruh kunlari o'zgarmadi");
        assert.deepStrictEqual(sg.lessonDates({ ...g1.data, id: a9 }, '2026-11'), dates);
        assert.ok(r.decisions.unconfirmedImportMarks.removed.some(x => x.name === S.n && x.date === '2026-11-16'));
        assert.ok(r.conflicts.some(c => c.name === S.n && c.kind === 'davomat (jadvalda tasdiqsiz)' && c.date === '2026-11-20'));
        const att = await K.q(`SELECT date::text d, status FROM study_attendance WHERE student_id = $1 ORDER BY date`, [S.s]);
        assert.deepStrictEqual(att.map(a => `${a.d.slice(8)} ${a.status}`), ['13 present', '17 present', '18 present', '19 present', '20 present', '21 present']);
        assert.deepStrictEqual((await K.q(`SELECT date::text d FROM study_attendance WHERE student_id = $1`, [B.s])).map(x => x.d), ['2026-11-16']);
        assert.deepStrictEqual(r.offDayMarks.filter(x => x.name === S.n).map(x => x.date).sort(), ['2026-11-18'], '13 — a\'zolik (16.11) dan oldin, skipped');
        const again = await run(false);
        assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
        assert.strictEqual(again.decisions.lessonDateOverrides.unchanged.length, 1);
        await assert.rejects(sync.run({ rows, decisions: { lessonDateOverrides: [{ group: 'A9', month: '2026-11', dates: ['2026-12-01'] }] } }), e => e.status === 400);
        await assert.rejects(sync.run({ rows, decisions: { lessonDateOverrides: [{ group: 'A99', month: '2026-11', dates }] } }), e => e.status === 400);
        await assert.rejects(sync.run({ rows, decisions: { attendanceDays: [] } }), e => e.status === 400, 'eski attendanceDays endi yo\'q');
    } finally {
        await pool.query(`UPDATE study_groups SET data = $2::jsonb WHERE id = $1`, [a9, JSON.stringify(g0.data)]);
    }
});

test("QA-9: qaytarish so'rovi bor import — skipped (ROLLBACK yo'q); boshqa kurs to'lovi «qo'lda» hisoblanmaydi; yangi guruhda qo'lda faol — ziddiyat; dars kuni bo'lmagan ✓ yoziladi", async () => {
    const K = await qarorKit();
    const R1 = await K.person('Rqaytar', 'A8'), C1 = await K.person('Ckurs', 'A8'), F1 = await K.person('Fikki', 'A8'), O1 = await K.person('Ooffday', 'A8');
    await K.manualPay(R1, 660000, '2026-11-18'); const ir = await K.importPay(R1, 660000, '2026-11-18');
    await pool.query(`INSERT INTO study_refund_requests (id, original_payment_id, student_id, group_id, member_id, amount, reason, requested_by)
        VALUES ($1,$2,$3,$4,$5,1000,'sinov qaytarish','Kassir')`, [require('crypto').randomUUID(), ir, R1.s, R1.g, R1.m]);
    // C1: qo'lda to'lov boshqa (A-guruh bo'lmagan, 2+6 bo'lmagan) kursda
    const gR = `g_rus${Date.now()}`;
    await pool.query(`INSERT INTO study_groups (id, data) VALUES ($1, $2::jsonb)`, [gR, JSON.stringify({ name: `Rus-${Date.now() % 1000}`, weekdays: [1, 3, 5], startDate: '2026-09-01', status: 'active' })]);
    await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active','2026-09-01','{}'::jsonb)`, [`m_r${C1.s}`, gR, C1.s]);
    await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, created_by) VALUES ($1,$2,$3,'payment',660000,'2026-11-18','card','Kassir')`, [C1.s, gR, `m_r${C1.s}`]);
    const ic = await K.importPay(C1, 660000, '2026-11-18');
    // F1: A8 da faol va A10 ga qo'lda allaqachon qo'shilgan
    await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active','2026-11-20','{"addedBy":"Admin"}'::jsonb)`, [`m_f10${F1.s}`, await K.gid('A10'), F1.s]);
    const P = [{ month: '2026-11', amount: 660000, date: '18.11.2026' }];
    const rows = [K.row(R1, '8-guruh', P), K.row(C1, '8-guruh', P), K.row(F1, '10-guruh'), K.row(O1, '8-guruh')];
    // O1: A8 (Se/Pay/Sha), jadvalda 16-noyabr (Du) ✓ — dars kuni bo'lmasa ham yoziladi
    const attendance = { [O1.n]: { '2026-11': [{ group: '8-guruh', d: [16, 17] }] } };
    const r = await sync.run({ rows, attendance, asOf: '2026-11-21', dryRun: false,
        decisions: { voidImportDuplicates: { month: '2026-11', names: [R1.n, C1.n] }, transfers: [{ name: F1.n, from: 'A8', to: 'A10' }] } });
    assert.strictEqual(r.committed, true, JSON.stringify(r.errors));
    const V = r.decisions.voidImportDuplicates;
    assert.ok(V.skipped.some(x => x.name === R1.n && /qaytarish so'rovi/.test(x.reason)), JSON.stringify(V.skipped));
    assert.ok(V.skipped.some(x => x.name === C1.n && /qo'lda kiritilgan to'lov yo'q/.test(x.reason)), JSON.stringify(V.skipped));
    assert.strictEqual(Number((await K.q(`SELECT count(*) n FROM study_ledger WHERE id = ANY($1::bigint[]) AND voided_at IS NOT NULL`, [[ir, ic]]))[0].n), 0);
    assert.ok(r.decisions.transfers.skipped.some(x => x.name === F1.n));
    assert.ok(r.conflicts.some(c => c.name === F1.n && c.kind === 'guruh' && /A8/.test(c.crm)), JSON.stringify(r.conflicts.filter(c => c.name === F1.n)));
    const om = await K.q(`SELECT date::text d, status FROM study_attendance WHERE student_id = $1 ORDER BY date`, [O1.s]);
    assert.deepStrictEqual(om.map(x => `${x.d.slice(8)} ${x.status}`), ['16 present', '17 present', '19 absent', '21 absent']);
    assert.ok(r.offDayMarks.some(x => x.name === O1.n && x.date === '2026-11-16'));
});

test("Qaror (01:30): to'lov o'quvchi bilan — import arxivlagan a'zolikdan hozirgisiga; jadvalda tasdiqsiz import belgisi olinadi", async () => {
    const K = await qarorKit();
    const a6 = await K.gid('A6');
    const M = await K.person('Mkochir', 'A8'), N = await K.person('Nboshqa', 'A8'), Q = await K.person('Qkassa', 'A8');
    const arch = async x => { const id = `m_a6${x.s}`; await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, end_date, data)
        VALUES ($1,$2,$3,'archived','2026-11-09','2026-12-03',$4::jsonb)`, [id, a6, x.s, JSON.stringify({ removalReason: 'jadval-boyicha-boshqa-guruh', removedBy: K.IMPORT })]); return { ...x, g: a6, m: id }; };
    const Ma = await arch(M), Na = await arch(N), Qa = await arch(Q);
    await K.manualPay(Ma, 660000, '2026-11-10');
    await K.manualPay(Na, 660000, '2026-11-10');
    const iq = await K.importPay(Qa, 660000, '2026-11-10'); // kassa operatsiyasi + chek — himoyalangan
    // boshqa sabab bilan arxivlangan a'zolik to'lovi — tegilmaydi
    const oth = `m_oth${M.s}`; await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, end_date, data) VALUES ($1,$2,$3,'archived','2026-10-01','2026-10-30','{"removalReason":"kochdi"}'::jsonb)`, [oth, a6, M.s]);
    await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, created_by) VALUES ($1,$2,$3,'payment',400000,'2026-10-05','cash','Kassir')`, [M.s, a6, oth]);
    // davomat: 16 (Du, import ✓, jadvalda yo'q) — olinadi; 19 (Pay, import ✓, jadvalda ✓ yo'q, dars kuni) — «kelmadi» ga yangilanadi; 18 (Chor, ustoz) — ziddiyat
    await K.mark(M, M.g, '2026-11-16', 'present'); await K.mark(M, M.g, '2026-11-19', 'present');
    await K.mark(M, M.g, '2026-11-18', 'present', 'Ustoz', '2026-11-18T15:00:00+05:00');
    const rows = [K.row(M, '8-guruh'), K.row(N, '8-guruh'), K.row(Q, '8-guruh')];
    const attendance = { [M.n]: { '2026-11': [{ group: '8-guruh', d: [17] }] }, [N.n]: { '2026-11': [{ group: '6-guruh', d: [11] }] }, [Q.n]: { '2026-11': [{ group: '8-guruh', d: [17] }] } };
    const run = dryRun => sync.run({ rows, attendance, asOf: '2026-11-21', dryRun, decisions: { reattachPayments: {} } });
    const dry = await run(true);
    assert.strictEqual(dry.changes.paymentsMoved, 1);
    const r = await run(false);
    const RP = r.decisions.reattachPayments;
    assert.deepStrictEqual(RP.moved.map(x => [x.name, x.from, x.to, x.amount]), [[M.n, 'A6', 'A8', 660000]]);
    assert.ok(RP.skipped.some(x => x.name === N.n && /✓ yo'q/.test(x.reason) && /A6/.test(x.reason)), JSON.stringify(RP.skipped));
    assert.deepStrictEqual(RP.attributed.map(x => [x.name, x.id, x.from, x.to]), [[Q.n, iq, 'A6', 'A8']], 'kassa jurnalidagi to\'lov — atribut, yozuv o\'zgarmaydi');
    const [qa] = await K.q(`SELECT l.group_id, l.member_id, a.group_id AS eff_group, a.member_id AS eff_member, a.reason FROM study_ledger l JOIN study_payment_attribution a ON a.ledger_id = l.id WHERE l.id = $1`, [iq]);
    assert.deepStrictEqual([qa.group_id === Qa.g, qa.member_id === Qa.m, qa.eff_group === Q.g, qa.eff_member === Q.m], [true, true, true, true]);
    assert.ok(/atribut/.test(qa.reason));
    const sgm = require('../server/services/studyGroups');
    const bal = await sgm.getMemberLedger(Q.g, Q.m, { role: 'admin', id: 'sinov' });
    assert.ok(bal.entries.some(x => x.id === iq && x.groupId === Q.g && x.memberId === Q.m), "a'zolik ko'rinishida to'lov joriy guruhda");
    // QA (460d193): kassa (studentCash.options) a'zolik balansi atributni oladi — Jamoa kassasida ikkinchi marta pul olinmasin
    { const { rows: [t9] } = await pool.query(`SELECT data FROM json_data WHERE key = 'task9Cash'`);
      await pool.query(`INSERT INTO json_data (key, data) VALUES ('task9Cash', '{"enabled":true}'::jsonb) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`);
      try {
        const [admin] = await K.q(`SELECT id FROM users WHERE role = 'admin' LIMIT 1`);
        const cash = require('../server/services/studentCash').createService({ pool, enabled: true });
        const opt = await cash.options(Q.s, { id: admin.id, role: 'admin' });
        const cur = opt.memberships.find(m => m.memberId === Q.m), old = opt.memberships.find(m => m.memberId === Qa.m);
        const { membershipBalance } = require('../server/services/studentCash');
        const { rows: eff } = await pool.query(`SELECT COALESCE(a.member_id,l.member_id) AS member_id, COALESCE(a.group_id,l.group_id) AS group_id, l.kind, l.amount::text, l.voided_at
            FROM study_ledger l LEFT JOIN study_payment_attribution a ON a.ledger_id = l.id WHERE l.student_id = $1 ORDER BY l.id`, [Q.s]);
        const { rows: [st] } = await pool.query('SELECT extra_data FROM students WHERE id = $1', [Q.s]);
        assert.deepStrictEqual(cur.balance.amount, membershipBalance(eff.filter(e => e.member_id === Q.m), st.extra_data).amount, 'joriy a\'zolik — samarali balans');
        assert.deepStrictEqual(old.balance.amount, membershipBalance(eff.filter(e => e.member_id === Qa.m), st.extra_data).amount, 'arxiv a\'zolik — atributli to\'lovsiz');
        // atributli to'lovga qaytarish — 409
        const rs = require('../server/services/studentRefunds').createService({ pool, enabled: true });
        await assert.rejects(rs.request(Q.s, { originalPaymentId: iq, amount: 1000, reason: 'sinov qaytarish' }, require('crypto').randomUUID(), { id: admin.id, role: 'admin' }),
            e => e.status === 409 && e.code === 'ATTRIBUTED_PAYMENT_REVIEW', 'atributli to\'lovga qaytarish — avval rahbarga');
      } finally {
        if (t9) await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'task9Cash'`, [JSON.stringify(t9.data)]);
        else await pool.query(`DELETE FROM json_data WHERE key = 'task9Cash'`);
      } }
    const led = await K.q(`SELECT group_id, member_id, amount::int a FROM study_ledger WHERE student_id = $1 AND kind = 'payment' ORDER BY id`, [M.s]);
    assert.deepStrictEqual(led.map(x => [x.group_id === M.g ? 'A8' : 'A6', x.member_id === M.m ? 'joriy' : x.member_id === Ma.m ? 'import-arxiv' : 'boshqa', x.a]),
        [['A8', 'joriy', 660000], ['A6', 'boshqa', 400000]]);
    assert.strictEqual((await K.q(`SELECT count(*)::int n FROM study_group_events WHERE student_id = $1 AND kind = 'payment-moved' AND data->>'reason' LIKE '2+6: to''lov o''quvchi bilan%'`, [M.s]))[0].n, 2);
    const att = await K.q(`SELECT date::text d, status, marked_by FROM study_attendance WHERE student_id = $1 ORDER BY date`, [M.s]);
    assert.deepStrictEqual(att.map(a => `${a.d.slice(8)} ${a.status}`), ['17 present', '18 present', '19 absent', '21 absent']);
    assert.ok(r.decisions.unconfirmedImportMarks.removed.some(x => x.name === M.n && x.date === '2026-11-16'));
    assert.ok(r.conflicts.some(c => c.name === M.n && c.kind === 'davomat (jadvalda tasdiqsiz)' && c.date === '2026-11-18'));
    const again = await run(false);
    assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
    assert.ok(again.decisions.reattachPayments.alreadyAttributed.some(x => x.id === iq));
    await assert.rejects(sync.run({ rows, decisions: { reattachPayments: { names: ['Yoq'] } } }), e => e.status === 400);
});

test("Qaror (01:45): import arxividagi takror hisob bekor + kredit, tarix a'zoligi (hisobsiz), olib tashlangan ✓ — sinxron yozgan off-day ham olinadi", async () => {
    const K = await qarorKit();
    const sg = require('../server/services/studyGroups');
    const { rows: [st] } = await pool.query(`SELECT data FROM json_data WHERE key = 'studySettings'`);
    await pool.query(`UPDATE json_data SET data = jsonb_set(data, '{billing}', '{"startDate":"2026-09-01"}'::jsonb) WHERE key = 'studySettings'`);
    try {
        const a6 = await K.gid('A6'), a9 = await K.gid('A9');
        const V = await K.person('Vhisob', 'A8'), X = await K.person('Xbelgi', 'A8'), Hh = await K.person('Htarix', 'A8'), O = await K.person('Ooff', 'A8');
        const arch = async (x, start) => { const mid = `m_a6${x.s}`; await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, end_date, data)
            VALUES ($1,$2,$3,'archived',$4,'2026-12-03',$5::jsonb)`, [mid, a6, x.s, start, JSON.stringify({ removalReason: 'jadval-boyicha-boshqa-guruh', removedBy: K.IMPORT })]); return mid; };
        const charge = (x, mid, idx, date) => pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by)
            VALUES ($1,$2,$3,'charge',400000,$4,$5,'A6','Tizim')`, [x.s, a6, mid, idx, date]);
        const vm = await arch(V, '2026-10-20'); await charge(V, vm, 0, '2026-10-20'); await charge(V, vm, 1, '2026-11-19');
        const xm = await arch(X, '2026-10-20'); await charge(X, xm, 0, '2026-10-20'); await charge(X, xm, 1, '2026-11-19');
        await K.mark(X, a6, '2026-11-18', 'present', 'Ustoz', '2026-11-18T15:00:00+05:00');
        const rows = [K.row(V, '8-guruh'), K.row(X, '8-guruh'), K.row(Hh, '8-guruh'), K.row(O, '8-guruh')];
        const att = (o = [16]) => ({ [V.n]: { '2026-11': [{ group: '8-guruh', d: [17, 19] }] }, [X.n]: { '2026-11': [{ group: '8-guruh', d: [17] }] },
            [Hh.n]: { '2026-11': [{ group: '9-guruh', d: [24, 26] }, { group: '8-guruh', d: [17] }] }, [O.n]: { '2026-11': [{ group: '8-guruh', d: o }] } });
        const decisions = { voidArchivedCharges: {}, historyMemberships: { names: [Hh.n] } };
        const run = (dryRun, o) => sync.run({ rows, attendance: att(o), decisions, asOf: '2026-11-28', dryRun });
        const dry = await run(true);
        assert.strictEqual(dry.changes.chargesVoided, 1); assert.strictEqual(dry.changes.historyMembers, 1);
        const r = await run(false);
        const VA = r.decisions.voidArchivedCharges;
        const d = VA.done.find(x => x.name === V.n);
        assert.ok(d, JSON.stringify(VA));
        assert.strictEqual(d.newEnd, '2026-11-16', 'W = min(joriy a\'zolik boshi 16.11, birinchi ✓ 17.11) — arxiv a\'zolik jadval davridan oldin boshlangan');
        assert.deepStrictEqual(d.voided.map(c => [c.period, c.date, c.amount]), [[2, '2026-11-19', 400000]]);
        assert.deepStrictEqual(d.kept.map(c => c.date), ['2026-10-20']);
        assert.strictEqual(d.credit, 40000, '10-20…11-15 = 27 kun ishlatilgan, 3 kun kredit');
        assert.ok(VA.skipped.some(x => x.name === X.n && /davomat belgilari bor/.test(x.reason)), JSON.stringify(VA.skipped));
        const [vmRow] = await K.q(`SELECT end_date::text e, data FROM study_group_members WHERE id = $1`, [vm]);
        assert.strictEqual(vmRow.e, '2026-11-16'); assert.strictEqual(vmRow.data.transferTo, V.g); assert.strictEqual(vmRow.data.retroTransfer.reason, "2+6: import arxividagi takror hisob");
        const [vc] = await K.q(`SELECT void_reason, voided_by FROM study_ledger WHERE member_id = $1 AND period_index = 1`, [vm]);
        assert.ok(vc.void_reason.startsWith("2+6: import arxividagi takror hisob"));
        // tarix a'zoligi: A9 24…26, arxiv, hisobsiz; ✓ lar va oradagi dars kuni (25, Chor) ✗ yozildi
        const H = r.decisions.historyMemberships;
        assert.deepStrictEqual(H.created.map(x => [x.group, x.start, x.end]), [['A9', '2026-11-24', '2026-11-26']]);
        const ha = await K.q(`SELECT date::text dd, status FROM study_attendance WHERE student_id = $1 AND group_id = $2 ORDER BY date`, [Hh.s, a9]);
        assert.deepStrictEqual(ha.map(x => `${x.dd.slice(8)} ${x.status}`), ['24 present', '25 absent', '26 present']);
        // hisob yig'ish (accrueCharges) bekor qilingan davrni qayta yozmaydi, tarix a'zoligiga hisob yozmaydi
        await sg.getBalances({ role: 'admin', id: 'sinov' });
        const live = await K.q(`SELECT member_id, period_index, date::text dd FROM study_ledger WHERE kind = 'charge' AND voided_at IS NULL AND (member_id = $1 OR student_id = $2 AND group_id = $3)`, [vm, Hh.s, a9]);
        assert.deepStrictEqual(live.map(x => [x.member_id === vm ? 'V-A6' : 'H-A9', x.period_index]), [['V-A6', 0]]);
        const again = await run(false);
        assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
        assert.ok(again.decisions.voidArchivedCharges.already.some(x => x.name === V.n));
        // #3: jadvalda 16 ✓ olib tashlandi — sinxron avval yozgan off-day «keldi» ham olinadi
        const r3 = await run(false, []);
        assert.ok(r3.decisions.unconfirmedImportMarks.removedSync.some(x => x.name === O.n && x.date === '2026-11-16'), JSON.stringify(r3.decisions.unconfirmedImportMarks));
        assert.strictEqual((await K.q(`SELECT count(*)::int n FROM study_attendance WHERE student_id = $1 AND date = '2026-11-16'`, [O.s]))[0].n, 0);
        assert.strictEqual((await run(false, [])).totalChanges, 0);
        await assert.rejects(sync.run({ rows, decisions: { historyMemberships: {} } }), e => e.status === 400);
    } finally {
        await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'studySettings'`, [JSON.stringify(st.data)]);
    }
});

// ---- QA-11 E1–E5 (mustaqil QA ssenariylari, assert bilan)
const qa11 = async () => {
    const K = await qarorKit();
    await pool.query(`UPDATE json_data SET data = jsonb_set(data, '{billing}', '{"startDate":"2026-09-01"}'::jsonb) WHERE key = 'studySettings'`);
    const a6 = await K.gid('A6');
    const arch = async (x, start) => { const mid = `m_a6${x.s}`; await pool.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, end_date, data)
        VALUES ($1,$2,$3,'archived',$4,'2026-12-03',$5::jsonb)`, [mid, a6, x.s, start, JSON.stringify({ removalReason: 'jadval-boyicha-boshqa-guruh', removedBy: K.IMPORT })]); return mid; };
    const charge = (x, mid, idx, date, amt = 400000) => pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by)
        VALUES ($1,$2,$3,'charge',$6,$4,$5,'A6','Tizim')`, [x.s, a6, mid, idx, date, amt]);
    return { K, a6, arch, charge };
};
test('QA-11 E1: eski guruhdagi tasdiqsiz import belgisi — arxiv hisoblari 1-ishdayoq yopiladi, 2-ish 0', async () => {
    const { st } = { st: (await pool.query(`SELECT data FROM json_data WHERE key = 'studySettings'`)).rows[0] };
    try {
        const { K, a6, arch, charge } = await qa11();
        const V = await K.person('E1v', 'A8'); const mid = await arch(V, '2026-10-20');
        await charge(V, mid, 0, '2026-10-20'); await charge(V, mid, 1, '2026-11-19');
        await K.mark(V, a6, '2026-11-20', 'present');
        const run = () => sync.run({ rows: [K.row(V, '8-guruh')], attendance: { [V.n]: { '2026-11': [{ group: '8-guruh', d: [17, 19] }] } }, asOf: '2026-11-21', dryRun: false, decisions: { voidArchivedCharges: {} } });
        const r1 = await run();
        assert.strictEqual(r1.decisions.voidArchivedCharges.done.length, 1, JSON.stringify(r1.decisions.voidArchivedCharges.skipped));
        assert.ok(r1.decisions.unconfirmedImportMarks.removed.some(x => x.group === 'A6' && x.date === '2026-11-20'));
        assert.strictEqual((await run()).totalChanges, 0);
    } finally { await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'studySettings'`, [JSON.stringify(st.data)]); }
});
test("QA-11 E2: eski guruhda keyingi oyda ham jadval ✓ — davr aralash, skip (aniq sabab), eski ✓ yoziladi", async () => {
    const st = (await pool.query(`SELECT data FROM json_data WHERE key = 'studySettings'`)).rows[0];
    try {
        const { K, a6, arch, charge } = await qa11();
        const V = await K.person('E2v', 'A8'); const mid = await arch(V, '2026-10-20');
        await charge(V, mid, 0, '2026-10-20'); await charge(V, mid, 1, '2026-11-19');
        const r = await sync.run({ rows: [K.row(V, '8-guruh')], attendance: { [V.n]: { '2026-11': [{ group: '8-guruh', d: [17, 19] }], '2026-12': [{ group: '6-guruh', d: [1] }] } },
            asOf: '2026-12-02', dryRun: false, decisions: { voidArchivedCharges: {} } });
        assert.strictEqual(r.decisions.voidArchivedCharges.done.length, 0);
        assert.ok(r.decisions.voidArchivedCharges.skipped.some(x => /oxirgi ✓ 2026-12-01/.test(x.reason) && /aralash/.test(x.reason)), JSON.stringify(r.decisions.voidArchivedCharges.skipped));
        assert.ok((await K.q(`SELECT 1 FROM study_attendance WHERE student_id = $1 AND group_id = $2 AND date = '2026-12-01' AND status = 'present'`, [V.s, a6])).length);
    } finally { await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'studySettings'`, [JSON.stringify(st.data)]); }
});
test("QA-11 E3: ism vaqtincha topilmasa belgilar o'chirilmaydi; sinxron izi jadval tiklangach qayta yozishga to'siq emas", async () => {
    const K = await qarorKit();
    const V = await K.person('E3v', 'A8'), W = await K.person('E3w', 'A8');
    await K.mark(V, V.g, '2026-11-17', 'present');
    const rows = [K.row(V, '8-guruh'), K.row(W, '8-guruh')];
    const ok = { [V.n]: { '2026-11': [{ group: '8-guruh', d: [17, 19] }] }, [W.n]: { '2026-11': [{ group: '8-guruh', d: [17] }] } };
    await sync.run({ rows, attendance: ok, asOf: '2026-11-21', dryRun: false });
    const before = await K.q(`SELECT date::text d, status FROM study_attendance WHERE student_id = $1 ORDER BY date`, [V.s]);
    const bad = { [V.n.replace('E3v', 'E3V')]: ok[V.n], [W.n]: ok[W.n] };
    const r2 = await sync.run({ rows, attendance: bad, asOf: '2026-11-21', dryRun: false });
    assert.strictEqual(r2.decisions.unconfirmedImportMarks.removed.length + r2.decisions.unconfirmedImportMarks.removedSync.length, 0);
    assert.deepStrictEqual(await K.q(`SELECT date::text d, status FROM study_attendance WHERE student_id = $1 ORDER BY date`, [V.s]), before);
    // jadvalda 19 ✓ olib tashlandi (sinxron belgisi olinadi), keyin qayta qo'yildi — yana yoziladi
    await sync.run({ rows, attendance: { ...ok, [V.n]: { '2026-11': [{ group: '8-guruh', d: [17] }] } }, asOf: '2026-11-21', dryRun: false });
    const r4 = await sync.run({ rows, attendance: ok, asOf: '2026-11-21', dryRun: false });
    assert.ok(!r4.skipped.some(s => s.name === V.n && /o'chirilgan/.test(s.reason)), JSON.stringify(r4.skipped));
    assert.deepStrictEqual((await K.q(`SELECT date::text d, status FROM study_attendance WHERE student_id = $1 ORDER BY date`, [V.s])).map(x => `${x.d.slice(8)} ${x.status}`),
        ['17 present', '19 present', '21 absent']);
});
test("QA-11 E4: tarix a'zoligi keyingi ishda yangi ✓ bilan kengayadi; tarix a'zoligi «a'zolik arxivda» bilan qatorni to'smaydi", async () => {
    const K = await qarorKit();
    const a9 = await K.gid('A9');
    const H = await K.person('E4h', 'A8');
    const att = d => ({ [H.n]: { '2026-11': [{ group: '9-guruh', d }, { group: '8-guruh', d: [17] }] } });
    const dec = { historyMemberships: { names: [H.n] } };
    await sync.run({ rows: [K.row(H, '8-guruh')], attendance: att([24, 26]), asOf: '2026-11-28', dryRun: false, decisions: dec });
    const r2 = await sync.run({ rows: [K.row(H, '8-guruh')], attendance: att([24, 26, 28]), asOf: '2026-11-30', dryRun: false, decisions: dec });
    assert.deepStrictEqual(r2.decisions.historyMemberships.extended.map(x => x.to), ['2026-11-24…2026-11-28']);
    assert.deepStrictEqual((await K.q(`SELECT date::text d, status FROM study_attendance WHERE student_id = $1 AND group_id = $2 ORDER BY date`, [H.s, a9])).map(x => `${x.d.slice(8)} ${x.status}`),
        ['24 present', '25 absent', '26 present', '27 absent', '28 present']);
    assert.strictEqual((await sync.run({ rows: [K.row(H, '8-guruh')], attendance: att([24, 26, 28]), asOf: '2026-11-30', dryRun: false, decisions: dec })).totalChanges, 0);
    // jadval o'quvchini A9 ga o'tkazdi: tarix a'zoligi to'siq emas (ziddiyat «a'zolik arxivda» yo'q)
    const r3 = await sync.run({ rows: [K.row(H, '9-guruh', [{ month: '2026-11', amount: 660000, date: '18.11.2026' }])], attendance: att([24, 26, 28]), asOf: '2026-11-30', dryRun: true, decisions: dec });
    assert.ok(!r3.conflicts.some(c => c.name === H.n && c.kind === "a'zolik arxivda"), JSON.stringify(r3.conflicts.filter(c => c.name === H.n)));
});
test("QA-11 E5 + Muhammadaliyev: yangi guruh maoshi tasdiqlangan — reattach skip; eski guruhda o'qigan davr eski a'zolikda, joriy a'zolik boshi W ga", async () => {
    const st = (await pool.query(`SELECT data FROM json_data WHERE key = 'studySettings'`)).rows[0];
    try {
        const { K, a6, arch, charge } = await qa11();
        const M = await K.person('E5m', 'A8'); const mm = await arch(M, '2026-11-09');
        await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, created_by) VALUES ($1,$2,$3,'payment',660000,'2026-11-10','card','Kassir')`, [M.s, a6, mm]);
        await pool.query(`INSERT INTO study_payroll_months(group_id,month,data) VALUES($1,'2026-11','{"versions":[]}'::jsonb) ON CONFLICT DO NOTHING`, [M.g]);
        const r = await sync.run({ rows: [K.row(M, '8-guruh')], attendance: { [M.n]: { '2026-11': [{ group: '8-guruh', d: [17] }] } }, asOf: '2026-11-21', dryRun: true, decisions: { reattachPayments: {} } });
        assert.strictEqual(r.decisions.reattachPayments.moved.length, 0);
        assert.ok(r.decisions.reattachPayments.skipped.some(x => /maoshi tasdiqlangan/.test(x.reason)));
        await pool.query(`DELETE FROM study_payroll_months WHERE group_id = $1 AND month = '2026-11'`, [M.g]);
        // Muhammadaliyev holati: jadvalda noyabr A6 da (18, 20, 23), dekabr A8 da (2); joriy A8 a'zoligi 18.11 dan, arxiv A6 18.11…03.12
        const U = await K.person('E5u', 'A8', '2026-11-18'); const um = await arch(U, '2026-11-18');
        await charge(U, um, 0, '2026-11-18');
        await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by) VALUES ($1,$2,$3,'charge',660000,0,'2026-11-18','A8','Tizim')`, [U.s, U.g, U.m]);
        await pool.query(`UPDATE study_group_members SET data = jsonb_set(data, '{discounts}', data->'discounts' || '[{"id":"d_chalaU","price":440000,"from":"2026-11-18","until":"2026-11-18","reason":"2+6 — birinchi oy (chala oy)"}]'::jsonb) WHERE id = $1`, [U.m]);
        const att = { [U.n]: { '2026-11': [{ group: '6-guruh', d: [18, 20, 23] }], '2026-12': [{ group: '8-guruh', d: [3] }] } };
        const ru = await sync.run({ rows: [K.row(U, '8-guruh', [], { start: '18.11.2026' })], attendance: att, asOf: '2026-12-04', dryRun: false, decisions: { voidArchivedCharges: {} } });
        const d = ru.decisions.voidArchivedCharges.done.find(x => x.name === U.n);
        assert.ok(d, JSON.stringify(ru.decisions.voidArchivedCharges));
        assert.strictEqual(d.newEnd, '2026-12-03');
        assert.deepStrictEqual(d.currentStartShift.voided.map(c => [c.date, c.amount]), [['2026-11-18', 660000]]);
        assert.strictEqual((await K.q(`SELECT start_date::text s FROM study_group_members WHERE id = $1`, [U.m]))[0].s, '2026-12-03');
        assert.ok(d.credit > 0, 'A6 davri 18.11…02.12 ishlatilgan, qolgani kredit');
        const sg = require('../server/services/studyGroups');
        await sg.getBalances({ role: 'admin', id: 'sinov' });
        const live = await K.q(`SELECT g.data->>'name' g, l.date::text d, l.amount::int a FROM study_ledger l JOIN study_groups g ON g.id = l.group_id WHERE l.student_id = $1 AND l.kind = 'charge' AND l.voided_at IS NULL ORDER BY l.date`, [U.s]);
        assert.deepStrictEqual(live.map(x => [x.g, x.d, x.a]), [['A6', '2026-11-18', 400000], ['A8', '2026-12-03', 440000]], "bir davr — bitta a'zolikda hisob; chala oy chegirmasi W ga ko'chdi");
        assert.strictEqual((await sync.run({ rows: [K.row(U, '8-guruh', [], { start: '18.11.2026' })], attendance: att, asOf: '2026-12-04', dryRun: false, decisions: { voidArchivedCharges: {} } })).totalChanges, 0);
    } finally { await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'studySettings'`, [JSON.stringify(st.data)]); }
});

test("A'zolik boshi jadval bo'yicha: boshqa guruhda ✓ bo'lgan davr — shu guruhdagi birinchi ✓ dan (A10, 2-dekabr); W dan oldingi hisob bekor; joriy oyga override — 400", async () => {
    const K = await qarorKit();
    const sg = require('../server/services/studyGroups');
    const st = (await pool.query(`SELECT data FROM json_data WHERE key = 'studySettings'`)).rows[0];
    await pool.query(`UPDATE json_data SET data = jsonb_set(data, '{billing}', '{"startDate":"2026-09-01"}'::jsonb) WHERE key = 'studySettings'`);
    try {
        const a10 = await K.gid('A10');
        const P = await K.person('Pboshla', 'A10', '2026-11-26');
        await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by) VALUES ($1,$2,$3,'charge',355385,0,'2026-11-26','A10','Tizim')`, [P.s, a10, P.m]);
        // birinchi davr (chala oy) chegirmasi — boshlanish surilganda W ga ko'chishi kerak
        await pool.query(`UPDATE study_group_members SET data = jsonb_set(data, '{discounts}', data->'discounts' || '[{"id":"d_chala","price":355385,"from":"2026-11-26","until":"2026-11-26","reason":"2+6 — birinchi oy (chala oy)"}]'::jsonb) WHERE id = $1`, [P.m]);
        await K.mark(P, a10, '2026-11-30', 'present'); // import: jadvalda 30.11 9-guruhda
        const rows = [K.row(P, '10-guruh', [], { start: '26.11.2026' })];
        const attendance = { [P.n]: { '2026-11': [{ group: '9-guruh', d: [28, 30] }], '2026-12': [{ group: '10-guruh', d: [2, 4] }] } };
        const decisions = { historyMemberships: { names: [P.n] } };
        const run = dryRun => sync.run({ rows, attendance, asOf: '2026-12-05', dryRun, decisions });
        const r = await run(false);
        assert.deepStrictEqual(r.decisions.startAlign.aligned.map(x => [x.group, x.from, x.to, x.voided.map(v => v.date)]), [['A10', '2026-11-26', '2026-12-02', ['2026-11-26']]]);
        assert.deepStrictEqual(r.decisions.historyMemberships.created.map(x => [x.group, x.start, x.end]), [['A9', '2026-11-28', '2026-11-30']]);
        assert.strictEqual((await K.q(`SELECT start_date::text s FROM study_group_members WHERE id = $1`, [P.m]))[0].s, '2026-12-02');
        await sg.getBalances({ role: 'admin', id: 'sinov' });
        const live = await K.q(`SELECT g.data->>'name' g, l.date::text d, l.amount::int a FROM study_ledger l JOIN study_groups g ON g.id = l.group_id WHERE l.student_id = $1 AND l.kind = 'charge' AND l.voided_at IS NULL ORDER BY l.date`, [P.s]);
        assert.deepStrictEqual(live.map(x => [x.g, x.d, x.a]), [['A10', '2026-12-02', 355385]], "tarix (A9) hisobsiz, A10 — 2-dekabrdan, chala oy chegirmasi saqlandi");
        const again = await run(false);
        assert.strictEqual(again.totalChanges, 0);
        assert.ok(!again.warnings.some(w => w.startsWith(P.n) && /boshlanish sanasi jadvalda/.test(w)), JSON.stringify(again.warnings.filter(w => w.startsWith(P.n))));
        assert.ok(again.decisions.startAlign.already.some(x => x.name === P.n));
        // yangi o'quvchi: a'zolik jadvaldagi birinchi ✓ dan
        const N = await K.person('Nyangi', 'A8'); await pool.query(`DELETE FROM study_group_members WHERE id = $1`, [N.m]);
        const rn = await sync.run({ rows: [K.row(N, '10-guruh', [], { start: '26.11.2026' })], attendance: { [N.n]: { '2026-11': [{ group: '9-guruh', d: [28] }], '2026-12': [{ group: '10-guruh', d: [2] }] } }, asOf: '2026-12-05', dryRun: true });
        assert.deepStrictEqual(rn.decisions.startAlign.newMembers.map(x => [x.group, x.start]), [['A10', '2026-12-02']]);
        // joriy oyga aniq dars sanalari — 400 (sinxron va group-days API)
        const cur = sg.todayTashkent().slice(0, 7);
        await assert.rejects(sync.run({ rows, decisions: { lessonDateOverrides: [{ group: 'A10', month: cur, dates: [`${cur}-01`] }] } }), e => e.status === 400);
        await assert.rejects(sg.setLessonDateOverrides(a10, cur, [`${cur}-01`], 'sinov', { dryRun: true }), e => e.status === 400);
    } finally { await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'studySettings'`, [JSON.stringify(st.data)]); }
});

test("memberStarts (rahbar qarori): A5 a'zoligi A-7 dagi oxirgi darsdan keyingi kundan — W dan oldingi hisob storno, tarix a'zoligi bilan ustma-ust emas, qayta 0", async t => {
    const K = await qarorKit();
    try { await K.gid('A-7'); } catch (e) { if (e.code === 'NO_GROUP') { t.skip(e.message); return; } throw e; }
    const sg = require('../server/services/studyGroups');
    const st = (await pool.query(`SELECT data FROM json_data WHERE key = 'studySettings'`)).rows[0];
    await pool.query(`UPDATE json_data SET data = jsonb_set(data, '{billing}', '{"startDate":"2026-09-01"}'::jsonb) WHERE key = 'studySettings'`);
    try {
        const a5 = await K.gid('A5'), a7 = await K.gid('A-7');
        const I = await K.person('Iboshla', 'A5', '2026-11-18');
        await pool.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by) VALUES ($1,$2,$3,'charge',660000,0,'2026-11-18','A5','Tizim')`, [I.s, a5, I.m]);
        const rows = [K.row(I, '5-guruh', [], { start: '18.11.2026' })];
        const attendance = { [I.n]: { '2026-11': [{ group: '7-guruh', d: [18, 20, 25] }], '2026-12': [{ group: '5-guruh', d: [] }] } };
        const decisions = { historyMemberships: { names: [I.n] }, memberStarts: [{ name: I.n, group: 'A5', date: '2026-11-26' }] };
        const run = dryRun => sync.run({ rows, attendance, asOf: '2026-12-05', dryRun, decisions });
        const r = await run(false);
        assert.deepStrictEqual(r.decisions.startAlign.aligned.map(x => [x.group, x.from, x.to, x.voided.map(v => v.date)]), [['A5', '2026-11-18', '2026-11-26', ['2026-11-18']]]);
        assert.deepStrictEqual(r.decisions.historyMemberships.created.map(x => [x.group, x.start, x.end]), [['A-7', '2026-11-18', '2026-11-25']]);
        const mem = await K.q(`SELECT group_id, start_date::text s, end_date::text e FROM study_group_members WHERE student_id = $1 ORDER BY start_date`, [I.s]);
        assert.deepStrictEqual(mem.map(m => [m.group_id === a7 ? 'A-7' : 'A5', m.s, m.e]), [['A-7', '2026-11-18', '2026-11-25'], ['A5', '2026-11-26', null]], "ustma-ust emas");
        await sg.getBalances({ role: 'admin', id: 'sinov' });
        const live = await K.q(`SELECT l.date::text d FROM study_ledger l WHERE l.student_id = $1 AND l.kind = 'charge' AND l.voided_at IS NULL ORDER BY l.date`, [I.s]);
        assert.deepStrictEqual(live.map(x => x.d), ['2026-11-26'], 'noyabrda bir marta hisob (A5, 26.11 dan)');
        const again = await run(false);
        assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
        assert.ok(again.decisions.startAlign.already.some(x => x.name === I.n));
        await assert.rejects(sync.run({ rows, decisions: { memberStarts: [{ name: I.n, group: 'A5', date: '2026-13-01' }] } }), e => e.status === 400);
        await assert.rejects(sync.run({ rows, decisions: { memberStarts: [{ name: 'Yoq', group: 'A5', date: '2026-11-26' }] } }), e => e.status === 400);
        await assert.rejects(sync.run({ rows: [...rows, { ...rows[0], p: '991112233' }], decisions: { memberStarts: [{ name: I.n, group: 'A5', date: '2026-11-26' }] } }), e => e.status === 400, 'jadvalda ikki qator — noaniq');
        // qarordagi sanadan oldin shu guruhda jadval ✓ — skip + ziddiyat
        const J = await K.person('Jtikli', 'A5', '2026-11-18');
        const rj = await sync.run({ rows: [K.row(J, '5-guruh', [], { start: '18.11.2026' })], attendance: { [J.n]: { '2026-11': [{ group: '5-guruh', d: [19] }] } }, asOf: '2026-12-05', dryRun: true,
            decisions: { memberStarts: [{ name: J.n, group: 'A5', date: '2026-11-26' }] } });
        assert.ok(rj.decisions.startAlign.skipped.some(x => x.name === J.n && /oldin ✓ bor/.test(x.reason)), JSON.stringify(rj.decisions.startAlign));
        assert.ok(rj.conflicts.some(c => c.name === J.n && c.kind === "a'zolik boshlanishi"));
        // yangi a'zolik yo'lida asOf dan keyingi sana — skip
        const Nw = await K.person('Nkelajak', 'A5'); await pool.query(`DELETE FROM study_group_members WHERE id = $1`, [Nw.m]);
        const rk = await sync.run({ rows: [K.row(Nw, '5-guruh', [], { start: '18.11.2026' })], attendance: {}, asOf: '2026-11-20', dryRun: true,
            decisions: { memberStarts: [{ name: Nw.n, group: 'A5', date: '2026-11-26' }] } });
        assert.ok(rk.decisions.startAlign.skipped.some(x => x.name === Nw.n && /asOf/.test(x.reason)), JSON.stringify(rk.decisions.startAlign));
    } finally { await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'studySettings'`, [JSON.stringify(st.data)]); }
});

test("rahbar bergan transfers[].date ni avtomatik start-surish o'zgartirmaydi", async () => {
    const K = await qarorKit();
    const a10 = await K.gid('A10');
    const T = await K.person('Ttsana', 'A8');
    const rows = [K.row(T, '10-guruh')];
    const attendance = { [T.n]: { '2026-11': [{ group: '9-guruh', d: [19] }, { group: '10-guruh', d: [20] }] } };
    const r = await sync.run({ rows, attendance, asOf: '2026-11-21', dryRun: false, decisions: { transfers: [{ name: T.n, from: 'A8', to: 'A10', date: '2026-11-18' }] } });
    assert.strictEqual(r.changes.transfers, 1);
    assert.strictEqual((await K.q(`SELECT start_date::text s FROM study_group_members WHERE student_id = $1 AND group_id = $2`, [T.s, a10]))[0].s, '2026-11-18');
    assert.strictEqual(r.decisions.startAlign.aligned.length, 0);
    const again = await sync.run({ rows, attendance, asOf: '2026-11-21', dryRun: false, decisions: { transfers: [{ name: T.n, from: 'A8', to: 'A10', date: '2026-11-18' }] } });
    assert.strictEqual(again.totalChanges, 0, JSON.stringify(again.changes));
});

test("Rahbar (A): allowJournaledIds — kassa jurnalidagi aniq import yozuvi bekor (task9Cash yoqilgan), chek/operatsiya qoladi, tushumdan chiqadi; mos kelmasa skip", async () => {
    const K = await qarorKit();
    const { rows: [t9] } = await pool.query(`SELECT data FROM json_data WHERE key = 'task9Cash'`);
    try {
        const A = await K.person('Ajurnal', 'A8'), B = await K.person('Bmosemas', 'A8'), Cn = await K.person('Cruxsatsiz', 'A8');
        await K.manualPay(A, 660000, '2026-11-18'); const ia = await K.importPay(A, 660000, '2026-11-18');
        await K.manualPay(B, 660000, '2026-11-18'); const ib = await K.importPay(B, 660000, '2026-11-18');
        await K.manualPay(Cn, 660000, '2026-11-18'); const ic = await K.importPay(Cn, 660000, '2026-11-18');
        await pool.query(`INSERT INTO json_data (key, data) VALUES ('task9Cash', '{"enabled":true}'::jsonb) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`);
        const P = [{ month: '2026-11', amount: 660000, date: '18.11.2026' }];
        const rows = [K.row(A, '8-guruh', P), K.row(B, '8-guruh', P), K.row(Cn, '8-guruh', P)];
        const allow = [{ id: ia, name: A.n, amount: 660000, date: '2026-11-18' }, { id: ib, name: B.n, amount: 600000, date: '2026-11-18' }];
        const decisions = { voidImportDuplicates: { month: '2026-11', names: [A.n, B.n, Cn.n], allowJournaledIds: allow } };
        const revenue = require('../server/services/revenue');
        const before = (await revenue.payments(pool, '2026-11-18', '2026-11-18')).filter(x => [ia, ib, ic].includes(x.id)).length;
        const r = await sync.run({ rows, decisions, asOf: '2026-11-21', dryRun: false });
        const V = r.decisions.voidImportDuplicates;
        assert.deepStrictEqual(V.voided.map(x => x.entry.id), [ia]);
        assert.ok(V.voided[0].journaled && V.voided[0].journaled.cashOperation === 'payment');
        assert.ok(V.skipped.some(x => x.name === B.n && /mos emas/.test(x.reason)), JSON.stringify(V.skipped));
        assert.ok(V.cashJournal.some(x => x.name === Cn.n), 'ruxsat ro\'yxatida yo\'q — avvalgidek skip');
        assert.deepStrictEqual(V.allowJournaledUnused.map(x => x.id), [ib]);
        const [e] = await K.q(`SELECT voided_at IS NOT NULL v, void_reason FROM study_ledger WHERE id = $1`, [ia]);
        assert.ok(e.v && /rahbar ruxsati/.test(e.void_reason), e.void_reason);
        assert.strictEqual(Number((await K.q(`SELECT (SELECT count(*) FROM study_cash_operations WHERE ledger_id = $1) + (SELECT count(*) FROM study_receipts WHERE payment_ledger_id = $1) AS n`, [ia]))[0].n), 2, 'chek va kassa operatsiyasi saqlanadi');
        const after = (await revenue.payments(pool, '2026-11-18', '2026-11-18')).filter(x => [ia, ib, ic].includes(x.id));
        assert.strictEqual(before, 3); assert.deepStrictEqual(after.map(x => x.id).sort(), [ib, ic].sort(), "bekor qilingan yozuv tushum/kunlik kassadan chiqdi");
        assert.strictEqual((await sync.run({ rows, decisions, asOf: '2026-11-21', dryRun: false })).totalChanges, 0);
        const sg = require('../server/services/studyGroups');
        await assert.rejects(sg.voidEntry(A.g, ic, 'sinov', 'Kassir'), x => x.status === 409, 'UI siyosati o\'zgarmagan');
    } finally {
        if (t9) await pool.query(`UPDATE json_data SET data = $1::jsonb WHERE key = 'task9Cash'`, [JSON.stringify(t9.data)]);
        else await pool.query(`DELETE FROM json_data WHERE key = 'task9Cash'`);
    }
});
