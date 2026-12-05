const jwt = require('jsonwebtoken');
const { randomUUID } = require('crypto');

const JWT_SECRET = process.env.JWT_SECRET || 'mavriyat-dev-secret-change-in-production';

// 5-vazifa: «Boshqaruvchi» — admin bilan to'liq bir xil; «Administrator» — admin huquqlari, lekin
// Marketing, HR va Analitika bo'limlarisiz (bu cheklovlar tegishli marshrutlarda alohida).
// Huquq tekshiruvlari req.user.role bo'yicha ishlaydi — ikkala rol uchun u 'admin' bo'ladi;
// asl rol req.user.realRole da saqlanadi.
const ADMIN_ALIAS_ROLES = new Set(['boshqaruvchi', 'administrator']);
// Yordamchi ustoz — alohida rol (o'z kabineti, bo'sh vaqt va mashg'ulotlar), lekin
// mavjud ustoz huquqlari (davomat va h.k.) saqlanishi uchun tekshiruvlarda 'teacher'.
const TEACHER_ALIAS_ROLES = new Set(['yordamchi']);

function applyRoleAlias(user) {
    if (!user) return user;
    user.realRole = user.role;
    if (ADMIN_ALIAS_ROLES.has(user.role)) user.role = 'admin';
    else if (TEACHER_ALIAS_ROLES.has(user.role)) user.role = 'teacher';
    return user;
}

// Administrator (cheklangan admin) — HR, Marketing va Analitika ma'lumotlariga yo'l yo'q
function isRestrictedAdministrator(req) {
    return req?.user?.realRole === 'administrator';
}

// impersonatedBy: admin xodim kabinetiga kirganda — token qisqa (4 soat) va
// kim kirgani tokenda saqlanadi (req.user.imp), CRM tepasida ko'rsatiladi.
function signToken(user, { impersonatedBy = null } = {}) {
    const jti = randomUUID();
    const payload = { id: user.id, email: user.email, role: user.role, jti };
    if (impersonatedBy) payload.imp = { id: impersonatedBy.id, name: impersonatedBy.name || '' };
    const token = jwt.sign(payload, JWT_SECRET, { expiresIn: impersonatedBy ? '4h' : '7d' });
    return { token, jti };
}

// Rahbar qarori: ishdan ketgan (HR holati «active» emas) xodim tizimga kira olmaydi — login ham, eski
// token/sessiya ham. users ↔ hr_employees faqat login orqali bog'lanadi (getHrEmployeeByLogin bilan bir xil
// qoida; telefon-login — oxirgi 9 raqam). Har so'rovga alohida SQL qo'shmaslik uchun butun xarita 15 soniya
// keshlanadi va HR ro'yxati saqlanganda (saveHrEmployeesData) darhol tozalanadi. Asosiy admin (login
// 'admin', rol 'admin') hech qachon bloklanmaydi; HR yozuvi yo'q akkauntlar ham bloklanmaydi.
const INACTIVE_MESSAGE = "Hisobingiz faol emas — HR'ga murojaat qiling";
const HR_STATUS_TTL = 15 * 1000;
let hrStatusCache = null;
function hrLoginKey(login) {
    const raw = String(login || '').trim();
    const digits = raw.replace(/\D/g, '');
    if (/^[+\d\s().-]+$/.test(raw) && digits.length >= 9) return 'p:' + digits.slice(-9);
    return raw ? 'l:' + raw.toLowerCase() : '';
}
function invalidateHrStatusCache() { hrStatusCache = null; }
const PRIV_ACCOUNT_ROLES = new Set(['admin', 'boshqaruvchi', 'administrator']);
const lowLogin = v => String(v || '').trim().toLowerCase();
// users akkauntiga bog'langan HR yozuvlari: (1) logini aynan shu akkaunt logini bo'lgan yozuvlar VA
// (2) telefon/login kaliti (hrLoginKey) mos yozuvlar, faqat kalit bitta akkauntga tegishli bo'lsa (findUserByEmail
// qoidasi). Imtiyozli akkaunt (admin/boshqaruvchi/administrator) faqat (1) bo'yicha — boshqa yozuvdagi
// '901112233' kabi login uni bloklay olmaydi. Natija: user id → true (bloklanadi: bog'langan yozuv bor, faoli yo'q).
function buildHrBlockMap(hrRows, users) {
    const byExact = new Map(), byKey = new Map(), usersByKey = new Map();
    for (const r of hrRows) {
        const active = (r.status || 'active') === 'active';
        const l = lowLogin(r.login), k = hrLoginKey(r.login);
        if (!l || !k) continue;
        if (!byExact.has(l)) byExact.set(l, []); byExact.get(l).push(active);
        if (!byKey.has(k)) byKey.set(k, []); byKey.get(k).push(active);
    }
    for (const u of users) { const k = hrLoginKey(u.email); if (k) usersByKey.set(k, (usersByKey.get(k) || 0) + 1); }
    const map = new Map();
    for (const u of users) {
        const k = hrLoginKey(u.email);
        if (!k) continue;
        // Aynan login YOKI (kalit bitta akkauntga tegishli bo'lsa) telefon kaliti mos yozuvlar birga olinadi —
        // eski nofaol yozuv aynan login bilan, yangi faol yozuv '90 111 00 01' ko'rinishida bo'lsa ham kira oladi
        let linked = byExact.get(lowLogin(u.email)) || [];
        if (!PRIV_ACCOUNT_ROLES.has(u.role) && usersByKey.get(k) === 1) linked = [...linked, ...(byKey.get(k) || [])];
        // Bir nechta bog'langan HR yozuvi — kamida bittasi faol bo'lsa kira oladi
        if (linked.length && !linked.some(Boolean)) map.set(String(u.id), true);
    }
    return map;
}
async function loadHrStatusMap() {
    if (hrStatusCache && Date.now() - hrStatusCache.at < HR_STATUS_TTL) return hrStatusCache.promise;
    const { pool } = require('../db');
    const promise = Promise.all([
        pool.query("SELECT login, COALESCE(NULLIF(status, ''), 'active') AS status FROM hr_employees WHERE login <> ''"),
        pool.query("SELECT id, email, role FROM users WHERE role <> 'student'"),
    ]).then(([hr, us]) => buildHrBlockMap(hr.rows, us.rows));
    hrStatusCache = { at: Date.now(), promise };
    promise.catch(() => { if (hrStatusCache?.promise === promise) hrStatusCache = null; });
    return promise;
}
const isMainAdmin = user => String(user?.email || '').trim().toLowerCase() === 'admin'
    && (user?.realRole || user?.role) === 'admin';
// true — akkauntga bog'langan HR yozuvi bor va birortasi faol emas (bloklanadi)
async function isAccountInactive(user) {
    if (!user || user.role === 'student' || isMainAdmin(user) || !user.id) return false;
    const map = await loadHrStatusMap();
    return map.get(String(user.id)) === true;
}
// HR yozuvi nofaol qilinganda shu yozuvga bog'langan akkauntlar (buildHrBlockMap qoidasi bo'yicha bloklanadiganlar)
// ning BARCHA sessiyalari o'chiriladi — qayta faollashtirilganda eski tokenlar ishlamaydi.
async function revokeSessionsForBlockedLogins(db, logins) {
    const keys = new Set((logins || []).map(hrLoginKey).filter(Boolean));
    if (!keys.size) return 0;
    const [hr, us] = await Promise.all([
        db.query("SELECT login, COALESCE(NULLIF(status, ''), 'active') AS status FROM hr_employees WHERE login <> ''"),
        db.query("SELECT id, email, role FROM users WHERE role <> 'student'"),
    ]);
    const blocked = buildHrBlockMap(hr.rows, us.rows);
    const ids = us.rows.filter(u => keys.has(hrLoginKey(u.email)) && blocked.get(String(u.id))
        && !(lowLogin(u.email) === 'admin' && u.role === 'admin')).map(u => String(u.id));
    if (!ids.length) return 0;
    const r = await db.query('DELETE FROM sessions WHERE user_id = ANY($1::text[])', [ids]);
    return r.rowCount;
}

async function authRequired(req, res, next) {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token) return res.status(401).json({ error: 'Avtorizatsiya talab qilinadi' });

    try {
        req.user = applyRoleAlias(jwt.verify(token, JWT_SECRET));
    } catch {
        return res.status(401).json({ error: 'Token yaroqsiz yoki muddati tugagan' });
    }

    if (req.user.jti) {
        try {
            const { findSessionByJti, touchSession } = require('../db');
            const session = await findSessionByJti(req.user.jti);
            if (!session) return res.status(401).json({ error: 'Sessiya yakunlangan, qayta kiring' });
            const age = Date.now() - new Date(session.last_seen).getTime();
            if (age > 5 * 60 * 1000) await touchSession(req.user.jti);
        } catch (err) {
            console.error('[auth] Session check xatoligi:', err.message);
        }
    }

    // Ishdan ketgan xodim: eski tokeni ham ishlamaydi (admin «kabinetiga kirish» — imp — bundan mustasno).
    // Sessiya o'chiriladi — qayta faollashtirilgach xodim yangidan login qiladi.
    if (!req.user.imp) {
        try {
            if (await isAccountInactive(req.user)) {
                if (req.user.jti) await require('../db').deleteSessionByJti(req.user.jti).catch(() => {});
                return res.status(401).json({ error: INACTIVE_MESSAGE, code: 'ACCOUNT_INACTIVE' });
            }
        } catch (err) {
            console.error('[auth] HR holat tekshiruvi xatoligi:', err.message);
        }
    }

    next();
}

// 150-ish: o'quvchi tokeni bo'lsa haqiqiy o'quvchini aniqlaydi. TOKEN
// UMUMAN YO'Q bo'lgandagina (masalan CRM'ning "O'quvchi ilovasi" ko'rib
// chiqish iframe'i, yoki hali hech qachon login qilmagan yangi tashrif)
// jim ravishda eski "Namuna o'quvchi" (demo) xatti-harakatiga tushadi —
// bu ataylab, mavjud CRM preview tajribasi uchun saqlanadi.
//
// LEKIN token BOR bo'lib, u yaroqsiz/eskirgan/sessiyasi tugagan bo'lsa —
// bu boshqacha holat: foydalanuvchi ONGLI ravishda o'z hisobiga kirgan
// va o'z ma'lumotini kutmoqda. Bunday holatda ilgari ham jim ravishda
// demo rejimga (global "namuna o'quvchi" — bazada bugungi kunda haqiqiy,
// pul to'lagan o'quvchi bo'lishi mumkin) tushirilardi — bu esa
// MAXFIYLIK muammosi edi: bitta haqiqiy o'quvchining shaxsiy profili/
// baholari/davomat ma'lumoti tokeni eskirgan/yaroqsiz bo'lgan BOSHQA
// har qanday haqiqiy o'quvchiga ko'rsatilib qo'yilishi mumkin edi. Endi
// bunday holatda aniq 401 qaytariladi — ilova qayta kirishni so'rashi
// kerak, boshqa birovning ma'lumotini hech qachon ko'rsatmaydi.
async function studentAuthOptional(req, res, next) {
    req.studentId = null;
    const header = req.headers.authorization || '';
    // 6-vazifa: shartnoma PDF havolasi <a>/Linking.openURL orqali to'g'ridan
    // to'g'ri ochiladi — bunda maxsus Authorization sarlavhasi yuborib
    // bo'lmaydi, shuning uchun token query-parametr sifatida ham qabul
    // qilinadi (faqat sarlavha yo'q bo'lgandagina, mavjud xatti-harakatga
    // ta'sir qilmaydi).
    let token = header.startsWith('Bearer ') ? header.slice(7) : null;
    if (!token && typeof req.query?.token === 'string') token = req.query.token;
    if (!token) return next();

    let payload;
    try {
        payload = jwt.verify(token, JWT_SECRET);
    } catch {
        return res.status(401).json({ error: 'Sessiya tugagan, qaytadan kiring' });
    }
    if (payload.role !== 'student') return next();
    if (payload.jti) {
        const { findSessionByJti, touchSession } = require('../db');
        const session = await findSessionByJti(payload.jti);
        if (!session) return res.status(401).json({ error: 'Sessiya yakunlangan, qaytadan kiring' });
        const age = Date.now() - new Date(session.last_seen).getTime();
        if (age > 5 * 60 * 1000) await touchSession(payload.jti).catch(() => {});
    }
    // O'quvchi arxivga o'tkazilgan/o'chirilgan bo'lsa, uning eski tokeni
    // boshqa "namuna o'quvchi" ma'lumotlariga tushib ketmasligi kerak.
    const { getDemoStudentProfile } = require('../db');
    const profile = await getDemoStudentProfile(payload.id);
    if (!profile?.name) return res.status(401).json({ error: "O'quvchi akkaunti mavjud emas" });
    req.studentId = payload.id;
    next();
}

module.exports = { signToken, authRequired, isAccountInactive, invalidateHrStatusCache, hrLoginKey, buildHrBlockMap, revokeSessionsForBlockedLogins, INACTIVE_MESSAGE, studentAuthOptional, JWT_SECRET, applyRoleAlias, isRestrictedAdministrator, ADMIN_ALIAS_ROLES };
