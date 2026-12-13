'use strict';

const { scopedBalance } = require('./studentProfiles');
const { effectiveStudentAvatar } = require('./studentAvatar');
// Xodimlarning demo «o'quvchi» yozuvlari ro'yxat, son va qidiruvda ko'rinmaydi (o'chirilmaydi)
const { staffDemoSql } = require('./staffDemo');

const ALLOWED_ROLES = new Set(['admin', 'rop', 'boshliq', 'sales_manager', 'teacher']);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const CATEGORIES = ['2+6', 'kasblar', 'ilm-fan', 'naqd'];
// O'quvchi toifasi SQL'da: lid extra_data (twoSixCategory → K-Kasblar → program) yoki o'quvchining o'z program'i
const CATEGORY_SQL = `CASE WHEN l.extra_data->>'twoSixCategory' IN ('2+6', 'kasblar', 'ilm-fan', 'naqd') THEN l.extra_data->>'twoSixCategory'
    WHEN l.extra_data->>'twoSixStatus' = 'K-Kasblar' THEN 'kasblar'
    WHEN l.extra_data->>'program' = '2+6' OR s.extra_data->>'program' = '2+6' THEN '2+6' ELSE 'naqd' END`;
const SUBJECTS = ['english', 'russian', 'pmt', 'german', 'korean', 'math', 'native', 'homework', 'programming'];

function parseFilters(query = {}) {
    const allowed = ['page', 'pageSize', 'q', 'lifecycle', 'groupId', 'courseId', 'teacherId', 'managerId', 'balanceState', 'subject', 'category'];
    if (!query || typeof query !== 'object' || Object.keys(query).some(key => !allowed.includes(key))) {
        throw fail('Ro‘yxat filtri noto‘g‘ri');
    }
    if (query.page !== undefined && typeof query.page !== 'string'
        || query.pageSize !== undefined && typeof query.pageSize !== 'string') throw fail('Sahifalash noto‘g‘ri');
    const page = query.page === undefined ? 1 : Number(query.page);
    const pageSize = query.pageSize === undefined ? 20 : Number(query.pageSize);
    if (query.page !== undefined && !/^[1-9]\d{0,3}$/.test(String(query.page))
        || query.pageSize !== undefined && !/^[1-9]\d?$/.test(String(query.pageSize))
        || pageSize > 50 || !Number.isSafeInteger(page) || !Number.isSafeInteger(pageSize)) {
        throw fail('Sahifalash noto‘g‘ri');
    }
    if (query.q !== undefined && (typeof query.q !== 'string' || query.q.length > 80)) throw fail('Qidiruv noto‘g‘ri');
    const ids = {};
    for (const key of ['groupId', 'courseId', 'teacherId', 'managerId']) {
        if (query[key] !== undefined && (typeof query[key] !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(query[key]))) {
            throw fail('Ro‘yxat filtri noto‘g‘ri');
        }
        ids[key] = query[key] || null;
    }
    if (query.lifecycle !== undefined && !['trial', 'active', 'frozen', 'left', 'graduated', 'unassigned'].includes(query.lifecycle)) {
        throw fail('Talaba holati noto‘g‘ri');
    }
    if (query.balanceState !== undefined && !['debt', 'zero', 'credit', 'unknown'].includes(query.balanceState)) {
        throw fail('Balans holati noto‘g‘ri');
    }
    // Kurs (students.subject) — server/db.js LEAD_LANGUAGES
    if (query.subject !== undefined && query.subject !== '' && !SUBJECTS.includes(query.subject)) throw fail('Kurs noto‘g‘ri');
    // Toifa (2+6 / Kelajak kasblari / Ilm-fan / Naqd) — lid toifasi (js/twoSix.js categoryOf bilan bir xil)
    if (query.category !== undefined && query.category !== '' && !CATEGORIES.includes(query.category)) throw fail('Toifa noto‘g‘ri');
    return { page, pageSize, q: (query.q || '').trim(), lifecycle: query.lifecycle || null,
        balanceState: query.balanceState || null, subject: query.subject || null, category: query.category || null, ...ids };
}

function lifecycle(members, trial = null, status = '') {
    if (members.some(member => member.status === 'active')) return 'active';
    if (members.some(member => member.status === 'frozen')) return 'frozen';
    if (trial) return 'trial';
    if (status === 'graduated' && members.some(member => member.status === 'archived')) return 'graduated';
    if (members.some(member => member.status === 'archived')) return 'left';
    return 'unassigned';
}

function rosterBalance(student, members, ledger, settings, groups, today) {
    if (!members.length) return { amount: null, state: 'unknown', basis: 'no-group' };
    const groupIds = [...new Set(members.map(member => member.group_id))];
    const balances = groupIds.map(groupId => {
        const own = members.filter(member => member.group_id === groupId);
        const group = { ...own[0].group_data, id: groupId };
        return scopedBalance({ settings, courses: settings.courses, groups: [group],
            members: own.map(member => ({ id: member.id, studentId: student.id, groupId,
                status: member.status, startDate: member.start_date, endDate: member.end_date,
                data: member.data || {} })),
            ledger: ledger.filter(entry => entry.student_id === student.id && entry.group_id === groupId)
                .map(entry => ({ id: entry.id, studentId: student.id, groupId, memberId: entry.member_id,
                    kind: entry.kind, amount: Number(entry.amount), periodIndex: entry.period_index,
                    date: entry.date, voided: !!entry.voided_at })),
            legacyDebt: !!student.legacy_debt }, groups, today);
    });
    if (balances.some(balance => balance.amount === null)) return { amount: null, state: 'unknown',
        basis: 'visible-groups', issues: [...new Set(balances.flatMap(balance => balance.issues))] };
    const amount = balances.reduce((sum, balance) => sum + balance.amount, 0);
    if (!Number.isSafeInteger(amount)) return { amount: null, state: 'unknown', basis: 'visible-groups', issues: ['balance-overflow'] };
    return { amount, state: amount < 0 ? 'debt' : amount > 0 ? 'credit' : 'zero', basis: 'visible-groups' };
}

function notePreview(note) {
    if (!note) return null;
    return { id: note.id, text: String(note.text || '').slice(0, 240), author: note.actor || null,
        createdAt: note.created_at instanceof Date ? note.created_at.toISOString() : note.created_at };
}

// Eski modeldagi guruh: PMT (group_name «PMT N» yoki pmtGroup) va Ingliz tili A-guruhi (englishGroup) — study_groups'da emas
const LEGACY_GROUP_SQL = `((s.subject = 'pmt' AND (s.group_name <> '' OR s.extra_data->'pmtGroup'->>'number' IS NOT NULL))
                            OR s.extra_data->'englishGroup'->>'number' IS NOT NULL)`;
// Haqiqiy sinov: slot 'scheduled' VA lid hali sinov bosqichida — to'lov/yakuniy bosqichga o'tgan lidning
// unutilgan slot'i (eski oqimda o'quvchiga aylangan yoki rad etilgan) o'quvchini «Sinovda»da ushlab turmaydi
const TRIAL_DONE_STAGES = `('tolov-kutilyapti', 'tolov-jarayonida', 'tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar')`;
const trialLiveSql = alias => `NOT EXISTS (SELECT 1 FROM leads trial_lead WHERE trial_lead.id = ${alias}.lead_id
                                AND trial_lead.language = ${alias}.lead_lang AND trial_lead.deleted_at IS NULL
                                AND trial_lead.status IN ${TRIAL_DONE_STAGES})`;

// Ro'yxat va bo'lim sonlari (Faol/Sinovda/…) uchun umumiy FROM/WHERE ($1..$9 parametrlari bilan)
const ROSTER_FROM = `FROM students s
                LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id'
                    AND l.language = s.extra_data->'leadRef'->>'lang' AND l.deleted_at IS NULL
                LEFT JOIN sales_managers sm ON sm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
                LEFT JOIN hr_employees hm ON hm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
                LEFT JOIN LATERAL (
                    SELECT CASE WHEN bool_or(m.status = 'active') THEN 'active'
                        WHEN bool_or(m.status = 'frozen') THEN 'frozen'
                        -- Eski modeldagi guruh (PMT «PMT N» / Ingliz tili A-guruhi, study_groups'da emas) — o'qiyotgan o'quvchi:
                        -- «Sinovda» ham, «Guruhsiz» ham emas, o'z holati bo'yicha (left/graduated/frozen, aks holda faol).
                        -- Sinov yozuvidan OLDIN: lid eski oqimda o'quvchiga aylanganda study_trial_slots 'scheduled' qolib ketadi.
                        WHEN COUNT(m.student_id) = 0 AND ${LEGACY_GROUP_SQL} THEN
                            CASE COALESCE(s.extra_data->>'status', '') WHEN 'left' THEN 'left' WHEN 'graduated' THEN 'graduated'
                                WHEN 'frozen' THEN 'frozen' ELSE 'active' END
                        WHEN EXISTS (SELECT 1 FROM study_trial_slots trial
                            JOIN study_groups trial_group ON trial_group.id = trial.group_id
                            WHERE trial.student_id = s.id AND trial.status = 'scheduled'
                              AND trial_group.deleted_at IS NULL AND ${trialLiveSql('trial')}
                              AND ($2::text[] IS NULL OR trial_group.data->>'teacherId' = ANY($2::text[])
                                OR trial_group.data->>'secondTeacherId' = ANY($2::text[]))) THEN 'trial'
                        WHEN bool_or(m.status = 'archived') AND s.extra_data->>'status' = 'graduated' THEN 'graduated'
                        WHEN bool_or(m.status = 'archived') THEN 'left'
                        ELSE 'unassigned' END AS lifecycle
                    FROM study_group_members m JOIN study_groups g ON g.id = m.group_id
                    WHERE m.student_id = s.id AND g.deleted_at IS NULL
                      AND ($2::text[] IS NULL OR g.data->>'teacherId' = ANY($2::text[])
                        OR g.data->>'secondTeacherId' = ANY($2::text[]))
                ) life ON TRUE
                WHERE NOT ${staffDemoSql('s')}
                  AND ($1::text IS NULL OR COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) = $1)
                  AND ($2::text[] IS NULL OR EXISTS (
                      SELECT 1 FROM study_group_members owned
                      JOIN study_groups owned_group ON owned_group.id = owned.group_id
                      WHERE owned.student_id = s.id AND owned_group.deleted_at IS NULL
                        AND (owned_group.data->>'teacherId' = ANY($2::text[])
                          OR owned_group.data->>'secondTeacherId' = ANY($2::text[])))
                    OR EXISTS (SELECT 1 FROM study_trial_slots owned_trial
                      JOIN study_groups owned_trial_group ON owned_trial_group.id = owned_trial.group_id
                      WHERE owned_trial.student_id = s.id AND owned_trial.status = 'scheduled'
                        AND owned_trial_group.deleted_at IS NULL
                        AND (owned_trial_group.data->>'teacherId' = ANY($2::text[])
                          OR owned_trial_group.data->>'secondTeacherId' = ANY($2::text[]))))
                  AND ($3::text = '' OR strpos(lower(s.name), lower($3)) > 0
                    OR strpos(lower(s.phone), lower($3)) > 0
                    OR strpos(lower(s.id), lower($3)) > 0
                    OR strpos(lower(COALESCE(s.extra_data->>'serialCode', '')), lower($3)) > 0)
                  AND ($4::text IS NULL OR EXISTS (
                      SELECT 1 FROM study_group_members filtered JOIN study_groups filtered_group
                        ON filtered_group.id = filtered.group_id
                      WHERE filtered.student_id = s.id AND filtered_group.deleted_at IS NULL
                        AND ($2::text[] IS NULL OR filtered_group.data->>'teacherId' = ANY($2::text[])
                          OR filtered_group.data->>'secondTeacherId' = ANY($2::text[]))
                        AND ($5::text IS NULL OR filtered.group_id = $5)
                        AND ($6::text IS NULL OR filtered_group.data->>'courseId' = $6)
                        AND ($7::text IS NULL OR filtered_group.data->>'teacherId' = $7
                          OR filtered_group.data->>'secondTeacherId' = $7))
                    OR EXISTS (SELECT 1 FROM study_trial_slots filtered_trial
                      JOIN study_groups filtered_trial_group ON filtered_trial_group.id = filtered_trial.group_id
                      WHERE filtered_trial.student_id = s.id AND filtered_trial.status = 'scheduled'
                        AND filtered_trial_group.deleted_at IS NULL
                        AND ($2::text[] IS NULL OR filtered_trial_group.data->>'teacherId' = ANY($2::text[])
                          OR filtered_trial_group.data->>'secondTeacherId' = ANY($2::text[]))
                        AND ($5::text IS NULL OR filtered_trial.group_id = $5)
                        AND ($6::text IS NULL OR filtered_trial_group.data->>'courseId' = $6)
                        AND ($7::text IS NULL OR filtered_trial_group.data->>'teacherId' = $7
                          OR filtered_trial_group.data->>'secondTeacherId' = $7))
                    -- PMT kursi tanlanganda: eski modeldagi PMT o'quvchilari (guruhi group_name'da, study_groups'da emas)
                    OR ($11::boolean IS TRUE AND s.subject = 'pmt' AND s.group_name <> ''
                      AND NOT EXISTS (SELECT 1 FROM study_group_members legacy_m WHERE legacy_m.student_id = s.id)))
                  AND ($8::text IS NULL OR COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) = $8)
                  AND ($9::text IS NULL OR life.lifecycle = $9)
                  AND ($10::text IS NULL OR COALESCE(NULLIF(s.subject, ''), 'english') = $10)
                  AND ($12::text IS NULL OR (CASE WHEN $12 = '2+6' THEN (${CATEGORY_SQL}) IN ('2+6', 'kasblar', 'ilm-fan')
                    ELSE (${CATEGORY_SQL}) = $12 END))`;

// Faqat kurs (tarif) bo'yicha filtr va u PMT kursi bo'lsa — eski modeldagi PMT o'quvchilari ham kiradi
async function legacyPmtCourse(client, filters) {
    if (!filters.courseId || filters.groupId || filters.teacherId) return false;
    const { rows: [row] } = await client.query('SELECT data FROM json_data WHERE key = $1', ['studySettings']);
    const course = (Array.isArray(row?.data?.courses) ? row.data.courses : []).find(c => c && c.id === filters.courseId);
    return course?.lang === 'pmt';
}

function createService({ pool, groups }) {
    async function options(user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ALLOWED_ROLES.has(user.role)) throw fail('O‘quvchilar ro‘yxatiga ruxsat yo‘q', 403);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            let teacherIds = null, managerId = null;
            if (user.role === 'teacher') {
                teacherIds = await groups.hrIdsForUser(client, user.id);
                if (!Array.isArray(teacherIds) || teacherIds.length !== 1) throw fail('Ustoz CRM profiliga bog‘lanmagan', 403);
            }
            if (user.role === 'sales_manager') {
                const { rows: [link] } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
                if (!link?.manager_id) throw fail('Sotuv menejeri CRM profiliga bog‘lanmagan', 403);
                managerId = link.manager_id;
            }
            const { rows: [storedSettings] } = await client.query('SELECT data FROM json_data WHERE key = $1', ['studySettings']);
            const settings = typeof groups.normalizeSettings === 'function'
                ? groups.normalizeSettings(storedSettings?.data) : storedSettings?.data || {};
            const { rows: allGroups } = await client.query('SELECT id, data, sales_lang, sales_number FROM study_groups WHERE deleted_at IS NULL');
            const visibleGroups = allGroups.filter(row => !teacherIds || teacherIds.includes(row.data?.teacherId)
                || teacherIds.includes(row.data?.secondTeacherId));
            const ids = [...new Set(visibleGroups.flatMap(row => [row.data?.teacherId, row.data?.secondTeacherId]).filter(Boolean))];
            const { rows: teachers } = ids.length ? await client.query('SELECT id, name FROM hr_employees WHERE id = ANY($1::text[])', [ids]) : { rows: [] };
            const { rows: managers } = await client.query('SELECT id, name FROM sales_managers WHERE ($1::text IS NULL OR id = $1) ORDER BY name, id', [managerId]);
            await client.query('COMMIT');
            return { courses: (Array.isArray(settings.courses) ? settings.courses : [])
                .filter(course => course && typeof course === 'object' && !course.archived && typeof course.id === 'string')
                .map(course => ({ id: course.id, name: String(course.name || course.id).slice(0, 80), lang: course.lang || null })),
            groups: visibleGroups.map(row => ({ id: row.id, name: String(row.data?.name || row.id).slice(0, 80),
                courseId: row.data?.courseId || null, teacherId: row.data?.teacherId || null,
                archived: Boolean(row.data?.archived),
                salesLang: row.sales_lang || row.data?.salesLang || null,
                salesNumber: row.sales_number || row.data?.salesNumber || null,
                timeStart: row.data?.timeStart || null,
                hasTelegram: Boolean(row.data?.telegramLink),
                weekdays: Array.isArray(row.data?.weekdays) ? row.data.weekdays : [],
                startDate: row.data?.startDate || null, endDate: row.data?.endDate || null })),
            teachers: teachers.map(row => ({ id: row.id, name: row.name })),
            managers: managers.map(row => ({ id: row.id, name: row.name })) };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    async function list(user, query = {}) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ALLOWED_ROLES.has(user.role)) throw fail('O‘quvchilar ro‘yxatiga ruxsat yo‘q', 403);
        const filters = parseFilters(query);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            let managerId = null, teacherIds = null;
            if (user.role === 'sales_manager') {
                const { rows } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
                if (rows.length !== 1 || !rows[0].manager_id) throw fail('Sotuv menejeri CRM profiliga bog‘lanmagan', 403);
                managerId = rows[0].manager_id;
            }
            if (user.role === 'teacher') {
                teacherIds = await groups.hrIdsForUser(client, user.id);
                if (!Array.isArray(teacherIds) || teacherIds.length !== 1) throw fail('Ustoz CRM profiliga bog‘lanmagan', 403);
            }

            const from = ROSTER_FROM;
            const base = [managerId, teacherIds, filters.q,
                filters.groupId || filters.courseId || filters.teacherId ? 'group-filter' : null,
                filters.groupId, filters.courseId, filters.teacherId, filters.managerId, filters.lifecycle, filters.subject,
                await legacyPmtCourse(client, filters), filters.category];
            const { rows: [count] } = await client.query(`SELECT COUNT(*)::text AS total ${from}`, base);
            const totalItems = Number(count.total);
            if (!Number.isSafeInteger(totalItems)) throw fail('Ro‘yxat hajmini hisoblab bo‘lmadi', 500);
            // A derived balance cannot be filtered after ordinary SQL pagination. For now,
            // calculate the whole authorized result set or reject an overly broad scan.
            if (filters.balanceState && totalItems > 2000) throw fail('Balans filtri uchun qidiruvni toraytiring', 422);
            const { rows: students } = await client.query(`SELECT s.id, s.name, s.phone, s.subject, s.group_name,
                (s.extra_data->>'debtAmount' IS NOT NULL AND s.extra_data->>'debtAmount' NOT IN ('', '0')) AS legacy_debt,
                s.extra_data->>'serialCode' AS serial_code,
                s.extra_data->>'avatarUrl' AS avatar_url, s.extra_data->>'avatarAuto' AS avatar_auto, s.extra_data->>'gender' AS gender,
                s.extra_data->>'status' AS status,
                s.extra_data->'leadRef'->>'id' AS lead_id,
                s.extra_data->'leadRef'->>'lang' AS lead_lang,
                COALESCE(sm.name, hm.name) AS manager_name, COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', '')) AS manager_ref, ${CATEGORY_SQL} AS category, life.lifecycle ${from}
                ORDER BY s.name COLLATE "C", s.id LIMIT $13 OFFSET $14`,
            [...base, filters.balanceState ? Math.max(1, totalItems) : filters.pageSize,
                filters.balanceState ? 0 : (filters.page - 1) * filters.pageSize]);
            const ids = students.map(student => student.id);
            const { rows: memberships } = ids.length ? await client.query(`SELECT m.id, m.student_id, m.group_id, m.status,
                m.start_date::text, m.end_date::text, m.data,
                g.data AS group_data, teacher.name AS teacher_name
                FROM study_group_members m JOIN study_groups g ON g.id = m.group_id
                LEFT JOIN hr_employees teacher ON teacher.id = g.data->>'teacherId'
                WHERE m.student_id = ANY($1::text[]) AND g.deleted_at IS NULL
                  AND ($2::text[] IS NULL OR g.data->>'teacherId' = ANY($2::text[])
                    OR g.data->>'secondTeacherId' = ANY($2::text[]))
                ORDER BY m.student_id, (m.status <> 'archived') DESC, m.created_at DESC, m.id DESC`, [ids, teacherIds]) : { rows: [] };
            const { rows: trials } = ids.length ? await client.query(`SELECT t.student_id, t.group_id,
                t.trial_date::text, t.time_start, g.data AS group_data, teacher.name AS teacher_name
                FROM study_trial_slots t JOIN study_groups g ON g.id = t.group_id
                LEFT JOIN hr_employees teacher ON teacher.id = g.data->>'teacherId'
                WHERE t.student_id = ANY($1::text[]) AND t.status = 'scheduled' AND g.deleted_at IS NULL
                  AND ${trialLiveSql('t')}
                  AND ($2::text[] IS NULL OR g.data->>'teacherId' = ANY($2::text[])
                    OR g.data->>'secondTeacherId' = ANY($2::text[]))`, [ids, teacherIds]) : { rows: [] };
            const { rows: settingsRows } = ids.length
                ? await client.query('SELECT data FROM json_data WHERE key = $1', ['studySettings']) : { rows: [] };
            const rawSettings = settingsRows[0]?.data || {};
            const normalizedSettings = typeof groups.normalizeSettings === 'function'
                ? groups.normalizeSettings(rawSettings) : rawSettings;
            const settings = { billing: normalizedSettings.billing || {},
                courses: Array.isArray(normalizedSettings.courses)
                    ? normalizedSettings.courses.filter(c => c && typeof c === 'object') : [] };
            const visibleGroupIds = [...new Set([...memberships, ...trials].map(member => member.group_id))];
            const PA = await require('./paymentAttribution').attribution(client); // 2+6 to'lov atributi — samarali guruh/a'zolik
            const { rows: ledger } = visibleGroupIds.length ? await client.query(`SELECT l.id::text, l.student_id, ${PA.group()} AS group_id, ${PA.member()} AS member_id,
                l.kind, l.amount::text, l.period_index, l.date::text, l.voided_at FROM study_ledger l${PA.join()}
                WHERE l.student_id = ANY($1::text[]) AND ${PA.group()} = ANY($2::text[])`, [ids, visibleGroupIds]) : { rows: [] };
            const { rows: notes } = ids.length ? await client.query(`SELECT DISTINCT ON (student_id)
                id::text, student_id, text, actor, created_at FROM study_group_events
                WHERE student_id = ANY($1::text[])
                  AND (group_id = ANY($2::text[]) OR (NOT $3::boolean AND group_id IS NULL))
                  AND kind IN ('note', 'comment', 'profile-note')
                  AND COALESCE(data->>'hidden', 'false') <> 'true'
                  AND (NOT $3::boolean OR data->>'visibility' = 'academic')
                ORDER BY student_id, created_at DESC, id DESC`, [ids, visibleGroupIds, user.role === 'teacher']) : { rows: [] };
            const latestNotes = new Map(notes.map(note => [note.student_id, note]));
            // Kitob: Kitoblar oqimi (book_orders 'berildi') — yagona manba; eski profil belgisi UI'da qo'shimcha hisobga olinadi
            const booksGiven = await require('./books').givenSet(client, ids);
            const memberMap = new Map(ids.map(id => [id, []]));
            for (const member of memberships) memberMap.get(member.student_id)?.push(member);
            const trialMap = new Map(trials.map(trial => [trial.student_id, trial]));
            const ledgerMap = new Map(ids.map(id => [id, []]));
            for (const entry of ledger) ledgerMap.get(entry.student_id)?.push(entry);
            const today = groups.todayTashkent();
            // D-O1c: shu oy davomati (keldi / yo'q / qoldi), ilova va login belgilari
            const month = today.slice(0, 7);
            const { rows: attRows } = ids.length ? await client.query(`SELECT student_id, group_id, status FROM study_attendance
                WHERE student_id = ANY($1::text[]) AND date BETWEEN $2::date AND $3::date`, [ids, `${month}-01`, `${month}-31`]).catch(() => ({ rows: [] })) : { rows: [] };
            const { rows: exRows } = ids.length ? await client.query(`SELECT id, extra_data->>'appConnectedAt' AS app, extra_data->>'appLastLoginAt' AS app2,
                extra_data->>'login' AS login FROM students WHERE id = ANY($1::text[])`, [ids]).catch(() => ({ rows: [] })) : { rows: [] };
            const exMap = new Map(exRows.map(r => [r.id, r]));
            const attStat = (sid, gid) => { const a = attRows.filter(r => r.student_id === sid && (!gid || r.group_id === gid)); return { came: a.filter(r => ['present', 'late'].includes(r.status)).length, missed: a.filter(r => ['absent', 'excused'].includes(r.status)).length }; };
            const leftIn = gd => { try { return typeof groups.lessonDates === 'function' ? groups.lessonDates(gd, month).filter(d => d > today).length : null; } catch { return null; } };
            const data = students.map(student => {
                const own = memberMap.get(student.id) || [];
                // Eski guruhdagi (PMT) o'quvchida unutilgan sinov slot'i ko'rsatilmaydi — holat SQL'dagi bilan bir xil
                const trial = student.lifecycle === 'trial' || own.some(member => member.status !== 'archived')
                    ? trialMap.get(student.id) : null;
                return { id: student.id, name: student.name, phone: student.phone || '', subject: student.subject, groupName: student.group_name || '',
                    serialCode: student.serial_code || null,
                    avatarUrl: effectiveStudentAvatar({ avatarUrl: student.avatar_url, avatarAuto: student.avatar_auto, gender: student.gender }, student.id, student.name) || '',
                    leadRef: student.lead_id && student.lead_lang ? { id: student.lead_id, lang: student.lead_lang } : null,
                    bookGiven: booksGiven.has(student.id),
                    managerName: student.manager_name || null, managerId: student.manager_ref || null, category: student.category || 'naqd', lifecycle: student.lifecycle || lifecycle(own, trial, student.status),
                    groups: own.map(member => ({ id: member.group_id, memberId: member.id, name: member.group_data?.name || null,
                        courseId: member.group_data?.courseId || null, teacherName: member.teacher_name || null,
                        time: member.group_data?.timeStart || null, status: member.status, level: member.group_data?.level || '' }))
                        .concat(trial ? [{ id: trial.group_id, name: trial.group_data?.name || null,
                            courseId: trial.group_data?.courseId || null, teacherName: trial.teacher_name || null,
                            time: trial.time_start, status: 'trial', trialDate: trial.trial_date }] : []),
                    latestNote: notePreview(latestNotes.get(student.id)),
                    attendance: (() => { const g0 = own.find(m => m.status !== 'archived') || own[0]; const st = attStat(student.id, g0?.group_id); return { ...st, left: g0 ? leftIn(g0.group_data || {}) : null }; })(),
                    app: Boolean(exMap.get(student.id)?.app || exMap.get(student.id)?.app2), login: Boolean(exMap.get(student.id)?.login),
                    balance: trial && !own.some(member => member.status !== 'archived')
                        ? { amount: null, state: 'not-applicable', basis: 'trial' }
                        : rosterBalance(student, own, ledgerMap.get(student.id) || [], settings, groups, today) };
            });
            const selected = filters.balanceState ? data.filter(row => row.balance.state === filters.balanceState) : data;
            const selectedTotal = filters.balanceState ? selected.length : totalItems;
            const pageData = filters.balanceState
                ? selected.slice((filters.page - 1) * filters.pageSize, filters.page * filters.pageSize) : selected;
            await client.query('COMMIT');
            return { data: pageData, pagination: { page: filters.page, pageSize: filters.pageSize,
                totalItems: selectedTotal, totalPages: Math.ceil(selectedTotal / filters.pageSize) } };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    // D-O1 bo'lim tablaridagi sonlar — bitta so'rovda (avval har bo'lim uchun alohida to'liq ro'yxat so'rovi: 6 ta)
    async function counts(user, query = {}) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ALLOWED_ROLES.has(user.role)) throw fail('O‘quvchilar ro‘yxatiga ruxsat yo‘q', 403);
        const { lifecycle: _ignored, page: _p, pageSize: _s, balanceState: _b, ...rest } = query || {};
        const filters = parseFilters(rest);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            let managerId = null, teacherIds = null;
            if (user.role === 'sales_manager') {
                const { rows } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
                if (rows.length !== 1 || !rows[0].manager_id) throw fail('Sotuv menejeri CRM profiliga bog‘lanmagan', 403);
                managerId = rows[0].manager_id;
            }
            if (user.role === 'teacher') {
                teacherIds = await groups.hrIdsForUser(client, user.id);
                if (!Array.isArray(teacherIds) || teacherIds.length !== 1) throw fail('Ustoz CRM profiliga bog‘lanmagan', 403);
            }
            const legacyPmt = await legacyPmtCourse(client, filters);
            const args = sub => [managerId, teacherIds, filters.q, filters.groupId || filters.courseId || filters.teacherId ? 'group-filter' : null,
                filters.groupId, filters.courseId, filters.teacherId, filters.managerId, null, sub, legacyPmt, filters.category];
            const { rows } = await client.query(`SELECT life.lifecycle, COUNT(*)::int AS n ${ROSTER_FROM} GROUP BY life.lifecycle`, args(filters.subject));
            // Kurs dropdown sonlari: har bo'lim (lifecycle) × kurs (kurs filtrisiz)
            const { rows: bySub } = await client.query(`SELECT life.lifecycle, COALESCE(NULLIF(s.subject, ''), 'english') AS subject, COUNT(*)::int AS n
                ${ROSTER_FROM} GROUP BY 1, 2`, args(null));
            await client.query('COMMIT');
            const out = { trial: 0, active: 0, frozen: 0, left: 0, graduated: 0, unassigned: 0 };
            rows.forEach(r => { out[r.lifecycle] = r.n; });
            const subjects = {};
            bySub.forEach(r => { (subjects[r.lifecycle] ||= {})[r.subject] = r.n; });
            out.subjects = subjects;
            return out;
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { list, options, counts };
}

module.exports = { createService, parseFilters };
