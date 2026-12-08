'use strict';
// Muassasalar: Maktab (eski katalog — o'zgarmaydi) + Litsey/Kollej/Texnikum/Universitet (yangi jadval).
const INST = require('../../js/institutions');
const ROLE_MENU = require('../../js/roleMenu');
const { randomBytes } = require('crypto');
const httpError = (status, message) => Object.assign(new Error(message), { status });

async function migrate(pool) {
    await pool.query(`CREATE TABLE IF NOT EXISTS institutions (
        id TEXT PRIMARY KEY, type TEXT NOT NULL, name TEXT NOT NULL, region TEXT NOT NULL DEFAULT '',
        contact TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '', note TEXT NOT NULL DEFAULT '',
        created_by TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(), deleted_at TIMESTAMPTZ)`);
    await pool.query(`CREATE UNIQUE INDEX IF NOT EXISTS institutions_type_name ON institutions (type, LOWER(name)) WHERE deleted_at IS NULL`);
}
const canView = u => Boolean(ROLE_MENU.can(ROLE_MENU.roleKeyOf(u), 'leads.view'));
const canEdit = u => ['admin', 'rop', 'sotuv'].includes(ROLE_MENU.roleKeyOf(u));

async function list(pool, user) {
    if (!canView(user)) throw httpError(403, "Muassasalarga ruxsat yo'q");
    const { rows } = await pool.query(`SELECT i.*, (SELECT COUNT(*)::int FROM leads l WHERE l.deleted_at IS NULL AND
        ((LOWER(l.extra_data->'pmtInfo'->>'school') = LOWER(i.name) AND COALESCE(l.extra_data->'pmtInfo'->>'institutionType', '') <> 'none') OR LOWER(l.source) = LOWER(i.name))) AS leads
        FROM institutions i WHERE deleted_at IS NULL ORDER BY type, name`);
    const { rows: s } = await pool.query(`SELECT data FROM json_data WHERE key = 'schoolDirectory'`);
    const schools = Object.keys(s[0]?.data?.schools || {}).length;
    return { types: INST.TYPES.map(t => ({ ...t, grades: INST.grades(t.id) })), schoolsInCatalog: schools,
        items: rows.map(r => ({ id: r.id, type: r.type, name: r.name, region: r.region, contact: r.contact, phone: r.phone, note: r.note, leads: r.leads })) };
}
async function add(pool, user, body = {}) {
    if (!canEdit(user)) throw httpError(403, "Muassasa qo'shishga ruxsat yo'q");
    const type = String(body.type || '');
    if (!INST.byId(type) || type === 'maktab') throw httpError(400, "Tur noto'g'ri (maktablar — eski katalogda)");
    const name = String(body.name || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (!name) throw httpError(400, 'Nomi majburiy');
    const id = 'in_' + randomBytes(8).toString('hex');
    try {
        await pool.query(`INSERT INTO institutions (id, type, name, region, contact, phone, note, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
            [id, type, name, String(body.region || '').slice(0, 80), String(body.contact || '').slice(0, 120), String(body.phone || '').slice(0, 25), String(body.note || '').slice(0, 500), user.name || user.email || '']);
    } catch (e) { if (e.code === '23505') throw httpError(409, 'Bu muassasa allaqachon bor'); throw e; }
    return { ok: true, id };
}
// D-S9b: muassasa profili — lidlar (2+6 jadvalidan ham), bosqichlar bo'yicha sanoq, aloqa
async function detail(pool, user, id) {
    if (!canView(user)) throw httpError(403, "Muassasalarga ruxsat yo'q");
    const { rows: [i] } = await pool.query('SELECT * FROM institutions WHERE id = $1 AND deleted_at IS NULL', [String(id)]);
    if (!i) throw httpError(404, 'Muassasa topilmadi');
    const TS = require('../../js/twoSix');
    const { rows } = await pool.query(`SELECT id, name, manager_id, status, source, extra_data FROM leads WHERE deleted_at IS NULL AND
        ((LOWER(extra_data->'pmtInfo'->>'school') = LOWER($1) AND COALESCE(extra_data->'pmtInfo'->>'institutionType', '') <> 'none') OR LOWER(extra_data->>'school') = LOWER($1) OR LOWER(source) = LOWER($1))`, [i.name]);
    const { rows: hr } = await pool.query('SELECT id, name FROM hr_employees');
    const { rows: g } = await pool.query(`SELECT m.student_id, gr.data->>'name' AS gname FROM study_group_members m JOIN study_groups gr ON gr.id = m.group_id WHERE m.status = 'active'`);
    const { rows: st } = await pool.query(`SELECT id, extra_data->'leadRef'->>'id' AS lead FROM students WHERE extra_data->'leadRef'->>'id' = ANY($1)`, [rows.map(r => r.id)]);
    const leads = rows.map(r => {
        const ex = r.extra_data || {};
        const lead = { ...ex, id: r.id, name: r.name, status: r.status, managerId: r.manager_id };
        const stage = TS.isParticipant(lead) ? TS.stageOf(lead) : '';
        const sid = ex.activeStudentId || st.find(x => x.lead === r.id)?.id;
        return { id: r.id, name: r.name, stage, stageLabel: stage ? TS.STAGE_LABEL[stage] : '—', manager: (hr.find(h => h.id === r.manager_id)?.name || '—').split(' ')[0],
            group: g.find(x => x.student_id === sid)?.gname || '—' };
    });
    const n = st2 => leads.filter(l => l.stage === st2).length;
    const t = INST.byId(i.type);
    return { id: i.id, type: i.type, typeLabel: t?.label || i.type, name: i.name, region: i.region, contact: i.contact, phone: i.phone, note: i.note,
        grades: t ? `${t.min}–${t.max}-${t.unit}` : '—', gradeList: INST.grades(i.type),
        counts: { leads: leads.length, tolov: n('tolov'), tasdiqlandi: n('tasdiqlandi'), bekor: n('bekor') }, leads };
}
async function update(pool, user, id, body = {}) {
    if (!canEdit(user)) throw httpError(403, "Tahrirlashga ruxsat yo'q");
    const r = await pool.query(`UPDATE institutions SET contact = $2, phone = $3, note = $4, region = $5 WHERE id = $1 AND deleted_at IS NULL`,
        [String(id), String(body.contact || '').slice(0, 120), String(body.phone || '').slice(0, 25), String(body.note || '').slice(0, 500), String(body.region || '').slice(0, 80)]);
    if (!r.rowCount) throw httpError(404, 'Muassasa topilmadi');
    return { ok: true };
}
module.exports = { migrate, list, add, detail, update };
