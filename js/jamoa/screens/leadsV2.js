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
const mgrName = id => (store.state?.hrEmployees || []).find(e => e.id === id)?.name || (store.state?.salesManagers || []).find(m => m.id === id)?.name || '';
const courseLabel = id => (ST.COURSES.find(c => c.id === id) || ST.COURSES[1]).label;

function boardQuery(course, col, offset, f) {
  // group=status — eski CRM bosqichlari (desktop Kanban bilan bir xil ustunlar va sonlar)
  const p = new URLSearchParams({ group: 'status', course, offset: String(offset), limit: String(PAGE) });
  if (col) p.set('col', col);
  if (f.q) p.set('q', f.q);
  for (const k of ['manager', 'source', 'type', 'reason']) if (f[k]?.length) p.set(k, f[k].join(','));
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  return p.toString();
}
const stLabel = st => ST.STATUS_LABELS[st] || (st ? `Boshqa: ${st}` : '—');

function leadCardV2(it) {
  const tel = String(it.phone || '').replace(/[^\d+]/g, '');
  const meta = [it.phone ? phoneMask(it.phone) : '—', it.source || '—', 'izoh: ' + (it.lastComment || '—')].join(' · ');
  const bS = 'flex:1;text-align:center;padding:9px;min-height:44px;box-sizing:border-box;border-radius:12px;font-weight:700;font-size:12.5px;display:flex;align-items:center;justify-content:center;gap:6px';
  const converted = it.stage === 'aylandi' && !ST.PAYMENT_STATUSES.includes(it.status) || false;
  return `<section class="g" style="border-radius:20px;padding:14px" data-id="${esc(it.id)}">
    <a href="#/lead/${encodeURIComponent(it.id)}" style="display:block;color:${C.navy}">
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
  const flow = ST.statusFlow(lang);
  // Kanvas J-LeadStage: radio ro'yxat, «Davom etish» → shu bosqichning oynasi (desktop modallari bilan bir xil zanjir)
  const HINT = { 'level-testga-yozildi': 'kun va vaqt soʻraladi', 'testga-yozildi': 'kun va vaqt soʻraladi', 'sinov-darsida': 'guruh va sana soʻraladi', 'muvaffaqiyatsiz-sotuv': 'sabab majburiy', 'sifatsiz-lidlar': 'sabab majburiy', 'malumot-berildi': 'savollar roʻyxati', 'boglanishga-urinilmoqda': 'urinish sababi' };
  const optS = on => `display:flex;align-items:center;gap:12px;min-height:46px;padding:9px 14px;border-radius:15px;background:${on ? 'rgba(39,81,159,0.08)' : 'rgba(255,255,255,0.8)'};border:1px solid ${on ? 'rgba(39,81,159,0.35)' : 'rgba(22,35,59,0.08)'};font-size:14.5px;font-weight:600;color:#16233B;box-sizing:border-box;width:100%;text-align:left;font-family:inherit;cursor:pointer`;
  const dot = on => `<span style="width:22px;height:22px;border-radius:11px;border:${on ? '7px solid #27519F' : '2px solid rgba(22,35,59,0.25)'};box-sizing:border-box;flex-shrink:0"></span>`;
  const opt = (id, on) => { const pay = ['tolov-jarayonida', 'tolov-yopildi'].includes(id) && id !== cur; return `<button type="button" data-s="${id}" ${pay ? 'disabled' : ''} style="${optS(on)}${pay ? ';opacity:.55;cursor:default' : ''}">${dot(on)}<span style="flex:1">${esc(({ 'boglanishga-urinilmoqda': 'Urinilmoqda · telefonni olmadi', 'malumot-berildi': 'Urinilmoqda · telefonni oldi', 'level-testga-yozildi': 'Tashrif · yozildi (kun va soat)', 'kelmadi': 'Tashrif · kelmadi', 'test-topshirdi': 'Tashrif · keldi (test)', 'yonalish-tanlandi': "Tashrif · keldi — yo'nalish", 'qaror-jarayonida': "Qarorda · o'ylayapti", 'sinov-darsida': 'Qarorda · sinov darsida', 'tolov-jarayonida': "To'lov · qarzdor / qisman", 'tolov-yopildi': "To'lov · to'liq" })[id] || ST.STATUS_LABELS[id])}${pay ? `<div style="font-size:12px;font-weight:500;color:#4B5870">toʻlov orqali</div>` : HINT[id] ? `<div style="font-size:12px;font-weight:500;color:#4B5870">${HINT[id]}</div>` : ''}</span></button>`; };
  sheet(`<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:#16233B">Bosqichni oʻzgartirish</h2><div style="font-size:13px;color:#4B5870;margin-top:2px">${esc(lead.name || '')}${lead.name ? ' · ' : ''}Hozir: ${esc(stLabel(lead.status))}</div></div></div>
    <div data-opts style="display:flex;flex-direction:column;gap:7px">${flow.map(id => opt(id, id === cur)).join('')}</div>
    <div id="rs"></div>
    <div style="font-size:12px;color:#33415C;line-height:1.45">Toʻlov qilgan lid bosqichga oʻtmaydi — «Oʻquvchiga aylantirish» orqali oʻquvchi boʻladi.</div>
    <div style="margin-top:auto;display:flex;gap:10px;flex:none"><button type="button" data-x style="flex:1;padding:12px;border-radius:14px;border:0;background:rgba(255,255,255,.8);color:#16233B;font-weight:700;font-size:13.5px;font-family:inherit;cursor:pointer">Bekor qilish</button><button type="button" data-ok style="flex:1;padding:12px;border-radius:14px;border:0;background:#27519F;color:#FFFFFF;font-weight:700;font-size:13.5px;font-family:inherit;cursor:pointer">Davom etish</button></div>`, {
    onMount: async (s, close) => {
      s.classList.add('cs');
      let st = cur;
      const rebind = () => s.querySelectorAll('[data-s]:not([disabled])').forEach(x => x.onclick = () => { st = x.dataset.s; s.querySelector('[data-opts]').innerHTML = flow.map(id => opt(id, id === st)).join(''); rebind(); });
      rebind();
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-ok]').onclick = async () => {
        if (st === cur) return close();
        // Bosqich oynasi bor bo'lsa — o'sha oyna (sabab/savollar/sana) ochiladi va u statusni saqlaydi
        const F = await import('./leadflow.js');
        let full; try { full = await fullLead(lead); } catch (e) { return toast(e.message, true); }
        close();
        if (full && F.stageFlow(full, st)) return;
        try {
          const r = await api(`/api/leads/${encodeURIComponent(lead.id)}/status`, { method: 'POST', body: { status: st, reason: st === 'sifatsiz-lidlar' ? ST.QUALITY_REASON : undefined, updatedAt: (full || lead).updatedAt } });
          const saved = r.lead;
          if (saved && store.state?.leads) { const L = store.state.leads; for (const k of Object.keys(L)) L[k] = (L[k] || []).filter(x => x.id !== saved.id); (L[saved.language] ||= []).unshift(saved); }
          toast(ST.STATUS_LABELS[st]); onDone ? onDone() : dispatchEvent(new HashChangeEvent('hashchange'));
        } catch (e) { toast(e.message, true); }
      };
    }
  });
}

// J-LeadDetail (kanvas): lid kartasi ro'yxat ustida bottom sheet bo'lib ochiladi — sahifa almashmaydi,
// ro'yxat joyida qoladi (avval /lead/:id ga o'tib, qaytganda tepaga sakrardi). To'liq sahifa (#/lead/:id) havolalar uchun qoladi.
async function fullLead(it) {
  const local = Object.values(store.state?.leads || {}).flat().find(x => x.id === it.id);
  if (local) return local;
  try { const r = await api(`/api/leads/item/${encodeURIComponent(it.id)}`); if (r?.lead) return r.lead; } catch { /* qisqa ma'lumot bilan */ }
  // To'liq lid yuklanmadi — qisqa ma'lumot bilan saqlash izohlarni o'chirib yuborishi mumkin, shuning uchun to'xtatamiz
  throw new Error("Lid ma'lumotini yuklab bo'lmadi — sahifani yangilang");
}
export async function leadDetailSheet(it) {
  let l; try { l = await fullLead(it); } catch (e) { return toast(e.message, true); }
  const lang = l.language || it.language || 'english';
  const status = l.status || it.status;
  const converted = (it.stage === 'aylandi' && !ST.PAYMENT_STATUSES.includes(status)) || (typeof l.activeStudentId === 'string' && Boolean(l.activeStudentId));
  const canStg = can('leads.stage') && !converted;
  const type = { target: 'Target', promo: 'Promo' }[l.leadType || it.leadType] || 'Organik';
  const comments = (l.comments || []).slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  const RS = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:14px;width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left;font-family:inherit;color:inherit;cursor:pointer';
  const sub = t => t ? `<div style="font-size:11.5px;font-weight:400;color:#4A5873;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t)}</div>` : '';
  const rowB = (act, t, s2 = '', red = false) => `<button type="button" data-la="${act}" style="${RS}"><span style="font-weight:600;min-width:0;${red ? 'color:#B42318' : ''}">${esc(t)}${sub(s2)}</span><b style="white-space:nowrap"> <span style="color:#9AA6BD">›</span></b></button>`;
  const rows = [
    ['admin', 'rop'].includes(roleKey()) ? rowB('asg', 'Menejer biriktirish') : '',
    canStg ? rowB('stg', 'Bosqichni oʻzgartirish', ST.statusFlow(lang).map(x => ST.STATUS_LABELS[x]).join(' · ')) : '',
    can('leads.convert') && !converted ? rowB('pay', 'Oʻquvchiga aylantirish', 'tarif · summa · guruh · login · chek') : '',
    rowB('sms', 'SMS xabar yuborish'),
    rowB('tg', 'Telegramdan yozish'),
    canStg ? rowB('dep', 'Boshqa boʻlimga oʻtkazish') : '',
    rowB('cm', `Izohlar (${comments.length})`, comments.slice(0, 2).map(c => c.text || '').filter(Boolean).join(' · ')),
    canStg ? rowB('rem', 'Eslatma') : '',
    rowB('calls', 'Qoʻngʻiroq yozuvlari'),
    canStg && !ST.CANCEL_STATUSES.includes(status) ? rowB('fail', 'Bekor qilish (sabab)', 'lid oʻchirilmaydi — «Bekor» bosqichiga oʻtadi', true) : '',
  ].join('');
  sheet(`<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><div class="h" style="font-size:20px;font-weight:700">${esc(l.name || it.name || 'Lid')}</div><div style="font-size:12.5px;color:#4A5873;margin-top:2px">${esc(stLabel(status))} · ${esc(type)}</div></div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);display:grid;place-items:center;font-size:16px;color:${C.navy};cursor:pointer">✕</button></div>
    <section class="g j2ld" style="border-radius:20px;padding:2px 14px;flex:none">${rows}</section>
    <div style="font-size:11.5px;color:#4A5873">Lidni oʻchirish — faqat admin (Sozlamalar → Arxiv). Oʻquvchiga aylantirilgan lid oʻchirilmaydi.</div>
    <style>.j2ld>:last-child{border-bottom:none!important}</style>`, {
    onMount: (s, close) => {
      s.classList.add('j2-ld');
      s.querySelector('[data-x]').onclick = close;
      s.querySelectorAll('[data-la]').forEach(b => b.onclick = async () => {
        const a = b.dataset.la; close();
        if (a === 'stg') return stageSheetV2({ ...it, ...l, updatedAt: l.updatedAt || it.updatedAt });
        const F = await import('./leadflow.js');
        if (a === 'cm') return F.commentsSheet(l);
        if (a === 'calls') return F.callsSheet(l);
        if (a === 'pay') return F.paymentFlow(l);
        if (a === 'fail') return F.stageFlow(l, 'muvaffaqiyatsiz-sotuv');
        if (a === 'dep') {
          const SL = await import('./sales.js');
          return sheet(`<h3>Boshqa boʻlimga oʻtkazish</h3>${SL.LANGS.filter(([k]) => k !== lang).map(([k, t]) => `<button type="button" class="opt" data-d="${k}">${esc(t)}</button>`).join('')}`, { onMount: (s3, c3) => s3.querySelectorAll('[data-d]').forEach(y => y.onclick = async () => { try { await SL.saveLead(y.dataset.d, { ...l, language: y.dataset.d }); c3(); toast('Oʻtkazildi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); } }) });
        }
        ({ tg: F.telegramSheet, sms: F.smsSheet, rem: F.reminderSheet, asg: F.assignSheet })[a]?.(l);
      });
    }
  });
}

// ── J-LeadFilter (kanvas): alohida ekran — Kurs / Menejer / Sana qatorlari, Bosqich, Manba, Holat chiplari ──
const MON_UZ = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const isoD = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000); return z.toISOString().slice(0, 10); };
function rangeLabel(f) {
  if (!f.from && !f.to) return 'Hammasi';
  const a = f.from ? new Date(f.from) : null; const b = f.to ? new Date(f.to) : null;
  if (a && b && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()) return a.getDate() === b.getDate() ? `${a.getDate()}-${MON_UZ[a.getMonth()]}` : `${a.getDate()}–${b.getDate()} ${MON_UZ[a.getMonth()]}`;
  return [a ? `${a.getDate()}-${MON_UZ[a.getMonth()]}` : '…', b ? `${b.getDate()}-${MON_UZ[b.getMonth()]}` : '…'].join(' – ');
}
route('/leads/filter', async ({ q }) => {
  if (!can('leads.view')) return '/leads';
  let course = q.c !== undefined ? q.c : ST.DEFAULT_COURSE;
  let stage = q.st || 'yangi-lidlar';
  const draft = JSON.parse(JSON.stringify(getF()));
  for (const k of ['manager', 'source', 'type', 'reason']) draft[k] ||= [];
  const [head, rs] = await Promise.all([api('/api/leads/board?' + boardQuery(course, '', 0, {}).replace(/limit=\d+/, 'limit=1')).catch(() => ({})), reasons().catch(() => [])]);
  const sources = (head.sources || []).filter(x => !['Organik', 'Target (reklama)', 'Promo'].includes(x)).slice(0, 12);
  const mgrs = (store.state?.hrEmployees || []).filter(e => /^sotuv[-_]menejeri$/.test(String(e.role || '')) && !e.archived && e.status !== 'inactive').concat((store.state?.salesManagers || []).filter(m => !(store.state?.hrEmployees || []).some(e => e.id === m.id)));
  const ROW = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;width:100%;background:none;border-left:0;border-right:0;border-top:0;font-family:inherit;color:inherit;text-align:left;cursor:pointer';
  const chipS = on => `white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;border:0;font-family:inherit;cursor:pointer;background:${on ? '#16233B' : 'rgba(255,255,255,.7)'};color:${on ? '#FFFFFF' : '#33415C'}`;
  const box = (t, inner) => `<section class="g" style="border-radius:20px;padding:14px"><div style="font-size:12px;font-weight:700;color:#4A5873;margin-bottom:6px">${t}</div><div style="display:flex;gap:6px;flex-wrap:wrap">${inner}</div></section>`;
  const today = isoD(new Date());
  const mgrLabel = () => !draft.manager.length ? 'Hammasi' : draft.manager.length > 1 ? `${draft.manager.length} ta` : draft.manager[0] === '-' ? 'Biriktirilmagan' : (mgrName(draft.manager[0]) || '—').split(' ')[0];
  const body = () => `
    <div style="display:flex;align-items:center;gap:12px"><button type="button" class="g" data-back aria-label="Orqaga" style="width:44px;height:44px;border-radius:22px;border:0;color:#16233B;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Sotuv boʻlimi · lidlar</div><div style="font-size:19px;font-weight:700">Filtr</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <section class="g j2f" style="border-radius:20px;padding:14px">
      <button type="button" data-fr="course" style="${ROW}"><span style="min-width:0">Kurs</span><b style="text-align:right;white-space:nowrap">${esc(courseLabel(course).replace(/ tili$/, ''))} ▾</b></button>
      ${roleKey() !== 'sotuv' ? `<button type="button" data-fr="mgr" style="${ROW}"><span style="min-width:0">Sotuv menejeri</span><b style="text-align:right;white-space:nowrap">${esc(mgrLabel())} ▾</b></button>` : ''}
      <button type="button" data-fr="date" style="${ROW}"><span style="min-width:0">Sana oraligʻi</span><b style="text-align:right;white-space:nowrap">${esc(rangeLabel(draft))}</b></button>
      <label style="${ROW};cursor:text"><span style="min-width:0">Qidiruv</span><input id="fq" placeholder="Ism yoki telefon" value="${esc(draft.q || '')}" style="flex:1;min-width:0;border:0;background:transparent;text-align:right;font:inherit;font-weight:700;color:#16233B;outline:none"></label>
      ${can('leads.stage') ? `<a href="#/leads/new?lang=${esc(course || 'english')}" style="${ROW};color:#27519F;text-decoration:none"><span style="min-width:0;font-weight:600">Lid qoʻshish</span><b style="white-space:nowrap">${svg('plus', 16)}</b></a>` : ''}
    </section>
    ${box('Bosqich', ST.statusFlow(course || 'english').map(id => `<button type="button" data-fst="${esc(id)}" style="${chipS(id === stage)}">${esc(ST.STATUS_LABELS[id])}</button>`).join(''))}
    ${box('Manba', [['target', 'Target'], ['organic', 'Organik'], ['promo', 'Promo'], ['sorovnoma', "So'rovnoma"]].map(([v, l]) => `<button type="button" data-fk="type" data-fv="${v}" style="${chipS(draft.type.includes(v))}">${l}</button>`).join('') + sources.map(x => `<button type="button" data-fk="source" data-fv="${esc(x)}" style="${chipS(draft.source.includes(x))}">${esc(x)}</button>`).join(''))}
    ${box('Holat', `<button type="button" data-fday style="${chipS(draft.from === today && draft.to === today)}">Bugungi</button>${roleKey() !== 'sotuv' ? `<button type="button" data-fk="manager" data-fv="-" style="${chipS(draft.manager.includes('-'))}">Biriktirilmagan</button>` : ''}`)}
    ${rs.length ? box('Bekor sababi', rs.map(r => `<button type="button" data-fk="reason" data-fv="${esc(r)}" style="${chipS(draft.reason.includes(r))}">${esc(r)}</button>`).join('')) : ''}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${btn('Tozalash', '', 'g', 'data-rs style="background:rgba(255,255,255,.9);color:var(--navy)"')}${btn('Qoʻllash', '', 'p', 'data-ok')}</div>
    <style>.j2f>:last-child{border-bottom:none!important}</style>`;
  return {
    nobar: true, html: `<div data-fpage style="display:grid;gap:12px;align-content:start">${body()}</div>`,
    mount(el) {
      const root = el.querySelector('[data-fpage]');
      const keepQ = () => { const i = root.querySelector('#fq'); if (i) draft.q = i.value.trim(); };
      const paint = () => { keepQ(); root.innerHTML = body(); bind(); };
      const bind = () => {
        root.querySelector('[data-back]').onclick = () => history.length > 1 ? history.back() : go('/leads', true);
        root.querySelectorAll('[data-fst]').forEach(b => b.onclick = () => { stage = b.dataset.fst; paint(); });
        root.querySelectorAll('[data-fk]').forEach(b => b.onclick = () => { const a = draft[b.dataset.fk]; const i = a.indexOf(b.dataset.fv); if (i >= 0) a.splice(i, 1); else a.push(b.dataset.fv); paint(); });
        root.querySelector('[data-fday]').onclick = () => { if (draft.from === today && draft.to === today) { draft.from = ''; draft.to = ''; } else { draft.from = today; draft.to = today; } paint(); };
        root.querySelector('[data-fr="course"]').onclick = () => sheet(`<h3>Kurs</h3>${ST.COURSES.map(c => `<button type="button" class="opt ${c.id === course ? 'on' : ''}" data-cc="${c.id}"><span style="flex:1">${esc(c.label)}</span></button>`).join('')}`,
          { onMount: (s, close) => s.querySelectorAll('[data-cc]').forEach(b => b.onclick = () => { course = b.dataset.cc; stage = 'yangi-lidlar'; close(); paint(); }) });
        const mb = root.querySelector('[data-fr="mgr"]');
        if (mb) mb.onclick = () => sheet(`<h3>Sotuv menejeri</h3><button type="button" class="opt ${draft.manager.length ? '' : 'on'}" data-mm=""><span style="flex:1">Hammasi</span></button>${mgrs.map(m => `<button type="button" class="opt ${draft.manager.includes(m.id) ? 'on' : ''}" data-mm="${esc(m.id)}"><span style="flex:1">${esc(m.name)}</span></button>`).join('')}`,
          { onMount: (s, close) => s.querySelectorAll('[data-mm]').forEach(b => b.onclick = () => { draft.manager = b.dataset.mm ? [b.dataset.mm] : []; close(); paint(); }) });
        root.querySelector('[data-fr="date"]').onclick = () => {
          const now = new Date(); const wk = new Date(now); wk.setDate(now.getDate() - ((now.getDay() + 6) % 7));
          const mStart = new Date(now.getFullYear(), now.getMonth(), 1); const mEnd = new Date(now.getFullYear(), now.getMonth() + 1, 0);
          sheet(`<h3>Sana oraligʻi</h3><div class="chips" style="flex-wrap:wrap">${[['Bugun', today, today], ['Shu hafta', isoD(wk), today], ['Shu oy', isoD(mStart), isoD(mEnd)], ['Hammasi', '', '']].map(([l, a, b]) => `<button type="button" class="chip" data-dr="${a}|${b}">${l}</button>`).join('')}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div class="fld"><label>Dan</label><input class="inp" type="date" id="df" value="${esc(draft.from || '')}"></div><div class="fld"><label>Gacha</label><input class="inp" type="date" id="dt" value="${esc(draft.to || '')}"></div></div>${btn('Tayyor', 'check', 'p', 'data-ok')}`,
          { onMount: (s, close) => {
            s.querySelectorAll('[data-dr]').forEach(b => b.onclick = () => { const [a, c] = b.dataset.dr.split('|'); draft.from = a; draft.to = c; close(); paint(); });
            s.querySelector('[data-ok]').onclick = () => { draft.from = s.querySelector('#df').value; draft.to = s.querySelector('#dt').value; close(); paint(); };
          } });
        };
        root.querySelector('[data-rs]').onclick = () => { for (const k of ['manager', 'source', 'type', 'reason']) draft[k] = []; draft.from = ''; draft.to = ''; draft.q = ''; root.querySelector('#fq').value = ''; paint(); };
        root.querySelector('[data-ok]').onclick = () => { keepQ(); setF(draft); go('/leads?' + new URLSearchParams({ c: course, st: stage }).toString()); };
      };
      bind();
    }
  };
});

// ── Lidlar ro'yxati ─────────────────────────────────────────────────────────
route('/leads', async ({ q }) => {
  if (!can('leads.view')) return { html: tophead('Lidlar') + empty("Lidlarni ko'rishga ruxsat yo'q", 'lock') };
  // v3 (2026-12-12): sotuv / ROP / admin — yangi ixcham ro'yxat (desktop bilan bir xil birlashgan ustunlar)
  { const V3 = await import('./leadsV3.js'); if (V3.useV3Leads()) return V3.leadsV3(); }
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
  const fOn = ['manager', 'type', 'reason', 'source'].some(k => f[k]?.length) || Boolean(f.q || f.from || f.to);
  const todayNew = (col.items || []).filter(i => dateLabel(i.createdAt).includes(':')).length;
  const pillS = on => `white-space:nowrap;padding:7px 11px;min-height:40px;display:inline-flex;align-items:center;box-sizing:border-box;border-radius:12px;font-size:12px;font-weight:700;background:${on ? C.navy : 'rgba(255,255,255,.7)'};color:${on ? '#fff' : '#33415C'};flex-shrink:0`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">
    ${wirehead('Lidlar', stage === 'yangi-lidlar' ? `Bugun · ${todayNew} ta yangi` : "Sotuv bo'limi", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div data-pills style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${cols.map(x => `<button type="button" data-st="${esc(x.id)}" data-n="${x.count}" style="${pillS(x.id === stage)}">${esc(x.label)} ${x.count}</button>`).join('')}</div>
    <div style="display:flex;gap:8px"><button type="button" class="g" data-course style="flex:1;text-align:left;padding:10px 12px;border-radius:14px;font-size:13px;color:#33415C">Kurs: ${esc(courseLabel(course).replace(/ tili$/, ''))} · ${course ? (cc[course] || 0) : ccTotal} ▾</button><button type="button" class="g" data-flt style="padding:10px 14px;border-radius:14px;font-size:13px;font-weight:700;color:${fOn ? C.brand : C.navy}">Filtr</button></div>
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
      el.querySelector('[data-flt]').onclick = () => go('/leads/filter?' + new URLSearchParams({ c: course, st: stage }).toString());
      el.querySelector('#ll').addEventListener('click', e => {
        const a = e.target.closest('a[href^="#/lead/"]'); if (!a) return;
        const it = items.find(x => x.id === a.closest('[data-id]')?.dataset.id); if (!it) return;
        e.preventDefault(); leadDetailSheet(it);
      });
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
