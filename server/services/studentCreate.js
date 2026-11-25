'use strict';
const { randomBytes } = require('node:crypto');

const fail = (message, status = 400, code, matches) => Object.assign(new Error(message),
    { status, ...(code ? { code } : {}), ...(matches ? { matches } : {}) });
const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
const sameIds = (a, b) => a.length === b.length && a.every((id, index) => id === b[index]);

function parseInput(body) {
    if (!body || typeof body !== 'object' || Array.isArray(body)
        || Object.keys(body).some(key => !['name', 'phone', 'courseId', 'requestKey', 'acknowledgedStudentIds'].includes(key))) {
        throw fail('O‘quvchi yaratish ma’lumotlari noto‘g‘ri');
    }
    const name = typeof body.name === 'string' ? body.name.trim() : '';
    if (!name || name.length > 120 || /[\x00-\x1f\x7f]/.test(name) || !validId(body.courseId)
        || typeof body.requestKey !== 'string' || !/^[A-Za-z0-9_-]{16,100}$/.test(body.requestKey)) {
        throw fail('O‘quvchi yaratish ma’lumotlari noto‘g‘ri');
    }
    const phoneText = typeof body.phone === 'string' ? body.phone.trim() : '';
    const digits = phoneText.replace(/\D/g, '');
    if (!/^[+\d ()-]+$/.test(phoneText) || phoneText.includes('+') && !phoneText.startsWith('+')
        || (phoneText.match(/\+/g) || []).length > 1 || !/^(?:998)?\d{9}$/.test(digits)
        || digits.length === 12 && !digits.startsWith('998')) {
        throw fail('Telefon raqami noto‘g‘ri');
    }
    const acknowledgedStudentIds = body.acknowledgedStudentIds === undefined ? [] : body.acknowledgedStudentIds;
    if (!Array.isArray(acknowledgedStudentIds) || acknowledgedStudentIds.length > 10
        || acknowledgedStudentIds.some(id => !validId(id))
        || new Set(acknowledgedStudentIds).size !== acknowledgedStudentIds.length) {
        throw fail('Telefon mosliklari tasdig‘i noto‘g‘ri');
    }
    return { name, phone: '+998' + digits.slice(-9), courseId: body.courseId, requestKey: body.requestKey,
        acknowledgedStudentIds: [...acknowledgedStudentIds].sort() };
}

function createService({ pool }) {
    async function create(body, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!['admin', 'rop', 'boshliq'].includes(user.role) || !validId(user.id)) {
            throw fail('O‘quvchi yaratishga ruxsat yo‘q', 403);
        }
        const input = parseInput(body);
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const { rows: existing } = await client.query(`SELECT id,name,phone,subject,extra_data FROM students
                WHERE extra_data->>'createKey'=$1 FOR UPDATE`, [input.requestKey]);
            if (existing.length) {
                const row = existing[0];
                if (existing.length !== 1 || row.extra_data?.createdBy !== user.id || row.name !== input.name
                    || row.phone !== input.phone || row.extra_data?.courseId !== input.courseId) {
                    throw fail('Bu yaratish kaliti boshqa o‘quvchiga tegishli', 409, 'CREATE_KEY_CONFLICT');
                }
                await client.query('COMMIT');
                return { student: { id: row.id, name: row.name, phone: row.phone, lifecycle: 'unassigned' }, unchanged: true };
            }
            const { rows: [settings] } = await client.query("SELECT data FROM json_data WHERE key='studySettings'");
            const course = Array.isArray(settings?.data?.courses)
                ? settings.data.courses.find(item => item?.id === input.courseId && !item.archived) : null;
            if (!course || typeof course.lang !== 'string' || !/^[a-z]{3,20}$/.test(course.lang)) {
                throw fail('Kurs topilmadi yoki yo‘nalishi tasdiqlanmagan', 409, 'COURSE_NOT_READY');
            }
            const local = input.phone.slice(-9);
            const { rows: matches } = await client.query(`SELECT id,name,phone FROM students
                WHERE regexp_replace(COALESCE(phone,''),'[^0-9]','','g') IN ($1,$2)
                ORDER BY id LIMIT 11`, [local, `998${local}`]);
            if (matches.length > 10) throw fail('Bu telefon bo‘yicha juda ko‘p profil bor. Admin tekshirsin.', 409, 'PHONE_REVIEW_TOO_MANY');
            const ids = matches.map(row => row.id).sort();
            if (!sameIds(ids, input.acknowledgedStudentIds)) {
                throw fail('Bu telefon mavjud profillarda ham bor. Ularni tekshirib, yangi o‘quvchini tasdiqlang.',
                    409, 'PHONE_MATCH_REVIEW', matches.map(row => ({ id: row.id, name: row.name, phone: row.phone })));
            }
            const id = `s_${randomBytes(12).toString('hex')}`;
            await client.query(`INSERT INTO students(id,name,phone,subject,extra_data) VALUES($1,$2,$3,$4,$5::jsonb)`,
                [id, input.name, input.phone, course.lang, JSON.stringify({ source: 'manual-canonical',
                    canonicalRecord: true, status: 'waiting', courseId: course.id, createKey: input.requestKey,
                    createdBy: user.id, createdAt: new Date().toISOString() })]);
            await client.query(`INSERT INTO study_group_events(student_id,kind,text,data,actor)
                VALUES($1,'student-created',$2,$3::jsonb,$4)`, [id, `${input.name} guruhsiz o‘quvchi sifatida yaratildi`,
                JSON.stringify({ courseId: course.id, actorId: user.id }), String(user.name || user.email || user.id).slice(0, 120)]);
            await client.query('COMMIT');
            return { student: { id, name: input.name, phone: input.phone, lifecycle: 'unassigned' }, unchanged: false };
        } catch (error) {
            await client.query('ROLLBACK').catch(() => {});
            throw error;
        } finally { client.release(); }
    }
    return { create };
}
module.exports = { parseInput, createService };
