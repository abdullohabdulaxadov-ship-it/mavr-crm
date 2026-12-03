// Mavr CRM V2 — Lidlar (A2 Kanban, D-S1a2), Statistika voronkasi va Jamoalar (desktop).
// Ma'lumot serverdan sahifalab olinadi (/api/leads/board) — 3000+ lidda ham ekran qotmaydi.
(function () {
    'use strict';
    const ST = window.MAVR_LEAD_STAGES;
    const MENU = window.MAVR_ROLE_MENU;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const PAGE = 30;

    const S = {
        view: 'board', course: ST.DEFAULT_COURSE, q: '',
        f: { manager: [], source: [], type: [], reason: [], from: '', to: '', converted: false },
        data: null, reasons: null, loadSeq: 0, lastMs: null,
    };

    const api = (path, opts) => window.apiFetch(path, opts);
    const shell = () => window.MavrShell;
    const canStage = () => Boolean(shell()?.can('leads.stage'));
    const canDelete = () => Boolean(shell()?.can('leads.delete'));

    function managers() {
        const list = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        return (list || []).filter(e => /^sotuv[-_]menejeri$/.test(String(e.role || '')));
    }
    function managerName(id) {
        if (!id) return '—';
        const e = (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : []).find(x => String(x.id) === String(id));
        return e?.name || '—';
    }
    function timeLabel(v) {
        if (!v) return '—';
        const d = new Date(v); if (isNaN(d)) return '—';
        const today = new Date(); const sameDay = d.toDateString() === today.toDateString();
        return sameDay ? d.toTimeString().slice(0, 5) : d.toLocaleDateString('uz-UZ', { day: '2-digit', month: '2-digit' });
    }

    function query(extra = {}) {
        const p = new URLSearchParams();
        p.set('course', S.course);
        if (S.q) p.set('q', S.q);
        const f = S.f;
        if (f.manager.length) p.set('manager', f.manager.join(','));
        if (f.source.length) p.set('source', f.source.join(','));
        if (f.type.length) p.set('type', f.type.join(','));
        if (f.reason.length) p.set('reason', f.reason.join(','));
        if (f.from) p.set('from', f.from);
        if (f.to) p.set('to', f.to);
        Object.entries(extra).forEach(([k, v]) => p.set(k, v));
        return p.toString();
    }
    const filterCount = () => ['manager', 'source', 'type', 'reason'].reduce((a, k) => a + S.f[k].length, 0) + (S.f.from || S.f.to ? 1 : 0) + (S.f.converted ? 1 : 0);

    // ── Sarlavha va bo'lim tablari ───────────────────────────────────────────
    const SALES_ITEMS = ['leads', 'stats', 'rating', 'books', 'schools', 'plan', 'teams', 'team', 'debtors', 'scripts'];
    function head(title, sub, active) {
        const items = (shell()?.allowedItems() || []).filter(id => SALES_ITEMS.includes(id));
        return `<div class="v2-head"><h1>${esc(title)}</h1><p>${esc(sub)}</p></div>
            ${items.length > 1 ? `<nav class="v2-seg v2-glass" aria-label="Sotuv bo'limlari">${items.map(id => `<button type="button" data-v2-go="${id}" class="${id === active ? 'on' : ''}">${esc(MENU.ITEMS[id].label)}</button>`).join('')}</nav>` : ''}`;
    }

    // ── Doska ────────────────────────────────────────────────────────────────
    function courseLabel(id) { return (ST.COURSES.find(c => c.id === id) || ST.COURSES[1]).label; }
    function toolbar() {
        const cc = S.data?.courseCounts || {};
        const total = Object.values(cc).reduce((a, b) => a + b, 0);
        const n = filterCount();
        return `<div class="v2-bar">
            <div class="v2-dd" id="v2CourseDd"><button type="button" aria-haspopup="listbox" aria-expanded="false"><small>KURS</small><b>${esc(courseLabel(S.course))}</b> ▾</button>
                <div class="v2-dd-menu" role="listbox">${ST.COURSES.map(c => `<button type="button" role="option" data-course="${c.id}" class="${c.id === S.course ? 'on' : ''}" aria-selected="${c.id === S.course}">${esc(c.label)}<span>${S.data ? (c.id ? (cc[c.id] || 0) : total) : '—'}</span></button>`).join('')}
                <div class="note">Sahifa doim Ingliz tilidan ochiladi</div></div></div>
            <input class="v2-input" type="search" id="v2LeadSearch" placeholder="Ism yoki telefon" value="${esc(S.q)}" aria-label="Lid qidirish">
            <button type="button" class="v2-btn" id="v2FilterBtn">Filtr${n ? ` <span class="n">${n}</span>` : ''}</button>
            <span style="margin-left:auto;font-size:12.5px;color:#4B5870" id="v2LeadsMeta">${S.lastMs != null ? `Yuklandi: ${S.lastMs} ms` : ''}</span>
        </div>`;
    }

    function card(it) {
        const meta = [it.phone || null, it.source || null, managerName(it.managerId)].filter(Boolean).join(' · ');
        return `<button type="button" class="v2-card" draggable="${canStage()}" data-lead="${esc(it.id)}" data-stage="${it.stage}" data-updated="${esc(it.updatedAt || '')}">
            <div class="t"><b>${esc(it.name || '—')}</b><time>${esc(timeLabel(it.createdAt))}</time></div>
            <div class="s">${esc(meta || '—')}</div>
            <div class="c">${it.lastComment ? 'Izoh: ' + esc(it.lastComment) : 'Izoh: —'}</div>
            ${it.stage === 'bekor' ? `<span class="r">${esc(it.cancelReason || '—')}</span>` : ''}
        </button>`;
    }

    function column(col) {
        const more = col.count > col.items.length;
        return `<section class="v2-col" data-stage="${col.id}" aria-label="${esc(col.label)}">
            <header class="v2-col-h v2-glass"><b>${esc(col.label)}</b><span class="n">${col.count}</span></header>
            <div class="v2-col-list">${col.items.map(card).join('') || '<div class="v2-empty">Lid yo\'q</div>'}</div>
            ${more ? `<button type="button" class="v2-more" data-more="${col.id}">Yana yuklash (${col.count - col.items.length})</button>` : ''}
        </section>`;
    }

    function boardHtml() {
        if (!S.data) return '<div class="v2-empty">Yuklanmoqda…</div>';
        if (S.f.converted) {
            const c = S.data.columns[0];
            return `<div class="v2-kanban" style="grid-template-columns:minmax(260px,420px)">${column({ ...c, label: ST.LABELS.aylandi })}</div>`;
        }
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

    // Bekor — sabab majburiy
    async function askReason(id) {
        const reasons = await getReasons();
        return new Promise(resolve => {
            window.openModal('Bekor qilish sababi',
                `<div class="form-group"><label for="v2Reason">Sabab (majburiy)</label><select id="v2Reason" class="form-control" required><option value="">— tanlang —</option>${reasons.map(r => `<option>${esc(r)}</option>`).join('')}</select></div><p id="v2ReasonErr" role="alert" style="color:#B91C1C;font-size:13px"></p>`,
                '<button type="button" class="btn-ghost" id="v2ReasonNo">Bekor qilish</button><button type="button" class="btn-primary-sm" id="v2ReasonOk">Saqlash</button>');
            document.getElementById('v2ReasonNo').onclick = () => { window.closeModal(); resolve(null); };
            document.getElementById('v2ReasonOk').onclick = () => {
                const v = document.getElementById('v2Reason').value;
                if (!v) { document.getElementById('v2ReasonErr').textContent = 'Sabab tanlanishi shart'; return; }
                window.closeModal(); resolve(v);
            };
            void id;
        });
    }

    async function moveTo(id, stage) {
        try {
            if (stage === 'bekor') { const r = await askReason(id); if (!r) return; await setStage(id, stage, r); }
            else await setStage(id, stage);
        } catch (e) { window.showMiniToast?.(e.message || 'Saqlanmadi'); await refresh(); }
    }

    // Lid kartasi (modal): bosqich, o'quvchiga aylantirish, o'chirish
    function openLead(id) {
        const it = findItem(id);
        if (!it) return;
        const converted = it.stage === 'aylandi';
        const local = typeof window.getLeadById === 'function' ? window.getLeadById(it.language, it.id) : null;
        const body = `<div style="display:flex;flex-direction:column;gap:10px">
            <div><b style="font-size:18px">${esc(it.name)}</b><div style="color:#4B5870;font-size:13.5px">${esc([it.phone, it.source, courseLabel(it.language), managerName(it.managerId)].filter(Boolean).join(' · ') || '—')}</div></div>
            <div style="font-size:13.5px;background:rgba(22,35,59,.05);border-radius:12px;padding:10px">Oxirgi izoh: ${esc(it.lastComment || '—')}</div>
            ${converted ? `<div style="font-weight:700;color:#15803D">${esc(ST.LABELS.aylandi)}</div>` : `
            <div style="font-size:12px;font-weight:700;letter-spacing:.6px;color:#4B5870">BOSQICH</div>
            <div class="v2-stage-pick">${ST.STAGES.map(s => `<button type="button" data-pick="${s.id}" class="${s.id === it.stage ? 'on' : ''}" ${canStage() ? '' : 'disabled'}>${esc(s.label)}</button>`).join('')}</div>
            ${it.stage === 'bekor' ? `<div style="font-size:13px">Sabab: <b>${esc(it.cancelReason || '—')}</b></div>` : ''}`}
        </div>`;
        const foot = [
            canDelete() && !converted ? '<button type="button" class="btn-ghost" id="v2LeadDel" style="color:#B91C1C">O\'chirish</button>' : '',
            !converted && shell()?.can('leads.convert') ? `<button type="button" class="btn-primary-sm" id="v2LeadConvert" ${local ? '' : 'disabled title="Lid ma\'lumoti yuklanmagan"'}>O'quvchiga aylantirish</button>` : '',
            '<button type="button" class="btn-ghost" id="v2LeadClose">Yopish</button>',
        ].join('');
        window.openModal(esc(it.name || 'Lid'), body, foot);
        document.getElementById('v2LeadClose').onclick = () => window.closeModal();
        document.querySelectorAll('[data-pick]').forEach(b => b.onclick = () => { if (b.dataset.pick !== it.stage) { window.closeModal(); moveTo(id, b.dataset.pick); } });
        const conv = document.getElementById('v2LeadConvert');
        if (conv) conv.onclick = () => { window.closeModal(); window.openCanonicalPromotionModal(it.language, it.id); };
        const del = document.getElementById('v2LeadDel');
        if (del) del.onclick = async () => {
            if (!confirm(`«${it.name}» lidini o'chirasizmi? (arxivdan tiklash mumkin)`)) return;
            try { await api(`/api/leads/${encodeURIComponent(id)}`, { method: 'DELETE' }); window.closeModal(); window.showMiniToast?.("Lid o'chirildi"); refresh(); }
            catch (e) { window.showMiniToast?.(e.message); }
        };
    }

    // ── Filtr paneli (barcha filtrlar shu yerda) ─────────────────────────────
    function openFilter() {
        const draft = JSON.parse(JSON.stringify(S.f));
        const chip = (group, val, label) => `<button type="button" class="v2-chip ${draft[group].includes(val) ? 'on' : ''}" data-fg="${group}" data-fv="${esc(val)}">${esc(label)}</button>`;
        const iso = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
        const today = new Date();
        const week = new Date(today); week.setDate(today.getDate() - ((today.getDay() + 6) % 7));
        const month = new Date(today.getFullYear(), today.getMonth(), 1);
        const ranges = [['Bugun', iso(today)], ['Shu hafta', iso(week)], ['Shu oy', iso(month)]];
        const render = async () => {
            const reasons = await getReasons().catch(() => []);
            const ms = managers();
            const root = document.getElementById('v2Filter');
            root.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b style="font-size:18px">Filtr</b><button type="button" class="v2-btn" data-fclose aria-label="Yopish">✕</button></div>
                <h4>Menejer</h4><div class="v2-chips">${ms.map(m => chip('manager', String(m.id), m.name)).join('')}${chip('manager', '-', 'Biriktirilmagan')}</div>
                <h4>Manba</h4><div class="v2-chips">${(S.data?.sources || []).map(s => chip('source', s, s)).join('') || '<span class="v2-empty">—</span>'}</div>
                <h4>Lid turi</h4><div class="v2-chips">${[['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo']].map(([v, l]) => chip('type', v, l)).join('')}</div>
                <h4>Bekor sababi</h4><div class="v2-chips">${reasons.map(r => chip('reason', r, r)).join('')}</div>
                <h4>Holat</h4><div class="v2-chips"><button type="button" class="v2-chip ${draft.converted ? 'on' : ''}" data-fconv>${esc(ST.LABELS.aylandi)}</button></div>
                <h4>Sana</h4><div class="v2-chips">${ranges.map(([l, v]) => `<button type="button" class="v2-chip ${draft.from === v && !draft.to ? 'on' : ''}" data-frange="${v}">${l}</button>`).join('')}</div>
                <div style="display:flex;gap:8px;margin-top:6px"><input type="date" class="v2-input" style="min-width:0;flex:1" data-fdate="from" value="${esc(draft.from)}" aria-label="Dan"><input type="date" class="v2-input" style="min-width:0;flex:1" data-fdate="to" value="${esc(draft.to)}" aria-label="Gacha"></div>
                <div class="foot"><button type="button" class="v2-btn" data-freset>Tozalash</button><button type="button" class="v2-btn p" data-fapply>Ko'rsatish</button></div>`;
            root.querySelectorAll('[data-fg]').forEach(b => b.onclick = () => { const a = draft[b.dataset.fg]; const v = b.dataset.fv; const i = a.indexOf(v); if (i >= 0) a.splice(i, 1); else a.push(v); render(); });
            root.querySelector('[data-fconv]').onclick = () => { draft.converted = !draft.converted; render(); };
            root.querySelectorAll('[data-frange]').forEach(b => b.onclick = () => { draft.from = draft.from === b.dataset.frange && !draft.to ? '' : b.dataset.frange; draft.to = ''; render(); });
            root.querySelectorAll('[data-fdate]').forEach(i => i.onchange = () => { draft[i.dataset.fdate] = i.value; });
            root.querySelector('[data-freset]').onclick = () => { Object.assign(draft, { manager: [], source: [], type: [], reason: [], from: '', to: '', converted: false }); render(); };
            root.querySelector('[data-fapply]').onclick = () => { S.f = draft; close(); refresh(); };
            root.querySelector('[data-fclose]').onclick = close;
        };
        const close = () => { document.getElementById('v2Filter')?.remove(); document.getElementById('v2FilterBg')?.remove(); };
        close();
        document.body.insertAdjacentHTML('beforeend', '<div class="v2-filter-bg" id="v2FilterBg"></div><aside class="v2-filter" id="v2Filter" role="dialog" aria-label="Filtr"></aside>');
        document.getElementById('v2FilterBg').onclick = close;
        render();
    }

    // ── Statistika voronkasi ─────────────────────────────────────────────────
    async function statsHtml() {
        const f = await api('/api/leads/funnel?' + query());
        const max = Math.max(1, f.total);
        const pct = (a, b) => b ? Math.round(a / b * 100) + '%' : '—';
        return `<div class="v2-funnel v2-glass">
            <b style="font-size:17px">Voronka · ${esc(courseLabel(S.course))}</b>
            ${f.steps.map((s, i) => `<div class="v2-fstep"><span>${esc(s.label)}</span><div><div class="bar" style="width:${Math.max(1, s.count / max * 100)}%"></div></div><span class="v">${s.count} <small style="color:#4B5870;font-weight:500">${i ? pct(s.count, f.steps[i - 1].count) : ''}</small></span></div>`).join('')}
            <div class="v2-fstep drop"><span>${esc(f.dropped.label)}</span><div><div class="bar" style="width:${Math.max(1, f.dropped.count / max * 100)}%"></div></div><span class="v">${f.dropped.count} <small style="color:#4B5870;font-weight:500">${pct(f.dropped.count, f.total)}</small></span></div>
        </div>
        <div class="v2-funnel v2-glass"><b>Chiqib ketish sabablari</b>
            <div class="v2-reasons">${f.dropped.reasons.map(r => `<span>${esc(r.reason)}</span><b>${r.count}</b>`).join('') || '<span>—</span><b></b>'}</div></div>`;
    }

    // ── Jamoalar (ROP → sotuv menejerlari) ───────────────────────────────────
    async function teamsHtml() {
        const r = await api('/api/leads/teams');
        const emps = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        const rops = emps.filter(e => e.role === 'rop');
        const ms = managers();
        const isAdmin = shell()?.roleKey === 'admin';
        if (!isAdmin) {
            const entries = Object.entries(r.teams || {});
            if (!entries.length) return `<div class="v2-placeholder v2-glass"><b>—</b>${r.unconfigured ? 'Jamoalar hali sozlanmagan' : "Jamoa ma'lumoti yo'q"}</div>`;
            return entries.map(([rop, ids]) => `<div class="v2-funnel v2-glass"><b>${esc(managerName(rop))}</b>${ids.map(id => `<div>${esc(managerName(id))}</div>`).join('') || '<div>—</div>'}</div>`).join('');
        }
        const teams = r.teams || {};
        return `<div class="v2-funnel v2-glass"><b>ROP jamoalari</b><p style="margin:0;color:#4B5870;font-size:13.5px">Har bir sotuv menejeri bitta ROP jamoasida. ROP faqat o'z jamoasi lidlarini ko'radi.</p>
            ${rops.map(rp => `<div style="border-top:1px solid rgba(22,35,59,.08);padding-top:10px"><b>${esc(rp.name)}</b><div class="v2-chips" style="margin-top:6px">${ms.map(m => `<button type="button" class="v2-chip ${(teams[rp.id] || []).includes(String(m.id)) ? 'on' : ''}" data-team="${esc(rp.id)}" data-member="${esc(m.id)}">${esc(m.name)}</button>`).join('') || '—'}</div></div>`).join('') || '<div>—</div>'}
            <div><button type="button" class="v2-btn p" id="v2TeamsSave">Saqlash</button></div></div>`;
    }
    function bindTeams(root) {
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

    // ── Chizish ──────────────────────────────────────────────────────────────
    let root = null;
    function bindCommon(el) {
        el.querySelectorAll('[data-v2-go]').forEach(b => b.onclick = () => shell().go(b.dataset.v2Go));
        const dd = el.querySelector('#v2CourseDd');
        if (dd) {
            const btn = dd.querySelector(':scope > button');
            btn.onclick = e => { e.stopPropagation(); const o = dd.classList.toggle('open'); btn.setAttribute('aria-expanded', String(o)); };
            dd.querySelectorAll('[data-course]').forEach(b => b.onclick = () => { S.course = b.dataset.course; dd.classList.remove('open'); refresh(); });
            document.addEventListener('click', () => dd.classList.remove('open'), { once: true });
        }
        const s = el.querySelector('#v2LeadSearch');
        if (s) { let t; s.oninput = () => { clearTimeout(t); t = setTimeout(() => { S.q = s.value.trim(); refresh(true); }, 300); }; }
        el.querySelector('#v2FilterBtn')?.addEventListener('click', openFilter);
    }

    function bindBoard(el) {
        el.querySelectorAll('[data-lead]').forEach(c => {
            c.onclick = () => openLead(c.dataset.lead);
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
        if (S.view === 'stats') {
            root.innerHTML = `<div class="v2-page">${head('Statistika', 'Lidlar voronkasi va chiqib ketish sabablari', 'stats')}${toolbar()}<div id="v2Body"><div class="v2-empty">Yuklanmoqda…</div></div></div>`;
            bindCommon(root);
            try { root.querySelector('#v2Body').innerHTML = await statsHtml(); } catch (e) { root.querySelector('#v2Body').innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
            return;
        }
        if (S.view === 'teams') {
            const active = (shell()?.allowedItems() || []).includes('team') ? 'team' : 'teams';
            root.innerHTML = `<div class="v2-page">${head(MENU.ITEMS[active].label, 'ROP va sotuv menejerlari', active)}<div id="v2Body"><div class="v2-empty">Yuklanmoqda…</div></div></div>`;
            bindCommon(root);
            try { const b = root.querySelector('#v2Body'); b.innerHTML = await teamsHtml(); bindTeams(b); } catch (e) { root.querySelector('#v2Body').innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
            return;
        }
        root.innerHTML = `<div class="v2-page">${head('Lidlar', canStage() ? 'Voronka · bosqichlar orasida sudrab o\'tkazish' : "Faqat ko'rish", 'leads')}${toolbar()}${boardHtml()}</div>`;
        bindCommon(root); bindBoard(root);
        if (keepSearch) { const s = root.querySelector('#v2LeadSearch'); s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }

    async function refresh() {
        if (S.view === 'board') {
            try { if (!(await loadBoard())) return; } catch (e) { if (root) root.innerHTML = `<div class="v2-placeholder v2-glass"><b>—</b>${esc(e.message)}</div>`; return; }
        }
        paint();
    }

    function render(ctx = {}) {
        root = document.getElementById('leads2Root');
        S.view = ['stats', 'teams'].includes(ctx.leadsView) ? ctx.leadsView : 'board';
        if (S.view === 'board' && !S.data) paint();
        refresh();
    }

    window.LeadsV2 = { render, refresh, _state: S };
})();
