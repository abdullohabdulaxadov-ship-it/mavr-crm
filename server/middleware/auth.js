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
async function loadHrStatusMap() {
    if (hrStatusCache && Date.now() - hrStatusCache.at < HR_STATUS_TTL) return hrStatusCache.promise;
    const promise = require('../db').pool.query("SELECT login, COALESCE(NULLIF(status, ''), 'active') AS status FROM hr_employees WHERE login <> ''")
        .then(({ rows }) => {
            const map = new Map();
            for (const r of rows) {
                const key = hrLoginKey(r.login);
                if (!key) continue;
                // Bir login bir nechta HR yozuvida bo'lsa — kamida bittasi faol bo'lsa kira oladi
                map.set(key, map.get(key) === true || r.status === 'active');
            }
            return map;
        });
    hrStatusCache = { at: Date.now(), promise };
    promise.catch(() => { if (hrStatusCache?.promise === promise) hrStatusCache = null; });
    return promise;
}
const isMainAdmin = user => String(user?.email || '').trim().toLowerCase() === 'admin'
    && (user?.realRole || user?.role) === 'admin';
// true — HR yozuvi bor va faol emas (bloklanadi)
async function isAccountInactive(user) {
    if (!user || user.role === 'student' || isMainAdmin(user)) return false;
    const key = hrLoginKey(user.email);
    if (!key) return false;
    const map = await loadHrStatusMap();
    return map.has(key) && map.get(key) === false;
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

module.exports = { signToken, authRequired, isAccountInactive, invalidateHrStatusCache, hrLoginKey, INACTIVE_MESSAGE, studentAuthOptional, JWT_SECRET, applyRoleAlias, isRestrictedAdministrator, ADMIN_ALIAS_ROLES };
