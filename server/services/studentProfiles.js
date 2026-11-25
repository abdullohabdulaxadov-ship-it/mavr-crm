'use strict';
const { createHash } = require('node:crypto');
const { projectCharges } = require('./schoolFinanceProjection');
const VIEW_ROLES = ['admin', 'rop', 'boshliq', 'sales_manager', 'teacher'];
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const knownZero = value => (typeof value === 'number' && value === 0) || value === '0';
const timestamp = value => {
    if (value === null || value === undefined || value === '') return null;
    if (typeof value === 'string') {
        if (!/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value)) return null;
        const day = value.slice(0, 10), parsed = new Date(day + 'T00:00:00Z');
        if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== day) return null;
    } else if (!(value instanceof Date) && !(typeof value === 'number' && Number.isSafeInteger(value) && value > 0)) return null;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) ? date.toISOString() : null;
};

function validateQuick(studentId, query, user) {
    if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
    if (!VIEW_ROLES.includes(user.role)) throw fail('Talaba profiliga ruxsat yo‘q', 403);
    if (!validId(studentId) || !query || Object.keys(query).some(k => k !== 'groupId') || !validId(query.groupId)) {
        throw fail('Talaba yoki guruh noto‘g‘ri ko‘rsatilgan');
    }
}

function lifecycleKnown(member, billing) {
    if (!['active', 'frozen', 'archived'].includes(member.status)) return false;
    if (member.status === 'archived' && !billing.isDate(member.endDate)) return false;
    const history = member.data?.freezeHistory ?? [];
    if (!Array.isArray(history) || member.status === 'frozen' && !history.some(f => f?.from && !f.endedAt)) return false;
    return history.every(f => f && billing.isDate(f.from)
        && (!f.until || billing.isDate(f.until) && f.until >= f.from)
        && (!f.endedAt || billing.isDate(f.endedAt) && f.endedAt >= f.from));
}

function scopedBalance(snapshot, groups, today) {
    // Settings normalizers are for editing, not evidence: they default unknown
    // prices to zero/default courses. Keep the raw saved price provenance here.
    const moneyKnown = value => (typeof value === 'number' || typeof value === 'string' && /^\d+$/.test(value))
        && Number.isSafeInteger(Number(value)) && Number(value) >= 0 && Number(value) <= 100000000;
    const pricesKnown = snapshot.members.every(m => {
        const group = snapshot.groups.find(g => g.id === m.groupId);
        const course = snapshot.courses.find(c => c.id === group?.courseId);
        const discounts = m.data?.discounts ?? [];
        return course && moneyKnown(course.price) && Array.isArray(discounts)
            && discounts.every(d => d && (d.removedAt || moneyKnown(d.price) && groups.isDate(d.from)
                && (!d.until || groups.isDate(d.until) && d.until >= d.from)));
    });
    const lifecycle = snapshot.members.every(m => lifecycleKnown(m, groups));
    const windowsKnown = snapshot.groups.every(g => (!g.startDate || groups.isDate(g.startDate))
        && (!g.endDate || groups.isDate(g.endDate) && (!g.startDate || g.endDate >= g.startDate)));
    const projected = pricesKnown && lifecycle && windowsKnown ? projectCharges(snapshot, groups, today)
        : { ...snapshot, debtBasis: 'posted-ledger', warnings: [!pricesKnown && 'billing-price-unknown', !lifecycle && 'membership-lifecycle-unknown', !windowsKnown && 'billing-group-window-unknown'].filter(Boolean) };
    const issues = [...projected.warnings];
    if (!groups.isDate(snapshot.settings.billing?.startDate)) issues.push('billing-start-missing');
    const live = snapshot.ledger.filter(e => !e.voided);
    if (live.some(e => !['payment', 'charge', 'credit', 'adjust', 'debit', 'refund'].includes(e.kind)
        || !Number.isSafeInteger(e.amount))) issues.push('ledger-entry-unresolved');
    if (snapshot.members.some(m => !m.startDate)) issues.push('membership-start-missing');
    if (snapshot.legacyDebt) issues.push('legacy-balance-unallocated');
    const posted = groups.summarizeLedger(snapshot.ledger);
    const expected = groups.summarizeLedger(projected.ledger);
    const unresolved = issues.some(i => i !== 'billing-start-missing');
    const amount = !unresolved && expected.hasLedger ? expected.balance : null;
    return { amount, postedAmount: posted.hasLedger ? posted.balance : null,
        state: amount === null ? 'unknown' : amount < 0 ? 'debt' : amount > 0 ? 'credit' : 'zero',
        basis: projected.debtBasis, issues: [...new Set(issues)], asOf: today, scope: 'group',
        groupId: snapshot.groups[0].id, hasLedger: posted.hasLedger };
}

function createService({ pool, groups, notesEnabled = false, archiveEnabled = false,
    receiptsEnabled = false, cashEnabled = false }) {
    async function quick(studentId, query, user, now = new Date()) {
        validateQuick(studentId, query, user);
        const client = await pool.connect();
        try {
            await client.query('BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
            await client.query("SET LOCAL statement_timeout = '10s'");
            const hrIds = user.role === 'teacher' ? await groups.hrIdsForUser(client, user.id) : null;
            if (user.role === 'teacher' && (!Array.isArray(hrIds) || hrIds.length !== 1)) throw fail('Guruh sizga biriktirilmagan', 403);
            const { rows: members } = await client.query(`SELECT m.id, m.group_id, m.student_id, m.status,
                m.start_date::text, m.end_date::text, m.data, m.created_at, g.data AS group_data
                FROM study_group_members m JOIN study_groups g ON g.id = m.group_id
                WHERE m.student_id = $1 AND m.group_id = $2 AND g.deleted_at IS NULL
                  AND ($3::text[] IS NULL OR g.data->>'teacherId' = ANY($3::text[])
                    OR g.data->>'secondTeacherId' = ANY($3::text[]))
                ORDER BY (m.status <> 'archived') DESC, m.created_at DESC, m.id DESC`, [studentId, query.groupId, hrIds]);
            const { rows: [trial] } = !members.length ? await client.query(`SELECT t.trial_date::text, t.attendance
                FROM study_trial_slots t JOIN study_groups g ON g.id = t.group_id
                WHERE t.student_id = $1 AND t.group_id = $2 AND t.status = 'scheduled' AND g.deleted_at IS NULL
                  AND ($3::text[] IS NULL OR g.data->>'teacherId' = ANY($3::text[])
                    OR g.data->>'secondTeacherId' = ANY($3::text[]))`, [studentId, query.groupId, hrIds]) : { rows: [] };
            if (!members.length && !trial) throw fail('Talaba bu guruhda topilmadi', user.role === 'teacher' ? 403 : 404);
            const { rows: [student] } = await client.query('SELECT id, name, phone, extra_data FROM students WHERE id = $1', [studentId]);
            if (!student) throw fail('Talaba topilmadi', 404);
            if (user.role === 'sales_manager') {
                const { rows: [owned] } = await client.query(`SELECT 1 FROM leads l
                    JOIN user_sales_manager_links link ON link.manager_id = l.manager_id AND link.user_id = $2
                    WHERE l.id = $1 AND l.language = $3 AND l.deleted_at IS NULL LIMIT 1`,
                [student.extra_data?.leadRef?.id || '', user.id, student.extra_data?.leadRef?.lang || '']);
                if (!owned) throw fail('Talaba sizga biriktirilmagan', 403);
            }
            const { rows: settingsRows } = await client.query('SELECT data FROM json_data WHERE key = $1', ['studySettings']);
            const rawSettings = settingsRows[0]?.data || {};
            const settings = { billing: rawSettings.billing || {}, courses: Array.isArray(rawSettings.courses) ? rawSettings.courses.filter(c => c && typeof c === 'object') : [] };
            const { rows: entries } = await client.query(`SELECT id::text, student_id, group_id, member_id, kind, amount::text,
                period_index, date::text, voided_at FROM study_ledger WHERE student_id = $1 AND group_id = $2`, [studentId, query.groupId]);
            const snapshot = { settings, courses: settings.courses, groups: members.length ? [{ ...members[0].group_data, id: query.groupId }] : [],
                members: members.map(m => ({ id: m.id, studentId, groupId: m.group_id, status: m.status,
                    startDate: m.start_date, endDate: m.end_date, data: m.data || {} })),
                ledger: entries.map(e => ({ id: e.id, studentId, groupId: e.group_id, memberId: e.member_id,
                    kind: e.kind, amount: Number(e.amount), periodIndex: e.period_index, date: e.date, voided: !!e.voided_at })),
                legacyDebt: student.extra_data?.debtAmount != null && !knownZero(student.extra_data.debtAmount) };
            const { rows: [note] } = await client.query(`SELECT id::text, text, actor, created_at FROM study_group_events
                WHERE student_id = $1 AND (group_id = $2 OR (NOT $3::boolean AND group_id IS NULL))
                  AND kind IN ('note', 'comment', 'profile-note')
                  AND data->>'pinned' = 'true' AND COALESCE(data->>'hidden', 'false') <> 'true'
                  AND (NOT $3::boolean OR data->>'visibility' = 'academic')
                ORDER BY created_at DESC, id DESC LIMIT 1`, [studentId, query.groupId, user.role === 'teacher']);
            const member = members[0], today = groups.todayTashkent(now);
            const result = { student: { id: student.id, name: student.name, phone: student.phone || '',
                createdAt: timestamp(student.extra_data?.createdAt) },
                membership: { id: member?.id || null, groupId: query.groupId, status: member?.status || 'trial',
                    startDate: member?.start_date || trial?.trial_date || null, activatedAt: timestamp(member?.data?.activatedAt),
                    trialAttendance: trial?.attendance || null },
                balance: trial ? { amount: null, state: 'not-applicable', basis: 'trial', issues: [] }
                    : scopedBalance(snapshot, groups, today),
                pinnedNote: note ? { id: note.id, text: note.text, author: note.actor || null, createdAt: timestamp(note.created_at) } : null,
                permissions: { canOpenProfile: true, canManage: ['admin', 'rop', 'boshliq'].includes(user.role) } };
            result.revision = createHash('sha256').update(JSON.stringify(result)).digest('hex');
            await client.query('COMMIT');
            return result;
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            throw err;
        } finally { client.release(); }
    }
    return { quick, profile: require('./studentProfileSnapshot').createReader({ pool, groups, scopedBalance, timestamp, validateQuick, lifecycleKnown, notesEnabled, archiveEnabled, receiptsEnabled, cashEnabled }) };
}
module.exports = { createService, validateQuick, scopedBalance };
