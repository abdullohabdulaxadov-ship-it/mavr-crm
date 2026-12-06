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
//    Jamoa App (jamoa.html): klassik skriptlar → 'jamoa-lib', ES modullar grafi
//    (js/jamoa/main.js va barcha import/import() lari) → bitta ESM fayl 'jamoa'.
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

    // ── Bundle'lar (index.html va jamoa.html) ───────────────────────────────
    const assets = new Map();  // '/assets/<fayl>' → asset (fayl nomida mazmun xeshi)
    const current = new Map(); // asset nomi ('crm-app', 'jamoa') → hozirgi asset (deploy paytidagi eski URL uchun)
    const pages = new Map();   // 'index' | 'jamoa' → { sig, html, files, sizes, assets, checkedAt }
    const pageErrors = new Map();

    const CSS_LINK = /<link rel="stylesheet" href="(css\/[A-Za-z0-9_.-]+\.css)(?:\?v=[^"]*)?">/g;
    const JS_TAG = /<script src="(js\/[A-Za-z0-9_.-]+\.js)(?:\?v=[^"]*)?"><\/script>/g;
    const JAMOA_JS_TAG = /<script src="\/(js\/[A-Za-z0-9_.-]+\.js)(?:\?v=[^"]*)?"><\/script>/g;
    const JAMOA_MODULE = /<script type="module" src="\/(js\/jamoa\/main\.js)(?:\?v=[^"]*)?"><\/script>/;

    function sourceSignature(files) {
        return files.map(f => { try { return statKey(fs.statSync(path.join(root, f))); } catch { return 'x'; } }).join('|');
    }
    const read = f => fs.readFileSync(path.join(root, f), 'utf8');

    function makeAsset(name, ext, code, prefix) {
        const body = Buffer.isBuffer(code) ? code : Buffer.from(code, 'utf8');
        const hash = sha(body);
        const file = `${name}.${hash}.${ext}`;
        return {
            name, ext, hash, body, file,
            type: ext === 'css' ? 'text/css; charset=utf-8' : 'application/javascript; charset=utf-8',
            gzip: zlib.gzipSync(body, { level: 9 }),
            br: null,
            url: `${prefix}assets/${file}`,
        };
    }
    // Ketma-ket klassik <script src> bloki — orasida faqat bo'sh joy bo'lishi shart
    function contiguous(src, tags, page) {
        for (let i = 1; i < tags.length; i++) {
            const gap = src.slice(tags[i - 1].index + tags[i - 1][0].length, tags[i].index);
            if (gap.trim()) throw new Error(`${page}: skriptlar orasida boshqa kod bor (${tags[i - 1][1]} → ${tags[i][1]})`);
        }
    }
    // Har fayl alohida <script> edi: oxirgi qatordagi izoh yoki `;`siz ifoda keyingi faylga
    // yopishmasin — `\n;\n` bilan ajratiladi. Ulangan matn bitta skript sifatida tahlil qilinadi:
    // ikki faylda bir xil top-level let/const/class bo'lsa — yig'ish xatosi (fallback).
    function classicBundle(esbuild, files) {
        return esbuild.transformSync(files.map(f => `${read(f)}\n;\n`).join(''), { loader: 'js', minify: true, legalComments: 'none', charset: 'utf8' }).code;
    }

    function buildIndex(esbuild) {
        const src = read('index.html');
        const bodyAt = src.search(/<body\b/i);
        if (bodyAt < 0) throw new Error('index.html: <body> topilmadi');
        // CSS: <head>dagi mahalliy stylesheet'lar → bitta fayl (birinchisining o'rnida)
        const cssTags = [...src.slice(0, bodyAt).matchAll(CSS_LINK)];
        // JS: <body>dagi <script src> lar — YAGONA ketma-ket blok, undan keyin boshqa skript yo'q
        const jsTags = [...src.matchAll(JS_TAG)].filter(m => m.index > bodyAt);
        if (!cssTags.length || !jsTags.length) throw new Error('index.html: CSS/JS havolalari topilmadi');
        contiguous(src, jsTags, 'index.html');
        if (/<script\b/i.test(src.slice(jsTags.at(-1).index + jsTags.at(-1)[0].length))) throw new Error('index.html: bundle blokidan keyin skript bor');

        const cssFiles = cssTags.map(m => m[1]);
        const jsFiles = jsTags.map(m => m[1]);
        const split = jsFiles.indexOf('js/app.js');
        const groups = split > 0 ? [['crm-core', jsFiles.slice(0, split)], ['crm-app', jsFiles.slice(split)]] : [['crm-app', jsFiles]];
        // CSS: /assets/ va /css/ bir xil chuqurlikda — url(../images/..) yo'llari o'zgarmaydi
        const css = makeAsset('crm', 'css', esbuild.transformSync(cssFiles.map(read).join('\n'), { loader: 'css', minify: true, legalComments: 'none', charset: 'utf8' }).code, '');
        const js = groups.map(([name, files]) => makeAsset(name, 'js', classicBundle(esbuild, files), ''));

        // HTML: CSS → bitta <link>, JS bloki → bundle teglari. ?v=<xesh> — mijoz versiyasi
        // (update-check.js / clientVersion.js) ?v= havolalardan hisoblanadi, shu sabab saqlanadi.
        let html = src.slice(0, cssTags[0].index) + `<link rel="stylesheet" href="${css.url}?v=${css.hash}">`;
        let cursor = cssTags[0].index + cssTags[0][0].length;
        for (const m of cssTags.slice(1)) { html += src.slice(cursor, m.index).replace(/\n[ \t]*$/, ''); cursor = m.index + m[0].length; }
        html += src.slice(cursor, jsTags[0].index);
        html += js.map(a => `<script src="${a.url}?v=${a.hash}"></script>`).join('\n    ');
        html += src.slice(jsTags.at(-1).index + jsTags.at(-1)[0].length);
        return { html: versionHtml(html), files: ['index.html', ...cssFiles, ...jsFiles], assets: [css, ...js] };
    }

    // Jamoa App: klassik skriptlar → 'jamoa-lib'; ES modullar (main.js grafi) → bitta ESM fayl 'jamoa'.
    // Bitta modul grafi: staff.js → '../main.js' kabi aylanma import va dinamik import()'lar ham
    // shu fayl ichida hal qilinadi (modul ikki marta ishga tushmaydi, qo'shimcha so'rov yo'q).
    function buildJamoa(esbuild) {
        const src = read('jamoa.html');
        const jsTags = [...src.matchAll(JAMOA_JS_TAG)];
        const mod = JAMOA_MODULE.exec(src);
        if (!jsTags.length || !mod) throw new Error('jamoa.html: skript havolalari topilmadi');
        contiguous(src, jsTags, 'jamoa.html');
        const lastEnd = jsTags.at(-1).index + jsTags.at(-1)[0].length;
        if (src.slice(lastEnd, mod.index).trim()) throw new Error('jamoa.html: klassik skriptlar va modul orasida boshqa kod bor');
        if (/<script\b/i.test(src.slice(mod.index + mod[0].length))) throw new Error('jamoa.html: modul skriptidan keyin skript bor');

        const jsFiles = jsTags.map(m => m[1]);
        const lib = makeAsset('jamoa-lib', 'js', classicBundle(esbuild, jsFiles), '/');
        const out = esbuild.buildSync({
            entryPoints: [path.join(root, mod[1])], bundle: true, format: 'esm', splitting: false,
            write: false, outdir: path.join(root, '.assets-virtual'), minify: true, legalComments: 'none', charset: 'utf8',
            metafile: true, logLevel: 'silent', platform: 'browser',
        });
        const jsOut = out.outputFiles.filter(f => f.path.endsWith('.js'));
        if (out.outputFiles.length !== 1 || jsOut.length !== 1) throw new Error(`jamoa: kutilmagan esbuild natijasi (${out.outputFiles.length} fayl)`);
        const app = makeAsset('jamoa', 'js', Buffer.from(jsOut[0].contents), '/');
        const modFiles = Object.keys(out.metafile.inputs).map(f => path.relative(root, path.resolve(root, f)).split(path.sep).join('/'));

        const html = versionHtml(src.slice(0, jsTags[0].index)
            + `<script src="${lib.url}"></script>\n<script type="module" src="${app.url}"></script>`
            + src.slice(mod.index + mod[0].length));
        return { html, files: ['jamoa.html', ...jsFiles, ...modFiles], assets: [lib, app] };
    }

    const BUILDERS = { index: buildIndex, jamoa: buildJamoa };
    const bundleOn = !!bundle;

    function ensurePage(page) {
        if (!bundleOn || !BUILDERS[page]) return null;
        const prev = pages.get(page);
        const now = Date.now();
        if (prev && now - prev.checkedAt < recheckMs) return prev;
        if (prev && sourceSignature(prev.files) === prev.sig) { prev.checkedAt = now; return prev; }
        if (!prev && pageErrors.has(page) && now - pageErrors.get(page).at < recheckMs) return null;
        const drop = () => { if (prev) for (const a of prev.assets) { assets.delete('/assets/' + a.file); if (current.get(a.name) === a) current.delete(a.name); } };
        try {
            const t0 = Date.now();
            const r = BUILDERS[page](require('esbuild'));
            const sig = sourceSignature(r.files);
            drop();
            for (const a of r.assets) {
                assets.set('/assets/' + a.file, a); current.set(a.name, a);
                // Brotli (q11) ~1–3 s — ishga tushishni to'smasin: fon rejimida, tayyor bo'lguncha gzip
                zlib.brotliCompress(a.body, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 11, [zlib.constants.BROTLI_PARAM_SIZE_HINT]: a.body.length } },
                    (err, out) => { if (!err) a.br = out; });
            }
            const built = { sig, html: r.html, files: r.files, assets: r.assets, checkedAt: Date.now(),
                sizes: r.assets.map(a => ({ url: a.url, bytes: a.body.length, gzip: a.gzip.length })) };
            pages.set(page, built);
            pageErrors.delete(page);
            logger.log?.(`[assets] ${page}.html bundle tayyor (${Date.now() - t0} ms): ${built.sizes.map(x => `${x.url} ${Math.round(x.gzip / 1024)} KB gzip`).join(', ')}`);
            return built;
        } catch (err) {
            // Xavfsiz yo'l: alohida fayllar rejimi (avvalgi xatti-harakat), sabab logda
            const old = pageErrors.get(page);
            if (!old || old.message !== err.message) logger.error?.(`[assets] ${page}.html bundle yig'ilmadi — alohida fayllar ishlatiladi:`, err.message);
            pageErrors.set(page, { message: err.message, at: now });
            drop(); pages.delete(page);
            return null;
        }
    }
    // Barcha bundle'larni quradi; index natijasini qaytaradi (null — alohida fayllar)
    function ensureBundle() {
        ensurePage('jamoa');
        return ensurePage('index');
    }

    // Ildizdagi HTML sahifa (versiyalangan); index.html — bundle rejimida bundle'li
    const htmlCache = new Map();
    function renderHtml(name) {
        if (BUILDERS[name]) {
            const b = ensurePage(name);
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
        const m = /^\/assets\/([a-z-]+)\.([A-Za-z0-9]+)\.(js|css)$/.exec(req.path);
        if (!m) return next();
        ensurePage(m[1].startsWith('jamoa') ? 'jamoa' : 'index');
        let a = assets.get(req.path);
        // Fayl nomidagi xesh = mazmun xeshi → abadiy kesh. Noma'lum xesh (deploy paytida ochilgan
        // eski HTML) — shu nomli hozirgi bundle, lekin keshlanmaydi.
        const exact = !!a;
        if (!a) { a = current.get(m[1]); if (!a || a.ext !== m[3]) return next(); }
        res.setHeader('Cache-Control', exact ? IMMUTABLE : NO_CACHE);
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
        info: () => ({ bundle: bundleOn, pages: Object.fromEntries([...pages].map(([k, v]) => [k, v.sizes])), errors: Object.fromEntries([...pageErrors].map(([k, v]) => [k, v.message])) }),
        IMMUTABLE, NO_CACHE,
    };
}

module.exports = { createStaticAssets, bundleWanted, IMMUTABLE, NO_CACHE };
