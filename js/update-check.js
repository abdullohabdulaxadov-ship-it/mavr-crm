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

    // D-K8: «CRM yangilandi — vX» — tepadan tushadigan banner + «Nima yangi?» + «Yangilash ↻»
    let release = null;
    function showBanner() {
        if (bannerEl || !document.body) return;
        const r = release || {};
        bannerEl = document.createElement('div');
        bannerEl.id = 'crmUpdateBanner';
        bannerEl.setAttribute('role', 'alert');
        bannerEl.style.cssText = [
            'position:fixed', 'left:12px', 'right:12px', (window.innerWidth >= 900 ? 'bottom:18px' : 'top:calc(12px + env(safe-area-inset-top, 0px))'),
            'z-index:2147483000', 'display:flex', 'align-items:center', 'gap:12px',
            'max-width:792px', 'margin:0 auto', 'padding:12px 14px 12px 18px', 'box-sizing:border-box',
            'border-radius:20px', 'background:rgba(22,35,59,0.94)', 'color:#FFFFFF', 'border:1px solid rgba(255,255,255,.14)',
            'box-shadow:0 14px 34px rgba(22,35,59,0.28)', 'font:500 13px/1.35 Inter,system-ui,-apple-system,"Segoe UI",sans-serif',
            'animation:crmUpIn .4s cubic-bezier(.2,.8,.2,1) both',
        ].join(';');
        const items = Array.isArray(r.items) ? r.items : [];
        const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
        bannerEl.innerHTML = `<style>@keyframes crmUpIn{from{opacity:0;transform:translateY(-16px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){#crmUpdateBanner{animation:none!important}}</style>
          <span aria-hidden="true" style="flex:none;width:40px;height:40px;border-radius:12px;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-size:20px">🚀</span>
          <div style="flex:1;min-width:0"><b style="display:block;font-size:14.5px">CRM yangilandi${r.label ? ' — ' + esc(r.label) : ''}</b><span style="opacity:.82;font-size:12.5px">${esc(r.title || "Yangilanmaguncha o'zgarishlar saqlanmaydi")}</span></div>
          ${items.length ? '<a href="#" data-new style="color:#fff;text-decoration:underline;font-size:13px;white-space:nowrap">Nima yangi?</a>' : ''}
          <button type="button" data-up style="flex:none;border:0;border-radius:13px;height:40px;padding:0 18px;background:#FFFFFF;color:#16233B;font:700 15px Inter,system-ui,sans-serif;cursor:pointer">Yangilash ↻</button>`;
        bannerEl.querySelector('[data-up]').addEventListener('click', () => window.location.reload());
        bannerEl.querySelector('[data-new]')?.addEventListener('click', e => {
            e.preventDefault();
            if (document.getElementById('crmWhatsNew')) return document.getElementById('crmWhatsNew').remove();
            const p = document.createElement('div'); p.id = 'crmWhatsNew';
            p.style.cssText = 'position:fixed;'+(window.innerWidth >= 900 ? 'bottom:96px' : 'top:calc(84px + env(safe-area-inset-top, 0px))')+';left:50%;transform:translateX(-50%);z-index:2147483000;width:420px;max-width:calc(100vw - 24px);box-sizing:border-box;background:#fff;color:#16233B;border-radius:22px;padding:18px 20px;box-shadow:0 20px 50px rgba(22,35,59,.22);font:500 13.5px/1.4 Inter,system-ui,sans-serif';
            p.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px"><b style="font:700 17px 'Space Grotesk',Inter,sans-serif">Nima yangi${r.label ? ' · ' + esc(r.label) : ''}</b>${r.date ? `<span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;background:rgba(39,81,159,.10);color:#1D3E7D">${esc(r.date)}</span>` : ''}</div>${items.map(([e, t]) => `<div style="display:flex;gap:10px;padding:10px 0;border-top:1px solid rgba(22,35,59,.07)"><span aria-hidden="true">${esc(e)}</span><span>${esc(t)}</span></div>`).join('')}<div style="font-size:12px;color:#4A5873;margin-top:6px">Mavr Updates kanalida ham eʼlon qilindi</div>`;
            document.body.appendChild(p);
        });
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
            if (data.release) release = data.release;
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
