'use strict';
// Xodim / o'quvchini @mavriy_bot'ga TELEFON RAQAMISIZ ulash (Domwork @Domworkuz_bot sxemasi):
//   1) CRM'ga (yoki Student App'ga) kirgan odam bir martalik havola oladi — 15 daqiqa, 256-bit, bazada faqat hash;
//   2) Telegram'da o'z akkauntidan Start bosadi — bot shu zahoti uni CRM hisobiga ulaydi;
//   3) CRM'dagi qulf oynasi o'zi yopiladi.
// Raqam solishtirilmaydi: CRM'dagi raqam bilan Telegram raqami farq qilishi mumkin.
const { randomBytes, randomUUID, createHash } = require('node:crypto');
const { pool } = require('../db');
const qrcode = require('qrcode-generator');

const PREFIX = { user: 'ul_', student: 'sl_' };
const TTL_MIN = 15;
const hash = raw => createHash('sha256').update(raw).digest('hex');

function httpError(status, message) {
    const err = new Error(message);
    err.status = status;
    return err;
}

let schemaReady = null;
function ensureSchema() {
    if (!schemaReady) {
        schemaReady = pool.query(`
            CREATE TABLE IF NOT EXISTS bot_link_requests (
                id            TEXT PRIMARY KEY,
                account_kind  TEXT NOT NULL CHECK (account_kind IN ('user', 'student')),
                account_id    TEXT NOT NULL,
                token_hash    TEXT NOT NULL UNIQUE,
                state         TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'confirmed', 'cancelled')),
                telegram_id   BIGINT,
                telegram_name TEXT NOT NULL DEFAULT '',
                telegram_username TEXT NOT NULL DEFAULT '',
                created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
                expires_at    TIMESTAMPTZ NOT NULL,
                confirmed_at  TIMESTAMPTZ
            );
            CREATE INDEX IF NOT EXISTS bot_link_requests_owner ON bot_link_requests (account_kind, account_id, created_at DESC);
        `).catch(err => { schemaReady = null; throw err; });
    }
    return schemaReady;
}

function qrPath(text) {
    const qr = qrcode(0, 'M');
    qr.addData(String(text));
    qr.make();
    const size = qr.getModuleCount();
    let d = '';
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
    return { size, path: d };
}

// CRM yoki ilovadan: yangi bir martalik havola
async function create(kind, accountId) {
    if (!PREFIX[kind] || !accountId) throw httpError(400, 'Hisob topilmadi');
    await ensureSchema();
    const ident = require('./botIdentity');
    const person = kind === 'student' ? await ident.findPersonByStudentId(accountId) : await ident.findPersonByUserId(accountId);
    if (!person) throw httpError(404, 'CRM hisobi topilmadi');
    if (!person.active) throw httpError(403, "Hisobingiz CRM'da faol emas. Administratorga murojaat qiling.");
    const recent = (await pool.query(`
        SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE created_at > NOW() - INTERVAL '5 seconds')::int AS fast
        FROM bot_link_requests WHERE account_kind = $1 AND account_id = $2 AND created_at > NOW() - INTERVAL '1 hour'
    `, [kind, accountId])).rows[0];
    if (recent.fast || recent.total >= 60) throw httpError(429, 'Biroz kutib qayta urinib ko‘ring');
    await pool.query(`UPDATE bot_link_requests SET state = 'cancelled' WHERE account_kind = $1 AND account_id = $2 AND state = 'pending'`, [kind, accountId]);
    const raw = randomBytes(32).toString('base64url');
    const { rows } = await pool.query(`
        INSERT INTO bot_link_requests (id, account_kind, account_id, token_hash, expires_at)
        VALUES ($1, $2, $3, $4, NOW() + ($5 || ' minutes')::interval) RETURNING id, expires_at
    `, [randomUUID(), kind, accountId, hash(raw), String(TTL_MIN)]);
    const url = await require('./botGate').botLink(PREFIX[kind] + raw);
    return { url, qr: qrPath(url), expiresAt: rows[0].expires_at };
}

// /start ul_<token> yoki /start sl_<token>
function parseStart(text) {
    const m = /^\/start(?:@\w+)?\s+(ul|sl)_([A-Za-z0-9_-]{43})$/.exec(String(text || '').trim());
    return m ? { kind: m[1] === 'ul' ? 'user' : 'student', tokenHash: hash(m[2]) } : null;
}
function isLinkStart(text) {
    return /^\/start(?:@\w+)?\s+(ul|sl)_/.test(String(text || '').trim());
}

// Bot: Start bosilganda ulashni yakunlash. Natija: { ok, code, botUser }
async function claim(message) {
    const parsed = parseStart(message?.text);
    const from = message?.from || {}, chat = message?.chat || {};
    if (!parsed || chat.type !== 'private' || Number(chat.id) !== Number(from.id) || from.is_bot || message.forward_origin) {
        return { ok: false, code: 'invalid' };
    }
    await ensureSchema();
    const ident = require('./botIdentity');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query("SELECT pg_advisory_xact_lock(hashtext('mavr-bot-links'))");
        const row = (await client.query(`
            SELECT * FROM bot_link_requests
            WHERE token_hash = $1 AND account_kind = $2 AND state = 'pending' AND expires_at > NOW() FOR UPDATE
        `, [parsed.tokenHash, parsed.kind])).rows[0];
        if (!row) { await client.query('ROLLBACK'); return { ok: false, code: 'expired' }; }
        const person = row.account_kind === 'student'
            ? await ident.findPersonByStudentId(row.account_id) : await ident.findPersonByUserId(row.account_id);
        if (!person || !person.active) { await client.query('ROLLBACK'); return { ok: false, code: 'inactive' }; }

        // Shu Telegram boshqa CRM hisobiga bog'langanmi?
        const occupied = (await client.query('SELECT kind, user_id, student_id FROM bot_users WHERE telegram_id = $1', [from.id])).rows[0];
        const sameAccount = occupied && (row.account_kind === 'student'
            ? occupied.student_id === row.account_id
            : (occupied.kind !== 'student' && occupied.user_id === row.account_id));
        if (occupied && !sameAccount && (occupied.user_id || occupied.student_id)) {
            await client.query('ROLLBACK');
            return { ok: false, code: 'occupied' };
        }
        // Hisobning eski (boshqa telefondagi / bloklangan) ulanishi olib tashlanadi — yangi Telegram ustun
        if (row.account_kind === 'student') {
            await client.query("DELETE FROM bot_users WHERE student_id = $1 AND kind = 'student' AND telegram_id <> $2", [row.account_id, from.id]);
        } else {
            await client.query("DELETE FROM bot_users WHERE user_id = $1 AND kind <> 'student' AND telegram_id <> $2", [row.account_id, from.id]);
        }
        await client.query(`
            UPDATE bot_link_requests SET state = 'confirmed', confirmed_at = NOW(), telegram_id = $2, telegram_name = $3, telegram_username = $4
            WHERE id = $1
        `, [row.id, from.id, [from.first_name, from.last_name].filter(Boolean).join(' ').slice(0, 160), String(from.username || '').slice(0, 64)]);
        await client.query('COMMIT');
        const botUser = await ident.linkBotUser({
            telegramId: from.id, chatId: chat.id, phone: person.phone || '', username: from.username || '', person, method: 'token',
        });
        // Telefon bo'yicha qidiruv ishlamasligi uchun phone_key bo'shatiladi (ID bo'yicha yangilanadi)
        await pool.query("UPDATE bot_users SET phone_key = '' WHERE telegram_id = $1", [from.id]);
        require('./botGate').invalidate();
        return { ok: true, code: 'linked', botUser: { ...botUser, phone_key: '' } };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally {
        client.release();
    }
}

module.exports = { create, claim, parseStart, isLinkStart, qrPath, ensureSchema, PREFIX };
