// Yakuniy oynalar: J-AppDars, AppNotify, AppStats, AppLogin, AdminHome2, Forgot, ProfileActivity, ProfileNotifs, TargetDaily
import { route, store, api, esc, toast, sheet, go, dateLabel, iso, monthKey, fmt } from '../core.js';
import { tophead, backhead, card, sect, row, pill, kpi, grid, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, bar } from '../ui.js';

const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const foot = (ok = 'Saqlash') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, 'check', 'p', 'data-ok')}</div>`;
// Kanvasdagi sheet sarlavhasi: nom + o'ngda X (Yopish) tugmasi
const xhead = title => `<div style="display:flex;align-items:flex-start;gap:10px"><h2 class="h" style="flex:1;min-width:0;margin:0;font-size:21px;font-weight:700;color:${C.navy}">${esc(title)}</h2><button type="button" data-x aria-label="Yopish" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.07);color:${C.navy};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg('x', 18)}</button></div>`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }

// ── Mobil ilova: J-AppDars / AppNotify / AppStats ──────────────────────────
const SCREENS = [['notify', 'Bildirishnomalar'], ['home', 'Asosiy oyna'], ['dars', 'Dars'], ['res', 'Resurslar'], ['chat', 'Muloqot'], ['prof', 'Mening profilim']];
const APP_URL = 'https://mavr-app-production.up.railway.app';
const MLANGS = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['pmt', 'PMT']];
const note = t => `<div style="font-size:12.5px;color:${C.muted};text-align:center;line-height:1.5">${esc(t)}</div>`;
route('/appadmin', async ({ q }) => {
  const top = q.v === 'stats' ? 'stats' : 'edit'; const tab = q.t || 'home'; const lang = q.l || 'english'; const sub = q.s || '';
  const mc = store.state.mobileContent || {};
  const courses = (mc.courses || []).filter(c => (c.lang || 'english') === lang); const cids = new Set(courses.map(c => c.id));
  const lessons = (mc.lessons || []).filter(l => !l.courseId || cids.has(l.courseId)).slice().sort((a, b) => (a.order || a.number || 0) - (b.order || b.number || 0));
  const kinds = [['main', 'Asosiy dars'], ['bonus', 'Bonus darslar'], ['exam', 'Imtihonlar']]; const kd = q.k || 'main';
  let body = '';
  if (top === 'stats') {
    const v = (mc.videos || []).length, d = (mc.documents || []).length, p = (mc.documents || []).filter(x => /\.(ppt|pptx)$/i.test(x.fileUrl || '')).length, t = (mc.documents || []).filter(x => x.type === 'textbook').length;
    body = `${grid([kpi(v, 'Videodarslar', C.vio, 'eye', T.vio), kpi(d, 'PDF va hujjatlar', C.brand, 'file'), kpi(t, 'Darsliklar', C.ok, 'book', T.ok)], 3)}
      <div class="lbl">Kontent</div>
      ${card(sect('Kontent taqsimoti') + `<div class="tbl"><div class="tr th" style="grid-template-columns:1fr 60px"><span>Tur</span><span style="text-align:right">Soni</span></div>${[['Videodarslar', v], ['PDF va hujjatlar', d - p], ['Prezentatsiyalar', p], ['Darsliklar', t]].map(([a, b]) => `<div class="tr" style="grid-template-columns:1fr 60px"><span>${a}</span><b style="text-align:right">${b}</b></div>`).join('')}<div class="tr" style="grid-template-columns:1fr 60px"><b>Jami</b><b style="text-align:right">${v + d}</b></div></div>`)}`;
  } else if (tab === 'dars') {
    const list = lessons.filter(l => (l.kind || l.type || 'main') === kd || (kd === 'main' && !['bonus', 'exam'].includes(l.kind || l.type)));
    body = `<div class="chips" style="flex:none">${kinds.map(([k, l]) => `<button type="button" class="chip ${k === kd ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
      ${courses.length ? `<div style="font-size:12.5px;color:${C.muted}">Kurslar: ${esc(courses.map(c => c.name || c.title).join(', '))}</div>` : ''}
      ${list.length ? card(list.slice(0, 120).map((l, i) => row(tile('book', C.brand, T.brand, 36), `${l.number || l.order || i + 1}-dars · ${l.title || l.name || ''}`, [l.videoUrl || l.video ? 'Video' : '', l.pdfUrl || l.pdf ? 'PDF' : '', (l.tasks || l.homework) ? 'vazifa' : ''].filter(Boolean).join(' · ') || "Kontent qo'shilmagan", chev(), '', `data-ls="${esc(l.id || i)}"`)).join(''), 'tight') : empty("Bu bo'limda dars yo'q", 'rocket')}
      ${note("Dars tarkibini to'liq tahrirlash (konspekt, lug'at, mashqlar) — CRM kompyuter versiyasida")}`;
  } else if (tab === 'notify') {
    body = card(sect("E'lon yuborish") + field('Sarlavha', 'id="ttl" value="Mavr"') + area('Xabar', 'id="msg" rows="3" placeholder="Ertaga 10:00 da oylik imtihon. Tayyorlanib keling!"') + select('Kimga', [['all', "Barcha o'quvchilar"], ['english', "Barcha o'quvchilar (Ingliz tili)"], ['pmt', "Barcha o'quvchilar (PMT)"], ['russian', "Barcha o'quvchilar (Rus tili)"]], lang, 'id="aud"') + btn('Yuborish', 'send', 'p', 'data-push'), '', 'gap:10px');
  } else if (tab === 'home') {
    const prods = mc.shopProducts || [];
    if (sub === 'shop') body = `${card(sect('Mavriyat Shop', `${prods.length} ta`) + (prods.length ? prods.map(p => row(tile('box', C.warn, T.warn, 36), p.name || p.title || 'Mahsulot', [p.category, p.price != null ? fmt(p.price) + " so'm" : ''].filter(Boolean).join(' · '))).join('') : `<div style="font-size:13px;color:${C.muted}">Mahsulotlar yo'q</div>`), 'tight')}${note("Mahsulot qo'shish va narxlarni o'zgartirish — CRM kompyuter versiyasida (Mobil ilova → Asosiy oyna → Mavriyat Shop)")}`;
    else if (sub === 'radio') body = `${card(sect('Radio') + `<div style="font-size:13.5px;color:${C.muted};line-height:1.5">Radio stansiyalari ro'yxati ilovaga biriktirilgan. Efir jadvali va izohlar CRM kompyuter versiyasida boshqariladi.</div>`)}`;
    else body = card(sect("Bosh sahifa bo'limlari") + row(tile('box', C.brand, T.brand, 40), 'Mavriyat Shop', 'Mahsulotlar, narxlar va kategoriyalar', chev(), '', 'data-sub="shop"') + row(tile('mic', C.vio, T.vio, 40), 'Radio', 'Barcha radio stansiyalar', chev(), '', 'data-sub="radio"'), 'tight');
  } else if (tab === 'res') {
    const vids = (mc.videos || []).filter(v => !v.lang || v.lang === lang), docs = (mc.documents || []).filter(d => !d.lang || d.lang === lang);
    body = `${card(sect('Videodarslar', `${vids.length} ta`) + (vids.slice(0, 30).map(v => row(tile('eye', C.vio, T.vio, 36), v.title || v.name || 'Video', v.category || '')).join('') || `<div style="font-size:13px;color:${C.muted}">Ma'lumot yo'q</div>`), 'tight')}
      ${card(sect('Hujjatlar va darsliklar', `${docs.length} ta`) + (docs.slice(0, 30).map(d => row(tile('file', C.brand, T.brand, 36), d.title || d.name || 'Hujjat', d.type || '')).join('') || `<div style="font-size:13px;color:${C.muted}">Ma'lumot yo'q</div>`), 'tight')}${note("Fayl yuklash — CRM kompyuter versiyasida")}`;
  } else if (tab === 'chat') {
    body = `${card(sect('Muloqot') + `<div style="font-size:13.5px;color:${C.muted};line-height:1.5">Guruh chatlari, sinfdoshlar suhbati va izohlar namuna o'quvchi orqali CRM kompyuter versiyasida ko'riladi.</div>`)}`;
  } else {
    body = empty("Mening profilim ekrani uchun tahrirlanadigan maydon yo'q", 'rocket');
  }
  return { html: `${tophead('Mobil ilova', top === 'stats' ? 'Mobil ilova statistikasi' : 'Mobil ilovani tahrirlash')}
    <div class="chips"><button type="button" class="chip ${top === 'edit' ? 'on' : ''}" data-v="edit">Mobil ilovani tahrirlash</button><button type="button" class="chip ${top === 'stats' ? 'on' : ''}" data-v="stats">Mobil ilova statistikasi</button><a class="chip" href="${APP_URL}" target="_blank" rel="noopener">Ilovani ko'rish</a></div>
    ${top === 'edit' ? `<div class="seg">${MLANGS.map(([k, l]) => `<button type="button" class="${k === lang ? 'on' : ''}" data-l="${k}">${l}</button>`).join('')}</div>
    <div class="chips">${SCREENS.map(([k, l]) => `<button type="button" class="chip ${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>` : ''}${body}`,
    mount(el) {
      const nav = p => go('/appadmin?' + new URLSearchParams({ v: top, t: tab, l: lang, ...p }), true);
      el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => nav({ v: b.dataset.v }));
      el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => nav({ l: b.dataset.l, s: sub }));
      el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => nav({ t: b.dataset.t }));
      el.querySelectorAll('[data-sub]').forEach(b => b.onclick = () => nav({ s: b.dataset.sub }));
      el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => nav({ k: b.dataset.k }));
      el.querySelectorAll('[data-ls]').forEach(b => b.onclick = () => { const l = lessons.find((x, i) => String(x.id || i) === b.dataset.ls) || {};
        sheet(`<h3>${esc(l.title || l.name || 'Dars')}</h3>${card(kv('Raqam', l.number || l.order || '—') + kv('Video', l.videoUrl || l.video ? 'Bor' : "Yo'q") + kv('PDF', l.pdfUrl || l.pdf ? 'Bor' : "Yo'q") + kv('Vazifa', (l.tasks || l.homework) ? 'Bor' : "Yo'q") + kv("So'zlar", (l.words || []).length), '', 'gap:6px')}${l.description ? `<div style="font-size:14px;line-height:1.5">${esc(l.description)}</div>` : ''}`); });
      el.querySelector('[data-push]') && (el.querySelector('[data-push]').onclick = async ev => { const body = el.querySelector('#msg').value.trim(); if (!body) return toast('Matnni yozing', true); const b = ev.currentTarget; b.disabled = true;
        try { await api('/api/state/notifications/manual', { method: 'POST', body: { title: el.querySelector('#ttl').value || 'Mavr', body, message: body, audience: el.querySelector('#aud').value } }); toast("E'lon yuborildi"); el.querySelector('#msg').value = ''; } catch (e) { toast(e.message, true); } b.disabled = false; });
    } };
});

// ── J-AppLogin: o'quvchini platformaga qo'shish (login/parol + kurs) ───────
// Rahbar qarori: sotuv menejeri (o'z o'quvchisi), ROP (jamoasi), admin/qabulxona — PUT /api/students/:id/app-login.
// Parol faqat shu oynada, saqlangandan keyin BIR MARTA ko'rsatiladi (o'quvchiga aytish uchun) — keyin hech qayerda yo'q.
export function appLogin(id, name = '') {
  const list = store.state.students || []; const s = list.find(x => x.id === id) || { id, name };
  const mc = store.state.mobileContent || {}; const courses = (mc.courses || []).filter(c => !s.subject || (c.lang || 'english') === s.subject);
  const cur = (mc.courses || []).find(c => c.id === s.platformCourseId);
  const digits = String(s.phone || '').replace(/\D/g, '');
  const sugLogin = digits.length >= 9 ? '+998' + digits.slice(-9) : '';
  open(`<h3>Ilovaga kirish</h3><div style="font-size:12px;font-weight:700;letter-spacing:.04em;color:${C.muted}">TALABA</div>
    ${card(`<div style="display:flex;align-items:center;gap:12px">${avatar(s.name || name || "O'quvchi", 48)}<div style="flex:1;min-width:0"><b style="font-size:16px">${esc(s.name || name || "O'quvchi")}</b><div data-sub style="font-size:12.5px;color:${C.muted}">${esc([s.serialCode || s.code ? 'ID ' + (s.serialCode || s.code) : ''].filter(Boolean).join(' · ') || '…')}</div></div></div>`)}
    <div data-st style="font-size:13px;color:${C.muted}">${s.login ? `Login berildi ✓ · ${esc(s.login)}` : 'Login hali berilmagan'}</div>
    <div class="sect"><h2>Guruhlar</h2></div><div data-grs>${card(`<div style="font-size:13px;color:${C.muted}">Yuklanmoqda…</div>`)}</div>
    <div class="sect"><h2>Platformaga qo'shish</h2></div><div style="font-size:13px;color:${C.muted}">Hozirgi kurs: ${esc(cur?.name || cur?.title || '—')}</div>
    ${courses.length ? select('Kursni tanlang', [['', '—'], ...courses.map(c => [c.id, c.name || c.title])], s.platformCourseId || courses[0]?.id || '', 'id="cr"') : ''}${field('Login (ilovaga kirish uchun)', 'id="lg" autocapitalize="none" autocomplete="off"', s.login || sugLogin)}${field('Parol', `id="pw" type="text" autocomplete="off" placeholder="${s.login ? "bo'sh qoldirsangiz o'zgarmaydi" : 'kamida 4 belgi'}"`, s.login ? '' : digits.slice(-4))}${foot()}`, (sh, close) => {
    api(`/api/students/${encodeURIComponent(id)}/app-login`).then(st => {
      const lg = sh.querySelector('#lg'), pw = sh.querySelector('#pw'), stEl = sh.querySelector('[data-st]');
      if (st.login) { if (stEl) stEl.textContent = `Login berildi ✓ · ${st.login}`; if (lg && !lg.value) lg.value = st.login; if (pw && st.hasAppPassword && pw.value === digits.slice(-4) && !s.login) { pw.value = ''; pw.placeholder = "bo'sh qoldirsangiz o'zgarmaydi"; } }
      else if (lg && !lg.value && st.suggestion?.login) lg.value = st.suggestion.login;
      sh.dataset.hasPw = st.hasAppPassword ? '1' : '';
      // Bir bosishda parolni standartga qaytarish (login — telefon, parol — oxirgi 4 raqam)
      if (st.login && !sh.querySelector('[data-reset]')) {
        sh.querySelector('[data-ok]')?.insertAdjacentHTML('beforebegin', `<button type="button" data-reset style="height:48px;border-radius:14px;border:1px solid rgba(39,81,159,.35);background:#fff;color:#27519F;font-weight:700;width:100%">🔑 Parolni tiklash</button>`);
        const rb = sh.querySelector('[data-reset]');
        rb.onclick = async () => {
          rb.disabled = true;
          try {
            const r = await api(`/api/students/${encodeURIComponent(id)}/app-login/reset`, { method: 'POST', body: {} });
            sh.querySelector('[data-pw]')?.remove();
            rb.insertAdjacentHTML('afterend', `<div data-pw style="padding:12px;border-radius:14px;background:rgba(21,128,61,.10);color:#15803D;font-size:14px;line-height:1.5"><b>Parol tiklandi ✓</b><br>Login: <b>${esc(r.login)}</b><br>Parol: <b>telefonning oxirgi 4 raqami${digits.length >= 4 ? ' (' + esc(digits.slice(-4)) + ')' : ''}</b>${r.bot === 'sent' ? `<br><small style="color:${C.muted}">O'quvchiga botda ham yuborildi.</small>` : ''}</div>`);
            if (lg) lg.value = r.login;
            toast('Parol tiklandi');
          } catch (e) { toast(e.message, true); }
          rb.disabled = false;
        };
      }
    }).catch(() => {});
    api(`/api/students/${encodeURIComponent(id)}`).then(d => { const st = d.student || {}; const gs = (d.groups || []).filter(g => (g.memberships || []).some(m => m.status !== 'archived') || !(g.memberships || []).length);
      const lvl = gs[0]?.level || st.level || '';
      const subEl = sh.querySelector('[data-sub]'); if (subEl) subEl.textContent = [st.serialCode || st.code || s.serialCode || s.code ? 'ID ' + (st.serialCode || st.code || s.serialCode || s.code) : '', gs[0]?.name, lvl].filter(Boolean).join(' · ') || '—';
      const g = sh.querySelector('[data-grs]'); if (g) g.innerHTML = gs.length ? card(gs.map(x => row(tile('users', C.vio, T.vio, 36), x.name || 'Guruh', [x.teacher?.name || x.teacher, x.time].filter(Boolean).join(' · '))).join(''), 'tight') : card(`<div style="font-size:13px;color:${C.muted}">Guruhga biriktirilmagan</div>`);
    }).catch(() => { const g = sh.querySelector('[data-grs]'); if (g) g.innerHTML = card(`<div style="font-size:13px;color:${C.muted}">Ma'lumot yo'q</div>`); });
    sh.querySelector('[data-ok]').onclick = async ev => {
      const login = sh.querySelector('#lg').value.trim(), password = sh.querySelector('#pw').value.trim();
      if (!login) return toast('Login kiriting', true);
      const hasPw = sh.dataset.hasPw === '1' || !!s.hasAppPassword;
      if ((password || !hasPw) && password.length < 4) return toast("Parol kamida 4 ta belgi bo'lsin", true);
      const b = ev.currentTarget; b.disabled = true;
      const crEl = sh.querySelector('#cr');
      try {
        const r = await api(`/api/students/${encodeURIComponent(id)}/app-login`, { method: 'PUT', body: { login, ...(password ? { password } : {}), ...(crEl ? { platformCourseId: crEl.value || null } : {}) } });
        // Holatni PATCH /api/state'siz yangilaymiz (sotuv menejerida bulk saqlash huquqi yo'q)
        if (Array.isArray(store.state.students)) store.state.students = store.state.students.map(x => x.id === id ? { ...x, login: r.login, hasAppPassword: r.hasAppPassword, ...(crEl ? { platformCourseId: crEl.value || null } : {}) } : x);
        sh.querySelector('[data-pw]')?.remove();
        b.insertAdjacentHTML('beforebegin', `<div data-pw style="padding:12px;border-radius:14px;background:rgba(21,128,61,.10);color:#15803D;font-size:14px;line-height:1.5"><b>Login berildi ✓</b><br>Login: <b>${esc(r.login)}</b>${password ? `<br>Parol: <b>${esc(password)}</b><br><small style="color:${C.muted}">O'quvchiga hozir ayting — parol boshqa ko'rsatilmaydi.</small>` : ''}</div>`);
        sh.querySelector('#pw').value = ''; b.textContent = 'Yopish'; b.disabled = false; b.onclick = () => close();
        toast('Ilovaga kirish saqlandi');
      } catch (e) { toast(e.message, true); b.disabled = false; }
    };
  });
}

// ── J-AdminHome2: rahbariyat bosh sahifasining pastki qismi ────────────────
export function adminHome2() {
  const L = Object.values(store.state.leads || {}).flat();
  const ST = [['yangi-lidlar', 'Yangi lidlar'], ['boglanishga-urinilmoqda', "Urinilmoqda"], ['malumot-berildi', "Bog'lanildi"], ['level-testga-yozildi', 'Tashrifga yozildi'], ['kelmadi', 'Kelmadi'], ['test-topshirdi', 'Test topshirdi'], ['sinov-darsida', 'Sinov darsida'], ['tolov-jarayonida', "To'lov jarayonida"], ['tolov-yopildi', "To'lov yopildi"]];
  const cnt = id => L.filter(l => l.status === id).length; const mx = Math.max(1, ...ST.map(([id]) => cnt(id)));
  const mk = monthKey(); const prev = iso(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)).slice(0, 7);
  const won = m => L.filter(l => l.status === 'tolov-yopildi' && String(l.paymentClosedSurvey?.closedDate || l.closedDate || '').slice(0, 7) === m).length;
  const g = won(prev) ? Math.round((won(mk) - won(prev)) / won(prev) * 100) : (won(mk) ? 100 : 0);
  const att = store.state.mainAttendance || {}; const keys = Object.keys(att).filter(k => k.startsWith(mk)); const filled = keys.length ? Math.min(100, Math.round(keys.filter(k => Object.keys(att[k] || {}).length).length / keys.length * 100)) : 0;
  return `
    ${card(sect('Voronka', `Jami ${L.length} ta lid`, '#/sales/stats') + ST.map(([id, l]) => `<div style="display:flex;flex-direction:column;gap:3px"><div style="display:flex;justify-content:space-between;font-size:13px"><span>${l}</span><b>${cnt(id)}</b></div>${bar(cnt(id) / mx * 100, id === 'tolov-yopildi' ? C.ok : C.brand, 7)}</div>`).join('') + `<div style="display:flex;justify-content:space-between;font-size:13px;color:${C.muted}"><span>Sifatsiz lidlar (jami)</span><b>${cnt('sifatsiz-lidlar')}</b></div>`, '', 'gap:8px')}
    ${grid([kpi(`${g >= 0 ? '+' : ''}${g}%`, "O'sish ko'rsatkichi", g >= 0 ? C.ok : C.bad, 'chart', g >= 0 ? T.ok : T.bad), kpi(`${filled}%`, 'Davomat to\'ldirish', C.brand, 'check')])}
    ${card(sect("O'quvchilar o'sishi") + `<div style="font-size:13.5px;color:${C.muted}">Bu oy o'tgan oyga nisbatan · ${g >= 0 ? '+' : ''}${g}% ${g >= 0 ? "o'sdi" : 'kamaydi'}</div>` + sect('Vazifalar progressi') + `<div style="display:flex;justify-content:space-between;font-size:13px"><span>Davomat to'ldirish</span><b>${filled}%</b></div>${bar(filled, C.brand, 8)}`, '', 'gap:8px')}`;
}

// ── J-Forgot ───────────────────────────────────────────────────────────────
export function forgot() {
  sheet(`<div style="text-align:center;display:flex;flex-direction:column;gap:10px;align-items:center"><div style="width:72px;height:72px;border-radius:36px;background:${T.brand};color:${C.brand};display:grid;place-items:center">${svg('lock', 34)}</div><h3 style="margin:0">Kirish ma'lumotlari yo'qmi?</h3>
    <div style="font-size:14px;line-height:1.5;color:${C.muted}">CRM'da parolni faqat admin tiklaydi. Admin bilan bog'laning — u HR bo'limida yangi parol beradi.</div></div>
    <a class="btn p" href="https://t.me/mavr_support" target="_blank" rel="noopener">${svg('send', 18)}Admin bilan bog'lanish</a>${btn('Kirishga qaytish', '', 's', 'data-x')}`, { onMount: (s, close) => s.querySelector('[data-x]').onclick = close });
}

// ── J-ProfileActivity: o'quvchilar faoliyati ───────────────────────────────
route('/profile/activity', async () => {
  const act = store.state.studentActivity || {}; const stu = id => (store.state.students || []).find(s => s.id === id)?.name;
  const items = (Array.isArray(act) ? act : Object.entries(act).flatMap(([sid, arr]) => (Array.isArray(arr) ? arr : arr?.events || []).map(e => ({ ...e, studentId: e.studentId || sid }))))
    .sort((a, b) => new Date(b.at || b.createdAt || b.date || 0) - new Date(a.at || a.createdAt || a.date || 0)).slice(0, 80);
  return { nobar: true, html: `${backhead("O'quvchi faoliyati")}${items.length ? card(items.map(e => row(/vazifa|homework/i.test(`${e.type} ${e.text}`) ? tile('check', C.ok, T.ok, 34) : tile('mobile', C.vio, T.vio, 34), `${e.studentName || stu(e.studentId) || "O'quvchi"} — ${e.text || e.action || e.type || 'faollik'}`, `${dateLabel(e.at || e.createdAt || e.date)} · ${e.source || 'ilova'}`)).join(''), 'tight') : empty("Hozircha faollik yo'q", 'bell')}` };
});

// ── J-ProfileNotifs: bildirishnoma sozlamalari (CRM bilan bir xil kalit) ───
const NKEY = 'mv_profile_notif_prefs';
route('/profile/notifs', async () => {
  let p = {}; try { p = JSON.parse(localStorage.getItem(NKEY) || '{}'); } catch {}
  const items = [['newLead', 'Yangi lid'], ['payments', "To'lovlar"], ['attendance', 'Davomat eslatmasi'], ['lowKpi', 'Past KPI']];
  return { nobar: true, html: `${backhead('Bildirishnomalar')}${card(items.map(([k, l]) => `<label class="row" style="cursor:pointer"><div class="m"><div class="tt">${l}</div></div><input type="checkbox" data-n="${k}" ${p[k] !== false ? 'checked' : ''} style="width:44px;height:26px;accent-color:${C.brand}"></label>`).join(''), 'tight')}<div style="font-size:12.5px;color:${C.muted};text-align:center">Asosiy xabarlar @mavriy_bot orqali keladi</div>`,
    mount(el) { el.querySelectorAll('[data-n]').forEach(c => c.onchange = () => { p[c.dataset.n] = c.checked; localStorage.setItem(NKEY, JSON.stringify(p)); toast('Saqlandi'); }); } };
});

// ── J-TargetDaily: kunlik reklama ma'lumoti ────────────────────────────────
export function targetDaily(date = iso()) {
  const all = store.state.targetDailyAdSpend || {}; const mk = date.slice(0, 7); const e = all[mk]?.[date] || {};
  open(`${xhead("Kunlik reklama ma'lumoti")}${field('Sana', `id="dt" type="date" value="${date}" max="${iso()}"`)}${field('Reklamaga sarflangan ($)', 'id="bu" type="number" step="0.01"', e.budget ?? '')}${field('Kelgan lidlar soni', 'id="lc" type="number"', e.leadCount ?? '')}${foot()}`, (s, close) => {
    s.querySelector('#dt').onchange = ev => { close(); targetDaily(ev.target.value); };
    s.querySelector('[data-ok]').onclick = async ev => { const d = s.querySelector('#dt').value, m = d.slice(0, 7); const b = ev.currentTarget; b.disabled = true;
      const next = { ...all, [m]: { ...(all[m] || {}), [d]: { ...(all[m]?.[d] || {}), budget: Number(s.querySelector('#bu').value) || 0, leadCount: Number(s.querySelector('#lc').value) || 0 } } };
      try { await api('/api/marketing/target/daily', { method: 'PUT', body: { date: d, budget: s.querySelector('#bu').value.trim(), leadCount: s.querySelector('#lc').value.trim() } }); store.state.targetDailyAdSpend = next; close(); toast('Saqlandi'); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; } };
  });
}
export { pill };
