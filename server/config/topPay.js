'use strict';
// Rahbar va boshqaruvchi fiks oyliklari — FAQAT server tarafida (rahbar qarori 2026-12-05).
// js/salaryRules.js statik (loginsiz ochiq) fayl bo'lgani uchun bu summalar u yerda saqlanmaydi.
// /server/* papkasi statik berilmaydi (server/index.js YOPIQ_YOLLAR). Env bilan o'zgartirish mumkin:
// TOP_PAY_RAHBAR, TOP_PAY_BOSHQARUVCHI (musbat butun so'm). Noto'g'ri qiymat — standart.
const amount = (value, fallback) => {
    const n = Number(value);
    return Number.isSafeInteger(n) && n > 0 && n <= 1_000_000_000 ? n : fallback;
};
module.exports = Object.freeze({
    rahbar: amount(process.env.TOP_PAY_RAHBAR, 30000000),
    boshqaruvchi: amount(process.env.TOP_PAY_BOSHQARUVCHI, 20000000),
});
