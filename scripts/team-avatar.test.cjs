'use strict';
const test = require('node:test');
const assert = require('node:assert');
const T = require('../server/services/teamAvatar');
const S = require('../server/services/studentAvatar');

test('Jamoa avatari: jins ism/familiyadan', () => {
    assert.strictEqual(T.guessGender('Nafisa opa'), 'f');
    assert.strictEqual(T.guessGender('Bonu Tillaboyeva'), 'f');
    assert.strictEqual(T.guessGender('Fotimaxon Jurabayeva'), 'f');
    assert.strictEqual(T.guessGender('Kozimxon Axmadbekov'), 'm');
    assert.strictEqual(T.guessGender('Ilyosbek Karimov'), 'm');
    assert.strictEqual(T.guessGender('Dilnoza'), 'f');
    assert.strictEqual(T.guessGender('t2v_s1'), '');
    // Rahbar ro'yxati ustun ("-xon" ikkala jinsda)
    assert.strictEqual(T.guessGender('Kozimxon'), 'm');
    assert.strictEqual(T.guessGender('Kozimxon Axmadbekov', 'female'), 'm');
    assert.strictEqual(T.guessGender('Zilolaxon'), 'f');
    assert.strictEqual(T.guessGender('Xojigul'), 'f');
    assert.strictEqual(T.guessGender('Shokirbek'), 'm');
    assert.strictEqual(T.guessGender('Abdulloh'), 'm');
    assert.strictEqual(T.guessGender('Maxliyo Soyibnazarova'), 'f');
    assert.strictEqual(T.guessGender('X', 'female'), 'f');
});

test('Jamoa avatari: deterministik va jinsga mos', () => {
    const a = T.pickTeamAvatar('u_rop1', 'm');
    assert.strictEqual(a, T.pickTeamAvatar('u_rop1', 'm'));
    assert.match(a, /^\/images\/team\/v2\/m\d\d\.webp$/);
    assert.match(T.pickTeamAvatar('abc', 'f'), /^\/images\/team\/v2\/f\d\d\.webp$/);
    assert.match(T.pickTeamAvatar('zz', ''), /\/v2\/m\d\d\.webp$/); // noaniq → erkak to'plami
    assert.ok(T.TEAM_V2.m.length > 0 && T.TEAM_V2.f.length > 0);
    assert.ok(T.isTeamAvatar('/images/team/m03.webp')); // eski URL hali qabul
    assert.ok(T.isTeamAvatar('/images/team/v2/f01.webp'));
    assert.ok(!T.isTeamAvatar('/images/team/v2/f99.webp'));
    assert.strictEqual(T.genderOf('Admin', '', 'admin'), 'm');
    assert.ok(T.isTeamAvatar(T.pickTeamAvatar('zz', '')));
    assert.ok(!T.isTeamAvatar('/images/team/f16.webp'));
    assert.ok(T.isRealAvatar('data:image/png;base64,AA'));
    assert.ok(!T.isRealAvatar('AB'));
});

test("O'quvchi avatari: ruxsat etilgan yo'llar", () => {
    assert.ok(S.safeStudentAvatar('/uploads/avatars/abc123.png'));
    assert.ok(S.safeStudentAvatar('https://mavr-app-production.up.railway.app/api/public/avatar/12/abcdefghijkl?v=1a2b'));
    assert.strictEqual(S.safeStudentAvatar('javascript:alert(1)'), null);
    assert.strictEqual(S.safeStudentAvatar('/uploads/../x.png'), null);
});

test('Jamoa avatari: jins tuzatish bir martalik, yuklangan rasmga tegmaydi', async () => {
    const db = { emps: [{ id: 'e1', name: 'Kozimxon Axmadbekov', login: 'koz', gender: 'male', avatar: '/images/team/f05.webp' },
        { id: 'e2', name: 'Bonu', login: '', gender: '', avatar: '/uploads/a.png' }, { id: 'e3', name: 'Zz', login: '', gender: '', avatar: '/images/team/f01.webp' }],
        users: [{ id: 'u1', name: 'Kozim', email: 'koz', avatar: '/images/team/f05.webp' }], json: new Map() };
    const pool = { query: async (sql, p = []) => {
        if (/FROM json_data/.test(sql)) return { rows: db.json.has(p[0]) ? [{}] : [] };
        if (/INSERT INTO json_data/.test(sql)) { db.json.set(p[0], p[1]); return { rows: [] }; }
        if (/FROM hr_employees/.test(sql)) return { rows: db.emps };
        if (/FROM users/.test(sql)) return { rows: db.users };
        const t = /UPDATE hr_employees/.test(sql) ? db.emps : db.users; const r = t.find(x => x.id === p[1] && x.avatar === p[2]);
        if (r) r.avatar = p[0]; return { rowCount: r ? 1 : 0 };
    } };
    const r = await T.fixTeamAvatarGender(pool);
    assert.strictEqual(r.changed, 2);
    assert.match(db.emps[0].avatar, /\/v2\/m\d\d\.webp$/); assert.strictEqual(db.users[0].avatar, db.emps[0].avatar);
    assert.strictEqual(db.emps[1].avatar, '/uploads/a.png'); assert.strictEqual(db.emps[2].avatar, '/images/team/f01.webp');
    db.emps[0].avatar = '/images/team/f02.webp'; // xodim keyin o'zi tanladi
    assert.deepStrictEqual(await T.fixTeamAvatarGender(pool), { skipped: true });
    assert.strictEqual(db.emps[0].avatar, '/images/team/f02.webp');
});

test('teamAvatarV2_v1: eski avatar → v2 jinsga mos, bir martalik', async () => {
    const db = { emps: [{ id: 'e1', name: 'Nafisa opa', login: 'naf', gender: '', avatar: '/images/team/m02.webp' },
        { id: 'e2', name: 'Bonu', login: '', gender: '', avatar: '/uploads/a.png' }, { id: 'e3', name: 'Zz', login: '', gender: '', avatar: '/images/team/f01.webp' }],
        users: [{ id: 'u1', name: 'Admin', email: 'admin', avatar: '/images/team/f03.webp' }, { id: 'u2', name: 'Nafisa', email: 'naf', avatar: '/images/team/m02.webp' }], json: new Map() };
    const pool = { query: async (sql, p = []) => {
        if (/FROM json_data/.test(sql)) return { rows: db.json.has(p[0]) ? [{}] : [] };
        if (/INSERT INTO json_data/.test(sql)) { db.json.set(p[0], p[1]); return { rows: [] }; }
        if (/FROM hr_employees/.test(sql)) return { rows: db.emps };
        if (/FROM users/.test(sql)) return { rows: db.users };
        const t = /UPDATE hr_employees/.test(sql) ? db.emps : db.users; const r = t.find(x => x.id === p[1] && x.avatar === p[2]);
        if (r) r.avatar = p[0]; return { rowCount: r ? 1 : 0 };
    } };
    const r = await T.migrateTeamAvatarV2(pool);
    assert.strictEqual(r.changed, 4);
    assert.match(db.emps[0].avatar, /\/v2\/f\d\d\.webp$/); assert.strictEqual(db.users[1].avatar, db.emps[0].avatar);
    assert.match(db.users[0].avatar, /\/v2\/m\d\d\.webp$/);
    assert.match(db.emps[2].avatar, /\/v2\/m\d\d\.webp$/); assert.strictEqual(r.neutral.length, 1);
    assert.strictEqual(db.emps[1].avatar, '/uploads/a.png');
    assert.deepStrictEqual(await T.migrateTeamAvatarV2(pool), { skipped: true });
});
