'use strict';
// Eski klient bulk saqlash (DELETE + INSERT) server/migratsiyalar yozgan kalitlarni o'chirib yubormasin (QA 2026-12-05).
// SERVER_OWNED — faqat server yozadi (xodim demo belgisi, unhide, avtomatik avatar): mavjud yozuvda doim bazadagisi
// ustun (eskirgan tab eski qiymatni qaytara olmaydi). CLIENT_EDITABLE — CRM'da tahrirlanadi (status): klient
// yubormagan bo'lsa bazadagisi saqlanadi, yuborgan bo'lsa klientniki. (PMT billFrom — study_group_members.data'da,
// bulk saqlash unga tegmaydi.)
const SERVER_OWNED_STUDENT_KEYS = ['isStaffDemo', 'demoForEmployeeId', 'staffDemoMarkedAt', 'staffDemoMarkedBy',
    'staffDemoUnhidden', 'staffDemoUnhiddenAt', 'staffDemoUnhiddenBy', 'staffDemoUnhiddenFrom',
    'avatarAuto', 'avatarAutoGender', 'avatarAutoSrc', 'avatarAutoV'];
const CLIENT_EDITABLE_STUDENT_KEYS = ['status'];
function mergeServerOwnedStudentKeys(extra, stored) {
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

module.exports = { mergeServerOwnedStudentKeys, SERVER_OWNED_STUDENT_KEYS, CLIENT_EDITABLE_STUDENT_KEYS };
