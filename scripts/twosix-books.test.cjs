// 2+6 (bosqich, sertifikat zaxirasi, Face ID subsidiya) va Kitoblar oqimi sinovlari.
// Birlik qismi bazasiz; API qismi DATABASE_URL bo'lsa (npm test).
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const TS = require('../js/twoSix');

test('2+6: import holatlari va toifalar map qilinadi', () => {
    assert.equal(TS.stageOf({ program: '2+6', twoSixStatus: "Ro'yxatdan o'tish kk" }), 'kutilmoqda');
    assert.equal(TS.stageOf({ program: '2+6', twoSixStatus: "Ro'yxatdan o'tdi" }), 'otdi');
    assert.equal(TS.stageOf({ program: '2+6', twoSixStatus: 'Tasdiqlandi' }), 'tasdiqlandi');
    assert.equal(TS.stageOf({ program: '2+6', twoSixStatus: 'Atkaz qildi' }), 'bekor');
    assert.equal(TS.stageOf({ program: '2+6', twoSixStatus: 'Tasdiqlandi', activeStudentId: 's1' }), 'tolov');
    assert.equal(TS.stageOf({ program: '2+6', twoSixStatus: 'Tasdiqlandi', twoSixStage: 'bekor' }), 'bekor');
    assert.equal(TS.categoryOf({ program: '2+6', twoSixStatus: 'K-Kasblar' }), 'kasblar');
    assert.equal(TS.categoryOf({ program: '2+6' }), '2+6');
    assert.equal(TS.categoryOf({}), '');
    assert.deepEqual(TS.CATEGORIES.map(c => c.label), ['Hammasi', '2+6 dasturi', 'Kelajak kasblari', 'Ilm-fan', "Naqd to'lov"]);
    assert.deepEqual(TS.STAGES.map(s => s.label), ["Ro'yxatdan o'tish kutilmoqda", "Ro'yxatdan o'tdi", 'Tasdiqlandi', "To'lov qildi", 'Bekor qildi']);
});

test("2+6 lid → o'quvchi: aylantirishda program '2+6' belgisi (faqat «2+6 dasturi» toifasi)", () => {
    const { leadIsTwoSix } = require('../server/services/studentPromotion');
    assert.equal(leadIsTwoSix({ extra_data: { program: '2+6', twoSixStatus: 'Tasdiqlandi' } }), true);
    assert.equal(leadIsTwoSix({ extra_data: { twoSixCategory: '2+6' } }), true);
    assert.equal(leadIsTwoSix({ extra_data: { program: '2+6', twoSixStatus: 'K-Kasblar' } }), false);
    assert.equal(leadIsTwoSix({ extra_data: { program: '2+6', twoSixCategory: 'naqd' } }), false);
    assert.equal(leadIsTwoSix({ extra_data: {} }), false);
    assert.equal(leadIsTwoSix({}), false);
});

test('Face ID subsidiya formulasi va 70% qoidasi', () => {
    assert.equal(TS.monthSubsidy({ price: 660000, faceLessons: 12, monthLessons: 13 }), 609231);
    assert.equal(TS.monthSubsidy({ price: 612000, faceLessons: 12, monthLessons: 12 }), 612000);
    assert.equal(TS.monthSubsidy({ price: 660000, faceLessons: null, monthLessons: 13 }), null);
    assert.equal(TS.monthSubsidy({ price: 660000, faceLessons: 13, monthLessons: 13, blocked: true }), 0);
    assert.equal(TS.blockedFromMonth3([{ faceLessons: 8, monthLessons: 13 }, { faceLessons: 9, monthLessons: 12 }]), true);
    assert.equal(TS.blockedFromMonth3([{ faceLessons: 10, monthLessons: 13 }, { faceLessons: 9, monthLessons: 12 }]), false);
    assert.equal(TS.blockedFromMonth3([]), null);
    assert.equal(TS.BOOK_PRICE, 40000);
    assert.deepEqual(TS.BOOK_PARTS.map(p => p.label), ['A1 · Part 1', 'A2 · Part 2', 'A2 · Part 3', 'B1 · Part 4']);
});

const DB = process.env.DATABASE_URL;
test('API: 2+6 sertifikat zaxirasi, Face ID, Kitob puli oqimi', { skip: !DB && "DATABASE_URL yo'q" }, async t => {
    const { Pool } = require('pg');
    const bcrypt = require('bcryptjs');
    const pool = new Pool({ connectionString: DB, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    const PORT = 3800 + Math.floor(Math.random() * 90);
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: String(PORT), TELEGRAM_BOT_TOKEN: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { out += d; });
    t.after(async () => { srv.kill(); await pool.end(); });
    for (let i = 0; i < 100 && !/server: port/.test(out); i++) await new Promise(r => setTimeout(r, 200));
    assert.match(out, /server: port/, out.slice(-800));
    const { getClientVersion } = require('../server/services/clientVersion');
    const call = async (tok, method, url, body) => {
        const r = await fetch(`http://127.0.0.1:${PORT}${url}`, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Version': getClientVersion(), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
        return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const P = 't26_'; const hash = bcrypt.hashSync('pass123', 4);
    for (const [id, role] of [['s1', 'sales_manager'], ['asst', 'yordamchi'], ['rec', 'administrator'], ['rop', 'rop']])
        await pool.query(`INSERT INTO users (id,name,email,password_hash,role) VALUES ($1,$1,$1,$2,$3) ON CONFLICT (id) DO UPDATE SET role=EXCLUDED.role, password_hash=EXCLUDED.password_hash`, [P + id, hash, role]);
    await pool.query(`DELETE FROM user_sales_manager_links WHERE user_id = $1`, [P + 's1']);
    await pool.query(`INSERT INTO user_sales_manager_links (user_id, manager_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [P + 's1', 'm' + P]);
    await pool.query(`DELETE FROM twosix_certs WHERE cert_no LIKE '${P}%'`);
    await pool.query(`DELETE FROM book_cash WHERE student_id LIKE '${P}%'`); await pool.query(`DELETE FROM book_orders WHERE student_id LIKE '${P}%'`);
    await pool.query(`DELETE FROM leads WHERE id LIKE 'l${P}%'`);
    // Import yozgan shakldagi lid (extra.program/twoSixStatus)
    await pool.query(`INSERT INTO leads (id,name,phone,manager_id,language,status,extra_data) VALUES ($1,'Sinov 2+6','+998901234567',$2,'english','boglanishga-urinilmoqda',$3)`,
        ['l' + P + 'a', 'm' + P, JSON.stringify({ program: '2+6', twoSixStatus: "Ro'yxatdan o'tish kk" })]);
    const login = async id => (await call(null, 'POST', '/api/auth/login', { email: id, password: id === 'admin' ? 'admin123' : 'pass123' })).body.token;
    const admin = await login('admin'); const [s1, asst, rec] = await Promise.all(['s1', 'asst', 'rec'].map(x => login(P + x)));
    const leadId = 'l' + P + 'a';
    // Zaxira bo'sh — o'tkazib bo'lmaydi + yordamchilarga eslatma
    const stockBefore = (await call(admin, 'GET', '/api/twosix/certs')).body.stock;
    if (stockBefore === 0) {
        const empty = await call(s1, 'POST', `/api/twosix/lead/${leadId}/stage`, { stage: 'otdi' });
        assert.equal(empty.status, 409); assert.equal(empty.body.code, 'CERT_EMPTY');
        assert.ok((await call(asst, 'GET', '/api/twosix/certs')).body.alerts.length >= 1);
    }
    // Yordamchi sertifikat qo'shadi (daraja, ID, rasm — majburiy); menejer qo'sha olmaydi
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    assert.equal((await call(asst, 'POST', '/api/twosix/certs', { level: 'B2', certNo: P + '1' })).status, 400);
    assert.equal((await call(s1, 'POST', '/api/twosix/certs', { level: 'B2', certNo: P + '1', photo: png })).status, 403);
    const c1 = await call(asst, 'POST', '/api/twosix/certs', { level: 'B2', certNo: P + '1', photo: png });
    assert.equal(c1.status, 200);
    assert.equal((await call(asst, 'POST', '/api/twosix/certs', { level: 'B2', certNo: P + '1', photo: png })).status, 409);
    // Tanlovsiz — 400; tanlab — o'tadi, sertifikat ishlatiladi
    assert.equal((await call(s1, 'POST', `/api/twosix/lead/${leadId}/stage`, { stage: 'otdi' })).body.code, 'CERT_REQUIRED');
    const ok = await call(s1, 'POST', `/api/twosix/lead/${leadId}/stage`, { stage: 'otdi', certId: c1.body.id });
    assert.equal(ok.status, 200, JSON.stringify(ok.body));
    const { rows: [lr] } = await pool.query('SELECT status, extra_data FROM leads WHERE id=$1', [leadId]);
    assert.equal(lr.status, 'boglanishga-urinilmoqda', "lid statusi o'zgarmaydi");
    assert.equal(lr.extra_data.twoSixStatus, "Ro'yxatdan o'tish kk", "import maydoni o'zgarmaydi");
    assert.equal(lr.extra_data.twoSixStage, 'otdi'); assert.equal(lr.extra_data.twoSixCert.certNo, P + '1');
    assert.equal((await call(admin, 'DELETE', `/api/twosix/certs/${c1.body.id}`)).status, 409, "ishlatilgan sertifikat o'chmaydi");
    // To'lov qildi — qo'lda emas; qabulxona bosqich o'zgartira olmaydi
    assert.equal((await call(s1, 'POST', `/api/twosix/lead/${leadId}/stage`, { stage: 'tolov' })).status, 400);
    assert.equal((await call(rec, 'POST', `/api/twosix/lead/${leadId}/stage`, { stage: 'tasdiqlandi' })).status, 403);
    assert.equal((await call(s1, 'POST', `/api/twosix/lead/${leadId}/stage`, { stage: 'tasdiqlandi' })).status, 200);
    // Yordamchi test belgilaydi; menejer belgilay olmaydi
    assert.equal((await call(s1, 'POST', `/api/twosix/lead/${leadId}/test`, {})).status, 403);
    assert.equal((await call(asst, 'POST', `/api/twosix/lead/${leadId}/test`, { score: 18 })).status, 200);
    const d = await call(admin, 'GET', `/api/twosix/lead/${leadId}`);
    assert.equal(d.body.test.score, 18); assert.ok(d.body.history.some(h => /Tasdiqlandi/.test(h.text)));

    // O'quvchi + guruh: Face ID qo'lda faqat admin, sabab bilan
    const sid = P + 'stu'; const gid = P + 'grp';
    await pool.query(`DELETE FROM twosix_faceid WHERE student_id=$1`, [sid]);
    await pool.query(`INSERT INTO students (id,name,phone,extra_data) VALUES ($1,'Kitobxon','',$2) ON CONFLICT (id) DO NOTHING`, [sid, JSON.stringify({ leadRef: { id: leadId, lang: 'english' } })]);
    await pool.query(`INSERT INTO study_groups (id,data) VALUES ($1,$2) ON CONFLICT (id) DO NOTHING`, [gid, JSON.stringify({ name: 'T26', weekdays: [1, 3, 5], startDate: '2026-11-01' })]);
    await pool.query(`INSERT INTO study_group_members (id,group_id,student_id,status,start_date,data) VALUES ($1,$2,$3,'active','2026-11-02','{}') ON CONFLICT (id) DO NOTHING`, [P + 'mem', gid, sid]);
    assert.equal((await call(rec, 'POST', '/api/twosix/faceid/manual', { studentId: sid, date: '2026-11-02', reason: 'x' })).status, 403);
    assert.equal((await call(admin, 'POST', '/api/twosix/faceid/manual', { studentId: sid, date: '2026-11-02' })).status, 400);
    assert.equal((await call(admin, 'POST', '/api/twosix/faceid/manual', { studentId: sid, date: '2026-11-02', reason: 'Terminal ishlamadi' })).status, 200);
    const st = await call(admin, 'GET', '/api/twosix/faceid/stats?month=2026-11');
    assert.equal(st.status, 200); assert.equal(st.body.formula.legacyPrice, 612000);

    // Kitob puli: menejer oladi → topshiradi → qabulxona «Mos emas» → qayta → qabul (kassa+chek) → berildi
    const tk = await call(s1, 'POST', '/api/books/take', { studentId: sid, part: 'p1' });
    assert.equal(tk.status, 200, JSON.stringify(tk.body));
    assert.equal((await call(s1, 'POST', '/api/books/take', { studentId: sid, part: 'p1' })).status, 409);
    assert.equal((await call(rec, 'POST', `/api/books/${tk.body.id}/accept`)).status, 409, 'topshirilmagan pul qabul qilinmaydi');
    assert.equal((await call(s1, 'POST', '/api/books/handover', { ids: [tk.body.id] })).body.count, 1);
    assert.equal((await call(rec, 'POST', `/api/books/${tk.body.id}/reject`, {})).status, 400);
    assert.equal((await call(rec, 'POST', `/api/books/${tk.body.id}/reject`, { reason: 'Summa kam' })).status, 200);
    const back = (await call(s1, 'GET', '/api/books')).body.rows.find(r => r.orderId === tk.body.id);
    assert.equal(back.state, 'menejerda'); assert.equal(back.rejectReason, 'Summa kam');
    await call(s1, 'POST', '/api/books/handover', { ids: [tk.body.id] });
    assert.equal((await call(s1, 'POST', `/api/books/${tk.body.id}/accept`)).status, 403, 'menejer o\'zi qabul qilmaydi');
    const acc = await call(rec, 'POST', `/api/books/${tk.body.id}/accept`);
    assert.equal(acc.status, 200); assert.equal(acc.body.receipt.amount, 40000);
    const { rows: cash } = await pool.query('SELECT amount, receipt_hash FROM book_cash WHERE order_id=$1', [tk.body.id]);
    assert.equal(Number(cash[0].amount), 40000); assert.match(cash[0].receipt_hash, /^[a-f0-9]{64}$/);
    const { rows: led } = await pool.query(`SELECT 1 FROM study_ledger WHERE student_id=$1`, [sid]);
    assert.equal(led.length, 0, "kitob puli o'qish balansiga yozilmaydi");
    assert.equal((await call(rec, 'POST', `/api/books/${tk.body.id}/give`)).status, 200);
    const list = (await call(rec, 'GET', '/api/books?tab=given')).body.rows;
    assert.ok(list.some(r => r.orderId === tk.body.id && r.state === 'berildi'));
    // 3 kundan ortiq ushlab turish → ROP/admin eslatmasi
    const tk2 = await call(admin, 'POST', '/api/books/take', { studentId: sid, part: 'p2', managerId: 'm' + P });
    await pool.query(`UPDATE book_orders SET taken_at = now() - interval '4 days' WHERE id=$1`, [tk2.body.id]);
    assert.ok((await call(admin, 'GET', '/api/books/reminders')).body.items.some(i => i.id === tk2.body.id && i.days >= 4));
    assert.equal((await call(s1, 'GET', '/api/books/reminders')).status, 403);

    await pool.query(`DELETE FROM book_cash WHERE student_id=$1`, [sid]); await pool.query(`DELETE FROM book_orders WHERE student_id=$1`, [sid]);
    await pool.query(`DELETE FROM twosix_faceid WHERE student_id=$1`, [sid]);
    await pool.query(`DELETE FROM study_group_members WHERE id=$1`, [P + 'mem']); await pool.query(`DELETE FROM study_groups WHERE id=$1`, [gid]);
    await pool.query(`DELETE FROM students WHERE id=$1`, [sid]);
    await pool.query(`DELETE FROM twosix_certs WHERE cert_no LIKE '${P}%'`); await pool.query(`DELETE FROM leads WHERE id LIKE 'l${P}%'`);
});
