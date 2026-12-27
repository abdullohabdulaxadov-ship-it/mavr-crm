'use strict';
// Markazning rasmiy dam olish kunlari (yakshanbadan tashqari). Yangi bayram — shu ro'yxatga bitta qator (from/to ichiga kiradi).
// Bu kunlari: ish kuni emas (kechikish/kelmagan kun jarimasi yo'q), bot dars va ish eslatmalari yubormaydi, davomat so'ralmaydi.
// DIQQAT: o'quvchi to'lovi va maosh hisobi (studyGroups.lessonDates / isLessonDate) bu ro'yxatga QARAMAYDI — pul o'zgarmaydi.
// Shu ro'yxat brauzerda (js/jamoa/core.js HOLIDAYS, js/v2Ops.js) va Student App'da (mavr-app server/logic.js) ham bor — birga yangilanadi.
const HOLIDAYS = [
    { from: '2026-12-31', to: '2027-01-03', title: 'Qishki dam olish kunlari' }, // Abdulloh, 2026-12-28
];
const holidayOf = date => HOLIDAYS.find(h => h.from <= String(date) && String(date) <= h.to) || null;
const isHoliday = date => Boolean(holidayOf(date));
module.exports = { HOLIDAYS, holidayOf, isHoliday };
