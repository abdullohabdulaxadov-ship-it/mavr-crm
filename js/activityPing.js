// Onlayn holat — faqat haqiqiy faollik bo'yicha (Abdulloh, 2026-12-07): foydalanuvchi sahifada
// bosgan/yozgan/aylantirgan bo'lsa (oxirgi 2 daqiqa) va sahifa ko'rinib tursa, har 30 soniyada ping.
// Harakatsiz ochiq qolgan sahifa yoki boshqa oynada ishlash — oflayn (server: 3 daqiqa oynasi).
(function () {
    'use strict';
    if (window.__mvActivityPing) return;
    window.__mvActivityPing = true;
    const IDLE_MS = 2 * 60 * 1000, EVERY_MS = 30 * 1000;
    let lastInput = 0, lastPing = 0, busy = false;
    const token = () => (localStorage.getItem('mv_token') || '').replace(/"/g, '');
    async function ping() {
        const t = token();
        if (!t || busy || document.visibilityState !== 'visible' || Date.now() - lastInput > IDLE_MS) return;
        busy = true; lastPing = Date.now();
        try { await fetch('/api/online/ping', { method: 'POST', headers: { Authorization: 'Bearer ' + t } }); } catch { /* tarmoq yo'q */ }
        busy = false;
    }
    const mark = () => { const was = Date.now() - lastInput > IDLE_MS; lastInput = Date.now(); if (was || Date.now() - lastPing > EVERY_MS) ping(); };
    for (const ev of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll', 'input'])
        window.addEventListener(ev, mark, { passive: true, capture: true });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') mark(); });
    setInterval(ping, EVERY_MS);
})();
