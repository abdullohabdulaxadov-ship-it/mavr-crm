// Mavr Jamoa — 2+6 (J2-TwoSix, J2-TwoSixCard), Sertifikat (J2-AsstCerts, J2-CertPick),
// Kitob puli (J2-BookMoney) va Qabulxona bosh sahifasi (J2-RecHome). Desktop bilan bir xil API va qoidalar.
import { route, store, api, esc, toast, sheet, go, tk } from '../core.js';
import { tophead, backhead, subhead, card, chips, btn, empty, iconbtn, chev, C, T, wirehead } from '../ui.js';

const TS = window.MAVR_TWOSIX;
const MENU = window.MAVR_ROLE_MENU;
const roleKey = () => MENU.roleKeyOf(store.user);
const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const d8 = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}.${m[2]}.${m[1]}` : '—'; };
const MONTHS = ['2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04'];
const MONTH_L = ['Noyabr', 'Dekabr', 'Yanvar', 'Fevral', 'Mart', 'Aprel'];
const bell = iconbtn('bell', 'Bildirishnomalar', '#/notif');
const svgBack = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
// Kanvas J2 qatori: chap matn, o'ng qiymat, past chiziq
const line = (l, r, href = '', rc = '') => { const inner = `<span style="flex:1;font-size:14px;color:${C.navy}">${esc(l)}</span><span style="font-size:13.5px;font-weight:700;${rc ? 'color:' + rc : ''}">${r}</span>`;
  return href ? `<a href="${href}" style="display:flex;align-items:center;gap:8px;min-height:44px;border-bottom:1px solid rgba(22,35,59,.07);color:${C.navy}">${inner}<span style="color:${C.muted}">›</span></a>` : `<div style="display:flex;align-items:center;gap:8px;min-height:44px;border-bottom:1px solid rgba(22,35,59,.07)">${inner}</div>`; };
const h3 = t => `<div style="font-size:16px;font-weight:800;color:${C.navy}">${esc(t)}</div>`;

let cache = null;
async function list(cat = '') { cache = await api('/api/twosix/list?' + new URLSearchParams({ category: cat })); return cache; }

// ── J2-TwoSix ───────────────────────────────────────────────────────────────
route('/twosix', async ({ q }) => {
  const cat = TS.CATEGORY_IDS.includes(q.t) ? q.t : '';
  const d = await list(cat);
  const risk = d.items.filter(i => i.risk).length;
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:' + C.navy;
  const wl = (l, v, h, sub = '') => `<a href="${h}" style="${R}"><span>${esc(l)}${sub ? `<div style="font-size:11.5px;color:#4A5873">${esc(sub)}</div>` : ''}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${esc(String(v ?? 0))} <span style="color:#9AA6BD">›</span></b></a>`;
  const chip = c => `<button type="button" data-t="${c.id || 'all'}" style="flex:none;border:0;cursor:pointer;white-space:nowrap;padding:7px 11px;border-radius:12px;font:700 12px Inter,system-ui,sans-serif;background:${(c.id || '') === cat ? '#16233B' : 'rgba(255,255,255,.7)'};color:${(c.id || '') === cat ? '#FFFFFF' : '#33415C'}">${esc(c.label)}</button>`;
  const html = `<style>.j2ts>a:last-child{border-bottom:none!important}</style><div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('2+6 dasturi', `Toifa: ${(TS.CATEGORIES.find(c => c.id === cat) || TS.CATEGORIES[0]).label} ▾ · Kanban | Jadval`, bell)}
    <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${TS.CATEGORIES.map(chip).join('')}</div>
    <section class="g j2ts" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Bosqichlar</b>${TS.STAGES.map(st => wl(st.label, d.counts[st.id], `#/twosix/list?st=${st.id}&t=${cat}`)).join('')}</section>
    <section class="g j2ts" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Xavf · 70% qoidasi</b>${wl('3-oyga subsidiya xavfida', risk, `#/twosix/list?risk=1&t=${cat}`, '1–2-oy Face ID davomati 70% dan past → 3-oydan subsidiya 0')}</section>
    <a href="#/twosix/list?t=${cat}" style="display:block;text-align:center;padding:12px;border-radius:14px;background:rgba(39,81,159,.1);color:#27519F;font-weight:700;font-size:13.5px">Jadval koʻrinishi</a></div>`;
  return { html, mount(el) { el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/twosix?t=' + (b.dataset.t === 'all' ? '' : b.dataset.t), true)); } };
});

route('/twosix/list', async ({ q }) => {
  const d = await list(q.t || '');
  let items = d.items;
  if (q.st) items = items.filter(i => i.stage === q.st);
  if (q.risk) items = items.filter(i => i.risk);
  const title = q.st ? TS.STAGE_LABEL[q.st] : q.risk ? '3-oyga xavfda' : '2+6 roʻyxati';
  const html = `${backhead(title)}${items.map(i => `<a href="#/twosix/${encodeURIComponent(i.id)}" class="card g" style="padding:14px 16px;gap:6px;color:${C.navy}">
      <div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:15.5px">${esc(i.name)}</b><span style="font-size:12px;color:${C.muted}">${esc(i.school || '')}</span></div>
      <div style="font-size:13px;color:${C.muted}">Roʻyxat ${d8(i.registeredAt)} · Tasdiq ${d8(i.confirmedAt)}${i.group ? ' · ' + esc(i.group) : ''}</div>
      ${i.paid ? `<div style="font-size:13px;font-weight:700;color:${C.ok}">${fmt(i.paid)} soʻm${i.risk ? ` · <span style="color:${C.bad}">Face ID &lt;70%</span>` : ''}</div>` : ''}</a>`).join('') || empty("Roʻyxat boʻsh", 'rocket')}`;
  return { nobar: true, html };
});

// ── J2-TwoSixCard ───────────────────────────────────────────────────────────
// Face ID ommaviy import (jadval) — /twosix/face (hrV2.js, platformSheet)
const PLATFORM = ['admin', 'qabulxona', 'sotuv'];
route('/twosix/:id', async ({ id }) => {
  const d = await api('/api/twosix/lead/' + encodeURIComponent(id));
  const can = Boolean(MENU.can(roleKey(), 'leads.stage'));
  const dec = d.subsidy?.months.find(m => m.month === new Date().toISOString().slice(0, 7)) || d.subsidy?.months.slice(-1)[0];
  // Kanvas J2-TwoSixCard: sarlavha (maktab · guruh · ustoz / o'quvchi), 2+6 faollashgan sana, To'lovlar (6 oy + Qarz), Davomat (Face ID), Izohlar
  const prof = d.studentId ? await api('/api/students/' + encodeURIComponent(d.studentId)).catch(() => null) : null;
  const ts = prof?.twoSix || null; const act = ts?.activatedAt || '';
  const teacher = (prof?.groups || [])[0]?.teacher || '';
  const box = (l, v) => `<div style="padding:8px;border-radius:12px;background:rgba(39,81,159,.07)"><div style="font-size:11px;color:#4A5873;font-weight:600">${l}</div><b style="font-size:12.5px">${v}</b></div>`;
  const R = (l, v) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span>${esc(l)}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${v}</b></div>`;
  const SEC = (t, inner) => `<section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">${esc(t)}</b>${inner}</section>`;
  const tsBox = d.studentId ? `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:${act ? 'rgba(22,35,59,.05)' : 'rgba(229,72,77,.08)'}"><div style="flex:1;min-width:0"><div style="font-size:12px;color:#4A5873">2+6 faollashgan sana</div><div style="font-weight:700;font-size:14.5px;color:${act ? C.navy : '#B42318'}">${act ? d8(act) : 'Kiritilmagan — oʻqituvchiga hisoblanmaydi'}</div></div>${ts?.canEdit ? `<button type="button" data-tsedit style="height:40px;padding:0 14px;border-radius:12px;border:0;background:#16233B;color:#FFFFFF;font-weight:700;font-size:13.5px;display:flex;align-items:center">${act ? 'Oʻzgartirish' : 'Kiritish'}</button>` : ''}</div>` : '';
  const html = `<style>.scr{gap:12px}</style><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svgBack}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([d.school, d.group, teacher ? 'Ustoz ' + String(teacher).split(' ')[0] : ''].filter(Boolean).join(' · '))}</div><div style="font-size:19px;font-weight:700">${esc(d.name)}</div></div>${bell}</div>
    ${tsBox}
    ${SEC('Toʻlovlar', `<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:6px;margin-top:8px">${MONTHS.map((m, k) => box(MONTH_L[k], d.months?.[m]?.sum ? fmt(d.months[m].sum) : '—')).join('')}</div>${R('Qarz', d.debt == null ? '—' : `<span style="color:${d.debt ? C.bad : C.navy}">${fmt(d.debt)}</span>`)}`)}
    ${SEC('Davomat (Face ID)', R(MONTH_L[MONTHS.indexOf(dec?.month)] || '—', dec ? `${dec.faceLessons ?? '—'} / ${dec.monthLessons} (kalendardan) dars` : '—') + R('70% belgisi', d.subsidy?.rate == null ? '—' : `<span style="color:${d.subsidy.risk ? '#B42318' : C.ok}">${d.subsidy.risk ? 'xavf' : 'yaxshi'}</span>`) + R('Test yechgan', d.test?.byName || d.test?.by || d.test?.score != null ? esc([d.test.byName || d.test.by, d.test.score != null ? d.test.score + ' ball' : ''].filter(Boolean).join(' · ')) : '—'))}
    ${SEC('Izohlar', (d.comments || []).slice(0, 20).map(c => `<div style="font-size:12.5px;color:#33415C;padding:4px 0">${esc(c.text)} · ${esc(c.author || '')} · ${d8(c.createdAt)}</div>`).join('') || '<div style="font-size:12.5px;color:#33415C">—</div>')}
    ${can && d.stage !== 'tolov' ? btn('Bosqichni oʻzgartirish', 'right', 'p', 'data-stg') : ''}
    ${d.studentId && (PLATFORM.includes(roleKey()) || roleKey() === 'admin') ? card(h3('Face ID · qoʻlda belgilash') + (d.faceLog || []).slice(0, 12).map(f => line(d8(f.date), f.source === 'manual' ? `qoʻlda · ${esc(f.reason || '')}` : f.source === 'platform' || f.source === 'import' ? '2+6 platforma' : 'Face ID')).join('')
      + (PLATFORM.includes(roleKey()) ? `<div class="fld"><label>Platformada koʻrilgan dars kuni</label><input class="inp" type="date" id="tsPlatDate" max="${new Date().toISOString().slice(0, 10)}"></div>${btn('Platformadan belgilash', 'check', 's', 'data-plat')}` : '')
      + (roleKey() === 'admin' ? `<div class="fld"><label>Admin: qoʻlda belgi (sabab majburiy)</label><input class="inp" type="date" id="tsFaceDate"></div><div class="fld"><input class="inp" id="tsFaceReason" placeholder="Sabab"></div>${btn('Belgi qoʻyish', 'check', 's', 'data-face')}` : ''), '', 'gap:8px') : ''}
    <a href="#/twosix/face" class="btn s" style="width:100%">Face ID · jadval import (2+6 platforma)</a>`;
  return { html, mount(el) {
    const re = () => dispatchEvent(new HashChangeEvent('hashchange'));
    el.querySelector('[data-tsedit]') && (el.querySelector('[data-tsedit]').onclick = async () => (await import('./students.js')).twoSixDateSheet(d.studentId, act, prof?.today, d.name));
    const pb = el.querySelector('[data-plat]'); if (pb) pb.onclick = async () => { const date = el.querySelector('#tsPlatDate').value; if (!date) return toast('Sanani tanlang', true);
      try { const r = await api('/api/twosix/faceid/platform', { method: 'POST', body: { studentId: d.studentId, dates: [date] } }); toast(r.added ? 'Belgilandi' : 'Bu kunga belgi bor'); re(); } catch (e) { toast(e.message, true); } };
    const fb = el.querySelector('[data-face]'); if (fb) fb.onclick = async () => { const date = el.querySelector('#tsFaceDate').value, reason = el.querySelector('#tsFaceReason').value.trim(); if (!date || !reason) return toast('Sana va sabab majburiy', true);
      try { await api('/api/twosix/faceid/manual', { method: 'POST', body: { studentId: d.studentId, date, reason } }); toast('Belgi qoʻyildi'); re(); } catch (e) { toast(e.message, true); } };
    el.querySelector('[data-stg]') && (el.querySelector('[data-stg]').onclick = () => sheet(`<h3>Bosqich</h3>${TS.STAGES.filter(s => s.id !== 'tolov').map(s => `<button type="button" class="opt ${s.id === d.stage ? 'on' : ''}" data-s="${s.id}"><span style="flex:1">${esc(s.label)}</span></button>`).join('')}`, {
      onMount: (s, close) => s.querySelectorAll('[data-s]').forEach(b => b.onclick = async () => {
        close();
        if (b.dataset.s === 'otdi') return go(`/twosix/${encodeURIComponent(id)}/pick`);
        try { await api(`/api/twosix/lead/${encodeURIComponent(id)}/stage`, { method: 'POST', body: { stage: b.dataset.s } }); toast(TS.STAGE_LABEL[b.dataset.s]); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
      }) }));
  } };
});

// ── J2-CertPick: zaxiradan sertifikat tanlash (majburiy) ────────────────────
route('/twosix/:id/pick', async ({ id }) => {
  const c = await api('/api/twosix/certs');
  const stock = c.items.filter(i => i.state === 'zaxira').reverse();
  const html = `<div class="bh"><button type="button" class="ib g" data-back aria-label="Orqaga">‹</button><div style="flex:1"><div style="font-size:12px;color:${C.muted}">Zaxiradan sertifikat tanlang (majburiy)</div><h1 class="h" style="margin:0;font-size:22px">Roʻyxatdan oʻtdi</h1></div>${bell}</div>
    ${card(h3('Zaxira') + (stock.map(x => `<button type="button" data-c="${esc(x.id)}" style="display:flex;align-items:center;gap:8px;min-height:52px;border:0;border-bottom:1px solid rgba(22,35,59,.07);background:none;text-align:left;width:100%;color:${C.navy}"><span style="flex:1"><b style="font-size:14px">${esc(x.level)} · ID ${esc(x.certNo)}</b><br><small style="color:${C.muted}">yechgan: ${esc(x.addedBy)} · ${d8(x.createdAt)}</small></span><span style="font-weight:700;font-size:13px">Tanlash ›</span></button>`).join('') || `<div style="font-size:13px;color:${C.muted}">—</div>`), '', 'gap:0')}
    <div style="border-radius:18px;padding:12px 14px;background:${T.bad};color:${C.bad};font-size:13px;font-weight:700">▲ Zaxira tugasa — oʻtkazib boʻlmaydi, yordamchilarga avtomatik eslatma</div>
    ${btn('Tanlash va oʻtkazish', '', 'p', 'data-ok ' + (stock.length ? '' : ''))}`;
  return { nobar: true, html, mount(el) {
    let pick = stock[0]?.id || '';
    const mark = () => el.querySelectorAll('[data-c]').forEach(b => { b.style.background = b.dataset.c === pick ? 'rgba(39,81,159,.08)' : 'none'; });
    mark();
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { pick = b.dataset.c; mark(); });
    el.querySelector('[data-ok]').onclick = async () => {
      try { await api(`/api/twosix/lead/${encodeURIComponent(id)}/stage`, { method: 'POST', body: { stage: 'otdi', certId: pick } }); toast("Roʻyxatdan oʻtdi"); go(`/twosix/${encodeURIComponent(id)}`, true); }
      catch (e) { toast(e.message, true); }
    };
  } };
});

// ── J2-AsstCerts: yordamchi sertifikat qo'shadi ─────────────────────────────
route('/certs', async () => {
  const c = await api('/api/twosix/certs');
  const me = c.items.filter(i => i.addedById === String(store.user?.id || '') && i.state === 'zaxira');
  const lv = {}; me.forEach(i => { lv[i.level] = (lv[i.level] || 0) + 1; });
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px';
  const rowIn = (l, inner) => `<label style="${R}"><span>${l}</span>${inner}</label>`;
  const sec = (t, inner) => `<section class="g j2c" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">${t}</b>${inner}</section>`;
  const html = `<style>.scr{gap:12px} .j2c>:last-child{border-bottom:none!important}</style>${wirehead('Sertifikat qoʻshish', 'Ibrat farzandlari testi', bell)}
    ${sec('Yangi sertifikat', rowIn('Daraja', `<span style="position:relative;font-weight:700;font-size:13px"><span data-lvt>${esc(c.levels.includes('B2') ? 'B2' : c.levels[0] || '—')}</span> ▾<select id="lv" aria-label="Daraja" style="position:absolute;inset:0;opacity:0;width:100%">${c.levels.map(l => `<option ${l === 'B2' ? 'selected' : ''}>${l}</option>`).join('')}</select></span>`)
      + rowIn('Sertifikat ID', `<input id="no" placeholder="[ID]" style="border:0;background:none;text-align:right;font-weight:700;font-size:13px;width:140px;padding:0">`)
      + `<div style="${R}"><span>Rasm</span><span style="position:relative;display:inline-flex;align-items:center"><b id="ph" style="color:${C.brand}">Yuklash</b><input id="pf" type="file" accept="image/*" aria-label="Sertifikat rasmi" style="position:absolute;inset:-10px;opacity:0;width:calc(100% + 20px)"></span></div>`)}
    <div style="font-size:12px;color:#33415C">Har sertifikat alohida ID bilan qoʻshiladi</div>
    <button type="button" data-add style="display:block;width:100%;text-align:center;padding:12px;border-radius:14px;background:${C.brand};color:#fff;font-weight:700;font-size:13.5px">Zaxiraga qoʻshish</button>
    ${sec('Mening zaxiram', Object.entries(lv).sort((x, y) => y[0].localeCompare(x[0])).map(([l, n]) => `<div style="${R}"><span>${esc(l)}</span><b>${n} ta</b></div>`).join('') || `<div style="${R}"><span>—</span><b>0 ta</b></div>`)}`;
  return { html, mount(el) {
      el.querySelector('#lv') && (el.querySelector('#lv').onchange = e => { el.querySelector('[data-lvt]').textContent = e.target.value; });
    let photo = '';
    let busy = false;
    el.querySelector('#pf').onchange = async e => {
      const f = e.target.files[0]; if (!f) return;
      const ph = el.querySelector('#ph'); ph.textContent = 'Tayyorlanmoqda…'; busy = true;
      try { photo = await window.mvShrinkImage(f); ph.textContent = '✓ ' + (f.name || 'rasm').slice(0, 14); }
      catch (x) { photo = ''; ph.textContent = 'Yuklash'; toast(x.message, true); }
      busy = false;
    };
    el.querySelector('[data-add]').onclick = async () => {
      if (busy) return toast('Rasm tayyorlanmoqda, biroz kuting', true);
      if (!photo) return toast('Sertifikat rasmini yuklang', true);
      try { await api('/api/twosix/certs', { method: 'POST', body: { level: el.querySelector('#lv').value, certNo: el.querySelector('#no').value, photo } }); toast('Zaxiraga qoʻshildi'); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (e) { toast(e.message, true); }
    };
  } };
});

// ── Kitob puli: J2-BookMoney (menejer) va J2-RecHome navbati (qabulxona) ────
const partL = id => TS.BOOK_PARTS.find(p => p.id === id)?.label.replace(' · ', ' ') || id;
const ago = v => { if (!v) return '—'; const d = new Date(v); const n = Math.floor((Date.now() - d) / 864e5); return n === 0 ? 'bugun ' + tk(d).toTimeString().slice(0, 5) : n === 1 ? 'kecha' : d8(d.toISOString()); };
async function bookAct(fn) { try { await fn(); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } }

function recQueue(d) {
  const q = d.rows.filter(r => r.state === 'topshirildi');
  return card(h3('Kitob puli navbati') + (q.map(r => `<div style="padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);display:grid;gap:8px">
      <div style="display:flex;justify-content:space-between"><b style="font-size:14px">${esc(r.managerName)} → ${esc(r.name)}</b><span style="font-size:14px;font-weight:700">${fmt(r.amount)}</span></div>
      <div style="font-size:12.5px;color:${C.muted};margin-top:-6px">${esc(partL(r.part))}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><button type="button" class="btn p sm" data-acc="${esc(r.orderId)}">Qabul qildim</button><button type="button" class="btn s sm" data-rej="${esc(r.orderId)}" style="color:${C.bad}">Mos emas</button></div></div>`).join('')
    || `<div style="font-size:13px;color:${C.muted}">Navbat boʻsh</div>`)
    + d.rows.filter(r => r.state === 'qabul').map(r => `<div style="display:flex;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07)"><span style="flex:1;font-size:14px">${esc(r.name)} · ${esc(partL(r.part))}</span><button type="button" class="btn p sm" data-give="${esc(r.orderId)}">Kitob berildi</button></div>`).join(''), '', 'gap:0');
}
function bindRec(el) {
  el.querySelectorAll('[data-acc]').forEach(b => b.onclick = () => bookAct(async () => { const r = await api(`/api/books/${b.dataset.acc}/accept`, { method: 'POST', body: {} }); toast(`Kassaga: ${fmt(r.receipt.amount)} · chek yozildi`); }));
  el.querySelectorAll('[data-rej]').forEach(b => b.onclick = () => sheet(`<h3>Mos emas — sabab</h3><div class="fld"><textarea class="inp" id="rs" rows="3" placeholder="Masalan: summa kam"></textarea></div>${btn('Menejerga qaytarish', '', 'p', 'data-ok')}`, {
    onMount: (s, close) => s.querySelector('[data-ok]').onclick = () => { const reason = s.querySelector('#rs').value.trim(); if (!reason) return toast('Sabab majburiy', true); close(); bookAct(() => api(`/api/books/${b.dataset.rej}/reject`, { method: 'POST', body: { reason } })); } }));
  el.querySelectorAll('[data-give]').forEach(b => b.onclick = () => bookAct(() => api(`/api/books/${b.dataset.give}/give`, { method: 'POST', body: {} })));
}

export async function recHome() {
  // «Davomat belgilanmagan» — D-B1 «Bugun belgilanmagan davomat» bilan bir manba (home-summary.attendance);
  // avval xodimlar davomati (/api/attendance/team-day) dan olinardi — unda bu maydon yo'q, doim «0/—»
  const [d, hs] = await Promise.all([api('/api/books'), api('/api/v2/home-summary').catch(() => null)]);
  const st = d.stats;
  const notMarked = hs?.attendance?.unmarkedGroups ?? null;
  const box = (l, v, s) => `<div class="g" style="border-radius:18px;padding:12px"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${l}</div><div class="h" style="font-size:20px;font-weight:700">${v}</div><div style="font-size:11.5px;color:${C.brand};font-weight:600">${s}</div></div>`;
  const q = d.rows.filter(r => r.state === 'topshirildi');
  const bS = 'flex:1;text-align:center;padding:12px;border-radius:12px;font-weight:700;font-size:12.5px';
  const exp = await expectedToday();
  const pB = (t, k, id) => `<button type="button" ${k === 'Kassa' ? 'data-kassa' : `data-came="${esc(id)}"`} style="height:32px;padding:0 12px;border-radius:10px;border:0;font-weight:700;font-size:13px;${k === 'Kassa' ? `background:${T.brand};color:${C.brand}` : `background:${T.ok};color:${C.ok}`}">${t}</button>`;
  const expHtml = `<section class="g" style="border-radius:20px;padding:14px"><div style="display:flex;justify-content:space-between;align-items:center"><b class="h" style="font-size:15px">Kelishi kutilmoqda</b><a href="#/timetable" style="font-size:13px;font-weight:600">Jadval</a></div>${exp.map(([t, l, sub, act]) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07)"><b style="width:46px;font-size:14px">${esc(t || '—')}</b><a href="#/lead/${encodeURIComponent(l.id)}" style="flex:1;min-width:0;color:${C.navy}"><div style="font-size:14.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(l.name || '')}</div><div style="font-size:12px;color:${C.muted}">${esc(sub)}</div></a>${pB(act, act, l.id)}</div>`).join('') || `<div style="font-size:13px;color:${C.muted};padding:10px 0">Bugun hech kim kutilmayapti</div>`}</section>`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Bugun', `${store.user?.name || ''} · qabulxona`, bell)}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${box('Kitob puli kutilmoqda', st.handed.n || '—', st.handed.sum ? fmt(st.handed.sum) : '—')}${box('Davomat belgilanmagan', notMarked ?? '—', 'guruh')}</div>
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Kitob puli navbati</b>${q.map(r => `<div style="padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07)"><div style="display:flex;justify-content:space-between;gap:8px;font-size:13px"><b>${esc(r.managerName)} → ${esc(r.name)}</b><span>${fmt(r.amount)}</span></div><div style="font-size:11.5px;color:#4A5873">${esc(TS.BOOK_PARTS.find(p => p.id === r.part)?.label || r.part)}</div><div style="display:flex;gap:8px;margin-top:8px"><button type="button" data-acc="${esc(r.orderId)}" style="${bS};background:${C.brand};color:#fff">Qabul qildim</button><button type="button" data-rej="${esc(r.orderId)}" style="${bS};background:rgba(180,35,24,.08);color:#B42318">Mos emas</button></div></div>`).join('') || `<div style="font-size:13px;color:${C.muted};padding:10px 0">Navbat boʻsh</div>`}</section>
    ${expHtml}
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Koʻrish huquqi</b><div style="font-size:12.5px;color:#33415C">Lidlar (faqat koʻrish) · guruhlar · oʻquvchilar · jadval · davomat (Face ID alohida) · kitob kassasi</div></section></div>`;
  return { html, mount: el => { bindRec(el); bindExpected(el); } };
}

// «Kelishi kutilmoqda» (J-RecHome): bugungi level test, sinov darsi va to'lov kutilayotgan lidlar
async function expectedToday() {
  const { allLeads } = await import('./sales.js');
  const dk = v => { const d = tk(v); return isNaN(d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const today = dk(new Date());
  const isT = v => v && dk(v) === today;
  const hm = v => { const d = tk(v); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
  const first = n => String(n || '').trim().split(/\s+/)[0] || '';
  const at = l => l.trialLessonAt || l.trialAt || l.trial?.date || l.trialDate;
  const L = allLeads();
  return [
    ...L.filter(l => ['level-testga-yozildi', 'testga-yozildi'].includes(l.status) && isT(l.levelTestAt || l.testAt)).map(l => [hm(l.levelTestAt || l.testAt), l, `Level test${l.managerName ? ' · ' + first(l.managerName) : ''}`, 'Keldi']),
    ...L.filter(l => l.status === 'sinov-darsida' && isT(at(l))).map(l => [hm(at(l)), l, `Sinov darsi${l.groupName ? ' · ' + l.groupName : ''}`, 'Keldi']),
    ...L.filter(l => ['tolov-kutilyapti', 'tolov-jarayonida'].includes(l.status) && isT(l.paymentDueDate || l.paymentSurvey?.nextPaymentDate)).map(l => [hm(l.paymentDueDate) || '—', l, `To'lov · ${fmt(l.paymentSurvey?.debtAmount || l.price || 0)}`, 'Kassa']),
  ].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
}
function bindExpected(el) {
  el.querySelectorAll('[data-kassa]').forEach(b => b.onclick = () => go('/cash'));
  el.querySelectorAll('[data-came]').forEach(b => b.onclick = async () => {
    b.disabled = true;
    try { const r = await api('/api/v2/walkin/notify', { method: 'POST', body: { leadId: b.dataset.came } }); b.textContent = '✓ Keldi'; toast(r.sent ? `${r.managerName || 'Menejer'}ga xabar yuborildi` : 'Belgilandi · lidga izoh yozildi'); }
    catch (e) { b.disabled = false; toast(e.message, true); }
  });
}

route('/bookmoney', async ({ q }) => {
  const d = await api('/api/books?tab=all');
  const isRec = ['qabulxona', 'boshqaruvchi'].includes(roleKey());
  // J2-BookMoney: tablar kanvasdagidek — Pul olinmagan · Menda · Qabulxonada · Berildi
  const TABS = [['olinmagan', 'Pul olinmagan'], ['menda', 'Menda'], ['qabul', 'Qabulxonada'], ['berildi', 'Berildi']];
  // J-Books: oqim — menejer pul oladi → qabulxona «Qabul qildim / Mos emas» → kassa → «Kitob berildi». Pochta yo'q.
  const tab = TABS.some(([k]) => k === q.s) ? q.s : isRec ? 'qabul' : 'menda';
  // Qabulxona uchun «Menda» — qabul qilingan (kassada, kitob berilishi kutilmoqda); menejer uchun — puli o'zida
  const by = isRec
    ? { olinmagan: r => r.state === 'tolanmagan' || r.state === 'menejerda', menda: r => r.state === 'qabul', qabul: r => r.state === 'topshirildi', berildi: r => r.state === 'berildi' }
    : { olinmagan: r => r.state === 'tolanmagan', menda: r => r.state === 'menejerda', qabul: r => r.state === 'topshirildi' || r.state === 'qabul', berildi: r => r.state === 'berildi' };
  const pillT = (k, l) => `<button type="button" data-s="${k}" style="white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;background:${k === tab ? C.navy : 'rgba(255,255,255,.7)'};color:${k === tab ? '#fff' : '#33415C'}">${l}</button>`;
  const tabBar = `<div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none">${TABS.map(([k, l]) => pillT(k, l)).join('')}</div>`;
  if (isRec) {
    const list = d.rows.filter(by[tab]);
    const body = tab === 'qabul' ? recQueue({ ...d, rows: list })
      : tab === 'menda' ? card(h3('Kitob berilishi kutilmoqda') + (list.map(r => `<div style="display:flex;align-items:center;gap:8px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07)"><span style="flex:1;font-size:14px">${esc(r.name)} · ${esc(partL(r.part))}</span><button type="button" class="btn p sm" data-give="${esc(r.orderId)}">Kitob berildi</button></div>`).join('') || `<div style="font-size:13px;color:${C.muted}">Boʻsh</div>`), '', 'gap:0')
      : list.map(r => `<section class="g" style="border-radius:20px;padding:14px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:16px"><b>${esc(r.name)}</b><span>${fmt(r.amount || d.price)}</span></div><div style="font-size:12px;color:#33415C">${esc([partL(r.part), r.managerName].filter(Boolean).join(' · '))}</div></section>`).join('') || empty('—');
    return { html: `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Kitob puli', `4 qism · ${fmt(d.price)}`, bell)}${tabBar}${body}</div>`, mount(el) { bindRec(el); el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => go('/bookmoney?s=' + b.dataset.s, true)); } };
  }
  const rows = d.rows.filter(by[tab] || by.olinmagan);
  const mine = d.rows.filter(by.menda);
  const last = d.rows.find(r => r.state === 'topshirildi' || r.state === 'qabul');
  const rej = d.rows.find(r => r.rejectReason);
  const stu = Object.fromEntries((store.state.students || []).map(x => [x.id, x]));
  const ph = v => { const x = String(v || '').replace(/\D/g, '').slice(-9); return x.length === 9 ? `+998 ${x.slice(0, 2)} ••• ${x.slice(5, 7)} ${x.slice(7)}` : '—'; };
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${subhead(`4 qism · ${fmt(d.price)}`, 'Kitoblar', bell)}
    ${tabBar}
    ${rows.map(r => { const st = stu[r.studentId] || {}; const tk = r.state === 'tolanmagan' && d.can.take; return `<section class="g" ${tk ? `role="button" tabindex="0" data-take="${esc(r.studentId)}" data-part="${r.part}" data-nm="${esc(r.name)}"` : ''} style="border-radius:20px;padding:14px;cursor:${tk ? 'pointer' : 'default'}"><div style="display:flex;justify-content:space-between;gap:8px;font-size:16px"><b>${esc(r.name)}</b><span>${r.amount ? fmt(r.amount) : fmt(d.price)}</span></div><div style="font-size:12px;color:#33415C">${esc((tab === 'menda' ? [TS.BOOK_PARTS.find(p => p.id === r.part)?.label || partL(r.part), r.takenAt ? `olingan ${d8(r.takenAt).slice(0, 5)}` : ''] : [st.code || st.studentCode ? '#' + (st.code || st.studentCode) : '', ph(st.phone), partL(r.part)]).filter(x => x && x !== '—').join(' · ') || '—')}${r.rejectReason ? ` · <span style="color:${C.bad}">Mos emas: ${esc(r.rejectReason)}</span>` : ''}</div></section>`; }).join('') || empty('—')}
    ${tab === 'menda' ? '' : `<section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Oqim</b><div style="font-size:12px;color:#33415C;line-height:1.45">Menejer pul oladi · qabulxona «Qabul qildim / Mos emas» · kassa · «Kitob berildi». Pochta yoʻq.</div></section>`}
    ${d.can.take ? `<button type="button" data-hand ${mine.length ? '' : 'disabled'} style="display:block;width:100%;text-align:center;padding:12px;border-radius:14px;background:${C.brand};color:#fff;font-weight:700;font-size:13.5px;${mine.length ? '' : 'opacity:.55'}">Qabulxonaga topshirdim${mine.length ? ` (${mine.length} ta · ${fmt(mine.length * d.price)})` : ''}</button>` : ''}
    ${tab === 'menda' ? card(h3('Holat') + line('Qabulxonada', last ? `${esc(last.managerName)} · ${ago(last.handedAt)}` : '—') + line('Kassada', d.stats.acceptedToday ? `✓ ${fmt(d.stats.acceptedToday)}` : '—') + line('Qaytarildi', rej ? `«Mos emas» · ${esc(rej.rejectReason)}` : '—'), '', 'gap:0') : ''}</div>`;
  return { nobar: false, html, mount(el) {
    el.querySelectorAll('[data-s]').forEach(b => b.onclick = () => go('/bookmoney?s=' + b.dataset.s, true));
    el.querySelectorAll('section[data-take]').forEach(b => b.onclick = () => sheet(`<h3>${esc(b.dataset.nm)}</h3><div style="font-size:13.5px;color:${C.muted}">${esc(partL(b.dataset.part))} uchun kitob puli</div>${btn(`Pul oldim · ${fmt(d.price)}`, 'check', 'p', 'data-ok')}`, { onMount: (s2, close) => s2.querySelector('[data-ok]').onclick = () => { close(); bookAct(() => api('/api/books/take', { method: 'POST', body: { studentId: b.dataset.take, part: b.dataset.part } })); } }));
    const h = el.querySelector('[data-hand]'); if (h && mine.length) h.onclick = () => bookAct(() => api('/api/books/handover', { method: 'POST', body: { ids: mine.map(r => r.orderId) } }));
  } };
});

export { chev };
