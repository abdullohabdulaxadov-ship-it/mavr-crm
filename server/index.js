require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('node:fs');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');

const authRoutes = require('./routes/auth');
const stateRoutes = require('./routes/state');
const leadsRoutes = require('./routes/leads');
const { router: uploadsRouter, UPLOADS_DIR } = require('./routes/uploads');
const { createService: createCallMedia } = require('./services/callRecordingMedia');
const { pool: callMediaPool, DATA_DIR: callMediaDataDir } = require('./db');
const telephonyRoutes = require('./routes/telephony');
const smsRoutes = require('./routes/sms');
const marketingRoutes = require('./routes/marketing');
const analyticsRoutes = require('./routes/analytics');
const metaRoutes = require('./routes/meta');
const telegramRoutes = require('./routes/telegram');
const publicSalesApiRoutes = require('./routes/publicSalesApi');
const hrRoutes = require('./routes/hr');
// 6-vazifa: Sotuv bo'limi «Maktablar» moduli — maktablar katalogi
const schoolsRoutes = require('./routes/schools');
const { createSchoolFinanceRouter } = require('./routes/schoolFinance');
const { createStudentRouter, createStudentShell } = require('./routes/students');
// Cash routes are staged behind an operator flag AND a committed DB marker.
// A code release alone cannot create a live payment path.
const task9CashEnabled = process.env.TASK9_CASH_ENABLED === 'true';
const task9ReceiptWorkerEnabled = task9CashEnabled && process.env.TASK9_RECEIPT_WORKER_ENABLED === 'true';
const task10BulkMessages = require('./services/studentBulkMessages').createService({ pool: require('./db').pool });
const task10BulkWorkerEnabled = process.env.TASK10_BULK_SEND_ENABLED === 'true'
    && process.env.TASK10_BULK_WORKER_ENABLED === 'true';
// 7-vazifa: «Guruhlar» boshqaruv moduli
const groupsRoutes = require('./routes/groups');
// 2-vazifa, 4-bosqich: xodimlar jarimalari
const penaltiesRoutes = require('./routes/penalties');
const salaryRoutes = require('./routes/salaries').router;
const leavesRoutes = require('./routes/leaves');
// HR «Davomat va vaqt nazorati» (Mavr Face ID: yuz + bino lokatsiyasi)
const { router: attendanceRoutes } = require('./routes/attendance');
const faceAttendanceRoutes = require('./routes/faceAttendance');
// Ko'p rolli Telegram bot (@Mavroy_bot): xodim, ROP, o'qituvchi, o'quvchi menyulari
const { router: botRoutes, webhookRouter: botWebhookRoutes } = require('./routes/telegramBot');

const app = express();
// Yo'l xavfsizligi: boshqa hamma middleware'dan oldin (xavfliYol pastda, YOPIQ_YOLLAR yonida).
app.use((req, res, next) => {
    const raw = (req.originalUrl || req.url || '').split('?')[0];
    if (xavfliYol(req.path) || xavfliYol(raw)) return res.status(404).send('Sahifa topilmadi');
    next();
});
const PORT = process.env.PORT || 3000;
const BIND_HOST = process.env.BIND_HOST || '0.0.0.0';
const ROOT = path.join(__dirname, '..');

// Railway ilovani bitta reverse-proxy orqasida ishga tushiradi va har bir
// so'rovga X-Forwarded-For header'ini qo'shadi. Express'ning standart
// "trust proxy=false" sozlamasida bu header'ga ishonilmaydi, natijada
// express-rate-limit uni ANIQLAMAY, xavfsizlik tekshiruvi sifatida
// ValidationError tashlab, so'rovni servergacha yetkazmay to'xtatib
// qo'yishi mumkin edi (jumladan webhook so'rovlarini). "1" qiymati faqat
// BITTA ishonchli proxy qatlamiga (Railway'ning o'ziga) ishonishni
// bildiradi — undan uzoqroqdagi (soxta) header'lar hisobga olinmaydi.
app.set('trust proxy', 1);

// Student App: mavriyat.uz/student → mavr-app serveri (STUDENT_APP_URL). Helmet/CORS/body parser'dan OLDIN —
// so'rov va javob o'zgarishsiz oqim sifatida uzatiladi (server/services/studentAppProxy.js).
const STUDENT_APP_URL = String(process.env.STUDENT_APP_URL || '').trim();
if (STUDENT_APP_URL) app.use('/student', require('./services/studentAppProxy').createProxy(STUDENT_APP_URL));
// Sir bo'lmasa mavr-app'ning X-Mavr-Client-* imzosi tekshirilmaydi — login cheklovi barcha o'quvchilar uchun bitta IP'da
if (STUDENT_APP_URL && !String(process.env.STUDENT_APP_SHARED_SECRET || '').trim())
    console.warn('[student-app] STUDENT_APP_URL bor, lekin STUDENT_APP_SHARED_SECRET yo\'q — mavr-app so\'rovlari asl IP\'siz (login cheklovi bitta IP\'da). Ikkala servisga bir xil sir qo\'ying.');

// ── Xavfsizlik middleware'lari ────────────────────────────────────────────────

// Muhim xavfsizlik headerlari: CSP, HSTS, X-Frame-Options, X-Content-Type va h.k.
app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: ["'self'", "'unsafe-inline'"],   // vanilla JS uchun
            // Helmet standart bo'yicha scriptSrcAttr'ni 'none' qilib qo'yadi (scriptSrc'dan mustaqil
            // ravishda), bu esa butun ilova bo'ylab ishlatiladigan onclick="..." kabi inline
            // atributlarni block qilib qo'yardi (masalan, Skriptlar bo'limida "Tahrirlash" tugmasi).
            scriptSrcAttr: ["'unsafe-inline'"],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            imgSrc: ["'self'", "data:", "blob:", "https:"],
            fontSrc: ["'self'", "data:", "https://fonts.gstatic.com"],
            // Radio bo'limi: stansiya qidiruvi radio-browser.info'ning turli oyna
            // (mirror) subdomenlaridan birortasiga so'rov yuborishi mumkin (de1, nl1,
            // at1, all va h.k.) — shuning uchun konkret bitta subdomen emas, butun
            // *.api.radio-browser.info joylashuvi ruxsat etiladi.
            // Tarjimon bo'limi: Google Translate'ning bepul, kalitsiz endpointiga
            // to'g'ridan-to'g'ri brauzerdan so'rov yuboriladi
            // (student-app/app/(tabs)/translator.tsx) — 154-ish qayta ish 12'da
            // MyMemory'dan almashtirildi, chunki uning "tarjima xotirasi" bazasi
            // ko'pincha butunlay noto'g'ri (yoki tarjima qilinmagan) natija berardi.
            // "blob:" — ImagePicker orqali tanlangan rasm/audio faylni serverga
            // yuklashdan oldin haqiqiy Blob'ga aylantirish uchun `fetch(blob:...)`
            // chaqiriladi (masalan Hamjamiyat posti, kutubxona rasm/audio yuklash).
            // imgSrc'da "blob:" bor edi (shu sabab tanlangan rasm mahalliy oldindan
            // ko'rishda ko'rinardi), lekin connectSrc'da yo'q edi — natijada haqiqiy
            // yuklash bosqichi jim xato bilan (`TypeError: Failed to fetch`) buzilardi.
            connectSrc: ["'self'", "blob:", "https://*.api.radio-browser.info", "https://translate.googleapis.com"],
            // Real radio stansiyalarining audio oqimi (stream) manzili oldindan
            // ma'lum emas — radio-browser.info katalogidan qaysi haqiqiy translyatsiya
            // serveri qaytishi har xil bo'ladi (BBC, Capital, NPR va h.k. o'zlarining
            // domenlaridan translyatsiya qiladi) — imgSrc'dagi kabi keng https: ruxsati.
            mediaSrc: ["'self'", "https:"],
            // YouTube video darslarni CRM'da va ilovada ko'rsatish uchun (Videodars/
            // Slaydlar bo'limlariga qo'yilgan havolalar) — boshqa hamma joyda 'none' qoladi.
            frameSrc: ["'self'", "https://www.youtube.com", "https://www.youtube-nocookie.com"],
            objectSrc: ["'none'"],
            baseUri: ["'self'"],
        }
    },
    crossOriginEmbedderPolicy: false,  // rasm/media uchun
    // Helmet standart bo'yicha "no-referrer" qo'yadi — bu esa YouTube'ga sahifamiz
    // manzilini butunlay yashiradi, natijada YouTube o'zining "faqat ruxsat etilgan
    // saytlarda ko'rsatish" tekshiruvini o'tkaza olmay, aslida joylashtirishga (embed)
    // ruxsat berilgan videolarni ham "Xato 153" bilan rad etadi.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
}));

// CORS: faqat ruxsat berilgan manzillar — CRM'ning login/o'quvchi/holat
// API'lari uchun. Agar Railway'da ALLOWED_ORIGINS o'zgaruvchisi qo'lda
// o'rnatilgan bo'lsa, bu ro'yxat TO'LIQ almashtiriladi.
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || 'https://mavriyat.uz,http://localhost:3000')
    .split(',').map(o => o.trim());

// /api/leads — lid-qo'lga kiritish (landing page) webhooki. Bu saytlar
// (domwork/homework va h.k.) turli hosting'larda (Netlify, Vercel, bepul
// subdomenlar) joylashishi va domeni istalgan vaqt o'zgarishi mumkin —
// shu sabab bu bitta endpoint uchun CORS domen bo'yicha CHEKLANMAYDI,
// istalgan manbadan so'rov qabul qilinadi. Xavfsizlik X-Webhook-Secret
// orqali ta'minlanadi (server/middleware/webhook.js) — bu faqat yangi lid
// yaratish huquqini beradi, boshqa hech qanday CRM ma'lumotiga kirish yo'q.
const corsOptionsDelegate = (req, cb) => {
    if (req.path === '/api/leads' || req.path.startsWith('/api/leads/')) {
        return cb(null, { origin: true, credentials: false });
    }
    // /api/public/* — tashqi (server-to-server) tahlil vositalari uchun,
    // brauzer cookie/sessiyasiga bog'liq emas — X-Api-Key orqali
    // himoyalangan (server/middleware/publicApiKey.js), shu sabab domen
    // bo'yicha CHEKLANMAYDI.
    if (req.path.startsWith('/api/public/')) {
        return cb(null, { origin: true, credentials: false });
    }
    const origin = req.headers.origin;
    // O'zimizning domen (masalan /jamoa ilovasining type="module" skriptlari
    // brauzer tomonidan Origin sarlavhasi bilan so'raladi) — har doim ruxsat.
    let sameHost = false;
    try { sameHost = !!origin && new URL(origin).host === req.headers.host; } catch { sameHost = false; }
    if (!origin || sameHost || ALLOWED_ORIGINS.includes(origin)) {
        return cb(null, { origin: true, credentials: true });
    }
    cb(new Error(`CORS: ${origin} ruxsat etilmagan`));
};

app.use(cors(corsOptionsDelegate));

// Sekin internet: JSON/JS/CSS javoblari gzip bilan (server/middleware/compress.js)
app.use(require('./middleware/compress').compress());

// ── Rate limiting ─────────────────────────────────────────────────────────────

// Login: daqiqada 10 urinish — brute-force oldini oladi
const loginLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 10,
    message: { error: 'Juda ko\'p urinish. 1 daqiqa kutib qayta urining.' },
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,  // muvaffaqiyatli loginlar hisoblanmaydi
});

// API umumiy: minutiga 200 so'rov. Telegram bot webhooki bundan ozod — u Telegram serverlaridan
// keladi (bir nechta IP), har bir tugma bosilishi alohida so'rov, va uning o'z chegarasi bor.
function apiUserKey(req) {
    const h = req.headers.authorization || '';
    const token = h.startsWith('Bearer ') ? h.slice(7) : null;
    if (!token) return null;
    try {
        const p = require('jsonwebtoken').verify(token, require('./middleware/auth').JWT_SECRET);
        return p && p.id != null ? 'u:' + p.id : null;
    } catch { return null; }
}
const apiLimit = rateLimit({
    windowMs: 60 * 1000,
    // Tizimga kirgan xodim: o'z kaliti (foydalanuvchi id) bo'yicha 1200/daq —
    // kanban, dashboard kabi ekranlar bir ochilishda o'nlab so'rov yuboradi.
    // Anonim so'rovlar esa IP bo'yicha 200/daq qoladi.
    max: req => (apiUserKey(req) ? 1200 : 200),
    keyGenerator: (req, res) => apiUserKey(req) || rateLimit.ipKeyGenerator(req.ip || ''),
    message: { error: 'So\'rovlar haddan oshdi. Biroz kuting.' },
    standardHeaders: true,
    legacyHeaders: false,
    skip: req => req.path.startsWith('/bot/webhook'),
});

// Mijoz xatolari (/api/client-error): foydalanuvchi bo'yicha 30/daq (tokensiz — IP bo'yicha) — log toshib ketmasin
const clientErrorLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    keyGenerator: (req, res) => apiUserKey(req) || rateLimit.ipKeyGenerator(req.ip || ''),
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => res.status(429).end(),
});

// Telegram bot: minutiga 600 yangilanish
const botLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 600,
    message: { error: 'So\'rovlar haddan oshdi.' },
    standardHeaders: true,
    legacyHeaders: false,
});

// Webhook: minutiga 60 so'rov (lead import uchun)
const webhookLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 60,
    message: { error: 'Webhook so\'rovlar haddan oshdi.' },
});

// Tashqi read-only API (/api/public/*): minutiga 30 so'rov — davriy so'rov
// yuboradigan bitta tashqi tahlil vositasi uchun yetarli, lekin ma'lumotni
// haddan tashqari tez-tez so'rab, DB'ga ortiqcha yuklama bermaydi.
const publicApiLimit = rateLimit({
    windowMs: 60 * 1000,
    max: 30,
    message: { error: 'So\'rovlar haddan oshdi. Biroz kuting.' },
    standardHeaders: true,
    legacyHeaders: false,
});

app.use(express.json({
    limit: '6mb',
    // Meta webhook imzosini tekshirish uchun aynan kelgan baytlarni saqlaymiz.
    verify: (req, res, buffer) => { req.rawBody = buffer; },
}));

// ── API routes ────────────────────────────────────────────────────────────────

// Yangilanish ogohlantirishi: ochiq CRM sahifalari o'z versiyasini shu bilan
// solishtiradi (js/update-check.js, server/services/clientVersion.js).
const { getClientVersion, setIndexHtmlProvider } = require('./services/clientVersion');
const { createStaticAssets } = require('./services/staticAssets');
app.get('/api/version', (req, res) => {
    res.set('Cache-Control', 'no-store');
    let release = null;
    try { release = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'release.json'), 'utf8')); } catch { /* izohsiz */ }
    res.json({ version: getClientVersion(), release });
});

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', service: 'Mavriyat.uz API', version: '1.0.0' });
});

app.use('/api/auth/login', loginLimit);
// Student App 2-QA (B1): o'quvchi logini — asl IP (mavr-app imzolagan) + LOGIN kaliti bo'yicha (services/studentLoginLimit.js)
app.use('/api/auth/student-login', require('./services/studentLoginLimit').createStudentLoginLimiters());
// Faqat tokensiz so'rovlar (tashqi lid webhooki) uchun 60/daq IP bo'yicha. Avval bu cheklov
// BARCHA /api/leads/* so'rovlariga qo'llanardi: ofisdagi xodimlar bitta IP'da — kanban, qidiruv va
// 30 soniyalik tekshiruvlar birgalikda 60/daq'dan oshib, Sotuv bo'limi 429 bilan «qotib» qolardi.
// Tizimga kirgan xodimlar umumiy apiLimit (foydalanuvchi bo'yicha 1200/daq) ostida.
app.use('/api/leads', (req, res, next) => (apiUserKey(req) ? next() : webhookLimit(req, res, next)));
app.use('/api/telephony', webhookLimit);
app.use('/api/meta', webhookLimit);
app.use('/api/telegram', webhookLimit);
app.use('/api/bot', botLimit);
app.use('/api/public', publicApiLimit);
app.use('/api', apiLimit);

// Mijoz xatolari (V2 qobig'i yuklanmasa, ishga tushishda xato) — server logiga. Tokensiz ham qabul
// qilinadi (yuklanish bosqichida token bo'lmasligi mumkin); hajm kesiladi, faqat log.
app.post('/api/client-error', clientErrorLimit, (req, res) => {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const cut = (v, n) => String(v ?? '').replace(/[\r\n]+/g, ' ').slice(0, n);
    console.warn('[client-error]', JSON.stringify({
        kind: cut(b.kind, 40), message: cut(b.message, 500), source: cut(b.source, 200),
        page: cut(b.page, 200), ua: cut(req.get('user-agent'), 200), missing: Array.isArray(b.missing) ? b.missing.slice(0, 20).map(x => cut(x, 60)) : [],
    }));
    res.status(204).end();
});

// Bot majburiyati (BOT_GATE_ENABLED=1 bo'lsa): @mavriy_bot'ga ulanmagan xodim uchun API 423 qaytaradi
app.use(require('./services/botGate').gateMiddleware(token => require('jsonwebtoken').verify(token, require('./middleware/auth').JWT_SECRET)));
// Kommunal qulfi (boshqaruvchi, oy oxiri 12:00 dan 3 rasm yuklanmaguncha) — serverda ham 423
app.use(require('./services/kommunalV2').lockMiddleware({ pool: require('./db').pool, jwtVerify: token => require('jsonwebtoken').verify(token, require('./middleware/auth').JWT_SECRET), localNow: () => require('./services/davomat').localNow() }));
app.use('/api/bot-link', require('./routes/botLink'));
app.use('/api/auth', authRoutes);
app.use('/api/state', stateRoutes);
app.use('/api/leads', leadsRoutes);
// V2: 2+6 dasturi va Kitoblar
const { twoSixRouter, booksRouter, onlineRouter } = require('./routes/twoSixV2');
app.use('/api/online', onlineRouter);
app.use('/api/v2', require('./routes/v2Extra'));
app.use('/api/locks', require('./routes/locks'));
app.use('/api/admin/migrations', require('./routes/adminMigrations'));
app.use('/api/twosix', twoSixRouter);
app.use('/api/books', booksRouter);
app.use('/api/upload', uploadsRouter);
app.use('/api/telephony', telephonyRoutes);
app.use('/api/sms', smsRoutes);
app.use('/api/marketing', marketingRoutes);
app.use('/api/analytics', analyticsRoutes);
app.use('/api/meta', metaRoutes);
app.use('/api/telegram', telegramRoutes);
app.use('/api/public/sales', publicSalesApiRoutes);
app.use('/api/hr', hrRoutes);
// Mavr English o'quvchi ilovasi — faqat o'qish (o'quvchi tokeni bilan)
app.use('/api/student-app', require('./routes/studentApp'));
app.use('/api/assistant-sessions', require('./routes/assistantSessions'));
app.use('/api/schools/finance', createSchoolFinanceRouter({
    authRequired: require('./middleware/auth').authRequired,
    pool: require('./db').pool,
    directory: require('./services/schoolDirectory'),
    groups: require('./services/studyGroups'),
}));
app.use('/api/schools', schoolsRoutes);
app.use('/api/groups', groupsRoutes);
app.use('/api/import', require('./routes/importTwoSix'));
// Student App login/parol — sotuv menejeri (o'z o'quvchisi), ROP (jamoasi), admin/boshqaruvchi/qabulxona (hammasi)
app.use('/api/students', require('./routes/studentAppLogin'));
app.use('/api/students', createStudentRouter({
    authRequired: require('./middleware/auth').authRequired,
    roster: require('./services/studentRoster').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
    }),
    trials: require('./services/studentTrials').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
        upsertLeadWithClient: require('./db').upsertLeadWithClient,
        ensure: require('./services/studyGroups').ensureStudyTables,
    }),
    promotion: require('./services/studentPromotion').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
        upsertLeadWithClient: require('./db').upsertLeadWithClient,
        ensure: require('./services/studyGroups').ensureStudyTables,
        appLoginAuto: require('./services/studentAppLogin').createAutoService({ pool: require('./db').pool,
            // Lokal stend: STUDENT_APP_BOT_DRYRUN=1 — Telegram/SMS'ga yubormaydi, matnni (parol maskalangan) faylga yozadi
            ...(process.env.STUDENT_APP_BOT_DRYRUN === '1' ? require('./services/studentAppLogin').dryRunSenders(process.env.STUDENT_APP_BOT_DRYRUN_FILE) : {}) }),
    }),
    enroll: require('./services/studentEnroll').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
        upsertLeadWithClient: require('./db').upsertLeadWithClient,
        appLoginAuto: require('./services/studentAppLogin').createAutoService({ pool: require('./db').pool,
            ...(process.env.STUDENT_APP_BOT_DRYRUN === '1' ? require('./services/studentAppLogin').dryRunSenders(process.env.STUDENT_APP_BOT_DRYRUN_FILE) : {}) }),
    }),
    createStudent: require('./services/studentCreate').createService({ pool: require('./db').pool }),
    bulkMessages: task10BulkMessages,
    cash: task9CashEnabled ? require('./services/studentCash').createService({ pool: require('./db').pool, enabled: true,
        upsertLeadWithClient: require('./db').upsertLeadWithClient }) : undefined,
    refunds: task9CashEnabled ? require('./services/studentRefunds').createService({ pool: require('./db').pool, enabled: true }) : undefined,
    receipts: task9CashEnabled ? require('./services/studentReceipts').createService({ pool: require('./db').pool }) : undefined,
    receiptDelivery: task9CashEnabled ? require('./services/studentReceiptDelivery').createService({ pool: require('./db').pool }) : undefined,
    records: require('./services/studentRecords').createService({ pool: require('./db').pool }),
    archive: require('./services/studyGroups'),
    notes: require('./services/studentNotes').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
    }),
    history: require('./services/studentHistory').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
    }),
    profiles: require('./services/studentProfiles').createService({
        pool: require('./db').pool,
        groups: require('./services/studyGroups'),
        notesEnabled: true,
        archiveEnabled: true,
        cashEnabled: task9CashEnabled,
        receiptsEnabled: task9CashEnabled,
    }),
}));
if (task9CashEnabled) {
    app.use('/api/receipt-delivery', require('./routes/studentReceiptSettings').createReceiptSettingsRouter({
        authRequired: require('./middleware/auth').authRequired,
        settings: require('./services/studentReceiptSettings').createService({
            pool: require('./db').pool,
            operatorReady: () => task9ReceiptWorkerEnabled,
            providerReady: () => require('./services/telegramApi').isConfigured(),
        }),
    }));
}
app.use('/api/penalties', penaltiesRoutes);
app.use('/api/salaries', salaryRoutes);
app.use('/api/leaves', leavesRoutes);
app.use('/api/ruxsat', require('./routes/ruxsat'));
app.use('/api/attendance', attendanceRoutes);
app.use('/api/face-attendance', faceAttendanceRoutes);
app.use('/api/bot', botWebhookRoutes);
app.use('/api/bot', botRoutes);

// ── Static files ──────────────────────────────────────────────────────────────

// ── Uploaded files ────────────────────────────────────────────────────────────
const publicCallMedia = createCallMedia({ pool: callMediaPool, dataDir: callMediaDataDir });
app.use('/uploads', async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    let url;
    try { url = '/uploads' + path.posix.normalize(decodeURIComponent(req.path).replaceAll('\\', '/')); }
    catch { return res.status(400).end(); }
    try {
        if (await publicCallMedia.isPublicRecording(url)) {
            res.set('Cache-Control', 'no-store');
            return res.status(404).end();
        }
        next();
    } catch (error) {
        // On a DB outage, fail closed for audio. Otherwise a former public
        // recording URL could become reachable precisely when checks fail.
        if (/^\/uploads\/[A-Za-z0-9_-]+\.(?:mp3|wav|m4a|aac|ogg|webm)$/i.test(url)) return res.status(503).end();
        next(error);
    }
});
app.use('/uploads', express.static(UPLOADS_DIR, {
    setHeaders: (res, filePath) => {
        // PDF va boshqa hujjatlar brauzerda ko'rinsin (yuklanmasin)
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000');
    }
}));

const studentWebDist = path.join(ROOT, 'student-app', 'dist');
app.use('/student', express.static(studentWebDist, {
    extensions: ['html'], index: 'index.html', redirect: false,
    setHeaders: (res, filePath) => {
        // .html qobiqlari (index.html va h.k.) hash'langan JS bundle'ga ?v= emas,
        // fayl nomining o'zidagi hash orqali ishora qiladi — shu sabab HTML
        // keshda qolib ketsa, brauzer eskirgan bundle nomiga abadiy ishonib
        // qoladi (yangi kod serverga chiqqan bo'lsa ham). JS/CSS assetlar esa
        // hash nomli bo'lgani uchun cheksiz keshlansa ham xavfsiz.
        if (/\.html$/.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache');
        }
    }
}));
app.get(['/student', '/student/*'], (req, res, next) => {
    if (path.extname(req.path)) return next();
    res.sendFile(path.join(studentWebDist, 'index.html'), err => {
        if (err) res.status(404).send('O\'quvchi ilovasi topilmadi.');
    });
});

// Loyiha ildizidagi ICHKI papkalar CRM domeni orqali tashqariga ochilmaydi.
// Ilgari /server/db.js yoki /mavr-kids/arizalar/... kabi fayllarni havolani
// bilgan istalgan odam yuklab olishi mumkin edi (statik server butun ildizni
// tarqatardi). Dotfile'lar (.env) express tomonidan allaqachon berilmaydi.
// Android "Mavr Jamoa" ilovasi (TWA) shu domen bilan bog'lanadi — manzil satrisiz ochiladi.
app.get('/.well-known/assetlinks.json', (req, res) => {
    res.json([{
        relation: ['delegate_permission/common.handle_all_urls'],
        target: {
            namespace: 'android_app',
            package_name: 'uz.mavr.jamoa',
            sha256_cert_fingerprints: ['23:7A:9E:EA:0D:B6:C5:10:CD:6F:C7:01:C6:6A:64:7E:B5:6C:AC:42:CC:39:11:B2:39:0E:6E:B1:24:37:C5:DF']
        }
    }]);
});

// Repo ildizidagi xizmat fayllari (bog'liqlik versiyalari, deploy, README) tashqariga berilmaydi.
const YOPIQ_FAYLLAR = /^\/(readme\.md|package(-lock)?\.json|deploy\.sh|render\.yaml|eslint\.config\.mjs|railway\.(json|toml)|nixpacks\.toml|procfile|dockerfile)$/i;
const YOPIQ_YOLLAR = /^\/(server|data|scripts|integrations|mavr-kids|hr-bot|arizalar|node_modules|vendor)(\/|$)/i;
// Yo'l tekshiruvi normalizatsiyadan KEYIN bo'ladi: aks holda `/js/%2e%2e/server/index.js`
// yoki `/js/../server/db.js` YOPIQ_YOLLAR'dan o'tib ketadi, express.static esa `..` ni
// o'zi hal qilib, server manba kodini beradi. Kodlangan (bir necha marta ham) `..`,
// teskari chiziq va NUL bo'lgan har qanday yo'l rad etiladi.
function xavfliYol(rawPath) {
    let p = String(rawPath || '');
    for (let i = 0; i < 4; i++) {
        let next;
        // Birinchi dekodlash xato bersa — buzuq URL, rad. Keyingilari xato bersa, nomda
        // oddiy `%` bor (masalan `100%.txt`) — express.static faqat bir marta dekodlaydi.
        try { next = decodeURIComponent(p); } catch { if (i === 0) return true; break; }
        if (next === p) break;
        p = next;
        if (i === 3) return true; // haddan ortiq qavat kodlash — shubhali
    }
    if (/[\\\0]/.test(p)) return true;
    if (p.split('/').some((seg) => seg === '..' || seg === '.')) return true;
    const norm = path.posix.normalize('/' + p);
    return YOPIQ_YOLLAR.test(norm) || YOPIQ_YOLLAR.test(p) || YOPIQ_FAYLLAR.test(norm);
}
// (Middleware fayl boshida — `const app = express()` dan keyin — ulangan.)

// Statik fayllar keshi va production bundle (server/services/staticAssets.js):
// HTML'dagi .js/.css havolalari ?v=<mazmun xeshi> bilan yuboriladi → shunday so'rovlar
// `immutable`; HTML, versiyasiz va eskirgan ?v= — `no-cache`. Production'da index.html
// CSS'i bitta, JS'i ikki bundle'ga yig'iladi (CRM_ASSET_BUNDLE=0 — alohida fayllar).
const staticAssets = createStaticAssets({ root: ROOT, blocked: YOPIQ_YOLLAR });
staticAssets.ensureBundle();
setIndexHtmlProvider(staticAssets.indexHtml);

// Telefondan kirilganda CRM sahifalari o'rniga Jamoa App (/jamoa) ochiladi.
// Kompyuter versiyasi kerak bo'lsa: ?desktop=1 (cookie bilan eslab qolinadi), qaytarish: ?desktop=0.
const TELEFON_UA = /iPhone|iPod|Android.*Mobile|Windows Phone|Opera Mini|IEMobile/i;
const CRM_SAHIFALAR = /^\/(index(\.html)?|login(\.html)?)?$/i;
app.use((req, res, next) => {
    if (req.method !== 'GET' || !CRM_SAHIFALAR.test(req.path)) return next();
    // Faqat sahifaga o'tish (navigatsiya) yo'naltiriladi. fetch('/index.html') — masalan Jamoa
    // App mijoz versiyasini hisoblashi (js/jamoa/core.js) — haqiqiy index.html'ni olishi kerak.
    const mode = req.headers['sec-fetch-mode'];
    if (mode && mode !== 'navigate') return next();
    if (req.query.desktop === '1') {
        res.cookie('crm_desktop', '1', { maxAge: 365 * 864e5, sameSite: 'lax' });
        return next();
    }
    if (req.query.desktop === '0') res.clearCookie('crm_desktop');
    const cookies = req.headers.cookie || '';
    const desktopTanlangan = req.query.desktop !== '0' && /(?:^|;\s*)crm_desktop=1/.test(cookies);
    if (!desktopTanlangan && TELEFON_UA.test(req.headers['user-agent'] || '')) {
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('Vary', 'User-Agent');
        return res.redirect(302, '/jamoa');
    }
    next();
});

app.use(staticAssets.htmlMiddleware);
app.use(staticAssets.bundleMiddleware);
app.use(express.static(ROOT, {
    index: false,
    extensions: ['html'],
    // JS/CSS: ?v= faylning hozirgi mazmun xeshiga teng bo'lsa — immutable (1 yil), aks holda
    // no-cache (ETag bilan 304). ?v= qiymatini HTML'ga server o'zi qo'yadi, qo'lda oshirish shart emas.
    setHeaders: staticAssets.staticHeaders,
}));
app.get('/', (req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.type('html').send(staticAssets.renderHtml('login'));
});

// Public shell contains no student data; the private API authenticates every read.
app.get('/students/:id', createStudentShell({
    template: staticAssets.versionHtml(fs.readFileSync(path.join(ROOT, 'student-profile.html'), 'utf8')),
    getClientVersion,
}));

// Catch-all: faqat .html fayllar, path traversal himoyasi
app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API topilmadi' });
    }
    // /.. yoki boshqa traversal urinishlarni bloklash
    const safePath = req.path.replace(/\.\./g, '').replace(/\/+/g, '/');
    const file = path.join(ROOT, safePath.endsWith('.html') ? safePath : safePath + '.html');
    // ROOT dan tashqariga chiqishga ruxsat bermaslik
    if (!file.startsWith(ROOT)) return res.status(403).send('Ruxsat yo\'q');
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(file, err => {
        if (err) res.status(404).send('Sahifa topilmadi');
    });
});

app.use((err, req, res, next) => {
    if (err.message?.startsWith('CORS:')) {
        return res.status(403).json({ error: err.message });
    }
    console.error(err);
    res.status(500).json({ error: 'Server xatoligi' });
});

// ── Start ─────────────────────────────────────────────────────────────────────

const { init } = require('./db');

// Ishga tushishda default secretlar haqida ogohlantirish
if (!process.env.JWT_SECRET || process.env.JWT_SECRET === 'mavriyat-dev-secret-change-in-production') {
    console.warn('[XAVFSIZLIK] JWT_SECRET .env da o\'rnatilmagan! Ishlab chiqarish uchun o\'zgartiring.');
}
if (!process.env.LEADS_WEBHOOK_SECRET || process.env.LEADS_WEBHOOK_SECRET === 'mavriyat-leads-dev-secret') {
    console.warn('[XAVFSIZLIK] LEADS_WEBHOOK_SECRET .env da o\'rnatilmagan!');
}

const { initHrSchema } = require('./services/hrCandidates');
const { initAttendanceSchema } = require('./services/davomat');
const { initBotSchema } = require('./services/botIdentity');
const { start: startBotScheduler } = require('./services/botScheduler');
const { startPenaltyScheduler } = require('./services/penalties');
const telegramApi = require('./services/telegramApi');

// HR nomzodlari, davomat va bot jadvallari asosiy sxemadan keyin yaratiladi (alohida modullar).
init().then(() => require('./services/studyGroups').ensureStudyTables())
    // O'quvchi avtomatik avatari (idempotent: faqat avatari bo'sh va avatarAuto'siz o'quvchilarga)
    .then(() => require('./services/studentAvatar').ensureStudentAutoAvatars(require('./db').pool)
        .then(n => { if (n) console.log(`[avatar] ${n} ta o'quvchiga avtomatik avatar qo'yildi`); })
        .catch(err => console.error('[avatar] avtomatik avatar migratsiyasi:', err.message)))
    .then(() => initHrSchema()).then(() => initAttendanceSchema()).then(() => initBotSchema())
    // Rahbar qarori: avto kechikish jarimasi yoqiladi (bir marta; boshlanish sanasi — shu kun, orqaga qarab jarima yo'q)
    .then(() => require('./services/botSettings').ensureLateAutoOn()
        .then(r => { if (r.changed) console.log(`[jarimalar] kechikish jarimasi yoqildi, ${r.penalties.lateSince} dan boshlab`); })
        .catch(err => console.error('[jarimalar] kechikish sozlamasi:', err.message)))
    .then(() => {
    // ONE-OFF 2026-12-21: sotuv nazorati boti samaradorligi (faqat o'qish)
    setTimeout(async () => {
        try {
            const { pool } = require('./db');
            const q = async (t, sql) => { try { const { rows } = await pool.query(sql); console.log('[SCSTAT] ' + t + ' ' + JSON.stringify(rows)); } catch (e) { console.log('[SCSTAT] ' + t + ' ERR ' + e.message); } };
            await q('emp', `SELECT h.name, m.kind, COUNT(*) sent, COUNT(m.answered_at) ans, COUNT(*) FILTER (WHERE m.answer='done') done, COUNT(*) FILTER (WHERE m.answer='now') now_, COUNT(*) FILTER (WHERE m.answer='hour') hour_, COUNT(m.warned_at) warned,
                ROUND(AVG(EXTRACT(EPOCH FROM (m.answered_at - m.sent_at))/60)::numeric,0) avgmin
                FROM sales_checklist_msgs m LEFT JOIN hr_employees h ON h.id = m.employee_id GROUP BY 1,2 ORDER BY 1,2`);
            await q('day', `SELECT to_char(local_date,'MM-DD') d, COUNT(*) sent, COUNT(answered_at) ans, COUNT(warned_at) warned FROM sales_checklist_msgs GROUP BY 1 ORDER BY 1`);
            await q('att', `SELECT to_char(a.marked_at AT TIME ZONE 'Asia/Tashkent','MM-DD') d, COUNT(*) n, COUNT(DISTINCT a.marked_by) who FROM study_attendance a
                WHERE a.marked_at > now() - interval '14 days' AND a.marked_by IN (SELECT name FROM users WHERE role='sales_manager') GROUP BY 1 ORDER BY 1`);
            await q('audit', `SELECT to_char(created_at AT TIME ZONE 'Asia/Tashkent','MM-DD') d, COUNT(*) n, COUNT(DISTINCT lead_id) leads FROM lead_audit
                WHERE created_at > now() - interval '14 days' AND actor_id IN (SELECT id FROM users WHERE role='sales_manager') GROUP BY 1 ORDER BY 1`);
            await q('reg', `SELECT to_char((extra_data->'enroll'->>'registeredAt')::timestamptz AT TIME ZONE 'Asia/Tashkent','MM-DD') d, COUNT(*) n FROM leads
                WHERE extra_data->'enroll'->>'registeredAt' > to_char(now() - interval '14 days','YYYY-MM-DD') GROUP BY 1 ORDER BY 1`);
            await q('conf', `SELECT to_char((extra_data->'enroll'->>'confirmedAt')::timestamptz AT TIME ZONE 'Asia/Tashkent','MM-DD') d, COUNT(*) n FROM leads
                WHERE extra_data->'enroll'->>'confirmedAt' > to_char(now() - interval '14 days','YYYY-MM-DD') GROUP BY 1 ORDER BY 1`);
        } catch (e) { console.log('[SCSTAT] xato', e.message); }
    }, 9000);
    app.listen(PORT, BIND_HOST, () => {
        console.log(`Mavriyat.uz server: port ${PORT}`);
        setTimeout(() => require('./jobs/oneShot').runAll().catch(err => console.error('[one-shot]', err.message)), 20000);
        console.log(telegramApi.isConfigured()
            ? '[bot] Telegram bot yoqilgan (webhook: /api/bot/webhook)'
            : "[bot] TELEGRAM_BOT_TOKEN yo'q — Telegram bot o'chiq");
        // Majburiy kanallardan chiqishni darhol bilish uchun webhook 'chat_member' yangilanishini ham olsin
        if (telegramApi.isConfigured() && telegramApi.config().webhookSecret) {
            telegramApi.getWebhookInfo().then(info => {
                if (info?.url && !(info.allowed_updates || []).includes('chat_member')) {
                    return telegramApi.setWebhook(info.url, telegramApi.config().webhookSecret)
                        .then(() => console.log('[bot] webhook: chat_member yangilanishlari yoqildi'));
                }
            }).catch(err => console.error('[bot] webhook tekshiruvi:', err.message));
        }
        // Avtomatik eslatmalar (sozlamalarda «enabled» yoqilgan bo'lsa yuboriladi)
        startBotScheduler();
        // Face ID jarimalari bot xabarlaridan mustaqil hisoblanadi.
        startPenaltyScheduler();
        // 3-komanda Google Sheets — CRM o'zgarishlarini jadvalga yuborish (SHEET3_WEBHOOK_URL bo'lsa)
        require('./services/sheet3Sync').start(require('./db').pool);
        if (task9ReceiptWorkerEnabled) {
            const delivery = require('./services/studentReceiptDelivery').createService({ pool: require('./db').pool });
            require('./services/studentReceiptWorker').createWorker({ delivery, enabled: true }).start();
        }
        if (task10BulkWorkerEnabled) {
            let running = false;
            const tick = async () => {
                if (running) return;
                running = true;
                try { await task10BulkMessages.processOne(); }
                catch (error) { console.error('[bulk-message] Navbat xatosi:', error.message); }
                finally { running = false; }
            };
            const timer = setInterval(tick, 5000);
            timer.unref();
            tick();
        }
    });
}).catch(err => {
    console.error('Server ishga tushmadi:', err.message);
    process.exit(1);
});
