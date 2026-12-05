// 2-vazifa, 5-bosqich: ruxsat (ta'til / kasallik / shaxsiy sabab) so'rovlari — `leave_requests` jadvali.
//
// Oqim: xodim botdan so'rov yuboradi → rahbarga tugmali xabar boradi → rahbar tasdiqlaydi yoki rad etadi
// → tasdiqlangan kunlar DAVOMATGA tushadi (HR sozlamalaridagi `leaves` ro'yxatiga yoziladi, izohda `[#id]`
// belgisi bilan) va o'sha kunlar hisobotda «Ta'tilda» bo'lib ko'rinadi.
//
// Muhim: so'rovning o'zi botning umumiy `enabled` kalitiga bog'liq emas — CRM'dan ham ruxsat berish mumkin,
// bot o'chiq bo'lsa faqat Telegram xabari yuborilmaydi. Rad etilgan yoki bekor qilingan so'rov o'chirilmaydi,
// tarixda qoladi; bekor qilinganda kunlar davomatdan olib tashlanadi.

const { pool, getHrEmployeesData } = require('../db');
const calc = require('./attendanceCalc');
const davomat = require('./davomat');
const tg = require('./telegramApi');

// Sozlamalarni o'zgartirish bitta tranzaksiyada (qatorni `FOR UPDATE` bilan qulflab) bajariladi —
// ikki rahbar bir vaqtda tasdiqlasa ham ta'til ro'yxati buzilmasin.
async function tx(fn) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const result = await fn(client);
        await client.query('COMMIT');
        return result;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

const LEAVE_KINDS = [
    { key: 'tatil', label: "Ta'til", emoji: '🏖' },
    { key: 'kasallik', label: 'Kasallik', emoji: '🤒' },
    { key: 'shaxsiy', label: 'Shaxsiy sabab', emoji: '🙏' },
    { key: 'uydan', label: 'Uydan ishlash', emoji: '🏠' },
    { key: 'boshqa', label: 'Boshqa', emoji: '📄' },
];
const LEAVE_KIND_KEYS = LEAVE_KINDS.map(k => k.key);
const LEAVE_STATUSES = ['pending', 'approved', 'rejected', 'cancelled'];
const MAX_DAYS = 90;          // bitta so'rovda ko'pi bilan shuncha kun
const MAX_PAST_DAYS = 31;     // o'tgan kunlar uchun so'rov (kasallik keyin rasmiylashtirilishi mumkin)
const MAX_AHEAD_DAYS = 400;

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

function daysBetween(from, to) {
    return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;
}

const kindLabel = key => (LEAVE_KINDS.find(k => k.key === key) || {}).label || key || '';
const kindEmoji = key => (LEAVE_KINDS.find(k => k.key === key) || {}).emoji || '📄';

// Sanani odam o'qiydigan ko'rinishda: 2026-09-30 → 30.09.2026
function prettyDate(date) {
    const [y, m, d] = String(date || '').split('-');
    return y && m && d ? `${d}.${m}.${y}` : String(date || '');
}

function rangeText(request) {
    return request.from === request.to
        ? prettyDate(request.from)
        : `${prettyDate(request.from)} — ${prettyDate(request.to)}`;
}

// Matndan sana(lar)ni o'qish: «2026-09-30», «30.09.2026», «30.09.2026 - 02.10.2026», «30.09 - 02.10»
function parseDateInput(raw, today = todayTashkent()) {
    const cleaned = String(raw || '').replace(/[—–]/g, '-').replace(/\s+/g, ' ').trim();
    if (!cleaned) return null;
    // Matndagi sanaga o'xshash bo'laklar: «2026-09-30», «30.09.2026», «30.09»
    const tokens = cleaned.match(/\d{4}-\d{2}-\d{2}|\d{1,2}[./]\d{1,2}(?:[./]\d{4})?/g) || [];
    const list = [];
    for (const part of tokens.slice(0, 2)) {
        const one = parseOneDate(part, today);
        if (!one) return null;
        list.push(one);
    }
    if (!list.length) return null;
    const from = list[0];
    const to = list[1] || list[0];
    return from <= to ? { from, to } : { from: to, to: from };
}

function parseOneDate(part, today) {
    const s = String(part || '').trim().replace(/gacha$/i, '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return isDate(s) ? s : null;
    let m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s);
    if (m) {
        const v = `${m[3]}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
        return isDate(v) ? v : null;
    }
    m = /^(\d{1,2})[./](\d{1,2})$/.exec(s);
    if (m) {
        const year = Number(String(today).slice(0, 4));
        const v = `${year}-${String(m[2]).padStart(2, '0')}-${String(m[1]).padStart(2, '0')}`;
        if (!isDate(v)) return null;
        // O'tib ketgan sana ko'rsatilsa — kelasi yil emas, shu yil (kasallikni keyin rasmiylashtirish)
        return v;
    }
    return null;
}

let tableReady = null;
function ensureLeaveTable() {
    if (!tableReady) {
        tableReady = pool.query(`
            CREATE TABLE IF NOT EXISTS leave_requests (
                id BIGSERIAL PRIMARY KEY,
                employee_id TEXT NOT NULL,
                employee_name TEXT NOT NULL DEFAULT '',
                kind TEXT NOT NULL,
                date_from DATE NOT NULL,
                date_to DATE NOT NULL,
                days INTEGER NOT NULL DEFAULT 1,
                reason TEXT NOT NULL DEFAULT '',
                status TEXT NOT NULL DEFAULT 'pending',
                source TEXT NOT NULL DEFAULT 'bot',
                created_by TEXT NOT NULL DEFAULT '',
                created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
                decided_by TEXT NOT NULL DEFAULT '',
                decided_at TIMESTAMPTZ,
                decision_note TEXT NOT NULL DEFAULT '',
                messages JSONB NOT NULL DEFAULT '[]'::jsonb
            );
            CREATE INDEX IF NOT EXISTS leave_requests_employee ON leave_requests (employee_id, date_from DESC);
            CREATE INDEX IF NOT EXISTS leave_requests_status ON leave_requests (status, date_from DESC);
        `).catch(err => {
            tableReady = null;
            throw err;
        });
    }
    return tableReady;
}

function dateOf(value) {
    if (value instanceof Date) {
        return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(value.getDate()).padStart(2, '0')}`;
    }
    return String(value || '').slice(0, 10);
}

function rowToRequest(r) {
    return {
        id: String(r.id),
        employeeId: r.employee_id,
        employeeName: r.employee_name || '',
        kind: r.kind,
        kindLabel: kindLabel(r.kind),
        from: dateOf(r.date_from),
        to: dateOf(r.date_to),
        days: Number(r.days) || 1,
        reason: r.reason || '',
        status: r.status,
        source: r.source,
        createdBy: r.created_by || '',
        createdAt: r.created_at?.toISOString?.() || r.created_at || '',
        decidedBy: r.decided_by || '',
        decidedAt: r.decided_at?.toISOString?.() || r.decided_at || '',
        decisionNote: r.decision_note || '',
    };
}

// ── Davomat bilan bog'lanish ────────────────────────────────────────────────
// Tasdiqlangan ruxsat HR sozlamalaridagi `leaves` ro'yxatiga yoziladi: davomat hisobi (attendanceCalc)
// o'sha kunlarni «Ta'tilda» deb ko'rsatadi va ular kutilgan ish kunlaridan chiqariladi.
const leaveMark = id => `[#${id}]`;

function leaveNote(request) {
    const base = [kindLabel(request.kind), request.reason].filter(Boolean).join(' · ');
    return `${base} ${leaveMark(request.id)}`.trim().slice(0, 200);
}

async function patchAttendanceLeaves(employeeId, change) {
    const settings = await tx(async client => {
        const { rows } = await client.query("SELECT data FROM json_data WHERE key = 'attendanceSettings' FOR UPDATE");
        const current = calc.normalizeAttendanceSettings(rows[0]?.data || {});
        const list = (current.leaves[employeeId] || []).map(l => ({ ...l }));
        const next = change(list) || list;
        const clean = next.filter(Boolean);
        if (clean.length) current.leaves[employeeId] = clean;
        else delete current.leaves[employeeId];
        const saved = calc.normalizeAttendanceSettings({ ...current, updatedAt: new Date().toISOString(), updatedBy: 'Ruxsat so\'rovi' });
        await client.query(`
            INSERT INTO json_data (key, data) VALUES ('attendanceSettings', $1::jsonb)
            ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data
        `, [JSON.stringify(saved)]);
        return saved;
    });
    davomat.bus.emit('event', { type: 'settings' });
    return settings;
}

function addLeaveToAttendance(request) {
    return patchAttendanceLeaves(request.employeeId, list => {
        const mark = leaveMark(request.id);
        const rest = list.filter(l => !String(l.note || '').includes(mark));
        rest.push({ from: request.from, to: request.to, note: leaveNote(request) });
        return rest;
    });
}

function removeLeaveFromAttendance(request) {
    return patchAttendanceLeaves(request.employeeId, list => {
        const mark = leaveMark(request.id);
        return list.filter(l => !String(l.note || '').includes(mark));
    });
}

// ── So'rovlar ───────────────────────────────────────────────────────────────
async function employeeName(employeeId) {
    try {
        const list = await getHrEmployeesData();
        const found = (Array.isArray(list) ? list : []).find(e => e && String(e.id) === String(employeeId));
        if (!found) return '';
        return String(found.name || [found.firstName, found.lastName].filter(Boolean).join(' ') || '');
    } catch {
        return '';
    }
}

function validateInput(body, { requireReason = true } = {}) {
    const employeeId = text(body.employeeId, 100);
    if (!employeeId) throw badRequest('Xodim tanlanmagan');
    const kind = text(body.kind, 30) || 'tatil';
    if (!LEAVE_KIND_KEYS.includes(kind)) throw badRequest("Ruxsat turi noto'g'ri");
    const from = text(body.from, 10);
    const to = text(body.to, 10) || from;
    if (!isDate(from) || !isDate(to)) throw badRequest("Sana noto'g'ri");
    if (from > to) throw badRequest("Boshlanish sanasi tugash sanasidan keyin bo'lmasin");
    const days = daysBetween(from, to);
    if (days > MAX_DAYS) throw badRequest(`Bitta so'rovda ko'pi bilan ${MAX_DAYS} kun`);
    const today = todayTashkent();
    if (from < shiftDate(today, -MAX_PAST_DAYS)) throw badRequest("Juda eski sana — HR bilan bevosita hal qiling");
    if (from > shiftDate(today, MAX_AHEAD_DAYS)) throw badRequest("Sana juda uzoq kelajakda");
    const reason = longText(body.reason, 500);
    if (requireReason && reason.length < 3) throw badRequest('Sababni yozing');
    return { employeeId, kind, from, to, days, reason };
}

// Tasdiqlangan ruxsatlar bilan kesishishni tekshirish
async function overlapping(employeeId, from, to, exceptId = null) {
    await ensureLeaveTable();
    const { rows } = await pool.query(`
        SELECT * FROM leave_requests
        WHERE employee_id = $1 AND status = 'approved' AND date_from <= $3 AND date_to >= $2
          AND ($4::bigint IS NULL OR id <> $4)
        ORDER BY date_from LIMIT 1
    `, [employeeId, from, to, exceptId]);
    return rows[0] ? rowToRequest(rows[0]) : null;
}

async function createRequest(body, { source = 'crm', createdBy = '', status = 'pending' } = {}) {
    await ensureLeaveTable();
    const input = validateInput(body, { requireReason: source === 'bot' });
    if (!LEAVE_STATUSES.includes(status)) throw badRequest("Holat noto'g'ri");
    const clash = await overlapping(input.employeeId, input.from, input.to);
    if (clash) throw badRequest(`Bu kunlarga ruxsat allaqachon berilgan (${rangeText(clash)})`);
    if (status === 'pending') {
        const { rows: dup } = await pool.query(
            "SELECT id FROM leave_requests WHERE employee_id = $1 AND status = 'pending' AND date_from = $2 AND date_to = $3",
            [input.employeeId, input.from, input.to]);
        if (dup[0]) throw badRequest("Bu kunlar uchun so'rovingiz allaqachon ko'rib chiqilmoqda");
    }
    const name = await employeeName(input.employeeId);
    const decided = status !== 'pending';
    const { rows } = await pool.query(`
        INSERT INTO leave_requests (employee_id, employee_name, kind, date_from, date_to, days, reason, status, source, created_by, decided_by, decided_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, ${decided ? 'now()' : 'NULL'})
        RETURNING *
    `, [input.employeeId, name, input.kind, input.from, input.to, input.days, input.reason, status, source,
        text(createdBy, 120), decided ? text(createdBy, 120) : '']);
    const request = rowToRequest(rows[0]);
    if (request.status === 'approved') await addLeaveToAttendance(request);
    return request;
}

async function getRequest(id) {
    await ensureLeaveTable();
    if (!/^\d+$/.test(String(id || ''))) throw badRequest("So'rov topilmadi", 404);
    const { rows } = await pool.query('SELECT * FROM leave_requests WHERE id = $1', [id]);
    if (!rows[0]) throw badRequest("So'rov topilmadi", 404);
    return rowToRequest(rows[0]);
}

// Qaror: faqat «kutilmoqda» holatidagi so'rov uchun (ikki rahbar bir vaqtda bossa — birinchisi yutadi)
async function decideRequest(id, { status, actor = '', note = '' }) {
    await ensureLeaveTable();
    if (!['approved', 'rejected'].includes(status)) throw badRequest("Qaror noto'g'ri");
    if (!/^\d+$/.test(String(id || ''))) throw badRequest("So'rov topilmadi", 404);
    const before = await getRequest(id);
    if (status === 'approved') {
        const clash = await overlapping(before.employeeId, before.from, before.to, Number(id));
        if (clash) throw badRequest(`Bu kunlarga ruxsat allaqachon berilgan (${rangeText(clash)})`);
    }
    const { rows } = await pool.query(`
        UPDATE leave_requests
        SET status = $2, decided_by = $3, decided_at = now(), decision_note = $4
        WHERE id = $1 AND status = 'pending'
        RETURNING *
    `, [id, status, text(actor, 120), longText(note, 500)]);
    if (!rows[0]) throw badRequest("Bu so'rov bo'yicha qaror allaqachon qabul qilingan", 409);
    const request = rowToRequest(rows[0]);
    if (status === 'approved') await addLeaveToAttendance(request);
    return request;
}

// Bekor qilish: kutilayotgan so'rovni xodimning o'zi ham, tasdiqlanganini rahbar ham bekor qila oladi
async function cancelRequest(id, { actor = '', reason = '' } = {}) {
    await ensureLeaveTable();
    if (!/^\d+$/.test(String(id || ''))) throw badRequest("So'rov topilmadi", 404);
    const { rows } = await pool.query(`
        UPDATE leave_requests
        SET status = 'cancelled', decided_by = $2, decided_at = now(), decision_note = $3
        WHERE id = $1 AND status IN ('pending', 'approved')
        RETURNING *
    `, [id, text(actor, 120), longText(reason, 500)]);
    if (!rows[0]) throw badRequest("Bu so'rovni bekor qilib bo'lmaydi", 409);
    const request = rowToRequest(rows[0]);
    await removeLeaveFromAttendance(request);
    return request;
}

async function listRequests({ month = '', status = '', employeeId = '', kind = '' } = {}) {
    await ensureLeaveTable();
    const where = [];
    const params = [];
    if (month) {
        const { start, end } = monthBounds(month);
        params.push(start, end);
        where.push(`(date_from <= $${params.length} AND date_to >= $${params.length - 1})`);
    }
    if (status) {
        if (!LEAVE_STATUSES.includes(status)) throw badRequest("Holat noto'g'ri");
        params.push(status);
        where.push(`status = $${params.length}`);
    }
    if (employeeId) {
        params.push(employeeId);
        where.push(`employee_id = $${params.length}`);
    }
    if (kind) {
        if (!LEAVE_KIND_KEYS.includes(kind)) throw badRequest("Tur noto'g'ri");
        params.push(kind);
        where.push(`kind = $${params.length}`);
    }
    const { rows } = await pool.query(`
        SELECT * FROM leave_requests
        ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
        ORDER BY (status = 'pending') DESC, date_from DESC, id DESC
        LIMIT 500
    `, params);
    const requests = rows.map(rowToRequest);
    // Kutilayotganlar — qaysi oyda bo'lishidan qat'i nazar, doskada ko'rinsin
    const { rows: pendingRows } = await pool.query(
        "SELECT * FROM leave_requests WHERE status = 'pending' ORDER BY date_from, id LIMIT 200");
    const pending = pendingRows.map(rowToRequest);
    const summary = {
        pending: pending.length,
        approved: requests.filter(r => r.status === 'approved').length,
        rejected: requests.filter(r => r.status === 'rejected').length,
        cancelled: requests.filter(r => r.status === 'cancelled').length,
        days: requests.filter(r => r.status === 'approved').reduce((s, r) => s + r.days, 0),
    };
    return { requests, pending, summary, kinds: LEAVE_KINDS };
}

// 2-vazifa, 7-bosqich: kunlik yakun uchun — bugun ta'tilda kim bor, javob kutayotgan so'rovlar
async function daySummary(date = todayTashkent()) {
    await ensureLeaveTable();
    const [onLeave, pending] = await Promise.all([
        pool.query("SELECT employee_id, employee_name, kind FROM leave_requests WHERE status = 'approved' AND date_from <= $1 AND date_to >= $1 ORDER BY employee_name", [date]),
        pool.query("SELECT COUNT(*)::int AS n FROM leave_requests WHERE status = 'pending'"),
    ]);
    return {
        date,
        onLeave: onLeave.rows.map(r => ({ employeeId: r.employee_id, name: r.employee_name || r.employee_id, kind: r.kind, kindLabel: kindLabel(r.kind) })),
        pending: pending.rows[0]?.n || 0,
    };
}

// Bot uchun: xodimning oxirgi so'rovlari
async function employeeRequests(employeeId, limit = 5) {
    await ensureLeaveTable();
    const { rows } = await pool.query(
        'SELECT * FROM leave_requests WHERE employee_id = $1 ORDER BY id DESC LIMIT $2',
        [employeeId, Math.min(20, Math.max(1, Number(limit) || 5))]);
    return rows.map(rowToRequest);
}

// Rahbarga yuborilgan xabarlarni eslab qolish — qaror qabul qilinganda o'sha xabarlar tahrirlanadi
async function rememberMessages(id, messages) {
    await ensureLeaveTable();
    const clean = (Array.isArray(messages) ? messages : [])
        .filter(m => m && m.chatId && m.messageId)
        .slice(0, 20)
        .map(m => ({ chatId: String(m.chatId), messageId: Number(m.messageId) }));
    if (!clean.length) return [];
    const { rows } = await pool.query('UPDATE leave_requests SET messages = $2::jsonb WHERE id = $1 RETURNING messages', [id, JSON.stringify(clean)]);
    return rows[0]?.messages || [];
}

async function listMessages(id) {
    await ensureLeaveTable();
    const { rows } = await pool.query('SELECT messages FROM leave_requests WHERE id = $1', [id]);
    return Array.isArray(rows[0]?.messages) ? rows[0].messages : [];
}

// ── Telegram xabarlari ──────────────────────────────────────────────────────
// Qaror qayerda qabul qilinishidan qat'i nazar (CRM yoki bot tugmasi) xodimga bitta xil xabar boradi
// va rahbarlarga yuborilgan tugmali xabarlar «qaror qabul qilindi» ko'rinishiga o'tadi.
const esc = value => tg.escapeHtml(value ?? '');

function decisionText(request) {
    const head = { approved: '✅ <b>Ruxsat tasdiqlandi</b>', rejected: '❌ <b>Ruxsat rad etildi</b>', cancelled: '🚫 <b>Ruxsat bekor qilindi</b>' };
    const lines = [
        head[request.status] || '<b>Ruxsat so\'rovi</b>',
        '',
        `Tur: <b>${kindEmoji(request.kind)} ${esc(kindLabel(request.kind))}</b>`,
        `Sanalar: <b>${rangeText(request)}</b> (${request.days} kun)`,
    ];
    if (request.decidedBy) lines.push(`Kim: ${esc(request.decidedBy)}`);
    if (request.decisionNote) lines.push(`Izoh: ${esc(request.decisionNote)}`);
    if (request.status === 'approved') lines.push('', 'Bu kunlar davomatda «Ta\'tilda» bo\'lib belgilanadi.');
    return lines.join('\n');
}

// Rahbarlardagi tugmali xabarning yakuniy ko'rinishi (qaror qayerda qabul qilinganidan qat'i nazar bir xil)
function summaryText(request) {
    const head = {
        pending: "⏳ Ko'rib chiqilmoqda", approved: '✅ Tasdiqlandi',
        rejected: '❌ Rad etildi', cancelled: '🚫 Bekor qilindi',
    }[request.status] || '';
    return [
        `${kindEmoji(request.kind)} <b>${esc(request.employeeName || request.employeeId)}</b> — ${esc(kindLabel(request.kind))}`,
        `Sanalar: <b>${rangeText(request)}</b> (${request.days} kun)`,
        request.reason ? `Sabab: ${esc(request.reason)}` : '',
        '',
        `${head}${request.decidedBy ? ` — ${esc(request.decidedBy)}` : ''}${request.decisionNote ? ` · ${esc(request.decisionNote)}` : ''}`,
    ].filter(Boolean).join('\n');
}

async function notifyDecision(request) {
    try {
        const botSettings = require('./botSettings');
        const settings = await botSettings.getBotSettings();
        if (!settings.enabled || !settings.notify.leaveRequests) return false;
        const tg = require('./telegramApi');
        if (!tg.isConfigured()) return false;
        const ident = require('./botIdentity');
        const user = await ident.recipientByEmployeeId(request.employeeId);
        if (!user?.chat_id) return false;
        await tg.sendMessage(user.chat_id, decisionText(request));
        return true;
    } catch (err) {
        console.warn('[ruxsat] xabar yuborilmadi:', err.message);
        return false;
    }
}

// Rahbarlardagi tugmali xabarni yakuniy ko'rinishga o'tkazish (tugmalar olib tashlanadi)
async function closeApproverMessages(request, summaryHtml) {
    try {
        const tg = require('./telegramApi');
        if (!tg.isConfigured()) return 0;
        const messages = await listMessages(request.id);
        let done = 0;
        for (const m of messages) {
            try {
                await tg.editMessageText(m.chatId, m.messageId, summaryHtml, { reply_markup: { inline_keyboard: [] } });
                done += 1;
            } catch { /* xabar o'chirilgan yoki eskirgan bo'lishi mumkin */ }
        }
        return done;
    } catch {
        return 0;
    }
}

// CRM'da qabul qilingan qaror: xodimga xabar (sozlama bo'yicha) + rahbarlardagi tugmali xabarni yopish
async function announceDecision(request) {
    const [notified] = await Promise.all([
        notifyDecision(request),
        closeApproverMessages(request, summaryText(request)),
    ]);
    return notified;
}

// Tasdiqlangan ruxsat kunlariga avval yozilgan avto kechikish jarimasi bekor qilinadi (ruxsatli kun — jarima yo'q).
// Yagona joy: CRM (routes/leaves.js) va @mavriy_bot (botHandlers.applyLeaveDecision) ikkalasi shuni chaqiradi.
// Har bekor qilish penalty_events tarixiga ham yoziladi (Jamoa «Jarima tarixi»da ko'rinadi).
const LEAVE_LATE_CANCEL_REASON = 'Ruxsat tasdiqlandi — kechikish hisoblanmaydi';
async function cancelLateForApprovedLeave(request, actor) {
    if (request?.status !== 'approved' || !request.employeeId || !request.from) return [];
    const penalties = require('./penalties');
    const { rows } = await pool.query(`SELECT id FROM staff_penalties WHERE employee_id = $1 AND kind = 'late' AND status = 'active'
        AND date BETWEEN $2::date AND $3::date`, [String(request.employeeId), request.from, request.to || request.from]).catch(() => ({ rows: [] }));
    const done = [];
    for (const r of rows) {
        try {
            await penalties.cancelPenalty(String(r.id), LEAVE_LATE_CANCEL_REASON, actor || 'Tizim');
            done.push(String(r.id));
            await require('./hrV2').logEvent(pool, r.id, 'cancelled', actor || 'Tizim', `${LEAVE_LATE_CANCEL_REASON} (ruxsat #${request.id})`)
                .catch(e => console.error('[leaves] late cancel event', e.message));
        } catch (e) { console.error('[leaves] late cancel', e.message); }
    }
    return done;
}

module.exports = {
    cancelLateForApprovedLeave,
    LEAVE_KINDS,
    LEAVE_KIND_KEYS,
    LEAVE_STATUSES,
    MAX_DAYS,
    kindLabel,
    kindEmoji,
    prettyDate,
    rangeText,
    parseDateInput,
    monthBounds,
    todayTashkent,
    shiftDate,
    daysBetween,
    ensureLeaveTable,
    createRequest,
    getRequest,
    decideRequest,
    cancelRequest,
    listRequests,
    daySummary,
    employeeRequests,
    overlapping,
    rememberMessages,
    listMessages,
    addLeaveToAttendance,
    removeLeaveFromAttendance,
    decisionText,
    summaryText,
    notifyDecision,
    closeApproverMessages,
    announceDecision,
};
