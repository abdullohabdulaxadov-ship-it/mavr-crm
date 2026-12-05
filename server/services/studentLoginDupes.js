'use strict';
// Admin migratsiya preview (faqat ko'rsatish, mustaqil QA 2026-12-05): bir xil Student App login kalitiga
// (hrAccess.loginKey — telefon: oxirgi 9 raqam, matn: kichik harf) ega o'quvchilar. Bunday login bilan kirish
// endi AMBIGUOUS_LOGIN (409) beradi — admin har guruhda bittasidan boshqasiga PUT /api/students/:id/app-login
// orqali boshqa login beradi. Xodim logini bilan to'qnashuvlar ham ko'rsatiladi. Parol/hash qaytarilmaydi.
const { loginKey } = require('./hrAccess');

async function preview(db) {
    const { rows } = await db.query(`SELECT id, name, phone, extra_data->>'login' AS login,
        COALESCE(extra_data->>'status', '') AS status, (extra_data->>'isStaffDemo') = 'true' AS demo
        FROM students WHERE COALESCE(extra_data->>'login', '') <> '' ORDER BY id`);
    const groups = new Map();
    for (const r of rows) {
        const k = loginKey(r.login);
        if (!k) continue;
        if (!groups.has(k)) groups.set(k, []);
        groups.get(k).push({ id: r.id, name: r.name || '', phone: r.phone || '', login: r.login, status: r.status, isStaffDemo: !!r.demo });
    }
    const staff = new Set();
    const { rows: us } = await db.query("SELECT email FROM users WHERE role <> 'student' AND COALESCE(email, '') <> ''");
    for (const u of us) staff.add(loginKey(u.email));
    const { rows: hr } = await db.query("SELECT login FROM hr_employees WHERE COALESCE(login, '') <> ''").catch(() => ({ rows: [] }));
    for (const h of hr) staff.add(loginKey(h.login));
    const duplicates = [...groups.entries()].filter(([, list]) => list.length > 1)
        .map(([key, students]) => ({ key, students }));
    const staffClashes = [...groups.entries()].filter(([k]) => staff.has(k))
        .map(([key, students]) => ({ key, students }));
    return { totalWithLogin: rows.length, duplicateGroups: duplicates.length, duplicates, staffClashCount: staffClashes.length, staffClashes,
        note: "Faqat ko'rsatish. Har guruhda bittasidan boshqa o'quvchilarga «Ilovaga login berish» orqali boshqa login bering." };
}

module.exports = { preview };
