// Mavr Jamoa — yadro: API, sessiya, holat (store), router, UI yordamchilar
export const $ = (s, r = document) => r.querySelector(s);
export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ── Sessiya (CRM bilan umumiy: mv_token) ─────────────────────────────────────
export const token = () => (localStorage.getItem('mv_token') || '').replace(/"/g, '');
export function setSession(t, user) { localStorage.setItem('mv_token', t); localStorage.setItem('mv_currentUser', JSON.stringify(user || {})); }
export function clearSession() { localStorage.removeItem('mv_token'); localStorage.removeItem('mv_currentUser'); }

// CRM mijoz versiyasi (server index.html'dagi ?v= havolalaridan hisoblaydi) — yozish so'rovlari uchun
let clientVersion = '';
function fnv(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return h.toString(16).padStart(8, '0'); }
export async function loadClientVersion() {
  // Server versiyani brauzerga yuboriladigan index.html'dan aynan shu qoida bilan hisoblaydi
  // (server/services/clientVersion.js) — kichik JSON. Javob bo'lmasa — index.html'dan (avvalgi yo'l).
  try {
    const j = await fetch('/api/version', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null));
    if (j && typeof j.version === 'string') { clientVersion = j.version; return; }
  } catch { /* zaxira yo'li */ }
  try {
    const html = await fetch('/index.html', { cache: 'no-store' }).then(r => r.text());
    const urls = []; const re = /\s(?:src|href)="([^"]*\?v=[^"]*)"/g; let m;
    while ((m = re.exec(html))) urls.push(m[1]);
    const list = urls.filter(u => !/^[a-z][a-z0-9+.-]*:\/\//i.test(u)).sort();
    clientVersion = list.length ? fnv(list.join('|')) : '';
  } catch { clientVersion = ''; }
}

export class ApiError extends Error { constructor(msg, status, data) { super(msg); this.status = status; this.data = data; } }

// O'zgartiruvchi so'rovlar hisoblagichi — qisqa keshlar shu orqali eskiradi
export const apiMut = { n: 0 };
export function api(path, opts = {}) {
  // Narx so'rash (js/price-ask.js): o'quvchi kiritish va narxsiz o'quvchidan to'lov
  const go1 = o => (window.MavrPrice ? window.MavrPrice.wrap(x => apiRaw(path, x), path, o) : apiRaw(path, o));
  return window.MavrAttReason ? window.MavrAttReason.wrap(go1, path, opts || {}) : go1(opts);
}
async function apiRaw(path, { method = 'GET', body, timeout = 20000, raw = false, headers: extra = {} } = {}) {
  if (method !== 'GET') apiMut.n++;
  const headers = { 'Content-Type': 'application/json', ...extra };
  const t = token(); if (t) headers.Authorization = `Bearer ${t}`;
  if (clientVersion) headers['X-Client-Version'] = clientVersion;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), timeout);
  let res;
  try { res = await fetch(path, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: ctl.signal }); }
  catch (e) { window.MavrStates?.fromApi(0); throw new ApiError(e.name === 'AbortError' ? "So'rov vaqti tugadi. Internetni tekshiring." : "Internet aloqasi yo'q", 0); }
  finally { clearTimeout(timer); }
  if (raw && res.ok) return res;
  if (res.status === 204) return null; // o'zgarish yo'q (masalan lidlar sinxroni)
  let data = {}; let text = '';
  try { text = await res.text(); } catch { if (res.ok) throw new ApiError("Serverdan javob to'liq kelmadi", 0); }
  if (text) { try { data = JSON.parse(text); } catch { if (res.ok && /json/i.test(res.headers.get('Content-Type') || '')) throw new ApiError("Serverdan javob to'liq kelmadi", 0); data = {}; } }
  if (!res.ok) {
    if (res.status === 401 && !path.startsWith('/api/auth/login')) { clearSession(); location.hash = '#/login'; }
    if (res.status === 423 && /^BOT_/.test(data.error || '')) { bus.emit('botlock', data); }
    if (res.status === 423 && data.error === 'KOMMUNAL_LOCKED' && !location.hash.startsWith('#/kommunal')) { location.hash = '#/kommunal'; }
    if (res.status === 409 && data.code === 'CLIENT_OUTDATED') { await loadClientVersion(); }
    window.MavrStates?.fromApi(res.status, data, data.message || data.error);
    throw new ApiError(data.message || data.error || `Xatolik (${res.status})`, res.status, data);
  }
  return data;
}

// ── Oddiy hodisalar shinasi ──────────────────────────────────────────────────
export const bus = {
  h: {}, on(e, f) { (this.h[e] ||= []).push(f); }, emit(e, d) { (this.h[e] || []).forEach(f => f(d)); }
};

// ── Holat (store) ─────────────────────────────────────────────────────────────
export const store = { user: null, state: null, cab: null, loadedAt: 0, extra: {} };

export async function loadMe() {
  const r = await api('/api/auth/me'); store.user = r.user; store.impersonatedBy = r.impersonatedBy;
  localStorage.setItem('mv_currentUser', JSON.stringify(r.user)); return r.user;
}
// Holat lidlarsiz (?lite=1, ~0.4 MB o'rniga 7+ MB); lidlar — sahifalab bir marta, keyin faqat o'zgarganlari
// (GET /api/leads?sync=1&since=…; o'zgarish yo'q — 204). Chala javob — jim, keyingi safar qayta urinadi.
const LEAD_LANGS = ['english', 'russian', 'pmt', 'german', 'korean', 'math', 'native', 'homework', 'programming'];
const leadSync = { cursor: '', denied: false };
const emptyLeads = () => Object.fromEntries(LEAD_LANGS.map(l => [l, []]));
const langOf = l => (LEAD_LANGS.includes(l?.language) ? l.language : 'english');
// Boshlang'ich yuklash: sahifa 1000 ta (server ruxsat bergan eng katta qiymat) — sekin internetda har sahifa
// alohida kutish (~1 s) bo'lgani uchun 400 talik 10 sahifa o'rniga 4 ta so'rov. Ma'lumot bir xil.
// Lidlar telefonda (IndexedDB) saqlanadi: keyingi ochilishda butun ro'yxat emas, faqat o'zgarganlari yuklanadi
const LDB = { name: 'mavr-jamoa', store: 'leads' };
function idb() { return new Promise((res, rej) => { if (!self.indexedDB) return rej(new Error('no idb')); const r = indexedDB.open(LDB.name, 1); r.onupgradeneeded = () => r.result.createObjectStore(LDB.store); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }); }
const leadKey = () => `${store.user?.id || store.user?.email || 'u'}|${String(store.user?.role || '')}`;
async function idbGet(k) { const db = await idb(); return new Promise(res => { const t = db.transaction(LDB.store).objectStore(LDB.store).get(k); t.onsuccess = () => res(t.result || null); t.onerror = () => res(null); }); }
async function idbPut(k, v) { const db = await idb(); return new Promise(res => { const tx = db.transaction(LDB.store, 'readwrite'); tx.objectStore(LDB.store).put(v, k); tx.oncomplete = () => res(true); tx.onerror = () => res(false); }); }
let saveT = 0;
function saveLeadsSoon() { clearTimeout(saveT); saveT = setTimeout(() => { if (leadSync.cursor && store.state?.leads) idbPut(leadKey(), { cursor: leadSync.cursor, leads: store.state.leads, at: Date.now() }).catch(() => {}); }, 1500); }
async function restoreLeads() {
  if (leadSync.cursor || leadSync.tried) return; leadSync.tried = true;
  try { const v = await idbGet(leadKey()); if (v?.cursor && v.leads && Date.now() - (v.at || 0) < 7 * 864e5) { store.state.leads = v.leads; leadSync.cursor = v.cursor; } } catch { /* IndexedDB yo'q — oddiy yuklash */ }
}
async function syncLeads() {
  if (leadSync.denied) return;
  await restoreLeads();
  try { await syncLeadsNet(); } finally { saveLeadsSoon(); }
}
async function syncLeadsNet() {
  if (!leadSync.cursor) {
    const fresh = emptyLeads(); let cursor = '';
    for (let more = true; more;) {
      const p = await api(`/api/leads?sync=1&full=1&limit=1000${cursor ? `&since=${encodeURIComponent(cursor)}` : ''}`, { timeout: 30000 });
      if (!p || !Array.isArray(p.leads)) throw new ApiError("Lidlar to'liq kelmadi", 0);
      p.leads.forEach(l => fresh[langOf(l)].push(l)); cursor = p.cursor || cursor; more = Boolean(p.more);
    }
    const t = l => Date.parse(l.createdAt || '') || 0;
    LEAD_LANGS.forEach(k => fresh[k].sort((a, b) => t(b) - t(a)));
    store.state.leads = fresh; leadSync.cursor = cursor; return;
  }
  const L = store.state.leads;
  for (let i = 0; i < 20; i++) {
    const p = await api(`/api/leads?sync=1&limit=400&since=${encodeURIComponent(leadSync.cursor)}`, { timeout: 30000 });
    if (!p) break;
    if (!Array.isArray(p.leads) || !Array.isArray(p.removed)) return;
    const drop = new Set([...p.removed, ...p.leads.map(l => l.id)].map(String));
    for (const k of Object.keys(L)) if ((L[k] || []).some(x => drop.has(String(x.id)))) L[k] = L[k].filter(x => !drop.has(String(x.id)));
    p.leads.forEach(l => (L[langOf(l)] ||= []).unshift(l));
    leadSync.cursor = p.cursor || leadSync.cursor;
    if (!p.more) break;
  }
}
export const leadsReady = () => leadSync.p || Promise.resolve();
// 2026-12-16: lid kartasi keshda topilmasa (masalan, hozirgina biriktirilgan) — serverdan yangilarini tortib olish
export async function syncLeadsNow() { try { await (leadSync.p || (leadSync.p = syncLeads().finally(() => { leadSync.p = null; }))); } catch { /* tarmoq */ } }
export async function loadState(force = false) {
  if (!force && store.state && Date.now() - store.loadedAt < 60000) return store.state;
  const prevLeads = store.state?.leads;
  const st = await api('/api/state?lite=1', { timeout: 30000 });
  if (!st || !Array.isArray(st.students)) throw new ApiError("Serverdan ma'lumot to'liq kelmadi", 0);
  if (!st.leads) st.leads = prevLeads || emptyLeads();
  else leadSync.denied = true; // eski server — lidlar holat ichida
  store.state = st; store.loadedAt = Date.now();
  store.cab = cabinetOf(store.user, store.state);
  // Lidlar fonda yuklanadi — sahifa ularni kutmasdan darhol chiqadi; tugagach lidga bog'liq sahifa qayta chiziladi
  // Lidga bog'liq bo'lmagan sahifada lidlar 2 s keyin yuklanadi — server birinchi sahifa so'rovlariga band bo'lmasin
  const needNow = /^#?\/?($|leads|lead\/|rating|me$|plan|tashrif|manager|marketing|analytics)/.test((location.hash || '#/').slice(1).split('?')[0].replace(/^\//, ''));
  if (!leadSync.p) leadSync.p = (needNow || leadSync.cursor ? Promise.resolve() : new Promise(r => setTimeout(r, 2000))).then(() => syncLeads()).then(() => bus.emit('leads-ready')).catch(e => { if (e?.status === 403 || e?.status === 401) leadSync.denied = true; }).finally(() => { leadSync.p = null; });
  return store.state;
}
// Bir martalik so'rovlar keshi (sahifa almashganda qayta yuklanmasin)
export async function cached(key, fn, ttl = 60000) {
  const c = store.extra[key];
  if (c && Date.now() - c.at < ttl) return c.v;
  const v = await fn(); store.extra[key] = { v, at: Date.now() }; return v;
}
export function dropCache(prefix) { for (const k of Object.keys(store.extra)) if (k.startsWith(prefix)) delete store.extra[k]; }

// ── Kabinet (rol) aniqlash — CRM users.role + HR xodim roli bo'yicha ─────────
export const CAB_NAMES = { admin: 'Rahbariyat', rop: 'ROP', sales: 'Sotuv menejeri', teacher: "O'qituvchi", asst: 'Yordamchi ustoz', rec: 'Qabulxona administratori', target: 'Targetolog', hr: 'HR menejer', manager: 'Boshqaruvchi', cleaner: 'Tozalovchi' };
// Jamoa kabineti ↔ umumiy rol kaliti (js/roleMenu.js)
export const CAB_TO_ROLE = { admin: 'admin', rop: 'rop', sales: 'sotuv', teacher: 'ustoz', asst: 'yordamchi', rec: 'qabulxona', target: 'target', hr: 'hr', manager: 'boshqaruvchi', cleaner: 'tozalovchi' };
export function cabinetOf(user, state) {
  const r = String(user?.role || '').toLowerCase();
  const emp = (state?.hrEmployees || []).find(e => e.login && user && String(e.login).toLowerCase() === String(user.email).toLowerCase());
  const hr = String(emp?.role || '').toLowerCase();
  if (['admin', 'boshliq'].includes(r)) return 'admin';
  if (r === 'boshqaruvchi') return window.MAVR_ROLE_MENU?.BOSHQARUVCHI_AS === 'admin' ? 'admin' : 'manager';
  if (r === 'tozalovchi' || hr === 'tozalovchi') return 'cleaner';
  if (r === 'rop' || hr === 'rop') return 'rop';
  if (r === 'sales_manager' || hr.startsWith('sotuv')) return 'sales';
  if (r === 'administrator' || hr === 'administrator') return 'rec';
  if (r === 'yordamchi' || hr === 'yordamchi') return 'asst';
  if (r === 'teacher') {
    const t = (state?.teachers || []).find(x => x.login && String(x.login).toLowerCase() === String(user.email).toLowerCase());
    return t?.type === 'yordamchi' ? 'asst' : 'teacher';
  }
  if (r === 'targetolog' || ['targetolog', 'marketolog'].includes(hr)) return 'target';
  if (r === 'hr' || hr === 'hr' || hr.startsWith('hr-')) return 'hr';
  if (hr.includes('oqituvchi') || hr === 'head-of-teachers') return 'teacher';
  return 'admin' === r ? 'admin' : 'teacher';
}
export const isLead = cab => ['admin', 'rop'].includes(cab);

// ── Router (hash) ─────────────────────────────────────────────────────────────
const routes = [];
export function route(pattern, handler, opts = {}) {
  const keys = []; const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ re, keys, handler, opts });
}
export function go(path, replace = false) { if (replace) location.replace('#' + path); else location.hash = path; }
export function back(fallback = '/') { if (history.length > 1 && sessionStorage.getItem('jm_nav') === '1') history.back(); else go(fallback, true); }
export function match(path) {
  for (const r of routes) { const m = path.match(r.re); if (m) { const p = {}; r.keys.forEach((k, i) => p[k] = decodeURIComponent(m[i + 1])); return { r, p }; } }
  return null;
}

// ── UI yordamchilar ─────────────────────────────────────────────────────────
let toastT;
export function toast(msg, err = false) {
  const el = $('#toast'); el.textContent = msg; el.className = 'on' + (err ? ' err' : '');
  clearTimeout(toastT); toastT = setTimeout(() => el.className = '', 2600);
}
// Pastki oynada tasdiqlash tugmalari qatori doim ko'rinib tursin (aylantirganda ham pastda qotib turadi) — 2026-12-15
function stickyFoot(sh) {
  if (!sh || sh.scrollHeight <= sh.clientHeight + 4) return;
  const b = sh.querySelector('[data-ok],[data-yes],[data-save]'); if (!b) return;
  let row = b; while (row.parentElement && row.parentElement !== sh) row = row.parentElement;
  if (row.parentElement !== sh || row === sh.firstElementChild) return;
  const cs = getComputedStyle(sh), pl = cs.paddingLeft, pr = cs.paddingRight, pb = cs.paddingBottom;
  row.style.cssText += `;position:sticky;bottom:-${pb};margin:0 -${pr} -${pb} -${pl};padding:12px ${pr} ${pb} ${pl};background:rgba(246,248,253,.96);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);box-shadow:0 -10px 24px rgba(22,35,59,.08);z-index:2`;
}
export function sheet(html, { onMount } = {}) {
  const root = $('#sheet-root');
  root.innerHTML = `<div class="sheet-bg" data-close></div><div class="sheet" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  const close = () => { root.innerHTML = ''; };
  root.querySelector('[data-close]').onclick = close;
  root.querySelectorAll('[data-x]').forEach(b => b.onclick = close);
  onMount?.(root.querySelector('.sheet'), close);
  stickyFoot(root.querySelector('.sheet'));
  return close;
}
export function confirmSheet(title, text, okLabel = 'Tasdiqlash', danger = false) {
  return new Promise(res => {
    const close = sheet(`<h3>${esc(title)}</h3><div style="font-size:14px;color:var(--muted);line-height:1.5">${esc(text)}</div>
      <div style="display:flex;gap:10px"><button class="btn s" data-no>Bekor qilish</button><button class="btn ${danger ? 'd' : 'p'}" data-yes>${esc(okLabel)}</button></div>`,
      { onMount: (el, c) => { el.querySelector('[data-no]').onclick = () => { c(); res(false); }; el.querySelector('[data-yes]').onclick = () => { c(); res(true); }; } });
    void close;
  });
}

// Raqam va sana formatlari
export const fmt = n => { const x = Math.round(Number(n) || 0); return (x < 0 ? '−' : '') + String(Math.abs(x)).replace(/\B(?=(\d{3})+(?!\d))/g, ' '); };
export const money = n => fmt(n) + " so'm";
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WD = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
// Asia/Tashkent devor soati: qaytgan Date ning getHours/getDate/... maydonlari Toshkent vaqtini beradi
// (telefon/brauzer boshqa zonada bo'lsa ham). Barcha "bugun", "hozir" hisoblari shu orqali.
// Toshkent — doimiy UTC+5 (yozgi vaqt yo'q): Intl har chaqiruvda yaratilmaydi (minglab lidda sekinlashtirardi)
export const tk = (v = new Date()) => { const d = new Date(v); if (isNaN(d)) return d; const u = new Date(d.getTime() + 5 * 3600e3); return new Date(u.getUTCFullYear(), u.getUTCMonth(), u.getUTCDate(), u.getUTCHours(), u.getUTCMinutes(), u.getUTCSeconds()); };
export const todayStr = () => { const d = tk(); return `${WD[d.getDay()]}, ${d.getDate()}-${MONTHS[d.getMonth()]}`; };
export const iso = (d = new Date()) => { const t = tk(d); return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`; };
// Markaz dam olish kunlari — server/services/holidays.js bilan bir xil ro'yxat
const HOLIDAYS = [['2026-12-31', '2027-01-03', 'Qishki dam olish']];
export const holidayName = d => (HOLIDAYS.find(h => h[0] <= d && d <= h[1]) || [])[2] || '';
export const monthKey = (d = new Date()) => iso(d).slice(0, 7);
export const monthName = (m = new Date().getMonth()) => MONTHS[m];
export function dateLabel(v) {
  if (!v) return '—'; const d = new Date(v); if (isNaN(d)) return String(v);
  const t = new Date(); const diff = Math.floor((new Date(iso(t)) - new Date(iso(d))) / 86400000);
  const hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  const hasTime = String(v).length > 10;
  if (diff === 0) return hasTime ? hm : 'Bugun';
  if (diff === 1) return 'Kecha';
  return `${d.getDate()}-${MONTHS[d.getMonth()]}${hasTime && diff < 7 ? ' ' + hm : ''}`;
}
export const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
export const phoneMask = p => { const d = String(p || '').replace(/\D/g, ''); if (d.length < 9) return p || '—'; const s = d.slice(-9); return `+998 ${s.slice(0, 2)} ${s.slice(2, 5)} ${s.slice(5, 7)} ${s.slice(7)}`; };
export const debounce = (f, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => f(...a), ms); }; };
