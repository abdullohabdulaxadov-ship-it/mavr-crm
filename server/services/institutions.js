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
        (LOWER(l.extra_data->'pmtInfo'->>'school') = LOWER(i.name) OR LOWER(l.source) = LOWER(i.name))) AS leads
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
module.exports = { migrate, list, add };
