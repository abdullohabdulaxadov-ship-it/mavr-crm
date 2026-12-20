// Moliya v3 (2026-12-21, Abdulloh tasdiqlagan kanvas D-M1, D-M3, D-M4, D-M5):
// 4 bo'lim — Umumiy · Tushumlar · Chiqim · Kassa. Tepa qism (bo'limlar, kartochkalar, filtrlar) qotib turadi, faqat ro'yxat aylanadi.
// Manbalar: /api/v2/finance/streams (uch oqim), /finance/ledger (to'lovlar), /finance/summary + /expenses (chiqim), /cash/* (kassa).
(function () {
    'use strict';
    const api = (p, o) => window.apiFetch(p, o);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const fmt = n => Math.round(Number(n) || 0).toLocaleString('ru-RU').replace(/,/g, ' ');
    const mln = n => (Number(n) || 0) >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.', ',')} mln` : fmt(n);
    const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const tkNow = () => new Date(Date.now() + 5 * 3600e3);
    const curMonth = () => tkNow().toISOString().slice(0, 7);
    const shift = (m, k) => { const d = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5) - 1 + k, 1)); return d.toISOString().slice(0, 7); };
    const dLabel = d => `${Number(d.slice(8))}-${MON[Number(d.slice(5, 7)) - 1]}`;
    const toast = (m, t) => window.showMiniToast?.(m, t || 3000);
    const S = { month: '', inc: { lang: '', group: '', method: '', oy: '', mgr: '' } };
    const role = () => window.MAVR_ROLE_MENU?.roleKeyOf?.(window.getCurrentUser?.()) || '';
    const qabul = () => role() === 'qabulxona';

    const FLAG = {
        english: '<svg width="20" height="14" viewBox="0 0 60 42" aria-hidden="true" style="border-radius:3px;box-shadow:0 1px 3px rgba(22,35,59,.25);flex:none"><rect width="60" height="42" fill="#012169"/><path d="M0 0l60 42M60 0L0 42" stroke="#fff" stroke-width="8"/><path d="M0 0l60 42M60 0L0 42" stroke="#C8102E" stroke-width="3"/><path d="M30 0v42M0 21h60" stroke="#fff" stroke-width="12"/><path d="M30 0v42M0 21h60" stroke="#C8102E" stroke-width="7"/></svg>',
        german: '<svg width="20" height="14" viewBox="0 0 5 3" aria-hidden="true" style="border-radius:3px;box-shadow:0 1px 3px rgba(22,35,59,.25);flex:none"><rect width="5" height="1" fill="#000"/><rect y="1" width="5" height="1" fill="#DD0000"/><rect y="2" width="5" height="1" fill="#FFCE00"/></svg>',
        korean: '<svg width="20" height="14" viewBox="0 0 30 20" aria-hidden="true" style="border-radius:3px;box-shadow:0 1px 3px rgba(22,35,59,.25);flex:none"><rect width="30" height="20" fill="#fff"/><circle cx="15" cy="10" r="5" fill="#CD2E3A"/><path d="M10 10a5 5 0 0 0 10 0a2.5 2.5 0 0 0-5 0a2.5 2.5 0 0 1-5 0" fill="#0047A0"/></svg>',
        pmt: '<span aria-hidden="true" style="font-size:15px;line-height:1;flex:none">💼</span>',
    };
    const LANGS = [['english', 'Ingliz tili', "naqd 440 000 · 2+6 660 000"], ['german', 'Nemis tili', "naqd 490 000 · 2+6 660 000"], ['korean', 'Koreys tili', "naqd 490 000 · 2+6 660 000"], ['pmt', 'PMT', '750 000']];
    const L26 = '<span title="2+6" style="display:inline-flex;align-items:center;height:17px;padding:0 5px;border-radius:5px;background:linear-gradient(135deg,#2BB3A3,#27519F);color:#fff;font:800 10px/1 \'Space Grotesk\',Inter,sans-serif;margin-left:6px;vertical-align:1px">2+6</span>';
    const METH = { Bank: ['#1D6F86', '#E1F4F7'], Naqd: ['#15803D', '#E3F5EA'], Karta: ['#6D28D9', '#F1EBFE'] };
    const chip = (t, c, bg) => `<span style="font-size:12px;font-weight:700;padding:3px 8px;border-radius:7px;color:${c};background:${bg};white-space:nowrap">${esc(t)}</span>`;
    const G = 'class="g" style="border-radius:20px;padding:16px 18px;display:flex;flex-direction:column;gap:12px';
    const TH = 'padding:9px 12px;font-size:11px;font-weight:700;color:#8A97AE;letter-spacing:.05em;text-align:left;position:sticky;top:0;background:rgba(248,250,254,.98);z-index:1';
    const TD = 'padding:8px 12px;font-size:13.5px;border-top:1px solid rgba(22,35,59,.06);white-space:nowrap';
    const SCROLL = 'max-height:calc(100vh - 330px);overflow:auto';

    function bar(active) {
        const tabs = (qabul() ? ['Tushumlar', 'Kassa'] : ['Umumiy', 'Tushumlar', 'Chiqim', 'Kassa']);
        const m = S.month || curMonth();
        const opts = [0, -1, -2, -3, -4, -5].map(k => shift(curMonth(), k)).map(x => `<option value="${x}"${x === m ? ' selected' : ''}>${MON[+x.slice(5) - 1][0].toUpperCase() + MON[+x.slice(5) - 1].slice(1)} ${x.slice(0, 4)}</option>`).join('');
        return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><nav class="g" role="tablist" style="display:flex;gap:2px;padding:4px;border-radius:14px">${tabs.map(t => `<a href="#" role="tab" data-mol="${t}" aria-selected="${t === active}" style="height:34px;padding:0 14px;border-radius:11px;display:inline-flex;align-items:center;font-size:13.5px;font-weight:${t === active ? 700 : 500};${t === active ? 'background:#16233B;color:#fff' : 'color:#33415C'}">${t}</a>`).join('')}</nav>
            ${active === 'Kassa' ? '' : `<label class="g" style="height:42px;padding:0 10px;border-radius:13px;display:inline-flex;align-items:center"><select data-molm aria-label="Oy" style="border:0;background:transparent;font:600 13px Inter,system-ui,sans-serif;color:#33415C;cursor:pointer">${opts}</select></label>`}
            <span style="flex:1"></span><a href="#" data-molold style="font-size:12.5px;font-weight:600;color:#4A5873">Maoshlar · Kommunal · Hisobot →</a></div>`;
    }
    function wire(el, active) {
        el.querySelectorAll('[data-mol]').forEach(a => a.onclick = e => { e.preventDefault(); render(a.dataset.mol); });
        const sm = el.querySelector('[data-molm]'); if (sm) sm.onchange = () => { S.month = sm.value; render(active); };
        const old = el.querySelector('[data-molold]');
        if (old) {
            if (qabul()) old.remove();
            else old.onclick = e => {
                e.preventDefault();
                const w = document.createElement('div');
                w.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(22,35,59,.28)';
                w.innerHTML = `<div class="g" style="width:320px;border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:8px;background:rgba(255,255,255,.96)">${[['Maoshlar', 'v2page', { v2page: 'salary' }], ['Kommunal', 'v2page', { v2page: 'kommunal' }], ['2+6 subsidiya', 'twosix', { twosixView: 'subsidy' }], ['Hisobot (foyda va zarar)', 'finance', { financeSection: 'moliyaviy-reja' }]].map(([l], i) => `<button type="button" data-go="${i}" style="height:44px;border-radius:13px;border:1px solid rgba(22,35,59,.12);background:#fff;font:600 14px Inter,system-ui,sans-serif;text-align:left;padding:0 14px;cursor:pointer">${l}</button>`).join('')}</div>`;
                const T = [['v2page', { v2page: 'salary' }], ['v2page', { v2page: 'kommunal' }], ['twosix', { twosixView: 'subsidy' }], ['finance', { financeSection: 'moliyaviy-reja', molOld: true }]];
                w.onclick = ev => { if (ev.target === w) w.remove(); };
                w.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { w.remove(); const [t, c] = T[b.dataset.go]; window.switchTab(t, { ...c }); });
                document.body.appendChild(w);
            };
        }
    }
    function root() { const el = window.V2Ops?.takeRoot?.('tab-finance'); if (el) { window.MavrShell?.setTitle?.('Moliya', ''); el.style.display = 'flex'; el.style.flexDirection = 'column'; el.style.gap = '14px'; } return el; }
    const kpi = (flag, name, amt, sub, right = '') => `<div class="g" style="flex:1;min-width:0;border-radius:16px;padding:10px 14px;display:flex;flex-direction:column;gap:2px"><div style="display:flex;align-items:center;gap:7px;font-size:12px;font-weight:700;color:#4A5873">${flag}${esc(name)}<span style="margin-left:auto;font-size:11px;font-weight:600;color:#8A97AE">${esc(right)}</span></div><b class="h" style="font-size:19px">${esc(amt)}</b><div style="font-size:11.5px;color:#4A5873">${esc(sub)}</div></div>`;
    const loading = (el, a) => { el.innerHTML = bar(a) + '<div class="g" style="border-radius:20px;padding:30px;text-align:center;color:#4A5873">Yuklanmoqda…</div>'; wire(el, a); };
    const failBox = (el, a, e) => { el.innerHTML = bar(a) + `<div class="g" style="border-radius:20px;padding:30px;text-align:center;color:#B42318">${esc(e.message || 'Xato')}</div>`; wire(el, a); };

    // ── Umumiy (D-M1) ──
    async function umumiy(el) {
        const m = S.month || curMonth(); loading(el, 'Umumiy');
        let st, sm;
        try { [st, sm] = await Promise.all([api('/api/v2/finance/streams?month=' + m), api('/api/v2/finance/summary?month=' + m).catch(() => null)]); }
        catch (e) { return failBox(el, 'Umumiy', e); }
        if (!el.isConnected) return;
        const now = curMonth() === m; const d = Number(st.today.slice(8)); const dim = new Date(Date.UTC(+m.slice(0, 4), +m.slice(5), 0)).getUTCDate();
        const dayPct = now ? Math.round(d / dim * 100) : 100;
        const pct = st.plan ? Math.min(100, Math.round(st.total / st.plan * 100)) : 0;
        const profit = sm ? sm.profit : null;
        const pulse = `<section class="gd" style="border-radius:24px;padding:20px 24px;color:#fff;display:flex;flex-direction:column;gap:14px">
            <div style="display:flex;align-items:flex-end;gap:28px;flex-wrap:wrap">
            <div><div style="font-size:12px;font-weight:700;opacity:.7;letter-spacing:.05em">${MON[+m.slice(5) - 1].toUpperCase()} · REJA</div><b class="h" style="font-size:22px">${fmt(st.plan)}</b></div>
            <div><div style="font-size:12px;font-weight:700;opacity:.7;letter-spacing:.05em">TUSHDI${now ? ` · 1–${d}` : ''}</div><b class="h" style="font-size:34px;color:#7EE2A8">${fmt(st.total)}</b></div>
            <div><div style="font-size:12px;font-weight:700;opacity:.7;letter-spacing:.05em">KUTILMOQDA</div><b class="h" style="font-size:22px;color:#FFC27A">${fmt(st.expected)}</b></div>
            <span style="flex:1"></span><div style="text-align:right"><div style="font-size:12px;font-weight:700;opacity:.7;letter-spacing:.05em">SOF FOYDA${now ? ' (hozircha)' : ''}</div><b class="h" style="font-size:22px;color:${profit == null ? '#fff' : profit < 0 ? '#FF9C9C' : '#7EE2A8'}">${profit == null ? '—' : (profit < 0 ? '−' : '') + fmt(Math.abs(profit))}</b><div style="font-size:11.5px;opacity:.7">tushum − maosh − xarajat</div></div></div>
            <div style="position:relative;height:14px;border-radius:7px;background:rgba(255,255,255,.14);overflow:hidden"><div style="position:absolute;left:0;top:0;bottom:0;width:${pct}%;background:linear-gradient(90deg,#3DBE7A,#7EE2A8);border-radius:7px"></div>${now ? `<div style="position:absolute;left:${dayPct}%;top:-3px;bottom:-3px;width:2px;background:#fff;opacity:.8"></div>` : ''}</div>
            <div style="display:flex;justify-content:space-between;font-size:12px;opacity:.8;gap:10px"><span>${pct}% yig'ildi</span>${now ? `<span>│ bugun ${dLabel(st.today)} — oyning ${dayPct}% o'tdi</span>` : ''}<span>tasdiqlanmagan 2+6 o'quvchilar rejaga kirmaydi</span></div></section>`;
        const stream = (title, sub, plan, got, rows, link, color, act) => {
            const p = plan ? Math.min(100, Math.round(got / plan * 100)) : 0;
            return `<section ${G};flex:1;min-width:280px"><div style="display:flex;align-items:center;gap:8px"><span style="width:10px;height:10px;border-radius:5px;background:${color}"></span><b class="h" style="font-size:16px">${title}</b></div><span style="font-size:12px;color:#4A5873;margin-top:-6px">${sub}</span>
                <div style="display:flex;align-items:baseline;gap:8px"><b class="h" style="font-size:24px">${fmt(got)}</b><span style="font-size:12.5px;color:#8A97AE">/ ${fmt(plan)} · ${p}%</span></div>
                <div style="height:8px;border-radius:4px;background:rgba(22,35,59,.08);overflow:hidden"><div style="height:100%;width:${p}%;background:${color}"></div></div>
                ${rows.map(([a, b, c]) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:5px 0;border-top:1px solid rgba(22,35,59,.06)"><span style="color:#33415C">${a}</span><b style="color:${c};white-space:nowrap">${b}</b></div>`).join('')}
                <a href="#" data-act="${act}" style="font-size:13px;font-weight:700;margin-top:2px">${link} →</a></section>`;
        };
        const n = st.naqd, y = st.yonda, s = st.subsidy;
        const streams = `<div style="display:flex;gap:14px;flex-wrap:wrap">
            ${stream("Naqd to'lovchilar", 'kelishilgan narx bo\'yicha · Naqd + Karta', n.plan, n.paid, [["To'lagan", `${n.paidCount} ta`, '#15803D'], ['Qarzdor (Qarzdorlar oynasi)', `${n.debtors} ta · ${fmt(n.debt)}`, '#C24141'], ["Faol naqd o'quvchilar", `${n.students} ta`, '#4A5873']], 'Qarzdorlar', '#27519F', 'debtors')}
            ${stream('2+6 · 1–2-oy (Yonda)', "o'quvchi o'zi to'laydi · Bank orqali keladi", y.plan, y.paid, [["To'lagan", `${y.paidCount} ta`, '#15803D'], ["Tasdiqlangan, to'lamagan", `${y.awaitingCount} ta · ${fmt(y.awaiting)}`, '#C2410C'], ['Tasdiq kutilmoqda (rejaga kirmaydi)', `${y.pendingConfirm} ta`, '#8A97AE']], "To'lovlar", '#2BB3A3', 'yonda')}
            ${stream('2+6 · subsidiya (3–8-oy)', "davlat to'laydi · faqat Face ID'dan o'tgan darsga", s.plan, s.earned, [['Har dars narxi', s.perLessonNote, '#33415C'], ['Face ID tasdiqlangan darslar', `${s.faceLessons} dars · ${fmt(s.earned)}`, '#15803D'], ["Kelmagan / Face ID yo'q", `${s.missed} dars · −${fmt(s.missedSum)}`, '#C24141'], ['Hisobga tushgan (Bank)', fmt(s.paid), '#1D6F86']], '2+6 subsidiya', '#7C3AED', 'subsidy')}</div>`;
        const BL = st.byLang || {};
        const langs = `<section ${G}"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:16px">Yo'nalishlar bo'yicha</b><span style="font-size:12.5px;color:#4A5873;font-weight:600">bosilsa — o'sha kurs tushumlari</span></div>
            ${LANGS.map(([k, name, tarif]) => { const L = BL[k] || { total: 0, naqd: 0, karta: 0, yonda: 0, subsidy: 0 }; return `<a href="#" data-lang="${k}" style="display:grid;grid-template-columns:240px 1fr 140px;align-items:center;gap:14px;padding:10px 4px;border-top:1px solid rgba(22,35,59,.07);color:inherit">
                <div style="display:flex;align-items:center;gap:8px">${FLAG[k]}<div><b style="font-size:14px">${name}</b><div style="font-size:11.5px;color:#8A97AE">${tarif}</div></div></div>
                <div style="font-size:12.5px;color:#4A5873">naqd ${mln(L.naqd)} · karta ${mln(L.karta)} · 2+6 Yonda ${mln(L.yonda)} · subsidiya ${mln(L.subsidy)}</div>
                <div style="text-align:right"><div style="font-size:11px;color:#8A97AE">tushdi</div><b style="color:#15803D">${fmt(L.total)}</b></div></a>`; }).join('')}</section>`;
        el.innerHTML = bar('Umumiy') + pulse + streams + langs;
        wire(el, 'Umumiy');
        el.querySelectorAll('[data-act]').forEach(a => a.onclick = e => { e.preventDefault(); const k = a.dataset.act;
            if (k === 'debtors') window.switchTab('v2page', { v2page: 'debtors' });
            else if (k === 'subsidy') window.switchTab('twosix', { twosixView: 'subsidy' });
            else { S.inc = { lang: '', group: '', method: 'Bank', oy: '', mgr: '' }; render('Tushumlar'); } });
        el.querySelectorAll('[data-lang]').forEach(a => a.onclick = e => { e.preventDefault(); S.inc = { lang: a.dataset.lang, group: '', method: '', oy: '', mgr: '' }; render('Tushumlar'); });
    }

    // ── Tushumlar (D-M3) ──
    async function tushumlar(el) {
        const m = S.month || curMonth(); loading(el, 'Tushumlar');
        let led; try { led = await api('/api/v2/finance/ledger?month=' + m); } catch (e) { return failBox(el, 'Tushumlar', e); }
        if (!el.isConnected) return;
        const all = (led.items || []).slice().sort((a, b) => (a.date + (a.at || '')).localeCompare(b.date + (b.at || '')));
        const F = S.inc;
        const list = all.filter(x => (!F.lang || x.lang === F.lang) && (!F.group || x.group === F.group) && (!F.method || x.method === F.method) && (!F.oy || x.oy === F.oy) && (!F.mgr || x.manager === F.mgr));
        const BM = led.byMethod || {}; const BL = led.byLang || {};
        const LB = k => BL[k] || { total: 0, naqd: 0, karta: 0, yonda: 0, subsidy: 0 };
        const kp = `<div class="gd" style="flex:1.3;min-width:0;border-radius:16px;padding:10px 16px;display:flex;flex-direction:column;gap:2px;color:#fff"><span style="font-size:12px;font-weight:700;opacity:.75">${MON[+m.slice(5) - 1].toUpperCase()} TUSHUMI</span><b class="h" style="font-size:23px">${fmt(led.total)} so'm</b><span style="font-size:11.5px;opacity:.8">Naqd ${fmt(BM.Naqd)} · Karta ${fmt(BM.Karta)} · Bank (2+6) ${fmt(BM.Bank)}</span></div>`
            + LANGS.map(([k, name]) => { const L = LB(k); return kpi(FLAG[k], name, fmt(L.total), `naqd ${mln(L.naqd + L.karta)} · 2+6 ${mln(L.yonda + L.subsidy)}`); }).join('');
        const uniq = k => [...new Set(all.map(x => x[k]).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'uz', { numeric: true }));
        const sel = (key, label, opts) => `<label class="g" style="height:34px;padding:0 8px;border-radius:10px;display:inline-flex;align-items:center;${F[key] ? 'box-shadow:0 0 0 2px #27519F inset' : ''}"><select data-f="${key}" aria-label="${label}" style="border:0;background:transparent;font:600 12.5px Inter,system-ui,sans-serif;color:#33415C;cursor:pointer;max-width:170px"><option value="">${label}: hammasi</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === F[key] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        const filters = sel('lang', 'Kurs', LANGS.map(([k, n]) => [k, n])) + sel('group', 'Guruh', uniq('group').map(v => [v, v])) + sel('method', 'Usul', ['Naqd', 'Karta', 'Bank'].map(v => [v, v]))
            + sel('oy', 'Oy', uniq('oy').map(v => [v, v])) + sel('mgr', 'Sotuv menejeri', uniq('manager').map(v => [v, v]))
            + `<span style="margin-left:auto;font-size:12.5px;color:#4A5873">${list.length} ta to'lov · ${fmt(list.reduce((a, x) => a + x.amount, 0))}</span>`;
        let body = ''; let day = '';
        const daySum = {}; list.forEach(x => { const d = (daySum[x.date] ||= [0, 0]); d[0]++; d[1] += x.amount; });
        for (const x of list) {
            if (x.date !== day) { day = x.date; body += `<tr><td colspan="7" style="padding:7px 12px;font-size:12px;font-weight:700;color:#4A5873;background:rgba(39,81,159,.05);border-top:1px solid rgba(22,35,59,.08)">${dLabel(day)}<span style="float:right;font-weight:600">${daySum[day][0]} ta · ${fmt(daySum[day][1])}</span></td></tr>`; }
            const oyC = x.subsidy ? ['#7C3AED', '#F1EBFE'] : x.twoSix ? ['#1D3E7D', '#E6EDF9'] : ['#4A5873', 'rgba(22,35,59,.06)'];
            const mc = METH[x.method] || ['#33415C', 'rgba(22,35,59,.06)'];
            body += `<tr><td style="${TD}"><b>${esc(x.studentName)}</b>${x.twoSix ? L26 : ''}</td><td style="${TD}">${esc(x.group || '—')}</td><td style="${TD}">${chip(x.oy + (x.subsidy ? ' · subsidiya' : ''), ...oyC)}</td><td style="${TD}">${chip(x.method, ...mc)}</td>
                <td style="${TD};text-align:right;font-weight:700;color:#15803D">+${fmt(x.amount)}</td><td style="${TD}">${x.manager ? esc(x.manager) : '<span style="color:#B0B9C9">—</span>'}</td><td style="${TD};color:#8A97AE;font-size:12px">${esc(x.by || '—')}</td></tr>`;
        }
        if (!list.length) body = `<tr><td colspan="7" style="${TD};text-align:center;color:#4A5873;padding:24px">To'lov yo'q</td></tr>`;
        el.innerHTML = bar('Tushumlar') + `<div style="display:flex;gap:10px;flex-wrap:wrap">${kp}</div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${filters}</div>
            <section class="g" style="border-radius:18px;${SCROLL}"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="${TH}">O'QUVCHI</th><th style="${TH}">GURUH</th><th style="${TH}">OY</th><th style="${TH}">USUL</th><th style="${TH};text-align:right">SUMMA</th><th style="${TH}">SOTUV MENEJERI</th><th style="${TH}">QABUL QILDI</th></tr></thead><tbody>${body}</tbody></table></section>
            <div style="font-size:11.5px;color:#4A5873;display:flex;gap:16px;flex-wrap:wrap"><span>«Oy» — o'quvchining nechanchi oyi uchun to'lov · 2+6 da 1–2-oy Yonda, 3-oydan subsidiya · naqd to'lovchida «Oylik»</span><span style="margin-left:auto">Sotuv menejeri faqat 2+6 ning 1- va 2-oyida yoziladi</span></div>`;
        wire(el, 'Tushumlar');
        el.querySelectorAll('[data-f]').forEach(s => s.onchange = () => { S.inc[s.dataset.f] = s.value; tushumlar(el); });
        const sc = el.querySelector('section.g[style*="max-height"]'); if (sc) sc.scrollTop = sc.scrollHeight;
    }

    // ── Chiqim (D-M4) ──
    const CAT = { ijara: ['Ijara', '#0891B2'], kommunal: ['Kommunal', '#0D9488'], reklama: ['Reklama', '#EA580C'], kitob: ['Kitob chop etish', '#7C3AED'], ofis: ['Ofis va kanselyariya', '#64748B'], boshqa: ['Boshqa', '#94A3B8'] };
    async function chiqim(el) {
        const m = S.month || curMonth(); loading(el, 'Chiqim');
        let sm, ex, sm0;
        try { [sm, ex, sm0] = await Promise.all([api('/api/v2/finance/summary?month=' + m), api('/api/v2/expenses?month=' + m), api('/api/v2/finance/summary?month=' + shift(m, -1)).catch(() => null)]); }
        catch (e) { return failBox(el, 'Chiqim', e); }
        if (!el.isConnected) return;
        const E = sm.expenses || {}; const total = E.total || 0;
        const rows = [['Maoshlar', E.salary || 0, '#27519F', sm.salaryNote || 'oy oxirida hisoblanadi'], ...Object.entries(CAT).map(([k, [n, c]]) => [n, E[k] || 0, c, ''])].filter(r => r[1] > 0 || r[0] === 'Maoshlar');
        const fixed = (E.salary || 0) + (E.ijara || 0) + (E.kommunal || 0); const variable = total - fixed;
        const cash = (ex.items || []).filter(x => !x.auto && /kassa|naqd/i.test(x.source || '')).reduce((a, x) => a + x.amount, 0);
        const prev = sm0?.expenses?.total; const diff = prev ? Math.round((total - prev) / prev * 1000) / 10 : null;
        const top = `<div style="display:flex;gap:12px;flex-wrap:wrap"><div class="gd" style="flex:1.2;min-width:240px;border-radius:18px;padding:14px 18px;color:#fff;display:flex;flex-direction:column;gap:3px"><span style="font-size:12px;font-weight:700;opacity:.75">${MON[+m.slice(5) - 1].toUpperCase()} CHIQIMI</span><b class="h" style="font-size:26px">${fmt(total)} so'm</b><span style="font-size:12px;opacity:.8">${prev ? `o'tgan oy: ${fmt(prev)} · ${diff > 0 ? '+' : ''}${diff}%` : "o'tgan oy ma'lumoti yo'q"}</span></div>
            ${kpi('', 'Doimiy (maosh, ijara, kommunal)', fmt(fixed), 'har oy takrorlanadi')}${kpi('', "O'zgaruvchan", fmt(variable), 'reklama, kitob, ofis, boshqa')}${kpi('', 'Kassadan chiqim', fmt(cash), 'qabulxona smenasidan')}</div>`;
        const cats = rows.map(([n, a, c, s]) => { const p = total ? Math.round(a / total * 100) : 0; return `<div style="display:grid;grid-template-columns:200px 1fr 110px 44px;align-items:center;gap:14px;padding:10px 2px;border-top:1px solid rgba(22,35,59,.07)"><div style="display:flex;align-items:center;gap:8px"><span style="width:10px;height:10px;border-radius:3px;background:${c}"></span><div><b style="font-size:14px">${esc(n)}</b>${s ? `<div style="font-size:11.5px;color:#8A97AE">${esc(s)}</div>` : ''}</div></div><div style="height:8px;border-radius:4px;background:rgba(22,35,59,.07)"><div style="height:100%;width:${p}%;background:${c};border-radius:4px"></div></div><b style="text-align:right">${fmt(a)}</b><span style="text-align:right;font-size:12.5px;color:#4A5873">${p}%</span></div>`; }).join('');
        const items = (ex.items || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
        const rt = items.map(x => { const mm = /bank|o'tkazma/i.test(x.source || '') ? 'Bank' : /karta/i.test(x.source || '') ? 'Karta' : 'Naqd'; return `<tr><td style="${TD};color:#4A5873">${esc(dLabel(x.date))}</td><td style="${TD};white-space:normal"><b>${esc(x.note || CAT[x.category]?.[0] || x.category)}</b>${x.auto ? ' <span style="font-size:11px;color:#8A97AE">· avtomatik</span>' : ''}</td><td style="${TD}">${chip(CAT[x.category]?.[0] || x.category, '#33415C', 'rgba(22,35,59,.06)')}</td><td style="${TD}">${chip(mm, ...METH[mm])}</td><td style="${TD};text-align:right;font-weight:700;color:#C24141">−${fmt(x.amount)}</td><td style="${TD};color:#4A5873">${esc(x.by || '—')}</td></tr>`; }).join('') || `<tr><td colspan="6" style="${TD};text-align:center;color:#4A5873">Chiqim yo'q</td></tr>`;
        el.innerHTML = bar('Chiqim') + top + `<div style="display:flex;gap:14px;flex-wrap:wrap;align-items:flex-start"><section ${G};flex:.85;min-width:420px"><div style="display:flex;justify-content:space-between;align-items:center"><b class="h" style="font-size:16px">Moddalar bo'yicha</b><a href="#" data-sal style="font-size:13px;font-weight:700">Maoshlar tafsiloti →</a></div>${cats}</section>
            <section class="g" style="flex:1.25;min-width:480px;border-radius:20px;padding:14px 4px 4px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;justify-content:space-between;align-items:center;padding:0 14px"><b class="h" style="font-size:16px">Chiqimlar</b><button type="button" data-add style="height:34px;padding:0 14px;border-radius:11px;border:0;background:#16233B;color:#fff;font-weight:700;font-size:13px;cursor:pointer">+ Chiqim</button></div>
            <div style="${SCROLL}"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="${TH}">SANA</th><th style="${TH}">NIMA UCHUN</th><th style="${TH}">MODDA</th><th style="${TH}">USUL</th><th style="${TH};text-align:right">SUMMA</th><th style="${TH}">KIM</th></tr></thead><tbody>${rt}</tbody></table></div></section></div>`;
        wire(el, 'Chiqim');
        el.querySelector('[data-sal]').onclick = e => { e.preventDefault(); window.switchTab('v2page', { v2page: 'salary' }); };
        // «+ Chiqim» — mavjud Xarajatlar formasi (chek rasmi, manba) — eski ekran orqali
        el.querySelector('[data-add]').onclick = () => window.V2Ops?.expenses?.();
    }

    // ── Kassa (D-M5) ──
    const KS = { range: 'bugun' };
    function askMove(title, { note = '', notePh = '', needNote = false, amount = '' } = {}) {
        return new Promise(res => {
            const w = document.createElement('div');
            w.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;background:rgba(22,35,59,.28)';
            const inp = 'display:block;width:100%;box-sizing:border-box;margin-top:6px;height:44px;border-radius:13px;border:1px solid rgba(22,35,59,.14);padding:0 12px;font-size:15px';
            w.innerHTML = `<form class="g" style="width:380px;border-radius:24px;padding:22px;display:flex;flex-direction:column;gap:12px;background:rgba(255,255,255,.96)"><h2 class="h" style="margin:0;font-size:19px">${esc(title)}</h2>
                <label style="font-size:12.5px;font-weight:600;color:#4A5873">Summa (so'm)<input name="a" inputmode="numeric" required value="${esc(amount)}" style="${inp}"></label>
                ${notePh ? `<label style="font-size:12.5px;font-weight:600;color:#4A5873">${esc(note)}<input name="n" ${needNote ? 'required' : ''} placeholder="${esc(notePh)}" style="${inp}"></label>` : ''}
                <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="g" data-x style="height:42px;padding:0 16px;border-radius:13px;font-weight:600">Bekor</button><button style="height:42px;padding:0 18px;border-radius:13px;font-weight:700;background:#16233B;color:#fff;border:0">Saqlash</button></div></form>`;
            const done = v => { w.remove(); res(v); };
            w.querySelector('[data-x]').onclick = () => done(null); w.onclick = e => { if (e.target === w) done(null); };
            w.querySelector('form').onsubmit = e => { e.preventDefault(); const f = e.target; const n = Number(String(f.a.value).replace(/\D/g, '')); if (!Number.isFinite(n)) return; done({ amount: n, note: f.n ? f.n.value.trim() : '' }); };
            document.body.appendChild(w); w.querySelector('input').focus();
        });
    }
    const cashMove = (type, body) => { const me = window.getCurrentUser?.() || {}; return api('/api/v2/cash/moves', { method: 'POST', headers: { 'X-Cash-Actor-Id': me.id || '', 'Idempotency-Key': 'cm' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10) }, body: JSON.stringify({ type, ...body }) }); };
    const hm = v => v ? new Date(new Date(v).getTime() + 5 * 3600e3).toISOString().slice(11, 16) : '';
    async function kassa(el) {
        loading(el, 'Kassa');
        let day, mv, sh;
        try { [day, mv, sh] = await Promise.all([api('/api/v2/cash/day'), api('/api/v2/cash/moves?range=' + KS.range), api('/api/v2/cash/shifts').catch(() => null)]); }
        catch (e) { return failBox(el, 'Kassa', e); }
        if (!el.isConnected) return;
        const closed = !!day.shift, opened = !!day.open;
        const btn = (k, t, st) => `<button type="button" data-k="${k}" style="${st};cursor:pointer;${(k !== 'pay' && k !== 'shift' && (closed || !opened)) ? 'opacity:.5' : ''}" ${(k !== 'pay' && k !== 'shift' && (closed || !opened)) ? 'disabled' : ''}>${t}</button>`;
        const hero = `<section class="gd" style="border-radius:22px;padding:18px 22px;color:#fff;display:flex;align-items:center;gap:26px;flex-wrap:wrap"><div><div style="font-size:12px;font-weight:700;opacity:.7">KASSADA HOZIR (NAQD)</div><b class="h" style="font-size:34px">${fmt(day.drawer)} so'm</b><div style="font-size:12.5px;opacity:.8">${closed ? `Smena yopildi · ${hm(day.shift.closedAt)}` : opened ? `Smena: ${esc(day.open.byName || 'qabulxona')} · ${hm(day.open.at)} dan` : 'Smena ochilmagan'}</div></div><span style="flex:1"></span>
            ${[['Ochilishda', fmt(day.opening), '#fff'], ['Kirim bugun', fmt((day.total || 0) + (day.bookTotal || 0)), '#7EE2A8'], ['Chiqim / inkassatsiya', '−' + fmt(day.outflow), '#FF9C9C']].map(([a, b, c]) => `<div style="text-align:right"><div style="font-size:11.5px;opacity:.7">${a}</div><b class="h" style="font-size:18px;color:${c}">${b}</b></div>`).join('')}
            <div style="display:flex;flex-direction:column;gap:6px">${btn('pay', "+ To'lov qabul qilish", 'height:38px;padding:0 16px;border-radius:12px;border:0;background:#3DBE7A;color:#fff;font-weight:700')}<div style="display:flex;gap:6px">${btn('exp', 'Chiqim', 'height:34px;padding:0 10px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font-weight:600;font-size:12.5px')}${btn('col', 'Inkassatsiya', 'height:34px;padding:0 10px;border-radius:10px;border:1px solid rgba(255,255,255,.3);background:transparent;color:#fff;font-weight:600;font-size:12.5px')}${btn('shift', closed ? 'Smena yopildi' : opened ? 'Smenani yopish' : 'Smenani ochish', 'height:34px;padding:0 10px;border-radius:10px;border:0;background:#fff;color:#16233B;font-weight:700;font-size:12.5px')}</div></div></section>`;
        const seg = ['bugun', 'hafta', 'oy'].map(k => `<a href="#" data-r="${k}" style="height:32px;padding:0 12px;border-radius:10px;display:inline-flex;align-items:center;font-size:13px;font-weight:${KS.range === k ? 700 : 500};${KS.range === k ? 'background:#16233B;color:#fff' : 'color:#33415C'}">${k[0].toUpperCase() + k.slice(1)}</a>`).join('');
        const items = (mv?.items || []).slice().sort((a, b) => String(a.date + (a.at || '')).localeCompare(String(b.date + (b.at || ''))));
        const multi = KS.range !== 'bugun';
        const rows = items.map(x => `<tr><td style="${TD};color:#4A5873">${multi ? esc(dLabel(x.date)) + ' ' : ''}${hm(x.at)}</td><td style="${TD};white-space:normal"><b>${esc(x.what)}</b></td><td style="${TD};color:#4A5873">${esc(x.type || '')}</td><td style="${TD};text-align:right;font-weight:700;color:${x.amount < 0 ? '#C24141' : x.kind === 'open' || x.kind === 'close' ? '#16233B' : '#15803D'}">${x.amount < 0 ? '−' + fmt(-x.amount) : (x.kind === 'payment' || x.kind === 'book' ? '+' : '') + fmt(x.amount)}</td><td style="${TD};color:#4A5873">${esc(x.by || 'Qabulxona')}</td></tr>`).join('') || `<tr><td colspan="5" style="${TD};text-align:center;color:#4A5873;padding:24px">Harakat yo'q</td></tr>`;
        const side = `<section ${G};width:320px;flex:none"><b class="h" style="font-size:16px">Smenalar · ${MON[+curMonth().slice(5) - 1]}</b>
            ${[['Yopilgan smenalar jami', fmt(sh?.closedTotal), '#15803D'], ['Yopilmagan kunlar', sh?.pendingDays ? `${sh.pendingDays} kun · ${fmt(sh.pending)}` : "yo'q", sh?.pendingDays ? '#C24141' : '#15803D'], ['Bugun', sh?.todayClosed ? 'yopildi' : 'ochiq', '#4A5873']].map(([a, b, c]) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13px;padding:6px 0;border-top:1px solid rgba(22,35,59,.06)"><span>${a}</span><b style="color:${c}">${b}</b></div>`).join('')}
            <div style="padding:10px 12px;border-radius:12px;background:#FFF7E6;font-size:12px;color:#6B4E00;line-height:1.45">Kassa — faqat qabulxonadagi naqd va karta to'lovlari, kitob puli, chiqim va inkassatsiya. 2+6 to'lovlari (Bank) bu yerga kirmaydi.</div></section>`;
        el.innerHTML = bar('Kassa') + hero + `<div style="display:flex;gap:8px;align-items:center"><nav class="g" style="display:flex;gap:2px;padding:4px;border-radius:12px">${seg}</nav></div>
            <div style="display:flex;gap:14px;align-items:flex-start"><section class="g" style="flex:1;border-radius:20px;${SCROLL}"><table style="width:100%;border-collapse:collapse"><thead><tr><th style="${TH}">VAQT</th><th style="${TH}">HARAKAT</th><th style="${TH}">TURI</th><th style="${TH};text-align:right">SUMMA</th><th style="${TH}">KIM</th></tr></thead><tbody>${rows}</tbody></table></section>${side}</div>`;
        wire(el, 'Kassa');
        el.querySelectorAll('[data-r]').forEach(a => a.onclick = e => { e.preventDefault(); KS.range = a.dataset.r; kassa(el); });
        const fail = e => toast(e.message || 'Xato', 3500);
        const on = (k, f) => { const b = el.querySelector(`[data-k="${k}"]`); if (b && !b.disabled) b.onclick = f; };
        on('pay', () => window.switchTab('students'));
        on('exp', async () => { const r = await askMove('Chiqim (xarajat)', { note: 'Nima uchun', notePh: 'masalan: kanselyariya', needNote: true }); if (!r) return; try { await cashMove('expense', r); toast('Chiqim yozildi'); kassa(el); } catch (e) { fail(e); } });
        on('col', async () => { const r = await askMove('Inkassatsiya', { amount: String(day.drawer || ''), note: 'Kimga / qayerga', notePh: 'bank' }); if (!r) return; try { await cashMove('collection', r); toast('Inkassatsiya yozildi'); kassa(el); } catch (e) { fail(e); } });
        on('shift', async () => {
            if (closed) return;
            if (!opened) { const r = await askMove("Smenani ochish — boshlang'ich qoldiq", { amount: '0' }); if (!r) return; try { await cashMove('open', { amount: r.amount }); toast('Smena ochildi'); kassa(el); } catch (e) { fail(e); } return; }
            if (!confirm(`Smena yopilsinmi? Kassada: ${fmt(day.drawer)} so'm`)) return;
            try { await api('/api/v2/cash/close', { method: 'POST', body: JSON.stringify({ date: day.date, name: window.getCurrentUser?.()?.name || '' }) }); toast('Smena yopildi'); kassa(el); } catch (e) { fail(e); }
        });
    }

    let cur = 'Umumiy';
    function render(section) {
        if (qabul() && (section === 'Umumiy' || section === 'Chiqim')) section = 'Tushumlar';
        cur = section; const el = root(); if (!el) return false;
        ({ Umumiy: umumiy, Tushumlar: tushumlar, Chiqim: chiqim, Kassa: kassa }[section] || umumiy)(el);
        return true;
    }
    // app.js financeSection → bo'lim
    const MAP = { kpi: 'Umumiy', cashflow: 'Tushumlar', xarajatlar: 'Chiqim', tolovlar: 'Kassa' };
    function route(sec) { const s = MAP[sec || (qabul() ? 'tolovlar' : 'kpi')]; return s ? render(s) : false; }
    window.MolV3 = { render, route, current: () => cur };
})();
