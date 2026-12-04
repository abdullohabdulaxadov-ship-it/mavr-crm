// 8-bosqich sinovlari: Kommunal (hisob, qulf, eslatma), tozalovchi belgilari, onlayn ofis (holat, sprite, lenta ko'rinishi)
'use strict';
const DB = process.env.DATABASE_URL;
if (!DB) process.env.DATABASE_URL = 'postgres://sinov@127.0.0.1:1/sinov';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('Kommunal: sarf va summa, oy boshi oldingi oydan', () => {
    const k = require('../server/services/kommunalV2');
    const s = { tariffs: { svet: 1200, suv: 25000 }, fixed: k.DEFAULTS.fixed };
    const rd = [
        { month: '2026-11', meter: 'svet_old', value: '105000.48', photo_url: '/uploads/a.jpg' },
        { month: '2026-12', meter: 'svet_old', value: '105100.48', photo_url: '/uploads/b.jpg' },
        { month: '2026-12', meter: 'svet_new', value: '33519.72', photo_url: '/uploads/c.jpg' },
        { month: '2026-12', meter: 'suv', value: '190.80', photo_url: '/uploads/d.jpg' },
    ];
    const c = k.compute('2026-12', rd, s);
    assert.equal(c.meters[0].start, 105000.48);
    assert.equal(c.meters[0].usage, 100);
    assert.equal(c.meters[1].start, 33419.72);
    assert.equal(c.svet, 100 * 1200 + 100 * 1200);
    assert.equal(c.suv, 8 * 25000);
    assert.equal(c.kommunal, 240000 + 200000);
    assert.equal(c.fixedTotal, 12100000);
    assert.equal(k.compute('2026-10', rd, s).kommunal, null);
});

test('Kommunal: qulf oxirgi kun 12:00 dan, eslatma 1–2 kun oldin', () => {
    const k = require('../server/services/kommunalV2');
    const none = [];
    assert.equal(k.lockState({ date: '2026-12-31', minutes: 11 * 60 + 59 }, none, '2026-12').locked, false);
    assert.deepEqual(k.lockState({ date: '2026-12-31', minutes: 12 * 60 }, none, '2026-12'), { locked: true, month: '2026-12' });
    assert.equal(k.lockState({ date: '2026-12-29', minutes: 600 }, none, '2026-12').remind, true);
    assert.equal(k.lockState({ date: '2026-12-28', minutes: 600 }, none, '2026-12').remind, false);
    // keyingi oyda ham, o'tgan oy yopilmaguncha
    assert.deepEqual(k.lockState({ date: '2027-01-02', minutes: 600 }, none, '2026-12'), { locked: true, month: '2026-12' });
    // tarixiy oylar (since dan oldin) qulflamaydi
    assert.equal(k.lockState({ date: '2026-12-04', minutes: 600 }, none, '2026-12').locked, false);
    const full = ['svet_old', 'svet_new', 'suv'].map(meter => ({ month: '2026-12', meter, photo_url: '/uploads/x.jpg' }));
    assert.equal(k.lockState({ date: '2026-12-31', minutes: 13 * 60 }, full, '2026-12').locked, false);
    assert.equal(k.lastDay('2027-02'), 28);
    assert.match(k.reminderText('31-dekabr'), /sugʻurta/);
});

test('Kommunal qulfi serverda: boshqaruvchi API 423, kommunal/kirish/davomat ochiq', async () => {
    const k = require('../server/services/kommunalV2');
    k.dropLockCache();
    const pool = { query: async () => ({ rows: [] }) };
    const mw = k.lockMiddleware({ pool, jwtVerify: t => JSON.parse(t), localNow: () => ({ date: '2026-12-31', minutes: 13 * 60 }) });
    const run = (url, role, method = 'GET') => new Promise(resolve => {
        const req = { originalUrl: url, method, headers: { authorization: 'Bearer ' + JSON.stringify({ id: 'u1', role }) } };
        const res = { status: c => ({ json: b => resolve({ code: c, body: b }) }) };
        mw(req, res, () => resolve({ code: 'next' }));
    });
    assert.equal((await run('/api/leads', 'boshqaruvchi')).code, 423);
    assert.equal((await run('/api/hr/employees', 'boshqaruvchi', 'POST')).code, 423);
    for (const u of ['/api/v2/kommunal', '/api/v2/kommunal/reading', '/api/auth/me', '/api/attendance/today', '/api/face-attendance/x', '/api/upload/image', '/api/state'])
        assert.equal((await run(u, 'boshqaruvchi')).code, 'next', u);
    assert.equal((await run('/api/leads', 'admin')).code, 'next');
    k.dropLockCache();
});

test('Onlayn ofis: jins, sprite, holat, lenta ko\'rinishi', () => {
    const o = require('../server/services/officeV2');
    assert.equal(o.genderOf({ gender: 'ayol' }), 'f');
    // Jins kiritilmagan — ism bo'yicha taxmin yo'q, neytral sprite
    assert.equal(o.genderOf({ name: 'Fotimaxon' }), '');
    assert.equal(o.genderOf({ name: 'Iso' }), '');
    assert.equal(o.spriteOf('sotuv', ''), 'n');
    const teams = { r1: ['m1', 'm2'], r2: ['m3'] };
    const nm = new Map([['r1', 'Abdulloh Rizayev'], ['r2', 'Sayyidislom Faxriddinov']]);
    assert.equal(o.teamRoomOf('m1', teams, nm), '3');
    assert.equal(o.teamRoomOf('r1', teams, nm), '3');
    assert.equal(o.teamRoomOf('m3', teams, nm), '13');
    assert.equal(o.teamRoomOf('x', teams, nm), null);
    assert.equal(o.spriteOf('sotuv', 'f'), 3); // kanvas D-K9: sotuv — telefonda
    assert.equal(o.spriteOf('rop', 'm'), 0); // stol ortida o'tirgan
    assert.equal(o.spriteOf('ustoz', 'm'), 4);
    assert.equal(o.spriteOf('qabulxona', 'f', 'administrator'), 11);
    assert.equal(o.statusOf('working', false), 'ofis');
    assert.equal(o.statusOf('left', true), 'uy');
    assert.equal(o.statusOf('', false), 'yoq');
    const ev = { kind: 'sotuv', dept: 'sotuv', userId: 'u2' };
    assert.equal(o.canSeeEvent({ key: 'admin', id: 'x' }, ev), true);
    assert.equal(o.canSeeEvent({ key: 'rop', id: 'x' }, ev), true);
    assert.equal(o.canSeeEvent({ key: 'ustoz', id: 'x' }, ev), false);
    assert.equal(o.canSeeEvent({ key: 'sotuv', id: 'u2' }, ev), true);
    assert.equal(o.canSeeEvent({ key: 'hr', id: 'x' }, { kind: 'keldi', dept: 'talim' }), true);
    assert.equal(o.ROOMS.length, 20);
});

test('API: kommunal, qulf, tozalash, onlayn ofis', { skip: !DB && "DATABASE_URL yo'q" }, async t => {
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
    const login = async (u, p) => (await call(null, 'POST', '/api/auth/login', { email: u, password: p })).body.token;
    const admin = await login('admin', 'admin123');
    const bosh = await login('u_bosh1', 'pass123');
    const ustoz = await login('u_ustoz1', 'pass123');
    const toza = await login('u_toza1', 'pass123');
    const { Pool } = require('pg');
    const pool = new Pool({ connectionString: DB, ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false } });
    t.after(async () => { await pool.query("DELETE FROM kommunal_readings WHERE month = '2001-01'").catch(() => {}); await pool.end(); });

    const g = await call(admin, 'GET', '/api/v2/kommunal?month=2001-01');
    assert.equal(g.status, 200);
    assert.equal(g.body.meters.length, 3);
    assert.equal(g.body.fixedTotal, 12100000);
    // rasmsiz — rad
    assert.equal((await call(bosh, 'PUT', '/api/v2/kommunal/reading', { month: '2001-01', meter: 'suv', value: '190,80' })).status, 400);
    // ustoz kirita olmaydi
    assert.equal((await call(ustoz, 'PUT', '/api/v2/kommunal/reading', { month: '2001-01', meter: 'suv', value: '190.8', photoUrl: '/uploads/x.jpg' })).status, 403);
    // oy boshidan kam — rad
    assert.equal((await call(bosh, 'PUT', '/api/v2/kommunal/reading', { month: '2001-01', meter: 'suv', value: '100', photoUrl: '/uploads/x.jpg' })).status, 400);
    assert.equal((await call(bosh, 'PUT', '/api/v2/kommunal/reading', { month: '2001-01', meter: 'suv', value: '190,80', photoUrl: '/uploads/x.jpg' })).status, 200);
    const g2 = await call(bosh, 'GET', '/api/v2/kommunal?month=2001-01');
    assert.equal(g2.body.suv, 8 * 25000);
    assert.equal(g2.body.photos, 1);
    const lock = await call(bosh, 'GET', '/api/v2/kommunal/lock');
    assert.equal(lock.status, 200); assert.equal(typeof lock.body.locked, 'boolean');
    assert.equal((await call(ustoz, 'GET', '/api/v2/kommunal/lock')).body.locked, false);

    const c = await call(toza, 'GET', '/api/v2/cleaning');
    assert.equal(c.status, 200); assert.equal(c.body.items.length, 6);
    assert.equal((await call(toza, 'PUT', '/api/v2/cleaning/wc', { done: true })).status, 200);
    const c2 = await call(bosh, 'GET', '/api/v2/cleaning');
    assert.ok(c2.body.items.find(i => i.id === 'wc').at);
    assert.equal((await call(ustoz, 'PUT', '/api/v2/cleaning/wc', { done: true })).status, 403);
    await call(toza, 'PUT', '/api/v2/cleaning/wc', { done: false });

    const o = await call(admin, 'GET', '/api/v2/office');
    assert.equal(o.status, 200);
    assert.equal(o.body.rooms.length, 20);
    assert.equal(o.body.students, null);
    assert.ok(o.body.people.some(p => p.status === 'uy' || p.status === 'ofis'));
    assert.equal(o.body.poll, 30);
});
