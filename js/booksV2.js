// Mavr CRM V2 — Kitoblar (desktop): D-S3 (Sotuv · Kitoblar) va D-R4b (Qabulxona · Kitob puli qabul qilish).
// Oqim: menejer pulni oladi → «Qabulxonaga topshirdim» → qabulxona «Qabul qildim» (kassa + chek) / «Mos emas» → «Kitob berildi».
(function () {
    'use strict';
    const TS = window.MAVR_TWOSIX;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const fmt = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
    const partLabel = id => TS.BOOK_PARTS.find(p => p.id === id)?.label || id;
    const COVER = { p1: 'linear-gradient(160deg,#27519F,#16233B)', p2: 'linear-gradient(160deg,#0E7490,#164E63)', p3: 'linear-gradient(160deg,#7C3AED,#3B0764)', p4: 'linear-gradient(160deg,#C2410C,#431407)' };
    const S = { tab: 'waiting', part: '', manager: '', state: '', data: null };
    const when = v => { if (!v) return '—'; const d = new Date(v); const t = d.toTimeString().slice(0, 5); const days = Math.floor((Date.now() - d) / 864e5); return days === 0 ? `bugun ${t}` : days === 1 ? `kecha ${t}` : `${days} kun oldin`; };
    const waitL = n => n == null ? '—' : n === 0 ? 'bugun' : `${n} kun`;

    function stateCell(r) {
        if (r.state === 'tolanmagan') return '<span class="v2-tag red">Toʻlanmagan</span>';
        if (r.state === 'menejerda') return `<span class="v2-tag red" style="background:rgba(194,65,12,.12);color:#C2410C">Menejerda · ${fmt(r.amount)}</span>`;
        if (r.state === 'topshirildi') return `<span class="v2-tag amber">Topshirildi · ${fmt(r.amount)}</span>`;
        if (r.state === 'qabul') return '<span class="v2-tag green">Qabulxonada ✓</span>';
        return '<span class="v2-tag grey">Berildi</span>';
    }
    function actionCell(r, can) {
        if (r.state === 'tolanmagan') return can.take ? `<button type="button" class="v2-primary sm" data-take="${esc(r.studentId)}" data-part="${r.part}">Pul oldim</button>` : '<span style="font-size:12.5px;color:#B42318">avval 40 000</span>';
        if (r.state === 'menejerda') return `${r.rejectReason ? `<div style="font-size:12px;color:#B42318">Mos emas: ${esc(r.rejectReason)}</div>` : ''}${can.take ? `<button type="button" class="v2-primary sm" data-hand="${esc(r.orderId)}">Qabulxonaga topshirdim</button>` : `<span style="font-size:12.5px;color:#9A3412">${r.overdue ? '⚠ ' + r.waitDays + ' kun menejerda' : 'menejerda'}</span>`}`;
        if (r.state === 'topshirildi') return can.accept ? `<div style="display:flex;gap:6px"><button type="button" class="v2-primary sm" data-acc="${esc(r.orderId)}">Qabul qildim ✓</button><button type="button" class="v2-danger" data-rej="${esc(r.orderId)}">Mos emas</button></div>` : '<span style="font-size:12.5px;color:#9A3412">qabulxona tasdigʻi kutilmoqda</span>';
        if (r.state === 'qabul') return can.give ? `<button type="button" class="v2-primary sm" data-give="${esc(r.orderId)}">Kitob berildi ✓</button>` : '<span style="font-size:12.5px;color:#15803D">berishga tayyor</span>';
        return `<span style="font-size:12.5px;color:#4A5873">${when(r.givenAt)}</span>`;
    }

    async function act(fn) { try { await fn(); await load(); paint(); } catch (e) { window.showMiniToast?.(e.message); } }
    function bind(el) {
        const can = S.data.can;
        el.querySelectorAll('[data-tab]').forEach(b => b.onclick = async () => { S.tab = b.dataset.tab; await load(); paint(); });
        el.querySelectorAll('[data-fpart]').forEach(s => s.onchange = async () => { S.part = s.value; await load(); paint(); });
        el.querySelectorAll('[data-fstate]').forEach(s => s.onchange = async () => { S.state = s.value; await load(); paint(); });
        el.querySelectorAll('[data-fmgr]').forEach(s => s.onchange = async () => { S.manager = s.value; await load(); paint(); });
        el.querySelectorAll('[data-take]').forEach(b => b.onclick = () => act(() => api('/api/books/take', { method: 'POST', body: JSON.stringify({ studentId: b.dataset.take, part: b.dataset.part }) })));
        el.querySelectorAll('[data-hand]').forEach(b => b.onclick = () => act(() => api('/api/books/handover', { method: 'POST', body: JSON.stringify({ ids: [b.dataset.hand] }) })));
        el.querySelector('[data-handall]')?.addEventListener('click', () => act(() => api('/api/books/handover', { method: 'POST', body: JSON.stringify({ ids: S.data.rows.filter(r => r.state === 'menejerda').map(r => r.orderId) }) })));
        el.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => act(async () => { const r = await api(`/api/books/${b.dataset.acc}/accept`, { method: 'POST' }); showReceipt(r.receipt); }));
        el.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => { const reason = prompt('«Mos emas» sababi (majburiy):'); if (reason) act(() => api(`/api/books/${b.dataset.rej}/reject`, { method: 'POST', body: JSON.stringify({ reason }) })); });
        el.querySelectorAll('[data-give]').forEach(b => b.onclick = () => act(() => api(`/api/books/${b.dataset.give}/give`, { method: 'POST' })));
        void can;
    }
    function showReceipt(r) {
        window.openModal('Kvitansiya · kitob puli', `<div style="font-family:ui-monospace,monospace;font-size:13.5px;line-height:1.8">Mavriyat<br>Oʻquvchi: <b>${esc(r.studentName)}</b><br>Kitob: ${esc(r.item)}<br>Summa: <b>${fmt(r.amount)} soʻm</b> · naqd<br>Sana: ${esc(r.paidDate)}<br>Menejer: ${esc(r.managerName)}<br>Kassir: ${esc(r.cashierName)}<br><small>${esc(r.receiptId)}</small></div>`,
            '<button type="button" class="btn-ghost" onclick="window.print()">Chop etish</button><button type="button" class="btn-primary-sm" id="rcOk">Yopish</button>');
        document.getElementById('rcOk').onclick = () => window.closeModal();
    }

    async function load() { S.data = await api('/api/books?' + new URLSearchParams({ tab: S.tab, part: S.part, manager: S.manager, state: S.state })); }

    // D-R4b: qabulxona · kitob puli qabul qilish
    function cashHtml() {
        const d = S.data, st = d.stats;
        const queue = d.rows.filter(r => r.state === 'topshirildi');
        return `<div class="v2-kpis k3"><div class="g v2-kpi"><span class="l">Topshirilishi kutilmoqda</span><span class="v">${st.atManagers.n + st.handed.n}</span><span class="s">menejerlarda · ${fmt(st.atManagers.sum + st.handed.sum)}</span></div>
            <div class="g v2-kpi"><span class="l">Bugun qabul qilindi</span><span class="v">${st.acceptedToday ? fmt(st.acceptedToday) : '—'}</span><span class="s">kassaga</span></div>
            <div class="g v2-kpi"><span class="l">Kitob berishga tayyor</span><span class="v">${st.readyToGive || '—'}</span><span class="s">pul qabul qilingan</span></div></div>
            <div class="g v2-panel" style="padding:6px 6px 8px"><table class="v2-table" style="font-size:14px"><thead><tr>${['Menejer', "Oʻquvchi", 'Kitob', 'Summa', 'Olingan', ''].map(h => `<th style="background:transparent;color:#4A5873;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase">${h}</th>`).join('')}</tr></thead>
            <tbody>${[...queue, ...d.rows.filter(r => r.state === 'qabul')].map(r => `<tr><td class="b"><span class="v2-av" style="display:inline-grid;vertical-align:middle;margin-right:8px">${esc(initials(r.managerName))}</span>${esc(r.managerName)}</td><td>${esc(r.name)}</td><td><span class="v2-tag blue">${esc(partLabel(r.part))}</span></td><td>${fmt(r.amount)}</td><td>${esc(when(r.handedAt || r.takenAt))}</td><td>${actionCell(r, d.can)}</td></tr>`).join('') || '<tr><td colspan="6" class="v2-empty">Navbat boʻsh</td></tr>'}</tbody></table></div>
            <div class="g" style="border-radius:16px;padding:12px 14px;font-size:13px;color:#33415C">«Qabul qildim» bosilsa: kassa kirimi (kitob puli) + kvitansiya yoziladi, oʻquvchi «Kitob berishga tayyor» roʻyxatiga oʻtadi. Menejer ${TS.BOOK_HOLD_DAYS} kundan ortiq ushlab tursa — ROPʼga eslatma.</div>`;
    }

    // D-S3: Sotuv · Kitoblar
    function salesHtml() {
        const d = S.data, st = d.stats;
        const mgrs = [...new Map(d.rows.map(r => [r.managerId, r.managerName])).entries()].filter(([id]) => id);
        const tabs = [['waiting', 'Kutayotganlar'], ['given', 'Berilganlar'], ['all', 'Hammasi']];
        const mine = d.rows.filter(r => r.state === 'menejerda').length;
        return `<div class="v2-kpis"><div class="g v2-kpi"><span class="l">Kitob kutayotganlar</span><span class="v">${st.waiting}</span><span class="s">toʻlov qilgan, kitob yoʻq</span></div>
            <div class="g v2-kpi"><span class="l">Kitob puli menejerda</span><span class="v">${st.atManagers.n} · ${fmt(st.atManagers.sum)}</span><span class="s bad">qabulxonaga topshirilmagan${st.overdue ? ` · ${st.overdue} ta ${TS.BOOK_HOLD_DAYS}+ kun` : ''}</span></div>
            <div class="g v2-kpi"><span class="l">Qabulxonada</span><span class="v">${fmt(st.reception)}</span><span class="s">bugun ${fmt(st.acceptedToday)} topshirildi</span></div>
            <div class="g v2-kpi"><span class="l">Berildi (oy)</span><span class="v">${st.givenMonth}</span><span class="s">${fmt(d.price)} soʻmdan</span></div></div>
            <div class="v2-row"><div class="g v2-tabs">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" class="${S.tab === k ? 'on' : ''}">${l}</button>`).join('')}</div>
                <select class="g v2-btn" data-fpart aria-label="Qism"><option value="">Qism</option>${TS.BOOK_PARTS.map(p => `<option value="${p.id}" ${S.part === p.id ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>
                ${mgrs.length > 1 ? `<select class="g v2-btn" data-fmgr aria-label="Menejer"><option value="">Menejer</option>${mgrs.map(([id, n]) => `<option value="${esc(id)}" ${S.manager === id ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
                <select class="g v2-btn" data-fstate aria-label="Pul holati"><option value="">Pul holati</option>${[['tolanmagan', "Toʻlanmagan"], ['menejerda', 'Menejerda'], ['topshirildi', 'Topshirildi'], ['qabul', 'Qabulxonada'], ['berildi', 'Berildi']].map(([v, l]) => `<option value="${v}" ${S.state === v ? 'selected' : ''}>${l}</option>`).join('')}</select>
                <span style="flex:1"></span>${d.can.take && mine ? `<button type="button" class="v2-primary" data-handall>Qabulxonaga topshirdim (${mine} ta · ${fmt(mine * d.price)})</button>` : ''}</div>
            <div style="display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:16px;align-items:start">
            <div class="g v2-panel" style="padding:6px;overflow-x:auto"><table class="v2-table" style="font-size:13.5px"><thead><tr>${["Oʻquvchi", 'Kitob', `Kitob puli (${fmt(d.price)})`, 'Menejer', 'Kutmoqda', ''].map(h => `<th style="background:transparent;color:#4A5873;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase">${h}</th>`).join('')}</tr></thead>
            <tbody>${d.rows.map(r => `<tr><td class="b"><div style="display:flex;gap:10px;align-items:center"><span style="width:28px;height:28px;border-radius:14px;background:linear-gradient(135deg,#3568C4,#5EC8F2);color:#FFFFFF;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;flex-shrink:0">${esc(String(r.name || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase())}</span><div>${esc(r.name)}<br><small style="color:#4A5873;font-weight:500">${esc(r.group || '—')}</small></div></div></td><td><span class="v2-tag blue">${esc(partLabel(r.part))}</span></td><td>${stateCell(r)}</td><td>${esc(r.managerName)}</td><td class="${r.overdue ? 'v2-red' : ''}">${waitL(r.waitDays)}</td><td>${actionCell(r, d.can)}</td></tr>`).join('') || '<tr><td colspan="6" class="v2-empty">—</td></tr>'}</tbody></table></div>
            <div style="display:grid;gap:10px"><b class="v2-h" style="font-size:17px">Ingliz tili kitoblari</b><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${d.parts.map(p => `<div class="g v2-book"><div class="cover" style="background:${COVER[p.id]}">${esc(p.level)}</div><b style="font-size:14px">${esc(p.label)}</b><span style="font-size:12px;color:#27519F">berildi ${p.given} · omborda ${p.stock ?? '—'}</span></div>`).join('')}</div>
            <div style="font-size:12px;color:#4A5873">Har til uchun 4 qism · narx sozlamada (${fmt(d.price)}) · qolgan tillar ham shu tartibda</div></div></div>
            <p style="margin:0;font-size:13px;color:#4A5873">Oqim: menejer ${fmt(d.price)} ni oladi → «Qabulxonaga topshirdim» → qabulxona tasdiqlaydi (kassaga tushadi) → «Kitob berildi» (qism tanlanadi). Kitob oʻquvchi profilida, «Mening oʻquvchilarim»da, guruh va jadvalda koʻrinadi.</p>
            <div style="font-size:12.5px;color:#4A5873">Oqim: menejer ${fmt(d.price)} ni oladi → «Qabulxonaga topshirdim» → qabulxona tasdiqlaydi (kassaga tushadi) → «Kitob berildi».</div>`;
    }

    async function paint() {
        const el = document.getElementById('books2Root');
        if (!S.data) return;
        const cashView = S.view === 'cash' || ['qabulxona', 'boshqaruvchi'].includes(shell().roleKey) && S.view !== 'sales';
        shell().setTitle(cashView ? 'Kitob puli · qabul qilish' : "Sotuv boʻlimi", cashView ? 'Menejer topshiradi → qabulxona tasdiqlaydi → kassaga tushadi → kitob beriladi' : 'Kitoblar — toʻlov qilgan oʻquvchiga kitob berilguncha shu yerda turadi');
        const tabs = shell().salesTabs();
        const tabBar = !cashView && tabs.length > 1 ? `<div class="g v2-tabs" role="tablist">${tabs.map(id => `<a href="#" role="tab" data-v2-go="${id}" class="${id === 'books' ? 'on' : ''}">${esc(window.MAVR_ROLE_MENU.ITEMS[id].label)}</a>`).join('')}</div>` : '';
        el.innerHTML = `<div class="v2-page">${tabBar}${cashView ? cashHtml() : salesHtml()}</div>`;
        el.querySelectorAll('[data-v2-go]').forEach(b => b.onclick = e => { e.preventDefault(); shell().go(b.dataset.v2Go); });
        bind(el);
    }

    async function render(ctx = {}) {
        S.view = ctx.booksView || '';
        const el = document.getElementById('books2Root');
        if (!S.data) el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        try { await load(); paint(); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; }
    }

    window.BooksV2 = { render };
})();
