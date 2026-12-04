// Guruh amallari: J-GroupActions, GroupPayment, GroupFreeze, GroupDiscount, GroupContact, GroupParents, GroupTasks,
// GroupComment, GroupTransfer, GroupRemove, GroupAddMember, GroupEdit, GroupSms, GroupExam, GroupGrade, GroupMaterial,
// GroupFilter, GroupImport — hammasi CRM'ning /api/groups API'si bilan
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, phoneMask, iso, dropCache, debounce, monthKey } from '../core.js';
import { backhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, STU_G } from '../ui.js';
import { daysLabel, staffName, groupsList } from './teach.js';

const G = id => `/api/groups/${encodeURIComponent(id)}`;
const M = (id, mid) => `${G(id)}/members/${encodeURIComponent(mid)}`;
const refresh = () => { dropCache('groups'); dispatchEvent(new HashChangeEvent('hashchange')); };
const foot = (ok = 'Saqlash', danger = false) => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, danger ? 'x' : 'check', danger ? 'd' : 'p', 'data-ok')}</div>`;
const can = () => ['admin', 'rop'].includes(store.cab);
const ghead = (g, title, sub = '') => `<div style="display:flex;align-items:center;gap:10px">${tile('users', C.vio, T.vio, 40)}<div style="flex:1;min-width:0"><div style="font-weight:700">${esc(g.name)} ${g.telegramLink ? `<a href="${esc(g.telegramLink)}" target="_blank" rel="noopener" aria-label="Telegram guruh">✈️</a>` : ''}</div><div style="font-size:12px;color:${C.muted}">${esc(daysLabel(g))} · ${esc(g.timeStart || '')} · ${esc(staffName(g.teacherId) || '')}</div></div></div><h3 style="margin-top:6px">${esc(title)}</h3>${sub ? `<div style="font-size:13px;color:${C.muted}">${sub}</div>` : ''}`;
const REMOVE_REASONS = ["O'qishni tashladi", "Boshqa o'quv markaziga o'tdi", 'Narx qimmatlik qildi', "Vaqt to'g'ri kelmadi", 'Uzoqlik qildi', "O'qishni tugatdi", 'Boshqa'];
const PAY_METHODS = [['cash', 'Naqd'], ['card', 'Karta'], ['payme', 'Payme'], ['click', 'Click'], ['bank', "Bank o'tkazmasi"]];
const MAT_KINDS = [['homework', 'Uy vazifasi'], ['video', 'Video'], ['pdf', 'PDF'], ['link', 'Havola']];

function open(html, fn) {
  sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } });
}
async function run(e, fn, ok, close) {
  const b = e.currentTarget; b.disabled = true;
  try { await fn(); close?.(); toast(ok); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; }
}

// ── J-GroupActions: talaba amallari menyusi ────────────────────────────────
export function memberActions(g, m) {
  const items = [
    ['users', "O'quvchi profili", 'prof', C.brand, T.brand],
    ['wallet', "To'lov va balans", 'pay', C.ok, T.ok],
    ...(can() ? [[m.status === 'frozen' ? 'sun' : 'moon', m.status === 'frozen' ? 'Muzlatishdan chiqarish' : 'Muzlatish', 'frz', '#0E7490', 'rgba(14,116,144,.12)'],
      ['coin', 'Chegirmali narx', 'disc', C.warn, T.warn],
      ['phone', 'Ota-ona telefoni', 'cont', C.brand, T.brand]] : []),
    ...(['admin'].includes(store.cab) ? [['send', 'Ota-ona Telegram ulanishi', 'par', C.brand, T.brand]] : []),
    ['bell', 'Eslatmalar', 'task', C.vio, T.vio],
    ['note', 'Izoh', 'cmt', C.muted, T.grey],
    ...(can() ? [['right', "Boshqa guruhga o'tkazish", 'trn', C.brand, T.brand], ['x', "Guruhdan olib tashlash", 'rm', C.bad, T.bad]] : [])
  ];
  const bal = Number(m.balance || 0);
  sheet(`<div style="display:flex;align-items:center;gap:12px">${avatar(m.name, 48, { bg: STU_G, src: m.avatarUrl || '' })}<div style="flex:1"><div style="font-weight:700;font-size:16px">${esc(m.name)}</div><div style="font-size:12.5px;color:${bal < 0 ? C.bad : C.muted}">${esc(g.name)} · balans ${bal < 0 ? '−' : ''}${fmt(Math.abs(bal))}</div></div>${m.status === 'frozen' ? pill('Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)') : ''}</div>
    ${card(items.map(([ic, t, a, c, b]) => row(tile(ic, c, b, 36), t, '', chev(), '', `data-a="${a}"`)).join(''), 'tight')}`, {
    onMount: (s, close) => s.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      close();
      const a = b.dataset.a;
      if (a === 'prof') return go(`/student/${encodeURIComponent(m.studentId)}`);
      if (a === 'pay') return go(`/group/${encodeURIComponent(g.id)}/m/${encodeURIComponent(m.id)}`);
      ({ frz: m.status === 'frozen' ? unfreeze : freeze, disc: discount, cont: contact, par: parents, task: tasks, cmt: comment, trn: transfer, rm: remove })[a](g, m);
    })
  });
}

// ── J-GroupPayment: to'lov va balans ───────────────────────────────────────
const KIND = { charge: 'Hisob', debit: 'Hisob', payment: "To'lov", credit: 'Kredit', refund: 'Qaytarish', adjust: "Boshlang'ich balans" };
route('/group/:id/m/:mid', async ({ id, mid }) => {
  const [d, L] = await Promise.all([api(G(id)), api(`${M(id, mid)}/ledger`)]);
  const g = d.group, m = L.member || (d.members || []).find(x => x.id === mid) || {};
  const sum = L.summary || {}; const bal = Number(sum.balance ?? ((sum.paid || 0) - (sum.charged || 0)));
  const ent = (L.entries || []).slice().sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));
  const mname = (d.members || []).find(x => x.id === mid)?.name || m.name || "O'quvchi";
  const credit = e => ['payment', 'credit'].includes(e.kind) || (e.kind === 'adjust' && e.amount > 0);
  return { nobar: true, html: `${backhead(mname)}
    ${card(`<div style="font-size:12.5px;color:${C.muted}">${esc(g.name)}</div><div style="font-size:32px;font-weight:800;font-family:'Space Grotesk';color:${bal < 0 ? C.bad : C.ok}">${bal < 0 ? '−' : ''}${fmt(Math.abs(bal))}</div><div style="font-size:12.5px;color:${C.muted};margin-top:-6px">Balans${sum.dueDate ? ' · muddat ' + dateLabel(sum.dueDate) : ''}</div>
      <div class="grid2"><div><b>${fmt(L.price?.course || 0)}</b><div style="font-size:12px;color:${C.muted}">Oylik narx</div></div><div><b>${fmt(L.price?.effective ?? L.price?.course ?? 0)}</b><div style="font-size:12px;color:${C.muted}">Hisobga olingan (sof)</div></div></div>`, '', 'gap:8px')}
    ${card(sect("To'lovlar va hisoblar tarixi") + (ent.map(e => `<div style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);${e.voided ? 'opacity:.45;text-decoration:line-through' : ''}"><div style="flex:1"><div style="font-weight:600">${esc(KIND[e.kind] || e.kind)}${e.method ? ' · ' + esc(PAY_METHODS.find(x => x[0] === e.method)?.[1] || e.method) : ''}</div><div style="font-size:12px;color:${C.muted}">${dateLabel(e.date)}${e.note ? ' · ' + esc(e.note) : ''}</div></div><b style="color:${credit(e) ? C.ok : C.bad}">${credit(e) ? '+' : '−'}${fmt(Math.abs(e.amount))}</b></div>`).join('') || `<div style="font-size:13px;color:${C.muted}">Hali yozuv yo'q</div>`), 'tight')}
    ${can() || store.cab === 'rec' ? btn("To'lov qo'shish", 'plus', 'p', 'data-pay') : ''}`,
    mount(el) {
      el.querySelector('[data-pay]') && (el.querySelector('[data-pay]').onclick = () => open(`${ghead(g, "To'lov qo'shish", esc(mname))}${field("Summa (so'm)", 'id="am" type="number" inputmode="numeric"', bal < 0 ? Math.abs(bal) : '')}
        ${select("To'lov turi", PAY_METHODS, 'cash', 'id="mt"')}${field('Sana', `id="dt" type="date" value="${iso()}"`)}${field('Izoh (ixtiyoriy)', 'id="nt"')}<div data-ts hidden>${field('2+6 loyihasida qaysi sanadan faollashdi? *', `id="tsd" type="date" max="${iso()}"`)}</div>${foot()}`, (s, close) => {
        s.querySelector('[data-ok]').onclick = e => { const amount = Number(s.querySelector('#am').value); if (!(amount > 0)) return toast('Summani kiriting', true);
          const tsd = s.querySelector('#tsd').value; const tsBox = s.querySelector('[data-ts]');
          if (!tsBox.hidden && !tsd) return toast('2+6 faollashish sanasini kiriting', true);
          run(e, () => api(`${M(id, mid)}/payments`, { method: 'POST', body: { amount, method: s.querySelector('#mt').value, date: s.querySelector('#dt').value, note: s.querySelector('#nt').value.trim(), ...(tsd ? { twoSixActivatedAt: tsd } : {}) } })
            .catch(err => { if (/2\+6/.test(err.message)) tsBox.hidden = false; throw err; }), "To'lov saqlandi", close); };
      }));
    } };
});

// ── J-GroupFreeze ──────────────────────────────────────────────────────────
function freeze(g, m) {
  open(`${ghead(g, 'Muzlatish', esc(m.name))}<div style="font-size:13px;color:${C.muted};line-height:1.45">Muzlatilgan davrda o'quvchi darsga kelmaydi va to'lov hisoblanmaydi.</div>
    <div class="grid2">${field('Qaysi sanadan', `id="f" type="date" value="${iso()}"`)}${field('Qaysi sanagacha (ixtiyoriy)', 'id="u" type="date"')}</div>${area('Sababi', 'id="r" rows="2"')}${foot('Muzlatish')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const reason = s.querySelector('#r').value.trim(); if (!reason) return toast('Sababini yozing', true);
      run(e, () => api(`${M(g.id, m.id)}/freeze`, { method: 'POST', body: { from: s.querySelector('#f').value, until: s.querySelector('#u').value || null, reason } }), 'Muzlatildi', close); };
  });
}
function unfreeze(g, m) {
  open(`${ghead(g, 'Muzlatishdan chiqarish', esc(m.name))}<div style="font-size:13px;color:${C.muted}">O'quvchi bugundan yana faol bo'ladi va oylik hisob davom etadi.</div>${foot('Chiqarish')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/unfreeze`, { method: 'POST', body: {} }), 'Faollashtirildi', close);
  });
}

// ── J-GroupDiscount ────────────────────────────────────────────────────────
async function discount(g, m) {
  const L = await api(`${M(g.id, m.id)}/ledger`).catch(() => ({}));
  const cur = L.price?.discount;
  open(`${ghead(g, 'Chegirmali narx', `${esc(m.name)} · asosiy narx ${fmt(L.price?.course || 0)}`)}${field("Oylik narx (so'm)", 'id="p" type="number" inputmode="numeric"', cur?.price || '')}${field('Sababi', 'id="r"', cur?.reason || '')}
    <div class="grid2">${field('Qaysi sanadan', `id="f" type="date" value="${esc(cur?.from || iso())}"`)}${field('Qaysi sanagacha (ixtiyoriy)', `id="u" type="date" value="${esc(cur?.until || '')}"`)}</div>
    ${cur?.id ? btn("Chegirmani bekor qilish", 'x', 's', 'data-del') : ''}${foot()}`, (s, close) => {
    s.querySelector('[data-del]') && (s.querySelector('[data-del]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/discounts/${encodeURIComponent(cur.id)}`, { method: 'DELETE' }), 'Chegirma olib tashlandi', close));
    s.querySelector('[data-ok]').onclick = e => { const price = Number(s.querySelector('#p').value); if (!(price >= 0) || s.querySelector('#p').value === '') return toast('Narxni kiriting', true); const reason = s.querySelector('#r').value.trim(); if (!reason) return toast('Sababini yozing', true);
      run(e, () => api(`${M(g.id, m.id)}/discounts`, { method: 'POST', body: { price, reason, from: s.querySelector('#f').value, until: s.querySelector('#u').value || null } }), 'Chegirma saqlandi', close); };
  });
}

// ── J-GroupContact ─────────────────────────────────────────────────────────
function contact(g, m) {
  open(`${ghead(g, 'Ota-ona telefoni', esc(m.name))}${field('Ota-ona ismi', 'id="n"', m.parentName || m.data?.parentName || '')}${field('Ota-ona telefoni', 'id="p" inputmode="tel" placeholder="+998"', m.parentPhone || '')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/contact`, { method: 'PATCH', body: { parentName: s.querySelector('#n').value.trim(), parentPhone: s.querySelector('#p').value.trim() } }), 'Saqlandi', close);
  });
}

// ── J-GroupParents: ota-ona @mavriy_bot ulanishi ───────────────────────────
async function parents(g, m) {
  const st = await api(`${M(g.id, m.id)}/parent-link`).catch(e => ({ error: e.message }));
  const links = st.parents || st.links || (st.linked ? [st] : []);
  open(`${ghead(g, 'Ota-ona Telegram ulanishi', esc(m.name))}
    ${links.length ? card(links.map(p => row(avatar(p.name || p.parentName || 'Ota-ona', 38), p.name || p.parentName || 'Ota-ona', [m.name, phoneMask(p.phone || m.parentPhone)].filter(Boolean).join(' · '), pill('Ulangan', C.ok, T.ok))).join(''), 'tight') : `<div class="empty">${esc(st.error || "Hali ulanmagan")}</div>`}
    <div style="font-size:13px;color:${C.muted};line-height:1.45">Ota-ona @mavriy_bot'ga havola orqali ulanadi va davomat, baho, to'lov xabarlarini oladi.</div>
    <div data-url></div>${links.length ? btn('Ulanishni uzish', 'x', 's', 'data-del') : ''}${btn('Havola yaratish va nusxalash', 'send', 'p', 'data-ok')}`, (s, close) => {
    s.querySelector('[data-del]') && (s.querySelector('[data-del]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/parent-link`, { method: 'DELETE' }), 'Uzildi', close));
    s.querySelector('[data-ok]').onclick = async e => {
      e.currentTarget.disabled = true;
      try { const r = await api(`${M(g.id, m.id)}/parent-invite`, { method: 'POST', body: {} });
        try { await navigator.clipboard.writeText(r.url); } catch {}
        s.querySelector('[data-url]').innerHTML = card(`<div style="font-size:13px;word-break:break-all"><b>${esc(r.url)}</b></div><div style="font-size:12px;color:${C.muted}">Nusxalandi · ${dateLabel(r.expiresAt)} gacha amal qiladi</div>`, '', 'gap:4px');
        toast('Havola nusxalandi');
      } catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
    };
  });
}

// ── J-GroupTasks: eslatmalar (kind=task) ───────────────────────────────────
async function tasks(g, m) {
  const d = await api(G(g.id)); const list = (d.events || []).filter(e => e.kind === 'task' && (!e.studentId || e.studentId === m.studentId));
  open(`${ghead(g, 'Eslatmalar', esc(m.name))}
    <div style="display:flex;flex-direction:column;gap:8px">${list.map(t => `<label class="opt" style="cursor:pointer;${t.data?.done ? 'opacity:.55' : ''}"><input type="checkbox" data-t="${esc(t.id)}" ${t.data?.done ? 'checked' : ''} style="width:18px;height:18px"><span style="flex:1"><span style="${t.data?.done ? 'text-decoration:line-through' : ''}">${esc(t.text)}</span><br><small style="font-weight:500;color:${C.muted}">${t.data?.dueAt ? dateLabel(t.data.dueAt) + ' · ' : ''}${esc(t.actor)}</small></span></label>`).join('') || `<div class="empty">Eslatma yo'q</div>`}</div>
    <div style="font-size:13px;font-weight:700">Yangi vazifa</div>${field('Vazifa', 'id="tx" placeholder="Masalan: ota-onasiga qo\'ng\'iroq — to\'lov"')}${field('Qachon', 'id="at" type="datetime-local"')}${btn("Eslatma qo'shish", 'plus', 'p', 'data-ok')}`, (s, close) => {
    s.querySelectorAll('[data-t]').forEach(c => c.onchange = async () => { try { await api(`${G(g.id)}/tasks/${encodeURIComponent(c.dataset.t)}`, { method: 'PATCH', body: { done: c.checked } }); toast(c.checked ? 'Bajarildi' : 'Qayta ochildi'); } catch (e) { toast(e.message, true); c.checked = !c.checked; } });
    s.querySelector('[data-ok]').onclick = e => { const text = s.querySelector('#tx').value.trim(); if (!text) return toast('Vazifani yozing', true); const at = s.querySelector('#at').value;
      run(e, () => api(`${G(g.id)}/notes`, { method: 'POST', body: { kind: 'task', studentId: m.studentId, text, dueAt: at ? new Date(at).toISOString() : null } }), "Eslatma qo'shildi", close); };
  });
}

// ── J-GroupComment ─────────────────────────────────────────────────────────
function comment(g, m) {
  open(`${ghead(g, 'Izoh', esc(m.name))}${area("Izoh (xatti-harakati, o'zlashtirishi va h.k.)", 'id="tx" rows="4"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const text = s.querySelector('#tx').value.trim(); if (!text) return toast('Izohni yozing', true);
      run(e, () => api(`${G(g.id)}/notes`, { method: 'POST', body: { kind: 'comment', studentId: m.studentId, text } }), 'Izoh saqlandi', close); };
  });
}

// ── J-GroupTransfer ────────────────────────────────────────────────────────
async function transfer(g, m) {
  const d = await groupsList(); const gs = (d.groups || []).filter(x => x.id !== g.id && x.status !== 'finished');
  if (!gs.length) return toast("O'tkazish uchun boshqa ochiq guruh yo'q", true);
  open(`${ghead(g, "Talabani guruhga o'tkazish", esc(m.name))}${select('Qaysi guruhga', gs.map(x => [x.id, `${x.name} · ${daysLabel(x)} ${x.timeStart || ''}`]), gs[0].id, 'id="to"')}${field('Qaysi sanadan', `id="dt" type="date" value="${iso()}"`)}${foot("O'tkazish")}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/transfer`, { method: 'POST', body: { toGroupId: s.querySelector('#to').value, date: s.querySelector('#dt').value } }), "O'tkazildi", close);
  });
}

// ── J-GroupRemove ──────────────────────────────────────────────────────────
function remove(g, m) {
  open(`${ghead(g, 'Guruhdan olib tashlash', esc(m.name))}${select('Sababi', REMOVE_REASONS.map(r => [r, r]), REMOVE_REASONS[3], 'id="r"')}${area('Izoh (ixtiyoriy)', 'id="n" rows="2"')}${field('Oxirgi dars sanasi', `id="dt" type="date" value="${iso()}"`)}${foot('Guruhdan olib tashlash', true)}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const reason = s.querySelector('#r').value, note = s.querySelector('#n').value.trim(); if (reason === 'Boshqa' && !note) return toast('«Boshqa» uchun izoh yozing', true);
      run(e, () => api(`${M(g.id, m.id)}/remove`, { method: 'POST', body: { reason, note, date: s.querySelector('#dt').value } }), 'Guruhdan chiqarildi', close); };
  });
}

// ── J-GroupAddMember ───────────────────────────────────────────────────────
export async function addMember(g, d) {
  const set = (await groupsList()).settings || {}; const room = (set.rooms || []).find(r => r.id === g.roomId);
  const active = (d.members || []).filter(x => x.status === 'active').length;
  const inGroup = new Set((d.members || []).filter(x => x.status !== 'archived').map(x => x.studentId));
  open(`${ghead(g, 'Talabani guruhga qo\'shish', room?.capacity ? `${esc(room.name)}: ${active}/${room.capacity} band` : `${active} ta o'quvchi`)}
    <label class="search g">${svg('search', 18)}<input type="search" id="q" placeholder="Ism yoki telefon" autocomplete="off"></label><div data-res style="display:flex;flex-direction:column;gap:8px;max-height:280px;overflow:auto"></div>
    ${field('Sanadan boshlab', `id="dt" type="date" value="${esc(g.startDate && g.startDate > iso() ? g.startDate : iso())}"`)}${foot()}`, (s, close) => {
    let pick = '';
    const load = async q => {
      const r = await api('/api/students?' + new URLSearchParams(q ? { q, pageSize: '20' } : { pageSize: '30' })).catch(() => ({ data: [] }));
      const list = (r.data || []).filter(x => !inGroup.has(x.id));
      s.querySelector('[data-res]').innerHTML = list.map(x => `<button type="button" class="opt ${x.id === pick ? 'on' : ''}" data-st="${esc(x.id)}">${avatar(x.name, 34, { bg: STU_G, src: x.avatarUrl || '' })}<div style="flex:1;min-width:0"><div>${esc(x.name)}</div><div style="font-size:12px;font-weight:500;opacity:.75">${phoneMask(x.phone)}</div></div></button>`).join('') || `<div class="empty">Topilmadi</div>`;
      s.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { pick = b.dataset.st; s.querySelectorAll('[data-st]').forEach(x => x.classList.toggle('on', x === b)); });
    };
    s.querySelector('#q').oninput = debounce(e => load(e.target.value.trim()), 300); load('');
    s.querySelector('[data-ok]').onclick = async e => {
      if (!pick) return toast("O'quvchini tanlang", true);
      const body = { studentId: pick, startDate: s.querySelector('#dt').value };
      try { await api(`${G(g.id)}/members`, { method: 'POST', body }); close(); toast("Guruhga qo'shildi"); refresh(); }
      catch (err) { if (err.status === 409 && confirm(`${err.message}\nBaribir qo'shilsinmi?`)) { await api(`${G(g.id)}/members`, { method: 'POST', body: { ...body, force: true } }).then(() => { close(); toast("Qo'shildi"); refresh(); }, x => toast(x.message, true)); } else toast(err.message, true); }
    };
  });
}

// ── J-GroupEdit: guruh qo'shish / tahrirlash ───────────────────────────────
const addMonths = (d, n) => { const x = new Date(d || iso()); x.setMonth(x.getMonth() + n); return iso(x); };
async function groupForm(g = {}) {
  const set = (await groupsList()).settings || {};
  const emp = (store.state.hrEmployees || []).filter(e => e.status !== 'inactive');
  const tch = (emp.length ? emp.filter(e => /oqituvchi|teacher|yordamchi|head|ustoz/i.test(e.role || e.position || '')) : store.state.teachers || []).map(e => [e.id, e.name]);
  return `${field('Nomi', 'id="nm" maxlength="40" placeholder="A-4"', g.name || '')}${select('Kurs', (set.courses || []).filter(c => !c.archived || c.id === g.courseId).map(c => [c.id, c.name]), g.courseId || '', 'id="cr"')}
    ${select("O'qituvchi", [['', '—'], ...tch], g.teacherId || '', 'id="tc"')}${select('Ikkinchi ustoz', [['', '—'], ...tch], g.secondTeacherId || '', 'id="t2"')}
    <div class="grid2">${select('Kunlar', [['toq', 'Toq kunlar'], ['juft', 'Juft kunlar'], ['daily', 'Har kuni']], g.days || 'toq', 'id="dy"')}${field('Boshlanish vaqti', `id="tm" type="time" value="${esc(g.timeStart || '14:00')}"`)}</div>
    <div class="grid2">${select('Dars davomiyligi', [60, 75, 90, 120, 150, 180].map(n => [String(n), n + ' daqiqa']), String(g.duration || 90), 'id="du"')}${select('Xona', [['', '—'], ...(set.rooms || []).map(r => [r.id, r.name + (r.capacity ? ` (${r.capacity})` : '')])], g.roomId || '', 'id="rm"')}</div>
    <div class="chips" style="flex:none">${['09:00', '10:30', '14:00', '15:30', '17:00'].map(t => `<button type="button" class="chip" data-slot="${t}">${t}</button>`).join('')}</div>
    ${field('Telegram havola (majburiy)', 'id="tl" inputmode="url" placeholder="https://t.me/..."', g.telegramLink || '')}
    ${field('Teglar (vergul bilan)', 'id="tg"', (g.tags || []).join(', '))}
    <div class="grid2">${field('Boshlanish sanasi', `id="sd" type="date" value="${esc(g.startDate || iso())}"`)}${field('Tugash sanasi', `id="ed" type="date" value="${esc(g.endDate || '')}"`)}</div>
    <div class="chips" style="flex:none">${[['1', '+1 oy'], ['6', '+6 oy'], ['12', '+1 yil']].map(([n, l]) => `<button type="button" class="chip" data-plus="${n}">${l}</button>`).join('')}</div>
    ${g.id ? `<label class="opt" style="cursor:pointer">${tile('box', C.muted, T.grey, 34)}<span style="flex:1">Guruh tugatilgan (arxiv)</span><input type="checkbox" class="tgl" id="ar" ${g.archived ? 'checked' : ''}></label>` : ''}`;
}
function readForm(el) {
  const v = s => el.querySelector(s)?.value ?? '';
  return { name: v('#nm').trim(), courseId: v('#cr'), teacherId: v('#tc'), secondTeacherId: v('#t2'), days: v('#dy'), timeStart: v('#tm'), duration: Number(v('#du')), roomId: v('#rm'),
    tags: v('#tg').split(',').map(x => x.trim()).filter(Boolean), startDate: v('#sd'), endDate: v('#ed'), telegramLink: v('#tl').trim(), archived: Boolean(el.querySelector('#ar')?.checked) };
}
function wirePlus(el) { el.querySelectorAll('[data-slot]').forEach(b => b.onclick = () => { el.querySelector('#tm').value = b.dataset.slot; }); el.querySelectorAll('[data-plus]').forEach(b => b.onclick = () => { el.querySelector('#ed').value = addMonths(el.querySelector('#sd').value, Number(b.dataset.plus)); }); }
async function saveGroup(el, id) {
  const group = readForm(el);
  const call = force => api(id ? G(id) : '/api/groups', { method: id ? 'PUT' : 'POST', body: { group, force } });
  try { let r; try { r = await call(false); } catch (e) { if (e.status === 409 && confirm(`${e.message}\nBaribir saqlansinmi?`)) r = await call(true); else throw e; }
    dropCache('groups'); toast(id ? 'Saqlandi' : 'Guruh yaratildi'); go(`/group/${encodeURIComponent(r.group?.id || id)}`, true);
  } catch (e) { toast(e.message, true); }
}
route('/groups/new', async () => ({ nobar: true, html: `${backhead('Yangi guruh')}${card(await groupForm(), '', 'gap:12px')}${btn('Saqlash', 'check', 'p', 'data-ok')}`,
  mount(el) { wirePlus(el); el.querySelector('[data-ok]').onclick = () => saveGroup(el); } }));
route('/group/:id/edit', async ({ id }) => {
  const d = await api(G(id));
  return { nobar: true, html: `${backhead('Guruh')}<div class="f2">${await groupForm(d.group)}</div>${btn('Saqlash', 'check', 'p', 'data-ok')}${store.cab === 'admin' ? btn("Guruhni o'chirish", 'x', 's', 'data-del') : ''}`,
    mount(el) { wirePlus(el); el.querySelector('[data-ok]').onclick = () => saveGroup(el, id);
      el.querySelector('[data-del]') && (el.querySelector('[data-del]').onclick = async () => { if (!confirm(`«${d.group.name}» guruhi o'chirilsinmi?`)) return; try { await api(G(id), { method: 'DELETE' }); dropCache('groups'); toast("O'chirildi"); go('/groups', true); } catch (e) { toast(e.message, true); } }); } };
});

// ── J-GroupSms: guruhga xabar (Eskiz) ──────────────────────────────────────
export function groupSms(g, d) {
  const mem = (d.members || []).filter(x => x.status === 'active');
  const rec = aud => { const seen = new Map(); let miss = 0; for (const m of mem) { const ph = String(aud === 'parent' ? m.parentPhone : m.phone || '').replace(/\D/g, ''); if (ph.length < 9) { miss++; continue; } const r = seen.get(ph) || { phone: ph, names: [] }; r.names.push(m.name.split(' ')[0]); seen.set(ph, r); } return { list: [...seen.values()], miss }; };
  open(`${ghead(g, 'Guruhga xabar yuborish', `${esc(g.name)} · ${mem.length} talaba`)}${select('Kimga yuborilsin?', [['student', "O'quvchilarga"], ['parent', 'Ota-onalarga']], 'student', 'id="au"')}
    ${area('Xabar matni', 'id="tx" rows="5" placeholder="Hurmatli {ism}, ..."')}<div data-cnt style="font-size:12.5px;color:${C.muted};line-height:1.45"></div>
    <div style="font-size:12px;color:${C.muted}">{ism} — o'quvchi ismi (umumiy raqamda — barcha farzandlar), {guruh} — guruh nomi. SMS pullik.</div>${foot('Yuborish')}`, (s, close) => {
    const cnt = () => { const r = rec(s.querySelector('#au').value); s.querySelector('[data-cnt]').textContent = `${r.list.length} ta raqam · ${r.miss} ta kontakt yo'q`; };
    s.querySelector('#au').onchange = cnt; cnt();
    s.querySelector('[data-ok]').onclick = async e => {
      const msg = s.querySelector('#tx').value.trim(); if (!msg) return toast('Matnni yozing', true);
      const aud = s.querySelector('#au').value; const r = rec(aud); if (!r.list.length) return toast("Raqam yo'q", true);
      if (!confirm(`${r.list.length} ta raqamga pullik SMS yuborilsinmi?`)) return;
      e.currentTarget.disabled = true;
      try {
        const res = await api('/api/sms/send', { method: 'POST', timeout: 90000, body: { audience: `guruh-${aud}`, message: msg, recipients: r.list.map(x => ({ phone: x.phone, name: x.names.join(', '), message: msg.replaceAll('{ism}', x.names.join(', ')).replaceAll('{guruh}', g.name) })) } });
        const sent = (res.results || []).filter(x => x.status !== 'error').length;
        await api(`${G(g.id)}/notes`, { method: 'POST', body: { kind: 'sms', text: `${aud === 'parent' ? 'Ota-onalar' : "O'quvchilar"}: SMS yuborildi (${sent}/${r.list.length}): ${msg}` } }).catch(() => {});
        close(); toast(`${sent}/${r.list.length} ta yuborildi`);
      } catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
    };
  });
}

// ── J-GroupExam ────────────────────────────────────────────────────────────
export function examAdd(g) {
  open(`${ghead(g, "Imtihon qo'shish")}${field('Nomi', 'id="nm" placeholder="Masalan: Unit 3 test"')}<div class="grid2">${field('Sana', `id="dt" type="date" value="${iso()}"`)}${field('Maksimal ball', 'id="mx" type="number" value="100"')}</div>${foot("Qo'shish")}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const title = s.querySelector('#nm').value.trim(); if (!title) return toast('Nomini kiriting', true);
      run(e, () => api(`${G(g.id)}/exams`, { method: 'POST', body: { title, date: s.querySelector('#dt').value, maxScore: Number(s.querySelector('#mx').value) || 100 } }), "Imtihon qo'shildi", close); };
  });
}
export function examResults(g, ex, mem) {
  const res = Array.isArray(ex.results) ? Object.fromEntries(ex.results.map(r => [r.studentId, r.score])) : (ex.results || {});
  open(`${ghead(g, ex.title || 'Imtihon', `${dateLabel(ex.date)} · maks. ${ex.maxScore || 100}`)}<div style="display:flex;flex-direction:column;gap:8px">${mem.map(m => `<div style="display:flex;align-items:center;gap:10px">${avatar(m.name, 32, { bg: STU_G, src: m.avatarUrl || '' })}<span style="flex:1;font-weight:600">${esc(m.name)}</span><input class="inp" style="width:84px" type="number" min="0" max="${ex.maxScore || 100}" data-sc="${esc(m.studentId)}" value="${esc(res[m.studentId] ?? '')}"></div>`).join('')}</div>${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const results = Object.fromEntries([...s.querySelectorAll('[data-sc]')].filter(i => i.value !== '').map(i => [i.dataset.sc, Number(i.value)]));
      run(e, () => api(`${G(g.id)}/exams/${encodeURIComponent(ex.id)}/results`, { method: 'PUT', body: { results } }), 'Natijalar saqlandi', close); };
  });
}

// ── J-GroupGrade ───────────────────────────────────────────────────────────
const lastLesson = g => { const wd = g.weekdays || []; for (let i = 0; i < 8; i++) { const d = new Date(); d.setDate(d.getDate() - i); const w = d.getDay() || 7; if (!wd.length || wd.includes(w)) return iso(d); } return iso(); };
export function gradeSheet(g, m, date = lastLesson(g)) {
  const sc = (id, l) => `<div style="display:flex;flex-direction:column;gap:6px"><div style="font-size:13px;font-weight:700">${l}</div><div class="chips" style="flex:none">${[5, 4, 3, 2, 1].map(n => `<button type="button" class="chip" data-${id}="${n}" style="min-width:48px;justify-content:center">${n}</button>`).join('')}</div></div>`;
  open(`${ghead(g, 'Baho qo\'yish', `${esc(m.name)} — ${dateLabel(date)}`)}${field('Dars sanasi', `id="dt" type="date" value="${date}"`)}${sc('hw', 'Uy vazifasi')}${sc('ac', 'Darsdagi faollik')}${area('Izoh (ixtiyoriy)', 'id="nt" rows="2"')}${foot()}`, (s, close) => {
    const st = {};
    ['hw', 'ac'].forEach(k => s.querySelectorAll(`[data-${k}]`).forEach(b => b.onclick = () => { st[k] = Number(b.getAttribute('data-' + k)); s.querySelectorAll(`[data-${k}]`).forEach(x => x.classList.toggle('on', x === b)); }));
    s.querySelector('[data-ok]').onclick = e => { if (!st.hw && !st.ac) return toast('Bahoni tanlang', true);
      run(e, () => api(`${G(g.id)}/grades`, { method: 'PUT', body: { studentId: m.studentId, date: s.querySelector('#dt').value, homework: st.hw || null, activity: st.ac || null, note: s.querySelector('#nt').value.trim() } }), 'Baho saqlandi', close); };
  });
}

// ── J-GroupMaterial ────────────────────────────────────────────────────────
export function materialAdd(g) {
  open(`${ghead(g, "Material qo'shish")}<div class="grid2">${select('Turi', MAT_KINDS, 'homework', 'id="kd"')}${field('Topshirish sanasi', 'id="dd" type="date"')}</div>${field('Nomi', 'id="nm"')}
    ${field('Havola (YouTube, Google Drive va h.k.)', 'id="ur" type="url" placeholder="https://"')}
    <label class="opt" style="cursor:pointer;justify-content:center;border:1.5px dashed ${C.brand}">${svg('file', 18)}<span data-fn>yoki fayl yuklang<br><small style="font-weight:500;color:${C.muted}">PDF, video, rasm — 50 MB gacha</small></span><input type="file" id="fl" hidden></label>
    ${area('Tavsif (ixtiyoriy)', 'id="ds" rows="2"')}${foot()}`, (s, close) => {
    let file = null; s.querySelector('#fl').onchange = e => { file = e.target.files[0]; if (file) s.querySelector('[data-fn]').textContent = file.name; };
    s.querySelector('[data-ok]').onclick = e => {
      const title = s.querySelector('#nm').value.trim(); if (!title) return toast('Nomini kiriting', true);
      if (!file && !s.querySelector('#ur').value.trim()) return toast('Havola yoki fayl kerak', true);
      run(e, async () => {
        let url = s.querySelector('#ur').value.trim(), fileName = '';
        if (file) { if (file.size > 50 * 1024 * 1024) throw new Error('Fayl 50 MB dan katta'); const fd = new FormData(); fd.append('file', file);
          const r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + (localStorage.getItem('mv_token') || '') }, body: fd }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Fayl yuklanmadi'); url = j.url; fileName = j.fileName || file.name; }
        return api(`${G(g.id)}/materials`, { method: 'POST', body: { kind: s.querySelector('#kd').value, title, url, description: s.querySelector('#ds').value.trim(), dueDate: s.querySelector('#dd').value || null, fileName } });
      }, "Material qo'shildi", close);
    };
  });
}

// ── J-GroupFilter: guruhlar filtri va asboblar ─────────────────────────────
export const groupFilter = () => { try { return JSON.parse(localStorage.getItem('jm_grp_filter') || '{}'); } catch { return {}; } };
export function applyGroupFilter(list) {
  const f = groupFilter(); const uid = store.user?.id;
  let out = list.filter(g => (!f.course || g.courseId === f.course) && (!f.tag || (g.tags || []).includes(f.tag)) && (!f.from || (g.startDate || '') >= f.from) && (!f.to || (g.endDate || '9') <= f.to));
  if (f.pinTop !== false) out = out.slice().sort((a, b) => Number((b.pinnedBy || []).includes(uid)) - Number((a.pinnedBy || []).includes(uid)));
  return out;
}
export async function groupFilterSheet() {
  const d = await groupsList(); const f = groupFilter();
  const tags = [...new Set((d.groups || []).flatMap(g => g.tags || []))];
  sheet(`<h3>Filtrlar</h3>${select('Kurs', [['', 'Barcha kurslar'], ...(d.settings?.courses || []).map(c => [c.id, c.name])], f.course || '', 'id="cr"')}${select('Teg', [['', 'Barcha teglar'], ...tags.map(t => [t, t])], f.tag || '', 'id="tg"')}
    <div class="grid2">${field('Boshlanish (dan)', `id="fr" type="date" value="${esc(f.from || '')}"`)}${field('Tugash (gacha)', `id="to" type="date" value="${esc(f.to || '')}"`)}</div>
    <label class="opt" style="cursor:pointer"><span style="flex:1">Mahkamlangan guruhlar tepada</span><input type="checkbox" class="tgl" id="pn" ${f.pinTop !== false ? 'checked' : ''}></label>
    ${can() ? `<div style="font-size:13px;font-weight:700">Asboblar</div>${card([['clock', 'Dars soatlari', 'hrs'], ['wallet', 'Guruhlar maoshi', '#/salary'], ['send', 'Xabar yuborish nazorati', 'dlv'], ['file', "Modme'dan import", 'imp'], ['grid', 'Kurslar va xonalar', 'set']].map(([ic, t, h]) => row(tile(ic, C.brand, T.brand, 34), t, '', chev(), h.startsWith('#') ? h : '', h.startsWith('#') ? '' : `data-${h}`)).join(''), 'tight')}` : ''}
    <div class="grid2">${btn('Filtrlarni tozalash', '', 's', 'data-clr')}${btn("Qo'llash", 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      s.querySelectorAll('a.row').forEach(a => a.addEventListener('click', close));
      s.querySelector('[data-imp]') && (s.querySelector('[data-imp]').onclick = () => { close(); importSheet(); });
      s.querySelector('[data-hrs]') && (s.querySelector('[data-hrs]').onclick = () => { close(); hoursSheet(); });
      s.querySelector('[data-dlv]') && (s.querySelector('[data-dlv]').onclick = () => { close(); deliveriesSheet(); });
      s.querySelector('[data-set]') && (s.querySelector('[data-set]').onclick = () => { close(); settingsSheet(d.settings || {}); });
      s.querySelector('[data-clr]').onclick = () => { localStorage.removeItem('jm_grp_filter'); close(); refresh(); };
      s.querySelector('[data-ok]').onclick = () => { localStorage.setItem('jm_grp_filter', JSON.stringify({ course: s.querySelector('#cr').value, tag: s.querySelector('#tg').value, from: s.querySelector('#fr').value, to: s.querySelector('#to').value, pinTop: s.querySelector('#pn').checked })); close(); refresh(); };
    }
  });
}

// ── J-GroupImport: Modme'dan import (CRM bilan bir xil ustunlar) ───────────
const IMP_COLS = [['group', 'Guruh', ['guruh nomi']], ['course', 'Kurs', ['kurslar', 'kurs nomi']], ['teacher', "O'qituvchi", ['ustoz', "o'qituvchi f.i.sh"]], ['days', 'Kunlar', ['dars kunlari']], ['time', 'Vaqt', ['dars vaqti', 'boshlanish vaqti']], ['room', 'Xona', ['xonalar']],
  ['startDate', 'Boshlanish sanasi', ['guruh boshlanish sanasi', 'boshlanish']], ['endDate', 'Tugash sanasi', ['guruh tugash sanasi', 'tugash']], ['student', 'Talaba F.I.Sh', ['talaba', "o'quvchi", 'ism familiya', 'f.i.sh']], ['phone', 'Telefon', ['telefon raqami', 'tel']], ['joinedAt', "Qo'shilgan sana", ['sanadan boshlab', "guruhga qo'shilgan sana"]], ['balance', 'Balans', ["balans (so'm)", 'qarz']]];
const norm = v => String(v ?? '').toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/\s+/g, ' ').trim();
export const loadXlsx = () => window.XLSX ? Promise.resolve(window.XLSX) : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = '/js/vendor/xlsx.full.min.js'; sc.onload = () => res(window.XLSX); sc.onerror = () => rej(new Error("Excel kutubxonasi yuklanmadi")); document.head.appendChild(sc); });
const impDate = v => { if (v instanceof Date && !isNaN(v)) return iso(v); const s = String(v ?? '').trim(); let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s); if (m) return m[0]; m = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s); return m ? `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}` : ''; };
const impDays = v => { const s = norm(v); if (s.includes('toq')) return { days: 'toq', weekdays: [1, 3, 5] }; if (s.includes('juft')) return { days: 'juft', weekdays: [2, 4, 6] }; if (s.includes('har kun')) return { days: 'daily', weekdays: [1, 2, 3, 4, 5, 6] };
  const map = [['du', 1], ['se', 2], ['chor', 3], ['pay', 4], ['ju', 5], ['sha', 6], ['yak', 7]]; const w = [...new Set(s.split(/[^a-z']+/).map(t => map.find(([k]) => t.startsWith(k))?.[1]).filter(Boolean))].sort(); return w.length ? { days: 'custom', weekdays: w } : { days: '', weekdays: [] }; };
function parseImport(rows, settings) {
  const head = (rows[0] || []).map(norm); const ix = {};
  for (const [f, l, al] of IMP_COLS) { const i = head.findIndex(h => [l, ...al].map(norm).includes(h)); if (i >= 0) ix[f] = i; }
  if (ix.group === undefined) return { rows: [], warnings: ["Faylda «Guruh» ustuni topilmadi — namunadagi sarlavhalardan foydalaning"] };
  const emp = store.state.hrEmployees || []; const warnings = []; const out = [];
  rows.slice(1).forEach((r, i) => {
    const cell = f => ix[f] === undefined ? '' : r?.[ix[f]]; const tx = f => String(cell(f) ?? '').trim(); const line = i + 2;
    if (!(r || []).some(v => String(v ?? '').trim())) return; const name = tx('group'); if (!name) return void warnings.push(`${line}-qator: guruh nomi yo'q`);
    const cs = norm(tx('course')); let course = settings.courses.find(c => norm(c.name) === cs) || (cs.includes('2+6') && { id: 'c-two-six' }) || ((cs.includes('pmt') || cs.includes('prezident')) && { id: 'c-pmt' });
    if (!course) { if (cs) warnings.push(`${line}-qator: «${tx('course')}» kursi topilmadi — Ingliz tili qo'yildi`); course = { id: 'c-english' }; }
    const tn = norm(tx('teacher')); const t = tn ? emp.find(e => norm(e.name) === tn) || emp.find(e => norm(e.name).includes(tn)) : null; if (tn && !t) warnings.push(`${line}-qator: «${tx('teacher')}» o'qituvchisi HR'da topilmadi`);
    const d = impDays(tx('days')); const tm = /^(\d{1,2}):(\d{2})/.exec(tx('time')) || []; const room = settings.rooms.find(x => norm(x.name) === norm(tx('room')));
    const br = cell('balance'); const balance = typeof br === 'number' ? br : Number(String(br ?? '').replace(/[−–]/g, '-').replace(/[^\d-]/g, '')) || 0;
    out.push({ group: { name, courseId: course.id, teacherId: t?.id || '', days: d.days, weekdays: d.weekdays, timeStart: tm[1] ? `${tm[1].padStart(2, '0')}:${tm[2]}` : '', duration: 90, roomId: room?.id || '', roomName: room ? '' : tx('room'), startDate: impDate(cell('startDate')), endDate: impDate(cell('endDate')) },
      student: { name: tx('student'), phone: tx('phone'), joinedAt: impDate(cell('joinedAt')), balance } });
  });
  return { rows: out, warnings };
}
export function importSheet() {
  sheet(`<h3>Modme'dan import</h3><a href="#" data-sample style="color:${C.brand};font-weight:600;font-size:14px">${svg('file', 16)} Namuna faylni yuklab olish</a>
    <label class="opt" style="cursor:pointer;justify-content:center;border:1.5px dashed ${C.brand}"><span data-fn>Fayl (.xlsx, .xls, .csv)<br><small style="font-weight:500;color:${C.muted}">Guruh · Kurs · O'qituvchi · Kunlar …</small></span><input type="file" id="fl" accept=".xlsx,.xls,.csv" hidden></label>
    <div data-pv></div><div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Import qilish', 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      let parsed = null; s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-sample]').onclick = async e => { e.preventDefault(); try { const X = await loadXlsx(); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([IMP_COLS.map(c => c[1]), ['A-4', 'Ingliz tili', 'Kozimxon Axmadbekov', 'Toq kunlar', '14:00', 'Room-2', '01.10.2025', '01.10.2026', 'Abdurahim Axmadbekov', '+998902020803', '01.10.2025', -400000]]), 'Guruhlar'); X.writeFile(wb, 'guruhlar-import-namuna.xlsx'); } catch (err) { toast(err.message, true); } };
      s.querySelector('#fl').onchange = async e => {
        const f = e.target.files[0]; if (!f) return; s.querySelector('[data-fn]').textContent = f.name;
        try { const X = await loadXlsx(); const wb = X.read(await f.arrayBuffer(), { type: 'array', cellDates: true }); const rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true });
          parsed = parseImport(rows, (await groupsList()).settings || { courses: [], rooms: [] });
          const gs = new Set(parsed.rows.map(r => r.group.name)).size;
          s.querySelector('[data-pv]').innerHTML = card(kv('Guruhlar', gs) + kv('Talabalar', parsed.rows.filter(r => r.student.name).length) + (parsed.warnings.length ? `<div style="font-size:12.5px;color:${C.warn};max-height:120px;overflow:auto">${parsed.warnings.map(esc).join('<br>')}</div>` : kv('Xato', 'topilmadi', C.ok)), '', 'gap:6px');
        } catch (err) { toast(err.message, true); }
      };
      s.querySelector('[data-ok]').onclick = async e => {
        if (!parsed?.rows.length) return toast('Faylni tanlang', true);
        e.currentTarget.disabled = true;
        try { const r = await api('/api/groups/import', { method: 'POST', timeout: 120000, body: { rows: parsed.rows } }); close(); toast(`${r.groupsCreated || 0} guruh, ${r.membersAdded || 0} a'zo qo'shildi`); refresh(); }
        catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
      };
    }
  });
}
// Asboblar: dars soatlari, xabar yuborish nazorati, kurslar va xonalar
async function hoursSheet(mk = monthKey()) {
  const r = await api(`/api/groups/teachers-report?month=${mk}`).catch(e => ({ error: e.message, rows: [] }));
  const by = {}; (r.rows || []).forEach(x => { const b = by[x.teacherId] ||= { name: staffName(x.teacherId) || 'Ustoz', held: 0, sch: 0, hrs: 0 }; b.held += x.held || 0; b.sch += x.scheduled || 0; b.hrs += x.heldHours || 0; });
  sheet(`<h3>Dars soatlari · ${esc(mk)}</h3>${r.error ? `<div class="empty">${esc(r.error)}</div>` : card(Object.values(by).map(b => row(avatar(b.name, 36), b.name, `${b.held}/${b.sch} dars o'tildi`, `<b>${Math.round(b.hrs * 10) / 10} soat</b>`)).join('') || empty("Ma'lumot yo'q"), 'tight')}`);
}
async function deliveriesSheet() {
  const r = await api('/api/groups/deliveries').catch(e => ({ error: e.message }));
  const items = r.items || r.queue || r.deliveries || [];
  sheet(`<h3>Xabar yuborish nazorati</h3>${r.error ? `<div class="empty">${esc(r.error)}</div>` : card(items.slice(0, 80).map(x => row(tile(x.status === 'failed' ? 'alert' : 'send', x.status === 'failed' ? C.bad : C.ok, x.status === 'failed' ? T.bad : T.ok, 34), x.studentName || x.name || x.phone || 'Xabar', [x.kind || x.type, dateLabel(x.createdAt || x.date)].filter(Boolean).join(' · '), pill(x.status || 'navbatda'))).join('') || empty("Navbatda xabar yo'q"), 'tight')}`);
}
function settingsSheet(set) {
  sheet(`<h3>Kurslar va xonalar</h3>${card(sect('Kurslar') + (set.courses || []).filter(c => !c.archived).map(c => kv(c.name, fmt(c.price || 0) + " so'm")).join(''), '', 'gap:6px')}${card(sect('Xonalar') + (set.rooms || []).map(r => kv(r.name, r.capacity ? r.capacity + ' joy' : '—')).join(''), '', 'gap:6px')}<div style="font-size:12.5px;color:${C.muted}">O'zgartirish — CRM kompyuter versiyasida.</div>`);
}
