'use strict';
// 2026-12-13 (Abdulloh): o'quvchiga yuborilgan HAR BIR xabar CRMda yoziladi — profil «Izohlar va xabarlar» (D-O2l).
// Manba avtomatik aniqlanadi: Telegram chat_id → bot_users.student_id (o'quvchi) yoki study_parent_links (ota-ona);
// SMS telefon → students.phone (o'quvchi) yoki extra_data.parentPhone (ota-ona). Xato bo'lsa yuborishga ta'sir qilmaydi.
const { pool } = require('../db');

let ready = null;
function ensure() {
    if (!ready) ready = pool.query(`CREATE TABLE IF NOT EXISTS student_message_log (
        id BIGSERIAL PRIMARY KEY, student_id TEXT NOT NULL, channel TEXT NOT NULL, recipient TEXT NOT NULL DEFAULT 'student',
        body TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'sent', actor TEXT NOT NULL DEFAULT '', created_at TIMESTAMPTZ NOT NULL DEFAULT now());
        CREATE INDEX IF NOT EXISTS student_message_log_sid ON student_message_log (student_id, created_at DESC);`).catch(err => { ready = null; throw err; });
    return ready;
}
const plain = t => String(t || '').replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&').slice(0, 2000);
async function insert(rows, channel, body, status, actor) {
    if (!rows.length) return;
    await ensure();
    for (const r of rows) await pool.query('INSERT INTO student_message_log (student_id, channel, recipient, body, status, actor) VALUES ($1,$2,$3,$4,$5,$6)',
        [r.studentId, channel, r.recipient, plain(body), status, actor || '']);
}
async function logTelegram(chatId, text, ok = true, actor = 'Bot') {
    try {
        const id = String(chatId || '');
        if (!/^\d+$/.test(id)) return; // guruh/kanal chatlari (manfiy ID) — o'quvchiga shaxsiy emas
        const { rows: su } = await pool.query("SELECT student_id FROM bot_users WHERE chat_id = $1::bigint AND student_id <> ''", [id]).catch(() => ({ rows: [] }));
        const { rows: pl } = await pool.query('SELECT student_id FROM study_parent_links WHERE chat_id = $1::bigint AND active', [id]).catch(() => ({ rows: [] }));
        await insert([...su.map(r => ({ studentId: r.student_id, recipient: 'student' })), ...pl.map(r => ({ studentId: r.student_id, recipient: 'parent' }))], 'telegram', text, ok ? 'sent' : 'failed', actor);
    } catch { /* log ixtiyoriy */ }
}
async function logSms(phone, text, ok = true, actor = '') {
    try {
        const d = String(phone || '').replace(/\D/g, '').slice(-9); if (d.length !== 9) return;
        const { rows } = await pool.query(`SELECT id, CASE WHEN RIGHT(REGEXP_REPLACE(COALESCE(phone,''),'\\D','','g'),9) = $1 THEN 'student' ELSE 'parent' END AS recipient
            FROM students WHERE RIGHT(REGEXP_REPLACE(COALESCE(phone,''),'\\D','','g'),9) = $1 OR RIGHT(REGEXP_REPLACE(COALESCE(extra_data->>'parentPhone',''),'\\D','','g'),9) = $1 LIMIT 20`, [d]).catch(() => ({ rows: [] }));
        await insert(rows.map(r => ({ studentId: r.id, recipient: r.recipient })), 'sms', text, ok ? 'sent' : 'failed', actor);
    } catch { /* log ixtiyoriy */ }
}
async function list(studentId, limit = 200) {
    await ensure();
    const { rows } = await pool.query(`SELECT id::text, channel, recipient, body, status, actor, created_at FROM student_message_log WHERE student_id = $1 ORDER BY created_at DESC LIMIT $2`, [studentId, limit]);
    return rows.map(r => ({ id: r.id, channel: r.channel, recipient: r.recipient, body: r.body, status: r.status, actor: r.actor, createdAt: r.created_at }));
}
module.exports = { logTelegram, logSms, list, ensure };
