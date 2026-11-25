'use strict';

const nextDay = date => {
    const day = new Date(`${String(date).slice(0, 10)}T00:00:00Z`);
    day.setUTCDate(day.getUTCDate() + 1);
    return day.toISOString().slice(0, 10);
};

async function salaryTablesPresent(client) {
    const { rows: [row] } = await client.query(`SELECT to_regclass('payrolls') IS NOT NULL AS payrolls,
        to_regclass('payroll_items') IS NOT NULL AS items,
        to_regclass('salary_adjustments') IS NOT NULL AS adjustments`);
    return row;
}

async function nextOpenDate(client, employeeId, requestedDate, tables) {
    if (!tables.payrolls) return requestedDate;
    let date = requestedDate;
    for (let i = 0; i < 100; i++) {
        const { rows: [locked] } = await client.query(`SELECT date_end::text AS end_date
            FROM payrolls WHERE employee_id=$1 AND $2::date BETWEEN date_start AND date_end
            ORDER BY date_end DESC LIMIT 1`, [employeeId, date]);
        if (!locked) return date;
        date = nextDay(locked.end_date);
    }
    throw Object.assign(new Error('Maosh davrlari ketma-ketligini tekshiring'), { status: 409 });
}

async function frozenPenalty(client, employeeId, penaltyId, tables) {
    if (!tables.payrolls || !tables.items) return null;
    const { rows: [row] } = await client.query(`SELECT pi.amount::text, p.date_end::text AS end_date
        FROM payroll_items pi JOIN payrolls p ON p.id=pi.payroll_id
        WHERE p.employee_id=$1 AND pi.source_key=$2 AND pi.kind='penalty' LIMIT 1`,
    [employeeId, `penalty:${penaltyId}`]);
    return row || null;
}

module.exports = { nextDay, salaryTablesPresent, nextOpenDate, frozenPenalty };
