// Mavr CRM V2 — rollar, menyular va ruxsatlar: YAGONA konfiguratsiya.
// Desktop CRM (index.html, oddiy <script>), Jamoa App (jamoa.html, window.MAVR_ROLE_MENU)
// va server (require) shu bitta fayldan foydalanadi. Manba: kanvasdagi R1–R8 kabinetlari
// va D-Z3 «Rollar va ruxsatlar» matritsasi.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_ROLE_MENU = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Kanonik rol kalitlari
    const ROLES = {
        admin: 'Admin',
        boshqaruvchi: 'Boshqaruvchi',
        rop: 'ROP',
        sotuv: 'Sotuv menejeri',
        ustoz: "O'qituvchi",
        yordamchi: 'Yordamchi ustoz',
        qabulxona: 'Qabulxona',
        target: 'Targetolog',
        hr: 'HR menejer',
        tozalovchi: 'Tozalovchi',
    };

    // Boshqaruvchi roli QAYSI huquqlar bilan ishlaydi — yagona sozlash nuqtasi.
    // 'boshqaruvchi' — D-Z3 matritsasi (cheklangan: lidlarni faqat ko'radi, Sozlamalarsiz);
    // 'admin' — admin bilan to'liq bir xil. Abdulloh qarori (2026-12-04): Boshqaruvchi — admin huquqlari bilan.
    const BOSHQARUVCHI_AS = 'admin';

    // users.role (yoki asl realRole) → kanonik kalit
    const LOGIN_ROLE_TO_KEY = {
        admin: 'admin', boshliq: 'admin',
        boshqaruvchi: BOSHQARUVCHI_AS,
        rop: 'rop',
        sales_manager: 'sotuv',
        teacher: 'ustoz',
        yordamchi: 'yordamchi',
        administrator: 'qabulxona',
        targetolog: 'target',
        hr: 'hr', 'hr-menejer': 'hr',
        tozalovchi: 'tozalovchi',
        employee: 'tozalovchi',
    };

    // HR (admin/boshqaruvchi bo'lmagan) bera olmaydigan / tega olmaydigan imtiyozli rollar — YAGONA ro'yxat:
    // server/routes/auth.js (create-user, sync-roles), server/db.js (hrEmployees saqlash) va Jamoa UI shu yerdan oladi
    const HR_FORBIDDEN_ROLES = ['admin', 'boshqaruvchi', 'administrator'];
    // HR yozuvidagi lavozim matni ham (masalan «Qabulxona administratori», «boshliq») shu rollarga tushadi
    const PRIVILEGED_ROLE_ALIASES = new Set([...HR_FORBIDDEN_ROLES, 'boshliq', 'rahbar', 'direktor', 'menejer-boshqaruvchi',
        'qabulxona', 'qabulxona-administratori', 'resepshn', 'reception']);
    // Ko'rinmas belgilar (U+200B..U+200F, U+2060, U+FEFF), NBSP va tinish belgilari hisobga olinmaydi
    // (salaryRules.normName bilan bir xil): «boshqaruvchi_», «admin\u200B», «qabulxona-administratori.»
    const normRole = r => (typeof r === 'string' ? r : '').replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[ʻʼ'‘’`´ʹ]/g, '').replace(/[^a-zа-яё0-9]+/g, '-').replace(/^-+|-+$/g, '');
    function isPrivilegedRole(role) { return PRIVILEGED_ROLE_ALIASES.has(normRole(role)); }
    // HR uchun ALOHIDA himoyalangan nishonlar (HR_PROTECTED_TARGET): ROP va HR. HR bu rollarni bera olmaydi va bunday
    // akkaunt (hamda uning HR yozuvi) parolini/rolini/loginini o'zgartira olmaydi. Maosh turiga (salaryRules) TA'SIR
    // QILMAYDI — HR_FORBIDDEN_ROLES / imtiyozli maosh turlari ro'yxatidan alohida.
    const HR_PROTECTED_TARGET_ROLES = ['rop', 'hr', 'hr-menejer'];
    function isHrProtectedRole(role) {
        const r = normRole(role);
        return HR_PROTECTED_TARGET_ROLES.includes(r) || r.startsWith('rop-') || r === 'sotuv-boshligi';
    }
    // HR yozuvidagi lavozim kalitining odam o'qiydigan nomi (xom «admin», «sotuv-menejeri» chiqmasin)
    const HR_ROLE_LABELS = {
        admin: 'Rahbar', boshliq: 'Rahbar', rahbar: 'Rahbar', direktor: 'Direktor', boshqaruvchi: 'Boshqaruvchi',
        administrator: 'Qabulxona administratori', qabulxona: 'Qabulxona administratori', rop: 'ROP',
        'sotuv-menejeri': 'Sotuv menejeri', sales_manager: 'Sotuv menejeri', oqituvchi: "O'qituvchi", teacher: "O'qituvchi",
        'ingliz-oqituvchi': "Ingliz tili o'qituvchisi", 'rus-oqituvchi': "Rus tili o'qituvchisi", 'head-of-teachers': 'Head of teachers',
        yordamchi: 'Yordamchi ustoz', marketolog: 'Marketolog', targetolog: 'Targetolog', hr: 'HR menejer', 'hr-menejer': 'HR menejer',
        tozalovchi: 'Tozalovchi', employee: 'Xodim',
    };
    function hrRoleLabel(role) { return HR_ROLE_LABELS[role] || HR_ROLE_LABELS[normRole(role)] || role || 'Xodim'; }

    function roleKeyOf(user) {
        const r = String(user?.realRole || user?.role || '').toLowerCase();
        return LOGIN_ROLE_TO_KEY[r] || 'tozalovchi';
    }

    // Bo'limlar katalogi: desktop — {tab, ctx} (index.html tab-*), jamoa — hash yo'l, ic — ikonka
    const ITEMS = {
        home:        { label: 'Bosh sahifa', ic: 'home', desktop: { tab: 'dashboard' }, jamoa: '/' },
        today:       { label: 'Bugun', ic: 'sun', desktop: { tab: 'dashboard' }, jamoa: '/' },
        sales:       { label: 'Sotuv', ic: 'funnel', desktop: { tab: 'leads2' }, jamoa: '/leads' },
        leads:       { label: 'Lidlar', ic: 'chat', desktop: { tab: 'leads2' }, jamoa: '/leads' },
        myLeads:     { label: 'Lidlarim', ic: 'chat', desktop: { tab: 'leads2' }, jamoa: '/leads' },
        leadsView:   { label: "Lidlar (koʻrish)", ic: 'funnel', desktop: { tab: 'leads2' }, jamoa: '/leads' },
        myStudents:  { label: "O'quvchilarim", ic: 'grad', desktop: { tab: 'students' }, jamoa: '/students' },
        myGroups:    { label: 'Guruhlarim', ic: 'users', desktop: { tab: 'guruhlar' }, jamoa: '/groups' },
        timetableShort: { label: 'Jadval', ic: 'cal', desktop: { tab: 'timetable' }, jamoa: '/timetable' },
        textbook:    { label: 'Darslik', ic: 'book', desktop: { tab: 'teachers-section', ctx: { teachersSection: 'textbook' } }, jamoa: '/acad/textbook' },
        assistants:  { label: 'Yordamchi ustozlar', ic: 'users', desktop: { tab: 'assistant-sessions' }, jamoa: '/rec/asst' },
        target:      { label: 'Target', ic: 'target', desktop: { tab: 'marketing' }, jamoa: '/marketing' },
        bookCash:    { label: 'Kitoblar', ic: 'book', desktop: { tab: 'books2', ctx: { booksView: 'cash' } }, jamoa: '/bookmoney' },
        stats:       { label: 'Statistika', ic: 'chart', desktop: { tab: 'leads2', ctx: { leadsView: 'stats' } }, jamoa: '/leads/funnel' },
        rating:      { label: 'Reyting', ic: 'trophy', desktop: { tab: 'sales', ctx: { salesSection: 'rating' } }, jamoa: '/rating' },
        books:       { label: 'Kitoblar', ic: 'book', desktop: { tab: 'books2' }, jamoa: '/bookmoney' },
        schools:     { label: 'Muassasalar', ic: 'flag', desktop: { tab: 'v2page', ctx: { v2page: 'institutions' } }, jamoa: '/institutions' },
        schoolCatalog: { label: 'Maktablar katalogi', ic: 'flag', desktop: { tab: 'sales', ctx: { salesSection: 'schools' } }, jamoa: '/schools' },
        salaries:    { label: 'Maoshlar', ic: 'coin', desktop: { tab: 'v2page', ctx: { v2page: 'salary' } }, jamoa: '/salaries' },
        rooms:       { label: 'Xonalar', ic: 'cal', desktop: { tab: 'v2page', ctx: { v2page: 'rooms' } }, jamoa: '/rooms' },
        planShort:   { label: 'Reja', ic: 'target', desktop: { tab: 'sales', ctx: { salesSection: 'sales-plan' } }, jamoa: '/plan' },
        plan:        { label: 'Sotuv rejasi', ic: 'target', desktop: { tab: 'sales', ctx: { salesSection: 'sales-plan' } }, jamoa: '/plan' },
        teams:       { label: 'Jamoalar', ic: 'users', desktop: { tab: 'leads2', ctx: { leadsView: 'teams' } }, jamoa: '/team' },
        team:        { label: 'Jamoa', ic: 'users', desktop: { tab: 'leads2', ctx: { leadsView: 'teams' } }, jamoa: '/team' },
        debtors:     { label: 'Qarzdorlar', ic: 'alert', desktop: { tab: 'v2page', ctx: { v2page: 'debtors' } }, jamoa: '/debtors' },
        scripts:     { label: 'Skriptlar', ic: 'file', desktop: { tab: 'sales', ctx: { salesSection: 'scripts' } }, jamoa: '/scripts' },
        twosix:      { label: '2+6', ic: 'grad', desktop: { tab: 'twosix' }, jamoa: '/twosix' },
        marketing:   { label: 'Marketing', ic: 'mega', desktop: { tab: 'marketing' }, jamoa: '/marketing' },
        sms:         { label: 'SMS rassilka', ic: 'sms', desktop: null, jamoa: '/sms' },
        groups:      { label: 'Guruhlar', ic: 'users', desktop: { tab: 'guruhlar' }, jamoa: '/groups' },
        students:    { label: "O'quvchilar", ic: 'grad', desktop: { tab: 'students' }, jamoa: '/students' },
        timetable:   { label: 'Dars jadvali', ic: 'cal', desktop: { tab: 'timetable' }, jamoa: '/timetable' },
        academic:    { label: 'Akademik', ic: 'book', desktop: { tab: 'teachers-section' }, jamoa: '/academic' },
        attendance:  { label: 'Davomat', ic: 'check', jic: 'checksq', desktop: { tab: 'teachers-section', ctx: { teachersSection: 'attendance' } }, jamoa: '/attendance' },
        walkin:      { label: 'Tashrif', ic: 'plus', desktop: { tab: 'placeholder', ctx: { placeholder: 'walkin' } }, jamoa: '/walkin' },
        cash:        { label: 'Kassa', ic: 'wallet', desktop: { tab: 'finance', ctx: { financeSection: 'tolovlar' } }, jamoa: '/cash' },
        bookMoney:   { label: 'Kitob puli', ic: 'coin', jic: 'bookopen', desktop: { tab: 'books2', ctx: { booksView: 'cash' } }, jamoa: '/bookmoney' },
        finance:     { label: 'Moliya', ic: 'coin', desktop: { tab: 'finance' }, jamoa: '/finance' },
        kommunal:    { label: 'Kommunal', ic: 'bolt', desktop: { tab: 'v2page', ctx: { v2page: 'kommunal' } }, jamoa: '/kommunal' },
        hr:          { label: 'HR', ic: 'brief', desktop: { tab: 'hr' }, jamoa: '/hr' },
        staff:       { label: 'Xodimlar', ic: 'users', desktop: { tab: 'hr', ctx: { hrSection: 'xodimlar' } }, jamoa: '/hr' },
        hrAttendance:{ label: 'Xodimlar davomati', ic: 'clock', desktop: { tab: 'hr', ctx: { hrSection: 'davomat' } }, jamoa: '/hr/attendance' },
        vacancy:     { label: 'Vakansiya', ic: 'brief', desktop: { tab: 'hr', ctx: { hrSection: 'vakansiya' } }, jamoa: '/hr/vacancy' },
        penalties:   { label: 'Jarimalar', ic: 'alert', desktop: { tab: 'hr', ctx: { hrSection: 'jarimalar' } }, jamoa: '/hr/penalties' },
        leaves:      { label: 'Ruxsatlar', ic: 'cal', desktop: { tab: 'hr', ctx: { hrSection: 'ruxsatlar' } }, jamoa: '/hr/leaves' },
        orgChart:    { label: 'Tuzilma', ic: 'org', desktop: { tab: 'hr', ctx: { hrSection: 'org-struktura' } }, jamoa: '/hr/org' },
        analytics:   { label: 'Analitika', ic: 'chart', desktop: { tab: 'analitika' }, jamoa: '/analytics' },
        app:         { label: 'Mobil ilova', ic: 'mobile', desktop: { tab: 'student-app' }, jamoa: '/appadmin' },
        bookings:    { label: 'Bronlar', ic: 'cal', desktop: { tab: 'assistant-sessions' }, jamoa: '/bookings' },
        slots:       { label: "Bo'sh vaqt", dlabel: "Bo'sh vaqtlarim", ic: 'clock', dic: 'cal', desktop: { tab: 'assistant-sessions', ctx: { asView: 'slots' } }, jamoa: '/slots' },
        certs:       { label: 'Sertifikat', dlabel: 'Testlar va sertifikatlar', ic: 'file', dic: 'check', jic: 'award', desktop: { tab: 'twosix', ctx: { twosixView: 'certs' } }, jamoa: '/certs' },
        guides:      { label: "Yo'riqnomalar", ic: 'file', desktop: { tab: 'guides' }, jamoa: '/guides' },
        cabinet:     { label: 'Mening kabinetim', ic: 'note', jic: 'user', desktop: { tab: 'profile' }, jamoa: '/profile' },
        // 7-bosqich
        penaltyRules:{ label: 'Jarima qoidalari', ic: 'alert', desktop: { tab: 'v2page', ctx: { v2page: 'penaltyRules' } }, jamoa: '/hr/penalty-rules' },
        myPenalties: { label: 'Jarimalarim', ic: 'alert', desktop: { tab: 'v2page', ctx: { v2page: 'myPenalties' } }, jamoa: '/my-penalties' },
        mySalary:    { label: 'Maoshim', ic: 'coin', desktop: { tab: 'profile' }, jamoa: '/salary' },
        jadval:      { label: 'Jadval', ic: 'cal', desktop: { tab: 'v2page', ctx: { v2page: 'jadval' } }, jamoa: '/jadval' },
        tashrif:     { label: 'Tashrif', ic: 'users', jic: 'users', desktop: { tab: 'v2page', ctx: { v2page: 'tashrif' } }, jamoa: '/tashrif' },
        settings:    { label: 'Sozlamalar', ic: 'send', desktop: { tab: 'settings' }, jamoa: '/settings' },
    };

    // Placeholder bo'limlar nomi (real ma'lumot yo'q — ekranda «—»)
    const PLACEHOLDERS = { walkin: 'Tashrif', kommunal: 'Kommunal' };

    // Desktop yon menyu — kanvasdagi D-B1 (admin/ROP) va D-R1…R8 kabinetlari bilan aynan bir xil.
    // [guruh nomi | '', [bo'limlar]]. «Sotuv» bandi Sotuv sahifasini ochadi, uning ichki tablari — SALES_TABS.
    const MENUS = {
        admin: [
            ['', ['home']],
            ['Sotuv', ['sales', 'marketing']],
            ["Ta'lim", ['groups', 'students', 'timetable', 'academic']],
            ['Boshqaruv', ['finance', 'hr', 'analytics']],
            ['Ilova', ['app']],
        ],
        rop: [
            ['', ['home']],
            ['Sotuv', ['sales', 'marketing']],
            ["Ta'lim", ['groups', 'students', 'timetable', 'academic']],
            ['Men', ['cabinet']],
        ],
        // v3 (2026-12-12): Jamoa App bilan bir xil — Asosiy · Sotuv · Jadval · Tashrif · Reyting · Profil
        sotuv: [
            ['', ['today']],
            ['Sotuv', ['myLeads', 'jadval', 'tashrif', 'rating']],
            ['Men', ['cabinet']],
        ],
        qabulxona: [
            ['', ['today']],
            // «Tashrif» (walkin) vaqtincha olib qo'yildi — desktopda hali placeholder
            ['Qabul', ['cash', 'bookCash']],
            ['Sotuv', ['leadsView']],
            ["Ta'lim", ['groups', 'students', 'timetable', 'attendance']],
            ['Men', ['cabinet']],
        ],
        ustoz: [
            ['', ['today']],
            ["Ta'lim", ['attendance', 'myGroups', 'timetableShort', 'textbook']],
            ['Men', ['cabinet']],
        ],
        yordamchi: [
            ['', ['today']],
            ["Ta'lim", ['bookings', 'slots', 'certs', 'students']],
            ['Men', ['cabinet']],
        ],
        boshqaruvchi: [
            ['', ['today']],
            ['Boshqaruv', ['cash', 'kommunal', 'staff', 'timetable']],
            ['Men', ['cabinet']],
        ],
        hr: [
            ['', ['today']],
            ['HR', ['staff', 'hrAttendance', 'vacancy']],
            ['Men', ['cabinet']],
        ],
        target: [
            ['', ['today']],
            ['Marketing', ['target', 'leads', 'sms']],
            ['Men', ['cabinet']],
        ],
        tozalovchi: [
            ['', ['today']],
            ['Men', ['cabinet']],
        ],
    };

    // Sotuv sahifasining ichki tablari (D-S1a2 tepasidagi qator) — rolga qarab
    const SALES_TABS = {
        // Abdulloh qarori: Qarzdorlar va Skriptlar tablari olib tashlandi (hamma rolda)
        // 2026-12-07: Jamoalar — Statistika ichida (alohida tab emas)
        admin: ['leads', 'stats', 'rating', 'books', 'schools', 'plan'],
        // (Maoshlar va Xonalar sahifalari: admin — moliya/ta'lim ichida, pastdagi EXTRA_TABS)
        rop: ['leads', 'stats', 'rating', 'books', 'schools', 'plan'],
        sotuv: ['leads', 'stats', 'rating', 'books', 'schools', 'plan'],
        qabulxona: ['leads', 'books'],
        boshqaruvchi: ['leads', 'books'],
        target: ['leads', 'stats'],
    };

    // Jamoa App pastki paneli (5 ta) — oxirgisi doim «Ko'proq»
    const MORE = ["Ko'proq", 'grid', '/menu'];
    const tab = (id, label) => [label || (id === 'cabinet' ? 'Kabinet' : ITEMS[id].label), ITEMS[id].jic || ITEMS[id].ic, ITEMS[id].jamoa];
    const JAMOA_TABS = {
        // Jamoa App v3 (kanvas N3-*, 2026-12-12): Asosiy · Sotuv · Jadval · Tashrif · Reyting · Profil
        sotuv: [['Asosiy', 'home', '/'], ['Sotuv', 'trend', '/leads'], tab('jadval'), tab('tashrif'), ['Reyting', 'trophy', '/rating'], ['Profil', 'user', '/me']],
        rop: [['Asosiy', 'home', '/'], tab('leads'), tab('team'), tab('cabinet'), MORE],
        // J2-AsstBookings / J2-AsstCerts (kanvas): Bugun · Bronlar · Sertifikat · Kabinet · Ko'proq (Bo'sh vaqt, O'quvchilar — Ko'proq'da)
        yordamchi: [tab('today'), tab('bookings'), tab('certs'), tab('cabinet'), MORE],
        qabulxona: [tab('today'), tab('attendance'), tab('bookMoney'), tab('cash'), MORE],
        // 2026-12-17 (Abdulloh): ustoz v3 — Asosiy · Davomat · Guruhlar · O'quvchilar · Darslik · Profil
        ustoz: [['Asosiy', 'home', '/'], tab('attendance'), ['Guruhlar', 'users', '/u/groups'], ["O'quvchilar", 'grad', '/u/students'], ['Darslik', 'book', '/u/darslik'], ['Profil', 'user', '/me']],
        boshqaruvchi: [tab('today'), tab('cash'), tab('kommunal'), tab('cabinet'), MORE],
        hr: [['Asosiy', 'home', '/'], tab('staff'), ['Davomat', 'checksq', '/hr/attendance'], ['Vakansiya', 'idcard', '/hr/vacancy'], MORE],
        // Admin (Abdulloh, 2026-12-13; kanvas M-*): Bosh sahifa · Sotuv · Akademik · Moliya · HR · Profil
        admin: [['Bosh sahifa', 'home', '/'], ['Sotuv', 'trend', '/leads'], ['Akademik', 'grad', '/ak'], ['Moliya', 'cardw', '/finance'], ['HR', 'idcard', '/hr'], ['Profil', 'user', '/me']],
        target: [['Asosiy', 'home', '/'], tab('marketing'), tab('leads'), tab('sms'), MORE],
        tozalovchi: [tab('today'), tab('cabinet')],
    };

    // D-Z3 ruxsatlar matritsasi. Qiymat: true (hammasi), 'jamoa', 'ozi', 'guruhi', ... yoki false.
    const PERMS = {
        'leads.view':      { admin: true, boshqaruvchi: true, rop: 'jamoa', sotuv: 'ozi', qabulxona: true, target: true },
        'leads.stage':     { admin: true, rop: 'jamoa', sotuv: 'ozi' },
        'leads.phone':     { admin: true, rop: 'jamoa', sotuv: 'ozi', qabulxona: true },
        'leads.convert':   { admin: true, rop: 'jamoa', sotuv: 'ozi' },
        'leads.delete':    { admin: true },
        'payments.accept': { admin: true, boshqaruvchi: true, qabulxona: true },
        'payments.storno': { admin: true },
        'twosix.test':     { admin: true, yordamchi: true },
        'attendance':      { admin: true, boshqaruvchi: true, ustoz: 'guruhi', yordamchi: 'mashgulot', qabulxona: true },
        'groups':          { admin: true, boshqaruvchi: true, rop: true, sotuv: 'ozi', ustoz: 'guruhi', yordamchi: true, qabulxona: true },
        'books.money':     { admin: true, boshqaruvchi: true, sotuv: 'sorov', qabulxona: true },
        'salary.view':     { admin: 'hammasi', boshqaruvchi: 'ozi', rop: 'ozi', sotuv: 'ozi+jamoa', ustoz: 'ozi', yordamchi: 'ozi', qabulxona: 'ozi', target: 'ozi', hr: 'hammasi', tozalovchi: 'ozi' },
        'staff.penalties': { admin: true, boshqaruvchi: true, hr: true },
        'settings':        { admin: true },
        'kommunal':        { admin: true, boshqaruvchi: 'kiritadi' },
        'certs.pick':      { admin: true, rop: 'jamoa', sotuv: 'ozi' },
        'bookings.approve':{ admin: true, yordamchi: 'ozi' },
    };

    function can(roleKey, action) {
        const row = PERMS[action];
        if (!row) return false;
        return row[roleKey] || false;
    }

    // Rolga ochiq bo'limlar (tartib bilan, takrorsiz)
    function itemsFor(roleKey) {
        const seen = new Set(); const out = [];
        const add = id => { if (!seen.has(id) && ITEMS[id]) { seen.add(id); out.push(id); } };
        (MENUS[roleKey] || MENUS.tozalovchi).forEach(([, ids]) => ids.forEach(add));
        (SALES_TABS[roleKey] || []).forEach(add);
        (EXTRA_TABS[roleKey] || []).forEach(add);
        return out;
    }
    const salesTabsFor = roleKey => (SALES_TABS[roleKey] || []).slice();
    // Sidebar'da ko'rinmaydigan, lekin rolga ochiq sahifalar (kanvasda bo'lim ichidan ochiladi)
    const EXTRA_TABS = { admin: ['salaries', 'rooms', 'schoolCatalog', 'assistants'], hr: ['salaries'], rop: ['rooms', 'schoolCatalog'], sotuv: ['schoolCatalog', 'groups'], qabulxona: ['rooms'] };

    // Desktop: rol ko'ra oladigan tab'lar (profile, settings qoidasi bilan)
    function desktopTabsFor(roleKey) {
        const tabs = new Set(['profile']);
        itemsFor(roleKey).forEach(id => { const d = ITEMS[id].desktop; if (d) tabs.add(d.tab); });
        if (roleKey === 'admin') tabs.add('settings');
        return tabs;
    }

    // Jamoa «Ko'proq»: rol bo'limlari (pastki paneldagilardan tashqari)
    function jamoaMoreFor(roleKey) {
        const inBar = new Set((JAMOA_TABS[roleKey] || []).map(t => t[2]));
        const groups = [];
        (MENUS[roleKey] || []).forEach(([title, ids]) => {
            const items = ids.map(id => ITEMS[id]).filter(it => it && it.jamoa && !inBar.has(it.jamoa));
            if (items.length) groups.push([title || 'Asosiy', items]);
        });
        if (roleKey === 'admin') groups.push(['Boshqaruv', [ITEMS.settings, ITEMS.sms]]);
        // 7-bosqich: HR/admin — jarima qoidalari, maoshlar, xonalar; qolganlar — Maoshim va Jarimalarim
        const extra = ['admin', 'hr'].includes(roleKey) ? ['penaltyRules', 'salaries', 'rooms'] : ['mySalary', 'myPenalties'];
        const have = new Set(groups.flatMap(g => g[1].map(it => it.jamoa)).concat([...inBar]));
        const add = extra.map(id => ITEMS[id]).filter(it => !have.has(it.jamoa));
        if (add.length) groups.push(['Men', add]);
        return groups;
    }

    return {
        ROLES, LOGIN_ROLE_TO_KEY, BOSHQARUVCHI_AS, ITEMS, MENUS, SALES_TABS, salesTabsFor, JAMOA_TABS, PERMS, PLACEHOLDERS,
        roleKeyOf, can, itemsFor, desktopTabsFor, jamoaMoreFor,
        HR_FORBIDDEN_ROLES, isPrivilegedRole, hrRoleLabel, HR_PROTECTED_TARGET_ROLES, isHrProtectedRole,
    };
});
