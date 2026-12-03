// HR va xodim: xodimlar, davomat, vakansiya, ruxsatlar, jarimalar, tuzilma, Face ID; profil
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, iso, monthKey, monthName, loadMe, confirmSheet, CAB_NAMES } from '../core.js';
import { statBox, statCard, maskPhone, langLine, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, IMG, logo } from '../ui.js';
import { logout } from '../main.js';

const emps = () => (store.state.hrEmployees || []).filter(e => !e.archived && e.status !== 'archived');
const empName = id => (store.state.hrEmployees || []).find(e => e.id === id)?.name || '—';
const ROLE_L = { rop: 'ROP', 'sotuv-menejeri': 'Sotuv menejeri', oqituvchi: "O'qituvchi", 'ingliz-oqituvchi': "Ingliz tili o'qituvchisi", 'rus-oqituvchi': "Rus tili o'qituvchisi", yordamchi: 'Yordamchi ustoz', 'head-of-teachers': 'Head of teachers', marketolog: 'Marketolog', targetolog: 'Targetolog', boshqaruvchi: 'Boshqaruvchi', administrator: 'Qabulxona administratori', hr: 'HR menejer' };
const roleL = r => ROLE_L[r] || r || 'Xodim';

// ── Xodimlar ────────────────────────────────────────────────────────────────
route('/hr', async ({ q }) => {
  const r = q.r || 'all'; const t = (q.s || '').toLowerCase();
  const all = emps(); const roles = [...new Set(all.map(e => e.role).filter(Boolean))];
  const list = all.filter(e => (r === 'all' || e.role === r) && (!t || (e.name || '').toLowerCase().includes(t)));
  const html = `${tophead("HR bo'limi", `Xodimlar · ${all.length}`, ['admin', 'hr'].includes(store.cab) ? iconbtn('plus', "Xodim qo'shish", '#/hr/emp/new') : '')}
    ${chips([['emp', 'Xodimlar'], ['con', 'Shartnomalar'], ['org', 'Org Struktura'], ['guide', "Yo'riqnomalar"], ['vac', 'Vakansiya'], ['att', 'Davomat'], ['pen', 'Jarimalar'], ['leaves', 'Ruxsatlar'], ['acad', 'Academy']], 'emp', 'sec')}
    ${chips([['all', 'Barchasi'], ...['rop', 'sales', 'teacher', 'assistant'].filter(x => !roles.includes(x)).map(x => [x, roleL(x)]).slice(0, 0), ...roles.sort((a, b) => ['rop', 'sales', 'teacher', 'assistant', 'yordamchi'].indexOf(a) - ['rop', 'sales', 'teacher', 'assistant', 'yordamchi'].indexOf(b)).map(x => [x, roleL(x)])], r, 'r')}
    ${list.length ? list.map(e => `<a class="card g" href="#/hr/emp/${encodeURIComponent(e.id)}" style="gap:6px;color:var(--navy)"><div style="display:flex;align-items:center;gap:12px">${avatar(e.name, 44, { src: e.avatar || e.photo || '' })}<div style="flex:1;min-width:0"><div style="font-weight:700">${esc(e.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(roleL(e.role))}</div></div>${pill(e.status === 'inactive' ? 'NOFAOL' : 'ACTIVE', e.status === 'inactive' ? C.muted : C.ok, e.status === 'inactive' ? T.grey : T.ok)}</div><div style="font-size:12.5px;color:${C.muted}">${maskPhone(e.phone)}</div>${langLine(e) || e.department ? `<div style="font-size:12.5px;color:${C.muted}">${esc(langLine(e) || e.department)}</div>` : ''}</a>`).join('') : empty("Xodim topilmadi")}`;
  return { html, mount(el) {
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => go('/hr?r=' + b.dataset.r, true));
    el.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => go({ emp: '/hr', con: '/soon/shartnoma', org: '/hr/org', guide: '/guides', vac: '/hr/vacancy', att: '/hr/attendance', pen: '/hr/penalties', leaves: '/hr/leaves', acad: '/soon/academy' }[b.dataset.sec]));
  } };
});

route('/hr/emp/:id', async ({ id }) => {
  const e = (store.state.hrEmployees || []).find(x => x.id === id); if (!e) return '/hr';
  const tel = String(e.phone || '').replace(/[^\d+]/g, '');
  const html = `${backhead('Xodim', ['admin', 'hr', 'rop'].includes(store.cab) ? iconbtn('grid', 'Amallar', '', false, 'data-menu') : '')}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${avatar(e.name, 58, { src: e.avatar || e.photo || '' })}<div style="flex:1;min-width:0"><div style="font-size:19px;font-weight:700">${esc(e.name)}</div><div style="font-size:13px;color:${C.muted}">${esc(roleL(e.role))}</div></div>${pill(e.status === 'inactive' ? 'NOFAOL' : 'ACTIVE', e.status === 'inactive' ? C.muted : C.ok, e.status === 'inactive' ? T.grey : T.ok)}</div>
      ${kv('Holat', e.status === 'inactive' ? 'Nofaol' : 'Faol', e.status === 'inactive' ? C.muted : C.ok)}${kv('Email', e.email || '—')}${kv('Telefon', maskPhone(e.phone))}${kv("Bo'lim", e.department || e.dept || '—')}${kv("Yo'nalish", [].concat(e.langs || e.languages || e.subjects || e.lang || []).map(l => ({ english: 'Ingliz', russian: 'Rus', pmt: 'PMT', german: 'Nemis', korean: 'Koreys', math: 'Matematika' })[l] || l).join(' · ') || '—')}${kv('Login', e.login || '—')}${e.hiredAt || e.startDate ? kv('Ishga kirgan', e.hiredAt || e.startDate) : ''}`, '', 'gap:8px')}
    <div class="grid2"><a class="btn s" href="tel:${esc(tel)}">${svg('phone', 18)}Qo'ng'iroq</a><a class="btn s" href="https://t.me/${esc(tel.replace('+', ''))}" target="_blank" rel="noopener">${svg('send', 18)}Telegram</a></div>
    ${['admin', 'hr', 'rop'].includes(store.cab) ? card(sect('Amallar') + row(tile('alert', C.bad, T.bad, 34), 'Jarima qo\'shish', '', chev(), '', `data-pen="${esc(id)}"`) + row(tile('cal', C.brand, T.brand, 34), 'Ruxsat berish', '', chev(), '', `data-lv="${esc(id)}"`) + row(tile('fingerprint', C.vio, T.vio, 34), 'Face ID rasmi', '', chev(), '#/hr/faces'), 'tight') : ''}`;
  return { nobar: true, html, mount(el) {
    el.querySelector('[data-pen]') && (el.querySelector('[data-pen]').onclick = () => penaltySheet(id));
    el.querySelector('[data-menu]') && (el.querySelector('[data-menu]').onclick = async () => (await import('./hrflow.js')).employeeMenu(e));
    el.querySelector('[data-lv]') && (el.querySelector('[data-lv]').onclick = () => leaveSheet(id));
  } };
});

async function penaltySheet(empId) {
  const reasons = ['Kechikish', 'Sababsiz kelmadi', "Dars o'tkazmadi", 'Davomat belgilanmadi', 'Ish tartibini buzdi', 'Mijoz bilan muomala', 'Kunlik hisobotni topshirmadi', 'CRM ma’lumotini noto‘g‘ri yuritdi', 'Lidga kech javob berdi', 'Menejerlarni lidsiz qoldirdi', 'Test/nazorat ishini tekshirmadi'];
  sheet(`<h3>Jarima</h3>${empId ? '' : select('Xodim', emps().map(e => [e.id, e.name]), '', 'id="em"')}${select('Sabab', reasons.map(r => [r, r]), '', 'id="rs"')}${field("Summa (so'm)", 'id="am" inputmode="numeric" placeholder="30000"')}${field('Sana', `id="dt" type="date" value="${iso()}" max="${iso()}"`)}${field('Izoh', 'id="nt"')}${btn('Jarima qo\'yish', 'check', 'd', 'data-ok')}`, {
    onMount: (s, close) => s.querySelector('[data-ok]').onclick = async () => {
      try { await api('/api/penalties', { method: 'POST', body: { employeeId: empId || s.querySelector('#em').value, reason: s.querySelector('#rs').value, amount: Number(s.querySelector('#am').value.replace(/\D/g, '')), date: s.querySelector('#dt').value, note: s.querySelector('#nt').value } }); close(); toast("Jarima qo'yildi"); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (e) { toast(e.message, true); }
    }
  });
}
async function leaveSheet(empId) {
  const kinds = [['tatil', "Ta'til"], ['kasallik', 'Kasallik'], ['shaxsiy', 'Shaxsiy sabab'], ['boshqa', 'Boshqa']];
  sheet(`<h3>Ruxsat</h3>${empId ? '' : select('Xodim', emps().map(e => [e.id, e.name]), '', 'id="em"')}${select('Turi', kinds, 'tatil', 'id="kd"')}<div class="grid2">${field('Dan', `id="fr" type="date" value="${iso()}"`)}${field('Gacha', `id="to" type="date" value="${iso()}"`)}</div>${field('Sabab', 'id="rs"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
    onMount: (s, close) => s.querySelector('[data-ok]').onclick = async () => {
      try { await api('/api/leaves', { method: 'POST', body: { employeeId: empId || s.querySelector('#em').value, kind: s.querySelector('#kd').value, from: s.querySelector('#fr').value, to: s.querySelector('#to').value, reason: s.querySelector('#rs').value } }); close(); toast('Ruxsat berildi'); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (e) { toast(e.message, true); }
    }
  });
}

// ── Xodimlar davomati (Face ID) ─────────────────────────────────────────────
route('/hr/attendance', async ({ q }) => {
  const per = q.p || 'today'; const today = iso(); const yd = iso(new Date(Date.now() - 864e5));
  const d0 = new Date(); const wk = iso(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - ((d0.getDay() + 6) % 7))); const mo = today.slice(0, 8) + '01';
  const [from, to] = per === 'today' ? [today, today] : per === 'yday' ? [yd, yd] : per === 'week' ? [wk, today] : per === 'month' ? [mo, today] : [q.f || today, q.t || today];
  const single = from === to;
  const ST = { onTime: ["O'z vaqtida", C.ok, T.ok], ok: ["O'z vaqtida", C.ok, T.ok], late: ['Kech', C.warn, T.warn], absent: ['Kelmadi', C.bad, T.bad], left: ['Ketdi', C.muted, T.grey], lunch: ['Tushlikda', C.brand, T.brand], dayOff: ['Dam olish', C.muted, T.grey], leave: ['Ruxsatda', C.vio, T.vio], atWork: ['Ishda', C.ok, T.ok] };
  let tiles, rowsHtml, exportRows;
  const emp = id => (store.state.hrEmployees || []).find(e => e.id === id) || {};
  if (single) {
    const d = await api('/api/attendance/day?date=' + from).catch(e => ({ error: e.message }));
    const b = d.board || {}; const rows = d.rows || [];
    tiles = [[`${b.atWork ?? b.arrived ?? 0} / ${b.expected ?? b.total ?? 0}`, 'Bugun ishda / jami', C.brand], [b.onTime ?? 0, "O'z vaqtida", C.ok], [b.late ?? 0, 'Kechikkanlar', C.warn], [b.absent ?? 0, 'Kelmaganlar', C.bad]];
    rowsHtml = rows.map(r => { const k = r.state || r.status; const s = ST[k] || [r.statusLabel || k || '—', C.muted, T.grey]; const lbl = k === 'late' && r.lateMinutes ? `Kech ${r.lateMinutes} daq` : s[0];
      const dept = r.department || r.deptLabel || emp(r.employeeId || r.id).department || roleL(r.role);
      const sub = [dept, (r.firstIn || r.in) ? `keldi ${r.firstIn || r.in}` : "belgi yo'q", (r.firstIn || r.in) ? (r.source === 'manual' || r.manual ? "qo'lda" : 'Face ID') : ''].filter(Boolean).join(' · ');
      return row(avatar(r.name, 40, { src: r.avatar || '' }), r.name, sub, pill(lbl, s[1], s[2])); });
    exportRows = rows.map(r => ({ Xodim: r.name, Holat: (ST[r.state || r.status] || [r.state])[0], Keldi: r.firstIn || r.in || '', Ketdi: r.lastOut || r.out || '', 'Kechikish (daq)': r.lateMinutes || 0 }));
  } else {
    const d = await api(`/api/attendance/range?from=${from}&to=${to}`).catch(e => ({ error: e.message, rows: [], employees: [] }));
    const rs = d.rows || []; const by = {};
    rs.forEach(r => { const x = by[r.employeeId] ||= { id: r.employeeId, n: 0, ok: 0, late: 0, absent: 0, lateMin: 0 }; x.n++; if (r.result === 'late') { x.late++; x.lateMin += r.lateMinutes || 0; } else if (r.result === 'absent') x.absent++; else x.ok++; });
    const nm = id => (d.employees || []).find(e => e.id === id)?.name || emp(id).name || 'Xodim';
    const tot = Object.values(by);
    tiles = [[`${tot.length}`, 'Xodimlar (davr)', C.brand], [rs.filter(r => !['late', 'absent'].includes(r.result)).length, "O'z vaqtida", C.ok], [rs.filter(r => r.result === 'late').length, 'Kechikkanlar', C.warn], [rs.filter(r => r.result === 'absent').length, 'Kelmaganlar', C.bad]];
    rowsHtml = tot.sort((a, b) => b.late + b.absent - a.late - a.absent).map(x => row(avatar(nm(x.id), 40), nm(x.id), `${x.n} kun · ${x.ok} o'z vaqtida${x.lateMin ? ` · ${x.lateMin} daq kech` : ''}`, pill(x.absent ? `${x.absent} kelmadi` : x.late ? `${x.late} kech` : "A'lo", x.absent ? C.bad : x.late ? C.warn : C.ok, x.absent ? T.bad : x.late ? T.warn : T.ok)));
    exportRows = tot.map(x => ({ Xodim: nm(x.id), Kunlar: x.n, "O'z vaqtida": x.ok, Kech: x.late, 'Kechikish (daq)': x.lateMin, Kelmadi: x.absent }));
  }
  const adm = ['admin', 'hr'].includes(store.cab);
  const html = `${tophead('Davomat', 'Face ID · yuz + Mavr binosi lokatsiyasi', adm ? iconbtn('note', 'Sozlamalar', '#/hr/face-settings') : '')}
    ${statCard('', tiles.map(([v, l, c]) => statBox(l, v, c)))}
    ${chips([['today', 'Bugun'], ['yday', 'Kecha'], ['week', 'Hafta'], ['month', 'Oy'], ['range', 'Oraliq']], per, 'ap')}
    ${card(sect(single ? (per === 'yday' ? 'Kechagi belgilar' : per === 'today' ? 'Bugungi belgilar' : dateLabel(from) + ' belgilari') : `${from.split('-').reverse().join('.')} — ${to.split('-').reverse().join('.')}`, 'Excel', '', 'data-xls') + (rowsHtml.join('') || `<div style="font-size:13px;color:${C.muted}">Bu davrda belgi yo'q</div>`), 'tight')}
    ${adm ? `<div class="grid2">${btn("+ Qo'lda belgi", '', 'g', 'data-man style="background:rgba(255,255,255,.85);color:var(--navy)"')}${btn('Xodimlar havolasi', 'send', 'g', 'data-link style="background:rgba(255,255,255,.85);color:var(--navy)"')}</div>` : ''}`;
  return { html, mount(el) {
    el.querySelectorAll('[data-ap]').forEach(b => b.onclick = () => b.dataset.ap === 'range'
      ? sheet(`<h3>Oraliq</h3><div class="grid2">${field('Boshlanish', `id="f" type="date" value="${from}" max="${today}"`)}${field('Tugash', `id="t" type="date" value="${to}" max="${today}"`)}</div>${btn("Ko'rish", 'check', 'p', 'data-ok')}`, { onMount: (s2, c) => s2.querySelector('[data-ok]').onclick = () => { c(); go(`/hr/attendance?p=range&f=${s2.querySelector('#f').value}&t=${s2.querySelector('#t').value}`, true); } })
      : go('/hr/attendance?p=' + b.dataset.ap, true));
    el.querySelector('[data-man]') && (el.querySelector('[data-man]').onclick = async () => (await import('./hrflow.js')).manualMark());
    el.querySelector('[data-link]') && (el.querySelector('[data-link]').onclick = async () => { const u = location.origin + '/davomat'; try { await navigator.clipboard.writeText(u); toast('Havola nusxalandi: ' + u); } catch { toast(u); } });
    el.querySelector('[data-xls]') && (el.querySelector('[data-xls]').onclick = async () => { try { const X = await (await import('./groupflow.js')).loadXlsx(); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.json_to_sheet(exportRows), 'Davomat'); X.writeFile(wb, `davomat_${from}_${to}.xlsx`); } catch (e) { toast(e.message || 'Excel xatosi', true); } });
  } };
});

// ── Vakansiya (kandidatlar voronkasi) ───────────────────────────────────────
route('/hr/vacancy', async ({ q }) => {
  const d = await api('/api/hr/candidates');
  const stages = d.stages || []; const all = d.candidates || [];
  const st = q.st || stages[0]?.id;
  const cnt = id => all.filter(c => (c.stage || c.status) === id).length;
  const list = all.filter(c => (c.stage || c.status) === st);
  const html = `${tophead('Vakansiya', `${all.length} ta nomzod`, iconbtn('filter', 'Filtr', '', false, 'data-vf'))}
    ${chips(stages.map(s => [s.id, `${s.label} · ${cnt(s.id)}`]), st, 'st')}
    ${list.length ? card(list.map(c => row(avatar(c.name, 40), c.name || 'Kandidat', [c.vacancy || c.position, phoneMask(c.phone), dateLabel(c.createdAt)].filter(Boolean).join(' · '), chev(), '', `data-c="${esc(c.id)}"`)).join(''), 'tight') : empty("Bu bosqichda kandidat yo'q", 'rocket')}`;
  return { html, mount(el) { el.querySelector('[data-vf]') && (el.querySelector('[data-vf]').onclick = () => sheet(`<h3>Bosqich</h3>${stages.map(x => `<button type="button" class="opt ${x.id === st ? 'on' : ''}" data-vs="${esc(x.id)}">${esc(x.label)} · ${cnt(x.id)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-vs]').forEach(x => x.onclick = () => { c(); go('/hr/vacancy?st=' + x.dataset.vs, true); }) }));
    el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => go('/hr/vacancy?st=' + b.dataset.st, true));
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => (await import('./hrflow.js')).candidateSheet(all.find(x => String(x.id) === b.dataset.c), stages));
  } };
});

// ── Ruxsatlar ───────────────────────────────────────────────────────────────
route('/hr/leaves', async () => {
  const d = await api('/api/leaves');
  const kinds = Object.fromEntries((d.kinds || []).map(k => [k.key, `${k.emoji || ''} ${k.label}`]));
  const pend = d.pending || []; const req = (d.requests || []).filter(r => r.status !== 'pending');
  const lr = r => row(avatar(r.employeeName || empName(r.employeeId), 40), r.employeeName || empName(r.employeeId), `${kinds[r.kind] || r.kind} · ${r.from}${r.to && r.to !== r.from ? ' → ' + r.to : ''}`, r.status === 'pending' ? `<div style="display:flex;gap:6px"><button class="ib g" style="width:36px;height:36px;color:${C.ok}" data-ap="${esc(r.id)}" aria-label="Tasdiqlash">${svg('check', 16)}</button><button class="ib g" style="width:36px;height:36px;color:${C.bad}" data-rj="${esc(r.id)}" aria-label="Rad etish">${svg('x', 16)}</button></div>` : pill(r.status === 'approved' ? 'Tasdiqlangan' : r.status === 'rejected' ? 'Rad etilgan' : 'Bekor', r.status === 'approved' ? C.ok : C.bad, r.status === 'approved' ? T.ok : T.bad));
  const html = `${backhead('Ruxsatlar', iconbtn('plus', 'Ruxsat berish', '', false, 'data-new'))}
    ${grid([kpi(d.summary?.pending ?? 0, 'Kutilmoqda', C.warn, 'clock', T.warn), kpi(d.summary?.approved ?? 0, 'Tasdiqlangan', C.ok, 'check', T.ok)])}
    ${pend.length ? card(sect("Ko'rib chiqish kerak") + pend.map(lr).join(''), 'tight') : ''}
    ${card(sect('Tarix') + (req.slice(0, 40).map(lr).join('') || `<div style="font-size:13px;color:${C.muted}">Bo'sh</div>`), 'tight')}`;
  return { nobar: true, html, mount(el) {
    el.querySelector('[data-new]').onclick = () => leaveSheet('');
    const act = async (id, a) => { try { await api(`/api/leaves/${encodeURIComponent(id)}/${a}`, { method: 'POST', body: {} }); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } };
    el.querySelectorAll('[data-ap]').forEach(b => b.onclick = async ev => { ev.stopPropagation(); (await import('./hrflow.js')).leaveDecision(pend.find(r => String(r.id) === b.dataset.ap), kinds); });
    el.querySelectorAll('[data-rj]').forEach(b => b.onclick = async ev => { ev.stopPropagation(); (await import('./hrflow.js')).leaveDecision(pend.find(r => String(r.id) === b.dataset.rj), kinds); });
  } };
});

// ── Jarimalar ───────────────────────────────────────────────────────────────
route('/hr/penalties', async () => {
  const d = await api('/api/penalties');
  const list = (d.penalties || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const html = `${backhead('Jarimalar', iconbtn('plus', "Jarima qo'shish", '', false, 'data-new'))}
    <div class="hero gd"><span class="lbl">${esc(monthName())} · jami</span><div class="big">${fmt(d.summary?.total || 0)} <span style="font-size:15px;opacity:.8">so'm</span></div><div class="mini"><div><b>${d.summary?.count || 0}</b><span>jarima</span></div><div><b>${d.summary?.late || 0}</b><span>kechikish</span></div><div><b>${d.summary?.cancelled || 0}</b><span>bekor</span></div></div></div>
    ${list.length ? card(list.map(p => row(avatar(p.employeeName || empName(p.employeeId), 38), p.employeeName || empName(p.employeeId), `${p.reason || 'Jarima'} · ${dateLabel(p.date)}`, `<b style="color:${p.cancelledAt ? C.muted : C.bad};${p.cancelledAt ? 'text-decoration:line-through' : ''}">−${fmt(p.amount)}</b>`)).join(''), 'tight') : empty("Bu oyda jarima yo'q 👏", 'trophy')}`;
  return { nobar: true, html, mount(el) { el.querySelector('[data-new]').onclick = () => penaltySheet(''); } };
});

// ── Org Struktura ───────────────────────────────────────────────────────────
route('/hr/org', async () => {
  const org = store.state.orgChart || [];
  const byRole = {}; emps().forEach(e => (byRole[roleL(e.role)] ||= []).push(e));
  const html = `${backhead('Org Struktura')}
    ${org.length ? org.map(n => card(`<div class="sect"><h2>${esc(n.title || n.name || "Bo'lim")}</h2>${pill(String((n.members || n.children || []).length))}</div>${(n.members || n.children || []).map(m => row(avatar(m.name || empName(m.id || m), 36), m.name || empName(m.id || m), m.title || roleL(m.role))).join('')}`, 'tight')).join('')
      : Object.entries(byRole).map(([r, list]) => card(`<div class="sect"><h2>${esc(r)}</h2>${pill(String(list.length))}</div>${list.map(e => row(avatar(e.name, 36, { src: e.avatar || '' }), e.name, phoneMask(e.phone), chev(), `#/hr/emp/${encodeURIComponent(e.id)}`)).join('')}`, 'tight')).join('') || empty("Tuzilma bo'sh")}`;
  return { nobar: true, html };
});

// ── Face ID rasmlarini tasdiqlash ───────────────────────────────────────────
route('/hr/faces', async () => {
  const d = await api('/api/face-attendance/faces');
  const faces = d.faces || [];
  const pend = faces.filter(f => f.status === 'pending');
  const html = `${backhead('Face ID', `${iconbtn('send', 'Xodimlar uchun havola', '', false, 'data-link')}${iconbtn('grid', 'Sozlamalar', '#/hr/face-settings')}`)}
    <div style="display:flex;align-items:center;gap:12px">${'<img src="' + IMG('facescan') + '" alt="" style="width:80px;height:80px;object-fit:contain">'}<div style="font-size:14px;color:${C.muted};line-height:1.5">Xodim ilovada yuzini ro'yxatdan o'tkazadi — HR tasdiqlagach davomat avtomatik belgilanadi.</div></div>
    ${pend.length ? card(sect('Tasdiqlash kutilmoqda') + pend.map(f => `<div data-fid="${esc(f.id)}" style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07)"><img src="/api/face-attendance/photos/${encodeURIComponent(f.photoId || f.id)}" alt="" style="width:56px;height:56px;border-radius:16px;object-fit:cover;background:#E8EEF8"><div style="flex:1;min-width:0"><div style="font-weight:600">${esc(f.employeeName || empName(f.employeeId))}</div><div style="font-size:12.5px;color:${C.muted}">${dateLabel(f.createdAt)}</div></div><button class="ib g" style="width:36px;height:36px;color:${C.ok}" data-ok="${esc(f.id)}" aria-label="Tasdiqlash">${svg('check', 16)}</button><button class="ib g" style="width:36px;height:36px;color:${C.bad}" data-no="${esc(f.id)}" aria-label="Rad etish">${svg('x', 16)}</button></div>`).join(''), 'tight') : empty("Tasdiqlash kutayotgan rasm yo'q")}
    ${card(sect('Tasdiqlangan') + (faces.filter(f => f.status === 'approved').map(f => row(avatar(f.employeeName || empName(f.employeeId), 36), f.employeeName || empName(f.employeeId), dateLabel(f.reviewedAt || f.createdAt), pill('Faol', C.ok, T.ok))).join('') || `<div style="font-size:13px;color:${C.muted}">Hali yo'q</div>`), 'tight')}`;
  return { nobar: true, html, mount(el) {
    const rv = async (id, decision) => { try { await api(`/api/face-attendance/faces/${encodeURIComponent(id)}/review`, { method: 'POST', body: { decision, status: decision } }); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } };
    el.querySelectorAll('[data-ok]').forEach(b => b.onclick = () => rv(b.dataset.ok, 'approved'));
    el.querySelector('[data-link]').onclick = async () => (await import('./hrflow.js')).faceLink();
    el.querySelectorAll('img[src*="/api/face-attendance/photos"]').forEach(im => { const u = im.getAttribute('src'); im.removeAttribute('src'); api(u, { raw: true }).then(r => r.blob()).then(b => { im.src = URL.createObjectURL(b); }).catch(() => {}); });
    el.querySelectorAll('img[src*="/api/face-attendance/photos"]').forEach(im => { im.style.cursor = 'pointer'; im.onclick = async () => { const id = (im.closest('[data-fid]') || im).dataset.fid; const f = (d.faces || []).find(x => String(x.id) === id) || (d.faces || []).find(x => im.src.includes(encodeURIComponent(x.photoId || x.id))); f && (await import('./hrflow.js')).facePhoto(f); }; });
    el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => rv(b.dataset.no, 'rejected'));
  } };
});

// ── Mening kunim: Face ID bilan kelish/ketish ───────────────────────────────


// ── Mening jarimalarim / maoshim ────────────────────────────────────────────
route('/salary', async ({ q }) => {
  const d0 = new Date(); const prevD = new Date(d0.getFullYear(), d0.getMonth() - 1, 1);
  const which = q.m || 'cur'; const base = which === 'prev' ? prevD : d0;
  const start = iso(new Date(base.getFullYear(), base.getMonth(), 1)); const end = which === 'prev' ? iso(new Date(base.getFullYear(), base.getMonth() + 1, 0)) : iso();
  const cap = n => n[0].toUpperCase() + n.slice(1);
  const d = await api(`/api/salaries/me?start=${start}&end=${end}`).catch(e => ({ error: e.message }));
  const segH = seg([['prev', cap(monthName(prevD.getMonth()))], ['cur', cap(monthName(d0.getMonth()))]], which, 'm');
  const mount = el => el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => go('/salary?m=' + b.dataset.m, true));
  const err = d.error; const cur = err ? {} : (d.current || d.month || d);
  const total = cur.total ?? cur.net ?? cur.amount ?? 0;
  const lines = cur.lines || cur.items || cur.breakdown || [];
  const st = { paid: "To'langan", approved: 'Tasdiqlangan' }[cur.status];
  const html = `${backhead('Mening maoshim')}${segH}
    <div class="hero gd"><span class="lbl">${st || 'Hozircha hisoblangan'}</span><div class="big">${fmt(total)} <span style="font-size:15px;opacity:.8">so'm</span></div><div style="font-size:12.5px;opacity:.8">${st ? `${cap(monthName(base.getMonth()))} oyi` : 'Yakuniy summa oy oxirida tasdiqlanadi'}</div></div>
    ${err ? `<div style="font-size:13px;color:${C.warn};background:${T.warn};border-radius:12px;padding:10px 12px">${esc(err)}</div>` : ''}
    ${card(sect('Tarkibi') + (lines.map(l => kv(l.label || l.title || l.kind, `${Number(l.amount) < 0 ? '' : '+'}${fmt(l.amount)}`, Number(l.amount) < 0 ? C.bad : C.ok)).join('') || `<div style="font-size:13px;color:${C.muted}">Hali hisob yo'q</div>`) + `<div style="border-top:1px solid rgba(22,35,59,.1);margin-top:4px;padding-top:8px">${kv('<b>Jami</b>'.replace(/<[^>]+>/g, ''), fmt(total) + " so'm", C.navy)}</div>`, '', 'gap:8px')}
    ${card(sect("To'lovlar tarixi") + ((d.history || d.payments || []).map(h => row(tile('check', C.ok, T.ok, 34), h.monthLabel || h.month || dateLabel(h.date), [dateLabel(h.paidAt || h.date), h.method || h.paymentMethod].filter(Boolean).join(' · '), `<b>${fmt(h.total ?? h.amount)}</b>`)).join('') || `<div style="font-size:13px;color:${C.muted}">To'lov yo'q</div>`), 'tight')}`;
  return { nobar: true, html, mount };
});
route('/my-penalties', async () => {
  const d = await api('/api/penalties?mine=1').catch(e => ({ error: e.message }));
  const meEmp = (store.state.hrEmployees || []).find(e => e.login && e.login.toLowerCase() === String(store.user.email).toLowerCase());
  const list = (d.penalties || []).filter(p => !meEmp || p.employeeId === meEmp.id);
  return { nobar: true, html: `${backhead('Jarimalarim')}${d.error ? empty(d.error) : list.length ? card(list.map(p => row(tile('alert', C.bad, T.bad, 34), p.reason || 'Jarima', dateLabel(p.date), `<b style="color:${C.bad}">−${fmt(p.amount)}</b>`)).join(''), 'tight') : empty("Jarima yo'q — zo'r ish! 👏", 'trophy')}` };
});

// ── Ruxsat so'rash (xodim) ──────────────────────────────────────────────────
route('/leave', async () => ({ nobar: true, html: `${backhead("Ruxsat so'rash")}
  <div class="lock-hero"><img src="${IMG('calendar')}" alt=""><div style="font-size:14px;color:${C.muted};line-height:1.5">Ta'til, kasallik yoki shaxsiy sabab bilan ruxsat so'rovi @mavriy_bot orqali yuboriladi — HR tasdiqlagach sizga xabar keladi.</div></div>
  <a class="btn p" href="https://t.me/mavriy_bot?start=leave" target="_blank" rel="noopener">${svg('send', 18)}Botda ruxsat so'rash</a>` }));

// ── Profil ──────────────────────────────────────────────────────────────────
const pm = (ic, t, h, attrs = '') => row(tile(ic, C.navy, 'rgba(22,35,59,0.07)', 34), t, '', chev(), h, attrs);
route('/profile', async () => {
  const u = store.user; const full = ['admin', 'rop'].includes(store.cab);
  const done = Math.round([u.name, u.phone, u.avatar, u.location, u.bio].filter(Boolean).length / 5 * 100);
  const html = `${backhead('Profil')}
    <div style="display:flex;align-items:center;gap:12px">${avatar(u.name, 60, { src: u.avatar })}<div style="flex:1"><div style="font-size:18px;font-weight:700">${esc(u.name)}</div><div style="font-size:13px;color:${C.muted}">${esc(CAB_NAMES[store.cab] || '')}</div></div></div>
    ${card(`<div style="display:flex;justify-content:space-between;font-size:13px;font-weight:600"><span>Profil to'ldirilgan: ${done}%</span><a href="#/profile/edit" style="font-size:13px">To'ldirish</a></div>${bar(done, done >= 100 ? C.ok : C.brand, 8)}`, '', 'gap:8px')}
    <div class="lbl">Profil</div>
    ${card(pm('note', 'Profilni tahrirlash', '#/profile/edit') + pm('wallet', 'Mening maoshim', '#/salary') + pm('bell', 'Bildirishnomalar', '#/profile/notifs') + pm('fingerprint', 'Mening kunim (Face ID)', '#/myday') + pm('alert', 'Jarimalarim', '#/my-penalties'), 'tight')}
    <div class="lbl">Xavfsizlik · Muloqot · Kuzatuv</div>
    ${card(pm('lock', 'Parol', '#/profile/password') + pm('mobile', 'Sessiyalar', '#/profile/sessions') + pm('chat', "Qo'llab-quvvatlash", '#/support') + (full ? pm('users', 'Maqsaddoshlar suhbati', '#/profile/peers') + pm('chart', "O'quvchi faoliyati", '#/profile/activity') : '') + pm('cal', "Ruxsat so'rash", '#/leave'), 'tight')}
    <button type="button" class="btn g" style="color:${C.bad}" data-out>${svg('logout', 18)}Chiqish</button>
    <div style="display:flex;flex-direction:column;align-items:center;gap:4px;margin-top:6px;opacity:.7">${logo(90, '#94A3B8', '#94A3B8')}<div style="font-size:11.5px;color:${C.muted}">Mavr o'quv markazi · Andijon</div></div>`;
  return { nobar: true, html, mount(el) { el.querySelector('[data-out]').onclick = async () => { if (await confirmSheet('Chiqish', 'Hisobdan chiqasizmi?', 'Chiqish', true)) logout(); }; } };
});

route('/profile/peers', async ({ q }) => {
  const sid = store.state.demoStudentId || ''; const all = (store.state.peerMessages || {})[sid] || {};
  const th = Object.entries(all).map(([pid, t]) => ({ pid, ...t, msgs: t.messages || [] })).sort((a, b) => new Date(b.msgs.at(-1)?.time || 0) - new Date(a.msgs.at(-1)?.time || 0));
  if (q.p) { const t = th.find(x => x.pid === q.p) || { msgs: [] };
    return { nobar: true, html: `${backhead(t.peerName || 'Suhbat')}${t.msgs.length ? t.msgs.map(m => `<div style="align-self:${m.from === sid || m.mine ? 'flex-end' : 'flex-start'};max-width:80%;padding:10px 12px;border-radius:16px;background:${m.from === sid || m.mine ? C.brand : 'rgba(255,255,255,.85)'};color:${m.from === sid || m.mine ? '#fff' : C.navy};font-size:14px">${esc(m.text || '')}<div style="font-size:10.5px;opacity:.7;margin-top:3px">${esc(dateLabel(m.time))}</div></div>`).join('') : empty("Xabar yo'q", 'bell')}` }; }
  return { nobar: true, html: `${backhead('Maqsaddoshlar suhbati')}<div style="font-size:12.5px;color:${C.muted}">Ilovadagi "Maqsaddoshlar" bo'limida namuna o'quvchi yozgan xabarlar</div>
    ${!sid ? empty("Namuna o'quvchi hali belgilanmagan", 'rocket') : th.length ? card(th.map(t => row(avatar(t.peerName, 40), t.peerName || "O'quvchi", t.msgs.at(-1)?.text || '', `<span style="font-size:11.5px;color:${C.muted}">${t.msgs.at(-1) ? esc(dateLabel(t.msgs.at(-1).time)) : ''}</span>`, `#/profile/peers?p=${encodeURIComponent(t.pid)}`)).join(''), 'tight') : empty("Hali hamkurs suhbatlari yo'q", 'bell')}` };
});

route('/profile/edit', async () => {
  const u = store.user;
  const html = `${backhead('Profilni tahrirlash')}
    ${card(`<div style="display:flex;align-items:center;gap:14px">${avatar(u.name, 70, { src: u.avatar })}<div style="flex:1;display:flex;flex-direction:column;gap:6px"><label class="btn p sm" style="width:100%;cursor:pointer">Rasm tanlash<input type="file" accept="image/*" hidden data-file></label><a class="btn s sm" style="width:100%" href="#/profile/avatars">Jamoa avatarlari</a><span style="font-size:11.5px;color:${C.muted}">400×400 px · JPG, PNG, WebP</span></div></div>`)}
    ${card(`${field('Ism familiya', 'id="nm"', u.name)}${field('Telefon', 'id="ph" inputmode="tel"', u.phone)}${field('Shahar', 'id="lc"', u.location)}${area('Bio', 'id="bio" rows="3"', u.bio)}`, '', 'gap:12px')}
    ${btn('Saqlash', 'check', 'p', 'data-ok')}`;
  return { nobar: true, html, mount(el) {
    el.querySelector('[data-file]').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await uploadAvatar(await resizeImage(f, 400)); toast('Rasm yangilandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); } };
    el.querySelector('[data-ok]').onclick = async () => { try { await api('/api/auth/me', { method: 'PATCH', body: { name: el.querySelector('#nm').value.trim(), phone: el.querySelector('#ph').value.trim(), location: el.querySelector('#lc').value.trim(), bio: el.querySelector('#bio').value.trim() } }); await loadMe(); toast('Saqlandi'); history.back(); } catch (err) { toast(err.message, true); } };
  } };
});
async function uploadAvatar(dataUrl) { await api('/api/auth/avatar', { method: 'POST', body: { dataUrl } }); await loadMe(); }
function resizeImage(file, size) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; const s = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size); res(c.toDataURL('image/webp', .88)); }; img.onerror = () => rej(new Error("Rasm o'qilmadi")); img.src = URL.createObjectURL(file); });
}
async function urlToDataUrl(url) { const b = await fetch(url).then(r => r.blob()); return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsDataURL(b); }); }

// Jamoa avatarlari (CRM bilan bir xil 30 ta rasm: images/team)
route('/profile/avatars', async ({ q }) => {
  const sex = q.g === 'f' ? 'f' : 'm';
  const ids = Array.from({ length: 15 }, (_, i) => `${sex}${String(i + 1).padStart(2, '0')}`);
  const cur = store.user.avatar || '';
  const sel = q.p || '';
  const html = `${backhead('Jamoa avatarlari')}
    <div style="display:flex;align-items:center;gap:14px"><div style="width:84px;height:84px;border-radius:42px;overflow:hidden;box-shadow:0 0 0 3px #fff,0 6px 18px rgba(39,81,159,.30);background:#E8EEF8">${sel ? `<img src="/images/team/${sel}.webp" alt="" style="width:100%;height:100%;object-fit:cover">` : cur ? `<img src="${esc(cur)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ''}</div><div style="flex:1"><div style="font-size:16px;font-weight:700">Tanlangan avatar</div><div style="font-size:12.5px;color:${C.muted};margin-top:2px">CRM, Jamoa App va chatlarda shu rasm ko'rinadi</div></div></div>
    ${seg([['m', 'Erkaklar · 15'], ['f', 'Ayollar · 15']], sex, 'g')}
    ${card(`<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 10px;justify-items:center">${ids.map(n => `<button type="button" data-p="${n}" aria-label="Avatar ${n}" aria-pressed="${n === sel}" style="position:relative;width:74px;height:74px;border-radius:37px;background:#E8EEF8;${n === sel ? 'box-shadow:0 0 0 3px #fff,0 0 0 5px #27519F' : 'box-shadow:0 2px 8px rgba(22,35,59,.12)'}"><img src="/images/team/${n}.webp" alt="" loading="lazy" style="width:100%;height:100%;border-radius:37px;object-fit:cover">${n === sel ? `<span style="position:absolute;right:-2px;bottom:-2px;width:24px;height:24px;border-radius:12px;background:#27519F;color:#fff;display:flex;align-items:center;justify-content:center;border:2px solid #fff">${svg('check', 14, 3)}</span>` : ''}</button>`).join('')}</div>`)}
    ${btn('Saqlash', 'check', 'p', `data-ok ${sel ? '' : 'disabled'}`)}
    <div style="text-align:center;font-size:12px;color:${C.muted}">Yoki o'z rasmingizni yuklang — Profil → Rasm tanlash</div>`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => go(`/profile/avatars?g=${b.dataset.g}${sel ? '&p=' + sel : ''}`, true));
    el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go(`/profile/avatars?g=${sex}&p=${b.dataset.p}`, true));
    el.querySelector('[data-ok]').onclick = async e => { e.target.disabled = true; try { await uploadAvatar(await urlToDataUrl(`/images/team/${sel}.webp`)); toast('Avatar saqlandi ✓'); go('/profile', true); } catch (err) { toast(err.message, true); e.target.disabled = false; } };
  } };
});

route('/profile/password', async () => ({ nobar: true, html: `${backhead('Parol')}${card(`<div class="fld"><label>Joriy parol</label><input class="inp" type="password" id="cp" autocomplete="current-password"></div><div class="fld"><label>Yangi parol</label><input class="inp" type="password" id="np" autocomplete="new-password"></div><div class="fld"><label>Yangi parolni takrorlang</label><input class="inp" type="password" id="np2" autocomplete="new-password"></div>`, '', 'gap:12px')}${btn("Parolni o'zgartirish", 'lock', 'p', 'data-ok')}`,
  mount(el) { el.querySelector('[data-ok]').onclick = async () => {
    const n = el.querySelector('#np').value; if (n.length < 6) return toast("Kamida 6 ta belgi", true); if (n !== el.querySelector('#np2').value) return toast('Parollar mos emas', true);
    try { await api('/api/auth/change-password', { method: 'POST', body: { currentPassword: el.querySelector('#cp').value, newPassword: n } }); toast("Parol o'zgartirildi"); history.back(); } catch (e) { toast(e.message, true); }
  }; } }));

route('/profile/sessions', async () => {
  const d = await api('/api/auth/sessions');
  const ua = s => /iphone|ipad/i.test(s) ? 'iPhone' : /android/i.test(s) ? 'Android' : /windows/i.test(s) ? 'Windows' : /mac/i.test(s) ? 'Mac' : 'Qurilma';
  const html = `${backhead('Sessiyalar')}${card((d.sessions || []).map(s => row(tile(/iphone|android/i.test(s.userAgent) ? 'mobile' : 'board', s.isCurrent ? C.ok : C.brand, s.isCurrent ? T.ok : T.brand, 36), `${ua(s.userAgent || '')}${s.isCurrent ? ' · shu qurilma' : ''}`, `${s.ip || ''} · ${dateLabel(s.lastSeen || s.createdAt)}`, s.isCurrent ? '' : `<button class="ib g" style="width:36px;height:36px;color:${C.bad}" data-del="${esc(s.id)}" aria-label="Chiqarish">${svg('x', 16)}</button>`)).join(''), 'tight')}${btn('Boshqa qurilmalardan chiqish', 'logout', 'd', 'data-all')}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { try { await api(`/api/auth/sessions/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } });
    el.querySelector('[data-all]').onclick = async () => { try { await api('/api/auth/sessions/others', { method: 'DELETE' }); toast('Boshqa qurilmalar chiqarildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } };
  } };
});

route('/support', async () => ({ nobar: true, html: `${backhead("Qo'llab-quvvatlash")}<div class="lock-hero"><img src="${IMG('headset')}" alt=""><div style="font-size:14px;color:${C.muted};line-height:1.5">Ilova yoki CRM bo'yicha savol, xato yoki taklif bo'lsa — yozing, tezda javob beramiz.</div></div><a class="btn p" href="https://t.me/mavriy_bot?start=support" target="_blank" rel="noopener">${svg('send', 18)}Telegram'da yozish</a>` }));

export { penaltySheet, leaveSheet, emps, roleL, empName };
