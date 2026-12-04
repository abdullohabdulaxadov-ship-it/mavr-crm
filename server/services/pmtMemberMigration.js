'use strict';
// PMT a'zolik migratsiyasi (Abdulloh, 2026-12-05). Jonlida PMT o'quvchilari haqiqatan PMT 1–5 guruhlarida o'qiydi,
// lekin CRMda faqat study_trial_slots yozuvi bor (a'zolik yo'q) — «Sinovda» tabida turibdi.
// preview: subject = 'pmt', a'zoligi yo'q, faqat BITTA PMT guruhida (kurs lang = 'pmt') konvertatsiya qilinmagan sinov
// slot'i bor o'quvchilar. apply: faqat preview'dagi id'lar, bitta tranzaksiyada: a'zolik (start = sinov sanasi),
// slot → converted, study_group_events 'migration'.
// Hisob: mavjud promotion oqimi o'tgan davrlar uchun ham charge yozadi (studentPromotion.js), shuning uchun bu yerda
// charge YOZILMAYDI; a'zolikka data.billFrom = migratsiya kuni qo'yiladi — accrueCharges shu kundan oldin boshlangan
// davrlarga qarz yozmaydi, keyingi davr (start + 30 kun ...) odatdagidek PMT kurs narxi bilan avtomatik yoziladi.
const { randomBytes } = require('node:crypto');
const { staffDemoSql } = require('./staffDemo');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

function createService({ pool, groups }) {
    async function collect(client) {
        const { rows: [settingsRow] } = await client.query("SELECT data FROM json_data WHERE key = 'studySettings'");
        const courses = Array.isArray(settingsRow?.data?.courses) ? settingsRow.data.courses : [];
        const pmtCourseIds = new Set(courses.filter(c => c?.lang === 'pmt').map(c => c.id));
        const isPmtGroup = g => pmtCourseIds.has(g.data?.courseId) || g.sales_lang === 'pmt';
        const { rows } = await client.query(`SELECT s.id, s.name, s.group_name, t.lead_id, t.group_id, t.trial_date::text AS trial_date,
                t.status AS slot_status, g.data, g.sales_lang, (g.deleted_at IS NOT NULL) AS group_deleted
            FROM students s
            JOIN study_trial_slots t ON t.student_id = s.id AND t.status <> 'converted'
            JOIN study_groups g ON g.id = t.group_id
            WHERE s.subject = 'pmt' AND NOT ${staffDemoSql('s')}
            ORDER BY s.name COLLATE "C", s.id, t.trial_date`);
        const { rows: memberRows } = rows.length ? await client.query(`SELECT student_id, group_id, status FROM study_group_members
            WHERE student_id = ANY($1::text[])`, [[...new Set(rows.map(r => r.id))]]) : { rows: [] };
        const members = new Map();
        memberRows.forEach(m => (members.get(m.student_id) || members.set(m.student_id, []).get(m.student_id)).push(m));
        const byStudent = new Map();
        rows.forEach(r => (byStudent.get(r.id) || byStudent.set(r.id, []).get(r.id)).push(r));
        const items = [], skipped = [];
        const today = groups.todayTashkent();
        for (const [id, slots] of byStudent) {
            const name = slots[0].name;
            const own = members.get(id) || [];
            const live = slots.filter(s => !s.group_deleted);
            const nonPmt = live.filter(s => !isPmtGroup(s));
            const pmtSlots = live.filter(isPmtGroup);
            const groupIds = [...new Set(pmtSlots.map(s => s.group_id))];
            let why = '';
            if (own.some(m => m.status !== 'archived')) why = "a'zoligi allaqachon bor";
            else if (!pmtSlots.length) why = "PMT guruhidagi sinov slot'i yo'q";
            else if (nonPmt.length) why = "PMT bo'lmagan guruhda ham sinov slot'i bor";
            else if (groupIds.length > 1) why = `bir nechta PMT guruhi: ${[...new Set(pmtSlots.map(s => s.data?.name))].join(', ')}`;
            const slot = pmtSlots[pmtSlots.length - 1];
            const group = slot?.data || {};
            if (!why && (group.archived || group.endDate && slot.trial_date > group.endDate)) why = 'guruh arxivda yoki tugagan';
            if (!why && slot.trial_date > today) why = `sinov sanasi kelajakda (${slot.trial_date})`;
            if (why) { skipped.push({ id, name, group: slot?.data?.name || '', trialDate: slot?.trial_date || '', reason: why }); continue; }
            const startDate = group.startDate && slot.trial_date < group.startDate ? group.startDate : slot.trial_date;
            items.push({ id, name, groupId: slot.group_id, group: group.name || '', trialDate: slot.trial_date, startDate,
                leadIds: [...new Set(pmtSlots.map(s => s.lead_id))],
                action: `«${group.name}» guruhiga a'zo (${startDate} dan), sinov → converted; o'tgan davr uchun hisob yozilmaydi (billFrom ${today})` });
        }
        return { items, skipped, today };
    }

    async function preview() {
        const client = await pool.connect();
        try {
            const { items, skipped, today } = await collect(client);
            return { today, count: items.length, items, skipped };
        } finally { client.release(); }
    }

    async function apply(ids, user) {
        if (!Array.isArray(ids) || !ids.length || ids.length > 500 || ids.some(id => typeof id !== 'string')) throw fail("ids ro'yxati noto'g'ri");
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '30s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            const { items, today } = await collect(client);
            const byId = new Map(items.map(i => [i.id, i]));
            const unique = [...new Set(ids)];
            const missing = unique.filter(id => !byId.has(id));
            if (missing.length) throw fail(`Preview ro'yxatida yo'q (allaqachon bajarilgan yoki mos emas): ${missing.slice(0, 5).join(', ')}`, 409);
            const actor = String(user?.name || user?.id || '').slice(0, 120);
            const done = [];
            for (const id of unique) {
                const it = byId.get(id);
                const memberId = `m_${randomBytes(10).toString('hex')}`;
                await client.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data)
                    VALUES ($1, $2, $3, 'active', $4::date, $5::jsonb)`, [memberId, it.groupId, id, it.startDate,
                    JSON.stringify({ addedBy: actor, activatedAt: new Date().toISOString(), migration: 'pmt-members',
                        billFrom: today, fromLeadId: it.leadIds[0] || null })]);
                await client.query(`UPDATE study_trial_slots SET status = 'converted', updated_at = now()
                    WHERE student_id = $1 AND group_id = $2 AND status <> 'converted'`, [id, it.groupId]);
                await client.query(`UPDATE students SET group_name = $2, extra_data = COALESCE(extra_data, '{}'::jsonb) || $3::jsonb
                    WHERE id = $1`, [id, it.group, JSON.stringify({ status: 'active' })]);
                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                    VALUES ($1, $2, 'migration', $3, $4::jsonb, $5)`, [it.groupId, id,
                    `${it.name} ${it.startDate} dan «${it.group}» guruhiga a'zo qilindi (PMT migratsiyasi, sinov → a'zo)`,
                    JSON.stringify({ migration: 'pmt-members', memberId, trialDate: it.trialDate, billFrom: today, leadIds: it.leadIds }), actor]);
                done.push({ id, name: it.name, group: it.group, startDate: it.startDate, memberId });
            }
            await client.query('COMMIT');
            return { applied: done.length, items: done };
        } catch (e) {
            await client.query('ROLLBACK').catch(() => {});
            throw e;
        } finally { client.release(); }
    }
    return { preview, apply };
}

module.exports = { createService };
