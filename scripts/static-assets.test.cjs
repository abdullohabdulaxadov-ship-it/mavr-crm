// Statik fayllar keshi va index.html bundle'i (server/services/staticAssets.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { createStaticAssets, IMMUTABLE, NO_CACHE } = require('../server/services/staticAssets');
const clientVersion = require('../server/services/clientVersion');

const quiet = { log() {}, error() {} };
const INDEX = `<!DOCTYPE html><html><head>
    <script>window.__inline = 1;</script>
    <script src="js/theme.js"></script>
    <link rel="stylesheet" href="css/a.css?v=1">
    <link rel="preconnect" href="https://fonts.googleapis.com">
    <link rel="stylesheet" href="css/b.css?v=qo-lda">
</head>
<body class="v2-booting">
    <div id="x"></div>
    <script src="js/first.js?v=1"></script>
    <script src="js/mid.js"></script>
    <script src="js/app.js?v=2"></script>
    <script src="js/last.js?v=3"></script>
</body></html>`;

function fixture() {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mavr-assets-'));
    const w = (f, s) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), s); };
    w('index.html', INDEX);
    w('jamoa.html', '<link rel="stylesheet" href="/css/b.css"><script src="/js/mid.js"></script><script type="module" src="/js/jamoa/main.js"></script><script src="https://cdn.example/x.js"></script>');
    w('css/a.css', '@import url("https://fonts.googleapis.com/css2?family=Inter");\n.a { color: red; background: url("../images/x.png"); }\n');
    w('css/b.css', '.b { color: blue; }\n');
    w('js/theme.js', 'window.__theme = 1;\n');
    // Oxirgi qator izoh va `;`siz ifoda — keyingi fayl `(`dan boshlansa ham yopishmasligi kerak
    w('js/first.js', 'const SHARED = { n: 41 };\nfunction helper(x) { return x + 1; }\nvar trail = 1 // izoh');
    w('js/mid.js', '(function () { window.__mid = helper(SHARED.n); })()');
    w('js/app.js', 'let appState = { ok: typeof helper === "function" };\nwindow.__app = appState;');
    w('js/last.js', '(function () { "use strict"; window.__last = window.__app.ok && window.__mid === 42; })();');
    w('js/jamoa/main.js', 'export const x = 1;');
    return { root, w };
}

test('bundle: CSS bitta, JS ikki guruh, tartib va global doira saqlanadi', () => {
    const { root } = fixture();
    const sa = createStaticAssets({ root, bundle: true, logger: quiet, recheckMs: 0 });
    const html = sa.renderHtml('index');
    const css = [...html.matchAll(/href="(assets\/crm\.([a-f0-9]{10})\.css)\?v=([a-f0-9]{10})"/g)];
    const js = [...html.matchAll(/<script src="(assets\/(crm-core|crm-app)\.([a-f0-9]{10})\.js)\?v=([a-f0-9]{10})"><\/script>/g)];
    assert.equal(css.length, 1);
    assert.equal(css[0][2], css[0][3]);
    assert.deepEqual(js.map(m => m[2]), ['crm-core', 'crm-app']);
    for (const m of js) assert.equal(m[3], m[4]);
    assert.ok(!/css\/a\.css|css\/b\.css|js\/first|js\/mid|js\/app\.js|js\/last/.test(html));
    assert.match(html, /<script>window.__inline = 1;<\/script>/);
    assert.match(html, /js\/theme\.js\?v=[a-f0-9]{10}"/);
    assert.match(html, /https:\/\/fonts\.googleapis\.com/);
    // Bundle'larni brauzerdagidek ketma-ket bajarish
    const ctx = vm.createContext({});
    ctx.window = ctx;
    for (const m of js) {
        const code = fetchAsset(sa, '/' + m[1], m[4]);
        assert.equal(code.headers['Cache-Control'], IMMUTABLE);
        vm.runInContext(code.body, ctx);
    }
    assert.equal(ctx.__mid, 42);
    assert.equal(ctx.__app.ok, true);
    assert.equal(ctx.__last, true);
    const cssRes = fetchAsset(sa, '/' + css[0][1], css[0][3]);
    assert.match(cssRes.body, /^@import/);
    assert.match(cssRes.body, /url\("?\.\.\/images\/x\.png"?\)/);
});

test('bundle: eski xesh — hozirgi mazmun, lekin no-cache; noma\'lum nom — keyingi middleware', () => {
    const { root } = fixture();
    const sa = createStaticAssets({ root, bundle: true, logger: quiet, recheckMs: 0 });
    sa.renderHtml('index');
    const r = fetchAsset(sa, '/assets/crm-app.0000000000.js', '0000000000');
    assert.equal(r.headers['Cache-Control'], NO_CACHE);
    assert.ok(r.body.length > 0);
    assert.equal(fetchAsset(sa, '/assets/boshqa.0000000000.js', '').next, true);
});

test('fayl o\'zgarsa — yangi xesh, yangi URL, mijoz versiyasi o\'zgaradi', () => {
    const { root, w } = fixture();
    const sa = createStaticAssets({ root, bundle: true, logger: quiet, recheckMs: 0 });
    const h1 = sa.renderHtml('index');
    clientVersion.setIndexHtmlProvider(sa.indexHtml);
    const v1 = clientVersion.getClientVersion();
    assert.equal(v1, clientVersion.versionFromHtml(h1));
    const core1 = /crm-core\.([a-f0-9]+)/.exec(h1)[1];
    const app1 = /crm-app\.([a-f0-9]+)/.exec(h1)[1];
    w('js/app.js', 'let appState = { ok: typeof helper === "function", v: 2 };\nwindow.__app = appState;');
    const t = new Date(Date.now() + 5000); fs.utimesSync(path.join(root, 'js/app.js'), t, t);
    const h2 = sa.renderHtml('index');
    assert.equal(/crm-core\.([a-f0-9]+)/.exec(h2)[1], core1, 'o\'zgarmagan guruh keshda qoladi');
    assert.notEqual(/crm-app\.([a-f0-9]+)/.exec(h2)[1], app1);
    assert.notEqual(clientVersion.getClientVersion(), v1);
    clientVersion.setIndexHtmlProvider(null);
});

test('bundle yig\'ilmasa (ikki faylda bir xil top-level let) — alohida fayllar, ?v=<mazmun xeshi>', () => {
    const { root, w } = fixture();
    w('js/last.js', 'let appState = 2;');
    const errors = [];
    const sa = createStaticAssets({ root, bundle: true, logger: { log() {}, error: (...a) => errors.push(a.join(' ')) }, recheckMs: 0 });
    const html = sa.renderHtml('index');
    assert.ok(errors.length >= 1);
    assert.equal(sa.ensureBundle(), null);
    for (const f of ['js/first.js', 'js/mid.js', 'js/app.js', 'js/last.js', 'css/a.css', 'css/b.css']) {
        assert.match(html, new RegExp(`${f.replace('.', '\\.')}\\?v=${sa.hashOfFile(path.join(root, f))}"`));
    }
});

test('dev rejim: bundle yo\'q, qo\'lda yozilgan ?v= mazmun xeshi bilan almashtiriladi; module skript tegilmaydi', () => {
    const { root } = fixture();
    const sa = createStaticAssets({ root, bundle: false, logger: quiet, recheckMs: 0 });
    const html = sa.renderHtml('index');
    assert.ok(!/assets\//.test(html));
    assert.match(html, /css\/b\.css\?v=[a-f0-9]{10}"/);
    assert.ok(!/\?v=qo-lda/.test(html));
    const jamoa = sa.renderHtml('jamoa');
    assert.match(jamoa, /<script type="module" src="\/js\/jamoa\/main\.js"><\/script>/);
    assert.match(jamoa, /\/js\/mid\.js\?v=[a-f0-9]{10}"/);
    assert.match(jamoa, /\/css\/b\.css\?v=[a-f0-9]{10}"/);
    assert.match(jamoa, /https:\/\/cdn\.example\/x\.js"/);
    assert.equal(sa.renderHtml('yoq'), null);
});

test('express.static sarlavhalari: faqat to\'g\'ri xesh immutable', () => {
    const { root } = fixture();
    const sa = createStaticAssets({ root, bundle: false, logger: quiet });
    const file = path.join(root, 'js/mid.js');
    const hash = sa.hashOfFile(file);
    const hdr = v => { const h = {}; sa.staticHeaders({ req: { query: v === undefined ? {} : { v } }, setHeader: (k, val) => { h[k] = val; } }, file, fs.statSync(file)); return h['Cache-Control']; };
    assert.equal(hdr(hash), IMMUTABLE);
    assert.equal(hdr(undefined), NO_CACHE);
    assert.equal(hdr('20261206-eski'), NO_CACHE);
    const h = {}; sa.staticHeaders({ req: { query: {} }, setHeader: (k, v) => { h[k] = v; } }, path.join(root, 'index.html'), fs.statSync(path.join(root, 'index.html')));
    assert.equal(h['Cache-Control'], NO_CACHE);
});

test('haqiqiy index.html bundle\'ga yig\'iladi (yig\'ib bo\'lmaydigan o\'zgarish testda ushlanadi)', () => {
    const root = path.join(__dirname, '..');
    const errors = [];
    const sa = createStaticAssets({ root, bundle: true, logger: { log() {}, error: (...a) => errors.push(a.join(' ')) } });
    const built = sa.ensureBundle();
    assert.deepEqual(errors, []);
    assert.ok(built);
    const html = sa.renderHtml('index');
    assert.equal((html.match(/<script src="assets\//g) || []).length, 2);
    assert.equal((html.match(/<link rel="stylesheet" href="assets\//g) || []).length, 1);
    assert.ok(!/<script src="js\/(?!theme\.js\?v=)/.test(html), 'index.html\'da bundle\'dan tashqari skript qolmasin');
});

test('jamoa: klassik skriptlar bitta, ES modullar grafi bitta ESM fayl (aylanma va dinamik import bilan)', async () => {
    const { root, w } = fixture();
    w('jamoa.html', '<link rel="stylesheet" href="/css/b.css">\n<script src="/js/mid.js"></script>\n<script src="/js/theme.js"></script>\n<script type="module" src="/js/jamoa/main.js"></script>\n</body>');
    w('js/jamoa/main.js', "import { val } from './core.js';\nimport './screens/s.js';\nglobalThis.__runs = (globalThis.__runs || 0) + 1;\nexport function logout() { return 'out:' + val; }\nglobalThis.__main = logout;");
    w('js/jamoa/core.js', "export const val = 7;");
    w('js/jamoa/screens/s.js', "import { logout } from '../main.js';\nimport { val } from '../core.js';\nglobalThis.__s = () => logout();\nglobalThis.__lazy = async () => (await import('./lazy.js')).lazy() + (await import('../core.js')).val;\nglobalThis.__sval = val;");
    w('js/jamoa/screens/lazy.js', "export const lazy = () => 100;");
    const sa = createStaticAssets({ root, bundle: true, logger: quiet, recheckMs: 0 });
    const html = sa.renderHtml('jamoa');
    const lib = /<script src="(\/assets\/jamoa-lib\.[a-f0-9]{10}\.js)"><\/script>/.exec(html);
    const mod = /<script type="module" src="(\/assets\/jamoa\.[a-f0-9]{10}\.js)"><\/script>/.exec(html);
    assert.ok(lib && mod, html);
    assert.match(html, /\/css\/b\.css\?v=[a-f0-9]{10}"/);
    assert.ok(!/\/js\/(mid|theme)\.js|js\/jamoa\/main/.test(html));
    const r = fetchAsset(sa, mod[1]);
    assert.equal(r.headers['Cache-Control'], IMMUTABLE);
    assert.ok(!/import\(|from\s*["']\./.test(r.body), 'bundle ichida tashqi import qolmasin');
    const tmp = path.join(root, 'out.mjs'); fs.writeFileSync(tmp, r.body);
    await import(require('node:url').pathToFileURL(tmp).href);
    assert.equal(globalThis.__runs, 1, 'main.js bir marta ishga tushadi');
    assert.equal(globalThis.__s(), 'out:7');
    assert.equal(globalThis.__sval, 7);
    assert.equal(await globalThis.__lazy(), 107);
    // Bundle'siz rejimda — avvalgidek alohida modullar
    const dev = createStaticAssets({ root, bundle: false, logger: quiet }).renderHtml('jamoa');
    assert.match(dev, /<script type="module" src="\/js\/jamoa\/main\.js"><\/script>/);
});

test('haqiqiy jamoa.html bundle\'ga yig\'iladi', () => {
    const root = path.join(__dirname, '..');
    const errors = [];
    const sa = createStaticAssets({ root, bundle: true, logger: { log() {}, error: (...a) => errors.push(a.join(' ')) } });
    const html = sa.renderHtml('jamoa');
    assert.deepEqual(errors, []);
    assert.equal((html.match(/<script /g) || []).length, 2);
    assert.match(html, /<script type="module" src="\/assets\/jamoa\.[a-f0-9]{10}\.js"><\/script>/);
});

function fetchAsset(sa, url, v) {
    const headers = {}; let body = null; let next = false;
    const req = { method: 'GET', path: url, query: v ? { v } : {}, headers: {} };
    const res = { setHeader: (k, val) => { headers[k] = val; }, status() { return this; }, end: b => { body = b ? b.toString('utf8') : ''; } };
    sa.bundleMiddleware(req, res, () => { next = true; });
    return { headers, body, next };
}
