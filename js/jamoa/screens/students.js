// O'quvchilar: ro'yxat, profil, to'lov qabul qilish, izohlar, tarix
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, debounce, iso, cached, dropCache, monthKey } from '../core.js';
import { maskPhone, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, skel, STU_G } from '../ui.js';

const LIFE = [['active', "Faol o'quvchilar"], ['trial', 'Sinov darsidagilar'], ['frozen', 'Muzlatilganlar'], ['left', 'Tark etganlar'], ['graduated', 'Tamomlaganlar'], ['unassigned', 'Guruhsizlar']];
const lifeLabel = v => (LIFE.find(x => x[0] === v) || [, v || '—'])[1];
const lifePill = v => ({ active: pill('Faol', C.ok, T.ok), trial: pill('Sinov', C.brand, T.brand), frozen: pill('Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)'), left: pill('Tark etgan', C.bad, T.bad), graduated: pill('Bitirgan', C.vio, T.vio) }[v] || pill(lifeLabel(v), C.muted, T.grey));
export const balPill = b => {
  const a = b?.amount; if (a === null || a === undefined) return pill('0', C.muted, T.grey);
  return a < 0 ? pill(`${fmt(a)} · Qarzdor`, C.bad, T.bad) : a > 0 ? pill(`+${fmt(a)} · Avans`, C.ok, T.ok) : pill('0', C.muted, T.grey);
};
export const stuAvatar = (s, size = 42) => avatar(s.name, size, { src: s.avatarUrl || s.avatar || '', bg: STU_G });

let _opts = null;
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
  const html = `
    ${tophead("O'quvchilar", "Sinovdan faol ta'limgacha yagona ro'yxat", `${iconbtn('check', sel ? 'Tanlashni yopish' : 'Tanlash', '', sel, 'data-sel')}${iconbtn('filter', 'Filtrlar', '', fOn, 'data-debt')}${['admin', 'rop', 'rec'].includes(store.cab) ? iconbtn('plus', "Yangi o'quvchi", '#/students/new') : ''}`)}
    ${chips(LIFE, q.s ? '' : life, 'l')}
    ${chips([['', 'Barcha kurslar'], ...(opts.courses || []).slice(0, 8).map(c => [c.id, c.name])], q.c || '', 'cc')}
    ${search("Ism, telefon yoki ID", q.s || '')}
    ${sel ? `<div style="display:flex;align-items:center;gap:10px"><b data-cnt style="flex:1">0 ta tanlandi</b>${btn('Amallar', 'right', 'p sm', 'data-bulk')}</div>` : ''}
    ${data.error ? empty(data.error) : list.length ? card(list.map(s => sel ? `<label class="row" style="cursor:pointer"><input type="checkbox" data-pick="${esc(s.id)}" style="width:20px;height:20px">${stuAvatar(s)}<div class="m"><div class="tt">${esc(s.name)}</div><div class="ss">${esc([(s.groups || []).map(g => g.name).join(', '), phoneMask(s.phone)].filter(Boolean).join(' · '))}</div></div>${balPill(s.balance)}</label>` : row(stuAvatar(s), s.name, [s.groups?.[0]?.name || s.groups?.[0]?.groupName, s.managerName].filter(Boolean).join(' · ') || phoneMask(s.phone), balPill(s.balance), `#/student/${encodeURIComponent(s.id)}`)).join(''), 'tight') : empty("O'quvchi topilmadi", 'rocket')}
    ${pg.totalPages > 1 ? `<div style="display:flex;gap:10px;align-items:center;justify-content:center">${pg.page > 1 ? btn('Oldingi', 'back', 's sm', 'data-pp') : ''}<span style="font-size:13px;color:${C.muted}">${pg.page} / ${pg.totalPages} · Jami ${pg.totalItems}</span>${pg.page < pg.totalPages ? btn('Keyingi', 'right', 's sm', 'data-np') : ''}</div>` : `<div style="text-align:center;font-size:13px;color:${C.muted}">Jami: ${pg.totalItems ?? list.length} ta</div>`}`;
  return { html, mount(el) {
    const nav = p => go('/students?' + new URLSearchParams(Object.fromEntries(Object.entries({ l: life, s: q.s || '', b: q.b || '', c: q.c || '', g: q.g || '', t: q.t || '', m: q.m || '', sel: q.sel || '', ...p }).filter(([, v]) => v))).toString(), true);
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l, s: '', p: '' }));
    el.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => nav({ c: b.dataset.cc, p: '' }));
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
route('/student/:id', async ({ id, q }) => {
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
    const led = await api(`/api/students/${encodeURIComponent(id)}/ledger`).catch(() => null);
    const items = led?.entries || led?.items || led?.ledger || [];
    body = card(sect("To'lovlar va hisob") + (items.length ? items.slice(0, 60).map(e => row(tile(e.kind === 'payment' ? 'coin' : 'file', e.kind === 'payment' ? C.ok : C.warn, e.kind === 'payment' ? T.ok : T.warn, 34), e.kind === 'payment' ? "To'lov" : ({ charge: 'Oylik hisob', debit: "Qo'shimcha hisob", refund: 'Qaytarish', adjust: "Boshlang'ich balans", credit: 'Kredit' })[e.kind] || 'Yozuv', [dateLabel(e.date), e.groupName, e.method].filter(Boolean).join(' · '), `<b style="color:${e.kind === 'payment' ? C.ok : C.navy};${e.voidedAt ? 'text-decoration:line-through;opacity:.5' : ''}">${e.kind === 'payment' ? '+' : '−'}${fmt(e.amount)}</b>`)).join('') : `<div style="font-size:13px;color:${C.muted}">Yozuv yo'q</div>`), 'tight');
  } else if (tab === 'notes') {
    const n = await api(`/api/students/${encodeURIComponent(id)}/notes`).catch(() => ({ notes: [] }));
    const notes = n.notes || n.items || [];
    body = card(sect('Izohlar', perm.canWriteNotes ? "Qo'shish" : '', '', 'data-addnote') + (notes.length ? notes.map(x => `<div style="padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07)"><div style="display:flex;justify-content:space-between;font-size:12px;color:${C.muted}"><b style="color:${C.navy}">${esc(x.authorName || x.author || '—')}</b><span>${dateLabel(x.createdAt)}</span></div><div style="font-size:14px;margin-top:3px;line-height:1.45;white-space:pre-wrap">${esc(x.text || x.body || '')}</div></div>`).join('') : `<div style="font-size:13px;color:${C.muted}">Izoh yo'q</div>`), '', 'gap:4px');
  } else if (['att', 'lead', 'calls', 'sms'].includes(tab)) {
    const F = await import('./studentflow.js');
    body = tab === 'att' ? await F.attTab(id, q.mon || monthKey()) : tab === 'lead' ? await F.leadTab(id, q.bf) : tab === 'calls' ? await F.callsTab(id, q.bf) : await F.smsTab(id, q.bf);
  } else if (tab === 'hist') {
    const h = await api(`/api/students/${encodeURIComponent(id)}/audit`).catch(() => ({}));
    const items = h.items || h.events || h.audit || [];
    body = card(sect('Tarix') + (items.length ? items.slice(0, 60).map(e => row(tile('clock', C.muted, T.grey, 32), e.title || e.action || e.type || 'Hodisa', [dateLabel(e.createdAt || e.at), e.actorName || e.actor].filter(Boolean).join(' · '))).join('') : `<div style="font-size:13px;color:${C.muted}">Tarix bo'sh</div>`), 'tight');
  }
  const html = `
    ${backhead('Talaba', ['admin', 'rop', 'rec'].includes(store.cab) ? iconbtn('grid', 'Amallar', '', false, 'data-act') : '')}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${stuAvatar({ name: s.name, avatarUrl: s.avatarUrl }, 58)}<div style="flex:1;min-width:0"><div style="font-size:19px;font-weight:700">${esc(s.name)}</div><div style="font-size:13px;color:${C.muted}">${esc([s.serialCode || s.code ? 'ID ' + (s.serialCode || s.code) : '', maskPhone(s.phone)].filter(Boolean).join(' · '))}</div></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${balPill(d.balance)}${(d.groups || []).length ? pill((d.groups.length) + ' ta guruh', C.vio, T.vio) : ''}</div>
      <div class="grid3"><a class="btn s sm" style="width:100%" href="tel:${esc(tel)}">${svg('phone', 16)}Qo'ng'iroq</a><a class="btn s sm" style="width:100%" href="https://t.me/${esc(tel.replace('+', ''))}" target="_blank" rel="noopener">${svg('send', 16)}Telegram</a><a class="btn s sm" style="width:100%" href="sms:${esc(tel)}">${svg('sms', 16)}SMS</a></div>`, '', 'gap:12px')}
    ${perm.canTakePayment ? btn("To'lov qabul qilish", 'wallet', 'p', 'data-pay') : ''}
    ${chips([['main', 'Guruhlar'], ['notes', 'Izohlar'], ['att', 'Davomat'], ['pay', "To'lovlar"], ['lead', 'Lid tarixi'], ['calls', "Qo'ng'iroqlar"], ['sms', 'SMS'], ['hist', 'Tarix']], tab, 't')}
    ${body}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=${b.dataset.t}`, true));
    el.querySelectorAll('[data-mon]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=att&mon=${b.dataset.mon}`, true));
    el.querySelectorAll('[data-more]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=${tab}&bf=${encodeURIComponent(b.dataset.more)}`, true));
    el.querySelector('[data-pay]') && (el.querySelector('[data-pay]').onclick = () => payFlow(id));
    el.querySelector('[data-addnote]') && (el.querySelector('[data-addnote]').onclick = () => sheet(`<h3>Izoh qo'shish</h3>${area('Izoh', 'id="nt" rows="4"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
      onMount: (sh, close) => sh.querySelector('[data-ok]').onclick = async () => {
        const text = sh.querySelector('#nt').value.trim(); if (!text) return;
        try { await api(`/api/students/${encodeURIComponent(id)}/notes`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { text } }); close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
      } }));
    el.querySelector('[data-act]') && (el.querySelector('[data-act]').onclick = async () => (await import('./studentflow.js')).studentActions(id, d));
  } };
});

async function applyPaidPrefs(id) {
  let p = null; try { p = JSON.parse(sessionStorage.getItem('jm_paid_prefs') || 'null'); } catch {}
  if (!p || p.studentId !== id) return; sessionStorage.removeItem('jm_paid_prefs');
  if (p.assistantId) { const list = store.state.students || []; const next = list.map(x => x.id === id ? { ...x, assistantTeacherId: p.assistantId } : x);
    try { const r = await api('/api/state', { method: 'PATCH', body: { students: next } }); store.state.students = (r?.state?.students || next).map(({ password: _p, ...x }) => x); toast('Yordamchi ustoz biriktirildi'); } catch (e) { toast(e.message, true); } }
  if (p.createAppLogin) setTimeout(async () => (await import('./finalflow.js')).appLogin(id), 400);
}
async function payFlow(id) {
  let o; try { o = await api(`/api/students/${encodeURIComponent(id)}/payment-options`); } catch (e) { return toast(e.message, true); }
  const mem = (o.memberships || []).filter(m => m.canPay);
  if (!mem.length) return toast("To'lov qabul qilinadigan guruh yo'q", true);
  sheet(`<h3>To'lov qabul qilish</h3>
    ${select('Guruh', mem.map(m => [m.memberId, `${m.groupName || 'Guruh'} · ${fmt(m.balance?.amount ?? 0)}`]), mem[0].memberId, 'id="mm"')}
    ${field("Summa (so'm)", 'id="am" inputmode="numeric" placeholder="400000"')}
    <div class="fld"><label>To'lov usuli</label><div style="display:flex;flex-wrap:wrap;gap:8px">${(o.methods || []).map((m, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-mt="${esc(m.id)}">${esc(m.label)}</button>`).join('')}</div></div>
    ${field('Sana', `id="dt" type="date" max="${o.today}"`, o.today)}
    ${field('Izoh (ixtiyoriy)', 'id="nt"')}
    <div id="pe" style="color:var(--bad);font-size:13px;font-weight:600"></div>
    ${btn("To'lovni qayd etish", 'check', 'ok', 'data-ok')}`, {
    onMount: (sh, close) => {
      let method = o.methods?.[0]?.id; const key = crypto.randomUUID();
      sh.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { sh.querySelectorAll('[data-mt]').forEach(x => x.classList.remove('on')); b.classList.add('on'); method = b.dataset.mt; });
      sh.querySelector('[data-ok]').onclick = async e => {
        const m = mem.find(x => x.memberId === sh.querySelector('#mm').value);
        const amount = Number(String(sh.querySelector('#am').value).replace(/\D/g, ''));
        if (!amount || amount < 1000) return sh.querySelector('#pe').textContent = 'Summani kiriting (kamida 1 000)';
        e.target.disabled = true;
        try {
          const body = { groupId: m.groupId, memberId: m.memberId, amount, method, date: sh.querySelector('#dt').value };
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
export { payFlow };

// ── Tahrirlash ──────────────────────────────────────────────────────────────
route('/student/:id/edit', async ({ id }) => {
  const r = await api(`/api/students/${encodeURIComponent(id)}/records`).catch(() => null);
  const s = r?.student || r || {};
  return { nobar: true, html: `${backhead("Tahrirlash")}${card(`${field('Ism familiya', 'id="nm"', s.name || '')}${field('Telefon', 'id="ph" inputmode="tel"', s.phone || '')}${field('Ota-ona telefoni', 'id="pp" inputmode="tel"', s.parentPhone || '')}`, '', 'gap:12px')}${btn('Saqlash', 'check', 'p', 'data-ok')}`,
    mount(el) { el.querySelector('[data-ok]').onclick = async () => {
      try { await api(`/api/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: { name: el.querySelector('#nm').value.trim(), phone: el.querySelector('#ph').value.trim(), parentPhone: el.querySelector('#pp').value.trim(), revision: r?.revision } }); toast('Saqlandi'); history.back(); }
      catch (e) { toast(e.message, true); }
    }; } };
});

// ── Yangi o'quvchi ──────────────────────────────────────────────────────────
route('/students/new', async () => {
  const opt = await cached('stuopt', () => api('/api/students/options'));
  const groups = opt.groups || [];
  return { nobar: true, html: `${backhead("Yangi o'quvchi")}${card(`${field('Ism familiya', 'id="nm"')}${field('Telefon', 'id="ph" inputmode="tel" placeholder="+998"')}${select('Kurs', (opt.courses || []).map(c => [c.id, c.name]), '', 'id="cr"')}${select('Guruh', [['', 'Keyinroq'], ...groups.map(g => [g.id, g.name])], '', 'id="gr"')}`, '', 'gap:12px')}${btn("Qo'shish", 'plus', 'p', 'data-ok')}`,
    mount(el) { el.querySelector('[data-ok]').onclick = async () => {
      const name = el.querySelector('#nm').value.trim(); if (!name) return toast('Ismni kiriting', true);
      const key = 'jm' + crypto.randomUUID().replace(/-/g, '');
      const send = async ack => {
        const body = { name, phone: el.querySelector('#ph').value.trim(), courseId: el.querySelector('#cr').value, requestKey: key };
        if (ack?.length) body.acknowledgedStudentIds = ack;
        const r = await api('/api/students', { method: 'POST', body });
        const sid = r.student?.id; const gid = el.querySelector('#gr').value;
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
