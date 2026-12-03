// 7-bosqich sinovlari: jarima qoidalari, Jarimalarim + e'tiroz, avto jarimani bekor qilish huquqi, xodim kartochkasi,
// maxfiy ma'lumot jurnali, 2+6 platforma Face ID (qo'lda / import / servis kaliti), Telegram havolalari, guruh tahriri.
'use strict';
const DB = process.env.DATABASE_URL;
// db moduli DATABASE_URL siz to'xtaydi — birlik sinovlari uchun soxta manzil (ulanish ochilmaydi)
if (!DB) process.env.DATABASE_URL = 'postgres://sinov@127.0.0.1:1/sinov';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn, execFileSync } = require('node:child_process');

test('CRM vaqti: kompyuter/telefon, ma\'lumot yo\'q bo\'lsa null; maskalash', () => {
    const hr = require('../server/services/hrV2');
    assert.equal(hr.crmTime([]), null);
    const now = new Date();
    const at = m => new Date(now.getTime() - m * 60000).toISOString();
    const t = hr.crmTime([{ created_at: at(60), last_seen: at(0), user_agent: 'Mozilla (Windows NT 10.0) Chrome' }, { created_at: at(30), last_seen: at(0), user_agent: 'iPhone Safari' }], now);
    assert.ok(t.today.desktop >= 59 && t.today.mobile >= 29);
    assert.equal(t.days.length, 7);
    assert.equal(hr.mask('card', '8600123412345678'), '8600 •••• •••• 5678');
    assert.equal(hr.mask('passport', 'AB1234567'), 'AB •••••••');
    assert.equal(hr.mask('card', ''), null);
});

test('2+6 platforma: jadvalni o\'qish va ism bo\'yicha moslash', () => {
    const ts = require('../server/services/twoSix');
    const rows = ts.parseRows('Ism;Sana\nHaydarov Nasibillo, 01.12.2026\nNasibillo Haydarov\t2026-12-02\nNomaʼlum Odam, 03.12.2026\nsanasiz qator');
    assert.equal(rows.length, 4);
    const { ok, unmatched } = ts.matchRows(rows, [{ studentId: 's1', name: "Haydarov Nasibillo" }]);
    assert.deepEqual(ok.map(x => x.date), ['2026-12-01', '2026-12-02']);
    assert.equal(unmatched.length, 2);
    assert.equal(ts.parseDay('31.02.2026'), null);
});

test('bot: 10 daqiqa oldin eslatma matni', () => {
    const b = require('../server/services/botScheduler');
    assert.match(b.preWorkText(10, '09:00'), /10 daqiqadan keyin ish boshlanadi/);
    const s = require('../server/services/botSettings').normalizeBotSettings({});
    assert.equal(s.enabled, false); assert.equal(s.penalties.lateEnabled, false);
    assert.equal(s.notify.preWorkReminder, true); assert.equal(s.preWorkReminderMinutes, 10);
});

test('API: qoidalar, e\'tiroz, bekor qilish huquqi, kartochka, maxfiy ma\'lumot, platforma, Telegram', { skip: !DB && "DATABASE_URL yo'q" }, async t => {
    const KEY = 'sinov-kaliti-0123456789';
    const PORT = 3800 + Math.floor(Math.random() * 90);
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: String(PORT), TELEGRAM_BOT_TOKEN: '', TWOSIX_IMPORT_KEY: KEY }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { out += d; });
    t.after(() => srv.kill());
    for (let i = 0; i < 100 && !/server: port/.test(out); i++) await new Promise(r => setTimeout(r, 200));
    const { getClientVersion } = require('../server/services/clientVersion');
    const call = async (tok, method, url, body, extra = {}) => {
        const r = await fetch(`http://127.0.0.1:${PORT}${url}`, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Version': getClientVersion(), ...(tok ? { Authorization: 'Bearer ' + tok } : {}), ...extra }, body: body ? JSON.stringify(body) : undefined });
        return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const login = async (u, p) => (await call(null, 'POST', '/api/auth/login', { email: u, password: p })).body.token;
    const admin = await login('admin', 'admin123');
    const sotuv = await login('u_sotuv1', 'pass123');
    const rop = await login('u_rop1', 'pass123');
    const hrTok = await login('u_hr1', 'pass123');
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: DB, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    t.after(async () => { await pool.query("DELETE FROM penalty_rules WHERE title LIKE 'Sinov qoida%'").catch(() => {}); await pool.end(); });

    // Qoidalar: kechikish 30 000 / 50 000, avto; yangi qoida faqat HR/admin
    const rules = await call(sotuv, 'GET', '/api/v2/penalty-rules');
    assert.equal(rules.status, 200);
    assert.deepEqual(rules.body.rules.filter(r => r.kind === 'late').map(r => [r.amount, r.mode]), [[30000, 'auto'], [50000, 'auto']]);
    assert.equal((await call(sotuv, 'POST', '/api/v2/penalty-rules', { title: 'X', when: 'Y', firstAmount: 1000 })).status, 403);
    const title = 'Sinov qoida ' + Date.now();
    assert.equal((await call(hrTok, 'POST', '/api/v2/penalty-rules', { title, when: 'hisobot kech', roles: ['sotuv'], firstAmount: 20000, nextAmount: 40000, mode: 'manual', effectiveFrom: '2026-12-10' })).status, 200);
    assert.equal((await call(admin, 'POST', '/api/v2/penalty-rules', { title: '', when: 'x', firstAmount: 1 })).status, 400);

    // Xodim: o'z jarimasi, e'tiroz, HR qarori (qabul → jarima bekor + tarix)
    const emp = (await pool.query("SELECT id FROM hr_employees WHERE login = 'u_sotuv1'")).rows[0];
    assert.ok(emp, 'u_sotuv1 HR xodimiga biriktirilgan bo\'lishi kerak (seed)');
    const day = '2026-12-01';
    await pool.query("DELETE FROM staff_penalties WHERE employee_id = $1 AND date = $2", [emp.id, day]);
    const { rows: [pen] } = await pool.query(`INSERT INTO staff_penalties (employee_id,date,salary_effective_date,kind,amount,minutes,reason,source,created_by)
        VALUES ($1,$2,$2,'late',30000,12,'Kechikish','bot','Tizim') RETURNING id`, [emp.id, day]);
    const my = await call(sotuv, 'GET', '/api/v2/my-penalties?month=2026-12');
    assert.equal(my.status, 200);
    assert.ok(my.body.penalties.some(p => p.id === String(pen.id)));
    assert.ok(my.body.rules.some(r => r.title === title), 'sotuvga tegishli qoida ko\'rinadi');
    assert.equal((await call(rop, 'POST', `/api/v2/penalties/${pen.id}/dispute`, { text: 'boshqa odamniki' })).status, 404); // boshqaning jarimasi ko'rinmaydi
    assert.equal((await call(sotuv, 'POST', `/api/v2/penalties/${pen.id}/dispute`, { text: 'Uydan ishlagandim, ruxsat bor edi' })).status, 200);
    assert.equal((await call(sotuv, 'POST', `/api/v2/penalties/${pen.id}/dispute`, { text: 'yana bir marta' })).status, 409);
    // Avto jarimani ROP bekor qila olmaydi
    assert.equal((await call(rop, 'POST', `/api/penalties/${pen.id}/cancel`, { reason: 'x' })).status, 403);
    assert.equal((await call(sotuv, 'GET', '/api/v2/penalty-disputes')).status, 403);
    const ds = await call(hrTok, 'GET', '/api/v2/penalty-disputes');
    const dispute = ds.body.items.find(x => x.penaltyId === String(pen.id));
    assert.ok(dispute);
    assert.equal((await call(hrTok, 'POST', `/api/v2/penalty-disputes/${dispute.id}/decide`, { decision: 'accept' })).status, 400);
    assert.equal((await call(hrTok, 'POST', `/api/v2/penalty-disputes/${dispute.id}/decide`, { decision: 'accept', note: 'ruxsat tasdiqlandi' })).status, 200);
    assert.equal((await pool.query('SELECT status FROM staff_penalties WHERE id = $1', [pen.id])).rows[0].status, 'cancelled');
    const hist = await call(sotuv, 'GET', `/api/v2/penalties/${pen.id}/history`);
    assert.deepEqual(hist.body.items.map(x => x.action), ['created', 'dispute', 'dispute-accepted', 'cancelled']);

    // Uydan ishlash (tasdiqlangan ruxsat) — kechikish yozilmaydi
    const penalties = require('../server/services/penalties');
    await require('../server/services/leaveRequests').ensureLeaveTable();
    await pool.query("DELETE FROM leave_requests WHERE employee_id = $1 AND reason = 'sinov-uydan'", [emp.id]);
    await pool.query(`INSERT INTO leave_requests (employee_id, employee_name, kind, date_from, date_to, days, reason, status, source, created_by)
        VALUES ($1,'x','uydan','2026-11-20','2026-11-20',1,'sinov-uydan','approved','crm','sinov')`, [emp.id]);
    assert.equal(await penalties.isExcusedDay(emp.id, '2026-11-20'), true);
    assert.equal(await penalties.isExcusedDay(emp.id, '2026-11-21'), false);
    await pool.query("DELETE FROM leave_requests WHERE employee_id = $1 AND reason = 'sinov-uydan'", [emp.id]);

    // Xodim kartochkasi: HR/admin; maxfiy ma'lumot — faqat admin, har ochish jurnalga
    assert.equal((await call(sotuv, 'GET', `/api/v2/hr/staff/${emp.id}`)).status, 403);
    const prof = await call(hrTok, 'GET', `/api/v2/hr/staff/${emp.id}`);
    assert.equal(prof.status, 200);
    assert.equal(prof.body.can.reveal, false); assert.equal(prof.body.can.manualFace, false);
    assert.ok(!JSON.stringify(prof.body.sensitive).match(/\d{8}/), 'to\'liq raqam ochiq kelmaydi');
    assert.equal((await call(hrTok, 'POST', `/api/v2/hr/staff/${emp.id}/reveal`, { field: 'card' })).status, 403);
    const before = (await pool.query('SELECT count(*)::int n FROM staff_sensitive_reveals WHERE employee_id = $1', [emp.id])).rows[0].n;
    const rv = await call(admin, 'POST', `/api/v2/hr/staff/${emp.id}/reveal`, { field: 'passport' });
    assert.equal(rv.status, 200);
    assert.equal((await pool.query('SELECT count(*)::int n FROM staff_sensitive_reveals WHERE employee_id = $1', [emp.id])).rows[0].n, before + 1);
    assert.equal((await call(admin, 'GET', `/api/v2/hr/staff/${emp.id}`)).body.can.reveal, true);
    // Qo'lda Face ID — faqat admin
    assert.equal((await call(hrTok, 'POST', '/api/face-attendance/manual', { employeeId: emp.id, date: day, time: '09:00', kind: 'in', note: 'x' })).status, 403);

    // 2+6 platforma: servis kaliti, idempotent import
    assert.equal((await call(null, 'POST', '/api/twosix/faceid/import', { rows: [] }, { 'X-Service-Key': 'notogri' })).status, 401);
    const imp = await call(null, 'POST', '/api/twosix/faceid/import', { rows: [{ name: 'Bunday ism yoq', date: '2026-12-01' }] }, { 'X-Service-Key': KEY });
    assert.equal(imp.status, 200); assert.equal(imp.body.unmatched.length, 1);
    assert.equal((await call(rop, 'POST', '/api/twosix/faceid/platform', { studentId: 'x', dates: ['2026-12-01'] })).status, 403);
    const fs = await call(sotuv, 'GET', '/api/twosix/faceid/students');
    assert.equal(fs.status, 200);
    if (fs.body.items[0]) {
        const sid = fs.body.items[0].studentId;
        await pool.query("DELETE FROM twosix_faceid WHERE student_id = $1 AND date = '2026-12-02'", [sid]);
        const a = await call(sotuv, 'POST', '/api/twosix/faceid/platform', { studentId: sid, dates: ['02.12.2026'] });
        assert.equal(a.body.added, 1);
        const b = await call(null, 'POST', '/api/twosix/faceid/import', { rows: [{ studentId: sid, date: '2026-12-02' }] }, { 'X-Service-Key': KEY });
        assert.equal(b.body.added, 0); assert.equal(b.body.existed, 1);
        const marks = await call(admin, 'GET', `/api/twosix/faceid/marks/${sid}?month=2026-12`);
        const m = marks.body.items.find(x => x.date === '2026-12-02');
        assert.equal(m.source, 'platform'); assert.ok(m.actor);
        await pool.query("DELETE FROM twosix_faceid WHERE student_id = $1 AND date = '2026-12-02'", [sid]);
    }

    // Telegram havolalari: «A-1» ham mos, faqat bo'shlarga, qayta ishga tushirish — 0
    const r = JSON.parse(execFileSync(process.execPath, ['-e', `
        const sg = require(${JSON.stringify(path.join(__dirname, '..', 'server', 'services', 'studyGroups'))});
        const { pool } = require(${JSON.stringify(path.join(__dirname, '..', 'server', 'db'))});
        (async () => {
            const id = 'g_tgsinov_' + Date.now();
            await pool.query("INSERT INTO study_groups (id, data) VALUES ($1, $2)", [id, JSON.stringify({ name: 'Z-9' })]);
            const keys = ['A1','A-1','a 1','A–10','A10','PMT-1'].map(sg.telegramNameKey);
            const first = await sg.setTelegramLinksReport({ Z9: 'https://t.me/+Sinov123' }, pool);
            const again = await sg.setTelegramLinksReport({ Z9: 'https://t.me/+Boshqa456' }, pool);
            const link = (await pool.query("SELECT data->>'telegramLink' AS l FROM study_groups WHERE id = $1", [id])).rows[0].l;
            await pool.query('DELETE FROM study_groups WHERE id = $1', [id]);
            const settings = { courses: [{ id: 'c1', name: 'I' }], rooms: [] };
            const base = { name: 'T1', courseId: 'c1', teacherId: 't', days: 'toq', timeStart: '09:00', startDate: '2026-12-01', endDate: '2027-03-01' };
            let newErr = ''; try { sg.normalizeGroupInput(base, settings); } catch (e) { newErr = e.message; }
            const edit = sg.normalizeGroupInput(base, settings, { requireLink: false }).telegramLink;
            console.log(JSON.stringify({ keys, first: first.updated.length, again: again.updated.length, skipped: again.skipped.length, link, newErr, edit }));
            process.exit(0);
        })().catch(e => { console.error(e); process.exit(1); });`], { env: process.env }).toString().trim().split('\n').pop());
    assert.deepEqual(r.keys, ['A1', 'A1', 'A1', 'A10', 'A10', 'PMT1']);
    assert.equal(r.first, 1); assert.equal(r.again, 0); assert.equal(r.skipped, 1); assert.equal(r.link, 'https://t.me/+Sinov123');
    assert.match(r.newErr, /Telegram/); assert.equal(r.edit, '');
    const LINKS = require('./telegram-links.cjs').LINKS;
    assert.equal(Object.keys(LINKS).length, 11); assert.equal(LINKS.A11, 'https://t.me/+5s69MkyY3pQ2ZGUy');
});

// db.js modul darajasida setInterval ochadi — sinovlar tugagach jarayonni yopamiz
test.after(() => { setTimeout(() => process.exit(process.exitCode || 0), 300); });
