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
    };

    const api = (path, opts) => window.apiFetch(path, opts);
    const shell = () => window.MavrShell;
    const canStage = () => Boolean(shell()?.can('leads.stage'));
    const canDelete = () => Boolean(shell()?.can('leads.delete'));
    const STAGE_DOT = { yangi: '#27519F', urinilmoqda: '#C2410C', tashrif: '#0E7490', bekor: '#B42318', aylandi: '#15803D' };

    // Modal yopilganda doskani yangilash (eski «Lid qo'shish» va «O'quvchiga aylantirish» oynalari)
    if (typeof window.closeModal === 'function' && !window.closeModal.__v2) {
        const orig = window.closeModal;
        window.closeModal = function () { const r = orig.apply(this, arguments); const f = window.__v2AfterModal; window.__v2AfterModal = null; if (f) setTimeout(f, 300); return r; };
        window.closeModal.__v2 = true;
    }

    function managers() {
        const list = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        return (list || []).filter(e => /^sotuv[-_]menejeri$/.test(String(e.role || '')));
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

    function tabsHtml(active) {
        const items = shell()?.salesTabs() || [];
        if (items.length < 2) return '';
        return `<div class="g v2-tabs" role="tablist">${items.map(id => `<a href="#" role="tab" aria-selected="${id === active}" data-v2-go="${id}" class="${id === active ? 'on' : ''}">${esc(MENU.ITEMS[id].label)}</a>`).join('')}</div>`;
    }

    const courseLabel = id => (ST.COURSES.find(c => c.id === id) || ST.COURSES[1]).label;
    const toifaLabel = id => (TS.CATEGORIES.find(c => c.id === id) || TS.CATEGORIES[0]).label;
    function dropdown(key, label, value, options, note) {
        return `<div class="v2-dd" data-dd="${key}"><button type="button" class="g v2-sel" aria-haspopup="listbox" aria-expanded="false"><small>${esc(label)}</small>${esc(value)}<span class="c">▾</span></button>
            <div role="listbox" class="g v2-dd-menu">${options.map(o => `<div role="option" tabindex="0" data-v="${esc(o.id)}" class="${o.on ? 'on' : ''}" aria-selected="${o.on}"><span>${esc(o.label)}</span><span>${o.on ? '✓' : esc(o.n ?? '')}</span></div>`).join('')}${note ? `<div class="note">${esc(note)}</div>` : ''}</div></div>`;
    }
    function toolbar() {
        const cc = S.data?.courseCounts || {};
        const total = Object.values(cc).reduce((a, b) => a + b, 0);
        const n = filterCount() + (S.toifa && S.q ? 1 : 0);
        const tcc = window.TwoSixV2?.catCounts() || {};
        const courseDd = dropdown('course', 'Kurs', courseLabel(S.course), ST.COURSES.map(c => ({ id: c.id, label: c.label, on: c.id === S.course, n: S.data ? (c.id ? (cc[c.id] || 0) : total) : '—' })), 'Sahifa doim Ingliz tilidan ochiladi');
        const toifaDd = S.course === 'english' || S.toifa ? dropdown('toifa', 'Toifa', toifaLabel(S.toifa), TS.CATEGORIES.map(c => ({ id: c.id, label: c.label, on: c.id === S.toifa, n: c.id ? (tcc[c.id] ?? '—') : '' }))) : '';
        const modes = S.toifa ? `<div class="g v2-tabs" style="align-self:auto;flex-wrap:nowrap">${[['kanban', '▥ Kanban'], ['table', '▦ Jadval']].map(([m, l]) => `<button type="button" data-mode="${m}" class="${S.mode === m ? 'on' : ''}" style="height:34px">${l}</button>`).join('')}</div>` : '';
        const add = canStage() ? `<button type="button" class="v2-primary" id="v2AddLead">${shell().svg('plus', 18)}${S.toifa ? "O'quvchi" : 'Lid'}</button>` : '';
        return `<div class="v2-row">${courseDd}${toifaDd}<span style="flex:1"></span>
            ${S.toifa ? '' : `<input class="g v2-input" type="search" id="v2LeadSearch" placeholder="Ism yoki telefon" value="${esc(S.q)}" aria-label="Lid qidirish" style="width:220px;min-width:0;height:40px;border-radius:13px">`}
            ${modes}<button type="button" class="g v2-btn" id="v2FilterBtn">Filtr${n ? `<span class="n">${n}</span>` : ''}<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M6 9l6 6 6-6"/></svg></button>${add}</div>`;
    }

    // Lid kartasi (D-S1a2): nom + izoh, oxirgi izoh qatori, menejer · vaqt. Avatar va «→» yo'q.
    function card(it) {
        const meta = [it.phone || null, it.source || null].filter(Boolean).join(' · ') || '—';
        // Issiq/Iliq/Sovuq (D-S1a2): oxirgi harakatdan beri — <24 soat issiq, <3 kun iliq, aks holda sovuq
        const idle = (Date.now() - new Date(it.updatedAt || it.createdAt || 0).getTime()) / 36e5;
        const temp = idle < 24 ? ['red', 'Issiq'] : idle < 72 ? ['amber', 'Iliq'] : ['cyan', 'Sovuq'];
        const reason = it.stage === 'bekor' ? `<span class="v2-tag red">${esc(it.cancelReason || '—')}</span>` : `<span class="v2-tag ${temp[0]}">${temp[1]}</span>`;
        return `<article class="g v2-card" tabindex="0" draggable="${canStage()}" data-lead="${esc(it.id)}">
            <div class="t"><div><b>${esc(it.name || '—')}</b><small>${esc(meta)}</small></div>${reason}</div>
            <div class="c"><span>${it.lastComment ? esc(it.lastComment) : 'Izoh yo\'q'}</span></div>
            <div class="m"><span style="flex:1">${esc(managerName(it.managerId))}</span><time>${esc(timeLabel(it.createdAt))}</time></div>
        </article>`;
    }
    function column(col) {
        const more = col.count - col.items.length;
        return `<section class="v2-col" data-stage="${col.id}" aria-label="${esc(col.label)}">
            <div class="g v2-col-h"><span class="dot" style="background:${STAGE_DOT[col.id]}"></span><b>${esc(col.label)}</b><span class="n">${col.count}</span></div>
            <div class="v2-col-list">${col.items.map(card).join('') || '<div class="v2-empty">Lid yo\'q</div>'}</div>
            ${more > 0 ? `<button type="button" class="v2-more" data-more="${col.id}">+ yana ${more} ta</button>` : ''}
        </section>`;
    }
    function boardHtml() {
        if (!S.data) return '<div class="v2-empty">Yuklanmoqda…</div>';
        if (S.f.converted) return `<div class="v2-kanban">${column({ ...S.data.columns[0], label: ST.LABELS.aylandi })}</div>`;
        return `<div class="v2-kanban">${S.data.columns.map(column).join('')}</div>`;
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
    async function loadMore(stage) {
        const col = S.data.columns.find(c => c.id === stage);
        const r = await api('/api/leads/board?' + query({ stage, offset: col.items.length, limit: PAGE, meta: '0' }));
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
    async function setStage(id, stage, reason) {
        const it = findItem(id);
        await api(`/api/leads/${encodeURIComponent(id)}/stage`, { method: 'POST', body: JSON.stringify({ stage, reason, updatedAt: it?.updatedAt }) });
        window.showMiniToast?.(stage === 'bekor' ? 'Lid bekor qilindi' : `Bosqich: ${ST.LABELS[stage]}`);
        await refresh();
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
    async function moveTo(id, stage) {
        try {
            if (stage === 'bekor') { const r = await askReason(); if (!r) return; await setStage(id, stage, r); }
            else await setStage(id, stage);
        } catch (e) { window.showMiniToast?.(e.message || 'Saqlanmadi'); await refresh(); }
    }

    function openLead(id) {
        const it = findItem(id);
        if (!it) return;
        const converted = it.stage === 'aylandi';
        const local = typeof window.getLeadById === 'function' ? window.getLeadById(it.language, it.id) : null;
        const body = `<div style="display:flex;flex-direction:column;gap:10px">
            <div style="color:#4A5873;font-size:13.5px">${esc([it.phone, it.source, courseLabel(it.language), managerName(it.managerId)].filter(Boolean).join(' · ') || '—')}</div>
            <div style="font-size:13.5px;background:rgba(22,35,59,.04);border-radius:12px;padding:10px">Oxirgi izoh: ${esc(it.lastComment || '—')}</div>
            ${converted ? `<div style="font-weight:700;color:#15803D">${esc(ST.LABELS.aylandi)}</div>` : `
            <div style="font-size:11px;font-weight:700;letter-spacing:.06em;color:#4A5873">BOSQICH</div>
            <div class="v2-pick">${ST.STAGES.map(s => `<button type="button" data-pick="${s.id}" class="${s.id === it.stage ? 'on' : ''}" ${canStage() ? '' : 'disabled'}>${esc(s.label)}</button>`).join('')}</div>
            ${it.stage === 'bekor' ? `<div style="font-size:13px">Sabab: <b>${esc(it.cancelReason || '—')}</b></div>` : ''}`}
        </div>`;
        const foot = [
            canDelete() && !converted ? '<button type="button" class="btn-ghost" id="v2LeadDel" style="color:#B42318">O\'chirish</button>' : '',
            !converted && shell()?.can('leads.convert') ? `<button type="button" class="btn-primary-sm" id="v2LeadConvert" ${local ? '' : 'disabled title="Lid ma\'lumoti yuklanmagan"'}>O'quvchiga aylantirish</button>` : '',
            '<button type="button" class="btn-ghost" id="v2LeadClose">Yopish</button>',
        ].join('');
        window.openModal(esc(it.name || 'Lid'), body, foot);
        document.getElementById('v2LeadClose').onclick = () => window.closeModal();
        document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { if (b.dataset.pick !== it.stage) { window.closeModal(); moveTo(id, b.dataset.pick); } });
        const conv = document.getElementById('v2LeadConvert');
        if (conv) conv.onclick = () => { window.closeModal(); window.__v2AfterModal = () => refresh(); window.openCanonicalPromotionModal(it.language, it.id); };
        const del = document.getElementById('v2LeadDel');
        if (del) del.onclick = async () => {
            if (!confirm(`«${it.name}» lidini o'chirasizmi? (arxivdan tiklash mumkin)`)) return;
            try { await api(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' }); window.closeModal(); window.showMiniToast?.("Lid o'chirildi"); refresh(); }
            catch (e) { window.showMiniToast?.(e.message); }
        };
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
                <h4>Lid turi</h4><div class="v2-chips">${[['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo']].map(([v, l]) => chip('type', v, l)).join('')}</div>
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
        const kinds = [['umumiy', 'Umumiy (hamma lidlar)'], ['2+6', '2+6 dasturi'], ['schools', 'Muassasalar']];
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
                else S.toifa = o.dataset.v;
                refresh();
            });
        });
        if (!document.body.dataset.v2DdClose) { document.body.dataset.v2DdClose = '1'; document.addEventListener('click', () => document.querySelectorAll('[data-dd].open').forEach(x => x.classList.remove('open'))); }
        const s = el.querySelector('#v2LeadSearch');
        if (s) { let t; s.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.q = s.value.trim(); refresh(); }, 300); }; }
        el.querySelector('#v2FilterBtn')?.addEventListener('click', () => S.toifa ? window.TwoSixV2?.openFilter({ q: S.q, onQ: q => { S.q = q; } }) : openFilter());
        el.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { S.mode = b.dataset.mode; paint(); });
        el.querySelector('#v2AddLead')?.addEventListener('click', () => { window.__v2AfterModal = () => refresh(); window.openAddLeadModal?.(); });
        el.querySelectorAll('[data-sk]').forEach(b => b.onclick = () => { S.statsKind = b.dataset.sk; if (S.statsKind === 'schools') return shell().go('schools'); paint(); });
    }
    function bindBoard(el) {
        el.querySelectorAll('[data-lead]').forEach(c => {
            c.onclick = () => openLead(c.dataset.lead);
            c.onkeydown = e => { if (e.key === 'Enter') openLead(c.dataset.lead); };
            c.ondragstart = e => { e.dataTransfer.setData('text/plain', c.dataset.lead); e.dataTransfer.effectAllowed = 'move'; };
        });
        el.querySelectorAll('[data-more]').forEach(b => b.onclick = async () => { b.disabled = true; await loadMore(b.dataset.more); paint(); });
        if (!canStage()) return;
        el.querySelectorAll('.v2-col').forEach(col => {
            col.ondragover = e => { e.preventDefault(); col.classList.add('drop'); };
            col.ondragleave = () => col.classList.remove('drop');
            col.ondrop = e => {
                e.preventDefault(); col.classList.remove('drop');
                const id = e.dataTransfer.getData('text/plain');
                const it = findItem(id);
                if (it && it.stage !== col.dataset.stage && it.stage !== 'aylandi') moveTo(id, col.dataset.stage);
            };
        });
    }

    async function paint() {
        if (!root) return;
        const keepSearch = document.activeElement?.id === 'v2LeadSearch';
        document.body.classList.toggle('v2-leads-board', S.view === 'board'); // «Onlayn ofis» tugmasi faqat shu yerda (D-K9b)
        if (S.view === 'stats') {
            shell().setTitle("Sotuv bo'limi", S.statsKind === '2+6' ? "Yordamchi ustozlar yechgan testlar → sertifikat zaxirasi → o'quvchilar" : "Voronka — lid biriktirilgan kun bo'yicha");
            const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
            const fb = (t, id = '') => `<button type="button" class="g" ${id ? `id="${id}"` : ''} style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${t}${chev}</button>`;
            const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
            const filt = `<div style="display: flex; gap: 8px">${fb('Barcha menejerlar', 'v2FilterBtn')}${fb(`Sana: ${MON[new Date().getMonth()]}`)}${fb('Hisob: biriktirilgan kun')}</div>`;
            root.innerHTML = `<div class="v2-page">${tabsHtml('stats')}${statsKindChips()}${S.statsKind === 'umumiy' ? filt : ''}<div id="v2Body" style="display:grid;gap:14px"><div class="v2-empty">Yuklanmoqda…</div></div></div>`;
            bindCommon(root);
            const body = root.querySelector('#v2Body');
            try { body.innerHTML = S.statsKind === '2+6' ? await window.TwoSixV2.statsHtml(S.tsPart || 'certs') : await statsHtml(); window.TwoSixV2?.bindStats?.(body);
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
        root.innerHTML = `<div class="v2-page">${tabsHtml('leads')}${toolbar()}${boardHtml()}</div>`;
        bindCommon(root); bindBoard(root);
        if (keepSearch) { const s = root.querySelector('#v2LeadSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }

    async function refresh() {
        if (S.view === 'board' && !S.toifa) {
            try { if (!(await loadBoard())) return; } catch (e) { if (root) root.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        }
        if (S.toifa) await window.TwoSixV2?.loadCounts();
        paint();
    }

    function render(ctx = {}) {
        root = document.getElementById('leads2Root');
        S.view = ['stats', 'teams'].includes(ctx.leadsView) ? ctx.leadsView : 'board';
        if (ctx.statsKind) S.statsKind = ctx.statsKind;
        if (ctx.statsKind) S.tsPart = ctx.tsPart || 'certs';
        if (ctx.toifa) { S.course = 'english'; S.toifa = ctx.toifa; }
        if (S.view === 'board' && !S.data) paint();
        window.TwoSixV2?.loadCounts().then(() => { if (S.view === 'board' && !S.toifa && S.data) paint(); });
        refresh();
    }

    window.LeadsV2 = { render, refresh, _state: S };
})();
