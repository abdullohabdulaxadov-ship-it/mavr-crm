'use strict';
// Sotuvchi davomat qulfi (Abdulloh, 2026-12-20).
//   Sotuv menejerining o'z vaqtinchalik (Darsga yozildi) o'quvchisi bugun darsda bo'lsa: dars boshlanganidan 15 daqiqa
//   o'tib davomat belgilanmagan bo'lsa — kabinet qulflanadi (js/att-lock.js, to'liq ekran oyna).
//   «Kech qolyapti» / «Hali aniqlashtirmadim» — 15 daqiqaga kechiktiradi; dars tugaganidan 10 daqiqa o'tgach
//   kechiktirib bo'lmaydi — faqat Keldi / Kelmadi / guruh almashtirish.
//   Rahbar ochishi: services/lockUnlock.js, lock_type 'davomat'.
const GRACE_MIN = 15;
const AFTER_END_MIN = 10;
const SNOOZE_MIN = 15;

let ready = null;
function ensure(pool) {
    if (!ready) {
        ready = pool.query(`CREATE TABLE IF NOT EXISTS sales_att_snooze (
            student_id TEXT NOT NULL, group_id TEXT NOT NULL, date DATE NOT NULL,
            until TIMESTAMPTZ NOT NULL, reason TEXT NOT NULL DEFAULT '', by_user_id TEXT NOT NULL DEFAULT '',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now(), PRIMARY KEY (student_id, group_id, date))`).catch(e => { ready = null; throw e; });
    }
    return ready;
}
const toMin = t => { const [h, m] = String(t || '').split(':').map(Number); return Number.isFinite(h) ? h * 60 + (m || 0) : null; };
function tashkentNow(now = new Date()) {
    const p = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now);
    return Number(p.find(x => x.type === 'hour').value) * 60 + Number(p.find(x => x.type === 'minute').value);
}

// managerId berilsa — faqat o'sha menejer; aks holda hammasi (rahbar ro'yxati uchun)
async function pending(pool, managerId = null, now = new Date()) {
    const sg = require('./studyGroups');
    await ensure(pool);
    const today = sg.todayTashkent(now);
    if (require('./holidays').isHoliday(today)) return [];
    const nowMin = tashkentNow(now);
    const { rows } = await pool.query(`
        SELECT m.student_id, m.group_id, m.start_date, s.name, s.phone, g.data AS g,
               COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) AS manager_id, l.id AS lead_id,
               (SELECT a.status FROM study_attendance a WHERE a.group_id = m.group_id AND a.student_id = m.student_id AND a.date = $1::date) AS mark,
               (SELECT z.until FROM sales_att_snooze z WHERE z.group_id = m.group_id AND z.student_id = m.student_id AND z.date = $1::date) AS snooze_until,
               (SELECT z.reason FROM sales_att_snooze z WHERE z.group_id = m.group_id AND z.student_id = m.student_id AND z.date = $1::date) AS snooze_reason
          FROM study_group_members m
          JOIN students s ON s.id = m.student_id
          JOIN study_groups g ON g.id = m.group_id AND g.deleted_at IS NULL AND COALESCE((g.data->>'archived')::boolean, false) = false
          LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id'
         WHERE m.status = 'active' AND (m.data->>'temporary')::boolean IS TRUE
           AND (m.start_date IS NULL OR m.start_date <= $1::date) AND (m.end_date IS NULL OR m.end_date >= $1::date)
           ${managerId ? `AND COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) = $2` : ''}`,
        managerId ? [today, managerId] : [today]);
    const out = [];
    for (const r of rows) {
        if (r.mark) continue;
        const g = { ...(r.g || {}), id: r.group_id };
        if (!sg.isLessonDate(g, today)) continue;
        const start = toMin(g.timeStart); if (start == null) continue;
        const end = start + (Number(g.duration) || 90);
        if (nowMin < start + GRACE_MIN) continue;
        const final = nowMin >= end + AFTER_END_MIN;
        if (!final && r.snooze_until && new Date(r.snooze_until) > now) continue;
        out.push({ studentId: r.student_id, groupId: r.group_id, groupName: g.name || '', time: g.timeStart, date: today,
            name: r.name || '', phone: r.phone || '', leadId: r.lead_id || '', managerId: r.manager_id || '',
            final, canSnooze: !final, lastSnooze: r.snooze_reason || '' });
    }
    out.sort((a, b) => String(a.time).localeCompare(String(b.time)) || String(a.name).localeCompare(String(b.name)));
    return out;
}

async function managerIdOf(pool, userId) {
    const { rows } = await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [String(userId || '')]);
    return rows[0]?.manager_id || '';
}

// GET /api/locks/attendance-mine
async function mine(pool, user, now = new Date()) {
    if (user?.role !== 'sales_manager') return { active: false, items: [] };
    const mid = await managerIdOf(pool, user.id);
    if (!mid) return { active: false, items: [] };
    const items = await pending(pool, mid, now);
    if (items.length) {
        const unlock = await require('./lockUnlock').activeUnlockOf(pool, user.id, 'davomat', now);
        if (unlock) return { active: false, items: [], held: items.length, unlockedUntil: unlock.until, unlock };
    }
    return { active: items.length > 0, items, snoozeMin: SNOOZE_MIN };
}

// POST /api/locks/attendance-snooze { studentId, groupId, reason }
async function snooze(pool, user, body = {}, now = new Date()) {
    if (user?.role !== 'sales_manager') throw Object.assign(new Error('Faqat sotuv menejeri'), { status: 403 });
    const mid = await managerIdOf(pool, user.id);
    const items = await pending(pool, mid, now);
    const it = items.find(x => x.studentId === String(body.studentId || '') && x.groupId === String(body.groupId || ''));
    if (!it) return { ok: true };
    if (!it.canSnooze) throw Object.assign(new Error('Dars tugadi — endi aniq belgilang: keldi yoki kelmadi'), { status: 409 });
    const reason = ['late', 'unknown'].includes(body.reason) ? body.reason : 'unknown';
    const until = new Date(now.getTime() + SNOOZE_MIN * 60e3);
    await pool.query(`INSERT INTO sales_att_snooze (student_id, group_id, date, until, reason, by_user_id) VALUES ($1,$2,$3,$4,$5,$6)
        ON CONFLICT (student_id, group_id, date) DO UPDATE SET until = EXCLUDED.until, reason = EXCLUDED.reason, by_user_id = EXCLUDED.by_user_id, created_at = now()`,
        [it.studentId, it.groupId, it.date, until, reason, String(user.id)]);
    try {
        const MON = ['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
        const e = x => String(x ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
        require('./botLiveFeed').salesCard({ card: it.studentId, managerId: it.managerId, actorUserId: user.id, leadId: it.leadId,
            title: `👤 ${e(it.name)} · 🏫 ${e(it.groupName)}`,
            line: `📋 ${Number(it.date.slice(8))}-${MON[Number(it.date.slice(5, 7))]} davomat: ${reason === 'late' ? '🕑 Kech qolyapti, kelyapti' : '❓ Hali aniqlashtirmadi'}` });
    } catch { /* */ }
    return { ok: true, until };
}

// Rahbar ro'yxati uchun: manager_id → soni
async function countsByManager(pool, now = new Date()) {
    const all = await pending(pool, null, now);
    const m = new Map();
    for (const it of all) if (it.managerId) m.set(it.managerId, (m.get(it.managerId) || 0) + 1);
    return m;
}

module.exports = { pending, mine, snooze, countsByManager, GRACE_MIN, AFTER_END_MIN, SNOOZE_MIN };
