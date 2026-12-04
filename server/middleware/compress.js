'use strict';
// Javoblarni gzip bilan siqish (tashqi paketsiz). Sekin internetda eng katta yutuq:
// /api/leads, /api/state JSON'lari va js/app.js ~6-10 baravar kichrayadi.
// Faqat matnli turlar (JSON, JS, CSS, HTML, SVG) va 1 KB dan kattalari siqiladi; audio/PDF/rasm
// va oqimli (text/event-stream) javoblar o'zgarishsiz o'tadi. Statik fayllarning siqilgan nusxasi
// ETag bo'yicha xotirada saqlanadi (app.js har so'rovda qayta siqilmaydi).
const zlib = require('zlib');

const COMPRESSIBLE = /^(text\/(?!event-stream)|application\/(json|javascript|x-javascript|xml|manifest\+json)|image\/svg\+xml)/i;
const MIN_BYTES = 1024;
const staticCache = new Map();
const CACHE_MAX = 60;

function compress() {
    return function compressMiddleware(req, res, next) {
        if (req.method === 'HEAD' || !/\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))) return next();
        const write = res.write;
        const end = res.end;
        let mode = null; // null — hali aniqlanmagan, 'pass' — o'zgarishsiz, 'buf' — yig'ib siqiladi
        let chunks = null;
        const decide = () => {
            if (mode) return mode;
            const type = String(res.getHeader('Content-Type') || '');
            const ok = res.statusCode === 200 && !res.getHeader('Content-Encoding') && !res.getHeader('Content-Range') && COMPRESSIBLE.test(type);
            mode = ok ? 'buf' : 'pass';
            if (ok) { chunks = []; res.vary('Accept-Encoding'); }
            return mode;
        };
        const toBuf = (chunk, encoding) => Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk, typeof encoding === 'string' ? encoding : 'utf8');
        res.write = function (chunk, encoding, cb) {
            if (decide() === 'pass') return write.apply(this, arguments);
            if (chunk != null) chunks.push(toBuf(chunk, encoding));
            const done = typeof encoding === 'function' ? encoding : cb;
            if (typeof done === 'function') process.nextTick(done);
            return true;
        };
        res.end = function (chunk, encoding, cb) {
            if (typeof chunk === 'function') { cb = chunk; chunk = null; encoding = null; }
            else if (typeof encoding === 'function') { cb = encoding; encoding = null; }
            if (decide() === 'pass') return end.call(this, chunk, encoding, cb);
            if (chunk != null) chunks.push(toBuf(chunk, encoding));
            const body = Buffer.concat(chunks);
            chunks = null;
            if (body.length < MIN_BYTES) return end.call(this, body, cb);
            const send = gz => {
                res.removeHeader('Content-Length');
                res.setHeader('Content-Encoding', 'gzip');
                res.setHeader('Content-Length', gz.length);
                end.call(res, gz, cb);
            };
            const etag = res.getHeader('ETag');
            const key = etag && !req.path.startsWith('/api/') ? `${req.path}|${etag}|${body.length}` : null;
            if (key && staticCache.has(key)) { send(staticCache.get(key)); return this; }
            zlib.gzip(body, { level: 6 }, (err, gz) => {
                if (err) { end.call(res, body, cb); return; }
                if (key) {
                    staticCache.set(key, gz);
                    if (staticCache.size > CACHE_MAX) staticCache.delete(staticCache.keys().next().value);
                }
                send(gz);
            });
            return this;
        };
        next();
    };
}

module.exports = { compress };
