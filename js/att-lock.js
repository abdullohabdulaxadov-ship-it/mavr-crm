// Sotuvchi davomat qulfi (CRM desktop va Jamoa App uchun umumiy) — 2026-12-20, Abdulloh.
// Sotuv menejerining vaqtinchalik o'quvchisi darsi boshlanganidan 15 daqiqa o'tib davomati belgilanmagan bo'lsa —
// to'liq ekran oyna, kabinet boshqa ishga o'tmaydi. Variantlar: Keldi · Kelmadi (keyingi dars / guruh almashtirish /
// o'qimaydigan bo'ldi) · Kech qolyapti · Hali aniqlashtirmadim (15 daqiqaga) · Boshqa guruhga o'tkazish.
// Dars tugaganidan 10 daqiqa o'tgach kechiktirib bo'lmaydi. Rahbar ochishi: /api/locks/unlock type 'davomat'.
// Server: GET /api/locks/attendance-mine, POST /api/locks/attendance-snooze (server/services/attLock.js).
(function () {
    'use strict';
    let el = null, timer = null, items = [], view = { step: 'main' };
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const isJamoa = () => /\/jamoa/.test(location.pathname);
    const onFace = () => (isJamoa() && /^#\/(myday|trip)(\?|$)/.test(location.hash)) || Boolean(document.getElementById('faceAsk') || document.getElementById('faceLock'));
    const MON = ['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const dm = d => `${Number(String(d).slice(8))}-${MON[Number(String(d).slice(5, 7))]}`;
    const REASONS = ['Qimmat', "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi', 'Javob bermadi', 'Uzoq', 'Fikridan qaytdi', 'Qiziqmay qoldi', "Ota-onasi rozi bo'lmadi", "Darsni tushunmadi / qiyin bo'ldi", "O'qishga vaqti yo'q"];
    async function call(path, method = 'GET', body) {
        if (window.MavrApi) return window.MavrApi(path, { method, body });
        if (window.apiFetch) return window.apiFetch(path, body === undefined ? { method } : { method, body: JSON.stringify(body) });
        throw new Error('api yo‘q');
    }
    const B = (k, t, sub, bg, fg) => `<button type="button" data-a="${k}" style="display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:10px 14px;border-radius:16px;border:1px solid rgba(22,35,59,.1);background:${bg || '#fff'};color:${fg || '#16233B'};text-align:left;font:inherit;cursor:pointer"><span style="display:flex;flex-direction:column;gap:2px"><b style="font-size:15.5px">${t}</b>${sub ? `<span style="font-size:12.5px;opacity:.75">${sub}</span>` : ''}</span></button>`;
    function body() {
        const it = items[0]; if (!it) return '';
        const head = `<div style="display:flex;flex-direction:column;gap:6px">
            <span style="align-self:flex-start;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;background:rgba(220,38,38,.10);color:#B42318">Kabinet qulflangan · davomat${items.length > 1 ? ` · ${items.length} ta o'quvchi` : ''}</span>
            <h2 style="margin:0;font:700 21px 'Space Grotesk',Inter,sans-serif;color:#16233B">${esc(it.name)} darsga keldimi?</h2>
            <div style="font-size:14px;color:#33415C">🏫 <b>${esc(it.groupName)}</b> · ${esc(dm(it.date))} · ${esc(it.time)}${it.phone ? ` · <a href="tel:${esc(it.phone)}" style="color:#27519F;font-weight:700">${esc(it.phone)}</a>` : ''}</div>
            <div style="font-size:12.5px;color:${it.final ? '#B42318' : '#4A5873'}">${it.final ? 'Dars tugadi — endi aniq belgilang: keldi yoki kelmadi.' : 'Dars boshlanganiga 15 daqiqadan oshdi. Belgilamaguningizcha kabinet qulflangan turadi.'}${it.lastSnooze ? ` Oldingi javob: ${it.lastSnooze === 'late' ? 'kech qolyapti' : 'aniqlashtirilmagan'}.` : ''}</div></div>`;
        if (view.step === 'absent') return `${head}<div style="font-size:12px;font-weight:700;letter-spacing:.05em;color:#6B7A95">KELMADI — NIMA BO'LDI?</div>
            ${B('next', '📅 Keyingi darsga keladi')}${B('move', "↪ Boshqa vaqtga keladi — guruhini o'zgartirish")}${B('drop', "✕ O'qimaydigan bo'ldi", "lid «Muvaffaqiyatsiz sotuv»ga o'tadi")}${B('back', '← Orqaga', '', 'rgba(22,35,59,.06)')}`;
        if (view.step === 'drop') return `${head}<div style="font-size:14px;line-height:1.5;color:#33415C">O'quvchi guruhdan chiqadi, lid <b>«Muvaffaqiyatsiz sotuv»</b>ga o'tadi. Sababini tanlang:</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">${REASONS.map(r => `<button type="button" data-r="${esc(r)}" style="padding:9px 12px;border-radius:11px;border:1px solid rgba(22,35,59,.14);background:${view.reason === r ? '#16233B' : '#fff'};color:${view.reason === r ? '#fff' : '#16233B'};font:600 13px inherit;cursor:pointer">${esc(r)}</button>`).join('')}<button type="button" data-ro style="padding:9px 12px;border-radius:11px;border:1px solid rgba(22,35,59,.14);background:${/^Boshqa:/.test(view.reason || '') ? '#16233B' : '#fff'};color:${/^Boshqa:/.test(view.reason || '') ? '#fff' : '#16233B'};font:600 13px inherit;cursor:pointer">✍️ ${/^Boshqa:/.test(view.reason || '') ? esc(view.reason) : 'Boshqa (yozish)'}</button></div>
            <div style="display:flex;gap:8px">${B('back', '← Orqaga', '', 'rgba(22,35,59,.06)')}${B('dropok', 'Ha, roziman', '', '#B91C1C', '#fff')}</div>`;
        if (view.step === 'move') {
            const gs = view.groups || [];
            return `${head}<div style="font-size:12px;font-weight:700;letter-spacing:.05em;color:#6B7A95">QAYSI GURUHGA O'TADI?</div>
            <div style="display:flex;flex-direction:column;gap:6px;max-height:38vh;overflow:auto">${view.loading ? '<div style="color:#4A5873;font-size:13px">Yuklanmoqda…</div>' : gs.map(g => `<button type="button" data-g="${esc(g.id)}" style="display:flex;justify-content:space-between;gap:8px;padding:11px 12px;border-radius:13px;border:${view.gid === g.id ? '2px solid #27519F' : '1px solid rgba(22,35,59,.12)'};background:${view.gid === g.id ? '#EEF3FC' : '#fff'};font:inherit;cursor:pointer;text-align:left"><b>${esc(g.name)}</b><span style="font-size:12.5px;color:#4A5873">${esc(g.days === 'toq' ? 'Toq' : g.days === 'juft' ? 'Juft' : '')} ${esc(g.timeStart || '')} · ${g.count}${g.capacity ? '/' + g.capacity : ''}</span></button>`).join('') || '<div style="color:#4A5873;font-size:13px">Mos guruh yo‘q</div>'}</div>
            <label style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:8px 12px;border-radius:12px;border:1px solid #C7D3EA;background:#fff;font-size:13.5px">Qaysi sanadan<input type="date" data-sd value="${esc(view.sd)}" style="border:0;font:700 14px inherit"></label>
            <div style="display:flex;gap:8px">${B('back', '← Orqaga', '', 'rgba(22,35,59,.06)')}${B('moveok', "O'tkazish", '', '#27519F', '#fff')}</div>`;
        }
        return `${head}
            ${B('present', '✅ Keldi', '', '#E3F5EA', '#15803D')}
            ${B('absent', '❌ Kelmadi', 'keyingi dars · guruh almashtirish · o‘qimaydigan bo‘ldi', '#FDECEC', '#B42318')}
            ${it.canSnooze ? B('late', '🕑 Kech qolyapti, kelyapti', '15 daqiqadan keyin yana so‘raladi') + B('unknown', '❓ Hali aniqlashtirmadim', '15 daqiqadan keyin yana so‘raladi') : ''}
            ${B('move', "↪ Boshqa guruhga o'tkazish", 'boshqa vaqtga keladi')}`;
    }
    function render() {
        if (!items.length || onFace()) { if (el) { el.remove(); el = null; } return; }
        const phone = isJamoa() || innerWidth < 600;
        if (!el) { el = document.createElement('div'); el.id = 'attLock'; el.setAttribute('data-mavr-lock', '1'); document.body.appendChild(el); }
        el.style.cssText = `position:fixed;inset:0;z-index:2147482500;display:flex;align-items:${phone ? 'flex-end' : 'center'};justify-content:center;background:rgba(22,35,59,.55);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)`;
        const box = phone ? 'position:absolute;left:0;right:0;bottom:0;border-radius:26px 26px 0 0;padding:22px 16px 30px;max-height:94vh' : 'width:560px;max-width:calc(100vw - 32px);border-radius:26px;padding:24px;max-height:92vh';
        el.innerHTML = `<div role="dialog" aria-modal="true" style="${box};box-sizing:border-box;overflow:auto;background:#F6F9FE;box-shadow:0 24px 60px rgba(22,35,59,.25);font-family:Inter,system-ui,sans-serif;display:flex;flex-direction:column;gap:10px">${body()}</div>`;
        bind();
    }
    const busy = async fn => { try { el?.querySelectorAll('button').forEach(b => { b.disabled = true; }); await fn(); view = { step: 'main' }; await tick(); } catch (e) { alert(e.message || 'Saqlanmadi'); render(); } };
    const put = (it, status, note) => call(`/api/groups/${encodeURIComponent(it.groupId)}/attendance`, 'PUT', { studentId: it.studentId, date: it.date, status, ...(note ? { note } : {}) });
    async function openMove(it) {
        const t = new Date(Date.now() + 5 * 3600e3 + 864e5).toISOString().slice(0, 10);
        view = { step: 'move', loading: true, sd: t, gid: '' }; render();
        try {
            const [gl, lr] = await Promise.all([call('/api/students/enroll/groups'), it.leadId ? call('/api/leads/item/' + encodeURIComponent(it.leadId)).catch(() => null) : null]);
            const lang = (lr?.lead || lr || {}).language || '';
            const nl = n => /^PMT/i.test(n) ? 'pmt' : /^D\s*\d/i.test(n) ? 'german' : /^K\s*\d/i.test(n) ? 'korean' : /^A\s*-?\d/i.test(n) ? 'english' : '';
            view.groups = (gl.groups || []).filter(g => g.status !== 'finished' && !g.locked && g.id !== it.groupId && (!lang || (g.salesLang || nl(String(g.name || '').trim())) === lang));
            view.lead = lr?.lead || lr;
        } catch { view.groups = []; }
        view.loading = false; render();
    }
    function bind() {
        const it = items[0]; if (!el || !it) return;
        el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { view.reason = b.dataset.r; render(); });
        const ro = el.querySelector('[data-ro]'); if (ro) ro.onclick = async () => { const v = await window.MavrAttReason?.other(); if (v) { view.reason = v; render(); } };
        el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { view.gid = b.dataset.g; render(); });
        const sd = el.querySelector('[data-sd]'); if (sd) sd.onchange = () => { view.sd = sd.value; };
        el.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
            const a = b.dataset.a;
            if (a === 'back') { view = { step: 'main' }; return render(); }
            if (a === 'absent') { view = { step: 'absent' }; return render(); }
            if (a === 'drop') { view = { step: 'drop' }; return render(); }
            if (a === 'move') return openMove(it);
            if (a === 'present') return busy(() => put(it, 'present'));
            if (a === 'late' || a === 'unknown') return busy(() => call('/api/locks/attendance-snooze', 'POST', { studentId: it.studentId, groupId: it.groupId, reason: a }));
            if (a === 'next') return busy(async () => { await put(it, 'absent'); if (it.leadId) await call('/api/students/enroll/note', 'POST', { leadId: it.leadId, text: `${dm(it.date)} darsiga kelmadi${window.MavrAttReason?.tail() || ''} — keyingi darsga keladi` }).catch(() => {}); });
            if (a === 'dropok') { if (!view.reason) return alert('Avval sababni tanlang'); const r = view.reason; return busy(async () => { await put(it, 'absent', `O'qimaydigan bo'ldi: ${r}`); await call('/api/students/enroll/drop', 'POST', { leadId: it.leadId, date: it.date, reason: r }); }); }
            if (a === 'moveok') {
                if (!view.gid) return alert('Guruhni tanlang');
                const gid = view.gid, d = view.sd;
                return busy(async () => { await put(it, 'absent', "Boshqa guruhga o'tkazildi").catch(() => {}); await call('/api/students/enroll/transfer', 'POST', { leadId: it.leadId, toGroupId: gid, date: d }); });
            }
        });
    }
    async function tick() {
        clearTimeout(timer);
        const hasToken = (localStorage.getItem('mv_token') || '').length > 0;
        if (!hasToken || (!window.MavrApi && !window.apiFetch) || /#\/login/.test(location.hash)) { timer = setTimeout(tick, 15000); return; }
        let next = 60e3;
        try {
            const r = await call('/api/locks/attendance-mine');
            const prev = items[0]?.studentId;
            items = Array.isArray(r?.items) ? r.items : [];
            if (items[0]?.studentId !== prev) view = { step: 'main' };
            if (r?.unlock && window.MavrLockNotice) window.MavrLockNotice(r.unlock);
            if (r?.unlockedUntil) next = Math.min(next, Math.max(1000, new Date(r.unlockedUntil) - Date.now() + 1500));
            if (view.step === 'main' || !items.length) render();
        } catch { /* tarmoq */ }
        timer = setTimeout(tick, items.length ? 30e3 : next);
    }
    addEventListener('hashchange', () => setTimeout(() => { if (onFace() && el) { el.remove(); el = null; } else if (items.length && !el) render(); }, 60));
    document.addEventListener('visibilitychange', () => { if (!document.hidden) setTimeout(tick, 300); });
    addEventListener('focus', () => setTimeout(tick, 300));
    window.MavrAttLock = { check: tick };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { timer = setTimeout(tick, 4000); });
    else timer = setTimeout(tick, 4000);
})();
