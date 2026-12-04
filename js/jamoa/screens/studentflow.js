// O'quvchi tablari va amallari: J-StuAttendance, StuLeadHistory, StuCalls, StuSms, StuReceipts, StudentActions,
// StudentArchive, StudentFilter, StudentBulk (+ qarzdorlik, qaytarish, guruhga qo'shish) — /api/students API bilan
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, iso, debounce, monthKey, monthName } from '../core.js';
import { backhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, STU_G } from '../ui.js';

const S = id => `/api/students/${encodeURIComponent(id)}`;
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const key32 = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const foot = (ok = 'Saqlash', kind = 'p') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, kind === 'd' ? 'x' : 'check', kind, 'data-ok')}</div>`;
const shead = (s, title, sub = '') => `<div style="display:flex;align-items:center;gap:10px">${avatar(s.name, 40, { bg: STU_G, src: s.avatarUrl || '' })}<div style="flex:1"><div style="font-size:12px;color:${C.muted}">Talaba</div><div style="font-weight:700">${esc(s.name)}</div></div></div><h3 style="margin-top:6px">${esc(title)}</h3>${sub ? `<div style="font-size:13px;color:${C.muted}">${sub}</div>` : ''}`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }
const cashHeaders = () => ({ 'X-Cash-Actor-Id': store.user?.id || '', 'Idempotency-Key': crypto.randomUUID() });
const empt = t => `<div style="font-size:13px;color:${C.muted}">${t}</div>`;
const more = (n, t) => n ? `<button type="button" class="btn s sm" data-more="${esc(n)}" style="align-self:center">${t} →</button>` : '';

// ── Tablar ─────────────────────────────────────────────────────────────────
export const TABS = [['main', 'Guruhlar'], ['notes', 'Izohlar'], ['att', 'Davomat'], ['pay', "To'lovlar"], ['lead', 'Lid tarixi'], ['calls', "Qo'ng'iroqlar"], ['sms', 'SMS'], ['hist', 'Tarix']];

// J-StuAttendance — oyma-oy taqvim (CRM profil davomati)
const ATT_C = { present: ['#15803D', 'rgba(21,128,61,.16)', 'Keldi'], late: ['#B45309', 'rgba(180,83,9,.16)', 'Kechikdi'], absent: ['#DC2626', 'rgba(220,38,38,.14)', 'Kelmadi'], excused: ['#0E7490', 'rgba(14,116,144,.14)', 'Sababli'], unmarked: ['#4B5870', 'rgba(22,35,59,.08)', 'Belgilanmagan'], future: ['#94A3B8', 'transparent', 'Kelgusi'] };
export async function attTab(id, mk) {
  const d = await api(`${S(id)}?month=${mk}`).catch(() => api(S(id)));
  const [y, m] = mk.split('-').map(Number); const days = new Date(y, m, 0).getDate();
  const prev = iso(new Date(y, m - 2, 1)).slice(0, 7), next = iso(new Date(y, m, 1)).slice(0, 7);
  const nav = `<div style="display:flex;align-items:center;justify-content:space-between"><button type="button" class="ib g" data-mon="${prev}" aria-label="Oldingi oy">${svg('back', 18)}</button><b>Oy · ${esc(monthName(m - 1))} ${y}</b><button type="button" class="ib g" data-mon="${next}" aria-label="Keyingi oy" ${next > monthKey() ? 'disabled' : ''}>${svg('right', 18)}</button></div>`;
  const gs = (d.groups || []).filter(g => g.attendance);
  if (!gs.length) return nav + card(empt("Bu oyda guruh darslari yo'q"));
  return nav + gs.map(g => {
    const a = g.attendance; const by = Object.fromEntries((a.lessons || []).map(l => [Number(l.date.slice(8, 10)), l.status]));
    const cells = Array.from({ length: days }, (_, i) => { const st = by[i + 1]; const c = ATT_C[st]; return `<div style="aspect-ratio:1;border-radius:10px;display:grid;place-items:center;font-size:12.5px;font-weight:700;background:${c ? c[1] : 'transparent'};color:${c ? c[0] : 'rgba(22,35,59,.3)'};${st === 'future' ? 'border:1.5px dashed rgba(22,35,59,.18)' : ''}">${i + 1}</div>`; }).join('');
    const k = a.counts || {};
    return card(`<div style="display:flex;justify-content:space-between;align-items:center"><b>${esc(g.name)}</b>${a.percentage != null ? pill(Math.round(a.percentage) + '%', a.percentage >= 80 ? C.ok : C.warn, a.percentage >= 80 ? T.ok : T.warn) : ''}</div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px">${cells}</div>
      <div style="display:flex;gap:12px;flex-wrap:wrap;font-size:12.5px">${['present', 'late', 'absent', 'excused'].map(s => `<span style="display:inline-flex;align-items:center;gap:5px"><i style="width:10px;height:10px;border-radius:3px;background:${ATT_C[s][0]}"></i>${ATT_C[s][2]} <b>${k[s] || 0}</b></span>`).join('')}</div>`, '', 'gap:10px');
  }).join('');
}

// J-StuLeadHistory, StuCalls, StuSms — sahifalanadigan ro'yxatlar
const pageQ = before => before ? `?before=${encodeURIComponent(before)}` : '';
export async function leadTab(id, before) {
  const r = await api(`${S(id)}/lead-history${pageQ(before)}`).catch(e => ({ error: e.message, items: [] }));
  if (r.error) return card(empt(esc(r.error)));
  if (r.relation === 'not-linked' && !r.items?.length) return card(empt("Bu o'quvchi lid bilan bog'lanmagan"));
  return card(`<div style="display:flex;flex-direction:column;gap:0">${(r.items || []).map((e, i, a) => `<div style="display:flex;gap:12px"><div style="display:flex;flex-direction:column;align-items:center"><i style="width:12px;height:12px;border-radius:6px;background:${i ? C.brand : C.ok};margin-top:4px"></i>${i < a.length - 1 ? '<i style="flex:1;width:2px;background:rgba(39,81,159,.2)"></i>' : ''}</div><div style="padding-bottom:14px"><div style="font-weight:700">${esc(e.title || e.label || e.statusLabel || e.text || e.status || e.kind || 'Hodisa')}</div><div style="font-size:12.5px;color:${C.muted}">${[dateLabel(e.at || e.createdAt || e.date), e.actor || e.author || e.managerName].filter(Boolean).map(esc).join(' · ')}</div></div></div>`).join('') || empt("Yozuv yo'q")}</div>${more(r.nextBefore, 'Oldingi lid yozuvlari')}`, '', 'gap:8px');
}
export async function callsTab(id, before) {
  const r = await api(`${S(id)}/calls${pageQ(before)}`).catch(e => ({ error: e.message, items: [] }));
  if (r.error) return card(empt(esc(r.error)));
  const dur = s => `${Math.floor((s || 0) / 60)}:${String(Math.round((s || 0) % 60)).padStart(2, '0')}`;
  return card((r.items || []).map(c => `<div style="display:flex;align-items:center;gap:10px;padding:8px 0">${tile('phone', c.duration ? C.ok : C.bad, c.duration ? T.ok : T.bad, 36)}<div style="flex:1"><div style="font-weight:600">${dateLabel(c.createdAt || c.at)}</div><div style="font-size:12px;color:${C.muted}">${esc([c.uploadedBy || c.actor || c.managerName, c.direction === 'in' ? 'kiruvchi' : c.duration ? 'chiquvchi' : 'javob bermadi'].filter(Boolean).join(' · '))}</div></div><b>${dur(c.duration)}</b></div>`).join('') || empt(r.relation === 'not-linked' ? "Lid bilan bog'lanmagan — qo'ng'iroqlar yo'q" : "Qo'ng'iroq yozuvlari yo'q"), 'tight') + more(r.nextBefore, "Oldingi qo'ng'iroqlar");
}
export async function smsTab(id, before) {
  const r = await api(`${S(id)}/sms${pageQ(before)}`).catch(e => ({ error: e.message, items: [] }));
  if (r.error) return card(empt(esc(r.error)));
  return card((r.items || []).map(x => row(tile('sms', C.brand, T.brand, 34), x.title || (x.groupName ? `Guruh SMS · ${x.groupName}` : 'SMS'), [dateLabel(x.createdAt || x.at), x.text ? `«${String(x.text).slice(0, 60)}»` : ''].filter(Boolean).join(' · '))).join('') || empt("SMS yuborilmagan"), 'tight') + more(r.nextBefore, 'Oldingi SMS hodisalari');
}

// ── J-StudentActions ───────────────────────────────────────────────────────
export function studentActions(id, d) {
  const s = d.student || {}; const perm = d.permissions || {}; const mgr = ['admin', 'rop'].includes(store.cab);
  const items = [
    mgr ? ['note', 'Talabani tahrirlash', 'edit', C.brand, T.brand] : null,
    mgr ? ['users', "Guruhga qo'shish", 'grp', C.vio, T.vio] : null,
    perm.canTakePayment ? ['wallet', "To'lov qo'shish", 'pay', C.ok, T.ok] : null,
    perm.canManualDebit ? ['alert', 'Qarzdorlikka kiritish', 'debt', C.warn, T.warn] : null,
    perm.canRequestRefund ? ['coin', "To'lovni qaytarish", 'ref', C.bad, T.bad] : null,
    perm.canRequestRefund ? ['clock', "Qaytarish so'rovlari", `#/student/${encodeURIComponent(id)}/refunds`, C.warn, T.warn] : null,
    mgr ? ['mobile', 'Ilovaga kirish (platforma)', 'app', C.vio, T.vio] : null,
    perm.canViewReceipts ? ['file', 'Cheklar va PDF', `#/student/${encodeURIComponent(id)}/receipts`, C.brand, T.brand] : null,
    perm.canWriteNotes ? ['bell', 'Eslatmalar', 'rem', C.vio, T.vio] : null,
    perm.canArchive ? ['box', "Guruh a'zoligini arxivlash", 'arc', C.bad, T.bad] : null
  ].filter(Boolean);
  sheet(`<div style="display:flex;align-items:center;gap:12px">${avatar(s.name, 48, { bg: STU_G, src: s.avatarUrl || '' })}<div><div style="font-size:12px;color:${C.muted}">Amallar</div><div style="font-weight:700;font-size:16px">${esc(s.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc([s.serialCode || s.code ? 'ID ' + (s.serialCode || s.code) : '', (d.groups || []).map(g => g.name).join(', ') || 'Guruhsiz', [...new Set((d.groups || []).map(g => g.course).filter(Boolean))].join(', ')].filter(Boolean).join(' · '))}</div></div></div>
    ${card(items.map(([ic, t, a, c, b]) => row(tile(ic, c, b, 36), t, '', chev(), a.startsWith('#') ? a : '', a.startsWith('#') ? '' : `data-a="${a}"`)).join(''), 'tight')}`, {
    onMount: (sh, close) => {
      sh.querySelectorAll('a.row').forEach(a => a.addEventListener('click', close));
      sh.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
        close(); const a = b.dataset.a;
        if (a === 'pay') { const { payFlow } = await import('./students.js'); return payFlow(id); }
        if (a === 'edit') return (await import('./students.js')).editSheet(id, d);
        if (a === 'app') return (await import('./finalflow.js')).appLogin(id, d.student?.name);
        ({ grp: addToGroup, debt: debitSheet, ref: refundSheet, rem: reminderSheet, arc: archiveSheet })[a](id, d);
      });
    }
  });
}
async function addToGroup(id, d) {
  const o = await api('/api/students/options').catch(() => ({ groups: [] }));
  const mine = new Set((d.groups || []).map(g => g.id));
  const gs = (o.groups || []).filter(g => !g.archived && !mine.has(g.id));
  if (!gs.length) return toast("Qo'shish uchun ochiq guruh yo'q", true);
  open(`${shead(d.student, "Guruhga qo'shish")}${select('Guruh', gs.map(g => [g.id, `${g.name} · ${g.timeStart || ''}`]), gs[0].id, 'id="gr"')}${field('Sanadan boshlab', `id="dt" type="date" value="${iso()}"`)}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const gid = s.querySelector('#gr').value, body = { studentId: id, startDate: s.querySelector('#dt').value };
      const cb = e.currentTarget; cb.disabled = true;
      try { await api(`/api/groups/${encodeURIComponent(gid)}/members`, { method: 'POST', body }); close(); toast("Guruhga qo'shildi"); refresh(); }
      catch (err) { if (err.status === 409 && confirm(`${err.message}\nBaribir qo'shilsinmi?`)) { try { await api(`/api/groups/${encodeURIComponent(gid)}/members`, { method: 'POST', body: { ...body, force: true } }); close(); toast("Qo'shildi"); refresh(); } catch (x) { toast(x.message, true); } } else toast(err.message, true); cb.disabled = false; }
    };
  });
}
function memberships(d) { return (d.groups || []).flatMap(g => (g.memberships || []).filter(m => m.status !== 'archived').map(m => ({ g, m }))); }
function debitSheet(id, d) {
  const ms = memberships(d); if (!ms.length) return toast("Talaba guruhda emas", true);
  open(`${shead(d.student, 'Qarzdorlikka kiritish', "Qo'shimcha hisob (kitob, imtihon va h.k.) balansdan yechiladi")}${select('Guruh', ms.map(({ g, m }) => [m.id, g.name]), ms[0].m.id, 'id="mm"')}${field("Summa (so'm)", 'id="am" type="number" inputmode="numeric"')}${field('Sana', `id="dt" type="date" value="${d.today || iso()}" max="${d.today || iso()}"`)}${field('Sababi', 'id="rs" placeholder="Masalan: kitob"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const x = ms.find(v => v.m.id === s.querySelector('#mm').value); const amount = Number(s.querySelector('#am').value); const reason = s.querySelector('#rs').value.trim();
      if (!(amount >= 1000)) return toast('Summani kiriting (kamida 1 000)', true); if (!reason) return toast('Sababini yozing', true);
      const cb = e.currentTarget; cb.disabled = true;
      try { await api(`${S(id)}/debits`, { method: 'POST', headers: cashHeaders(), body: { groupId: x.g.id, memberId: x.m.id, amount, date: s.querySelector('#dt').value, reason } }); close(); toast('Qarzdorlik kiritildi'); refresh(); }
      catch (err) { toast(err.message, true); cb.disabled = false; }
    };
  });
}
async function refundSheet(id, d) {
  const o = await api(`${S(id)}/refund-options`).catch(e => ({ error: e.message }));
  if (o.error) return toast(o.error, true);
  const ps = (o.payments || []).filter(p => p.remaining > 0); const reqs = o.requests || [];
  open(`${shead(d.student, "To'lovni qaytarish")}${reqs.length ? card(sect("So'rovlar") + reqs.slice(0, 5).map(r => kv(`${fmt(r.amount)} · ${r.reason || ''}`, r.state === 'pending' ? 'Kutilmoqda' : r.state === 'approved' ? 'Tasdiqlandi' : r.state === 'rejected' ? 'Rad etildi' : r.state, r.state === 'approved' ? C.ok : r.state === 'rejected' ? C.bad : C.warn)).join(''), '', 'gap:6px') : ''}
    ${ps.length ? `${select("Qaysi to'lov", ps.map(p => [p.id, `${dateLabel(p.date)} · ${p.groupName || ''} · ${fmt(p.remaining)}`]), ps[0].id, 'id="py"')}${field("Qaytariladigan summa", 'id="am" type="number" inputmode="numeric"', ps[0].remaining)}${area('Sababi', 'id="rs" rows="2"')}<div style="font-size:12.5px;color:${C.muted}">So'rov rahbariyat tasdig'idan keyin bajariladi.</div>${foot("So'rov yuborish")}` : `<div class="empty">Qaytarish mumkin bo'lgan to'lov yo'q</div>`}`, (s, close) => {
    s.querySelector('#py') && (s.querySelector('#py').onchange = e => { s.querySelector('#am').value = ps.find(p => p.id === e.target.value)?.remaining || ''; });
    s.querySelector('[data-ok]') && (s.querySelector('[data-ok]').onclick = async e => {
      const amount = Number(s.querySelector('#am').value), reason = s.querySelector('#rs').value.trim();
      if (!(amount > 0)) return toast('Summani kiriting', true); if (!reason) return toast('Sababini yozing', true);
      const cb = e.currentTarget; cb.disabled = true;
      try { await api(`${S(id)}/refund-requests`, { method: 'POST', headers: cashHeaders(), body: { originalPaymentId: s.querySelector('#py').value, amount, reason } }); close(); toast("Qaytarish so'rovi yuborildi"); refresh(); }
      catch (err) { toast(err.message, true); cb.disabled = false; }
    });
  });
}
async function reminderSheet(id, d) {
  const n = await api(`${S(id)}/notes`).catch(() => ({ notes: [] }));
  const list = (n.notes || n.items || []).filter(x => !x.hidden);
  open(`${shead(d.student, 'Eslatmalar')}<div style="display:flex;flex-direction:column;gap:8px">${list.map(x => `<div class="opt" style="flex-direction:column;align-items:flex-start;gap:2px">${esc(x.text || x.body || '')}<small style="font-weight:500;color:${C.muted}">${[x.remindAt || x.dueAt ? dateLabel(x.remindAt || x.dueAt) : '', x.authorName || x.author].filter(Boolean).map(esc).join(' · ')}</small></div>`).join('') || `<div class="empty">Eslatma yo'q</div>`}</div>
    ${area('Yangi eslatma', 'id="tx" rows="2"')}<label class="opt"><input type="checkbox" id="pn" style="width:18px;height:18px"><span>Muhim eslatma (profil tepasida)</span></label>${foot("Qo'shish")}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const text = s.querySelector('#tx').value.trim(); if (!text) return toast('Matnni yozing', true);
      const b = e.currentTarget; b.disabled = true;
      try { const r = await api(`${S(id)}/notes`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { text } }); const note = r.note || r;
        if (s.querySelector('#pn').checked && note?.id) await api(`${S(id)}/notes/${encodeURIComponent(note.id)}`, { method: 'PATCH', body: { expectedRevision: note.revision, pinned: true } }).catch(err => toast(err.message, true));
        close(); toast('Saqlandi'); refresh(); }
      catch (err) { toast(err.message, true); b.disabled = false; }
    };
  });
}
// J-StudentArchive
const REMOVE_REASONS = ["O'qishni tashladi", "Boshqa o'quv markaziga o'tdi", 'Narx qimmatlik qildi', "Vaqt to'g'ri kelmadi", 'Uzoqlik qildi', "O'qishni tugatdi", 'Boshqa'];
function archiveSheet(id, d) {
  const ms = memberships(d).filter(x => x.m.revision); if (!ms.length) return toast("Arxivlanadigan a'zolik yo'q", true);
  open(`${shead(d.student, "Talaba a'zoligini arxivlash")}<div style="font-size:13px;font-weight:700">A'zolik</div><div style="display:flex;flex-direction:column;gap:8px">${ms.map(({ g, m }) => `<label class="opt"><input type="checkbox" data-mem="${esc(m.id)}" checked style="width:18px;height:18px"><span>${esc(g.name)}</span></label>`).join('')}</div>
    ${area('Izoh', 'id="nt" rows="2"')}${select('Sababi', REMOVE_REASONS.map(r => [r, r]), REMOVE_REASONS[0], 'id="rs"')}${field('Sana', `id="dt" type="date" value="${d.today || iso()}" max="${d.today || iso()}"`)}${foot('Arxivlash', 'd')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const pick = ms.filter(x => s.querySelector(`[data-mem="${x.m.id}"]`).checked); if (!pick.length) return toast("A'zolikni tanlang", true);
      const note = s.querySelector('#nt').value.trim(); if (s.querySelector('#rs').value === 'Boshqa' && !note) return toast('«Boshqa» uchun izoh yozing', true);
      const cb = e.currentTarget; cb.disabled = true;
      try { await api(`${S(id)}/archive`, { method: 'POST', body: { reason: s.querySelector('#rs').value, ...(note ? { note } : {}), date: s.querySelector('#dt').value, memberships: pick.map(({ g, m }) => ({ groupId: g.id, memberId: m.id, revision: m.revision })) } }); close(); toast('Arxivlandi'); refresh(); }
      catch (err) { toast(err.message, true); cb.disabled = false; }
    };
  });
}

// ── J-StuReceipts: cheklar va PDF ──────────────────────────────────────────
const METH = { cash: 'Naqd', card: 'Plastik karta', bank: 'Bank', payme: 'Payme', click: 'Click', uzum: 'Uzum', humo: 'Humo', yonda: 'Yonda (2+6)' };
route('/student/:id/receipts', async ({ id }) => {
  const r = await api(`${S(id)}/receipts`).catch(e => ({ error: e.message, items: [] }));
  const items = r.items || [];
  return { nobar: true, html: `${backhead('Cheklar va PDF')}${r.error ? card(empt(esc(r.error))) : items.length ? items.map(x => { const s = x.snapshot || {}; return card(`<div style="display:flex;align-items:center;gap:10px">${tile('file', C.brand, T.brand, 38)}<div style="flex:1"><b>Mavriyat — ichki to'lov cheki</b><div style="font-size:12px;color:${C.muted}">№ ${esc(x.transactionId)}</div></div>${x.voided ? pill('Bekor qilingan', C.bad, T.bad) : ''}</div>
      ${kv('Talaba', s.studentName || '—')}${kv('Guruh', s.groupName || '—')}${kv('Sana', dateLabel(s.paidDate))}${kv('Usul', METH[s.method] || s.method || '—')}${kv('Jami', fmt(s.amount || 0) + " so'm", C.ok)}
      ${x.deliveryAudit ? kv('Yuborish auditi', ({ accepted: 'Yuborildi', failed: 'Yuborilmadi', pending: 'Navbatda', review: 'Qo\'lda tekshirildi' })[x.deliveryAudit.state] || x.deliveryAudit.state) : ''}
      <button type="button" class="btn s sm" data-pdf="${esc(x.id)}">${svg('file', 16)}PDF</button>`, '', 'gap:6px'); }).join('') : card(empt("Chek yo'q"))}`,
    mount(el) {
      el.querySelectorAll('[data-pdf]').forEach(b => b.onclick = async () => {
        try { const res = await api(`${S(id)}/receipts/${encodeURIComponent(b.dataset.pdf)}/pdf`, { raw: true, timeout: 60000 }); const url = URL.createObjectURL(await res.blob()); window.open(url, '_blank'); } catch (e) { toast(e.message, true); }
      });
    } };
});

// ── J-StudentFilter ────────────────────────────────────────────────────────
export async function studentFilterSheet(q, nav) {
  const o = await api('/api/students/options').catch(() => ({}));
  const emp = store.state.hrEmployees || [];
  const tIds = [...new Set((o.groups || []).map(g => g.teacherId).filter(Boolean))];
  const mgrs = store.state.salesManagers || [];
  const B = [['', 'Barcha balanslar'], ['debt', 'Qarzdorlar'], ['zero', "Qarzi yo'qlar"], ['credit', 'Avansdagilar'], ['unknown', 'Aniqlanmagan']];
  sheet(`<h3>Filtrlar</h3>${select('Tarif / loyiha', [['', 'Barcha kurslar'], ...(o.courses || []).map(c => [c.id, c.name])], q.c || '', 'id="fc"')}
    ${select('Guruh', [['', 'Barcha guruhlar'], ...(o.groups || []).filter(g => !g.archived).map(g => [g.id, g.name])], q.g || '', 'id="fg"')}
    ${select('Ustoz', [['', 'Barcha ustozlar'], ...tIds.map(t => [t, emp.find(e => e.id === t)?.name || t])], q.t || '', 'id="ft"')}
    ${store.cab !== 'sales' ? select('Sotuv menejeri', [['', 'Barcha menejerlar'], ...mgrs.map(m => [m.id, m.name])], q.m || '', 'id="fm"') : ''}
    <div style="font-size:13px;font-weight:700">Balans</div><div class="chips" style="flex-wrap:wrap;flex:none">${B.map(([v, l]) => `<button type="button" class="chip ${v === (q.b || '') ? 'on' : ''}" data-bal="${v}">${l}</button>`).join('')}</div>
    <div class="grid2">${btn('Tozalash', '', 's', 'data-clr')}${btn("Qo'llash", 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      let bal = q.b || ''; s.querySelectorAll('[data-bal]').forEach(b => b.onclick = () => { bal = b.dataset.bal; s.querySelectorAll('[data-bal]').forEach(x => x.classList.toggle('on', x === b)); });
      s.querySelector('[data-clr]').onclick = () => { close(); nav({ c: '', g: '', t: '', m: '', b: '', p: '' }); };
      s.querySelector('[data-ok]').onclick = () => { close(); nav({ c: s.querySelector('#fc').value, g: s.querySelector('#fg').value, t: s.querySelector('#ft').value, m: s.querySelector('#fm')?.value || '', b: bal, p: '' }); };
    }
  });
}

// ── J-StudentBulk: tanlanganlar bilan amallar ──────────────────────────────
export function bulkSheet(list) {
  const mgr = ['admin', 'rop'].includes(store.cab);
  sheet(`<h3>Tanlangan o'quvchilar</h3><div style="font-size:13px;color:${C.muted}">${list.length} ta: ${esc(list.slice(0, 4).map(s => s.name).join(', '))}${list.length > 4 ? '…' : ''}</div>
    ${card([mgr ? ['users', "Guruhga ko'chirish", 'trn'] : null, mgr ? ['sms', 'SMS qoralama', 'sms'] : null, mgr ? ['send', 'Telegram qoralama', 'tg'] : null, ['file', 'Excel', 'xls'], ['note', 'PDF uchun chop etish', 'prn']].filter(Boolean).map(([ic, t, a]) => row(tile(ic, C.brand, T.brand, 36), t, '', chev(), '', `data-a="${a}"`)).join(''), 'tight')}`, {
    onMount: (s, close) => s.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { close(); ({ trn: bulkTransfer, sms: l => bulkMessage(l, 'sms'), tg: l => bulkMessage(l, 'telegram'), xls: exportXlsx, prn: printList })[b.dataset.a](list); })
  });
}
async function bulkTransfer(list) {
  const ms = list.flatMap(s => (s.groups || []).filter(g => g.memberId).map(g => ({ groupId: g.id, memberId: g.memberId, studentId: s.id, label: `${s.name} · ${g.name}` })));
  if (ms.length < 2) return toast("Ko'chirish uchun kamida 2 ta guruh a'zoligi kerak", true);
  const o = await api('/api/students/options').catch(() => ({ groups: [] }));
  const gs = (o.groups || []).filter(g => !g.archived);
  open(`<h3>Guruhga ko'chirish</h3><div style="font-size:13px;color:${C.muted}">${ms.length} ta a'zolik</div>${select('Yangi guruh', gs.map(g => [g.id, `${g.name} · ${g.timeStart || ''}`]), gs[0]?.id || '', 'id="to"')}${field('Sanadan', `id="dt" type="date" value="${iso()}" min="${iso()}"`)}${foot("Ko'chirish")}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const cb = e.currentTarget; cb.disabled = true;
      try { const r = await api('/api/groups/members/bulk-transfer', { method: 'POST', timeout: 60000, body: { toGroupId: s.querySelector('#to').value, date: s.querySelector('#dt').value, requestKey: key32(), memberships: ms.filter(m => m.groupId !== s.querySelector('#to').value).map(({ groupId, memberId, studentId }) => ({ groupId, memberId, studentId })) } });
        close(); toast(`${r.moved ?? r.count ?? ms.length} ta ko'chirildi`); refresh(); } catch (err) { toast(err.message, true); cb.disabled = false; }
    };
  });
}
function bulkMessage(list, channel) {
  if (list.length > 20) return toast("Bir martada 20 tagacha o'quvchi", true);
  open(`<h3>${channel === 'sms' ? 'SMS qoralama' : 'Telegram qoralama'}</h3><div style="font-size:13px;color:${C.muted}">${list.length} ta o'quvchi · qoralama tuziladi, yuborishni admin tasdiqlaydi</div>
    ${channel === 'sms' ? select('Kimga', [['student', "O'quvchilarga"], ['parent', 'Ota-onalarga']], 'parent', 'id="au"') : `<div style="font-size:13px">Ota-onalarga (@mavriy_bot ulanganlar)</div>`}
    ${area('Matn (500 belgigacha)', 'id="tx" rows="4" maxlength="500"')}<div data-res></div>${foot("Qoralama tuzish")}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const body = s.querySelector('#tx').value.trim(); if (!body) return toast('Matnni yozing', true);
      const btnEl = e.currentTarget; btnEl.disabled = true;
      try {
        const requestKey = key32();
        const r = await api('/api/students/bulk-message-drafts', { method: 'POST', body: { studentIds: list.map(x => x.id), channel, audience: channel === 'sms' ? s.querySelector('#au').value : 'parent', body, requestKey } });
        const ready = r.count ?? r.readyCount ?? list.length;
        s.querySelector('[data-res]').innerHTML = card(kv('Qoralama', `${r.readyCount ?? ready} / ${list.length} tayyor`) + (r.held ? kv("To'xtatilgan", r.held, C.warn) : ''), '', 'gap:6px');
        if (store.cab === 'admin' && confirm(`${ready} ta xabar yuborilsinmi? (pullik bo'lishi mumkin)`)) {
          await api(`/api/students/bulk-message-drafts/${requestKey}/approve`, { method: 'POST', headers: { 'X-Bulk-Actor-Id': store.user?.id || '' }, body: { expectedCount: ready, confirmation: 'YUBORISH' } });
          close(); toast('Yuborish boshlandi');
        } else { toast('Qoralama saqlandi — admin tasdiqlaydi'); btnEl.disabled = false; }
      } catch (err) { toast(err.message, true); btnEl.disabled = false; }
    };
  });
}
async function exportXlsx(list) {
  try {
    const X = window.XLSX || await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = '/js/vendor/xlsx.full.min.js'; sc.onload = () => res(window.XLSX); sc.onerror = () => rej(new Error('Excel kutubxonasi yuklanmadi')); document.head.appendChild(sc); });
    const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['ID', 'F.I.Sh', 'Telefon', 'Guruh', 'Balans'], ...list.map(s => [s.serialCode || s.id, s.name, s.phone, (s.groups || []).map(g => g.name).join(', '), s.balance?.amount ?? ''])]), "O'quvchilar");
    X.writeFile(wb, `oquvchilar-${iso()}.xlsx`);
  } catch (e) { toast(e.message, true); }
}
function printList(list) {
  const w = window.open('', '_blank'); if (!w) return toast("Oynani ochib bo'lmadi", true);
  w.document.write(`<!doctype html><meta charset="utf-8"><title>O'quvchilar</title><style>body{font:13px Inter,Arial;padding:24px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;text-align:left}</style><h2>O'quvchilar — ${iso()}</h2><table><tr><th>#</th><th>F.I.Sh</th><th>Telefon</th><th>Guruh</th><th>Balans</th></tr>${list.map((s, i) => `<tr><td>${i + 1}</td><td>${esc(s.name)}</td><td>${esc(s.phone || '')}</td><td>${esc((s.groups || []).map(g => g.name).join(', '))}</td><td>${fmt(s.balance?.amount ?? 0)}</td></tr>`).join('')}</table>`);
  w.document.close(); w.focus(); setTimeout(() => w.print(), 300);
}
export { debounce };
