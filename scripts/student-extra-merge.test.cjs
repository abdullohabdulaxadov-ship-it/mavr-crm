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

test("server kalitlari bazada bo'lmasa klientdan qabul qilinmaydi (yangi va mavjud yozuv)", () => {
    assert.deepStrictEqual(mergeServerOwnedStudentKeys({ id: 'n', isStaffDemo: true, note: 'a' }, undefined), { id: 'n', note: 'a' });
    const forged = { id: 's', note: 'b', appConnectedAt: '2026-01-01', appLastSeen: '2026-01-01', appDevice: 'iPhone', appLoginAuto: true,
        appLoginNotice: { x: 1 }, appLastLoginAt: '2026-01-01', isStaffDemo: true, demoForEmployeeId: 'e1', appLoginByName: 'X' };
    assert.deepStrictEqual(mergeServerOwnedStudentKeys({ ...forged }, { note: 'a' }), { id: 's', note: 'b' });
    assert.deepStrictEqual(mergeServerOwnedStudentKeys({ ...forged }, { appConnectedAt: '2025-05-05' }), { id: 's', note: 'b', appConnectedAt: '2025-05-05' });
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
    const p = publicStudent({ id: 's1', login: 'x', passwordHash: '$2a$10$abc' }, true);
    assert.equal(p.passwordHash, undefined);
    assert.equal(p.hasAppPassword, true);
    assert.deepEqual(publicStudent({ id: 's4' }, true), { id: 's4' });
});

// QA (2026-12-06): Student App login maydonlari faqat loginni boshqara oladiganlarga; qolganlarga umuman yo'q (appHidden belgisi)
test("publicStudent: ruxsatsiz — ilova-login maydonlari yo'q; .map(publicStudent) indeksi ruxsat bermaydi; appHidden PATCH'da e'tiborsiz", () => {
    const { publicStudent, APP_LOGIN_KEYS, mergeServerOwnedStudentKeys: merge } = require('../server/services/studentExtraMerge');
    const full = { id: 's1', name: 'A', coins: 5, login: '+998901112233', passwordHash: 'h', hasAppPassword: true, appLoginNotice: { text: 'n' },
        appConnectedAt: 't', appLastLoginAt: 't', appDevice: 'iPhone', appLoginAt: 't', appLoginBy: 'u', appLoginByName: 'X', appLoginAuto: true,
        appLastSeen: 't', appPasswordChangedAt: 't', appLinked: true };
    const hidden = publicStudent(full);
    assert.deepStrictEqual(hidden, { id: 's1', name: 'A', coins: 5, appHidden: true });
    for (const k of APP_LOGIN_KEYS) assert.ok(!(k in hidden), k);
    assert.ok([full].map(publicStudent).every(x => !('login' in x)));
    assert.ok([full, full].map(publicStudent)[1].appHidden);
    const shown = publicStudent(full, true);
    assert.equal(shown.login, '+998901112233'); assert.equal(shown.appDevice, 'iPhone'); assert.ok(!('passwordHash' in shown) && !shown.appHidden);
    // kesilgan obyekt qaytarib saqlansa — bazadagi login/hash/ulanganlik saqlanadi, appHidden yozilmaydi
    const stored = { login: '+998901112233', passwordHash: 'h', appConnectedAt: 't', appDevice: 'iPhone', appLoginNotice: { text: 'n' } };
    const back = merge({ ...hidden }, stored);
    assert.deepStrictEqual(back, { id: 's1', name: 'A', coins: 5, login: '+998901112233', passwordHash: 'h', appConnectedAt: 't', appDevice: 'iPhone', appLoginNotice: { text: 'n' } });
});

// Mustaqil QA (2026-12-05): bulk saqlash login/parolni umuman yoza olmaydi (faqat PUT /api/students/:id/app-login)
test("bulk: klient login / password / tayyor bcrypt hash e'tiborsiz — bazadagi login va hash saqlanadi", () => {
    const { mergeServerOwnedStudentKeys: merge } = require('../server/services/studentExtraMerge');
    const stored = { passwordHash: '$2a$10$abc', login: '+998901112233' };
    const a = merge({ id: 's1', login: 'boshqa', password: '$2a$10$evilhashxxxxxxxxxxxxxxx' }, stored);
    assert.equal(a.login, '+998901112233');
    assert.equal(a.passwordHash, '$2a$10$abc');
    assert.ok(!('password' in a));
    const b = merge({ id: 's2', login: 'yangi', password: '1234' }, { note: 'x' });
    assert.ok(!('login' in b) && !('password' in b) && !('passwordHash' in b));
    const c = merge({ id: 's3', login: '+998901112233', password: '1234' }, undefined);
    assert.ok(!('login' in c) && !('password' in c) && !('passwordHash' in c));
});

test('loginKey: telefon har qanday formatda bir xil kalit', () => {
    const { loginKey } = require('../server/services/hrAccess');
    const k = loginKey('+998901112233');
    for (const v of ['998901112233', '901112233', '0901112233', '+998 90 111-22-33', '90 111 22 33', '(90) 111-22-33']) assert.equal(loginKey(v), k, v);
    assert.equal(loginKey('Ali.Valiyev'), loginKey('ali.valiyev'));
});

test('proksi: /student/api/admin va /student/admin bloklanadi (normallashtirilgan), xavfsizlik sarlavhalari', () => {
    const { blockedPath, SECURITY_HEADERS } = require('../server/services/studentAppProxy');
    for (const u of ['/student/api/admin/me', '/student/API/Admin', '/student/api//admin', '/student/api/%61dmin', '/student/api/%2561dmin', '/student/api/x/../admin', '/student/admin', '/student/admin.html', '/student/../api/admin'])
        assert.equal(blockedPath(u), true, u);
    for (const u of ['/student', '/student/', '/student/api/me', '/student/api/auth/login', '/student/assets/a.js', '/student/administration'])
        assert.equal(blockedPath(u), false, u);
    assert.equal(SECURITY_HEADERS['x-frame-options'], 'SAMEORIGIN');
    assert.match(SECURITY_HEADERS['content-security-policy'], /frame-ancestors 'self'/);
});

test("parol almashtirish taklifi: oxirgi 4 raqam yoki 6 belgidan qisqa", () => {
    const { passwordChangeSuggested: s } = require('../server/services/studentAppSelf');
    assert.equal(s('2233', { phone: '+998901112233' }), true);
    assert.equal(s('abc12', { phone: '' }), true);
    assert.equal(s('Kuchli7parol', { phone: '+998901112233' }), false);
});

test("twoSixLeadRef (2+6 sinxron) — server-owned: klient yoza/o'chira olmaydi, publicStudent'da ko'rinadi", () => {
    const { mergeServerOwnedStudentKeys: merge, publicStudent } = require('../server/services/studentExtraMerge');
    const stored = { twoSixLeadRef: { id: 'l26', lang: 'english' }, leadRef: { id: 'lold', lang: 'english' } };
    assert.deepStrictEqual(merge({ id: 's', note: 'x' }, stored).twoSixLeadRef, { id: 'l26', lang: 'english' }, "bulk saqlash o'chirmaydi");
    assert.deepStrictEqual(merge({ id: 's', twoSixLeadRef: { id: 'soxta' } }, stored).twoSixLeadRef, { id: 'l26', lang: 'english' });
    assert.ok(!('twoSixLeadRef' in merge({ id: 's', twoSixLeadRef: { id: 'soxta' } }, {})), 'yangi/bo\'sh yozuvga klient yoza olmaydi');
    assert.deepStrictEqual(publicStudent({ id: 's', twoSixLeadRef: { id: 'l26' } }).twoSixLeadRef, { id: 'l26' });
});
