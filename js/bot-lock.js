// Bot majburiyati: xodim @mavriy_bot'ga ulanmaguncha CRM qulflanadi.
// Ulash RAQAMSIZ (Domwork sxemasi): bir martalik havola/QR → Telegram'da Start → oyna o'zi yopiladi.
// Server BOT_GATE_ENABLED=1 bo'lsa API 423 BOT_LINK_REQUIRED qaytaradi — api.js shu oynani chaqiradi.
(function () {
    let overlay = null;
    let pollTimer = null;
    let expiryTimer = null;

    function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    function build(info) {
        const el = document.createElement('div');
        el.id = 'botLockOverlay';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(22,35,59,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-family:Inter,system-ui,sans-serif;overflow:auto';
        el.innerHTML = `
          <div style="max-width:400px;width:100%;background:#fff;border-radius:24px;padding:24px 22px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.25)">
            <div style="width:56px;height:56px;margin:0 auto 12px;border-radius:18px;background:#E8EEF9;display:flex;align-items:center;justify-content:center;font-size:26px">🔒</div>
            <h2 style="margin:0 0 6px;font-size:20px;color:#16233B">Telegram botni ulang</h2>
            <p id="botLockMsg" style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#4A5876">${esc(info.message || "CRM'dan foydalanish uchun @mavriy_bot'ni Telegram'ingizga ulang. Telefon raqam yuborish shart emas.")}</p>
            <div id="botLockQr" style="width:180px;height:180px;margin:0 auto 12px;border-radius:16px;border:1px solid #E3E8F2;display:flex;align-items:center;justify-content:center;color:#8592AB;font-size:12px">Havola tayyorlanmoqda…</div>
            <a id="botLockBtn" href="#" target="_blank" rel="noopener" style="display:block;padding:14px;border-radius:14px;background:#27519F;color:#fff;font-weight:600;text-decoration:none;font-size:15px;pointer-events:none;opacity:.5">Telegram'da Start bosish</a>
            <ol style="text-align:left;margin:14px 0 0;padding-left:20px;font-size:13px;line-height:1.7;color:#16233B">
              <li>Tugmani bosing (kompyuterda — QR kodni telefon kamerasi bilan skanerlang)</li>
              <li>Telegram'da <b>Start</b> bosing</li>
              <li>Shu oyna o'zi yopiladi</li>
            </ol>
            <button type="button" id="botLockNew" style="margin-top:12px;width:100%;padding:11px;border-radius:14px;border:1px solid #D5DDEB;background:#fff;color:#27519F;font-weight:600;font-size:14px;cursor:pointer">Yangi havola</button>
            <p id="botLockHint" style="margin:10px 0 0;font-size:12px;color:#8592AB">Havola 15 daqiqa amal qiladi va faqat bir marta ishlaydi.</p>
          </div>`;
        el.querySelector('#botLockNew').addEventListener('click', () => newLink());
        return el;
    }

    function setHint(text) {
        const hint = document.getElementById('botLockHint');
        if (hint) hint.textContent = text;
    }

    async function newLink() {
        const btn = document.getElementById('botLockBtn');
        const box = document.getElementById('botLockQr');
        if (!btn || !box) return;
        btn.style.pointerEvents = 'none'; btn.style.opacity = '.5';
        box.textContent = 'Havola tayyorlanmoqda…';
        try {
            const r = await apiFetch('/api/bot-link/create', { method: 'POST', body: '{}' });
            btn.href = r.url;
            btn.style.pointerEvents = ''; btn.style.opacity = '';
            box.innerHTML = r.qr && r.qr.path
                ? `<svg viewBox="-2 -2 ${r.qr.size + 4} ${r.qr.size + 4}" width="164" height="164" shape-rendering="crispEdges" aria-label="QR kod"><rect x="-2" y="-2" width="${r.qr.size + 4}" height="${r.qr.size + 4}" fill="#fff"/><path d="${r.qr.path}" fill="#16233B"/></svg>`
                : '';
            setHint("Havola 15 daqiqa amal qiladi va faqat bir marta ishlaydi.");
            if (expiryTimer) clearTimeout(expiryTimer);
            expiryTimer = setTimeout(() => { setHint("Havola eskirdi — «Yangi havola» ni bosing."); btn.style.pointerEvents = 'none'; btn.style.opacity = '.5'; }, 14.5 * 60 * 1000);
        } catch (e) {
            box.textContent = '';
            setHint(e.message || "Havola yaratilmadi. Qayta urinib ko'ring.");
        }
    }

    async function check() {
        try {
            const s = await apiFetch('/api/bot-link/status');
            if (!s.enabled || s.linked) hide(true);
        } catch (e) { /* keyingi urinishda */ }
    }

    function hide(reload) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null; }
        if (overlay) { overlay.remove(); overlay = null; }
        if (reload) location.reload();
    }

    window.showBotLock = function (info) {
        if (overlay || !document.body) return;
        overlay = build(info || {});
        document.body.appendChild(overlay);
        newLink();
        pollTimer = setInterval(check, 3000);
    };

    // Sahifa ochilganda bir marta tekshirish (tizimga kirgan bo'lsa)
    async function initialCheck() {
        if (typeof getToken !== 'function' || !getToken()) return;
        try {
            const s = await apiFetch('/api/bot-link/status');
            if (s.enabled && !s.linked) window.showBotLock({ blocked: s.blocked });
        } catch (e) { /* jim */ }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialCheck);
    else initialCheck();
})();
