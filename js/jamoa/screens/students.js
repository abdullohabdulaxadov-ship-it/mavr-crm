// O'quvchilar: ro'yxat, profil, to'lov qabul qilish, izohlar, tarix
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, debounce, iso, cached, dropCache, monthKey, monthName } from '../core.js';
import { maskPhone, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, skel, STU_G, wirehead } from '../ui.js';

const LIFE = [['active', "Faol o'quvchilar"], ['trial', 'Sinov darsidagilar'], ['frozen', 'Muzlatilganlar'], ['left', 'Tark etganlar'], ['graduated', 'Tamomlaganlar'], ['unassigned', 'Guruhsizlar']];
const lifeLabel = v => (LIFE.find(x => x[0] === v) || [, v || '—'])[1];
const lifePill = v => ({ active: pill('Faol', C.ok, T.ok), trial: pill('Sinov', C.brand, T.brand), frozen: pill('Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)'), left: pill('Tark etgan', C.bad, T.bad), graduated: pill('Bitirgan', C.vio, T.vio) }[v] || pill(lifeLabel(v), C.muted, T.grey));
export const balPill = b => {
  const a = b?.amount; if (a === null || a === undefined) return pill('0', C.muted, T.grey);
  return a < 0 ? pill(`${fmt(a)} · Qarzdor`, C.bad, T.bad) : a > 0 ? pill(`+${fmt(a)} · Avans`, C.ok, T.ok) : pill('0', C.muted, T.grey);
};
export const stuAvatar = (s, size = 42) => avatar(s.name, size, { src: s.avatarUrl || s.avatar || '', bg: STU_G });

let _opts = null;
// Ro'yxat qatori: guruh · kurs · ustoz (CRM roster: groups[].courseId, teacherName)
const stuSub = (s, opts) => { const g = (s.groups || []).find(x => x.status !== 'archived') || s.groups?.[0]; if (!g) return s.subject === 'pmt' && s.groupName ? `${s.groupName} · PMT` : '';
  return [g.name || g.groupName, (opts.courses || []).find(c => c.id === g.courseId)?.name, g.teacherName].filter(Boolean).join(' · '); };
const cachedOpts = async () => _opts ||= await api('/api/students/options').catch(() => ({}));
route('/students', async ({ q }) => {
  const life = q.l || 'active';
  const params = new URLSearchParams({ pageSize: '50', page: q.p || '1' });
  if (q.s) params.set('q', q.s); else if (life !== 'all') params.set('lifecycle', life);
  if (q.b) params.set('balanceState', q.b);
  for (const [k, n] of [['c', 'courseId'], ['g', 'groupId'], ['t', 'teacherId'], ['m', 'managerId']]) if (q[k]) params.set(n, q[k]);
  const sel = q.sel === '1'; const fOn = ['c', 'g', 't', 'm', 'b'].some(k => q[k]);
  const [data, opts] = await Promise.all([api('/api/students?' + params).catch(e => ({ data: [], error: e.message, pagination: {} })), cachedOpts()]);
  const list = data.data || []; const pg = data.pagination || {};
  const CH = on => `flex-shrink:0;height:40px;padding:0 14px;border-radius:20px;font-size:13px;font-weight:600;white-space:nowrap;${on ? 'background:#16233B;color:#fff;border:1px solid #16233B' : 'background:rgba(255,255,255,.6);color:#16233B;border:1px solid rgba(255,255,255,.9)'}`;
  const tw = (opts.courses || []).find(c => /2\+6/.test(c.name || ''));
  const html = `
    <style>.scr{gap:12px}</style>${wirehead("O'quvchilar", "Yagona ro'yxat · 2+6 toifalari bilan", ['admin', 'rop', 'rec'].includes(store.cab) ? iconbtn('plus', "Yangi o'quvchi", '#/students/new') : '')}
    <div class="hs">${LIFE.filter(([k]) => k !== 'trial').map(([k, l]) => `<button type="button" data-l="${k}" style="${CH(!q.s && life === k)}">${esc(l)}</button>`).join('')}</div>
    <div class="hs"><button type="button" data-cc="" style="${CH(!q.c && !q.tw)}">Hammasi</button><button type="button" data-cpick style="${CH(Boolean(q.c))}">Kurs: ${esc((opts.courses || []).find(c => c.id === q.c)?.name || 'hammasi')} ▾</button>${tw ? `<button type="button" data-cc="${esc(tw.id)}" style="${CH(q.c === tw.id)}">2+6 dasturi</button>` : ''}<button type="button" data-debt style="${CH(fOn)}">Filtr</button><button type="button" data-sel style="${CH(sel)}">${sel ? 'Tanlashni yopish' : 'Tanlash'}</button><button type="button" data-l="trial" style="${CH(!q.s && life === 'trial')}">Sinov darsidagilar</button></div>
    ${search("Ism, telefon yoki ID", q.s || '')}
    ${sel ? `<div style="display:flex;align-items:center;gap:10px"><b data-cnt style="flex:1">0 ta tanlandi</b>${btn('Amallar', 'right', 'p sm', 'data-bulk')}</div>` : ''}
    ${data.error ? empty(data.error) : list.length ? card(list.map(s => sel ? `<label class="row" style="cursor:pointer"><input type="checkbox" data-pick="${esc(s.id)}" style="width:20px;height:20px">${stuAvatar(s)}<div class="m"><div class="tt">${esc(s.name)}</div><div class="ss">${esc([(s.groups || []).map(g => g.name).join(', '), phoneMask(s.phone)].filter(Boolean).join(' · '))}</div></div>${balPill(s.balance)}</label>` : `<a href="#/student/${encodeURIComponent(s.id)}" style="display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);color:#16233B">${stuAvatar(s, 40)}<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(s.name)}</div><div style="font-size:12.5px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(stuSub(s, opts) || phoneMask(s.phone) || '—')}</div></div>${balPill(s.balance)}</a>`).join(''), 'tight', 'border-radius:24px') : empty("O'quvchi topilmadi", 'rocket')}
    ${pg.totalPages > 1 ? `<div style="display:flex;gap:10px;align-items:center;justify-content:center">${pg.page > 1 ? btn('Oldingi', 'back', 's sm', 'data-pp') : ''}<span style="font-size:13px;color:${C.muted}">${pg.page} / ${pg.totalPages} · Jami ${pg.totalItems}</span>${pg.page < pg.totalPages ? btn('Keyingi', 'right', 's sm', 'data-np') : ''}</div>` : `<div style="text-align:center;font-size:13px;color:${C.muted}">Jami: ${pg.totalItems ?? list.length} ta</div>`}`;
  return { html, mount(el) {
    const nav = p => go('/students?' + new URLSearchParams(Object.fromEntries(Object.entries({ l: life, s: q.s || '', b: q.b || '', c: q.c || '', g: q.g || '', t: q.t || '', m: q.m || '', sel: q.sel || '', ...p }).filter(([, v]) => v))).toString(), true);
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l, s: '', p: '' }));
    el.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => nav({ c: b.dataset.cc, p: '' }));
    el.querySelector('[data-cpick]').onclick = () => sheet(`<h3>Kurs</h3>${[['', 'Barcha kurslar'], ...(opts.courses || []).map(c => [c.id, c.name])].map(([k, l]) => `<button type="button" class="opt ${k === (q.c || '') ? 'on' : ''}" data-ck="${esc(k)}">${esc(l)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-ck]').forEach(x => x.onclick = () => { c(); nav({ c: x.dataset.ck, p: '' }); }) });
    el.querySelector('[data-search]').oninput = debounce(e => nav({ s: e.target.value, p: '' }), 400);
    el.querySelector('[data-debt]').onclick = async () => (await import('./studentflow.js')).studentFilterSheet(q, nav);
    el.querySelector('[data-sel]').onclick = () => nav({ sel: sel ? '' : '1' });
    const picked = () => list.filter(x => el.querySelector(`[data-pick="${CSS.escape(x.id)}"]`)?.checked);
    el.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => { el.querySelector('[data-cnt]').textContent = `${picked().length} ta tanlandi`; });
    el.querySelector('[data-bulk]') && (el.querySelector('[data-bulk]').onclick = async () => { const p = picked(); if (!p.length) return toast("O'quvchilarni tanlang", true); (await import('./studentflow.js')).bulkSheet(p); });
    el.querySelector('[data-pp]') && (el.querySelector('[data-pp]').onclick = () => nav({ p: String(pg.page - 1) }));
    el.querySelector('[data-np]') && (el.querySelector('[data-np]').onclick = () => nav({ p: String(pg.page + 1) }));
  } };
});

// ── Profil ──────────────────────────────────────────────────────────────────
async function profileView({ id, q }) {
  const tab = q.t || 'main';
  const d = await api(`/api/students/${encodeURIComponent(id)}`);
  const s = d.student || {}; const perm = d.permissions || {};
  const tel = String(s.phone || '').replace(/[^\d+]/g, '');
  let body = '';
  if (tab === 'main') {
    const WD = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
    body = `${(d.groups || []).map(g => { const m = (g.memberships || []).find(x => x.status !== 'archived') || g.memberships?.[0] || {}; const st = { active: ['Faol', C.ok, T.ok], frozen: ['Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)'], archived: ['Arxiv', C.muted, T.grey] }[m.status] || [m.status || '—', C.muted, T.grey];
      return `<a class="card g" href="#/group/${encodeURIComponent(g.id)}" style="gap:8px;color:var(--navy)"><div style="display:flex;align-items:center;gap:10px">${tile('users', C.vio, T.vio, 40)}<div style="flex:1;min-width:0"><b>${esc(g.name)}</b><div style="font-size:12.5px;color:${C.muted}">${esc([g.teacher?.name || g.teacher, (g.weekdays || []).map(w => WD[w]).join('-'), g.time].filter(Boolean).join(' · '))}</div></div>${pill(st[0], st[1], st[2])}</div>
        ${kv('Balans', fmt(g.balance?.amount ?? g.balance?.postedAmount ?? 0) + " so'm", (g.balance?.amount ?? g.balance?.postedAmount ?? 0) < 0 ? C.bad : '')}${kv('Oylik narx', g.price != null ? fmt(g.price?.effective ?? g.price) : '—')}${kv("Qo'shilgan", dateLabel(m.startDate))}</a>`; }).join('') || card(`<div style="font-size:13px;color:${C.muted}">Guruhga biriktirilmagan</div>`)}
      ${(d.trials || []).length ? card(sect('Sinov darslari') + d.trials.map(t => row(tile('cal', C.brand, T.brand, 34), t.groupName || 'Sinov', dateLabel(t.date || t.createdAt), pill(t.status || 'Yozilgan'))).join(''), 'tight') : ''}
      ${card(`<div style="display:flex;align-items:flex-start;gap:12px">${tile('bell', C.warn, T.warn, 38)}<div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between;align-items:center"><b>Muhim eslatma</b><a href="#/student/${encodeURIComponent(id)}?t=notes" style="font-size:13px;font-weight:600">Ko'proq</a></div><div style="font-size:${d.pinnedNote ? 14 : 13}px;line-height:1.5;color:${d.pinnedNote ? C.navy : C.muted}">${d.pinnedNote ? esc(d.pinnedNote.text || d.pinnedNote.body || '') : "Mahkamlangan eslatma yo'q — Izohlar bo'limida izohni mahkamlang"}</div></div></div>`)}`;
  } else if (tab === 'pay') {
    body = await payTab(id, q);
  } else if (tab === 'notes') {
    const n = await api(`/api/students/${encodeURIComponent(id)}/notes`).catch(() => ({ notes: [] }));
    const notes = n.notes || n.items || [];
    body = card(sect('Izohlar', perm.canWriteNotes ? "Qo'shish" : '', '', 'data-addnote') + (notes.length ? notes.map(x => `<div style="padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07)"><div style="display:flex;justify-content:space-between;font-size:12px;color:${C.muted}"><b style="color:${C.navy}">${esc(x.authorName || x.author || '—')}</b><span>${dateLabel(x.createdAt)}</span></div><div style="font-size:14px;margin-top:3px;line-height:1.45;white-space:pre-wrap">${esc(x.text || x.body || '')}</div></div>`).join('') : `<div style="font-size:13px;color:${C.muted}">Izoh yo'q</div>`), '', 'gap:4px');
  } else if (['att', 'lead', 'calls', 'sms'].includes(tab)) {
    const F = await import('./studentflow.js');
    body = tab === 'att' ? await F.attTab(id, q.mon || monthKey()) : tab === 'lead' ? await F.leadTab(id, q.bf) : tab === 'calls' ? await F.callsTab(id, q.bf) : await F.smsTab(id, q.bf);
  } else if (tab === 'hist') {
    const h = await api(`/api/students/${encodeURIComponent(id)}/audit?${new URLSearchParams(q.bf ? { limit: '30', before: q.bf } : { limit: '30' })}`).catch(e => ({ error: e.message }));
    const items = h.items || [];
    body = card(sect('Tarix') + (h.error ? `<div style="font-size:13px;color:${C.bad}">${esc(h.error)}</div>` : items.length ? items.map(e => row(tile('clock', C.muted, T.grey, 32), e.text || e.kind || 'Hodisa', [dateLabel(e.createdAt), e.groupName, e.actor].filter(Boolean).join(' · '))).join('') : `<div style="font-size:13px;color:${C.muted}">Tarix bo'sh</div>`)
      + (h.nextBefore ? `<button type="button" class="btn s sm" data-more="${esc(h.nextBefore)}" style="align-self:center">Oldingi yozuvlar →</button>` : ''), 'tight');
  }
  const html = `
    ${backhead('Talaba', ['admin', 'rop', 'rec'].includes(store.cab) ? iconbtn('grid', 'Amallar', '', false, 'data-act') : '')}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${stuAvatar({ name: s.name, avatarUrl: s.avatarUrl }, 58)}<div style="flex:1;min-width:0"><div style="font-size:19px;font-weight:700">${esc(s.name)}</div><div style="font-size:13px;color:${C.muted}">${esc([s.serialCode || s.code ? 'ID ' + (s.serialCode || s.code) : '', maskPhone(s.phone)].filter(Boolean).join(' · '))}</div></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${balPill(d.balance)}${(d.groups || []).length ? pill((d.groups.length) + ' ta guruh', C.vio, T.vio) : ''}</div>
      ${d.twoSix ? `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:${d.twoSix.activatedAt ? 'rgba(22,35,59,.05)' : 'rgba(229,72,77,.08)'}"><div style="flex:1;min-width:0"><div style="font-size:12px;color:${C.muted}">2+6 faollashgan sana</div><div style="font-weight:700;font-size:14.5px;color:${d.twoSix.activatedAt ? C.navy : C.bad}">${d.twoSix.activatedAt ? esc(dateLabel(d.twoSix.activatedAt)) : 'Kiritilmagan — oʻqituvchiga hisoblanmaydi'}</div>${d.twoSix.by ? `<div style="font-size:11.5px;color:${C.muted}">${esc(d.twoSix.by)}${d.twoSix.at ? ' · ' + esc(dateLabel(String(d.twoSix.at).slice(0, 10))) : ''}</div>` : ''}</div>${d.twoSix.canEdit ? `<button type="button" class="btn s sm" data-tsedit>${d.twoSix.activatedAt ? 'Oʻzgartirish' : 'Kiritish'}</button>` : ''}</div>` : ''}
      <div class="grid3"><a class="btn s sm" style="width:100%" href="tel:${esc(tel)}">${svg('phone', 16)}Qo'ng'iroq</a><a class="btn s sm" style="width:100%" href="https://t.me/${esc(tel.replace('+', ''))}" target="_blank" rel="noopener">${svg('send', 16)}Telegram</a><a class="btn s sm" style="width:100%" href="sms:${esc(tel)}">${svg('sms', 16)}SMS</a></div>`, '', 'gap:12px')}
    ${perm.canTakePayment ? btn("To'lov qabul qilish", 'wallet', 'p', 'data-pay') : ''}
    ${chips([['main', 'Guruhlar'], ['notes', 'Izohlar'], ['att', 'Davomat'], ['pay', "To'lovlar"], ['lead', 'Lid tarixi'], ['calls', "Qo'ng'iroqlar"], ['sms', 'SMS'], ['hist', 'Tarix']], tab, 't')}
    ${body}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=${b.dataset.t}`, true));
    el.querySelector('[data-tsedit]') && (el.querySelector('[data-tsedit]').onclick = () => twoSixDateSheet(id, d.twoSix?.activatedAt || '', d.today));
    el.querySelectorAll('[data-mon]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=att&mon=${b.dataset.mon}`, true));
    el.querySelectorAll('[data-mb]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=pay&mb=${encodeURIComponent(b.dataset.mb)}${q.bf ? '&bf=' + encodeURIComponent(q.bf) : ''}`, true));
    el.querySelectorAll('[data-more]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=${tab}&bf=${encodeURIComponent(b.dataset.more)}${tab === 'pay' && q.mb ? '&mb=' + encodeURIComponent(q.mb) : ''}`, true));
    el.querySelector('[data-pay]') && (el.querySelector('[data-pay]').onclick = () => payFlow(id));
    el.querySelector('[data-addnote]') && (el.querySelector('[data-addnote]').onclick = () => sheet(`<h3>Izoh qo'shish</h3>${area('Izoh', 'id="nt" rows="4"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
      onMount: (sh, close) => sh.querySelector('[data-ok]').onclick = async () => {
        const text = sh.querySelector('#nt').value.trim(); if (!text) return;
        try { await api(`/api/students/${encodeURIComponent(id)}/notes`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { text } }); close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
      } }));
    el.querySelector('[data-act]') && (el.querySelector('[data-act]').onclick = async () => (await import('./studentflow.js')).studentActions(id, d));
  } };
}
route('/student/:id', profileView);

async function applyPaidPrefs(id) {
  let p = null; try { p = JSON.parse(sessionStorage.getItem('jm_paid_prefs') || 'null'); } catch {}
  if (!p || p.studentId !== id) return; sessionStorage.removeItem('jm_paid_prefs');
  if (p.assistantId) { const list = store.state.students || []; const next = list.map(x => x.id === id ? { ...x, assistantTeacherId: p.assistantId } : x);
    try { const r = await api('/api/state', { method: 'PATCH', body: { students: next } }); store.state.students = (r?.state?.students || next).map(({ password: _p, ...x }) => x); toast('Yordamchi ustoz biriktirildi'); } catch (e) { toast(e.message, true); } }
  if (p.createAppLogin) setTimeout(async () => (await import('./finalflow.js')).appLogin(id), 400);
}
// ── To'lovlar tabi: oylik balans (monthly-balances) + ledger, usul/kassir cheklardan ──
const PM = { cash: 'Naqd', card: 'Karta', bank: "O'tkazma", payme: 'Payme', click: 'Click', uzum: 'Uzum', humo: 'Humo', yonda: 'Yonda (2+6)' };
const KIND = { payment: "To'lov", charge: 'Oylik hisob', debit: "Qo'shimcha hisob", refund: 'Qaytarish', adjust: "Boshlang'ich balans", credit: 'Kredit' };
const dm = v => String(v || '').slice(8, 10) + '.' + String(v || '').slice(5, 7);
async function payTab(id, q) {
  const S = `/api/students/${encodeURIComponent(id)}`;
  const qs = (o) => { const u = new URLSearchParams(Object.entries(o).filter(([, v]) => v)); return u.toString() ? '?' + u : ''; };
  const [mb, led, rc] = await Promise.all([
    api(`${S}/monthly-balances${qs({ limit: '3', before: q.mb })}`).catch(e => ({ error: e.message })),
    api(`${S}/ledger${qs({ limit: '20', before: q.bf })}`).catch(e => ({ error: e.message })),
    api(`${S}/receipts${qs({ limit: '25', before: q.bf })}`).catch(() => ({ items: [] }))]);
  const rcp = new Map((rc.items || []).map(x => [String(x.transactionId), x.snapshot || {}]));
  const MN = ['', 'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  const th = `font-size:12px;color:${C.muted};font-weight:600`;
  const months = mb.items || [];
  const tbl = mb.error ? `<div style="font-size:13px;color:${C.bad}">${esc(mb.error)}</div>` : months.length
    ? `<div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:8px 10px;align-items:center"><span style="${th}">Oy</span><span style="${th};text-align:right">Oy natijasi</span><span style="${th};text-align:right">Qoldiq</span>
      ${months.map(m => `<b style="font-size:14px">${MN[Number(m.month.slice(5, 7))]} ${m.month.slice(0, 4)}</b><span style="text-align:right;font-weight:600;color:${m.delta < 0 ? C.bad : m.delta > 0 ? C.ok : C.navy}">${m.delta > 0 ? '+' : ''}${fmt(m.delta)}</span><span style="text-align:right;font-weight:700;color:${m.closing < 0 ? C.bad : C.navy}">${fmt(m.closing)}</span>`).join('')}</div>
      ${mb.legacyOpeningUnresolved ? `<div style="font-size:12px;color:${C.warn}">Eski (boshlang'ich) qarz hali hisobga kiritilmagan</div>` : ''}
      ${mb.nextBefore ? `<button type="button" class="btn s sm" data-mb="${esc(mb.nextBefore)}" style="align-self:center">Oldingi oylar →</button>` : ''}`
    : `<div style="font-size:13px;color:${C.muted}">Ma'lumot yo'q</div>`;
  const items = led.items || [];
  const list = led.error ? `<div style="font-size:13px;color:${C.bad}">${esc(led.error)}</div>` : items.length ? items.map(e => {
    const pay = e.kind === 'payment', plus = ['payment', 'credit'].includes(e.kind) || (e.kind === 'adjust' && e.amount > 0); const r = rcp.get(String(e.id));
    const sub = pay ? [r ? PM[r.method] || r.method : '', r?.cashierName, !r ? e.groupName : ''].filter(Boolean).join(' · ') || e.groupName || "To'lov" : [KIND[e.kind] || e.kind, e.groupName].filter(Boolean).join(' · ');
    return row(tile(pay ? 'coin' : 'file', pay ? C.ok : C.warn, pay ? T.ok : T.warn, 34), `${dm(e.date)} · ${plus ? '+' : '−'}${fmt(Math.abs(e.amount))}`, sub, e.voided ? pill('Bekor', C.muted, T.grey) : '');
  }).join('') + (led.nextBefore ? `<button type="button" class="btn s sm" data-more="${esc(led.nextBefore)}" style="align-self:center">Oldingi yozuvlar →</button>` : '') : `<div style="font-size:13px;color:${C.muted}">Yozuv yo'q</div>`;
  return card(sect('Oylik balans') + tbl, '', 'gap:10px') + card(sect("To'lovlar va hisob") + list, 'tight');
}

// Dizayndagi 4 usul → CRM usul qiymatlari (studentCash METHODS). Click/Payme — ichida tanlov.
// 2+6 (rahbar 2026-12-04): to'lovda "qaysi sanadan faollashdi?" — majburiy (orqa sana mumkin, kelajak emas)
const tsField = o => o.twoSix?.required ? `<div class="fld" data-ts><label>${esc(o.twoSix.question || '2+6 loyihasida qaysi sanadan faollashdi?')} <span style="color:var(--bad)">*</span></label><input id="tsd" type="date" max="${esc(o.today)}" style="height:50px;border-radius:16px;border:1px solid rgba(22,35,59,.10);background:rgba(255,255,255,.8);padding:0 14px;font-size:15px;color:#16233B;width:100%;box-sizing:border-box"><div style="font-size:12px;color:${C.muted};margin-top:4px">2+6 platforma sanasi · oʻqituvchi maoshi shu sanadan hisoblanadi</div></div>` : '';
const tsValue = (o, sh) => { if (!o.twoSix?.required) return {}; const v = sh.querySelector('#tsd')?.value || ''; if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error('2+6 loyihasida qaysi sanadan faollashdi? Sanani kiriting'); if (v > o.today) throw new Error('2+6 sanasi kelajakda boʻlishi mumkin emas'); return { twoSixActivatedAt: v }; };
// Admin: 2+6 faollashish sanasini kiritish / tahrirlash (o'quvchi kartasi va «sanasi yo'q» ro'yxati)
export function twoSixDateSheet(id, cur, today, name = '', done) {
  const max = today || new Date().toISOString().slice(0, 10);
  sheet(`<div style="font-size:12px;color:${C.muted}">${esc(name || 'Talaba')}</div><h3 style="margin:0">2+6 loyihasida qaysi sanadan faollashdi?</h3>
    <input id="tsd" type="date" value="${esc(cur || '')}" max="${esc(max)}" style="height:50px;border-radius:16px;border:1px solid rgba(22,35,59,.10);background:rgba(255,255,255,.8);padding:0 14px;font-size:15px;width:100%;box-sizing:border-box">
    <div style="font-size:12.5px;color:${C.muted}">Platforma sanasi. Orqa sana mumkin, kelajak emas. Oʻqituvchi maoshi shu sanadan keyingi darslardan hisoblanadi.</div>
    <div id="pe" style="color:var(--bad);font-size:13px;font-weight:600"></div>${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
    onMount: (sh, close) => { sh.querySelector('[data-ok]').onclick = async () => {
      const v = sh.querySelector('#tsd').value; if (!v) return sh.querySelector('#pe').textContent = 'Sanani tanlang'; if (v > max) return sh.querySelector('#pe').textContent = 'Kelajak sana boʻlmaydi';
      try { await api(`/api/twosix/activation/${encodeURIComponent(id)}`, { method: 'PUT', body: { date: v } }); close(); toast('2+6 sanasi saqlandi ✓'); if (done) done(); else dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (err) { sh.querySelector('#pe').textContent = err.message; }
    }; } });
}
// Admin: to'lov qilgan, lekin 2+6 faollashish sanasi yo'q o'quvchilar — tezkor kiritish
route('/twosix-dates', async () => {
  const ms = await api('/api/twosix/activation/missing').catch(e => ({ error: e.message }));
  if (ms.error) return { nobar: true, html: `${backhead('2+6 sanalari')}${card(`<div style="color:${C.bad}">${esc(ms.error)}</div>`)}` };
  const html = `${backhead('2+6 faollashish sanalari')}
    ${card(`<div style="font-size:13px;color:${C.muted};line-height:1.45">2+6 loyihasida qaysi sanadan faollashdi? Platforma sanasi (orqa sana mumkin, kelajak emas). Sana kiritilmaguncha oʻqituvchiga bu oʻquvchi hisoblanmaydi.</div>`)}
    ${ms.items.length ? card(ms.items.map(x => `<div style="display:flex;align-items:center;gap:10px;min-height:56px;padding:6px 0;border-bottom:1px solid rgba(22,35,59,.07)">${stuAvatar({ name: x.name }, 38)}<div style="flex:1;min-width:0"><div style="font-weight:600;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(x.name)}</div><div style="font-size:12px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([x.groups, x.firstPaid ? '1-toʻlov ' + dateLabel(x.firstPaid) : ''].filter(Boolean).join(' · '))}</div></div><button type="button" class="btn s sm" data-tsq="${esc(x.id)}" data-nm="${esc(x.name)}">Kiritish</button></div>`).join(''), 'tight') : empty('Hammasida sana bor ✓', 'check')}`;
  return { nobar: true, html, mount(el) { el.querySelectorAll('[data-tsq]').forEach(b => b.onclick = () => twoSixDateSheet(b.dataset.tsq, '', ms.today, b.dataset.nm)); } };
});
const PAY_M = [['cash', 'Naqd'], ['card', 'Karta'], ['clickpayme', 'Click / Payme'], ['bank', "O'tkazma"]];
async function payFlow(id) {
  let o, prof, rcs;
  try { [o, prof, rcs] = await Promise.all([api(`/api/students/${encodeURIComponent(id)}/payment-options`), api(`/api/students/${encodeURIComponent(id)}`).catch(() => ({})), api('/api/receipt-delivery/settings').catch(e => ({ error: e.message }))]); }
  catch (e) { return toast(e.message, true); }
  const mem = (o.memberships || []).filter(m => m.canPay);
  if (!mem.length) return toast("To'lov qabul qilinadigan guruh yo'q", true);
  const allowed = new Set((o.methods || []).map(m => m.id));
  const grp = gid => (prof.groups || []).find(g => g.id === gid) || {};
  const subOf = m => [grp(m.groupId).course || m.groupName, `${monthName()} oyi`].filter(Boolean).join(' · ');
  const st = rcs?.settings || rcs || {};
  const rcRow = rcs?.error ? `<span style="font-size:12.5px;color:${C.muted}">—</span>` : st.enabled ? pill('Yoqilgan', C.ok, T.ok) : pill("O'chirilgan", C.muted, T.grey);
  sheet(`<div style="display:flex;align-items:center;gap:12px">${stuAvatar({ name: o.student?.name || prof.student?.name || '', avatarUrl: prof.student?.avatarUrl }, 46)}<div style="flex:1;min-width:0"><div style="font-size:12px;color:${C.muted}">To'lov qabul qilish</div><div style="font-weight:700;font-size:16px">${esc(o.student?.name || prof.student?.name || '')}</div><div style="font-size:12.5px;color:${C.muted}" data-sub>${esc(subOf(mem[0]))}</div></div></div>
    ${mem.length > 1 ? select('Guruh', mem.map(m => [m.memberId, `${m.groupName || 'Guruh'} · ${fmt(m.balance?.amount ?? 0)}`]), mem[0].memberId, 'id="mm"') : ''}
    <div class="fld"><label>To'lov turi</label><div style="display:flex;gap:8px"><button type="button" class="chip on">Oylik</button></div></div>
    <div class="fld"><label>Summa</label><div style="display:flex;align-items:baseline;gap:8px;border-radius:16px;background:rgba(255,255,255,.75);padding:10px 14px"><input id="am" inputmode="numeric" placeholder="0" style="flex:1;min-width:0;border:0;background:transparent;font-size:30px;font-weight:800;letter-spacing:-.6px;outline:none;color:var(--navy)"><span style="font-weight:700;color:${C.muted}">so'm</span></div></div>
    <div class="fld"><label>To'lov usuli</label><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${PAY_M.filter(([k]) => k === 'clickpayme' ? ['click', 'payme', 'uzum', 'humo'].some(x => allowed.has(x)) : allowed.has(k)).map(([k, l], i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-mt="${k}" style="justify-content:center">${esc(l)}</button>`).join('')}</div>
      <div data-cp style="display:none;gap:8px;margin-top:8px">${['click', 'payme', 'uzum', 'humo'].filter(k => allowed.has(k)).map((k, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-cpm="${k}">${PM[k]}</button>`).join('')}</div></div>
    ${tsField(o)}
    ${field('Izoh (ixtiyoriy)', 'id="nt"')}
    ${card(`<div style="display:flex;align-items:center;gap:10px">${tile('send', C.brand, T.brand, 34)}<div style="flex:1;min-width:0"><b style="font-size:14px">Chek</b><div style="font-size:12.5px;color:${C.muted}">Telegram + SMS orqali ota-onaga · umumiy sozlama</div></div>${rcRow}</div>`, 'tight')}
    <div id="pe" style="color:var(--bad);font-size:13px;font-weight:600"></div>
    ${btn("To'lovni qabul qilish", 'check', 'ok', 'data-ok')}`, {
    onMount: (sh, close) => {
      let method = sh.querySelector('[data-mt]')?.dataset.mt; let cp = sh.querySelector('[data-cpm]')?.dataset.cpm || ''; const key = crypto.randomUUID();
      const cur = () => mem.find(x => x.memberId === (sh.querySelector('#mm')?.value || mem[0].memberId));
      sh.querySelector('#mm') && (sh.querySelector('#mm').onchange = () => { sh.querySelector('[data-sub]').textContent = subOf(cur()); });
      sh.querySelector('#am').oninput = e => { const d = e.target.value.replace(/\D/g, ''); e.target.value = d ? fmt(Number(d)) : ''; };
      sh.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { sh.querySelectorAll('[data-mt]').forEach(x => x.classList.remove('on')); b.classList.add('on'); method = b.dataset.mt; sh.querySelector('[data-cp]').style.display = method === 'clickpayme' ? 'flex' : 'none'; });
      sh.querySelectorAll('[data-cpm]').forEach(b => b.onclick = () => { sh.querySelectorAll('[data-cpm]').forEach(x => x.classList.remove('on')); b.classList.add('on'); cp = b.dataset.cpm; });
      sh.querySelector('[data-ok]').onclick = async e => {
        const m = cur();
        const amount = Number(String(sh.querySelector('#am').value).replace(/\D/g, ''));
        if (!amount || amount < (o.minPaymentAmount || 1000)) return sh.querySelector('#pe').textContent = `Summani kiriting (kamida ${fmt(o.minPaymentAmount || 1000)})`;
        if (m.maxPaymentAmount && amount > m.maxPaymentAmount) return sh.querySelector('#pe').textContent = `Ko'pi bilan ${fmt(m.maxPaymentAmount)} so'm`;
        const realMethod = method === 'clickpayme' ? cp : method; if (!realMethod) return sh.querySelector('#pe').textContent = "To'lov usulini tanlang";
        let ts; try { ts = tsValue(o, sh); } catch (er) { return sh.querySelector('#pe').textContent = er.message; }
        e.target.disabled = true;
        try {
          const body = { groupId: m.groupId, memberId: m.memberId, amount, method: realMethod, date: o.today, ...ts };
          const note = sh.querySelector('#nt').value.trim(); if (note) body.note = note;
          await api(`/api/students/${encodeURIComponent(id)}/payments`, { method: 'POST', body, headers: { 'X-Cash-Actor-Id': o.actorId || store.user.id, 'Idempotency-Key': key } });
          close(); toast(`${money(amount)} qabul qilindi ✓`); dropCache('cash');
          await applyPaidPrefs(id);
          dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (err) { sh.querySelector('#pe').textContent = err.message; e.target.disabled = false; }
      };
    }
  });
}
// J-Cash: to'lov qabul qilish — to'liq ekran (payFlow bilan bir xil API va tekshiruvlar)
const PAY_IC = { cash: 'wallet', card: 'cardw', clickpayme: 'mobile', bank: 'send' };
route('/pay/:id', async ({ id, q }) => {
  const [o, prof, rcs] = await Promise.all([api(`/api/students/${encodeURIComponent(id)}/payment-options`), api(`/api/students/${encodeURIComponent(id)}`).catch(() => ({})), api('/api/receipt-delivery/settings').catch(e => ({ error: e.message }))]);
  const mem = (o.memberships || []).filter(m => m.canPay);
  const nm = o.student?.name || prof.student?.name || "O'quvchi";
  if (!mem.length) return { nobar: true, html: `${backhead("To'lov qabul qilish")}${empty("To'lov qabul qilinadigan guruh yo'q", 'wallet')}` };
  const allowed = new Set((o.methods || []).map(m => m.id));
  const grp = gid => (prof.groups || []).find(g => g.id === gid) || {};
  const subOf = m => [grp(m.groupId).course || m.groupName, `${monthName()} oyi`].filter(Boolean).join(' · ');
  const st = rcs?.settings || rcs || {};
  const ms = PAY_M.filter(([k]) => k === 'clickpayme' ? ['click', 'payme', 'uzum', 'humo'].some(x => allowed.has(x)) : allowed.has(k));
  const m0 = mem.find(m => m.memberId === q.m) || mem[0];
  const due = Number(m0.balance?.amount) < 0 ? Math.abs(Number(m0.balance.amount)) : (Number(m0.monthlyPrice || m0.price) || 0);
  const mb = (k, l, on) => `<button type="button" data-mt="${k}" style="height:56px;border-radius:16px;font-size:14px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;${on ? `background:${C.navy};color:#fff;border:0` : `background:rgba(255,255,255,.7);color:${C.navy};border:1px solid rgba(22,35,59,.10)`}">${svg(PAY_IC[k] || 'wallet', 18)}${esc(l)}</button>`;
  const html = `<div style="display:flex;flex-direction:column;gap:14px;min-height:calc(100dvh - var(--safe-t) - var(--safe-b) - 48px)">${backhead("To'lov qabul qilish")}
    <div class="g" style="border-radius:22px;padding:12px"><div style="display:flex;align-items:center;gap:12px;padding:10px 0">${stuAvatar({ name: nm, avatarUrl: prof.student?.avatarUrl }, 40)}<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(nm)}</div><div data-sub style="font-size:12.5px;color:${C.muted};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(subOf(m0))}</div></div>${pill('Oylik')}</div>
      ${mem.length > 1 ? select('Guruh', mem.map(m => [m.memberId, `${m.groupName || 'Guruh'} · ${fmt(m.balance?.amount ?? 0)}`]), m0.memberId, 'id="mm"') : ''}</div>
    <label style="text-align:center;padding:6px 0;display:block"><div style="font-size:13px;color:${C.muted};font-weight:600">Summa</div><div style="display:inline-flex;align-items:baseline;gap:6px;font-size:40px;font-weight:800;letter-spacing:-1px"><input id="am" inputmode="numeric" placeholder="0" value="${due ? fmt(due) : ''}" aria-label="Summa" style="width:${Math.max(2, (due ? fmt(due) : '0').length) * 0.62}em;max-width:260px;border:0;background:transparent;outline:none;font:inherit;letter-spacing:inherit;color:${C.navy};text-align:right"><span style="font-size:18px;color:${C.muted}">so'm</span></div></label>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px">${ms.map(([k, l], i) => mb(k, l, i === 0)).join('')}</div>
    <div data-cp style="display:none;gap:8px">${['click', 'payme', 'uzum', 'humo'].filter(k => allowed.has(k)).map((k, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-cpm="${k}">${PM[k]}</button>`).join('')}</div>
    ${tsField(o)}
    <label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Izoh<span style="display:flex;align-items:center;gap:10px;height:50px;box-sizing:content-box;padding:0 14px;border-radius:16px;background:rgba(255,255,255,.8);border:1px solid rgba(22,35,59,.10)"><span style="color:${C.muted};display:flex">${svg('note', 18)}</span><input id="nt" value="${esc(cap(monthName()))} oyi uchun" aria-label="Izoh" style="flex:1;min-width:0;width:100%;border:0;outline:0;background:transparent;font-size:15px;color:#16233B;font-weight:500"></span></label>
    <div class="g" style="border-radius:20px;padding:14px"><div style="display:flex;justify-content:space-between;gap:8px;font-size:14px"><span style="color:${C.muted}">Chek</span><span style="font-weight:600">${rcs?.error ? '—' : st.enabled === false ? "O'chirilgan" : 'Telegram + SMS orqali ota-onaga'}</span></div></div>
    <div id="pe" style="color:var(--bad);font-size:13px;font-weight:600"></div><div style="flex:1"></div>
    ${btn("To'lovni qabul qilish", 'check', 'p', 'data-ok')}</div>`;
  return { nobar: true, html, mount(sh) {
    let method = ms[0]?.[0]; let cp = sh.querySelector('[data-cpm]')?.dataset.cpm || ''; const key = crypto.randomUUID();
    const cur = () => mem.find(x => x.memberId === (sh.querySelector('#mm')?.value || m0.memberId));
    sh.querySelector('#mm') && (sh.querySelector('#mm').onchange = () => { sh.querySelector('[data-sub]').textContent = subOf(cur()); });
    const am = sh.querySelector('#am'); am.oninput = e => { const d = e.target.value.replace(/\D/g, ''); e.target.value = d ? fmt(Number(d)) : ''; e.target.style.width = Math.max(2, e.target.value.length) * 0.62 + 'em'; };
    sh.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { method = b.dataset.mt; sh.querySelectorAll('[data-mt]').forEach(x => { const on = x === b; x.style.background = on ? C.navy : 'rgba(255,255,255,.7)'; x.style.color = on ? '#fff' : C.navy; x.style.border = on ? '0' : '1px solid rgba(22,35,59,.10)'; }); sh.querySelector('[data-cp]').style.display = method === 'clickpayme' ? 'flex' : 'none'; });
    sh.querySelectorAll('[data-cpm]').forEach(b => b.onclick = () => { sh.querySelectorAll('[data-cpm]').forEach(x => x.classList.remove('on')); b.classList.add('on'); cp = b.dataset.cpm; });
    sh.querySelector('[data-ok]').onclick = async e => {
      const m = cur(); const pe = sh.querySelector('#pe');
      const amount = Number(String(am.value).replace(/\D/g, ''));
      if (!amount || amount < (o.minPaymentAmount || 1000)) return pe.textContent = `Summani kiriting (kamida ${fmt(o.minPaymentAmount || 1000)})`;
      if (m.maxPaymentAmount && amount > m.maxPaymentAmount) return pe.textContent = `Ko'pi bilan ${fmt(m.maxPaymentAmount)} so'm`;
      const realMethod = method === 'clickpayme' ? cp : method; if (!realMethod) return pe.textContent = "To'lov usulini tanlang";
      let ts; try { ts = tsValue(o, sh); } catch (er) { return pe.textContent = er.message; }
      e.currentTarget.disabled = true; const bt = e.currentTarget;
      try {
        const body = { groupId: m.groupId, memberId: m.memberId, amount, method: realMethod, date: o.today, ...ts };
        const note = sh.querySelector('#nt').value.trim(); if (note) body.note = note;
        await api(`/api/students/${encodeURIComponent(id)}/payments`, { method: 'POST', body, headers: { 'X-Cash-Actor-Id': o.actorId || store.user.id, 'Idempotency-Key': key } });
        toast(`${money(amount)} qabul qilindi ✓`); dropCache('cash'); await applyPaidPrefs(id); history.back();
      } catch (err) { pe.textContent = err.message; bt.disabled = false; }
    };
  } };
});
const cap = t => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
export { payFlow };

// ── Tahrirlash: profil ustida «Talabani tahrirlash» pastki oynasi ─────────────
export async function editSheet(id, d) {
  let r; try { r = await api(`/api/students/${encodeURIComponent(id)}/records`); } catch (e) { return toast(e.message, true); }
  const s = d?.student || {}; const g = (d?.groups || [])[0] || {};
  const sub = [s.serialCode || s.code ? 'ID ' + (s.serialCode || s.code) : '', g.name, g.course].filter(Boolean).join(' · ');
  sheet(`<div style="display:flex;align-items:center;gap:12px">${stuAvatar({ name: r.name, avatarUrl: s.avatarUrl }, 46)}<div style="flex:1;min-width:0"><div style="font-size:12px;color:${C.muted}">Talaba</div><div style="font-weight:700;font-size:16px">${esc(r.name)}</div>${sub ? `<div style="font-size:12.5px;color:${C.muted}">${esc(sub)}</div>` : ''}</div></div>
    <h3 style="margin-top:4px">Talabani tahrirlash</h3>
    ${field('F.I.Sh.', 'id="nm"', r.name || '')}${field('Talaba telefoni', 'id="ph" inputmode="tel" placeholder="+998"', r.phone || '')}${field('Ota-ona telefoni', 'id="pp" inputmode="tel" placeholder="+998"', r.parentPhone || '')}
    ${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
    onMount: (sh, close) => sh.querySelector('[data-ok]').onclick = async ev => {
      const v = { name: sh.querySelector('#nm').value.trim(), phone: sh.querySelector('#ph').value.trim(), parentPhone: sh.querySelector('#pp').value.trim() };
      const fields = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== (r[k] || '')));
      if (!Object.keys(fields).length) return close();
      const b = ev.currentTarget; b.disabled = true;
      try { await api(`/api/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: { expectedRevision: r.recordRevision, fields } }); close(); toast('Saqlandi'); go(`/student/${encodeURIComponent(id)}`, true); }
      catch (e) { toast(e.message, true); b.disabled = false; }
    } });
}
route('/student/:id/edit', async ({ id }) => {
  const v = await profileView({ id, q: {} });
  return { ...v, mount(el) { v.mount(el); api(`/api/students/${encodeURIComponent(id)}`).then(d => editSheet(id, d)).catch(e => toast(e.message, true)); } };
});

// ── Yangi o'quvchi ──────────────────────────────────────────────────────────
route('/students/new', async () => {
  const opt = await cached('stuopt', () => api('/api/students/options'));
  const groups = opt.groups || []; const canParent = ['admin', 'rop'].includes(store.cab);
  return { nobar: true, html: `${backhead("Yangi o'quvchi")}${card(`${field('F.I.Sh.', 'id="nm"')}${field('Talaba telefoni', 'id="ph" inputmode="tel" placeholder="+998"')}${canParent ? field('Ota-ona telefoni', 'id="pp" inputmode="tel" placeholder="+998"') : ''}${select('Kurs', (opt.courses || []).map(c => [c.id, c.name]), '', 'id="cr"')}${select('Guruh (ixtiyoriy)', [['', 'Keyinroq'], ...groups.map(g => [g.id, g.name])], '', 'id="gr"')}`, '', 'gap:12px')}${btn('Saqlash', 'check', 'p', 'data-ok')}`,
    mount(el) { el.querySelector('[data-ok]').onclick = async () => {
      const name = el.querySelector('#nm').value.trim(); if (!name) return toast('F.I.Sh. kiriting', true);
      if (!el.querySelector('#cr').value) return toast('Kursni tanlang', true);
      const key = 'jm' + crypto.randomUUID().replace(/-/g, '');
      const send = async ack => {
        const body = { name, phone: el.querySelector('#ph').value.trim(), courseId: el.querySelector('#cr').value, requestKey: key };
        if (ack?.length) body.acknowledgedStudentIds = ack;
        const r = await api('/api/students', { method: 'POST', body });
        const sid = r.student?.id; const gid = el.querySelector('#gr').value; const pp = el.querySelector('#pp')?.value.trim();
        // CRM yaratish API ota-ona telefonini qabul qilmaydi — yaratilgandan keyin /records orqali yoziladi
        if (sid && pp) await api(`/api/students/${encodeURIComponent(sid)}/records`).then(rec => api(`/api/students/${encodeURIComponent(sid)}`, { method: 'PATCH', body: { expectedRevision: rec.recordRevision, fields: { parentPhone: pp } } })).catch(e => toast('Ota-ona telefoni: ' + e.message, true));
        if (sid && gid) await api(`/api/groups/${encodeURIComponent(gid)}/members`, { method: 'POST', body: { studentId: sid, startDate: iso() } }).catch(e => toast(e.message, true));
        dropCache('groups'); toast("O'quvchi qo'shildi"); go(`/student/${encodeURIComponent(sid)}`, true);
      };
      try { await send(); }
      catch (e) {
        const m = e.data?.matches;
        if (e.status === 409 && Array.isArray(m) && m.length) {
          sheet(`<h3>Bu raqam bilan o'quvchi bor</h3>${m.map(x => `<a class="opt" href="#/student/${encodeURIComponent(x.id)}">${esc(x.name)} · ${esc(x.phone || '')}</a>`).join('')}<div style="font-size:13px;color:var(--muted)">Baribir yangi o'quvchi yaratilsinmi?</div>${btn('Ha, yangisini yaratish', 'plus', 'p', 'data-y')}`,
            { onMount: (sh, close) => sh.querySelector('[data-y]').onclick = async () => { close(); try { await send(m.map(x => x.id)); } catch (e2) { toast(e2.message, true); } } });
        } else toast(e.message, true);
      }
    }; } };
});
