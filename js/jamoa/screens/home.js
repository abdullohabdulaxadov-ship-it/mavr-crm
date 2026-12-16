// Bosh sahifalar (har kabinet), Ko'proq (menyu), bildirishnomalar, qidiruv
import { route, store, api, esc, go, fmt, money, dateLabel, todayStr, iso, monthKey, monthName, debounce, CAB_NAMES, CAB_TO_ROLE, cached, tk } from '../core.js';
import { statBox, statCard, card, sect, row, pill, kpi, grid, avatar, tile, svg, C, T, btn, bar, kv, chev, iconbtn, mtile, empty, IMG, tophead, backhead, search, STU_G, wirehead } from '../ui.js';
import { allLeads, mgrStats, stPill, closedAmount, inMonth, myManagerId, mgrName, COLS, stLabel } from './sales.js';
import { cardHtml } from './facehome.js';
import { groupsList, daysLabel, endTime, todayWd, staffName } from './teach.js';

const first = n => String(n || '').trim().split(/\s+/)[0] || '';
const LANG_L = { english: 'ingliz tili', russian: 'rus tili', pmt: 'PMT' };
const roleLine = () => { const c = store.cab, lg = LANG_L[store.user.subject || store.user.language || 'english'] || 'ingliz tili';
  return { rop: "Sotuv bo'limi rahbari (ROP)", sales: `Sotuv menejeri · ${lg}`, asst: `Yordamchi ustoz · ${lg}`, rec: 'Qabulxona administratori', target: 'Targetolog', hr: 'HR menejer' }[c] || todayStr(); };
const titleLine = () => store.cab === 'target' ? 'Bosh sahifa' : store.cab === 'admin' ? `Xush kelibsiz, ${first(store.user.name) || 'Admin'}!` : store.cab === 'teacher' ? `${first(store.user.name)} ustoz` : (store.user.name || '');
const head = () => `<div class="top">${avatar(store.user.name, 44, { src: store.user.avatar, href: '#/profile', label: 'Mening kabinetim' })}
  <div class="t"><div class="sub">${esc(roleLine())}</div><div style="font-size:19px;font-weight:700;line-height:1.2;${store.cab === 'admin' ? '' : 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis'}">${esc(titleLine())}</div></div>
  ${['admin', 'rec'].includes(store.cab) ? iconbtn('search', 'Qidirish', '#/search') : ''}${iconbtn('bell', 'Bildirishnomalar', '#/notif', notifCount() > 0)}</div>`;
const listCard = items => `<div class="card g" style="padding:6px 14px;gap:0">${items.join('')}</div>`;
const todoRow = (ic, c, b, t, sub, n, h) => `<a href="${h}" style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);color:${C.navy}">${tile(ic, c, b, 36)}<div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(t)}</div><div style="font-size:12.5px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div></div>${n != null ? `<span style="min-width:28px;height:28px;border-radius:14px;background:${ic === 'eye' ? C.bad : b};color:${ic === 'eye' ? '#fff' : c};font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;padding:0 8px">${n}</span>` : chev()}</a>`;
const hhmm = v => { const d = tk(v); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const isToday = v => v && iso(new Date(v)) === iso();
const notifCount = () => allLeads().filter(l => isToday(l.createdAt) && (store.cab !== 'sales' || l.managerId === myManagerId())).length;

// J-HomeFace-C: hamma kabinetlarda Face ID kartasi — sarlavha qatori (salom + ism + qo'ng'iroqcha) DAN KEYIN,
// asosiy bloklardan oldin (+ so'rovlar, FACE_LOCK_ENABLED bo'lsa)
function withFace(html) {
  const slot = `<div data-homeface>${cardHtml(null)}</div>`;
  const tpl = document.createElement('template'); tpl.innerHTML = html;
  const bell = tpl.content.querySelector('[aria-label="Bildirishnomalar"]');
  const headRow = bell?.parentElement;
  if (!headRow || headRow === tpl.content) return slot + html;
  headRow.insertAdjacentHTML('afterend', slot);
  return tpl.innerHTML;
}
route('/', async () => {
  const r = await cabHome();
  const html = withFace(r?.html || '');
  return { ...r, html, mount(el) { r?.mount?.(el); import('./facehome.js').then(m => m.mountHomeFace(el.querySelector('[data-homeface]'))).catch(() => {}); } };
});
async function cabHome() {
  const cab = store.cab;
  if (cab === 'admin') return adminHome();
  if (cab === 'rop') return ropHome();
  if (cab === 'sales') return (await import('./v3.js')).v3Home();
  if (cab === 'teacher') return (await import('./ustozV3.js')).ustozHome();
  if (cab === 'asst') return asstHome();
  if (cab === 'rec') return (await import('./twoSixV2.js')).recHome();
  if (cab === 'target') return targetHome();
  if (cab === 'hr') return hrHome();
  if (cab === 'manager') return managerHome();
  if (cab === 'cleaner') return cleanerHome();
  return adminHome();
}

// ── V2: Boshqaruvchi va Tozalovchi (J2-ManagerHome, J2-CleanerHome) ────────
async function managerHome() { return (await import('./opsV2.js')).managerHome(); }
async function cleanerHome() { return (await import('./opsV2.js')).cleanerHome(); }

// ── Rahbariyat ──────────────────────────────────────────────────────────────
async function adminHome() {
  // Bosh sahifa — birinchi ochiladigan ekran: faqat kerakli 4 ta yengil so'rov parallel (to'liq lidlar ro'yxati/guruhlar/davomat emas)
  const [stu, hs, ts, ts26] = await Promise.all([
    cached('home:stu', () => api('/api/students?pageSize=1&lifecycle=active').catch(() => null)),
    cached('home:hs', () => api('/api/v2/home-summary').catch(() => null), 30000),
    cached('home:ts', () => api('/api/twosix/summary').catch(() => null)),
    cached('home:ts26', () => api('/api/twosix/activation/missing').catch(() => null), 60000),
  ]);
  // J-AdminHome2 (pastki qism): voronka — ROP va desktop Statistika bilan bir manba (/api/leads/funnel, shu oy);
  // O'sish — shu oy lidlari o'tgan oyning shu kunigacha bo'lgan lidlariga nisbatan
  const d0 = iso(); const pm = new Date(Number(d0.slice(0, 4)), Number(d0.slice(5, 7)) - 2, 1); const pmk = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}`;
  const pmEnd = `${pmk}-${String(Math.min(Number(d0.slice(8, 10)), new Date(pm.getFullYear(), pm.getMonth() + 1, 0).getDate())).padStart(2, '0')}`;
  const [f, fp] = await Promise.all([
    cached('home:funnel', () => api('/api/leads/funnel?' + new URLSearchParams({ course: '', from: `${monthKey()}-01`, to: d0 })).catch(() => null), 60000),
    cached('home:funnelPrev', () => api('/api/leads/funnel?' + new URLSearchParams({ course: '', from: `${pmk}-01`, to: pmEnd })).catch(() => null), 300000),
  ]);
  // «Moliya · kassa bugun» = desktop D-B1 «Bugun tushum» (kassa jurnali: naqd + karta + Click/Payme + Yonda) — bir xil raqam
  const cashToday = hs?.income ? hs.income.total : null;
  // «Sotuvlar» va «Sotuv · yopilgan» — desktop «Sotuv · oy» bilan bir manba: shu oy to'lovlari → lid menejeri (home-summary.sales).
  // Avval lid kartasidagi paymentClosedSurvey summasidan olinardi — u to'ldirilmaydi, shuning uchun «0 soʻm» chiqardi.
  const S = hs?.sales || null; const st = (S?.managers || []).slice(0, 3);
  const stp = id => f?.steps?.find(x => x.id === id)?.now ?? '—';
  const reasons = (f?.dropped?.reasons || []).filter(x => !/ko[ʻ'`’]?rsatilmagan/i.test(x.reason));
  const growth = f && fp?.total ? Math.round((f.total - fp.total) / fp.total * 100) : null;
  // J-AdminHome kanvasi: sarlavha, 2 KPI, «Sotuv · yopilgan», boshqaruv qatorlari
  const r2 = (a, sub, b, h) => `<a href="${h || '#'}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:#16233B"><span style="min-width:0">${a}<div style="font-size:11.5px;color:#4A5873">${sub}</div></span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${b}${h ? ` <span style="color:#9AA6BD">›</span>` : ''}</b></a>`;
  const k2 = (l, v, sub) => `<div class="g" style="border-radius:18px;padding:12px;min-width:0"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${l}</div><div class="h" style="font-size:20px;font-weight:700">${esc(v)}</div><div style="font-size:11.5px;color:#27519F;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div></div>`;
  const html = `<style>.j2a>:last-child{border-bottom:none!important}</style><div style="display:flex;align-items:center;gap:12px"><div style="flex:1;min-width:0"><div style="font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(todayStr())} · rahbariyat</div><div style="font-size:19px;font-weight:700">${esc(titleLine())}</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif', notifCount() > 0)}</div>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px">${k2("O'quvchilar", stu?.pagination?.totalItems ?? '—', '')}${k2('Sotuvlar', S?.count ?? '—', S ? `${fmt(S.sum)} soʻm` : '')}</div>
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Sotuv · yopilgan</b>${st.map(m => r2(esc(m.name), `${fmt(m.sum)} soʻm`, `${m.n} ta`)).join('') || r2('—', '', '0 ta')}</section>
    <section class="g" style="border-radius:20px;padding:14px">${r2('Boshqaruvchi kabineti', 'oyni yopish · kommunal · inkassatsiya', 'kommunal', '#/kommunal')}${r2('Moliya · bugun tushum', 'maoshlar · 2+6 subsidiya', cashToday == null ? '—' : `${fmt(cashToday)} soʻm`, '#/finance')}${r2('2+6 dasturi', 'tasdiqlandi · toʻlov qildi · 70% xavfi', `${ts?.total ?? '—'} oʻquvchi`, '#/twosix')}${ts26?.count ? r2('<span style="color:#9A3412">2+6 faollashish sanasi yoʻq</span>', 'toʻlov qilgan · oʻqituvchiga hisoblanmayapti', `${ts26.count} ta`, '#/twosix-dates') : ''}</section>
    <section class="g j2a" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Voronka · jami ${f?.total ?? '—'} ta lid</b>${r2('Yangi', '', stp('yangi'))}${r2('Urinilmoqda', '', stp('urinilmoqda'))}${r2('Tashrifga yozildi', '', stp('tashrif'))}${r2("O'quvchiga aylantirildi", "to'lov qilgan lid", stp('aylandi'))}<a href="#/sales/stats" style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-top:1px dashed rgba(180,35,24,.35);margin-top:6px;color:#B42318;font-size:13px"><span style="min-width:0">Chiqib ketganlar (Bekor)<div style="font-size:11.5px;color:#4A5873">narx · vaqt · boshqa markaz · sifatsiz lid</div></span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${f?.dropped?.count ?? '—'}</b></a></section>
    <div style="display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:10px">${k2('Bekor sabablari', reasons.length || (f ? 0 : '—'), reasons.slice(0, 3).map(x => x.reason.replace(/\s*\(.*\)$/, '').toLowerCase()).join(' · ') || 'narx · vaqt · sifatsiz lid')}${k2("O'sish", growth == null ? '—' : `${growth > 0 ? '+' : ''}${growth}%`, `${f?.conversion ?? '—'}% konversiya bu oy`)}</div>
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Vazifalar progressi</b>${r2("Davomat to'ldirish", hs?.attendance?.groups ? `bugun ${hs.attendance.groups} guruh · ${hs.attendance.marked}/${hs.attendance.members}` : 'bugun dars yoʻq', hs?.attendance?.pct == null ? '—' : `${hs.attendance.pct}%`, '#/attendance')}</section>`;
  return { html };
}

// ── ROP ─────────────────────────────────────────────────────────────────────
async function ropHome() {
  const L = allLeads();
  const today = L.filter(l => isToday(l.createdAt));
  const closedToday = L.filter(l => l.status === 'tolov-yopildi' && isToday(l.paymentClosedSurvey?.closedDate || l.closedDate));
  const stale = L.filter(l => l.status === 'yangi-lidlar' && l.createdAt && Date.now() - new Date(l.createdAt) > 2 * 3600e3);
  const st = mgrStats();
  // «Bugun lid» — desktop «Bugungi lidlar» bilan bir manba (server, ROP jamoasi doirasida; lidlar sinxroni tugashini kutmaydi)
  const [att, hs] = await Promise.all([cached('home:ropatt', () => api('/api/attendance/team-day').catch(() => null)), cached('home:hs', () => api('/api/v2/home-summary').catch(() => null), 30000)]);
  const recs = att?.rows || [];
  const stOf = m => { const r = recs.find(x => x.employee?.id === m.id || x.employee?.name === m.name); const v = String(r?.summary?.liveStatus || '').toLowerCase();
    return /leave|ruxsat/.test(v) ? ['Ruxsat', C.vio, T.vio, 'Ruxsatda'] : /late|kech/.test(v) ? ['Kechikdi', C.warn, T.warn] : /absent|kelmadi/.test(v) ? ['Kelmadi', C.bad, T.bad] : ['Faol', C.ok, T.ok]; };
  const f = await api('/api/leads/funnel?' + new URLSearchParams({ course: '', from: `${monthKey()}-01`, to: iso() })).catch(() => null);
  const stp = id => f?.steps?.find(x => x.id === id)?.now ?? '—';
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:#16233B';
  const box = (l, v, h) => `<a href="${h || '#/'}" class="g" style="border-radius:18px;padding:12px;color:#16233B"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${l}</div><div class="h" style="font-size:20px;font-weight:700">${v}</div></a>`;
  const tileF = (l, v) => `<div style="padding:7px 8px;border-radius:11px;background:rgba(39,81,159,.07)"><div style="font-size:10.5px;color:#4A5873;font-weight:600;white-space:nowrap">${l}</div><b style="font-size:15px">${v}</b></div>`;
  const html = `<style>.scr{gap:12px} .j2r>:last-child{border-bottom:none!important}</style>${wirehead(store.user?.name || 'ROP', "ROP · faqat oʻz jamoasi", iconbtn('bell', 'Bildirishnomalar', '#/notif', stale.length > 0))}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${box('Bugun lid', hs?.leads?.today ?? today.length, '#/leads')}${box('Bugun sotuv', closedToday.length, '#/rating')}</div>
    <section class="g j2r" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Jamoa · bugun</b>${st.map(m => { const [l] = stOf(m); const calls = (m.calls ?? L.filter(x => x.managerId === m.id && isToday(x.lastCallAt)).length);
      const sold = L.filter(x => x.managerId === m.id && x.status === 'tolov-yopildi' && isToday(x.paymentClosedSurvey?.closedDate || x.closedDate)).length;
      return `<a href="#/rating" style="${R}"><span>${esc(m.name)}<div style="font-size:11.5px;color:#4A5873">${calls} qoʻngʻiroq · ${sold} sotuv</div></span><b>${esc(l)}</b></a>`; }).join('') || `<div style="${R}"><span>—</span><b>—</b></div>`}</section>
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Voronka · ${monthName().toLowerCase()}</b><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px;margin-top:8px">${tileF('Yangi', stp('yangi'))}${tileF('Urinilmoqda', stp('urinilmoqda'))}${tileF('Tashrifga yoz.', stp('tashrif'))}${tileF('Oʻquvchi', stp('aylandi'))}</div>
      <a href="#/sales/stats" style="${R};border-bottom:none"><span>Chiqib ketganlar (Bekor)<div style="font-size:11.5px;color:#4A5873">sabablari bilan</div></span><b>${f?.dropped?.count ?? '—'} <span style="color:#9AA6BD">›</span></b></a></section>`;
  return { html };
}

// ── Sotuv menejeri ─────────────────────────────────────────────────────────
// v3 dan oldingi sotuv bosh sahifasi (zaxira; v3.js yuklanmasa)
export async function salesHome() {
  const me = myManagerId(); const L = allLeads().filter(l => !me || l.managerId === me);
  const all = mgrStats(); const s = all.find(m => m.id === me) || { deals: 0, sum: 0 }; const rank = all.findIndex(m => m.id === me) + 1;
  const plans = store.state.individualSalesPlans?.[me] || {}; const mk = monthKey();
  const plan = plans[mk] || plans[Object.keys(plans).filter(k => /^\d{4}-\d{2}$/.test(k) && k <= mk).sort().pop()] || { totalAmount: 0, dealsCount: 0 };
  const goal = Number(plan.dealsCount) || 0; const pct = goal ? Math.min(100, Math.round(s.deals / goal * 100)) : 0;
  const rem = L.filter(l => l.reminderAt && new Date(l.reminderAt) <= new Date(iso() + 'T23:59') && !['tolov-yopildi', 'muvaffaqiyatsiz-sotuv'].includes(l.status)).sort((a, b) => new Date(a.reminderAt) - new Date(b.reminderAt));
  const nw = L.filter(l => l.status === 'yangi-lidlar').sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  const ago = v => { const m = Math.round((Date.now() - new Date(v)) / 6e4); return m < 60 ? `${m} daqiqa` : m < 1440 ? `${Math.round(m / 60)} soat` : `${Math.round(m / 1440)} kun`; };
  // «Tashrif» — bugungi sinov darsi / level test (lid bosqichi), keyingisi: vaqt · guruh
  const visitAt = l => l.trialLessonAt || l.trialAt || l.trialDate || l.levelTestAt || l.testAt;
  const tr = L.filter(l => ['sinov-darsida', 'level-testga-yozildi', 'testga-yozildi'].includes(l.status) && isToday(visitAt(l))).sort((a, b) => new Date(visitAt(a)) - new Date(visitAt(b)));
  const nx = tr.find(l => new Date(visitAt(l)) >= new Date()) || tr[0];
  // «Izoh: toʻlov kutilyapti» — bosqich emas, eslatma/izoh matni (kanvas J-SalesHome)
  const payNote = L.filter(l => !['tolov-yopildi', 'muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'].includes(l.status) && /to[ʻ'`’]?lov kutil/i.test(`${l.reminderNote || ''} ${l.note || ''} ${typeof l.comments === 'string' ? l.comments : (Array.isArray(l.comments) ? l.comments.map(c => c?.text || c).join(' ') : '')}`));
  const short = n => { const p = String(n || '').split(/\s+/); return p[0] || ''; };
  // Aylanma — /api/v2/salary bilan bir manba (shu oy to'lovlari → lid menejeri): home-summary.sales.mine
  const hs = await cached('home:hs', () => api('/api/v2/home-summary').catch(() => null), 30000);
  const turnover = hs?.sales?.mine?.sum;
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:#16233B';
  const r3 = (t, sub, n, h) => `<a href="${h}" style="${R}"><span style="min-width:0">${esc(t)}<div style="font-size:11.5px;color:#4A5873;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div></span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${n ?? ''} <span style="color:#9AA6BD">›</span></b></a>`;
  const team = store.user?.ropName || store.user?.teamName || '';
  const html = `<style>.scr{gap:12px} .j2s>:last-child{border-bottom:none!important}</style>${wirehead(store.user?.name || '', team ? `Sotuv menejeri · ${team} jamoasi` : roleLine(), iconbtn('bell', 'Bildirishnomalar', '#/notif', notifCount() > 0))}
    <div class="gd rise" style="border-radius:24px;padding:18px;color:#fff;display:grid;gap:10px"><div style="display:flex;justify-content:space-between"><span style="font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:rgba(255,255,255,.78)">${esc(monthName()[0].toUpperCase() + monthName().slice(1))} rejasi</span><span style="font-size:13px;font-weight:700;color:#86EFAC">#${rank || all.length + 1} jamoada</span></div>
      <div style="display:flex;align-items:baseline;gap:8px"><span class="h" style="font-size:34px;font-weight:700">${s.deals}</span><span style="font-size:16px;color:rgba(255,255,255,.78)">sotuv${goal ? ` / ${goal}` : ''}</span></div>
      <div style="height:10px;border-radius:5px;background:rgba(255,255,255,.15);overflow:hidden"><div class="shine" style="width:${pct}%;height:100%;border-radius:5px;background:linear-gradient(90deg,#5EC8F2,#86EFAC);transition:width .8s"></div></div>
      <div style="font-size:12.5px;color:rgba(255,255,255,.78)">Aylanma ${turnover == null ? '—' : fmt(turnover) + ' soʻm'} · fix 1 mln uchun ≥ 6 mln</div></div>
    <section class="g j2s" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Bugun qilinadigan ishlar</b>
      ${r3(`${rem.length} ta eslatma muddati keldi`, !rem.length ? 'Bugun eslatma yoʻq' : rem.slice(0, 2).map(l => `${short(l.name)} ${hhmm(l.reminderAt)}`).join(' · ') + (rem.length > 2 ? ` · +${rem.length - 2}` : ''), rem.length, '#/leads?st=reminder')}
      ${r3(`${nw.length} ta yangi lid`, nw[0]?.createdAt ? `eng eskisi ${ago(nw[0].createdAt)} oldin` : 'Yangi lid yoʻq', nw.length, '#/leads?st=yangi-lidlar')}
      ${r3(`${tr.length} ta tashrif`, nx ? `keyingisi: ${hhmm(visitAt(nx))}${nx.groupName ? ' · ' + nx.groupName : ''}` : 'Bugun tashrif yoʻq', null, '#/leads?st=sinov-darsida')}
      ${r3('Izoh: toʻlov kutilyapti', `bosqich emas — eslatma${payNote[0] ? ' · ' + (payNote[0].name || '') : ''}`, payNote.length, '#/leads?st=reminder')}</section>`;
  return { html };
}

// ── O'qituvchi ──────────────────────────────────────────────────────────────
async function teacherHome() {
  const d = await groupsList();
  const act = (d.groups || []).filter(g => g.status === 'active');
  const today = act.filter(g => (g.weekdays || []).includes(todayWd())).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
  const stuCount = act.reduce((a, g) => a + (g.counts?.active ?? 0), 0);
  const rooms = d.settings?.rooms || [];
  const att = await cached('home:tatt', () => api('/api/attendance/teacher-summary?month=' + monthKey()).catch(() => null));
  const attPct = att?.percent ?? att?.summary?.percent;
  const nowM = tk().getHours() * 60 + tk().getMinutes(); const toM = t => Number((t || '0:0').slice(0, 2)) * 60 + Number((t || '0:0').slice(3, 5));
  const hw = (store.state.homeworkSubmissions || []).filter(h => h.status === 'pending' || h.status === 'submitted').length;
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:#16233B';
  const room = g => rooms.find(r => r.id === g.roomId)?.name || '—';
  const lesson = g => { const past = nowM >= toM(g.timeStart); const tw = (g.tags || []).includes('2+6');
    return `<a href="#/group/${encodeURIComponent(g.id)}?t=att" style="${R}"><span>${esc(g.timeStart || '—')} · ${esc(g.name || '—')} · ${esc(tw ? '2+6' : (g.level || g.courseName || '—'))}<div style="font-size:11.5px;color:#4A5873">${esc(room(g))} · ${g.counts?.active ?? 0} oʻquvchi${tw ? ' · Face ID alohida' : ''}</div></span><b>${past ? 'Davomat kerak' : 'Keyingi'} <span style="color:#9AA6BD">›</span></b></a>`; };
  const box = (l, v, h) => `<a href="${h}" class="g" style="border-radius:18px;padding:12px;color:#16233B"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${l}</div><div class="h" style="font-size:20px;font-weight:700">${v}</div></a>`;
  const WD = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba']; const dt = new Date();
  const html = `<style>.scr{gap:12px} .j2t>:last-child{border-bottom:none!important}</style>${wirehead(`${String(store.user?.name || '').split(' ')[0]} ustoz`, `${WD[dt.getDay()]}, ${dt.getDate()}-${monthName(dt.getMonth()).toLowerCase()}`, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${box('Bugungi dars', today.length, '#/timetable')}${box('Davomat (oy)', attPct != null ? Math.round(attPct) + '%' : '—', '#/attendance')}</div>
    <section class="g j2t" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Bugungi darslar</b>${today.length ? today.map(lesson).join('') : `<div style="${R}"><span>Bugun dars yoʻq</span><a href="#/timetable" style="font-weight:700">Jadval ›</a></div>`}</section>
    <section class="g" style="border-radius:20px;padding:14px"><a href="#/students" style="${R};border-bottom:none"><span>Uy vazifa tekshiruvi<div style="font-size:11.5px;color:#4A5873">tekshiruvni kutyapti</div></span><b>${hw} <span style="color:#9AA6BD">›</span></b></a></section>
    <div style="font-size:12px;color:#33415C;line-height:1.45">Davomat: Keldi / Yoʻq / Sababli · boʻsh boshlanadi · 2+6 oʻquvchilarni ham ustoz belgilaydi, Face ID — alohida belgi.</div>`;
  return { html };
}

// ── Yordamchi ustoz ─────────────────────────────────────────────────────────
async function asstHome() {
  const cfg = await api('/api/assistant-sessions/config').catch(() => ({}));
  const aid = cfg.myAssistantId || '';
  const [r, av] = await Promise.all([api('/api/assistant-sessions/bookings').catch(() => ({})), aid ? api('/api/assistant-sessions/availability?' + new URLSearchParams({ assistantId: aid })).catch(() => ({})) : {}]);
  const list = (r.bookings || r.items || []).filter(b => !['cancelled'].includes(b.status));
  const tm = b => String(b.time || b.start || '').slice(0, 5);
  const nowM = tk().getHours() * 60 + tk().getMinutes(); const toM = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  const booked = list.filter(b => b.date === iso());
  // Bugungi birinchi bo'sh vaqt (kanvasdagi «Bo'sh · Hali hech kim yozilmagan» qatori)
  const step = cfg.sessionMinutes || 30, wd = new Date().getDay();
  const free = []; (av.windows || []).filter(w => Number(w.weekday) === wd).forEach(w => { for (let m = toM(String(w.start)); m + step <= toM(String(w.end)); m += step) if (m >= nowM && !booked.some(b => tm(b) === hm(m))) free.push(m); });
  free.sort((x, y) => x - y);
  const today = [...booked, ...(free.length ? [{ free: true, start: hm(free[0]) }] : [])].sort((a, b) => String(tm(a)).localeCompare(String(tm(b))));
  const wk = list.filter(b => b.date >= iso() && (new Date(b.date) - new Date(iso())) / 864e5 < 7);
  const next = booked.slice().sort((a, b) => tm(a).localeCompare(tm(b))).find(b => !['done', 'completed', 'missed'].includes(b.status) && toM(tm(b) || '00:00') >= nowM - 5);
  const inMin = next ? toM(tm(next)) - nowM : 0;
  const pend = b => b.status === 'booked' && b.confirmed === false;
  const ST = b => b.free ? ['Kutilmoqda', C.muted, T.grey] : ['done', 'completed'].includes(b.status) ? ["O'tdi", C.ok, T.ok] : b.status === 'missed' ? ['Kelmadi', C.bad, T.bad] : pend(b) ? ['Tasdiqlash', C.warn, T.warn] : b === next ? ['Keyingi', C.brand, T.brand] : ['Kutilmoqda', C.muted, T.grey];
  const hw = (store.state.homeworkSubmissions || []).filter(h => h.status === 'pending' || h.status === 'submitted').length;
  const row2 = b => { const [l, c, bg] = ST(b); const act = pend(b) ? `<button type="button" data-ok="${esc(b.id)}" style="border:0;cursor:pointer;display:inline-flex;align-items:center;height:28px;padding:0 12px;border-radius:14px;background:${C.brand};color:#fff;font-family:inherit;font-size:12px;font-weight:600;white-space:nowrap">Tasdiqlash</button>` : `<span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:${bg};color:${c};font-size:12px;font-weight:600;white-space:nowrap">${l}</span>`;
    return `<a href="${b.free ? '#/slots' : '#/bookings?v=up'}" style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);color:${C.navy}"><div style="width:50px;font-size:15px;font-weight:800;flex-shrink:0">${esc(tm(b))}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${b.free ? "Bo'sh" : esc(b.studentName || "O'quvchi")}</div><div style="font-size:12.5px;color:${C.muted};margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${b.free ? 'Hali hech kim yozilmagan' : esc(b.topic || `${b.duration || step} daq`)}</div></div>${act}</a>`; };
  const html = `${head()}
    <a href="#/bookings?v=up" class="gd rise" style="border-radius:26px;padding:16px;color:#fff;display:flex;align-items:center;gap:14px"><img src="${IMG('headset')}" alt="" style="width:76px;height:76px;object-fit:contain;flex-shrink:0">
      <div style="flex:1;min-width:0"><div style="font-size:12px;font-weight:600;letter-spacing:.8px;text-transform:uppercase;color:rgba(255,255,255,.78)">${next ? (inMin > 0 ? `${inMin} daqiqadan keyin` : 'Hozir') : 'Bugun'}</div>
      <div style="font-size:20px;font-weight:800;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${next ? `${esc(tm(next))} · ${esc(next.studentName || "O'quvchi")}` : "Mashg'ulot yo'q"}</div>${next ? `<div style="font-size:13px;color:rgba(255,255,255,.85);margin-top:2px">${next.duration || step} daq${next.topic ? ' · ' + esc(next.topic) : ''}</div>` : ''}</div>
      <span style="display:flex">${svg('right', 22)}</span></a>
    ${grid([kpi(booked.length, 'Bugun', C.brand, 'cal', T.brand), kpi(wk.length, 'Shu hafta', '#0E7490', 'users', 'rgba(14,116,144,0.12)'), kpi(hw, 'Uy vazifa', C.vio, 'note', T.vio)], 3)}
    <div class="card g" style="padding:12px 14px 6px;gap:0"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><h2 style="margin:0;font-size:16px;font-weight:700">Bugungi mashg'ulotlar</h2><a href="#/bookings?v=up" style="font-size:13px;font-weight:600">Hammasi</a></div>
    ${today.length ? today.map(row2).join('') : empty("Bugun yozilgan o'quvchi yo'q", 'calendar')}</div>`;
  return { html, mount(el) {
    el.querySelectorAll('[data-ok]').forEach(x => x.onclick = async ev => { ev.preventDefault(); ev.stopPropagation(); x.disabled = true;
      try { await api(`/api/assistant-sessions/bookings/${encodeURIComponent(x.dataset.ok)}/confirm`, { method: 'POST', body: {} }); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { x.disabled = false; alert(e.message); } });
  } };
}

// ── Qabulxona ───────────────────────────────────────────────────────────────
async function recHome() {
  const L = allLeads();
  const at = l => l.trialLessonAt || l.trialAt || l.trial?.date || l.trialDate;
  const tests = L.filter(l => ['level-testga-yozildi', 'testga-yozildi'].includes(l.status) && isToday(l.levelTestAt || l.testAt));
  const trials = L.filter(l => l.status === 'sinov-darsida' && isToday(at(l)));
  const pays = L.filter(l => ['tolov-kutilyapti', 'tolov-jarayonida'].includes(l.status) && isToday(l.paymentDueDate || l.paymentSurvey?.nextPaymentDate));
  const rows = [...tests.map(l => [hhmm(l.levelTestAt || l.testAt), l, `Level test${l.managerName ? ' · ' + first(l.managerName) : ''}`, 'Keldi']), ...trials.map(l => [hhmm(at(l)), l, `Sinov darsi${l.groupName ? ' · ' + l.groupName : ''}`, 'Keldi']), ...pays.map(l => [hhmm(l.paymentDueDate) || '—', l, `To'lov · ${fmt(l.paymentSurvey?.debtAmount || l.price || 0)}`, 'Kassa'])].sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  const total = rows.length;
  const html = `${head()}
    <div class="hero gd rise" style="gap:6px"><span class="lbl">Bugun markazga keladi</span><div class="big">${total} <span style="font-size:16px;opacity:.8">kishi</span></div><div style="font-size:12.5px;color:rgba(255,255,255,.78)">${tests.length} level test · ${trials.length} sinov darsi · ${pays.length} to'lov</div></div>
    <div class="grid2">${[['plus', 'Yangi tashrif', '#/walkin', C.brand, T.brand], ['wallet', "To'lov qabul", '#/cash', C.ok, T.ok]].map(([ic, l, h, c, b]) => `<a href="${h}" class="card g" style="flex-direction:row;align-items:center;gap:10px;padding:12px;color:${C.navy};font-weight:700;font-size:14.5px">${tile(ic, c, b, 36)}${l}</a>`).join('')}</div>
    <div class="sect"><h2>Kelishi kutilmoqda</h2><a href="#/timetable" style="font-size:13px;font-weight:600">Jadval</a></div>
    ${rows.length ? listCard(rows.map(([t, l, sub, act]) => `<a href="${act === 'Kassa' ? '#/cash' : '#/lead/' + encodeURIComponent(l.id)}" style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);color:${C.navy}"><b style="width:46px;font-size:14px">${esc(t || '—')}</b><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600">${esc(l.name || '')}</div><div style="font-size:12.5px;color:${C.muted}">${esc(sub)}</div></div>${pill(act, act === 'Kassa' ? C.ok : C.brand, act === 'Kassa' ? T.ok : T.brand)}</a>`)) : empty('Bugun hech kim kutilmayapti', 'calendar')}`;
  return { html };
}

// ── Targetolog ──────────────────────────────────────────────────────────────
async function targetHome() {
  // Yagona hisob: /api/marketing/target (shu oy, target lidlar) — Desktop Marketing va Sotuv statistikasi bilan bir xil SQL
  const m = await cached('mkt:' + monthKey(), () => api('/api/marketing/target?month=' + monthKey()).catch(() => null), 30000); const sl = m?.sales;
  const html = `${head()}
    ${card(statCard('Target statistikasi', [statBox('Target lidlar', sl ? sl.leads : '—'), statBox('Yopilgan sotuvlar', sl ? sl.won : '—', C.ok), statBox('Konversiya', sl && sl.conversion != null ? Math.round(sl.conversion) + '%' : '0%'), statBox('Sotuv summasi', (sl?.closedSum == null ? '—' : fmt(sl.closedSum)) + " so'm", C.ok)]), '', 'gap:12px')}
    ${listCard([todoRow('target', '#DB2777', 'rgba(219,39,119,0.10)', 'Target monitoringi', '', null, '#/marketing'), todoRow('chat', C.brand, T.brand, 'Lidlar (faqat ko\'rish)', '', null, '#/leads'), todoRow('sms', C.vio, T.vio, 'SMS rassilka', '', null, '#/sms')])}`;
  return { html };
}

// ── HR ──────────────────────────────────────────────────────────────────────
async function hrHome() {
  const [att, cand] = await Promise.all([api('/api/attendance/day').catch(() => null), api('/api/hr/candidates').catch(() => null)]);
  const b = att?.board || {};
  const box = (l, v, sub = '') => `<div class="g" style="border-radius:18px;padding:12px 14px"><div style="font-size:11.5px;font-weight:700;color:#33415C">${esc(l)}</div><div class="h" style="font-size:28px;font-weight:700;color:#16233B;line-height:1.15;margin-top:2px">${esc(String(v))}</div><div style="font-size:11.5px;color:#4A5873">${esc(sub)}</div></div>`;
  const ln = (t, h) => `<a href="${h}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:#16233B"><span>${esc(t)}</span><b style="color:#9AA6BD">›</b></a>`;
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Bosh sahifa', 'HR menejer', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${box('Bugun ishda / jami', `${b.atWork ?? b.arrived ?? 0} / ${b.expected ?? b.total ?? (store.state.hrEmployees || []).length}`)}${box('Kechikkanlar', b.late ?? 0)}${box('Yuz tasdigʻi', att?.status?.facesPending ?? 0, 'faqat admin tasdiqlaydi')}${box('Yangi nomzodlar', (cand?.candidates || []).length)}</div>
    <section class="g j2h" style="border-radius:20px;padding:14px">${[['Xodimlar', '#/hr'], ['Face ID davomat', '#/hr/attendance'], ['Yuz namunalari', '#/hr/faces'], ['Vakansiya', '#/hr/vacancy'], ['Jarimalar', '#/hr/penalties'], ['Ruxsatlar', '#/hr/leaves']].map(([t, h]) => ln(t, h)).join('')}</section></div><style>.j2h>a:last-child{border-bottom:none!important}</style>`;
  return { html };
}

// ── Ko'proq — rolga ochiq bo'limlar ─────────────────────────────────────────
const MENU = {
  admin: [['Ish', [['chat', "Sotuv bo'limi", '#/leads'], ['mega', 'Marketing', '#/marketing', '#DB2777', 'rgba(219,39,119,0.10)'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['grad', "O'quvchilar", '#/students'], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['book', 'Akademik', '#/academic', C.vio, T.vio], ['coin', 'Moliya', '#/finance', C.ok, T.ok], ['brief', "HR bo'limi", '#/hr', C.warn, T.warn], ['chart', 'Analitika', '#/analytics', '#0E7490', 'rgba(14,116,144,0.12)']]],
    ['Boshqaruv', [['mobile', 'Mobil ilova', '#/appadmin'], ['send', 'Sozlamalar', '#/settings', '#0088CC', 'rgba(0,136,204,0.12)'], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)'], ['box', 'Arxiv', '#/archive', C.muted, 'rgba(75,88,112,0.12)'], ['flag', 'Maktablar', '#/schools'], ['book', 'Kitoblar', '#/books']]]],
  rop: [['Sotuv', [['chat', 'Lidlar', '#/leads'], ['trophy', 'Reyting', '#/rating', C.warn, T.warn], ['target', 'Sotuv rejasi', '#/plan', C.ok, T.ok], ['file', 'Skriptlar', '#/scripts'], ['alert', 'Qarzdorlar', '#/debtors', C.bad, T.bad], ['flag', 'Maktablar', '#/schools'], ['book', 'Kitoblar', '#/books'], ['sms', 'SMS', '#/sms']]],
    ["Ta'lim", [['grad', "O'quvchilar", '#/students'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['brief', "HR bo'limi", '#/hr', C.warn, T.warn], ['chart', 'Analitika', '#/analytics', '#0E7490', 'rgba(14,116,144,0.12)'], ['mega', 'Marketing', '#/marketing', '#DB2777', 'rgba(219,39,119,0.10)']]]],
  sales: [['Sotuv', [['chat', 'Lidlar', '#/leads'], ['trophy', 'Reyting', '#/rating', C.warn, T.warn], ['target', 'Reja', '#/plan', C.ok, T.ok], ['file', 'Skriptlar', '#/scripts'], ['alert', 'Qarzdorlar', '#/debtors', C.bad, T.bad], ['flag', 'Maktablar', '#/schools'], ['book', 'Kitoblar', '#/books'], ['grad', "O'quvchilar", '#/students']]]],
  teacher: [['Ish', [['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['check', 'Davomat', '#/attendance', C.ok, T.ok], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['grad', "O'quvchilar", '#/students'], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)']]]],
  asst: [['Ish', [['cal', "Mashg'ulotlar", '#/bookings'], ['clock', "Bo'sh vaqt", '#/slots', C.vio, T.vio], ['grad', "O'quvchilar", '#/students'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)']]]],
  rec: [['Ish', [['plus', 'Tashrif', '#/walkin'], ['wallet', 'Kassa', '#/cash', C.ok, T.ok], ['users', 'Yordamchi ustoz', '#/rec/asst', C.vio, T.vio], ['chat', 'Lidlar', '#/leads'], ['grad', "O'quvchilar", '#/students'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)']]]],
  target: [['Marketing', [['target', 'Target', '#/marketing', '#DB2777', 'rgba(219,39,119,0.10)'], ['chat', 'Lidlar', '#/leads'], ['sms', 'SMS rassilka', '#/sms'], ['file', 'Kontent reja', '#/soon/kontent', C.muted, 'rgba(75,88,112,0.12)'], ['eye', 'Raqobatchilar', '#/soon/raqobat', C.muted, 'rgba(75,88,112,0.12)'], ['chart', 'Statistika', '#/soon/mstat', C.muted, 'rgba(75,88,112,0.12)']]]],
  hr: [['HR', [['users', 'Xodimlar', '#/hr'], ['clock', 'Davomat', '#/hr/attendance', C.ok, T.ok], ['brief', 'Vakansiya', '#/hr/vacancy', C.warn, T.warn], ['cal', 'Ruxsatlar', '#/hr/leaves'], ['alert', 'Jarimalar', '#/hr/penalties', C.bad, T.bad], ['org', 'Org Struktura', '#/hr/org', C.vio, T.vio], ['fingerprint', 'Face ID', '#/hr/faces'], ['file', "Yo'riqnomalar", '#/guides', C.muted, 'rgba(75,88,112,0.12)'], ['file', 'Shartnomalar', '#/soon/shartnoma', C.muted, 'rgba(75,88,112,0.12)']]]],
};
const EXTRA_M = ['#/settings', '#/schools', '#/books'];
// V2: «Ko'proq» bo'limlari yagona konfiguratsiyadan (js/roleMenu.js); ranglar eski MENU'dan olinadi
function menuGroups() {
  const colors = {};
  Object.values(MENU).flat().forEach(([, items]) => (items || []).forEach(([ic, , h, c, b]) => { colors[h] ||= [ic, c, b]; }));
  const key = CAB_TO_ROLE[store.cab] || 'tozalovchi';
  // Jamoa App'dagi nomlar (desktop yon menyusiga tegmaydi)
  const JL = store.cab === 'asst' ? { '#/slots': "Bo'sh vaqtlarim", '#/certs': 'Testlar va sertifikatlar' } : {};
  const isBosh = String(store.user?.realRole || store.user?.role || '').toLowerCase() === 'boshqaruvchi';
  const boshG = isBosh ? [['Boshqaruvchi', [{ ic: 'sun', label: 'Oyni yopish', jamoa: '/manager' }, { ic: 'wallet', label: 'Kassa', jamoa: '/cash' }, { ic: 'bolt', label: 'Kommunal', jamoa: '/kommunal' }]]] : [];
  return [...boshG, ...window.MAVR_ROLE_MENU.jamoaMoreFor(key)].map(([t, items]) => [t, items.map(it => { const h = '#' + it.jamoa; const [ic, c, b] = colors[h] || [it.ic]; return [ic || it.ic, JL[h] || it.label, h, c, b]; })]);
}
route('/manager', async () => managerHome());
route('/home/more', async () => { const F2 = await import('./finalflow.js'); return { nobar: true, html: backhead('Batafsil statistika') + F2.adminHome2() }; });
// J2-Menu-Sales: sotuv menejeri uchun ro'yxat ko'rinishi (Sotuv / Men)
async function salesMenu() {
  const [pen, of] = await Promise.all([cached('menu:pen', () => api('/api/v2/my-penalties').catch(() => null), 30000), cached('menu:office', () => api('/api/v2/office').catch(() => null), 30000)]);
  const ln = (t, h, v = '') => `<a href="${h}" style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:${C.navy}"><span>${esc(t)}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${esc(v)} <span style="color:#9AA6BD">›</span></b></a>`;
  const sec2 = (t, rows) => `<section class="g j2ms" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">${t}</b>${rows.join('')}</section>`;
  const html = `<style>.j2ms>a:last-child{border-bottom:none!important}</style><div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead("Koʻproq", 'Sotuv menejeri · faqat sizga ochiq boʻlimlar', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${sec2('Sotuv', [ln('Lidlar', '#/leads'), ln('Statistika', '#/sales/stats'), ln('Reyting', '#/rating'), ln('Kitoblar', '#/books'), ln('Muassasalar', '#/institutions'), ln('Sotuv rejasi', '#/plan')])}
    ${sec2('Men', [ln('Mening kunim', '#/myday', 'Face ID'), ln("Ruxsat so'rash", '#/ruxsat', 'kelmaslik · kech qolish'), ln('Maoshim', '#/salary', 'oy hisobi'), ln('Jarimalarim va qoidalar', '#/my-penalties', pen ? `${fmt(pen.total || 0)} soʻm` : ''), ln('Onlayn ofis', '#/office', of?.counts ? `${of.counts.ofis || 0} kishi` : '')])}
    <div style="height:90px"></div></div>`;
  return { html };
}
route('/menu', async () => {
  // v3 (2026-12-12, Abdulloh): sotuvda «Ko'proq» yo'q — hammasi Profil ichida
  if (store.cab === 'sales') return '/me';
  void salesMenu;
  // Bir xil nomli guruhlar (masalan ikkita «Boshqaruv») bitta kartaga birlashtiriladi
  const groups = menuGroups().reduce((acc, [t, it]) => { const g = acc.find(x => x[0] === t); if (g) g[1].push(...it); else acc.push([t, [...it]]); return acc; }, []);
  const html = `${tophead("Bo'limlar", "Rolingizga ochiq bo'limlar", iconbtn('search', 'Qidirish', '#/search'))}
    ${groups.map(([t, items]) => { const main = items.filter(x => !EXTRA_M.includes(x[2])); return main.length ? `${sect(t)}${card(main.map(([ic, l, h, c, b]) => row(tile(ic, c || C.brand, b || T.brand, 36), l, '', chev(), h)).join(''), 'tight')}` : ''; }).join('')}
    ${sect('Shaxsiy')}
    ${card(row(tile('clock', C.ok, T.ok, 36), 'Mening kunim', 'Davomat · jarima · ruxsat', chev(), '#/myday') + row(tile('cal', C.warn, T.warn, 36), "Ruxsat so'rash", 'Ishga kelmaslik · kech qolish', chev(), '#/ruxsat') + row(tile('wallet', C.brand, T.brand, 36), 'Mening maoshim', `${monthName()} hisob-kitobi`, chev(), '#/salary') + row(tile('users', C.ok, T.ok, 36), 'Onlayn ofis', 'Kim qayerda · jonli', chev(), '#/office'), 'tight')}
    ${(() => { const ex = groups.flatMap(([, items]) => items).filter(x => EXTRA_M.includes(x[2])); return `${sect('Qo\'shimcha')}${ex.length ? card(ex.map(([ic, l, h, c, b]) => row(tile(ic, c || C.brand, b || T.brand, 36), l, '', chev(), h)).join(''), 'tight') : ''}${card(row(tile('users', C.vio, T.vio, 36), 'Muloqot', 'Hamkasblar bilan yozishish', chev(), '#/chat') + row(tile('note', C.navy, 'rgba(22,35,59,0.07)', 36), 'Profil', CAB_NAMES[store.cab] || '', chev(), '#/profile'), 'tight')}<div style="height:90px"></div>`; })()}`;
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
  const sys = [];
  const ATT_CABS = ['admin', 'rop', 'teacher', 'asst'];
  const gr = ATT_CABS.includes(store.cab) ? await groupsList().catch(() => ({ groups: [] })) : { groups: [] };
  if (ATT_CABS.includes(store.cab) && (gr.groups || []).some(g => g.status === 'active' && (g.weekdays || []).includes(todayWd()))) sys.push({ id: 'att_' + iso(), ic: 'check', c: C.brand, t: T.brand, title: 'Davomat eslatmasi', sub: 'Bugun dars kuni — davomatni belgilashni unutmang', href: '#/attendance' });
  if (['admin', 'rop', 'target'].includes(store.cab)) { const lb = store.state.leads || {}; const tot = Object.values(lb).reduce((a, v) => a + (v || []).length, 0); if (tot) sys.push({ id: 'leads_summary', ic: 'chat', c: C.ok, t: T.ok, title: 'Lidlar hisoboti', sub: `Jami ${fmt(tot)} ta lid (${(lb.english || []).length} ingliz, ${(lb.russian || []).length} rus, ${(lb.pmt || []).length} PMT)`, href: '#/leads' }); }
  if (['admin', 'rop'].includes(store.cab)) (store.state.teachers || []).filter(t => t.expectedLessons != null).forEach(t => { const exp = Number(t.expectedLessons), done = Number(t.completedLessons || 0); if (exp && done / exp < .5) sys.push({ id: 'kpi_' + t.id + monthKey(), ic: 'alert', c: C.warn, t: T.warn, title: 'Davomat belgilanmagan', sub: `${t.name}: ${done}/${exp} (kalendardan) dars (${Math.round(done / exp * 100)}%)`, href: '#/salary' }); });
  let read = []; try { read = JSON.parse(localStorage.getItem('jm_notif_read') || '[]'); } catch {}
  const sysHtml = f === 'all' && sys.length ? card(sys.map(i => `<div style="position:relative">${row(tile(i.ic, i.c, i.t, 40), i.title, i.sub, read.includes(i.id) ? '' : `<span style="width:8px;height:8px;border-radius:4px;background:${C.bad}"></span>`, i.href)}</div>`).join(''), 'tight') : '';
  // Kanvasdagidek turlar bo'yicha yig'ma: har lid alohida emas — «N ta yangi lid» (oxirgi 7 kun)
  // 2026-12-07 (Abdulloh): bildirishnomalar tuzatilguncha eski xabarlar ko'rsatilmaydi — faqat shu vaqtdan keyingilari
  const NOTIF_SINCE = Date.parse('2026-12-07T05:25:00+05:00');
  const recent = items.filter(i => (f === 'all' || i.k === f) && Date.now() - new Date(i.at) < 7 * 864e5 && new Date(i.at).getTime() >= NOTIF_SINCE);
  const AGG = { lead: ['chat', C.brand, T.brand, n => `${n} ta yangi lid`, '#/leads'], pay: ['coin', C.ok, T.ok, n => `${n} ta toʻlov yopildi`, '#/leads'], hr: ['brief', C.warn, T.warn, n => `${n} ta ruxsat soʻrovi`, '#/hr/leaves'] };
  const list = Object.entries(AGG).map(([k, [ic, c, t, ttl, href]]) => { const g = recent.filter(i => i.k === k).sort((a, b) => new Date(b.at) - new Date(a.at)); if (!g.length) return null;
    const today = g.filter(i => isToday(i.at)).length;
    return { k, at: g[0].at, ic, c, t, title: ttl(g.length), sub: [today ? `bugun ${today} ta` : 'oxirgi 7 kun', g.slice(0, 2).map(i => i.k === 'lead' ? i.title.replace(/^Yangi lid: /, '') : i.sub.split(' · ')[0]).join(', ')].filter(Boolean).join(' · '), href: g.length === 1 ? g[0].href : href, n: g.length }; }).filter(Boolean);
  const day = v => isToday(v) ? 'Bugun' : (iso(new Date(v)) === iso(new Date(Date.now() - 864e5)) ? 'Kecha' : 'Avvalroq');
  const groups = {}; list.forEach(i => (groups[day(i.at)] ||= []).push(i));
  const allN = [...sys.map(i => ({ ...i, key: i.id })), ...list.map(i => ({ ...i, key: i.k + '_' + i.n + '_' + i.at }))];
  const unread = i => !read.includes(i.key);
  const html = `<div class="bh"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted}">Bildirishnomalar</div><h1 style="margin:0;font-size:19px;font-weight:700">Bildirishnomalar</h1></div>${allN.some(unread) ? `<button type="button" data-readall class="chip" style="height:32px;color:${C.brand}">Barchasini o'qildi</button>` : ''}</div>
    ${allN.length ? card(allN.map(i => `<a class="row" href="${i.href}">${tile(i.ic, i.c, i.t, 40)}<div class="m"><div class="tt">${esc(i.title)}</div><div class="ss" style="white-space:normal">${esc(i.sub)}</div></div>${unread(i) ? `<span style="width:9px;height:9px;border-radius:5px;background:${C.brand};flex:none"></span>` : (i.at ? `<span style="font-size:12px;color:${C.muted}">${esc(dateLabel(i.at))}</span>` : '')}</a>`).join(''), 'tight') : empty("Yangi bildirishnoma yo'q", 'bell')}`;
  return { html, mount(el) { el.querySelector('[data-readall]') && (el.querySelector('[data-readall]').onclick = () => { localStorage.setItem('jm_notif_read', JSON.stringify(allN.map(i => i.key))); dispatchEvent(new HashChangeEvent('hashchange')); }); el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('/notif?f=' + b.dataset.f, true)); } };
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
    const LN = { english: 'Ingliz tili', russian: 'Rus tili', pmt: 'PMT', german: 'Nemis tili', korean: 'Koreys tili', math: 'Matematika' };
    const crs = ((store.state.settings || {}).courses || store.state.courses || []);
    const courseOf = (st) => { const c = (st.courses || [])[0]; if (c) return typeof c === 'string' ? (crs.find(x => x.id === c)?.name || c) : (c.name || ''); const g = (st.groups || [])[0]; const cid = g?.courseId; return (cid && crs.find(x => x.id === cid)?.name) || LN[g?.salesLang || st.subject] || ''; };
    const bal = b => { const a = b?.amount; if (a == null) return ''; return `<b style="font-size:14px;color:${a < 0 ? C.bad : a > 0 ? C.ok : C.muted}">${a > 0 ? '+' : a < 0 ? '−' : ''}${fmt(Math.abs(a))}</b>`; };
    const books = (store.state.bookRoadmap || []).map((b, i) => ({ ...b, _i: i })).filter(b => String(b.studentName || b.name || '').toLowerCase().includes(tl) || (dig.length >= 3 && String(b.phone || '').replace(/\D/g, '').includes(dig))).slice(0, 5);
    res = [(stu.data || []).length && card(sect("O'quvchilar") + stu.data.map(st => row(avatar(st.name, 36, { bg: STU_G, src: st.avatarUrl || '' }), st.name, [(st.groups || []).map(g => g.name).join(', '), courseOf(st)].filter(Boolean).join(' · ') || st.phone || '', bal(st.balance) || chev(), `#/student/${encodeURIComponent(st.id)}`)).join(''), 'tight'),
      leads.length && card(sect('Lidlar') + leads.map(l => row(avatar(l.name, 36, { bg: STU_G }), l.name, [stLabel(l.status), LN[l.language] || l.language].filter(Boolean).join(' · '), chev(), `#/lead/${encodeURIComponent(l.id)}`)).join(''), 'tight'),
      books.length && card(sect('Kitob yetkazish') + books.map(b => row(tile('book', C.warn, T.warn, 34), b.studentName || b.name || "O'quvchi", [b.stage || b.status, b.address].filter(Boolean).join(' · '), chev(), `#/books?lang=${encodeURIComponent(b.subject || b.language || 'english')}`)).join(''), 'tight'),
      gr.length && card(sect('Guruhlar') + gr.map(g => row(tile('users', C.vio, T.vio, 34), g.name, `${daysLabel(g)} · ${g.timeStart || ''}`, chev(), `#/group/${encodeURIComponent(g.id)}`)).join(''), 'tight'),
      emp.length && ['admin', 'hr', 'rop'].includes(store.cab) && card(sect('Xodimlar') + emp.map(e => row(avatar(e.name, 36), e.name, e.role, chev(), `#/hr/emp/${encodeURIComponent(e.id)}`)).join(''), 'tight')].filter(Boolean).join('') || empty('Hech narsa topilmadi');
  }
  const html = `${backhead('Qidiruv')}${search("Ism, telefon, guruh…", t)}${res || `<div class="empty">Kamida 2 ta harf yozing</div>`}`;
  return { nobar: true, html, mount(el) { const i = el.querySelector('[data-search]'); i.focus(); i.setSelectionRange(i.value.length, i.value.length); i.oninput = debounce(e => go('/search?s=' + encodeURIComponent(e.target.value), true), 400); } };
});
