// Moliya: J-FinKpi, FinStavka, RefundRequests (+Refund), DebtAdd, DebtorEdit, ReceiptSettings, BonusAdd, BonusWinners
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, iso, monthKey } from '../core.js';
import { backhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev } from '../ui.js';

const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const foot = (ok = 'Saqlash') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, 'check', 'p', 'data-ok')}</div>`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }

// ── J-FinKpi: KPI tabi (CRM'da hali to'ldirilmoqda) ─────────────────────────
export function kpiTab(lang = 'english') {
  const L = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT']];
  const nm = L.find(x => x[0] === lang)[1];
  const chip = (k, l) => `<button type="button" class="fzc" data-kl="${k}" role="tab" aria-selected="${k === lang}" style="white-space:nowrap;padding:8px 12px;border-radius:12px;font-size:12.5px;font-weight:700;${k === lang ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`;
  return `<div role="tablist" style="display:flex;gap:6px;flex-wrap:wrap">${L.map(([k, l]) => chip(k, l)).join('')}</div>
    ${[['Sotuv menejeri', 'chat', '#27519F', 'rgba(39,81,159,.10)'], ['Asosiy ustoz', 'grad', '#6D28D9', 'rgba(109,40,217,.10)'], ['Yordamchi ustoz', 'users', '#15803D', 'rgba(21,128,61,.10)'], ['ROP', 'trophy', '#9A3412', 'rgba(180,83,9,.10)']].map(([r, ic, c, b]) => `<section class="g" style="border-radius:20px;padding:12px 14px;display:grid;gap:8px"><div style="display:flex;align-items:center;gap:10px"><span style="width:38px;height:38px;border-radius:12px;background:${b};color:${c};display:flex;align-items:center;justify-content:center">${svg(ic, 19)}</span><b style="flex:1">${r}</b><span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:10px;background:rgba(180,83,9,.10);color:#9A3412">Tez orada</span></div><div style="font-size:13px;color:#4A5873">${nm} — tez orada toʻldiriladi</div></section>`).join('')}`;
}

// ── J-FinStavka: stavka konstruktori (/api/salaries/settings) ──────────────
route('/salary/:kind/:id/rate', async ({ kind, id }) => {
  const ownerKind = kind === 'role' ? 'role' : 'employee';
  const cfg = await api(`/api/salaries/settings/${ownerKind}/${encodeURIComponent(id)}`).catch(e => ({ error: e.message }));
  if (cfg.error) return { nobar: true, html: backhead('Stavka konstruktori') + empty(cfg.error) };
  const cur = (cfg.settings || cfg.items || cfg.rows || [])[0]?.rules || cfg.current?.rules || {};
  const emp = (store.state.hrEmployees || []).find(e => e.id === id) || (store.state.salesManagers || []).find(m => m.id === id) || {};
  const pct = r => r?.mode === 'percent' ? r.value / 100 : r?.mode === 'fixed' ? r.value : '';
  return { nobar: true, html: `${backhead('Stavka konstruktori')}
    ${card(`<div style="display:flex;align-items:center;gap:10px">${avatar(emp.name || 'Xodim', 42)}<div><div style="font-size:12px;color:${C.muted}">Xodim</div><b>${esc(emp.name || id)}</b><div style="font-size:12.5px;color:${C.muted}">${esc(emp.roleLabel || emp.role || '')}</div></div></div>`)}
    ${card(`${field("Fiks oylik (so'm)", 'id="fx" type="number" inputmode="numeric"', cur.fixedAmount ?? 0)}
      ${select('KPI manbasi', [['own', "O'z sotuvlari"], ['all', 'Butun bo\'lim sotuvlari'], ['direct-reception', 'Qabulxona to\'g\'ridan-to\'g\'ri']], cur.scope?.mode || 'own', 'id="sc"')}
      <div class="grid2">${select('Yangi o\'quvchi KPI', [['percent', 'Foiz (%)'], ['fixed', "Summa (so'm)"], ['off', "Yo'q"]], cur.newKpi?.mode || 'percent', 'id="nm"')}${field('Qiymat', 'id="nv" type="number" step="0.01"', pct(cur.newKpi))}</div>
      <div class="grid2">${select('Eski o\'quvchi KPI', [['percent', 'Foiz (%)'], ['fixed', "Summa (so'm)"], ['off', "Yo'q"]], cur.oldKpi?.mode || 'off', 'id="om"')}${field('Qiymat', 'id="ov" type="number" step="0.01"', pct(cur.oldKpi))}</div>
      ${select('Hisob', [['month', 'Oylik']], 'month', 'id="pr"')}${field('Qaysi sanadan', `id="ef" type="date" value="${monthKey()}-01" min="${monthKey()}-01"`)}`, '', 'gap:10px')}
    <div class="grid2">${btn('Bekor qilish', '', 's', 'data-back2')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`,
    mount(el) {
      el.querySelector('[data-back2]').onclick = () => history.back();
      el.querySelector('[data-ok]').onclick = async ev => {
        const rate = (m, v) => m === 'off' ? { mode: 'off', value: 0 } : { mode: m, value: Math.round(Number(v || 0) * (m === 'percent' ? 100 : 1)) };
        const rules = { ...cur, fixedAmount: Math.round(Number(el.querySelector('#fx').value || 0)), newKpi: rate(el.querySelector('#nm').value, el.querySelector('#nv').value), oldKpi: rate(el.querySelector('#om').value, el.querySelector('#ov').value), scope: { mode: el.querySelector('#sc').value, managerIds: [] } };
        const b = ev.currentTarget; b.disabled = true;
        try { await api('/api/salaries/settings', { method: 'PUT', headers: { 'X-Salary-Actor-Id': store.user?.id || '' }, body: { ownerKind, ownerId: id, effectiveFrom: el.querySelector('#ef').value, rules } }); toast('Stavka saqlandi'); history.back(); }
        catch (err) { toast(err.message, true); b.disabled = false; }
      };
    } };
});

// ── J-RefundRequests: o'quvchi bo'yicha qaytarish so'rovlari va qaror ───────
const METH = [['cash', 'Naqd pul'], ['card', 'Plastik karta'], ['bank', 'Bank hisobi'], ['payme', 'Payme'], ['click', 'Click'], ['uzum', 'Uzum'], ['humo', 'Humo']];
route('/student/:id/refunds', async ({ id }) => {
  const o = await api(`/api/students/${encodeURIComponent(id)}/refund-options`).catch(e => ({ error: e.message }));
  const reqs = o.requests || []; const st = { pending: ['Kutilmoqda', C.warn, T.warn], approved: ['Tasdiqlandi', C.ok, T.ok], rejected: ['Rad etildi', C.bad, T.bad] };
  const head = `<div class="bh"><button type="button" class="ib g" data-back aria-label="Talaba kassasi">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:12.5px;color:${C.muted};font-weight:600">Talaba kassasi</div><h1 class="h">Qaytarish so'rovlari</h1></div><div style="width:44px"></div></div>`;
  return { nobar: true, html: `${head}${o.error ? card(`<div style="font-size:13px;color:${C.muted}">${esc(o.error)}</div>`) : reqs.length ? card(reqs.map(r => { const s = st[r.state] || [r.state, C.muted, T.grey];
      return row(tile('coin', C.bad, T.bad, 36), `${o.student?.name || 'Talaba'} · ${fmt(r.amount)}`, [r.requestedByName || r.requestedBy || r.reason, dateLabel(r.requestedAt)].filter(Boolean).join(' · '), pill(s[0], s[1], s[2]), '', r.state === 'pending' && o.canApprove ? `data-rq="${esc(r.id)}"` : ''); }).join(''), 'tight') : card(`<div style="font-size:13px;color:${C.muted}">So'rov yo'q</div>`)}`,
    mount(el) {
      el.querySelectorAll('[data-rq]').forEach(b => b.onclick = () => { const r = reqs.find(x => String(x.id) === b.dataset.rq);
        open(`<h3>Qaytarish qarori</h3>${card(kv('Summa', fmt(r.amount) + " so'm", C.bad) + kv('Sabab', r.reason || '—') + kv('Sana', dateLabel(r.requestedAt)), '', 'gap:6px')}${select('Qaytarish usuli', METH, 'cash', 'id="mt"')}${area('Izoh (majburiy)', 'id="rs" rows="2"')}
          <div class="grid2">${btn('Rad etish', 'x', 'd', 'data-no')}${btn('Tasdiqlash', 'check', 'p', 'data-ok')}</div>`, (s, close) => {
          const go2 = async (decision, bt) => { const reason = s.querySelector('#rs').value.trim(); if (!reason) return toast('Izoh yozing', true); bt.disabled = true;
            try { await api(`/api/students/${encodeURIComponent(id)}/refund-requests/${encodeURIComponent(r.id)}/decision`, { method: 'POST', headers: { 'X-Cash-Actor-Id': store.user?.id || '', 'Idempotency-Key': crypto.randomUUID() }, body: { decision, expectedRevision: r.revision, reason, ...(decision === 'approve' ? { method: s.querySelector('#mt').value } : {}) } }); close(); toast(decision === 'approve' ? 'Tasdiqlandi' : 'Rad etildi'); refresh(); }
            catch (err) { toast(err.message, true); bt.disabled = false; } };
          s.querySelector('[data-ok]').onclick = e => go2('approve', e.currentTarget); s.querySelector('[data-no]').onclick = e => go2('reject', e.currentTarget);
        }); });
    } };
});

// ── J-DebtAdd: qarzdorlar ro'yxatidan qarzdorlik kiritish ───────────────────
export async function debtAdd() {
  open(`<h3>Qarzdorlikka kiritish</h3><label class="search g">${svg('search', 18)}<input type="search" id="q" placeholder="O'quvchi ismi yoki telefon"></label><div data-res style="display:flex;flex-direction:column;gap:6px;max-height:220px;overflow:auto"></div><div data-form></div>`, (s, close) => {
    const search = async q => { const r = await api('/api/students?' + new URLSearchParams({ q, pageSize: '10' })).catch(() => ({ data: [] }));
      s.querySelector('[data-res]').innerHTML = (r.data || []).map(x => `<button type="button" class="opt" data-st="${esc(x.id)}">${avatar(x.name, 32)}<span style="flex:1">${esc(x.name)}<br><small style="font-weight:500;opacity:.7">${esc((x.groups || []).map(g => g.name).join(', ') || 'Guruhsiz')}</small></span></button>`).join('') || `<div class="empty">Topilmadi</div>`;
      s.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
        const d = await api(`/api/students/${encodeURIComponent(b.dataset.st)}`); const ms = (d.groups || []).flatMap(g => (g.memberships || []).filter(m => m.status !== 'archived').map(m => ({ g, m })));
        if (!ms.length) return toast("Talaba guruhda emas", true);
        s.querySelector('[data-res]').innerHTML = ''; s.querySelector('#q').closest('label').style.display = 'none';
        s.querySelector('[data-form]').innerHTML = `${kv('Talaba', d.student.name)}${select('Guruh', ms.map(({ g, m }) => [m.id, g.name]), ms[0].m.id, 'id="mm"')}${field("Miqdor (so'm)", 'id="am" type="number" inputmode="numeric"')}${field('Sana', `id="dt" type="date" value="${iso()}" max="${iso()}"`)}${field('Qarzdorlik sababi', 'id="rs" placeholder="Masalan: kitob"')}${foot()}`;
        s.querySelector('[data-x]').onclick = close;
        s.querySelector('[data-ok]').onclick = async ev => { const x = ms.find(v => v.m.id === s.querySelector('#mm').value); const amount = Number(s.querySelector('#am').value), reason = s.querySelector('#rs').value.trim();
          if (!(amount >= 1000)) return toast('Summani kiriting (kamida 1 000)', true); if (!reason) return toast('Sababini yozing', true); const bt = ev.currentTarget; bt.disabled = true;
          try { await api(`/api/students/${encodeURIComponent(d.student.id)}/debits`, { method: 'POST', headers: { 'X-Cash-Actor-Id': store.user?.id || '', 'Idempotency-Key': crypto.randomUUID() }, body: { groupId: x.g.id, memberId: x.m.id, amount, date: s.querySelector('#dt').value, reason } }); close(); toast('Qarzdorlik kiritildi'); refresh(); }
          catch (err) { toast(err.message, true); bt.disabled = false; } };
      });
    };
    let t; s.querySelector('#q').oninput = e => { clearTimeout(t); t = setTimeout(() => search(e.target.value.trim()), 300); }; search('');
  });
}

// ── J-DebtorEdit: qarzdor kartasi (to'lov muddati, izoh — o'quvchi izohi sifatida) ──
export async function debtorEdit(r) {
  const sid = r.studentId; const d = sid ? await api(`/api/students/${encodeURIComponent(sid)}`).catch(() => null) : null;
  const g = (d?.groups || []).find(x => x.id === r.groupId) || d?.groups?.[0] || {};
  const bal = Number(r.balance ?? r.amount ?? 0); const due = r.dueDate || g.balance?.dueDate || '';
  const late = due ? Math.max(0, Math.round((Date.now() - new Date(due)) / 864e5)) : 0;
  open(`<h3>${esc(r.studentName || r.name || "O'quvchi")}</h3><div style="font-size:13px;color:${C.muted}">${esc(r.groupName || g.name || '')}${late ? ` · ${late} kun kechikkan` : ''}</div>
    ${card(kv('Qarz', fmt(Math.abs(bal)) + " so'm", C.bad) + kv("To'lov muddati", due ? dateLabel(due) : '—') + kv('Tarif', g.price?.effective ? fmt(g.price.effective) : (g.course?.name || 'Standard')) + kv('Oxirgi to\'lov', r.lastPaymentDate ? dateLabel(r.lastPaymentDate) : '—'), '', 'gap:6px')}
    ${area('Izoh', 'id="nt" rows="3" placeholder="Masalan: onasi 5-dekabrgacha to\'lashga va\'da berdi"')}
    <div class="grid2">${btn("To'lov qabul qilish", 'wallet', 's', 'data-pay')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, (s, close) => {
    s.querySelector('[data-pay]').onclick = async () => { close(); const { payFlow } = await import('./students.js'); payFlow(sid); };
    s.querySelector('[data-ok]').onclick = async ev => { const text = s.querySelector('#nt').value.trim(); if (!text) return close(); const bt = ev.currentTarget; bt.disabled = true;
      try { await api(`/api/students/${encodeURIComponent(sid)}/notes`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: { text: `Qarz bo'yicha: ${text}` } }); close(); toast('Saqlandi'); }
      catch (err) { toast(err.message, true); bt.disabled = false; } };
  });
}

// ── J-ReceiptSettings: ota-onaga chek yuborish ─────────────────────────────
export async function receiptSettings() {
  const r = await api('/api/receipt-delivery/settings').catch(e => ({ error: e.message }));
  if (r.error) return toast(r.error, true);
  const st = r.settings || r;
  open(`<h3>Ota-onaga chek yuborish</h3><label class="opt"><input type="checkbox" id="tg" ${st.enabled ? 'checked' : ''} style="width:20px;height:20px"><span style="flex:1">Telegram orqali<br><small style="font-weight:500;color:${C.muted}">@mavriy_bot'ga ulangan ota-onalarga</small></span></label>
    <label class="opt" style="opacity:.55"><input type="checkbox" disabled style="width:20px;height:20px"><span style="flex:1">SMS orqali<br><small style="font-weight:500;color:${C.muted}">Tez orada</small></span></label>
    ${r.operatorReady === false || r.providerReady === false ? `<div style="font-size:12.5px;color:${C.warn}">Bot yoki yuborish xizmati hali tayyor emas — yoqib bo'lmasligi mumkin</div>` : ''}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async ev => { const enabled = s.querySelector('#tg').checked; if (enabled && !st.enabled && !confirm("Barcha to'lov cheklari ota-onalarga yuboriladi. Yoqilsinmi?")) return; const bt = ev.currentTarget; bt.disabled = true;
      try { await api('/api/receipt-delivery/settings', { method: 'PUT', headers: { 'X-Cash-Actor-Id': store.user?.id || '' }, body: { enabled, expectedRevision: st.revision || 0, ...(enabled ? { confirmation: 'CHEKLARNI YUBORISH' } : {}) } }); close(); toast('Saqlandi'); }
      catch (err) { toast(err.message, true); bt.disabled = false; } };
  });
}

export { chev };
