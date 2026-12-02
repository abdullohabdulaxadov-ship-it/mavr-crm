// Bot majburiyati: xodim @mavriy_bot'ga Start bosib raqamini yubormaguncha CRM qulflanadi.
// Server BOT_GATE_ENABLED=1 bo'lsa API 423 BOT_LINK_REQUIRED qaytaradi — api.js shu oynani chaqiradi.
(function () {
    let overlay = null;
    let pollTimer = null;

    function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    function build(info) {
        const url = info.botUrl || 'https://t.me/mavriy_bot?start=crm';
        const el = document.createElement('div');
        el.id = 'botLockOverlay';
        el.setAttribute('role', 'dialog');
        el.setAttribute('aria-modal', 'true');
        el.style.cssText = 'position:fixed;inset:0;z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;background:rgba(22,35,59,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-family:Inter,system-ui,sans-serif';
        el.innerHTML = `
          <div style="max-width:400px;width:100%;background:#fff;border-radius:24px;padding:28px 24px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.25)">
            <div style="width:64px;height:64px;margin:0 auto 14px;border-radius:20px;background:#E8EEF9;display:flex;align-items:center;justify-content:center;font-size:30px">🔒</div>
            <h2 style="margin:0 0 8px;font-size:20px;color:#16233B">CRM qulflangan</h2>
            <p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#4A5876">${esc(info.message || "Davom etish uchun Telegram'da @mavriy_bot'ga Start bosing va telefon raqamingizni yuboring.")}</p>
            <ol style="text-align:left;margin:0 0 20px;padding-left:20px;font-size:13px;line-height:1.7;color:#16233B">
              <li>Pastdagi tugmani bosing — Telegram ochiladi</li>
              <li><b>Start</b> bosing</li>
              <li><b>“Raqamni yuborish”</b> tugmasi bilan raqamingizni yuboring</li>
            </ol>
            <a href="${esc(url)}" target="_blank" rel="noopener" style="display:block;padding:14px;border-radius:14px;background:#27519F;color:#fff;font-weight:600;text-decoration:none;font-size:15px">Telegram'da Start bosish</a>
            <button type="button" id="botLockCheck" style="margin-top:10px;width:100%;padding:12px;border-radius:14px;border:1px solid #D5DDEB;background:#fff;color:#27519F;font-weight:600;font-size:14px;cursor:pointer">Tekshirish</button>
            <p id="botLockHint" style="margin:12px 0 0;font-size:12px;color:#8592AB">Ulanganingizdan so'ng CRM o'zi ochiladi.</p>
          </div>`;
        el.querySelector('#botLockCheck').addEventListener('click', () => check(true));
        return el;
    }

    async function check(manual) {
        try {
            const s = await apiFetch('/api/bot-link/status');
            if (!s.enabled || s.linked) { hide(true); return; }
            if (manual) {
                const hint = document.getElementById('botLockHint');
                if (hint) hint.textContent = s.blocked
                    ? "Bot bloklangan. Telegram'da botni oching va Start bosing."
                    : "Hali ulanmagansiz. Botda raqamingizni yuboring.";
            }
        } catch (e) { /* tarmoq xatosi — keyingi urinishda */ }
    }

    function hide(reload) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (overlay) { overlay.remove(); overlay = null; }
        if (reload) location.reload();
    }

    window.showBotLock = function (info) {
        if (overlay) return;
        overlay = build(info || {});
        document.body.appendChild(overlay);
        pollTimer = setInterval(() => check(false), 5000);
    };

    // Sahifa ochilganda bir marta tekshirish (tizimga kirgan bo'lsa)
    document.addEventListener('DOMContentLoaded', async () => {
        if (typeof getToken !== 'function' || !getToken()) return;
        try {
            const s = await apiFetch('/api/bot-link/status');
            if (s.enabled && !s.linked) window.showBotLock({ botUrl: s.botUrl, blocked: s.blocked });
        } catch (e) { /* jim */ }
    });
})();
