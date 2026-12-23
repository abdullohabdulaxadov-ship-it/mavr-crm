// Lid eslatmasi (menejer o'zi qo'ygan «Eslatma»): vaqti kelganda lidning menejeriga botdan bir marta xabar.
// Eslatma — lid izohi { type: 'follow-up-reminder', reminderAt }. Kompyuter (js/leadsV2.js) va Jamoa (leadflow.js) bir xil yozadi.
const CLOSED = new Set(['tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lid']);
const LATE_MS = 3 * 3600e3; // server/bot vaqtincha ishlamagan bo'lsa ham 3 soatgacha kechikib yuboriladi, eskisi — yo'q

const parse = v => { if (Array.isArray(v)) return v; try { const a = JSON.parse(v || '[]'); return Array.isArray(a) ? a : []; } catch { return []; } };

// Oxirgi QO'YILGAN eslatma amal qiladi (yangisi eskisini almashtiradi). Vaqti kelgan bo'lsa — o'zi, aks holda null
function dueReminder(comments, now = Date.now()) {
    const list = parse(comments).filter(c => c && c.type === 'follow-up-reminder' && c.reminderAt && !c.done && !c.reminderDone);
    if (!list.length) return null;
    const last = list.reduce((a, b) => (String(b.createdAt || '') >= String(a.createdAt || '') ? b : a));
    const at = Date.parse(last.reminderAt);
    return Number.isFinite(at) && at <= now && at > now - LATE_MS ? last : null;
}

function messageText(lead, c, escapeHtml) {
    const note = String(c.text || '').split('\n').slice(1).join('\n').trim();
    const d = String(lead.phone || '').replace(/\D/g, '');
    const phone = d ? `+${d.length === 9 ? '998' + d : d}` : '';
    return ['🔔 <b>Eslatma: bog\'lanish vaqti keldi</b>', '', `👤 <b>${escapeHtml(lead.name || 'Nomsiz')}</b>`,
        ...(phone ? [`📞 ${escapeHtml(phone)}`] : []), ...(note ? [`💬 ${escapeHtml(note.slice(0, 500))}`] : [])].join('\n');
}

async function run({ sendOnce, recipient, escapeHtml, db = require('../db').pool, now = Date.now() }) {
    const { rows } = await db.query(`SELECT id, name, phone, status, manager_id, comments FROM leads
        WHERE deleted_at IS NULL AND COALESCE(manager_id, '') <> '' AND comments::text LIKE '%follow-up-reminder%'`);
    let n = 0;
    for (const lead of rows) {
        if (CLOSED.has(lead.status)) continue;
        const c = dueReminder(lead.comments, now); if (!c) continue;
        const user = await recipient(lead.manager_id); if (!user) continue;
        if (await sendOnce('lead-followup', `${lead.id}:${c.reminderAt}`, user, messageText(lead, c, escapeHtml))) n += 1;
    }
    return n;
}

module.exports = { run, dueReminder, messageText };
