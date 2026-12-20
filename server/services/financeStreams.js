'use strict';
// Moliya · Umumiy (2026-12-21, Abdulloh tasdiqlagan D-M1): pul uch oqimda.
//   1) Naqd to'lovchilar — Naqd + Karta; qarz — o'quvchi balansi (Qarzdorlar oynasi bilan bir manba: study_ledger)
//   2) 2+6 · 1–2-oy (Yonda) — o'quvchi o'zi to'laydi (Bank); tasdiqlanmagan o'quvchi qarzdor emas va rejaga kirmaydi
//   3) 2+6 · subsidiya (3–8-oy) — davlat har bir Face ID tasdiqlangan dars uchun 660 000 ÷ oydagi darslar soni to'laydi
// 2+6 o'quvchining bosqichi — jami to'lovlari soni: 0–1 → 1–2-oy bosqichi, 2+ → subsidiya bosqichi (taxminiy, to'lov yozuvlari bo'yicha).
const sg = require('./studyGroups');
const ROLE_MENU = require('../../js/roleMenu');
const httpError = (status, message) => Object.assign(new Error(message), { status });

const PRICE_26 = 660000;
const ROLES = ['admin', 'boshqaruvchi', 'qabulxona'];

async function streams(pool, user, month) {
    if (!ROLES.includes(ROLE_MENU.roleKeyOf(user))) throw httpError(403, "Moliyaga ruxsat yo'q");
    const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : sg.todayTashkent().slice(0, 7);
    const today = sg.todayTashkent();
    const inc = await require('./revenue').month(pool, m);
    const { rows: mem } = await pool.query(`
        SELECT m.student_id, m.group_id, m.data AS mdata, s.extra_data AS sx, g.data AS g, s.name,
               ld.extra_data AS lx,
               (SELECT COUNT(*) FROM study_ledger p WHERE p.student_id = m.student_id AND p.kind = 'payment' AND p.voided_at IS NULL)::int AS pays,
               (SELECT COALESCE(SUM(CASE WHEN kind = 'charge' THEN amount WHEN kind = 'payment' THEN -amount ELSE 0 END), 0)
                  FROM study_ledger b WHERE b.student_id = m.student_id AND b.voided_at IS NULL)::bigint AS bal
          FROM study_group_members m
          JOIN students s ON s.id = m.student_id
          JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL AND COALESCE((g.data->>'archived')::boolean, false) = false
          LEFT JOIN leads ld ON ld.id = s.extra_data->'leadRef'->>'id'
         WHERE m.status = 'active'`);
    const is26 = r => r.sx?.program === '2+6' || r.mdata?.program === '2+6' || ['2+6', 'kasblar', 'ilm-fan'].includes(r.lx?.twoSixCategory) || r.lx?.program === '2+6'
        || r.mdata?.enroll?.category === '2+6';
    const seen = new Set(); const rows = [];
    for (const r of mem) { if (seen.has(r.student_id)) continue; seen.add(r.student_id); rows.push(r); }
    // 1) Naqd
    const cashPaid = inc.items.filter(x => !x.twoSix);
    const cashStudents = rows.filter(r => !is26(r) && !r.mdata?.temporary);
    const debtors = cashStudents.filter(r => Number(r.bal) > 0);
    const naqd = { paid: cashPaid.reduce((a, x) => a + x.amount, 0), paidCount: new Set(cashPaid.map(x => x.studentId || x.id)).size,
        debt: debtors.reduce((a, r) => a + Number(r.bal), 0), debtors: debtors.length, students: cashStudents.length };
    naqd.plan = naqd.paid + naqd.debt;
    // 2) 2+6 · 1–2-oy (Yonda)
    const s26 = rows.filter(is26);
    const yPaid = inc.items.filter(x => x.twoSix && !x.subsidy);
    const pendingConfirm = s26.filter(r => r.mdata?.temporary && !r.mdata?.enroll?.confirmedAt).length;
    const confirmedUnpaid = s26.filter(r => (r.mdata?.temporary && r.mdata?.enroll?.confirmedAt) || (!r.mdata?.temporary && r.pays < 2 && Number(r.bal) > 0));
    const yonda = { paid: yPaid.reduce((a, x) => a + x.amount, 0), paidCount: new Set(yPaid.map(x => x.studentId)).size,
        awaiting: confirmedUnpaid.length * PRICE_26, awaitingCount: confirmedUnpaid.length, pendingConfirm };
    yonda.plan = yonda.paid + yonda.awaiting;
    // 3) Subsidiya — Face ID tasdiqlangan darslar
    const subs = s26.filter(r => !r.mdata?.temporary && r.pays >= 2);
    const { start, end } = sg.monthBounds(m);
    let face = [];
    if (subs.length) {
        try {
            ({ rows: face } = await pool.query(`SELECT student_id, COUNT(*)::int AS n FROM twosix_faceid WHERE student_id = ANY($1) AND revoked_at IS NULL
                AND date BETWEEN $2 AND $3 GROUP BY student_id`, [subs.map(r => r.student_id), start, end]));
        } catch (e) { if (e.code !== '42P01') throw e; }
    }
    const faceOf = new Map(face.map(r => [r.student_id, r.n]));
    let earned = 0, faceLessons = 0, missed = 0, missedSum = 0, plan3 = 0;
    for (const r of subs) {
        const L = sg.lessonDates({ ...(r.g || {}), id: r.group_id }, m);
        const per = L.length ? Math.round(PRICE_26 / L.length) : 0;
        const passed = L.filter(d => d <= today).length;
        const f = Math.min(faceOf.get(r.student_id) || 0, L.length);
        plan3 += PRICE_26; earned += f * per; faceLessons += f;
        const miss = Math.max(0, passed - f); missed += miss; missedSum += miss * per;
    }
    const subPaid = inc.items.filter(x => x.subsidy);
    const subsidy = { plan: plan3, earned, faceLessons, missed, missedSum, students: subs.length, paid: subPaid.reduce((a, x) => a + x.amount, 0),
        perLessonNote: '660 000 ÷ oydagi darslar soni' };
    const plan = naqd.plan + yonda.plan + subsidy.plan;
    return { month: m, today, total: inc.total, byMethod: inc.byMethod, byLang: inc.byLang, plan, naqd, yonda, subsidy,
        expected: Math.max(0, plan - inc.total) };
}

module.exports = { streams };
