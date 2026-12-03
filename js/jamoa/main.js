// Mavr Jamoa — ilova qobig'i: kirish, bot qulfi, pastki menyu, sahifalar
import { $, esc, api, token, setSession, clearSession, store, loadMe, loadState, loadClientVersion, route, go, match, bus, toast, CAB_NAMES } from './core.js';
import { svg, logo, IMG, btn, card, field } from './ui.js';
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

// Har kabinet pastki menyusi (kanvasdagi TABS bilan bir xil)
export const TABS = {
  admin:  [['Asosiy', 'home', '/'], ['Sotuv', 'chat', '/leads'], ["O'quvchilar", 'grad', '/students'], ['Moliya', 'coin', '/finance'], ["Ko'proq", 'grid', '/menu']],
  rop:    [['Lidlar', 'chat', '/leads'], ['Reyting', 'trophy', '/rating'], ['Reja', 'target', '/plan'], ["O'quvchilar", 'grad', '/students'], ["Ko'proq", 'grid', '/menu']],
  sales:  [['Lidlar', 'chat', '/leads'], ['Reyting', 'trophy', '/rating'], ['Reja', 'target', '/plan'], ["O'quvchilar", 'grad', '/students'], ["Ko'proq", 'grid', '/menu']],
  teacher:[['Bugun', 'sun', '/'], ['Davomat', 'check', '/attendance'], ['Guruhlar', 'users', '/groups'], ['Jadval', 'cal', '/timetable'], ["Ko'proq", 'grid', '/menu']],
  asst:   [['Bugun', 'sun', '/'], ["Mashg'ulot", 'cal', '/bookings'], ["Bo'sh vaqt", 'clock', '/slots'], ["O'quvchilar", 'grad', '/students'], ["Ko'proq", 'grid', '/menu']],
  hr:     [['Asosiy', 'home', '/'], ['Xodimlar', 'users', '/hr'], ['Davomat', 'clock', '/hr/attendance'], ['Vakansiya', 'brief', '/hr/vacancy'], ["Ko'proq", 'grid', '/menu']],
  target: [['Asosiy', 'home', '/'], ['Target', 'target', '/marketing'], ['Lidlar', 'chat', '/leads'], ['SMS', 'sms', '/sms'], ["Ko'proq", 'grid', '/menu']],
  rec:    [['Bugun', 'home', '/'], ['Tashrif', 'plus', '/walkin'], ['Kassa', 'wallet', '/cash'], ['Yordamchi', 'users', '/rec/asst'], ["Ko'proq", 'grid', '/menu']],
};

function tabbar(path) {
  const tabs = TABS[store.cab] || TABS.teacher;
  // Eng uzun mos keluvchi yo'l faol bo'ladi
  let best = -1, bestLen = -1;
  tabs.forEach(([, , h], i) => { if ((path === h || (h !== '/' && path.startsWith(h + '/')) || (h !== '/' && path === h)) && h.length > bestLen) { best = i; bestLen = h.length; } });
  if (best < 0 && path === '/') { best = tabs.findIndex(t => t[2] === '/'); if (best < 0) best = 0; }
  if (best < 0 && /^\/lead\//.test(path)) best = tabs.findIndex(t => t[2] === '/leads');
  if (best < 0 && path !== '/') best = tabs.findIndex(t => t[2] === '/menu');
  return `<nav class="tb g" aria-label="Asosiy menyu">${tabs.map(([l, ic, h], i) => `<a href="#${h}" class="${i === best ? 'on' : ''}" aria-label="${esc(l)}" ${i === best ? 'aria-current="page"' : ''}>${svg(ic, 21)}<span>${esc(l)}</span></a>`).join('')}</nav>`;
}

// ── Kirish ──────────────────────────────────────────────────────────────────
function loginScreen() {
  $('#app').innerHTML = `<div class="scr nobar">
    <div style="display:flex;flex-direction:column;align-items:center;gap:10px;margin-top:60px" class="rise">${logo(150)}<div style="font-size:14px;color:var(--muted);font-weight:500">Jamoa ilovasi · xodimlar uchun</div></div>
    <form class="card g rise" style="padding:20px;border-radius:28px;gap:12px" id="lf" autocomplete="on">
      <h1 class="h" style="margin:0;font-size:24px">Xush kelibsiz</h1>
      <p style="margin:0;font-size:14px;color:var(--muted);line-height:1.45">CRM'dagi login va parolingiz bilan kiring. Ilova rolingizni o'zi aniqlaydi.</p>
      ${field('Login yoki telefon', 'name="email" autocomplete="username" required autocapitalize="none" inputmode="email"')}
      <div class="fld"><label>Parol</label><input class="inp" type="password" name="password" autocomplete="current-password" required></div>
      <div id="lerr" style="color:var(--bad);font-size:13px;font-weight:600;min-height:0"></div>
      <button class="btn p" type="submit">Kirish</button>
    </form>
    <button type="button" id="fg" style="text-align:center;font-size:13px;color:var(--brand);font-weight:600">Parolni unutdim</button></div>`;
  $('#fg').onclick = forgot;
  $('#lf').onsubmit = async e => {
    e.preventDefault(); const f = new FormData(e.target); const b = e.target.querySelector('button'); b.disabled = true; $('#lerr').textContent = '';
    try {
      const r = await api('/api/auth/login', { method: 'POST', body: { email: String(f.get('email')).trim(), password: f.get('password') } });
      if (r.user?.role === 'student') { $('#lerr').textContent = "Bu xodimlar ilovasi. O'quvchilar Mavr ilovasidan kiradi."; b.disabled = false; return; }
      setSession(r.token, r.user); go('/', true); boot();
    } catch (err) { $('#lerr').textContent = err.message; b.disabled = false; }
  };
}

// ── Bot qulfi (CRM bilan bir xil qoida: ulanmagan — kirolmaydi) ─────────────
let lockTimer;
function botDone(s) {
  const t = new Date().toTimeString().slice(0, 5);
  $('#app').innerHTML = `<div class="scr nobar"><div class="lock-hero rise"><div style="width:96px;height:96px;border-radius:48px;background:var(--ok,#15803D);display:grid;place-items:center;color:#fff">${svg('check', 48)}</div><h1 class="h" style="margin:0;font-size:26px">Ulandi!</h1>
    <div style="font-size:14px;color:var(--muted)">${s.username ? 'Telegram: @' + esc(s.username) + ' · ' : ''}Endi barcha xabarlar botga keladi</div></div>
    ${card(`<div style="font-size:13px;color:var(--muted)">CRM'ga kirdingiz</div><b>${esc(store.user?.name || '')} · ${esc(CAB_NAMES[store.cab] || '')}</b>
      <div style="font-size:13px;line-height:1.8"><span style="font-family:monospace">${t}</span> Start bosildi<br><span style="font-family:monospace">${t}</span> Hisobga ulandi — shaxsiy havola orqali, raqamsiz<br><span style="font-family:monospace">${t}</span> Ilova ochildi · ${esc(CAB_NAMES[store.cab] || '')} kabineti</div>`, '', 'gap:6px')}
    ${btn('Ishni boshlash', 'right', 'p', 'data-go')}</div>`;
  $('#app').querySelector('[data-go]').onclick = () => boot();
}
async function botLock(info) {
  clearInterval(lockTimer);
  const chatsMode = info?.error === 'BOT_CHATS_REQUIRED';
  const app = $('#app');
  if (chatsMode) {
    const missing = info.missing || [];
    app.innerHTML = `<div class="scr nobar"><div class="lock-hero rise"><img src="${IMG('shield')}" alt=""><h1 class="h" style="margin:0;font-size:24px">Oxirgi qadam</h1>
      <div style="font-size:14px;color:var(--muted);line-height:1.5">Quyidagi kanal va guruhlarga a'zo bo'ling — ilova shundan keyin ochiladi.</div></div>
      ${card(missing.map(c => `<a class="row" href="${esc(c.invite)}" target="_blank" rel="noopener"><div class="tile" style="width:40px;height:40px;background:rgba(39,81,159,.12);color:#27519F">${svg('send', 20)}</div><div class="m"><div class="tt">${esc(c.title)}</div><div class="ss">Telegram'da ochish</div></div><span class="pill" style="background:#27519F;color:#fff">Qo'shilish</span></a>`).join('') || '<div class="empty">Tekshirilmoqda…</div>', 'tight')}
      ${btn("Qo'shildim — tekshirish", 'check', 'p', 'data-chk')}
      <div id="lh" style="text-align:center;font-size:13px;color:var(--muted)"></div>
      <button type="button" style="font-size:13px;color:var(--muted);text-align:center" data-out>Boshqa hisob bilan kirish</button></div>`;
  } else {
    app.innerHTML = `<div class="scr nobar"><div class="lock-hero rise"><img src="${IMG('lock')}" alt=""><h1 class="h" style="margin:0;font-size:24px">${info?.blocked ? 'Bot bloklangan' : '@mavriy_bot\'ga ulaning'}</h1>
      <div style="font-size:14px;color:var(--muted);line-height:1.5">${info?.blocked ? "Siz @mavriy_bot'ni bloklagansiz yoki o'chirgansiz. CRM qulflandi — botni oching va Start bosing." : esc(info?.message || "Ilovadan foydalanish uchun Telegram'da @mavriy_bot'ga ulaning: tugmani bosing yoki QR kodni skanerlang va Start bosing.")}</div></div>
      ${info?.blocked ? card(`<div style="font-size:13.5px;line-height:1.5"><b>Vazifa, eslatma, jarima va maosh xabarlari shu botga keladi.</b><br><span style="color:var(--muted)">Botsiz CRM va ilova ochilmaydi.</span></div>`) : ''}
      ${card(`<div class="qr" id="qr"><div class="spin" style="margin:60px auto"></div></div><a class="btn p" id="tg" href="#" target="_blank" rel="noopener" style="pointer-events:none;opacity:.5">${svg('send', 18)}Telegram'da ochish</a>
      <div id="lh" style="text-align:center;font-size:12.5px;color:var(--muted)">Havola 15 daqiqa amal qiladi va faqat bir marta ishlaydi. Telefon raqam kerak emas.</div>`, '', 'align-items:stretch')}
      ${btn("Start bosdim — tekshirish", 'check', 's', 'data-chk')}
      <button type="button" style="font-size:13px;color:var(--muted);text-align:center" data-new>Yangi havola</button>
      <button type="button" style="font-size:13px;color:var(--muted);text-align:center" data-out>Boshqa hisob bilan kirish</button></div>`;
    const mk = async () => {
      try {
        const r = await api('/api/bot-link/create', { method: 'POST', body: {} });
        const a = $('#tg'); a.href = r.url; a.style.pointerEvents = ''; a.style.opacity = '';
        $('#qr').innerHTML = r.qr?.path ? `<svg viewBox="-2 -2 ${r.qr.size + 4} ${r.qr.size + 4}" shape-rendering="crispEdges" aria-label="QR kod"><rect x="-2" y="-2" width="${r.qr.size + 4}" height="${r.qr.size + 4}" fill="#fff"/><path d="${r.qr.path}" fill="#16233B"/></svg>` : '';
      } catch (e) { $('#qr').innerHTML = ''; $('#lh').textContent = e.message; }
    };
    mk(); app.querySelector('[data-new]').onclick = mk;
    const t0 = new Date().toTimeString().slice(0, 8);
    $('#tg').addEventListener('click', () => {
      const t1 = new Date().toTimeString().slice(0, 8);
      $('#lh').innerHTML = `<div class="card g" style="gap:8px;text-align:left"><b style="color:var(--navy)">Ulanmoqda… Start bosilishini kutyapmiz</b>
        <div style="font-size:13px">CRM'ga kirdingiz: ${esc(store.user?.name || '')} · ${esc(CAB_NAMES[store.cab] || '')}</div>
        <div style="font-size:12.5px;line-height:1.7"><span style="font-family:monospace">${t0}</span> Shaxsiy havola yaratildi · 15 daqiqa<br><span style="font-family:monospace">${t1}</span> Telegram ochildi<br><span style="font-family:monospace">${t1}</span> Start kutilmoqda…</div>
        <div style="font-size:12px">Telegram ochildi — pastdagi «Start» tugmasini bosing. Ilova o'zi ochiladi (har 3 soniyada tekshiriladi).</div></div>`;
    });
  }
  const check = async manual => {
    try {
      const s = await api('/api/bot-link/status' + (manual ? '?force=1' : ''));
      if (!s.enabled || (s.linked && s.complete)) { clearInterval(lockTimer); if (!s.enabled) return boot(); return botDone(s); }
      if (s.linked && !chatsMode) return botLock({ error: 'BOT_CHATS_REQUIRED', missing: s.missing });
      if (manual) $('#lh').textContent = s.linked ? "Hali a'zo bo'lmagansiz: " + (s.missing || []).map(c => c.title).join(', ') : 'Hali ulanmagan. Telegram\'da Start bosing.';
    } catch { /* jim */ }
  };
  app.querySelector('[data-chk]').onclick = () => check(true);
  app.querySelector('[data-out]').onclick = logout;
  lockTimer = setInterval(() => check(false), 4000);
}
bus.on('botlock', d => { store.locked = true; botLock(d); });

export async function logout() {
  try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch { /* */ }
  clearSession(); store.user = store.state = null; store.extra = {}; go('/login', true); loginScreen();
}

// ── Sahifani chizish ────────────────────────────────────────────────────────
let renderSeq = 0;
async function render() {
  const path = (location.hash || '#/').slice(1) || '/';
  if (!token()) { loginScreen(); return; }
  if (!store.user || !store.state) return boot();
  const m = match(path.split('?')[0]);
  if (!m) { go('/', true); return; }
  const seq = ++renderSeq;
  const app = $('#app');
  const q = Object.fromEntries(new URLSearchParams(path.split('?')[1] || ''));
  try {
    const res = await m.r.handler({ ...m.p, q, path });
    if (seq !== renderSeq) return;
    if (typeof res === 'string') { go(res, true); return; }
    const nobar = res.nobar ?? m.r.opts.nobar;
    app.innerHTML = `<div class="scr ${nobar ? 'nobar' : ''}">${res.html}</div>${nobar ? '' : tabbar(path.split('?')[0])}${res.fab || ''}`;
    window.scrollTo(0, 0);
    app.querySelectorAll('[data-back]').forEach(b => b.onclick = () => { if (history.length > 1) history.back(); else go('/', true); });
    res.mount?.(app);
  } catch (e) {
    if (e.status === 423) return;
    console.error(e);
    app.innerHTML = `<div class="scr"><div class="soon"><img src="${IMG('headset')}" alt="" style="width:100px"><div style="font-size:17px;font-weight:700;color:var(--navy)">Ma'lumot yuklanmadi</div><div>${esc(e.message)}</div><button class="btn p sm" onclick="location.reload()">Qayta urinish</button></div></div>${tabbar(path)}`;
  }
}
window.addEventListener('hashchange', () => { $('#sheet-root').innerHTML = ''; if (!store.locked) render(); });
export const rerender = () => render();

async function boot() {
  store.locked = false;
  if (!token()) { if (!location.hash.startsWith('#/login')) go('/login', true); loginScreen(); return; }
  $('#app').innerHTML = '<div class="splash"><div class="spin"></div></div>';
  try {
    await loadClientVersion();
    await loadMe();
    // Bot holati CRM bilan bir xil: avval tekshiriladi
    try { const s = await api('/api/bot-link/status'); if (s.enabled && !(s.linked && s.complete)) return botLock(s.linked ? { error: 'BOT_CHATS_REQUIRED', missing: s.missing } : { error: 'BOT_LINK_REQUIRED', blocked: s.blocked }); } catch { /* */ }
    await loadState(true);
    if (location.hash.startsWith('#/login') || !location.hash) go('/', true);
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
