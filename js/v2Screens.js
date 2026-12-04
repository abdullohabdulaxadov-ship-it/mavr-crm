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
    const som = n => n ? `${fmt(n)} so'm` : '—';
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
    const finTabs = el => tabs(el, Object.fromEntries(Object.entries(FIN).map(([l, [t, c]]) => [l, () => window.switchTab(t, { ...c })])));
    const hrTabs = el => tabs(el, Object.fromEntries(Object.entries(HR).map(([l, s]) => [l, () => window.switchTab('hr', { hrSection: s })])));
    // Eski ko'rinishga havola (kanvas ohangida, kichik)
    const oldLink = (label, attr) => `<a href="#" ${attr} style="font-size: 13px; font-weight: 600; align-self: center">${esc(label)}</a>`;

    // ── D-F1: Moliya · Kassa ─────────────────────────────────────────────────
    async function cash() {
        const el = mount('tab-finance', 'F1'); if (!el) return;
        finTabs(el);
        const mon = curMonth(); const mName = MONTHS[Number(mon.slice(5)) - 1];
        const [day, led, meth] = await Promise.all([api('/api/v2/cash/day').catch(() => null), api('/api/v2/finance/ledger?month=' + mon).catch(() => null), api('/api/v2/finance/methods?month=' + mon).catch(() => null)]);
        if (!el.isConnected) return;
        const kp = el.querySelectorAll('.rise');
        if (kp[1]) kp[1].querySelector('span').textContent = `${cap(mName)} tushumi`;
        kpis(el, [[day ? som(day.total) : '—', day ? `${day.payments.length} ta to'lov` : '—'], [led ? som(led.total) : '—'], [led ? som(led.debt) : '—'], [led?.refunds == null ? '—' : String(led.refunds)]]);
        const secs = el.querySelectorAll('section');
        const h2a = secs[0]?.querySelector('h2'); if (h2a) h2a.textContent = `Usullar bo'yicha · ${mName}`;
        const vals = meth ? [meth.naqd, meth.karta, meth.online, meth.yonda] : [];
        secs[0]?.querySelectorAll(':scope > div:not(:first-child) b').forEach((b, i) => { b.textContent = vals[i] ? `${fmt(vals[i])} so'm` : '—'; });
        const items = (led?.items || []).slice(0, 8);
        rows(secs[1]?.querySelector('table'), items, x => [`${dShort(x.date)} ${hm(x.at)}`, `<b>${esc(x.studentName)}</b>`, esc(x.method), `<b style="color: #15803D">+${fmt(x.amount)}</b>`, esc(x.by || '—')]);
        // Smena: bugungi kassa yopilishi (/api/v2/cash/close)
        const head = secs[1]?.querySelector('div');
        if (head && day) {
            const sh = day.shift;
            head.lastElementChild.insertAdjacentHTML('beforebegin', sh ? `<span style="margin-left: auto; margin-right: 14px">${tag(`Smena yopildi · ${hm(sh.closedAt)}`, 'green')}</span>` : '<button type="button" id="v2CashClose" class="g" style="margin-left: auto; margin-right: 14px; height: 34px; padding: 0 12px; border-radius: 11px; font-weight: 600; font-size: 13px; color: #16233B">Smenani yopish</button>');
            el.querySelector('#v2CashClose')?.addEventListener('click', async () => {
                if (!confirm(`Bugungi smena yopilsinmi? Jami: ${fmt(day.total)} so'm`)) return;
                try { await api('/api/v2/cash/close', { method: 'POST', body: JSON.stringify({ date: day.date, name: window.getCurrentUser?.()?.name || '' }) }); toast('Smena yopildi'); cash(); } catch (e) { toast(e.message, 3500); }
            });
        }
        onBtn(el, 'Excel', () => csv(`kassa-${mon}.csv`, ['Sana', 'Vaqt', "O'quvchi", 'Guruh', 'Usul', 'Summa', 'Kassir'], (led?.items || []).map(x => [x.date, hm(x.at), x.studentName, x.group, x.method, x.amount, x.by])));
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
        fill(el, [led ? som(led.total) : '—', som(sumC('Ingliz tili')), som(sumC('2+6')), som(sumC('PMT'))]);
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
        const [led, exp, sal, kom] = await Promise.all([api('/api/v2/finance/ledger?month=' + mon).catch(() => null), api('/api/v2/expenses?month=' + mon).catch(() => null), api('/api/v2/salary?month=' + mon).catch(() => null), api('/api/v2/kommunal?month=' + mon).catch(() => null)]);
        if (!el.isConnected) return;
        const items = led?.items || [];
        const sumC = c => items.filter(x => x.course === c).reduce((a, x) => a + x.amount, 0);
        const t = exp?.totals || {};
        const salary = (sal?.rows || []).reduce((a, r) => a + (Number(r.net) || 0), 0);
        const komTotal = Number(kom?.total ?? kom?.sum ?? 0) || 0;
        const rent = (t.ijara || 0) + (t.kommunal || 0) + komTotal;
        const ads = t.reklama || 0;
        const other = (t.kitob || 0) + (t.ofis || 0) + (t.boshqa || 0);
        const inc = led ? led.total : null;
        const profit = inc == null ? null : inc - salary - rent - ads - other;
        const neg = v => v ? `${fmt(v)} so'm` : '—';
        const students = new Set(items.map(x => x.studentName)).size;
        const leadsN = (() => { try { const b = window.getLeadBuckets?.() || {}; return Object.values(b).flat().filter(l => String(l.createdAt || l.date || '').startsWith(mon)).length; } catch { return 0; } })();
        fill(el, [som(inc), som(sumC('Ingliz tili')), som(sumC('2+6')), som(sumC('PMT')), neg(salary), neg(rent), neg(ads), neg(other), profit == null || !inc ? '—' : `${fmt(profit)} so'm`,
            items.length ? som(inc / items.length) : '—', students ? som((salary + rent + ads + other) / students) : '—', ads && leadsN ? som(ads / leadsN) : '—', inc ? `${Math.round(profit / inc * 100)}%` : '—']);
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
        const r = await api('/api/face-attendance/attempts?date=' + date).catch(() => null);
        if (!el.isConnected) return;
        const marks = (r?.attempts || []).filter(m => m.ok !== false);
        const staff = emps().filter(e => e.role !== 'admin' && (!ATT.dept || ROLE(e.role) === ATT.dept));
        const per = staff.map(e => {
            const m = marks.filter(x => x.employeeId === e.id).sort((a, b) => a.time.localeCompare(b.time));
            const inn = m.find(x => x.status === 'in'); const brk = m.find(x => x.status === 'break'); const out = [...m].reverse().find(x => x.status === 'out');
            const teacher = /oqituvchi|teacher|ustoz|yordam/.test(e.role);
            const late = !!inn && !teacher && inn.time > '09:05';
            const lastK = m.length ? m[m.length - 1].status : '';
            return { e, inn, brk, out, teacher, late, lunch: lastK === 'break', absent: !inn };
        });
        const total = staff.length;
        kpis(el, [[`${per.filter(x => x.inn).length}/${total}`], [String(per.filter(x => x.inn && !x.late).length)], [String(per.filter(x => x.late).length)], [String(per.filter(x => x.lunch).length)], [String(per.filter(x => x.absent).length)]]);
        const st = x => x.out ? tag('Ketdi', 'grey') : x.lunch ? tag('Tushlikda', 'blue') : x.late ? tag(`Kechikdi · ${x.inn.time}`, 'amber') : x.inn ? tag('Ishda', 'green') : ATT.day === 0 ? tag('Face ID kutilmoqda', 'grey') : tag('Kelmagan', 'red');
        rows(el.querySelector('table'), per.sort((a, b) => Number(!!b.inn) - Number(!!a.inn) || String(a.e.name).localeCompare(String(b.e.name))), x => [`<div style="display: flex; gap: 10px; align-items: center">${avatarImg(x.e.name, x.e.id, x.e.avatar)}<b>${esc(x.e.name)}</b></div>`, x.teacher ? 'Dars jadvali' : '09:00–18:00', x.inn?.time || '—', x.brk?.time || '—', x.out?.time || '—', st(x)]);
        const seg = el.querySelectorAll('[role=tablist]')[1];
        if (seg) seg.querySelectorAll('[role=tab]').forEach((a, i) => { setTab(a, i === ATT.day); a.onclick = e => { e.preventDefault(); if (i < 2) { ATT.day = i; attendance(); } else old('hr', { hrSection: 'davomat' }); }; });
        dropdown(byText(el, 'button', "Bo'lim"), "Bo'lim", [...new Set(emps().map(e => ROLE(e.role)))].map(v => [v, v]), ATT.dept, v => { ATT.dept = v; attendance(); });
        onBtn(el, 'Sozlamalar: bino, radius', () => old('hr', { hrSection: 'davomat' }));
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
        const tl = el.querySelector('[role=tablist]');
        tl?.insertAdjacentHTML('afterend', `<div style="display: flex; gap: 8px; margin-top: -4px"><span style="margin-left: auto"></span><button type="button" class="g" id="v2LvAdd" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B">Ruxsat berish</button></div>`);
        el.querySelector('#v2LvAdd').onclick = () => old('hr', { hrSection: 'ruxsatlar' });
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
    function trials() {
        const el = mount('tab-teachers-section', 'A1'); if (!el) return;
        tabs(el, { 'Sinov darslari': () => window.switchTab('teachers-section', { teachersSection: 'trial' }), "Yordamchi mashg'ulotlari": () => window.switchTab('assistant-sessions'), 'Ustozlar reytingi': () => window.switchTab('teachers-section', { teachersSection: 'rating' }), 'Darslik': () => window.switchTab('teachers-section', { teachersSection: 'textbook' }) });
        let leads = [];
        try { const b = window.getLeadBuckets?.() || {}; leads = Object.entries(b).flatMap(([lang, xs]) => (Array.isArray(xs) ? xs : []).map(l => ({ ...l, _lang: lang }))); } catch { /* yo'q */ }
        const teachers = (() => { try { return window.getAllTeachersForSection?.() || []; } catch { return []; } })();
        const list = leads.filter(l => !l.deletedAt && (l.status === 'sinov-darsida' || l.trialLesson)).map(l => {
            let teacher = teachers.find(t => t.id === (l.trialLesson?.teacherId || ''))?.name || ''; let when = l.trialLesson?.date || l.trialLesson?.time || '';
            try { const g = window.getLeadTrialGroupSummary?.(l, l._lang); if (g) { teacher = g.teacher || teacher; when = g.when || when; } } catch { /* yo'q */ }
            const att = String(l.trialLesson?.attendance?.status || l.trialLesson?.attendance || '');
            const st = /absent|kelmadi/.test(att) ? ['Kelmadi', 'red'] : (/present|keldi/.test(att) || /qaror/.test(String(l.status || l.stage))) ? ['Keldi → qaror', 'blue'] : ['Rejalashtirilgan', 'amber'];
            return { l, teacher, when, st, group: l.trialLesson?.groupName || l.group || '' };
        });
        rows(el.querySelector('table'), list, x => [`<b>${esc(x.l.name || '—')}</b>`, esc(x.l.phone || '—'), esc([x.group, x.teacher].filter(Boolean).join(' · ') || '—'), esc(x.when || '—'), tag(...x.st)], "Hozirda sinov darsida o'quvchi yo'q");
        dropdown(byText(el, 'button', 'Ustoz'), 'Ustoz', [...new Set(list.map(x => x.teacher).filter(Boolean))].map(v => [v, v]), '', v => el.querySelectorAll('tbody tr').forEach((tr, i) => { tr.style.display = !v || list[i]?.teacher === v ? '' : 'none'; }));
        dropdown(byText(el, 'button', 'Holat'), 'Holat', [['Rejalashtirilgan', 'Rejalashtirilgan'], ['Keldi → qaror', 'Keldi → qaror'], ['Kelmadi', 'Kelmadi']], '', v => el.querySelectorAll('tbody tr').forEach((tr, i) => { tr.style.display = !v || list[i]?.st[0] === v ? '' : 'none'; }));
    }

    // ── D-O1: O'quvchilar (StudentRoster bilan bir manba; amallar roster dialoglari orqali) ──
    const STU = { lc: 'active', page: 1, q: {} };
    const LC = [['active', 'Faol'], ['trial', 'Sinovda'], ['frozen', 'Muzlatilgan'], ['left', 'Tark etgan'], ['graduated', 'Tamomlagan'], ['unassigned', 'Guruhsiz']];
    async function students() {
        const el = mount('tab-students', 'O1'); if (!el) return;
        const qs = o => new URLSearchParams({ page: String(o.page || 1), pageSize: String(o.size || 20), lifecycle: o.lc, ...STU.q }).toString();
        const [main, opts, ...counts] = await Promise.all([api('/api/students?' + qs({ lc: STU.lc, page: STU.page })).catch(() => null), api('/api/students/options').catch(() => null), ...LC.map(([k]) => api('/api/students?' + qs({ lc: k, size: 1 })).catch(() => null))]);
        if (!el.isConnected) return;
        const tl = el.querySelector('[role=tablist]');
        tl?.querySelectorAll('[role=tab]').forEach((a, i) => { const [k] = LC[i] || []; if (!k) return; setTab(a, k === STU.lc); const n = a.querySelector('span'); if (n) n.textContent = counts[i]?.pagination ? String(counts[i].pagination.totalItems) : '—'; a.onclick = e => { e.preventDefault(); STU.lc = k; STU.page = 1; document.querySelector(`#studentRosterRoot [data-roster-lifecycle="${k}"]`)?.click(); students(); }; });
        const data = main?.data || []; const pg = main?.pagination || { page: 1, totalItems: 0, totalPages: 1, pageSize: 20 };
        const chip = (ok, title, d) => `<span title="${esc(title)}" style="height: 26px; padding: 0 8px; border-radius: 8px; display: flex; align-items: center; gap: 4px; font-size: 11.5px; font-weight: 700; ${ok == null ? TAG.grey : ok ? 'background: rgba(21,128,61,0.12); color: #15803D' : 'background: rgba(180,35,24,0.10); color: #B42318'}"><svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>${ok == null ? '—' : ok ? '✓' : '✗'}</span>`;
        const bal = b => { const a = b?.amount; if (a == null) return '<b>—</b><div style="font-size: 11.5px; color: #4A5873">Aniqlanmagan</div>'; return b.state === 'debt' ? `<b style="color: #B42318">−${fmt(Math.abs(a))} so'm</b><div style="font-size: 11.5px; color: #4A5873">Qarzdor</div>` : b.state === 'credit' ? `<b style="color: #15803D">+${fmt(a)} so'm</b><div style="font-size: 11.5px; color: #4A5873">Avans</div>` : `<b>0 so'm</b><div style="font-size: 11.5px; color: #4A5873">To'langan</div>`; };
        const local = new Map(gi('students').map(s => [s.id, s]));
        const dots = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg>';
        rows(el.querySelector('table'), data.map(s => ({ ...s, __attr: ` data-stu="${esc(s.id)}"` })), s => {
            const g = s.groups?.[0]; const ls = local.get(s.id) || {}; const app = ls.appLinked || ls.appLastSeen || ls.studentAppLogin;
            const av = ls.avatarUrl || s.avatarUrl;
            return [`<div style="display: flex; gap: 12px; align-items: center">${av ? `<img src="${esc(av)}" alt="" style="width: 38px; height: 38px; border-radius: 19px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">` : avatarImg(s.name, '', '', 38)}<div><b>${esc(s.name)}</b><div style="font-size: 11.5px; font-weight: 600; color: ${app ? '#15803D' : '#4A5873'}">${app ? `● Ilovada${ls.coins != null ? ` · ${fmt(ls.coins)} coin` : ''}` : '○ Ilovaga ulanmagan'}</div></div></div>`,
                esc(s.phone || '—'), g ? `<b>${esc(g.name)}</b> · ${esc(/eng/.test(g.courseId || s.subject) ? 'Ingliz tili' : /pmt/i.test(g.courseId || '') ? 'PMT' : (g.courseId || '—'))}` : '—',
                `${esc((g?.teacherName || '—').split(' ')[0])}<div style="font-size: 11.5px; color: #4A5873">${esc((s.managerName || '—').split(' ')[0])}</div>`,
                `<div style="display: flex; gap: 6px">${chip(ls.bookGiven ?? null, 'Kitob', '<path d="M5 4h11v16H5z"/>')}${chip(app ? true : ls.appLinked === false ? false : null, 'Ilova', '<rect x="7" y="3" width="10" height="18" rx="2"/>')}${chip(ls.login || ls.studentAppLogin ? true : null, 'Login', '<circle cx="12" cy="8" r="4"/>')}</div>`,
                bal(s.balance), `<button type="button" aria-label="Amallar" data-stu-act="${esc(s.id)}" style="width: 32px; height: 32px; border: 0; border-radius: 10px; background: rgba(22,35,59,0.05)">${dots}</button>`];
        }, "O'quvchi topilmadi");
        // Amallar: StudentRoster qatori (dialoglar body'da) — yo'q bo'lsa profil
        el.querySelectorAll('[data-stu-act]').forEach(b => b.onclick = e => { e.stopPropagation(); const id = b.dataset.stuAct; const rb = document.querySelector(`#studentRosterRoot [data-roster-action][data-id="${CSS.escape(id)}"]`); if (rb) rb.click(); else location.assign(`/students/${encodeURIComponent(id)}`); });
        el.querySelectorAll('[data-stu]').forEach(tr => { tr.style.cursor = 'pointer'; tr.onclick = () => location.assign(`/students/${encodeURIComponent(tr.dataset.stu)}`); });
        // Filtrlar (API bilan bir xil kalitlar)
        const o = opts || {};
        const mk = (text, key, list) => { const b = byText(el, 'button', text); if (b) dropdown(b, text.split(':')[0], list, STU.q[key] || '', v => { if (v) STU.q[key] = v; else delete STU.q[key]; STU.page = 1; students(); }); };
        mk('Tarif: 2+6', 'courseId', (o.courses || []).map(c => [c.id, `Tarif: ${c.name || c.title || c.id}`]));
        mk('Guruh', 'groupId', (o.groups || []).map(g => [g.id, g.name || g.id]));
        mk('Ustoz', 'teacherId', (o.teachers || []).map(t => [t.id, t.name || t.id]));
        mk('Balans', 'balanceState', [['debt', 'Qarzdorlar'], ['zero', "Qarzi yo'qlar"], ['credit', 'Avansdagilar'], ['unknown', 'Aniqlanmagan']]);
        const tb = byText(el, 'button', 'Tarif: 2+6'); if (tb && !STU.q.courseId) tb.firstChild.nodeValue = 'Tarif';
        ['Kitob: berilmagan', "Ilova: o'rnatmagan"].forEach(t => { const b = byText(el, 'button', t); if (b) b.onclick = () => { b.dataset.on = b.dataset.on ? '' : '1'; b.style.outline = b.dataset.on ? '2px solid #27519F' : ''; }; });
        onBtn(el, "O'quvchi qo'shish", () => { const c = document.querySelector('#studentRosterRoot [data-roster-create]'); if (c) c.click(); else document.getElementById('addStudentBtn')?.click(); });
        onBtn(el, 'Excel', () => csv(`oquvchilar-${STU.lc}.csv`, ["O'quvchi", 'Telefon', 'Guruh', 'Ustoz', 'Menejer', 'Balans'], data.map(s => [s.name, s.phone, s.groups?.[0]?.name, s.groups?.[0]?.teacherName, s.managerName, s.balance?.amount])));
        // Sahifalash
        const from = pg.totalItems ? (pg.page - 1) * pg.pageSize + 1 : 0; const to = Math.min(pg.totalItems, pg.page * pg.pageSize);
        const info = [...el.querySelectorAll('span,div')].find(x => x.children.length === 0 && /\/\s*\d+ · zich/.test(x.textContent));
        if (info) info.textContent = `${from}–${to} / ${pg.totalItems} · zich ko'rinish`;
        const pb = [...el.querySelectorAll('button')].filter(b => /^(‹|›|\d+|…)$/.test(b.textContent.trim()));
        if (pb.length) {
            const nav = pb[0].parentElement; const st = pb[1]?.getAttribute('style') || pb[0].getAttribute('style'); const stOn = pb.find(b => /#16233B/.test(b.getAttribute('style') || ''))?.getAttribute('style') || st;
            const pages = Array.from({ length: Math.max(1, pg.totalPages) }, (_, i) => i + 1).filter(p => p <= 3 || p === pg.totalPages || Math.abs(p - pg.page) <= 1);
            let html = `<button type="button" data-pg="${pg.page - 1}" aria-label="Oldingi" style="${pb[0].getAttribute('style')}">‹</button>`; let last = 0;
            pages.forEach(p => { if (p - last > 1) html += `<button type="button" disabled style="${st}">…</button>`; html += `<button type="button" data-pg="${p}" style="${p === pg.page ? stOn : st}">${p}</button>`; last = p; });
            html += `<button type="button" data-pg="${pg.page + 1}" aria-label="Keyingi" style="${pb[pb.length - 1].getAttribute('style')}">›</button>`;
            pb.forEach(b => b.remove()); nav.insertAdjacentHTML('beforeend', html);
            nav.querySelectorAll('[data-pg]').forEach(b => b.onclick = () => { const p = Number(b.dataset.pg); if (p < 1 || p > pg.totalPages || p === pg.page) return; STU.page = p; students(); });
        }
    }

    // ── D-M1: Marketing · Target ─────────────────────────────────────────────
    async function target() {
        const el = mount('tab-marketing', 'M1'); if (!el) return;
        tabs(el, { 'SMS va Telegram xabarlar': () => old('marketing', { marketingSection: 'sms' }) });
        const mon = curMonth(); const mName = MONTHS[Number(mon.slice(5)) - 1];
        const per = [...el.querySelectorAll('button')].find(b => /^Oy:/.test(b.textContent.trim())); if (per) per.firstChild.nodeValue = `Oy: ${mName}`;
        const planAll = (() => { try { return window.getItem(window.STORAGE_KEYS.targetMonitoringPlan, {}) || {}; } catch { return {}; } })();
        const spendAll = (() => { try { return window.getItem(window.STORAGE_KEYS.targetDailyAdSpend, {}) || {}; } catch { return {}; } })();
        const pick = o => { const flat = []; const walk = (x, k) => { if (x && typeof x === 'object' && !Array.isArray(x)) Object.entries(x).forEach(([kk, v]) => walk(v, kk)); else if (k && String(k).startsWith(mon)) flat.push(x); }; walk(o, ''); return flat; };
        const plan = Object.values(planAll).map(v => v?.[mon] || (typeof v === 'object' && v?.month === mon ? v : null)).find(Boolean) || planAll[mon] || null;
        const spend = pick(spendAll).reduce((a, v) => a + (Number(v?.amount ?? v) || 0), 0);
        let leads = []; try { leads = Object.values(window.getLeadBuckets?.() || {}).flat().filter(l => !l.deletedAt && l.leadType !== 'organic' && String(l.createdAt || l.date || '').startsWith(mon)); } catch { /* yo'q */ }
        const good = leads.filter(l => !/notogri|noto'g'ri|spam|sifatsiz|bekor/.test(String(l.status || l.stage || '').toLowerCase())).length;
        const usd = v => v ? `$${Math.round(v * 100) / 100}` : '—'; const n = v => v ? String(v) : '—';
        const pl = k => plan ? Number(plan[k]) || 0 : 0;
        fill(el, [usd(spend), usd(pl('budget')), n(leads.length), n(pl('leads')), spend && leads.length ? usd(spend / leads.length) : '—', usd(pl('cpl')), n(good), n(pl('qualified')), spend && good ? usd(spend / good) : '—', usd(pl('cpql')), leads.length ? `${Math.round(good / leads.length * 100)}%` : '—', pl('conv') ? `${pl('conv')}%` : '—']);
        // Progress chiziqlari: fakt / reja
        const facts = [spend, leads.length, 0, good, 0, 0]; const plans = [pl('budget'), pl('leads'), 0, pl('qualified'), 0, 0];
        el.querySelectorAll('.g > div:last-child > div').forEach((bar, i) => { bar.style.width = plans[i] ? `${Math.min(100, Math.round(facts[i] / plans[i] * 100))}%` : '0%'; });
        onBtn(el, 'Kunlik sarf kiritish', () => old('marketing', { marketingSection: 'target' }));
        onBtn(el, 'Reja kiritish', () => old('marketing', { marketingSection: 'target' }));
    }

    // ── D-L1: Mobil ilova (Student App) ──────────────────────────────────────
    async function studentApp() {
        const el = mount('tab-student-app', 'L1'); if (!el) return;
        tabs(el, { 'Kontent': () => old('student-app'), 'Bildirishnomalar': () => old('student-app') });
        const prev = byText(el, 'a,button', 'Ilovani ko\'rish'); if (prev) prev.onclick = e => { e.preventDefault(); old('student-app'); };
        const st = gi('students').filter(s => !s.archived && !s.isStaffDemo);
        const linked = st.filter(s => s.appLinked || s.appLastSeen || s.studentAppLogin);
        const week = Date.now() - 7 * 864e5;
        const active = st.filter(s => s.appLastSeen && new Date(s.appLastSeen).getTime() > week);
        const done = st.reduce((a, s) => a + (Number(s.lessonsDone ?? s.appProgress?.done) || 0), 0);
        const coins = st.reduce((a, s) => a + (Number(s.coins) || 0), 0);
        kpis(el, [[`${linked.length}/${st.length}`], [String(active.length)], [done ? String(done) : '—'], [coins ? fmt(coins) : '—']]);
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
    const AN = { p: 'Oy' };
    function analytics() {
        const el = mount('tab-analitika', 'N1'); if (!el) return;
        tabs(el, { "Ta'lim": () => old('analitika', { analitikaSection: 'akademik' }), 'Moliya': () => old('analitika', { analitikaSection: 'moliyaviy' }), 'Xodimlar': () => old('analitika', { analitikaSection: 'xodimlar' }) });
        const seg = el.querySelectorAll('[role=tablist]')[1];
        seg?.querySelectorAll('[role=tab]').forEach(a => { setTab(a, a.textContent.trim() === AN.p); a.onclick = e => { e.preventDefault(); AN.p = a.textContent.trim(); analytics(); }; });
        const days = AN.p === 'Hafta' ? 7 : AN.p === 'Chorak' ? 92 : 31; const since = Date.now() - days * 864e5;
        let leads = []; try { leads = Object.values(window.getLeadBuckets?.() || {}).flat().filter(l => !l.deletedAt && new Date(l.createdAt || l.date || 0).getTime() >= since); } catch { /* yo'q */ }
        const won = leads.filter(l => /muvaffaqiyatli-sotuv|sotildi|won|tolov|o'quvchi/.test(String(l.status || l.stage || '').toLowerCase()) && !/muvaffaqiyatsiz/.test(String(l.status)));
        const sumWon = (() => { const pays = gi('payments'); const ids = new Set(won.map(l => l.studentId).filter(Boolean)); return pays.filter(p => ids.has(p.studentId)).reduce((a, p) => a + (Number(p.amount ?? p.paid) || 0), 0); })();
        const speed = leads.map(l => l.firstContactAt && l.createdAt ? (new Date(l.firstContactAt) - new Date(l.createdAt)) / 60000 : null).filter(v => v != null && v >= 0);
        kpis(el, [[leads.length ? String(leads.length) : '—'], [leads.length ? `${Math.round(won.length / leads.length * 100)}%` : '—'], [som(sumWon)], [speed.length ? `${Math.round(speed.reduce((a, b) => a + b, 0) / speed.length)} daq` : '—']]);
        const secs = el.querySelectorAll('section');
        const bars = (sec, pairs) => { if (!sec) return; const body = [...sec.children].slice(1); body.forEach(b => b.remove()); const mx = Math.max(1, ...pairs.map(p => p[1])); sec.insertAdjacentHTML('beforeend', pairs.length ? pairs.map(([l, v, sub]) => `<div style="display: grid; grid-template-columns: 150px 1fr 70px; gap: 10px; align-items: center; padding: 7px 0; font-size: 13px"><span>${esc(l)}</span><div style="height: 10px; border-radius: 5px; background: rgba(22,35,59,0.06)"><div style="height: 10px; border-radius: 5px; width: ${Math.round(v / mx * 100)}%; background: #27519F"></div></div><b style="text-align: right">${esc(sub)}</b></div>`).join('') : '<div style="font-size: 13.5px; color: #4A5873">—</div>'); };
        const by = {}; leads.forEach(l => { const k = l.source || (l.leadType === 'organic' ? 'Organik' : 'Target'); (by[k] = by[k] || [0, 0])[0]++; if (won.includes(l)) by[k][1]++; });
        bars(secs[0], Object.entries(by).sort((a, b) => b[1][0] - a[1][0]).slice(0, 6).map(([k, [n, w]]) => [k, w / n * 100, `${Math.round(w / n * 100)}%`]));
        const rej = {}; leads.filter(l => /muvaffaqiyatsiz|bekor|rad/.test(String(l.status || l.stage))).forEach(l => { const k = l.lostReason || l.rejectReason || l.twoSixStatus || 'Sabab koʻrsatilmagan'; rej[k] = (rej[k] || 0) + 1; });
        bars(secs[1], Object.entries(rej).sort((a, b) => b[1] - a[1]).slice(0, 6).map(([k, v]) => [k, v, String(v)]));
        dropdown(byText(el, 'button', "Yo'nalish"), "Yo'nalish", [['english', 'Ingliz tili'], ['pmt', 'PMT']], '', () => analytics());
    }

    // ── D-Z1: Sozlamalar ─────────────────────────────────────────────────────
    async function settings() {
        const el = mount('tab-settings', 'Z1'); if (!el) return;
        const go = { 'Telegram bot': () => old('settings', { settingsSection: 'bot' }), 'Botga majburiy ulanish': () => old('settings', { settingsSection: 'bot' }), 'Majburiy kanal va guruhlar': () => old('settings', { settingsSection: 'bot' }),
            'Kurslar va narxlar': () => window.switchTab('guruhlar'), 'Kitob narxi': () => window.switchTab('books2'), 'Xonalar': () => window.switchTab('v2page', { v2page: 'rooms' }), 'Face ID davomat': () => old('hr', { hrSection: 'davomat' }),
            'Bildirishnomalar': () => old('settings', { settingsSection: 'notifications' }), 'Arxiv': () => old('settings', { settingsSection: 'archive' }) };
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
        'teachers:trial': trials, students, 'marketing:target': target, 'student-app': studentApp, analitika: analytics, settings,
    };
    const ADMIN_ONLY = new Set(['students', 'marketing:target', 'student-app', 'analitika', 'settings', 'teachers:trial']);
    function route(key) {
        if (!isV2() || window.__v2old) return false;
        const f = ROUTES[key]; if (!f) return false;
        if (ADMIN_ONLY.has(key) && roleKey() !== 'admin') return false;
        Promise.resolve(f()).catch(e => { const r = document.querySelector('[id^="v2Root-"]'); if (r) r.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; });
        return true;
    }

    window.V2Screens = { route, old, cash, income, report, attendance, leaves, vacancies, trials, students, target, studentApp, analytics, settings, _fill: fill };
})();
