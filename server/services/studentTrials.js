'use strict';

const TS = require('../../js/twoSix');

const { randomBytes } = require('node:crypto');

const LANGUAGES = new Set(['english', 'russian', 'pmt', 'german', 'korean', 'math', 'native', 'homework', 'programming']);
const MUTATE_ROLES = new Set(['admin', 'rop', 'boshliq', 'sales_manager']);
const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const validDate = value => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
    && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;

function parseSelection(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some(key => !['leadId', 'language', 'groupId', 'date', 'time', 'expectedLeadUpdatedAt'].includes(key))
        || !validId(body.leadId) || !LANGUAGES.has(body.language) || !validId(body.groupId)
        || !validDate(body.date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(body.time)
        || typeof body.expectedLeadUpdatedAt !== 'string'
        || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.expectedLeadUpdatedAt)
        || !Number.isFinite(Date.parse(body.expectedLeadUpdatedAt))) {
        throw fail('Sinov darsi uchun lid, guruh, sana, vaqt va versiyani ko‘rsating');
    }
    return { leadId: body.leadId, language: body.language, groupId: body.groupId,
        date: body.date, time: body.time, expectedLeadUpdatedAt: body.expectedLeadUpdatedAt };
}

function parseMark(leadId, body) {
    if (!validId(leadId) || !body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some(key => key !== 'status')
        || !['present', 'absent'].includes(body.status)) throw fail('Sinov davomati noto‘g‘ri');
    return { leadId, status: body.status };
}

function createService({ pool, groups, upsertLeadWithClient, ensure = () => {} }) {
    async function listForGroup(groupId, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!['admin', 'rop', 'boshliq', 'teacher'].includes(user.role)) throw fail('Sinov darslari uchun ruxsat yo‘q', 403);
        if (!validId(groupId)) throw fail('Guruh ID noto‘g‘ri');
        await ensure();
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [group] } = await client.query('SELECT data FROM study_groups WHERE id = $1 AND deleted_at IS NULL', [groupId]);
            if (!group) throw fail('Guruh topilmadi', 404);
            if (user.role === 'teacher') {
                const ids = await groups.hrIdsForUser(client, user.id);
                if (!Array.isArray(ids) || ids.length !== 1
                    || ![group.data?.teacherId, group.data?.secondTeacherId].includes(ids[0])) {
                    throw fail('Bu guruh sizga biriktirilmagan', 403);
                }
            }
            const { rows } = await client.query(`SELECT t.lead_id,t.student_id,t.trial_date::text,t.time_start,t.attendance,
                s.name,s.phone,s.extra_data AS s_extra,l.extra_data AS l_extra,l.manager_id,l.language AS lead_language,l.updated_at AS lead_updated_at
                FROM study_trial_slots t JOIN students s ON s.id=t.student_id LEFT JOIN leads l ON l.id=t.lead_id
                WHERE t.group_id=$1 AND t.status='scheduled' ORDER BY t.trial_date,t.time_start,s.name,t.lead_id`, [groupId]);
            await client.query('COMMIT');
            const obj = v => { if (!v) return {}; if (typeof v === 'object') return v; try { return JSON.parse(v); } catch { return {}; } };
            return { groupId, data: rows.map(row => {
                const se = obj(row.s_extra); const le = obj(row.l_extra);
                return { leadId: row.lead_id, studentId: row.student_id,
                    name: row.name, phone: row.phone || '', date: row.trial_date, time: row.time_start,
                    attendance: row.attendance || null,
                    // D-G2o: toifa, menejer, ilova
                    category: TS.categoryOf(le), managerId: row.manager_id || '', language: row.lead_language || '',
                    leadUpdatedAt: row.lead_updated_at ? new Date(row.lead_updated_at).toISOString() : null,
                    appConnected: Boolean(se.appConnectedAt || se.appLastLoginAt) };
            }) };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function schedule(body, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!MUTATE_ROLES.has(user.role)) throw fail('Sinov darsini belgilashga ruxsat yo‘q', 403);
        const selection = parseSelection(body);
        const today = groups.todayTashkent();
        if (selection.date < today || selection.date > groups.shiftDate(today, 365)) {
            throw fail('Sinov kuni bugundan keyingi bir yil ichida bo‘lishi kerak');
        }
        await ensure();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const { rows: [lead] } = await client.query('SELECT * FROM leads WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [selection.leadId]);
            if (!lead || lead.language !== selection.language) throw fail('Lid topilmadi', 404);
            if (user.role === 'sales_manager') {
                const { rows: [link] } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
                if (!link?.manager_id || link.manager_id !== lead.manager_id) throw fail('Bu lid boshqa menejerga tegishli', 403);
            }
            if (['tolov-jarayonida', 'tolov-yopildi'].includes(lead.status)) {
                throw fail('Faol konversiyadagi lidni sinov darsiga qaytarib bo‘lmaydi', 409);
            }
            const { rows: [groupRow] } = await client.query(`SELECT id, data, sales_lang FROM study_groups
                WHERE id = $1 AND deleted_at IS NULL FOR UPDATE`, [selection.groupId]);
            if (!groupRow) throw fail('Guruh topilmadi', 404);
            const group = groupRow.data || {};
            if (group.archived || group.startDate && selection.date < group.startDate
                || group.endDate && selection.date > group.endDate
                || !Array.isArray(group.weekdays) || !groups.daysOn(group, selection.date).includes(groups.dateWeekday(selection.date))
                || group.timeStart !== selection.time) throw fail('Sinov kuni yoki vaqt guruh jadvaliga mos emas', 409);
            const { rows: [savedSettings] } = await client.query("SELECT data FROM json_data WHERE key = 'studySettings'");
            const settings = savedSettings?.data || {};
            const course = Array.isArray(settings.courses) ? settings.courses.find(item => item?.id === group.courseId) : null;
            if ((groupRow.sales_lang || course?.lang) !== selection.language) throw fail('Lid yo‘nalishi guruh kursiga mos emas', 409);
            const { rows: linked } = await client.query(`SELECT id, extra_data FROM students
                WHERE extra_data->'leadRef'->>'id' = $1 FOR UPDATE`, [selection.leadId]);
            if (linked.length > 1 || linked[0] && linked[0].extra_data?.leadRef?.lang !== selection.language) {
                throw fail('Bu lidga bir nechta yoki boshqa yo‘nalishdagi talaba bog‘langan', 409, 'LEAD_STUDENT_CONFLICT');
            }
            const studentId = linked[0]?.id || `s_${randomBytes(10).toString('hex')}`;
            if (linked.length) {
                const { rows: [active] } = await client.query(`SELECT
                    EXISTS(SELECT 1 FROM study_group_members WHERE student_id = $1 AND status <> 'archived') AS member,
                    EXISTS(SELECT 1 FROM study_ledger WHERE student_id = $1 AND voided_at IS NULL) AS ledger`, [studentId]);
                if (active.member || active.ledger) throw fail('Faol yoki moliyaviy tarixi bor talabani sinovga qaytarib bo‘lmaydi', 409);
            }
            const { rows: [slot] } = await client.query(`SELECT lead_id, student_id, group_id,
                trial_date::text, time_start, status FROM study_trial_slots WHERE lead_id = $1 FOR UPDATE`, [selection.leadId]);
            if (slot && slot.student_id !== studentId) throw fail('Sinov darsi boshqa talabaga bog‘langan', 409);
            const normalized = { groupId: selection.groupId, date: selection.date, time: selection.time };
            const unchanged = lead.status === 'sinov-darsida' && slot?.status === 'scheduled'
                && slot.group_id === selection.groupId && slot.trial_date === selection.date
                && slot.time_start === selection.time
                && lead.extra_data?.trialSelection?.groupId === normalized.groupId
                && lead.extra_data?.trialSelection?.date === normalized.date
                && lead.extra_data?.trialSelection?.time === normalized.time;
            if (!unchanged && new Date(lead.updated_at).getTime() !== new Date(selection.expectedLeadUpdatedAt).getTime()) {
                throw fail('Lid boshqa oynada o‘zgargan. Sahifani yangilang.', 409, 'LEAD_VERSION_CONFLICT');
            }
            if (!unchanged) {
                const room = Array.isArray(settings.rooms) ? settings.rooms.find(item => item?.id === group.roomId) : null;
                if (Number.isInteger(room?.capacity) && room.capacity > 0) {
                    const { rows: [usage] } = await client.query(`SELECT
                        (SELECT COUNT(*)::int FROM study_group_members WHERE group_id = $1 AND status = 'active')
                        + (SELECT COUNT(*)::int FROM study_trial_slots WHERE group_id = $1 AND trial_date = $2::date
                            AND status = 'scheduled' AND lead_id <> $3) AS occupied`,
                    [selection.groupId, selection.date, selection.leadId]);
                    if (usage.occupied >= room.capacity) throw fail(`Xona sig‘imi to‘ldi (${usage.occupied}/${room.capacity})`, 409, 'ROOM_FULL');
                }
                if (!linked.length) {
                    await client.query(`INSERT INTO students (id, name, phone, subject, extra_data)
                        VALUES ($1,$2,$3,$4,$5::jsonb)`, [studentId, lead.name, lead.phone || '', selection.language,
                        JSON.stringify({ leadRef: { id: selection.leadId, lang: selection.language },
                            status: 'trial', createdAt: new Date().toISOString() })]);
                }
                await client.query(`INSERT INTO study_trial_slots (lead_id, lead_lang, student_id, group_id, trial_date, time_start, status)
                    VALUES ($1,$2,$3,$4,$5::date,$6,'scheduled')
                    ON CONFLICT (lead_id) DO UPDATE SET lead_lang = EXCLUDED.lead_lang,
                        group_id = EXCLUDED.group_id, trial_date = EXCLUDED.trial_date,
                        time_start = EXCLUDED.time_start, status = 'scheduled', attendance = NULL, updated_at = now()`,
                [selection.leadId, selection.language, studentId, selection.groupId, selection.date, selection.time]);
                // Existing Russian SMS scheduler reads trialLessonAt; do not activate that
                // external channel until message delivery is explicitly reviewed.
                const trialLessonAt = selection.language === 'russian' ? {} : {
                    trialLessonAt: new Date(`${selection.date}T${selection.time}:00+05:00`).toISOString(),
                };
                await upsertLeadWithClient(client, { id: selection.leadId, updatedAt: lead.updated_at,
                    status: 'sinov-darsida', trialSelection: normalized, ...trialLessonAt }, selection.language,
                { actor: user });
                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                    VALUES ($1,$2,'trial-scheduled',$3,$4::jsonb,$5)`, [selection.groupId, studentId,
                    `Sinov darsi ${selection.date} ${selection.time} ga belgilandi`, JSON.stringify({ leadId: selection.leadId }),
                    String(user.name || user.email || user.id || '').slice(0, 120)]);
            }
            await client.query('COMMIT');
            return { studentId, leadId: selection.leadId, lifecycle: 'trial', groupId: selection.groupId,
                date: selection.date, time: selection.time, unchanged, balance: { amount: null, state: 'not-applicable' } };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function markAttendance(leadId, body, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!new Set(['admin', 'rop', 'boshliq', 'teacher']).has(user.role)) {
            throw fail('Sinov davomatiga ruxsat yo‘q', 403);
        }
        const mark = parseMark(leadId, body);
        await ensure();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            const { rows: [slot] } = await client.query(`SELECT t.lead_id, t.student_id, t.group_id,
                t.trial_date::text, t.attendance, g.data AS group_data, l.manager_id
                FROM study_trial_slots t JOIN study_groups g ON g.id = t.group_id
                JOIN leads l ON l.id = t.lead_id
                WHERE t.lead_id = $1 AND t.status = 'scheduled' AND g.deleted_at IS NULL
                  AND l.deleted_at IS NULL FOR UPDATE OF t`, [mark.leadId]);
            if (!slot) throw fail('Sinov darsi topilmadi', 404);
            if (slot.trial_date > groups.todayTashkent()) throw fail('Kelajakdagi sinov darsiga davomat qo‘yib bo‘lmaydi', 409);
            if (user.role === 'teacher') {
                const teacherIds = await groups.hrIdsForUser(client, user.id);
                if (!Array.isArray(teacherIds) || teacherIds.length !== 1
                    || ![slot.group_data?.teacherId, slot.group_data?.secondTeacherId].includes(teacherIds[0])) {
                    throw fail('Bu sinov darsi sizning guruhingizda emas', 403);
                }
            }
            const unchanged = slot.attendance === mark.status;
            if (!unchanged) {
                await client.query(`UPDATE study_trial_slots SET attendance = $2, updated_at = now()
                    WHERE lead_id = $1`, [mark.leadId, mark.status]);
                const message = mark.status === 'present'
                    ? 'Talaba sinov darsida qatnashdi, to‘lovni yopishga harakat qiling'
                    : 'Talaba sinov darsiga kelmadi, qayta aloqaga chiqing';
                await client.query(`INSERT INTO study_trial_followups
                    (lead_id, student_id, manager_id, outcome, text)
                    VALUES ($1,$2,$3,$4,$5)
                    ON CONFLICT (lead_id) DO UPDATE SET manager_id = EXCLUDED.manager_id,
                        outcome = EXCLUDED.outcome, text = EXCLUDED.text, done = FALSE, updated_at = now()`,
                [mark.leadId, slot.student_id, slot.manager_id || '', mark.status, message]);
                await client.query(`INSERT INTO study_group_events
                    (group_id, student_id, kind, text, data, actor)
                    VALUES ($1,$2,'trial-attendance',$3,$4::jsonb,$5)`, [slot.group_id, slot.student_id,
                    message, JSON.stringify({ leadId: mark.leadId, date: slot.trial_date, status: mark.status }),
                    String(user.name || user.email || user.id || '').slice(0, 120)]);
            }
            await client.query('COMMIT');
            return { leadId: mark.leadId, studentId: slot.student_id, groupId: slot.group_id,
                date: slot.trial_date, attendance: mark.status, managerTask: true, unchanged };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function followups(user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!MUTATE_ROLES.has(user.role)) throw fail('Sotuv vazifalariga ruxsat yo‘q', 403);
        await ensure();
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            let managerId = null;
            if (user.role === 'sales_manager') {
                const { rows: [link] } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
                if (!link?.manager_id) throw fail('Sotuv menejeri CRM profiliga bog‘lanmagan', 403);
                managerId = link.manager_id;
            }
            const { rows } = await client.query(`SELECT f.lead_id, f.student_id, f.outcome, f.text,
                f.updated_at, l.name AS lead_name, l.phone, l.manager_id, t.group_id, t.trial_date::text
                FROM study_trial_followups f JOIN leads l ON l.id = f.lead_id
                JOIN study_trial_slots t ON t.lead_id = f.lead_id
                WHERE f.done = FALSE AND l.deleted_at IS NULL
                  AND ($1::text IS NULL OR l.manager_id = $1)
                ORDER BY f.updated_at DESC, f.lead_id LIMIT 50`, [managerId]);
            await client.query('COMMIT');
            return { data: rows.map(row => ({ leadId: row.lead_id, studentId: row.student_id,
                outcome: row.outcome, text: row.text, leadName: row.lead_name,
                phone: row.phone || '', managerId: row.manager_id || null,
                groupId: row.group_id, trialDate: row.trial_date,
                updatedAt: row.updated_at instanceof Date ? row.updated_at.toISOString() : row.updated_at })) };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function completeFollowup(leadId, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!MUTATE_ROLES.has(user.role)) throw fail('Sotuv vazifasini yopishga ruxsat yo‘q', 403);
        if (!validId(leadId)) throw fail('Lid ID noto‘g‘ri');
        await ensure();
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const { rows: [task] } = await client.query(`SELECT f.lead_id,f.student_id,f.done,t.group_id,l.manager_id
                FROM study_trial_followups f JOIN leads l ON l.id=f.lead_id
                JOIN study_trial_slots t ON t.lead_id=f.lead_id
                WHERE f.lead_id=$1 AND l.deleted_at IS NULL FOR UPDATE OF f`, [leadId]);
            if (!task) throw fail('Sinov vazifasi topilmadi', 404);
            if (user.role === 'sales_manager') {
                const { rows: [link] } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id=$1', [user.id]);
                if (!link?.manager_id || link.manager_id !== task.manager_id) throw fail('Bu vazifa sizga biriktirilmagan', 403);
            }
            if (!task.done) {
                await client.query('UPDATE study_trial_followups SET done=TRUE,updated_at=now() WHERE lead_id=$1', [leadId]);
                await client.query(`INSERT INTO study_group_events (group_id,student_id,kind,text,data,actor)
                    VALUES ($1,$2,'trial-followup-done',$3,$4::jsonb,$5)`, [task.group_id, task.student_id,
                    'Sinov darsi bo‘yicha qayta aloqa vazifasi bajarildi', JSON.stringify({ leadId }),
                    String(user.name || user.email || user.id || '').slice(0, 120)]);
            }
            await client.query('COMMIT');
            return { leadId, done: true, unchanged: task.done };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { schedule, markAttendance, followups, listForGroup, completeFollowup };
}

module.exports = { createService, parseSelection, parseMark };
