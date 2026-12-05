'use strict';

const { randomBytes } = require('node:crypto');
const { parseSelection } = require('./studentTrials');
const { financialKey } = require('./linkedLeadCashGuard');
const TS = require('../../js/twoSix');

// 2+6 lid (toifa «2+6 dasturi»: twoSixCategory yoki import program='2+6', js/twoSix.js categoryOf) o'quvchiga
// aylanganda o'quvchi va a'zolik importdagi 2+6 o'quvchilar kabi belgilanadi: extra_data.program / data.program = '2+6'
// (yagona tekshiruv twoSixActivation.is26 — profil tegi, to'lovda faollashish sanasi, maosh). Tarif o'zgarmaydi.
const leadIsTwoSix = lead => TS.categoryOf(lead?.extra_data || {}) === '2+6';

const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
const legacyEvidence = extra => Object.entries(extra || {}).some(([key, value]) => financialKey.test(key)
    && value !== null && value !== undefined && value !== '' && value !== 0 && value !== '0');

function parsePromotion(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some(key => !['leadId', 'language', 'groupId', 'startDate', 'expectedLeadUpdatedAt'].includes(key))) {
        throw fail('Faollashtirish ma’lumotlari noto‘g‘ri');
    }
    const selection = parseSelection({ leadId: body.leadId, language: body.language, groupId: body.groupId,
        date: body.startDate, time: '00:00', expectedLeadUpdatedAt: body.expectedLeadUpdatedAt });
    if (!validDate(selection.date)) throw fail('Boshlanish sanasi noto‘g‘ri');
    return { leadId: selection.leadId, language: selection.language, groupId: selection.groupId,
        startDate: selection.date, expectedLeadUpdatedAt: selection.expectedLeadUpdatedAt };
}

function createService({ pool, groups, upsertLeadWithClient, ensure = () => {}, appLoginAuto = null }) {
    async function promote(body, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!['admin', 'rop', 'boshliq', 'sales_manager'].includes(user.role)) {
            throw fail('Talabani faollashtirishga ruxsat yo‘q', 403);
        }
        const input = parsePromotion(body);
        const today = groups.todayTashkent();
        if (input.startDate < groups.shiftDate(today, -30) || input.startDate > groups.shiftDate(today, 365)) {
            throw fail('Boshlanish sanasi bugundan 30 kun oldin yoki 1 yildan keyin bo‘lishi mumkin emas');
        }
        await ensure();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const { rows: [lead] } = await client.query('SELECT * FROM leads WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [input.leadId]);
            if (!lead || lead.language !== input.language) throw fail('Lid topilmadi', 404);
            if (user.role === 'sales_manager') {
                const { rows: [link] } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
                if (!link?.manager_id || lead.manager_id !== link.manager_id) throw fail('Bu lid boshqa menejerga tegishli', 403);
            }
            const { rows: [groupRow] } = await client.query(`SELECT id, data, sales_lang FROM study_groups
                WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [input.groupId]);
            if (!groupRow) throw fail('Guruh topilmadi', 404);
            const group = groupRow.data || {};
            if (group.archived || group.startDate && input.startDate < group.startDate
                || group.endDate && input.startDate > group.endDate) throw fail('Guruh sanalari mos emas', 409);
            const { rows: [savedSettings] } = await client.query("SELECT data FROM json_data WHERE key = 'studySettings'");
            const settings = savedSettings?.data || {};
            if (!groups.isDate(settings.billing?.startDate) || input.startDate < settings.billing.startDate) {
                throw fail('Billing boshlanish sanasi sozlanmagan yoki tanlangan sanadan keyin', 409, 'BILLING_NOT_READY');
            }
            const course = Array.isArray(settings.courses) ? settings.courses.find(item => item?.id === group.courseId) : null;
            const priceKnown = typeof course?.price === 'number'
                || typeof course?.price === 'string' && /^\d+$/.test(course.price);
            const price = Number(course?.price);
            if (!course || !priceKnown || !Number.isSafeInteger(price) || price < 0 || price > 100000000
                || (groupRow.sales_lang || course.lang) !== input.language) {
                throw fail('Kurs yo‘nalishi yoki narxi tasdiqlanmagan', 409, 'COURSE_NOT_READY');
            }
            const { rows: linked } = await client.query(`SELECT id, group_name, extra_data FROM students
                WHERE extra_data->'leadRef'->>'id' = $1 FOR UPDATE`, [input.leadId]);
            if (linked.length > 1 || linked[0] && linked[0].extra_data?.leadRef?.lang !== input.language) {
                throw fail('Bu lidga bir nechta yoki boshqa yo‘nalishdagi talaba bog‘langan', 409, 'LEAD_STUDENT_CONFLICT');
            }
            const studentId = linked[0]?.id || `s_${randomBytes(10).toString('hex')}`;
            const { rows: memberships } = linked.length ? await client.query(`SELECT id, group_id, status, start_date::text
                FROM study_group_members WHERE student_id = $1 AND status <> 'archived' FOR UPDATE`, [studentId]) : { rows: [] };
            const unchanged = ['tolov-jarayonida', 'tolov-yopildi'].includes(lead.status)
                && lead.extra_data?.activeStudentId === studentId
                && lead.extra_data?.activeSelection?.groupId === input.groupId
                && lead.extra_data?.activeSelection?.startDate === input.startDate
                && memberships.length === 1
                && memberships[0].group_id === input.groupId && memberships[0].status === 'active'
                && memberships[0].start_date === input.startDate;
            if (unchanged) {
                await client.query('COMMIT');
                return { studentId, groupId: input.groupId, memberId: memberships[0].id,
                    lifecycle: 'active', unchanged: true };
            }
            if (new Date(lead.updated_at).getTime() !== new Date(input.expectedLeadUpdatedAt).getTime()) {
                throw fail('Lid boshqa oynada o‘zgargan. Sahifani yangilang.', 409, 'LEAD_VERSION_CONFLICT');
            }
            if (memberships.length || linked[0]?.group_name) throw fail('Talaba allaqachon boshqa guruhda; ko‘chirish amalidan foydalaning', 409);
            if (linked.length) {
                const { rows: [evidence] } = await client.query(`SELECT EXISTS(
                    SELECT 1 FROM study_ledger WHERE student_id = $1 AND voided_at IS NULL) AS ledger`, [studentId]);
                if (evidence.ledger || legacyEvidence(linked[0].extra_data)) {
                    throw fail('Eski moliyaviy tarixni tekshirmasdan avtomatik faollashtirib bo‘lmaydi', 409, 'LEGACY_FINANCE_REVIEW');
                }
            }
            const { rows: [trial] } = await client.query(`SELECT student_id, group_id FROM study_trial_slots
                WHERE lead_id = $1 FOR UPDATE`, [input.leadId]);
            if (trial && trial.student_id !== studentId) throw fail('Sinov boshqa talabaga bog‘langan', 409);
            const room = Array.isArray(settings.rooms) ? settings.rooms.find(item => item?.id === group.roomId) : null;
            if (Number.isInteger(room?.capacity) && room.capacity > 0) {
                const { rows: [usage] } = await client.query(`SELECT
                    (SELECT COUNT(*)::int FROM study_group_members WHERE group_id = $1 AND status = 'active')
                    + (SELECT COUNT(*)::int FROM study_trial_slots WHERE group_id = $1 AND trial_date = $2::date
                        AND status = 'scheduled' AND lead_id <> $3) AS occupied`,
                [input.groupId, input.startDate, input.leadId]);
                if (usage.occupied >= room.capacity) throw fail(`Xona sig‘imi to‘ldi (${usage.occupied}/${room.capacity})`, 409, 'ROOM_FULL');
            }
            const serialCode = linked[0]?.extra_data?.serialCode || lead.extra_data?.serialCode || studentId;
            const program26 = leadIsTwoSix(lead) ? { program: '2+6' } : {};
            if (!linked.length) {
                await client.query(`INSERT INTO students
                    (id, name, phone, group_name, subject, teacher_id, lesson_time, extra_data)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`, [studentId, lead.name, lead.phone || '', group.name || '',
                    input.language, group.teacherId || null, group.timeStart || '',
                    JSON.stringify({ leadRef: { id: input.leadId, lang: input.language },
                        status: 'active', serialCode, ...program26, createdAt: new Date().toISOString() })]);
            } else {
                await client.query(`UPDATE students SET group_name = $2, subject = $3,
                    teacher_id = $4, lesson_time = $5,
                    extra_data = extra_data || $6::jsonb WHERE id = $1`, [studentId, group.name || '',
                    input.language, group.teacherId || null, group.timeStart || '',
                    JSON.stringify({ status: 'active', serialCode, ...program26 })]);
            }
            const memberId = `m_${randomBytes(10).toString('hex')}`;
            await client.query(`INSERT INTO study_group_members
                (id, group_id, student_id, status, start_date, data)
                VALUES ($1,$2,$3,'active',$4::date,$5::jsonb)`, [memberId, input.groupId, studentId, input.startDate,
                JSON.stringify({ addedBy: String(user.name || user.id || '').slice(0, 120),
                    activatedAt: new Date().toISOString(), fromLeadId: input.leadId, ...program26 })]);
            let chargeTotal = 0;
            if (input.startDate <= today) {
                const schedule = groups.chargeSchedule({ id: memberId, studentId, groupId: input.groupId,
                    status: 'active', startDate: input.startDate, data: {} }, input.startDate, today);
                for (const period of schedule) {
                    await client.query(`INSERT INTO study_ledger
                        (student_id, group_id, member_id, kind, amount, period_index, date, created_by)
                        VALUES ($1,$2,$3,'charge',$4,$5,$6::date,$7)`, [studentId, input.groupId, memberId,
                        price, period.periodIndex, period.date, String(user.name || user.id || '').slice(0, 120)]);
                    chargeTotal += price;
                }
            }
            if (trial) await client.query(`UPDATE study_trial_slots SET status = 'converted', updated_at = now()
                WHERE lead_id = $1`, [input.leadId]);
            await client.query(`UPDATE study_trial_followups SET done = TRUE, updated_at = now()
                WHERE lead_id = $1`, [input.leadId]);
            await upsertLeadWithClient(client, { id: input.leadId, updatedAt: lead.updated_at,
                status: lead.status === 'tolov-yopildi' ? 'tolov-yopildi' : 'tolov-jarayonida',
                activeStudentId: studentId,
                activeSelection: { groupId: input.groupId, startDate: input.startDate } }, input.language,
            { actor: user, canonicalPromotion: true });
            await client.query(`INSERT INTO study_group_events
                (group_id, student_id, kind, text, data, actor)
                VALUES ($1,$2,'member-added',$3,$4::jsonb,$5)`, [input.groupId, studentId,
                `${lead.name} ${input.startDate} dan faol o‘quvchiga aylantirildi`, JSON.stringify({ leadId: input.leadId }),
                String(user.name || user.email || user.id || '').slice(0, 120)]);
            await client.query('COMMIT');
            // Rahbar qarori: o'quvchiga aylanganda Student App logini avtomatik + menejerga bot xabari (parol javobda yo'q)
            const appLogin = appLoginAuto ? await appLoginAuto.afterPromotion({ studentId, language: input.language }).catch(() => ({ status: 'error' })) : undefined;
            return { studentId, groupId: input.groupId, memberId, lifecycle: 'active', unchanged: false, ...(appLogin ? { appLogin } : {}),
                balance: { amount: chargeTotal > 0 ? -chargeTotal : 0,
                    state: chargeTotal > 0 ? 'debt' : 'zero', basis: 'posted-ledger' } };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { promote };
}

module.exports = { createService, parsePromotion, leadIsTwoSix };
