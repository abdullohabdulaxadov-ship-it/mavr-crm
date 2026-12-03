// Mavr CRM V2 — desktop: Maoshlar (D-F3, 5-bosqich), Xonalar (D-J2-Rooms) va Muassasalar (D-S9, 6-bosqich).
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const KIND = { rahbar: 'Rahbar', boshqaruvchi: 'Boshqaruvchi', qabulxona: 'Qabulxona', yordamchi: 'Yordamchi', tozalovchi: 'Tozalovchi', ustoz: 'Ustoz', sotuv: 'Sotuv menejeri', rop: 'ROP', '': '—' };
    const S = { month: new Date().toISOString().slice(0, 7) };
    const kpi = (l, v, s, bad) => `<div class="g v2-kpi"><span class="l">${l}</span><span class="v">${v}</span><span class="s ${bad ? 'bad' : ''}">${s}</span></div>`;

    function detail(r) {
        const b = r.breakdown || {};
        if (r.kind === 'ustoz') return b.rate ? `${fmt(b.rate)} × ${b.students} oʻquvchi × kelgan/oydagi darslar` : 'stavka belgilanmagan';
        if (r.kind === 'sotuv') return `fix ${fmt(b.fix)} (aylanma ${fmt(b.turnover)}) · yangi ${b.newStudents} → ${fmt(b.perStudent)}${b.lateRemainders ? ` · qoldiq ${b.lateRemainders}` : ''} · ushlab qolish ${fmt(b.retention)}${b.top ? ' · top-bonus ' + fmt(b.top) : ''}`;
        if (r.kind === 'rop') return b.rule ? `fix ${fmt(b.fix)} + ${b.counted} × ${fmt(b.rule.perStudent)}` : 'ROP qoidasi sozlanmagan';
        return b.fix ? 'belgilangan oylik' : '—';
    }

    async function salary(el) {
        shell().setTitle('Maoshlar', 'Oy oxirida hisob · keyingi oyning 1-sanasida toʻlov');
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const d = await api('/api/v2/salary?month=' + S.month);
        const sum = k => d.rows.reduce((a, r) => a + (r[k] || 0), 0);
        el.innerHTML = `<div class="v2-page">
            <div class="v2-row"><input type="month" class="g v2-input" id="v2Month" value="${S.month}" style="min-width:0;width:180px"><span style="flex:1"></span><span style="font-size:13px;color:#4A5873">Toʻlov sanasi: <b>${esc(d.payDate)}</b></span></div>
            <div class="v2-kpis">${kpi('Jami hisoblangan', fmt(sum('gross')), `${d.rows.filter(r => r.gross != null).length} xodim`)}${kpi('Jarimalar', fmt(sum('penalties')), 'ushlab qolinadi', true)}${kpi("Toʻlanadi", fmt(sum('net')), d.payDate)}${kpi('Top-bonus', d.top ? '1 000 000' : '—', d.top ? (d.rows.find(r => r.id === d.top)?.name || '') : '≥30 sotuv')}</div>
            <div class="g v2-panel" style="padding:6px"><table class="v2-table" style="font-size:13.5px"><thead><tr>${['Xodim', 'Rol', 'Hisob', 'Hisoblangan', 'Jarima', "Toʻlanadi"].map(h => `<th style="background:transparent;color:#4A5873;font-size:11.5px;letter-spacing:.06em;text-transform:uppercase">${h}</th>`).join('')}</tr></thead>
            <tbody>${d.rows.map(r => `<tr><td class="b">${esc(r.name)}</td><td>${esc(KIND[r.kind] || r.role || '—')}</td><td style="white-space:normal;max-width:460px">${esc(detail(r))}</td><td class="b">${fmt(r.gross)}</td><td class="${r.penalties ? 'v2-red' : ''}">${r.penalties ? fmt(r.penalties) : '—'}</td><td class="b">${fmt(r.net)}</td></tr>`).join('') || '<tr><td colspan="6" class="v2-empty">—</td></tr>'}</tbody></table></div>
            <div style="font-size:12.5px;color:#4A5873;line-height:1.6">Ustoz = stavka × oʻquvchi × kelgan/oydagi darslar · Sotuv: aylanma ≥ 6 mln → fix 1 mln, aks holda 500 000; yangi oʻquvchi 80 000 (1-oy qisman — 40 000, qolgani undirilgan oyda yana 40 000); 2+6 ushlab qolish 2-oy 50 000, 3–8-oy 20 000 (Face ID darslariga proporsional, oyda 7 darsdan kam — 0); top-bonus 1 mln (≥30 sotuv ichida eng katta aylanma).</div></div>`;
        el.querySelector('#v2Month').onchange = e => { S.month = e.target.value; salary(el); };
    }

    async function rooms(el) {
        shell().setTitle('Xonalar', "Xonalar bandligi · slotlar 09:00 · 10:30 · 14:00 · 15:30 · 17:00 · to'qnashuv tekshiruvi");
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const d = await api('/api/v2/rooms');
        const WD = [[1, 'Du'], [2, 'Se'], [3, 'Chor'], [4, 'Pay'], [5, 'Ju'], [6, 'Sha']];
        const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
        const at = (room, slot, day) => d.groups.filter(g => g.roomId === room.id && g.timeStart && g.weekdays.includes(day) && toMin(g.timeStart) < toMin(slot) + 90 && toMin(slot) < toMin(g.timeStart) + g.duration);
        const [day] = S.day ? [S.day] : [1];
        el.innerHTML = `<div class="v2-page">
            ${d.conflicts.length ? `<div class="g v2-panel" style="border:1.5px solid rgba(180,35,24,.3)"><b class="v2-red">⚠ Toʻqnashuv</b>${d.conflicts.map(c => `<div style="font-size:13.5px">${esc(c.a)} ↔ ${esc(c.b)}</div>`).join('')}</div>` : ''}
            <div class="g v2-tabs">${WD.map(([n, l]) => `<button type="button" data-day="${n}" class="${n === day ? 'on' : ''}">${l}</button>`).join('')}</div>
            <div class="g v2-panel" style="padding:6px;overflow:auto"><table class="v2-table"><thead><tr><th>Xona</th>${d.slots.map(s => `<th>${s}</th>`).join('')}</tr></thead>
            <tbody>${d.rooms.map(r => `<tr><td class="b">${esc(r.name)}<br><small style="color:#4A5873;font-weight:500">${r.capacity ? r.capacity + ' oʻrin' : '—'}</small></td>${d.slots.map(s => { const gs = at(r, s, day); return `<td style="${gs.length > 1 ? 'background:rgba(180,35,24,.08)' : ''}">${gs.map(g => `<span class="v2-tag ${gs.length > 1 ? 'red' : 'blue'}">${esc(g.name)}${g.telegramLink ? ' ✈️' : ''}</span>`).join(' ') || '<span style="color:#9FB5DA">boʻsh</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div></div>`;
        el.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { S.day = Number(b.dataset.day); rooms(el); });
    }

    async function institutions(el) {
        shell().setTitle('Muassasalar', "Maktab 1–11-sinf · Litsey/Kollej/Texnikum 1–3-kurs · Universitet 1–4-kurs");
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const d = await api('/api/v2/institutions');
        const tabs = shell().salesTabs();
        el.innerHTML = `<div class="v2-page">${tabs.length > 1 ? `<div class="g v2-tabs">${tabs.map(id => `<a href="#" data-v2-go="${id}" class="${id === 'schools' ? 'on' : ''}">${esc(window.MAVR_ROLE_MENU.ITEMS[id].label)}</a>`).join('')}</div>` : ''}
            <div class="v2-kpis k5">${d.types.map(t => kpi(t.label, t.id === 'maktab' ? d.schoolsInCatalog || '—' : d.items.filter(i => i.type === t.id).length || '—', `${t.min}–${t.max}-${t.unit}`)).join('')}</div>
            <div class="v2-row"><button type="button" class="g v2-btn" id="v2Schools">Maktablar katalogi →</button><span style="flex:1"></span>
                <select class="g v2-btn" id="inType">${d.types.filter(t => t.id !== 'maktab').map(t => `<option value="${t.id}">${t.label}</option>`).join('')}</select>
                <input class="g v2-input" id="inName" placeholder="Nomi" style="min-width:0;width:240px;height:40px"><button type="button" class="v2-primary" id="inAdd">+ Qoʻshish</button></div>
            <div class="g v2-panel" style="padding:6px"><table class="v2-table"><thead><tr>${['Muassasa', 'Turi', 'Sinf/kurs', 'Lidlar', 'Kontakt'].map(h => `<th style="background:transparent;color:#4A5873;font-size:11.5px;text-transform:uppercase">${h}</th>`).join('')}</tr></thead>
            <tbody>${d.items.map(i => { const t = d.types.find(x => x.id === i.type); return `<tr data-inst="${esc(i.id)}" style="cursor:pointer"><td class="b">${esc(i.name)}</td><td>${esc(t?.label || i.type)}</td><td>${t ? `${t.min}–${t.max}-${t.unit}` : '—'}</td><td>${i.leads || '—'}</td><td>${esc([i.contact, i.phone].filter(Boolean).join(' · ') || '—')}</td></tr>`; }).join('') || '<tr><td colspan="5" class="v2-empty">—</td></tr>'}</tbody></table></div></div>`;
        el.querySelectorAll('[data-v2-go]').forEach(b => b.onclick = e => { e.preventDefault(); shell().go(b.dataset.v2Go); });
        el.querySelectorAll('[data-inst]').forEach(r => r.onclick = () => window.switchTab('v2page', { v2page: 'school', v2id: r.dataset.inst }));
        el.querySelector('#v2Schools').onclick = () => window.switchTab('sales', { salesSection: 'schools' });
        el.querySelector('#inAdd').onclick = async () => {
            try { await api('/api/v2/institutions', { method: 'POST', body: JSON.stringify({ type: el.querySelector('#inType').value, name: el.querySelector('#inName').value }) }); institutions(el); }
            catch (e) { window.showMiniToast?.(e.message); }
        };
    }

    async function render(ctx = {}) {
        const el = document.getElementById('v2PageRoot');
        window.__v2page = ctx.v2page;
        window.V2Ops?.syncLock();
        try {
            if (ctx.v2page === 'kommunal') { el.innerHTML = ''; return await window.V2Ops.kommunal(el); }
            const hr = window.V2HR;
            if (hr && hr[ctx.v2page]) return await hr[ctx.v2page](el, ctx.v2id);
            await ({ salary, rooms, institutions }[ctx.v2page] || salary)(el);
        }
        catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; }
    }
    window.V2Pages = { render };
})();
