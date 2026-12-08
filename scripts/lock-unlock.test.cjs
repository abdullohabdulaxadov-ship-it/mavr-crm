// Qulflarni vaqtincha ochish (server/services/lockUnlock.js): ruxsatlar, kuniga 3 limit, muddat tugashi, stale-mine qaytishi.
//   Unit qismi har doim ishlaydi. DB qismi faqat bir martalik baza nusxasi bilan:
//   LOCK_UNLOCK_TEST_DB=1 DATABASE_URL=postgres://...crm_nusxa DATABASE_SSL=false node --test scripts/lock-unlock.test.cjs
//   Sinov o'zi yaratgan foydalanuvchi/xodim/lid yozuvlarini oxirida o'chiradi, salesTeams'ni avvalgi holatiga qaytaradi.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const lu = require('../server/services/lockUnlock');

test('canManage: admin, boshqaruvchi, ROP — ha; sotuvchi, qabulxona, o‘qituvchi — yo‘q', () => {
    assert.equal(lu.canManage({ id: 'a', role: 'admin' }), true);
    assert.equal(lu.canManage({ id: 'b', role: 'boshqaruvchi' }), true);
    assert.equal(lu.canManage({ id: 'b2', role: 'admin', realRole: 'boshqaruvchi' }), true);
    assert.equal(lu.canManage({ id: 'r', role: 'rop' }), true);
    assert.equal(lu.canManage({ id: 's', role: 'sales_manager' }), false);
    assert.equal(lu.canManage({ id: 'q', role: 'admin', realRole: 'administrator' }), false);
    assert.equal(lu.canManage({ id: 't', role: 'teacher' }), false);
    assert.equal(lu.canManage(null), false);
});
test('inTeam: manager_id yoki HR id jamoada bo‘lsa', () => {
    const team = new Set(['m1', 'e2']);
    assert.equal(lu.inTeam(team, { managerId: 'm1', employeeId: '' }), true);
    assert.equal(lu.inTeam(team, { managerId: '', employeeId: 'e2' }), true);
    assert.equal(lu.inTeam(team, { managerId: 'm9', employeeId: 'e9' }), false);
    assert.equal(lu.inTeam(new Set(), { managerId: 'm1' }), false);
});
test('cheklovlar: 5/15/30 daqiqa, 3 marta, ikki tur', () => {
    assert.deepEqual(lu.MINUTES, [5, 15, 30]);
    assert.equal(lu.DAILY_LIMIT, 3);
    assert.deepEqual(Object.keys(lu.TYPES), ['lead', 'survey']);
});

if (!process.env.LOCK_UNLOCK_TEST_DB || !process.env.DATABASE_URL) {
    test("qulf ochish DB sinovi (LOCK_UNLOCK_TEST_DB yo'q — o'tkazildi)", { skip: true }, () => {});
    return;
}

const { pool } = require('../server/db');
const rx = require('../server/services/ruxsat');
const tag = `lu${Date.now().toString(36)}`;
const id = s => `${tag}_${s}`;
// 2026-12-09 (chorshanba) 10:00 Toshkent
const NOW = new Date('2026-12-09T10:00:00+05:00');
const plus = min => new Date(NOW.getTime() + min * 60e3);
const U = {
    admin: { id: id('adm'), email: id('adm'), role: 'admin', name: 'Sinov Admin' },
    boss: { id: id('bos'), email: id('bos'), role: 'boshqaruvchi', name: 'Sinov Boshqaruvchi' },
    rop: { id: id('rop'), email: id('rop'), role: 'rop', name: 'Sayyidislom Sinov' },
    rop2: { id: id('rop2'), email: id('rop2'), role: 'rop', name: 'Boshqa ROP' },
    s1: { id: id('s1'), email: id('s1'), role: 'sales_manager', name: 'Sotuvchi Bir' },
    s2: { id: id('s2'), email: id('s2'), role: 'sales_manager', name: 'Sotuvchi Ikki' },
    t1: { id: id('t1'), email: id('t1'), role: 'teacher', name: 'Ustoz Bir' },
};
let teamsBackup = null;

test.before(async () => {
    await lu.ensure(pool); await rx.initSchema(pool);
    for (const u of Object.values(U)) {
        await pool.query(`INSERT INTO users (id, name, email, password_hash, role) VALUES ($1,$2,$3,'x',$4)`, [u.id, u.name, u.email, u.role]);
        await pool.query(`INSERT INTO hr_employees (id, name, role, login, status) VALUES ($1,$2,$3,$4,'active')`,
            [`e_${u.id}`, u.name, u.role === 'sales_manager' ? 'sotuv-menejeri' : u.role, u.email]);
    }
    // Sotuvchilar: manager_id = HR id (salesTeams bilan bir xil)
    await pool.query('INSERT INTO user_sales_manager_links (user_id, manager_id) VALUES ($1,$2),($3,$4)', [U.s1.id, `e_${U.s1.id}`, U.s2.id, `e_${U.s2.id}`]);
    const t = (await pool.query("SELECT data FROM json_data WHERE key='salesTeams'")).rows[0];
    teamsBackup = t ? t.data : null;
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('salesTeams', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [JSON.stringify({ ...(teamsBackup || {}), [`e_${U.rop.id}`]: [`e_${U.s1.id}`], [`e_${U.rop2.id}`]: [`e_${U.s2.id}`] })]);
    // s1 va s2 — 11 soat oldin biriktirilgan, hali «Yangi lidlar»da
    const old = new Date(NOW.getTime() - 11 * 3600e3).toISOString();
    for (const [k, u] of [['l1', U.s1], ['l2', U.s1], ['l3', U.s2]]) {
        await pool.query(`INSERT INTO leads (id, name, manager_id, language, status, created_at, extra_data) VALUES ($1,$2,$3,'english','yangi-lidlar',$4,$5)`,
            [id(k), `Lid ${k}`, `e_${u.id}`, old, JSON.stringify({ managerAssignedAt: old })]);
    }
    // t1 — so'rovnoma (majburiy izoh) qulfi: jarimalangan kelmagan kun, izohsiz
    await pool.query(`INSERT INTO staff_absence_days (employee_id, local_date, state) VALUES ($1,'2026-12-07','penalized')`, [`e_${U.t1.id}`]);
});
test.after(async () => {
    const ids = Object.values(U).map(u => u.id);
    await pool.query('DELETE FROM staff_lock_unlocks WHERE user_id = ANY($1) OR by_user_id = ANY($1)', [ids]);
    await pool.query('DELETE FROM staff_absence_days WHERE employee_id = ANY($1)', [ids.map(x => `e_${x}`)]);
    await pool.query('DELETE FROM leads WHERE id LIKE $1', [`${tag}_%`]);
    await pool.query('DELETE FROM user_sales_manager_links WHERE user_id = ANY($1)', [ids]);
    await pool.query('DELETE FROM hr_employees WHERE id = ANY($1)', [ids.map(x => `e_${x}`)]);
    await pool.query('DELETE FROM users WHERE id = ANY($1)', [ids]);
    if (teamsBackup) await pool.query("UPDATE json_data SET data=$1 WHERE key='salesTeams'", [JSON.stringify(teamsBackup)]);
    else await pool.query("DELETE FROM json_data WHERE key='salesTeams'");
    setImmediate(() => process.exit(process.exitCode || 0));
});

const rejects = (p, status, code) => assert.rejects(p, e => e.status === status && (!code || e.code === code));

test('ruxsatlar: sotuvchi 403, ROP boshqa jamoani ocha olmaydi, o‘zini ocha olmaydi', async () => {
    await rejects(lu.unlock(pool, U.s2, { userId: U.s1.id, type: 'lead', minutes: 5 }, NOW), 403, 'FORBIDDEN');
    await rejects(lu.lockedList(pool, U.s1, NOW), 403);
    await rejects(lu.unlock(pool, U.rop, { userId: U.s2.id, type: 'lead', minutes: 5 }, NOW), 403, 'NOT_TEAM');
    await rejects(lu.unlock(pool, U.rop, { userId: U.t1.id, type: 'survey', minutes: 5 }, NOW), 403, 'NOT_TEAM');
    await rejects(lu.unlock(pool, U.rop, { userId: U.rop.id, type: 'lead', minutes: 5 }, NOW), 403, 'SELF');
    await rejects(lu.unlock(pool, U.admin, { userId: U.s1.id, type: 'lead', minutes: 10 }, NOW), 400, 'BAD_MINUTES');
    await rejects(lu.unlock(pool, U.admin, { userId: U.s1.id, type: 'face', minutes: 5 }, NOW), 400, 'BAD_TYPE');
    await rejects(lu.unlock(pool, U.admin, { userId: U.t1.id, type: 'lead', minutes: 5 }, NOW), 409, 'NOT_LOCKED');
});

test('ro‘yxat: admin hammani, ROP faqat o‘z jamoasini ko‘radi', async () => {
    const all = await lu.lockedList(pool, U.admin, NOW);
    const mine = all.items.filter(p => p.userId.startsWith(tag));
    assert.deepEqual(mine.map(p => p.userId).sort(), [U.s1.id, U.s2.id, U.t1.id].sort());
    const s1 = mine.find(p => p.userId === U.s1.id);
    assert.equal(s1.locks[0].type, 'lead'); assert.equal(s1.locks[0].count, 2); assert.equal(s1.usedToday, 0); assert.equal(s1.lockedNow, true);
    assert.equal(mine.find(p => p.userId === U.t1.id).locks[0].type, 'survey');
    const team = await lu.lockedList(pool, U.rop, NOW);
    assert.equal(team.scope, 'team');
    assert.deepEqual(team.items.map(p => p.userId), [U.s1.id]);
});

test('stale-mine: qulf → ROP 15 daq ochadi → active:false → muddat tugagach qulf qaytadi', async () => {
    const before = await lu.staleMine(pool, U.s1, NOW);
    assert.equal(before.active, true); assert.equal(before.leads.length, 2);
    const r = await lu.unlock(pool, U.rop, { userId: U.s1.id, type: 'lead', minutes: 15 }, NOW);
    assert.equal(r.usedToday, 1); assert.equal(r.leftToday, 2); assert.equal(r.unlock.by, U.rop.name);
    const during = await lu.staleMine(pool, U.s1, plus(10));
    assert.equal(during.active, false); assert.deepEqual(during.leads, []); assert.equal(during.held, 2);
    assert.equal(new Date(during.unlockedUntil).getTime(), plus(15).getTime());
    assert.equal(during.unlock.minutes, 15); assert.equal(during.unlock.by, U.rop.name);
    const after = await lu.staleMine(pool, U.s1, plus(16));
    assert.equal(after.active, true); assert.equal(after.leads.length, 2);
    // Ro'yxatda: ochiq va qolgan vaqt
    const l = (await lu.lockedList(pool, U.admin, plus(5))).items.find(p => p.userId === U.s1.id);
    assert.equal(l.usedToday, 1); assert.equal(l.lockedNow, false); assert.equal(l.locks[0].unlock.leftSec, 600);
});

test('limit: kuniga 3 marta (ikki rahbar birga), 4-urinish 409, ertasi kun yana mumkin', async () => {
    await lu.unlock(pool, U.boss, { userId: U.s1.id, type: 'lead', minutes: 5 }, plus(20));
    await lu.unlock(pool, U.admin, { userId: U.s1.id, type: 'lead', minutes: 30 }, plus(30));
    await rejects(lu.unlock(pool, U.admin, { userId: U.s1.id, type: 'lead', minutes: 5 }, plus(40)), 409, 'LIMIT');
    await assert.rejects(lu.unlock(pool, U.rop, { userId: U.s1.id, type: 'lead', minutes: 5 }, plus(41)), /Bugun 3 marta ochildi/);
    assert.equal(await lu.usedToday(pool, U.s1.id, plus(41)), 3);
    // Boshqa xodimning limiti alohida
    const s2 = await lu.unlock(pool, U.rop2, { userId: U.s2.id, type: 'lead', minutes: 5 }, plus(41));
    assert.equal(s2.usedToday, 1);
    // Toshkent bo'yicha ertasi kun (2026-12-10 00:05)
    const tomorrow = new Date('2026-12-10T00:05:00+05:00');
    const r = await lu.unlock(pool, U.admin, { userId: U.s1.id, type: 'lead', minutes: 5 }, tomorrow);
    assert.equal(r.usedToday, 1);
});

test('so‘rovnoma qulfi: ochiq vaqtda explain bo‘sh, keyin qaytadi', async () => {
    const me = { linked: true, explain: [{ date: '2026-12-07', amount: 100000 }] };
    assert.equal((await lu.applySurvey(pool, U.t1, me, NOW)).explain.length, 1);
    await lu.unlock(pool, U.boss, { userId: U.t1.id, type: 'survey', minutes: 5 }, NOW);
    const during = await lu.applySurvey(pool, U.t1, me, plus(4));
    assert.deepEqual(during.explain, []); assert.equal(during.explainHeld, 1); assert.equal(during.unlock.by, U.boss.name);
    assert.equal((await lu.applySurvey(pool, U.t1, me, plus(6))).explain.length, 1);
    // Lid qulfi ochilishi so'rovnoma qulfiga ta'sir qilmaydi (tur alohida)
    assert.equal(await lu.activeUnlock(pool, U.t1.id, 'lead', plus(1)), null);
});
