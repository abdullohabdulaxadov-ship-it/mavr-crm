// Mavr maosh qoidalari (5-bosqich) — sof hisob dvigateli: server, desktop va Jamoa bir xil ishlatadi.
// Kirish ma'lumoti (darslar, o'quvchilar, to'lovlar, Face ID) serverda yig'iladi; bu fayl faqat qoidalar.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_SALARY = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Belgilangan oyliklar (rol bo'yicha) — Abdulloh, 5-bosqich. Rahbar va boshqaruvchi summasi bu ommaviy
    // (statik) faylda YO'Q — faqat serverda: server/config/topPay.js (salaryV2 to'ldiradi; rahbar qarori 2026-12-05)
    const FIXED = { rahbar: null, boshqaruvchi: null, qabulxona: 3000000, yordamchi: 1500000, tozalovchi: 1500000 };
    // Ustoz stavkasi (bir o'quvchi uchun, oyiga) — ism bo'yicha boshlang'ich qiymatlar; HR'da o'zgartiriladi
    const TEACHER_RATES = { kozimxon: 150000, fotimaxon: 130000, ilyosbek: 100000, zilolaxon: 80000 };

    const SALES = {
        turnoverThreshold: 6000000, fixHigh: 1000000, fixLow: 500000,
        newStudent: 80000, newStudentHalf: 40000,
        topBonus: 1000000, topMinSales: 30,
        // 2+6 ulushi: summa × Face ID darslar / oydagi darslar (rahbar 2026-12-04: chegara yo'q)
        retention: { month2: 50000, month3to8: 20000, minFaceLessons: 0 },
    };
    // Ism normalizatsiyasi: apostroflar, katta-kichik harf, kirill «ё» — «Neʻmatullayeva» = «Nematullayeva»
    // Ko'rinmas belgilar (U+200B..U+200F, U+2060, U+FEFF, soft hyphen) olib tashlanadi; NBSP va boshqa tinish
    // belgilari — bo'shliq (chetlarda kesiladi): «admin\u200B», «boshqaruvchi_», «qabulxona-administratori.» — bir xil
    // Faqat satr hisobga olinadi: obyekt/massiv ({"":"admin"}) yoki uning JSON matnidagi qavslar bilan maosh turini
    // o'zgartirib bo'lmaydi (tur aralashishi himoyasi; server ham satr bo'lmagan qiymatni bazaga yozmaydi)
    const normName = s => (typeof s === 'string' ? s : '').replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
        .replace(/[ʻʼ'‘’`´ʹ]/g, '').replace(/[^a-zа-яё0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
    const nameTokens = s => normName(s).split(' ').filter(Boolean);
    // «Zilolaxon» = «Zilola», «Kozimxon» = «Kozim»
    const stem = w => w.replace(/(xon|jon|bek)$/, '') || w;
    // Kalit ism (bir yoki bir nechta so'z) xodim ismida bormi — tartibdan qat'i nazar
    function nameMatches(key, name) {
        const want = nameTokens(key), have = nameTokens(name);
        if (!want.length || !have.length) return false;
        return want.every(x => have.some(y => y === x || stem(y) === stem(x)));
    }
    // Tasdiqlangan xodimlar (rahbar, 2026-12-04) — rol HR'da boshqacha yozilgan bo'lsa ham shu turga kiradi
    const PEOPLE = [
        { match: 'Abdulloh Abdulaxadov', kind: 'rahbar' },
        { match: 'Shokirbek Sodikov', kind: 'boshqaruvchi' }, { match: 'Shokirbek Sodiqov', kind: 'boshqaruvchi' },
        { match: 'Nilufar Nematullayeva', kind: 'qabulxona' },
        { match: 'Javohir Nazarov', kind: 'yordamchi' }, { match: 'Madina Xolmatova', kind: 'yordamchi' },
        { match: 'Nafisa', kind: 'tozalovchi' },
        { match: 'Sayyidislom Faxriddinov', kind: 'rop' }, { match: 'Abdulloh Rizayev', kind: 'rop' },
    ];
    // Ro'yxatga kirmaydi (ketadi)
    const EXCLUDED = ['Mahmudxon Xabibullayev'];
    const personKind = name => (PEOPLE.find(p => nameMatches(p.match, name)) || {}).kind || '';
    const isExcluded = name => EXCLUDED.some(x => nameMatches(x, name));
    // HR'dagi rol matni → maosh turi. «Sotuv menejeri», «sotuv_menejeri», «Ingliz tili oʻqituvchisi», «ROP» — hammasi tushadi.
    function roleKind(role) {
        const r = normName(role).replace(/\s+/g, '-');
        if (['rahbar', 'direktor', 'boshliq', 'admin'].includes(r)) return 'rahbar';
        if (r === 'boshqaruvchi' || r === 'menejer-boshqaruvchi') return 'boshqaruvchi';
        if (['administrator', 'qabulxona', 'qabulxona-administratori', 'resepshn', 'reception'].includes(r)) return 'qabulxona';
        if (r.startsWith('yordamchi') || r === 'assistant') return 'yordamchi';
        if (r.startsWith('tozalovchi') || r === 'farrosh') return 'tozalovchi';
        if (r === 'rop' || r.startsWith('rop-') || r === 'sotuv-boshligi') return 'rop';
        if (/^sotuv(-|$)/.test(r) || r === 'sales-manager' || r === 'sales_manager') return 'sotuv';
        if (r.includes('oqituvchi') || r.includes('ustoz') || r === 'teacher' || r === 'head-of-teachers') return 'ustoz';
        return '';
    }
    // YAGONA qoida: HR yozuvi ({ name, role }) maosh bo'yicha qaysi turga tushadi. Maosh (salaryV2), HR himoyasi
    // (db.js guardHrPrivilegedEmployees, auth.js create-user) va kechikish jarimasidan ozod qilish (penalties.js) —
    // hammasi shu funksiyani ishlatadi, shuning uchun rol/ism yozilishidagi farq bilan aylanib o'tib bo'lmaydi.
    const salaryKindOf = rec => personKind(rec?.name) || roleKind(rec?.role);
    // HR (admin/boshqaruvchi bo'lmagan) bera olmaydigan maosh turlari
    const PRIVILEGED_KINDS = ['rahbar', 'boshqaruvchi', 'qabulxona'];
    const isPrivilegedKind = rec => PRIVILEGED_KINDS.includes(salaryKindOf(rec));
    // Kechikish jarimasidan ozod turlar (rahbar = admin, boshqaruvchi)
    const LATE_EXEMPT_KINDS = ['rahbar', 'boshqaruvchi'];
    // Ustoz stavkasi ism (yoki to'liq ism) bo'yicha
    const TEACHER_NAMES = { kozimxon: ['Kozimxon', 'Axmadbekov'], fotimaxon: ['Fotimaxon', 'Jurabayeva'], ilyosbek: ['Ilyosbek'], zilolaxon: ['Zilolaxon', 'Halimova'] };
    function teacherRateFor(name) {
        for (const [k, keys] of Object.entries(TEACHER_NAMES)) if (keys.some(x => nameMatches(x, name))) return TEACHER_RATES[k];
        return null;
    }
    // ROP qoidalari — ROP qo'shilganda sozlanadi (namuna: kanvas D-S11b)
    const ROP_PRESETS = {
        // Sayyidislom Faxriddinov: fix 3 600 000 + 25 000 / o'quvchi (yangi va ichkaridagi); qoldirish yo'q —
        // to'liq faqat hamma darsga kelsa, aks holda 25 000 × kelgan / oydagi darslar
        sayyidislom: { name: 'Sayyidislom Faxriddinov', fix: 3600000, perStudent: 25000, fromMonth: 1, maxMissed: 0,
            team: ['Abdumajid Sodiqov', 'Bonu Tillaboyeva', 'Asadbek Abdukarimov'] },
        // Abdulloh Rizayev: fix 2 000 000 + 50 000 / o'quvchi (yangi va 2-oydan o'qiyotgan; 2+6 ham);
        // 3 tagacha qoldirsa to'liq, 4-dan boshlab 50 000 × kelgan / oydagi darslar
        rizayev: { name: 'Abdulloh Rizayev', fix: 2000000, perStudent: 50000, fromMonth: 1, maxMissed: 3,
            team: ['Nilufar Madaminova', 'Mahliyo Abdullayeva', 'Islombek Jorayev', 'Mavluda Begijonova', 'Maxliyo Soyibnazarova', 'Xursandbek Alisherov'] },
    };
    // ROP qoidasini topish — desktop, mobil va migratsiya uchun YAGONA funksiya.
    // Avval xodim id bo'yicha (admin kiritgan/saqlangan qoida), bo'lmasa ROP_PRESETS dan ism variantlari bo'yicha:
    // «Abdulloh Rizayev», «Rizayev Abdulloh», «Abdulloh R.» (familiya bosh harfi), yoki o'ziga xos kalit («Sayyidislom»).
    const nameWords = s => String(s || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').split(/\s+/).filter(Boolean);
    function ropPresetFor(name) {
        const w = nameWords(name);
        const hit = (x, y) => y === x || (/^[a-zа-я]{1,2}\.?$/.test(y) && x.startsWith(y.replace('.', '')));
        for (const [key, p] of Object.entries(ROP_PRESETS)) {
            const want = nameWords(p.name);
            if (w.length >= 2 && want.every(x => w.some(y => hit(x, y)))) return { key, preset: p };
            if (w.includes(key)) return { key, preset: p };
        }
        return null;
    }
    function ropRuleFor(emp, rules) {
        const own = rules && emp && rules[String(emp.id)];
        const f = ropPresetFor(emp && emp.name);
        // Avtomatik yozilgan (preset) qoida — doim joriy tasdiqlangan qiymat; admin o'zgartirgani — o'zi
        if (own && !(own.preset && f)) return own;
        return f ? { fix: f.preset.fix, perStudent: f.preset.perStudent, fromMonth: f.preset.fromMonth, maxMissed: f.preset.maxMissed, preset: true } : null;
    }
    const LATE = { graceMinutes: 5, first: 30000, next: 50000 };

    // Ustoz: stavka × o'quvchi × kelgan / oydagi darslar — har o'quvchi alohida
    function teacherPay(rate, students) {
        let total = 0;
        const rows = (students || []).map(s => {
            const lessons = Number(s.monthLessons) || 0;
            const came = Math.min(Number(s.attended) || 0, lessons);
            const amount = lessons ? Math.round(rate * came / lessons) : 0;
            total += amount;
            return { ...s, amount };
        });
        return { total, rows };
    }

    // 2+6 (rahbar 2026-12-04): o'quvchi to'lovsiz ham darsga kiradi; o'qituvchiga faqat faollashish sanasidan
    // (shu kun ham) keyingi darslar hisoblanadi. Sana yo'q — 0 (sabab: «2+6 faollashish sanasi kiritilmagan»).
    const TWOSIX_NO_DATE = '2+6 faollashish sanasi kiritilmagan';
    function twoSixLessons(lessons, activatedAt) {
        if (!activatedAt) return [];
        return (lessons || []).filter(d => String(d).slice(0, 10) >= String(activatedAt).slice(0, 10));
    }

    // Sotuv menejeri oyi.
    // newStudents: [{ firstMonthPaidInFull: bool, firstMonthRemainderPaidThisMonth?: bool }]
    // retention: [{ programMonth: 2..8, faceLessons, monthLessons }]
    function salesPay({ turnover = 0, newStudents = [], lateRemainders = 0, oldDebtCollected = 0, retention = [], isTop = false }) {
        const fix = turnover >= SALES.turnoverThreshold ? SALES.fixHigh : SALES.fixLow;
        let perStudent = 0;
        // Yangi o'quvchi: 1-oy to'liq undirilsa 80 000, qisman — proporsional (share 0..1), 0 to'lagan — 0
        newStudents.forEach(s => { const sh = s.share != null ? Math.max(0, Math.min(1, Number(s.share) || 0)) : (s.firstMonthPaidInFull ? 1 : 0.5); perStudent += Math.round(SALES.newStudent * sh); });
        // 1-oyi qisman undirilganlar: qolgani undirilgan oyda — qolgan ulush (son yoki [{share}])
        if (Array.isArray(lateRemainders)) lateRemainders.forEach(r => { perStudent += Math.round(SALES.newStudent * Math.max(0, Math.min(1, Number(r.share) || 0))); });
        else perStudent += (Number(lateRemainders) || 0) * SALES.newStudentHalf;
        let ret = 0;
        retention.forEach(r => {
            const base = r.programMonth === 2 ? SALES.retention.month2 : (r.programMonth >= 3 && r.programMonth <= 8 ? SALES.retention.month3to8 : 0);
            if (!base || !r.monthLessons || (r.faceLessons || 0) < SALES.retention.minFaceLessons) return;
            ret += Math.round(base * Math.min(r.faceLessons, r.monthLessons) / r.monthLessons);
        });
        const top = isTop ? SALES.topBonus : 0;
        // Undirilgan eski qarz — pul sifatida emas, undirilgan oy aylanmasiga qo'shiladi (turnover ichida)
        return { fix, perStudent, retention: ret, oldDebt: Math.round(oldDebtCollected || 0), top,
            total: fix + perStudent + ret + top };
    }

    // Top-bonus: kamida 30 sotuv qilganlar ichida eng katta aylanma (teng bo'lsa — hech kim)
    function topSeller(managers) {
        const eligible = (managers || []).filter(m => (m.sales || 0) >= SALES.topMinSales);
        if (!eligible.length) return null;
        eligible.sort((a, b) => b.turnover - a.turnover);
        if (eligible[1] && eligible[1].turnover === eligible[0].turnover) return null;
        return eligible[0].id;
    }

    // ROP: fiks + har o'quvchi. Qoldirish ≤ maxMissed — to'liq; ko'p bo'lsa — perStudent × kelgan / oydagi darslar.
    // students: [{ programMonth, monthLessons, attended }] (eski shakl { missed } — darslar noma'lum bo'lsa 0)
    function ropPay(rule, students) {
        if (!rule) return { total: 0, fix: 0, perStudent: 0, counted: 0, rows: [] };
        const ps = Number(rule.perStudent) || 0;
        let per = 0, counted = 0;
        const rows = (students || []).map(s => {
            if ((s.programMonth || 1) < (rule.fromMonth || 1)) return { ...s, amount: 0, note: `${rule.fromMonth}-oydan` };
            const lessons = Number(s.monthLessons) || 0;
            // remaining — oyning hali o'tmagan darslari (shu daqiqadagi hisob uchun): ular «qoldirilgan» emas
            const remaining = Math.max(0, Math.min(Number(s.remaining) || 0, lessons));
            const came = lessons ? Math.min(Number(s.attended) || 0, lessons - remaining) : 0;
            const missed = lessons ? lessons - remaining - came : (Number(s.missed) || 0);
            let amount;
            if (missed <= (rule.maxMissed ?? 0)) amount = lessons ? Math.round(ps * (lessons - remaining) / lessons) : (s.monthLessons == null ? ps : 0);
            else amount = lessons ? Math.round(ps * came / lessons) : 0;
            if (amount > 0) counted++;
            per += amount;
            return { ...s, missed, amount };
        });
        return { fix: Number(rule.fix) || 0, perStudent: per, counted, rows, total: (Number(rule.fix) || 0) + per };
    }

    // Kechikish jarimasi: Face ID vaqti ish boshlanishidan +5 daqiqadan keyin; oyda 1-chi 30 000, keyingilari 50 000
    function lateMinutes(start, arrival) {
        const m = t => { const [h, mi] = String(t).split(':').map(Number); return h * 60 + mi; };
        return Math.max(0, m(arrival) - m(start));
    }
    function latePenalties(days) {
        let n = 0;
        return (days || []).map(d => {
            const late = d.arrival && d.start ? lateMinutes(d.start, d.arrival) : 0;
            if (late <= LATE.graceMinutes) return { ...d, late, amount: 0 };
            n++;
            return { ...d, late, amount: n === 1 ? LATE.first : LATE.next };
        });
    }

    // Oy oxirida hisob, keyingi oyning 1-sanasida to'lov
    function payDate(month) {
        const [y, m] = month.split('-').map(Number);
        const d = new Date(Date.UTC(y, m, 1));
        return d.toISOString().slice(0, 10);
    }

    return { normName, nameMatches, personKind, roleKind, salaryKindOf, PRIVILEGED_KINDS, isPrivilegedKind, LATE_EXEMPT_KINDS, isExcluded, teacherRateFor, PEOPLE, EXCLUDED, FIXED, TEACHER_RATES, SALES, ROP_PRESETS, ropPresetFor, ropRuleFor, LATE, teacherPay, twoSixLessons, TWOSIX_NO_DATE, salesPay, topSeller, ropPay, lateMinutes, latePenalties, payDate };
});
