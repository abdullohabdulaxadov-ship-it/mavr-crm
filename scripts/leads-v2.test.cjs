// Lidlar V2 va rol menyulari: birlik sinovlari (bazasiz) + API sinovlari (DATABASE_URL bo'lsa).
// Ishga tushirish: npm test   (API qismi uchun: DATABASE_URL=... DATABASE_SSL=false npm test)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');
const STAGES = require('../js/leadStagesV2');
const MENU = require('../js/roleMenu');

// ── Birlik sinovlari ────────────────────────────────────────────────────────
test('eski bosqichlar yangi to\'rttaga map qilinadi', () => {
    const cases = {
        'new': 'yangi', 'yangi-lidlar': 'yangi', '': 'yangi', 'nomalum': 'yangi',
        'boglanishga-urinilmoqda': 'urinilmoqda', 'malumot-berildi': 'urinilmoqda', 'boglanildi': 'urinilmoqda',
        'level-testga-yozildi': 'tashrif', 'kelmadi': 'tashrif', 'test-topshirdi': 'tashrif', 'sinov-darsida': 'tashrif',
        'qaror-jarayonida': 'tashrif', 'tolov-kutilyapti': 'tashrif', 'testga-yozildi': 'tashrif',
        'muvaffaqiyatsiz-sotuv': 'bekor', 'sifatsiz-lidlar': 'bekor',
        'tolov-jarayonida': 'aylandi', 'tolov-yopildi': 'aylandi',
    };
    for (const [status, stage] of Object.entries(cases)) assert.equal(STAGES.stageOf({ status }), stage, status);
    assert.equal(STAGES.stageOf({ status: 'yangi-lidlar', activeStudentId: 's1' }), 'aylandi');
});

test('bosqich → saqlash statusi va Bekor sababi', () => {
    assert.equal(STAGES.statusForStage('tashrif', 'english'), 'level-testga-yozildi');
    assert.equal(STAGES.statusForStage('tashrif', 'pmt'), 'testga-yozildi');
    assert.equal(STAGES.statusForStage('bekor', 'english', 'Sifatsiz lid'), 'sifatsiz-lidlar');
    assert.equal(STAGES.statusForStage('bekor', 'english', 'Qimmat'), 'muvaffaqiyatsiz-sotuv');
    assert.equal(STAGES.cancelReasonOf({ status: 'sifatsiz-lidlar' }), 'Sifatsiz lid');
    assert.equal(STAGES.cancelReasonOf({ failedSaleReason: { label: 'Qimmat' } }), 'Qimmat');
    assert.equal(STAGES.cancelReasonOf({ comments: [{ type: 'failed-sale', text: 'Muvaffaqiyatsiz sotuv: Uzoq' }] }), 'Uzoq');
    assert.ok(STAGES.DEFAULT_CANCEL_REASONS.includes('Sifatsiz lid'));
    // Barcha 9 yo'nalish (server/db.js LEAD_LANGUAGES), PMT ham
    assert.deepEqual(STAGES.COURSES.map(c => c.label), ['Hammasi', 'Ingliz tili', 'PMT', 'Rus tili', 'Nemis tili', 'Koreys tili', 'Matematika', 'Ona tili', 'Vazifaga yordam', 'Dasturlash']);
    assert.deepEqual(STAGES.COURSES.slice(1).map(c => c.id).sort(), ['english', 'german', 'homework', 'korean', 'math', 'native', 'pmt', 'programming', 'russian']);
    assert.equal(STAGES.DEFAULT_COURSE, 'english');
});

test('Kanban ustunlari — eski CRM bosqichlari (har kurs o\'z tartibida), noma\'lum status «Boshqa»da', () => {
    const ids = c => STAGES.statusColumns(c).map(x => x.id);
    assert.deepEqual(ids('english'), ['yangi-lidlar', 'boglanishga-urinilmoqda', 'malumot-berildi', 'level-testga-yozildi', 'kelmadi', 'test-topshirdi',
        'yonalish-tanlandi', 'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi', 'tolov-jarayonida', 'tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar', 'boshqa']);
    assert.deepEqual(ids('pmt'), ['yangi-lidlar', 'boglanishga-urinilmoqda', 'boglanildi', 'testga-yozildi', 'testga-kelmadi', 'test-topshirdi',
        'sinov-darsida', 'qaror-jarayonida', 'keyin-oqimoqchi', 'tolov-kutilyapti', 'tolov-jarayonida', 'tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar', 'boshqa']);
    assert.deepEqual(ids('russian'), ids('english'));
    // Hammasi: barcha statuslar
    for (const id of [...ids('english'), ...ids('pmt')]) assert.ok(ids('').includes(id), id);
    assert.equal(STAGES.statusColumnOf('kelmadi', 'english'), 'kelmadi');
    assert.equal(STAGES.statusColumnOf('kelmadi', 'pmt'), 'boshqa', "PMT voronkasida yo'q status yashirinmaydi");
    assert.equal(STAGES.statusColumnOf('new', 'english'), 'yangi-lidlar');
    assert.equal(STAGES.statusColumnOf(null, 'pmt'), 'yangi-lidlar');
    assert.equal(STAGES.statusColumnOf('eski-qiymat', ''), 'boshqa');
    // Har bir status yorlig'i bor
    for (const id of ids('')) if (id !== 'boshqa') assert.ok(STAGES.STATUS_LABELS[id], id);
});

const labels = key => MENU.MENUS[key].flatMap(([, ids]) => ids).map(id => MENU.ITEMS[id].label);
const tabs = key => MENU.salesTabsFor(key).map(id => MENU.ITEMS[id].label);
test("menyular kanvas (D-B1, D-R1…R8) va topshiriq bo'yicha", () => {
    // Sotuv sahifasi tablari (topshiriq): Qarzdorlar, Skriptlar, Bonuslar yo'q
    assert.deepEqual(tabs('sotuv'), ['Lidlar', 'Statistika', 'Reyting', 'Kitoblar', 'Muassasalar', 'Sotuv rejasi']);
    for (const banned of ['Qarzdorlar', 'Skriptlar', 'Bonuslar']) assert.ok(!MENU.itemsFor('sotuv').map(id => MENU.ITEMS[id].label).includes(banned));
    // Yon menyu — kanvas bilan aynan
    assert.deepEqual(labels('admin'), ['Bosh sahifa', 'Sotuv', 'Marketing', 'Guruhlar', "O'quvchilar", 'Dars jadvali', 'Akademik', 'Moliya', 'HR', 'Analitika', 'Mobil ilova']);
    assert.deepEqual(labels('sotuv'), ['Bugun', 'Lidlarim', 'Jadval', 'Tashrif', 'Reyting', 'Mening kabinetim']);
    assert.deepEqual(labels('qabulxona'), ['Bugun', 'Kassa', 'Kitoblar', 'Lidlar (koʻrish)', 'Guruhlar', "O'quvchilar", 'Dars jadvali', 'Davomat', 'Mening kabinetim']);
    assert.deepEqual(labels('boshqaruvchi'), ['Bugun', 'Kassa', 'Kommunal', 'Xodimlar', 'Dars jadvali', 'Mening kabinetim']);
    assert.deepEqual(labels('tozalovchi'), ['Bugun', 'Mening kabinetim']);
});

test('Sozlamalar faqat admin; har rol uchun pastki panel', () => {
    for (const key of Object.keys(MENU.ROLES)) {
        assert.equal(MENU.desktopTabsFor(key).has('settings'), key === 'admin', key);
        assert.ok(MENU.JAMOA_TABS[key], key);
        assert.equal(MENU.JAMOA_TABS[key].at(-1)[0], key === 'tozalovchi' ? 'Kabinet' : key === 'sotuv' ? 'Profil' : "Ko'proq"); // J2-CleanerHome: Bugun · Kabinet; sotuv — v3 (N3-*)
    }
    const bar = key => MENU.JAMOA_TABS[key].map(t => t[0]).join('·');
    assert.equal(bar('sotuv'), 'Asosiy·Sotuv·Jadval·Tashrif·Reyting·Profil');
    assert.equal(bar('rop'), "Asosiy·Lidlar·Jamoa·Kabinet·Ko'proq");
    assert.equal(bar('yordamchi'), "Bugun·Bronlar·Sertifikat·Kabinet·Ko'proq");
    assert.equal(bar('qabulxona'), "Bugun·Davomat·Kitob puli·Kassa·Ko'proq");
    assert.equal(bar('ustoz'), "Bugun·Davomat·Guruhlar·Kabinet·Ko'proq");
    assert.equal(bar('boshqaruvchi'), "Bugun·Kassa·Kommunal·Kabinet·Ko'proq");
    assert.equal(bar('hr'), "Asosiy·Xodimlar·Davomat·Vakansiya·Ko'proq");
    assert.equal(bar('admin'), "Asosiy·Sotuv·Moliya·HR·Ko'proq");
});

test('ruxsatlar matritsasi (D-Z3)', () => {
    assert.equal(MENU.can('rop', 'leads.view'), 'jamoa');
    assert.equal(MENU.can('sotuv', 'leads.stage'), 'ozi');
    assert.equal(MENU.can('qabulxona', 'leads.stage'), false);
    assert.equal(MENU.can('boshqaruvchi', 'settings'), false);
    assert.equal(MENU.can('admin', 'leads.delete'), true);
    assert.equal(MENU.can('rop', 'leads.delete'), false);
    assert.equal(MENU.roleKeyOf({ role: 'admin', realRole: 'administrator' }), 'qabulxona');
    // Abdulloh qarori: Boshqaruvchi — admin huquqlari bilan (roleMenu.js → BOSHQARUVCHI_AS)
    assert.equal(MENU.BOSHQARUVCHI_AS, 'admin');
    assert.equal(MENU.roleKeyOf({ role: 'admin', realRole: 'boshqaruvchi' }), 'admin');
    assert.equal(MENU.roleKeyOf({ role: 'tozalovchi' }), 'tozalovchi');
});

// ── API sinovlari (haqiqiy Postgres) ─────────────────────────────────────────
const DB = process.env.DATABASE_URL;
test('API: doska, bosqich, voronka, ruxsatlar', { skip: !DB && 'DATABASE_URL yo\'q' }, async t => {
    const { Pool } = require('pg');
    const bcrypt = require('bcryptjs');
    const pool = new Pool({ connectionString: DB, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    const PORT = 3900 + Math.floor(Math.random() * 90);
    const srv = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'index.js')], {
        env: { ...process.env, PORT: String(PORT), TELEGRAM_BOT_TOKEN: '' }, stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    srv.stdout.on('data', d => { out += d; }); srv.stderr.on('data', d => { out += d; });
    t.after(async () => { srv.kill(); await pool.end(); });
    for (let i = 0; i < 100 && !/server: port/.test(out); i++) await new Promise(r => setTimeout(r, 200));
    assert.match(out, /server: port/, out.slice(-800));

    const { getClientVersion } = require('../server/services/clientVersion');
    const base = `http://127.0.0.1:${PORT}`;
    const call = async (tok, method, url, body) => {
        const r = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Client-Version': getClientVersion(), ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: body ? JSON.stringify(body) : undefined });
        return { status: r.status, body: await r.json().catch(() => ({})) };
    };
    const P = 't2v_';
    const hash = bcrypt.hashSync('pass123', 4);
    const mkUser = async (id, role) => pool.query(`INSERT INTO users (id,name,email,password_hash,role) VALUES ($1,$1,$1,$2,$3)
        ON CONFLICT (id) DO UPDATE SET role=EXCLUDED.role, password_hash=EXCLUDED.password_hash`, [P + id, hash, role]);
    await pool.query(`DELETE FROM leads WHERE id LIKE 'l${P}%'`);
    for (const [id, role] of [['rop1', 'rop'], ['rop2', 'rop'], ['s1', 'sales_manager'], ['s2', 'sales_manager'], ['rec', 'administrator'], ['bosh', 'boshqaruvchi'], ['clean', 'tozalovchi']]) await mkUser(id, role);
    for (const id of ['rop1', 'rop2']) await pool.query(`INSERT INTO hr_employees (id,name,role,login) VALUES ($1,$1,'rop',$2) ON CONFLICT (id) DO UPDATE SET login=EXCLUDED.login`, ['e' + P + id, P + id]);
    await pool.query(`DELETE FROM user_sales_manager_links WHERE user_id LIKE '${P}%'`);
    await pool.query(`INSERT INTO user_sales_manager_links (user_id, manager_id) VALUES ($1,'m${P}1'),($2,'m${P}2')`, [P + 's1', P + 's2']);
    const login = async id => (await call(null, 'POST', '/api/auth/login', { email: P + id, password: 'pass123' })).body.token;
    const admin = (await call(null, 'POST', '/api/auth/login', { email: 'admin', password: 'admin123' })).body.token;
    assert.ok(admin, 'admin login');
    const [rop1, rop2, s1, rec, bosh, clean] = await Promise.all(['rop1', 'rop2', 's1', 'rec', 'bosh', 'clean'].map(login));

    // Eski bosqichdagi lidlar (to'g'ridan-to'g'ri SQL — eski ma'lumot kabi)
    const legacy = [['a', 'm1', 'malumot-berildi'], ['b', 'm1', 'sinov-darsida'], ['c', 'm2', 'sifatsiz-lidlar'], ['d', 'm2', 'yangi-lidlar'], ['e', 'm1', 'tolov-yopildi']];
    for (const [k, m, st] of legacy) {
        await pool.query(`INSERT INTO leads (id,name,phone,manager_id,language,status,comments) VALUES ($1,$2,'+998901112233',$3,'english',$4,$5)`,
            ['l' + P + k, 'Lid ' + k, `m${P}${m.slice(1)}`, st, JSON.stringify([{ text: 'izoh ' + k }])]);
    }
    const { rows } = await pool.query(`SELECT id, status, stage, cancel_reason FROM leads WHERE id LIKE 'l${P}%' ORDER BY id`);
    assert.deepEqual(rows.map(r => r.stage), ['urinilmoqda', 'tashrif', 'bekor', 'yangi', 'aylandi']);
    assert.equal(rows[2].cancel_reason, 'Sifatsiz lid');
    assert.equal(rows[0].status, 'malumot-berildi', "eski status o'zgarmaydi");

    // Doska: admin barcha, sotuv faqat o'zi
    const b = await call(admin, 'GET', '/api/leads/board?course=english&q=Lid');
    assert.equal(b.status, 200);
    const col = id => b.body.columns.find(c => c.id === id);
    assert.ok(col('urinilmoqda').items.some(i => i.id === 'l' + P + 'a' && i.lastComment === 'izoh a'));
    const sb = await call(s1, 'GET', '/api/leads/board?course=english&q=Lid');
    assert.ok(sb.body.columns.every(c => c.items.every(i => i.managerId === `m${P}1`)));

    // Jamoalar: rop1 → m1, rop2 → m2; ROPlar bir-birining lidini ko'rmaydi
    assert.equal((await call(rop1, 'PUT', '/api/leads/teams', { teams: {} })).status, 403);
    const tm = await call(admin, 'PUT', '/api/leads/teams', { teams: { ['e' + P + 'rop1']: [`m${P}1`], ['e' + P + 'rop2']: [`m${P}2`] } });
    assert.equal(tm.status, 200);
    const r1 = await call(rop1, 'GET', '/api/leads/board?course=english&q=Lid');
    const ids1 = r1.body.columns.flatMap(c => c.items.map(i => i.managerId));
    assert.ok(ids1.length && ids1.every(m => m === `m${P}1`), JSON.stringify(ids1));
    const lead = id => pool.query('SELECT * FROM leads WHERE id=$1', [id]).then(r => r.rows[0]);
    const dId = 'l' + P + 'd';
    assert.equal((await call(rop1, 'POST', `/api/leads/${dId}/stage`, { stage: 'urinilmoqda' })).status, 403, 'rop1 rop2 jamoasiga tegolmaydi');

    // Bosqich: Bekor sababsiz — 400; sabab bilan — status eski qiymatga yoziladi
    assert.equal((await call(rop2, 'POST', `/api/leads/${dId}/stage`, { stage: 'bekor' })).status, 400);
    const okB = await call(rop2, 'POST', `/api/leads/${dId}/stage`, { stage: 'bekor', reason: 'Qimmat' });
    assert.equal(okB.status, 200, JSON.stringify(okB.body));
    const dRow = await lead(dId);
    assert.equal(dRow.status, 'muvaffaqiyatsiz-sotuv'); assert.equal(dRow.stage, 'bekor'); assert.equal(dRow.cancel_reason, 'Qimmat');
    assert.equal((await call(rop2, 'POST', `/api/leads/${dId}/stage`, { stage: 'tashrif' })).body.lead.stage, 'tashrif');
    // Qabulxona va Boshqaruvchi faqat ko'radi
    assert.equal((await call(rec, 'GET', '/api/leads/board?course=english')).status, 200);
    assert.equal((await call(rec, 'POST', `/api/leads/${dId}/stage`, { stage: 'yangi' })).status, 403);
    // Boshqaruvchi — admin bilan bir xil (rop2 jamoasidagi lidni ham o'zgartiradi)
    assert.equal((await call(bosh, 'POST', `/api/leads/${dId}/stage`, { stage: 'urinilmoqda' })).status, 200);
    assert.equal((await call(clean, 'GET', '/api/leads/board')).status, 403);
    // Aylangan lid: bosqich o'zgarmaydi, o'chirilmaydi; o'chirish faqat admin
    assert.equal((await call(s1, 'POST', `/api/leads/l${P}e/stage`, { stage: 'yangi' })).status, 409);
    assert.equal((await call(admin, 'DELETE', `/api/leads/l${P}e`)).status, 409);
    assert.equal((await call(rop1, 'DELETE', `/api/leads/l${P}a`)).status, 403);
    assert.equal((await call(s1, 'DELETE', `/api/leads/l${P}a`)).status, 403);
    assert.equal((await call(admin, 'DELETE', `/api/leads/l${P}a`)).status, 200);

    // Voronka
    const f = await call(admin, 'GET', '/api/leads/funnel?course=english');
    assert.equal(f.status, 200);
    assert.deepEqual(f.body.steps.map(s => s.label), ['Yangi', 'Urinilmoqda', 'Tashrifga yozildi', "O'quvchiga aylandi"]);
    assert.equal(f.body.dropped.label, 'Chiqib ketganlar (Bekor)');
    assert.ok(f.body.dropped.reasons.some(r => r.reason === 'Sifatsiz lid'));

    // Statistika · Target: reklama lidlari kurs kesimida (sifat, tashrif, sotuv)
    await pool.query(`INSERT INTO leads (id,name,phone,manager_id,language,status,lead_type,source,extra_data) VALUES
        ('l${P}t1','Lid t1','+998901119901','m${P}1','korean','sifatsiz-lidlar','target','Instagram','{"utmCampaign":"KR-dekabr"}'),
        ('l${P}t2','Lid t2','+998901119902','m${P}1','korean','test-topshirdi','target','Instagram','{"utmCampaign":"KR-dekabr"}'),
        ('l${P}t3','Lid t3','+998901119903','m${P}1','english','malumot-berildi','target','Facebook','{}')`);
    const ts = await call(admin, 'GET', '/api/leads/target-stats');
    assert.equal(ts.status, 200, JSON.stringify(ts.body));
    const kr = ts.body.byCourse.find(c => c.id === 'korean');
    assert.ok(kr && kr.total >= 2 && kr.junk >= 1 && kr.visited >= 1 && kr.booked >= 1, JSON.stringify(kr));
    assert.ok(ts.body.byCampaign.some(c => c.name === 'KR-dekabr'));
    assert.equal(typeof ts.body.spend, 'number');
    assert.equal((await call(clean, 'GET', '/api/leads/target-stats')).status, 403);

    // Status doskasi (group=status): har status o'z ustunida, ustunlar yig'indisi = barcha lidlar (hech biri yashirin emas)
    await pool.query(`INSERT INTO leads (id,name,phone,manager_id,language,status) VALUES
        ('l${P}p1','Lid p1','+998901112244','m${P}1','pmt','testga-kelmadi'), ('l${P}p2','Lid p2','+998901112245','m${P}1','pmt','kelmadi'),
        ('l${P}p3','Lid p3','+998901112246','m${P}1','pmt','tolov-kutilyapti')`);
    const sbd = await call(admin, 'GET', '/api/leads/board?group=status&course=pmt&q=Lid%20p&limit=100');
    assert.equal(sbd.status, 200);
    const scol = id => sbd.body.columns.find(c => c.id === id);
    assert.equal(scol('testga-kelmadi').count, 1);
    assert.equal(scol('tolov-kutilyapti').count, 1);
    assert.equal(scol('boshqa').count, 1, "PMT'da yo'q «kelmadi» — Boshqa ustunida");
    assert.equal(sbd.body.columns.reduce((a, c) => a + c.count, 0), sbd.body.total);
    assert.equal(sbd.body.total, 3);
    assert.ok(sbd.body.courseCounts.pmt >= 3);
    // Sahifalash: col bo'yicha
    const one = await call(admin, 'GET', '/api/leads/board?group=status&course=pmt&q=Lid%20p&col=testga-kelmadi&meta=0');
    assert.deepEqual(one.body.columns.map(c => c.id), ['testga-kelmadi']);
    // /status: kurs voronkasidagi bosqich; Muvaffaqiyatsiz — sabab majburiy; to'lov — faqat to'lov oynasi orqali
    assert.equal((await call(admin, 'POST', `/api/leads/l${P}p1/status`, { status: 'level-testga-yozildi' })).status, 400);
    assert.equal((await call(admin, 'POST', `/api/leads/l${P}p1/status`, { status: 'tolov-yopildi' })).status, 409);
    assert.equal((await call(admin, 'POST', `/api/leads/l${P}p1/status`, { status: 'muvaffaqiyatsiz-sotuv' })).status, 400);
    assert.equal((await call(rec, 'POST', `/api/leads/l${P}p1/status`, { status: 'test-topshirdi' })).status, 403);
    const ok1 = await call(admin, 'POST', `/api/leads/l${P}p1/status`, { status: 'test-topshirdi' });
    assert.equal(ok1.status, 200, JSON.stringify(ok1.body));
    assert.equal((await lead(`l${P}p1`)).status, 'test-topshirdi');
    const ok2 = await call(admin, 'POST', `/api/leads/l${P}p2/status`, { status: 'sifatsiz-lidlar' });
    assert.equal(ok2.status, 200);
    const p2 = await lead(`l${P}p2`);
    assert.equal(p2.status, 'sifatsiz-lidlar'); assert.equal(p2.cancel_reason, 'Sifatsiz lid');

    // Sabablar sozlanadi (faqat admin), "Sifatsiz lid" doim qoladi
    assert.equal((await call(rop1, 'PUT', '/api/leads/cancel-reasons', { reasons: ['X'] })).status, 403);
    const cr = await call(admin, 'PUT', '/api/leads/cancel-reasons', { reasons: ['Qimmat', 'Uzoq'] });
    assert.deepEqual(cr.body.reasons, ['Sifatsiz lid', 'Qimmat', 'Uzoq']);

    // Tozalash
    await call(admin, 'PUT', '/api/leads/teams', { teams: {} });
    await pool.query(`DELETE FROM json_data WHERE key='leadCancelReasons'`);
    await pool.query(`DELETE FROM leads WHERE id LIKE 'l${P}%'`);
});
