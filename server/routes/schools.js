// 6-vazifa: «Maktablar» moduli — maktablar katalogi API (services/schoolDirectory.js).
// Ko'rish: Sotuv bo'limiga kiradigan rollar. Kontaktlar / sinflar / hamkorlik holatini tahrirlash:
// admin, ROP, boshliq va sotuv menejeri. Yangi maktab qo'shish, o'chirish va Excel'dan import:
// faqat admin, ROP va boshliq (Administrator / Boshqaruvchi tokenda admin bo'lib keladi).
const express = require('express');
const { authRequired } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const sd = require('../services/schoolDirectory');

const router = express.Router();

const VIEW_ROLES = ['admin', 'rop', 'boshliq', 'sales_manager', 'targetolog'];
const EDIT_ROLES = ['admin', 'rop', 'boshliq', 'sales_manager'];
const MANAGE_ROLES = ['admin', 'rop', 'boshliq'];
const IMPORT_MAX_ROWS = 3000;

const allow = (roles, error) => (req, res, next) => (roles.includes(req.user?.role)
    ? next()
    : res.status(403).json({ error }));

const canManage = req => MANAGE_ROLES.includes(req.user?.role);
const actorName = req => String(req.user?.name || req.user?.email || '').slice(0, 120);

function fail(res, err, where) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(where, err);
    res.status(500).json({ error: 'Maktablar katalogini saqlashda xatolik' });
}

function badRequest(message) {
    const err = new Error(message);
    err.status = 400;
    return err;
}

router.get('/', authRequired, allow(VIEW_ROLES, "Maktablar bo'limiga ruxsat yo'q"), async (req, res) => {
    try {
        res.json(await sd.getSchoolDirectory());
    } catch (err) {
        fail(res, err, 'GET /api/schools');
    }
});

// Bitta maktab yozuvini saqlash (ma'muriyat, hamkorlik holati, izoh, sinflar)
router.put('/record', authRequired, allow(EDIT_ROLES, "Maktab ma'lumotlarini tahrirlashga ruxsat yo'q"), clientVersionRequired, async (req, res) => {
    try {
        const key = String(req.body?.key || '');
        const parsed = sd.parseSchoolKey(key);
        if (!parsed) throw badRequest("Maktab noto'g'ri ko'rsatilgan");
        const { result } = await sd.mutateSchoolDirectory(schools => {
            const existing = schools[key];
            // A stale form must never replace another employee's contacts/classes.
            if (Object.prototype.hasOwnProperty.call(req.body || {}, 'expectedUpdatedAt')
                && String(req.body.expectedUpdatedAt || '') !== String(existing?.updatedAt || '')) {
                const err = new Error("Maktab ma'lumoti boshqa xodim tomonidan yangilangan. Kiritganlaringizni saqlab olib, maktabni qayta oching.");
                err.status = 409;
                throw err;
            }
            const isPrivate = parsed.school.startsWith(sd.SCHOOL_PRIVATE_PREFIX);
            if (!existing && !isPrivate && !sd.isBuiltinSchool(parsed.school)) {
                const err = new Error('Bu maktab ro\'yxatda yo\'q — avval «Maktab qo\'shish» orqali qo\'shing');
                err.status = 404;
                throw err;
            }
            const incoming = req.body?.record && typeof req.body.record === 'object' ? req.body.record : {};
            const record = sd.normalizeSchoolRecord({
                ...incoming,
                // qo'shilgan maktab belgisi va nomini faqat admin/ROP o'zgartiradi
                custom: existing ? existing.custom : false,
                name: canManage(req) ? incoming.name : (existing?.name || ''),
                updatedAt: new Date().toISOString(),
                updatedBy: actorName(req),
            }, key);
            schools[key] = record;
            return record;
        });
        res.json({ ok: true, key, record: result });
    } catch (err) {
        fail(res, err, 'PUT /api/schools/record');
    }
});

// Yangi maktab (81-maktab va h.k.) yoki 1–80 dagi maktabga nom berish
router.post('/add', authRequired, allow(MANAGE_ROLES, "Maktab qo'shishga faqat admin yoki ROP ruxsatli"), clientVersionRequired, async (req, res) => {
    try {
        const region = String(req.body?.region || '');
        const number = Number(req.body?.number);
        if (!sd.SCHOOL_REGIONS.includes(region)) throw badRequest('Tumanni tanlang');
        if (!Number.isInteger(number) || number < 1 || number > 999) throw badRequest("Maktab raqami 1 dan 999 gacha bo'lishi kerak");
        const key = sd.schoolKey(region, String(number));
        const { result } = await sd.mutateSchoolDirectory(schools => {
            if (schools[key] && (schools[key].custom || !sd.isBuiltinSchool(String(number)))) {
                const err = new Error(`${number}-maktab bu tumanda allaqachon bor`);
                err.status = 409;
                throw err;
            }
            const record = sd.normalizeSchoolRecord({
                ...(schools[key] || {}),
                name: req.body?.name,
                custom: !sd.isBuiltinSchool(String(number)),
                updatedAt: new Date().toISOString(),
                updatedBy: actorName(req),
            }, key);
            schools[key] = record;
            return record;
        });
        res.json({ ok: true, key, record: result });
    } catch (err) {
        fail(res, err, 'POST /api/schools/add');
    }
});

// Faqat qo'shilgan maktab o'chiriladi (1–80 va xususiy maktablar ro'yxatning o'zida)
router.delete('/record', authRequired, allow(MANAGE_ROLES, "Maktabni o'chirishga faqat admin yoki ROP ruxsatli"), clientVersionRequired, async (req, res) => {
    try {
        const key = String(req.body?.key || '');
        if (!sd.parseSchoolKey(key)) throw badRequest("Maktab noto'g'ri ko'rsatilgan");
        await sd.mutateSchoolDirectory(schools => {
            if (!schools[key]?.custom) throw badRequest("Faqat qo'shilgan maktabni o'chirish mumkin");
            delete schools[key];
        });
        res.json({ ok: true, key });
    } catch (err) {
        fail(res, err, 'DELETE /api/schools/record');
    }
});

// Excel'dan ommaviy yuklash: [{ key, name, director, deputy, extra, partnerStatus, classes }]
router.post('/import', authRequired, allow(MANAGE_ROLES, "Import qilishga faqat admin yoki ROP ruxsatli"), clientVersionRequired, async (req, res) => {
    try {
        const rows = Array.isArray(req.body?.schools) ? req.body.schools : null;
        if (!rows || !rows.length) throw badRequest("Import uchun maktablar yuborilmadi");
        if (rows.length > IMPORT_MAX_ROWS) throw badRequest(`Bir martada ko'pi bilan ${IMPORT_MAX_ROWS} ta maktab`);
        const stats = { created: 0, updated: 0, skipped: 0 };
        const now = new Date().toISOString();
        const { directory } = await sd.mutateSchoolDirectory(schools => {
            for (const row of rows) {
                const key = String(row?.key || '');
                if (!sd.parseSchoolKey(key)) { stats.skipped++; continue; }
                const existed = Boolean(schools[key]);
                const merged = sd.mergeSchoolRecord(schools[key], row, key);
                schools[key] = { ...merged, updatedAt: now, updatedBy: actorName(req) };
                stats[existed ? 'updated' : 'created']++;
            }
        });
        res.json({ ok: true, stats, directory });
    } catch (err) {
        fail(res, err, 'POST /api/schools/import');
    }
});

module.exports = router;
