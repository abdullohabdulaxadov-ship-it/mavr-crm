// Akademik: guruhlar, guruh kartasi, davomat, baholar, imtihonlar, materiallar, dars jadvali, yordamchi ustoz
import { route, store, api, esc, toast, sheet, go, debounce, fmt, dateLabel, phoneMask, iso, cached, dropCache, monthKey, monthName, todayStr, holidayName } from '../core.js';
import { subhead, pickRow, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, STU_G, IMG, wirehead } from '../ui.js';
import { balPill } from './students.js';

const WD = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
const WDF = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];
export const daysLabel = g => g.days === 'toq' ? 'Du-Chor-Ju' : g.days === 'juft' ? 'Se-Pay-Sha' : g.days === 'daily' ? 'Har kuni' : (g.weekdays || []).map(d => WD[d]).join('-');
export const staffName = id => { const S = store.state; return (S.hrEmployees || []).find(e => e.id === id)?.name || (S.teachers || []).find(t => t.id === id)?.name || ''; };
const todayWd = () => { if (holidayName(iso())) return 0; const w = new Date().getDay(); return w === 0 ? 7 : w; };
const endTime = (t, d) => { if (!t) return ''; const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + (d || 90); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export async function groupsList(force = false) { if (force) dropCache('groups'); return cached('groups', () => api('/api/groups'), 45000); }
const ATT = [['present', 'Bor edi', 'p'], ['late', 'Kechikdi', 'l'], ['excused', 'Sababli', 'e'], ['absent', "Yo'q", 'a']];

// ── Guruhlar ────────────────────────────────────────────────────────────────
const dayKind = g => { const w = (g.weekdays || []).slice().sort().join(','); return w === '1,3,5' ? 'odd' : w === '2,4,6' ? 'even' : (g.weekdays || []).length >= 6 ? 'daily' : 'custom'; };
const DAYK = { odd: 'Toq kunlar', even: 'Juft kunlar', daily: 'Har kuni', custom: 'Maxsus grafik' };
route('/groups', async ({ q }) => {
  const d = await groupsList();
  const st = q.st || 'active'; const dk = q.d || 'all'; const term = (q.s || '').toLowerCase();
  const all = d.groups || [];
  const F = await import('./groupflow.js');
  const list = F.applyGroupFilter(all.filter(g => (st === 'all' || g.status === st) && (dk === 'all' || dayKind(g) === dk) && (!term || `${g.name} ${staffName(g.teacherId) || ''} ${(d.settings?.rooms || []).find(r => r.id === g.roomId)?.name || ''}`.toLowerCase().includes(term))).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || '')));
  const fOn = Object.entries(F.groupFilter()).some(([k, v]) => k !== 'pinTop' && v) || st !== 'active';
  const canAdd = ['admin', 'rop'].includes(store.cab);
  const html = `${wirehead('Guruhlar', `${all.filter(g => g.status === 'active').length} ta faol guruh`, `${iconbtn('filter', 'Filtrlar', '', fOn, 'data-flt')}${canAdd ? iconbtn('plus', "Yangisini qo'shish", '#/groups/new') : ''}`)}
    ${search("Guruh, o'qituvchi yoki xona", q.s || '').replace('class="search g"', 'class="search g" style="height:46px;border-radius:16px"')}
    ${chips([['all', 'Barcha kunlar'], ['odd', 'Toq kunlar'], ['even', 'Juft kunlar'], ['daily', 'Har kuni'], ['custom', 'Maxsus grafik']], dk, 'dk')}
    ${list.length ? list.map(gcard).join('') : empty("Guruh yo'q", 'calendar')}`;
  return { html, mount(el) { const nav = p => go('/groups?' + new URLSearchParams({ st, d: dk, s: q.s || '', ...p }), true);
    el.querySelectorAll('[data-dk]').forEach(b => b.onclick = () => nav({ d: b.dataset.dk }));
    el.querySelector('[data-search]').oninput = debounce(e => nav({ s: e.target.value }), 350);
    el.querySelector('[data-flt]').onclick = () => sheet(`<h3>Guruh holati</h3>${[['active', 'Faol'], ['upcoming', 'Ochilishi kutilmoqda'], ['finished', 'Tugatilgan'], ['all', 'Hammasi']].map(([k, l]) => `<button type="button" class="opt ${k === st ? 'on' : ''}" data-gs="${k}">${l} · ${k === 'all' ? all.length : all.filter(g => g.status === k).length}</button>`).join('')}${btn("Qo'shimcha filtrlar", 'filter', 's', 'data-more')}`, { onMount: (s2, close) => { s2.querySelectorAll('[data-gs]').forEach(x => x.onclick = () => { close(); nav({ st: x.dataset.gs }); }); s2.querySelector('[data-more]').onclick = () => { close(); F.groupFilterSheet(); }; } }); } };
});
const LANG_C = { russian: '#0E7490', pmt: C.vio, math: C.vio };
export const courseOf = g => (store.extra.groups?.v?.settings?.courses || []).find(c => c.id === g.courseId);
const gtitle = g => { const c = courseOf(g); return [g.name, g.courseName || c?.name].filter(Boolean).join(' · '); };
// Kanvas J-Groups kartasi: 38px tayl, sarlavha, «kunlar · soat · xona · ustoz», «n/sig'im o'quvchi   dd.mm — dd.mm»
function gcard(g) {
  const n = g.counts?.active ?? 0;
  const rooms = store.extra.groups?.v?.settings?.rooms || []; const room = rooms.find(r => r.id === g.roomId);
  const cap = g.capacity || room?.capacity || 0;
  const dd = v => v ? `${String(v).slice(8, 10)}.${String(v).slice(5, 7)}` : '—';
  return `<a class="g" href="#/group/${encodeURIComponent(g.id)}" style="border-radius:20px;padding:13px 14px;display:flex;flex-direction:column;gap:8px;text-decoration:none;color:${C.navy}">
    <div style="display:flex;align-items:center;gap:10px"><div aria-hidden="true" style="width:38px;height:38px;border-radius:12px;background:${T.brand};color:${LANG_C[courseOf(g)?.lang] || C.brand};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('users', 19)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">${esc(gtitle(g))}</div><div style="font-size:12.5px;color:${C.muted}">${esc([daysLabel(g), g.timeStart, room?.name, staffName(g.teacherId) || g.teacherName].filter(Boolean).join(' · '))}</div></div>${chev()}</div>
    <div style="display:flex;gap:12px;font-size:12.5px;color:${C.muted};font-weight:600"><span>${n}${cap ? '/' + cap : ''} o'quvchi</span><span>${dd(g.startDate)} — ${dd(g.endDate)}</span></div></a>`;
}

// ── Guruh kartasi ───────────────────────────────────────────────────────────
route('/group/:id', async ({ id, q }) => {
  const tab = q.t || 'stu';
  const [d] = await Promise.all([api(`/api/groups/${encodeURIComponent(id)}`), groupsList().catch(() => null)]);
  const g = d.group; const mem = (d.members || []).filter(m => m.status !== 'archived');
  const manage = ['admin', 'rop'].includes(store.cab); const mark = manage || ['teacher', 'asst'].includes(store.cab);
  let body = '';
  if (tab === 'stu') {
    // Kanvas J-GroupCard: ism, «Qo'shilgan dd.mm» / «Muzlatilgan», o'ngda rangli nuqta + balans
    const dm = v => v ? `${String(v).slice(8, 10)}.${String(v).slice(5, 7)}` : '';
    const balc = m => { const b = Number(m.balance || 0); const c = m.status === 'frozen' ? C.warn : b < 0 ? C.bad : b > 0 ? C.brand : C.ok; return `<span style="display:flex;align-items:center;gap:6px;font-size:13px;font-weight:700;color:${c};white-space:nowrap"><span aria-hidden="true" style="width:10px;height:10px;border-radius:5px;background:${c};flex-shrink:0"></span>${b < 0 ? '−' : b > 0 ? '+' : ''}${fmt(Math.abs(b))}</span>`; };
    body = `<div class="g" style="border-radius:22px;padding:6px 14px;display:flex;flex-direction:column;gap:0">${mem.map(m => row(avatar(m.name, 36, { bg: STU_G, src: m.avatarUrl || '' }), m.name, [m.status === 'frozen' ? 'Muzlatilgan' : `Qo'shilgan ${dm(m.startDate || m.createdAt)}`, m.missed30 >= (d.risk?.threshold || 3) ? `${m.missed30} ta qoldirgan` : ''].filter(Boolean).join(' · '), balc(m), '', `data-mem="${esc(m.id)}"`)).join('') || empty("Guruhda o'quvchi yo'q")}</div>`;
  } else if (tab === 'att') {
    return attendanceScreen(id, q, d);
  } else if (tab === 'grades') {
    // Kanvas J-GroupGrades: bitta dars kuni jadvali (Talaba | Uy vaz. | Faollik), ‹ › bilan kun almashtirish
    const mk = (q.date || iso()).slice(0, 7);
    const gr = await api(`/api/groups/${encodeURIComponent(id)}/grades?month=${mk}`).catch(() => ({}));
    const marks = gr.grades || gr.marks || []; const today = gr.today || iso();
    const les = (gr.lessons || []).filter(x => x <= today); const date = q.date || les[les.length - 1] || today;
    const all = gr.lessons || []; const ix = all.indexOf(date);
    const prev = ix > 0 ? all[ix - 1] : (ix === 0 ? null : les[les.length - 2]); const next = ix >= 0 && all[ix + 1] && all[ix + 1] <= today ? all[ix + 1] : null;
    const pm = (() => { const d0 = new Date(`${mk}-01T00:00:00`); d0.setDate(0); return iso(d0); })();
    const nav = (d2, ic, l) => `<button type="button" ${d2 ? `data-gd="${d2}"` : 'disabled'} aria-label="${l}" style="border:0;background:none;padding:0;color:${C.muted};display:flex;${d2 ? '' : 'opacity:.35'}">${svg(ic, 18)}</button>`;
    const gc = 'display:grid;grid-template-columns:1fr 52px 52px;gap:6px';
    const vis = mem.filter(m => (!m.startDate || m.startDate <= date) && (!m.endDate || m.endDate >= date));
    body = `<div class="g" style="border-radius:24px;padding:14px;display:flex;flex-direction:column;gap:0"><div style="display:flex;justify-content:space-between;font-size:14px;font-weight:700"><span>${date.split('-').reverse().join('.')}</span><span style="display:flex;gap:6px;color:${C.muted}">${nav(prev || (ix === 0 ? pm : null), 'back', 'Oldingi dars')}${nav(next, 'right', 'Keyingi dars')}</span></div>
      <div style="${gc};font-size:11.5px;font-weight:700;color:${C.muted}"><span>Talaba</span><span style="text-align:center">Uy vaz.</span><span style="text-align:center">Faollik</span></div>
      ${vis.map(m => { const x = marks.find(y => y.studentId === m.studentId && y.date === date) || {}; return `<button type="button" ${mark ? `data-gr="${esc(m.studentId)}"` : ''} style="${gc};align-items:center;font-size:14px;padding:9px 0;border:0;border-bottom:1px solid rgba(22,35,59,.07);background:none;color:${C.navy};text-align:left;width:100%"><span style="font-weight:600;min-width:0;display:flex;align-items:center;gap:8px">${avatar(m.name, 28, { bg: STU_G, src: m.avatarUrl || '' })}<span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}</span></span><span style="text-align:center;font-weight:800">${x.homework ?? '—'}</span><span style="text-align:center;font-weight:800">${x.activity ?? '—'}</span></button>`; }).join('') || `<div style="font-size:13px;color:${C.muted};padding:9px 0">Bu kunda o'quvchi yo'q</div>`}</div>`;
    store.extra.gdate = date; store.extra.gmarks = marks;
  } else if (tab === 'exams') {
    const ex = await api(`/api/groups/${encodeURIComponent(id)}/exams`).catch(() => ({}));
    const list = ex.exams || [];
    store.extra.gexams = list;
    const dd2 = v => v ? String(v).slice(0, 10).split('-').reverse().join('.') : '';
    const nres = e => Array.isArray(e.results) ? e.results.length : Object.keys(e.results || {}).length;
    body = `<div class="g" style="border-radius:22px;padding:6px 14px;display:flex;flex-direction:column;gap:0">${list.map(e => row(tile('file', C.vio, T.vio, 36), e.title || e.name || 'Imtihon', `${dd2(e.date)} · maks. ${e.maxScore || 100}`, pill(`${nres(e)} natija`, C.ok, T.ok), '', mark ? `data-ex="${esc(e.id)}"` : '')).join('') || `<div style="font-size:13px;color:${C.muted};padding:10px 0">Imtihon yo'q</div>`}</div>`;
  } else if (tab === 'mat') {
    const mt = await api(`/api/groups/${encodeURIComponent(id)}/materials`).catch(() => ({}));
    const list = mt.materials || [];
    const MK = { video: ['eye', C.bad, T.bad, 'Video dars'], pdf: ['file', C.brand, T.brand, 'PDF / kitob'], homework: ['note', C.warn, T.warn, 'Uy vazifasi'], link: ['send', '#0E7490', 'rgba(14,116,144,0.12)', 'Havola'] };
    const msub = m => { const k = MK[m.kind] || MK.link; const host = /youtu/.test(m.url || '') ? 'YouTube' : ''; return [k[3], host, m.dueDate ? `topshirish ${String(m.dueDate).slice(8, 10)}.${String(m.dueDate).slice(5, 7)}` : ''].filter(Boolean).join(' · '); };
    body = `<div class="g" style="border-radius:22px;padding:6px 14px;display:flex;flex-direction:column;gap:0">${list.map(m => { const k = MK[m.kind] || MK.link; return row(tile(k[0], k[1], k[2], 36), m.title || m.name || 'Material', msub(m), '', m.url || ''); }).join('') || `<div style="font-size:13px;color:${C.muted};padding:10px 0">Material yo'q</div>`}</div>`;
  } else if (tab === 'disc') {
    const dm = mem.filter(m => m.discount || m.price?.discount || m.discountPrice);
    body = card(sect('Oylik narx') + (dm.map(m => { const dc = m.discount || m.price?.discount || {}; return row(avatar(m.name, 36, { bg: STU_G, src: m.avatarUrl || '' }), m.name, [dc.reason, dc.until ? 'gacha ' + dateLabel(dc.until) : ''].filter(Boolean).join(' · '), `<b style="color:${C.ok}">${fmt(dc.price ?? m.discountPrice ?? m.price?.effective ?? 0)}</b>`, '', `data-mem="${esc(m.id)}"`); }).join('') || `<div style="font-size:13px;color:${C.muted}">Chegirmali o'quvchi yo'q. O'quvchini bosib "Oylik narx" tanlang.</div>`), 'tight');
  } else if (tab === 'notes') {
    const nt = await api(`/api/groups/${encodeURIComponent(id)}/notes`).catch(() => ({}));
    const list = (nt.notes || nt.items || []).slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    body = card(sect('Izohlar') + (list.map(n => `<div style="padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07)"><div style="display:flex;justify-content:space-between;font-size:12px;color:${C.muted}"><b style="color:${C.navy}">${esc(n.authorName || n.author || mem.find(m => m.studentId === n.studentId)?.name || '—')}</b><span>${dateLabel(n.createdAt)}</span></div><div style="font-size:14px;margin-top:3px">${esc(n.text || '')}</div></div>`).join('') || `<div style="font-size:13px;color:${C.muted}">Izoh yo'q</div>`), 'tight');
  } else if (tab === 'hist') {
    body = card(sect('Tarix') + ((d.events || []).slice(0, 60).map(e => row(tile('clock', C.muted, T.grey, 32), e.text || e.kind, [dateLabel(e.createdAt), e.actor].filter(Boolean).join(' · '))).join('') || `<div style="font-size:13px;color:${C.muted}">Bo'sh</div>`), 'tight');
  }
  const crs = courseOf(g);
  const room = (store.extra.groups?.v?.settings?.rooms || []).find(r => r.id === g.roomId); const dd = v => v ? String(v).slice(0, 10).split('-').reverse().join('.') : '—';
  const price = g.price?.amount ?? g.price;
  const kv2 = (k, v) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13.5px"><span style="color:${C.muted}">${esc(k)}</span><span style="font-weight:600;text-align:right;min-width:0;overflow-wrap:anywhere">${v}</span></div>`;
  const tabs = chips([['stu', "O'quvchilar"], ['att', 'Davomat'], ['grades', 'Baholash'], ['mat', 'Materiallar'], ['disc', 'Oylik narx'], ['exams', 'Imtihonlar'], ['hist', 'Tarix'], ['notes', 'Izohlar']], tab, 't');
  const TT = { grades: 'Baholash', mat: 'Materiallar', disc: 'Oylik narx', exams: 'Imtihonlar', hist: 'Tarix', notes: 'Izohlar' };
  // Kanvas: «O'quvchilar» — profil kartasi bilan; boshqa tablar (J-GroupGrades/Exams/Materials) — «A-4 · Baholash» sarlavha + tablar
  const html = tab === 'stu' ? `${subhead('Guruh profili', [g.name, crs?.name].filter(Boolean).join(' · '), manage ? iconbtn('note', 'Tahrirlash', `#/group/${encodeURIComponent(id)}/edit`) : '')}
    <div class="g" style="border-radius:22px;padding:14px;display:flex;flex-direction:column;gap:8px">${kv2('Kurs', esc(g.courseName || crs?.name || g.level || '—'))}${kv2("O'qituvchi", esc(staffName(g.teacherId) || '—'))}${g.secondTeacherId ? kv2('Yordamchi', esc(staffName(g.secondTeacherId))) : ''}${kv2('Narx', price != null ? fmt(price) + " so'm" : '—')}${kv2('Vaqt', esc(`${daysLabel(g)}${g.timeStart ? ' · ' + g.timeStart : ''}`))}${(g.scheduleHistory || []).length || Object.values(g.lessonDateOverrides || {}).some(x => (x || []).length) ? kv2('Dars kunlari tarixi', [...(g.scheduleHistory || []).map(e => `${e.from ? dd(e.from) + ' dan' : 'Boshidan'}: <b>${esc((e.weekdays || []).map(w => ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Yak'][w]).join(', ') || 'Hamma kun')}</b>${e.timeStart ? ' · ' + esc(e.timeStart) : ''}`), ...Object.entries(g.lessonDateOverrides || {}).filter(([, x]) => (x || []).length).sort().map(([m, x]) => `${['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'][Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}: <b>aniq sanalar (${x.length} ta)</b>`)].join('<br>')) : ''}${kv2('Xona', esc(room ? `${room.name}${room.capacity ? ` · ${room.capacity} o'rin` : ''}` : '—'))}${kv2("Mashg'ulotlar", g.startDate || g.endDate ? `${dd(g.startDate)} — ${dd(g.endDate)}` : '—')}${kv2('Teglar', esc((g.tags || []).join(', ') || '—'))}${kv2('Telegram', g.telegramLink ? `<a href="${esc(g.telegramLink)}" target="_blank" rel="noopener" style="color:inherit">${esc(g.telegramLink.replace(/^https?:\/\//, ''))}</a>` : `<span style="color:${C.bad}">yo'q</span>`)}</div>
    ${manage ? `<div style="display:flex;gap:8px"><button type="button" data-sms style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:rgba(255,255,255,.75);color:${C.navy};border:1px solid rgba(22,35,59,.10)">${svg('sms', 18)}Xabar</button><button type="button" data-add style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:${C.brand};color:#fff;border:0;box-shadow:0 8px 20px rgba(39,81,159,.30)">${svg('plus', 18)}Qo'shish</button></div>` : ''}
    ${tabs}${body}` : `${backhead(`${g.name} · ${TT[tab] || ''}`, mark && ['mat', 'exams'].includes(tab) ? iconbtn('plus', tab === 'exams' ? "Imtihon qo'shish" : "Material qo'shish", '', false, tab === 'exams' ? 'data-exadd' : 'data-matadd') : '')}
    ${tabs}${body}`;
  return { html, async mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go(`/group/${encodeURIComponent(id)}?t=${b.dataset.t}`, true));
    // Kanvas: ichki tablarda chiplar «Baholash»dan boshlanadi; faol chip doim ko'rinadi
    const cw = el.querySelector('[data-t]')?.parentElement; if (cw && tab !== 'stu' && tab !== 'att' && tab !== 'grades') { const st = cw.querySelector('[data-t="grades"]'); if (st) cw.scrollLeft = st.offsetLeft - cw.firstElementChild.offsetLeft; const on = cw.querySelector('.chip.on'); if (on && on.offsetLeft + on.offsetWidth > cw.scrollLeft + cw.clientWidth + on.offsetWidth / 2) on.scrollIntoView({ inline: 'nearest', block: 'nearest' }); }
    const F = await import('./groupflow.js');
    el.querySelectorAll('[data-mem]').forEach(b => b.onclick = () => F.memberActions(g, mem.find(m => m.id === b.dataset.mem)));
    el.querySelectorAll('[data-gr]').forEach(b => b.onclick = () => mark && F.gradeSheet(g, mem.find(m => m.studentId === b.dataset.gr), store.extra.gdate || undefined));
    el.querySelectorAll('[data-gd]').forEach(b => b.onclick = () => go(`/group/${encodeURIComponent(id)}?t=grades&date=${b.dataset.gd}`, true));
    el.querySelector('[data-exadd]') && (el.querySelector('[data-exadd]').onclick = () => F.examAdd(g));
    el.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => F.examResults(g, (store.extra.gexams || []).find(e => e.id === b.dataset.ex), mem.filter(m => m.status === 'active')));
    el.querySelector('[data-matadd]') && (el.querySelector('[data-matadd]').onclick = () => F.materialAdd(g));
    el.querySelector('[data-sms]') && (el.querySelector('[data-sms]').onclick = () => F.groupSms(g, d));
    el.querySelector('[data-add]') && (el.querySelector('[data-add]').onclick = () => F.addMember(g, d));
    el.querySelector('[data-pin]') && (el.querySelector('[data-pin]').onclick = async () => { try { await api(`/api/groups/${encodeURIComponent(id)}/pin`, { method: 'POST', body: {} }); dropCache('groups'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } });
  } };
});

// ── Davomat (bitta guruh, bitta dars kuni) ─────────────────────────────────
async function attendanceScreen(id, q, d) {
  const g = d.group; const mk = (q.date || d.today || iso()).slice(0, 7);
  const a = await api(`/api/groups/${encodeURIComponent(id)}/attendance?month=${mk}`);
  const past = (a.lessons || []).filter(x => x <= a.today);
  const date = q.date || past[past.length - 1] || a.today;
  // Dars kuni bo'lmagan sanadagi MAVJUD belgilar (dars kunlari tarixi): ko'rinadi, faqat o'zgartirish/o'chirish; hisobga kirmaydi
  const off = new Set((a.offDays || []).filter(x => x <= a.today)); const isOff = off.has(date);
  const marks = Object.fromEntries((a.marks || []).filter(m => m.date === date).map(m => [m.studentId, m.status]));
  const covers = m => (!m.startDate || m.startDate <= date) && (!m.endDate || m.endDate >= date);
  const mem = (d.members || []).filter(m => isOff ? !!marks[m.studentId] : m.status !== 'archived' && covers(m));
  const can = ['admin', 'rop', 'teacher', 'asst', 'rec'].includes(store.cab);
  // 2+6 o'quvchi: davomat (Keldi/Yo'q/Sababli) hammaga oddiydek; Face ID (twosix_faceid) — alohida belgi, faqat ko'rish
  const ts26 = new Set(a.twoSix?.studentIds || []);
  const face = Object.fromEntries((a.twoSix?.face || []).filter(f => f.date === date).map(f => [f.studentId, f.source]));
  const done = mem.filter(m => marks[m.studentId]).length;
  const html = `${backhead('Davomat')}
    <div class="top"><div class="t"><div class="sub">${esc([g.name, g.courseName || g.course?.name, g.timeStart].filter(Boolean).join(' · '))}</div><h1 class="h" style="font-size:22px">${esc(dateLabel(date))}</h1></div>${pill(`${done}/${mem.length}`, done === mem.length && mem.length ? C.ok : C.warn, done === mem.length && mem.length ? T.ok : T.warn)}</div>
    ${chips([...new Set([...past, ...off])].sort().slice(-8).reverse().map(x => [x, off.has(x) ? `${dateLabel(x)} · dars kuni emas` : dateLabel(x)]), date, 'dt')}
    ${isOff ? `<section class="g" style="border-radius:20px;padding:14px;background:rgba(194,65,12,.08)"><div style="font-size:12.5px;color:#9A3412;font-weight:600;line-height:1.45">⚠ Bu sana guruhning dars kuni emas — mavjud belgi hisobga kirmaydi. Uni oʻzgartirish yoki oʻchirish (belgini qayta bosish) mumkin.</div></section>` : ''}
    ${can && mem.length && !isOff ? btn('Hammasi bor edi', 'check', 's', 'data-all') : ''}
    ${[[mem.filter(m => !ts26.has(m.studentId)), ''], [mem.filter(m => ts26.has(m.studentId)), '2+6 oʻquvchilar']].filter(([list], i) => list.length || (i === 0 && !mem.length)).map(([list, title]) => `${title ? `<b class="h" style="font-size:15px;margin:2px 4px -4px">${title}</b>` : ''}${card(list.map(m => `<div style="padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);display:flex;flex-direction:column;gap:8px"><div style="display:flex;align-items:center;gap:10px">${avatar(m.name, 36, { bg: STU_G, src: m.avatarUrl || '' })}<div style="flex:1;font-weight:600;font-size:14.5px;min-width:0">${esc(m.name)}${ts26.has(m.studentId) ? `<div style="display:flex;flex-wrap:wrap;column-gap:6px;row-gap:2px;align-items:center;margin-top:3px;font-size:11.5px;font-weight:500;color:#4A5873">${face[m.studentId] ? pill('Face ID ✓', C.ok, T.ok) : pill('Face ID kutilmoqda', '#4A5873', 'rgba(22,35,59,.06)')}faqat koʻrish</div>` : ''}</div>${m.status === 'frozen' ? pill('Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)') : ''}</div>
      <div class="att" data-s="${esc(m.studentId)}">${ATT.map(([v, l, c]) => `<button type="button" class="${c} ${marks[m.studentId] === v ? 'on' : ''}" data-v="${v}" ${!can || (m.status === 'frozen' && !isOff) || (isOff && !covers(m) && marks[m.studentId] !== v) ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>`).join('') || empty("Bu kunda o'quvchi yo'q"), '', 'padding:6px 14px;gap:0')}`).join('')}
    ${can && mem.length ? `<div class="g" style="position:sticky;bottom:12px;border-radius:22px;padding:10px 10px 10px 16px;display:flex;align-items:center;gap:10px;z-index:3"><span data-sum style="flex:1;font-size:13.5px;font-weight:600">Keldi ${mem.filter(m => ['present', 'late'].includes(marks[m.studentId])).length}/${mem.length} · muzlatilgan ${mem.filter(m => m.status === 'frozen').length}</span>${btn('Saqlash', 'check', 'p sm', 'data-save')}</div>` : ''}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-dt]').forEach(b => b.onclick = () => go(`/group/${encodeURIComponent(id)}?t=att&date=${b.dataset.dt}`, true));
    el.querySelectorAll('.att button').forEach(b => b.onclick = async () => {
      const sid = b.parentElement.dataset.s; const was = b.classList.contains('on'); const status = was ? '' : b.dataset.v;
      b.parentElement.querySelectorAll('button').forEach(x => x.classList.remove('on')); if (!was) b.classList.add('on');
      try { await api(`/api/groups/${encodeURIComponent(id)}/attendance`, { method: 'PUT', body: { studentId: sid, date, status } }); }
      catch (e) { toast(e.message, true); b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === marks[sid])); }
    });
    const recount = () => { const sm = el.querySelector('[data-sum]'); if (!sm) return; const on = [...el.querySelectorAll('.att')].filter(x => x.querySelector('button.on[data-v="present"],button.on[data-v="late"]')).length; sm.textContent = `Keldi ${on}/${mem.length} · muzlatilgan ${mem.filter(m => m.status === 'frozen').length}`; };
    el.querySelectorAll('.att button').forEach(b => b.addEventListener('click', () => setTimeout(recount, 0)));
    el.querySelector('[data-save]') && (el.querySelector('[data-save]').onclick = () => { const left = [...el.querySelectorAll('.att')].filter(x => !x.querySelector('button.on') && !x.querySelector('button[disabled]')).length; if (left && !isOff) return toast(`${left} ta o'quvchi belgilanmagan`, true); toast('Davomat saqlandi ✓'); history.back(); });
    el.querySelector('[data-all]') && (el.querySelector('[data-all]').onclick = async () => {
      try { await api(`/api/groups/${encodeURIComponent(id)}/attendance/all-present`, { method: 'POST', body: { date } }); toast('Hammasi belgilandi ✓'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
    });
  } };
}

// Guruhlar ro'yxati (bugun dars yo'q yoki «Boshqa guruh» tanlanganda)
async function attendanceList() {
  const d = await groupsList();
  const wd = todayWd();
  const mine = (d.groups || []).filter(g => g.status === 'active');
  const today = mine.filter(g => (g.weekdays || []).includes(wd)).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:#16233B';
  const ln = g => `<a href="#/group/${encodeURIComponent(g.id)}?t=att" style="${R}"><span>${esc(g.name)}<div style="font-size:11.5px;color:#4A5873">${esc(`${g.timeStart || '—'}–${endTime(g.timeStart, g.duration)} · ${g.counts?.active ?? 0} oʻquvchi${(g.tags || []).includes('2+6') ? ' · 2+6' : ''}`)}</div></span><b>Ochish <span style="color:#9AA6BD">›</span></b></a>`;
  const others = mine.filter(g => !today.includes(g));
  const html = `<style>.scr{gap:12px} .j2at>:last-child{border-bottom:none!important}</style>${wirehead('Davomat', todayStr(), iconbtn('cal', 'Oylik jadval', '#/timetable/month'))}
    <div style="padding:10px 12px;border-radius:14px;background:rgba(39,81,159,.08);color:#1D3E7D;font-size:12.5px;font-weight:600;line-height:1.45">2+6 guruhi — ustoz Keldi/Yoʻq/Sababli belgilaydi; Face ID alohida keladi, uni ustoz oʻzgartira olmaydi.</div>
    <section class="g j2at" style="border-radius:20px;padding:14px">${today.length ? today.map(ln).join('') : `<div style="${R}"><span>Bugun dars yoʻq<div style="font-size:11.5px;color:#4A5873">jadval boʻyicha</div></span><b>—</b></div>`}</section>
    <section class="g j2at" style="border-radius:20px;padding:14px">${others.length ? others.map(ln).join('') : `<div style="${R}"><span>Boshqa guruhlar</span><b>—</b></div>`}</section>
    <div style="font-size:12px;color:#33415C;line-height:1.45">Oddiy guruhlarda: hammasi boʻsh boshlanadi, ustoz Keldi / Yoʻq / Sababli belgilaydi.</div>`;
  return { html };
}

// J2-TeacherAttend: Davomat tabi — ustozning hozirgi (yoki keyingi/oxirgi bugungi) darsi, bir ekranda belgilash
// Belgi bosilganda darhol saqlanadi (PUT /api/groups/:id/attendance) — guruh davomati bilan bir manba.
export const attendanceLegacy = async (q) => {
  const d = await groupsList();
  const wd = todayWd(); const mine = (d.groups || []).filter(g => g.status === 'active');
  const today = mine.filter(g => (g.weekdays || []).includes(wd) && g.timeStart).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  // Ustoz va qabulxona (qarorga ko'ra davomatni BELGILAYDI) — bitta (hozirgi) dars ekrani; boshqalar — guruhlar ro'yxati
  if (!['teacher', 'rec'].includes(store.cab) || q.v === 'list' || (!q.g && !today.length)) return attendanceList();
  const now = new Date(); const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  const g = mine.find(x => x.id === q.g) || today.find(x => x.timeStart <= hm && endTime(x.timeStart, x.duration) > hm) || today.find(x => x.timeStart > hm) || today[today.length - 1];
  const [det, a, rm] = await Promise.all([api(`/api/groups/${encodeURIComponent(g.id)}`), api(`/api/groups/${encodeURIComponent(g.id)}/attendance?month=${iso().slice(0, 7)}`), api('/api/v2/rooms').catch(() => ({ rooms: [] }))]);
  const past = (a.lessons || []).filter(x => x <= a.today); const date = past.includes(a.today) ? a.today : past[past.length - 1] || a.today;
  const memAll = (det.members || []).filter(m => m.status !== 'archived' && m.status !== 'frozen' && (!m.startDate || m.startDate <= date) && (!m.endDate || m.endDate >= date));
  // 2+6: guruh tegi '2+6' yoki o'quvchi 2+6 — server javobi (twoSix.studentIds, twoSixActivation.is26 bilan bir manba)
  const ts26 = new Set(a.twoSix?.studentIds || []);
  const mem = memAll.filter(m => !ts26.has(m.studentId)); const mem26 = memAll.filter(m => ts26.has(m.studentId));
  const face = Object.fromEntries((a.twoSix?.face || []).filter(f => f.date === date).map(f => [f.studentId, f.source]));
  const marks = Object.fromEntries((a.marks || []).filter(m => m.date === date).map(m => [m.studentId, m.status]));
  const DAYN = { toq: 'Du-Chor-Ju', juft: 'Se-Pay-Sha' }; const WDS = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'];
  const room = (rm.rooms || []).find(r => r.id === g.roomId || r.id === `room-${g.roomId}`)?.name || '';
  const eyebrow = [g.name, DAYN[g.days] || (g.weekdays || []).map(w => WDS[w]).join('-'), `${g.timeStart}–${endTime(g.timeStart, g.duration)}`, room].filter(Boolean).join(' · ') + (date !== a.today ? ` · ${dateLabel(date)}` : '');
  const B3 = [['present', 'Keldi', '#15803D'], ['absent', 'Yoʻq', '#B42318'], ['excused', 'Sababli', '#27519F']];
  const on = (sid, v) => marks[sid] === v || (v === 'present' && marks[sid] === 'late');
  const bt = (sid, [v, l, c]) => `<button type="button" data-v="${v}" aria-pressed="${on(sid, v)}" style="display:inline-block;padding:11px 9px;border-radius:11px;font:inherit;font-weight:700;font-size:13px;line-height:normal;${on(sid, v) ? `border:1.5px solid ${c};background:${c};color:#FFFFFF` : 'border:1.5px solid rgba(22,35,59,.14);background:transparent;color:#33415C'}">${l}</button>`;
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px';
  // 2+6: Face ID (twosix_faceid) — alohida belgi, bu ekranda faqat ko'rish; uni platforma/sotuv/qabulxona/admin qo'yadi
  const f26 = sid => `<span style="display:flex;flex-wrap:wrap;white-space:normal;column-gap:6px;row-gap:2px;align-items:center;margin-top:4px;font-size:11.5px;color:#4A5873">${face[sid] ? '<span style="padding:3px 8px;border-radius:8px;background:rgba(21,128,61,.1);color:#15803D;font-weight:700">Face ID ✓</span>' : '<span style="padding:3px 8px;border-radius:8px;background:rgba(22,35,59,.06);color:#4A5873;font-weight:700">Face ID kutilmoqda</span>'}faqat koʻrish</span>`;
  const row = (m, extra = '') => `<div style="${R}"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}${extra}</span><b data-s="${esc(m.studentId)}" style="text-align:right;white-space:nowrap;display:flex;gap:4px">${B3.map(x => bt(m.studentId, x)).join('')}</b></div>`;
  const html = `<style>.scr{gap:12px} .j2ta>:last-child{border-bottom:none!important}</style>${wirehead('Davomat', '', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${mem.length || !mem26.length ? `<section class="g j2ta" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Oddiy guruh · qoʻlda</b>${mem.map(m => row(m)).join('') || `<div style="${R}"><span>Bu kunda oʻquvchi yoʻq</span><b>—</b></div>`}</section>` : ''}
    ${mem26.length ? `<section class="g j2ta" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">2+6 oʻquvchilar</b>${mem26.map(m => row(m, f26(m.studentId))).join('')}</section>` : ''}
    <section class="g" style="border-radius:20px;padding:14px"><div style="font-size:12.5px;color:#33415C">Hammasi boʻsh boshlanadi: Keldi / Yoʻq / Sababli · 2+6 oʻquvchilarda Face ID alohida belgi — uni platforma qoʻyadi</div></section>
    <button type="button" data-save style="display:block;width:100%;text-align:center;padding:12px;border:0;border-radius:14px;background:#27519F;color:#FFFFFF;font-weight:700;font-size:13.5px">Saqlash</button>`;
  return { html, mount(el) {
    // Sarlavha ustidagi qator (kanvas: «A1 · kunlar · soat · xona») — bosilsa boshqa guruh tanlanadi
    const sub = document.createElement('button'); sub.type = 'button'; sub.dataset.pick = ''; sub.textContent = eyebrow;
    sub.style.cssText = 'display:block;max-width:100%;border:0;background:none;padding:0;font:inherit;font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:left';
    const h1 = el.querySelector('h1'); h1?.parentElement.insertBefore(sub, h1);
    sub.onclick = () => sheet(`<h3>Guruhni tanlang</h3>${mine.map(x => `<button type="button" class="row" data-g="${esc(x.id)}"><div class="m"><div class="tt">${esc(x.name)}</div><div class="ss">${esc(`${x.timeStart || '—'}–${endTime(x.timeStart, x.duration)}${today.includes(x) ? ' · bugun' : ''}`)}</div></div></button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { close(); go('/attendance?g=' + encodeURIComponent(b.dataset.g), true); }) });
    const bind = box => box.querySelectorAll('button').forEach(b => b.onclick = async () => {
      const sid = box.dataset.s; const was = b.getAttribute('aria-pressed') === 'true'; const status = was ? '' : b.dataset.v;
      try { await api(`/api/groups/${encodeURIComponent(g.id)}/attendance`, { method: 'PUT', body: { studentId: sid, date, status } });
        if (status) marks[sid] = status; else delete marks[sid]; box.innerHTML = B3.map(x => bt(sid, x)).join(''); bind(box); }
      catch (e) { toast(e.message, true); }
    });
    el.querySelectorAll('[data-s]').forEach(bind);
    el.querySelector('[data-save]').onclick = () => { const left = memAll.filter(m => !marks[m.studentId]).length; if (left) return toast(`${left} ta oʻquvchi belgilanmagan`, true); toast('Davomat saqlandi ✓'); };
  } };
};

// ── Dars jadvali (hafta) ────────────────────────────────────────────────────
// J-Timetable: guruh darslari jadvali (kanvas) — slotlar × tanlangan kun; eski individual jadval: ?v=ind
async function groupTimetable(q) {
  const LG = [['english', 'Ingliz'], ['german', 'Nemis'], ['korean', 'Koreys'], ['russian', 'Rus'], ['math', 'Matematika'], ['pmt', 'PMT']];
  const lang = q.l || 'english';
  const [d, rm] = await Promise.all([groupsList(), api('/api/v2/rooms').catch(() => ({ slots: ['09:00', '10:30', '14:00', '15:30', '17:00'], rooms: [] }))]);
  const tid = store.cab === 'teacher' ? (d.groups || []).find(g => g.teacherId && (store.state.teachers || []).some(t => t.id === g.teacherId && String(t.login || '').toLowerCase() === String(store.user?.email || '').toLowerCase()))?.teacherId || '' : '';
  const langOf = g => { const c = String(g.courseId || g.salesLang || g.courseName || '').toLowerCase(); return LG.find(([k]) => c.includes(k.slice(0, 4)))?.[0] || (c.includes('ingliz') || c.includes('engl') ? 'english' : 'english'); };
  const base = new Date(); const mon = new Date(base); mon.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const wd = Number(q.d || Math.min(new Date().getDay() || 7, 6));
  const wdS = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
  const gs = (d.groups || []).filter(g => g.status === 'active' && (g.weekdays || []).map(Number).includes(wd) && langOf(g) === lang && (!tid || g.teacherId === tid || g.secondTeacherId === tid));
  const room = g => (rm.rooms || []).find(r => r.id === g.roomId || r.id === `room-${g.roomId}`)?.name?.replace('-xona', '') || '—';
  // Jadvalga to'g'ri kelmaydigan vaqt (masalan 17:30) — eng yaqin slot qatorida o'z vaqti bilan (yo'qolib qolmasin)
  const tm = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
  const slotOf = t => (rm.slots || []).includes(t) || !t ? t : (rm.slots || []).reduce((b, x) => b == null || Math.abs(tm(x) - tm(t)) < Math.abs(tm(b) - tm(t)) ? x : b, null);
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px';
  const pill = (attr, on, l) => `<button type="button" ${attr} style="border:0;font-family:inherit;line-height:normal;white-space:nowrap;flex-shrink:0;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;${on ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`;
  const MN = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  // Ustoz: server faqat o'z guruhlarini beradi — sarlavhada o'z ismi (login teachers ro'yxatiga bog'lanmagan bo'lsa ham)
  const tname = tid ? (store.state.teachers || []).find(t => t.id === tid)?.name : store.cab === 'teacher' ? store.user?.name || '' : '';
  const html = `<style>.scr{gap:12px} .j2tt>:last-child{border-bottom:none!important}</style>${wirehead('Dars jadvali', `${MN[base.getMonth()]} ${base.getFullYear()} · ${tname || 'barcha ustozlar'} · guruhlar`, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${LG.map(([k, l]) => pill(`data-l="${k}"`, k === lang, l)).join('')}</div>
    <div style="display:flex;gap:6px;overflow:hidden">${[1, 2, 3, 4, 5, 6].map(i => { const x = new Date(mon); x.setDate(mon.getDate() + i - 1); return pill(`data-d="${i}"`, i === wd, `${wdS[i]} ${x.getDate()}`); }).join('')}</div>
    <section class="g j2tt" style="border-radius:20px;padding:14px">${(rm.slots || []).map(sl => { const at = gs.filter(g => slotOf(String(g.timeStart || '').slice(0, 5)) === sl); return `<div style="${R}"><span>${sl}<div style="font-size:11.5px;color:#4A5873">${at[0]?.duration || 90} daq</div></span><b style="text-align:right">${at.length ? at.map(g => `<a href="#/group/${encodeURIComponent(g.id)}" style="color:#16233B">${esc(g.name)}${String(g.timeStart || '').slice(0, 5) !== sl ? ' · ' + esc(String(g.timeStart).slice(0, 5)) : ''}${room(g) !== '—' ? ' · ' + esc(room(g)) + '-xona' : ''}</a>`).join(', ') : '—'}</b></div>`; }).join('')}</section>
    <div style="font-size:12px;color:#33415C">Xonalar: ${(rm.rooms || []).map(r => esc(String(r.name).replace('-xona', ''))).join(', ') || '—'} · har biri ${(rm.rooms || [])[0]?.capacity || 16} oʻrin · 17 — Domwork · <a href="#/timetable?v=ind">Individual jadval ›</a></div>`;
  return { html, mount(el) { const nav = p => go('/timetable?' + new URLSearchParams({ l: lang, d: String(wd), ...p }), true);
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l })); el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => nav({ d: b.dataset.d })); } };
}
route('/timetable', async ({ q }) => {
  if (q.v !== 'ind') return groupTimetable(q);
  const lang = q.l || 'english';
  const LANGS = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT']];
  const subjOf = x => String(x.subject || x.language || x.direction || 'english').toLowerCase();
  const me = store.user || {};
  let ts = (store.state.teachers || []).filter(t => !t.type || t.type === 'asosiy' || t.type === 'main');
  if (store.cab === 'teacher' && me.linkedTeacherId) ts = ts.filter(t => t.id === me.linkedTeacherId);
  const tsL = ts.filter(t => subjOf(t).startsWith(lang.slice(0, 3)) || (lang === 'english' && !t.subject && !t.language));
  const t = tsL.find(x => x.id === q.t) || tsL[0];
  const base = new Date(); const mon = new Date(base); mon.setDate(base.getDate() - ((base.getDay() + 6) % 7));
  const week = Array.from({ length: 6 }, (_, i) => { const d = new Date(mon); d.setDate(mon.getDate() + i); return { wd: i + 1, d, key: iso(d) }; });
  const wd = Number(q.d || Math.min(new Date().getDay() || 7, 6));
  const expand = d => { d = Number(d); return [1, 3, 5].includes(d) ? [1, 3, 5] : [2, 4, 6].includes(d) ? [2, 4, 6] : [d]; };
  const wdShort = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
  const workDays0 = t ? [...new Set((t.workSlots || []).map(k => Number(String(k).split('_')[0])).concat(Object.keys(t.workHours || {}).map(Number)))].filter(Boolean).sort() : [];
  const workDays = workDays0.length ? workDays0 : t ? [...new Set((store.state.students || []).filter(x => x.teacherId === t.id && x.lessonDayOfWeek != null).flatMap(x => expand(x.lessonDayOfWeek)))].sort() : [];
  const short = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : p[0] || "O'quvchi"; };
  const entries = [];
  if (t) {
    (store.state.students || []).forEach(st => { if (st.teacherId !== t.id || st.lessonDayOfWeek == null || !st.lessonTime) return; if (!expand(st.lessonDayOfWeek).includes(wd)) return; if (['archived', 'left', 'frozen'].includes(st.status || st.lifecycle)) return;
      entries.push({ time: String(st.lessonTime).slice(0, 5), dur: Number(st.lessonDuration || t.lessonDuration || 15), name: st.name, kind: st.source === 'lead' ? 'lead' : 'stu', id: st.id }); });
  }
  const toMin = x => { const [h, m] = x.split(':').map(Number); return h * 60 + m; }, toT = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const ws = t && (t.workSlots || []).length ? new Set(t.workSlots) : null;
  const wh = t?.workHours?.[wd];
  const start = wh?.from ? toMin(wh.from) : 8 * 60, end = wh?.to ? toMin(wh.to) : 20 * 60;
  const rows = []; let m = start;
  while (m < end) { const tm = toT(m); const e = entries.find(x => x.time === tm);
    if (e) { const sty = e.kind === 'lead' ? `background:${C.navy};color:#fff` : e.dur >= 60 ? `background:#EDE9FE;color:${C.vio}` : e.dur >= 30 ? `background:#DCFCE7;color:${C.ok}` : `background:#FEF3C7;color:${C.warn}`;
      rows.push(`<div style="display:flex;align-items:center;gap:10px;padding:4px 0"><span style="width:46px;font-size:13px;font-weight:700;color:${C.muted}">${tm}</span><a href="#/student/${encodeURIComponent(e.id)}" style="flex:1;min-height:38px;border-radius:11px;${sty};font-size:13px;font-weight:700;display:flex;align-items:center;padding:0 12px;border:1px solid rgba(22,35,59,.08)">${e.kind === 'lead' ? 'Lid (sotuv)' : e.dur + ' daq'} · ${esc(short(e.name))}</a></div>`);
      m += Math.max(15, e.dur); continue; }
    const off = ws && !ws.has(`${wd}_${tm}`);
    if (!off) { let e2 = m + 15; while (e2 < end && !entries.find(x => x.time === toT(e2)) && !(ws && !ws.has(`${wd}_${toT(e2)}`))) e2 += 15;
      if (e2 - m > 15) { rows.push(`<div style="display:flex;align-items:center;gap:10px;padding:4px 0"><span style="width:46px;font-size:13px;font-weight:700;color:${C.muted}">${tm}</span><span style="flex:1;height:38px;border-radius:11px;background:rgba(255,255,255,.85);color:${C.muted};font-size:13px;font-weight:700;display:flex;align-items:center;padding:0 12px;border:1px solid rgba(22,35,59,.08)">Bo'sh · ${tm}–${toT(e2)}</span></div>`); m = e2; continue; } }
    if (!off) rows.push(`<div style="display:flex;align-items:center;gap:10px;padding:4px 0"><span style="width:46px;font-size:13px;font-weight:700;color:${C.muted}">${tm}</span><span style="flex:1;height:38px;border-radius:11px;background:rgba(255,255,255,.85);color:${C.muted};font-size:13px;font-weight:700;display:flex;align-items:center;padding:0 12px;border:1px solid rgba(22,35,59,.08)">Bo'sh</span></div>`);
    m += 15; }
  const dayBtns = week.map(x => `<button type="button" data-d="${x.wd}" style="flex:1;height:56px;border-radius:16px;border:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;${x.wd === wd ? `background:${C.brand};color:#fff` : `background:rgba(255,255,255,.65);color:${C.navy}`}"><span style="font-size:11.5px;font-weight:600;opacity:.85">${wdShort[x.wd]}</span><span style="font-size:17px;font-weight:800">${x.d.getDate()}</span></button>`).join('');
  const html = `${tophead('Dars jadvali', `Oylik jadval — ${monthName()} ${base.getFullYear()}`, ['admin', 'rop'].includes(store.cab) ? `<button type="button" class="ib g" data-ws aria-label="Tahrirlash">${svg('note', 18)}</button>` : iconbtn('cal', 'Oylik jadval', '#/timetable/month'))}
    ${store.cab === 'teacher' ? '' : seg(LANGS, lang, 'l')}
    ${t ? pickRow('Ustoz', `${t.name}${workDays.length ? ' · ' + workDays.map(n => wdShort[n]).join(', ') : ''}`, 'data-tpick') : ''}
    <div style="display:flex;gap:6px">${dayBtns}</div>
    ${!t ? empty("Bu yo'nalishda ustoz yo'q", 'calendar') : rows.length ? `<div class="card g" style="padding:10px;gap:0">${rows.join('')}</div>` : empty("Bu kunda ish vaqti belgilanmagan", 'calendar')}`;
  return { html, mount(el) { const nav = p => go('/timetable?' + new URLSearchParams({ v: 'ind', l: lang, t: t?.id || '', d: wd, ...p }), true);
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => nav({ d: b.dataset.d }));
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l, t: '' }));
    el.querySelector('[data-tpick]') && (el.querySelector('[data-tpick]').onclick = () => sheet(`<h3>Ustoz</h3>${tsL.map(x => `<button type="button" class="opt ${x.id === t.id ? 'on' : ''}" data-tp="${esc(x.id)}">${esc(x.name)}</button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-tp]').forEach(x => x.onclick = () => { close(); nav({ t: x.dataset.tp }); }) }));
    el.querySelector('[data-ws]') && (el.querySelector('[data-ws]').onclick = async () => (await import('./extraflow.js')).teacherSchedule(t?.id)); } };
});

// ── Yordamchi ustoz: mashg'ulotlar va bo'sh vaqt ───────────────────────────
const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const dayHead = ds => { const d = new Date(ds + 'T00:00:00'); const t = iso(); const tm = iso(new Date(Date.now() + 864e5)); const ye = iso(new Date(Date.now() - 864e5));
  const w = ds === t ? 'Bugun' : ds === tm ? 'Ertaga' : ds === ye ? 'Kecha' : WDF[d.getDay() || 7]; return `${w} · ${d.getDate()}-${MON[d.getMonth()]}`; };
const shiftIso = n => iso(new Date(Date.now() + n * 864e5));
// Rahbar uchun: qaysi yordamchi (CRM'dagi "Yordamchi mashg'ulotlari" bilan bir xil /config)
async function asstScope(q) {
  const cfg = await api('/api/assistant-sessions/config').catch(e => ({ error: e.message }));
  if (cfg.error) return { cfg, id: '' };
  const id = cfg.canManage ? (q.a && (cfg.assistants || []).some(x => x.id === q.a) ? q.a : '') : (cfg.myAssistantId || '');
  return { cfg, id };
}
const asstPick = (cfg, id, allLabel) => cfg.canManage ? pickRow('Yordamchi ustoz', (cfg.assistants || []).find(x => x.id === id)?.name || allLabel, 'data-apick') : '';
function wireAsstPick(el, cfg, id, nav, allowAll) {
  const b = el.querySelector('[data-apick]'); if (!b) return;
  b.onclick = () => sheet(`<h3>Yordamchi ustoz</h3>${[...(allowAll ? [['', 'Barcha yordamchilar']] : []), ...(cfg.assistants || []).map(x => [x.id, x.name])].map(([k, l]) => `<button type="button" class="opt ${k === id ? 'on' : ''}" data-ap="${esc(k)}">${esc(l)}</button>`).join('')}`,
    { onMount: (s2, c) => s2.querySelectorAll('[data-ap]').forEach(x => x.onclick = () => { c(); nav(x.dataset.ap); }) });
}
const BST = { booked: ['Yozilgan', C.brand, T.brand], done: ["O'tdi", C.ok, T.ok], missed: ['Kelmadi', C.bad, T.bad], cancelled: ['Bekor', C.muted, T.grey] };
// J2-AsstBookings: Student App'dan kelgan bronlarni tasdiqlash / rad etish
const REJECT = ["Bu vaqtda band bo'lib qoldim", 'Kasal / uzrli sabab', "Mavzu mos emas", 'Boshqa sabab'];
async function bookingsInbox(q) {
  const { cfg, id } = await asstScope(q);
  const r = cfg.error ? { error: cfg.error } : await api('/api/assistant-sessions/bookings?' + new URLSearchParams({ from: iso(), to: shiftIso(cfg.bookAheadDays || 14), ...(id ? { assistantId: id } : {}) })).catch(e => ({ error: e.message }));
  const pend = (r.bookings || []).filter(b => b.status === 'booked' && !b.confirmed);
  const card2 = b => `<section class="g" style="border-radius:20px;padding:14px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:16px"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(b.studentName || "O'quvchi")}</b><span style="white-space:nowrap">${esc(b.start || '—')} · ${esc(String(b.date || '').slice(8, 10) + '.' + String(b.date || '').slice(5, 7))}</span></div><div style="display:flex;gap:8px;margin-top:8px"><button type="button" data-ok="${esc(b.id)}" style="flex:1;text-align:center;padding:9px;border-radius:12px;background:${C.brand};color:#fff;font-weight:700;font-size:12.5px">Tasdiqlash</button><button type="button" data-no="${esc(b.id)}" style="flex:1;text-align:center;padding:9px;border-radius:12px;background:rgba(22,35,59,.06);font-weight:700;font-size:12.5px">Rad etish</button></div></section>`;
  const info = (t, x) => `<section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">${t}</b><div style="font-size:12.5px;color:#33415C">${x}</div></section>`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Bronlar', "Student App’dan · tasdiqlang", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${cfg.error ? '' : asstPick(cfg, id, 'Barcha yordamchilar')}
    ${r.error ? empty(r.error) : pend.length ? pend.map(card2).join('') : empty("Tasdiqlanmagan bron yo'q", 'calendar')}
    ${info('Rad etish', 'Sabab tanlanadi va oʻquvchiga 2 ta boʻsh vaqt taklif qilinadi')}${info('Mashgʻulotdan keyin', 'Oʻquvchidan «shugʻullandingizmi?» soʻraladi — faqat «Ha» statistikaga kiradi.')}
    <a href="#/bookings?v=up${id ? '&a=' + encodeURIComponent(id) : ''}" style="text-align:center;font-size:13px;font-weight:700">Barcha mashgʻulotlar ›</a></div>`;
  return { html, mount(el) {
    wireAsstPick(el, cfg, id, a => go('/bookings?a=' + encodeURIComponent(a), true), true);
    const again = () => dispatchEvent(new HashChangeEvent('hashchange'));
    el.querySelectorAll('[data-ok]').forEach(b => b.onclick = async () => { b.disabled = true; try { await api(`/api/assistant-sessions/bookings/${encodeURIComponent(b.dataset.ok)}/confirm`, { method: 'POST', body: {} }); toast('Tasdiqlandi'); again(); } catch (e) { toast(e.message, true); b.disabled = false; } });
    el.querySelectorAll('[data-no]').forEach(b => b.onclick = () => sheet(`<h3>Rad etish sababi</h3>${REJECT.map((x, i) => `<button type="button" class="opt" data-rs="${i}">${esc(x)}</button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-rs]').forEach(o => o.onclick = async () => {
      try { await api(`/api/assistant-sessions/bookings/${encodeURIComponent(b.dataset.no)}`, { method: 'PATCH', body: { status: 'cancelled', note: 'Rad etildi: ' + REJECT[o.dataset.rs] } }); close(); toast('Rad etildi'); again(); } catch (e) { toast(e.message, true); } }) }));
  } };
}
route('/bookings', async ({ q }) => {
  if (!q.v) return bookingsInbox(q);
  const tab = q.v || 'up'; const { cfg, id } = await asstScope(q);
  const r = cfg.error ? { error: cfg.error } : await api('/api/assistant-sessions/bookings?' + new URLSearchParams({ from: shiftIso(-30), to: shiftIso(cfg.bookAheadDays || 14), ...(id ? { assistantId: id } : {}) })).catch(e => ({ error: e.message }));
  const all = r.bookings || []; const today = iso();
  const isPast = b => b.date < today || (b.date === today && String(b.end || b.start || '') < new Date(Date.now() + 5 * 36e5).toISOString().slice(11, 16));
  const list = all.filter(b => tab === 'cancel' ? b.status === 'cancelled' : tab === 'past' ? b.status !== 'cancelled' && (b.status !== 'booked' || isPast(b)) : b.status === 'booked' && !isPast(b));
  if (tab !== 'up') list.reverse();
  const by = {}; list.forEach(b => (by[b.date] ||= []).push(b));
  const item = (b, i) => { const st = BST[b.status] || [b.status || '—', C.muted, T.grey];
    const acts = b.status === 'booked' && (b.date <= today) ? `<div style="display:flex;gap:6px"><button class="ib g" style="width:36px;height:36px;color:${C.ok}" data-done="${esc(b.id)}" aria-label="O'tdi">${svg('check', 16)}</button><button class="ib g" style="width:36px;height:36px;color:${C.bad}" data-miss="${esc(b.id)}" aria-label="Kelmadi">${svg('x', 16)}</button></div>` : pill(st[0], st[1], st[2]);
    return `<div class="row" data-bkg="${esc(b.id)}" style="cursor:pointer"><div style="width:48px;font-weight:800;font-size:14px;color:${C.navy}">${esc(b.start || '')}</div><div class="m"><div class="tt">${esc(b.studentName || "O'quvchi")}</div><div class="ss">${esc([`${cfg.sessionMinutes || 30} daq`, b.topic || 'ingliz tili', id ? '' : b.assistantName].filter(Boolean).join(' · '))}</div></div>${acts}</div>`; };
  const html = `${tophead("Mashg'ulotlar", `Keyingi ${cfg.bookAheadDays || 14} kun`)}
    ${cfg.error ? '' : asstPick(cfg, id, 'Barcha yordamchilar')}
    ${seg([['up', 'Kelgusi'], ['past', "O'tgan"], ['cancel', 'Bekor']], tab, 'v')}
    ${r.error ? empty(r.error) : Object.keys(by).length ? Object.entries(by).map(([d, arr]) => `<div class="sect"><h2>${esc(dayHead(d))}</h2></div>${card(arr.map(item).join(''), 'tight')}`).join('') : empty(tab === 'up' ? "Hozircha yozilgan mashg'ulot yo'q" : tab === 'past' ? "O'tgan mashg'ulot yo'q" : "Bekor qilingan mashg'ulot yo'q", 'calendar')}
    <div style="font-size:12.5px;color:${C.muted};text-align:center;line-height:1.5">O'quvchi Student App'dan yozilganda va bekor qilganda<br>sizga botdan xabar keladi</div>`;
  return { html, mount(el) {
    const nav = p => go('/bookings?' + new URLSearchParams({ v: tab, a: id, ...p }), true);
    el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => nav({ v: b.dataset.v }));
    wireAsstPick(el, cfg, id, a => nav({ a }), true);
    const upd = async (bid, status, btnEl) => { btnEl.disabled = true; try { await api(`/api/assistant-sessions/bookings/${encodeURIComponent(bid)}`, { method: 'PATCH', body: { status, ...(id ? { assistantId: id } : {}) } }); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); btnEl.disabled = false; } };
    el.querySelectorAll('[data-done]').forEach(b => b.onclick = ev => { ev.stopPropagation(); upd(b.dataset.done, 'done', b); });
    el.querySelectorAll('[data-miss]').forEach(b => b.onclick = ev => { ev.stopPropagation(); upd(b.dataset.miss, 'missed', b); });
    el.querySelectorAll('[data-bkg]').forEach(b => b.onclick = ev => { if (ev.target.closest('[data-done],[data-miss]')) return; go(`/booking/${encodeURIComponent(b.dataset.bkg)}${id ? '?a=' + encodeURIComponent(id) : ''}`); });
  } };
});
// Bo'sh vaqtim — CRM'dagi "Yordamchi mashg'ulotlari" bilan bir xil API (GET/PUT /api/assistant-sessions/availability)
route('/slots', async ({ q }) => {
  const { cfg, id } = await asstScope(q);
  const step = cfg.sessionMinutes || 30, ahead = cfg.bookAheadDays || 14;
  const r = cfg.error ? { error: cfg.error } : id ? await api('/api/assistant-sessions/availability?' + new URLSearchParams({ assistantId: id })).catch(e => ({ error: e.message })) : { windows: [] };
  let wins = (r.windows || []).map(w => ({ weekday: Number(w.weekday), start: String(w.start).slice(0, 5), end: String(w.end).slice(0, 5) }));
  const toM = t => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };
  const cnt = w => Math.max(0, Math.floor((toM(w.end) - toM(w.start)) / step));
  const dayRow = (d, last) => { const ws = wins.filter(w => w.weekday === d); const n = ws.reduce((a, w) => a + cnt(w), 0);
    return `<div style="display:flex;align-items:center;gap:10px;padding:9px 0;${last ? '' : 'border-bottom:1px solid rgba(22,35,59,.07)'}"><span style="width:34px;font-size:14px;font-weight:800">${WD[d]}</span><div style="flex:1;display:flex;gap:6px;flex-wrap:wrap">${ws.length ? ws.map(w => `<button type="button" data-day="${d}" style="height:32px;padding:0 12px;border-radius:11px;background:${T.brand};color:${C.brand};font-size:13px;font-weight:700;display:inline-flex;align-items:center">${w.start}–${w.end}</button>`).join('') : `<span style="font-size:13px;color:${C.muted};line-height:32px">Dam olish</span>`}</div>${ws.length ? `<span style="font-size:12.5px;color:${C.muted};white-space:nowrap">${n} ta</span>` : ''}<button type="button" data-day="${d}" aria-label="${WD[d]} vaqtini qo'shish" style="width:32px;height:32px;border-radius:10px;background:rgba(22,35,59,.06);color:${C.navy};display:flex;align-items:center;justify-content:center">${svg('plus', 16)}</button></div>`; };
  const total = () => wins.reduce((a, w) => a + cnt(w), 0);
  const days = () => [1, 2, 3, 4, 5, 6].concat(wins.some(w => w.weekday === 7) ? [7] : []);
  const body = () => `${card(`<div style="display:flex;align-items:center;gap:12px;padding:10px 0"><img src="${IMG('calendar')}" alt="" style="width:48px;height:48px;object-fit:contain"><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Har vaqt ${step} daqiqaga bo'linadi</div><div style="font-size:12.5px;color:${C.muted};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Bitta mashg'ulot — 1 o'quvchi · ${ahead} kun oldinga ochiladi</div></div></div>`, '', 'border-radius:22px;padding:10px')}
    ${card(`${days().map((d, i, arr) => dayRow(d, false && i === arr.length - 1)).join('')}<div style="display:flex;justify-content:space-between;align-items:center;padding:12px 0 2px"><span style="font-size:14px;font-weight:700">Haftada</span><span style="font-size:14px;font-weight:800;color:${C.brand}">${total()} ta mashg'ulot</span></div>`, '', 'border-radius:24px;padding:14px;gap:0')}
    ${btn('Saqlash', 'check', 'p', 'data-save')}`;
  const html = `${tophead("Bo'sh vaqtlarim", 'Haftalik jadval', iconbtn('cal', "Sana bo'yicha", '#/bookings'))}${cfg.error ? '' : asstPick(cfg, id, 'Yordamchini tanlang')}
    ${r.error ? empty(r.error) : !id ? empty("Yordamchi ustozni tanlang", 'calendar') : `<div data-sl style="display:flex;flex-direction:column;gap:12px">${body()}</div>`}`;
  return { html, mount(el) {
    wireAsstPick(el, cfg, id, a => go('/slots?a=' + encodeURIComponent(a), true), false);
    const host = el.querySelector('[data-sl]'); if (!host) return;
    const paint = () => { host.innerHTML = body(); wire(); };
    const edit = d => { const ws = wins.filter(w => w.weekday === d);
      const rowH = (w, i) => `<div style="display:flex;align-items:flex-end;gap:8px" data-w="${i}">${field('Boshlanish', `type="time" step="${step * 60}" data-s value="${esc(w.start)}"`)}${field('Tugash', `type="time" step="${step * 60}" data-e value="${esc(w.end)}"`)}<button type="button" class="ib g" style="width:44px;height:50px;color:${C.bad};flex:none" data-rm aria-label="O'chirish">${svg('x', 16)}</button></div>`;
      sheet(`<h3>${WDF[d]}</h3><div data-ws style="display:flex;flex-direction:column;gap:8px">${ws.map(rowH).join('')}</div>${btn("+ Vaqt qo'shish", '', 's', 'data-add')}<div class="grid2">${btn('Dam olish', '', 's', 'data-off')}${btn('Tayyor', 'check', 'p', 'data-ok')}</div>`, { onMount: (s2, close) => {
        const box = s2.querySelector('[data-ws]');
        const bindRm = () => box.querySelectorAll('[data-rm]').forEach(x => x.onclick = () => x.closest('[data-w]').remove());
        bindRm();
        s2.querySelector('[data-add]').onclick = () => { const last = [...box.querySelectorAll('[data-e]')].pop()?.value; const st = last || '14:00'; const en = (() => { const m = toM(st) + 120; return `${String(Math.min(23, Math.floor(m / 60))).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; })(); box.insertAdjacentHTML('beforeend', rowH({ start: st, end: en }, box.children.length)); bindRm(); };
        s2.querySelector('[data-off]').onclick = () => { wins = wins.filter(w => w.weekday !== d); close(); paint(); };
        s2.querySelector('[data-ok]').onclick = () => { const next = [...box.querySelectorAll('[data-w]')].map(x => ({ weekday: d, start: x.querySelector('[data-s]').value, end: x.querySelector('[data-e]').value })).filter(w => w.start && w.end);
          if (next.some(w => toM(w.end) - toM(w.start) < step)) return toast(`Har oyna kamida ${step} daqiqa bo'lsin`, true);
          wins = wins.filter(w => w.weekday !== d).concat(next).sort((a, b) => a.weekday - b.weekday || toM(a.start) - toM(b.start)); close(); paint(); };
      } }); };
    const wire = () => { host.querySelectorAll('[data-day]').forEach(b => b.onclick = () => edit(Number(b.dataset.day)));
      host.querySelector('[data-save]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
        try { const res = await api('/api/assistant-sessions/availability', { method: 'PUT', body: { windows: wins, ...(cfg.canManage ? { assistantId: id } : {}) } }); wins = (res.windows || wins).map(w => ({ weekday: Number(w.weekday), start: String(w.start).slice(0, 5), end: String(w.end).slice(0, 5) })); toast('Saqlandi'); paint(); }
        catch (e) { toast(e.message, true); b.disabled = false; } }; };
    wire();
  } };
});
export { gcard, endTime, todayWd, WDF };
