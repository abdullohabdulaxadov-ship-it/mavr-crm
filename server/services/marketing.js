// Marketing · Target monitoringi — YAGONA hisob (Desktop D-M1, Jamoa J-Marketing / J-TargetHome, Analitika marketolog).
// Reja (targetMonitoringPlan) va kunlik sarf (targetDailyAdSpend) json_data'da; lidlar — leads jadvalidan SQL bilan,
// Sotuv statistikasi (leadBoard.funnel) bilan bir xil filtr qoidalari (buildFilters, kind=target).
const leadBoard = require('./leadBoard');
const ROLE_MENU = require('../../js/roleMenu');

// Kim ko'radi / kim kiritadi (rol kaliti roleMenu.roleKeyOf bo'yicha; boshqaruvchi → admin)
const VIEW = new Set(['admin', 'rop', 'target']);
const EDIT = new Set(['admin', 'rop', 'target']);
// SMS rassilka: faqat admin (boshqaruvchi ham shu kalitda) va targetolog
const SMS = new Set(['admin', 'target']);
const keyOf = user => ROLE_MENU.roleKeyOf(user);
const canView = user => VIEW.has(keyOf(user));
// Qabulxona administratori (realRole administrator) marketing ma'lumotini yozmaydi — eski PATCH /api/state qoidasi
const canEdit = user => EDIT.has(keyOf(user)) && user?.realRole !== 'administrator';
const canSms = user => SMS.has(keyOf(user)) && user?.realRole !== 'administrator';

// Sifatsiz hisoblanadigan holatlar — eski desktop Target paneli (TM_UNQUALIFIED_STATUSES) bilan bir xil
const UNQUALIFIED = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'sifatsiz-lidlar'];

const err = (status, message, code) => Object.assign(new Error(message), { status, code });
const isMonth = s => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(s || ''));
const isDate = s => /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(String(s || ''));
const monthNow = () => new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 7); // Toshkent
const lastDay = m => { const [y, mm] = m.split('-').map(Number); return `${m}-${String(new Date(Date.UTC(y, mm, 0)).getUTCDate()).padStart(2, '0')}`; };
const num = (v, max = 1e9) => { const n = Number(String(v ?? '').replace(',', '.')); return Number.isFinite(n) && n >= 0 && n <= max ? n : null; };
const r2 = v => Math.round(v * 100) / 100;

async function getJson(pool, key) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    const d = rows[0]?.data; return d && typeof d === 'object' && !Array.isArray(d) ? d : {};
}

async function summary(pool, user, query = {}) {
    if (!canView(user)) throw err(403, "Marketing bo'limiga ruxsat yo'q", 'MARKETING_FORBIDDEN');
    const month = isMonth(query.month) ? query.month : monthNow();
    const course = String(query.course || '');
    const [planAll, spendAll] = await Promise.all([getJson(pool, 'targetMonitoringPlan'), getJson(pool, 'targetDailyAdSpend')]);
    const p = planAll[month] || {};
    const days = Object.entries(spendAll[month] || {}).filter(([d]) => isDate(d) && d.startsWith(month))
        .map(([date, v]) => ({ date, budget: Number(v?.budget) || 0, leadCount: Number(v?.leadCount) || 0 })).sort((a, b) => b.date.localeCompare(a.date));
    const spend = r2(days.reduce((a, d) => a + d.budget, 0));
    const reportedLeads = days.reduce((a, d) => a + d.leadCount, 0);
    // Lidlar: Sotuv statistikasi bilan bir xil filtr (yaratilgan sana oralig'i, o'chirilmagan), marketing — butun markaz
    const { params, where } = leadBoard.buildFilters({ course, from: `${month}-01`, to: lastDay(month), kind: 'target' }, { all: true });
    params.push(UNQUALIFIED);
    const { rows } = await pool.query(`SELECT COUNT(*)::int AS leads,
            COUNT(*) FILTER (WHERE NOT (COALESCE(status, '') = ANY($${params.length})))::int AS qualified,
            COUNT(*) FILTER (WHERE ${leadBoard.LINKED_SQL})::int AS won
          FROM leads WHERE ${where.join(' AND ')}`, params);
    const { leads, qualified, won } = rows[0];
    // Sotuv statistikasi (D-S5 / J-AnSales) bilan aynan bir funksiya: target lidlar voronkasi, o'quvchiga aylanganlar va yopilgan summa
    const fn = await leadBoard.funnel(pool, user, { course, from: `${month}-01`, to: lastDay(month), kind: 'target' }).catch(() => null);
    const plan = {
        budget: Number(p.budget) || 0, leads: Number(p.lidSoni) || 0, qualified: Number(p.kvalLidSoni) || 0,
        qualPct: Number.isFinite(Number(p.kvalLidPct)) && p.kvalLidPct !== null && p.kvalLidPct !== '' ? Number(p.kvalLidPct) : null,
    };
    plan.cpl = plan.budget && plan.leads ? r2(plan.budget / plan.leads) : null;
    plan.cpql = plan.budget && plan.qualified ? r2(plan.budget / plan.qualified) : null;
    if (plan.qualPct === null && plan.leads && plan.qualified) plan.qualPct = Math.round(plan.qualified / plan.leads * 1000) / 10;
    return {
        month, course, currency: 'USD', canEdit: canEdit(user), canSms: canSms(user),
        plan: Object.values(p).length ? plan : null,
        fact: {
            spend, leads, qualified, won, reportedLeads,
            cpl: spend && leads ? r2(spend / leads) : null,
            cpql: spend && qualified ? r2(spend / qualified) : null,
            qualPct: leads ? Math.round(qualified / leads * 1000) / 10 : null,
            // CAC (lid → o'quvchi): sarf / o'quvchiga aylangan target lidlar
            cac: spend && won ? r2(spend / won) : null,
        },
        days,
        sales: fn ? { leads: fn.total, won: fn.won, conversion: fn.conversion, closedSum: fn.closedSum } : null,
    };
}

// Reja va kunlik sarf: bitta yozuv server tomonda birlashtiriladi (butun obyektni almashtirmaydi — parallel kiritish yo'qolmaydi)
async function mergeKey(pool, key, fn) {
    const c = await pool.connect();
    try {
        await c.query('BEGIN');
        await c.query("INSERT INTO json_data (key, data) VALUES ($1, '{}'::jsonb) ON CONFLICT (key) DO NOTHING", [key]);
        const { rows } = await c.query('SELECT data FROM json_data WHERE key = $1 FOR UPDATE', [key]);
        const cur = rows[0]?.data && typeof rows[0].data === 'object' && !Array.isArray(rows[0].data) ? rows[0].data : {};
        const next = fn(cur);
        await c.query('UPDATE json_data SET data = $2::jsonb WHERE key = $1', [key, JSON.stringify(next)]);
        await c.query('COMMIT');
        return next;
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); throw e; } finally { c.release(); }
}

async function savePlan(pool, user, body = {}) {
    if (!canEdit(user)) throw err(403, "Rejani faqat admin, ROP yoki targetolog kiritadi", 'MARKETING_READONLY');
    const month = String(body.month || '');
    if (!isMonth(month)) throw err(400, "Oy noto'g'ri (YYYY-MM)");
    const budget = num(body.budget), lidSoni = num(body.lidSoni, 1e6), kvalLidSoni = num(body.kvalLidSoni, 1e6);
    if (budget === null || lidSoni === null || kvalLidSoni === null) throw err(400, "Raqamlar noto'g'ri");
    if (!Number.isInteger(lidSoni) || !Number.isInteger(kvalLidSoni)) throw err(400, 'Lid soni butun son bo\'lishi kerak');
    if (kvalLidSoni > lidSoni && lidSoni) throw err(400, "Sifatli lid soni jami liddan ko'p bo'lmaydi");
    let kvalLidPct = body.kvalLidPct === '' || body.kvalLidPct == null ? null : num(body.kvalLidPct, 100);
    if (body.kvalLidPct !== '' && body.kvalLidPct != null && kvalLidPct === null) throw err(400, "Foiz 0–100 oralig'ida");
    if (kvalLidPct === null && lidSoni) kvalLidPct = Math.round(kvalLidSoni / lidSoni * 1000) / 10;
    await mergeKey(pool, 'targetMonitoringPlan', cur => ({ ...cur, [month]: { budget, lidSoni, kvalLidSoni, kvalLidPct, updatedAt: new Date().toISOString(), updatedBy: String(user.email || user.id || '') } }));
    return summary(pool, user, { month });
}

async function saveDaily(pool, user, body = {}) {
    if (!canEdit(user)) throw err(403, "Kunlik sarfni faqat admin, ROP yoki targetolog kiritadi", 'MARKETING_READONLY');
    const date = String(body.date || '');
    if (!isDate(date)) throw err(400, "Sana noto'g'ri");
    const today = new Date(Date.now() + 5 * 36e5).toISOString().slice(0, 10);
    if (date > today) throw err(400, 'Kelajakdagi sana uchun kiritib bo\'lmaydi');
    const budget = num(body.budget, 1e6), leadCount = num(body.leadCount, 1e5);
    if (budget === null || leadCount === null || !Number.isInteger(leadCount)) throw err(400, "Raqamlar noto'g'ri");
    const m = date.slice(0, 7);
    await mergeKey(pool, 'targetDailyAdSpend', cur => ({ ...cur, [m]: { ...(cur[m] && typeof cur[m] === 'object' ? cur[m] : {}), [date]: { budget: r2(budget), leadCount } } }));
    return summary(pool, user, { month: m, course: body.course });
}

module.exports = { summary, savePlan, saveDaily, canView, canEdit, canSms, UNQUALIFIED };
