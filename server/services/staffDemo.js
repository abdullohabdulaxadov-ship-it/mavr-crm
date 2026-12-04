'use strict';
// Xodimlarning demo «o'quvchi» yozuvlari (eski js/app.js → ensureStaffDemoStudents yaratgan: id 'demo_<xodim id>',
// extra_data.isStaffDemo = true, extra_data.demoForEmployeeId). Ular Student App'ni ko'rish uchun kerak — o'chirilmaydi,
// faqat ro'yxatlar, sonlar, qidiruv, maosh va davomatdan yashiriladi (Abdulloh, 2026-12-05).
//
// Ishonchli belgi (SQL): isStaffDemo = true YOKI demoForEmployeeId bor YOKI id = 'demo_' + hr_employees.id.
// Ishonchsiz (ism xodimnikiga mos, lid/guruh/to'lov yo'q) yozuvlar faqat preview'da ko'rsatiladi; admin tasdiqlasa
// apply ularga isStaffDemo belgisini qo'yadi (o'chirmaydi).
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const staffDemoSql = (a = 's') => `(COALESCE(${a}.extra_data->>'isStaffDemo', '') = 'true'
    OR COALESCE(${a}.extra_data->>'demoForEmployeeId', '') <> ''
    OR (${a}.id LIKE 'demo\\_%' AND EXISTS (SELECT 1 FROM hr_employees demo_he WHERE 'demo_' || demo_he.id = ${a}.id)))`;

const norm = v => String(v || '').toLowerCase().replace(/[ʻʼ‘’`´']/g, '').replace(/\s+/g, ' ').trim();

async function preview(pool) {
    const { rows: flagged } = await pool.query(`SELECT s.id, s.name, s.extra_data->>'demoForEmployeeId' AS employee_id,
            CASE WHEN COALESCE(s.extra_data->>'isStaffDemo', '') = 'true' THEN 'isStaffDemo'
                 WHEN COALESCE(s.extra_data->>'demoForEmployeeId', '') <> '' THEN 'demoForEmployeeId' ELSE 'id=demo_<xodim>' END AS reason
        FROM students s WHERE ${staffDemoSql('s')} ORDER BY s.name`);
    // Ishonchsiz nomzodlar: ism (ikki tartibda ham) xodim ismiga teng, lid bog'lanmagan, guruh a'zoligi, sinov va
    // moliyaviy yozuvi yo'q
    const { rows: emps } = await pool.query('SELECT id, name, first_name, last_name, status FROM hr_employees');
    const byName = new Map();
    for (const e of emps) {
        const variants = [e.name, `${e.first_name || ''} ${e.last_name || ''}`, `${e.last_name || ''} ${e.first_name || ''}`];
        const parts = String(e.name || '').trim().split(/\s+/);
        if (parts.length === 2) variants.push(`${parts[1]} ${parts[0]}`);
        variants.map(norm).filter(v => v.includes(' ') || v.length > 3).forEach(v => { if (!byName.has(v)) byName.set(v, e); });
    }
    const { rows: loose } = await pool.query(`SELECT s.id, s.name, s.phone FROM students s
        WHERE NOT ${staffDemoSql('s')} AND s.extra_data->'leadRef' IS NULL
          AND NOT EXISTS (SELECT 1 FROM study_group_members m WHERE m.student_id = s.id)
          AND NOT EXISTS (SELECT 1 FROM study_trial_slots t WHERE t.student_id = s.id)
          AND NOT EXISTS (SELECT 1 FROM study_ledger l WHERE l.student_id = s.id)
        ORDER BY s.name`);
    const candidates = loose.map(s => ({ s, e: byName.get(norm(s.name)) })).filter(x => x.e)
        .map(({ s, e }) => ({ id: s.id, name: s.name, employeeId: e.id, employeeName: e.name,
            reason: "ism xodim ismiga mos, lid/guruh/to'lov yo'q", action: 'isStaffDemo belgisi qo\'yiladi (yashiriladi, o\'chirilmaydi)' }));
    return {
        hidden: flagged.map(r => ({ id: r.id, name: r.name, employeeId: r.employee_id || (r.id.startsWith('demo_') ? r.id.slice(5) : null), reason: r.reason })),
        candidates,
    };
}

async function apply(pool, ids, user) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string')) throw fail("ids ro'yxati noto'g'ri");
    const { candidates, hidden } = await preview(pool);
    // Belgisiz, lekin ishonchli (id = demo_<xodim>) yozuvlarga ham isStaffDemo qo'yiladi — brauzerdagi eski
    // ro'yxatlar (isStaffDemo bo'yicha filtrlaydi) ham ularni yashirsin
    const allowed = new Map([...hidden.filter(h => h.reason !== 'isStaffDemo')
        .map(h => [h.id, { ...h, employeeName: '' }]), ...candidates.map(c => [c.id, c])]);
    const bad = ids.filter(id => !allowed.has(id));
    if (bad.length) throw fail(`Preview ro'yxatida yo'q: ${bad.slice(0, 5).join(', ')}`, 409);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const actor = String(user?.name || user?.id || '').slice(0, 120);
        for (const id of ids) {
            const c = allowed.get(id);
            await client.query(`UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb) || $2::jsonb WHERE id = $1`,
                [id, JSON.stringify({ isStaffDemo: true, demoForEmployeeId: c.employeeId, staffDemoMarkedAt: new Date().toISOString(), staffDemoMarkedBy: actor })]);
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                VALUES (NULL, $1, 'migration', $2, $3::jsonb, $4)`, [id, `${c.name} — xodim demo hisobi deb belgilandi (ro'yxatlardan yashirildi)`,
                JSON.stringify({ migration: 'staff-demo', employeeId: c.employeeId }), actor]);
        }
        await client.query('COMMIT');
        return { marked: ids.length };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

module.exports = { staffDemoSql, preview, apply };
