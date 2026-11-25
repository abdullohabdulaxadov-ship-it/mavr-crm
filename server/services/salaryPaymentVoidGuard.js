'use strict';

async function assertCashVoidAllowed(client, paymentId) {
    const { rows: [tables] } = await client.query(`SELECT
        to_regclass('payrolls') IS NOT NULL AS payrolls,
        to_regclass('payroll_items') IS NOT NULL AS items`);
    if (!tables.payrolls || !tables.items) return;
    const { rows: [item] } = await client.query(`SELECT p.id FROM payroll_items pi
        JOIN payrolls p ON p.id=pi.payroll_id
        WHERE pi.payment_id=$1::bigint AND pi.kind IN ('new-kpi','old-kpi','teacher')
            AND p.status IN ('approved','paid') LIMIT 1`, [paymentId]);
    if (item) throw Object.assign(new Error(
        'Bu to‘lov bo‘yicha maosh tasdiqlangan. Kassadagi qaytarish jarayonidan foydalaning'),
    { status: 409 });
}

module.exports = { assertCashVoidAllowed };
