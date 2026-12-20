'use strict';
// Lidlar V2: bosqich ustuni (leads.stage), doska (Kanban) sahifalash, voronka, Bekor sabablari,
// ROP jamoalari va rolga qarab ko'rinish doirasi. Og'ir hisob shu yerda — SQL'da.
const STAGES = require('../../js/leadStagesV2');
const ROLE_MENU = require('../../js/roleMenu');

// ── Migratsiya (idempotent) ─────────────────────────────────────────────────
// leads.status ESKI qiymatlari o'zgartirilmaydi. stage va cancel_reason trigger orqali
// har INSERT/UPDATE'da (qaysi yo'ldan bo'lmasin: webhook, import, eski CRM) hisoblanadi.
function stageCaseSql(statusExpr, extraExpr) {
    const groups = {};
    for (const [status, stage] of Object.entries(STAGES.STATUS_TO_STAGE)) (groups[stage] ||= []).push(status);
    const lit = s => `'${String(s).replace(/'/g, "''")}'`;
    const whens = Object.entries(groups)
        .map(([stage, list]) => `WHEN ${statusExpr} IN (${list.map(lit).join(',')}) THEN ${lit(stage)}`)
        .join(' ');
    return `CASE WHEN COALESCE(${extraExpr}->>'activeStudentId','') <> '' THEN 'aylandi' ${whens} ELSE 'yangi' END`;
}

function reasonSql(statusExpr, extraExpr) {
    const keys = ['cancelReason', 'failedSaleReason', 'failedReason', 'muvaffaqiyatsizReason', 'sifatsizReason', 'unqualifiedReason', 'lowQualityReason'];
    const parts = keys.map(k => `NULLIF(BTRIM(CASE WHEN jsonb_typeof(${extraExpr}->'${k}') = 'object' THEN COALESCE(${extraExpr}->'${k}'->>'label', ${extraExpr}->'${k}'->>'reason') ELSE ${extraExpr}->>'${k}' END), '')`);
    return `COALESCE(${parts.join(', ')}, CASE WHEN ${statusExpr} = 'sifatsiz-lidlar' THEN '${STAGES.QUALITY_REASON}' END, '')`;
}

async function migrate(pool) {
    await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS stage TEXT`);
    await pool.query(`ALTER TABLE leads ADD COLUMN IF NOT EXISTS cancel_reason TEXT DEFAULT ''`);
    await pool.query(`
        CREATE OR REPLACE FUNCTION mavr_lead_stage_sync() RETURNS trigger AS $$
        DECLARE ex JSONB := COALESCE(NEW.extra_data, '{}'::jsonb);
        BEGIN
            NEW.stage := ${stageCaseSql('NEW.status', 'ex')};
            NEW.cancel_reason := CASE WHEN NEW.stage = 'bekor' THEN ${reasonSql('NEW.status', 'ex')} ELSE '' END;
            RETURN NEW;
        END $$ LANGUAGE plpgsql`);
    await pool.query(`DROP TRIGGER IF EXISTS leads_stage_sync ON leads`);
    await pool.query(`CREATE TRIGGER leads_stage_sync BEFORE INSERT OR UPDATE ON leads FOR EACH ROW EXECUTE FUNCTION mavr_lead_stage_sync()`);
    // Eski yozuvlar: faqat stage hali yo'q qatorlar (updated_at o'zgarmaydi — versiya nazorati buzilmaydi)
    await pool.query(`ALTER TABLE leads DISABLE TRIGGER leads_stage_sync`);
    try {
        const ex = `COALESCE(extra_data, '{}'::jsonb)`;
        const r = await pool.query(`UPDATE leads SET stage = ${stageCaseSql('status', ex)},
            cancel_reason = CASE WHEN ${stageCaseSql('status', ex)} = 'bekor' THEN ${reasonSql('status', ex)} ELSE '' END
            WHERE stage IS NULL`);
        if (r.rowCount) console.log(`[DB] Lidlar V2 migratsiyasi: ${r.rowCount} ta lid yangi bosqichga map qilindi (status saqlandi)`);
    } finally {
        await pool.query(`ALTER TABLE leads ENABLE TRIGGER leads_stage_sync`);
    }
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_v2_board_idx ON leads (language, stage, created_at DESC) WHERE deleted_at IS NULL`);
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_v2_manager_idx ON leads (manager_id) WHERE deleted_at IS NULL`);
    // Inkremental sinxron (GET /api/leads?sync=1&since=...) — kursor bo'yicha tez
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_updated_sync_idx ON leads (updated_at, id)`);
    // Lid ↔ o'quvchi telefon bo'yicha bog'lanishi (voronka): oxirgi 9 raqam. Idempotent.
    await pool.query(`CREATE OR REPLACE FUNCTION mavr_phone9(p TEXT) RETURNS TEXT AS $$
        SELECT right(regexp_replace(COALESCE(p, ''), '\\D', '', 'g'), 9) $$ LANGUAGE sql IMMUTABLE`);
    await pool.query(`CREATE INDEX IF NOT EXISTS students_phone9_idx ON students (mavr_phone9(phone))`);
    await pool.query(`CREATE INDEX IF NOT EXISTS leads_phone9_idx ON leads (mavr_phone9(phone)) WHERE deleted_at IS NULL`);
}

// Lid o'quvchiga aylangan: bosqichi «aylandi», o'quvchi kartasi lidga bog'langan (leadRef) yoki
// lid telefoni bo'yicha o'quvchi kartasi topilgan (oxirgi 9 raqam; eski CRM'da qo'lda ochilgan kartalar)
const TARGET_KIND_SQL = `(leads.lead_type = 'target' OR (COALESCE(leads.lead_type, '') <> 'promo' AND lower(COALESCE(leads.source, '')) ~ '(target|reklama|ads)'))`;
const LINKED_SQL = `(leads.stage = 'aylandi'
    OR EXISTS (SELECT 1 FROM students s WHERE s.extra_data->'leadRef'->>'id' = leads.id)
    OR (length(mavr_phone9(leads.phone)) = 9 AND EXISTS (SELECT 1 FROM students s WHERE mavr_phone9(s.phone) = mavr_phone9(leads.phone))))`;

// ── Sozlamalar (json_data) ──────────────────────────────────────────────────
async function getJson(pool, key, fallback) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0] ? rows[0].data : fallback;
}
async function setJson(pool, key, data) {
    await pool.query(`INSERT INTO json_data (key, data) VALUES ($1, $2)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [key, JSON.stringify(data)]);
}

async function getCancelReasons(pool) {
    const list = await getJson(pool, 'leadCancelReasons', null);
    const clean = Array.isArray(list) ? list.map(s => String(s || '').trim()).filter(Boolean) : [];
    const out = clean.length ? clean : [...STAGES.DEFAULT_CANCEL_REASONS];
    if (!out.includes(STAGES.QUALITY_REASON)) out.unshift(STAGES.QUALITY_REASON);
    return out;
}
async function setCancelReasons(pool, list) {
    const clean = [...new Set((Array.isArray(list) ? list : []).map(s => String(s || '').trim().slice(0, 80)).filter(Boolean))];
    if (!clean.length) throw Object.assign(new Error("Kamida bitta sabab bo'lishi kerak"), { status: 400 });
    if (!clean.includes(STAGES.QUALITY_REASON)) clean.unshift(STAGES.QUALITY_REASON);
    await setJson(pool, 'leadCancelReasons', clean);
    return clean;
}

// ROP jamoalari: { [ropHrEmployeeId]: [salesManagerHrEmployeeId, ...] }
async function getTeams(pool) {
    const t = await getJson(pool, 'salesTeams', {});
    return t && typeof t === 'object' && !Array.isArray(t) ? t : {};
}
async function setTeams(pool, teams) {
    const clean = {};
    const used = new Set();
    for (const [rop, list] of Object.entries(teams || {})) {
        const ids = [...new Set((Array.isArray(list) ? list : []).map(String).filter(Boolean))];
        for (const id of ids) {
            if (used.has(id)) throw Object.assign(new Error("Bitta menejer faqat bitta ROP jamoasida bo'ladi"), { status: 400 });
            used.add(id);
        }
        if (String(rop)) clean[String(rop)] = ids;
    }
    await setJson(pool, 'salesTeams', clean);
    return clean;
}

// ── Ko'rish doirasi ─────────────────────────────────────────────────────────
// { all: true } | { managerIds: [...], includeUnassigned } | { none: true }
async function scopeFor(pool, user) {
    const key = ROLE_MENU.roleKeyOf(user);
    const view = ROLE_MENU.can(key, 'leads.view');
    if (!view) return { none: true, key };
    if (view === true) return { all: true, key };
    if (view === 'ozi') {
        const { rows } = await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [String(user.id)]);
        return rows[0] ? { managerIds: [rows[0].manager_id], key } : { none: true, key };
    }
    if (view === 'jamoa') {
        const teams = await getTeams(pool);
        // Jamoalar hali sozlanmagan — eski xatti-harakat (ROP hammasini ko'radi). Sozlangach — faqat o'z jamoasi.
        if (!Object.keys(teams).length) return { all: true, key, teamsUnconfigured: true };
        const { rows } = await pool.query(
            `SELECT id FROM hr_employees WHERE login <> '' AND LOWER(login) = LOWER($1) LIMIT 1`, [String(user.email || '')]);
        const ropId = rows[0]?.id;
        const ids = ropId && Array.isArray(teams[ropId]) ? teams[ropId] : [];
        // So'rovnoma lidlari (biriktirilmagan): faqat tegishli jamoa ROP'i ko'radi — west: texnikumlar + 50-maktab, south: qolgan maktablar
        let surveyTeam = '';
        try { const sv = require('./surveyLeads'); if (ropId) { if (ropId === await sv.ropIdOf('west')) surveyTeam = 'west'; else if (ropId === await sv.ropIdOf('south')) surveyTeam = 'south'; } } catch { /* yo'q */ }
        return { managerIds: ids, includeUnassigned: true, key, ropId: ropId || null, surveyTeam };
    }
    return { none: true, key };
}

function leadInScope(scope, lead) {
    if (!scope || scope.none) return false;
    if (scope.all) return true;
    const m = String(lead?.managerId ?? lead?.manager_id ?? '');
    if (!m) return Boolean(scope.includeUnassigned) && (String(lead?.source || '') !== "So'rovnoma" || String(lead?.surveyTeam || '') === String(scope.surveyTeam || '-'));
    return scope.managerIds.includes(m);
}

function scopeWhere(scope, params) {
    if (scope.all) return 'TRUE';
    if (scope.none) return 'FALSE';
    params.push(scope.managerIds);
    const p = `$${params.length}`;
    return scope.includeUnassigned ? `(manager_id = ANY(${p}) OR (COALESCE(manager_id,'') = '' AND ${surveyTeamSql(scope, params)}))` : `manager_id = ANY(${p})`;
}
// Biriktirilmagan so'rovnoma lidlari faqat o'z jamoasi ROP'iga
function surveyTeamSql(scope, params) {
    params.push(String(scope.surveyTeam || '-'));
    return `(COALESCE(source,'') <> 'So''rovnoma' OR COALESCE(extra_data->>'surveyTeam','') = $${params.length})`;
}

// ── Doska ───────────────────────────────────────────────────────────────────
// Kurslar — server/db.js LEAD_LANGUAGES bilan bir xil (PMT ham dropdown'da)
const COURSE_IDS = new Set(STAGES.COURSES.map(c => c.id).filter(Boolean));

// Status ustuni (eski CRM bosqichi) — SQL ifoda. Faqat o'zimizning konstantalar (literal), foydalanuvchi qiymati emas.
function statusColumnSql(course) {
    const lit = v => `'${String(v).replace(/'/g, "''")}'`;
    const flow = STAGES.statusFlow(course).map(lit).join(',');
    const alias = STAGES.NEW_ALIASES.map(lit).join(',');
    return `(CASE WHEN COALESCE(status,'') IN (${flow}) THEN status WHEN COALESCE(status,'') IN (${alias}) THEN 'yangi-lidlar' ELSE ${lit(STAGES.OTHER_COLUMN)} END)`;
}

function buildFilters(query, scope) {
    const params = [];
    const where = ['deleted_at IS NULL', scopeWhere(scope, params)];
    const course = String(query.course ?? STAGES.DEFAULT_COURSE);
    if (course && COURSE_IDS.has(course)) { params.push(course); where.push(`language = $${params.length}`); }
    const qtext = String(query.q || '').trim().slice(0, 80);
    if (qtext) {
        const digits = qtext.replace(/\D/g, '');
        params.push('%' + qtext.replace(/[%_\\]/g, m => '\\' + m) + '%');
        const nameCond = `name ILIKE $${params.length}`;
        if (digits.length >= 3) {
            params.push('%' + digits + '%');
            where.push(`(${nameCond} OR regexp_replace(phone, '\\D', '', 'g') LIKE $${params.length})`);
        } else where.push(nameCond);
    }
    const list = v => String(v || '').split(',').map(s => s.trim()).filter(Boolean).slice(0, 50);
    const managers = list(query.manager);
    if (managers.length) {
        const real = managers.filter(m => m !== '-');
        const conds = [];
        if (real.length) { params.push(real); conds.push(`manager_id = ANY($${params.length})`); }
        if (managers.includes('-')) conds.push(`COALESCE(manager_id,'') = ''`);
        where.push(`(${conds.join(' OR ')})`);
    }
    const sources = list(query.source);
    if (sources.length) { params.push(sources); where.push(`source = ANY($${params.length})`); }
    const types = list(query.type);
    if (types.length) { params.push(types); where.push(`lead_type = ANY($${params.length})`); }
    // Marketing: «target» turidagi lidlar (eski getLeadKind bilan bir xil: lead_type='target' yoki manba matnida target/reklama/ads, promo emas)
    if (query.kind === 'target') where.push(TARGET_KIND_SQL);
    const reasons = list(query.reason);
    if (reasons.length) { params.push(reasons); where.push(`cancel_reason = ANY($${params.length})`); }
    const isDate = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
    if (query.basis === 'assigned') {
        // «Biriktirilgan kun» — menejerga biriktirilgan sana (bo'lmasa CRM'ga tushgan kun)
        // managerAssignedAt — JS toISOString() (UTC, «Z»): kun Toshkent bo'yicha olinadi (sessiya TZ = Asia/Tashkent, server/db.js);
        // vaqt zonasi ko'rsatilmagan / faqat sana bo'lgan eski qiymatlar — avvalgidek birinchi 10 belgi
        const a = `COALESCE(NULLIF(extra_data->>'managerAssignedAt',''), NULLIF(extra_data->>'assignedAt',''))`;
        const d = `(CASE WHEN ${a} ~ '^\\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\\d|3[01])[T ]([01]\\d|2[0-3]):[0-5]\\d(:[0-5]\\d(\\.\\d+)?)?(Z|[+-]\\d{2}(:?\\d{2})?)$'
            THEN to_char((${a})::timestamptz, 'YYYY-MM-DD') ELSE left(COALESCE(${a}, to_char(created_at, 'YYYY-MM-DD')), 10) END)`;
        if (isDate(query.from)) { params.push(query.from); where.push(`${d} >= $${params.length}`); }
        if (isDate(query.to)) { params.push(query.to); where.push(`${d} <= $${params.length}`); }
    } else {
        if (isDate(query.from)) { params.push(query.from); where.push(`created_at >= $${params.length}::date`); }
        if (isDate(query.to)) { params.push(query.to); where.push(`created_at < ($${params.length}::date + 1)`); }
    }
    return { params, where };
}

// 2026-12-21: «Darsga yozildi» ichida 2+6 bosqichi — kk (ro'yxatdan o'tishi kerak) · reg · tas (tasdiqlandi) · naqd
const ENROLL_STAGE_SQL = `(CASE WHEN extra_data->'enroll'->>'category' = 'naqd' THEN 'naqd' WHEN COALESCE(extra_data->'enroll'->>'confirmedAt', '') <> '' THEN 'tas' WHEN extra_data->'enroll'->>'registered' = 'true' THEN 'reg' ELSE 'kk' END)`;

function slimRow(r) {
    let comments = [];
    try { comments = typeof r.comments === 'string' ? JSON.parse(r.comments || '[]') : (r.comments || []); } catch { comments = []; }
    const last = STAGES.lastCommentOf({ comments });
    return {
        id: r.id, name: r.name, phone: r.phone || '', managerId: r.manager_id || '',
        source: r.source || '', leadType: r.lead_type || '', language: r.language,
        stage: r.stage, status: r.status, cancelReason: r.cancel_reason || '',
        createdAt: r.created_at, updatedAt: r.updated_at,
        lastComment: last ? last.slice(0, 160) : '',
        commentCount: Array.isArray(comments) ? comments.length : 0,
        // D-S1 kartasi: maktab/muassasa va dastur (2+6) yorlig'i
        school: String(r.school_name || '').slice(0, 80),
        program: r.program || (r.two_six ? '2+6' : ''),
        direction: r.direction || '', // «Yo'nalish tanlandi»da belgilangan yo'nalish (kartada kurs yonida)
        paid: Number(String(r.paid_amount || '').replace(/[^0-9.]/g, '')) || 0, // «To'lov jarayonida»: qisman to'langan (0 — qarzdor)
        // Jamoa App v3: eng yaqin ochiq eslatma (izohdagi reminderAt) va bosqichga o'tgan vaqt
        reminderAt: (Array.isArray(comments) ? comments : []).filter(c => c && c.reminderAt && !c.done && !c.reminderDone).map(c => c.reminderAt).sort().pop() || '',
        statusChangedAt: r.status_changed_at || '',
        ...(r.later_start && r.status === 'keyin-oqimoqchi' ? { laterStart: r.later_start } : {}),
        ...(r.enroll_group ? { enrollGroup: r.enroll_group, enrollAtt: r.enroll_att || '', enrollStage: r.enroll_stage || 'kk', enrollDate: r.enroll_date || '' } : {}),
    };
}

async function board(pool, user, query = {}) {
    if (query.group === 'status') return statusBoard(pool, user, query);
    const scope = await scopeFor(pool, user);
    const { params, where } = buildFilters(query, scope);
    const limit = Math.min(Math.max(parseInt(query.limit, 10) || 30, 1), 100);
    const offset = Math.max(parseInt(query.offset, 10) || 0, 0);
    const wanted = STAGES.STAGE_IDS.includes(query.stage) ? [query.stage]
        : (query.stage === 'aylandi' ? ['aylandi'] : STAGES.STAGE_IDS);
    const whereSql = where.join(' AND ');
    const countsP = pool.query(`SELECT stage, COUNT(*)::int AS n FROM leads WHERE ${whereSql} GROUP BY stage`, params);
    const pageParams = [...params, wanted, offset, offset + limit];
    const n = params.length;
    const itemsP = pool.query(`SELECT * FROM (
            SELECT id, name, phone, manager_id, source, lead_type, language, stage, status, cancel_reason,
                   comments, created_at, updated_at,
                   COALESCE(CASE WHEN extra_data->'pmtInfo'->>'institutionType' = 'none' THEN 'Maktabda o''qimaydi · ' || COALESCE(extra_data->'pmtInfo'->>'school', '') END,
                            NULLIF(extra_data->'pmtInfo'->>'schoolName', ''), NULLIF(extra_data->'schoolInfo'->>'name', ''),
                            NULLIF(extra_data->'pmtInfo'->>'school', ''), NULLIF(extra_data->>'school', '')) AS school_name,
                   NULLIF(extra_data->>'program', '') AS program, NULLIF(extra_data->>'laterStart', '') AS later_start, NULLIF(extra_data->>'twoSixStatus', '') AS two_six, NULLIF(extra_data->'englishDirection'->>'direction', '') AS direction, NULLIF(extra_data->'paymentSurvey'->>'paidAmount', '') AS paid_amount,
                   ROW_NUMBER() OVER (PARTITION BY stage ORDER BY created_at DESC, id) AS rn
            FROM leads WHERE ${whereSql} AND stage = ANY($${n + 1})
        ) t WHERE rn > $${n + 2} AND rn <= $${n + 3} ORDER BY stage, rn`, pageParams);
    // Kurs dropdown sonlari va filtr paneli uchun manbalar — faqat ko'rish doirasi bo'yicha
    const sp = []; const scopeSql = `deleted_at IS NULL AND ${scopeWhere(scope, sp)}`;
    const metaP = query.meta === '0' ? Promise.resolve(null) : Promise.all([
        pool.query(`SELECT language, COUNT(*)::int AS n FROM leads WHERE ${scopeSql} AND stage <> 'aylandi' GROUP BY language`, sp),
        pool.query(`SELECT source, COUNT(*)::int AS n FROM leads WHERE ${scopeSql} GROUP BY source ORDER BY n DESC LIMIT 20`, sp),
    ]);
    const [counts, items, meta] = await Promise.all([countsP, itemsP, metaP]);
    const showPhone = Boolean(ROLE_MENU.can(scope.key, 'leads.phone'));
    const countBy = Object.fromEntries(counts.rows.map(r => [r.stage, r.n]));
    const byStage = {};
    items.rows.forEach(r => {
        const item = slimRow(r);
        if (!showPhone) item.phone = '';
        (byStage[r.stage] ||= []).push(item);
    });
    const columns = wanted.map(id => ({
        id, label: STAGES.LABELS[id], count: countBy[id] || 0, offset, items: byStage[id] || [],
    }));
    return {
        columns, converted: countBy.aylandi || 0,
        total: Object.values(countBy).reduce((a, b) => a + b, 0),
        scope: scope.all ? 'all' : scope.none ? 'none' : 'limited',
        teamsUnconfigured: Boolean(scope.teamsUnconfigured),
        showPhone,
        courseCounts: meta ? Object.fromEntries(meta[0].rows.map(r => [r.language, r.n])) : undefined,
        sources: meta ? meta[1].rows.map(r => r.source).filter(Boolean) : undefined,
    };
}

// Doska — eski CRM bosqichlari bo'yicha (har status o'z ustunida, noma'lum — «Boshqa»). Hech bir lid yashirin qolmaydi:
// ustun sonlari yig'indisi = filtrdagi barcha lidlar soni.
async function statusBoard(pool, user, query = {}) {
    const scope = await scopeFor(pool, user);
    const { params, where } = buildFilters(query, scope);
    const course = COURSE_IDS.has(String(query.course ?? STAGES.DEFAULT_COURSE)) ? String(query.course ?? STAGES.DEFAULT_COURSE) : '';
    if (query.stage === 'aylandi') where.push(`stage = 'aylandi'`);
    const limit = Math.min(Math.max(parseInt(query.limit, 10) || 30, 1), 100);
    const offset = Math.max(parseInt(query.offset, 10) || 0, 0);
    const cols = STAGES.statusColumns(course);
    const wanted = query.col && cols.some(c => c.id === query.col) ? [query.col] : cols.map(c => c.id);
    const colSql = statusColumnSql(course);
    const whereSql = where.join(' AND ');
    const countsP = pool.query(`SELECT ${colSql} AS col, COUNT(*)::int AS n,
            COUNT(*) FILTER (WHERE COALESCE(NULLIF(regexp_replace(COALESCE(extra_data->'paymentSurvey'->>'paidAmount', ''), '[^0-9]', '', 'g'), '')::numeric, 0) > 0)::int AS paid,
            COUNT(*) FILTER (WHERE status = 'sinov-darsida' AND (SELECT a.status FROM study_attendance a WHERE a.student_id = leads.extra_data->'enroll'->>'studentId' AND a.status <> '' ORDER BY a.date DESC LIMIT 1) IN ('present', 'late'))::int AS att_yes,
            COUNT(*) FILTER (WHERE status = 'sinov-darsida' AND (SELECT a.status FROM study_attendance a WHERE a.student_id = leads.extra_data->'enroll'->>'studentId' AND a.status <> '' ORDER BY a.date DESC LIMIT 1) IN ('absent', 'excused'))::int AS att_no,
            COUNT(*) FILTER (WHERE status = 'sinov-darsida' AND ${ENROLL_STAGE_SQL} = 'kk')::int AS st_kk,
            COUNT(*) FILTER (WHERE status = 'sinov-darsida' AND ${ENROLL_STAGE_SQL} = 'reg')::int AS st_reg,
            COUNT(*) FILTER (WHERE status = 'sinov-darsida' AND ${ENROLL_STAGE_SQL} = 'tas')::int AS st_tas,
            COUNT(*) FILTER (WHERE status = 'sinov-darsida' AND ${ENROLL_STAGE_SQL} = 'naqd')::int AS st_naqd
        FROM leads WHERE ${whereSql} GROUP BY 1`, params);
    const n = params.length;
    const itemsP = pool.query(`SELECT * FROM (
            SELECT id, name, phone, manager_id, source, lead_type, language, stage, status, cancel_reason,
                   comments, created_at, updated_at, ${colSql} AS col,
                   COALESCE(CASE WHEN extra_data->'pmtInfo'->>'institutionType' = 'none' THEN 'Maktabda o''qimaydi · ' || COALESCE(extra_data->'pmtInfo'->>'school', '') END,
                            NULLIF(extra_data->'pmtInfo'->>'schoolName', ''), NULLIF(extra_data->'schoolInfo'->>'name', ''),
                            NULLIF(extra_data->'pmtInfo'->>'school', ''), NULLIF(extra_data->>'school', '')) AS school_name,
                   NULLIF(extra_data->>'program', '') AS program, NULLIF(extra_data->>'laterStart', '') AS later_start, NULLIF(extra_data->>'twoSixStatus', '') AS two_six, NULLIF(extra_data->'englishDirection'->>'direction', '') AS direction, NULLIF(extra_data->'paymentSurvey'->>'paidAmount', '') AS paid_amount, NULLIF(extra_data->>'statusChangedAt', '') AS status_changed_at,
                   CASE WHEN status = 'sinov-darsida' THEN (SELECT a.status FROM study_attendance a WHERE a.student_id = leads.extra_data->'enroll'->>'studentId' AND a.status <> '' ORDER BY a.date DESC LIMIT 1) END AS enroll_att, NULLIF(extra_data->'enroll'->>'groupName', '') AS enroll_group,
                   CASE WHEN status = 'sinov-darsida' THEN ${ENROLL_STAGE_SQL} END AS enroll_stage, COALESCE(NULLIF(extra_data->'enroll'->>'confirmedAt', ''), NULLIF(extra_data->'enroll'->>'registeredAt', '')) AS enroll_date,
                   ROW_NUMBER() OVER (PARTITION BY ${colSql} ORDER BY created_at DESC, id) AS rn
            FROM leads WHERE ${whereSql} AND ${colSql} = ANY($${n + 1})
        ) t WHERE rn > $${n + 2} AND rn <= $${n + 3} ORDER BY col, rn`, [...params, wanted, offset, offset + limit]);
    const sp = []; const scopeSql = `deleted_at IS NULL AND ${scopeWhere(scope, sp)}`;
    const metaP = query.meta === '0' ? Promise.resolve(null) : Promise.all([
        pool.query(`SELECT language, COUNT(*)::int AS n FROM leads WHERE ${scopeSql} GROUP BY language`, sp),
        pool.query(`SELECT source, COUNT(*)::int AS n FROM leads WHERE ${scopeSql} GROUP BY source ORDER BY n DESC LIMIT 20`, sp),
    ]);
    const [counts, items, meta] = await Promise.all([countsP, itemsP, metaP]);
    const showPhone = Boolean(ROLE_MENU.can(scope.key, 'leads.phone'));
    const countBy = Object.fromEntries(counts.rows.map(r => [r.col, r.n]));
    const paidBy = Object.fromEntries(counts.rows.map(r => [r.col, r.paid || 0]));
    const attBy = Object.fromEntries(counts.rows.map(r => [r.col, { yes: r.att_yes || 0, no: r.att_no || 0, st: { kk: r.st_kk || 0, reg: r.st_reg || 0, tas: r.st_tas || 0, naqd: r.st_naqd || 0 } }]));
    const byCol = {};
    items.rows.forEach(r => {
        const item = slimRow(r);
        if (!showPhone) item.phone = '';
        (byCol[r.col] ||= []).push(item);
    });
    const columns = cols.filter(c => wanted.includes(c.id))
        // «Boshqa» faqat unda lid bo'lsa ko'rsatiladi
        .filter(c => c.id !== STAGES.OTHER_COLUMN || countBy[c.id] || query.col === c.id)
        .map(c => ({ id: c.id, label: c.label, count: countBy[c.id] || 0, paidCount: paidBy[c.id] || 0, ...(c.id === 'sinov-darsida' ? { attYes: attBy[c.id]?.yes || 0, attNo: attBy[c.id]?.no || 0, stageCounts: attBy[c.id]?.st || { kk: 0, reg: 0, tas: 0, naqd: 0 } } : {}), offset, items: byCol[c.id] || [] }));
    return {
        group: 'status', course, columns,
        total: Object.values(countBy).reduce((a, b) => a + b, 0),
        scope: scope.all ? 'all' : scope.none ? 'none' : 'limited',
        teamsUnconfigured: Boolean(scope.teamsUnconfigured),
        showPhone,
        courseCounts: meta ? Object.fromEntries(meta[0].rows.map(r => [r.language, r.n])) : undefined,
        sources: meta ? meta[1].rows.map(r => r.source).filter(Boolean) : undefined,
    };
}

// Eski holat yorliqlari («Atkaz qildi», «Otkaz», «Rad etdi», «muvaffaqiyatsiz») → «Bekor»
function reasonLabel(r) {
    const t = String(r || '').trim();
    if (!t) return 'Sabab koʻrsatilmagan';
    if (/^(atkaz|otkaz|отказ|rad\s*et|bekor|muvaffaqiyatsiz)/i.test(t)) return 'Bekor';
    return t;
}
function mergeReasons(rows) {
    const m = new Map();
    rows.forEach(r => { const k = reasonLabel(r.cancel_reason); m.set(k, (m.get(k) || 0) + r.n); });
    return [...m].map(([reason, count]) => ({ reason, count })).sort((a, b) => b.count - a.count);
}

// Lid statistikasi — YAGONA hisob (D-S5 Statistika va D-N1 Analitika): jami lid, konversiya, kanallar, rad sabablari
async function funnel(pool, user, query = {}) {
    const scope = await scopeFor(pool, user);
    const { params, where } = buildFilters({ ...query, q: '', reason: '' }, scope);
    const whereSql = where.join(' AND ');
    const [counts, reasons, sources, conv, closed] = await Promise.all([
        pool.query(`SELECT stage, COUNT(*)::int AS n FROM leads WHERE ${whereSql} GROUP BY stage`, params),
        pool.query(`SELECT cancel_reason, COUNT(*)::int AS n FROM leads WHERE ${whereSql} AND stage = 'bekor' GROUP BY cancel_reason ORDER BY n DESC`, params),
        // D-S5: lid manbalari (eng ko'p 5 tasi)
        // D-N1: har kanal bo'yicha o'quvchiga aylanganlar ham (kanal konversiyasi)
        pool.query(`SELECT COALESCE(NULLIF(source, ''), '—') AS source, COUNT(*)::int AS n,
                           COUNT(*) FILTER (WHERE ${LINKED_SQL})::int AS won
                      FROM leads WHERE ${whereSql} GROUP BY 1 ORDER BY n DESC LIMIT ${Math.min(20, Math.max(1, Number(query.sourcesLimit) || 5))}`, params).catch(() => ({ rows: [] })),
        // Haqiqiy o'quvchiga aylanganlar: bosqichi «aylandi» yoki o'quvchi kartasi shu lidga bog'langan (leadRef)
        pool.query(`SELECT stage, COUNT(*)::int AS n FROM leads WHERE ${whereSql} AND ${LINKED_SQL} GROUP BY stage`, params).catch(() => null),
        // Yopilgan summa: shu lidlardan bo'lgan o'quvchilarning to'lovlari (study_ledger)
        pool.query(`SELECT COALESCE(SUM(l.amount), 0)::bigint AS sum FROM study_ledger l JOIN students s ON s.id = l.student_id
                     WHERE l.kind = 'payment' AND l.voided_at IS NULL AND (s.extra_data->'leadRef'->>'id' IN (SELECT id FROM leads WHERE ${whereSql})
                        OR (length(mavr_phone9(s.phone)) = 9 AND mavr_phone9(s.phone) IN (SELECT mavr_phone9(phone) FROM leads WHERE ${whereSql})))`, params).catch(() => null),
    ]);
    const c = Object.fromEntries(counts.rows.map(r => [r.stage, r.n]));
    // Voronka kumulyativ: keyingi bosqichga o'tgan lid oldingisidan ham o'tgan hisoblanadi
    // Bosqichi boshqa, lekin o'quvchi bo'lgan lidlar — o'z bosqichidan olinib «aylandi»ga qo'shiladi
    const lk = conv ? Object.fromEntries(conv.rows.map(r => [r.stage, r.n])) : { aylandi: c.aylandi || 0 };
    const aylandi = Object.values(lk).reduce((a, n) => a + n, 0);
    for (const [st, n] of Object.entries(lk)) if (st !== 'aylandi' && c[st] != null) c[st] = Math.max(0, c[st] - n);
    const tashrif = (c.tashrif || 0) + aylandi;
    const urinilmoqda = (c.urinilmoqda || 0) + tashrif;
    const bekor = c.bekor || 0;
    const yangi = (c.yangi || 0) + urinilmoqda + bekor; // Bekor bo'lganlar ham voronkaga kirgan
    const steps = [
        { id: 'yangi', label: 'Yangi', count: yangi, now: c.yangi || 0 },
        { id: 'urinilmoqda', label: 'Urinilmoqda', count: urinilmoqda, now: c.urinilmoqda || 0 },
        { id: 'tashrif', label: 'Tashrifga yozildi', count: tashrif, now: c.tashrif || 0 },
        { id: 'aylandi', label: "O'quvchiga aylandi", count: aylandi, now: aylandi },
    ];
    return {
        steps,
        dropped: {
            label: 'Chiqib ketganlar (Bekor)', count: bekor,
            reasons: mergeReasons(reasons.rows),
        },
        total: yangi,
        won: aylandi,
        closedSum: closed ? Number(closed.rows[0].sum) || 0 : null,
        conversion: yangi ? Math.round(aylandi / yangi * 1000) / 10 : null,
        sources: sources.rows.map(r => ({ source: r.source, count: r.n, won: r.won || 0, conversion: r.n ? Math.round((r.won || 0) / r.n * 100) : 0 })),
    };
}

// ── Statistika · Target: reklama lidlari chuqur tahlili (kurs, kampaniya, menejer, kun kesimida) ──
// Filtr — funnel bilan bir xil (buildFilters, kind=target, ko'rish doirasi). Sarf — Marketing'dagi kunlik sarf ($).
const T_REACHED = `(COALESCE(status,'') IN ('malumot-berildi','boglanildi') OR stage IN ('tashrif','aylandi'))`;
const T_VISITED = `(COALESCE(status,'') IN ('test-topshirdi','yonalish-tanlandi','sinov-darsida','qaror-jarayonida','tolov-kutilyapti','tolov-jarayonida','tolov-yopildi'))`;
function tAgg(q) {
    return `COUNT(*)::int AS total,
        COUNT(*) FILTER (WHERE COALESCE(status,'') = 'sifatsiz-lidlar' OR cancel_reason = ${q})::int AS junk,
        COUNT(*) FILTER (WHERE stage = 'yangi')::int AS fresh,
        COUNT(*) FILTER (WHERE ${T_REACHED} OR ${LINKED_SQL})::int AS reached,
        COUNT(*) FILTER (WHERE stage IN ('tashrif','aylandi') OR ${LINKED_SQL})::int AS booked,
        COUNT(*) FILTER (WHERE ${T_VISITED} OR ${LINKED_SQL})::int AS visited,
        COUNT(*) FILTER (WHERE ${LINKED_SQL})::int AS won,
        COUNT(*) FILTER (WHERE stage = 'bekor' AND NOT (COALESCE(status,'') = 'sifatsiz-lidlar' OR cancel_reason = ${q}))::int AS lost,
        COUNT(*) FILTER (WHERE cancel_reason = 'Javob bermadi')::int AS noanswer`;
}
function tRow(r) {
    const n = k => Number(r[k]) || 0;
    const o = { total: n('total'), junk: n('junk'), fresh: n('fresh'), reached: n('reached'), booked: n('booked'), visited: n('visited'), won: n('won'), lost: n('lost'), noanswer: n('noanswer') };
    o.quality = o.total - o.junk;
    return o;
}
async function targetStats(pool, user, query = {}) {
    const scope = await scopeFor(pool, user);
    const { params, where } = buildFilters({ from: query.from, to: query.to, basis: query.basis, kind: 'target', course: '' }, scope);
    const whereSql = where.join(' AND ');
    params.push(STAGES.QUALITY_REASON);
    const q = `$${params.length}`;
    const A = tAgg(q);
    const camp = `COALESCE(NULLIF(extra_data->>'utmCampaign',''), NULLIF(source,''), '—')`;
    const safe = p => p.catch(() => ({ rows: [] }));
    const [tot, byLang, byCamp, byMgr, byDay, reasons, rev] = await Promise.all([
        pool.query(`SELECT ${A} FROM leads WHERE ${whereSql}`, params),
        pool.query(`SELECT language, ${A} FROM leads WHERE ${whereSql} GROUP BY 1 ORDER BY total DESC`, params),
        safe(pool.query(`SELECT ${camp} AS camp, ${A} FROM leads WHERE ${whereSql} GROUP BY 1 ORDER BY total DESC LIMIT 15`, params)),
        safe(pool.query(`SELECT COALESCE(manager_id,'') AS mgr, ${A} FROM leads WHERE ${whereSql} GROUP BY 1 ORDER BY total DESC LIMIT 30`, params)),
        safe(pool.query(`SELECT to_char(created_at, 'YYYY-MM-DD') AS d, ${A} FROM leads WHERE ${whereSql} GROUP BY 1 ORDER BY 1`, params)),
        safe(pool.query(`SELECT cancel_reason, COUNT(*)::int AS n FROM leads WHERE ${whereSql} AND stage = 'bekor' GROUP BY 1 ORDER BY n DESC`, params.slice(0, -1))),
        safe(pool.query(`SELECT ld.language, COALESCE(SUM(l.amount),0)::bigint AS sum FROM study_ledger l JOIN students s ON s.id = l.student_id
            JOIN LATERAL (SELECT language FROM leads WHERE ${whereSql} AND (leads.id = s.extra_data->'leadRef'->>'id'
                OR (length(mavr_phone9(s.phone)) = 9 AND mavr_phone9(leads.phone) = mavr_phone9(s.phone))) LIMIT 1) ld ON true
            WHERE l.kind = 'payment' AND l.voided_at IS NULL GROUP BY 1`, params)),
    ]);
    const revBy = Object.fromEntries(rev.rows.map(r => [r.language, Number(r.sum) || 0]));
    // Reklama sarfi (Marketing → kunlik sarf, $) shu davr uchun
    const spendAll = await getJson(pool, 'targetDailyAdSpend', {});
    const isD = s => /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
    let spend = 0; const spendDay = {};
    Object.values(spendAll && typeof spendAll === 'object' ? spendAll : {}).forEach(m => Object.entries(m && typeof m === 'object' ? m : {}).forEach(([d, v]) => {
        if (!isD(d) || (isD(query.from) && d < query.from) || (isD(query.to) && d > query.to)) return;
        const b = Number(v?.budget) || 0; spend += b; spendDay[d] = (spendDay[d] || 0) + b;
    }));
    spend = Math.round(spend * 100) / 100;
    const total = tRow(tot.rows[0] || {});
    total.revenue = Object.values(revBy).reduce((a, n) => a + n, 0);
    return {
        total, spend,
        byCourse: byLang.rows.map(r => ({ id: r.language, label: STAGES.LABELS?.[r.language] || (STAGES.COURSES.find(c => c.id === r.language)?.label) || r.language, ...tRow(r), revenue: revBy[r.language] || 0 })),
        byCampaign: byCamp.rows.map(r => ({ name: r.camp, ...tRow(r) })),
        byManager: byMgr.rows.map(r => ({ id: r.mgr, ...tRow(r) })),
        byDay: byDay.rows.map(r => ({ date: r.d, ...tRow(r), spend: Math.round((spendDay[r.d] || 0) * 100) / 100 })),
        reasons: mergeReasons(reasons.rows),
    };
}

module.exports = {
    surveyTeamSql,
    migrate, board, funnel, targetStats, reasonLabel, scopeFor, leadInScope, buildFilters, TARGET_KIND_SQL, LINKED_SQL,
    getCancelReasons, setCancelReasons, getTeams, setTeams, stageCaseSql,
};
