// O'quvchi tablari va amallari: J-StuAttendance, StuLeadHistory, StuCalls, StuSms, StuReceipts, StudentActions,
// StudentArchive, StudentFilter, StudentBulk (+ qarzdorlik, qaytarish, guruhga qo'shish) — /api/students API bilan
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, iso, debounce, monthKey, monthName } from '../core.js';
import { backhead, subhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, STU_G, ifield, iconbtn } from '../ui.js';

const S = id => `/api/students/${encodeURIComponent(id)}`;
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const key32 = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');
const foot = (ok = 'Saqlash', kind = 'p') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, kind === 'd' ? 'x' : 'check', kind, 'data-ok')}</div>`;
const shead = (s, title, sub = '') => `<div style="display:flex;align-items:center;gap:10px">${avatar(s.name, 40, { bg: STU_G, src: s.avatarUrl || '' })}<div style="flex:1"><div style="font-size:12px;color:${C.muted}">Talaba</div><div style="font-weight:700">${esc(s.name)}</div></div></div><h3 style="margin-top:6px">${esc(title)}</h3>${sub ? `<div style="font-size:13px;color:${C.muted}">${sub}</div>` : ''}`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }
// Kanvas sheet bloklari (J-Student* / J-Group* bilan bir xil): 21px sarlavha + «Yopish», 50px maydonlar, bitta asosiy tugma
const CHEAD = (title, sub = '') => `<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:${C.navy}">${esc(title)}</h2>${sub ? `<div style="font-size:13px;color:${C.muted};margin-top:2px">${sub}</div>` : ''}</div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);color:${C.navy};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('x', 18)}</button></div>`;
const CBTN = (label, ic = 'check', attrs = 'data-ok') => `<button type="button" class="btn p" ${attrs} style="flex:none;height:50px;border-radius:16px">${ic ? svg(ic, 18) : ''}${esc(label)}</button>`;
const CPICK = (label, opts, value, attrs = '') => select(label, opts, value, `${attrs} style="height:50px;border-radius:16px"`);
function csheet(html, fn, h = 0) {
  sheet(html, { onMount: (s, close) => { s.classList.add('cs'); if (h) s.style.minHeight = `min(${h}px, 88vh)`; s.querySelectorAll('[data-x]').forEach(b => b.onclick = close); fn?.(s, close); } });
}
const cashHeaders = () => ({ 'X-Cash-Actor-Id': store.user?.id || '', 'Idempotency-Key': crypto.randomUUID() });
const empt = t => `<div style="font-size:13px;color:${C.muted}">${t}</div>`;
const more = (n, t) => n ? `<button type="button" class="btn s sm" data-more="${esc(n)}" style="align-self:center">${t} →</button>` : '';

// ── Tablar ─────────────────────────────────────────────────────────────────
export const TABS = [['main', 'Guruhlar'], ['notes', 'Izohlar'], ['att', 'Davomat'], ['pay', "To'lovlar"], ['lead', 'Lid tarixi'], ['calls', "Qo'ng'iroqlar"], ['sms', 'SMS'], ['hist', 'Tarix']];

// Kanvas ro'yxat kartasi (J-Stu* tablari): 22px karta, 34px plitka, oxirgi qatorda chiziq yo'q
const TL = (ic, c, b, size = 34) => `<div aria-hidden="true" style="width:${size}px;height:${size}px;border-radius:11px;background:${b};color:${c};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(ic, Math.round(size / 2))}</div>`;
const LROW = (left, title, sub = '', right = '') => `<div data-lrow style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,0.07);color:#16233B">${left}<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div>${sub ? `<div style="font-size:12.5px;color:#4B5870;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div>` : ''}</div>${right}</div>`;
export const LCARD = rows => `<style>[data-lcard]>[data-lrow]:last-child{border-bottom:0!important}</style><div class="g" data-lcard style="border-radius:22px;padding:6px 14px;display:flex;flex-direction:column;gap:0">${rows}</div>`;
export const LEMPTY = t => `<div class="g" style="border-radius:22px;padding:14px;font-size:13px;color:#4B5870">${esc(t)}</div>`;
const LMORE = (n, t) => n ? `<a href="#" data-more="${esc(n)}" style="font-size:13px;font-weight:700;text-decoration:none">${t} →</a>` : '';
export { TL, LROW };
const dm = v => { const x = String(v || ''); return /^\d{4}-\d{2}-\d{2}/.test(x) ? `${x.slice(8, 10)}.${x.slice(5, 7)}` : dateLabel(v); };

// J-StuAttendance — oyma-oy taqvim (CRM profil davomati)
const ATT_C = { present: ['#15803D', 'rgba(21,128,61,0.18)', 'Keldi'], late: ['#B45309', 'rgba(180,83,9,0.18)', 'Kechikdi'], absent: ['#DC2626', 'rgba(220,38,38,0.15)', 'Kelmadi'], excused: ['#0E7490', 'rgba(14,116,144,0.14)', 'Sababli'] };
const MNC = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
export async function attTab(id, mk) {
  const d = await api(`${S(id)}?month=${mk}`).catch(() => api(S(id)));
  const [y, m] = mk.split('-').map(Number); const days = new Date(y, m, 0).getDate();
  const prev = iso(new Date(y, m - 2, 1)).slice(0, 7), next = iso(new Date(y, m, 1)).slice(0, 7);
  const by = {}; (d.groups || []).forEach(g => (g.attendance?.lessons || []).forEach(l => { const k = Number(l.date.slice(8, 10)); if (ATT_C[l.status] && !by[k]) by[k] = l.status; }));
  const cells = Array.from({ length: days }, (_, i) => { const c = ATT_C[by[i + 1]]; return `<div style="height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:700;background:${c ? c[1] : 'rgba(22,35,59,0.04)'};color:${c ? c[0] : '#4B5870'}">${i + 1}</div>`; }).join('');
  const nb = (mon, dir, dis) => `<button type="button" data-mon="${mon}" aria-label="${dir === 'back' ? 'Oldingi oy' : 'Keyingi oy'}" ${dis ? 'disabled' : ''} style="border:0;background:transparent;padding:0;color:#4B5870;display:flex;${dis ? 'opacity:.35' : ''}">${svg(dir, 18)}</button>`;
  return `<div class="g" style="border-radius:24px;padding:14px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;justify-content:space-between;font-size:14px;font-weight:700"><span>Oy · ${MNC[m - 1]} ${y}</span><span style="display:flex;gap:6px">${nb(prev, 'back')}${nb(next, 'right', next > monthKey())}</span></div><div style="display:grid;grid-template-columns:repeat(7, minmax(0, 1fr));gap:5px">${cells}</div></div>
    <div style="display:flex;gap:12px;font-size:12.5px;font-weight:600">${['present', 'late', 'absent'].map(k => `<span style="color:${ATT_C[k][0]}">${ATT_C[k][2]}</span>`).join('')}</div>`;
}

// J-StuLeadHistory, StuCalls, StuSms — sahifalanadigan ro'yxatlar
const pageQ = before => before ? `?before=${encodeURIComponent(before)}` : '';
const LEAD_IC = e => { const t = String(e.kind || e.type || e.title || e.status || e.action || '').toLowerCase(); return /pay|to.?lov|aylantir|student|paid/.test(t) ? ['coin', C.ok, T.ok] : /test|ball/.test(t) ? ['file', C.vio, T.vio] : /trial|tashrif|sinov|visit/.test(t) ? ['cal', C.vio, T.vio] : ['chat', C.brand, T.brand]; };
export async function leadTab(id, before) {
  const r = await api(`${S(id)}/lead-history${pageQ(before)}`).catch(e => ({ error: e.message, items: [] }));
  if (r.error) return LEMPTY(r.error);
  if (r.relation === 'not-linked' && !r.items?.length) return LEMPTY("Bu o'quvchi lid bilan bog'lanmagan");
  const items = r.items || [];
  return (items.length ? LCARD(items.map(e => { const [ic, c, b] = LEAD_IC(e); return LROW(TL(ic, c, b), e.title || e.label || e.statusLabel || e.text || e.status || e.kind || ({ created: 'Yangi lid', updated: 'Lid yangilandi', converted: "O'quvchiga aylantirildi", deleted: "Lid o'chirildi" }[e.action]) || 'Hodisa', [dm(e.at || e.createdAt || e.date), e.actor || e.author || e.managerName].filter(Boolean).join(' · ')); }).join('')) : LEMPTY("Yozuv yo'q")) + LMORE(r.nextBefore, 'Oldingi lid yozuvlari');
}
export async function callsTab(id, before) {
  const r = await api(`${S(id)}/calls${pageQ(before)}`).catch(e => ({ error: e.message, items: [] }));
  if (r.error) return LEMPTY(r.error);
  const dur = s => `${Math.floor((s || 0) / 60)}:${String(Math.round((s || 0) % 60)).padStart(2, '0')}`;
  const when = v => { const x = String(v || ''); return /T\d{2}:\d{2}/.test(x) ? `${dm(x)}, ${new Date(x).toLocaleTimeString('uz', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tashkent' })}` : dm(x); };
  const play = c => `<button type="button" aria-label="Eshitish" ${c.url ? `data-play="${esc(c.url)}"` : 'disabled'} style="width:40px;height:40px;border-radius:20px;border:0;background:#27519F;color:#FFFFFF;display:flex;align-items:center;justify-content:center;flex-shrink:0"><svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg></button>`;
  const items = r.items || [];
  return (items.length ? LCARD(items.map(c => LROW(play(c), when(c.createdAt || c.at), [String(c.uploadedBy || c.actor || c.managerName || '').split(' ')[0], c.direction === 'in' ? 'kiruvchi' : c.duration ? 'chiquvchi' : 'javob bermadi'].filter(Boolean).join(' · '), `<span style="font-size:13px;font-weight:700;color:#4B5870">${dur(c.duration)}</span>`)).join('')) : LEMPTY(r.relation === 'not-linked' ? "Lid bilan bog'lanmagan — qo'ng'iroqlar yo'q" : "Qo'ng'iroq yozuvlari yo'q")) + LMORE(r.nextBefore, "Oldingi qo'ng'iroqlar");
}
export async function smsTab(id, before) {
  const r = await api(`${S(id)}/sms${pageQ(before)}`).catch(e => ({ error: e.message, items: [] }));
  if (r.error) return LEMPTY(r.error);
  const items = r.items || [];
  return (items.length ? LCARD(items.map(x => LROW(TL('sms', '#0E7490', 'rgba(14,116,144,0.12)'), x.title || (x.groupName ? `Guruh SMS · ${x.groupName}` : 'SMS'), [dm(x.createdAt || x.at), x.text ? `«${String(x.text).slice(0, 60)}»` : ''].filter(Boolean).join(' · '))).join('')) : LEMPTY('SMS yuborilmagan')) + LMORE(r.nextBefore, 'Oldingi SMS hodisalari');
}

// ── J-StudentActions ───────────────────────────────────────────────────────
export function studentActions(id, d) {
  const s = d.student || {}; const perm = d.permissions || {}; const mgr = ['admin', 'rop'].includes(store.cab);
  const hasMem = memberships(d).length > 0;
  // Kanvas tartibi (J-StudentActions); kassa yoqilmagan muhitda «Toʻlov qoʻshish» — guruh a'zoligi to'lovi
  const items = [
    mgr ? ['Oʻquvchini tahrirlash', 'edit'] : null,
    mgr ? ['Guruhga qoʻshish', 'grp'] : null,
    perm.canTakePayment || (hasMem && ['admin', 'rop', 'rec'].includes(store.cab)) ? ['Toʻlov qoʻshish', 'pay'] : null,
    perm.canRequestRefund ? ['Toʻlovni qaytarish', 'ref'] : null,
    perm.canViewReceipts ? ['Cheklar va PDF', `#/student/${encodeURIComponent(id)}/receipts`] : null,
    perm.canWriteNotes ? ['Eslatmalar', 'rem'] : null,
    perm.canArchive ? ['Guruh aʼzoligini arxivlash', 'arc'] : null,
    perm.canManualDebit ? ['Qarzdorlikka kiritish', 'debt'] : null,
    perm.canRequestRefund ? ["Qaytarish so'rovlari", `#/student/${encodeURIComponent(id)}/refunds`] : null,
    d.twoSix?.canEdit ? ['2+6 faollashgan sana', 'ts'] : null,
    // Ilova logini: sotuv menejeri (o'z o'quvchisi), ROP, admin, qabulxona — server PUT /api/students/:id/app-login tekshiradi
    (mgr || ['sales', 'rec', 'manager'].includes(store.cab)) && perm.canAppLogin !== false && !s.appHidden ? ['Ilovaga kirish (platforma)', 'app'] : null,
  ].filter(Boolean);
  const it = ([t, a]) => `<${a.startsWith('#') ? `a href="${a}"` : `button type="button" data-a="${a}"`} style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:10px 0;border:0;border-bottom:1px solid rgba(22,35,59,.07);background:transparent;font-size:14px;color:#16233B;width:100%;text-align:left;text-decoration:none"><span style="font-weight:600">${esc(t)}</span><b style="white-space:nowrap"> <span style="color:#9AA6BD">›</span></b></${a.startsWith('#') ? 'a' : 'button'}>`;
  const sub = [s.name, (d.groups || []).map(g => g.name).join(', ')].filter(Boolean).join(' · ');
  sheet(`<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><div class="h" style="font-size:20px;font-weight:700">Amallar</div><div style="font-size:12.5px;color:#4A5873;margin-top:2px">${esc(sub)}</div></div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);display:grid;place-items:center;font-size:16px;color:#16233B">✕</button></div>
    <section class="g" style="border-radius:20px;padding:2px 14px;display:flex;flex-direction:column">${items.map(it).join('')}</section>`, {
    onMount: (sh, close) => {
      sh.style.background = '#F6F8FD'; sh.style.borderRadius = '30px 30px 0 0'; sh.style.gap = '12px'; sh.style.padding = '10px 18px calc(var(--safe-b) + 28px)'; sh.style.minHeight = 'min(654px, 88vh)';
      sh.querySelectorAll('a[href]').forEach(a => a.addEventListener('click', close));
      sh.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
        close(); const a = b.dataset.a;
        if (a === 'pay') { if (perm.canTakePayment) { const { payFlow } = await import('./students.js'); return payFlow(id); } return payOld(id, d); }
        if (a === 'edit') return (await import('./students.js')).editSheet(id, d);
        if (a === 'app') return (await import('./finalflow.js')).appLogin(id, d.student?.name);
        if (a === 'ts') return (await import('./students.js')).twoSixDateSheet(id, d.twoSix?.activatedAt || '', d.today, d.student?.name);
        ({ grp: addToGroup, debt: debitSheet, ref: refundSheet, rem: reminderSheet, arc: archiveSheet })[a](id, d);
      });
    }
  });
}
// To'lov (yangi kassa o'chiq muhitda — jonlidagidek guruh a'zoligi to'lovi; kassa yoqilgan bo'lsa server 409 «kassa» qaytaradi → kassa oynasi)
const PAY_METHODS = [['cash', 'Naqd'], ['card', 'Karta'], ['payme', 'Payme'], ['click', 'Click'], ['bank', "Bank o'tkazmasi"]];
function payOld(id, d) {
  const ms = memberships(d); if (!ms.length) return toast("To'lov qabul qilinadigan guruh yo'q", true);
  const need26 = d.twoSix && !d.twoSix.activatedAt;
  const bal0 = Number(ms[0].g.balance?.amount ?? 0);
  csheet(`${CHEAD("Toʻlov qoʻshish", esc(d.student?.name || ''))}${ms.length > 1 ? CPICK('Guruh', ms.map(({ g, m }) => [m.id, g.name]), ms[0].m.id, 'id="mm"') : ''}
    ${ifield("Summa (so'm)", 'wallet', 'id="am" type="number" inputmode="numeric"', bal0 < 0 ? Math.abs(bal0) : '')}${CPICK("To'lov turi", PAY_METHODS, 'cash', 'id="mt"')}${ifield('Sana', 'cal', `id="dt" type="date" value="${d.today || iso()}" max="${d.today || iso()}"`)}
    ${need26 ? ifield('2+6 loyihasida qaysi sanadan faollashdi? *', 'cal', `id="tsd" type="date" max="${d.today || iso()}"`) : ''}${ifield('Izoh (ixtiyoriy)', 'note', 'id="nt"')}${CBTN('Saqlash')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const x = ms.find(v => v.m.id === (s.querySelector('#mm')?.value || ms[0].m.id)); const amount = Number(s.querySelector('#am').value);
      if (!(amount >= 1000)) return toast('Summani kiriting (kamida 1 000)', true);
      const tsd = s.querySelector('#tsd')?.value || ''; if (need26 && !tsd) return toast('2+6 faollashish sanasini kiriting', true);
      const b = e.currentTarget; b.disabled = true;
      try { await api(`/api/groups/${encodeURIComponent(x.g.id)}/members/${encodeURIComponent(x.m.id)}/payments`, { method: 'POST', body: { amount, method: s.querySelector('#mt').value, date: s.querySelector('#dt').value, note: s.querySelector('#nt').value.trim(), ...(tsd ? { twoSixActivatedAt: tsd } : {}) } });
        close(); toast("To'lov saqlandi"); refresh(); }
      catch (err) { if (/kassa/i.test(err.message)) { close(); go(`/pay/${encodeURIComponent(id)}`); return; } toast(err.message, true); b.disabled = false; }
    };
  }, 560);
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
  // Kanvas (J-StudentArchive): A'zolik · Izoh · Arxivlash; sabab ro'yxati (server talab qiladi) — A'zolik ostida
  const opts = [...(ms.length > 1 ? [['*', "Barcha a'zoliklar"]] : []), ...ms.map(({ g, m }) => [m.id, [g.name, g.course].filter(Boolean).join(' · ')])];
  csheet(`${CHEAD("Talaba a'zoligini arxivlash")}${CPICK("A'zolik", opts, opts[0][0], 'id="mm"')}${CPICK('Sababi', REMOVE_REASONS.map(r => [r, r]), REMOVE_REASONS[0], 'id="rs"')}${ifield('Izoh', '', 'id="nt"')}${CBTN('Arxivlash', 'box')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async e => {
      const v = s.querySelector('#mm').value; const pick = v === '*' ? ms : ms.filter(x => x.m.id === v);
      const note = s.querySelector('#nt').value.trim(); if (s.querySelector('#rs').value === 'Boshqa' && !note) return toast('«Boshqa» uchun izoh yozing', true);
      const cb = e.currentTarget; cb.disabled = true;
      try { await api(`${S(id)}/archive`, { method: 'POST', body: { reason: s.querySelector('#rs').value, ...(note ? { note } : {}), date: d.today || iso(), memberships: pick.map(({ g, m }) => ({ groupId: g.id, memberId: m.id, revision: m.revision })) } }); close(); toast('Arxivlandi'); refresh(); }
      catch (err) { toast(err.message, true); cb.disabled = false; }
    };
  }, 414);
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

// ── J-StudentFilter — to'liq ekran (kanvas): Toifa · Kurs/Guruh/Ustoz/Menejer · Balans · Tozalash/Qo'llash
export async function studentFilterSheet(q) { go('/students/filter?' + new URLSearchParams(Object.entries(q || {}).filter(([k, v]) => v && ['l', 'c', 'g', 't', 'm', 'b', 'k'].includes(k))).toString()); }
route('/students/filter', async ({ q }) => {
  const o = await api('/api/students/options').catch(() => ({}));
  const emp = store.state.hrEmployees || [];
  const tIds = [...new Set((o.groups || []).map(g => g.teacherId).filter(Boolean))];
  const mgrs = o.managers?.length ? o.managers : (store.state.salesManagers || []);
  const CAT = [['', 'Hammasi'], ['2+6', '2+6 dasturi'], ['kasblar', 'Kelajak kasblari'], ['ilm-fan', 'Ilm-fan'], ['naqd', "Naqd to'lov"]];
  const B = [['', 'Barcha balanslar'], ['debt', 'Manfiy balans'], ['zero', "Qarzi yo'qlar"], ['credit', 'Avansdagilar'], ['unknown', 'Aniqlanmagan']];
  const CHP = (attr, v, l, on) => `<button type="button" ${attr}="${esc(v)}" style="white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;border:0;${on ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${esc(l)}</button>`;
  const SEL = (label, id, opts, val) => `<label style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;position:relative"><span style="min-width:0">${esc(label)}</span><b data-lbl="${id}" style="text-align:right;white-space:nowrap">${esc((opts.find(x => x[0] === val) || opts[0])[1])} ▾</b><select id="${id}" aria-label="${esc(label)}" style="position:absolute;inset:0;opacity:0;cursor:pointer">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
  const html = `<style>.scr{gap:12px}</style>${subhead("O'quvchilar", 'Filtrlar', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <section class="g" style="border-radius:20px;padding:14px"><div style="font-size:12px;font-weight:700;color:#4A5873;margin-bottom:6px">Toifa</div><div style="display:flex;gap:6px;flex-wrap:wrap">${CAT.map(([v, l]) => CHP('data-cat', v, l, v === (q.k || ''))).join('')}</div></section>
    <section class="g" style="border-radius:20px;padding:14px">${SEL('Kurs', 'fc', [['', 'Barcha kurslar'], ...(o.courses || []).map(c => [c.id, c.name])], q.c || '')}${SEL('Guruh', 'fg', [['', 'Barcha guruhlar'], ...(o.groups || []).filter(g => !g.archived).map(g => [g.id, g.name])], q.g || '')}${SEL('Ustoz', 'ft', [['', 'Barcha ustozlar'], ...tIds.map(t => [t, (o.teachers || []).find(x => x.id === t)?.name || emp.find(e => e.id === t)?.name || t])], q.t || '')}${store.cab !== 'sales' ? SEL('Sotuv menejeri', 'fm', [['', 'Barcha menejerlar'], ...mgrs.map(m => [m.id, m.name])], q.m || '') : ''}</section>
    <section class="g" style="border-radius:20px;padding:14px"><div style="font-size:12px;font-weight:700;color:#4A5873;margin-bottom:6px">Balans</div><div style="display:flex;gap:6px;flex-wrap:wrap">${B.map(([v, l]) => CHP('data-bal', v, l, v === (q.b || ''))).join('')}</div></section>
    <div style="display:flex;gap:10px"><button type="button" data-clr style="flex:1;padding:12px;border-radius:14px;border:0;background:rgba(255,255,255,.8);color:#16233B;font-weight:700;font-size:13.5px">Tozalash</button><button type="button" data-ok style="flex:1;padding:12px;border-radius:14px;border:0;background:#27519F;color:#FFFFFF;font-weight:700;font-size:13.5px">Qo'llash</button></div>`;
  return { nobar: true, html, mount(el) {
    let cat = q.k || '', bal = q.b || '';
    const tog = (attr, v) => el.querySelectorAll(`[${attr}]`).forEach(x => { const on = x.getAttribute(attr) === v; x.style.background = on ? '#16233B' : 'rgba(255,255,255,.7)'; x.style.color = on ? '#FFFFFF' : '#33415C'; });
    el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { cat = b.dataset.cat; tog('data-cat', cat); });
    el.querySelectorAll('[data-bal]').forEach(b => b.onclick = () => { bal = b.dataset.bal; tog('data-bal', bal); });
    el.querySelectorAll('select').forEach(sl => sl.onchange = () => { el.querySelector(`[data-lbl="${sl.id}"]`).textContent = sl.options[sl.selectedIndex].text + ' ▾'; });
    const back = p => go('/students?' + new URLSearchParams(Object.entries({ l: q.l || '', ...p }).filter(([, v]) => v)).toString(), true);
    el.querySelector('[data-clr]').onclick = () => back({});
    el.querySelector('[data-ok]').onclick = () => back({ c: el.querySelector('#fc').value, g: el.querySelector('#fg').value, t: el.querySelector('#ft').value, m: el.querySelector('#fm')?.value || '', b: bal, k: cat });
  } };
});

// ── J-StudentBulk: tanlanganlar bilan amallar ──────────────────────────────
export function bulkSheet(list) {
  const mgr = ['admin', 'rop'].includes(store.cab);
  const TEAL = ['#0E7490', 'rgba(14,116,144,0.12)'];
  const items = [mgr ? ['send', "Guruhga ko'chirish", 'trn', C.brand, T.brand] : null, mgr ? ['sms', 'SMS qoralama', 'sms', ...TEAL] : null, mgr ? ['send', 'Telegram qoralama', 'tg', ...TEAL] : null, ['file', 'Excel', 'xls', C.ok, T.ok], ['file', 'PDF uchun chop etish', 'prn', '#4B5870', 'rgba(75,88,112,0.12)']].filter(Boolean);
  csheet(`${CHEAD("Tanlangan o'quvchilar", `${list.length} ta`)}
    <div class="g" style="border-radius:22px;padding:4px 14px;display:flex;flex-direction:column;gap:0">${items.map(([ic, t, a, c, b]) => `<button type="button" data-a="${a}" style="display:flex;align-items:center;gap:12px;padding:10px 0;border:0;border-bottom:1px solid rgba(22,35,59,0.07);background:transparent;color:#16233B;width:100%;text-align:left"><div aria-hidden="true" style="width:36px;height:36px;border-radius:12px;background:${b};color:${c};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(ic, 18)}</div><div style="flex:1;min-width:0;font-size:15px;font-weight:600">${esc(t)}</div><span style="color:#16233B;display:flex">${svg('right', 18)}</span></button>`).join('')}</div>`,
  (s, close) => s.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { close(); ({ trn: bulkTransfer, sms: l => bulkMessage(l, 'sms'), tg: l => bulkMessage(l, 'telegram'), xls: exportXlsx, prn: printList })[b.dataset.a](list); }), 444);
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
