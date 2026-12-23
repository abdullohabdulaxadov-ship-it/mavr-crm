// Admin · Akademik (kanvas «Jamoa App v3» → M-Oquvchilar, M-Guruhlar): O'quvchilar · Guruhlar · Jadval · Kitoblar.
// Ma'lumot CRM desktop bilan bir xil: /api/students (15 tadan), /api/students/counts, /api/groups.
import { route, store, api, esc, fmt, loadState } from '../core.js';
import { svg, avatar } from '../ui.js';
import { groupsList, daysLabel, staffName, courseOf } from './teach.js';
import { FLAG } from './leadsV3.js';
import { outcomeSheet, transferSheet, memberStage, stagePill, STAGES } from './enrollV4.js';
import { myManagerId } from './sales.js';

export const CSS = `<style>
.ak-h{display:flex;align-items:center;gap:12px}.ak-h h1{margin:0;font-size:24px;font-weight:700;color:#16233B;flex:1}
.ak-seg{display:flex;padding:4px;border-radius:14px;background:rgba(22,35,59,.06);gap:4px}
.ak-seg a{flex:1;min-height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;color:#4A5873;font-size:13px;font-weight:600;text-decoration:none;white-space:nowrap}
.ak-seg a.on{background:#16233B;color:#fff}
.ak-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px}.ak-chips::-webkit-scrollbar{display:none}
.ak-chip{height:34px;padding:0 12px;border-radius:17px;border:1px solid #C7D3EA;background:rgba(255,255,255,.72);color:#33415C;font-size:12.5px;font-weight:600;white-space:nowrap;flex-shrink:0;display:inline-flex;align-items:center;gap:6px;text-decoration:none}
.ak-chip.on{background:#16233B;border-color:#16233B;color:#fff}
.ak-chip.debt{border-color:rgba(214,69,69,.35);background:#FDECEC;color:#C24141}
.ak-card{border-radius:18px;padding:11px 12px;display:flex;flex-direction:column;gap:8px;text-decoration:none;color:#16233B}
.ak-pill{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:7px;white-space:nowrap;color:#1D3E7D;background:#E6EEFB}
.ak-num{min-width:24px;height:22px;padding:0 4px;box-sizing:border-box;border-radius:7px;font-size:11.5px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}
.ak-pb{height:30px;min-width:30px;padding:0 8px;border-radius:9px;border:1px solid rgba(22,35,59,.08);background:#fff;font-size:12.5px;font-weight:600;color:#33415C;display:inline-flex;align-items:center;justify-content:center;text-decoration:none}
.ak-pb.on{background:#16233B;color:#fff;border-color:#16233B}
.ak-top{position:sticky;top:0;z-index:20;display:flex;flex-direction:column;gap:10px;margin:calc(-1 * (var(--safe-t, 0px) + 18px)) -16px 0;padding:calc(var(--safe-t, 0px) + 14px) 16px 10px;background:rgba(238,242,250,.86);backdrop-filter:blur(18px) saturate(160%);-webkit-backdrop-filter:blur(18px) saturate(160%);border-bottom:1px solid rgba(22,35,59,.06)}
</style>`;
const SEG = on => `<nav class="ak-seg" aria-label="Akademik bo'limlari">${[["O'quvchilar", '#/ak'], ['Guruhlar', '#/ak/groups'], ['Jadval', '#/ak/jadval'], ['Kitoblar', '#/books']].map(([l, h]) => `<a href="${h}" class="${l === on ? 'on' : ''}" ${l === on ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
const HEAD = (t, extra = '') => `<div class="ak-h"><h1 class="h">${esc(t)}</h1>${extra}</div>`;
export const staffChip = (name, sz = 16) => {
  if (!name) return `<span style="display:inline-flex;align-items:center;gap:5px"><span style="width:${sz}px;height:${sz}px;border-radius:50%;background:rgba(22,35,59,.08);color:#8A97AE;display:inline-flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 21c0-4.6 3.7-7.6 8.2-7.6s8.2 3 8.2 7.6z"/></svg></span><span style="font-size:11.5px;font-weight:600;color:#8A97AE">Noma'lum</span></span>`;
  const k = String(name).trim().toLowerCase(); const L = store.state?.hrEmployees || [];
  const e = L.find(x => String(x.name || '').trim().toLowerCase() === k) || L.find(x => String(x.name || '').toLowerCase().split(/\s+/)[0] === k.split(/\s+/)[0]);
  const url = e?.avatar || e?.photo || e?.photoUrl || '';
  return `<span style="display:inline-flex;align-items:center;gap:5px;min-width:0">${url ? `<img src="${esc(url)}" alt="" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;flex:none">` : ''}<span style="font-size:11.5px;font-weight:600;color:#33415C;white-space:nowrap">${esc(String(name).split(' ')[0])}</span></span>`;
};
const mgrName = id => id ? ((store.state?.salesManagers || []).find(m => m.id === id)?.name || '') : '';
export const fl = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 && /(ov|ev|va|ova|eva|iy|bek|xon|jon)$/i.test(p[0]) ? `${p[1]} ${p[0]}` : String(n || ''); };
const LC = [['active', 'Faol'], ['trial', 'Sinovda'], ['frozen', 'Muzlatilgan'], ['left', 'Tark etgan'], ['graduated', 'Tamomlagan'], ['unassigned', 'Guruhsiz']];
const PS = 15;

route('/ak', async ({ q }) => {
  await loadState().catch(() => {});
  const lc = q.lc || 'active'; const page = Math.max(1, Number(q.p) || 1); const all = q.all === '1'; const debt = q.debt === '1';
  const base = { lifecycle: lc, ...(debt ? { balanceState: 'debt' } : {}) };
  const qs = o => new URLSearchParams({ ...base, ...o }).toString();
  const [counts, first, nd] = await Promise.all([
    api('/api/students/counts').catch(() => null),
    api('/api/students?' + qs({ page: String(all ? 1 : page), pageSize: all ? '50' : String(PS) })),
    api('/api/students?page=1&pageSize=1&lifecycle=active&balanceState=debt').catch(() => null),
  ]);
  const data = first?.data || []; const pg = first?.pagination || { page: 1, totalPages: 1, totalItems: data.length };
  if (all && pg.totalPages > 1) {
    const rest = await Promise.all(Array.from({ length: Math.min(pg.totalPages, 40) - 1 }, (_, i) => api('/api/students?' + qs({ page: String(i + 2), pageSize: '50' })).catch(() => null)));
    rest.forEach(r => r?.data && data.push(...r.data));
  }
  const cc = counts?.counts || counts || {};
  const link = o => '#/ak?' + new URLSearchParams({ lc, ...(debt ? { debt: '1' } : {}), ...o }).toString();
  const chips = `<div class="ak-chips">${LC.map(([k, l]) => `<a class="ak-chip ${k === lc && !debt ? 'on' : ''}" href="#/ak?lc=${k}">${l} <span style="opacity:.6">${Number(cc[k]) || 0}</span></a>`).join('')}</div>
    <div class="ak-chips"><a class="ak-chip debt ${debt ? 'on' : ''}" href="#/ak?debt=1"><i style="width:7px;height:7px;border-radius:50%;background:${debt ? '#fff' : '#D64545'}"></i>Qarzdorlar ${nd?.pagination?.totalItems ?? ''}</a><a class="ak-chip" href="#/students/filter">Filtr ${svg('filter', 14)}</a><a class="ak-chip" href="#/students/new">+ O'quvchi qo'shish</a></div>`;
  const num = (n, c, bg) => `<b class="ak-num" style="color:${c};background:${n == null ? 'transparent' : bg}">${n == null ? '—' : n}</b>`;
  const card = s => {
    const g = (s.groups || []).find(x => x.status !== 'archived') || (s.groups || [])[0] || {};
    const a = s.attendance || {}; const bal = s.balance?.amount;
    const b = bal == null ? '—' : (bal < 0 ? '−' : '') + fmt(Math.abs(bal));
    return `<a class="ak-card g" href="#/ak/s/${encodeURIComponent(s.id)}">
      <div style="display:flex;align-items:center;gap:10px">${avatar(s.name, 36, { src: s.avatarUrl || '' })}<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px"><b style="font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(fl(s.name))}</b>${s.twoSix || s.category === '2+6' ? '<img src="images/v2/twosix-logo.png" alt="2+6" style="height:9px">' : ''}</div>
      <div style="display:flex;align-items:center;gap:6px;font-size:12px;color:#4A5873;margin-top:2px"><b style="color:#1D3E7D">${esc(g.name || s.groupName || '—')}</b>${g.level ? `<span class="ak-pill">${esc(g.level)}</span>` : ''}</div></div>
      <b style="font-size:13.5px;white-space:nowrap;color:${bal == null ? '#8A97AE' : bal < 0 ? '#D64545' : '#16233B'}">${b}</b></div>
      <div style="display:flex;align-items:center;gap:6px;padding-top:8px;border-top:1px solid rgba(22,35,59,.06)">${staffChip(g.teacherName || staffName(g.teacherId))}<span style="color:#C5CEDD">|</span>${staffChip(s.managerName || mgrName(s.managerId))}<span style="flex:1"></span>${num(a.came, '#1F8A5B', '#E3F5EA')}${num(a.missed, '#D64545', '#FCE7E7')}${num(a.left, '#1D3E7D', '#E6EEFB')}</div></a>`;
  };
  const tp = pg.totalPages || 1; const pages = all ? [] : Array.from({ length: tp }, (_, k) => k + 1).filter(k => k === 1 || k === tp || Math.abs(k - page) <= 1);
  const from = pg.totalItems ? (page - 1) * PS + 1 : 0;
  const pager = `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><span style="font-size:12px;color:#6B7A95">${all ? `Hammasi · ${data.length}` : `${from}–${Math.min(pg.totalItems || 0, from + data.length - 1)} / ${pg.totalItems || 0}`}</span><span style="flex:1"></span>
    <a class="ak-pb ${all ? 'on' : ''}" href="${link(all ? {} : { all: '1' })}" style="font-weight:700">${all ? '15 tadan' : 'Hammasi'}</a>
    ${all ? '' : `${page > 1 ? `<a class="ak-pb" href="${link({ p: page - 1 })}" aria-label="Oldingi">‹</a>` : ''}${pages.map((k, i) => `${i && k - pages[i - 1] > 1 ? '<span style="color:#8A97AE">…</span>' : ''}<a class="ak-pb ${k === page ? 'on' : ''}" href="${link({ p: k })}">${k}</a>`).join('')}${page < tp ? `<a class="ak-pb" href="${link({ p: page + 1 })}" aria-label="Keyingi">›</a>` : ''}`}</div>`;
  const html = `${CSS}<style>.scr{gap:12px}</style><div class="ak-top">${HEAD('Akademik', `<a href="#/search" class="ib g" aria-label="Qidirish">${svg('search', 20)}</a>`)}${SEG("O'quvchilar")}${chips}</div>
    ${data.map(card).join('') || `<div class="g" style="border-radius:18px;padding:18px;text-align:center;color:#4A5873">O'quvchi topilmadi</div>`}${pager}`;
  return { html };
});

// 2026-12-17 (Abdulloh): sotuv menejerining «Jadval»i ham shu dizaynda (bayroqchalar, son/sig'im, guruh sahifasi o'quvchilar+menejerlari bilan)
export async function groupsScreen(q, opt = {}) {
  const base = opt.base || '#/ak/groups'; const teacher = Boolean(opt.teacher); const sales = Boolean(opt.sales) || teacher;
  await loadState().catch(() => {});
  const d = await groupsList();
  const st = q.st || (teacher ? 'active' : sales ? 'upcoming' : 'active');
  const all = (d.groups || []).filter(g => !g.archived);
  const gst = g => g.opening ? 'upcoming' : 'active';
  // 2026-12-15 (Abdulloh): har guruh oldida til bayroqchasi + til bo'yicha tanlov
  const LANGS = ['english', 'german', 'korean', 'pmt'];
  const glang = g => { const c = (courseOf(g)?.lang || g.salesLang || '').toLowerCase(); if (LANGS.includes(c)) return c; const n = String(g.name || '').trim();
    return /^PMT/i.test(n) ? 'pmt' : /^D\s*\d/i.test(n) ? 'german' : /^K\s*\d/i.test(n) ? 'korean' : /^A\s*-?\d/i.test(n) ? 'english' : ''; };
  const lang = LANGS.includes(q.l) ? q.l : '';
  const flag = (l, w = 22, h = 15) => FLAG[l] ? `<span aria-hidden="true" style="display:inline-block;width:${w}px;height:${h}px;border-radius:4px;overflow:hidden;flex:none;box-shadow:0 2px 5px rgba(22,35,59,.25)">${FLAG[l].replace('width="28" height="19"', `width="${w}" height="${h}"`)}</span>` : '';
  const list = all.filter(g => (st === 'all' || gst(g) === st) && (!lang || glang(g) === lang)).sort((a, b) => String(a.name).localeCompare(String(b.name), 'uz', { numeric: true }));
  const rooms = d.settings?.rooms || [];
  const card = g => {
    const room = rooms.find(r => r.id === g.roomId); const cap = room?.capacity || Number(g.target) || 0; const n = g.counts?.active ?? 0;
    const pct = cap ? Math.min(100, Math.round(n / cap * 100)) : 0; const over = cap && n > cap;
    return `<a class="ak-card g" href="#/ak/g/${encodeURIComponent(g.id)}${teacher ? '?from=u' : sales ? '?from=jadval' : ''}">
      <div style="display:flex;align-items:center;gap:8px">${flag(glang(g))}<b class="h" style="font-size:17px">${esc(g.name)}</b>${g.level ? `<span class="ak-pill">${esc(g.level)}</span>` : ''}${g.enrollLocked && !CANLOCK() ? '<span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:7px;background:#FEE2E2;color:#B91C1C">🔒 Qabul yopiq</span>' : ''}<span style="flex:1"></span>${CANLOCK() ? `<button type="button" data-lock="${esc(g.id)}" data-on="${g.enrollLocked ? 1 : ''}" aria-label="${g.enrollLocked ? 'Qulflangan — ochish' : 'Ochiq — qulflash'}" title="${g.enrollLocked ? 'Qulflangan — bosib oching' : 'Ochiq — bosib qulflang'}" style="width:40px;height:34px;border-radius:11px;border:1.5px solid ${g.enrollLocked ? '#DC2626' : 'rgba(22,35,59,.15)'};background:${g.enrollLocked ? '#FEE2E2' : '#fff'};font-size:18px;line-height:1;padding:0">${g.enrollLocked ? '🔒' : '🔓'}</button>` : ''}${g.telegramLink ? `<span style="height:28px;padding:0 10px;border-radius:10px;background:#fff;border:1px solid rgba(22,35,59,.08);display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:#33415C">${svg('send', 13)}Chat</span>` : ''}</div>
      <div style="display:flex;align-items:center;gap:7px;font-size:12.5px;color:#4A5873;flex-wrap:wrap">${staffChip(staffName(g.teacherId) || g.teacherName || 'Ustoz belgilanmagan')}<span>·</span><span style="padding:1px 7px;border-radius:7px;background:rgba(22,35,59,.06);font-weight:600;color:#33415C">${esc(daysLabel(g))}</span><b style="color:#16233B">${esc(g.timeStart || '')}</b>${room ? `<span>·</span><b style="color:#1D3E7D">${esc(room.name)}</b>` : ''}</div>
      ${cap ? `<div style="display:flex;align-items:center;gap:8px"><b style="font-size:12.5px">${n}</b><span style="flex:1;height:5px;border-radius:3px;background:rgba(22,35,59,.08);overflow:hidden"><i style="display:block;height:100%;width:${pct}%;background:${over ? '#C24141' : '#3568C4'}"></i></span><span style="font-size:11.5px;color:#8A97AE">${n}/${cap}${over ? " · to'lgan" : ''}</span></div>` : `<div style="font-size:12.5px;color:#4A5873"><b style="color:#16233B">${n}</b> o'quvchi${g.counts?.temporary ? ` · ${g.counts.temporary} vaqtinchalik` : ''} · xona belgilanmagan</div>`}</a>`;
  };
  const cnt = k => all.filter(g => (k === 'all' || gst(g) === k) && (!lang || glang(g) === lang)).length;
  const lnk = o => base + '?' + new URLSearchParams(Object.entries({ st, l: lang, ...o }).filter(([, v]) => v)).toString();
  const flags = `<div style="display:flex;gap:4px;align-items:center">${LANGS.map(l => `<a href="${lnk({ l: lang === l ? '' : l })}" aria-label="${l}" aria-pressed="${lang === l}" style="width:44px;height:40px;border-radius:12px;display:flex;align-items:center;justify-content:center;background:${lang === l ? '#E6EDF9' : 'transparent'};box-shadow:${lang === l ? 'inset 0 0 0 2px #27519F' : 'none'}">${flag(l, 28, 19)}</a>`).join('')}</div>`;
  const html = `${CSS}<style>.scr{gap:12px}</style><div class="ak-top">${sales ? `<div class="ak-h"><div><div style="font-size:12.5px;color:#4A5873;font-weight:600">${teacher ? 'Faqat sizning guruhlaringiz' : "Guruhlar va o'quvchilar"}</div><h1 class="h">${teacher ? 'Guruhlarim' : 'Jadval'}</h1></div></div>` : HEAD('Akademik', `<a href="#/search" class="ib g" aria-label="Qidirish">${svg('search', 20)}</a>`)}${sales ? '' : SEG('Guruhlar')}
    <div class="ak-chips">${[['active', 'Mavjud'], ['upcoming', 'Ochilayotgan'], ['all', 'Hammasi']].map(([k, l]) => `<a class="ak-chip ${k === st ? 'on' : ''}" href="${lnk({ st: k })}">${l} <span style="opacity:.6">${cnt(k)}</span></a>`).join('')}${sales ? '' : '<a class="ak-chip" href="#/groups/new">+ Guruh ochish</a>'}</div>${flags}</div>
    ${list.map(card).join('') || `<div class="g" style="border-radius:18px;padding:18px;text-align:center;color:#4A5873">Guruh yo'q</div>`}`;
  return { html, mount(el) { bindLock(el); try { sessionStorage.setItem('mv_glist', location.hash); } catch {} } };
}
// 2026-12-20 (Abdulloh): ochilayotgan guruhga qulf — faqat admin/boshqaruvchi qo'yadi; sotuvchi ro'yxatni ko'radi, yangi o'quvchi yoza olmaydi
export const CANLOCK = () => ['admin', 'manager'].includes(store.cab) || ['admin', 'boshqaruvchi', 'boshliq'].includes(store.user?.role);
function bindLock(el) {
  el.querySelectorAll('[data-lock]').forEach(b => b.onclick = async ev => {
    ev.preventDefault(); ev.stopPropagation(); b.disabled = true;
    try { await api(`/api/groups/${encodeURIComponent(b.dataset.lock)}/enroll-lock`, { method: 'POST', body: { locked: !b.dataset.on } }); await groupsList(true).catch(() => {}); location.hash = location.hash.replace(/&?_r=\d+/, '') + (location.hash.includes('?') ? '&' : '?') + '_r=' + Date.now(); }
    catch (e) { alert(e.message || 'Saqlanmadi'); b.disabled = false; }
  });
}
route('/ak/groups', ({ q }) => groupsScreen(q));

// ── Guruh davomati (kanvas M-GuruhDavomat + M-Belgilar) ─────────────────────
const C2 = 'width:30px;height:28px;border-radius:8px;display:flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box';
const OK = '<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg>';
const OK2 = '<svg aria-hidden="true" width="17" height="12" viewBox="0 0 32 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12l5 5 9-10"/><path d="M14 16l1.5 1.5 9-10"/></svg>';
const XX = '<svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>';
const CELL = { k: `<span style="${C2};background:#E3F5EA;color:#1F9D55">${OK}</span>`, y: `<span style="${C2};background:#FFF1CC;color:#B7791F">${OK}</span>`, f: `<span style="${C2};background:#D6F0E0;color:#137A43">${OK2}</span>`,
  x: `<span style="${C2};background:#FCE7E7;color:#D64545">${XX}</span>`, e: `<span style="${C2};background:#FFF1CC;color:#B7791F">${XX}</span>`, n: `<span style="${C2};background:#F1F4F9;border:1px dashed #D5DCE8"></span>`, fut: `<span style="${C2};background:rgba(22,35,59,.03)"></span>` };
const WD = ['Ya', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha'];
const MON = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
const pcol = p => p == null ? '#8A97AE' : p >= 80 ? '#1F8A5B' : p >= 60 ? '#B7791F' : '#D14343';
const today = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);

route('/ak/g/:id', async ({ id, q }) => {
  await loadState().catch(() => {});
  const month = /^\d{4}-\d{2}$/.test(q.m || '') ? q.m : today().slice(0, 7);
  const [det, att, gl] = await Promise.all([api(`/api/groups/${encodeURIComponent(id)}`), api(`/api/groups/${encodeURIComponent(id)}/attendance?month=${month}`).catch(() => null), groupsList().catch(() => null)]);
  const g = det.group || {}; const room = (gl?.settings?.rooms || []).find(r => r.id === g.roomId);
  const t0 = att?.today || today(); const off = new Set(att?.offDays || []);
  const lessons = [...new Set([...(att?.lessons || []), ...off])].sort();
  const marks = new Map((att?.marks || []).map(m => [`${m.studentId}|${m.date}`, m]));
  const ts = new Set(att?.twoSix?.studentIds || []); const face = new Set((att?.twoSix?.face || []).map(f => `${f.studentId}|${f.date}`));
  const mem = (det.members || []).filter(m => m.status !== 'archived');
  const is26 = m => ts.has(m.studentId) || m.twoSix;
  // 2026-12-17: ustoz — guruh sahifasi faqat ko'rish uchun; Hammasi / 2+6 / Boshqalar filtri
  const VIEW = store.cab === 'teacher';
  // 2026-12-21: filtr — 2+6 bosqichlari bo'yicha (Google Sheets holatlari): To'lov qildi · Tasdiqlandi · Ro'yxatdan o'tdi · Ro'yx. kerak · Naqd · Bekor
  const STG_ORDER = ['pay', 'tas', 'reg', 'kk', 'naqd'];
  const stOf = m => memberStage(m) || (is26(m) ? '' : '');
  const F = STG_ORDER.includes(q.f) ? q.f : (q.f === '26' ? '26' : q.f === 'o' ? 'o' : '');
  const rows = [...mem.filter(is26), ...mem.filter(m => !is26(m))].filter(m => !F || (F === '26' ? is26(m) : F === 'o' ? !is26(m) : stOf(m) === F));
  const code = (m, d) => { const mk = marks.get(`${m.studentId}|${d}`); if (d > t0) return 'fut'; if (!mk) return 'n'; if (mk.status === 'absent') return 'x'; if (mk.status === 'excused') return 'e'; return is26(m) ? (face.has(`${m.studentId}|${d}`) ? 'f' : 'y') : 'k'; };
  const pend = rows.filter(is26).reduce((n, m) => n + lessons.filter(d => ['y'].includes(code(m, d))).length, 0);
  const debt = mem.filter(m => Number(m.balance) < 0).length;
  const past = lessons.filter(d => d <= t0 && !off.has(d)); const allMk = rows.flatMap(m => past.map(d => code(m, d))).filter(c => c !== 'n');
  const grpPct = allMk.length ? Math.round(allMk.filter(c => 'kyf'.includes(c)).length / allMk.length * 100) : null;
  const stat = (k, v, red) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:1px"><b class="h" style="font-size:17px;color:${red ? '#C24141' : '#16233B'}">${v}</b><span style="font-size:10px;font-weight:700;color:#8A97AE;letter-spacing:.04em">${k}</span></div>`;
  const [y, mm] = month.split('-').map(Number); const sh = k => { const d = new Date(y, mm - 1 + k, 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
  const head = `<div style="display:flex;align-items:flex-end;gap:6px;padding:2px 6px 4px;position:sticky;top:0;background:#F6F9FE;z-index:2"><span style="width:104px;flex:none;font-size:10.5px;font-weight:700;color:#8A97AE">O'QUVCHI</span>${lessons.map(d => { const n = Number(d.slice(8)); const isT = d === t0; return `<div style="width:30px;flex:none;text-align:center;line-height:1.1"><div style="font-size:11.5px;font-weight:700;${isT ? 'color:#fff;background:#2F6FE4;border-radius:7px' : 'color:#3A4A66'}">${n}</div><div style="font-size:9px;color:#6B7A95;font-weight:600">${WD[new Date(d + 'T00:00:00Z').getUTCDay()]}</div></div>`; }).join('')}<span style="width:52px;flex:none;text-align:right;font-size:10.5px;font-weight:700;color:#8A97AE">%</span></div>`;
  const body = rows.map(m => {
    const pp = past.filter(d => code(m, d) !== 'n'); const p = pp.length ? Math.round(pp.filter(d => 'kyf'.includes(code(m, d))).length / pp.length * 100) : null;
    return `<div style="display:flex;align-items:center;gap:6px;padding:5px 6px;border-radius:12px;background:rgba(255,255,255,.6)"><a href="#/ak/s/${encodeURIComponent(m.studentId)}" style="width:104px;flex:none;display:flex;align-items:center;gap:6px;text-decoration:none;color:#16233B;position:sticky;left:0;background:inherit">${avatar(m.name, 24, { src: m.avatarUrl || '' })}<span style="display:flex;flex-direction:column;min-width:0"><span style="font-size:11.5px;font-weight:600;line-height:1.15;overflow:hidden;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(fl(m.name))}</span><span style="font-size:9.5px;font-weight:600;color:#27519F;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:1px">👤 ${esc(m.managerName ? String(m.managerName).split(' ')[0] : 'menejer yo\'q')}</span>${stagePill(memberStage(m), { small: true })}</span></a>${lessons.map(d => `<button type="button" data-cell data-sid="${esc(m.studentId)}" data-d="${d}" data-n="${esc(fl(m.name))}" data-c="${code(m, d)}" ${d > t0 ? 'disabled' : ''} style="border:0;padding:0;background:transparent;flex:none" aria-label="${esc(fl(m.name))} ${d}">${CELL[code(m, d)]}</button>`).join('')}<span style="width:52px;flex:none;display:flex;flex-direction:column;align-items:flex-end"><b style="font-size:12px;color:${pcol(p)}">${p == null ? '—' : p + '%'}</b>${is26(m) ? '<img src="images/v2/twosix-logo.png" alt="2+6" style="height:8px;margin-top:2px">' : ''}</span></div>`;
  }).join('');
  const html = `${CSS}<style>.scr{gap:12px}</style>
    <div class="ak-top"><div class="ak-h"><a href="${(() => { const b = q.from === 'jadval' ? '#/jadval' : q.from === 'u' ? '#/u/groups' : '#/ak/groups'; let s0 = ''; try { s0 = sessionStorage.getItem('mv_glist') || ''; } catch {} return s0.split('?')[0] === b ? s0.replace(/&?_r=\d+/, '') : b; })()}" class="ib g" aria-label="Orqaga">${svg('back', 20)}</a><div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:7px"><h1 class="h" style="margin:0;font-size:24px">${esc(g.name || '')}</h1>${g.level ? `<span class="ak-pill">${esc(g.level)}</span>` : ''}</div><div style="display:flex;align-items:center;gap:6px;font-size:12px;color:#4A5873;margin-top:3px;flex-wrap:wrap">${staffChip(staffName(g.teacherId))}<span>${esc(daysLabel(g))} · <b style="color:#16233B">${esc(g.timeStart || '')}</b>${room ? ` · <b style="color:#1D3E7D">${esc(room.name)}</b>` : ''}</span></div></div><a href="#/group/${encodeURIComponent(id)}" class="ib g" aria-label="Batafsil">${svg('right', 20)}</a></div></div>
    <div class="g" style="border-radius:18px;padding:10px 6px;display:flex">${stat("O‘QUVCHI", `${mem.length}${room?.capacity ? '/' + room.capacity : ''}`)}${stat('DAVOMAT', grpPct == null ? '—' : grpPct + '%')}${VIEW ? stat('2+6', mem.filter(is26).length) : stat('QARZDOR', debt + ' ta', debt > 0)}${stat('2+6 KUTMOQDA', pend)}</div>
    <div class="ak-chips">${[['', `Hammasi ${mem.length}`, ''], ...STG_ORDER.map(k => [k, `${STAGES[k][1]} ${mem.filter(m => stOf(m) === k).length}`, STAGES[k][2]]).filter(([k, l]) => !l.endsWith(' 0') || F === k)].map(([k, l, c]) => `<a class="ak-chip ${F === k ? 'on' : ''}" href="#/ak/g/${encodeURIComponent(id)}?${new URLSearchParams(Object.entries({ m: q.m || '', from: q.from || '', f: k }).filter(([, v]) => v))}">${c ? `<svg aria-hidden="true" width="7" height="7" viewBox="0 0 10 10"><circle cx="5" cy="5" r="5" fill="${c}"/></svg>` : ''}${l}</a>`).join('')}</div>
    <div style="display:flex;gap:8px">${g.telegramLink ? `<a href="${esc(g.telegramLink)}" target="_blank" rel="noopener" class="ak-chip" style="flex:1;justify-content:center">${svg('send', 14)}Chat</a>` : ''}<a href="#/group/${encodeURIComponent(id)}" class="ak-chip on" style="flex:1.4;justify-content:center">+ O'quvchi · amallar</a></div>
    <div style="display:flex;align-items:center;gap:6px"><a class="ak-pb" href="#/ak/g/${encodeURIComponent(id)}?m=${sh(-1)}" aria-label="Oldingi oy">‹</a><b style="font-size:13.5px;flex:1;text-align:center">${MON[mm - 1]} ${y}</b><a class="ak-pb" href="#/ak/g/${encodeURIComponent(id)}?m=${sh(1)}" aria-label="Keyingi oy">›</a></div>
    <section class="g" style="border-radius:22px;padding:0 6px 8px"><div style="overflow:auto;max-height:calc(100vh - 230px);display:flex;flex-direction:column;gap:5px;overscroll-behavior:contain">${lessons.length ? head + body : '<div style="padding:16px;text-align:center;color:#4A5873">Bu oyda dars kuni yo\'q</div>'}</div></section>
    <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:11px;color:#4A5873;font-weight:600"><span>${CELL.k.replace('width:30px;height:28px', 'width:16px;height:14px')}</span>Keldi<span>${CELL.x.replace('width:30px;height:28px', 'width:16px;height:14px')}</span>Kelmadi<span>${CELL.y.replace('width:30px;height:28px', 'width:16px;height:14px')}</span>Face ID kutilmoqda<span>${CELL.f.replace('width:30px;height:28px', 'width:16px;height:14px')}</span>Face ID</div>`;
  return { html: VIEW ? html.replace(/<a href="#\/group\/[^"]*" class="ak-chip on"[^>]*>[\s\S]*?<\/a>/, '') + '<div style="font-size:11.5px;color:#6B7A95;text-align:center">Bu yerda faqat ko\'rish — belgilash «Davomat» bo\'limida</div>' : html, mount(el) {
    if (g.enrollLocked || CANLOCK()) { el.querySelector('.ak-top')?.insertAdjacentHTML('afterend', `<div class="g" style="border-radius:16px;padding:10px 12px;display:flex;align-items:center;gap:10px;${g.enrollLocked ? 'background:#FEE2E2' : ''}"><span style="flex:1;font-size:13px;font-weight:700;color:${g.enrollLocked ? '#B91C1C' : '#16233B'}">${g.enrollLocked ? "🔒 Bu guruhga hozir o'quvchi qabul qilinmayapti — yetarli o'quvchi bor" : "Qabul ochiq"}</span>${CANLOCK() ? `<button type="button" data-lock="${esc(g.id)}" data-on="${g.enrollLocked ? 1 : ''}" style="height:34px;padding:0 12px;border-radius:11px;border:0;background:${g.enrollLocked ? '#fff' : '#16233B'};color:${g.enrollLocked ? '#B91C1C' : '#fff'};font:700 12.5px inherit">${g.enrollLocked ? '🔓 Ochish' : '🔒 Qulflash'}</button>` : ''}</div>`); bindLock(el); }
    if (VIEW) { el.querySelectorAll('[data-cell]').forEach(b => { b.disabled = true; }); return; }
    // 2026-12-18: sotuv menejeri — faqat o'zi olib kelgan o'quvchiga davomat; belgidan keyin natija savoli
    const SALES = store.cab === 'sales'; const me = myManagerId(); const DROPR = ["Qimmat", "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi', 'Javob bermadi', 'Uzoq', 'Fikridan qaytdi', 'Qiziqmay qoldi', "Ota-onasi rozi bo'lmadi", "Darsni tushunmadi / qiyin bo'ldi", "O'qishga vaqti yo'q"];
    if (SALES) el.querySelectorAll('[data-cell]').forEach(b => { const mm = mem.find(x => x.studentId === b.dataset.sid); if (!mm || !me || mm.managerId !== me) { b.disabled = true; b.style.opacity = '.55'; } });
    const canFace = ['admin', 'manager'].includes(store.cab) || ['admin', 'rop', 'boshliq', 'boshqaruvchi'].includes(store.user?.role);
    const mkNote = (sid, d) => { const k0 = marks.get(`${sid}|${d}`); return k0 && ['absent', 'excused'].includes(k0.status) && k0.note ? 'sabab: ' + esc(k0.note) : ''; };
    const put = async (sid, d, status, note) => { await api(`/api/groups/${encodeURIComponent(id)}/attendance`, { method: 'PUT', body: { studentId: sid, date: d, status, ...(note ? { note } : {}) } }); };
    el.querySelectorAll('[data-cell]').forEach(b => b.onclick = () => {
      const { sid, d, n, c } = b.dataset; const t26 = ts.has(sid);
      const row = (k, cell, t, sub, on) => `<button type="button" data-k="${k}" style="display:flex;align-items:center;gap:12px;width:100%;padding:11px 8px;border:0;border-top:1px solid rgba(22,35,59,.07);border-radius:12px;background:${on ? 'rgba(53,104,196,.07)' : 'transparent'};text-align:left;font:inherit">${cell.replace('width:30px;height:28px', 'width:44px;height:32px')}<span style="flex:1"><b style="display:block;font-size:14px;color:#16233B">${t}</b>${sub ? `<span style="font-size:11.5px;color:#8A97AE">${sub}</span>` : ''}</span>${on ? '<b style="color:#1D3E7D">✓</b>' : ''}</button>`;
      const dt = new Date(d + 'T00:00:00Z');
      const main = `${row('present', t26 ? CELL.y : CELL.k, t26 ? 'Keldi · Face ID kutilmoqda' : 'Keldi', t26 ? 'ustoz, sotuv yoki qabulxona belgilaydi' : '', c === 'k' || c === 'y')}${row('absent', CELL.x, 'Kelmadi', mkNote(sid, d) || "keyin so'raladi: sabab va keyingi qadam", c === 'x' || c === 'e')}${t26 && canFace ? row('face', CELL.f, 'Face ID tasdiqlangan', 'admin, boshqaruvchi yoki ROP', c === 'f') : ''}${c !== 'n' ? row('none', CELL.n, 'Belgilanmagan', 'belgini olib tashlash') : ''}${(() => { const mm = mem.find(x => x.studentId === sid); return mm?.data?.temporary ? row('activate', CELL.k, 'Faollashtirish', "vaqtinchalik o'quvchi faol bo'ladi, lid «Faollashtirish · to'lov» ga o'tadi") : ''; })()}`;
      const ov = document.createElement('div');
      ov.innerHTML = `<div data-bg style="position:fixed;inset:0;background:rgba(22,35,59,.32);z-index:1400"></div><div role="dialog" aria-label="Belgilar" style="position:fixed;left:0;right:0;bottom:0;z-index:1401;max-width:520px;margin:0 auto;background:rgba(255,255,255,.98);border-radius:28px 28px 0 0;padding:10px 16px calc(24px + env(safe-area-inset-bottom));box-shadow:0 -20px 50px rgba(22,35,59,.2);font-family:Inter,sans-serif"><div style="width:40px;height:5px;border-radius:3px;background:#D5DCE8;margin:0 auto 12px"></div><div style="display:flex;align-items:center;gap:10px;padding:0 4px 10px"><div style="flex:1"><b style="font-size:15px;color:#16233B">${esc(n)}</b><div style="font-size:12px;color:#6B7A95">${dt.getUTCDate()}-${MON[dt.getUTCMonth()].toLowerCase()}, ${WD[dt.getUTCDay()]} · ${esc(g.name || '')}</div></div><button type="button" data-x aria-label="Yopish" style="width:34px;height:34px;border-radius:17px;border:0;background:rgba(22,35,59,.06);color:#4A5873">✕</button></div><div data-l>${main}</div></div>`;
      document.body.appendChild(ov);
      const close = () => ov.remove(); ov.querySelector('[data-bg]').onclick = close; ov.querySelector('[data-x]').onclick = close;
      const done = async fn => { try { await fn(); close(); location.hash = location.hash.replace(/&?_r=\d+/, '') + (location.hash.includes('?') ? '&' : '?') + '_r=' + Date.now(); } catch (e) { alert(e.message || 'Saqlanmadi'); } };
      ov.querySelectorAll('[data-k]').forEach(x => x.onclick = () => {
        const k = x.dataset.k;
        const mmT = mem.find(x => x.studentId === sid);
        if (k === 'absent' && mmT?.leadId && (mmT.data?.temporary || SALES)) {
          const mm = mmT;
          const opt = (kk, t, sub, ic) => `<button type="button" data-ab="${kk}" style="display:flex;align-items:center;gap:12px;width:100%;padding:12px 8px;border:0;border-top:1px solid rgba(22,35,59,.07);background:transparent;text-align:left;font:inherit"><span style="width:44px;height:36px;border-radius:10px;background:#F1F4FA;display:flex;align-items:center;justify-content:center;font-size:18px">${ic}</span><span><b style="font-size:15px;color:#16233B">${t}</b><div style="font-size:12px;color:#6B7A95">${sub}</div></span></button>`;
          ov.querySelector('[data-l]').innerHTML = `<div style="padding:2px 6px 8px;font-size:12px;color:#6B7A95">Kelmadi — nima bo'ldi?</div>${opt('next', 'Keyingi darsga keladi', 'davomatga «kelmadi», izohga yoziladi', '📅')}${opt('move', "Guruhini o'zgartirish", "boshqa guruhni tanlab o'tkazasiz", '↪')}${opt('drop', "O'qimaydigan bo'ldi", "guruhdan chiqadi, lid «Muvaffaqiyatsiz sotuv»ga o'tadi", '✕')}`;
          const reload = () => { location.hash = location.hash.replace(/&?_r=\d+/, '') + (location.hash.includes('?') ? '&' : '?') + '_r=' + Date.now(); };
          const dmx = x => `${Number(x.slice(8))}-${MON[Number(x.slice(5, 7)) - 1].toLowerCase()}`;
          ov.querySelectorAll('[data-ab]').forEach(z => z.onclick = async () => {
            const a = z.dataset.ab;
            try {
              if (a === 'drop') {
                ov.querySelector('[data-l]').innerHTML = `<div style="padding:6px 6px 10px;display:flex;flex-direction:column;gap:10px"><b style="font-size:16px;color:#16233B">O'quvchi guruhdan chiqarilishini tasdiqlaysizmi?</b><div style="font-size:13.5px;line-height:1.5;color:#33415C">${esc(mm?.name || '')} «vaqtinchalik o'quvchi» holatidan chiqadi va lid <b>«Muvaffaqiyatsiz sotuv»</b>ga o'tadi. U guruh ro'yxatidan chiqadi, lid izohiga ${esc(dmx(d))} darsiga kelmagani yoziladi. Rozimisiz?</div><div style="font-size:12px;font-weight:700;color:#6B7A95;letter-spacing:.04em">SABABI</div><div style="display:flex;flex-wrap:wrap;gap:6px">${DROPR.map(x => `<button type="button" data-rs="${esc(x)}" style="padding:8px 11px;border-radius:11px;border:1px solid rgba(22,35,59,.14);background:#fff;font:600 13px inherit;color:#16233B">${esc(x)}</button>`).join('')}<button type="button" data-rs data-ro style="padding:8px 11px;border-radius:11px;border:1px solid rgba(22,35,59,.14);background:#fff;font:600 13px inherit;color:#16233B">✍️ Boshqa (yozish)</button></div><div style="display:flex;gap:8px"><button type="button" data-no style="flex:1;height:46px;border:0;border-radius:13px;background:rgba(22,35,59,.06);font:600 14px inherit">Yo'q</button><button type="button" data-yes style="flex:1;height:46px;border:0;border-radius:13px;background:#B91C1C;color:#fff;font:700 14px inherit">Ha, roziman</button></div></div>`;
                ov.querySelector('[data-no]').onclick = close;
                let rsn = ''; ov.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { if (b.hasAttribute('data-ro')) { const v = await window.MavrAttReason?.other(); if (!v) return; b.dataset.rs = v; b.textContent = '✍️ ' + v; } rsn = b.dataset.rs; ov.querySelectorAll('[data-rs]').forEach(x => { const on = x === b; x.style.background = on ? '#16233B' : '#fff'; x.style.color = on ? '#fff' : '#16233B'; }); });
                ov.querySelector('[data-yes]').onclick = async ev => { if (!rsn) return alert('Avval sababni tanlang'); ev.currentTarget.disabled = true; try { await put(sid, d, 'absent', `O'qimaydigan bo'ldi: ${rsn}`); await api('/api/students/enroll/drop', { method: 'POST', body: { leadId: mm?.leadId, date: d, reason: rsn } }); close(); reload(); } catch (e) { alert(e.message || 'Saqlanmadi'); ev.currentTarget.disabled = false; } };
                return;
              }
              await put(sid, d, 'absent', a === 'move' ? "Boshqa vaqtga keladi — guruhi o'zgaradi" : '');
              const r = mm?.leadId ? await api('/api/leads/item/' + encodeURIComponent(mm.leadId)).catch(() => null) : null; const l = r ? (r.lead || r) : null;
              if (a === 'next') { if (l) await api('/api/students/enroll/note', { method: 'POST', body: { leadId: l.id, text: `${dmx(d)} darsiga kelmadi${window.MavrAttReason?.tail() || ''} — keyingi darsga keladi` } }).catch(() => {}); close(); return reload(); }
              if (a === 'move') { close(); if (l) return transferSheet(l); return reload(); }
            } catch (e) { alert(e.message || 'Saqlanmadi'); }
          });
          return;
        }
        if (k === 'absent') { if (SALES) { const mm = mem.find(x => x.studentId === sid); return (async () => { try { await put(sid, d, 'absent'); close(); outcomeSheet(mm?.leadId, false, () => { location.hash = location.hash.replace(/&?_r=\d+/, '') + (location.hash.includes('?') ? '&' : '?') + '_r=' + Date.now(); }); } catch (e) { alert(e.message || 'Saqlanmadi'); } })(); } return done(() => put(sid, d, 'absent')); } // sabab — umumiy oynada (att-reason.js)
        if (k === 'activate') { const mm = mem.find(x => x.studentId === sid); return done(() => api(`/api/students/enroll/activate-member/${encodeURIComponent(mm.id)}`, { method: 'POST', body: {} })); }
        if (k === 'none') return done(() => put(sid, d, ''));
        if (SALES && (k === 'present')) { const mm = mem.find(x => x.studentId === sid); return (async () => { try { if (!'kyf'.includes(c)) await put(sid, d, 'present'); close(); outcomeSheet(mm?.leadId, true, () => { location.hash = location.hash.replace(/&?_r=\d+/, '') + (location.hash.includes('?') ? '&' : '?') + '_r=' + Date.now(); }); } catch (e) { alert(e.message || 'Saqlanmadi'); } })(); }
        if (k === 'present') return done(() => c === 'k' || c === 'y' || c === 'f' ? Promise.resolve() : put(sid, d, 'present'));
        if (k === 'face') return done(async () => { if (!'kyf'.includes(c)) await put(sid, d, 'present'); await api('/api/twosix/faceid/platform', { method: 'POST', body: { studentId: sid, dates: [d] } }); });
      });
    });
  } };
});

// ── O'quvchi profili (kanvas M-OquvchiProfil) ───────────────────────────────
route('/ak/s/:id', async ({ id, q }) => {
  await loadState().catch(() => {});
  const [d, book, row] = await Promise.all([api(`/api/students/${encodeURIComponent(id)}`), api(`/api/books/student/${encodeURIComponent(id)}`).catch(() => null), api(`/api/students?${new URLSearchParams({ q: id, pageSize: '5' })}`).catch(() => null)]);
  const s = d.student || {}; const r = (row?.data || []).find(x => x.id === id) || {}; const g = (d.groups || [])[0];
  const bal = Number(d.balance?.amount ?? r.balance?.amount ?? 0);
  const t0 = today(); const mk = (q.m && /^\d{4}-\d{2}$/.test(q.m)) ? q.m : t0.slice(0, 7);
  const lessons = (d.groups || []).flatMap((gr, gi) => (gr.attendance?.lessons || []).map(l => ({ ...l, gname: gr.name, other: gi > 0 })));
  const by = new Map(lessons.map(l => [l.date, l]));
  const lm = lessons.filter(l => String(l.date).startsWith(t0.slice(0, 7)));
  const cK = lm.filter(l => ['present', 'late'].includes(l.status)).length, cN = lm.filter(l => ['absent', 'excused'].includes(l.status)).length, cQ = lm.filter(l => l.date > t0).length;
  const num = (n, c, bg) => `<b class="ak-num" style="color:${c};background:${bg}">${n}</b>`;
  const [y, m] = mk.split('-').map(Number); const days = new Date(y, m, 0).getDate(); const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const sh = k => { const x = new Date(y, m - 1 + k, 1); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}`; };
  const cal = Array.from({ length: first }, () => '<div></div>').join('') + Array.from({ length: days }, (_, i) => {
    const dt = `${mk}-${String(i + 1).padStart(2, '0')}`; const l = by.get(dt);
    const ok = l && ['present', 'late'].includes(l.status), no = l && ['absent', 'excused'].includes(l.status), fut = l && (dt > t0 || l.status === 'future');
    const bg = !l ? 'background:rgba(22,35,59,.03)' : l.other && ok ? 'background:#FFF6DA' : ok ? 'background:#E3F5EA' : no ? 'background:#FCE7E7' : fut ? 'background:#fff;border:1.5px dashed #9DB5E3' : 'background:#F1F4F9';
    const nm = dt === t0 ? `<span style="font-size:10.5px;font-weight:800;color:#fff;background:#2F6FE4;border-radius:6px;padding:0 5px">${i + 1}</span>` : `<span style="font-size:11px;font-weight:600;color:${l ? '#16233B' : '#8A97AE'}">${i + 1}</span>`;
    return `<div style="height:40px;border-radius:9px;padding:4px 5px;box-sizing:border-box;display:flex;justify-content:space-between;align-items:flex-start;${bg}">${nm}${ok ? '<b style="color:#1F9D55;font-size:11px">✓</b>' : no ? '<b style="color:#D64545;font-size:11px">✕</b>' : ''}</div>`;
  }).join('');
  const parts = book?.parts || []; const given = parts.some(p => p.givenAt || p.state === 'berildi') || book?.legacyGiven;
  const steps = [["Guruhga qo'shildi", !!g], ['Login berildi', !!(d.app?.login || r.login)], ['Ilovaga kirdi', !!(d.app?.connected || r.app)], ['Kitob berildi', !!given], ['Ota-ona botda', !!d.parentBot]];
  const stp = steps.map(([t, ok], i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:5px;position:relative">${i ? `<span style="position:absolute;top:12px;right:50%;width:100%;height:3px;background:${ok ? '#1F9D55' : 'rgba(22,35,59,.08)'}"></span>` : ''}<span style="position:relative;width:26px;height:26px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;${ok ? 'background:#1F9D55;color:#fff' : 'background:#fff;border:2px solid rgba(22,35,59,.12);color:#A3AEC2;box-sizing:border-box'}">${ok ? '✓' : i + 1}</span><span style="font-size:10px;line-height:1.2;text-align:center;color:${ok ? '#16233B' : '#8A97AE'};font-weight:${ok ? 600 : 500}">${t}</span></div>`).join('');
  const kv = (k, v) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:9px 0;border-top:1px solid rgba(22,35,59,.06);font-size:12.5px"><span style="color:#8A97AE;font-weight:600">${k}</span><span style="font-weight:600;text-align:right">${v}</span></div>`;
  const par = (s.parents || []).map(p => `${esc(p.role || '')} ${esc(p.name || '')} ${esc(p.phone || '')}`).join('<br>') || esc(s.parentPhone || '—');
  const TV = store.cab === 'teacher';
  const tabs = TV ? [] : [['Umumiy', `#/ak/s/${encodeURIComponent(id)}`], ["To'lovlar", `#/student/${encodeURIComponent(id)}`], ['Davomat', `#/student/${encodeURIComponent(id)}`], ['Kitob', '#/books'], ['Batafsil', `#/student/${encodeURIComponent(id)}`]];
  const html = `${CSS}<style>.scr{gap:12px}</style>
    <div class="ak-top"><div class="ak-h"><a href="${TV ? '#/u/students' : '#/ak'}" class="ib g" aria-label="Orqaga">${svg('back', 20)}</a><div style="flex:1;min-width:0;display:flex;align-items:center;gap:10px">${avatar(s.name, 46, { src: s.avatarUrl || '' })}<div style="min-width:0"><h1 class="h" style="margin:0;font-size:19px;line-height:1.2">${esc(fl(s.name))}</h1><div style="font-size:11.5px;color:#6B7A95">${esc({ active: 'Faol', trial: 'Sinovda', frozen: 'Muzlatilgan', left: 'Tark etgan', graduated: 'Tamomlagan' }[r.lifecycle] || 'Faol')} · <b style="color:#1D3E7D">${esc(r.category === '2+6' || d.twoSix ? '2+6 dasturi' : "Naqd to'lovchi")}</b>${g ? ` · ${esc(g.name)}` : ''}</div></div></div></div>
    <div class="ak-chips">${tabs.map(([t, h], i) => `<a class="ak-chip ${i === 0 ? 'on' : ''}" href="${h}">${t}</a>`).join('')}</div></div>
    <div style="display:flex;gap:8px"><div class="g" style="flex:1.3;border-radius:18px;padding:10px 12px"><div style="font-size:10.5px;font-weight:700;color:#8A97AE;letter-spacing:.06em">BALANS</div><b class="h" style="font-size:19px;color:${bal < 0 ? '#D64545' : bal > 0 ? '#1F9D55' : '#16233B'}">${bal < 0 ? '−' : ''}${fmt(Math.abs(bal))}</b></div><div class="g" style="flex:1;border-radius:18px;padding:10px 12px"><div style="font-size:10.5px;font-weight:700;color:#8A97AE;letter-spacing:.06em">${MON[Number(t0.slice(5, 7)) - 1].toUpperCase()}</div><div style="display:flex;gap:4px;margin-top:4px">${num(cK, '#1F9D55', '#E3F5EA')}${num(cN, '#D64545', '#FCE7E7')}${num(cQ, '#1D3E7D', '#E6EEFB')}</div></div></div>
    <a href="#/pay/${encodeURIComponent(id)}" style="height:46px;border-radius:16px;background:#16233B;color:#fff;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;text-decoration:none">To'lov qabul qilish</a>
    <div class="g" style="border-radius:20px;padding:12px 14px"><div style="display:flex;justify-content:space-between"><b class="h" style="font-size:15px">Boshlash holati</b><b style="font-size:12.5px;color:#1D3E7D">${steps.filter(x => x[1]).length} / 5</b></div><div style="display:flex;margin-top:10px">${stp}</div></div>
    <div class="g" style="border-radius:20px;padding:12px 14px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:15px">Davomat</b><span style="display:flex;align-items:center;gap:6px"><a class="ak-pb" href="#/ak/s/${encodeURIComponent(id)}?m=${sh(-1)}">‹</a><b style="font-size:12.5px">${MON[m - 1]} ${y}</b><a class="ak-pb" href="#/ak/s/${encodeURIComponent(id)}?m=${sh(1)}">›</a></span></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${['Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'].map(w => `<span style="text-align:center;font-size:10px;font-weight:700;color:#8A97AE">${w}</span>`).join('')}${cal}</div></div>
    <div class="g" style="border-radius:20px;padding:6px 14px 8px">${kv('Telefon', esc(s.phone || '—'))}${kv('Guruh', g ? `${esc(g.name)} · ${esc(daysLabel(g))} · ${esc(g.time || '')}` : '—')}${kv('Ustoz', staffChip(g?.teacher))}${kv('Menejer', staffChip(r.managerName || mgrName(r.managerId)))}${kv('Ota-ona', par)}${kv('Manzil', esc(s.address || '—'))}</div>`;
  // ustoz: balans, to'lov va qarz ko'rinmaydi; o'rniga Student App holati
  if (TV) return { html: html.replace(/<div style="display:flex;gap:8px"><div class="g" style="flex:1\.3[\s\S]*?To'lov qabul qilish<\/a>/, `<div class="g" style="border-radius:18px;padding:10px 14px;font-size:12.5px;color:#4A5873">Student App: <b style="color:#16233B">${esc(d.app?.lastSeen ? 'oxirgi kirish ' + String(d.app.lastSeen).slice(0, 16).replace('T', ' ') : d.app?.connected || r.app ? 'ulangan' : 'kirmagan')}</b>${d.coins != null ? ` · coin <b style="color:#8A5A00">${fmt(d.coins)}</b>` : ''}</div>`) };
  return { html };
});

// ── Dars jadvali (kanvas M-Jadval) ──────────────────────────────────────────
route('/ak/jadval', async ({ q }) => {
  await loadState().catch(() => {});
  const d = await groupsList(); const rooms = d.settings?.rooms || [];
  const kind = q.d === 'juft' ? 'juft' : 'toq';
  const wk = g => { const w = (g.weekdays || []).slice().sort().join(','); return w === '1,3,5' ? 'toq' : w === '2,4,6' ? 'juft' : 'other'; };
  const list = (d.groups || []).filter(g => !g.archived && (wk(g) === kind || wk(g) === 'other'));
  const times = [...new Set(list.map(g => g.timeStart).filter(Boolean))].sort();
  const slot = g => { const room = rooms.find(r => r.id === g.roomId); const n = g.counts?.active ?? 0; return `<a href="#/ak/g/${encodeURIComponent(g.id)}" style="flex:1 1 140px;min-width:0;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.08);padding:8px 10px;display:flex;flex-direction:column;gap:5px;text-decoration:none;color:#16233B"><div style="display:flex;align-items:center;gap:5px"><b style="font-size:13px">${esc(g.name)}</b>${g.opening ? '<span class="ak-pill" style="color:#B7791F;background:#FFF1CC">ochilmoqda</span>' : ''}<span style="flex:1"></span><span style="font-size:11px;color:#6B7A95">${svg('users', 12)} ${n}</span></div>${staffChip(staffName(g.teacherId))}<span style="font-size:10.5px;font-weight:700;color:#1D3E7D">${esc(room?.name || '')}</span></a>`; };
  const lunch = '<div style="height:30px;border-radius:10px;background:repeating-linear-gradient(135deg,rgba(22,35,59,.04) 0 8px,transparent 8px 16px);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:#8A97AE;letter-spacing:.06em">TUSHLIK · 12:00 – 14:00</div>';
  let body = ''; let lunchDone = false;
  for (const t of times) {
    if (!lunchDone && t >= '13:00') { body += lunch; lunchDone = true; }
    const gs = list.filter(g => g.timeStart === t).sort((a, b) => String(rooms.find(r => r.id === a.roomId)?.name || '').localeCompare(String(rooms.find(r => r.id === b.roomId)?.name || ''), 'uz', { numeric: true }));
    const end = (() => { const [h, mi] = t.split(':').map(Number); const e = h * 60 + mi + (Number(gs[0]?.duration) || 90); return `${String(Math.floor(e / 60)).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; })();
    body += `<div class="g" style="border-radius:20px;padding:10px 12px;display:flex;flex-direction:column;gap:8px"><b style="font-size:13px">${esc(t)} – ${end}</b><div style="display:flex;gap:8px;flex-wrap:wrap">${gs.map(slot).join('')}</div></div>`;
  }
  const html = `${CSS}<style>.scr{gap:12px}</style><div class="ak-top">${HEAD('Akademik', `<a href="#/search" class="ib g" aria-label="Qidirish">${svg('search', 20)}</a>`)}${SEG('Jadval')}
    <div class="ak-chips"><a class="ak-chip ${kind === 'toq' ? 'on' : ''}" href="#/ak/jadval?d=toq">Toq kunlar · Du-Chor-Ju</a><a class="ak-chip ${kind === 'juft' ? 'on' : ''}" href="#/ak/jadval?d=juft">Juft kunlar · Se-Pay-Sha</a></div></div>
    ${body || '<div class="g" style="border-radius:18px;padding:18px;text-align:center;color:#4A5873">Dars yo\'q</div>'}`;
  return { html };
});
