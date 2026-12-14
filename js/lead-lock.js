// Lid qulfi (CRM desktop va Jamoa App uchun umumiy) — 2026-12-07, Abdulloh.
// Sotuv menejeri biriktirilgan lidni 10 soat ichida «Yangi lidlar»dan boshqa ustunga o'tkazmasa — kabinet qulflanadi:
// faqat Lidlar sahifasi ochiq qoladi (u yerda tepada eslatma), boshqa sahifalarda yopib bo'lmaydigan oyna.
// Server: GET /api/leads/stale-mine (seshanba 2026-12-08 dan ishlaydi).
// 2026-12-09: qulf Face ID'ga to'sqinlik qilmaydi — Face ID ekranlari (Jamoa #/myday, #/trip, Face ID so'rov oynasi,
// desktop Face ID qulfi) ochiq bo'lsa qulf oynasi chiqmaydi; oynada «Face ID (Keldim)» tugmasi. Rahbar vaqtincha
// ochgan bo'lsa (server active:false + unlock) — «Qulf 15 daqiqaga ochildi (…)» xabari, muddat tugagach qulf o'zi qaytadi.
(function () {
    'use strict';
    let el = null, bar = null, timer = null, last = [];
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isJamoa = () => /\/jamoa/.test(location.pathname);
    // Face ID ekranlari: Jamoa «Mening kunim» / safar, Face ID so'rov oynasi; desktop — Face ID qulfi (telefonga QR)
    const onFace = () => (isJamoa() && /^#\/(myday|trip)(\?|$)/.test(location.hash)) || Boolean(document.getElementById('faceAsk') || document.getElementById('faceLock'));
    const onLeads = () => isJamoa() ? /^#\/leads(\?|$)|^#\/lead\//.test(location.hash) : Boolean(document.getElementById('tab-leads2')?.classList.contains('active'));
    async function call(path) {
        if (window.MavrApi) return window.MavrApi(path, { method: 'GET' });
        if (window.apiFetch) return window.apiFetch(path, {});
        throw new Error('api yo‘q');
    }
    const ago = d => { const h = Math.floor((Date.now() - new Date(d)) / 36e5); return h >= 24 ? `${Math.floor(h / 24)} kun` : `${h} soat`; };
    // Face ID: Jamoa — «Mening kunim» (Keldim / Tushlik / Ketdim); desktop — /davomat (Face ID sahifasi, qulfsiz)
    function goFace() {
        if (isJamoa()) { location.hash = '#/myday'; return; }
        location.href = '/davomat';
    }
    function goLeads() {
        if (isJamoa()) { location.hash = '#/leads?st=yangi-lidlar'; return; }
        if (window.MavrShell?.go) window.MavrShell.go('leads'); else if (typeof window.switchTab === 'function') window.switchTab('leads2');
    }
    function lockHtml(list) {
        const phone = isJamoa() || innerWidth < 600;
        const box = phone ? 'position:absolute;left:0;right:0;bottom:0;border-radius:26px 26px 0 0;padding:22px 18px 34px' : 'width:560px;max-width:calc(100vw - 32px);border-radius:26px;padding:24px 26px';
        return `<div role="dialog" aria-modal="true" aria-labelledby="llT" style="${box};box-sizing:border-box;background:rgba(255,255,255,0.97);box-shadow:0 24px 60px rgba(22,35,59,.22);font-family:Inter,system-ui,sans-serif;color:#16233B;display:flex;flex-direction:column;gap:12px;max-height:calc(100vh - 32px)">
          <span style="align-self:flex-start;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;background:rgba(220,38,38,0.10);color:#B42318">Kabinet qulflangan</span>
          <h2 id="llT" style="margin:0;font:700 20px 'Space Grotesk',Inter,sans-serif">${list.length} ta lid 10 soatdan beri ishlanmagan</h2>
          <p style="margin:0;font-size:14px;line-height:1.55;color:#33415C">Bu lidlar sizga biriktirilgan, lekin hali ham «Yangi lidlar» ustunida turibdi. Qo‘ng‘iroq qilgan bo‘lsangiz — kerakli ustunga o‘tkazing (Urinilmoqda: <b>oldi</b> / <b>olmadi</b>, Tashrif…) va gaplashganingizni izohda qisqa yozing. Jarayon to‘liq yoritilsa, kabinet o‘zi ochiladi.</p>
          <div style="overflow-y:auto;min-height:0;border-top:1px solid rgba(22,35,59,.08)">${list.slice(0, 20).map(l => `<div style="display:flex;justify-content:space-between;gap:10px;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.06);font-size:14px"><b style="font-weight:600">${esc(l.name || 'Lid')}</b><span style="color:#B42318;font-size:12.5px;white-space:nowrap">${esc(ago(l.assignedAt))} oldin</span></div>`).join('')}${list.length > 20 ? `<div style="padding:8px 0;font-size:13px;color:#4A5873">yana ${list.length - 20} ta…</div>` : ''}</div>
          <button type="button" id="llGo" style="height:48px;border-radius:14px;border:0;background:#27519F;color:#fff;font-weight:700;font-size:15px;cursor:pointer;font-family:inherit">Lidlarni ishlashga o‘tish</button>
          <button type="button" id="llFace" style="height:44px;border-radius:14px;border:0;background:rgba(22,35,59,0.06);color:#16233B;font-weight:700;font-size:14px;cursor:pointer;font-family:inherit;display:flex;align-items:center;justify-content:center;gap:8px"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"></path><path d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0"></path></svg>Face ID (Keldim)</button>
          <div style="font-size:12px;color:#4A5873;text-align:center;margin-top:-4px">Qulf ochiq turganda ham Face ID — Keldim / Tushlik / Ketdim ishlaydi</div></div>`;
    }
    function showLock(list) {
        if (!el) { el = document.createElement('div'); el.id = 'leadLock'; document.body.appendChild(el); }
        const phone = isJamoa() || innerWidth < 600;
        el.style.cssText = `position:fixed;inset:0;z-index:2147482400;display:flex;align-items:${phone ? 'flex-end' : 'center'};justify-content:center;background:rgba(22,35,59,0.45);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)`;
        el.innerHTML = lockHtml(list);
        el.querySelector('#llGo').onclick = () => { goLeads(); setTimeout(apply, 300); };
        el.querySelector('#llFace').onclick = () => { goFace(); setTimeout(apply, 300); };
    }
    function showBar(list) {
        if (!bar) { bar = document.createElement('div'); bar.id = 'leadLockBar'; bar.setAttribute('role', 'status'); document.body.appendChild(bar); }
        bar.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);${isJamoa() ? 'top:calc(env(safe-area-inset-top) + 8px)' : 'top:12px'};z-index:2147482300;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px 16px;border-radius:14px;background:#B42318;color:#fff;font:600 13.5px Inter,system-ui,sans-serif;box-shadow:0 12px 30px rgba(180,35,24,.3)`;
        bar.textContent = `🔒 Kabinet qulflangan: ${list.length} ta lid 10 soatdan beri «Yangi lidlar»da. Ularni kerakli ustunga o‘tkazing — keyin boshqa sahifalar ochiladi.`;
    }
    function clear() { if (el) { el.remove(); el = null; } if (bar) { bar.remove(); bar = null; } }
    // Rahbar vaqtincha ochganda — qisqa xabar (har ochish uchun bir marta)
    function notice(u) {
        if (!u || !u.id) return;
        const key = 'mv_unlock_seen';
        let seen = []; try { seen = JSON.parse(localStorage.getItem(key) || '[]'); } catch { seen = []; }
        if (seen.includes(u.id)) return;
        localStorage.setItem(key, JSON.stringify([...seen, u.id].slice(-20)));
        const n = document.createElement('div'); n.id = 'lockUnlockNote'; n.setAttribute('role', 'status');
        n.style.cssText = `position:fixed;left:50%;transform:translateX(-50%);${isJamoa() ? 'top:calc(env(safe-area-inset-top) + 8px)' : 'top:12px'};z-index:2147482600;max-width:calc(100vw - 24px);box-sizing:border-box;padding:10px 16px;border-radius:14px;background:#15803D;color:#fff;font:600 13.5px Inter,system-ui,sans-serif;box-shadow:0 12px 30px rgba(21,128,61,.3)`;
        n.textContent = `🔓 Qulf ${u.minutes} daqiqaga ochildi${u.by ? ` (${u.by})` : ''}`;
        document.getElementById('lockUnlockNote')?.remove();
        document.body.appendChild(n); setTimeout(() => n.remove(), 6000);
    }
    window.MavrLockNotice = notice;
    function apply() {
        if (!last.length) return clear();
        if (onFace()) { if (el) { el.remove(); el = null; } if (bar) { bar.remove(); bar = null; } return; }
        if (onLeads()) { if (el) { el.remove(); el = null; } showBar(last); }
        else { if (bar) { bar.remove(); bar = null; } showLock(last); }
    }
    async function tick() {
        clearTimeout(timer);
        const hasToken = (localStorage.getItem('mv_token') || '').length > 0;
        if (!hasToken || (!window.MavrApi && !window.apiFetch) || /#\/login/.test(location.hash)) { timer = setTimeout(tick, 15000); return; }
        let next = 60e3;
        const lockedNow = () => !!(document.getElementById('leadLock') || document.getElementById('leadLockBar') || document.getElementById('ruxsatLock') || document.querySelector('[data-mavr-lock]'));
        try {
            const r = await call('/api/leads/stale-mine'); last = Array.isArray(r?.leads) ? r.leads : []; apply();
            // Vaqtincha ochiq: muddat tugashi bilan qayta tekshiriladi — qulf o'zi qaytadi
            if (r?.unlock) { notice(r.unlock); if (r.unlockedUntil) next = Math.min(next, Math.max(1000, new Date(r.unlockedUntil) - Date.now() + 1500)); }
        } catch { /* tarmoq — keyinroq */ }
        timer = setTimeout(tick, lockedNow() ? Math.min(next, 15e3) : next);
    }
    addEventListener('hashchange', () => setTimeout(apply, 50));
    // Ilovaga qaytganda (fon → old) darhol qayta tekshirish — rahbar ochgan qulf chiqib-kirmasdan ochilsin (2026-12-14)
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(tick, 200); });
    addEventListener('focus', () => setTimeout(tick, 200));
    addEventListener('pageshow', () => setTimeout(tick, 200));
    document.addEventListener('click', () => setTimeout(apply, 80), true);
    addEventListener('mavr:lead-saved', () => setTimeout(tick, 1500));
    // Face ID oynalari (faceAsk / faceLock) body'ga qo'shilsa yoki olinsa — qulf holati qayta hisoblanadi
    const watch = () => new MutationObserver(ms => { if (ms.some(m => [...m.addedNodes, ...m.removedNodes].some(n => n.id === 'faceAsk' || n.id === 'faceLock'))) setTimeout(apply, 30); }).observe(document.body, { childList: true });
    if (document.body) watch(); else document.addEventListener('DOMContentLoaded', watch);
    window.MavrLeadLock = { check: tick };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { timer = setTimeout(tick, 3500); });
    else timer = setTimeout(tick, 3500);
})();
