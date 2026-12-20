// Mavr CRM V2 — desktop qobig'i (kanvas D-B1-Home / D-R* bilan 1:1): yon menyu, tepa panel sarlavhasi,
// ruxsat etilgan bo'limlar. Menyu tarkibi js/roleMenu.js dan. app.js → applyRoleBasedAccess() chaqiradi.
(function () {
    'use strict';
    // Asia/Tashkent devor soati — V2 ekranlari uchun yagona yordamchi (getHours/getDate Toshkent bo'yicha).
    // Toshkent vaqti: UTC+5, yozgi vaqt yo'q (1992 dan). Avval har chaqiruvda yangi Intl.DateTimeFormat
    // yaratilardi — yuzlab kartada sezilarli sekinlik (profilda ~0.6 s). Arifmetik hisob aynan shu natija.
    window.tkDate = (v = new Date()) => { const d = new Date(v); if (isNaN(d)) return d; const t = new Date(d.getTime() + 5 * 36e5); return new Date(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate(), t.getUTCHours(), t.getUTCMinutes(), t.getUTCSeconds()); };
    window.tkIso = (v = new Date()) => { const t = window.tkDate(v); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
    const MENU = window.MAVR_ROLE_MENU;
    // Ikonkalar kanvas HTML'idan aynan (stroke 1.9, 18px)
    const P = {
        home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
        sun: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
        funnel: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
        chat: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
        mega: '<path d="M3 11v2a1 1 0 0 0 1 1h2l5 4V6L6 10H4a1 1 0 0 0-1 1z"/><path d="M16 8a5 5 0 0 1 0 8"/>',
        users: '<circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 3-5 6-5s6 2 6 5"/><circle cx="17" cy="9" r="2.5"/><path d="M16 15c3 0 5 2 5 4"/>',
        grad: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
        cal: '<rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/>',
        book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
        coin: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M16 13h2M3 10h18"/>',
        wallet: '<rect x="3" y="6" width="18" height="14" rx="3"/><path d="M16 13h2M3 10h18"/>',
        brief: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
        note: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
        chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
        mobile: '<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>',
        trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>',
        target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
        check: '<path d="M20 6L9 17l-5-5"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
        flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
        alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/>',
        org: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-3h14v3"/>',
        sms: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
        logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/>',
        gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 0 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 0 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 0 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 0 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    };
    const svg = (ic, size = 18) => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${P[ic] || P.file}</svg>`;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const FLAKE = '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 2l-2 2.5M12 2l2 2.5M12 22l-2-2.5M12 22l2-2.5M3.3 7l3.1.4M3.3 7l1.2 2.9M20.7 17l-3.1-.4M20.7 17l-1.2-2.9M3.3 17l1.2-2.9M3.3 17l3.1-.4M20.7 7l-1.2 2.9M20.7 7l-3.1.4"/>';

    const MAIN_TABS = new Set(['settings', 'sales']);
    Object.values(MENU.ITEMS).forEach(it => { if (it.desktop) MAIN_TABS.add(it.desktop.tab); });

    let roleKey = 'tozalovchi', allowedTabs = new Set(), allowedItems = [], ready = false, user = null;
    const itemTarget = id => MENU.ITEMS[id]?.desktop || null;

    function allowedSalesSections() {
        const out = new Set();
        allowedItems.forEach(id => { const d = itemTarget(id); if (d?.tab === 'sales' && d.ctx?.salesSection) out.add(d.ctx.salesSection); });
        return out;
    }

    function snow() {
        let html = '';
        for (let i = 0; i < 16; i++) {
            const size = [12, 10, 14, 8, 16][i % 5], left = (i * 41 + 7) % 92, dur = 10 + (i * 7) % 10, delay = -((i * 5) % 18), op = [0.85, 0.55, 0.7][i % 3];
            html += `<svg aria-hidden="true" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="#FFFFFF" stroke-width="${size > 10 ? 1.3 : 1.6}" stroke-linecap="round" style="left:${left}%;animation-duration:${dur}s;animation-delay:${delay}s;opacity:${op}">${FLAKE}</svg>`;
        }
        return `<div class="v2-snow" aria-hidden="true">${html}</div>`;
    }

    const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();

    // D-SB-Logout: Profil sahifasi (D-P2) yo'q rollar — chiqish tugmasi yon menyu pastida, «Onlayn» ostida.
    // Kalit MENU.roleKeyOf() dan (realRole hisobga olinadi; boshqaruvchi → admin; admin xodim kabinetiga
    // kirganda — xodimning roli). Qolgan rollar chiqishni D-P2 #pfLogout orqali qiladi.
    const LOGOUT_ROLES = new Set(['ustoz', 'yordamchi', 'target', 'tozalovchi']);

    // Umumiy chiqish: tasdiqlash oynasi (v2Hr.js modal() uslubi, kanvas D-SB-Logout 2-blok) → apiLogout →
    // o'quvchi demo sessiyasi tozalanadi → login.html. Esc / Bekor / fon bosilsa — yopiladi.
    let logoutOpen = false;
    window.v2Logout = function (opener) {
        if (logoutOpen) return;
        logoutOpen = true;
        const back = opener || document.activeElement;
        const bg = document.createElement('div');
        bg.className = 'v2-logout-bg';
        bg.style.cssText = 'position:fixed;inset:0;z-index:1300;background:rgba(22,35,59,.28);display:flex;align-items:center;justify-content:center';
        bg.innerHTML = `<div class="g" role="dialog" aria-modal="true" aria-labelledby="v2LogoutH" aria-describedby="v2LogoutP" style="width:380px;max-width:92vw;border-radius:24px;padding:22px;background:rgba(255,255,255,.97)!important;display:flex;flex-direction:column;gap:12px">
            <span style="width:44px;height:44px;border-radius:14px;background:rgba(180,35,24,0.10);color:#B42318;display:flex;align-items:center;justify-content:center">${svg('logout', 22)}</span>
            <h2 class="h" id="v2LogoutH" style="margin:0;font-size:19px;color:#16233B">Tizimdan chiqasizmi?</h2>
            <p id="v2LogoutP" style="margin:0;font-size:13.5px;line-height:1.5;color:#4A5873">Shu qurilmadagi sessiya yopiladi. Qayta kirish uchun login va parol kerak boʻladi.</p>
            <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:4px"><button type="button" class="g" data-x style="height:40px;padding:0 16px;border-radius:13px;font-weight:600;font-size:14px;color:#16233B">Bekor</button><button type="button" data-ok style="height:40px;padding:0 18px;border-radius:13px;border:0;background:#B42318;color:#FFFFFF;font-weight:700;font-size:14px;display:flex;align-items:center;gap:8px;box-shadow:0 8px 18px rgba(180,35,24,0.28)">${svg('logout', 16)}Chiqish</button></div></div>`;
        document.body.appendChild(bg);
        const close = () => { bg.remove(); document.removeEventListener('keydown', onKey, true); logoutOpen = false; try { back?.focus?.(); } catch { /* */ } };
        const onKey = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } };
        document.addEventListener('keydown', onKey, true);
        bg.onclick = e => { if (e.target === bg) close(); };
        bg.querySelector('[data-x]').onclick = close;
        const ok = bg.querySelector('[data-ok]');
        ok.onclick = async () => {
            ok.disabled = true;
            document.removeEventListener('keydown', onKey, true);
            try { await apiLogout(); } catch { /* sessiya baribir tozalanadi */ }
            // umumiy kompyuterda keyingi xodim o'quvchi demo sessiyasini meros qilib olmasin (app.js profileLogoutBtn bilan bir xil)
            try { localStorage.removeItem('mv_student_token'); localStorage.removeItem('mv_student_info'); } catch { /* */ }
            try { sessionStorage.removeItem('mavr_token'); } catch { /* */ }
            window.location.href = 'login.html';
        };
        bg.querySelector('[data-x]').focus();
        return bg;
    };

    function renderSidebar() {
        const sidebar = document.getElementById('sidebar');
        const nav = document.getElementById('sidebarMenu');
        if (!sidebar || !nav) return;
        const groups = MENU.MENUS[roleKey] || MENU.MENUS.tozalovchi;
        nav.setAttribute('aria-label', 'Asosiy menyu');
        // 2026-12-07 (Abdulloh): bo'lim nomlari (SOTUV, TA'LIM…) olib tashlandi — menyu bitta ro'yxat
        nav.innerHTML = groups.map(([, ids]) => ids.filter(id => itemTarget(id)).map(id => { const lbl = MENU.ITEMS[id].dlabel || MENU.ITEMS[id].label;
            return `<a href="#" class="v2-item" data-v2-item="${id}" title="${esc(lbl)}">${svg(MENU.ITEMS[id].dic || MENU.ITEMS[id].ic)}<span class="lbl">${esc(lbl)}</span></a>`; }).join('')).join('');
        if (!sidebar.querySelector('.v2-brand')) {
            sidebar.insertAdjacentHTML('afterbegin', `${snow()}<div class="v2-brand"><div><span class="v2-logo"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10l4-4 4 4 4-4 4 4M4 17l4-4 4 4 4-4 4 4"/></svg></span><span class="name">Mavriyat</span></div><button type="button" class="v2-collapse" aria-label="Menyuni yig'ish"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 6l-6 6 6 6"/></svg></button></div>`);
            sidebar.insertAdjacentHTML('beforeend', `<div class="v2-side-foot"><div class="v2-online"><div><span>ONLAYN</span><span class="n" id="v2OnlineN">● —</span></div><div class="av" id="v2OnlineAv"></div></div>${roleKey === 'admin' ? `<a href="#" class="v2-item" data-v2-settings>${svg('gear')}Sozlamalar</a>` : ''}${LOGOUT_ROLES.has(roleKey) ? `<a href="#" class="v2-item v2-logout" data-v2-logout role="button" title="Tizimdan chiqish">${svg('logout')}<span class="lbl">Tizimdan chiqish</span></a>` : ''}</div>`);
            sidebar.querySelector('[data-v2-settings]')?.addEventListener('click', e => { e.preventDefault(); window.switchTab('settings'); });
            sidebar.querySelector('[data-v2-logout]')?.addEventListener('click', e => { e.preventDefault(); window.v2Logout(e.currentTarget); });
            loadOnline();
            // Menyuni yig'ish (faqat ikonkalar) — tanlov saqlanadi
            const applySb = on => { document.body.classList.toggle('v2-sb-collapsed', on); sidebar.querySelector('.v2-collapse')?.setAttribute('aria-label', on ? 'Menyuni ochish' : "Menyuni yig'ish"); };
            try { applySb(localStorage.getItem('mv_sb_collapsed') === '1'); } catch { /* jim */ }
            sidebar.querySelector('.v2-collapse')?.addEventListener('click', () => { const on = !document.body.classList.contains('v2-sb-collapsed'); applySb(on); try { localStorage.setItem('mv_sb_collapsed', on ? '1' : '0'); } catch { /* jim */ } });
        }
        if (!nav.dataset.v2Bound) {
            nav.dataset.v2Bound = '1';
            nav.addEventListener('click', e => { const a = e.target.closest('[data-v2-item]'); if (!a) return; e.preventDefault(); go(a.dataset.v2Item); });
        }
    }

    window.addEventListener('mavr:avatar', () => { if (document.getElementById('v2OnlineAv')) loadOnline(); });
    async function loadOnline() {
        try {
            const r = await window.apiFetch('/api/online');
            document.getElementById('v2OnlineN').textContent = `● ${r.count}`;
            const face = (u, size) => { const url = u.avatar || avatarUrl(u.name); return url ? `<img src="${esc(url)}" alt="" style="width:${size}px;height:${size}px;border-radius:${size / 2}px;object-fit:cover">` : esc(initials(u.name)); };
            document.getElementById('v2OnlineAv').innerHTML = r.users.map(u => { const url = u.avatar || avatarUrl(u.name); return `<span title="${esc(u.name)}"${url ? ' style="background:none"' : ''}>${url ? `<img src="${esc(url)}" alt="" style="width:26px;height:26px;border-radius:13px;object-fit:cover;box-shadow:0 0 0 2px #FFFFFF">` : esc(initials(u.name))}<i></i></span>`; }).join('') + (r.count > 5 ? `<span class="more" title="Hammasini ko'rish">+${r.count - 5}</span>` : '');
            onlineAll = (r.all || r.users || []).map(u => ({ name: u.name, html: face(u, 32), hasImg: !!(u.avatar || avatarUrl(u.name)) }));
            const box = document.querySelector('.v2-online');
            if (box && !box.dataset.v2Pop) {
                box.dataset.v2Pop = '1';
                box.setAttribute('role', 'button'); box.tabIndex = 0; box.title = 'Kimlar onlayn — bosing';
                box.addEventListener('click', e => { e.stopPropagation(); toggleOnlinePop(box); });
                box.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOnlinePop(box); } });
            }
            const pop = document.getElementById('v2OnlinePop'); if (pop) fillOnlinePop(pop);
        } catch { /* «—» qoladi */ }
    }
    let onlineAll = [];
    function fillOnlinePop(pop) {
        pop.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 8px 8px;font-size:12px;font-weight:800;letter-spacing:.06em;color:#4A5873">ONLAYN<span style="color:#16A34A">● ${onlineAll.length}</span></div>`
            + (onlineAll.length ? onlineAll.map(u => `<div style="display:flex;align-items:center;gap:10px;padding:6px 8px;border-radius:12px"><span style="position:relative;flex:none;width:32px;height:32px;border-radius:16px;display:grid;place-items:center;font-size:11px;font-weight:700;color:#fff;background:${u.hasImg ? 'none' : 'linear-gradient(135deg,#3568C4,#27519F)'}">${u.html}<i style="position:absolute;right:-1px;bottom:-1px;width:9px;height:9px;border-radius:50%;background:#22C55E;border:2px solid #fff"></i></span><span style="font-size:14px;font-weight:600;color:#16233B;line-height:1.25">${esc(u.name)}</span></div>`).join('')
            : '<div style="padding:8px;color:#4A5873;font-size:13px">Hozir hech kim onlayn emas</div>');
    }
    function closeOnlinePop() { document.getElementById('v2OnlinePop')?.remove(); document.removeEventListener('click', closeOnlinePop); }
    function toggleOnlinePop(box) {
        if (document.getElementById('v2OnlinePop')) return closeOnlinePop();
        const rc = box.getBoundingClientRect();
        const w = 260, maxH = Math.min(420, window.innerHeight - 24);
        const left = Math.min(window.innerWidth - w - 12, Math.round(rc.right + 10));
        document.body.insertAdjacentHTML('beforeend', `<div id="v2OnlinePop" class="g" role="dialog" aria-label="Kimlar onlayn" style="position:fixed;left:${left}px;bottom:${Math.max(12, Math.round(window.innerHeight - rc.bottom))}px;width:${w}px;max-height:${maxH}px;overflow:auto;border-radius:16px;padding:6px;z-index:950;background:rgba(255,255,255,0.97)"></div>`);
        const pop = document.getElementById('v2OnlinePop');
        fillOnlinePop(pop);
        pop.addEventListener('click', e => e.stopPropagation());
        setTimeout(() => document.addEventListener('click', closeOnlinePop), 0);
        loadOnline();
    }
    document.addEventListener('keydown', e => { if (e.key === 'Escape') closeOnlinePop(); });

    function renderHeader() {
        const head = document.querySelector('.top-header');
        if (!head || head.querySelector('.v2-title')) return;
        head.insertAdjacentHTML('afterbegin', '<div class="v2-title"><h1 id="v2PageTitle"></h1><p id="v2PageSub"></p></div>');
        const input = document.getElementById('globalSearch');
        const acts = head.querySelector('.header-actions');
        if (acts && input && !document.getElementById('v2LupaBtn')) {
            acts.insertAdjacentHTML('afterbegin', '<button type="button" id="v2LupaBtn" class="v2-lupa-btn" aria-label="Qidiruv (Ctrl K)"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg></button>');
            document.getElementById('v2LupaBtn').onclick = () => { document.body.classList.add('v2-lupa-open'); input.focus(); };
            input.addEventListener('blur', () => { if (!input.value) setTimeout(() => document.body.classList.remove('v2-lupa-open'), 150); });
        }
        if (input) {
            input.placeholder = "Lid, o'quvchi, guruh qidirish";
            input.insertAdjacentHTML('afterend', '<kbd>Ctrl K</kbd>');
            document.addEventListener('keydown', e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); document.body.classList.add('v2-lupa-open'); input.focus(); } });
            bindGlobalSearch(input);
        }
    }

    // Global qidiruv (avval hech narsa qilmasdi): O'quvchilar bo'limida — ro'yxat serverda filtrlanadi,
    // Lidlarda — doska qidiruvi; boshqa joyda — lid va o'quvchilar bo'yicha natijalar paneli. 300 ms debounce.
    function bindGlobalSearch(input) {
        let t = null, seq = 0;
        const active = () => document.querySelector('.tab-content.active')?.id || '';
        const close = () => document.getElementById('v2GsPanel')?.remove();
        const panel = async q => {
            const my = ++seq;
            if (q.length < 2) return close();
            const enc = encodeURIComponent(q);
            const [leads, studs] = await Promise.all([
                MENU.can(roleKey, 'leads.view') ? window.apiFetch(`/api/leads/board?course=&q=${enc}&limit=5&meta=0`).catch(() => null) : null,
                window.apiFetch(`/api/students?q=${enc}&pageSize=5`).catch(() => null),
            ]);
            if (my !== seq || document.activeElement !== input && !document.getElementById('v2GsPanel')) return;
            const li = (leads?.columns || []).flatMap(c => c.items).slice(0, 5);
            const st = (studs?.data || []).slice(0, 5);
            const row = (attr, title, sub) => `<button type="button" ${attr} style="display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; border: 0; background: none; padding: 8px 12px; border-radius: 10px; text-align: left; font: inherit; color: #16233B; cursor: pointer"><b style="font-size: 13.5px">${esc(title)}</b><span style="font-size: 12px; color: #4A5873">${esc(sub)}</span></button>`;
            const head = l => `<div style="font-size: 11px; font-weight: 700; color: #4A5873; letter-spacing: .06em; padding: 8px 12px 2px">${l}</div>`;
            const html = (li.length ? head('LIDLAR') + li.map(x => row(`data-gs-lead="${esc(x.name)}"`, x.name, [x.phone, x.stage].filter(Boolean).join(' · '))).join('') : '')
                + (st.length ? head("O'QUVCHILAR") + st.map(x => row(`data-gs-stu="${esc(x.id)}"`, x.name, [x.phone, x.groups?.[0]?.name].filter(Boolean).join(' · '))
                    .replace('flex-direction: column; align-items: flex-start; gap: 2px', 'align-items: center; gap: 10px')
                    .replace('<b ', `${studentAvatar(x.name, x.avatarUrl || '', 30)}<span style="display: flex; flex-direction: column; gap: 2px; min-width: 0"><b `).replace(/<\/button>$/, '</span></button>')).join('') : '')
                || `<div style="padding: 12px; font-size: 13px; color: #4A5873">Hech narsa topilmadi</div>`;
            let p = document.getElementById('v2GsPanel');
            if (!p) {
                const r = input.getBoundingClientRect();
                document.body.insertAdjacentHTML('beforeend', `<div id="v2GsPanel" class="g" role="listbox" style="position: fixed; top: ${Math.round(r.bottom + 8)}px; left: ${Math.round(r.left)}px; width: ${Math.max(320, Math.round(r.width))}px; max-height: 420px; overflow: auto; border-radius: 16px; padding: 6px; z-index: 950; background: rgba(255,255,255,0.96)"></div>`);
                p = document.getElementById('v2GsPanel');
                p.addEventListener('mousedown', e => e.preventDefault());
                p.addEventListener('click', e => {
                    const l = e.target.closest('[data-gs-lead]'), s = e.target.closest('[data-gs-stu]');
                    if (l) { close(); input.value = ''; window.switchTab('leads2'); window.LeadsV2?.search?.(l.dataset.gsLead); }
                    else if (s) { close(); window.switchTab('v2page', { v2page: 'student', v2id: s.dataset.gsStu }); }
                });
            }
            p.innerHTML = html;
        };
        const run = () => {
            const q = input.value.trim();
            const tab = active();
            if (tab === 'tab-students' && window.V2Screens?.searchStudents) { close(); return window.V2Screens.searchStudents(q); }
            if (tab === 'tab-leads2' && window.LeadsV2?.search) { close(); return window.LeadsV2.search(q); }
            return panel(q);
        };
        input.addEventListener('input', () => { clearTimeout(t); t = setTimeout(run, 300); });
        input.addEventListener('keydown', e => { if (e.key === 'Enter') { clearTimeout(t); run(); } if (e.key === 'Escape') { close(); input.blur(); } });
        input.addEventListener('blur', () => setTimeout(close, 150));
    }

    const WD = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
    const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    function greeting() {
        const h = window.tkDate().getHours();
        const g = h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech';
        return `${g}, ${String(user?.name || '').split(' ')[0] || ''}`;
    }
    const dateLine = () => { const d = new Date(); return `${WD[d.getDay()]}, ${d.getDate()}-${MONTHS[d.getMonth()]}`; };
    const ROLE_VIEW = { admin: "rahbariyat ko'rinishi", rop: "ROP ko'rinishi", sotuv: 'sotuv menejeri', qabulxona: 'qabulxona', ustoz: "o'qituvchi", yordamchi: 'yordamchi ustoz', boshqaruvchi: 'boshqaruvchi', hr: 'HR', target: 'targetolog', tozalovchi: 'tozalovchi' };

    function setTitle(title, sub, extraHtml = '') {
        const t = document.getElementById('v2PageTitle'), s = document.getElementById('v2PageSub');
        if (t) t.textContent = title || '';
        if (s) s.textContent = sub || '';
        // Sarlavha yonidagi qo'shimcha (masalan «‹ Guruhlar» va guruh ko'rsatkichlari — D-G2c)
        let x = document.getElementById('v2TitleExtra');
        if (!x && t) { t.insertAdjacentHTML('afterend', '<div id="v2TitleExtra"></div>'); x = document.getElementById('v2TitleExtra'); }
        if (x) { x.innerHTML = extraHtml || ''; t?.parentElement?.classList.toggle('v2-title-row', !!extraHtml); }
    }

    function go(itemId) {
        const d = itemTarget(itemId);
        if (!d || typeof window.switchTab !== 'function') return;
        window.switchTab(d.tab, { ...(d.ctx || {}) });
    }

    function syncActive(tab, ctx = {}) {
        let best = null, score = -1;
        (MENU.MENUS[roleKey] || []).flatMap(([, ids]) => ids).forEach(id => {
            const d = itemTarget(id);
            if (!d || d.tab !== tab) return;
            const keys = Object.entries(d.ctx || {});
            const ok = keys.every(([k, v]) => ctx[k] === v);
            const sc = ok ? keys.length + 1 : (keys.length ? -1 : 0);
            if (sc > score) { score = sc; best = id; }
        });
        if (!best && tab === 'v2page' && ['kommunal', 'salary'].includes(ctx.v2page) && document.querySelector('[data-v2-item="finance"]')) best = 'finance';
        if (!best && tab === 'v2page' && ['student', 'student-cats'].includes(ctx.v2page)) best = ['students', 'myStudents'].find(id => document.querySelector(`[data-v2-item="${id}"]`)) || null;
        // D-J2: Xonalar bandligi — «Dars jadvali» bo'limi ichida (kanvasdagidek menyuda Dars jadvali faol)
        if (!best && tab === 'v2page' && ctx.v2page === 'debtors') best = ['debtors', 'students'].find(id => document.querySelector(`[data-v2-item="${id}"]`)) || null;
        if (!best && tab === 'v2page' && ctx.v2page === 'rooms') best = ['timetable', 'rooms'].find(id => document.querySelector(`[data-v2-item="${id}"]`)) || null;
        if (!best && tab === 'v2page' && ctx.v2page === 'staff') best = ['hr', 'staff'].find(id => document.querySelector(`[data-v2-item="${id}"]`)) || null;
        if (!best && tab === 'twosix' && ctx.twosixView === 'subsidy' && document.querySelector('[data-v2-item="finance"]')) best = 'finance';
        if (!best && tab === 'books2') best = (MENU.MENUS[roleKey] || []).flatMap(([, ids]) => ids).find(id => itemTarget(id)?.tab === 'leads2') || null;
        if (!best && tab === 'assistant-sessions' && document.querySelector('[data-v2-item="academic"]')) best = 'academic';
        if (!best && tab === 'v2page' && ['profile', 'avatar'].includes(ctx.v2page)) best = ['cabinet', 'profile'].find(id => document.querySelector(`[data-v2-item="${id}"]`)) || null;
        document.querySelectorAll('[data-v2-item]').forEach(el => {
            const on = el.dataset.v2Item === best;
            el.classList.toggle('active', on);
            if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
        });
        document.querySelector('[data-v2-settings]')?.classList.toggle('active', tab === 'settings' || (tab === 'v2page' && ['bot', 'permissions'].includes(ctx.v2page)));
        window.V2Ops?.syncLock();
        // Yangi dizayn: qulf belgisi faqat Bosh sahifada; qayta chizilgan sahifalarda qidiruv maydoni o'rniga lupa
        document.body.classList.toggle('v2-home', tab === 'dashboard');
        document.body.classList.toggle('v2-lupa', (['guruhlar', 'students', 'timetable', 'finance'].includes(tab) || (tab === 'v2page' && ['debtors', 'student'].includes(ctx.v2page))));
        document.body.classList.remove('v2-lupa-open');
        if (tab === 'dashboard') setTitle(greeting(), `${dateLine()} · ${ROLE_VIEW[roleKey] || ''}`);
        else if (!['leads2', 'twosix', 'books2', 'v2page'].includes(tab)) setTitle(best ? (MENU.ITEMS[best].dlabel || MENU.ITEMS[best].label) : (tab === 'settings' ? 'Sozlamalar' : tab === 'profile' ? 'Mening kabinetim' : ''), '');
    }

    function guard(tab, ctx = {}) {
        // 8-bosqich: oy oxiri qulfi — boshqaruvchi faqat Kommunal sahifasiga kira oladi
        if (window.V2Ops?.isLocked() && !(tab === 'v2page' && ctx.v2page === 'kommunal')) return { tab: 'v2page', ctx: { v2page: 'kommunal' } };
        // 2+6: ruxsati yo'q rollar (admin) uchun — subsidiya (Moliya), kanban (Lidlar · 2+6) va statistika (sertifikatlar)
        if (tab === 'twosix' && !allowedTabs.has(tab) && allowedTabs.has('leads2')) {
            if (ctx.twosixView === 'subsidy' && allowedTabs.has('finance')) return { tab, ctx };
            if (ctx.twosixView === 'certs') return { tab: 'leads2', ctx: { leadsView: 'stats', statsKind: '2+6' } };
            return { tab: 'leads2', ctx: { toifa: '2+6' } };
        }
        if (!MAIN_TABS.has(tab) || allowedTabs.has(tab)) {
            if (tab === 'sales') {
                const sec = ctx.salesSection || 'leads';
                if (sec === 'leads') return { tab: 'leads2', ctx: {} };
                if (sec === 'book-roadmap') return { tab: 'books2', ctx: {} };
                if (sec === 'debtors' || sec === 'scripts') return { tab: 'leads2', ctx: {} }; // olib tashlangan bo'limlar
                if (roleKey !== 'admin' && !allowedSalesSections().has(sec)) return defaultTarget();
            }
            return { tab, ctx };
        }
        return defaultTarget();
    }

    function defaultTarget() {
        const first = allowedItems.map(itemTarget).find(Boolean) || { tab: 'profile' };
        return { tab: first.tab, ctx: { ...(first.ctx || {}) } };
    }

    function syncSalesNav() {
        const secs = allowedSalesSections();
        document.querySelectorAll('[data-sales-section]').forEach(btn => {
            const s = btn.dataset.salesSection;
            btn.style.display = (s === 'leads' || s === 'book-roadmap' || s === 'debtors' || s === 'scripts') ? 'none' : (roleKey === 'admin' || secs.has(s)) ? '' : 'none';
        });
    }

    function init(u) {
        user = u;
        roleKey = MENU.roleKeyOf(u);
        allowedTabs = MENU.desktopTabsFor(roleKey);
        allowedItems = MENU.itemsFor(roleKey);
        document.body.classList.add('v2');
        document.body.dataset.role = roleKey;
        renderSidebar(); renderHeader(); syncSalesNav();
        window.V2Ops?.init();
        ready = true;
    }

    // Xodim avatari: users.avatar (HR login orqali) bo'lsa — rasm, yo'q bo'lsa — kanvasdagidek bosh harflar
    function staffList() { try { const v = getItem(STORAGE_KEYS.hrEmployees, []); return Array.isArray(v) ? v : (v?.items || []); } catch { return []; } }
    function avatarUrl(idOrName) {
        if (!idOrName) return '';
        const k = String(idOrName).trim().toLowerCase();
        const list = staffList();
        const e = list.find(x => String(x.id) === String(idOrName)) || list.find(x => String(x.name || '').trim().toLowerCase() === k)
            || (k.split(/\s+/).length === 1 ? list.find(x => String(x.name || '').toLowerCase().split(/\s+/)[0] === k.replace(/\.$/, '')) : null);
        return e?.avatar || e?.photoUrl || '';
    }
    function avatar(name, size = 32, { id = '', src = '', ring = '#FFFFFF', bg = 'linear-gradient(135deg,#3568C4,#5EC8F2)', label = '' } = {}) {
        const url = src || avatarUrl(id) || avatarUrl(name);
        const r = size / 2;
        if (url) return `<img src="${esc(url)}" alt="" loading="lazy" decoding="async" style="width: ${size}px; height: ${size}px; border-radius: ${r}px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px ${ring}">`;
        return `<span style="width: ${size}px; height: ${size}px; border-radius: ${r}px; background: ${bg}; color: #FFFFFF; font-size: ${Math.max(9, Math.round(size / 3))}px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0">${esc(label || initials(name))}</span>`;
    }

    // O'quvchi avatari: Student App'da tanlangani; bo'lmasa yoki yuklanmasa — rangli gradientli bosh harflar
    const STU_BG = ['linear-gradient(135deg,#5EC8F2,#3568C4)', 'linear-gradient(135deg,#A78BFA,#7C3AED)', 'linear-gradient(135deg,#34D399,#059669)',
        'linear-gradient(135deg,#FBBF24,#F97316)', 'linear-gradient(135deg,#F472B6,#DB2777)', 'linear-gradient(135deg,#60A5FA,#2563EB)'];
    function studentAvatar(name, src = '', size = 38) {
        const r = size / 2; const ini = initials(name) || '?';
        const bg = STU_BG[[...String(name || '')].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % STU_BG.length];
        const base = `width: ${size}px; height: ${size}px; border-radius: ${r}px; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF`;
        const fb = `<span style="${base}; background: ${bg}; color: #FFFFFF; font-size: ${Math.max(9, Math.round(size / 3))}px; font-weight: 700; display: flex; align-items: center; justify-content: center">${esc(ini)}</span>`;
        return src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async" style="${base}; object-fit: cover" onerror="this.outerHTML=this.dataset.fb" data-fb="${esc(fb)}">` : fb;
    }

    window.MavrShell = {
        avatar, avatarUrl, initials, studentAvatar,
        init, go, guard, syncActive, defaultTarget, setTitle,
        get roleKey() { return roleKey; },
        get ready() { return ready; },
        can: action => MENU.can(roleKey, action),
        allowedItems: () => allowedItems.slice(),
        salesTabs: () => MENU.salesTabsFor(roleKey),
        svg, esc,
    };
})();

// 2026-12-16 (Shokirbek: "CRM qotyapti"): kadr tezligini 3 soniya o'lchaymiz; sekin bo'lsa — yengil rejim (qor/blur o'chadi).
// Qo'lda: localStorage.mv_lite = '1' (doim yengil) yoki '0' (hech qachon).
(function autoLite() {
    try {
        const pref = localStorage.getItem('mv_lite');
        if (pref === '1') return document.body.classList.add('v2-lite');
        if (pref === '0') return;
        let n = 0, slow = 0, last = 0, start = 0;
        const tick = t => {
            if (document.visibilityState !== 'visible') { n = 0; slow = 0; start = 0; return setTimeout(() => requestAnimationFrame(tick), 3000); }
            if (!start) { start = last = t; return requestAnimationFrame(tick); }
            const dt = t - last; last = t; n++; if (dt > 34) slow++;
            if (t - start < 3000) return requestAnimationFrame(tick);
            if (n < 60 || slow / n > 0.25) { document.body.classList.add('v2-lite'); try { localStorage.setItem('mv_lite', '1'); } catch { /* jim */ } }
        };
        setTimeout(() => requestAnimationFrame(tick), 2500);
    } catch { /* jim */ }
})();
