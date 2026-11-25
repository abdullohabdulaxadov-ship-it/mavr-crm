// HR nomzodlari (Vakansiya voronkasi).
//
// Nomzodlar Telegram boti (@Mavr_HR_bot) orqali ariza to'ldiradi, bot esa
// /api/hr/webhook manziliga POST qiladi. Bu modul o'sha ma'lumotni saqlaydi,
// rasm/ovozni doimiy faylga yozadi va CRM'ning Kanban ustunlariga chiqaradi.
//
// Bosqichlar (ustunlar) js/app.js dagi HR_COLUMNS bilan AYNAN bir xil.

const path = require('path');
const fs = require('fs');
const { randomUUID } = require('crypto');
const { pool, DATA_DIR } = require('../db');

// ── Voronka bosqichlari ─────────────────────────────────────────────────────
const HR_STAGES = [
    { id: 'kandidatlar', label: 'Kandidatlar' },
    { id: 'birinchi-filtr', label: "1-filtrdan o'tdi" },
    { id: 'javob-bermadi', label: 'Javob bermadi' },
    { id: 'qayta-aloqa', label: 'Qayta aloqa' },
    { id: 'suhbat-belgilandi', label: 'Suhbat belgilandi' },
    { id: 'suhbatga-keldi', label: 'Suhbatga keldi' },
    { id: 'test', label: 'Test' },
    { id: 'yakuniy-suhbat', label: 'Yakuniy suhbat' },
    { id: 'rad-javobi', label: 'Rad javobi berganlar' },
    { id: 'filtrdan-otmadi', label: "Filtrdan o'tmaganlar" },
];
const HR_STAGE_IDS = new Set(HR_STAGES.map(s => s.id));

function normalizeStage(status) {
    return HR_STAGE_IDS.has(status) ? status : 'kandidatlar';
}

// ── Fayllar (rasm va ovozli xabar) ──────────────────────────────────────────
// Telegram havolalari vaqtinchalik — fayllar shu yerga ko'chiriladi va
// CRM'da doimiy manzil (/uploads/hr/...) sifatida ochiladi.
const HR_UPLOADS_DIR = path.join(DATA_DIR, 'uploads', 'hr');

function ensureDir() {
    if (!fs.existsSync(HR_UPLOADS_DIR)) fs.mkdirSync(HR_UPLOADS_DIR, { recursive: true });
}

const EXT_BY_KIND = { photo: '.jpg', voice: '.ogg', video: '.mp4' };

// base64 (yoki data:URL) ni faylga yozadi va ochiq URL qaytaradi.
function saveBase64File(kind, base64) {
    if (!base64) return '';
    ensureDir();
    const raw = String(base64).replace(/^data:[^;]+;base64,/, '');
    const buffer = Buffer.from(raw, 'base64');
    if (!buffer.length || buffer.length > 25 * 1024 * 1024) return '';
    const name = randomUUID() + (EXT_BY_KIND[kind] || '.bin');
    fs.writeFileSync(path.join(HR_UPLOADS_DIR, name), buffer);
    return `/uploads/hr/${name}`;
}

// ── Jadval ──────────────────────────────────────────────────────────────────
async function initHrSchema() {
    await pool.query(`
        CREATE TABLE IF NOT EXISTS hr_candidates (
            id TEXT PRIMARY KEY,
            telegram_user_id TEXT DEFAULT '',
            telegram_username TEXT DEFAULT '',
            full_name TEXT NOT NULL,
            telegram_phone TEXT DEFAULT '',
            contact_phone TEXT DEFAULT '',
            address TEXT DEFAULT '',
            birth_year TEXT DEFAULT '',
            has_laptop BOOLEAN,
            ready_for_office BOOLEAN,
            vacancy_name TEXT DEFAULT '',
            answers JSONB NOT NULL DEFAULT '{}',
            photo_url TEXT DEFAULT '',
            voice_url TEXT DEFAULT '',
            video_url TEXT DEFAULT '',
            utm_source TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'kandidatlar',
            note TEXT DEFAULT '',
            created_at TIMESTAMPTZ DEFAULT NOW(),
            updated_at TIMESTAMPTZ DEFAULT NOW()
        );
    `);
    await pool.query(`
        CREATE INDEX IF NOT EXISTS idx_hr_candidates_status_created
        ON hr_candidates(status, created_at DESC)
    `).catch(() => {});
}

function rowToCandidate(r) {
    return {
        id: r.id,
        telegramUserId: r.telegram_user_id || '',
        telegramUsername: r.telegram_username || '',
        fullName: r.full_name,
        telegramPhone: r.telegram_phone || '',
        contactPhone: r.contact_phone || '',
        address: r.address || '',
        birthYear: r.birth_year || '',
        hasLaptop: r.has_laptop,
        readyForOffice: r.ready_for_office,
        vacancyName: r.vacancy_name || '',
        answers: r.answers || {},
        photoUrl: r.photo_url || '',
        voiceUrl: r.voice_url || '',
        videoUrl: r.video_url || '',
        utmSource: r.utm_source || '',
        status: normalizeStage(r.status),
        note: r.note || '',
        createdAt: r.created_at,
        updatedAt: r.updated_at,
    };
}

async function listCandidates() {
    const { rows } = await pool.query('SELECT * FROM hr_candidates ORDER BY created_at DESC');
    return rows.map(rowToCandidate);
}

// Botdan kelgan arizani saqlaydi. Bir odam bir vakansiyaga qayta ariza
// yuborsa — eski yozuv yangilanadi (dublikat kartochka paydo bo'lmasin).
async function insertCandidate(payload = {}) {
    const fullName = String(payload.full_name || payload.fullName || '').trim();
    if (!fullName) throw new Error('Ism-familiya kerak');

    const telegramUserId = String(payload.telegram_user_id || payload.telegramUserId || '');
    const vacancyName = String(payload.vacancy_name || payload.vacancyName || '').trim();

    // Fayllar: bot base64 yuboradi (photo_base64 / voice_base64), yoki tayyor URL
    const photoUrl = payload.photo_base64 ? saveBase64File('photo', payload.photo_base64) : (payload.photo_url || '');
    const voiceUrl = payload.voice_base64 ? saveBase64File('voice', payload.voice_base64) : (payload.voice_url || '');
    const videoUrl = payload.video_base64 ? saveBase64File('video', payload.video_base64) : (payload.video_url || '');

    const fields = {
        telegram_user_id: telegramUserId,
        telegram_username: String(payload.telegram_username || '').replace(/^@/, ''),
        full_name: fullName.slice(0, 120),
        telegram_phone: String(payload.telegram_phone || '').slice(0, 24),
        contact_phone: String(payload.contact_phone || '').slice(0, 24),
        address: String(payload.address || '').slice(0, 200),
        birth_year: String(payload.birth_year || '').slice(0, 8),
        has_laptop: typeof payload.has_laptop === 'boolean' ? payload.has_laptop : null,
        ready_for_office: typeof payload.ready_for_office === 'boolean' ? payload.ready_for_office : null,
        vacancy_name: vacancyName.slice(0, 80),
        // Bot ikki xil ko'rinishda yuboradi: mashina kalitlari (answers) va
        // CRM kartochkasida o'qiladigan yorliqlar (answers_labeled) — ikkinchisi afzal.
        answers: JSON.stringify(payload.answers_labeled || payload.answers || {}),
        photo_url: photoUrl,
        voice_url: voiceUrl,
        video_url: videoUrl,
        utm_source: String(payload.utm_source || '').slice(0, 120),
    };

    if (telegramUserId && vacancyName) {
        const existing = await pool.query(
            'SELECT id FROM hr_candidates WHERE telegram_user_id = $1 AND vacancy_name = $2 LIMIT 1',
            [telegramUserId, fields.vacancy_name]
        );
        if (existing.rows.length) {
            const id = existing.rows[0].id;
            await pool.query(`
                UPDATE hr_candidates SET
                    telegram_username = $2, full_name = $3, telegram_phone = $4, contact_phone = $5,
                    address = $6, birth_year = $7, has_laptop = $8, ready_for_office = $9,
                    answers = $10::jsonb,
                    photo_url = COALESCE(NULLIF($11, ''), photo_url),
                    voice_url = COALESCE(NULLIF($12, ''), voice_url),
                    video_url = COALESCE(NULLIF($13, ''), video_url),
                    utm_source = $14, updated_at = NOW()
                WHERE id = $1
            `, [id, fields.telegram_username, fields.full_name, fields.telegram_phone, fields.contact_phone,
                fields.address, fields.birth_year, fields.has_laptop, fields.ready_for_office,
                fields.answers, fields.photo_url, fields.voice_url, fields.video_url, fields.utm_source]);
            return { id, duplicate: true };
        }
    }

    const id = randomUUID();
    await pool.query(`
        INSERT INTO hr_candidates (
            id, telegram_user_id, telegram_username, full_name, telegram_phone, contact_phone,
            address, birth_year, has_laptop, ready_for_office, vacancy_name, answers,
            photo_url, voice_url, video_url, utm_source, status
        ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12::jsonb,$13,$14,$15,$16,'kandidatlar')
    `, [id, fields.telegram_user_id, fields.telegram_username, fields.full_name, fields.telegram_phone,
        fields.contact_phone, fields.address, fields.birth_year, fields.has_laptop, fields.ready_for_office,
        fields.vacancy_name, fields.answers, fields.photo_url, fields.voice_url, fields.video_url,
        fields.utm_source]);

    return { id, duplicate: false };
}

// HR menejeri kartochkani boshqa ustunga ko'chirganda yoki izoh qo'shganda
async function updateCandidate(id, patch = {}) {
    const sets = [];
    const values = [id];
    if (patch.status !== undefined) {
        values.push(normalizeStage(patch.status));
        sets.push(`status = $${values.length}`);
    }
    if (patch.note !== undefined) {
        values.push(String(patch.note).slice(0, 2000));
        sets.push(`note = $${values.length}`);
    }
    if (!sets.length) return null;
    sets.push('updated_at = NOW()');
    const { rows } = await pool.query(
        `UPDATE hr_candidates SET ${sets.join(', ')} WHERE id = $1 RETURNING *`, values
    );
    return rows[0] ? rowToCandidate(rows[0]) : null;
}

async function deleteCandidate(id) {
    const { rows } = await pool.query('DELETE FROM hr_candidates WHERE id = $1 RETURNING id', [id]);
    return Boolean(rows[0]);
}

module.exports = {
    HR_STAGES, HR_STAGE_IDS, normalizeStage,
    initHrSchema, listCandidates, insertCandidate, updateCandidate, deleteCandidate,
    HR_UPLOADS_DIR,
};
