'use strict';
// Student App 2-QA (2026-12-05), B1: /api/auth/student-login cheklovi.
// Avval cheklov faqat IP bo'yicha edi — mavr-app hamma o'quvchi so'rovini BITTA IP'dan yuboradi, shuning uchun
// 10 ta soxta urinish BARCHA o'quvchilarni 1 daqiqaga bloklardi. Endi ikki mustaqil cheklov (faqat muvaffaqiyatsiz
// urinishlar sanaladi):
//   1) LOGIN kaliti bo'yicha (hrAccess.loginKey: telefon — oxirgi 9 raqam, matn — kichik harf): 10 urinish / 15 daq;
//   2) o'quvchining ASL IP'si bo'yicha: 20 urinish / 1 daq.
// Asl IP: mavr-app uni imzolangan sarlavhada yuboradi (x-mavr-client-ip + x-mavr-client-sig = "<ts>.<HMAC>",
// HMAC-SHA256(STUDENT_APP_SHARED_SECRET, "<ip>|<ts>"), 2 daqiqa amal qiladi). Imzo to'g'ri bo'lmasa sarlavhalar
// e'tiborsiz — req.ip ishlatiladi (trust proxy = 1: faqat Railway qatlamiga ishoniladi, X-Forwarded-For'ga ko'r-ko'rona
// ishonilmaydi). STUDENT_APP_SHARED_SECRET bo'lmasa mavr-app so'rovlari bitta IP'da qoladi (login cheklovi baribir ishlaydi).
// CRM proksisi (/student → mavr-app) ham shu imzo bilan asl IP'ni mavr-app'ga uzatadi (studentAppProxy.js).
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');

const IP_HEADER = 'x-mavr-client-ip';
const SIG_HEADER = 'x-mavr-client-sig';
const MAX_SKEW_MS = 2 * 60 * 1000;

const secret = () => String(process.env.STUDENT_APP_SHARED_SECRET || '').trim();

function signClientIp(ip, key = secret(), now = Date.now()) {
    if (!key || !ip) return null;
    const ts = String(Math.floor(now / 1000));
    const mac = crypto.createHmac('sha256', key).update(`${ip}|${ts}`).digest('hex');
    return { ip: String(ip), sig: `${ts}.${mac}` };
}

// Imzo to'g'ri va yangi bo'lsa — asl IP, aks holda null
function verifiedClientIp(req, key = secret(), now = Date.now()) {
    if (!key) return null;
    const ip = String(req.headers[IP_HEADER] || '').trim();
    const sig = String(req.headers[SIG_HEADER] || '').trim();
    const m = /^(\d{9,12})\.([0-9a-f]{64})$/.exec(sig);
    if (!ip || ip.length > 64 || !/^[0-9a-fA-F:.]+$/.test(ip) || !m) return null;
    if (Math.abs(now - Number(m[1]) * 1000) > MAX_SKEW_MS) return null;
    const want = crypto.createHmac('sha256', key).update(`${ip}|${m[1]}`).digest();
    const got = Buffer.from(m[2], 'hex');
    return got.length === want.length && crypto.timingSafeEqual(got, want) ? ip : null;
}

const clientIp = req => verifiedClientIp(req) || req.ip || '';

function createStudentLoginLimiters({ loginKey = require('./hrAccess').loginKey } = {}) {
    const msg = { error: "Juda ko'p urinish. Birozdan keyin qayta urining.", code: 'RATE_LIMITED' };
    const byLogin = rateLimit({
        windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
        message: { ...msg, error: "Bu login uchun juda ko'p urinish. 15 daqiqadan keyin qayta urining.", scope: 'login' },
        keyGenerator: req => 'sl:' + (loginKey(String(req.body?.login || '')) || '-'),
    });
    const byIp = rateLimit({
        windowMs: 60 * 1000, max: 20, standardHeaders: true, legacyHeaders: false, skipSuccessfulRequests: true,
        message: { ...msg, error: "Juda ko'p urinish. 1 daqiqa kutib qayta urining.", scope: 'ip' },
        keyGenerator: req => 'si:' + rateLimit.ipKeyGenerator(clientIp(req)),
        validate: { keyGeneratorIpFallback: false },
    });
    return [byIp, byLogin];
}

module.exports = { IP_HEADER, SIG_HEADER, signClientIp, verifiedClientIp, clientIp, createStudentLoginLimiters };
