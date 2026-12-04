'use strict';
// 2+6 faollashish sanasi (rahbar qoidasi 2026-12-04): 2+6 o'quvchi to'lovsiz ham darsga kiradi; to'lov kiritilganda
// "2+6 loyihasida qaysi sanadan faollashdi?" (platforma sanasi) majburiy so'raladi.
// YAGONA MANBA: students.extra_data.twoSixActivatedAt (YYYY-MM-DD). Tarix: extra_data.twoSixActivationLog + study_group_events 'twosix-activation'.
// Maosh (salaryV2), sotuv 2+6 ulushi va ROP — hammasi shu maydondan o'qiydi.
const sg = { todayTashkent: (...a) => require('./studyGroups').todayTashkent(...a) }; // dangasa: db ulanishini sinovlarda talab qilmaslik
const ROLE_MENU = require('../../js/roleMenu');

const httpError = (status, message, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(v + 'T00:00:00Z').toISOString().slice(0, 10) === v;
const is26 = (extra, memberDatas = []) => extra?.program === '2+6' || memberDatas.some(d => d?.program === '2+6');
const activatedAt = extra => (isDate(extra?.twoSixActivatedAt) ? extra.twoSixActivatedAt : '');

function checkDate(date, today = sg.todayTashkent()) {
    if (!isDate(date)) throw httpError(400, "2+6 faollashish sanasini kiriting", 'TWOSIX_ACTIVATION_REQUIRED');
    if (date > today) throw httpError(400, "2+6 faollashish sanasi kelajakda bo'lishi mumkin emas", 'TWOSIX_ACTIVATION_FUTURE');
    if (date < '2024-01-01') throw httpError(400, "2+6 faollashish sanasi juda eski");
    return date;
}

// client — tranzaksiya ichidagi ulanish ham, pool ham bo'lishi mumkin
async function save(client, studentId, date, actor, via) {
    const { rows: [st] } = await client.query('SELECT extra_data FROM students WHERE id = $1', [studentId]);
    if (!st) throw httpError(404, "O'quvchi topilmadi");
    const prev = activatedAt(st.extra_data);
    if (prev === date) return { changed: false, date };
    const entry = { date, prev: prev || null, by: String(actor?.id || ''), byName: String(actor?.name || actor?.email || ''), at: new Date().toISOString(), via };
    const log = [...(Array.isArray(st.extra_data?.twoSixActivationLog) ? st.extra_data.twoSixActivationLog : []), entry].slice(-30);
    await client.query(`UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb) || jsonb_build_object('twoSixActivatedAt', $2::text, 'twoSixActivationLog', $3::jsonb) WHERE id = $1`,
        [studentId, date, JSON.stringify(log)]);
    await client.query(`INSERT INTO study_group_events (student_id, kind, text, data, actor) VALUES ($1, 'twosix-activation', $2, $3::jsonb, $4)`,
        [studentId, `2+6 faollashish sanasi: ${prev ? prev + ' → ' : ''}${date}`, JSON.stringify(entry), entry.byName]);
    try { require('./salaryV2').invalidate(); } catch { /* ixtiyoriy */ }
    return { changed: true, date, entry };
}

const canEdit = user => ['admin'].includes(ROLE_MENU.roleKeyOf(user)) || ['admin', 'boshliq'].includes(user?.role);

async function adminSet(pool, user, studentId, body) {
    if (!canEdit(user)) throw httpError(403, 'Faqat admin');
    const date = checkDate(body?.date);
    const { rows: [st] } = await pool.query('SELECT id, extra_data FROM students WHERE id = $1', [String(studentId)]);
    if (!st) throw httpError(404, "O'quvchi topilmadi");
    const { rows: ms } = await pool.query('SELECT data FROM study_group_members WHERE student_id = $1', [st.id]);
    if (!is26(st.extra_data, ms.map(m => m.data))) throw httpError(400, "Bu o'quvchi 2+6 loyihasida emas");
    return { ok: true, ...(await save(pool, st.id, date, user, 'admin')) };
}

// To'lov qilgan, lekin faollashish sanasi yo'q 2+6 o'quvchilar (admin ogohlantirishi)
async function missing(pool, user) {
    if (!canEdit(user)) throw httpError(403, 'Faqat admin');
    const { rows } = await pool.query(`SELECT s.id, s.name, s.extra_data->>'twoSixActivatedAt' AS at,
            (SELECT MIN(date)::text FROM study_ledger l WHERE l.student_id = s.id AND l.kind = 'payment' AND l.voided_at IS NULL) AS first_paid,
            (SELECT string_agg(DISTINCT g.data->>'name', ', ') FROM study_group_members m JOIN study_groups g ON g.id = m.group_id WHERE m.student_id = s.id) AS groups
        FROM students s
        WHERE (s.extra_data->>'program' = '2+6' OR EXISTS (SELECT 1 FROM study_group_members m WHERE m.student_id = s.id AND m.data->>'program' = '2+6'))
          AND COALESCE(s.extra_data->>'twoSixActivatedAt', '') = ''
        ORDER BY s.name`);
    const items = rows.map(r => ({ id: r.id, name: r.name, groups: r.groups || '', firstPaid: r.first_paid || null, paid: !!r.first_paid }));
    const paid = items.filter(i => i.paid);
    return { count: paid.length, unpaid: items.length - paid.length, items: paid, unpaidItems: items.filter(i => !i.paid), today: sg.todayTashkent() };
}

module.exports = { is26, activatedAt, checkDate, save, adminSet, missing, isDate, canEdit };
