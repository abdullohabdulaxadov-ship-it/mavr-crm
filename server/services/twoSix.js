'use strict';
// 2+6 dasturi: ishtirokchilar (lidlar), bosqichlar, sertifikat zaxirasi, Face ID subsidiya.
// Mavjud import ma'lumotlariga tayanadi: leads.extra_data.program/twoSixStatus/twoSixConfirmedAt,
// students.extra_data.leadRef/program, study_group_members.data.program, study_ledger, study_attendance.
// Hech bir mavjud maydon o'chirilmaydi yoki qayta yozilmaydi — yangi ma'lumot yangi maydon/jadvallarda.
const { randomBytes } = require('crypto');
const TS = require('../../js/twoSix');
const ROLE_MENU = require('../../js/roleMenu');
const leadBoard = require('./leadBoard');
const LEAD_STAGES = require('../../js/leadStagesV2');
const sg = require('./studyGroups');

const httpError = (status, message, code) => Object.assign(new Error(message), { status, code });
const newId = p => p + randomBytes(9).toString('hex');
const roleKey = user => ROLE_MENU.roleKeyOf(user);
const actorName = user => user?.name || user?.email || 'Xodim';
// Dastur oylari: Noyabr–Aprel (jadvaldagi ustunlar)
const PROGRAM_MONTHS = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'];
const MONTH_LABELS = ['Noyabr', 'Dekabr', 'Yanvar', 'Fevral', 'Mart', 'Aprel'];

async function migrate(pool) {
    await sg.ensureStudyTables();
    await pool.query(`
        CREATE TABLE IF NOT EXISTS twosix_certs (
            id TEXT PRIMARY KEY, level TEXT NOT NULL, cert_no TEXT NOT NULL, photo TEXT NOT NULL DEFAULT '',
            state TEXT NOT NULL DEFAULT 'zaxira' CHECK (state IN ('zaxira','ishlatildi')),
            added_by TEXT NOT NULL DEFAULT '', added_by_name TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            lead_id TEXT, used_by TEXT NOT NULL DEFAULT '', used_by_name TEXT NOT NULL DEFAULT '', used_at TIMESTAMPTZ
        );
        CREATE UNIQUE INDEX IF NOT EXISTS twosix_certs_no ON twosix_certs (cert_no);
        CREATE TABLE IF NOT EXISTS twosix_faceid (
            id BIGSERIAL PRIMARY KEY, student_id TEXT NOT NULL, date DATE NOT NULL,
            source TEXT NOT NULL CHECK (source IN ('faceid','manual')), reason TEXT NOT NULL DEFAULT '',
            actor TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            revoked_at TIMESTAMPTZ, revoked_by TEXT NOT NULL DEFAULT '', revoke_reason TEXT NOT NULL DEFAULT '',
            CHECK (source = 'faceid' OR length(btrim(reason)) > 0)
        );
        CREATE UNIQUE INDEX IF NOT EXISTS twosix_faceid_live ON twosix_faceid (student_id, date) WHERE revoked_at IS NULL;
        -- 7-bosqich: lc.2plus6.uz platformasidan belgilash ('platform'), ommaviy/servis importi ('import')
        ALTER TABLE twosix_faceid DROP CONSTRAINT IF EXISTS twosix_faceid_source_check;
        ALTER TABLE twosix_faceid ADD CONSTRAINT twosix_faceid_source_check CHECK (source IN ('faceid','manual','platform','import'));
        CREATE TABLE IF NOT EXISTS twosix_events (
            id BIGSERIAL PRIMARY KEY, lead_id TEXT NOT NULL, kind TEXT NOT NULL, text TEXT NOT NULL DEFAULT '',
            actor TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS twosix_events_lead ON twosix_events (lead_id, created_at);
    `);
}

async function event(client, leadId, kind, text, user) {
    await client.query('INSERT INTO twosix_events (lead_id, kind, text, actor) VALUES ($1,$2,$3,$4)', [leadId, kind, text, actorName(user)]);
}

// ── Ko'rish huquqi ──────────────────────────────────────────────────────────
async function viewScope(pool, user) {
    const key = roleKey(user);
    if (key === 'yordamchi') return { key, scope: { all: true }, assistant: true };
    const scope = await leadBoard.scopeFor(pool, user);
    if (scope.none) throw httpError(403, "2+6 ro'yxatiga ruxsat yo'q");
    return { key, scope, assistant: false };
}
const canStage = key => Boolean(ROLE_MENU.can(key, 'leads.stage'));

// ── Ishtirokchilar ──────────────────────────────────────────────────────────
const PARTICIPANT_SQL = `deleted_at IS NULL AND (extra_data->>'program' IS NOT NULL OR extra_data->>'twoSixStatus' IS NOT NULL
    OR extra_data->>'twoSixCategory' IS NOT NULL OR extra_data->'englishDirection'->>'direction' IS NOT NULL)`;

function leadFromRow(r) {
    const ex = r.extra_data && typeof r.extra_data === 'object' ? r.extra_data : {};
    return { ...ex, id: r.id, name: r.name, phone: r.phone || '', managerId: r.manager_id || '', status: r.status,
        source: r.source || '', date: r.date || '', createdAt: r.created_at, updatedAt: r.updated_at,
        comments: (() => { try { return JSON.parse(r.comments || '[]'); } catch { return []; } })() };
}

async function loadContext(pool, studentIds) {
    const ids = [...new Set(studentIds.filter(Boolean))];
    if (!ids.length) return { ledger: new Map(), members: new Map(), groups: new Map(), face: new Map(), attendance: new Map(), students: new Map() };
    const [led, mem, grp, face, att, stu] = await Promise.all([
        pool.query(`SELECT id, student_id, kind, amount, date::text AS date, method, voided_at FROM study_ledger WHERE student_id = ANY($1)`, [ids]),
        pool.query(`SELECT id, group_id, student_id, status, start_date::text AS start_date, data FROM study_group_members WHERE student_id = ANY($1) AND status <> 'archived'`, [ids]),
        pool.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL`),
        pool.query(`SELECT student_id, date::text AS date, source FROM twosix_faceid WHERE student_id = ANY($1) AND revoked_at IS NULL`, [ids]),
        pool.query(`SELECT student_id, date::text AS date, status FROM study_attendance WHERE student_id = ANY($1)`, [ids]),
        pool.query(`SELECT id, name, extra_data FROM students WHERE id = ANY($1)`, [ids]),
    ]);
    const by = (rows, key) => { const m = new Map(); rows.forEach(r => { if (!m.has(r[key])) m.set(r[key], []); m.get(r[key]).push(r); }); return m; };
    return {
        ledger: by(led.rows, 'student_id'), members: by(mem.rows, 'student_id'),
        groups: new Map(grp.rows.map(r => [r.id, { id: r.id, ...(r.data || {}) }])),
        face: by(face.rows, 'student_id'), attendance: by(att.rows, 'student_id'),
        students: new Map(stu.rows.map(r => [r.id, r])),
    };
}

function studentIdOf(lead, ctx) {
    if (lead.activeStudentId) return lead.activeStudentId;
    for (const [id, s] of ctx.students || []) if (s.extra_data?.leadRef?.id === lead.id) return id;
    return null;
}

// Oylik to'lovlar (summa + oxirgi sana) va qarz
function money(entries) {
    const months = Object.fromEntries(PROGRAM_MONTHS.map(m => [m, { sum: 0, date: '' }]));
    const live = (entries || []).filter(e => !e.voided_at);
    live.filter(e => e.kind === 'payment').forEach(e => {
        const m = months[e.date.slice(0, 7)];
        if (m) { m.sum += Number(e.amount); if (e.date > m.date) m.date = e.date; }
    });
    const summary = sg.summarizeLedger(live.map(e => ({ id: e.id, kind: e.kind, amount: Number(e.amount), date: e.date, voided: false })));
    return { months, paid: summary.paid, debt: summary.hasLedger ? Math.max(0, -summary.balance) : null };
}

// Face ID subsidiya: oylar bo'yicha (kalendardagi darslar, Face ID belgilari)
function subsidy(studentId, ctx, today = sg.todayTashkent()) {
    const member = (ctx.members.get(studentId) || []).find(m => m.status === 'active' || m.status === 'frozen') || (ctx.members.get(studentId) || [])[0];
    if (!member) return null;
    const group = ctx.groups.get(member.group_id);
    if (!group) return null;
    const st = ctx.students.get(studentId);
    const price = Number(st?.extra_data?.twoSixPrice) === TS.LEGACY_PRICE ? TS.LEGACY_PRICE : TS.PRICE;
    const faceDates = new Set((ctx.face.get(studentId) || []).map(f => f.date));
    // Face ID yo'q bo'lsa — oddiy davomat (ustoz belgilagan «keldi») bo'yicha taxmin
    const attDates = new Set((ctx.attendance?.get(studentId) || []).filter(x => x.status === 'present').map(x => x.date));
    const start = member.start_date || group.startDate || '';
    const startMonth = start.slice(0, 7);
    const months = [];
    for (const month of PROGRAM_MONTHS) {
        if (startMonth && month < startMonth) continue;
        if (month > today.slice(0, 7)) break;
        const dates = sg.lessonDates(group, month).filter(d => !start || d >= start);
        const past = dates.filter(d => d <= today);
        const faceLessons = past.filter(d => faceDates.has(d)).length;
        months.push({ month, monthLessons: dates.length, pastLessons: past.length, faceLessons: faceDates.size ? faceLessons : null, cameLessons: past.filter(d => attDates.has(d)).length });
    }
    const firstTwo = months.slice(0, 2).filter(m => m.faceLessons != null);
    const blocked = months.length > 2 && firstTwo.length === 2 ? TS.blockedFromMonth3(firstTwo) : null;
    // 3-oyga xavf: 1–2-oy hozirgi davomati < 70%
    const sofar = months.slice(0, 2);
    const seen = sofar.reduce((a, m) => a + m.pastLessons, 0);
    const got = sofar.reduce((a, m) => a + (m.faceLessons || 0), 0);
    const anyFace = sofar.some(m => m.faceLessons != null);
    // 70% qoidasi: Face ID bo'lsa — Face ID, bo'lmasa oddiy davomat bo'yicha (estimated)
    const estimated = !anyFace && attDates.size > 0;
    const gotAtt = sofar.reduce((a, m) => a + m.cameLessons, 0);
    const rate = anyFace && seen ? got / seen : estimated && seen ? gotAtt / seen : null;
    months.forEach((m, i) => {
        m.subsidy = TS.monthSubsidy({ price, faceLessons: m.faceLessons, monthLessons: m.monthLessons, blocked: i >= 2 && blocked === true });
        if (m.faceLessons == null && estimated) m.subsidyEst = TS.monthSubsidy({ price, faceLessons: m.cameLessons, monthLessons: m.monthLessons, blocked: false });
        m.lost = m.faceLessons == null ? null : Math.round(price * Math.max(0, m.pastLessons - m.faceLessons) / (m.monthLessons || 1));
    });
    const WD = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya']; // studyGroups.dateWeekday: 1=Du … 7=Ya
    const end = group.timeStart && group.duration ? sg.addMinutes(group.timeStart, Number(group.duration)) : '';
    const schedule = [(group.weekdays || []).map(d => WD[d] || d).join('-'), group.timeStart ? `${group.timeStart}${end ? '–' + end : ''}` : ''].filter(Boolean).join(' ');
    return { price, groupId: group.id, groupName: group.name || '', schedule, teacherId: group.teacherId || '', months, rate, estimated, risk: rate != null && rate < TS.RISK_THRESHOLD, blocked: blocked === true };
}

function maskPhone(p) { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? `+998 ${d.slice(-9, -7)} ••• •• ${d.slice(-2)}` : '—'; }

function rowFor(lead, ctx, opts) {
    const sid = studentIdOf(lead, ctx);
    const m = sid ? money(ctx.ledger.get(sid)) : null;
    const sub = sid ? subsidy(sid, ctx) : null;
    const confirmed = lead.twoSixConfirmedAt || '';
    const stage = TS.stageOf(lead);
    // Ro'yxat sanasi faqat ro'yxatdan o'tgandan keyin (kutilmoqda — «—»)
    const reg = stage === 'kutilmoqda' ? '' : (lead.twoSixRegisteredAt || (String(lead.date || '').match(/^\d{4}-\d{2}-\d{2}$/) ? lead.date : ''));
    const wait = reg && confirmed ? Math.max(0, Math.round((new Date(confirmed) - new Date(reg)) / 864e5)) : null;
    return {
        id: lead.id, name: lead.name, phone: opts.showPhone ? lead.phone : maskPhone(lead.phone),
        school: lead.pmtInfo?.school || lead.school || lead.source || '', managerId: lead.managerId,
        category: TS.categoryOf(lead), language: lead.language || 'english', stage: TS.stageOf(lead), sheetStatus: lead.twoSixStatus || '',
        registeredAt: reg || '', confirmedAt: confirmed, waitDays: wait,
        test: lead.twoSixTest || null, cert: lead.twoSixCert || null,
        studentId: sid, paid: m ? m.paid : null, debt: m ? m.debt : null, months: m ? m.months : null,
        group: sub ? [sub.groupName, sub.schedule].filter(Boolean).join(' · ') : '', teacherId: sub ? sub.teacherId : '',
        faceRate: sub ? sub.rate : null, risk: sub ? sub.risk : false, subsidyBlocked: sub ? sub.blocked : false,
        cancelReason: LEAD_STAGES.cancelReasonOf(lead) || '', lastComment: (lead.comments || []).filter(c => c?.text).slice(-1)[0]?.text || '', updatedAt: lead.updatedAt,
    };
}

async function list(pool, user, query = {}) {
    const { key, scope, assistant } = await viewScope(pool, user);
    const { rows } = await pool.query(`SELECT * FROM leads WHERE ${PARTICIPANT_SQL} ORDER BY created_at DESC`);
    let leads = rows.map(leadFromRow).filter(l => TS.isParticipant(l) && leadBoard.leadInScope(scope, l));
    const cat = String(query.category || '');
    if (cat && TS.CATEGORY_IDS.includes(cat)) leads = leads.filter(l => TS.categoryOf(l) === cat);
    const q = String(query.q || '').trim().toLowerCase();
    if (q) { const d = q.replace(/\D/g, ''); leads = leads.filter(l => String(l.name).toLowerCase().includes(q) || (d.length >= 3 && String(l.phone).replace(/\D/g, '').includes(d))); }
    if (assistant) leads = leads.filter(l => TS.stageOf(l) === 'kutilmoqda' || l.twoSixTest);
    const ctx = await loadContext(pool, rows.map(leadFromRow).map(l => l.activeStudentId).concat(await linkedStudents(pool, leads.map(l => l.id))));
    const showPhone = Boolean(ROLE_MENU.can(key, 'leads.phone'));
    const items = leads.map(l => rowFor(l, ctx, { showPhone }));
    const counts = Object.fromEntries(TS.STAGE_IDS.map(s => [s, 0]));
    items.forEach(i => { counts[i.stage]++; });
    const catCounts = Object.fromEntries(TS.CATEGORY_IDS.map(c => [c, 0]));
    rows.map(leadFromRow).filter(l => leadBoard.leadInScope(scope, l)).forEach(l => { const c = TS.categoryOf(l); if (c) catCounts[c]++; });
    const stockRow = await pool.query(`SELECT COUNT(*)::int AS n FROM twosix_certs WHERE state = 'zaxira'`);
    return { items, counts, catCounts, total: items.length, certStock: stockRow.rows[0].n, canStage: canStage(key), canTest: Boolean(ROLE_MENU.can(key, 'twosix.test')) };
}

async function linkedStudents(pool, leadIds) {
    if (!leadIds.length) return [];
    const { rows } = await pool.query(`SELECT id FROM students WHERE extra_data->'leadRef'->>'id' = ANY($1)`, [leadIds]);
    return rows.map(r => r.id);
}

async function getLead(pool, id) {
    const { rows } = await pool.query('SELECT * FROM leads WHERE id = $1 AND deleted_at IS NULL', [id]);
    if (!rows[0]) throw httpError(404, 'Lid topilmadi');
    const lead = leadFromRow(rows[0]);
    if (!TS.isParticipant(lead)) throw httpError(404, "Bu lid 2+6 ro'yxatida emas");
    return lead;
}

async function detail(pool, user, id) {
    const { key, scope } = await viewScope(pool, user);
    const lead = await getLead(pool, id);
    if (!leadBoard.leadInScope(scope, lead)) throw httpError(403, 'Bu lid boshqa jamoaga tegishli');
    const ctx = await loadContext(pool, [lead.activeStudentId, ...(await linkedStudents(pool, [id]))]);
    const row = rowFor(lead, ctx, { showPhone: Boolean(ROLE_MENU.can(key, 'leads.phone')) });
    const sid = row.studentId;
    const sub = sid ? subsidy(sid, ctx) : null;
    const { rows: events } = await pool.query('SELECT kind, text, actor, created_at FROM twosix_events WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 100', [id]);
    const { rows: audit } = await pool.query(`SELECT action, actor_name, created_at, snapshot->'before'->>'status' AS b, snapshot->'after'->>'status' AS a
        FROM lead_audit WHERE lead_id = $1 ORDER BY created_at DESC LIMIT 50`, [id]);
    const att = sid ? (ctx.attendance.get(sid) || []).sort((a, b) => a.date.localeCompare(b.date)) : [];
    const { rows: faceLog } = sid ? await pool.query(`SELECT id, date::text AS date, source, reason, actor, created_at, revoked_at, revoked_by, revoke_reason
        FROM twosix_faceid WHERE student_id = $1 ORDER BY date DESC`, [sid]) : { rows: [] };
    return {
        ...row, comments: lead.comments.slice(-100).reverse(), subsidy: sub,
        attendance: att, faceLog, monthLabels: MONTH_LABELS, programMonths: PROGRAM_MONTHS,
        history: [...events.map(e => ({ at: e.created_at, by: e.actor, text: e.text, kind: e.kind })),
            ...audit.filter(a => a.a !== a.b).map(a => ({ at: a.created_at, by: a.actor_name, text: `holat: ${a.b || '—'} → ${a.a || '—'}`, kind: 'audit' }))]
            .sort((a, b) => new Date(b.at) - new Date(a.at)),
    };
}

// ── Lidni yangilash (mavjud upsert orqali — versiya, audit, trigger saqlanadi) ─
async function patchLead(pool, db, user, id, patch) {
    const lead = await db.getLeadById(id);
    return db.upsertLead({ ...patch, id, updatedAt: lead.updatedAt }, lead.language, user);
}

async function ensureMutable(pool, user, id) {
    const key = roleKey(user);
    if (!canStage(key)) throw httpError(403, "2+6 bosqichini o'zgartirishga ruxsat yo'q");
    const scope = await leadBoard.scopeFor(pool, user);
    const lead = await getLead(pool, id);
    if (!leadBoard.leadInScope(scope, lead)) throw httpError(403, 'Bu lid boshqa jamoaga tegishli');
    return lead;
}

async function setStage(pool, db, user, id, body = {}) {
    const lead = await ensureMutable(pool, user, id);
    const stage = String(body.stage || '');
    if (!TS.STAGE_IDS.includes(stage)) throw httpError(400, "Bosqich noto'g'ri");
    const cur = TS.stageOf(lead);
    if (stage === 'tolov') throw httpError(400, "«To'lov qildi» — o'quvchiga aylantirish (to'lov) orqali bo'ladi", 'USE_CONVERSION');
    if (cur === 'tolov') throw httpError(409, "To'lov qilgan o'quvchining bosqichi o'zgarmaydi", 'LEAD_CONVERTED');
    if (stage === cur) return { ok: true };
    const patch = { twoSixStage: stage };
    let certRow = null;
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        if (stage === 'otdi' && !lead.twoSixCert) {
            const certId = String(body.certId || '');
            const stock = await client.query(`SELECT COUNT(*)::int AS n FROM twosix_certs WHERE state = 'zaxira'`);
            if (!stock.rows[0].n) {
                await client.query('ROLLBACK');
                await certAlert(pool, user, lead);
                throw httpError(409, "Sertifikat zaxirasi bo'sh — o'tkazib bo'lmaydi. Yordamchilarga eslatma yuborildi.", 'CERT_EMPTY');
            }
            if (!certId) { await client.query('ROLLBACK'); throw httpError(400, 'Zaxiradan sertifikat tanlang', 'CERT_REQUIRED'); }
            const { rows } = await client.query(`SELECT * FROM twosix_certs WHERE state = 'zaxira' AND id = $1 FOR UPDATE`, [certId]);
            if (!rows[0]) { await client.query('ROLLBACK'); throw httpError(409, 'Bu sertifikat zaxirada emas', 'CERT_TAKEN'); }
            certRow = rows[0];
            await client.query(`UPDATE twosix_certs SET state='ishlatildi', lead_id=$2, used_by=$3, used_by_name=$4, used_at=now() WHERE id=$1`,
                [certRow.id, id, String(user.id || ''), actorName(user)]);
            patch.twoSixCert = { id: certRow.id, level: certRow.level, certNo: certRow.cert_no, by: certRow.added_by_name, at: new Date().toISOString() };
            patch.twoSixRegisteredAt = sg.isDate(body.date) ? body.date : sg.todayTashkent();
            // D-S1g: testni shu sertifikatni yechgan yordamchi ustoz yechgan hisoblanadi
            patch.twoSixTest = { by: certRow.added_by, byName: certRow.added_by_name, at: patch.twoSixRegisteredAt,
                score: body.score === undefined || body.score === null || body.score === '' ? null : Number(body.score) };
        }
        if (stage === 'tasdiqlandi' && !lead.twoSixConfirmedAt) patch.twoSixConfirmedAt = sg.todayTashkent();
        if (stage === 'bekor') patch.twoSixCancelReason = String(body.reason || '').trim().slice(0, 200);
        await client.query('INSERT INTO twosix_events (lead_id, kind, text, actor) VALUES ($1,$2,$3,$4)',
            [id, 'stage', `${TS.STAGE_LABEL[stage]} ← ${TS.STAGE_LABEL[cur]}${certRow ? ` · sertifikat ${certRow.level} #${certRow.cert_no}` : ''}`, actorName(user)]);
        await client.query('COMMIT');
    } catch (e) {
        await client.query('ROLLBACK').catch(() => {});
        throw e;
    } finally { client.release(); }
    try { return { ok: true, lead: await patchLead(pool, db, user, id, patch) }; }
    catch (e) {
        if (certRow) await pool.query(`UPDATE twosix_certs SET state='zaxira', lead_id=NULL, used_by='', used_by_name='', used_at=NULL WHERE id=$1`, [certRow.id]);
        throw e;
    }
}

async function setCategory(pool, db, user, id, category) {
    await ensureMutable(pool, user, id);
    if (!TS.CATEGORY_IDS.includes(category)) throw httpError(400, "Toifa noto'g'ri");
    const r = await patchLead(pool, db, user, id, { twoSixCategory: category });
    await event(pool, id, 'category', `Toifa: ${TS.CATEGORIES.find(c => c.id === category).label}`, user);
    return { ok: true, lead: r };
}

async function addComment(pool, db, user, id, text) {
    const key = roleKey(user);
    const t = String(text || '').trim().slice(0, 2000);
    if (!t) throw httpError(400, 'Izoh bo\'sh');
    if (!canStage(key) && key !== 'yordamchi') throw httpError(403, "Izoh yozishga ruxsat yo'q");
    const lead = await getLead(pool, id);
    const comments = [...lead.comments, { id: 'c' + Date.now(), text: t, author: actorName(user), type: 'manual', reason: null, createdAt: new Date().toISOString() }];
    return { ok: true, lead: await patchLead(pool, db, user, id, { comments }) };
}

// Yordamchi testni yechdi (D-S1g)
async function markTest(pool, db, user, id, body = {}) {
    if (!ROLE_MENU.can(roleKey(user), 'twosix.test')) throw httpError(403, "Test belgilash faqat yordamchi uchun");
    const lead = await getLead(pool, id);
    const test = { by: String(user.id || ''), byName: actorName(user), at: new Date().toISOString(), score: body.score == null || body.score === '' ? null : Number(body.score) };
    await event(pool, id, 'test', `2+6 platformasida test yechildi${test.score != null ? ` · ${test.score} ball` : ''}`, user);
    return { ok: true, lead: await patchLead(pool, db, user, lead.id, { twoSixTest: test }) };
}

// ── Sertifikat zaxirasi ─────────────────────────────────────────────────────
async function certAlert(pool, user, lead) {
    const { rows } = await pool.query(`SELECT data FROM json_data WHERE key = 'twoSixCertAlerts'`);
    const list = Array.isArray(rows[0]?.data) ? rows[0].data : [];
    list.unshift({ at: new Date().toISOString(), by: actorName(user), lead: lead.name, leadId: lead.id, text: `Sertifikat zaxirasi tugadi — ${actorName(user)} «${lead.name}»ni Ro'yxatdan o'tdi ga o'tkaza olmadi` });
    await pool.query(`INSERT INTO json_data (key, data) VALUES ('twoSixCertAlerts', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(list.slice(0, 50))]);
}

async function certs(pool, user) {
    const key = roleKey(user);
    if (!['admin', 'yordamchi', 'rop', 'sotuv'].includes(key)) throw httpError(403, "Sertifikatlarga ruxsat yo'q");
    const { rows } = await pool.query(`SELECT c.id, c.level, c.cert_no, c.state, c.added_by, c.added_by_name, c.created_at, c.lead_id, c.used_by_name, c.used_at,
            l.name AS lead_name, l.manager_id, (c.photo <> '') AS has_photo
        FROM twosix_certs c LEFT JOIN leads l ON l.id = c.lead_id ORDER BY c.created_at DESC LIMIT 500`);
    const items = rows.map(r => ({ id: r.id, level: r.level, certNo: r.cert_no, state: r.state, addedBy: r.added_by_name, addedById: r.added_by,
        createdAt: r.created_at, leadId: r.lead_id, leadName: r.lead_name || '', managerId: r.manager_id || '', usedBy: r.used_by_name, usedAt: r.used_at, hasPhoto: r.has_photo }));
    const today = sg.todayTashkent(); const month = today.slice(0, 7);
    const day = v => v ? new Date(new Date(v).getTime() + 5 * 3600e3).toISOString().slice(0, 10) : '';
    const byAsst = {};
    items.forEach(i => { const a = (byAsst[i.addedById || i.addedBy] ||= { name: i.addedBy, today: 0, month: 0, stock: 0, used: 0 });
        if (day(i.createdAt) === today) a.today++; if (day(i.createdAt).slice(0, 7) === month) a.month++; if (i.state === 'zaxira') a.stock++; else a.used++; });
    const daily = {};
    for (let k = 6; k >= 0; k--) { const d = new Date(Date.now() - k * 864e5 + 5 * 3600e3).toISOString().slice(0, 10); daily[d] = 0; }
    items.forEach(i => { const d = day(i.createdAt); if (d in daily) daily[d]++; });
    const { rows: waitRows } = await pool.query(`SELECT extra_data FROM leads WHERE ${PARTICIPANT_SQL}`);
    const waiting = waitRows.filter(r => TS.stageOf(r.extra_data || {}) === 'kutilmoqda' && TS.isParticipant(r.extra_data || {})).length;
    const stock = items.filter(i => i.state === 'zaxira').length;
    const { rows: al } = await pool.query(`SELECT data FROM json_data WHERE key = 'twoSixCertAlerts'`);
    return { items, stock, waiting, shortage: Math.max(0, waiting - stock), today: items.filter(i => day(i.createdAt) === today).length,
        month: items.filter(i => day(i.createdAt).slice(0, 7) === month).length, assistants: Object.values(byAsst), daily,
        alerts: Array.isArray(al[0]?.data) ? al[0].data.slice(0, 10) : [], levels: TS.CERT_LEVELS };
}

async function certPhoto(pool, user, id) {
    if (!['admin', 'yordamchi', 'rop', 'sotuv'].includes(roleKey(user))) throw httpError(403, "Ruxsat yo'q");
    const { rows } = await pool.query('SELECT photo FROM twosix_certs WHERE id = $1', [id]);
    if (!rows[0]?.photo) throw httpError(404, "Rasm yo'q");
    return rows[0].photo;
}

async function addCert(pool, user, body = {}) {
    const key = roleKey(user);
    if (!['admin', 'yordamchi'].includes(key)) throw httpError(403, "Sertifikatni yordamchi qo'shadi");
    const level = String(body.level || '');
    if (!TS.CERT_LEVELS.includes(level)) throw httpError(400, 'Darajani tanlang');
    const certNo = String(body.certNo || '').trim().slice(0, 60);
    if (!certNo) throw httpError(400, 'Sertifikat ID majburiy');
    const photo = String(body.photo || '');
    if (!/^data:image\/(png|jpe?g|webp);base64,/.test(photo)) throw httpError(400, 'Sertifikat rasmi majburiy (PNG/JPG)');
    if (photo.length > 3_000_000) throw httpError(400, 'Rasm juda katta (≤ 2 MB)');
    const id = newId('ct_');
    try {
        await pool.query(`INSERT INTO twosix_certs (id, level, cert_no, photo, added_by, added_by_name) VALUES ($1,$2,$3,$4,$5,$6)`,
            [id, level, certNo, photo, String(user.id || ''), actorName(user)]);
    } catch (e) {
        if (e.code === '23505') throw httpError(409, 'Bu ID bilan sertifikat allaqachon bor');
        throw e;
    }
    return { ok: true, id };
}

async function deleteCert(pool, user, id) {
    if (roleKey(user) !== 'admin') throw httpError(403, "Faqat admin o'chiradi");
    const r = await pool.query(`DELETE FROM twosix_certs WHERE id = $1 AND state = 'zaxira'`, [id]);
    if (!r.rowCount) throw httpError(409, "Ishlatilgan sertifikat o'chirilmaydi");
    return { ok: true };
}

// ── Face ID ─────────────────────────────────────────────────────────────────
// Face ID tizimidan keladigan belgi (integratsiya nuqtasi; qo'lda emas)
async function recordFaceId(pool, studentId, date) {
    await pool.query(`INSERT INTO twosix_faceid (student_id, date, source, actor) VALUES ($1,$2::date,'faceid','Face ID')
        ON CONFLICT (student_id, date) WHERE revoked_at IS NULL DO NOTHING`, [studentId, date]);
}

async function manualFaceId(pool, user, body = {}) {
    if (roleKey(user) !== 'admin') throw httpError(403, "Face ID belgisini qo'lda faqat admin qo'yadi");
    const reason = String(body.reason || '').trim().slice(0, 300);
    if (!reason) throw httpError(400, 'Sabab majburiy');
    if (!sg.isDate(body.date)) throw httpError(400, "Sana noto'g'ri");
    const { rows } = await pool.query('SELECT 1 FROM students WHERE id = $1', [String(body.studentId || '')]);
    if (!rows[0]) throw httpError(404, "O'quvchi topilmadi");
    try {
        await pool.query(`INSERT INTO twosix_faceid (student_id, date, source, reason, actor) VALUES ($1,$2::date,'manual',$3,$4)`,
            [body.studentId, body.date, reason, actorName(user)]);
    } catch (e) { if (e.code === '23505') throw httpError(409, 'Bu kunga belgi allaqachon bor'); throw e; }
    return { ok: true };
}

async function revokeFaceId(pool, user, id, reason) {
    if (roleKey(user) !== 'admin') throw httpError(403, "Faqat admin");
    const r = String(reason || '').trim();
    if (!r) throw httpError(400, 'Sabab majburiy');
    const res = await pool.query(`UPDATE twosix_faceid SET revoked_at = now(), revoked_by = $2, revoke_reason = $3 WHERE id = $1 AND revoked_at IS NULL`, [id, actorName(user), r]);
    if (!res.rowCount) throw httpError(404, 'Belgi topilmadi');
    return { ok: true };
}

async function setPrice(pool, user, studentId, legacy) {
    if (roleKey(user) !== 'admin') throw httpError(403, "Faqat admin");
    const price = legacy ? TS.LEGACY_PRICE : TS.PRICE;
    const r = await pool.query(`UPDATE students SET extra_data = COALESCE(extra_data,'{}'::jsonb) || jsonb_build_object('twoSixPrice', $2::int) WHERE id = $1`, [studentId, price]);
    if (!r.rowCount) throw httpError(404, "O'quvchi topilmadi");
    return { ok: true, price };
}

// D-S5f: Face ID statistikasi (jamoalar bo'yicha)
async function faceStats(pool, user, month = sg.todayTashkent().slice(0, 7)) {
    const { scope } = await viewScope(pool, user);
    const { rows } = await pool.query(`SELECT * FROM leads WHERE ${PARTICIPANT_SQL}`);
    const leads = rows.map(leadFromRow).filter(l => TS.isParticipant(l) && leadBoard.leadInScope(scope, l) && TS.stageOf(l) === 'tolov');
    const sids = leads.map(l => l.activeStudentId).concat(await linkedStudents(pool, leads.map(l => l.id)));
    const ctx = await loadContext(pool, sids);
    const teams = await leadBoard.getTeams(pool);
    const teamOf = mgr => Object.entries(teams).find(([, ids]) => ids.includes(mgr))?.[0] || '';
    const { rows: hr } = await pool.query('SELECT id, name FROM hr_employees');
    const hrName = id => hr.find(h => h.id === id)?.name || '—';
    const agg = {};
    const tot = { students: 0, face: 0, came: 0, cameNoFace: 0, lost: 0, risk: 0, hasFace: false, expected: null };
    const list = []; // D-F2: o'quvchilar bo'yicha subsidiya jadvali
    for (const l of leads) {
        const sid = studentIdOf(l, ctx);
        const sub = sid ? subsidy(sid, ctx) : null;
        const mm = sub?.months.find(x => x.month === month);
        const cameN = sid ? (ctx.attendance.get(sid) || []).filter(x => x.date.startsWith(month) && x.status === 'present').length : 0;
        const member = sid ? (ctx.members.get(sid) || [])[0] : null;
        // Holat: Face ID ma'lumoti yo'q bo'lsa — «Face ID yo'q» (Hisoblandi emas); subsidiya — monthSubsidy
        const noFaceData = !sub || !sub.months.some(x => x.faceLessons != null);
        const subAmt = mm && mm.subsidy != null ? mm.subsidy : mm && mm.subsidyEst != null ? mm.subsidyEst : null;
        list.push({ name: l.name || '—', group: member ? (ctx.groups.get(member.group_id)?.name || '—') : '—', came: mm ? cameN : null, lessons: mm ? mm.pastLessons : null, risk: Boolean(sub?.risk), noFace: noFaceData, blocked: Boolean(sub?.blocked), subsidy: subAmt, estimated: Boolean(sub?.estimated), status: noFaceData ? (sub?.risk ? 'risk' : 'noface') : sub.blocked ? 'blocked' : sub.risk ? 'risk' : 'ok' });
        if (subAmt != null) { tot.expected = (tot.expected || 0) + subAmt; }
        const legacy = sub?.price === TS.LEGACY_PRICE;
        const key = legacy ? 'legacy' : (teamOf(l.managerId) || '-');
        const a = (agg[key] ||= { key, name: legacy ? `Eski o'quvchilar (${TS.LEGACY_PRICE.toLocaleString('ru-RU').replace(/,/g, ' ')})` : key === '-' ? 'Jamoasiz' : `${hrName(key)} jamoasi`, students: 0, face: 0, came: 0, cameNoFace: 0, lost: 0, risk: 0, hasFace: false });
        a.students++; tot.students++;
        const m = sub?.months.find(x => x.month === month);
        if (sub?.risk) { a.risk++; tot.risk++; }
        if (!m || !sid) continue;
        const came = (ctx.attendance.get(sid) || []).filter(x => x.date.startsWith(month) && x.status === 'present').map(x => x.date);
        const faceSet = new Set((ctx.face.get(sid) || []).map(f => f.date));
        const noFace = came.filter(d => !faceSet.has(d)).length;
        a.came += came.length; tot.came += came.length;
        if (m.faceLessons != null) {
            a.hasFace = tot.hasFace = true;
            a.face += m.faceLessons; tot.face += m.faceLessons;
            a.cameNoFace += noFace; tot.cameNoFace += noFace;
            const lost = Math.round(sub.price * noFace / (m.monthLessons || 1));
            a.lost += lost; tot.lost += lost;
        }
    }
    const view = x => ({ ...x, coverage: x.hasFace && x.came ? x.face / x.came : null, cameNoFace: x.hasFace ? x.cameNoFace : null, lost: x.hasFace ? x.lost : null });
    return { month, total: view(tot), teams: Object.values(agg).map(view), students: list, formula: { price: TS.PRICE, legacyPrice: TS.LEGACY_PRICE, threshold: TS.RISK_THRESHOLD } };
}


// ── 2+6 platforma (lc.2plus6.uz) — API yo'q: (a) qo'lda belgilash, (b) ommaviy import, (c) servis importi ──
const PLATFORM_ROLES = new Set(['admin', 'qabulxona', 'sotuv', 'rop']); // 2026-12-13: Face ID tasdiqlash — admin, boshqaruvchi, ROP
const nameKey = v => String(v || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').replace(/[^a-zа-яё0-9 ]/gi, ' ').split(/\s+/).filter(Boolean).sort().join(' ');
function parseDay(v) {
    const t = String(v || '').trim();
    let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t); if (m) return sg.isDate(t) ? t : null;
    m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(t);
    if (m) { const d = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`; return sg.isDate(d) ? d : null; }
    return null;
}
// Foydalanuvchi ko'radigan to'lov qilgan 2+6 o'quvchilari (sotuv — faqat o'ziniki, leadBoard qamrovi bo'yicha)
async function platformStudents(pool, user) {
    const { rows } = await pool.query(`SELECT * FROM leads WHERE ${PARTICIPANT_SQL}`);
    let leads = rows.map(leadFromRow).filter(l => TS.isParticipant(l) && TS.stageOf(l) === 'tolov');
    if (user) { const { scope } = await viewScope(pool, user); leads = leads.filter(l => leadBoard.leadInScope(scope, l)); }
    const ctx = await loadContext(pool, leads.map(l => l.activeStudentId).concat(await linkedStudents(pool, leads.map(l => l.id))));
    return leads.map(l => ({ studentId: studentIdOf(l, ctx), name: l.name, managerId: l.managerId })).filter(x => x.studentId);
}
async function insertMarks(pool, marks, source, actor) {
    let added = 0, existed = 0;
    for (const m of marks) {
        const r = await pool.query(`INSERT INTO twosix_faceid (student_id, date, source, reason, actor) VALUES ($1,$2::date,$3,'2+6 platforma',$4)
            ON CONFLICT (student_id, date) WHERE revoked_at IS NULL DO NOTHING`, [m.studentId, m.date, source, actor]);
        if (r.rowCount) added++; else existed++;
    }
    return { added, existed };
}
// (a) Platformada ko'rib, o'quvchi kartasi / oy jadvalida dars kunlarini belgilash
async function platformMark(pool, user, body = {}) {
    if (!PLATFORM_ROLES.has(roleKey(user))) throw httpError(403, "Face ID tasdiqlash: admin, boshqaruvchi yoki ROP");
    const sid = String(body.studentId || '');
    const dates = [...new Set((Array.isArray(body.dates) ? body.dates : [body.date]).map(parseDay))];
    if (!dates.length || dates.some(d => !d)) throw httpError(400, "Sana noto'g'ri");
    if (dates.some(d => d > sg.todayTashkent())) throw httpError(400, 'Kelajak sanani belgilab bo\'lmaydi');
    const mine = await platformStudents(pool, user);
    if (!mine.some(x => x.studentId === sid)) throw httpError(403, "Bu o'quvchi sizga biriktirilmagan");
    return { ok: true, ...(await insertMarks(pool, dates.map(date => ({ studentId: sid, date })), 'platform', actorName(user))) };
}
// (b) Ommaviy import: «ism, sana» qatorlari (CSV/TSV/matn) — ism bo'yicha moslash, mos kelmaganlar qaytariladi
function parseRows(text) {
    const out = []; let first = true;
    for (const raw of String(text || '').split(/\r?\n/)) {
        const line = raw.trim(); if (!line) continue;
        const parts = line.split(/[\t;,]/).map(x => x.trim()).filter(Boolean);
        const di = parts.findIndex(p => parseDay(p));
        if (di < 0) { if (!(first && /^(ism|name|f\.?i\.?sh|o'quvchi)\b/i.test(line))) out.push({ line, error: 'sana topilmadi' }); first = false; continue; }
        first = false;
        out.push({ line, name: parts.filter((_, i) => i !== di).join(' '), date: parseDay(parts[di]) });
    }
    return out;
}
function matchRows(rows, students) {
    const byName = new Map();
    for (const s of students) { const k = nameKey(s.name); byName.set(k, byName.has(k) ? null : s); }
    const ok = [], unmatched = [];
    for (const r of rows) {
        if (r.error) { unmatched.push({ line: r.line, reason: r.error }); continue; }
        if (r.studentId) { const s = students.find(x => x.studentId === r.studentId); s ? ok.push({ studentId: s.studentId, name: s.name, date: r.date }) : unmatched.push({ line: r.line || r.studentId, reason: "o'quvchi topilmadi" }); continue; }
        const s = byName.get(nameKey(r.name));
        if (s === null) unmatched.push({ line: r.line, reason: 'bir xil ismli bir nechta oʻquvchi' });
        else if (!s) unmatched.push({ line: r.line, reason: 'ism mos kelmadi' });
        else if (r.date > sg.todayTashkent()) unmatched.push({ line: r.line, reason: 'kelajak sana' });
        else ok.push({ studentId: s.studentId, name: s.name, date: r.date });
    }
    return { ok, unmatched };
}
async function platformImport(pool, user, body = {}) {
    if (!PLATFORM_ROLES.has(roleKey(user))) throw httpError(403, "Import: admin, qabulxona yoki sotuv menejeri");
    const rows = parseRows(body.text);
    if (!rows.length) throw httpError(400, "Jadval bo'sh");
    if (rows.length > 5000) throw httpError(400, 'Juda katta jadval (5000 qatordan ko\'p)');
    const { ok, unmatched } = matchRows(rows, await platformStudents(pool, user));
    const res = body.dryRun ? { added: 0, existed: 0 } : await insertMarks(pool, ok, 'import', actorName(user));
    return { ok: true, dryRun: Boolean(body.dryRun), matched: ok.length, ...res, unmatched };
}
// (c) Avtomat (brauzer/AI, har 2 soatda): servis kaliti bilan, idempotent. rows: [{ studentId? | name, date }]
async function serviceImport(pool, body = {}) {
    const list = Array.isArray(body.rows) ? body.rows.slice(0, 5000) : [];
    if (!list.length) throw httpError(400, "rows bo'sh");
    const rows = list.map(r => { const date = parseDay(r?.date); return date ? { line: `${r.name || r.studentId} ${r.date}`, name: String(r.name || ''), studentId: r.studentId ? String(r.studentId) : '', date } : { line: JSON.stringify(r).slice(0, 120), error: "sana noto'g'ri" }; });
    const { ok, unmatched } = matchRows(rows, await platformStudents(pool, null));
    return { ok: true, matched: ok.length, ...(await insertMarks(pool, ok, 'import', String(body.actor || 'Avto import').slice(0, 60))), unmatched };
}
// J2-FaceId26: foydalanuvchining 2+6 o'quvchilari — joriy oy Face ID / darslar va subsidiya
async function faceStudents(pool, user, month = sg.todayTashkent().slice(0, 7)) {
    const list = await platformStudents(pool, user);
    const ctx = await loadContext(pool, list.map(x => x.studentId));
    return { month, canMark: PLATFORM_ROLES.has(roleKey(user)), items: list.map(x => {
        const sub = subsidy(x.studentId, ctx); const m = sub?.months.find(z => z.month === month);
        return { ...x, faceLessons: m?.faceLessons ?? null, monthLessons: m?.monthLessons ?? null, subsidy: m && m.faceLessons != null && m.monthLessons && sub?.price ? Math.round(sub.price * m.faceLessons / m.monthLessons) : null, rate: sub?.rate ?? null, risk: Boolean(sub?.risk) };
    }) };
}

// Belgilar tarixi (kim, qachon, manba) — o'quvchi kartasi uchun
async function faceMarks(pool, user, studentId, month) {
    if (!PLATFORM_ROLES.has(roleKey(user)) && roleKey(user) !== 'rop') throw httpError(403, "Ruxsat yo'q");
    const { rows } = await pool.query(`SELECT id, date::text AS date, source, reason, actor, created_at, revoked_at, revoked_by, revoke_reason
        FROM twosix_faceid WHERE student_id = $1 AND ($2 = '' OR to_char(date,'YYYY-MM') = $2) ORDER BY date DESC, id DESC`, [String(studentId), /^\d{4}-\d{2}$/.test(month || '') ? month : '']);
    return { items: rows.map(r => ({ id: String(r.id), date: r.date, source: r.source, sourceLabel: { faceid: 'Face ID', manual: 'Admin (qoʻlda)', platform: '2+6 platforma', import: '2+6 platforma (import)' }[r.source], reason: r.reason, actor: r.actor, at: r.created_at, revokedAt: r.revoked_at, revokedBy: r.revoked_by, revokeReason: r.revoke_reason })) };
}

module.exports = {
    platformMark, platformImport, faceStudents, serviceImport, faceMarks, parseRows, matchRows, parseDay, nameKey,
    migrate, list, detail, setStage, setCategory, addComment, markTest,
    certs, certPhoto, addCert, deleteCert, recordFaceId, manualFaceId, revokeFaceId, setPrice, faceStats,
    subsidy, PROGRAM_MONTHS, MONTH_LABELS,
    leadFromRow, loadContext, linkedStudents, rowFor,
};
