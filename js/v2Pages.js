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

    // D-J2: Xonalar bandligi — kanvas markupi (stullar, 2 kun turi jadvali, tekshirish)
    async function rooms(el) {
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const [d, gl] = await Promise.all([api('/api/v2/rooms'), api('/api/groups').catch(() => ({ groups: [] }))]);
        const cnt = new Map((gl.groups || gl || []).map(g => [g.id, g.counts?.active || 0]));
        const emps = (() => { try { const v = getItem(STORAGE_KEYS.hrEmployees, []); return Array.isArray(v) ? v : (v?.items || []); } catch { return []; } })();
        const tOf = new Map((gl.groups || gl || []).map(g => [g.id, String(emps.find(e => e.id === g.teacherId)?.name || '—').split(' ')[0]]));
        const toMin = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
        const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const inRoom = (g, r) => g.roomId && (g.roomId === r.id || `room-${g.roomId}` === r.id);
        const at = (r, slot, days) => d.groups.filter(g => inRoom(g, r) && g.timeStart && g.weekdays.some(w => days.includes(w)) && toMin(g.timeStart) < toMin(slot) + 90 && toMin(slot) < toMin(g.timeStart) + (g.duration || 90));
        const total = d.rooms.reduce((a, r) => a + (r.capacity || 0), 0);
        const used = d.rooms.reduce((a, r) => a + d.slots.reduce((b, sl) => b + (at(r, sl, [1, 3, 5]).length ? 1 : 0) + (at(r, sl, [2, 4, 6]).length ? 1 : 0), 0), 0);
        const now = new Date(); const wd = now.getDay(); const nm = now.getHours() * 60 + now.getMinutes();
        const nowG = r => d.groups.find(g => inRoom(g, r) && g.weekdays.includes(wd) && toMin(g.timeStart) <= nm && nm < toMin(g.timeStart) + (g.duration || 90)) || d.groups.find(g => inRoom(g, r) && g.weekdays.includes(wd));
        const todayN = r => d.slots.filter(sl => at(r, sl, [wd]).length).length;
        const seat = (on, i) => `<span style="animation: seat .5s cubic-bezier(.2,.9,.3,1.4) ${(i * 0.03).toFixed(2)}s both"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M7 3h10v9H7z" fill="${on ? '#27519F' : 'rgba(22,35,59,.15)'}" rx="2"/><path d="M5 12h14v3H5zM7 15v6M17 15v6" stroke="${on ? '#27519F' : 'rgba(22,35,59,.15)'}" stroke-width="2.2" stroke-linecap="round" fill="${on ? '#27519F' : 'rgba(22,35,59,.15)'}"/></svg></span>`;
        const badge = (t, blue) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${blue ? 'rgba(39,81,159,0.10); color: #1D3E7D' : 'rgba(21,128,61,0.10); color: #15803D'}; white-space: nowrap">${t}</span>`;
        const card = r => { const g = nowG(r); const n = g ? Math.min(r.capacity || 16, cnt.get(g.id) || 0) : 0; const cap = r.capacity || 16;
            return `<section class="g rise" style="border-radius: 22px; padding: 14px; display: grid; gap: 10px"><div style="display: flex; justify-content: space-between; align-items: center"><b class="h" style="font-size: 17px">${esc(r.name)}</b>${g ? badge(`${esc(g.name)} · ${esc(g.timeStart)}`, true) : badge("boʻsh")}</div><div style="height: 8px; border-radius: 4px; background: linear-gradient(90deg,#16233B,#27519F); margin: 0 8px"></div><div style="display: grid; grid-template-columns: repeat(8,1fr); gap: 4px; justify-items: center">${Array.from({ length: cap }, (_, i) => seat(i < n, i)).join('')}</div><div style="display: flex; justify-content: space-between; font-size: 12px; color: #4A5873"><span><b style="color: #16233B">${n}</b>/${cap} band</span><span>bugun ${todayN(r)}/${d.slots.length} vaqt</span></div></section>`; };
        const kpi = (l, v, sub) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${sub}</span></div>`;
        const free = '<div style="border-radius: 12px; padding: 8px 10px; border: 1.5px dashed rgba(21,128,61,.35); color: #15803D; font-size: 12px; font-weight: 700; text-align: center">boʻsh</div>';
        const table = (title, days) => `<section class="g" style="border-radius: 24px; padding: 16px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${title}</h2><span style="font-size: 12px; color: #4A5873">${d.rooms.length} xona × ${d.slots.length} vaqt = ${d.rooms.length * d.slots.length} oʻrin</span></div><table style="width: 100%; border-collapse: collapse"><tr><th style="padding: 10px; text-align: left; font-size: 12px; color: #4A5873">Xona</th>${d.slots.map(sl => `<th style="padding: 10px; font-size: 12px; color: #4A5873">${sl}–${hm(toMin(sl) + 90)}</th>`).join('')}<th style="padding: 10px; font-size: 12px; color: #4A5873">Bandlik</th></tr>${d.rooms.map(r => { let k = 0; const tds = d.slots.map(sl => { const gs = at(r, sl, days); if (gs.length) k++; return `<td style="padding: 4px">${gs.length ? gs.map(g => `<div style="border-radius: 12px; padding: 8px 10px; background: ${gs.length > 1 ? '#B42318' : '#27519F'}; color: #FFFFFF; font-size: 12px"><b>${esc(g.name)}</b> · ${esc(tOf.get(g.id) || '—')}<div style="opacity: .85">${cnt.get(g.id) || 0}/${r.capacity || '—'} oʻquvchi</div></div>`).join('') : free}</td>`; }).join(''); return `<tr style="border-top: 1px solid rgba(22,35,59,.07)"><td style="padding: 8px 10px; font-weight: 800; white-space: nowrap">${esc(r.name)}</td>${tds}<td style="padding: 8px; font-size: 12.5px; font-weight: 700; text-align: center">${k}/${d.slots.length}</td></tr>`; }).join('')}</table></section>`;
        const WDL = { 1: 'Du', 2: 'Se', 3: 'Chor', 4: 'Pay', 5: 'Ju', 6: 'Sha' };
        const issues = [...d.conflicts.map(c => `Toʻqnashuv: ${esc(c.a)} ↔ ${esc(c.b)}`),
            ...d.groups.filter(g => g.roomId && !d.rooms.some(r => inRoom(g, r))).map(g => `${esc(g.name)} (${esc(tOf.get(g.id) || '—')}, ${g.weekdays.map(w => WDL[w]).join('-')} ${esc(g.timeStart)}) — «${esc(g.roomId)}» roʻyxatda yoʻq, xona tanlang`),
            ...d.groups.filter(g => g.timeStart && !d.slots.includes(g.timeStart)).map(g => `${esc(g.name)} (${esc(tOf.get(g.id) || '—')}, ${g.weekdays.map(w => WDL[w]).join('-')} ${esc(g.timeStart)}) — vaqt yangi jadvalga toʻgʻri kelmaydi`)];
        const noRoom = d.groups.filter(g => !g.roomId).map(g => g.name);
        if (noRoom.length) issues.push(`${noRoom.map(esc).join(', ')} — xona biriktirilmagan`);
        const tab = (l, on, go) => `<a href="#" role="tab" data-go="${go}" aria-selected="${on}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`;
        shell().setTitle('Xonalar bandligi', `${d.rooms.length} ta sinf xonasi · dars vaqtlari ${d.slots[0] || '—'}–${d.slots.length ? hm(toMin(d.slots[d.slots.length - 1]) + 90) : '—'} (1,5 soatdan)`);
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${tab('Jadval', false, 'timetable')}${tab('Xonalar bandligi', true, '')}${tab('Ustozlar bandligi', false, 'teachers')}</div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kpi('Sinf xonalari', d.rooms.length, `${d.rooms.map(r => esc(r.name.replace('-xona', ''))).join(', ')} · ${d.rooms[0]?.capacity || '—'} parta`)}${kpi('Band oʻrinlar', `${used}/${d.rooms.length * d.slots.length * 2}`, `2 kun turi × ${d.rooms.length * d.slots.length}`)}${kpi('Boʻsh oʻrinlar', d.rooms.length * d.slots.length * 2 - used, 'yangi guruh uchun')}${kpi('Oʻquvchi sigʻimi', `${d.groups.reduce((a, g) => a + (g.roomId ? cnt.get(g.id) || 0 : 0), 0)}/${total}`, 'band / jami joy')}</div>
<style>@keyframes seat{0%{transform:scale(0);opacity:0}100%{transform:scale(1);opacity:1}}@media (prefers-reduced-motion:reduce){[style*="seat"]{animation:none!important}}</style><div style="display: grid; grid-template-columns: repeat(5,1fr); gap: 14px">${d.rooms.map(card).join('')}</div><div style="font-size: 12px; color: #4A5873">Hozir (jonli): har xonada stullar — band oʻrinlar koʻk, boʻshlari kulrang · xona bosilsa haftalik jadvali ochiladi</div>
<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px">${table('Du · Chor · Ju', [1, 3, 5])}${table('Se · Pay · Sha', [2, 4, 6])}</div>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Tekshirish kerak</h2></div><div style="display: grid; grid-template-columns: repeat(3,1fr); gap: 8px">${issues.map(t => `<div style="padding: 10px 12px; border-radius: 12px; background: rgba(180,83,9,.08); color: #9A3412; font-size: 13px">${t}</div>`).join('') || '<div style="font-size: 13px; color: #4A5873">—</div>'}</div></section>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Sozlamalar · xonalar</h2></div><div style="font-size: 13px; color: #33415C">Xona nomi («1-xona»), sigʻimi (oʻquvchi), turi · Dars vaqtlari: ${d.slots.map(sl => `${sl}–${hm(toMin(sl) + 90)}`).join(', ')} — sozlamadan oʻzgaradi · guruh ochishda faqat boʻsh xona/vaqt taklif qilinadi.</div></section></div>`;
        el.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.go === 'timetable') window.switchTab('timetable'); else if (a.dataset.go === 'teachers') window.switchTab('hr'); });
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
