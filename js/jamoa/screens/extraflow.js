// Qo'shimcha oynalar: J-SalesStats, SalesPlanParams, ScriptEdit, SmsTemplates, SchoolAdd, BookCard, TargetPlan, ManualMetric,
// TeacherSchedule, TimetableMonth, TimetableEdit, ClosedTime, AsstSession, AsstAttendanceMonth
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, iso, monthKey, monthName, loadState } from '../core.js';
import { tophead, iconbtn, pickRow, backhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, bar } from '../ui.js';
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
  const lang = q.lang || 'english', mg = q.mg || '', basis = q.b || 'assigned';
  const from = q.f || `${monthKey()}-01`, to = q.t || iso();
  const { COLS } = await import('./sales.js');
  const dOf = l => String((basis === 'assigned' ? (l.assignedAt || l.managerAssignedAt) : null) || l.createdAt || l.date || '').slice(0, 10);
  const list = (store.state.leads?.[lang] || []).filter(l => (!mg || l.managerId === mg) && dOf(l) >= from && dOf(l) <= to);
  const cols = COLS(lang).filter(([id]) => !['sifatsiz-lidlar'].includes(id));
  const order = cols.map(c => c[0]); const idx = s => order.indexOf(s);
  const reached = cols.map(([id]) => list.filter(l => idx(l.status) >= idx(id) && l.status !== 'muvaffaqiyatsiz-sotuv' || l.status === id).length);
  const closed = list.filter(l => l.status === 'tolov-yopildi').length; const conv = list.length ? (closed / list.length * 100).toFixed(1) : '0';
  const max = Math.max(1, reached[0] || 0);
  return { html: `${tophead('Sotuv voronkasi', "Lidlarning bosqichdan bosqichga o'tish tahlili", iconbtn('cal', 'Sana', '', false, 'data-cal'))}
    <div class="chips">${LANGS.map(([k, l]) => `<button type="button" class="chip ${k === lang ? 'on' : ''}" data-lg="${k}">${l}</button>`).join('')}</div>
    ${pickRow('Menejer', (store.state.salesManagers || []).find(m => m.id === mg)?.name || 'Barcha menejerlar', 'data-mgp')}<div class="seg">${[['assigned', 'Biriktirilgan kun'], ['crm', "CRM'ga tushgan kun"]].map(([k, l]) => `<button type="button" class="${k === basis ? 'on' : ''}" data-bs="${k}">${l}</button>`).join('')}</div>
    ${card(`<div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:${C.muted}">${esc(LANGS.find(x => x[0] === lang)[1].toUpperCase())} — JAMI ${list.length} TA · KONVERSIYA ${conv}%</div>
      ${cols.filter(([id]) => id !== 'muvaffaqiyatsiz-sotuv').map(([id, l], i, arr) => { const w = 100 - i * (55 / Math.max(1, arr.length - 1)); const n = list.filter(x => x.status === id).length;
        return `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;display:flex;justify-content:center"><div style="width:${w}%;height:30px;border-radius:9px;background:${id === 'tolov-yopildi' ? C.ok : `rgba(39,81,159,${1 - i * .06})`};color:#fff;font-weight:800;font-size:14px;display:flex;align-items:center;justify-content:center">${n}</div></div><span style="width:120px;font-size:12px;color:${C.muted};font-weight:600;line-height:1.2">${esc(l)}</span></div>`; }).join('')}`, '', 'gap:8px')}`,
    mount(el) { const nav = p => go('/sales/stats?' + new URLSearchParams({ lang, mg, b: basis, f: from, t: to, ...p }), true);
      el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => nav({ lang: b.dataset.lg })); el.querySelector('[data-mgp]').onclick = () => sheet(`<h3>Menejer</h3>${[['', 'Barcha menejerlar'], ...(store.state.salesManagers || []).map(m => [m.id, m.name])].map(([k, l]) => `<button type="button" class="opt ${k === mg ? 'on' : ''}" data-mp="${esc(k)}">${esc(l)}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-mp]').forEach(x => x.onclick = () => { c(); nav({ mg: x.dataset.mp }); }) });
      el.querySelector('[data-cal]').onclick = () => sheet(`<h3>Davr</h3><div class="grid2">${field('Boshlanish', `id="f" type="date" value="${from}"`)}${field('Tugash', `id="t" type="date" value="${to}"`)}</div>${btn("Ko'rish", 'check', 'p', 'data-ok')}`, { onMount: (s2, c) => s2.querySelector('[data-ok]').onclick = () => { c(); nav({ f: s2.querySelector('#f').value, t: s2.querySelector('#t').value }); } }); el.querySelectorAll('[data-bs]').forEach(b => b.onclick = () => nav({ b: b.dataset.bs })); } };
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
    const one = () => { s.querySelector('[data-b]').innerHTML = `${select('Viloyat', [['Andijon', 'Andijon']], 'Andijon', 'disabled')}${select('Tuman', REGIONS.map(r => [r, r]), REGIONS[0], 'id="rg"')}${field('Maktab nomi yoki raqami', 'id="nm" placeholder="21 yoki Xususiy maktab nomi"')}${field("Mas'ul shaxs (direktor)", 'id="dn"')}${field('Telefon', 'id="dp" inputmode="tel"')}${foot()}`;
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-ok]').onclick = ev => { const nm = s.querySelector('#nm').value.trim(); if (!nm) return toast('Maktab nomini kiriting', true); const num = /^\d{1,3}$/.test(nm);
        saveBtn(ev, () => api('/api/schools/record', { method: 'PUT', body: { key: `${s.querySelector('#rg').value}|${num ? String(Number(nm)) : 'xususiy:' + nm}`, record: { name: num ? `${nm}-maktab` : nm, custom: !num, director: { name: s.querySelector('#dn').value.trim(), phone: s.querySelector('#dp').value.trim() } } } }).then(() => loadState(true)), "Maktab qo'shildi", close); }; };
    const xls = () => { s.querySelector('[data-b]').innerHTML = `<div style="font-size:13px;color:${C.muted};line-height:1.5">Excel'dan import CRM kompyuter versiyasida (Maktablar → Import) — ustunlar ko'p va tekshiruv talab qiladi.</div>${btn('Yopish', '', 's', 'data-x')}`; s.querySelector('[data-x]').onclick = close; };
    s.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { s.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); (b.dataset.m === 'one' ? one : xls)(); }); one();
  });
}

// ── J-BookCard: kitob yetkazish kartasi ────────────────────────────────────
const BSTAGES = ['Yangi', 'Tayyorlanmoqda', "Yo'lda", 'Yetkazildi', 'Bekor qilindi'];
export function bookCard(i) {
  const list = store.state.bookRoadmap || []; const b = list[i] || {};
  open(`<h3>Kitob yetkazish</h3>${field('Ism familiya', 'id="nm"', b.studentName || b.name || '')}${field('Student ID', 'id="sid"', b.studentId || b.studentCode || '')}${field('Telefon', 'id="ph" inputmode="tel"', b.phone || '')}${area('Manzil', 'id="ad" rows="2"', b.address || '')}
    ${select('Menejer', [['', '—'], ...(store.state.salesManagers || []).map(m => [m.id, m.name])], b.managerId || '', 'id="mg"')}${select('Lid turi', [['organic', 'Organik'], ['target', 'Target'], ['promo', 'Promo']], b.leadType || 'organic', 'id="lt"')}${select('Bosqich', BSTAGES.map(x => [x, x]), b.status || b.stage || 'Yangi', 'id="st"')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = ev => { const v = q => s.querySelector(q).value.trim();
      const item = { ...b, studentName: v('#nm'), name: v('#nm'), studentId: v('#sid'), phone: v('#ph'), address: v('#ad'), managerId: v('#mg'), managerName: (store.state.salesManagers || []).find(m => m.id === v('#mg'))?.name || '', leadType: v('#lt'), status: v('#st'), stage: v('#st'), updatedAt: new Date().toISOString() };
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
  const wh = t.workHours || {};
  open(`<h3>Ustoz ish jadvali</h3>${select("O'qituvchi", ts.map(x => [x.id, x.name]), t.id, 'id="tc"')}<div style="display:flex;gap:12px;font-size:12px;color:${C.muted}"><span>■ Ish vaqti</span><span style="opacity:.5">■ Belgilanmagan</span></div>
    ${WD.map(([d, l]) => `<div style="display:flex;align-items:center;gap:8px"><b style="width:28px">${l}</b>${field('', `type="time" data-s="${d}" value="${esc(wh[d]?.from || '')}"`)}<span>–</span>${field('', `type="time" data-e="${d}" value="${esc(wh[d]?.to || '')}"`)}</div>`).join('')}${foot()}`, (s, close) => {
    s.querySelector('#tc').onchange = e => { close(); teacherSchedule(e.target.value); };
    s.querySelector('[data-ok]').onclick = ev => { const w = {}; WD.forEach(([d]) => { const f = s.querySelector(`[data-s="${d}"]`).value, to = s.querySelector(`[data-e="${d}"]`).value; if (f && to) w[d] = { from: f, to }; });
      saveBtn(ev, () => patchState('teachers', ts.map(x => x.id === t.id ? { ...x, workHours: w } : x)), 'Saqlandi', close); };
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
route('/timetable/month', async ({ q }) => {
  const mk = q.m || monthKey(); const tid = q.t || ''; const [y, m] = mk.split('-').map(Number);
  const gs = ((await groupsList()).groups || []).filter(g => g.status !== 'finished' && (!tid || g.teacherId === tid || g.secondTeacherId === tid));
  const days = new Date(y, m, 0).getDate(); const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
  const per = d => { const wd = new Date(y, m - 1, d).getDay() || 7; const ds = `${mk}-${String(d).padStart(2, '0')}`; return gs.filter(g => (g.weekdays || []).includes(wd) && (!g.startDate || g.startDate <= ds) && (!g.endDate || g.endDate >= ds)).length; };
  const cells = Array(first).fill('<div></div>').concat(Array.from({ length: days }, (_, i) => { const n = per(i + 1); const today = `${mk}-${String(i + 1).padStart(2, '0')}` === iso();
    return `<a href="#/timetable?d=${mk}-${String(i + 1).padStart(2, '0')}" style="aspect-ratio:1;border-radius:12px;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;background:${today ? C.brand : n ? 'rgba(255,255,255,.8)' : 'transparent'};color:${today ? '#fff' : n ? C.navy : C.muted}"><b style="font-size:14px">${i + 1}</b>${n ? `<span style="font-size:10px">${n} dars</span>` : ''}</a>`; })).join('');
  const prev = iso(new Date(y, m - 2, 1)).slice(0, 7), next = iso(new Date(y, m, 1)).slice(0, 7);
  return { nobar: true, html: `${backhead('Oylik jadval')}<div style="display:flex;align-items:center;justify-content:space-between"><button type="button" class="ib g" data-m="${prev}" aria-label="Oldingi">${svg('back', 18)}</button><b>${esc(monthName(m - 1))} ${y}</b><button type="button" class="ib g" data-m="${next}" aria-label="Keyingi">${svg('right', 18)}</button></div>
    ${select('Ustoz', [['', 'Barcha ustozlar'], ...[...new Set(gs.concat().map(g => g.teacherId).filter(Boolean))].map(id => [id, staffName(id) || id])], tid, 'id="tc"')}
    ${card(`<div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px;text-align:center;font-size:12px;font-weight:700;color:${C.muted}">${['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'].map(x => `<span>${x}</span>`).join('')}</div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px">${cells}</div>`, '', 'gap:8px')}
    ${['admin', 'rop'].includes(store.cab) ? `<div class="grid2">${btn('Ish jadvali', 'clock', 's sm', 'data-ws')}${btn("Kunlarni ko'chirish", 'cal', 's sm', 'data-ct')}</div>` : ''}`,
    mount(el) { const nav = p => go('/timetable/month?' + new URLSearchParams({ m: mk, t: tid, ...p }), true);
      el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => nav({ m: b.dataset.m })); el.querySelector('#tc').onchange = e => nav({ t: e.target.value });
      el.querySelector('[data-ws]') && (el.querySelector('[data-ws]').onclick = () => teacherSchedule(tid)); el.querySelector('[data-ct]') && (el.querySelector('[data-ct]').onclick = () => closedTime(tid)); } };
});

// ── J-AsstSession / TimetableEdit: yordamchi mashg'uloti ───────────────────
export function asstSession(b) {
  const st = { booked: ['Yozilgan', C.brand, T.brand], done: ["O'tdi", C.ok, T.ok], missed: ['Kelmadi', C.bad, T.bad], cancelled: ['Bekor', C.muted, T.grey] }[b.status] || [b.status || '—', C.muted, T.grey];
  open(`<h3>Mashg'ulot</h3><div style="display:flex;align-items:center;gap:10px">${avatar(b.studentName || "O'quvchi", 44)}<div style="flex:1"><b>${esc(b.studentName || "O'quvchi")}</b><div style="font-size:12.5px;color:${C.muted}">${esc([b.groupName, b.teacherName].filter(Boolean).join(' · '))}</div></div>${pill(st[0], st[1], st[2])}</div>
    ${card(kv('Vaqt', `${dateLabel(b.date)} ${b.time || b.start || ''}${b.end ? '–' + b.end : ''}`) + (b.weekCount != null ? kv('Haftada', `${b.weekCount}/3`) : '') + kv('Mavzu', b.topic || '—') + kv('Davomiyligi', `${b.duration || 30} daqiqa`) + kv('Yozilgan', b.source === 'app' ? 'Student App orqali' : b.source || '—'), '', 'gap:6px')}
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
    ${Object.values(by).length ? card(Object.values(by).map(b => row(avatar(stu(b.sid)?.name || "O'quvchi", 38), stu(b.sid)?.name || b.sid, `${b.info?.duration || 30} daq${b.info?.assistantName ? ' · ' + b.info.assistantName : ''}`, `<b>${b.n}/${b.tot}</b>`)).join(''), 'tight') : empty("Bu oyda yordamchi davomati yo'q")}`,
    mount(el) { el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => go('/asst/attendance?p=' + b.dataset.p, true)); } };
});
export { fmt, chev };
