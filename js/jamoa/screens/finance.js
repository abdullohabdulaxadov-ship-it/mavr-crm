// Moliya: umumiy (tushum/xarajat/sof foyda), xarajatlar, maoshlar, KPI; Qabulxona kassasi
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, iso, monthKey, monthName, debounce } from '../core.js';
import { pickRow, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, select, kv, chev, iconbtn, bar, soon, STU_G, wirehead } from '../ui.js';

// Moliya — desktop bilan YAGONA manba: /api/v2/finance/summary (services/revenue.js) va /api/v2/expenses (services/expensesV2.js)
const EXP_CATS = [['ijara', 'Ijara'], ['kommunal', 'Kommunal'], ['reklama', 'Reklama'], ['kitob', 'Kitob'], ['ofis', 'Ofis'], ['boshqa', 'Boshqa']];
const expLabel = k => (EXP_CATS.find(c => c[0] === k) || [k, k])[1];
const METHOD_L = { naqd: 'Naqd', karta: 'Karta', online: 'Click / Payme', yonda: 'Yonda (2+6)', subsidy: 'Subsidiya', other: 'Boshqa' };

let pidDefault = '';
route('/finance', async ({ q }) => {
  const tab = ['sum', 'exp', 'sal', 'kpi'].includes(q.t) ? q.t : 'sum';
  const mk = /^\d{4}-\d{2}$/.test(q.m || '') ? q.m : monthKey();
  let body = '';
  if (tab === 'sum') {
    const f = await api('/api/v2/finance/summary?month=' + mk).catch(e => ({ error: e.message }));
    if (f.error) body = empty(f.error);
    else {
      const E = f.expenses || {};
      const meth = Object.entries(f.methods || {}).filter(([, v]) => v > 0);
      const exps = [['Maoshlar', E.salary], ['Ijara', E.ijara], ['Kommunal', E.kommunal], ['Reklama', E.reklama], ['Kitob', E.kitob], ['Ofis', E.ofis], ['Boshqa', E.boshqa]].filter(([, v]) => v > 0);
      body = `<div class="hero gd rise"><span class="lbl">${esc(monthName())} · tushum</span><div class="big">${fmt(f.income)} <span style="font-size:15px;opacity:.8">so'm</span></div><div class="mini"><div><b>${f.count}</b><span>to'lov</span></div><div><b>${fmt(E.total || 0)}</b><span>xarajat</span></div><div><b>${fmt(f.profit)}</b><span>sof foyda</span></div></div></div>
        ${meth.length ? card(sect('Kirim usullari') + meth.map(([k, v]) => kv(METHOD_L[k] || k, fmt(v) + " so'm")).join(''), '', 'gap:6px') : ''}
        ${exps.length ? card(sect('Xarajatlar', "Batafsil", '#/finance?t=exp') + exps.map(([k, v]) => kv(k, fmt(v) + " so'm", C.bad)).join(''), '', 'gap:6px') : ''}
        ${!f.hasData ? empty("Bu oyda to'lov yoki xarajat yo'q", 'wallet') : ''}
        ${grid([kpi('Qarzdorlar', "O'quvchilar qarzi", C.bad, 'alert', T.bad, '#/students?b=debt'), kpi('Kassa', "Bugungi to'lovlar", C.brand, 'wallet', T.brand, '#/cash')])}
        ${store.cab === 'admin' ? card(row(tile('send', C.brand, T.brand, 34), 'Ota-onaga chek yuborish', 'Telegram / SMS sozlamasi', chev(), '', 'data-rcs'), 'tight') : ''}`;
    }
  } else if (tab === 'exp') {
    const x = await api('/api/v2/expenses?month=' + mk).catch(e => ({ error: e.message }));
    body = x.error ? empty(x.error) : `${kpi(fmt(x.total) + " so'm", `${monthName()} · xarajat`, C.bad, 'logout', T.bad)}
      <div class="grid2">${btn('Chiqim', 'plus', 'p', 'data-addexp')}${btn('Kirim (to\'lov)', 'wallet', 's', 'data-addin')}</div>
      ${x.items.length ? card(x.items.map(i => row(tile('logout', C.bad, T.bad, 34), i.note || expLabel(i.category), [dateLabel(i.date), expLabel(i.category), i.source, i.by].filter(Boolean).join(' · '), `<b style="color:${C.bad};white-space:nowrap">−${fmt(i.amount)}</b>`)).join(''), 'tight') : empty("Bu oyda xarajat yo'q", 'wallet')}`;
  } else if (tab === 'sal') {
    const o = await api('/api/salaries/options').catch(e => ({ error: e.message }));
    const people = [...(o.employees || []), ...(o.managers || [])];
    const pid = q.e || people[0]?.id || ''; pidDefault = pid; const P = people.find(p => p.id === pid) || {};
    const start = q.s || `${monthKey()}-01`, end = q.en || iso();
    const r = pid ? await api(`/api/salaries/employees/${encodeURIComponent(pid)}?start=${start}&end=${end}&kind=${encodeURIComponent(P.kind || 'employee')}`).catch(e => ({ error: e.message })) : null;
    const dd = v => String(v).slice(8, 10) + '.' + String(v).slice(5, 7);
    const stt = { approved: ['Tasdiqlangan', C.brand, T.brand], paid: ["To'langan", C.ok, T.ok] }[r?.status || r?.payroll?.status] || ['Kutilmoqda', C.warn, T.warn];
    const noRate = r && !r.error && !(r.rate || r.settings?.rate || r.settings?.baseSalary || r.baseSalary || (r.lines || []).some(l => /stavka|oklad|base/i.test(l.kind || l.label || '')));
    body = o.error ? empty(o.error) : !people.length ? empty("Maosh sozlangan xodim yo'q", 'wallet') : `
      ${pickRow('Xodim', `${P.name || 'Tanlang'}${P.roleLabel || P.role ? ' · ' + String(P.roleLabel || P.role).replace(/-/g, ' ') : ''}`, 'data-pick')}
      <div class="grid2">${field('Boshlanish', `id="ss" type="date" value="${start}"`)}${field('Tugash', `id="sn" type="date" value="${end}"`)}</div>
      <div class="grid2">${btn('Yangilash', '', 'p sm', 'data-upd')}${store.cab === 'admin' ? btn('Stavka', '', 's sm', `data-rate="${esc(P.kind || 'employee')}"`) : ''}</div>
      ${r?.error ? empty(r.error) : r ? card(`<div style="display:flex;align-items:center;gap:10px">${avatar(P.name, 40, { src: P.avatar || '' })}<div style="flex:1;min-width:0"><b>${esc(P.name || '')}</b><div style="font-size:12.5px;color:${C.muted}">${esc([P.roleLabel || P.role, `${dd(start)} — ${dd(end)}`].filter(Boolean).join(' · '))}</div></div>${pill(stt[0], stt[1], stt[2])}</div>
        ${noRate ? `<div style="font-size:13px;color:${C.warn};background:${T.warn};border-radius:12px;padding:10px 12px">Tasdiqdan oldin tekshiring: bu xodimga stavka hali belgilanmagan.</div>` : ''}
        ${kv('Hisoblangan', fmt(r.total ?? r.net ?? 0) + " so'm", C.ok)}${(r.lines || r.items || r.breakdown || []).map(l => kv(l.label || l.title || l.kind, `${Number(l.amount) < 0 ? '' : '+'}${fmt(l.amount)}`, Number(l.amount) < 0 ? C.bad : '')).join('')}
        ${btn('Batafsil', 'right', 's sm', `onclick="location.hash='#/salary/${encodeURIComponent(P.kind || 'employee')}/${encodeURIComponent(pid)}'"`)}`, '', 'gap:8px') : ''}`;
  } else if (tab === 'kpi') {
    body = (await import('./finflow.js')).kpiTab(q.kl || 'english');
  }
  const html = `${tophead('Moliya', { sum: `${monthName()} · umumiy`, exp: 'Xarajatlar', sal: 'Maoshlar', kpi: 'KPI' }[tab])}${chips([['sum', 'Umumiy'], ['exp', 'Xarajatlar'], ['sal', 'Maoshlar'], ['kpi', 'KPI']], tab, 't')}${body}`;
  return { html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/finance?t=' + b.dataset.t, true));
    el.querySelectorAll('[data-kl]').forEach(b => b.onclick = () => go('/finance?t=kpi&kl=' + b.dataset.kl, true));
    el.querySelector('[data-rcs]') && (el.querySelector('[data-rcs]').onclick = async () => (await import('./finflow.js')).receiptSettings());
    el.querySelector('[data-addexp]') && (el.querySelector('[data-addexp]').onclick = () => expSheet());
    el.querySelector('[data-addin]') && (el.querySelector('[data-addin]').onclick = () => go('/cash?pay=1'));
    const pid0 = q.e || ''; const upd = (e = pid0) => go('/finance?' + new URLSearchParams({ t: 'sal', e, s: el.querySelector('#ss').value, en: el.querySelector('#sn').value }), true);
    el.querySelector('[data-upd]') && (el.querySelector('[data-upd]').onclick = () => upd(el.querySelector('[data-pick]')?.dataset.cur || pid0));
    el.querySelector('[data-pick]') && (el.querySelector('[data-pick]').onclick = async () => { const o = await api('/api/salaries/options').catch(() => ({})); const ps = [...(o.employees || []), ...(o.managers || [])];
      sheet(`<h3>Xodim</h3>${ps.map(p => `<button type="button" class="opt" data-pe="${esc(p.id)}">${esc(p.name)}</button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-pe]').forEach(x => x.onclick = () => { close(); upd(x.dataset.pe); }) }); });
    el.querySelector('[data-rate]') && (el.querySelector('[data-rate]').onclick = () => { const b = el.querySelector('[data-rate]'); go(`/salary/${encodeURIComponent(b.dataset.rate)}/${encodeURIComponent(q.e || pidDefault)}/rate`); });
  } };
});

// Chiqim — /api/v2/expenses (desktop D-F5 bilan bir jadval). Kirim — faqat o'quvchi to'lovi orqali (Kassa).
function expSheet() {
  sheet(`<h3>Chiqim qo'shish</h3>${select('Kategoriya', EXP_CATS, 'boshqa', 'id="ct"')}${field("Summa (so'm)", 'id="am" inputmode="numeric"')}${field('Sana', `id="dt" type="date" value="${iso()}"`)}${select('Manba', [['Kassa (naqd)', 'Kassa (naqd)'], ['Bank', 'Bank'], ['Karta', 'Karta']], 'Kassa (naqd)', 'id="src"')}${field('Izoh', 'id="nt"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
    onMount: (s, close) => {
      s.querySelector('[data-ok]').onclick = async ev => {
        const amount = Number(s.querySelector('#am').value.replace(/\D/g, '')); if (!amount) return toast('Summani kiriting', true);
        ev.currentTarget.disabled = true;
        try { await api('/api/v2/expenses', { method: 'POST', body: { category: s.querySelector('#ct').value, amount, date: s.querySelector('#dt').value, source: s.querySelector('#src').value, note: s.querySelector('#nt').value } }); close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; }
      };
    }
  });
}

route('/salary/:kind/:id', async ({ kind, id }) => {
  const d = new Date(); const start = `${monthKey()}-01`; const end = iso(new Date(d.getFullYear(), d.getMonth() + 1, 0));
  const r = await api(`/api/salaries/employees/${encodeURIComponent(id)}?start=${start}&end=${end}&kind=${encodeURIComponent(kind)}`).catch(e => ({ error: e.message }));
  if (r.error) return { nobar: true, html: backhead('Maosh') + empty(r.error) };
  const lines = r.lines || r.items || r.breakdown || [];
  return { nobar: true, html: `${backhead(r.employee?.name || r.name || 'Maosh', ['admin'].includes(store.cab) ? iconbtn('coin', 'Stavka', `#/salary/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/rate`) : '')}
    <div class="hero gd"><span class="lbl">${esc(monthName())} · hisoblangan</span><div class="big">${fmt(r.total ?? r.net ?? 0)} <span style="font-size:15px;opacity:.8">so'm</span></div></div>
    ${lines.length ? card(sect('Tafsilot') + lines.map(l => kv(l.label || l.title || l.kind, `${Number(l.amount) < 0 ? '' : '+'}${fmt(l.amount)}`, Number(l.amount) < 0 ? C.bad : C.ok)).join(''), '', 'gap:8px') : ''}` };
});

// ── Qabulxona kassasi (J-RecCash): bugungi tushum + to'lov qabul qilish ──────
// J-RecCash: qabulxona kunlik kassasi — bugungi to'lovlar, kitob puli, smenani yopish (/api/v2/cash/day)
async function cashDay(q) {
  const d = await api('/api/v2/cash/day' + (q.d ? '?date=' + encodeURIComponent(q.d) : '')).catch(e => ({ error: e.message }));
  if (d.error) return { html: `${wirehead('Kassa', '—')}${empty(d.error)}` };
  const MN = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const dt = new Date(d.date + 'T00:00:00');
  const kc = (l, v, sub = '') => `<div class="g" style="border-radius:18px;padding:12px"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${esc(l)}</div><div class="h" style="font-size:20px;font-weight:700">${v}</div><div style="font-size:11.5px;color:${C.brand};font-weight:600">${esc(sub)}</div></div>`;
  const wr = (l, sub, v) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${l}${sub ? `<div style="font-size:11.5px;color:#4A5873">${sub}</div>` : ''}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${v}</b></div>`;
  const sec = (t, inner) => `<section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">${esc(t)}</b>${inner}</section>`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Kassa', `${dt.getDate()}-${MN[dt.getMonth()]} · smena ${d.shift ? 'yopilgan' : 'ochiq'}`, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${kc('Bugun', fmt(d.total), d.payments.length ? `${d.payments.length} ta to'lov` : '')}${kc('Kitob puli', fmt(d.bookTotal), d.books.length ? `${d.books.length} ta tasdiqlangan` : '')}</div>
    ${sec("Bugungi to'lovlar", d.payments.map(p => wr(esc(p.studentName), esc([p.method, p.group || '—'].join(' · ')), '+' + fmt(p.amount))).join('') || wr('—', '', ''))}
    ${sec('Kitob puli', (d.books.map(b => wr(esc(`${b.studentName}${b.item ? ' · ' + b.item.replace(' · ', ' ') : ''}`), esc(`${b.manager ? 'menejer' : '—'} · qabul qildim · kassa`), fmt(b.amount)) + wr('', '', b.given ? 'Kitob berildi ✓' : `<button type="button" data-give="${esc(b.orderId || '')}" style="font-weight:700;color:${C.brand}">Kitob berildi ›</button>`)).join('') || wr('—', '', '')))}
    <div style="font-size:12px;color:#33415C;line-height:1.45">Kassa moliyaning «Kassa» tabiga bog'langan.</div>
    ${d.shift ? `<div style="text-align:center;padding:12px;border-radius:14px;background:${T.ok};color:${C.ok};font-weight:700;font-size:13.5px">Smena yopildi · ${esc(String(d.shift.closedAt || '').slice(11, 16))} · ${fmt(d.shift.total + d.shift.book)}</div>` : `<button type="button" data-close style="display:block;width:100%;text-align:center;padding:12px;border-radius:14px;background:${C.brand};color:#fff;font-weight:700;font-size:13.5px">Smenani yopish</button>`}
    <a href="#/cash?pay=1" style="text-align:center;font-size:13px;font-weight:700">To'lov qabul qilish ›</a></div>`;
  return { html, mount(el) { el.querySelectorAll('[data-give]').forEach(g => g.onclick = async () => { g.disabled = true; try { await api(`/api/books/${encodeURIComponent(g.dataset.give)}/give`, { method: 'POST', body: {} }); toast('Kitob berildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); g.disabled = false; } });
    const b = el.querySelector('[data-close]'); if (b) b.onclick = () => sheet(`<h3>Smenani yopish</h3>${kv("Bugungi to'lovlar", fmt(d.total))}${kv('Kitob puli', fmt(d.bookTotal))}${kv('Jami', fmt(d.total + d.bookTotal))}${btn('Yopish', 'check', 'p', 'data-ok')}`, { onMount: (s2, close) => s2.querySelector('[data-ok]').onclick = async ev => { ev.currentTarget.disabled = true; try { await api('/api/v2/cash/close', { method: 'POST', body: { date: d.date } }); close(); toast('Smena yopildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; } } }); } };
}
route('/cash', async ({ q }) => {
  if (!q.pay && !q.s && ['rec', 'manager', 'admin'].includes(store.cab)) return cashDay(q);
  const t = (q.s || '').trim();
  const r = t.length >= 2 ? await api('/api/students?pageSize=20&q=' + encodeURIComponent(t)).catch(e => ({ data: [], error: e.message })) : null;
  const d = new Date(); const MN = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const sec = (t, inner) => `<section class="g" style="border-radius:20px;padding:14px;display:flex;flex-direction:column"><b class="h" style="font-size:15px;margin-bottom:4px">${esc(t)}</b>${inner}</section>`;
  const html = `<div class="sh"><div class="t"><div class="e">${d.getDate()}-${MN[d.getMonth()]} · Kassa</div><h1 class="h">To'lov qabul qilish</h1></div>${['rec', 'manager', 'admin'].includes(store.cab) ? iconbtn('wallet', 'Kunlik kassa', '#/cash') : iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    ${sec("To'lov qabul qilish", search('Ism, telefon yoki ID', t).replace('class="search g"', 'class="search g" style="height:44px;margin:6px 0"') + (r ? (r.error ? `<div style="font-size:13px;color:${C.bad}">${esc(r.error)}</div>` : (r.data || []).length ? r.data.map(s => row(avatar(s.name, 40, { bg: STU_G, src: s.avatarUrl || '' }), s.name, [s.groups?.[0]?.name, s.phone].filter(Boolean).join(' · '), `<button class="btn ok sm" data-pay="${esc(s.id)}">${svg('wallet', 16)}To'lov</button>`)).join('') : `<div style="font-size:13px;color:${C.muted}">O'quvchi topilmadi</div>`) : `<div style="font-size:12px;color:#33415C;line-height:1.45">Qidiruvga kamida 2 ta harf yozing</div>`))}`;
  return { html, mount(el) {
    const i = el.querySelector('[data-search]'); if (t) { i.focus(); i.setSelectionRange(t.length, t.length); }
    i.oninput = debounce(e => go('/cash?pay=1&s=' + encodeURIComponent(e.target.value), true), 400);
    el.querySelectorAll('[data-pay]').forEach(b => b.onclick = () => go('/pay/' + encodeURIComponent(b.dataset.pay)));
  } };
});
