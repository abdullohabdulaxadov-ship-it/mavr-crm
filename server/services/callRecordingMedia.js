'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const AUDIO_NAME = /^[A-Za-z0-9_-]+\.(?:mp3|wav|m4a|aac|ogg|webm)$/i;
const ID = /^[A-Za-z0-9_-]{1,100}$/;
const ROLES = new Set(['admin', 'rop', 'boshliq', 'sales_manager']);
const fail = (message, status = 400) => Object.assign(new Error(message), { status });
async function verifyAudioSignature(filePath) {
    const handle = await fs.promises.open(filePath, 'r');
    try {
        const bytes = Buffer.alloc(12);
        const { bytesRead } = await handle.read(bytes, 0, bytes.length, 0);
        if (bytesRead < 4) return false;
        const ext = path.extname(filePath).slice(1).toLowerCase();
        if (ext === 'mp3') return bytes.toString('ascii', 0, 3) === 'ID3'
            || bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0;
        if (ext === 'wav') return bytes.toString('ascii', 0, 4) === 'RIFF'
            && bytes.toString('ascii', 8, 12) === 'WAVE';
        if (ext === 'm4a') return bytes.toString('ascii', 4, 8) === 'ftyp';
        if (ext === 'aac') return bytes[0] === 0xff && (bytes[1] & 0xf0) === 0xf0;
        if (ext === 'ogg') return bytes.toString('ascii', 0, 4) === 'OggS';
        if (ext === 'webm') return bytes.subarray(0, 4).equals(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]));
        return false;
    } finally { await handle.close(); }
}

function createService({ pool, dataDir, fsApi = fs }) {
    const privateDir = path.join(dataDir, 'private', 'call-recordings');
    const publicDir = path.join(dataDir, 'uploads');
    function privatePath(fileKey) {
        return typeof fileKey === 'string' && AUDIO_NAME.test(fileKey)
            ? path.join(privateDir, fileKey) : null;
    }
    async function isPublicRecording(url) {
        if (typeof url !== 'string' || !/^\/uploads\/[A-Za-z0-9_-]+\.(?:mp3|wav|m4a|aac|ogg|webm)$/i.test(url)) return false;
        const { rows } = await pool.query(`SELECT EXISTS (
            SELECT 1 FROM json_data j CROSS JOIN LATERAL
              jsonb_array_elements(CASE WHEN jsonb_typeof(j.data)='array' THEN j.data ELSE '[]'::jsonb END) rec
            WHERE j.key='callRecordings' AND (rec->>'url'=$1 OR rec->>'legacyUrl'=$1)
        ) AS found`, [url]);
        return rows[0]?.found === true;
    }
    async function authorize(user, leadId, lang, studentId = null) {
        if (!user?.id || !ROLES.has(user.role)) throw fail('Yozuvga ruxsat yo‘q', 403);
        if (!ID.test(leadId || '') || !/^[a-z0-9_-]{1,30}$/i.test(lang || '')) throw fail('Lid aniqlanmadi');
        const { rows: [lead] } = await pool.query('SELECT id,language,manager_id FROM leads WHERE id=$1', [leadId]);
        if (!lead || lead.language !== lang) throw fail('Lid topilmadi', 404);
        if (user.role === 'sales_manager') {
            const { rows: [link] } = await pool.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id=$1', [user.id]);
            if (!link?.manager_id || link.manager_id !== lead.manager_id) throw fail('Bu lid sizga tegishli emas', 403);
        }
        if (studentId !== null) {
            if (!ID.test(studentId)) throw fail('Talaba aniqlanmadi');
            const { rows: [student] } = await pool.query('SELECT extra_data FROM students WHERE id=$1', [studentId]);
            if (student?.extra_data?.leadRef?.id !== leadId || student.extra_data.leadRef.lang !== lang) {
                throw fail('Talaba bu lidga bog‘lanmagan', 404);
            }
        }
    }
    async function getRecord(id) {
        if (!/^rec-[A-Za-z0-9_-]{1,100}$/.test(id || '')) throw fail('Yozuv aniqlanmadi');
        const { rows: [row] } = await pool.query("SELECT data FROM json_data WHERE key='callRecordings'");
        const record = Array.isArray(row?.data) ? row.data.find(item => item?.id === id) : null;
        if (!record) throw fail('Yozuv topilmadi', 404);
        return record;
    }
    async function audio(id, user, studentId = null) {
        if (!user?.id || !ROLES.has(user.role)) throw fail('Yozuvga ruxsat yo‘q', 403);
        const record = await getRecord(id);
        await authorize(user, record.leadId, record.lang, studentId);
        const filePath = privatePath(record.fileKey);
        if (!filePath) throw fail('Yozuv hali yopiq saqlashga ko‘chirilmagan', 409);
        const stat = await fsApi.promises.stat(filePath).catch(() => null);
        if (!stat?.isFile() || stat.size < 1 || stat.size > 50 * 1024 * 1024) throw fail('Audio fayl topilmadi', 404);
        return { filePath, size: stat.size, type: ({ mp3: 'audio/mpeg', wav: 'audio/wav', m4a: 'audio/mp4',
            aac: 'audio/aac', ogg: 'audio/ogg', webm: 'audio/webm' })[path.extname(filePath).slice(1).toLowerCase()] };
    }
    async function list(user, leadId, lang) {
        await authorize(user, leadId, lang);
        const { rows: [row] } = await pool.query("SELECT data FROM json_data WHERE key='callRecordings'");
        return (Array.isArray(row?.data) ? row.data : [])
            .filter(record => record?.leadId === leadId && record.lang === lang)
            .sort((a, b) => String(b.createdAt || '').localeCompare(String(a.createdAt || '')))
            .map(record => ({ id: record.id, fileName: String(record.fileName || '').slice(0, 160),
                duration: Number(record.duration) || 0, source: record.source === 'beeline' ? 'beeline' : 'manual',
                uploadedBy: String(record.uploadedBy || '').slice(0, 120), createdAt: record.createdAt,
                audioAvailable: Boolean(privatePath(record.fileKey)) }));
    }
    async function add(user, { leadId, lang, fileKey, fileName, duration = 0 }) {
        await authorize(user, leadId, lang);
        if (!privatePath(fileKey)) throw fail('Audio fayl yaroqsiz');
        const stat = await fsApi.promises.stat(privatePath(fileKey)).catch(() => null);
        if (!stat?.isFile() || !stat.size || stat.size > 50 * 1024 * 1024) throw fail('Audio fayl topilmadi');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query("INSERT INTO json_data(key,data) VALUES('callRecordings','[]') ON CONFLICT DO NOTHING");
            const { rows: [row] } = await client.query("SELECT data FROM json_data WHERE key='callRecordings' FOR UPDATE");
            if (!Array.isArray(row?.data)) throw fail('Yozuvlar bazasi yaroqsiz', 409);
            const record = { id: `rec-${randomUUID()}`, leadId, lang, fileKey,
                fileName: String(fileName || '').split(/[\\/]/).at(-1).slice(0, 160),
                duration: Number.isSafeInteger(Number(duration)) && Number(duration) >= 0 ? Number(duration) : 0,
                source: 'manual', uploadedBy: String(user.name || user.email || '').slice(0, 120),
                uploadedById: user.id, createdAt: new Date().toISOString() };
            const all = [...row.data, record];
            await client.query("UPDATE json_data SET data=$1 WHERE key='callRecordings'", [JSON.stringify(all)]);
            await client.query('COMMIT');
            return { id: record.id, audioAvailable: true };
        } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
        finally { client.release(); }
    }
    async function remove(id, user) {
        const record = await getRecord(id);
        await authorize(user, record.leadId, record.lang);
        const privileged = ['admin', 'rop', 'boshliq'].includes(user.role);
        if (!privileged && (record.uploadedById
            ? record.uploadedById !== user.id
            : record.uploadedBy && record.uploadedBy !== (user.name || user.email || '')))
            throw fail('Bu yozuvni boshqa xodim yuklagan', 403);
        const publicName = typeof (record.url || record.legacyUrl) === 'string'
            && /^\/uploads\/([A-Za-z0-9_-]+\.(?:mp3|wav|m4a|aac|ogg|webm))$/i.exec(record.url || record.legacyUrl)?.[1];
        if (publicName && await fsApi.promises.stat(path.join(publicDir, publicName)).catch(() => null))
            throw fail('Avval ochiq audio faylni yopiq saqlashga ko‘chiring', 409);
        const client = await pool.connect();
        let unusedFile = null;
        try {
            await client.query('BEGIN');
            const { rows: [row] } = await client.query("SELECT data FROM json_data WHERE key='callRecordings' FOR UPDATE");
            const all = row?.data;
            if (!Array.isArray(all)) throw fail('Yozuvlar bazasi yaroqsiz', 409);
            const current = all.find(item => item?.id === id);
            if (!current) throw fail('Yozuv topilmadi', 404);
            if (current.leadId !== record.leadId || current.lang !== record.lang || current.fileKey !== record.fileKey
                || current.url !== record.url || current.legacyUrl !== record.legacyUrl)
                throw fail('Yozuv o‘zgargan. Qayta urinib ko‘ring', 409);
            const remaining = all.filter(item => item?.id !== id);
            if (current.fileKey && !remaining.some(item => item?.fileKey === current.fileKey))
                unusedFile = privatePath(current.fileKey);
            await client.query("UPDATE json_data SET data=$1 WHERE key='callRecordings'", [JSON.stringify(remaining)]);
            await client.query('COMMIT');
        } catch (error) { await client.query('ROLLBACK').catch(() => {}); throw error; }
        finally { client.release(); }
        if (unusedFile) await fsApi.promises.unlink(unusedFile).catch(() => {});
        return { ok: true };
    }
    return { privateDir, publicDir, privatePath, isPublicRecording, authorize, audio, list, add, remove };
}
module.exports = { createService, AUDIO_NAME, verifyAudioSignature };
