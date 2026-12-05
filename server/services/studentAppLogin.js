'use strict';
// Rahbar qarori (2026-12-05): Student App login/parolini SOTUV MENEJERI beradi — o'zi olib kelgan (lid menejeri
// o'zi bo'lgan) o'quvchiga; ROP — o'z jamoasi (leadBoard.scopeFor ko'rish doirasi), admin / boshqaruvchi /
// qabulxona (realRole administrator → role admin) — hammasi. Boshqa rollar 403.
// Parol faqat bcrypt hash sifatida extra_data.passwordHash'ga yoziladi; javob, log yoki state'da hech qachon
// ochiq qaytarilmaydi. Login noyob: boshqa o'quvchi va xodim (users.email, hr_employees.login) bilan to'qnashmaydi.
const bcrypt = require('bcryptjs');
const leadBoard = require('./leadBoard');
const { loginKey } = require('./hrAccess');

const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const FULL_ROLES = new Set(['admin', 'boshliq']);
const ROLES = new Set(['admin', 'boshliq', 'rop', 'sales_manager']);

// Standart taklif (xodimlardagi kabi): login = telefon (+998XXXXXXXXX), parol = telefonning oxirgi 4 raqami
function phoneLogin(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    if (d.length === 9) return `+998${d}`;
    if (d.length === 10 && d.startsWith('0')) return `+998${d.slice(1)}`;
    if (d.length === 12 && d.startsWith('998')) return `+${d}`;
    return '';
}
function suggestion(phone) {
    const d = String(phone || '').replace(/\D/g, '');
    return { login: phoneLogin(phone), passwordHint: d.length >= 4 ? 'telefonning oxirgi 4 raqami' : '' };
}

// Sotuv menejerining CRM sales_managers id'si (user_sales_manager_links)
async function linkedManagerId(client, user) {
    const { rows } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [String(user.id)]);
    return rows.length === 1 ? rows[0].manager_id || '' : '';
}

// O'quvchining menejeri: bog'langan lid menejeri (asosiy manba, students roster/profil bilan bir xil), bo'lmasa extra.managerId
async function studentManagerId(client, row) {
    const ref = row.extra_data?.leadRef;
    if (ref?.id) {
        const { rows } = await client.query('SELECT manager_id FROM leads WHERE id = $1 AND language = $2 AND deleted_at IS NULL LIMIT 1',
            [String(ref.id), String(ref.lang || '')]);
        if (rows[0]) return rows[0].manager_id || '';
    }
    return String(row.extra_data?.managerId || '');
}

async function assertCanManage(client, pool, user, row) {
    if (!ROLES.has(user?.role)) throw fail("Ilovaga login berishga ruxsat yo'q", 403);
    if (FULL_ROLES.has(user.role)) return;
    const managerId = await studentManagerId(client, row);
    if (user.role === 'sales_manager') {
        const own = await linkedManagerId(client, user);
        if (!own) throw fail("Sotuv menejeri CRM profiliga bog'lanmagan", 403);
        if (!managerId || managerId !== own) throw fail("Bu o'quvchi sizga biriktirilmagan", 403);
        return;
    }
    // ROP — o'z jamoasi (jamoalar sozlanmagan bo'lsa hammasi — leadBoard bilan bir xil)
    const scope = await leadBoard.scopeFor(pool, user);
    if (!leadBoard.leadInScope(scope, { managerId })) throw fail("Bu o'quvchi sizning jamoangizda emas", 403);
}

// Login boshqa o'quvchi yoki xodimda bandmi (katta-kichik harf farqsiz; telefon-loginlar oxirgi 9 raqam bo'yicha)
async function loginTaken(client, login, studentId) {
    const key = loginKey(login);
    const lower = login.toLowerCase();
    const { rows: st } = await client.query(`SELECT id, extra_data->>'login' AS login FROM students
        WHERE id <> $1 AND COALESCE(extra_data->>'login', '') <> ''`, [studentId]);
    if (st.some(r => String(r.login).trim().toLowerCase() === lower || loginKey(r.login) === key)) return 'student';
    const { rows: us } = await client.query("SELECT email FROM users WHERE role <> 'student' AND COALESCE(email, '') <> ''");
    if (us.some(r => String(r.email).trim().toLowerCase() === lower || loginKey(r.email) === key)) return 'staff';
    const { rows: hr } = await client.query("SELECT login FROM hr_employees WHERE COALESCE(login, '') <> ''");
    if (hr.some(r => String(r.login).trim().toLowerCase() === lower || loginKey(r.login) === key)) return 'staff';
    return '';
}

function publicState(id, extra) {
    return { id, login: extra.login || '', hasAppPassword: !!extra.passwordHash, appLoginAt: extra.appLoginAt || null, appLoginByName: extra.appLoginByName || '' };
}

function createService({ pool }) {
    async function get(studentId, user) {
        const client = await pool.connect();
        try {
            const { rows: [row] } = await client.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1', [String(studentId || '')]);
            if (!row) throw fail("O'quvchi topilmadi", 404);
            await assertCanManage(client, pool, user, row);
            return { ...publicState(row.id, row.extra_data || {}), suggestion: suggestion(row.phone) };
        } finally { client.release(); }
    }

    async function set(studentId, body, user) {
        const login = typeof body?.login === 'string' ? body.login.trim() : '';
        const password = typeof body?.password === 'string' ? body.password : '';
        const courseId = body?.platformCourseId === undefined ? undefined : (body.platformCourseId ? String(body.platformCourseId).slice(0, 120) : null);
        if (!login) throw fail('Login kiriting');
        if (login.length > 64 || /\s/.test(login)) throw fail("Login bo'sh joysiz, 64 belgigacha bo'lsin");
        if (password && password.length < 4) throw fail("Parol kamida 4 ta belgi bo'lsin");
        if (password.length > 128) throw fail('Parol juda uzun');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            // Bir vaqtda ikki menejer bir xil login bersa — biri 409 olsin
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['student-app-login']);
            const { rows: [row] } = await client.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1 FOR UPDATE', [String(studentId || '')]);
            if (!row) throw fail("O'quvchi topilmadi", 404);
            await assertCanManage(client, pool, user, row);
            const extra = row.extra_data && typeof row.extra_data === 'object' ? row.extra_data : {};
            if (!password && !extra.passwordHash) throw fail("Parol kamida 4 ta belgi bo'lsin");
            if (await loginTaken(client, login, row.id)) throw fail('Bu login band — boshqa login kiriting', 409, 'LOGIN_TAKEN');
            const patch = { login, appLoginAt: new Date().toISOString(), appLoginBy: String(user.id), appLoginByName: String(user.name || user.email || '') };
            if (password) patch.passwordHash = bcrypt.hashSync(password, 10);
            if (courseId !== undefined) patch.platformCourseId = courseId;
            await client.query("UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb) || $2::jsonb WHERE id = $1", [row.id, JSON.stringify(patch)]);
            // Parol almashtirildi — eski ilova sessiyalari bekor (o'quvchi yangi parol bilan qayta kiradi)
            if (password && extra.passwordHash) await client.query('DELETE FROM sessions WHERE user_id = $1', [row.id]);
            await client.query('COMMIT');
            return { ok: true, ...publicState(row.id, { ...extra, ...patch }), passwordChanged: !!password };
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            throw err;
        } finally { client.release(); }
    }
    return { get, set };
}

module.exports = { createService, phoneLogin, suggestion };
