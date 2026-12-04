'use strict';
// Eski klient bulk saqlashi server yozgan extra_data kalitlarini o'chirmasligi (QA 2026-12-05)
const test = require('node:test');
const assert = require('node:assert');
const { mergeServerOwnedStudentKeys } = require('../server/services/studentExtraMerge');

test("server kalitlari saqlanadi, status faqat yuborilmasa", () => {
    const stored = { isStaffDemo: true, demoForEmployeeId: 'e1', avatarAuto: 'g3', avatarAutoV: 2, avatarAutoGender: 'f', status: 'left', note: 'x' };
    assert.deepStrictEqual(mergeServerOwnedStudentKeys({ id: 's', note: 'y' }, stored),
        { id: 's', note: 'y', isStaffDemo: true, demoForEmployeeId: 'e1', avatarAuto: 'g3', avatarAutoV: 2, avatarAutoGender: 'f', status: 'left' });
    assert.strictEqual(mergeServerOwnedStudentKeys({ id: 's', status: 'active' }, stored).status, 'active');
});

test("unhide qilingan: eskirgan tab isStaffDemo/demoForEmployeeId'ni qaytara olmaydi", () => {
    const stored = { isStaffDemo: false, staffDemoUnhidden: true };
    const out = mergeServerOwnedStudentKeys({ id: 's', isStaffDemo: true, demoForEmployeeId: 'e1' }, stored);
    assert.strictEqual(out.isStaffDemo, false);
    assert.strictEqual(out.staffDemoUnhidden, true);
    assert.ok(!('demoForEmployeeId' in out));
});

test("yangi yozuv (bazada yo'q) — klientniki o'zgarmaydi", () => {
    assert.deepStrictEqual(mergeServerOwnedStudentKeys({ id: 'n', isStaffDemo: true }, undefined), { id: 'n', isStaffDemo: true });
});
