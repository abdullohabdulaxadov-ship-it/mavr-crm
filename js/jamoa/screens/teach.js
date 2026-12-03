// Akademik: guruhlar, guruh kartasi, davomat, baholar, imtihonlar, materiallar, dars jadvali, yordamchi ustoz
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, phoneMask, iso, cached, dropCache, monthKey, monthName, todayStr } from '../core.js';
import { tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, STU_G, IMG } from '../ui.js';
import { balPill } from './students.js';

const WD = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
const WDF = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];
export const daysLabel = g => g.days === 'toq' ? 'Du-Chor-Ju' : g.days === 'juft' ? 'Se-Pay-Sha' : g.days === 'daily' ? 'Har kuni' : (g.weekdays || []).map(d => WD[d]).join('-');
export const staffName = id => { const S = store.state; return (S.hrEmployees || []).find(e => e.id === id)?.name || (S.teachers || []).find(t => t.id === id)?.name || ''; };
const todayWd = () => { const w = new Date().getDay(); return w === 0 ? 7 : w; };
const endTime = (t, d) => { if (!t) return ''; const m = Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) + (d || 90); return `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
export async function groupsList(force = false) { if (force) dropCache('groups'); return cached('groups', () => api('/api/groups'), 45000); }
const ATT = [['present', 'Bor edi', 'p'], ['late', 'Kechikdi', 'l'], ['excused', 'Sababli', 'e'], ['absent', "Yo'q", 'a']];

// ── Guruhlar ────────────────────────────────────────────────────────────────
route('/groups', async ({ q }) => {
  const d = await groupsList();
  const st = q.st || 'active';
  const all = d.groups || [];
  const F = await import('./groupflow.js');
  const list = F.applyGroupFilter(all.filter(g => st === 'all' || g.status === st).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || '')));
  const fOn = Object.entries(F.groupFilter()).some(([k, v]) => k !== 'pinTop' && v);
  const canAdd = ['admin', 'rop'].includes(store.cab);
  const html = `${tophead('Guruhlar', `${all.filter(g => g.status === 'active').length} ta faol guruh`, `${iconbtn('filter', 'Filtrlar', '', fOn, 'data-flt')}${canAdd ? iconbtn('plus', 'Yangi guruh', '#/groups/new') : ''}`)}
    ${chips([['active', 'Faol', all.filter(g => g.status === 'active').length], ['upcoming', 'Ochilishi kutilmoqda', all.filter(g => g.status === 'upcoming').length], ['finished', 'Tugatilgan', all.filter(g => g.status === 'finished').length], ['all', 'Hammasi', all.length]], st, 'st')}
    ${list.length ? list.map(gcard).join('') : empty("Guruh yo'q", 'calendar')}`;
  return { html, mount(el) { el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => go('/groups?st=' + b.dataset.st, true)); el.querySelector('[data-flt]').onclick = () => F.groupFilterSheet(); } };
});
function gcard(g) {
  const n = g.counts?.active ?? g.counts?.active ?? 0;
  const cap = g.capacity || (store.extra.groups?.v?.settings?.rooms || []).find(r => r.id === g.roomId)?.capacity || 0;
  return `<a class="card g" href="#/group/${encodeURIComponent(g.id)}" style="gap:8px;color:var(--navy)">
    <div style="display:flex;align-items:center;gap:10px">${tile('users', C.vio, T.vio, 40)}<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:15.5px">${esc(g.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(daysLabel(g))} · ${esc(g.timeStart || '—')} · ${esc(staffName(g.teacherId) || g.teacherName || "O'qituvchi")}</div></div>${chev()}</div>
    ${cap ? `<div style="display:flex;align-items:center;gap:10px;font-size:12.5px;color:${C.muted}"><div style="flex:1">${bar(n / cap * 100, n >= cap ? C.bad : C.brand, 6)}</div><span>${n}/${cap}</span></div>` : `<div style="font-size:12.5px;color:${C.muted}">${n} o'quvchi</div>`}</a>`;
}

// ── Guruh kartasi ───────────────────────────────────────────────────────────
route('/group/:id', async ({ id, q }) => {
  const tab = q.t || 'stu';
  const d = await api(`/api/groups/${encodeURIComponent(id)}`);
  const g = d.group; const mem = (d.members || []).filter(m => m.status !== 'archived');
  const manage = ['admin', 'rop'].includes(store.cab); const mark = manage || ['teacher', 'asst'].includes(store.cab);
  let body = '';
  if (tab === 'stu') {
    body = card(mem.map(m => row(avatar(m.name, 40, { bg: STU_G }), m.name, [phoneMask(m.phone), m.status === 'frozen' ? 'Muzlatilgan' : '', m.missed30 >= (d.risk?.threshold || 3) ? `${m.missed30} ta qoldirgan` : ''].filter(Boolean).join(' · '), balPill({ amount: m.balance }), '', `data-mem="${esc(m.id)}"`)).join('') || empty("Guruhda o'quvchi yo'q"), 'tight');
  } else if (tab === 'att') {
    return attendanceScreen(id, q, d);
  } else if (tab === 'grades') {
    const gr = await api(`/api/groups/${encodeURIComponent(id)}/grades?month=${monthKey()}`).catch(() => ({}));
    const marks = gr.grades || gr.marks || [];
    body = card(sect(`Baholar · ${monthName()}`) + mem.map(m => { const my = marks.filter(x => x.studentId === m.studentId); const avg = my.length ? (my.reduce((a, x) => a + Number(x.score || x.grade || 0), 0) / my.length).toFixed(1) : '—';
      return row(avatar(m.name, 36, { bg: STU_G }), m.name, `${my.length} ta baho · bosib baho qo'ying`, `<b style="font-size:16px;color:${C.brand}">${avg}</b>`, '', `data-gr="${esc(m.studentId)}"`); }).join(''), 'tight');
  } else if (tab === 'exams') {
    const ex = await api(`/api/groups/${encodeURIComponent(id)}/exams`).catch(() => ({}));
    const list = ex.exams || [];
    store.extra.gexams = list;
    body = card(sect('Imtihonlar', mark ? "Qo'shish" : '', '', 'data-exadd') + (list.map(e => row(tile('file', C.vio, T.vio, 34), e.title || e.name || 'Imtihon', dateLabel(e.date), pill(`${Object.keys(e.results || {}).length}/${mem.length}`), '', mark ? `data-ex="${esc(e.id)}"` : '')).join('') || `<div style="font-size:13px;color:${C.muted}">Imtihon yo'q</div>`), 'tight');
  } else if (tab === 'mat') {
    const mt = await api(`/api/groups/${encodeURIComponent(id)}/materials`).catch(() => ({}));
    const list = mt.materials || [];
    body = card(sect('Materiallar', mark ? "Qo'shish" : '', '', 'data-matadd') + (list.map(m => row(tile('book', C.brand, T.brand, 34), m.title || m.name || 'Material', dateLabel(m.createdAt), chev(), m.url || '')).join('') || `<div style="font-size:13px;color:${C.muted}">Material yo'q</div>`), 'tight');
  } else if (tab === 'hist') {
    body = card(sect('Tarix') + ((d.events || []).slice(0, 60).map(e => row(tile('clock', C.muted, T.grey, 32), e.text || e.kind, [dateLabel(e.createdAt), e.actor].filter(Boolean).join(' · '))).join('') || `<div style="font-size:13px;color:${C.muted}">Bo'sh</div>`), 'tight');
  }
  const pinned = (g.pinnedBy || []).includes(store.user?.id);
  const html = `${backhead(g.name, `${iconbtn('flag', pinned ? 'Mahkamlangan' : 'Mahkamlash', '', pinned, 'data-pin')}${manage ? iconbtn('sms', 'Xabar yuborish', '', false, 'data-sms') + iconbtn('note', 'Tahrirlash', `#/group/${encodeURIComponent(id)}/edit`) + iconbtn('plus', "Talaba qo'shish", '', false, 'data-add') : ''}`)}
    ${card(`<div style="display:flex;gap:8px;flex-wrap:wrap">${pill(g.status === 'active' ? 'Faol' : g.status === 'upcoming' ? 'Kutilmoqda' : 'Tugatilgan', g.status === 'active' ? C.ok : C.warn, g.status === 'active' ? T.ok : T.warn)}${pill(`${mem.length} o'quvchi`, C.vio, T.vio)}</div>
      ${kv("O'qituvchi", staffName(g.teacherId) || '—')}${g.secondTeacherId ? kv('Yordamchi', staffName(g.secondTeacherId)) : ''}${kv('Kunlar', daysLabel(g))}${kv('Vaqt', g.timeStart ? `${g.timeStart}–${endTime(g.timeStart, g.duration)}` : '—')}${kv('Davr', `${g.startDate || '—'} → ${g.endDate || '—'}`)}`, '', 'gap:8px')}
    ${chips([['stu', "O'quvchilar"], ['att', 'Davomat'], ['grades', 'Baholar'], ['exams', 'Imtihonlar'], ['mat', 'Materiallar'], ['hist', 'Tarix']], tab, 't')}
    ${body}`;
  return { nobar: true, html, async mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go(`/group/${encodeURIComponent(id)}?t=${b.dataset.t}`, true));
    const F = await import('./groupflow.js');
    el.querySelectorAll('[data-mem]').forEach(b => b.onclick = () => F.memberActions(g, mem.find(m => m.id === b.dataset.mem)));
    el.querySelectorAll('[data-gr]').forEach(b => b.onclick = () => mark && F.gradeSheet(g, mem.find(m => m.studentId === b.dataset.gr)));
    el.querySelector('[data-exadd]') && (el.querySelector('[data-exadd]').onclick = () => F.examAdd(g));
    el.querySelectorAll('[data-ex]').forEach(b => b.onclick = () => F.examResults(g, (store.extra.gexams || []).find(e => e.id === b.dataset.ex), mem.filter(m => m.status === 'active')));
    el.querySelector('[data-matadd]') && (el.querySelector('[data-matadd]').onclick = () => F.materialAdd(g));
    el.querySelector('[data-sms]') && (el.querySelector('[data-sms]').onclick = () => F.groupSms(g, d));
    el.querySelector('[data-add]') && (el.querySelector('[data-add]').onclick = () => F.addMember(g, d));
    el.querySelector('[data-pin]').onclick = async () => { try { await api(`/api/groups/${encodeURIComponent(id)}/pin`, { method: 'POST', body: {} }); dropCache('groups'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } };
  } };
});

// ── Davomat (bitta guruh, bitta dars kuni) ─────────────────────────────────
async function attendanceScreen(id, q, d) {
  const g = d.group; const mk = (q.date || d.today || iso()).slice(0, 7);
  const a = await api(`/api/groups/${encodeURIComponent(id)}/attendance?month=${mk}`);
  const past = (a.lessons || []).filter(x => x <= a.today);
  const date = q.date || past[past.length - 1] || a.today;
  const mem = (d.members || []).filter(m => m.status !== 'archived' && (!m.startDate || m.startDate <= date) && (!m.endDate || m.endDate >= date));
  const marks = Object.fromEntries((a.marks || []).filter(m => m.date === date).map(m => [m.studentId, m.status]));
  const can = ['admin', 'rop', 'teacher', 'asst'].includes(store.cab);
  const done = mem.filter(m => marks[m.studentId]).length;
  const html = `${backhead('Davomat')}
    <div class="top"><div class="t"><div class="sub">${esc(g.name)} · ${esc(g.timeStart || '')}</div><h1 class="h" style="font-size:22px">${esc(dateLabel(date))}</h1></div>${pill(`${done}/${mem.length}`, done === mem.length && mem.length ? C.ok : C.warn, done === mem.length && mem.length ? T.ok : T.warn)}</div>
    ${chips(past.slice(-8).reverse().map(x => [x, dateLabel(x)]), date, 'dt')}
    ${can && mem.length ? btn('Hammasi bor edi', 'check', 's', 'data-all') : ''}
    ${card(mem.map(m => `<div style="padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);display:flex;flex-direction:column;gap:8px"><div style="display:flex;align-items:center;gap:10px">${avatar(m.name, 36, { bg: STU_G })}<div style="flex:1;font-weight:600;font-size:14.5px">${esc(m.name)}</div>${m.status === 'frozen' ? pill('Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)') : ''}</div>
      <div class="att" data-s="${esc(m.studentId)}">${ATT.map(([v, l, c]) => `<button type="button" class="${c} ${marks[m.studentId] === v ? 'on' : ''}" data-v="${v}" ${!can || m.status === 'frozen' ? 'disabled' : ''}>${l}</button>`).join('')}</div></div>`).join('') || empty("Bu kunda o'quvchi yo'q"), '', 'padding:6px 14px;gap:0')}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-dt]').forEach(b => b.onclick = () => go(`/group/${encodeURIComponent(id)}?t=att&date=${b.dataset.dt}`, true));
    el.querySelectorAll('.att button').forEach(b => b.onclick = async () => {
      const sid = b.parentElement.dataset.s; const was = b.classList.contains('on'); const status = was ? '' : b.dataset.v;
      b.parentElement.querySelectorAll('button').forEach(x => x.classList.remove('on')); if (!was) b.classList.add('on');
      try { await api(`/api/groups/${encodeURIComponent(id)}/attendance`, { method: 'PUT', body: { studentId: sid, date, status } }); }
      catch (e) { toast(e.message, true); b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x.dataset.v === marks[sid])); }
    });
    el.querySelector('[data-all]') && (el.querySelector('[data-all]').onclick = async () => {
      try { await api(`/api/groups/${encodeURIComponent(id)}/attendance/all-present`, { method: 'POST', body: { date } }); toast('Hammasi belgilandi ✓'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
    });
  } };
}

// Davomat tabi — ustoz uchun: bugungi darslar ro'yxati
route('/attendance', async () => {
  const d = await groupsList();
  const wd = todayWd();
  const mine = (d.groups || []).filter(g => g.status === 'active');
  const today = mine.filter(g => (g.weekdays || []).includes(wd)).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const html = `${tophead('Davomat', todayStr())}
    ${today.length ? card(sect('Bugungi darslar') + today.map(g => row(tile('check', C.ok, T.ok, 38), g.name, `${g.timeStart || ''}–${endTime(g.timeStart, g.duration)} · ${g.counts?.active ?? ''} o'quvchi`, chev(), `#/group/${encodeURIComponent(g.id)}?t=att`)).join(''), 'tight') : empty("Bugun dars yo'q", 'calendar')}
    ${card(sect('Boshqa guruhlar') + mine.filter(g => !today.includes(g)).map(g => row(tile('users', C.vio, T.vio, 36), g.name, `${daysLabel(g)} · ${g.timeStart || ''}`, chev(), `#/group/${encodeURIComponent(g.id)}?t=att`)).join(''), 'tight')}`;
  return { html };
});

// ── Dars jadvali (hafta) ────────────────────────────────────────────────────
route('/timetable', async ({ q }) => {
  const d = await groupsList();
  const wd = Number(q.d || todayWd());
  const list = (d.groups || []).filter(g => g.status === 'active' && (g.weekdays || []).includes(wd)).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const rooms = d.settings?.rooms || [];
  const html = `${tophead('Dars jadvali', WDF[wd], iconbtn('cal', 'Oylik jadval', '#/timetable/month'))}
    ${chips([1, 2, 3, 4, 5, 6, 7].map(n => [String(n), WD[n]]), String(wd), 'd')}
    ${list.length ? list.map(g => `<div class="card g" style="flex-direction:row;align-items:center;gap:12px;padding:12px 14px"><div style="width:54px;text-align:center"><div style="font-weight:800;font-size:16px">${esc(g.timeStart || '')}</div><div style="font-size:11.5px;color:${C.muted}">${esc(endTime(g.timeStart, g.duration))}</div></div><div style="width:3px;align-self:stretch;border-radius:2px;background:${C.brand}"></div><a href="#/group/${encodeURIComponent(g.id)}" style="flex:1;min-width:0;color:var(--navy)"><div style="font-weight:700">${esc(g.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(staffName(g.teacherId))}${g.roomId ? ' · ' + esc(rooms.find(r => r.id === g.roomId)?.name || '') : ''}</div></a></div>`).join('') : empty("Bu kunda dars yo'q", 'calendar')}`;
  return { html, mount(el) { el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => go('/timetable?d=' + b.dataset.d, true)); } };
});

// ── Yordamchi ustoz: mashg'ulotlar va bo'sh vaqt ───────────────────────────
route('/bookings', async () => {
  const r = await api('/api/assistant-sessions/bookings').catch(e => ({ error: e.message }));
  const list = r.bookings || r.items || [];
  const up = list.filter(b => !['cancelled', 'done', 'completed'].includes(b.status)).sort((a, b) => String(a.date + a.time).localeCompare(String(b.date + b.time)));
  const html = `${tophead("Mashg'ulotlar", 'Yozilgan o\'quvchilar')}
    ${r.error ? empty(r.error) : up.length ? card(up.map((b, i) => row(avatar(b.studentName, 40, { bg: STU_G }), b.studentName || "O'quvchi", `${dateLabel(b.date)} · ${b.time || b.slot || ''}${b.topic ? ' · ' + b.topic : ''}`, `<div style="display:flex;gap:6px"><button class="ib g" style="width:36px;height:36px;color:${C.ok}" data-done="${esc(b.id)}" aria-label="O'tkazildi">${svg('check', 16)}</button><button class="ib g" style="width:36px;height:36px;color:${C.bad}" data-cancel="${esc(b.id)}" aria-label="Bekor">${svg('x', 16)}</button></div>`, '', `data-bkg="${i}"`)).join(''), 'tight') : empty("Hozircha yozilgan mashg'ulot yo'q", 'calendar')}`;
  return { html, mount(el) {
    const upd = async (id, status) => { try { await api(`/api/assistant-sessions/bookings/${encodeURIComponent(id)}`, { method: 'PATCH', body: { status } }); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); } };
    el.querySelectorAll('[data-done]').forEach(b => b.onclick = () => upd(b.dataset.done, 'done'));
    el.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => upd(b.dataset.cancel, 'cancelled'));
    el.querySelectorAll('[data-bkg]').forEach(b => b.onclick = async ev => { if (ev.target.closest('[data-done],[data-cancel]')) return; (await import('./extraflow.js')).asstSession(up[Number(b.dataset.bkg)]); });
  } };
});
route('/slots', async () => {
  const r = await api('/api/assistant-sessions/availability').catch(e => ({ error: e.message }));
  const av = r.availability || r.slots || r.weekly || {};
  const days = [1, 2, 3, 4, 5, 6, 7];
  const get = d => (Array.isArray(av) ? av.filter(x => Number(x.weekday ?? x.day) === d) : (av[d] || av[String(d)] || []));
  const html = `${tophead("Bo'sh vaqtim", "O'quvchilar shu vaqtlarga yoziladi")}
    ${r.error ? empty(r.error) : days.map(d => { const s = get(d); return card(`<div class="sect"><h2>${WDF[d]}</h2>${pill(s.length ? `${s.length} ta oraliq` : "Bo'sh emas", s.length ? C.ok : C.muted, s.length ? T.ok : T.grey)}</div>${s.length ? `<div style="display:flex;flex-wrap:wrap;gap:6px">${s.map(x => `<span class="chip on" style="height:30px;display:inline-flex;align-items:center">${esc(x.from || x.start || x)}${x.to || x.end ? '–' + esc(x.to || x.end) : ''}</span>`).join('')}</div>` : ''}`, '', 'gap:8px'); }).join('')}
    <div style="font-size:12.5px;color:${C.muted};text-align:center">Vaqtlarni o'zgartirish — CRM'dagi Yordamchi ustoz bo'limida</div>`;
  return { html };
});
export { gcard, endTime, todayWd, WDF };
