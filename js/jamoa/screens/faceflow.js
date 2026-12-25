// Ilova ichidagi Face ID davomat (/davomat sahifasi bilan bir xil oqim va server):
// J-MyDayMarked, FacePending, FaceCamera, FaceOk, FaceFailFace, FaceFailGeo (+ FaceRegister/FaceCheck)
import { route, api, esc, toast, dateLabel, iso, go } from '../core.js';
import { subhead, card, svg, C, T, btn, pill, IMG, row, tile, chev, iconbtn } from '../ui.js';

const W = 360, H = 480;
const wait = ms => new Promise(r => setTimeout(r, ms));
const KIND = { in: ['Keldim', 'p'], break: ['Tushlikka chiqdim', 's'], out: ['Ketdim', 's'] };
const DONE = { in: 'Kelish belgilandi', break: 'Tushlikka chiqish belgilandi', out: 'Ketish belgilandi' };
const F = (p, body) => api('/api/face-attendance' + p, body === undefined ? {} : { method: 'POST', body, timeout: 90000 });
let root = null; // joriy sahifa elementi

const css = `<style>.fstage{position:relative;width:100%;aspect-ratio:3/4;border-radius:26px;overflow:hidden;background:#0C1424}.fstage video{width:100%;height:100%;object-fit:cover;transform:scaleX(-1)}.fstage svg{position:absolute;inset:0;width:100%;height:100%}
.fstage .cnt{position:absolute;inset:0;display:grid;place-items:center;font-size:84px;font-weight:800;color:#fff;text-shadow:0 4px 20px rgba(0,0,0,.4);pointer-events:none}.fstage .trn{position:absolute;top:46%;font-size:54px;color:#fff}.fstage .trn[data-dir=left]{left:14px}.fstage .trn[data-dir=right]{right:14px}
.fstage.flash{animation:ffl .25s}@keyframes ffl{from{filter:brightness(2.2)}to{filter:none}}.fbig{width:84px;height:84px;border-radius:42px;display:grid;place-items:center;color:#fff;font-size:40px;font-weight:800;margin:6px auto}.ftl{display:flex;gap:12px}.ftl .d{display:flex;flex-direction:column;align-items:center}.ftl .d i{width:12px;height:12px;border-radius:6px;margin-top:4px}.ftl .d b{flex:1;width:2px;background:rgba(39,81,159,.2)}</style>`;
const clock = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(11, 16);
const center = (big, color, title, text, buttons) => `${css}<div class="card g" style="align-items:center;text-align:center;gap:10px;padding:26px 18px"><div class="fbig" style="background:${color}">${big}</div><h2 style="margin:0;font-size:21px">${esc(title)}</h2>${text}</div>${buttons}`;
const set = html => { if (root) root.querySelector('[data-face]').innerHTML = html; };

async function home() {
  set(`<div class="skel" style="height:260px"></div>`);
  let me; try { me = await F('/me'); } catch (e) { return set(center('!', C.bad, 'Ochib bo\'lmadi', `<div style="color:${C.muted}">${esc(e.message)}</div>`, btn('Qayta urinish', '', 's', 'data-re'))) || wire({ re: home }); }
  if (me.linked === false) return set(center('i', C.muted, 'Akkaunt HR xodimiga biriktirilmagan', `<div style="color:${C.muted}">${esc(me.message || 'Rahbariyat bilan bogʻlaning')}</div>`, ''));
  if (me.face === 'none' || me.face === 'rejected') {
    set(`${css}<div class="lock-hero"><img src="${IMG('facescan')}" alt=""><h1 class="h" style="margin:0;font-size:21px">${me.face === 'rejected' ? 'Yuz namunasi qayta kerak' : "Avval yuzingizni ro'yxatdan o'tkazing"}</h1></div>
      ${me.face === 'rejected' ? `<div style="text-align:center">${pill('Oldingi rasm rad etilgan', C.bad, T.bad)}</div>` : ''}
      ${card(`<ol style="margin:0;padding-left:20px;line-height:1.6;font-size:14px"><li>Yorug' joyda turing, ko'zoynak va kepkani yeching.</li><li>Kameraga to'g'ri qarang — 2 ta rasm olinadi.</li><li>Rahbariyat tasdiqlagach, har kuni "Keldim / Ketdim" shu yerda belgilanadi.</li></ol>`)}
      ${btn("Yuzimni ro'yxatdan o'tkazish", 'fingerprint', 'p', 'data-en')}`); return wire({ en: enroll });
  }
  if (me.face === 'pending') { set(center('⏳', C.warn, 'Yuz namunangiz tekshirilmoqda', `<div style="color:${C.muted};font-size:14px;line-height:1.5">Rahbariyat tasdiqlagach shu sahifada «Keldim» tugmasi chiqadi.</div>${pill('Tasdiq kutmoqda', C.warn, T.warn)}`, btn('Yangilash', '', 's', 'data-re'))); return wire({ re: home }); }
  if (me.selfReport && me.yesterdayOpen) return selfTime('out', me, { yesterday: me.yesterdayOpen });
  const kOf = m => m.status || m.kind;
  const tl = (me.today || []).map((m, i, a) => `<div class="ftl"><div class="d"><i style="background:${kOf(m) === 'out' ? C.muted : kOf(m) === 'break' ? C.warn : C.ok}"></i>${i < a.length - 1 || me.next?.length ? '<b></b>' : ''}</div><div style="padding-bottom:12px;flex:1"><div style="display:flex;justify-content:space-between"><b>${esc(m.label || KIND[kOf(m)]?.[0] || '')}</b><b style="font-family:'Space Grotesk'">${esc(m.time)}</b></div><div style="font-size:12.5px;color:${C.muted}">${m.source === 'manual' ? "Qo'lda belgi" : m.selfReported ? `qo'lda kiritilgan · Face ID ${esc(m.verifiedTime)}` : `Face ID · bino ichida${m.distance != null ? ` (${esc(m.distance)} m)` : ''}`}</div></div></div>`).join('');
  const can = k => (me.next || []).includes(k);
  const lastK = kOf((me.today || []).slice(-1)[0] || {});
  const kb = (k, primary) => `<button type="button" data-k="${k}" ${can(k) ? '' : 'disabled'} style="height:${primary ? 64 : 46}px;border-radius:${primary ? 20 : 14}px;border:0;font-size:${primary ? 19 : 14}px;font-weight:700;${primary ? `background:${can(k) ? 'linear-gradient(135deg,#22C55E,#15803D)' : 'rgba(255,255,255,.15)'};color:#fff` : `background:rgba(255,255,255,${can(k) ? '.16' : '.08'});color:rgba(255,255,255,${can(k) ? '1' : '.5'})`};display:flex;align-items:center;justify-content:center;gap:8px">${primary ? svg('check', 22, 3) : ''}${k === 'in' && lastK === 'break' ? 'Keldim (tushlikdan)' : KIND[k][0]}</button>`;
  const sch = me.schedule ? (typeof me.schedule === 'string' ? me.schedule : `${me.schedule.from || me.schedule.start || ''}–${me.schedule.to || me.schedule.end || ''}`) : '';
  set(`${css}<div style="display:flex;align-items:center;justify-content:space-between;gap:8px">${pill('Yuz namunasi tasdiqlangan', C.ok, T.ok)}<span style="font-size:12.5px;color:${C.muted}">Hozir (Toshkent) <b data-clk style="color:${C.navy}">${clock()}</b></span></div>
    <div class="hero gd rise" style="gap:12px"><span class="lbl">Bugun · ${new Date().getDate()}-${['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][new Date().getMonth()]}</span>
      <div style="font-size:14px;opacity:.9">${tl ? '' : "Bugun hali belgi yo'q."}${sch ? ` Grafik: ${esc(sch)}` : ''}</div>
      ${tl ? `<div style="background:rgba(255,255,255,.08);border-radius:14px;padding:10px 12px;color:#fff">${tl}</div>` : ''}
      ${kb('in', true)}<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${kb('break')}${kb('out')}</div></div>
    <div style="text-align:center;font-size:12.5px;color:${C.muted}">Har belgi: yuz + Mavr binosi lokatsiyasi · kechikish (+5 daq): oyda 1-chi 30 000, keyingilari 50 000</div>
    ${card(row(tile('wallet', C.brand, T.brand, 36), 'Mening maoshim', '', chev(), '#/salary') + row(tile('brief', C.warn, T.warn, 36), "Ruxsat so'rash", 'kelmaslik · kech qolish', chev(), '#/ruxsat') + row(tile('alert', C.bad, T.bad, 36), 'Jarimalarim', '', chev(), '#/my-penalties'), 'tight')}`);
  root.querySelectorAll('[data-k]').forEach(b => b.onclick = () => (me.selfReport && b.dataset.k !== 'break' ? selfTime(b.dataset.k, me) : check(b.dataset.k, me)));
}

// O'z vaqtini qo'lda kiritish (faqat ruxsat berilgan xodimlar; Face ID baribir majburiy). Kanvas: J-FaceSelfTime, J-FaceYesterdayOut
function selfTime(kind, me, { yesterday = null } = {}) {
  const last = yesterday ? yesterday.time : ((me.today || []).slice(-1)[0]?.time || '');
  const note = yesterday ? "Kecha <b>Ketdim</b> belgilanmagan. Kecha soat nechida ishni yakunlagansiz?"
    : kind === 'in' ? "Agar Face ID'dan o'tayotgan vaqtingiz ishga kelgan vaqtingizdan kechroq bo'lsa, <b>aslida kelgan vaqtingizni</b> kiriting."
      : "Agar ishdan aslida avvalroq ketgan bo'lsangiz, <b>aslida ketgan vaqtingizni</b> kiriting.";
  const label = yesterday ? 'Kecha ishni yakunlagan vaqtingiz' : kind === 'in' ? 'Aslida kelgan vaqtingiz (ixtiyoriy)' : 'Aslida ketgan vaqtingiz (ixtiyoriy)';
  const hint = yesterday ? `Kechagi oxirgi belgi (${last}) dan keyin, 23:59 gacha. Face ID tasdig'idan so'ng kechagi kunga Ketdim yoziladi.`
    : `Bo'sh qoldirsangiz — hozirgi vaqt (${clock()}) yoziladi.${last ? ` Oldingi belgidan (${last}) erta bo'lmasin.` : ''}`;
  set(`${css}<div style="text-align:center"><h2 class="h" style="margin:0;font-size:20px">${yesterday ? 'Kecha — Ketdim' : esc(KIND[kind][0])}</h2></div>
    ${card(`<div style="display:flex;gap:12px;align-items:flex-start">${tile('clock', C.warn, T.warn, 34)}<div style="flex:1;font-size:13.5px;line-height:1.4">${note}</div></div>`)}
    ${card(`<label for="fSelf" style="font-size:15px;font-weight:700">${esc(label)}</label>
      <div style="display:flex;gap:10px"><input id="fSelf" type="time" style="flex:1;min-width:0;height:50px;border-radius:16px;border:1px solid rgba(22,35,59,0.07);background:rgba(255,255,255,0.85);font-size:20px;font-weight:800;color:${C.navy};padding:0 14px;box-sizing:border-box">${yesterday ? '' : `<button type="button" data-now style="height:50px;padding:0 14px;border-radius:16px;border:1px solid rgba(255,255,255,0.85);background:${T.brand};color:${C.brand};font-size:14px;font-weight:700">Hozir</button>`}</div>
      <div style="font-size:12.5px;color:${C.muted};line-height:1.35">${esc(hint)}</div><div data-err role="alert" style="font-size:13px;color:${C.bad}"></div>`, '', 'gap:10px')}
    ${btn(yesterday ? 'Tasdiqlash · Face ID' : "Face ID'dan o'tish", 'check', 'p', 'data-go')}${yesterday ? '' : btn('Orqaga', '', 's', 'data-re')}
    <div style="text-align:center;font-size:12.5px;color:${C.muted}">Face ID baribir majburiy: kamera, bosh burish va joylashuv tekshiriladi</div>`);
  const inp = root.querySelector('#fSelf'), err = root.querySelector('[data-err]');
  wire({ re: home, now: () => { inp.value = ''; err.textContent = ''; }, go: () => {
    const v = inp.value;
    if (yesterday && !v) { err.textContent = 'Ketgan vaqtingizni kiriting'; return; }
    if (v && !yesterday && v > clock()) { err.textContent = "Vaqt hozirgi vaqtdan kech bo'lmasin"; return; }
    if (v && last && v < last) { err.textContent = `Vaqt oldingi belgidan (${last}) erta bo'lmasin`; return; }
    check(kind, me, yesterday ? { reportedTime: v, forDate: 'yesterday' } : v ? { reportedTime: v } : {});
  } });
}
function wire(map) { for (const [k, fn] of Object.entries(map)) { const el = root?.querySelector(`[data-${k}]`); if (el) el.onclick = fn; } }

function stage(note) {
  set(`${css}<div class="fstage"><video playsinline muted autoplay></video><svg viewBox="0 0 300 400" aria-hidden="true"><defs><mask id="fm"><rect width="300" height="400" fill="#fff"/><ellipse cx="150" cy="185" rx="104" ry="138" fill="#000"/></mask></defs><rect width="300" height="400" fill="rgba(12,20,36,.55)" mask="url(#fm)"/><ellipse cx="150" cy="185" rx="104" ry="138" fill="none" stroke="rgba(255,255,255,.9)" stroke-width="3"/></svg><div class="cnt" aria-live="assertive"></div><div class="trn" hidden></div></div>
    <div data-pr style="text-align:center;font-weight:700;font-size:16px" aria-live="polite">${esc(note)}</div><div data-sub style="text-align:center;font-size:13px;color:${C.muted}">Yuzingizni ramka ichiga joylang</div>${btn('Bekor qilish', '', 's', 'data-cancel')}`);
}
async function camera() {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error("Bu brauzer kamerani qo'llab-quvvatlamaydi");
  let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } } }); }
  catch (e) { throw new Error(e?.name === 'NotAllowedError' ? 'Kameraga ruxsat berilmagan. Sozlamalardan kameraga ruxsat bering.' : e?.name === 'NotFoundError' ? 'Qurilmada kamera topilmadi.' : 'Kamerani ochib bo\'lmadi.'); }
  const v = root.querySelector('video'); v.srcObject = s;
  await new Promise(r => { if (v.readyState >= 2) r(); else v.onloadeddata = r; setTimeout(r, 3000); }); await v.play().catch(() => {});
  return { v, stop: () => s.getTracks().forEach(t => t.stop()) };
}
function grab(v) { const c = document.createElement('canvas'); c.width = W; c.height = H; const vw = v.videoWidth || 640, vh = v.videoHeight || 480, r = W / H; let sw = vw, sh = vh, sx = 0, sy = 0; if (vw / vh > r) { sw = vh * r; sx = (vw - sw) / 2; } else { sh = vw / r; sy = (vh - sh) / 2; } c.getContext('2d').drawImage(v, sx, sy, sw, sh, 0, 0, W, H); return c.toDataURL('image/png'); }
async function countdown(n, prompt, sub = '') { const c = root.querySelector('.cnt'); root.querySelector('[data-pr]').textContent = prompt; if (sub) root.querySelector('[data-sub]').textContent = sub; for (let s = n; s > 0; s--) { c.textContent = s; await wait(1000); } c.textContent = ''; const st = root.querySelector('.fstage'); st.classList.add('flash'); setTimeout(() => st?.classList.remove('flash'), 250); }
const locate = () => new Promise(r => { if (!navigator.geolocation) return r({ error: 'Joylashuv aniqlanmadi' }); navigator.geolocation.getCurrentPosition(p => r({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), e => r({ error: e.code === 1 ? (/iPhone|iPad/.test(navigator.userAgent) ? 'Joylashuvga ruxsat yo\'q. iPhone: Sozlamalar → Maxfiylik va xavfsizlik → Joylashuv xizmatlari → Safari → «Ilovadan foydalanganda» va «Aniq joylashuv» ni yoqing, keyin sahifani yangilang.' : 'Joylashuvga ruxsat berilmagan') : 'Joylashuvni aniqlab bo\'lmadi. GPS yoqilganini tekshiring.' }), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });
function session() { const st = { off: false, cam: null }; st.alive = () => { if (st.off || !root?.isConnected) { st.cam?.stop(); throw Object.assign(new Error('x'), { cancelled: true }); } }; wire({ cancel: () => { st.off = true; st.cam?.stop(); home(); } }); return st; }
const busy = t => set(`<div class="card g" style="align-items:center;padding:40px 18px;gap:12px"><div class="spin"></div><div style="color:${C.muted}">${esc(t)}</div></div>`);

async function enroll() {
  stage("Yuz namunasi · Kameraga to'g'ri qarang"); const st = session();
  try {
    st.cam = await camera(); st.alive();
    await countdown(3, "Kameraga to'g'ri qarang", '1-rasm olinmoqda'); st.alive(); const a = grab(st.cam.v);
    await countdown(2, "Yana bir marta — to'g'ri qarang", '2-rasm olinmoqda'); st.alive(); const b = grab(st.cam.v);
    st.cam.stop(); st.cam = null; busy('Rasm tekshirilmoqda — 10–20 soniya…');
    await F('/me/face', { frames: [a, b] }); home();
  } catch (e) { st.cam?.stop(); if (!e.cancelled) fail(e.message, enroll, 'face'); }
}
async function check(kind, me, extra = {}) {
  stage("Kameraga to'g'ri qarang"); const st = session();
  try {
    const geo = locate(); st.cam = await camera(); st.alive();
    const ch = await F('/me/challenge', {}); st.alive();
    await countdown(3, "Kameraga to'g'ri qarang"); st.alive(); const front = grab(st.cam.v);
    const t = root.querySelector('.trn'); t.hidden = false; t.dataset.dir = ch.direction; t.textContent = ch.direction === 'left' ? '⟵' : '⟶';
    await countdown(2, 'Yana bir rasm — kameraga qarab turing'); st.alive(); const turned = grab(st.cam.v);
    st.cam.stop(); st.cam = null; busy('Joylashuv aniqlanmoqda…'); const loc = await geo;
    busy('Yuz tekshirilmoqda — 10–20 soniya…');
    const body = { kind, challenge: ch.id, frame: front, turned, location: loc.error ? null : loc, ...extra }; let res;
    for (let i = 0; ; i++) { try { res = await F('/me/check', body); break; } catch (e) { if (e.status !== 503 || i >= 4) throw e; busy('Navbat band — bir necha soniyada qayta tekshiriladi…'); await wait(5000 + i * 3000); } }
    if (res.ok) { set(center('✓', C.ok, extra.forDate === 'yesterday' ? 'Kechagi ketish belgilandi' : DONE[kind], `<div style="font-size:40px;font-weight:800;font-family:'Space Grotesk'">${esc(res.clock)}</div><div style="font-size:13px;color:${C.muted}">${res.selfReported ? `qo'lda kiritilgan · Face ID ${esc(res.verifiedClock)}` : `Face ID · ${esc(me.office?.name || 'Mavr binosi')} ichida${res.distance != null ? ` (${res.distance} m)` : ''}`}</div>`, btn('Yopish', '', 's', 'data-re'))); return wire({ re: home }); }
    if (res.reason === 'outside' || res.reason === 'no_location') return failGeo(res, me, loc, () => check(kind, me, extra));
    fail(res.message, () => check(kind, me, extra), 'face');
  } catch (e) { st.cam?.stop(); if (e.cancelled) return; if (e.data?.code === 'wrong_order' || e.code === 'wrong_order') return home(); fail(e.message, () => check(kind, me, extra), 'face'); }
}
function fail(msg, retry, kind) {
  set(center('!', C.bad, 'Belgilanmadi', `<div style="font-size:14.5px;line-height:1.5">${esc(msg || 'Yuz namunangizga mos kelmadi.')}</div>${kind === 'face' ? `<div style="font-size:13px;color:${C.muted}">Yorug' joyda turing, ko'zoynak va kepkani yeching</div>` : ''}`, `<div class="grid2">${btn('Orqaga', '', 's', 'data-re')}${btn('Qayta urinish', 'check', 'p', 'data-rt')}</div>`));
  wire({ re: home, rt: retry });
}
function failGeo(res, me, loc, retry) {
  set(center('📍', C.warn, 'Belgilanmadi', `<div style="font-size:14.5px;line-height:1.5">${res.reason === 'no_location' ? esc(loc.error || 'Joylashuv aniqlanmadi') : `Siz ${esc(me.office?.name || 'Mavr binosi')} hududidan tashqaridasiz.`}</div>${res.distance ? `<div style="font-size:13px;color:${C.muted}">Bino markazidan ${res.distance} m · ruxsat etilgan radius ${me.office?.radius || 150} m</div>` : ''}`, `<div class="grid2">${btn('Orqaga', '', 's', 'data-re')}${btn('Qayta urinish', 'check', 'p', 'data-rt')}</div>`));
  wire({ re: home, rt: retry });
}

route('/myday', async () => ({ html: `${subhead('Mening kunim', 'Davomat', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}<div data-dayface></div><div data-face style="display:flex;flex-direction:column;gap:12px"></div>`,
  mount(el) { root = el; home().catch(e => toast(e.message, true)); import('./facehome.js').then(m => m.mountHomeFace(el.querySelector('[data-dayface]'), { button: false, asks: false })).catch(() => {}); } }));

// ── Ish safari / javob so'rash / ofisga qaytish (J-TripCapture, J-NotAtWork, J-TripCheck) ──────────────
// mode: trip (Keldim · safar), moved (safarda yangi joy), leave (javob so'raganman), return (ofisga qaytdim)
const TRIP_T = { trip: 'Ish safari', moved: 'Yangi joy · ish safari', leave: 'Javob so\'raganman', return: 'Ofisga qaytdim' };
let scene = '';
function shrink(file) {
  return new Promise((res, rej) => { const img = new Image(); const u = URL.createObjectURL(file);
    img.onload = () => { const k = Math.min(1, 1280 / Math.max(img.width, img.height)); const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); URL.revokeObjectURL(u); res(c.toDataURL('image/jpeg', 0.72)); };
    img.onerror = () => rej(new Error('Rasmni o\'qib bo\'lmadi')); img.src = u; });
}
function liveShot() {
  return new Promise(async (resolve, reject) => {
    if (!navigator.mediaDevices?.getUserMedia) return reject(new Error("Bu brauzer kamerani qo'llab-quvvatlamaydi"));
    let s; try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 960 } } }); }
    catch (e) { return reject(new Error(e?.name === 'NotAllowedError' ? 'Kameraga ruxsat berilmagan' : 'Kamerani ochib bo\'lmadi')); }
    const ov = document.createElement('div'); ov.style.cssText = 'position:fixed;inset:0;z-index:9500;background:#000;display:flex;flex-direction:column';
    ov.innerHTML = '<video playsinline muted autoplay style="flex:1;width:100%;object-fit:cover"></video><div style="display:flex;gap:10px;padding:14px 14px calc(14px + env(safe-area-inset-bottom))"><button type="button" data-x style="flex:1;height:52px;border-radius:16px;border:0;background:rgba(255,255,255,.18);color:#fff;font-size:15px;font-weight:700">Bekor</button><button type="button" data-shot style="flex:2;height:52px;border-radius:16px;border:0;background:#fff;color:#16233B;font-size:15px;font-weight:800">Rasmga olish</button></div>';
    document.body.appendChild(ov); const v = ov.querySelector('video'); v.srcObject = s;
    const end = () => { s.getTracks().forEach(t => t.stop()); ov.remove(); };
    ov.querySelector('[data-x]').onclick = () => { end(); reject(new Error('Bekor qilindi')); };
    ov.querySelector('[data-shot]').onclick = () => { const c = document.createElement('canvas'); const w = v.videoWidth || 1280, h = v.videoHeight || 960, k = Math.min(1, 1024 / Math.max(w, h)); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); end(); resolve(c.toDataURL('image/jpeg', 0.8)); };
  });
}
function tripForm(mode) {
  const needScene = mode === 'trip' || mode === 'moved', needNote = needScene || mode === 'leave';
  scene = '';
  set(`${css}<div style="text-align:center"><h2 class="h" style="margin:0;font-size:20px">${esc(TRIP_T[mode])}</h2></div>
    ${needNote ? card(`<label for="tNote" style="font-size:15px;font-weight:700">${mode === 'leave' ? 'Izoh (ixtiyoriy)' : 'Qayerdasiz?'}</label>
      <textarea id="tNote" rows="2" maxlength="300" style="border-radius:16px;border:1px solid rgba(22,35,59,0.07);background:rgba(255,255,255,0.85);font-size:14px;padding:10px 12px;resize:none" placeholder="${mode === 'leave' ? 'Masalan: kasal bo\'lib qoldim' : 'Masalan: 21-maktab, Bobur ko\'chasi'}"></textarea>
      <div style="font-size:12.5px;color:${C.muted}">${mode === 'leave' ? 'Rahbariyat ko\'radi' : 'Qaysi maktab / kollej / universitet, qayerdasiz?'}</div>`, '', 'gap:8px') : ''}
    ${needScene ? card(`<div style="font-size:15px;font-weight:700">Atrofni rasmga oling</div>
      <label style="height:150px;border-radius:16px;background:linear-gradient(135deg,#3568C4,#5EC8F2);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;font-weight:700;cursor:pointer;overflow:hidden;position:relative"><span data-sc style="display:contents"><span style="font-size:30px">◉</span>Orqa kamera</span><button type="button" data-file aria-label="Orqa kamera bilan rasmga olish" style="position:absolute;inset:0;opacity:0;border:0;background:transparent"></button></label>
      <div style="font-size:12.5px;color:${C.muted}">O'zingizni emas, atrofni rasmga oling</div>`, '', 'gap:8px') : ''}
    <div style="font-size:12.5px;color:${C.muted};text-align:center">${mode === 'return' ? 'Face ID + Mavr binosi joylashuvi tekshiriladi' : 'Face ID (bino tekshiruvisiz) va GPS joylashuv olinadi'}</div>
    <div data-err role="alert" style="font-size:13px;color:${C.bad};text-align:center"></div>
    ${btn(mode === 'trip' ? 'Safarda — Keldim · Face ID' : mode === 'leave' ? 'Face ID va yuborish' : "Face ID'dan o'tish", 'check', 'p', 'data-go')}${btn('Orqaga', '', 's', 'data-bk')}`);
  const f = root.querySelector('[data-file]');
  // Faqat jonli kamera (galereyadan rasm tanlab bo'lmaydi)
  if (f) f.onclick = async () => { try { scene = await liveShot(); root.querySelector('[data-sc]').innerHTML = `<img src="${scene}" alt="" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover">`; } catch (e) { toast(e.message, true); } };
  wire({ bk: () => go('/'), go: () => {
    const note = root.querySelector('#tNote')?.value.trim() || '';
    const err = root.querySelector('[data-err]');
    if (needScene && note.length < 3) { err.textContent = 'Qayerda ekaningizni yozing'; return; }
    if (needScene && !scene) { err.textContent = 'Atrof rasmini oling'; return; }
    faceFlow(mode, { action: mode === 'moved' ? 'trip' : mode === 'leave' ? 'leave_claimed' : mode === 'return' ? 'trip_return' : 'trip', note, scene: needScene ? scene : undefined });
  } });
}
async function faceFlow(mode, payload) {
  stage("Kameraga to'g'ri qarang"); const st = session(); wire({ cancel: () => { st.off = true; st.cam?.stop(); tripForm(mode); } });
  try {
    const geo = locate(); st.cam = await camera(); st.alive();
    const ch = await F('/me/challenge', {}); st.alive();
    await countdown(3, "Kameraga to'g'ri qarang"); st.alive(); const front = grab(st.cam.v);
    const t = root.querySelector('.trn'); t.hidden = false; t.dataset.dir = ch.direction; t.textContent = ch.direction === 'left' ? '⟵' : '⟶';
    await countdown(2, 'Yana bir rasm — kameraga qarab turing'); st.alive(); const turned = grab(st.cam.v);
    st.cam.stop(); st.cam = null; busy('Joylashuv aniqlanmoqda…'); const loc = await geo;
    if (loc.error) return fail(loc.error, () => tripForm(mode), 'geo');
    busy('Yuz tekshirilmoqda — 10–20 soniya…');
    const res = await F('/me/flow', { ...payload, challenge: ch.id, frame: front, turned, location: loc });
    if (!res.ok) return fail(res.message, () => tripForm(mode), 'face');
    set(center('✓', mode === 'leave' ? C.brand : C.ok, res.message || 'Qayd etildi', res.clock ? `<div style="font-size:40px;font-weight:800;font-family:'Space Grotesk'">${esc(res.clock)}</div>` : '', btn('Bosh sahifa', '', 's', 'data-re')));
    wire({ re: () => go('/') });
  } catch (e) { st.cam?.stop(); if (!e.cancelled) fail(e.message, () => tripForm(mode), 'face'); }
}
route('/trip', async (params) => ({ html: `${subhead('Davomat', 'Face ID')}<div data-face style="display:flex;flex-direction:column;gap:12px"></div>`,
  mount(el) { root = el; const m = (location.hash.split('?')[1] || '').match(/mode=(\w+)/); tripForm(TRIP_T[m?.[1]] ? m[1] : 'trip'); } }));
export { svg };
