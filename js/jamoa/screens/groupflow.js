// Guruh amallari: J-GroupActions, GroupPayment, GroupFreeze, GroupDiscount, GroupContact, GroupParents, GroupTasks,
// GroupComment, GroupTransfer, GroupRemove, GroupAddMember, GroupEdit, GroupSms, GroupExam, GroupGrade, GroupMaterial,
// GroupFilter, GroupImport — hammasi CRM'ning /api/groups API'si bilan
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, phoneMask, iso, dropCache, debounce, monthKey } from '../core.js';
import { backhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, STU_G, ifield, maskPhone, subhead, iconbtn } from '../ui.js';
import { daysLabel, staffName, groupsList } from './teach.js';

const G = id => `/api/groups/${encodeURIComponent(id)}`;
const M = (id, mid) => `${G(id)}/members/${encodeURIComponent(mid)}`;
const refresh = () => { dropCache('groups'); dispatchEvent(new HashChangeEvent('hashchange')); };
// Kanvas (J-Group* sheet) bloklari: 21px sarlavha + izoh + 36px «Yopish»; bitta asosiy tugma; 50px ikonkali maydonlar
const foot = (ok = 'Saqlash', danger = false, ic = 'check') => danger
  ? `<button type="button" class="btn" data-ok style="flex:none;height:50px;border-radius:16px;background:${C.bad};color:#fff;box-shadow:none">${esc(ok)}</button>`
  : `<button type="button" class="btn p" data-ok style="flex:none;height:50px;border-radius:16px">${ic ? svg(ic, 18) : ''}${esc(ok)}</button>`;
const can = () => ['admin', 'rop'].includes(store.cab);
const shead = (title, sub = '', attrs = '') => `<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0" ${attrs}><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:${C.navy}">${esc(title)}</h2>${sub ? `<div style="font-size:13px;color:${C.muted};margin-top:2px">${sub}</div>` : ''}</div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);color:${C.navy};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('x', 18)}</button></div>`;
const cf = (label, ic, attrs = '', value = '') => ifield(label, ic, attrs, value);
const two = (a, b) => `<div style="display:flex;gap:10px"><div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column">${a}</div><div style="flex:1 1 0;min-width:0;display:flex;flex-direction:column">${b}</div></div>`;
const cpick = (label, opts, value, attrs = '') => select(label, opts, value, `${attrs} style="height:50px;border-radius:16px"`);
const carea = (label, h, attrs = '', value = '') => area(label, `${attrs} style="height:${h}px;min-height:0;padding:12px 14px;border-radius:16px;resize:none;font-family:inherit"`, value);
const ctext = (t, fs = 13.5) => `<div style="font-size:${fs}px;color:${C.muted};line-height:1.4">${t}</div>`;
const REMOVE_REASONS = ["O'qishni tashladi", "Boshqa o'quv markaziga o'tdi", 'Narx qimmatlik qildi', "Vaqt to'g'ri kelmadi", 'Uzoqlik qildi', "O'qishni tugatdi", 'Boshqa'];
const PAY_METHODS = [['cash', 'Naqd'], ['card', 'Karta'], ['payme', 'Payme'], ['click', 'Click'], ['bank', "Bank o'tkazmasi"]];
const MAT_KINDS = [['homework', 'Uy vazifasi'], ['video', 'Video'], ['pdf', 'PDF'], ['link', 'Havola']];

// h — kanvasdagi sheet balandligi (844 − top); kichik ekranda max-height 88vh cheklaydi
function open(html, fn, h = 0) {
  sheet(html, { onMount: (s, close) => { s.classList.add('cs'); if (h) s.style.minHeight = `min(${h}px, 88vh)`; s.querySelectorAll('[data-x]').forEach(b => b.onclick = close); fn(s, close); } });
}
async function run(e, fn, ok, close) {
  const b = e.currentTarget; b.disabled = true;
  try { await fn(); close?.(); toast(ok); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; }
}

// ── J-GroupActions: talaba amallari menyusi ────────────────────────────────
export function memberActions(g, m) {
  // Kanvas tartibi va ranglari (J-GroupActions); profil — sarlavhani bosib ochiladi
  const TEAL = ['#0E7490', 'rgba(14,116,144,0.12)'];
  const items = [
    ['wallet', "To'lov va balans", 'pay', C.ok, T.ok],
    ...(can() ? [[m.status === 'frozen' ? 'sun' : 'clock', m.status === 'frozen' ? 'Muzlatishdan chiqarish' : 'Muzlatish', 'frz', ...TEAL],
      ['coin', 'Oylik narx', 'disc', C.ok, T.ok],
      ['phone', 'Ota-ona telefoni', 'cont', C.brand, T.brand]] : []),
    ...(['admin'].includes(store.cab) ? [['send', 'Ota-ona Telegram ulanishi', 'par', ...TEAL]] : []),
    ['bell', 'Eslatmalar', 'task', C.warn, T.warn],
    ['note', 'Izoh', 'cmt', C.vio, T.vio],
    ...(can() ? [['send', "Boshqa guruhga o'tkazish", 'trn', C.brand, T.brand], ['x', "Guruhdan olib tashlash", 'rm', C.bad, T.bad]] : [])
  ];
  const bal = Number(m.balance || 0);
  const it = ([ic, t, a, c, b]) => `<button type="button" class="row" data-a="${a}"><div aria-hidden="true" style="width:36px;height:36px;border-radius:12px;background:${b};color:${c};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(ic, 18)}</div><div class="m"><div class="tt">${esc(t)}</div><div class="ss"></div></div><span style="color:${C.muted};display:flex">${svg('right', 18)}</span></button>`;
  open(`${shead(m.name, `${esc(g.name)} · balans ${bal < 0 ? '−' : ''}${fmt(Math.abs(bal))}`, `data-a="prof" role="button" tabindex="0"`)}
    <div class="g" style="border-radius:22px;padding:4px 14px;display:flex;flex-direction:column;gap:0">${items.map(it).join('')}</div>`, (s, close) => {
    s.querySelectorAll('[data-a]').forEach(b => b.onclick = () => {
      close();
      const a = b.dataset.a;
      if (a === 'prof') return go(`/student/${encodeURIComponent(m.studentId)}`);
      ({ pay: paySheet, frz: m.status === 'frozen' ? unfreeze : freeze, disc: discount, cont: contact, par: parents, task: tasks, cmt: comment, trn: transfer, rm: remove })[a](g, m);
    });
  }, 694);
}

// ── J-GroupPayment: to'lov va balans ───────────────────────────────────────
const KIND = { charge: 'Hisob', debit: 'Hisob', payment: "To'lov", credit: 'Kredit', refund: 'Qaytarish', adjust: "Boshlang'ich balans" };
const credit = e => ['payment', 'credit'].includes(e.kind) || (e.kind === 'adjust' && e.amount > 0);
const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const entTitle = e => ['charge', 'debit'].includes(e.kind) ? `Hisob: ${MON[Number(String(e.period || e.date).slice(5, 7)) - 1] || ''}`.trim() : `${KIND[e.kind] || e.kind}${e.method ? ' · ' + (PAY_METHODS.find(x => x[0] === e.method)?.[1] || e.method).toLowerCase() : ''}`;
const dm = v => v ? `${String(v).slice(8, 10)}.${String(v).slice(5, 7)}` : '';
// J-GroupPayment: 3 ko'rsatkich + tarix + «To'lov qo'shish»
function payHtml(g, L, mname) {
  const sum = L.summary || {}; const bal = Number(sum.balance ?? ((sum.paid || 0) - (sum.charged || 0)));
  const ent = (L.entries || []).filter(e => !e.voided).sort((a, b) => b.date.localeCompare(a.date) || Number(b.id) - Number(a.id));
  const box = (v, l, c) => `<div style="background:rgba(255,255,255,.7);border-radius:18px;padding:12px;display:flex;flex-direction:column;gap:6px;min-width:0"><div style="font-size:20px;font-weight:800;color:${c};letter-spacing:-.4px;white-space:nowrap">${v}</div><div style="font-size:12px;color:${C.muted};font-weight:500">${l}</div></div>`;
  return { bal, html: `<div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">${box(`${bal < 0 ? '−' : ''}${fmt(Math.abs(bal))}`, `Balans${sum.dueDate ? ' · ' + dm(sum.dueDate) : ''}`, bal < 0 ? C.bad : C.ok)}${box(L.price?.effective == null ? '—' : fmt(L.price.effective), L.price?.effective == null ? 'Narx yozilmagan' : 'Oylik narx', L.price?.effective == null ? C.bad : C.navy)}${box(fmt(sum.paid || 0), "To'lagan", C.ok)}</div>
    <div style="font-size:13px;font-weight:700;color:${C.muted}">To'lovlar va hisoblar tarixi</div>
    <div class="g" style="border-radius:20px;padding:8px;display:flex;flex-direction:column;gap:0;overflow:auto;min-height:0">${ent.map(e => { const cr = credit(e); const z = !Number(e.amount); return `<div style="display:flex;justify-content:space-between;gap:8px;font-size:13.5px;padding:7px 0;border-bottom:1px solid rgba(22,35,59,.07);${e.voided ? 'opacity:.45;text-decoration:line-through' : ''}"><span><b>${esc(entTitle(e))}</b><span style="color:${C.muted}"> · ${dm(e.date)}${e.note ? ' · ' + esc(e.note) : ''}</span></span><span style="font-weight:700;color:${z ? C.muted : cr ? C.ok : C.bad};white-space:nowrap">${z ? '+0' : (cr ? '+' : '−') + fmt(Math.abs(e.amount))}</span></div>`; }).join('') || `<div style="font-size:13px;color:${C.muted};padding:7px 0">Hali yozuv yo'q</div>`}</div>
    ${can() || store.cab === 'rec' ? `<button type="button" class="btn p" data-pay style="flex:none;height:50px;border-radius:16px">${svg('plus', 18)}To'lov qo'shish</button>` : ''}` };
}

// To'lov kiritish: yangi kassa (TASK9) yoqilmagan muhitda guruh ichidagi to'lov formasi (jonlidagidek).
const balOf = L => { const sum = L?.summary || {}; return Number(sum.balance ?? ((sum.paid || 0) - (sum.charged || 0))); };
function payForm(g, mid, mname, bal, studentId) {
  open(`${shead("To'lov qo'shish", esc([mname, g.name].filter(Boolean).join(" · ")))}${field("Summa (so'm)", 'id="am" type="number" inputmode="numeric"', bal < 0 ? Math.abs(bal) : '')}
    ${select("To'lov turi", PAY_METHODS, 'cash', 'id="mt"')}${field('Sana', `id="dt" type="date" value="${iso()}"`)}${field('Izoh (ixtiyoriy)', 'id="nt"')}<div data-ts hidden>${field('2+6 loyihasida qaysi sanadan faollashdi? *', `id="tsd" type="date" max="${iso()}"`)}</div>${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const amount = Number(s.querySelector('#am').value); if (!(amount > 0)) return toast('Summani kiriting', true);
      const tsd = s.querySelector('#tsd').value; const tsBox = s.querySelector('[data-ts]');
      if (!tsBox.hidden && !tsd) return toast('2+6 faollashish sanasini kiriting', true);
      run(e, () => api(`${M(g.id, mid)}/payments`, { method: 'POST', body: { amount, method: s.querySelector('#mt').value, date: s.querySelector('#dt').value, note: s.querySelector('#nt').value.trim(), ...(tsd ? { twoSixActivatedAt: tsd } : {}) } })
        .catch(err => { if (/kassa/i.test(err.message) && studentId) { close(); go(`/pay/${encodeURIComponent(studentId)}`); return; } if (/2\+6/.test(err.message)) tsBox.hidden = false; throw err; }), "To'lov saqlandi", close); };
  });
}
async function paySheet(g, m) {
  const L = await api(`${M(g.id, m.id)}/ledger`).catch(e => (toast(e.message, true), null)); if (!L) return;
  const mname = m.name || L.member?.name || "O'quvchi"; const P = payHtml(g, L, mname);
  open(`${shead(mname, esc([g.name, g.courseName || g.course?.name].filter(Boolean).join(' · ')))}${P.html}`, (s, close) => {
    // Kanvas: «To'lov qo'shish» → kassa oynasi (server to'lovni faqat kassadan qabul qiladi)
    s.querySelector('[data-pay]') && (s.querySelector('[data-pay]').onclick = () => { close(); payForm(g, m.id, mname, balOf(L), m.studentId || L.member?.studentId || ''); });
  }, 704);
}
route('/group/:id/m/:mid', async ({ id, mid }) => {
  const [d, L] = await Promise.all([api(G(id)), api(`${M(id, mid)}/ledger`)]);
  const g = d.group, m = L.member || (d.members || []).find(x => x.id === mid) || {};
  const mname = (d.members || []).find(x => x.id === mid)?.name || m.name || "O'quvchi";
  const P = payHtml(g, L, mname);
  return { nobar: true, html: `${backhead(mname)}<div style="font-size:13px;color:${C.muted};margin-top:-6px">${esc(g.name)}</div>${P.html}`,
    mount(el) { el.querySelector('[data-pay]') && (el.querySelector('[data-pay]').onclick = () => payForm(g, mid, mname, balOf(L), m.studentId || L.member?.studentId || '')); } };
});

// ── J-GroupFreeze ──────────────────────────────────────────────────────────
function freeze(g, m) {
  open(`${shead('Muzlatish', esc(m.name))}${ctext("Muzlatilgan davrda o'quvchi darsga kelmaydi va to'lov hisoblanmaydi.")}
    ${two(cf('Qaysi sanadan', 'cal', `id="f" type="date" value="${iso()}"`), cf('Qaysi sanagacha (ixtiyoriy)', 'cal', 'id="u" type="date"'))}${cf('Sababi', '', 'id="r" placeholder="Masalan: kasal, safar"')}${foot('Muzlatish', false, 'clock')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const reason = s.querySelector('#r').value.trim(); if (!reason) return toast('Sababini yozing', true);
      run(e, () => api(`${M(g.id, m.id)}/freeze`, { method: 'POST', body: { from: s.querySelector('#f').value, until: s.querySelector('#u').value || null, reason } }), 'Muzlatildi', close); };
  }, 464);
}
function unfreeze(g, m) {
  open(`${shead('Muzlatishdan chiqarish', esc(m.name))}${ctext("O'quvchi bugundan yana faol bo'ladi va oylik hisob davom etadi.")}${foot('Chiqarish', false, 'sun')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/unfreeze`, { method: 'POST', body: {} }), 'Faollashtirildi', close);
  }, 464);
}

// ── J-GroupDiscount ────────────────────────────────────────────────────────
async function discount(g, m) {
  const L = await api(`${M(g.id, m.id)}/ledger`).catch(() => ({}));
  const cur = L.price?.discount;
  open(`${shead('Oylik narx', `${esc(m.name)} · ${L.price?.effective == null ? 'hali yozilmagan' : `hozir ${fmt(L.price.effective)}`}`)}${cf("Oylik narx (so'm)", 'coin', 'id="p" type="number" inputmode="numeric"', cur?.price || '')}${cf('Sababi', '', 'id="r" placeholder="Masalan: aka-uka chegirmasi, grant"', cur?.reason || '')}
    ${two(cf('Qaysi sanadan', 'cal', `id="f" type="date" value="${esc(cur?.from || (L.price?.effective == null && m.startDate) || iso())}"`), cf('Qaysi sanagacha (ixtiyoriy)', 'cal', `id="u" type="date" value="${esc(cur?.until || '')}"`))}
    ${cur?.id ? btn("Narxni bekor qilish", 'x', 's', 'data-del') : ''}${foot()}`, (s, close) => {
    s.querySelector('[data-del]') && (s.querySelector('[data-del]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/discounts/${encodeURIComponent(cur.id)}`, { method: 'DELETE' }), 'Narx bekor qilindi', close));
    s.querySelector('[data-ok]').onclick = e => { const price = Number(s.querySelector('#p').value); if (!(price >= 0) || s.querySelector('#p').value === '') return toast('Narxni kiriting', true); const reason = s.querySelector('#r').value.trim();
      run(e, () => api(`${M(g.id, m.id)}/discounts`, { method: 'POST', body: { price, reason, from: s.querySelector('#f').value, until: s.querySelector('#u').value || null } }), 'Narx saqlandi', close); };
  }, 464);
}

// ── J-GroupContact ─────────────────────────────────────────────────────────
function contact(g, m) {
  open(`${shead('Ota-ona telefoni', esc(m.name))}${cf('Ota-ona ismi', 'users', 'id="n"', m.parentName || m.data?.parentName || '')}${cf('Ota-ona telefoni', 'phone', 'id="p" inputmode="tel" placeholder="+998"', m.parentPhone || '')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/contact`, { method: 'PATCH', body: { parentName: s.querySelector('#n').value.trim(), parentPhone: s.querySelector('#p').value.trim() } }), 'Saqlandi', close);
  }, 414);
}

// ── J-GroupParents: ota-ona @mavriy_bot ulanishi ───────────────────────────
async function parents(g, m) {
  const st = await api(`${M(g.id, m.id)}/parent-link`).catch(e => ({ error: e.message }));
  const links = st.parents || st.links || (st.linked ? [st] : []);
  open(`${shead('Ota-ona Telegram ulanishi', esc(m.name))}
    ${links.length ? `<div class="g" style="border-radius:20px;padding:6px 14px;display:flex;flex-direction:column;gap:0">${links.map(p => row(avatar(p.name || p.parentName || 'Ota-ona', 38, { bg: 'linear-gradient(135deg,#A78BFA,#7C3AED)', src: p.avatarUrl || p.photoUrl || '' }), p.name || p.parentName || 'Ota-ona', [m.name, maskPhone(p.phone || m.parentPhone)].filter(Boolean).join(' · '), pill('Ulangan', C.ok, T.ok))).join('')}</div>` : `<div class="empty">${esc(st.error || "Hali ulanmagan")}</div>`}
    ${ctext("Ota-ona @mavriy_bot'ga havola orqali ulanadi va davomat, baho, to'lov xabarlarini oladi.")}
    <div data-url></div>${links.length ? btn('Ulanishni uzish', 'x', 's', 'data-del') : ''}${foot(links.length ? 'Havolani nusxalash' : 'Havola yaratish va nusxalash', false, 'send')}`, (s, close) => {
    s.querySelector('[data-del]') && (s.querySelector('[data-del]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/parent-link`, { method: 'DELETE' }), 'Uzildi', close));
    s.querySelector('[data-ok]').onclick = async e => {
      e.currentTarget.disabled = true;
      try { const r = await api(`${M(g.id, m.id)}/parent-invite`, { method: 'POST', body: {} });
        try { await navigator.clipboard.writeText(r.url); } catch {}
        s.querySelector('[data-url]').innerHTML = card(`<div style="font-size:13px;word-break:break-all"><b>${esc(r.url)}</b></div><div style="font-size:12px;color:${C.muted}">Nusxalandi · ${dateLabel(r.expiresAt)} gacha amal qiladi</div>`, '', 'gap:4px');
        toast('Havola nusxalandi');
      } catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
    };
  }, 444);
}

// ── J-GroupTasks: eslatmalar (kind=task) ───────────────────────────────────
async function tasks(g, m) {
  const d = await api(G(g.id)); const list = (d.events || []).filter(e => e.kind === 'task' && (!e.studentId || e.studentId === m.studentId));
  open(`${shead('Eslatmalar', esc(m.name))}
    <div style="display:flex;flex-direction:column;gap:8px">${list.map(t => `<label style="display:flex;gap:10px;align-items:flex-start;background:rgba(255,255,255,.85);border-radius:16px;padding:10px 12px;font-size:14px;line-height:1.4;color:${C.navy};cursor:pointer;${t.data?.done ? 'opacity:.55' : ''}"><span style="flex:1;min-width:0"><span style="${t.data?.done ? 'text-decoration:line-through' : ''}">${esc(t.text)}</span><div style="font-size:12px;color:${C.muted};margin-top:4px">${esc([t.data?.dueAt ? `${dm(t.data.dueAt.slice(0, 10))} · ${new Date(t.data.dueAt).toTimeString().slice(0, 5)}` : '', t.actor].filter(Boolean).join(' · '))}</div></span><input type="checkbox" data-t="${esc(t.id)}" ${t.data?.done ? 'checked' : ''} aria-label="Bajarildi" style="width:18px;height:18px;margin-top:2px"></label>`).join('') || `<div class="empty">Eslatma yo'q</div>`}</div>
    <div style="font-size:13px;font-weight:700;color:${C.muted}">Yangi vazifa</div>${cf('Vazifa', '', `id="tx" placeholder="Masalan: ota-onasiga qo'ng'iroq qilish"`)}${cf('Qachon', 'cal', 'id="at" type="datetime-local"')}${foot("Eslatma qo'shish", false, 'bell')}`, (s, close) => {
    s.querySelectorAll('[data-t]').forEach(c => c.onchange = async () => { try { await api(`${G(g.id)}/tasks/${encodeURIComponent(c.dataset.t)}`, { method: 'PATCH', body: { done: c.checked } }); toast(c.checked ? 'Bajarildi' : 'Qayta ochildi'); } catch (e) { toast(e.message, true); c.checked = !c.checked; } });
    s.querySelector('[data-ok]').onclick = e => { const text = s.querySelector('#tx').value.trim(); if (!text) return toast('Vazifani yozing', true); const at = s.querySelector('#at').value;
      run(e, () => api(`${G(g.id)}/notes`, { method: 'POST', body: { kind: 'task', studentId: m.studentId, text, dueAt: at ? new Date(at).toISOString() : null } }), "Eslatma qo'shildi", close); };
  }, 524);
}

// ── J-GroupComment ─────────────────────────────────────────────────────────
function comment(g, m) {
  open(`${shead('Izoh', esc(m.name))}${carea("Izoh (xatti-harakati, o'zlashtirishi va h.k.)", 120, 'id="tx"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const text = s.querySelector('#tx').value.trim(); if (!text) return toast('Izohni yozing', true);
      run(e, () => api(`${G(g.id)}/notes`, { method: 'POST', body: { kind: 'comment', studentId: m.studentId, text } }), 'Izoh saqlandi', close); };
  }, 374);
}

// ── J-GroupTransfer ────────────────────────────────────────────────────────
async function transfer(g, m) {
  const d = await groupsList(); const gs = (d.groups || []).filter(x => x.id !== g.id && x.status !== 'finished');
  if (!gs.length) return toast("O'tkazish uchun boshqa ochiq guruh yo'q", true);
  open(`${shead("O'quvchini guruhga o'tkazish", esc(m.name))}${cpick('Qaysi guruhga', gs.map(x => [x.id, `${x.name} · ${daysLabel(x)} · ${x.timeStart || ''}`]), gs[0].id, 'id="to"')}${cf('Qaysi sanadan', 'cal', `id="dt" type="date" value="${iso()}"`)}${foot("O'tkazish", false, 'send')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => run(e, () => api(`${M(g.id, m.id)}/transfer`, { method: 'POST', body: { toGroupId: s.querySelector('#to').value, date: s.querySelector('#dt').value } }), "O'tkazildi", close);
  }, 414);
}

// ── J-GroupRemove ──────────────────────────────────────────────────────────
function remove(g, m) {
  open(`${shead('Guruhdan olib tashlash', esc(m.name))}${cpick('Sababi', REMOVE_REASONS.map(r => [r, r]), REMOVE_REASONS[3], 'id="r"')}${cf('Izoh (ixtiyoriy)', '', 'id="n"')}${cf('Oxirgi dars sanasi', 'cal', `id="dt" type="date" value="${iso()}"`)}${foot('Guruhdan olib tashlash', true)}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const reason = s.querySelector('#r').value, note = s.querySelector('#n').value.trim(); if (reason === 'Boshqa' && !note) return toast('«Boshqa» uchun izoh yozing', true);
      run(e, () => api(`${M(g.id, m.id)}/remove`, { method: 'POST', body: { reason, note, date: s.querySelector('#dt').value } }), 'Guruhdan chiqarildi', close); };
  }, 484);
}

// ── J-GroupAddMember ───────────────────────────────────────────────────────
export async function addMember(g, d) {
  const set = (await groupsList()).settings || {}; const room = (set.rooms || []).find(r => r.id === g.roomId);
  const active = (d.members || []).filter(x => x.status === 'active').length;
  const inGroup = new Set((d.members || []).filter(x => x.status !== 'archived').map(x => x.studentId));
  open(`${shead("O'quvchini guruhga qo'shish", `<span style="font-weight:600">${room?.capacity ? `${esc(room.name)}: ${active}/${room.capacity} band` : `${active} ta o'quvchi`}</span>`)}
    ${cpick("O'quvchilar ro'yxati", [['free', "Bo'sh / kutish ro'yxatidagi"], ['all', "Barcha o'quvchilar"]], 'free', 'id="ls"')}
    <label style="display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;border-radius:16px;background:rgba(255,255,255,.85);border:1px solid rgba(22,35,59,.10);color:${C.muted};flex:none">${svg('search', 18)}<input type="search" id="q" placeholder="Ism yoki telefon bo'yicha qidirish" aria-label="O'quvchini tanlang" autocomplete="off" style="flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:15px;color:${C.navy}"></label>
    <div class="g" data-res style="border-radius:20px;padding:4px 14px;display:flex;flex-direction:column;gap:0;max-height:240px;overflow:auto;flex:none"></div>
    ${cf('Sanadan boshlab', 'cal', `id="dt" type="date" value="${esc(g.startDate && g.startDate > iso() ? g.startDate : iso())}"`)}${foot()}`, (s, close) => {
    let pick = '';
    const radio = on => `<span style="width:22px;height:22px;border-radius:11px;box-sizing:border-box;flex-shrink:0;border:${on ? `7px solid ${C.brand}` : '2px solid rgba(22,35,59,.25)'}"></span>`;
    const load = async q => {
      const free = s.querySelector('#ls').value === 'free';
      // «Bo'sh / kutish» — guruhga biriktirilmagan o'quvchilar (lifecycle=unassigned); server pageSize ≤ 50
      const r = await api('/api/students?' + new URLSearchParams({ ...(q ? { q } : {}), pageSize: '50', ...(free ? { lifecycle: 'unassigned' } : {}) })).catch(() => ({ data: [] }));
      const list = (r.data || []).filter(x => !inGroup.has(x.id));
      s.querySelector('[data-res]').innerHTML = list.map(x => `<button type="button" class="row" data-st="${esc(x.id)}"><div class="m"><div class="tt">${esc(x.name)}</div><div class="ss">${esc(maskPhone(x.phone) || '—')}</div></div>${radio(x.id === pick)}</button>`).join('') || `<div class="empty">Topilmadi</div>`;
      s.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { pick = b.dataset.st; s.querySelectorAll('[data-st]').forEach(x => x.lastElementChild.outerHTML = radio(x === b)); });
    };
    s.querySelector('#ls').onchange = () => load(s.querySelector('#q').value.trim());
    s.querySelector('#q').oninput = debounce(e => load(e.target.value.trim()), 300); load('');
    s.querySelector('[data-ok]').onclick = async e => {
      if (!pick) return toast("O'quvchini tanlang", true);
      const body = { studentId: pick, startDate: s.querySelector('#dt').value };
      try { await api(`${G(g.id)}/members`, { method: 'POST', body }); close(); toast("Guruhga qo'shildi"); refresh(); }
      catch (err) { if (err.status === 409 && confirm(`${err.message}\nBaribir qo'shilsinmi?`)) { await api(`${G(g.id)}/members`, { method: 'POST', body: { ...body, force: true } }).then(() => { close(); toast("Qo'shildi"); refresh(); }, x => toast(x.message, true)); } else toast(err.message, true); }
    };
  }, 714);
}

// ── J-GroupEdit: guruh qo'shish / tahrirlash ───────────────────────────────
const addMonths = (d, n) => { const x = new Date(d || iso()); x.setMonth(x.getMonth() + n); return iso(x); };
// «Qaysi sanadan?» chegaralari: guruh ma'lumotidagi schedule { lockedUntil, canBackdate } (server baribir tekshiradi)
export function scheduleBounds(info) {
  const lockedUntil = info?.lockedUntil || '';
  let min = '';
  if (lockedUntil) { const x = new Date(`${lockedUntil}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); min = x.toISOString().slice(0, 10); }
  const canBackdate = info ? !!info.canBackdate : ['admin', 'boshliq'].includes(store.cab);
  if (!canBackdate) min = iso();
  return { lockedUntil, min, canBackdate };
}
async function groupForm(g = {}, sched = null) {
  const sb = scheduleBounds(sched);
  const set = (await groupsList()).settings || {};
  const emp = (store.state.hrEmployees || []).filter(e => e.status !== 'inactive');
  const tch = (emp.length ? emp.filter(e => /oqituvchi|teacher|yordamchi|head|ustoz/i.test(e.role || e.position || '')) : store.state.teachers || []).map(e => [e.id, e.name]);
  return `${field('Nomi', 'id="nm" maxlength="40" placeholder="A-4"', g.name || '')}${select('Kurs', (set.courses || []).filter(c => !c.archived || c.id === g.courseId).map(c => [c.id, c.name]), g.courseId || '', 'id="cr"')}
    ${select("O'qituvchi", [['', '—'], ...tch], g.teacherId || '', 'id="tc"')}${select('Ikkinchi ustoz', [['', '—'], ...tch], g.secondTeacherId || '', 'id="t2"')}
    <div class="grid2">${select('Kunlar', [['toq', 'Toq kunlar'], ['juft', 'Juft kunlar'], ['daily', 'Har kuni']], g.days || 'toq', 'id="dy"')}${field('Boshlanish vaqti', `id="tm" type="time" value="${esc(g.timeStart || '14:00')}"`)}</div>
    ${g.id ? `<div data-eff hidden>${field('Qaysi sanadan?', `id="ef" type="date" value="${iso()}" max="${iso()}"${sb.min ? ` min="${sb.min}"` : ''}${sb.canBackdate ? '' : ' readonly'}`)}<div style="font-size:12px;color:${C.muted};line-height:1.4;margin-top:4px">Yangi dars kunlari shu sanadan amal qiladi. Shu sanagacha bo'lgan davomat va ustoz maoshi avvalgi kunlar bo'yicha saqlanadi.${sb.canBackdate ? '' : " O'tgan sanani faqat admin yoki boshliq tanlay oladi."}${sb.lockedUntil ? ` ${dateLabel(sb.lockedUntil)} gacha maosh tasdiqlangan — eng erta ${dateLabel(sb.min)}.` : ''}</div><div data-effw hidden style="font-size:12.5px;color:#9A3412;font-weight:600;line-height:1.4;margin-top:6px"></div></div>` : ''}
    <div class="grid2">${select('Dars davomiyligi', [60, 75, 90, 120, 150, 180].map(n => [String(n), n + ' daqiqa']), String(g.duration || 90), 'id="du"')}${select('Xona', [['', '—'], ...(set.rooms || []).map(r => [r.id, r.name + (r.capacity ? ` (${r.capacity})` : '')])], g.roomId || '', 'id="rm"')}</div>
    ${g.id ? `<input type="hidden" id="tl" value="${esc(g.telegramLink || '')}">` : `<div class="chips" style="flex:none">${['09:00', '10:30', '14:00', '15:30', '17:00'].map(t => `<button type="button" class="chip" data-slot="${t}">${t}</button>`).join('')}</div>
    ${field('Telegram havola (majburiy)', 'id="tl" inputmode="url" placeholder="https://t.me/..."', g.telegramLink || '')}`}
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
// Dars kunlari tarixi: tahrirda kunlar o'zgarsa «Qaysi sanadan?» (standart: bugun; kelajak — yo'q; o'tgan sana — ogohlantirish)
const normWd = list => (list || []).map(Number).sort((a, b) => a - b).join();
function effectiveOf(el, prev, days) {
  const changed = Boolean(prev?.id) && normWd(DW[days] || prev.weekdays) !== normWd(prev.weekdays);
  const from = el.querySelector('#ef')?.value || '';
  return { changed, from, past: changed && !!from && from < iso() };
}
export function wireEffective(el, prev, daysOf) {
  const box = el.querySelector('[data-eff]'); if (!box) return;
  const upd = () => { const e = effectiveOf(el, prev, daysOf()); box.hidden = !e.changed; const w = box.querySelector('[data-effw]'); w.hidden = !e.past;
    w.textContent = e.past ? `O'tgan sana: ${dateLabel(e.from)} dan keyingi davomat va ustoz maoshi yangi kunlar bo'yicha qayta hisoblanadi` : ''; };
  el.querySelectorAll('#dy, #ef').forEach(i => i.addEventListener('change', upd)); upd();
}
export function effectiveBody(el, prev, days) {
  const e = effectiveOf(el, prev, days);
  if (!e.changed) return {};
  if (!e.from || e.from > iso()) { toast("«Qaysi sanadan?» — bugun yoki o'tgan sanani tanlang", true); return null; }
  const sb = scheduleBounds(prev?.schedule);
  if (e.from < iso() && !sb.canBackdate) { toast("O'tgan sanani faqat admin yoki boshliq tanlay oladi", true); return null; }
  if (sb.min && e.from < sb.min) { toast(`${dateLabel(sb.lockedUntil)} gacha maosh tasdiqlangan — eng erta ${dateLabel(sb.min)}`, true); return null; }
  if (e.past && !confirm(`Dars kunlari ${dateLabel(e.from)} dan o'zgaradi (o'tgan sana). Shu kundan boshlab davomat va ustoz maoshi yangi kunlar bo'yicha qayta hisoblanadi. Davom etilsinmi?`)) return null;
  return { effectiveFrom: e.from };
}
async function saveGroup(el, id, prev = null) {
  const group = readForm(el);
  const eff = id ? effectiveBody(el, prev, group.days) : {};
  if (!eff) return;
  const call = force => api(id ? G(id) : '/api/groups', { method: id ? 'PUT' : 'POST', body: { group, force, ...eff } });
  try { let r; try { r = await call(false); } catch (e) { if (e.status === 409 && confirm(`${e.message}\nBaribir saqlansinmi?`)) r = await call(true); else throw e; }
    const warn = (r.warnings || []).filter(w => !/Telegram havolasi/.test(w));
    dropCache('groups'); toast(id ? ['Saqlandi', ...warn].join('. ') : 'Guruh yaratildi'); go(`/group/${encodeURIComponent(r.group?.id || id)}`, true);
  } catch (e) { toast(e.message, true); }
}
// ── J2-GroupCreate: «Yangi guruh» — ixcham qatorlar (xona/vaqt/ustoz/Telegram), band slotlar kulrang
const SLOTS = ['09:00', '10:30', '14:00', '15:30', '17:00'];
const DW = { toq: [1, 3, 5], juft: [2, 4, 6], daily: [1, 2, 3, 4, 5, 6] };
const tmin = t => t ? Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5)) : 0;
function busy(groups, { days, timeStart, duration, roomId, teacherId }) {
  const wd = DW[days] || []; const a = tmin(timeStart), b = a + (Number(duration) || 90);
  return groups.filter(x => x.status !== 'finished' && !x.archived && (x.weekdays || DW[x.days] || []).some(d => wd.includes(d)) && tmin(x.timeStart) < b && a < tmin(x.timeStart) + (x.duration || 90))
    .reduce((o, x) => { if (x.roomId) o.rooms.add(x.roomId); if (x.teacherId) o.teachers.add(x.teacherId); if (x.secondTeacherId) o.teachers.add(x.secondTeacherId); if (roomId && x.roomId === roomId || teacherId && x.teacherId === teacherId) o.hit = true; return o; }, { rooms: new Set(), teachers: new Set(), hit: false });
}
// Yangi guruh nomi: shu kursdagi guruhlar harfi + keyingi raqam (A10 → A11); foydalanuvchi o'zgartirishi mumkin
function nextName(groups, courseId) {
  const same = groups.filter(x => x.courseId === courseId && /^[A-Za-z]+-?\d+$/.test(x.name || ''));
  if (!same.length) return '';
  const pre = same[0].name.match(/^[A-Za-z]+-?/)[0];
  return pre + (Math.max(...same.map(x => Number(x.name.match(/\d+$/)[0]))) + 1);
}
route('/groups/new', async () => {
  const L = await groupsList(); const set = L.settings || {}; const groups = L.groups || [];
  const emp = (store.state.hrEmployees || []).filter(e => e.status !== 'inactive');
  const tch = (emp.length ? emp.filter(e => /oqituvchi|teacher|yordamchi|head|ustoz/i.test(e.role || e.position || '')) : store.state.teachers || []).map(e => [e.id, e.name]);
  const rooms = (set.rooms || []).filter(r => !r.archived);
  const rw = (label, sub, ctl) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${label}${sub ? `<div style="font-size:11.5px;color:#4A5873" ${sub}></div>` : ''}</span>${ctl}</div>`;
  const ctl = 'border:0;outline:0;background:transparent;font:inherit;font-weight:700;color:#16233B;text-align:right;text-align-last:right;-webkit-appearance:none;appearance:none;padding:0;font-variant-numeric:tabular-nums';
  const sel = (id, opts, v) => `<b style="white-space:nowrap;display:flex;align-items:center;gap:2px"><select id="${id}" style="${ctl};max-width:190px">${opts.map(([k, l]) => `<option value="${esc(k)}" ${String(k) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select> ▾</b>`;
  const inp = (id, attrs) => `<input id="${id}" ${attrs} style="${ctl};min-width:0;width:180px">`;
  const today = iso();
  const courses = (set.courses || []).filter(c => !c.archived); const crs0 = courses[0]?.id || '';
  const html = `<style>.scr{gap:12px} section.g > div:last-child{border-bottom:none!important}</style>${subhead('Telegram havola majburiy', 'Yangi guruh', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <section class="g j2c" style="border-radius:20px;padding:14px">
      ${rw('Xona', 'data-rooms', sel('rm', [['', '—'], ...rooms.map(r => [r.id, r.name])], rooms[0]?.id || ''))}
      ${rw('Vaqt', 'data-slots', `<b style="white-space:nowrap;display:flex;align-items:center;gap:2px"><input id="tm" type="time" value="14:00" style="${ctl};width:76px"> ▾</b>`)}
      ${rw('Ustoz', '', sel('tc', [['', '—'], ...tch], tch[0]?.[0] || ''))}
      ${rw('Telegram guruh', '', inp('tl', 'inputmode="url" placeholder="t.me/… (majburiy)"'))}
    </section>
    <section class="g" style="border-radius:20px;padding:14px;background:rgba(194,65,12,.08)"><div data-warn style="font-size:12.5px;color:#9A3412;font-weight:600">⚠ Band slotlar kulrang · xona, vaqt yoki ustoz toʻqnashsa ochib boʻlmaydi</div></section>
    <button type="button" data-ok style="display:block;width:100%;text-align:center;padding:12px;border-radius:14px;border:0;background:${C.brand};color:#fff;font-weight:700;font-size:13.5px">Ochish</button>
    <div style="font-size:13px;font-weight:700;color:${C.muted};margin-top:8px">Qo'shimcha (avtomatik to'ldirilgan)</div>
    <section class="g j2c" style="border-radius:20px;padding:14px">
      ${rw('Nomi', '', inp('nm', `maxlength="40" placeholder="A-4" value="${esc(nextName(groups, crs0))}"`))}
      ${rw('Kurs', '', sel('cr', courses.map(c => [c.id, c.name]), crs0))}
      ${rw('Kunlar', '', sel('dy', [['toq', 'Toq kunlar'], ['juft', 'Juft kunlar'], ['daily', 'Har kuni']], 'toq'))}
      ${rw('Dars davomiyligi', '', sel('du', [60, 75, 90, 120, 150, 180].map(n => [String(n), n + ' daqiqa']), '90'))}
      ${rw('Ikkinchi ustoz', '', sel('t2', [['', '—'], ...tch], ''))}
      ${rw('Boshlanish sanasi', '', `<b><input id="sd" type="date" value="${today}" style="${ctl};width:130px"></b>`)}
      ${rw('Tugash sanasi', '', `<b><input id="ed" type="date" value="${addMonths(today, 8)}" style="${ctl};width:130px"></b>`)}
      ${rw('Teglar', '', inp('tg', 'placeholder="vergul bilan"'))}
    </section>`;
  return { nobar: true, html, mount(el) {
    const v = id => el.querySelector('#' + id).value;
    const upd = () => {
      const base = { days: v('dy'), duration: v('du') };
      const fr = busy(groups, { ...base, timeStart: v('tm') });
      const room = rooms.find(r => r.id === v('rm'));
      el.querySelector('[data-rooms]').textContent = `sinflar: ${rooms.filter(r => !fr.rooms.has(r.id)).map(r => r.name.replace(/\D+/g, '') || r.name).join(', ') || '—'}${room?.capacity ? ` · ${room.capacity} oʻrin` : ''}`;
      el.querySelector('[data-slots]').innerHTML = SLOTS.map(t => { const b = busy(groups, { ...base, timeStart: t, roomId: v('rm'), teacherId: v('tc') }).hit; return `<span data-slot="${t}" style="cursor:pointer;${b ? 'color:rgba(74,88,115,.45);text-decoration:line-through' : ''}">${t}</span>`; }).join(' · ');
      el.querySelectorAll('[data-slot]').forEach(x => x.onclick = () => { el.querySelector('#tm').value = x.dataset.slot; upd(); });
      el.querySelector('[data-warn]').style.color = busy(groups, { ...base, timeStart: v('tm'), roomId: v('rm'), teacherId: v('tc') }).hit ? C.bad : '#9A3412';
    };
    ['rm', 'tm', 'tc', 'dy', 'du'].forEach(id => el.querySelector('#' + id).addEventListener('change', upd)); upd();
    let nmTouched = false; el.querySelector('#nm').addEventListener('input', () => { nmTouched = true; });
    el.querySelector('#cr').addEventListener('change', () => { if (!nmTouched) el.querySelector('#nm').value = nextName(groups, v('cr')); });
    el.querySelector('[data-ok]').onclick = () => { const tl = v('tl').trim(); if (tl && !/^https?:\/\//.test(tl)) el.querySelector('#tl').value = 'https://' + tl; saveGroup(el); };
  } };
});
route('/group/:id/edit', async ({ id }) => {
  const d = await api(G(id));
  return { nobar: true, html: `${backhead('Guruh')}<div class="f2">${await groupForm(d.group, d.schedule)}</div>${btn('Saqlash', 'check', 'p', 'data-ok')}${store.cab === 'admin' ? btn("Guruhni o'chirish", 'x', 's', 'data-del') : ''}`,
    mount(el) { wirePlus(el); wireEffective(el, d.group, () => el.querySelector('#dy').value); el.querySelector('[data-ok]').onclick = () => saveGroup(el, id, { ...d.group, schedule: d.schedule });
      el.querySelector('[data-del]') && (el.querySelector('[data-del]').onclick = async () => { if (!confirm(`«${d.group.name}» guruhi o'chirilsinmi?`)) return; try { await api(G(id), { method: 'DELETE' }); dropCache('groups'); toast("O'chirildi"); go('/groups', true); } catch (e) { toast(e.message, true); } }); } };
});

// ── J-GroupSms: guruhga xabar (Eskiz) ──────────────────────────────────────
export function groupSms(g, d) {
  const mem = (d.members || []).filter(x => x.status === 'active');
  const rec = aud => { const seen = new Map(); let miss = 0; for (const m of mem) { const ph = String(aud === 'parent' ? m.parentPhone : m.phone || '').replace(/\D/g, ''); if (ph.length < 9) { miss++; continue; } const r = seen.get(ph) || { phone: ph, names: [] }; r.names.push(m.name.split(' ')[0]); seen.set(ph, r); } return { list: [...seen.values()], miss }; };
  open(`${shead('Guruhga xabar yuborish', `${esc(g.name)} · ${mem.length} talaba`)}<div style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Kimga yuborilsin?<div data-aud style="display:flex;gap:2px;padding:3px;border-radius:15px;background:rgba(22,35,59,.07)">${[['student', "O'quvchilarga"], ['parent', 'Ota-onalarga']].map(([k, l], i) => `<button type="button" data-v="${k}" style="flex:1;height:34px;border:0;border-radius:12px;font-size:13px;font-weight:600;${i === 0 ? `background:#fff;color:${C.navy};box-shadow:0 2px 8px rgba(22,35,59,.10)` : `background:transparent;color:${C.muted}`}">${l}</button>`).join('')}</div><input type="hidden" id="au" value="student"></div>
    ${carea('Xabar matni', 110, 'id="tx" placeholder="Hurmatli {ism}, ..."')}<div data-cnt hidden></div>
    <div style="font-size:12.5px;color:${C.muted};line-height:1.4">{ism} — o'quvchi ismi (umumiy raqamda — barcha farzandlar), {guruh} — guruh nomi. SMS pullik.</div>${foot('Yuborish', false, 'send')}`, (s, close) => {
    const cnt = () => { const r = rec(s.querySelector('#au').value); s.querySelector('[data-cnt]').textContent = `${r.list.length} ta raqam · ${r.miss} ta kontakt yo'q`; };
    s.querySelectorAll('[data-aud] [data-v]').forEach(b => b.onclick = () => { s.querySelector('#au').value = b.dataset.v; s.querySelectorAll('[data-aud] [data-v]').forEach(x => { const on = x === b; x.style.background = on ? '#fff' : 'transparent'; x.style.color = on ? C.navy : C.muted; x.style.boxShadow = on ? '0 2px 8px rgba(22,35,59,.10)' : 'none'; }); cnt(); }); cnt();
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
  }, 544);
}

// ── J-GroupExam ────────────────────────────────────────────────────────────
export function examAdd(g) {
  open(`${shead("Imtihon qo'shish")}${cf('Nomi', '', 'id="nm" placeholder="Masalan: Sentyabr Mock Exam"')}${two(cf('Sana', 'cal', `id="dt" type="date" value="${iso()}"`), cf('Maksimal ball', '', 'id="mx" type="number" value="100"'))}${foot("Qo'shish", false, 'plus')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const title = s.querySelector('#nm').value.trim(); if (!title) return toast('Nomini kiriting', true);
      run(e, () => api(`${G(g.id)}/exams`, { method: 'POST', body: { title, date: s.querySelector('#dt').value, maxScore: Number(s.querySelector('#mx').value) || 100 } }), "Imtihon qo'shildi", close); };
  }, 414);
}
export function examResults(g, ex, mem) {
  const res = Array.isArray(ex.results) ? Object.fromEntries(ex.results.map(r => [r.studentId, r.score])) : (ex.results || {});
  open(`${shead(ex.title || 'Imtihon', `${dateLabel(ex.date)} · maks. ${ex.maxScore || 100}`)}<div style="display:flex;flex-direction:column;gap:8px">${mem.map(m => `<div style="display:flex;align-items:center;gap:10px">${avatar(m.name, 32, { bg: STU_G, src: m.avatarUrl || '' })}<span style="flex:1;font-weight:600">${esc(m.name)}</span><input class="inp" style="width:84px;height:44px" type="number" min="0" max="${ex.maxScore || 100}" data-sc="${esc(m.studentId)}" value="${esc(res[m.studentId] ?? '')}"></div>`).join('')}</div>${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = e => { const results = Object.fromEntries([...s.querySelectorAll('[data-sc]')].filter(i => i.value !== '').map(i => [i.dataset.sc, Number(i.value)]));
      run(e, () => api(`${G(g.id)}/exams/${encodeURIComponent(ex.id)}/results`, { method: 'PUT', body: { results } }), 'Natijalar saqlandi', close); };
  });
}

// ── J-GroupGrade ───────────────────────────────────────────────────────────
const lastLesson = g => { const wd = g.weekdays || []; for (let i = 0; i < 8; i++) { const d = new Date(); d.setDate(d.getDate() - i); const w = d.getDay() || 7; if (!wd.length || wd.includes(w)) return iso(d); } return iso(); };
export function gradeSheet(g, m, date = lastLesson(g)) {
  const cur = (store.extra.gmarks || []).find(x => x.studentId === m.studentId && x.date === date);
  const sc = (id, l, v) => cpick(l, [['', '—'], ...[5, 4, 3, 2, 1].map(n => [String(n), String(n)])], cur ? String(v ?? '') : '5', `id="${id}"`);
  open(`${shead(`${m.name} — ${dm(date)}`)}<input type="hidden" id="dt" value="${date}">${two(sc('hw', 'Uy vazifasi', cur?.homework), sc('ac', 'Darsdagi faollik', cur?.activity))}${cf('Izoh (ixtiyoriy)', '', 'id="nt"', cur?.note || '')}${foot()}`, (s, close) => {
    const st = {}; const rd = () => { st.hw = Number(s.querySelector('#hw').value) || 0; st.ac = Number(s.querySelector('#ac').value) || 0; };
    s.querySelector('[data-ok]').onclick = e => { rd(); if (!st.hw && !st.ac) return toast('Bahoni tanlang', true);
      run(e, () => api(`${G(g.id)}/grades`, { method: 'PUT', body: { studentId: m.studentId, date: s.querySelector('#dt').value, homework: st.hw || null, activity: st.ac || null, note: s.querySelector('#nt').value.trim() } }), 'Baho saqlandi', close); };
  }, 384);
}

// ── J-GroupMaterial ────────────────────────────────────────────────────────
export function materialAdd(g) {
  open(`${shead("Material qo'shish")}${two(cpick('Turi', MAT_KINDS, 'homework', 'id="kd"'), cf('Topshirish sanasi', 'cal', 'id="dd" type="date"'))}${cf('Nomi', '', 'id="nm" placeholder="Masalan: 5-dars — Present Simple"')}
    ${cf('Havola (YouTube, Google Drive va h.k.)', '', 'id="ur" type="url" placeholder="https://..."')}
    <label style="flex:none;height:70px;box-sizing:border-box;border-radius:18px;border:2px dashed rgba(39,81,159,.35);background:rgba(39,81,159,.05);color:${C.brand};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;font-size:14px;font-weight:700;cursor:pointer;text-align:center"><span data-fn>yoki fayl yuklang</span><span style="font-size:12px;color:${C.muted};font-weight:500">PDF, video, rasm — 50 MB gacha</span><input type="file" id="fl" hidden></label>
    ${carea('Tavsif (ixtiyoriy)', 60, 'id="ds"')}${foot()}`, (s, close) => {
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
  }, 694);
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
  // Kanvas J-GroupFilter: 2 ustunli Kurs/Teg, sanalar, «Mahkamlangan» kartasi, rangli asboblar, ikki tugma
  const tl = (ic, c, b) => `<div aria-hidden="true" style="width:34px;height:34px;border-radius:11px;background:${b};color:${c};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(ic, 17)}</div>`;
  const TOOLS = [['clock', '#0E7490', 'rgba(14,116,144,0.12)', 'Dars soatlari', 'hrs'], ['wallet', C.ok, T.ok, 'Guruhlar maoshi', '#/salary'], ['send', C.brand, T.brand, 'Xabar yuborish nazorati', 'dlv'], ['file', C.warn, T.warn, 'Xonalar bandligi', '#/rooms'], ['grid', C.navy, T.grey, 'Kurslar', 'set']];
  const trow = ([ic, c, b, t, h], last) => { const inner = `${tl(ic, c, b)}<div class="m"><div class="tt">${esc(t)}</div><div class="ss"></div></div>${chev()}`; const st = `display:flex;align-items:center;gap:12px;padding:10px 0;${last ? '' : 'border-bottom:1px solid rgba(22,35,59,.07);'}color:${C.navy};width:100%;text-align:left;background:none;border-left:0;border-right:0;border-top:0`; return h.startsWith('#') ? `<a class="row" href="${h}" style="${st}">${inner}</a>` : `<button type="button" class="row" data-${h} style="${st}">${inner}</button>`; };
  open(`${shead('Filtrlar')}${two(cpick('Kurs', [['', 'Barcha kurslar'], ...(d.settings?.courses || []).map(c => [c.id, c.name])], f.course || '', 'id="cr"'), cpick('Teg', [['', 'Barcha teglar'], ...tags.map(t => [t, t])], f.tag || '', 'id="tg"'))}
    ${two(cf('Boshlanish (dan)', 'cal', `id="fr" type="date" value="${esc(f.from || '')}"`), cf('Tugash (gacha)', 'cal', `id="to" type="date" value="${esc(f.to || '')}"`))}
    <label class="g" style="border-radius:20px;padding:6px 14px;display:flex;align-items:center;gap:12px;cursor:pointer;flex:none"><span style="display:flex;align-items:center;gap:12px;padding:10px 0;flex:1;min-width:0">${tl('flag', C.brand, T.brand)}<span style="font-size:15px;font-weight:600">Mahkamlangan guruhlar tepada</span></span><input type="checkbox" class="tgl" id="pn" ${f.pinTop !== false ? 'checked' : ''}></label>
    ${can() ? `<div style="font-size:13px;font-weight:700;color:${C.muted}">Asboblar</div><div class="g" style="border-radius:20px;padding:4px 14px;display:flex;flex-direction:column;gap:0;flex:none">${TOOLS.map((x, i) => trow(x, i === TOOLS.length - 1)).join('')}</div>` : ''}
    <div style="display:flex;gap:10px;flex:none"><button type="button" data-clr style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:rgba(255,255,255,.75);color:${C.navy};border:1px solid rgba(22,35,59,.10)">Filtrlarni tozalash</button><button type="button" data-ok style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:${C.brand};color:#fff;border:0;box-shadow:0 8px 20px rgba(39,81,159,.30)">Qo'llash</button></div>`, (s, close) => {
      s.querySelectorAll('a.row').forEach(a => a.addEventListener('click', close));
      s.querySelector('[data-imp]') && (s.querySelector('[data-imp]').onclick = () => { close(); importSheet(); });
      s.querySelector('[data-hrs]') && (s.querySelector('[data-hrs]').onclick = () => { close(); hoursSheet(); });
      s.querySelector('[data-dlv]') && (s.querySelector('[data-dlv]').onclick = () => { close(); deliveriesSheet(); });
      s.querySelector('[data-set]') && (s.querySelector('[data-set]').onclick = () => { close(); settingsSheet(d.settings || {}); });
      s.querySelector('[data-clr]').onclick = () => { localStorage.removeItem('jm_grp_filter'); close(); refresh(); };
      s.querySelector('[data-ok]').onclick = () => { localStorage.setItem('jm_grp_filter', JSON.stringify({ course: s.querySelector('#cr').value, tag: s.querySelector('#tg').value, from: s.querySelector('#fr').value, to: s.querySelector('#to').value, pinTop: s.querySelector('#pn').checked })); close(); refresh(); };
  }, 754);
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
  sheet(`<h3>Kurslar va xonalar</h3>${card(sect('Kurslar') + (set.courses || []).filter(c => !c.archived).map(c => kv(c.name, '')).join(''), '', 'gap:6px')}${card(sect('Xonalar') + (set.rooms || []).map(r => kv(r.name, r.capacity ? r.capacity + ' joy' : '—')).join(''), '', 'gap:6px')}<div style="font-size:12.5px;color:${C.muted}">O'zgartirish — CRM kompyuter versiyasida.</div>`);
}
