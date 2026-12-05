'use strict';
// Rahbar qarori (2026-12-05): Student App mavriyat.uz/student manzilida ochiladi. CRM serveri /student/* so'rovlarini
// Student App (mavr-app) serveriga YO'LNI O'ZGARTIRMASDAN uzatadi (reverse proxy): mavr-app ilovani ham /, ham
// /student ostida beradi va frontend fayl/API'ni doim /student/... dan so'raydi. Shu sabab:
// - login, sessiya (localStorage tokeni), API, assetlar, PWA manifest (start_url /student/), service worker
//   (/student/sw.js, scope /student/) va push — hammasi mavriyat.uz domenida ishlaydi;
// - to'g'ridan manzil (mavr-app-production.up.railway.app, Android TWA) o'zgarmaydi.
// Yoqish: STUDENT_APP_URL (masalan https://mavr-app-production.up.railway.app). Bo'sh bo'lsa — eski xatti-harakat.
// Helmet/CORS/JSON parser/kompressiyadan OLDIN ulanadi: tana oqim sifatida uzatiladi, javob sarlavhalari mavr-app'niki.
const http = require('http');
const https = require('https');

// Mustaqil QA (2026-12-05): proksi javoblariga xavfsizlik sarlavhalari. mavr-app CRM bilan BIR originda
// (mavriyat.uz) — X-Frame-Options SAMEORIGIN / frame-ancestors 'self' (CRM «Mobil ilova» iframe'i ishlaydi,
// boshqa saytlar ramkaga ololmaydi). CSP mavr-app'ga moslangan: skriptlar faqat o'zidan (inline skript yo'q),
// Inter shrifti Google Fonts'dan, rasm/audio — o'zi + https (CRM/Telegram avatarlari), data:/blob:.
const SECURITY_HEADERS = {
    'x-frame-options': 'SAMEORIGIN',
    'x-content-type-options': 'nosniff',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'content-security-policy': [
        "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' data: https://fonts.gstatic.com", "img-src 'self' data: blob: https:", "media-src 'self' data: blob: https:",
        "connect-src 'self'", "worker-src 'self'", "manifest-src 'self'", "frame-ancestors 'self'", "base-uri 'self'",
        "form-action 'self'", "object-src 'none'",
    ].join('; '),
};
// mavr-app admin API'si mavriyat.uz orqali ochiq emas — admin o'z to'g'ridan manzilida qoladi.
// Yo'l normallashtiriladi (katta-kichik harf, %xx, takror / , \\) — Express yo'nalishi katta-kichik harfni farqlamaydi.
function blockedPath(originalUrl) {
    let p = String(originalUrl || '').split('?')[0].split('#')[0];
    for (let i = 0; i < 3; i++) { try { const d = decodeURIComponent(p); if (d === p) break; p = d; } catch { return true; } }
    p = p.replace(/\\/g, '/').replace(/\/{2,}/g, '/').toLowerCase();
    const parts = [];
    for (const seg of p.split('/')) { if (seg === '..') parts.pop(); else if (seg && seg !== '.') parts.push(seg); }
    const norm = '/' + parts.join('/');
    if (norm !== '/student' && !norm.startsWith('/student/')) return true;
    return /^\/student\/(api\/admin|admin)(\/|$)/.test(norm) || /^\/student\/admin\.html$/.test(norm);
}

const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer',
    'transfer-encoding', 'upgrade', 'host']);

function createProxy(target, { timeoutMs = 30000, logger = console } = {}) {
    const base = new URL(target);
    const mod = base.protocol === 'https:' ? https : http;
    const agent = new mod.Agent({ keepAlive: true, maxSockets: 64 });
    const prefix = base.pathname.replace(/\/+$/, '');
    return function studentAppProxy(req, res) {
        // 2-QA: Express o'zi qo'ygan X-Powered-By (proksi helmet'dan oldin ulanadi) — texnologiya oshkor qilinmaydi
        res.removeHeader('x-powered-by');
        if (blockedPath(req.originalUrl)) {
            for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
            return res.status(404).json({ error: 'Topilmadi' });
        }
        const headers = {};
        for (const [k, v] of Object.entries(req.headers)) if (!HOP.has(k.toLowerCase())) headers[k] = v;
        // CRM sessiya cookie'lari Student App'ga kerak emas (u Bearer token ishlatadi)
        delete headers.cookie;
        headers.host = base.host;
        const ip = req.socket?.remoteAddress || '';
        headers['x-forwarded-for'] = headers['x-forwarded-for'] ? `${headers['x-forwarded-for']}, ${ip}` : ip;
        headers['x-forwarded-host'] = req.headers.host || '';
        headers['x-forwarded-proto'] = req.headers['x-forwarded-proto'] || (req.socket?.encrypted ? 'https' : 'http');
        headers['x-forwarded-prefix'] = '/student';
        // B1 (2-QA): o'quvchining asl IP'si mavr-app'ga imzolangan sarlavhada (mavr-app uni CRM student-login'ga uzatadi,
        // CRM cheklovi shu IP bo'yicha). Mijozdan kelgan shu nomli sarlavhalar o'chiriladi (soxtalashtirib bo'lmaydi).
        const lim = require('./studentLoginLimit');
        delete headers[lim.IP_HEADER]; delete headers[lim.SIG_HEADER];
        const signed = lim.signClientIp(req.ip || ip);
        if (signed) { headers[lim.IP_HEADER] = signed.ip; headers[lim.SIG_HEADER] = signed.sig; }
        const up = mod.request({
            protocol: base.protocol, hostname: base.hostname, port: base.port || undefined, agent,
            method: req.method, path: prefix + req.originalUrl, headers, timeout: timeoutMs,
        }, upRes => {
            const out = {};
            for (const [k, v] of Object.entries(upRes.headers)) if (!HOP.has(k.toLowerCase())) out[k] = v;
            delete out['x-powered-by'];
            // mavr-app to'liq URL bilan yo'naltirsa (Location: https://<mavr-app>/student/...) — mavriyat.uz ichida qolsin
            if (typeof out.location === 'string' && out.location.startsWith(base.origin)) out.location = out.location.slice(base.origin.length) || '/';
            for (const [k, v] of Object.entries(SECURITY_HEADERS)) out[k] = v;
            res.writeHead(upRes.statusCode || 502, out);
            upRes.pipe(res);
        });
        up.on('timeout', () => up.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
        up.on('error', err => {
            logger.error('[student-app-proxy]', req.method, req.originalUrl.split('?')[0], err.code || err.message);
            if (res.headersSent) return res.destroy();
            for (const [k, v] of Object.entries(SECURITY_HEADERS)) res.setHeader(k, v);
            res.status(502).type('html').send("<!doctype html><meta charset=utf-8><title>Mavr</title><p style=\"font-family:sans-serif;padding:24px\">O'quvchi ilovasi vaqtincha ishlamayapti. Birozdan keyin qayta urinib ko'ring.</p>");
        });
        req.on('aborted', () => up.destroy());
        req.pipe(up);
    };
}

module.exports = { createProxy, blockedPath, SECURITY_HEADERS };
