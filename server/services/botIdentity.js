// Telegram bot: foydalanuvchini tanish, rolini aniqlash va holatini saqlash.
//
// Botga kirish faqat telefon raqami orqali: odam «Raqamni yuborish» tugmasini bosadi, raqam
// CRM'dagi HR xodimi / foydalanuvchi / o'quvchi yozuvlaridan qidiriladi. Topilmasa botdan
// hech qanday ma'lumot ko'rinmaydi. Topilsa `bot_users` jadvaliga bog'lanadi va uning roli
// CRM'dan olinadi — CRM'da rol o'zgarsa, bot menyusi keyingi murojaatda o'zi yangilanadi.
//
// Rollar CRM'da ikki joyda yashaydi va nomlari har xil:
//   users.role        — admin, boshliq, rop, sales_manager, teacher, employee, targetolog
//   hr_employees.role — rop, sotuv-menejeri, oqituvchi, ingliz-oqituvchi, rus-oqituvchi,
//                       yordamchi, head-of-teachers, marketolog, targetolog
// Shu sabab ikkalasi ham bitta «bot roli»ga keltiriladi: admin | rop | sales | teacher | employee | student.

const { pool } = require('../db');

const BOT_ROLES = ['admin', 'rop', 'sales', 'teacher', 'assistant', 'reception', 'employee', 'student'];

const BOT_ROLE_LABELS = {
    admin: 'Rahbariyat', rop: 'Sotuv bo\'limi rahbari', sales: 'Sotuv menejeri',
    teacher: 'O\'qituvchi', employee: 'Xodim', student: 'O\'quvchi',
    reception: 'Qabulxona administratori', assistant: 'Yordamchi ustoz',
};

// hr_employees.role → bot roli
const HR_ROLE_TO_BOT = {
    rop: 'rop',
    'sotuv-menejeri': 'sales',
    oqituvchi: 'teacher',
    'ingliz-oqituvchi': 'teacher',
    'rus-oqituvchi': 'teacher',
    // Yordamchi ustoz — o'z menyusi: mashg'ulotlari + guruhlari (2026-12-03)
    yordamchi: 'assistant',
    'head-of-teachers': 'teacher',
    marketolog: 'employee',
    targetolog: 'employee',
    // 5-vazifa
    boshqaruvchi: 'admin',
    // Qabulxona: sotuv va akademik bo'lim menyusi (HR/analitika ma'lumotisiz)
    administrator: 'reception',
};

// users.role → bot roli ('boshliq' — CRM'dagi rahbar roli, admin bilan bir xil huquq)
const USER_ROLE_TO_BOT = {
    admin: 'admin', boshliq: 'admin', rop: 'rop', sales_manager: 'sales',
    teacher: 'teacher', employee: 'employee', targetolog: 'employee', student: 'student',
    // 5-vazifa: Boshqaruvchi — rahbariyat menyusi; Administrator — xodim menyusi (botdagi
    // rahbariyat hisobotida davomat va sotuv tahlili bor — ular HR / Analitika ma'lumoti)
    boshqaruvchi: 'admin', administrator: 'reception',
    // Yordamchi ustoz — o'z menyusi (mashg'ulotlar, eslatmalar)
    yordamchi: 'assistant',
};

// ── Jadvallar ───────────────────────────────────────────────────────────────
async function initBotSchema() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS bot_users (
            telegram_id  BIGINT PRIMARY KEY,
            chat_id      BIGINT NOT NULL,
            phone        TEXT NOT NULL DEFAULT '',
            phone_key    TEXT NOT NULL DEFAULT '',
            kind         TEXT NOT NULL DEFAULT '',
            role         TEXT NOT NULL DEFAULT '',
            employee_id  TEXT NOT NULL DEFAULT '',
            student_id   TEXT NOT NULL DEFAULT '',
            user_id      TEXT NOT NULL DEFAULT '',
            name         TEXT NOT NULL DEFAULT '',
            username     TEXT NOT NULL DEFAULT '',
            active       BOOLEAN NOT NULL DEFAULT TRUE,
            blocked      BOOLEAN NOT NULL DEFAULT FALSE,
            state        JSONB NOT NULL DEFAULT '{}'::jsonb,
            linked_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    await pool.query("ALTER TABLE bot_users ADD COLUMN IF NOT EXISTS link_method TEXT NOT NULL DEFAULT 'phone'");
    await pool.query('CREATE INDEX IF NOT EXISTS bot_users_user_idx ON bot_users (user_id)');
    await pool.query('CREATE INDEX IF NOT EXISTS bot_users_student_idx ON bot_users (student_id)');
    await pool.query('CREATE INDEX IF NOT EXISTS bot_users_phone_key_idx ON bot_users (phone_key)');
    await pool.query('CREATE INDEX IF NOT EXISTS bot_users_role_idx ON bot_users (role)');
    await pool.query('CREATE INDEX IF NOT EXISTS bot_users_employee_idx ON bot_users (employee_id)');
    // Bot qo'shilgan korporativ guruhlar (motivatsion xabar va sotuv g'alabalari uchun)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS bot_groups (
            chat_id    BIGINT PRIMARY KEY,
            title      TEXT NOT NULL DEFAULT '',
            kind       TEXT NOT NULL DEFAULT '',
            active     BOOLEAN NOT NULL DEFAULT TRUE,
            added_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        )
    `);
    // Yuborilgan avtomatik xabarlar — bir xil eslatma ikki marta ketmasligi uchun (idempotentlik)
    await pool.query(`
        CREATE TABLE IF NOT EXISTS bot_sent (
            kind       TEXT NOT NULL,
            dedupe_key TEXT NOT NULL,
            chat_id    BIGINT NOT NULL DEFAULT 0,
            sent_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
            PRIMARY KEY (kind, dedupe_key)
        )
    `);
    await pool.query('CREATE INDEX IF NOT EXISTS bot_sent_at_idx ON bot_sent (sent_at)');
}

// ── Telefon ─────────────────────────────────────────────────────────────────
// Solishtirish oxirgi 9 raqam bo'yicha: CRM'da raqamlar «+998 90 123 45 67», «998901234567»,
// «901234567» kabi turli ko'rinishda kiritilgan.
function phoneKeyOf(raw) {
    const digits = String(raw || '').replace(/\D/g, '');
    return digits.length >= 9 ? digits.slice(-9) : '';
}

function prettyPhone(raw) {
    const key = phoneKeyOf(raw);
    return key ? `+998${key}` : String(raw || '');
}

// ── CRM'dan odamni topish ───────────────────────────────────────────────────
// Tartib: HR xodimi → CRM foydalanuvchisi → o'quvchi. Xodim topilsa, unga tegishli
// foydalanuvchi yozuvi ham qidiriladi (rol admin/boshliq bo'lsa u ustun turadi).
async function findPersonByPhone(rawPhone) {
    const key = phoneKeyOf(rawPhone);
    if (!key) return null;
    const like = `%${key}`;

    const emp = await pool.query(`
        SELECT e.id, e.name, e.role, e.status, e.login, e.phone, l.user_id AS linked_user_id
        FROM hr_employees e
        LEFT JOIN user_sales_manager_links l ON l.manager_id = e.id
        WHERE regexp_replace(COALESCE(e.phone, ''), '\\D', '', 'g') LIKE $1
           OR regexp_replace(COALESCE(e.login, ''), '\\D', '', 'g') LIKE $1
        ORDER BY (e.status = 'active') DESC
        LIMIT 1
    `, [like]);

    const usr = await pool.query(`
        SELECT id, name, role, phone, email
        FROM users
        WHERE regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') LIKE $1
           OR regexp_replace(COALESCE(email, ''), '\\D', '', 'g') LIKE $1
        ORDER BY (role IN ('admin', 'boshliq')) DESC
        LIMIT 1
    `, [like]);

    const employee = emp.rows[0] || null;
    let user = usr.rows[0] || null;
    if (!user && employee?.linked_user_id) {
        const linked = await pool.query('SELECT id, name, role, phone, email FROM users WHERE id = $1', [employee.linked_user_id]);
        user = linked.rows[0] || null;
    }

    if (employee || user) {
        const userRole = user ? USER_ROLE_TO_BOT[user.role] : '';
        const hrRole = employee ? HR_ROLE_TO_BOT[employee.role] : '';
        // Rahbariyat roli har doim ustun; aks holda HR lavozimi (u aniqroq), bo'lmasa login roli
        const role = (userRole === 'admin' ? 'admin' : (hrRole || userRole || 'employee'));
        const active = employee ? employee.status === 'active' : true;
        return {
            kind: 'employee',
            role,
            employeeId: employee?.id || '',
            userId: user?.id || '',
            studentId: '',
            name: employee?.name || user?.name || '',
            hrRole: employee?.role || '',
            userRole: user?.role || '',
            active,
            phone: prettyPhone(employee?.phone || user?.phone || rawPhone),
        };
    }

    const std = await pool.query(`
        SELECT id, name, phone, group_name, subject
        FROM students
        WHERE regexp_replace(COALESCE(phone, ''), '\\D', '', 'g') LIKE $1
        LIMIT 1
    `, [like]);
    const student = std.rows[0];
    if (student) {
        return {
            kind: 'student', role: 'student', employeeId: '', userId: '', studentId: student.id,
            name: student.name || '', hrRole: '', userRole: '', active: true, phone: prettyPhone(student.phone || rawPhone),
        };
    }
    return null;
}

// CRM'dagi rol o'zgargan bo'lsa yangilaydi (har murojaatda chaqiriladi — arzon, bitta so'rov)
// Telefon raqamisiz (bir martalik havola orqali) ulanish uchun: CRM hisobi bo'yicha shaxs.
// Telegram raqami CRM'dagi raqamdan farq qilishi mumkin — shuning uchun raqam solishtirilmaydi.
async function findPersonByUserId(userId) {
    if (!userId) return null;
    const usr = await pool.query('SELECT id, name, role, phone, email FROM users WHERE id = $1', [userId]);
    const user = usr.rows[0];
    if (!user) return null;
    const emp = await pool.query(`
        SELECT e.id, e.name, e.role, e.status, e.phone FROM hr_employees e
        WHERE (COALESCE(e.login, '') <> '' AND lower(e.login) = lower($1))
           OR e.id IN (SELECT manager_id FROM user_sales_manager_links WHERE user_id = $2)
        ORDER BY (e.status = 'active') DESC LIMIT 1
    `, [user.email || '', user.id]).catch(() => ({ rows: [] }));
    const employee = emp.rows[0] || null;
    const userRole = USER_ROLE_TO_BOT[user.role] || '';
    const hrRole = employee ? HR_ROLE_TO_BOT[employee.role] : '';
    return {
        kind: 'employee',
        role: userRole === 'admin' ? 'admin' : (hrRole || userRole || 'employee'),
        employeeId: employee?.id || '', userId: user.id, studentId: '',
        name: employee?.name || user.name || '', hrRole: employee?.role || '', userRole: user.role || '',
        active: employee ? employee.status === 'active' : true,
        phone: prettyPhone(employee?.phone || user.phone || ''),
    };
}

async function findPersonByStudentId(studentId) {
    if (!studentId) return null;
    const { rows } = await pool.query('SELECT id, name, phone FROM students WHERE id = $1', [studentId]);
    const st = rows[0];
    if (!st) return null;
    return { kind: 'student', role: 'student', employeeId: '', userId: '', studentId: st.id, name: st.name || '',
        hrRole: '', userRole: '', active: true, phone: prettyPhone(st.phone || '') };
}

async function refreshPerson(botUser) {
    if (!botUser) return botUser;
    // Havola orqali ulanganlar (link_method='token') hisob ID si bo'yicha, eskilar — raqam bo'yicha yangilanadi
    let person;
    if (botUser.link_method === 'token') {
        person = botUser.kind === 'student' ? await findPersonByStudentId(botUser.student_id) : await findPersonByUserId(botUser.user_id);
    } else {
        if (!botUser.phone_key) return botUser;
        person = await findPersonByPhone(botUser.phone_key);
    }
    if (!person) {
        // CRM'dan o'chirilgan: bog'lanish saqlanadi, lekin faolsiz
        if (botUser.active) await pool.query('UPDATE bot_users SET active = FALSE, updated_at = NOW() WHERE telegram_id = $1', [botUser.telegram_id]);
        return { ...botUser, active: false };
    }
    const same = botUser.role === person.role && botUser.employee_id === person.employeeId
        && botUser.student_id === person.studentId && botUser.user_id === person.userId
        && botUser.active === person.active && botUser.name === person.name;
    if (same) return botUser;
    const { rows } = await pool.query(`
        UPDATE bot_users SET role = $2, kind = $3, employee_id = $4, student_id = $5, user_id = $6,
            name = $7, active = $8, updated_at = NOW()
        WHERE telegram_id = $1 RETURNING *
    `, [botUser.telegram_id, person.role, person.kind, person.employeeId, person.studentId, person.userId, person.name, person.active]);
    return rows[0] || botUser;
}

// ── bot_users ───────────────────────────────────────────────────────────────
async function getBotUser(telegramId) {
    const { rows } = await pool.query('SELECT * FROM bot_users WHERE telegram_id = $1', [telegramId]);
    return rows[0] || null;
}

async function linkBotUser({ telegramId, chatId, phone, username, person, method = 'phone' }) {
    const { rows } = await pool.query(`
        INSERT INTO bot_users (telegram_id, chat_id, phone, phone_key, kind, role, employee_id, student_id, user_id, name, username, active, blocked, state, link_method)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, FALSE, '{}'::jsonb, $13)
        ON CONFLICT (telegram_id) DO UPDATE SET
            chat_id = EXCLUDED.chat_id, phone = EXCLUDED.phone, phone_key = EXCLUDED.phone_key,
            kind = EXCLUDED.kind, role = EXCLUDED.role, employee_id = EXCLUDED.employee_id,
            student_id = EXCLUDED.student_id, user_id = EXCLUDED.user_id, name = EXCLUDED.name,
            username = EXCLUDED.username, active = EXCLUDED.active, blocked = FALSE, link_method = EXCLUDED.link_method,
            last_seen_at = NOW(), updated_at = NOW()
        RETURNING *
    `, [telegramId, chatId, prettyPhone(phone), phoneKeyOf(phone), person.kind, person.role,
        person.employeeId, person.studentId, person.userId, person.name, username || '', person.active, method]);
    require('./botGate').invalidate();
    return rows[0];
}

async function touchBotUser(telegramId, username) {
    await pool.query('UPDATE bot_users SET last_seen_at = NOW(), username = COALESCE(NULLIF($2, \'\'), username) WHERE telegram_id = $1',
        [telegramId, username || '']);
}

// Suhbat holati (ko'p qadamli oynalar uchun): { step, data }
async function setBotState(telegramId, state) {
    const { rows } = await pool.query('UPDATE bot_users SET state = $2::jsonb, updated_at = NOW() WHERE telegram_id = $1 RETURNING state',
        [telegramId, JSON.stringify(state || {})]);
    return rows[0]?.state || {};
}

async function markBlocked(telegramId, blocked = true) {
    await pool.query('UPDATE bot_users SET blocked = $2, updated_at = NOW() WHERE telegram_id = $1', [telegramId, blocked]);
    require('./botGate').invalidate();
}

async function unlinkBotUser(telegramId) {
    await pool.query('DELETE FROM bot_users WHERE telegram_id = $1', [telegramId]);
    require('./botGate').invalidate();
}

async function listBotUsers() {
    const { rows } = await pool.query('SELECT * FROM bot_users ORDER BY name, telegram_id');
    return rows;
}

// Xabar yuborish uchun: roli bo'yicha faol va bloklamagan foydalanuvchilar
async function recipientsByRole(roles) {
    const list = Array.isArray(roles) ? roles : [roles];
    const { rows } = await pool.query(
        'SELECT * FROM bot_users WHERE role = ANY($1) AND active AND NOT blocked ORDER BY name', [list]);
    return rows;
}

async function recipientByEmployeeId(employeeId) {
    if (!employeeId) return null;
    const { rows } = await pool.query(
        'SELECT * FROM bot_users WHERE employee_id = $1 AND active AND NOT blocked LIMIT 1', [employeeId]);
    return rows[0] || null;
}

async function recipientByStudentId(studentId) {
    if (!studentId) return null;
    const { rows } = await pool.query(
        'SELECT * FROM bot_users WHERE student_id = $1 AND active AND NOT blocked LIMIT 1', [studentId]);
    return rows[0] || null;
}

// ── Guruhlar ────────────────────────────────────────────────────────────────
async function upsertGroup(chatId, title, kind = '') {
    const { rows } = await pool.query(`
        INSERT INTO bot_groups (chat_id, title, kind) VALUES ($1, $2, $3)
        ON CONFLICT (chat_id) DO UPDATE SET title = EXCLUDED.title, active = TRUE, updated_at = NOW(),
            kind = COALESCE(NULLIF(EXCLUDED.kind, ''), bot_groups.kind)
        RETURNING *
    `, [chatId, title || '', kind || '']);
    return rows[0];
}

async function deactivateGroup(chatId) {
    await pool.query('UPDATE bot_groups SET active = FALSE, updated_at = NOW() WHERE chat_id = $1', [chatId]);
}

async function listGroups() {
    const { rows } = await pool.query('SELECT * FROM bot_groups ORDER BY title, chat_id');
    return rows;
}

// ── Takroriy xabarni to'sish ────────────────────────────────────────────────
// true — birinchi marta (yuborish mumkin), false — allaqachon yuborilgan
async function rememberSent(kind, dedupeKey, chatId = 0) {
    const { rowCount } = await pool.query(
        'INSERT INTO bot_sent (kind, dedupe_key, chat_id) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING',
        [String(kind), String(dedupeKey), chatId || 0]);
    return rowCount > 0;
}

async function wasSent(kind, dedupeKey) {
    const { rowCount } = await pool.query('SELECT 1 FROM bot_sent WHERE kind = $1 AND dedupe_key = $2 LIMIT 1', [String(kind), String(dedupeKey)]);
    return rowCount > 0;
}

async function forgetSent(kind, dedupeKey) {
    await pool.query('DELETE FROM bot_sent WHERE kind = $1 AND dedupe_key = $2', [String(kind), String(dedupeKey)]);
}

// 60 kundan eski yozuvlar kerak emas
async function cleanupSent() {
    await pool.query("DELETE FROM bot_sent WHERE sent_at < NOW() - INTERVAL '60 days' AND kind NOT LIKE 'staff-group-%'");
}

module.exports = {
    BOT_ROLES,
    BOT_ROLE_LABELS,
    HR_ROLE_TO_BOT,
    USER_ROLE_TO_BOT,
    initBotSchema,
    phoneKeyOf,
    prettyPhone,
    findPersonByPhone,
    findPersonByUserId,
    findPersonByStudentId,
    refreshPerson,
    getBotUser,
    linkBotUser,
    touchBotUser,
    setBotState,
    markBlocked,
    unlinkBotUser,
    listBotUsers,
    recipientsByRole,
    recipientByEmployeeId,
    recipientByStudentId,
    upsertGroup,
    deactivateGroup,
    listGroups,
    rememberSent,
    wasSent,
    forgetSent,
    cleanupSent,
};
