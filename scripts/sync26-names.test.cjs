// 2+6 sinxron: DB'siz qismlar (ism moslash, guruh nomi)
const test = require('node:test');
const assert = require('node:assert');
const { sameName, nameRelated, p9, groupNameFor } = require('../server/services/twoSixNames');

test('sameName: x/h, apostrof va yo/yu farqlari yumshatiladi', () => {
    assert.ok(sameName('Hamidullayev Hojiakbar', 'Hamidullayev Xojiakbar'));
    assert.ok(sameName("G'ulomqodirova Mohlaroy", 'Gulomqodirova Mohlaroy'));
    assert.ok(sameName('Mahkamjonov Asadillo', 'Mahkamjonov Asadullo'));
    assert.ok(!sameName('Sotvoldiyev Abdulloh', 'Sotvoldiyev Abubakr'));
    assert.ok(!sameName('Abubakir', 'Dostonjonov Abubakir'), "bitta so'z — yetarli emas");
});

test('p9: telefonning oxirgi 9 raqami', () => {
    assert.strictEqual(p9('+998 91 174 55 65'), '911745565');
    assert.strictEqual(p9('91 1745565'), '911745565');
});

test("groupNameFor: N-guruh → AN, 7 → A-7", () => {
    const fn = groupNameFor;
    assert.strictEqual(fn('8-guruh'), 'A8');
    assert.strictEqual(fn('7-guruh'), 'A-7');
    assert.strictEqual(fn(''), '');
});

test("nameRelated: telefon mos bo'lganda qisqa/to'liq ism qabul, boshqa odam — yo'q", () => {
    assert.ok(nameRelated('Saidova Robiyaxon', 'Robiya'));
    assert.ok(nameRelated('Qurbonov Ibrohim', 'Ibrohimjon'));
    assert.ok(nameRelated('Mamasiddikova Muslimaxon', 'Mamasidiqova Muslima'));
    assert.ok(!nameRelated('Valiyeva Mumina', 'Muzayyana'));
});
