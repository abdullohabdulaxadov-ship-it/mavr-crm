'use strict';
// Rahbar qarori (2026-12-05): HR'da bor, lekin kirish akkaunti (users) YO'Q faol ODDIY xodimlarga akkaunt avtomatik
// yaratiladi: login = telefon (+998XXXXXXXXX), parol = telefonning oxirgi 4 raqami, rol = HR lavozimiga mos.
// Admin-only migratsiya (routes/adminMigrations.js): avval preview, keyin faqat preview'dagi id'lar bilan apply.
// Idempotent: akkaunti bor xodim qayta yaratilmaydi; mavjud akkauntlarga tegilmaydi.
// Parol javobda, logda yoki state'da HECH QACHON ko'rsatilmaydi.
const { randomUUID } = require('crypto');
const bcrypt = require('bcryptjs');
const A = require('./hrAccess');
const TEAM_AV = require('./teamAvatar');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const MAIN_TEACHER_ROLES = ['oqituvchi', 'ingliz-oqituvchi', 'rus-oqituvchi'];
// js/app.js hrRoleToLoginRole bilan bir xil xarita
function loginRoleOf(role) {
    if (role === 'rop') return 'rop';
    if (role === 'sotuv-menejeri' || role === 'sotuv_menejeri') return 'sales_manager';
    if (role === 'yordamchi') return 'yordamchi';
    if (MAIN_TEACHER_ROLES.includes(role)) return 'teacher';
    if (role === 'targetolog') return 'targetolog';
    if (role === 'administrator') return 'administrator';
    if (role === 'boshqaruvchi') return 'boshqaruvchi';
    if (role === 'tozalovchi') return 'tozalovchi';
    if (role === 'hr' || role === 'hr-menejer') return 'hr';
    if (role === 'admin') return 'admin';
    return 'employee';
}
// Avto yaratiladigan (oddiy) akkaunt rollari: ustoz, yordamchi, sotuv, tozalovchi, targetolog
const AUTO_ROLES = Object.freeze(['teacher', 'yordamchi', 'sales_manager', 'tozalovchi', 'targetolog']);

function phoneLogin(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    if (d.length === 9) return `+998${d}`;
    if (d.length === 10 && d.startsWith('0')) return `+998${d.slice(1)}`;
    if (d.length === 12 && d.startsWith('998')) return `+${d}`;
    return '';
}

async function preview(pool) {
    const { rows: emps } = await pool.query('SELECT id, name, first_name, last_name, role, login, phone, status, gender, avatar FROM hr_employees ORDER BY name');
    const { rows: users } = await pool.query("SELECT email, role FROM users WHERE role <> 'student'");
    const idx = await A.loadAccountIndex(pool);
    const linked = new Set((await pool.query('SELECT manager_id FROM user_sales_manager_links')).rows.map(r => r.manager_id));
    const accKeys = new Set(users.map(u => A.loginKey(u.email)).filter(Boolean));
    // Telefon-login kaliti → shu kalitga ega xodimlar (login yoki telefon bo'yicha)
    const empByKey = new Map();
    for (const e of emps) for (const k of new Set([A.loginKey(e.login), A.loginKey(phoneLogin(e.phone))].filter(Boolean))) {
        if (!empByKey.has(k)) empByKey.set(k, []);
        empByKey.get(k).push(e.id);
    }
    const rows = [];
    for (const e of emps) {
        const role = loginRoleOf(e.role);
        const login = phoneLogin(e.phone);
        const key = login ? A.loginKey(login) : '';
        const base = { id: e.id, name: e.name, position: e.role, phone: e.phone || '', login, role, password: "telefonning oxirgi 4 raqami" };
        let reason = '';
        const hasAccount = (A.loginKey(e.login) && accKeys.has(A.loginKey(e.login))) || (key && accKeys.has(key));
        if (hasAccount) reason = 'allaqachon akkaunti bor';
        else if (linked.has(e.id)) reason = "allaqachon akkaunti bor (sotuv menejeri bog'lanishi)";
        else if ((e.status || 'active') !== 'active') reason = 'nofaol';
        else if (!AUTO_ROLES.includes(role) || !A.hrCanManage(A.fromRow(e), idx)) reason = 'imtiyozli yoki aniqlanmagan lavozim — avto yaratilmaydi';
        else if (!String(e.phone || '').trim()) reason = "telefon yo'q";
        else if (!login) reason = "telefon noto'g'ri";
        else if ((empByKey.get(key) || []).some(id => id !== e.id)) reason = 'login boshqa xodimda band';
        rows.push({ ...base, action: reason ? 'skip' : 'create', reason });
    }
    return {
        create: rows.filter(r => r.action === 'create'),
        skip: rows.filter(r => r.action === 'skip'),
        note: "Parol: telefonning oxirgi 4 raqami (javobda ko'rsatilmaydi). Mavjud akkauntlarga tegilmaydi.",
    };
}

async function apply(pool, ids) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string')) throw fail("ids ro'yxati noto'g'ri");
    const want = new Set(ids);
    const { create } = await preview(pool);
    const todo = create.filter(r => want.has(r.id));
    const created = [], skipped = [];
    for (const r of todo) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const { rows: [e] } = await client.query('SELECT id, name, gender, avatar, status FROM hr_employees WHERE id = $1 FOR UPDATE', [r.id]);
            const digits9 = r.login.replace(/\D/g, '').slice(-9);
            const { rows: taken } = await client.query(
                `SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) OR (email ~ '^[+0-9 ().-]+$' AND RIGHT(REGEXP_REPLACE(email, '[^0-9]', '', 'g'), 9) = $2) LIMIT 1`, [r.login, digits9]);
            if (!e || (e.status || 'active') !== 'active' || taken.length) { await client.query('ROLLBACK'); skipped.push({ id: r.id, reason: taken.length ? 'allaqachon akkaunti bor' : "o'zgargan" }); continue; }
            const uid = randomUUID();
            const pw = r.login.replace(/\D/g, '').slice(-4);
            const avatar = TEAM_AV.isRealAvatar(e.avatar) && !String(e.avatar).startsWith('data:') ? e.avatar : TEAM_AV.pickTeamAvatar(e.id, TEAM_AV.guessGender(e.name, e.gender));
            await client.query('INSERT INTO users (id, name, email, password_hash, role, avatar) VALUES ($1,$2,$3,$4,$5,$6)',
                [uid, e.name, r.login, bcrypt.hashSync(pw, 10), r.role, avatar]);
            if (r.role === 'sales_manager') await client.query(`INSERT INTO user_sales_manager_links (user_id, manager_id) VALUES ($1, $2)
                ON CONFLICT (user_id) DO UPDATE SET manager_id = EXCLUDED.manager_id`, [uid, e.id]);
            await client.query('UPDATE hr_employees SET login = $2 WHERE id = $1', [e.id, r.login]);
            await client.query('COMMIT');
            created.push({ id: r.id, name: r.name, login: r.login, role: r.role });
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            if (err.code === '23505') skipped.push({ id: r.id, reason: 'login band' }); else throw err;
        } finally { client.release(); }
    }
    if (created.length) {
        try { require('../middleware/auth').invalidateHrStatusCache(); } catch { /* ixtiyoriy */ }
        try { require('./salaryV2').invalidate(); } catch { /* ixtiyoriy */ }
    }
    return { created, skipped, notRequested: ids.filter(id => !todo.some(r => r.id === id)) };
}

module.exports = { preview, apply, loginRoleOf, phoneLogin, AUTO_ROLES };
