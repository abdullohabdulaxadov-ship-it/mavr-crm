// Yakuniy oynalar: J-AppDars, AppNotify, AppStats, AppLogin, AdminHome2, Forgot, ProfileActivity, ProfileNotifs, TargetDaily
import { route, store, api, esc, toast, sheet, go, dateLabel, iso, monthKey } from '../core.js';
import { tophead, backhead, card, sect, row, pill, kpi, grid, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, bar } from '../ui.js';

const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const foot = (ok = 'Saqlash') => `<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn(ok, 'check', 'p', 'data-ok')}</div>`;
function open(html, fn) { sheet(html, { onMount: (s, close) => { s.querySelector('[data-x]') && (s.querySelector('[data-x]').onclick = close); fn(s, close); } }); }

// ── Mobil ilova: J-AppDars / AppNotify / AppStats ──────────────────────────
const SCREENS = [['home', 'Asosiy oyna'], ['dars', 'Dars'], ['res', 'Resurslar'], ['chat', 'Muloqot'], ['prof', 'Mening profilim']];
route('/appadmin', async ({ q }) => {
  const tab = q.t || 'dars'; const mc = store.state.mobileContent || {};
  const lessons = (mc.lessons || []).slice().sort((a, b) => (a.order || a.number || 0) - (b.order || b.number || 0));
  const kinds = [['main', 'Asosiy dars'], ['bonus', 'Bonus darslar'], ['exam', 'Imtihonlar']]; const kd = q.k || 'main';
  let body = '';
  if (tab === 'dars') {
    const list = lessons.filter(l => (l.kind || l.type || 'main') === kd || (kd === 'main' && !['bonus', 'exam'].includes(l.kind || l.type)));
    body = `<div class="chips" style="flex:none">${kinds.map(([k, l]) => `<button type="button" class="chip ${k === kd ? 'on' : ''}" data-k="${k}">${l}</button>`).join('')}</div>
      ${list.length ? card(list.slice(0, 120).map((l, i) => row(tile('book', C.brand, T.brand, 36), `${l.number || l.order || i + 1}-dars · ${l.title || l.name || ''}`, [l.videoUrl || l.video ? 'Video' : '', l.pdfUrl || l.pdf ? 'PDF' : '', (l.tasks || l.homework) ? 'vazifa' : ''].filter(Boolean).join(' · ') || "Kontent qo'shilmagan", chev(), '', `data-ls="${esc(l.id || i)}"`)).join(''), 'tight') : empty("Bu bo'limda dars yo'q", 'rocket')}
      <div style="font-size:12.5px;color:${C.muted};text-align:center">Darslar mazmuni (video, PDF, vazifa) Mavr English darsligidan avtomatik keladi</div>`;
  } else if (tab === 'notify') {
    body = card(sect("E'lon yuborish") + field('Sarlavha', 'id="ttl" value="Mavr"') + area('Xabar', 'id="msg" rows="3" placeholder="Ertaga 10:00 da oylik imtihon. Tayyorlanib keling!"') + select('Kimga', [['all', "Barcha o'quvchilar"], ['english', "Barcha o'quvchilar (Ingliz tili)"], ['pmt', "Barcha o'quvchilar (PMT)"], ['russian', "Barcha o'quvchilar (Rus tili)"]], 'all', 'id="aud"') + btn('Yuborish', 'send', 'p', 'data-push'), '', 'gap:10px');
  } else {
    const v = (mc.videos || []).length, d = (mc.documents || []).length, p = (mc.documents || []).filter(x => /\.(ppt|pptx)$/i.test(x.fileUrl || '')).length, t = (mc.documents || []).filter(x => x.type === 'textbook').length;
    body = `${grid([kpi(v, 'Videodarslar', C.vio, 'eye', T.vio), kpi(d, 'PDF va hujjatlar', C.brand, 'file'), kpi(t, 'Darsliklar', C.ok, 'book', T.ok), kpi(lessons.length, 'Darslar', C.warn, 'grad', T.warn)])}
      ${card(`<div class="tbl"><div class="tr th" style="grid-template-columns:1fr 60px"><span>Tur</span><span style="text-align:right">Soni</span></div>${[['Videodarslar', v], ['PDF va hujjatlar', d - p], ['Prezentatsiyalar', p], ['Darsliklar', t]].map(([a, b]) => `<div class="tr" style="grid-template-columns:1fr 60px"><span>${a}</span><b style="text-align:right">${b}</b></div>`).join('')}<div class="tr" style="grid-template-columns:1fr 60px"><b>Jami</b><b style="text-align:right">${v + d}</b></div></div>`)}`;
  }
  return { html: `${tophead('Mobil ilova', 'Student App boshqaruvi')}<div class="chips">${[['dars', 'Dars'], ['notify', 'Bildirishnomalar'], ['stats', 'Statistika']].map(([k, l]) => `<button type="button" class="chip ${k === tab ? 'on' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
    <div style="display:flex;gap:6px;overflow-x:auto;font-size:12px;color:${C.muted}">${SCREENS.map(([, l]) => `<span class="pill" style="background:${T.grey};color:${C.muted}">${l}</span>`).join('')}</div>${body}`,
    mount(el) {
      el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/appadmin?t=' + b.dataset.t, true));
      el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => go('/appadmin?t=dars&k=' + b.dataset.k, true));
      el.querySelectorAll('[data-ls]').forEach(b => b.onclick = () => { const l = lessons.find((x, i) => String(x.id || i) === b.dataset.ls) || {};
        sheet(`<h3>${esc(l.title || l.name || 'Dars')}</h3>${card(kv('Raqam', l.number || l.order || '—') + kv('Video', l.videoUrl || l.video ? 'Bor' : "Yo'q") + kv('PDF', l.pdfUrl || l.pdf ? 'Bor' : "Yo'q") + kv('Vazifa', (l.tasks || l.homework) ? 'Bor' : "Yo'q") + kv("So'zlar", (l.words || []).length), '', 'gap:6px')}${l.description ? `<div style="font-size:14px;line-height:1.5">${esc(l.description)}</div>` : ''}`); });
      el.querySelector('[data-push]') && (el.querySelector('[data-push]').onclick = async ev => { const body = el.querySelector('#msg').value.trim(); if (!body) return toast('Matnni yozing', true); const b = ev.currentTarget; b.disabled = true;
        try { await api('/api/state/notifications/manual', { method: 'POST', body: { title: el.querySelector('#ttl').value || 'Mavr', body, message: body, audience: el.querySelector('#aud').value } }); toast("E'lon yuborildi"); el.querySelector('#msg').value = ''; } catch (e) { toast(e.message, true); } b.disabled = false; });
    } };
});

// ── J-AppLogin: o'quvchini platformaga qo'shish (login/parol + kurs) ───────
export function appLogin(id, name = '') {
  const list = store.state.students || []; const s = list.find(x => x.id === id) || { id, name };
  const mc = store.state.mobileContent || {}; const courses = (mc.courses || []).filter(c => !s.subject || (c.lang || 'english') === s.subject);
  const cur = (mc.courses || []).find(c => c.id === s.platformCourseId);
  open(`<h3>Platformaga qo'shish</h3><div style="font-size:13px;color:${C.muted}">${esc(s.name || name)} · hozirgi kurs: ${esc(cur?.name || cur?.title || '—')}</div>
    ${select('Kursni tanlang', [['', '—'], ...courses.map(c => [c.id, c.name || c.title])], s.platformCourseId || courses[0]?.id || '', 'id="cr"')}${field('Login (ilovaga kirish uchun)', 'id="lg" autocapitalize="none"', s.login || String(s.phone || '').replace(/\D/g, '').slice(-9))}${field('Parol', 'id="pw" type="text" placeholder="kamida 4 belgi"')}${foot()}`, (sh, close) => {
    sh.querySelector('[data-ok]').onclick = async ev => {
      const login = sh.querySelector('#lg').value.trim(), password = sh.querySelector('#pw').value.trim();
      if (!login) return toast('Login kiriting', true); if (!s.passwordHash && password.length < 4) return toast("Parol kamida 4 ta belgi bo'lsin", true);
      if (!list.some(x => x.id === id)) return toast("O'quvchi ro'yxatda topilmadi — sahifani yangilang", true);
      if (list.some(x => x.id !== id && String(x.login || '').toLowerCase() === login.toLowerCase())) return toast('Bu login band', true);
      const b = ev.currentTarget; b.disabled = true;
      const next = list.map(x => x.id === id ? { ...x, login, platformCourseId: sh.querySelector('#cr').value || null, ...(password ? { password } : {}) } : x);
      try { const r = await api('/api/state', { method: 'PATCH', body: { students: next } }); store.state.students = (r?.state?.students || next).map(({ password: _p, ...x }) => x); close(); toast('Ilovaga kirish saqlandi'); }
      catch (e) { toast(e.message, true); b.disabled = false; }
    };
  });
}

// ── J-AdminHome2: rahbariyat bosh sahifasining pastki qismi ────────────────
export function adminHome2() {
  const L = Object.values(store.state.leads || {}).flat();
  const ST = [['yangi-lidlar', 'Yangi lidlar'], ['boglanishga-urinilmoqda', "Bog'lanishga urinilmoqda"], ['malumot-berildi', "Ma'lumot berildi"], ['level-testga-yozildi', 'Level Testga yozildi'], ['kelmadi', 'Kelmadi'], ['test-topshirdi', 'Test topshirdi'], ['sinov-darsida', 'Sinov darsida'], ['tolov-jarayonida', "To'lov jarayonida"], ['tolov-yopildi', "To'lov yopildi"]];
  const cnt = id => L.filter(l => l.status === id).length; const mx = Math.max(1, ...ST.map(([id]) => cnt(id)));
  const mk = monthKey(); const prev = iso(new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1)).slice(0, 7);
  const won = m => L.filter(l => l.status === 'tolov-yopildi' && String(l.paymentClosedSurvey?.closedDate || l.closedDate || '').slice(0, 7) === m).length;
  const g = won(prev) ? Math.round((won(mk) - won(prev)) / won(prev) * 100) : (won(mk) ? 100 : 0);
  const att = store.state.mainAttendance || {}; const keys = Object.keys(att).filter(k => k.startsWith(mk)); const filled = keys.length ? Math.min(100, Math.round(keys.filter(k => Object.keys(att[k] || {}).length).length / keys.length * 100)) : 0;
  return `<div style="text-align:center;font-size:12px;color:${C.muted}">${svg('right', 12)} Pastga suring</div>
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
  return { nobar: true, html: `${backhead("O'quvchi faoliyati")}${items.length ? card(items.map(e => row(avatar(e.studentName || stu(e.studentId) || "O'quvchi", 38), `${e.studentName || stu(e.studentId) || "O'quvchi"} — ${e.text || e.action || e.type || 'faollik'}`, `${dateLabel(e.at || e.createdAt || e.date)} · ${e.source || 'ilova'}`)).join(''), 'tight') : empty("Hozircha faollik yo'q", 'bell')}` };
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
  open(`<h3>Kunlik reklama ma'lumoti</h3>${field('Sana', `id="dt" type="date" value="${date}" max="${iso()}"`)}${field('Reklamaga sarflangan ($)', 'id="bu" type="number" step="0.01"', e.budget ?? '')}${field('Kelgan lidlar soni', 'id="lc" type="number"', e.leadCount ?? '')}${foot()}`, (s, close) => {
    s.querySelector('#dt').onchange = ev => { close(); targetDaily(ev.target.value); };
    s.querySelector('[data-ok]').onclick = async ev => { const d = s.querySelector('#dt').value, m = d.slice(0, 7); const b = ev.currentTarget; b.disabled = true;
      const next = { ...all, [m]: { ...(all[m] || {}), [d]: { ...(all[m]?.[d] || {}), budget: Number(s.querySelector('#bu').value) || 0, leadCount: Number(s.querySelector('#lc').value) || 0 } } };
      try { const r = await api('/api/state', { method: 'PATCH', body: { targetDailyAdSpend: next } }); store.state.targetDailyAdSpend = r?.state?.targetDailyAdSpend || next; close(); toast('Saqlandi'); refresh(); } catch (err) { toast(err.message, true); b.disabled = false; } };
  });
}
export { pill };
