// Qulflangan xodimlar (desktop CRM) — Admin, Boshqaruvchi va ROP uchun (2026-12-09, Abdulloh).
//   Tepada (header) qulf belgisi + son; bosilsa «Qulflangan xodimlar» sahifasi (v2page=locks):
//   har xodim — sabab, lidlar soni, «5 daq / 15 daq / 30 daq», «bugun 1/3», ochiq bo'lsa qolgan vaqt.
//   Server: GET /api/locks/locked, POST /api/locks/unlock (server/services/lockUnlock.js).
(function () {
    'use strict';
    if (/\/jamoa/.test(location.pathname)) return;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const LOCK_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 018 0v4"></path></svg>';
    const TAG = { red: 'background:rgba(180,35,24,0.10);color:#B42318', amber: 'background:rgba(180,83,9,0.10);color:#9A3412', green: 'background:rgba(21,128,61,0.10);color:#15803D', grey: 'background:rgba(22,35,59,0.06);color:#33415C', blue: 'background:rgba(39,81,159,0.10);color:#1D3E7D' };
    const tag = (t, c = 'grey') => `<span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${TAG[c]};white-space:nowrap">${esc(t)}</span>`;
    const ROLE_L = { sales_manager: 'Sotuv menejeri', rop: 'ROP', teacher: 'Oʻqituvchi', yordamchi: 'Yordamchi ustoz', administrator: 'Qabulxona', hr: 'HR', targetolog: 'Targetolog', tozalovchi: 'Tozalovchi', employee: 'Xodim', boshqaruvchi: 'Boshqaruvchi', admin: 'Admin' };
    const left = until => { const s = Math.max(0, Math.round((new Date(until) - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
    let timer = null, data = null, off = false, clock = null;

    const user = () => { try { return (window.getCurrentUser && window.getCurrentUser()) || JSON.parse(localStorage.getItem('mv_currentUser') || 'null'); } catch { return null; } };
    function allowed() {
        const u = user(); if (!u || !window.MAVR_ROLE_MENU) return false;
        const real = u.realRole || u.role;
        if (real === 'administrator') return false;
        return ['admin', 'rop'].includes(window.MAVR_ROLE_MENU.roleKeyOf(u));
    }
    const toast = m => (typeof window.showMiniToast === 'function' ? window.showMiniToast(m, 3200) : null);
    const openPage = () => { if (typeof window.switchTab === 'function') window.switchTab('v2page', { v2page: 'locks' }); };

    // Header'dagi qulf belgisi (bildirishnoma qo'ng'irog'i bilan bir xil .icon-btn + .notif-badge)
    function badge(n) {
        let b = document.getElementById('lockAdminBtn');
        const host = document.querySelector('.top-header .header-actions');
        if (!n) { if (b) b.remove(); return; }
        if (!host) return;
        if (!b) {
            b = document.createElement('button'); b.type = 'button'; b.id = 'lockAdminBtn'; b.className = 'icon-btn';
            b.style.position = 'relative';
            b.onclick = openPage;
            host.insertBefore(b, host.firstChild);
        }
        b.title = `Qulflangan xodimlar: ${n}`; b.setAttribute('aria-label', b.title);
        b.innerHTML = `${LOCK_SVG}<span class="notif-badge">${n}</span>`;
    }

    async function tick() {
        clearTimeout(timer);
        if (off) return;
        if (!localStorage.getItem('mv_token') || !window.apiFetch || !allowed()) { timer = setTimeout(tick, 30e3); return; }
        try {
            data = await window.apiFetch('/api/locks/locked');
            badge(data.count || 0);
            if (window.__v2page === 'locks' && document.getElementById('tab-v2page')?.classList.contains('active')) paint();
        } catch (e) { if (e && e.status === 403) { off = true; badge(0); return; } }
        timer = setTimeout(tick, 60e3);
    }

    // ── «Qulflangan xodimlar» sahifasi ──────────────────────────────────────
    function lockLine(p, l) {
        const open = l.unlock && new Date(l.unlock.until) > Date.now();
        const btns = [5, 15, 30, 'day'].map(m => `<button type="button" data-unlock="${esc(p.userId)}|${l.type}|${m}" ${p.leftToday ? '' : 'disabled'} style="height:38px;padding:0 14px;border-radius:13px;border:0;background:${p.leftToday ? '#27519F' : 'rgba(22,35,59,0.06)'};color:${p.leftToday ? '#FFFFFF' : '#4A5873'};font-weight:700;font-size:13.5px;cursor:${p.leftToday ? 'pointer' : 'not-allowed'};font-family:inherit">${m === 'day' ? 'Bugun to‘liq' : m + ' daq'}</button>`).join('');
        return `<div style="display:flex;flex-direction:column;gap:8px;padding:12px 0;border-top:1px solid rgba(22,35,59,0.07)">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${tag(l.label, l.type === 'lead' ? 'red' : 'amber')}${open ? `<span data-left="${esc(l.unlock.until)}" style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${TAG.green};white-space:nowrap">Ochiq · ${left(l.unlock.until)} qoldi${l.unlock.by ? ` · ${esc(l.unlock.by)}` : ''}</span>` : ''}</div>
            <div style="font-size:13.5px;color:#33415C;line-height:1.45">${esc(l.reason)}</div>
            <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${btns}<span style="font-size:12.5px;color:#4A5873">${open ? 'yana bossangiz — muddat uzayadi' : 'vaqtincha ochish'}</span></div></div>`;
    }
    function personCard(p) {
        const ini = String(p.name || '?').trim().charAt(0).toUpperCase();
        const lead = p.locks.find(l => l.type === 'lead');
        return `<section class="g rise" style="border-radius:22px;padding:18px 20px;display:flex;flex-direction:column;gap:4px;min-width:0">
            <div style="display:flex;align-items:center;gap:12px">
              <div aria-hidden="true" style="width:44px;height:44px;border-radius:13px;background:rgba(39,81,159,0.12);color:#27519F;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:17px;flex-shrink:0">${esc(ini)}</div>
              <div style="flex:1;min-width:0"><div style="font-size:15.5px;font-weight:700;color:#16233B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</div>
                <div style="font-size:12.5px;color:#4A5873">${esc(ROLE_L[p.role] || p.role || 'Xodim')}${lead ? ` · ${lead.count} ta lid` : ''}</div></div>
              ${tag(`bugun ${p.usedToday}/${data.limit}`, p.leftToday ? 'blue' : 'red')}
            </div>
            ${p.locks.map(l => lockLine(p, l)).join('')}
          </section>`;
    }
    function paint() {
        const el = document.getElementById('v2PageRoot');
        if (!el || !data) return;
        window.MavrShell?.setTitle('Qulflangan xodimlar', `${data.scope === 'team' ? 'Sizning jamoangiz' : 'Hamma xodimlar'} · har xodimga kuniga ${data.limit} marta · 5 / 15 / 30 daqiqa yoki bugun to‘liq`);
        const items = data.items || [];
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">
            <div class="g" style="border-radius:22px;padding:14px 18px;font-size:13.5px;line-height:1.5;color:#33415C">Qulf o‘zi o‘chmaydi — faqat tanlangan muddatga ochiladi, keyin o‘zi qaytadi. Face ID (Keldim / Tushlik / Ketdim) qulf ochiq turganda ham ishlaydi. Face ID «Keldim» qulfi bu yerda ochilmaydi.</div>
            ${items.length ? `<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(380px,1fr));gap:14px;align-items:start">${items.map(personCard).join('')}</div>`
                : '<div class="g v2-placeholder" style="border-radius:22px;padding:28px;text-align:center;color:#4A5873">Hozir qulflangan xodim yo‘q</div>'}
          </div>`;
        el.querySelectorAll('[data-unlock]').forEach(b => b.onclick = async () => {
            const [userId, type, minutes] = b.dataset.unlock.split('|');
            el.querySelectorAll('[data-unlock]').forEach(x => { x.disabled = true; });
            try {
                const r = await window.apiFetch('/api/locks/unlock', { method: 'POST', body: JSON.stringify({ userId, type, minutes: minutes === 'day' ? 'day' : Number(minutes) }) });
                toast(`${r.user?.name || 'Xodim'}: qulf ${minutes === 'day' ? 'bugun kun oxirigacha' : minutes + ' daqiqaga'} ochildi · bugun ${r.usedToday}/${r.limit}`);
            } catch (e) { toast(e.message || 'Ochib bo‘lmadi'); }
            await tick();
            paint();
        });
        clearInterval(clock);
        clock = setInterval(() => {
            if (!document.body.contains(el) || window.__v2page !== 'locks') { clearInterval(clock); return; }
            el.querySelectorAll('[data-left]').forEach(s => {
                if (new Date(s.dataset.left) <= Date.now()) { clearInterval(clock); tick(); return; }
                s.textContent = s.textContent.replace(/\d+:\d{2} qoldi/, `${left(s.dataset.left)} qoldi`);
            });
        }, 1000);
    }
    async function page(el) {
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        window.MavrShell?.setTitle('Qulflangan xodimlar', '');
        try { data = await window.apiFetch('/api/locks/locked'); badge(data.count || 0); }
        catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message || 'Yuklanmadi')}</div>`; return; }
        paint();
    }

    window.V2Locks = { page, check: tick };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { timer = setTimeout(tick, 4000); });
    else timer = setTimeout(tick, 4000);
})();
