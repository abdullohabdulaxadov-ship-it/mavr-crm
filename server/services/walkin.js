// Qabulxona «Tashrif» (J-RecWalkin): markazga kelgan mijozni telefon bo'yicha topish (faqat ko'rish)
// va mas'ul menejerga xabar berish. Lid yaratish / bosqichni o'zgartirish — sotuv menejerida.
const ROLE_MENU = require('../../js/roleMenu');
const STAGES = require('../../js/leadStagesV2');
const { tashkentDate, tashkentClock } = require('./faceAttendance/time');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const ROLES = ['admin', 'boshqaruvchi', 'qabulxona'];
const access = user => { if (!ROLES.includes(ROLE_MENU.roleKeyOf(user))) throw httpError(403, "Ruxsat yo'q"); };
const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);

function visitOf(extra) {
    const e = extra || {};
    const lt = e.levelTest || {};
    if (lt.date) return { date: String(lt.date).slice(0, 10), time: String(lt.time || '').slice(0, 5) };
    const t = e.trialLessonAt || e.trialAt || '';
    if (t) { const d = new Date(t); if (!isNaN(d)) return { date: tashkentDate(d), time: tashkentClock(d) }; } // Toshkent vaqti
    return null;
}

async function lookup(pool, user, phone) {
    access(user);
    const digits = String(phone || '').replace(/\D/g, '').slice(-9);
    if (digits.length < 7) return { leads: [] };
    const { rows } = await pool.query(
        `SELECT l.id, l.name, l.phone, l.status, l.stage, l.language, l.manager_id, l.extra_data, h.name AS manager_name
           FROM leads l LEFT JOIN hr_employees h ON h.id = l.manager_id
          WHERE l.deleted_at IS NULL AND regexp_replace(COALESCE(l.phone,''), '\\D', '', 'g') LIKE $1
          ORDER BY l.updated_at DESC NULLS LAST LIMIT 5`, ['%' + digits + '%']);
    return { leads: rows.map(r => {
        const stage = r.stage || STAGES.stageOf({ ...(r.extra_data || {}), status: r.status });
        return { id: r.id, name: r.name || '—', phone: r.phone || '', stage, stageLabel: STAGES.LABELS[stage] || stage,
            language: r.language || '', managerId: r.manager_id || '', managerName: r.manager_name || '', visit: visitOf(r.extra_data) };
    }) };
}

async function notify(pool, user, leadId, actorName) {
    access(user);
    const { rows } = await pool.query(
        `SELECT l.id, l.name, l.phone, l.manager_id, h.name AS manager_name FROM leads l LEFT JOIN hr_employees h ON h.id = l.manager_id
          WHERE l.id = $1 AND l.deleted_at IS NULL`, [String(leadId || '')]);
    const lead = rows[0];
    if (!lead) throw httpError(404, 'Lid topilmadi');
    const comment = { id: 'c' + Date.now(), type: 'walkin', text: 'Markazga keldi — qabulxona xabar berdi', author: actorName || 'Qabulxona', createdAt: new Date().toISOString() };
    await pool.query(`UPDATE leads SET comments = ((CASE WHEN left(btrim(COALESCE(comments, '')), 1) = '[' THEN comments ELSE '[]' END)::jsonb || $2::jsonb)::text, updated_at = now() WHERE id = $1`, [lead.id, JSON.stringify([comment])]);
    let sent = 0;
    if (lead.manager_id) {
        try {
            const ident = require('./botIdentity');
            const tg = require('./telegramApi');
            const to = await ident.recipientByEmployeeId(lead.manager_id);
            if (to?.chat_id) { await tg.sendMessage(to.chat_id, `🏢 <b>${esc(lead.name)}</b> markazga keldi.\n📞 ${esc(lead.phone)}\nQabulxona: ${esc(actorName || '—')}`); sent = 1; }
        } catch { /* bot sozlanmagan — izoh lidda qoladi */ }
    }
    return { ok: true, sent, managerName: lead.manager_name || '' };
}

module.exports = { lookup, notify };
