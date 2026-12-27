// Ustoz kabineti v3 (kanvas «Jamoa App v3» · U-*), 2026-12-17 (Abdulloh: «Kodla»)
// Menyu: Asosiy · Davomat · Guruhlar · O'quvchilar · Darslik · Profil
import { route, store, api, esc, fmt, go, toast, monthKey, cached, holidayName } from '../core.js';
import { svg, avatar, iconbtn } from '../ui.js';
import { groupsList, endTime } from './teach.js';
import { FLAG } from './leadsV3.js';
import { CSS, groupsScreen, fl } from './adminV3.js';
import { stagePill, memberStage } from './enrollV4.js';

const LANGS = ['english', 'german', 'korean', 'pmt'];
const glang = g => { const c = String(g.salesLang || g.courseId || '').toLowerCase(); const n = String(g.name || '').trim();
  return LANGS.find(l => c.includes(l.slice(0, 4))) || (/^PMT/i.test(n) ? 'pmt' : /^D\s*\d/i.test(n) ? 'german' : /^K\s*\d/i.test(n) ? 'korean' : 'english'); };
const flag = (g, w = 20, h = 14) => { const f = FLAG[glang(g)]; return f ? `<span aria-hidden="true" style="display:inline-flex;width:${w}px;height:${h}px;border-radius:4px;overflow:hidden;flex:none;box-shadow:0 1px 3px rgba(22,35,59,.25)">${f.replace('width="28" height="19"', `width="${w}" height="${h}"`)}</span>` : ''; };
const T0 = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
const nowHM = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(11, 16);
const wdOf = d => { const x = new Date(d + 'T00:00:00Z').getUTCDay(); return x === 0 ? 7 : x; };
const kindOf = g => g.days === 'toq' || g.days === 'juft' ? g.days : ((g.weekdays || []).map(Number).includes(1) ? 'toq' : 'juft');
const pill = (t, c = '#1D3E7D', bg = '#E6EEFB') => `<span style="font-size:10.5px;font-weight:700;padding:3px 8px;border-radius:8px;white-space:nowrap;color:${c};background:${bg}">${t}</span>`;
const stat = (k, v, red) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:1px"><b class="h" style="font-size:17px;color:${red ? '#C24141' : '#16233B'}">${v}</b><span style="font-size:10px;font-weight:700;color:#8A97AE;letter-spacing:.04em;text-align:center">${k}</span></div>`;
const head = (t, sub, right = '') => `<div class="ak-h"><div style="flex:1;min-width:0">${sub ? `<div style="font-size:12.5px;color:#4A5873;font-weight:600">${sub}</div>` : ''}<h1 class="h" style="margin:0">${t}</h1></div>${right}</div>`;
const pc = p => p == null ? '#8A97AE' : p >= 80 ? '#1F8A5B' : p >= 60 ? '#B7791F' : '#D14343';
const mine = async () => ((await groupsList()).groups || []).filter(g => !g.archived && g.status !== 'finished');
const todays = gs => { const wd = holidayName(T0()) ? 0 : wdOf(T0()); return gs.filter(g => (g.weekdays || []).map(Number).includes(wd) && g.timeStart).sort((a, b) => a.timeStart.localeCompare(b.timeStart)); };
const det = id => cached('u:det:' + id, () => api(`/api/groups/${encodeURIComponent(id)}`), 30000);
const attM = (id, m) => cached(`u:att:${id}:${m}`, () => api(`/api/groups/${encodeURIComponent(id)}/attendance?month=${m}`), 30000);

// ── Asosiy ───────────────────────────────────────────────────────────────────
export async function ustozHome() {
  const gs = await mine(); const td = todays(gs); const t0 = T0(); const m = t0.slice(0, 7); const hm = nowHM();
  const [dets, atts] = await Promise.all([Promise.all(gs.map(g => det(g.id).catch(() => null))), Promise.all(gs.map(g => attM(g.id, m).catch(() => null)))]);
  const active = new Set(); dets.forEach(d => (d?.members || []).filter(x => x.status === 'active').forEach(x => active.add(x.studentId)));
  let ok = 0, all = 0; atts.forEach(a => (a?.marks || []).filter(x => x.date <= t0).forEach(x => { all++; if (['present', 'late'].includes(x.status)) ok++; }));
  const pct = all ? Math.round(ok / all * 100) : null;
  const lesson = g => { const i = gs.indexOf(g); const a = atts[i]; const n = (dets[i]?.members || []).filter(x => x.status === 'active').length;
    const end = endTime(g.timeStart, g.duration); const marked = (a?.marks || []).filter(x => x.date === t0); const came = marked.filter(x => ['present', 'late'].includes(x.status)).length;
    const st = end <= hm ? 'done' : g.timeStart <= hm ? 'now' : 'next';
    const p = st === 'done' ? pill(marked.length ? `O'tdi · ${came}/${n}` : 'Davomat qilinmagan', marked.length ? '#1F8A5B' : '#C24141', marked.length ? '#E3F5EA' : '#FCE7E7') : st === 'now' ? pill('Hozir · davomat qiling', '#fff', '#27519F') : pill('Kutilmoqda', '#4A5873', 'rgba(22,35,59,.06)');
    return `<a href="#/attendance?g=${encodeURIComponent(g.id)}" class="g" style="border-radius:18px;padding:12px 14px;display:flex;align-items:center;gap:12px;color:#16233B;text-decoration:none;${st === 'now' ? 'box-shadow:0 0 0 2px #27519F,0 10px 30px rgba(39,81,159,.18)' : ''}"><div style="width:54px;text-align:center"><b class="h" style="font-size:16px">${esc(g.timeStart)}</b><div style="font-size:10.5px;color:#8A97AE">${g.duration || 90} daq</div></div><div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:6px"><b class="h" style="font-size:15px">${esc(g.name)}</b>${flag(g)}${g.opening ? pill('ochilayotgan', '#8A5A00', '#FFF1CC') : ''}</div><div style="font-size:12px;color:#4A5873">${n} o'quvchi</div></div>${p}</a>`; };
  const first = String(store.user?.name || '').split(' ')[0];
  const h = new Date(Date.now() + 5 * 3600e3).getUTCHours(); const salom = h < 5 ? 'Xayrli tun,' : h < 12 ? 'Xayrli tong,' : h < 18 ? 'Xayrli kun,' : 'Xayrli kech,';
  const html = `${CSS}<style>.scr{gap:12px}</style>
    ${head(esc(first), salom, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div class="g" style="border-radius:18px;padding:12px 6px;display:flex">${stat('BUGUN DARS', `${td.length} guruh`)}${stat('FAOL O‘QUVCHI', active.size)}${stat('DAVOMAT', pct == null ? '—' : pct + '%')}</div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin:4px 4px -2px"><b class="h" style="font-size:15px">Bugungi darslar</b><span style="font-size:12px;color:#4A5873;font-weight:600">${td.length} ta</span></div>
    ${td.map(lesson).join('') || `<div class="g" style="border-radius:18px;padding:16px;text-align:center;color:#4A5873">Bugun darsingiz yo'q</div>`}`;
  return { html };
}

// ── Davomat (Toq / Juft · guruh · ✓ / ✕) ─────────────────────────────────────
route('/attendance', async ({ q }) => {
  if (store.cab !== 'teacher') return (await import('./teach.js')).attendanceLegacy(q);
  const gs = await mine(); const t0 = T0(); const hm = nowHM(); const td = todays(gs);
  const cur = td.find(g => g.timeStart <= hm && endTime(g.timeStart, g.duration) > hm) || td.find(g => g.timeStart > hm) || td[td.length - 1];
  const kind = ['toq', 'juft'].includes(q.k) ? q.k : (q.g ? kindOf(gs.find(x => x.id === q.g) || {}) : cur ? kindOf(cur) : (wdOf(t0) % 2 ? 'toq' : 'juft'));
  const list = gs.filter(g => kindOf(g) === kind).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const g = list.find(x => x.id === q.g) || (cur && kindOf(cur) === kind ? cur : null) || list[0];
  const nav = p => go('/attendance?' + new URLSearchParams(Object.entries({ k: kind, g: g?.id || '', ...p }).filter(([, v]) => v)), true);
  const seg = `<div class="ak-seg" style="display:flex">${[['toq', 'Toq · Du-Chor-Ju'], ['juft', 'Juft · Se-Pa-Sha']].map(([k, l]) => `<a href="#/attendance?k=${k}" class="${k === kind ? 'on' : ''}" style="flex:1">${l}</a>`).join('')}</div>`;
  const chips = `<div class="ak-chips">${list.map(x => `<a class="ak-chip ${x === g ? 'on' : ''}" href="#/attendance?k=${kind}&g=${encodeURIComponent(x.id)}" style="gap:5px">${flag(x, 16, 11)}${esc(x.name)} · ${esc(x.timeStart || '—')}${x.opening ? ' · 🚀' : ''}</a>`).join('')}</div>`;
  if (!g) return { html: `${CSS}<style>.scr{gap:12px}</style>${head('Davomat', 'Bugun')}${seg}<div class="g" style="border-radius:18px;padding:16px;text-align:center;color:#4A5873">Bu kunlarda guruhingiz yo'q</div>` };
  const [d, a] = await Promise.all([api(`/api/groups/${encodeURIComponent(g.id)}`), api(`/api/groups/${encodeURIComponent(g.id)}/attendance?month=${t0.slice(0, 7)}`)]);
  // Sana: bugun dars kuni bo'lsa — bugun; bo'lmasa oxirgi dars kuni. Ochilayotgan guruh boshlanish sanasisiz ham davomat qilinadi.
  const isToday = !holidayName(t0) && (g.weekdays || []).map(Number).includes(wdOf(t0));
  const date = q.d && /^\d{4}-\d{2}-\d{2}$/.test(q.d) ? q.d : isToday ? t0 : ((a.lessons || []).filter(x => x <= t0).pop() || t0);
  const mem = (d.members || []).filter(m => m.status !== 'archived' && m.status !== 'frozen' && (!m.endDate || m.endDate >= date));
  const ts = new Set(a.twoSix?.studentIds || []); const is26 = m => ts.has(m.studentId) || m.twoSix;
  const face = new Set((a.twoSix?.face || []).filter(f => f.date === date).map(f => f.studentId));
  const marks = Object.fromEntries((a.marks || []).filter(m => m.date === date).map(m => [m.studentId, m.status]));
  const rows = [...mem.filter(is26), ...mem.filter(m => !is26(m))];
  const cnt = () => { const v = Object.values(marks); return { k: v.filter(x => ['present', 'late'].includes(x)).length, x: v.filter(x => ['absent', 'excused'].includes(x)).length }; };
  const btns = m => { const s2 = marks[m.studentId]; const k = ['present', 'late'].includes(s2), x = ['absent', 'excused'].includes(s2);
    return `<button type="button" data-v="present" aria-pressed="${k}" aria-label="Keldi" style="width:46px;height:40px;border:0;border-radius:12px;${k ? 'background:#1F9D55;color:#fff' : 'background:#E3F5EA;color:#1F9D55'};display:flex;align-items:center;justify-content:center">${svg('check', 18)}</button><button type="button" data-v="absent" aria-pressed="${x}" aria-label="Kelmadi" style="width:46px;height:40px;border:0;border-radius:12px;${x ? 'background:#D64545;color:#fff' : 'background:#FCE7E7;color:#D64545'};display:flex;align-items:center;justify-content:center">${svg('x', 16)}</button>`; };
  const row = m => `<div style="display:flex;align-items:center;gap:10px;padding:9px 10px;border-radius:14px;background:rgba(255,255,255,.66)">${avatar(m.name, 34, { src: m.avatarUrl || '' })}<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:5px"><b style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(fl(m.name))}</b>${is26(m) ? pill('2+6', '#0E7490', 'rgba(14,116,144,.12)') : ''}${stagePill(memberStage(m), { small: true })}</div><div style="font-size:10.5px;font-weight:600;color:#27519F">👤 ${esc(m.managerName ? String(m.managerName).split(' ')[0] : "menejer yo'q")}</div>${is26(m) && ['present', 'late'].includes(marks[m.studentId]) ? `<div style="font-size:10.5px;font-weight:600;color:${face.has(m.studentId) ? '#1F8A5B' : '#B7791F'}">${face.has(m.studentId) ? 'Face ID ✓' : 'Face ID kutilmoqda'}</div>` : ''}</div><span data-s="${esc(m.studentId)}" style="display:flex;gap:6px">${btns(m)}</span></div>`;
  const c = cnt();
  const html = `${CSS}<style>.scr{gap:12px}</style>${head('Davomat', esc(date === t0 ? 'Bugun · ' + date.split('-').reverse().join('.') : date.split('-').reverse().join('.')))}${seg}${chips}
    <section class="g" style="border-radius:20px;padding:12px 14px;display:flex;flex-direction:column;gap:9px"><div style="display:flex;align-items:center;gap:8px"><b class="h" style="font-size:18px">${esc(g.name)}</b>${flag(g)}${g.level ? `<span class="ak-pill">${esc(g.level)}</span>` : ''}<span style="flex:1"></span><span style="font-size:12px;color:#4A5873">${esc(g.timeStart || '')}–${esc(endTime(g.timeStart, g.duration))}</span></div>
      <div data-cnt style="display:flex;gap:6px"><span style="flex:1;text-align:center;padding:7px;border-radius:10px;background:#E3F5EA;color:#1F8A5B;font-size:12px;font-weight:700">Keldi ${c.k}</span><span style="flex:1;text-align:center;padding:7px;border-radius:10px;background:#FCE7E7;color:#C24141;font-size:12px;font-weight:700">Kelmadi ${c.x}</span><span style="flex:1;text-align:center;padding:7px;border-radius:10px;background:rgba(22,35,59,.06);color:#4A5873;font-size:12px;font-weight:700">Belgisiz ${rows.length - c.k - c.x}</span></div></section>
    <div style="display:flex;flex-direction:column;gap:6px">${rows.map(row).join('') || `<div class="g" style="border-radius:16px;padding:16px;text-align:center;color:#4A5873">Guruhda o'quvchi yo'q</div>`}</div>
    <button type="button" data-save style="height:50px;border:0;border-radius:16px;background:#16233B;color:#fff;font-size:15px;font-weight:700">Davomatni saqlash</button>`;
  return { html, mount(el) {
    const redraw = () => { const c2 = cnt(); const sp = el.querySelectorAll('[data-cnt] span'); sp[0].textContent = `Keldi ${c2.k}`; sp[1].textContent = `Kelmadi ${c2.x}`; sp[2].textContent = `Belgisiz ${rows.length - c2.k - c2.x}`; };
    const bind = box => box.querySelectorAll('button').forEach(b => b.onclick = async () => {
      const sid = box.dataset.s; const was = b.getAttribute('aria-pressed') === 'true'; const status = was ? '' : b.dataset.v;
      try { await api(`/api/groups/${encodeURIComponent(g.id)}/attendance`, { method: 'PUT', body: { studentId: sid, date, status } });
        if (status) marks[sid] = status; else delete marks[sid];
        box.innerHTML = btns(rows.find(m => m.studentId === sid)); bind(box); redraw(); }
      catch (e) { toast(e.message || 'Saqlanmadi', true); }
    });
    el.querySelectorAll('[data-s]').forEach(bind);
    el.querySelector('[data-save]').onclick = () => { const left = rows.filter(m => !marks[m.studentId]).length; if (left) return toast(`${left} ta oʻquvchi belgilanmagan`, true); toast('Davomat saqlandi ✓'); };
    void nav;
  } };
});

// ── Guruhlar (faqat o'zimniki) ───────────────────────────────────────────────
route('/u/groups', ({ q }) => groupsScreen(q, { base: '#/u/groups', teacher: true }));

// ── O'quvchilar ──────────────────────────────────────────────────────────────
route('/u/students', async ({ q }) => {
  const gs = await mine(); const t0 = T0();
  const [dets, atts] = await Promise.all([Promise.all(gs.map(g => det(g.id).catch(() => null))), Promise.all(gs.map(g => attM(g.id, t0.slice(0, 7)).catch(() => null)))]);
  const all = []; gs.forEach((g, i) => { const ts = new Set(atts[i]?.twoSix?.studentIds || []); (dets[i]?.members || []).filter(m => m.status === 'active').forEach(m => {
    const mk = (atts[i]?.marks || []).filter(x => x.studentId === m.studentId && x.date <= t0); const p = mk.length ? Math.round(mk.filter(x => ['present', 'late'].includes(x.status)).length / mk.length * 100) : null;
    all.push({ ...m, g, p, t26: ts.has(m.studentId) || m.twoSix }); }); });
  const f = q.g || ''; const s = String(q.s || '').toLowerCase();
  const list = all.filter(x => (!f || (f === '26' ? x.t26 : x.g.id === f)) && (!s || String(x.name).toLowerCase().includes(s))).sort((a, b) => String(fl(a.name)).localeCompare(String(fl(b.name))));
  const chip = (k, l) => `<a class="ak-chip ${f === k ? 'on' : ''}" href="#/u/students${k ? '?g=' + encodeURIComponent(k) : ''}">${l}</a>`;
  const html = `${CSS}<style>.scr{gap:12px}</style>${head("O'quvchilarim", `${all.length} ta faol`)}
    <input data-q type="search" placeholder="Ism bo'yicha qidirish" value="${esc(q.s || '')}" style="height:44px;border-radius:14px;border:1px solid rgba(22,35,59,.12);background:rgba(255,255,255,.75);padding:0 14px;font-size:14px;font-family:inherit">
    <div class="ak-chips">${chip('', `Hammasi ${all.length}`)}${gs.map(g => chip(g.id, `${g.name} ${all.filter(x => x.g === g).length}`)).join('')}${chip('26', `2+6 · ${all.filter(x => x.t26).length}`)}</div>
    ${list.map(x => `<a href="#/ak/s/${encodeURIComponent(x.studentId)}" class="g" style="border-radius:16px;padding:10px 12px;display:flex;align-items:center;gap:10px;color:#16233B;text-decoration:none">${avatar(x.name, 38, { src: x.avatarUrl || '' })}<div style="flex:1;min-width:0"><div style="display:flex;align-items:center;gap:5px"><b style="font-size:13.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(fl(x.name))}</b>${x.t26 ? pill('2+6', '#0E7490', 'rgba(14,116,144,.12)') : ''}${x.data?.temporary ? pill('vaqtinchalik', '#8A5A00', '#FFF1CC') : ''}</div><div style="font-size:11.5px;color:#4A5873">${esc(x.g.name)} · <span style="color:#27519F;font-weight:600">👤 ${esc(x.managerName ? String(x.managerName).split(' ')[0] : "menejer yo'q")}</span></div></div><b style="font-size:12.5px;color:${pc(x.p)}">${x.p == null ? '—' : x.p + '%'}</b></a>`).join('') || `<div class="g" style="border-radius:16px;padding:16px;text-align:center;color:#4A5873">O'quvchi topilmadi</div>`}`;
  return { html, mount(el) { const i = el.querySelector('[data-q]'); i.onchange = () => go('/u/students?' + new URLSearchParams(Object.entries({ g: f, s: i.value.trim() }).filter(([, v]) => v)), true); } };
});

// ── Darslik (kanvas U-Darslik, U-Dars*): faqat ustozning o'z fani, boshdan oxirgacha ──
const D = () => window.Darslik;
const books = () => cached('u:darslik', () => api('/api/v2/darslik'), 60000);
const pickBook = (r, id) => r.books.find(b => b.id === id) || r.books[0];
const LFLAG = { en: 'english', de: 'german', ko: 'korean' };
const bflag = b => flag({ salesLang: LFLAG[b.course] });
const dhref = (b, n, x = '') => `#/u/dars?b=${b.id}&n=${n}${x}`;
route('/u/darslik', async ({ q }) => {
  const r = await books(); const X = D(); X.stop();
  if (!r.books.length) return { html: `${CSS}${X.CSS}<style>.scr{gap:12px}</style>${head('Darslik', '')}<div class="dl">${X.none(r)}</div>` };
  const b = pickBook(r, q.b);
  const html = `${CSS}${X.CSS}<style>.scr{gap:12px}</style>${head('Darslik', `<span style="display:inline-flex;align-items:center;gap:7px">${bflag(b)}${esc(b.name)}</span>`)}
    <div class="dl">${X.editions(r.books, b.id)}${X.groups(b, n => dhref(b, n))}${X.partTabs(b, 1)}${X.list(b, n => dhref(b, n))}</div>`;
  return { html, mount(el) {
    el.querySelectorAll('[data-book]').forEach(x => x.onclick = () => go('/u/darslik?b=' + x.dataset.book, true));
    el.querySelectorAll('[data-part]').forEach(x => x.onclick = () => { el.querySelectorAll('[data-part]').forEach(y => y.setAttribute('aria-selected', y === x)); el.querySelector('#dl-p' + x.dataset.part)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  } };
});
route('/u/dars', async ({ q }) => {
  const r = await books(); const X = D(); X.stop(); const b = pickBook(r, q.b); const n = Number(q.n) || 1; const l = b?.lessons.find(x => x.n === n);
  const back = (href, sub, t, im) => `<div class="ak-h"><a href="${href}" class="ib g" aria-label="Orqaga">${svg('back', 20)}</a><div style="flex:1;min-width:0"><div style="font-size:12.5px;color:#4A5873;font-weight:600;display:flex;align-items:center;gap:6px;flex-wrap:wrap">${sub}</div><h1 class="h" style="margin:0;font-size:22px;line-height:1.15">${t}</h1></div>${im}</div>`;
  if (!l) return { html: `${CSS}${X.CSS}${back('#/u/darslik', '', 'Darslik', '')}<div class="dl">${X.empty('Bu dars topilmadi')}</div>` };
  const d = await cached(`u:dars:${b.id}:${n}`, () => api(`/api/v2/darslik/${b.id}/${n}`), 600000);
  const im = X.img(X.pic(b.id, l), 'width:54px;height:54px;flex:none'); const gs = b.groups.filter(g => g.n === n).map(g => X.pill(g.name)).join('');
  const S = q.s != null && d.secs?.[Number(q.s)] ? Number(q.s) : null;
  if (S != null) return { html: `${CSS}${X.CSS}<style>.scr{gap:12px}</style>${back(dhref(b, n), `${bflag(b)}${n}-dars`, X.plain(d.secs[S].t), im)}<div class="dl">${X.section(d, S)}</div>` };
  const T = [['dars', 'Dars'], ['audio', 'Audio'], ['kalit', 'Kalit'], ['vazifa', 'Vazifa']]; const t = T.some(x => x[0] === q.t) ? q.t : 'dars';
  const body = !l.ready ? X.empty('Bu darsning materiallari tayyorlanmoqda') + X.prevNext(b, n, m => dhref(b, m)) : t === 'audio' ? X.audio(d) : t === 'kalit' ? X.key(d) : t === 'vazifa' ? X.homeworkBox(b, n) : X.body(d, i => dhref(b, n, '&s=' + i)) + X.prevNext(b, n, m => dhref(b, m));
  const html = `${CSS}${X.CSS}<style>.scr{gap:12px}</style>${back(`#/u/darslik?b=${b.id}`, `${bflag(b)}${n}-dars`, `<span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${esc(l.t)}${gs}</span>`, im)}<div class="dl">${l.ready ? X.seg(T, t, 'data-t') : ''}${body}</div>`;
  return { html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(x => x.onclick = () => go(`/u/dars?b=${b.id}&n=${n}${x.dataset.t === 'dars' ? '' : '&t=' + x.dataset.t}`, true));
    if (t === 'audio') X.bindAudio(el, d); if (t === 'vazifa') X.bindHomework(el, api, b, n);
  } };
});

// ── Maoshim (stavka × o'quvchi × davomat · 2+6 Face ID) ──────────────────────
route('/u/maosh', async () => {
  const mk = monthKey(); const t0 = T0();
  const [sal, gs, hist] = await Promise.all([api('/api/v2/salary?me=1&month=' + mk).catch(() => null), mine(), api('/api/v2/salary/history').catch(() => null)]);
  const r = (sal?.rows || []).find(x => x.id === sal?.me) || (sal?.rows || [])[0] || null;
  const atts = await Promise.all(gs.map(g => attM(g.id, mk).catch(() => null)));
  let fOk = 0, fWait = 0, f26 = 0, lessonsDone = 0, lessonsAll = 0;
  gs.forEach((g, i) => { const a = atts[i]; if (!a) return; lessonsAll += (a.lessons || []).length; lessonsDone += (a.lessons || []).filter(d => d <= t0).length;
    const ts = new Set(a.twoSix?.studentIds || []); const face = new Set((a.twoSix?.face || []).map(f => f.studentId + '|' + f.date));
    (a.marks || []).filter(m => ts.has(m.studentId) && m.date <= t0).forEach(m => { f26++; if (['present', 'late'].includes(m.status)) { if (face.has(m.studentId + '|' + m.date)) fOk++; else fWait++; } }); });
  const fNo = Math.max(0, f26 - fOk - fWait);
  const studs = r?.students || []; const zero = studs.filter(s => !s.amount);
  const bar = (l, n, tot, c) => `<div><div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px"><span style="font-weight:600">${l}</span><b>${n}</b></div><span style="display:block;height:7px;border-radius:4px;background:rgba(22,35,59,.08);overflow:hidden"><i style="display:block;height:100%;width:${tot ? Math.round(n / tot * 100) : 0}%;background:${c}"></i></span></div>`;
  const byG = {}; studs.forEach(s => { byG[s.group] = byG[s.group] || { n: 0, sum: 0 }; byG[s.group].n++; byG[s.group].sum += Number(s.amount) || 0; });
  const kv = (k, v) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-top:1px solid rgba(22,35,59,.06);font-size:12.5px"><span style="color:#4A5873;font-weight:600">${k}</span><b>${v}</b></div>`;
  const html = `${CSS}<style>.scr{gap:12px}</style>
    <div class="ak-h"><a href="#/me" class="ib g" aria-label="Orqaga">${svg('back', 20)}</a><div style="flex:1"><div style="font-size:12.5px;color:#4A5873;font-weight:600">${esc(sal?.month || mk)} · hisob shu daqiqada</div><h1 class="h" style="margin:0">Maoshim</h1></div></div>
    <section class="g" style="border-radius:20px;padding:14px;display:flex;flex-direction:column;gap:4px"><div style="font-size:12px;color:#4A5873;font-weight:600">Hozirgacha hisoblangan</div><b class="h" style="font-size:30px">${r?.gross != null ? fmt(r.gross) : '—'} <span style="font-size:15px;color:#4A5873">so'm</span></b>${r?.forecast != null ? `<div style="font-size:12.5px;color:#1D3E7D;font-weight:600">Oy oxirigacha taxminan: ${fmt(r.forecast)} so'm</div>` : ''}<div style="font-size:12px;color:#4A5873">${esc(r?.rule || '')}</div>${(r?.missing || []).map(x => `<div style="font-size:12px;color:#B7791F;font-weight:600">⚠ ${esc(x)}</div>`).join('')}</section>
    <div class="g" style="border-radius:18px;padding:10px 6px;display:flex">${stat('DARSLAR', `${lessonsDone}/${lessonsAll}`)}${stat('HISOBLI O‘Q.', studs.length - zero.length)}${stat('HISOBSIZ', zero.length, zero.length > 0)}</div>
    <div style="margin:4px 4px -2px"><b class="h" style="font-size:15px">2+6 · Face ID bo'yicha</b></div>
    <section class="g" style="border-radius:20px;padding:12px 14px;display:flex;flex-direction:column;gap:10px">${bar("Face ID dan o'tgan darslar", fOk, f26, '#1F9D55')}${bar('Face ID kutilmoqda', fWait, f26, '#E0A82E')}${bar("Kelmagan (hisobga kirmaydi)", fNo, f26, '#D64545')}<div style="font-size:11.5px;color:#4A5873">2+6 o'quvchilar uchun maosh faollashgan sanadan, Face ID tasdiqlangan darslar bo'yicha yoziladi</div></section>
    <div style="display:flex;justify-content:space-between;margin:4px 4px -2px"><b class="h" style="font-size:15px">Maosh yozilmayotgan o'quvchilar</b><span style="font-size:12px;color:#4A5873;font-weight:600">${zero.length} ta</span></div>
    <section class="g" style="border-radius:20px;padding:6px 14px">${zero.map(s => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-top:1px solid rgba(22,35,59,.06)">${avatar(s.name, 30)}<div style="flex:1;min-width:0"><b style="font-size:13px">${esc(fl(s.name))}</b><div style="font-size:11.5px;color:#C24141">${esc(s.group || '')} · ${esc(s.note || "to'lov / davomat yo'q")}</div></div></div>`).join('') || '<div style="padding:12px 0;text-align:center;color:#4A5873;font-size:13px">Hammasi hisobda ✓</div>'}</section>
    <div style="margin:4px 4px -2px"><b class="h" style="font-size:15px">Guruhlar kesimida</b></div>
    <section class="g" style="border-radius:20px;padding:6px 14px">${Object.entries(byG).map(([g, v]) => kv(`${esc(g)} · ${v.n} o'quvchi`, fmt(v.sum))).join('') || kv('Ma\'lumot yo\'q', '—')}</section>
    <div style="margin:4px 4px -2px"><b class="h" style="font-size:15px">Oylar tarixi</b></div>
    <section class="g" style="border-radius:20px;padding:6px 14px">${(hist?.items || []).map(it => { const P = it.paid, L = it.live || {}; const [y, m] = it.month.split('-').map(Number); const ML = ['Yanvar','Fevral','Mart','Aprel','May','Iyun','Iyul','Avgust','Sentabr','Oktabr','Noyabr','Dekabr'][m - 1] + ' ' + y;
      const st = P ? `<span style="font-size:11.5px;font-weight:700;color:#1F9D55">Berildi · ${esc(P.date.split('-').reverse().join('.'))}</span>` : it.current ? `<span style="font-size:11.5px;font-weight:700;color:#27519F">Joriy oy</span>` : `<span style="font-size:11.5px;font-weight:700;color:#B7791F">Berilmagan</span>`;
      const n = P ? P.snapshot?.studentCount : L.studentCount;
      return `<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-top:1px solid rgba(22,35,59,.06)"><div style="flex:1"><b style="font-size:13px">${ML}</b><div style="font-size:11.5px;color:#4A5873">${n ?? 0} o'quvchiga dars</div></div><div style="text-align:right"><b style="font-size:13.5px">${fmt(P ? P.amount : (L.net ?? 0))}</b><div>${st}</div></div></div>`; }).join('') || kv('Ma\'lumot yo\'q', '—')}</section>`;
  return { html };
});
