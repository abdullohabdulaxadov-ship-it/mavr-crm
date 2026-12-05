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

// Student App paroli (2026-12-05): klient hash yubora olmaydi, eskirgan tab hash/loginni o'chira olmaydi, GET'da hash yo'q
test('passwordHash: bazadagisi saqlanadi, klientniki e\'tiborsiz; login eskirgan tabda o\'chmaydi; publicStudent hash bermaydi', () => {
    const { mergeServerOwnedStudentKeys: merge, publicStudent } = require('../server/services/studentExtraMerge');
    const stored = { passwordHash: '$2a$10$abc', login: '+998901112233' };
    const a = merge({ id: 's1', name: 'A', passwordHash: '$2a$10$evil', hasAppPassword: true }, stored);
    assert.equal(a.passwordHash, '$2a$10$abc');
    assert.equal(a.hasAppPassword, undefined);
    assert.equal(a.login, '+998901112233');
    const b = merge({ id: 's2', passwordHash: '$2a$10$evil' }, {});
    assert.equal(b.passwordHash, undefined);
    const c = merge({ id: 's3', passwordHash: '$2a$10$evil' }, undefined);
    assert.equal(c.passwordHash, undefined);
    const p = publicStudent({ id: 's1', login: 'x', passwordHash: '$2a$10$abc' });
    assert.equal(p.passwordHash, undefined);
    assert.equal(p.hasAppPassword, true);
    assert.deepEqual(publicStudent({ id: 's4' }), { id: 's4' });
});
