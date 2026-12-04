'use strict';
// PMT a'zolik migratsiyasi (Abdulloh, 2026-12-05). Jonlida PMT o'quvchilari haqiqatan PMT 1–5 guruhlarida o'qiydi,
// lekin CRMda faqat study_trial_slots yozuvi bor (a'zolik yo'q) — «Sinovda» tabida turibdi.
// preview: subject = 'pmt', a'zoligi yo'q, faqat BITTA PMT guruhida (kurs lang = 'pmt') konvertatsiya qilinmagan sinov
// slot'i bor o'quvchilar. apply: faqat preview'dagi id'lar, bitta tranzaksiyada: a'zolik (start = sinov sanasi),
// slot → converted, study_group_events 'migration'.
// Hisob: mavjud promotion oqimi o'tgan davrlar uchun ham charge yozadi (studentPromotion.js), shuning uchun bu yerda
// charge YOZILMAYDI; a'zolikka data.billFrom = migratsiya kuni qo'yiladi — accrueCharges shu kundan oldin boshlangan
// davrlarga qarz yozmaydi, keyingi davr (start + 30 kun ...) odatdagidek PMT kurs narxi bilan avtomatik yoziladi.
// QA (2026-12-05): faqat haqiqatan o'qiyotganlar — sinovga kelmagan (attendance = 'absent'), lidi yopilgan salbiy
// bosqichda (muvaffaqiyatsiz-sotuv / kelmadi / sifatsiz-lidlar / testga-kelmadi) yoki lidi o'chirilgan, o'quvchi holati
// left / inactive / archived bo'lganlar skipped'ga sababi bilan tushadi. Lid: promotion bilan bir xil — 'tolov-jarayonida'
// + activeStudentId/activeSelection (canonicalPromotion); 'tolov-yopildi' lidga TEGILMAYDI (updated_at o'zgarsa «bugun
// yopilgan» statistikasiga tushib qolardi).
const { randomBytes } = require('node:crypto');
const { staffDemoSql } = require('./staffDemo');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });

const DEAD_LEAD = new Set(['muvaffaqiyatsiz-sotuv', 'kelmadi', 'sifatsiz-lidlar', 'testga-kelmadi']);
const LEFT_STATUS = new Set(['left', 'inactive', 'archived']);
const PAID_LEAD = new Set(['tolov-jarayonida', 'tolov-yopildi']);

function createService({ pool, groups, upsertLeadWithClient = null }) {
    async function collect(client) {
        const { rows: [settingsRow] } = await client.query("SELECT data FROM json_data WHERE key = 'studySettings'");
        const courses = Array.isArray(settingsRow?.data?.courses) ? settingsRow.data.courses : [];
        const pmtCourseIds = new Set(courses.filter(c => c?.lang === 'pmt').map(c => c.id));
        const isPmtGroup = g => pmtCourseIds.has(g.data?.courseId) || g.sales_lang === 'pmt';
        const { rows } = await client.query(`SELECT s.id, s.name, s.group_name, t.lead_id, t.group_id, t.trial_date::text AS trial_date,
                t.status AS slot_status, t.attendance AS trial_attendance, g.data, g.sales_lang, (g.deleted_at IS NOT NULL) AS group_deleted,
                COALESCE(s.extra_data->>'status', '') AS student_status,
                l.status AS lead_status, (l.deleted_at IS NOT NULL) AS lead_deleted, l.language AS lead_language
            FROM students s
            JOIN study_trial_slots t ON t.student_id = s.id AND t.status <> 'converted'
            JOIN study_groups g ON g.id = t.group_id
            LEFT JOIN leads l ON l.id = t.lead_id
            WHERE s.subject = 'pmt' AND NOT ${staffDemoSql('s')}
            ORDER BY s.name COLLATE "C", s.id, t.trial_date`);
        const { rows: memberRows } = rows.length ? await client.query(`SELECT student_id, group_id, status FROM study_group_members
            WHERE student_id = ANY($1::text[])`, [[...new Set(rows.map(r => r.id))]]) : { rows: [] };
        const members = new Map();
        memberRows.forEach(m => (members.get(m.student_id) || members.set(m.student_id, []).get(m.student_id)).push(m));
        const studentIds = [...new Set(rows.map(r => r.id))];
        // Oxirgi to'lov (yangi kassa study_ledger + eski payments) va oxirgi davomat belgisi — faqat ko'rsatish uchun
        const lastPay = new Map(), lastAtt = new Map();
        if (studentIds.length) {
            const { rows: pays } = await client.query(`SELECT student_id, max(date)::text AS date FROM (
                    SELECT student_id, date FROM study_ledger WHERE kind = 'payment' AND voided_at IS NULL AND student_id = ANY($1::text[])
                    UNION ALL SELECT student_id, NULLIF(substr(date, 1, 10), '')::date FROM payments
                        WHERE student_id = ANY($1::text[]) AND date ~ '^\\d{4}-\\d{2}-\\d{2}') x GROUP BY student_id`, [studentIds]);
            pays.forEach(p => lastPay.set(p.student_id, p.date));
            const { rows: atts } = await client.query(`SELECT DISTINCT ON (student_id) student_id, date::text AS date, status
                FROM study_attendance WHERE student_id = ANY($1::text[]) ORDER BY student_id, date DESC`, [studentIds]);
            atts.forEach(a => lastAtt.set(a.student_id, `${a.date} ${a.status}`));
        }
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
            if (!why && slot.trial_attendance === 'absent') why = 'sinovga kelmagan (attendance = absent)';
            if (!why && LEFT_STATUS.has(slot.student_status)) why = `o'quvchi holati: ${slot.student_status}`;
            if (!why && slot.lead_deleted) why = "lid o'chirilgan";
            if (!why && DEAD_LEAD.has(slot.lead_status)) why = `lid holati: ${slot.lead_status}`;
            const facts = { trialAttendance: slot?.trial_attendance || '', leadId: slot?.lead_id || '', leadStatus: slot?.lead_status || '',
                studentStatus: slot?.student_status || '', lastPayment: lastPay.get(id) || '', lastAttendance: lastAtt.get(id) || '' };
            if (why) { skipped.push({ id, name, group: slot?.data?.name || '', trialDate: slot?.trial_date || '', reason: why, ...facts }); continue; }
            const leadAction = !slot.lead_status ? "lid yo'q — o'zgarmaydi"
                : slot.lead_status === 'tolov-yopildi' ? "lid «tolov-yopildi» — o'zgarmaydi (statistika buzilmasin)"
                : `lid ${slot.lead_status} → tolov-jarayonida (promotion kabi)`;
            const startDate = group.startDate && slot.trial_date < group.startDate ? group.startDate : slot.trial_date;
            items.push({ id, name, groupId: slot.group_id, group: group.name || '', trialDate: slot.trial_date, startDate,
                leadIds: [...new Set(pmtSlots.map(s => s.lead_id))], ...facts, leadAction,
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

    // Lid bosqichi: studentPromotion bilan bir xil (status 'tolov-jarayonida', activeStudentId, activeSelection,
    // canonicalPromotion, lead_audit). 'tolov-yopildi' yoki boshqa o'quvchiga bog'langan lid o'zgartirilmaydi.
    async function promoteLead(client, it, studentId, user) {
        if (!it.leadId || !upsertLeadWithClient) return { changed: false, reason: 'lid yoki upsert yo\'q' };
        const { rows: [row] } = await client.query('SELECT id, status, language, updated_at, extra_data FROM leads WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [it.leadId]);
        if (!row) return { changed: false, reason: "lid topilmadi" };
        await client.query(`UPDATE study_trial_followups SET done = TRUE, updated_at = now() WHERE lead_id = $1`, [it.leadId]);
        const other = row.extra_data?.activeStudentId;
        if (row.status === 'tolov-yopildi') return { changed: false, status: row.status, reason: "tolov-yopildi — tegilmadi" };
        if (other && other !== studentId) return { changed: false, status: row.status, reason: `boshqa o'quvchiga bog'langan (${other})` };
        if (row.status === 'tolov-jarayonida' && other === studentId) return { changed: false, status: row.status };
        await upsertLeadWithClient(client, { id: row.id, updatedAt: row.updated_at, status: 'tolov-jarayonida',
            activeStudentId: studentId, activeSelection: { groupId: it.groupId, startDate: it.startDate },
            pmtMigratedAt: new Date().toISOString() }, row.language, { actor: user, canonicalPromotion: true });
        return { changed: true, from: row.status, status: 'tolov-jarayonida' };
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
                const lead = await promoteLead(client, it, id, user);
                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                    VALUES ($1, $2, 'migration', $3, $4::jsonb, $5)`, [it.groupId, id,
                    `${it.name} ${it.startDate} dan «${it.group}» guruhiga a'zo qilindi (PMT migratsiyasi, sinov → a'zo)`,
                    JSON.stringify({ migration: 'pmt-members', memberId, trialDate: it.trialDate, billFrom: today, leadIds: it.leadIds, lead }), actor]);
                done.push({ id, name: it.name, group: it.group, startDate: it.startDate, memberId, lead });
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
