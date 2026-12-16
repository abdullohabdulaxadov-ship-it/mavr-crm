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

// Ruxsat qarori — bitta joyda (PUT/GET app-login va state/profil sanitizatsiyasi aynan shundan foydalanadi).
// ctx: { allowed, full, own (sotuv menejerining manager id'si), scope (ROP ko'rish doirasi) }
async function manageContext(client, pool, user) {
    if (!ROLES.has(user?.role)) return { allowed: false };
    if (FULL_ROLES.has(user.role)) return { allowed: true, full: true };
    if (user.role === 'sales_manager') return { allowed: true, own: await linkedManagerId(client, user) };
    return { allowed: true, scope: await leadBoard.scopeFor(pool, user) };
}
// → '' (ruxsat bor) yoki rad etish sababi
function denyReason(ctx, user, managerId) {
    if (!ctx.allowed) return "Ilovaga login berishga ruxsat yo'q";
    if (ctx.full) return '';
    if (user.role === 'sales_manager') {
        if (!ctx.own) return "Sotuv menejeri CRM profiliga bog'lanmagan";
        if (!managerId || managerId !== ctx.own) return "Bu o'quvchi sizga biriktirilmagan";
        return '';
    }
    // ROP — o'z jamoasi (jamoalar sozlanmagan bo'lsa hammasi — leadBoard bilan bir xil)
    if (!leadBoard.leadInScope(ctx.scope, { managerId })) return "Bu o'quvchi sizning jamoangizda emas";
    return '';
}

async function assertCanManage(client, pool, user, row) {
    const ctx = await manageContext(client, pool, user);
    if (!ctx.allowed) throw fail(denyReason(ctx, user, ''), 403);
    if (ctx.full) return;
    const reason = denyReason(ctx, user, await studentManagerId(client, row));
    if (reason) throw fail(reason, 403);
}

// Ko'p o'quvchi uchun (GET /api/state, /api/state/core, lite, PATCH javobi): kim qaysi o'quvchining Student App
// login maydonlarini ko'ra oladi — assertCanManage bilan aynan bir xil qaror. → (studentId) => boolean
// O'quvchi menejeri SQL'da studentManagerId bilan bir xil: bog'langan (o'chirilmagan, tili mos) lid menejeri,
// lid topilmasa extra.managerId.
async function appLoginVisibility(pool, user) {
    const ctx = await manageContext(pool, pool, user);
    if (!ctx.allowed) return () => false;
    if (ctx.full || ctx.scope?.all) return () => true;
    if (user.role === 'sales_manager' && !ctx.own) return () => false;
    if (ctx.scope?.none) return () => false;
    const { rows } = await pool.query(`SELECT s.id, CASE WHEN COALESCE(s.extra_data->'leadRef'->>'id', '') <> '' AND l.found
            THEN COALESCE(l.manager_id, '') ELSE COALESCE(s.extra_data->>'managerId', '') END AS manager_id
        FROM students s LEFT JOIN LATERAL (SELECT TRUE AS found, manager_id FROM leads
            WHERE id = s.extra_data->'leadRef'->>'id' AND language = COALESCE(s.extra_data->'leadRef'->>'lang', '') AND deleted_at IS NULL LIMIT 1) l ON TRUE`);
    const ok = new Set(rows.filter(r => !denyReason(ctx, user, String(r.manager_id || ''))).map(r => r.id));
    return id => ok.has(id);
}

// Login boshqa o'quvchi yoki xodimda bandmi (katta-kichik harf farqsiz; telefon-loginlar oxirgi 9 raqam bo'yicha).
// Student App 2-QA: boshqa o'quvchining TELEFONI ham band hisoblanadi (o'quvchi telefoni = uning kelajakdagi avto logini).
async function loginTaken(client, login, studentId) {
    const key = loginKey(login);
    const lower = login.toLowerCase();
    const { rows: st } = await client.query(`SELECT id, extra_data->>'login' AS login, phone FROM students
        WHERE id <> $1 AND (COALESCE(extra_data->>'login', '') <> '' OR COALESCE(phone, '') <> '')`, [studentId]);
    if (st.some(r => (r.login && (String(r.login).trim().toLowerCase() === lower || loginKey(r.login) === key))
        || (key.startsWith('p:') && phoneLogin(r.phone) && loginKey(phoneLogin(r.phone)) === key))) return 'student';
    const { rows: us } = await client.query("SELECT email FROM users WHERE role <> 'student' AND COALESCE(email, '') <> ''");
    if (us.some(r => String(r.email).trim().toLowerCase() === lower || loginKey(r.email) === key)) return 'staff';
    const { rows: hr } = await client.query("SELECT login FROM hr_employees WHERE COALESCE(login, '') <> ''");
    if (hr.some(r => String(r.login).trim().toLowerCase() === lower || loginKey(r.login) === key)) return 'staff';
    return '';
}

async function staffName(client, user) {
    const { rows: [u] } = await client.query('SELECT name, email FROM users WHERE id = $1', [String(user?.id || '')]).catch(() => ({ rows: [] }));
    const own = String(u?.name || '').trim();
    if (own && own !== String(u?.email || '').trim()) return own;
    const key = loginKey(u?.email || user?.email || '');
    if (key) {
        const { rows: hr } = await client.query("SELECT name, login FROM hr_employees WHERE COALESCE(login, '') <> ''").catch(() => ({ rows: [] }));
        const m = hr.find(r => loginKey(r.login) === key && String(r.name || '').trim());
        if (m) return String(m.name).trim();
    }
    return own || 'Xodim';
}

function publicState(id, extra) {
    return { id, login: extra.login || '', hasAppPassword: !!extra.passwordHash, appLoginAt: extra.appLoginAt || null, appLoginByName: extra.appLoginByName || '',
        appLoginAuto: !!extra.appLoginAuto, appConnectedAt: extra.appConnectedAt || null, appLastLoginAt: extra.appLastLoginAt || null,
        appDevice: extra.appDevice || '', notice: extra.appLoginNotice?.text || '' };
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
            // Student App 2-QA: telefon ko'rinishidagi login faqat shu o'quvchining O'Z telefoni bo'lishi mumkin
            // (avto login ham faqat students.phone'dan) — boshqa o'quvchining raqamini band qilib qo'yib bo'lmaydi
            if (loginKey(login).startsWith('p:') && loginKey(login) !== loginKey(phoneLogin(row.phone)) && loginKey(login) !== loginKey(extra.login || ''))
                throw fail("Telefon ko'rinishidagi login faqat o'quvchining o'z telefon raqami bo'lishi mumkin — boshqa login kiriting", 400, 'LOGIN_NOT_OWN_PHONE');
            if (await loginTaken(client, login, row.id)) throw fail('Bu login band — boshqa login kiriting', 409, 'LOGIN_TAKEN');
            // Kim berdi — xodim ISMI (email/login emas): users.name, bo'lmasa HR yozuvidagi ism
            const byName = await staffName(client, user);
            const patch = { login, appLoginAuto: false, appLoginAt: new Date().toISOString(), appLoginBy: String(user.id), appLoginByName: byName };
            if (password) patch.passwordHash = bcrypt.hashSync(password, 10);
            if (courseId !== undefined) patch.platformCourseId = courseId;
            // Javob bazadagi joriy holatdan (appLoginNotice o'chirilgan) — eski eslatma qaytmasin
            const { rows: [upd] } = await client.query("UPDATE students SET extra_data = (COALESCE(extra_data, '{}'::jsonb) - 'appLoginNotice') || $2::jsonb WHERE id = $1 RETURNING extra_data", [row.id, JSON.stringify(patch)]);
            // Parol almashtirildi — eski ilova sessiyalari bekor (o'quvchi yangi parol bilan qayta kiradi)
            if (password && extra.passwordHash) await client.query('DELETE FROM sessions WHERE user_id = $1', [row.id]);
            await client.query('COMMIT');
            return { ok: true, ...publicState(row.id, upd?.extra_data || { ...extra, ...patch, appLoginNotice: undefined }), passwordChanged: !!password };
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            throw err;
        } finally { client.release(); }
    }
    return { get, set };
}

// ── Avtomatik login (rahbar qarori, 2026-12-05): lid o'quvchiga aylanganda ─────────────────────────────────────
// login = o'quvchi telefoni (students.phone — promotion'da lid telefonidan olinadi), parol = oxirgi 4 raqam.
// Mavjud logini bor o'quvchiga tegilmaydi; login band / telefon yo'q bo'lsa — yaratilmaydi, sabab eslatma sifatida
// o'quvchi yozuvida (appLoginNotice) qoladi va menejerga botdan aytiladi. Parol faqat bot xabarida (va rus tili
// lidlari uchun avvalgidek SMS'da) — javob, log va state'da yo'q.
const WEB_URL = () => String(process.env.STUDENT_APP_WEB_URL || 'https://mavriyat.uz/student/').trim();
const ANDROID_URL = () => String(process.env.STUDENT_APP_ANDROID_URL || '').trim() || WEB_URL();
const escHtml = v => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function botText({ name, login, password }) {
    const android = ANDROID_URL(), web = WEB_URL();
    return [
        `📱 <b>Student App logini tayyor</b>`,
        `O'quvchi: <b>${escHtml(name)}</b>`,
        `Login: <code>${escHtml(login)}</code>`,
        `Parol: <code>${escHtml(password)}</code>`,
        '',
        `Shu login-parolni o'quvchiga bering va ilovani ulab bering:`,
        `• Android bo'lsa — ${escHtml(android)}${android === web ? " (Chrome'da oching → «Ilovani o'rnatish»)" : ''}`,
        `• iPhone bo'lsa — ${escHtml(web)} (Safari'da oching → «Ulashish» → «Bosh ekranga qo'shish»)`,
        '',
        `O'quvchi ilovaga birinchi marta kirganda CRM'dagi profilida (Student App) «Ulangan» deb avtomatik belgilanadi.`,
    ].join('\n');
}
const MAVR_SMS = ({ name, login, password }) => `Assalomu alaykum ${name || ''}! Mavr o'quv markaziga xush kelibsiz. Mavr ilovasiga kirish: login ${login}, parol ${password}. ${WEB_URL()}`;
const RU_SMS = ({ name, login, password }) => `Assalomu alaykum ${name || 'Hurmatli mijoz'}! Domwork maktabiga xush kelibsiz. Ilovaga kirish loginingiz: ${login} Parol: ${password} Kirish uchun havola: ${WEB_URL()}`;

async function managerChatId(db, managerId) {
    if (!managerId) return null;
    const { rows } = await db.query(`SELECT chat_id FROM bot_users WHERE active AND NOT blocked AND kind <> 'student'
        AND (user_id IN (SELECT user_id FROM user_sales_manager_links WHERE manager_id = $1) OR employee_id = $1)
        ORDER BY last_seen_at DESC LIMIT 1`, [managerId]).catch(() => ({ rows: [] }));
    return rows[0]?.chat_id || null;
}

function createAutoService({ pool, sendBot, sendSms, logger = console }) {
    const tgSend = sendBot || (async (chatId, text) => {
        const tg = require('./telegramApi');
        if (!String(process.env.TELEGRAM_BOT_TOKEN || '').trim()) { const e = new Error('bot o\'chiq'); e.code = 'BOT_DISABLED'; throw e; }
        return tg.sendMessage(chatId, text);
    });
    const smsSend = sendSms || ((phone, text) => require('./eskiz').sendSms(phone, text));
    async function setNotice(id, notice) {
        await pool.query("UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb) || jsonb_build_object('appLoginNotice', $2::jsonb) WHERE id = $1",
            [id, JSON.stringify({ ...notice, at: new Date().toISOString() })]);
    }
    // → { status: 'created'|'exists'|'no-phone'|'taken', login?, bot: 'sent'|'not-linked'|'failed'|..., notice? } (parolsiz)
    async function afterPromotion({ studentId, language, sms = false }) {
        const client = await pool.connect();
        let created = null, row = null, managerId = '';
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['student-app-login']);
            ({ rows: [row] } = await client.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1 FOR UPDATE', [studentId]));
            if (!row) { await client.query('ROLLBACK'); return { status: 'not-found' }; }
            const extra = row.extra_data || {};
            managerId = await studentManagerId(client, row);
            if (extra.login) { await client.query('COMMIT'); return { status: 'exists', login: extra.login }; }
            const login = phoneLogin(row.phone);
            if (!login) {
                await client.query('COMMIT');
                const notice = { kind: 'no-phone', text: "Ilova logini avtomatik yaratilmadi: o'quvchi telefoni yo'q yoki noto'g'ri. O'quvchi profilida «Ilovaga login berish» orqali qo'lda bering." };
                await setNotice(studentId, notice);
                return { status: 'no-phone', notice: notice.text };
            }
            if (await loginTaken(client, login, row.id)) {
                await client.query('COMMIT');
                const notice = { kind: 'taken', login, text: `Ilova logini avtomatik yaratilmadi: ${login} boshqa o'quvchi yoki xodimda band. O'quvchi profilida «Ilovaga login berish» orqali boshqa login bilan qo'lda bering.` };
                await setNotice(studentId, notice);
                return { status: 'taken', login, notice: notice.text };
            }
            const password = login.replace(/\D/g, '').slice(-4);
            await client.query("UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb) || $2::jsonb WHERE id = $1", [row.id, JSON.stringify({
                login, passwordHash: bcrypt.hashSync(password, 10), appLoginAuto: true, appLoginAt: new Date().toISOString(),
                appLoginBy: 'auto', appLoginByName: 'Avtomatik (o\'quvchiga aylantirilganda)' })]);
            await client.query('COMMIT');
            created = { name: row.name, login, password };
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            logger.error('[student-app-login] auto', studentId, err.code || err.message);
            return { status: 'error' };
        } finally { client.release(); }
        // Rus tili lidlari: avvalgi SMS (login/parol) endi shu yagona yo'ldan — klient endi login yaratmaydi
        if (language === 'russian' && row.phone) {
            try { await smsSend(row.phone, RU_SMS(created)); } catch (err) { logger.warn('[student-app-login] ru sms', studentId, err.code || 'xato'); }
        }
        // Darsga yozildi (v4): so'ralsa o'quvchiga ham SMS — login va parol
        let smsSent;
        if (sms && language !== 'russian' && row.phone) {
            try { await smsSend(row.phone, MAVR_SMS(created)); smsSent = true; } catch (err) { smsSent = false; logger.warn('[student-app-login] sms', studentId, err.code || 'xato'); }
        }
        const chatId = await managerChatId(pool, managerId);
        let bot = 'not-linked';
        if (chatId) {
            try { await tgSend(chatId, botText(created)); bot = 'sent'; }
            catch (err) { bot = err.code === 'BOT_DISABLED' ? 'bot-disabled' : 'failed'; logger.warn('[student-app-login] bot', studentId, err.code || 'xato'); }
        }
        if (bot !== 'sent') {
            await setNotice(studentId, { kind: 'bot-not-sent', login: created.login,
                text: `Ilova logini yaratildi: ${created.login}, parol — telefonning oxirgi 4 raqami. Botga ulanmaganingiz uchun xabar yuborilmadi — o'quvchiga shu ma'lumotni bering.` });
        } else await pool.query("UPDATE students SET extra_data = extra_data - 'appLoginNotice' WHERE id = $1", [studentId]);
        return { status: 'created', login: created.login, bot, ...(smsSent !== undefined ? { sms: smsSent ? 'sent' : 'failed' } : {}) };
    }
    return { afterPromotion, botText };
}

// ── Barcha o'quvchilarga avtomatik login (rahbar, 2026-12-07: ilova e'lonida «login — telefon, parol — oxirgi 4 raqam»).
// Logini bor o'quvchiga tegilmaydi; telefoni yo'q yoki login band bo'lsa — o'tkazib yuboriladi (sababi hisobotda).
// Hech kimga xabar yuborilmaydi; parol hech qayerda qaytarilmaydi.
async function autoCreateAll(pool, user) {
    if (!FULL_ROLES.has(String(user?.role || ''))) throw fail("Faqat rahbariyat uchun", 403);
    const { rows } = await pool.query("SELECT id FROM students WHERE COALESCE(extra_data->>'login', '') = '' AND COALESCE(extra_data->>'isStaffDemo', '') <> 'true'");
    const report = { created: 0, noPhone: [], taken: [] };
    for (const { id } of rows) {
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['student-app-login']);
            const { rows: [row] } = await client.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1 FOR UPDATE', [id]);
            const extra = row?.extra_data || {};
            if (!row || extra.login) { await client.query('COMMIT'); continue; }
            const login = phoneLogin(row.phone);
            if (!login) { report.noPhone.push(row.name); await client.query('COMMIT'); continue; }
            if (await loginTaken(client, login, row.id)) { report.taken.push(row.name); await client.query('COMMIT'); continue; }
            const password = login.replace(/\D/g, '').slice(-4);
            await client.query("UPDATE students SET extra_data = (COALESCE(extra_data, '{}'::jsonb) - 'appLoginNotice') || $2::jsonb WHERE id = $1", [row.id, JSON.stringify({
                login, passwordHash: bcrypt.hashSync(password, 10), appLoginAuto: true, appLoginAt: new Date().toISOString(),
                appLoginBy: 'auto', appLoginByName: "Avtomatik (ilova e'loni, 2026-12-07)" })]);
            await client.query('COMMIT');
            report.created += 1;
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            throw err;
        } finally { client.release(); }
    }
    return report;
}

// ── Ulanganlik: o'quvchi Student App'ga muvaffaqiyatli kirganda (POST /api/auth/student-login) ──────────────────
function deviceOf(ua) {
    const s = String(ua || '');
    if (/iPhone/i.test(s)) return 'iPhone';
    if (/iPad/i.test(s)) return 'iPad';
    if (/Android/i.test(s)) return 'Android';
    if (/Windows/i.test(s)) return 'Windows';
    if (/Macintosh|Mac OS/i.test(s)) return 'Mac';
    if (/mavr-app/i.test(s)) return 'Ilova';
    return s ? 'Boshqa' : '';
}
async function recordAppLogin(pool, studentId, userAgent) {
    const now = new Date().toISOString();
    await pool.query(`UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb)
        || jsonb_build_object('appLastLoginAt', $2::text, 'appDevice', $3::text)
        || CASE WHEN COALESCE(extra_data->>'appConnectedAt', '') = '' THEN jsonb_build_object('appConnectedAt', $2::text) ELSE '{}'::jsonb END
        WHERE id = $1`, [studentId, now, deviceOf(userAgent)]);
}

// Lokal stend: haqiqiy Telegram/SMS o'rniga — parol maskalangan matn faylga (test natijasi uchun)
function dryRunSenders(file = '/tmp/student-app-bot-outbox.jsonl') {
    const fs = require('fs');
    const mask = t => String(t).replace(/(Parol: (?:<code>)?)([^<\s]+)/g, (m, a, p) => a + '•'.repeat(p.length));
    const put = (kind, to, text) => fs.appendFileSync(file, JSON.stringify({ kind, to: String(to), text: mask(text), at: new Date().toISOString() }) + '\n');
    return { sendBot: async (chatId, text) => put('telegram', chatId, text), sendSms: async (phone, text) => put('sms', phone, text) };
}

// Yagona kirish nuqtasi: xodimga qaytariladigan o'quvchilar ro'yxati (state, core, lite, PATCH javobi)
async function publicStudentsFor(pool, user, students) {
    if (!Array.isArray(students)) return students;
    const { publicStudent } = require('./studentExtraMerge');
    const can = await appLoginVisibility(pool, user);
    return students.map(s => publicStudent(s, !!(s && can(s.id))));
}

// Bitta o'quvchi (profil): row = { id, extra_data } — assertCanManage'ning o'zi, 403 → false
async function canManageRow(client, pool, user, row) {
    try { await assertCanManage(client, pool, user, row); return true; }
    catch (err) { if (err.status === 403) return false; throw err; }
}

// ── Parolni standartga qaytarish (2026-12-17, Abdulloh: «yagona qoida — login telefon, parol oxirgi 4 raqam») ─────
// Login = o'quvchining o'z telefoni (band bo'lsa — mavjud logini qoladi), parol = telefonning oxirgi 4 raqami.
// Eski ilova sessiyalari bekor. Parol javobda faqat by='bot' (o'quvchining o'zi, kontakt bilan tasdiqlangan chati) uchun.
async function resetToDefault(pool, studentId, { byId = 'bot', byName = "O'quvchi (bot orqali)" } = {}) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['student-app-login']);
        const { rows: [row] } = await client.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1 FOR UPDATE', [String(studentId || '')]);
        if (!row) throw fail("O'quvchi topilmadi", 404);
        const extra = row.extra_data || {};
        const own = phoneLogin(row.phone);
        if (!own) throw fail("O'quvchi telefoni yo'q yoki noto'g'ri — avval profilda to'g'ri telefonni yozing", 400, 'NO_PHONE');
        let login = extra.login || '';
        if (loginKey(login) !== loginKey(own) && !(await loginTaken(client, own, row.id))) login = own;
        if (!login) throw fail(`${own} boshqa o'quvchi yoki xodimda band — «Ilovaga login berish» orqali boshqa login bering`, 409, 'LOGIN_TAKEN');
        const password = own.replace(/\D/g, '').slice(-4);
        const patch = { login, passwordHash: bcrypt.hashSync(password, 10), appLoginAuto: true, appLoginAt: new Date().toISOString(),
            appLoginBy: String(byId), appLoginByName: byName, appPasswordResetAt: new Date().toISOString() };
        await client.query("UPDATE students SET extra_data = (COALESCE(extra_data, '{}'::jsonb) - 'appLoginNotice' - 'appPasswordChangedAt') || $2::jsonb WHERE id = $1",
            [row.id, JSON.stringify(patch)]);
        await client.query('DELETE FROM sessions WHERE user_id = $1', [row.id]);
        await client.query('COMMIT');
        return { ok: true, name: row.name, login, password, loginIsPhone: loginKey(login) === loginKey(own) };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

// Kirishda: telefon-login bilan o'quvchi topilmadi, lekin shu telefonli YAGONA o'quvchida login umuman yo'q bo'lsa —
// login darhol yaratiladi (parol = oxirgi 4 raqam). → student id yoki ''
async function createOnLogin(pool, rawLogin) {
    const key = loginKey(rawLogin);
    if (!key.startsWith('p:')) return '';
    const { rows } = await pool.query(`SELECT id, phone FROM students WHERE COALESCE(extra_data->>'login', '') = ''
        AND COALESCE(extra_data->>'isStaffDemo', '') <> 'true' AND right(regexp_replace(COALESCE(phone, ''), '\\D', '', 'g'), 9) = $1`, [key.slice(2)]);
    if (rows.length !== 1) return '';
    try { await resetToDefault(pool, rows[0].id, { byId: 'auto', byName: 'Avtomatik (birinchi kirishda)' }); return rows[0].id; }
    catch { return ''; }
}

// Tekshiruv hisoboti (faqat rahbariyat): faol o'quvchilar Student App kirish holati bo'yicha. Parol/hash yo'q.
async function audit(pool, user) {
    if (!FULL_ROLES.has(String(user?.role || ''))) throw fail('Faqat rahbariyat uchun', 403);
    const { rows } = await pool.query(`SELECT id, name, phone, extra_data FROM students
        WHERE COALESCE(extra_data->>'isStaffDemo', '') <> 'true' AND COALESCE(extra_data->>'status', 'active') NOT IN ('archived', 'inactive', 'graduated', 'deleted')`);
    const byKey = new Map();
    for (const r of rows) { const k = loginKey(r.extra_data?.login || ''); if (k) byKey.set(k, (byKey.get(k) || 0) + 1); }
    const out = { total: rows.length, ok: [], noLogin: [], noPhone: [], loginNotPhone: [], duplicate: [], changed: [], manual: [], neverConnected: [] };
    for (const r of rows) {
        const x = r.extra_data || {};
        const item = { id: r.id, name: r.name || '', phone: r.phone || '', login: x.login || '', connected: !!x.appConnectedAt };
        const own = phoneLogin(r.phone);
        if (!own) out.noPhone.push(item);
        if (!x.login || !x.passwordHash) { out.noLogin.push(item); continue; }
        if (byKey.get(loginKey(x.login)) > 1) out.duplicate.push(item);
        if (own && loginKey(x.login) !== loginKey(own)) out.loginNotPhone.push(item);
        if (x.appPasswordChangedAt) out.changed.push(item);
        else if (x.appLoginAuto === false) out.manual.push(item);
        if (!x.appConnectedAt) out.neverConnected.push(item);
        if (own && loginKey(x.login) === loginKey(own) && !x.appPasswordChangedAt && x.appLoginAuto !== false && byKey.get(loginKey(x.login)) === 1) out.ok.push(item);
    }
    return out;
}

module.exports = { resetToDefault, createOnLogin, audit, autoCreateAll, appLoginVisibility, publicStudentsFor, canManageRow, dryRunSenders, createService, createAutoService, recordAppLogin, deviceOf, phoneLogin, suggestion };
