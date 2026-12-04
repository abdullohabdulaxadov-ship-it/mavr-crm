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

test("jins (QA 2026-12-05): -boy/-bek/-jon/-xon, kirill, qiz ismlari, maydon ustun", () => {
    for (const n of ['Eliboy', 'Tojiboy', 'Hamza', 'Mirza Karimov', 'Musa', 'Sardorbek', 'Abdullajon', 'Kozimxon', 'Тожибой', 'Eliboy Tojiboyev'])
        assert.strictEqual(a.guessStudentGender(n), 'm', n);
    for (const n of ['Zaynab', 'Maryam', 'Mehrangiz', 'Ugiloy', 'Sarviniso', 'Oygul', 'Nilufarxon', 'Zaynabxon', 'Мадина',
        'Каримова Севара', 'Иванова', 'Hamidova Zaynab', 'Tursunoy', 'Xurshidabonu'])
        assert.strictEqual(a.guessStudentGender(n), 'f', n);
    assert.deepStrictEqual(a.genderInfo('Kitobxon'), { g: 'm', src: 'default' });
    assert.deepStrictEqual(a.genderInfo('Kitobxon', 'ayol'), { g: 'f', src: 'field' });
});

test("avatarAuto: CRM jins maydoni zid bo'lsa jonli qayta hisoblanadi, o'z rasmi tegilmaydi", () => {
    const b = a.autoAvatarKey('x1', 'Kitobxon');
    assert.match(b, /^b/);
    assert.strictEqual(a.autoKeyFor({ avatarAuto: b }, 'x1', 'Kitobxon'), b);
    assert.strictEqual(a.autoKeyFor({ avatarAuto: b, gender: 'ayol' }, 'x1', 'Kitobxon'), 'g' + b.slice(1));
    assert.strictEqual(a.autoKeyFor({ avatarAuto: b, gender: 'erkak' }, 'x1', 'Kitobxon'), b);
    assert.strictEqual(a.effectiveStudentAvatar({ avatarUrl: '/uploads/avatars/own.png', avatarAuto: b, gender: 'ayol' }, 'x1', 'Kitobxon'),
        '/uploads/avatars/own.png');
    assert.ok(a.AUTO_AVATAR_VERSION >= 2);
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
