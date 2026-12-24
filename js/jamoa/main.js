// Mavr Jamoa — ilova qobig'i: kirish, bot qulfi, pastki menyu, sahifalar
import { leadsReady, $, esc, api, token, setSession, clearSession, store, loadMe, loadState, loadClientVersion, route, go, match, bus, toast, CAB_NAMES, CAB_TO_ROLE } from './core.js';
import { svg, logo, IMG, btn, card, ifield } from './ui.js';
import './screens/hrV2.js';
import './screens/opsV2.js';
import './screens/leadsV2.js';
import './screens/twoSixV2.js';
import './screens/home.js';
import './screens/sales.js';
import './screens/students.js';
import './screens/teach.js';
import './screens/leadflow.js';
import './screens/groupflow.js';
import './screens/studentflow.js';
import './screens/acadflow.js';
import './screens/finflow.js';
import './screens/faceflow.js';
import './screens/extraflow.js';
import { forgot } from './screens/finalflow.js';
import { impersonationBar } from './screens/hrflow.js';
import './screens/staff.js';
import './screens/finance.js';
import './screens/misc.js';
import './screens/ruxsat.js';
import './screens/locks.js';
import './screens/v3.js';
import './screens/adminV3.js';
import './screens/ustozV3.js';
window.MavrApi = api; // js/ruxsat-lock.js (majburiy izoh / kun oxiri oynasi) shu orqali so'raydi

// Har kabinet pastki menyusi — yagona konfiguratsiyadan (js/roleMenu.js → JAMOA_TABS)
export const TABS = Object.fromEntries(Object.entries(CAB_TO_ROLE).map(([cab, key]) => [cab, window.MAVR_ROLE_MENU.JAMOA_TABS[key]]));

// Kanvasning 2-avlod (J2) ekranlari keng fon dog'larida chizilgan — shu yo'llarda fon ham shunday
const WIDE_BG = /^\/(kommunal|leads|rec\/asst|bookmoney|hr\/staff|hr\/penalty-rules|rooms|my-penalties|twosix|acad\/trial|office)(\/|$)/;
function wideBg(path) {
  if (path === '/') return ['hr', 'cleaner', 'manager', 'rec'].includes(store.cab);
  if (path === '/attendance') return store.cab === 'teacher';
  return WIDE_BG.test(path);
}
function tabbar(path) {
  // Boshqaruvchi (BOSHQARUVCHI_AS='admin') — admin bilan bir xil pastki panel; Kassa/Kommunal «Ko'proq»da
  const tabs = TABS[store.cab] || TABS.teacher;
  // Eng uzun mos keluvchi yo'l faol bo'ladi
  let best = -1, bestLen = -1;
  // «/hr» tabi faqat xodimlar bo'limida faol (HR ichki sahifalari kanvasda «Ko'proq» ostida)
  const pre = h => h !== '/' && path.startsWith(h + '/') && !(h === '/hr' && !/^\/hr\/(emp|staff)\//.test(path));
  tabs.forEach(([, , h0], i) => { const h = h0.split('?')[0]; if ((path === h || pre(h)) && h.length > bestLen) { best = i; bestLen = h.length; } });
  if (best < 0 && path === '/') { best = tabs.findIndex(t => t[2] === '/'); if (best < 0) best = 0; }
  // Shaxsiy ekranlar (Mening kunim, maosh, ruxsat, jarimalar) — Kabinet tabi faol
  if (best < 0 && /^\/(myday|salary|leave|my-penalties|profile|settings|students|student|leads\/funnel|plan|bookmoney|me|ruxsat)(\/|$)/.test(path)) best = tabs.findIndex(t => /cabinet|kabinet|me$/i.test(t[2]) || ['Kabinet', 'Profil'].includes(t[0]));
  if (best < 0 && /^\/(group|twosix)(\/|$)/.test(path)) best = tabs.findIndex(t => t[2] === (path.startsWith('/group') ? '/jadval' : '/tashrif'));
  // Bosh sahifadan ochiladigan ekranlar (bildirishnoma, qidiruv, tashrif) — Bosh/Bugun tabi faol
  if (best < 0 && store.cab === 'teacher') { const m = path.startsWith('/ak/g') ? '/u/groups' : path.startsWith('/ak/s') ? '/u/students' : path.startsWith('/u/maosh') ? '/me' : path === '/u/dars' ? '/u/darslik' : ''; if (m) best = tabs.findIndex(t => t[2] === m); }
  if (best < 0 && /^\/(notif|search|walkin)(\/|$)/.test(path)) best = tabs.findIndex(t => t[2] === '/');
  if (best < 0 && /^\/salaries(\/|$)/.test(path)) best = tabs.findIndex(t => t[2] === '/finance');
  if (best < 0 && /^\/lead\//.test(path)) best = tabs.findIndex(t => t[2] === '/leads');
  if (best < 0 && path !== '/') best = tabs.findIndex(t => t[2] === '/menu');
  return `<nav class="tb g" aria-label="Asosiy menyu">${tabs.map(([l, ic, h], i) => `<a href="#${h}" class="${i === best ? 'on' : ''}" aria-label="${esc(l)}" ${i === best ? 'aria-current="page"' : ''}>${svg(ic, 21)}<span>${esc(l)}</span></a>`).join('')}</nav>`;
}

// Kirish ekrani qori — faqat bezak (D-K1 bilan bir xil uslub)
function loginSnow() {
  const fl = '<path d="M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M12 2l-2.5 2.5M12 2l2.5 2.5M12 22l-2.5-2.5M12 22l2.5-2.5"/>';
  let h = '';
  for (let i = 0; i < 24; i++) {
    const l = (Math.random() * 96).toFixed(1), d = (9 + Math.random() * 9).toFixed(1), dl = (-Math.random() * 16).toFixed(1), o = (0.55 + Math.random() * 0.4).toFixed(2);
    const st = `left:${l}%;opacity:${o};animation:jmsnow ${d}s linear ${dl}s infinite`;
    h += i % 3 === 0
      ? `<svg viewBox="0 0 24 24" width="${[8, 10, 13, 16][i % 4]}" height="${[8, 10, 13, 16][i % 4]}" fill="none" stroke="#FFFFFF" stroke-width="1.4" stroke-linecap="round" style="${st};filter:drop-shadow(0 0 2px rgba(120,150,200,.6))">${fl}</svg>`
      : `<i style="${st};width:${3 + i % 4}px;height:${3 + i % 4}px;border-radius:50%;background:#fff;box-shadow:0 0 3px rgba(120,150,200,.55)"></i>`;
  }
  return `<style>@keyframes jmsnow{0%{transform:translate(0,-20px) rotate(0)}100%{transform:translate(22px,110vh) rotate(300deg)}}.snow>*{position:absolute;top:-20px}@media (prefers-reduced-motion:reduce){.snow *{animation:none!important}}</style><div class="snow" aria-hidden="true" style="position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0">${h}</div>`;
}
// ── Kirish ──────────────────────────────────────────────────────────────────
function loginScreen() {
  $('#app').innerHTML = `${loginSnow()}<div class="scr nobar" style="position:relative;z-index:1">
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:60px" class="rise">${logo(150)}<div style="font-size:14px;color:var(--muted);font-weight:500">Jamoa ilovasi · xodimlar uchun</div></div>
    <form class="card g rise" style="padding:20px;border-radius:28px;gap:12px" id="lf" autocomplete="on">
      <h1 class="h" style="margin:0;font-size:24px">Xush kelibsiz</h1>
      <p style="margin:0;font-size:14px;color:var(--muted);line-height:1.45">CRM'dagi login va parolingiz bilan kiring. Ilova rolingizni o'zi aniqlaydi.</p>
      ${ifield('Login yoki telefon', 'phone', 'name="email" autocomplete="username" required autocapitalize="none" inputmode="email"')}
      ${ifield('Parol', 'lock', 'type="password" name="password" autocomplete="current-password" required')}
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><label style="display:flex;align-items:center;gap:10px;font-size:14px;font-weight:600;color:var(--navy);cursor:pointer"><input type="checkbox" id="rm" checked style="width:20px;height:20px;accent-color:var(--brand)">Eslab qolish</label><button type="button" id="fg" style="font-size:13px;color:var(--brand);font-weight:700">Kirish ma'lumotlari yo'qmi?</button></div>
      <div id="lerr" style="color:var(--bad);font-size:13px;font-weight:600"></div>
      <button class="btn p" type="submit">Kirish</button>
    </form>
    <div style="text-align:center;font-size:12.5px;color:var(--muted)">Kirish muammosi bo'lsa — administratorga murojaat qiling</div></div>`;
  $('#fg').onclick = forgot;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const b = e.target.querySelector('button'); b.disabled = true; $('#lerr').textContent = '';
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: { email: String(f.get('email')).trim(), password: f.get('password') } });
      if (r.user?.role === 'student') { $('#lerr').textContent = "Bu xodimlar ilovasi. O'quvchilar Mavr ilovasidan kiradi."; b.disabled = false; return; }
      setSession(r.token, r.user);
      // «Eslab qolish» o'chiq bo'lsa — brauzer yopilganda sessiya tugaydi
      if ($('#rm').checked) localStorage.removeItem('jm_no_remember'); else { localStorage.setItem('jm_no_remember', '1'); sessionStorage.setItem('jm_alive', '1'); }
      go('/', true); boot();
    } catch (err) { $('#lerr').textContent = err.message; b.disabled = false; }
  };
}

// ── Bot qulfi (CRM bilan bir xil qoida: ulanmagan — kirolmaydi) ─────────────
// 2026-12-09 (Abdulloh): qulfdan qat'i nazar Face ID ishlaydi — #/myday va #/trip qulf ustida ochiladi
// (server: /api/face-attendance bot qulfidan ochiq), qulf oynasida «Face ID (Keldim)» tugmasi.
let lockTimer;
const FACE_RE = /^\/(myday|trip)(\?|$)/;
const onFaceRoute = () => FACE_RE.test((location.hash || '#/').slice(1));
const faceBtn = () => `<button type="button" class="btn s" data-face>${svg('fingerprint', 18)}Face ID (Keldim)</button>`;
function botDone(s) {
  const t = new Date().toTimeString().slice(0, 5);
  $('#app').innerHTML = `<div class="scr nobar"><div class="lock-hero rise"><div style="width:96px;height:96px;border-radius:48px;background:var(--ok,#15803D);display:grid;place-items:center;color:#fff">${svg('check', 48)}</div><h1 class="h" style="margin:0;font-size:26px">Ulandi!</h1>
    <div style="font-size:14px;color:var(--muted)">${s.username ? 'Telegram: @' + esc(s.username) + ' · ' : ''}Endi barcha xabarlar botga keladi</div></div>
    ${card(`<div style="font-size:13px;color:var(--muted)">CRM'ga kirdingiz</div><b>${esc(store.user?.name || '')} · ${esc(CAB_NAMES[store.cab] || '')}</b>
      <div style="font-size:13px;line-height:1.8"><span style="font-family:monospace">${t}</span> Start bosildi<br><span style="font-family:monospace">${t}</span> Hisobga ulandi — shaxsiy havola orqali, raqamsiz<br><span style="font-family:monospace">${t}</span> Ilova ochildi · ${esc(CAB_NAMES[store.cab] || '')} kabineti</div>`, '', 'gap:6px')}
    ${btn('Ishni boshlash', 'right', 'p', 'data-go')}</div>`;
  $('#app').querySelector('[data-go]').onclick = () => boot();
}
const stepRow = (n, t, sub) => `<div class="row" style="gap:12px"><div class="tile" style="width:32px;height:32px;border-radius:16px;background:rgba(39,81,159,.12);color:#27519F;font-weight:800">${n}</div><div class="m"><div class="tt">${esc(t)}</div>${sub ? `<div class="ss">${esc(sub)}</div>` : ''}</div></div>`;
const whoCard = (wide = false) => card(`<div style="font-size:13px;color:var(--muted)">${wide ? "Login va parol to'g'ri" : "CRM'ga kirdingiz"}</div><b>${esc(store.user?.name || '')} · ${esc(CAB_NAMES[store.cab] || '')}</b>`, '', 'gap:4px');
const whyNote = `<div style="text-align:center;font-size:12.5px;color:var(--muted);line-height:1.5"><b>Vazifa, eslatma, jarima va maosh xabarlari shu botga keladi.</b><br>Botsiz CRM va ilova ochilmaydi.</div>`;
async function botLock(info) {
  clearInterval(lockTimer);
  store.locked = true; store.lockInfo = info;
  const chatsMode = info?.error === 'BOT_CHATS_REQUIRED';
  const app = $('#app');
  if (chatsMode) {
    const missing = info.missing || [];
    const miss = new Set(missing.map(c => c.key || c.title));
    // Eski server faqat missing qaytarsa — shu bilan ishlaymiz
    const list = (info.required && info.required.length) ? info.required : missing;
    const role = CAB_NAMES[store.cab] || 'Sizning rolingiz';
    app.innerHTML = `<div class="scr nobar"><div class="lock-hero rise"><img src="${IMG('shield')}" alt="">
      <span class="pill" style="background:rgba(21,128,61,.12);color:var(--ok,#15803D)">Bot ulandi ✓ · oxirgi qadam</span>
      <h1 class="h" style="margin:0;font-size:24px">Jamoa kanallariga a'zo bo'ling</h1>
      <div style="font-size:14px;color:var(--muted);line-height:1.5">${esc(role)} uchun shart. A'zo bo'lmaguncha CRM ochilmaydi.</div></div>
      ${card(list.map(c => { const need = miss.has(c.key || c.title); const typ = c.kind ? `${c.kind}${c.audience ? ' · ' + c.audience : ''}` : (need ? "Telegram'da ochish" : '');
        return `<${need ? 'a' : 'div'} class="row" ${need ? `href="${esc(c.invite)}" target="_blank" rel="noopener"` : ''}><div class="tile" style="width:40px;height:40px;background:rgba(39,81,159,.12);color:#27519F">${svg(c.kind === 'guruh' ? 'users' : 'send', 20)}</div><div class="m"><div class="tt">${esc(c.title)}</div>${typ ? `<div class="ss">${esc(typ)}</div>` : ''}</div>${need ? `<span class="pill" style="background:#27519F;color:#fff">Qo'shilish</span>` : `<span class="pill" style="background:rgba(21,128,61,.12);color:var(--ok,#15803D)">${svg('check', 13)} a'zo</span>`}</${need ? 'a' : 'div'}>`; }).join('') || '<div class="empty">Tekshirilmoqda…</div>', 'tight')}
      ${btn("A'zo bo'ldim — tekshirish", 'check', 'p', 'data-chk')}
      ${faceBtn()}
      <div style="text-align:center;font-size:12.5px;color:var(--muted)">Har 5 soniyada o'zi tekshiriladi · kanaldan chiqilsa CRM yana qulflanadi</div>
      <div id="lh" style="text-align:center;font-size:13px;color:var(--muted)"></div>
      <button type="button" style="font-size:13px;color:var(--muted);text-align:center" data-out>Boshqa hisob bilan kirish</button></div>`;
  } else {
    const blocked = !!info?.blocked;
    const wide = window.matchMedia('(min-width:700px)').matches; // QR faqat keng ekranda (kompyuterdan skaner qilinadi)
    app.innerHTML = `<div class="scr nobar"><div id="lk" style="display:flex;flex-direction:column;gap:14px">
      <div class="lock-hero rise"><img src="${IMG('lock')}" alt=""><h1 class="h" style="margin:0;font-size:24px">${blocked ? "Bot to'xtatilgan" : wide ? "CRM'ni ochish uchun botga ulaning" : 'Botga ulaning'}</h1>
      <div style="font-size:14px;color:var(--muted);line-height:1.5">${blocked ? "Siz @mavriy_bot'ni bloklagansiz yoki o'chirgansiz.<br>CRM qulflandi — botni oching va Start bosing." : wide ? "Har bir xodim @mavriy_bot'ga ulanishi shart — rahbariyat ham. Raqam kerak emas: QR yoki tugma → Start → sahifa o'zi ochiladi" : "Ishni boshlash uchun @mavriy_bot'da <b>o'z akkauntingizdan</b> Start bosing"}</div></div>
      ${blocked ? card(`<div class="row"><div class="tile" style="width:40px;height:40px;background:rgba(220,38,38,.1);color:var(--bad)">${svg('send', 20)}</div><div class="m"><div class="tt">Oxirgi xabar yetkazilmadi</div><div class="ss">Bot sizga xabar yubora olmadi — bot bloklangan</div></div></div>
        <div class="row"><div class="tile" style="width:40px;height:40px;background:rgba(234,88,12,.1);color:#C2410C">${svg('clock', 20)}</div><div class="m"><div class="tt">Ochiq vazifalar kutib turibdi</div><div class="ss">Eslatma va vazifalar botga qayta ulangach keladi</div></div></div>`, 'tight')
        : whoCard(wide) + card(stepRow(1, "Telegram'da Start bosing", 'Shaxsiy havola — 15 daqiqa amal qiladi, bir marta ishlaydi') + stepRow(2, 'Ilova o\'zi ochiladi') + stepRow(3, 'Telefon raqam yuborish shart emas'), 'tight')}
      ${wide ? card(`<div class="qr" id="qr"><div class="spin" style="margin:60px auto"></div></div><div style="text-align:center;font-size:12.5px;color:var(--muted)">Telefoningizda QR kodni skanerlang</div>`, '', 'align-items:stretch') : ''}
      <a class="btn p" id="tg" href="#" target="_blank" rel="noopener" style="pointer-events:none;opacity:.5">${svg('send', 18)}${blocked ? 'Botni qayta ochish va Start' : wide ? "Telegram'da ochish" : "Telegram'da Start bosish"}</a>
      <div id="lh" style="text-align:center;font-size:12.5px;color:var(--muted)">${wide && !blocked ? 'Bot javobi kutilmoqda…' : ''}</div>
      <button type="button" style="font-size:13px;color:var(--brand);font-weight:600;text-align:center" data-new>Yangi havola</button>
      ${faceBtn()}
      ${whyNote}</div>
      <button type="button" style="font-size:13px;color:var(--muted);text-align:center;margin-top:10px" data-out>Boshqa hisob bilan kirish</button></div>`;
    let t0 = '';
    const mk = async () => {
      try {
        const r = await api('/api/bot-link/create', { method: 'POST', body: {} });
        t0 = new Date().toTimeString().slice(0, 8);
        const a = $('#tg'); if (!a) return; a.href = r.url; a.style.pointerEvents = ''; a.style.opacity = '';
        if ($('#qr')) $('#qr').innerHTML = r.qr?.path ? `<svg viewBox="-2 -2 ${r.qr.size + 4} ${r.qr.size + 4}" shape-rendering="crispEdges" aria-label="QR kod"><rect x="-2" y="-2" width="${r.qr.size + 4}" height="${r.qr.size + 4}" fill="#fff"/><path d="${r.qr.path}" fill="#16233B"/></svg>` : '';
        $('#lh').textContent = '';
      } catch (e) { if ($('#qr')) $('#qr').innerHTML = ''; if ($('#lh')) $('#lh').textContent = e.message; }
    };
    const bindNew = () => app.querySelectorAll('[data-new]').forEach(b => b.onclick = async () => { await mk(); });
    mk(); bindNew();
    // Telegram ochilgach — «Ulanmoqda…» holati (dizayn: J-BotWait)
    $('#tg').addEventListener('click', () => {
      const url = $('#tg').href; const t1 = new Date().toTimeString().slice(0, 8);
      $('#lk').innerHTML = `<div class="lock-hero rise"><div class="spin"></div><h1 class="h" style="margin:0;font-size:24px">Ulanmoqda…</h1><div style="font-size:14px;color:var(--muted)">Start bosilishini kutyapmiz</div></div>
        ${whoCard()}
        ${card(stepRow(1, "Telegram'da Start bosing", "Telegram ochildi — pastdagi «Start» tugmasini bosing") + stepRow(2, "Ilova o'zi ochiladi", 'Har 3 soniyada tekshiriladi'), 'tight')}
        ${card(`<div style="font-size:12.5px;line-height:1.8"><span style="font-family:monospace">${t0 || t1}</span> Shaxsiy havola yaratildi · 15 daqiqa<br><span style="font-family:monospace">${t1}</span> Telegram ochildi<br><span style="font-family:monospace">${t1}</span> Start kutilmoqda…</div>`)}
        <a class="btn p" href="${esc(url)}" target="_blank" rel="noopener">${svg('send', 18)}Telegram'ni qayta ochish</a>
        <button type="button" style="font-size:13px;color:var(--brand);font-weight:600;text-align:center" data-new>Yangi havola</button>
        <div id="lh" style="text-align:center;font-size:12.5px;color:var(--muted)">Havola eskirsa yoki boshqa Telegram'da ochilsa — «Yangi havola»</div>`;
      app.querySelector('#lk [data-new]').onclick = () => botLock(info);
    });
  }
  const check = async manual => {
    if (onFaceRoute()) return; // Face ID oqimi (kamera) bo'lib turganda qulf oynasi qayta chizilmaydi
    try {
      const s = await api('/api/bot-link/status' + (manual ? '?force=1' : ''));
      if (!s.enabled || (s.linked && s.complete)) { clearInterval(lockTimer); if (!s.enabled) return boot(); return botDone(s); }
      if (s.linked && !chatsMode) return botLock({ error: 'BOT_CHATS_REQUIRED', missing: s.missing, required: s.required });
      if (s.linked && chatsMode && JSON.stringify(s.missing) !== JSON.stringify(info.missing)) return botLock({ error: 'BOT_CHATS_REQUIRED', missing: s.missing, required: s.required });
      if (manual && $('#lh')) $('#lh').textContent = s.linked ? "Hali a'zo bo'lmagansiz: " + (s.missing || []).map(c => c.title).join(', ') : 'Hali ulanmagan. Telegram\'da Start bosing.';
    } catch { /* jim */ }
  };
  app.querySelector('[data-chk]')?.addEventListener('click', () => check(true));
  app.querySelector('[data-out]').onclick = logout;
  app.querySelectorAll('[data-face]').forEach(b => b.onclick = () => go('/myday'));
  // Kanallar: har 5 s (force — a'zolik yangi tekshirilsin); ulanish: har 3 s
  lockTimer = setInterval(() => check(chatsMode), chatsMode ? 5000 : 3000);
}
bus.on('leads-ready', () => { const p = (location.hash || '#/').slice(1).split('?')[0] || '/'; if (/^\/($|leads|lead\/|rating|me$|plan|tashrif|manager|marketing|analytics)/.test(p) && !document.querySelector('input:focus,textarea:focus,.sheet,[role="dialog"]')) render(); });
bus.on('botlock', d => { store.locked = true; store.lockInfo = d; if (!onFaceRoute()) botLock(d); });

export async function logout() {
  try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* */ }
  clearSession(); store.user = store.state = null; store.extra = {}; go('/login', true); loginScreen();
}

// ── Sahifani chizish ────────────────────────────────────────────────────────
let renderSeq = 0;
window.MavrRerender = () => render();
async function render() {
  const path = (location.hash || '#/').slice(1) || '/';
  if (!token()) { loginScreen(); return; }
  // Bot qulfi ostida faqat Face ID ekranlari (ular /api/state'siz ishlaydi)
  if (!store.user || (!store.state && !(store.locked && FACE_RE.test(path)))) return boot();
  const m = match(path.split('?')[0]);
  if (!m) { go('/', true); return; }
  const seq = ++renderSeq;
  const app = $('#app');
  const q = Object.fromEntries(new URLSearchParams(path.split('?')[1] || ''));
  try {
    // Bitta lid sahifasi lidlar to'liq kelishini kutadi (ro'yxatlar esa darhol chiqib, keyin yangilanadi)
    if (/^\/lead\//.test(path)) await leadsReady();
    const res = await m.r.handler({ ...m.p, q, path });
    if (seq !== renderSeq) return;
    if (typeof res === 'string') { go(res, true); return; }
    const nobar = res.nobar ?? m.r.opts.nobar;
    document.body.classList.toggle('bgw', wideBg(path.split('?')[0]));
    app.innerHTML = `<div class="scr ${nobar ? 'nobar' : ''}">${res.html}</div>${nobar ? '' : tabbar(path.split('?')[0])}${res.fab || ''}`;
    // Scroll: o'sha sahifa qayta chizilsa (bosqich/izoh saqlangach) — joyida qoladi; ichki sahifadan orqaga
    // qaytilsa (lid kartasi → ro'yxat) — avvalgi joyiga qaytadi; yangi sahifa — tepadan.
    let y = 0;
    if (path === navStack[navStack.length - 1]) y = scrollMem[path] || 0;
    else if (path === navStack[navStack.length - 2]) { navStack.pop(); y = scrollMem[path] || 0; }
    else { navStack.push(path); if (navStack.length > 30) navStack.shift(); }
    window.scrollTo(0, 0);
    app.querySelectorAll('[data-back]').forEach(b => b.onclick = () => {
      // Orqaga: tarix bo'lsa ortga; 350 ms ichida sahifa o'zgarmasa (tarix yo'q / o'sha sahifa) — bosh sahifaga (2026-12-14)
      const before = location.hash;
      if (history.length > 1) history.back();
      setTimeout(() => { if (location.hash === before) go('/', true); }, 350);
    });
    res.mount?.(app);
    if (y) window.scrollTo(0, Math.min(y, document.documentElement.scrollHeight));
  } catch (e) {
    if (e.status === 423) return;
    console.error(e);
    app.innerHTML = `<div class="scr"><div class="soon"><img src="${IMG('headset')}" alt="" style="width:100px"><div style="font-size:17px;font-weight:700;color:var(--navy)">Ma'lumot yuklanmadi</div><div>${esc(e.message)}</div><button class="btn p sm" onclick="location.reload()">Qayta urinish</button></div></div>${tabbar(path)}`;
  }
}
const navStack = []; const scrollMem = {};
window.addEventListener('hashchange', () => { const cur = navStack[navStack.length - 1]; if (cur) scrollMem[cur] = window.scrollY; $('#sheet-root').innerHTML = '';
  if (!store.locked || onFaceRoute()) render(); else botLock(store.lockInfo); });
export const rerender = () => render();

async function boot() {
  store.locked = false;
  if (localStorage.getItem('jm_no_remember') && !sessionStorage.getItem('jm_alive')) { clearSession(); localStorage.removeItem('jm_no_remember'); }
  if (!token()) { if (!location.hash.startsWith('#/login')) go('/login', true); loginScreen(); return; }
  $('#app').innerHTML = '<div class="splash"><div class="spin"></div></div>';
  try {
    // Mijoz versiyasi, profil va bot holati bir-biriga bog'liq emas — bir vaqtda so'raladi
    // (sekin internetda 3 ta ketma-ket kutish o'rniga 1 ta). Tartib va qaror avvalgidek:
    // profil xatosi (401/403/tarmoq) birinchi, keyin bot qulfi, keyin holat.
    const versionP = loadClientVersion();
    const botP = api('/api/bot-link/status').then(s => ({ s }), () => null);
    await loadMe();
    await versionP;
    // Bot holati CRM bilan bir xil: avval tekshiriladi
    const bot = await botP;
    if (bot) { const s = bot.s; if (s.enabled && !(s.linked && s.complete)) { const info = s.linked ? { error: 'BOT_CHATS_REQUIRED', missing: s.missing, required: s.required } : { error: 'BOT_LINK_REQUIRED', blocked: s.blocked };
      // To'g'ridan-to'g'ri Face ID ekraniga kirilgan bo'lsa — qulf ustida Face ID
      if (onFaceRoute()) { store.locked = true; store.lockInfo = info; return render(); }
      return botLock(s.linked ? { error: 'BOT_CHATS_REQUIRED', missing: s.missing, required: s.required } : { error: 'BOT_LINK_REQUIRED', blocked: s.blocked }); } }
    await loadState(true);
    // replaceState — hashchange chiqmaydi: sahifa bir marta chiziladi (avval go() + render() ikki marta
    // chizib, bosh sahifa so'rovlari ikki marta ketardi)
    if (location.hash.startsWith('#/login') || !location.hash) history.replaceState(history.state, '', '#/');
    document.title = `Mavr Jamoa · ${CAB_NAMES[store.cab] || ''}`;
    render(); impersonationBar();
  } catch (e) {
    if (e.status === 423) return;
    if (e.status === 401) { loginScreen(); return; }
    if (e.status === 403) { $('#app').innerHTML = `<div class="scr nobar"><div class="soon"><img src="${IMG('lock')}" alt="" style="width:100px"><div style="font-size:17px;font-weight:700;color:var(--navy)">Ruxsat yo'q</div><div>${esc(e.message)}</div><button class="btn s sm" id="lo">Chiqish</button></div></div>`; $('#lo').onclick = logout; return; }
    $('#app').innerHTML = `<div class="scr nobar"><div class="soon"><img src="${IMG('headset')}" alt="" style="width:100px"><div style="font-size:17px;font-weight:700;color:var(--navy)">Server bilan aloqa yo'q</div><div>${esc(e.message)}</div><button class="btn p sm" onclick="location.reload()">Qayta urinish</button></div></div>`;
  }
}

route('/login', () => '/');
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/jamoa-sw.js', { scope: '/jamoa' }).catch(() => {});
boot();
export { toast };

// Sana maydonlari brauzer tilidan qat'i nazar «01.12.2026» ko'rinishida (uz) chiqadi:
// native input[type=date] saqlanadi (qiymat ISO, tanlagich ishlaydi), ustiga matn qatlami qo'yiladi.
function uzDates(root) {
  root.querySelectorAll('input[type=date]:not([data-uzd])').forEach(inp => { if (getComputedStyle(inp).opacity === '0') { inp.dataset.uzd = 'skip'; return; }
    inp.dataset.uzd = '1';
    const cs = getComputedStyle(inp); const pl = parseFloat(cs.paddingLeft) + parseFloat(cs.borderLeftWidth), font = cs.font, col = cs.color;
    const w = document.createElement('span'); w.className = 'uzd';
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    const v = document.createElement('span'); v.className = 'uzd-v'; v.setAttribute('aria-hidden', 'true'); w.appendChild(v);
    v.style.left = pl + 'px'; v.style.font = font; v.style.color = col;
    const paint = () => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(inp.value); v.textContent = m ? `${m[3]}.${m[2]}.${m[1]}` : 'kk.oo.yyyy'; v.style.opacity = m ? '1' : '.45'; };
    paint(); inp.addEventListener('input', paint); inp.addEventListener('change', paint);
  });
}
new MutationObserver(() => uzDates(document.body)).observe(document.body, { childList: true, subtree: true });
uzDates(document.body);

// 2026-12-15 (Abdulloh): tepada doim turadigan ixcham «yangilash» tugmasi — ilovani yopib, tarixni tozalab qayta kirish o'rniga
// bitta bosishda: SW keshlari tozalanadi, eng yangi versiya va ma'lumotlar qayta yuklanadi (joriy sahifa saqlanadi).
(function mountRefresh() {
  if (document.getElementById('mvRefresh')) return;
  const b = document.createElement('button');
  b.id = 'mvRefresh'; b.type = 'button'; b.setAttribute('aria-label', 'Ilovani yangilash');
  b.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg>';
  b.style.cssText = 'position:fixed;top:calc(env(safe-area-inset-top,0px) + 6px);left:50%;transform:translateX(-50%);z-index:9998;width:34px;height:34px;border-radius:17px;border:1px solid rgba(255,255,255,.85);background:rgba(255,255,255,.72);-webkit-backdrop-filter:blur(18px) saturate(170%);backdrop-filter:blur(18px) saturate(170%);box-shadow:0 4px 14px rgba(22,35,59,.16),inset 0 1px 0 rgba(255,255,255,.6);color:#27519F;display:flex;align-items:center;justify-content:center;padding:0;cursor:pointer';
  b.onclick = async () => {
    b.disabled = true; b.firstChild.style.animation = 'mvSpin .8s linear infinite';
    try {
      if (window.caches) for (const k of await caches.keys()) await caches.delete(k);
      const regs = navigator.serviceWorker ? await navigator.serviceWorker.getRegistrations() : [];
      await Promise.all(regs.map(r => r.update().catch(() => {})));
      await fetch('/jamoa.html', { cache: 'no-store' }).catch(() => {});
    } catch { /* baribir qayta yuklaymiz */ }
    const u = new URL(location.href); u.searchParams.set('r', Date.now().toString(36));
    location.replace(u.toString());
  };
  const st = document.createElement('style'); st.textContent = '@keyframes mvSpin{to{transform:rotate(360deg)}}';
  document.head.appendChild(st); document.body.appendChild(b);
})();

// 2026-12-17 (Abdulloh): «AM/PM larda adashaman — 24 soatlik bo'lsin». Brauzer type="time" ni tizim tiliga qarab
// 12 soatlik ko'rsatadi, buni majburlab bo'lmaydi — shuning uchun barcha vaqt maydonlari 24 soatlik matn maydoniga
// aylantiriladi (qiymat formati o'sha-o'sha «HH:MM»). Ro'yxati bor maydonlarda (datalist) tayyor vaqtlar tanlanadi.
(function force24h() {
    const fmt = v => { const d = String(v || '').replace(/\D/g, '').slice(0, 4); if (d.length <= 2) return d; return `${d.slice(0, 2)}:${d.slice(2)}`; };
    const fix = el => {
        if (!(el instanceof HTMLInputElement) || el.type !== 'time' || el.dataset.h24) return;
        el.dataset.h24 = '1'; const v = el.value;
        el.type = 'text'; el.inputMode = 'numeric'; el.autocomplete = 'off'; el.maxLength = 5;
        if (!el.placeholder) el.placeholder = 'SS:DD (masalan 14:00)';
        el.pattern = '([01]\\d|2[0-3]):[0-5]\\d'; el.value = v;
        el.addEventListener('input', () => { const p = el.selectionStart; const before = el.value; el.value = fmt(el.value); if (before.length !== el.value.length) try { el.setSelectionRange(p + 1, p + 1); } catch { /* jim */ } });
        el.addEventListener('blur', () => { const m = /^(\d{1,2}):?(\d{2})?$/.exec(el.value.replace(/\s/g, '')); if (m) { const h = Math.min(23, Number(m[1])); const mi = Math.min(59, Number(m[2] || 0)); el.value = `${String(h).padStart(2, '0')}:${String(mi).padStart(2, '0')}`; el.dispatchEvent(new Event('change', { bubbles: true })); } });
    };
    const scan = root => root.querySelectorAll?.('input[type="time"]').forEach(fix);
    const start = () => { scan(document); new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches?.('input[type="time"]')) fix(n); scan(n); } }))).observe(document.body, { childList: true, subtree: true }); };
    if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
