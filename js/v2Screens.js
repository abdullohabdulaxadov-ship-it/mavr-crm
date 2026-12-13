// Mavr CRM V2 — desktop, 9-bosqich: eski sahifalar o'rniga kanvas ekranlari.
// D-F1 Kassa, D-F4 Tushumlar, D-F6 Hisobot, D-H2 Davomat, D-H4 Ruxsatlar, D-H5 Vakansiyalar, D-A1 Sinov darslari,
// D-O1 O'quvchilar, D-M1 Target, D-L1 Mobil ilova, D-N1 Analitika, D-Z1 Sozlamalar.
// Markup kanvasdan (js/v2Tpl.js), ma'lumot — mavjud API va holatdan. Real ma'lumot yo'q joyda «—».
// Tahrir/saqlash: mavjud API (kassa smenasi, ruxsat tasdig'i) yoki eski sahifadagi to'liq vosita («eski ko'rinish»).
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const fmt = n => n == null || Number.isNaN(Number(n)) ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    // 0 → «0 so'm»; «—» faqat ma'lumot yo'q bo'lsa (null/undefined/NaN)
    const som = n => (n == null || !Number.isFinite(Number(n))) ? '—' : `${fmt(Math.round(Number(n)))} so'm`;
    const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
    const tz = d => new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Tashkent' }).replace(' ', 'T');
    const today = () => tz(Date.now()).slice(0, 10);
    const curMonth = () => today().slice(0, 7);
    const shiftMonth = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
    const dShort = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1].slice(0, 3)}` : '—'; };
    const hm = iso => iso ? tz(iso).slice(11, 16) : '';
    const isV2 = () => document.body.classList.contains('v2');
    const roleKey = () => window.MAVR_ROLE_MENU?.roleKeyOf?.(window.getCurrentUser?.()) || (['admin', 'boshliq', 'boshqaruvchi'].includes(String(window.getCurrentUser?.()?.role || '')) ? 'admin' : '');
    const gi = k => { try { const v = window.getItem(window.STORAGE_KEYS[k], []); return Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : v || []); } catch { return []; } };
    const emps = () => (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : gi('hrEmployees')).filter(e => e.status !== 'inactive');
    const toast = (m, t) => window.showMiniToast?.(m, t);
    const TAG = { green: 'background: rgba(21,128,61,0.10); color: #15803D', grey: 'background: rgba(22,35,59,0.06); color: #33415C', blue: 'background: rgba(39,81,159,0.10); color: #1D3E7D', red: 'background: rgba(180,35,24,0.10); color: #B42318', amber: 'background: rgba(180,83,9,0.10); color: #9A3412' };
    const tag = (t, c = 'grey') => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; ${TAG[c]}; white-space: nowrap">${esc(t)}</span>`;
    const csv = (name, head, rows) => { const s = [head.join(';'), ...rows.map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + s], { type: 'text/csv' })); a.download = name; a.click(); };

    // ── Umumiy vositalar ─────────────────────────────────────────────────────
    // Bo'lim ichida V2 ildizi va kanvas markupi
    function mount(secId, key, sub) {
        const T = window.V2Tpl?.[key]; const el = window.V2Ops?.takeRoot(secId);
        if (!T || !el) return null;
        shell()?.setTitle(T.t, sub || T.s);
        el.innerHTML = T.h;
        el.querySelectorAll('img[data-v2av]').forEach(i => i.closest('span[title]') ? i.closest('span[title]').remove() : i.remove());
        return el;
    }
    // Matn tugunidagi [..] joylarini ketma-ket qiymat bilan almashtirish; qolganlari «—»
    function fill(el, vals = []) {
        const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const nodes = []; let n;
        while ((n = w.nextNode())) if (/\[[^\]]*\]/.test(n.nodeValue)) nodes.push(n);
        let i = 0;
        nodes.forEach(t => { t.nodeValue = t.nodeValue.replace(/\[[^\]]*\]/g, () => { const v = vals[i++]; return v == null || v === '' ? '—' : String(v); }); });
    }
    // KPI kartochkalari (.rise): [qiymat, izoh]
    function kpis(el, list) {
        [...el.querySelectorAll('.rise')].forEach((c, i) => { const x = list[i]; if (!x) return; const sp = c.querySelectorAll(':scope > span'); if (sp[1]) sp[1].textContent = x[0] ?? '—'; if (x[1] != null && sp[2]) sp[2].textContent = x[1]; if (x[2]) sp[2].style.color = x[2]; });
    }
    // Jadval tanasini real qatorlar bilan almashtirish (birinchi qator uslubi saqlanadi)
    function rows(table, items, cells, empty = '—') {
        if (!table) return;
        const body = table.tBodies[0] || table; const tpl = body.rows[0];
        const trSt = tpl?.getAttribute('style') || 'border-top: 1px solid rgba(22,35,59,0.07); height: 48px';
        const tdSt = tpl ? [...tpl.cells].map(c => c.getAttribute('style') || '') : [];
        const ncol = table.tHead?.rows[0]?.cells.length || tdSt.length || 1;
        body.innerHTML = items.length ? items.map(x => `<tr style="${trSt}"${x.__attr || ''}>${cells(x).map((c, i) => `<td style="${tdSt[i] || tdSt[0] || 'padding: 8px 14px'}">${c}</td>`).join('')}</tr>`).join('')
            : `<tr style="${trSt}"><td colspan="${ncol}" style="${tdSt[0] || 'padding: 8px 14px'}; color: #4A5873">${esc(empty)}</td></tr>`;
    }
    const byText = (el, sel, text) => [...el.querySelectorAll(sel)].find(b => b.textContent.replace(/\s+/g, ' ').trim() === text);
    const onBtn = (el, text, fn, sel = 'button,a') => { const b = byText(el, sel, text); if (b) b.onclick = e => { e.preventDefault(); fn(b, e); }; return b; };
    // Tablar: matn → harakat
    function tabs(el, map) {
        el.querySelectorAll('[role=tab]').forEach(a => { const t = a.firstChild?.nodeValue?.trim() || a.textContent.trim(); const f = map[t]; if (f) a.onclick = e => { e.preventDefault(); f(); }; });
    }
    const setTab = (a, on) => { if (!a) return; a.setAttribute('aria-selected', String(on)); a.style.fontWeight = on ? '700' : '500'; a.style.background = on ? '#16233B' : ''; a.style.color = on ? '#FFFFFF' : '#33415C'; };
    const selectTab = (el, text) => { const a = byText(el, '[role=tab]', text) || [...el.querySelectorAll('[role=tab]')].find(x => x.firstChild?.nodeValue?.trim() === text); if (!a) return; a.parentElement.querySelectorAll('[role=tab]').forEach(x => setTab(x, x === a)); };
    // Tugma ustiga ko'rinmas select (kanvas «dropdown» tugmasi saqlanadi)
    function dropdown(btn, label, opts, val, onChange) {
        if (!btn) return;
        btn.style.position = 'relative';
        const cur = opts.find(o => o[0] === val);
        if (cur) btn.firstChild.nodeValue = cur[1];
        const s = document.createElement('select');
        s.setAttribute('aria-label', label); s.style.cssText = 'position: absolute; inset: 0; opacity: 0; cursor: pointer';
        s.innerHTML = `<option value="">${esc(label)}: hammasi</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}`;
        s.onchange = () => onChange(s.value); btn.appendChild(s);
    }
    // Eski (to'liq tahrir) ko'rinishiga o'tish — mavjud funksionallik shu yerda saqlanadi
    function old(tab, ctx = {}) { window.__v2old = true; try { window.switchTab(tab, ctx); } finally { window.__v2old = false; } }
    const avatarImg = (name, id, src, size = 30) => shell()?.avatar(name, size, { id, src }) || '';

    const FIN = { 'Umumiy': ['finance', { financeSection: 'kpi' }], 'Kassa': ['finance', { financeSection: 'tolovlar' }], 'Tushumlar': ['finance', { financeSection: 'cashflow' }], 'Xarajatlar': ['finance', { financeSection: 'xarajatlar' }], 'Maoshlar': ['v2page', { v2page: 'salary' }], '2+6 subsidiya': ['twosix', { twosixView: 'subsidy' }], 'Kommunal': ['v2page', { v2page: 'kommunal' }], 'Hisobot': ['finance', { financeSection: 'moliyaviy-reja' }] };
    const HR = { 'Xodimlar': 'xodimlar', 'Davomat (Face ID)': 'davomat', 'Jarimalar': 'jarimalar', 'Ruxsatlar': 'ruxsatlar', 'Vakansiyalar': 'vakansiya', 'Tuzilma': 'org-struktura', "Yo'riqnomalar": 'yoriqnomalar' };
    // Qabulxona Moliyada faqat kassa va tushumlarni koʻradi (Umumiy/Xarajatlar/Hisobot serverda 403) — qolgan tablar yashiriladi
    const FIN_QABUL = ['Kassa', 'Tushumlar'];
    const finTabs = el => {
        tabs(el, Object.fromEntries(Object.entries(FIN).map(([l, [t, c]]) => [l, () => window.switchTab(t, { ...c })])));
        if (window.MAVR_ROLE_MENU?.roleKeyOf?.(window.getCurrentUser?.()) === 'qabulxona')
            el.querySelectorAll('[role=tab]').forEach(a => { const t = a.firstChild?.nodeValue?.trim() || a.textContent.trim(); if (FIN[t] && !FIN_QABUL.includes(t)) a.style.display = 'none'; });
    };
    const hrTabs = el => tabs(el, Object.fromEntries(Object.entries(HR).map(([l, s]) => [l, () => window.switchTab('hr', { hrSection: s })])));
    // Eski ko'rinishga havola (kanvas ohangida, kichik)
    const oldLink = (label, attr) => `<a href="#" ${attr} style="font-size: 13px; font-weight: 600; align-self: center">${esc(label)}</a>`;

    // ── D-F1: Moliya · Kassa (naqd qoldiq, smena, chiqim, inkassatsiya) ─────
    // Kichik shisha oyna: summa + izoh. Natija — {amount, note} yoki null
    function askMove(title, { note = '', notePh = '', needNote = false, amount = '' } = {}) {
        return new Promise(res => {
            const w = document.createElement('div');
            w.style.cssText = 'position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; background: rgba(22,35,59,0.28)';
            w.innerHTML = `<form class="g" style="width: 380px; border-radius: 24px; padding: 22px; display: flex; flex-direction: column; gap: 12px; background: rgba(255,255,255,0.94)">
              <h2 class="h" style="margin: 0; font-size: 19px">${esc(title)}</h2>
              <label style="font-size: 12.5px; font-weight: 600; color: #4A5873">Summa (so'm)<input name="a" inputmode="numeric" required value="${esc(amount)}" style="display: block; width: 100%; box-sizing: border-box; margin-top: 6px; height: 44px; border-radius: 13px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; font-size: 15px"></label>
              ${notePh ? `<label style="font-size: 12.5px; font-weight: 600; color: #4A5873">${esc(note)}<input name="n" ${needNote ? 'required' : ''} placeholder="${esc(notePh)}" style="display: block; width: 100%; box-sizing: border-box; margin-top: 6px; height: 44px; border-radius: 13px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; font-size: 14px"></label>` : ''}
              <div style="display: flex; gap: 8px; justify-content: flex-end"><button type="button" class="g" data-x style="height: 42px; padding: 0 16px; border-radius: 13px; font-weight: 600">Bekor</button><button style="height: 42px; padding: 0 18px; border-radius: 13px; font-weight: 700; background: #16233B; color: #fff; border: 0">Saqlash</button></div></form>`;
            const done = v => { w.remove(); res(v); };
            w.querySelector('[data-x]').onclick = () => done(null);
            w.onclick = e => { if (e.target === w) done(null); };
            w.querySelector('form').onsubmit = e => { e.preventDefault(); const f = e.target; const n = Number(String(f.a.value).replace(/\D/g, '')); if (!Number.isFinite(n)) return; done({ amount: n, note: f.n ? f.n.value.trim() : '' }); };
            document.body.appendChild(w); w.querySelector('input').focus();
        });
    }
    const CASH = { range: 'bugun' };
    async function cashMove(type, body) {
        const me = window.getCurrentUser?.() || {};
        const key = 'cm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
        return api('/api/v2/cash/moves', { method: 'POST', headers: { 'X-Cash-Actor-Id': me.id || '', 'Idempotency-Key': key }, body: JSON.stringify({ type, ...body }) });
    }
    async function cash() {
        const el = mount('tab-finance', 'F1'); if (!el) return;
        finTabs(el);
        el.querySelector(':scope > p')?.remove(); // kanvasdagi dizayn izohi
        const [day, mv] = await Promise.all([api('/api/v2/cash/day').catch(() => null), api('/api/v2/cash/moves?range=' + CASH.range).catch(() => null)]);
        if (!el.isConnected) return;
        // Qora karta: kassada hozir (naqd)
        const hero = el.querySelector('section.gd');
        if (hero) {
            hero.querySelector('.h').textContent = day ? som(day.drawer) : '—';
            const sp = hero.querySelectorAll(':scope > span')[1];
            if (sp) sp.textContent = !day ? '—' : day.shift ? `Smena yopildi · ${hm(day.shift.closedAt)}` : day.open ? `Smena: ${day.open.byName || 'qabulxona'} · ${hm(day.open.at)} dan` : 'Smena ochilmagan';
        }
        const inAll = day ? day.total + day.bookTotal : null;
        kpis(el, [[day ? som(inAll) : '—', 'naqd + boshqa'], [day ? som(day.outflow) : '—', 'xarajat + inkassatsiya'], [day ? som(day.opening) : '—', day?.open ? hm(day.open.at) : 'smena ochilmagan']]);
        // Davr tablari
        const seg = el.querySelectorAll('[role=tablist]')[1];
        if (seg) seg.querySelectorAll('[role=tab]').forEach(a => { const k = a.textContent.trim().toLowerCase(); setTab(a, k === CASH.range); a.onclick = e => { e.preventDefault(); CASH.range = k; cash(); }; });
        const items = mv?.items || [];
        const multi = CASH.range !== 'bugun';
        rows(el.querySelector('table'), items.slice(0, 60), x => [multi ? `${dShort(x.date)} ${hm(x.at)}` : hm(x.at), `<b>${esc(x.what)}</b>`, esc(x.type || ''),
            `<b style="color: ${x.amount < 0 ? '#B42318' : x.kind === 'open' || x.kind === 'close' ? '#16233B' : '#15803D'}">${x.amount < 0 ? '−' + fmt(-x.amount) : (x.kind === 'payment' || x.kind === 'book' ? '+' : '') + fmt(x.amount)}</b>`, esc(x.by || 'Qabulxona')], 'Harakat yo‘q');
        const closed = !!day?.shift; const opened = !!day?.open;
        const fail = e => toast(e.message || 'Xato', 3500);
        // Smena ochilmagan — asosiy tugma «Smenani ochish»
        const closeBtn = onBtn(el, 'Smenani yopish', async () => {
            if (!opened) {
                const r = await askMove("Smenani ochish — boshlang'ich qoldiq", { amount: '0' }); if (!r) return;
                try { await cashMove('open', { amount: r.amount }); toast('Smena ochildi'); cash(); } catch (e) { fail(e); }
                return;
            }
            if (!confirm(`Smena yopilsinmi? Kassada: ${som(day.drawer)}`)) return;
            try { await api('/api/v2/cash/close', { method: 'POST', body: JSON.stringify({ date: day.date, name: window.getCurrentUser?.()?.name || '' }) }); toast('Smena yopildi'); cash(); } catch (e) { fail(e); }
        });
        if (closeBtn) { if (closed) { closeBtn.disabled = true; closeBtn.textContent = 'Smena yopildi'; closeBtn.style.opacity = '.6'; } else if (!opened) closeBtn.textContent = 'Smenani ochish'; }
        const guard = b => { if (b && (closed || !opened)) { b.disabled = true; b.style.opacity = '.55'; b.title = closed ? 'Smena yopilgan' : 'Avval smenani oching'; } };
        guard(onBtn(el, 'Chiqim (xarajat)', async () => {
            const r = await askMove('Chiqim (xarajat)', { note: 'Nima uchun', notePh: 'masalan: kitob chop etish', needNote: true }); if (!r) return;
            try { await cashMove('expense', r); toast('Chiqim yozildi'); cash(); } catch (e) { fail(e); }
        }));
        guard(onBtn(el, 'Inkassatsiya', async () => {
            const r = await askMove('Inkassatsiya', { amount: String(day?.drawer || ''), note: 'Kimga / qayerga', notePh: 'bank' }); if (!r) return;
            try { await cashMove('collection', r); toast('Inkassatsiya yozildi'); cash(); } catch (e) { fail(e); }
        }));
        onBtn(el, "To'lov qabul qilish", () => window.switchTab('students'));
    }

    // ── D-F4: Moliya · Tushumlar ─────────────────────────────────────────────
    const INC = { month: '', course: '', group: '', method: '', by: '' };
    async function income() {
        const el = mount('tab-finance', 'F4'); if (!el) return;
        finTabs(el);
        const mon = INC.month || curMonth(); const mName = MONTHS[Number(mon.slice(5)) - 1];
        const led = await api('/api/v2/finance/ledger?month=' + mon).catch(() => null);
        if (!el.isConnected) return;
        const all = led?.items || [];
        const sumC = c => all.filter(x => x.course === c).reduce((a, x) => a + x.amount, 0);
        const kp = el.querySelectorAll('.rise'); if (kp[0]) kp[0].querySelector('span').textContent = `${cap(mName)} tushumi`;
        fill(el, [led ? som(led.total) : '—', led ? som(sumC('Ingliz tili')) : '—', led ? som(sumC('2+6')) : '—', led ? som(sumC('PMT')) : '—']);
        const list = all.filter(x => (!INC.course || x.course === INC.course) && (!INC.group || x.group === INC.group) && (!INC.method || x.method === INC.method) && (!INC.by || x.by === INC.by));
        rows(el.querySelector('table'), list.slice(0, 50), x => [dShort(x.date), `<b>${esc(x.studentName)}</b>`, esc(x.group || '—'), esc(x.method), `<b style="color: #15803D">+${fmt(x.amount)}</b>`, esc(x.by || '—')]);
        const uniq = k => [...new Set(all.map(x => x[k]).filter(Boolean))].map(v => [v, v]);
        const months = [0, -1, -2, -3].map(k => shiftMonth(curMonth(), k)).map(m => [m, `Davr: ${MONTHS[Number(m.slice(5)) - 1]}`]);
        const per = byText(el, 'button', 'Davr: dekabr') || [...el.querySelectorAll('button')].find(b => /^Davr:/.test(b.textContent.trim()));
        if (per) { per.firstChild.nodeValue = `Davr: ${mName}`; dropdown(per, 'Davr', months, mon, v => { INC.month = v; income(); }); per.querySelector('select option').remove(); }
        dropdown(byText(el, 'button', 'Kurs'), 'Kurs', [['Ingliz tili', 'Ingliz tili'], ['2+6', '2+6'], ['PMT', 'PMT']], INC.course, v => { INC.course = v; income(); });
        dropdown(byText(el, 'button', 'Guruh'), 'Guruh', uniq('group'), INC.group, v => { INC.group = v; income(); });
        dropdown(byText(el, 'button', 'Usul'), 'Usul', uniq('method'), INC.method, v => { INC.method = v; income(); });
        dropdown(byText(el, 'button', 'Menejer'), 'Menejer', uniq('by'), INC.by, v => { INC.by = v; income(); });
        const xl = onBtn(el, 'Excel', () => csv(`tushumlar-${mon}.csv`, ['Sana', "O'quvchi", 'Guruh', 'Kurs', 'Usul', 'Summa', 'Menejer'], list.map(x => [x.date, x.studentName, x.group, x.course, x.method, x.amount, x.by])));
        xl?.insertAdjacentHTML('beforebegin', oldLink('Cash flow (eski)', 'id="v2IncOld"'));
        el.querySelector('#v2IncOld')?.addEventListener('click', e => { e.preventDefault(); old('finance', { financeSection: 'cashflow' }); });
    }

    // ── D-F6: Moliya · Hisobot (foyda va zarar) ─────────────────────────────
    const REP = { month: '' };
    async function report() {
        const el = mount('tab-finance', 'F6'); if (!el) return;
        finTabs(el);
        const mon = REP.month || curMonth(); const prev = shiftMonth(curMonth(), -1);
        // Oy tanlovi: o'tgan oy va joriy oy
        const seg = el.querySelectorAll('[role=tablist]')[1];
        if (seg) { const a = seg.querySelectorAll('[role=tab]'); [prev, curMonth()].forEach((m, i) => { if (!a[i]) return; a[i].textContent = cap(MONTHS[Number(m.slice(5)) - 1]); setTab(a[i], m === mon); a[i].onclick = e => { e.preventDefault(); REP.month = m; report(); }; }); }
        // Tushum, xarajat, maosh va sof foyda — yagona manba (/api/v2/finance/summary → services/revenue.js)
        const [led, sm] = await Promise.all([api('/api/v2/finance/ledger?month=' + mon).catch(() => null), api('/api/v2/finance/summary?month=' + mon).catch(() => null)]);
        if (!el.isConnected) return;
        const items = led?.items || [];
        const sumC = c => items.filter(x => x.course === c).reduce((a, x) => a + x.amount, 0);
        const e = sm?.expenses || {};
        const salary = e.salary || 0;
        const rent = (e.ijara || 0) + (e.kommunal || 0);
        const ads = e.reklama || 0;
        const other = (e.kitob || 0) + (e.ofis || 0) + (e.boshqa || 0);
        const inc = sm ? sm.income : (led ? led.total : null);
        const profit = sm ? sm.profit : null;
        const neg = v => sm ? som(v) : '—';
        const students = new Set(items.map(x => x.studentName)).size;
        const leadsN = (() => { try { const b = window.getLeadBuckets?.() || {}; return Object.values(b).flat().filter(l => String(l.createdAt || l.date || '').startsWith(mon)).length; } catch { return 0; } })();
        fill(el, [som(inc), led ? som(sumC('Ingliz tili')) : '—', led ? som(sumC('2+6')) : '—', led ? som(sumC('PMT')) : '—', neg(salary), neg(rent), neg(ads), neg(other), som(profit),
            items.length ? som(inc / items.length) : '—', students ? som((salary + rent + ads + other) / students) : '—', !sm ? '—' : !ads ? "0 so'm" : leadsN ? som(ads / leadsN) : '—', inc ? `${Math.round(profit / inc * 100)}%` : '—']);
        // «−—» ko'rinmasin
        el.querySelectorAll('b').forEach(b => { if (b.textContent === '−—') b.textContent = '—'; });
        const head = byText(el, 'button', 'PDF');
        if (head) head.onclick = () => window.print();
        onBtn(el, 'Excel', () => csv(`hisobot-${mon}.csv`, ['Modda', 'Summa'], [['Tushum (jami)', inc], ['Ingliz tili', sumC('Ingliz tili')], ['2+6', sumC('2+6')], ['PMT', sumC('PMT')], ['Maoshlar', -salary], ['Ijara va kommunal', -rent], ['Reklama', -ads], ['Boshqa xarajatlar', -other], ['Sof foyda', profit]]));
        head?.insertAdjacentHTML('beforebegin', oldLink('Moliyaviy reja', 'id="v2RepOld"'));
        el.querySelector('#v2RepOld')?.addEventListener('click', e => { e.preventDefault(); old('finance', { financeSection: 'moliyaviy-reja' }); });
    }

    // ── D-H2: HR · Davomat (Face ID) ─────────────────────────────────────────
    const ATT = { day: 0, dept: '' };
    const ROLE = r => r === 'admin' ? 'Rahbar' : /boshqaruv/.test(r) ? 'Boshqaruvchi' : /rop/.test(r) ? 'ROP' : /sotuv|sales/.test(r) ? 'Sotuv' : /yordam/.test(r) ? 'Yordamchi' : /oqituvchi|teacher|ustoz/.test(r) ? 'Ustoz' : /admin|qabul/.test(r) ? 'Qabulxona' : /toza/.test(r) ? 'Tozalovchi' : /hr/.test(r) ? 'HR' : /target/.test(r) ? 'Marketing' : 'Boshqa';
    async function attendance() {
        const el = mount('tab-hr', 'H2'); if (!el) return;
        hrTabs(el);
        const d = new Date(Date.now() - ATT.day * 864e5); const date = tz(d).slice(0, 10);
        // Kechikish: server hisobi (xodim ish grafigi + salaryRules.LATE, Asia/Tashkent) — /api/v2/hr/attendance-day
        const [r, ad] = await Promise.all([api('/api/face-attendance/attempts?date=' + date).catch(() => null), api('/api/v2/hr/attendance-day?date=' + date).catch(() => null)]);
        if (!el.isConnected) return;
        const sched = new Map((ad?.rows || []).map(x => [String(x.id), x]));
        const marks = (r?.attempts || []).filter(m => m.ok !== false);
        const staff = emps().filter(e => e.role !== 'admin' && (!ATT.dept || ROLE(e.role) === ATT.dept));
        const per = staff.map(e => {
            const m = marks.filter(x => x.employeeId === e.id).sort((a, b) => a.time.localeCompare(b.time));
            const inn = m.find(x => x.status === 'in'); const brk = m.find(x => x.status === 'break'); const out = [...m].reverse().find(x => x.status === 'out');
            const teacher = /oqituvchi|teacher|ustoz|yordam/.test(e.role);
            const sc = sched.get(String(e.id));
            const late = !!inn && !!sc && sc.lateMinutes > 0;
            const lastK = m.length ? m[m.length - 1].status : '';
            return { e, inn, brk, out, teacher, late, sc, lunch: lastK === 'break', absent: !inn };
        });
        const total = staff.length;
        // «Bugungi vaqt chizig'i»: 07:00–19:00 o'qi; ishda (in→out/hozir), tushlik (break→in), chegara (grafik boshi)
        const T0 = 7 * 60, SPAN = 12 * 60;
        const mins = t => { const m = /^(\d{1,2}):(\d{2})/.exec(String(t || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
        const pc = v => `${Math.max(0, Math.min(100, (v - T0) / SPAN * 100)).toFixed(1)}%`;
        const nowM = ATT.day === 0 ? mins(tz(Date.now()).slice(11, 16)) : 19 * 60;
        const bar = (from, to, css) => `<div style="position: absolute; left: ${pc(from)}; width: calc(${pc(Math.max(from, to))} - ${pc(from)}); top: 8px; height: 22px; border-radius: 8px; ${css}"></div>`;
        const LUNCH = 'background: repeating-linear-gradient(45deg,#FFFFFF,#FFFFFF 4px,#C7D3EA 4px,#C7D3EA 8px)';
        const sec = el.querySelectorAll('section')[0];
        const legend = sec?.querySelector('h2')?.nextElementSibling;
        if (sec) sec.querySelector('h2').textContent = ATT.day === 0 ? "Bugungi vaqt chizig'i" : "Kechagi vaqt chizig'i";
        const lim = mins(per.find(x => x.sc)?.sc?.start) ?? 9 * 60;
        if (legend) legend.textContent = `■ ishda · ▨ tushlik · | ${String(Math.floor(lim / 60)).padStart(2, '0')}:${String(lim % 60).padStart(2, '0')} chegara`;
        [...(sec?.children || [])].slice(2).forEach(n => n.remove());
        const st = x => x.out ? tag('Ketdi', 'grey') : x.lunch ? tag('Tushlikda', 'blue') : x.late ? tag(`Kechikdi ${x.sc.lateMinutes} daq`, 'amber') : x.inn ? tag('Ishda', 'green') : ATT.day === 0 ? tag('Face ID kutilmoqda', 'grey') : tag('Kelmadi', 'red');
        const sorted = per.sort((a, b) => Number(!!b.inn) - Number(!!a.inn) || String(a.e.name).localeCompare(String(b.e.name)));
        sec?.insertAdjacentHTML('beforeend', sorted.map(x => {
            const m = marks.filter(k => k.employeeId === x.e.id).sort((p, q) => p.time.localeCompare(q.time));
            let bars = '';
            if (x.inn) {
                const s0 = mins(x.inn.time), e0 = x.out ? mins(x.out.time) : nowM;
                bars += bar(s0, e0, `background: ${x.late ? '#F59E0B' : '#27519F'}; opacity: ${x.out ? 1 : 0.55}`);
                m.forEach((k, i) => { if (k.status === 'break') { const back = m.slice(i + 1).find(z => z.status === 'in'); bars += bar(mins(k.time), back ? mins(back.time) : (x.out ? mins(x.out.time) : nowM), LUNCH); } });
            }
            const sl = mins(x.sc?.start) ?? lim;
            const sub = `${ROLE(x.e.role)} · keldi ${x.inn?.time || '—'}${x.out ? ` · ketdi ${x.out.time}` : ''}`;
            return `<div style="display: grid; grid-template-columns: 230px 1fr 160px; gap: 12px; align-items: center; padding: 8px 0; border-top: 1px solid rgba(22,35,59,0.07)"><div style="display: flex; gap: 10px; align-items: center">${avatarImg(x.e.name, x.e.id, x.e.avatar, 36)}<div><b style="font-size: 13.5px">${esc(x.e.name)}</b><div style="font-size: 12px; color: #4A5873">${esc(sub)}</div></div></div><div style="position: relative; height: 38px; border-radius: 10px; background: rgba(22,35,59,0.04)">${bars}<div style="position: absolute; left: ${pc(sl)}; top: 0; bottom: 0; width: 2px; background: rgba(180,35,24,0.5)"></div></div><div style="text-align: right">${st(x)}</div></div>`;
        }).join('') || '<div style="padding: 14px 0; color: #4A5873; font-size: 13px">Xodim yo‘q</div>');
        // «Jonli»: Face ID belgilari (eng yangisi tepada)
        const live = el.querySelectorAll('section')[1];
        if (live) {
            [...live.children].slice(1).forEach(n => n.remove());
            const byId = new Map(emps().map(e => [e.id, e]));
            const ev = marks.filter(k => byId.has(k.employeeId)).sort((p, q) => q.time.localeCompare(p.time)).slice(0, 8);
            const txt = (k, i, all) => {
                if (k.status === 'break') return 'tushlikka chiqdi';
                if (k.status === 'out') return 'ketdi · Face ID ✓';
                const prev = all.filter(z => z.employeeId === k.employeeId && z.time < k.time);
                if (prev.some(z => z.status === 'break')) return 'tushlikdan qaytdi';
                const sc = sched.get(String(k.employeeId));
                return sc?.lateMinutes > 0 ? `keldi · ${sc.lateMinutes} daq kechikdi` : 'keldi · Face ID ✓ · binoda';
            };
            live.insertAdjacentHTML('beforeend', ev.map((k, i) => { const e = byId.get(k.employeeId); return `<div style="display: flex; gap: 10px; align-items: center; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07)">${avatarImg(e.name, e.id, e.avatar, 30)}<div style="flex: 1; font-size: 13px"><b>${esc(String(e.name).split(' ')[0])}</b> ${esc(txt(k, i, marks))}${k.selfReported ? `<div style="font-size: 11.5px; color: #4A5873">qo‘lda kiritilgan · Face ID ${esc(k.verifiedTime)}</div>` : ''}</div><span style="font-size: 12px; color: #4A5873">${esc(k.time)}</span></div>`; }).join('') || '<div style="padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13px; color: #4A5873">Hozircha Face ID belgisi yo‘q</div>');
        }
        const late1 = per.filter(x => x.late)[0], abs1 = per.filter(x => x.absent)[0];
        kpis(el, [[`${per.filter(x => x.inn).length}/${total}`, 'Face ID belgisi'], [String(per.filter(x => x.inn && !x.late).length), `${String(Math.floor(lim / 60)).padStart(2, '0')}:${String(lim % 60).padStart(2, '0')} gacha`], [String(per.filter(x => x.late).length), late1 ? `${String(late1.e.name).split(' ')[0]} · ${late1.sc.lateMinutes} daq` : '—'], [String(per.filter(x => x.lunch).length), 'hozir'], [String(per.filter(x => x.absent).length), abs1 ? `${String(abs1.e.name).split(' ')[0]}${ATT.day === 0 ? ' · hali kelmagan' : ' · sababi yo‘q'}` : '—']]);
        const seg = el.querySelectorAll('[role=tablist]')[1];
        if (seg) seg.querySelectorAll('[role=tab]').forEach((a, i) => { setTab(a, i === ATT.day); a.onclick = e => { e.preventDefault(); if (i < 2) { ATT.day = i; attendance(); } else old('hr', { hrSection: 'davomat' }); }; });
        dropdown(byText(el, 'button', "Bo'lim"), "Bo'lim", [...new Set(emps().map(e => ROLE(e.role)))].map(v => [v, v]), ATT.dept, v => { ATT.dept = v; attendance(); });
        // Excel eksport (CSV, Excel ochadi)
        onBtn(el, 'Excel', () => csv(`davomat-${date}.csv`, ['Xodim', "Bo'lim", 'Grafik', 'Keldi', 'Tushlik', 'Ketdi', 'Kechikish (daq)', 'Holat'], sorted.map(x => [x.e.name, ROLE(x.e.role), x.sc ? `${x.sc.start}-${x.sc.end}` : '', x.inn?.time || '', x.brk?.time || '', x.out?.time || '', x.late ? x.sc.lateMinutes : 0, x.out ? 'Ketdi' : x.lunch ? 'Tushlikda' : x.late ? 'Kechikdi' : x.inn ? 'Ishda' : 'Kelmadi'])));
        onBtn(el, 'Bino va radius', () => old('hr', { hrSection: 'davomat' }));
        // D-H2c: «Tashqarida / javob so'raganlar» (ish safari, javob so'ragan, ruxsatsiz) — js/face-outside.js
        window.MavrFaceOutside?.render(el, date);
        // D-RuxsatArizalar: ruxsat arizalari va kelmagan kunlar izohlari — js/ruxsat-desk.js
        window.MavrRuxsatDesk?.render(el);
    }

    // ── D-H4: HR · Ruxsatlar ─────────────────────────────────────────────────
    async function leaves() {
        const el = mount('tab-hr', 'H4'); if (!el) return;
        hrTabs(el);
        const d = await api('/api/leaves').catch(() => null);
        if (!el.isConnected) return;
        const s = d?.summary || {};
        kpis(el, [[String(s.pending ?? '—')], [String(s.approved ?? '—')], [String(s.rejected ?? '—')], [String(s.cancelled ?? '—')]]);
        const ST = { pending: ['Kutmoqda', 'amber'], approved: ['Tasdiqlangan', 'green'], rejected: ['Rad etilgan', 'red'], cancelled: ['Bekor', 'grey'] };
        const btn = (t, a, id, primary) => `<button type="button" data-lv="${a}" data-id="${esc(id)}" style="height: 32px; padding: 0 12px; border-radius: 10px; font-size: 12.5px; font-weight: 700; ${primary ? 'border: 0; background: #27519F; color: #FFFFFF' : 'border: 1px solid rgba(22,35,59,0.14); background: #FFFFFF; color: #B42318'}">${t}</button>`;
        const per = x => x.from === x.to ? dShort(x.from) : `${dShort(x.from)} – ${dShort(x.to)}`;
        rows(el.querySelector('table'), d?.requests || [], x => [`<div style="display: flex; gap: 10px; align-items: center">${avatarImg(x.employeeName, x.employeeId)}<b>${esc(x.employeeName || x.employeeId)}</b></div>`, `${esc(x.kindLabel)} (${x.days} kun)`, per(x), esc(x.reason || '—'), x.status === 'pending' ? `<div style="display: flex; gap: 6px; align-items: center">${tag('Kutmoqda', 'amber')}${btn('Tasdiqlash', 'approve', x.id, true)}${btn('Rad', 'reject', x.id)}</div>` : tag(...(ST[x.status] || [x.status, 'grey']))], "Ruxsat so'rovi yo'q");
        el.querySelectorAll('[data-lv]').forEach(b => b.onclick = async () => {
            const note = b.dataset.lv === 'reject' ? prompt('Rad etish sababi (ixtiyoriy)') : '';
            if (note === null) return;
            try { await api(`/api/leaves/${b.dataset.id}/${b.dataset.lv}`, { method: 'POST', body: JSON.stringify({ note }) }); toast(b.dataset.lv === 'approve' ? 'Tasdiqlandi' : 'Rad etildi'); leaves(); } catch (e) { toast(e.message, 3500); }
        });
        // «Ruxsat berish» kanvasda yo'q — xodim kartasida (HR › Xodim) va mobil ilovada qoladi
    }

    // ── D-H5: HR · Vakansiyalar (nomzodlar oqimi) ────────────────────────────
    const VAC = { v: '' };
    const VCOL = [['Kandidatlar', ['kandidatlar']], ["1-filtrdan o'tdi", ['birinchi-filtr', 'qayta-aloqa', 'javob-bermadi']], ['Suhbat', ['suhbat-belgilandi', 'suhbatga-keldi', 'yakuniy-suhbat']], ['Sinov muddati', ['test', 'sinov']], ['Qabul qilindi', ['qabul', 'qabul-qilindi', 'ishga-olindi']]];
    async function vacancies() {
        const el = mount('tab-hr', 'H5'); if (!el) return;
        hrTabs(el);
        const d = await api('/api/hr/candidates').catch(() => null);
        if (!el.isConnected) return;
        const all = (d?.candidates || []).filter(c => !VAC.v || c.vacancyName === VAC.v);
        const cols = el.querySelectorAll('section');
        VCOL.forEach(([, keys], i) => {
            const sec = cols[i]; if (!sec) return;
            const list = all.filter(c => keys.includes(c.status));
            sec.querySelectorAll('article').forEach(a => a.remove());
            const cnt = sec.querySelector('div span'); if (cnt) cnt.textContent = String(list.length);
            sec.insertAdjacentHTML('beforeend', list.map(c => `<article class="g" data-cand="${esc(c.id)}" style="border-radius: 16px; padding: 12px; display: grid; gap: 4px; cursor: pointer"><b style="font-size: 13.5px">${esc(c.fullName || '—')}</b><span style="font-size: 12.5px; color: #4A5873">${esc(c.vacancyName || '—')} · ${dShort(c.createdAt)}</span></article>`).join(''));
        });
        dropdown(byText(el, 'button', 'Vakansiya'), 'Vakansiya', [...new Set((d?.candidates || []).map(c => c.vacancyName).filter(Boolean))].map(v => [v, v]), VAC.v, v => { VAC.v = v; vacancies(); });
        el.querySelectorAll('[data-cand]').forEach(a => a.onclick = () => old('hr', { hrSection: 'vakansiya' }));
        onBtn(el, 'Vakansiya ochish', () => old('hr', { hrSection: 'vakansiya' }));
        tabs(el, { "Yo'riqnomalar": () => window.switchTab('hr', { hrSection: 'yoriqnomalar' }) });
    }

    // ── D-A1: Akademik · Sinov darslari ──────────────────────────────────────
    async function trials() {
        const el = mount('tab-teachers-section', 'A1'); if (!el) return;
        // ROP: faqat «Sinov darslari» (qolgan tablar admin bo'limlari)
        if (roleKey() === 'rop') [...el.querySelectorAll('[role=tab]')].filter(b => ["Yordamchi mashg'ulotlari", 'Ustozlar reytingi', 'Darslik'].includes(b.textContent.trim())).forEach(b => { b.style.display = 'none'; });
        tabs(el, { 'Sinov darslari': () => window.switchTab('teachers-section', { teachersSection: 'trial' }), "Yordamchi mashg'ulotlari": () => window.switchTab('assistant-sessions'), 'Ustozlar reytingi': () => window.switchTab('teachers-section', { teachersSection: 'rating' }), 'Darslik': () => window.switchTab('teachers-section', { teachersSection: 'textbook' }) });
        // Guruh va vaqt — sinov yozuvi (study_trial_slots) va lid yozuvidan (/api/v2/trials)
        const r = await api('/api/v2/trials').catch(() => null);
        if (!el.isConnected) return;
        const MON3 = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
        const whenOf = x => x.date ? `${Number(x.date.slice(8, 10))}-${MON3[Number(x.date.slice(5, 7)) - 1]}${x.time ? ' ' + x.time.slice(0, 5) : ''}` : (x.time || '');
        const ST = { kelmadi: ['Kelmadi', 'red'], keldi: ['Keldi → qaror', 'green'], reja: ['Rejalashtirilgan', 'blue'] };
        // «Bu hafta»: sinov sanasi shu haftada (Du–Ya, Toshkent)
        const t0 = today(); const wd = (new Date(t0 + 'T12:00:00Z').getUTCDay() + 6) % 7;
        const wk0 = tz(Date.parse(t0 + 'T12:00:00+05:00') - wd * 864e5).slice(0, 10), wk1 = tz(Date.parse(t0 + 'T12:00:00+05:00') + (6 - wd) * 864e5).slice(0, 10);
        const inWeek = x => !!x.date && x.date >= wk0 && x.date <= wk1;
        const list = (r?.items || []).filter(inWeek).map(x => ({ l: x, teacher: x.teacher ? x.teacher.split(' ')[0] : '', when: whenOf(x), st: ST[x.state], group: x.group }));
        rows(el.querySelector('table'), list, x => [`<b>${esc(x.l.name || '—')}</b>`, esc(phoneFmt(x.l.phone) || '—'), esc([x.group, x.teacher].filter(Boolean).join(' · ') || '—'), esc(x.when || '—'), tag(...x.st)], "Hozirda sinov darsida o'quvchi yo'q");
        dropdown(byText(el, 'button', 'Ustoz'), 'Ustoz', [...new Set(list.map(x => x.teacher).filter(Boolean))].map(v => [v, v]), '', v => el.querySelectorAll('tbody tr').forEach((tr, i) => { tr.style.display = !v || list[i]?.teacher === v ? '' : 'none'; }));
        dropdown(byText(el, 'button', 'Holat'), 'Holat', [['Rejalashtirilgan', 'Rejalashtirilgan'], ['Keldi → qaror', 'Keldi → qaror'], ['Kelmadi', 'Kelmadi']], '', v => el.querySelectorAll('tbody tr').forEach((tr, i) => { tr.style.display = !v || list[i]?.st[0] === v ? '' : 'none'; }));
    }

    // ── D-O1: O'quvchilar (StudentRoster bilan bir manba; amallar roster dialoglari orqali) ──
    const STU = { lc: 'active', page: 1, q: {} };
    // +998931122470 → +998 93 112 24 70 (kanvas ko'rinishi)
    const phoneFmt = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('998') ? `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}` : String(p || ''); };
    const openStudent = id => window.switchTab('v2page', { v2page: 'student', v2id: id });
    const LC = [['active', 'Faol'], ['trial', 'Sinovda'], ['frozen', 'Muzlatilgan'], ['left', 'Tark etgan'], ['graduated', 'Tamomlagan'], ['unassigned', 'Guruhsiz']];
    // Global qidiruv (yuqoridagi «Lid, o'quvchi, guruh qidirish») shu ro'yxatni serverda filtrlaydi
    function searchStudents(q) { const v = String(q || '').trim().slice(0, 80); STU.q = v ? { q: v } : {}; STU.page = 1; return students(); }
    async function students() {
        const seq = (STU.seq = (STU.seq || 0) + 1);
        // D-R1b: sotuv menejeri — «Men olib kelgan o'quvchilar» (server faqat o'z o'quvchilarini beradi)
        if (roleKey() === 'sotuv' && window.V2Stu) { const r = window.V2Ops?.takeRoot('tab-students'); if (r) return window.V2Stu.myStudents(r); }
        if (document.body.classList.contains('v2')) return studentsO1c(seq);
        const el = mount('tab-students', 'O1'); if (!el) return;
        // Kanvas qatori (uslub namunasi) yuklanish qatoridan oldin saqlanadi — aks holda qatorlar 16px paddingli bo'lib qoladi
        const tb0 = el.querySelector('tbody'); const tpl0 = tb0?.rows[0]?.cloneNode(true);
        if (tb0) tb0.innerHTML = '<tr><td colspan="7" style="padding: 16px 14px; color: #4A5873">Yuklanmoqda…</td></tr>';
        // Qidiruvda (Jamoa'dagidek) barcha bo'limlar bo'yicha — lifecycle yuborilmaydi
        const qs = o => new URLSearchParams({ page: String(o.page || 1), pageSize: String(o.size || 20), ...(STU.q.q ? {} : { lifecycle: o.lc }), ...STU.q }).toString();
        const { balanceState: _bs, ...cq } = STU.q;
        // 3 ta so'rov (avval 8 ta): sahifa, filtr variantlari (bir marta), bo'limlar soni (bitta so'rovda)
        const [main, opts, counts] = await Promise.all([api('/api/students?' + qs({ lc: STU.lc, page: STU.page })).catch(() => null),
            STU.opts ? Promise.resolve(STU.opts) : api('/api/students/options').then(o => (STU.opts = o)).catch(() => null),
            api('/api/students/counts?' + new URLSearchParams(cq).toString()).catch(() => null)]);
        if (!el.isConnected || seq !== STU.seq) return;
        const tl = el.querySelector('[role=tablist]');
        tl?.querySelectorAll('[role=tab]').forEach((a, i) => { const [k] = LC[i] || []; if (!k) return; setTab(a, k === STU.lc); const n = a.querySelector('span'); if (n) n.textContent = counts && counts[k] != null ? String(counts[k]) : '—'; a.onclick = e => { e.preventDefault(); STU.lc = k; STU.page = 1; document.querySelector(`#studentRosterRoot [data-roster-lifecycle="${k}"]`)?.click(); students(); }; });
        const data = main?.data || []; const pg = main?.pagination || { page: 1, totalItems: 0, totalPages: 1, pageSize: 20 };
        if (tb0 && tpl0) tb0.replaceChildren(tpl0);
        const chip = (ok, title, d) => `<span title="${esc(title)}" style="height: 26px; padding: 0 8px; border-radius: 8px; display: flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 700; ${ok == null ? TAG.grey : ok ? 'background: rgba(21,128,61,0.12); color: #15803D' : 'background: rgba(180,35,24,0.10); color: #B42318'}"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${ok == null ? '—' : ok ? '✓' : '✗'}</span>`;
        const bal = b => { const a = b?.amount; if (a == null) return '<b>—</b><div style="font-size: 11.5px; color: #4A5873">Aniqlanmagan</div>'; return b.state === 'debt' ? `<b style="color: #B42318">−${fmt(Math.abs(a))} so'm</b><div style="font-size: 11.5px; color: #4A5873">Qarzdor</div>` : b.state === 'credit' ? `<b style="color: #15803D">+${fmt(a)} so'm</b><div style="font-size: 11.5px; color: #4A5873">Avans</div>` : `<b>0 so'm</b><div style="font-size: 11.5px; color: #4A5873">To'langan</div>`; };
        const local = new Map(gi('students').map(s => [s.id, s]));
        const dots = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>';
        rows(el.querySelector('table'), data.map(s => ({ ...s, __attr: ` data-stu="${esc(s.id)}"` })), s => {
            const g = s.groups?.[0]; const ls = local.get(s.id) || {}; const app = ls.appConnectedAt || ls.appLinked || ls.appLastSeen; const hid = !!ls.appHidden;
            return [`<div style="display: flex; gap: 12px; align-items: center">${shell().studentAvatar(s.name, s.avatarUrl || '', 38)}<div><b>${esc(s.name)}</b>${hid ? '' : `<div style="font-size: 11.5px; font-weight: 600; color: ${app ? '#15803D' : '#4A5873'}">${app ? `● Ilovada${ls.coins != null ? ` · ${fmt(ls.coins)} coin` : ''}` : '○ Ilovaga ulanmagan'}</div>`}</div></div>`,
                esc(phoneFmt(s.phone) || '—'), g ? `<b>${esc(g.name)}</b> · ${esc(/eng/.test(g.courseId || s.subject) ? 'Ingliz tili' : /pmt/i.test(g.courseId || '') ? 'PMT' : (g.courseId || '—'))}` : s.subject === 'pmt' && s.groupName ? `<b>${esc(s.groupName)}</b> · PMT` : '—',
                `${esc((g?.teacherName || '—').split(' ')[0])}<div style="font-size: 11.5px; color: #4A5873">${esc((s.managerName || '—').split(' ')[0])}</div>`,
                `<div style="display: flex; gap: 6px">${chip(s.bookGiven ? true : (ls.bookGiven ?? null), 'Kitob', '<path d="M5 4h11v16H5z"/>')}${chip(hid ? null : app ? true : ls.appLinked === false ? false : null, 'Ilova', '<rect x="7" y="3" width="10" height="18" rx="2"/>')}${chip(ls.login || ls.studentAppLogin ? true : null, 'Login', '<circle cx="12" cy="8" r="4"/>')}</div>`,
                bal(s.balance), `<button type="button" aria-label="Amallar" data-stu-act="${esc(s.id)}" style="width: 32px; height: 32px; border: 0; border-radius: 10px; background: rgba(22,35,59,0.05)">${dots}</button>`];
        }, "O'quvchi topilmadi");
        // Amallar: StudentRoster qatori (dialoglar body'da) — yo'q bo'lsa profil
        // Hodisalar delegatsiyasi: jadvalga bitta handler
        const tbl = el.querySelector('table');
        if (tbl && !tbl.dataset.deleg) {
            tbl.dataset.deleg = '1';
            tbl.addEventListener('click', e => {
                const b = e.target.closest('[data-stu-act]');
                if (b) { e.stopPropagation(); const id = b.dataset.stuAct; const rb = document.querySelector(`#studentRosterRoot [data-roster-action][data-id="${CSS.escape(id)}"]`); if (rb) rb.click(); else location.assign(`/students/${encodeURIComponent(id)}`); return; }
                const tr = e.target.closest('[data-stu]'); if (tr) openStudent(tr.dataset.stu);
            });
        }
        el.querySelectorAll('[data-stu]').forEach(tr => { tr.style.cursor = 'pointer'; });
        // Kanvasdagidek: jadval ekran balandligida (ichida aylanadi), sahifalash pastda ko'rinib turadi
        const sec = tbl?.closest('section'); if (sec) sec.style.maxHeight = 'max(320px, calc(100vh - 286px))';
        // Filtrlar (API bilan bir xil kalitlar)
        const o = opts || {};
        const mk = (text, key, list) => { const b = byText(el, 'button', text); if (b) dropdown(b, text.split(':')[0], list, STU.q[key] || '', v => { if (v) STU.q[key] = v; else delete STU.q[key]; STU.page = 1; students(); }); };
        // Tarif (kanvasdagi bitta tugma): kurslar (students.subject — PMT ham, eski modeldagi PMT guruhlari bilan) + tariflar (courseId)
        const subN = counts?.subjects?.[STU.lc] || {};
        const SUBJ = [['english', 'Ingliz tili'], ['pmt', 'PMT'], ['russian', 'Rus tili'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Vazifaga yordam'], ['programming', 'Dasturlash']];
        const tb = byText(el, 'button', 'Tarif: 2+6');
        const tarifOpts = [...SUBJ.filter(([v]) => subN[v] || STU.q.subject === v).map(([v, l]) => ['s:' + v, `${l} · ${subN[v] || 0}`]),
            ...(o.courses || []).map(c => ['c:' + c.id, `Tarif: ${c.name || c.title || c.id}`]), ['cats', 'Toifalar (2+6 / naqd) →']];
        dropdown(tb, 'Tarif', tarifOpts, STU.q.subject ? 's:' + STU.q.subject : STU.q.courseId ? 'c:' + STU.q.courseId : '', v => {
            if (v === 'cats') { window.switchTab('v2page', { v2page: 'student-cats' }); return; }
            delete STU.q.subject; delete STU.q.courseId;
            if (v.startsWith('s:')) STU.q.subject = v.slice(2); else if (v.startsWith('c:')) STU.q.courseId = v.slice(2);
            STU.page = 1; students();
        });
        if (tb && !STU.q.subject && !STU.q.courseId) tb.firstChild.nodeValue = 'Tarif';
        else if (tb) tb.firstChild.nodeValue = (tarifOpts.find(x => x[0] === (STU.q.subject ? 's:' + STU.q.subject : 'c:' + STU.q.courseId))?.[1] || 'Tarif').replace(/ · \d+$/, '');
        mk('Guruh', 'groupId', (o.groups || []).map(g => [g.id, g.name || g.id]));
        mk('Ustoz', 'teacherId', (o.teachers || []).map(t => [t.id, t.name || t.id]));
        mk('Balans', 'balanceState', [['debt', 'Qarzdorlar'], ['zero', "Qarzi yo'qlar"], ['credit', 'Avansdagilar'], ['unknown', 'Aniqlanmagan']]);
        ['Kitob: berilmagan', "Ilova: o'rnatmagan"].forEach(t => { const b = byText(el, 'button', t); if (b) b.onclick = () => { b.dataset.on = b.dataset.on ? '' : '1'; b.style.outline = b.dataset.on ? '2px solid #27519F' : ''; }; });
        const addB = byText(el, 'button', "O'quvchi qo'shish"); if (addB && !['admin', 'rop', 'qabulxona'].includes(roleKey())) addB.style.visibility = 'hidden';
        onBtn(el, "O'quvchi qo'shish", () => { const c = document.querySelector('#studentRosterRoot [data-roster-create]'); if (c) c.click(); else document.getElementById('addStudentBtn')?.click(); });
        onBtn(el, 'Excel', () => csv(`oquvchilar-${STU.lc}.csv`, ["O'quvchi", 'Telefon', 'Guruh', 'Ustoz', 'Menejer', 'Balans'], data.map(s => [s.name, s.phone, s.groups?.[0]?.name, s.groups?.[0]?.teacherName, s.managerName, s.balance?.amount])));
        // Sahifalash
        const from = pg.totalItems ? (pg.page - 1) * pg.pageSize + 1 : 0; const to = Math.min(pg.totalItems, pg.page * pg.pageSize);
        const info = [...el.querySelectorAll('span,div')].find(x => x.children.length === 0 && /\/\s*\d+ · zich/.test(x.textContent));
        if (info) info.textContent = `${from}–${to} / ${pg.totalItems} · zich ko'rinish`;
        const pb = [...el.querySelectorAll('button')].filter(b => /^(‹|›|\d+|…)$/.test(b.textContent.trim()));
        if (pb.length) {
            const nav = pb[0].parentElement; const st = (pb[0].getAttribute('style') || '').replace(/font-weight:\s*\d+/, 'font-weight: 500'); const stOn = st.replace('font-weight: 500', 'font-weight: 700');
            const pages = Array.from({ length: Math.max(1, pg.totalPages) }, (_, i) => i + 1).filter(p => p <= 3 || p === pg.totalPages || Math.abs(p - pg.page) <= 1);
            let html = `<button type="button" class="g" data-pg="${pg.page - 1}" aria-label="Oldingi" style="${st}">‹</button>`; let last = 0;
            pages.forEach(p => { if (p - last > 1) html += `<button type="button" class="g" disabled style="${st}">…</button>`; html += `<button type="button" class="g" data-pg="${p}" style="${p === pg.page ? stOn : st}">${p}</button>`; last = p; });
            html += `<button type="button" class="g" data-pg="${pg.page + 1}" aria-label="Keyingi" style="${st}">›</button>`;
            pb.forEach(b => b.remove()); nav.insertAdjacentHTML('beforeend', html);
            nav.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { const p = Number(b.dataset.pg); if (p < 1 || p > pg.totalPages || p === pg.page) return; STU.page = p; students(); });
        }
    }


    // ── D-O1c (kanvas 1:1): O'quvchilar — 2+6 ustuni, Kurs, Daraja, Keldi/Yo'q/Qoldi, Kitob/Ilova/Login, Balans ──
    const O1_FLAGS = {"english": "<svg aria-label=\"Ingliz tili\" role=\"img\" width=\"26\" height=\"18\" viewBox=\"0 0 38 20\" preserveAspectRatio=\"none\" style=\"display:block;border-radius:4px\"><rect width=\"38\" height=\"20\" fill=\"#fff\"/><rect y=\"0.00\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"3.08\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"6.15\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"9.23\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"12.31\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"15.38\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"18.46\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect width=\"15.2\" height=\"10.77\" fill=\"#3C3B6E\"/><circle cx=\"1.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"4.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"7.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"10.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"13.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"3.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"6.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"9.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"12.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"1.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"4.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"7.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"10.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"13.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"3.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"6.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"9.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"12.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"1.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"4.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"7.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"10.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"13.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/></svg>", "german": "<svg aria-label=\"Nemis tili\" role=\"img\" width=\"26\" height=\"18\" preserveAspectRatio=\"none\" viewBox=\"0 0 5 3\" style=\"display:block;border-radius:4px\"><path d=\"M0 0h5v3H0z\" fill=\"#FFCE00\"/><path d=\"M0 0h5v2H0z\" fill=\"#DD0000\"/><path d=\"M0 0h5v1H0z\" fill=\"#000\"/></svg>", "korean": "<svg aria-label=\"Koreys tili\" role=\"img\" width=\"26\" height=\"18\" preserveAspectRatio=\"none\" viewBox=\"0 0 36 24\" style=\"display:block;border-radius:4px\"><path d=\"M0 0h36v24H0z\" fill=\"#fff\"/><g transform=\"translate(18 12) rotate(33.7)\"><path d=\"M-6 0a6 6 0 0 1 12 0z\" fill=\"#CD2E3A\"/><path d=\"M-6 0a6 6 0 0 0 12 0z\" fill=\"#0047A0\"/><circle cx=\"-3\" r=\"3\" fill=\"#CD2E3A\"/><circle cx=\"3\" r=\"3\" fill=\"#0047A0\"/></g><g fill=\"#000\"><path d=\"M4 4.5l4-2.7.6.9-4 2.7zM4.8 5.7l4-2.7.6.9-4 2.7zM5.6 6.9l4-2.7.6.9-4 2.7z\"/><path d=\"M27.4 19.5l4-2.7.6.9-4 2.7zM26.6 18.3l4-2.7.6.9-4 2.7zM25.8 17.1l4-2.7.6.9-4 2.7z\"/><path d=\"M26 4.2l.6-.9 4 2.7-.6.9zM27.6 6.6l.6-.9 4 2.7-.6.9zM24.8 6l.6-.9 4 2.7-.6.9z\"/><path d=\"M4 19.5l.6-.9 4 2.7-.6.9zM5.6 17.1l.6-.9 4 2.7-.6.9zM4.8 18.3l.6-.9 4 2.7-.6.9z\"/></g></svg>"};
    const O1_COLS = 'minmax(140px,2fr) 26px minmax(110px,1.15fr) minmax(58px,.7fr) minmax(58px,.7fr) minmax(80px,.9fr) minmax(86px,1fr) 94px minmax(88px,1fr) 94px minmax(82px,.9fr) 24px';
    // D-O1e/D-O1f: filtr ochiluvchi ro'yxati (brauzer ro'yxati o'rniga kanvasdagi panel)
    const O1_DOT = { active: '#1F9D55', trial: '#3568C4', frozen: '#7AA2E3', left: '#D64545', graduated: '#8A97AE', unassigned: '#E0A400', debt: '#D64545', zero: '#1F9D55', credit: '#3568C4', unknown: '#8A97AE' };
    function o1Dropdown(sl) {
        const lab = sl.closest('label'); if (!lab) return;
        const key = sl.dataset.o1f; sl.style.pointerEvents = 'none'; sl.tabIndex = -1;
        lab.setAttribute('role', 'button'); lab.tabIndex = 0;
        const open = e => {
            e.preventDefault(); e.stopPropagation();
            document.querySelectorAll('.o1-dd').forEach(x => x.remove());
            const opts = [...sl.options]; const title = (sl.getAttribute('aria-label') || '').replace(/lar$/, '').toUpperCase();
            const pop = document.createElement('div'); pop.className = 'o1-dd';
            pop.style.cssText = `position:fixed;z-index:1300;width:${key === 'groupId' ? 260 : 230}px;max-height:min(420px,70vh);display:flex;flex-direction:column;padding:8px;border-radius:16px;background:#fff;border:1px solid rgba(22,35,59,.08);box-shadow:0 20px 50px rgba(22,35,59,.18);box-sizing:border-box;font-family:inherit`;
            const icon = o => { if (!o.value) return key === 'teacherId' ? '<span style="width:22px;height:22px;border-radius:50%;background:#E6EEFB;display:inline-flex;align-items:center;justify-content:center;color:#1D3E7D;font-size:11px;font-weight:800;flex:none">∗</span>' : ''; if (key === 'teacherId') { const u = shell()?.avatarUrl?.(o.value) || shell()?.avatarUrl?.(o.text) || ''; return u ? `<img src="${esc(u)}" alt="" style="width:22px;height:22px;border-radius:50%;object-fit:cover;flex:none;box-shadow:0 0 0 1.5px #fff,0 1px 3px rgba(22,35,59,.25)">` : '<span style="width:22px;height:22px;border-radius:50%;background:rgba(22,35,59,.08);flex:none"></span>'; } if (O1_DOT[o.value]) return `<i style="width:8px;height:8px;border-radius:50%;background:${O1_DOT[o.value]};flex:none"></i>`; return ''; };
            const CK = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#1D3E7D" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
            const row = o => { const sel0 = o.value === sl.value; return `<button type="button" role="option" aria-selected="${sel0}" data-v="${esc(o.value)}" style="display:flex;align-items:center;gap:10px;width:100%;min-height:36px;padding:0 10px;border:0;border-radius:10px;background:${sel0 ? 'rgba(53,104,196,.08)' : 'transparent'};font:inherit;font-size:13px;font-weight:${sel0 ? 700 : 500};color:#16233B;text-align:left;cursor:pointer">${icon(o)}<span style="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(o.value ? o.text : 'Hammasi')}</span>${sel0 ? CK : '<span style="width:14px"></span>'}</button>`; };
            const search = opts.length > 7 ? `<label style="margin:0 2px 6px;height:34px;border-radius:10px;background:rgba(22,35,59,.04);display:flex;align-items:center;gap:8px;padding:0 10px;color:#8A97AE"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg><input data-q placeholder="${esc((sl.getAttribute('aria-label') || '').replace(/lar$/, ''))} qidirish" style="border:0;background:transparent;outline:0;font:inherit;font-size:12.5px;color:#16233B;width:100%"></label>` : '';
            pop.innerHTML = `<div style="padding:6px 10px 8px;font-size:10.5px;font-weight:700;letter-spacing:.06em;color:#8A97AE">${esc(title)}</div>${search}<div data-l role="listbox" style="overflow-y:auto;min-height:0">${opts.map(row).join('')}</div>`;
            document.body.appendChild(pop);
            const r = lab.getBoundingClientRect(); pop.style.left = `${Math.min(window.innerWidth - pop.offsetWidth - 8, r.left)}px`; pop.style.top = `${r.bottom + 6}px`;
            const close = () => { pop.remove(); document.removeEventListener('mousedown', out, true); };
            const out = ev => { if (!pop.contains(ev.target) && !lab.contains(ev.target)) close(); };
            setTimeout(() => document.addEventListener('mousedown', out, true), 0);
            const q = pop.querySelector('[data-q]'); if (q) { q.focus(); q.oninput = () => { const t = q.value.toLowerCase(); pop.querySelectorAll('[data-v]').forEach(b => { b.style.display = !b.dataset.v || b.textContent.toLowerCase().includes(t) ? 'flex' : 'none'; }); }; }
            pop.addEventListener('keydown', ev => { if (ev.key === 'Escape') { close(); lab.focus(); } });
            pop.querySelectorAll('[data-v]').forEach(b => b.onclick = () => { close(); sl.value = b.dataset.v; sl.dispatchEvent(new Event('change')); });
        };
        lab.addEventListener('click', open);
        lab.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') open(e); });
    }
    const O1_BTN = 'height:34px;border-radius:12px;background:#fff;border:1px solid rgba(22,35,59,.08);box-shadow:0 2px 8px rgba(22,35,59,.06)';
    const O1_CHEV = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg>';
    const o1Name = n => { const p = String(n || '').trim().split(/\s+/); if (p.length < 2) return p.join(' '); const sur = /(ov|ova|ev|eva|yev|yeva|iy|aya)$/i; const [f, l] = sur.test(p[0]) && !sur.test(p[1]) ? [p[1], p[0]] : [p[0], p[1]]; return `${f} ${l[0]}.`; };
    const o1Phone = p => { const d = String(p || '').replace(/\D/g, ''); const x = d.length === 9 ? '998' + d : d; return x.length === 12 ? `+${x.slice(0, 3)} ${x.slice(3, 5)} ${x.slice(5, 8)} ${x.slice(8, 10)} ${x.slice(10)}` : String(p || '—'); };
    const o1Lang = s => { const c = String(s.groups?.[0]?.courseId || s.subject || ''); return /pmt/.test(c) ? 'pmt' : /german/.test(c) ? 'german' : /korean/.test(c) ? 'korean' : /eng|two-six/.test(c) ? 'english' : (s.subject || ''); };
    const O1_COURSE = { english: 'Ingliz tili', german: 'Nemis tili', korean: 'Koreys tili', pmt: 'PMT', russian: 'Rus tili', math: 'Matematika' };
    function o1Flag(lang, big) {
        const f = O1_FLAGS[lang]; if (!f) return '';
        return big ? f : `<span style="width:18px;height:18px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 0 0 2px #fff,0 1px 4px rgba(22,35,59,.25);flex-shrink:0"><span style="display:block;transform:scale(1.15)">${f.replace('width="26" height="18"', 'width="20" height="14"')}</span></span>`;
    }
    // D-O1d: Qarzdorlar — o'sha ro'yxat, balans = qarz, filtrlar Toifa / Holat
    const DEBT = { q: {}, page: 1, seq: 0 };
    async function debtors(el) { DEBT.seq++; return studentsO1c(DEBT.seq, el); }
    async function studentsO1c(seq, debtRoot = null) {
        const isDebt = !!debtRoot;
        const S0 = isDebt ? DEBT : STU;
        const el = debtRoot || window.V2Ops?.takeRoot('tab-students'); if (!el) return;
        const STUx = S0;
        shell()?.setTitle(isDebt ? 'Qarzdorlar' : "O'quvchilar", '');
        const qs = new URLSearchParams({ page: String(STUx.all ? 1 : STUx.page || 1), pageSize: STUx.all ? '50' : '15', ...(isDebt ? { balanceState: 'debt', lifecycle: STUx.lc || 'active' } : (STUx.q.q ? {} : { lifecycle: STUx.lc })), ...STUx.q }).toString();
        if (!el.querySelector('[data-o1c]')) el.innerHTML = '<div data-o1c style="padding:14px;color:#4A5873">Yuklanmoqda…</div>';
        const [main, opts] = await Promise.all([api('/api/students?' + qs).catch(() => null),
            STUx.opts ? Promise.resolve(STUx.opts) : api('/api/students/options').then(o => (STUx.opts = o)).catch(() => null)]);
        if (STUx.all && main?.pagination?.totalPages > 1) { const base = new URLSearchParams(qs); const rest = await Promise.all(Array.from({ length: Math.min(main.pagination.totalPages, 40) - 1 }, (_, i) => { base.set('page', String(i + 2)); return api('/api/students?' + base.toString()).catch(() => null); })); rest.forEach(r => { if (r?.data) main.data.push(...r.data); }); main.pagination = { ...main.pagination, page: 1, totalPages: 1 }; }
        if (!el.isConnected || seq !== STUx.seq) return;
        const data = main?.data || []; const pg = main?.pagination || { page: 1, totalItems: data.length, totalPages: 1 };
        const o = opts || {};
        const sel = (label, key, list, cur) => `<label style="${O1_BTN};position:relative;padding:0 12px 0 10px;font-size:13px;font-weight:700;color:#1D3E7D;display:inline-flex;align-items:center;gap:7px;cursor:pointer">${esc(list.find(x => x[0] === cur)?.[1] || label)}${O1_CHEV}<select data-o1f="${key}" aria-label="${esc(label)}" style="position:absolute;inset:0;opacity:0;cursor:pointer"><option value="">${esc(label)}: hammasi</option>${list.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        const lsel = (label, key, list, cur, n) => `<label style="${O1_BTN};position:relative;width:205px;box-sizing:border-box;padding:0 12px;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;cursor:pointer"><span style="font-size:11px;font-weight:700;color:#8A97AE;letter-spacing:.04em;text-transform:uppercase">${esc(label)}</span><span style="width:1px;height:16px;background:rgba(22,35,59,.12)"></span><span style="flex:1;text-align:left;font-size:13px;font-weight:700;color:#16233B">${esc(list.find(x => x[0] === cur)?.[1] || 'Hammasi')}</span>${n != null ? `<span style="font-size:11.5px;font-weight:700;color:#1D3E7D;background:#E6EEFB;padding:1px 7px;border-radius:20px">${n}</span>` : ''}${O1_CHEV}<select data-o1f="${key}" aria-label="${esc(label)}" style="position:absolute;inset:0;opacity:0;cursor:pointer"><option value="">Hammasi</option>${list.map(([v, l]) => `<option value="${esc(v)}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        const canAdd = ['admin', 'rop', 'qabulxona'].includes(roleKey());
        const langBtn = l => `<button type="button" data-o1lang="${l}" aria-label="${esc(O1_COURSE[l])}" style="${O1_BTN};display:inline-flex;align-items:center;padding:0 5px;cursor:pointer;${STUx.q.subject === l ? 'background:#16233B' : ''}"><span style="display:block;padding:2px;border-radius:7px;background:#F3F6FC"><span style="display:block;border-radius:4px;overflow:hidden">${o1Flag(l, true)}</span></span></button>`;
        const LCL = [['active', 'Faol'], ['trial', 'Sinovda'], ['frozen', 'Muzlatilgan'], ['left', 'Tark etgan'], ['graduated', 'Tamomlagan'], ['unassigned', 'Guruhsiz']];
        const toolbar = `<div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">${sel('Ustozlar', 'teacherId', (o.teachers || []).map(t => [t.id, String(t.name || t.id).split(' ')[0]]), STUx.q.teacherId || '')}${sel('Guruh', 'groupId', (o.groups || []).map(g => [g.id, g.name || g.id]), STUx.q.groupId || '')}${isDebt ? `${lsel('Toifa', 'category', [['2+6', '2+6'], ['naqd', 'Naqd'], ['ilm-fan', 'Ilm-fan'], ['kasblar', 'Kelajak kasblari']], STUx.q.category || '')}${lsel('Holat', '__lc', LCL, STUx.lc && STUx.lc !== 'active' ? STUx.lc : '', pg.totalItems)}` : `${sel('Balans', 'balanceState', [['debt', 'Qarzdorlar'], ['zero', "Qarzi yo'qlar"], ['credit', 'Avansdagilar'], ['unknown', 'Aniqlanmagan']], STUx.q.balanceState || '')}${sel('Holat', '__lc', LCL, STUx.lc === 'active' ? '' : STUx.lc)}`}${canAdd && !isDebt ? `<button type="button" data-o1add style="height:34px;padding:0 14px;white-space:nowrap;flex-shrink:0;border-radius:12px;border:0;background:#16233B;color:#fff;font-size:13px;font-weight:700;cursor:pointer">+ O'quvchi qo'shish</button>` : ''}<button type="button" data-o1xls aria-label="Excelga yuklab olish" style="${O1_BTN};width:34px;color:#1D3E7D;display:flex;align-items:center;justify-content:center;cursor:pointer"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg></button><div style="margin-left:auto;display:flex;gap:6px"><button type="button" data-o1lang="pmt" style="${O1_BTN};padding:0 14px;font-size:13px;font-weight:800;color:${STUx.q.subject === 'pmt' ? '#fff' : '#1D3E7D'};cursor:pointer;${STUx.q.subject === 'pmt' ? 'background:#16233B' : ''}">PMT</button>${langBtn('english')}${langBtn('german')}${langBtn('korean')}</div></div>`;
        const head = `<div style="flex:none;display:grid;grid-template-columns:${O1_COLS};gap:9px;justify-items:center;padding:0 4px 2px 12px;font-size:9.5px;font-weight:700;color:#8A97AE;letter-spacing:.04em;align-items:end;position:sticky;top:-16px;z-index:1;background:#F6F9FE;margin:-16px -16px 0;padding:16px 20px 6px 28px;border-radius:24px 24px 0 0">
<span style="justify-self:start">O'QUVCHI</span><span style="justify-self:center">2+6</span><span>TELEFON</span><span>GURUH</span><span>KURS</span><span>DARAJA</span><span style="justify-self:start;padding-left:6px">USTOZ</span>
<span style="display:grid;grid-template-columns:repeat(3,28px);gap:5px;justify-items:center"><span style="color:#1F8A5B">KELDI</span><span style="color:#D64545">YO'Q</span><span style="color:#1D3E7D">QOLDI</span></span><span style="justify-self:start;padding-left:6px">MENEJER</span><span style="display:grid;grid-template-columns:repeat(3,28px);gap:5px;justify-items:center"><span>KITOB</span><span>ILOVA</span><span>LOGIN</span></span>
<span>BALANS</span><span></span></div>`;
        const TIC = { Kitob: '<path d="M4 5a2 2 0 012-2h13v16H6a2 2 0 00-2 2z"/><path d="M4 19V5"/>', Ilova: '<rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/>', Login: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>' };
        const tick = (ok, title) => `<span title="${esc(title)}: ${ok ? 'bor' : "yo'q"}" style="width:26px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;${ok ? 'background:#E3F5EA;color:#1F9D55' : 'background:#F1F4F9;color:#A6B0C2'}"><svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${TIC[title] || ''}</svg></span>`;
        const tickOld = (ok, title) => `<span title="${esc(title)}: ${ok ? 'bor' : "yo'q"}" style="width:24px;height:24px;border-radius:8px;display:flex;align-items:center;justify-content:center;${ok ? 'background:#E3F5EA;color:#1F9D55' : 'background:#F1F4F9;color:#A6B0C2'}">${ok ? '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>' : '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M6 12h12"/></svg>'}</span>`;
        const mgrName = id => id ? ((window.getItem?.(window.STORAGE_KEYS?.salesManagers, []) || []).find(m => m.id === id)?.name || '') : '';
        const staff = (name, unk) => { if (!name) return unk ? '<span style="justify-self:stretch;width:100%;padding-left:6px;box-sizing:border-box;display:flex;align-items:center;gap:5px"><span style="width:18px;height:18px;border-radius:50%;background:rgba(22,35,59,.08);color:#8A97AE;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 21c0-4.6 3.7-7.6 8.2-7.6s8.2 3 8.2 7.6z"/></svg></span><span style="font-size:11.5px;font-weight:600;color:#8A97AE">Noma\'lum</span></span>' : '<span style="justify-self:stretch;padding-left:6px;color:#A6B0C2">—</span>'; const url = shell()?.avatarUrl?.(name) || ''; const first = String(name).split(' ')[0]; return `<span style="justify-self:stretch;width:100%;padding-left:6px;box-sizing:border-box;display:flex;align-items:center;gap:5px;min-width:0">${url ? `<img src="${esc(url)}" alt="" style="width:18px;height:18px;border-radius:50%;object-fit:cover;flex-shrink:0;box-shadow:0 0 0 1.5px #fff,0 1px 3px rgba(22,35,59,.25)">` : ''}<span style="font-size:11.5px;font-weight:600;color:#16233B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(first)}</span></span>`; };
        const LOGO = '<img title="2+6 dasturi" src="images/v2/twosix-logo.png" alt="2+6" style="height:9px;width:auto;display:block">';
        const NBG = { '#1F8A5B': '#E3F5EA', '#D64545': '#FCE7E7', '#1D3E7D': '#E6EEFB' };
        const num = (n, c) => `<b style="width:28px;height:26px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:${n == null ? 'transparent' : NBG[c] || '#F1F4F9'};font-size:12.5px;color:${c};font-variant-numeric:tabular-nums">${n == null ? '—' : n}</b>`;
        const row = st => {
            const g = st.groups?.find(x => x.status !== 'archived') || st.groups?.[0]; const lang = o1Lang(st); const b = st.balance || {}; const a = st.attendance || {};
            const bal = b.amount == null ? '<span style="color:#A6B0C2;font-size:12px">—</span>' : b.state === 'debt' ? `<b style="font-size:12px;color:#D14343;white-space:nowrap">−${fmt(Math.abs(b.amount))}</b>` : b.state === 'credit' ? `<b style="font-size:12px;color:#1F8A5B;white-space:nowrap">+${fmt(b.amount)}</b>` : '<b style="font-size:12px;color:#16233B">0</b>';
            return `<div data-stu="${esc(st.id)}" style="flex:none;display:grid;grid-template-columns:${O1_COLS};align-items:center;justify-items:center;gap:9px;padding:6px 4px 6px 12px;cursor:pointer;box-sizing:border-box;border-radius:12px;background:linear-gradient(180deg,#FFFFFF,#F5F8FE);border:1px solid rgba(39,81,159,.14);box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 4px 12px rgba(22,35,59,.07);overflow:hidden">
<span title="${esc(st.name)}" style="justify-self:start;display:flex;align-items:center;gap:9px;min-width:0">${shell().studentAvatar(st.name, st.avatarUrl || '', 32)}<span style="font-size:12.5px;font-weight:600;white-space:nowrap;overflow:hidden">${esc(o1Name(st.name))}</span></span>
<span>${st.category === '2+6' ? LOGO : ''}</span><span style="font-size:11.5px;color:#33415C;font-variant-numeric:tabular-nums;white-space:nowrap">${esc(o1Phone(st.phone))}</span>
<span style="display:inline-flex;align-items:center;gap:4px"><b class="h" style="display:inline-block;min-width:28px;text-align:right;font-size:13px;color:#1D3E7D;white-space:nowrap">${esc(g?.name || st.groupName || '—')}</b>${o1Flag(lang)}</span>
<span style="font-size:12px;color:#33415C;font-weight:600">${esc(O1_COURSE[lang] || '—')}</span>
${g?.level ? `<span style="font-size:11px;font-weight:700;color:#1D3E7D;background:#E6EEFB;padding:3px 8px;border-radius:8px;white-space:nowrap">${esc(g.level)}</span>` : '<span style="color:#A6B0C2">—</span>'}
${staff(g?.teacherName)}
<span style="display:grid;grid-template-columns:repeat(3,28px);gap:5px;justify-items:center">${num(a.came, '#1F8A5B')}${num(a.missed, '#D64545')}${num(a.left, '#1D3E7D')}</span>
${staff(st.managerName || mgrName(st.managerId), true)}
<span style="display:grid;grid-template-columns:repeat(3,28px);gap:5px;justify-items:center">${tick(st.bookGiven, 'Kitob')}${tick(st.app, 'Ilova')}${tick(st.login, 'Login')}</span>
${bal}<button type="button" data-stu-act="${esc(st.id)}" aria-label="Amallar" style="width:24px;height:28px;border:0;background:transparent;color:#4A5873;display:flex;align-items:center;justify-content:center;cursor:pointer"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg></button></div>`;
        };
        const PB = 'height:28px;min-width:28px;padding:0 9px;border-radius:9px;border:1px solid rgba(22,35,59,.08);background:#fff;font-size:12.5px;font-weight:600;color:#33415C;cursor:pointer;font-family:inherit';
        const pages = STUx.all ? [] : Array.from({ length: pg.totalPages || 1 }, (_, k) => k + 1).filter(k => k === 1 || k === pg.totalPages || Math.abs(k - pg.page) <= 2);
        const pnum = pages.map((k, i) => `${i && k - pages[i - 1] > 1 ? `<span style="${PB};display:inline-flex;align-items:center;cursor:default">…</span>` : ''}<button type="button" data-o1pg="${k}" style="${PB};${k === pg.page ? 'background:#16233B;color:#fff;border-color:#16233B' : ''}">${k}</button>`).join('');
        const shown = STUx.all ? data.length : Math.min(pg.totalItems || 0, (pg.page - 1) * 15 + data.length);
        const more = `<div style="flex:none;display:flex;align-items:center;gap:5px;padding:5px 16px 8px"><span style="font-size:12.5px;color:#6B7A95">${STUx.all ? `Hammasi · ${data.length}` : `${pg.totalItems ? (pg.page - 1) * 15 + 1 : 0}–${shown} / ${pg.totalItems || 0}`}</span><span style="flex:1"></span><button type="button" data-o1all style="${PB};font-weight:700;color:#16233B;${STUx.all ? 'background:#16233B;color:#fff;border-color:#16233B' : ''}">${STUx.all ? '15 tadan' : 'Hammasi'}</button>${STUx.all ? '' : `<button type="button" data-o1pg="${pg.page - 1}" ${pg.page <= 1 ? 'disabled style="' + PB + ';opacity:.4"' : `style="${PB}"`} aria-label="Oldingi">‹</button>${pnum}<button type="button" data-o1pg="${pg.page + 1}" ${pg.page >= pg.totalPages ? 'disabled style="' + PB + ';opacity:.4"' : `style="${PB}"`} aria-label="Keyingi">›</button>`}</div>`;
        el.innerHTML = `<div data-o1c style="display:flex;flex-direction:column;gap:10px;height:calc(100vh - 112px);min-height:420px">${toolbar}<section class="g" style="border-radius:24px;padding:0;display:flex;flex-direction:column;flex:1;min-height:0;overflow:hidden"><div style="padding:12px 14px 4px;display:flex;flex-direction:column;gap:6px;flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;overscroll-behavior:contain">${head}${data.map(row).join('') || "<div style=\"padding:14px;color:#4A5873\">O'quvchi topilmadi</div>"}</div>${more}</section></div>`;
        shell()?.setTitle(isDebt ? 'Qarzdorlar' : "O'quvchilar", isDebt ? `${pg.totalItems ?? data.length} ta qarzdor` : '');
        if (!isDebt) Promise.all([api('/api/students/counts').catch(() => null), api('/api/students?page=1&pageSize=1&lifecycle=active&balanceState=debt').catch(() => null)]).then(([c, d]) => {
            if (!document.body.contains(el)) return;
            const cc = c?.counts || c || {}; const LC = [['active', 'Faol'], ['trial', 'Sinovda'], ['frozen', 'Muzlatilgan'], ['left', 'Tark etgan'], ['graduated', 'Tamomlagan'], ['unassigned', 'Guruhsiz']];
            const cur = STUx.lc || 'active'; const nd = d?.pagination?.totalItems ?? d?.total ?? 0;
            const tabs = `<div class="g" role="tablist" style="margin-left:14px;display:flex;gap:2px;padding:4px;border-radius:14px">${LC.map(([k, l]) => `<button type="button" role="tab" aria-selected="${cur === k}" data-o1lc="${k}" style="height:32px;padding:0 11px;border-radius:10px;border:0;font-size:13px;white-space:nowrap;cursor:pointer;${cur === k ? 'background:#16233B;color:#fff;font-weight:700' : 'background:transparent;color:#33415C;font-weight:500'}">${l} <span style="opacity:.6;font-weight:500">${Number(cc[k]) || 0}</span></button>`).join('')}</div><button type="button" data-o1debt style="margin-left:10px;height:40px;padding:0 16px;border-radius:13px;border:1px solid rgba(214,69,69,.35);background:#FDECEC;color:#C24141;font-size:13.5px;font-weight:700;display:inline-flex;align-items:center;gap:8px;white-space:nowrap;cursor:pointer"><i style="width:8px;height:8px;border-radius:50%;background:#D64545"></i>Qarzdorlar <span style="font-weight:600;opacity:.8">${nd}</span></button>`;
            shell()?.setTitle("O'quvchilar", '', tabs);
            document.querySelectorAll('[data-o1lc]').forEach(b => b.onclick = () => { STUx.lc = b.dataset.o1lc; STUx.page = 1; students(); });
            document.querySelector('[data-o1debt]')?.addEventListener('click', () => window.switchTab('v2page', { v2page: 'debtors' }));
        });
        el.querySelectorAll('[data-o1f]').forEach(sl => o1Dropdown(sl));
        el.querySelectorAll('[data-o1f]').forEach(sl => sl.onchange = () => { const k = sl.dataset.o1f; if (k === '__lc') STUx.lc = sl.value || 'active'; else if (sl.value) STUx.q[k] = sl.value; else delete STUx.q[k]; STUx.page = 1; (isDebt ? debtors(el) : students()); });
        el.querySelectorAll('[data-o1lang]').forEach(b => b.onclick = () => { const l = b.dataset.o1lang; if (STUx.q.subject === l) delete STUx.q.subject; else STUx.q.subject = l; STUx.page = 1; (isDebt ? debtors(el) : students()); });
        el.querySelectorAll('[data-o1pg]').forEach(b => b.onclick = () => { STUx.page = Number(b.dataset.o1pg); (isDebt ? debtors(el) : students()); });
        el.querySelector('[data-o1all]')?.addEventListener('click', () => { STUx.all = !STUx.all; STUx.page = 1; (isDebt ? debtors(el) : students()); });
        el.querySelector('[data-o1add]')?.addEventListener('click', () => { const c = document.querySelector('#studentRosterRoot [data-roster-create]'); if (c) c.click(); else document.getElementById('addStudentBtn')?.click(); });
        el.querySelector('[data-o1xls]')?.addEventListener('click', () => csv(`oquvchilar-${STUx.lc}.csv`, ["O'quvchi", 'Telefon', 'Guruh', 'Ustoz', 'Menejer', 'Balans'], data.map(st => [st.name, st.phone, st.groups?.[0]?.name, st.groups?.[0]?.teacherName, st.managerName, st.balance?.amount])));
        el.querySelector('section')?.addEventListener('click', e => {
            const b = e.target.closest('[data-stu-act]');
            if (b) { e.stopPropagation(); const id = b.dataset.stuAct; const rb = document.querySelector(`#studentRosterRoot [data-roster-action][data-id="${CSS.escape(id)}"]`); if (rb) rb.click(); else openStudent(id); return; }
            const tr = e.target.closest('[data-stu]'); if (tr) openStudent(tr.dataset.stu);
        });
    }

    // ── D-M1: Marketing · Target ─────────────────────────────────────────────
    // Yagona hisob: /api/marketing/target (server SQL) — reja, sarf, lid, sifatli lid, narxlar. Kiritish: PUT .../plan, .../daily
    const MKT = { month: '' };
    const usd = v => v == null || !Number(v) ? '—' : `$${(Math.round(Number(v) * 100) / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
    // Shisha oyna: maydonlar ro'yxati → {name: qiymat} yoki null
    function mktForm(title, fields, { onInput, submit = 'Saqlash' } = {}) {
        return new Promise(res => {
            const w = document.createElement('div');
            w.style.cssText = 'position: fixed; inset: 0; z-index: 9000; display: flex; align-items: center; justify-content: center; background: rgba(22,35,59,0.28)';
            const inp = 'display: block; width: 100%; box-sizing: border-box; margin-top: 6px; height: 44px; padding: 0 12px; border-radius: 13px; border: 1px solid rgba(22,35,59,0.14); background: rgba(255,255,255,0.9); font-size: 15px; color: #16233B';
            w.innerHTML = `<form class="g" role="dialog" aria-label="${esc(title)}" style="width: 440px; max-width: calc(100vw - 32px); border-radius: 24px; padding: 22px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; background: rgba(255,255,255,0.95)">
              <h2 class="h" style="margin: 0; font-size: 19px; grid-column: 1 / -1">${esc(title)}</h2>
              ${fields.map(f => `<label style="font-size: 12.5px; font-weight: 600; color: #4A5873; ${f.wide ? 'grid-column: 1 / -1' : ''}">${esc(f.label)}${f.ro ? `<div data-ro="${f.name}" style="${inp}; display: flex; align-items: center; background: rgba(39,81,159,0.06); font-weight: 700">—</div>` : `<input name="${f.name}" type="${f.type || 'text'}" ${f.type === 'number' ? 'inputmode="decimal" min="0" step="any"' : ''} ${f.max ? `max="${f.max}"` : ''} ${f.req ? 'required' : ''} value="${esc(f.value ?? '')}" style="${inp}">`}</label>`).join('')}
              <div data-err style="grid-column: 1 / -1; font-size: 12.5px; color: #C2410C; min-height: 0"></div>
              <button type="button" class="g" data-x style="height: 44px; border-radius: 14px; font-weight: 600">Bekor qilish</button><button style="height: 44px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; box-shadow: 0 8px 18px rgba(39,81,159,0.28)">${esc(submit)}</button></form>`;
            const f = w.querySelector('form'); const val = () => Object.fromEntries(fields.filter(x => !x.ro).map(x => [x.name, f[x.name].value.trim()]));
            const done = v => { w.remove(); res(v); };
            const upd = () => onInput && onInput(val(), f, (n, t) => { const r = f.querySelector(`[data-ro="${n}"]`); if (r) r.textContent = t; });
            f.addEventListener('input', upd); upd();
            w.querySelector('[data-x]').onclick = () => done(null); w.onclick = e => { if (e.target === w) done(null); };
            f.onsubmit = e => { e.preventDefault(); done({ ...val(), _err: m => { f.querySelector('[data-err]').textContent = m; } }); };
            document.body.appendChild(w); f.querySelector('input')?.focus();
        });
    }
    async function mktSave(url, body) {
        try { const r = await api(url, { method: 'PUT', body: JSON.stringify(body) }); toast('Saqlandi'); return r; }
        catch (e) { toast(e.message || 'Saqlab bo\'lmadi', 3500); return null; }
    }
    // So'rovnomalar paneli (talim-sorovnoma) — faqat rahbar (admin/boshliq) kabinetida, yangi oynada ochiladi
    const SURVEY_ADMIN_URL = 'https://talim-sorovnoma-production.up.railway.app/admin/';
    function addSurveyTab(el) {
        const u = window.getCurrentUser?.() || {};
        if (!['admin', 'boshliq'].includes(String(u.realRole || u.role || '').toLowerCase())) return;
        const bar = el.querySelector('[role=tablist]'); const ref = bar?.querySelector('[role=tab]');
        if (!bar || !ref || bar.querySelector('[data-survey-tab]')) return;
        const a = ref.cloneNode(false); a.dataset.surveyTab = '1'; setTab(a, false);
        a.href = SURVEY_ADMIN_URL; a.target = '_blank'; a.rel = 'noopener';
        a.innerHTML = '<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6v3H9z"/><path d="M7 5H5v15h14V5h-2"/><path d="M8.5 12l2 2 4-4M8.5 17h7"/></svg>So\'rovnomalar<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6M20 4l-9 9M18 14v5H5V6h5"/></svg>';
        a.title = "So'rovnoma natijalari paneli (yangi oynada)";
        a.onclick = e => { e.stopPropagation(); };
        bar.appendChild(a);
    }
    async function target() {
        const el = mount('tab-marketing', 'M1'); if (!el) return;
        addSurveyTab(el);
        tabs(el, { 'SMS va Telegram xabarlar': () => messages() });
        el.querySelector(':scope > p')?.remove(); // kanvasdagi dizayn izohi
        const mon = MKT.month || curMonth(); MKT.month = mon;
        const months = Array.from({ length: 12 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const k = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; return [k, `Oy: ${MONTHS[d.getMonth()]}${d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`]; });
        const per = [...el.querySelectorAll('button')].find(b => /^Oy:/.test(b.textContent.trim()));
        dropdown(per, 'Oy', months, mon, v => { MKT.month = v || curMonth(); target(); });
        const sel = per?.querySelector('select'); if (sel) sel.options[0].remove();
        const d = await api('/api/marketing/target?month=' + mon).catch(e => ({ error: e.message }));
        if (!el.isConnected) return;
        if (d.error) { fill(el, []); toast(d.error, 3500); ['Kunlik sarf kiritish', 'Reja kiritish'].forEach(t => { const b = byText(el, 'button', t); if (b) b.style.visibility = 'hidden'; }); return; }
        const p = d.plan || {}; const f = d.fact; const n = v => v ? fmt(v) : (v === 0 ? '0' : '—'); const pc = v => v == null ? '—' : `${Math.round(v)}%`;
        fill(el, [usd(f.spend), usd(p.budget), n(f.leads), n(p.leads), usd(f.cpl), usd(p.cpl), n(f.qualified), n(p.qualified), usd(f.cpql), usd(p.cpql), pc(f.qualPct), pc(p.qualPct)]);
        // Progress: hajm ko'rsatkichlari — fakt/reja; narxlar — reja/fakt (arzonroq = yaxshi)
        const ratio = [[f.spend, p.budget], [f.leads, p.leads], [p.cpl, f.cpl], [f.qualified, p.qualified], [p.cpql, f.cpql], [f.qualPct, p.qualPct]];
        [...el.querySelectorAll('.g')].filter(c => c.querySelector('b.h')).forEach((card, i) => { const bar = card.querySelector(':scope > div:last-child > div'); const [a, b] = ratio[i] || []; if (!bar) return;
            const v = a && b ? Math.min(100, Math.round(a / b * 100)) : 0; bar.style.transition = 'width .6s cubic-bezier(.2,.8,.2,1)'; bar.style.width = '0%'; bar.style.background = v >= 90 ? '#15803D' : v >= 60 ? '#27519F' : '#C2410C'; requestAnimationFrame(() => requestAnimationFrame(() => { bar.style.width = v + '%'; })); });
        const bD = byText(el, 'button', 'Kunlik sarf kiritish'), bP = byText(el, 'button', 'Reja kiritish');
        if (!d.canEdit) { [bD, bP].forEach(b => { if (b) b.style.visibility = 'hidden'; }); return; }
        const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
        onBtn(el, 'Kunlik sarf kiritish', async () => {
            const byDate = Object.fromEntries((d.days || []).map(x => [x.date, x]));
            const r = await mktForm("Kunlik reklama ma'lumoti", [{ name: 'date', label: 'Sana', type: 'date', max: today, value: today, req: true, wide: true }, { name: 'budget', label: 'Reklamaga sarflangan ($)', type: 'number', value: byDate[today]?.budget ?? '', req: true }, { name: 'leadCount', label: 'Kelgan lidlar soni', type: 'number', value: byDate[today]?.leadCount ?? '', req: true }],
                { onInput: (v, f) => { if (f.dataset.last !== v.date) { f.dataset.last = v.date; const e = byDate[v.date]; if (v.date.startsWith(mon)) { f.budget.value = e?.budget ?? ''; f.leadCount.value = e?.leadCount ?? ''; } } } });
            if (r && await mktSave('/api/marketing/target/daily', { date: r.date, budget: r.budget, leadCount: r.leadCount })) { MKT.month = r.date.slice(0, 7); target(); }
        });
        onBtn(el, 'Reja kiritish', async () => {
            const r = await mktForm(`Rejani kiritish — ${MONTHS[Number(mon.slice(5)) - 1]} ${mon.slice(0, 4)}`, [{ name: 'budget', label: 'Budget (USD)', type: 'number', value: p.budget || '', req: true }, { name: 'lidSoni', label: 'Lid soni', type: 'number', value: p.leads || '', req: true }, { name: 'cpl', label: 'Lid narxi ($)', ro: true }, { name: 'kvalLidSoni', label: 'Sifatli lid soni', type: 'number', value: p.qualified || '', req: true }, { name: 'cpql', label: 'Sifatli lid narxi ($)', ro: true }, { name: 'kvalLidPct', label: 'Lid → sifatli %', type: 'number', max: 100, value: p.qualPct ?? '' }],
                { onInput: (v, f, ro) => { const b = Number(v.budget) || 0, l = Number(v.lidSoni) || 0, q = Number(v.kvalLidSoni) || 0; ro('cpl', b && l ? usd(b / l) : '—'); ro('cpql', b && q ? usd(b / q) : '—'); if (document.activeElement !== f.kvalLidPct && l && q && f.dataset.pctTouched !== '1') f.kvalLidPct.value = Math.round(q / l * 1000) / 10; if (document.activeElement === f.kvalLidPct) f.dataset.pctTouched = '1'; } });
            if (r && await mktSave('/api/marketing/target/plan', { month: mon, budget: r.budget, lidSoni: r.lidSoni, kvalLidSoni: r.kvalLidSoni, kvalLidPct: r.kvalLidPct })) target();
        });
    }

    // ── D-M2: Marketing · SMS va Telegram xabarlar ──────────────────────────
    // Kimga: lidlar / o'quvchilar / qarzdorlar / ota-onalar. SMS — avval server preview (kimga, nechta, xato raqamlar), keyin tasdiq.
    // Telegram (bepul) — ommaviy bot rassilkasi hali ulanmagan: tugma o'chiq, izoh ko'rsatiladi (rahbar qarori kutilmoqda).
    const M2_TPL = "<div class=\"g\" role=\"tablist\" style=\"display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap\"><a href=\"#\" role=\"tab\" aria-selected=\"false\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 500; color: #33415C\">Target monitoringi</a><a href=\"#\" role=\"tab\" aria-selected=\"true\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 700; background: #16233B; color: #FFFFFF\">SMS va Telegram xabarlar</a></div><div style=\"display: grid; grid-template-columns: 1fr 1.2fr; gap: 16px\"><section class=\"g\" style=\"border-radius: 24px; padding: 20px 22px; \"><div style=\"display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px\"><h2 class=\"h\" style=\"margin: 0; font-size: 18px\">Kimga</h2></div><div class=\"g\" role=\"tablist\" style=\"display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap\"><a href=\"#\" role=\"tab\" aria-selected=\"false\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 500; color: #33415C\">Lidlar</a><a href=\"#\" role=\"tab\" aria-selected=\"false\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 500; color: #33415C\">O'quvchilar</a><a href=\"#\" role=\"tab\" aria-selected=\"true\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 700; background: #16233B; color: #FFFFFF\">Qarzdorlar</a><a href=\"#\" role=\"tab\" aria-selected=\"false\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 500; color: #33415C\">Ota-onalar</a></div><div style=\"margin-top: 10px\" data-list></div></section><section class=\"g\" style=\"border-radius: 24px; padding: 20px 22px; \"><div style=\"display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px\"><h2 class=\"h\" style=\"margin: 0; font-size: 18px\">Xabar</h2></div><div class=\"g\" role=\"tablist\" style=\"display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap\"><a href=\"#\" role=\"tab\" aria-selected=\"true\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 700; background: #16233B; color: #FFFFFF\">Telegram (bepul)</a><a href=\"#\" role=\"tab\" aria-selected=\"false\" style=\"height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: 500; color: #33415C\">SMS</a></div><textarea aria-label=\"Xabar matni\" style=\"margin-top: 12px; width: 100%; box-sizing: border-box; height: 180px; border-radius: 14px; border: 1px solid rgba(22,35,59,0.14); padding: 14px; font-size: 14px\">Assalomu alaykum, {ism}! {guruh} guruhi bo'yicha {qarz} so'm to'lov muddati keldi.</textarea><div style=\"display: flex; gap: 6px; margin: 10px 0; flex-wrap: wrap\"><span style=\"font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap\">{ism}</span><span style=\"font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap\">{guruh}</span><span style=\"font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap\">{qarz}</span><span style=\"font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap\">{ustoz}</span><span style=\"font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap\">{sinov_vaqti}</span></div><button data-send style=\"height: 48px; width: 100%; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700\">3 kishiga yuborish</button></section></div>";
    const MSG = { aud: 'Qarzdorlar', ch: 'Telegram (bepul)', sel: new Set(), text: "Assalomu alaykum, {ism}! {guruh} guruhi bo'yicha {qarz} so'm to'lov muddati keldi." };
    function msgList(aud) {
        const S = gi('students').filter(s => !s.archived && !s.isStaffDemo && !s.deletedAt);
        const debt = s => Number(s.debtAmount ?? s.balance?.debt ?? 0) || 0;
        const st = s => ({ id: s.id, type: 'student', name: s.name || '(ismsiz)', phone: s.phone, group: s.group || '', debt: debt(s), teacherId: s.teacherId || '' });
        if (aud === "O'quvchilar") return S.filter(s => s.phone).map(st);
        if (aud === 'Qarzdorlar') return S.filter(s => s.phone && debt(s) > 0).map(st).sort((a, b) => b.debt - a.debt); // zaxira: server ro'yxati bo'lmasa
        if (aud === 'Ota-onalar') return S.filter(s => s.parentPhone).map(s => ({ ...st(s), type: 'parent', phone: s.parentPhone }));
        let L = []; try { L = Object.values(window.getLeadBuckets?.() || {}).flat(); } catch { /* yo'q */ }
        return L.filter(l => l.phone && !l.deletedAt).map(l => ({ id: l.id, type: 'lead', name: l.name || '(ismsiz)', phone: l.phone, group: '', debt: 0, teacherId: '' }));
    }
    async function messages() {
        const el = window.V2Ops?.takeRoot('tab-marketing'); if (!el) return;
        shell()?.setTitle("Marketing bo'limi", 'Ommaviy xabar: SMS yoki Telegram bot');
        el.innerHTML = M2_TPL;
        const [top, audT, chT] = el.querySelectorAll('[role=tablist]');
        top.querySelectorAll('[role=tab]').forEach(a => { setTab(a, a.textContent.trim() === 'SMS va Telegram xabarlar'); a.onclick = e => { e.preventDefault(); if (a.textContent.trim() === 'Target monitoringi') target(); }; });
        addSurveyTab(el);
        let list = msgList(MSG.aud);
        // Qarzdorlar — O'quvchilar ro'yxatidagi bilan bir xil balans (guruh kassasi, /api/students?balanceState=debt)
        if (MSG.aud === 'Qarzdorlar') { let r = null; for (let pg = 1; pg <= 10; pg++) { const x = await api(`/api/students?balanceState=debt&lifecycle=active&pageSize=50&page=${pg}`).catch(() => null); if (!x?.data) break; r = { data: [...(r?.data || []), ...x.data] }; if (x.data.length < 50) break; } if (!el.isConnected) return;
            if (r?.data) list = r.data.filter(x => x.phone).map(x => ({ id: x.id, type: 'debtor', name: x.name || '(ismsiz)', phone: x.phone, group: x.groupName || x.groups?.[0]?.name || '', debt: Math.abs(Number(x.balance?.amount) || 0), teacherId: '', teacherName: x.groups?.[0]?.teacherName || '' })).sort((a, b) => b.debt - a.debt); }
        const ids = new Set(list.map(r => `${r.type}:${r.id}`)); [...MSG.sel].forEach(k => { if (!ids.has(k)) MSG.sel.delete(k); });
        audT.querySelectorAll('[role=tab]').forEach(a => { const t = a.textContent.trim(); setTab(a, t === MSG.aud); a.onclick = e => { e.preventDefault(); if (t !== MSG.aud) { MSG.aud = t; MSG.sel.clear(); messages(); } }; });
        chT.querySelectorAll('[role=tab]').forEach(a => { const t = a.textContent.trim(); setTab(a, t === MSG.ch); a.onclick = e => { e.preventDefault(); MSG.ch = t; messages(); }; });
        const box = el.querySelector('[data-list]'); const SHOW = 200;
        const rowH = (r, i) => `<label style="display: flex; gap: 10px; align-items: center; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px; animation: v2rise .3s ${Math.min(i, 12) * 0.02}s both"><input type="checkbox" data-k="${esc(r.type + ':' + r.id)}" ${MSG.sel.has(r.type + ':' + r.id) ? 'checked' : ''} style="width: 18px; height: 18px; accent-color: #27519F"><span style="flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap">${esc(r.name)}</span><span style="color: #4A5873">${r.debt ? '−' + fmt(r.debt) : esc(r.group || '')}</span></label>`;
        box.innerHTML = list.length ? `<label style="display: flex; gap: 10px; align-items: center; padding: 9px 0; font-size: 12.5px; font-weight: 700; color: #4A5873"><input type="checkbox" data-all style="width: 18px; height: 18px; accent-color: #27519F">Hammasini tanlash (${list.length})</label><div style="max-height: 520px; overflow: auto">${list.slice(0, SHOW).map(rowH).join('')}${list.length > SHOW ? `<div style="font-size: 12px; color: #4A5873; padding: 8px 0">Yana ${list.length - SHOW} ta — «Hammasini tanlash» barchasini oladi</div>` : ''}</div>`
            : `<div style="font-size: 13.5px; color: #4A5873; padding: 10px 0">Bu guruhda telefon raqami bor odam yo'q</div>`;
        const tx = el.querySelector('textarea'); tx.value = MSG.text; tx.oninput = () => { MSG.text = tx.value; };
        el.querySelectorAll('section span').forEach(sp => { if (/^\{[a-z_]+\}$/.test(sp.textContent.trim())) { sp.style.cursor = 'pointer'; sp.setAttribute('role', 'button'); sp.onclick = () => { const p = tx.selectionStart ?? tx.value.length; tx.value = tx.value.slice(0, p) + sp.textContent.trim() + tx.value.slice(tx.selectionEnd ?? p); MSG.text = tx.value; tx.focus(); }; } });
        const send = el.querySelector('[data-send]'); const tg = MSG.ch !== 'SMS';
        const upd = () => { send.textContent = tg ? 'Telegram rassilka hali ulanmagan' : `${MSG.sel.size} kishiga yuborish`; const on = !tg && MSG.sel.size > 0; send.disabled = !on; send.style.background = on ? '#27519F' : 'rgba(22,35,59,0.10)'; send.style.color = on ? '#FFFFFF' : '#8A96AD'; send.style.cursor = on ? 'pointer' : 'default';
            const all = box.querySelector('[data-all]'); if (all) all.checked = list.length > 0 && list.every(r => MSG.sel.has(r.type + ':' + r.id)); };
        box.querySelectorAll('[data-k]').forEach(c => c.onchange = () => { c.checked ? MSG.sel.add(c.dataset.k) : MSG.sel.delete(c.dataset.k); upd(); });
        const all = box.querySelector('[data-all]'); if (all) all.onchange = () => { list.forEach(r => all.checked ? MSG.sel.add(r.type + ':' + r.id) : MSG.sel.delete(r.type + ':' + r.id)); box.querySelectorAll('[data-k]').forEach(c => { c.checked = all.checked; }); upd(); };
        upd();
        send.onclick = async e => {
            e.preventDefault(); if (tg || !MSG.sel.size) return;
            const message = tx.value.trim(); if (!message) return toast('Xabar matnini kiriting', 3000);
            const look = new Map(list.map(r => [r.type + ':' + r.id, r])); const teachers = gi('teachers');
            const recipients = [...MSG.sel].map(k => look.get(k)).filter(Boolean).map(r => { const t = teachers.find(x => x.id === r.teacherId);
                const ctx = { '{ism}': r.name, '{guruh}': r.group, '{qarz}': r.debt ? fmt(r.debt) : '0', '{ustoz}': t?.name || r.teacherName || '', '{sinov_vaqti}': '' };
                return { id: r.id, type: r.type, name: r.name, phone: r.phone, message: Object.entries(ctx).reduce((m, [k, v]) => m.split(k).join(v || ''), message) }; });
            // Server bir so'rovda 500 tagacha: takrorlar bo'laklar orasida ham olinadi, so'ng 500 talik bo'laklar ketma-ket yuboriladi
            const seenPh = new Set(); let dupAll = 0;
            const uniq = recipients.filter(r => { let d = String(r.phone || '').replace(/\D/g, ''); if (d.length === 9) d = '998' + d; if (d && seenPh.has(d)) { dupAll++; return false; } if (d) seenPh.add(d); return true; });
            const parts = []; for (let i = 0; i < uniq.length; i += 500) parts.push(uniq.slice(i, i + 500));
            const pv = { valid: 0, invalid: [], dup: dupAll, segments: 0, sample: '', dryRun: false };
            for (const part of parts) { let x; try { x = await api('/api/sms/preview', { method: 'POST', body: JSON.stringify({ recipients: part, message, audience: MSG.aud }) }); } catch (err) { return toast(err.message || 'Ruxsat yo\'q', 3500); }
                pv.valid += x.valid; pv.invalid.push(...x.invalid); pv.dup += x.duplicates.length; pv.segments += x.segments; pv.sample = pv.sample || x.sample[0]?.message; pv.dryRun = x.dryRun; }
            const ok = window.confirm(`SMS: ${pv.valid} ta raqamga yuboriladi (${pv.segments} segment)` + (parts.length > 1 ? `, ${parts.length} ta bo'lakda` : '') + '.' + (pv.invalid.length ? `\nNoto'g'ri raqam: ${pv.invalid.length} ta (${pv.invalid.slice(0, 3).map(x => x.name).join(', ')})` : '') + (pv.dup ? `\nTakror raqam: ${pv.dup} ta (bir marta yuboriladi)` : '') + `\n\nNamuna: «${pv.sample || message}»` + (pv.dryRun ? '\n\n(Sinov rejimi — SMS ketmaydi)' : '\n\nSMS pullik. Yuborilsinmi?'));
            if (!ok) return;
            send.disabled = true; let sent = 0, failed = 0, done = 0, dry = false;
            try { for (const part of parts) { if (parts.length > 1) send.textContent = `Yuborilmoqda ${done + 1}/${parts.length}`; const r = await api('/api/sms/send', { method: 'POST', timeout: 900000, body: JSON.stringify({ recipients: part, message, audience: MSG.aud }) }); sent += r.sent ?? 0; failed += r.failed ?? 0; dry = !!r.dryRun; done++; }
                toast(`${sent} ta yuborildi${failed ? `, ${failed} ta xato` : ''}${dry ? ' (sinov)' : ''}`); MSG.sel.clear(); messages(); }
            catch (err) { toast(done ? `${err.message || 'Xato'} — ${done}/${parts.length} bo'lak yuborildi (${sent} ta), qolganlari yuborilmadi` : (err.message || 'Xato'), 5000); upd(); }
        };
    }

    // ── D-L1: Mobil ilova (Student App) ──────────────────────────────────────
    async function studentApp() {
        const el = mount('tab-student-app', 'L1'); if (!el) return;
        tabs(el, { 'Kontent': () => old('student-app'), 'Bildirishnomalar': () => old('student-app') });
        const prev = byText(el, 'a,button', 'Ilovani ko\'rish'); if (prev) prev.onclick = e => { e.preventDefault(); old('student-app'); };
        const st = gi('students').filter(s => !s.archived && !s.isStaffDemo);
        // appHidden — ilova holati shu rolga ko'rsatilmaydigan o'quvchilar (server) — hisobga kirmaydi
        const linked = st.filter(s => s.appConnectedAt || s.appLinked || s.appLastSeen);
        const week = Date.now() - 7 * 864e5;
        const active = st.filter(s => s.appLastSeen && new Date(s.appLastSeen).getTime() > week);
        const done = st.reduce((a, s) => a + (Number(s.lessonsDone ?? s.appProgress?.done) || 0), 0);
        const coins = st.reduce((a, s) => a + (Number(s.coins) || 0), 0);
        kpis(el, [[`${linked.length}/${st.filter(s => !s.appHidden).length}`], [String(active.length)], [done ? String(done) : '—'], [coins ? fmt(coins) : '—']]);
        // Guruhlar bo'yicha faollik
        const groups = {}; st.forEach(s => { const g = s.group || '—'; (groups[g] = groups[g] || { all: 0, on: 0 }).all++; if (linked.includes(s)) groups[g].on++; });
        const sec = el.querySelectorAll('section')[0];
        const rowsEl = sec ? [...sec.children].slice(1) : [];
        const tplRow = rowsEl[0]?.outerHTML || '';
        rowsEl.forEach(r => r.remove());
        const list = Object.entries(groups).sort((a, b) => a[0].localeCompare(b[0], 'uz', { numeric: true })).slice(0, 8);
        if (sec && tplRow) list.forEach(([g, v]) => { const d = document.createElement('div'); d.innerHTML = tplRow; const r = d.firstElementChild; const txt = [...r.querySelectorAll('*')].filter(x => x.children.length === 0 && x.textContent.trim()); if (txt[0]) txt[0].textContent = g; if (txt[1]) txt[1].textContent = `${v.on}/${v.all}`; const bar = [...r.querySelectorAll('div')].find(x => /width/.test(x.getAttribute('style') || '') && !x.children.length); if (bar) bar.style.width = `${v.all ? Math.round(v.on / v.all * 100) : 0}%`; sec.appendChild(r); });
        if (sec && !list.length) sec.insertAdjacentHTML('beforeend', '<div style="font-size: 13.5px; color: #4A5873">—</div>');
        fill(el, []);
    }

    // ── D-N1: Analitika ──────────────────────────────────────────────────────
    // Bitta sahifa: Sotuv va marketing · Ta'lim · Moliya · Xodimlar. Raqamlar — YAGONA server hisobi /api/analytics/summary
    // (Jamoa J-AnSales / J-AnAcad / J-AnFin / J-AnStaff bilan bir xil). Sotuv — D-S5 Statistika bilan bitta funnel.
    // Davr: Hafta = dushanbadan bugungacha, Oy = oy boshidan, Chorak = chorak boshidan (Toshkent).
    const AN = { tab: 'sales', p: 'Oy', course: '' };
    const AN_TABS = { 'Sotuv va marketing': 'sales', "Ta'lim": 'acad', 'Moliya': 'fin', 'Xodimlar': 'staff' };
    const AN_P = { Hafta: 'week', Oy: 'month', Chorak: 'quarter' };
    const AN_RED = '#DC2626'; // kanvas J-AnStaff / J-AnFin qizili (Jamoa C.bad) — ikkala ilovada bir xil
    const pctTxt = (v, d = 1) => v == null ? '—' : `${Number(v).toFixed(d)}%`; // Jamoa bilan bir xil: 1 xona (0.0%)
    async function analytics() {
        const t0 = performance.now();
        const el = mount('tab-analitika', 'N1'); if (!el) return;
        const [tabList, segList] = el.querySelectorAll('[role=tablist]');
        tabList?.querySelectorAll('[role=tab]').forEach(a => { const k = AN_TABS[a.textContent.trim()]; setTab(a, k === AN.tab); a.onclick = e => { e.preventDefault(); if (k && k !== AN.tab) { AN.tab = k; analytics(); } }; });
        segList?.querySelectorAll('[role=tab]').forEach(a => { setTab(a, a.textContent.trim() === AN.p); a.onclick = e => { e.preventDefault(); AN.p = a.textContent.trim(); analytics(); }; });
        const dirBtn = byText(el, 'button', "Yo'nalish");
        // Yo'nalish filtri faqat lid va guruh kursi bor bo'limlarda (Moliya, Xodimlar — kursga bo'linmaydi)
        if (AN.tab === 'sales' || AN.tab === 'acad') dropdown(dirBtn, "Yo'nalish", [['english', 'Ingliz tili'], ['german', 'Nemis tili'], ['korean', 'Koreys tili']], AN.course, v => { AN.course = v; analytics(); });
        else if (dirBtn) dirBtn.style.display = 'none';
        // KPI kartochkalari: kanvas kartasi (D-N1) — Sotuvda 3D ikonkali birinchi ikkitasi, boshqa bo'limlarda ikonkasiz
        const grid = el.querySelector('.rise')?.parentElement;
        const cardTpl = grid?.querySelectorAll('.rise')[2]?.cloneNode(true);
        const setCards = labels => {
            if (!grid || !cardTpl) return;
            if (AN.tab !== 'sales') {
                grid.innerHTML = labels.map(() => cardTpl.outerHTML).join('');
                grid.style.gridTemplateColumns = `repeat(${Math.max(4, labels.length)},1fr)`;
                grid.querySelectorAll('.rise > span:first-of-type').forEach(x => { x.style.paddingRight = '0'; }); // ikonka yo'q — joy kerak emas
            }
            [...grid.querySelectorAll('.rise')].forEach((c, i) => { const sp = c.querySelectorAll(':scope > span'); if (sp[0] && labels[i]) sp[0].textContent = labels[i]; });
        };
        const secs = el.querySelectorAll('section');
        const head = (sec, title) => { const h = sec?.querySelector('h2'); if (h) h.textContent = title; };
        const clear = sec => { [...sec.children].slice(1).forEach(b => b.remove()); };
        const emptyRow = txt => `<div style="font-size: 13.5px; color: #4A5873">${esc(txt)}</div>`;
        const bars = (sec, pairs, empty, color = '#27519F') => { if (!sec) return; clear(sec); const mx = Math.max(1, ...pairs.map(p => p[1])); sec.insertAdjacentHTML('beforeend', '<div style="min-height: 260px">' + (pairs.length ? pairs.map(([l, v, sub, c]) => `<div style="display: grid; grid-template-columns: 180px 1fr 110px; gap: 10px; align-items: center; padding: 7px 0; font-size: 13px"><span style="overflow: hidden; text-overflow: ellipsis; white-space: nowrap" title="${esc(l)}">${esc(l)}</span><div style="height: 10px; border-radius: 5px; background: rgba(22,35,59,0.06)"><div style="height: 10px; border-radius: 5px; width: ${Math.round(v / mx * 100)}%; background: ${c || color}"></div></div><b style="text-align: right; white-space: nowrap">${esc(sub)}</b></div>`).join('') : emptyRow(empty || '—')) + '</div>'); };
        const kvs = (sec, pairs) => { if (!sec) return; clear(sec); sec.insertAdjacentHTML('beforeend', '<div style="min-height: 260px">' + pairs.map(([k, v, c]) => `<div style="display: flex; justify-content: space-between; gap: 12px; padding: 9px 0; font-size: 13.5px; border-top: 1px solid rgba(22,35,59,0.07)"><span style="color: #33415C">${esc(k)}</span><b style="color: ${c || '#16233B'}">${esc(v)}</b></div>`).join('') + '</div>'); };
        const LBL = {
            sales: ['Jami lidlar', 'Konversiya', 'Yopilgan summa', 'Birinchi aloqa tezligi'],
            acad: ['Vazifa topshirish', 'Jonli dars davomati', 'Video retention', 'Churn rate', 'Level up foizi'],
            fin: ['LTV (eski)', 'CAC', 'ROMI', 'Qaytarim nisbati'],
            staff: ['Turnover', "O'rtacha ish staji"],
        }[AN.tab];
        setCards(LBL);
        const SEC = { sales: ["Kanal bo'yicha konversiya", 'Rad etish sabablari'], acad: ['Surunkali dars qoldirayotganlar', 'Churn — qaysi haftada tashlab ketishmoqda'], fin: ['Birinchi vs takroriy xarid', 'Pul qaytarish (Refund)'], staff: ["Turnover — bo'limlar", 'Teacher Retention Rate'] }[AN.tab];
        head(secs[0], SEC[0]); head(secs[1], SEC[1]);
        // Ma'lumot kelguncha kanvas o'rinbosarlari «—»
        fill(el, []);
        const q = new URLSearchParams({ tab: AN.tab, period: AN_P[AN.p] || 'month', course: AN.course });
        let d = null, er = null;
        try { d = await api('/api/analytics/summary?' + q); } catch (e) { er = e; }
        if (!el.isConnected) return;
        if (!d) { [secs[0], secs[1]].forEach(s => { if (s) { clear(s); s.insertAdjacentHTML('beforeend', emptyRow(er?.message || '—')); } }); return; }
        const NA = "Ma'lumot yo'q";
        if (AN.tab === 'sales') {
            kpis(el, [[String(d.total ?? '—')], [pctTxt(d.conversion ?? 0)], [som(d.closedSum)], [d.firstContactMin == null ? '—' : `${fmt(d.firstContactMin)} daq`]]);
            bars(secs[0], (d.sources || []).map(x => [x.source, x.conversion, `${x.conversion}% (${x.won}/${x.count})`]), "Bu davrda lid yo'q");
            bars(secs[1], (d.reasons || []).slice(0, 6).map(x => [x.reason, x.count, `${x.count} ta`]), "Bu davrda bekor qilingan lid yo'q");
        } else if (AN.tab === 'acad') {
            kpis(el, [['Kiritilmagan'], [pctTxt(d.attendance?.rate)], ['Kiritilmagan'], [pctTxt(d.churn?.rate)], ['Kiritilmagan']]); // ma'lumot yo'q → «—»
            bars(secs[0], (d.atRisk || []).map(x => [x.name, Math.max(4, x.rate), `${x.rate}% (${x.present}/${x.total})`, AN_RED]), "Hozircha xavf ostidagi o'quvchi yo'q");
            const w = d.churnWeeks || [];
            bars(secs[1], w.some(x => x.count) ? w.map(x => [x.label, x.count, `${x.count} ta`]) : [], "Muzlatilgan o'quvchi yo'q");
        } else if (AN.tab === 'fin') {
            kpis(el, [[som(d.ltv)], [d.cac == null ? NA : `$${d.cac}`], [d.romi == null ? NA : `${d.romi >= 0 ? '+' : ''}${Math.round(d.romi)}%`], [d.refundRate == null ? NA : pctTxt(d.refundRate)]]);
            kvs(secs[0], [['Birinchi xarid', som(d.firstPurchase)], ['Takroriy (Up-sell)', som(d.repeatPurchase)]]);
            kvs(secs[1], [['Operatsiyalar', `${d.refund?.count ?? 0} ta`], ['Summa', som(d.refund?.sum ?? 0), d.refund?.sum ? AN_RED : '']]);
        } else {
            kpis(el, [[pctTxt(d.turnover ?? 0)], [d.tenureMonths == null ? NA : `${d.tenureMonths} oy`]]);
            bars(secs[0], (d.departments || []).map(x => [x.name, Math.max(2, x.rate || 0), `${pctTxt(x.rate ?? 0, 0)} (${x.inactive}/${x.total})`, AN_RED]), 'Xodim topilmadi');
            bars(secs[1], (d.teachers || []).map(x => [x.name, x.rate || 0, `${pctTxt(x.rate ?? 0, 0)} (${x.active}/${x.total})`]), "Biriktirilgan o'quvchisi bor ustoz topilmadi");
        }
        el.dataset.anMs = String(Math.round(performance.now() - t0));
    }

    // ── D-Z1: Sozlamalar ─────────────────────────────────────────────────────
    async function settings() {
        const el = mount('tab-settings', 'Z1'); if (!el) return;
        const go = { 'Telegram bot': () => window.switchTab('v2page', { v2page: 'bot' }), 'Rollar va ruxsatlar': () => window.switchTab('v2page', { v2page: 'permissions' }), 'Botga majburiy ulanish': () => old('settings', { settingsSection: 'bot' }), 'Majburiy kanal va guruhlar': () => old('settings', { settingsSection: 'bot' }),
            'Kurslar va narxlar': () => window.switchTab('guruhlar'), 'Kitob narxi': () => window.switchTab('books2'), 'Xonalar': () => window.switchTab('v2page', { v2page: 'rooms' }), 'Face ID davomat': () => old('hr', { hrSection: 'davomat' }),
            'Bildirishnomalar': () => old('settings', { settingsSection: 'notifications' }), 'Arxiv': () => old('settings', { settingsSection: 'archive' }) };
        // D-Z3 ga kirish: Arxiv kartasi nusxasi (kanvas D-Z1 da alohida karta yo'q — ochiq qaror)
        const arch = [...el.querySelectorAll('section')].find(x => x.querySelector('b')?.textContent.trim() === 'Arxiv');
        if (arch && !el.querySelector('[data-z3]')) { const c = arch.cloneNode(true); c.dataset.z3 = '1'; c.querySelector('b').textContent = 'Rollar va ruxsatlar'; const pp = c.querySelector('p'); if (pp) pp.textContent = 'Har rol nimani koʻradi · server ham tekshiradi'; arch.after(c); }
        el.querySelectorAll('section').forEach(s => { const t = s.querySelector('b')?.textContent.trim(); if (go[t]) { s.style.cursor = 'pointer'; s.setAttribute('role', 'button'); s.tabIndex = 0; s.onclick = go[t]; s.onkeydown = e => { if (e.key === 'Enter') go[t](); }; } });
        const st = emps().filter(e => e.role !== 'admin');
        const linked = st.filter(e => e.telegramId || e.telegram_id || e.botLinked).length;
        fill(el, [st.length ? String(linked) : '—']);
        const p = [...el.querySelectorAll('p')].find(x => /xodim to'liq ulangan/.test(x.textContent)); if (p) p.textContent = p.textContent.replace(/\/\d+/, `/${st.length}`);
        const fs = await api('/api/face-attendance/settings').catch(() => null);
        const o = fs?.settings?.office; const fp = [...el.querySelectorAll('p')].find(x => /^Bino:/.test(x.textContent));
        if (fp) fp.textContent = o ? `Bino: ${o.lat}, ${o.lng} · ${o.radius} m` : 'Bino: —';
    }

    // ── Yo'naltirish: app.js bo'limlari shu yerdan V2 ga o'tadi ──────────────
    const ROUTES = {
        'finance:tolovlar': cash, 'finance:cashflow': income, 'finance:moliyaviy-reja': report,
        'hr:davomat': attendance, 'hr:ruxsatlar': leaves, 'hr:vakansiya': vacancies,
        'teachers:trial': trials, students, 'marketing:target': target, 'marketing:sms': messages, 'student-app': studentApp, analitika: analytics, settings,
    };
    // Admin ekranining o'zi boshqa rollarga ham (eski ekran o'rniga): Marketing — ROP va targetolog, Akademik — ROP
    const ALSO_FOR = { 'marketing:target': ['rop', 'target'], 'marketing:sms': ['rop', 'target'], 'teachers:trial': ['rop'], students: ['rop', 'qabulxona', 'sotuv'] };
    const ADMIN_ONLY = new Set(['students', 'marketing:target', 'marketing:sms', 'student-app', 'analitika', 'settings', 'teachers:trial']);
    function route(key) {
        if (!isV2() || window.__v2old) return false;
        const f = ROUTES[key]; if (!f) return false;
        if (ADMIN_ONLY.has(key) && roleKey() !== 'admin' && !(ALSO_FOR[key] || []).includes(roleKey())) return false;
        Promise.resolve(f()).catch(e => { const r = document.querySelector('[id^="v2Root-"]'); if (r) r.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; });
        return true;
    }

    window.V2Screens = { route, old, cash, income, report, attendance, leaves, vacancies, trials, students, debtors, searchStudents, target, messages, studentApp, analytics, settings, _fill: fill };
})();
