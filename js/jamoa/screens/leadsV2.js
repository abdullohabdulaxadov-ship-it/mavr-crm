// Mavr Jamoa — Lidlar V2 (J2-Leads): bosqich chiplari, kurs, Filtr, Qo'ng'iroq, Bosqich bottom sheet.
// Desktop bilan bir xil logika: js/leadStagesV2.js + /api/leads/board?group=status, /status, /funnel, /teams.
import { route, store, api, esc, toast, sheet, go, dateLabel, phoneMask } from '../core.js';
import { tophead, backhead, card, sect, chips, empty, svg, C, T, btn, iconbtn, wirehead } from '../ui.js';

const ST = window.MAVR_LEAD_STAGES;
const MENU = window.MAVR_ROLE_MENU;
const PAGE = 30;
const roleKey = () => MENU.roleKeyOf(store.user);
const can = a => Boolean(MENU.can(roleKey(), a));
const F_KEY = 'jm_v2_lead_filter';
const getF = () => { try { return JSON.parse(sessionStorage.getItem(F_KEY) || '{}'); } catch { return {}; } };
const setF = f => sessionStorage.setItem(F_KEY, JSON.stringify(f));
let cancelReasons = null;
const reasons = async () => (cancelReasons ||= (await api('/api/leads/cancel-reasons')).reasons || []);
const mgrName = id => (store.state?.salesManagers || []).find(m => m.id === id)?.name || (store.state?.hrEmployees || []).find(e => e.id === id)?.name || '';
const courseLabel = id => (ST.COURSES.find(c => c.id === id) || ST.COURSES[1]).label;

function boardQuery(course, col, offset, f) {
  // group=status — eski CRM bosqichlari (desktop Kanban bilan bir xil ustunlar va sonlar)
  const p = new URLSearchParams({ group: 'status', course, offset: String(offset), limit: String(PAGE) });
  if (col) p.set('col', col);
  if (f.q) p.set('q', f.q);
  for (const k of ['manager', 'source', 'type', 'reason']) if (f[k]?.length) p.set(k, f[k].join(','));
  if (f.from) p.set('from', f.from);
  return p.toString();
}
const stLabel = st => ST.STATUS_LABELS[st] || (st ? `Boshqa: ${st}` : '—');

function leadCardV2(it) {
  const tel = String(it.phone || '').replace(/[^\d+]/g, '');
  const meta = [it.phone ? phoneMask(it.phone) : '—', it.source || '—', 'izoh: ' + (it.lastComment || '—')].join(' · ');
  const bS = 'flex:1;text-align:center;padding:9px;min-height:40px;box-sizing:border-box;border-radius:12px;font-weight:700;font-size:12.5px;display:flex;align-items:center;justify-content:center;gap:6px';
  const converted = it.stage === 'aylandi' && !ST.PAYMENT_STATUSES.includes(it.status) || false;
  return `<section class="g" style="border-radius:20px;padding:14px" data-id="${esc(it.id)}">
    <a href="#/lead/${encodeURIComponent(it.id)}" style="display:block;min-height:40px;color:${C.navy}">
      <div style="display:flex;justify-content:space-between;gap:8px;font-size:16px"><b style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(it.name || '—')}</b><span style="font-size:11.5px;color:#4A5873;white-space:nowrap">${esc(dateLabel(it.createdAt))}</span></div>
      <div style="font-size:12px;color:#33415C;margin-top:4px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(meta)}</div>
      ${ST.CANCEL_STATUSES.includes(it.status) ? `<span style="display:inline-block;margin-top:4px;font-size:12px;font-weight:700;color:${C.bad};background:${T.bad};border-radius:8px;padding:2px 8px">${esc(it.cancelReason || '—')}</span>` : ''}
    </a>
    <div style="display:flex;gap:8px;margin-top:8px">
      ${tel ? `<a href="tel:${esc(tel)}" style="${bS};background:${C.brand};color:#fff">📞 Qoʻngʻiroq</a>` : `<span style="${bS};background:${C.brand};color:#fff;opacity:.5">📞 Qoʻngʻiroq</span>`}
      ${can('leads.stage') && !converted ? `<button type="button" data-stg="${esc(it.id)}" style="${bS};background:rgba(39,81,159,.1);color:${C.navy}">Bosqich ▾</button>` : `<span style="${bS};background:rgba(39,81,159,.1);color:${C.navy};opacity:.7">${esc(stLabel(it.status))}</span>`}
    </div></section>`;
}

// Bosqich bottom sheet — eski CRM bosqichlari (kurs voronkasi). Muvaffaqiyatsiz → sabab majburiy; Sifatsiz → sabab
// (standart «Sifatsiz lid»). To'lov bosqichlari — «O'quvchiga aylantirish» (to'lov oynasi) orqali.
export async function stageSheetV2(lead, onDone) {
  if (typeof lead.activeStudentId === 'string' && lead.activeStudentId) return toast("Lid o'quvchiga aylantirilgan", true);
  const lang = lead.language || 'english';
  const cur = ST.statusColumnOf(lead.status, lang);
  const full = Object.values(store.state?.leads || {}).flat().find(x => x.id === lead.id) || null;
  const flow = ST.statusFlow(lang);
  sheet(`<h3>Bosqich</h3><div style="font-size:13px;color:${C.muted}">${esc(lead.name || '')} · hozir: <b style="color:${C.navy}">${esc(stLabel(lead.status))}</b></div>
    <div style="display:flex;flex-direction:column;gap:8px;max-height:46vh;overflow:auto">${flow.map(id => {
      const pay = ST.PAYMENT_STATUSES.includes(id);
      return `<button type="button" class="opt ${id === cur ? 'on' : ''}" data-s="${id}" ${pay && id !== cur ? 'disabled style="opacity:.55"' : ''}><span style="flex:1">${esc(ST.STATUS_LABELS[id])}</span>${pay && id !== cur ? `<span style="font-size:11px;color:${C.muted}">toʻlov orqali</span>` : ''}</button>`;
    }).join('')}</div>
    <div id="rs"></div>
    ${can('leads.convert') ? btn("O'quvchiga aylantirish (to'lov)", 'grad', 's', `data-conv ${full ? '' : 'disabled'}`) : ''}
    <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px">${btn('Bekor qilish', '', 'g', 'data-x style="background:rgba(255,255,255,.9);color:var(--navy)"')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, {
    onMount: async (s, close) => {
      let st = cur, reason = '';
      const showReasons = async () => {
        const box = s.querySelector('#rs');
        if (!ST.CANCEL_STATUSES.includes(st)) { box.innerHTML = ''; return; }
        const list = await reasons().catch(() => []);
        if (st === 'sifatsiz-lidlar' && !reason) reason = ST.QUALITY_REASON;
        box.innerHTML = `<div style="font-size:12px;font-weight:700;letter-spacing:.6px;color:${C.muted};margin:4px 0">SABAB (MAJBURIY)</div><div class="chips" style="flex-wrap:wrap">${list.map(r => `<button type="button" class="chip ${r === reason ? 'on' : ''}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>`;
        box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { reason = b.dataset.r; showReasons(); });
      };
      s.querySelectorAll('[data-s]:not([disabled])').forEach(b => b.onclick = () => { st = b.dataset.s; reason = ''; s.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b)); showReasons(); });
      s.querySelector('[data-x]').onclick = close;
      const conv = s.querySelector('[data-conv]');
      if (conv) conv.onclick = async () => { close(); const F = await import('./leadflow.js'); F.paymentFlow(full); };
      s.querySelector('[data-ok]').onclick = async () => {
        if (st === cur) return close();
        if (st === 'muvaffaqiyatsiz-sotuv' && !reason) return toast('Sababni tanlang', true);
        try {
          const r = await api(`/api/leads/${encodeURIComponent(lead.id)}/status`, { method: 'POST', body: { status: st, reason: reason || undefined, updatedAt: lead.updatedAt } });
          const saved = r.lead;
          if (saved && store.state?.leads) { const L = store.state.leads; for (const k of Object.keys(L)) L[k] = (L[k] || []).filter(x => x.id !== saved.id); (L[saved.language] ||= []).unshift(saved); }
          close(); toast(ST.STATUS_LABELS[st]); onDone ? onDone() : dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (e) { toast(e.message, true); }
      };
    }
  });
}

function filterSheet(f, course, apply) {
  const draft = JSON.parse(JSON.stringify(f));
  const mgrs = (store.state?.salesManagers || []);
  const render = async (s) => {
    const rs = await reasons().catch(() => []);
    const grp = (k, items) => `<div class="chips" style="flex-wrap:wrap">${items.map(([v, l]) => `<button type="button" class="chip ${(draft[k] || []).includes(v) ? 'on' : ''}" data-fk="${k}" data-fv="${esc(v)}">${esc(l)}</button>`).join('')}</div>`;
    s.querySelector('#fb').innerHTML = `<div class="fld"><label>Qidiruv</label><input class="inp" id="fq" placeholder="Ism yoki telefon" value="${esc(draft.q || '')}"></div>
      <div style="font-size:12px;font-weight:700;color:${C.muted}">KURS</div>${chips(ST.COURSES.map(c => [c.id || 'all', c.label]), course || 'all', 'fc')}
      ${roleKey() !== 'sotuv' ? `<div style="font-size:12px;font-weight:700;color:${C.muted}">MENEJER</div>${grp('manager', [...mgrs.map(m => [m.id, m.name]), ['-', 'Biriktirilmagan']])}` : ''}
      <div style="font-size:12px;font-weight:700;color:${C.muted}">LID TURI</div>${grp('type', [['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo']])}
      <div style="font-size:12px;font-weight:700;color:${C.muted}">BEKOR SABABI</div>${grp('reason', rs.map(r => [r, r]))}`;
    s.querySelector('#fq').oninput = e => { draft.q = e.target.value; };
    s.querySelectorAll('[data-fk]').forEach(b => b.onclick = () => { const a = (draft[b.dataset.fk] ||= []); const i = a.indexOf(b.dataset.fv); if (i >= 0) a.splice(i, 1); else a.push(b.dataset.fv); render(s); });
    s.querySelectorAll('[data-fc]').forEach(b => b.onclick = () => { course = b.dataset.fc === 'all' ? '' : b.dataset.fc; render(s); });
  };
  sheet(`<h3>Filtr</h3>${can('leads.stage') ? `<a class="btn s sm" href="#/leads/new?lang=${course || 'english'}" data-newlead>${svg('plus', 16)}Lid qoʻshish</a>` : ''}<div id="fb" style="display:flex;flex-direction:column;gap:8px"></div>
    <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px">${btn('Tozalash', '', 'g', 'data-rs style="background:rgba(255,255,255,.9);color:var(--navy)"')}${btn("Ko'rsatish", 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      render(s);
      s.querySelector('[data-newlead]') && (s.querySelector('[data-newlead]').onclick = () => close());
      s.querySelector('[data-rs]').onclick = () => { for (const k of ['manager', 'type', 'reason']) draft[k] = []; render(s); };
      s.querySelector('[data-ok]').onclick = () => { draft.q = (s.querySelector('#fq')?.value || '').trim(); close(); apply(draft, course); };
    }
  });
}

// ── Lidlar ro'yxati ─────────────────────────────────────────────────────────
route('/leads', async ({ q }) => {
  if (!can('leads.view')) return { html: tophead('Lidlar') + empty("Lidlarni ko'rishga ruxsat yo'q", 'lock') };
  const course = q.c !== undefined ? q.c : ST.DEFAULT_COURSE;
  const f = getF();
  // Bitta so'rov: barcha ustunlar sonlari + kurs sonlari; keyin tanlangan bosqich sahifasi
  const head = await api('/api/leads/board?' + boardQuery(course, '', 0, f).replace(/limit=\d+/, 'limit=1'));
  const cols = head.columns;
  const stage = cols.some(c => c.id === q.st) ? q.st : 'yangi-lidlar';
  const data = await api('/api/leads/board?' + boardQuery(course, stage, 0, f) + '&meta=0');
  const col = data.columns[0] || { id: stage, count: 0, items: [] };
  const cc = head.courseCounts || {};
  const ccTotal = Object.values(cc).reduce((a, b) => a + b, 0);
  const fOn = ['manager', 'type', 'reason'].some(k => f[k]?.length) || Boolean(f.q);
  const todayNew = (col.items || []).filter(i => dateLabel(i.createdAt).includes(':')).length;
  const pillS = on => `white-space:nowrap;min-height:40px;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;background:${on ? C.navy : 'rgba(255,255,255,.7)'};color:${on ? '#fff' : '#33415C'};flex-shrink:0`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">
    ${wirehead('Lidlar', stage === 'yangi-lidlar' ? `Bugun · ${todayNew} ta yangi` : "Sotuv bo'limi", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div data-pills style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${cols.map(x => `<button type="button" data-st="${esc(x.id)}" data-n="${x.count}" style="${pillS(x.id === stage)}">${esc(x.label)} ${x.count}</button>`).join('')}</div>
    <div style="display:flex;gap:8px"><button type="button" class="g" data-course style="flex:1;text-align:left;min-height:40px;padding:10px 12px;border-radius:14px;font-size:13px;color:#33415C">Kurs: ${esc(courseLabel(course).replace(/ tili$/, ''))} · ${course ? (cc[course] || 0) : ccTotal} ▾</button><button type="button" class="g" data-flt style="min-height:40px;padding:10px 14px;border-radius:14px;font-size:13px;font-weight:700;color:${fOn ? C.brand : C.navy}">Filtr</button></div>
    <div id="ll" style="display:flex;flex-direction:column;gap:12px">${col.items.length ? col.items.map(leadCardV2).join('') : empty("Bu bosqichda lid yo'q", 'rocket')}</div>
    ${col.count > col.items.length ? btn(`Yana yuklash (${col.count - col.items.length})`, '', 's sm', 'data-more') : ''}
    </div>`;
  return {
    html, mount(el) {
      const items = [...col.items];
      const nav = p => go('/leads?' + new URLSearchParams({ c: course, st: stage, ...p }).toString(), true);
      el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => nav({ st: b.dataset.st }));
      el.querySelector('[data-pills] [data-st="' + CSS.escape(stage) + '"]')?.scrollIntoView({ inline: 'center', block: 'nearest' });
      el.querySelector('[data-course]').onclick = () => sheet(`<h3>Kurs</h3>${ST.COURSES.map(c => `<button type="button" class="opt ${c.id === course ? 'on' : ''}" data-cc="${c.id}"><span style="flex:1">${esc(c.label)}</span><b style="font-size:13px">${c.id ? (cc[c.id] || 0) : ccTotal}</b></button>`).join('')}<div style="font-size:12px;color:${C.muted}">Sahifa doim Ingliz tilidan ochiladi</div>`,
        { onMount: (s, close) => s.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => { close(); nav({ c: b.dataset.cc, st: 'yangi-lidlar' }); }) });
      el.querySelector('[data-flt]').onclick = () => filterSheet(f, course, (nf, nc) => { setF(nf); nav({ c: nc }); });
      const bindStage = root => root.querySelectorAll('[data-stg]').forEach(b => b.onclick = () => { const it = items.find(x => x.id === b.dataset.stg); if (it) stageSheetV2(it); });
      bindStage(el);
      const more = el.querySelector('[data-more]');
      if (more) more.onclick = async () => {
        more.disabled = true;
        const r = await api('/api/leads/board?' + boardQuery(course, stage, items.length, f) + '&meta=0');
        const add = r.columns[0]?.items || []; items.push(...add);
        const box = el.querySelector('#ll'); box.insertAdjacentHTML('beforeend', add.map(leadCardV2).join(''));
        bindStage(box);
        if (items.length >= (r.columns[0]?.count || 0)) more.remove(); else { more.disabled = false; more.textContent = `Yana yuklash (${r.columns[0].count - items.length})`; }
      };
    }
  };
});

// ── Statistika voronkasi ─────────────────────────────────────────────────────
route('/leads/funnel', async ({ q }) => {
  const course = q.c !== undefined ? q.c : ST.DEFAULT_COURSE;
  const f = await api('/api/leads/funnel?' + new URLSearchParams({ course }));
  const max = Math.max(1, f.total);
  const bar = (label, n, color) => `<div style="display:flex;flex-direction:column;gap:4px"><div style="display:flex;justify-content:space-between;font-size:14px"><span>${esc(label)}</span><b>${n}</b></div><div style="height:12px;border-radius:6px;background:rgba(22,35,59,.06)"><div style="height:12px;border-radius:6px;width:${Math.max(1, n / max * 100)}%;background:${color}"></div></div></div>`;
  const html = `${backhead('Statistika')}
    ${chips(ST.COURSES.map(c => [c.id || 'all', c.label]), course || 'all', 'fc')}
    ${card(sect('Voronka') + f.steps.map(s => bar(s.label, s.count, C.brand)).join('') + bar(f.dropped.label, f.dropped.count, C.bad), '', 'gap:10px')}
    ${card(sect('Chiqib ketish sabablari') + (f.dropped.reasons.map(r => `<div style="display:flex;justify-content:space-between;font-size:14px;padding:4px 0"><span>${esc(r.reason)}</span><b>${r.count}</b></div>`).join('') || '<div>—</div>'), '', 'gap:4px')}`;
  return { nobar: true, html, mount(el) { el.querySelectorAll('[data-fc]').forEach(b => b.onclick = () => go('/leads/funnel?c=' + (b.dataset.fc === 'all' ? '' : b.dataset.fc), true)); } };
});

// ── Jamoa (ROP) ─────────────────────────────────────────────────────────────
route('/team', async () => {
  const [r, sal] = await Promise.all([api('/api/leads/teams').catch(() => ({ teams: {} })), api('/api/v2/salary').catch(() => ({ rows: [] }))]);
  const entries = Object.entries(r.teams || {});
  const mine = (sal.rows || []).find(x => x.kind === 'rop') || null; const rule = mine?.breakdown?.rule || {};
  const ids = entries.length === 1 ? entries[0][1] : entries.flatMap(([, x]) => x);
  const L = Object.values(store.state?.leads || {}).flat(); const mk = new Date().toISOString().slice(0, 7);
  const won = id => L.filter(l => l.managerId === id && l.status === 'tolov-yopildi' && String(l.paymentClosedSurvey?.closedDate || l.closedDate || l.updatedAt || '').startsWith(mk));
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px';
  const ln = (l, sub, v) => `<div style="${R}"><span>${l}${sub ? `<div style="font-size:11.5px;color:#4A5873">${sub}</div>` : ''}</span><b style="text-align:right;white-space:nowrap">${v}</b></div>`;
  const money = n => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const sec = (t, inner) => `<section class="g j2m" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">${t}</b>${inner}</section>`;
  const html = `<style>.scr{gap:12px} .j2m>:last-child{border-bottom:none!important}</style>${wirehead('Jamoam', `${store.user?.name || 'ROP'} · faqat oʻz jamoasi koʻrinadi`, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${entries.length ? sec('Jamoa', ids.map(id => { const w = won(id); return ln(esc(mgrName(id) || '—'), `${money(w.reduce((a, l) => a + (Number(l.paymentAmount || l.amount || 0)), 0))} soʻm aylanma`, `${w.length} sotuv`); }).join('') || ln('—', '', '—'))
      : empty(r.unconfigured ? 'Jamoalar hali sozlanmagan (admin CRM → Jamoalar)' : "Jamoa ma'lumoti yo'q", 'trophy')}
    ${sec('Maoshim (ROP)', ln('Fix', '', rule.fixed ? money(rule.fixed) : '—') + ln('Jamoa oʻquvchisi', 'faqat darsni qoldirmagan oʻquvchilar uchun', rule.perStudent ? `${money(rule.perStudent)} × ${rule.students ?? '—'}` : '—') + ln('<b>Jami</b>', '', mine?.gross != null ? money(mine.gross) : '—'))}
    <div style="font-size:12px;color:#33415C;line-height:1.45">Boshqa ROP jamoasi koʻrinmaydi · qoida har ROP uchun alohida sozlanadi.</div>`;
  return { html };
});
