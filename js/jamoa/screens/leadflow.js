// Lid oqimi: bosqich oynalari (CRM modallari bilan bir xil maydonlar) va lid kartasi amallari
// J-LeadContactFail, LeadInfo, LeadLevelTest, LeadTestResult, LeadDirection, LeadTrial, LeadTrialMove,
// LeadDecision, LeadPayment, LeadPaid, LeadFail, PmtNoShow, PmtTestResult, PmtWait,
// LeadAssign, LeadComments, LeadReminder, LeadSms, LeadTelegram, LeadRecordings, LeadSurvey, LeadFilter, LeadImport
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, phoneMask, iso, loadState, match } from '../core.js';
import { backhead, card, sect, row, pill, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn } from '../ui.js';
import { loadXlsx } from './groupflow.js';
import { saveLead, stLabel, stPill, managers, mgrName, allLeads, LANGS } from './sales.js';

const ME = () => store.user?.name || 'Xodim';
const now = () => new Date().toISOString();
const cmt = (type, text, extra = {}) => ({ id: 'c' + Date.now() + Math.random().toString(36).slice(2, 6), type, text, author: ME(), createdAt: now(), ...extra });
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const LEAD_G = 'linear-gradient(135deg,#5EC8F2,#3568C4)';

// Oyna sarlavhasi (kanvas J-Lead*): sarlavha 21px + izoh (yoki «ism · bosqich») + yopish tugmasi
export const head = (l, title, note = '') => `<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:#16233B">${esc(title)}</h2><div style="font-size:13px;color:#4B5870;margin-top:2px;line-height:1.4">${note || esc(`${l.name || 'Ismsiz'} · ${stLabel(l.status)}`)}</div></div><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,0.07);color:#16233B;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"></path></svg></button></div>`;
const opts = (name, items, val = '') => `<div style="display:flex;flex-direction:column;gap:8px">${items.map(([v, lbl]) => `<button type="button" class="opt ${v === val ? 'on' : ''}" data-${name}="${esc(v)}"><span style="width:18px;height:18px;border-radius:9px;border:2px solid currentColor;display:inline-grid;place-items:center;flex:none">${v === val ? '<i style="width:8px;height:8px;border-radius:4px;background:currentColor"></i>' : ''}</span><span style="flex:1">${esc(lbl)}</span></button>`).join('')}</div>`;
const chipRow = (name, items, val = '') => `<div class="chips" style="flex-wrap:wrap;flex:none">${items.map(([v, lbl]) => `<button type="button" class="chip ${v === val ? 'on' : ''}" data-${name}="${esc(v)}">${esc(lbl)}</button>`).join('')}</div>`;
const yn = (key, label, val = '') => `<div style="display:flex;flex-direction:column;gap:6px"><div style="font-size:13.5px;font-weight:600">${esc(label)}</div>${chipRow('yn-' + key, [['Ha', 'Ha'], ["Yo'q", "Yo'q"]], val)}</div>`;
const foot = (ok = 'Saqlash', ic = 'check') => `<div style="display:grid;grid-template-columns:1fr 1.4fr;gap:8px">${btn('Bekor qilish', '', 'g', 'data-x style="background:rgba(255,255,255,.9);color:var(--navy)"')}${btn(ok, ic, 'p', 'data-ok style="white-space:nowrap"')}</div>`;
const titleRow = (t, sub = '') => `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;min-width:0"><h3 style="margin:0">${esc(t)}</h3>${sub ? `<div style="font-size:13px;color:${C.muted}">${esc(sub)}</div>` : ''}</div><button type="button" class="ib g" data-x aria-label="Yopish" style="width:36px;height:36px">${svg('x', 16)}</button></div>`;
// radio guruhlarini jonlantirish: holat obyektiga yozadi
function wire(s, name, st, key = name, multi = false) {
  s.querySelectorAll(`[data-${name}]`).forEach(b => b.onclick = () => {
    const v = b.getAttribute('data-' + name);
    if (multi) { const set = new Set(st[key] || []); set.has(v) ? set.delete(v) : set.add(v); st[key] = [...set]; b.classList.toggle('on'); return; }
    st[key] = v; s.querySelectorAll(`[data-${name}]`).forEach(x => { const on = x === b; x.classList.toggle('on', on); const dot = x.querySelector('span>i, span:first-child'); if (x.classList.contains('opt') && dot) dot.innerHTML = on ? '<i style="width:8px;height:8px;border-radius:4px;background:currentColor"></i>' : ''; });
  });
}
function open(html, onOk) {
  sheet(html, {
    onMount: (s, close) => {
      s.classList.add('cs');
      s.querySelectorAll('[data-x]').forEach(x => x.onclick = close);
      const ctx = { s, close, st: {} };
      onOk(ctx);
    }
  });
}
async function commit(l, patch, comment, msg = 'Saqlandi', ctx) {
  try {
    const next = { ...l, ...patch, comments: [...(l.comments || []), ...(comment ? [comment] : [])] };
    if (patch.status && patch.status !== l.status) next.slaStageEnteredAt = now();
    await saveLead(l.language, next); ctx?.close(); toast(msg); refresh(); return true;
  } catch (e) { toast(e.message, true); return false; }
}

// ── Bosqich tanlangach qaysi oyna ochiladi ─────────────────────────────────
export function stageFlow(l, st) {
  const lang = l.language;
  const m = {
    'boglanishga-urinilmoqda': contactFail, 'malumot-berildi': infoProvided, 'level-testga-yozildi': levelTest, 'testga-yozildi': levelTest,
    'test-topshirdi': lang === 'pmt' ? pmtTestResult : testResult, 'testga-kelmadi': pmtNoShow, 'kelmadi': pmtNoShow,
    'yonalish-tanlandi': direction, 'sinov-darsida': (x) => import('./enrollV4.js').then(E => E.enrollSheet(x)), 'tolov-jarayonida': (x) => import('./enrollV4.js').then(E => E.activateSheet(x)), 'qaror-jarayonida': decision, 'keyin-oqimoqchi': later, 'tolov-kutilyapti': pmtWait,
    'muvaffaqiyatsiz-sotuv': failSale, 'sifatsiz-lidlar': failSale
  }[st];
  if (m) { m(l, st); return true; }
  return null;
}

// J-LeadContactFail — CRM: LEAD_CONTACT_FAIL_REASONS, izoh turi 'contact-fail'
const CONTACT_FAIL = [['no-answer', 'Javob bermadi'], ['busy', "Band bo'ldi"], ['phone-off', "Telefoni o'chiq"], ['call-later', "Keyinroq gaplashishni so'radi"]];
function contactFail(l, st = 'boglanishga-urinilmoqda') {
  const n = (l.comments || []).filter(c => c.type === 'contact-fail').length + 1;
  open(`${head(l, "Bog'lanib bo'lmadi", "Qo'ng'iroq qilindi, lekin:")}${opts('cf', CONTACT_FAIL)}
    <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:${n >= 6 ? T.bad : T.warn};color:${n >= 6 ? C.bad : C.warn};font-size:13px;font-weight:600">${svg('alert', 16)}<span><b>${n}-urinish</b> · 6 urinishdan keyin «Muvaffaqiyatsiz» taklif qilinadi</span></div>${foot()}`, ctx => {
    wire(ctx.s, 'cf', ctx.st);
    ctx.s.querySelector('[data-ok]').onclick = async () => {
      const r = CONTACT_FAIL.find(x => x[0] === ctx.st.cf); if (!r) return toast('Sababni tanlang', true);
      const ok = await commit(l, { status: st }, cmt('contact-fail', `Bog'lanib bo'lmadi (${n}-urinish): ${r[1]}`, { reason: r[0], reasonLabel: r[1], attempt: n }), `${n}-urinish saqlandi`, ctx);
      if (ok && n >= 6) setTimeout(() => failSale({ ...l, status: st }, 'muvaffaqiyatsiz-sotuv'), 350);
    };
  });
}

// J-LeadInfo — CRM: LEAD_INFO_PROVIDED_QUESTIONS (barchasi «Ha» bo'lishi shart) + til anketasi
const INFO_Q = [['platform', 'Platforma tushuntirildimi?'], ['price', 'Narx aytildimi?'], ['format', 'Format aytildimi?'], ['terms', 'Natija, kafolat va muddat, shartnoma haqida aytildimi?'], ['trial', 'Sinov darsi taklif qilindimi?']];
function infoProvided(l, st = 'malumot-berildi') {
  const sv = l.englishSurvey || l.connectedSurvey || {};
  // Promo lid o'zi ariza qoldirmagan — «kim qoldirgan» so'ralmaydi (CRM bilan bir xil qisqa anketa)
  const promo = l.leadType === 'promo' || (!l.leadType && /promo/i.test(String(l.source || '')));
  open(`${head(l, "Bog'lanildi")}
    <div style="font-size:13px;font-weight:700">Til darajasi</div>${chipRow('lv', [['0 dan', '0 dan'], ["Boshlang'ich", "Boshlang'ich"], ["O'rta", "O'rta"], ['Yuqori', 'Yuqori']], sv.level || '')}
    ${promo ? '' : `<div style="font-size:13px;font-weight:700">Arizani kim qoldirgan</div>${chipRow('who', [["O'zi", "O'zi"], ['Ota-onasi', 'Ota-onasi']], sv.who || '')}`}
    <div class="grid2">${field('Yoshi', `id="age" type="number" min="5" max="80" value="${esc(sv.age || '')}"`)}${select('Jinsi', [['', '—'], ['Qiz', 'Qiz'], ["O'g'il", "O'g'il"]], sv.gender || '', 'id="gen"')}</div>
    <div style="font-size:13px;font-weight:700">O'rganish maqsadi</div>${chipRow('goal', [['IELTS', 'IELTS'], ['CEFR', 'CEFR'], ['Erkin gaplashish', 'Erkin gaplashish'], ["Xorijda o'qish", "Xorijda o'qish"], ['Maktab darslari', 'Maktab darslari'], ['Ish va karyera', 'Ish va karyera']])}
    ${foot('Keyingi bosqich')}`, ctx => {
    const s = ctx.s; ctx.st.goal = sv.goals || [];
    wire(s, 'lv', ctx.st); if (!promo) wire(s, 'who', ctx.st); wire(s, 'goal', ctx.st, 'goal', true);
    s.querySelector('[data-ok]').onclick = () => {
      const survey = { ...sv, level: ctx.st.lv || sv.level || '', who: ctx.st.who || sv.who || '', age: s.querySelector('#age').value, gender: s.querySelector('#gen').value, goals: ctx.st.goal, updatedAt: now(), updatedBy: ME() };
      // 2026-12-07: «Platforma tushuntirildimi?…» savollari olib tashlandi (CRM bilan bir xil)
      commit(l, { status: st, englishSurvey: survey }, cmt('info-provided', "Bog'lanildi — anketa saqlandi"), "Bog'lanildi", ctx);
    };
  });
}

// J-LeadLevelTest — qabulxona jadvaliga tushadi (sana + bo'sh vaqt), lidga SMS eslatma
const SLOTS = ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:30', '18:00'];
const DOW = ['Ya', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh'];
function levelTest(l, st) {
  const days = []; for (let i = 0; days.length < 6; i++) { const d = new Date(); d.setDate(d.getDate() + i); if (d.getDay() !== 0) days.push(d); }
  const taken = new Set(allLeads().filter(x => x.levelTest?.date).map(x => x.levelTest.date + ' ' + x.levelTest.time));
  open(`${head(l, st === 'testga-yozildi' ? 'Testga yozish' : 'Tashrifga yozish', 'Qabulxona jadvaliga tushadi')}
    <div style="display:flex;gap:8px;overflow-x:auto">${days.map((d, i) => `<button type="button" class="chip ${i === 0 ? 'on' : ''}" data-day="${iso(d)}" style="flex-direction:column;min-width:54px;padding:8px 0"><span style="font-size:11px">${DOW[d.getDay()]}</span><b style="font-size:17px">${d.getDate()}</b></button>`).join('')}</div>
    <div style="font-size:13px;font-weight:700">Bo'sh vaqtlar</div><div class="grid3" data-slots></div>
    <label class="opt" style="cursor:pointer"><input type="checkbox" id="sms" checked style="width:18px;height:18px"><span style="flex:1">Lidga SMS eslatma<br><small style="font-weight:500;color:${C.muted}">${st === 'testga-yozildi' ? 'Test' : 'Tashrif'} kuni 09:00 da</small></span></label>
    ${foot('Yozish')}`, ctx => {
    const s = ctx.s; ctx.st.day = iso(days[0]);
    const paint = () => { s.querySelector('[data-slots]').innerHTML = SLOTS.map(t => { const busy = taken.has(ctx.st.day + ' ' + t); return `<button type="button" class="chip ${ctx.st.time === t ? 'on' : ''}" data-time="${t}" ${busy ? 'disabled style="opacity:.35;text-decoration:line-through"' : ''}>${t}</button>`; }).join(''); s.querySelectorAll('[data-time]').forEach(b => b.onclick = () => { ctx.st.time = b.dataset.time; paint(); }); };
    s.querySelectorAll('[data-day]').forEach(b => b.onclick = () => { ctx.st.day = b.dataset.day; ctx.st.time = ''; s.querySelectorAll('[data-day]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    paint();
    s.querySelector('[data-ok]').onclick = async () => {
      if (!ctx.st.time) return toast('Vaqtni tanlang', true);
      const sms = s.querySelector('#sms').checked;
      const at = new Date(`${ctx.st.day}T09:00:00`).toISOString();
      // CRM (desktop) bilan bir xil: pmtTest.testDate/testTime ham yoziladi — CRM qayta so'ramaydi
      const tashrif = st !== 'testga-yozildi';
      const ok = await commit(l, { status: st, levelTest: { date: ctx.st.day, time: ctx.st.time, smsReminder: sms, bookedBy: ME(), bookedAt: now() }, pmtTest: { ...(l.pmtTest || {}), testDate: ctx.st.day, testTime: ctx.st.time, updatedAt: now(), updatedBy: ME() } },
        cmt('level-test', `${tashrif ? 'Tashrifga' : 'Testga'} yozildi: ${dateLabel(ctx.st.day)} · ${ctx.st.time}`, sms ? { reminderAt: at } : {}), tashrif ? 'Tashrifga yozildi' : 'Testga yozildi', ctx);
      if (ok && sms && l.phone) api('/api/sms/send', { method: 'POST', body: { audience: 'lead', message: `Assalomu alaykum, ${l.name}! ${dateLabel(ctx.st.day)} kuni soat ${ctx.st.time} da Mavr o'quv markazida ${st === 'testga-yozildi' ? 'test' : 'kutib qolamiz'}. Savol bo'lsa: +998 90 773 32 32`, recipients: [{ phone: l.phone, name: l.name }] } }).catch(() => {});
    };
  });
}

// J-LeadTestResult — CRM englishTestResult: ball 1–100 yoki notTaken + 6 ta Ha/Yo'q
const ETR_Q = [['fullInfoGiven', "Kurs haqida to'liq ma'lumot berildimi?"], ['priceTold', 'Narx aytildimi?'], ['booksExplained', 'Kitob-darsliklar haqida tushuntirildimi?'], ['mobileAppTold', 'Mobil ilova haqida aytildimi?'], ['futureProjectsTold', 'Kelajak loyihalari haqida aytildimi?'], ['trialInvited', 'Sinov darsiga taklif qilindimi?']];
const cefr = n => n >= 86 ? 'Advanced · C1' : n >= 71 ? 'Upper-Intermediate · B2' : n >= 56 ? 'Intermediate · B1' : n >= 36 ? 'Elementary · A2' : 'Beginner · A1';
function testResult(l, st = 'test-topshirdi') {
  const p = l.englishTestResult || {};
  open(`${head(l, 'Test natijasi')}
    <div style="display:flex;align-items:center;gap:14px;padding:14px;border-radius:18px;background:${T.brand}"><b data-big style="font-size:38px;color:${C.brand};font-family:'Space Grotesk'">${p.score || '—'}</b><div><div style="font-size:12px;color:${C.muted}">Ball (1–100)</div><div data-lvl style="font-weight:700">${p.score ? cefr(p.score) : 'Avtomatik daraja'}</div></div></div>
    ${field('Ball', `id="sc" type="number" min="1" max="100" inputmode="numeric" value="${esc(p.score || '')}"`)}
    <label class="opt" style="cursor:pointer"><input type="checkbox" id="nt" ${p.notTaken ? 'checked' : ''} style="width:18px;height:18px"><span style="flex:1">Avval o'qimagan, shu sababli test topshirmadi</span></label>
    ${area('Ustoz izohi', 'id="tn" rows="2"', p.note || '')}
    ${ETR_Q.map(([k, q]) => yn(k, q, p[k] || '')).join('')}${foot()}`, ctx => {
    const s = ctx.s; ETR_Q.forEach(([k]) => wire(s, 'yn-' + k, ctx.st, k)); Object.assign(ctx.st, Object.fromEntries(ETR_Q.map(([k]) => [k, p[k]]).filter(x => x[1])));
    s.querySelector('#sc').oninput = e => { const n = Number(e.target.value); s.querySelector('[data-big]').textContent = n || '—'; s.querySelector('[data-lvl]').textContent = n ? cefr(n) : 'Avtomatik daraja'; };
    s.querySelector('[data-ok]').onclick = () => {
      const notTaken = s.querySelector('#nt').checked, score = Number(s.querySelector('#sc').value);
      if (!notTaken && !(score >= 1 && score <= 100)) return toast('Ball 1–100 oralig\'ida bo\'lsin', true);
      const miss = ETR_Q.find(([k]) => !ctx.st[k]); if (miss) return toast(`"${miss[1]}" savoliga javob bering`, true);
      const r = { notTaken, score: notTaken ? null : score, ...Object.fromEntries(ETR_Q.map(([k]) => [k, ctx.st[k]])), note: s.querySelector('#tn').value.trim(), updatedAt: now(), updatedBy: ME() };
      commit(l, { status: st, englishTestResult: r }, cmt('english-test-result', `Test topshirdi: ${notTaken ? "avval o'qimagan" : score + ' ball · ' + cefr(score)}${r.note ? '\n' + r.note : ''}`), 'Natija saqlandi', ctx);
    };
  });
}

// J-LeadDirection — CRM ENGLISH_DIRECTIONS + savollari
const DIRS = [["Naqd to'lovchi", [['selfPay', "O'quvchi aniq o'zi to'lab o'qiydigan bo'ldimi?"], ['priceUnderstood', 'Kurs narxini tushunib oldimi?']]],
  ['2+6 loyihasi', [['priceChangeExplained', "Narx o'zgarishi tushuntirildimi?"], ['twoMonthsPayExplained', "2 oy ketma-ket o'zi to'lov qilishi shart ekani tushuntirildimi?"], ['familyAgrees', "O'quvchining uydagilari ham rozimi?"], ['attendanceExplained', 'Har oy 90% darsga kelish majburiy ekani tushuntirildimi?']]],
  ['Kelajak kasblari', [['familyAgrees', "O'quvchining uydagilari ham rozimi?"], ['attendanceExplained', 'Har oy 90% darsga kelish majburiy ekani tushuntirildimi?']]],
  ['Ilm-fan', [['familyAgrees', "O'quvchining uydagilari ham rozimi?"], ['attendanceExplained', 'Har oy 90% darsga kelish majburiy ekani tushuntirildimi?']]]];
function direction(l, st = 'yonalish-tanlandi') {
  const tr = l.englishTestResult;
  open(`${head(l, "Yo'nalish tanlash")}${tr ? `<div style="font-size:13px;font-weight:600;color:${C.brand}">Test: ${tr.notTaken ? "avval o'qimagan" : tr.score + ' ball · ' + cefr(tr.score).split(' · ')[1]}</div>` : ''}
    ${opts('dir', DIRS.map(([d]) => [d, d]), l.englishDirection || '')}<div data-q style="display:flex;flex-direction:column;gap:10px"></div>
    ${field('Boshlash sanasi', `id="dd" type="date" value="${iso()}"`)}${foot('Keyingi bosqich')}`, ctx => {
    const s = ctx.s;
    const paint = () => { const d = DIRS.find(x => x[0] === ctx.st.dir); s.querySelector('[data-q]').innerHTML = d ? d[1].map(([k, q]) => yn(k, q, ctx.st[k] || '')).join('') : ''; d?.[1].forEach(([k]) => wire(s, 'yn-' + k, ctx.st, k)); s.querySelector('#dd').closest('.fld').style.display = d && d[0] !== "Naqd to'lovchi" ? '' : 'none'; };
    s.querySelectorAll('[data-dir]').forEach(b => b.addEventListener('click', () => setTimeout(paint)));
    wire(s, 'dir', ctx.st); ctx.st.dir = l.englishDirection || ''; paint();
    s.querySelector('[data-ok]').onclick = () => {
      const d = DIRS.find(x => x[0] === ctx.st.dir); if (!d) return toast("Yo'nalishni tanlang", true);
      const miss = d[1].find(([k]) => !ctx.st[k]); if (miss) return toast(`"${miss[1]}" savoliga javob bering`, true);
      if (d[0] === "Naqd to'lovchi" && d[1].some(([k]) => ctx.st[k] !== 'Ha')) return toast("Naqd to'lovchi uchun ikkala javob «Ha» bo'lishi kerak", true);
      const snap = { direction: d[0], ...Object.fromEntries(d[1].map(([k]) => [k, ctx.st[k]])), startDate: d[0] !== "Naqd to'lovchi" ? s.querySelector('#dd').value : '', updatedAt: now(), updatedBy: ME() };
      commit(l, { status: st, englishDirection: d[0], englishDirectionSurvey: snap }, cmt('english-direction', `Yo'nalish tanlandi: ${d[0]}`), "Yo'nalish saqlandi", ctx);
    };
  });
}

// J-LeadTrial — ochiq guruhlardan sinov darsi (bo'sh joy soni bilan), sana, sinov kunlari soni
async function trialGroups(l) {
  const { groupsList } = await import('./teach.js');
  const d = await groupsList(); const courses = d.settings?.courses || [];
  const rooms = d.settings?.rooms || []; const emp = store.state.hrEmployees || [];
  const DAYS = { toq: 'Du, Ch, Ju', juft: 'Se, Pa, Sh', daily: 'Har kuni' };
  return (d.groups || []).filter(g => g.status !== 'finished' && ((g.salesLang || courses.find(c => c.id === g.courseId)?.lang) === l.language)).map(g => {
    const cap = rooms.find(r => r.id === g.roomId)?.capacity; const n = (g.counts?.active || 0) + (g.counts?.frozen || 0);
    return { ...g, daysLabel: DAYS[g.days] || (g.weekdays || []).map(w => ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'][w]).join(', '), teacherName: g.teacherName || emp.find(e => e.id === g.teacherId)?.name || '',
      free: cap ? Math.max(0, cap - n) : null, price: Number(courses.find(c => c.id === g.courseId)?.price) || 0 };
  });
}
async function trial(l, st = 'sinov-darsida', moveReason = null) {
  let gs; try { gs = await trialGroups(l); } catch (e) { return toast(e.message, true); }
  if (!gs.length) return toast("Bu yo'nalishda ochiq guruh yo'q", true);
  const cur = l.englishTrialGroup || l.pmtTrialGroup || {};
  open(`${head(l, moveReason ? 'Yangi sinov darsi' : 'Sinov darsiga yozish')}
    <div style="display:flex;flex-direction:column;gap:8px">${gs.map(g => { const f = g.free; return `<button type="button" class="opt ${g.id === cur.groupId ? 'on' : ''}" data-grp="${esc(g.id)}" ${f === 0 ? 'disabled style="opacity:.5"' : ''}><div style="flex:1;min-width:0"><div>${esc(g.name)}</div><div style="font-size:12px;font-weight:500;opacity:.75">${esc([g.daysLabel, g.timeStart, g.teacherName].filter(Boolean).join(' · '))}</div></div>${f === null ? '' : f ? pill(f + ' bo\'sh', C.ok, T.ok) : pill("To'la", C.bad, T.bad)}</button>`; }).join('')}</div>
    <div class="grid2">${field('Sinov darsi kuni', `id="td" type="date" value="${esc(cur.date || iso())}"`)}${select('Sinov kunlari soni', [['1', '1 kun'], ['2', '2 kun'], ['3', '3 kun']], String(cur.days || 2), 'id="tc"')}</div>${foot('Yozish')}`, ctx => {
    const s = ctx.s; ctx.st.grp = cur.groupId || ''; wire(s, 'grp', ctx.st);
    s.querySelector('[data-ok]').onclick = () => {
      const g = gs.find(x => x.id === ctx.st.grp); if (!g) return toast('Guruhni tanlang', true);
      const snap = { groupId: g.id, groupName: g.name, time: g.timeStart || '', teacher: g.teacherName, date: s.querySelector('#td').value, days: Number(s.querySelector('#tc').value), updatedAt: now(), updatedBy: ME() };
      const patch = { status: st, [l.language === 'pmt' ? 'pmtTrialGroup' : 'englishTrialGroup']: snap, trialSelection: { groupId: g.id, date: snap.date } };
      if (moveReason) patch.trialHistory = [...(l.trialHistory || []), { ...cur, outcome: moveReason, movedAt: now() }];
      commit(l, patch, cmt(moveReason ? 'trial-rescheduled' : 'trial-lesson', `${moveReason ? 'Sinov darsi ko\'chirildi' : 'Sinov darsiga yozildi'}: ${g.name} · ${dateLabel(snap.date)} ${snap.time}${moveReason ? '\nSabab: ' + moveReason : ''}`), 'Sinov darsi belgilandi', ctx);
    };
  });
}
// J-LeadTrialMove — CRM TRIAL_LESSON_OUTCOME_REASONS
const TRIAL_OUT = ["Ustoz vaqtida o'tmadi", "O'quvchi vaqtida qatnashmadi", "O'quvchi boshqa vaqtga ko'chirdi", "Ustoz boshqa vaqtga ko'chirdi", "Qatnashdi, boshqa ustozni ham ko'rmoqchi"];
export function trialMove(l) {
  const cur = l.englishTrialGroup || l.pmtTrialGroup || {};
  open(`${head(l, "Sinov darsini ko'chirish", cur.groupName ? `Avval: ${esc(dateLabel(cur.date))} · ${esc(cur.groupName)}` : '')}<div style="font-size:13px;font-weight:700">Avvalgi sinov darsi bilan nima yuz berdi?</div>${opts('out', TRIAL_OUT.map(x => [x, x]))}${foot('Davom etish')}`, ctx => {
    wire(ctx.s, 'out', ctx.st);
    ctx.s.querySelector('[data-ok]').onclick = () => { if (!ctx.st.out) return toast('Variantni tanlang', true); ctx.close(); trial(l, 'sinov-darsida', ctx.st.out); };
  });
}

// «Keyin o'qimoqchi» (2026-12-21): qachondan (kamida 15 kun keyin) va sabab — server /status (laterDate, laterReason)
function later(l) {
  const ST = window.MAVR_LEAD_STAGES || {};
  const R = [...(ST.LATER_REASONS || []), 'Boshqa'].map(x => [x, x]);
  const minD = new Date(Date.now() + 5 * 3600e3 + (ST.LATER_MIN_DAYS || 10) * 864e5).toISOString().slice(0, 10);
  open(`${head(l, "Keyin o'qimoqchi", `Kamida ${ST.LATER_MIN_DAYS || 10} kundan keyin boshlaydiganlar`)}${field('Qachondan boshlamoqchi?', `id="ld" type="date" min="${minD}" value="${minD}"`)}
    <div style="font-size:13px;font-weight:700">Nima uchun keyin?</div>${opts('lr', R)}${area("Izoh («Boshqa» uchun majburiy)", 'id="lo" rows="2" placeholder="Sababni yozing"')}${foot()}`, ctx => {
    const s = ctx.s; wire(s, 'lr', ctx.st);
    s.querySelector('[data-ok]').onclick = async () => {
      const d = s.querySelector('#ld').value; const r = ctx.st.lr; const o = s.querySelector('#lo').value.trim();
      if (!d || d < minD) return toast(`Sana kamida ${minD} bo'lishi kerak`, true);
      if (!r) return toast('Sababni tanlang', true);
      if (r === 'Boshqa' && !o) return toast('«Boshqa» uchun izoh yozing', true);
      try {
        await api(`/api/leads/${encodeURIComponent(l.id)}/status`, { method: 'POST', body: { status: 'keyin-oqimoqchi', laterDate: d, laterReason: r === 'Boshqa' ? `Boshqa: ${o}` : (o ? `${r} — ${o}` : r) } });
        ctx.close(); toast("«Keyin o'qimoqchi»ga o'tdi"); refresh();
      } catch (e) { toast(e.message, true); }
    };
  });
}

// J-LeadDecision — CRM LEAD_DECISION_REASONS / decisionSurvey
const DEC = [['price-compare', 'Narxni solishtiryapti'], ['parents', 'Ota-ona bilan maslahat'], ['time', 'Vaqti mos emas'], ['schedule', 'Ish jadvali noaniq'], ['other', 'Boshqa']];
function decision(l, st = 'qaror-jarayonida') {
  open(`${head(l, 'Qaror jarayonida', 'Mijoz nega o\'ylab ko\'ryapti?')}${opts('dec', DEC, l.decisionSurvey?.reason || '')}${area('Izoh', 'id="dn" rows="2" placeholder="Masalan: dadasi kechqurun qaror qiladi"')}
    ${field("Qayta qo'ng'iroq", `id="dr" type="datetime-local"`)}${foot()}`, ctx => {
    const s = ctx.s; wire(s, 'dec', ctx.st);
    s.querySelector('[data-ok]').onclick = () => {
      const r = DEC.find(x => x[0] === ctx.st.dec); if (!r) return toast('Sababni tanlang', true);
      const note = s.querySelector('#dn').value.trim(); if (r[0] === 'other' && !note) return toast('«Boshqa» uchun izoh yozing', true);
      const rem = s.querySelector('#dr').value;
      const survey = { reason: r[0], reasonLabel: r[1], ...(note ? { reasonOther: note } : {}) };
      const comments = [cmt('decision-process', `Qaror jarayonida — sabab:\n• ${r[1]}${note ? ': ' + note : ''}`)];
      if (rem) comments.push(cmt('follow-up-reminder', `Bog'lanish uchun eslatma: ${dateLabel(new Date(rem))}`, { reminderAt: new Date(rem).toISOString() }));
      commit({ ...l, comments: [...(l.comments || []), ...comments.slice(0, -1)] }, { status: st, decisionSurvey: survey }, comments.at(-1), 'Saqlandi', ctx);
    };
  });
}

// J-LeadFail — CRM ENGLISH/PMT_FAILED_SALE_REASONS, sifatsiz: SIFATSIZ_LID_REASONS
const FAIL_EN = ['Narx qimmat', 'Uydagi boshqalar ruxsat bermadi', 'Vaqti mos emas', "Yo'l uzoqlik qilar ekan", 'Loyihalardan tasdiqlanmadi', 'Boshqa markazni tanladi', "O'qiyotgan markazidan ketmoqchi emas"];
const FAIL_PMT = ['Narx qimmat', 'Qayna-Qaynota ruxsat bermadi', 'Uydagi boshqalar ruxsat bermadi', 'Vaqti mos emas', "Yo'l uzoqlik qilar ekan", "Farzandini o'qigisi kelmadi", 'Boshqa markazni tanladi', "O'qiyotgan markazidan ketmoqchi emas"];
const FAIL_RU = ["Telefonini ko'tarmadi (6+ urinishdan so'ng)", "Noto'g'ri raqam ekan", 'Narx qimmat', 'Ota-onasi ruxsat bermadi', 'Vaqti mos emas', 'Boshqa onlayn maktabni tanladi', "Oflayn o'quv markazni tanladi", "Kutilgan natijani ko'rmadi", "O'qituvchi mos kelmadi", "Pul yo'q / kechiktirdi"];
const SIFATSIZ = ["Noto'g'ri telefon raqami (mavjud emas)", 'Dublikat lid (bir odam bir necha marta qolgan)', 'Hazil yoki soxta murojaat', 'Spam / Bot', "Noto'g'ri xizmat bo'yicha murojaat", 'Yosh talablarga umuman mos kelmaydi'];
function failSale(l, st0 = 'muvaffaqiyatsiz-sotuv') {
  const ctxSt = { kind: st0 };
  const list = k => k === 'sifatsiz-lidlar' ? [...SIFATSIZ, l.language === 'pmt' ? 'Raqobatchilar ariza qoldirgan' : '21 yoshdan kichik arizachi'] : l.language === 'pmt' ? FAIL_PMT : ['english', 'german', 'korean'].includes(l.language) || l.language !== 'russian' ? FAIL_EN : FAIL_RU;
  open(`${head(l, stLabel(st0))}<div class="seg" role="tablist"><button type="button" class="${st0 !== 'sifatsiz-lidlar' ? 'on' : ''}" data-kind="muvaffaqiyatsiz-sotuv">Muvaffaqiyatsiz</button><button type="button" class="${st0 === 'sifatsiz-lidlar' ? 'on' : ''}" data-kind="sifatsiz-lidlar">Sifatsiz lid</button></div><div data-rsbox></div>${foot()}`, ctx => {
    const s = ctx.s; ctx.st = ctxSt;
    const paint = () => { s.querySelector('[data-rsbox]').innerHTML = opts('rs', list(ctx.st.kind).map(x => [x, x])); ctx.st.rs = ''; wire(s, 'rs', ctx.st); };
    s.querySelectorAll('[data-kind]').forEach(b => b.onclick = () => { ctx.st.kind = b.dataset.kind; s.querySelectorAll('[data-kind]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    paint();
    s.querySelector('[data-ok]').onclick = () => {
      if (!ctx.st.rs) return toast('Sababni tanlang', true);
      const sif = ctx.st.kind === 'sifatsiz-lidlar';
      const patch = sif ? { status: 'sifatsiz-lidlar', sifatsizReason: { reasonId: ctx.st.rs, label: ctx.st.rs } } : { status: 'muvaffaqiyatsiz-sotuv', failedSaleReason: { groupId: l.language === 'pmt' ? 'pmt' : 'english', reasonId: ctx.st.rs, label: ctx.st.rs } };
      commit(l, { ...patch, lostReason: ctx.st.rs }, cmt(sif ? 'sifatsiz-lid' : 'failed-sale', `${stLabel(patch.status)}: ${ctx.st.rs}`), 'Saqlandi', ctx);
    };
  });
}

// J-PmtNoShow — CRM PMT_NO_SHOW_REASONS, pmtNoShow + pmtNoShowHistory (oxirgi 20)
const NOSHOW = ["O'quvchini esidan chiqib qolibdi", 'Boshqa ishi chiqib qolibdi', "O'quvchi boshqa vaqtga ko'chirdi", "Markaz boshqa vaqtga ko'chirdi", 'Aloqa uzilib qoldi, telini olmayapti'];
function pmtNoShow(l, st) {
  open(`${head(l, l.language === 'pmt' ? 'Testga kelmadi' : 'Kelmadi', "Nima uchun o'quvchi testga kelmadi?")}${opts('ns', NOSHOW.map(x => [x, x]))}${foot()}`, ctx => {
    wire(ctx.s, 'ns', ctx.st);
    ctx.s.querySelector('[data-ok]').onclick = () => {
      if (!ctx.st.ns) return toast('Sababni tanlang', true);
      const e = { reason: ctx.st.ns, at: now(), by: ME() };
      commit(l, { status: st, pmtNoShow: { reason: ctx.st.ns, updatedAt: now(), updatedBy: ME() }, pmtNoShowHistory: [...(l.pmtNoShowHistory || []), e].slice(-20) }, cmt('pmt-no-show', `Testga kelmadi: ${ctx.st.ns}`), 'Saqlandi', ctx);
    };
  });
}

// J-PmtTestResult — CRM pmtTestResult: 4 fan × 1–15, umumiy (max 60) + 6 Ha/Yo'q
const PMT_SUBJ = [['math', 'Matematika'], ['english', 'Ingliz tili'], ['problemSolving', 'Muammo yechish'], ['criticalThinking', 'Tanqidiy fikrlash']];
const PMT_Q = [['fullInfoGiven', "Kurs haqida to'liq ma'lumot berildimi?"], ['priceTold', 'Narx aytildimi?'], ['booksExplained', 'Kitob-darsliklar haqida tushuntirildimi?'], ['mobileAppTold', 'Mobil ilova haqida aytildimi?'], ['examTermsTold', 'Imtihon shartlari aytildimi?'], ['trialInvited', 'Sinov darsiga taklif qilindimi?']];
function pmtTestResult(l, st = 'test-topshirdi') {
  const p = l.pmtTestResult || {};
  open(`${head(l, 'PMT test natijasi')}
    <div class="grid2">${PMT_SUBJ.map(([k, lb]) => field(`${lb} (1–15)`, `data-sub="${k}" type="number" min="1" max="15" inputmode="numeric" value="${esc(p[k] || '')}"`)).join('')}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-radius:16px;background:${T.brand}"><span style="font-weight:600">Umumiy ball</span><b data-tot style="font-size:22px;color:${C.brand}">${p.total || 0}/60</b></div>
    <div class="grid2">${field('Sinf', 'id="gr"', l.pmtInfo?.grade || '')}${field('Maktab', 'id="sch"', l.pmtInfo?.school || '')}</div>
    ${PMT_Q.map(([k, q]) => yn(k, q, p[k] || '')).join('')}${foot()}`, ctx => {
    const s = ctx.s; PMT_Q.forEach(([k]) => wire(s, 'yn-' + k, ctx.st, k)); PMT_Q.forEach(([k]) => p[k] && (ctx.st[k] = p[k]));
    const tot = () => [...s.querySelectorAll('[data-sub]')].reduce((a, i) => a + (Number(i.value) || 0), 0);
    s.querySelectorAll('[data-sub]').forEach(i => i.oninput = () => s.querySelector('[data-tot]').textContent = tot() + '/60');
    s.querySelector('[data-ok]').onclick = () => {
      const sc = Object.fromEntries([...s.querySelectorAll('[data-sub]')].map(i => [i.dataset.sub, Number(i.value)]));
      if (Object.values(sc).some(v => !(Number.isInteger(v) && v >= 1 && v <= 15))) return toast("Har fan bahosi 1–15 oralig'ida", true);
      const miss = PMT_Q.find(([k]) => !ctx.st[k]); if (miss) return toast(`"${miss[1]}" savoliga javob bering`, true);
      const total = Object.values(sc).reduce((a, b) => a + b, 0);
      const r = { ...sc, total, ...Object.fromEntries(PMT_Q.map(([k]) => [k, ctx.st[k]])), updatedAt: now(), updatedBy: ME() };
      const pmtInfo = { ...(l.pmtInfo || {}), grade: s.querySelector('#gr').value.trim(), school: s.querySelector('#sch').value.trim() };
      commit(l, { status: st, pmtTestResult: r, pmtInfo }, cmt('pmt-test-result', `PMT test natijasi: ${PMT_SUBJ.map(([k, lb]) => `${lb} ${sc[k]}`).join(', ')} · jami ${total}/60`), 'Natija saqlandi', ctx);
    };
  });
}

// J-PmtWait — CRM pmtPaymentWait: guruh, summa, kutilgan sana, Telegram havola
async function pmtWait(l, st = 'tolov-kutilyapti') {
  let gs; try { gs = await trialGroups(l); } catch (e) { return toast(e.message, true); }
  const p = l.pmtPaymentWait || {};
  const pre = p.groupId || l.pmtTrialGroup?.groupId || gs[0]?.id || '';
  open(`${head(l, "To'lov kutilyapti")}${gs.length ? select('PMT guruhi', gs.map(g => [g.id, `${g.name} · ${[g.daysLabel, g.timeStart].filter(Boolean).join(' ')}`]), pre, 'id="pg"') : `<div class="empty">Ochiq PMT guruhi yo'q</div>`}
    ${field("Summa (so'm)", `id="pa" type="number" inputmode="numeric" value="${esc(p.amount || '')}"`)}${field('Kutilgan sana', `id="pd" type="date" value="${esc(p.expectedDate || iso())}"`)}
    ${field('Guruhning Telegram havolasi', `id="pl" placeholder="https://t.me/+..." value="${esc(p.telegramLink || '')}"`)}${foot()}`, ctx => {
    const s = ctx.s;
    s.querySelector('[data-ok]').onclick = () => {
      const g = gs.find(x => x.id === s.querySelector('#pg')?.value); if (!g) return toast('Guruhni tanlang', true);
      const amount = Number(s.querySelector('#pa').value); if (!(amount > 0)) return toast('Summani kiriting', true);
      const w = { groupId: g.id, number: g.number || '', groupName: g.name, amount, expectedDate: s.querySelector('#pd').value, telegramLink: s.querySelector('#pl').value.trim(), updatedAt: now(), updatedBy: ME() };
      commit(l, { status: st, pmtPaymentWait: w }, cmt('pmt-payment-wait', `To'lov kutilyapti: ${g.name} · ${fmt(amount)} so'm · ${dateLabel(w.expectedDate)}`), 'Saqlandi', ctx);
    };
  });
}

// J-LeadPayment — To'lov jarayoni: turi, tarif, summa → guruhga biriktirish (POST /api/students/promotions)
export async function paymentFlow(l) {
  let gs; try { gs = await trialGroups(l); } catch (e) { return toast(e.message, true); }
  if (!gs.length) return toast("Bu yo'nalishda ochiq guruh yo'q", true);
  const pre = (l.englishTrialGroup || l.pmtTrialGroup || l.pmtPaymentWait || {}).groupId || gs[0].id;
  const price = g => g.price || 0;
  open(`${head(l, "To'lov jarayoni", "Lid tanlangan guruhga o'quvchi sifatida biriktiriladi. Kassada to'lov olinsa — «To'lov yopildi» ga avtomatik o'tadi.")}
    <div style="font-size:13px;font-weight:700">To'lov turi</div><div class="seg" role="tablist">${[['full', "To'liq"], ['partial', 'Qisman'], ['installment', 'Nasiya']].map(([v, t], i) => `<button type="button" class="${i ? '' : 'on'}" data-pt="${v}">${t}</button>`).join('')}</div>
    ${select('Guruh', gs.map(g => [g.id, `${g.name} · ${g.timeStart || ''} · ${g.telegramLink ? '✈️ Telegram' : '⚠️ Telegram havola yoʻq'}`]), pre, 'id="gr"')}
    <div data-tarif style="display:flex;justify-content:space-between;padding:12px 14px;border-radius:16px;background:${T.brand};font-weight:600"></div>
    <div data-sum style="display:flex;justify-content:space-between;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.75);font-weight:600"></div>
    <div data-part style="display:none;flex-direction:column;gap:10px"><div style="font-size:13px;font-weight:700">Qisman to'lov</div><div class="grid2">${field("To'ladi", 'id="pp" type="number" inputmode="numeric"')}${field('Qarz', 'id="pq" type="number" readonly')}</div>${field("Keyingi to'lov", `id="pn" type="date"`)}</div>
    ${field('Boshlanish sanasi', `id="sd" type="date" value="${iso()}"`)}${foot('Keyingi bosqich')}`, ctx => {
    const s = ctx.s; ctx.st.pt = 'full';
    const g = () => gs.find(x => x.id === s.querySelector('#gr').value);
    const paint = () => { s.querySelector('[data-tarif]').innerHTML = `<span>Tarif</span><span>Oylik ${fmt(price(g()))}</span>`; s.querySelector('#pq').value = Math.max(0, price(g()) - (Number(s.querySelector('#pp').value) || 0)); s.querySelector('[data-part]').style.display = ctx.st.pt === 'full' ? 'none' : 'flex';
      const sum = ctx.st.pt === 'full' ? price(g()) : Number(s.querySelector('#pp').value) || 0; s.querySelector('[data-sum]').innerHTML = `<span>Summa</span><span>${fmt(sum)} so'm</span>`; };
    s.querySelectorAll('[data-pt]').forEach(b => b.onclick = () => { ctx.st.pt = b.dataset.pt; s.querySelectorAll('[data-pt]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    s.querySelector('#gr').onchange = paint; s.querySelector('#pp').oninput = paint; paint();
    s.querySelector('[data-ok]').onclick = async e => {
      const grp = g(); const paid = ctx.st.pt === 'full' ? price(grp) : Number(s.querySelector('#pp').value) || 0;
      if (ctx.st.pt !== 'full' && !(paid > 0)) return toast("To'langan summani kiriting", true);
      e.target.disabled = true;
      try {
        await saveLead(l.language, { ...l, englishPayment: { type: ctx.st.pt, groupId: grp.id, tariff: price(grp), paidAmount: paid, debt: Math.max(0, price(grp) - paid), nextDate: s.querySelector('#pn').value || '', updatedAt: now(), updatedBy: ME() } });
        const fresh = allLeads().find(x => x.id === l.id) || l;
        const r = await api('/api/students/promotions', { method: 'POST', body: { leadId: l.id, language: l.language, groupId: grp.id, startDate: s.querySelector('#sd').value, expectedLeadUpdatedAt: fresh.updatedAt } });
        await loadState(true); ctx.close();
        // Student App logini avtomatik (server): natija — parolsiz
        const al = r.appLogin; toast(al?.status === 'created' ? (al.bot === 'sent' ? `Guruhga biriktirildi ✓ · ilova logini ${al.login} — botingizga yuborildi` : `Guruhga biriktirildi ✓ · ilova logini ${al.login}, parol — telefonning oxirgi 4 raqami (bot xabari ketmadi)`) : al?.notice ? `Guruhga biriktirildi ✓ · ${al.notice}` : 'Guruhga biriktirildi ✓', !!al?.notice);
        if (r.studentId) paidFlow({ ...fresh, activeStudentId: r.studentId, status: 'tolov-jarayonida' }, grp);
        refresh();
      } catch (err) { toast(err.message, true); e.target.disabled = false; }
    };
  });
}
// J-LeadPaid — To'lov yopildi: guruh, yordamchi ustoz, ilova logini, ota-onaga chek → kassa
export async function paidFlow(l, grp = null) {
  if (!l.activeStudentId) return toast("Avval \"To'lov jarayonida\" — guruhga biriktiring", true);
  const st = (store.state.students || []).find?.(x => x.id === l.activeStudentId) || {};
  const asst = (store.state.hrEmployees || []).filter(e => e.role === 'yordamchi' && e.status !== 'inactive');
  const rs = await api('/api/receipt-delivery/settings').catch(() => null); const rcOn = !!(rs?.settings?.enabled ?? rs?.enabled);
  open(`${head(l, "To'lov yopildi", "Saqlangach to'lov to'liq yopiladi va lid <b>o'quvchiga aylanadi</b>")}
    ${card(kv('Guruh', grp?.name || st.groupName || l.englishTrialGroup?.groupName || '—') + kv("Yo'nalish", LANGS.find(x => x[0] === l.language)?.[1] || l.language) + kv("To'landi", fmt(l.englishPayment?.paidAmount || 0) + " so'm", C.ok), '', 'gap:6px')}
    ${select('Yordamchi ustoz (ixtiyoriy)', [['', "O'quvchi ilovada o'zi tanlaydi"], ...asst.map(a => [a.id, a.name])], '', 'id="as"')}
    <label class="opt"><span style="flex:1">Ilovaga login yaratish<br><small style="font-weight:500;color:${C.muted}">To'lovdan keyin login oynasi ochiladi</small></span><input type="checkbox" class="tgl" id="lg" checked></label>
    <label class="opt"><span style="flex:1">Ota-onaga chek<br><small style="font-weight:500;color:${C.muted}">${rcOn ? "Telegram + SMS — to'lovdan keyin avtomatik" : "Cheklar sozlamada o'chiq (Moliya → Chek sozlamalari)"}</small></span><input type="checkbox" class="tgl" id="rc" ${rcOn ? 'checked' : ''} disabled></label>
    ${foot("O'quvchi qilish")}`, ctx => {
    ctx.s.querySelector('[data-ok]').onclick = async () => {
      const prefs = { assistantId: ctx.s.querySelector('#as').value, createAppLogin: ctx.s.querySelector('#lg').checked, sendReceipt: ctx.s.querySelector('#rc').checked };
      sessionStorage.setItem('jm_paid_prefs', JSON.stringify({ studentId: l.activeStudentId, ...prefs }));
      ctx.close();
      const { payFlow } = await import('./students.js'); payFlow(l.activeStudentId);
    };
  });
}

// ── Lid kartasi amallari ───────────────────────────────────────────────────
const findLead = id => allLeads().find(l => l.id === id);

// J-LeadAssign
export function assignSheet(l) {
  const counts = {}; allLeads().forEach(x => { if (x.managerId && !['tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'].includes(x.status)) counts[x.managerId] = (counts[x.managerId] || 0) + 1; });
  const ms = managers();
  const langL = (LANGS.find(x => x[0] === l.language) || [, 'Sotuv menejeri'])[1];
  const pillT = (t, on) => `<span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:${on ? 'rgba(39,81,159,0.12)' : 'rgba(75,88,112,0.12)'};color:${on ? '#27519F' : '#4B5870'};font-size:12px;font-weight:600;white-space:nowrap">${t}</span>`;
  const rowM = (m, sel) => `<button type="button" data-mg="${esc(m.id)}" style="display:flex;align-items:center;gap:12px;padding:10px 0;border:0;border-bottom:1px solid rgba(22,35,59,0.07);background:none;color:#16233B;text-align:left;font-family:inherit;width:100%;cursor:pointer"><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(m.name)}</div><div style="font-size:12.5px;color:#4B5870;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(langL)} · faol lidlar ${counts[m.id] || 0}</div></div><span data-pill>${sel ? pillT('Tanlandi', true) : ''}</span></button>`;
  const sw = on => `<span aria-hidden="true" style="width:50px;height:30px;border-radius:15px;background:${on ? '#15803D' : 'rgba(22,35,59,0.18)'};position:relative;flex-shrink:0;transition:background .15s"><span style="position:absolute;${on ? 'right' : 'left'}:3px;top:3px;width:24px;height:24px;border-radius:12px;background:#FFFFFF"></span></span>`;
  open(`${head(l, 'Menejer biriktirish', '')}
    <div class="g j2mg" style="border-radius:22px;display:flex;flex-direction:column;padding:6px 14px;gap:0;flex:none">${ms.map(m => rowM(m, m.id === l.managerId)).join('') || `<div style="padding:10px 0;font-size:13px;color:#4B5870">Menejerlar yoʻq</div>`}</div>
    <button type="button" data-nb="1" aria-pressed="true" class="g" style="border-radius:20px;display:flex;align-items:center;gap:12px;padding:10px 14px;border:0;color:#16233B;text-align:left;font-family:inherit;cursor:pointer;flex:none"><div aria-hidden="true" style="width:34px;height:34px;border-radius:11px;background:rgba(39,81,159,0.12);color:#27519F;display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('bell', 17)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600">Menejerga botdan xabar</div><div style="font-size:12.5px;color:#4B5870;margin-top:2px">Yangi lid biriktirildi</div></div><span data-sw>${sw(true)}</span></button>
    <style>.j2mg>:last-child{border-bottom:none!important}</style>${foot('Biriktirish')}`, ctx => {
    ctx.st.mg = l.managerId || '';
    ctx.s.querySelectorAll('[data-mg]').forEach(b => b.onclick = () => { ctx.st.mg = b.dataset.mg; ctx.s.querySelectorAll('[data-mg]').forEach(x => { x.querySelector('[data-pill]').innerHTML = x === b ? pillT('Tanlandi', true) : ''; }); });
    const nb = ctx.s.querySelector('[data-nb]');
    nb.onclick = () => { const on = nb.dataset.nb !== '1'; nb.dataset.nb = on ? '1' : '0'; nb.setAttribute('aria-pressed', String(on)); nb.querySelector('[data-sw]').innerHTML = sw(on); };
    ctx.s.querySelector('[data-ok]').onclick = () => {
      if (!ctx.st.mg) return toast('Menejerni tanlang', true);
      if (ctx.st.mg === l.managerId) return ctx.close();
      commit(l, { managerId: ctx.st.mg, managerAssignedAt: now(), notifyManager: nb.dataset.nb === '1' }, cmt('manager-assigned', `Menejer biriktirildi: ${mgrName(ctx.st.mg)}`), 'Biriktirildi', ctx);
    };
  });
}

// J-LeadReminder — CRM 'follow-up-reminder' izohi (reminderAt)
export function reminderSheet(l) {
  const at = (h, m = 0, add = 0) => { const d = new Date(); d.setDate(d.getDate() + add); d.setHours(h, m, 0, 0); return d; };
  const mon = () => { const d = new Date(); d.setDate(d.getDate() + ((8 - d.getDay()) % 7 || 7)); d.setHours(10, 0, 0, 0); return d; };
  const quick = [['1 soatdan keyin', () => new Date(Date.now() + 3600e3)], ['Bugun 18:00', () => at(18)], ['Ertaga 10:00', () => at(10, 0, 1)], ['Dushanba', mon]];
  const loc = d => { const z = new Date(d.getTime() - d.getTimezoneOffset() * 6e4).toISOString(); return [z.slice(0, 10), z.slice(11, 16)]; };
  const [d0, t0] = loc(at(10, 0, 1));
  open(`${head(l, "Eslatma qo'yish")}<div style="font-size:13px;font-weight:700">Tez tanlash</div><div class="chips" style="flex-wrap:wrap">${quick.map(([q], i) => `<button type="button" class="chip ${i === 2 ? 'on' : ''}" data-q="${i}">${q}</button>`).join('')}</div>
    <div class="grid2">${field('Kun', `id="rd" type="date" value="${d0}"`)}${field('Vaqt', `id="rt" type="time" value="${t0}"`)}</div>${area('Izoh', 'id="rn" rows="2" placeholder="Masalan: level test vaqtini tasdiqlash"')}
    <div style="font-size:12.5px;color:${C.muted};line-height:1.45">Eslatma izohlar tarixida qizil rangda saqlanadi va vaqti kelganda botdan xabar keladi</div>${foot('Eslatmani saqlash', 'bell')}`, ctx => {
    const s = ctx.s;
    s.querySelectorAll('[data-q]').forEach(b => b.onclick = () => { const [d, t] = loc(quick[b.dataset.q][1]()); s.querySelector('#rd').value = d; s.querySelector('#rt').value = t; s.querySelectorAll('[data-q]').forEach(x => x.classList.toggle('on', x === b)); });
    s.querySelector('[data-ok]').onclick = () => {
      const when = new Date(`${s.querySelector('#rd').value}T${s.querySelector('#rt').value}`);
      if (isNaN(when)) return toast("Bog'lanish kuni va vaqtini tanlang", true);
      const note = s.querySelector('#rn').value.trim();
      commit(l, {}, cmt('follow-up-reminder', `Bog'lanish uchun eslatma: ${dateLabel(when)}${note ? '\n' + note : ''}`, { reminderAt: when.toISOString() }), "Bog'lanish eslatmasi saqlandi", ctx);
    };
  });
}

// J-LeadSms — Eskiz orqali (POST /api/sms/send), shablonlar CRM'dagi smsTemplates'dan
export function smsSheet(l) {
  const tpl = [...(store.state.smsTemplates || []).map(t => [t.title || t.name, t.text || t.body || '']),
    ['Level test eslatmasi', `Assalomu alaykum, ${l.name}! Ertaga 15:00 da Mavr o'quv markazida level test. Manzil: Andijon, Bobur shoh ko'chasi. Savol bo'lsa: +998 90 773 32 32`],
    ['Sinov darsi', `Assalomu alaykum, ${l.name}! Sinov darsingiz belgilandi. Mavr o'quv markazi: +998 90 773 32 32`]].filter(x => x[0]);
  open(`${head(l, 'SMS yuborish')}${select('Shablon', tpl.map(([t], i) => [String(i), t]), '0', 'id="tp"')}${area('Matn', 'id="tx" rows="5"', tpl[0]?.[1] || '')}
    <div style="display:flex;justify-content:space-between;font-size:12.5px;color:${C.muted}"><span data-cnt></span><span>Eskiz orqali</span></div>${foot('Yuborish')}`, ctx => {
    const s = ctx.s, tx = s.querySelector('#tx');
    const cnt = () => { const n = tx.value.length; s.querySelector('[data-cnt]').textContent = `${n} belgi · ${Math.max(1, Math.ceil(n / 160))} SMS`; };
    s.querySelector('#tp').onchange = e => { tx.value = tpl[Number(e.target.value)][1]; cnt(); }; tx.oninput = cnt; cnt();
    s.querySelector('[data-ok]').onclick = async e => {
      const text = tx.value.trim(); if (!text) return toast('Matn bo\'sh', true); if (!l.phone) return toast("Telefon raqami yo'q", true);
      e.target.disabled = true;
      try {
        const r = await api('/api/sms/send', { method: 'POST', body: { audience: 'lead', message: text, recipients: [{ phone: l.phone, name: l.name }] } });
        const bad = (r.results || []).find(x => x.status === 'error'); if (bad) throw new Error(bad.error || 'SMS yuborilmadi');
        await commit(l, {}, cmt('sms', `SMS yuborildi:\n${text}`), 'SMS yuborildi', ctx);
      } catch (err) { toast(err.message, true); e.target.disabled = false; }
    };
  });
}

// J-LeadTelegram — raqam bo'yicha Telegram'ni ochadi, matn + tez qo'shimchalar
export function telegramSheet(l) {
  const tel = String(l.phone || '').replace(/\D/g, '');
  const add = { Lokatsiya: "Manzil: Andijon, Bobur shoh ko'chasi — https://maps.app.goo.gl/", Narxlar: "Kurs narxi: oyiga 440 000 so'm, haftada 3 dars · 90 daqiqa", 'Kurs haqida': "Mavr o'quv markazi: ingliz tili, PMT, 2+6 dasturi. Darslar guruhda, mobil ilova bilan." };
  const uname = String(l.telegramUsername || (/^@?[A-Za-z]\w{3,}$/.test(String(l.telegram || '')) ? l.telegram : '') || '').replace(/^@/, '');
  open(`${head(l, 'Telegram xabar')}<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:14px;background:${T.brand}">${svg('send', 18)}<div style="flex:1;min-width:0"><b>${esc(uname ? '@' + uname : '+' + tel)}</b><div style="font-size:12px;color:${C.muted}">${uname ? "Telegram topildi · raqam bo'yicha" : "Telegram raqam bo'yicha ochiladi"}</div></div>${uname ? pill('Ulangan', C.ok, T.ok) : ''}</div>
    ${area('Xabar', 'id="tx" rows="4"', "Assalomu alaykum! Mavr o'quv markazi. ")}<div style="font-size:13px;font-weight:700">Qo'shish</div><div class="chips" style="flex-wrap:wrap">${Object.keys(add).map(k => `<button type="button" class="chip" data-add="${k}">${k}</button>`).join('')}</div>${foot('Yuborish')}`, ctx => {
    const s = ctx.s, tx = s.querySelector('#tx');
    s.querySelectorAll('[data-add]').forEach(b => b.onclick = () => { tx.value = tx.value.trimEnd() + '\n' + add[b.dataset.add]; });
    s.querySelector('[data-ok]').onclick = async () => {
      const text = tx.value.trim(); if (!text) return;
      try { await navigator.clipboard?.writeText(text); } catch {}
      window.open(uname ? `https://t.me/${uname}` : `https://t.me/+${tel}`, '_blank', 'noopener');
      commit(l, {}, cmt('telegram', `Telegram xabar:\n${text}`), 'Matn nusxalandi — Telegram\'da yuboring', ctx);
    };
  });
}

// J-LeadComments / J-LeadRecordings / J-LeadSurvey (kanvas): lid kartasi ustida bottom sheet (.sheet.cs).
// Ro'yxatdagi lid oynasidan to'g'ridan-to'g'ri ochiladi; #/lead/:id/... havolalari — lid kartasi + shu oyna.
const XB = `<button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,0.07);color:#16233B;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 6L6 18M6 6l12 12"></path></svg></button>`;
const csHead = (t, sub) => `<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1;min-width:0"><h2 class="h" style="margin:0;font-size:21px;font-weight:700;color:#16233B">${esc(t)}</h2>${sub ? `<div style="font-size:13px;color:#4B5870;margin-top:2px">${esc(sub)}</div>` : ''}</div>${XB}</div>`;
const hm = v => String(v || '').slice(11, 16);
const whenL = v => { const d = dateLabel(v); return /^\d\d:\d\d$/.test(d) ? `Bugun, ${d}` : d === 'Kecha' ? `Kecha, ${hm(v)}` : `${d}${hm(v) && !/\d\d:\d\d/.test(d) ? ', ' + hm(v) : ''}`; };
function csSheet(html, onMount, onClose) {
  sheet(html, { onMount: (s, close) => {
    s.classList.add('cs');
    const done = () => { close(); onClose?.(); };
    s.querySelectorAll('[data-x]').forEach(x => x.onclick = done);
    document.querySelector('#sheet-root [data-close]')?.addEventListener('click', () => onClose?.());
    onMount?.(s, done, close);
  } });
}
export function commentsSheet(l0, onClose) {
  let l = l0;
  const paint = () => {
    const cs = (l.comments || []).slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const item = c => { const rem = c.type === 'follow-up-reminder' || c.reminderAt; return `<div style="background:${rem ? 'rgba(220,38,38,0.08)' : 'rgba(255,255,255,0.85)'};border-radius:16px;padding:10px 12px;font-size:14px;line-height:1.4;color:${rem ? '#DC2626' : '#16233B'};white-space:pre-wrap">${esc(c.text || '')}<div style="font-size:12px;color:#4B5870;margin-top:4px;white-space:normal">${esc(c.author || 'Tizim')} · ${esc(dateLabel(c.createdAt).includes(':') ? dateLabel(c.createdAt) : `${dateLabel(c.createdAt)} ${hm(c.createdAt)}`.trim())}</div></div>`; };
    const canEdit = ['admin', 'rop', 'sales'].includes(store.cab);
    csSheet(`${csHead('Izohlar tarixi', `${cs.length} ta yozuv`)}
      <div style="display:flex;flex-direction:column;gap:8px;flex:0 1 auto;min-height:0;overflow:auto">${cs.length ? cs.map(item).join('') : `<div style="font-size:13px;color:#4B5870">Hali izoh yoʻq</div>`}</div>
      ${canEdit ? `<div style="display:flex;gap:8px;align-items:center;flex:none"><label style="flex:1;height:50px;border-radius:16px;background:rgba(255,255,255,0.85);border:1px solid rgba(22,35,59,0.10);display:flex;align-items:center;padding:0 14px;box-sizing:border-box"><input type="text" id="ct" maxlength="1000" placeholder="Izoh yozing..." aria-label="Izoh" style="flex:1;min-width:0;border:0;outline:0;background:transparent;font-size:15px;font-family:inherit;color:#16233B"></label><button type="button" data-send aria-label="Yuborish" style="width:50px;height:50px;border-radius:16px;border:0;background:#27519F;color:#FFFFFF;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"></path><path d="M22 2l-7 20-4-9-9-4z"></path></svg></button></div>` : ''}`,
    (s, done, close) => {
      const send = async () => {
        const inp = s.querySelector('#ct'); const t = inp?.value.trim(); if (!t) return;
        inp.disabled = true;
        try { const next = { ...l, comments: [...(l.comments || []), cmt('note', t)] }; const saved = await saveLead(l.language, next); l = (saved && saved.id ? saved : null) || allLeads().find(x => x.id === l.id) || next; toast('Izoh saqlandi'); close(); paint(); }
        catch (e) { inp.disabled = false; toast(e.message, true); }
      };
      const b = s.querySelector('[data-send]'); if (b) b.onclick = send;
      s.querySelector('#ct')?.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); send(); } });
    }, onClose);
  };
  paint();
}
export async function callsSheet(l, onClose) {
  const list = await api(`/api/state/call-recordings?lang=${encodeURIComponent(l.language)}&leadId=${encodeURIComponent(l.id)}`).catch(() => []);
  const dur = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
  const kind = r => !r.duration ? 'javob bermadi' : r.direction === 'in' || r.direction === 'incoming' ? 'kiruvchi' : 'chiquvchi';
  const who = r => { const n = String(r.uploadedBy || (r.source === 'beeline' ? 'Telefoniya' : '') || '—').trim().split(/\s+/); return n.length > 1 ? `${n[0]} ${n[1][0]}.` : n[0]; };
  csSheet(`${csHead("Qoʻngʻiroq yozuvlari", `${list.length} ta qoʻngʻiroq`)}
    ${list.length ? `<div class="g j2rec" style="border-radius:22px;display:flex;flex-direction:column;padding:6px 14px;gap:0">${list.map(r => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,0.07);color:#16233B"><button type="button" data-play="${esc(r.id)}" ${r.audioAvailable ? '' : 'disabled'} aria-label="Eshitish" style="width:40px;height:40px;border-radius:20px;border:0;background:#27519F;color:#FFFFFF;display:flex;align-items:center;justify-content:center;flex-shrink:0;cursor:pointer;${r.audioAvailable ? '' : 'opacity:.45'}"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><path d="M7 4l13 8-13 8z"></path></svg></button><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(whenL(r.createdAt))}</div><div style="font-size:12.5px;color:#4B5870;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(who(r))} · ${kind(r)}</div></div><span style="font-size:13px;font-weight:700;color:#4B5870">${dur(r.duration || 0)}</span></div>`).join('')}</div><audio data-au controls style="width:100%;display:none;flex:none"></audio><style>.j2rec>:last-child{border-bottom:none!important}</style>` : `<div style="font-size:13px;color:#4B5870">Yozuvlar yoʻq</div>`}
    <div style="font-size:12.5px;color:#4B5870">Yozuvlar telefoniya orqali avtomatik saqlanadi</div>`,
  s => {
    const au = s.querySelector('[data-au]');
    s.querySelectorAll('[data-play]').forEach(b => b.onclick = async () => {
      try { const r = await api(`/api/state/call-recordings/${encodeURIComponent(b.dataset.play)}/audio`, { raw: true, timeout: 60000 }); if (au.src) URL.revokeObjectURL(au.src); au.src = URL.createObjectURL(await r.blob()); au.style.display = 'block'; au.play(); } catch (e) { toast(e.message, true); }
    });
  }, onClose);
}
export function surveySheet(l, onClose) {
  const sv = l.connectedSurvey || l.leadSurvey || l.survey || l.englishSurvey || l.pmtSurvey;
  const LBL = { level: 'Til darajasi', who: 'Kim qoldirgan', contactPerson: 'Kim qoldirgan', age: 'Yoshi', region: 'Hudud', address: 'Hudud', goals: 'Maqsad', goal: 'Maqsad', parent: 'Ota-ona', time: 'Qulay vaqt', gender: 'Jinsi', englishBefore: 'Ingliz tili', mathLevel: 'Matematika', pmtBefore: 'Avval PMT' };
  const rows = sv ? Object.entries(sv).filter(([k, v]) => v !== '' && v != null && !/At$|By$|^id$|^title$|^source$/.test(k) && typeof v !== 'object' || Array.isArray(v)).map(([k, v]) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:14px"><span style="color:#4B5870">${esc(LBL[k] || k)}</span><span style="font-weight:600;text-align:right">${esc(Array.isArray(v) ? v.join(', ') : String(v))}</span></div>`).join('') : '';
  const canCopy = sv && ['admin', 'rop', 'sales'].includes(store.cab);
  csSheet(`${csHead("Ulangan soʻrovnoma")}
    ${sv ? `<div class="g" style="border-radius:20px;display:flex;flex-direction:column;padding:6px 14px"><div style="display:flex;align-items:center;gap:12px;padding:10px 0;color:#16233B"><div aria-hidden="true" style="width:34px;height:34px;border-radius:11px;background:rgba(124,58,237,0.12);color:#7C3AED;display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('file', 17)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600">${esc(sv.title || "Ota-onalar soʻrovnomasi")}</div><div style="font-size:12.5px;color:#4B5870;margin-top:2px">${esc(sv.source || '@talimchilar_bot')} · ${esc(dateLabel(sv.createdAt || sv.updatedAt))}</div></div><span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:rgba(21,128,61,0.12);color:#15803D;font-size:12px;font-weight:600;white-space:nowrap">Ulangan</span></div></div>
      ${rows ? `<div class="g" style="border-radius:22px;padding:16px;display:flex;flex-direction:column;gap:12px">${rows}</div>` : ''}` : `<div style="font-size:13px;color:#4B5870">Bu lidga soʻrovnoma ulanmagan</div>`}
    ${canCopy ? `<button type="button" data-cp style="flex:none;height:50px;border-radius:16px;font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;background:#27519F;color:#FFFFFF;border:0;box-shadow:0 8px 20px rgba(39,81,159,0.30);font-family:inherit;cursor:pointer">${svg('check', 18)}Lid kartasiga koʻchirish</button>` : ''}`,
  (s, done) => {
    const b = s.querySelector('[data-cp]'); if (!b) return;
    b.onclick = async () => {
      const age = Number(sv.age); const patch = { englishSurvey: { ...(l.englishSurvey || {}), level: sv.level || '', who: sv.who || sv.contactPerson || '', age: age || '', gender: sv.gender || '', goals: [].concat(sv.goals || sv.goal || []), updatedAt: now(), updatedBy: ME() } };
      try { await saveLead(l.language, { ...l, ...patch }); toast("Lid kartasiga koʻchirildi"); done(); } catch (e) { toast(e.message, true); }
    };
  }, onClose);
}
// Havola bilan ochilganda: lid kartasi sahifasi + ustida oyna; oyna yopilsa — orqaga (lid kartasiga)
async function overLeadCard(id, open) {
  const l = findLead(id); if (!l) return '/leads';
  const m = match('/lead/' + encodeURIComponent(id));
  const base = await m.r.handler({ ...m.p, q: {}, path: '/lead/' + id });
  if (typeof base === 'string') return base;
  return { ...base, mount(el) { base.mount?.(el); open(l, () => { if (/\/(comments|calls|survey)$/.test(location.hash)) history.length > 1 ? history.back() : go('/lead/' + encodeURIComponent(id), true); }); } };
}
route('/lead/:id/comments', ({ id }) => overLeadCard(id, commentsSheet));
route('/lead/:id/calls', ({ id }) => overLeadCard(id, callsSheet));
route('/lead/:id/survey', ({ id }) => overLeadCard(id, surveySheet));

// J-LeadFilter — lidlar ro'yxati filtri (localStorage'da)
export const leadFilter = () => { try { return JSON.parse(localStorage.getItem('jm_lead_filter') || '{}'); } catch { return {}; } };
export function applyFilter(list) {
  const f = leadFilter(); const t0 = f.from ? new Date(f.from) : null, t1 = f.to ? new Date(f.to + 'T23:59:59') : null; const today = iso();
  return list.filter(l => {
    if (f.mg && (f.mg === '-' ? l.managerId : l.managerId !== f.mg)) return false;
    const d = new Date(l.createdAt || l.date); if (t0 && d < t0) return false; if (t1 && d > t1) return false;
    if (f.src?.length && !f.src.some(s => (l.source || 'Organik').toLowerCase().startsWith(s.toLowerCase()))) return false;
    const rem = (l.comments || []).filter(c => c.reminderAt);
    if (f.flag === 'rem' && !rem.some(c => new Date(c.reminderAt) > new Date())) return false;
    if (f.flag === 'today' && !rem.some(c => c.reminderAt.slice(0, 10) === today)) return false;
    if (f.flag === 'nores' && (l.comments || []).some(c => c.type !== 'contact-fail')) return false;
    if (f.flag === 'free' && l.managerId) return false;
    return true;
  });
}
export function filterSheet() {
  const f = leadFilter();
  sheet(`<h3>Filtr</h3>${store.cab !== 'sales' ? select('Sotuv menejeri', [['', 'Hammasi'], ['-', 'Biriktirilmagan'], ...managers().map(m => [m.id, m.name])], f.mg || '', 'id="fm"') : ''}
    <div class="fld"><label>Sana oralig'i</label><div style="display:flex;align-items:center;gap:6px"><input class="inp" id="ff" type="date" aria-label="Sanadan" value="${esc(f.from || '')}" style="flex:1;min-width:0"><span style="color:${C.muted}">–</span><input class="inp" id="ft" type="date" aria-label="Sanagacha" value="${esc(f.to || '')}" style="flex:1;min-width:0"></div></div>
    <div style="font-size:13px;font-weight:700">Manba</div>${chipRow('src', ['Target', 'Organik', 'Promo', "So'rovnoma", 'Qabulxona', 'Tavsiya'].map(x => [x, x]))}
    <div style="font-size:13px;font-weight:700">Holat</div>${chipRow('flag', [['rem', 'Eslatmasi bor'], ['nores', 'Javobsiz'], ['today', 'Bugungi'], ['free', 'Biriktirilmagan']], f.flag || '')}
    <div class="grid2">${btn('Tozalash', '', 's', 'data-clr')}${btn("Qo'llash", 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      const st = { src: f.src || [], flag: f.flag || '' };
      s.querySelectorAll('[data-src]').forEach(b => { if (st.src.includes(b.dataset.src)) b.classList.add('on'); });
      wire(s, 'src', st, 'src', true); s.querySelectorAll('[data-flag]').forEach(b => b.onclick = () => { st.flag = st.flag === b.dataset.flag ? '' : b.dataset.flag; s.querySelectorAll('[data-flag]').forEach(x => x.classList.toggle('on', x.dataset.flag === st.flag)); });
      s.querySelector('[data-clr]').onclick = () => { localStorage.removeItem('jm_lead_filter'); close(); refresh(); };
      s.querySelector('[data-ok]').onclick = () => { localStorage.setItem('jm_lead_filter', JSON.stringify({ mg: s.querySelector('#fm')?.value || '', from: s.querySelector('#ff').value, to: s.querySelector('#ft').value, src: st.src, flag: st.flag })); close(); refresh(); };
    }
  });
}

// J-LeadImport — CSV/Excel(CSV) → POST /api/leads/import (admin/ROP)
function parseCsv(text) {
  const rows = []; let cur = [''], q = false;
  for (let i = 0; i < text.length; i++) { const ch = text[i];
    if (q) { if (ch === '"' && text[i + 1] === '"') { cur[cur.length - 1] += '"'; i++; } else if (ch === '"') q = false; else cur[cur.length - 1] += ch; }
    else if (ch === '"') q = true; else if (ch === ',' || ch === ';' || ch === '\t') cur.push(''); else if (ch === '\n') { rows.push(cur); cur = ['']; } else if (ch !== '\r') cur[cur.length - 1] += ch; }
  rows.push(cur); return rows.filter(r => r.some(c => c.trim()));
}
export function importSheet(lang = 'english') {
  sheet(`<h3>Lidlarni import qilish</h3>${select("Yo'nalish", LANGS, lang, 'id="il"')}${select('Lid turi', [['target', 'Target'], ['organic', 'Organik'], ['promo', 'Promo'], ['sorovnoma', "So'rovnoma"]], 'target', 'id="it"')}
    ${select('Sotuv menejeri (ixtiyoriy)', [['', 'Biriktirilmagan'], ...managers().map(m => [m.id, m.name])], '', 'id="im"')}
    <label class="opt" style="cursor:pointer;justify-content:center;border:1.5px dashed ${C.brand}">${svg('file', 18)}<span data-fn>Excel faylni tanlang</span><input type="file" id="if" accept=".xlsx,.xls,.csv,text/csv,.txt,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" hidden></label>
    <div style="font-size:12.5px;color:${C.muted}">Ustunlar: ism, telefon, manba, izoh (.xlsx yoki CSV). <a href="#" data-sample style="color:${C.brand}">Namuna faylni yuklab olish</a></div><div data-pv></div>
    <div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Tekshirish', 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      let rows = [], checked = false;
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-sample]').onclick = async e => { e.preventDefault(); const a = document.createElement('a'); try { const X = await loadXlsx(); const wb = X.utils.book_new(); X.utils.book_append_sheet(wb, X.utils.aoa_to_sheet([['ism', 'telefon', 'manba', 'izoh'], ['Ali Valiyev', '+998901234567', 'Instagram', '10-sinf']]), 'Lidlar'); X.writeFile(wb, 'lidlar-namuna.xlsx'); }
        catch { a.href = URL.createObjectURL(new Blob(['﻿ism,telefon,manba,izoh\nAli Valiyev,+998901234567,Instagram,10-sinf\n'], { type: 'text/csv' })); a.download = 'lidlar-namuna.csv'; a.click(); } };
      s.querySelector('#if').onchange = async e => { const file = e.target.files[0]; if (!file) return; s.querySelector('[data-fn]').textContent = file.name;
        try {
          if (/\.xlsx?$/i.test(file.name)) { const X = await loadXlsx(); const wb = X.read(await file.arrayBuffer(), { type: 'array' }); rows = X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: false, defval: '' }).map(r => r.map(c => String(c ?? ''))).filter(r => r.some(c => c.trim())); }
          else rows = parseCsv(await file.text());
        } catch (err) { rows = []; return toast(err.message || "Fayl o'qilmadi", true); } if (rows[0] && /ism|name/i.test(rows[0][0])) rows.shift(); checked = false; s.querySelector('[data-ok]').lastChild.textContent = 'Tekshirish'; };
      s.querySelector('[data-ok]').onclick = async e => {
        if (!rows.length) return toast('Faylni tanlang', true);
        const good = rows.filter(r => r[0]?.trim() && String(r[1] || '').replace(/\D/g, '').length >= 9);
        if (!checked) { checked = true; s.querySelector('[data-pv]').innerHTML = card(kv("Qatorlar", rows.length) + kv("To'g'ri", good.length, C.ok) + kv('Xato', rows.length - good.length, rows.length - good.length ? C.bad : ''), '', 'gap:6px'); e.currentTarget.lastChild.textContent = `${good.length} ta lidni import qilish`; return; }
        const language = s.querySelector('#il').value, leadType = s.querySelector('#it').value, managerId = s.querySelector('#im').value;
        const items = good.map((r, i) => ({ id: `l${Date.now()}${i}${Math.random().toString(36).slice(2, 6)}`, name: r[0].trim(), phone: r[1].trim(), leadType, managerId, note: [r[2], r[3]].filter(Boolean).join(' · ') }));
        e.currentTarget.disabled = true; let ok = 0, bad = 0;
        try { for (let i = 0; i < items.length; i += 50) { const r = await api('/api/leads/import', { method: 'POST', body: { language, leads: items.slice(i, i + 50) }, timeout: 60000 }); (r.results || []).forEach(x => x.ok ? ok++ : bad++); }
          await loadState(true); close(); toast(`${ok} ta lid qo'shildi${bad ? `, ${bad} ta xato` : ''}`); refresh();
        } catch (err) { toast(err.message, true); e.currentTarget.disabled = false; }
      };
    }
  });
}
export { findLead };
