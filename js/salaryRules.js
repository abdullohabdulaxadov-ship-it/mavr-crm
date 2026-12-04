// Mavr maosh qoidalari (5-bosqich) — sof hisob dvigateli: server, desktop va Jamoa bir xil ishlatadi.
// Kirish ma'lumoti (darslar, o'quvchilar, to'lovlar, Face ID) serverda yig'iladi; bu fayl faqat qoidalar.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_SALARY = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Belgilangan oyliklar (rol bo'yicha) — Abdulloh, 5-bosqich
    const FIXED = { rahbar: 30000000, boshqaruvchi: 20000000, qabulxona: 3000000, yordamchi: 1500000, tozalovchi: 1500000 };
    // Ustoz stavkasi (bir o'quvchi uchun, oyiga) — ism bo'yicha boshlang'ich qiymatlar; HR'da o'zgartiriladi
    const TEACHER_RATES = { kozimxon: 150000, fotimaxon: 130000, ilyosbek: 100000, zilolaxon: 80000 };

    const SALES = {
        turnoverThreshold: 6000000, fixHigh: 1000000, fixLow: 500000,
        newStudent: 80000, newStudentHalf: 40000,
        topBonus: 1000000, topMinSales: 30,
        retention: { month2: 50000, month3to8: 20000, minFaceLessons: 7 },
    };
    // ROP qoidalari — ROP qo'shilganda sozlanadi (namuna: kanvas D-S11b)
    const ROP_PRESETS = {
        // Sayyidislom Faxriddinov: fix 3 600 000 + 25 000 / o'quvchi (dars qoldirmagan)
        sayyidislom: { name: 'Sayyidislom Faxriddinov', fix: 3600000, perStudent: 25000, fromMonth: 1, maxMissed: 0 },
        // Abdulloh Rizayev: fix 2 000 000 + 50 000 / o'quvchi 2-oydan, 3 tagacha qoldirish
        rizayev: { name: 'Abdulloh Rizayev', fix: 2000000, perStudent: 50000, fromMonth: 2, maxMissed: 3 },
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
        if (own) return own;
        const f = ropPresetFor(emp && emp.name);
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

    // Sotuv menejeri oyi.
    // newStudents: [{ firstMonthPaidInFull: bool, firstMonthRemainderPaidThisMonth?: bool }]
    // retention: [{ programMonth: 2..8, faceLessons, monthLessons }]
    function salesPay({ turnover = 0, newStudents = [], lateRemainders = 0, oldDebtCollected = 0, retention = [], isTop = false }) {
        const fix = turnover >= SALES.turnoverThreshold ? SALES.fixHigh : SALES.fixLow;
        let perStudent = 0;
        newStudents.forEach(s => { perStudent += s.firstMonthPaidInFull ? SALES.newStudent : SALES.newStudentHalf; });
        // 1-oyi qisman undirilganlar: qolgani undirilgan oyda yana 40 000
        perStudent += lateRemainders * SALES.newStudentHalf;
        let ret = 0;
        retention.forEach(r => {
            const base = r.programMonth === 2 ? SALES.retention.month2 : (r.programMonth >= 3 && r.programMonth <= 8 ? SALES.retention.month3to8 : 0);
            if (!base || !r.monthLessons || (r.faceLessons || 0) < SALES.retention.minFaceLessons) return;
            ret += Math.round(base * Math.min(r.faceLessons, r.monthLessons) / r.monthLessons);
        });
        const top = isTop ? SALES.topBonus : 0;
        return { fix, perStudent, retention: ret, oldDebt: Math.round(oldDebtCollected || 0), top,
            total: fix + perStudent + ret + top + Math.round(oldDebtCollected || 0) };
    }

    // Top-bonus: kamida 30 sotuv qilganlar ichida eng katta aylanma (teng bo'lsa — hech kim)
    function topSeller(managers) {
        const eligible = (managers || []).filter(m => (m.sales || 0) >= SALES.topMinSales);
        if (!eligible.length) return null;
        eligible.sort((a, b) => b.turnover - a.turnover);
        if (eligible[1] && eligible[1].turnover === eligible[0].turnover) return null;
        return eligible[0].id;
    }

    function ropPay(rule, students) {
        if (!rule) return { total: 0, fix: 0, perStudent: 0 };
        const counted = (students || []).filter(s => (s.programMonth || 1) >= (rule.fromMonth || 1) && (s.missed || 0) <= (rule.maxMissed ?? 0)).length;
        const per = counted * (rule.perStudent || 0);
        return { fix: rule.fix || 0, perStudent: per, counted, total: (rule.fix || 0) + per };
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

    return { FIXED, TEACHER_RATES, SALES, ROP_PRESETS, ropPresetFor, ropRuleFor, LATE, teacherPay, salesPay, topSeller, ropPay, lateMinutes, latePenalties, payDate };
});
