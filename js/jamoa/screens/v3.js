// Mavr Jamoa v3 (kanvas «Jamoa App v3», N3-*): sotuv menejeri uchun yangi tuzilma —
// Asosiy · Sotuv · Jadval · Tashrif · Reyting · Profil. Ma'lumot manbalari CRM desktop bilan bir xil:
// /api/v2/salary, /api/twosix/list, /api/groups, /api/v2/home-summary, lidlar (store).
import { route, store, api, esc, go, fmt, monthKey, monthName, cached, sheet } from '../core.js';
import { svg, C, T, avatar, empty } from '../ui.js';
import { allLeads, mgrStats, myManagerId, inMonth } from './sales.js';
import { groupsList, daysLabel, staffName, courseOf } from './teach.js';
import { groupsScreen } from './adminV3.js';

export const V3_CABS = ['sales'];
export const isV3 = () => V3_CABS.includes(store.cab);
const I3 = n => `/images/jamoa/v3/${n}.png`;
const im = (n, s = 44) => `<img src="${I3(n)}" alt="" width="${s}" height="${s}" style="width:${s}px;height:${s}px;object-fit:contain;flex-shrink:0">`;
const cap = s => s ? s[0].toUpperCase() + s.slice(1) : '';
const CSS = `<style>
.v3h{display:flex;align-items:center;gap:12px}.v3h .t{flex:1;min-width:0}.v3h .s{font-size:13px;color:#4A5873}.v3h h1{margin:0;font-size:24px;font-weight:700;color:#16233B}
.v3c{border-radius:20px;padding:14px;display:grid;gap:10px}
.v3lbl{font-size:12px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;color:#4A5873}
.v3sub{font-size:12px;color:#4A5873}
.v3chips{display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px}.v3chips::-webkit-scrollbar{display:none}
.v3chip{height:36px;padding:0 14px;border-radius:18px;border:1px solid #C7D3EA;background:rgba(255,255,255,.72);color:#33415C;font-size:13px;font-weight:600;white-space:nowrap;flex-shrink:0}
.v3chip.on{background:#27519F;border-color:#27519F;color:#fff}
.v3seg{display:flex;padding:4px;border-radius:14px;background:rgba(22,35,59,.06);gap:4px}
.v3seg button{flex:1;min-height:36px;border:0;border-radius:10px;background:transparent;color:#4A5873;font-size:13px;font-weight:600}
.v3seg button.on{background:#fff;color:#16233B;box-shadow:0 2px 8px rgba(22,35,59,.10)}
.v3tile{border-radius:20px;padding:14px;display:grid;gap:6px;align-content:start;min-height:112px;color:#16233B}
.v3tile .v{font-family:"Space Grotesk",Inter,sans-serif;font-size:22px;font-weight:700;line-height:1}
.v3row{display:flex;align-items:center;gap:10px;min-height:44px;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:14px;color:#16233B}
.v3row:last-child{border-bottom:0}
.v3st{position:relative;border-radius:18px;padding:10px 4px 8px;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center;color:#16233B;background:rgba(255,255,255,.62);border:1px solid rgba(255,255,255,.85)}
.v3st.on{background:#fff;box-shadow:0 10px 24px rgba(22,35,59,.12)}
.v3st b{font-family:"Space Grotesk",Inter,sans-serif;font-size:20px;line-height:1}.v3st span{font-size:10.5px;font-weight:600;line-height:1.2}
.v3card{border-radius:20px;padding:14px;display:grid;gap:10px}
.v3act{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px}
.v3act span{flex:1;font-size:13px;font-weight:600}
.v3btn{height:36px;padding:0 14px;border-radius:11px;border:0;background:#27519F;color:#fff;font-size:13px;font-weight:700;white-space:nowrap;display:inline-flex;align-items:center}
.v3btn.gh{background:#fff;color:#27519F;border:1px solid #C7D3EA}
.v3dots{display:flex;align-items:center;gap:4px;font-size:11px;font-weight:600}
.v3dots i{width:8px;height:8px;border-radius:4px;display:inline-block}
.v3dots em{width:14px;height:1.5px;background:#C7D3EA}
.v3eye{width:44px;height:44px;margin:-10px -8px -10px 0;border:0;background:transparent;color:#27519F;display:flex;align-items:center;justify-content:center}
@media (min-width:900px){.v3grid4{grid-template-columns:repeat(4,1fr)!important}}
</style>`;
const head = (title, sub, right = '') => `<div class="v3h"><div class="t"><div class="s">${esc(sub)}</div><h1 class="h">${esc(title)}</h1></div>${right}</div>`;
const bellBtn = `<a href="#/notif" class="ib g" aria-label="Bildirishnomalar">${svg('bell', 20)}</a>`;

// ── Umumiy ma'lumot ─────────────────────────────────────────────────────────
async function mySalary() {
  return cached('v3:sal:' + monthKey(), async () => {
    const d = await api('/api/v2/salary?me=1&month=' + monthKey());
    const r = (d.rows || []).find(x => x.id === d.me) || null;
    return { r, month: d.month };
  }, 60000).catch(() => ({ r: null }));
}
function salesNums() {
  const me = myManagerId();
  const all = mgrStats(); const s = all.find(m => m.id === me) || { deals: 0, sum: 0 };
  const rank = s.deals || s.sum ? all.findIndex(m => m.id === me) + 1 : 0;
  const plans = store.state.individualSalesPlans?.[me] || {}; const mk = monthKey();
  const plan = plans[mk] || plans[Object.keys(plans).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= mk).sort().pop()] || {};
  const goal = Number(plan.dealsCount) || 0;
  const myLeads = allLeads().filter(l => l.managerId === me);
  const monthLeads = myLeads.filter(l => inMonth(l.createdAt, mk)).length;
  const conv = monthLeads ? Math.round(s.deals / monthLeads * 1000) / 10 : null;
  const today = new Date().toISOString().slice(0, 10);
  const rem = myLeads.filter(l => l.reminderAt && String(l.reminderAt).slice(0, 10) <= today && !['tolov-yopildi', 'muvaffaqiyatsiz-sotuv'].includes(l.status)).length;
  const nw = myLeads.filter(l => l.status === 'yangi-lidlar').length;
  return { s, rank, team: all.length, goal, pct: goal ? Math.min(100, Math.round(s.deals / goal * 100)) : null, monthLeads, conv, rem, nw, myLeads };
}
const hidden = () => localStorage.getItem('jm_v3_hide_sal') === '1';

// ── N3-Asosiy ───────────────────────────────────────────────────────────────
export async function v3Home() {
  const n = salesNums();
  const { r } = await mySalary();
  const net = r?.net; const b = r?.breakdown || {};
  const hs = await cached('home:hs', () => api('/api/v2/home-summary').catch(() => null), 30000);
  const turnover = hs?.sales?.mine?.sum ?? n.s.sum;
  const team = store.user?.ropName || store.user?.teamName || '';
  const mName = cap(monthName());
  const salTxt = v => hidden() ? '••• •••' : (v == null ? '—' : fmt(v));
  const tile = (ic, lbl, val, sub, href, bar) => `<a href="${href}" class="g v3tile">${im(ic, 46)}<div class="v3sub" style="font-weight:600">${esc(lbl)}</div><div class="v">${esc(val)}</div>${bar != null ? `<div style="height:6px;border-radius:3px;background:#E6EDF9"><div style="width:${bar}%;height:100%;border-radius:3px;background:#27519F"></div></div>` : ''}<div class="v3sub">${esc(sub)}</div></a>`;
  const html = `${CSS}<style>.scr{gap:12px}</style>${head(store.user?.name || '', team ? `Sotuv menejeri · ${team} jamoasi` : 'Sotuv menejeri', bellBtn)}
    <section class="g v3c" style="border-radius:22px;padding:16px;gap:4px"><div style="display:flex;align-items:center;justify-content:space-between"><span class="v3lbl">${esc(mName)} maoshi · hisoblanmoqda</span><button type="button" class="v3eye" data-eye aria-label="${hidden() ? "Summani ko'rsatish" : 'Summani yashirish'}">${svg(hidden() ? 'eyeoff' : 'eye', 20)}</button></div>
      <div style="display:flex;align-items:baseline;gap:6px"><span class="h" data-sal style="font-size:32px;font-weight:700">${salTxt(net)}</span><span style="font-size:15px;color:#4A5873">soʻm</span></div>
      <div class="v3sub">${r ? `Fix ${fmt(b.fix || 0)} · hisoblangan ${fmt(r.gross || 0)}${r.penalties ? ` − jarima ${fmt(r.penalties)}` : ''}` : 'Hisob HR xodimiga biriktirilmagan'} · <a href="#/salary" style="font-weight:600">batafsil</a></div></section>
    <div class="v3grid4" style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
      ${tile('trophy', "Reytingdagi o'rnim", n.rank ? '#' + n.rank : '—', `jamoada ${n.team} kishi`, '#/rating')}
      ${tile('chart', 'Reja bajarildi', n.pct == null ? '—' : n.pct + '%', n.goal ? `${n.s.deals} / ${n.goal} sotuv` : 'reja belgilanmagan', '#/plan', n.pct)}
      ${tile('office', 'Onlayn ofis', 'Kirish', 'jamoa bilan onlayn', '#/office')}
      ${tile('bell', 'Bugungi ishlar', `${n.rem + n.nw} ta`, `${n.rem} eslatma · ${n.nw} yangi lid`, '#/leads?st=reminder')}</div>
    <section class="g v3c"><div style="display:flex;justify-content:space-between;align-items:center"><b class="h" style="font-size:16px">Statistika · ${esc(mName)}</b><a href="#/leads/funnel" style="font-size:13px;font-weight:600">Batafsil</a></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div><div class="v3sub">Sotuv summasi</div><div class="h" style="font-size:20px;font-weight:700">${turnover == null ? '—' : fmt(turnover)}</div><div class="v3sub">soʻm · ${n.s.deals} ta sotuv</div></div>
        <div><div class="v3sub">Konversiya</div><div class="h" style="font-size:20px;font-weight:700">${n.conv == null ? '—' : String(n.conv).replace('.', ',') + '%'}</div><div class="v3sub">${n.monthLeads} liddan ${n.s.deals} sotuv</div></div></div></section>`;
  return { html, mount(el) {
    el.querySelector('[data-eye]').onclick = e => { localStorage.setItem('jm_v3_hide_sal', hidden() ? '0' : '1'); const b2 = e.currentTarget; b2.innerHTML = svg(hidden() ? 'eyeoff' : 'eye', 20); el.querySelector('[data-sal]').textContent = salTxt(net); };
  } };
}

// ── N3-Jadval ───────────────────────────────────────────────────────────────
const LANGS = [['english', 'Ingliz tili', /ingliz|english|^a-?\d/i], ['german', 'Nemis tili', /nemis|german|deutsch/i], ['korean', 'Koreys tili', /koreys|korean/i], ['pmt', 'PMT', /pmt/i], ['russian', 'Rus tili', /rus/i], ['robot', 'Robototexnika', /robot/i]];
const langOf = g => { if (g.language) return g.language; const t = `${g.courseName || ''} ${courseOf(g)?.name || ''} ${g.name || ''} ${g.level || ''}`; return (LANGS.find(([, , re]) => re.test(t)) || ['other'])[0]; };
route('/jadval', ({ q }) => groupsScreen(q, { base: '#/jadval', sales: true }));
route('/jadval-old', async ({ q }) => {
  const d = await groupsList();
  const all = (d.groups || []).filter(g => g.status !== 'finished');
  const lg = q.l || ''; const st = q.st || 'all'; const tc = q.tc || '';
  const byLang = all.filter(g => !lg || langOf(g) === lg);
  const byT = byLang.filter(g => !tc || g.teacherId === tc);
  const list = byT.filter(g => st === 'all' || g.status === st).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const teachers = [...new Set(byLang.map(g => g.teacherId).filter(Boolean))].map(id => [id, staffName(id) || '—']).sort((a, b) => a[1].localeCompare(b[1]));
  const langs = LANGS.filter(([k]) => all.some(g => langOf(g) === k));
  const rooms = d.settings?.rooms || [];
  const nav = p => go('/jadval-old?' + new URLSearchParams({ l: lg, st, tc, ...p }), true);
  const cnt = k => byT.filter(g => k === 'all' || g.status === k).length;
  const gcard = g => { const open = g.status === 'upcoming';
    return `<a href="#/group/${encodeURIComponent(g.id)}?t=att" class="g v3card" style="padding:12px 14px;gap:6px;color:#16233B"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><b style="font-size:15px">${esc(g.name || '—')}</b><span class="pill" style="color:${open ? C.warn : C.ok};background:${open ? T.warn : T.ok}">${open ? `Ochilmoqda${g.startDate ? ' · ' + esc(g.startDate.slice(8, 10) + '.' + g.startDate.slice(5, 7)) : ''}` : 'Mavjud'}</span></div>
      <div class="v3sub">${esc([g.courseName || courseOf(g)?.name || g.level, staffName(g.teacherId)].filter(Boolean).join(' · ') || '—')}</div>
      <div style="display:flex;gap:14px;flex-wrap:wrap;font-size:12.5px;color:#33415C"><span>${esc(daysLabel(g))} ${esc(g.timeStart || '')}</span><span>${esc(rooms.find(r => r.id === g.roomId)?.name || 'Xona —')}</span><span><b>${g.counts?.active ?? 0}</b>${rooms.find(r => r.id === g.roomId)?.capacity ? '/' + rooms.find(r => r.id === g.roomId).capacity : ''} oʻquvchi</span></div></a>`; };
  const html = `${CSS}${head('Jadval', 'Guruhlar va davomat')}
    <div class="v3chips"><button type="button" class="v3chip ${!lg ? 'on' : ''}" data-l="">Hammasi</button>${langs.map(([k, l]) => `<button type="button" class="v3chip ${lg === k ? 'on' : ''}" data-l="${k}">${l}</button>`).join('')}${all.some(g => langOf(g) === 'other') ? `<button type="button" class="v3chip ${lg === 'other' ? 'on' : ''}" data-l="other">Boshqa</button>` : ''}</div>
    <div class="v3seg">${[['all', 'Hammasi'], ['active', 'Mavjud'], ['upcoming', 'Ochilayotgan']].map(([k, l]) => `<button type="button" class="${st === k ? 'on' : ''}" data-st="${k}">${l} · ${cnt(k)}</button>`).join('')}</div>
    <label style="display:flex;align-items:center;gap:10px;min-height:46px;padding:0 14px;border-radius:14px;border:1px solid #C7D3EA;background:rgba(255,255,255,.75);font-size:13.5px"><span style="color:#4A5873">Ustoz:</span><select data-tc aria-label="Ustoz" style="flex:1;border:0;background:transparent;font-size:14px;font-weight:600;color:#16233B;min-height:44px"><option value="">Hamma ustozlar</option>${teachers.map(([id, n]) => `<option value="${esc(id)}" ${id === tc ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    ${list.map(gcard).join('') || empty("Bu filtr bo'yicha guruh yo'q")}
    <div class="v3sub" style="text-align:center">Guruhni bosing — davomat va oʻquvchilar ochiladi</div>`;
  return { html, mount(el) {
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l, tc: '' }));
    el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => nav({ st: b.dataset.st }));
    el.querySelector('[data-tc]').onchange = e => nav({ tc: e.target.value });
  } };
});

// ── N3-Tashrif ──────────────────────────────────────────────────────────────
// 2+6 bosqichlari (js/twoSix.js) → 4 ta holat: kutilmoqda · otdi · tasdiqlandi · bekor
const TS_ST = [
  ['kutilmoqda', 'pas', "Ro'yxatdan o'tish", '#B45309'],
  ['otdi', 'wait', 'Tasdiq kutmoqda', '#27519F'],
  ['tasdiqlandi', 'debt', 'Qarzdorlar', '#B91C1C'],
  ['bekor', 'cancel', 'Bekor qilganlar', '#4A5873'],
];
const TS_NOTE = { kutilmoqda: 'Pasport va raqam bilan roʻyxatdan oʻtmagan', otdi: 'Qabulxona tasdiqlashi kutilmoqda', tasdiqlandi: "Tasdiqlangan — to'lov olinmagan", bekor: '' };
const STEP = { kutilmoqda: 0, otdi: 1, tasdiqlandi: 2, bekor: -1 };
const daysAgo = v => { const t = Date.parse(v || ''); if (!t) return ''; const d = Math.floor((Date.now() - t) / 864e5); return d <= 0 ? 'bugun' : `${d} kun`; };
const dm = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])}-${['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'][m[2] - 1]}` : ''; };
const LANG_L = { english: 'Ingliz', german: 'Nemis', korean: 'Koreys', pmt: 'PMT', russian: 'Rus', math: 'Matematika' };
function dots(step) {
  return `<div class="v3dots">${['Hujjat', 'Tasdiq', "To'lov"].map((l, i) => `${i ? '<em></em>' : ''}<i style="background:${i < step ? '#15803D' : i === step ? '#B45309' : '#C7D3EA'}"></i><span style="color:${i <= step ? '#16233B' : '#9AA6BD'}">${l}</span>`).join('')}</div>`;
}
function tsCard(i) {
  const step = STEP[i.stage] ?? 0;
  const cat = (window.MAVR_TWOSIX.CATEGORIES.find(c => c.id === i.category) || {}).label || '';
  const meta = [cat.replace(' dasturi', ''), LANG_L[i.language] || '', i.group ? i.group.split(' · ')[0] : '', i.stage === 'bekor' ? (dm(i.updatedAt) ? dm(i.updatedAt) + ' bekor qildi' : '') : i.registeredAt ? 'roʻyxat ' + dm(i.registeredAt) : ''].filter(Boolean).join(' · ');
  const tel = String(i.phone || '').replace(/[^\d+]/g, '');
  const canCall = tel.replace(/\D/g, '').length >= 9 && !/•/.test(i.phone || '');
  let miss, col, act;
  if (i.stage === 'kutilmoqda') { miss = TS_NOTE.kutilmoqda; col = [C.warn, T.warn]; act = `<a class="v3btn" href="#/twosix/${encodeURIComponent(i.id)}">Kiritish</a>`; }
  else if (i.stage === 'otdi') { miss = `Tasdiq kutilmoqda${i.registeredAt ? ' · ' + daysAgo(i.registeredAt) : ''}`; col = [C.brand, T.brand]; act = `<a class="v3btn gh" href="#/twosix/${encodeURIComponent(i.id)}">Ochish</a>`; }
  else if (i.stage === 'tasdiqlandi') { const debt = i.debt ?? i.months?.[0]?.debt; miss = debt ? `${fmt(debt)} soʻm qarz` : "To'lov olinmagan"; col = ['#B91C1C', '#FEE2E2']; act = canCall ? `<a class="v3btn" href="tel:${esc(tel)}">Qo'ng'iroq</a>` : `<a class="v3btn" href="#/twosix/${encodeURIComponent(i.id)}">Ochish</a>`; }
  else { miss = (i.cancelReason || i.lastComment) ? 'Sabab: ' + (i.cancelReason || i.lastComment) : 'Sabab yozilmagan'; col = ['#4A5873', '#EEF1F6']; act = canCall ? `<a class="v3btn gh" href="tel:${esc(tel)}">Qayta bog'lanish</a>` : ''; }
  return `<article class="g v3card"><div style="display:flex;gap:12px;align-items:center">${avatar(i.name, 42)}<div style="flex:1;min-width:0"><b style="font-size:15px">${esc(i.name)}</b><div class="v3sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(meta || '—')}</div></div><a href="#/twosix/${encodeURIComponent(i.id)}" aria-label="Kartani ochish" style="width:40px;height:40px;display:flex;align-items:center;justify-content:center;color:#9AA6BD">${svg('right', 18)}</a></div>
    ${step >= 0 ? dots(step) : ''}<div class="v3act" style="background:${col[1]}"><span style="color:${col[0]};overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(miss)}</span>${act}</div></article>`;
}
export function tashrifFilter(items, { cat, lang, s }) {
  const t = String(s || '').trim().toLowerCase(); const dg = t.replace(/\D/g, '');
  return items.filter(i => (!cat || i.category === cat) && (!lang || (i.language || 'english') === lang) && (!t || String(i.name).toLowerCase().includes(t) || (dg.length >= 3 && String(i.phone || '').replace(/\D/g, '').includes(dg))));
}
route('/tashrif', async ({ q }) => {
  const d = await cached('v3:ts', () => api('/api/twosix/list'), 30000);
  const st = TS_ST.some(x => x[0] === q.st) ? q.st : 'kutilmoqda';
  const f = { cat: q.c || '', lang: q.lg || '', s: q.s || '' };
  const base = tashrifFilter(d.items || [], f);
  const cnt = k => base.filter(i => i.stage === k).length;
  const need = cnt('kutilmoqda') + cnt('tasdiqlandi');
  const list = base.filter(i => i.stage === st).sort((a, b) => String(a.registeredAt || a.updatedAt || '').localeCompare(String(b.registeredAt || b.updatedAt || '')));
  const cats = window.MAVR_TWOSIX.CATEGORIES.filter(c => c.id);
  const langs = [...new Set((d.items || []).map(i => i.language || 'english'))];
  const nav = p => go('/tashrif?' + new URLSearchParams({ st, c: f.cat, lg: f.lang, s: f.s, ...p }), true);
  const active = [f.cat && [(cats.find(c => c.id === f.cat) || {}).label, 'c'], f.lang && [LANG_L[f.lang] || f.lang, 'lg']].filter(Boolean);
  const debtSum = base.filter(i => i.stage === 'tasdiqlandi').reduce((a, i) => a + (Number(i.debt) || 0), 0);
  const [, , stLabel] = TS_ST.find(x => x[0] === st);
  const html = `${CSS}<style>.scr{gap:12px}</style>${head('Tashrif', `Mening oʻquvchilarim · ${monthName()}`, `<div style="text-align:right"><div class="h" style="font-size:22px;font-weight:700;color:#B91C1C">${need}</div><div class="v3sub">harakat kerak</div></div>`)}
    <div style="display:flex;gap:8px;align-items:center"><label class="g" style="flex:1;display:flex;align-items:center;gap:8px;min-height:46px;padding:0 14px;border-radius:15px;color:#4A5873">${svg('search', 18)}<input type="search" data-s value="${esc(f.s)}" placeholder="Ism yoki telefon" aria-label="Ism yoki telefon" style="flex:1;min-width:0;border:0;background:transparent;font-size:15px;outline:0;color:#16233B"></label>
      <button type="button" class="g" data-flt aria-label="Filtr" style="position:relative;width:46px;height:46px;border-radius:15px;display:flex;align-items:center;justify-content:center;color:#27519F">${svg('filter', 20)}${active.length ? `<span style="position:absolute;top:-4px;right:-4px;min-width:18px;height:18px;border-radius:9px;background:#27519F;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${active.length}</span>` : ''}</button></div>
    ${active.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap">${active.map(([l, k]) => `<button type="button" class="v3chip on" style="height:32px;font-size:12px" data-rm="${k}">${esc(l)} ✕</button>`).join('')}<button type="button" class="v3chip" style="height:32px;font-size:12px;border-style:dashed" data-clr>Tozalash</button></div>` : ''}
    <div class="v3grid4" style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${TS_ST.map(([k, ic, l, c]) => `<button type="button" class="v3st ${k === st ? 'on' : ''}" data-st="${k}" aria-pressed="${k === st}" style="${k === st ? `border:2px solid ${c}` : ''}">${im(ic, 34)}<b style="color:${c}">${cnt(k)}</b><span>${l}</span></button>`).join('')}</div>
    ${st === 'tasdiqlandi' && debtSum ? `<div class="gd" style="border-radius:18px;padding:14px 16px;color:#fff"><span style="font-size:12px;color:rgba(255,255,255,.75)">Jami qarz · ${cnt('tasdiqlandi')} oʻquvchi</span><div class="h" style="font-size:22px;font-weight:700">${fmt(debtSum)} soʻm</div></div>` : ''}
    ${st === 'otdi' ? `<div class="v3sub" style="padding:0 2px">Hujjatlar topshirilgan — qabulxona tasdiqlashi kutilmoqda.</div>` : ''}
    <div style="display:flex;justify-content:space-between;align-items:baseline;padding:2px"><b class="h" style="font-size:16px">${esc(stLabel)} · ${list.length}</b><span class="v3sub">eng eskisi tepada</span></div>
    ${list.map(tsCard).join('') || empty("Bu bo'limda hozircha hech kim yo'q")}`;
  return { html, mount(el) {
    el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => nav({ st: b.dataset.st }));
    el.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => nav({ [b.dataset.rm]: '' }));
    el.querySelector('[data-clr]')?.addEventListener('click', () => nav({ c: '', lg: '' }));
    let t; el.querySelector('[data-s]').oninput = e => { clearTimeout(t); t = setTimeout(() => nav({ s: e.target.value }), 400); };
    el.querySelector('[data-flt]').onclick = () => {
      let c = f.cat, lg = f.lang;
      const grp = (title, items, cur, key) => `<div style="display:grid;gap:8px"><span class="v3lbl">${title}</span><div style="display:flex;gap:8px;flex-wrap:wrap">${items.map(([v, l]) => `<button type="button" class="v3chip ${v === cur ? 'on' : ''}" data-${key}="${esc(v)}">${esc(l)}</button>`).join('')}</div></div>`;
      const draw = () => `${CSS}<div style="display:flex;justify-content:space-between;align-items:center"><h3 style="margin:0">Filtr</h3><button type="button" data-c0 style="color:#27519F;font-weight:600;min-height:44px">Tozalash</button></div>
        ${grp('Loyiha', [['', 'Hammasi'], ...cats.map(x => [x.id, x.label])], c, 'fc')}${grp('Kurs', [['', 'Hammasi'], ...langs.map(x => [x, LANG_L[x] || x])], lg, 'fl')}
        <button type="button" class="btn p" data-ok>Natijani koʻrsatish</button>`;
      sheet(draw(), { onMount: (s2, close) => {
        const bind = () => {
          s2.querySelectorAll('[data-fc]').forEach(b => b.onclick = () => { c = b.dataset.fc; s2.innerHTML = '<div class="grab"></div>' + draw(); bind(); });
          s2.querySelectorAll('[data-fl]').forEach(b => b.onclick = () => { lg = b.dataset.fl; s2.innerHTML = '<div class="grab"></div>' + draw(); bind(); });
          s2.querySelector('[data-c0]').onclick = () => { c = ''; lg = ''; s2.innerHTML = '<div class="grab"></div>' + draw(); bind(); };
          s2.querySelector('[data-ok]').onclick = () => { close(); nav({ c, lg }); };
        }; bind();
      } });
    };
  } };
});

// ── N3-Profil ───────────────────────────────────────────────────────────────
route('/me', async () => {
  const { r } = await mySalary();
  const n = salesNums();
  const mi = (t, ic, href, right = '', attrs = '') => `<a href="${href}" class="v3row" ${attrs}>${ic.startsWith('svg:') ? `<span style="width:38px;height:38px;border-radius:12px;background:rgba(74,88,115,.1);color:#4A5873;display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(ic.slice(4), 18)}</span>` : im(ic, 38)}<span style="flex:1;font-weight:600">${esc(t)}</span>${right}<span style="color:#9AA6BD">${svg('right', 16)}</span></a>`;
  const html = `${CSS}<style>.scr{gap:12px}</style>
    <section class="g" style="border-radius:24px;padding:18px;display:flex;align-items:center;gap:14px"><div style="position:relative">${avatar(store.user?.name, 68, { src: store.user?.avatar })}<a href="#/profile/avatars" aria-label="Avatarni almashtirish" style="position:absolute;right:-4px;bottom:-4px;width:30px;height:30px;border-radius:15px;border:2px solid #fff;background:#27519F;color:#fff;display:flex;align-items:center;justify-content:center">${svg('edit', 14)}</a></div>
      <div style="flex:1;min-width:0"><h1 class="h" style="margin:0;font-size:20px">${esc(store.user?.name || '')}</h1><div class="v3sub">${store.cab === 'admin' ? 'Rahbar · admin' : store.cab === 'teacher' ? "O'qituvchi" : 'Sotuv menejeri'}${store.user?.ropName ? ' · ' + esc(store.user.ropName) + ' jamoasi' : ''}</div><a href="#/profile/edit" style="font-size:13px;font-weight:600">Profilni tahrirlash</a></div></section>
    <section class="g" style="border-radius:20px;padding:6px 14px">
      ${mi('Maoshim', 'wallet', store.cab === 'teacher' ? '#/u/maosh' : '#/me/maosh', r?.net != null ? `<b style="font-size:13px">${hidden() ? '•••' : fmt(r.net)}</b>` : '')}
      ${mi('Face ID davomatim', 'face', '#/me/davomat')}
      ${['admin', 'teacher'].includes(store.cab) ? '' : mi('Rejam', 'trophy', '#/plan', n.pct != null ? `<span class="v3sub">${n.pct}%</span>` : '')}
      ${store.cab === 'teacher' ? '' : mi('Statistika', 'chart', '#/leads/funnel', n.conv != null ? `<span class="v3sub">${String(n.conv).replace('.', ',')}%</span>` : '')}
      ${store.cab === 'teacher' ? '' : mi('Suhbat tahlili', 'svg:chat', '#/me', '<span class="pill" style="color:#4A5873;background:#EEF1F6">Tez kunda</span>', 'data-soon')}
      ${store.cab === 'teacher' ? '' : mi("O'quvchilarim", 'stud', '#/me/students')}</section>
    ${store.cab === 'admin' ? `<section class="g" style="border-radius:20px;padding:6px 14px">${mi('Bildirishnomalar', 'bell', '#/notif')}${mi('Onlayn ofis', 'office', '#/office')}${mi("Yo'riqnomalar", 'svg:book', '#/guides')}${mi("Barcha bo'limlar", 'svg:grid', '#/menu')}</section>` : ''}
    <section class="g" style="border-radius:20px;padding:6px 14px">${mi('Sozlamalar', 'svg:send', '#/settings')}</section>
    <button type="button" data-out style="min-height:50px;border-radius:16px;border:1px solid #FCA5A5;background:rgba(255,255,255,.7);color:#B91C1C;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px">${svg('logout', 18)}Chiqish</button>`;
  return { html, mount(el) {
    if (el.querySelector('[data-soon]')) el.querySelector('[data-soon]').onclick = e => { e.preventDefault(); sheet(`<h3>Suhbat tahlili</h3><div style="font-size:14px;color:var(--muted);line-height:1.5">Qo'ng'iroqlaringiz tahlili tez kunda shu yerda chiqadi.</div><button type="button" class="btn s" data-x>Yopish</button>`); };
    el.querySelector('[data-out]').onclick = async () => { (await import('../main.js')).logout(); };
  } };
});

// ── Profil ichidagi jamlangan sahifalar ─────────────────────────────────────
const sub = (title, eyebrow) => `<div class="v3h"><a href="#/me" class="ib g" aria-label="Orqaga">${svg('back', 20)}</a><div class="t"><div class="s">${esc(eyebrow)}</div><h1 class="h" style="font-size:22px">${esc(title)}</h1></div></div>`;
const link = (t, s2, href, right = '') => `<a href="${href}" class="v3row"><span style="flex:1;min-width:0"><b style="font-weight:600">${esc(t)}</b>${s2 ? `<div class="v3sub">${esc(s2)}</div>` : ''}</span>${right}<span style="color:#9AA6BD">${svg('right', 16)}</span></a>`;

// Maosh + jarimalar (bitta joyda)
route('/me/maosh', async () => {
  const { r } = await mySalary();
  const b = r?.breakdown || {};
  const pen = await api('/api/penalties/me?month=' + monthKey()).catch(() => null);
  const items = (pen?.penalties || []).filter(p => p.status !== 'cancelled');
  const html = `${CSS}<style>.scr{gap:12px}</style>${sub('Maoshim', `${cap(monthName())} · hisoblanmoqda`)}
    <div class="gd" style="border-radius:24px;padding:18px;color:#fff;display:grid;gap:4px"><span class="v3lbl" style="color:rgba(255,255,255,.75)">Qo'lga tegadi</span><div style="display:flex;align-items:baseline;gap:6px"><span class="h" style="font-size:34px;font-weight:700">${r?.net == null ? '—' : fmt(r.net)}</span><span style="color:rgba(255,255,255,.75)">soʻm</span></div><div style="font-size:12.5px;color:rgba(255,255,255,.75)">Oy yopilgach yakuniy summa qotadi</div></div>
    <section class="g v3c"><b class="h" style="font-size:15px">Hisoblandi</b>
      <div class="v3row"><span style="flex:1">Fix</span><b>${fmt(b.fix || 0)}</b></div>
      <div class="v3row"><span style="flex:1">Yangi oʻquvchilar</span><b>${fmt(b.perStudent || 0)}</b></div>
      <div class="v3row"><span style="flex:1">2+6 ushlab qolish</span><b>${fmt(b.retention || 0)}</b></div>
      ${b.top ? `<div class="v3row"><span style="flex:1">Top bonus</span><b>${fmt(b.top)}</b></div>` : ''}
      <div class="v3row"><span style="flex:1;font-weight:700">Jami hisoblandi</span><b>${fmt(r?.gross || 0)}</b></div></section>
    <section class="g v3c"><div style="display:flex;justify-content:space-between"><b class="h" style="font-size:15px">Jarimalar</b><b style="color:#B91C1C">${r?.penalties ? '−' + fmt(r.penalties) : '0'}</b></div>
      ${items.length ? items.map(p => `<div class="v3row"><span style="flex:1;min-width:0">${esc(p.kind === 'late' ? `Kechikish${p.minutes ? ` · ${p.minutes} daq` : ''}` : (p.reason || 'Jarima'))}<div class="v3sub">${esc(String(p.date || '').slice(0, 10))}${p.kind === 'late' ? ' · Face ID' : ''}</div></span><b style="color:#B91C1C">−${fmt(p.amount)}</b></div>`).join('') : ''}
      ${link('Jarimalar tafsiloti va qoidalar', 'qaysi kun, qanday jarima', '#/my-penalties')}</section>
    <section class="g v3c" style="padding:6px 14px">${link('Batafsil hisob va toʻlovlar tarixi', 'oldingi oylar', '#/salary')}</section>`;
  return { html };
});

// Face ID davomati + ruxsat (bitta joyda)
route('/me/davomat', async () => {
  const html = `${CSS}<style>.scr{gap:12px}</style>${sub('Face ID davomatim', 'Keldim · Tushlik · Ketdim')}
    <section class="g v3c" style="padding:6px 14px">
      ${link('Mening kunim', 'Face ID bilan belgilash, bugungi holat', '#/myday', im('face', 34))}
      ${link("Ruxsat so'rash", 'kelmaslik · kech qolish · erta ketish', '#/ruxsat', im('wait', 34))}</section>`;
  return { html };
});

// O'quvchilarim + har birining kitobi (/api/books — sotuvga faqat o'ziniki)
route('/me/students', async ({ q }) => {
  const d = await api('/api/books?tab=all').catch(() => ({ rows: [] }));
  const rows = d.rows || d.items || [];
  const by = new Map();
  rows.forEach(x => { const s = by.get(x.studentId) || { id: x.studentId, name: x.name, group: x.group, given: [], open: null }; if (x.state === 'berildi') s.given.push(x.part); else s.open = x; by.set(x.studentId, s); });
  const PART = Object.fromEntries((window.MAVR_TWOSIX.BOOK_PARTS || []).map(p => [p.id, p.label.split(' · ')[0]]));
  const term = String(q.s || '').toLowerCase();
  const f = q.f || 'all';
  let list = [...by.values()].filter(s => !term || String(s.name).toLowerCase().includes(term));
  const noBook = s => s.open && s.open.state === 'tolanmagan';
  if (f === 'nobook') list = list.filter(noBook);
  list.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const bookPill = s => s.open && s.open.state !== 'tolanmagan' ? `<span class="pill" style="color:${C.warn};background:${T.warn}">${esc(PART[s.open.part] || '')} · ${esc(window.MAVR_TWOSIX.BOOK_STATES[s.open.state] || s.open.state)}</span>`
    : noBook(s) && !s.given.length ? `<span class="pill" style="color:#B91C1C;background:#FEE2E2">Kitob olinmagan</span>`
    : s.given.length ? `<span class="pill" style="color:${C.ok};background:${T.ok}">${esc(s.given.map(p => PART[p] || p).join(', '))} ✓</span>` : '';
  const html = `${CSS}<style>.scr{gap:12px}</style>${sub("O'quvchilarim", `Men olib kelganlar · ${by.size}`)}
    <label class="g" style="display:flex;align-items:center;gap:8px;min-height:46px;padding:0 14px;border-radius:15px;color:#4A5873">${svg('search', 18)}<input type="search" data-s value="${esc(q.s || '')}" placeholder="Ism" aria-label="Ism" style="flex:1;min-width:0;border:0;background:transparent;font-size:15px;outline:0;color:#16233B"></label>
    <div class="v3chips"><button type="button" class="v3chip ${f === 'all' ? 'on' : ''}" data-f="all">Hammasi · ${by.size}</button><button type="button" class="v3chip ${f === 'nobook' ? 'on' : ''}" data-f="nobook">Kitob olinmagan · ${[...by.values()].filter(noBook).length}</button></div>
    <section class="g" style="border-radius:20px;padding:6px 14px">${list.map(s => `<a href="#/student/${encodeURIComponent(s.id)}" class="v3row">${avatar(s.name, 38)}<span style="flex:1;min-width:0"><b style="font-weight:600">${esc(s.name)}</b><div class="v3sub">${esc(s.group || '—')}</div></span>${bookPill(s)}<span style="color:#9AA6BD">${svg('right', 16)}</span></a>`).join('') || empty("O'quvchi topilmadi")}</section>
    <a href="#/bookmoney" class="g" style="display:flex;align-items:center;justify-content:center;min-height:46px;border-radius:14px;font-weight:700;font-size:13.5px">Kitob puli topshirish ›</a>`;
  return { html, mount(el) {
    el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('/me/students?' + new URLSearchParams({ f: b.dataset.f, s: q.s || '' }), true));
    let t; el.querySelector('[data-s]').oninput = e => { clearTimeout(t); t = setTimeout(() => go('/me/students?' + new URLSearchParams({ f, s: e.target.value }), true), 400); };
  } };
});
