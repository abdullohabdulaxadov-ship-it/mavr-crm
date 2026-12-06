'use strict';
// 7-bosqich (V2): HR — jarima qoidalari (D-H3b / J2-HRPenaltyRules), xodim «Jarimalarim» va e'tirozlar
// (D-P3 / J2-MyPenalties), jarima tarixi, xodim kartochkasi (D-H8 / J2-HRStaff) va maxfiy ma'lumotni ochish jurnali.
// Kechikish qoidasining summalari «Bot sozlamalari» → penalties dan olinadi (jarima dvigateli bilan bitta manba).
const ROLE_MENU = require('../../js/roleMenu');
const botSettings = require('./botSettings');
const penalties = require('./penalties');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const text = (v, max) => (v == null || typeof v === 'object' ? '' : String(v).replace(/\s+/g, ' ').trim().slice(0, max));
const isDate = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const ROLE_KEYS = Object.keys(ROLE_MENU.ROLES).filter(k => k !== 'admin');
const roleKey = user => ROLE_MENU.roleKeyOf(user);
const isAdmin = user => roleKey(user) === 'admin' && user?.realRole !== 'administrator';
const isHrOrAdmin = user => isAdmin(user) || roleKey(user) === 'hr';
const requireHr = user => { if (!isHrOrAdmin(user)) throw httpError(403, 'Faqat HR yoki admin'); };
const requireAdmin = user => { if (!isAdmin(user)) throw httpError(403, 'Faqat admin'); };

let ready = null;
function ensureTables(pool) {
    if (!ready) {
        ready = pool.query(`
            CREATE TABLE IF NOT EXISTS penalty_rules (
                id BIGSERIAL PRIMARY KEY,
                kind TEXT NOT NULL DEFAULT 'custom',
                title TEXT NOT NULL,
                when_text TEXT NOT NULL DEFAULT '',
                roles JSONB NOT NULL DEFAULT '[]'::jsonb,
                first_amount BIGINT NOT NULL DEFAULT 0,
                next_amount BIGINT,
                mode TEXT NOT NULL DEFAULT 'manual',
                effective_from DATE,
                active BOOLEAN NOT NULL DEFAULT true,
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX IF NOT EXISTS penalty_rules_late ON penalty_rules (kind) WHERE kind = 'late';
            CREATE TABLE IF NOT EXISTS penalty_disputes (
                id BIGSERIAL PRIMARY KEY,
                penalty_id BIGINT NOT NULL,
                employee_id TEXT NOT NULL,
                text TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'pending',
                decided_by TEXT NOT NULL DEFAULT '',
                decided_at TIMESTAMPTZ,
                decision_note TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE UNIQUE INDEX IF NOT EXISTS penalty_disputes_open ON penalty_disputes (penalty_id) WHERE status = 'pending';
            CREATE TABLE IF NOT EXISTS penalty_events (
                id BIGSERIAL PRIMARY KEY,
                penalty_id BIGINT NOT NULL,
                action TEXT NOT NULL,
                actor TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS penalty_events_p ON penalty_events (penalty_id, at);
            CREATE TABLE IF NOT EXISTS staff_sensitive_reveals (
                id BIGSERIAL PRIMARY KEY,
                employee_id TEXT NOT NULL,
                field TEXT NOT NULL,
                actor_id TEXT NOT NULL DEFAULT '',
                actor_name TEXT NOT NULL DEFAULT '',
                at TIMESTAMPTZ NOT NULL DEFAULT now()
            );
            CREATE INDEX IF NOT EXISTS staff_sensitive_reveals_e ON staff_sensitive_reveals (employee_id, at DESC);
            INSERT INTO penalty_rules (kind, title, when_text, roles, mode, created_by)
                VALUES ('late', 'Kechikish', 'Face ID «Keldim» ish boshidan +5 daqiqadan keyin', '["all"]', 'auto', 'Tizim')
                ON CONFLICT DO NOTHING;
        `).catch(err => { ready = null; throw err; });
    }
    return ready;
}

async function logEvent(pool, penaltyId, action, actor, note = '') {
    await ensureTables(pool);
    await pool.query('INSERT INTO penalty_events (penalty_id, action, actor, note) VALUES ($1,$2,$3,$4)',
        [penaltyId, action, text(actor, 120), text(note, 500)]);
}

const money = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const rolesLabel = roles => (roles || []).includes('all') || !(roles || []).length
    ? 'Hamma xodimlar' : roles.map(r => ROLE_MENU.ROLES[r] || r).join(', ');
const d10 = v => (v instanceof Date ? v.toISOString() : String(v || '')).slice(0, 10);

// Qoidalar ro'yxati: kechikish (2 qator — oyda 1-chi va keyingilari) + qo'shilgan qoidalar
async function listRules(pool) {
    await ensureTables(pool);
    const p = (await botSettings.getBotSettings()).penalties;
    const { rows } = await pool.query('SELECT * FROM penalty_rules WHERE active ORDER BY kind = \'late\' DESC, id');
    const out = [];
    for (const r of rows) {
        const roles = Array.isArray(r.roles) ? r.roles : [];
        const base = { ruleId: String(r.id), roles, rolesLabel: rolesLabel(roles), mode: r.mode, effectiveFrom: r.effective_from ? d10(r.effective_from) : '' };
        if (r.kind === 'late') {
            const grace = p.graceMinutes;
            base.rolesLabel = 'Hamma xodimlar (admin va boshqaruvchidan tashqari)';
            if (!base.effectiveFrom && p.lateSince > '2000-01-01') base.effectiveFrom = p.lateSince;
            out.push({ ...base, id: 'late-first', kind: 'late', title: 'Kechikish — oyda 1-chi', when: `Face ID «Keldim» ish boshidan +${grace} daqiqadan keyin`, amount: p.firstAmount, enabled: penalties.lateActive(p) });
            out.push({ ...base, id: 'late-next', kind: 'late', title: 'Kechikish — oyda 2-chi va keyingilar', when: 'har bir kechikish uchun', amount: p.nextAmount, enabled: penalties.lateActive(p) });
        } else {
            out.push({ ...base, id: String(r.id), kind: 'custom', title: r.title, when: r.when_text, amount: Number(r.first_amount), nextAmount: r.next_amount == null ? null : Number(r.next_amount), enabled: true });
        }
    }
    return { rules: out, lateEnabled: penalties.lateActive(p), lateSince: p.lateSince || '', lateExemptRoles: penalties.LATE_EXEMPT_ROLES, roles: ROLE_KEYS.map(k => ({ id: k, label: ROLE_MENU.ROLES[k] })) };
}

async function addRule(pool, user, body, actor) {
    requireHr(user);
    await ensureTables(pool);
    const title = text(body?.title, 120);
    if (!title) throw httpError(400, 'Qoida nomini yozing');
    const when = text(body?.when, 300);
    if (!when) throw httpError(400, 'Qachon qo\'llanishini yozing');
    let roles = Array.isArray(body?.roles) ? body.roles.map(String).filter(r => r === 'all' || ROLE_KEYS.includes(r)) : [];
    if (!roles.length || roles.includes('all')) roles = ['all'];
    const first = Math.round(Number(body?.firstAmount));
    if (!Number.isSafeInteger(first) || first < 1 || first > penalties.PENALTY_MAX) throw httpError(400, "Summa noto'g'ri");
    const nextRaw = body?.nextAmount;
    const next = nextRaw === '' || nextRaw == null ? null : Math.round(Number(nextRaw));
    if (next != null && (!Number.isSafeInteger(next) || next < 1 || next > penalties.PENALTY_MAX)) throw httpError(400, "Keyingi summa noto'g'ri");
    const mode = body?.mode === 'auto' ? 'auto' : 'manual';
    const from = isDate(body?.effectiveFrom) ? body.effectiveFrom : null;
    const { rows: [r] } = await pool.query(`INSERT INTO penalty_rules (kind, title, when_text, roles, first_amount, next_amount, mode, effective_from, created_by)
        VALUES ('custom',$1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`, [title, when, JSON.stringify(roles), first, next, mode, from, text(actor, 120)]);
    return { ok: true, id: String(r.id) };
}

async function setLateEffective(pool, user, date) {
    requireHr(user);
    await ensureTables(pool);
    if (date && !isDate(date)) throw httpError(400, "Sana noto'g'ri");
    await pool.query("UPDATE penalty_rules SET effective_from = $1 WHERE kind = 'late'", [date || null]);
    return { ok: true };
}

const appliesTo = (rule, key) => rule.roles.includes('all') || !rule.roles.length || rule.roles.includes(key);

async function employeeOfUser(pool, user) {
    return require('./faceAttendance').employeeOf(pool, user);
}

// Xodim kabineti: o'ziga tegishli qoidalar, jarimalari va e'tirozlari
async function myPenalties(pool, user, month) {
    await ensureTables(pool);
    const emp = await employeeOfUser(pool, user);
    const { rules } = await listRules(pool);
    const key = roleKey(user);
    const mine = rules.filter(r => appliesTo(r, key));
    if (!emp) return { employee: null, rules: mine, penalties: [], disputes: [], total: 0, count: 0, nextLate: null };
    const m = await penalties.employeeMonth(emp.id, /^\d{4}-\d{2}$/.test(month || '') ? month : penalties.todayTashkent().slice(0, 7));
    const ids = m.penalties.map(p => p.id);
    const disputes = ids.length ? (await pool.query('SELECT * FROM penalty_disputes WHERE penalty_id = ANY($1::bigint[]) ORDER BY id DESC', [ids])).rows.map(rowDispute) : [];
    const lateCount = m.penalties.filter(p => p.kind === 'late' && p.status === 'active').length;
    const p = (await botSettings.getBotSettings()).penalties;
    return { employee: { id: emp.id, name: emp.name }, month: m.month, rules: mine, penalties: m.penalties, disputes, total: m.total, count: m.count,
        lateCount, nextLate: penalties.lateActive(p) && !(await penalties.isLateExempt(emp.id)) ? (lateCount ? p.nextAmount : p.firstAmount) : null, payDate: require('../../js/salaryRules').payDate(m.month) };
}

const rowDispute = r => ({ id: String(r.id), penaltyId: String(r.penalty_id), employeeId: r.employee_id, text: r.text, status: r.status,
    decidedBy: r.decided_by, decidedAt: r.decided_at, decisionNote: r.decision_note, createdAt: r.created_at });

async function dispute(pool, user, penaltyId, body, actor) {
    await ensureTables(pool);
    const emp = await employeeOfUser(pool, user);
    if (!emp) throw httpError(403, 'Akkauntingiz HR xodimiga biriktirilmagan');
    const msg = text(body?.text, 1000);
    if (msg.length < 3) throw httpError(400, 'E\'tiroz matnini yozing');
    const { rows: [p] } = await pool.query("SELECT id, employee_id, status FROM staff_penalties WHERE id = $1::bigint", [String(penaltyId).replace(/\D/g, '') || '0']);
    if (!p || p.employee_id !== emp.id) throw httpError(404, 'Jarima topilmadi');
    if (p.status !== 'active') throw httpError(409, 'Jarima allaqachon bekor qilingan');
    try {
        const { rows: [r] } = await pool.query('INSERT INTO penalty_disputes (penalty_id, employee_id, text) VALUES ($1,$2,$3) RETURNING *', [p.id, emp.id, msg]);
        await logEvent(pool, p.id, 'dispute', actor, msg);
        return { ok: true, dispute: rowDispute(r) };
    } catch (e) {
        if (e.code === '23505') throw httpError(409, "Bu jarima bo'yicha e'tiroz allaqachon ko'rib chiqilmoqda");
        throw e;
    }
}

async function listDisputes(pool, user, status = 'pending') {
    requireHr(user);
    await ensureTables(pool);
    const where = ['pending', 'accepted', 'rejected'].includes(status) ? 'WHERE d.status = $1' : '';
    const { rows } = await pool.query(`SELECT d.*, p.date, p.kind, p.amount, p.reason, e.name AS employee_name
        FROM penalty_disputes d JOIN staff_penalties p ON p.id = d.penalty_id LEFT JOIN hr_employees e ON e.id = d.employee_id
        ${where} ORDER BY d.id DESC LIMIT 200`, where ? [status] : []);
    return { items: rows.map(r => ({ ...rowDispute(r), date: d10(r.date), kind: r.kind, amount: Number(r.amount), reason: r.reason, employeeName: r.employee_name || '' })) };
}

async function decide(pool, user, disputeId, body, actor) {
    requireHr(user);
    await ensureTables(pool);
    const decision = body?.decision === 'accept' ? 'accepted' : body?.decision === 'reject' ? 'rejected' : '';
    if (!decision) throw httpError(400, 'Qaror noto\'g\'ri');
    const note = text(body?.note, 300);
    if (!note) throw httpError(400, 'Qaror sababini yozing');
    const { rows: [d] } = await pool.query("SELECT * FROM penalty_disputes WHERE id = $1::bigint AND status = 'pending'", [String(disputeId).replace(/\D/g, '') || '0']);
    if (!d) throw httpError(404, "E'tiroz topilmadi yoki ko'rib chiqilgan");
    if (decision === 'accepted') await guardCancel(pool, user, d.penalty_id);
    if (decision === 'accepted') await penalties.cancelPenalty(String(d.penalty_id), `E'tiroz qabul qilindi: ${note}`, actor);
    await pool.query('UPDATE penalty_disputes SET status=$2, decided_by=$3, decided_at=now(), decision_note=$4 WHERE id=$1', [d.id, decision, text(actor, 120), note]);
    await logEvent(pool, d.penalty_id, decision === 'accepted' ? 'dispute-accepted' : 'dispute-rejected', actor, note);
    if (decision === 'accepted') await logEvent(pool, d.penalty_id, 'cancelled', actor, `E'tiroz qabul qilindi: ${note}`);
    return { ok: true, status: decision };
}

// Jarima tarixi: yaratilish, e'tirozlar, bekor qilish (xodim faqat o'zinikini ko'radi)
async function history(pool, user, penaltyId) {
    await ensureTables(pool);
    const id = String(penaltyId).replace(/\D/g, '') || '0';
    const { rows: [p] } = await pool.query('SELECT * FROM staff_penalties WHERE id = $1::bigint', [id]);
    if (!p) throw httpError(404, 'Jarima topilmadi');
    if (!isHrOrAdmin(user)) {
        const emp = await employeeOfUser(pool, user);
        if (!emp || emp.id !== p.employee_id) throw httpError(404, 'Jarima topilmadi');
    }
    const ev = (await pool.query('SELECT action, actor, note, at FROM penalty_events WHERE penalty_id = $1 ORDER BY at, id', [id])).rows;
    const items = [{ action: 'created', actor: p.created_by, note: p.kind === 'late' ? (p.note || 'Avto kechikish') : [p.reason, p.note].filter(Boolean).join(' · '), at: p.created_at }, ...ev];
    if (p.status === 'cancelled' && !ev.some(e => e.action === 'cancelled')) items.push({ action: 'cancelled', actor: p.cancelled_by, note: p.cancel_reason, at: p.cancelled_at });
    return { items };
}

// Bekor qilish: avto (kechikish) jarimani faqat HR/admin bekor qiladi; har bekor qilish tarixga yoziladi
async function guardCancel(pool, user, penaltyId) {
    const { rows: [p] } = await pool.query('SELECT kind FROM staff_penalties WHERE id = $1::bigint', [String(penaltyId).replace(/\D/g, '') || '0']);
    if (p && p.kind === 'late' && !isHrOrAdmin(user)) throw httpError(403, 'Avto jarimani faqat HR yoki admin bekor qiladi');
    // Kelmagan kun jarimasi: faqat admin va boshqaruvchi (Abdulloh, 2026-12-07)
    if (p && p.kind === 'absent' && !require('./ruxsat').canApprove(user)) throw httpError(403, 'Kelmagan kun jarimasini faqat admin yoki boshqaruvchi bekor qiladi');
}

// ── Xodim kartochkasi (D-H8 / J2-HRStaff) ───────────────────────────────────
const isMobileUA = ua => /iphone|ipad|android|mobile|jamoa/i.test(String(ua || ''));
function crmTime(sessions, now = new Date()) {
    // Har sessiyaning faol oralig'i (yaratilgan → oxirgi faollik) — joriy hafta (Du–Ya) va bugun bo'yicha
    // Kun chegarasi — Toshkent vaqti (UTC+5), server qaysi zonada bo'lishidan qat'i nazar
    const TZ = 5 * 3600000;
    const loc = new Date(now.getTime() + TZ);
    const day = new Date(Date.UTC(loc.getUTCFullYear(), loc.getUTCMonth(), loc.getUTCDate()) - TZ);
    const week = new Date(day.getTime() - ((loc.getUTCDay() + 6) % 7) * 864e5);
    const sum = from => {
        const r = { desktop: 0, mobile: 0 };
        for (const s of sessions) {
            const a = Math.max(new Date(s.created_at).getTime(), from.getTime());
            const b = Math.min(new Date(s.last_seen).getTime(), now.getTime());
            if (!(b > a)) continue;
            r[isMobileUA(s.user_agent) ? 'mobile' : 'desktop'] += Math.round((b - a) / 60000);
        }
        return r;
    };
    const w = sum(week), t = sum(day);
    if (!sessions.length || (w.desktop + w.mobile === 0)) return null;
    // Hafta kunlari (Du..Ya) bo'yicha: [kun boshi, kun oxiri) kesishmasi
    const days = [];
    for (let i = 0; i < 7; i++) {
        const a0 = new Date(week.getTime() + i * 864e5);
        const b0 = new Date(a0.getTime() + 864e5);
        const r = { desktop: 0, mobile: 0 };
        for (const s of sessions) {
            const a = Math.max(new Date(s.created_at).getTime(), a0.getTime());
            const b = Math.min(new Date(s.last_seen).getTime(), b0.getTime());
            if (b > a) r[isMobileUA(s.user_agent) ? 'mobile' : 'desktop'] += Math.round((b - a) / 60000);
        }
        days.push(r);
    }
    return { today: t, week: w, days };
}

function mask(field, v) {
    const s = String(v || '').replace(/\s/g, '');
    if (!s) return null;
    if (field === 'card') return `${s.slice(0, 4)} •••• •••• ${s.slice(-4)}`;
    if (field === 'passport') return `${s.slice(0, 2)} •••••••`;
    return '••••••••••••••';
}
const SENSITIVE = { passport: 'passport_series', card: 'card_number', pinfl: 'pinfl' };

async function staffProfile(pool, user, id) {
    requireHr(user);
    await ensureTables(pool);
    const { rows: [e] } = await pool.query('SELECT * FROM hr_employees WHERE id = $1', [String(id)]);
    if (!e) throw httpError(404, 'Xodim topilmadi');
    const month = penalties.todayTashkent().slice(0, 7);
    const salaryV2 = require('./salaryV2');
    const sal = await salaryV2.compute(pool, month).catch(() => null);
    const row = sal ? (salaryV2.maskTopPay(user, sal.rows).find(r => r.id === e.id) || null) : null;
    const u = e.login ? (await pool.query('SELECT id FROM users WHERE LOWER(email) = LOWER($1) LIMIT 1', [e.login])).rows[0] : null;
    const sessions = u ? (await pool.query('SELECT id, user_agent, ip, created_at, last_seen FROM sessions WHERE user_id = $1 ORDER BY last_seen DESC LIMIT 50', [u.id])).rows : [];
    let attendance = null;
    try {
        const davomat = require('./davomat');
        if (await davomat.isActive()) {
            const r = await require('./attendanceQuery').employeeRange(e.id, `${month}-01`, penalties.todayTashkent());
            if (r) {
                const days = r.days.filter(d => d.date <= r.today);
                const came = days.filter(d => d.firstIn);
                const avg = k => { const xs = came.map(d => d[k]).filter(Boolean).map(t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5))); if (!xs.length) return null; const m = Math.round(xs.reduce((a, b) => a + b, 0) / xs.length); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
                attendance = { came: came.length, workDays: days.filter(d => !d.isDayOff).length, late: came.filter(d => d.lateMinutes > 0).length,
                    lateMinutes: came.reduce((a, d) => a + (d.lateMinutes || 0), 0), leave: days.filter(d => d.onLeave).length, avgIn: avg('firstIn'), avgOut: avg('lastOut') };
            }
        }
    } catch { attendance = null; }
    const pen = await penalties.employeeMonth(e.id, month);
    const admin = isAdmin(user);
    const reveals = admin ? (await pool.query('SELECT field, actor_name, at FROM staff_sensitive_reveals WHERE employee_id = $1 ORDER BY at DESC LIMIT 20', [e.id])).rows : [];
    return {
        month, employee: { id: e.id, name: e.name, role: e.role, department: e.department || '', phone: e.phone || '', login: e.login || '', startDate: e.start_date || e.join_date || '', birthDate: e.birth_date || '', address: e.address || '', status: e.status || 'active', gender: ['erkak', 'ayol'].includes(e.gender) ? e.gender : '' },
        salary: row ? { kind: row.kind, hidden: !!row.hidden, gross: row.gross, penalties: row.penalties, net: row.net, breakdown: row.breakdown, payDate: sal.payDate } : null,
        crmTime: crmTime(sessions),
        sessions: sessions.map(s => ({ id: s.id, userAgent: s.user_agent, ip: s.ip, createdAt: s.created_at, lastSeen: s.last_seen, mobile: isMobileUA(s.user_agent) })),
        attendance,
        penalties: { total: pen.total, count: pen.count, items: pen.penalties },
        sensitive: Object.fromEntries(Object.entries(SENSITIVE).map(([k, col]) => [k, mask(k, e[col])])),
        reveals: reveals.map(r => ({ field: r.field, actor: r.actor_name, at: r.at })),
        can: { reveal: admin, impersonate: admin && Boolean(u), manualFace: admin, endSession: await hrManages(pool, user, e), gender: admin },
    };
}

// «Jinsi» — HR kartasida admin to'ldiradi (onlayn ofis odamchasi shunga qarab; bo'sh bo'lsa neytral)
async function setGender(pool, user, id, gender) {
    requireAdmin(user);
    const g = String(gender || '');
    if (!['erkak', 'ayol', ''].includes(g)) throw httpError(400, "Jins noto'g'ri");
    const r = await pool.query('UPDATE hr_employees SET gender = $2 WHERE id = $1', [String(id), g]);
    if (!r.rowCount) throw httpError(404, 'Xodim topilmadi');
    try { require('./officeV2')._reset(); } catch { /* ixtiyoriy */ }
    return { ok: true, gender: g };
}

async function reveal(pool, user, id, field, actor) {
    requireAdmin(user);
    await ensureTables(pool);
    const col = SENSITIVE[field];
    if (!col) throw httpError(400, "Maydon noto'g'ri");
    const { rows: [e] } = await pool.query(`SELECT id, ${col} AS v FROM hr_employees WHERE id = $1`, [String(id)]);
    if (!e) throw httpError(404, 'Xodim topilmadi');
    await pool.query('INSERT INTO staff_sensitive_reveals (employee_id, field, actor_id, actor_name) VALUES ($1,$2,$3,$4)', [e.id, field, String(user.id || ''), text(actor, 120)]);
    return { field, value: e.v || '' };
}

// HR (admin/boshqaruvchi emas) faqat oddiy xodimlarga — YAGONA qoida server/services/hrAccess.js hrCanManage
async function hrManages(pool, user, row) {
    if (isAdmin(user)) return true;
    const A = require('./hrAccess');
    return A.hrCanManage(A.fromRow(row), await A.loadAccountIndex(pool));
}

async function endSession(pool, user, id, sessionId) {
    requireHr(user);
    const { rows: [e] } = await pool.query('SELECT name, role, login, first_name, last_name FROM hr_employees WHERE id = $1', [String(id)]);
    if (!e?.login) throw httpError(404, 'Xodim topilmadi');
    if (!await hrManages(pool, user, e)) throw httpError(403, require('./hrAccess').DENY.error);
    const r = await pool.query(`DELETE FROM sessions WHERE id = $1 AND user_id = (SELECT id FROM users WHERE LOWER(email) = LOWER($2) LIMIT 1)`, [String(sessionId), e.login]);
    if (!r.rowCount) throw httpError(404, 'Sessiya topilmadi');
    return { ok: true };
}

module.exports = { setGender, ensureTables, listRules, addRule, setLateEffective, myPenalties, dispute, listDisputes, decide, history, guardCancel, logEvent,
    staffProfile, reveal, endSession, crmTime, mask, isAdmin, isHrOrAdmin, money };
