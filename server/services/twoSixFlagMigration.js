'use strict';
// 2+6 belgisi migratsiyasi (admin, 2026-12-05): studentPromotion tuzatilgunga qadar 2+6 lid o'quvchiga aylantirilganda
// o'quvchi/a'zolikka program '2+6' yozilmagan. Natija: profilda 2+6 tegi yo'q, to'lovda faollashish sanasi so'ralmagan,
// ustoz 2+6 maoshi bu o'quvchini ko'rmagan.
//
// Nomzod: o'quvchi leadRef orqali «2+6 dasturi» toifasidagi lidga bog'langan (studentPromotion.leadIsTwoSix),
// lid aynan shu o'quvchiga aylantirilgan (extra_data.activeStudentId = o'quvchi id) va o'quvchida yoki uning
// arxivlanmagan a'zoligida program '2+6' yo'q. Apply importdagi kabi belgi qo'yadi: students.extra_data.program va
// study_group_members.data.program = '2+6'. Tarif, chegirma, ledger, faollashish sanasi — tegilmaydi.
// Idempotent: belgisi bor o'quvchi qayta apply qilinsa «already» ga tushadi, hech narsa o'zgarmaydi.
const { leadIsTwoSix } = require('./studentPromotion');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function scan(db) {
    const { rows } = await db.query(`SELECT s.id, s.name, s.extra_data->>'program' AS st_program,
            l.id AS lead_id, l.name AS lead_name, l.status AS lead_status, l.extra_data AS lead_extra,
            COALESCE(l.extra_data->>'activeStudentId', '') = s.id AS promoted,
            (SELECT COALESCE(json_agg(json_build_object('id', m.id, 'group', g.data->>'name', 'status', m.status,
                'program', m.data->>'program') ORDER BY m.start_date), '[]'::json)
               FROM study_group_members m LEFT JOIN study_groups g ON g.id = m.group_id
              WHERE m.student_id = s.id AND m.status <> 'archived') AS members
        FROM students s
        JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
        ORDER BY s.name, s.id`);
    return rows.filter(r => leadIsTwoSix({ extra_data: r.lead_extra })).map(r => {
        const members = Array.isArray(r.members) ? r.members : [];
        const flagged = r.st_program === '2+6' && members.every(m => m.program === '2+6');
        return { id: r.id, name: r.name, groups: members.map(m => m.group).filter(Boolean).join(', '),
            lead: { id: r.lead_id, name: r.lead_name, status: r.lead_status }, promoted: r.promoted, flagged,
            studentFlag: r.st_program === '2+6', membersToFlag: members.filter(m => m.program !== '2+6').map(m => m.id) };
    });
}

async function preview(pool) {
    const all = await scan(pool);
    const pub = ({ id, name, groups, lead, studentFlag, membersToFlag }) => ({ id, name, groups, lead, studentFlag, membersToFlag });
    return {
        candidates: all.filter(r => r.promoted && !r.flagged).map(r => ({ ...pub(r),
            action: "students.extra_data.program va a'zolik data.program = '2+6' (tarif o'zgarmaydi)" })),
        // Lid 2+6, lekin lid bu o'quvchiga aylantirilmagan (activeStudentId boshqa yoki yo'q) — faqat ma'lumot uchun
        notCandidates: all.filter(r => !r.promoted && !r.flagged).map(r => ({ ...pub(r),
            reason: "lid bu o'quvchiga aylantirilmagan (activeStudentId mos emas) — qo'lda tekshiring" })),
        alreadyFlagged: all.filter(r => r.flagged).length,
    };
}

async function apply(pool, ids, user) {
    if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string')) throw fail("ids ro'yxati noto'g'ri");
    const unique = [...new Set(ids)];
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
        const all = new Map((await scan(client)).map(r => [r.id, r]));
        const bad = unique.filter(id => !all.get(id)?.promoted);
        if (bad.length) throw fail(`Preview ro'yxatida yo'q: ${bad.slice(0, 5).join(', ')}`, 409);
        const actor = String(user?.name || user?.id || '').slice(0, 120);
        const marked = [], already = [];
        for (const id of unique) {
            const c = all.get(id);
            if (c.flagged) { already.push(id); continue; }
            await client.query(`UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb) || '{"program":"2+6"}'::jsonb
                WHERE id = $1`, [id]);
            if (c.membersToFlag.length) {
                await client.query(`UPDATE study_group_members SET data = COALESCE(data, '{}'::jsonb) || '{"program":"2+6"}'::jsonb,
                    updated_at = now() WHERE id = ANY($1::text[]) AND student_id = $2`, [c.membersToFlag, id]);
            }
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                VALUES (NULL, $1, 'migration', $2, $3::jsonb, $4)`, [id, `${c.name} — 2+6 belgisi qo'yildi (lid 2+6, aylantirishda yozilmagan edi)`,
                JSON.stringify({ migration: 'twosix-flag', leadId: c.lead.id, members: c.membersToFlag }), actor]);
            marked.push({ id, name: c.name, groups: c.groups, leadId: c.lead.id });
        }
        await client.query('COMMIT');
        if (marked.length) { try { require('./salaryV2').invalidate(); } catch { /* ixtiyoriy */ } }
        return { marked: marked.length, items: marked, already };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

module.exports = { preview, apply };
