// Moliya: umumiy (tushum/xarajat/sof foyda), xarajatlar, maoshlar, KPI; Qabulxona kassasi
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, iso, monthKey, monthName, debounce } from '../core.js';
import { pickRow, backhead, card, sect, row, pill, search, empty, avatar, tile, svg, C, T, btn, field, select, kv, chev, iconbtn, bar, soon, STU_G, wirehead } from '../ui.js';

// Moliya — desktop bilan YAGONA manba: /api/v2/finance/summary (services/revenue.js) va /api/v2/expenses (services/expensesV2.js)
const EXP_CATS = [['ijara', 'Ijara'], ['kommunal', 'Kommunal'], ['reklama', 'Reklama'], ['kitob', 'Kitob'], ['ofis', 'Ofis'], ['boshqa', 'Boshqa']];
const expLabel = k => (EXP_CATS.find(c => c[0] === k) || [k, k])[1];
const METHOD_L = { naqd: 'Naqd', karta: 'Karta', online: 'Click / Payme', yonda: 'Yonda (2+6)', subsidy: 'Subsidiya', other: 'Boshqa' };

let pidDefault = '';
// ── Kanvas J-Finance / J2-FinExpenses / J2-Salaries / J-FinKpi bloklari (inline markup kanvasdan) ──
export const FIN_STYLE = '<style>section.fz > div:last-child,section.fz > a:last-child,section.fz > button:last-child{border-bottom:none!important} .scr{gap:12px} .fzc{position:relative;border:0;cursor:pointer;font-family:inherit} .fzc::after{content:"";position:absolute;inset:-6px 0}</style>';
const MONS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const capM = ym => { const n = MONS[Number(String(ym).slice(5, 7)) - 1] || ''; return n ? n[0].toUpperCase() + n.slice(1) : ''; };
// Yorliq tugmasi (kanvas: 8px 12px, 12.5px, radius 12) — bosish maydoni ::after bilan 44px gacha kengaytirilgan
export const finChip = (v, l, on, key) => `<button type="button" class="fzc" data-${key}="${esc(v)}" role="tab" aria-selected="${on}" style="white-space:nowrap;padding:8px 12px;border-radius:12px;font-size:12.5px;font-weight:700;${on ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${esc(l)}</button>`;
export const finChips = (items, on, key) => `<div role="tablist" style="display:flex;gap:6px;flex-wrap:wrap">${items.map(([v, l]) => finChip(v, l, v === on, key)).join('')}</div>`;
export const finTabs = tab => finChips([['sum', 'Umumiy'], ['exp', 'Xarajatlar'], ['sal', 'Maoshlar'], ['kpi', 'KPI']], tab, 't');
export const finHead = sub => wirehead('Moliya', sub, iconbtn('bell', 'Bildirishnomalar', '#/notif'));
const fsec = (title, inner, link = '') => `<section class="g fz" style="border-radius:20px;padding:12px 14px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b class="h" style="font-size:15px">${esc(title)}</b>${link}</div>${inner}</section>`;
const fkv = (k, v, color = '#16233B') => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;box-sizing:content-box;min-height:30px;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${esc(k)}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;color:${color}">${v}</b></div>`;
export const finHero = (label, big, mini) => `<div class="gd rise" style="border-radius:22px;padding:16px 16px 14px;color:#FFFFFF"><span style="font-size:12px;opacity:.85">${esc(label)}</span><div class="h" style="font-size:30px;font-weight:700;margin-top:2px">${big} <span style="font-size:15px;opacity:.8">soʻm</span></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px">${mini.map(([v, l]) => `<div style="padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.10)"><b style="display:block;font-size:14px;white-space:nowrap">${v}</b><span style="font-size:11px;opacity:.85">${esc(l)}</span></div>`).join('')}</div></div>`;
const ftile = (ic, color, tint, title, sub, href) => `<a href="${href}" class="g" style="border-radius:18px;padding:12px;text-decoration:none;color:#16233B"><span style="width:34px;height:34px;border-radius:11px;background:${tint};color:${color};display:flex;align-items:center;justify-content:center">${ic}</span><b style="display:block;margin-top:8px;font-size:14px">${esc(title)}</b><span style="font-size:12px;color:#4A5873">${esc(sub)}</span></a>`;
const CV_ALERT = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l10 18H2z"></path><path d="M12 10v5M12 18h.01"></path></svg>';
const CV_CARD = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="6" width="18" height="14" rx="3"></rect><path d="M3 10h18M16 15h2"></path></svg>';
const CV_OUT = '<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 12H3"></path><path d="M10 7l-5 5 5 5"></path><path d="M14 4h5a1 1 0 011 1v14a1 1 0 01-1 1h-5"></path></svg>';
const CV_PLUS = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"></path></svg>';
const fnote = t => `<div style="font-size:12px;color:#4A5873;line-height:1.45">${t}</div>`;

route('/finance', async ({ q }) => {
  const tab = ['sum', 'exp', 'sal', 'kpi'].includes(q.t) ? q.t : 'sum';
  const mk = /^\d{4}-\d{2}$/.test(q.m || '') ? q.m : monthKey();
  let body = '', sub = { sum: `${monthName()} · umumiy`, exp: 'Xarajatlar', kpi: 'KPI' }[tab] || '';
  if (tab === 'sum') {
    const f = await api('/api/v2/finance/summary?month=' + mk).catch(e => ({ error: e.message }));
    if (f.error) body = empty(f.error);
    else {
      const E = f.expenses || {}, M = f.methods || {};
      // Kirim usullari — kanvasdagi 5 qator doim; «Boshqa» faqat summasi bo'lsa (jami tushumdan hech narsa tushib qolmasin)
      const meth = [['Naqd', M.naqd], ['Karta', M.karta], ['Click / Payme', M.online], ['Yonda (2+6)', M.yonda], ['Subsidiya', M.subsidy], ...(M.other ? [['Boshqa', M.other]] : [])];
      // Xarajatlar — kanvas: Maoshlar, Ijara, Kommunal, Reklama, «Kitob · Ofis · Boshqa» (yig'indisi)
      const exps = [['Maoshlar', E.salary], ['Ijara', E.ijara], ['Kommunal', E.kommunal], ['Reklama', E.reklama], ['Kitob · Ofis · Boshqa', (E.kitob || 0) + (E.ofis || 0) + (E.boshqa || 0)]];
      body = `${finHero(`${capM(f.month)} · tushum`, fmt(f.income), [[f.count, 'toʻlov'], [fmt(E.total || 0), 'xarajat'], [fmt(f.profit), 'sof foyda']])}
        ${fsec('Kirim usullari', meth.map(([k, v]) => fkv(k, fmt(v || 0))).join(''))}
        ${fsec('Xarajatlar', exps.map(([k, v]) => fkv(k, fmt(v || 0), '#B42318')).join(''), '<a href="#/finance?t=exp" style="font-size:12.5px;font-weight:700">Batafsil ›</a>')}
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${ftile(CV_ALERT, '#B42318', 'rgba(180,35,24,.10)', 'Qarzdorlar', 'Oʻquvchilar qarzi', '#/students?b=debt')}${ftile(CV_CARD, '#27519F', 'rgba(39,81,159,.10)', 'Kassa', 'Bugungi toʻlovlar', '#/cash')}</div>
        ${fnote('Desktop «Moliya · umumiy» (D-F0-FinanceHome) bilan bitta manba · bonuslar alohida boʻlim emas — faqat sotuv maoshi ichida.')}
        ${store.cab === 'admin' ? card(row(tile('send', C.brand, T.brand, 34), 'Ota-onaga chek yuborish', 'Telegram / SMS sozlamasi', chev(), '', 'data-rcs'), 'tight') : ''}`;
    }
  } else if (tab === 'exp') {
    const x = await api('/api/v2/expenses?month=' + mk).catch(e => ({ error: e.message }));
    const xi = i => `<div style="display:flex;align-items:center;gap:10px;box-sizing:content-box;min-height:52px;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07)"><span style="width:34px;height:34px;border-radius:11px;background:rgba(180,35,24,.10);color:#B42318;display:flex;align-items:center;justify-content:center;flex-shrink:0">${CV_OUT}</span><span style="flex:1;min-width:0"><b style="display:block;font-size:13.5px">${esc(i.note || expLabel(i.category))}</b><span style="display:block;font-size:11.5px;color:#4A5873;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([dateLabel(i.date), expLabel(i.category), i.source, i.by].filter(Boolean).join(' · '))}</span></span><b style="color:#B42318;white-space:nowrap">−${fmt(i.amount)}</b></div>`;
    const bb = (t, ic, prim, attr) => `<button type="button" ${attr} style="height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;width:100%;${prim ? 'background:#27519F;color:#FFFFFF;border:0;box-shadow:0 8px 20px rgba(39,81,159,0.30)' : 'background:rgba(255,255,255,0.75);color:#16233B;border:1px solid rgba(22,35,59,0.10)'}">${ic}${esc(t)}</button>`;
    body = x.error ? empty(x.error) : `<div class="g" style="border-radius:20px;padding:14px 16px"><div style="font-size:12px;color:#4A5873">${capM(x.month || mk)} · xarajat</div><div class="h" style="font-size:26px;font-weight:700;color:#B42318">${fmt(x.total)} <span style="font-size:14px;color:#4A5873">soʻm</span></div></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${bb('Chiqim', CV_PLUS, true, 'data-addexp')}${bb('Kirim (toʻlov)', CV_CARD, false, 'data-addin')}</div>
      ${x.items.length ? `<section class="g fz" style="border-radius:20px;padding:12px 14px">${x.items.map(xi).join('')}</section>` : empty("Bu oyda xarajat yo'q", 'wallet')}
      ${fnote('Chiqim — kategoriya, summa, sana, manba, izoh. Kirim faqat oʻquvchi toʻlovi orqali (Kassa). Desktop D-F5-Expenses bilan bitta jadval.')}`;
  } else if (tab === 'sal') {
    // Maoshlar — hamma xodim bitta roʻyxatda (desktop D-F3 bilan yagona manba /api/v2/salary)
    const L = await (await import('./hrV2.js')).salaryList(q, '/finance?t=sal', { finance: true });
    return { html: L.html, mount(el) { el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/finance?t=' + b.dataset.t, true)); L.mount(el); } };
  } else if (tab === 'kpi') {
    body = (await import('./finflow.js')).kpiTab(q.kl || 'english');
  }
  const html = `${FIN_STYLE}${finHead(sub)}${finTabs(tab)}${body}`;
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
