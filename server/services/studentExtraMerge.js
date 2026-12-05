'use strict';
// Eski klient bulk saqlash (DELETE + INSERT) server/migratsiyalar yozgan kalitlarni o'chirib yubormasin (QA 2026-12-05).
// SERVER_OWNED — faqat server yozadi (xodim demo belgisi, unhide, avtomatik avatar): mavjud yozuvda doim bazadagisi
// ustun (eskirgan tab eski qiymatni qaytara olmaydi). CLIENT_EDITABLE — CRM'da tahrirlanadi (status): klient
// yubormagan bo'lsa bazadagisi saqlanadi, yuborgan bo'lsa klientniki. (PMT billFrom — study_group_members.data'da,
// bulk saqlash unga tegmaydi.)
const SERVER_OWNED_STUDENT_KEYS = ['isStaffDemo', 'demoForEmployeeId', 'staffDemoMarkedAt', 'staffDemoMarkedBy',
    'staffDemoUnhidden', 'staffDemoUnhiddenAt', 'staffDemoUnhiddenBy', 'staffDemoUnhiddenFrom',
    'avatarAuto', 'avatarAutoGender', 'avatarAutoSrc', 'avatarAutoV',
    // Student App: login berilgan vaqt/kim, avto-login eslatmasi, ilovaga ulanganlik (server yozadi)
    'appLoginAt', 'appLoginBy', 'appLoginByName', 'appLoginAuto', 'appLoginNotice', 'appConnectedAt', 'appLastLoginAt', 'appDevice',
    'appLastSeen', 'appPasswordChangedAt'];
const CLIENT_EDITABLE_STUDENT_KEYS = ['status'];
// Student App login/paroli (mustaqil QA 2026-12-05): bulk saqlash (PATCH /api/state) ularni HECH QACHON yozmaydi —
// login/parol faqat PUT /api/students/:id/app-login (rol + jamoa + noyoblik tekshiruvi) va avtomatik yaratish
// (lid → o'quvchi) orqali. Klient yuborgan login / password (ochiq yoki tayyor bcrypt hash) / passwordHash /
// hasAppPassword e'tiborsiz qoladi, bazadagi login va hash saqlanadi (yangi yozuvda — yo'q).
function keepStoredPasswordHash(extra, stored) {
    delete extra.passwordHash;
    delete extra.hasAppPassword;
    delete extra.password;
    delete extra.login;
    if (stored && typeof stored.passwordHash === 'string' && stored.passwordHash) extra.passwordHash = stored.passwordHash;
    if (stored && typeof stored.login === 'string' && stored.login) extra.login = stored.login;
    return extra;
}
// Klientga (GET /api/state, /api/state/core) parol hash'i yuborilmaydi — faqat «parol bor» belgisi
function publicStudent(s) {
    if (!s || typeof s !== 'object' || !('passwordHash' in s || 'password' in s)) return s;
    const { passwordHash, password: _p, ...rest } = s;
    return { ...rest, hasAppPassword: !!passwordHash };
}
function mergeServerOwnedStudentKeys(extra, stored) {
    keepStoredPasswordHash(extra, stored);
    if (!stored || typeof stored !== 'object') return extra;
    for (const key of SERVER_OWNED_STUDENT_KEYS) {
        if (Object.prototype.hasOwnProperty.call(stored, key)) extra[key] = stored[key];
        else if (key === 'demoForEmployeeId' && stored.staffDemoUnhidden === true) delete extra[key];
    }
    for (const key of CLIENT_EDITABLE_STUDENT_KEYS) {
        if (extra[key] === undefined && stored[key] !== undefined) extra[key] = stored[key];
    }
    return extra;
}

module.exports = { mergeServerOwnedStudentKeys, publicStudent, keepStoredPasswordHash, SERVER_OWNED_STUDENT_KEYS, CLIENT_EDITABLE_STUDENT_KEYS };
