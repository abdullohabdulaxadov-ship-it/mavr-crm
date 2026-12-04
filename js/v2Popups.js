// D-K8: yangi CRM'ga birinchi kirganda — rolga mos 4 qadamli intro («Boshlash · 1/4», «O'tkazib yuborish»).
// CRM va Jamoa App'da bir xil; har akkaunt uchun bir marta (localStorage). Animatsiya faqat opacity/transform.
(function () {
    'use strict';
    const KEY = 'mv_intro_v2_done';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const base = /\/jamoa/.test(location.pathname) ? '/' : '';
    const user = () => { try { return (window.getCurrentUser && window.getCurrentUser()) || JSON.parse(localStorage.getItem('mv_currentUser') || 'null'); } catch { return null; } };
    const roleKey = u => (window.MAVR_ROLE_MENU && window.MAVR_ROLE_MENU.roleKeyOf ? window.MAVR_ROLE_MENU.roleKeyOf(u) : String(u?.role || ''));
    const tile = (img, t, s) => `<div style="flex:1;min-width:0;border-radius:18px;background:rgba(39,81,159,.06);padding:16px 10px;text-align:center"><img src="${base}images/v2/${img}" alt="" width="54" height="54" style="display:block;margin:0 auto 8px"><b style="display:block;font-size:13.5px">${esc(t)}</b><span style="font-size:12px;color:#4A5873">${esc(s)}</span></div>`;
    function steps(rk) {
        const sales = /sotuv|rop|sales/.test(rk), rec = /qabul/.test(rk), teach = /oqituvchi|ustoz|yordam|teacher/.test(rk), lead = /admin|boshqaruv/.test(rk);
        return [
            [tile('funnel.png', 'Yangi lidlar oynasi', 'issiq/sovuq, taymer'), tile('calendar.png', 'Jadval koʻrinishi', 'Sheets endi kerak emas'), tile('coins.png', 'Pop-uplar', 'har sotuvda bayram')],
            sales ? [tile('funnel.png', 'Lidlar', 'bosqichlar va eslatmalar'), tile('chart.png', 'Reyting', 'jamoada oʻrningiz'), tile('wallet.png', 'Maosh', 'sotuvdan bonus')]
                : rec ? [tile('wallet.png', 'Kassa', 'smena va naqd qoldiq'), tile('people.png', 'Tashrif', 'kelganlarni belgilash'), tile('book-en1.jpg', 'Kitob puli', 'qabul va berish')]
                : teach ? [tile('calendar.png', 'Dars jadvali', 'bugungi guruhlar'), tile('cap.png', 'Davomat', 'bir bosishda'), tile('chart.png', 'Baholar', 'reyting va natija')]
                : lead ? [tile('chart.png', 'Analitika', 'tushum va konversiya'), tile('wallet.png', 'Moliya', 'kassa va hisobot'), tile('people.png', 'HR', 'davomat va jarimalar')]
                : [tile('people.png', 'Jamoa', 'hamkasblar va chat'), tile('calendar.png', 'Jadval', 'bugungi reja'), tile('chart.png', 'Natija', 'oylik koʻrsatkich')],
            [tile('face.png', 'Face ID davomat', 'telefonda «Keldim»'), tile('phone.png', 'Jamoa App', 'hamma narsa qoʻlda'), tile('calendar.png', 'Kun salomi', 'har kuni reja')],
            [tile('people.png', 'Onlayn ofis', 'kim qayerda — jonli'), tile('coins.png', 'Bayramlar', 'har yutuqda'), tile('chart.png', 'Mavr Updates', 'yangiliklar kanali')],
        ];
    }
    function show(force) {
        const u = user(); if (!u || !u.id) return;
        const k = KEY + ':' + u.id;
        if (!force && localStorage.getItem(k)) return;
        if (document.getElementById('faceLock') || document.getElementById('botLockOverlay')) return setTimeout(show, 4000);
        const S = steps(roleKey(u)); let i = 0;
        const first = String(u.name || '').trim().split(/\s+/)[0] || '';
        const w = document.createElement('div'); w.id = 'mvIntro';
        w.style.cssText = 'position:fixed;inset:0;z-index:2147480000;display:flex;align-items:center;justify-content:center;background:rgba(22,35,59,.38);font-family:Inter,system-ui,sans-serif';
        const done = () => { localStorage.setItem(k, '1'); w.remove(); };
        const render = () => {
            w.innerHTML = `<style>@keyframes mvInIn{from{opacity:0;transform:translateY(14px) scale(.98)}to{opacity:1;transform:none}}@media (prefers-reduced-motion:reduce){#mvIntro [role=dialog]{animation:none!important}}</style>
            <div role="dialog" aria-modal="true" aria-label="Yangi Mavriyat CRM" style="width:560px;max-width:calc(100vw - 24px);border-radius:28px;overflow:hidden;background:#fff;color:#16233B;box-shadow:0 30px 80px rgba(22,35,59,.3);animation:mvInIn .45s cubic-bezier(.2,.8,.2,1) both">
              <div style="height:250px;position:relative;background:#16233B url(${base}images/v2/hero.jpg) center/cover"><div style="position:absolute;inset:0;background:linear-gradient(180deg,transparent 35%,rgba(22,35,59,.85))"></div>
                <div style="position:absolute;left:26px;bottom:22px;color:#fff"><div style="font-size:12px;font-weight:700;letter-spacing:.12em;opacity:.85">YANGI MAVRIYAT CRM</div><div style="font:700 30px 'Space Grotesk',Inter,sans-serif">Xush kelibsiz${first ? ', ' + esc(first) : ''}! ✨</div></div></div>
              <div style="padding:24px 26px 24px"><div style="display:flex;gap:12px">${S[i].join('')}</div>
                <div aria-hidden="true" style="display:flex;justify-content:center;gap:6px;margin:20px 0 18px">${S.map((_, j) => `<span style="height:8px;width:${j === i ? 22 : 8}px;border-radius:4px;background:${j === i ? '#27519F' : '#C7D3EA'}"></span>`).join('')}</div>
                <div style="display:flex;justify-content:space-between;align-items:center"><button type="button" data-skip style="border:0;background:none;color:#4A5873;font-size:14px;cursor:pointer">Oʻtkazib yuborish</button>
                <button type="button" data-next style="height:44px;padding:0 22px;border-radius:14px;border:0;background:#27519F;color:#fff;font-weight:700;font-size:16px;cursor:pointer">${i === S.length - 1 ? 'Ishni boshlash' : (i === 0 ? 'Boshlash' : 'Keyingi')} · ${i + 1}/${S.length}</button></div></div></div>`;
            w.querySelector('[data-skip]').onclick = done;
            w.querySelector('[data-next]').onclick = () => { if (i >= S.length - 1) return done(); i++; render(); };
        };
        // Rasmlar (hero + 1-qadam) oldindan yuklanadi — intro rasmsiz chiqmasin (sekin internetda ham, ko'pi bilan 5 s)
        const urls = [base + 'images/v2/hero.jpg', ...S.flat().map(h => (h.match(/src="([^"]+)"/) || [])[1]).filter(Boolean)];
        const pre = Promise.all([...new Set(urls)].map(u => new Promise(r => { const im = new Image(); im.onload = im.onerror = r; im.src = u; })));
        Promise.race([pre, new Promise(r => setTimeout(r, 5000))]).then(() => {
            if (document.getElementById('mvIntro') || localStorage.getItem(k) && !force) return;
            render(); document.body.appendChild(w); w.querySelector('[data-next]').focus();
        });
    }
    window.MavrIntro = { show: () => show(true) };
    // CRM (index.html): intro faqat V2 qobig'i birinchi ekranni to'liq chizgandan keyin (mavr:v2-ready);
    // eski dizaynga qaytilgan bo'lsa — ko'rsatilmaydi. Jamoa App'da — avvalgidek.
    const later = ms => setTimeout(() => { if (localStorage.getItem('mv_qa_nolock') !== '1') show(false); }, ms);
    const start = () => {
        const b = window.__mavrBoot;
        if (!b) return later(3000);
        if (b.finished) { if (document.body.classList.contains('v2')) later(1500); return; }
        window.addEventListener('mavr:v2-ready', e => { if (!e.detail?.legacy && document.body.classList.contains('v2')) later(1500); }, { once: true });
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
})();
