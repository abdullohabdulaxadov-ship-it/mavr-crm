'use strict';
const { createHash } = require('node:crypto');
const error = (message, status = 400) => Object.assign(new Error(message), { status });
const { effectiveStudentAvatar } = require('./studentAvatar');

function attendanceSummary(group, members, marks, month, today, billing, lifecycleKnown, now = new Date()) {
    const counts = { present: 0, late: 0, absent: 0, excused: 0, unmarked: 0 };
    const unknown = () => ({ basis: 'unknown', month, counts, denominator: 0, percentage: null, future: 0, lessons: [] });
    const valid = Array.isArray(group.weekdays) && group.weekdays.length && group.weekdays.every(d => Number.isInteger(d) && d >= 1 && d <= 7)
        && billing.isDate(group.startDate) && (!group.endDate || billing.isDate(group.endDate) && group.endDate >= group.startDate)
        && members.every(m => billing.isDate(m.startDate) && lifecycleKnown(m, billing));
    if (!valid) return unknown();
    if (today.startsWith(month) && (billing.isLessonDate ? billing.isLessonDate(group, today) : group.weekdays.includes(billing.dateWeekday(today))) && !billing.isTime(group.timeStart)) return unknown();
    const clock = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now);
    const marked = new Map(marks.map(m => [m.date, m.status]));
    const lessons = billing.lessonDates(group, month).filter(date => members.some(m => billing.memberCoversDate(m, date) && !billing.isFrozenOn(m, date)))
        .map(date => ({ date, status: date > today || date === today && group.timeStart > clock ? 'future' : Object.hasOwn(counts, marked.get(date)) ? marked.get(date) : 'unmarked' }));
    for (const lesson of lessons) if (lesson.status !== 'future') counts[lesson.status]++;
    const denominator = Object.values(counts).reduce((sum, n) => sum + n, 0);
    return { basis: 'scheduled-past-lessons', month, counts, denominator,
        percentage: denominator ? Math.round((counts.present + counts.late) / denominator * 100) : null,
        future: lessons.filter(l => l.status === 'future').length, lessons };
}

function createReader({ pool, groups, scopedBalance, timestamp, validateQuick, lifecycleKnown,
    notesEnabled = false, archiveEnabled = false, receiptsEnabled = false, cashEnabled = false }) {
    return async function profile(studentId, query, user, now = new Date()) {
        validateQuick(studentId, { groupId: studentId }, user);
        if (!query || Object.keys(query).some(k => k !== 'month') || query.month !== undefined && typeof query.month !== 'string') throw error('Profil filtri noto‘g‘ri');
        const today = groups.todayTashkent(now), month = query.month || today.slice(0, 7);
        if (month.startsWith('0000-')) throw error('Oy noto‘g‘ri ko‘rsatilgan');
        const bounds = groups.monthBounds(month);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const hrIds = user.role === 'teacher' ? await groups.hrIdsForUser(client, user.id) : null;
            if (user.role === 'teacher' && (!Array.isArray(hrIds) || hrIds.length !== 1)) throw error('Guruh sizga biriktirilmagan', 403);
            const { rows: rows } = await client.query(`SELECT m.id,m.group_id,m.student_id,m.status,m.start_date::text,m.end_date::text,m.data,m.created_at,m.updated_at,
                g.data AS group_data FROM study_group_members m JOIN study_groups g ON g.id=m.group_id
                WHERE m.student_id=$1 AND g.deleted_at IS NULL AND ($2::text[] IS NULL
                    OR g.data->>'teacherId'=ANY($2::text[]) OR g.data->>'secondTeacherId'=ANY($2::text[]))
                ORDER BY m.group_id, (m.status <> 'archived') DESC, m.created_at DESC, m.id DESC`, [studentId, hrIds]);
            const { rows: [student] } = await client.query('SELECT id,name,phone,extra_data FROM students WHERE id=$1', [studentId]);
            if (!student) throw error('Talaba topilmadi', 404);
            if (user.role === 'sales_manager') {
                const { rows: [owned] } = await client.query(`SELECT 1 FROM leads l
                    JOIN user_sales_manager_links link ON link.manager_id=l.manager_id AND link.user_id=$2
                    WHERE l.id=$1 AND l.language=$3 AND l.deleted_at IS NULL LIMIT 1`,
                [student.extra_data?.leadRef?.id || '', user.id, student.extra_data?.leadRef?.lang || '']);
                if (!owned) throw error('Talaba sizga biriktirilmagan', 403);
            }
            const { rows: trialRows } = await client.query(`SELECT t.group_id,t.trial_date::text,t.time_start,t.attendance,
                g.data AS group_data FROM study_trial_slots t JOIN study_groups g ON g.id=t.group_id
                WHERE t.student_id=$1 AND t.status='scheduled' AND g.deleted_at IS NULL
                  AND ($2::text[] IS NULL OR g.data->>'teacherId'=ANY($2::text[])
                    OR g.data->>'secondTeacherId'=ANY($2::text[]))`, [studentId, hrIds]);
            if (!rows.length && !trialRows.length && user.role === 'teacher') throw error('Talaba sizning guruhingizda emas', 403);
            const { rows: [cashMarker] } = cashEnabled
                ? await client.query("SELECT data FROM json_data WHERE key='task9Cash'") : { rows: [] };
            const cashReady = cashEnabled && cashMarker?.data?.enabled === true;
            const { rows: [saved] } = await client.query("SELECT data FROM json_data WHERE key='studySettings'");
            const settings = { billing: saved?.data?.billing || {}, courses: Array.isArray(saved?.data?.courses) ? saved.data.courses.filter(c => c && typeof c === 'object') : [] };
            const groupMap = new Map(rows.map(m => [m.group_id, { ...m.group_data, id: m.group_id }]));
            const ids = [...groupMap.keys()], teacherIds = [...new Set([...groupMap.values(), ...trialRows.map(t => t.group_data)].flatMap(g => [g.teacherId, g.secondTeacherId]).filter(Boolean))];
            const { rows: teachers } = await client.query('SELECT id,name FROM hr_employees WHERE id=ANY($1::text[])', [teacherIds]);
            const names = new Map(teachers.map(t => [t.id, t.name]));
            const PA = await require('./paymentAttribution').attribution(client); // 2+6 to'lov atributi — samarali guruh/a'zolik
            const { rows: ledger } = await client.query(`SELECT l.id::text,l.student_id,${PA.group()} AS group_id,${PA.member()} AS member_id,l.kind,l.amount::text,l.period_index,l.date::text,l.voided_at
                FROM study_ledger l${PA.join()} WHERE l.student_id=$1 AND ${PA.group()}=ANY($2::text[])`, [studentId, ids]);
            const { rows: marks } = await client.query(`SELECT group_id,date::text,status FROM study_attendance
                WHERE student_id=$1 AND group_id=ANY($2::text[]) AND date BETWEEN $3::date AND $4::date`, [studentId, ids, bounds.start, bounds.end]);
            const { rows: [note] } = await client.query(`SELECT id::text,text,actor,created_at FROM study_group_events
                WHERE student_id=$1 AND (group_id=ANY($2::text[]) OR (NOT $3::boolean AND group_id IS NULL))
                  AND kind IN ('note','comment','profile-note') AND data->>'pinned'='true' AND COALESCE(data->>'hidden','false')<>'true'
                  AND (NOT $3::boolean OR data->>'visibility'='academic') ORDER BY created_at DESC,id DESC LIMIT 1`, [studentId, ids, user.role === 'teacher']);
            const visible = [...groupMap.values()].map(group => {
                const members = rows.filter(m => m.group_id === group.id).map(m => ({ id: m.id, groupId: m.group_id, studentId,
                    status: m.status, startDate: m.start_date, endDate: m.end_date, updated_at: m.updated_at, data: m.data || {} }));
                const entries = ledger.filter(e => e.group_id === group.id).map(e => ({ id: e.id, studentId, groupId: e.group_id,
                    memberId: e.member_id, kind: e.kind, amount: Number(e.amount), periodIndex: e.period_index, date: e.date, voided: !!e.voided_at }));
                const balance = scopedBalance({ settings, courses: settings.courses, groups: [group], members, ledger: entries,
                    legacyDebt: student.extra_data?.debtAmount != null && ![0, '0'].includes(student.extra_data.debtAmount) }, groups, today);
                const course = settings.courses.find(c => c.id === group.courseId);
                return { id: group.id, name: group.name || null, course: course?.name || null, teacher: names.get(group.teacherId) || null,
                    secondTeacher: names.get(group.secondTeacherId) || null, weekdays: Array.isArray(group.weekdays) ? group.weekdays : [],
                    time: groups.isTime(group.timeStart) ? group.timeStart : null, duration: Number(group.duration) || 90, startDate: groups.isDate(group.startDate) ? group.startDate : null,
                    endDate: groups.isDate(group.endDate) ? group.endDate : null,
                    price: !course || balance.issues.includes('billing-price-unknown') ? null : groups.effectivePrice(members[0], course.price, today),
                    memberships: members.map(m => ({ id: m.id, status: m.status, startDate: m.startDate || null, endDate: m.endDate || null,
                        activatedAt: timestamp(m.data.activatedAt),revision:timestamp(m.updated_at) })), balance,
                    attendance: attendanceSummary(group, members, marks.filter(a => a.group_id === group.id), month, today, groups, lifecycleKnown, now) };
            });
            const amount = visible.length && visible.every(g => g.balance.amount !== null) ? visible.reduce((sum, g) => sum + g.balance.amount, 0) : null;
            const trials = trialRows.map(t => ({ groupId: t.group_id, groupName: t.group_data?.name || null,
                course: settings.courses.find(c => c.id === t.group_data?.courseId)?.name || null,
                teacher: names.get(t.group_data?.teacherId) || null, date: t.trial_date,
                time: t.time_start, attendance: t.attendance || null }));
            // Student App login maydonlari faqat loginni boshqara oladiganlarga (PUT/GET app-login bilan bir xil qaror)
            const canAppLogin = await require('./studentAppLogin').canManageRow(client, pool, user, student);
            const result = { student: { id: student.id, name: student.name, phone: student.phone || '', createdAt: timestamp(student.extra_data?.createdAt),
                avatarUrl: effectiveStudentAvatar(student.extra_data, student.id, student.name), parents: Array.isArray(student.extra_data?.parents) ? student.extra_data.parents.slice(0, 6) : [], phone2: String(student.extra_data?.phone2 || ''), address: String(student.extra_data?.address || ''), parentPhone: String(student.extra_data?.parentPhone || '') }, month, today, groups: visible, trials,
                // Student App holati bazadan (lokal kesh eskirgan bo'lsa ham profil darhol to'g'ri: «Login berildi ✓», «Ulangan · sana · qurilma»).
                // Parol/hash yo'q — faqat login va belgilar (CRM holatida ham shu ko'rinadi).
                app: !canAppLogin ? null : { login: String(student.extra_data?.login || ''), hasAppPassword: !!student.extra_data?.passwordHash,
                    appConnectedAt: student.extra_data?.appConnectedAt || null, appLastLoginAt: student.extra_data?.appLastLoginAt || null,
                    appDevice: String(student.extra_data?.appDevice || ''), appLoginNotice: student.extra_data?.appLoginNotice?.text ? { text: String(student.extra_data.appLoginNotice.text) } : null },
                // 2+6 faollashish sanasi (yagona manba: extra_data.twoSixActivatedAt); admin tahrirlaydi
                twoSix: require('./twoSixActivation').is26(student.extra_data, rows.map(m => m.data)) ? (() => {
                    const lg = Array.isArray(student.extra_data?.twoSixActivationLog) ? student.extra_data.twoSixActivationLog : [];
                    const last = lg[lg.length - 1];
                    return { activatedAt: require('./twoSixActivation').activatedAt(student.extra_data) || null, canEdit: user.role === 'admin',
                        by: last ? String(last.byName || '') : null, at: last ? String(last.at || '') : null, via: last ? String(last.via || '') : null };
                })() : null,
                balance: visible.length === 0 && trials.length
                    ? { amount: null, state: 'not-applicable', basis: 'trial', scope: 'visible-groups' }
                    : { amount: Number.isSafeInteger(amount) ? amount : null, scope: 'visible-groups' },
                pinnedNote: note ? { id: note.id, text: note.text, author: note.actor || null, createdAt: timestamp(note.created_at) } : null,
                permissions: { canManage: ['admin', 'rop', 'boshliq'].includes(user.role), canAppLogin,
                    canTakePayment: cashReady && ['admin', 'rop', 'boshliq'].includes(user.role),
                    canManualDebit: cashReady && ['admin', 'rop', 'boshliq'].includes(user.role),
                    canRequestRefund: cashReady && ['admin', 'rop', 'boshliq'].includes(user.role),
                    canViewReceipts: cashReady && receiptsEnabled && ['admin', 'rop', 'boshliq'].includes(user.role),
                    canWriteNotes: notesEnabled && (['admin', 'rop', 'boshliq'].includes(user.role) || user.role === 'teacher' && (visible.length > 0 || trials.length > 0)),
                    canArchive: archiveEnabled && ['admin', 'rop', 'boshliq'].includes(user.role)
                        && visible.some(g=>g.memberships.some(m=>m.status!=='archived'&&m.revision)),
                    readOnly: !cashReady } };
            result.revision = createHash('sha256').update(JSON.stringify(result)).digest('hex');
            await client.query('COMMIT');
            return result;
        } catch (err) { await client.query('ROLLBACK').catch(() => {}); throw err; }
        finally { client.release(); }
    };
}
module.exports = { createReader, attendanceSummary };
