// CRM mijoz (brauzer) versiyasi — yangilanish ogohlantirishi uchun.
//
// Versiya = index.html dagi "?v=" li barcha fayl manzillarining FNV-1a xeshi.
// js/update-check.js → computeClientVersionFromDocument bilan AYNAN bir xil
// qoida. Deploy paytida qaysidir faylning ?v= qiymati oshirilsa, versiya
// o'zgaradi: ochiq turgan eski sahifalar buni sezib, yangilashni so'raydi,
// eski sahifadan kelgan saqlash so'rovlari esa rad etiladi (409).
const fs = require('fs');
const path = require('path');

const INDEX_HTML = path.join(__dirname, '..', '..', 'index.html');
const OUTDATED_MESSAGE = "CRM yangilandi — o'zgarishni saqlash uchun sahifani yangilang.";

let cache = { mtimeMs: -1, size: -1, version: '' };

function fnv1a32(str) {
    let h = 0x811c9dc5;
    for (let i = 0; i < str.length; i++) {
        h ^= str.charCodeAt(i);
        h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h.toString(16).padStart(8, '0');
}

function versionFromAssetUrls(urls) {
    const list = urls
        .map(u => String(u || '').trim())
        .filter(u => u.includes('?v=') && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u))
        .sort();
    return list.length ? fnv1a32(list.join('|')) : '';
}

// Server index.html'ni o'zgartirib yuborsa (server/services/staticAssets.js: ?v=<mazmun xeshi>,
// production'da bundle) — versiya brauzer AYNAN oladigan HTML'dan hisoblanishi shart.
let indexHtmlProvider = null;
let providerCache = { html: null, version: '' };
function setIndexHtmlProvider(fn) { indexHtmlProvider = typeof fn === 'function' ? fn : null; providerCache = { html: null, version: '' }; }
function versionFromHtml(html) {
    const urls = [];
    const re = /\s(?:src|href)="([^"]*\?v=[^"]*)"/g;
    let m;
    while ((m = re.exec(html))) urls.push(m[1]);
    return versionFromAssetUrls(urls);
}

// index.html o'zgarmagan bo'lsa (mtime va hajm bir xil) — keshdagi qiymat
function getClientVersion() {
    if (indexHtmlProvider) {
        try {
            const html = indexHtmlProvider();
            if (typeof html === 'string') {
                if (html !== providerCache.html) providerCache = { html, version: versionFromHtml(html) };
                return providerCache.version;
            }
        } catch { /* diskdagi fayldan hisoblanadi */ }
    }
    try {
        const st = fs.statSync(INDEX_HTML);
        if (st.mtimeMs !== cache.mtimeMs || st.size !== cache.size) {
            const html = fs.readFileSync(INDEX_HTML, 'utf8');
            cache = { mtimeMs: st.mtimeMs, size: st.size, version: versionFromHtml(html) };
        }
        return cache.version;
    } catch {
        return '';
    }
}

// Ma'lumotni o'zgartiradigan CRM so'rovlari uchun: sahifa versiyasi
// (X-Client-Version) serverdagi bilan bir xil bo'lishi shart. Sarlavhasiz
// so'rov ham (bu funksiya qo'shilishidan oldin ochilgan eski sahifa) rad etiladi.
function clientVersionRequired(req, res, next) {
    const current = getClientVersion();
    if (!current) return next();   // versiyani aniqlab bo'lmasa — to'sqinlik qilinmaydi
    const got = String(req.headers['x-client-version'] || '').trim();
    if (got === current) return next();
    return res.status(409).json({ error: OUTDATED_MESSAGE, code: 'CLIENT_OUTDATED', version: current });
}

module.exports = { getClientVersion, setIndexHtmlProvider, versionFromHtml, versionFromAssetUrls, fnv1a32, clientVersionRequired, OUTDATED_MESSAGE };
