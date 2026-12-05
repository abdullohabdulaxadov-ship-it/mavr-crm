// HR amallari: J-HREmployeeMenu, HREmployeeEdit, HRImpersonate, HRFaceSettings, HRFacePhoto, HRFaceLink,
// HRManualMark, HRLeaveDecision, HRCandidate — CRM API (state.hrEmployees, /api/auth, /api/face-attendance, /api/leaves, /api/hr)
import { route, store, api, esc, toast, sheet, go, dateLabel, phoneMask, iso, setSession, tk } from '../core.js';
import { backhead, subhead, iconbtn, card, row, pill, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, ifield } from '../ui.js';

const ROLES = [['sotuv-menejeri', 'Sotuv menejeri'], ['rop', 'ROP'], ['oqituvchi', "O'qituvchi"], ['ingliz-oqituvchi', "Ingliz tili o'qituvchisi"], ['rus-oqituvchi', "Rus tili o'qituvchisi"], ['head-of-teachers', 'Head of teachers'], ['yordamchi', 'Yordamchi ustoz'], ['administrator', 'Qabulxona administratori'], ['marketolog', 'Marketolog'], ['targetolog', 'Targetolog'], ['hr', 'HR menejer'], ['boshqaruvchi', 'Boshqaruvchi'], ['tozalovchi', 'Tozalovchi']];
const DEPTS = ['Sotuv', 'Akademik', 'Marketing', 'Qabulxona', 'HR', 'Boshqaruv', 'Moliya'];
const LANGS = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika']];
const MAIN_T = ['oqituvchi', 'ingliz-oqituvchi', 'rus-oqituvchi', 'head-of-teachers'];
const loginRole = r => r === 'rop' ? 'rop' : r === 'sotuv-menejeri' ? 'sales_manager' : r === 'yordamchi' ? 'yordamchi' : MAIN_T.includes(r) ? 'teacher' : r === 'targetolog' ? 'targetolog' : r === 'administrator' ? 'administrator' : r === 'boshqaruvchi' ? 'boshqaruvchi' : r === 'hr' ? 'hr' : r === 'tozalovchi' ? 'tozalovchi' : 'employee';
const RM = () => window.MAVR_ROLE_MENU || {};
const roleL = r => ROLES.find(x => x[0] === r)?.[1] || RM().hrRoleLabel?.(r) || r || 'Xodim';
// HR (admin/boshqaruvchi emas) imtiyozli lavozim bera olmaydi va imtiyozli xodimga tegmaydi — ro'yxat js/roleMenu.js (server bilan yagona)
const hrLimited = () => store.cab !== 'admin';
const hrBlockedRole = k => !!(RM().isPrivilegedRole?.(k) || RM().isHrProtectedRole?.(k));
// HR faqat oddiy xodimlarni boshqaradi — ro'yxat serverdan (state.hrLockedIds, server/services/hrAccess.js hrCanManage)
const isLocked = e => (store.state.hrLockedIds || []).includes(e?.id) || hrBlockedRole(e?.role) || String(e?.login || '').trim() === 'admin';
const canTouch = e => canEditRoster() && !(hrLimited() && isLocked(e));
// Login = telefon raqami (+998XXXXXXXXX) — desktop normalizeEmployeePhoneLogin bilan bir xil
const phoneLogin = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 9 ? `+998${d}` : d.length === 10 && d[0] === '0' ? `+998${d.slice(1)}` : d.length === 12 && d.startsWith('998') ? `+${d}` : ''; };
const last4 = p => { const d = String(p || '').replace(/\D/g, ''); return d.length >= 9 ? d.slice(-4) : ''; };
const key9 = l => { const d = String(l || '').replace(/\D/g, ''); return /^[+\d\s().-]+$/.test(String(l || '')) && d.length >= 9 ? d.slice(-9) : ''; };
export const canEditRoster = () => ['admin', 'hr'].includes(store.cab) && !store.impersonatedBy;
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const foot = (ok = 'Saqlash', kind = 'p') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, kind === 'd' ? 'x' : 'check', kind, 'data-ok')}</div>`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }
async function saveEmployees(list) {
  const clean = list.map(({ password, ...r }) => r);
  const r = await api('/api/state', { method: 'PATCH', body: { hrEmployees: clean } });
  store.state.hrEmployees = r?.state?.hrEmployees || clean;
  if (r?.state?.hrLockedIds) store.state.hrLockedIds = r.state.hrLockedIds;
  if (r?.warnings?.length) toast(r.warnings.join('; '), true);
}

// ── J-HREmployeeMenu ───────────────────────────────────────────────────────
export function employeeMenu(e) {
  const admin = store.cab === 'admin' && !store.impersonatedBy;
  // Rahbar qarori: xodimlar ro'yxatini faqat admin, boshqaruvchi (cab 'admin') va HR o'zgartiradi — ROP'da tahrir/o'chirish yo'q
  const roster = canTouch(e);
  const items = [roster ? ['note', 'Tahrirlash', `#/hr/emp/${encodeURIComponent(e.id)}/edit`, C.brand, T.brand] : null, admin && e.login ? ['eye', 'Kabinetiga kirish', 'imp', C.vio, T.vio] : null,
    ['alert', 'Jarima yozish', 'pen', C.warn, T.warn], ['cal', 'Ruxsat berish', 'lv', C.ok, T.ok], ['fingerprint', "Qo'lda davomat belgisi", 'mark', '#0E7490', 'rgba(14,116,144,.12)'], roster ? ['x', "O'chirish", 'del', C.bad, T.bad] : null].filter(Boolean);
  sheet(`<div style="display:flex;align-items:center;gap:12px">${avatar(e.name, 50, { src: e.avatar || e.photo || '' })}<div style="flex:1"><div style="font-weight:700;font-size:16px">${esc(e.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(roleL(e.role))} · ${phoneMask(e.phone)}</div><div style="font-size:12px;color:${C.muted}">${esc([].concat(e.langs || e.lang || []).map(l => LANGS.find(x => x[0] === l)?.[1] || l).join(' · '))}</div></div>${pill(e.status === 'inactive' ? 'NOFAOL' : 'ACTIVE', e.status === 'inactive' ? C.muted : C.ok, e.status === 'inactive' ? T.grey : T.ok)}</div>
    ${card(items.map(([ic, t, a, c, b]) => row(tile(ic, c, b, 36), t, '', chev(), a.startsWith('#') ? a : '', a.startsWith('#') ? '' : `data-a="${a}"`)).join(''), 'tight')}`, {
    onMount: (s, close) => {
      s.querySelectorAll('a.row').forEach(a => a.addEventListener('click', close));
      s.querySelectorAll('[data-a]').forEach(b => b.onclick = async () => {
        close(); const a = b.dataset.a;
        if (a === 'imp') return impersonate(e);
        if (a === 'mark') return manualMark(e.id);
        if (a === 'del') return removeEmployee(e);
        const st = await import('./staff.js'); (a === 'pen' ? st.penaltySheet : st.leaveSheet)(e.id);
      });
    }
  });
}
function removeEmployee(e) {
  open(`<h3>Xodimni o'chirish</h3><div style="font-size:14px;line-height:1.5"><b>${esc(e.name)}</b> xodimlar ro'yxatidan olib tashlanadi. Tarixi (davomat, jarima, maosh) saqlanib qoladi.</div>${foot("O'chirish", 'd')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
      try { await saveEmployees((store.state.hrEmployees || []).filter(x => x.id !== e.id)); close(); toast("O'chirildi"); go('/hr', true); } catch (err) { toast(err.message, true); b.disabled = false; } };
  });
}

// ── J-HRImpersonate: kabinetiga kirish (4 soat) ────────────────────────────
export function impersonate(e) {
  open(`<h3>Kabinetiga kirish</h3><div style="font-size:14px;line-height:1.5"><b>${esc(e.name)}</b> kabinetiga 4 soatga kirasiz. Tepada «Adminga qaytish» paneli turadi. Kirish sessiyalarda qayd etiladi, u yerda parol va sessiyalarni o'zgartirib bo'lmaydi.</div>${foot('Kirish')}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
      try { const r = await api('/api/auth/impersonate', { method: 'POST', body: { login: e.login } });
        localStorage.setItem('jm_admin_token', localStorage.getItem('mv_token') || ''); localStorage.setItem('jm_admin_user', localStorage.getItem('mv_currentUser') || '');
        setSession(r.token, r.user); close(); location.hash = '#/'; location.reload();
      } catch (err) { toast(err.message, true); b.disabled = false; } };
  });
}
export function impersonationBar() {
  const t = localStorage.getItem('jm_admin_token'); if (!t || !store.impersonatedBy) { if (t && !store.impersonatedBy) { localStorage.removeItem('jm_admin_token'); localStorage.removeItem('jm_admin_user'); } return; }
  if (document.getElementById('impbar')) return;
  const bar = document.createElement('div'); bar.id = 'impbar';
  bar.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(env(safe-area-inset-top) + 6px);z-index:60;display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:16px;background:#16233B;color:#fff;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(22,35,59,.3)';
  bar.innerHTML = `<span style="flex:1">${esc(store.user?.name || '')} kabineti</span><button type="button" style="background:#fff;color:#16233B;border-radius:10px;padding:6px 10px;font-weight:700">Adminga qaytish</button>`;
  bar.querySelector('button').onclick = async () => { try { await api('/api/auth/logout', { method: 'POST', body: {} }); } catch {} setSession(t, JSON.parse(localStorage.getItem('jm_admin_user') || 'null')); localStorage.removeItem('jm_admin_token'); localStorage.removeItem('jm_admin_user'); location.hash = '#/hr'; location.reload(); };
  document.body.appendChild(bar);
}

// ── J-HREmployeeEdit: xodim qo'shish / tahrir ──────────────────────────────
// Kanvas J-HREmployeeEdit: 1-karta — ism + lavozim chiplari; 2-karta — qatorlar (o'ngda qiymat), pastda «Saqlash»
const ROLE_CHIPS = [['sotuv-menejeri', 'Sotuv menejeri'], ['rop', 'ROP'], ['oqituvchi', 'Ustoz'], ['yordamchi', 'Yordamchi ustoz'], ['administrator', 'Qabulxona'], ['boshqaruvchi', 'Boshqaruvchi'], ['tozalovchi', 'Tozalovchi'], ['hr', 'HR'], ['marketolog', 'Marketolog']];
const CHIP_S = 'height:34px;padding:0 13px;font-size:13px';
const KVI = 'border:0;background:transparent;text-align:right;font:inherit;font-weight:700;color:#16233B;min-width:0;flex:1;outline:none;padding:0';
const kvRow = (label, inner, last = false) => `<div style="display:flex;align-items:center;gap:12px;min-height:52px;${last ? '' : 'border-bottom:1px solid rgba(22,35,59,.08)'}"><span style="font-size:14px;color:#33415C;flex:none">${esc(label)}</span>${inner}</div>`;
function empForm(e = {}) {
  const ls = [].concat(e.langs || e.lang || []);
  const role = e.role || 'sotuv-menejeri';
  // HR: imtiyozli (admin/boshqaruvchi/qabulxona) va himoyalangan (ROP/HR — HR_PROTECTED_TARGET) lavozimlar ko'rinmaydi
  const allowed = hrLimited() ? ROLE_CHIPS.filter(([k]) => !hrBlockedRole(k)) : ROLE_CHIPS;
  const chipsL = allowed.some(x => x[0] === role) || (hrLimited() && hrBlockedRole(role)) ? allowed : [...allowed, [role, roleL(role)]];
  return `${card(`<div class="fld"><label for="nm">Ism familiya</label><input class="inp" id="nm" value="${esc(e.name || '')}" placeholder="Ism familiya" autocomplete="name"></div>
      <div style="font-size:13px;font-weight:700;color:#33415C">Lavozim</div><input type="hidden" id="rl" value="${esc(role)}">
      <div class="chips" style="flex-wrap:wrap;flex:none">${chipsL.map(([k, l]) => `<button type="button" class="chip ${k === role ? 'on' : ''}" data-rl="${esc(k)}" style="${CHIP_S}">${esc(l)}</button>`).join('')}</div>`, '', 'gap:10px')}
    ${card(`${kvRow("Bo'lim", `<select id="dp" style="${KVI};appearance:none;-webkit-appearance:none;cursor:pointer;direction:rtl">${[['', '—'], ...DEPTS.map(d => [d, d])].map(([v, l]) => `<option value="${esc(v)}" ${v === (e.department || '') ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><span aria-hidden="true" style="font-size:11px;color:#16233B">▼</span>`)}
      <div id="ropRow" style="display:${loginRole(role) === 'sales_manager' ? 'block' : 'none'};padding:12px 0;border-bottom:1px solid rgba(22,35,59,.08)"><label for="rt" style="display:block;font-size:14px;color:#33415C;margin-bottom:8px">ROP jamoasi</label><select id="rt" class="inp" style="width:100%;font-size:14px;padding-right:30px"><option value="">— jamoasiz —</option></select><div style="font-size:12px;color:#4A5873;margin-top:6px">Faqat sotuv menejeri uchun · maosh va lidlar shu jamoaga bogʻlanadi</div></div>
      ${kvRow('Telefon', `<input id="ph" inputmode="tel" placeholder="+998" value="${esc(e.phone || '')}" style="${KVI}">`)}
      ${kvRow('Email', `<input id="em" type="email" placeholder="—" value="${esc(e.email || '')}" style="${KVI}">`)}
      <div style="padding:12px 0;border-bottom:1px solid rgba(22,35,59,.08)"><div style="font-size:14px;color:#33415C;margin-bottom:8px">Yo'nalishlar</div><div class="chips" style="flex-wrap:wrap;flex:none">${LANGS.map(([k, l]) => `<button type="button" class="chip ${ls.includes(k) ? 'on' : ''}" data-lg="${k}" style="${CHIP_S}">${l}</button>`).join('')}</div></div>
      ${kvRow(e.id ? 'Jinsi' : 'Jinsi *', `<select id="gd" aria-label="Jinsi" style="${KVI};appearance:none;-webkit-appearance:none;cursor:pointer;direction:rtl">${[['', 'Tanlang'], ['erkak', 'Erkak'], ['ayol', 'Ayol']].map(([v, l]) => `<option value="${v}" ${v === genderKey(e.gender) ? 'selected' : ''}>${l}</option>`).join('')}</select><span aria-hidden="true" style="font-size:11px;color:#16233B">▼</span>`)}
      ${kvRow(e.id ? "Tug'ilgan sana" : "Tug'ilgan sana *", `<span style="margin-left:auto;display:flex;justify-content:flex-end;min-width:0"><input id="bd" type="date" aria-label="Tug'ilgan sana" max="${iso()}" value="${esc(e.birthDate || '')}" style="${KVI};flex:none;width:auto"></span>`)}
      ${kvRow('Login', `<input id="lg" readonly tabindex="-1" placeholder="telefon raqami" value="${esc(phoneLogin(e.phone) || e.login || '')}" style="${KVI}">`)}
      ${kvRow(e.id ? 'Yangi parol' : 'Parol', `<input id="pw" ${e.id ? 'type="password" placeholder="boʻsh — eski parol"' : 'type="text" placeholder="oxirgi 4 raqam"'} autocomplete="new-password" spellcheck="false" style="${KVI}">`, !e.id)}
      ${e.id ? kvRow('Nofaol (ishdan ketgan)', `<input type="checkbox" id="in" ${e.status === 'inactive' ? 'checked' : ''} style="width:20px;height:20px;margin-left:auto">`, true) : ''}`, '', 'padding:4px 18px')}
    ${card(`<div style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span style="font-size:13px;font-weight:700;color:#33415C">Avatar</span><div class="chips" style="flex:none">${[['m', 'Yigitlar'], ['f', 'Qizlar']].map(([k, l]) => `<button type="button" class="chip" data-avs="${k}" style="${CHIP_S}">${l}</button>`).join('')}</div></div><div id="avs" style="display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:10px;justify-items:center"></div>`, '', 'gap:10px')}`;
}
const AVS = { m: ['m01', 'm02', 'm03', 'm04', 'm05', 'm06', 'm07', 'm08', 'm09'], f: ['f01', 'f02', 'f03', 'f04', 'f05', 'f06', 'f07', 'f08', 'f09'] };
const genderKey = g => /^(ayol|female|f$|woman)/i.test(String(g || '')) ? 'ayol' : /^(erkak|male|m$|man)/i.test(String(g || '')) ? 'erkak' : '';
function empMount(el, e) {
  el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => b.classList.toggle('on'));
  el.querySelectorAll('[data-rl]').forEach(b => b.onclick = () => { el.querySelectorAll('[data-rl]').forEach(x => x.classList.toggle('on', x === b)); el.querySelector('#rl').value = b.dataset.rl; el.querySelector('#ropRow').style.display = loginRole(b.dataset.rl) === 'sales_manager' ? 'block' : 'none'; });
  // Rahbar qarori: login = telefon; yangi xodim paroli avtomatik — telefonning oxirgi 4 raqami (o'zgartirsa bo'ladi)
  let pwTouched = false; el.querySelector('#pw').addEventListener('input', () => { pwTouched = true; });
  const onPhone = () => { el.querySelector('#lg').value = phoneLogin(el.querySelector('#ph').value) || (e.id ? e.login || '' : ''); if (!e.id && !pwTouched) el.querySelector('#pw').value = last4(el.querySelector('#ph').value); };
  el.querySelector('#ph').addEventListener('input', onPhone); if (!e.id) onPhone();
  // ROP jamoasi: faol ROP'lar serverdan; tahrirda joriy jamoa tanlangan
  let teamCur = '';
  api(`/api/v2/hr/rop-teams${e.id ? `?employeeId=${encodeURIComponent(e.id)}` : ''}`).then(d => {
    teamCur = d.current || ''; const sel = el.querySelector('#rt'); if (!sel) return;
    sel.innerHTML = `<option value="">— jamoasiz —</option>${(d.options || []).map(o => `<option value="${esc(o.id)}" ${o.id === teamCur ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}`;
  }).catch(() => {});
  // Avatar: faqat yangi jamoa to'plami, jinsga mos tab oldindan, tanlangani ramkada
  const avCur = /^\/images\/team\/v2\/([mf]\d\d)\.webp$/.exec(String(e.avatar || ''))?.[1] || '';
  let avSex = avCur ? avCur[0] : genderKey(e.gender) === 'ayol' ? 'f' : 'm', avSel = avCur || (e.id ? '' : `${avSex}01`), avPicked = !!avCur;
  const paintAv = () => {
    el.querySelectorAll('[data-avs]').forEach(b => b.classList.toggle('on', b.dataset.avs === avSex));
    el.querySelector('#avs').innerHTML = (AVS[avSex] || []).map((n, i) => `<button type="button" data-av="${n}" aria-label="Avatar: ${avSex === 'm' ? 'Yigit' : 'Qiz'} ${i + 1}" aria-pressed="${n === avSel}" style="width:54px;height:54px;border-radius:27px;padding:0;${n === avSel ? 'box-shadow:0 0 0 3px #fff,0 0 0 5px #27519F' : 'box-shadow:0 2px 8px rgba(22,35,59,.12)'}"><img src="/images/team/v2/${n}.webp" alt="" loading="lazy" style="width:54px;height:54px;border-radius:27px;object-fit:cover;display:block"></button>`).join('');
    el.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { avSel = b.dataset.av; avPicked = true; paintAv(); });
  };
  el.querySelectorAll('[data-avs]').forEach(b => b.onclick = () => { avSex = b.dataset.avs; if (!avPicked && !e.id) avSel = `${avSex}01`; paintAv(); });
  el.querySelector('#gd').addEventListener('change', ev => { if (avPicked) return; avSex = ev.target.value === 'ayol' ? 'f' : 'm'; if (!e.id) avSel = `${avSex}01`; paintAv(); });
  paintAv();
  el.querySelector('[data-ok]').onclick = async ev => {
    const v = s => el.querySelector(s)?.value.trim() || '';
    const name = v('#nm'), role = v('#rl'), pw = el.querySelector('#pw').value.trim();
    const newLogin = phoneLogin(v('#ph'));
    // Tahrirda parolsiz login o'zgarmaydi (eski login qoladi); yangi parol bilan — telefon raqamiga moslanadi
    const login = !e.id || pw ? newLogin : (e.login || newLogin);
    if (e.id && !pw && key9(e.login) && newLogin && key9(e.login) !== key9(newLogin)) return toast("Telefon o'zgardi — yangi parolni ham kiriting", true);
    const langs = [...el.querySelectorAll('[data-lg].on')].map(b => b.dataset.lg);
    if (hrLimited() && hrBlockedRole(role) && role !== e.role) return toast('HR bu lavozimni bera olmaydi', true);
    if (hrLimited() && RM().isPrivilegedRole?.(role)) return toast('HR bu lavozimni bera olmaydi', true);
    if (!name) return toast('Ism familiyani kiriting', true); if (!langs.length) return toast("Kamida bitta yo'nalishni tanlang", true);
    const gender = v('#gd'), birthDate = v('#bd');
    // Rahbar qarori: yangi xodimda parol, jins va tug'ilgan sana majburiy (server ham tekshiradi)
    if (!e.id && !gender) return toast('Jinsi tanlanishi shart', true);
    if (!e.id && !birthDate) return toast("Tug'ilgan sana kiritilishi shart", true);
    if (!login) return toast("Telefon raqamini to'liq kiriting", true);
    if (!e.id && !pw) return toast('Parol kiritilishi shart', true); if (pw && pw.length < 4) return toast("Parol kamida 4 ta belgi bo'lishi kerak", true);
    const list = store.state.hrEmployees || [];
    if (list.some(x => x.id !== e.id && (x.login === login || phoneLogin(x.phone) === login))) return toast('Bu login allaqachon mavjud', true);
    const [first, ...rest] = name.split(' ');
    const next = { ...e, id: e.id || 'hr' + Date.now(), name, firstName: e.firstName || first, lastName: e.lastName || rest.join(' '), role, department: v('#dp'), phone: v('#ph'), email: v('#em'), login, langs, lang: langs[0], gender: gender || e.gender || '', birthDate: birthDate || e.birthDate || '', status: el.querySelector('#in')?.checked ? 'inactive' : 'active', joinDate: e.joinDate || iso(), startDate: e.startDate || iso(), ...(avSel ? { avatar: `/images/team/v2/${avSel}.webp` } : {}) };
    const ropId = loginRole(role) === 'sales_manager' ? (el.querySelector('#rt')?.value || '') : '';
    const b = ev.currentTarget; b.disabled = true;
    try {
      // Desktop bilan bir xil: yangi → create (HR yozuvi + login birga), parol bilan → reset,
      // parolsiz tahrir → sync-roles (ism/rol login hisobida ham yangilanadi). Xato yashirilmaydi.
      const lr = loginRole(role); const smId = lr === 'sales_manager' ? next.id : '';
      if (!e.id) await api('/api/auth/create-user', { method: 'POST', body: { name, login, operation: 'create', employee: next, password: pw, role: lr, salesManagerId: smId } });
      else if (pw) await api('/api/auth/create-user', { method: 'POST', body: { name, login, operation: 'reset', employeeId: e.id, previousLogin: e.login || '', password: pw, role: lr, salesManagerId: smId } });
      else if (e.login && login !== e.login) throw new Error("Login o'zgarsa yangi parol ham kiriting");
      else if (e.login && (role !== e.role || name !== e.name)) await api('/api/auth/sync-roles', { method: 'POST', body: { entries: [{ login: e.login, name, role: lr, salesManagerId: smId }] } });
      await saveEmployees(e.id ? list.map(x => x.id === e.id ? next : x) : [...list, next]);
      const warn = [];
      if (e.id && next.avatar && next.avatar !== e.avatar) await api(`/api/v2/hr/staff/${encodeURIComponent(next.id)}/avatar`, { method: 'PUT', body: { avatar: next.avatar } }).catch(err => warn.push(err.message));
      if (ropId !== teamCur && (ropId || teamCur)) await api(`/api/v2/hr/staff/${encodeURIComponent(next.id)}/team`, { method: 'PUT', body: { ropId } }).catch(err => warn.push(err.message));
      if (warn.length) toast(warn.join('; '), true); else toast('Saqlandi'); go(`/hr/emp/${encodeURIComponent(next.id)}`, true);
    } catch (err) { toast(err.message, true); b.disabled = false; }
  };
}
route('/hr/emp/new', async () => !canEditRoster() ? '/hr' : ({ nobar: true, html: `${subhead("Qo'shish / tahrir", 'Xodim', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}${empForm()}${btn('Saqlash', '', 'p', 'data-ok')}`, mount: el => empMount(el, {}) }));
route('/hr/emp/:id/edit', async ({ id }) => {
  if (!canEditRoster()) return '/hr/emp/' + encodeURIComponent(id);
  const e = (store.state.hrEmployees || []).find(x => x.id === id); if (!e) return '/hr';
  if (!canTouch(e)) return '/hr/emp/' + encodeURIComponent(id);
  return { nobar: true, html: `${subhead("Qo'shish / tahrir", 'Xodim', iconbtn('bell', 'Bildirishnomalar', '#/notif'))}${empForm(e)}${btn('Saqlash', '', 'p', 'data-ok')}`, mount: el => empMount(el, e) };
});

// ── J-HRFaceSettings: bino, radius, IP, bosh burish ────────────────────────
route('/hr/face-settings', async () => {
  const d = await api('/api/face-attendance/settings'); const st = d.settings || {}; const o = st.office || st;
  const tog = on => `<span aria-hidden="true" data-tgv style="width:50px;height:30px;border-radius:15px;background:${on ? C.ok : 'rgba(22,35,59,.2)'};position:relative;flex-shrink:0"><span style="position:absolute;${on ? 'right' : 'left'}:3px;top:3px;width:24px;height:24px;border-radius:12px;background:#fff"></span></span>`;
  const turn = st.checkTurnDirection !== false;
  return { nobar: true, html: `${backhead('Davomat sozlamalari')}
    <div class="seg" role="tablist"><button type="button" role="tab" class="on" aria-selected="true">Bino</button><button type="button" role="tab" data-tabx aria-selected="false">Xodimlar</button></div>
    ${card(`<h2 style="margin:0;font-size:16px;font-weight:700">Mavr binosi (lokatsiya)</h2>${ifield('Nomi', '', 'id="nm"', o.name || 'Mavr binosi')}
      <div style="display:flex;gap:10px"><div style="flex:1 1 0;min-width:0">${ifield('Kenglik (lat)', '', 'id="la" inputmode="decimal"', o.lat ?? '')}</div><div style="flex:1 1 0;min-width:0">${ifield('Uzunlik (lng)', '', 'id="ln" inputmode="decimal"', o.lng ?? '')}</div></div>${ifield('Radius (metr)', '', 'id="rd" type="number"', o.radius ?? 150)}
      ${btn('Hozirgi joyimni bino deb olish', 'flag', 'p', 'data-geo')}<div style="display:flex;justify-content:space-between;gap:8px"><a data-map target="_blank" rel="noopener" href="https://maps.google.com/?q=${esc(o.lat || '')},${esc(o.lng || '')}" style="font-size:13px;font-weight:700">Xaritada ko'rish</a><button type="button" data-link style="font-size:13px;font-weight:700;color:${C.brand}">Xodimlar uchun havola</button></div>`, '', 'gap:12px;border-radius:24px;padding:14px')}
    ${card(`${ifield('Ofis IP manzillari (ixtiyoriy)', '', `id="ip" placeholder="kompyuterdan belgilash uchun · Sizning IP: ${esc(d.yourIp || '—')}"`, (st.officeIps || []).join(' '))}
      <button type="button" data-tr aria-pressed="${turn}" role="switch" aria-checked="${turn}" style="display:flex;align-items:center;gap:12px;padding:10px 0;color:${C.navy};text-align:left;width:100%">${tile('eye', C.brand, T.brand, 34)}<span style="flex:1;min-width:0;font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Bosh aynan ko'rsatilgan tomonga burilsin</span>${tog(turn)}</button><input type="checkbox" id="tr" ${turn ? 'checked' : ''} hidden>`, '', 'gap:12px;border-radius:24px;padding:14px')}
    ${btn('Saqlash', 'check', 'p', 'data-ok')}`,
    mount(el) {
      el.querySelector('[data-tabx]').onclick = () => go('/hr/faces', true);
      el.querySelector('[data-tr]').onclick = e => { const cb = el.querySelector('#tr'); cb.checked = !cb.checked; const b = e.currentTarget; b.setAttribute('aria-checked', cb.checked); b.querySelector('[data-tgv]').outerHTML = tog(cb.checked); };
      el.querySelector('[data-geo]').onclick = () => { if (!navigator.geolocation) return toast("Joylashuv aniqlanmadi", true);
        navigator.geolocation.getCurrentPosition(p => { el.querySelector('#la').value = p.coords.latitude.toFixed(6); el.querySelector('#ln').value = p.coords.longitude.toFixed(6); toast(`Aniqlik: ±${Math.round(p.coords.accuracy)} m`); }, err => toast(err.message, true), { enableHighAccuracy: true, timeout: 15000 }); };
      el.querySelector('[data-ok]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
        const office = { name: el.querySelector('#nm').value.trim(), lat: Number(el.querySelector('#la').value), lng: Number(el.querySelector('#ln').value), radius: Number(el.querySelector('#rd').value) || 150 };
        try { await api('/api/face-attendance/settings', { method: 'PUT', body: { settings: { ...st, office, officeIps: el.querySelector('#ip').value.split(/[\s,]+/).filter(Boolean), checkTurnDirection: el.querySelector('#tr').checked } } }); toast('Saqlandi'); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; } };
      el.querySelector('[data-link]').onclick = () => faceLink();
    } };
});

// ── J-HRFacePhoto: yuz namunasini ko'rish va qaror ─────────────────────────
export async function facePhoto(f) {
  if (!f) return;
  const ids = [].concat(f.photoIds || (f.photoId ? [f.photoId] : []));
  const nm = f.name || f.employeeName || 'Xodim';
  const pend = (f.state || f.status) === 'pending';
  open(`<h3>${esc(nm)} — yuz namunasi</h3><div style="font-size:13px;color:${C.muted}">${ids.length} ta rasm · ${dateLabel(f.updatedAt || f.createdAt)}</div><div class="grid2" data-ph>${ids.map(() => '<div class="skel" style="aspect-ratio:3/4;border-radius:16px"></div>').join('') || `<div class="empty">Rasm yo'q</div>`}</div>
    ${pend ? `<div class="grid2">${btn('Rad etish', 'x', 'd', 'data-no')}${btn('Tasdiqlash', 'check', 'p', 'data-ok')}</div>` : `<div class="grid2">${btn('Yopish', '', 's', 'data-x')}<div></div></div>`}`, async (s, close) => {
    const rv = async (decision, b) => { b.disabled = true; try { await api(`/api/face-attendance/faces/${encodeURIComponent(f.id)}/review`, { method: 'POST', body: { decision } }); close(); toast(decision === 'approve' ? 'Tasdiqlandi' : 'Rad etildi'); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; } };
    s.querySelector('[data-ok]') && (s.querySelector('[data-ok]').onclick = ev => rv('approve', ev.currentTarget)); s.querySelector('[data-no]') && (s.querySelector('[data-no]').onclick = ev => rv('reject', ev.currentTarget));
    const urls = await Promise.all(ids.map(id => api(`/api/face-attendance/photos/${encodeURIComponent(id)}`, { raw: true }).then(r => r.blob()).then(b => URL.createObjectURL(b)).catch(() => '')));
    if (ids.length) s.querySelector('[data-ph]').innerHTML = urls.map(u => u ? `<img src="${u}" alt="Yuz namunasi" style="width:100%;aspect-ratio:3/4;object-fit:cover;border-radius:16px">` : `<div class="empty">Rasm yo'q</div>`).join('');
  });
}

// ── J-HRFaceLink ───────────────────────────────────────────────────────────
export function faceLink() {
  const url = location.origin + '/davomat';
  sheet(`<h3>Xodimlar uchun sahifa</h3>${card(`<div style="display:flex;align-items:center;gap:10px">${tile('fingerprint', C.brand, T.brand, 40)}<div><b style="word-break:break-all">${esc(url.replace(/^https?:\/\//, ''))}</b><div style="font-size:12px;color:${C.muted}">CRM login/parol bilan kiriladi</div></div></div>`)}
    <div style="font-size:13.5px;line-height:1.5;color:${C.muted}">Xodim telefonida ochadi → yuzini ro'yxatdan o'tkazadi → siz tasdiqlaysiz → har kuni Keldim / Tushlik / Ketdim.</div>${btn('Havolani nusxalash', 'send', 'p', 'data-ok')}`, {
    onMount: (s, close) => s.querySelector('[data-ok]').onclick = async () => { try { await navigator.clipboard.writeText(url); } catch {} close(); toast('Havola nusxalandi'); }
  });
}

// ── J-HRManualMark ─────────────────────────────────────────────────────────
export function manualMark(empId = '') {
  const es = (store.state.hrEmployees || []).filter(e => e.status !== 'inactive');
  const now = tk(); const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  open(`<h3>Qo'lda belgi qo'yish</h3>${select('Xodim', es.map(e => [e.id, e.name]), empId || es[0]?.id || '', 'id="em"')}<div class="grid2">${field('Sana', `id="dt" type="date" value="${iso()}" max="${iso()}"`)}${field('Vaqt', `id="tm" type="time" value="${hm}"`)}</div>
    ${select('Belgi turi', [['in', 'Keldim'], ['break', 'Tushlikka chiqdim'], ['out', 'Ketdim']], 'in', 'id="kd"')}${area('Izoh', 'id="nt" rows="2" placeholder="Sababi: telefoni ishlamadi"')}${foot()}<div style="font-size:12px;color:${C.muted};text-align:center">Jurnalda «qo'lda» deb ko'rinadi</div>`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async ev => { const note = s.querySelector('#nt').value.trim(); if (!note) return toast('Sababini yozing', true); const b = ev.currentTarget; b.disabled = true;
      try { await api('/api/face-attendance/manual', { method: 'POST', body: { employeeId: s.querySelector('#em').value, date: s.querySelector('#dt').value, time: s.querySelector('#tm').value, kind: s.querySelector('#kd').value, note } }); close(); toast('Belgi qo\'yildi'); refresh(); }
      catch (err) { toast(err.message, true); b.disabled = false; } };
  });
}

// ── J-HRLeaveDecision ──────────────────────────────────────────────────────
export function leaveDecision(r, kinds = {}) {
  open(`<h3>Ruxsat so'rovi</h3>${card(kv('Xodim', r.employeeName || '—') + kv('Turi', kinds[r.kind] || r.kind || '—') + kv('Sana', `${dateLabel(r.from)}${r.to && r.to !== r.from ? ' → ' + dateLabel(r.to) : ''}`) + (r.fromTime ? kv('Vaqt', `${r.fromTime}–${r.toTime || ''}`) : '') + kv('Sabab', r.reason || '—'), '', 'gap:6px')}
    ${area('Izoh', 'id="nt" rows="2"')}<div class="grid2">${btn('Rad etish', 'x', 'd', 'data-no')}${btn('Tasdiqlash', 'check', 'p', 'data-ok')}</div>`, (s, close) => {
    const act = async (a, b) => { b.disabled = true; try { await api(`/api/leaves/${encodeURIComponent(r.id)}/${a}`, { method: 'POST', body: { note: s.querySelector('#nt').value.trim(), reason: s.querySelector('#nt').value.trim() } }); close(); toast(a === 'approve' ? 'Tasdiqlandi' : 'Rad etildi'); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; } };
    s.querySelector('[data-ok]').onclick = ev => act('approve', ev.currentTarget); s.querySelector('[data-no]').onclick = ev => act('reject', ev.currentTarget);
  });
}

// ── J-HRCandidate ──────────────────────────────────────────────────────────
export function candidateSheet(c, stages) {
  const tel = String(c.phone || '').replace(/[^\d+]/g, '');
  open(`<h3>${esc(c.name || 'Kandidat')}</h3>${card(kv('Vakansiya', c.vacancy || c.position || '—') + kv('Telefon', phoneMask(c.phone)) + (c.address || c.region ? kv('Manzil', c.address || c.region) : '') + (c.birthYear || c.age ? kv("Tug'ilgan yil", c.birthYear || c.age) : '') + kv('Kelgan sana', dateLabel(c.createdAt)) + (c.experience ? kv('Tajriba', c.experience) : ''), '', 'gap:6px')}
    <a class="btn s" href="tel:${esc(tel)}">${svg('phone', 18)}Qo'ng'iroq</a>${select('Bosqich', stages.map(s => [s.id, s.label]), c.status || c.stage, 'id="sg"')}${area('Izoh', 'id="nt" rows="3"', c.note || '')}${foot()}`, (s, close) => {
    s.querySelector('[data-ok]').onclick = async ev => { const b = ev.currentTarget; b.disabled = true;
      try { await api(`/api/hr/candidates/${encodeURIComponent(c.id)}`, { method: 'PATCH', body: { status: s.querySelector('#sg').value, note: s.querySelector('#nt').value } }); close(); toast('Saqlandi'); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; } };
  });
}
export { go };
