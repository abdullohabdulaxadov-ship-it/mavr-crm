// Faqat o'qiydi (READ ONLY tranzaksiya): guruhning dars kuni bo'lmagan sanalaridagi davomat belgilari
// (dars kunlari tarixi + aniq sanalar bo'yicha) va Student App «heldDates» filtri kimning dars raqamini siljitishi.
//   DATABASE_URL=... node scripts/report-offday-marks.cjs [--since=2026-12-01] [--json]
// Bazaga hech narsa yozmaydi.
'use strict';
process.env.STUDY_SCHEDULER = 'off';
const { pool } = require('../server/db');
const sg = require('../server/services/studyGroups');

const arg = name => (process.argv.find(a => a.startsWith(`--${name}=`)) || '').split('=')[1] || '';
const since = arg('since');
const asJson = process.argv.includes('--json');

(async () => {
    const client = await pool.connect();
    try {
        await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
        const { rows: groups } = await client.query('SELECT id, data FROM study_groups WHERE deleted_at IS NULL');
        const { rows: marks } = await client.query(`SELECT group_id, date::text AS date, status, marked_by, COUNT(*)::int AS n
            FROM study_attendance WHERE ($1 = '' OR date >= $1::date) GROUP BY group_id, date, status, marked_by`, [since]);
        const { rows: members } = await client.query(`SELECT group_id, COUNT(*)::int AS n FROM study_group_members
            WHERE status <> 'archived' GROUP BY group_id`);
        await client.query('COMMIT');
        const byId = new Map(groups.map(g => [g.id, g.data || {}]));
        const live = new Map(members.map(m => [m.group_id, m.n]));
        const out = new Map();
        for (const m of marks) {
            const g = byId.get(m.group_id);
            if (!g || sg.isLessonDate(g, m.date)) continue;
            const o = out.get(m.group_id) || { groupId: m.group_id, name: g.name || '', weekdays: g.weekdays || [], liveMembers: live.get(m.group_id) || 0, dates: new Map() };
            const d = o.dates.get(m.date) || { date: m.date, marks: 0, statuses: {}, by: {} };
            d.marks += m.n; d.statuses[m.status] = (d.statuses[m.status] || 0) + m.n; d.by[m.marked_by || '—'] = (d.by[m.marked_by || '—'] || 0) + m.n;
            o.dates.set(m.date, d); out.set(m.group_id, o);
        }
        const report = [...out.values()].map(o => ({ ...o, dates: [...o.dates.values()].sort((a, b) => a.date.localeCompare(b.date)),
            // Student App: shu sanalar heldDates'dan chiqadi → guruhning har bir o'quvchisida dars raqami shuncha kamayadi
            heldDatesRemoved: o.dates.size })).sort((a, b) => a.name.localeCompare(b.name, 'uz', { numeric: true }));
        if (asJson) { console.log(JSON.stringify({ since: since || null, groups: report }, null, 2)); return; }
        console.log(`Dars kuni bo'lmagan sanadagi belgilar${since ? ` (${since} dan)` : ''}: ${report.length} ta guruh, ${report.reduce((n, g) => n + g.dates.length, 0)} ta sana`);
        for (const g of report) {
            console.log(`\n${g.name} (${g.groupId}) · kunlar ${sg.weekdaysText(g.weekdays)} · faol a'zo ${g.liveMembers} · Student App: −${g.heldDatesRemoved} dars`);
            for (const d of g.dates) console.log(`  ${d.date}: ${d.marks} belgi · ${Object.entries(d.statuses).map(([k, v]) => `${k} ${v}`).join(', ')} · ${Object.entries(d.by).map(([k, v]) => `${k} ${v}`).join(', ')}`);
        }
    } finally {
        client.release();
    }
})().then(() => process.exit(0), err => { console.error(err.message); process.exit(1); });
