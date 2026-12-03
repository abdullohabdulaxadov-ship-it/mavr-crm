// Marketing, SMS, analitika, mobil ilova, Telegram bot sozlamasi, yo'riqnomalar, arxiv,
// akademik, muloqot, qabulxona (tashrif, yordamchi ustoz), "tez orada" sahifalari
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, iso, monthKey, monthName, debounce, cached } from '../core.js';
import { tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, soon, STU_G, IMG } from '../ui.js';
import { allLeads, closedAmount, inMonth, mgrStats, LANGS, saveLead, COLS } from './sales.js';
import { groupsList, staffName, todayWd, endTime, daysLabel } from './teach.js';
import { emps, roleL } from './staff.js';

// ── Marketing (Target monitoringi) ─────────────────────────────────────────
route('/marketing', async ({ q }) => {
  const mk = q.m || monthKey(); const lang = q.l || 'english'; const sp = store.state.targetDailyAdSpend || {}; const month = sp[mk] || {};
  const L = allLeads().filter(l => (l.leadType === 'target' || /target/i.test(l.source || '')) && (l.language || 'english') === lang);
  const mLeads = L.filter(l => String(l.createdAt || '').slice(0, 7) === mk);
  const good = mLeads.filter(l => !['sifatsiz-lidlar', 'notogri-raqam', 'spam'].includes(l.status));
  const spent = Object.values(month).reduce((a, v) => a + (Number(v?.budget) || 0), 0);
  const dayLeads = Object.values(month).reduce((a, v) => a + (Number(v?.leadCount) || 0), 0);
  const lc = dayLeads || mLeads.length;
  const plan = (store.state.targetMonitoringPlan || {})[mk] || {};
  const usd = v => v ? '$' + Number(v).toFixed(Number(v) % 1 ? 2 : 0) : '—', n = v => v ? fmt(v) : '—';
  const M = [['coin', 'Budget (USD)', usd(plan.budget), usd(spent)], ['chat', 'Lid soni', n(plan.lidSoni), n(lc)], ['mega', 'Lid narxi', plan.lidSoni ? usd(plan.budget / plan.lidSoni) : '—', lc ? usd(spent / lc) : '—'],
    ['check', 'Sifatli lid soni', n(plan.kvalLidSoni), n(good.length)], ['target', 'Sifatli lid narxi', plan.kvalLidSoni ? usd(plan.budget / plan.kvalLidSoni) : '—', good.length && spent ? usd(spent / good.length) : '—'],
    ['chart', 'Lid → Sifatli lid %', plan.lidSoni ? Math.round(plan.kvalLidSoni / plan.lidSoni * 100) + '%' : '—', lc ? Math.round(good.length / lc * 100) + '%' : '—']];
  const mOpts = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const k = iso(d).slice(0, 7); const mn = monthName(d.getMonth()); return [k, `${mn[0].toUpperCase() + mn.slice(1)} ${d.getFullYear()}${i ? '' : ' (joriy)'}`]; });
  const days = Object.keys(month).sort().reverse();
  const canEdit = ['admin', 'rop', 'target'].includes(store.cab);
  const ddmm = d => d.slice(8, 10) + '.' + d.slice(5, 7);
  const html = `${tophead('Marketing', 'Target monitoringi', canEdit ? iconbtn('plus', "Qo'shish", '', false, 'data-plus') : '')}
    ${chips([['t', 'Target monitoringi'], ['k', 'Kontent reja'], ['r', 'Raqobatchilar tahlili'], ['s', 'Statistika'], ['sms', 'SMS rassilka']], 't', 'mk')}
    <div style="display:flex;gap:10px;align-items:flex-end"><div style="flex:1;min-width:0">${select('Oy', mOpts, mk, 'id="mo"')}</div><div style="flex:1;min-width:0">${seg([['english', 'Ingliz'], ['russian', 'Rus'], ['pmt', 'PMT']], lang, 'l')}</div></div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${M.map(([ic, t, p, f]) => `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px;display:flex;flex-direction:column;gap:6px">${tile(ic, C.brand, T.brand, 28)}<div style="font-size:12.5px;font-weight:700">${t}</div><div style="display:flex;gap:14px;font-size:11.5px;color:${C.muted}"><span>Plan <b style="color:${C.navy}">${p}</b></span><span>Fakt <b style="color:${C.navy}">${f}</b></span></div></div>`).join('')}</div>
    ${card(`<div class="sect"><h2>Kunlik reklama ma'lumotlari</h2>${canEdit ? `<button type="button" data-add style="border:0;background:none;color:${C.brand};font-size:13px;font-weight:600">+ Kiritish</button>` : ''}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;font-size:11.5px;font-weight:700;color:${C.muted};text-transform:uppercase;padding:0 4px"><span>Sana</span><span>Sarf ($)</span><span>Lidlar</span></div>
      ${(days.length ? days : [iso(), iso(new Date(Date.now() - 864e5))].filter(d => d.startsWith(mk))).map(d => `<div ${canEdit ? `data-day="${d}"` : ''} style="display:grid;grid-template-columns:1fr 1fr 1fr;font-size:14px;padding:10px 4px;border-top:1px solid rgba(22,35,59,.07)"><b>${ddmm(d)}</b><span>${month[d] ? '$' + Number(month[d].budget || 0).toFixed(2) : '—'}</span><span>${month[d] ? month[d].leadCount || 0 : '—'}</span></div>`).join('')}`, '', 'gap:6px')}`;
  return { html, mount(el) { el.querySelector('[data-tplan]') && (el.querySelector('[data-tplan]').onclick = async () => (await import('./extraflow.js')).targetPlan());
    el.querySelector('#mo').onchange = e => go('/marketing?' + new URLSearchParams({ m: e.target.value, l: lang }), true); el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => go('/marketing?' + new URLSearchParams({ m: mk, l: b.dataset.l }), true));
    el.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => go({ t: '/marketing', k: '/soon/kontent', r: '/soon/raqobat', s: '/soon/mstat', sms: '/sms' }[b.dataset.mk]));
    const open = d => { const e = month[d] || {}; sheet(`<h3>Kunlik reklama — ${esc(dateLabel(d))}</h3>${field('Sana', `id="dt" type="date" value="${d}" max="${iso()}"`)}${field('Reklamaga sarflangan ($ USD)', 'id="bd" inputmode="decimal"', e.budget ?? '')}${field('Shu kuni kelgan lidlar soni', 'id="lc" inputmode="numeric"', e.leadCount ?? '')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
      onMount: (s, close) => s.querySelector('[data-ok]').onclick = async () => {
        const dk = s.querySelector('#dt').value; const m2 = dk.slice(0, 7);
        const cur = store.state.targetDailyAdSpend || {}; const next = { ...cur, [m2]: { ...(cur[m2] || {}), [dk]: { budget: Number(s.querySelector('#bd').value) || 0, leadCount: Number(s.querySelector('#lc').value) || 0 } } };
        try { await api('/api/state', { method: 'PATCH', body: { targetDailyAdSpend: next } }); store.state.targetDailyAdSpend = next; close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); }
      } }); };
    el.querySelector('[data-add]') && (el.querySelector('[data-add]').onclick = async () => (await import('./finalflow.js')).targetDaily());
    el.querySelector('[data-plus]') && (el.querySelector('[data-plus]').onclick = () => sheet(`<h3>Qo'shish</h3><button type="button" class="opt" data-pa="d">Kunlik reklama ma'lumoti</button><button type="button" class="opt" data-pa="p">Oylik reja (Plan)</button><button type="button" class="opt" data-pa="m">Ko'rsatkichni qo'lda kiritish</button>`, { onMount: (s2, c) => s2.querySelectorAll('[data-pa]').forEach(x => x.onclick = async () => { c(); x.dataset.pa === 'd' ? (await import('./finalflow.js')).targetDaily() : x.dataset.pa === 'p' ? (await import('./extraflow.js')).targetPlan() : (await import('./extraflow.js')).manualMetric(); }) }));
    el.querySelector('[data-man]') && (el.querySelector('[data-man]').onclick = async () => (await import('./extraflow.js')).manualMetric());
    el.querySelectorAll('[data-day]').forEach(b => b.onclick = async () => (await import('./finalflow.js')).targetDaily(b.dataset.day));
  } };
});

// ── SMS ─────────────────────────────────────────────────────────────────────
route('/sms', async () => {
  const [bal, hist] = await Promise.all([api('/api/sms/balance').catch(e => ({ error: e.message })), api('/api/sms/history').catch(() => ({}))]);
  const h = hist.history || hist.items || hist.messages || [];
  const html = `${tophead('SMS rassilka', 'Eskiz.uz orqali', iconbtn('file', 'Shablonlar', '#/sms/templates'))}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${tile('sms', C.brand, T.brand, 44)}<div style="flex:1"><div style="font-size:13px;color:${C.muted}">Balans</div><div style="font-size:20px;font-weight:800">${bal.error ? '—' : esc(fmt(bal.balance ?? bal.data?.balance ?? 0)) + " so'm"}</div></div></div>${bal.error ? `<div style="font-size:12.5px;color:${C.warn}">${esc(bal.error)}</div>` : ''}`)}
    ${['admin', 'rop', 'target'].includes(store.cab) ? btn('Yangi SMS yuborish', 'send', 'p', 'data-new') : ''}
    ${card(sect('Tarix') + (h.length ? h.slice(0, 40).map(m => row(tile('sms', C.muted, T.grey, 34), m.phone || m.recipient || (m.count ? m.count + ' ta qabul qiluvchi' : 'SMS'), `${String(m.message || m.text || '').slice(0, 60)} · ${dateLabel(m.createdAt || m.date)}`, pill(m.status || 'Yuborildi', m.status === 'failed' ? C.bad : C.ok, m.status === 'failed' ? T.bad : T.ok))).join('') : `<div style="font-size:13px;color:${C.muted}">Hali SMS yuborilmagan</div>`), 'tight')}`;
  return { html, mount(el) {
    el.querySelector('[data-new]') && (el.querySelector('[data-new]').onclick = () => sheet(`<h3>Yangi SMS</h3>${area('Telefon raqamlar (har qatorda bittadan)', 'id="ph" rows="3" placeholder="+998901234567"')}${area('Xabar matni', 'id="tx" rows="4" maxlength="480"')}<div style="font-size:12.5px;color:${C.muted}">Yuborishdan oldin raqam va matnni tekshiring — SMS pullik.</div>${btn('Yuborish', 'send', 'p', 'data-ok')}`, {
      onMount: (s, close) => s.querySelector('[data-ok]').onclick = async () => {
        const recipients = s.querySelector('#ph').value.split(/[\n,;]+/).map(x => x.trim()).filter(Boolean).map(phone => ({ phone }));
        const message = s.querySelector('#tx').value.trim(); if (!recipients.length || !message) return toast("Raqam va matnni kiriting", true);
        try { await api('/api/sms/send', { method: 'POST', body: { recipients, message, audience: 'manual' } }); close(); toast(`${recipients.length} ta SMS yuborildi`); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
      } }));
  } };
});

// ── Analitika ───────────────────────────────────────────────────────────────
route('/analytics', async ({ q }) => {
  const tab = q.t || 'rep';
  const L = allLeads(); const mk = monthKey();
  const ml = L.filter(l => inMonth(l.createdAt)); const sold = L.filter(l => l.status === 'tolov-yopildi' && inMonth(l.paymentClosedSurvey?.closedDate || l.closedDate));
  const months = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setMonth(d.getMonth() - 5 + i); return iso(d).slice(0, 7); });
  const perM = months.map(m => L.filter(l => l.status === 'tolov-yopildi' && inMonth(l.paymentClosedSurvey?.closedDate || l.closedDate, m)).reduce((a, l) => a + closedAmount(l), 0));
  const mx = Math.max(...perM, 1);
  const spark = `<div style="display:flex;align-items:flex-end;gap:8px;height:110px">${perM.map((v, i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px"><div style="width:100%;height:${Math.max(4, v / mx * 90)}px;border-radius:8px;background:${i === 5 ? C.brand : 'rgba(39,81,159,0.30)'};animation:grow .7s ease both;transform-origin:bottom"></div><span style="font-size:10.5px;color:${C.muted}">${['Yan', 'Fev', 'Mar', 'Apr', 'May', 'Iyn', 'Iyl', 'Avg', 'Sen', 'Okt', 'Noy', 'Dek'][Number(months[i].slice(5)) - 1]}</span></div>`).join('')}</div>`;
  const src = {}; ml.forEach(l => { const k = l.leadType === 'target' ? 'Target' : l.leadType === 'promo' ? 'Promo' : 'Organik'; src[k] = (src[k] || 0) + 1; });
  let body = '';
  if (tab === 'rep' || tab === 'sales') {
    body = `${card(sect("Sotuv tushumi · 6 oy") + `<div style="display:flex;align-items:baseline;gap:8px"><span style="font-size:28px;font-weight:800">${fmt(perM[5])}</span><span style="font-size:13px;color:${C.muted}">so'm · ${monthName()}</span></div>` + spark)}
      ${grid([kpi(ml.length, `Lid · ${monthName()}`, C.brand, 'chat'), kpi(ml.length ? (sold.length / ml.length * 100).toFixed(1) + '%' : '0%', 'Lid → to\'lov', C.ok, 'target', T.ok), kpi(sold.length, 'Sotuv', C.vio, 'check', T.vio), kpi(sold.length ? fmt(sold.reduce((a, l) => a + closedAmount(l), 0) / sold.length) : '0', "O'rtacha chek", C.warn, 'coin', T.warn)])}
      ${card(sect('Lid manbalari') + Object.entries(src).map(([n, c]) => `<div style="display:flex;align-items:center;gap:10px;font-size:13px"><span style="width:76px;color:${C.muted};font-weight:600">${n}</span><div style="flex:1">${bar(c / Math.max(1, ml.length) * 100, n === 'Target' ? C.brand : n === 'Promo' ? C.vio : '#0E7490', 10)}</div><b style="width:36px;text-align:right">${Math.round(c / Math.max(1, ml.length) * 100)}%</b></div>`).join('') || `<div style="font-size:13px;color:${C.muted}">Bu oyda lid yo'q</div>`)}
      ${card(sect("Menejerlar · " + monthName()) + mgrStats().map(m => kv(m.name, `${m.deals} · ${fmt(m.sum)}`)).join(''), '', 'gap:8px')}`;
  } else if (tab === 'acad') {
    const g = await groupsList().catch(() => ({ groups: [] }));
    const act = (g.groups || []).filter(x => x.status === 'active');
    body = `${grid([kpi(act.length, 'Faol guruh', C.vio, 'users', T.vio), kpi(act.reduce((a, x) => a + (x.counts?.active ?? 0), 0), "O'quvchi", C.brand, 'grad')])}
      ${card(sect("O'qituvchilar yuklamasi") + Object.entries(act.reduce((a, x) => { const n = staffName(x.teacherId) || '—'; a[n] = (a[n] || 0) + (x.counts?.active ?? 0); return a; }, {})).sort((a, b) => b[1] - a[1]).map(([n, c]) => kv(n, `${c} o'quvchi`)).join(''), '', 'gap:8px')}`;
  } else if (tab === 'staff') {
    const at = await api('/api/attendance/day').catch(() => null);
    const b = at?.board || {};
    body = `${grid([kpi(emps().length, 'Xodimlar', C.brand, 'users'), kpi(`${b.atWork ?? 0}/${b.expected ?? 0}`, 'Bugun ishda', C.ok, 'check', T.ok), kpi(b.late ?? 0, 'Kechikdi', C.warn, 'clock', T.warn), kpi(b.absent ?? 0, 'Kelmadi', C.bad, 'alert', T.bad)])}
      ${card(sect('Rollar') + Object.entries(emps().reduce((a, e) => { const r = roleL(e.role); a[r] = (a[r] || 0) + 1; return a; }, {})).map(([r, n]) => kv(r, n)).join(''), '', 'gap:8px')}`;
  } else if (tab === 'fin') {
    const cf = (store.state.cashFlow || []).filter(x => String(x.date || '').slice(0, 7) === mk);
    const inS = cf.filter(x => x.type === 'kirim').reduce((a, x) => a + Number(x.amount || 0), 0), outS = cf.filter(x => x.type === 'chiqim').reduce((a, x) => a + Number(x.amount || 0), 0);
    body = `${grid([kpi(fmt(inS), 'Kirim', C.ok, 'plus', T.ok), kpi(fmt(outS), 'Chiqim', C.bad, 'logout', T.bad), kpi(fmt(inS - outS), 'Sof', C.brand, 'chart'), kpi(fmt(perM[5]), 'Sotuv tushumi', C.vio, 'coin', T.vio)])}`;
  }
  const html = `${tophead('Analitika', 'Oxirgi 6 oy', ['admin', 'rop'].includes(store.cab) ? iconbtn('plus', "Ko'rsatkich kiritish", '', false, 'data-mm') : '')}${chips([['rep', 'Hisobotlar'], ['sales', 'Sotuv va marketing'], ['acad', 'Akademik'], ['staff', 'Xodimlar'], ['fin', 'Moliyaviy']], tab, 't')}${body}`;
  return { html, mount(el) { el.querySelector('[data-mm]') && (el.querySelector('[data-mm]').onclick = async () => (await import('./extraflow.js')).manualMetric()); el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/analytics?t=' + b.dataset.t, true)); } };
});

// ── Mobil ilova (Student App) boshqaruvi ───────────────────────────────────


// ── Sozlamalar → Telegram bot: kim ulanmagan ───────────────────────────────
route('/settings/bot', async ({ q }) => {
  const r = await api('/api/bot/connection-report');
  const people = r.people || [];
  const f = q.f || 'none';
  const ok = people.filter(p => p.status === 'linked').length;
  const list = people.filter(p => f === 'all' ? true : f === 'none' ? p.status !== 'linked' : p.status === f);
  const ST = { linked: ['ulangan', C.ok, T.ok], none: ['ulanmagan', C.bad, T.bad], blocked: ['bloklagan', C.bad, T.bad], inactive: ['nofaol', C.warn, T.warn], chats: ["chatga a'zo emas", C.warn, T.warn] };
  const html = `${backhead('Botga ulanish')}
    ${grid([kpi(`${ok} / ${people.length}`, 'ULANGAN', C.ok), kpi(people.length - ok, 'ULANMAGAN', C.bad)])}
    ${card(`<div style="font-size:13.5px;line-height:1.5">Ulanmagan xodim CRM yoki ilovaga kirganda qulf oynasi chiqadi: havola yoki QR → Telegram'da Start → ochiladi. Telefon raqam kerak emas.</div>`)}
    ${seg([['none', `Ulanmaganlar (${people.length - ok})`], ['all', `Hammasi (${people.length})`]], f === 'all' ? 'all' : 'none', 'f')}
    ${list.length ? card(list.map(p => { const s = ST[p.status] || ST.none; return row(avatar(p.name, 38), p.name, [roleL(p.role), (p.missing || []).length ? (p.missing || []).map(m => m.title || m).join(', ') : ''].filter(Boolean).join(' · '), pill(s[0], s[1], s[2])); }).join(''), 'tight') : empty('Hamma ulangan 🎉', 'trophy')}
    ${row(tile('send', '#0088CC', 'rgba(0,136,204,0.12)', 36), 'Majburiy kanal va guruhlar', '', chev(), '#/settings/chats')}`;
  return { nobar: true, html, mount(el) { el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('/settings/bot?f=' + b.dataset.f, true)); } };
});
route('/settings/chats', async () => {
  const r = await api('/api/bot/required-chats').catch(e => ({ error: e.message }));
  const chats = r.chats || r.items || [];
  return { nobar: true, html: `${backhead('Majburiy chatlar')}${r.error ? empty(r.error) : card(chats.map(c => row(tile('send', '#0088CC', 'rgba(0,136,204,0.12)', 36), c.title, (c.audienceLabel || [].concat(c.audience || []).join(', ')), pill(c.chatId || c.resolvedId ? 'Bog\'langan' : "Bog'lanmagan", c.chatId || c.resolvedId ? C.ok : C.warn, c.chatId || c.resolvedId ? T.ok : T.warn), c.invite || '')).join(''), 'tight')}` };
});

// ── Yo'riqnomalar ───────────────────────────────────────────────────────────
route('/guides', async () => {
  const g = store.state.guides || [];
  return { nobar: true, html: `${backhead("Yo'riqnomalar")}${g.length ? card(g.map((x, i) => row(tile('file', C.brand, T.brand, 36), x.title || x.name || `Yo'riqnoma ${i + 1}`, x.role || x.category || '', chev(), `#/guides/${i}`)).join(''), 'tight') : empty("Yo'riqnoma qo'shilmagan", 'rocket')}` };
});
route('/guides/:i', async ({ i }) => {
  const x = (store.state.guides || [])[Number(i)]; if (!x) return '/guides';
  const txt = String(x.content || x.text || x.body || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '');
  return { nobar: true, html: `${backhead(x.title || "Yo'riqnoma")}${card(`<div style="font-size:15px;line-height:1.6;white-space:pre-wrap">${esc(txt)}</div>${x.url || x.link ? `<a class="btn s" href="${esc(x.url || x.link)}" target="_blank" rel="noopener">Faylni ochish</a>` : ''}`)}` };
});

// ── Arxiv ───────────────────────────────────────────────────────────────────
route('/archive', async () => {
  const a = store.state.archive || [];
  return { nobar: true, html: `${backhead('Arxiv')}${a.length ? card(a.slice(0, 100).map(x => row(tile('box', C.muted, T.grey, 34), x.name || x.title || 'Yozuv', [x.type || x.kind, dateLabel(x.archivedAt || x.date)].filter(Boolean).join(' · '))).join(''), 'tight') : empty("Arxiv bo'sh")}` };
});

// ── Akademik (rahbariyat ko'rinishi) ───────────────────────────────────────
route('/academic', async () => {
  const g = await groupsList().catch(() => ({ groups: [] }));
  const act = (g.groups || []).filter(x => x.status === 'active');
  const byT = {}; act.forEach(x => { const n = staffName(x.teacherId) || '—'; (byT[n] ||= { groups: 0, stu: 0, id: x.teacherId }); byT[n].groups++; byT[n].stu += x.counts?.active ?? 0; });
  const html = `${backhead('Akademik')}
    ${grid([kpi(act.length, 'Faol guruh', C.vio, 'users', T.vio, '#/groups'), kpi(Object.keys(byT).length, "O'qituvchi", C.brand, 'grad')])}
    ${card(sect("O'qituvchilar") + Object.entries(byT).sort((a, b) => b[1].stu - a[1].stu).map(([n, v]) => row(avatar(n, 38), n, `${v.groups} guruh · ${v.stu} o'quvchi`, chev(), v.id ? `#/acad/teacher/${encodeURIComponent(v.id)}` : '')).join(''), 'tight')}
    ${card(sect("Bo'limlar") + [['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['grid', "Yo'nalish guruhlari", '#/acad/groups', C.brand, T.brand], ['flag', 'PMT guruhlari', '#/acad/pmt', C.warn, T.warn], ['target', 'Sinov darsi', '#/acad/trial', C.ok, T.ok], ['trophy', "O'qituvchilar reytingi", '#/acad/rating', C.warn, T.warn], ['book', 'Darslik', '#/acad/textbook', C.brand, T.brand], ['note', 'Elektron doska', '#/acad/board', C.vio, T.vio], ['check', 'Yordamchi ustoz davomati', '#/asst/attendance', C.ok, T.ok], ['cal', 'Oylik jadval', '#/timetable/month', '#0E7490', 'rgba(14,116,144,0.12)']].map(([ic, t, h, c, b]) => row(tile(ic, c, b, 34), t, '', chev(), h)).join(''), 'tight')}`;
  return { nobar: true, html };
});

// ── Muloqot (o'quvchilar xabarlari) ─────────────────────────────────────────
route('/chat', async () => {
  const sm = store.state.studentMessages || {};
  const threads = Object.entries(sm).map(([sid, arr]) => ({ sid, arr: Array.isArray(arr) ? arr : (arr?.messages || []) })).filter(t => t.arr.length)
    .map(t => ({ ...t, last: t.arr[t.arr.length - 1] })).sort((a, b) => new Date(b.last?.createdAt || b.last?.at || 0) - new Date(a.last?.createdAt || a.last?.at || 0));
  return { nobar: true, html: `${backhead('Muloqot')}${threads.length ? card(threads.slice(0, 60).map(t => row(avatar(t.last?.studentName || t.sid, 42, { bg: STU_G }), t.last?.studentName || t.arr.find(m => m.studentName)?.studentName || "O'quvchi", String(t.last?.text || '').slice(0, 60), `<span style="font-size:12px;color:${C.muted}">${dateLabel(t.last?.createdAt || t.last?.at)}</span>`, `#/chat/${encodeURIComponent(t.sid)}`)).join(''), 'tight') : empty("Hozircha xabar yo'q", 'bell')}` };
});
route('/chat/:sid', async ({ sid }) => {
  const sm = store.state.studentMessages || {}; const raw = sm[sid]; const arr = Array.isArray(raw) ? raw : (raw?.messages || []);
  const name = arr.find(m => m.studentName)?.studentName || "O'quvchi";
  const canReply = ['admin', 'rop'].includes(store.cab);
  const html = `${backhead(name)}<div style="display:flex;flex-direction:column;gap:8px">${arr.slice(-80).map(m => { const mine = m.from === 'admin' || m.sender === 'staff' || m.fromStaff; return `<div style="align-self:${mine ? 'flex-end' : 'flex-start'};max-width:80%;padding:10px 13px;border-radius:18px;${mine ? `background:${C.brand};color:#fff;border-bottom-right-radius:6px` : 'background:rgba(255,255,255,.8);border-bottom-left-radius:6px'};font-size:14.5px;line-height:1.4">${esc(m.text || '')}<div style="font-size:11px;opacity:.7;margin-top:3px;text-align:right">${dateLabel(m.createdAt || m.at)}</div></div>`; }).join('') || empty("Xabar yo'q")}</div>
    ${canReply ? `<div class="g" style="position:sticky;bottom:calc(var(--safe-b) + 10px);display:flex;gap:8px;padding:6px;border-radius:24px"><input class="inp" id="tx" placeholder="Xabar yozing…" style="border:0;background:transparent"><button class="ib" style="background:${C.brand};color:#fff" data-send aria-label="Yuborish">${svg('send', 18)}</button></div>` : ''}`;
  return { nobar: true, html, mount(el) { el.querySelector('[data-send]') && (el.querySelector('[data-send]').onclick = async () => {
    const text = el.querySelector('#tx').value.trim(); if (!text) return;
    const msg = { id: 'm' + Date.now(), text, from: 'admin', fromStaff: true, staffName: store.user.name, createdAt: new Date().toISOString() };
    const next = { ...sm, [sid]: Array.isArray(raw) ? [...raw, msg] : { ...(raw || {}), messages: [...arr, msg] } };
    try { await api('/api/state', { method: 'PATCH', body: { studentMessages: next } }); store.state.studentMessages = next; dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
  }); } };
});

// ── Qabulxona: tashrif (yangi kelgan odamni lid qilib qayd etish) ──────────
route('/walkin', async () => {
  const today = allLeads().filter(l => String(l.createdAt || '').slice(0, 10) === iso() && /tashrif|qabulxona|walk/i.test(l.source || ''));
  const html = `${tophead('Tashrif', "Markazga kelgan yangi odamni qayd eting")}
    ${card(`${field('Ism familiya', 'id="nm"')}${field('Telefon', 'id="ph" inputmode="tel" placeholder="+998"')}${select("Qiziqqan yo'nalish", LANGS, 'english', 'id="lg"')}${area('Izoh', 'id="nt" rows="2" placeholder="Masalan: 9-sinf, ertalabki guruh so\'radi"')}`, '', 'gap:12px')}
    ${btn('Lid sifatida qayd etish', 'plus', 'p', 'data-ok')}
    ${today.length ? card(sect('Bugun qayd etilgan') + today.map(l => row(avatar(l.name, 36, { bg: STU_G }), l.name, l.phone, chev(), `#/lead/${encodeURIComponent(l.id)}`)).join(''), 'tight') : ''}`;
  return { html, mount(el) { el.querySelector('[data-ok]').onclick = async () => {
    const name = el.querySelector('#nm').value.trim(); if (!name) return toast('Ismni kiriting', true);
    const now = new Date().toISOString(); const note = el.querySelector('#nt').value.trim();
    const lead = { id: 'l' + Date.now(), name, phone: el.querySelector('#ph').value.trim(), phone2: '', managerId: '', source: 'Tashrif (qabulxona)', leadType: 'organic', status: 'yangi-lidlar',
      comments: note ? [{ id: 'c' + Date.now(), text: note, author: store.user.name, createdAt: now }] : [], attachments: [], managerPhoto: null, createdAt: now, slaStageEnteredAt: now, date: new Date().toLocaleDateString('uz-UZ') };
    try { await saveLead(el.querySelector('#lg').value, lead); toast('Qayd etildi — sotuv bo\'limiga yuborildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
  }; } };
});

// ── Qabulxona: yordamchi ustozga yozish ─────────────────────────────────────
route('/rec/asst', async () => {
  // + J-AsstAttendanceMonth havolasi pastda
  const [fr, bk] = await Promise.all([api('/api/assistant-sessions/free').catch(e => ({ error: e.message })), api('/api/assistant-sessions/bookings').catch(() => ({}))]);
  const slots = fr.slots || [];
  const today = (bk.bookings || []).filter(b => b.date === iso());
  const html = `${tophead('Yordamchi ustoz', "Bo'sh vaqtga o'quvchini yozing", iconbtn('check', 'Oylik davomat', '', false, 'data-aatt'))}
    ${card(sect('Bugungi mashg\'ulotlar') + (today.map(b => row(avatar(b.studentName, 36, { bg: STU_G }), b.studentName || "O'quvchi", `${b.time || b.start || ''} · ${b.assistantName || ''}`, pill(b.status === 'done' ? "O'tdi" : 'Kutilmoqda', b.status === 'done' ? C.ok : C.warn, b.status === 'done' ? T.ok : T.warn))).join('') || `<div style="font-size:13px;color:${C.muted}">Bugun yo'q</div>`), 'tight')}
    ${fr.error ? empty(fr.error) : card(sect("Bo'sh vaqtlar") + (slots.slice(0, 40).map(s => row(tile('clock', C.vio, T.vio, 34), `${dateLabel(s.date)} · ${s.start || s.time}`, s.assistantName || '', `<button class="btn p sm" data-slot='${esc(JSON.stringify({ a: s.assistantId, d: s.date, s: s.start || s.time }))}'>Yozish</button>`)).join('') || `<div style="font-size:13px;color:${C.muted}">Bo'sh vaqt yo'q</div>`), 'tight')}`;
  return { html, mount(el) { el.querySelectorAll('[data-slot]').forEach(b => b.onclick = async () => {
    const sl = JSON.parse(b.dataset.slot); const src = slots.find(x => x.assistantId === sl.a && x.date === sl.d && (x.start || x.time) === sl.s) || {};
    (await import('./extraflow.js')).timetableEdit({ assistantId: sl.a, date: sl.d, time: sl.s, assistantName: src.assistantName, label: `${dateLabel(sl.d)} ${sl.s}` });
  }); el.querySelector('[data-aatt]') && (el.querySelector('[data-aatt]').onclick = () => go('/asst/attendance')); } };
});

// ── CRM'da "tez orada" bo'limlar ───────────────────────────────────────────
const SOON = { kontent: 'Kontent reja', raqobat: 'Raqobatchilar', mstat: 'Marketing statistikasi', shartnoma: 'Shartnomalar', academy: 'Academy', tolov: "To'lovlar", reja: 'Moliyaviy reja', xarajat: 'Xarajatlar', kpi: 'KPI' };
route('/soon/:k', async ({ k }) => ({ nobar: true, html: `${backhead(SOON[k] || "Bo'lim")}${soon(SOON[k] || "Bo'lim")}` }));
