// CRM yangilanish ogohlantirishi.
//
// Sahifa ochilgan paytdagi versiya (index.html dagi "?v=" li fayllar) har
// daqiqada va tabga qaytilganda serverdagi versiya (/api/version) bilan
// solishtiriladi. Farq bo'lsa — ekranda "CRM yangilandi" xabari chiqadi va
// o'zgarishlarni saqlash to'xtatiladi. Server ham eski sahifadan kelgan
// saqlashni rad etadi: server/services/clientVersion.js (qoida AYNAN bir xil).
(function () {
    const CHECK_INTERVAL_MS = 60 * 1000;
    let loadedVersion = null;
    let outdated = false;
    let bannerEl = null;
    let checking = false;

    function fnv1a32(str) {
        let h = 0x811c9dc5;
        for (let i = 0; i < str.length; i++) {
            h ^= str.charCodeAt(i);
            h = Math.imul(h, 0x01000193) >>> 0;
        }
        return h.toString(16).padStart(8, '0');
    }

    function computeClientVersionFromDocument(doc) {
        const urls = Array.from(doc.querySelectorAll('[src*="?v="], [href*="?v="]'))
            .map(el => el.getAttribute('src') || el.getAttribute('href') || '')
            .map(u => u.trim())
            .filter(u => u.includes('?v=') && !/^[a-z][a-z0-9+.-]*:\/\//i.test(u))
            .sort();
        return urls.length ? fnv1a32(urls.join('|')) : '';
    }

    // Sahifa hali yuklanayotganda (skriptlar ketma-ket bajarilayotganda) har
    // chaqiruvda qayta hisoblanadi — pastdagi skript teglari hali o'qilmagan
    // bo'lishi mumkin. DOM tayyor bo'lgach bir marta saqlanadi.
    function getLoadedVersion() {
        if (loadedVersion !== null) return loadedVersion;
        const version = computeClientVersionFromDocument(document);
        if (document.readyState !== 'loading') loadedVersion = version;
        return version;
    }

    function showBanner() {
        if (bannerEl || !document.body) return;
        bannerEl = document.createElement('div');
        bannerEl.id = 'crmUpdateBanner';
        bannerEl.setAttribute('role', 'alert');
        bannerEl.style.cssText = [
            'position:fixed', 'left:12px', 'right:12px', 'bottom:calc(12px + env(safe-area-inset-bottom, 0px))',
            'z-index:2147483000', 'display:flex', 'align-items:center', 'justify-content:space-between',
            'flex-wrap:wrap', 'gap:10px 14px', 'max-width:640px', 'margin:0 auto', 'padding:12px 14px',
            'border-radius:12px', 'background:#1E3A8A', 'color:#FFFFFF',
            'box-shadow:0 10px 30px rgba(15,23,42,0.35)', 'font:500 14px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif',
        ].join(';');

        const text = document.createElement('div');
        text.style.cssText = 'flex:1 1 220px;min-width:0';
        const strong = document.createElement('strong');
        strong.textContent = 'CRM yangilandi. ';
        text.append(strong, document.createTextNode("Davom etish uchun sahifani yangilang — yangilanmaguncha o'zgarishlar saqlanmaydi."));

        const btn = document.createElement('button');
        btn.type = 'button';
        btn.textContent = 'Yangilash';
        btn.style.cssText = 'flex:0 0 auto;border:0;border-radius:8px;padding:9px 18px;background:#FFFFFF;color:#1E3A8A;font:600 14px system-ui,-apple-system,"Segoe UI",sans-serif;cursor:pointer';
        btn.addEventListener('click', () => window.location.reload());

        bannerEl.append(text, btn);
        document.body.appendChild(bannerEl);
    }

    function markOutdated() {
        if (outdated) return;
        outdated = true;
        showBanner();
    }

    async function check() {
        if (checking || outdated) return;
        const mine = getLoadedVersion();
        if (!mine) return;
        checking = true;
        try {
            const res = await fetch('/api/version', { cache: 'no-store' });
            if (!res.ok) return;
            const data = await res.json().catch(() => ({}));
            if (data.version && data.version !== mine) markOutdated();
        } catch {
            // Internet yo'q — keyingi tekshiruvda qayta urinamiz
        } finally {
            checking = false;
        }
    }

    function start() {
        getLoadedVersion();
        setTimeout(check, 5000);
        setInterval(check, CHECK_INTERVAL_MS);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible') check();
        });
        window.addEventListener('focus', check);
    }

    window.crmClientVersion = getLoadedVersion;
    window.isCrmOutdated = () => outdated;
    window.markCrmOutdated = markOutdated;
    window.computeClientVersionFromDocument = computeClientVersionFromDocument;

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
    else start();
})();
