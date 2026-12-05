'use strict';
// HR ruxsatining YAGONA qoidasi — RUXSAT RO'YXATI (allowlist). HR (admin/boshqaruvchi bo'lmagan) faqat «oddiy»
// xodimlarni boshqaradi. Ishlatadiganlar: db.js guardHrPrivilegedEmployees (PATCH /api/state hrEmployees),
// routes/auth.js create-user va sync-roles, services/hrV2.js sessiya tugatish va xodim kartochkasi, state.js
// (UI uchun hrLockedIds). Taqiqlar ro'yxati emas: yangi/noma'lum maosh turi yoki akkaunt roli avtomatik «oddiy emas».
//
// Oddiy xodim = HAMMASI bajarilsa:
//   1) maosh turi (js/salaryRules.js salaryKindOf — /api/v2/salary bilan aynan bir xil, ism VA rol) ORDINARY_KINDS da
//      ('' — turi aniqlanmagan, maosh bermaydi — ham oddiy); firstName+lastName birikmasi ham shu qoidaga tushadi;
//   2) lavozim matni imtiyozli/himoyalangan (admin, boshqaruvchi, qabulxona, ROP, HR) yozuvlardan biri emas;
//   3) login (hrLoginKey qoidasi: telefon — oxirgi 9 raqam, boshqasi — kichik harf) bo'yicha topilgan BARCHA users
//      akkauntlari roli ORDINARY_ACCOUNT_ROLES da; 'admin' logini (asosiy admin) — hech qachon oddiy emas;
//   4) name/role/login/firstName/lastName — satr (yoki yo'q). Boshqa tur — oddiy emas.
const R = require('../../js/salaryRules');
const RM = require('../../js/roleMenu');

const ORDINARY_KINDS = Object.freeze(['', 'sotuv', 'ustoz', 'yordamchi', 'tozalovchi']);
const ORDINARY_ACCOUNT_ROLES = Object.freeze(['teacher', 'sales_manager', 'employee', 'targetolog', 'yordamchi', 'tozalovchi']);
const DENY = Object.freeze({
    error: "HR faqat oddiy xodimlarni boshqaradi: rahbar, boshqaruvchi, qabulxona, ROP va HR xodimlari (yozuvi va akkaunti) HR uchun yopiq",
    code: 'HR_NOT_ORDINARY',
});

function loginKey(login) {
    const raw = String(login || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (/^[+\d\s().-]+$/.test(raw) && digits.length >= 9) return 'p:' + digits.slice(-9);
    return raw ? 'l:' + raw.toLowerCase() : '';
}
const MAIN_ADMIN_KEY = loginKey('admin');
const isTextOrMissing = v => v === undefined || v === null || typeof v === 'string';

// users akkauntlari indeksi: login kaliti → rollar to'plami (asosiy admin doim bor)
async function loadAccountIndex(db) {
    const { rows } = await db.query("SELECT email, role FROM users WHERE role <> 'student'");
    const idx = new Map();
    for (const r of rows) {
        const k = loginKey(r.email);
        if (!k) continue;
        if (!idx.has(k)) idx.set(k, new Set());
        idx.get(k).add(String(r.role || ''));
    }
    if (!idx.has(MAIN_ADMIN_KEY)) idx.set(MAIN_ADMIN_KEY, new Set());
    idx.get(MAIN_ADMIN_KEY).add('admin');
    return idx;
}

const isOrdinaryAccountRole = role => typeof role === 'string' && ORDINARY_ACCOUNT_ROLES.includes(role);
// Login bo'yicha akkaunt(lar) oddiymi (akkaunt yo'q — oddiy; asosiy admin logini — yo'q)
function accountOrdinary(login, idx) {
    if (!isTextOrMissing(login)) return false;
    const k = loginKey(login);
    if (!k) return true;
    if (k === MAIN_ADMIN_KEY) return false;
    const roles = idx.get(k);
    return !roles || [...roles].every(isOrdinaryAccountRole);
}
function roleTextOrdinary(role) {
    if (!isTextOrMissing(role)) return false;
    if (RM.isPrivilegedRole(role) || RM.isHrProtectedRole(role)) return false;
    return !R.normName(role || '').split(' ').includes('hr');
}

// YAGONA funksiya: rec — HR yozuvi ({ name, role, login, firstName?, lastName? }), idx — loadAccountIndex natijasi
function hrCanManage(rec, idx) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) return false;
    if (!['name', 'role', 'login', 'firstName', 'lastName'].every(k => isTextOrMissing(rec[k]))) return false;
    if (!ORDINARY_KINDS.includes(R.salaryKindOf(rec))) return false;
    const fl = `${rec.firstName || ''} ${rec.lastName || ''}`.trim();
    if (fl && !ORDINARY_KINDS.includes(R.salaryKindOf({ name: fl, role: rec.role }))) return false;
    if (!roleTextOrdinary(rec.role)) return false;
    return accountOrdinary(rec.login, idx);
}

// hr_employees qatori (snake_case) → hrCanManage kirishi
const fromRow = r => r && ({ name: r.name, role: r.role, login: r.login, firstName: r.first_name, lastName: r.last_name });

module.exports = {
    ORDINARY_KINDS, ORDINARY_ACCOUNT_ROLES, DENY, loginKey, loadAccountIndex,
    isOrdinaryAccountRole, accountOrdinary, roleTextOrdinary, hrCanManage, fromRow,
};
