// Mavr Jamoa v3 — Lidlar (kanvas N3-Lidlar*, 2026-12-12): sotuv menejeri, ROP va admin uchun.
// Desktop (js/leadsV2.js GROUPS) bilan bir xil birlashgan ustunlar: Yangi · Urinilmoqda · Tashrif · Qarorda · To'lov · Bekor,
// har birida kichik filtr (Oldi/Olmadi …). Til — bayroqcha toggle. ROP/admin: «Biriktirilmagan», bosib turib tanlash,
// menejerga biriktirish (bot xabari serverdagi botLiveFeed orqali avtomatik) va ommaviy bosqich.
import { store, api, apiMut, esc, toast, sheet, go, phoneMask } from '../core.js';
// Lidlar doskasi so'rovlari 20 s keshlanadi (bosqich/til almashganda qayta yuklanmaydi); har qanday o'zgarishda kesh eskiradi
const _bc = new Map();
const boardApi = qs => { const k = qs + '|' + apiMut.n; const c = _bc.get(k); if (c && Date.now() - c.at < 20000) return c.p; const p = api('/api/leads/board?' + qs); p.catch(() => _bc.delete(k)); if (_bc.size > 40) _bc.clear(); _bc.set(k, { at: Date.now(), p }); return p; };
import { svg, C, empty } from '../ui.js';
import { enrollBlock, mountEnrollBlock } from './enrollV4.js';

const ST = window.MAVR_LEAD_STAGES;
const MENU = window.MAVR_ROLE_MENU;
const roleKey = () => MENU.roleKeyOf(store.user);
export const V3_LEAD_ROLES = ['sotuv', 'rop', 'admin', 'boshqaruvchi'];
export const useV3Leads = () => V3_LEAD_ROLES.includes(roleKey());
const isLead = () => ['rop', 'admin', 'boshqaruvchi'].includes(roleKey());
const PAGE = 40;

// Desktop js/leadsV2.js GROUPS bilan bir xil statuslar (o'zgarsa ikkalasini birga o'zgartiring)
const PH = '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z"/>';
const ico = (d, s = 14) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const GROUPS = [
  { id: 'aloqa', label: 'Urinilmoqda', parts: [
    { key: 'oldi', label: 'Oldi', st: ['malumot-berildi', 'boglanildi'], c: '#15803D', i: ico(PH) },
    { key: 'olmadi', label: 'Olmadi', st: ['boglanishga-urinilmoqda'], c: '#B91C1C', i: ico(PH + '<path d="M3 3l18 18"/>') }] },
  { id: 'tashrif', label: 'Tashrif', parts: [
    { key: 'kutil', label: 'Yozildi', st: ['level-testga-yozildi', 'testga-yozildi'], c: '#B45309', i: ico('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>') },
    { key: 'keldi', label: 'Keldi', st: ['yonalish-tanlandi', 'test-topshirdi'], c: '#15803D', i: ico('<path d="M5 12.5l4.5 4.5L19 7"/>') },
    { key: 'kelmadi', label: 'Kelmadi', st: ['kelmadi', 'testga-kelmadi'], c: '#B91C1C', i: ico('<path d="M6 6l12 12M18 6L6 18"/>') }] },
  // v4: «Darsga yozildi» — guruh davomatidan Keldi / Kelmadi / Kutilmoqda
  { id: 'dars', label: 'Darsga yozildi', parts: [
    // 2026-12-21: 2+6 bosqichlari (Google Sheets holatlari); keldi/kelmadi — kartada
    { key: 'dkk', label: "Ro'yx. kerak", st: ['sinov-darsida'], pred: it => (it.enrollStage || 'kk') === 'kk', cnt: x => x.stageCounts?.kk || 0, c: '#B91C1C', i: ico('<circle cx="12" cy="12" r="5" fill="currentColor"/>') },
    { key: 'dreg', label: "Ro'yxatdan o'tdi", st: ['sinov-darsida'], pred: it => it.enrollStage === 'reg', cnt: x => x.stageCounts?.reg || 0, c: '#8A5A00', i: ico('<circle cx="12" cy="12" r="5" fill="currentColor"/>') },
    { key: 'dtas', label: 'Tasdiqlandi', st: ['sinov-darsida'], pred: it => it.enrollStage === 'tas', cnt: x => x.stageCounts?.tas || 0, c: '#B45309', i: ico('<circle cx="12" cy="12" r="5" fill="currentColor"/>') },
    { key: 'dnaqd', label: 'Naqd', st: ['sinov-darsida'], pred: it => it.enrollStage === 'naqd', cnt: x => x.stageCounts?.naqd || 0, c: '#1D3E7D', i: ico('<circle cx="12" cy="12" r="5" fill="currentColor"/>') }] },
  { id: 'qarorda', label: 'Qarorda', parts: [
    { key: 'oyl', label: "O'ylayapti", st: ['qaror-jarayonida'], c: '#B45309', i: '' }] },
  { id: 'keyin', label: "Keyin o'qimoqchi", parts: [
    { key: 'keyin', label: "Keyin o'qimoqchi", st: ['keyin-oqimoqchi'], c: '#6D28D9', i: '' }] },
  { id: 'tolov', label: "To'lov", parts: [
    { key: 'qarz', label: 'Qarzdor', st: ['tolov-jarayonida', 'tolov-kutilyapti'], pred: it => !(it.paid > 0), c: '#B91C1C', i: '' },
    { key: 'qisman', label: 'Qisman', st: ['tolov-jarayonida'], pred: it => it.paid > 0, c: '#B45309', i: '' },
    { key: 'toliq', label: "To'liq", st: ['tolov-yopildi'], c: '#15803D', i: '' }] },
];
const groupOf = st => GROUPS.find(g => g.parts.some(p => p.st.includes(st)));

// Til bayroqlari (kurs filtri): ingliz, nemis, koreys, PMT (sumka)
export const FLAG = {
  english: '<svg aria-hidden="true" viewBox="0 0 60 40" width="28" height="19" preserveAspectRatio="none" style="display:block"><rect width="60" height="40" fill="#012169"/><path d="M0 0L60 40M60 0L0 40" stroke="#fff" stroke-width="8"/><path d="M0 0L60 40M60 0L0 40" stroke="#C8102E" stroke-width="3"/><path d="M30 0v40M0 20h60" stroke="#fff" stroke-width="12"/><path d="M30 0v40M0 20h60" stroke="#C8102E" stroke-width="7"/></svg>',
  german: '<svg aria-hidden="true" viewBox="0 0 3 2" width="28" height="19" preserveAspectRatio="none" style="display:block"><rect width="3" height="2" fill="#FFCE00"/><rect width="3" height="1.333" fill="#DD0000"/><rect width="3" height=".667" fill="#000"/></svg>',
  korean: '<svg aria-hidden="true" viewBox="0 0 36 24" width="28" height="19" preserveAspectRatio="none" style="display:block"><rect width="36" height="24" fill="#fff"/><circle cx="18" cy="12" r="6" fill="#003478"/><path d="M12 12a6 6 0 0112 0 3 3 0 01-6 0 3 3 0 00-6 0z" fill="#C60C30"/><g stroke="#000" stroke-width="1.4"><path d="M6 5l3 3M7 4l3 3M28 16l2 2M27 17l2 2M26 18l2 2M29 4l-3 3M30 5l-3 3M9 16l-3 3M10 17l-3 3"/></g></svg>',
  pmt: '<svg aria-hidden="true" viewBox="0 0 36 24" width="28" height="19" preserveAspectRatio="none" style="display:block"><rect x="11" y="1.5" width="14" height="6" rx="2" fill="none" stroke="#7A4A1E" stroke-width="2.4"/><rect x="2" y="6" width="32" height="17" rx="3.5" fill="#A0622D"/><rect x="2" y="6" width="32" height="7" rx="3.5" fill="#B9773A"/><rect x="15" y="11" width="6" height="4" rx="1" fill="#F5C451"/></svg>',
};
const LNAME = { english: 'Ingliz', german: 'Nemis', korean: 'Koreys', pmt: 'PMT', russian: 'Rus', math: 'Matematika' };
const miniFlag = l => FLAG[l] ? FLAG[l].replace('width="28" height="19"', 'width="18" height="12"') : '';

// ── Holat (sessiya davomida saqlanadi) ───────────────────────────────────────
const SK = 'jm_v3_leads';
const S = (() => { try { return { g: 'yangi', sub: '', lang: '', sort: 'muhim', ...JSON.parse(sessionStorage.getItem(SK) || '{}'), sort: 'muhim' }; } catch { return { g: 'yangi', sub: '', lang: '', sort: 'muhim' }; } })();
const save = () => sessionStorage.setItem(SK, JSON.stringify({ g: S.g, sub: S.sub, lang: S.lang, sort: S.sort }));
const sel = new Set(); let selMode = false;
const F_KEY = 'jm_v2_lead_filter'; // eski filtr sahifasi (#/leads/filter) bilan umumiy
const getF = () => { try { return JSON.parse(sessionStorage.getItem(F_KEY) || '{}'); } catch { return {}; } };

function query(extra = {}) {
  const f = getF();
  const p = new URLSearchParams({ group: 'status', course: S.lang, limit: String(PAGE), ...extra });
  if (f.q) p.set('q', f.q);
  for (const k of ['manager', 'source', 'type', 'reason']) if (f[k]?.length) p.set(k, f[k].join(','));
  if (S.g === 'unassigned') p.set('manager', '-');
  if (f.from) p.set('from', f.from);
  if (f.to) p.set('to', f.to);
  return p.toString();
}

// Ustunlarni birlashtirish (desktop displayColumns bilan bir xil)
function display(cols) {
  const out = []; const used = new Set();
  for (const c of cols) {
    if (used.has(c.id)) continue;
    const g = groupOf(c.id);
    if (!g) { if (ST.CANCEL_STATUSES?.includes(c.id) || c.id === 'muvaffaqiyatsiz-sotuv' || c.id === 'sifatsiz-lidlar') { const b = out.find(x => x.id === 'bekor'); if (b) { b.items.push(...c.items); b.count += c.count; b.cols.push(c.id); } else out.push({ id: 'bekor', label: 'Bekor', items: [...c.items], count: c.count, cols: [c.id], parts: [] }); } else out.push({ id: c.id, label: c.id === 'yangi-lidlar' ? 'Yangi' : c.label, items: c.items, count: c.count, cols: [c.id], parts: [] }); used.add(c.id); continue; }
    const parts = g.parts.map(p => {
      const cs = p.st.map(s => cols.find(x => x.id === s)).filter(Boolean);
      if (!cs.length) return null;
      const items = cs.flatMap(x => x.items).filter(it => !p.pred || p.pred(it));
      const count = cs.reduce((a, x) => a + (p.cnt ? p.cnt(x) : p.pred && x.id === 'tolov-jarayonida' ? (p.key === 'qisman' ? (x.paidCount || 0) : x.count - (x.paidCount || 0)) : x.count), 0);
      return { ...p, items, count, cols: cs.map(x => x.id) };
    }).filter(Boolean);
    parts.forEach(p => p.cols.forEach(id => used.add(id)));
    const uniq = new Map(); parts.forEach(p => p.cols.forEach(id => uniq.set(id, cols.find(x => x.id === id))));
    out.push({ id: g.id, label: g.label, parts, items: [...uniq.values()].flatMap(x => x.items), count: [...uniq.values()].reduce((a, x) => a + x.count, 0), cols: [...uniq.keys()] });
  }
  return out;
}

const days = v => { const t = Date.parse(v || ''); return t ? Math.max(0, Math.floor((Date.now() - t) / 864e5)) : null; };
const hm = d => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
function remTag(at) {
  const d = new Date(at); if (isNaN(d)) return '';
  const now = new Date(); const today = d.toDateString() === now.toDateString();
  const tom = new Date(now.getTime() + 864e5).toDateString() === d.toDateString();
  const yest = new Date(now.getTime() - 864e5).toDateString() === d.toDateString();
  const over = d < now;
  const when = today ? hm(d) : tom ? `ertaga ${hm(d)}` : yest ? 'kecha' : `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')}`;
  return tag(`⏰ ${when}${over ? " · o'tdi" : ''}`, over ? ['#991B1B', '#FEE2E2'] : ['#92400E', '#FEF3C7']);
}
const tag = (t, [c, b]) => `<span style="display:inline-flex;align-items:center;height:22px;padding:0 7px;border-radius:7px;background:${b};color:${c};font-size:12px;font-weight:700;white-space:nowrap">${esc(t)}</span>`;
const langPill = l => `<span style="display:inline-flex;align-items:center;gap:5px;height:22px;padding:0 7px;border-radius:7px;background:#fff;border:1px solid #DCE3F0;font-size:11.5px;font-weight:600;color:#33415C">${miniFlag(l)}${esc(LNAME[l] || l || '—')}</span>`;
const mgrName = id => (store.state?.hrEmployees || []).find(e => e.id === id)?.name || (store.state?.salesManagers || []).find(m => m.id === id)?.name || '';
const shortName = n => { const p = String(n || '').split(/\s+/); return p[0] ? p[0] + (p[1] ? ' ' + p[1][0] + '.' : '') : ''; };

// 2026-12-18 (Abdulloh): «bugun» o'rniga lid kelgan vaqti — bugun kelgan bo'lsa «🕑 14:32», aks holda bosqichga o'tgan vaqti
function arrived(it) {
  const tk = x => new Date(new Date(x).getTime() + 5 * 3600e3).toISOString();
  const t0 = tk(Date.now()).slice(0, 10);
  const c = it.createdAt && !isNaN(new Date(it.createdAt)) ? tk(it.createdAt) : '';
  if (c && c.slice(0, 10) === t0) return `🕑 ${c.slice(11, 16)}`;
  const s2 = it.statusChangedAt || it.updatedAt; const v = s2 && !isNaN(new Date(s2)) ? tk(s2) : '';
  return v && v.slice(0, 10) === t0 ? `bugun ${v.slice(11, 16)}` : 'bugun';
}
// 2026-12-21: «Darsga yozildi» kartasida 2+6 bosqichi va oxirgi davomat
const STG = { kk: ["Ro'yx. kerak", ['#B91C1C', '#FEE2E2']], reg: ["Ro'yxatdan o'tdi", ['#8A5A00', '#FEF3C7']], tas: ['Tasdiqlandi', ['#B45309', '#FFEDD5']], naqd: ["Naqd · to'lov kutilmoqda", ['#1D3E7D', '#E6EEFB']] };
const dmy = d => (d ? ` · ${String(d).slice(8, 10)}.${String(d).slice(5, 7)}` : '');
const stageTag = it => { const g = STG[it.enrollStage]; if (!g) return ''; return tag(`● ${g[0]}${it.enrollStage === 'kk' || it.enrollStage === 'naqd' ? '' : dmy(it.enrollDate)}`, g[1]) + (it.enrollAtt ? tag(['present', 'late'].includes(it.enrollAtt) ? '✓ keldi' : '✕ kelmadi', ['present', 'late'].includes(it.enrollAtt) ? ['#15803D', '#DCF5E5'] : ['#B42318', '#FDE8E7']) : ''); };
function card(it) {
  const tel = String(it.phone || '').replace(/[^\d+]/g, '');
  const sub = [isLead() ? (it.managerId ? shortName(mgrName(it.managerId)) : 'Biriktirilmagan') : '', it.enrollGroup ? '🎓 ' + it.enrollGroup : '', it.source || ''].filter(Boolean).join(' · ');
  const d = days(it.statusChangedAt || it.updatedAt);
  const t2 = it.laterStart ? tag(`📅 ${Number(it.laterStart.slice(8))}-${['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][Number(it.laterStart.slice(5, 7))]}dan`, ['#6D28D9', '#F5F3FF']) : it.reminderAt ? remTag(it.reminderAt) : (ST.CANCEL_STATUSES?.includes(it.status) && it.cancelReason) ? tag(it.cancelReason, ['#991B1B', '#FEE2E2']) : d != null ? tag(d === 0 ? arrived(it) : `${d} kun bosqichda`, ['#1D3E7D', '#E6EDF9']) : '';
  const on = sel.has(it.id);
  const cb = selMode ? `<span aria-hidden="true" style="width:24px;height:24px;border-radius:12px;flex-shrink:0;display:flex;align-items:center;justify-content:center;${on ? 'background:#27519F;color:#fff' : 'border:2px solid #C7D3EA;background:#fff'}">${on ? svg('check', 14) : ''}</span>` : '';
  const call = selMode ? '' : tel ? `<a href="tel:${esc(tel)}" data-call="${esc(it.id)}" aria-label="${esc(it.name || '')} — qo'ng'iroq" style="width:44px;height:44px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;border:1.5px solid #27519F;color:#27519F;background:#fff">${svg('phone', 19)}</a>` : '';
  return `<div class="g" data-lead="${esc(it.id)}" style="display:flex;align-items:center;gap:10px;padding:8px 10px 8px 12px;border-radius:16px;${on ? 'background:#E6EDF9;border-color:#27519F;' : ''}cursor:pointer;-webkit-user-select:none;user-select:none">${cb}
    <div style="flex:1;min-width:0;display:grid;gap:5px"><div style="display:flex;align-items:baseline;gap:6px;min-width:0"><b style="font-size:15px;white-space:nowrap;color:#16233B">${esc(it.name || '—')}</b>${sub ? `<span style="font-size:12.5px;color:#33415C;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">· ${esc(sub)}</span>` : ''}</div>
    <div style="display:flex;gap:5px;overflow:hidden">${langPill(it.language)}${it.status === 'sinov-darsida' ? stageTag(it) : ''}${t2}</div></div>${call}</div>`;
}

function sortItems(items) {
  const a = [...items];
  if (S.sort === 'yangi') return a.sort((x, y) => Date.parse(y.createdAt || 0) - Date.parse(x.createdAt || 0));
  if (S.sort === 'eski') return a.sort((x, y) => Date.parse(x.createdAt || 0) - Date.parse(y.createdAt || 0));
  if (S.sort === 'eslatma') return a.sort((x, y) => (Date.parse(x.reminderAt || '') || 9e15) - (Date.parse(y.reminderAt || '') || 9e15));
  if (S.sort === 'menejer') return a.sort((x, y) => mgrName(x.managerId).localeCompare(mgrName(y.managerId)));
  // Muhimlari birinchi: vaqti o'tgan eslatma → bugungi eslatma → qolganlari bosqichda uzoq turganlari
  const now = Date.now();
  const rank = it => { const r = Date.parse(it.reminderAt || ''); if (r && r <= now) return 0; if (r && r - now < 864e5) return 1; return 2; };
  return a.sort((x, y) => rank(x) - rank(y) || (Date.parse(x.reminderAt || '') || 0) - (Date.parse(y.reminderAt || '') || 0) || (Date.parse(x.statusChangedAt || x.updatedAt || 0) - Date.parse(y.statusChangedAt || y.updatedAt || 0)));
}

const ib = (ic, label, attrs = '', badge = '', color = '#16233B') => `<button type="button" class="g" aria-label="${esc(label)}" ${attrs} style="position:relative;width:44px;height:44px;border-radius:14px;border:0;color:${color};display:flex;align-items:center;justify-content:center;flex-shrink:0">${ic}${badge ? `<span style="position:absolute;top:-3px;right:-3px;min-width:18px;height:18px;border-radius:9px;background:#27519F;color:#fff;font-size:11px;font-weight:700;display:flex;align-items:center;justify-content:center">${badge}</span>` : ''}</button>`;
const IC = {
  sort: ico('<path d="M7 4v16M3 8l4-4 4 4M17 20V4M13 16l4 4 4-4"/>', 20),
  sel: ico('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 12l3 3 5-6"/>', 20),
};
const chipS = on => `height:36px;padding:0 12px;border-radius:18px;white-space:nowrap;flex-shrink:0;font-size:13px;font-weight:600;border:1px solid ${on ? '#27519F' : 'rgba(255,255,255,.9)'};background:${on ? '#27519F' : 'rgba(255,255,255,.6)'};color:${on ? '#fff' : '#16233B'}`;

export async function leadsV3() {
  const f = getF();
  const fCount = ['manager', 'source', 'type', 'reason'].filter(k => f[k]?.length).length + (f.from || f.to ? 1 : 0) + (f.q ? 1 : 0);
  if (S.g === 'unassigned') { S.g = 'yangi-lidlar'; S.sub = ''; }
  const data = await boardApi(query());
  const cols = display(data.columns || []);
  if (S.g !== 'unassigned' && !cols.some(c => c.id === S.g)) { S.g = cols[0]?.id || 'yangi-lidlar'; S.sub = ''; }
  const curCol = S.g === 'unassigned' ? { id: 'unassigned', items: (data.columns || []).flatMap(c => c.items), count: (data.columns || []).reduce((a, c) => a + c.count, 0), parts: [] } : cols.find(c => c.id === S.g) || cols[0];
  const part = curCol?.parts?.find(p => p.key === S.sub);
  const items = sortItems(part ? part.items : curCol?.items || []);
  const total = data.courseCounts ? Object.values(data.courseCounts).reduce((a, b) => a + b, 0) : cols.reduce((a, c) => a + c.count, 0);
  const fmtN = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const title = selMode ? `<div style="display:flex;align-items:center;gap:10px"><button type="button" class="g" data-selx aria-label="Tanlashni bekor qilish" style="width:44px;height:44px;border-radius:22px;border:0;display:flex;align-items:center;justify-content:center;color:#16233B">${svg('x', 20)}</button><h1 class="h" style="margin:0;flex:1;font-size:22px">${sel.size} ta tanlandi</h1><button type="button" data-selall style="height:44px;padding:0 14px;border:1.5px solid #27519F;border-radius:12px;background:#fff;color:#27519F;font-weight:700;font-size:13px">Hammasini tanlash</button></div>`
    : `<div style="display:flex;align-items:center;gap:8px"><div style="flex:1;min-width:0"><div style="font-size:13px;color:#4A5873">${isLead() ? 'Jamoa lidlari' : 'Mening lidlarim'} · ${fmtN(total)}</div><h1 class="h" style="margin:0;font-size:24px;color:#16233B">Lidlar</h1></div>
      ${ib(svg('plus', 20), "Lid qo'shish", 'data-add', '', '#27519F')}${isLead() ? ib(IC.sel, 'Tanlash', 'data-selon', '', '#27519F') : ''}${ib(svg('search', 20), 'Qidirish', 'data-q', f.q ? '1' : '')}${ib(svg('filter', 20), 'Filtr', 'data-flt', fCount ? String(fCount) : '')}</div>`;
  const stg = `<div data-pills style="display:flex;gap:8px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px;-webkit-mask-image:linear-gradient(90deg,#000 82%,transparent);mask-image:linear-gradient(90deg,#000 82%,transparent)">
    ${cols.map(c => `<button type="button" data-g="${esc(c.id)}" style="${chipS(c.id === S.g)}">${esc(c.label)} <b style="margin-left:4px;opacity:.85">${c.count}</b></button>`).join('')}</div>`;
  const flags = ['english', 'german', 'korean', 'pmt'].map(l => `<button type="button" data-lang="${l}" aria-label="${LNAME[l]}" aria-pressed="${S.lang === l}" style="width:40px;height:44px;border:0;border-radius:12px;padding:0;display:flex;align-items:center;justify-content:center;background:${S.lang === l ? '#E6EDF9' : 'transparent'};box-shadow:${S.lang === l ? 'inset 0 0 0 2px #27519F' : 'none'}"><span style="position:relative;display:block;width:28px;height:19px;border-radius:5px;overflow:hidden;box-shadow:0 4px 8px rgba(22,35,59,.28),0 1px 2px rgba(22,35,59,.3);transform:perspective(60px) rotateY(-8deg)">${FLAG[l]}<span style="position:absolute;inset:0;background:linear-gradient(160deg,rgba(255,255,255,.55) 0%,rgba(255,255,255,.08) 45%,rgba(0,0,0,.12) 100%)"></span></span></button>`).join('');
  const subs = (curCol?.parts || []).map(p => `<button type="button" data-sub="${p.key}" aria-pressed="${S.sub === p.key}" style="flex-shrink:0;height:32px;padding:0 9px;border-radius:16px;display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:600;white-space:nowrap;border:1px solid ${S.sub === p.key ? p.c : 'rgba(255,255,255,.9)'};background:${S.sub === p.key ? p.c : 'rgba(255,255,255,.6)'};color:${S.sub === p.key ? '#fff' : p.c}">${p.i}${esc(p.label)} <b>${p.count}</b></button>`).join('');
  // 2026-12-21: ichki filtrlar qatori telefonda chapga-o'ngga suriladi (min-width:0 + touch scroll)
  const row2 = `<div style="display:flex;align-items:center;gap:6px;min-width:0"><div style="display:flex;gap:2px;flex-shrink:0">${flags}</div><div data-subs style="flex:1;min-width:0;display:flex;gap:6px;overflow-x:auto;overflow-y:hidden;-webkit-overflow-scrolling:touch;touch-action:pan-x;scrollbar-width:none;margin-right:-16px;padding-right:16px">${subs}</div></div>`;
  const more = (part ? part.count : curCol?.count || 0) > items.length;
  const bar = selMode ? `<div class="g" style="position:fixed;left:12px;right:12px;bottom:max(10px, calc(var(--safe-b,0px) - 18px));border-radius:24px;padding:10px;display:flex;gap:8px;align-items:center;z-index:20">
      <button type="button" data-assign ${sel.size ? '' : 'disabled'} style="flex:1;height:48px;border:0;border-radius:16px;background:#27519F;color:#fff;font-weight:700;font-size:14px;opacity:${sel.size ? 1 : .5}">Menejerga biriktirish · ${sel.size}</button>
      <button type="button" data-bstage ${sel.size ? '' : 'disabled'} style="height:48px;padding:0 14px;border-radius:16px;background:#fff;color:#27519F;font-weight:700;font-size:13px;border:1.5px solid #27519F">Bosqich</button></div>` : '';
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:10px;align-content:start" data-v3leads>
    <div data-sticky style="position:sticky;top:0;z-index:12;display:grid;gap:10px;margin:calc(-1 * (var(--safe-t, 0px) + 18px)) -16px 0;padding:calc(var(--safe-t, 0px) + 12px) 16px 10px;background:rgba(238,242,250,.97);-webkit-backdrop-filter:blur(20px) saturate(170%);backdrop-filter:blur(20px) saturate(170%);border-bottom:1px solid rgba(22,35,59,.06)">${title}${stg}${row2}</div>
    <div data-list style="display:grid;gap:8px;padding-bottom:${selMode ? 90 : 10}px">${items.length ? items.map(card).join('') : `<div class="g" style="border-radius:20px;padding:22px 16px;display:grid;justify-items:center;gap:8px;text-align:center"><b style="font-size:16px">Bu bosqichda lid yo'q</b><div style="font-size:12.5px;color:#33415C">Filtr yoki tilni o'zgartirib ko'ring</div>${fCount || S.lang || S.sub ? `<button type="button" data-clr style="height:44px;padding:0 18px;border:0;border-radius:14px;background:#E6EDF9;color:#27519F;font-weight:700">Filtrni tozalash</button>` : ''}</div>`}</div>
    ${more ? `<button type="button" data-more class="g" style="min-height:46px;border-radius:14px;font-weight:700;color:#27519F">Yana yuklash</button>` : ''}</div>${bar}`;
  return { html, nobar: selMode, mount: el => mount(el, { items, curCol, part, data }) };
}

function rerender() { dispatchEvent(new HashChangeEvent('hashchange')); }
function mount(el, ctx) {
  const $ = s => el.querySelector(s);
  el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { S.g = b.dataset.g; S.sub = ''; save(); rerender(); });
  el.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => { S.sub = S.sub === b.dataset.sub ? '' : b.dataset.sub; save(); rerender(); });
  el.querySelectorAll('[data-lang]').forEach(b => b.onclick = () => { S.lang = S.lang === b.dataset.lang ? '' : b.dataset.lang; save(); rerender(); });
  $('[data-clr]')?.addEventListener('click', () => { sessionStorage.removeItem(F_KEY); S.lang = ''; S.sub = ''; save(); rerender(); });
  $('[data-flt]')?.addEventListener('click', () => go('/leads/filter'));
  $('[data-q]')?.addEventListener('click', () => searchSheet());
  $('[data-add]')?.addEventListener('click', () => go('/leads/new?lang=' + encodeURIComponent(S.lang || 'english')));
  $('[data-selon]')?.addEventListener('click', () => { selMode = true; sel.clear(); rerender(); });
  $('[data-selx]')?.addEventListener('click', () => { selMode = false; sel.clear(); rerender(); });
  $('[data-selall]')?.addEventListener('click', () => { ctx.items.forEach(i => sel.add(i.id)); rerender(); });
  $('[data-assign]')?.addEventListener('click', () => assignSheet(ctx.items.filter(i => sel.has(i.id))));
  $('[data-bstage]')?.addEventListener('click', () => bulkStageSheet(ctx.items.filter(i => sel.has(i.id))));
  $('[data-more]')?.addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true; b.textContent = 'Yuklanmoqda…';
    try {
      const shown = ctx.items.length; const all = [];
      for (const id of (ctx.part ? ctx.part.cols : ctx.curCol.cols || [])) {
        const r = await api('/api/leads/board?' + query({ col: id, offset: '0', limit: String(Math.min(100, shown + PAGE)), meta: '0' }));
        all.push(...(r.columns[0]?.items || []));
      }
      const list = sortItems(ctx.part?.pred ? all.filter(ctx.part.pred) : all);
      $('[data-list]').innerHTML = list.map(card).join(''); ctx.items.splice(0, ctx.items.length, ...list); bindCards();
      if (list.length <= shown) b.remove(); else { b.disabled = false; b.textContent = 'Yana yuklash'; }
    } catch (x) { toast(x.message, true); b.disabled = false; b.textContent = 'Yana yuklash'; }
  });
  function bindCards() {
    el.querySelectorAll('[data-lead]').forEach(c => {
      const id = c.dataset.lead;
      let t = null, long = false;
      const start = () => { if (!isLead() || selMode) return; long = false; t = setTimeout(() => { long = true; selMode = true; sel.clear(); sel.add(id); navigator.vibrate?.(15); rerender(); }, 450); };
      const stop = () => clearTimeout(t);
      c.addEventListener('touchstart', start, { passive: true }); c.addEventListener('touchend', stop); c.addEventListener('touchmove', stop, { passive: true });
      c.addEventListener('mousedown', start); c.addEventListener('mouseup', stop); c.addEventListener('mouseleave', stop);
      c.addEventListener('contextmenu', e => { if (isLead()) e.preventDefault(); });
      c.onclick = e => {
        if (e.target.closest('[data-call]')) { sessionStorage.setItem('jm_v3_called', JSON.stringify({ id, at: Date.now() })); return; }
        if (long) { long = false; return; }
        if (selMode) { sel.has(id) ? sel.delete(id) : sel.add(id); rerender(); return; }
        go('/lead/' + encodeURIComponent(id));
      };
    });
  }
  bindCards();
}

function searchSheet() {
  const f = getF();
  sheet(`<h3>Qidirish</h3><input class="inp" data-qi type="search" placeholder="Ism, telefon yoki ID" value="${esc(f.q || '')}" style="min-height:48px"><div style="display:grid;grid-template-columns:1fr 1fr;gap:10px"><button type="button" class="btn s" data-qc>Tozalash</button><button type="button" class="btn p" data-qo>Qidirish</button></div>`, { onMount: (s, close) => {
    const inp = s.querySelector('[data-qi]'); setTimeout(() => inp.focus(), 50);
    const apply = v => { const g = getF(); if (v) g.q = v; else delete g.q; sessionStorage.setItem(F_KEY, JSON.stringify(g)); close(); rerender(); };
    s.querySelector('[data-qo]').onclick = () => apply(inp.value.trim());
    s.querySelector('[data-qc]').onclick = () => apply('');
    inp.onkeydown = e => { if (e.key === 'Enter') apply(inp.value.trim()); };
  } });
}

function sortSheet() {
  const opts = [['muhim', 'Muhimlari birinchi', "eslatma vaqti kelgan va muddati o'tganlar tepada"], ['yangi', 'Eng yangisi', 'oxirgi kelgan lidlar tepada'], ['eski', 'Eng eskisi', 'uzoq kutayotganlar tepada'], ['eslatma', 'Eslatma vaqti', "eng yaqin qo'ng'iroq tepada"]];
  if (isLead()) opts.push(['menejer', "Menejer bo'yicha", 'menejer ismi tartibida']);
  sheet(`<h3>Saralash</h3>${opts.map(([k, t, s]) => `<button type="button" data-so="${k}" style="display:flex;align-items:center;gap:12px;min-height:54px;padding:0 14px;border-radius:14px;border:${S.sort === k ? '2px solid #27519F' : '1px solid #DCE3F0'};background:${S.sort === k ? '#E6EDF9' : '#fff'};text-align:left;color:#16233B;width:100%"><span style="width:20px;height:20px;border-radius:10px;box-sizing:border-box;border:${S.sort === k ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span><span style="flex:1"><b style="font-size:14.5px">${t}</b><div style="font-size:12.5px;color:#33415C">${s}</div></span></button>`).join('')}`,
    { onMount: (s, close) => s.querySelectorAll('[data-so]').forEach(b => b.onclick = () => { S.sort = b.dataset.so; save(); close(); rerender(); }) });
}

// ── Menejerga biriktirish (ROP — faqat o'z jamoasi). Bot xabari: server botLiveFeed (menejer almashganini ko'radi) ──
async function managersForMe() {
  const emps = (store.state?.hrEmployees || []).filter(e => /^sotuv[-_]menejeri$|^rop$/.test(String(e.role || '')) && !e.archived && e.status !== 'inactive');
  const extra = (store.state?.salesManagers || []).filter(m => !(store.state?.hrEmployees || []).some(e => e.id === m.id));
  let list = [...emps, ...extra].filter(m => m.name);
  if (roleKey() === 'rop') {
    const t = await api('/api/leads/teams').catch(() => ({ teams: {} }));
    const ids = new Set(Object.entries(t.teams || {}).flatMap(([rop, ms]) => [rop, ...(ms || [])]).map(String));
    if (ids.size) list = list.filter(m => ids.has(String(m.id)));
  }
  return list;
}
async function assignSheet(items) {
  if (!items.length) return;
  const ms = await managersForMe();
  let pick = '';
  const draw = () => `<h3>${items.length} ta lidni biriktirish</h3><div style="font-size:13px;color:#33415C;margin-top:-6px">Bittasini tanlang yoki «Avto · teng» — navbat bilan bo'linadi. Menejerga bot orqali xabar boradi.</div>
    <div style="display:grid;gap:8px;max-height:46vh;overflow:auto">${ms.map(m => `<button type="button" data-m="${esc(m.id)}" style="display:flex;align-items:center;gap:12px;min-height:56px;padding:0 14px;border-radius:16px;border:${pick === String(m.id) ? '2px solid #27519F' : '1px solid #DCE3F0'};background:${pick === String(m.id) ? '#E6EDF9' : '#fff'};text-align:left;width:100%"><b style="flex:1;font-size:14.5px;color:#16233B">${esc(m.name)}</b>${pick === String(m.id) ? svg('check', 18) : ''}</button>`).join('') || empty("Menejer topilmadi")}</div>
    <div style="display:grid;grid-template-columns:1fr 1.6fr;gap:8px"><button type="button" data-auto style="height:52px;border-radius:16px;border:1px solid #C7D3EA;background:#fff;color:#27519F;font-size:13.5px;font-weight:700">Avto · teng</button><button type="button" data-ok ${pick ? '' : 'disabled'} style="height:52px;border:0;border-radius:16px;background:#27519F;color:#fff;font-size:14px;font-weight:700;opacity:${pick ? 1 : .5}">Biriktirish</button></div>`;
  sheet(draw(), { onMount: (s, close) => {
    const bind = () => {
      s.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { pick = b.dataset.m; s.innerHTML = '<div class="grab"></div>' + draw(); bind(); });
      s.querySelector('[data-ok]').onclick = () => run(items.map(i => [i, pick]));
      s.querySelector('[data-auto]').onclick = () => { if (!ms.length) return; run(items.map((i, k) => [i, String(ms[k % ms.length].id)])); };
    };
    const run = async pairs => {
      s.querySelectorAll('button').forEach(b => { b.disabled = true; });
      let ok = 0; const errs = [];
      for (const [it, mid] of pairs) {
        try { await api(`/api/leads/${encodeURIComponent(it.id)}`, { method: 'PATCH', body: { lead: { managerId: mid, updatedAt: it.updatedAt }, language: it.language || 'english' } }); ok++; }
        catch (e) { errs.push(e.message); }
      }
      close(); selMode = false; sel.clear();
      toast(errs.length ? `${ok} ta biriktirildi, ${errs.length} ta xato: ${errs[0]}` : `${ok} ta lid biriktirildi · menejerga bot xabari boradi`, Boolean(errs.length));
      rerender();
    };
    bind();
  } });
}

// ── Ommaviy bosqich: faqat qo'shimcha ma'lumot so'ramaydigan bosqichlar (tashrif sanasi, to'lov — lid kartasida) ──
async function bulkStageSheet(items) {
  if (!items.length) return;
  const reasonsList = (await api('/api/leads/cancel-reasons').catch(() => ({}))).reasons || [];
  // «Yangi lid» — desktopdagi ommaviy «Ustunga ko'chirish» bilan bir xil (Abdulloh, 2026-12-15).
  // «Oldi» (ma'lumot berildi) savollar so'raydi — u har lid kartasida; bu yerda savolsiz bosqichlar
  const OPTS = [['yangi-lidlar', 'Yangi lid · qaytadan'], ['boglanishga-urinilmoqda', 'Urinilmoqda · Olmadi'], ['qaror-jarayonida', "Qarorda · O'ylayapti"]];
  let st = '', reason = '';
  const draw = () => `<h3>${items.length} ta lid · bosqich</h3><div style="font-size:13px;color:#33415C;margin-top:-6px">Tashrif sanasi va to'lov har lidning o'z kartasida belgilanadi.</div>
    ${OPTS.map(([k, l]) => `<button type="button" data-st="${k}" style="min-height:50px;padding:0 14px;border-radius:14px;text-align:left;font-size:14.5px;font-weight:600;color:#16233B;border:${st === k ? '2px solid #27519F' : '1px solid #DCE3F0'};background:${st === k ? '#E6EDF9' : '#fff'};width:100%">${l}</button>`).join('')}
    <div style="display:grid;gap:6px;padding:10px 12px;border-radius:16px;border:1px solid #FCA5A5;background:#FFF5F5"><b style="color:#B91C1C;font-size:14px">Bekor qilish — sababini tanlang</b><div style="display:flex;gap:6px;flex-wrap:wrap">${reasonsList.map(r => `<button type="button" data-rs="${esc(r)}" style="min-height:40px;padding:0 12px;border-radius:12px;border:${st === 'muvaffaqiyatsiz-sotuv' && reason === r ? '2px solid #B91C1C' : '1px solid #FCA5A5'};background:#fff;font-size:13px;font-weight:600;color:#7F1D1D">${esc(r)}</button>`).join('')}</div></div>
    <button type="button" data-ok ${st ? '' : 'disabled'} style="height:52px;border:0;border-radius:16px;background:#27519F;color:#fff;font-size:15px;font-weight:700;opacity:${st ? 1 : .5}">Tasdiqlash</button>`;
  sheet(draw(), { onMount: (s, close) => {
    const bind = () => {
      s.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { st = b.dataset.st; reason = ''; s.innerHTML = '<div class="grab"></div>' + draw(); bind(); });
      s.querySelectorAll('[data-rs]').forEach(b => b.onclick = () => { st = 'muvaffaqiyatsiz-sotuv'; reason = b.dataset.rs; s.innerHTML = '<div class="grab"></div>' + draw(); bind(); });
      s.querySelector('[data-ok]').onclick = async () => {
        s.querySelectorAll('button').forEach(b => { b.disabled = true; });
        let ok = 0; const errs = [];
        for (const it of items) {
          try { await api(`/api/leads/${encodeURIComponent(it.id)}/status`, { method: 'POST', body: { status: st, reason: reason || undefined, updatedAt: it.updatedAt } }); ok++; }
          catch (e) { errs.push(e.message); }
        }
        close(); selMode = false; sel.clear();
        toast(errs.length ? `${ok} ta o'zgardi, ${errs.length} ta xato: ${errs[0]}` : `${ok} ta lid: ${ST.STATUS_LABELS[st] || st}`, Boolean(errs.length));
        rerender();
      };
    };
    bind();
  } });
}

// ── Lid kartasi v3 (N3-Lid*): to'q hero, tez tugmalar, eslatma, Tarix / Ma'lumot / Yozuvlar, pastda «Bosqichni o'zgartirish».
// Qo'ng'iroqdan qaytilganda natija oynasi o'zi ochiladi (Oldi / Olmadi / O'chiq → mavjud bosqich oynalari).
const FLOW5 = [['yangi', 'Yangi'], ['aloqa', 'Urinilmoqda'], ['tashrif', 'Tashrif'], ['dars', 'Dars'], ['qarorda', 'Qarorda'], ['tolov', "To'lov"]];
const groupIdx = st => { if (st === 'yangi-lidlar') return 0; const g = groupOf(st); return g ? FLOW5.findIndex(x => x[0] === g.id) : -1; };
const partLabel = (st, it) => { const g = groupOf(st); const ps = (g?.parts || []).filter(x => x.st.includes(st)); const p = ps.length > 1 && it ? (ps.find(x => x.pred && x.pred(it)) || null) : ps[0]; return p ? p.label.toLowerCase() : ''; };
const when = v => { const d = new Date(v); if (isNaN(d)) return ''; const now = new Date(); const y = new Date(now.getTime() - 864e5);
  return d.toDateString() === now.toDateString() ? `Bugun ${hm(d)}` : d.toDateString() === y.toDateString() ? `Kecha ${hm(d)}` : `${d.getDate()}.${String(d.getMonth() + 1).padStart(2, '0')} ${hm(d)}`; };

export function leadV3(l, { onStage, saveComment }) {
  const tel = String(l.phone || '').replace(/[^\d+]/g, '');
  const comments = (l.comments || []).slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
  const calls = comments.filter(c => /call|contact|qo.ng.iroq/i.test(`${c.type || ''} ${c.text || ''}`));
  const lastCall = calls[0];
  const rems = comments.filter(c => c.reminderAt && !c.done && !c.reminderDone).sort((a, b) => new Date(a.reminderAt) - new Date(b.reminderAt));
  const overdue = rems.filter(c => new Date(c.reminderAt) <= new Date());
  const gi = groupIdx(l.status);
  const cancelled = ST.CANCEL_STATUSES?.includes(l.status);
  const stName = cancelled ? 'Bekor' : (FLOW5[gi]?.[1] || ST.STATUS_LABELS[l.status] || '—');
  const nextName = gi >= 0 && gi < FLOW5.length - 1 ? FLOW5[gi + 1][1] : '';
  const bars = FLOW5.map((_, i) => `<span style="flex:1;height:6px;border-radius:3px;background:${i < gi ? '#86EFAC' : i === gi ? '#5EC8F2' : 'rgba(255,255,255,.3)'}"></span>`).join('');
  const lang = l.language || 'english';
  const hero = `<section class="gd" style="border-radius:26px;padding:18px;color:#fff;display:grid;gap:12px">
    <div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h1 class="h" style="margin:0;font-size:28px;font-weight:700;overflow:hidden;text-overflow:ellipsis">${esc(l.name || '—')}</h1>
      <div style="font-size:15px;color:rgba(255,255,255,.85);margin-top:2px;font-variant-numeric:tabular-nums">${esc(l.phone ? phoneMask(l.phone) : '—')}${tel ? ` <button type="button" data-copy aria-label="Raqamni nusxalash" style="border:0;background:none;color:inherit;opacity:.8;vertical-align:-3px;padding:4px"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15V5a2 2 0 012-2h10"/></svg></button>` : ''}</div></div>
      <div style="display:grid;justify-items:end;gap:4px"><button type="button" data-langch aria-label="Yo'nalishni o'zgartirish" style="display:inline-flex;align-items:center;gap:6px;height:30px;padding:0 10px;border-radius:9px;border:1px solid rgba(255,255,255,.35);background:rgba(255,255,255,.14);color:#fff;font:600 12.5px Inter,system-ui,sans-serif">${miniFlag(lang)}${esc(LNAME[lang] || lang)} <span aria-hidden="true" style="opacity:.8">▾</span></button><span style="font-size:11.5px;color:rgba(255,255,255,.75)">${esc(l.source || (l.leadType === 'target' ? 'Target' : l.leadType === 'promo' ? 'Promo' : l.leadType === 'sorovnoma' ? "So'rovnoma" : 'Organik'))}</span></div></div>
    ${lastCall ? `<div><span style="display:inline-flex;align-items:center;gap:5px;height:26px;padding:0 10px;border-radius:8px;background:rgba(255,255,255,.12);font-size:12px;font-weight:600">${svg('phone', 13)}Oxirgi qo'ng'iroq: ${esc(when(lastCall.createdAt))} · ${calls.length} urinish</span></div>` : ''}
    ${cancelled ? '' : `<div style="display:flex;gap:4px">${bars}</div>`}
    <div style="display:flex;justify-content:space-between;align-items:center;font-size:12.5px"><span><b style="color:#BFE9FB">${esc(stName)}</b>${partLabel(l.status, { enrollStage: l.enroll ? (l.enroll.category === 'naqd' ? 'naqd' : l.enroll.confirmedAt ? 'tas' : l.enroll.registered ? 'reg' : 'kk') : '' }) ? ` <span style="color:#fff">· ${esc(partLabel(l.status, { enrollStage: l.enroll ? (l.enroll.category === 'naqd' ? 'naqd' : l.enroll.confirmedAt ? 'tas' : l.enroll.registered ? 'reg' : 'kk') : '' }))}</span>` : ''}</span>${nextName && !cancelled ? `<span style="color:#fff;font-weight:600">keyingi: ${esc(nextName)}</span>` : ''}</div></section>`;
  const act = (k, ic, t, main = false) => `<button type="button" data-a="${k}" style="height:70px;border-radius:18px;border:${main ? '0' : '1px solid rgba(255,255,255,.9)'};background:${main ? '#27519F' : 'rgba(255,255,255,.72)'};color:${main ? '#fff' : '#27519F'};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;font-size:12.5px;font-weight:700;${main ? 'box-shadow:0 10px 22px rgba(39,81,159,.3)' : ''}">${svg(ic, 21)}<span style="color:${main ? '#fff' : '#16233B'}">${t}</span></button>`;
  const uname = String(l.telegramUsername || (/^@?[A-Za-z]\w{3,}$/.test(String(l.telegram || '')) ? l.telegram : '') || '').replace(/^@/, '');
  const digits = String(l.phone || '').replace(/\D/g, '');
  const tgHref = uname ? `https://t.me/${uname}` : digits.length >= 9 ? `https://t.me/+${digits.length === 9 ? '998' + digits : digits}` : '';
  const acts = `<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${tel ? `<a href="tel:${esc(tel)}" data-call style="height:70px;border-radius:18px;background:#27519F;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;font-size:12.5px;font-weight:700;box-shadow:0 10px 22px rgba(39,81,159,.3)">${svg('phone', 21)}Qo'ng'iroq</a>` : act('nocall', 'phone', "Qo'ng'iroq", true)}${tgHref ? `<a href="${esc(tgHref)}" target="_blank" rel="noopener" style="height:70px;border-radius:18px;border:1px solid rgba(255,255,255,.9);background:rgba(255,255,255,.72);color:#27519F;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;font-size:12.5px;font-weight:700">${svg('send', 21)}<span style="color:#16233B">Telegram</span></a>` : act('notg', 'send', 'Telegram')}${act('sms', 'sms', 'SMS')}${act('rem', 'bell', 'Eslatma')}</div>`;
  const alert = rems.length ? `<button type="button" data-a="rems" class="g" style="border-radius:18px;padding:12px 14px;display:flex;align-items:center;gap:10px;color:#16233B;width:100%;text-align:left"><span style="color:${overdue.length ? '#B91C1C' : '#B45309'}">${svg('clock', 20)}</span><span style="flex:1;font-size:13.5px;font-weight:600">${overdue.length ? `${overdue.length} ta eslatma · ${esc(when(overdue[0].reminderAt))} · o'tdi` : `Eslatma · ${esc(when(rems[0].reminderAt))}`}</span><b style="color:${overdue.length ? '#B91C1C' : '#27519F'};font-size:14px">Ko'rish ›</b></button>` : '';
  const tab = sessionStorage.getItem('jm_v3_ltab') || 'tarix';
  const seg = `<div style="position:sticky;top:0;z-index:12;margin:0 -16px;padding:calc(var(--safe-t, 0px) + 8px) 16px 8px;background:rgba(238,242,250,.97);-webkit-backdrop-filter:blur(20px);backdrop-filter:blur(20px)"><div class="seg" role="tablist">${[['tarix', `Tarix · ${comments.length}`], ['info', "Ma'lumot"], ['fayl', 'Yozuvlar']].map(([k, t]) => `<button type="button" data-tab="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div></div>`;
  const evIc = c => c.reminderAt ? ['clock', '#B45309', '#FEF3C7'] : /call|contact/i.test(c.type || '') ? ['phone', '#B45309', '#FEF3C7'] : /stage|status/i.test(c.type || '') ? ['right', '#15803D', '#DCFCE7'] : /sms|telegram/i.test(c.type || '') ? ['send', '#27519F', '#E6EDF9'] : ['chat', '#27519F', '#E6EDF9'];
  const tl = comments.slice(0, 40).map((c, i, a) => { const [ic, fc, bc] = evIc(c); return `<div style="display:flex;gap:12px"><div style="display:flex;flex-direction:column;align-items:center"><span style="width:36px;height:36px;border-radius:18px;background:${bc};color:${fc};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(ic, 17)}</span>${i < a.length - 1 ? '<span style="flex:1;width:2px;background:#B8C6E0;margin:4px 0"></span>' : ''}</div>
    <div class="g" style="flex:1;min-width:0;border-radius:16px;padding:10px 12px;margin-bottom:10px;display:grid;gap:4px"><div style="display:flex;justify-content:flex-end;font-size:12px;color:#33415C">${esc(when(c.createdAt))}</div><div style="font-size:13.5px;line-height:1.4;white-space:pre-wrap;word-break:break-word">${esc(c.text || '')}</div><div style="font-size:12px;color:#33415C">${esc(c.author || 'Tizim')}</div></div></div>`; }).join('') || `<div style="font-size:13px;color:#33415C;text-align:center;padding:14px">Hali izoh yo'q</div>`;
  const comp = `<div class="g" style="border-radius:18px;padding:6px 6px 6px 14px;display:flex;align-items:center;gap:6px"><input data-cmt aria-label="Izoh" placeholder="Izoh yozing…" style="flex:1;min-width:0;border:0;background:transparent;font:15px Inter,system-ui,sans-serif;outline:0;min-height:44px;color:#16233B"><button type="button" data-a="rem" aria-label="Eslatma qo'yish" style="width:44px;height:44px;border-radius:12px;border:0;background:#E6EDF9;color:#27519F;display:flex;align-items:center;justify-content:center">${svg('clock', 18)}</button><button type="button" data-save aria-label="Saqlash" style="width:44px;height:44px;border-radius:12px;border:0;background:#27519F;color:#fff;display:flex;align-items:center;justify-content:center">${svg('send', 17)}</button></div>`;
  const kv = (k, v, req = false) => { const miss = !v || v === '—'; return `<div style="display:flex;justify-content:space-between;gap:10px;min-height:36px;align-items:center;border-bottom:1px solid rgba(22,35,59,.07);font-size:13.5px"><span style="color:#33415C">${esc(k)}${req ? ' <b style="color:#B91C1C">*</b>' : ''}</span><b style="text-align:right;${miss ? 'color:#B45309;font-weight:600' : ''}">${miss ? '—' : esc(v)}</b></div>`; };
  const blk = (t, rows, edit = false) => `<section class="g" style="border-radius:20px;padding:6px 14px 4px"><div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:11.5px;font-weight:700;letter-spacing:.6px;text-transform:uppercase;color:#4A5873;padding:8px 0 2px">${t}</span>${edit ? `<a href="#/lead/${encodeURIComponent(l.id)}/edit" style="height:36px;padding:0 10px;border-radius:10px;background:#E6EDF9;color:#27519F;font-weight:700;font-size:12.5px;display:inline-flex;align-items:center">✎ Tahrirlash</a>` : ''}</div>${rows}</section>`;
  const pi = l.pmtInfo || {};
  const info = blk('Asosiy', kv('Ism', l.name, true) + kv('Telefon', l.phone ? phoneMask(l.phone) : '', true) + kv('2-telefon', l.phone2 ? phoneMask(l.phone2) : '') + kv('Til', LNAME[lang] || lang, true) + kv('Manba', l.source || l.leadType, true) + kv('Menejer', mgrName(l.managerId) || 'Biriktirilmagan'), true)
    + blk("Ta'lim", kv('Holat', pi.institutionType === 'none' ? "Maktabda o'qimaydi" : pi.school || l.school ? "Maktab o'quvchisi" : '') + kv('Maktab', pi.school || pi.schoolName || l.school) + kv('Sinf', pi.grade) + kv('Yosh', l.age) + kv('Daraja', l.level))
    + blk('Loyiha', kv('Dastur', l.program || (l.twoSixStatus ? '2+6' : '')) + kv('Ota-ona', l.parentName || l.parentPhone) + kv("Qo'shilgan", l.createdAt ? when(l.createdAt) : ''));
  const files = (l.attachments || []).slice(0, 20).map(a => `<a href="${esc(String(a.url || a))}" target="_blank" rel="noopener" class="g" style="display:flex;align-items:center;gap:10px;min-height:48px;padding:0 14px;border-radius:14px;color:#16233B">${svg('file', 18)}<span style="flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(String(a.name || a.url || a).split('/').pop())}</span></a>`).join('') || `<a href="#/lead/${encodeURIComponent(l.id)}/calls" class="g" style="display:flex;align-items:center;justify-content:center;min-height:48px;border-radius:14px;font-weight:700">Qo'ng'iroq yozuvlari ›</a>`;
  const body = tab === 'info' ? info : tab === 'fayl' ? files : comp + `<div>${tl}</div>`;
  const html = `<div style="display:grid;gap:10px;padding-bottom:80px">
    <div style="display:flex;align-items:center;gap:10px"><button type="button" class="g" data-back aria-label="Orqaga" style="width:44px;height:44px;border-radius:22px;border:0;display:flex;align-items:center;justify-content:center;color:#16233B">${svg('back', 20)}</button><div style="flex:1;font-size:14px;font-weight:600;color:#4A5873">Lidlar · ${esc(stName)}</div>${isLead() ? `<button type="button" class="g" data-a="asg" aria-label="Menejer biriktirish" style="width:44px;height:44px;border-radius:22px;border:0;display:flex;align-items:center;justify-content:center;color:#16233B">${svg('users', 19)}</button>` : ''}</div>
    ${hero}${acts}${alert}${enrollBlock(l)}${seg}${body}</div>
    <div style="position:fixed;left:12px;right:12px;bottom:max(10px, calc(var(--safe-b,0px) - 18px));z-index:15"><button type="button" data-stage class="gd" style="width:100%;height:52px;border-radius:18px;color:#fff;font-size:15px;font-weight:700;border:0;display:flex;align-items:center;justify-content:center;gap:8px">Bosqichni o'zgartirish ${svg('right', 16)}</button></div>`;
  return { html, nobar: true, mount(el) {
    const F = () => import('./leadflow.js');
    el.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { sessionStorage.setItem('jm_v3_ltab', b.dataset.tab); dispatchEvent(new HashChangeEvent('hashchange')); });
    el.querySelector('[data-stage]').onclick = () => onStage(l);
    mountEnrollBlock(el, l);
    // Yo'nalishni o'zgartirish (ingliz ↔ nemis ↔ koreys ↔ PMT) — sotuv menejeri ham
    el.querySelector('[data-langch]')?.addEventListener('click', () => {
      if (l.enroll?.studentId || l.activeStudentId) return toast("Guruhga yozilgan lidning yo'nalishini o'zgartirib bo'lmaydi", true);
      sheet(`<h3>Yo'nalishni o'zgartirish</h3><div style="font-size:13px;color:#4A5873;margin-top:-6px">${esc(l.name || '')} · hozir ${esc(LNAME[lang] || lang)}</div>${['english', 'german', 'korean', 'pmt'].map(k => `<button type="button" data-nl="${k}" ${k === lang ? 'disabled' : ''} style="display:flex;align-items:center;gap:12px;width:100%;min-height:54px;padding:0 14px;border-radius:14px;border:${k === lang ? '2px solid #27519F' : '1px solid #DCE3F0'};background:${k === lang ? '#E6EDF9' : '#fff'};font:700 15px Inter,system-ui,sans-serif;color:#16233B">${miniFlag(k)}${esc(LNAME[k] || k)}${k === lang ? '<span style="margin-left:auto;font-size:12px;color:#27519F">hozirgi</span>' : ''}</button>`).join('')}`,
        { onMount: (s2, close) => s2.querySelectorAll('[data-nl]:not([disabled])').forEach(b => b.onclick = async () => {
          b.disabled = true;
          try { const SL = await import('./sales.js'); await SL.saveLead(b.dataset.nl, { ...l, language: b.dataset.nl }); close(); toast(`Yo'nalish: ${LNAME[b.dataset.nl]}`); dispatchEvent(new HashChangeEvent('hashchange')); }
          catch (e) { toast(e.message, true); b.disabled = false; }
        }) });
    });
    el.querySelector('[data-copy]')?.addEventListener('click', async () => { try { await navigator.clipboard.writeText(l.phone); toast('Raqam nusxalandi'); } catch { toast(l.phone); } });
    el.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => { const M = await F();
      ({ notg: () => toast("Telegram uchun raqam yoki username yo'q", true), nocall: () => toast("Telefon raqami yo'q", true), sms: M.smsSheet, rem: M.reminderSheet, asg: M.assignSheet, rems: x => M.commentsSheet(x) })[b.dataset.a]?.(l); });
    el.querySelector('[data-save]')?.addEventListener('click', async () => { const i = el.querySelector('[data-cmt]'); const t = i.value.trim(); if (!t) return; try { await saveComment(t); } catch (e) { toast(e.message, true); } });
    el.querySelector('[data-call]')?.addEventListener('click', () => sessionStorage.setItem('jm_v3_called', JSON.stringify({ id: l.id, at: Date.now() })));
    // Qo'ng'iroqdan qaytilganda — natija oynasi
    const onVis = () => {
      if (document.visibilityState !== 'visible') return;
      let c; try { c = JSON.parse(sessionStorage.getItem('jm_v3_called') || 'null'); } catch { c = null; }
      if (!c || c.id !== l.id || Date.now() - c.at < 3000 || Date.now() - c.at > 3 * 3600e3) return;
      sessionStorage.removeItem('jm_v3_called'); document.removeEventListener('visibilitychange', onVis);
      callResult(l, Math.round((Date.now() - c.at) / 1000));
    };
    document.addEventListener('visibilitychange', onVis);
  } };
}

// Qo'ng'iroq natijasi: Oldi → «Ma'lumot berildi» oynasi (savollar), Olmadi / O'chiq → «Bog'lanishga urinilmoqda» oynasi (sabab, eslatma)
function callResult(l, secs) {
  const dur = secs > 0 ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}` : '';
  const big = (k, t, c) => `<button type="button" data-r="${k}" style="height:56px;border-radius:16px;border:1px solid ${c}55;background:#fff;color:${c};font-size:14.5px;font-weight:700">${t}</button>`;
  sheet(`<h3 style="margin:0">Qo'ng'iroq natijasi</h3><div style="font-size:13px;color:#33415C;margin-top:-6px">${esc(l.name || '')}${dur ? ' · ' + dur : ''} · «O'chiq» ham «Olmadi»ga yoziladi</div>
    <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">${big('oldi', 'Oldi', '#15803D')}${big('olmadi', 'Olmadi', '#B91C1C')}${big('ochiq', "O'chiq", '#B91C1C')}</div>
    <button type="button" class="btn s" data-x>Keyinroq</button>`, { onMount: (s, close) => s.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => {
      close(); const M = await import('./leadflow.js');
      M.stageFlow(l, b.dataset.r === 'oldi' ? 'malumot-berildi' : 'boglanishga-urinilmoqda');
    }) });
}
