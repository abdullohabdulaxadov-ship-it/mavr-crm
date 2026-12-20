// V2 Moliya (D-F1 Kassa, D-F4 Tushumlar, D-F6 Hisobot): oy to'lovlari jurnali (study_ledger), qarzdorlik va qaytarish so'rovlari.
// Faqat o'qish; to'lov qabul qilish/qaytarish mavjud o'quvchi kassasi (studentCash) orqali qoladi.
const ROLE_MENU = require('../../js/roleMenu');
const sg = require('./studyGroups');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const ROLES = ['admin', 'boshqaruvchi', 'qabulxona'];

async function ledger(pool, user, month) {
    if (!ROLES.includes(ROLE_MENU.roleKeyOf(user))) throw httpError(403, "Moliyaga ruxsat yo'q");
    const m = /^\d{4}-\d{2}$/.test(String(month || '')) ? month : sg.todayTashkent().slice(0, 7);
        const [inc, debt, ref] = await Promise.all([
        require('./revenue').month(pool, m),
        pool.query(`SELECT COALESCE(SUM(b), 0)::bigint AS debt, COUNT(*)::int AS n FROM (
                      SELECT SUM(CASE WHEN kind = 'charge' THEN amount WHEN kind = 'payment' THEN -amount ELSE 0 END) AS b
                        FROM study_ledger WHERE voided_at IS NULL GROUP BY student_id) x WHERE b > 0`),
        pool.query(`SELECT COUNT(*)::int AS n FROM study_refund_requests WHERE state = 'pending'`).catch(() => ({ rows: [{ n: null }] })),
    ]);
    // Tushum — yagona manba (services/revenue.js): study_ledger + eski kassa jadvali
    return { month: inc.month, items: inc.items.slice(0, 2000), total: inc.total, methods: inc.methods, byMethod: inc.byMethod, byLang: inc.byLang, debt: Number(debt.rows[0].debt) || 0, debtors: debt.rows[0].n, refunds: ref.rows[0].n };
}

module.exports = { ledger };
