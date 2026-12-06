// CRM statik fayllari: keshlash, versiyalash va production bundle.
//
// 1) Versiya = fayl MAZMUNINING xeshi. Ildizdagi HTML sahifalar (index, login,
//    jamoa, davomat, register, student-profile) yuborilishidan oldin ulardagi
//    mahalliy .js/.css havolalariga `?v=<xesh>` qo'yiladi (qo'lda yozilgan ?v=
//    qiymati almashtiriladi, versiyasizlariga qo'shiladi). Shu sabab:
//      • `?v=` serverdagi faylning hozirgi xeshiga TENG bo'lsa — javob
//        `immutable` (1 yil) keshlanadi: URL faqat mazmun o'zgarganda o'zgaradi;
//      • `?v=` yo'q yoki eskirgan (deploy paytida ochiq qolgan eski HTML) — `no-cache`.
//    Qo'lda ?v= oshirishni unutish endi eski kodni keshda qoldira olmaydi.
//    `type="module"` skriptlariga ?v= qo'yilmaydi: Jamoa App modullari bir-birini
//    versiyasiz yo'l bilan import qiladi (masalan staff.js → '../main.js'); HTML'dagi
//    `main.js?v=..` boshqa URL bo'lib, modul IKKI marta ishga tushardi. Versiyasiz
//    modullar `no-cache` (har kirishda 304 tekshiruv) — eski kod qolib ketmaydi.
// 2) Production'da index.html'dagi CSS fayllar bitta, oxiridagi ketma-ket
//    <script src> fayllar ikki bundle'ga (app.js'gacha / app.js va keyingilari)
//    esbuild bilan yig'iladi: tartib aynan saqlanadi, fayllar `;` bilan oddiy
//    ulanadi (global funksiyalar/o'zgaruvchilar avvalgidek bitta global doirada),
//    minify faqat lokal nomlarni qisqartiradi (top-level nomlar o'zgarmaydi).
//    Bundle xotirada quriladi (diskka yozilmaydi), nomida mazmun xeshi bor.
//    Yig'ishda xato bo'lsa — ogohlantirish va alohida fayllar rejimi (avvalgidek).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const zlib = require('node:zlib');

const IMMUTABLE = 'public, max-age=31536000, immutable';
const NO_CACHE = 'no-cache';
const HASH_LEN = 10;
const ASSET_EXT = /\.(?:js|mjs|css)$/i;
const ROOT_HTML = /^\/([A-Za-z0-9_-]+)(?:\.html)?$/;

const sha = buf => crypto.createHash('sha256').update(buf).digest('hex').slice(0, HASH_LEN);

function bundleWanted(env = process.env) {
    if (env.CRM_ASSET_BUNDLE === '1') return true;
    if (env.CRM_ASSET_BUNDLE === '0') return false;
    return env.NODE_ENV === 'production' || !!env.RAILWAY_ENVIRONMENT_NAME || !!env.RAILWAY_ENVIRONMENT;
}

function createStaticAssets({ root, bundle = bundleWanted(), logger = console, blocked = null, recheckMs = 2000 } = {}) {
    const hashCache = new Map(); // abs path → { key, hash }

    function statKey(st) { return `${st.mtimeMs}:${st.size}`; }
    function hashOfFile(abs, st) {
        try {
            st = st || fs.statSync(abs);
            if (!st.isFile()) return '';
            const key = statKey(st);
            const hit = hashCache.get(abs);
            if (hit && hit.key === key) return hit.hash;
            const hash = sha(fs.readFileSync(abs));
            hashCache.set(abs, { key, hash });
            return hash;
        } catch { return ''; }
    }
    // Brauzer manzili (/js/a.js) → diskdagi fayl (faqat ROOT ichida, yopiq papkalarsiz)
    function resolveUrl(urlPath) {
        const clean = urlPath.replace(/^\.?\//, '');
        if (!clean || clean.includes('..') || clean.startsWith('/')) return null;
        if (blocked && blocked.test('/' + clean)) return null;
        const abs = path.join(root, clean);
        return abs.startsWith(root + path.sep) ? abs : null;
    }

    // HTML ichidagi mahalliy .js/.css havolalariga ?v=<mazmun xeshi>
    function versionHtml(html) {
        return html.replace(/<(script|link)\b[^>]*>/gi, tag => {
            if (/^<script/i.test(tag) && /\btype\s*=\s*["']?module/i.test(tag)) return tag;
            return tag.replace(/(\s(?:src|href)=")([^"?#]+)(?:\?v=[^"&#]*)?(")/i, (m, pre, url, post) => {
                if (/^[a-z][a-z0-9+.-]*:|^\/\//i.test(url) || !ASSET_EXT.test(url)) return m;
                const abs = resolveUrl(url);
                const hash = abs && hashOfFile(abs);
                return hash ? `${pre}${url}?v=${hash}${post}` : m;
            });
        });
    }

    // ── Bundle (faqat index.html) ───────────────────────────────────────────
    const assets = new Map(); // nom ('crm-app') → { ext, hash, type, body, gzip, br }
    let built = null;         // { sig, html, files }
    let lastSigCheck = 0;

    const CSS_LINK = /<link rel="stylesheet" href="(css\/[A-Za-z0-9_.-]+\.css)(?:\?v=[^"]*)?">/g;
    const JS_TAG = /<script src="(js\/[A-Za-z0-9_.-]+\.js)(?:\?v=[^"]*)?"><\/script>/g;

    function sourceSignature(files) {
        return files.map(f => { try { return statKey(fs.statSync(path.join(root, f))); } catch { return 'x'; } }).join('|');
    }

    function buildBundle() {
        const esbuild = require('esbuild');
        const indexFile = 'index.html';
        const src = fs.readFileSync(path.join(root, indexFile), 'utf8');
        const bodyAt = src.search(/<body\b/i);
        if (bodyAt < 0) throw new Error('index.html: <body> topilmadi');

        // CSS: <head>dagi mahalliy stylesheet'lar → bitta fayl (birinchisining o'rnida)
        const cssTags = [...src.slice(0, bodyAt).matchAll(CSS_LINK)];
        // JS: <body>dagi <script src> lar — orasida faqat bo'sh joy bo'lgan YAGONA ketma-ket blok bo'lishi shart
        const jsTags = [...src.matchAll(JS_TAG)].filter(m => m.index > bodyAt);
        if (!cssTags.length || !jsTags.length) throw new Error('index.html: CSS/JS havolalari topilmadi');
        for (let i = 1; i < jsTags.length; i++) {
            const gap = src.slice(jsTags[i - 1].index + jsTags[i - 1][0].length, jsTags[i].index);
            if (gap.trim()) throw new Error(`index.html: skriptlar orasida boshqa kod bor (${jsTags[i - 1][1]} → ${jsTags[i][1]})`);
        }
        const afterJs = src.slice(jsTags.at(-1).index + jsTags.at(-1)[0].length);
        if (/<script\b/i.test(afterJs)) throw new Error('index.html: bundle blokidan keyin skript bor');

        const cssFiles = cssTags.map(m => m[1]);
        const jsFiles = jsTags.map(m => m[1]);
        const split = jsFiles.indexOf('js/app.js');
        const groups = split > 0 ? [['crm-core', jsFiles.slice(0, split)], ['crm-app', jsFiles.slice(split)]] : [['crm-app', jsFiles]];
        const allFiles = [indexFile, ...cssFiles, ...jsFiles];
        const sig = sourceSignature(allFiles);

        const read = f => fs.readFileSync(path.join(root, f), 'utf8');
        const next = new Map();
        const put = (name, ext, code) => {
            const body = Buffer.from(code, 'utf8');
            const hash = sha(body);
            next.set(name, {
                name, ext, hash, body,
                type: ext === 'css' ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
                gzip: zlib.gzipSync(body, { level: 9 }),
                br: null,
                url: `assets/${name}.${hash}.${ext}`,
            });
        };
        // CSS: /assets/ va /css/ bir xil chuqurlikda — url(../images/..) yo'llari o'zgarmaydi
        put('crm', 'css', esbuild.transformSync(cssFiles.map(read).join('\n'), { loader: 'css', minify: true, legalComments: 'none', charset: 'utf8' }).code);
        for (const [name, files] of groups) {
            // Har fayl alohida <script> edi: oxirgi qatordagi izoh yoki `;`siz ifoda keyingi faylga
            // yopishmasin — `\n;\n` bilan ajratiladi. Ulangan matn bitta skript sifatida tahlil qilinadi:
            // ikki faylda bir xil top-level let/const/class bo'lsa — yig'ish xatosi (fallback).
            const joined = files.map(f => `${read(f)}\n;\n`).join('');
            put(name, 'js', esbuild.transformSync(joined, { loader: 'js', minify: true, legalComments: 'none', charset: 'utf8' }).code);
        }

        // HTML: CSS → bitta <link>, JS bloki → bundle teglari. ?v=<xesh> — mijoz versiyasi
        // (update-check.js / clientVersion.js) ?v= havolalardan hisoblanadi, shu sabab saqlanadi.
        const css = next.get('crm');
        let html = src.slice(0, cssTags[0].index) + `<link rel="stylesheet" href="${css.url}?v=${css.hash}">`;
        let cursor = cssTags[0].index + cssTags[0][0].length;
        for (const m of cssTags.slice(1)) { html += src.slice(cursor, m.index).replace(/\n[ \t]*$/, ''); cursor = m.index + m[0].length; }
        const jsStart = jsTags[0].index, jsEnd = jsTags.at(-1).index + jsTags.at(-1)[0].length;
        html += src.slice(cursor, jsStart);
        html += groups.map(([name]) => { const a = next.get(name); return `<script src="${a.url}?v=${a.hash}"></script>`; }).join('\n    ');
        html += src.slice(jsEnd);
        html = versionHtml(html); // qolgan mahalliy havolalar (js/theme.js)

        assets.clear();
        for (const [k, v] of next) assets.set(k, v);
        built = { sig, html, files: allFiles, sizes: [...next.values()].map(a => ({ url: a.url, bytes: a.body.length, gzip: a.gzip.length })) };
        // Brotli (q11) ~3 s — ishga tushishni to'smasin: fon rejimida, tayyor bo'lguncha gzip
        for (const a of next.values()) {
            zlib.brotliCompress(a.body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: a.body.length } },
                (err, out) => { if (!err && assets.get(a.name) === a) a.br = out; });
        }
        return built;
    }

    const bundleOn = !!bundle;
    let bundleError = null;
    function ensureBundle() {
        if (!bundleOn) return null;
        const now = Date.now();
        if (built && now - lastSigCheck < recheckMs) return built;
        lastSigCheck = now;
        if (built && sourceSignature(built.files) === built.sig) return built;
        try {
            const t0 = Date.now();
            buildBundle();
            bundleError = null;
            logger.log?.(`[assets] index.html bundle tayyor (${Date.now() - t0} ms): ${built.sizes.map(s => `${s.url} ${Math.round(s.gzip / 1024)} KB gzip`).join(', ')}`);
            return built;
        } catch (err) {
            // Xavfsiz yo'l: alohida fayllar rejimi (avvalgi xatti-harakat), sabab logda
            if (bundleError !== err.message) logger.error?.('[assets] bundle yig\'ilmadi — alohida fayllar ishlatiladi:', err.message);
            bundleError = err.message;
            built = null; assets.clear();
            return null;
        }
    }

    // Ildizdagi HTML sahifa (versiyalangan); index.html — bundle rejimida bundle'li
    const htmlCache = new Map();
    function renderHtml(name) {
        if (name === 'index') {
            const b = ensureBundle();
            if (b) return b.html;
        }
        const abs = path.join(root, `${name}.html`);
        let st;
        try { st = fs.statSync(abs); } catch { return null; }
        if (!st.isFile()) return null;
        const key = statKey(st);
        const hit = htmlCache.get(abs);
        // Bog'liq fayllar xeshi ham o'zgargan bo'lishi mumkin — 2 s dan keyin qayta hisoblanadi
        if (hit && hit.key === key && Date.now() - hit.at < recheckMs) return hit.html;
        const html = versionHtml(fs.readFileSync(abs, 'utf8'));
        htmlCache.set(abs, { key, html, at: Date.now() });
        return html;
    }

    function sendHtml(res, html) {
        res.setHeader('Cache-Control', NO_CACHE);
        res.type('html').send(html);
    }

    // GET /, /login, /login.html, /index.html, /jamoa ... — ildizdagi .html sahifalar
    function htmlMiddleware(req, res, next) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const m = ROOT_HTML.exec(req.path);
        if (!m) return next();
        const html = renderHtml(m[1]);
        if (html == null) return next();
        sendHtml(res, html);
    }

    // /assets/<nom>.<xesh>.<ext> — xotiradagi bundle'lar
    function bundleMiddleware(req, res, next) {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next();
        const m = /^\/assets\/([a-z-]+)\.([a-f0-9]+)\.(js|css)$/.exec(req.path);
        if (!m) return next();
        ensureBundle();
        const a = assets.get(m[1]);
        if (!a || a.ext !== m[3]) return next();
        // Xesh mos — abadiy kesh. Mos emas (deploy paytida eski HTML) — hozirgi mazmun, lekin keshlanmaydi.
        res.setHeader('Cache-Control', m[2] === a.hash && req.query.v === a.hash ? IMMUTABLE : NO_CACHE);
        res.setHeader('Content-Type', a.type);
        res.setHeader('Vary', 'Accept-Encoding');
        res.setHeader('ETag', `"${a.hash}"`);
        if (req.headers['if-none-match'] === `"${a.hash}"`) return res.status(304).end();
        const ae = String(req.headers['accept-encoding'] || '');
        let body = a.body;
        if (a.br && /\bbr\b/.test(ae)) { body = a.br; res.setHeader('Content-Encoding', 'br'); }
        else if (/\bgzip\b/.test(ae)) { body = a.gzip; res.setHeader('Content-Encoding', 'gzip'); }
        res.setHeader('Content-Length', body.length);
        if (req.method === 'HEAD') return res.end();
        res.end(body);
    }

    // express.static setHeaders: ?v= hozirgi mazmun xeshiga teng bo'lsa — immutable
    function staticHeaders(res, filePath, stat) {
        if (ASSET_EXT.test(filePath)) {
            const v = res.req && res.req.query && res.req.query.v;
            res.setHeader('Cache-Control', typeof v === 'string' && v === hashOfFile(filePath, stat) ? IMMUTABLE : NO_CACHE);
        } else if (/\.html$/i.test(filePath)) {
            res.setHeader('Cache-Control', NO_CACHE);
        }
    }

    return {
        versionHtml, renderHtml, hashOfFile, ensureBundle,
        htmlMiddleware, bundleMiddleware, staticHeaders,
        // Mijoz versiyasi xuddi brauzer oladigan index.html'dan hisoblanishi kerak
        indexHtml: () => renderHtml('index'),
        info: () => ({ bundle: bundleOn, active: !!built, error: bundleError, sizes: built ? built.sizes : [] }),
        IMMUTABLE, NO_CACHE,
    };
}

module.exports = { createStaticAssets, bundleWanted, IMMUTABLE, NO_CACHE };
