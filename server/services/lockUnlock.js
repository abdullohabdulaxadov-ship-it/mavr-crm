// Qulflarni vaqtincha ochish (Abdulloh, 2026-12-09).
//   Admin, Boshqaruvchi va ROP (faqat o'z jamoasidagi sotuv menejerlari) xodimning qulfini 5 / 15 / 30 daqiqaga ochadi.
//   Har xodimga kuniga 3 marta (Toshkent kuni, ikkala qulf turi birga hisoblanadi). Qulf o'zi o'chmaydi —
//   muddat tugagach mijoz qayta tekshiradi va qulf o'zi qaytadi.
//   Qulf turlari:
//     lead   — lid qulfi: biriktirilgan lid 10 soatdan beri «Yangi lidlar»da (js/lead-lock.js, GET /api/leads/stale-mine)
//     survey — so'rovnoma qulfi: jarimalangan kelmagan kun uchun majburiy izoh yozilmagan (js/ruxsat-lock.js J-JarimaIzoh,
//              GET /api/ruxsat/me → explain)
//   Face ID «Keldim» qulfi (FACE_LOCK) bu yerda ochilmaydi.
//   Audit: har ochish staff_lock_unlocks jadvaliga yoziladi (kim, kimni, qaysi qulf, necha daqiqa, qachongacha).
'use strict';
const ROLE_MENU = require('../../js/roleMenu');
const leadBoard = require('./leadBoard');
const tz = require('./faceAttendance/time');

const MINUTES = [5, 15, 30];
const DAILY_LIMIT = 3;
const TYPES = { lead: 'Lid qulfi', survey: 'So‘rovnoma qulfi', davomat: 'Davomat qulfi' };
// Lid qulfi qoidasi (avval server/routes/leads.js ichida edi)
const STALE_LOCK_FROM = Date.parse('2026-12-08T00:00:00+05:00');
const STALE_HOURS = 10;
const STALE_STATUSES = ['yangi-lidlar', '', 'new', 'organic', 'target'];

const fail = (status, message, code = '') => Object.assign(new Error(message), { status, code });
const roleKey = u => ROLE_MENU.roleKeyOf(u || {});
// Admin va Boshqaruvchi (roleMenu: boshqaruvchi → admin) yoki ROP. Qabulxona (realRole administrator) — yo'q.
const canManage = u => Boolean(u && u.id) && ['admin', 'rop'].includes(roleKey(u)) && u.realRole !== 'administrator';

let ready = null;
function ensure(pool) {
    if (!ready) {
        ready = pool.query(`
            CREATE TABLE IF NOT EXISTS staff_lock_unlocks (
                id BIGSERIAL PRIMARY KEY,
                user_id TEXT NOT NULL,
                employee_id TEXT NOT NULL DEFAULT '',
                lock_type TEXT NOT NULL,
                minutes INTEGER NOT NULL,
                until TIMESTAMPTZ NOT NULL,
                by_user_id TEXT NOT NULL DEFAULT '',
                by_name TEXT NOT NULL DEFAULT '',
                by_role TEXT NOT NULL DEFAULT '',
                local_date DATE NOT NULL,
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS staff_lock_unlocks_day ON staff_lock_unlocks (user_id, local_date);
            CREATE INDEX IF NOT EXISTS staff_lock_unlocks_until ON staff_lock_unlocks (user_id, lock_type, until DESC);
        `).catch(err => { ready = null; throw err; });
    }
    return ready;
}

// ── Qulf holati ────────────────────────────────────────────────────────────
async function managerIdOf(pool, userId) {
    const { rows } = await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [String(userId || '')]);
    return rows[0]?.manager_id || '';
}
async function staleLeads(pool, managerId, now = new Date()) {
    if (!managerId || now.getTime() < STALE_LOCK_FROM) return [];
    const { rows } = await pool.query(
        `SELECT id, name, phone, language,
                COALESCE(NULLIF(extra_data->>'managerAssignedAt', '')::timestamptz, created_at) AS assigned_at
           FROM leads
          WHERE deleted_at IS NULL AND manager_id = $1 AND COALESCE(status, '') = ANY($2)
            AND COALESCE(NULLIF(extra_data->>'managerAssignedAt', '')::timestamptz, created_at) < $3::timestamptz - ($4 || ' hours')::interval
          ORDER BY assigned_at LIMIT 50`,
        [String(managerId), STALE_STATUSES, now.toISOString(), String(STALE_HOURS)]);
    return rows.map(r => ({ id: r.id, name: r.name, phone: r.phone, language: r.language, assignedAt: r.assigned_at }));
}
const tableExists = async (pool, name) => Boolean((await pool.query('SELECT to_regclass($1) AS t', [name])).rows[0]?.t);
// So'rovnoma qulfi: ruxsat.pendingExplanations bilan bir xil shart (jarimalangan, izohsiz, jarima faol)
async function pendingSurvey(pool, employeeId) {
    if (!employeeId || !(await tableExists(pool, 'staff_absence_days'))) return [];
    const hasPen = await tableExists(pool, 'staff_penalties');
    const { rows } = await pool.query(`SELECT to_char(a.local_date,'YYYY-MM-DD') AS d FROM staff_absence_days a
        ${hasPen ? 'LEFT JOIN staff_penalties p ON p.id::text = a.penalty_id' : ''}
        WHERE a.employee_id=$1 AND a.state IN ('penalized','auto_penalized') AND a.explanation=''
          ${hasPen ? "AND (a.penalty_id IS NULL OR p.status='active')" : ''} ORDER BY a.local_date`, [employeeId]);
    return rows.map(r => r.d);
}

async function activeUnlock(pool, userId, type, now = new Date()) {
    await ensure(pool);
    const { rows } = await pool.query(`SELECT id, minutes, until, by_name, created_at FROM staff_lock_unlocks
        WHERE user_id=$1 AND lock_type=$2 AND until > $3 ORDER BY until DESC LIMIT 1`, [String(userId || ''), type, now]);
    const r = rows[0];
    if (!r) return null;
    return { id: String(r.id), type, label: TYPES[type], minutes: r.minutes, until: r.until, by: r.by_name, createdAt: r.created_at,
        leftSec: Math.max(0, Math.round((new Date(r.until) - now) / 1000)) };
}
async function usedToday(pool, userId, now = new Date()) {
    await ensure(pool);
    const { rows } = await pool.query('SELECT COUNT(*)::int AS n FROM staff_lock_unlocks WHERE user_id=$1 AND local_date=$2',
        [String(userId || ''), tz.tashkentDate(now)]);
    return rows[0]?.n || 0;
}

// GET /api/leads/stale-mine — faol vaqtincha ochish bo'lsa qulf ko'rsatilmaydi (active:false), tugagach o'zi qaytadi
async function staleMine(pool, user, now = new Date()) {
    if (now.getTime() < STALE_LOCK_FROM) return { active: false, leads: [] };
    const managerId = await managerIdOf(pool, user?.id);
    if (!managerId) return { active: true, leads: [] };
    const leads = await staleLeads(pool, managerId, now);
    if (leads.length) {
        const unlock = await activeUnlock(pool, user.id, 'lead', now);
        if (unlock) return { active: false, hours: STALE_HOURS, leads: [], held: leads.length, unlockedUntil: unlock.until, unlock };
    }
    return { active: true, hours: STALE_HOURS, leads };
}
// GET /api/ruxsat/me natijasiga: so'rovnoma qulfi vaqtincha ochiq bo'lsa explain bo'sh qaytadi
async function applySurvey(pool, user, me, now = new Date()) {
    if (!me || !Array.isArray(me.explain) || !me.explain.length) return me;
    const unlock = await activeUnlock(pool, user?.id, 'survey', now);
    if (!unlock) return me;
    return { ...me, explain: [], explainHeld: me.explain.length, unlockedUntil: unlock.until, unlock };
}

// ── Ruxsat ────────────────────────────────────────────────────────────────
async function employeeByLogin(pool, login) {
    if (!login) return null;
    const { rows } = await pool.query(`SELECT id, name, role FROM hr_employees WHERE login <> '' AND LOWER(login) = LOWER($1)
        AND COALESCE(status,'active') <> 'inactive' LIMIT 1`, [String(login)]);
    return rows[0] || null;
}
// ROP jamoasi: salesTeams[ropHrId] — sotuv menejerlarining HR id'lari (lid manager_id bilan bir xil)
async function ropTeam(pool, actor) {
    const rop = await employeeByLogin(pool, actor.email);
    const teams = await leadBoard.getTeams(pool);
    return new Set(rop && Array.isArray(teams[rop.id]) ? teams[rop.id].map(String) : []);
}
function inTeam(team, target) {
    return [target.managerId, target.employeeId].filter(Boolean).some(id => team.has(String(id)));
}
async function resolveTarget(pool, { userId, employeeId } = {}) {
    let u = null;
    if (userId) u = (await pool.query('SELECT id, name, email, role, avatar FROM users WHERE id=$1', [String(userId)])).rows[0] || null;
    else if (employeeId) {
        u = (await pool.query(`SELECT u.id, u.name, u.email, u.role, u.avatar FROM hr_employees e JOIN users u ON LOWER(u.email) = LOWER(e.login)
            WHERE e.id=$1 AND e.login <> '' LIMIT 1`, [String(employeeId)])).rows[0] || null;
    }
    if (!u) return null;
    const emp = await employeeByLogin(pool, u.email);
    return { id: String(u.id), name: u.name || emp?.name || '', role: u.role, avatar: u.avatar || '', email: u.email,
        employeeId: emp?.id ? String(emp.id) : '', managerId: await managerIdOf(pool, u.id) };
}
async function assertCanUnlock(pool, actor, target) {
    if (!canManage(actor)) throw fail(403, 'Qulfni faqat admin, boshqaruvchi yoki ROP vaqtincha ocha oladi', 'FORBIDDEN');
    if (String(actor.id) === String(target.id)) throw fail(403, 'O‘z qulfingizni ocha olmaysiz', 'SELF');
    if (roleKey(actor) === 'admin') return;
    if (!inTeam(await ropTeam(pool, actor), target)) throw fail(403, 'ROP faqat o‘z jamoasidagi sotuv menejerlarining qulfini ocha oladi', 'NOT_TEAM');
}
async function actorName(pool, actor) {
    if (actor.name) return actor.name;
    try { return (await pool.query('SELECT name FROM users WHERE id=$1', [String(actor.id)])).rows[0]?.name || ''; } catch { return ''; }
}

// ── POST /api/locks/unlock ─────────────────────────────────────────────────
async function unlock(pool, actor, body = {}, now = new Date()) {
    await ensure(pool);
    const type = String(body.type || '');
    // «Bugun to'liq» (Abdulloh, 2026-12-14): minutes='day' → Toshkent kuni oxirigacha (23:59:59)
    const wholeDay = body.minutes === 'day' || body.day === true;
    const dayEnd = new Date(Date.parse(`${tz.tashkentDate(now)}T23:59:59+05:00`));
    const minutes = wholeDay ? Math.max(1, Math.ceil((dayEnd - now) / 60e3)) : Number(body.minutes);
    if (!Object.prototype.hasOwnProperty.call(TYPES, type)) throw fail(400, 'Qulf turi noto‘g‘ri', 'BAD_TYPE');
    if (!wholeDay && !MINUTES.includes(minutes)) throw fail(400, 'Muddat faqat 5, 15, 30 daqiqa yoki bugun to‘liq', 'BAD_MINUTES');
    if (!canManage(actor)) throw fail(403, 'Qulfni faqat admin, boshqaruvchi yoki ROP vaqtincha ocha oladi', 'FORBIDDEN');
    const target = await resolveTarget(pool, body);
    if (!target) throw fail(404, 'Xodim topilmadi', 'NOT_FOUND');
    await assertCanUnlock(pool, actor, target);
    const locked = type === 'lead' ? (await staleLeads(pool, target.managerId, now)).length : type === 'davomat' ? (target.managerId ? (await require('./attLock').pending(pool, target.managerId, now)).length : 0) : (await pendingSurvey(pool, target.employeeId)).length;
    if (!locked) throw fail(409, `Bu xodimda hozir ${TYPES[type].toLowerCase()} yo‘q`, 'NOT_LOCKED');
    const day = tz.tashkentDate(now);
    const by = await actorName(pool, actor);
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        // Bir xodimga bir vaqtda ikki rahbar bossa ham limit buzilmasin
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`lock-unlock:${target.id}`]);
        const used = (await client.query('SELECT COUNT(*)::int AS n FROM staff_lock_unlocks WHERE user_id=$1 AND local_date=$2', [target.id, day])).rows[0].n;
        if (used >= DAILY_LIMIT) throw fail(409, `Bugun ${DAILY_LIMIT} marta ochildi — bu xodim uchun kunlik limit tugadi`, 'LIMIT');
        const prev = (await client.query('SELECT MAX(until) AS u FROM staff_lock_unlocks WHERE user_id=$1 AND lock_type=$2 AND until > $3', [target.id, type, now])).rows[0]?.u;
        const until = new Date(Math.max(wholeDay ? dayEnd.getTime() : now.getTime() + minutes * 60e3, prev ? new Date(prev).getTime() : 0));
        const { rows: [row] } = await client.query(`INSERT INTO staff_lock_unlocks (user_id, employee_id, lock_type, minutes, until, by_user_id, by_name, by_role, local_date, created_at)
            VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
            [target.id, target.employeeId, type, minutes, until, String(actor.id), by, roleKey(actor), day, now]);
        await client.query('COMMIT');
        console.info(`[locks] ${by || actor.id} (${roleKey(actor)}) → ${target.name} (${target.id}): ${type} ${minutes} daq, ${until.toISOString()} gacha · bugun ${used + 1}/${DAILY_LIMIT}`);
        return { ok: true, wholeDay, unlock: { id: String(row.id), type, label: TYPES[type], minutes, wholeDay, until, by, leftSec: Math.round((until - now) / 1000) },
            usedToday: used + 1, leftToday: DAILY_LIMIT - used - 1, limit: DAILY_LIMIT, user: { id: target.id, name: target.name } };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

// ── GET /api/locks/locked ──────────────────────────────────────────────────
async function lockedList(pool, actor, now = new Date()) {
    if (!canManage(actor)) throw fail(403, 'Faqat admin, boshqaruvchi yoki ROP', 'FORBIDDEN');
    await ensure(pool);
    const people = new Map();
    const put = (u, patch) => {
        const cur = people.get(u.user_id) || { userId: String(u.user_id), name: u.name || '', role: u.role || '', avatar: u.avatar || '',
            employeeId: u.employee_id ? String(u.employee_id) : '', managerId: u.manager_id ? String(u.manager_id) : '', locks: [] };
        if (u.employee_id && !cur.employeeId) cur.employeeId = String(u.employee_id);
        if (u.manager_id && !cur.managerId) cur.managerId = String(u.manager_id);
        cur.locks.push(patch);
        people.set(u.user_id, cur);
    };
    if (now.getTime() >= STALE_LOCK_FROM) {
        const { rows } = await pool.query(`SELECT l.user_id, u.name, u.role, u.avatar, s.manager_id, e.id AS employee_id, s.n, s.oldest
            FROM (SELECT manager_id, COUNT(*)::int AS n, MIN(COALESCE(NULLIF(extra_data->>'managerAssignedAt', '')::timestamptz, created_at)) AS oldest
                    FROM leads WHERE deleted_at IS NULL AND COALESCE(manager_id,'') <> '' AND COALESCE(status, '') = ANY($1)
                     AND COALESCE(NULLIF(extra_data->>'managerAssignedAt', '')::timestamptz, created_at) < $2::timestamptz - ($3 || ' hours')::interval
                   GROUP BY manager_id) s
            JOIN user_sales_manager_links l ON l.manager_id = s.manager_id
            JOIN users u ON u.id = l.user_id
            LEFT JOIN hr_employees e ON e.login <> '' AND LOWER(e.login) = LOWER(u.email)`,
        [STALE_STATUSES, now.toISOString(), String(STALE_HOURS)]);
        for (const r of rows) put(r, { type: 'lead', label: TYPES.lead, count: r.n, since: r.oldest,
            reason: `${r.n} ta lid ${STALE_HOURS} soatdan beri «Yangi lidlar»da` });
    }
    if (await tableExists(pool, 'staff_absence_days')) {
        const hasPen = await tableExists(pool, 'staff_penalties');
        const { rows } = await pool.query(`SELECT u.id AS user_id, u.name, u.role, u.avatar, e.id AS employee_id, l.manager_id, s.n, s.first
            FROM (SELECT a.employee_id, COUNT(*)::int AS n, to_char(MIN(a.local_date),'YYYY-MM-DD') AS first FROM staff_absence_days a
                    ${hasPen ? 'LEFT JOIN staff_penalties p ON p.id::text = a.penalty_id' : ''}
                   WHERE a.state IN ('penalized','auto_penalized') AND a.explanation='' ${hasPen ? "AND (a.penalty_id IS NULL OR p.status='active')" : ''}
                   GROUP BY a.employee_id) s
            JOIN hr_employees e ON e.id = s.employee_id AND e.login <> ''
            JOIN users u ON LOWER(u.email) = LOWER(e.login)
            LEFT JOIN user_sales_manager_links l ON l.user_id = u.id`);
        for (const r of rows) put(r, { type: 'survey', label: TYPES.survey, count: r.n, since: r.first,
            reason: `${r.n} ta kelmagan kun uchun majburiy izoh (so‘rovnoma) to‘ldirilmagan` });
    }
    try {
        const cnt = await require('./attLock').countsByManager(pool, now);
        if (cnt.size) {
            const { rows } = await pool.query(`SELECT l.user_id, l.manager_id, u.name, u.role, u.avatar, e.id AS employee_id FROM user_sales_manager_links l
                JOIN users u ON u.id = l.user_id LEFT JOIN hr_employees e ON e.login <> '' AND LOWER(e.login) = LOWER(u.email) WHERE l.manager_id = ANY($1)`, [[...cnt.keys()]]);
            for (const r of rows) if (r.role === 'sales_manager') put(r, { type: 'davomat', label: TYPES.davomat, count: cnt.get(r.manager_id), since: now.toISOString(),
                reason: `${cnt.get(r.manager_id)} ta o‘quvchining bugungi darsi davomati belgilanmagan` });
        }
    } catch (e) { console.warn('[locks] davomat', e.message); }
    let list = [...people.values()].filter(p => p.userId !== String(actor.id));
    const isRop = roleKey(actor) === 'rop';
    if (isRop) { const team = await ropTeam(pool, actor); list = list.filter(p => inTeam(team, p)); }
    if (list.length) {
        const ids = list.map(p => p.userId);
        const { rows: used } = await pool.query(`SELECT user_id, COUNT(*)::int AS n FROM staff_lock_unlocks WHERE user_id = ANY($1) AND local_date=$2 GROUP BY user_id`,
            [ids, tz.tashkentDate(now)]);
        const usedMap = new Map(used.map(r => [r.user_id, r.n]));
        const { rows: act } = await pool.query(`SELECT DISTINCT ON (user_id, lock_type) user_id, lock_type, minutes, until, by_name FROM staff_lock_unlocks
            WHERE user_id = ANY($1) AND until > $2 ORDER BY user_id, lock_type, until DESC`, [ids, now]);
        for (const p of list) {
            p.usedToday = usedMap.get(p.userId) || 0;
            p.leftToday = Math.max(0, DAILY_LIMIT - p.usedToday);
            for (const l of p.locks) {
                const a = act.find(x => x.user_id === p.userId && x.lock_type === l.type);
                l.unlock = a ? { until: a.until, minutes: a.minutes, by: a.by_name, leftSec: Math.max(0, Math.round((new Date(a.until) - now) / 1000)) } : null;
            }
            p.lockedNow = p.locks.some(l => !l.unlock);
        }
    }
    list.sort((a, b) => Number(b.lockedNow) - Number(a.lockedNow) || String(a.name).localeCompare(String(b.name)));
    return { scope: isRop ? 'team' : 'all', limit: DAILY_LIMIT, minutes: MINUTES, count: list.filter(p => p.lockedNow).length, items: list, now: now.toISOString() };
}

module.exports = { activeUnlockOf: (...a) => activeUnlock(...a), MINUTES, DAILY_LIMIT, TYPES, STALE_HOURS, STALE_LOCK_FROM, ensure, canManage, staleLeads, staleMine, applySurvey,
    pendingSurvey, activeUnlock, usedToday, resolveTarget, assertCanUnlock, unlock, lockedList, inTeam };
