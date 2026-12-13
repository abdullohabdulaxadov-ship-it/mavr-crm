// Admin · Akademik (kanvas «Jamoa App v3» → M-Oquvchilar, M-Guruhlar): O'quvchilar · Guruhlar · Jadval · Kitoblar.
// Ma'lumot CRM desktop bilan bir xil: /api/students (15 tadan), /api/students/counts, /api/groups.
import { route, store, api, esc, fmt, loadState } from '../core.js';
import { svg, avatar } from '../ui.js';
import { groupsList, daysLabel, staffName } from './teach.js';

const CSS = `<style>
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
</style>`;
const SEG = on => `<nav class="ak-seg" aria-label="Akademik bo'limlari">${[["O'quvchilar", '#/ak'], ['Guruhlar', '#/ak/groups'], ['Jadval', '#/jadval'], ['Kitoblar', '#/books']].map(([l, h]) => `<a href="${h}" class="${l === on ? 'on' : ''}" ${l === on ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
const HEAD = (t, extra = '') => `<div class="ak-h"><h1 class="h">${esc(t)}</h1>${extra}</div>`;
const staffChip = (name, sz = 16) => {
  if (!name) return `<span style="display:inline-flex;align-items:center;gap:5px"><span style="width:${sz}px;height:${sz}px;border-radius:50%;background:rgba(22,35,59,.08);color:#8A97AE;display:inline-flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="10" height="10" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 21c0-4.6 3.7-7.6 8.2-7.6s8.2 3 8.2 7.6z"/></svg></span><span style="font-size:11.5px;font-weight:600;color:#8A97AE">Noma'lum</span></span>`;
  const k = String(name).trim().toLowerCase(); const L = store.state?.hrEmployees || [];
  const e = L.find(x => String(x.name || '').trim().toLowerCase() === k) || L.find(x => String(x.name || '').toLowerCase().split(/\s+/)[0] === k.split(/\s+/)[0]);
  const url = e?.avatar || e?.photo || e?.photoUrl || '';
  return `<span style="display:inline-flex;align-items:center;gap:5px;min-width:0">${url ? `<img src="${esc(url)}" alt="" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;flex:none">` : ''}<span style="font-size:11.5px;font-weight:600;color:#33415C;white-space:nowrap">${esc(String(name).split(' ')[0])}</span></span>`;
};
const mgrName = id => id ? ((store.state?.salesManagers || []).find(m => m.id === id)?.name || '') : '';
const fl = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 && /(ov|ev|va|ova|eva|iy|bek|xon|jon)$/i.test(p[0]) ? `${p[1]} ${p[0]}` : String(n || ''); };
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
    return `<a class="ak-card g" href="#/student/${encodeURIComponent(s.id)}">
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
  const html = `${CSS}<style>.scr{gap:12px}</style>${HEAD('Akademik', `<a href="#/search" class="ib g" aria-label="Qidirish">${svg('search', 20)}</a>`)}${SEG("O'quvchilar")}${chips}
    ${data.map(card).join('') || `<div class="g" style="border-radius:18px;padding:18px;text-align:center;color:#4A5873">O'quvchi topilmadi</div>`}${pager}`;
  return { html };
});

route('/ak/groups', async ({ q }) => {
  await loadState().catch(() => {});
  const d = await groupsList();
  const st = q.st || 'active';
  const all = (d.groups || []).filter(g => !g.archived);
  const gst = g => g.opening ? 'upcoming' : 'active';
  const list = all.filter(g => st === 'all' || gst(g) === st).sort((a, b) => String(a.name).localeCompare(String(b.name), 'uz', { numeric: true }));
  const rooms = d.settings?.rooms || [];
  const card = g => {
    const room = rooms.find(r => r.id === g.roomId); const cap = room?.capacity || 0; const n = g.counts?.active ?? 0;
    const pct = cap ? Math.min(100, Math.round(n / cap * 100)) : 0; const over = cap && n > cap;
    return `<a class="ak-card g" href="#/group/${encodeURIComponent(g.id)}">
      <div style="display:flex;align-items:center;gap:8px"><b class="h" style="font-size:17px">${esc(g.name)}</b>${g.level ? `<span class="ak-pill">${esc(g.level)}</span>` : ''}<span style="flex:1"></span>${g.telegramLink ? `<span style="height:28px;padding:0 10px;border-radius:10px;background:#fff;border:1px solid rgba(22,35,59,.08);display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:#33415C">${svg('send', 13)}Chat</span>` : ''}</div>
      <div style="display:flex;align-items:center;gap:7px;font-size:12.5px;color:#4A5873;flex-wrap:wrap">${staffChip(staffName(g.teacherId) || g.teacherName)}<span>·</span><span style="padding:1px 7px;border-radius:7px;background:rgba(22,35,59,.06);font-weight:600;color:#33415C">${esc(daysLabel(g))}</span><b style="color:#16233B">${esc(g.timeStart || '')}</b>${room ? `<span>·</span><b style="color:#1D3E7D">${esc(room.name)}</b>` : ''}</div>
      ${cap ? `<div style="display:flex;align-items:center;gap:8px"><b style="font-size:12.5px">${n}</b><span style="flex:1;height:5px;border-radius:3px;background:rgba(22,35,59,.08);overflow:hidden"><i style="display:block;height:100%;width:${pct}%;background:${over ? '#C24141' : '#3568C4'}"></i></span><span style="font-size:11.5px;color:#8A97AE">${n}/${cap}${over ? " · to'lgan" : ''}</span></div>` : ''}</a>`;
  };
  const cnt = k => all.filter(g => k === 'all' || gst(g) === k).length;
  const html = `${CSS}<style>.scr{gap:12px}</style>${HEAD('Akademik', `<a href="#/search" class="ib g" aria-label="Qidirish">${svg('search', 20)}</a>`)}${SEG('Guruhlar')}
    <div class="ak-chips">${[['active', 'Mavjud'], ['upcoming', 'Ochilayotgan'], ['all', 'Hammasi']].map(([k, l]) => `<a class="ak-chip ${k === st ? 'on' : ''}" href="#/ak/groups?st=${k}">${l} <span style="opacity:.6">${cnt(k)}</span></a>`).join('')}<a class="ak-chip" href="#/groups/new">+ Guruh ochish</a></div>
    ${list.map(card).join('') || `<div class="g" style="border-radius:18px;padding:18px;text-align:center;color:#4A5873">Guruh yo'q</div>`}`;
  return { html };
});
