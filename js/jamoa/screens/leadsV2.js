// Mavr Jamoa — Lidlar V2 (J2-Leads): bosqich chiplari, kurs, Filtr, Qo'ng'iroq, Bosqich bottom sheet.
// Desktop bilan bir xil logika: js/leadStagesV2.js + /api/leads/board, /stage, /funnel, /teams.
import { route, store, api, esc, toast, sheet, go, dateLabel, phoneMask } from '../core.js';
import { tophead, backhead, card, sect, chips, empty, svg, C, T, btn, iconbtn } from '../ui.js';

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

function boardQuery(course, stage, offset, f) {
  const p = new URLSearchParams({ course, stage, offset: String(offset), limit: String(PAGE) });
  if (f.q) p.set('q', f.q);
  for (const k of ['manager', 'source', 'type', 'reason']) if (f[k]?.length) p.set(k, f[k].join(','));
  if (f.from) p.set('from', f.from);
  return p.toString();
}

function leadCardV2(it) {
  const tel = String(it.phone || '').replace(/[^\d+]/g, '');
  const meta = [it.phone ? phoneMask(it.phone) : '—', it.source || '—', 'izoh: ' + (it.lastComment || '—')].join(' · ');
  return `<div class="card g" style="padding:14px 16px;gap:10px" data-id="${esc(it.id)}">
    <a href="#/lead/${encodeURIComponent(it.id)}" style="display:flex;flex-direction:column;gap:3px;color:${C.navy}">
      <div style="display:flex;justify-content:space-between;gap:8px"><b style="font-size:16px">${esc(it.name || '—')}</b><span style="font-size:12px;color:${C.muted}">${esc(dateLabel(it.createdAt))}</span></div>
      <div style="font-size:13px;color:${C.muted};overflow:hidden;text-overflow:ellipsis;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical">${esc(meta)}</div>
      ${it.stage === 'bekor' ? `<span style="align-self:flex-start;font-size:12px;font-weight:700;color:${C.bad};background:${T.bad};border-radius:8px;padding:2px 8px">${esc(it.cancelReason || '—')}</span>` : ''}
    </a>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
      ${tel ? `<a class="btn p sm" href="tel:${esc(tel)}" style="width:100%">${svg('phone', 16)}Qo'ng'iroq</a>` : `<button type="button" class="btn p sm" disabled style="width:100%;opacity:.5">${svg('phone', 16)}Qo'ng'iroq</button>`}
      ${can('leads.stage') && it.stage !== 'aylandi' ? `<button type="button" class="btn s sm" data-stg="${esc(it.id)}" style="width:100%">Bosqich ▾</button>` : `<span class="btn s sm" style="width:100%;opacity:.6">${esc(ST.LABELS[it.stage] || '—')}</span>`}
    </div></div>`;
}

// Bosqich bottom sheet (Bekor → sabab majburiy; O'quvchiga aylantirish — alohida amal)
export async function stageSheetV2(lead, onDone) {
  const cur = ST.stageOf(lead);
  if (cur === 'aylandi') return toast("Lid o'quvchiga aylantirilgan", true);
  const full = Object.values(store.state?.leads || {}).flat().find(x => x.id === lead.id) || null;
  sheet(`<h3>Bosqich</h3><div style="font-size:13px;color:${C.muted}">${esc(lead.name || '')} · hozir: <b style="color:${C.navy}">${esc(ST.LABELS[cur])}</b></div>
    <div style="display:flex;flex-direction:column;gap:8px">${ST.STAGES.map(s => `<button type="button" class="opt ${s.id === cur ? 'on' : ''}" data-s="${s.id}"><span style="flex:1">${esc(s.label)}</span></button>`).join('')}</div>
    <div id="rs"></div>
    ${can('leads.convert') ? btn("O'quvchiga aylantirish", 'grad', 's', `data-conv ${full ? '' : 'disabled'}`) : ''}
    <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px">${btn('Bekor qilish', '', 'g', 'data-x style="background:rgba(255,255,255,.9);color:var(--navy)"')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, {
    onMount: async (s, close) => {
      let st = cur, reason = '';
      const showReasons = async () => {
        const box = s.querySelector('#rs');
        if (st !== 'bekor') { box.innerHTML = ''; return; }
        const list = await reasons().catch(() => []);
        box.innerHTML = `<div style="font-size:12px;font-weight:700;letter-spacing:.6px;color:${C.muted};margin:4px 0">SABAB (MAJBURIY)</div><div class="chips" style="flex-wrap:wrap">${list.map(r => `<button type="button" class="chip ${r === reason ? 'on' : ''}" data-r="${esc(r)}">${esc(r)}</button>`).join('')}</div>`;
        box.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { reason = b.dataset.r; showReasons(); });
      };
      s.querySelectorAll('[data-s]').forEach(b => b.onclick = () => { st = b.dataset.s; s.querySelectorAll('[data-s]').forEach(x => x.classList.toggle('on', x === b)); showReasons(); });
      s.querySelector('[data-x]').onclick = close;
      const conv = s.querySelector('[data-conv]');
      if (conv) conv.onclick = async () => { close(); const F = await import('./leadflow.js'); F.paymentFlow(full); };
      s.querySelector('[data-ok]').onclick = async () => {
        if (st === cur) return close();
        if (st === 'bekor' && !reason) return toast('Sababni tanlang', true);
        try {
          const r = await api(`/api/leads/${encodeURIComponent(lead.id)}/stage`, { method: 'POST', body: { stage: st, reason: reason || undefined, updatedAt: lead.updatedAt } });
          const saved = r.lead;
          if (saved && store.state?.leads) { const L = store.state.leads; for (const k of Object.keys(L)) L[k] = (L[k] || []).filter(x => x.id !== saved.id); (L[saved.language] ||= []).unshift(saved); }
          close(); toast(ST.LABELS[st]); onDone ? onDone() : dispatchEvent(new HashChangeEvent('hashchange'));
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
  sheet(`<h3>Filtr</h3><div id="fb" style="display:flex;flex-direction:column;gap:8px"></div>
    <div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px">${btn('Tozalash', '', 'g', 'data-rs style="background:rgba(255,255,255,.9);color:var(--navy)"')}${btn("Ko'rsatish", 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      render(s);
      s.querySelector('[data-rs]').onclick = () => { for (const k of ['manager', 'type', 'reason']) draft[k] = []; render(s); };
      s.querySelector('[data-ok]').onclick = () => { draft.q = (s.querySelector('#fq')?.value || '').trim(); close(); apply(draft, course); };
    }
  });
}

// ── Lidlar ro'yxati ─────────────────────────────────────────────────────────
route('/leads', async ({ q }) => {
  if (!can('leads.view')) return { html: tophead('Lidlar') + empty("Lidlarni ko'rishga ruxsat yo'q", 'lock') };
  const course = q.c !== undefined ? q.c : ST.DEFAULT_COURSE;
  const stage = ST.STAGE_IDS.includes(q.st) ? q.st : 'yangi';
  const f = getF();
  const t0 = performance.now();
  const data = await api('/api/leads/board?' + boardQuery(course, stage, 0, f));
  const ms = Math.round(performance.now() - t0);
  const col = data.columns[0];
  const all = Object.fromEntries((await api('/api/leads/board?' + new URLSearchParams({ course, limit: '1', meta: '0', ...(f.q ? { q: f.q } : {}) }))).columns.map(c => [c.id, c.count]));
  const fOn = ['manager', 'type', 'reason'].some(k => f[k]?.length) || Boolean(f.q);
  const todayNew = (col.items || []).filter(i => dateLabel(i.createdAt).includes(':')).length;
  const canAdd = can('leads.stage');
  const html = `
    ${tophead('Lidlar', stage === 'yangi' ? `Bugun · ${todayNew} ta yangi` : "Sotuv bo'limi", `${canAdd ? iconbtn('plus', "Lid qo'shish", '#/leads/new?lang=' + (course || 'english')) : ''}${iconbtn('bell', 'Bildirishnomalar', '#/notif')}`)}
    ${chips(ST.STAGES.map(s => [s.id, s.label, all[s.id] ?? 0]), stage, 'st')}
    <div style="display:flex;gap:8px"><button type="button" class="search g" data-course style="flex:1;justify-content:flex-start;font-weight:600;color:${C.navy}">Kurs: ${esc(courseLabel(course))} ▾</button><button type="button" class="chip ${fOn ? 'on' : ''}" data-flt style="height:46px;padding:0 16px">Filtr</button></div>
    <div id="ll" style="display:flex;flex-direction:column;gap:12px">${col.items.length ? col.items.map(leadCardV2).join('') : empty("Bu bosqichda lid yo'q", 'rocket')}</div>
    ${col.count > col.items.length ? btn(`Yana yuklash (${col.count - col.items.length})`, '', 's sm', 'data-more') : ''}
    <div style="text-align:center;font-size:11.5px;color:${C.muted}">Yuklandi: ${ms} ms</div>`;
  return {
    html, mount(el) {
      const items = [...col.items];
      const nav = p => go('/leads?' + new URLSearchParams({ c: course, st: stage, ...p }).toString(), true);
      el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => nav({ st: b.dataset.st }));
      el.querySelector('[data-course]').onclick = () => sheet(`<h3>Kurs</h3>${ST.COURSES.map(c => `<button type="button" class="opt ${c.id === course ? 'on' : ''}" data-cc="${c.id}"><span style="flex:1">${esc(c.label)}</span></button>`).join('')}<div style="font-size:12px;color:${C.muted}">Sahifa doim Ingliz tilidan ochiladi</div>`,
        { onMount: (s, close) => s.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => { close(); nav({ c: b.dataset.cc }); }) });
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
  const r = await api('/api/leads/teams').catch(() => ({ teams: {} }));
  const entries = Object.entries(r.teams || {});
  const html = `${tophead('Jamoa', 'Sotuv menejerlari')}
    ${entries.length ? entries.map(([rop, ids]) => card(sect(mgrName(rop) || 'ROP') + (ids.map(id => `<div style="padding:6px 0;font-size:15px">${esc(mgrName(id) || '—')}</div>`).join('') || '<div>—</div>'), '', 'gap:4px')).join('')
      : empty(r.unconfigured ? 'Jamoalar hali sozlanmagan (admin CRM → Jamoalar)' : "Jamoa ma'lumoti yo'q", 'trophy')}`;
  return { html };
});
