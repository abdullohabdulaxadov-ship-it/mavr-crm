// HR va xodim: xodimlar, davomat, vakansiya, ruxsatlar, jarimalar, tuzilma, Face ID; profil
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, iso, monthKey, monthName, loadMe, confirmSheet, CAB_NAMES, tk } from '../core.js';
import { statBox, statCard, maskPhone, langLine, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, emptyBox, ifield, wrow, wirehead, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, IMG, logo } from '../ui.js';
import { logout } from '../main.js';

const emps = () => (store.state.hrEmployees || []).filter(e => !e.archived && e.status !== 'archived');
const empName = id => (store.state.hrEmployees || []).find(e => e.id === id)?.name || '—';
const ROLE_L = { rop: 'ROP', 'sotuv-menejeri': 'Sotuv menejeri', oqituvchi: "O'qituvchi", 'ingliz-oqituvchi': "Ingliz tili o'qituvchisi", 'rus-oqituvchi': "Rus tili o'qituvchisi", yordamchi: 'Yordamchi ustoz', 'head-of-teachers': 'Head of teachers', marketolog: 'Marketolog', targetolog: 'Targetolog', boshqaruvchi: 'Boshqaruvchi', administrator: 'Qabulxona administratori', hr: 'HR menejer' };
// Xom kalit («admin», «tozalovchi») chiqmasin — umumiy nomlar js/roleMenu.js hrRoleLabel'dan
const roleL = r => ROLE_L[r] || window.MAVR_ROLE_MENU?.hrRoleLabel?.(r) || r || 'Xodim';

// ── Xodimlar ────────────────────────────────────────────────────────────────
route('/hr', async ({ q }) => {
  const r = q.r || 'all'; const t = (q.s || '').toLowerCase();
  const all = emps(); const roles = [...new Set(all.map(e => e.role).filter(Boolean))];
  const list = all.filter(e => (r === 'all' || e.role === r) && (!t || (e.name || '').toLowerCase().includes(t)));
  const html = `${tophead("HR bo'limi", `Xodimlar · ${all.length}`, ['admin', 'hr'].includes(store.cab) ? iconbtn('plus', "Xodim qo'shish", '#/hr/emp/new') : '')}
    ${chips([['emp', 'Xodimlar'], ['con', 'Shartnomalar'], ['org', 'Org Struktura'], ['guide', "Yo'riqnomalar"], ['vac', 'Vakansiya'], ['att', 'Davomat'], ['pen', 'Jarimalar'], ['leaves', 'Ruxsatlar'], ['acad', 'Academy']], 'emp', 'sec')}
    ${chips([['all', 'Barchasi'], ...roles.sort((a, b) => { const O = ['rop', 'sotuv-menejeri', 'sales', 'oqituvchi', 'teacher', 'yordamchi', 'assistant']; const i = x => (O.indexOf(x) + 1) || 99; return i(a) - i(b); }).map(x => [x, roleL(x)])], r, 'r')}
    ${list.length ? list.map(e => `<a class="card g" href="#/hr/emp/${encodeURIComponent(e.id)}" style="gap:4px;padding:12px 14px;border-radius:20px;color:var(--navy)"><div style="display:flex;align-items:center;gap:12px">${avatar(e.name, 44, { src: e.avatar || e.photo || '' })}<div style="flex:1;min-width:0"><div style="font-weight:700">${esc(e.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(roleL(e.role))}</div></div>${pill(e.status === 'inactive' ? 'NOFAOL' : 'ACTIVE', e.status === 'inactive' ? C.muted : C.ok, e.status === 'inactive' ? T.grey : T.ok)}</div><div style="font-size:12.5px;color:${C.muted};display:flex;gap:10px">${[maskPhone(e.phone), esc(langLine(e) || e.department || '')].filter(Boolean).join('<span></span>') || '—'}</div></a>`).join('') : empty("Xodim topilmadi")}`;
  return { html, mount(el) {
    el.querySelectorAll('[data-r]').forEach(b => b.onclick = () => go('/hr?r=' + b.dataset.r, true));
    el.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => go({ emp: '/hr', con: '/soon/shartnoma?from=hr', org: '/hr/org', guide: '/guides', vac: '/hr/vacancy', att: '/hr/attendance', pen: '/hr/penalties', leaves: '/hr/leaves', acad: '/soon/academy?from=hr' }[b.dataset.sec]));
  } };
});

route('/hr/emp/:id', async ({ id }) => {
  if (['admin', 'hr'].includes(store.cab)) return '/hr/staff/' + encodeURIComponent(id); // J2-HRStaff (hrV2.js)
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
  sheet(`<h3>Jarima qo'shish</h3>${select('Xodim', emps().map(e => [e.id, e.name]), empId || '', 'id="em"')}${select('Sabab', reasons.map(r => [r, r]), '', 'id="rs"')}${field("Summa (so'm)", 'id="am" inputmode="numeric" placeholder="30000"')}${field('Sana', `id="dt" type="date" value="${iso()}" max="${iso()}"`)}${field('Izoh', 'id="nt"')}<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => { s.querySelector('[data-x]').onclick = close; s.querySelector('[data-ok]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
      try { await api('/api/penalties', { method: 'POST', body: { employeeId: s.querySelector('#em').value, reason: s.querySelector('#rs').value, amount: Number(s.querySelector('#am').value.replace(/\D/g, '')), date: s.querySelector('#dt').value, note: s.querySelector('#nt').value } }); close(); toast("Jarima qo'yildi"); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (e) { toast(e.message, true); b.disabled = false; } }; }
  });
}
// CRM'da ruxsat faqat kunlik (sanadan — sanagacha); soatlik ruxsat turi yo'q
async function leaveSheet(empId) {
  const kinds = [['tatil', "Ta'til"], ['kasallik', 'Kasallik'], ['shaxsiy', 'Shaxsiy sabab'], ['boshqa', 'Boshqa']];
  sheet(`<h3>Ruxsat berish</h3>${select('Xodim', emps().map(e => [e.id, e.name]), empId || '', 'id="em"')}${select('Turi', kinds, 'tatil', 'id="kd"')}<div class="grid2">${field('Sanadan', `id="fr" type="date" value="${iso()}"`)}${field('Sanagacha', `id="to" type="date" value="${iso()}"`)}</div>${field('Sabab', 'id="rs"')}<div style="font-size:12px;color:${C.muted}">Kunlik ruxsat · tasdiqlangan holda saqlanadi</div><div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => { s.querySelector('[data-x]').onclick = close; s.querySelector('[data-ok]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
      try { await api('/api/leaves', { method: 'POST', body: { employeeId: s.querySelector('#em').value, kind: s.querySelector('#kd').value, from: s.querySelector('#fr').value, to: s.querySelector('#to').value, reason: s.querySelector('#rs').value } }); close(); toast('Ruxsat berildi'); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (e) { toast(e.message, true); b.disabled = false; } }; }
  });
}

// ── Xodimlar davomati (Face ID) ─────────────────────────────────────────────
route('/hr/attendance', async ({ q }) => {
  const per = q.p || 'today'; const today = iso(); const yd = iso(new Date(Date.now() - 864e5));
  const d0 = new Date(); const wk = iso(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - ((d0.getDay() + 6) % 7))); const mo = today.slice(0, 8) + '01';
  const [from, to] = per === 'today' ? [today, today] : per === 'yday' ? [yd, yd] : per === 'week' ? [wk, today] : per === 'month' ? [mo, today] : [q.f || today, q.t || today];
  const single = from === to;
  const ST = { onTime: ["O'z vaqtida", C.ok, T.ok], ok: ["O'z vaqtida", C.ok, T.ok], late: ['Kech', C.warn, T.warn], absent: ['Kelmadi', C.bad, T.bad], left: ['Ketdi', C.muted, T.grey], lunch: ['Tushlikda', C.brand, T.brand], dayOff: ['Dam olish', C.muted, T.grey], leave: ['Ruxsatda', C.vio, T.vio], atWork: ['Ishda', C.ok, T.ok], notYet: ['Kutilmoqda', C.muted, T.grey] };
  let tiles, rowsHtml, exportRows;
  const emp = id => (store.state.hrEmployees || []).find(e => e.id === id) || {};
  if (single) {
    const d = await api('/api/attendance/day?date=' + from).catch(e => ({ error: e.message }));
    const b = d.board || {}; const rows = d.rows || [];
    tiles = [[`${b.atWork ?? b.arrived ?? 0} / ${b.expected ?? b.total ?? 0}`, 'Bugun ishda / jami', C.brand], [b.onTime ?? 0, "O'z vaqtida", C.ok], [b.late ?? 0, 'Kechikkanlar', C.warn], [b.absent ?? 0, 'Kelmaganlar', C.bad]];
    // API qatori: { employee, summary } — tekis ko'rinishga keltiramiz (aks holda ism «Xodim» bo'lib qolardi)
    const flat = r => { const e = r.employee || {}, sm = r.summary || {}; const mk = (sm.marks || []).find(m => m.kind === 'in' || m.type === 'in') || (sm.marks || [])[0] || {};
      return { ...sm, ...e, ...r, id: e.id || r.id, employeeId: e.id || r.employeeId, name: e.name || r.name || emp(e.id || r.employeeId).name || 'Xodim', avatar: e.avatar || r.avatar || '', department: e.deptLabel || r.department,
        state: r.state || r.status || ({ 'on-time': 'onTime', 'day-off': 'dayOff', 'not-arrived': 'notYet', 'no-data': 'notYet' }[sm.result] || sm.result), firstIn: sm.firstIn || r.firstIn, lastOut: sm.lastOut || r.lastOut, lateMinutes: sm.lateMinutes ?? r.lateMinutes, source: mk.source || r.source }; };
    rowsHtml = rows.map(flat).map(r => { const k = r.state || r.status; const s = ST[k] || [r.statusLabel || k || '—', C.muted, T.grey]; const lbl = k === 'late' && r.lateMinutes ? `Kech ${r.lateMinutes} daq` : s[0];
      const dept = r.department || r.deptLabel || emp(r.employeeId || r.id).department || roleL(r.role);
      const sub = [dept, (r.firstIn || r.in) ? `keldi ${r.firstIn || r.in}` : "belgi yo'q", (r.firstIn || r.in) ? (r.source === 'manual' || r.manual ? 'admin belgisi' : 'Face ID') : ''].filter(Boolean).join(' · ');
      return row(avatar(r.name, 40, { src: r.avatar || '' }), r.name, sub, pill(lbl, s[1], s[2])); });
    exportRows = rows.map(flat).map(r => ({ Xodim: r.name, Holat: (ST[r.state || r.status] || [r.state])[0], Keldi: r.firstIn || r.in || '', Ketdi: r.lastOut || r.out || '', 'Kechikish (daq)': r.lateMinutes || 0 }));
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
  // Qo'lda belgi va yuz tasdig'i — faqat admin (boshqaruvchi ham admin kabinetida); HR faqat ko'radi
  const adm = store.cab === 'admin'; const hrv = store.cab === 'hr';
  const html = `${wirehead('Davomat', 'Face ID · yuz + Mavr binosi lokatsiyasi', adm ? iconbtn('note', 'Sozlamalar', '#/hr/face-settings') : iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${statCard('', tiles.map(([v, l, c]) => statBox(l, v, c)))}
    ${chips([['today', 'Bugun'], ['yday', 'Kecha'], ['week', 'Hafta'], ['month', 'Oy'], ['range', 'Oraliq']], per, 'ap')}
    ${card(sect(single ? (per === 'yday' ? 'Kechagi belgilar' : per === 'today' ? 'Bugungi belgilar' : dateLabel(from) + ' belgilari') : `${from.split('-').reverse().join('.')} — ${to.split('-').reverse().join('.')}`, 'Excel', '', 'data-xls') + (rowsHtml.join('') || `<div style="font-size:13px;color:${C.muted}">Bu davrda belgi yo'q</div>`), 'tight')}
    ${adm ? `<div class="grid2">${btn("+ Qo'lda belgi", '', 'g', 'data-man style="background:rgba(255,255,255,.85);color:var(--navy)"')}${btn('Xodimlar havolasi', 'send', 'g', 'data-link style="background:rgba(255,255,255,.85);color:var(--navy)"')}</div>`
    : hrv ? `${btn('Xodimlar havolasi', 'send', 'g', 'data-link style="background:rgba(255,255,255,.85);color:var(--navy)"')}<div style="font-size:12px;color:${C.muted};line-height:1.5">🔒 Qoʻlda Face ID belgisi va yuz tasdigʻi — <b style="color:${C.navy}">faqat admin</b> (sabab va tarix bilan). HR faqat koʻradi.</div>` : ''}`;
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
    ${list.length ? list.map(c => { const nm = c.fullName || c.name || 'Kandidat'; const dt = c.createdAt ? new Date(c.createdAt) : null;
      return `<button type="button" class="g" data-c="${esc(c.id)}" style="border-radius:18px;padding:12px;display:flex;flex-direction:column;gap:4px;text-align:left;color:${C.navy};width:100%"><div style="display:flex;align-items:center;gap:10px">${avatar(nm, 36, { src: c.photoUrl, bg: 'linear-gradient(135deg,#A78BFA,#7C3AED)' })}<div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:700">${esc(nm)}</div><div style="font-size:12px;color:${C.brand};font-weight:600">${esc(c.vacancyName || c.vacancy || '—')}</div></div></div><div style="font-size:12px;color:${C.muted}">${esc([c.address, c.birthYear, dt && !isNaN(dt) ? `${String(dt.getDate()).padStart(2, '0')}.${String(dt.getMonth() + 1).padStart(2, '0')}` : ''].filter(Boolean).join(' · ') || '—')}</div></button>`; }).join('') : empty("Bu bosqichda kandidat yo'q", 'rocket')}`;
  return { html, mount(el) { el.querySelector('[data-vf]') && (el.querySelector('[data-vf]').onclick = () => sheet(`<h3>Bosqich</h3>${stages.map(x => `<button type="button" class="opt ${x.id === st ? 'on' : ''}" data-vs="${esc(x.id)}">${esc(x.label)} · ${cnt(x.id)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-vs]').forEach(x => x.onclick = () => { c(); go('/hr/vacancy?st=' + x.dataset.vs, true); }) }));
    el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => go('/hr/vacancy?st=' + b.dataset.st, true));
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => (await import('./hrflow.js')).candidateSheet(all.find(x => String(x.id) === b.dataset.c), stages));
  } };
});

// ── Ruxsatlar ───────────────────────────────────────────────────────────────
const capM = (d = new Date()) => { const n = monthName(d.getMonth()) || ''; return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${d.getFullYear()}`; };
// Kanvas: filtrlar — gorizontal «pill» qatori (ichida ko'rinmas select)
const fsel = (name, opts, val, first = false) => { const cur = opts.find(([v]) => String(v) === String(val)) || opts[0]; const on = first || String(val) !== '';
  return `<label style="position:relative;flex-shrink:0;display:inline-flex;align-items:center;height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:600;white-space:nowrap;${on ? 'background:#16233B;color:#fff;border:1px solid #16233B' : 'background:rgba(255,255,255,.6);color:#16233B;border:1px solid rgba(255,255,255,.9)'}">${esc(cur[1])}<select data-f="${name}" aria-label="${esc(opts[0][1])}" style="position:absolute;inset:0;opacity:0;width:100%;height:100%">${opts.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(val) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`; };
const frow = cells => `<div class="hs" style="flex-shrink:0">${cells.join('')}</div>`;
const filterMount = (el, base, q) => el.querySelectorAll('[data-f]').forEach(s => s.onchange = () => { const p = new URLSearchParams(); const cur = { ...q, [s.dataset.f]: s.value }; Object.entries(cur).forEach(([k, v]) => v && p.set(k, v)); go(`${base}${p.toString() ? '?' + p : ''}`, true); });
const hint = t => `<div style="font-size:12.5px;color:${C.muted};text-align:center">${esc(t)}</div>`;
route('/hr/leaves', async ({ q }) => {
  const e = q.e || '', k = q.k || '', s = q.s || '';
  const d = await api(`/api/leaves?month=${monthKey()}${e ? '&employeeId=' + encodeURIComponent(e) : ''}${k ? '&kind=' + k : ''}${s ? '&status=' + s : ''}`);
  const kinds = Object.fromEntries((d.kinds || []).map(x => [x.key, `${x.emoji || ''} ${x.label}`]));
  const pend = (d.pending || []).filter(r => (!e || r.employeeId === e) && (!k || r.kind === k) && (!s || s === 'pending'));
  const req = (d.requests || []).filter(r => r.status !== 'pending');
  const SL = { approved: ['Tasdiqlangan', C.ok, T.ok], rejected: ['Rad etilgan', C.bad, T.bad], cancelled: ['Bekor qilingan', C.muted, T.grey] };
  const lr = r => row(avatar(r.employeeName || empName(r.employeeId), 40), r.employeeName || empName(r.employeeId), `${kinds[r.kind] || r.kind} · ${r.from}${r.to && r.to !== r.from ? ' → ' + r.to : ''} · ${r.days || 1} kun`, r.status === 'pending' ? `<div style="display:flex;gap:6px"><button class="ib g" style="width:36px;height:36px;color:${C.ok}" data-ap="${esc(r.id)}" aria-label="Tasdiqlash">${svg('check', 16)}</button><button class="ib g" style="width:36px;height:36px;color:${C.bad}" data-rj="${esc(r.id)}" aria-label="Rad etish">${svg('x', 16)}</button></div>` : pill(...(SL[r.status] || [r.status, C.muted, T.grey])));
  const sm = d.summary || {};
  const html = `${tophead('Ruxsatlar', capM(), iconbtn('plus', 'Ruxsat berish', '', false, 'data-new'))}
    ${statCard('', [statBox('Javob kutmoqda', `${sm.pending ?? 0} ta`, C.warn), statBox('Tasdiqlangan', `${sm.approved ?? 0} ta`, C.ok), statBox('Rad etilgan', `${sm.rejected ?? 0} ta`, C.bad), statBox('Bekor qilingan', `${sm.cancelled ?? 0} ta`, C.muted)])}
    ${frow([fsel('e', [['', 'Barcha xodimlar'], ...emps().map(x => [x.id, x.name])], e, true), fsel('k', [['', 'Barcha turlar'], ...(d.kinds || []).map(x => [x.key, x.label])], k), fsel('s', [['', 'Barcha holatlar'], ['pending', 'Javob kutmoqda'], ['approved', 'Tasdiqlangan'], ['rejected', 'Rad etilgan'], ['cancelled', 'Bekor qilingan']], s)])}
    ${pend.length ? card(sect("Ko'rib chiqish kerak") + pend.map(lr).join(''), 'tight') : ''}
    ${req.length ? card(sect('Tarix') + req.slice(0, 60).map(lr).join(''), 'tight') : pend.length ? '' : emptyBox("Bu oyda ruxsat so'rovi yo'q", "Xodimlar botdan «Ruxsat so'rash» orqali yuboradi")}`;
  return { html, mount(el) {
    el.querySelector('[data-new]').onclick = () => leaveSheet('');
    filterMount(el, '/hr/leaves', { e, k, s });
    el.querySelectorAll('[data-ap],[data-rj]').forEach(b => b.onclick = async ev => { ev.stopPropagation(); (await import('./hrflow.js')).leaveDecision(pend.find(r => String(r.id) === (b.dataset.ap || b.dataset.rj)), kinds); });
  } };
});

// ── Jarimalar ───────────────────────────────────────────────────────────────
route('/hr/penalties', async ({ q }) => {
  const e = q.e || '', k = q.k || '', s = q.s === undefined ? 'active' : q.s;
  const d = await api(`/api/penalties?month=${monthKey()}${e ? '&employeeId=' + encodeURIComponent(e) : ''}${k ? '&kind=' + k : ''}${s ? '&status=' + s : ''}`);
  const list = (d.penalties || []).slice().sort((a, b) => String(b.date).localeCompare(String(a.date)));
  const sm = d.summary || {}; const rule = d.rule || {};
  const html = `${wirehead('Jarimalar', capM(), iconbtn('plus', "Jarima qo'shish", '', false, 'data-new'))}
    ${statCard('', [statBox('Jami jarima', `${fmt(sm.total || 0)} so'm`, C.bad), statBox('Kechikish (avto)', `${fmt(sm.late || 0)} so'm`, C.warn), statBox("Qo'lda", `${fmt(sm.manual || 0)} so'm`, C.navy), statBox('Bekor qilingan', `${sm.cancelled || 0} ta`, C.muted)])}
    <a href="#/hr/penalty-rules" class="g" style="border-radius:20px;padding:12px;display:flex;flex-direction:column;gap:4px;color:${C.navy}"><div style="display:flex;justify-content:space-between;gap:10px;font-size:13.5px"><span style="color:${C.muted}">Kechikish qoidasi</span><span style="font-weight:600;text-align:right">${rule.lateEnabled ? 'Doim avto' : 'Yoqilmagan — rahbar yoqadi'}</span></div><div style="font-size:12px;color:${C.muted}">+5 daq dan keyin · oyda 1-chi ${fmt(rule.firstAmount ?? rule.first ?? 30000)}, keyingilari ${fmt(rule.nextAmount ?? rule.next ?? 50000)} · admin va boshqaruvchidan tashqari hamma${rule.lateSince && rule.lateSince > '2000-01-01' ? ' · ' + esc(rule.lateSince) + ' dan' : ''}</div></a>
    ${frow([fsel('e', [['', 'Barcha xodimlar'], ...emps().map(x => [x.id, x.name])], e, true), fsel('k', [['', 'Barcha turlar'], ['late', 'Kechikish (avto)'], ['manual', "Qo'lda"]], k), fsel('s', [['active', 'Faol jarimalar'], ['cancelled', 'Bekor qilingan'], ['', 'Barchasi']], s)])}
    ${list.length ? card(list.map(p => row(avatar(p.employeeName || empName(p.employeeId), 38), p.employeeName || empName(p.employeeId), `${p.kind === 'late' ? `Kechikish${p.minutes ? ` ${p.minutes} daq` : ''}` : p.reason || 'Jarima'} · ${dateLabel(p.date)}`, `<b style="color:${p.status === 'cancelled' ? C.muted : C.bad};${p.status === 'cancelled' ? 'text-decoration:line-through' : ''}">−${fmt(p.amount)}</b>`)).join(''), 'tight') : emptyBox("Bu oyda jarima yo'q", "«Kechikishlarni hisoblash» Face ID belgilarini o'qiydi")}`;
  return { html, mount(el) { el.querySelector('[data-new]').onclick = () => penaltySheet(''); filterMount(el, '/hr/penalties', { e, k, s }); } };
});

// ── Org Struktura (CRM: state.orgChart — {id, parentId, title, employeeId, manualName}) ──
route('/hr/org', async () => {
  const org = store.state.orgChart || []; const can = ['admin', 'hr'].includes(store.cab);
  const byP = {}; org.forEach(n => (byP[n.parentId || ''] ||= []).push(n));
  const walk = (p, dep) => (byP[p] || []).flatMap(n => [[n, dep], ...walk(n.id, dep + 1)]);
  const nodes = walk('', 0);
  const html = `${tophead('Tashkiliy tuzilma', "Asosiy rahbardan har bir pozitsiyagacha", can ? iconbtn('plus', "Lavozim qo'shish", '', false, 'data-root') : '')}
    ${nodes.length ? card(nodes.map(([n, dep]) => { const nm = n.employeeId ? empName(n.employeeId) : (n.manualName || "Bo'sh o'rin"); return `<div style="padding-left:${dep * 16}px">${row(avatar(nm, 36), nm, n.title || '', '', n.employeeId ? `#/hr/emp/${encodeURIComponent(n.employeeId)}` : '')}</div>`; }).join(''), 'tight')
      : emptyBox('Tashkiliy tuzilma hali yaratilmagan', 'Eng yuqori lavozimdan (masalan, Bosh direktor) boshlang', 'file', can ? btn("Asosiy rahbar qo'shish", 'plus', 'p', 'data-root') : '')}`;
  return { html, mount(el) {
    el.querySelectorAll('[data-root]').forEach(rb => rb.onclick = () => sheet(`<h3>Asosiy rahbar</h3>${field('Lavozim', 'id="tt" placeholder="Bosh direktor"')}${select('Xodim', [['', "Bo'sh o'rin"], ...emps().map(x => [x.id, x.name])], '', 'id="em"')}<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, { onMount: (s2, close) => {
      s2.querySelector('[data-x]').onclick = close;
      s2.querySelector('[data-ok]').onclick = async ev => { const title = s2.querySelector('#tt').value.trim(); if (!title) return toast('Lavozimni yozing', true); const b = ev.currentTarget; b.disabled = true;
        const next = [...org, { id: 'org' + Date.now(), parentId: null, title, employeeId: s2.querySelector('#em').value || null, manualName: '' }];
        try { const r = await api('/api/state', { method: 'PATCH', body: { orgChart: next } }); store.state.orgChart = r?.state?.orgChart || next; close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); b.disabled = false; } };
    } }));
  } };
});

// ── Face ID: «Davomat sozlamalari» → Xodimlar (CRM: /api/face-attendance/faces — har bir faol xodim, state none|pending|approved|rejected) ──
route('/hr/faces', async () => {
  const d = await api('/api/face-attendance/faces');
  const faces = d.faces || [];
  const n = st => faces.filter(f => (f.state || 'none') === st).length;
  const ST = { approved: ['Tasdiqlangan', C.ok, T.ok], pending: ['Kutmoqda', C.warn, T.warn], rejected: ['Rad etilgan', C.bad, T.bad], none: ["Namuna yo'q", C.muted, T.grey] };
  const schedOf = id => { const e = (store.state.hrEmployees || []).find(x => x.id === id) || {}; const sc = e.schedule || {}; return [e.department || roleL(e.role), sc.start ? `${sc.start}–${sc.end || ''}` : ''].filter(Boolean).join(' · '); };
  const kc = (l, v, sub = '') => `<div class="g" style="border-radius:18px;padding:12px"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${esc(l)}</div><div class="h" style="font-size:20px;font-weight:700">${v}</div><div style="font-size:11.5px;color:${C.brand};font-weight:600">${esc(sub)}</div></div>`;
  const order = { pending: 0, approved: 1, rejected: 2, none: 3 };
  const list = [...faces].sort((x, y) => (order[x.state || 'none'] ?? 9) - (order[y.state || 'none'] ?? 9));
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start"><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><a href="#/hr/face-settings" style="flex:1;min-width:0;color:${C.navy}"><div style="font-size:13px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Davomat sozlamalari · tasdiq faqat admin</div><div style="font-size:19px;font-weight:700">Yuz namunalari</div></a>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${kc('Tasdiqlangan', n('approved'))}${kc('Kutmoqda', n('pending'), 'admin tasdiqlaydi')}</div>
    ${faces.length ? `<section class="g" style="border-radius:20px;padding:14px">${list.map(f => wrow(esc(f.name || '—'), esc(schedOf(f.id) || '—'), esc((ST[f.state || 'none'] || ST.none)[0]), `data-f="${esc(f.id)}" role="button" tabindex="0" style="cursor:pointer"`)).join('')}</section>` : empty("Faol xodim yo'q")}
    <div style="font-size:12.5px;color:#33415C;line-height:1.45">Face ID avtomatik. Qo'lda tasdiq/belgi faqat admin — sabab va tarix bilan. HR faqat ko'radi. <button type="button" data-link style="color:${C.brand};font-weight:700">Xodimlar uchun havola ›</button></div></div>`;
  return { html, mount(el) {
    const rv = async (id, decision, msg) => { try { await api(`/api/face-attendance/faces/${encodeURIComponent(id)}/review`, { method: 'POST', body: { decision } }); toast(msg); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } };
    el.querySelectorAll('[data-f]').forEach(r => r.onclick = () => { const f = faces.find(x => String(x.id) === r.dataset.f); if (!f) return; const st = f.state || 'none';
      const acts = st === 'pending' ? [['Rasm', 'ph', C.navy], ['Tasdiqlash', 'ok', C.ok], ['Rad etish', 'no', C.bad]] : st === 'approved' || st === 'rejected' ? [['Rasm', 'ph', C.navy], ['Qayta olish', 'rs', C.brand]] : [];
      sheet(`<h3>${esc(f.name || '—')}</h3><div style="font-size:13px;color:${C.muted}">${esc(schedOf(f.id) || '—')} · ${esc((ST[st] || ST.none)[0])}</div>${acts.length ? `<div style="display:flex;gap:8px">${acts.map(([t, k, c]) => `<button type="button" class="btn s sm" data-a="${k}" style="flex:1;color:${c}">${t}</button>`).join('')}</div>` : `<div style="font-size:13px;color:${C.muted}">Xodim ilovada yuzini ro'yxatdan o'tkazgach shu yerda ko'rinadi</div>`}`, { onMount: (s2, close) => s2.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { close(); const k = b.dataset.a;
        if (k === 'ok') rv(f.id, 'approve', 'Tasdiqlandi'); else if (k === 'no') rv(f.id, 'reject', 'Rad etildi');
        else if (k === 'rs') { if (await confirmSheet('Namunani qayta olish', "Joriy yuz namunasi o'chiriladi — xodim ilovada yuzini qaytadan ro'yxatdan o'tkazadi.", "O'chirish", true)) rv(f.id, 'reset', "Namuna o'chirildi"); }
        else (await import('./hrflow.js')).facePhoto(f); }) }); });
    el.querySelector('[data-link]').onclick = async () => (await import('./hrflow.js')).faceLink();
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
const myEmp = () => { const u = store.user || {}; const lg = String(u.email || '').toLowerCase(); const ph = String(u.phone || '').replace(/\D/g, '').slice(-9);
  return (store.state.hrEmployees || []).find(e => (e.login && e.login.toLowerCase() === lg) || (ph && String(e.phone || '').replace(/\D/g, '').slice(-9) === ph)); };
const note = t => `<div style="font-size:12.5px;color:${C.muted};text-align:center;line-height:1.45">${esc(t)}</div>`;
route('/my-penalties', async ({ q }) => {
  const d0 = new Date(); const prevD = new Date(d0.getFullYear(), d0.getMonth() - 1, 1);
  const which = q.m === 'prev' ? 'prev' : 'cur'; const base = which === 'prev' ? prevD : d0;
  const cap = n => n.charAt(0).toUpperCase() + n.slice(1);
  const me = myEmp();
  const d = await api(`/api/penalties/me?month=${monthKey(base)}`).catch(e => ({ error: e.message }));
  const list = (d.penalties || []).filter(p => !me || p.employeeId === me.id);
  const act = list.filter(p => p.status !== 'cancelled');
  const total = act.reduce((s, p) => s + Number(p.amount || 0), 0); const late = act.filter(p => p.kind === 'late').length;
  const html = `${backhead('Jarimalarim')}${seg([['cur', cap(monthName(d0.getMonth()))], ['prev', cap(monthName(prevD.getMonth()))]], which, 'm')}
    ${statCard('', [statBox('Jami', d.error ? '—' : `${fmt(total)} so'm`, total ? C.bad : C.navy), statBox('Kechikish', d.error ? '—' : `${late} ta`, late ? C.warn : C.navy)])}
    ${d.error ? empty(d.error) : list.length ? card(list.map(p => row(tile('alert', p.status === 'cancelled' ? C.muted : C.bad, p.status === 'cancelled' ? T.grey : T.bad, 34), p.kind === 'late' ? `Kechikish${p.minutes ? ` · ${p.minutes} daq` : ''}` : p.reason || 'Jarima', `${dateLabel(p.date)}${p.status === 'cancelled' ? ' · bekor qilingan' : ''}`, `<b style="color:${p.status === 'cancelled' ? C.muted : C.bad};${p.status === 'cancelled' ? 'text-decoration:line-through' : ''}">−${fmt(p.amount)}</b>`)).join(''), 'tight') : empty("Bu oyda jarima yo'q", 'trophy')}
    ${note('Kechikish Face ID belgilaridan avtomatik hisoblanadi')}`;
  return { nobar: true, html, mount: el => el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => go('/my-penalties?m=' + b.dataset.m, true)) };
});

// ── Ruxsat so'rash (xodim) ──────────────────────────────────────────────────
// /api/leaves/me — xodim o'zi uchun «kutilmoqda» so'rov yuboradi (rahbarlarga botda tugmali xabar boradi).
route('/leave', async ({ q }) => {
  const mode = q.t === 'h' ? 'h' : 'd'; const me = myEmp();
  const kinds = [['shaxsiy', 'Shaxsiy sabab'], ['tatil', "Ta'til"], ['kasallik', 'Kasallik'], ['boshqa', 'Boshqa']];
  const h = await api('/api/leaves/me').catch(e => ({ error: e.message }));
  const mine = [...(h.pending || []), ...(h.requests || []).filter(r => r.status !== 'pending')].slice(0, 10);
  const SL = { approved: ['Tasdiqlandi', C.ok, T.ok], rejected: ['Rad etildi', C.bad, T.bad], cancelled: ['Bekor qilingan', C.muted, T.grey], pending: ['Kutilmoqda', C.warn, T.warn] };
  const md = d => { const x = new Date(d); return isNaN(x) ? d : `${x.getDate()}-${monthName(x.getMonth())}`; };
  const ICS = { approved: 'check', rejected: 'x', cancelled: 'x', pending: 'clock' };
  const dur = r => r.hours ? `${r.hours} soat` : `${r.days || 1} kun`;
  const hist = mine.map(r => row(tile(ICS[r.status] || 'cal', (SL[r.status] || [])[1] || C.brand, (SL[r.status] || [])[2] || T.brand, 36), `${md(r.from)} · ${dur(r)}`, [SL[r.status]?.[0], r.decidedBy].filter(Boolean).join(' · '), pill(...({ approved: ['Tasdiq', C.ok, T.ok], rejected: ['Rad', C.bad, T.bad] }[r.status] || SL[r.status] || [r.status, C.muted, T.grey])))).join('');
  const bot = 'https://t.me/mavriy_bot?start=leave';
  const WDN = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
  const dl = v => { const x = new Date(v + 'T00:00:00'); return isNaN(x) ? '—' : `${x.getDate()}-${monthName(x.getMonth())}, ${WDN[x.getDay()]}`; };
  const tmr = iso(new Date(Date.now() + 864e5));
  const lab = (l, inner) => `<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">${l}${inner}</label>`;
  const box = (ic, inner) => `<span style="position:relative;display:flex;align-items:center;gap:10px;height:50px;box-sizing:content-box;padding:0 14px;border-radius:16px;background:rgba(255,255,255,.8);border:1px solid rgba(22,35,59,.10)"><span style="color:${C.muted};display:flex">${svg(ic, 18)}</span>${inner}</span>`;
  const inp = 'flex:1;min-width:0;width:100%;border:0;outline:0;background:transparent;font-size:15px;color:#16233B;font-weight:500';
  const html = `${backhead("Ruxsat so'rash")}${seg([['d', 'Kunlik'], ['h', 'Soatlik']], mode, 't')}
    ${mode === 'h' ? `${card(`<div style="font-size:14px;line-height:1.5;color:${C.muted}">Soatlik ruxsat CRM'da hali yo'q — hozircha faqat kunlik ruxsat so'rash mumkin. Bir necha soatga chiqish kerak bo'lsa, rahbaringiz bilan kelishing.</div>`)}`
    : `${lab('Sana', box('cal', `<span data-fl style="${inp}">${dl(tmr)}</span><input id="fr" type="date" value="${tmr}" min="${iso()}" aria-label="Sana" style="position:absolute;inset:0;opacity:0;width:100%;height:100%">`))}
    ${lab('Muddat', box('clock', `<input id="dy" type="number" min="1" max="90" value="1" inputmode="numeric" aria-label="Muddat (kun)" style="${inp};flex:0 0 auto;width:1.4ch;text-align:left"><span style="${inp};padding-left:4px">kun</span>`))}
    ${lab('Sabab', `<textarea id="rs" aria-label="Sabab" placeholder="Oilaviy marosim" style="height:96px;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.8);border:1px solid rgba(22,35,59,.10);font-size:15px;color:#16233B;resize:none;font-weight:400"></textarea>`)}
    <input type="hidden" id="kd" value="shaxsiy">`}
    ${card(`<h2 style="margin:0;font-size:16px;font-weight:700">Oldingi so'rovlar</h2>` + (h.error ? `<div style="font-size:13px;color:${C.muted}">So'rovlar tarixi botda ko'rinadi (@mavriy_bot → Ruxsat so'rash)</div>` : hist || `<div style="font-size:13px;color:${C.muted};padding:6px 0">Hali so'rov yo'q</div>`), 'tight', 'gap:4px;border-radius:24px;padding:14px')}
    <div style="height:70px"></div>
    <div style="position:fixed;left:50%;transform:translateX(-50%);width:min(100%,520px);box-sizing:border-box;padding:0 16px;bottom:calc(var(--safe-b) + 26px);z-index:5">${mode === 'd' ? btn('Yuborish', 'send', 'p', 'data-ok') : `<a class="btn p" href="${bot}" target="_blank" rel="noopener">${svg('send', 18)}Botda ruxsat so'rash</a>`}</div>`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/leave' + (b.dataset.t === 'h' ? '?t=h' : ''), true));
    const fr = el.querySelector('#fr'); if (fr) fr.onchange = () => { el.querySelector('[data-fl]').textContent = dl(fr.value); };
    const ok = el.querySelector('[data-ok]'); if (!ok) return;
    ok.onclick = async () => {
      const from = el.querySelector('#fr').value; const days = Math.max(1, Math.min(90, Number(el.querySelector('#dy').value) || 1)); const reason = el.querySelector('#rs').value.trim();
      if (reason.length < 3) return toast('Sababni yozing', true);
      const to = iso(new Date(new Date(from + 'T00:00:00').getTime() + (days - 1) * 864e5));
      ok.disabled = true;
      try { await api('/api/leaves/me', { method: 'POST', body: { kind: el.querySelector('#kd').value, from, to, reason } }); toast("So'rov yuborildi — HR javobini kuting"); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (e) { ok.disabled = false; if (/ruxsat yo'q/i.test(e.message)) { toast("So'rov bot orqali yuboriladi"); window.open(bot, '_blank'); } else toast(e.message, true); }
    };
  } };
});

// ── Profil ──────────────────────────────────────────────────────────────────
const pm = (ic, t, h, attrs = '') => row(tile(ic, C.navy, 'rgba(22,35,59,0.07)', 34), t, '', chev(), h, attrs);
route('/profile', async () => {
  const u = store.user; const full = ['admin', 'rop'].includes(store.cab);
  const done = 20 + (u.avatar ? 10 : 0) + (u.name && u.email ? 20 : 0) + (u.phone ? 15 : 0) + (u.location ? 20 : 0) + (u.bio ? 15 : 0); // CRM calcProfileCompletion
  const html = `${backhead('Profil')}
    <div style="display:flex;align-items:center;gap:12px">${avatar(u.name, 60, { src: u.avatar })}<div style="flex:1"><div style="font-size:18px;font-weight:700">${esc(u.name)}</div><div style="font-size:13px;color:${C.muted}">${esc(CAB_NAMES[store.cab] || '')}</div><div style="font-size:12.5px;color:${done >= 100 ? C.ok : C.brand};font-weight:600;margin-top:2px">Profil to'ldirilgan: ${done}%</div></div></div>
    <div class="lbl">Profil</div>
    ${card(pm('note', 'Profilni tahrirlash', '#/profile/edit') + pm('wallet', 'Mening maoshim', '#/salary') + pm('bell', 'Bildirishnomalar', '#/profile/notifs'), 'tight')}
    <div class="lbl">Xavfsizlik · Muloqot · Kuzatuv</div>
    ${card(pm('lock', 'Parol', '#/profile/password') + pm('mobile', 'Sessiyalar', '#/profile/sessions') + pm('chat', "Qo'llab-quvvatlash", '#/support') + (full ? pm('users', 'Maqsaddoshlar suhbati', '#/profile/peers') + pm('chart', "O'quvchi faoliyati", '#/profile/activity') : ''), 'tight')}
    <div class="lbl">Qo'shimcha</div>
    ${card(pm('fingerprint', 'Mening kunim (Face ID)', '#/myday') + pm('alert', 'Jarimalarim', '#/my-penalties') + pm('cal', "Ruxsat so'rash", '#/ruxsat'), 'tight')}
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

route('/profile/edit', async ({ q }) => {
  const u = store.user; const ed = q.e || '';
  const ROLE_U = { admin: 'Admin', rop: 'ROP', sales_manager: 'Sotuv menejeri', teacher: "O'qituvchi", yordamchi: 'Yordamchi ustoz', hr: 'HR', boshliq: 'Boshliq', boshqaruvchi: 'Boshqaruvchi', administrator: 'Administrator', targetolog: 'Targetolog', employee: 'Xodim' };
  // CRM calcProfileCompletion bilan bir xil vaznlar (Bildirishnomalar +10% doim bajarilgan)
  const checks = [['Akkaunt yaratildi', 10, true], ['Rasm yuklash', 10, !!u.avatar], ["Shaxsiy ma'lumotlar", 20, !!(u.name && u.email)], ['Telefon raqami', 15, !!u.phone], ['Manzil', 20, !!u.location], ['Bio', 15, !!u.bio]];
  const pct = checks.reduce((s, c) => s + (c[2] ? c[1] : 0), 10);
  const hd = (t, k) => `<div class="sect"><h2>${esc(t)}</h2>${ed === k ? '' : `<button type="button" data-ed="${k}">Tahrirlash</button>`}</div>`;
  const personal = ed === 'p' ? `${hd("Shaxsiy ma'lumotlar", 'p')}${field('Ism familiya', 'id="nm"', u.name)}${field('Telefon', 'id="ph" inputmode="tel"', u.phone)}${area('Bio', 'id="bio" rows="3"', u.bio)}`
    : `${hd("Shaxsiy ma'lumotlar", 'p')}${kv('Ism familiya', u.name || '—')}${kv('Email', u.email || '—')}${kv('Telefon', maskPhone(u.phone) || '—')}${kv('Rol', ROLE_U[u.role] || CAB_NAMES[store.cab] || u.role || '—')}${kv("Ro'yxatdan o'tgan", u.createdAt ? iso(new Date(u.createdAt)) : '—')}${u.bio ? kv('Bio', u.bio) : ''}`;
  const addr = ed === 'a' ? `${hd('Manzil', 'a')}${field('Shahar', 'id="lc"', u.location)}` : `${hd('Manzil', 'a')}${kv('Shahar', u.location || '—')}`;
  const html = `${backhead('Profilni tahrirlash')}
    ${card(`<div style="display:flex;align-items:center;gap:14px">${avatar(u.name, 70, { src: u.avatar })}<div style="flex:1;display:flex;flex-direction:column;gap:6px"><label class="btn p sm" style="width:100%;cursor:pointer">Rasm tanlash<input type="file" accept="image/*" hidden data-file></label><a class="btn s sm" style="width:100%" href="#/profile/avatars">Jamoa avatarlari</a><span style="font-size:11.5px;color:${C.muted}">30 ta tayyor avatar yoki o'z rasmingiz</span></div></div>`)}
    ${card(personal, '', 'gap:8px')}${card(addr, '', 'gap:8px')}
    ${ed ? `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-cancel')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>` : ''}
    ${card(`<div class="sect"><h2>Profilni to'ldiring</h2>${pill(pct + '%', pct >= 100 ? C.ok : C.brand, pct >= 100 ? T.ok : T.brand)}</div>${bar(pct, pct >= 100 ? C.ok : C.brand)}${checks.map(([l, w, done]) => `<div style="display:flex;align-items:center;gap:10px;padding:6px 0"><span style="width:22px;height:22px;border-radius:11px;display:grid;place-items:center;background:${done ? C.ok : 'rgba(22,35,59,.08)'};color:#fff">${done ? svg('check', 13, 3) : ''}</span><span style="flex:1;font-size:14px;${done ? `color:${C.muted};text-decoration:line-through` : ''}">${esc(l)}</span><span style="font-size:12.5px;font-weight:700;color:${done ? C.ok : C.brand}">+${w}%</span></div>`).join('')}`, '', 'gap:6px')}`;
  return { nobar: true, html, mount(el) {
    el.querySelector('[data-file]').onchange = async e => { const f = e.target.files[0]; if (!f) return; try { await uploadAvatar(await resizeImage(f, 400)); toast('Rasm yangilandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); } };
    el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => go('/profile/edit?e=' + b.dataset.ed, true));
    el.querySelector('[data-cancel]') && (el.querySelector('[data-cancel]').onclick = () => go('/profile/edit', true));
    el.querySelector('[data-ok]') && (el.querySelector('[data-ok]').onclick = async ev => { const v = s => el.querySelector(s)?.value.trim();
      const body = ed === 'p' ? { name: v('#nm'), phone: v('#ph'), bio: v('#bio') } : { location: v('#lc') };
      if (ed === 'p' && !body.name) return toast('Ism familiyani kiriting', true);
      const b = ev.currentTarget; b.disabled = true;
      try { await api('/api/auth/me', { method: 'PATCH', body }); await loadMe(); toast('Saqlandi'); go('/profile/edit', true); } catch (err) { toast(err.message, true); b.disabled = false; } });
  } };
});
async function uploadAvatar(dataUrl) { await api('/api/auth/avatar', { method: 'POST', body: { dataUrl } }); await loadMe(); }
function resizeImage(file, size) {
  return new Promise((res, rej) => { const img = new Image(); img.onload = () => { const c = document.createElement('canvas'); c.width = c.height = size; const s = Math.min(img.width, img.height); c.getContext('2d').drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, size, size); res(c.toDataURL('image/webp', .88)); }; img.onerror = () => rej(new Error("Rasm o'qilmadi")); img.src = URL.createObjectURL(file); });
}

// Jamoa avatarlari (CRM bilan bir xil yangi v2 to'plam; ro'yxat serverdan)
let TEAM_LIST = null;
route('/profile/avatars', async ({ q }) => {
  if (!TEAM_LIST) { try { TEAM_LIST = await (await fetch('/api/auth/team-avatars')).json(); } catch (_) { TEAM_LIST = { m: [], f: [] }; } }
  const cur = store.user.avatar || '';
  const curId = (String(cur).match(/\/images\/team\/v2\/([mf]\d\d)\.webp/) || [])[1] || '';
  const oldSex = (String(cur).match(/\/images\/team\/([mf])\d\d\.webp/) || [])[1] || '';
  const sex = q.g === 'f' || q.g === 'm' ? q.g : (curId[0] || oldSex || 'm');
  const ids = TEAM_LIST[sex] || [];
  const sel = q.p || (curId && curId[0] === sex ? curId : '');
  const html = `${backhead('Jamoa avatarlari')}
    <div style="display:flex;align-items:center;gap:14px"><div style="width:84px;height:84px;border-radius:42px;overflow:hidden;box-shadow:0 0 0 3px #fff,0 6px 18px rgba(39,81,159,.30);background:#E8EEF8">${sel ? `<img src="/images/team/v2/${sel}.webp" alt="" style="width:100%;height:100%;object-fit:cover">` : cur ? `<img src="${esc(cur)}" alt="" style="width:100%;height:100%;object-fit:cover">` : ''}</div><div style="flex:1"><div style="font-size:16px;font-weight:700">Tanlangan avatar</div><div style="font-size:12.5px;color:${C.muted};margin-top:2px">CRM, Jamoa App va chatlarda shu rasm ko'rinadi</div></div></div>
    ${seg([['m', `Yigitlar · ${TEAM_LIST.m.length}`], ['f', `Qizlar · ${TEAM_LIST.f.length}`]], sex, 'g')}
    ${card(`<div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px 10px;justify-items:center">${ids.map(n => `<button type="button" data-p="${n}" aria-label="Avatar ${n}" aria-pressed="${n === sel}" style="position:relative;width:74px;height:74px;border-radius:37px;background:#E8EEF8;${n === sel ? 'box-shadow:0 0 0 3px #fff,0 0 0 5px #27519F' : 'box-shadow:0 2px 8px rgba(22,35,59,.12)'}"><img src="/images/team/v2/${n}.webp" alt="" loading="lazy" style="width:100%;height:100%;border-radius:37px;object-fit:cover">${n === sel ? `<span style="position:absolute;right:-2px;bottom:-2px;width:24px;height:24px;border-radius:12px;background:#27519F;color:#fff;display:flex;align-items:center;justify-content:center;border:2px solid #fff">${svg('check', 14, 3)}</span>` : ''}</button>`).join('')}</div>`)}
    ${btn('Saqlash', 'check', 'p', `data-ok ${sel ? '' : 'disabled'}`)}
    <div style="text-align:center;font-size:12px;color:${C.muted}">Yoki o'z rasmingizni yuklang — Profil → Rasm yuklash</div>`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => go(`/profile/avatars?g=${b.dataset.g}${sel ? '&p=' + sel : ''}`, true));
    el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go(`/profile/avatars?g=${sex}&p=${b.dataset.p}`, true));
    el.querySelector('[data-ok]').onclick = async e => { e.target.disabled = true; try { await uploadAvatar(`/images/team/v2/${sel}.webp`); toast('Avatar saqlandi ✓'); go('/profile', true); } catch (err) { toast(err.message, true); e.target.disabled = false; } };
  } };
});

route('/profile/password', async () => ({ nobar: true, html: `${backhead('Parol')}${ifield('Joriy parol', 'lock', 'type="password" id="cp" autocomplete="current-password"')}${ifield('Yangi parol', 'lock', 'type="password" id="np" autocomplete="new-password"')}${ifield('Yangi parolni takrorlang', 'lock', 'type="password" id="np2" autocomplete="new-password"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`,
  mount(el) { el.querySelector('[data-ok]').onclick = async () => {
    const n = el.querySelector('#np').value; if (n.length < 6) return toast("Kamida 6 ta belgi", true); if (n !== el.querySelector('#np2').value) return toast('Parollar mos emas', true);
    try { await api('/api/auth/change-password', { method: 'POST', body: { currentPassword: el.querySelector('#cp').value, newPassword: n } }); toast("Parol o'zgartirildi"); history.back(); } catch (e) { toast(e.message, true); }
  }; } }));

route('/profile/sessions', async () => {
  const d = await api('/api/auth/sessions');
  const br = s => /edg\//i.test(s) ? 'Edge' : /opr\/|opera/i.test(s) ? 'Opera' : /yabrowser/i.test(s) ? 'Yandex' : /samsungbrowser/i.test(s) ? 'Samsung' : /chrome|crios/i.test(s) ? 'Chrome' : /firefox|fxios/i.test(s) ? 'Firefox' : /safari/i.test(s) ? 'Safari' : 'Brauzer';
  const os = s => /iphone/i.test(s) ? 'iPhone' : /ipad/i.test(s) ? 'iPad' : /android/i.test(s) ? 'Android' : /windows/i.test(s) ? 'Windows' : /mac os|macintosh/i.test(s) ? 'Mac' : /linux/i.test(s) ? 'Linux' : 'Qurilma';
  const list = (d.sessions || []).slice().sort((a, b) => (b.isCurrent - a.isCurrent) || new Date(b.lastSeen || b.createdAt) - new Date(a.lastSeen || a.createdAt));
  // Sessiyada shahar saqlanmaydi (faqat IP) — shuning uchun IP ko'rsatiladi
  const more = list.length - 6;
  const html = `${backhead('Sessiyalar')}${card(list.slice(0, 6).map(s => { const u = s.userAgent || '';
    return row(tile(/iphone|android|ipad/i.test(u) ? 'mobile' : 'board', s.isCurrent ? C.ok : C.brand, s.isCurrent ? T.ok : T.brand, 36), `${br(u)} · ${os(u)}`, s.isCurrent ? `Joriy sessiya${s.ip ? ' · ' + s.ip : ''}` : `${dateLabel(s.lastSeen || s.createdAt)}${s.ip ? ' · ' + s.ip : ''}`,
      s.isCurrent ? `<span style="font-size:12.5px;font-weight:700;color:${C.ok}">Hozir</span>` : `<button type="button" data-del="${esc(s.id)}" style="font-size:13.5px;font-weight:700;color:${C.bad};padding:6px 4px">Chiqarish</button>`); }).join('') || `<div style="font-size:13px;color:${C.muted}">Sessiya yo'q</div>`, 'tight')}${more > 0 ? `<button type="button" data-delall class="btn s" style="width:100%">Boshqa ${more} ta sessiyani ham chiqarish</button>` : ''}`;
  return { nobar: true, html, mount(el) {
    el.querySelector('[data-delall]') && (el.querySelector('[data-delall]').onclick = async () => { try { await api('/api/auth/sessions/others', { method: 'DELETE' }); toast('Boshqa sessiyalar yopildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } });
    el.querySelectorAll('[data-del]').forEach(b => b.onclick = async () => { b.disabled = true; try { await api(`/api/auth/sessions/${encodeURIComponent(b.dataset.del)}`, { method: 'DELETE' }); toast('Sessiya yopildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); b.disabled = false; } });
  } };
});

// CRM'da xodim ↔ qo'llab-quvvatlash chat API'si yo'q (faqat o'quvchi ilovasidagi demo «support» thread bor).
// Shu sababli suhbat ko'rinishi: yuborish @mavr_support Telegram chatini matn bilan ochadi; xabarlar tarixi saqlanmaydi.
route('/support', async () => {
  // Yuborilgan xabarlar shu qurilmada saqlanadi (javob Telegram'da @mavr_support'dan keladi)
  const KEY = 'mv_support_log'; let log = []; try { log = JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { log = []; }
  const hm = v => { const d = tk(v); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const bub = (t, mine, time = '') => `<div style="display:flex;justify-content:${mine ? 'flex-end' : 'flex-start'}"><div style="max-width:82%;padding:10px 12px;border-radius:18px;background:${mine ? C.brand : 'rgba(255,255,255,.88)'};color:${mine ? '#fff' : C.navy};font-size:14px;line-height:1.4;box-shadow:0 2px 8px rgba(22,35,59,.06)">${esc(t)}${time ? `<div style="font-size:10.5px;opacity:.7;text-align:right;margin-top:3px">${esc(time)}</div>` : ''}</div></div>`;
  const html = `${backhead("Qo'llab-quvvatlash")}
    <div data-chat style="display:flex;flex-direction:column;gap:8px;padding-bottom:70px">${bub('Assalomu alaykum! Qanday yordam kerak?', false)}${log.slice(-40).map(m => bub(m.t, true, m.h)).join('')}</div>
    <div style="position:fixed;left:50%;transform:translateX(-50%);width:min(100%,520px);box-sizing:border-box;padding:0 16px;bottom:calc(var(--safe-b) + 26px);display:flex;gap:8px;align-items:center;z-index:5"><label class="g" style="flex:1;height:50px;border-radius:16px;display:flex;align-items:center;padding:0 14px"><input type="text" data-msg placeholder="Xabar yozing..." aria-label="Xabar" style="flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:15px"></label><button type="button" data-send aria-label="Yuborish" style="width:50px;height:50px;border-radius:16px;background:${C.brand};color:#fff;display:flex;align-items:center;justify-content:center">${svg('send', 20)}</button></div>`;
  return { nobar: true, html, mount(el) {
    const ta = el.querySelector('[data-msg]');
    const send = () => { const t = ta.value.trim(); if (!t) return ta.focus(); const h = hm(new Date());
      el.querySelector('[data-chat]').insertAdjacentHTML('beforeend', bub(t, true, h));
      log.push({ t, h }); try { localStorage.setItem(KEY, JSON.stringify(log.slice(-40))); } catch { /* joy yo'q */ }
      window.open('https://t.me/mavr_support?text=' + encodeURIComponent(t), '_blank'); ta.value = ''; toast("Telegram'da @mavr_support ochildi — javob o'sha yerga keladi"); };
    el.querySelector('[data-send]').onclick = send; ta.onkeydown = e => { if (e.key === 'Enter') send(); };
  } };
});

export { penaltySheet, leaveSheet, emps, roleL, empName };
