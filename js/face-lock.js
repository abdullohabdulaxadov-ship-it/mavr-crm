// D-CRMLock-v2: Face ID qulfi va so'rovlar (desktop CRM). Kompyuterda Face ID yo'q — telefonga chaqiruv (bot + QR).
// «in»:    ish vaqti, «Keldim» yo'q → CRM TO'LIQ qulf (yopib bo'lmaydi). Telefonda belgi qo'yilishi bilan 3 soniyada o'zi ochiladi.
// «early»: ish vaqtidan oldin — qulfsiz ixcham so'rov: [Ofisdaman → telefonda Face ID] / [Yo'q, bormasdan turib kiryapman → maqtov].
// «out»:   ish tugadi, «Ketdim» yo'q — qulfsiz ixcham so'rov: [Ketyapman → telefonda Ketdim] / [Men hali ishdaman].
// Qayta so'rash chastotasi (30 daq) serverda (/api/v2/face-lock → realflow.status). Rahbariyat uchun qulf yo'q.
(function () {
    'use strict';
    const SNOOZE = 'mv_facelock_snooze';
    let el = null, timer = null, mode = '', reminded = '', busy = false;
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isJamoa = () => /\/jamoa/.test(location.pathname);
    const day = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
    const BTN = 'display:block;width:100%;height:42px;border-radius:14px;border:0;font-weight:700;font-size:14px;cursor:pointer';
    const PILL = { in: 'background:rgba(194,65,12,0.10);color:#9A3412', out: 'background:rgba(39,81,159,0.10);color:#1D3E7D', early: 'background:rgba(21,128,61,0.10);color:#15803D' };
    const qrSvg = s => s.qr && s.qr.path ? `<svg viewBox="-2 -2 ${s.qr.size + 4} ${s.qr.size + 4}" width="150" height="150" shape-rendering="crispEdges" aria-label="QR kod"><rect x="-2" y="-2" width="${s.qr.size + 4}" height="${s.qr.size + 4}" fill="#fff"/><path d="${s.qr.path}" fill="#16233B"/></svg>` : '';

    function lockCard(s) {
        return `<div role="dialog" aria-modal="true" aria-labelledby="flT" style="width:424px;max-width:calc(100vw - 32px);box-sizing:border-box;background:rgba(255,255,255,0.97);border-radius:26px;padding:22px 26px 26px;text-align:center;box-shadow:0 24px 60px rgba(22,35,59,.22);font-family:Inter,system-ui,sans-serif;color:#16233B;animation:flIn .35s cubic-bezier(.2,.8,.2,1) both">
          <img src="images/v2/face.png" alt="" width="96" height="96" style="display:block;margin:0 auto 10px">
          <span style="display:inline-block;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${PILL.in}">Ish boshlandi · ${esc(s.start)}</span>
          <h2 id="flT" style="margin:12px 0 10px;font:700 19px 'Space Grotesk',Inter,sans-serif">CRM qulflandi</h2>
          <p style="margin:0 0 14px;font-size:13.5px;line-height:1.5;color:#33415C">Telefoningizdan Mavr Jamoa ilovasiga kirib, Face ID’dan o‘ting — CRM o‘zi ochiladi.</p>
          <div style="margin:0 auto 12px;width:150px">${qrSvg(s)}</div>
          <button type="button" id="flMain" style="${BTN};background:#27519F;color:#fff">Telefonga eslatma yuborilmoqda…</button>
          <div style="margin-top:10px;font-size:12.5px;color:#4B5870">Safarda yoki bugun ishda emasmisiz? Telefonda ilovani oching va tanlang.</div>
        </div>`;
    }
    function askCard(s) {
        const t = s.mode === 'early'
            ? [`Erta kirildi · ${s.now}`, s.again ? 'Hali ham tashqaridamisiz yoki ofisdamisiz?' : 'Ertaroq keldingizmi — ofisdamisiz?', 'Ofisdaman — telefonda Face ID', 'Yo‘q, bormasdan turib kiryapman']
            : [`Ish tugadi · ${s.end}`, s.again ? 'Hali ham ofisdamisiz?' : 'Ish vaqti tugadi. Ketyapsizmi?', 'Ketyapman — telefonda Face ID Ketdim', s.again ? 'Ha, ofisdaman' : 'Men hali ishdaman'];
        return `<div role="dialog" aria-modal="true" aria-labelledby="flT" style="width:424px;max-width:calc(100vw - 32px);box-sizing:border-box;background:rgba(255,255,255,0.97);border-radius:26px;padding:18px 22px;box-shadow:0 24px 60px rgba(22,35,59,.22);font-family:Inter,system-ui,sans-serif;color:#16233B;animation:flIn .35s cubic-bezier(.2,.8,.2,1) both">
          <span style="display:inline-block;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${PILL[s.mode]}">${esc(t[0])}</span>
          <h2 id="flT" style="margin:10px 0 12px;font:700 17px 'Space Grotesk',Inter,sans-serif">${esc(t[1])}</h2>
          <div id="flBody"><div id="flQr" style="display:none;margin:0 auto 12px;width:150px">${qrSvg(s)}</div>
          <button type="button" id="flMain" style="${BTN};background:#27519F;color:#fff">${esc(t[2])}</button>
          <button type="button" id="flAlt" style="${BTN};margin-top:8px;background:rgba(22,35,59,0.06);color:#16233B">${esc(t[3])}</button></div>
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
        el.style.cssText = `position:fixed;inset:0;z-index:2147482000;display:flex;align-items:center;justify-content:center;background:${s.mode === 'in' ? 'rgba(22,35,59,0.42)' : 'rgba(22,35,59,0.22)'};backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)`;
        el.innerHTML = `<style>@keyframes flIn{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){#faceLock [role=dialog]{animation:none!important}}</style>${s.mode === 'in' ? lockCard(s) : askCard(s)}`;
        document.body.appendChild(el);
        if (s.mode === 'in') {
            const key = `${day()}:in`;
            if (reminded !== key) { reminded = key; remind('in'); } else el.querySelector('#flMain').textContent = 'Telefonga eslatma yuborildi ✓';
            el.querySelector('#flMain').onclick = () => remind('in');
            return;
        }
        // Qulfsiz: fonni bosib yopsa — 30 daqiqa so'ralmaydi (faqat shu kompyuterda)
        el.onclick = e => { if (e.target === el) { localStorage.setItem(SNOOZE, String(Date.now() + 30 * 60e3)); close(); } };
        el.querySelector('#flMain').onclick = () => { el.querySelector('#flQr').style.display = 'block'; remind(s.mode === 'out' ? 'out' : 'in'); };
        el.querySelector('#flAlt').onclick = async () => {
            const btn = el.querySelector('#flAlt'); btn.disabled = true; busy = true;
            try {
                const r = await window.apiFetch('/api/face-attendance/me/flow', { method: 'POST', body: JSON.stringify({ action: s.mode === 'early' ? 'early_outside' : 'after_working' }) });
                el.querySelector('#flBody').innerHTML = `<p style="margin:0 0 12px;font-size:14.5px;line-height:1.5">${esc(r.praise || r.message || 'Rahmat!')}</p><button type="button" id="flOk" style="${BTN};background:#27519F;color:#fff">Davom etish</button>`;
                el.querySelector('#flOk').onclick = () => { busy = false; close(); schedule(60e3); };
            } catch (e) { btn.disabled = false; busy = false; btn.textContent = e.message || 'Qayta urinib ko‘ring'; }
        };
    }
    async function tick() {
        if (busy) return schedule(5000);
        if (isJamoa() || !window.apiFetch || !localStorage.getItem('mv_token') || localStorage.getItem('mv_qa_nolock') === '1') return schedule(60e3);
        let s; try { s = await window.apiFetch('/api/v2/face-lock'); } catch { return schedule(60e3); }
        if (s && s.mode !== 'in' && Number(localStorage.getItem(SNOOZE) || 0) > Date.now()) s = { mode: 'none' };
        if (!s || s.mode === 'none') { close(); return schedule(60e3); }
        show(s); schedule(s.mode === 'in' ? 3000 : 60e3);
    }
    function schedule(ms) { clearTimeout(timer); timer = setTimeout(tick, document.hidden ? Math.max(ms, 60e3) : ms); }
    window.MavrFaceLock = { check: tick };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => schedule(2500)); else schedule(2500);
})();
