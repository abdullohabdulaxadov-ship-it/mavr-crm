'use strict';
// D-H7 / D-H7b / J-HREmployeeEdit: sotuv menejerining ROP jamoasi (json_data.salesTeams, leadBoard.setTeams orqali).
// Variantlar qattiq yozilmaydi: faol ROP xodimlari, xona — officeV2 TEAM_ROOMS xaritasidan (bo'lmasa xonasiz).
// Bitta menejer faqat bitta jamoada: saqlaganda eski jamoasidan olinadi. Boshqa a'zolar o'zgarmaydi.
// Jamoa sozlanmagan ROP (salesTeams'da ro'yxati bo'sh) uchun maosh ism bo'yicha tasdiqlangan ro'yxatdan
// (salaryRules ropPresetFor) hisoblanadi — birinchi yozuvda o'sha ro'yxat salesTeams'ga ko'chiriladi, aks holda
// jamoaning qolgan a'zolari maosh hisobidan tushib qolardi.
const R = require('../../js/salaryRules');
const leadBoard = require('./leadBoard');
const office = require('./officeV2');
const hrV2 = require('./hrV2');
const A = require('./hrAccess');
const { loginRoleOf } = require('./staffLogins');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

async function ropRows(db) {
    const { rows } = await db.query("SELECT id, name, role, status FROM hr_employees WHERE COALESCE(status, 'active') = 'active' ORDER BY name");
    return rows.filter(r => loginRoleOf(r.role) === 'rop');
}
async function options(db) {
    return (await ropRows(db)).map(r => {
        const room = office.teamRoomByName(r.name);
        return { id: r.id, name: r.name, room: room || '', label: `${r.name} jamoasi${room ? ` · ${room}-xona` : ''}` };
    });
}

// Haqiqiy (maosh hisobidagi) jamoalar: salesTeams + bo'sh bo'lsa ism bo'yicha tasdiqlangan ro'yxat
async function effectiveTeams(db) {
    const teams = await leadBoard.getTeams(db);
    const { rows: emps } = await db.query('SELECT id, name, role, status FROM hr_employees');
    const empRows = emps.filter(e => !R.isExcluded(e.name));
    const out = {};
    const used = new Set(Object.values(teams).flat().map(String));
    for (const [rop, list] of Object.entries(teams)) out[rop] = (Array.isArray(list) ? list : []).map(String);
    for (const e of empRows) {
        if (loginRoleOf(e.role) !== 'rop' || (out[e.id] || []).length) continue;
        const f = R.ropPresetFor(e.name);
        if (!f?.preset.team) continue;
        const ids = f.preset.team.map(n => empRows.find(x => R.nameMatches(n, x.name))?.id).filter(id => id && !used.has(id));
        if (!ids.length) continue;
        ids.forEach(id => used.add(id));
        out[e.id] = ids;
    }
    return out;
}
const ropOfIn = (teams, empId) => Object.keys(teams).find(r => (teams[r] || []).map(String).includes(String(empId))) || '';

async function view(pool, user, employeeId) {
    if (!hrV2.isHrOrAdmin(user)) throw fail('Faqat HR yoki admin', 403);
    const opts = await options(pool);
    const teams = await effectiveTeams(pool);
    const cur = employeeId ? ropOfIn(teams, employeeId) : '';
    return { options: opts, current: cur };
}

// ropId: '' — jamoasiz. Faqat shu menejer ko'chadi; qolganlar o'z joyida.
async function setMember(pool, user, employeeId, ropId) {
    if (!hrV2.isHrOrAdmin(user)) throw fail('Faqat HR yoki admin', 403);
    const id = String(employeeId || '');
    const rop = typeof ropId === 'string' ? ropId : (ropId == null ? '' : null);
    if (rop === null) throw fail("ropId noto'g'ri");
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('salesTeams'))");
        const { rows: [e] } = await client.query('SELECT id, name, role, login, first_name, last_name FROM hr_employees WHERE id = $1', [id]);
        if (!e) throw fail('Xodim topilmadi', 404);
        if (!hrV2.isAdmin(user) && !A.hrCanManage(A.fromRow(e), await A.loadAccountIndex(client))) throw fail(A.DENY.error, 403);
        if (rop && loginRoleOf(e.role) !== 'sales_manager') throw fail('ROP jamoasi faqat sotuv menejeri uchun');
        if (rop && !(await ropRows(client)).some(r => r.id === rop)) throw fail('ROP topilmadi yoki nofaol');
        const before = await leadBoard.getTeams(client);
        const eff = await effectiveTeams(client);
        const cur = ropOfIn(eff, id);
        if (cur === rop) { await client.query('ROLLBACK'); return { ok: true, changed: false, current: cur }; }
        // Faqat manba va maqsad jamoasi tegiladi; boshqa ROP'lar salesTeams'da qanday bo'lsa shunday qoladi
        const next = {};
        for (const [r, list] of Object.entries(before)) next[r] = (Array.isArray(list) ? list : []).map(String).filter(x => x !== id);
        if (cur) next[cur] = (eff[cur] || []).filter(x => x !== id);
        if (rop) next[rop] = [...(eff[rop] || []).filter(x => x !== id), id];
        await leadBoard.setTeams(client, next);
        await client.query('COMMIT');
        try { office._reset(); } catch { /* ixtiyoriy */ }
        try { require('./salaryV2').invalidate(); } catch { /* ixtiyoriy */ }
        return { ok: true, changed: true, current: rop };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

// Avatar — faqat yangi jamoa to'plami (images/team/v2). users.avatar (login bor bo'lsa) va hr_employees.avatar.
async function setAvatar(pool, user, employeeId, avatar) {
    if (!hrV2.isHrOrAdmin(user)) throw fail('Faqat HR yoki admin', 403);
    const TEAM_AV = require('./teamAvatar');
    if (typeof avatar !== 'string' || !TEAM_AV.isV2Avatar(avatar)) throw fail('Faqat yangi jamoa avatarlari (images/team/v2)');
    const { rows: [e] } = await pool.query('SELECT id, name, role, login, first_name, last_name FROM hr_employees WHERE id = $1', [String(employeeId || '')]);
    if (!e) throw fail('Xodim topilmadi', 404);
    if (!hrV2.isAdmin(user) && !A.hrCanManage(A.fromRow(e), await A.loadAccountIndex(pool))) throw fail(A.DENY.error, 403);
    await pool.query('UPDATE hr_employees SET avatar = $2 WHERE id = $1', [e.id, avatar]);
    if (e.login) await pool.query(`UPDATE users SET avatar = $2 WHERE LOWER(email) = LOWER($1) AND NOT (email = 'admin' AND role = 'admin')`, [e.login, avatar]);
    try { office._reset(); } catch { /* ixtiyoriy */ }
    return { ok: true, avatar };
}

// Xodim ism-familiyasini darhol saqlash (2026-12-15: butun ro'yxatni PATCH /api/state bilan saqlash uzilib qolardi)
async function setName(pool, user, employeeId, body = {}) {
    if (!hrV2.isHrOrAdmin(user)) throw fail('Faqat HR yoki admin', 403);
    const first = String(body.firstName || '').trim().slice(0, 60), last = String(body.lastName || '').trim().slice(0, 60);
    if (!first) throw fail('Ism kiritilishi shart');
    const name = `${first} ${last}`.trim();
    const { rows: [e] } = await pool.query('SELECT id, name, role, login, first_name, last_name FROM hr_employees WHERE id = $1', [String(employeeId || '')]);
    if (!e) throw fail('Xodim topilmadi', 404);
    if (!hrV2.isAdmin(user) && !A.hrCanManage(A.fromRow(e), await A.loadAccountIndex(pool))) throw fail(A.DENY.error, 403);
    await pool.query('UPDATE hr_employees SET name = $2, first_name = $3, last_name = $4 WHERE id = $1', [e.id, name, first, last]);
    if (e.login) await pool.query(`UPDATE users SET name = $2 WHERE LOWER(email) = LOWER($1) AND NOT (email = 'admin' AND role = 'admin')`, [e.login, name]);
    await pool.query('UPDATE sales_managers SET name = $2 WHERE id = $1', [e.id, name]).catch(() => {});
    try { office._reset(); } catch { /* ixtiyoriy */ }
    return { ok: true, name };
}

module.exports = { options, effectiveTeams, view, setMember, setAvatar, setName };
