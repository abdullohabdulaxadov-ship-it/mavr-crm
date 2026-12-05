// Mavr CRM V2 — 2+6 dasturi (desktop): Kanban (D-S1d), Jadval (D-S1e) + Ustunlar paneli (D-S1e2),
// lid drawer'i izohlar bilan (D-S1f), sertifikat tanlash (D-S1g), 2+6 statistikasi (D-S5s, D-S5f),
// yordamchi sahifasi «Sertifikat» (zaxiraga qo'shish). Ma'lumot: /api/twosix/*.
(function () {
    'use strict';
    const TS = window.MAVR_TWOSIX;
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // Telefon kanvasdagidek: +998 93 224 47 70 (yashirilgan raqam — o'zgarmaydi)
    const fmtPh = v => { const t = String(v || '').trim(); if (!t) return '—'; const d = t.replace(/\D/g, ''); if (/[•*]/.test(t) || d.length < 9) return t; const n = d.slice(-9); return `+998 ${n.slice(0, 2)} ${n.slice(2, 5)} ${n.slice(5, 7)} ${n.slice(7)}`; };
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const d8 = v => { if (!v) return '—'; const s = String(v).slice(0, 10); const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s); return m ? `${m[3]}.${m[2]}.${m[1]}` : s; };
    const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
    const STAGE_DOT = { kutilmoqda: '#C2410C', otdi: '#0E7490', tasdiqlandi: '#27519F', tolov: '#15803D', bekor: '#B42318' };
    const STAGE_CHIP = { kutilmoqda: ['rgba(194,65,12,.12)', '#9A3412'], otdi: ['rgba(14,116,144,.12)', '#0E7490'], tasdiqlandi: ['rgba(39,81,159,.12)', '#27519F'], tolov: ['rgba(21,128,61,.12)', '#15803D'], bekor: ['rgba(180,35,24,.12)', '#B42318'] };
    const MONTHS = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'];
    const MONTH_L = ['Noyabr', 'Dekabr', 'Yanvar', 'Fevral', 'Mart', 'Aprel'];
    const S = { list: null, filter: { manager: [], stage: [], risk: false }, el: null, opts: null };

    const managerName = id => { const e = (window.getHrEmployees?.() || []).find(x => String(x.id) === String(id)); return e?.name ? e.name.split(' ')[0] : '—'; };
    const teacherName = id => { const e = (window.getHrEmployees?.() || []).find(x => String(x.id) === String(id)); return e?.name ? e.name.split(' ')[0] : '—'; };

    // Bitta agregat so'rov (/api/twosix/list: elementlar + toifa sanoqlari) — bir xil parametr
    // bilan parallel/ketma-ket chaqiruvlar birlashtiriladi (15 s kesh, o'zgarishda tozalanadi).
    const LC = new Map();
    function listCached(params = {}) {
        const key = new URLSearchParams(params).toString();
        const hit = LC.get(key);
        if (hit && Date.now() - hit.t < 15000) return hit.p;
        const p = api('/api/twosix/list' + (key ? '?' + key : ''));
        LC.set(key, { t: Date.now(), p });
        p.catch(() => LC.delete(key));
        return p;
    }
    const invalidate = () => LC.clear();
    async function loadCounts() {
        try { S.list = await listCached(); } catch { S.list = null; }
        return S.list;
    }
    const catCounts = () => S.list?.catCounts || null;

    function filtered(items) {
        const f = S.filter;
        return items.filter(i => (!f.manager.length || f.manager.includes(i.managerId)) && (!f.stage.length || f.stage.includes(i.stage)) && (!f.risk || i.risk));
    }

    // ── Kanban (D-S1d) ───────────────────────────────────────────────────────
    function card(i) {
        const waitCls = i.waitDays != null && i.waitDays > 1 ? '#B42318' : '#15803D';
        const tasdiq = i.confirmedAt ? `${d8(i.confirmedAt)}${i.waitDays != null ? ` · <span style="color:${waitCls}">${i.waitDays} kun</span>` : ''}` : '—';
        const face = i.faceRate == null ? '' : i.risk ? '<span class="v2-tag red">Face ID &lt;70%</span>' : '<span style="font-size:12px;font-weight:700;color:#15803D">Face ID ✓</span>';
        return `<article class="g v2-card" tabindex="0" data-ts="${esc(i.id)}">
            <div class="t"><div><b>${esc(i.name)}</b></div>${i.school ? `<span class="v2-tag grey">${esc(i.school)}</span>` : ''}</div>
            <div class="two"><div>Roʻyxat<b>${d8(i.registeredAt)}</b></div><div>Tasdiq<b>${tasdiq}</b></div></div>
            <div class="m"><span class="v2-av" style="width:22px;height:22px;font-size:9px">${esc(initials(managerName(i.managerId)))}</span><span style="flex:1">${esc(managerName(i.managerId))}</span>${i.paid ? `<b style="color:#15803D;font-size:12.5px">${fmt(i.paid)}</b>` : '<span>—</span>'}</div>
            ${i.group || face ? `<div class="m"><span style="flex:1">${i.group ? `✈️ ${esc(i.group)}` : ''}</span>${face}</div>` : ''}
            ${i.stage === 'bekor' && i.sheetStatus ? '' : ''}
        </article>`;
    }
    function kanbanHtml(items) {
        return `<div class="v2-kanban v2-ts5">${TS.STAGES.map(s => {
            const col = items.filter(i => i.stage === s.id);
            return `<section class="v2-col" data-stage="${s.id}"><div class="g v2-col-h"><span class="dot" style="background:${STAGE_DOT[s.id]}"></span><b>${esc(s.short)}</b><span class="n">${col.length}</span></div>
                <div class="v2-col-list">${col.slice(0, 40).map(card).join('') || '<div class="v2-empty">—</div>'}</div>
                ${col.length > 40 ? `<div class="v2-more">+ yana ${col.length - 40} ta</div>` : ''}</section>`;
        }).join('')}</div>`;
    }

    // ── Jadval (D-S1e) va Ustunlar paneli (D-S1e2) ───────────────────────────
    const COLS = [
        ['name', 'F.I.Sh', true], ['phone', 'Telefon'], ['school', 'Qayerdan'], ['manager', 'Menejer'], ['reg', "Roʻyxat sanasi"],
        ['test', 'Test yechgan yordamchi'], ['conf', 'Tasdiq sanasi'], ['stage', 'Holat'], ['wait', 'Kutish (kun)'], ['paid', "Jami toʻlagan"],
        ['debt', 'Qarz'], ['months', 'Noyabr … Aprel (oylar)'], ['face', 'Face ID'], ['group', 'Guruh'], ['teacher', 'Ustoz'],
    ];
    const COL_KEY = 'mv_v2_twosix_cols';
    function colPrefs() {
        try { const p = JSON.parse(localStorage.getItem(COL_KEY) || 'null'); if (Array.isArray(p) && p.length) return p; } catch { /* */ }
        return COLS.map(([k]) => ({ k, on: true }));
    }
    function cell(k, i) {
        switch (k) {
            case 'name': return `<td class="b">${esc(i.name)}</td>`;
            case 'phone': return `<td style="white-space:nowrap">${esc(fmtPh(i.phone))}</td>`;
            case 'school': return `<td>${esc(i.school || '—')}</td>`;
            case 'manager': return `<td>${esc(managerName(i.managerId))}</td>`;
            case 'reg': return `<td>${d8(i.registeredAt)}</td>`;
            case 'test': return `<td>${i.test ? `${esc(i.test.byName)} · ${d8(i.test.at)}` : '—'}</td>`;
            case 'conf': return `<td>${d8(i.confirmedAt)}</td>`;
            case 'stage': { const [bg, c] = STAGE_CHIP[i.stage]; return `<td><span class="v2-tag" style="background:${bg};color:${c}">${esc(TS.STAGES.find(s => s.id === i.stage).short)} ▾</span></td>`; }
            case 'wait': return `<td class="${i.waitDays > 1 ? 'v2-red' : 'v2-green'}">${i.waitDays == null ? '—' : i.waitDays + ' kun'}</td>`;
            case 'paid': return `<td class="b">${fmt(i.paid)}</td>`;
            case 'debt': return `<td class="${i.debt ? 'v2-red' : ''}">${i.debt == null ? '—' : fmt(i.debt)}</td>`;
            case 'months': return MONTHS.map(m => { const x = i.months?.[m]; return `<td>${x && x.sum ? `${fmt(x.sum)}<br><small style="color:#4A5873">${d8(x.date)}</small>` : '—'}</td>`; }).join('');
            case 'face': return `<td class="${i.risk ? 'v2-red' : ''}">${i.faceRate == null ? '—' : Math.round(i.faceRate * 100) + '%'}</td>`;
            case 'group': return `<td>${esc(i.group || '—')}</td>`;
            case 'teacher': return `<td>${esc(i.teacherId ? teacherName(i.teacherId) : '—')}</td>`;
            default: return '<td>—</td>';
        }
    }
    function tableHtml(items) {
        const prefs = colPrefs().filter(p => p.on);
        const head = prefs.map(p => p.k === 'months' ? MONTH_L.map(m => `<th>${m}</th>`).join('') : `<th>${esc(COLS.find(c => c[0] === p.k)?.[1] || p.k)}</th>`).join('');
        const counts = Object.fromEntries(TS.STAGE_IDS.map(s => [s, items.filter(i => i.stage === s).length]));
        const waits = items.filter(i => i.waitDays != null);
        const avgWait = waits.length ? (waits.reduce((a, i) => a + i.waitDays, 0) / waits.length).toFixed(1) : '—';
        const sum = items.reduce((a, i) => a + (i.paid || 0), 0);
        return `<div class="v2-row"><div class="v2-stchips">${TS.STAGES.map(s => `<span style="background:${STAGE_CHIP[s.id][0]};color:${STAGE_CHIP[s.id][1]}">${esc(s.short)} · ${counts[s.id]}</span>`).join('')}</div><span style="flex:1"></span><button type="button" class="v2-primary" id="tsCols" style="background:#16233B;box-shadow:none">Ustunlar · ${prefs.length}/${COLS.length} ▴</button></div>
            <div class="g v2-table-wrap"><table class="v2-table"><thead><tr><th>№</th>${head}</tr></thead>
            <tbody>${items.map((i, n) => `<tr data-ts="${esc(i.id)}"><td>${n + 1}</td>${prefs.map(p => cell(p.k, i)).join('')}</tr>`).join('') || `<tr><td colspan="30" class="v2-empty">—</td></tr>`}</tbody>
            <tfoot><tr><td></td><td colspan="${Math.max(1, prefs.length - 2)}">Jami: ${items.length}</td><td>oʻrt. ${avgWait} kun</td><td>${fmt(sum)}</td></tr></tfoot></table></div>
            <div style="font-size:12px;color:#4A5873">Oy katagi: toʻlangan summa + sana · «—» — toʻlanmagan yoki maʼlumot yoʻq. Telefon: oʻz lidingizda toʻliq.</div>`;
    }
    function openCols() {
        let prefs = colPrefs();
        const close = () => { document.getElementById('tsColsPanel')?.remove(); document.getElementById('tsColsBg')?.remove(); };
        const render = () => {
            const p = document.getElementById('tsColsPanel');
            p.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center"><b class="v2-h" style="font-size:18px">Ustunlar</b><span style="font-size:12px;color:#4A5873">tartiblash: ↑ ↓</span></div>
                ${prefs.map((c, idx) => { const meta = COLS.find(x => x[0] === c.k); return `<div style="display:flex;align-items:center;gap:10px;height:40px;padding:0 8px;border-radius:12px;${meta?.[2] ? 'background:rgba(39,81,159,.08)' : ''}">
                    <button type="button" data-up="${idx}" aria-label="Yuqoriga" style="border:0;background:none;color:#4A5873;cursor:pointer">↑</button><button type="button" data-dn="${idx}" aria-label="Pastga" style="border:0;background:none;color:#4A5873;cursor:pointer">↓</button>
                    <input type="checkbox" data-ck="${idx}" ${c.on ? 'checked' : ''} ${meta?.[2] ? 'disabled' : ''} style="width:18px;height:18px;accent-color:#27519F"><span style="flex:1;font-size:14px">${esc(meta?.[1] || c.k)}</span>${meta?.[2] ? '<span style="font-size:11.5px;color:#27519F;font-weight:700">📌 qotirilgan</span>' : ''}</div>`; }).join('')}
                <div class="foot" style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid rgba(22,35,59,.08);padding-top:12px;margin-top:6px"><button type="button" data-reset style="border:0;background:none;color:#4A5873;cursor:pointer">Standartga qaytarish</button><button type="button" class="v2-primary" data-save>Saqlash · faqat menga</button></div>`;
            p.querySelectorAll('[data-ck]').forEach(c => c.onchange = () => { prefs[+c.dataset.ck].on = c.checked; });
            p.querySelectorAll('[data-up]').forEach(b => b.onclick = () => { const i = +b.dataset.up; if (i > 1) { [prefs[i - 1], prefs[i]] = [prefs[i], prefs[i - 1]]; render(); } });
            p.querySelectorAll('[data-dn]').forEach(b => b.onclick = () => { const i = +b.dataset.dn; if (i > 0 && i < prefs.length - 1) { [prefs[i + 1], prefs[i]] = [prefs[i], prefs[i + 1]]; render(); } });
            p.querySelector('[data-reset]').onclick = () => { prefs = COLS.map(([k]) => ({ k, on: true })); render(); };
            p.querySelector('[data-save]').onclick = () => { localStorage.setItem(COL_KEY, JSON.stringify(prefs)); close(); paint(); };
        };
        close();
        document.body.insertAdjacentHTML('beforeend', '<div class="v2-filter-bg" id="tsColsBg"></div><aside class="g v2-filter" id="tsColsPanel" role="dialog" aria-label="Ustunlar" style="top:170px;width:364px"></aside>');
        document.getElementById('tsColsBg').onclick = close;
        render();
    }

    // D-S1d: qidiruv kanvasdagi asboblar qatorida yo'q — Filtr panelining boshida
    function openFilter(qo = {}) {
        const draft = JSON.parse(JSON.stringify(S.filter));
        draft.q = String(qo.q ?? S.opts?.q ?? '');
        const ms = (window.getHrEmployees?.() || []).filter(e => /^sotuv[-_]menejeri$/.test(String(e.role || '')));
        const close = () => { document.getElementById('v2Filter')?.remove(); document.getElementById('v2FilterBg')?.remove(); };
        const render = () => {
            const r = document.getElementById('v2Filter');
            const chip = (g, v, l) => `<button type="button" class="v2-chip ${draft[g].includes(v) ? 'on' : ''}" data-fg="${g}" data-fv="${esc(v)}">${esc(l)}</button>`;
            r.innerHTML = `<h4 style="margin-top:0">Qidiruv</h4><input class="g v2-input" type="search" id="tsFilterQ" placeholder="Ism yoki telefon" value="${esc(draft.q)}" aria-label="2+6 qidirish" style="width:100%;height:40px;border-radius:13px;box-sizing:border-box">
                <h4>Menejer</h4><div class="v2-chips">${ms.map(m => chip('manager', String(m.id), m.name.split(' ')[0])).join('') || '—'}</div>
                <h4>Bosqich</h4><div class="v2-chips">${TS.STAGES.map(s => chip('stage', s.id, s.short)).join('')}</div>
                <h4>Face ID</h4><div class="v2-chips"><button type="button" class="v2-chip ${draft.risk ? 'on' : ''}" data-risk>3-oyga xavf (&lt;70%)</button></div>
                <div class="foot"><button type="button" class="x" data-r>Tozalash</button><button type="button" class="v2-primary" data-a>Ko'rsatish</button></div>`;
            r.querySelectorAll('[data-fg]').forEach(b => b.onclick = () => { const a = draft[b.dataset.fg]; const i = a.indexOf(b.dataset.fv); if (i >= 0) a.splice(i, 1); else a.push(b.dataset.fv); render(); });
            r.querySelector('[data-risk]').onclick = () => { draft.risk = !draft.risk; render(); };
            const qIn = r.querySelector('#tsFilterQ');
            qIn.oninput = () => { draft.q = qIn.value; };
            qIn.onkeydown = e => { if (e.key === 'Enter') r.querySelector('[data-a]').click(); };
            r.querySelector('[data-r]').onclick = () => { draft.manager = []; draft.stage = []; draft.risk = false; draft.q = ''; render(); };
            r.querySelector('[data-a]').onclick = () => {
                const q = draft.q.trim(); delete draft.q; S.filter = draft; close();
                if (q !== String(S.opts?.q || '')) { S.opts = { ...(S.opts || {}), q }; qo.onQ?.(q); reload().catch(() => {}); } else paint();
            };
        };
        close();
        document.body.insertAdjacentHTML('beforeend', '<div class="v2-filter-bg" id="v2FilterBg"></div><aside class="g v2-filter" id="v2Filter" role="dialog" aria-label="Filtr"></aside>');
        document.getElementById('v2FilterBg').onclick = close;
        render();
    }

    // ── Sertifikat tanlash (D-S1g) ───────────────────────────────────────────
    async function certPick(item) {
        const c = await api('/api/twosix/certs');
        const stock = c.items.filter(x => x.state === 'zaxira');
        const byAsst = {};
        stock.slice().reverse().forEach(x => { (byAsst[x.addedById || x.addedBy] ||= { name: x.addedBy, list: [] }).list.push(x); });
        const assts = Object.values(byAsst);
        const today = new Date().toISOString().slice(0, 10);
        return new Promise(resolve => {
            window.openModal('Qaysi sertifikat bilan roʻyxatdan oʻtkazildi?', `
                <div style="font-size:11.5px;font-weight:800;color:#0E7490;letter-spacing:.04em">ROʻYXATDAN OʻTISH KK → ROʻYXATDAN OʻTDI</div>
                <div style="color:#4A5873;font-size:13.5px;margin:4px 0 12px">${esc(item.name)} · 2+6 platformasida roʻyxatdan oʻtish</div>
                ${assts.length ? assts.map((a, idx) => `<label style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:16px;border:1.5px solid rgba(22,35,59,.1);margin-bottom:8px;cursor:pointer">
                    <span class="v2-av" style="width:36px;height:36px;font-size:12px">${esc(initials(a.name))}</span><span style="flex:1"><b style="font-size:15px">${esc(a.name)}</b><br><small style="color:#4A5873">${esc(a.list[0].level)} · #${esc(a.list[0].certNo)} · yechilgan ${d8(a.list[0].createdAt)} · zaxirada ${a.list.length}</small></span>
                    <input type="radio" name="tsCert" value="${esc(a.list[0].id)}" ${idx === 0 ? 'checked' : ''} style="width:22px;height:22px;accent-color:#27519F"></label>`).join('')
                    : `<div style="padding:14px;border-radius:14px;background:rgba(180,35,24,.08);color:#B42318;font-weight:700">⚠ Zaxira tugagan — oʻtkazib boʻlmaydi, yordamchilarga avtomatik eslatma yuboriladi</div>`}
                <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:6px"><div class="form-group"><label>Sana</label><input type="date" id="tsDate" class="form-control" value="${today}"></div><div class="form-group"><label>Test natijasi (ixtiyoriy)</label><input id="tsScore" class="form-control" inputmode="numeric" placeholder="ball"></div></div>
                <p style="font-size:12.5px;color:#4A5873;margin:4px 0 0">Majburiy · yordamchi kabinetida va statistikada «yechgan testlar» boʻlib koʻrinadi</p><p id="tsErr" role="alert" style="color:#B42318;font-size:13px"></p>`,
                `<button type="button" class="btn-ghost" id="tsNo">Bekor</button><button type="button" class="btn-primary-sm" id="tsOk">✓ Saqlash</button>`);
            document.getElementById('tsNo').onclick = () => { window.closeModal(); resolve(false); };
            document.getElementById('tsOk').onclick = async () => {
                const certId = document.querySelector('input[name=tsCert]:checked')?.value || '';
                try {
                    await api(`/api/twosix/lead/${encodeURIComponent(item.id)}/stage`, { method: 'POST', body: JSON.stringify({ stage: 'otdi', certId, date: document.getElementById('tsDate').value, score: document.getElementById('tsScore').value }) });
                    window.closeModal(); resolve(true);
                } catch (e) { document.getElementById('tsErr').textContent = e.message; }
            };
        });
    }

    async function changeStage(item, stage) {
        if (stage === item.stage) return;
        try {
            if (stage === 'otdi') { if (!(await certPick(item))) return; }
            else if (stage === 'tolov') { window.showMiniToast?.("«Toʻlov qildi» — O'quvchiga aylantirish (to'lov) orqali"); return; }
            else await api(`/api/twosix/lead/${encodeURIComponent(item.id)}/stage`, { method: 'POST', body: JSON.stringify({ stage }) });
            invalidate(); window.showMiniToast?.(TS.STAGE_LABEL[stage]);
            await reload();
        } catch (e) { window.showMiniToast?.(e.message); }
    }

    // ── Drawer (D-S1f) ───────────────────────────────────────────────────────
    async function openDrawer(id, tab = 'izoh') {
        const close = () => { document.getElementById('tsDrawer')?.remove(); document.getElementById('tsDrawerBg')?.remove(); };
        close();
        document.body.insertAdjacentHTML('beforeend', '<div class="v2-filter-bg" id="tsDrawerBg" style="background:rgba(22,35,59,.08)"></div><aside class="g v2-drawer" id="tsDrawer" role="dialog" aria-label="Lid kartasi"><div class="v2-empty">Yuklanmoqda…</div></aside>');
        document.getElementById('tsDrawerBg').onclick = close;
        let d;
        try { d = await api(`/api/twosix/lead/${encodeURIComponent(id)}`); } catch (e) { document.getElementById('tsDrawer').innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; return; }
        const can = Boolean(S.list?.canStage);
        const [bg, col] = STAGE_CHIP[d.stage];
        const tabs = [['info', "Maʼlumot"], ['izoh', `Izohlar · ${d.comments.length}`], ['pay', "Toʻlovlar"], ['att', 'Davomat'], ['hist', 'Tarix']];
        const body = {
            info: `<div class="v2-kv"><span>Roʻyxat</span><b>${d8(d.registeredAt)}</b><span>Test yechgan</span><b>${d.test ? esc(d.test.byName) : '—'}</b><span>Tasdiq</span><b>${d8(d.confirmedAt)}${d.waitDays != null ? ' · ' + d.waitDays + ' kun' : ''}</b><span>Jami toʻlagan</span><b>${fmt(d.paid)}</b><span>Sertifikat</span><b>${d.cert ? `${esc(d.cert.level)} · #${esc(d.cert.certNo)}` : '—'}</b><span>Qarz</span><b class="${d.debt ? 'v2-red' : ''}">${d.debt == null ? '—' : fmt(d.debt)}</b><span>Guruh</span><b>${esc(d.group || '—')}</b><span>Ustoz</span><b>${esc(d.teacherId ? teacherName(d.teacherId) : '—')}</b></div>`,
            izoh: `<div class="v2-kv"><span>Roʻyxat</span><b>${d8(d.registeredAt)}</b><span>Test yechgan</span><b>${d.test ? esc(d.test.byName) : '—'}</b><span>Tasdiq</span><b>${d8(d.confirmedAt)}${d.waitDays != null ? ' · ' + d.waitDays + ' kun' : ''}</b><span>Jami toʻlagan</span><b>${fmt(d.paid)}</b></div>
                <div class="v2-feed">${[...d.comments.map(c => ({ by: c.author, at: c.createdAt, text: c.text, ic: '💬 ' })), ...d.history.map(h => ({ by: h.by, at: h.at, text: h.text, ic: h.kind === 'test' ? '✅ ' : '' }))]
                    .sort((a, b) => new Date(b.at) - new Date(a.at)).map(x => `<div><span class="v2-av">${esc(initials(x.by))}</span><div><span class="who">${esc(x.by || '—')}</span> <span class="when">· ${esc(new Date(x.at).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }))}</span><div>${x.ic}${esc(x.text)}</div></div></div>`).join('') || '<div class="v2-empty">Izoh yoʻq</div>'}</div>`,
            pay: `<div class="v2-list">${MONTHS.map((m, k) => { const x = d.months?.[m]; const sub = d.subsidy?.months.find(s => s.month === m); return `<div><span style="flex:1">${MONTH_L[k]}</span><span>${x?.sum ? `${fmt(x.sum)} · ${d8(x.date)}` : '—'}</span><small style="color:#4A5873;width:150px;text-align:right">subsidiya: ${sub?.subsidy == null ? '—' : fmt(sub.subsidy)}</small></div>`; }).join('')}<div><b style="flex:1">Qarz</b><b class="${d.debt ? 'v2-red' : ''}">${d.debt == null ? '—' : fmt(d.debt)}</b></div></div>`,
            att: `${d.subsidy ? `<div class="v2-kv"><span>Face ID (1–2-oy)</span><b class="${d.subsidy.risk ? 'v2-red' : ''}">${d.subsidy.rate == null ? '—' : Math.round(d.subsidy.rate * 100) + '%'}</b><span>70% belgisi</span><b class="${d.subsidy.risk ? 'v2-red' : ''}">${d.subsidy.rate == null ? '—' : d.subsidy.risk ? 'xavf' : 'yaxshi'}</b><span>Narx</span><b>${fmt(d.subsidy.price)}</b><span>3-oydan</span><b>${d.subsidy.blocked ? 'subsidiya 0' : '—'}</b></div>` : ''}
                <div class="v2-list">${(d.subsidy?.months || []).map(m => `<div><span style="flex:1">${MONTH_L[MONTHS.indexOf(m.month)]}</span><span>${m.faceLessons == null ? '—' : m.faceLessons} / ${m.monthLessons} (kalendardan) dars</span></div>`).join('') || '<div>—</div>'}</div>
                <div style="font-size:12.5px;color:#4A5873">Face ID belgisi faqat Face ID tizimidan keladi · qoʻlda faqat admin (sabab bilan, tarixda)</div>
                <div class="v2-list">${d.faceLog.map(f => `<div style="${f.revoked_at ? 'opacity:.5;text-decoration:line-through' : ''}"><span style="flex:1">${d8(f.date)}</span><span>${f.source === 'manual' ? `qoʻlda · ${esc(f.actor)} · ${esc(f.reason)}` : f.source === 'platform' || f.source === 'import' ? `2+6 platforma${f.source === 'import' ? ' (import)' : ''} · ${esc(f.actor)} · ${esc(String(f.created_at || '').slice(0, 16).replace('T', ' '))}` : 'Face ID'}</span></div>`).join('')}</div>
                ${['admin', 'qabulxona', 'sotuv'].includes(shell()?.roleKey) && d.studentId ? `<div class="v2-row"><input type="date" id="tsPlatDate" class="g v2-input" style="min-width:0;height:40px"><button type="button" class="v2-primary" id="tsPlat" data-sid="${esc(d.studentId)}" data-lead="${esc(id)}">Platformadan belgilash</button><span style="font-size:12px;color:#4A5873">lc.2plus6.uz da koʻrgan dars kuni · manba «2+6 platforma»</span></div>` : ''}
                ${shell()?.roleKey === 'admin' && d.studentId ? `<div class="v2-row"><input type="date" id="tsFaceDate" class="g v2-input" style="min-width:0;height:40px"><input id="tsFaceReason" class="g v2-input" placeholder="Sabab (majburiy)" style="flex:1;min-width:0;height:40px"><button type="button" class="v2-primary sm" id="tsFaceAdd">Belgi qoʻyish</button></div>` : ''}`,
            hist: `<div class="v2-feed">${d.history.map(h => `<div><span class="v2-av">${esc(initials(h.by))}</span><div><span class="who">${esc(h.by || '—')}</span> <span class="when">· ${esc(new Date(h.at).toLocaleString('uz-UZ'))}</span><div>${esc(h.text)}</div></div></div>`).join('') || '<div class="v2-empty">—</div>'}</div>`,
        };
        const dr = document.getElementById('tsDrawer');
        dr.innerHTML = `<button type="button" class="x" aria-label="Yopish">✕</button>
            <div><h2>${esc(d.name)}</h2><div style="font-size:13.5px;color:#4A5873;margin-top:4px">${esc([fmtPh(d.phone), d.school, managerName(d.managerId)].filter(Boolean).join(' · '))}</div></div>
            <div class="v2-row"><div class="v2-dd" id="tsStageDd"><button type="button" class="v2-tag" style="background:${bg};color:${col};border:0;cursor:${can ? 'pointer' : 'default'};height:30px">${esc(TS.STAGES.find(s => s.id === d.stage).short)} ${can ? '▾' : ''}</button>
                <div class="g v2-dd-menu" role="listbox" style="top:36px">${TS.STAGES.map(s => `<div role="option" data-st="${s.id}" class="${s.id === d.stage ? 'on' : ''}"><span>${esc(s.label)}</span><span></span></div>`).join('')}</div></div>
                <span class="v2-tag blue">${esc((TS.CATEGORIES.find(c => c.id === d.category) || {}).label || '—')}</span>${d.group ? `<span class="v2-tag grey">✈️ ${esc(d.group)}</span>` : ''}</div>
            <div class="g v2-tabs">${tabs.map(([k, l]) => `<button type="button" data-tab="${k}" class="${k === tab ? 'on' : ''}">${esc(l)}</button>`).join('')}</div>
            <div class="body">${body[tab]}</div>
            <div class="v2-compose"><input id="tsComment" placeholder="Izoh yozing… (@ bilan xodimni belgilash)" aria-label="Izoh"><button type="button" class="v2-primary sm" id="tsSend">Yuborish</button></div>`;
        dr.querySelector('.x').onclick = close;
        dr.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => openDrawer(id, b.dataset.tab));
        const dd = dr.querySelector('#tsStageDd');
        if (can && d.stage !== 'tolov') {
            dd.querySelector('button').onclick = e => { e.stopPropagation(); dd.classList.toggle('open'); };
            dd.querySelectorAll('[data-st]').forEach(o => o.onclick = async () => { dd.classList.remove('open'); await changeStage(d, o.dataset.st); openDrawer(id, tab); });
        }
        dr.querySelector('#tsSend').onclick = async () => {
            const t = dr.querySelector('#tsComment').value.trim(); if (!t) return;
            try { await api(`/api/twosix/lead/${encodeURIComponent(id)}/comment`, { method: 'POST', body: JSON.stringify({ text: t }) }); openDrawer(id, 'izoh'); } catch (e) { window.showMiniToast?.(e.message); }
        };
        const fa = dr.querySelector('#tsFaceAdd');
        if (fa) fa.onclick = async () => {
            try { await api('/api/twosix/faceid/manual', { method: 'POST', body: JSON.stringify({ studentId: d.studentId, date: dr.querySelector('#tsFaceDate').value, reason: dr.querySelector('#tsFaceReason').value }) }); openDrawer(id, 'att'); }
            catch (e) { window.showMiniToast?.(e.message); }
        };
    }

    // ── Chizish ──────────────────────────────────────────────────────────────
    async function reload() {
        const o = S.opts || {};
        S.list = await listCached({ category: o.toifa || '', q: o.q || '' });
        paint();
    }
    function paint() {
        const el = S.el; if (!el || !S.list) return;
        const items = filtered(S.list.items);
        el.innerHTML = S.opts.mode === 'table' ? tableHtml(items) : kanbanHtml(items);
        el.querySelectorAll('[data-ts]').forEach(c => { c.onclick = () => openDrawer(c.dataset.ts); c.onkeydown = e => { if (e.key === 'Enter') openDrawer(c.dataset.ts); }; });
        el.querySelector('#tsCols')?.addEventListener('click', openCols);
    }
    async function renderInto(el, opts) {
        S.el = el; S.opts = opts;
        try { await reload(); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; }
    }

    // ── 2+6 statistikasi (D-S5s sertifikatlar + D-S5f Face ID) ───────────────
    async function statsHtml(part = 'certs') {
        // D-S5s (sertifikatlar) va D-S5f (Face ID) — alohida sahifalar
        const [c, f] = await Promise.all([part === 'certs' ? api('/api/twosix/certs').catch(() => null) : null, part === 'face' ? api('/api/twosix/faceid/stats').catch(() => null) : null]);
        const kpi = (l, v, s, bad) => `<div class="g v2-kpi"><span class="l">${l}</span><span class="v">${v}</span><span class="s ${bad ? 'bad' : ''}">${s}</span></div>`;
        const maxDay = c ? Math.max(1, ...Object.values(c.daily)) : 1;
        const WD = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
        const certs = c ? `<div class="v2-kpis k5">${kpi('Zaxirada sertifikat', c.stock, 'ishlatilmagan')}${kpi("Roʻyxatdan oʻtish kk", c.waiting, 'sertifikat kutyapti', true)}${kpi('Yetishmaydi', c.shortage, `${c.waiting} – zaxira`, c.shortage > 0)}${kpi('Bugun yechildi', c.today, `${c.assistants.length} yordamchi`)}${kpi('Oy', c.month + ' test', `${c.items.filter(i => i.state === 'ishlatildi').length} sertifikat`)}</div>
            <div style="display:grid;grid-template-columns:1.55fr 1fr;gap:16px"><div class="g v2-panel"><h2>Yordamchi ustozlar</h2><div class="v2-list">${c.assistants.map(a => `<div><span class="v2-av">${esc(initials(a.name))}</span><b style="flex:1">${esc(a.name)}</b><span style="font-size:13px">bugun <b>${a.today}</b> · oy <b>${a.month}</b> · zaxira <b style="color:#15803D">${a.stock}</b> · ishlatilgan <b>${a.used}</b></span></div>`).join('') || '<div>—</div>'}</div></div>
            <div class="g v2-panel"><h2>Kunlik yechilgan testlar</h2><div class="v2-bars">${Object.entries(c.daily).map(([d, n]) => `<div><i style="height:${Math.round(n / maxDay * 80) + 3}px"></i>${WD[new Date(d).getDay()]}</div>`).join('')}</div></div></div>
            <section class="g" style="border-radius: 24px; padding: 16px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Sertifikatlar jurnali</h2><span style="font-size: 12px; color: #4A5873">qaysi sertifikat qaysi oʻquvchiga ketgani</span></div><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${['Sertifikat', 'Yordamchi', 'Yechilgan', "→ Oʻquvchi", 'Menejer', "Roʻyxat"].map(h => `<th scope="col" style="padding: 12px 14px; text-align: left; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${h}</th>`).join('')}</tr></thead><tbody>${c.items.slice(0, 30).map(i => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${[`${esc(i.level)} · #${esc(i.certNo)}`, esc(i.addedBy), d8(i.createdAt), i.state === 'zaxira' ? '<b class="v2-green">zaxirada</b>' : esc(i.leadName || '—'), esc(i.managerId ? managerName(i.managerId) : '—'), i.usedAt ? d8(i.usedAt) : '—'].map(v => `<td style="padding: 8px 14px; text-align: left">${v}</td>`).join('')}</tr>`).join('') || '<tr><td colspan="6" style="padding: 8px 14px">—</td></tr>'}</tbody></table></section>` : '';
        const pct = v => v == null ? '—' : Math.round(v * 100) + '%';
        const kp = (l, v, sub, col, img) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -2s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: ${col}; font-weight: 600">${sub}</span></div>`;
        const tdF = v => `<td style="padding: 8px 10px; border-top: 1px solid rgba(22,35,59,.07); font-size: 12.5px; white-space: nowrap">${v}</td>`;
        const face = f ? `<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp('Face ID qamrovi', pct(f.total.coverage), 'kelganlardan', '#27519F')}${kp('Keldi, Face ID yoʻq', f.total.cameNoFace == null ? '—' : f.total.cameNoFace + ' dars', pct(f.total.came && f.total.cameNoFace != null ? f.total.cameNoFace / f.total.came : null), '#9A3412')}${kp('Yoʻqotilgan subsidiya', f.total.lost == null ? '—' : fmt(f.total.lost) + ' soʻm', MONTH_L[MONTHS.indexOf(f.month)] || f.month, '#B42318', 'coins.png')}${kp('3-oyga xavfda', f.total.risk + ' oʻquvchi', '1–2-oy &lt; 70%', '#B42318')}</div>
<section class="g" style="border-radius: 24px; padding: 16px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Jamoalar boʻyicha</h2></div><table style="width: 100%; border-collapse: collapse; border-radius: 14px; overflow: hidden"><tr style="background: #16233B; color: #FFFFFF">${['Guruh', 'Oʻquvchi', 'Face ID %', 'Face ID yoʻq dars', 'Yoʻqotilgan', 'Xavfda'].map(h => `<th style="padding: 9px 10px; font-size: 11.5px; text-align: left; white-space: nowrap">${h}</th>`).join('')}</tr>${f.teams.map(t => `<tr>${tdF(`<b>${esc(t.name)}</b>`)}${tdF(t.students)}${tdF(pct(t.coverage))}${tdF(t.cameNoFace ?? '—')}${tdF(`<b style="color: #B42318">${t.lost == null ? '—' : fmt(t.lost) + ' soʻm'}</b>`)}${tdF(t.risk)}</tr>`).join('') || `<tr>${tdF('—')}</tr>`}</table></section>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Hisob formulasi</h2></div><div style="font-size: 13.5px; line-height: 1.8; color: #33415C">Subsidiya (oy) = <b>narx × Face ID oʻtgan darslar / oydagi darslar (12 yoki 13)</b> · narx: yangi oʻquvchi ${fmt(f.formula.price)}, eski 26 ta oʻquvchi ${fmt(f.formula.legacyPrice)} · yoʻqotilgan = narx × (keldi, lekin Face ID yoʻq) / oydagi darslar</div></section>` : '';
        const plat = f && ['admin', 'qabulxona', 'sotuv'].includes(shell()?.roleKey) ? `<div class="v2-row"><span style="flex:1;font-size:13px;color:#4A5873">Face ID darslari lc.2plus6.uz platformasidan olinadi (API yoʻq) — koʻrib belgilang yoki jadvalni yopishtiring</span><button type="button" class="v2-primary" id="tsPlatBulk">Platformadan belgilash</button></div>` : '';
        const sw = `<div style="text-align: right"><a href="#" data-tspart="${part === 'certs' ? 'face' : 'certs'}" style="font-size: 13px; font-weight: 600">${part === 'certs' ? 'Face ID statistikasi →' : '← Sertifikatlar'}</a></div>`;
        return part === 'certs' ? certs + sw : face + plat + sw;
    }


    // ── D-F2: Moliya · 2+6 subsidiya — kanvas markupi ──
    async function renderSubsidyPage() {
        const el = document.getElementById('twosixRoot');
        shell().setTitle('Moliya · 2+6 subsidiya', '2+6: 1–2-oy Yonda orqali, 3–8-oy davlat subsidiyasi davomatga qarab');
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        let f;
        try { f = await api('/api/twosix/faceid/stats'); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        const IMG = 'images/v2/';
        const TABS = [['Umumiy', 'finance', { financeSection: 'kpi' }], ['Kassa', 'finance', { financeSection: 'tolovlar' }], ['Tushumlar', 'finance', { financeSection: 'cashflow' }], ['Xarajatlar', 'finance', { financeSection: 'xarajatlar' }], ['Maoshlar', 'v2page', { v2page: 'salary' }], ['2+6 subsidiya', 'twosix', { twosixView: 'subsidy' }], ['Kommunal', 'v2page', { v2page: 'kommunal' }], ['Hisobot', 'finance', { financeSection: 'moliyaviy-reja' }]];
        const kp = (img, d, l, v, sub) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><img src="${IMG}${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -${d}s"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${sub}</span></div>`;
        const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        const fb = t => `<button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${t}${chev}</button>`;
        const th = (t, a) => `<th scope="col" style="padding: 12px 14px; text-align: ${a}; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const td = (v, a) => `<td style="padding: 8px 14px; text-align: ${a}">${v}</td>`;
        const pill = (t, bg, c) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${bg}; color: ${c}; white-space: nowrap">${t}</span>`;
        // D-F2: Face ID yo'q bo'lsa ham oddiy davomat bo'yicha 70% xavfi va subsidiya taxmini
        const badge = x => x.noFace && x.risk ? pill('Xavf: kam davomat', 'rgba(194,65,12,0.10)', '#9A3412') : x.noFace && x.estimated ? pill('Hisoblandi (taxmin)', 'rgba(39,81,159,0.10)', '#1D3E7D') : x.noFace ? pill("Face ID yo'q", 'rgba(22,35,59,0.08)', '#4A5873') : x.blocked ? pill('3-oydan subsidiya 0', 'rgba(180,35,24,0.10)', '#B42318') : x.risk ? pill('Xavf: kam davomat', 'rgba(194,65,12,0.10)', '#9A3412') : pill('Hisoblandi', 'rgba(21,128,61,0.10)', '#15803D');
        const st = f.students || [];
        const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">
<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${TABS.map((t, i) => `<a href="#" role="tab" data-ft="${i}" aria-selected="${i === 5}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${i === 5 ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${t[0]}</a>`).join('')}</div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp('cap.png', 0, "2+6 o'quvchilar", String(f.total.students), 'faol = toʻlov qildi + naqd')}${kp('coins.png', 1, "Yonda to'lovlari", '—', `1–2-oy · o'quvchi ${fmt(f.formula.price)}`)}${kp('coins.png', 2, 'Yonda qaytargani', '—', "~650 000 / o'quvchi")}${kp('coins.png', 3, 'Kutilgan subsidiya', f.total.expected == null ? '—' : fmt(f.total.expected), '3–8-oy · davomatga qarab')}</div>
<div style="display: flex; gap: 8px">${fb(`Oy: ${MON[Number(f.month.slice(5)) - 1] || f.month}`)}${fb('Guruh')}${fb('Holat')}<span style="margin-left: auto"></span><button type="button" class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px" id="tsPlatBulk"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11l5 6M14 11l-5 6"/></svg>Yonda hisobotini yuklash</button></div>
<section class="g" style="border-radius: 24px; padding: 4px 6px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th("O'quvchi", 'left')}${th('Guruh', 'left')}${th('Kelgan / dars', 'right')}${th('Davomat', 'right')}${th('Subsidiya', 'right')}${th('Holat', 'left')}</tr></thead><tbody>${st.map(x => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${td(`<b>${esc(x.name)}</b>`, 'left')}${td(esc(x.group), 'left')}${td(x.lessons == null ? '—' : `${x.came}/${x.lessons}`, 'right')}${td(x.lessons ? Math.round(x.came / x.lessons * 100) + '%' : '—', 'right')}${td(x.subsidy == null ? '—' : fmt(x.subsidy), 'right')}${td(badge(x), 'left')}</tr>`).join('') || '<tr><td colspan="6" style="padding: 14px">—</td></tr>'}</tbody></table></section>
<p style="margin: 0; font-size: 13px; color: #4A5873">Sababsiz qoldirilgan har bir dars — yo'qotilgan subsidiya. 1–2-oy davomati 70% dan past bo'lsa — 3-oydan subsidiya 0; bunday o'quvchi «xavf» ro'yxatiga tushadi va ustozga eslatma ketadi. Subsidiya (oy) = narx × Face ID darslar / oydagi darslar.</p></div>`;
        el.querySelectorAll('[data-ft]').forEach(a => a.onclick = e => { e.preventDefault(); const t = TABS[a.dataset.ft]; window.switchTab(t[1], { ...t[2] }); });
    }

    // ── Yordamchi: Sertifikat sahifasi (J2-AsstCerts desktop ekvivalenti) ────
    async function renderCertsPage(ctx) {
        if (ctx?.twosixView === 'subsidy') return renderSubsidyPage();
        const el = document.getElementById('twosixRoot');
        shell().setTitle('Sertifikat qoʻshish', 'Ibrat farzandlari testi · har sertifikat alohida ID bilan qoʻshiladi');
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        let c;
        try { c = await api('/api/twosix/certs'); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        const me = c.items.filter(i => i.addedById === String(window.getCurrentUser?.()?.id || ''));
        const lv = {}; me.filter(i => i.state === 'zaxira').forEach(i => { lv[i.level] = (lv[i.level] || 0) + 1; });
        el.innerHTML = `<div class="v2-page" style="max-width:980px">
            ${c.alerts.length ? `<div class="g v2-panel" style="border:1.5px solid rgba(180,35,24,.3)"><b class="v2-red">⚠ Zaxira tugagan — menejerlar kutmoqda</b>${c.alerts.slice(0, 3).map(a => `<div style="font-size:13px;color:#4A5873">${esc(a.text)} · ${esc(new Date(a.at).toLocaleString('uz-UZ'))}</div>`).join('')}</div>` : ''}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px">
            <form class="g v2-panel" id="certForm"><h2>Yangi sertifikat</h2>
                <label style="display:flex;justify-content:space-between;align-items:center;font-size:14px">Daraja <select id="cLevel" class="g v2-input" style="min-width:0;width:120px;height:40px">${c.levels.map(l => `<option ${l === 'B2' ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
                <label style="display:flex;justify-content:space-between;align-items:center;font-size:14px">Sertifikat ID <input id="cNo" class="g v2-input" required style="width:200px;min-width:0;height:40px"></label>
                <label style="display:flex;justify-content:space-between;align-items:center;font-size:14px">Rasm <input id="cPhoto" type="file" accept="image/png,image/jpeg,image/webp" required></label>
                <div style="font-size:12.5px;color:#4A5873">Har sertifikat alohida ID bilan qoʻshiladi</div>
                <button type="submit" class="v2-primary">Zaxiraga qoʻshish</button><p id="cErr" role="alert" style="color:#B42318;font-size:13px;margin:0"></p></form>
            <div class="g v2-panel"><h2>Mening zaxiram</h2><div class="v2-list">${Object.keys(lv).length ? Object.entries(lv).map(([l, n]) => `<div><span style="flex:1">${esc(l)}</span><b>${n} ta</b></div>`).join('') : '<div>—</div>'}</div>
                <div style="font-size:13px;color:#4A5873">Umumiy zaxira: <b>${c.stock}</b> · kutayotganlar: <b>${c.waiting}</b></div></div></div>
            <div class="g v2-panel"><h2>Jurnal</h2><table class="v2-table"><thead><tr><th>Sertifikat</th><th>Qoʻshilgan</th><th>Holat</th><th>Oʻquvchi</th></tr></thead><tbody>${me.map(i => `<tr><td>${esc(i.level)} · #${esc(i.certNo)}</td><td>${d8(i.createdAt)}</td><td>${i.state === 'zaxira' ? '<b class="v2-green">zaxirada</b>' : 'ishlatildi'}</td><td>${esc(i.leadName || '—')}</td></tr>`).join('') || '<tr><td colspan="4">—</td></tr>'}</tbody></table></div></div>`;
        el.querySelector('#certForm').onsubmit = async e => {
            e.preventDefault();
            const file = el.querySelector('#cPhoto').files[0];
            const err = el.querySelector('#cErr');
            if (!file) { err.textContent = 'Rasm majburiy'; return; }
            const photo = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
            try { await api('/api/twosix/certs', { method: 'POST', body: JSON.stringify({ level: el.querySelector('#cLevel').value, certNo: el.querySelector('#cNo').value, photo }) }); window.showMiniToast?.("Zaxiraga qoʻshildi"); renderCertsPage(); }
            catch (x) { err.textContent = x.message; }
        };
    }

    // 7-bosqich: «Platformadan belgilash» (lc.2plus6.uz — API yo'q): o'quvchi kartasida bitta kun, statistikada ommaviy import
    document.addEventListener('click', async e => {
        const one = e.target.closest('#tsPlat');
        if (one) {
            const date = document.getElementById('tsPlatDate')?.value;
            try { const r = await api('/api/twosix/faceid/platform', { method: 'POST', body: JSON.stringify({ studentId: one.dataset.sid, dates: [date] }) }); window.showMiniToast?.(r.added ? 'Belgilandi' : 'Bu kunga belgi bor'); openDrawer(one.dataset.lead, 'att'); }
            catch (err) { window.showMiniToast?.(err.message); }
            return;
        }
        if (e.target.closest('#tsPlatBulk')) {
            window.V2HR.modal('Platformadan belgilash (jadval)', `<div style="font-size:13px;color:#4A5873">lc.2plus6.uz dan nusxalangan jadvalni yopishtiring: har qatorda ism va sana (CSV yoki matn). Ism boʻyicha moslanadi, mos kelmaganlar koʻrsatiladi.</div><textarea id="tsPT" rows="8" class="g v2-input" style="min-width:0;width:100%;box-sizing:border-box;padding:10px" placeholder="Haydarov Nasibillo, 01.12.2026"></textarea><div id="tsPR" style="font-size:12.5px"></div>`, async m => {
                const r = await api('/api/twosix/faceid/platform-import', { method: 'POST', body: JSON.stringify({ text: m.querySelector('#tsPT').value }) });
                m.querySelector('#tsPR').innerHTML = `Mos: <b>${r.matched}</b> · yozildi ${r.added} · oldin bor ${r.existed}${r.unmatched.length ? `<div style="color:#B42318;margin-top:4px">Mos kelmadi (${r.unmatched.length}):<br>${r.unmatched.slice(0, 40).map(u => esc(u.line + ' — ' + u.reason)).join('<br>')}</div>` : ''}`;
            }, 'Yozish');
        }
    });
    window.TwoSixV2 = { loadCounts, catCounts, renderInto, openFilter, statsHtml, renderCertsPage, openDrawer };
})();
