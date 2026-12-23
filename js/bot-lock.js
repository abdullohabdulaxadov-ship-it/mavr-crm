// Bot majburiyati: xodim @mavriy_bot'ga ulanmaguncha va o'ziga tegishli kanal/guruhlarga
// a'zo bo'lmaguncha CRM qulflanadi.
// 1-qadam (raqamsiz, Domwork sxemasi): bir martalik havola/QR → Telegram'da Start.
// 2-qadam: majburiy kanal/guruhlar ro'yxati → har biriga qo'shilish → "Tekshirish".
// Server BOT_GATE_ENABLED=1 bo'lsa API 423 (BOT_LINK_REQUIRED / BOT_CHATS_REQUIRED) qaytaradi.
(function () {
    let overlay = null;
    let pollTimer = null;
    let expiryTimer = null;
    let mode = '';

    function esc(s) { return String(s || '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

    const CARD = 'max-width:420px;width:100%;max-height:94vh;overflow:auto;box-sizing:border-box;background:#fff;border-radius:24px;padding:24px 22px;text-align:center;box-shadow:0 24px 60px rgba(0,0,0,.25)';
    const BTN = 'display:block;padding:14px;border-radius:14px;background:#27519F;color:#fff;font-weight:600;text-decoration:none;font-size:15px';
    const GHOST = 'margin-top:12px;width:100%;padding:11px;border-radius:14px;border:1px solid #D5DDEB;background:#fff;color:#27519F;font-weight:600;font-size:14px;cursor:pointer';

    // D-K2: kanvas matni — «@mavriy_bot ga ulaning», «Telegram'da ochish», keyingi qadam: kanal va guruhlar
    function linkHtml(info) {
        const next = (info.required || info.missing || []).map(c => `<div style="font-size:13px;color:#4A5876;padding:3px 0">○ ${esc(c.title)}</div>`).join('');
        return `
          <div style="${CARD}">
            <div style="width:56px;height:56px;margin:0 auto 12px;border-radius:18px;background:#E8EEF9;display:flex;align-items:center;justify-content:center;font-size:26px">🔒</div>
            <h2 style="margin:0 0 6px;font-size:20px;color:#16233B">@mavriy_bot ga ulaning</h2>
            <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#4A5876">CRM'dan foydalanish uchun Telegram botga ulanish shart. Telefon raqam kerak emas — havolani oching yoki QR'ni skanerlang va «Start» bosing.</p>
            <div id="botLockQr" style="width:180px;height:180px;margin:0 auto 12px;border-radius:16px;border:1px solid #E3E8F2;display:flex;align-items:center;justify-content:center;color:#8592AB;font-size:12px">Havola tayyorlanmoqda…</div>
            <a id="botLockBtn" href="#" target="_blank" rel="noopener" style="${BTN};pointer-events:none;opacity:.5">Telegram'da ochish</a>
            <p id="botLockHint" style="margin:10px 0 0;font-size:12px;color:#8592AB">Havola 15 daqiqa amal qiladi · bir martalik</p>
            <div style="text-align:left;margin-top:14px;padding-top:12px;border-top:1px solid #E3E8F2"><b style="font-size:13px;color:#16233B">Keyingi qadam: kanal va guruhlar</b>${next || '<div style="font-size:13px;color:#4A5876;padding:3px 0">○ Mavr School</div><div style="font-size:13px;color:#4A5876;padding:3px 0">○ Mavr Updates</div>'}</div>
            <button type="button" id="botLockNew" style="${GHOST}">Yangi havola</button>
          </div>`;
    }

    function chatsHtml(missing) {
        const rows = (missing || []).map(c => `
            <a href="${esc(c.invite)}" target="_blank" rel="noopener" style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid #E3E8F2;text-decoration:none;color:#16233B;font-weight:600;font-size:14px;text-align:left">
              <span style="width:34px;height:34px;border-radius:10px;background:#E8EEF9;display:flex;align-items:center;justify-content:center;flex:none">📣</span>
              <span style="flex:1">${esc(c.title)}</span>
              <span style="color:#27519F;font-size:13px">Qo'shilish →</span>
            </a>`).join('');
        return `
          <div style="${CARD}">
            <div style="width:56px;height:56px;margin:0 auto 12px;border-radius:18px;background:#E8EEF9;display:flex;align-items:center;justify-content:center;font-size:26px">✅</div>
            <h2 style="margin:0 0 6px;font-size:20px;color:#16233B">${(missing || []).every(c => c.group) ? "Guruhlarga a'zo bo'ling" : 'Bot ulandi — oxirgi qadam'}</h2>
            <p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:#4A5876">Quyidagi ${(missing || []).length} ta guruh yoki kanalga a'zo bo'ling. CRM shundan keyin o'zi ochiladi.${(missing || []).every(c => c.group || /^yordamchi/.test(c.key || '')) ? " Boshqa guruhlar qolgan bo'lsa, 1 soatdan keyin so'raladi." : ''}</p>
            <div id="botLockChats" style="display:flex;flex-direction:column;gap:8px;max-height:42vh;overflow:auto">${rows}</div>
            <button type="button" id="botLockCheck" style="${GHOST};background:#27519F;color:#fff;border:0">A'zo bo'ldim — tekshirish</button>
            <p id="botLockHint" style="margin:10px 0 0;font-size:12px;color:#8592AB">Har 5 soniyada o'zi tekshiriladi.</p>
          </div>`;
    }

    function setHint(text) {
        const hint = document.getElementById('botLockHint');
        if (hint) hint.textContent = text;
    }

    function render(newMode, info) {
        mode = newMode;
        overlay.innerHTML = newMode === 'chats' ? chatsHtml(info.missing) : linkHtml(info);
        if (newMode === 'link') {
            overlay.querySelector('#botLockNew').addEventListener('click', () => newLink());
            newLink();
        } else {
            overlay.querySelector('#botLockCheck').addEventListener('click', () => check(true));
        }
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
            setHint("Havola 15 daqiqa amal qiladi · bir martalik");
            if (expiryTimer) clearTimeout(expiryTimer);
            expiryTimer = setTimeout(() => { setHint("Havola eskirdi — «Yangi havola» ni bosing."); btn.style.pointerEvents = 'none'; btn.style.opacity = '.5'; }, 14.5 * 60 * 1000);
        } catch (e) {
            box.textContent = '';
            setHint(e.message || "Havola yaratilmadi. Qayta urinib ko'ring.");
        }
    }

    async function check(manual) {
        try {
            const s = await apiFetch('/api/bot-link/status' + (manual ? '?force=1' : ''));
            if (!s.enabled || (s.linked && s.complete)) { hide(true); return; }
            if (s.linked && mode !== 'chats') render('chats', s);
            else if (s.linked && mode === 'chats') {
                const box = document.getElementById('botLockChats');
                if (box) { const tmp = document.createElement('div'); tmp.innerHTML = chatsHtml(s.missing); box.innerHTML = tmp.querySelector('#botLockChats').innerHTML; }
                if (manual) setHint("Hali a'zo bo'lmagansiz: " + (s.missing || []).map(c => c.title).join(', '));
            }
        } catch (e) { /* keyingi urinishda */ }
    }

    function hide(reload) {
        if (pollTimer) { clearInterval(pollTimer); pollTimer = null; }
        if (expiryTimer) { clearTimeout(expiryTimer); expiryTimer = null; }
        if (overlay) { overlay.remove(); overlay = null; }
        if (reload) location.reload();
    }

    window.showBotLock = function (info) {
        info = info || {};
        const wantChats = info.error === 'BOT_CHATS_REQUIRED' || (info.linked && info.complete === false);
        if (overlay) { if (wantChats && mode !== 'chats') render('chats', info); return; }
        if (!document.body) return;
        overlay = document.createElement('div');
        overlay.id = 'botLockOverlay';
        overlay.setAttribute('role', 'dialog');
        overlay.setAttribute('aria-modal', 'true');
        overlay.style.cssText = 'position:fixed;inset:0;z-index:2147483646;display:flex;align-items:center;justify-content:center;padding:16px;background:rgba(22,35,59,.72);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);font-family:Inter,system-ui,sans-serif;overflow:auto';
        document.body.appendChild(overlay);
        render(wantChats ? 'chats' : 'link', info);
        pollTimer = setInterval(() => check(false), 3000);
    };

    // Sahifa ochilganda bir marta tekshirish (tizimga kirgan bo'lsa)
    async function initialCheck() {
        if (typeof getToken !== 'function' || !getToken()) return;
        try {
            const s = await apiFetch('/api/bot-link/status');
            if (s.enabled && !(s.linked && s.complete)) window.showBotLock(s);
        } catch (e) { /* jim */ }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialCheck);
    else initialCheck();
})();
