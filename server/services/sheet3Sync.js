// 3-komanda Google Sheets — CRM → jadval (faqat o'qish uchun). 2026-12-19.
// CRM har 20 soniyada 3-komanda lidlaridan jadval qatorlarini quradi; o'zgargan bo'lsa,
// jadvaldagi Apps Script web-ilovasiga (SHEET3_WEBHOOK_URL) to'liq qatorlarni POST qiladi.
// Apps Script «O'quvchilar» varag'ini A2 dan boshlab qayta yozadi. Jadvalga qo'lda yozilmaydi.
const crypto = require('crypto');
const leadBoard = require('./leadBoard');
const twoSix = require('./twoSix');
const TS = require('../../js/twoSix');
const LS = require('../../js/leadStagesV2');

const ROP_ID = process.env.SHEET3_ROP_ID || 'hr1796814464145';
const LANG = { english: 'Ingliz tili', german: 'Nemis tili', korean: 'Koreys tili', russian: 'Rus tili', pmt: 'PMT' };
// Saralash: holat bo'yicha (Abdulloh 2026-12-19), Bekor eng oxirida («Atkaz» so'zi 2026-12-21 dan «Bekor»); ichida — yangi lid tepada
const ORDER = { "To'lov qildi": 1, 'Tasdiqlandi': 2, "Ro'yxatdan o'tdi": 3, "Ro'yxatdan o'tish kk": 4, "Bog'lanildi": 5, "Bog'lanilmoqda": 6, 'Yangi lid': 7, 'Bekor qildi': 8, 'Atkaz qildi': 8 };
const state = { timer: null, lastHash: '', lastPushAt: null, lastError: null, lastCount: 0 };

const pad = n => String(n).padStart(2, '0');
function fmtDate(v) {
    if (!v) return '';
    const s = String(v);
    let m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/); if (m) return `${m[3]}.${m[2]}.${m[1]}`;
    m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/); if (m) return `${m[1]}.${m[2]}.${m[3]}`;
    const d = new Date(typeof v === 'number' ? v : s);
    if (isNaN(d)) return s;
    const t = new Date(d.getTime() + 5 * 3600e3); // Toshkent
    return `${pad(t.getUTCDate())}.${pad(t.getUTCMonth() + 1)}.${t.getUTCFullYear()}`;
}
function fmtTime(v) {
    if (!v) return '';
    const d = new Date(v); if (isNaN(d)) return '';
    const t = new Date(d.getTime() + 5 * 3600e3);
    return `${fmtDate(v)} ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
}
const dateKey = s => { const m = String(s || '').match(/^(\d{2})\.(\d{2})\.(\d{4})/); return m ? Number(m[3] + m[2] + m[1]) : 0; };

function holatOf(lead, participant) {
    if (participant) {
        const st = TS.stageOf(lead);
        return { kutilmoqda: "Ro'yxatdan o'tish kk", otdi: "Ro'yxatdan o'tdi", tasdiqlandi: 'Tasdiqlandi', tolov: "To'lov qildi", bekor: 'Bekor qildi' }[st] || '';
    }
    if (['tolov-jarayonida', 'tolov-yopildi'].includes(lead.status) || lead.activeStudentId) return "To'lov qildi";
    if (['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'].includes(lead.status)) return 'Bekor qildi';
    if (['new', 'yangi-lidlar', 'target', 'organic'].includes(lead.status)) return 'Yangi lid';
    if (lead.status === 'boglanishga-urinilmoqda') return "Bog'lanilmoqda";
    return "Bog'lanildi";
}

async function buildRows(pool) {
    const teams = await leadBoard.getTeams(pool);
    const ids = [ROP_ID, ...(teams[ROP_ID] || [])];
    const { rows: emp } = await pool.query('SELECT id, name FROM hr_employees WHERE id = ANY($1)', [ids]);
    const names = new Map(emp.map(e => [e.id, e.name]));
    const { rows } = await pool.query('SELECT * FROM leads WHERE deleted_at IS NULL AND manager_id = ANY($1) ORDER BY created_at', [ids]);
    const leads = rows.map(r => ({ ...twoSix.leadFromRow(r), language: r.language }));
    const ctx = await twoSix.loadContext(pool, leads.map(l => l.activeStudentId).concat(await twoSix.linkedStudents(pool, leads.map(l => l.id))));
    const out = leads.map(l => {
        const participant = TS.isParticipant(l);
        const r = twoSix.rowFor(l, ctx, { showPhone: true });
        const holat = holatOf(l, participant);
        const pays = [];
        if (r.studentId) (ctx.ledger.get(r.studentId) || []).filter(e => e.kind === 'payment' && !e.voided_at)
            .sort((a, b) => a.date.localeCompare(b.date)).forEach(e => pays.push({ sum: Number(e.amount), date: fmtDate(e.date) }));
        const face = r.studentId ? (ctx.face.get(r.studentId) || []).length > 0 : false;
        const member = r.studentId ? (ctx.members.get(r.studentId) || [])[0] : null;
        const now = new Date(); const ym = `${now.getFullYear()}-${pad(now.getMonth() + 1)}`;
        const att = r.studentId ? (ctx.attendance.get(r.studentId) || []).filter(a => a.status === 'present' && a.date.startsWith(ym)).length : '';
        const [gName, sched] = String(r.group || '').split(' · ');
        const schedParts = String(sched || '').split(' ');
        const reg = fmtDate(r.registeredAt || l.twoSixRegisteredAt || '');
        const first = pays[0]?.date || '';
        const order = ORDER[holat] || 9;
        return { order, ts: new Date(l.createdAt || 0).getTime(), cells: [
            0, l.name, l.phone ? "'" + l.phone : '', LANG[l.language] || l.language || '', l.source || '', names.get(l.managerId) || '',
            reg, fmtDate(r.confirmedAt), holat, LS.STATUS_LABELS?.[l.status] || l.status || '',
            pays.reduce((a, p) => a + p.sum, 0) || '', first,
            pays[0]?.sum || '', pays[0]?.date || '', pays[1]?.sum || '', pays[1]?.date || '',
            fmtDate(member?.start_date || ''), face, gName || '', schedParts[0] || '', schedParts[1] || '', att,
            fmtTime(l.createdAt), l.firstContactAt ? fmtTime(l.firstContactAt) : '',
            l.utmCampaign || '', l.utmContent || '', l.fbLeadId ? "'" + l.fbLeadId : '', r.cancelReason || '', l.id, 0,
        ] };
    });
    out.sort((a, b) => a.order - b.order || b.ts - a.ts);
    return out.map((o, i) => { o.cells[0] = i + 1; o.cells[29] = o.order; return o.cells; });
}

async function push(pool, { force = false } = {}) {
    const url = process.env.SHEET3_WEBHOOK_URL;
    if (!url) return { skipped: true, reason: 'SHEET3_WEBHOOK_URL yo\'q' };
    const rows = await buildRows(pool);
    const hash = crypto.createHash('sha1').update(JSON.stringify(rows)).digest('hex');
    if (!force && hash === state.lastHash) return { skipped: true, reason: 'o\'zgarish yo\'q', count: rows.length };
    const res = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ rows, at: new Date().toISOString() }), redirect: 'follow' });
    const text = await res.text();
    if (!res.ok || !/"ok":\s*true/.test(text)) throw new Error(`Apps Script javobi ${res.status}: ${text.slice(0, 200)}`);
    state.lastHash = hash; state.lastPushAt = new Date().toISOString(); state.lastCount = rows.length; state.lastError = null;
    return { ok: true, count: rows.length };
}

function start(pool, everyMs = 20000) {
    if (state.timer || !process.env.SHEET3_WEBHOOK_URL) return;
    const tick = () => push(pool).catch(err => { state.lastError = { at: new Date().toISOString(), message: err.message }; console.error('[sheet3]', err.message); });
    setTimeout(tick, 10000);
    state.timer = setInterval(tick, everyMs);
}

module.exports = { buildRows, push, start, state, holatOf };
