// 2-vazifa, 4-bosqich: xodimlar jarimalari (to'liq modul) — `staff_penalties` jadvali.
//   kind: 'late'   — davomat (Face ID) bo'yicha avtomatik kechikish jarimasi, kuniga bir marta;
//         'manual' — CRM'dan qo'lda qo'yilgan jarima (sabab majburiy).
// Summa qoidasi «Bot sozlamalari» dagi `penalties` dan olinadi: kechikish chegarasidan ortiq har daqiqa uchun
// `perMinute`, ustiga `fixed`, kuniga ko'pi bilan `maxPerDay`. Jarima yozilishi botning umumiy `enabled`
// kalitiga bog'liq emas — bot o'chiq bo'lsa ham CRM'da hisob yuritiladi, faqat xabar yuborilmaydi.
// Bekor qilingan jarima o'chirilmaydi — tarix uchun `status = 'cancelled'` bo'lib qoladi.

const { pool } = require('../db');
const attendanceQuery = require('./attendanceQuery');
const davomat = require('./davomat');
const botSettings = require('./botSettings');
const { REASONS: PENALTY_REASONS, lateAmount } = require('./salaryPenaltyRules');
const { randomUUID } = require('node:crypto');
const { salaryTablesPresent, nextOpenDate, frozenPenalty, nextDay } = require('./salaryPenaltyPosting');

// 'absent' — kelmagan kun jarimasi (services/ruxsat.js), kuniga bir marta
const PENALTY_KINDS = ['late', 'manual', 'absent'];
const PENALTY_STATUSES = ['active', 'cancelled'];
const PENALTY_MAX = 100000000;

const text = (value, max) => (value === null || value === undefined || typeof value === 'object'
    ? '' : String(value).replace(/\s+/g, ' ').trim().slice(0, max));
const longText = (value, max) => (value === null || value === undefined || typeof value === 'object'
    ? '' : String(value).replace(/\r\n/g, '\n').trim().slice(0, max));

function badRequest(message, status = 400) {
    const err = new Error(message);
    err.status = status;
    return err;
}

function isDate(value) {
    const s = String(value || '');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function monthBounds(month) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(String(month || ''))) throw badRequest("Oy noto'g'ri ko'rsatilgan");
    const [y, m] = month.split('-').map(Number);
    const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
    return { start: `${month}-01`, end: `${month}-${String(last).padStart(2, '0')}` };
}

function todayTashkent(now = new Date()) {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function shiftDate(date, days) {
    const d = new Date(`${date}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}

let tableReady = null;
function ensurePenaltyTable() {
    if (!tableReady) {
        tableReady = pool.query(`
            CREATE TABLE IF NOT EXISTS staff_penalties (
                id BIGSERIAL PRIMARY KEY,
                employee_id TEXT NOT NULL,
                date DATE NOT NULL,
                salary_effective_date DATE,
                kind TEXT NOT NULL,
                amount BIGINT NOT NULL,
                minutes INTEGER,
                reason TEXT NOT NULL DEFAULT '',
                note TEXT NOT NULL DEFAULT '',
                source TEXT NOT NULL DEFAULT 'crm',
                status TEXT NOT NULL DEFAULT 'active',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                cancelled_by TEXT NOT NULL DEFAULT '',
                cancelled_at TIMESTAMPTZ,
                cancel_reason TEXT NOT NULL DEFAULT '',
                notified_at TIMESTAMPTZ
            );
            CREATE UNIQUE INDEX IF NOT EXISTS staff_penalties_late_day
                ON staff_penalties (employee_id, date) WHERE kind = 'late' AND status = 'active';
            CREATE UNIQUE INDEX IF NOT EXISTS staff_penalties_absent_day
                ON staff_penalties (employee_id, date) WHERE kind = 'absent' AND status = 'active';
            CREATE INDEX IF NOT EXISTS staff_penalties_date ON staff_penalties (date DESC);
            CREATE INDEX IF NOT EXISTS staff_penalties_employee ON staff_penalties (employee_id, date DESC);
            ALTER TABLE staff_penalties ADD COLUMN IF NOT EXISTS salary_effective_date DATE;
            ALTER TABLE staff_penalties ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ;
            CREATE INDEX IF NOT EXISTS staff_penalties_salary_date
                ON staff_penalties(employee_id,COALESCE(salary_effective_date,date)) WHERE status='active';
            CREATE INDEX IF NOT EXISTS staff_penalties_manual_unsent
                ON staff_penalties(created_at DESC) WHERE kind='manual' AND status='active'
                    AND notified_at IS NULL;
        `).catch(err => {
            tableReady = null;
            throw err;
        });
    }
    return tableReady;
}

function rowToPenalty(r) {
    const date = r.date instanceof Date
        ? `${r.date.getFullYear()}-${String(r.date.getMonth() + 1).padStart(2, '0')}-${String(r.date.getDate()).padStart(2, '0')}`
        : String(r.date).slice(0, 10);
    return {
        id: String(r.id), employeeId: r.employee_id, date,
        salaryEffectiveDate: r.salary_effective_date
            ? String(r.salary_effective_date instanceof Date
                ? r.salary_effective_date.toISOString() : r.salary_effective_date).slice(0, 10) : date,
        kind: r.kind, amount: Number(r.amount),
        minutes: r.minutes ?? null, reason: r.reason || '', note: r.note || '', source: r.source,
        status: r.status, createdBy: r.created_by || '', createdAt: r.created_at?.toISOString?.() || r.created_at,
        cancelledBy: r.cancelled_by || '', cancelledAt: r.cancelled_at?.toISOString?.() || r.cancelled_at || '',
        cancelReason: r.cancel_reason || '',
    };
}

// ── Kechikish jarimasining YAGONA qoidasi (rahbar qarori) — jarimalar ro'yxati, bot, Jarimalarim,
// maosh (salaryV2 /api/v2/salary va salaryPayroll) hammasi shu yerdan foydalanadi:
//   • sozlama yoqilgan bo'lishi (penalties.lateEnabled) VA boshlanish sanasi (lateSince) bo'lishi kerak;
//   • lateSince dan oldingi kunlar uchun kechikish jarimasi yozilmaydi va hisobga kirmaydi (orqaga qarab yo'q);
//   • admin va boshqaruvchiga (HR lavozimi yoki login roli) kechikish jarimasi hech qachon yozilmaydi/kirmaydi.
const LATE_EXEMPT_ROLES = ['admin', 'boshqaruvchi'];
// Ozod xodimlar — maosh turi (js/salaryRules.js salaryKindOf: rol + ism, /api/v2/salary va HR himoyasi bilan YAGONA
// qoida) rahbar/boshqaruvchi bo'lsa, yoki login akkaunti admin/boshqaruvchi rolida bo'lsa.
async function lateExemptIds(db = pool) {
    const { salaryKindOf, LATE_EXEMPT_KINDS } = require('../../js/salaryRules');
    const { rows } = await db.query(`SELECT e.id, e.name, e.role, u.role AS user_role FROM hr_employees e
        LEFT JOIN users u ON e.login <> '' AND LOWER(TRIM(u.email)) = LOWER(TRIM(e.login))`);
    const ids = new Set();
    for (const r of rows) if (LATE_EXEMPT_KINDS.includes(salaryKindOf(r)) || LATE_EXEMPT_ROLES.includes(r.user_role)) ids.add(String(r.id));
    return [...ids];
}
const sqlText = v => `'${String(v).replace(/'/g, "''")}'`;
const isDay = v => /^\d{4}-\d{2}-\d{2}$/.test(String(v || ''));
const lateActive = rule => Boolean(rule?.lateEnabled && isDay(rule?.lateSince));
// staff_penalties ustidagi so'rovga qo'shiladigan shart (ustunlar prefikssiz: kind, date, employee_id). Async: ozodlar ro'yxati JS qoidasidan.
async function lateSql(rule, db = pool) {
    if (!lateActive(rule)) return " AND kind <> 'late'";
    const ids = await lateExemptIds(db);
    return ` AND (kind <> 'late' OR (date >= DATE '${rule.lateSince}' AND NOT (employee_id::text = ANY(ARRAY[${ids.map(sqlText).join(',')}]::text[]))))`;
}
async function lateRule() {
    try { return (await botSettings.getBotSettings()).penalties; } catch { return null; }
}
async function lateEnabled() { return lateActive(await lateRule()); }
async function isLateExempt(employeeId) {
    if ((await lateExemptIds()).includes(String(employeeId))) return true;
    // Vaqtinchalik Face ID ozodligi (faceTempExempt) — faqat yangi jarima yozilmaydi, eski jarimalar o'zgarmaydi
    const { rows: [e] } = await pool.query('SELECT name FROM hr_employees WHERE id = $1', [String(employeeId)]).catch(() => ({ rows: [] }));
    return Boolean(e && require('./faceTempExempt').isTempExemptName(e.name));
}

// Bot sozlamalaridagi qoida bo'yicha kechikish jarimasi (botScheduler bilan bir xil formula)
async function lateAmountForEmployee(rule, employeeId, date, minutes) {
    if (rule.mode !== 'monthly-tier') return lateAmount(rule, minutes);
    await ensurePenaltyTable();
    const { rows: [row] } = await pool.query(`SELECT count(*)::int AS n FROM staff_penalties
        WHERE employee_id=$1 AND kind='late' AND status='active'
            AND date >= date_trunc('month',$2::date)::date
            AND date < (date_trunc('month',$2::date) + interval '1 month')::date
            AND date >= $3::date`,
    [employeeId, date, isDay(rule.lateSince) ? rule.lateSince : '1970-01-01']);
    return lateAmount(rule, minutes, row.n);
}

// SERIALIZABLE to'qnashuvida (40001/40P01) 3 martagacha qayta urinish
async function writePenalty(employeeId, action) {
    for (let attempt = 1; ; attempt++) {
        try { return await writePenaltyOnce(employeeId, action); }
        catch (error) {
            if (!['40001', '40P01'].includes(error.code) || attempt >= 3) throw error;
            await new Promise(r => setTimeout(r, 30 * attempt + Math.random() * 40));
        }
    }
}
async function writePenaltyOnce(employeeId, action) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN ISOLATION LEVEL SERIALIZABLE');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`salary:${employeeId}`]);
        const tables = await salaryTablesPresent(client);
        const result = await action(client, tables);
        await client.query('COMMIT');
        // Maosh hisobi (salaryV2) 60 soniya keshlanadi — jarima yozilsa/bekor qilinsa darhol yangi summa ko'rinsin
        try { require('./salaryV2').invalidate(); } catch { /* ixtiyoriy */ }
        return result;
    } catch (error) {
        await client.query('ROLLBACK').catch(() => {});
        throw error;
    } finally { client.release(); }
}

async function listPenalties({ month, employeeId = '', kind = '', status = '' } = {}) {
    await ensurePenaltyTable();
    const { start, end } = monthBounds(month || todayTashkent().slice(0, 7));
    const params = [start, end];
    const where = ['date BETWEEN $1 AND $2'];
    const lateWhere = await lateSql(await lateRule());
    where.push(`TRUE${lateWhere}`);
    if (employeeId) { params.push(employeeId); where.push(`employee_id = $${params.length}`); }
    if (PENALTY_KINDS.includes(kind)) { params.push(kind); where.push(`kind = $${params.length}`); }
    if (PENALTY_STATUSES.includes(status)) { params.push(status); where.push(`status = $${params.length}`); }
    const { rows } = await pool.query(
        `SELECT * FROM staff_penalties WHERE ${where.join(' AND ')} ORDER BY date DESC, id DESC LIMIT 2000`, params
    );
    const list = rows.map(rowToPenalty);
    const active = list.filter(p => p.status === 'active');
    const byEmployee = new Map();
    active.forEach(p => {
        const cur = byEmployee.get(p.employeeId) || { employeeId: p.employeeId, total: 0, count: 0, late: 0, manual: 0, absent: 0 };
        cur.total += p.amount;
        cur.count += 1;
        cur[p.kind] += p.amount;
        byEmployee.set(p.employeeId, cur);
    });
    return {
        month: month || todayTashkent().slice(0, 7),
        penalties: list,
        summary: {
            total: active.reduce((s, p) => s + p.amount, 0),
            count: active.length,
            late: active.filter(p => p.kind === 'late').reduce((s, p) => s + p.amount, 0),
            manual: active.filter(p => p.kind === 'manual').reduce((s, p) => s + p.amount, 0),
            absent: active.filter(p => p.kind === 'absent').reduce((s, p) => s + p.amount, 0),
            cancelled: list.filter(p => p.status === 'cancelled').length,
            byEmployee: [...byEmployee.values()].sort((a, b) => b.total - a.total),
        },
        rule: (await botSettings.getBotSettings()).penalties,
        today: todayTashkent(),
    };
}

async function addManualPenalty({ employeeId, date, amount, reason, note }, actor) {
    await ensurePenaltyTable();
    const emp = text(employeeId, 100);
    if (!emp) throw badRequest('Xodimni tanlang');
    const day = isDate(date) ? date : todayTashkent();
    if (day > todayTashkent()) throw badRequest('Kelajakdagi sana bilan jarima qo\'yib bo\'lmaydi');
    const sum = Math.round(Number(amount));
    if (!Number.isFinite(sum) || sum < 1 || sum > PENALTY_MAX) throw badRequest("Jarima summasi noto'g'ri");
    const why = PENALTY_REASONS.includes(reason) ? reason : '';
    if (!why) throw badRequest('Sababni tanlang');
    return writePenalty(emp, async (client, tables) => {
        const effectiveDate = await nextOpenDate(client, emp, day, tables);
        const { rows: [row] } = await client.query(
            `INSERT INTO staff_penalties
                (employee_id,date,salary_effective_date,kind,amount,reason,note,source,created_by)
             VALUES ($1,$2,$3::date,'manual',$4,$5,$6,'crm',$7) RETURNING *`,
            [emp, day, effectiveDate, sum, why, longText(note, 500), text(actor, 120)]);
        return rowToPenalty(row);
    });
}

async function cancelPenalty(id, reason, actor) {
    await ensurePenaltyTable();
    const why = longText(reason, 300);
    if (!why) throw badRequest('Bekor qilish sababini yozing');
    const { rows: [pointer] } = await pool.query('SELECT employee_id FROM staff_penalties WHERE id=$1', [id]);
    if (!pointer) throw badRequest('Jarima topilmadi', 404);
    return writePenalty(pointer.employee_id, async (client, tables) => {
        const { rows: [current] } = await client.query(
            "SELECT * FROM staff_penalties WHERE id=$1 AND status='active' FOR UPDATE", [id]);
        if (!current) throw badRequest('Jarima allaqachon bekor qilingan', 404);
        const frozen = await frozenPenalty(client, pointer.employee_id, id, tables);
        if (frozen && !tables.adjustments)
            throw badRequest('Jarima qaytimini yozish uchun maosh jadvali tayyor emas', 409);
        const { rows: [row] } = await client.query(
            `UPDATE staff_penalties SET status='cancelled',cancelled_by=$2,
                cancelled_at=now(),cancel_reason=$3 WHERE id=$1 RETURNING *`,
            [id, text(actor, 120), why]);
        let reversalDate = null;
        if (frozen) {
            const original = Math.abs(Number(frozen.amount));
            if (!Number.isSafeInteger(original) || original < 1)
                throw badRequest('Tasdiqlangan jarima summasini tekshiring', 409);
            const requested = todayTashkent() > nextDay(frozen.end_date)
                ? todayTashkent() : nextDay(frozen.end_date);
            reversalDate = await nextOpenDate(client, pointer.employee_id, requested, tables);
            await client.query(`INSERT INTO salary_adjustments
                (id,employee_id,effective_date,kind,amount,reason,created_by,source_penalty_id)
                VALUES($1,$2,$3::date,'penalty-reversal',$4,$5,$6,$7)`,
            [randomUUID(),pointer.employee_id,reversalDate,original,
                `Bekor qilingan jarima #${id}: ${why}`,text(actor, 120),id]);
        }
        return { ...rowToPenalty(row), reversalDate };
    });
}

// 7-bosqich: tasdiqlangan ruxsat (jumladan «Uydan ishlash») bo'lgan kun kechikish hisoblanmaydi
async function isExcusedDay(employeeId, date) {
    try {
        const { rows } = await pool.query(`SELECT 1 FROM leave_requests WHERE employee_id = $1 AND status = 'approved'
            AND $2::date BETWEEN date_from AND date_to LIMIT 1`, [String(employeeId), date]);
        if (rows.length > 0) return true;
    } catch (error) {
        if (error.code !== '42P01') throw error; // ruxsatlar jadvali hali yo'q
    }
    // Ruxsat so'rash (services/ruxsat.js): tasdiqlangan «kelmaslik» kuni yoki «Ha, ruxsat bergandim»
    return require('./ruxsat').hasApprovedAbsent(pool, employeeId, date);
}

// Kelmagan kun jarimasi — kuniga bir marta (unique index), ozodlar (admin/boshqaruvchi) uchun yozilmaydi
async function recordAbsentPenalty({ employeeId, date, amount, note = '', actor = 'Tizim' }) {
    await ensurePenaltyTable();
    if (!employeeId || !isDate(date)) return null;
    if (await isLateExempt(employeeId)) return null;
    const sum = Math.round(Number(amount));
    if (!Number.isSafeInteger(sum) || sum < 1 || sum > PENALTY_MAX) return null;
    return writePenalty(employeeId, async (client, tables) => {
        const { rows: [existing] } = await client.query(`SELECT * FROM staff_penalties WHERE employee_id=$1 AND date=$2::date
            AND kind='absent' AND status='active'`, [employeeId, date]);
        if (existing) return { ...rowToPenalty(existing), newlyCreated: false };
        const effectiveDate = await nextOpenDate(client, employeeId, date, tables);
        const { rows: [row] } = await client.query(
            `INSERT INTO staff_penalties
                (employee_id,date,salary_effective_date,kind,amount,reason,note,source,created_by)
             VALUES($1,$2,$3::date,'absent',$4,'Sababsiz kelmadi',$5,'ruxsat',$6)
             ON CONFLICT DO NOTHING RETURNING *`,
            [employeeId, date, effectiveDate, sum, longText(note, 500), text(actor, 120)]);
        return row ? { ...rowToPenalty(row), newlyCreated: true } : null;
    });
}

const clockMin = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };

// Avtomatik kechikish jarimasi — kuniga bir marta (takror chaqirilsa yangi yozuv qo'shilmaydi)
async function recordLatePenalty({ employeeId, date, minutes, amount, rule, note = '', arrivedAt = '' }) {
    await ensurePenaltyTable();
    if (!employeeId || !isDate(date) || !Number.isFinite(Number(minutes))) return null;
    // Tasdiqlangan «kech qolish» ruxsati: ruxsat vaqtigacha kelgan bo'lsa — jarima yo'q; kechroq kelsa — ruxsat vaqtidan hisoblanadi
    const until = await require('./ruxsat').lateAllowance(pool, employeeId, date);
    if (until != null) {
        const arrived = clockMin(arrivedAt);
        if (arrived == null || arrived <= until) return null;
        minutes = arrived - until;
        note = `${note} · ruxsat ${String(Math.floor(until / 60)).padStart(2, '0')}:${String(until % 60).padStart(2, '0')} gacha edi`.trim();
    }
    const r = rule || await lateRule();
    // Yoqilmagan, boshlanish sanasidan oldingi kun yoki admin/boshqaruvchi — jarima yozilmaydi
    if (!lateActive(r) || date < r.lateSince) return null;
    if (await isLateExempt(employeeId)) return null;
    if (await isExcusedDay(employeeId, date)) return null;
    return writePenalty(employeeId, async (client, tables) => {
        const { rows: [previous] } = await client.query(`SELECT * FROM staff_penalties
            WHERE employee_id=$1 AND date=$2::date AND kind='late'
            ORDER BY id DESC LIMIT 1`, [employeeId,date]);
        if (previous) return previous.status === 'active'
            ? { ...rowToPenalty(previous), newlyCreated: false } : null;
        let sum = Number(amount);
        if (rule) {
            // Charge the first registered active late once per month. A Face ID
            // mark may arrive (manual mark) later; it must not get a second first rate.
            // (was: may deliver an older punch later; it must not get a second first rate.
            // Boshlanish sanasidan oldingi (hisobga kirmaydigan) eski yozuvlar «oyda 1-chi» ni buzmasin
            const { rows: [prior] } = await client.query(`SELECT count(*)::int AS n FROM staff_penalties
                WHERE employee_id=$1 AND kind='late' AND status='active'
                    AND date >= date_trunc('month',$2::date)::date
                    AND date < (date_trunc('month',$2::date) + interval '1 month')::date
                    AND date >= $3::date`,
            [employeeId,date,r.lateSince]);
            sum = lateAmount(rule, minutes, prior.n);
        }
        if (!Number.isSafeInteger(sum) || sum < 1 || sum > PENALTY_MAX) return null;
        const effectiveDate = await nextOpenDate(client, employeeId, date, tables);
        const { rows: [row] } = await client.query(
            `INSERT INTO staff_penalties
                (employee_id,date,salary_effective_date,kind,amount,minutes,reason,note,source,created_by)
             VALUES($1,$2,$3::date,'late',$4,$5,'Kechikish',$6,'bot','Tizim')
             ON CONFLICT DO NOTHING RETURNING *`,
            [employeeId,date,effectiveDate,sum,Math.round(Number(minutes)),longText(note, 500)]);
        if (row) return { ...rowToPenalty(row), newlyCreated: true };
        const { rows: [existing] } = await client.query(`SELECT * FROM staff_penalties
            WHERE employee_id=$1 AND date=$2::date AND kind='late' AND status='active'`,
        [employeeId,date]);
        return existing ? { ...rowToPenalty(existing), newlyCreated: false } : null;
    });
}

// Bir kunlik davomatdan kechikish jarimalarini hisoblash (bot o'chiq bo'lsa ham ishlaydi)
async function recalcLatePenalties(date = todayTashkent()) {
    await ensurePenaltyTable();
    if (!isDate(date)) throw badRequest("Sana noto'g'ri");
    const rule = (await botSettings.getBotSettings()).penalties;
    if (!lateActive(rule)) return { date, created: 0, skipped: 'disabled' };
    if (date < rule.lateSince) return { date, created: 0, skipped: 'before-start' };
    if (!(await davomat.isActive())) return { date, created: 0, skipped: 'faceid' };
    const { settings, staff, dataSince } = await attendanceQuery.loadContext();
    const now = davomat.localNow();
    const ids = staff.map(s => s.trackId).filter(Boolean);
    if (!ids.length) return { date, created: 0, skipped: 'no-staff' };
    const grouped = attendanceQuery.groupMarks(await attendanceQuery.loadMarks(date, date, ids));
    let created = 0;
    for (const s of staff) {
        const summary = attendanceQuery.daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
        if (!summary?.lateMinutes || !summary.firstIn) continue;
        const row = await recordLatePenalty({
            employeeId: s.id, date, minutes: summary.lateMinutes, rule, arrivedAt: summary.firstIn,
            note: `Kelgan vaqt ${summary.firstIn}, ish boshlanishi ${summary.schedule?.start || s.schedule?.start || ''}`,
        });
        if (row?.newlyCreated) created++;
    }
    return { date, created };
}

// Har soatda: bugungi va kechagi kechikishlarni yetib olish (Face ID belgisi kechroq kelishi mumkin)
let timer = null;
function startPenaltyScheduler() {
    // Rahbar qarori: avto kechikish jarimasi doim ishlaydi (bot xabarlariga bog'liq emas). O'chirish — env 'off'.
    try { require('./ruxsat').startScheduler(pool); } catch (e) { console.warn('[ruxsat] scheduler:', e.message); }
    if (timer || process.env.PENALTY_SCHEDULER === 'off'
        || process.env.SALARY_LATE_PENALTIES === 'off') return;
    timer = setInterval(() => {
        const today = todayTashkent();
        recalcLatePenalties(today)
            .then(() => recalcLatePenalties(shiftDate(today, -1)))
            .catch(err => console.warn('[jarimalar] hisoblash:', err.message));
    }, 60 * 60 * 1000);
    if (timer.unref) timer.unref();
}

// 2-vazifa, 7-bosqich: kunlik yakun uchun — shu kundagi faol jarimalar
async function dayTotals(date = todayTashkent()) {
    await ensurePenaltyTable();
    if (!isDate(date)) throw badRequest("Sana noto'g'ri");
    const { rows } = await pool.query(
        `SELECT COALESCE(SUM(amount), 0)::bigint AS sum, COUNT(*)::int AS n FROM staff_penalties WHERE date = $1 AND status = 'active'${await lateSql(await lateRule())}`,
        [date]
    );
    return { date, sum: Number(rows[0]?.sum) || 0, count: rows[0]?.n || 0 };
}

// Bot uchun: xodimning shu oydagi jarimalari
async function employeeMonth(employeeId, month = todayTashkent().slice(0, 7)) {
    await ensurePenaltyTable();
    const { start, end } = monthBounds(month);
    const { rows } = await pool.query(
        `SELECT * FROM staff_penalties WHERE employee_id = $1 AND date BETWEEN $2 AND $3${await lateSql(await lateRule())} ORDER BY date DESC, id DESC`,
        [employeeId, start, end]
    );
    const list = rows.map(rowToPenalty);
    const active = list.filter(p => p.status === 'active');
    return { month, penalties: list, total: active.reduce((s, p) => s + p.amount, 0), count: active.length };
}

async function pendingManualNotifications() {
    await ensurePenaltyTable();
    const { rows } = await pool.query(`SELECT * FROM staff_penalties
        WHERE kind='manual' AND status='active' AND notified_at IS NULL
            AND created_at >= now() - interval '24 hours'
        ORDER BY created_at DESC,id DESC LIMIT 100`);
    return rows.map(rowToPenalty);
}

async function markManualNotificationSent(id) {
    await ensurePenaltyTable();
    if (!/^\d{1,19}$/.test(String(id))) throw badRequest('Jarima ID noto‘g‘ri');
    await pool.query(`UPDATE staff_penalties SET notified_at=now() WHERE id=$1::bigint
        AND kind='manual' AND status='active' AND notified_at IS NULL`, [id]);
}

module.exports = {
    PENALTY_KINDS, PENALTY_STATUSES, PENALTY_REASONS, PENALTY_MAX,
    ensurePenaltyTable, lateAmount, lateAmountForEmployee, listPenalties, addManualPenalty, cancelPenalty,
    recordLatePenalty, recalcLatePenalties, lateEnabled, lateSql, lateExemptIds, lateActive, lateRule, isLateExempt, LATE_EXEMPT_ROLES, isExcusedDay, startPenaltyScheduler, employeeMonth, dayTotals,
    pendingManualNotifications, markManualNotificationSent, todayTashkent, monthBounds, recordAbsentPenalty,
};
