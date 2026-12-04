'use strict';
// O'quvchi avtomatik avatari: jins taxmini, deterministik tanlov, o'quvchining o'z rasmi ustunligi
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const a = require('../server/services/studentAvatar');

test('jins: familiya, qizi/o\'g\'li, ismlar lug\'ati', () => {
    assert.strictEqual(a.guessStudentGender('Madina Xolmatova'), 'f');
    assert.strictEqual(a.guessStudentGender('Tillaboyeva Bonu'), 'f');
    assert.strictEqual(a.guessStudentGender('Nodira Rasul qizi'), 'f');
    assert.strictEqual(a.guessStudentGender("Jasur Anvar o'g'li"), 'm');
    assert.strictEqual(a.guessStudentGender('Abdulaxadov Abdulloh'), 'm');
    assert.strictEqual(a.guessStudentGender('Mahliyo'), 'f');
    assert.strictEqual(a.guessStudentGender('Abbosbek'), 'm');
    assert.strictEqual(a.guessStudentGender('Abbosbek', 'ayol'), 'f');
});

test('tanlov deterministik (seed = id) va fayli bor', () => {
    const k = a.autoAvatarKey('s_123', 'Sevinch Karimova');
    assert.match(k, /^g([1-9]|[12]\d|3[0-2])$/);
    assert.strictEqual(a.autoAvatarKey('s_123', 'Sevinch Karimova'), k);
    for (let i = 0; i < 200; i++) {
        const key = a.autoAvatarKey('id' + i, i % 2 ? 'Ali Valiyev' : 'Laylo Valiyeva');
        assert.ok(fs.existsSync(path.join(__dirname, '..', 'images', 'students', key + '.webp')), key);
    }
});

test("o'quvchining o'z rasmi ustun, bo'lmasa avtomatik", () => {
    assert.strictEqual(a.effectiveStudentAvatar({ avatarUrl: '/uploads/avatars/abc.png', avatarAuto: 'g3' }, 'x', 'Laylo'), '/uploads/avatars/abc.png');
    assert.strictEqual(a.effectiveStudentAvatar({ avatarAuto: 'g3' }, 'x', 'Laylo'), '/images/students/g3.webp');
    assert.strictEqual(a.effectiveStudentAvatar({ avatarUrl: 'javascript:x', avatarAuto: 'zz' }, 'x', 'Ali Valiyev'),
        `/images/students/${a.autoAvatarKey('x', 'Ali Valiyev')}.webp`);
});
