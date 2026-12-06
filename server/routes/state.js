const express = require('express');
const { getFullState, getCoreState, getLeads, getSalesManagerIdForUser, patchState, recordTeacherAttendance, getMobileContentData, getDemoStudentGrades, submitDemoStudentTeacherRating, getDemoStudentSchedule, getDemoStudentProfile, setDemoStudentAvatarUrl, getDemoStudentPayments, resolveStudentSubjectLang,
getDemoStudentAssistantRatings, submitDemoStudentAssistantRating, getDemoStudentMessages, sendDemoStudentMessage, getDemoStudentPeerMessages, sendDemoStudentPeerMessage, getDemoStudentPersonaMessages, sendDemoStudentPersonaMessage, getNotificationRules, saveNotificationRules, getManualNotifications, addManualNotification, deleteManualNotification, submitAbsenceReason, getComputedDemoNotifications, addSystemNotification, getPushSubscriptions, addPushSubscription, removePushSubscription, VAPID_PUBLIC_KEY, getHomeworkRadioSchedule, saveHomeworkRadioDay, getContentComments, addContentComment, addAdminContentReply, deleteContentComment, getDemoStudentBookDelivery, getNextContractNumber, getOrCreateStudentContract, getStudentContractPdf, getDemoStudentActivity, addDemoStudentActivity, syncStudentProgress, getRealLeaderboard, joinBattleQueue, leaveBattleQueue, getBattleStatus, submitBattleAnswer, abandonBattleMatch, getDemoCreativeSubmissions, submitDemoCreativeSubmission, gradeDemoCreativeSubmission, getCommunityPosts, addCommunityPost, toggleCommunityPostLike, addCommunityComment, toggleCommunityCommentLike, deleteCommunityPost, deleteCommunityComment, addDemoShopOrder, getDemoShopOrders, getCallRecordings, getCallRecordingCounts, addCallRecording, deleteCallRecording, LEAD_LANGUAGES } = require('../db');
const { authRequired, studentAuthOptional } = require('../middleware/auth');
const { clientVersionRequired } = require('../services/clientVersion');
const { getSchoolDirectory } = require('../services/schoolDirectory');
const { publicStudentsFor } = require('../services/studentAppLogin');
const multer = require('multer');
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const { pool, DATA_DIR } = require('../db');
const leadBoard = require('../services/leadBoard');
const { createService: createCallMedia, AUDIO_NAME, verifyAudioSignature } = require('../services/callRecordingMedia');

const router = express.Router();
const callMedia = createCallMedia({ pool, dataDir: DATA_DIR });
fs.mkdirSync(callMedia.privateDir, { recursive: true, mode: 0o700 });
fs.chmodSync(callMedia.privateDir, 0o700);
const callUpload = multer({
    storage: multer.diskStorage({
        destination: (_req, _file, cb) => cb(null, callMedia.privateDir),
        filename: (_req, file, cb) => cb(null, randomUUID() + path.extname(file.originalname).toLowerCase()),
    }),
    limits: { fileSize: 50 * 1024 * 1024, files: 1 },
    fileFilter: (_req, file, cb) => {
        if (AUDIO_NAME.test(path.basename(file.originalname)) &&
            /^(audio\/(?:mpeg|mp3|wav|x-wav|mp4|m4a|x-m4a|aac|ogg|webm))$/.test(file.mimetype)) return cb(null, true);
        cb(new Error('Faqat audio fayl yuklash mumkin'));
    },
});

// Public endpoint — student app uchun, auth talab qilmaydi
router.get('/mobile-content', studentAuthOptional, async (req, res) => {
    try {
        const mc = await getMobileContentData(req.studentId);
        res.json(mc);
    } catch (err) {
        console.error('GET /api/state/mobile-content', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining CRM'da admin kiritgan haqiqiy parolini qaytaradi (profil
// ekranidagi "Parol" bosilganda ko'rsatish uchun).
router.get('/demo-profile', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentProfile(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-profile', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// 12-vazifa: o'quvchi ilovadan o'z profil rasmini qo'yadi — bu saqlanib,
// Leaderboard'da boshqa o'quvchilarga ham ko'rinadi.
router.post('/demo-profile/avatar', studentAuthOptional, async (req, res) => {
    try {
        const url = String(req.body?.avatarUrl || '');
        if (url && !require('../services/studentAvatar').safeStudentAvatar(url)) {
            console.warn('[studentAvatar] rad etildi:', url.slice(0, 120));
            return res.status(400).json({ error: "Noto'g'ri avatar havolasi" });
        }
        await setDemoStudentAvatarUrl(req.studentId, url);
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/state/demo-profile/avatar', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining jonli dars baholarini (va ustozning agregat reytingini)
// qaytaradi. Boshqa o'quvchilarning ma'lumotlari hech qachon shu orqali
// oshkor qilinmaydi.
router.get('/demo-grades', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentGrades(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-grades', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — namuna o'quvchi ilovadan ustozni baholaganda shu yerga
// yuboradi. StudentId har doim serverda demoStudentId'dan olinadi — mijozdan
// kelgan hech qanday qiymatga ishonilmaydi, shuning uchun bu boshqa hech bir
// o'quvchi ma'lumotini yoza olmaydi.
router.post('/demo-grades/rate-teacher', studentAuthOptional, async (req, res) => {
    try {
        const { date, ratings } = req.body || {};
        if (!date || !ratings || typeof ratings !== 'object') {
            return res.status(400).json({ error: "Sana va baholar yuborilishi shart" });
        }
        await submitDemoStudentTeacherRating(date, ratings, req.studentId);
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/state/demo-grades/rate-teacher', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 40-vazifa: o'quvchining yordamchi ustozni haftalik baholashi — haqiqiy,
// serverda saqlanadigan tarix. StudentId har doim demoStudentId'dan olinadi.
router.get('/demo-assistant-ratings', studentAuthOptional, async (req, res) => {
    try {
        const ratings = await getDemoStudentAssistantRatings(req.studentId);
        res.json({ ratings });
    } catch (err) {
        console.error('GET /api/state/demo-assistant-ratings', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/demo-assistant-ratings', studentAuthOptional, async (req, res) => {
    try {
        const { weekKey, ratings } = req.body || {};
        if (!weekKey || !ratings || typeof ratings !== 'object') {
            return res.status(400).json({ error: "Hafta va baholar yuborilishi shart" });
        }
        const saved = await submitDemoStudentAssistantRating(weekKey, ratings, req.studentId);
        res.json({ ok: true, ratings: saved });
    } catch (err) {
        console.error('POST /api/state/demo-assistant-ratings', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining Telegram guruh havolasi va navbatdagi speaking dars vaqtini
// qaytaradi. StudentId har doim serverda demoStudentId'dan olinadi.
router.get('/demo-schedule', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentSchedule(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-schedule', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// 39-vazifa: mobil ilovaning "To'lovlar" ekrani uchun — Sotuv bo'limi
// bilan integratsiya qilingan haqiqiy qarzdorlik/to'lov sanasi va Moliya
// bo'limida kiritilgan haqiqiy to'lov tarixi.
router.get('/demo-payments', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentPayments(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-payments', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining uchta suhbat (Qo'llab-quvvatlash/Asosiy ustoz/Yordamchi
// ustoz) xabarlarini qaytaradi. StudentId har doim serverda demoStudentId'dan
// olinadi.
router.get('/demo-messages', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentMessages(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-messages', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — namuna o'quvchi ilovadan xabar yozganda shu yerga
// yuboradi. StudentId har doim serverda demoStudentId'dan olinadi — mijozdan
// kelgan hech qanday qiymatga ishonilmaydi.
router.post('/demo-messages', studentAuthOptional, async (req, res) => {
    try {
        const { threadId, text } = req.body || {};
        if (!threadId || typeof text !== 'string') {
            return res.status(400).json({ error: "Suhbat va xabar matni yuborilishi shart" });
        }
        const message = await sendDemoStudentMessage(threadId, text, req.studentId);
        res.json({ ok: true, message });
    } catch (err) {
        console.error('POST /api/state/demo-messages', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining barcha "hamkurs" (Maqsaddoshlar) suhbatlarini qaytaradi.
router.get('/demo-peer-messages', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentPeerMessages(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-peer-messages', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — namuna o'quvchi ilovadan hamkursiga xabar yozganda shu
// yerga yuboradi. StudentId har doim serverda demoStudentId'dan olinadi.
router.post('/demo-peer-messages', studentAuthOptional, async (req, res) => {
    try {
        const { peerId, peerName, text } = req.body || {};
        if (!peerId || typeof text !== 'string') {
            return res.status(400).json({ error: "Hamkurs va xabar matni yuborilishi shart" });
        }
        const message = await sendDemoStudentPeerMessage(peerId, peerName, text, req.studentId);
        res.json({ ok: true, message });
    } catch (err) {
        console.error('POST /api/state/demo-peer-messages', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 140-ish: "Afsonalar" (Legends) — namuna o'quvchining AI-personajlar bilan
// suhbatlari. Faqat monitoring uchun (CRM javob yozmaydi) - shu sabab public
// GET/POST yetarli, alohida authRequired endpoint kerak emas.
router.get('/demo-persona-messages', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentPersonaMessages(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-persona-messages', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/demo-persona-messages', studentAuthOptional, async (req, res) => {
    try {
        const { personaId, personaName, text, sender } = req.body || {};
        if (!personaId || typeof text !== 'string') {
            return res.status(400).json({ error: "Personaj va xabar matni yuborilishi shart" });
        }
        const message = await sendDemoStudentPersonaMessage(personaId, personaName, text, sender, req.studentId);
        res.json({ ok: true, message });
    } catch (err) {
        console.error('POST /api/state/demo-persona-messages', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 141-ish: "Bildirishnomalar" — avtomatik eslatma qoidalari (CRM sozlaydi).
// O'qish public (CRM ham, ilova ham o'qishi mumkin), yozish faqat CRM admin.
router.get('/notification-rules', async (req, res) => {
    try {
        const data = await getNotificationRules();
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/notification-rules', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/notification-rules', authRequired, async (req, res) => {
    try {
        const data = await saveNotificationRules(req.body || {});
        res.json(data);
    } catch (err) {
        console.error('POST /api/state/notification-rules', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// Namuna o'quvchi (va CRM'ning oldindan ko'rish oynasi) uchun haqiqiy,
// birlashtirilgan (avtomatik + qo'lda yuborilgan) bildirishnomalar ro'yxati.
router.get('/demo-notifications', studentAuthOptional, async (req, res) => {
    try {
        const data = await getComputedDemoNotifications(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-notifications', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// 142-ish qayta ish 8: chaqmoq darajasi va reyting o'rni butunlay ilova
// qurilmasida (AsyncStorage) hisoblanadi — server bu o'zgarishni bilmaydi,
// shu sabab ilovaning o'zi darajaga/reytingga chiqqanini aniqlab, shu 2 ta
// maxsus (qattiq belgilangan ruleId'li, o'zboshimcha ruleId qabul qilmaydigan)
// endpoint orqali xabar beradi.
router.post('/notifications/level-up', studentAuthOptional, async (req, res) => {
    try {
        const { level } = req.body || {};
        const notification = await addSystemNotification('levelUp', { level: level || '' });
        res.json({ ok: true, notification });
    } catch (err) {
        console.error('POST /api/state/notifications/level-up', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/notifications/leaderboard-climb', studentAuthOptional, async (req, res) => {
    try {
        const notification = await addSystemNotification('leaderboardClimb', {});
        res.json({ ok: true, notification });
    } catch (err) {
        console.error('POST /api/state/notifications/leaderboard-climb', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 142-ish qayta ish 8: haqiqiy Web Push (ilova yopiq bo'lsa ham keladigan
// bildirishnoma) — public, chunki ilova tarafida login shart emas.
router.get('/push/vapid-public-key', (req, res) => {
    res.json({ publicKey: VAPID_PUBLIC_KEY });
});

router.post('/push/subscribe', studentAuthOptional, async (req, res) => {
    try {
        await addPushSubscription(req.body);
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/state/push/subscribe', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/push/unsubscribe', studentAuthOptional, async (req, res) => {
    try {
        await removePushSubscription(req.body?.endpoint);
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/state/push/unsubscribe', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// CRM'dan qancha qurilma obuna bo'lganini ko'rish uchun (admin panel
// "Bildirishnomalar" bo'limida ko'rsatilishi mumkin).
router.get('/push/subscriptions-count', authRequired, async (req, res) => {
    try {
        const subs = await getPushSubscriptions();
        res.json({ count: subs.length });
    } catch (err) {
        console.error('GET /api/state/push/subscriptions-count', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Faqat CRM admin — namuna o'quvchiga darhol xabar yuboradi/o'chiradi.
router.post('/notifications/manual', authRequired, async (req, res) => {
    try {
        const { title, message } = req.body || {};
        const notification = await addManualNotification(title, message, req.user?.email || 'Admin');
        res.json({ ok: true, notification });
    } catch (err) {
        console.error('POST /api/state/notifications/manual', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.delete('/notifications/manual/:id', authRequired, async (req, res) => {
    try {
        await deleteManualNotification(req.params.id);
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/state/notifications/manual/:id', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// Namuna o'quvchi appdagi "Darsni nega qoldirdingiz?" so'rovnomasiga javob
// berganda shu yerga yozadi — public, chunki bu o'quvchi tomonidan yuboriladi.
router.post('/notifications/absence-reason', studentAuthOptional, async (req, res) => {
    try {
        const { lessonDate, reason } = req.body || {};
        await submitAbsenceReason(lessonDate, reason, req.studentId);
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/state/notifications/absence-reason', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 144-ish: "Mavriyat Radio" haqiqiy dastur jadvali — o'qish public (app va
// CRM ikkalasi ham), yozish faqat CRM admin.
router.get('/homework-radio-schedule', async (req, res) => {
    try {
        const data = await getHomeworkRadioSchedule();
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/homework-radio-schedule', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/homework-radio-schedule/:date', authRequired, async (req, res) => {
    try {
        const blocks = await saveHomeworkRadioDay(req.params.date, req.body?.blocks);
        res.json({ ok: true, blocks });
    } catch (err) {
        console.error('POST /api/state/homework-radio-schedule/:date', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 145-ish: "Izohlar" — hozircha radio stansiyalari uchun, keyinroq boshqa
// kontent turlariga ham kengaytiriladi. O'qish va o'quvchi izoh/javob yozishi
// public (mijozdan hech qanday shaxsiy ma'lumot talab qilinmaydi), admin
// javob yozishi va o'chirish esa faqat CRM'dan (authRequired).
router.get('/content-comments', async (req, res) => {
    try {
        const data = await getContentComments();
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/content-comments', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/content-comments', async (req, res) => {
    try {
        const { category, itemId, itemLabel, authorName, text, parentId } = req.body || {};
        const comment = await addContentComment(category, itemId, itemLabel, authorName, text, parentId);
        res.json({ ok: true, comment });
    } catch (err) {
        console.error('POST /api/state/content-comments', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/content-comments/:id/reply', authRequired, async (req, res) => {
    try {
        const reply = await addAdminContentReply(req.params.id, req.body?.text, req.body?.adminName);
        res.json({ ok: true, comment: reply });
    } catch (err) {
        console.error('POST /api/state/content-comments/:id/reply', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.delete('/content-comments/:id', authRequired, async (req, res) => {
    try {
        await deleteContentComment(req.params.id);
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/state/content-comments/:id', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 45-vazifa: bitta lidga tegishli qo'ng'iroq yozuvlari ("Zapis"). Faqat CRM
// admin ko'radi va qo'lda yuklaydi (Beeline hali ulanmagan).
router.get('/call-recordings/counts', authRequired, async (_req, res) => {
    try {
        res.json(await getCallRecordingCounts());
    } catch (err) {
        console.error('GET /api/state/call-recordings/counts', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.get('/call-recordings', authRequired, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
        const { lang, leadId } = req.query;
        const data = await callMedia.list(req.user, leadId, lang);
        res.json(data);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Xatolik' });
    }
});

router.get('/call-recordings/:id/audio', authRequired, async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    try {
        const media = await callMedia.audio(req.params.id, req.user, req.query.studentId || null);
        res.set('Cache-Control', 'private, no-store');
        res.set('X-Content-Type-Options', 'nosniff');
        res.set('Content-Disposition', 'inline');
        res.type(media.type);
        res.sendFile(media.filePath);
    } catch (err) {
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Audio fayl ochilmadi' });
    }
});

router.post('/call-recordings/upload', authRequired, clientVersionRequired, callUpload.single('file'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'Audio fayl tanlanmadi' });
    try {
        await fs.promises.chmod(req.file.path, 0o600);
        if (!await verifyAudioSignature(req.file.path)) {
            const error = new Error('Audio fayl tarkibi yaroqsiz'); error.status = 400; throw error;
        }
        const recording = await callMedia.add(req.user, {
            lang: req.body?.lang, leadId: req.body?.leadId, fileKey: req.file.filename,
            fileName: req.file.originalname, duration: req.body?.duration,
        });
        res.json({ ok: true, recording });
    } catch (err) {
        await fs.promises.unlink(req.file.path).catch(() => {});
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Yozuvni saqlab bo‘lmadi' });
    }
});

router.post('/call-recordings', authRequired, (_req, res) => res.status(410).json({
    error: 'Ochiq fayl havolasi qabul qilinmaydi. CRM sahifasini yangilang.',
}));

// Noto'g'ri yuklangan zapisni o'chirish.
// Admin/ROP/boshliq istalganini, qolganlar faqat o'zi yuklaganini o'chiradi.
router.delete('/call-recordings/:id', authRequired, clientVersionRequired, async (req, res) => {
    try {
        res.json(await callMedia.remove(req.params.id, req.user));
    } catch (err) {
        res.status(err.status || 500).json({ error: err.status ? err.message : 'Yozuvni o‘chirib bo‘lmadi' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining haqiqiy kitob yetkazib berish holatini (Sotuv bo'limidagi
// "Kitob yetkazish" kanban-yozuvidan) qaytaradi. Topilmasa — null.
router.get('/demo-book-delivery', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentBookDelivery(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-book-delivery', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// 6-vazifa: CRM'da lid to'lov jarayonida o'quvchiga aylantirilayotganda
// shartnoma raqamini endi sotuv bo'limi qo'lda kiritmaydi — shu yerdan
// avtomatik, atomik ravishda olib, yangi o'quvchi yozuviga biriktiradi.
router.post('/contracts/next-number', authRequired, async (req, res) => {
    try {
        const number = await getNextContractNumber();
        res.json({ number, date: require('../services/faceAttendance/time').tashkentDate() }); // Toshkent kuni
    } catch (err) {
        console.error('POST /api/state/contracts/next-number', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — mobil ilovaning "To'lovlar" ekranida shartnoma
// raqami/sanasini ko'rsatish uchun (haqiqiy PDF bilan mos kelishi uchun).
router.get('/demo-contract', studentAuthOptional, async (req, res) => {
    try {
        const contract = await getOrCreateStudentContract(req.studentId);
        if (!contract) return res.json({ number: null, date: null });
        res.json({ number: contract.number, date: contract.date });
    } catch (err) {
        console.error('GET /api/state/demo-contract', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — mobil ilovaning "Shartnoma faylini ko'rish (PDF)"
// tugmasi shu yerga chiqadi. Token Authorization sarlavhasi yoki ?token=
// query orqali (Linking.openURL uchun) qabul qilinadi.
router.get('/demo-contract-pdf', studentAuthOptional, async (req, res) => {
    try {
        const result = await getStudentContractPdf(req.studentId);
        if (!result) return res.status(404).json({ error: 'Shartnoma topilmadi' });
        // Chrome'ning o'rnatilgan PDF ko'ruvchisi javobni ichki <object>/<embed>
        // sifatida render qiladi — global helmet CSP'dagi object-src 'none'
        // direktivasi (server/index.js) shu tufayli PDF'ni blokladi va sahifa
        // bo'sh, o'rtasida "buzilgan plagin" belgisi bilan ochilardi. Bu bitta
        // binary PDF javobi, HTML sahifa emas — CSP bu yerda foydasiz, shuning
        // uchun faqat shu javob uchun olib tashlanadi.
        res.removeHeader('Content-Security-Policy');
        res.setHeader('Content-Type', 'application/pdf');
        res.setHeader('Content-Disposition', `inline; filename="${result.filename}"`);
        res.send(result.buffer);
    } catch (err) {
        console.error('GET /api/state/demo-contract-pdf', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — faqat CRM'da "Namuna o'quvchi" deb belgilangan bitta
// o'quvchining oxirgi imtihon/uyga vazifa/video/lug'at mashqi natijalarini
// qaytaradi (ustoz kabineti va admin profili shu yerdan kuzatadi).
router.get('/demo-activity', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoStudentActivity(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/demo-activity', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Public endpoint — namuna o'quvchi ilovada mashq/imtihonni yakunlaganda
// haqiqiy natijasini shu yerga yozadi. StudentId har doim serverda
// demoStudentId'dan olinadi.
router.post('/demo-activity', studentAuthOptional, async (req, res) => {
    try {
        const { type, label, scorePercent, passed, wrongAttempts, mistakes } = req.body || {};
        if (!type || typeof label !== 'string') {
            return res.status(400).json({ error: "Faoliyat turi va nomi yuborilishi shart" });
        }
        const record = await addDemoStudentActivity({ type, label, scorePercent, passed, wrongAttempts, mistakes }, req.studentId);
        res.json({ ok: true, record });
    } catch (err) {
        console.error('POST /api/state/demo-activity', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 36-vazifa: mobil ilova tanga/chaqmoq to'plaganda o'z (haqiqiy) jamlanma
// summasini shu yerga yuboradi — StudentId har doim serverda o'zining
// haqiqiy login sessiyasidan (yoki demoStudentId fallback) olinadi.
router.post('/sync-progress', studentAuthOptional, async (req, res) => {
    try {
        const { coins, lightning, coinsDelta, lightningDelta } = req.body || {};
        await syncStudentProgress(req.studentId, { coins, lightning, coinsDelta, lightningDelta });
        res.json({ ok: true });
    } catch (err) {
        console.error('POST /api/state/sync-progress', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 36/37-vazifa: Leaderboard endi haqiqiy o'quvchilarning haqiqiy tanga/
// chaqmoq yig'indisidan tuziladi (avval to'liq o'ylab topilgan/fake
// ro'yxat edi). "period" - daily/weekly/monthly/alltime.
router.get('/leaderboard', studentAuthOptional, async (req, res) => {
    try {
        const scope = req.query.scope === 'region' ? 'region' : 'country';
        const period = String(req.query.period || 'alltime');
        const entries = await getRealLeaderboard(req.studentId, scope, period);
        res.json({ entries });
    } catch (err) {
        console.error('GET /api/state/leaderboard', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// 2-vazifa: Speaking Battle'dagi "Tasodifiy o'yinchi" rejimi — ikkita
// haqiqiy tizimga kirgan o'quvchini bir-biriga bog'laydi (avval to'liq
// soxta/mahalliy edi). Demo/login qilinmagan holatda (req.studentId=null)
// ishlamaydi — klient buni 400 xatolik orqali bilib, darhol "mavjud emas"
// xabarini ko'rsatadi (navbatda kutmasdan).
router.post('/battle/join', studentAuthOptional, async (req, res) => {
    try {
        const data = await joinBattleQueue(req.studentId, req.body?.words);
        res.json(data);
    } catch (err) {
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/battle/leave', studentAuthOptional, async (req, res) => {
    try {
        await leaveBattleQueue(req.studentId);
        res.json({ ok: true });
    } catch (err) {
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.get('/battle/status', studentAuthOptional, async (req, res) => {
    try {
        const data = await getBattleStatus(req.studentId, req.query?.matchId ? String(req.query.matchId) : null);
        res.json(data);
    } catch (err) {
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/battle/answer', studentAuthOptional, async (req, res) => {
    try {
        const { matchId, round, correct, elapsedMs } = req.body || {};
        if (!matchId || typeof round !== 'number') return res.status(400).json({ error: "Noto'g'ri so'rov" });
        const data = await submitBattleAnswer(req.studentId, matchId, round, !!correct, elapsedMs);
        res.json(data);
    } catch (err) {
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/battle/abandon', studentAuthOptional, async (req, res) => {
    try {
        await abandonBattleMatch(req.studentId, req.body?.matchId);
        res.json({ ok: true });
    } catch (err) {
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 148-ish: video/speaking darslardagi "Ijodiy vazifa". O'quvchi matn/audio/
// rasm yuborishi public (ilovada login yo'q); ustoz kabinetida qabul qilib
// ballash esa faqat CRM'dan (authRequired).
router.get('/creative-submissions', studentAuthOptional, async (req, res) => {
    try {
        const data = await getDemoCreativeSubmissions(req.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/creative-submissions', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/creative-submissions', studentAuthOptional, async (req, res) => {
    try {
        const { lessonId, lessonTitle, category, mediaType, text, imageUrl, audioUrl } = req.body || {};
        const record = await submitDemoCreativeSubmission({ lessonId, lessonTitle, category, mediaType, text, imageUrl, audioUrl }, req.studentId);
        res.json({ ok: true, record });
    } catch (err) {
        console.error('POST /api/state/creative-submissions', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/creative-submissions/:lessonId/grade', authRequired, async (req, res) => {
    try {
        const { scorePercent, feedback, studentId } = req.body || {};
        const record = await gradeDemoCreativeSubmission(req.params.lessonId, { scorePercent, feedback }, studentId);
        res.json({ ok: true, record });
    } catch (err) {
        console.error('POST /api/state/creative-submissions/:lessonId/grade', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 4-vazifa: CRM (ustoz kabineti)dan HAR QANDAY haqiqiy o'quvchining
// ijodiy vazifalarini ko'rish uchun — studentAuthOptional'dagi
// req.studentId faqat o'quvchining O'ZI kirganda ishlaydi, bu yerda esa
// admin/xodim tomonidan ixtiyoriy o'quvchi ID'si aniq beriladi.
router.get('/creative-submissions/student/:studentId', authRequired, async (req, res) => {
    try {
        const data = await getDemoCreativeSubmissions(req.params.studentId);
        res.json(data);
    } catch (err) {
        console.error('GET /api/state/creative-submissions/student/:studentId', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// Hamjamiyat (Community) — bitta umumiy lenta, namuna o'quvchi ilovadan va
// CRM administratoridan bir xil ko'rinadi. O'qish hammaga ochiq (public);
// post/izoh qo'shish va like bosish ham public (ilovada login yo'q — yagona
// haqiqiy foydalanuvchi namuna o'quvchi); FAQAT o'chirish operatsiyalari
// admin autentifikatsiyasini talab qiladi.
// 20-vazifa: kurs tiliga (ingliz/rus) qarab filtrlash uchun so'rovchi
// o'quvchining tili studentAuthOptional orqali aniqlanadi (login bo'lmasa
// req.studentId bo'sh qoladi — bu holda getCommunityPosts hammasini qaytaradi).
router.get('/community', studentAuthOptional, async (req, res) => {
    try {
        const lang = await resolveStudentSubjectLang(req.studentId);
        res.json({ posts: await getCommunityPosts(lang) });
    } catch (err) {
        console.error('GET /api/state/community', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

// 3-vazifa (3-bosqich): CRM "Mobil ilova → Resurslar → Hamjamiyat" moderatsiyasi
// uchun — tanlangan yo'nalish (english/russian/pmt) lentasini qaytaradi. Public
// /community endpoint'i o'quvchi tokenisiz doim 'english' lentasini beradi,
// shu sabab 'pmt' bo'lib saqlangan PMT postlari CRM'da ko'rinmay qolardi.
// Faqat xodim tokeni bilan (o'quvchi tokeni rad etiladi).
router.get('/community/moderation', authRequired, async (req, res) => {
    try {
        if (req.user?.role === 'student') return res.status(403).json({ error: "Ruxsat yo'q" });
        const lang = LEAD_LANGUAGES.includes(req.query.lang) ? req.query.lang : 'english';
        res.json({ posts: await getCommunityPosts(lang) });
    } catch (err) {
        console.error('GET /api/state/community/moderation', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/community/posts', studentAuthOptional, async (req, res) => {
    try {
        const { text, authorName, authorEmoji, imageUri } = req.body || {};
        const lang = await resolveStudentSubjectLang(req.studentId);
        const post = await addCommunityPost(text, authorName, authorEmoji, imageUri, lang);
        res.json({ ok: true, post });
    } catch (err) {
        console.error('POST /api/state/community/posts', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/community/posts/:postId/like', async (req, res) => {
    try {
        const post = await toggleCommunityPostLike(req.params.postId);
        res.json({ ok: true, post });
    } catch (err) {
        console.error('POST /api/state/community/posts/:postId/like', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/community/posts/:postId/comments', async (req, res) => {
    try {
        const { text, parentId, authorName, authorEmoji } = req.body || {};
        const comment = await addCommunityComment(req.params.postId, text, parentId, authorName, authorEmoji);
        res.json({ ok: true, comment });
    } catch (err) {
        console.error('POST /api/state/community/posts/:postId/comments', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.post('/community/posts/:postId/comments/:commentId/like', async (req, res) => {
    try {
        const comment = await toggleCommunityCommentLike(req.params.postId, req.params.commentId);
        res.json({ ok: true, comment });
    } catch (err) {
        console.error('POST /api/state/community/posts/:postId/comments/:commentId/like', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// Faqat CRM admin — istalgan postni yoki izohni butunlay o'chiradi.
router.delete('/community/posts/:postId', authRequired, async (req, res) => {
    try {
        await deleteCommunityPost(req.params.postId);
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/state/community/posts/:postId', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

router.delete('/community/posts/:postId/comments/:commentId', authRequired, async (req, res) => {
    try {
        await deleteCommunityComment(req.params.postId, req.params.commentId);
        res.json({ ok: true });
    } catch (err) {
        console.error('DELETE /api/state/community/posts/:postId/comments/:commentId', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

// 139-ish: Mavriyat Shop buyurtmalarining yetkazib berish holati — namuna
// o'quvchi ilova orqali buyurtma qo'shadi (public), o'zining buyurtmalarini
// o'qiydi (public). Bosqichni o'zgartirish (Kanban'da surish) esa CRM'ning
// umumiy PATCH /api/state -> shopOrders kaliti orqali (authRequired) amalga
// oshadi — bookRoadmap bilan bir xil naqsh.
router.get('/demo-shop-orders', studentAuthOptional, async (req, res) => {
    try {
        res.json({ orders: await getDemoShopOrders(req.studentId) });
    } catch (err) {
        console.error('GET /api/state/demo-shop-orders', err);
        res.status(500).json({ error: 'Xatolik' });
    }
});

router.post('/demo-shop-orders', studentAuthOptional, async (req, res) => {
    try {
        const { productId, productName, category, price } = req.body || {};
        const order = await addDemoShopOrder(productId, productName, category, price, req.studentId);
        res.json({ ok: true, order });
    } catch (err) {
        console.error('POST /api/state/demo-shop-orders', err);
        res.status(400).json({ error: err.message || 'Xatolik' });
    }
});

function crmStateRequired(req, res, next) {
    if (!['admin', 'rop', 'boshliq', 'sales_manager', 'teacher', 'employee', 'targetolog', 'hr', 'hr-menejer', 'tozalovchi'].includes(req.user?.role)) {
        return res.status(403).json({ error: 'CRM ma\'lumotlariga ruxsat yo\'q' });
    }
    next();
}

function crmStateMutationRequired(req, res, next) {
    // 23-vazifa: Targetolog Marketing bo'limidagi kunlik reklama
    // ma'lumotlarini (targetDailyAdSpend) va rejani (targetMonitoringPlan)
    // saqlashi kerak - shu ikkisi uchun kirish beriladi, boshqa hech qanday
    // CRM maydonini o'zgartira olmaydi (pastda, handlerning o'zida
    // cheklanadi).
    // 32-vazifa: ustoz o'z kabinetida davomat belgilashi va o'quvchini
    // baholashi SHART - ilgari bu ro'yxatda 'teacher' umuman yo'q edi, shu
    // sabab har qanday davomat/baho saqlash urinishi 403 bilan qaytardi
    // ("Umumiy CRM snapshotini faqat admin yoki ROP..."). Endi ustozga
    // FAQAT o'ziga tegishli uch kalit (davomat, baholar) uchun kirish
    // beriladi - pastda, handlerning o'zida yana ham torroq cheklanadi.
    if (!['admin', 'rop', 'boshliq', 'targetolog', 'teacher', 'hr'].includes(req.user?.role)) {
        return res.status(403).json({
            error: 'Umumiy CRM snapshotini faqat admin, ROP yoki Targetolog (faqat Marketing ma\'lumotlari) yangilashi mumkin'
        });
    }
    next();
}

// 6-vazifa: «Maktablar» katalogi (ma'muriyat kontaktlari bilan) — faqat Sotuv bo'limiga kiradigan rollarga
const SCHOOL_DIRECTORY_ROLES = ['admin', 'rop', 'boshliq', 'sales_manager', 'targetolog'];

// opts.lite — boshlang'ich yuklash va PATCH javobi uchun: lidlar yo'q (ular /api/leads?sync=1 orqali
// sahifalab keladi). Avval har kirishda 7+ MB JSON (lidlar arxivi bilan) bitta bo'lib kelardi.
// Xodimlar ro'yxati / tuzilma / xodim HR yozuvlarini o'zgartirish: admin, boshqaruvchi, HR (ROP — yo'q)
const canEditHrRoster = user => !user?.imp && ((user?.role === 'admin' && user?.realRole !== 'administrator')
    || ['hr', 'hr-menejer'].includes(user?.realRole || user?.role));
const canSeeHrPii = user => !user?.imp && ((user?.role === 'admin' && user?.realRole !== 'administrator') || ['hr', 'hr-menejer'].includes(user?.realRole || user?.role));
async function getStateForUser(user, opts = {}) {
    const lite = Boolean(opts.lite);
    const state = await getFullState({ withLeads: !lite || user.role === 'sales_manager' });
    if (lite && !state.leads) delete state.leads;
    if (SCHOOL_DIRECTORY_ROLES.includes(user.role)) state.schoolDirectory = await getSchoolDirectory();
    if (user.role === 'sales_manager') {
        // Menejerlar reytingi uchun PII'siz umumiy ko'rsatkichlar qoladi;
        // kartochkalarning o'zi esa faqat shu menejerga tegishli bo'ladi.
        state.salesLeadStats = Object.values(state.leads || {}).flat().map(lead => ({
            managerId: lead.managerId || '',
            status: lead.status || '',
            source: lead.source || 'Organik',
            date: lead.date || '',
            createdAt: lead.createdAt || null,
            closedDate: lead.closedDate || null,
            // salesMonth.closedDate zanjiri (closedDate → updatedAt) admin ko'rinishi bilan bir xil bo'lsin — avval yo'q edi, menejerda «0 sotuv»
            updatedAt: lead.updatedAt || null,
            paymentClosedSurvey: lead.paymentClosedSurvey ? {
                actualAmount: lead.paymentClosedSurvey.actualAmount,
                totalAmount: lead.paymentClosedSurvey.totalAmount,
                closedDate: lead.paymentClosedSurvey.closedDate
            } : null,
            paymentSurvey: lead.paymentSurvey ? {
                paidAmount: lead.paymentSurvey.paidAmount,
                totalAmount: lead.paymentSurvey.totalAmount
            } : null
        }));
        const managerId = await getSalesManagerIdForUser(user.id);
        if (!lite) state.leads = managerId ? await getLeads({ managerId }) : Object.fromEntries(LEAD_LANGUAGES.map(lang => [lang, []]));
        state.archive = [];
    } else if (user.role === 'targetolog') {
        // 8-vazifa: Targetolog Sotuv bo'limini TO'LIQ ko'rishi kerak (barcha
        // menejerlar, barcha ustunlar, izohlar) - state.leads cheklanmaydi.
        // Faqat mutatsiya endi ham blokланадi: bu rol leadMutationRequired/
        // crmStateMutationRequired ro'yxatlarida yo'q, shu sabab har qanday
        // yozish/o'chirish so'rovi serverda 403 bilan rad etiladi.
        state.archive = [];
    } else if (user.role === 'rop') {
        // V2: ROPlar bir-birining jamoasini ko'rmaydi (jamoalar sozlangan bo'lsa)
        const scope = await leadBoard.scopeFor(pool, user);
        if (!scope.all) {
            for (const lang of Object.keys(state.leads || {})) {
                state.leads[lang] = (state.leads[lang] || []).filter(l => leadBoard.leadInScope(scope, l));
            }
            state.archive = [];
        }
    } else if (!['admin', 'rop', 'boshliq'].includes(user.role)) {
        // Ustoz/xodim kabinetiga Sotuv lidlarining PII ma'lumoti kerak emas.
        state.leads = Object.fromEntries(LEAD_LANGUAGES.map(lang => [lang, []]));
        state.archive = [];
    }
    // Marketing moliyasi (target reja va reklama sarfi) — faqat admin/ROP/targetolog; sotuv, ustoz va boshqalarga yuborilmaydi
    if (!require('../services/marketing').canView(user)) { delete state.targetMonitoringPlan; delete state.targetDailyAdSpend; }
    // Shaxsiy ma'lumot (pasport, PINFL, karta) faqat HR / admin / boshqaruvchi'ga — boshqa rollarga sizmaydi
    if (!canSeeHrPii(user) && Array.isArray(state.hrEmployees)) {
        state.hrEmployees = state.hrEmployees.map(({ cardNumber, passportSeries, pinfl, ...rest }) => rest);
    }
    // HR (admin/boshqaruvchi emas): oddiy bo'lmagan xodimlar ID'lari — UI ularda Tahrirlash/O'chirish/Nofaol ko'rsatmaydi
    // (qoida server/services/hrAccess.js hrCanManage; server baribir rad etadi). Faqat o'qish uchun, PATCH'da e'tiborsiz.
    if (!(user?.role === 'admin' && user?.realRole !== 'administrator') && Array.isArray(state.hrEmployees)) {
        const A = require('../services/hrAccess');
        const idx = await A.loadAccountIndex(pool);
        state.hrLockedIds = state.hrEmployees.filter(e => !A.hrCanManage(e, idx)).map(e => e.id);
    }
    // O'quvchi parol hash'i hech bir rolga yuborilmaydi; Student App login maydonlari faqat loginni boshqara oladiganlarga
    // (admin/boshqaruvchi/qabulxona — hammasi, ROP — jamoasi, sotuv — o'zining o'quvchilari; PUT app-login bilan bir xil)
    if (Array.isArray(state.students)) state.students = await publicStudentsFor(pool, user, state.students);
    if (lite) {
        delete state.leads; state.leadsDeferred = true;
        // /api/state/core bilan bir xil versiya — birinchi 30 soniyalik tekshiruv ham 204 bo'lsin
        state.coreV = require('node:crypto').createHash('sha1')
            .update(JSON.stringify({ teachers: state.teachers, students: state.students })).digest('hex').slice(0, 16);
    }
    return state;
}

// O'quvchilar/ustozlar o'zgardimi — 30 soniyalik tekshiruv. Avval buning uchun butun /api/state
// (7+ MB) qayta yuklanardi; endi faqat shu ikki ro'yxat, o'zgarmagan bo'lsa 204 (0 bayt).
router.get('/core', authRequired, crmStateRequired, async (req, res) => {
    try {
        const core = await getCoreState();
        if (Array.isArray(core.students)) core.students = await publicStudentsFor(pool, req.user, core.students);
        const body = JSON.stringify(core);
        const v = require('node:crypto').createHash('sha1').update(body).digest('hex').slice(0, 16);
        res.set('Cache-Control', 'no-store');
        if (String(req.query.v || '') === v) return res.status(204).end();
        res.type('application/json').send(`{"v":"${v}",${body.slice(1)}`);
    } catch (err) {
        console.error('GET /api/state/core', err);
        res.status(500).json({ error: 'Ma\'lumotlarni yuklashda xatolik' });
    }
});

router.get('/', authRequired, crmStateRequired, async (req, res) => {
    try {
        res.json(await getStateForUser(req.user, { lite: req.query.lite === '1' }));
    } catch (err) {
        console.error('GET /api/state', err);
        res.status(500).json({ error: 'Ma\'lumotlarni yuklashda xatolik' });
    }
});

router.patch('/', authRequired, crmStateMutationRequired, clientVersionRequired, async (req, res) => {
    try {
        const body = req.body || {};
        const isFullAccess = ['admin', 'rop', 'boshliq'].includes(req.user.role);
        // 23-vazifa: Targetolog FAQAT Marketing bo'limiga tegishli ikki
        // kalitni (reja va kunlik reklama ma'lumoti) saqlashi mumkin -
        // boshqa hech qanday CRM maydonini o'zgartira olmaydi.
        // 32-vazifa: Ustoz FAQAT davomat (asosiy/yordamchi) va jonli dars
        // baholarini saqlashi mumkin - boshqa hech qanday CRM maydonini
        // o'zgartira olmaydi.
        const allowed = isFullAccess ? [
            'teachers', 'students', 'salesManagers', 'timetable',
            'mainAttendance', 'assistantAttendance', 'payments', 'hrEmployees',
            'bookRoadmap', 'mobileContent',
            'scripts', 'bonusHistory', 'bonusData', 'salesPlan', 'cashFlow', 'orgChart', 'manualMetrics',
            'liveGrades', 'demoStudentId', 'studentMessages', 'peerMessages', 'shopOrders',
            // individualSalesPlans avvaldan shu yerda yo'q edi - shu sabab
            // saqlanmay, faqat brauzer keshida qolib ketardi. targetMonitoringPlan
            // (10-vazifa) - Target Monitoringi rejasi.
            // targetMonitoringPlan / targetDailyAdSpend — endi faqat PUT /api/marketing/target/{plan,daily} orqali (birlashtiriladi);
            // PATCH orqali butun obyektni almashtirish yopiq — eski klient yuborsa jim e'tiborsiz qoladi (TARGET_KEYS)
            'individualSalesPlans',
            // 11-vazifa: PMT guruhlari (PMT 1–50) — faqat admin / ROP / boshliq yozadi
            // (server/services/pmtGroups.js normalizatori orqali); o'qish esa barcha
            // CRM rollariga — getStateForUser bu kalitni hech bir rol uchun kesmaydi.
            'pmtGroups',
            // 24-vazifa: Ingliz tili guruhlari (A1–A50) — xuddi shunday, faqat admin / ROP / boshliq
            'englishGroups',
            // 4-vazifa: boshqa yo'nalishlar guruhlari — xuddi shunday
            'langGroups'
        ] : req.user.role === 'teacher'
            ? ['mainAttendance', 'assistantAttendance', 'liveGrades']
            : req.user.role === 'hr' ? ['hrEmployees', 'orgChart']
            : [];
        if (isFullAccess) allowed.push('archive');
        // 5-vazifa: Administrator HR (xodimlar, tuzilma, yo'riqnomalar) va Marketing ma'lumotlarini yozmaydi
        const ADMINISTRATOR_BLOCKED = new Set(['hrEmployees', 'orgChart', 'guides', 'targetMonitoringPlan', 'targetDailyAdSpend']);
        // Rahbar qarori: xodimlar ro'yxati va tuzilmani (hrEmployees, orgChart) faqat admin, boshqaruvchi va HR
        // o'zgartiradi — ROP (va boshqa rollar) bulk-save qilsa ham bu kalitlar e'tiborsiz qoladi, qolganlari saqlanadi
        const HR_KEYS = new Set(['hrEmployees', 'orgChart']);
        const hrWriter = canEditHrRoster(req.user);
        const allowedKeys = allowed.filter(key => !(req.user.realRole === 'administrator' && ADMINISTRATOR_BLOCKED.has(key))
            && !(HR_KEYS.has(key) && !hrWriter));
        const partial = {};
        allowedKeys.forEach(key => { if (body[key] !== undefined) partial[key] = body[key]; });
        const TARGET_KEYS = ['targetMonitoringPlan', 'targetDailyAdSpend'];
        if (!Object.keys(partial).length && TARGET_KEYS.some(key => body[key] !== undefined))
            return res.json({ ok: true, ignored: TARGET_KEYS.filter(key => body[key] !== undefined), state: await getStateForUser(req.user, { lite: true }) });
        if (!Object.keys(partial).length) {
            if (!hrWriter && [...HR_KEYS].some(key => body[key] !== undefined))
                return res.status(403).json({ error: "Xodimlar ro'yxatini faqat admin, boshqaruvchi yoki HR o'zgartiradi", code: 'HR_READONLY' });
            return res.status(400).json({ error: 'Yangilash uchun ma\'lumot yuborilmadi' });
        }
        // HR (admin/boshqaruvchi emas) imtiyozli xodimlarga tega olmaydi va imtiyozli lavozim bera olmaydi (db.js guardHrPrivilegedEmployees)
        const hrRestricted = !(req.user.role === 'admin' && req.user.realRole !== 'administrator');
        const { warnings } = await patchState(partial, { hrRestricted });
        if (warnings.length) console.warn('PATCH /api/state: o\'zgarish(lar) rad etildi (HR himoyasi yoki noto\'g\'ri tur)', req.user.email, warnings);
        res.json({ ok: true, ...(warnings.length ? { warnings } : {}), state: await getStateForUser(req.user, { lite: true }) });
    } catch (err) {
        console.error('PATCH /api/state', err);
        if ([400, 403, 409].includes(err.status))
            return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
        res.status(500).json({ error: 'Saqlashda xatolik' });
    }
});

// 32-vazifa: ustoz davomatni umumiy CRM snapshotini yozmasdan, faqat o'z
// o'quvchisi uchun saqlaydi. Shu orqali boshqa ustoz davomatini tasodifan
// almashtirish ham, "faqat admin yoki ROP" xatosi ham bartaraf bo'ladi.
router.post('/teacher-attendance', authRequired, async (req, res) => {
    try {
        if (!['admin', 'rop', 'boshliq', 'teacher'].includes(req.user?.role)) {
            return res.status(403).json({ error: 'Davomat belgilashga ruxsat yo\'q' });
        }
        const result = await recordTeacherAttendance({ actor: req.user, ...(req.body || {}) });
        res.json({ ok: true, ...result });
    } catch (err) {
        console.error('POST /api/state/teacher-attendance', err);
        res.status(400).json({ error: err.message || 'Davomatni saqlab bo\'lmadi' });
    }
});

module.exports = router;
