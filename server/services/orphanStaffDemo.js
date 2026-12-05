'use strict';
// Rahbar qarori (2026-12-05): HR'dan o'chirilgan xodimlarning demo o'quvchi yozuvlari (masalan demo_hr7 — Javohir
// Nazarov, demo_hr8 — Madina Xolmatova) butunlay o'chiriladi. Admin-only: avval preview, keyin faqat berilgan id'lar
// bilan apply. To'lovi yoki guruh a'zoligi bor yozuv o'chirilmaydi (sabab bilan o'tkazib yuboriladi).
// O'chirishdan oldin yozuv CRM arxiviga (json_data 'archive', type 'student') qo'yiladi — parol hash'isiz.
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// Demo belgisi bor, lekin HR'da xodimi YO'Q yozuvlar
const CANDIDATES_SQL = `SELECT s.id, s.name, s.phone, s.extra_data,
        COALESCE(NULLIF(s.extra_data->>'demoForEmployeeId', ''), CASE WHEN s.id LIKE 'demo\\_%' THEN substr(s.id, 6) END) AS employee_id
    FROM students s
    WHERE COALESCE(s.extra_data->>'staffDemoUnhidden', '') <> 'true'
      AND (COALESCE(s.extra_data->>'isStaffDemo', '') = 'true' OR COALESCE(s.extra_data->>'demoForEmployeeId', '') <> '')
      AND NOT EXISTS (SELECT 1 FROM hr_employees he WHERE he.id = COALESCE(NULLIF(s.extra_data->>'demoForEmployeeId', ''),
            CASE WHEN s.id LIKE 'demo\\_%' THEN substr(s.id, 6) END))
    ORDER BY s.id`;

// O'chirishni TO'SADIGAN bog'liqliklar (pul yoki guruh)
const BLOCKERS = [
    ['payments', "to'lov (payments)"], ['study_ledger', 'kassa jurnali (study_ledger)'], ['book_cash', 'kitob puli'],
    ['study_cash_intents', "kassa niyati"], ['study_refund_requests', "qaytarish so'rovi"], ['payroll_items', 'maosh qatori'],
    ['study_group_members', "guruh a'zoligi"],
];
// Apply'da birga tozalanadigan bog'liq yozuvlar (pulsiz)
const CLEAN = ['timetable', 'book_roadmap', 'study_trial_slots', 'study_trial_followups', 'assistant_bookings',
    'assistant_attendance', 'main_attendance', 'study_attendance', 'study_grades', 'twosix_faceid'];

async function tableExists(db, t) {
    const { rows: [r] } = await db.query('SELECT to_regclass($1) AS oid', [`public.${t}`]);
    return !!r?.oid;
}
async function countBy(db, table, col, id) {
    if (!(await tableExists(db, table))) return 0;
    const { rows: [r] } = await db.query(`SELECT COUNT(*)::int AS c FROM ${table} WHERE ${col} = $1`, [id]);
    return r.c;
}

async function describe(db, row) {
    const blockers = [];
    for (const [t, label] of BLOCKERS) { const c = await countBy(db, t, 'student_id', row.id); if (c) blockers.push(`${label}: ${c}`); }
    const linked = {};
    for (const t of CLEAN) { const c = await countBy(db, t, 'student_id', row.id); if (c) linked[t] = c; }
    const sessions = await countBy(db, 'sessions', 'user_id', row.id);
    const { rows: mem } = (await tableExists(db, 'study_group_members'))
        ? await db.query(`SELECT m.group_id, m.status, g.data->>'name' AS group_name FROM study_group_members m
            LEFT JOIN study_groups g ON g.id = m.group_id WHERE m.student_id = $1`, [row.id]) : { rows: [] };
    const ex = row.extra_data || {};
    return {
        id: row.id, name: row.name, employeeId: row.employee_id || '', login: ex.login || '', group: ex.group || '',
        memberships: mem.map(m => ({ groupId: m.group_id, groupName: m.group_name || '', status: m.status })),
        linked, sessions,
        action: blockers.length ? 'skip' : 'delete',
        reason: blockers.length ? `o'chirilmaydi — ${blockers.join(', ')}` : '',
    };
}

async function preview(pool) {
    const { rows } = await pool.query(CANDIDATES_SQL);
    const items = [];
    for (const r of rows) items.push(await describe(pool, r));
    return {
        delete: items.filter(i => i.action === 'delete'),
        skip: items.filter(i => i.action === 'skip'),
        note: "HR'da xodimi yo'q demo o'quvchilar. Apply faqat berilgan id'larni o'chiradi (arxivga qo'yib), to'lovi/a'zoligi borlari o'tkazib yuboriladi.",
    };
}

async function apply(pool, ids, user) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 200 || ids.some(id => typeof id !== 'string' || !id)) throw fail("ids ro'yxati noto'g'ri");
    const want = new Set(ids);
    const client = await pool.connect();
    const deleted = [], skipped = [];
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
        const { rows } = await client.query(CANDIDATES_SQL);
        const byId = new Map(rows.map(r => [r.id, r]));
        for (const id of want) if (!byId.has(id)) skipped.push({ id, reason: "nomzod emas (xodimi HR'da bor yoki demo emas)" });
        const archive = [];
        for (const row of rows.filter(r => want.has(r.id))) {
            const d = await describe(client, row);
            if (d.action !== 'delete') { skipped.push({ id: row.id, name: row.name, reason: d.reason }); continue; }
            for (const t of CLEAN) if (await tableExists(client, t)) await client.query(`DELETE FROM ${t} WHERE student_id = $1`, [row.id]);
            await client.query('DELETE FROM sessions WHERE user_id = $1', [row.id]);
            if (await tableExists(client, 'bot_users')) await client.query("UPDATE bot_users SET student_id = '' WHERE student_id = $1", [row.id]);
            await client.query('DELETE FROM students WHERE id = $1', [row.id]);
            const { passwordHash: _h, password: _p, ...item } = row.extra_data || {};
            archive.push({ id: `archive_student_${row.id}_${Date.now()}`, type: 'student',
                item: { ...item, id: row.id, name: row.name, phone: row.phone || '' },
                meta: { reason: 'orphan-staff-demo', employeeId: row.employee_id || '' },
                deletedAt: new Date().toISOString(), deletedBy: user?.name || user?.email || 'admin' });
            deleted.push({ id: row.id, name: row.name, cleaned: d.linked, sessions: d.sessions });
        }
        if (archive.length) {
            const { rows: [a] } = await client.query("SELECT data FROM json_data WHERE key = 'archive' FOR UPDATE");
            const list = Array.isArray(a?.data) ? a.data : [];
            await client.query(`INSERT INTO json_data (key, data) VALUES ('archive', $1::jsonb)
                ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify([...archive, ...list])]);
            // Mobil ilova xabarlari (o'quvchi id kaliti bilan)
            for (const key of ['studentMessages', 'peerMessages', 'studentActivity']) {
                const { rows: [m] } = await client.query('SELECT data FROM json_data WHERE key = $1 FOR UPDATE', [key]);
                if (!m?.data || typeof m.data !== 'object' || Array.isArray(m.data)) continue;
                const next = { ...m.data }; let changed = false;
                for (const x of deleted) if (x.id in next) { delete next[x.id]; changed = true; }
                if (changed) await client.query('UPDATE json_data SET data = $2::jsonb WHERE key = $1', [key, JSON.stringify(next)]);
            }
        }
        await client.query('COMMIT');
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
    return { deleted, skipped };
}

module.exports = { preview, apply };
