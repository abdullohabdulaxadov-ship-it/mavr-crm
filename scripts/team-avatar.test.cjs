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
    assert.strictEqual(T.guessGender('X', 'female'), 'f');
});

test('Jamoa avatari: deterministik va jinsga mos', () => {
    const a = T.pickTeamAvatar('u_rop1', 'm');
    assert.strictEqual(a, T.pickTeamAvatar('u_rop1', 'm'));
    assert.match(a, /^\/images\/team\/m(0[1-9]|1[0-5])\.webp$/);
    assert.match(T.pickTeamAvatar('abc', 'f'), /^\/images\/team\/f(0[1-9]|1[0-5])\.webp$/);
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
