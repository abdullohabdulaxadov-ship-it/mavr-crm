// Mavr CRM V2 — Sotuv sahifasi: Lidlar (A2 Kanban, D-S1a2), Toifa → 2+6 (D-S1d/e, js/twoSixV2.js),
// Statistika (voronka; 2+6 — D-S5s/D-S5f), Jamoalar. Markup va o'lchamlar kanvas HTML'idan.
// Ma'lumot serverdan sahifalab olinadi (/api/leads/board) — 3000+ lidda ham ekran qotmaydi.
(function () {
    'use strict';
    const ST = window.MAVR_LEAD_STAGES;
    const TS = window.MAVR_TWOSIX;
    const MENU = window.MAVR_ROLE_MENU;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const PAGE = 30;

    const S = {
        view: 'board', course: ST.DEFAULT_COURSE, toifa: '', mode: 'kanban', statsKind: 'umumiy', q: '',
        f: { manager: [], source: [], type: [], reason: [], from: '', to: '', converted: false },
        data: null, reasons: null, loadSeq: 0, lastMs: null,
        hiddenCols: ['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'],
    };
    // 2026-12-07 (Abdulloh): filtrlar sahifa yangilanganda ham saqlanadi (shu brauzerda)
    const FKEY = 'mv_leads_filters_v2';
    try {
        const saved = JSON.parse(localStorage.getItem(FKEY) || 'null');
        // Abdulloh: har kuni sahifa birinchi ochilganda filtrlar tozalangan holda — faqat bugungi tanlov saqlanadi
        const todayKey = new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' });
        if (saved && typeof saved === 'object' && saved.day === todayKey) {
            if (ST.COURSES.some(c => c.id === saved.course) || saved.course === '') { S.course = saved.course; S._savedCourse = true; }
            if (typeof saved.toifa === 'string' && TS.CATEGORIES.some(c => c.id === saved.toifa)) S.toifa = saved.toifa;
            if (saved.f && typeof saved.f === 'object') {
                const arr = v => Array.isArray(v) ? v.map(String) : [];
                S.f = { manager: arr(saved.f.manager), source: arr(saved.f.source), type: arr(saved.f.type), reason: [], from: String(saved.f.from || ''), to: String(saved.f.to || ''), converted: false, range: String(saved.f.range || '') };
            }
            if (Array.isArray(saved.hiddenCols)) S.hiddenCols = saved.hiddenCols.map(String);
        }
    } catch { /* saqlangan filtr yo'q */ }
    // 2026-12-13 (Abdulloh): sahifa ochilganda rolga qarab boshlang'ich tanlov — rahbar: kurs «Hammasi», lid turi «Target»; ROP: kurs «Ingliz tili»
    try {
        const u = window.getCurrentUser?.() || JSON.parse(localStorage.getItem('mv_currentUser') || 'null') || {};
        const r = String(u.realRole || u.role || '').toLowerCase();
        const clean = type => ({ manager: [], source: [], type, reason: [], from: '', to: '', converted: false, range: '' });
        if (r === 'admin' || r === 'boshliq') { S.course = ''; S.toifa = ''; S.f = { ...clean(['target']), manager: ['-'] }; }
        else if (r === 'rop') { S.course = 'english'; S.toifa = ''; S.f = clean([]); }
        // 2026-12-16: sotuvchi — kurs «Hammasi» (nemis/koreys sotuvchisi ingliz filtri ostida bo'sh doska ko'rmasin)
        else if (r === 'sales_manager' && !S._savedCourse) S.course = '';
    } catch { /* jim */ }
    const saveFilters = () => { try { localStorage.setItem(FKEY, JSON.stringify({ day: new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tashkent' }), course: S.course, toifa: S.toifa, f: S.f, hiddenCols: S.hiddenCols })); } catch { /* jim */ } };

    const api = (path, opts) => window.apiFetch(path, opts);
    const shell = () => window.MavrShell;
    const canStage = () => Boolean(shell()?.can('leads.stage'));
    const canDelete = () => Boolean(shell()?.can('leads.delete'));

    // Doskani yangilash — oyna yopilishiga emas, lid SAQLANISHIGA bog'langan:
    //  • app.js persistLeadChange har muvaffaqiyatli saqlashdan keyin «mavr:lead-saved» hodisasini chiqaradi →
    //    debounce bilan doska qayta chiziladi (ko'p oynali zanjirda ham har qadamdan keyin);
    //  • oynalar zanjiri tugaganda (closeModal'dan keyin yangi oyna ochilmasa) — __v2AfterModal bir marta ishlaydi.
    //    Zanjir o'rtasida (keyingi oyna ochilsa) ilgak o'chmaydi — keyingi yopilishni kutadi.
    // leadsV2.js app.js'dan OLDIN yuklanadi — ilgak birinchi render'da (closeModal paydo bo'lgach) o'rnatiladi
    const modalOpen = () => { const o = document.getElementById('modalOverlay'); return Boolean(o && o.style.display && o.style.display !== 'none'); };
    let chainTimer = null;
    function hookCloseModal() {
        if (typeof window.closeModal !== 'function' || window.closeModal.__v2) return;
        const orig = window.closeModal;
        window.closeModal = function () {
            const r = orig.apply(this, arguments);
            if (window.__v2AfterModal) {
                clearTimeout(chainTimer);
                chainTimer = setTimeout(() => {
                    if (modalOpen()) return; // zanjirning keyingi oynasi ochildi — oxirgisi yopilganda
                    const f = window.__v2AfterModal; window.__v2AfterModal = null;
                    if (f) f();
                }, 400);
            }
            return r;
        };
        window.closeModal.__v2 = true;
    }
    hookCloseModal();
    let savedTimer = null;
    const boardMounted = () => Boolean(root && root.isConnected && root.offsetParent !== null && document.getElementById('leads2Root') === root); // Sotuv sahifasi ochiq
    function scheduleRefresh(ms = 500) {
        clearTimeout(savedTimer);
        savedTimer = setTimeout(async () => {
            if (!boardMounted()) return;
            try { await window.waitForAllLeadPersistence?.(); } catch { /* xato — baribir serverdagi holat chiziladi */ }
            refresh();
        }, ms);
    }
    // Faqat lid boshqa ustunga o'tgan bo'lsa (yoki doskada hali yo'q bo'lsa) qayta chiziladi.
    // Izoh va boshqa maydonlar saqlanganda doska joyida qoladi — scroll va "yana" yuklangan kartalar saqlanadi.
    window.addEventListener('mavr:lead-saved', ev => {
        const d = ev?.detail || {};
        try {
            if (d.id && d.status) {
                const card = document.querySelector(`.v2-lcard[data-lead="${CSS.escape(String(d.id))}"]`);
                const curCol = card?.closest('.v2-col')?.dataset.col;
                if (curCol && curCol === ST.statusColumnOf(d.status, d.lang)) return;
            }
        } catch { /* aniqlab bo'lmasa — baribir yangilanadi */ }
        scheduleRefresh();
    });
    hookCloseModal();

    function managers() {
        const list = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        return (list || []).filter(e => /^sotuv[-_]menejeri$/.test(String(e.role || '')) && !e.archived && e.status !== 'inactive');
    }
    function managerName(id) {
        if (!id) return '—';
        const e = (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : []).find(x => String(x.id) === String(id));
        return e?.name ? e.name.split(' ')[0] : '—';
    }
    function timeLabel(v) {
        if (!v) return '—';
        const d = new Date(v); if (isNaN(d)) return '—';
        const diff = Math.floor((Date.now() - d.getTime()) / 60000);
        if (diff < 60) return `${Math.max(1, diff)} daq`;
        if (diff < 24 * 60) return `${Math.floor(diff / 60)} soat`;
        return `${Math.floor(diff / 1440)} kun`;
    }

    function query(extra = {}) {
        const p = new URLSearchParams();
        p.set('group', 'status'); // ustunlar — eski CRM bosqichlari (har status o'z ustunida)
        p.set('course', S.course);
        if (S.q) p.set('q', S.q);
        const f = S.f;
        for (const k of ['manager', 'source', 'type', 'reason']) if (f[k].length) p.set(k, f[k].join(','));
        if (f.from) p.set('from', f.from);
        if (f.to) p.set('to', f.to);
        Object.entries(extra).forEach(([k, v]) => p.set(k, v));
        return p.toString();
    }
    const filterCount = () => ['manager', 'source', 'type', 'reason'].reduce((a, k) => a + S.f[k].length, 0) + (S.f.from || S.f.to ? 1 : 0) + (S.f.converted ? 1 : 0);

    // 2026-12-07 (Abdulloh): sahifa sarlavhasi o'rniga tablar tepada — qidiruv bilan bitta qatorda
    function tabsHtml(active) {
        const items = shell()?.salesTabs() || [];
        const head = document.querySelector('.top-header');
        let slot = document.getElementById('v2HeadTabs');
        if (items.length < 2) { slot?.remove(); return ''; }
        if (head) {
            if (!slot) { head.querySelector('.v2-title')?.insertAdjacentHTML('afterend', '<div id="v2HeadTabs"></div>'); slot = document.getElementById('v2HeadTabs'); }
            if (slot) {
                slot.innerHTML = tabsMarkup(items, active);
                slot.querySelectorAll('[data-v2-go]').forEach(b => b.onclick = e => { e.preventDefault(); shell().go(b.dataset.v2Go); });
                return '';
            }
        }
        return tabsMarkup(items, active);
    }
    function tabsMarkup(items, active) {
        return `<div class="g v2-tabs" role="tablist">${items.map(id => `<a href="#" role="tab" aria-selected="${id === active}" data-v2-go="${id}" class="${id === active ? 'on' : ''}">${esc(MENU.ITEMS[id].label)}</a>`).join('')}</div>`;
    }

    const courseLabel = id => (ST.COURSES.find(c => c.id === id) || ST.COURSES[1]).label;
    const colColor = id => ST.STATUS_COLORS[id] || '#4A5873';
    const colOf = it => ST.statusColumnOf(it.status, it.language);
    const toifaLabel = id => (TS.CATEGORIES.find(c => c.id === id) || TS.CATEGORIES[0]).label;
    function dropdown(key, label, value, options, note) {
        const on = options.find(o => o.on);
        const shown = !on || !on.id ? label : value; // «Hammasi» tanlanganda tugmada filtr nomi
        return `<div class="v2-dd" data-dd="${key}"><button type="button" class="g v2-sel${on && on.id ? ' set' : ''}" aria-haspopup="listbox" aria-expanded="false" title="${esc(label)}"><span class="t">${esc(shown)}</span><span class="c">▾</span></button>
            <div role="listbox" class="g v2-dd-menu">${options.map(o => `<div role="option" tabindex="0" data-v="${esc(o.id)}" class="${o.on ? 'on' : ''}" aria-selected="${o.on}"><span>${esc(o.label)}</span><span>${o.on ? '✓ ' : ''}${esc(o.n ?? '')}</span></div>`).join('')}${note ? `<div class="note">${esc(note)}</div>` : ''}</div></div>`;
    }
    function multiDd(key, name, options, selected, isCols = false) {
        const sel = new Set(selected.map(String));
        const count = isCols ? options.length - sel.size : sel.size;
        const one = !isCols && sel.size === 1 ? options.find(o => sel.has(o.id))?.label : '';
        const shown = isCols ? name : (one || (sel.size ? `${name} · ${sel.size}` : name));
        return `<div class="v2-dd" data-mdd="${key}"><button type="button" class="g v2-sel${(isCols ? count : sel.size) ? ' set' : ''}" aria-haspopup="listbox" aria-expanded="false" title="${esc(name)}"><span class="t">${esc(shown)}</span><span class="c">▾</span></button>
            <div role="listbox" aria-multiselectable="true" class="g v2-dd-menu">${isCols ? '' : `<div role="option" tabindex="0" data-mall class="${sel.size ? '' : 'on'}"><span>Hammasi</span><span>${sel.size ? '' : '✓'}</span></div>`}${options.map(o => `<div role="option" tabindex="0" data-mv="${esc(o.id)}" class="${sel.has(o.id) ? 'on' : ''}" aria-selected="${sel.has(o.id)}"><span>${esc(o.label)}</span><span class="ck">${sel.has(o.id) ? '☑' : '☐'}</span></div>`).join('') || '<div class="note">—</div>'}</div></div>`;
    }
    const isoDay = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
    function dateRanges() {
        const t = new Date(); const w = new Date(t); w.setDate(t.getDate() - ((t.getDay() + 6) % 7));
        const m = new Date(t.getFullYear(), t.getMonth(), 1); const pm = new Date(t.getFullYear(), t.getMonth() - 1, 1); const pe = new Date(t.getFullYear(), t.getMonth(), 0);
        return [['', 'Hammasi', '', ''], ['today', 'Bugun', isoDay(t), ''], ['week', 'Shu hafta', isoDay(w), ''], ['month', 'Shu oy', isoDay(m), ''], ['prev', "O'tgan oy", isoDay(pm), isoDay(pe)]];
    }
    function dateDd() {
        const r = dateRanges().find(x => x[0] === (S.f.range || '')) ;
        const custom = !r && (S.f.from || S.f.to);
        const shown = custom ? `${S.f.from || '…'} — ${S.f.to || '…'}` : (r && r[0] ? r[1] : 'Sana');
        return `<div class="v2-dd" data-ddate><button type="button" class="g v2-sel${S.f.from || S.f.to ? ' set' : ''}" aria-haspopup="listbox" aria-expanded="false" title="Sana"><span class="t">${esc(shown)}</span><span class="c">▾</span></button>
            <div role="listbox" class="g v2-dd-menu">${dateRanges().map(([id, l]) => `<div role="option" tabindex="0" data-dr="${id}" class="${!custom && (S.f.range || '') === id ? 'on' : ''}"><span>${l}</span><span>${!custom && (S.f.range || '') === id ? '✓' : ''}</span></div>`).join('')}
            <div class="note" style="display:flex;gap:6px;align-items:center">Oraliq:<input type="date" data-dfrom value="${esc(custom ? S.f.from : '')}" style="flex:1;min-width:0;border:1px solid rgba(22,35,59,.14);border-radius:8px;padding:4px"><input type="date" data-dto value="${esc(custom ? S.f.to : '')}" style="flex:1;min-width:0;border:1px solid rgba(22,35,59,.14);border-radius:8px;padding:4px"></div></div></div>`;
    }
    function toolbar() {
        const cc = S.data?.courseCounts || {};
        const total = Object.values(cc).reduce((a, b) => a + b, 0);
        const n = filterCount() + (S.toifa && S.q ? 1 : 0);
        const tcc = window.TwoSixV2?.catCounts() || {};
        const courseDd = dropdown('course', 'Kurs', courseLabel(S.course), ST.COURSES.map(c => ({ id: c.id, label: c.label, on: c.id === S.course, n: S.data ? (c.id ? (cc[c.id] || 0) : total) : '—' })), 'Sahifa doim Ingliz tilidan ochiladi');
        const toifaDd = dropdown('toifa', 'Toifa', toifaLabel(S.toifa), TS.CATEGORIES.map(c => ({ id: c.id, label: c.label, on: c.id === S.toifa, n: c.id ? (tcc[c.id] ?? '—') : '' })));
        const modes = S.toifa ? `<div class="g v2-tabs" style="align-self:auto;flex-wrap:nowrap">${[['kanban', '▥ Kanban'], ['table', '▦ Jadval']].map(([m, l]) => `<button type="button" data-mode="${m}" class="${S.mode === m ? 'on' : ''}" style="height:34px">${l}</button>`).join('')}</div>` : '';
        const add = canStage() ? `<button type="button" class="v2-primary" id="v2AddLead">${shell().svg('plus', 18)}${S.toifa ? "O'quvchi" : 'Lid'}</button>` : '';
        // 2026-12-07: o'ngdagi «Filtr» o'rniga alohida tugmalar — Sotuv menejeri · Manba · Lid turi · Ustunlar · Sana
        const extra = S.toifa ? `<button type="button" class="g v2-btn" id="v2FilterBtn">Filtr${n ? `<span class="n">${n}</span>` : ''}</button>`
            : [multiDd('manager', 'Sotuvchi', managers().map(m => ({ id: String(m.id), label: m.name })).concat([{ id: '-', label: 'Biriktirilmagan' }]), S.f.manager),
               multiDd('source', 'Manba', (S.data?.sources || []).map(x => ({ id: x, label: x })), S.f.source),
               multiDd('type', 'Lid turi', [{ id: 'organic', label: 'Organik' }, { id: 'target', label: 'Target' }, { id: 'promo', label: 'Promo' }, { id: 'sorovnoma', label: "So'rovnoma" }], S.f.type),
               multiDd('cols', 'Ustunlar', displayColumns().map(c => ({ id: c.id, label: c.label })), displayColumns().map(c => c.id).filter(id => !S.hiddenCols.includes(id)), true),
               dateDd()].join('');
        return `<div class="v2-row">${courseDd}${toifaDd}${extra}<span style="flex:1"></span>${modes}${add}</div>`;
    }

    // Lid kartasi — kanvas D-S1 (Sotuv · Lidlar) 1:1: ism + menejer avatari, telefon · maktab,
    // yorliqlar (lid turi, dastur) va vaqt. Glass blur kartalarda yo'q (yuzlab karta — scroll yengil).
    const MON3 = ['yan', 'fev', 'mar', 'apr', 'may', 'iyn', 'iyl', 'avg', 'sen', 'okt', 'noy', 'dek'];
    const ICON = {
        clock: '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.7 21a2 2 0 0 1-3.4 0"/>',
        phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
        tg: '<path d="M21 4L3 11l6 2 2 6 3-4 5 4z"/>',
        sms: '<path d="M4 5h16v11H9l-5 4z"/><path d="M8 10h8"/>',
        arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
        doc: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
        x: '<path d="M6 6l12 12M18 6L6 18"/>',
        cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>',
    };
    const ico = (k, size = 15, stroke = 'currentColor') => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${ICON[k]}</svg>`;
    function fmtPhone(p) {
        const d = String(p || '').replace(/\D/g, '');
        if (d.length === 12 && d.startsWith('998')) return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
        if (d.length === 9) return `+998 ${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5, 7)} ${d.slice(7)}`;
        return String(p || '');
    }
    // 2026-12-17 (Abdulloh): kartada bugungi lidga «bugun» emas — kelgan vaqti (14:32), kechagisiga «kecha 18:05»
    function cardTime(v) {
        const lbl = dayLabel(v); const d = v ? new Date(v) : null; if (!d || isNaN(d)) return lbl;
        const t = window.tkDate ? window.tkDate(d) : d; const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
        return lbl === 'bugun' ? hm : lbl === '1 kun' ? `kecha ${hm}` : lbl;
    }
    function dayLabel(v) {
        const d = v ? new Date(v) : null; if (!d || isNaN(d)) return '—';
        const tk = x => (window.tkIso ? window.tkIso(x) : new Date(x).toISOString().slice(0, 10));
        const days = Math.round((Date.parse(tk(new Date())) - Date.parse(tk(d))) / 864e5);
        if (days <= 0) return 'bugun';
        if (days <= 7) return `${days} kun`;
        const t = window.tkDate ? window.tkDate(d) : d;
        return `${t.getDate()}-${MON3[t.getMonth()]}`;
    }
    const TYPE_LABEL = { target: 'Target', promo: 'Promo', organic: 'Organik', sorovnoma: "So'rovnoma" };
    const CHIP_BLUE = 'font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(39,81,159,0.10); color: #1D3E7D; white-space: nowrap';
    const CHIP_GREY = 'font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap';
    const CHIP_RED = 'font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(180,35,24,0.10); color: #B42318; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; min-width: 0';
    let mgrCache = null;
    function mgrAvatar(id) {
        if (!id) return '';
        if (!mgrCache) mgrCache = new Map();
        if (!mgrCache.has(id)) {
            const e = (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : []).find(x => String(x.id) === String(id));
            const url = e ? (e.avatar || e.photoUrl || shell()?.avatarUrl(e.id) || '') : '';
            mgrCache.set(id, url
                ? `<img src="${esc(url)}" alt="" title="${esc(e?.name || '')}" loading="lazy" decoding="async" style="width: 24px; height: 24px; border-radius: 12px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">`
                : (e ? shell().avatar(e.name, 24) : ''));
        }
        return mgrCache.get(id);
    }
    // 2026-12-07: lidlarni belgilab ommaviy amal — menejerga biriktirish, ustunga ko'chirish, o'chirish
    const SEL = new Set();
    const canAssign = () => ['admin', 'rop'].includes(shell()?.roleKey);
    const canBulk = () => canAssign() || canDelete() || canStage();
    // Ommaviy ko'chirishda anketasiz ustunlar (anketa so'raladigan bosqichlarga — bittalab)
    const BULK_TO = ['yangi-lidlar', 'boglanishga-urinilmoqda', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
    function bulkBar() {
        document.getElementById('v2Bulk')?.remove();
        if (!SEL.size || !root?.isConnected) return;
        const ms = managers();
        const statusOpts = BULK_TO.map(id => `<option value="${id}">${esc(ST.STATUS_LABELS[id] || id)}</option>`).join('');
        document.body.insertAdjacentHTML('beforeend', `<div id="v2Bulk" class="g" role="toolbar" aria-label="Belgilangan lidlar">
            <b>${SEL.size} ta tanlandi</b>
            ${canAssign() ? `<select data-bk="assign" aria-label="Menejerga biriktirish"><option value="">Menejerga biriktirish…</option>${ms.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}<option value="-">Biriktirilmagan</option></select>` : ''}
            ${canStage() ? `<select data-bk="move" aria-label="Ustunga ko'chirish"><option value="">Ustunga ko'chirish…</option>${statusOpts}</select>` : ''}
            ${canDelete() ? `<button type="button" data-bk="del" class="del">O'chirish</button>` : ''}
            <button type="button" data-bk="all">Hammasini belgilash</button>
            <button type="button" data-bk="x" aria-label="Bekor qilish">✕</button></div>`);
        const bar = document.getElementById('v2Bulk');
        bar.querySelector('[data-bk="x"]').onclick = () => { SEL.clear(); paint(); };
        bar.querySelector('[data-bk="all"]').onclick = () => { const vis = root.querySelectorAll('.v2-lcard[data-lead]'); vis.forEach(c => SEL.add(String(c.dataset.lead))); paint(); };
        const run = async (label, fn) => {
            const ids = [...SEL]; let ok = 0, fail = 0; bar.style.pointerEvents = 'none'; bar.querySelector('b').textContent = `${label}… 0/${ids.length}`;
            for (const id of ids) { try { await fn(id, findItem(id)); ok++; } catch (e) { fail++; console.warn('bulk', id, e); } bar.querySelector('b').textContent = `${label}… ${ok + fail}/${ids.length}`; }
            SEL.clear(); bar.remove(); window.showMiniToast?.(`${label}: ${ok} ta${fail ? ` · ${fail} ta bo'lmadi` : ''}`); await refresh();
        };
        bar.querySelector('[data-bk="assign"]')?.addEventListener('change', async e => {
            const v = e.target.value; if (!v) return;
            const mid = v === '-' ? '' : v;
            await run('Biriktirildi', async (id, it) => {
                const lang = it?.language; const local = window.getLeadById?.(lang, id);
                if (local && typeof window.updateLeadInStorage === 'function') { window.updateLeadInStorage(lang, id, l => ({ ...l, managerId: mid })); await window.waitForLeadPersistence?.(id); return; }
                await api(`/api/leads/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ lead: { managerId: mid }, language: lang }) });
            });
        });
        bar.querySelector('[data-bk="move"]')?.addEventListener('change', async e => {
            const to = e.target.value; if (!to) return;
            let reason = '';
            if (ST.CANCEL_STATUSES.includes(to)) { reason = await askReason(); if (!reason) { e.target.value = ''; return; } }
            await run(`Ko'chirildi: ${ST.STATUS_LABELS[to]}`, async id => { await api(`/api/leads/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status: to, reason }) }); });
        });
        bar.querySelector('[data-bk="del"]')?.addEventListener('click', async () => {
            if (!window.confirm(`${SEL.size} ta lid o'chirilsinmi? (arxivga tushadi, keyin tiklash mumkin)`)) return;
            await run("O'chirildi", async id => { await api(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' }); });
        });
    }
    const COURSE_CHIP = {
        english: ['Ingliz', '#1D4ED8', 'rgba(29,78,216,0.10)'], german: ['Nemis', '#B45309', 'rgba(217,119,6,0.13)'],
        korean: ['Koreys', '#BE185D', 'rgba(219,39,119,0.10)'], pmt: ['PMT', '#047857', 'rgba(5,150,105,0.11)'],
        russian: ['Rus', '#B91C1C', 'rgba(220,38,38,0.09)'],
    };
    const fmtLaterD = d => { const M = ['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr']; return `${Number(d.slice(8))}-${M[Number(d.slice(5, 7))]}`; };
    // 2026-12-21: «Darsga yozildi» kartasida 2+6 bosqichi (sana bilan) va oxirgi davomat
    const ENR_ST = { kk: ["Ro'yxatdan o'tishi kerak", '#B91C1C', '#FEE2E2'], reg: ["Ro'yxatdan o'tdi", '#8A5A00', '#FEF3C7'], tas: ['Tasdiqlandi', '#B45309', '#FFEDD5'], naqd: ["Naqd · to'lov kutilmoqda", '#1D3E7D', '#E6EEFB'] };
    function enrollChip(it) {
        const g = ENR_ST[it.enrollStage]; if (!g) return '';
        const d = it.enrollDate && ['reg', 'tas'].includes(it.enrollStage) ? ` · ${String(it.enrollDate).slice(8, 10)}.${String(it.enrollDate).slice(5, 7)}` : '';
        const att = it.enrollAtt ? (['present', 'late'].includes(it.enrollAtt) ? '<span style="color:#15803D;font-weight:700">✓ keldi</span>' : '<span style="color:#B42318;font-weight:700">✕ kelmadi</span>') : '';
        return `<div style="display:flex;align-items:center;gap:6px;font-size:11.5px"><span style="display:inline-flex;align-items:center;gap:4px;padding:2px 7px;border-radius:7px;background:${g[2]};color:${g[1]};font-weight:700;white-space:nowrap"><svg aria-hidden="true" width="7" height="7" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="${g[1]}"/></svg>${esc(g[0] + d)}</span>${att}</div>`;
    }
    function card(it) {
        const meta = fmtPhone(it.phone) || it.source || '—'; // maktab — faqat lid kartasi ichida (doskada emas)
        const type = TYPE_LABEL[it.leadType] || (/target|reklama/i.test(it.source || '') ? 'Target' : 'Organik');
        // 2026-12-07: qaysi kurs lidi — rangli qisqa yorliq (sig'masa «…»)
        const cs = COURSE_CHIP[it.language] || ['', '#33415C', 'rgba(22,35,59,0.07)'];
        const cName = cs[0] || (ST.COURSES.find(c => c.id === it.language)?.label || it.language).replace(/ tili$/, '');
        const courseChip = it.language ? `<span title="${esc(courseLabel(it.language))}" style="font-size: 11.5px; font-weight: 700; padding: 3px 8px; border-radius: 7px; background: ${cs[2]}; color: ${cs[1]}; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 64px; flex: none">${esc(cName)}</span>` : '';
        // Yo'nalish qisqa nomda (joy tejash): «2+6 loyihasi» → «2+6», «Naqd to'lovchi» → «Naqd», «Kelajak kasblari» → «Kasblar»
        const SHORT_DIR = { '2+6 loyihasi': '2+6', "Naqd to'lovchi": 'Naqd', 'Kelajak kasblari': 'Kasblar' };
        const prog = SHORT_DIR[it.direction] || it.direction || it.program;
        const chips = `<span style="${CHIP_BLUE}">${esc(type)}</span>${courseChip}${prog ? `<span style="${CHIP_GREY};white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:96px" title="${esc(prog)}">${esc(prog)}</span>` : ''}${ST.CANCEL_STATUSES.includes(it.status) && it.cancelReason ? `<span style="${CHIP_RED}">${esc(it.cancelReason)}</span>` : ''}`;
        const remChip = it.reminderAt && Date.parse(it.reminderAt) > Date.now() - 864e5 ? `<div style="font-size:12px;font-weight:700;color:${Date.parse(it.reminderAt) < Date.now() ? '#B42318;background:#FEE4E2' : '#8A5A00;background:#FEF3C7'};border-radius:8px;padding:3px 8px;align-self:flex-start">🔔 ${esc(remWhen(it.reminderAt))}</div>` : '';
        const laterChip = it.laterStart ? `<div style="font-size:12px;font-weight:700;color:#6D28D9;background:#F5F3FF;border-radius:8px;padding:3px 8px;align-self:flex-start">📅 ${esc(fmtLaterD(it.laterStart))}dan boshlaydi</div>` : '';
        const picked = SEL.has(String(it.id));
        return `<article class="g v2-lcard${picked ? ' picked' : ''}" tabindex="0" draggable="${canStage()}" data-lead="${esc(it.id)}" aria-label="${esc(it.name || 'Lid')}">${canBulk() ? `<button type="button" class="v2-ck${picked ? ' on' : ''}" data-ck aria-label="Belgilash" aria-pressed="${picked}"></button>` : ''}
<div style="display: flex; align-items: center; gap: 8px"><span style="font-weight: 700; font-size: 13.5px; flex: 1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(it.name || '—')}</span>${mgrAvatar(it.managerId)}</div>
<span style="font-size: 12.5px; color: #33415C">${esc(meta)}</span>${laterChip}${remChip}${it.status === 'sinov-darsida' && it.enrollStage ? enrollChip(it) : ''}
<div style="display: flex; align-items: center; gap: 6px; min-width: 0">${chips}<span style="margin-left: auto; display: flex; align-items: center; gap: 4px; font-size: 12px; color: #4A5873; white-space: nowrap">${ICON.clock}${esc(cardTime(it.createdAt))}</span></div></article>`;
    }
    function column(col) {
        if (col.group) {
            const g = col.group, sub = col.sub;
            const seg = p => `<button type="button" data-grp="${g.id}" data-gsub="${sub === p.key ? '' : p.key}" class="${p.cls} ${sub === p.key ? 'on' : ''}" title="${esc(p.title)} — ${p.col.count}" aria-pressed="${sub === p.key}" aria-label="${esc(p.title)}">${p.icon}<i>${p.col.count}</i></button>`;
            // Bitta «yana» tugmasi: qolgani bor birinchi ichki ustundan yuklaydi
            const rest = [...new Map(col.parts.filter(p => !sub || sub === p.key).flatMap(p => p.cols).map(c => [c.id, c])).values()].filter(c => c.count > c.items.length);
            const left = rest.reduce((a, c) => a + c.count - c.items.length, 0);
            const moreBtns = rest.length ? `<button type="button" class="v2-more" data-more="${rest[0].id}">+ yana ${Math.min(rest[0].count - rest[0].items.length, PAGE)} ta <span style="opacity:.7">(${left} qoldi)</span></button>` : '';
            return `<section class="v2-col" data-col="${g.id}" aria-label="${esc(g.label)}">
            <div class="g v2-col-h"><span class="dot" style="background:${colColor(col.parts[0].status)}"></span><b title="${esc(g.label)}">${esc(g.label)}</b><span class="v2-aloqa-seg" role="group" aria-label="${esc(g.label)} filtri">${col.parts.map(seg).join('')}</span><span class="n">${col.count}</span></div>
            <div class="v2-col-list">${col.items.map(card).join('') || '<div class="v2-empty">Lid yo\'q</div>'}</div>${moreBtns}</section>`;
        }
        const more = col.count - col.items.length;
        return `<section class="v2-col" data-col="${esc(col.id)}" aria-label="${esc(col.label)}">
            <div class="g v2-col-h"><span class="dot" style="background:${colColor(col.id)}"></span><b title="${esc(col.label)}">${esc(col.label)}</b><span class="n">${col.count}</span></div>
            <div class="v2-col-list">${col.items.map(card).join('') || '<div class="v2-empty">Lid yo\'q</div>'}</div>
            ${more > 0 ? `<button type="button" class="v2-more" data-more="${col.id}">+ yana ${Math.min(more, PAGE)} ta <span style="opacity:.7">(${more} qoldi)</span></button>` : ''}
        </section>`;
    }
    // 2026-12-07 (Abdulloh): «Urinilmoqda» va «Bog'lanildi» — bitta ustun; boshida «Oldi / Olmadi» tanlovi.
    // Ichkarida statuslar o'zgarmaydi: olmadi = boglanishga-urinilmoqda, oldi = malumot-berildi.
    // Birlashgan ustunlar (2026-12-07, Abdulloh): ichida statuslar o'zgarmaydi, bosh qatorida ikonka-filtr.
    const ICO = {
        ph: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>EXTRA</svg>',
        clock: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
        ok: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7"/></svg>',
        no: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    };
    const GROUPS = [
        { id: 'aloqa', label: 'Urinilmoqda', ask: 'telefonni oldimi?', parts: [
            { key: 'oldi', status: 'malumot-berildi', also: ['boglanildi'], title: 'Telefonni oldi', btn: '📞 Oldi — gaplashdik', icon: ICO.ph.replace('EXTRA', ''), cls: 'ok' },
            { key: 'olmadi', status: 'boglanishga-urinilmoqda', title: 'Telefonni olmadi', btn: 'Olmadi', icon: ICO.ph.replace('EXTRA', '<path d="M3 3l18 18"/>'), cls: 'bad' }] },
        { id: 'tashrif', label: 'Tashrif', ask: 'tashrif', parts: [
            { key: 'kutil', status: 'level-testga-yozildi', also: ['testga-yozildi'], title: 'Tashrifga yozilgan (hali belgilanmagan)', btn: '🕒 Tashrifga yozish (kun va soat)', icon: ICO.clock, cls: 'wait' },
            // Keldi = «Test topshirdi» + «Yo'nalish tanlandi»; Keldi belgilanganda yo'nalish so'raladi
            { key: 'keldi', status: 'yonalish-tanlandi', also: ['test-topshirdi'], title: "Keldi (yo'nalish tanlangan)", btn: "✅ Keldi — yo'nalishini belgilash", icon: ICO.ok, cls: 'ok' },
            { key: 'kelmadi', status: 'kelmadi', also: ['testga-kelmadi'], title: 'Kelmadi', btn: '❌ Kelmadi', icon: ICO.no, cls: 'bad' }] },
        // «To'lov»: qarzdor (to'lov jarayonida, hali to'lamagan) · qisman · to'liq (to'lov yopildi)
        { id: 'tolov', label: "To'lov", ask: "to'lov", parts: [
            { key: 'qarz', status: 'tolov-jarayonida', also: ['tolov-kutilyapti'], pred: it => !(it.paid > 0), cnt: c => c.count - (c.paidCount || 0), title: "Qarzdor (hali to'lamagan)", btn: 'Qarzdor', icon: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5h.01"/></svg>', cls: 'bad' },
            { key: 'qisman', status: 'tolov-jarayonida', pred: it => it.paid > 0, cnt: c => c.paidCount || 0, title: "Qisman to'lov", btn: "Qisman to'lov", icon: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/></svg>', cls: 'wait' },
            { key: 'toliq', status: 'tolov-yopildi', title: "To'liq to'lov", btn: "To'liq to'lov", icon: ICO.ok, cls: 'ok' }] },
        // v4: «Darsga yozildi» — vaqtinchalik o'quvchilar, guruh davomatidan Keldi / Kelmadi / Kutilmoqda
        { id: 'dars', label: 'Darsga yozildi', ask: 'darsga yozildi', parts: [
            // 2026-12-21: «Darsga yozildi» ichida 2+6 bosqichlari (Google Sheets holatlari bilan bir xil); keldi/kelmadi — kartada
            { key: 'dkk', status: 'sinov-darsida', pred: it => (it.enrollStage || 'kk') === 'kk', cnt: c => c.stageCounts?.kk || 0, title: "Ro'yxatdan o'tishi kerak", btn: "🔴 Ro'yx. kerak", icon: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#B91C1C"/></svg>', cls: 'bad' },
            { key: 'dreg', status: 'sinov-darsida', pred: it => it.enrollStage === 'reg', cnt: c => c.stageCounts?.reg || 0, title: "Ro'yxatdan o'tdi", btn: "🟡 Ro'yxatdan o'tdi", icon: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#C08A00"/></svg>', cls: 'wait' },
            { key: 'dtas', status: 'sinov-darsida', pred: it => it.enrollStage === 'tas', cnt: c => c.stageCounts?.tas || 0, title: 'Tasdiqlandi — to\'lov kutilmoqda', btn: '🟠 Tasdiqlandi', icon: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#B45309"/></svg>', cls: 'wait' },
            { key: 'dnaqd', status: 'sinov-darsida', pred: it => it.enrollStage === 'naqd', cnt: c => c.stageCounts?.naqd || 0, title: "Naqd — to'lov kutilmoqda", btn: '💵 Naqd', icon: '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="#27519F"/></svg>', cls: 'wait' }] },
        { id: 'qarorda', label: 'Qarorda', ask: 'qarorda', parts: [
            { key: 'oyl', status: 'qaror-jarayonida', title: "O'ylayotganlar", btn: "🤔 O'ylab ko'ryapti", icon: '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/></svg>', cls: 'wait' },] },
        // 2026-12-21: «Keyin o'qimoqchi» — 15+ kundan keyin boshlamoqchi (sana va sabab bilan)
        { id: 'keyin', label: "Keyin o'qimoqchi", ask: "keyin o'qimoqchi", parts: [
            { key: 'keyin', status: 'keyin-oqimoqchi', title: "Keyin o'qimoqchi", btn: "📅 Keyin o'qimoqchi", icon: '', cls: 'wait' }] },
    ];
    S.sub = S.sub || {};
    const partStatuses = p => [p.status, ...(p.also || [])];
    // Lid kursining voronkasida bor status (masalan PMT'da «Bog'lanildi» o'rniga «Aloqa o'rnatildi»)
    const targetFor = (p, lang) => partStatuses(p).find(st => ST.statusFlow(lang).includes(st)) || p.status;
    const groupOfStatus = st => GROUPS.find(g => g.parts.some(p => partStatuses(p).includes(st)));
    function displayColumns() {
        const cols = S.data?.columns || [];
        const out = []; const used = new Set();
        for (const c of cols) {
            if (used.has(c.id)) continue;
            const g = groupOfStatus(c.id);
            const parts = g ? g.parts.map(p => {
                const cs = partStatuses(p).map(st => cols.find(x => x.id === st)).filter(Boolean);
                if (!cs.length) return null;
                const items = cs.flatMap(x => x.items).filter(it => !p.pred || p.pred(it));
                const count = cs.reduce((a, x) => a + (p.cnt && (x.id === 'tolov-jarayonida' || x.id === 'sinov-darsida') ? p.cnt(x) : x.count), 0);
                return { ...p, cols: cs, col: { id: cs[0].id, items, count } };
            }).filter(Boolean) : [];
            if (!g || parts.length < 2) { out.push(c); continue; }
            parts.forEach(p => p.cols.forEach(x => used.add(x.id)));
            const uniq = new Map(); parts.forEach(p => p.cols.forEach(x => uniq.set(x.id, x)));
            const sub = parts.find(p => p.key === S.sub[g.id]);
            const items = sub ? sub.col.items : [...uniq.values()].flatMap(x => x.items);
            out.push({ id: g.id, label: g.label, group: g, parts, sub: sub?.key || '', items, count: sub ? sub.col.count : [...uniq.values()].reduce((a, x) => a + x.count, 0) });
        }
        return out;
    }
    function boardHtml() {
        if (!S.data) return '<div class="v2-empty">Yuklanmoqda…</div>';
        const hidden = new Set(S.hiddenCols);
        return `<div class="v2-kanban">${displayColumns().filter(c => !hidden.has(c.id)).map(column).join('')}</div>`;
    }

    async function loadBoard() {
        const seq = ++S.loadSeq;
        const t0 = performance.now();
        const extra = { limit: PAGE };
        if (S.f.converted) extra.stage = 'aylandi';
        const data = await api('/api/leads/board?' + query(extra));
        if (seq !== S.loadSeq) return false;
        S.data = data;
        S.lastMs = Math.round(performance.now() - t0);
        window.__v2LeadsMs = S.lastMs;
        return true;
    }
    async function loadMore(colId) {
        const col = S.data.columns.find(c => c.id === colId);
        const extra = { col: colId, offset: col.items.length, limit: PAGE, meta: '0' };
        if (S.f.converted) extra.stage = 'aylandi';
        const r = await api('/api/leads/board?' + query(extra));
        col.items.push(...(r.columns[0]?.items || []));
        col.count = r.columns[0]?.count ?? col.count;
    }
    function findItem(id) {
        for (const c of S.data?.columns || []) { const it = c.items.find(i => i.id === id); if (it) return it; }
        return null;
    }
    async function getReasons() {
        if (!S.reasons) S.reasons = (await api('/api/leads/cancel-reasons')).reasons || [];
        return S.reasons;
    }
    // «Keyin o'qimoqchi»: qachondan (kamida 15 kun keyin) va sabab (variant yoki «Boshqa» + izoh)
    function askLater(it) {
        const minD = new Date(Date.now() + 5 * 3600e3 + (ST.LATER_MIN_DAYS || 7) * 864e5).toISOString().slice(0, 10);
        const R = ST.LATER_REASONS || [];
        return new Promise(resolve => {
            window.openModal(`${esc(it.name || 'Lid')} — keyin o'qimoqchi`,
                `<div class="form-group"><label for="v2LtD">Qachondan boshlamoqchi? (kamida ${ST.LATER_MIN_DAYS || 7} kundan keyin)</label><input type="date" id="v2LtD" class="form-control" min="${minD}" value="${minD}"></div>
                <div class="form-group"><label>Nima uchun keyin?</label><div style="display:flex;flex-direction:column;gap:6px">${[...R, 'Boshqa'].map((r, i) => `<label style="display:flex;gap:8px;align-items:center;font-size:14px;cursor:pointer"><input type="radio" name="v2LtR" value="${esc(r)}"${i === 0 ? '' : ''}> ${esc(r)}</label>`).join('')}</div></div>
                <div class="form-group" id="v2LtOW" style="display:none"><label for="v2LtO">Izoh (boshqa sabab)</label><textarea id="v2LtO" class="form-control" rows="2" placeholder="Sababni yozing"></textarea></div><div id="v2LtErr" style="color:#B42318;font-size:13px"></div>`,
                '<button type="button" class="btn-ghost" id="v2LtNo">Bekor qilish</button><button type="button" class="btn-primary-sm" id="v2LtOk">Saqlash</button>');
            document.querySelectorAll('[name="v2LtR"]').forEach(r => r.onchange = () => { document.getElementById('v2LtOW').style.display = r.value === 'Boshqa' && r.checked ? '' : 'none'; });
            document.getElementById('v2LtNo').onclick = () => { window.closeModal(); resolve(null); };
            document.getElementById('v2LtOk').onclick = () => {
                const d = document.getElementById('v2LtD').value; const r = document.querySelector('[name="v2LtR"]:checked')?.value || '';
                const o = document.getElementById('v2LtO').value.trim(); const err = document.getElementById('v2LtErr');
                if (!d || d < minD) { err.textContent = `Sana kamida ${minD} bo'lishi kerak`; return; }
                if (!r) { err.textContent = 'Sababni tanlang'; return; }
                if (r === 'Boshqa' && !o) { err.textContent = 'Boshqa sababni yozing'; return; }
                window.closeModal(); resolve({ laterDate: d, laterReason: r === 'Boshqa' ? `Boshqa: ${o}` : r });
            };
        });
    }
    async function askReason() {
        const reasons = await getReasons();
        return new Promise(resolve => {
            window.openModal('Bekor qilish sababi',
                `<div class="form-group"><label for="v2Reason">Sabab (majburiy)</label><select id="v2Reason" class="form-control" required><option value="">— tanlang —</option>${reasons.map(r => `<option>${esc(r)}</option>`).join('')}</select></div><p id="v2ReasonErr" role="alert" style="color:#B42318;font-size:13px"></p>`,
                '<button type="button" class="btn-ghost" id="v2ReasonNo">Bekor qilish</button><button type="button" class="btn-primary-sm" id="v2ReasonOk">Saqlash</button>');
            document.getElementById('v2ReasonNo').onclick = () => { window.closeModal(); resolve(null); };
            document.getElementById('v2ReasonOk').onclick = () => {
                const v = document.getElementById('v2Reason').value;
                if (!v) { document.getElementById('v2ReasonErr').textContent = 'Sabab tanlanishi shart'; return; }
                window.closeModal(); resolve(v);
            };
        });
    }
    // Ustundan ustunga (eski CRM bosqichlari). Eski CRM'ning bosqich qoidalari (so'rovnomalar, sinov darsi,
    // to'lov oynalari, muvaffaqiyatsiz/sifatsiz sabablari) — js/app.js applyLeadStatusDrop orqali, aynan eski
    // Kanbandagidek. U bo'lmasa (yoki lid mahalliy keshda topilmasa) — server /status (sabab modal bilan).
    // «Urinilmoqda» ustuniga o'tkazishda: avval telefonni oldimi? Oldi → Bog'lanildi savollari, Olmadi → Urinilmoqda savollari
    function askPart(it, g) {
        return new Promise(resolve => {
            window.openModal(`${esc(it.name || 'Lid')} — ${g.id === 'aloqa' ? 'telefonni oldimi?' : g.label.toLowerCase()}`,
                `<div class="lead-survey"><div class="lead-survey-options lead-survey-options--compact">${g.parts.map(p => `<button type="button" class="lead-reason-option" data-pt="${targetFor(p, it.language)}" style="cursor:pointer;min-height:56px;padding:0 20px;font-size:15px">${esc(p.btn)}</button>`).join('')}</div></div>`,
                '<button type="button" class="btn-danger-sm" id="v2PhNo">Bekor qilish</button>');
            let done = false;
            document.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { done = true; window.closeModal(); resolve(b.dataset.pt); });
            document.getElementById('v2PhNo').onclick = () => { done = true; window.closeModal(); resolve(null); };
            setTimeout(() => { const o = document.getElementById('modalOverlay'); const watch = setInterval(() => { if (done) return clearInterval(watch); if (!o || o.style.display === 'none') { clearInterval(watch); resolve(null); } }, 300); }, 300);
        });
    }
    async function moveToStatus(id, toStatus) {
        const it = findItem(id);
        if (!it) return;
        const lang = it.language;
        const from = colOf(it);
        // v4: «Darsga yozildi» va «Faollashtirish · to'lov» — o'z oynalari (vaqtinchalik o'quvchi)
        if ((toStatus === 'sinov-darsida' || toStatus === 'tolov-jarayonida') && window.MavrEnroll) {
            let full = window.getLeadById?.(lang, id);
            if (!full) { try { full = (await api(`/api/leads/item/${encodeURIComponent(id)}`))?.lead; } catch { /* */ } }
            if (!full) { window.showMiniToast?.("Lid ma'lumoti yuklanmadi — sahifani yangilang"); return; }
            const done = async () => { await refresh(); };
            return toStatus === 'sinov-darsida' ? window.MavrEnroll.open(full, done) : window.MavrEnroll.activate(full, done);
        }
        if (toStatus === 'keyin-oqimoqchi') {
            const v = await askLater(it); if (!v) return;
            try { await api(`/api/leads/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status: toStatus, ...v }) }); window.showMiniToast?.("Bosqich: Keyin o'qimoqchi"); }
            catch (e) { window.showMiniToast?.(e.message || 'Saqlanmadi'); }
            return refresh();
        }
        if (from === toStatus) return;
        if (toStatus === ST.OTHER_COLUMN) { window.showMiniToast?.("«Boshqa» ustuniga ko'chirib bo'lmaydi — bosqichni tanlang"); return; }
        if (!ST.statusFlow(lang).includes(toStatus)) { window.showMiniToast?.(`«${ST.STATUS_LABELS[toStatus] || toStatus}» — ${courseLabel(lang)} voronkasida yo'q`); return; }
        const after = async () => { await window.waitForLeadPersistence?.(id); await refresh(); };
        try {
            if (typeof window.applyLeadStatusDrop === 'function') {
                if (typeof window.whenLeadsReady === 'function' && !window.leadsAreReady?.()) {
                    // Birinchi sudrash: lidlar keshi hali yuklanmoqda — kartada belgi (bir necha soniya bo'sh turmasin)
                    const cardEl = document.querySelector(`.v2-lcard[data-lead="${CSS.escape(String(id))}"]`);
                    cardEl?.insertAdjacentHTML('beforeend', '<div data-v2busy role="status" style="font-size: 12px; font-weight: 600; color: #27519F; display: flex; align-items: center; gap: 6px"><span class="v2-busy-sp" style="width: 12px; height: 12px; border-radius: 50%; border: 2px solid rgba(39,81,159,0.25); border-top-color: #27519F; animation: v2bootSp .8s linear infinite"></span>Yuklanmoqda…</div>');
                    cardEl?.setAttribute('aria-busy', 'true');
                    try { await window.whenLeadsReady(); }
                    finally { cardEl?.querySelector('[data-v2busy]')?.remove(); cardEl?.removeAttribute('aria-busy'); }
                }
                const local = window.getLeadById?.(lang, id);
                if (local) {
                    const fromLegacy = typeof window.normalizeLeadStatus === 'function' ? window.normalizeLeadStatus(local.status, lang) : from;
                    window.__v2AfterModal = after;
                    // Karta optimistik ko'chirilmaydi: oyna bekor qilinsa doska o'zgarmaydi, saqlansa — yangilanadi
                    window.applyLeadStatusDrop(lang, id, fromLegacy === toStatus ? from : fromLegacy, toStatus, {
                        onMoved: () => { window.__v2AfterModal = null; window.showMiniToast?.(`Bosqich: ${ST.STATUS_LABELS[toStatus]}`); after(); },
                    });
                    return;
                }
            }
            let reason;
            if (toStatus === 'muvaffaqiyatsiz-sotuv') { reason = await askReason(); if (!reason) return; }
            await api(`/api/leads/${encodeURIComponent(id)}/status`, { method: 'POST', body: JSON.stringify({ status: toStatus, reason, updatedAt: it.updatedAt }) });
            window.showMiniToast?.(`Bosqich: ${ST.STATUS_LABELS[toStatus]}`);
            await refresh();
        } catch (e) { window.showMiniToast?.(e.message || 'Saqlanmadi'); await refresh(); }
    }

    // ── Lid kartasi (kanvas D-S2): o'ng tomonda panel — aloqa tugmalari, bosqich, ma'lumot, tarix, izoh ──
    // Kanvas D-S2: 5 qadam (Yangi · Bog'lanildi · Qaror · To'lov · Yopildi) — faqat ko'rsatkich, bosqich statusdan olinadi
    const DRAWER_STEPS = ['yangi', 'boglanildi', 'qaror', 'tolov', 'yopildi'];
    const STEP_LABEL = { yangi: 'Yangi', boglanildi: "Bog'lanildi", qaror: 'Qaror', tolov: "To'lov", yopildi: 'Yopildi' };
    const STEP_OF_STATUS = {
        'yangi-lidlar': 0, 'boglanishga-urinilmoqda': 1, boglanildi: 1, 'malumot-berildi': 1,
        'level-testga-yozildi': 2, 'testga-yozildi': 2, 'test-topshirdi': 2, kelmadi: 2, 'testga-kelmadi': 2, 'yonalish-tanlandi': 2, 'sinov-darsida': 2, 'qaror-jarayonida': 2,
        'tolov-jarayonida': 3, 'tolov-kutilyapti': 3, 'tolov-yopildi': 4,
    };
    const stepIdx = it => (it.stage === 'aylandi' ? 4 : ST.CANCEL_STATUSES.includes(it.status) ? -1 : (STEP_OF_STATUS[it.status] ?? 0));
    function fullManagerName(id) {
        const e = (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : []).find(x => String(x.id) === String(id));
        return e?.name || '—';
    }
    function dateLong(v) {
        const d = v ? new Date(v) : null; if (!d || isNaN(d)) return '—';
        const M = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
        const t = window.tkDate ? window.tkDate(d) : d;
        return `${t.getDate()}-${M[t.getMonth()]}`;
    }
    function whenShort(v) {
        const d = v ? new Date(v) : null; if (!d || isNaN(d)) return '';
        const t = window.tkDate ? window.tkDate(d) : d;
        const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
        const lbl = dayLabel(v);
        return lbl === 'bugun' ? `bugun ${hm}` : lbl === '1 kun' ? `kecha ${hm}` : dateLong(v).replace(/(\d+)-(\w{3})\w*/, '$1-$2');
    }
    // «Bugun 18:00» / «24-dekabr 10:00» (Toshkent vaqti)
    function remWhen(v) {
        const d = new Date(v); if (isNaN(d)) return '';
        const p = x => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tashkent', dateStyle: 'short' }).format(x);
        const hm = d.toLocaleTimeString('sv-SE', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' });
        const day = p(d); const diff = Math.round((Date.parse(day) - Date.parse(p(new Date()))) / 864e5);
        return `${diff === 0 ? 'bugun' : diff === 1 ? 'ertaga' : diff === -1 ? 'kecha' : dateLong(v)} ${hm}`;
    }
    // Eslatma oynasi — Jamoa'dagi (leadflow.js reminderSheet) bilan bir xil: tez tanlash, kun, vaqt, izoh
    function reminderDialog(it, onSave) {
        const at = (h, add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); d.setHours(h, 0, 0, 0); return d; };
        const quick = [['1 soatdan keyin', () => new Date(Date.now() + 3600e3)], ['Bugun 18:00', () => at(18)], ['Ertaga 10:00', () => at(10, 1)], ['Dushanba 10:00', () => at(10, ((8 - new Date().getDay()) % 7) || 7)]]
            .filter(([, f]) => f() > new Date());
        const loc = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString(); return [z.slice(0, 10), z.slice(11, 16)]; };
        const [d0, t0] = loc(at(10, 1));
        const INP = 'height:44px;width:100%;box-sizing:border-box;border-radius:12px;border:1px solid rgba(22,35,59,.16);background:#fff;padding:0 12px;font:600 14px inherit;font-family:inherit;color:#16233B';
        const bg = document.createElement('div');
        bg.style.cssText = 'position:fixed;inset:0;z-index:1300;background:rgba(22,35,59,.36);display:flex;align-items:center;justify-content:center;padding:16px';
        bg.innerHTML = `<form role="dialog" aria-modal="true" aria-label="Eslatma qo'yish" style="width:440px;max-width:100%;box-sizing:border-box;background:#fff;border-radius:24px;padding:22px;display:grid;gap:14px;color:#16233B;box-shadow:0 24px 60px rgba(22,35,59,.3)">
            <div><b style="font-size:19px">Eslatma qo'yish</b><div style="font-size:13.5px;color:#4A5873;margin-top:3px">${esc([it.name, fmtPhone(it.phone)].filter(Boolean).join(' · '))}</div></div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">${quick.map(([q], i) => `<button type="button" data-q="${i}" style="height:36px;padding:0 13px;border-radius:11px;border:1px solid #C7D3EA;background:#F6F9FE;color:#16233B;font-weight:600;font-size:13px;font-family:inherit;cursor:pointer">${q}</button>`).join('')}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;color:#4A5873">Kun<input type="date" data-rd value="${d0}" style="${INP}"></label><label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;color:#4A5873">Vaqt<input type="time" data-rt value="${t0}" style="${INP}"></label></div>
            <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;color:#4A5873">Izoh (ixtiyoriy)<input data-rn maxlength="300" placeholder="Masalan: darsga kelishini aniqlash" style="${INP}"></label>
            <div style="font-size:12.5px;color:#4A5873;line-height:1.45">Vaqti kelganda lidning menejeriga botdan xabar keladi. Yangi eslatma oldingisini almashtiradi.</div>
            <div data-e role="alert" style="color:#B42318;font-size:13px;font-weight:600"></div>
            <div style="display:flex;gap:8px"><button type="button" data-c style="flex:1;height:46px;border-radius:13px;border:1px solid #C7D3EA;background:#fff;color:#16233B;font-weight:700;font-size:14px;font-family:inherit;cursor:pointer">Bekor qilish</button><button type="submit" data-ok style="flex:1.5;height:46px;border-radius:13px;border:0;background:#27519F;color:#fff;font-weight:700;font-size:14px;font-family:inherit;cursor:pointer">Eslatmani saqlash</button></div></form>`;
        const q = s => bg.querySelector(s);
        const close = () => { bg.remove(); document.removeEventListener('keydown', key, true); };
        const key = e => { if (e.key === 'Escape') { e.stopImmediatePropagation(); close(); } };
        const mark = i => bg.querySelectorAll('[data-q]').forEach(b => { const on = b.dataset.q === String(i); b.style.background = on ? '#16233B' : '#F6F9FE'; b.style.color = on ? '#fff' : '#16233B'; });
        mark(quick.findIndex(x => x[0] === 'Ertaga 10:00'));
        bg.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => { const [d, t] = loc(quick[Number(b.dataset.q)][1]()); q('[data-rd]').value = d; q('[data-rt]').value = t; mark(b.dataset.q); }; });
        q('[data-rd]').oninput = q('[data-rt]').oninput = () => mark(-1);
        q('[data-c]').onclick = close; bg.onmousedown = e => { if (e.target === bg) close(); };
        q('form').onsubmit = async e => {
            e.preventDefault();
            const when = new Date(`${q('[data-rd]').value}T${q('[data-rt]').value}`);
            if (isNaN(when)) { q('[data-e]').textContent = 'Kun va vaqtni tanlang'; return; }
            if (when <= new Date()) { q('[data-e]').textContent = "Bu vaqt o'tib ketgan — keyinroq vaqt tanlang"; return; }
            q('[data-ok]').disabled = true; q('[data-e]').textContent = '';
            try { await onSave(when, q('[data-rn]').value.trim()); close(); }
            catch (err) { q('[data-e]').textContent = err.message || 'Saqlanmadi'; q('[data-ok]').disabled = false; }
        };
        document.addEventListener('keydown', key, true);
        document.body.appendChild(bg);
    }
    function nextStep(lead) {
        const now = Date.now();
        const r = (lead?.comments || []).filter(c => c?.type === 'follow-up-reminder' && c.reminderAt && Date.parse(c.reminderAt) >= now - 36e5)
            .sort((a, b) => Date.parse(a.reminderAt) - Date.parse(b.reminderAt))[0];
        if (!r) return '—';
        const t = window.tkDate ? window.tkDate(new Date(r.reminderAt)) : new Date(r.reminderAt);
        const hm = `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`;
        const lbl = dayLabel(r.reminderAt);
        return `${lbl === 'bugun' ? 'Bugun' : dateLong(r.reminderAt)} ${hm} — qayta qo'ng'iroq`;
    }
    // 2026-12-07 (Abdulloh): izohlar — kartaning asosiy qismi. Hammasi, eskisidan yangisiga (chat kabi), to'liq matn.
    function timelineHtml(lead, it) {
        const list = (lead?.comments || []).slice().sort((a, b) => String(a.createdAt || '').localeCompare(String(b.createdAt || ''))).slice(-200);
        if (!list.length) return `<div class="v2-tl-empty">${esc(it.lastComment || "Hali izoh yo'q — pastdan birinchi izohni yozing")}</div>`;
        let lastDay = '';
        return list.map(c => {
            const t = String(c.type || 'manual');
            const text = String(c.text || '').trim();
            const day = String(c.createdAt || '').slice(0, 10);
            const sep = day && day !== lastDay ? `<div class="v2-tl-day">${esc(dateLong(c.createdAt))}</div>` : '';
            lastDay = day || lastDay;
            const time = c.createdAt ? new Date(c.createdAt).toLocaleTimeString('uz-UZ', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tashkent' }) : '';
            const who = String(c.author || '').split(' ')[0];
            const manual = t === 'manual' || t === 'comment';
            if (t === 'follow-up-reminder' && c.reminderAt) {
                const past = Date.parse(c.reminderAt) < Date.now(); const note = text.split('\n').slice(1).join(' ').trim();
                return `${sep}<div style="border-radius:13px;padding:9px 12px;background:${past ? 'rgba(22,35,59,.05)' : '#FEF3C7'};color:${past ? '#4A5873' : '#7C4A03'};font-size:13px;line-height:1.4"><b>🔔 Eslatma: ${esc(remWhen(c.reminderAt))}</b>${note ? `<div>${esc(note)}</div>` : ''}<div style="font-size:11px;opacity:.75;margin-top:2px">${esc([who, time].filter(Boolean).join(' · '))}</div></div>`;
            }
            if (manual) return `${sep}<div class="v2-tl-msg"><div class="b">${esc(text || '—')}</div><div class="m">${esc([who, time].filter(Boolean).join(' · '))}</div></div>`;
            // Tizim yozuvlari (bosqich, anketa, test, qo'ng'iroq) — ixcham, kulrang; ko'p qatorli bo'lsa ochiladi
            const lines = text.split('\n').filter(Boolean);
            if (lines.length > 1) return sep; // anketa javoblari — «Ma'lumot» tabida
            const head = lines[0] || '—'; const more = lines.slice(1);
            return `${sep}<div class="v2-tl-sys">${more.length ? `<details><summary>${esc(head)}</summary><div class="det">${more.map(l => `<div>${esc(l)}</div>`).join('')}</div></details>` : `<span>${esc(head)}</span>`}<i>${esc([who, time].filter(Boolean).join(' · '))}</i></div>`;
        }).join('');
    }
    // «Ma'lumot» tabi: lid haqidagi hamma ma'lumot (asosiy + anketa javoblari) bir joyda
    function infoHtml(lead, it) {
        const L = lead || {};
        const v = x => { const t = x == null ? '' : String(x).trim(); return t && t !== '—' ? t : ''; };
        const money = n => n ? String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm" : '';
        const pi = L.pmtInfo || {}, cs = L.connectedSurvey || {}, es = L.englishSurvey || {}, pt = L.pmtTest || {}, ed = L.englishDirection || {}, ps = L.paymentSurvey || {}, ds = L.decisionSurvey || {};
        const sec = (title, rows) => { const r = rows.filter(([, x]) => v(x)); return r.length ? `<section class="v2-inf"><h3>${esc(title)}</h3>${r.map(([l, x]) => `<div class="row"><span>${esc(l)}</span><b>${esc(v(x))}</b></div>`).join('')}</section>` : ''; };
        // Target/sayt arizasi izohi («Manba: … · Profildagi raqam: … · Instagram username: …») — kalit: qiymat
        const note = {};
        (L.comments || []).filter(c => c.type === 'note').forEach(c => String(c.text || '').split(' · ').forEach(part => { const i = part.indexOf(':'); if (i > 0) note[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }));
        // institutionType 'none' — maktabda o'qimaydi (ishlaydi / maktabni bitirgan)
        const school = pi.institutionType === 'none' ? `Maktabda o'qimaydi · ${pi.school || ''}` : pi.institutionType ? pi.school : (pi.school && /^\d+$/.test(pi.school) ? pi.school + '-maktab' : pi.school);
        const html = [
            sec('Aloqa', [['Telefon', fmtPhone(it.phone || L.phone)], ['2-raqam', fmtPhone(L.phone2 || L.parentPhone || '')], ['Profildagi raqam (target)', note['Profildagi raqam']], ['Instagram', note['Instagram username']], ['Menejer', fullManagerName(it.managerId)]]),
            sec("Arizadagi ma'lumot", Object.entries(note).filter(([k]) => !['Profildagi raqam', 'Instagram username'].includes(k))),
            sec('Kelib chiqishi', [['Kelgan sana', dateLong(it.createdAt)], ['Manba', it.source || L.source], ['Lid turi', TYPE_LABEL[it.leadType] || 'Organik'], ['Kurs', courseLabel(it.language)]]),
            sec("O'qish joyi", [['Hudud', pi.region], ['Maktab / muassasa', school], [pi.institutionType ? 'Kursi' : 'Sinfi', [pi.grade, pi.className].filter(Boolean).join(' ')], ['Ta\'lim tili', pi.classLang], ['Smena', pi.shift]]),
            sec("O'quvchi", [['Yoshi', cs.age], ['Jinsi', cs.genderLabel || es.gender], ['Til darajasi', cs.languageLevelLabel || es.englishLevel], ['Arizani kim qoldirgan', cs.applicantLabel], ['Yashaydi', cs.residenceLabel || es.address], ["O'rganish maqsadi", cs.learningGoalLabel], ['Oldin kursda', [es.courseBefore, es.courseWhereOther || es.courseWhere].filter(Boolean).join(' — ')]]),
            sec('Tashrif va yo\'nalish', [['Tashrif vaqti', [pt.testDate ? dateLong(pt.testDate) : '', pt.testTime].filter(Boolean).join(' · ')], ["Yo'nalish", ed.direction], ["Ro'yxatdan o'tish sanasi", ed.registrationDate || L.twoSixRegisteredAt], ['Sertifikat', L.twoSixCert?.number || L.twoSixCert?.id || '']]),
            sec('Qaror va to\'lov', [["O'ylash sababi", ds.reasonLabel || ds.reason || ds.reasonOther], ["To'langan", money(ps.paidAmount)], ['Qarz', money(ps.debtAmount)], ["Keyingi to'lov", ps.nextPaymentDate]]),
        ].join('');
        return html || '<div class="v2-tl-empty">Hali ma\'lumot kiritilmagan</div>';
    }
    let drawerTitle = null;
    function closeDrawer() {
        if (drawerTitle && document.getElementById('v2LeadDrawer')) { shell()?.setTitle(...drawerTitle); }
        drawerTitle = null;
        document.getElementById('v2LeadDrawer')?.remove();
        document.getElementById('v2LeadDrawerBg')?.remove();
        document.removeEventListener('keydown', drawerKey, true);
    }
    function drawerKey(e) { if (e.key === 'Escape') { e.stopPropagation(); closeDrawer(); } }
    let DTAB = 'notes';
    function drawerHtml(it, lead) {
        const converted = it.stage === 'aylandi';
        const curIdx = stepIdx(it);
        const type = TYPE_LABEL[it.leadType] || 'Organik';
        const sub = [it.school, it.program, type].filter(Boolean).join(' · ');
        const phone = fmtPhone(it.phone);
        const digits = String(it.phone || '').replace(/\D/g, '');
        const btnA = 'height: 44px; border-radius: 13px; border: 0; font-weight: 700; font-size: 13.5px; display: flex; align-items: center; justify-content: center; gap: 7px; text-decoration: none';
        const steps = DRAWER_STEPS.map((id, i) => {
            const on = i <= curIdx;
            const cur = i === curIdx;
            const can = false; // bosqich — pastdagi «Bosqich» ro'yxatidan (eski CRM bosqichlari)
            return `<button type="button" ${can ? `data-dstep="${id}"` : 'disabled'} style="flex: 1; display: grid; gap: 6px; border: 0; background: none; padding: 0; text-align: left; font: inherit; cursor: ${can ? 'pointer' : 'default'}"><div style="height: 6px; border-radius: 3px; background: ${on ? '#27519F' : 'rgba(39,81,159,0.15)'}"></div><span style="font-size: 11.5px; font-weight: ${cur ? 700 : 500}; color: ${on ? '#16233B' : '#4A5873'}">${esc(STEP_LABEL[id])}</span></button>`;
        }).join('');
        const box = (l, v) => `<div style="padding: 10px 12px; border-radius: 13px; background: rgba(22,35,59,0.04); min-width: 0"><div style="color: #4A5873; font-size: 11.5px">${esc(l)}</div><div style="font-weight: 600; margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">${esc(v)}</div></div>`;
        const ini = shell()?.initials ? shell().initials(it.name) : String(it.name || '?').slice(0, 2).toUpperCase();
        const extra = [
            ST.CANCEL_STATUSES.includes(it.status) ? `<span style="color: #B42318; font-weight: 700">${esc(ST.STATUS_LABELS[it.status])}: ${esc(it.cancelReason || '—')}</span>` : '',
            canStage() && !ST.CANCEL_STATUSES.includes(it.status) ? '<button type="button" data-dcancel style="border: 0; background: none; color: #B42318; font-weight: 600; font-size: 13px; padding: 0; cursor: pointer">Bekor qilish</button>' : '',
            canDelete() && !converted ? '<button type="button" data-ddel style="border: 0; background: none; color: #4A5873; font-weight: 600; font-size: 13px; padding: 0; cursor: pointer">O\'chirish</button>' : '',
        ].filter(Boolean).join('<span style="color: #C0C8D6">·</span>');
        const tel = digits ? (digits.length === 9 ? '998' + digits : digits) : '';
        const iconBtn = (attrs, icn, label, primary) => `<${attrs.startsWith('href') ? 'a' : 'button type="button"'} ${attrs} class="v2-dr-ib${primary ? ' p' : ''}" title="${label}" aria-label="${label}">${ico(icn, 17, primary ? '#FFFFFF' : '#1D3E7D')}</${attrs.startsWith('href') ? 'a' : 'button'}>`;
        const meta = [phone, fullManagerName(it.managerId), dateLong(it.createdAt)].filter(x => x && x !== '—');
        const next = lead ? nextStep(lead) : '';
        return `<div class="v2-dr-head"><span class="v2-dr-av">${esc(ini)}</span><div style="flex: 1; min-width: 0"><h2 class="h">${esc(it.name || 'Lid')}</h2><div class="sub">${esc(sub || courseLabel(it.language))}</div></div>
  ${tel ? iconBtn(`href="tel:+${tel}"`, 'phone', "Qo'ng'iroq", true) + iconBtn(`href="https://t.me/+${tel}" target="_blank" rel="noopener"`, 'tg', 'Telegram') : ''}${iconBtn('data-dsms', 'sms', 'SMS')}${canStage() && lead && !converted ? iconBtn('data-drem', 'bell', "Eslatma qo'yish") : ''}
  <button type="button" data-dclose class="v2-dr-ib" aria-label="Yopish" title="Yopish">${ico('x', 17)}</button></div>
<div class="v2-dr-boxes">${[['Telefon', phone || '—'], ['Menejer', fullManagerName(it.managerId)], ['Tashrif', lead?.pmtTest?.testDate ? [dateLong(lead.pmtTest.testDate), lead.pmtTest.testTime].filter(Boolean).join(' · ') : '—']].map(([l, x]) => `<div><span>${esc(l)}</span><b>${esc(x)}</b></div>`).join('')}</div>
${canStage() && lead && !lead.enroll?.studentId && !lead.activeStudentId ? `<div class="v2-dr-stage" style="margin-bottom:6px"><select data-dlang aria-label="Yo'nalish">${[['english', 'Ingliz tili'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['pmt', 'PMT']].map(([k, t]) => `<option value="${k}" ${k === it.language ? 'selected' : ''}>Yo'nalish: ${t}</option>`).join('')}</select></div>` : ''}${canStage() ? `<div class="v2-dr-stage"><select data-dstatus aria-label="Bosqich">${ST.pickFlow(it.language).map(sid => `<option value="${sid}" ${sid === colOf(it) ? 'selected' : ''}>${esc(ST.pickLabel(sid))}</option>`).join('')}${!ST.pickFlow(it.language).includes(colOf(it)) ? `<option value="" selected disabled>Boshqa: ${esc(it.status || '—')}</option>` : ''}</select>${next && next !== '—' ? `<span class="nx" title="Keyingi qadam">→ ${esc(next)}</span>` : ''}</div>` : `<div class="v2-dr-stage"><b>${esc(ST.STATUS_LABELS[it.status] || it.status || '—')}</b></div>`}
<div class="v2-dr-tabs" role="tablist"><button type="button" role="tab" data-dtab="notes" aria-selected="${DTAB !== 'info'}" class="${DTAB !== 'info' ? 'on' : ''}">Izohlar · ${(lead?.comments || []).filter(c => ['manual', 'comment'].includes(String(c.type || 'manual'))).length}</button><button type="button" role="tab" data-dtab="info" aria-selected="${DTAB === 'info'}" class="${DTAB === 'info' ? 'on' : ''}">Ma'lumot</button></div>
${DTAB === 'info' ? `<div class="v2-dr-tl v2-dr-info">${lead ? infoHtml(lead, it) : '<div class="v2-tl-empty">Yuklanmoqda…</div>'}</div>` : `<div data-dtl class="v2-dr-tl">${lead ? timelineHtml(lead, it) : '<div class="v2-tl-empty">Yuklanmoqda…</div>'}</div>`}
${canStage() ? `<label class="v2-dr-input"><input data-dcomment placeholder="Izoh yozing va Enter bosing…" aria-label="Izoh" maxlength="1000"></label>` : ''}
${window.MavrEnroll && lead ? window.MavrEnroll.block(lead) : ''}<div class="v2-dr-foot">${extra ? `<div class="ex">${extra}</div>` : '<span></span>'}${!converted && !lead?.enroll?.studentId && shell()?.can('leads.convert') ? `<button type="button" data-dconvert class="cv">${ico('cap', 16, '#FFFFFF')}Darsga yozish</button>` : converted ? `<b style="color: #15803D">${esc(ST.LABELS.aylandi)}</b>` : ''}</div>`;
    }
    function openLead(id) {
        const it = findItem(id);
        if (!it) return;
        DTAB = 'notes';
        closeDrawer();
        document.body.insertAdjacentHTML('beforeend', `<div id="v2LeadDrawerBg" style="position: fixed; inset: 0; background: rgba(22,35,59,0.28); z-index: 900"></div><aside id="v2LeadDrawer" class="g v2-drawer open" role="dialog" aria-modal="true" aria-label="Lid kartasi" style="position: fixed; right: 18px; top: 18px; bottom: 18px; width: 505px; max-width: calc(100vw - 36px); box-sizing: border-box; border-radius: 26px; padding: 18px 18px 16px; display: flex; flex-direction: column; gap: 10px; background: rgba(255,255,255,0.94); z-index: 901; overflow: hidden"></aside>`);
        const el = document.getElementById('v2LeadDrawer');
        // Kanvas D-S2: karta ochiq turganda sarlavha «Sotuv bo'limi · Lid kartasi»; yopilganda avvalgisi qaytadi
        if (S.view === 'board' && !S.toifa) { drawerTitle = ['Lidlar', canStage() ? "Voronka · bosqichlar orasida sudrab o'tkazish · kartada oxirgi izoh" : "Lidlar — faqat ko'rish"]; shell()?.setTitle("Sotuv bo'limi", 'Lid kartasi — barcha amallar bir joyda'); }
        document.getElementById('v2LeadDrawerBg').onclick = closeDrawer;
        document.addEventListener('keydown', drawerKey, true);
        let lead = null;
        const paintDrawer = () => { el.innerHTML = drawerHtml(it, lead); const tl = el.querySelector('[data-dtl]'); if (tl) tl.scrollTop = tl.scrollHeight; if (lead && window.MavrEnroll) window.MavrEnroll.mount(el, lead, () => { closeDrawer(); refresh(); }); };
        paintDrawer();
        el.querySelector('[data-dclose]')?.focus({ preventScroll: true });
        // To'liq lid (izohlar tarixi) — bitta so'rov; mahalliy keshda bo'lsa darhol
        const local = typeof window.getLeadById === 'function' ? window.getLeadById(it.language, it.id) : null;
        if (local) { lead = local; paintDrawer(); }
        else api(`/api/leads/item/${encodeURIComponent(id)}`).then(r => { if (r?.lead && el.isConnected) { lead = r.lead; paintDrawer(); } }).catch(() => { /* karta qisqa ma'lumot bilan qoladi */ });
        el.addEventListener('click', async e => {
            const t = e.target.closest('button,a'); if (!t || t.disabled) return;
            if (t.matches('[data-dclose]')) return closeDrawer();
            if (t.matches('[data-dtab]')) { DTAB = t.dataset.dtab; return paintDrawer(); }
            if (t.matches('[data-dcancel]')) { closeDrawer(); return moveToStatus(id, 'muvaffaqiyatsiz-sotuv'); }
            if (t.matches('[data-drem]')) return reminderDialog(it, async (when, note) => {
                if (typeof window.whenLeadsReady === 'function') await window.whenLeadsReady();
                const author = window.getCurrentUser?.()?.name || 'Admin';
                const text = `Bog'lanish uchun eslatma: ${remWhen(when)}${note ? '\n' + note : ''}`;
                const saved = window.updateLeadInStorage?.(it.language, it.id, l => ({ ...l, comments: [...(l.comments || []), { ...window.createLeadComment({ text, author, type: 'follow-up-reminder' }), reminderAt: when.toISOString() }] }));
                if (!saved) throw new Error('Lid topilmadi');
                await window.waitForLeadPersistence?.(it.id);
                lead = window.getLeadById?.(it.language, it.id) || lead;
                if (lead?.updatedAt) it.updatedAt = lead.updatedAt;
                it.reminderAt = when.toISOString();
                if (el.isConnected) paintDrawer();
                window.showMiniToast?.(`Eslatma qo'yildi: ${remWhen(when)}`);
            });
            if (t.matches('[data-dsms]')) {
                if (typeof window.openLeadSmsTemplateModal === 'function' && window.getLeadById?.(it.language, it.id)) { closeDrawer(); return window.openLeadSmsTemplateModal(it.language, it.id); }
                const d = String(it.phone || '').replace(/\D/g, ''); if (d) location.href = `sms:+${d.length === 9 ? '998' + d : d}`; return;
            }
            if (t.matches('[data-dconvert]')) {
                closeDrawer();
                if (window.MavrEnroll) return moveToStatus(id, 'sinov-darsida');
                if (typeof window.whenLeadsReady === 'function') await window.whenLeadsReady();
                window.__v2AfterModal = () => refresh();
                return window.openCanonicalPromotionModal(it.language, it.id);
            }
            if (t.matches('[data-ddel]')) {
                if (!confirm(`«${it.name}» lidini o'chirasizmi? (arxivdan tiklash mumkin)`)) return;
                try { await api(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' }); closeDrawer(); window.showMiniToast?.("Lid o'chirildi"); refresh(); }
                catch (err) { window.showMiniToast?.(err.message); }
            }
        });
        el.addEventListener('change', async e => {
            const ls = e.target.closest?.('[data-dlang]');
            if (ls && lead && ls.value !== it.language) {
                const nl = ls.value; ls.disabled = true;
                try { await api(`/api/leads/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ language: nl, lead: { ...lead, language: nl } }) }); closeDrawer(); window.showMiniToast?.("Yo'nalish o'zgartirildi"); refresh(); }
                catch (err) { window.showMiniToast?.(err.message || 'Saqlanmadi'); ls.disabled = false; ls.value = it.language; }
                return;
            }
            const sel = e.target.closest?.('[data-dstatus]');
            if (sel && sel.value) { closeDrawer(); moveToStatus(id, sel.value); }
        });
        el.addEventListener('keydown', async e => {
            const inp = e.target.closest?.('[data-dcomment]');
            if (!inp || e.key !== 'Enter' || !inp.value.trim()) return;
            e.preventDefault();
            const text = inp.value.trim().slice(0, 1000);
            inp.disabled = true;
            try {
                if (typeof window.whenLeadsReady === 'function') await window.whenLeadsReady();
                const author = window.getCurrentUser?.()?.name || 'Admin';
                const saved = window.updateLeadInStorage?.(it.language, it.id, l => ({ ...l, comments: [...(l.comments || []), window.createLeadComment({ text, author, type: 'manual' })] }));
                if (!saved) throw new Error('Lid topilmadi');
                await window.waitForLeadPersistence?.(it.id);
                lead = window.getLeadById?.(it.language, it.id) || lead;
                if (lead?.updatedAt) it.updatedAt = lead.updatedAt;
                it.lastComment = text;
                if (el.isConnected) { paintDrawer(); el.querySelector('[data-dcomment]')?.focus({ preventScroll: true }); }
                window.showMiniToast?.("Izoh qo'shildi");
            } catch (err) { inp.disabled = false; window.showMiniToast?.(err.message || 'Saqlanmadi'); }
        });
    }

    function openFilter() {
        const draft = JSON.parse(JSON.stringify(S.f));
        const chip = (group, val, label) => `<button type="button" class="v2-chip ${draft[group].includes(val) ? 'on' : ''}" data-fg="${group}" data-fv="${esc(val)}">${esc(label)}</button>`;
        const iso = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
        const today = new Date();
        const week = new Date(today); week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        const month = new Date(today.getFullYear(), today.getMonth(), 1);
        const ranges = [['Bugun', iso(today)], ['Shu hafta', iso(week)], ['Shu oy', iso(month)]];
        const close = () => { document.getElementById('v2Filter')?.remove(); document.getElementById('v2FilterBg')?.remove(); };
        const render = async () => {
            const reasons = await getReasons().catch(() => []);
            const ms = managers();
            const root = document.getElementById('v2Filter');
            root.innerHTML = `
                <h4 style="margin-top:0">Menejer</h4><div class="v2-chips"><button type="button" class="v2-chip ${draft.manager.length ? '' : 'on'}" data-fall="manager">Hammasi</button>${ms.map(m => chip('manager', String(m.id), m.name.split(' ')[0])).join('')}${chip('manager', '-', 'Biriktirilmagan')}</div>
                <h4>Manba</h4><div class="v2-chips">${(S.data?.sources || []).map(s => chip('source', s, s)).join('') || '<span class="v2-empty">—</span>'}</div>
                <h4>Lid turi</h4><div class="v2-chips">${[['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo'], ['sorovnoma', "So'rovnoma"]].map(([v, l]) => chip('type', v, l)).join('')}</div>
                <h4>Bekor sababi</h4><div class="v2-chips">${reasons.map(r => chip('reason', r, r)).join('')}</div>
                <h4>Holat</h4><div class="v2-chips"><button type="button" class="v2-chip ${draft.converted ? 'on' : ''}" data-fconv>${esc(ST.LABELS.aylandi)}</button></div>
                <h4>Sana</h4><div class="v2-chips">${ranges.map(([l, v]) => `<button type="button" class="v2-chip ${draft.from === v && !draft.to ? 'on' : ''}" data-frange="${v}">${l}</button>`).join('')}<button type="button" class="v2-chip ${draft.to || (draft.from && !ranges.some(r => r[1] === draft.from)) ? 'on' : ''}" data-fcustom>Oraliq…</button></div>
                <div data-fdates style="display:${draft.to || (draft.from && !ranges.some(r => r[1] === draft.from)) || S.fDates ? 'flex' : 'none'};gap:8px;margin-top:8px"><input type="date" class="g v2-input" style="min-width:0;flex:1;height:40px" data-fdate="from" value="${esc(draft.from)}" aria-label="Dan"><input type="date" class="g v2-input" style="min-width:0;flex:1;height:40px" data-fdate="to" value="${esc(draft.to)}" aria-label="Gacha"></div>
                <div class="foot"><button type="button" class="x" data-freset>Tozalash</button><button type="button" class="v2-primary" data-fapply>Ko'rsatish</button></div>`;
            root.querySelectorAll('[data-fg]').forEach(b => b.onclick = () => { const a = draft[b.dataset.fg]; const v = b.dataset.fv; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); render(); });
            root.querySelector('[data-fall]').onclick = () => { draft.manager = []; render(); };
            root.querySelector('[data-fconv]').onclick = () => { draft.converted = !draft.converted; render(); };
            root.querySelectorAll('[data-frange]').forEach(b => b.onclick = () => { draft.from = draft.from === b.dataset.frange && !draft.to ? '' : b.dataset.frange; draft.to = ''; render(); });
            root.querySelector('[data-fcustom]').onclick = () => { S.fDates = !S.fDates; render(); };
            root.querySelectorAll('[data-fdate]').forEach(i => i.onchange = () => { draft[i.dataset.fdate] = i.value; });
            root.querySelector('[data-freset]').onclick = () => { Object.assign(draft, { manager: [], source: [], type: [], reason: [], from: '', to: '', converted: false }); render(); };
            root.querySelector('[data-fapply]').onclick = () => { S.f = draft; close(); refresh(); };
        };
        close();
        document.body.insertAdjacentHTML('beforeend', '<div class="v2-filter-bg" id="v2FilterBg"></div><aside class="g v2-filter" id="v2Filter" role="dialog" aria-label="Filtr"></aside>');
        document.getElementById('v2FilterBg').onclick = close;
        render();
    }

    // D-S5m: Statistika · Muassasalar — maktab/texnikum/universitet kesimida (ma'lumot «Muassasalar» bazasidan)
    async function schoolStatsHtml() {
        const d = await api('/api/v2/institutions');
        const ORD = ['maktab', 'litsey', 'texnikum', 'kollej', 'universitet'];
        const types = [...(d.types || [])].sort((a, b) => ORD.indexOf(a.id) - ORD.indexOf(b.id));
        const T5 = S.schType || 'all';
        const items = (d.items || []).filter(i => T5 === 'all' || i.type === T5);
        const leadsSum = (d.items || []).reduce((a, i) => a + (Number(i.leads) || 0), 0);
        const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        const kp = (l, v, sub, img, col = '#27519F') => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -2s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: ${col}; font-weight: 600">${sub}</span></div>`;
        const TC = { texnikum: ['rgba(194,65,12,0.10)', '#9A3412'], universitet: ['rgba(21,128,61,0.10)', '#15803D'], maktab: ['rgba(39,81,159,0.10)', '#1D3E7D'] };
        const segS = on => `height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; font-size: 13.5px; ${on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}`;
        const th = (t, a = 'left') => `<th scope="col" style="padding: 12px 14px; text-align: ${a}">${t}</th>`;
        const td = (v, a = 'left') => `<td style="padding: 8px 14px; text-align: ${a}">${v}</td>`;
        const tabs = [['all', 'Hammasi'], ...types.filter(t => ['maktab', 'texnikum', 'universitet'].includes(t.id) || (d.items || []).some(i => i.type === t.id)).map(t => [t.id, t.label])];
        return `<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp('Muassasalar', (d.items || []).length + (d.schoolsInCatalog || 0), 'bazada')}${kp('Lidlar', leadsSum || '—', 'muassasalardan', 'funnel.png')}${kp("O'quvchi", '—', '—', 'cap.png')}${kp('Qamrov', '—', 'sinf/kurs boʻyicha')}</div>
<div style="display: flex; gap: 8px"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px">${tabs.map(([v, l]) => `<a href="#" role="tab" data-sch="${v}" aria-selected="${v === T5}" style="${segS(v === T5)}">${esc(l)}</a>`).join('')}</div><button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px; align-self: center">Tuman${chev}</button><button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px; align-self: center">Davr${chev}</button></div>
<section class="g" style="border-radius: 24px; padding: 6px 8px"><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Muassasa')}${th('Turi')}${th('Sinf / kurs')}${th('Lidlar', 'right')}${th("O'quvchi", 'right')}${th('Konversiya', 'right')}${th('', 'right')}</tr></thead><tbody>${items.map(i => { const t = types.find(x => x.id === i.type); const c = TC[i.type] || ['rgba(39,81,159,0.10)', '#1D3E7D']; return `<tr data-inst="${esc(i.id)}" style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px; cursor: pointer">${td(`<b>${esc(i.name)}</b><div style="font-size: 12px; color: #4A5873">${esc(i.region || '—')}</div>`)}${td(`<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${c[0]}; color: ${c[1]}; white-space: nowrap">${esc(t?.label || i.type)}</span>`)}${td(`<span style="font-size: 12.5px; color: #33415C">${t ? (t.grades.length > 3 ? `${esc(t.grades[0])} … ${esc(t.grades[t.grades.length - 1])}` : t.grades.map(esc).join(' · ')) : '—'}</span>`)}${td(i.leads || '—', 'right')}${td('—', 'right')}${td('—', 'right')}${td('<a href="#" style="font-weight: 600">Ichiga</a>', 'right')}</tr>`; }).join('') || '<tr><td colspan="7" style="padding: 14px; color: #4A5873">—</td></tr>'}</tbody></table></section>
<div style="font-size: 12.5px; color: #4A5873">Maʼlumotlar «Muassasalar» bazasidan olinadi — baza oʻchmaydi, faqat toʻldiriladi.</div>`;
    }
    function bindSchoolStats(body) {
        body.querySelectorAll('[data-sch]').forEach(a => a.onclick = e => { e.preventDefault(); S.schType = a.dataset.sch; paint(); });
        body.querySelectorAll('[data-inst]').forEach(r => r.onclick = e => { e.preventDefault(); window.switchTab('v2page', { v2page: 'school', v2id: r.dataset.inst }); });
    }

    // ── Statistika · Target: reklama lidlari — kurs, bosqich, sifat, konversiya, sotuv + ekspert xulosalari ──
    function tgRange() {
        const iso = d => new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
        const t = new Date(); const k = S.tgRange || 'month';
        if (k === 'all') return ['', ''];
        if (k === 'prev') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))];
        if (k === '7' || k === '30') return [iso(new Date(t.getTime() - (Number(k) - 1) * 864e5)), iso(t)];
        if (k === 'custom') return [S.tgFrom || '', S.tgTo || ''];
        return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), iso(t)];
    }
    function tgInsights(d, mname) {
        const T = d.total; const out = [];
        const pc = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
        const add = (lvl, t, tip) => out.push({ lvl, t, tip });
        if (!T.total) return [{ lvl: 'mid', t: "Bu davrda target lid yo'q", tip: "Davrni o'zgartiring yoki reklama lidlari CRM'ga «target» turi bilan tushayotganini tekshiring." }];
        const jp = pc(T.junk, T.total);
        if (jp >= 30) add('bad', `Sifatsiz lidlar ${jp}% — reklama pulining katta qismi behuda`, "Auditoriya (yosh, hudud, qiziqish) ni toraytiring, lid formasiga 1–2 saralovchi savol qo'shing, eng ko'p sifatsiz bergan kampaniyani to'xtating.");
        else if (jp >= 15) add('mid', `Sifatsiz lidlar ${jp}% — o'rtacha`, "15% dan pastga tushirish maqsad: kampaniyalar jadvalida sifati past qatorlarni ko'ring.");
        else add('good', `Lid sifati yaxshi — sifatsiz atigi ${jp}%`, "Shu auditoriya va kreativlarni saqlang, byudjetni sifatli kampaniyalarga ko'chiring.");
        if (T.fresh) add(T.fresh / T.total > 0.15 ? 'bad' : 'mid', `${T.fresh} ta lid hali «Yangi»da — umuman bog'lanilmagan`, "Target lid 5 daqiqa ichida qo'ng'iroq qilinsa konversiya bir necha barobar yuqori. Menejerlarga biriktirib, bugunoq qo'ng'iroq qildiring.");
        const Q = T.quality || 1;
        const steps = [['Sifatli lid → Bog\'lanildi', T.reached, Q, "Qo'ng'iroq tezligi va urinishlar sonini oshiring (kuniga 3 urinish, turli vaqtda), Telegram/SMS bilan ham yozing."],
            ['Bog\'lanildi → Tashrifga yozildi', T.booked, T.reached, "Skriptda aniq taklif va vaqt bering: «ertaga 17:00 yoki 18:30 — qaysi biri qulay?». Bepul level test/sinov darsini asosiy taklif qiling."],
            ['Tashrifga yozildi → Keldi', T.visited, T.booked, "Tashrifdan 1 kun va 2 soat oldin eslatma (qo'ng'iroq + Telegram), manzil va lokatsiyani yuboring."],
            ['Keldi → Sotuv', T.won, T.visited, "Tashrifdagi taqdimot va narx e'tirozlari bilan ishlang: chegirma muddati, bo'lib to'lash, birinchi darsdan keyin qaror."]];
        const rated = steps.filter(s => s[2] >= 3).map(s => [...s, pc(s[1], s[2])]);
        if (rated.length) { const w = rated.reduce((a, b) => (b[4] < a[4] ? b : a)); add('bad', `Eng katta yo'qotish: ${w[0]} — atigi ${w[4]}%`, w[3]); }
        const cs = d.byCourse.filter(c => c.total >= 5).map(c => ({ ...c, cv: pc(c.won, c.total) }));
        if (cs.length >= 2) {
            const best = cs.reduce((a, b) => (b.cv > a.cv ? b : a)), worst = cs.reduce((a, b) => (b.cv < a.cv ? b : a));
            if (best.id !== worst.id) add('mid', `Kurslar: eng yaxshi ${best.label} (${best.cv}%), eng past ${worst.label} (${worst.cv}%)`, `${worst.label} uchun alohida kreativ va landing/forma, ${best.label} byudjetini oshirish mumkin.`);
        }
        const kc = d.byCampaign.filter(c => c.total >= 5).map(c => ({ ...c, jp: pc(c.junk, c.total), cv: pc(c.won, c.total) }));
        if (kc.length) {
            const bad = kc.reduce((a, b) => (b.jp > a.jp ? b : a));
            if (bad.jp >= 30) add('bad', `«${bad.name}» kampaniyasida sifatsiz ${bad.jp}%`, "Shu kampaniyani to'xtating yoki auditoriyasini qayta sozlang.");
            const top = kc.reduce((a, b) => (b.cv > a.cv ? b : a));
            if (top.won) add('good', `Eng samarali kampaniya: «${top.name}» — ${top.cv}% sotuvga aylangan`, "Shu kampaniya kreativ va auditoriyasini nusxalab, byudjetini bosqichma-bosqich oshiring.");
        }
        const ms = d.byManager.filter(m => m.id && m.quality >= 5);
        if (ms.length >= 2) {
            const avg = pc(ms.reduce((a, m) => a + m.won, 0), ms.reduce((a, m) => a + m.quality, 0));
            const low = ms.map(m => ({ ...m, cv: pc(m.won, m.quality) })).filter(m => m.cv < avg / 2);
            if (low.length) add('mid', `O'rtachadan ancha past konversiya: ${low.map(m => mname(m.id)).join(', ')} (o'rtacha ${avg}%)`, "Ular qo'ng'iroqlari yozuvlarini ROP bilan tahlil qiling, skriptni mashq qildiring yoki target lidlarni kuchliroq menejerlarga bering.");
        }
        if (T.noanswer / T.total > 0.2) add('mid', `${pc(T.noanswer, T.total)}% lid «Javob bermadi» bilan yopilgan`, "Yopishdan oldin kamida 3 kun, 5–6 urinish qiling; ertalab/kechqurun qo'ng'iroq, Telegram'da yozing.");
        if (d.spend) {
            const cpl = d.spend / T.total, cql = T.quality ? d.spend / T.quality : 0, cac = T.won ? d.spend / T.won : 0;
            add('mid', `Sarf $${d.spend} · 1 lid $${cpl.toFixed(2)} · 1 sifatli lid $${cql.toFixed(2)} · 1 o'quvchi ${cac ? '$' + cac.toFixed(2) : '—'}`, "1 o'quvchi narxi (CAC) oylik to'lovdan oshmasligi kerak — oshsa, sifatsiz va qimmat kampaniyalarni qisqartiring.");
        } else add('mid', "Reklama sarfi kiritilmagan — CPL va CAC hisoblanmaydi", "Targetolog Marketing bo'limida kunlik sarfni kiritsin, shunda 1 lid va 1 o'quvchi narxi chiqadi.");
        return out;
    }
    async function targetStatsHtml() {
        const [from, to] = tgRange();
        const d = await api('/api/leads/target-stats?' + new URLSearchParams({ from, to }));
        const emps = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        const ms = managers();
        const mname = id => !id ? 'Biriktirilmagan' : (ms.find(m => String(m.id) === String(id))?.name || emps.find(e => String(e.id) === String(id))?.name || '—');
        const T = d.total;
        const pc = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0;
        const pcs = (a, b) => b ? pc(a, b) + '%' : '—';
        const money = n => n ? String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + " so'm" : '—';
        const col = (v, good, bad) => v >= good ? '#15803D' : v <= bad ? '#B42318' : '#B45309';
        const kpi = (l, v, sub, c = '#27519F') => `<div class="g rise" style="border-radius: 22px; padding: 16px 18px; display: flex; flex-direction: column; gap: 5px; min-width: 0"><span style="font-size: 11.5px; font-weight: 700; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${l}</span><span class="h" style="font-size: 26px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: ${c}; font-weight: 600">${sub}</span></div>`;
        const segS = on => `height: 34px; padding: 0 13px; border-radius: 11px; display: flex; align-items: center; font-size: 13px; ${on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}`;
        const R = S.tgRange || 'month';
        const ranges = [['month', 'Bu oy'], ['prev', "O'tgan oy"], ['7', '7 kun'], ['30', '30 kun'], ['all', 'Hammasi'], ['custom', 'Oraliq']];
        const th = (t, a = 'right') => `<th scope="col" style="padding: 10px 10px; text-align: ${a}; white-space: nowrap">${t}</th>`;
        const td = (v, a = 'right', st = '') => `<td style="padding: 9px 10px; text-align: ${a}; ${st}">${v}</td>`;
        const tbl = (head, rows) => `<div style="overflow-x: auto"><table style="width: 100%; border-collapse: collapse; font-size: 13px"><thead><tr style="font-size: 11px; color: #4A5873; text-transform: uppercase; letter-spacing: .03em">${head}</tr></thead><tbody>${rows || '<tr><td style="padding: 12px; color: #4A5873">—</td></tr>'}</tbody></table></div>`;
        const qcell = r => { const q = pc(r.quality, r.total); return `<b style="color: ${col(q, 85, 70)}">${r.total ? q + '%' : '—'}</b>`; };
        const ccell = (a, b) => { const v = pc(a, b); return `<b style="color: ${col(v, 15, 5)}">${b ? v + '%' : '—'}</b>`; };
        const sel = S.tgCourse && d.byCourse.find(c => c.id === S.tgCourse) || null;
        const F = sel || T;
        const fsteps = [['Hamma target lid', F.total], ['Sifatli lid', F.quality], ["Bog'lanildi", F.reached], ['Tashrifga yozildi', F.booked], ['Tashrifga keldi', F.visited], ["O'quvchi (sotuv)", F.won]];
        const fmax = Math.max(1, F.total);
        const fbar = ([l, n], i) => `<div style="display: flex; align-items: center; gap: 12px"><span style="width: 150px; font-size: 13px">${l}</span><div style="flex: 1; height: 30px; border-radius: 9px; background: rgba(39,81,159,0.08)"><div style="width: ${Math.max(3, n / fmax * 100)}%; height: 30px; border-radius: 9px; background: ${i === 5 ? 'linear-gradient(90deg,#15803D,#22A35A)' : 'linear-gradient(90deg,#27519F,#3E7BDB)'}; display: flex; align-items: center; padding-left: 10px; color: #FFFFFF; font-weight: 700; font-size: 12.5px; box-sizing: border-box">${n}</div></div><span style="width: 120px; text-align: right; font-size: 12px; color: #4A5873; white-space: nowrap">${i ? `${pcs(n, fsteps[i - 1][1])} oldingidan` : ''}</span></div>`;
        const ins = tgInsights(d, mname);
        const IC = { bad: ['#B42318', 'rgba(180,35,24,0.08)'], mid: ['#B45309', 'rgba(180,83,9,0.08)'], good: ['#15803D', 'rgba(21,128,61,0.08)'] };
        const days = d.byDay.slice(-31); const dmax = Math.max(1, ...days.map(x => x.total));
        const chart = days.length ? `<div style="display: flex; align-items: flex-end; gap: 4px; height: 150px; padding-top: 8px">${days.map(x => `<div title="${esc(x.date)}: ${x.total} lid, ${x.junk} sifatsiz, ${x.won} sotuv${x.spend ? ', $' + x.spend : ''}" style="flex: 1; min-width: 6px; display: flex; flex-direction: column; justify-content: flex-end; height: 100%"><div style="height: ${x.junk / dmax * 100}%; background: #F2A7A0; border-radius: 4px 4px 0 0"></div><div style="height: ${(x.quality - x.won) / dmax * 100}%; background: #7FA6E8"></div><div style="height: ${x.won / dmax * 100}%; background: #15803D; border-radius: 0 0 3px 3px"></div></div>`).join('')}</div><div style="display: flex; justify-content: space-between; font-size: 11px; color: #4A5873; margin-top: 4px"><span>${esc(days[0].date.slice(5))}</span><span>${esc(days[days.length - 1].date.slice(5))}</span></div><div style="display: flex; gap: 14px; font-size: 12px; color: #33415C; margin-top: 6px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#7FA6E8"></i> sifatli</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#F2A7A0"></i> sifatsiz</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#15803D"></i> sotuv</span></div>` : '<div style="color: #4A5873">—</div>';
        const sect = (t, inner, sub = '') => `<section class="g" style="border-radius: 24px; padding: 18px 20px; min-width: 0"><div style="display: flex; align-items: baseline; justify-content: space-between; gap: 10px; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 17px">${t}</h2><span style="font-size: 12.5px; color: #4A5873">${sub}</span></div>${inner}</section>`;
        const courseRows = d.byCourse.map(c => `<tr data-tgc="${esc(c.id)}" style="border-top: 1px solid rgba(22,35,59,0.07); cursor: pointer; ${S.tgCourse === c.id ? 'background: rgba(39,81,159,0.08)' : ''}">${td(`<b>${esc(c.label)}</b>`, 'left')}${td(c.total)}${td(c.junk || '—')}${td(qcell(c))}${td(c.fresh || '—', 'right', c.fresh ? 'color: #B42318; font-weight: 700' : '')}${td(c.reached)}${td(c.booked)}${td(c.visited)}${td(`<b>${c.won}</b>`)}${td(ccell(c.won, c.total))}${td(pcs(c.won, c.visited))}${td(money(c.revenue))}</tr>`).join('');
        const totRow = `<tr style="border-top: 2px solid rgba(22,35,59,0.18); font-weight: 700">${td('Jami', 'left')}${td(T.total)}${td(T.junk)}${td(qcell(T))}${td(T.fresh || '—')}${td(T.reached)}${td(T.booked)}${td(T.visited)}${td(T.won)}${td(ccell(T.won, T.total))}${td(pcs(T.won, T.visited))}${td(money(T.revenue))}</tr>`;
        const sub = (r, name) => `<tr style="border-top: 1px solid rgba(22,35,59,0.07)">${td(name, 'left')}${td(r.total)}${td(qcell(r))}${td(pcs(r.reached, r.quality))}${td(r.booked)}${td(r.visited)}${td(`<b>${r.won}</b>`)}${td(ccell(r.won, r.total))}</tr>`;
        const subHead = n => th(n, 'left') + th('Lid') + th('Sifat') + th("Bog'l.") + th('Yozildi') + th('Keldi') + th('Sotuv') + th('Konv.');
        return `<div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 15px">${ranges.map(([v, l]) => `<a href="#" role="tab" data-tgr="${v}" aria-selected="${v === R}" style="${segS(v === R)}">${l}</a>`).join('')}</div>${R === 'custom' ? `<input type="date" data-tgd="from" value="${esc(S.tgFrom || '')}" class="g" style="height: 40px; border-radius: 12px; padding: 0 10px; border: 0"><input type="date" data-tgd="to" value="${esc(S.tgTo || '')}" class="g" style="height: 40px; border-radius: 12px; padding: 0 10px; border: 0">` : ''}<span style="font-size: 12.5px; color: #4A5873">${from || to ? `${esc(from || '…')} — ${esc(to || '…')} · lid CRM'ga tushgan kun` : 'butun davr'}</span></div>
<div style="display: grid; grid-template-columns: repeat(5, 1fr); gap: 12px">${kpi('Target lidlar', T.total, `${T.fresh} tasi hali yangi`, T.fresh ? '#B42318' : '#27519F')}${kpi('Sifatli lid', pcs(T.quality, T.total), `${T.quality} ta · sifatsiz ${T.junk}`, col(pc(T.quality, T.total), 85, 70))}${kpi('Tashrifga keldi', T.visited, `yozilganlardan ${pcs(T.visited, T.booked)}`)}${kpi('Sotuv', T.won, `lid → sotuv ${pcs(T.won, T.total)}`, col(pc(T.won, T.total), 15, 5))}${kpi('Reklama sarfi', d.spend ? '$' + d.spend : '—', d.spend ? `1 lid $${(d.spend / Math.max(1, T.total)).toFixed(2)} · 1 o'quvchi ${T.won ? '$' + (d.spend / T.won).toFixed(2) : '—'}` : 'Marketing → kunlik sarf')}</div>
${sect('Ekspert xulosalari', `<div style="display: grid; gap: 8px">${ins.map(i => `<div style="display: grid; grid-template-columns: 10px 1fr; gap: 12px; padding: 11px 14px; border-radius: 14px; background: ${IC[i.lvl][1]}"><span style="width: 10px; height: 10px; border-radius: 5px; background: ${IC[i.lvl][0]}; margin-top: 5px"></span><div><b style="font-size: 13.5px; color: #16233B">${esc(i.t)}</b><div style="font-size: 12.5px; color: #33415C; margin-top: 2px">${esc(i.tip)}</div></div></div>`).join('')}</div>`, 'raqamlardan avtomatik')}
${sect('Kurslar kesimida', tbl(th('Kurs', 'left') + th('Lid') + th('Sifatsiz') + th('Sifat') + th('Yangi') + th("Bog'lanildi") + th('Yozildi') + th('Keldi') + th('Sotuv') + th('Lid→sotuv') + th('Keldi→sotuv') + th('Tushum'), courseRows + (d.byCourse.length > 1 ? totRow : '')), 'qatorni bosing — pastda shu kurs voronkasi')}
<div style="display: grid; grid-template-columns: 1.1fr 1fr; gap: 14px">${sect(`Voronka · ${esc(sel ? sel.label : 'barcha kurslar')}`, `<div style="display: grid; gap: 9px">${fsteps.map(fbar).join('')}</div>`, sel ? '<a href="#" data-tgc="">hammasi</a>' : 'bosqichdan bosqichga')}${sect('Kunlik oqim', chart, 'oxirgi 31 kun')}</div>
<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px">${sect('Kampaniyalar / manbalar', tbl(subHead('Kampaniya'), d.byCampaign.map(c => sub(c, esc(c.name))).join('')), 'utm_campaign yoki manba')}${sect('Menejerlar', tbl(subHead('Menejer'), d.byManager.map(m => sub(m, esc(mname(m.id)))).join('')), 'target lidlar bo\'yicha')}</div>
${sect('Rad etish sabablari', d.reasons.length ? d.reasons.map(r => `<div style="display: flex; align-items: center; gap: 12px; padding: 6px 0"><span style="width: 190px; font-size: 13px">${esc(r.reason)}</span><div style="flex: 1; height: 10px; border-radius: 5px; background: rgba(180,35,24,0.08)"><div style="width: ${pc(r.count, d.reasons[0].count)}%; height: 10px; border-radius: 5px; background: #D9534A"></div></div><b style="width: 70px; text-align: right; font-size: 13px">${r.count} · ${pcs(r.count, T.total)}</b></div>`).join('') : '<div style="color: #4A5873">—</div>', 'Bekor qilingan target lidlar')}`;
    }
    function bindTargetStats(body) {
        body.querySelectorAll('[data-tgr]').forEach(a => a.onclick = e => { e.preventDefault(); S.tgRange = a.dataset.tgr; paint(); });
        body.querySelectorAll('[data-tgd]').forEach(i => i.onchange = () => { if (i.dataset.tgd === 'from') S.tgFrom = i.value; else S.tgTo = i.value; paint(); });
        body.querySelectorAll('[data-tgc]').forEach(r => r.onclick = e => { e.preventDefault(); S.tgCourse = S.tgCourse === r.dataset.tgc ? '' : r.dataset.tgc; paint(); });
    }

    async function statsHtml() {
        // D-S5: kanvas markupi — voronka, lid manbalari, 3 KPI
        const f = await api('/api/leads/funnel?' + query());
        const max = Math.max(1, f.total);
        const pc = (a, b) => b ? Math.round(a / b * 100) : 0;
        const bar = (l, n) => `<div style="display: flex; align-items: center; gap: 14px"><span style="width: 170px; font-size: 13.5px">${esc(l)}</span><div style="flex: 1; height: 34px; border-radius: 10px; background: rgba(39,81,159,0.08)"><div style="width: ${Math.max(4, pc(n, max))}%; height: 34px; border-radius: 10px; background: linear-gradient(90deg,#27519F,#3E7BDB); display: flex; align-items: center; padding-left: 12px; color: #FFFFFF; font-weight: 700; font-size: 13px; box-sizing: border-box">${n}</div></div><span style="width: 52px; text-align: right; font-weight: 700">${pc(n, max)}%</span></div>`;
        const kv = (a, b) => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${esc(a)}</span><b>${b}</b></div>`;
        const kpi = (l, v, sub, img) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -2s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${esc(sub)}</span></div>`;
        const r0 = f.dropped.reasons[0]; const last = f.steps[f.steps.length - 1];
        return `<div style="display: grid; grid-template-columns: 1.6fr 1fr; gap: 16px"><section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Sotuv voronkasi · ${esc(courseLabel(S.course))}</h2><span style="font-size: 13px; color: #4A5873">bosqichdan bosqichga</span></div><div style="display: grid; gap: 12px">${f.steps.map(s => bar(s.label, s.count)).join('')}${bar(f.dropped.label, f.dropped.count)}</div></section>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Lid manbalari</h2></div>${(f.sources || []).map(x => kv(x.source, x.count)).join('') || kv('—', '—')}</section></div>
<div style="display: grid; grid-template-columns: repeat(3,1fr); gap: 16px">${kpi('Rad etish sababi #1', r0 ? r0.reason : '—', `Bekor qilgan ${f.dropped.count} ta lid bo'yicha`)}${kpi('Birinchi aloqa tezligi', '—', "lid kelgandan qo'ng'iroqqacha")}${kpi("Lid → to'lov", `${Math.round(f.conversion ?? 0)}%`, `${f.won ?? last.count} / ${f.total}`, 'funnel.png')}</div>`;
    }
    function statsKindChips() {
        const kinds = [['umumiy', 'Umumiy (hamma lidlar)'], ['2+6', '2+6 dasturi'], ['schools', 'Muassasalar'], ...(['admin', 'rop', 'sotuv'].includes(shell()?.roleKey) ? [['teams', 'Jamoalar']] : []), ['target', 'Target']];
        return `<div class="v2-row"><span style="font-size:12px;font-weight:700;color:#4A5873;letter-spacing:.04em">STATISTIKA:</span>${kinds.map(([k, l]) => `<button type="button" class="v2-chip ${S.statsKind === k ? 'on' : ''}" data-sk="${k}" style="${S.statsKind === k ? 'background:#16233B' : ''}">${l}</button>`).join('')}</div>`;
    }

    async function teamsHtml() {
        const r = await api('/api/leads/teams');
        const emps = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        const rops = emps.filter(e => e.role === 'rop');
        const ms = managers();
        const full = id => emps.find(e => String(e.id) === String(id))?.name || '—';
        if (shell()?.roleKey !== 'admin') {
            const entries = Object.entries(r.teams || {});
            if (!entries.length) return `<div class="g v2-placeholder"><b>—</b>${r.unconfigured ? 'Jamoalar hali sozlanmagan' : "Jamoa ma'lumoti yo'q"}</div>`;
            return entries.map(([rop, ids]) => `<div class="g v2-panel"><h2>${esc(full(rop))}</h2><div class="v2-list">${ids.map(id => `<div>${esc(full(id))}</div>`).join('') || '<div>—</div>'}</div></div>`).join('');
        }
        const teams = r.teams || {};
        if (document.body.classList.contains('v2')) return teamsCards(teams, emps.filter(e => e.status !== 'inactive'), ms.filter(m => (emps.find(e => String(e.id) === String(m.id))?.status || '') !== 'inactive'), full);
        return `<div class="g v2-panel"><h2>ROP jamoalari</h2><p style="margin:0;color:#4A5873;font-size:13.5px">Har bir sotuv menejeri bitta ROP jamoasida. ROP faqat o'z jamoasi lidlarini ko'radi.</p>
            ${rops.map(rp => `<div style="border-top:1px solid rgba(22,35,59,.08);padding-top:10px"><b>${esc(rp.name)}</b><div class="v2-chips" style="margin-top:6px">${ms.map(m => `<button type="button" class="v2-chip ${(teams[rp.id] || []).includes(String(m.id)) ? 'on' : ''}" data-team="${esc(rp.id)}" data-member="${esc(m.id)}">${esc(m.name)}</button>`).join('') || '—'}</div></div>`).join('') || '<div>—</div>'}
            <div><button type="button" class="v2-primary" id="v2TeamsSave">Saqlash</button></div></div>`;
    }

    // D-S11: ROP jamoalari kartalarda (kanvas markupi) — har amal darhol saqlanadi
    const TEAM_COL = ['#27519F', '#0E7490', '#7C3AED', '#B45309'];
    function teamsCards(teams, emps, ms, full) {
        const ini = n => String(n || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
        const av = (n, sz) => `<span style="width: ${sz}px; height: ${sz}px; border-radius: ${sz / 2}px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFFFFF; font-size: ${sz > 40 ? 17 : 10}px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0">${esc(ini(n))}</span>`;
        const assigned = new Set(Object.values(teams).flat().map(String));
        const free = ms.filter(m => !assigned.has(String(m.id)));
        const ropIds = Object.keys(teams).filter(id => emps.some(e => String(e.id) === id));
        const freeRops = emps.filter(e => e.role === 'rop' && !ropIds.includes(String(e.id)));
        const leads = S.data?.items || S.data?.leads || [];
        const stat = ids => { const mine = leads.filter(l => ids.includes(String(l.managerId))); const won = mine.filter(l => /tolov|aylandi/.test(String(l.stage || l.status))).length; return [mine.length || '—', won || '—', mine.length ? Math.round(won / mine.length * 100) + '%' : '—', '—']; };
        const card = (id, i) => { const ids = (teams[id] || []).map(String); const col = TEAM_COL[i % TEAM_COL.length]; const st = stat(ids);
            return `<section class="g rise" style="border-radius: 24px; padding: 20px; display: grid; gap: 12px; border-top: 4px solid ${col}"><div style="display: flex; gap: 12px; align-items: center">${av(full(id), 48)}<div style="flex: 1"><span style="font-size: 11.5px; font-weight: 700; color: ${col}; text-transform: uppercase">ROP</span><h3 class="h" style="margin: 0; font-size: 18px">${esc(full(id))}</h3></div><span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(39,81,159,0.10); color: #1D3E7D; white-space: nowrap">${ids.length} menejer</span></div><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 8px; padding: 12px; border-radius: 16px; background: rgba(39,81,159,0.06)">${[['Lidlar', st[0]], ['Sotuv', st[1]], ['Konv.', st[2]], ['Reja', st[3]]].map(([l, v]) => `<div><b class="h" style="font-size: 18px">${v}</b><div style="font-size: 11.5px; color: #4A5873">${l}</div></div>`).join('')}</div><div>${ids.map(m => `<div style="display: flex; align-items: center; gap: 10px; padding: 8px 0; border-top: 1px solid rgba(22,35,59,0.07)">${av(full(m), 30)}<span style="flex: 1; font-size: 13.5px">${esc(full(m))}</span><span style="font-size: 12px; color: #4A5873">faol</span><button type="button" data-out="${esc(id)}" data-m="${esc(m)}" aria-label="Olib tashlash" style="border: 0; background: none; color: #B42318; font-size: 12px">chiqarish</button></div>`).join('')}</div>${free.length ? `<label class="g" style="height: 40px; border-radius: 12px; font-weight: 600; color: #27519F; display: flex; align-items: center; justify-content: center; position: relative">+ Menejer biriktirish<select data-add="${esc(id)}" aria-label="Menejer biriktirish" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"><option value=""></option>${free.map(m => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></label>` : '<button type="button" class="g" disabled style="height: 40px; border-radius: 12px; font-weight: 600; color: #27519F">+ Menejer biriktirish</button>'}</section>`; };
        return `<div style="display: flex; gap: 8px"><label style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28); position: relative"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>Yangi jamoa (ROP)<select data-newrop aria-label="Yangi jamoa uchun ROP" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"><option value=""></option>${freeRops.map(e => `<option value="${esc(e.id)}">${esc(e.name)}</option>`).join('')}</select></label><button type="button" class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">Biriktirilmaganlar: ${free.length}</button></div>
<div style="display: grid; grid-template-columns: repeat(3,1fr); gap: 14px" data-teams='${esc(JSON.stringify(teams))}'>${ropIds.map(card).join('')}<section style="border-radius: 24px; border: 2px dashed rgba(39,81,159,0.3); display: grid; place-items: center; text-align: center; padding: 30px; color: #4A5873"><div><img src="images/v2/people.png" alt="" class="fl" style="width: 90px"><h3 class="h" style="margin: 8px 0 4px; color: #16233B">Yangi jamoa</h3><div style="font-size: 13px">ROP tanlang → menejerlarni biriktiring.<br>Bir menejer faqat bitta jamoada bo'ladi.</div></div></section></div>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Kim nimani koʻradi</h2></div><div style="display: grid; grid-template-columns: repeat(3,1fr); gap: 12px; font-size: 13px"><div style="padding: 14px; border-radius: 16px; background: rgba(39,81,159,0.06)"><b>Admin / boshliq</b><div style="color: #33415C; margin-top: 4px">Hamma jamoa · tepada jamoa filtri · jamoalar taqqoslanadi</div></div><div style="padding: 14px; border-radius: 16px; background: rgba(39,81,159,0.06)"><b>ROP</b><div style="color: #33415C; margin-top: 4px">Faqat oʻz jamoasi: lidlar, sotuv, reyting, reja. Boshqa ROP menejerlari koʻrinmaydi</div></div><div style="padding: 14px; border-radius: 16px; background: rgba(39,81,159,0.06)"><b>Menejer</b><div style="color: #33415C; margin-top: 4px">Faqat oʻz lidlari · reytingda oʻz jamoasi ichida oʻrni</div></div></div></section>`;
    }
    async function saveTeams(teams) {
        try { await api('/api/leads/teams', { method: 'PUT', body: JSON.stringify({ teams }) }); window.showMiniToast?.('Jamoalar saqlandi'); } catch (e) { window.showMiniToast?.(e.message); }
        paint();
    }
    function bindTeams(root) {
        const tEl = root.querySelector('[data-teams]');
        if (tEl) {
            const teams = JSON.parse(tEl.dataset.teams || '{}');
            root.querySelectorAll('[data-out]').forEach(b => b.onclick = () => { teams[b.dataset.out] = (teams[b.dataset.out] || []).filter(x => String(x) !== b.dataset.m); saveTeams(teams); });
            root.querySelectorAll('[data-add]').forEach(sel => sel.onchange = () => { if (!sel.value) return; Object.keys(teams).forEach(k => { teams[k] = teams[k].filter(x => String(x) !== sel.value); }); teams[sel.dataset.add] = [...(teams[sel.dataset.add] || []), sel.value]; saveTeams(teams); });
            root.querySelector('[data-newrop]')?.addEventListener('change', e => { if (!e.target.value) return; teams[e.target.value] = []; saveTeams(teams); });
            return;
        }
        root.querySelectorAll('[data-team]').forEach(b => b.onclick = () => {
            const on = !b.classList.contains('on');
            if (on) root.querySelectorAll(`[data-member="${CSS.escape(b.dataset.member)}"]`).forEach(x => x.classList.remove('on'));
            b.classList.toggle('on', on);
        });
        const save = root.querySelector('#v2TeamsSave');
        if (save) save.onclick = async () => {
            const teams = {};
            root.querySelectorAll('[data-team]').forEach(b => { (teams[b.dataset.team] ||= []); if (b.classList.contains('on')) teams[b.dataset.team].push(b.dataset.member); });
            try { await api('/api/leads/teams', { method: 'PUT', body: JSON.stringify({ teams }) }); window.showMiniToast?.('Jamoalar saqlandi'); }
            catch (e) { window.showMiniToast?.(e.message); }
        };
    }

    let root = null;
    function bindCommon(el) {
        el.querySelectorAll('[data-v2-go]').forEach(b => b.onclick = e => { e.preventDefault(); shell().go(b.dataset.v2Go); });
        el.querySelectorAll('[data-dd]').forEach(dd => {
            const btn = dd.querySelector(':scope > button');
            btn.onclick = e => { e.stopPropagation(); el.querySelectorAll('[data-dd].open').forEach(x => x !== dd && x.classList.remove('open')); const o = dd.classList.toggle('open'); btn.setAttribute('aria-expanded', String(o)); };
            dd.querySelectorAll('[data-v]').forEach(o => o.onclick = () => {
                dd.classList.remove('open');
                if (dd.dataset.dd === 'course') { S.course = o.dataset.v; if (S.course !== 'english') S.toifa = ''; }
                else { S.toifa = o.dataset.v; if (S.toifa) S.course = 'english'; } // 2+6 toifalari — ingliz tili
                refresh();
            });
        });
        if (!document.body.dataset.v2DdClose) { document.body.dataset.v2DdClose = '1'; document.addEventListener('click', () => document.querySelectorAll('.v2-dd.open').forEach(x => x.classList.remove('open'))); }
        const s = el.querySelector('#v2LeadSearch');
        if (s) { let t; s.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.q = s.value.trim(); refresh(); }, 300); }; }
        // Ko'p tanlovli filtrlar: menyu ochiq qoladi, tanlov darhol qo'llanadi
        const ddToggle = (dd) => { const btn = dd.querySelector(':scope > button'); btn.onclick = e => { e.stopPropagation(); el.querySelectorAll('.v2-dd.open').forEach(x => x !== dd && x.classList.remove('open')); btn.setAttribute('aria-expanded', String(dd.classList.toggle('open'))); }; dd.querySelector('.v2-dd-menu')?.addEventListener('click', e => e.stopPropagation()); };
        const reopen = sel => { const d = root?.querySelector(sel); if (d) { d.classList.add('open'); d.querySelector(':scope > button')?.setAttribute('aria-expanded', 'true'); } };
        el.querySelectorAll('[data-mdd]').forEach(dd => {
            ddToggle(dd);
            const key = dd.dataset.mdd;
            dd.querySelector('[data-mall]')?.addEventListener('click', () => { S.f[key] = []; refresh().then(() => reopen(`[data-mdd="${key}"]`)); });
            dd.querySelectorAll('[data-mv]').forEach(o => o.onclick = () => {
                const v = o.dataset.mv;
                if (key === 'cols') { const h = new Set(S.hiddenCols); h.has(v) ? h.delete(v) : h.add(v); S.hiddenCols = [...h]; saveFilters(); paint(); reopen('[data-mdd="cols"]'); return; }
                const a = S.f[key]; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v);
                refresh().then(() => reopen(`[data-mdd="${key}"]`));
            });
        });
        el.querySelectorAll('[data-ddate]').forEach(dd => {
            ddToggle(dd);
            dd.querySelectorAll('[data-dr]').forEach(o => o.onclick = () => { const r = dateRanges().find(x => x[0] === o.dataset.dr); S.f.range = r[0]; S.f.from = r[2]; S.f.to = r[3]; dd.classList.remove('open'); refresh(); });
            const fi = dd.querySelector('[data-dfrom]'), ti = dd.querySelector('[data-dto]');
            const apply = () => { S.f.range = 'custom'; S.f.from = fi.value; S.f.to = ti.value; refresh().then(() => reopen('[data-ddate]')); };
            fi.onchange = apply; ti.onchange = apply;
        });
        el.querySelector('#v2FilterBtn')?.addEventListener('click', () => S.toifa ? window.TwoSixV2?.openFilter({ q: S.q, onQ: q => { S.q = q; } }) : openFilter());
        el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { S.mode = b.dataset.mode; paint(); });
        el.querySelector('#v2AddLead')?.addEventListener('click', () => { window.__v2AfterModal = () => refresh(); window.openAddLeadModal?.(); });
        el.querySelectorAll('[data-sk]').forEach(b => b.onclick = () => { S.statsKind = b.dataset.sk; paint(); });
    }
    // Hodisalar delegatsiyasi: doskaga bitta marta (har kartaga alohida handler yo'q)
    function bindBoard(el) {
        const board = el.querySelector('.v2-kanban');
        if (!board) return;
        board.addEventListener('click', async e => {
            const sg = e.target.closest('[data-grp]');
            if (sg) { S.sub[sg.dataset.grp] = sg.dataset.gsub; const keepL = board.scrollLeft, keepT = board.scrollTop; paint(); const nb = root.querySelector('.v2-kanban'); if (nb) { nb.scrollLeft = keepL; nb.scrollTop = keepT; } return; }
            const more = e.target.closest('[data-more]');
            if (more) {
                more.disabled = true;
                const colId = more.dataset.more;
                const col = S.data.columns.find(c => c.id === colId);
                const from = col.items.length;
                try { await loadMore(colId); } catch (err) { more.disabled = false; window.showMiniToast?.(err.message); return; }
                const sec = board.querySelector(`.v2-col[data-col="${CSS.escape(colId)}"]`);
                if (!sec) return paint();
                // Faqat yangi kartalar qo'shiladi (butun doska qayta chizilmaydi)
                sec.querySelector('.v2-col-list').insertAdjacentHTML('beforeend', col.items.slice(from).map(card).join(''));
                sec.querySelector('.v2-col-h .n').textContent = col.count;
                const left = col.count - col.items.length;
                if (left > 0) { more.disabled = false; more.innerHTML = `+ yana ${Math.min(left, PAGE)} ta <span style="opacity:.7">(${left} qoldi)</span>`; }
                else more.remove();
                return;
            }
            const c = e.target.closest('[data-lead]');
            if (c && (e.target.closest('[data-ck]') || (SEL.size && canBulk()))) {
                const id = String(c.dataset.lead);
                SEL.has(id) ? SEL.delete(id) : SEL.add(id);
                c.classList.toggle('picked', SEL.has(id)); c.querySelector('[data-ck]')?.classList.toggle('on', SEL.has(id));
                bulkBar(); return;
            }
            if (c) openLead(c.dataset.lead);
        });
        board.addEventListener('keydown', e => { const c = e.target.closest('[data-lead]'); if (c && e.key === 'Enter') openLead(c.dataset.lead); });
        board.addEventListener('dragstart', e => { const c = e.target.closest('[data-lead]'); if (c) { e.dataTransfer.setData('text/plain', c.dataset.lead); e.dataTransfer.effectAllowed = 'move'; } });
        if (!canStage()) return;
        board.addEventListener('dragover', e => { const col = e.target.closest('.v2-col'); if (col) { e.preventDefault(); if (!col.classList.contains('drop')) { board.querySelectorAll('.v2-col.drop').forEach(x => x.classList.remove('drop')); col.classList.add('drop'); } } });
        board.addEventListener('dragleave', e => { const col = e.target.closest('.v2-col'); if (col && !col.contains(e.relatedTarget)) col.classList.remove('drop'); });
        board.addEventListener('drop', e => {
            const col = e.target.closest('.v2-col'); if (!col) return;
            e.preventDefault(); col.classList.remove('drop');
            const id = e.dataTransfer.getData('text/plain');
            const it = findItem(id);
            if (!it) return;
            const g = GROUPS.find(x => x.id === col.dataset.col);
            if (g) {
                const ownSub = g.parts.find(p => p.key === S.sub[g.id]);
                const cur = colOf(it);
                // Ustun ichida filtr tanlangan bo'lsa — to'g'ridan shu belgiga; aks holda so'raladi
                if (ownSub) { if (!partStatuses(ownSub).includes(cur)) moveToStatus(id, targetFor(ownSub, it.language)); return; }
                askPart(it, g).then(to => { if (to && to !== cur) moveToStatus(id, to); });
                return;
            }
            if (colOf(it) !== col.dataset.col) moveToStatus(id, col.dataset.col);
        });
    }

    async function paint() {
        if (!root) return;
        document.getElementById('v2Bulk')?.remove();
        mgrCache = null;
        const keepSearch = document.activeElement?.id === 'v2LeadSearch';
        document.body.classList.toggle('v2-leads-board', S.view === 'board'); // «Onlayn ofis» tugmasi faqat shu yerda (D-K9b)
        // Eski «Jamoalar» havolalari → Statistika · Jamoalar
        if (S.view === 'teams') { S.view = 'stats'; S.statsKind = 'teams'; }
        if (S.view === 'stats') {
            shell().setTitle("Sotuv bo'limi", S.statsKind === 'teams' ? "Jamoalar — ROP va sotuv menejerlari" : S.statsKind === '2+6' ? "Yordamchi ustozlar yechgan testlar → sertifikat zaxirasi → o'quvchilar" : S.statsKind === 'schools' ? "Maktab, texnikum, universitet kesimida — qoʻldagi baza" : S.statsKind === 'target' ? "Target (reklama) lidlari — kurs, bosqich, sifat, konversiya, sotuv" : "Voronka — lid biriktirilgan kun bo'yicha");
            const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
            const fb = (t, id = '') => `<button type="button" class="g" ${id ? `id="${id}"` : ''} style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${t}${chev}</button>`;
            const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
            const filt = `<div style="display: flex; gap: 8px">${fb('Barcha menejerlar', 'v2FilterBtn')}${fb(`Sana: ${MON[new Date().getMonth()]}`)}${fb('Hisob: biriktirilgan kun')}</div>`;
            root.innerHTML = `<div class="v2-page">${tabsHtml('stats')}${statsKindChips()}${S.statsKind === 'umumiy' ? filt : ''}<div id="v2Body" style="display:grid;gap:14px"><div class="v2-empty">Yuklanmoqda…</div></div></div>`;
            bindCommon(root);
            const body = root.querySelector('#v2Body');
            try {
                if (S.statsKind === 'schools') { body.innerHTML = await schoolStatsHtml(); bindSchoolStats(body); return; }
                if (S.statsKind === 'teams') { body.innerHTML = await teamsHtml(); bindTeams(body); return; }
                if (S.statsKind === 'target') { body.innerHTML = await targetStatsHtml(); bindTargetStats(body); return; }
                body.innerHTML = S.statsKind === '2+6' ? await window.TwoSixV2.statsHtml(S.tsPart || 'certs') : await statsHtml(); window.TwoSixV2?.bindStats?.(body);
                body.querySelectorAll('[data-tspart]').forEach(a => a.onclick = e => { e.preventDefault(); S.tsPart = a.dataset.tspart; paint(); }); }
            catch (e) { body.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
            return;
        }
        if (S.view === 'teams') {
            const active = (shell()?.salesTabs() || []).includes('team') ? 'team' : 'teams';
            if (shell()?.roleKey === 'admin') shell().setTitle('Sotuv jamoalari', "ROP istalgancha · har biriga menejerlar · ROP faqat oʻz jamoasini koʻradi");
            else shell().setTitle(MENU.ITEMS[active].label, 'ROP va sotuv menejerlari');
            root.innerHTML = `<div class="v2-page">${tabsHtml(active)}<div id="v2Body" style="display:grid;gap:14px"><div class="v2-empty">Yuklanmoqda…</div></div></div>`;
            bindCommon(root);
            try { const b = root.querySelector('#v2Body'); b.innerHTML = await teamsHtml(); bindTeams(b); } catch (e) { root.querySelector('#v2Body').innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
            return;
        }
        if (S.toifa) {
            shell().setTitle('Lidlar · ' + toifaLabel(S.toifa), S.mode === 'table' ? "Jadval ko'rinishi — Google Sheets'dagi 2+6 ro'yxati o'rnida" : 'Toifa tanlanganda ustunlar 2+6 jarayoniga moslashadi');
            root.innerHTML = `<div class="v2-page">${tabsHtml('leads')}${toolbar()}<div id="v2TwoSix"><div class="v2-empty">Yuklanmoqda…</div></div></div>`;
            bindCommon(root);
            await window.TwoSixV2.renderInto(root.querySelector('#v2TwoSix'), { toifa: S.toifa, mode: S.mode, q: S.q });
            return;
        }
        shell().setTitle('Lidlar', canStage() ? "Voronka · bosqichlar orasida sudrab o'tkazish · kartada oxirgi izoh" : "Lidlar — faqat ko'rish");
        // Doska o'z ichida scroll bo'ladi — qayta chizilganda joyi saqlanadi
        const prevBoard = root.querySelector('.v2-page > .v2-kanban');
        const keep = prevBoard ? [prevBoard.scrollLeft, prevBoard.scrollTop] : null;
        root.innerHTML = `<div class="v2-page">${tabsHtml('leads')}${toolbar()}${boardHtml()}</div>`;
        if (keep) { const nb = root.querySelector('.v2-page > .v2-kanban'); if (nb) { nb.scrollLeft = keep[0]; nb.scrollTop = keep[1]; } }
        bindCommon(root); bindBoard(root); bulkBar();
        if (keepSearch) { const s = root.querySelector('#v2LeadSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }

    async function refresh() {
        const pr = dateRanges().find(x => x[0] && x[0] === S.f.range); if (pr) { S.f.from = pr[2]; S.f.to = pr[3]; } // «Bugun», «Shu oy» — har safar yangi sana
        saveFilters();
        if (S.view === 'board' && !S.toifa) {
            try { if (!(await loadBoard())) return; } catch (e) { if (root) root.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        }
        if (S.toifa) await window.TwoSixV2?.loadCounts();
        paint();
    }

    function render(ctx = {}) {
        hookCloseModal();
        root = document.getElementById('leads2Root');
        S.view = ['stats', 'teams'].includes(ctx.leadsView) ? ctx.leadsView : 'board';
        if (ctx.statsKind) S.statsKind = ctx.statsKind;
        if (ctx.statsKind) S.tsPart = ctx.tsPart || 'certs';
        if (ctx.toifa) { S.course = 'english'; S.toifa = ctx.toifa; }
        if (S.view === 'board' && !S.data) paint();
        window.TwoSixV2?.loadCounts().then(() => { if (S.view === 'board' && !S.toifa && S.data) paint(); });
        refresh();
    }

    // Global qidiruvdan (v2Shell): doska qidiruvini o'rnatadi
    function search(q) {
        S.q = String(q || '').trim();
        const inp = document.getElementById('v2LeadSearch'); if (inp && inp.value !== S.q) inp.value = S.q;
        if (S.view !== 'board') S.view = 'board';
        return refresh();
    }

    // Boshqa bo'limga o'tilganda ochiq qolgan filtr paneli / lid kartasi yopiladi (avval ustida qolib ketardi)
    function closeOverlays() {
        closeDrawer();
        document.getElementById('v2Filter')?.remove();
        document.getElementById('v2FilterBg')?.remove();
    }

    window.LeadsV2 = { render, refresh, search, closeDrawer, closeOverlays, _state: S };
})();
