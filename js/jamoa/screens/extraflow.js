// Qo'shimcha oynalar: J-SalesStats, SalesPlanParams, ScriptEdit, SmsTemplates, SchoolAdd, BookCard, TargetPlan, ManualMetric,
// TeacherSchedule, TimetableMonth, TimetableEdit, ClosedTime, AsstSession, AsstAttendanceMonth
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, iso, monthKey, monthName, loadState } from '../core.js';
import { tophead, iconbtn, pickRow, backhead, card, seg, wirehead, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, bar } from '../ui.js';
import { groupsList, staffName } from './teach.js';

const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const foot = (ok = 'Saqlash') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, 'check', 'p', 'data-ok')}</div>`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }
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
    <div style="display:flex;gap:8px;overflow-x:auto;flex-shrink:0;scrollbar-width:none">${LG.map(([k, l]) => chip(k, l)).join('')}</div>
    <div style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Menejer<button type="button" data-mgp style="display:flex;align-items:center;gap:10px;height:50px;padding:0 14px;border-radius:16px;background:rgba(255,255,255,.85);border:1px solid rgba(22,35,59,.10);font-size:15px;font-weight:500;color:${C.navy};text-align:left"><span style="flex:1">${esc((store.state.salesManagers || []).find(m => m.id === mg)?.name || 'Barcha menejerlar')}</span><span style="color:${C.muted};display:flex">${svg('right', 18)}</span></button></div>
    ${seg([['assigned', 'Biriktirilgan kun'], ['crm', "CRM'ga tushgan kun"]], basis, 'bs')}
    ${f.error ? empty(f.error) : `<div class="card g" style="border-radius:24px;padding:14px;gap:6px"><div style="text-align:center;font-size:12px;font-weight:800;letter-spacing:.4px;color:${C.muted}">${esc(FULL[lang].toUpperCase())} — JAMI ${total} TA · KONVERSIYA ${conv}%</div>
      ${steps.map((st, i) => `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;display:flex;justify-content:center"><div style="width:${W[i] || 50}%;height:34px;border-radius:8px;background:${BG[i] || C.brand};color:#fff;font-size:13px;font-weight:800;display:flex;align-items:center;justify-content:center">${st.count}</div></div><span style="width:120px;font-size:12px;font-weight:600">${esc(st.label)}</span></div>`).join('')}</div>
    <div class="g" style="border-radius:22px;padding:14px"><div style="display:flex;justify-content:space-between"><b style="font-size:15px">Chiqib ketganlar (Bekor)</b><b>${f.dropped?.count || 0}</b></div>${top.map(k => dr(k, rs[k] || 0)).join('')}
      ${others.length ? `<button type="button" data-more style="padding-top:6px;font-size:12px;color:${C.brand};font-weight:600">+ boshqa sabablar ›</button>` : ''}</div>`}`,
    mount(el) { const nav = p => go('/sales/stats?' + new URLSearchParams({ lang, mg, b: basis, f: from, t: to, ...p }), true);
      el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => nav({ lang: b.dataset.lg }));
      el.querySelector('[data-mgp]').onclick = () => sheet(`<h3>Menejer</h3>${[['', 'Barcha menejerlar'], ...(store.state.salesManagers || []).map(m => [m.id, m.name])].map(([k, l]) => `<button type="button" class="opt ${k === mg ? 'on' : ''}" data-mp="${esc(k)}">${esc(l)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-mp]').forEach(x => x.onclick = () => { c(); nav({ mg: x.dataset.mp }); }) });
      el.querySelector('[data-more]') && (el.querySelector('[data-more]').onclick = () => sheet(`<h3>Boshqa sabablar</h3>${others.map(([k, n]) => dr(k, n)).join('')}`));
      el.querySelector('[data-cal]').onclick = () => sheet(`<h3>Davr</h3><div class="grid2">${field('Boshlanish', `id="f" type="date" value="${from}"`)}${field('Tugash', `id="t" type="date" value="${to}"`)}</div>${btn("Ko'rish", 'check', 'p', 'data-ok')}`, { onMount: (s2, c) => s2.querySelector('[data-ok]').onclick = () => { c(); nav({ f: s2.querySelector('#f').value, t: s2.querySelector('#t').value }); } });
      el.querySelectorAll('[data-bs]').forEach(b => b.onclick = () => nav({ b: b.dataset.bs })); } };
});

// ── J-SalesPlanParams: individual reja ─────────────────────────────────────
export function planParams(mgId = '') {
  const ms = store.state.salesManagers || []; const plans = store.state.individualSalesPlans || {};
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
    ${select('Menejer', [['', '—'], ...(store.state.salesManagers || []).map(m => [m.id, m.name])], b.managerId || '', 'id="mg"')}${select('Lid turi', [['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo']], b.leadType || 'organic', 'id="lt"')}${select('Bosqich', BSTAGES, BSTAGES.some(x => x[0] === b.status) ? b.status : 'yangi-oquvchi', 'id="st"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = ev => { const v = q => s.querySelector(q).value.trim();
      const item = { ...b, studentName: v('#nm'), name: v('#nm'), studentId: v('#sid'), phone: v('#ph'), address: v('#ad'), managerId: v('#mg'), managerName: (store.state.salesManagers || []).find(m => m.id === v('#mg'))?.name || '', leadType: v('#lt'), status: v('#st'), updatedAt: new Date().toISOString() };
      saveBtn(ev, () => patchState('bookRoadmap', list.map((x, k) => k === i ? item : x)), 'Saqlandi', close); };
  });
}

// ── J-TargetPlan ───────────────────────────────────────────────────────────
export function targetPlan(mk = monthKey()) {
  const all = store.state.targetMonitoringPlan || {}; const p = all[mk] || {};
  open(`<h3>Rejani kiritish</h3>${select('Oy', months(), mk, 'id="mo"')}${field('Budget (USD)', 'id="bu" type="number"', p.budget || '')}<div class="grid2">${field('Lid soni', 'id="ls" type="number"', p.lidSoni || '')}${field('Lid narxi ($)', 'id="lp" readonly')}</div>
    <div class="grid2">${field('Sifatli lid soni', 'id="ks" type="number"', p.kvalLidSoni || '')}${field('Sifatli lid narxi ($)', 'id="kp" readonly')}</div>${field('Lid → sifatli %', 'id="pc" readonly')}${foot()}`, (s, close) => {
    const calc = () => { const b = +s.querySelector('#bu').value, l = +s.querySelector('#ls').value, k = +s.querySelector('#ks').value; s.querySelector('#lp').value = l ? (b / l).toFixed(2) : ''; s.querySelector('#kp').value = k ? (b / k).toFixed(2) : ''; s.querySelector('#pc').value = l ? (k / l * 100).toFixed(1) : ''; };
    ['#bu', '#ls', '#ks'].forEach(q => s.querySelector(q).oninput = calc); calc();
    s.querySelector('#mo').onchange = e => { close(); targetPlan(e.target.value); };
    s.querySelector('[data-ok]').onclick = ev => { const budget = +s.querySelector('#bu').value, lidSoni = +s.querySelector('#ls').value, kvalLidSoni = +s.querySelector('#ks').value;
      saveBtn(ev, () => patchState('targetMonitoringPlan', { ...all, [s.querySelector('#mo').value]: { budget, lidSoni, kvalLidSoni, kvalLidPct: lidSoni ? Math.round(kvalLidSoni / lidSoni * 1000) / 10 : 0 } }), 'Reja saqlandi', close); };
  });
}

// ── J-ManualMetric ─────────────────────────────────────────────────────────
const METRICS = { 'sotuv-menejeri': ['Sotuv menejerlari', [['calls', "Bajarilgan qo'ng'iroqlar soni"], ['call-minutes', 'Gaplashilgan daqiqalar']]], oqituvchi: ["O'qituvchilar", [['student-rating', "O'quvchilar bergan kunlik reyting"], ['syllabus-progress', "Syllabus bo'yicha ketish (%)"], ['quiz-score', 'Oraliq nazorat natijasi (%)']]], yordamchi: ['Yordamchi ustozlar', [['hw-checked', 'Tekshirilgan uy vazifalari soni'], ['hw-sla', 'Tekshirish tezligi (soat)'], ['chat-activity', 'Chatlardagi faollik'], ['risky-students', '"Xavfli guruh" o\'quvchilari soni'], ['hw-completion', 'Haftalik vazifa topshirish foizi'], ['csat', 'Kurator CSAT']]] };
export function manualMetric() {
  open(`<h3>Ko'rsatkichni kiritish</h3>${select('Rol', Object.entries(METRICS).map(([k, v]) => [k, v[0]]), 'sotuv-menejeri', 'id="rl"')}<div data-mt></div>${field('Sana', `id="dt" type="date" value="${iso()}"`)}${field('Qiymat', 'id="vl" type="number" step="0.1"')}${field('Izoh (ixtiyoriy)', 'id="nt"')}${foot()}`, (s, close) => {
    const paint = () => { s.querySelector('[data-mt]').innerHTML = select("Ko'rsatkich", METRICS[s.querySelector('#rl').value][1], '', 'id="mk"'); };
    s.querySelector('#rl').onchange = paint; paint();
    s.querySelector('[data-ok]').onclick = ev => { const value = Number(s.querySelector('#vl').value); if (s.querySelector('#vl').value === '') return toast('Qiymatni kiriting', true);
      const item = { id: 'mm_' + Date.now(), roleKey: s.querySelector('#rl').value, metricKey: s.querySelector('#mk').value, employeeId: null, date: s.querySelector('#dt').value, value, note: s.querySelector('#nt').value.trim(), createdAt: Date.now() };
      saveBtn(ev, () => patchState('manualMetrics', [...(store.state.manualMetrics || []), item]), 'Saqlandi', close); };
  });
}

// ── J-TeacherSchedule: ustoz ish jadvali (teachers[].workHours) ────────────
const WD = [['1', 'Du'], ['2', 'Se'], ['3', 'Ch'], ['4', 'Pa'], ['5', 'Ju'], ['6', 'Sh']];
export function teacherSchedule(tid) {
  const ts = store.state.teachers || []; const t = ts.find(x => x.id === tid) || ts[0]; if (!t) return toast("Ustoz yo'q", true);
  const w = JSON.parse(JSON.stringify(t.workHours || {}));
  const line = d => w[d]?.from && w[d]?.to ? `${w[d].from}–${w[d].to}` : 'Belgilanmagan';
  const rowH = ([d, l]) => { const on = w[d]?.from && w[d]?.to; return `<button type="button" data-day="${d}" style="display:flex;align-items:center;gap:12px;height:48px;padding:0 14px;border-radius:14px;border:1px solid rgba(22,35,59,.08);background:${on ? 'rgba(255,255,255,.95)' : 'rgba(22,35,59,.05)'};color:${on ? C.navy : C.muted};font-size:15px;text-align:left"><b style="width:26px">${l}</b><span style="flex:1;font-weight:${on ? 700 : 500}">${line(d)}</span>${svg('right', 16)}</button>`; };
  open(`<h3>Ustoz ish jadvali</h3>${select("O'qituvchi", ts.map(x => [x.id, x.name]), t.id, 'id="tc"')}<div style="display:flex;gap:14px;font-size:12px;color:${C.muted};align-items:center"><span style="display:flex;align-items:center;gap:5px"><i style="width:12px;height:12px;border-radius:4px;background:#fff;border:1px solid rgba(22,35,59,.15)"></i>Ish vaqti (oq)</span><span style="display:flex;align-items:center;gap:5px"><i style="width:12px;height:12px;border-radius:4px;background:rgba(22,35,59,.08)"></i>Belgilanmagan (och kulrang)</span></div>
    <div data-days style="display:flex;flex-direction:column;gap:6px">${WD.map(rowH).join('')}</div><div class="grid2">${btn('Yopish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, (s, close) => {
    const paint = () => { s.querySelector('[data-days]').innerHTML = WD.map(rowH).join(''); bind(); };
    const bind = () => s.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { const d = b.dataset.day; const box = b.parentElement;
      b.outerHTML = `<div data-ed="${d}" style="display:flex;align-items:flex-end;gap:6px;padding:6px;border-radius:14px;background:rgba(255,255,255,.95)"><b style="width:26px;align-self:center">${WD.find(x => x[0] === d)[1]}</b>${field('', `type="time" data-s value="${esc(w[d]?.from || '')}"`)}${field('', `type="time" data-e value="${esc(w[d]?.to || '')}"`)}<button type="button" class="ib g" style="width:40px;height:50px;flex:none;color:${C.ok}" data-k aria-label="Tayyor">${svg('check', 16)}</button></div>`;
      const ed = box.querySelector(`[data-ed="${d}"]`); ed.querySelector('[data-k]').onclick = () => { const f = ed.querySelector('[data-s]').value, to = ed.querySelector('[data-e]').value; if (f && to) w[d] = { from: f, to }; else delete w[d]; paint(); }; });
    bind();
    s.querySelector('#tc').onchange = e => { close(); teacherSchedule(e.target.value); };
    s.querySelector('[data-ok]').onclick = ev => { s.querySelectorAll('[data-ed]').forEach(ed => { const d = ed.dataset.ed, f = ed.querySelector('[data-s]').value, to = ed.querySelector('[data-e]').value; if (f && to) w[d] = { from: f, to }; else delete w[d]; });
      const out = {}; WD.forEach(([d]) => { if (w[d]?.from && w[d]?.to) out[d] = { from: w[d].from, to: w[d].to }; });
      saveBtn(ev, () => patchState('teachers', ts.map(x => x.id === t.id ? { ...x, workHours: out } : x)), 'Saqlandi', close); };
  });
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
const PAL = ['#27519F', '#0E7490', '#7C3AED', '#F59E0B', '#15803D', '#DC2626', '#DB2777', '#4B5870'];
route('/timetable/month', async ({ q }) => {
  const mk = q.m || monthKey(); const tid = q.t || ''; const [y, m] = mk.split('-').map(Number);
  const allG = ((await groupsList()).groups || []).filter(g => g.status !== 'finished' && !g.archived);
  const gs = allG.filter(g => !tid || g.teacherId === tid || g.secondTeacherId === tid);
  const cKey = g => g.courseId || g.salesLang || g.courseName || 'x';
  const keys = [...new Set(allG.map(cKey))]; const col = g => PAL[keys.indexOf(cKey(g)) % PAL.length];
  const cName = g => g.courseName || ({ english: 'Ingliz tili', russian: 'Rus tili', pmt: 'PMT' })[g.salesLang] || g.courseId || 'Kurs';
  const days = new Date(y, m, 0).getDate(); const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const per = d => { const wd = new Date(y, m - 1, d).getDay() || 7; const ds = `${mk}-${String(d).padStart(2, '0')}`; const wds = g => (g.weekdays || []).length ? g.weekdays.map(Number) : g.days === 'toq' ? [1, 3, 5] : g.days === 'juft' ? [2, 4, 6] : g.days === 'daily' ? [1, 2, 3, 4, 5, 6] : []; return gs.filter(g => wds(g).includes(wd) && (!g.startDate || g.startDate <= ds) && (!g.endDate || g.endDate >= ds)).sort((a, b) => String(a.timeStart || '').localeCompare(String(b.timeStart || ''))); };
  const cells = Array(first).fill('<div></div>').concat(Array.from({ length: days }, (_, i) => { const ds = `${mk}-${String(i + 1).padStart(2, '0')}`; const L = per(i + 1); const today = ds === iso();
    return `<a href="#/timetable?d=${new Date(y, m - 1, i + 1).getDay() || 7}" title="${L.length} dars" style="min-height:58px;border-radius:10px;padding:4px;display:flex;flex-direction:column;gap:2px;background:${today ? T.brand : 'rgba(255,255,255,.75)'};${today ? `outline:2px solid ${C.brand};` : ''}color:${C.navy}"><span style="font-weight:800;font-size:11px">${i + 1}</span>${L.slice(0, 4).map(g => `<span style="height:6px;border-radius:3px;background:${col(g)}"></span>`).join('')}${L.length > 4 ? `<span style="font-size:9px;color:${C.muted};font-weight:700">+${L.length - 4}</span>` : ''}</a>`; })).join('');
  const legend = [...new Map(gs.map(g => [cKey(g), g])).values()].map(g => `<span style="display:inline-flex;align-items:center;gap:5px;font-size:12px;color:${C.muted}"><i style="width:10px;height:10px;border-radius:3px;background:${col(g)}"></i>${esc(cName(g))}</span>`).join('');
  const prev = iso(new Date(y, m - 2, 1)).slice(0, 7), next = iso(new Date(y, m, 1)).slice(0, 7);
  const tIds = [...new Set(allG.flatMap(g => [g.teacherId, g.secondTeacherId]).filter(Boolean))];
  return { html: `${tophead('Oylik jadval', `${cap(monthName(m - 1))} ${y}`, iconbtn('filter', 'Filtr', '', false, 'data-flt'))}
    ${pickRow('Ustoz', tid ? (staffName(tid) || tid) : 'Barcha ustozlar', 'data-tpk')}
    ${card(`<div style="display:flex;align-items:center;justify-content:space-between"><button type="button" class="ib g" data-m="${prev}" aria-label="Oldingi oy">${svg('back', 18)}</button><b>${esc(cap(monthName(m - 1)))} ${y}</b><button type="button" class="ib g" data-m="${next}" aria-label="Keyingi oy">${svg('right', 18)}</button></div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px;text-align:center;font-size:12px;font-weight:700;color:${C.muted}">${['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'].map(x => `<span>${x}</span>`).join('')}</div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:4px">${cells}</div>${legend ? `<div style="display:flex;flex-wrap:wrap;gap:10px">${legend}</div>` : ''}`, '', 'gap:8px')}`,
    mount(el) { const nav = p => go('/timetable/month?' + new URLSearchParams({ m: mk, t: tid, ...p }), true);
      el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => nav({ m: b.dataset.m }));
      el.querySelector('[data-tpk]').onclick = () => sheet(`<h3>Ustoz</h3>${[['', 'Barcha ustozlar'], ...tIds.map(id => [id, staffName(id) || id])].map(([k, l]) => `<button type="button" class="opt ${k === tid ? 'on' : ''}" data-tp="${esc(k)}">${esc(l)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-tp]').forEach(x => x.onclick = () => { c(); nav({ t: x.dataset.tp }); }) });
      el.querySelector('[data-flt]').onclick = () => { const mgr = ['admin', 'rop'].includes(store.cab);
        sheet(`<h3>Filtr</h3>${select('Oy', months(), mk, 'id="fm"')}${btn("Ko'rsatish", 'check', 'p', 'data-ok')}${mgr ? `<div class="grid2">${btn('Ish jadvali', 'clock', 's sm', 'data-ws')}${btn("Kunlarni ko'chirish", 'cal', 's sm', 'data-ct')}</div>` : ''}`, { onMount: (s2, c) => {
          s2.querySelector('[data-ok]').onclick = () => { c(); nav({ m: s2.querySelector('#fm').value }); };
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
export async function timetableEdit(slot) {
  const r = await api('/api/students?' + new URLSearchParams({ lifecycle: 'active', pageSize: '50' })).catch(() => ({ data: [] }));
  open(`<h3>Biriktirish</h3><div style="font-size:13px;color:${C.muted}">${esc(slot.assistantName || 'Yordamchi')} · ${esc(slot.label || `${dateLabel(slot.date)} ${slot.time}`)}</div>${select("O'quvchi", [['', '— Tanlang —'], ...(r.data || []).map(s => [s.id, s.name])], '', 'id="st"')}${select('Dars davomiyligi (daqiqa)', [['30', '30 daqiqa']], '30', 'id="du" disabled')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = ev => { const sid = s.querySelector('#st').value; if (!sid) return toast("O'quvchini tanlang", true);
      saveBtn(ev, () => api('/api/assistant-sessions/bookings', { method: 'POST', body: { assistantId: slot.assistantId, studentId: sid, date: slot.date, start: slot.time } }), 'Biriktirildi', close); };
  });
}

// ── J-AsstAttendanceMonth: yordamchi ustoz oylik davomati ──────────────────
route('/asst/attendance', async ({ q }) => {
  const pat = q.p || 'mwf'; const mk = monthKey(); const aa = store.state.assistantAttendance || {};
  const rows = Object.entries(aa).filter(([k]) => k.startsWith(mk)).flatMap(([, v]) => Object.entries(v || {}).map(([sid, d]) => ({ sid, d })));
  const by = {}; rows.forEach(({ sid, d }) => { const b = by[sid] ||= { sid, n: 0, tot: 0, info: d }; b.tot++; if (d === true || d?.present) b.n++; });
  const stu = id => (store.state.students || []).find(s => s.id === id);
  return { nobar: true, html: `${backhead('Yordamchi ustoz davomati')}<div style="font-size:12.5px;color:${C.muted}">Ingliz tili — oylik davomat</div>
    <div class="seg"><button type="button" class="${pat === 'mwf' ? 'on' : ''}" data-p="mwf">Du, Chor, Jum</button><button type="button" class="${pat === 'tts' ? 'on' : ''}" data-p="tts">Sesh, Pay, Shan</button></div>
    ${card(sect('Tariflar') + kv('15 daq', '75 000 / oy') + kv('30 daq', '150 000 / oy') + kv('60 daq', '300 000 / oy'), '', 'gap:6px')}
    ${Object.values(by).length ? card(Object.values(by).map(b => row(avatar(stu(b.sid)?.name || "O'quvchi", 38), stu(b.sid)?.name || b.sid, `${b.info?.duration || 30} daq${b.info?.assistantName ? ' · ' + b.info.assistantName : ''}`, `<b>${b.n}/${b.tot}</b>`)).join(''), 'tight') : empty("Bu oyda yordamchi davomati yo'q")}
    ${['admin', 'rop'].includes(store.cab) ? btn("+ Ustoz qo'shish", '', 's', 'data-addt') : ''}`,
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
