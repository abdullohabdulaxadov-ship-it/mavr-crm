'use strict';
// Xodimlarning demo «o'quvchi» yozuvlari (eski js/app.js → ensureStaffDemoStudents yaratgan: id 'demo_<xodim id>',
// extra_data.isStaffDemo = true, extra_data.demoForEmployeeId). Ular Student App'ni ko'rish uchun kerak — o'chirilmaydi,
// faqat ro'yxatlar, sonlar, qidiruv, maosh va davomatdan yashiriladi (Abdulloh, 2026-12-05).
//
// Ishonchli belgi (SQL): isStaffDemo = true YOKI demoForEmployeeId bor YOKI id = 'demo_' + hr_employees.id.
// Ishonchsiz (ism xodimnikiga mos, lid/guruh/to'lov yo'q) yozuvlar faqat preview'da ko'rsatiladi; admin tasdiqlasa
// apply ularga isStaffDemo belgisini qo'yadi (o'chirmaydi).
const fail = (message, status = 400) => Object.assign(new Error(message), { status });

// staffDemoUnhidden = true — admin «unhide» qilgan (haqiqiy o'quvchi): hech qaysi belgi bilan yashirilmaydi.
const staffDemoSql = (a = 's') => `(COALESCE(${a}.extra_data->>'staffDemoUnhidden', '') <> 'true' AND (
    COALESCE(${a}.extra_data->>'isStaffDemo', '') = 'true'
    OR COALESCE(${a}.extra_data->>'demoForEmployeeId', '') <> ''
    OR (${a}.id LIKE 'demo\\_%' AND EXISTS (SELECT 1 FROM hr_employees demo_he WHERE 'demo_' || demo_he.id = ${a}.id))))`;

// Haqiqiy o'quvchi dalili (QA 2026-12-05): birortasi bo'lsa — nomzod EMAS. Har biri sabab nomi bilan.
const REAL_EVIDENCE = [
    ['leadRef', "s.extra_data->'leadRef' IS NOT NULL"],
    ['lid (telefon)', `COALESCE(s.phone, '') <> '' AND length(mavr_phone9(s.phone)) = 9 AND EXISTS (SELECT 1 FROM leads l
        WHERE l.deleted_at IS NULL AND mavr_phone9(l.phone) = mavr_phone9(s.phone))`],
    ["guruh a'zoligi", 'EXISTS (SELECT 1 FROM study_group_members m WHERE m.student_id = s.id)'],
    ['sinov', 'EXISTS (SELECT 1 FROM study_trial_slots t WHERE t.student_id = s.id)'],
    ['study_ledger', 'EXISTS (SELECT 1 FROM study_ledger x WHERE x.student_id = s.id)'],
    ['payments', 'EXISTS (SELECT 1 FROM payments x WHERE x.student_id = s.id)'],
    ['twosix_faceid', 'EXISTS (SELECT 1 FROM twosix_faceid x WHERE x.student_id = s.id)'],
    ['main_attendance', 'EXISTS (SELECT 1 FROM main_attendance x WHERE x.student_id = s.id)'],
    ['study_attendance', 'EXISTS (SELECT 1 FROM study_attendance x WHERE x.student_id = s.id)'],
    ['bot_users', "EXISTS (SELECT 1 FROM bot_users x WHERE x.student_id = s.id AND x.student_id <> '')"],
    ['debt/paidAmount', `COALESCE(NULLIF(regexp_replace(COALESCE(s.extra_data->>'debtAmount', ''), '[^0-9]', '', 'g'), ''), '0')::numeric <> 0
        OR COALESCE(NULLIF(regexp_replace(COALESCE(s.extra_data->>'paidAmount', ''), '[^0-9]', '', 'g'), ''), '0')::numeric <> 0`],
];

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
        // Faqat ism + familiya (kamida 2 so'z, har biri 2+ harf): bir so'zli ism bo'yicha moslik olinmaydi
        variants.map(norm).filter(v => v.split(' ').filter(w => w.length >= 2).length >= 2)
            .forEach(v => { if (!byName.has(v)) byName.set(v, e); });
    }
    const evidenceCols = REAL_EVIDENCE.map(([, sql], i) => `(${sql}) AS ev${i}`).join(',\n            ');
    const { rows: loose } = await pool.query(`SELECT s.id, s.name, s.phone,
            ${evidenceCols}
        FROM students s
        WHERE NOT ${staffDemoSql('s')} AND COALESCE(s.extra_data->>'staffDemoUnhidden', '') <> 'true'
        ORDER BY s.name`);
    const candidates = [], realMatches = [];
    for (const s of loose) {
        const e = byName.get(norm(s.name));
        if (!e) continue;
        const evidence = REAL_EVIDENCE.filter((_, i) => s[`ev${i}`]).map(([label]) => label);
        if (evidence.length) { realMatches.push({ id: s.id, name: s.name, employeeName: e.name, reason: `haqiqiy o'quvchi: ${evidence.join(', ')}` }); continue; }
        candidates.push({ id: s.id, name: s.name, employeeId: e.id, employeeName: e.name,
            reason: "ism+familiya xodimnikiga mos; lid, guruh, sinov, to'lov, davomat, Face ID, bot yozuvi yo'q",
            action: 'isStaffDemo belgisi qo\'yiladi (yashiriladi, o\'chirilmaydi)' });
    }
    return {
        hidden: flagged.map(r => ({ id: r.id, name: r.name, employeeId: r.employee_id || (r.id.startsWith('demo_') ? r.id.slice(5) : null), reason: r.reason })),
        candidates,
        // Ismi xodimga mos, lekin haqiqiy o'quvchi dalili bor — nomzod emas (faqat ma'lumot uchun)
        notCandidates: realMatches,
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

// Xato yashirilgan haqiqiy o'quvchini qaytarish (admin): belgilar olib tashlanadi, staffDemoUnhidden = true —
// id = demo_<xodim> bo'lsa ham boshqa yashirilmaydi; apply/preview uni qayta nomzod qilmaydi.
async function unhide(pool, ids, user) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string')) throw fail("ids ro'yxati noto'g'ri");
    const unique = [...new Set(ids)];
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { rows } = await client.query(`SELECT id, name, extra_data->>'demoForEmployeeId' AS employee_id FROM students s
            WHERE s.id = ANY($1::text[]) AND ${staffDemoSql('s')} FOR UPDATE`, [unique]);
        const found = new Set(rows.map(r => r.id));
        const bad = unique.filter(id => !found.has(id));
        if (bad.length) throw fail(`Yashirilgan ro'yxatda yo'q: ${bad.slice(0, 5).join(', ')}`, 409);
        const actor = String(user?.name || user?.id || '').slice(0, 120);
        for (const r of rows) {
            await client.query(`UPDATE students SET extra_data = (COALESCE(extra_data, '{}'::jsonb) - 'demoForEmployeeId') || $2::jsonb
                WHERE id = $1`, [r.id, JSON.stringify({ isStaffDemo: false, staffDemoUnhidden: true,
                staffDemoUnhiddenAt: new Date().toISOString(), staffDemoUnhiddenBy: actor, staffDemoUnhiddenFrom: r.employee_id || null })]);
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                VALUES (NULL, $1, 'migration', $2, $3::jsonb, $4)`, [r.id, `${r.name} — xodim demo belgisi olib tashlandi (ro'yxatlarda ko'rinadi)`,
                JSON.stringify({ migration: 'staff-demo-unhide', employeeId: r.employee_id || null }), actor]);
        }
        await client.query('COMMIT');
        return { unhidden: rows.length, items: rows.map(r => ({ id: r.id, name: r.name })) };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

module.exports = { staffDemoSql, preview, apply, unhide };
