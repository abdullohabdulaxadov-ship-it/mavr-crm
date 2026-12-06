// Ruxsat so'rash va kelmagan kun jarimasi (services/ruxsat.js).
// Ishga tushirish: DATABASE_URL=... DATABASE_SSL=false node --test --test-force-exit scripts/ruxsat-jarima-postgres.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');

// 2026-12-07 — dushanba. Yakshanba (7) — dam. Grafik standart 09:00–18:00.
const at = (d, h, m = 0) => new Date(Date.UTC(2026, 11, d, h - 5, m));
const teacher = { id: 'u-rj-t', email: 'rjt', role: 'teacher' };
const sales = { id: 'u-rj-s', email: 'rjs', role: 'sales_manager' };
const boss = { id: 'u-rj-b', email: 'rjb', role: 'boshqaruvchi', name: 'Boshqaruvchi' };
const admin = { id: 'u-rj-a', email: 'rja', role: 'admin', name: 'Abdulloh' };
const hr = { id: 'u-rj-h', email: 'rjh', role: 'hr' };
const recep = { id: 'u-rj-r', email: 'rjr', role: 'admin', realRole: 'administrator' };

test('Ruxsat so‘rash va kelmagan kun jarimasi', async () => {
    process.env.FACE_FLOW_BOT_DRYRUN = '1';
    const { pool } = require('../server/db');
    const fa = require('../server/services/faceAttendance');
    const rx = require('../server/services/ruxsat');
    const penalties = require('../server/services/penalties');
    await fa.initSchema(pool); await rx.initSchema(pool); await penalties.ensurePenaltyTable();
    await pool.query("DELETE FROM face_att_marks; DELETE FROM staff_permits; DELETE FROM staff_absence_days; DELETE FROM staff_penalties");
    await pool.query("DELETE FROM hr_employees");
    await pool.query(`INSERT INTO hr_employees(id,name,role,login,status) VALUES
        ('e-rj-t','Malika <script>x</script>','teacher','rjt','active'),('e-rj-s','Aziza Sotuv','sotuv-menejeri','rjs','active'),
        ('e-rj-b','Shokir Boshqaruvchi','boshqaruvchi','rjb','active'),('e-rj-n','Yuzsiz Xodim','teacher','rjn','active'),
        ('e-rj-p','Kutilayotgan Yuz','teacher','rjp','active')`);
    await pool.query('DELETE FROM face_att_faces');
    // Face ID yuzi: t, s, b — tasdiqlangan; p — kutilmoqda; n — umuman yo'q
    await pool.query(`INSERT INTO face_att_faces(employee_id,descriptors,state) VALUES ('e-rj-t','[]','approved'),('e-rj-s','[]','approved'),
        ('e-rj-b','[]','approved'),('e-rj-p','[]','pending')`);
    await pool.query("DELETE FROM users WHERE email IN ('rja','rjb')").catch(() => {});
    await pool.query(`INSERT INTO face_att_marks(id,employee_id,local_date,datetime,status,ok,source) VALUES('rj-m0','e-rj-x','2026-11-02','2026-11-02T09:00:00+05:00','in',TRUE,'face')`);
    await pool.query(`INSERT INTO json_data(key,data) VALUES('ruxsatSince','{"date":"2026-11-01"}') ON CONFLICT (key) DO UPDATE SET data=EXCLUDED.data`);
    await pool.query(`DELETE FROM json_data WHERE key='ruxsatSettings'`);

    // ── 1) Kelmaslik: muddat qoidalari ─────────────────────────────────────
    const now = at(7, 10);           // dushanba 10:00
    const me = await rx.me(pool, teacher, now);
    assert.equal(me.amount, 100000);
    assert.equal(me.absentOptions.length, 7);
    assert.equal(me.absentOptions[0].date, '2026-12-08'); assert.equal(me.absentOptions[0].locked, true); // ertangi qulf
    assert.equal(me.absentOptions.find(o => o.date === '2026-12-13').off, true);                         // yakshanba
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-08'], reason: 'To‘y' }, now), { code: 'too_late' });
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-15'], reason: 'To‘y' }, now), { code: 'range' });     // 8-kun
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-13'], reason: 'To‘y' }, now), { code: 'day_off' });
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: [], reason: 'To‘y' }, now), { code: 'count' });
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'], reason: 'To‘y' }, now), { code: 'count' });
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-09'], reason: '  ' }, now), { code: 'reason_required' });
    // yakshanba 23:59 — seshanba uchun hali mumkin; dushanba 00:00 — kech
    assert.equal((await rx.requestAbsent(pool, sales, { dates: ['2026-12-08'], reason: 'Shifokor' }, at(6, 23, 59))).ok, true);
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-08'], reason: 'Shifokor' }, at(7, 0, 0)), { code: 'too_late' });
    const a1 = await rx.requestAbsent(pool, teacher, { dates: ['2026-12-10', '2026-12-09'], reason: 'Singlimning to‘yi <img src=x onerror=1>' }, now);
    assert.deepEqual(a1.dates, ['2026-12-09', '2026-12-10']);
    await assert.rejects(rx.requestAbsent(pool, teacher, { dates: ['2026-12-10'], reason: 'Takror' }, now), { code: 'duplicate' });
    assert.ok(rx.dryLog.some(m => m.includes('Malika &lt;script&gt;')), 'bot xabari HTML-escape');

    // ── 2) Tasdiqlash rollari ──────────────────────────────────────────────
    for (const u of [teacher, hr, recep]) await assert.rejects(rx.decidePermit(pool, u, a1.id, { action: 'approve' }, now), { status: 403 });
    await assert.rejects(rx.admin(pool, hr, now), { status: 403 });
    const adm = await rx.admin(pool, boss, now);
    assert.equal(adm.pending.length, 2);
    await rx.decidePermit(pool, admin, a1.id, { action: 'approve' }, now);
    await assert.rejects(rx.decidePermit(pool, boss, a1.id, { action: 'reject' }, now), { code: 'decided' });
    // davomatga: ta'til kabi
    const ctx = await require('../server/services/attendanceQuery').loadContext();
    assert.ok(ctx.staff.find(s => s.id === 'e-rj-t').leaves.some(l => l.from === '2026-12-09' && l.type === 'ruxsat'));
    assert.equal(await penalties.isExcusedDay('e-rj-t', '2026-12-09'), true);

    // ── 3) Kech qolish ─────────────────────────────────────────────────────
    await assert.rejects(rx.requestLate(pool, teacher, { date: '2026-12-07', until: '10:30', reason: 'Bog‘cha' }, at(7, 9, 5)), { code: 'already_late' });
    await assert.rejects(rx.requestLate(pool, teacher, { date: '2026-12-08', until: '10:30', reason: 'Bog‘cha' }, at(8, 8, 10)), { code: 'too_late' });
    await assert.rejects(rx.requestLate(pool, teacher, { date: '2026-12-11', until: '10:30', reason: 'Bog‘cha' }, at(8, 7, 0)), { code: 'range' });
    await assert.rejects(rx.requestLate(pool, teacher, { date: '2026-12-08', until: '08:30', reason: 'Bog‘cha' }, at(8, 7, 0)), { code: 'until_bad' });
    await assert.rejects(rx.requestLate(pool, teacher, { date: '2026-12-08', until: '', reason: 'Bog‘cha' }, at(8, 7, 0)), { code: 'until_required' });
    await assert.rejects(rx.requestLate(pool, teacher, { date: '2026-12-08', until: '10:30', reason: '' }, at(8, 7, 0)), { code: 'reason_required' });
    const l1 = await rx.requestLate(pool, teacher, { date: '2026-12-08', until: '10:30', reason: 'Bog‘cha' }, at(8, 7, 59));
    assert.equal(l1.until, '10:30');
    // ertangi ish kuni (seshanba → chorshanba) ham mumkin
    const l2 = await rx.requestLate(pool, sales, { date: '2026-12-09', until: '10:00', reason: 'Tirbandlik' }, at(8, 12, 0));
    // ish boshlanguncha tasdiqlanmadi → expired, tasdiqlab bo'lmaydi
    await rx.expireLate(pool, at(8, 9, 1));
    await assert.rejects(rx.decidePermit(pool, admin, l1.id, { action: 'approve' }, at(8, 9, 2)), { code: 'decided' });
    const tme = await rx.me(pool, teacher, at(8, 9, 3));
    assert.ok(tme.notices.some(n => n.status === 'expired' && /Ruxsat berilmadi deb hisoblandi/.test(n.text)));
    assert.equal(await rx.lateAllowance(pool, 'e-rj-t', '2026-12-08'), null);
    // tasdiqlangan → kechikish jarimasi ruxsat vaqtigacha yo'q
    await rx.decidePermit(pool, boss, l2.id, { action: 'approve' }, at(8, 20, 0));
    assert.equal(await rx.lateAllowance(pool, 'e-rj-s', '2026-12-09'), 600);
    const rule = { lateEnabled: true, lateSince: '2026-11-01', graceMinutes: 10, perMinute: 1000, fixed: 0, maxPerDay: 0 };
    assert.equal(await penalties.recordLatePenalty({ employeeId: 'e-rj-s', date: '2026-12-09', minutes: 55, rule, arrivedAt: '09:55' }), null);
    const lp = await penalties.recordLatePenalty({ employeeId: 'e-rj-s', date: '2026-12-09', minutes: 80, rule, arrivedAt: '10:20' });
    assert.equal(lp.minutes, 20);

    // ── 4) Kun oxiri: pop-up ro'yxati, Ha / Yo'q, ozodlar, 08:00 avto ──────
    // 7-dekabr (dushanba): hech kim kelmadi. 17:00 — hali emas; 18:00 dan keyin — pending
    assert.equal(await rx.scanDay(pool, at(7, 17, 0)), 0);
    await rx.scanDay(pool, at(7, 18, 30));
    let pend = (await rx.admin(pool, admin, at(7, 18, 31))).dayEnd;
    assert.deepEqual(pend.map(p => p.employeeId).sort(), ['e-rj-s', 'e-rj-t']);              // boshqaruvchi ozod
    assert.equal(await rx.scanDay(pool, at(7, 19, 0)), 0);                                    // idempotent
    await assert.rejects(rx.decideAbsence(pool, teacher, { employeeId: 'e-rj-s', date: '2026-12-07', answer: 'no' }), { status: 403 });
    const no = await rx.decideAbsence(pool, admin, { employeeId: 'e-rj-s', date: '2026-12-07', answer: 'no' });
    assert.ok(no.penaltyId);
    await assert.rejects(rx.decideAbsence(pool, admin, { employeeId: 'e-rj-s', date: '2026-12-07', answer: 'yes' }), { code: 'decided' });
    const yes = await rx.decideAbsence(pool, boss, { employeeId: 'e-rj-t', date: '2026-12-07', answer: 'yes' });
    assert.equal(yes.state, 'excused');
    // 8-dekabr: teacher kelmadi, hech kim javob bermadi → 9-dekabr 07:59 — hali yo'q, 08:00 — avto
    await rx.scanDay(pool, at(8, 20, 0));
    assert.equal(await rx.autoPenalize(pool, at(9, 7, 59)), 0);
    const autoN = await rx.autoPenalize(pool, at(9, 8, 0));
    assert.ok(autoN >= 1);
    assert.equal(await rx.autoPenalize(pool, at(9, 8, 30)), 0);                                // takror yo'q
    // QA-3: 08:00 dan keyin yaratilgan pending darhol jarimalanmaydi — keyingi 08:00 gacha kutadi
    await pool.query("DELETE FROM staff_absence_days WHERE employee_id='e-rj-s' AND local_date='2026-12-09'");
    await rx.scanDay(pool, at(10, 9, 0));                                                     // kechagi (9-dek) kun — 09:00 da topildi
    assert.ok((await pool.query("SELECT 1 FROM staff_absence_days WHERE employee_id='e-rj-s' AND local_date='2026-12-09' AND state='pending'")).rows[0]);
    const tickR = await rx.tick(pool, at(10, 9, 1));
    assert.equal(tickR.autoPenalized, 0);
    assert.equal(await rx.autoPenalize(pool, at(11, 7, 59)), 0);
    assert.ok((await rx.admin(pool, admin, at(10, 9, 2))).dayEnd.some(p => p.employeeId === 'e-rj-s' && p.date === '2026-12-09'));
    assert.equal(await rx.autoPenalize(pool, at(11, 8, 0)), 1);
    // QA-qo'shimcha: Face ID yuzi tasdiqlanmagan / yo'q xodim — «kelmadi»ga tushmaydi, jarima yo'q
    const noFace = (await pool.query("SELECT count(*)::int n FROM staff_absence_days WHERE employee_id IN ('e-rj-n','e-rj-p')")).rows[0].n;
    assert.equal(noFace, 0);
    assert.equal((await pool.query("SELECT count(*)::int n FROM staff_penalties WHERE employee_id IN ('e-rj-n','e-rj-p')")).rows[0].n, 0);
    const pens = (await pool.query("SELECT employee_id, to_char(date,'YYYY-MM-DD') d, amount FROM staff_penalties WHERE kind='absent' AND status='active' ORDER BY d")).rows;
    // sales 8-dek: «kelmaslik» arizasi tasdiqlanmagan → ruxsat berilmagan, jarima
    assert.deepEqual(pens.map(p => `${p.employee_id}|${p.d}|${p.amount}`).sort(), ['e-rj-s|2026-12-07|100000', 'e-rj-s|2026-12-08|100000', 'e-rj-s|2026-12-09|100000', 'e-rj-t|2026-12-08|100000']);
    // 9-dekabr — teacher'da tasdiqlangan ruxsat: kelmagan bo'lsa ham pending yo'q
    await rx.scanDay(pool, at(9, 20, 0));
    assert.ok(!(await rx.admin(pool, admin, at(9, 20, 1))).dayEnd.some(p => p.employeeId === 'e-rj-t'));
    // takroriy jarima yo'q (unique)
    await penalties.recordAbsentPenalty({ employeeId: 'e-rj-t', date: '2026-12-08', amount: 100000 });
    assert.equal((await pool.query("SELECT count(*)::int n FROM staff_penalties WHERE kind='absent' AND employee_id='e-rj-t' AND date='2026-12-08'")).rows[0].n, 1);
    // ozod: boshqaruvchiga yozilmaydi
    assert.equal(await penalties.recordAbsentPenalty({ employeeId: 'e-rj-b', date: '2026-12-08', amount: 100000 }), null);

    // ── 5) Majburiy izoh ───────────────────────────────────────────────────
    let tm = await rx.me(pool, teacher, at(9, 9, 0));
    assert.deepEqual(tm.explain.map(e => e.date), ['2026-12-08']);                            // 7-dek (Ha) va 9-dek (ruxsat) so'ralmaydi
    await assert.rejects(rx.explain(pool, teacher, { date: '2026-12-08', text: ' ' }), { code: 'text_required' });
    await assert.rejects(rx.explain(pool, teacher, { date: '2026-12-07', text: 'Kasal edim' }), { status: 409 });
    await rx.explain(pool, teacher, { date: '2026-12-08', text: 'Bolam kasal <b>edi</b>' });
    tm = await rx.me(pool, teacher, at(9, 9, 1));
    assert.equal(tm.explain.length, 0);
    const ab = (await rx.admin(pool, admin, at(9, 9, 2))).absences.find(a => a.employeeId === 'e-rj-t' && a.date === '2026-12-08');
    assert.equal(ab.explanation, 'Bolam kasal <b>edi</b>');                                   // xom saqlanadi, UI escape qiladi
    assert.match((await pool.query("SELECT note FROM staff_penalties WHERE kind='absent' AND employee_id='e-rj-t'")).rows[0].note, /Xodim izohi: Bolam kasal/);
    const list = await penalties.listPenalties({ month: '2026-12' });
    assert.equal(list.summary.absent, 400000);
    assert.equal(list.summary.byEmployee.find(e => e.employeeId === 'e-rj-s').absent, 300000);

    // QA-2: writePenalty SERIALIZABLE to'qnashuvida qayta urinadi
    let fired = false;
    const origConnect = pool.connect;
    pool.connect = function (...args) {
        if (args.length) return origConnect.apply(pool, args); // pool.query (callback) — o'zgarishsiz
        return origConnect.call(pool).then(c => {
            const q = c.query;
            c.query = function (sql, ...rest) {
                if (!fired && /pg_advisory_xact_lock/.test(String(sql))) { fired = true; c.query = q; return Promise.reject(Object.assign(new Error('serialize'), { code: '40001' })); }
                return q.call(c, sql, ...rest);
            };
            const rel = c.release.bind(c); c.release = (...r) => { c.query = q; c.release = rel; return rel(...r); };
            return c;
        });
    };
    const retried = await penalties.recordAbsentPenalty({ employeeId: 'e-rj-t', date: '2026-12-11', amount: 100000 });
    pool.connect = origConnect;
    assert.ok(fired, 'to‘qnashuv simulyatsiya qilindi');
    assert.ok(retried?.newlyCreated, 'qayta urinishdan keyin yozildi');
    assert.ok(retried?.newlyCreated, 'qayta urinishdan keyin yozildi');

    // ── 6) Sozlama ─────────────────────────────────────────────────────────
    await assert.rejects(rx.saveSettings(pool, teacher, { absentAmount: 5 }), { status: 403 });
    await rx.saveSettings(pool, admin, { absentAmount: 150000 });
    assert.equal((await rx.getSettings(pool)).absentAmount, 150000);
    await pool.end();
});
