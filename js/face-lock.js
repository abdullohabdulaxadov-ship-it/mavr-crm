// D-K6: Face ID qulfi (desktop CRM). Kompyuterda Face ID tugmasi yo'q — faqat telefonga chaqiruv (bot + QR).
// «in»: ish boshlandi, «Keldim» yo'q → CRM qulf. «out»: ish tugadi, «Ketdim» yo'q → qulf («Hali ishlayapman» +30 daq).
// «early»: ish vaqtidan oldin — qulfsiz eslatma. Rahbariyat (admin/boshqaruvchi) uchun qulf yo'q (server: /api/v2/face-lock).
// Telefonda belgi qo'yilishi bilan qulf 3 soniyada o'zi ochiladi. Animatsiya faqat opacity/transform.
(function () {
    'use strict';
    const SNOOZE = 'mv_facelock_snooze';
    const EARLY = 'mv_facelock_early';
    let el = null, timer = null, mode = '', reminded = '';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isJamoa = () => /\/jamoa/.test(location.pathname);
    const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
    const BTN = 'display:block;width:100%;height:42px;border-radius:14px;border:0;font-weight:700;font-size:14px;cursor:pointer';
    const PILL = { in: 'background:rgba(194,65,12,0.10);color:#9A3412', out: 'background:rgba(39,81,159,0.10);color:#1D3E7D', early: 'background:rgba(21,128,61,0.10);color:#15803D' };

    function card(s) {
        const t = {
            in: [`Ish boshlandi · ${s.start}`, 'CRM qulflandi — Face ID’dan o’ting', 'Ish vaqti boshlandi, lekin «Keldim» belgisi yo’q. Telefoningizda Mavr Jamoa’ni oching va Face ID’dan o’ting — CRM o’zi ochiladi.', 'Jamoa App’ni ochish (QR)'],
            out: [`Ish tugadi · ${s.end}`, 'Ketishni belgilang', '«Ketdim» belgisi bo’lmaguncha kompyuterdagi CRM qulflanadi. Telefonda Face ID — Ketdim.', 'Hali ishlayapman (+30 daq)'],
            early: [`Erta kirildi · ${s.now}`, 'Ish vaqtidan oldin kirdingiz', 'Telefonda tanlang: «Ofisga erta keldim» yoki «Uydan ishlayapman». Tanlov davomat va vaqt chizig’ida ko’rinadi.', `Faqat ko’rib chiqish (qulf ${s.start} da)`],
        }[s.mode];
        const qr = s.qr && s.qr.path ? `<svg viewBox="-2 -2 ${s.qr.size + 4} ${s.qr.size + 4}" width="150" height="150" shape-rendering="crispEdges" aria-label="QR kod"><rect x="-2" y="-2" width="${s.qr.size + 4}" height="${s.qr.size + 4}" fill="#fff"/><path d="${s.qr.path}" fill="#16233B"/></svg>` : '';
        return `<div role="dialog" aria-modal="true" aria-labelledby="flT" style="width:424px;max-width:calc(100vw - 32px);box-sizing:border-box;background:rgba(255,255,255,0.97);border-radius:26px;padding:22px 26px 26px;text-align:center;box-shadow:0 24px 60px rgba(22,35,59,.22);font-family:Inter,system-ui,sans-serif;color:#16233B;animation:flIn .35s cubic-bezier(.2,.8,.2,1) both">
          <img src="images/v2/face.png" alt="" width="96" height="96" style="display:block;margin:0 auto 10px">
          <span style="display:inline-block;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${PILL[s.mode]}">${esc(t[0])}</span>
          <h2 id="flT" style="margin:12px 0 10px;font:700 19px 'Space Grotesk',Inter,sans-serif">${esc(t[1])}</h2>
          <p style="margin:0 0 14px;font-size:13.5px;line-height:1.5;color:#33415C">${esc(t[2])}</p>
          <div id="flQr" style="display:none;margin:0 auto 12px;width:150px">${qr}</div>
          <button type="button" id="flMain" style="${BTN};background:#27519F;color:#fff">${s.mode === 'early' ? 'Telefonda tanlash' : 'Telefonga eslatma yuborilmoqda…'}</button>
          <button type="button" id="flAlt" style="${BTN};margin-top:8px;background:rgba(22,35,59,0.06);color:#16233B">${esc(t[3])}</button>
        </div>`;
    }
    async function remind(kind) {
        const b = el && el.querySelector('#flMain');
        try { await window.apiFetch('/api/v2/face-lock/remind', { method: 'POST', body: JSON.stringify({ kind }) }); if (b) b.textContent = 'Telefonga eslatma yuborildi ✓'; }
        catch { if (b) b.textContent = 'Eslatmani qayta yuborish'; }
    }
    function close() { if (el) { el.remove(); el = null; } mode = ''; }
    function show(s) {
        if (el && mode === s.mode) return;
        close(); mode = s.mode;
        el = document.createElement('div'); el.id = 'faceLock';
        el.style.cssText = `position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;justify-content:center;background:${s.mode === 'early' ? 'rgba(22,35,59,0.22)' : 'rgba(22,35,59,0.42)'};backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)`;
        el.innerHTML = `<style>@keyframes flIn{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){#faceLock [role=dialog]{animation:none!important}}</style>${card(s)}`;
        document.body.appendChild(el);
        const key = `${day()}:${s.mode}`;
        if (s.mode !== 'early' && reminded !== key) { reminded = key; remind(s.mode); } else if (s.mode !== 'early') el.querySelector('#flMain').textContent = 'Telefonga eslatma yuborildi ✓';
        el.querySelector('#flMain').onclick = () => remind(s.mode === 'out' ? 'out' : 'in');
        el.querySelector('#flAlt').onclick = () => {
            if (s.mode === 'in') { const q = el.querySelector('#flQr'); q.style.display = q.style.display === 'none' ? 'block' : 'none'; return; }
            if (s.mode === 'out') localStorage.setItem(SNOOZE, String(Date.now() + 30 * 60e3));
            if (s.mode === 'early') localStorage.setItem(EARLY, day());
            close(); schedule(60e3);
        };
    }
    async function tick() {
        if (isJamoa() || !window.apiFetch || !localStorage.getItem('mv_token') || localStorage.getItem('mv_qa_nolock') === '1') return schedule(60e3);
        let s; try { s = await window.apiFetch('/api/v2/face-lock'); } catch { return schedule(60e3); }
        if (s.mode === 'out' && Number(localStorage.getItem(SNOOZE) || 0) > Date.now()) s.mode = 'none';
        if (s.mode === 'early' && localStorage.getItem(EARLY) === day()) s.mode = 'none';
        if (s.mode === 'none') { close(); return schedule(60e3); }
        show(s); schedule(s.mode === 'early' ? 60e3 : 3000);
    }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, document.hidden ? Math.max(ms, 60e3) : ms); }
    window.MavrFaceLock = { check: tick };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => schedule(2500)); else schedule(2500);
})();
