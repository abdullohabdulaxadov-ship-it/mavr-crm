'use strict';
// O'quvchini butunlay o'chirish (faqat admin). Rahbar qarori 2026-12-12: xato/dublikat yozuvlarni CRM'dan o'chirish.
// Xavfsizlik: pul (to'lov, kassa jurnali, kitob puli, qaytarish, maosh) yoki guruh a'zoligi bor o'quvchi O'CHIRILMAYDI —
// bunday holatda avval a'zolikni arxivlash kerak. O'chirishdan oldin yozuv CRM arxiviga (json_data 'archive') qo'yiladi.
// Tasdiq: so'rovda o'quvchining aniq ismi (confirmName) bo'lishi shart.
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const BLOCKERS = {
    payments: "to'lov", study_ledger: 'kassa jurnali', book_cash: 'kitob puli', study_cash_intents: 'kassa niyati',
    study_refund_requests: "qaytarish so'rovi", payroll_items: 'maosh qatori', study_group_members: "guruh a'zoligi",
};
// Pulsiz bog'liq yozuvlar — o'quvchi bilan birga tozalanadi
const CLEAN = new Set(['timetable', 'book_roadmap', 'study_trial_slots', 'study_trial_followups', 'assistant_bookings',
    'assistant_attendance', 'main_attendance', 'study_attendance', 'study_grades', 'twosix_faceid']);

async function refTables(db) {
    const { rows } = await db.query(`SELECT table_name FROM information_schema.columns
        WHERE table_schema = 'public' AND column_name = 'student_id' AND table_name <> 'students'`);
    return rows.map(r => r.table_name).filter(t => /^[a-z0-9_]+$/.test(t)).sort();
}
// students(id) ga FOREIGN KEY bilan bog'langan jadvallar (ular tozalanmasa o'chirish xato beradi)
async function fkTables(db) {
    const { rows } = await db.query(`SELECT tc.table_name FROM information_schema.table_constraints tc
        JOIN information_schema.constraint_column_usage ccu ON ccu.constraint_name = tc.constraint_name
        WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'students' AND tc.table_schema = 'public'`);
    return new Set(rows.map(r => r.table_name));
}

async function inspect(db, id) {
    if (typeof id !== 'string' || !/^[A-Za-z0-9_.:-]{1,120}$/.test(id)) throw fail("O'quvchi id noto'g'ri");
    const { rows: [row] } = await db.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1', [id]);
    if (!row) throw fail("O'quvchi topilmadi", 404);
    const fks = await fkTables(db);
    const blockers = [], clean = {}, kept = {};
    for (const t of await refTables(db)) {
        const { rows: [c] } = await db.query(`SELECT COUNT(*)::int AS c FROM ${t} WHERE student_id = $1`, [id]);
        if (!c.c) continue;
        if (BLOCKERS[t]) blockers.push(`${BLOCKERS[t]}: ${c.c}`);
        else if (CLEAN.has(t) || fks.has(t)) clean[t] = c.c;
        else kept[t] = c.c; // tarix/audit yozuvlari saqlanadi
    }
    return { id: row.id, name: row.name, phone: row.phone || '', canDelete: blockers.length === 0,
        reason: blockers.length ? `O'chirilmaydi — ${blockers.join(', ')}. Avval guruh a'zoligini arxivlang.` : '',
        clean, kept, row };
}

async function check(pool, id) {
    const { row: _r, ...info } = await inspect(pool, id);
    return info;
}

async function remove(pool, id, confirmName, user) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
        const info = await inspect(client, id);
        if (String(confirmName || '').trim() !== String(info.name || '').trim()) throw fail("Tasdiq uchun o'quvchining ismi aynan yozilishi kerak", 409);
        if (!info.canDelete) throw fail(info.reason, 409);
        for (const t of Object.keys(info.clean)) await client.query(`DELETE FROM ${t} WHERE student_id = $1`, [id]);
        await client.query('DELETE FROM sessions WHERE user_id = $1', [id]);
        const { rows: [bu] } = await client.query('SELECT to_regclass($1) AS oid', ['public.bot_users']);
        if (bu?.oid) await client.query("UPDATE bot_users SET student_id = '' WHERE student_id = $1", [id]);
        await client.query('DELETE FROM students WHERE id = $1', [id]);
        const { passwordHash: _h, password: _p, ...item } = info.row.extra_data || {};
        const entry = { id: `archive_student_${id}_${Date.now()}`, type: 'student',
            item: { ...item, id, name: info.name, phone: info.phone },
            meta: { reason: 'manual-delete', cleaned: info.clean, kept: info.kept },
            deletedAt: new Date().toISOString(), deletedBy: user?.name || user?.email || 'admin' };
        const { rows: [a] } = await client.query("SELECT data FROM json_data WHERE key = 'archive' FOR UPDATE");
        const list = Array.isArray(a?.data) ? a.data : [];
        await client.query(`INSERT INTO json_data (key, data) VALUES ('archive', $1::jsonb)
            ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify([entry, ...list])]);
        await client.query('COMMIT');
        return { ok: true, deleted: { id, name: info.name }, cleaned: info.clean, kept: info.kept };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { check, remove, BLOCKERS, CLEAN };
