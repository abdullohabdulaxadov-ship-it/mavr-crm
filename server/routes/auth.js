const express = require('express');
const bcrypt = require('bcryptjs');
const path = require('path');
const fs = require('fs');
const {
    findUserByEmail, findUserById, listUsersByRoles, createUser, createHrUserAccount, updateUser, resetHrUserAccount, publicUser,
    createSession, getSessionsByUserId, getSessionById,
    deleteSession, deleteSessionByJti, deleteOtherSessions, DATA_DIR,
    findStudentByLogin, findDemoStudentByEmployeeId, getStudentPublicId, setSalesManagerUserLink,
    getHrEmployeeById, getHrEmployeeByLogin, setHrEmployeeLogin, LEAD_LANGUAGES, pool
} = require('../db');
const { signToken, authRequired, isRestrictedAdministrator, isAccountInactive, INACTIVE_MESSAGE } = require('../middleware/auth');

const router = express.Router();

// Ochiq ro'yxatdan o'tish o'chirilgan — faqat /create-user orqali (admin tomonidan)
// HR amallari: HR menejer (role 'hr') — admin bilan birga xodim hisoblarini boshqaradi
// HR ruxsati — YAGONA qoida (ruxsat ro'yxati): server/services/hrAccess.js hrCanManage. HR faqat oddiy xodimlarni
// (yozuv + akkaunt) boshqaradi; o'zgarishdan OLDINGI va KEYINGI holat ham oddiy bo'lishi shart — aks holda 403.
const HRA = require('../services/hrAccess');
const { hrLoginKey } = require('../middleware/auth');
// HR uchun tekshiruv: before — mavjud yozuv(lar) va akkaunt(lar); after — yangi yozuv (ism/rol/login birikmalari) va
// akkaunt roli. true — ruxsat.
async function hrMayWrite({ employeeId, logins = [], names = [], roles = [], accountRole }) {
    const idx = await HRA.loadAccountIndex(pool);
    if (accountRole !== undefined && !HRA.isOrdinaryAccountRole(accountRole)) return false;
    const rows = (await pool.query('SELECT id, name, role, login, first_name, last_name FROM hr_employees')).rows;
    const target = employeeId ? rows.find(r => r.id === String(employeeId)) : null;
    const keys = new Set([...logins, target?.login].map(hrLoginKey).filter(Boolean));
    // before: maqsad yozuv, shu loginlarga bog'langan barcha yozuvlar va akkauntlar
    const linked = rows.filter(r => r === target || keys.has(hrLoginKey(r.login)));
    if (linked.some(r => !HRA.hrCanManage(HRA.fromRow(r), idx))) return false;
    if ([...logins, target?.login].some(l => !HRA.accountOrdinary(l, idx))) return false;
    // after: ism × rol × login — har qanday birikma oddiy bo'lsin
    const ns = [...names, target?.name].filter(v => v !== undefined && v !== null);
    const rs = [...roles, target?.role].filter(v => v !== undefined && v !== null);
    const ls = logins.filter(v => v !== undefined && v !== null);
    for (const name of ns.length ? ns : ['']) for (const role of rs.length ? rs : ['']) for (const login of ls.length ? ls : [''])
        if (!HRA.hrCanManage({ name, role, login }, idx)) return false;
    return true;
}
// create-user muvaffaqiyatli — maosh hisobi (salaryV2, 60 s kesh) darhol yangilansin (yangi xodim/rol)
const invalidateSalary = () => { try { require('../services/salaryV2').invalidate(); } catch { /* ixtiyoriy */ } };
const isHrActor = req => !req.user?.imp && ['hr', 'hr-menejer'].includes(req.user?.realRole || req.user?.role);
async function findHrEmployeeByLogin(login, exceptId) {
    const digits = String(login || '').replace(/\D/g, '');
    const phone = /^[+\d\s().-]+$/.test(String(login)) && digits.length >= 9 ? digits.slice(-9) : '';
    const { rows } = await pool.query(phone
        ? `SELECT id FROM hr_employees WHERE id <> $2 AND login ~ '^[+0-9 ().-]+$' AND RIGHT(REGEXP_REPLACE(login, '[^0-9]', '', 'g'), 9) = $1 LIMIT 1`
        : `SELECT id FROM hr_employees WHERE id <> $2 AND login <> '' AND LOWER(TRIM(login)) = LOWER($1) LIMIT 1`, [phone || String(login).trim(), String(exceptId)]);
    return rows[0] || null;
}

// Tug'ilgan sana qat'iy: YYYY-MM-DD, haqiqiy kalendar kuni, kelajak emas, 14–90 yosh (Toshkent sanasi bo'yicha)
function birthDateError(v) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(v || '').trim());
    if (!m) return "Tug'ilgan sana kiritilishi shart (YYYY-MM-DD)";
    const [y, mo, d] = [+m[1], +m[2], +m[3]];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return "Tug'ilgan sana noto'g'ri (bunday kun yo'q)";
    const today = new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10);
    const b = m[0];
    if (b > today) return "Tug'ilgan sana kelajakda bo'lishi mumkin emas";
    const [ty, tmd] = [+today.slice(0, 4), today.slice(5)];
    const age = ty - y - (tmd < b.slice(5) ? 1 : 0);
    if (age < 14 || age > 90) return "Tug'ilgan sana: yosh 14 dan 90 gacha bo'lishi kerak";
    return '';
}

router.post('/register', (req, res) => {
    res.status(403).json({ error: 'Ro\'yxatdan o\'tish yopilgan. Admin bilan bog\'laning.' });
});

router.post('/create-user', authRequired, async (req, res) => {
    try {
        // 5-vazifa: Administrator HR bo'limiga kirmaydi — kirish hisoblari HR'da yaratiladi
        // HR menejer ham xodim qo'shadi/tahrirlaydi (HR amallari: HR, admin, boshqaruvchi), lekin imtiyozli rollarga tegmaydi
        const actorHr = isHrActor(req);
        if (!actorHr && (req.user.role !== 'admin' || isRestrictedAdministrator(req)))
            return res.status(403).json({ error: 'Faqat admin yoki HR foydalanuvchi yarata oladi' });
        const body = req.body || {};
        // Tur aralashishi himoyasi (HAR QANDAY rol, admin ham): matn maydonlari faqat satr — obyekt/massiv/raqam → 400
        // ({"":"boshqaruvchi"} kabi qiymat Postgres'da JSON matn bo'lib, maosh turini o'zgartirardi)
        const T = require('../services/hrTypes');
        const badTop = ['name', 'login', 'password', 'role', 'previousLogin', 'operation'].filter(k => !T.isText(body[k]));
        if (!T.isText(body.salesManagerId) && T.normId(body.salesManagerId) === null) badTop.push('salesManagerId');
        if (body.employeeId !== undefined && body.employeeId !== null && T.normId(body.employeeId) === null) badTop.push('employeeId');
        const badEmp = body.employee === undefined || body.employee === null ? []
            : (typeof body.employee !== 'object' || Array.isArray(body.employee)) ? ['employee']
                : [...(T.normId(body.employee.id) === null && body.employee.id !== undefined ? ['employee.id'] : []), ...T.badFields(body.employee).map(k => 'employee.' + k)];
        if (badTop.length || badEmp.length)
            return res.status(400).json({ error: `Noto'g'ri turdagi maydon(lar): ${[...badTop, ...badEmp].join(', ')}`, code: 'HR_BAD_TYPE' });
        const employee = body.employee ? { ...body.employee, ...(body.employee.id !== undefined ? { id: T.normId(body.employee.id) } : {}) } : body.employee;
        const employeeId = body.employeeId === undefined || body.employeeId === null ? body.employeeId : T.normId(body.employeeId);
        const { name, login, password, role, salesManagerId, previousLogin, operation } = body;
        if (actorHr) {
            const accountRole = ['admin', 'teacher', 'sales_manager', 'rop', 'employee', 'targetolog', 'administrator', 'boshqaruvchi', 'yordamchi', 'hr', 'tozalovchi'].includes(role) ? role : 'employee';
            if (!HRA.roleTextOrdinary(role) || !await hrMayWrite({
                employeeId, accountRole,
                logins: [login, previousLogin, employee?.login],
                names: [name, employee?.name, employee && `${employee.firstName || ''} ${employee.lastName || ''}`.trim()].filter(Boolean),
                roles: employee?.role !== undefined ? [employee.role] : [],
            })) return res.status(403).json(HRA.DENY);
        }
        if (!name?.trim() || !login?.trim() || !password)
            return res.status(400).json({ error: 'Ism, login va parol talab qilinadi' });
        if (String(password).length < 4)
            return res.status(400).json({ error: 'Parol kamida 4 ta belgidan iborat bo\'lishi kerak' });
        const validRoles = ['admin', 'teacher', 'sales_manager', 'rop', 'employee', 'targetolog', 'administrator', 'boshqaruvchi', 'yordamchi', 'hr', 'tozalovchi'];
        const userRole = validRoles.includes(role) ? role : 'employee';
        const targetLogin = login.trim();
        const existingEmployee = employeeId ? await getHrEmployeeById(employeeId) : null;
        const oldLogin = String(existingEmployee?.login || previousLogin || '').trim();
        const targetUser = await findUserByEmail(targetLogin);
        const oldUser = oldLogin && oldLogin.toLowerCase() !== targetLogin.toLowerCase()
            ? await findUserByEmail(oldLogin)
            : null;
        if (targetUser && oldUser && targetUser.id !== oldUser.id) {
            return res.status(409).json({ error: 'Telefon-login boshqa akkauntga biriktirilgan' });
        }
        const existing = targetUser || oldUser;
        // Telefon-login boshqa HR xodimiga biriktirilgan bo'lsa — uning akkauntini egallab bo'lmaydi
        if (employeeId) {
            const taken = await findHrEmployeeByLogin(targetLogin, employeeId);
            if (taken) return res.status(409).json({ error: 'Bu telefon-login boshqa xodimga biriktirilgan' });
        }
        if (actorHr && existing && !HRA.isOrdinaryAccountRole(existing.role)) return res.status(403).json(HRA.DENY);
        // Rahbar qarori: yangi xodim — parol, jins va tug'ilgan sana majburiy (desktop D-H7 va Jamoa J-HREmployeeEdit)
        if (operation === 'create') {
            const birth = String(employee?.birthDate || '').trim();
            if (!['erkak', 'ayol'].includes(String(employee?.gender || '')))
                return res.status(400).json({ error: 'Jinsi tanlanishi shart', code: 'GENDER_REQUIRED' });
            const birthErr = birthDateError(birth);
            if (birthErr) return res.status(400).json({ error: birthErr, code: 'BIRTHDATE_REQUIRED' });
            // Rahbar qarori (2026-12-05): parol avtomatik — telefonning oxirgi 4 raqami (o'zgartirsa bo'ladi), kamida 4 belgi
            // (umumiy tekshiruv yuqorida). Avatar — faqat yangi jamoa to'plami (images/team/v2), boshqasi e'tiborsiz.
        }
        if (operation === 'create' && existing) {
            return res.status(409).json({ error: 'Bu telefon raqamiga kirish hisobi allaqachon yaratilgan' });
        }
        if (existing) {
            if (existing.email === 'admin' && existing.role === 'admin')
                return res.status(403).json({ error: 'Asosiy admin akkauntini bu yo\'l bilan o\'zgartirib bo\'lmaydi' });
        }
        const passwordHash = bcrypt.hashSync(String(password), 10);
        if (operation === 'create') {
            if (!employee?.id || !employee?.name?.trim()) {
                return res.status(400).json({ error: 'Xodim ma\'lumotlari talab qilinadi' });
            }
            if (String(employee.login || '').trim() !== targetLogin) {
                return res.status(400).json({ error: 'Xodim logini telefon-login bilan mos emas' });
            }
            const user = await createHrUserAccount({
                employee: { ...employee, name: employee.name.trim(), login: targetLogin },
                login: targetLogin,
                passwordHash,
                userRole,
                salesManagerId
            });
            invalidateSalary();
            return res.status(201).json({ ok: true, user: publicUser(user) });
        }
        if (operation === 'reset') {
            if (!employeeId) return res.status(400).json({ error: 'Xodim ID talab qilinadi' });
            const user = await resetHrUserAccount({
                userId: existing?.id,
                employeeId,
                name: name.trim(),
                login: targetLogin,
                passwordHash,
                role: userRole,
                salesManagerId
            });
            invalidateSalary();
            return res.json({ ok: true, user: publicUser(user) });
        }
        if (existing) {
            await updateUser(existing.id, {
                name: name.trim(), email: targetLogin,
                passwordHash, role: userRole
            });
            if (userRole !== 'sales_manager') await setSalesManagerUserLink(existing.id, '');
            else if (salesManagerId !== undefined) await setSalesManagerUserLink(existing.id, salesManagerId);
            if (employeeId) await setHrEmployeeLogin(employeeId, targetLogin);
            invalidateSalary();
            return res.json({ ok: true, user: publicUser(await findUserById(existing.id)) });
        }
        const user = await createUser({ name: name.trim(), email: targetLogin, passwordHash, role: userRole });
        await setSalesManagerUserLink(user.id, userRole === 'sales_manager' ? salesManagerId : '');
        if (employeeId) await setHrEmployeeLogin(employeeId, targetLogin);
        invalidateSalary();
        res.status(201).json({ ok: true, user: publicUser(await findUserById(user.id)) });
    } catch (err) {
        console.error('POST /create-user', err);
        if (err.code === 'AMBIGUOUS_LOGIN') return res.status(409).json({ error: err.message });
        if (err.code === 'HR_EMPLOYEE_NOT_FOUND') return res.status(404).json({ error: err.message });
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// 4-vazifa: eski (buggy) rol-mapping orqali yaratilgan xodim login
// hisoblari (masalan, ustoz "employee" bo'lib qolgan holatlar) parolni
// qayta kiritmasdan to'g'irlanishi uchun — CRM bu yerga faqat rolni
// yuboradi, parolga tegilmaydi.
// 30-vazifa: shu bilan bir qatorda, agar HR'da xodim ismi tahrirlansa
// (parol o'zgartirilmasa ham) login hisobidagi ism ham shu yo'l orqali
// yangilanadi — aks holda ustoz/menejer/ROP kabinetini HR yozuvi bilan
// ism bo'yicha bog'lash (bootApp) eski ismga qarab ishlab, hech qachon
// topa olmay qolardi.
router.post('/sync-roles', authRequired, async (req, res) => {
    try {
        const actorHr = isHrActor(req);
        if (!actorHr && (req.user.role !== 'admin' || isRestrictedAdministrator(req)))
            return res.status(403).json({ error: 'Faqat admin yoki HR' });
        const { entries } = req.body || {};
        if (!Array.isArray(entries))
            return res.status(400).json({ error: 'entries massiv bo\'lishi kerak' });
        // Tur aralashishi himoyasi (HAR QANDAY rol): login/rol/ism/salesManagerId faqat satr
        const T = require('../services/hrTypes');
        if (entries.some(en => !en || typeof en !== 'object' || Array.isArray(en)
            || ['login', 'role', 'name'].some(k => !T.isText(en[k])) || (!T.isText(en.salesManagerId) && T.normId(en.salesManagerId) === null)))
            return res.status(400).json({ error: "sync-roles: noto'g'ri turdagi maydon", code: 'HR_BAD_TYPE' });
        const validRoles = ['admin', 'teacher', 'sales_manager', 'rop', 'employee', 'targetolog', 'administrator', 'boshqaruvchi', 'yordamchi', 'hr', 'tozalovchi'];
        // HR: har bir yozuv (akkaunt + unga bog'langan HR yozuvlari) oldin ham, keyin ham oddiy bo'lishi shart
        // (server/services/hrAccess.js) — jim o'tkazib yubormasdan 403
        if (actorHr) {
            for (const entry of entries) {
                const login = entry?.login?.trim();
                if (!login) continue;
                if (!HRA.roleTextOrdinary(entry.role) || (validRoles.includes(entry.role) && !HRA.isOrdinaryAccountRole(entry.role))
                    || !await hrMayWrite({ logins: [login], names: entry.name ? [entry.name] : [] }))
                    return res.status(403).json(HRA.DENY);
            }
        }
        let updated = 0;
        for (const entry of entries) {
            const login = entry?.login?.trim();
            const role = entry?.role;
            const name = entry?.name?.trim();
            const salesManagerId = entry?.salesManagerId;
            if (!login || !validRoles.includes(role)) continue;
            const user = await findUserByEmail(login);
            if (user && !(user.email === 'admin' && user.role === 'admin')) {
                const fields = {};
                if (user.role !== role) fields.role = role;
                if (name && user.name !== name) fields.name = name;
                if (Object.keys(fields).length) {
                    await updateUser(user.id, fields);
                    updated++;
                }
                if (role !== 'sales_manager') await setSalesManagerUserLink(user.id, '');
                else if (salesManagerId !== undefined) await setSalesManagerUserLink(user.id, salesManagerId);
            }
        }
        res.json({ ok: true, updated });
    } catch (err) {
        console.error('POST /sync-roles', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

router.post('/login', async (req, res) => {
    try {
        const { email, password } = req.body || {};
        if (!email?.trim() || !password)
            return res.status(400).json({ error: 'Login va parol kiriting' });
        const user = await findUserByEmail(email.trim());
        if (!user || !bcrypt.compareSync(password, user.password_hash))
            return res.status(401).json({ error: 'Login yoki parol noto\'g\'ri' });
        // Rahbar qarori: HR'da nofaol (ishdan ketgan) xodim kira olmaydi — asosiy admin bundan mustasno
        if (await isAccountInactive({ id: user.id, email: user.email, role: user.role }))
            return res.status(403).json({ error: INACTIVE_MESSAGE, code: 'ACCOUNT_INACTIVE' });
        const { token, jti } = signToken(user);
        const userAgent = req.headers['user-agent'] || '';
        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
        await createSession({ userId: user.id, jti, userAgent, ip });
        res.json({ token, user: publicUser(user) });
    } catch (err) {
        console.error('POST /login', err);
        if (err.code === 'AMBIGUOUS_LOGIN') return res.status(409).json({ error: err.message });
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// 150-ish: o'quvchining o'zi (CRM'da admin biriktirgan login/parol bilan)
// ilovaga real kirishi uchun — admin/xodim login'idan alohida, chunki
// o'quvchi hisob ma'lumotlari `users` jadvalida emas, `students.extra_data`
// ichida saqlanadi. Muvaffaqiyatli kirishda xuddi admin login'idagi kabi
// signToken + createSession ishlatiladi (sessions jadvali umumiy, faqat
// role='student' orqali farqlanadi).
router.post('/student-login', async (req, res) => {
    try {
        const { login, password } = req.body || {};
        if (!login?.trim() || !password)
            return res.status(400).json({ error: 'Login va parol kiriting' });
        const SAL = require('../services/studentAppLogin');
        let student = await findStudentByLogin(login.trim());
        // Login hali yaratilmagan (telefon band edi / keyin qo'shilgan) — shu telefonli yagona o'quvchiga hozir yaratiladi
        if (!student && await SAL.createOnLogin(require('../db').pool, login.trim())) student = await findStudentByLogin(login.trim());
        if (!student || !student.passwordHash || !bcrypt.compareSync(password, student.passwordHash)) {
            // Diagnostika (raqam yashirilgan, parol yozilmaydi): qaysi sabab ko'p — raqam CRM'da yo'qmi yoki parol xatomi
            const digits = String(login).replace(/\D/g, '');
            const reason = !student ? 'raqam-topilmadi' : !student.passwordHash ? 'parol-yoq' : 'parol-xato';
            console.warn(`[student-login] 401 ${reason} login=…${digits.slice(-4) || '?'} len=${digits.length}${student ? ' student=' + student.id : ''}`);
            return res.status(401).json({ error: !student
                ? "Bu raqam bo'yicha o'quvchi topilmadi. CRM'da yozilgan raqamni kiriting yoki sotuv menejeringizga murojaat qiling"
                : student.appPasswordChangedAt
                    ? "Parol noto'g'ri. Siz parolni o'zingiz almashtirgansiz. Unutgan bo'lsangiz: @mavriy_bot → «🔑 Ilova paroli» — parol telefonning oxirgi 4 raqamiga qaytadi"
                    : student.appLoginAuto === false
                        ? "Parol noto'g'ri. Menejer bergan parolni kiriting yoki @mavriy_bot → «🔑 Ilova paroli» orqali tiklang"
                        : "Parol noto'g'ri. Parol — telefon raqamingizning oxirgi 4 ta raqami. Bo'lmasa @mavriy_bot → «🔑 Ilova paroli»" });
        }
        const { token, jti } = signToken({ id: student.id, email: student.login, role: 'student' });
        const userAgent = req.headers['user-agent'] || '';
        // Asl IP: mavr-app imzolagan sarlavha yoki req.ip (trust proxy) — X-Forwarded-For'ning birinchi qiymatiga ishonilmaydi
        const ip = require('../services/studentLoginLimit').clientIp(req);
        await createSession({ userId: student.id, jti, userAgent, ip });
        // Ilovaga ulanganlik (birinchi kirish sanasi, oxirgi kirish, qurilma) — CRM kabinetlarida avtomatik ko'rinadi.
        // mavr-app serverdan chaqirgani uchun asl qurilma x-client-user-agent'da keladi (bo'lmasa o'zi)
        await require('../services/studentAppLogin').recordAppLogin(require('../db').pool, student.id,
            req.headers['x-client-user-agent'] || userAgent).catch(() => {});
        res.json({ token, student: {
            id: student.id,
            // CRM/Sotuvdagi ID bilan bir xil ko'rinadigan identifikator.
            studentId: await getStudentPublicId(student),
            name: student.name,
            login: student.login,
            lang: LEAD_LANGUAGES.includes(student.subject) ? student.subject : 'english',
            // Avtomatik/standart parol (oxirgi 4 raqam) bilan kirdi — ilova almashtirishni taklif qiladi (majburiy emas)
            passwordChangeSuggested: false // 2026-12-17: yagona qoida — almashtirish taklif qilinmaydi
        } });
    } catch (err) {
        if (err.code === 'AMBIGUOUS_LOGIN') return res.status(409).json({ error: err.message, code: 'AMBIGUOUS_LOGIN' });
        console.error('POST /student-login', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// 7-vazifa: har bir xodim CRM ichidagi "Mobil ilova" bo'limini o'zining
// (avtomatik yaratilgan) demo o'quvchi hisobi bilan, login talab qilinmasdan
// ko'rishi uchun — bu token frontendda `mv_student_token`ga yoziladi va
// /student/ iframe'i uni haqiqiy o'quvchi tokeni sifatida o'qiydi (bir xil
// origin, `student-app/services/studentAuthStore.ts`). ID emas, faqat
// authRequired orqali tasdiqlangan foydalanuvchining O'ZINING hrEmployees
// yozuvi orqali topilgan demo hisob qaytariladi — boshqa xodimning demo
// profilini so'rab bo'lmaydi.
router.get('/my-demo-token', authRequired, async (req, res) => {
    try {
        if (req.user.role === 'admin' || req.user.role === 'boshliq')
            return res.status(403).json({ error: 'Admin uchun mavjud emas' });
        const employee = await getHrEmployeeByLogin(req.user.email);
        if (!employee) return res.status(404).json({ error: 'Xodim topilmadi' });
        const student = await findDemoStudentByEmployeeId(employee.id);
        if (!student) return res.status(404).json({ error: 'Demo hisob hali yaratilmagan' });
        const { token, jti } = signToken({ id: student.id, email: student.login, role: 'student' });
        const userAgent = req.headers['user-agent'] || '';
        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
        await createSession({ userId: student.id, jti, userAgent, ip });
        res.json({ token, student: {
            id: student.id,
            studentId: await getStudentPublicId(student),
            name: student.name,
            login: student.login,
            lang: LEAD_LANGUAGES.includes(student.subject) ? student.subject : 'english'
        } });
    } catch (err) {
        console.error('GET /my-demo-token', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

router.get('/me', authRequired, async (req, res) => {
    try {
        const user = await findUserById(req.user.id);
        if (!user) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
        res.json({ user: publicUser(user), impersonatedBy: req.user.imp || null });
    } catch (err) { res.status(500).json({ error: 'Server xatoligi' }); }
});

// 74-vazifa: sotuv menejeri, ROP va asosiy admin o'zaro muloqotida
// kontaktning namuna emas, haqiqiy akkauntdagi ism va avatari ko'rinadi.
router.get('/staff-directory', authRequired, async (req, res) => {
    try {
        if (!['admin', 'rop', 'sales_manager', 'boshliq'].includes(req.user.role)) {
            return res.status(403).json({ error: 'Xodimlar katalogiga ruxsat yo\'q' });
        }
        const users = await listUsersByRoles(['admin', 'rop', 'sales_manager']);
        res.json({ users: users.map(publicUser) });
    } catch (err) {
        console.error('GET /staff-directory', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

router.patch('/me', authRequired, async (req, res) => {
    try {
        const { name, email, phone, bio, location, avatar } = req.body || {};
        const user = await findUserById(req.user.id);
        if (!user) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
        const fields = {};
        if (name !== undefined) {
            if (!String(name).trim()) return res.status(400).json({ error: 'Ism bo\'sh bo\'lmasligi kerak' });
            fields.name = String(name).trim();
        }
        if (email !== undefined) {
            const trimmed = String(email).trim();
            if (!trimmed) return res.status(400).json({ error: 'Email bo\'sh bo\'lmasligi kerak' });
            const existing = await findUserByEmail(trimmed);
            if (existing && existing.id !== user.id)
                return res.status(409).json({ error: 'Bu email allaqachon band' });
            fields.email = trimmed;
        }
        if (phone !== undefined) fields.phone = String(phone).trim();
        if (bio !== undefined) fields.bio = String(bio).trim();
        if (location !== undefined) fields.location = String(location).trim();
        if (avatar !== undefined) {
            // Rasmni olib tashlash = yana o'zining tayyor jamoa avatari (bo'sh doira emas)
            if (!String(avatar)) fields.avatar = user.role === 'student' ? '' : TEAM_AV.pickTeamAvatar(user.id, TEAM_AV.guessGender(user.name));
            else {
                const v = avatarValue(String(avatar));
                if (v.error && String(avatar) !== String(user.avatar || '')) return res.status(v.status).json({ error: v.error });
                fields.avatar = String(avatar);
            }
        }
        const updated = await updateUser(user.id, fields);
        res.json({ user: publicUser(updated) });
    } catch (err) {
        console.error('PATCH /me', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

router.post('/change-password', authRequired, async (req, res) => {
    if (req.user.imp) return res.status(403).json({ error: "Xodim kabinetida parol va sessiyalarni o'zgartirib bo'lmaydi" });
    try {
        const { currentPassword, newPassword } = req.body || {};
        if (!currentPassword || !newPassword)
            return res.status(400).json({ error: 'Joriy va yangi parol kiriting' });
        if (newPassword.length < 6)
            return res.status(400).json({ error: 'Yangi parol kamida 6 ta belgidan iborat bo\'lishi kerak' });
        const user = await findUserById(req.user.id);
        if (!user || !bcrypt.compareSync(currentPassword, user.password_hash))
            return res.status(401).json({ error: 'Joriy parol noto\'g\'ri' });
        await updateUser(user.id, { passwordHash: bcrypt.hashSync(newPassword, 10) });
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ error: 'Server xatoligi' }); }
});

// ── Sessiyalar ────────────────────────────────────────────────────────────────

router.get('/sessions', authRequired, async (req, res) => {
    try {
        const rows = await getSessionsByUserId(req.user.id);
        const sessions = rows.map(s => ({
            id: s.id, userAgent: s.user_agent, ip: s.ip,
            createdAt: s.created_at, lastSeen: s.last_seen,
            isCurrent: s.jti === req.user.jti
        }));
        res.json({ sessions });
    } catch (err) { res.status(500).json({ error: 'Server xatoligi' }); }
});

router.delete('/sessions/others', authRequired, async (req, res) => {
    if (req.user.imp) return res.status(403).json({ error: "Xodim kabinetida parol va sessiyalarni o'zgartirib bo'lmaydi" });
    try {
        if (!req.user.jti) return res.status(400).json({ error: 'Joriy token eski formatda' });
        await deleteOtherSessions(req.user.id, req.user.jti);
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ error: 'Server xatoligi' }); }
});

router.delete('/sessions/:id', authRequired, async (req, res) => {
    if (req.user.imp) return res.status(403).json({ error: "Xodim kabinetida parol va sessiyalarni o'zgartirib bo'lmaydi" });
    try {
        const session = await getSessionById(req.params.id);
        if (!session || session.user_id !== req.user.id)
            return res.status(404).json({ error: 'Sessiya topilmadi' });
        if (session.jti === req.user.jti)
            return res.status(400).json({ error: 'Joriy sessiyani bu yo\'l bilan o\'chirib bo\'lmaydi.' });
        await deleteSession(req.params.id);
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ error: 'Server xatoligi' }); }
});

// Admin xodim kabinetiga kirib, u qanday ishlayotganini tekshiradi
// (Domwork admin panelidagi kabi). Faqat to'liq admin (Administrator/qabulxona
// emas), faqat admin bo'lmagan xodimga. Har kirish sessiyalar jadvalida
// "Admin <ism> kirdi" deb qoladi va serverda log yoziladi; token 4 soat.
const IMPERSONATE_BY = new Set(['admin', 'boshliq', 'boshqaruvchi']);
const IMPERSONATE_DENY = new Set(['admin', 'boshliq', 'boshqaruvchi', 'student']);
router.post('/impersonate', authRequired, async (req, res) => {
    try {
        if (req.user.imp) return res.status(403).json({ error: 'Avval admin kabinetiga qayting' });
        if (!IMPERSONATE_BY.has(req.user.realRole)) return res.status(403).json({ error: 'Faqat admin xodim kabinetiga kira oladi' });
        const login = String(req.body?.login || '').trim();
        if (!login) return res.status(400).json({ error: 'Xodim logini kerak' });
        const target = await findUserByEmail(login);
        if (!target) return res.status(404).json({ error: "Bu xodimga CRM'ga kirish hisobi ochilmagan" });
        if (IMPERSONATE_DENY.has(target.role) || target.id === req.user.id)
            return res.status(403).json({ error: "Admin kabinetiga bu yo'l bilan kirib bo'lmaydi" });
        const admin = await findUserById(req.user.id);
        const { token, jti } = signToken(target, { impersonatedBy: { id: req.user.id, name: admin?.name || '' } });
        const ip = (req.headers['x-forwarded-for'] || '').split(',')[0].trim() || req.socket?.remoteAddress || '';
        await createSession({ userId: target.id, jti, userAgent: `Admin ${admin?.name || req.user.id} kirdi`, ip });
        console.log(`[impersonate] admin=${req.user.id} (${admin?.name || ''}) -> user=${target.id} (${target.name}, ${target.role})`);
        res.json({ token, user: publicUser(target), impersonatedBy: { id: req.user.id, name: admin?.name || '' } });
    } catch (err) {
        console.error('POST /impersonate', err);
        if (err.code === 'AMBIGUOUS_LOGIN') return res.status(409).json({ error: err.message });
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

router.post('/logout', authRequired, async (req, res) => {
    try {
        if (req.user.jti) await deleteSessionByJti(req.user.jti);
        res.json({ ok: true });
    } catch (err) { res.status(500).json({ error: 'Server xatoligi' }); }
});

// ── Avatar ────────────────────────────────────────────────────────────────────

const AVATAR_DIR = path.join(DATA_DIR, 'avatars');

// Ochiq: galereya uchun yangi jamoa avatarlari ro'yxati (papkadan)
router.get('/team-avatars', (req, res) => res.json({ m: TEAM_AV.TEAM_V2.m, f: TEAM_AV.TEAM_V2.f }));

// Avatar qiymati: jamoa avatari (/images/team/v2/[mf]NN yoki eski m01..f15) yoki yuklangan rasm (data:image, ≤2MB)
const TEAM_AV = require('../services/teamAvatar');
function avatarValue(dataUrl) {
    if (typeof dataUrl === 'string' && TEAM_AV.isTeamAvatar(dataUrl)) return { value: dataUrl };
    if (typeof dataUrl !== 'string' || !/^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(dataUrl))
        return { status: 400, error: 'Yaroqsiz rasm formati' };
    // Uzunlik tekshiruvi: ~2MB base64 → ~1.5MB rasm
    if (dataUrl.length > 2 * 1024 * 1024) return { status: 413, error: 'Rasm hajmi katta. Kichikroq rasm tanlang.' };
    return { value: dataUrl };
}

router.post('/avatar-for/:userLogin', authRequired, async (req, res) => {
    try {
        if (req.user.role !== 'admin')
            return res.status(403).json({ error: 'Faqat admin boshqa foydalanuvchiga rasm o\'rnatishi mumkin' });
        const login = decodeURIComponent(req.params.userLogin);
        const target = await findUserByEmail(login);
        if (!target) return res.status(404).json({ error: 'Foydalanuvchi topilmadi' });
        const v = avatarValue((req.body || {}).dataUrl);
        if (v.error) return res.status(v.status).json({ error: v.error });
        // Avval jamoa avatari req.user.id (adminning o'zi)ga yozilib qolardi — endi faqat tanlangan xodimga
        const updated = await updateUser(target.id, { avatar: v.value });
        res.json({ ok: true, url: v.value, user: publicUser(updated) });
    } catch (err) {
        console.error('POST /avatar-for', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// Xodim o'zi: galereyadan jamoa avatari yoki o'z rasmi
router.post('/avatar', authRequired, async (req, res) => {
    try {
        const v = avatarValue((req.body || {}).dataUrl);
        if (v.error) return res.status(v.status).json({ error: v.error });
        // Railway da fayl tizimi yo'qoladi — data URL ni DB ga saqlaymiz
        const updated = await updateUser(req.user.id, { avatar: v.value });
        res.json({ url: v.value, user: publicUser(updated) });
    } catch (err) {
        console.error('POST /avatar', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// 2026-12-16: HR xodimi avatari (login akkaunti yo'q xodimlar uchun) — onlayn ofisda base64 o'rniga havola
router.get('/emp-avatar/:empId', async (req, res) => {
    const id = String(req.params.empId || '').replace(/[^a-zA-Z0-9_\-]/g, '').slice(0, 64);
    if (!id) return res.status(400).send('Invalid');
    try {
        const { rows: [e] } = await require('../db').pool.query('SELECT avatar FROM hr_employees WHERE id = $1', [id]);
        const m = String(e?.avatar || '').match(/^data:image\/(\w+);base64,(.+)$/);
        if (!m) return res.status(404).send('Not found');
        res.setHeader('Content-Type', `image/${m[1]}`);
        res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
        return res.send(Buffer.from(m[2], 'base64'));
    } catch { return res.status(500).send('Err'); }
});

router.get('/avatar/:userId', async (req, res) => {
    // Faqat UUID formatiga ruxsat (path traversal himoyasi)
    const safeId = req.params.userId.replace(/[^a-zA-Z0-9\-]/g, '');
    if (!safeId || safeId.length > 64) return res.status(400).send('Invalid');

    // Avval DB dan avatarni olamiz (Railway da fayl tizimi yo'qoladi)
    try {
        const user = await findUserById(safeId);
        if (user?.avatar?.startsWith('data:image/')) {
            const matches = user.avatar.match(/^data:image\/(\w+);base64,(.+)$/);
            if (matches) {
                const mimeType = `image/${matches[1]}`;
                const buffer = Buffer.from(matches[2], 'base64');
                res.setHeader('Content-Type', mimeType);
                res.setHeader('Cache-Control', req.query.v ? 'public, max-age=604800, immutable' : 'public, max-age=3600');
                return res.send(buffer);
            }
        }
    } catch { /* file fallback ga o'tamiz */ }

    // Fallback: eski fayl tizimidan (lokal dev uchun)
    const filePath = path.join(AVATAR_DIR, `${safeId}.jpg`);
    if (!filePath.startsWith(AVATAR_DIR)) return res.status(403).send('Ruxsat yo\'q');
    if (!fs.existsSync(filePath)) return res.status(404).send('Not found');
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.sendFile(filePath);
});

module.exports = router;
