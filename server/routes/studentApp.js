// Mavr English o'quvchi ilovasi (mavr-app) uchun FAQAT O'QISH API'si.
//
// O'quvchi ilovaga CRM login-paroli bilan kiradi; ilova serveri shu o'quvchining
// CRM tokeni bilan bu yerdan faqat O'ZINING guruhlari va davomatini oladi.
// Ilova davomat qo'yilgan kunlardan darslarni ochadi. Hech narsa yozilmaydi.

const express = require('express');
const jwt = require('jsonwebtoken');
const { studentAuthOptional, signToken, JWT_SECRET } = require('../middleware/auth');
const { pool, createSession, deleteSessionByJti } = require('../db');

const router = express.Router();

// O'quvchi avatari: Mavr English ilovasida tanlangan avatar CRM va Jamoa App'da ham ko'rinadi
router.put('/avatar', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    const url = String(req.body?.url || '');
    if (!require('../services/studentAvatar').isAppAvatarUrl(url.split('?')[0]) || !/^[^?]*(\?v=[0-9a-f]{1,16})?$/.test(url)) {
        return res.status(400).json({ error: "Noto'g'ri avatar havolasi" });
    }
    try {
        await require('../db').setDemoStudentAvatarUrl(String(req.studentId), url);
        res.json({ ok: true });
    } catch (err) {
        console.error('PUT /api/student-app/avatar', err.message);
        res.status(500).json({ error: 'Saqlanmadi' });
    }
});

// Bot majburiyati: o'quvchining @mavriy_bot ulanish holati va bir martalik havola (raqamsiz)
router.get('/bot-link', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    const botGate = require('../services/botGate');
    const bot = await botGate.statusForStudent(String(req.studentId), { force: req.query.force === '1' }).catch(() => ({ linked: true, blocked: false, complete: true }));
    const botReady = !!(await botGate.botUsername().catch(() => ''));
    res.json({ required: botGate.isEnabled() && botReady, linked: !!bot.linked, blocked: !!bot.blocked,
        complete: !!bot.linked && bot.complete !== false, missing: bot.missing || [],
        ...(bot.throttled ? { throttled: true, retryAfterMs: Math.max(0, Math.ceil(bot.retryAfterMs || 0)) } : {}),
        // Har bir majburiy kanal/guruh va a'zolik holati (2-qadam ro'yxati: «✓ a'zo» / «A'zo bo'lish →»)
        chats: Array.isArray(bot.required) ? bot.required.map(c => ({ key: c.key, title: c.title, invite: c.invite || '', kind: c.kind || '', member: !!c.member })) : [] });
});
router.post('/bot-link', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        res.json(await require('../services/botLinkRequests').create('student', String(req.studentId)));
    } catch (err) {
        if (err.status) return res.status(err.status).json({ error: err.message });
        console.error('POST /api/student-app/bot-link', err.message);
        res.status(500).json({ error: "Havola yaratilmadi. Qayta urinib ko'ring." });
    }
});

// O'quvchining o'zi (mustaqil QA 2026-12-05): token egasi, parolni almashtirish, «oxirgi ko'rilgan»
const self = require('../services/studentAppSelf').createService({ pool, LEAD_LANGUAGES: require('../db').LEAD_LANGUAGES || [],
    getStudentPublicId: (...a) => require('../db').getStudentPublicId(...a) });
const selfErr = (res, err, label) => {
    if (err.status) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    console.error(label, err.message);
    return res.status(500).json({ error: 'Server xatoligi' });
};
router.get('/whoami', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try { res.json({ student: await self.whoami(req.studentId) }); } catch (err) { selfErr(res, err, 'GET /api/student-app/whoami'); }
});
router.post('/password', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        let jti = null;
        try { jti = jwt.verify((req.headers.authorization || '').slice(7), JWT_SECRET).jti || null; } catch { /* studentAuthOptional tekshirgan */ }
        res.json(await self.changePassword(req.studentId, req.body, jti));
    } catch (err) { selfErr(res, err, 'POST /api/student-app/password'); }
});
router.post('/seen', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try { res.json(await self.seen(req.studentId, req.headers['x-client-user-agent'] || req.headers['user-agent'] || '')); }
    catch (err) { selfErr(res, err, 'POST /api/student-app/seen'); }
});

router.get('/me', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        const sid = String(req.studentId);
        const { rows: groups } = await pool.query(
            `SELECT g.id, g.data, g.sales_lang, m.status AS member_status, m.start_date, m.end_date
               FROM study_group_members m JOIN study_groups g ON g.id = m.group_id
              WHERE m.student_id = $1 AND m.status <> 'archived' AND g.deleted_at IS NULL
              ORDER BY m.created_at`, [sid]);
        const groupIds = groups.map(g => g.id);
        const teacherIds = [...new Set(groups.flatMap(g => [g.data?.teacherId, g.data?.secondTeacherId]).filter(Boolean))];
        const teachers = teacherIds.length
            ? (await pool.query('SELECT id, name FROM hr_employees WHERE id = ANY($1)', [teacherIds])).rows
            : [];
        const tName = id => teachers.find(t => t.id === id)?.name || '';
        const { rows: att } = groupIds.length ? await pool.query(
            `SELECT group_id, to_char(date, 'YYYY-MM-DD') AS date, status FROM study_attendance
              WHERE student_id = $1 AND group_id = ANY($2) ORDER BY date`, [sid, groupIds]) : { rows: [] };
        // Guruhda dars o'tgan kunlar = kamida bitta o'quvchiga davomat qo'yilgan kunlar
        const { rows: held } = groupIds.length ? await pool.query(
            `SELECT group_id, to_char(date, 'YYYY-MM-DD') AS date FROM study_attendance
              WHERE group_id = ANY($1) GROUP BY group_id, date ORDER BY date`, [groupIds]) : { rows: [] };
        // Faqat dars kunlari (sanadagi grafik — dars kunlari tarixi): dars kuni bo'lmagan sanadagi belgi (masalan sinxron yozgan off-day ✓)
        // o'tilgan dars hisoblanmaydi — aks holda ilovadagi darslik darslari raqami siljiydi
        const sg = require('../services/studyGroups');
        const gById = new Map(groups.map(g => [g.id, g.data || {}]));
        const lessonDay = r => gById.has(r.group_id) && sg.isLessonDate(gById.get(r.group_id), r.date);
        const botGate = require('../services/botGate');
        const bot = await botGate.statusForStudent(sid).catch(() => ({ linked: true, blocked: false }));
        const botReady = !!(await botGate.botUsername().catch(() => ''));
        res.json({
            studentId: sid,
            bot: { required: botGate.isEnabled() && botReady, linked: !!bot.linked, blocked: !!bot.blocked },
            groups: groups.map(g => ({
                id: g.id,
                name: g.data?.name || '',
                lang: g.sales_lang || '',
                teacherName: tName(g.data?.teacherId),
                secondTeacherName: tName(g.data?.secondTeacherId),
                weekdays: Array.isArray(g.data?.weekdays) ? g.data.weekdays : [], // 1=Du … 7=Ya
                // Dars kunlari tarixi ([{ from, weekdays }], bo'sh — tarix yo'q): o'tgan oylar kalendari shu bo'yicha
                scheduleHistory: sg.scheduleHistoryOf(g.data || {}).map(e => ({ from: e.from, weekdays: e.weekdays })),
                // Oy bo'yicha aniq dars sanalari ({ 'YYYY-MM': [...] }) — shu oylarda naqsh o'rniga
                lessonDateOverrides: g.data?.lessonDateOverrides && typeof g.data.lessonDateOverrides === 'object' ? g.data.lessonDateOverrides : {},
                timeStart: g.data?.timeStart || '',
                duration: Number(g.data?.duration) || 90,
                startDate: g.data?.startDate || '',
                archived: !!g.data?.archived,
                memberStatus: g.member_status,
            })),
            attendance: att.filter(lessonDay).map(a => ({ groupId: a.group_id, date: a.date, status: a.status })),
            heldDates: held.filter(lessonDay).map(h => ({ groupId: h.group_id, date: h.date })),
        });
    } catch (err) {
        console.error('GET /api/student-app/me', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// Ilova serveri o'quvchi tokenini muddati tugamasdan yangilab turadi (token 7 kunlik).
// Eski sessiya o'chiriladi, yangisi beriladi. O'quvchi arxivlangan bo'lsa — 401.
router.post('/refresh', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        const old = jwt.verify((req.headers.authorization || '').slice(7), JWT_SECRET);
        const { token, jti } = signToken({ id: req.studentId, email: old.email, role: 'student' });
        await createSession({ userId: req.studentId, jti, userAgent: 'mavr-app (refresh)', ip: '' });
        if (old.jti) await deleteSessionByJti(old.jti).catch(() => {});
        res.json({ token });
    } catch (err) {
        console.error('POST /api/student-app/refresh', err);
        res.status(500).json({ error: 'Server xatoligi' });
    }
});

// ── Yordamchi ustoz mashg'ulotlari (o'quvchi tomoni) ─────────────────────────
// Ingliz tili o'quvchisi yordamchi ustozlarning bo'sh vaqtlarini ko'radi va
// haftasiga ko'pi bilan 3 marta 30 daqiqalik mashg'ulotga yoziladi.
const assistant = require('../services/assistantSessions');

function sendErr(res, err, label) {
    if (err.status) return res.status(err.status).json({ error: err.message });
    console.error(label, err);
    return res.status(500).json({ error: 'Server xatoligi' });
}

router.get('/assistant', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        const overview = await assistant.studentOverview(req.studentId);
        overview.slots = overview.eligible ? await assistant.freeSlots({ from: req.query.from }) : [];
        res.json(overview);
    } catch (err) { sendErr(res, err, 'GET /api/student-app/assistant'); }
});

router.post('/assistant/book', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        const { assistantId, date, start, topic } = req.body || {};
        const booking = await assistant.book({ studentId: req.studentId, assistantId, date, start, topic, createdBy: 'student' });
        res.status(201).json({ booking });
    } catch (err) { sendErr(res, err, 'POST /api/student-app/assistant/book'); }
});

router.delete('/assistant/book/:id', studentAuthOptional, async (req, res) => {
    if (!req.studentId) return res.status(401).json({ error: 'Kirish talab qilinadi' });
    try {
        res.json(await assistant.cancelByStudent(req.studentId, req.params.id));
    } catch (err) { sendErr(res, err, 'DELETE /api/student-app/assistant/book/:id'); }
});

module.exports = router;
