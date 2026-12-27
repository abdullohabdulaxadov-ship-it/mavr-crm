// Qo'shimcha oynalar: J-SalesStats, SalesPlanParams, ScriptEdit, SmsTemplates, SchoolAdd, BookCard, TargetPlan, ManualMetric,
// TeacherSchedule, TimetableMonth, TimetableEdit, ClosedTime, AsstSession, AsstAttendanceMonth
import { route, store, api, esc, toast, sheet, go, back, fmt, dateLabel, iso, monthKey, monthName, loadState, holidayName } from '../core.js';
import { tophead, iconbtn, pickRow, backhead, card, seg, wirehead, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, bar } from '../ui.js';
import { groupsList, staffName } from './teach.js';
// Ishdan bo'shaganlar tanlash ro'yxatida chiqmaydi
const activeMgrs = () => (store.state.salesManagers || []).filter(m => !(store.state.hrEmployees || []).some(x => x.id === m.id && (x.status === 'inactive' || x.archived)));

const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const foot = (ok = 'Saqlash') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, 'check', 'p', 'data-ok')}</div>`;
// Kanvasdagi sheet sarlavhasi: nom + o'ngda X (Yopish) tugmasi
const xhead = title => `<div style="display:flex;align-items:flex-start;gap:10px"><h2 class="h" style="flex:1;min-width:0;margin:0;font-size:21px;font-weight:700;color:${C.navy}">${esc(title)}</h2><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);color:${C.navy};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('x', 18)}</button></div>`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }
// Kanvas sheet bloklari (J-TeacherSchedule / J-TimetableEdit): 21px sarlavha + «Yopish», 50px tanlash qatorlari, 50px tugmalar
const CS_X = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"></path></svg>';
const CS_CHEV = '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18l6-6-6-6"></path></svg>';
const csHead = (title, sub = '') => `<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:#16233B">${esc(title)}</h2>${sub ? `<div style="font-size:13px;color:#4B5870;margin-top:2px">${esc(sub)}</div>` : ''}</div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,0.07);color:#16233B;display:flex;align-items:center;justify-content:center;flex-shrink:0">${CS_X}</button></div>`;
// Tanlash qatori: ko'rinishi kanvas tugmasi, ichida shaffof <select> (telefon tanlagichi ochiladi)
const csPick = (label, opts, value, id, disabled = false) => `<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:#4B5870">${esc(label)}<span style="position:relative;display:flex;align-items:center;gap:10px;height:50px;padding:0 14px;border-radius:16px;background:rgba(255,255,255,0.85);border:1px solid rgba(22,35,59,0.10);font-size:15px;font-weight:500;color:#16233B;text-align:left;box-sizing:border-box"><span data-pv style="flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc((opts.find(o => o[0] === value) || opts[0] || ['', '—'])[1])}</span><span style="color:#4B5870;display:flex">${CS_CHEV}</span><select id="${id}"${disabled ? ' disabled' : ''} aria-label="${esc(label)}" style="position:absolute;inset:0;width:100%;height:100%;opacity:0;cursor:pointer;font-size:16px">${opts.map(([v, l]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></span></label>`;
const csFoot = (a, b) => `<div style="display:flex;gap:10px"><button type="button" data-x style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:rgba(255,255,255,0.75);color:#16233B;border:1px solid rgba(22,35,59,0.10)">${esc(a)}</button><button type="button" data-ok style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:#27519F;color:#FFFFFF;border:0;box-shadow:0 8px 20px rgba(39,81,159,0.30)">${esc(b)}</button></div>`;
function csOpen(html, fn, h = 0) {
  sheet(html, { onMount: (s, close) => { s.classList.add('cs'); if (h) s.style.minHeight = `min(${h}px, 88vh)`;
    s.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
    s.querySelectorAll('select').forEach(x => x.addEventListener('change', () => { const v = x.closest('span')?.querySelector('[data-pv]'); if (v) v.textContent = x.selectedOptions[0]?.textContent || ''; }));
    fn(s, close); } });
}
async function patchState(key, value) { const r = await api('/api/state', { method: 'PATCH', body: { [key]: value } }); store.state[key] = r?.state?.[key] ?? value; }
async function saveBtn(ev, fn, ok, close) { const b = ev.currentTarget; b.disabled = true; try { await fn(); close?.(); toast(ok); refresh(); } catch (e) { toast(e.message, true); b.disabled = false; } }
const LANGS = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Vazifaga yordam'], ['programming', 'Dasturlash']];
const months = () => Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setMonth(d.getMonth() - 2 + i); const k = iso(d).slice(0, 7); return [k, `${monthName(d.getMonth())} ${d.getFullYear()}`]; });

// ── J-SalesStats: sotuv voronkasi ──────────────────────────────────────────
route('/sales/stats', async ({ q }) => {
  // Voronka — Lidlar V2 bosqichlari (js/leadStagesV2.js): Yangi → Urinilmoqda → Tashrifga yozildi → O'quvchiga aylandi + Bekor
  const LG = [['english', 'Ingliz'], ['german', 'Nemis'], ['korean', 'Koreys'], ['russian', 'Rus'], ['math', 'Matematika'], ['ielts', 'IELTS/CEFR'], ['pmt', 'PMT']];
  const FULL = { english: 'Ingliz tili', german: 'Nemis tili', korean: 'Koreys tili', russian: 'Rus tili', math: 'Matematika', ielts: 'IELTS / CEFR', pmt: 'PMT' };
  const lang = q.lang || 'english', mg = q.mg || '', basis = q.b || 'assigned';
  const from = q.f || `${monthKey()}-01`, to = q.t || iso();
  const f = await api('/api/leads/funnel?' + new URLSearchParams({ course: lang, from, to, basis, ...(mg ? { manager: mg } : {}) })).catch(e => ({ error: e.message }));
  const steps = f.steps || []; const total = f.total || 0; const conv = total ? ((steps[3]?.count || 0) / total * 100).toFixed(1) : '0';
  const W = [100, 86, 70, 56], BG = ['#27519F', '#2E5DB0', '#3568C4', '#15803D'];
  const top = ['Narx qimmat', 'Vaqti mos emas', 'Boshqa markazni tanladi', 'Sifatsiz lid'];
  const ALIAS = { 'Qimmat': 'Narx qimmat', "Vaqti to'g'ri kelmadi": 'Vaqti mos emas' };
  const rs = {}; (f.dropped?.reasons || []).forEach(r => { const k = ALIAS[r.reason] || r.reason; rs[k] = (rs[k] || 0) + r.count; });
  const others = Object.entries(rs).filter(([k]) => !top.includes(k));
  const chip = (k, l) => `<button type="button" data-lg="${k}" style="background:${k === lang ? C.navy : 'rgba(255,255,255,.6)'};color:${k === lang ? '#fff' : C.navy};border:1px solid ${k === lang ? C.navy : 'rgba(255,255,255,.9)'};height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:600;white-space:nowrap;flex-shrink:0">${l}</button>`;
  const dr = (l, n) => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span>${esc(l)}</span><b>${n}</b></div>`;
  return { html: `${wirehead('Sotuv voronkasi', "Lidlarning bosqichdan bosqichga o'tish tahlili", iconbtn('cal', 'Sana', '', false, 'data-cal'))}
    <div style="display:flex;gap:8px"><a href="#/sales/stats" class="chip on">Voronka</a><a href="#/team" class="chip">Jamoalar</a><a href="#/sales/target" class="chip">Target</a></div>
    <div class="hs" style="flex-shrink:0">${LG.map(([k, l]) => chip(k, l)).join('')}</div>
    <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Menejer<button type="button" data-mgp style="display:flex;align-items:center;gap:10px;height:50px;padding:0 14px;border-radius:16px;background:rgba(255,255,255,.85);border:1px solid rgba(22,35,59,.10);font-size:15px;font-weight:500;color:${C.navy};text-align:left"><span style="flex:1">${esc(activeMgrs().find(m => m.id === mg)?.name || 'Barcha menejerlar')}</span><span style="color:${C.muted};display:flex">${svg('right', 18)}</span></button></div>
    ${seg([['assigned', 'Biriktirilgan kun'], ['crm', "CRM'ga tushgan kun"]], basis, 'bs')}
    ${f.error ? empty(f.error) : `<div class="card g" style="border-radius:24px;padding:14px;gap:6px"><div style="text-align:center;font-size:12px;font-weight:800;letter-spacing:.4px;color:${C.muted}">${esc(FULL[lang].toUpperCase())} — JAMI ${total} TA · KONVERSIYA ${conv}%</div>
      ${steps.map((st, i) => `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;display:flex;justify-content:center"><div style="width:${W[i] || 50}%;height:34px;border-radius:8px;background:${BG[i] || C.brand};color:#fff;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center">${st.count}</div></div><span style="width:120px;font-size:12px;font-weight:600">${esc(st.label)}</span></div>`).join('')}</div>
    <div class="g" style="border-radius:22px;padding:14px"><div style="display:flex;justify-content:space-between"><b style="font-size:15px">Chiqib ketganlar (Bekor)</b><b>${f.dropped?.count || 0}</b></div>${top.map(k => dr(k, rs[k] || 0)).join('')}
      ${others.length ? `<button type="button" data-more style="padding-top:6px;font-size:12px;color:${C.brand};font-weight:600">+ boshqa sabablar ›</button>` : ''}</div>`}`,
    mount(el) { const nav = p => go('/sales/stats?' + new URLSearchParams({ lang, mg, b: basis, f: from, t: to, ...p }), true);
      el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => nav({ lang: b.dataset.lg }));
      el.querySelector('[data-mgp]').onclick = () => sheet(`<h3>Menejer</h3>${[['', 'Barcha menejerlar'], ...activeMgrs().map(m => [m.id, m.name])].map(([k, l]) => `<button type="button" class="opt ${k === mg ? 'on' : ''}" data-mp="${esc(k)}">${esc(l)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-mp]').forEach(x => x.onclick = () => { c(); nav({ mg: x.dataset.mp }); }) });
      el.querySelector('[data-more]') && (el.querySelector('[data-more]').onclick = () => sheet(`<h3>Boshqa sabablar</h3>${others.map(([k, n]) => dr(k, n)).join('')}`));
      el.querySelector('[data-cal]').onclick = () => sheet(`<h3>Davr</h3><div class="grid2">${field('Boshlanish', `id="f" type="date" value="${from}"`)}${field('Tugash', `id="t" type="date" value="${to}"`)}</div>${btn("Ko'rish", 'check', 'p', 'data-ok')}`, { onMount: (s2, c) => s2.querySelector('[data-ok]').onclick = () => { c(); nav({ f: s2.querySelector('#f').value, t: s2.querySelector('#t').value }); } });
      el.querySelectorAll('[data-bs]').forEach(b => b.onclick = () => nav({ b: b.dataset.bs })); } };
});

// ── J-SalesPlanParams: individual reja ─────────────────────────────────────
export function planParams(mgId = '') {
  const ms = activeMgrs(); const plans = store.state.individualSalesPlans || {};
  open(`<h3>Individual reja</h3>${select('Menejer', ms.map(m => [m.id, m.name]), mgId || ms[0]?.id || '', 'id="mg"')}${select('Oy', months(), monthKey(), 'id="mo"')}
    ${field("Jami sotuv summasi (so'm)", 'id="ta" type="number" inputmode="numeric"')}<div class="grid2">${field('Sotuvlar soni', 'id="dc" type="number"')}${field("O'rtacha chek", 'id="ac" type="number" readonly')}</div>
    <div style="font-size:12.5px;color:${C.muted}">Reja shu menejerga aynan tanlangan oy uchun qo'llaniladi</div>${foot()}`, (s, close) => {
    const fill = () => { const p = plans[s.querySelector('#mg').value]?.[s.querySelector('#mo').value] || {}; s.querySelector('#ta').value = p.totalAmount || ''; s.querySelector('#dc').value = p.dealsCount || ''; calc(); };
    const calc = () => { const t = Number(s.querySelector('#ta').value), d = Number(s.querySelector('#dc').value); s.querySelector('#ac').value = d ? Math.round(t / d) : ''; };
    s.querySelector('#mg').onchange = fill; s.querySelector('#mo').onchange = fill; s.querySelector('#ta').oninput = calc; s.querySelector('#dc').oninput = calc; fill();
    s.querySelector('[data-ok]').onclick = ev => { const id = s.querySelector('#mg').value; if (!id) return toast('Menejerni tanlang', true);
      const next = { ...plans, [id]: { ...(plans[id] || {}), [s.querySelector('#mo').value]: { totalAmount: Number(s.querySelector('#ta').value) || 0, dealsCount: Number(s.querySelector('#dc').value) || 0, avgCheck: Number(s.querySelector('#ac').value) || 0 } } };
      saveBtn(ev, () => patchState('individualSalesPlans', next), 'Reja saqlandi', close); };
  });
}

// ── J-ScriptEdit ───────────────────────────────────────────────────────────
export function scriptEdit(i = null) {
  const list = store.state.scripts || []; const sc = i == null ? {} : list[i] || {};
  open(`<h3>${i == null ? "Skript qo'shish" : 'Skriptni tahrirlash'}</h3>${field('Sarlavha', 'id="tt"', sc.title || sc.name || '')}${select("Bo'lim", LANGS, sc.category || sc.lang || 'english', 'id="ct"')}${area('Matn', 'id="tx" rows="8"', sc.content || sc.text || '')}
    ${i != null ? btn("O'chirish", 'x', 'd', 'data-del') : ''}${foot()}`, (s, close) => {
    s.querySelector('[data-del]') && (s.querySelector('[data-del]').onclick = ev => { if (confirm("Skript o'chirilsinmi?")) saveBtn(ev, () => patchState('scripts', list.filter((_, k) => k !== i)), "O'chirildi", () => { close(); go('/scripts', true); }); });
    s.querySelector('[data-ok]').onclick = ev => { const title = s.querySelector('#tt').value.trim(); if (!title) return toast('Sarlavhani kiriting', true);
      const item = { ...sc, id: sc.id || 'sc' + Date.now(), title, category: s.querySelector('#ct').value, content: s.querySelector('#tx').value, updatedAt: new Date().toISOString() };
      saveBtn(ev, () => patchState('scripts', i == null ? [...list, item] : list.map((x, k) => k === i ? item : x)), 'Saqlandi', close); };
  });
}

// ── J-SmsTemplates ─────────────────────────────────────────────────────────
export const SMS_TPL = [['Level test eslatmasi', 'Assalomu alaykum, {ism}! Ertaga {vaqt} da level test. Manzil: Andijon, Bobur shoh ko\'chasi. Savol bo\'lsa: +998 90 773 32 32'], ['Sinov darsi', '{ism}, sinov darsingiz {kun} {vaqt} da, {xona}. Mavr o\'quv markazi'], ['Javob bermadi', "Assalomu alaykum! Mavr o'quv markazidan qo'ng'iroq qildik. Qulay vaqtda +998 90 773 32 32 ga qo'ng'iroq qiling."], ["To'lov eslatmasi", "{ism}, {oy} oyi uchun to'lov muddati {sana}. Mavr o'quv markazi"], ['Xush kelibsiz', "Tabriklaymiz! Siz {guruh} guruhiga qo'shildingiz. Mavr o'quv markazi"]];
route('/sms/templates', async () => ({ nobar: true, html: `${backhead('SMS shablonlari')}${card(SMS_TPL.map(([t, x], i) => row(tile('sms', C.brand, T.brand, 36), t, x.slice(0, 60) + '…', chev(), '', `data-i="${i}"`)).join(''), 'tight')}<div style="font-size:12.5px;color:${C.muted}">{ism}, {vaqt}, {kun}, {guruh} — yuborishda almashtiriladi</div>`,
  mount(el) { el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const [t, x] = SMS_TPL[Number(b.dataset.i)]; sheet(`<h3>${esc(t)}</h3>${card(`<div style="font-size:14.5px;line-height:1.5;white-space:pre-wrap">${esc(x)}</div>`)}<div style="font-size:12.5px;color:${C.muted}">${x.length} belgi · ${Math.ceil(x.length / 160)} SMS</div>${btn('Nusxalash', 'check', 'p', 'data-cp')}`, { onMount: (s, close) => s.querySelector('[data-cp]').onclick = async () => { try { await navigator.clipboard.writeText(x); } catch {} close(); toast('Nusxalandi'); } }); }); } }));

// ── J-SchoolAdd ────────────────────────────────────────────────────────────
const REGIONS = ['Andijon shahri', 'Xonobod shahri', 'Andijon tumani', 'Asaka tumani', 'Baliqchi tumani', 'Boʻston tumani', 'Buloqboshi tumani', 'Izboskan tumani', 'Jalolquduq tumani', 'Marhamat tumani', 'Oltinkoʻl tumani', 'Paxtaobod tumani', 'Qoʻrgʻontepa tumani', 'Shahrixon tumani', 'Ulugʻnor tumani', 'Xoʻjaobod tumani'];
export function schoolAdd() {
  open(`<h3>Maktab qo'shish</h3><div class="seg"><button type="button" class="on" data-m="one">Bittalab</button><button type="button" data-m="xls">Excel import</button></div><div data-b></div>`, (s, close) => {
    const one = () => { s.querySelector('[data-b]').innerHTML = `${field('Maktab nomi', 'id="nm" placeholder="21 yoki Xususiy maktab nomi"')}${select('Viloyat', [['Andijon', 'Andijon']], 'Andijon', 'disabled')}${select('Tuman', REGIONS.map(r => [r, r]), REGIONS[0], 'id="rg"')}${field("Mas'ul shaxs", 'id="dn" placeholder="Direktor ismi"')}${field('Telefon', 'id="dp" inputmode="tel"')}${foot()}`;
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-ok]').onclick = ev => { const nm = s.querySelector('#nm').value.trim(); if (!nm) return toast('Maktab nomini kiriting', true); const num = /^\d{1,3}$/.test(nm);
        saveBtn(ev, () => api('/api/schools/record', { method: 'PUT', body: { key: `${s.querySelector('#rg').value}|${num ? String(Number(nm)) : 'xususiy:' + nm}`, record: { name: num ? `${nm}-maktab` : nm, custom: !num, director: { name: s.querySelector('#dn').value.trim(), phone: s.querySelector('#dp').value.trim() } } } }).then(() => loadState(true)), "Maktab qo'shildi", close); }; };
    const xls = () => { s.querySelector('[data-b]').innerHTML = `<div style="font-size:13px;color:${C.muted};line-height:1.5">Excel'dan import CRM kompyuter versiyasida (Maktablar → Import) — ustunlar ko'p va tekshiruv talab qiladi.</div>${btn('Yopish', '', 's', 'data-x')}`; s.querySelector('[data-x]').onclick = close; };
    s.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { s.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); (b.dataset.m === 'one' ? one : xls)(); }); one();
  });
}

// ── J-BookCard: kitob yetkazish kartasi ────────────────────────────────────
// CRM BOOK_ROADMAP_COLUMNS bilan bir xil (status = id)
const BSTAGES = [['yangi-oquvchi', "Yangi o'quvchi"], ['manzil-olindi', 'Manzil olindi'], ['pochtaga-tayyorlandi', 'Pochtaga tayyorlandi'], ['pochtaga-topshirildi', 'Pochtaga topshirildi'], ['pochta-yetib-bordi', 'Pochta yetib bordi']];
export function bookCard(i) {
  const list = store.state.bookRoadmap || []; const b = list[i] || {};
  open(`<h3>Kitob yetkazish</h3>${field('Ism familiya', 'id="nm"', b.studentName || b.name || '')}${field('Student ID', 'id="sid"', b.studentId || b.studentCode || '')}${field('Telefon', 'id="ph" inputmode="tel"', b.phone || '')}${area('Manzil', 'id="ad" rows="2"', b.address || '')}
    ${select('Menejer', [['', '—'], ...activeMgrs().map(m => [m.id, m.name])], b.managerId || '', 'id="mg"')}${select('Lid turi', [['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo'], ['sorovnoma', "So'rovnoma"]], b.leadType || 'organic', 'id="lt"')}${select('Bosqich', BSTAGES, BSTAGES.some(x => x[0] === b.status) ? b.status : 'yangi-oquvchi', 'id="st"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = ev => { const v = q => s.querySelector(q).value.trim();
      const item = { ...b, studentName: v('#nm'), name: v('#nm'), studentId: v('#sid'), phone: v('#ph'), address: v('#ad'), managerId: v('#mg'), managerName: activeMgrs().find(m => m.id === v('#mg'))?.name || '', leadType: v('#lt'), status: v('#st'), updatedAt: new Date().toISOString() };
      saveBtn(ev, () => patchState('bookRoadmap', list.map((x, k) => k === i ? item : x)), 'Saqlandi', close); };
  });
}

// ── J-TargetPlan ───────────────────────────────────────────────────────────
export function targetPlan(mk = monthKey()) {
  const all = store.state.targetMonitoringPlan || {}; const p = all[mk] || {};
  open(`${xhead('Rejani kiritish')}${select('Oy', months(), mk, 'id="mo"')}${field('Budget (USD)', 'id="bu" type="number"', p.budget || '')}<div class="grid2">${field('Lid soni', 'id="ls" type="number"', p.lidSoni || '')}${field('Lid narxi ($)', 'id="lp" readonly')}</div>
    <div class="grid2">${field('Sifatli lid soni', 'id="ks" type="number"', p.kvalLidSoni || '')}${field('Sifatli lid narxi ($)', 'id="kp" readonly')}</div>${field('Lid → sifatli %', 'id="pc" type="number" step="0.1" max="100"', p.kvalLidPct ?? '')}${foot()}`, (s, close) => {
    const calc = () => { const b = +s.querySelector('#bu').value, l = +s.querySelector('#ls').value, k = +s.querySelector('#ks').value; s.querySelector('#lp').value = l ? (b / l).toFixed(2) : ''; s.querySelector('#kp').value = k ? (b / k).toFixed(2) : ''; if (s.querySelector('#pc').dataset.t !== '1') s.querySelector('#pc').value = l && k ? (k / l * 100).toFixed(1) : ''; };
    s.querySelector('#pc').addEventListener('input', e => { e.target.dataset.t = '1'; });
    ['#bu', '#ls', '#ks'].forEach(q => s.querySelector(q).oninput = calc); calc();
    s.querySelector('#mo').onchange = e => { close(); targetPlan(e.target.value); };
    s.querySelector('[data-ok]').onclick = ev => { const raw = q => s.querySelector(q).value.trim(); const budget = raw('#bu'), lidSoni = raw('#ls'), kvalLidSoni = raw('#ks'); // bo'sh maydon — server 400 (0 ga aylanmaydi)
      // Yagona server hisobi: PUT /api/marketing/target/plan (faqat shu oy yozuvi birlashtiriladi)
      const month = s.querySelector('#mo').value, kvalLidPct = s.querySelector('#pc').value;
      saveBtn(ev, async () => { await api('/api/marketing/target/plan', { method: 'PUT', body: { month, budget, lidSoni, kvalLidSoni, kvalLidPct } });
        store.state.targetMonitoringPlan = { ...all, [month]: { budget: Number(budget), lidSoni: Number(lidSoni), kvalLidSoni: Number(kvalLidSoni), kvalLidPct: kvalLidPct === '' ? null : Number(kvalLidPct) } }; }, 'Reja saqlandi', close); };
  });
}

// ── J-ManualMetric: qo'lda kiritish olib tashlangan — «Ko'rsatkichlar manbasi» ekrani (misc.js /analytics/sources)
export function manualMetric() { go('/analytics/sources'); }

// ── J-TeacherSchedule: ustoz ish jadvali (teachers[].workHours) ────────────
const WD = [['1', 'Du'], ['2', 'Se'], ['3', 'Ch'], ['4', 'Pa'], ['5', 'Ju'], ['6', 'Sh']];
export function teacherSchedule(tid) {
  const ts = store.state.teachers || []; const t = ts.find(x => x.id === tid) || ts[0]; if (!t) return toast("Ustoz yo'q", true);
  const w = JSON.parse(JSON.stringify(t.workHours || {}));
  // Kanvas: Du–Sh qatorlari (ish vaqti — to'q, belgilanmagan — kulrang), Ya — dam olish; qator bosilsa vaqt tahriri
  const RS = 'display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid rgba(22,35,59,0.07)';
  const rowH = ([d, l]) => { const on = w[d]?.from && w[d]?.to;
    return `<div role="button" tabindex="0" data-day="${d}" style="${RS};cursor:pointer"><span style="width:34px;font-weight:800">${l}</span><span style="flex:1;font-size:14px;color:${on ? '#16233B' : '#4B5870'};font-weight:600">${on ? `${esc(w[d].from)}–${esc(w[d].to)}` : 'Belgilanmagan'}</span></div>`; };
  const rows = () => WD.map(rowH).join('') + `<div style="${RS}"><span style="width:34px;font-weight:800">Ya</span><span style="flex:1;font-size:14px;color:#B42318;font-weight:600">Dam olish</span></div>`;
  csOpen(`${csHead('Ustoz ish jadvali')}${csPick("O'qituvchi", ts.map(x => [x.id, x.name]), t.id, 'tc')}<div style="display:flex;gap:12px;font-size:12px;font-weight:600;color:#4B5870"><span>Ish vaqti (oq)</span><span>Belgilanmagan (och kulrang)</span></div>
    <div class="g" data-days style="border-radius:22px;padding:6px 14px;display:flex;flex-direction:column;gap:0;font-size:16px;line-height:normal">${rows()}</div>${csFoot('Yopish', 'Saqlash')}`, (s, close) => {
    const paint = () => { s.querySelector('[data-days]').innerHTML = rows(); bind(); };
    const edit = b => { const d = b.dataset.day;
      b.outerHTML = `<div data-ed="${d}" style="${RS}"><span style="width:34px;font-weight:800">${WD.find(x => x[0] === d)[1]}</span><input type="time" data-s aria-label="Boshlanishi" value="${esc(w[d]?.from || '')}" style="flex:1;min-width:0;height:36px;border-radius:10px;border:1px solid rgba(22,35,59,.12);padding:0 8px;font:inherit"><input type="time" data-e aria-label="Tugashi" value="${esc(w[d]?.to || '')}" style="flex:1;min-width:0;height:36px;border-radius:10px;border:1px solid rgba(22,35,59,.12);padding:0 8px;font:inherit"><button type="button" data-k aria-label="Tayyor" style="width:36px;height:36px;border-radius:18px;border:0;background:#27519F;color:#fff;display:flex;align-items:center;justify-content:center">${svg('check', 16)}</button></div>`;
      const ed = s.querySelector(`[data-ed="${d}"]`); ed.querySelector('[data-k]').onclick = () => { const f = ed.querySelector('[data-s]').value, to = ed.querySelector('[data-e]').value; if (f && to && to > f) w[d] = { from: f, to }; else if (!f && !to) delete w[d]; else return toast("Vaqt noto'g'ri", true); paint(); }; };
    const bind = () => s.querySelectorAll('[data-day]').forEach(b => { b.onclick = () => edit(b); b.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit(b); } }; });
    bind();
    s.querySelector('#tc').onchange = e => { close(); teacherSchedule(e.target.value); };
    s.querySelector('[data-ok]').onclick = ev => { s.querySelectorAll('[data-ed]').forEach(ed => { const d = ed.dataset.ed, f = ed.querySelector('[data-s]').value, to = ed.querySelector('[data-e]').value; if (f && to && to > f) w[d] = { from: f, to }; else if (!f && !to) delete w[d]; });
      const out = {}; WD.forEach(([d]) => { if (w[d]?.from && w[d]?.to) out[d] = { from: w[d].from, to: w[d].to }; });
      saveBtn(ev, () => patchState('teachers', ts.map(x => x.id === t.id ? { ...x, workHours: out } : x)), 'Saqlandi', close); };
  }, 694);
}
// ── J-ClosedTime: jadval kunlarini ko'chirish (schedulePattern) ────────────
export function closedTime(tid) {
  const ts = store.state.teachers || []; const t = ts.find(x => x.id === tid) || ts[0]; if (!t) return toast("Ustoz yo'q", true);
  open(`<h3>Jadvalni ko'chirish</h3>${select("O'qituvchi", ts.map(x => [x.id, x.name]), t.id, 'id="tc"')}<div style="display:flex;flex-direction:column;gap:8px">${[['mwf', 'Dushanba-Chorshanba-Juma'], ['tts', 'Seshanba-Payshanba-Shanba']].map(([k, l]) => `<button type="button" class="opt ${t.schedulePattern === k ? 'on' : ''}" data-p="${k}">${l}</button>`).join('')}</div>${foot('Saqlash va ko\'chirish')}`, (s, close) => {
    let pat = t.schedulePattern || 'mwf'; s.querySelectorAll('[data-p]').forEach(b => b.onclick = () => { pat = b.dataset.p; s.querySelectorAll('[data-p]').forEach(x => x.classList.toggle('on', x === b)); });
    s.querySelector('#tc').onchange = e => { close(); closedTime(e.target.value); };
    s.querySelector('[data-ok]').onclick = ev => saveBtn(ev, () => patchState('teachers', ts.map(x => x.id === s.querySelector('#tc').value ? { ...x, schedulePattern: pat } : x)), "Jadval ko'chirildi", close);
  });
}

// ── J-TimetableMonth: oylik jadval ─────────────────────────────────────────
const cap = t => String(t || '').charAt(0).toUpperCase() + String(t || '').slice(1);
// O'zbekiston dam olish kunlari (qat'iy sanalar; diniy bayramlar har yili e'lon qilinadi — bu ro'yxatga kirmaydi)
const HOLI = { '01-01': 'Yangi yil', '03-08': 'Xotin-qizlar kuni', '03-21': "Navro'z", '05-09': 'Xotira va qadrlash kuni', '09-01': 'Mustaqillik kuni', '10-01': "O'qituvchi va murabbiylar kuni", '12-08': 'Konstitutsiya kuni', '12-31': 'Yangi yil arafasi' };
route('/timetable/month', async ({ q }) => {
  const mk = q.m || monthKey(); const tid = q.t || ''; const [y, m] = mk.split('-').map(Number);
  const allG = ((await groupsList()).groups || []).filter(g => g.status !== 'finished' && !g.archived);
  const gs = allG.filter(g => !tid || g.teacherId === tid || g.secondTeacherId === tid);
  const wds = g => (g.weekdays || []).length ? g.weekdays.map(Number) : g.days === 'toq' ? [1, 3, 5] : g.days === 'juft' ? [2, 4, 6] : g.days === 'daily' ? [1, 2, 3, 4, 5, 6] : [];
  const has = set => gs.some(g => wds(g).some(w => set.includes(w)));
  const TOQ = [1, 3, 5], JUFT = [2, 4, 6]; const hasT = has(TOQ), hasJ = has(JUFT);
  const days = new Date(y, m, 0).getDate(); const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const WDS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
  const hol = d => HOLI[`${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`] || holidayName(`${mk}-${String(d).padStart(2, '0')}`);
  let nT = 0, nJ = 0; const hols = [];
  const cell = d => { const wd = new Date(y, m - 1, d).getDay() || 7; const ds = `${mk}-${String(d).padStart(2, '0')}`; const h = hol(d); const today = ds === iso();
    if (h) hols.push([d, h]);
    const bar = !h && wd !== 7 ? (TOQ.includes(wd) && hasT ? '#27519F' : JUFT.includes(wd) && hasJ ? '#0E9F6E' : '') : '';
    if (bar === '#27519F') nT++; if (bar === '#0E9F6E') nJ++;
    const bg = today ? 'background:#16233B;color:#FFFFFF;font-weight:800' : h ? 'background:rgba(180,35,24,.1);color:#B42318' : wd === 7 ? 'color:#B42318' : '';
    return `<a href="#/timetable?d=${wd}" style="padding:7px 4px;border-radius:11px;text-align:center;font-size:13px;font-weight:600;color:${C.navy};${bg}">${d}${h ? '<i style="display:block;font-size:8px;color:#B42318;font-weight:700;margin-top:2px;font-style:italic">bayram</i>' : bar ? `<i style="display:block;height:4px;border-radius:2px;background:${bar};margin-top:4px"></i>` : ''}</a>`; };
  const cells = Array(first).fill('<div></div>').concat(Array.from({ length: days }, (_, i) => cell(i + 1)));
  const tIds = [...new Set(allG.flatMap(g => [g.teacherId, g.secondTeacherId]).filter(Boolean))];
  const lg = (c, t) => `<span><i style="display:inline-block;width:14px;height:4px;border-radius:2px;background:${c};vertical-align:middle"></i> ${t}</span>`;
  const sq = (c, t) => `<span><b style="display:inline-block;width:14px;height:14px;border-radius:4px;background:${c};vertical-align:middle"></b> ${t}</span>`;
  const md = d => `${d}-${monthName(m - 1).toLowerCase()}`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start"><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><button type="button" data-flt style="flex:1;min-width:0;text-align:left;color:${C.navy}"><div style="font-size:13px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(tid ? staffName(tid) || 'Ustoz' : 'Ustoz')} · xona · slot: hammasi</div><div style="font-size:19px;font-weight:700">${esc(cap(monthName(m - 1)))} ${y}</div></button>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <section class="g" style="border-radius:20px;padding:12px"><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'].map(x => `<div style="text-align:center;font-size:11px;font-weight:700;color:#4A5873">${x}</div>`).join('')}${cells.join('')}</div></section>
    <section class="g" style="border-radius:20px;padding:14px"><div style="display:grid;gap:6px;font-size:12px;color:#33415C">${lg('#27519F', 'Toq kunlar guruhlari (Du · Ch · Ju)')}${lg('#0E9F6E', 'Juft kunlar guruhlari (Se · Pa · Sh)')}${sq('#16233B', `Bugun · <span style="color:#B42318">Ya</span> — dam olish`)}${sq('rgba(180,35,24,.25)', hols.length ? `Bayram: ${hols.map(([d, h], i) => i === 0 ? `${md(d)} (${esc(h)})` : md(d)).join(', ')}` : "Bayram: bu oyda yo'q")}</div></section>
    <div style="padding:10px 12px;border-radius:14px;background:rgba(39,81,159,.08);color:#1D3E7D;font-size:12.5px;font-weight:600;line-height:1.45">1-${monthName(m - 1).toLowerCase()} — ${WDS[new Date(y, m - 1, 1).getDay()]}. Kalendardan: toq kunlar guruhi — ${nT} dars, juft kunlar guruhi — ${nJ} dars${hols.length ? ` (${hols.map(([d]) => md(d)).join(' va ')} dam olish)` : ''}.</div></div>`;
  return { html, mount(el) { const nav = p => go('/timetable/month?' + new URLSearchParams({ m: mk, t: tid, ...p }), true);
      el.querySelector('[data-flt]').onclick = () => { const mgr = ['admin', 'rop'].includes(store.cab);
        sheet(`<h3>Filtr</h3>${select('Oy', months(), mk, 'id="fm"')}${select('Ustoz', [['', 'Barcha ustozlar'], ...tIds.map(id => [id, staffName(id) || id])], tid, 'id="ft"')}${btn("Ko'rsatish", 'check', 'p', 'data-ok')}${mgr ? `<div class="grid2">${btn('Ish jadvali', 'clock', 's sm', 'data-ws')}${btn("Kunlarni ko'chirish", 'cal', 's sm', 'data-ct')}</div>` : ''}`, { onMount: (s2, c) => {
          s2.querySelector('[data-ok]').onclick = () => { c(); nav({ m: s2.querySelector('#fm').value, t: s2.querySelector('#ft').value }); };
          s2.querySelector('[data-ws]') && (s2.querySelector('[data-ws]').onclick = () => { c(); teacherSchedule(tid); });
          s2.querySelector('[data-ct]') && (s2.querySelector('[data-ct]').onclick = () => { c(); closedTime(tid); }); } }); }; } };
});

// ── J-AsstSession / TimetableEdit: yordamchi mashg'uloti ───────────────────
export function asstSession(b) {
  const st = { booked: ['Yozilgan', C.brand, T.brand], done: ["O'tdi", C.ok, T.ok], missed: ['Kelmadi', C.bad, T.bad], cancelled: ['Bekor', C.muted, T.grey] }[b.status] || [b.status || '—', C.muted, T.grey];
  open(`<h3>Mashg'ulot</h3><div style="display:flex;align-items:center;gap:10px">${avatar(b.studentName || "O'quvchi", 44)}<div style="flex:1"><b>${esc(b.studentName || "O'quvchi")}</b>${b.source === 'app' || b.createdBy === 'student' ? `<div style="margin-top:3px">${pill('Ilovadan yozildi', C.vio, T.vio)}</div>` : ''}<div style="font-size:12.5px;color:${C.muted}">${esc([b.groupName, b.teacherName].filter(Boolean).join(' · '))}</div></div>${pill(st[0], st[1], st[2])}</div>
    ${card(kv('Vaqt', `${dateLabel(b.date)} ${b.time || b.start || ''}${b.end ? '–' + b.end : ''}`) + (b.weekCount != null ? kv('Haftada', `${b.weekCount}/3`) : '') + kv('Mavzu', b.topic || '—') + kv('Davomiyligi', `${b.duration || 30} daqiqa`) + kv('Yozilgan', b.source === 'app' || b.createdBy === 'student' ? 'Student App orqali' : b.createdBy ? 'Xodim orqali' : '—'), '', 'gap:6px')}
    ${area('Izoh (ustoz va ota-ona ko\'radi)', 'id="nt" rows="2"', b.note || '')}
    <div class="grid3">${btn('Kelmadi', '', 'd', 'data-st="missed"')}${btn('Bekor', '', 's', 'data-st="cancelled"')}${btn("O'tdi", 'check', 'p', 'data-st="done"')}</div>`, (s, close) => {
    s.querySelectorAll('[data-st]').forEach(x => x.onclick = ev => saveBtn(ev, () => api(`/api/assistant-sessions/bookings/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: { status: x.dataset.st, note: s.querySelector('#nt').value.trim() } }), 'Saqlandi', close));
  });
}
// J-AsstSession: mashg'ulot — alohida sahifa (kanvas): o'quvchi kartasi, Mavzu/Davomiyligi/Yozilgan, izoh, Kelmadi · Bekor · O'tdi
route('/booking/:id', async ({ id, q }) => {
  const sh = n => iso(new Date(Date.now() + n * 864e5));
  const r = await api('/api/assistant-sessions/bookings?' + new URLSearchParams({ from: sh(-45), to: sh(30), ...(q.a ? { assistantId: q.a } : {}) })).catch(e => ({ error: e.message }));
  const all = r.bookings || []; const b = all.find(x => String(x.id) === String(id));
  if (!b) return { nobar: true, html: `${backhead("Mashg'ulot")}${empty(r.error || "Mashg'ulot topilmadi", 'calendar')}` };
  // Haftada: shu o'quvchining shu haftadagi (Du–Ya) bekor qilinmagan mashg'ulotlari — tartib raqami / haftalik limit
  const wk = d => { const x = new Date(d + 'T12:00:00Z'); const w = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - w); return x.toISOString().slice(0, 10); };
  const same = all.filter(x => x.studentId === b.studentId && x.status !== 'cancelled' && wk(x.date) === wk(b.date)).sort((a, c) => (a.date + a.start).localeCompare(c.date + c.start));
  const cfg = await api('/api/assistant-sessions/config').catch(() => ({}));
  const P = (t, c, bg) => `<span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:${bg};color:${c};font-size:12px;font-weight:600;white-space:nowrap">${esc(t)}</span>`;
  const when = `${b.date === iso() ? 'Bugun' : dateLabel(b.date)} ${b.start || ''}${b.end ? '–' + b.end : ''}`.trim();
  const ST = { done: ["O'tdi", C.ok, T.ok], missed: ['Kelmadi', C.bad, T.bad], cancelled: ['Bekor', C.muted, T.grey] }[b.status];
  const app = b.source === 'app' || b.createdBy === 'student';
  const KV = (k, v) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13.5px"><span style="color:${C.muted}">${esc(k)}</span><span style="font-weight:600;text-align:right">${esc(v)}</span></div>`;
  const BTN = (attr, bg, col, bd, ic, l) => `<button type="button" ${attr} style="flex:1;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:${bg};color:${col};border:${bd}">${ic ? svg(ic, 18) : ''}${l}</button>`;
  const html = `<div style="display:flex;flex-direction:column;gap:14px;min-height:calc(100dvh - 88px)"><div style="display:flex;align-items:center;gap:10px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><h1 class="h" style="margin:0;flex:1;font-size:20px;font-weight:700;color:#16233B;text-align:center">Mashg'ulot</h1><div style="width:44px"></div></div>
    <div class="g" style="border-radius:26px;padding:16px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;gap:12px">${avatar(b.studentName || "O'quvchi", 54, { src: b.studentAvatar || '', bg: 'linear-gradient(135deg,#5EC8F2,#3568C4)' })}<div style="flex:1;min-width:0"><div style="font-size:19px;font-weight:700">${esc(b.studentName || "O'quvchi")}</div><div style="font-size:13px;color:${C.muted}">${esc([b.groupName, b.teacherName && `${String(b.teacherName).split(' ')[0]} guruhi`].filter(Boolean).join(' · ') || '—')}</div></div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap">${P(when, C.brand, T.brand)}${P(`Haftada ${Math.max(1, same.findIndex(x => x.id === b.id) + 1)}/${cfg.weeklyLimit || 3}`, '#0E7490', 'rgba(14,116,144,0.12)')}${app ? P('Ilovadan yozildi', C.vio, T.vio) : ''}${ST ? P(ST[0], ST[1], ST[2]) : ''}</div></div>
    <div class="g" style="border-radius:22px;padding:14px;display:flex;flex-direction:column;gap:8px">${KV('Mavzu', b.topic || '—')}${KV('Davomiyligi', `${cfg.sessionMinutes || b.duration || 30} daqiqa`)}${KV('Yozilgan', app ? 'Student App orqali' : b.createdBy ? 'Xodim orqali' : '—')}</div>
    <label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Izoh (ustoz va ota-ona ko'radi)<textarea id="nt" aria-label="Izoh" style="height:84px;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,0.8);border:1px solid rgba(22,35,59,0.10);font:inherit;font-size:15px;color:#16233B;resize:none;box-sizing:border-box">${esc(b.note || '')}</textarea></label>
    <div style="flex:1"></div>
    <div style="display:flex;gap:8px">${BTN('data-st="missed"', 'rgba(255,255,255,0.75)', '#16233B', '1px solid rgba(22,35,59,0.10)', 'x', 'Kelmadi')}${BTN('data-st="cancelled"', 'rgba(255,255,255,0.75)', '#16233B', '1px solid rgba(22,35,59,0.10)', '', 'Bekor')}${BTN('data-st="done"', '#15803D', '#FFFFFF', '0', 'check', "O'tdi")}</div></div>`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-st]').forEach(x => x.onclick = async () => { x.disabled = true;
      try { await api(`/api/assistant-sessions/bookings/${encodeURIComponent(b.id)}`, { method: 'PATCH', body: { status: x.dataset.st, note: el.querySelector('#nt').value.trim(), ...(q.a ? { assistantId: q.a } : {}) } }); toast('Saqlandi'); back('/bookings?v=up'); }
      catch (e) { toast(e.message, true); x.disabled = false; } });
  } };
});
export async function timetableEdit(slot) {
  // Faqat ingliz tili faol o'quvchilari (qoida: yordamchi mashg'ulot — ingliz tili), barcha sahifalar (50 tadan)
  const list = [];
  for (let page = 1; page <= 20; page++) {
    const r = await api('/api/students?' + new URLSearchParams({ lifecycle: 'active', subject: 'english', pageSize: '50', page: String(page) })).catch(() => null);
    list.push(...(r?.data || [])); if (!r || page >= (r.pagination?.totalPages || 1)) break;
  }
  const WDS = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
  const d = slot.date ? new Date(slot.date + 'T12:00:00') : null;
  const when = d && !isNaN(d) ? `${WDS[d.getDay()]} ${slot.date === iso() ? '' : dateLabel(slot.date) + ' '}${slot.time || ''}`.replace(/\s+/g, ' ').trim() : (slot.label || slot.time || '');
  csOpen(`${csHead('Biriktirish', `${slot.assistantName || 'Yordamchi'} · ${when}`)}${csPick("O'quvchi", [['', '— Tanlang —'], ...list.map(x => [x.id, x.name])], '', 'st')}${csPick('Dars davomiyligi (daqiqa)', [['30', '30 daqiqa']], '30', 'du')}${csFoot('Bekor', 'Saqlash')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = ev => { const sid = s.querySelector('#st').value; if (!sid) return toast("O'quvchini tanlang", true);
      saveBtn(ev, () => api('/api/assistant-sessions/bookings', { method: 'POST', body: { assistantId: slot.assistantId, studentId: sid, date: slot.date, start: slot.time } }), 'Biriktirildi', close); };
  }, 374);
}

// ── J-AsstAttendanceMonth: yordamchi ustoz oylik davomati ──────────────────
route('/asst/attendance', async ({ q }) => {
  const pat = q.p || 'mwf'; const mk = monthKey(); const aa = store.state.assistantAttendance || {};
  const rows = Object.entries(aa).filter(([k]) => k.startsWith(mk)).flatMap(([, v]) => Object.entries(v || {}).map(([sid, d]) => ({ sid, d })));
  const by = {}; rows.forEach(({ sid, d }) => { const b = by[sid] ||= { sid, n: 0, tot: 0, info: d }; b.tot++; if (d === true || d?.present) b.n++; });
  const stu = id => (store.state.students || []).find(s => s.id === id);
  const sal = await api('/api/v2/salary').catch(() => ({ rows: [] }));
  const as = (sal.rows || []).filter(r => r.kind === 'yordamchi' || r.role === 'yordamchi');
  const wr = (l, sub, v) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${l}<div style="font-size:11.5px;color:#4A5873">${sub}</div></span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${v}</b></div>`;
  const pill = (k, l) => `<button type="button" data-p="${k}" style="white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;${k === pat ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start"><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Ingliz tili — oylik davomat</div><div style="font-size:19px;font-weight:700">Yordamchi ustoz davomati</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <div style="display:flex;gap:6px">${pill('mwf', 'Du, Ch, Ju')}${pill('tts', 'Se, Pa, Sh')}</div>
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Maosh</b>${as.length ? as.map(r => wr(esc(r.name || 'Yordamchi ustoz'), r.gross ? 'fiks · tarif yoʻq' : '—', r.gross ? `${fmt(r.gross)} / oy` : '—')).join('') : wr('Yordamchi ustoz', '—', '—')}</section>
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">O'quvchilar</b>${Object.values(by).length ? Object.values(by).map(b => wr(esc(stu(b.sid)?.name || "O'quvchi"), esc(b.info?.assistantName || '—'), `${b.n}/${b.tot}`)).join('') : wr('—', "Bu oyda yordamchi davomati yoʻq", '')}</section>
    ${['admin', 'rop'].includes(store.cab) ? btn("+ Ustoz qo'shish", '', 's', 'data-addt') : `<div style="font-size:12px;color:#4A5873">Yordamchi ustoz qoʻshish — faqat admin.</div>`}</div>`;
  return { html,
    mount(el) { el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go('/asst/attendance?p=' + b.dataset.p, true)); el.querySelector('[data-addt]') && (el.querySelector('[data-addt]').onclick = () => addAsstTeacher(pat)); } };
});
// CRM'dagi "Yordamchi ustoz qo'shish" (teachers[] ga type: 'yordamchi') bilan bir xil
function addAsstTeacher(pat = 'mwf') {
  open(`<h3>Yordamchi ustoz qo'shish</h3>${field('Ism familiya', 'id="nm"')}${field('Telefon', 'id="ph" inputmode="tel"')}${select('Fan', [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT']], 'english', 'id="sb"')}
    ${select('Dars kunlari', [['mwf', 'Dushanba, Chorshanba, Juma'], ['tts', 'Seshanba, Payshanba, Shanba']], pat, 'id="pt"')}${select('Dars davomiyligi', [['15', '15 daqiqa (75,000/oy)'], ['30', '30 daqiqa (150,000/oy)'], ['60', '60 daqiqa (300,000/oy)']], '30', 'id="du"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = ev => { const name = s.querySelector('#nm').value.trim(); if (!name) return toast('Ismni kiriting', true);
      const t = { id: 't' + Date.now(), name, type: 'yordamchi', subject: s.querySelector('#sb').value, phone: s.querySelector('#ph').value.trim(), schedulePattern: s.querySelector('#pt').value, lessonDuration: parseInt(s.querySelector('#du').value, 10) };
      saveBtn(ev, () => patchState('teachers', [...(store.state.teachers || []), t]), "Ustoz qo'shildi", close); };
  });
}
export { fmt, chev };


// ── Statistika · Target (desktop «Statistika → Target» bilan bir xil: /api/leads/target-stats) ──
route('/sales/target', async ({ q }) => {
  const R = q.r || 'month'; const t = new Date();
  const rng = R === 'prev' ? [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))]
    : R === '30' ? [iso(new Date(t.getTime() - 29 * 864e5)), iso(t)] : R === 'all' ? ['', ''] : [`${monthKey()}-01`, iso(t)];
  const d = await api('/api/leads/target-stats?' + new URLSearchParams({ from: rng[0], to: rng[1] })).catch(e => ({ error: e.message }));
  const pc = (a, b) => b ? Math.round(a / b * 1000) / 10 : 0; const pcs = (a, b) => b ? pc(a, b) + '%' : '—';
  const colr = (v, g, b) => v >= g ? '#15803D' : v <= b ? '#B42318' : '#B45309';
  const box = (l, v, sub, c = C.brand) => `<div class="g" style="border-radius:18px;padding:12px"><div style="font-size:11px;font-weight:700;color:${C.muted};text-transform:uppercase">${l}</div><div class="h" style="font-size:22px;font-weight:700">${v}</div><div style="font-size:12px;color:${c};font-weight:600">${sub}</div></div>`;
  const ln = (l, v) => `<div style="display:flex;justify-content:space-between;gap:8px;padding:6px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span>${l}</span><b style="text-align:right">${v}</b></div>`;
  const sec = (h, inner) => `<section class="g" style="border-radius:20px;padding:14px;display:flex;flex-direction:column;gap:4px"><b class="h" style="font-size:15px;margin-bottom:4px">${h}</b>${inner}</section>`;
  if (d.error) return { html: `${wirehead('Target statistikasi', 'Reklama lidlari')}${empty(d.error)}` };
  const T0 = d.total; const ins = [];
  if (T0.total) {
    const jp = pc(T0.junk, T0.total);
    ins.push([jp >= 30 ? 'bad' : jp >= 15 ? 'mid' : 'good', `Sifatsiz lidlar ${jp}%`]);
    if (T0.fresh) ins.push(['bad', `${T0.fresh} ta lid hali bog'lanilmagan`]);
    const st = [["Sifatli → Bog'lanildi", T0.reached, T0.quality], ["Bog'lanildi → Yozildi", T0.booked, T0.reached], ['Yozildi → Keldi', T0.visited, T0.booked], ['Keldi → Sotuv', T0.won, T0.visited]].filter(x => x[2] >= 3);
    if (st.length) { const w = st.reduce((a, b) => (pc(b[1], b[2]) < pc(a[1], a[2]) ? b : a)); ins.push(['bad', `Eng katta yo'qotish: ${w[0]} (${pc(w[1], w[2])}%)`]); }
    if (d.spend) ins.push(['mid', `Sarf $${d.spend} · 1 lid $${(d.spend / T0.total).toFixed(2)} · 1 o'quvchi ${T0.won ? '$' + (d.spend / T0.won).toFixed(2) : '—'}`]);
  }
  const IC = { bad: '#B42318', mid: '#B45309', good: '#15803D' };
  const html = `${wirehead('Target statistikasi', 'Reklama lidlari — kurs, sifat, tashrif, sotuv')}
    <div style="display:flex;gap:8px"><a href="#/sales/stats" class="chip">Voronka</a><a href="#/team" class="chip">Jamoalar</a><a href="#/sales/target" class="chip on">Target</a></div>
    ${seg([['month', 'Bu oy'], ['prev', "O'tgan oy"], ['30', '30 kun'], ['all', 'Hammasi']], R, 'tr')}
    <div class="grid2">${box('Target lid', T0.total, `${T0.fresh} tasi yangi`, T0.fresh ? '#B42318' : C.brand)}${box('Sifatli', pcs(T0.quality, T0.total), `sifatsiz ${T0.junk}`, colr(pc(T0.quality, T0.total), 85, 70))}${box('Tashrifga keldi', T0.visited, `yozilgan ${T0.booked}`)}${box('Sotuv', T0.won, `lid→sotuv ${pcs(T0.won, T0.total)}`, colr(pc(T0.won, T0.total), 15, 5))}</div>
    ${ins.length ? sec('Ekspert xulosalari', ins.map(([l, t2]) => `<div style="display:flex;gap:10px;align-items:flex-start;font-size:13px;padding:4px 0"><span style="width:9px;height:9px;border-radius:5px;background:${IC[l]};margin-top:5px;flex-shrink:0"></span><span>${esc(t2)}</span></div>`).join('') + '<div style="font-size:11.5px;color:#4A5873">Batafsil tavsiyalar — CRM (kompyuter) → Statistika → Target</div>') : ''}
    ${d.byCourse.map(c => sec(esc(c.label), ln('Lidlar', c.total) + ln('Sifatsiz', `${c.junk} · sifat ${pcs(c.quality, c.total)}`) + ln('Hali yangi', c.fresh || '—') + ln("Bog'lanildi", c.reached) + ln('Tashrifga yozildi / keldi', `${c.booked} / ${c.visited}`) + ln('Sotuv', `<span style="color:${colr(pc(c.won, c.total), 15, 5)}">${c.won} · ${pcs(c.won, c.total)}</span>`) + ln('Tushum', c.revenue ? fmt(c.revenue) + " so'm" : '—'))).join('') || empty("Bu davrda target lid yo'q")}
    ${d.byCampaign.length ? sec('Kampaniyalar', d.byCampaign.map(c => ln(esc(c.name), `${c.total} lid · sifat ${pcs(c.quality, c.total)} · ${c.won} sotuv`)).join('')) : ''}
    ${d.reasons.length ? sec('Rad etish sabablari', d.reasons.map(r => ln(esc(r.reason), r.count)).join('')) : ''}`;
  return { html, mount(el) { el.querySelectorAll('[data-tr]').forEach(b => b.onclick = () => go('/sales/target?r=' + b.dataset.tr, true)); } };
});
