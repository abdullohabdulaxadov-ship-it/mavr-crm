// Mavr CRM V2 — desktop qobig'i: rolga qarab yon menyu (js/roleMenu.js dan), ruxsat etilgan
// bo'limlar nazorati va qor animatsiyasi. app.js → applyRoleBasedAccess() shu yerga topshiradi.
(function () {
    'use strict';
    const MENU = window.MAVR_ROLE_MENU;
    const ICONS = {
        home: '<path d="M3 9.5L12 3l9 6.5V20a1 1 0 01-1 1H4a1 1 0 01-1-1V9.5z"/><path d="M9 21v-9h6v9"/>',
        sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
        chat: '<path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z"/>',
        chart: '<path d="M18 20V10M12 20V4M6 20v-6"/>',
        trophy: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 01-10 0V4z"/><path d="M17 5h3v2a3 3 0 01-3 3M7 5H4v2a3 3 0 003 3"/>',
        book: '<path d="M4 19.5A2.5 2.5 0 016.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 014 19.5v-15A2.5 2.5 0 016.5 2z"/>',
        flag: '<path d="M4 22V4M4 4h13l-2 4 2 4H4"/>',
        target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1"/>',
        users: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5"/><circle cx="17" cy="9" r="2.4"/><path d="M15.6 14.3c2.5.1 4.3 1.7 4.9 4.7"/>',
        alert: '<path d="M12 9v4M12 17h.01"/><path d="M10.3 3.9L1.8 18a2 2 0 001.7 3h17a2 2 0 001.7-3L13.7 3.9a2 2 0 00-3.4 0z"/>',
        file: '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><path d="M14 2v6h6"/>',
        grad: '<path d="M22 10v6M2 10l10-5 10 5-10 5z"/><path d="M6 12v5c0 1.1 2.7 3 6 3s6-1.9 6-3v-5"/>',
        mega: '<path d="M3 11v2a1 1 0 001 1h2l5 4V6L6 10H4a1 1 0 00-1 1z"/><path d="M15.5 8.5a5 5 0 010 7M18.5 5.5a9 9 0 010 13"/>',
        sms: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
        cal: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
        check: '<path d="M20 6L9 17l-5-5"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        wallet: '<rect x="2" y="6" width="20" height="14" rx="2"/><path d="M16 13h2M2 10h20"/>',
        coin: '<path d="M12 1v22M17 5H9.5a3.5 3.5 0 000 7h5a3.5 3.5 0 010 7H6"/>',
        brief: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M8 7V5a2 2 0 012-2h4a2 2 0 012 2v2"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        org: '<rect x="9" y="2" width="6" height="5" rx="1"/><rect x="2" y="17" width="6" height="5" rx="1"/><rect x="16" y="17" width="6" height="5" rx="1"/><path d="M12 7v5M5 17v-3h14v3"/>',
        mobile: '<rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/>',
        note: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
        send: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 01-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 010-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 014 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 010 4h-.1a1.7 1.7 0 00-1.5 1z"/>',
    };
    const svg = ic => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[ic] || ICONS.file}</svg>`;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    // Barcha asosiy (menyuga chiqadigan) tab'lar — ulardan ruxsat etilmagani bloklanadi
    const MAIN_TABS = new Set(['settings', 'sales']);
    Object.values(MENU.ITEMS).forEach(it => { if (it.desktop) MAIN_TABS.add(it.desktop.tab); });

    let roleKey = 'tozalovchi';
    let allowedTabs = new Set();
    let allowedItems = [];
    let ready = false;

    function itemTarget(id) { return MENU.ITEMS[id]?.desktop || null; }

    // Sotuv bo'limi ichidagi bo'limlar (sales tab) — rolga ochiqlari
    function allowedSalesSections() {
        const out = new Set();
        allowedItems.forEach(id => { const d = itemTarget(id); if (d?.tab === 'sales' && d.ctx?.salesSection) out.add(d.ctx.salesSection); });
        return out;
    }

    function snow() {
        let html = '';
        for (let i = 0; i < 14; i++) {
            const left = (i * 37) % 100, dur = 10 + (i * 7) % 10, delay = -((i * 5) % 18), size = 4 + (i % 4) * 2;
            html += `<i style="left:${left}%;width:${size}px;height:${size}px;animation-duration:${dur}s;animation-delay:${delay}s"></i>`;
        }
        return `<div class="v2-snow" aria-hidden="true">${html}</div>`;
    }

    function renderSidebar() {
        const nav = document.getElementById('sidebarMenu');
        if (!nav) return;
        const groups = MENU.MENUS[roleKey] || MENU.MENUS.tozalovchi;
        nav.classList.add('v2-menu');
        nav.setAttribute('aria-label', 'Asosiy menyu');
        nav.innerHTML = groups.map(([title, ids]) => `${title ? `<div class="v2-menu-sect">${esc(title)}</div>` : ''}${ids.filter(id => MENU.ITEMS[id]?.desktop).map(id =>
            `<a href="#" class="v2-menu-item" data-v2-item="${id}">${svg(MENU.ITEMS[id].ic)}<span>${esc(MENU.ITEMS[id].label)}</span></a>`).join('')}`).join('');
        const sidebar = document.getElementById('sidebar');
        if (sidebar && !sidebar.querySelector('.v2-snow')) sidebar.insertAdjacentHTML('afterbegin', snow());
        // Sozlamalar — faqat admin
        const st = document.getElementById('settingsToggle');
        if (st) st.style.display = roleKey === 'admin' ? '' : 'none';
        if (!nav.dataset.v2Bound) {
            nav.dataset.v2Bound = '1';
            nav.addEventListener('click', e => {
                const a = e.target.closest('[data-v2-item]');
                if (!a) return;
                e.preventDefault();
                go(a.dataset.v2Item);
            });
        }
    }

    function go(itemId) {
        const d = itemTarget(itemId);
        if (!d || typeof window.switchTab !== 'function') return;
        window.switchTab(d.tab, { ...(d.ctx || {}) });
    }

    // Joriy tab + kontekstga mos menyu bandini belgilash
    function syncActive(tab, ctx = {}) {
        const pick = (() => {
            let best = null, score = -1;
            allowedItems.forEach(id => {
                const d = itemTarget(id);
                if (!d || d.tab !== tab) return;
                const keys = Object.entries(d.ctx || {});
                const ok = keys.every(([k, v]) => ctx[k] === v);
                const sc = ok ? keys.length + 1 : (keys.length ? -1 : 0);
                if (sc > score) { score = sc; best = id; }
            });
            return best;
        })();
        document.querySelectorAll('[data-v2-item]').forEach(el => {
            const on = el.dataset.v2Item === pick;
            el.classList.toggle('active', on);
            if (on) el.setAttribute('aria-current', 'page'); else el.removeAttribute('aria-current');
        });
    }

    // switchTab'dan oldin: ruxsat etilmagan asosiy bo'limga o'tish rolning birinchi bo'limiga buriladi
    function guard(tab, ctx = {}) {
        if (!MAIN_TABS.has(tab) || allowedTabs.has(tab)) {
            if (tab === 'sales' && roleKey !== 'admin') {
                const secs = allowedSalesSections();
                const sec = ctx.salesSection || 'leads';
                if (sec === 'leads') return { tab: 'leads2', ctx: {} };
                if (!secs.has(sec)) { const first = [...secs][0]; return first ? { tab, ctx: { ...ctx, salesSection: first } } : defaultTarget(); }
            }
            if (tab === 'sales' && (ctx.salesSection || 'leads') === 'leads') return { tab: 'leads2', ctx: {} };
            return { tab, ctx };
        }
        return defaultTarget();
    }

    function defaultTarget() {
        const first = allowedItems.map(itemTarget).find(Boolean) || { tab: 'profile' };
        return { tab: first.tab, ctx: { ...(first.ctx || {}) } };
    }

    // Sotuv bo'limining eski ichki tablari — rolga yopiqlari yashiriladi
    function syncSalesNav() {
        const secs = allowedSalesSections();
        document.querySelectorAll('[data-sales-section]').forEach(btn => {
            const s = btn.dataset.salesSection;
            const show = s === 'leads' ? false : (roleKey === 'admin' || secs.has(s));
            btn.style.display = show ? '' : 'none';
        });
    }

    function init(user) {
        roleKey = MENU.roleKeyOf(user);
        allowedTabs = MENU.desktopTabsFor(roleKey);
        allowedItems = MENU.itemsFor(roleKey);
        document.body.classList.add('v2');
        document.body.dataset.role = roleKey;
        renderSidebar();
        syncSalesNav();
        ready = true;
    }

    window.MavrShell = {
        init, go, guard, syncActive, defaultTarget,
        get roleKey() { return roleKey; },
        get ready() { return ready; },
        can: action => MENU.can(roleKey, action),
        allowedItems: () => allowedItems.slice(),
        svg, esc,
    };
})();
