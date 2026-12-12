// Sotuv: lidlar, lid kartasi, reyting, reja, skriptlar, qarzdorlar, maktablar
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, monthKey, monthName, debounce, loadState, iso, confirmSheet } from '../core.js';
import { subhead, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, bar, kv, chev, iconbtn, soon, mtile } from '../ui.js';

export const LANGS = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Homework'], ['programming', 'Dasturlash']];
const EN = [['yangi-lidlar', 'Yangi lidlar'], ['boglanishga-urinilmoqda', "Urinilmoqda"], ['malumot-berildi', "Bog'lanildi"], ['level-testga-yozildi', 'Tashrifga yozildi'], ['kelmadi', 'Kelmadi'], ['test-topshirdi', 'Test topshirdi'], ['yonalish-tanlandi', "Yo'nalish tanlandi"], ['sinov-darsida', 'Sinov darsida'], ['qaror-jarayonida', 'Qaror jarayonida'], ['tolov-jarayonida', "To'lov jarayonida"], ['tolov-yopildi', "To'lov yopildi"], ['muvaffaqiyatsiz-sotuv', 'Muvaffaqiyatsiz sotuv'], ['sifatsiz-lidlar', 'Sifatsiz lid']];
const PMT = [['yangi-lidlar', 'Yangi lidlar'], ['boglanishga-urinilmoqda', "Urinilmoqda"], ['boglanildi', "Aloqa o'rnatildi / Saralandi"], ['testga-yozildi', 'Testga yozildi'], ['testga-kelmadi', 'Testga kelmadi'], ['test-topshirdi', 'Test topshirdi'], ['sinov-darsida', 'Sinov darsida'], ['qaror-jarayonida', 'Qaror jarayonida'], ['tolov-kutilyapti', "To'lov kutilyapti"], ['tolov-jarayonida', "To'lov jarayonida"], ['tolov-yopildi', "To'lov yopildi"], ['muvaffaqiyatsiz-sotuv', 'Muvaffaqiyatsiz sotuv'], ['sifatsiz-lidlar', 'Sifatsiz lid']];
export const COLS = lang => lang === 'pmt' ? PMT : EN;
const ALL_LABELS = Object.fromEntries([...EN, ...PMT, ['boglanildi', "Aloqa o'rnatildi"], ['qaror-tolov', "Qaror/To'lov"], ['new', 'Yangi lid']]);
export const stLabel = s => ALL_LABELS[s] || s || '—';
export const ST_COLOR = s => ({ 'yangi-lidlar': [C.brand, T.brand], 'tolov-yopildi': [C.ok, T.ok], 'tolov-jarayonida': [C.warn, T.warn], 'tolov-kutilyapti': [C.warn, T.warn], 'qaror-jarayonida': ['#C2410C', 'rgba(234,88,12,0.12)'], 'sinov-darsida': ['#166534', 'rgba(22,163,74,0.12)'], 'muvaffaqiyatsiz-sotuv': [C.bad, T.bad], 'sifatsiz-lidlar': [C.muted, T.grey], 'kelmadi': ['#9F1239', 'rgba(225,29,72,0.10)'], 'testga-kelmadi': ['#9F1239', 'rgba(225,29,72,0.10)'] }[s] || ['#1D3E7D', 'rgba(53,104,196,0.12)']);
export const stPill = s => { const [c, b] = ST_COLOR(s); return pill(stLabel(s), c, b); };

export const allLeads = () => Object.entries(store.state?.leads || {}).flatMap(([lang, arr]) => (arr || []).map(l => ({ ...l, language: l.language || lang })));
// Sotuv menejerlari — desktop (leadsV2 managers()) bilan bir manba: HR xodimlari (sotuv-menejeri), salesManagers jadvali qo'shimcha
export const managers = () => {
  const st = store.state || {}; const out = []; const seen = new Set();
  (st.hrEmployees || []).filter(e => /^sotuv[-_]menejeri$/.test(String(e.role || '')) && !e.archived && e.status !== 'inactive').forEach(e => { seen.add(e.id); out.push({ id: e.id, name: e.name, avatar: e.avatar || e.photo || '' }); });
  (st.salesManagers || []).forEach(m => { if (m?.id && !seen.has(m.id)) { seen.add(m.id); out.push(m); } });
  return out;
};
// Ism manbasi: salesManagers → hrEmployees (id/linkedManagerId) → lid ichidagi managerName (desktop bilan bir xil zanjir)
export const mgrName = id => {
  if (!id) return '';
  const st = store.state || {};
  const m = managers().find(x => x.id === id); if (m?.name) return m.name;
  const e = (st.hrEmployees || []).find(x => x.id === id || x.linkedManagerId === id || x.managerId === id);
  const en = e && (e.name || [e.firstName, e.lastName].filter(Boolean).join(' ')); if (en) return en;
  const u = (st.users || []).find(x => x.id === id || x.linkedManagerId === id); if (u?.name) return u.name;
  const l = allLeads().find(x => x.managerId === id && x.managerName); return l?.managerName || '';
};
export const myManagerId = () => store.user?.linkedManagerId || '';
const leadDate = l => l.createdAt || l.date;
const inMonth = (v, mk = monthKey()) => { if (!v) return false; const d = new Date(v); return !isNaN(d) && iso(d).slice(0, 7) === mk; };
export const closedAmount = l => Number(l.paymentClosedSurvey?.actualAmount ?? l.paymentClosedSurvey?.totalAmount ?? l.paymentSurvey?.paidAmount ?? 0) || 0;
const closedDate = l => l.paymentClosedSurvey?.closedDate || l.closedDate || l.updatedAt;

export async function saveLead(lang, lead) {
  const r = await api(`/api/leads/${encodeURIComponent(lead.id)}`, { method: 'PATCH', body: { language: lang, lead } });
  const saved = r.lead || lead;
  const L = store.state.leads; for (const k of Object.keys(L)) L[k] = (L[k] || []).filter(x => x.id !== saved.id);
  (L[lang] ||= []).unshift(saved);
  return saved;
}

// Menejerlar bo'yicha statistika (sotuv menejeri uchun server PII'siz salesLeadStats beradi)
export function mgrStats(mk = monthKey(), from = '') {
  const inP = (v, m) => from ? (v && iso(new Date(v)) >= from) : inMonth(v, m);
  const src = store.state.salesLeadStats || allLeads();
  const by = {};
  for (const m of managers()) by[m.id] = { id: m.id, name: m.name, avatar: m.avatar || '', leads: 0, deals: 0, sum: 0 };
  // Oy kesimi — D-R1 desktop bilan bir manba/formula (js/salesMonth.js)
  if (!from && self.MAVR_SALES_MONTH) {
    const ids = new Set([...Object.keys(by), ...src.map(l => l.managerId).filter(Boolean)]);
    for (const id of ids) { const r = self.MAVR_SALES_MONTH.monthSales(src, id, mk); by[id] = { ...(by[id] || { id, name: mgrName(id) || 'Menejer', avatar: '' }), ...r }; }
    return Object.values(by).sort((a, b) => b.sum - a.sum || b.deals - a.deals);
  }
  for (const l of src) {
    const id = l.managerId; if (!id) continue;
    const b = by[id] ||= { id, name: mgrName(id) || 'Menejer', leads: 0, deals: 0, sum: 0 };
    if (inP(l.createdAt || l.date, mk)) b.leads++;
    if (l.status === 'tolov-yopildi' && inP(closedDate(l), mk)) { b.deals++; b.sum += closedAmount(l); }
  }
  return Object.values(by).sort((a, b) => b.sum - a.sum || b.deals - a.deals);
}

// ── Lidlar ro'yxati ─────────────────────────────────────────────────────────
route('/leads', async ({ q }) => {
  const lang = q.lang || localStorage.getItem('jm_lang') || 'english';
  const stage = q.st || 'yangi-lidlar';
  const term = (q.s || '').toLowerCase();
  const list = (store.state.leads?.[lang] || []).slice().sort((a, b) => new Date(leadDate(b) || 0) - new Date(leadDate(a) || 0));
  const counts = {}; list.forEach(l => counts[l.status] = (counts[l.status] || 0) + 1);
  const cols = COLS(lang);
  // CRM bilan bir xil birlashgan bosqichlar: Urinilmoqda (Oldi/Olmadi), Tashrif (Kutilmoqda/Keldi/Kelmadi)
  const GR = { aloqa: ['Urinilmoqda', [['oldi', 'Oldi', ['malumot-berildi', 'boglanildi']], ['olmadi', 'Olmadi', ['boglanishga-urinilmoqda']]]],
    tashrif: ['Tashrif', [['kutil', 'Kutilmoqda', ['level-testga-yozildi', 'testga-yozildi']], ['keldi', 'Keldi', ['yonalish-tanlandi', 'test-topshirdi']], ['kelmadi', 'Kelmadi', ['kelmadi', 'testga-kelmadi']]]],
    tolov: ["To'lov", [['qarz', 'Qarzdor', ['tolov-jarayonida', 'tolov-kutilyapti'], l => !(Number(l.paymentSurvey?.paidAmount) > 0)], ['qisman', 'Qisman', ['tolov-jarayonida'], l => Number(l.paymentSurvey?.paidAmount) > 0], ['toliq', "To'liq", ['tolov-yopildi']]]],
    qarorda: ['Qarorda', [['oyl', "O'ylayotganlar", ['qaror-jarayonida']], ['sinov', 'Sinov darsida', ['sinov-darsida']]]] };
  const grStatuses = g => [...new Set(GR[g][1].flatMap(x => x[2]))];
  const grOf = st => Object.keys(GR).find(g => grStatuses(g).includes(st));
  const ph = q.ph || '';
  const cnt = sts => sts.reduce((a, x) => a + (counts[x] || 0), 0);
  let shown = GR[stage] ? list.filter(l => { const part = GR[stage][1].find(x => x[0] === ph); return (part ? part[2] : grStatuses(stage)).includes(l.status) && (!part || !part[3] || part[3](l)); }) : stage === 'all' ? list.filter(l => !['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar', 'tolov-yopildi'].includes(l.status)) : list.filter(l => l.status === stage);
  const F = await import('./leadflow.js');
  const fOn = Object.values(F.leadFilter()).some(v => Array.isArray(v) ? v.length : v);
  shown = F.applyFilter(shown);
  if (term) shown = list.filter(l => (l.name || '').toLowerCase().includes(term) || String(l.phone || '').replace(/\D/g, '').includes(term.replace(/\D/g, '') || '§'));
  const canAdd = ['admin', 'rop', 'sales'].includes(store.cab);
  const LC = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Vazifaga yordam'], ['programming', 'Dasturlash']];
  const html = `
    ${tophead('Lidlar', "Sotuv bo'limi", `${iconbtn('filter', 'Filtr', '', fOn, 'data-flt')}${canAdd ? iconbtn('plus', "Lid qo'shish", '#/leads/new?lang=' + lang) : ''}`)}
    ${chips(LC, lang, 'lc')}
    ${chips((() => { const seen = new Set(); return cols.flatMap(([id, l]) => { const g = grOf(id); if (!g) return [[id, `${l} · ${counts[id] || 0}`]]; if (seen.has(g)) return []; seen.add(g); return [[g, `${GR[g][0]} · ${cnt(grStatuses(g))}`]]; }); })(), grOf(stage) || stage, 'st')}
    ${GR[stage] ? chips([['', 'Hammasi'], ...GR[stage][1].map(([k, l, sts, pr]) => [k, `${l} · ${pr ? list.filter(x => sts.includes(x.status) && pr(x)).length : cnt(sts)}`])], ph, 'ph') : ''}
    ${search('Ism yoki telefon', q.s || '')}
    ${shown.length ? shown.slice(0, 150).map(leadCard).join('') : empty(term ? 'Hech narsa topilmadi' : "Bu bosqichda lid yo'q", 'rocket')}
    ${shown.length > 150 ? `<div class="empty">Yana ${shown.length - 150} ta — qidiruvdan foydalaning</div>` : ''}
    ${['admin', 'rop'].includes(store.cab) ? btn("Excel'dan import", 'file', 's sm', 'data-imp') : ''}`;
  return {
    html, mount(el) {
      const nav = p => go('/leads?' + new URLSearchParams({ lang, st: stage, ...p }).toString(), true);
      el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => nav({ st: b.dataset.st, s: '' }));
      el.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => nav({ ph: b.dataset.ph, s: '' }));
      el.querySelector('[data-search]').oninput = debounce(e => nav({ s: e.target.value }), 350);
      el.querySelector('[data-flt]').onclick = () => F.filterSheet();
      el.querySelector('[data-imp]') && (el.querySelector('[data-imp]').onclick = () => F.importSheet(lang));
      el.querySelectorAll('[data-lc]').forEach(b => b.onclick = () => { localStorage.setItem('jm_lang', b.dataset.lc); go('/leads?lang=' + b.dataset.lc, true); });
      el.querySelectorAll('a.card[href^="#/lead/"]').forEach(a => a.addEventListener('click', ev => { if (ev.target.closest('[data-sel]')) return; ev.preventDefault(); const l = list.find(x => '#/lead/' + encodeURIComponent(x.id) === a.getAttribute('href')); if (l) leadActionSheet(l); }));
      el.querySelectorAll('[data-sel]').forEach(b => b.onclick = ev => { ev.preventDefault(); ev.stopPropagation(); b.classList.toggle('on'); b.style.background = b.classList.contains('on') ? C.brand : ''; });
      if (el.querySelector('[data-lang]')) el.querySelector('[data-lang]').onclick = () => {
        const counts2 = Object.fromEntries(LANGS.map(([k]) => [k, (store.state.leads?.[k] || []).length]));
        sheet(`<h3>Yo'nalish</h3>${LANGS.filter(([k]) => counts2[k] || ['english', 'russian', 'pmt'].includes(k)).map(([k, l]) => `<button class="opt ${k === lang ? 'on' : ''}" data-l="${k}"><span style="flex:1">${esc(l)}</span><span>${counts2[k]}</span></button>`).join('')}`,
          { onMount: (s, close) => s.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { localStorage.setItem('jm_lang', b.dataset.l); close(); go('/leads?lang=' + b.dataset.l, true); }) });
      };
    }
  };
});

export function leadActionSheet(l) {
  const lang = l.language || 'english'; const canEdit = ['admin', 'rop', 'sales'].includes(store.cab); const id = l.id;
  const items = [
    ['admin', 'rop'].includes(store.cab) ? ['users', 'Menejer biriktirish', 'asg', C.brand, T.brand] : null,
    canEdit ? ['flag', "Boshqa bosqichga o'tkazish", 'stg', C.vio, T.vio] : null,
    ['sms', 'SMS xabar yuborish', 'sms', C.ok, T.ok],
    ['send', 'Telegramdan xabar yozish', 'tg', '#0088CC', 'rgba(0,136,204,0.12)'],
    canEdit ? ['send', "Boshqa bo'limga o'tkazish", 'dep', C.warn, T.warn] : null,
    ['chat', `Izohlar (${(l.comments || []).length})`, '#/lead/' + encodeURIComponent(id) + '/comments', C.brand, T.brand],
    canEdit ? ['bell', 'Eslatma', 'rem', C.warn, T.warn] : null,
    ['mic', "Qo'ng'iroq yozuvlari", '#/lead/' + encodeURIComponent(id) + '/calls', C.vio, T.vio],
    store.cab === 'admin' && !l.activeStudentId && !['tolov-jarayonida', 'tolov-yopildi'].includes(l.status) ? ['x', "Lidni o'chirish", 'del', C.bad, T.bad] : null
  ].filter(Boolean);
  sheet(`<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;min-width:0"><h3 style="margin:0">${esc(l.name || 'Lid')}</h3><div style="font-size:13px;color:${C.muted}">${esc(stLabel(l.status))} · ${esc(l.source || 'Organik')}</div></div><button type="button" class="ib g" data-x aria-label="Yopish" style="width:36px;height:36px">${svg('x', 16)}</button></div>
    <div style="display:flex;flex-direction:column;background:rgba(255,255,255,.85);border-radius:20px;padding:4px 14px">${items.map(([ic, t, a, c, b]) => row(tile(ic, c, b, 36), t, '', chev(), a.startsWith('#') ? a : '', a.startsWith('#') ? '' : `data-la="${a}"`)).join('')}</div>`, {
    onMount: (s2, close) => { s2.querySelector('[data-x]').onclick = close; s2.querySelectorAll('a.row').forEach(x => x.addEventListener('click', () => close()));
      s2.querySelectorAll('[data-la]').forEach(x => x.onclick = async () => { const a = x.dataset.la; close(); const F = await import('./leadflow.js');
        if (a === 'stg') return stageSheet(l);
        if (a === 'dep') return sheet(`<h3>Boshqa bo'limga o'tkazish</h3>${LANGS.filter(([k]) => k !== lang).map(([k, t]) => `<button type="button" class="opt" data-d="${k}">${esc(t)}</button>`).join('')}`, { onMount: (s3, c3) => s3.querySelectorAll('[data-d]').forEach(y => y.onclick = async () => { try { await saveLead(y.dataset.d, { ...l, language: y.dataset.d }); c3(); toast("O'tkazildi"); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); } }) });
        if (a === 'del') { if (!(await confirmSheet("Lidni o'chirish", `${l.name || 'Lid'} arxivga o'tkaziladi. Arxivdan qayta tiklash mumkin.`, "O'chirish", true))) return;
          try { await api(`/api/leads/${encodeURIComponent(l.id)}`, { method: 'DELETE' }); for (const k of Object.keys(store.state.leads || {})) store.state.leads[k] = (store.state.leads[k] || []).filter(z => z.id !== l.id); toast("O'chirildi"); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); } return; }
        ({ tg: F.telegramSheet, sms: F.smsSheet, rem: F.reminderSheet, asg: F.assignSheet })[a]?.(l); }); } });
}
// 2026-12-07: kurs yorlig'i — CRM doskasi bilan bir xil ranglar (sig'masa «…»)
const COURSE_CHIP = { english: ['Ingliz', '#1D4ED8', 'rgba(29,78,216,0.10)'], german: ['Nemis', '#B45309', 'rgba(217,119,6,0.13)'], korean: ['Koreys', '#BE185D', 'rgba(219,39,119,0.10)'], pmt: ['PMT', '#047857', 'rgba(5,150,105,0.11)'], russian: ['Rus', '#B91C1C', 'rgba(220,38,38,0.09)'] };
const COURSE_NAME = { math: 'Matematika', native: 'Ona tili', homework: 'Vazifaga yordam', programming: 'Dasturlash' };
function courseChip(lang) {
  if (!lang) return '';
  const c = COURSE_CHIP[lang] || [COURSE_NAME[lang] || lang, '#33415C', 'rgba(22,35,59,0.07)'];
  return `<span style="height:24px;padding:0 9px;border-radius:12px;background:${c[2]};color:${c[1]};font-size:12px;font-weight:700;display:inline-block;line-height:24px;box-sizing:border-box;max-width:72px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex:none">${esc(c[0])}</span>`;
}
function leadCard(l) {
  const ph = String(l.phone || '').replace(/\D/g, ''); const pm = ph.length >= 12 ? `+${ph.slice(0, 3)} ${ph.slice(3, 5)} ••• ${ph.slice(-4, -2)} ${ph.slice(-2)}` : phoneMask(l.phone);
  const rem = (l.reminders || []).length || (l.reminderAt ? 1 : 0); const m = mgrName(l.managerId);
  const tag = [l.school, l.grade ? `${l.grade}${/sinf/.test(l.grade) ? '' : '-sinf'}` : ''].filter(Boolean).join(' · ');
  const ic = (n, v) => `<span style="display:flex;align-items:center;gap:4px">${svg(n, 15)}${v}</span>`;
  return `<a href="#/lead/${encodeURIComponent(l.id)}" class="card g" style="padding:12px 14px;gap:8px;color:${C.navy}">
    <div style="display:flex;align-items:flex-start;gap:10px"><span data-sel style="width:18px;height:18px;border-radius:5px;border:2px solid rgba(22,35,59,.25);flex:none;margin-top:2px"></span><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">${esc(l.name || 'Ismsiz')}</div><div style="font-size:12px;color:${C.muted}">${esc(String(leadDate(l) || '').slice(0, 10))}</div></div>
      <span style="position:relative;color:${C.muted};display:flex">${svg('bell', 18)}${rem ? `<span style="position:absolute;top:-5px;right:-6px;min-width:16px;height:16px;border-radius:8px;background:${C.bad};color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center">${rem}</span>` : ''}</span><span style="color:${C.muted};display:flex">${svg('grid', 18)}</span></div>
    <div style="display:flex;align-items:center;gap:6px;font-size:13px">${svg('phone', 14)}${esc(pm)}</div>
    <div style="display:flex;gap:6px;min-width:0">${courseChip(l.language)}${l.englishDirection?.direction ? `<span style="height:24px;padding:0 9px;border-radius:12px;background:rgba(22,35,59,.07);color:#33415C;font-size:12px;font-weight:700;display:inline-block;line-height:24px;max-width:110px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;flex:none">${esc(({ '2+6 loyihasi': '2+6', "Naqd to'lovchi": 'Naqd', 'Kelajak kasblari': 'Kasblar' })[l.englishDirection.direction] || l.englishDirection.direction)}</span>` : ''}${tag ? `<span style="height:24px;padding:0 10px;border-radius:12px;background:rgba(39,81,159,.1);color:${C.brand};font-size:12px;font-weight:600;display:flex;align-items:center;min-width:0;overflow:hidden;white-space:nowrap;text-overflow:ellipsis">${esc(tag)}</span>` : ''}</div>
    <div style="display:flex;align-items:center;gap:12px;font-size:12.5px;color:${C.muted}">${m ? avatar(m, 26) : ''}${ic('chat', (l.comments || []).length)}${ic('mic', l.recordingsCount ?? l.callCount ?? 0)}<span style="margin-left:auto">${esc(l.source || 'Organik')}</span></div></a>`;
}
function leadRow(l) {
  const m = mgrName(l.managerId);
  return row(avatar(l.name, 42, { bg: 'linear-gradient(135deg,#5EC8F2,#3568C4)' }), l.name || 'Ismsiz',
    `${phoneMask(l.phone)} · ${l.source || 'Organik'}${m && store.cab !== 'sales' ? ' · ' + m : ''}`,
    `<div style="display:flex;flex-direction:column;align-items:flex-end;gap:4px">${stPill(l.status)}<span style="font-size:11.5px;color:${C.muted}">${dateLabel(leadDate(l))}</span></div>`,
    `#/lead/${encodeURIComponent(l.id)}`);
}

// ── Lid kartasi ─────────────────────────────────────────────────────────────
const findLead = id => allLeads().find(l => l.id === id);
route('/lead/:id', async ({ id }) => {
  const l = findLead(id);
  if (!l) return { html: backhead('Lid') + empty('Lid topilmadi yoki sizga tegishli emas'), nobar: true };
  // v3 (2026-12-12): sotuv / ROP / admin — yangi lid kartasi (kanvas N3-Lid*)
  { const V3 = await import('./leadsV3.js');
    if (V3.useV3Leads()) return V3.leadV3(l, { onStage: x => stageSheet(x), saveComment: async text => {
      const c = { id: 'c' + Date.now(), text, author: store.user.name, createdAt: new Date().toISOString() };
      await saveLead(l.language, { ...l, comments: [...(l.comments || []), c] }); toast('Izoh saqlandi'); dispatchEvent(new HashChangeEvent('hashchange'));
    } }); }
  const lang = l.language;
  const tel = String(l.phone || '').replace(/[^\d+]/g, '');
  const comments = (l.comments || []).slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  const canEdit = ['admin', 'rop', 'sales'].includes(store.cab);
  const pay = l.paymentClosedSurvey || l.paymentSurvey;
  const html = `
    ${backhead('Lid', canEdit ? iconbtn('note', 'Tahrirlash', `#/lead/${encodeURIComponent(id)}/edit`) : '')}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${avatar(l.name, 56, { bg: 'linear-gradient(135deg,#5EC8F2,#3568C4)' })}<div style="flex:1;min-width:0"><div style="font-size:19px;font-weight:700">${esc(l.name)}</div><div style="font-size:13px;color:${C.muted}">${esc(LANGS.find(x => x[0] === lang)?.[1] || lang)} · ${esc(l.source || 'Organik')}</div></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${stPill(l.status)}${l.managerId ? pill(mgrName(l.managerId) || 'Menejer', C.muted, T.grey) : pill('Biriktirilmagan', C.warn, T.warn)}</div>
      <div class="grid3">
        <a class="btn s sm" href="tel:${esc(tel)}" style="width:100%">${svg('phone', 16)}Qo'ng'iroq</a>
        <button type="button" class="btn s sm" data-act="tg" style="width:100%">${svg('send', 16)}Telegram</button>
        <button type="button" class="btn s sm" data-act="sms" style="width:100%">${svg('sms', 16)}SMS</button>
      </div>`, '', 'gap:12px')}
    ${canEdit ? btn("Bosqichni o'zgartirish", 'right', 'p', 'data-stage') : ''}
    ${card(sect('Lid — amallar') + [
      ['admin', 'rop'].includes(store.cab) ? ['users', 'Menejer biriktirish', 'asg', C.brand, T.brand] : null,
      canEdit ? ['right', "Boshqa bosqichga o'tkazish", 'stg', C.vio, T.vio] : null,
      ['sms', 'SMS xabar yuborish', 'sms', C.ok, T.ok],
      ['send', 'Telegramdan xabar yozish', 'tg', '#0088CC', 'rgba(0,136,204,0.12)'],
      canEdit ? ['globe', "Boshqa bo'limga o'tkazish", 'dep', C.warn, T.warn] : null,
      ['chat', `Izohlar (${comments.length})`, '#/lead/' + encodeURIComponent(id) + '/comments', C.brand, T.brand],
      canEdit ? ['bell', 'Eslatma', 'rem', C.bad, T.bad] : null,
      ['mic', "Qo'ng'iroq yozuvlari", '#/lead/' + encodeURIComponent(id) + '/calls', C.vio, T.vio],
      canEdit && l.status === 'sinov-darsida' ? ['cal', "Sinov darsini ko'chirish", 'mv', C.ok, T.ok] : null,
      ['file', "Ulangan so'rovnoma", '#/lead/' + encodeURIComponent(id) + '/survey', C.warn, T.warn],
      store.cab === 'admin' && !l.activeStudentId && !['tolov-jarayonida', 'tolov-yopildi'].includes(l.status) ? ['x', "Lidni o'chirish", 'del', C.bad, T.bad] : null
    ].filter(Boolean).map(([ic, t, a, c, b]) => row(tile(ic, c, b, 36), t, '', chev(), a.startsWith('#') ? a : '', a.startsWith('#') ? '' : `data-act="${a}"`)).join(''), 'tight')}
    ${card(sect("Ma'lumotlar") + kv('Telefon', phoneMask(l.phone)) + (l.phone2 ? kv('2-telefon', phoneMask(l.phone2)) : '') + kv('Kelgan sana', dateLabel(leadDate(l))) + kv('Turi', l.leadType === 'target' ? 'Target (reklama)' : l.leadType === 'promo' ? 'Promo' : 'Organik')
      + (l.pmtInfo?.school ? kv('Maktab', l.pmtInfo.institutionType === 'none' ? `Maktabda o'qimaydi · ${l.pmtInfo.school}` : l.pmtInfo.school) : '') + (l.pmtInfo?.grade ? kv('Sinf', l.pmtInfo.grade) : '')
      + (pay ? kv("To'lov", `${fmt(pay.actualAmount ?? pay.paidAmount ?? 0)} / ${fmt(pay.totalAmount || 0)}`, C.ok) : ''), '', 'gap:8px')}
    ${card(sect('Izohlar', canEdit ? "Qo'shish" : '', '', 'data-cm') + (comments.length ? comments.slice(0, 30).map(c => `<div style="padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07)"><div style="display:flex;justify-content:space-between;gap:8px;font-size:12px;color:${C.muted}"><b style="color:${C.navy}">${esc(c.author || '—')}</b><span>${dateLabel(c.createdAt)}</span></div><div style="font-size:14px;margin-top:3px;line-height:1.45;white-space:pre-wrap">${esc(c.text || '')}</div></div>`).join('') : `<div style="font-size:13px;color:${C.muted}">Hali izoh yo'q</div>`), '', 'gap:4px')}
    ${l.attachments?.length ? card(sect('Fayllar va yozuvlar') + l.attachments.slice(0, 10).map(a => row(tile('file', C.brand, T.brand, 34), String(a.name || a.url || a).split('/').pop(), '', chev(), String(a.url || a))).join(''), 'tight') : ''}`;
  return {
    html, nobar: true, mount(el) {
      el.querySelector('[data-stage]') && (el.querySelector('[data-stage]').onclick = () => stageSheet(l));
      el.querySelectorAll('[data-act]').forEach(b => b.onclick = async e => { e.preventDefault(); const F = await import('./leadflow.js');
        if (b.dataset.act === 'stg') return stageSheet(l);
        if (b.dataset.act === 'dep') return sheet(`<h3>Boshqa bo'limga o'tkazish</h3>${LANGS.filter(([k]) => k !== lang).map(([k, t]) => `<button type="button" class="opt" data-d="${k}">${esc(t)}</button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-d]').forEach(x => x.onclick = async () => { try { await saveLead(x.dataset.d, { ...l, language: x.dataset.d }); close(); toast("O'tkazildi"); go('/leads?lang=' + x.dataset.d); } catch (err) { toast(err.message, true); } }) });
        if (b.dataset.act === 'del') { if (!(await confirmSheet("Lidni o'chirish", `${l.name || 'Lid'} arxivga o'tkaziladi. Arxivdan qayta tiklash mumkin.`, "O'chirish", true))) return;
          try { await api(`/api/leads/${encodeURIComponent(l.id)}`, { method: 'DELETE' }); for (const k of Object.keys(store.state.leads || {})) store.state.leads[k] = (store.state.leads[k] || []).filter(x => x.id !== l.id); toast("O'chirildi"); go('/leads?lang=' + lang); } catch (err) { toast(err.message, true); } return; }
        ({ tg: F.telegramSheet, sms: F.smsSheet, rem: F.reminderSheet, asg: F.assignSheet, mv: F.trialMove })[b.dataset.act]?.(l); });
      el.querySelector('[data-cm]') && (el.querySelector('[data-cm]').onclick = () => {
        sheet(`<h3>Izoh qo'shish</h3>${area('Izoh', 'id="cmt" rows="4" placeholder="Masalan: ertaga 15:00 da qayta qo\'ng\'iroq"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, {
          onMount: (s, close) => s.querySelector('[data-ok]').onclick = async () => {
            const text = s.querySelector('#cmt').value.trim(); if (!text) return;
            const c = { id: 'c' + Date.now(), text, author: store.user.name, createdAt: new Date().toISOString() };
            try { await saveLead(lang, { ...l, comments: [...(l.comments || []), c] }); close(); toast('Izoh saqlandi'); go(`/lead/${encodeURIComponent(id)}`, true); dispatchEvent(new HashChangeEvent('hashchange')); }
            catch (e) { toast(e.message, true); }
          }
        });
      });
    }
  };
});

// V2: bosqichlar Yangi/Urinilmoqda/Tashrifga yozildi/Bekor (leadsV2.js)
async function stageSheet(l) {
  const V = await import('./leadsV2.js');
  return V.stageSheetV2(l);
}
// ── Yangi lid / tahrirlash ──────────────────────────────────────────────────
function leadForm(l, lang) {
  const mgrs = managers();
  return `${field('Ism familiya', 'id="nm" required', l?.name || '')}
    ${field('Telefon', 'id="ph" inputmode="tel" placeholder="+998"', l?.phone || '')}
    ${field("Qo'shimcha telefon", 'id="ph2" inputmode="tel"', l?.phone2 || '')}
    ${select("Yo'nalish", LANGS, l?.language || lang, 'id="lg"')}
    ${select('Lid turi', [['organic', 'Organik'], ['target', 'Target (reklama)'], ['promo', 'Promo']], l?.leadType || 'organic', 'id="lt"')}
    ${store.cab !== 'sales' ? select('Sotuv menejeri', [['', 'Biriktirilmagan'], ...mgrs.map(m => [m.id, m.name])], l?.managerId || '', 'id="mg"') : ''}`;
}
route('/leads/new', async ({ q }) => ({
  nobar: true, html: `${backhead('Yangi lid')}${card(leadForm(null, q.lang || 'english'), '', 'gap:12px')}${btn("Lid qo'shish", 'plus', 'p', 'data-ok')}`,
  mount(el) {
    el.querySelector('[data-ok]').onclick = async () => {
      const name = el.querySelector('#nm').value.trim(); if (!name) return toast('Ismni kiriting', true);
      const lang = el.querySelector('#lg').value, lt = el.querySelector('#lt').value;
      const mg = store.cab === 'sales' ? myManagerId() : (el.querySelector('#mg')?.value || '');
      const now = new Date().toISOString();
      const lead = { id: 'l' + Date.now(), name, phone: el.querySelector('#ph').value.trim(), phone2: el.querySelector('#ph2').value.trim(), managerId: mg,
        source: lt === 'target' ? 'Target (reklama)' : lt === 'promo' ? 'Promo' : 'Organik', leadType: lt, status: 'yangi-lidlar', comments: [], attachments: [], managerPhoto: null,
        createdAt: now, slaStageEnteredAt: now, managerAssignedAt: mg ? now : null, date: new Date().toLocaleDateString('uz-UZ') };
      try { const s = await saveLead(lang, lead); toast("Lid qo'shildi"); go(`/lead/${encodeURIComponent(s.id)}`, true); } catch (e) { toast(e.message, true); }
    };
  }
}));
route('/lead/:id/edit', async ({ id }) => {
  const l = findLead(id); if (!l) return '/leads';
  return { nobar: true, html: `${backhead('Lidni tahrirlash')}${card(leadForm(l, l.language), '', 'gap:12px')}${btn('Saqlash', 'check', 'p', 'data-ok')}`,
    mount(el) {
      el.querySelector('[data-ok]').onclick = async () => {
        const lang = el.querySelector('#lg').value, lt = el.querySelector('#lt').value;
        const patch = { name: el.querySelector('#nm').value.trim() || l.name, phone: el.querySelector('#ph').value.trim(), phone2: el.querySelector('#ph2').value.trim(), leadType: lt,
          source: lt === 'target' ? 'Target (reklama)' : lt === 'promo' ? 'Promo' : 'Organik' };
        if (store.cab !== 'sales') { const mg = el.querySelector('#mg').value; if (mg !== l.managerId) { patch.managerId = mg; patch.managerAssignedAt = new Date().toISOString(); } }
        try { await saveLead(lang, { ...l, ...patch }); toast('Saqlandi'); history.back(); } catch (e) { toast(e.message, true); }
      };
    } };
});

// ── Reyting ─────────────────────────────────────────────────────────────────
route('/rating', async ({ q }) => {
  const mk = monthKey(); const per = q.p || 'm'; const view = 'res'; // Bonus («Merralar») ko'rinishi olib tashlandi
  const d0 = new Date(); const from = per === 'd' ? iso(d0) : per === 'w' ? iso(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - ((d0.getDay() + 6) % 7))) : '';
  const by = q.s === 'sum' ? 'sum' : 'deals'; // kanvas J-SalesRating: «Aylanma ▾» — saralash mezoni
  const st = mgrStats(mk, from).sort((a, b) => by === 'sum' ? (b.sum - a.sum || b.deals - a.deals) : (b.deals - a.deals || b.sum - a.sum || b.leads - a.leads));
  const short = n => { const p = String(n || '').split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : p[0]; };
  const top = st.slice(0, 3); const colors = ['#F59E0B', '#94A3B8', '#EA580C'];
  const order = top.length === 3 ? [top[1], top[0], top[2]] : top;
  const pod = order.map(m => { const place = top.indexOf(m); const h = [190, 150, 130][place];
    return `<div style="flex:1;border-radius:22px 22px 14px 14px;padding:12px 6px;background:linear-gradient(180deg,${colors[place]}cc,${colors[place]}55);border:1px solid rgba(255,255,255,.28);box-shadow:inset 0 1px 0 rgba(255,255,255,.4),0 14px 30px rgba(0,0,0,.25);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);color:#fff;display:flex;flex-direction:column;align-items:center;gap:5px;text-align:center;min-height:${h}px;justify-content:flex-end" class="rise"><div style="font-size:22px;line-height:1">${['🥇', '🥈', '🥉'][place]}</div>${avatar(m.name, 44, { src: m.avatar })}<div style="font-size:12.5px;font-weight:700;line-height:1.2">${esc(short(m.name))}</div><div style="font-size:11px;opacity:.9">${m.deals} ta sotuv · ${m.leads} lid</div></div>`; }).join('');
  const plans = store.state.individualSalesPlans || {};
  const goal = id => { const y = plans[id] || {}; const p = y[mk] || y[Object.keys(y).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= mk).sort().pop()] || {}; const g = Number(p.dealsCount) || 0; return per === 'm' ? g : per === 'w' ? Math.ceil(g / 4) : Math.ceil(g / 26); };
  const me = myManagerId();
  const pctOf = m => { const g = goal(m.id); return g ? Math.min(999, Math.round(m.deals / g * 100)) : 0; };
  const rowR = (m, i) => { const g = goal(m.id), pc = pctOf(m), mine = m.id === me; const medal = ['#F5C451', '#CBD5E1', '#F0A06A'][i];
    return `<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:16px;${mine ? 'background:rgba(94,200,242,.18);border:1px solid rgba(94,200,242,.55)' : 'background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.10)'}">
      <b style="width:24px;height:24px;border-radius:12px;flex:none;display:grid;place-items:center;font-size:12px;${medal ? `background:${medal};color:#16233B` : 'color:rgba(255,255,255,.7)'}">${i + 1}</b>
      ${avatar(m.name, 34, { src: m.avatar })}
      <div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between;gap:8px"><span style="font-weight:700;font-size:13.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(short(m.name))}${mine ? ' · siz' : ''}</span><b style="font-size:13.5px;white-space:nowrap">${m.deals}<span style="opacity:.6;font-weight:600">/${g || '—'}</span></b></div>
        <div style="height:6px;border-radius:3px;background:rgba(255,255,255,.12);margin-top:6px;overflow:hidden"><i style="display:block;height:100%;width:${Math.min(100, pc)}%;border-radius:3px;background:${pc >= 100 ? 'linear-gradient(90deg,#34D399,#A7F3D0)' : 'linear-gradient(90deg,#F5C451,#FDE68A)'}"></i></div></div>
      <b style="width:42px;text-align:right;font-size:13px;color:${pc >= 100 ? '#6EE7B7' : '#FDE68A'}">${pc}%</b></div>`; };
  const table = `<div style="display:grid;gap:8px">${st.map(rowR).join('') || `<div style="opacity:.7;text-align:center;padding:16px">Menejerlar yo'q</div>`}</div>`;
  const myS = st.find(m => m.id === me); const myG = myS ? goal(me) : 0; const myPc = myS ? pctOf(myS) : 0; const myPlace = myS ? st.indexOf(myS) + 1 : 0;
  const left = Math.max(0, myG - (myS?.deals || 0));
  const motto = !myG ? 'Reja belgilanmagan' : left === 0 ? 'Reja bajarildi! Endi rekord sari 🚀' : myPc >= 70 ? `Marraga ${left} ta sotuv qoldi — oxirgi zarb!` : myPc >= 30 ? `Yana ${left} ta sotuv — siz uddalaysiz 💪` : `${left} ta sotuv sizni kutmoqda — bugundan boshlang!`;
  const R = 46, CIR = 2 * Math.PI * R;
  const heroMe = myS ? `<section style="border-radius:24px;padding:16px;display:flex;gap:14px;align-items:center;background:linear-gradient(135deg,rgba(39,81,159,.55),rgba(22,35,59,.55));border:1px solid rgba(255,255,255,.18);backdrop-filter:blur(18px);-webkit-backdrop-filter:blur(18px);box-shadow:inset 0 1px 0 rgba(255,255,255,.25),0 18px 40px rgba(0,0,0,.25)">
      <svg width="104" height="104" viewBox="0 0 104 104" style="flex:none"><circle cx="52" cy="52" r="${R}" fill="none" stroke="rgba(255,255,255,.14)" stroke-width="9"/><circle cx="52" cy="52" r="${R}" fill="none" stroke="url(#rg)" stroke-width="9" stroke-linecap="round" stroke-dasharray="${CIR}" stroke-dashoffset="${CIR * (1 - Math.min(100, myPc) / 100)}" transform="rotate(-90 52 52)"/><defs><linearGradient id="rg"><stop offset="0" stop-color="#F5C451"/><stop offset="1" stop-color="#5EC8F2"/></linearGradient></defs><text x="52" y="58" text-anchor="middle" font-size="22" font-weight="800" fill="#fff" font-family="Inter">${myPc}%</text></svg>
      <div style="min-width:0"><div style="font-size:12px;font-weight:700;letter-spacing:.5px;text-transform:uppercase;color:#9FD8F5">Mening natijam${myS.deals ? ` · ${myPlace}-o'rin` : ''}</div><div style="font-size:26px;font-weight:800;margin-top:2px">${myS.deals} <span style="font-size:15px;opacity:.7">/ ${myG || '—'} sotuv</span></div><div style="font-size:13px;margin-top:4px;color:#FDE68A;font-weight:600">${esc(motto)}</div></div></section>` : '';
  const tr = await api('/api/leads/teams').catch(() => ({ teams: {} }));
  const teams = Object.entries(tr.teams || {});
  const anyDeal = st.some(m => m.deals > 0);
  const MN = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const pseg = `<div class="g" style="display:flex;gap:2px;padding:4px;border-radius:13px">${[['d', 'Kunlik'], ['w', 'Haftalik'], ['m', 'Oylik']].map(([v, l]) => `<button type="button" data-p="${v}" style="padding:7px 10px;border-radius:10px;font-size:12px;font-weight:700;${per === v ? 'background:#16233B;color:#fff' : 'color:#33415C'}">${l}</button>`).join('')}</div>`;
  const sec = (t, inner) => `<section style="border-radius:22px;padding:14px;background:rgba(14,24,44,.45);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);box-shadow:inset 0 1px 0 rgba(255,255,255,.18)">${t ? `<b class="h" style="font-size:15px;display:block;margin-bottom:8px">${esc(t)}</b>` : ''}${inner}</section>`;
  const teamSec = teams.length ? sec('Jamoa', teams.map(([rop, ids]) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(255,255,255,.1);font-size:13px"><span>${esc(mgrName(rop) || 'ROP')} jamoasi<div style="font-size:11.5px;color:rgba(255,255,255,.65)">${esc(ids.map(id => String(mgrName(id) || '').split(/\s+/)[0]).filter(Boolean).slice(0, 3).join(' · '))}</div></span><b style="white-space:nowrap">${ids.length} menejer</b></div>`).join('')) : '';
  const html = `<div aria-hidden="true" style="position:fixed;inset:0;z-index:-1;background:#16233B url('/images/jamoa/v3/rating-bg.jpg') center bottom/cover no-repeat"></div><style>.rt-dark .sh .e{color:#9FD8F5!important}.rt-dark .sh h1{color:#fff!important}.rt-dark{color:#fff}.rt-dark .ib{color:#fff;background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.2)}</style><div class="rt-dark" style="display:flex;flex-direction:column;gap:14px">${subhead(`Sotuv bo'limi · ${MN[d0.getMonth()]}`, 'Reyting', '')}${heroMe}
    <div style="display:flex;gap:6px;align-items:center">${pseg}<button type="button" class="g" data-by style="flex:1;padding:10px 12px;border-radius:13px;font-size:12px;font-weight:700;color:#16233B;border:0;font-family:inherit;cursor:pointer">${by === 'sum' ? 'Aylanma' : 'Sotuvlar'} ▾</button></div>
    ${anyDeal || st.some(m => goal(m.id)) ? `${top.length && anyDeal ? `<div style="display:flex;gap:8px;align-items:flex-end">${pod}</div>` : ''}${sec('', table)}`
    : sec('', `<div style="text-align:center;padding:22px 8px"><div style="width:56px;height:56px;margin:0 auto 10px;border-radius:18px;background:rgba(245,196,81,.18);color:#F5C451;display:grid;place-items:center">${svg('trophy', 26)}</div><b style="font-size:15px">Hali sotuv yo'q</b><div style="font-size:12.5px;color:rgba(255,255,255,.75);margin-top:4px">Shu davrda birorta lid o'quvchiga aylantirilmagan. Birinchi sotuvdan keyin reyting shu yerda chiqadi.</div></div>`)}
    ${teamSec}</div>`;
  return { html, mount(el) { const nav = p => go('/rating?' + new URLSearchParams({ p: per, v: view, s: by, ...p }), true);
    el.querySelector('[data-by]').onclick = () => sheet(`<h3>Saralash</h3>${[['deals', 'Sotuvlar soni'], ['sum', 'Aylanma (soʻm)']].map(([v, l]) => `<button type="button" class="opt ${v === by ? 'on' : ''}" data-sb="${v}"><span style="flex:1">${l}</span></button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-sb]').forEach(b => b.onclick = () => { close(); nav({ s: b.dataset.sb }); }) });
    el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => nav({ p: b.dataset.p })); el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => nav({ v: b.dataset.v }));
  } };
});

// ── Sotuv rejasi ───────────────────────────────────────────────────────────
route('/plan', async ({ q }) => {
  const mode = q.v || (store.cab === 'sales' ? 'ind' : 'team');
  const mk = monthKey();
  const st = mgrStats(mk);
  const plans = store.state.individualSalesPlans || {};
  const planOf = id => { const y = plans[id] || {}; if (y[mk]) return y[mk]; const prior = Object.keys(y).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= mk).sort().pop(); return prior ? y[prior] : (typeof y.totalAmount === 'number' ? y : { totalAmount: 0, dealsCount: 0 }); };
  let body, planCalc = () => {};
  if (mode === 'ind') {
    const ids = store.cab === 'sales' ? [myManagerId()] : st.map(m => m.id);
    body = ids.map(id => { const s = st.find(m => m.id === id) || { name: mgrName(id), deals: 0, sum: 0 }; const p = planOf(id); const pct = p.totalAmount ? Math.round(s.sum / p.totalAmount * 100) : 0;
      return card(`<div style="display:flex;align-items:center;gap:10px">${avatar(s.name, 40)}<div style="flex:1"><div style="font-weight:700">${esc(s.name || 'Menejer')}</div><div style="font-size:12.5px;color:${C.muted}">${s.deals} / ${p.dealsCount || 0} sotuv</div></div><b style="font-size:18px;color:${pct >= 100 ? C.ok : C.brand}">${pct}%</b></div>${bar(pct, pct >= 100 ? C.ok : C.brand)}${kv('Reja', money(p.totalAmount || 0))}${kv('Fakt', money(s.sum), C.ok)}`, '', 'gap:8px'); }).join('') || empty("Reja belgilanmagan");
  } else if ((q.pf || 'plan') === 'plan') {
    const team = store.state.salesPlan || {};
    const lp = team.english || team || {};
    const P = { m: lp.managers || st.length || 12, l: lp.leadsPerDay || 15, d: lp.days || 30, c: lp.leadCost || 9500, a: lp.avgCheck || 1500000, k1: lp.convMin || 4.5, k2: lp.convAvg || 5, k3: lp.convMax || 5.5 };
    const per = q.per || 'all';
    const inp = (k, l) => `<label style="display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:${C.muted}">${l}<input data-pk="${k}" inputmode="decimal" value="${P[k] >= 1000 ? fmt(P[k]) : String(P[k]).replace('.', ',')}" style="height:40px;border-radius:12px;border:1px solid rgba(22,35,59,.1);background:rgba(255,255,255,.85);padding:0 10px;font-size:14px;font-weight:600;color:${C.navy};min-width:0;width:100%;box-sizing:border-box"></label>`;
    const chip = (v, l) => `<button type="button" data-per="${v}" style="flex:none;height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:600;white-space:nowrap;${per === v ? `background:${C.navy};color:#fff;border:1px solid ${C.navy}` : `background:rgba(255,255,255,.6);color:${C.navy};border:1px solid rgba(255,255,255,.9)`}">${l}</button>`;
    const tile = (k, l, ok) => `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px"><div style="font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${C.muted}">${l}</div><div data-o="${k}" style="font-size:19px;font-weight:800;margin-top:3px;color:${ok ? C.ok : C.navy}">—</div></div>`;
    body = `${seg([['plan', 'Plan'], ['fakt', 'Fakt']], 'plan', 'pf')}
      ${card(`<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:16px;font-weight:700">Parametrlar</h2>${['admin', 'rop'].includes(store.cab) ? `<button type="button" data-pp style="font-size:13px;font-weight:700;color:${C.brand}">Individual ›</button>` : ''}</div><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${inp('m', 'Menejer soni')}${inp('l', 'Lid (1 menejerga, kunlik)')}${inp('d', 'Muddat (kun)')}${inp('c', "Lid narxi (so'm)")}${inp('a', "O'rtacha chek (so'm)")}${inp('k1', 'Konversiya — min (%)')}${inp('k2', "Konversiya — o'rtacha (%)")}${inp('k3', "Konversiya — zo'r (%)")}</div>`, '', 'gap:12px')}
      <div style="display:flex;gap:8px;overflow-x:auto">${chip('all', 'Oylik jami')}${chip('1', '1–10')}${chip('2', '10–20')}${chip('3', '20–30')}</div>
      ${card(`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${tile('leads', 'Lidlar')}${tile('bud', 'Budjet')}${tile('deals', "Sotuv (o'rt.)", 1)}${tile('rev', "Tushum (o'rt.)", 1)}</div><div data-o="range" style="font-size:12.5px;color:${C.muted}"></div>`, '', 'gap:10px')}`;
    planCalc = el => { const num = k => Number(String(el.querySelector(`[data-pk="${k}"]`).value).replace(/\s/g, '').replace(',', '.')) || 0;
      const calc = () => { const days = per === 'all' ? num('d') : Math.min(10, num('d')); const leads = num('m') * num('l') * days; const bud = leads * num('c');
        const d = k => Math.round(leads * num(k) / 100); const mln = v => v >= 1e6 ? (Math.round(v / 1e5) / 10).toString().replace('.', ',') + ' mln' : fmt(v);
        const o = k => el.querySelector(`[data-o="${k}"]`);
        o('leads').textContent = fmt(leads); o('bud').textContent = mln(bud); o('deals').textContent = d('k2') + ' ta'; o('rev').textContent = mln(d('k2') * num('a'));
        o('range').textContent = `Min ${d('k1')} ta · ${mln(d('k1') * num('a'))}  —  Zo'r ${d('k3')} ta · ${mln(d('k3') * num('a'))}`; };
      el.querySelectorAll('[data-pk]').forEach(i => i.oninput = calc); calc();
      el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => go('/plan?v=team&pf=plan&per=' + b.dataset.per, true));
      el.querySelectorAll('[data-pf]').forEach(b => b.onclick = () => go('/plan?v=team&pf=' + b.dataset.pf, true)); };
  } else {
    const team = store.state.salesPlan || {};
    const lp = team.english || team || {};
    const fact = st.reduce((a, m) => a + m.sum, 0), deals = st.reduce((a, m) => a + m.deals, 0), leads = st.reduce((a, m) => a + m.leads, 0);
    const planSum = Object.keys(plans).reduce((a, id) => a + (Number(planOf(id).totalAmount) || 0), 0);
    const pct = planSum ? Math.round(fact / planSum * 100) : 0;
    body = `${seg([['plan', 'Plan'], ['fakt', 'Fakt']], 'fakt', 'pf')}<div class="hero gd"><span class="lbl">${esc(monthName())} · jamoaviy fakt</span><div class="big">${pct}%</div>${bar(pct, '#86EFAC')}<div class="mini"><div><b>${fmt(fact)}</b><span>fakt</span></div><div><b>${fmt(planSum)}</b><span>reja</span></div><div><b>${deals}</b><span>sotuv</span></div></div></div>
      ${grid([kpi(leads, 'Lidlar (oy)', C.brand, 'chat'), kpi(leads ? (deals / leads * 100).toFixed(1) + '%' : '0%', 'Konversiya', C.ok, 'target', T.ok), kpi(fmt(lp.leadCost || 9500), "Lid narxi", C.warn, 'mega', T.warn), kpi(fmt(lp.avgCheck || 1500000), "O'rtacha chek", C.vio, 'coin', T.vio)])}`;
    planCalc = el => el.querySelectorAll('[data-pf]').forEach(b => b.onclick = () => go('/plan?v=team&pf=' + b.dataset.pf, true));
  }
  return { html: `${tophead('Sotuv rejasi', 'Lid, konversiya va budjet asosida prognoz')}${store.cab !== 'sales' ? seg([['team', 'Jamoaviy reja'], ['ind', 'Individual reja']], mode, 'v') : ''}${body}`,
    mount(el) { planCalc(el); el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => go('/plan?v=' + b.dataset.v, true)); el.querySelector('[data-pp]') && (el.querySelector('[data-pp]').onclick = async () => (await import('./extraflow.js')).planParams()); } };
});

// ── Skriptlar ───────────────────────────────────────────────────────────────
route('/scripts', async ({ q }) => {
  const lang = q.lang || 'english'; const all = store.state.scripts || [];
  const sc = all.map((x, i) => ({ ...x, _i: i })).filter(x => subjOf(x) === lang || (!x.subject && !x.language && lang === 'english'));
  const adm = ['admin', 'rop'].includes(store.cab);
  return { mount(el) { courseNav(el, '/scripts'); el.querySelectorAll('[data-sa]').forEach(b => b.onclick = async () => (await import('./extraflow.js')).scriptEdit()); },
    html: `${tophead('Skriptlar', "Kurs ma'lumotlari ensiklopediyasi", adm ? iconbtn('plus', "Artikl qo'shish", '', false, 'data-sa') : '')}${courseChips(lang)}
    ${sc.length ? card(sc.map(x => row(tile('file', C.brand, T.brand, 36), x.title || x.name || `Skript ${x._i + 1}`, x.category || '', chev(), `#/scripts/${x._i}`)).join(''), 'tight')
      : `<div class="card g" style="align-items:center;text-align:center;gap:10px;padding:28px 18px">${tile('file', C.brand, T.brand, 56)}<div style="font-size:17px;font-weight:700">Hozircha skript yo'q</div><div style="font-size:13px;color:${C.muted}">Birinchi artiklni qo'shish uchun «Artikl qo'shish» tugmasini bosing</div>${adm ? btn("Artikl qo'shish", 'plus', 'p', 'data-sa') : ''}</div>`}` };
});
// Skript matnini qadamlarga ajratish: CRM'da skript — bitta matn/HTML (content), alohida qadam/e'tiroz maydoni yo'q.
// Sarlavhalar (h1–h4, "#", "1. ..." qisqa qatorlar) qadam boshlaydi; "Agar mijoz desa / E'tiroz" bo'limi — e'tirozlar.
function scriptSteps(raw) {
  const html = String(raw || '');
  const txt = html.replace(/<h[1-4][^>]*>/gi, '\n\u0001').replace(/<\/(p|div|li|h[1-6])>|<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
  const lines = txt.split('\n').map(x => x.trim()).filter(Boolean);
  const steps = [], objs = []; let cur = null, inObj = false, intro = [];
  const OBJ = /agar mijoz|e'?tiroz|etiroz|objection|mijoz desa/i;
  for (let ln of lines) {
    const mark = ln.startsWith('\u0001'); ln = ln.replace(/^\u0001/, '').replace(/^#+\s*/, '').trim(); if (!ln) continue;
    const isHead = mark || /^#+\s/.test(ln) || (/^\d{1,2}[.)]\s+\S/.test(ln) && ln.length <= 60);
    if (isHead && OBJ.test(ln)) { inObj = true; continue; }
    if (isHead) { inObj = false; cur = { title: ln.replace(/^\d{1,2}[.)]\s*/, ''), body: [] }; steps.push(cur); continue; }
    if (inObj) { const m = ln.split(/\s*(?:→|->|—>|=>)\s*/); if (m.length > 1) objs.push({ q: m[0], a: m.slice(1).join(' ') }); else if (ln.startsWith('→') || (objs.length && !objs[objs.length - 1].a)) { if (objs.length) objs[objs.length - 1].a = ln.replace(/^→\s*/, ''); } else objs.push({ q: ln, a: '' }); continue; }
    (cur ? cur.body : intro).push(ln);
  }
  return { steps, objs, intro, plain: lines.map(x => x.replace(/^\u0001/, '')).join('\n') };
}
route('/scripts/:i', async ({ i, q }) => {
  const s = (store.state.scripts || [])[Number(i)]; if (!s) return '/scripts';
  const { steps, objs, intro, plain } = scriptSteps(s.content || s.text || s.body || '');
  const edit = ['admin', 'rop'].includes(store.cab) ? iconbtn('note', 'Tahrirlash', '', false, 'data-se') : '';
  const mount = el => { el.querySelector('[data-se]') && (el.querySelector('[data-se]').onclick = async () => (await import('./extraflow.js')).scriptEdit(Number(i))); };
  const objHtml = objs.length ? sect('Agar mijoz desa…') + card(objs.map(o => `<div style="padding:8px 0;display:flex;flex-direction:column;gap:3px"><div style="font-weight:600">«${esc(o.q.replace(/^[«"]|[»"]$/g, ''))}»</div>${o.a ? `<div style="font-size:13.5px;color:${C.brand}">→ ${esc(o.a)}</div>` : ''}</div>`).join(''), 'tight') : '';
  const sub = s.subtitle ? `<div style="font-size:13px;color:${C.muted}">${esc(s.subtitle)}</div>` : '';
  if (steps.length < 2) {
    // Halol zaxira: matnda qadam sarlavhalari topilmadi — butun matn bitta kartada
    return { nobar: true, mount, html: `${backhead(s.title || s.name || 'Skript', edit)}${sub}${card(`<div style="font-size:15px;line-height:1.6;white-space:pre-wrap">${esc(plain)}</div>`)}${objHtml}
      <div style="font-size:12px;color:${C.muted};text-align:center">Qadamlarga bo'lish uchun skriptda sarlavhalar yoki «1. …» qatorlari bo'lishi kerak</div>` };
  }
  const k = Math.min(steps.length - 1, Math.max(0, Number(q.s) || 0)); const st = steps[k];
  const base = `/scripts/${i}?s=`;
  return { nobar: true, html: `${backhead(s.title || s.name || 'Skript', edit)}${sub}
    ${intro.length && k === 0 ? `<div style="font-size:13.5px;color:${C.muted};line-height:1.5">${esc(intro.join(' '))}</div>` : ''}
    <div class="chips">${steps.map((x, n) => `<a class="chip ${n === k ? 'on' : ''}" href="#${base}${n}">${n + 1}. ${esc(x.title.length > 22 ? x.title.slice(0, 21) + '…' : x.title)}</a>`).join('')}</div>
    ${card(`<div style="font-size:11.5px;font-weight:800;letter-spacing:.5px;text-transform:uppercase;color:${C.brand}">${k + 1}-qadam · ${esc(st.title)}</div>
      <div style="font-size:15px;line-height:1.6;white-space:pre-wrap">${esc(st.body.join('\n')) || '—'}</div>`, '', 'gap:8px')}
    ${objHtml}
    <div class="grid2">${k > 0 ? `<a class="btn s" href="#${base}${k - 1}">Oldingi</a>` : `<span></span>`}${k < steps.length - 1 ? `<a class="btn p" href="#${base}${k + 1}">Keyingi qadam</a>` : ''}</div>`,
    mount(el) { mount(el); el.querySelectorAll(`a[href^="#${base}"]`).forEach(a => a.onclick = e => { e.preventDefault(); go(a.getAttribute('href').slice(1), true); }); } };
});

export const COURSES = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Vazifaga yordam'], ['programming', 'Dasturlash']];
export const courseChips = (active, key = 'lc') => chips(COURSES, active, key);
const courseNav = (el, path) => el.querySelectorAll('[data-lc]').forEach(b => b.onclick = () => go(`${path}?lang=${b.dataset.lc}`, true));
const subjOf = r => String(r.subject || r.language || r.course || r.courseType || 'english').toLowerCase();

// ── Qarzdorlar ──────────────────────────────────────────────────────────────
route('/debtors', async ({ q }) => {
  const lang = q.lang || 'english';
  const data = await api('/api/groups/balances').catch(() => null);
  const rows = (data?.balances || data?.items || data || []);
  const list = (Array.isArray(rows) ? rows : []).filter(r => Number(r.balance ?? r.amount ?? 0) < 0 && (subjOf(r) === lang || (lang === 'english' && !r.subject && !r.language && !r.course))).sort((a, b) => (a.balance ?? a.amount) - (b.balance ?? b.amount));
  const amt = r => Math.abs(Number(r.balance ?? r.amount ?? 0)); const tot = list.reduce((a, r) => a + amt(r), 0);
  const due = r => r.dueDate || r.paymentDueDate || r.nextPaymentDate || '';
  const mk = monthKey(); const today = iso();
  const thisM = list.filter(r => String(due(r)).startsWith(mk)).reduce((a, r) => a + amt(r), 0);
  const over = list.filter(r => due(r) && due(r) < today).length;
  const tileK = (l, v, c) => `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px"><div style="font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${C.muted}">${l}</div><div style="font-size:19px;font-weight:800;margin-top:3px;color:${c || C.navy}">${v}</div></div>`;
  return { mount(el) { courseNav(el, '/debtors'); el.querySelector('[data-dadd]') && (el.querySelector('[data-dadd]').onclick = async () => (await import('./finflow.js')).debtAdd());
      el.querySelector('[data-dflt]') && (el.querySelector('[data-dflt]').onclick = () => sheet(`<h3>Saralash</h3><button type="button" class="opt" data-o="a">Qarz bo'yicha (ko'pdan)</button><button type="button" class="opt" data-o="d">Muddat bo'yicha</button>`, { onMount: (s2, close) => s2.querySelectorAll('[data-o]').forEach(x => x.onclick = () => { close(); go(`/debtors?lang=${lang}&o=${x.dataset.o}`, true); }) }));
      el.querySelectorAll('[data-dr]').forEach(b => b.onclick = async () => (await import('./finflow.js')).debtorEdit(list[Number(b.dataset.dr)])); },
    html: `${tophead('Qarzdorlar', "Sotuv bo'limi", `${iconbtn('filter', 'Filtr', '', false, 'data-dflt')}${['admin', 'rop'].includes(store.cab) ? iconbtn('plus', 'Qarzdorlikka kiritish', '', false, 'data-dadd') : ''}`)}${courseChips(lang)}
    ${(`<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${tileK('Jami qarzdorlar', list.length + ' ta')}${tileK('Jami qarz', fmt(tot), C.bad)}${tileK('Bu oy kutilgan', fmt(thisM), C.warn)}${tileK("Muddati o'tgan", over + ' ta', C.bad)}</div>`)}
    ${list.length ? card((q.o === 'd' ? list.slice().sort((a, b) => String(due(a)).localeCompare(String(due(b)))) : list).map(r => row(avatar(r.studentName || r.name, 40, { bg: 'linear-gradient(135deg,#5EC8F2,#3568C4)' }), r.studentName || r.name || "O'quvchi", [r.managerName, r.teacherName, r.tariff || r.plan, r.groupName || r.group].filter(Boolean).join(' · ') || fmt(amt(r)), pill(r.groupCode || r.groupName || fmt(r.balance ?? r.amount), C.bad, T.bad), '', `data-dr="${list.indexOf(r)}"`)).join(''), 'tight') : empty("Qarzdor yo'q 🎉", 'trophy')}` };
});

// ── Maktablar ───────────────────────────────────────────────────────────────
// CRM (app.js leadSchoolRef / schoolLeadCategory) bilan bir xil: lead.pmtInfo → tuman|maktab
const PRIV = 'xususiy:';
function schoolRef(l) {
  const i = l?.pmtInfo; if (!i || typeof i !== 'object') return null;
  const region = String(i.region || '').trim(), id = String(i.school || '').trim();
  if (!region || !id || region === "Ma'lum emas") return null;
  let school = '';
  if (/^\d{1,3}$/.test(id) && Number(id) >= 1) school = String(Number(id));
  else if (id === 'xususiy') school = PRIV + ((String(i.privateSchool || '') === 'Boshqa' ? String(i.privateSchoolOther || '') : String(i.privateSchool || '')).replace(/\s+/g, ' ').trim().slice(0, 120) || 'Boshqa');
  else return null;
  const g = /^(\d{1,2})/.exec(String(i.grade || '')); const grade = g ? Number(g[1]) : null;
  return { key: `${region}|${school}`, region, school, grade, letter: String(i.className || '').toUpperCase().slice(0, 1) };
}
const schoolName = sc => sc.startsWith(PRIV) ? `Xususiy: ${sc.slice(PRIV.length)}` : `${sc}-maktab`;
const leadCat = st => st === 'tolov-yopildi' ? 'won' : st === 'muvaffaqiyatsiz-sotuv' ? 'lost' : st === 'sifatsiz-lidlar' ? 'junk' : ['yangi-lidlar', 'boglanishga-urinilmoqda'].includes(st) ? 'new' : 'progress';
const pct = (a, b) => b ? Math.round(a * 1000 / b) / 10 : 0;
const SCH_PERIODS = [['all', 'Barcha vaqt'], ['month', 'Bu oy'], ['prev-month', "O'tgan oy"], ['90', 'Oxirgi 90 kun'], ['year', "Joriy o'quv yili"]];
const SCH_PARTNER = [['all', 'Hamkorlik: barchasi'], ['none', "Aloqa o'rnatilmagan"], ['met', 'Direktor bilan uchrashildi'], ['presentation', "Taqdimot / Master-klass o'tildi"], ['active', 'Faol hamkor maktab']];
function periodRange(p, now = new Date()) {
  const y = now.getFullYear(), m = now.getMonth();
  if (p === 'month') return [new Date(y, m, 1).getTime(), Infinity];
  if (p === 'prev-month') return [new Date(y, m - 1, 1).getTime(), new Date(y, m, 1).getTime()];
  if (p === '90') return [now.getTime() - 90 * 864e5, Infinity];
  if (p === 'year') return [new Date(m >= 8 ? y : y - 1, 8, 1).getTime(), Infinity];
  return null;
}
route('/schools', async ({ q }) => {
  const recs = (() => { const raw = store.state.schoolDirectory?.schools || {}; return Array.isArray(raw) ? {} : raw; })();
  const v = { region: q.r || 'all', lang: q.l || 'all', period: q.p || 'all', partner: q.h || 'all' };
  const range = periodRange(v.period);
  const leads = allLeads().filter(l => (v.lang === 'all' || l.language === v.lang) && (!range || (t => Number.isFinite(t) && t >= range[0] && t < range[1])(Date.parse(l.createdAt || ''))));
  const items = leads.map(l => ({ l, ref: schoolRef(l), cat: leadCat(l.status) })).filter(x => x.ref);
  const stats = new Map();
  for (const it of items) { const k = it.ref.key; const s0 = stats.get(k) || { key: k, region: it.ref.region, school: it.ref.school, total: 0, won: 0, lost: 0, items: [] }; s0.total++; if (it.cat === 'won') s0.won++; if (it.cat === 'lost') s0.lost++; s0.items.push(it); stats.set(k, s0); }
  const regions = [...new Set([...items.map(x => x.ref.region), ...Object.keys(recs).map(k => k.split('|')[0])])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'uz'));
  const langs = [...new Set(allLeads().map(l => l.language))];
  const hasPartner = Object.values(recs).some(r => r?.partnerStatus && r.partnerStatus !== 'none');
  // CRM kabi: katalogdagi (Maktablar'da qo'shilgan) maktablar lidsiz bo'lsa ham ro'yxatda
  for (const k of Object.keys(recs)) if (!stats.has(k) && k.includes('|')) { const [rg, sc] = k.split('|'); if (rg && sc) stats.set(k, { key: k, region: rg, school: sc, total: 0, won: 0, lost: 0, items: [] }); }
  const rows = [...stats.values()].filter(r => (v.region === 'all' || r.region === v.region) && (v.partner === 'all' || (recs[r.key]?.partnerStatus || 'none') === v.partner)).sort((a, b) => b.total - a.total || (Number(a.school) || 1e4) - (Number(b.school) || 1e4));
  const fl = rows.flatMap(r => r.items); const won = fl.filter(x => x.cat === 'won').length, lost = fl.filter(x => x.cat === 'lost').length;
  const partners = rows.filter(r => recs[r.key]?.partnerStatus === 'active').length; const withLeads = rows.filter(r => r.total > 0).length;
  const qs = o => '/schools?' + new URLSearchParams(Object.entries({ r: v.region, l: v.lang, p: v.period, h: v.partner, ...o }).filter(([, x]) => x && x !== 'all')).toString();
  const addBtn = ['admin', 'rop', 'sales'].includes(store.cab) ? iconbtn('plus', "Maktab qo'shish", '', false, 'data-sch') : '';
  const mountAdd = el => { el.querySelector('[data-sch]') && (el.querySelector('[data-sch]').onclick = async () => (await import('./extraflow.js')).schoolAdd()); };
  // Ichiga kirish — shu maktab lidlari (sinf bo'yicha)
  if (q.k) {
    const st = stats.get(q.k); const rec = recs[q.k] || {};
    const [rg, sc] = q.k.split('|');
    const its = (st?.items || []).slice().sort((a, b) => (a.ref.grade || 99) - (b.ref.grade || 99) || a.ref.letter.localeCompare(b.ref.letter));
    const cls = {}; its.forEach(x => { const c = x.ref.grade ? `${x.ref.grade}-${x.ref.letter || '?'}` : 'Sinf noma\'lum'; (cls[c] ||= []).push(x.l); });
    const ph = rec.director?.phone || rec.director?.phone2 || '';
    return { nobar: true, mount: mountAdd, html: `${backhead(schoolName(sc || ''))}
      ${card(`<div style="font-size:13px;color:${C.muted}">${esc(rg || '')}${rec.name ? ' · ' + esc(rec.name) : ''}</div>
        <div style="font-size:14px;font-weight:600">${st ? `${st.total} lid · ${st.won} o'quvchi · otkaz ${st.lost} · ulush ${pct(st.total, fl.length)}%` : "Filtrda lid yo'q"}</div>
        ${rec.director?.name || ph ? `<div style="display:flex;align-items:center;gap:8px;font-size:13px"><span style="flex:1">Direktor: ${esc(rec.director?.name || '—')}</span>${ph ? `<a class="ib g" style="width:36px;height:36px" href="tel:${esc(ph)}" aria-label="Qo'ng'iroq">${svg('phone', 16)}</a>` : ''}</div>` : ''}`, '', 'gap:6px')}
      ${Object.keys(cls).length ? Object.entries(cls).map(([c, ls]) => sect(`${c} · ${ls.length}`) + card(ls.map(leadRow).join(''), 'tight')).join('') : empty("Bu maktabda lid yo'q")}` };
  }
  const tk = (l, val, sub, c) => `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px"><div style="font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${C.muted}">${l}</div><div style="font-size:21px;font-weight:800;margin-top:3px;color:${c || C.navy}">${val}</div><div style="font-size:12px;color:${C.muted}">${sub}</div></div>`;
  const sel = (key, opts, val, label) => `<select class="inp" data-f="${key}" aria-label="${esc(label)}" style="height:40px;font-size:13.5px;padding:0 10px">${opts.map(([id, t]) => `<option value="${esc(id)}" ${id === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
  const filters = [
    regions.length ? sel('r', [['all', 'Barcha tumanlar'], ...regions.map(r => [r, r])], v.region, 'Tuman') : '',
    langs.length > 1 ? sel('l', [['all', "Barcha yo'nalishlar"], ...LANGS.filter(([k]) => langs.includes(k))], v.lang, "Yo'nalish") : '',
    sel('p', SCH_PERIODS, v.period, 'Vaqt'),
    hasPartner ? sel('h', SCH_PARTNER, v.partner, 'Hamkorlik') : '',
  ].filter(Boolean);
  const schCard = r => `<div class="card g" style="padding:12px 14px;gap:6px"><div style="display:flex;align-items:center;gap:10px">${tile('flag', C.brand, T.brand, 36)}<div style="flex:1;min-width:0"><div style="font-weight:700;font-size:15px">${esc(schoolName(r.school))}</div><div style="font-size:12px;color:${C.muted}">${esc(r.region)}</div></div><a class="btn p sm" href="#${qs({ k: r.key })}" style="white-space:nowrap">Ichiga kirish</a></div>
    <div style="font-size:13px;color:${C.navy}">${r.total} lid · ${r.won} o'quvchi · otkaz ${r.lost} · ulush ${pct(r.total, fl.length)}%</div></div>`;
  return { html: `${tophead('Maktablar', 'Andijon · tuman → maktab → sinf', addBtn)}
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${tk('Lidi bor maktablar', withLeads, hasPartner ? `${partners} ta faol hamkor` : '&nbsp;')}${tk('Filtrdagi lidlar', fl.length, `${pct(fl.length, leads.length)}%`)}${tk("O'quvchiga aylangan", won, `konversiya ${pct(won, fl.length)}%`, C.ok)}${tk('Otkaz', lost, `${pct(lost, fl.length)}%`, C.bad)}</div>
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${filters.join('')}</div>
    ${rows.length ? rows.slice(0, 100).map(schCard).join('') : empty("Maktabi kiritilgan lid yo'q. Lid kartasida «Maktab ma'lumotlari» to'ldirilganda maktablar shu yerda chiqadi.")}`,
    mount(el) { mountAdd(el); el.querySelectorAll('[data-f]').forEach(x => x.onchange = () => go(qs({ [x.dataset.f]: x.value }), true)); } };
});

// ── Kitoblar yetkazib berish ────────────────────────────────────────────────
route('/books', async ({ q }) => {
  // Kitoblar endi pul oqimi (J-Books): menejer → qabulxona → kassa → berildi. Eski pochta bosqichlari: /books/post
  if (!q.post) return '/bookmoney' + (q.s ? '?s=' + encodeURIComponent(q.s) : '');
  const lang = q.lang || 'english';
  const ST = [['yangi-oquvchi', "Yangi o'quvchi"], ['manzil-olindi', 'Manzil olindi'], ['pochtaga-tayyorlandi', 'Pochtaga tayyorlandi'], ['pochtaga-topshirildi', 'Pochtaga topshirildi'], ['pochta-yetib-bordi', 'Pochta yetib bordi']];
  const norm = v => ST.some(x => x[0] === v) ? v : 'yangi-oquvchi';
  const all = (store.state.bookRoadmap || []).map((b, i) => ({ ...b, _i: i, _st: norm(b.status) })).filter(b => subjOf(b) === lang || (lang === 'english' && !b.subject && !b.language));
  const stg = q.st || 'yangi-oquvchi'; const cnt = k => all.filter(b => b._st === k).length; const list = all.filter(b => b._st === stg);
  const can = ['admin', 'rop', 'sales'].includes(store.cab);
  const ph = v => { const d = String(v || '').replace(/\D/g, ''); return d.length >= 12 ? `+${d.slice(0, 3)} ${d.slice(3, 5)} ••• ${d.slice(-4, -2)} ${d.slice(-2)}` : phoneMask(v); };
  const card2 = b => `<button type="button" ${can ? `data-bk="${b._i}"` : ''} class="card g" style="padding:12px 14px;gap:8px;text-align:left;color:${C.navy};border:0">
    <div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:700">${esc(b.studentName || b.name || "O'quvchi")}</div><div style="font-size:12px;color:${C.muted}">${esc([String(b.date || b.createdAt || '').slice(0, 10), b.serialCode ? '#' + b.serialCode : ''].filter(Boolean).join(' · '))}</div></div>${chev()}</div>
    ${b.phone ? `<div style="display:flex;align-items:center;gap:6px;font-size:13px">${svg('phone', 14)}${esc(ph(b.phone))}</div>` : ''}
    <div style="display:flex"><span style="height:24px;padding:0 10px;border-radius:12px;background:rgba(39,81,159,.1);color:${C.brand};font-size:12px;font-weight:600;display:flex;align-items:center">Manzil: ${esc(b.address || '—')}</span></div>
    <div style="display:flex;align-items:center;gap:12px;font-size:12.5px;color:${C.muted}"><span style="display:flex;align-items:center;gap:4px">${svg('chat', 15)}${(b.comments || []).length}</span><span style="display:flex;align-items:center;gap:4px">${svg('book', 15)}${b.booksCount ?? b.qty ?? 0}</span><span style="margin-left:auto">${esc({ organic: 'Organik', target: 'Target', promo: 'Promo' }[b.leadType] || b.source || 'Organik')}</span></div></button>`;
  return { mount(el) { courseNav(el, '/books'); el.querySelectorAll('[data-bst]').forEach(b => b.onclick = () => go(`/books?lang=${lang}&st=${b.dataset.bst}`, true)); el.querySelectorAll('[data-bk]').forEach(b => b.onclick = async () => (await import('./extraflow.js')).bookCard(Number(b.dataset.bk))); },
    html: `${tophead('Kitob yetkazish', "Sotuv bo'limi", ['admin', 'rop', 'sales'].includes(store.cab) ? iconbtn('plus', "Kitob yetkazishga qo'shish", '#/students') : '')}${courseChips(lang)}${chips(ST.map(([k, l]) => [k, `${l} · ${cnt(k)}`]), stg, 'bst')}${list.length ? list.map(card2).join('') : empty("Bu bosqichda o'quvchi yo'q", 'plane')}` };
});
export { inMonth };
