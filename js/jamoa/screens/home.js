// Bosh sahifalar (har kabinet), Ko'proq (menyu), bildirishnomalar, qidiruv
import { route, store, api, esc, go, fmt, money, dateLabel, todayStr, iso, monthKey, monthName, debounce, CAB_NAMES, cached } from '../core.js';
import { card, sect, row, pill, kpi, grid, avatar, tile, svg, C, T, btn, bar, kv, chev, iconbtn, mtile, empty, IMG, tophead, backhead, search, STU_G } from '../ui.js';
import { allLeads, mgrStats, stPill, closedAmount, inMonth, myManagerId, mgrName, COLS, stLabel } from './sales.js';
import { groupsList, daysLabel, endTime, todayWd, staffName } from './teach.js';

const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const head = () => `<div class="top">${avatar(store.user.name, 44, { src: store.user.avatar, href: '#/profile', label: 'Mening kabinetim' })}
  <div class="t"><div class="sub">${esc(todayStr())}</div><div style="font-size:19px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(store.cab === 'admin' ? first(store.user.name) + ' aka' : first(store.user.name))}</div></div>
  ${iconbtn('search', 'Qidirish', '#/search')}${iconbtn('bell', 'Bildirishnomalar', '#/notif', notifCount() > 0)}</div>`;
const isToday = v => v && iso(new Date(v)) === iso();
const notifCount = () => allLeads().filter(l => isToday(l.createdAt) && (store.cab !== 'sales' || l.managerId === myManagerId())).length;

route('/', async () => {
  const cab = store.cab;
  if (cab === 'admin') return adminHome();
  if (cab === 'rop') return ropHome();
  if (cab === 'sales') return salesHome();
  if (cab === 'teacher') return teacherHome();
  if (cab === 'asst') return asstHome();
  if (cab === 'rec') return recHome();
  if (cab === 'target') return targetHome();
  if (cab === 'hr') return hrHome();
  return adminHome();
});

// ── Rahbariyat ──────────────────────────────────────────────────────────────
async function adminHome() {
  const L = allLeads();
  const today = L.filter(l => isToday(l.createdAt));
  const closedToday = L.filter(l => l.status === 'tolov-yopildi' && isToday(l.paymentClosedSurvey?.closedDate || l.closedDate));
  const cashToday = closedToday.reduce((a, l) => a + closedAmount(l), 0);
  const [stu, gr, att, debt] = await Promise.all([
    cached('home:stu', () => api('/api/students?pageSize=1&lifecycle=active').catch(() => null)),
    groupsList().catch(() => ({ groups: [] })),
    cached('home:att', () => api('/api/attendance/day').catch(() => null)),
    cached('home:debt', () => api('/api/students?pageSize=1&balanceState=debt').catch(() => null)),
  ]);
  const st = mgrStats().slice(0, 3); const max = Math.max(...st.map(m => m.sum), 1);
  const html = `${head()}
    <div class="hero gd rise"><div style="display:flex;justify-content:space-between;align-items:center"><span class="lbl">Bugungi sotuv</span><span style="font-size:12px;color:#86EFAC;font-weight:600">● Live</span></div>
      <div class="big">${fmt(cashToday)} <span style="font-size:16px;font-weight:600;opacity:.78">so'm</span></div>
      <div class="mini"><div><b>${closedToday.length}</b><span>to'lov yopildi</span></div><div><b>${L.filter(l => l.status === 'sinov-darsida').length}</b><span>sinov darsida</span></div><div><b>${today.length}</b><span>yangi lid</span></div></div></div>
    ${grid([kpi(stu?.pagination?.totalItems ?? '—', "Faol o'quvchilar", C.brand, 'grad', T.brand, '#/students'), kpi((gr.groups || []).filter(g => g.status === 'active').length, 'Guruhlar', C.vio, 'users', T.vio, '#/groups'), kpi(att?.board ? `${att.board.atWork ?? att.board.arrived ?? 0}/${att.board.expected ?? att.board.total ?? 0}` : '—', 'Xodim ishda', C.ok, 'brief', T.ok, '#/hr/attendance'), kpi(debt?.pagination?.totalItems ?? '—', 'Qarzdorlar', C.bad, 'alert', T.bad, '#/students?b=debt')])}
    ${card(sect(`Sotuv menejerlari · ${monthName()}`, 'Hammasi', '#/rating') + (st.length ? st.map((m, i) => `<div style="display:flex;align-items:center;gap:10px"><span style="width:18px;font-weight:800;color:${[C.brand, '#3568C4', '#5EC8F2'][i]}">${i + 1}</span><span style="flex:1;font-size:14px;font-weight:600">${esc(m.name)}</span><span style="font-size:13px;color:${C.muted}">${m.deals} sotuv</span></div>${bar(m.sum / max * 100, [C.brand, '#3568C4', '#5EC8F2'][i], 6)}`).join('') : `<div style="font-size:13px;color:${C.muted}">Bu oyda hali sotuv yo'q</div>`))}
    ${card(sect('Bugun', '', '') + row(tile('chat', C.brand, T.brand, 36), 'Yangi lidlar', `${today.length} ta`, chev(), '#/leads') + row(tile('users', C.vio, T.vio, 36), 'Darslar', `${(gr.groups || []).filter(g => g.status === 'active' && (g.weekdays || []).includes(todayWd())).length} ta guruh`, chev(), '#/timetable') + row(tile('clock', C.ok, T.ok, 36), 'Xodimlar davomati', att?.board ? `${att.board.late || 0} kechikdi · ${att.board.absent || 0} kelmadi` : '', chev(), '#/hr/attendance'), 'tight')}`;
  const F2 = await import('./finalflow.js');
  return { html: html + F2.adminHome2() };
}

// ── ROP ─────────────────────────────────────────────────────────────────────
async function ropHome() {
  const L = allLeads();
  const today = L.filter(l => isToday(l.createdAt));
  const closedToday = L.filter(l => l.status === 'tolov-yopildi' && isToday(l.paymentClosedSurvey?.closedDate || l.closedDate));
  const stale = L.filter(l => l.status === 'yangi-lidlar' && l.createdAt && Date.now() - new Date(l.createdAt) > 2 * 3600e3);
  const st = mgrStats();
  const funnel = COLS('english').slice(0, 11).map(([id, lbl]) => [lbl, L.filter(l => l.status === id).length]); const fm = Math.max(...funnel.map(f => f[1]), 1);
  const html = `${head()}
    ${grid([kpi(today.length, 'Bugun lid', C.brand, 'chat', T.brand, '#/leads'), kpi(closedToday.length, 'Bugun sotuv', C.ok, 'check', T.ok), kpi(stale.length, 'Javobsiz 2 soat+', C.bad, 'alert', T.bad, '#/leads?st=yangi-lidlar')], 3)}
    ${card(sect('Jamoa · bugun', 'Reyting', '#/rating') + (st.map(m => row(avatar(m.name, 36, { src: m.avatar }), m.name, `${L.filter(l => l.managerId === m.id && isToday(l.createdAt)).length} ta yangi lid · ${m.deals} sotuv (oy)`, pill(fmt(m.sum), C.ok, T.ok))).join('') || `<div style="font-size:13px;color:${C.muted}">Menejerlar yo'q</div>`), 'tight')}
    ${card(sect(`Voronka · ${monthName()}`) + funnel.filter(f => f[1]).map(([l, n]) => `<div style="display:flex;align-items:center;gap:10px;font-size:13px"><span style="width:130px;color:${C.muted};font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(l)}</span><div style="flex:1">${bar(n / fm * 100, C.brand, 10)}</div><b style="width:30px;text-align:right">${n}</b></div>`).join(''))}`;
  return { html };
}

// ── Sotuv menejeri ─────────────────────────────────────────────────────────
async function salesHome() {
  const me = myManagerId(); const L = allLeads().filter(l => !me || l.managerId === me);
  const s = mgrStats().find(m => m.id === me) || { deals: 0, sum: 0 };
  const plans = store.state.individualSalesPlans?.[me] || {}; const mk = monthKey();
  const plan = plans[mk] || plans[Object.keys(plans).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= mk).sort().pop()] || { totalAmount: 0, dealsCount: 0 };
  const pct = plan.totalAmount ? Math.round(s.sum / plan.totalAmount * 100) : 0;
  const todo = [
    ['Yangi lidlar — qo\'ng\'iroq qiling', L.filter(l => l.status === 'yangi-lidlar').length, 'phone', '#/leads?st=yangi-lidlar'],
    ["Bog'lanishga urinilmoqda", L.filter(l => l.status === 'boglanishga-urinilmoqda').length, 'clock', '#/leads?st=boglanishga-urinilmoqda'],
    ['Sinov darsidagilar', L.filter(l => l.status === 'sinov-darsida').length, 'users', '#/leads?st=sinov-darsida'],
    ["To'lov jarayonida", L.filter(l => l.status === 'tolov-jarayonida').length, 'coin', '#/leads?st=tolov-jarayonida'],
  ];
  const html = `${head()}
    <div class="hero gd rise"><span class="lbl">${esc(monthName())} rejasi</span><div class="big">${pct}%</div>${bar(pct, '#86EFAC')}<div class="mini"><div><b>${fmt(s.sum)}</b><span>fakt</span></div><div><b>${fmt(plan.totalAmount || 0)}</b><span>reja</span></div><div><b>${s.deals}/${plan.dealsCount || 0}</b><span>bitim</span></div></div></div>
    ${card(sect('Bugun qilinadigan ishlar') + todo.map(([t, n, ic, h]) => row(tile(ic, C.brand, T.brand, 36), t, '', `<b style="font-size:16px">${n}</b>`, h)).join(''), 'tight')}
    ${card(sect("So'nggi lidlar", 'Hammasi', '#/leads') + (L.slice().sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0)).slice(0, 5).map(l => row(avatar(l.name, 38, { bg: STU_G }), l.name, dateLabel(l.createdAt), stPill(l.status), `#/lead/${encodeURIComponent(l.id)}`)).join('') || `<div style="font-size:13px;color:${C.muted}">Lid yo'q</div>`), 'tight')}`;
  return { html };
}

// ── O'qituvchi ──────────────────────────────────────────────────────────────
async function teacherHome() {
  const d = await groupsList();
  const act = (d.groups || []).filter(g => g.status === 'active');
  const today = act.filter(g => (g.weekdays || []).includes(todayWd())).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const stuCount = act.reduce((a, g) => a + (g.counts?.active ?? 0), 0);
  const now = new Date(); const nowM = now.getHours() * 60 + now.getMinutes();
  const next = today.find(g => { const m = Number((g.timeStart || '0:0').slice(0, 2)) * 60 + Number((g.timeStart || '0:0').slice(3, 5)); return m + (g.duration || 90) > nowM; });
  const html = `${head()}
    ${next ? `<a class="hero gd rise" href="#/group/${encodeURIComponent(next.id)}?t=att" style="color:#fff"><span class="lbl">Keyingi dars · ${esc(next.timeStart)}</span><div style="font-size:24px;font-weight:800">${esc(next.name)}</div><div style="font-size:13px;opacity:.8">${esc(daysLabel(next))} · ${next.counts?.active ?? ''} o'quvchi</div><span class="btn sm" style="background:#fff;color:${C.navy};align-self:flex-start">${svg('check', 16)}Davomat qilish</span></a>` : `<div class="hero gd rise"><span class="lbl">Bugun</span><div style="font-size:22px;font-weight:800">${today.length ? 'Darslar yakunlandi 👏' : "Bugun dars yo'q"}</div></div>`}
    ${grid([kpi(today.length, 'Bugungi dars', C.brand, 'cal'), kpi(stuCount, "O'quvchilarim", C.vio, 'grad', T.vio), kpi(act.length, 'Guruhlar', C.ok, 'users', T.ok)], 3)}
    ${card(sect('Bugungi darslar', 'Jadval', '#/timetable') + (today.map(g => row(tile('cal', C.brand, T.brand, 36), g.name, `${g.timeStart}–${endTime(g.timeStart, g.duration)} · ${g.counts?.active ?? ''} o'quvchi`, chev(), `#/group/${encodeURIComponent(g.id)}?t=att`)).join('') || `<div style="font-size:13px;color:${C.muted}">Bugun dars yo'q</div>`), 'tight')}`;
  return { html };
}

// ── Yordamchi ustoz ─────────────────────────────────────────────────────────
async function asstHome() {
  const r = await api('/api/assistant-sessions/bookings').catch(() => ({}));
  const list = (r.bookings || r.items || []).filter(b => !['cancelled'].includes(b.status));
  const today = list.filter(b => b.date === iso()).sort((a, b) => String(a.time).localeCompare(String(b.time)));
  const wk = list.filter(b => b.date >= iso() && (new Date(b.date) - new Date(iso())) / 864e5 < 7);
  const next = today.find(b => !['done', 'completed'].includes(b.status));
  const html = `${head()}
    <div class="hero gd rise"><span class="lbl">${next ? 'Keyingi mashg\'ulot · ' + esc(next.time || '') : 'Bugun'}</span><div style="font-size:22px;font-weight:800">${next ? esc(next.studentName || "O'quvchi") : "Mashg'ulot yo'q"}</div>${next?.topic ? `<div style="font-size:13px;opacity:.8">${esc(next.topic)}</div>` : ''}</div>
    ${grid([kpi(today.length, 'Bugun', C.brand, 'cal'), kpi(wk.length, 'Shu hafta', C.vio, 'clock', T.vio), kpi(list.filter(b => ['done', 'completed'].includes(b.status)).length, "O'tkazildi", C.ok, 'check', T.ok)], 3)}
    ${card(sect("Bugungi mashg'ulotlar", 'Hammasi', '#/bookings') + (today.map(b => row(avatar(b.studentName, 38, { bg: STU_G }), b.studentName || "O'quvchi", `${b.time || ''}${b.topic ? ' · ' + b.topic : ''}`, pill(['done', 'completed'].includes(b.status) ? "O'tdi" : 'Kutilmoqda', ['done', 'completed'].includes(b.status) ? C.ok : C.warn, ['done', 'completed'].includes(b.status) ? T.ok : T.warn))).join('') || `<div style="font-size:13px;color:${C.muted}">Bugun yozilgan o'quvchi yo'q</div>`), 'tight')}`;
  return { html };
}

// ── Qabulxona ───────────────────────────────────────────────────────────────
async function recHome() {
  const L = allLeads();
  const trialsToday = L.filter(l => l.status === 'sinov-darsida' && (l.trialDate === iso() || isToday(l.trial?.date) || isToday(l.trialAt)));
  const d = await groupsList().catch(() => ({ groups: [] }));
  const lessons = (d.groups || []).filter(g => g.status === 'active' && (g.weekdays || []).includes(todayWd())).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const html = `${head()}
    <div class="hero gd rise"><span class="lbl">Bugun markazga keladi</span><div class="big">${lessons.reduce((a, g) => a + (g.counts?.active ?? 0), 0) + trialsToday.length} <span style="font-size:15px;opacity:.8">kishi</span></div><div class="mini"><div><b>${lessons.length}</b><span>dars</span></div><div><b>${trialsToday.length}</b><span>sinov darsi</span></div><div><b>${L.filter(l => isToday(l.createdAt)).length}</b><span>yangi lid</span></div></div></div>
    <div class="grid2">${btn('Tashrif qayd etish', 'plus', 'p', 'onclick="location.hash=\'#/walkin\'"')}${btn("To'lov qabul qilish", 'wallet', 's', 'onclick="location.hash=\'#/cash\'"')}</div>
    ${card(sect('Kelishi kutilmoqda') + (trialsToday.map(l => row(avatar(l.name, 38, { bg: STU_G }), l.name, 'Sinov darsi', pill('Sinov', C.brand, T.brand), `#/lead/${encodeURIComponent(l.id)}`)).join('') + lessons.map(g => row(tile('users', C.vio, T.vio, 36), g.name, `${g.timeStart}–${endTime(g.timeStart, g.duration)} · ${staffName(g.teacherId)}`, `<b>${g.counts?.active ?? ''}</b>`, `#/group/${encodeURIComponent(g.id)}`)).join('') || `<div style="font-size:13px;color:${C.muted}">Bugun hech kim kutilmayapti</div>`), 'tight')}`;
  return { html };
}

// ── Targetolog ──────────────────────────────────────────────────────────────
async function targetHome() {
  const L = allLeads(); const T2 = L.filter(l => l.leadType === 'target' || /target/i.test(l.source || ''));
  const mt = T2.filter(l => inMonth(l.createdAt)); const today = T2.filter(l => isToday(l.createdAt));
  const sold = mt.filter(l => l.status === 'tolov-yopildi');
  const spend = store.state.targetDailyAdSpend || {}; const mk = monthKey();
  const spentMonth = Object.values(spend[mk] || {}).reduce((a, v) => a + (Number(v?.budget) || 0), 0);
  const html = `${head()}
    <div class="hero gd rise"><span class="lbl">Bugun · Instagram target</span><div class="mini"><div><b>${today.length}</b><span>lid</span></div><div><b>${mt.length ? '$' + (spentMonth / mt.length).toFixed(2) : '—'}</b><span>lid narxi (oy)</span></div><div><b>${sold.length}</b><span>sotuv (oy)</span></div></div></div>
    ${grid([kpi(mt.length, `Lidlar · ${monthName()}`, C.brand, 'chat', T.brand, '#/leads'), kpi(mt.length ? (sold.length / mt.length * 100).toFixed(1) + '%' : '0%', 'Konversiya', C.ok, 'target', T.ok), kpi('$' + spentMonth.toFixed(0), 'Sarflangan (oy)', C.warn, 'coin', T.warn, '#/marketing'), kpi(fmt(sold.reduce((a, l) => a + closedAmount(l), 0)), 'Sotuv summasi', C.vio, 'chart', T.vio)])}
    ${card(sect('Target statistikasi', 'Batafsil', '#/marketing') + row(tile('mega', '#DB2777', 'rgba(219,39,119,0.10)', 36), 'Kunlik reklama xarajati', 'Kiriting va kuzating', chev(), '#/marketing') + row(tile('sms', C.brand, T.brand, 36), 'SMS rassilka', '', chev(), '#/sms'), 'tight')}`;
  return { html };
}

// ── HR ──────────────────────────────────────────────────────────────────────
async function hrHome() {
  const [att, lv, cand] = await Promise.all([api('/api/attendance/day').catch(() => null), api('/api/leaves').catch(() => null), api('/api/hr/candidates').catch(() => null)]);
  const b = att?.board || {};
  const html = `${head()}
    <div class="hero gd rise"><span class="lbl">Bugun · Face ID davomat</span><div class="big">${b.atWork ?? b.arrived ?? 0}/${b.expected ?? b.total ?? 0} <span style="font-size:15px;opacity:.8">ishda</span></div><div class="mini"><div><b>${b.onTime ?? 0}</b><span>vaqtida</span></div><div><b>${b.late ?? 0}</b><span>kechikdi</span></div><div><b>${b.absent ?? 0}</b><span>kelmadi</span></div></div></div>
    ${grid([kpi((store.state.hrEmployees || []).length, 'Xodimlar', C.brand, 'users', T.brand, '#/hr'), kpi(lv?.summary?.pending ?? 0, "Ruxsat so'rovi", C.warn, 'cal', T.warn, '#/hr/leaves'), kpi((cand?.candidates || []).length, 'Kandidatlar', C.vio, 'brief', T.vio, '#/hr/vacancy'), kpi(att?.status?.facesPending ?? 0, 'Face ID kutmoqda', C.bad, 'fingerprint', T.bad, '#/hr/faces')])}
    ${card(sect('Tezkor') + row(tile('alert', C.bad, T.bad, 36), 'Jarimalar', '', chev(), '#/hr/penalties') + row(tile('cal', C.brand, T.brand, 36), 'Ruxsatlar', '', chev(), '#/hr/leaves') + row(tile('org', C.vio, T.vio, 36), 'Org Struktura', '', chev(), '#/hr/org'), 'tight')}`;
  return { html };
}

// ── Ko'proq — rolga ochiq bo'limlar ─────────────────────────────────────────
const MENU = {
  admin: [['Ish', [['chat', "Sotuv bo'limi", '#/leads'], ['mega', 'Marketing', '#/marketing', '#DB2777', 'rgba(219,39,119,0.10)'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['grad', "O'quvchilar", '#/students'], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['book', 'Akademik', '#/academic', C.vio, T.vio], ['coin', 'Moliya', '#/finance', C.ok, T.ok], ['brief', "HR bo'limi", '#/hr', C.warn, T.warn], ['chart', 'Analitika', '#/analytics', '#0E7490', 'rgba(14,116,144,0.12)']]],
    ['Boshqaruv', [['mobile', 'Mobil ilova', '#/appadmin'], ['send', 'Telegram bot', '#/settings/bot', '#0088CC', 'rgba(0,136,204,0.12)'], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)'], ['box', 'Arxiv', '#/archive', C.muted, 'rgba(75,88,112,0.12)'], ['flag', 'Maktablar', '#/schools'], ['book', 'Kitoblar', '#/books']]]],
  rop: [['Sotuv', [['chat', 'Lidlar', '#/leads'], ['trophy', 'Reyting', '#/rating', C.warn, T.warn], ['target', 'Sotuv rejasi', '#/plan', C.ok, T.ok], ['file', 'Skriptlar', '#/scripts'], ['alert', 'Qarzdorlar', '#/debtors', C.bad, T.bad], ['flag', 'Maktablar', '#/schools'], ['book', 'Kitoblar', '#/books'], ['trophy', 'Bonuslar', '#/bonuses', C.vio, T.vio], ['sms', 'SMS', '#/sms']]],
    ["Ta'lim", [['grad', "O'quvchilar", '#/students'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['brief', "HR bo'limi", '#/hr', C.warn, T.warn], ['chart', 'Analitika', '#/analytics', '#0E7490', 'rgba(14,116,144,0.12)'], ['mega', 'Marketing', '#/marketing', '#DB2777', 'rgba(219,39,119,0.10)']]]],
  sales: [['Sotuv', [['chat', 'Lidlar', '#/leads'], ['trophy', 'Reyting', '#/rating', C.warn, T.warn], ['target', 'Reja', '#/plan', C.ok, T.ok], ['file', 'Skriptlar', '#/scripts'], ['alert', 'Qarzdorlar', '#/debtors', C.bad, T.bad], ['flag', 'Maktablar', '#/schools'], ['book', 'Kitoblar', '#/books'], ['trophy', 'Bonuslar', '#/bonuses', C.vio, T.vio], ['grad', "O'quvchilar", '#/students']]]],
  teacher: [['Ish', [['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['check', 'Davomat', '#/attendance', C.ok, T.ok], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['grad', "O'quvchilar", '#/students'], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)']]]],
  asst: [['Ish', [['cal', "Mashg'ulotlar", '#/bookings'], ['clock', "Bo'sh vaqt", '#/slots', C.vio, T.vio], ['grad', "O'quvchilar", '#/students'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)']]]],
  rec: [['Ish', [['plus', 'Tashrif', '#/walkin'], ['wallet', 'Kassa', '#/cash', C.ok, T.ok], ['users', 'Yordamchi ustoz', '#/rec/asst', C.vio, T.vio], ['chat', 'Lidlar', '#/leads'], ['grad', "O'quvchilar", '#/students'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)']]]],
  target: [['Marketing', [['target', 'Target', '#/marketing', '#DB2777', 'rgba(219,39,119,0.10)'], ['chat', 'Lidlar', '#/leads'], ['sms', 'SMS rassilka', '#/sms'], ['file', 'Kontent reja', '#/soon/kontent', C.muted, 'rgba(75,88,112,0.12)'], ['eye', 'Raqobatchilar', '#/soon/raqobat', C.muted, 'rgba(75,88,112,0.12)'], ['chart', 'Statistika', '#/soon/mstat', C.muted, 'rgba(75,88,112,0.12)']]]],
  hr: [['HR', [['users', 'Xodimlar', '#/hr'], ['clock', 'Davomat', '#/hr/attendance', C.ok, T.ok], ['brief', 'Vakansiya', '#/hr/vacancy', C.warn, T.warn], ['cal', 'Ruxsatlar', '#/hr/leaves'], ['alert', 'Jarimalar', '#/hr/penalties', C.bad, T.bad], ['org', 'Org Struktura', '#/hr/org', C.vio, T.vio], ['fingerprint', 'Face ID', '#/hr/faces'], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)'], ['file', 'Shartnomalar', '#/soon/shartnoma', C.muted, 'rgba(75,88,112,0.12)']]]],
};
route('/menu', async () => {
  const groups = MENU[store.cab] || MENU.teacher;
  const html = `${tophead("Bo'limlar", "Rolingizga ochiq bo'limlar", iconbtn('search', 'Qidirish', '#/search'))}
    ${groups.map(([t, items]) => `${sect(t)}<div class="mtiles">${items.map(([ic, l, h, c, b]) => mtile(ic, l, h, c, b)).join('')}</div>`).join('')}
    ${sect('Shaxsiy')}
    ${card(row(tile('clock', C.ok, T.ok, 36), 'Mening kunim', 'Face ID · davomat', chev(), '#/myday') + row(tile('wallet', C.brand, T.brand, 36), 'Mening maoshim', `${monthName()} hisob-kitobi`, chev(), '#/salary') + row(tile('users', C.vio, T.vio, 36), 'Muloqot', 'Hamkasblar bilan yozishish', chev(), '#/chat') + row(tile('note', C.navy, 'rgba(22,35,59,0.07)', 36), 'Profil', CAB_NAMES[store.cab] || '', chev(), '#/profile'), 'tight')}`;
  return { html };
});

// ── Bildirishnomalar ────────────────────────────────────────────────────────
route('/notif', async ({ q }) => {
  const f = q.f || 'all';
  const me = myManagerId();
  const items = [];
  allLeads().filter(l => store.cab !== 'sales' || l.managerId === me).forEach(l => {
    if (l.createdAt) items.push({ k: 'lead', at: l.createdAt, ic: 'chat', c: C.brand, t: T.brand, title: `Yangi lid: ${l.name}`, sub: `${l.source || 'Organik'}${l.managerId ? ' · ' + mgrName(l.managerId) : ''}`, href: `#/lead/${encodeURIComponent(l.id)}` });
    const cd = l.paymentClosedSurvey?.closedDate; if (l.status === 'tolov-yopildi' && cd) items.push({ k: 'pay', at: cd, ic: 'coin', c: C.ok, t: T.ok, title: "To'lov yopildi", sub: `${l.name} · ${fmt(closedAmount(l))} so'm`, href: `#/lead/${encodeURIComponent(l.id)}` });
  });
  if (['admin', 'hr', 'rop'].includes(store.cab)) {
    const lv = await cached('notif:lv', () => api('/api/leaves').catch(() => null));
    (lv?.pending || []).forEach(r => items.push({ k: 'hr', at: r.createdAt, ic: 'brief', c: C.warn, t: T.warn, title: "Ruxsat so'rovi", sub: `${r.employeeName || ''} · ${r.from}`, href: '#/hr/leaves' }));
  }
  const list = items.filter(i => f === 'all' || i.k === f).sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 60);
  const day = v => isToday(v) ? 'Bugun' : (iso(new Date(v)) === iso(new Date(Date.now() - 864e5)) ? 'Kecha' : 'Avvalroq');
  const groups = {}; list.forEach(i => (groups[day(i.at)] ||= []).push(i));
  const html = `${backhead('Bildirishnomalar')}
    <div class="chips">${[['all', 'Hammasi'], ['lead', 'Lidlar'], ['pay', "To'lovlar"], ['hr', 'HR']].map(([v, l]) => `<button class="chip ${v === f ? 'on' : ''}" data-f="${v}">${l}</button>`).join('')}</div>
    ${Object.keys(groups).length ? Object.entries(groups).map(([g, arr]) => card(sect(g) + arr.map(i => row(tile(i.ic, i.c, i.t, 40), i.title, i.sub, `<span style="font-size:12px;color:${C.muted}">${dateLabel(i.at)}</span>`, i.href)).join(''), 'tight')).join('') : empty("Yangi bildirishnoma yo'q", 'bell')}`;
  return { nobar: true, html, mount(el) { el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('/notif?f=' + b.dataset.f, true)); } };
});

// ── Qidiruv ─────────────────────────────────────────────────────────────────
route('/search', async ({ q }) => {
  const t = (q.s || '').trim(); const tl = t.toLowerCase(); const dig = t.replace(/\D/g, '');
  let res = '';
  if (t.length >= 2) {
    const leads = allLeads().filter(l => (l.name || '').toLowerCase().includes(tl) || (dig.length >= 3 && String(l.phone || '').replace(/\D/g, '').includes(dig))).slice(0, 8);
    const stu = await api('/api/students?pageSize=8&q=' + encodeURIComponent(t)).catch(() => ({ data: [] }));
    const gr = ((await groupsList().catch(() => ({}))).groups || []).filter(g => (g.name || '').toLowerCase().includes(tl)).slice(0, 5);
    const emp = (store.state.hrEmployees || []).filter(e => (e.name || '').toLowerCase().includes(tl)).slice(0, 5);
    res = [leads.length && card(sect('Lidlar') + leads.map(l => row(avatar(l.name, 36, { bg: STU_G }), l.name, l.phone, stPill(l.status), `#/lead/${encodeURIComponent(l.id)}`)).join(''), 'tight'),
      (stu.data || []).length && card(sect("O'quvchilar") + stu.data.map(s => row(avatar(s.name, 36, { bg: STU_G }), s.name, s.phone, chev(), `#/student/${encodeURIComponent(s.id)}`)).join(''), 'tight'),
      gr.length && card(sect('Guruhlar') + gr.map(g => row(tile('users', C.vio, T.vio, 34), g.name, `${daysLabel(g)} · ${g.timeStart || ''}`, chev(), `#/group/${encodeURIComponent(g.id)}`)).join(''), 'tight'),
      emp.length && ['admin', 'hr', 'rop'].includes(store.cab) && card(sect('Xodimlar') + emp.map(e => row(avatar(e.name, 36), e.name, e.role, chev(), `#/hr/emp/${encodeURIComponent(e.id)}`)).join(''), 'tight')].filter(Boolean).join('') || empty('Hech narsa topilmadi');
  }
  const html = `${backhead('Qidiruv')}${search("Ism, telefon, guruh…", t)}${res || `<div class="empty">Kamida 2 ta harf yozing</div>`}`;
  return { nobar: true, html, mount(el) { const i = el.querySelector('[data-search]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); i.oninput = debounce(e => go('/search?s=' + encodeURIComponent(e.target.value), true), 400); } };
});
