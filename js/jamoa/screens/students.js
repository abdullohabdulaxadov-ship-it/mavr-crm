// O'quvchilar: ro'yxat, profil, to'lov qabul qilish, izohlar, tarix
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, debounce, iso, cached, dropCache, monthKey, monthName } from '../core.js';
import { ifield, maskPhone, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, skel, STU_G, wirehead } from '../ui.js';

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
// J-Students (kanvas): 1-qator — bo'limlar, 2-qator — Hammasi · Kurs · toifalar (2+6 / Kelajak kasblari / Ilm-fan / Naqd);
// Filtr, Tanlash va Sinov darsidagilar — qatorlar oxirida (kanvasdagi ko'rinish o'zgarmaydi). Avatar — Student App rasmi yoki bosh harf.
const CATS = [['2+6', '2+6 dasturi'], ['kasblar', 'Kelajak kasblari'], ['ilm-fan', 'Ilm-fan'], ['naqd', "Naqd to'lov"]];
const balTxt = b => { const a = b?.amount; return a === null || a === undefined ? '—' : a < 0 ? fmt(a) : a > 0 ? `+${fmt(a)}` : '0'; };
route('/students', async ({ q }) => {
  const life = q.l || 'active';
  const params = new URLSearchParams({ pageSize: '50', page: q.p || '1' });
  if (q.s) params.set('q', q.s); else if (life !== 'all') params.set('lifecycle', life);
  if (q.b) params.set('balanceState', q.b);
  if (q.k) params.set('category', q.k);
  for (const [k, n] of [['c', 'courseId'], ['g', 'groupId'], ['t', 'teacherId'], ['m', 'managerId']]) if (q[k]) params.set(n, q[k]);
  const sel = q.sel === '1'; const fOn = ['c', 'g', 't', 'm', 'b'].some(k => q[k]);
  const [data, opts] = await Promise.all([api('/api/students?' + params).catch(e => ({ data: [], error: e.message, pagination: {} })), cachedOpts()]);
  const list = data.data || []; const pg = data.pagination || {};
  const CH = on => `flex-shrink:0;height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:600;white-space:nowrap;${on ? 'background:#16233B;color:#fff;border:1px solid #16233B' : 'background:rgba(255,255,255,.6);color:#16233B;border:1px solid rgba(255,255,255,.9)'}`;
  const debtPill = b => { const a = b?.amount; if (a === null || a === undefined) return pill('—', C.muted, T.grey); return a < 0 ? `<span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:rgba(220,38,38,0.10);color:#DC2626;font-size:12px;font-weight:600;white-space:nowrap">${fmt(a)} · to'lanmagan</span>` : a > 0 ? `<span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:rgba(21,128,61,0.12);color:#15803D;font-size:12px;font-weight:600;white-space:nowrap">+${fmt(a)} · Avans</span>` : `<span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:rgba(22,35,59,0.07);color:#4B5870;font-size:12px;font-weight:600;white-space:nowrap">0</span>`; };
  const ROW = 'display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,0.07);text-decoration:none;color:#16233B';
  const NM = 'font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  const SB = `font-size:12.5px;color:#4B5870;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis`;
  const radio = '<span data-radio style="width:22px;height:22px;border-radius:11px;border:2px solid rgba(22,35,59,0.25);box-sizing:border-box;flex-shrink:0"></span>';
  const rows = list.map(s => sel
    ? `<label style="${ROW};cursor:pointer"><input type="checkbox" data-pick="${esc(s.id)}" style="position:absolute;opacity:0;width:1px;height:1px">${stuAvatar(s, 36)}<div style="flex:1;min-width:0"><div style="${NM}">${esc(s.name)}</div><div style="${SB}">${esc([(s.groups || []).filter(g => g.status !== 'archived').map(g => g.name).join(', ') || s.groupName, balTxt(s.balance)].filter(Boolean).join(' · '))}</div></div>${radio}</label>`
    : `<a href="#/student/${encodeURIComponent(s.id)}" style="${ROW}">${stuAvatar(s, 40)}<div style="flex:1;min-width:0"><div style="${NM}">${esc(s.name)}</div><div style="${SB}">${esc(stuSub(s, opts) || phoneMask(s.phone) || '—')}</div></div>${debtPill(s.balance)}</a>`).join('');
  const listCard = `<div class="g" style="border-radius:22px;padding:${sel ? 4 : 6}px 14px;display:flex;flex-direction:column;gap:0">${rows}</div>`;
  const head = sel
    ? `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;min-width:0"><div data-cnt style="font-size:13px;color:#4B5870;font-weight:500">0 ta tanlandi</div><h1 class="h" style="margin:0;font-size:26px;font-weight:700;letter-spacing:-0.4px;color:#16233B">O'quvchilar</h1></div><button type="button" data-sel style="${CH(false)}">Yopish</button>${btn('Amallar', 'right', 'p sm', 'data-bulk')}</div>`
    : `${wirehead("O'quvchilar", "Yagona ro'yxat · 2+6 toifalari bilan", ['admin', 'rop', 'rec'].includes(store.cab) ? iconbtn('plus', "Yangi o'quvchi", '#/students/new') : '<div style="width:44px;height:44px;flex-shrink:0"></div>')}
    <div class="hs">${LIFE.filter(([k]) => k !== 'trial').map(([k, l]) => `<button type="button" data-l="${k}" style="${CH(!q.s && life === k)}">${esc(l)}</button>`).join('')}<button type="button" data-l="trial" style="${CH(!q.s && life === 'trial')}">Sinov darsidagilar</button></div>
    <div class="hs"><button type="button" data-k="" style="${CH(!q.c && !q.k)}">Hammasi</button><button type="button" data-cpick style="${CH(Boolean(q.c))}">Kurs: ${esc((opts.courses || []).find(c => c.id === q.c)?.name || 'hammasi')} ▾</button>${CATS.map(([k, l]) => `<button type="button" data-k="${k}" style="${CH(q.k === k)}">${esc(l)}</button>`).join('')}<button type="button" data-debt style="${CH(fOn)}">Filtr</button><button type="button" data-sel style="${CH(false)}">Tanlash</button></div>
    ${search("Ism, telefon yoki ID", q.s || '')}`;
  const html = `
    <style>.scr{gap:14px}.scr .hs{padding-top:0;padding-bottom:0}.scr .search{height:44px;border-radius:16px}</style>${head}
    ${data.error ? empty(data.error) : list.length ? listCard : empty("O'quvchi topilmadi", 'rocket')}
    ${pg.totalPages > 1 ? `<div style="display:flex;gap:10px;align-items:center;justify-content:center">${pg.page > 1 ? btn('Oldingi', 'back', 's sm', 'data-pp') : ''}<span style="font-size:13px;color:${C.muted}">${pg.page} / ${pg.totalPages} · Jami ${pg.totalItems}</span>${pg.page < pg.totalPages ? btn('Keyingi', 'right', 's sm', 'data-np') : ''}</div>` : `<div style="text-align:center;font-size:13px;color:${C.muted}">Jami: ${pg.totalItems ?? list.length} ta</div>`}`;
  return { html, mount(el) {
    const nav = p => go('/students?' + new URLSearchParams(Object.fromEntries(Object.entries({ l: life, s: q.s || '', b: q.b || '', c: q.c || '', g: q.g || '', t: q.t || '', m: q.m || '', k: q.k || '', sel: q.sel || '', ...p }).filter(([, v]) => v))).toString(), true);
    el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l, s: '', p: '' }));
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => nav(b.dataset.k ? { k: b.dataset.k, p: '' } : { k: '', c: '', p: '' }));
    el.querySelector('[data-cpick]') && (el.querySelector('[data-cpick]').onclick = () => sheet(`<h3>Kurs</h3>${[['', 'Barcha kurslar'], ...(opts.courses || []).map(c => [c.id, c.name])].map(([k, l]) => `<button type="button" class="opt ${k === (q.c || '') ? 'on' : ''}" data-ck="${esc(k)}">${esc(l)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-ck]').forEach(x => x.onclick = () => { c(); nav({ c: x.dataset.ck, p: '' }); }) }));
    el.querySelector('[data-search]') && (el.querySelector('[data-search]').oninput = debounce(e => nav({ s: e.target.value, p: '' }), 400));
    el.querySelector('[data-debt]') && (el.querySelector('[data-debt]').onclick = () => go('/students/filter?' + new URLSearchParams(Object.entries({ l: life, c: q.c || '', g: q.g || '', t: q.t || '', m: q.m || '', b: q.b || '', k: q.k || '' }).filter(([, v]) => v)).toString()));
    el.querySelectorAll('[data-sel]').forEach(b => b.onclick = () => nav({ sel: sel ? '' : '1' }));
    const picked = () => list.filter(x => el.querySelector(`[data-pick="${CSS.escape(x.id)}"]`)?.checked);
    el.querySelectorAll('[data-pick]').forEach(c => c.onchange = () => {
      const r = c.parentElement.querySelector('[data-radio]'); r.style.border = c.checked ? '7px solid #27519F' : '2px solid rgba(22,35,59,0.25)';
      el.querySelector('[data-cnt]').textContent = `${picked().length} ta tanlandi`; });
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
    const days = w => { const k = (w || []).join(','); return k === '1,3,5' ? 'Toq kunlar' : k === '2,4,6' ? 'Juft kunlar' : (w || []).map(x => WD[x]).join('-'); };
    const KV = (k, v, color = '') => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13.5px"><span style="color:#4B5870">${esc(k)}</span><span style="font-weight:600;text-align:right${color ? ';color:' + color : ''}">${esc(v)}</span></div>`;
    body = `${(d.groups || []).map(g => { const m = (g.memberships || []).find(x => x.status !== 'archived') || g.memberships?.[0] || {}; const st = { active: ['Faol', C.ok, T.ok], frozen: ['Muzlatilgan', '#0E7490', 'rgba(14,116,144,.12)'], archived: ['Arxiv', C.muted, T.grey] }[m.status] || [m.status || '—', C.muted, T.grey];
      const bal = g.balance?.amount ?? g.balance?.postedAmount ?? 0;
      return `<a class="g" href="#/group/${encodeURIComponent(g.id)}" style="border-radius:22px;padding:14px;display:flex;flex-direction:column;gap:12px;color:#16233B;text-decoration:none"><div style="display:flex;align-items:center;gap:10px"><div aria-hidden="true" style="width:38px;height:38px;border-radius:12px;background:rgba(39,81,159,0.12);color:#27519F;display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('users', 19)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">${esc([g.name, g.course].filter(Boolean).join(' · '))}</div><div style="font-size:12.5px;color:#4B5870">${esc([String(g.teacher?.name || g.teacher || '').split(' ')[0], [days(g.weekdays), g.time].filter(Boolean).join(' ')].filter(Boolean).join(' · '))}</div></div><span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:${st[2]};color:${st[1]};font-size:12px;font-weight:600;white-space:nowrap">${esc(st[0])}</span></div>
        ${KV('Balans', fmt(bal) + " so'm", bal < 0 ? C.bad : '')}${KV('Oylik narx', g.price != null ? fmt(g.price?.effective ?? g.price) : '—')}${KV("Qo'shilgan", m.startDate ? String(m.startDate).split('-').reverse().join('.') : '—')}</a>`; }).join('') || `<div class="g" style="border-radius:22px;padding:14px;font-size:13px;color:#4B5870">Guruhga biriktirilmagan</div>`}
      ${(d.trials || []).length ? card(sect('Sinov darslari') + d.trials.map(t => row(tile('cal', C.brand, T.brand, 34), t.groupName || 'Sinov', dateLabel(t.date || t.createdAt), pill(t.status || 'Yozilgan'))).join(''), 'tight') : ''}
      <a href="#/student/${encodeURIComponent(id)}?t=notes" class="g" style="border-radius:20px;padding:6px 14px;display:flex;flex-direction:column;text-decoration:none"><div style="display:flex;align-items:center;gap:12px;padding:10px 0;color:#16233B"><div aria-hidden="true" style="width:34px;height:34px;border-radius:11px;background:rgba(180,83,9,0.12);color:#B45309;display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('bell', 17)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Muhim eslatma</div><div style="font-size:12.5px;color:#4B5870;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(d.pinnedNote ? (d.pinnedNote.text || d.pinnedNote.body || '') : "Mahkamlangan eslatma yo'q")}</div></div></div></a>`;
  } else if (tab === 'pay') {
    body = await payTab(id, q);
  } else if (tab === 'notes') {
    const n = await api(`/api/students/${encodeURIComponent(id)}/notes`).catch(() => ({ notes: [] }));
    const notes = (n.notes || n.items || []).filter(x => !x.hidden);
    body = `<div style="display:flex;flex-direction:column;gap:8px">${notes.map(x => `<div style="background:rgba(255,255,255,0.85);border-radius:16px;padding:10px 12px;font-size:14px;line-height:1.4;color:#16233B;white-space:pre-wrap">${esc(x.text || x.body || '')}<div style="font-size:12px;color:#4B5870;margin-top:4px">${esc([String(x.authorName || x.author || '').split(' ')[0], x.createdAt ? String(x.createdAt).slice(8, 10) + '.' + String(x.createdAt).slice(5, 7) : ''].filter(Boolean).join(' · '))}</div></div>`).join('') || `<div style="background:rgba(255,255,255,0.85);border-radius:16px;padding:10px 12px;font-size:14px;color:#4B5870">Izoh yo'q</div>`}</div>
      <div style="font-size:12.5px;color:#4B5870">Eslatmalar ro'yxati guruh va xodim ruxsatiga qarab ochiladi${perm.canWriteNotes ? ` · <a href="#" data-addnote style="font-weight:700;text-decoration:none">Qo'shish</a>` : ''}</div>`;
  } else if (['att', 'lead', 'calls', 'sms'].includes(tab)) {
    const F = await import('./studentflow.js');
    body = tab === 'att' ? await F.attTab(id, q.mon || monthKey()) : tab === 'lead' ? await F.leadTab(id, q.bf) : tab === 'calls' ? await F.callsTab(id, q.bf) : await F.smsTab(id, q.bf);
  } else if (tab === 'hist') {
    const F = await import('./studentflow.js');
    const h = await api(`/api/students/${encodeURIComponent(id)}/audit?${new URLSearchParams(q.bf ? { limit: '30', before: q.bf } : { limit: '30' })}`).catch(e => ({ error: e.message }));
    const items = h.items || [];
    const HI = e => { const k = String(e.kind || '') + ' ' + String(e.text || ''); return /payment|to.?lov/i.test(k) ? ['coin', C.ok, T.ok] : /member|guruh|join|transfer/i.test(k) ? ['user', C.brand, T.brand] : /edit|record|telefon|phone|name/i.test(k) ? ['note', '#4B5870', 'rgba(75,88,112,0.12)'] : ['clock', '#4B5870', 'rgba(75,88,112,0.12)']; };
    const d2 = v => { const x = String(v || ''); return x ? `${x.slice(8, 10)}.${x.slice(5, 7)}` : ''; };
    body = h.error ? F.LEMPTY(h.error) : (items.length ? F.LCARD(items.map(e => { const [ic, c, b] = HI(e); return F.LROW(F.TL(ic, c, b), e.text || e.kind || 'Hodisa', [d2(e.createdAt), String(e.actor || '').split(' ')[0]].filter(Boolean).join(' · ')); }).join('')) : F.LEMPTY("Tarix bo'sh"))
      + (h.nextBefore ? `<a href="#" data-more="${esc(h.nextBefore)}" style="font-size:13px;font-weight:700;text-decoration:none">Oldingi yozuvlar →</a>` : '');
  }
  const TABS = [['main', 'Guruhlar'], ['notes', 'Izohlar'], ['att', 'Davomat'], ['pay', "To'lovlar"], ['lead', 'Lid tarixi'], ['calls', "Qo'ng'iroqlar"], ['sms', 'SMS'], ['hist', 'Tarix']];
  const CH = on => `flex-shrink:0;height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:600;white-space:nowrap;${on ? 'background:#16233B;color:#fff;border:1px solid #16233B' : 'background:rgba(255,255,255,0.6);color:#16233B;border:1px solid rgba(255,255,255,0.9)'}`;
  const html = `<style>.scr{gap:14px}.scr .hs{padding-top:0;padding-bottom:0}</style>
    ${backhead('Talaba', ['admin', 'rop', 'rec', 'sales', 'manager'].includes(store.cab) ? iconbtn('grid', 'Amallar', '', false, 'data-act') : '')}
    <div class="g" style="border-radius:24px;padding:14px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;gap:12px">${stuAvatar({ name: s.name, avatarUrl: s.avatarUrl }, 50)}<div style="flex:1;min-width:0"><div style="font-size:18px;font-weight:700">${esc(s.name)}</div><div style="font-size:13px;color:#4B5870">${s.serialCode || s.code ? 'ID ' + esc(s.serialCode || s.code) + ' · ' : ''}${tel ? `<a href="tel:${esc(tel)}" style="color:inherit;text-decoration:none">${esc(maskPhone(s.phone))}</a>` : ''}</div></div></div></div>
    ${appStrip(id, d.app)}
    <div class="hs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" data-t="${k}" aria-selected="${k === tab}" style="${CH(k === tab)}">${esc(l)}</button>`).join('')}</div>
    ${body}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=${b.dataset.t}`, true));
    el.querySelector('[data-tsedit]') && (el.querySelector('[data-tsedit]').onclick = () => twoSixDateSheet(id, d.twoSix?.activatedAt || '', d.today));
    el.querySelectorAll('[data-mon]').forEach(b => b.onclick = () => go(`/student/${encodeURIComponent(id)}?t=att&mon=${b.dataset.mon}`, true));
    el.querySelectorAll('[data-mb]').forEach(b => b.onclick = e => e.preventDefault() || go(`/student/${encodeURIComponent(id)}?t=pay&mb=${encodeURIComponent(b.dataset.mb)}${q.bf ? '&bf=' + encodeURIComponent(q.bf) : ''}`, true));
    el.querySelectorAll('[data-more]').forEach(b => b.onclick = e => e.preventDefault() || go(`/student/${encodeURIComponent(id)}?t=${tab}&bf=${encodeURIComponent(b.dataset.more)}${tab === 'pay' && q.mb ? '&mb=' + encodeURIComponent(q.mb) : ''}`, true));
    el.querySelector('[data-pay]') && (el.querySelector('[data-pay]').onclick = () => payFlow(id));
    el.querySelector('[data-addnote]') && (el.querySelector('[data-addnote]').onclick = e => e.preventDefault() || sheet(`<h3>Izoh qo'shish</h3>${area('Izoh', 'id="nt" rows="4"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
      onMount: (sh, close) => sh.querySelector('[data-ok]').onclick = async () => {
        const text = sh.querySelector('#nt').value.trim(); if (!text) return;
        try { await api(`/api/students/${encodeURIComponent(id)}/notes`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { text } }); close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
      } }));
    el.querySelector('[data-act]') && (el.querySelector('[data-act]').onclick = async () => (await import('./studentflow.js')).studentActions(id, d));
  } };
}
route('/student/:id', profileView);

// Student App holati (avtomatik): «Ulanmagan» / «Ulangan · 05.12 · iPhone», oxirgi kirish, login, eslatma
function appStrip(id, app) {
  // Server profilidagi (bazadagi) holat ustun — store eskirgan bo'lsa ham aylantirish / birinchi kirishdan keyin darhol to'g'ri
  const ls0 = (store.state?.students || []).find(x => x.id === id) || {};
  // Server ilova-login maydonlarini faqat loginni boshqara oladiganlarga beradi; qolganlarga karta ko'rsatilmaydi
  if (app === null || (!app && ls0.appHidden)) return '';
  const ls = app ? { ...ls0, ...app } : ls0;
  if (app && Array.isArray(store.state?.students)) store.state.students = store.state.students.map(x => x.id === id ? { ...x, ...app } : x);
  const on = !!(ls.appConnectedAt || ls.appLinked || ls.appLastSeen);
  // Toshkent vaqti (UTC+5)
  const tk = v => (v ? new Date(new Date(v).getTime() + 5 * 3600e3).toISOString() : '');
  const dm = v => { const x = tk(v).slice(0, 10); return x ? `${x.slice(8, 10)}.${x.slice(5, 7)}` : ''; };
  const label = on ? ['Ulangan', dm(ls.appConnectedAt || ls.appLastSeen), ls.appDevice].filter(Boolean).join(' · ') : 'Ulanmagan';
  const last = [ls.appLastLoginAt, ls.appLastSeen].filter(Boolean).sort().pop();
  return `<div data-appstrip class="g" style="border-radius:18px;padding:10px 14px;display:flex;flex-direction:column;gap:4px;font-size:13px"><div style="display:flex;justify-content:space-between;gap:8px"><b>Student App</b><span style="font-weight:700;color:${on ? '#15803D' : '#4B5870'}">${esc(label)}</span></div><div style="color:#4B5870">Login: ${esc(ls.login || '—')}${last ? ` · oxirgi kirish ${esc(dm(last))} ${esc(tk(last).slice(11, 16))}` : ''}</div>${ls.appLoginNotice?.text ? `<div style="color:#9A3412">⚠ ${esc(ls.appLoginNotice.text)}</div>` : ''}</div>`;
}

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
  // J-StuPayments: oylik balans (Oy · Hisob · To'lov) va to'lovlar ro'yxati (usul · kassir) — guruh a'zoligi ledgerlaridan
  const d = await api(`/api/students/${encodeURIComponent(id)}`).catch(() => ({}));
  const mems = (d.groups || []).flatMap(g => (g.memberships || []).map(m => ({ g, m })));
  const leds = await Promise.all(mems.map(({ g, m }) => api(`/api/groups/${encodeURIComponent(g.id)}/members/${encodeURIComponent(m.id)}/ledger`).then(r => r.entries || []).catch(() => [])));
  const all = leds.flat().filter(e => !e.voided && Number(e.amount));
  const MN = ['', 'Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
  const by = {}; all.forEach(e => { const k = String(e.period || e.date || '').slice(0, 7); if (!k) return; const x = by[k] ||= { c: 0, p: 0 }; if (['charge', 'debit'].includes(e.kind)) x.c += Number(e.amount); else if (e.kind === 'payment') x.p += Number(e.amount); });
  const months = Object.keys(by).sort().reverse(); const shown = q.mb === 'all' ? months : months.slice(0, 3);
  const G = 'display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;font-size:13.5px;padding:6px 0;border-bottom:1px solid rgba(22,35,59,0.07)';
  const bal = `<div class="g" style="border-radius:24px;padding:14px;display:flex;flex-direction:column;gap:0"><div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:16px;font-weight:700;color:#16233B">Oylik balans</h2></div><div style="${G}"><span style="font-weight:600">Oy</span><span style="text-align:right">Hisob</span><span style="text-align:right;font-weight:700;color:#4B5870">To'lov</span></div>${shown.map(k => `<div style="${G}"><span style="font-weight:600">${MN[Number(k.slice(5, 7))]}</span><span style="text-align:right">${fmt(by[k].c)}</span><span style="text-align:right;font-weight:700;color:${by[k].p ? '#15803D' : '#4B5870'}">${fmt(by[k].p)}</span></div>`).join('') || `<div style="font-size:13px;color:#4B5870;padding:6px 0">Ma'lumot yo'q</div>`}${months.length > 3 && q.mb !== 'all' ? `<a href="#" data-mb="all" style="font-size:13px;font-weight:700;text-decoration:none;margin-top:6px">Oldingi oylar →</a>` : ''}</div>`;
  const pays = all.filter(e => ['payment', 'refund'].includes(e.kind)).sort((x, y) => String(y.date).localeCompare(String(x.date)));
  const list = pays.length ? `<div class="g" style="border-radius:20px;padding:6px 14px;display:flex;flex-direction:column;gap:0">${pays.map((e, i) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;${i < pays.length - 1 ? 'border-bottom:1px solid rgba(22,35,59,0.07);' : ''}color:#16233B"><div aria-hidden="true" style="width:34px;height:34px;border-radius:11px;background:${e.kind === 'payment' ? 'rgba(21,128,61,0.12);color:#15803D' : 'rgba(220,38,38,0.10);color:#DC2626'};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('cardw', 17)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${dm(e.date)} · ${e.kind === 'payment' ? '+' : '−'}${fmt(Math.abs(e.amount))}</div><div style="font-size:12.5px;color:#4B5870;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([PM[e.method] || e.method || KIND[e.kind], String(e.createdBy || '').split(' ')[0]].filter(Boolean).join(' · '))}</div></div></div>`).join('')}</div>` : `<div class="g" style="border-radius:20px;padding:14px;font-size:13px;color:#4B5870">To'lov yo'q</div>`;
  return bal + list;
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
  // Kanvas J2-TwoSixDates: sarlavha «Admin · N ta oʻquvchi», izoh kartasi, har qatorda sana + «Saqlash» (saqlangach yashil ✓)
  const ms = await api('/api/twosix/activation/missing').catch(e => ({ error: e.message }));
  const head = n => `<div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Admin · ${n} ta oʻquvchi</div><div style="font-size:19px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">2+6 faollashish sanalari</div></div></div>`;
  if (ms.error) return { nobar: true, html: `${head('—')}<section class="g" style="border-radius:20px;padding:12px 14px;color:${C.bad}">${esc(ms.error)}</section>` };
  const max = ms.today || iso();
  const html = `<style>.scr{gap:12px}.scr span:has(>[data-tsd]){flex:1;min-width:0;display:flex}</style>${head(ms.items.length)}
    <section class="g" style="border-radius:20px;padding:12px 14px"><div style="font-size:13px;color:#4A5873;line-height:1.45">2+6 loyihasida qaysi sanadan faollashdi? Platforma sanasi (orqa sana mumkin, kelajak emas). Sana kiritilmaguncha oʻqituvchiga bu oʻquvchi hisoblanmaydi.</div></section>
    ${ms.items.length ? `<section class="g" style="border-radius:20px;padding:12px 14px;display:block">${ms.items.map(x => `<div style="padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);display:grid;grid-template-columns:minmax(0,1fr);gap:8px;width:100%"><div><b style="font-size:14px">${esc(x.name)}</b><div style="font-size:11.5px;color:#4A5873">${esc([x.groups, x.school, x.firstPaid ? '1-toʻlov ' + String(x.firstPaid).split('-').reverse().join('.') : ''].filter(Boolean).join(' · '))}</div></div><div style="display:flex;gap:8px;align-items:center"><input type="date" data-tsd="${esc(x.id)}" max="${esc(max)}" aria-label="${esc(x.name)} — faollashish sanasi" style="height:42px;border-radius:12px;border:1px solid rgba(22,35,59,.15);padding:0 8px;font-size:15px;background:rgba(255,255,255,.85);min-width:0;flex:1;width:100%;box-sizing:border-box"><button type="button" data-tsq="${esc(x.id)}" style="height:42px;padding:0 12px;border-radius:12px;border:0;background:#16233B;color:#FFFFFF;font-weight:700;font-size:13.5px">Saqlash</button></div></div>`).join('')}</section>` : empty('Hammasida sana bor ✓')}`;
  return { nobar: true, html, mount(el) { el.querySelectorAll('[data-tsq]').forEach(b => b.onclick = async () => {
    const inp = el.querySelector(`[data-tsd="${CSS.escape(b.dataset.tsq)}"]`); const v = inp.value;
    if (!v) return toast('Sanani tanlang', true); if (v > max) return toast('Kelajak sana boʻlmaydi', true);
    b.disabled = true;
    try { await api(`/api/twosix/activation/${encodeURIComponent(b.dataset.tsq)}`, { method: 'PUT', body: { date: v } }); inp.disabled = true;
      b.style.cssText = 'height:42px;width:52px;border-radius:12px;border:0;background:rgba(21,128,61,.12);color:#15803D;display:flex;align-items:center;justify-content:center'; b.innerHTML = svg('check', 18); b.setAttribute('aria-label', 'Saqlandi'); toast('2+6 sanasi saqlandi ✓'); }
    catch (e) { toast(e.message, true); b.disabled = false; }
  }); } };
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
  // Kanvas (J-StudentEdit): sarlavha + «Yopish», F.I.Sh. · Talaba telefoni · Ota-ona telefoni, «Saqlash»
  sheet(`<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:${C.navy}">Talabani tahrirlash</h2></div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);color:${C.navy};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('x', 18)}</button></div>
    ${ifield('F.I.Sh.', '', 'id="nm"', r.name || '')}${ifield('Talaba telefoni', 'phone', 'id="ph" inputmode="tel" placeholder="+998"', r.phone || '')}${ifield('Ota-ona telefoni', 'users', 'id="pp" inputmode="tel" placeholder="+998"', r.parentPhone || '')}
    <button type="button" class="btn p" data-ok style="flex:none;height:50px;border-radius:16px">${svg('check', 18)}Saqlash</button>`, {
    onMount: (sh, close) => { sh.classList.add('cs'); sh.style.minHeight = 'min(484px, 88vh)'; sh.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
      sh.querySelector('[data-ok]').onclick = async ev => {
      const v = { name: sh.querySelector('#nm').value.trim(), phone: sh.querySelector('#ph').value.trim(), parentPhone: sh.querySelector('#pp').value.trim() };
      const fields = Object.fromEntries(Object.entries(v).filter(([k, x]) => x !== (r[k] || '')));
      if (!Object.keys(fields).length) return close();
      const b = ev.currentTarget; b.disabled = true;
      try { await api(`/api/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: { expectedRevision: r.recordRevision, fields } }); close(); toast('Saqlandi'); go(`/student/${encodeURIComponent(id)}`, true); }
      catch (e) { toast(e.message, true); b.disabled = false; }
    }; } });
}
route('/student/:id/edit', async ({ id }) => {
  const v = await profileView({ id, q: {} });
  return { ...v, mount(el) { v.mount(el); api(`/api/students/${encodeURIComponent(id)}`).then(d => editSheet(id, d)).catch(e => toast(e.message, true)); } };
});

// ── Yangi o'quvchi ──────────────────────────────────────────────────────────
route('/students/new', async () => {
  const opt = await cached('stuopt', () => api('/api/students/options'));
  const groups = (opt.groups || []).filter(g => !g.archived); const canParent = ['admin', 'rop'].includes(store.cab);
  const cname = id => (opt.courses || []).find(c => c.id === id)?.name || '';
  // Kanvas (J-StudentNew): F.I.Sh. · Talaba telefoni · Ota-ona telefoni · Guruh · Saqlash. Kurs guruhdan olinadi; guruhsiz — kurs tanlanadi
  const gopts = [...groups.map(g => ['g:' + g.id, [g.name, cname(g.courseId)].filter(Boolean).join(' · ')]), ...(opt.courses || []).map(c => ['c:' + c.id, `Guruhsiz (keyinroq) · ${c.name}`])];
  return { nobar: true, html: `<style>.scr{gap:14px}</style>${backhead("Yangi o'quvchi")}${ifield('F.I.Sh.', '', 'id="nm"')}${ifield('Talaba telefoni', 'phone', 'id="ph" inputmode="tel" placeholder="+998"')}${canParent ? ifield('Ota-ona telefoni', 'users', 'id="pp" inputmode="tel" placeholder="+998"') : ''}${select('Guruh', gopts, gopts[0]?.[0] || '', 'id="gr" style="height:50px;border-radius:16px"')}<button type="button" class="btn p" data-ok style="flex:none;height:50px;border-radius:16px">${svg('check', 18)}Saqlash</button>`,
    mount(el) { el.querySelector('[data-ok]').onclick = async () => {
      const name = el.querySelector('#nm').value.trim(); if (!name) return toast('F.I.Sh. kiriting', true);
      const gv = el.querySelector('#gr').value; const grp = gv.startsWith('g:') ? groups.find(g => g.id === gv.slice(2)) : null;
      const courseId = grp ? grp.courseId : gv.slice(2); if (!courseId) return toast('Kursni tanlang', true);
      const key = 'jm' + crypto.randomUUID().replace(/-/g, '');
      const send = async ack => {
        const body = { name, phone: el.querySelector('#ph').value.trim(), courseId, requestKey: key };
        if (ack?.length) body.acknowledgedStudentIds = ack;
        const r = await api('/api/students', { method: 'POST', body });
        const sid = r.student?.id; const gid = grp?.id || ''; const pp = el.querySelector('#pp')?.value.trim();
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
