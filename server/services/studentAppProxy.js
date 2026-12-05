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

const HOP = new Set(['connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization', 'te', 'trailer',
    'transfer-encoding', 'upgrade', 'host']);

function createProxy(target, { timeoutMs = 30000, logger = console } = {}) {
    const base = new URL(target);
    const mod = base.protocol === 'https:' ? https : http;
    const agent = new mod.Agent({ keepAlive: true, maxSockets: 64 });
    const prefix = base.pathname.replace(/\/+$/, '');
    return function studentAppProxy(req, res) {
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
        const up = mod.request({
            protocol: base.protocol, hostname: base.hostname, port: base.port || undefined, agent,
            method: req.method, path: prefix + req.originalUrl, headers, timeout: timeoutMs,
        }, upRes => {
            const out = {};
            for (const [k, v] of Object.entries(upRes.headers)) if (!HOP.has(k.toLowerCase())) out[k] = v;
            // mavr-app to'liq URL bilan yo'naltirsa (Location: https://<mavr-app>/student/...) — mavriyat.uz ichida qolsin
            if (typeof out.location === 'string' && out.location.startsWith(base.origin)) out.location = out.location.slice(base.origin.length) || '/';
            res.writeHead(upRes.statusCode || 502, out);
            upRes.pipe(res);
        });
        up.on('timeout', () => up.destroy(Object.assign(new Error('timeout'), { code: 'ETIMEDOUT' })));
        up.on('error', err => {
            logger.error('[student-app-proxy]', req.method, req.originalUrl.split('?')[0], err.code || err.message);
            if (res.headersSent) return res.destroy();
            res.status(502).type('html').send("<!doctype html><meta charset=utf-8><title>Mavr</title><p style=\"font-family:sans-serif;padding:24px\">O'quvchi ilovasi vaqtincha ishlamayapti. Birozdan keyin qayta urinib ko'ring.</p>");
        });
        req.on('aborted', () => up.destroy());
        req.pipe(up);
    };
}

module.exports = { createProxy };
