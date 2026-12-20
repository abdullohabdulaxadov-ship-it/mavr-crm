'use strict';
// «Atkaz qildi» o'quvchilar (rahbar qarori 2026-12-12): o'qimaydi — qarz emas.
// A'zolik jadval tarixidagi atkaz sanasi bilan yopiladi (end_date), shu a'zolikning barcha bekor qilinmagan
// hisoblari (charge) storno qilinadi va atkaz sanasidan KEYINGI davomat belgilari olib tashlanadi.
// Xavfsizlik: a'zolikda to'lov bo'lsa yoki guruh maoshi shu oydan tasdiqlangan bo'lsa — tegilmaydi (sabab bilan).
// Admin-only; avval preview (dryRun), keyin apply. Har o'zgarish study_group_events ga yoziladi.
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
// billFrom — accrueCharges shu sanadan oldingi davrlarga hisob yozmaydi (bekor qilingan hisob qayta yozilmasin)
const nextDay = d => new Date(Date.parse(`${d}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
const REASON = "Bekor qildi — o'qimaydi, qarz emas";

async function one(client, it, actor, apply) {
    const { studentId, memberId, date } = it;
    if (typeof studentId !== 'string' || typeof memberId !== 'string' || !isDay(date)) throw fail(`Noto'g'ri element: ${JSON.stringify(it)}`);
    const { rows: [m] } = await client.query(`SELECT m.*, s.name AS student_name, g.data->>'name' AS group_name FROM study_group_members m
        JOIN students s ON s.id = m.student_id LEFT JOIN study_groups g ON g.id = m.group_id
        WHERE m.id = $1 AND m.student_id = $2 FOR UPDATE OF m`, [memberId, studentId]);
    if (!m) return { studentId, memberId, skip: "a'zolik topilmadi" };
    const base = { studentId, memberId, name: m.student_name, group: m.group_name, status: m.status, start: m.start_date ? String(m.start_date instanceof Date ? m.start_date.toISOString().slice(0, 10) : m.start_date).slice(0, 10) : '', date };
    const { rows: pays } = await client.query(`SELECT COUNT(*)::int AS c FROM study_ledger WHERE member_id = $1 AND kind = 'payment' AND voided_at IS NULL`, [memberId]);
    if (pays[0].c) return { ...base, skip: `a'zolikda ${pays[0].c} ta to'lov bor — tegilmadi` };
    const { rows: [t] } = await client.query(`SELECT to_regclass('study_payroll_months') IS NOT NULL AS ok`);
    if (t.ok) {
        const { rows: lock } = await client.query(`SELECT month FROM study_payroll_months WHERE group_id = $1 AND month >= $2`, [m.group_id, date.slice(0, 7)]);
        if (lock.length) return { ...base, skip: `guruh maoshi tasdiqlangan (${lock.map(x => x.month).join(', ')}) — tegilmadi` };
    }
    const { rows: charges } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date FROM study_ledger
        WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL ORDER BY date`, [memberId]);
    const { rows: marks } = await client.query(`SELECT date::text AS date, status FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date > $3::date ORDER BY date`,
        [m.group_id, studentId, date]);
    const out = { ...base, endDate: date, voidCharges: charges.map(c => ({ id: c.id, date: c.date, amount: Number(c.amount) })),
        removeMarks: marks.map(x => `${x.date} ${x.status}`) };
    if (!apply) return out;
    for (const c of charges) await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1 AND voided_at IS NULL`,
        [c.id, actor.slice(0, 120), REASON]);
    if (marks.length) await client.query(`DELETE FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date > $3::date`, [m.group_id, studentId, date]);
    const audit = { by: actor, at: new Date().toISOString(), reason: REASON, previousEnd: m.end_date || '', previousStatus: m.status, newEnd: date,
        voidedChargeIds: charges.map(c => c.id), removedMarks: out.removeMarks };
    await client.query(`UPDATE study_group_members SET status = 'archived', end_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1`,
        [memberId, date, JSON.stringify({ atkaz: audit, removalReason: 'atkaz', billFrom: nextDay(date) })]);
    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'charges-voided',$3,$4::jsonb,$5)`,
        [m.group_id, studentId, `${m.student_name}: bekor qildi ${date} — a'zolik yopildi, ${charges.length} ta hisob bekor, ${marks.length} ta keyingi davomat belgisi olib tashlandi`,
            JSON.stringify({ source: 'atkaz-close', ...audit }), actor.slice(0, 120)]);
    return { ...out, applied: true };
}

async function run(pool, items, user, apply) {
    if (!Array.isArray(items) || !items.length || items.length > 100) throw fail("items ro'yxati noto'g'ri");
    const actor = String(user?.name || user?.email || 'admin');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
        const results = [];
        for (const it of items) results.push(await one(client, it, actor, apply));
        await client.query(apply ? 'COMMIT' : 'ROLLBACK');
        return { applied: Boolean(apply), results };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { run, REASON };
