'use strict';
// O'quvchining O'ZI (Student App, CRM o'quvchi tokeni bilan) uchun (mustaqil QA 2026-12-05):
// - whoami: token egasi (mavr-app CRM xodim demosini iframe'da ochishda token → ilova sessiyasi almashuvi uchun);
// - changePassword: faqat o'zi, joriy parol bilan; yangi parol kamida 6 belgi. Boshqa ilova sessiyalari bekor.
// - seen: ilova ochilganda «oxirgi ko'rilgan» va (birinchi marta) ulanish sanasi — yangi kirishsiz ham.
const bcrypt = require('bcryptjs');
const { deviceOf } = require('./studentAppLogin');

const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const digits = v => String(v || '').replace(/\D/g, '');

// Avtomatik/standart parol (rahbar qarori: telefonning oxirgi 4 raqami) yoki juda qisqa parol — almashtirish taklif qilinadi
function passwordChangeSuggested(password, student) {
    const p = String(password || '');
    if (p.length < 6) return true;
    const tails = [digits(student?.phone), digits(student?.login)].filter(d => d.length >= 4).map(d => d.slice(-4));
    return tails.includes(p);
}

function createService({ pool, LEAD_LANGUAGES = [], getStudentPublicId }) {
    async function row(id) {
        const { rows: [r] } = await pool.query('SELECT id, name, phone, subject, extra_data FROM students WHERE id = $1', [String(id || '')]);
        if (!r) throw fail("O'quvchi topilmadi", 404);
        return r;
    }
    async function whoami(studentId) {
        const r = await row(studentId);
        const x = r.extra_data || {};
        return { id: r.id, studentId: getStudentPublicId ? await getStudentPublicId({ id: r.id, ...x }) : r.id, name: r.name || '',
            login: x.login || '', lang: LEAD_LANGUAGES.includes(r.subject) ? r.subject : 'english', isStaffDemo: x.isStaffDemo === true };
    }
    async function changePassword(studentId, body, currentJti) {
        const cur = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
        const next = typeof body?.newPassword === 'string' ? body.newPassword : '';
        if (!cur || !next) throw fail('Joriy va yangi parolni kiriting');
        if (next.length < 6) throw fail("Yangi parol kamida 6 ta belgi bo'lsin");
        if (next.length > 128) throw fail('Parol juda uzun');
        if (next === cur) throw fail("Yangi parol joriy paroldan farq qilsin");
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            const { rows: [r] } = await client.query('SELECT id, phone, extra_data FROM students WHERE id = $1 FOR UPDATE', [String(studentId)]);
            if (!r) throw fail("O'quvchi topilmadi", 404);
            const x = r.extra_data || {};
            if (!x.passwordHash) throw fail("Bu akkauntda parol yo'q", 400);
            if (!bcrypt.compareSync(cur, x.passwordHash)) throw fail("Joriy parol noto'g'ri", 401, 'BAD_PASSWORD');
            if (passwordChangeSuggested(next, { phone: r.phone, login: x.login })) throw fail("Telefon raqamining oxirgi raqamlaridan boshqa parol tanlang");
            await client.query("UPDATE students SET extra_data = (COALESCE(extra_data, '{}'::jsonb) - 'appLoginNotice') || $2::jsonb WHERE id = $1",
                [r.id, JSON.stringify({ passwordHash: bcrypt.hashSync(next, 10), appPasswordChangedAt: new Date().toISOString() })]);
            // Boshqa qurilmalardagi sessiyalar bekor — joriy (parolni almashtirgan) sessiya qoladi
            await client.query('DELETE FROM sessions WHERE user_id = $1 AND jti IS DISTINCT FROM $2', [r.id, currentJti || null]);
            await client.query('COMMIT');
            return { ok: true };
        } catch (err) {
            await client.query('ROLLBACK').catch(() => {});
            throw err;
        } finally { client.release(); }
    }
    // Faqat haqiqiy o'quvchi (xodim demosi emas) — CRM'da «Ilovaga ulangan» holati shundan
    async function seen(studentId, userAgent) {
        const now = new Date().toISOString();
        const { rowCount } = await pool.query(`UPDATE students SET extra_data = COALESCE(extra_data, '{}'::jsonb)
            || jsonb_build_object('appLastSeen', $2::text)
            || CASE WHEN COALESCE(extra_data->>'appConnectedAt', '') = '' THEN jsonb_build_object('appConnectedAt', $2::text) ELSE '{}'::jsonb END
            || CASE WHEN COALESCE(extra_data->>'appDevice', '') = '' AND $3::text <> '' THEN jsonb_build_object('appDevice', $3::text) ELSE '{}'::jsonb END
            WHERE id = $1 AND COALESCE(extra_data->>'isStaffDemo', '') <> 'true'
              AND (COALESCE(extra_data->>'appLastSeen', '') = '' OR (extra_data->>'appLastSeen') < $4::text)`,
            [String(studentId), now, deviceOf(userAgent), new Date(Date.now() - 5 * 60 * 1000).toISOString()]);
        return { ok: true, updated: rowCount > 0 };
    }
    return { whoami, changePassword, seen };
}

module.exports = { createService, passwordChangeSuggested };
