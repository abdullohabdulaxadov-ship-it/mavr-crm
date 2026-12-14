// Ruxsat / kelmagan kun — majburiy oynalar (CRM desktop va Jamoa App uchun umumiy).
//   J-JarimaIzoh: jarimalangan kelmagan kun uchun xodim izohi MAJBURIY — yozmaguncha ilova ochilmaydi (yopib bo'lmaydi).
//   D-KunOxiriPopup: admin/boshqaruvchiga kun oxirida «Bugun kelmaganlar: … Javob so'raganmi?» — har xodim uchun
//   [Ha, ruxsat bergandim] / [Yo'q, javob so'ramagan]; «keyinroq» yo'q, fonni bosib yopilmaydi.
// 2026-12-09: oynalar Face ID'ga to'sqinlik qilmaydi — Face ID ekranlarida (Jamoa #/myday, #/trip, Face ID so'rovi,
// desktop Face ID qulfi) chiqmaydi, izoh oynasida «Face ID (Keldim)» tugmasi. Izoh qulfi («so'rovnoma qulfi») rahbar
// tomonidan vaqtincha ochilishi mumkin (server explain:[] + unlock) — muddat tugagach o'zi qaytadi.
(function () {
    'use strict';
    let el = null, timer = null, busy = false, sig = '', data = null;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = n => `${String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} so‘m`;
    const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const dl = d => { const [, m, x] = String(d).split('-').map(Number); return m ? `${x}-${MON[m - 1]}` : d; };
    const BTN = 'display:block;width:100%;height:46px;border-radius:14px;border:0;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit';
    const PILL = 'display:inline-block;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px';
    const isJamoa = () => /\/jamoa/.test(location.pathname);
    const onFace = () => (isJamoa() && /^#\/(myday|trip)(\?|$)/.test(location.hash)) || Boolean(document.getElementById('faceAsk') || document.getElementById('faceLock'));
    const FACE_SVG = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"></path><path d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0"></path></svg>';
    const goFace = () => { if (isJamoa()) location.hash = '#/myday'; else location.href = '/davomat'; };
    async function call(path, method = 'GET', body) {
        if (window.MavrApi) return window.MavrApi(path, { method, body });
        if (window.apiFetch) return window.apiFetch(path, method === 'GET' ? {} : { method, body: JSON.stringify(body || {}) });
        throw new Error('api yo‘q');
    }
    function close() { if (el) { el.remove(); el = null; } sig = ''; }
    function frame(inner, phone) {
        const box = phone
            ? 'position:absolute;left:0;right:0;bottom:0;border-radius:26px 26px 0 0;padding:22px 18px 34px'
            : 'width:640px;max-width:calc(100vw - 32px);border-radius:26px;padding:22px 26px 26px';
        // Sarlavha doim ko'rinadi, ro'yxat (#rxList) ichida aylanadi — 25+ xodimda ham oyna ekrandan chiqmaydi
        const limit = phone ? 'max-height:calc(100vh - 32px - env(safe-area-inset-top));max-height:calc(100dvh - 32px - env(safe-area-inset-top));overflow:hidden' : 'max-height:calc(100vh - 48px);overflow:hidden';
        return `<style>@keyframes rxIn{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){#ruxsatLock [role=dialog]{animation:none!important}}</style>
          <div role="dialog" aria-modal="true" aria-labelledby="rxT" style="${box};${limit};box-sizing:border-box;background:rgba(255,255,255,0.97);box-shadow:0 24px 60px rgba(22,35,59,.22);font-family:Inter,system-ui,sans-serif;color:#16233B;animation:rxIn .35s cubic-bezier(.2,.8,.2,1) both;display:flex;flex-direction:column;gap:10px">${inner}</div>`;
    }
    function mount(html, phone) {
        if (!el) {
            el = document.createElement('div'); el.id = 'ruxsatLock';
            document.body.appendChild(el);
        }
        el.style.cssText = `position:fixed;inset:0;z-index:2147482500;display:flex;align-items:${phone ? 'flex-end' : 'center'};justify-content:center;background:rgba(22,35,59,0.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)`;
        el.innerHTML = frame(html, phone);
    }
    // J-JarimaIzoh
    function showExplain(list) {
        const e = list[0];
        const key = 'x:' + list.map(x => x.date).join(',');
        if (el && sig === key) return; sig = key;
        mount(`<span style="${PILL};align-self:flex-start;background:rgba(220,38,38,0.10);color:#DC2626">Jarima · ${esc(money(e.amount))}</span>
          <h2 id="rxT" style="margin:2px 0 0;font:700 19px 'Space Grotesk',Inter,sans-serif">${esc(dl(e.date))} kuni kelmaganingiz uchun ${esc(money(e.amount))} jarimaga tortildingiz</h2>
          <p style="margin:0 0 4px;font-size:13.5px;line-height:1.5;color:#33415C">Kelmaganligingiz sababini yozing. Izoh rahbariyatga ko‘rinadi. Yozmaguningizcha ilova ochilmaydi.</p>
          <label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#4B5870">Sabab (majburiy)
          <textarea id="rxText" maxlength="1000" placeholder="Sababni yozing" style="height:96px;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.8);border:1px solid rgba(22,35,59,.10);font:400 15px Inter,system-ui,sans-serif;color:#16233B;resize:none;box-sizing:border-box"></textarea></label>
          ${list.length > 1 ? `<div style="font-size:12.5px;color:#4B5870">1 / ${list.length} · yana ${list.length - 1} ta kun bor</div>` : ''}
          <div id="rxErr" role="alert" style="font-size:13px;color:#DC2626;min-height:0"></div>
          <button type="button" id="rxSend" style="${BTN};background:#27519F;color:#fff">Yuborish</button>
          <button type="button" id="rxFace" style="${BTN};height:42px;background:rgba(22,35,59,0.06);color:#16233B;display:flex;align-items:center;justify-content:center;gap:8px">${FACE_SVG}Face ID (Keldim)</button>`, isJamoa() || innerWidth < 600);
        el.querySelector('#rxFace').onclick = () => { goFace(); setTimeout(apply, 300); };
        const ta = el.querySelector('#rxText'); setTimeout(() => ta && ta.focus(), 50);
        el.querySelector('#rxSend').onclick = async () => {
            const text = ta.value.trim();
            const errEl = el.querySelector('#rxErr');
            if (text.length < 3) { errEl.textContent = 'Kelmaganligingiz sababini yozing'; ta.focus(); return; }
            busy = true; const b = el.querySelector('#rxSend'); b.disabled = true;
            try { await call('/api/ruxsat/me/explain', 'POST', { date: e.date, text }); sig = ''; busy = false; tick(); }
            catch (x) { b.disabled = false; busy = false; sig = ''; errEl.textContent = x.message || 'Qayta urinib ko‘ring'; }
        };
    }
    // D-KunOxiriPopup
    function showDayEnd(list) {
        const key = 'd:' + list.map(x => x.employeeId + x.date).join(',');
        if (el && sig === key) return; sig = key;
        const names = list.map(x => esc(x.name)).join(', ');
        const dates = [...new Set(list.map(x => x.date))];
        const rows = list.map(x => `<div data-row style="display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid rgba(22,35,59,0.07);flex-wrap:wrap">
            <div aria-hidden="true" style="width:40px;height:40px;border-radius:13px;background:rgba(39,81,159,0.12);color:#27519F;display:flex;align-items:center;justify-content:center;font-weight:800">${esc(String(x.name || '?').trim().charAt(0))}</div>
            <div style="flex:1;min-width:160px"><div style="font-size:15px;font-weight:700">${esc(x.name)}</div><div style="font-size:12.5px;color:#4B5870">${esc(x.role)} · ${esc(dl(x.date))} · Keldim yo‘q</div></div>
            <button type="button" data-yes="${esc(x.employeeId)}|${esc(x.date)}" style="height:42px;padding:0 14px;border-radius:14px;border:0;font-weight:700;font-size:14px;background:#27519F;color:#fff;cursor:pointer">Ha, ruxsat bergandim</button>
            <button type="button" data-no="${esc(x.employeeId)}|${esc(x.date)}" style="height:42px;padding:0 14px;border-radius:14px;border:0;font-weight:700;font-size:14px;background:rgba(220,38,38,0.10);color:#DC2626;cursor:pointer">Yo‘q, javob so‘ramagan</button></div>`).join('');
        mount(`<span style="${PILL};align-self:flex-start;background:rgba(194,65,12,0.10);color:#9A3412">Kun yakuni · ${esc(dates.map(dl).join(', '))}</span>
          <h2 id="rxT" style="margin:2px 0 0;font:700 19px 'Space Grotesk',Inter,sans-serif">Bugun kelmaganlar: ${names}. Javob so‘raganmi?</h2>
          <p style="margin:0;font-size:13.5px;line-height:1.5;color:#33415C">«Yo‘q» — darhol jarima. «Ha» — kun ruxsat, jarima yo‘q. Ertaga 08:00 gacha javob berilmasa, jarima avtomatik yoziladi.</p>
          <div id="rxList" style="flex:1 1 auto;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;overscroll-behavior:contain">${rows}</div>
          <div id="rxErr" role="alert" style="font-size:13px;color:#DC2626"></div>`, isJamoa() || innerWidth < 600);
        el.querySelectorAll('[data-yes],[data-no]').forEach(b => b.onclick = async () => {
            const [employeeId, date] = (b.dataset.yes || b.dataset.no).split('|');
            const rowEl = b.closest('[data-row]'); const btns = rowEl.querySelectorAll('button');
            busy = true; btns.forEach(x => { x.disabled = true; });
            try { await call('/api/ruxsat/absence/decide', 'POST', { employeeId, date, answer: b.dataset.yes ? 'yes' : 'no' }); rowEl.remove(); el.querySelector('#rxErr').textContent = ''; }
            catch (x) {
                // Xatoda tugmalar qayta yoqiladi va keyingi tekshiruvda oyna yangidan chiziladi (admin tiqilib qolmasin)
                btns.forEach(y => { y.disabled = false; });
                el.querySelector('#rxErr').textContent = `${x.message || 'Xatolik'} — qayta urinib ko‘ring`;
                sig = '';
                if (x.status === 409) { busy = false; tick(); return; } // allaqachon hal qilingan — ro'yxat yangilanadi
            }
            busy = false;
            if (!el.querySelector('[data-row]')) { close(); }
        });
    }
    // Kutilayotgan arizalar soni (admin/boshqaruvchi) — bosh sahifa va har sahifada kichik belgi
    function badge(n) {
        let b = document.getElementById('ruxsatBadge');
        if (!n) { if (b) b.remove(); return; }
        if (!b) { b = document.createElement('a'); b.id = 'ruxsatBadge'; document.body.appendChild(b); }
        b.href = isJamoa() ? '#/ruxsat/admin' : '#';
        b.onclick = isJamoa() ? null : e => { e.preventDefault(); if (typeof window.switchTab === 'function') window.switchTab('hr'); };
        b.style.cssText = `position:fixed;${isJamoa() ? 'top:calc(env(safe-area-inset-top) + 8px);right:12px' : 'right:20px;bottom:20px'};z-index:2147481000;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-radius:12px;background:rgba(194,65,12,0.95);color:#fff;font:700 13px Inter,system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 30px rgba(22,35,59,.18)`;
        b.textContent = `Ruxsat arizalari · ${n}`;
    }
    // Oxirgi javob bo'yicha oynani chizish (Face ID ekranida — yopiq)
    function apply() {
        if (busy || !data) return;
        if (onFace()) { close(); return; }
        const { me, adm } = data;
        if (me.explain && me.explain.length) return showExplain(me.explain);
        if (adm && adm.dayEnd && adm.dayEnd.length) return showDayEnd(adm.dayEnd);
        close();
    }
    async function tick() {
        clearTimeout(timer);
        if (busy) { timer = setTimeout(tick, 5000); return; }
        const hasToken = (localStorage.getItem('mv_token') || '').length > 0;
        if (!hasToken || (!window.MavrApi && !window.apiFetch) || /#\/login/.test(location.hash)) { timer = setTimeout(tick, 15000); return; }
        let next = 60e3;
        const lockedNow = () => !!(document.getElementById('leadLock') || document.getElementById('leadLockBar') || document.getElementById('ruxsatLock') || document.querySelector('[data-mavr-lock]'));
        try {
            const me = await call('/api/ruxsat/me');
            window.MavrRuxsat.last = me;
            let adm = null;
            if (!(me.explain && me.explain.length) && me.canApprove) { adm = await call('/api/ruxsat/admin'); badge(adm.pending.length); }
            data = { me, adm };
            // So'rovnoma qulfi vaqtincha ochiq — xabar va muddat tugashi bilan qayta tekshirish
            if (me.unlock) { window.MavrLockNotice?.(me.unlock); if (me.unlockedUntil) next = Math.max(1000, Math.min(next, new Date(me.unlockedUntil) - Date.now() + 1500)); }
            apply();
        } catch { /* tarmoq — keyinroq */ }
        timer = setTimeout(tick, lockedNow() ? Math.min(next, 15e3) : next);
    }
    addEventListener('hashchange', () => setTimeout(apply, 50));
    // Ilovaga qaytganda (fon → old) darhol qayta tekshirish — rahbar ochgan qulf chiqib-kirmasdan ochilsin (2026-12-14)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(tick, 200); });
    addEventListener('focus', () => setTimeout(tick, 200));
    addEventListener('pageshow', () => setTimeout(tick, 200));
    const watch = () => new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes, ...m.removedNodes].some(n => n.id === 'faceAsk' || n.id === 'faceLock'))) setTimeout(apply, 30); }).observe(document.body, { childList: true });
    if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
    window.MavrRuxsat = { check: tick, last: null };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { timer = setTimeout(tick, 3000); });
    else timer = setTimeout(tick, 3000);
})();
