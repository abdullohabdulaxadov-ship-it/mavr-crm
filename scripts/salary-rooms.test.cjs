// 5-bosqich (maosh qoidalari, kechikish jarimasi) va 6-bosqich (xonalar, Telegram havola, muassasalar) sinovlari
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const R = require('../js/salaryRules');
const INST = require('../js/institutions');

test('belgilangan oyliklar va ustoz formulasi', () => {
    assert.deepEqual(R.FIXED, { rahbar: null, boshqaruvchi: null, qabulxona: 3000000, yordamchi: 1500000, tozalovchi: 1500000 });
    // Rahbar/boshqaruvchi summasi ommaviy js/salaryRules.js da yo'q — faqat serverda
    assert.doesNotMatch(require('fs').readFileSync(require('path').join(__dirname, '../js/salaryRules.js'), 'utf8'), /30000000|20000000|30[ _]000[ _]000|20[ _]000[ _]000/);
    assert.deepEqual({ ...require('../server/config/topPay') }, { rahbar: 30000000, boshqaruvchi: 20000000 });
    assert.equal(R.TEACHER_RATES.kozimxon, 150000); assert.equal(R.TEACHER_RATES.fotimaxon, 130000);
    assert.equal(R.TEACHER_RATES.ilyosbek, 100000); assert.equal(R.TEACHER_RATES.zilolaxon, 80000);
    assert.equal(R.TEACHER_RATES.mahmudxon, undefined);
    const t = R.teacherPay(150000, [{ monthLessons: 12, attended: 12 }, { monthLessons: 12, attended: 6 }, { monthLessons: 12, attended: 20 }]);
    assert.equal(t.total, 150000 + 75000 + 150000);
});

test('sotuv: fix, yangi o\'quvchi, qoldiq, ushlab qolish, top-bonus', () => {
    assert.equal(R.salesPay({ turnover: 6000000 }).fix, 1000000);
    assert.equal(R.salesPay({ turnover: 5999999 }).fix, 500000);
    const p = R.salesPay({ turnover: 7000000, newStudents: [{ share: 1 }, { share: 0.5 }, { share: 0 }], lateRemainders: [{ share: 0.5 }],
        retention: [{ programMonth: 2, faceLessons: 12, monthLessons: 12 }, { programMonth: 3, faceLessons: 6, monthLessons: 12 }, { programMonth: 5, faceLessons: 10, monthLessons: 12 }, { programMonth: 9, faceLessons: 12, monthLessons: 12 }], isTop: true });
    assert.equal(p.perStudent, 80000 + 40000 + 40000);
    assert.equal(p.retention, 50000 + 10000 + Math.round(20000 * 10 / 12)); // Face ID darslariga proporsional; 9-oy — yo'q
    assert.equal(R.salesPay({ turnover: 1, oldDebtCollected: 900000 }).total, 500000); // eski qarz — aylanmaga, pulga emas
    assert.equal(p.top, 1000000);
    assert.equal(R.topSeller([{ id: 'a', sales: 30, turnover: 9e6 }, { id: 'b', sales: 40, turnover: 8e6 }, { id: 'c', sales: 10, turnover: 20e6 }]), 'a');
    assert.equal(R.topSeller([{ id: 'a', sales: 29, turnover: 9e6 }]), null);
});

test('ROP qoidalari va kechikish jarimasi, to\'lov sanasi', () => {
    const s = R.ROP_PRESETS.sayyidislom, z = R.ROP_PRESETS.rizayev;
    // Sayyidislom: hamma darsga kelsa to'liq, aks holda 25 000 × kelgan / oydagi darslar
    assert.equal(R.ropPay(s, [{ monthLessons: 12, attended: 12 }, { monthLessons: 12, attended: 11 }]).total, 3600000 + 25000 + Math.round(25000 * 11 / 12));
    // Rizayev: 1-oydan; 3 tagacha qoldirish to'liq, 4-dan — proporsional
    assert.equal(R.ropPay(z, [{ programMonth: 1, monthLessons: 12, attended: 12 }, { programMonth: 2, monthLessons: 12, attended: 9 }, { programMonth: 2, monthLessons: 12, attended: 8 }]).total, 2000000 + 50000 + 50000 + Math.round(50000 * 8 / 12));
    // Oy o'rtasi: hali o'tmagan darslar qoldirilgan hisoblanmaydi
    assert.equal(R.ropPay(s, [{ monthLessons: 12, attended: 6, remaining: 6 }]).perStudent, 12500);
    assert.equal(R.teacherRateFor('Zilola Halimova'), 80000); assert.equal(R.teacherRateFor('Ilyosbek Mahmudov'), 100000);
    assert.ok(R.nameMatches('Nilufar Nematullayeva', 'nilufar NEʻMATULLAYEVA')); assert.ok(R.isExcluded('Mahmudxon Xabibullayev'));
    assert.equal(R.personKind('Javohir Nazarov'), 'yordamchi'); assert.equal(R.personKind('Nafisa opa'), 'tozalovchi');
    const late = R.latePenalties([{ start: '09:00', arrival: '09:05' }, { start: '09:00', arrival: '09:06' }, { start: '09:00', arrival: '09:30' }]);
    assert.deepEqual(late.map(d => d.amount), [0, 30000, 50000]);
    assert.equal(R.payDate('2026-12'), '2027-01-01');
});

test("2+6: faqat faollashish sanasidan keyingi darslar o'qituvchiga hisoblanadi", () => {
    const lessons = ['2026-12-01', '2026-12-03', '2026-12-05', '2026-12-08', '2026-12-10'];
    const came = new Set(lessons); // 5 darsga ham kelgan
    // Faollashish 3-darsdan oldin (2026-12-04) → 3 ta dars hisoblanadi
    const counted = R.twoSixLessons(lessons, '2026-12-04').filter(d => came.has(d));
    assert.equal(counted.length, 3);
    assert.equal(R.teacherPay(150000, [{ monthLessons: 5, attended: counted.length }]).total, 90000);
    // Faollashish kuni ham hisobga kiradi
    assert.equal(R.twoSixLessons(lessons, '2026-12-05').length, 3);
    // Sana yo'q — 0
    assert.equal(R.twoSixLessons(lessons, '').length, 0);
    assert.equal(R.TWOSIX_NO_DATE, '2+6 faollashish sanasi kiritilmagan');
});

test('muassasa turlari va sinf/kurs oralig\'i', () => {
    assert.deepEqual(INST.TYPES.map(t => t.label), ['Maktab', 'Litsey', 'Kollej', 'Texnikum', 'Universitet']);
    assert.equal(INST.grades('maktab').length, 11); assert.equal(INST.grades('texnikum').length, 3); assert.equal(INST.grades('universitet').length, 4);
    assert.ok(INST.validGrade('universitet', '4-kurs')); assert.ok(!INST.validGrade('kollej', '4-kurs'));
});

const DB = process.env.DATABASE_URL;
test('API: maosh hisobi, xonalar, Telegram havola majburiy, muassasalar', { skip: !DB && "DATABASE_URL yo'q" }, async t => {
    // studyGroups (db) modulini alohida jarayonda tekshiramiz — db.js taymerlari sinov jarayonini ushlab qolmasin
    const { execFileSync } = require('node:child_process');
    const out1 = execFileSync(process.execPath, ['-e', `
        const sg = require(${JSON.stringify(path.join(__dirname, '..', 'server', 'services', 'studyGroups'))});
        const settings = { courses: [{ id: 'c1', name: 'Ingliz' }], rooms: [{ id: 'room-1', name: '1-xona', capacity: 16 }] };
        const base = { name: 'T1', courseId: 'c1', teacherId: 't', days: 'toq', timeStart: '09:00', startDate: '2026-12-01', endDate: '2027-12-01' };
        const r = { slots: sg.LESSON_SLOTS, rooms: sg.V2_ROOM_NUMBERS };
        try { sg.normalizeGroupInput(base, settings); } catch (e) { r.noLink = e.message; }
        try { sg.normalizeGroupInput({ ...base, telegramLink: 'http://x.com' }, settings); } catch (e) { r.badLink = e.message; }
        r.ok = sg.normalizeGroupInput({ ...base, telegramLink: 'https://t.me/+AbCd123' }, settings).telegramLink;
        console.log(JSON.stringify(r)); process.exit(0);`], { env: process.env }).toString().trim().split('\n').pop();
    const g = JSON.parse(out1);
    assert.deepEqual(g.slots, ['09:00', '10:30', '14:00', '15:30', '17:00']);
    assert.deepEqual(g.rooms, [1, 2, 4, 5, 7, 8, 9, 10, 16]);
    assert.match(g.noLink, /Telegram/); assert.match(g.badLink, /t\.me/); assert.equal(g.ok, 'https://t.me/+AbCd123');

    const PORT = 3700 + Math.floor(Math.random() * 90);
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], { env: { ...process.env, PORT: String(PORT), TELEGRAM_BOT_TOKEN: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = ''; srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { out += d; });
    t.after(() => srv.kill());
    for (let i = 0; i < 100 && !/server: port/.test(out); i++) await new Promise(r => setTimeout(r, 200));
    const { getClientVersion } = require('../server/services/clientVersion');
    const call = async (tok, method, url, body) => {
        const r = await fetch(`http://127.0.0.1:${PORT}${url}`, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Version': getClientVersion(), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
        return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const admin = (await call(null, 'POST', '/api/auth/login', { email: 'admin', password: 'admin123' })).body.token;
    const s = await call(admin, 'GET', '/api/v2/salary?month=2026-12');
    assert.equal(s.status, 200); assert.equal(s.body.payDate, '2027-01-01');
    assert.ok(Array.isArray(s.body.rows));
    const rooms = await call(admin, 'GET', '/api/v2/rooms');
    assert.equal(rooms.status, 200);
    for (const n of [1, 2, 4, 5, 7, 8, 9, 10, 16]) assert.ok(rooms.body.rooms.some(r => r.id === `room-${n}`), 'xona ' + n);
    const name = 'Sinov texnikum ' + Date.now();
    assert.equal((await call(admin, 'POST', '/api/v2/institutions', { type: 'maktab', name })).status, 400);
    assert.equal((await call(admin, 'POST', '/api/v2/institutions', { type: 'texnikum', name })).status, 200);
    assert.equal((await call(admin, 'POST', '/api/v2/institutions', { type: 'texnikum', name })).status, 409);
    const li = await call(admin, 'GET', '/api/v2/institutions');
    assert.ok(li.body.items.some(i => i.name === name)); assert.equal(li.body.types.length, 5);
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: DB, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    await pool.query('DELETE FROM institutions WHERE name = $1', [name]); await pool.end();
});

test('ROP presetlari: ism bo\'yicha idempotent seed, admin qoidasi saqlanadi', async () => {
    const { migrateRopPresets } = require('../server/services/ropPresets');
    let store = { eRop2: { fix: 1, perStudent: 2, fromMonth: 1, maxMissed: 0 } };
    const emps = [{ id: 'eDir', name: 'Abdulloh' }, { id: 'eRop1', name: 'Sayyidislom Faxriddinov' }, { id: 'eRop2', name: 'Abdulloh Rizayev' }];
    const pool = { query: async (sql, args) => {
        if (/FROM hr_employees/.test(sql)) return { rows: emps };
        if (/SELECT data FROM json_data/.test(sql)) return { rows: [{ data: JSON.parse(JSON.stringify(store)) }] };
        if (/INSERT INTO json_data/.test(sql)) { store = JSON.parse(args[0]); return { rows: [] }; }
        return { rows: [] };
    } };
    assert.equal(await migrateRopPresets(pool), 1);
    assert.deepEqual(store.eRop1, { fix: 3600000, perStudent: 25000, fromMonth: 1, maxMissed: 0, preset: true });
    assert.equal(store.eRop2.fix, 1); assert.equal(store.eDir, undefined);
    assert.equal(await migrateRopPresets(pool), 0);
});
