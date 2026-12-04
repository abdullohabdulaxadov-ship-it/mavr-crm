// D-X1/D-X2: umumiy holat bannerlari — CRM (desktop) va Jamoa App'da bir xil.
// Oflayn («📡 Oflayn · N ta o'zgarish navbatda»), xato («Saqlanmadi: …» + amal tugmasi),
// «Bir vaqtda tahrir» (Yangisini ko'rish / Meniki ustidan), storno (sabab majburiy), bekor qilish sababi.
// Animatsiya faqat opacity/transform; ma'lumot hisoblanmaydi — faqat ko'rsatadi.
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const mobile = () => /\/jamoa/.test(location.pathname) || innerWidth < 700;
    let host = null, pending = 0;
    const CSS = `#mvStates{position:fixed;z-index:2147481000;display:flex;flex-direction:column;gap:8px;pointer-events:none;font-family:Inter,system-ui,sans-serif}
#mvStates>div{pointer-events:auto;border-radius:16px;padding:12px 14px;font-size:13px;line-height:1.4;box-shadow:0 10px 30px rgba(22,35,59,.14);animation:mvsIn .3s cubic-bezier(.2,.8,.2,1) both}
#mvStates button{height:34px;padding:0 14px;border-radius:11px;border:0;font-weight:700;font-size:13px;cursor:pointer}
@keyframes mvsIn{from{opacity:0;transform:translateY(-8px)}to{opacity:1;transform:none}}
@media (prefers-reduced-motion:reduce){#mvStates>div{animation:none}}`;
    function root() {
        if (host && host.isConnected) return host;
        const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
        host = document.createElement('div'); host.id = 'mvStates'; host.setAttribute('role', 'status'); host.setAttribute('aria-live', 'polite');
        host.style.cssText = mobile() ? 'left:12px;right:12px;top:calc(env(safe-area-inset-top,0px) + 10px)' : 'right:24px;top:84px;width:360px';
        document.body.appendChild(host); return host;
    }
    function put(id, html, style) {
        const r = root(); let n = r.querySelector(`[data-s="${id}"]`);
        if (!n) { n = document.createElement('div'); n.dataset.s = id; r.appendChild(n); }
        n.style.cssText = style; n.innerHTML = html; return n;
    }
    const drop = id => root().querySelector(`[data-s="${id}"]`)?.remove();
    const RED = 'background:rgba(253,236,234,.97);color:#B42318';
    const CARD = 'background:rgba(255,255,255,.97);color:#16233B;border:1px solid rgba(22,35,59,.08)';
    const P = 'background:#27519F;color:#fff', S = 'background:rgba(22,35,59,.07);color:#16233B';

    function offline(on = !navigator.onLine) {
        if (!on) { drop('off'); return; }
        put('off', `📡 Oflayn${pending ? ` · ${pending} ta oʻzgarish navbatda` : ''} — ulanganda yuboriladi`, RED);
    }
    function setPending(n) { pending = Math.max(0, n | 0); if (!navigator.onLine) offline(true); }
    // Xatolik: «Saqlanmadi: …» + ixtiyoriy amal tugmasi
    function error(msg, action, onAction, ms = 7000) {
        const n = put('err', `<div>Saqlanmadi: ${esc(String(msg || '').replace(/^Saqlanmadi:\s*/, ''))}</div>${action ? `<button type="button" style="${P};margin-top:8px">${esc(action)}</button>` : ''}`, RED);
        if (action) n.querySelector('button').onclick = () => { drop('err'); onAction && onAction(); };
        clearTimeout(n._t); n._t = setTimeout(() => drop('err'), ms);
    }
    // Bir vaqtda tahrir: kim, qachon, nima o'zgardi
    function conflict({ who = '', ago = '', change = '', text = '' } = {}, onReload, onMine) {
        const head = text || `${who || 'Boshqa xodim'} bu yozuvni ${ago || 'hozirgina'} oʻzgartirdi:`;
        const n = put('cf', `<b style="font:700 14px 'Space Grotesk',Inter,sans-serif;display:block;margin-bottom:4px">Bir vaqtda tahrir</b><div>${esc(head)}</div>${change ? `<b>${esc(change)}</b>` : ''}<div style="display:flex;gap:8px;margin-top:10px"><button type="button" data-a style="${P}">Yangisini koʻrish</button>${onMine ? `<button type="button" data-b style="${S}">Meniki ustidan</button>` : ''}</div>`, CARD);
        n.querySelector('[data-a]').onclick = () => { drop('cf'); onReload ? onReload() : location.reload(); };
        n.querySelector('[data-b]')?.addEventListener('click', () => { drop('cf'); onMine(); });
    }
    // Storno: sabab majburiy, yozuv o'chirilmaydi — qarshi yozuv bo'ladi
    function storno({ title = '', sub = '' } = {}) {
        return new Promise(res => {
            const w = document.createElement('div');
            w.style.cssText = 'position:fixed;inset:0;z-index:2147481500;display:flex;align-items:center;justify-content:center;background:rgba(22,35,59,.3);font-family:Inter,system-ui,sans-serif';
            w.innerHTML = `<form style="width:360px;max-width:calc(100vw - 24px);box-sizing:border-box;background:#fff;border-radius:22px;padding:20px;display:flex;flex-direction:column;gap:10px;color:#16233B;box-shadow:0 24px 60px rgba(22,35,59,.22)">
              <b style="font:700 16px 'Space Grotesk',Inter,sans-serif">Toʻlovni bekor qilish (storno)</b>${title ? `<div style="font-size:13.5px">${esc(title)}</div>` : ''}
              <input name="r" required placeholder="Sabab (majburiy)" style="height:44px;border-radius:13px;border:1px solid rgba(22,35,59,.14);padding:0 12px;font-size:14px">
              <div style="font-size:12px;color:#4A5873">${esc(sub || 'Faqat rahbariyat · oʻchirilmaydi, qarshi yozuv boʻladi')}</div>
              <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-x style="height:40px;padding:0 14px;border-radius:12px;border:0;${S};font-weight:700">Yopish</button><button style="height:40px;padding:0 16px;border-radius:12px;border:0;background:#B42318;color:#fff;font-weight:700">Bekor qilish</button></div></form>`;
            const done = v => { w.remove(); res(v); };
            w.querySelector('[data-x]').onclick = () => done(null);
            w.querySelector('form').onsubmit = e => { e.preventDefault(); const r = e.target.r.value.trim(); if (r) done(r); };
            document.body.appendChild(w); w.querySelector('input').focus();
        });
    }
    // API xatosidan holat: tarmoq — oflayn, 409 *_STALE/CONFLICT — «Bir vaqtda tahrir»
    function fromApi(status, data, msg) {
        if (!status && !navigator.onLine) return offline(true);
        if (status === 409 && /STALE|CONFLICT/.test(String(data?.code || ''))) return conflict({ text: msg || data?.error, who: data?.by, ago: data?.ago, change: data?.change });
    }
    addEventListener('offline', () => offline(true));
    addEventListener('online', () => offline(false));
    window.MavrStates = { offline, setPending, error, conflict, storno, fromApi };
    if (document.readyState !== 'loading') offline(); else document.addEventListener('DOMContentLoaded', () => offline());
})();
