'use strict';
// Eski klient bulk saqlash (DELETE + INSERT) server/migratsiyalar yozgan kalitlarni o'chirib yubormasin (QA 2026-12-05).
// SERVER_OWNED — faqat server yozadi (xodim demo belgisi, unhide, avtomatik avatar): mavjud yozuvda doim bazadagisi
// ustun (eskirgan tab eski qiymatni qaytara olmaydi). CLIENT_EDITABLE — CRM'da tahrirlanadi (status): klient
// yubormagan bo'lsa bazadagisi saqlanadi, yuborgan bo'lsa klientniki. (PMT billFrom — study_group_members.data'da,
// bulk saqlash unga tegmaydi.)
const SERVER_OWNED_STUDENT_KEYS = ['appLinked', 'isStaffDemo', 'demoForEmployeeId', 'staffDemoMarkedAt', 'staffDemoMarkedBy',
    'staffDemoUnhidden', 'staffDemoUnhiddenAt', 'staffDemoUnhiddenBy', 'staffDemoUnhiddenFrom',
    'avatarAuto', 'avatarAutoGender', 'avatarAutoSrc', 'avatarAutoV',
    // Student App: login berilgan vaqt/kim, avto-login eslatmasi, ilovaga ulanganlik (server yozadi)
    'appLoginAt', 'appLoginBy', 'appLoginByName', 'appLoginAuto', 'appLoginNotice', 'appConnectedAt', 'appLastLoginAt', 'appDevice',
    'appLastSeen', 'appPasswordChangedAt',
    // 2+6 sinxron: o'quvchi boshqa lid bilan umumiy bo'lganda 2+6 lidga bog'lanish (eski leadRef saqlanadi) — faqat server
    'twoSixLeadRef'];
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
    delete extra.appHidden;
    if (stored && typeof stored.passwordHash === 'string' && stored.passwordHash) extra.passwordHash = stored.passwordHash;
    if (stored && typeof stored.login === 'string' && stored.login) extra.login = stored.login;
    return extra;
}
// Student App login maydonlari (QA 2026-12-06): faqat shu o'quvchining loginini boshqara oladiganlarga yuboriladi
// (studentAppLogin.appLoginVisibility — PUT/GET app-login bilan aynan bir xil qaror). Qolgan rollarga umuman yo'q.
// Bulk PATCH baribir ularni klientdan qabul qilmaydi (keepStoredPasswordHash + SERVER_OWNED) — kesilgan state
// qaytarib saqlansa ham bazadagi login/hash/ulanganlik o'chmaydi.
const APP_LOGIN_KEYS = ['login', 'hasAppPassword', 'appLoginAt', 'appLoginBy', 'appLoginByName', 'appLoginAuto', 'appLoginNotice',
    'appConnectedAt', 'appLastLoginAt', 'appDevice', 'appLastSeen', 'appPasswordChangedAt', 'appLinked'];
// Klientga (GET /api/state, /api/state/core, lite, PATCH javobi) parol hash'i hech qachon yuborilmaydi — ruxsati borlarga
// faqat «parol bor» belgisi; withApp=false bo'lsa ilova-login maydonlari butunlay olib tashlanadi.
// Yagona sanitizatsiya nuqtasi: o'quvchi obyektini xodimga qaytaradigan barcha yo'llar shundan o'tadi.
function publicStudent(s, withApp = false) {
    withApp = withApp === true; // .map(publicStudent) indeksi ruxsat bo'lib qolmasin
    if (!s || typeof s !== 'object') return s;
    const { passwordHash, password: _p, ...rest } = s;
    if (!withApp) {
        for (const key of APP_LOGIN_KEYS) delete rest[key];
        // UI uchun belgi: «login yo'q» emas — «ko'rsatilmaydi» (Student App teg/kartasi neytral bo'ladi). PATCH'da e'tiborsiz.
        rest.appHidden = true;
        return rest;
    }
    if (!('passwordHash' in s || 'password' in s)) return rest;
    return { ...rest, hasAppPassword: !!passwordHash };
}
function mergeServerOwnedStudentKeys(extra, stored) {
    keepStoredPasswordHash(extra, stored);
    // Student App 2-QA: server kalitlari bazada bo'lmasa ham klientdan QABUL QILINMAYDI (yangi yozuvda ham) — masalan
    // eskirgan/soxta klient appConnectedAt/appLastSeen/isStaffDemo yozib, «Ulangan» yoki demo qilib qo'ya olmaydi.
    // (Xodim demolari endi faqat serverda yaratiladi — js/app.js ensureStaffDemoStudents yuklanishda chaqirilmaydi.)
    const st = stored && typeof stored === 'object' ? stored : {};
    for (const key of SERVER_OWNED_STUDENT_KEYS) {
        if (Object.prototype.hasOwnProperty.call(st, key)) extra[key] = st[key];
        else delete extra[key];
    }
    if (!stored || typeof stored !== 'object') return extra;
    for (const key of CLIENT_EDITABLE_STUDENT_KEYS) {
        if (extra[key] === undefined && stored[key] !== undefined) extra[key] = stored[key];
    }
    return extra;
}

module.exports = { mergeServerOwnedStudentKeys, publicStudent, APP_LOGIN_KEYS, keepStoredPasswordHash, SERVER_OWNED_STUDENT_KEYS, CLIENT_EDITABLE_STUDENT_KEYS };
