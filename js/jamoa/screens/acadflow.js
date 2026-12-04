// Akademik bo'lim: J-AcadDirGroups, AcadGroupEdit, AcadPmtGroups, AcadTrial, AcadRating, AcadTeacherProfile, AcadTextbook, AcadBoard
import { route, store, api, esc, toast, sheet, go, fmt, dateLabel, iso, monthKey, monthName } from '../core.js';
import { tophead, backhead, card, sect, row, pill, kpi, grid, chips, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn } from '../ui.js';
import { groupsList, staffName } from './teach.js';

const LANGS = [['english', 'Ingliz tili'], ['russian', 'Rus tili'], ['german', 'Nemis tili'], ['korean', 'Koreys tili'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Vazifaga yordam'], ['programming', 'Dasturlash']];
const PREFIX = { english: 'A', russian: 'R', german: 'N', korean: 'K', math: 'M', native: 'O', homework: 'V', programming: 'D' };
const DAYS = { toq: 'Toq kunlar', juft: 'Juft kunlar' };
const emp = () => { const h = store.state.hrEmployees || []; const ids = new Set(h.map(e => e.id));
  return [...h, ...(store.state.teachers || []).filter(t => !ids.has(t.id)).map(t => ({ id: t.id, name: t.name, role: t.type === 'yordamchi' ? 'yordamchi' : 'teacher', langs: t.subject ? [t.subject] : [], status: t.status }))]; };
const ename = id => emp().find(e => e.id === id)?.name || staffName(id) || '';
const short = n => { const p = String(n || '').split(' '); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : n; };
const okTime = t => /^([01]\d|2[0-3]):[0-5]\d$/.test(t || '');
const complete = (g, pmt) => g && DAYS[g.days] && okTime(g.timeStart) && okTime(g.timeEnd) && g.timeEnd > g.timeStart && (pmt ? g.englishTeacherId && g.mathTeacherId : g.teacherId);
const isTeacher = (e, lang) => e && e.status !== 'inactive' && /oqituvchi|teacher|ustoz|head|yordamchi/i.test(e.role || '') && (!lang || !(e.langs || e.lang) || [].concat(e.langs || e.lang).includes(lang));
const canEdit = () => ['admin', 'rop'].includes(store.cab);
const listFor = lang => lang === 'pmt' ? (store.state.pmtGroups || []) : lang === 'english' ? (store.state.englishGroups || []) : ((store.state.langGroups || {})[lang] || []);
async function saveList(lang, list) {
  const key = lang === 'pmt' ? 'pmtGroups' : lang === 'english' ? 'englishGroups' : 'langGroups';
  const body = key === 'langGroups' ? { langGroups: { ...(store.state.langGroups || {}), [lang]: list } } : { [key]: list };
  const r = await api('/api/state', { method: 'PATCH', body });
  store.state[key] = r?.state?.[key] ?? body[key];
}

// ── J-AcadDirGroups / AcadPmtGroups ────────────────────────────────────────
function groupsScreen(lang) {
  const pmt = lang === 'pmt'; const list = listFor(lang); const by = Object.fromEntries(list.map(g => [Number(g.number), g]));
  const done = list.filter(g => complete(g, pmt)).length;
  const label = pmt ? n => `PMT ${n}` : n => `${PREFIX[lang] || 'A'}${n}`;
  const rows = Array.from({ length: 50 }, (_, i) => i + 1).map(n => { const g = by[n]; const ok = complete(g, pmt);
    const sub = g ? [DAYS[g.days], g.timeStart && g.timeEnd ? `${g.timeStart}–${g.timeEnd}` : '', pmt ? [g.englishTeacherId && 'ingliz: ' + short(ename(g.englishTeacherId)), g.mathTeacherId && 'matem: ' + short(ename(g.mathTeacherId))].filter(Boolean).join(' · ') : short(ename(g.teacherId))].filter(Boolean).join(' · ') : "Ma'lumot kiritilmagan";
    return row(tile('users', ok ? C.vio : C.muted, ok ? T.vio : T.grey, 36), label(n), sub, ok ? pill("To'liq", C.ok, T.ok) : pill("To'liq emas", C.warn, T.warn), '', canEdit() ? `data-ed="${n}"` : ''); });
  return { html: `${backhead(pmt ? 'PMT guruhlari' : "Yo'nalish guruhlari", `<span style="font-size:12.5px;color:${C.muted};font-weight:600">To'liq: ${done} / 50</span>`)}
    ${pmt ? '' : chips(LANGS.map(([k, l]) => [k, l]), lang, 'lg')}
    <div style="font-size:12.5px;color:${C.muted};line-height:1.45">Sotuv bo'limida lidni «Sinov darsida» va «To'lov jarayonida» ustunlariga o'tkazishda faqat shu yo'nalishning to'liq guruhlarini tanlash mumkin</div>
    ${card(rows.join(''), 'tight')}`,
    mount(el) {
      el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => go('/acad/groups?lang=' + b.dataset.lg, true));
      el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => editGroup(lang, Number(b.dataset.ed), label));
    } };
}
route('/acad/groups', async ({ q }) => groupsScreen(q.lang || 'english'));
route('/acad/pmt', async () => groupsScreen('pmt'));

// J-AcadGroupEdit
function editGroup(lang, n, label) {
  const pmt = lang === 'pmt'; const list = listFor(lang); const g = list.find(x => Number(x.number) === n) || { number: n };
  const tch = (l, cur) => [['', '—'], ...emp().filter(e => isTeacher(e, l) || e.id === cur).map(e => [e.id, e.name])];
  sheet(`<h3>${esc(label(n))} — tahrirlash</h3><div style="font-size:13px;font-weight:700">Dars kunlari</div>
    <div class="seg" role="tablist">${Object.entries(DAYS).map(([k, l]) => `<button type="button" class="${g.days === k ? 'on' : ''}" data-dy="${k}">${l}</button>`).join('')}</div>
    <div style="font-size:13px;font-weight:700">Dars soati</div><div class="grid2">${field('Boshlanishi', `id="ts" type="time" value="${esc(g.timeStart || '')}"`)}${field('Tugashi', `id="te" type="time" value="${esc(g.timeEnd || '')}"`)}</div>
    ${pmt ? select('Ingliz tili ustozi', tch('english', g.englishTeacherId), g.englishTeacherId || '', 'id="t1"') + select('Matematika ustozi', tch('math', g.mathTeacherId), g.mathTeacherId || '', 'id="t2"') : select(`${LANGS.find(x => x[0] === lang)?.[1] || ''} ustozi`, tch(lang, g.teacherId), g.teacherId || '', 'id="t1"')}
    <div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, {
    onMount: (s, close) => {
      let days = g.days || ''; s.querySelectorAll('[data-dy]').forEach(b => b.onclick = () => { days = b.dataset.dy; s.querySelectorAll('[data-dy]').forEach(x => x.classList.toggle('on', x === b)); });
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-ok]').onclick = async e => {
        const ts = s.querySelector('#ts').value.slice(0, 5), te = s.querySelector('#te').value.slice(0, 5);
        if (ts && te && te <= ts) return toast("Tugash vaqti boshlanishdan keyin bo'lsin", true);
        const next = { ...g, number: n, days, timeStart: ts, timeEnd: te, updatedAt: new Date().toISOString(), updatedBy: store.user?.name || '' };
        if (pmt) { next.englishTeacherId = s.querySelector('#t1').value; next.mathTeacherId = s.querySelector('#t2').value; } else next.teacherId = s.querySelector('#t1').value;
        const b = e.currentTarget; b.disabled = true;
        try { await saveList(lang, [...list.filter(x => Number(x.number) !== n), next].sort((a, c) => a.number - c.number)); close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); }
        catch (err) { toast(err.message, true); b.disabled = false; }
      };
    }
  });
}

// ── J-AcadTrial: sinov darsidagi lidlar ─────────────────────────────────────
route('/acad/trial', async ({ q }) => {
  // Tashriflar: tashrif sanasi o'tgan lidlar — holat Keldi / Kelmadi (Lidlar V2 bosqich modeli)
  const LG = [['english', 'Ingliz'], ['german', 'Nemis'], ['korean', 'Koreys'], ['russian', 'Rus'], ['math', 'Matematika'], ['pmt', 'PMT']];
  const lang = q.lang || 'english';
  const all = Object.entries(store.state.leads || {}).flatMap(([l, arr]) => (arr || []).map(x => ({ ...x, language: x.language || l })));
  const vis = l => { const lt = l.levelTest || {}; if (lt.date) return { d: String(lt.date).slice(0, 10), t: lt.time || '' }; const t = l.englishTrialGroup || l.pmtTrialGroup || l.trialLesson || {}; if (t.date) return { d: String(t.date).slice(0, 10), t: t.time || t.timeStart || '', g: t.groupName || t.name, tid: t.teacherId, tn: t.teacher }; if (l.trialLessonAt) return { d: String(l.trialLessonAt).slice(0, 10), t: String(l.trialLessonAt).slice(11, 16) }; return null; };
  const today = new Date().toISOString().slice(0, 10);
  const MISS = ['kelmadi', 'testga-kelmadi'];
  const list = all.filter(l => l.language === lang && (window.MAVR_LEAD_STAGES?.stageOf(l) === 'tashrif' || MISS.includes(l.status))).map(l => ({ l, v: vis(l) })).filter(x => x.v && x.v.d < today).sort((x, y) => y.v.d.localeCompare(x.v.d));
  const dm = d => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px';
  const tag = miss => `<span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:9px;${miss ? 'background:rgba(180,35,24,.1);color:#B42318' : 'background:rgba(21,128,61,.12);color:#15803D'}">${miss ? 'Kelmadi' : 'Keldi'}</span>`;
  const pill = (k, l) => `<button type="button" data-lg="${k}" style="white-space:nowrap;flex-shrink:0;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;${k === lang ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`;
  const html = `<style>.scr{gap:12px} .j2v>:last-child{border-bottom:none!important}</style><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted}">Jami: ${list.length} ta · oʻtgan</div><div style="font-size:19px;font-weight:700">Tashriflar</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <div style="display:flex;gap:6px;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${LG.map(([k, l]) => pill(k, l)).join('')}</div>
    <section class="g j2v" style="border-radius:20px;padding:14px">${list.length ? list.slice(0, 40).map(({ l, v }) => `<a href="#/lead/${encodeURIComponent(l.id)}" style="${R};color:#16233B"><span>${esc(l.name || '—')}<div style="font-size:11.5px;color:#4A5873">${esc([v.g || '—', dm(v.d), v.t || '—', v.tn || short(ename(v.tid)) || '—'].join(' · '))}</div></span>${tag(MISS.includes(l.status))}</a>`).join('') : `<div style="${R}"><span>Tashrif yoʻq</span><b>—</b></div>`}</section>
    <div style="font-size:12px;color:#33415C">Tashrif sanasi oʻtgach holat: Keldi yoki Kelmadi.</div>`;
  return { html, mount(el) { el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => go('/acad/trial?lang=' + b.dataset.lg, true)); } };
});

// ── J-AcadRating: o'qituvchilar reytingi ───────────────────────────────────
async function teacherStats(mk) {
  const [rep, gl] = await Promise.all([api(`/api/groups/teachers-report?month=${mk}`).catch(() => ({ rows: [] })), groupsList().catch(() => ({ groups: [] }))]);
  const by = {};
  const add = id => by[id] ||= { id, name: ename(id) || 'Ustoz', stu: 0, groups: 0, sch: 0, held: 0, hrs: 0, ratings: [] };
  (gl.groups || []).filter(g => g.status === 'active').forEach(g => { if (!g.teacherId) return; const b = add(g.teacherId); b.groups++; b.stu += g.counts?.active || 0; });
  (rep.rows || []).forEach(r => { const b = add(r.teacherId); b.sch += r.scheduled || 0; b.held += r.held || 0; b.hrs += r.heldHours || 0; });
  Object.values(store.state.liveGrades || {}).forEach(arr => (arr || []).forEach(e => { if (e.teacherId && typeof e.studentRatingOfTeacher?.overall === 'number') add(e.teacherId).ratings.push(e.studentRatingOfTeacher.overall); }));
  return Object.values(by).map(b => ({ ...b, att: b.sch ? Math.round(b.held / b.sch * 100) : 0, rate: b.ratings.length ? b.ratings.reduce((a, c) => a + c, 0) / b.ratings.length : null }))
    .sort((a, c) => (c.att + (c.rate || 0) * 10) - (a.att + (a.rate || 0) * 10) || c.stu - a.stu);
}
route('/acad/rating', async ({ q }) => {
  const mk = q.m || monthKey(); const st = await teacherStats(mk);
  const [y, m] = mk.split('-').map(Number); const prev = iso(new Date(y, m - 2, 1)).slice(0, 7), next = iso(new Date(y, m, 1)).slice(0, 7);
  return { html: `${tophead("O'qituvchilar reytingi", mk, `<button type="button" class="ib g" data-m="${prev}" aria-label="Oldingi oy">${svg('back', 18)}</button><button type="button" class="ib g" data-m="${next}" aria-label="Keyingi oy" ${next > monthKey() ? 'disabled' : ''}>${svg('right', 18)}</button>`)}
    <div style="font-size:12.5px;color:${C.muted};line-height:1.45">Reyting davomat % va o'quvchilarning «Siz ustozni baholang» bahosi o'rtachasi asosida</div>
    ${card(`<div class="tbl"><div class="tr th" style="grid-template-columns:1fr 40px 46px 44px"><span>Ustoz</span><span>O'q.</span><span>Dav.</span><span style="text-align:right">Baho</span></div>${st.map((t, i) => `<a class="tr" href="#/acad/teacher/${encodeURIComponent(t.id)}" style="grid-template-columns:1fr 40px 46px 44px;color:inherit"><span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.name)}</span><span>${t.stu}</span><span>${t.att}%</span><span style="text-align:right;font-weight:700">${t.rate != null ? t.rate.toFixed(1) : '—'}</span></a>`).join('') || empty("O'qituvchilar yo'q")}</div>`)}`,
    mount(el) { el.querySelectorAll('[data-m]').forEach(b => b.onclick = () => go('/acad/rating?m=' + b.dataset.m, true)); } };
});

// ── J-AcadTeacherProfile: ustoz profili (o'quvchini tekshirish) ────────────
route('/acad/teacher/:id', async ({ id }) => {
  const mk = monthKey(); const st = (await teacherStats(mk)).find(t => t.id === id) || { name: ename(id), stu: 0, sch: 0, held: 0 };
  const gl = await groupsList().catch(() => ({ groups: [] }));
  const myGroups = (gl.groups || []).filter(g => g.status !== 'finished' && (g.teacherId === id || g.secondTeacherId === id));
  const pay = await api(`/api/groups/payroll/report?month=${mk}&teacherId=${encodeURIComponent(id)}`).catch(() => null);
  const salary = pay?.rows ? pay.rows.filter(r => !r.teacherId || r.teacherId === id).reduce((a, r) => a + (Number(r.amount ?? r.total) || 0), 0) : (pay?.total || 0);
  const today = iso(); const trials = Object.values(store.state.leads || {}).flat().filter(l => l.status === 'sinov-darsida' && (l.englishTrialGroup?.date === today || l.pmtTrialGroup?.date === today) && myGroups.some(g => g.id === (l.englishTrialGroup || l.pmtTrialGroup)?.groupId));
  const e = emp().find(x => x.id === id) || {};
  return { html: `${backhead('Ustoz profili')}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${avatar(st.name, 54, { src: e.avatar || e.photo || '' })}<div><div style="font-size:12px;color:${C.muted}">Ustoz</div><div style="font-weight:700;font-size:17px">${esc(st.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(e.position || (e.role === 'yordamchi' ? 'Yordamchi ustoz' : "O'qituvchi"))} · ${esc(e.branch || 'Asosiy')}</div></div></div>`)}
    ${grid([kpi(`${st.stu} ta`, "O'quvchilar", C.vio, 'users', T.vio), kpi(st.sch, 'Oy rejasi', C.brand, 'cal'), kpi(st.held, "O'tilgan", C.ok, 'check', T.ok), kpi(fmt(salary) + " so'm", 'Bu oy maoshi', C.warn, 'wallet', T.warn)])}
    ${card(sect('Bugungi probniy darslar') + (trials.map(l => row(avatar(l.name, 36), l.name, (l.englishTrialGroup || l.pmtTrialGroup)?.groupName || '', pill('Sinov'))).join('') || `<div style="font-size:13px;color:${C.muted}">Bugun probniy darslar yo'q</div>`), 'tight')}
    ${card(sect("Mening o'quvchilarim") + (myGroups.map(g => row(tile('users', C.vio, T.vio, 34), g.name, `${g.counts?.active || 0} o'quvchi · ${g.timeStart || ''}`, chev(), `#/group/${encodeURIComponent(g.id)}`)).join('') || `<div style="font-size:13px;color:${C.muted}">O'quvchilar yo'q</div>`), 'tight')}` };
});

// ── J-AcadTextbook: darslik materiallari (mobileContent.documents) ─────────
const TB = [['kurs-rejasi', 'Kurs rejasi'], ['sinov-darsi', 'Sinov darsi materiallari'], ['platforma', 'Platformadagi dars materiallari'], ['jonli-dars', 'Jonli dars materiallari'], ['qoshimcha', "Qo'shimcha materiallar"]];
route('/acad/textbook', async ({ q }) => {
  const lang = q.lang || 'english', sec = q.sec || 'kurs-rejasi';
  const ro = store.cab === 'teacher' || store.cab === 'asst'; const mc = store.state.mobileContent || {};
  const docs = (mc.documents || []).filter(d => d.tbSection === sec && (!d.lang || d.lang === lang));
  const yt = u => (String(u || '').match(/(?:youtu\.be\/|v=|shorts\/)([\w-]{11})/) || [])[1];
  const v = q.v || 'muqova';
  const TS = window.MAVR_TWOSIX || {}; const parts = TS.BOOK_PARTS || []; const price = TS.BOOK_PRICE || 40000;
  const allDocs = (mc.documents || []).filter(d => !d.lang || d.lang === 'english');
  const tabs = `<div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none">${[['muqova', 'Muqova'], ['malumot', "Ma'lumot"], ['jadval', 'Jadval'], ['kurs', 'Kurs rejasi']].map(([k, l]) => `<button type="button" data-tv="${k}" style="white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;${v === k ? 'background:#16233B;color:#fff' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`).join('')}</div>`;
  const kvr = (k, val, href = '') => `<${href ? `a href="${href}"` : 'div'} style="display:flex;justify-content:space-between;align-items:center;gap:10px;padding:12px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:${C.navy}"><span>${esc(k)}</span><b>${val}</b></${href ? 'a' : 'div'}>`;
  const info = `<section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Ma'lumot</b>${kvr('Daraja', esc(parts.length ? `${parts[0].level} – ${parts[parts.length - 1].level}` : '—'))}${kvr('Narx', `${fmt(price)} so'm / qism`)}${kvr('Jadval', `${parts.length} qism`)}${kvr('Kurs rejasi', `${allDocs.filter(d => d.tbSection === 'kurs-rejasi').length} material ›`, '#/acad/textbook?v=kurs')}</section>`;
  if (v !== 'kurs') {
    const covers = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${parts.map(p => `<div class="g" style="border-radius:18px;padding:10px"><div class="h" style="height:92px;border-radius:12px;background:linear-gradient(160deg,#3568C4,#27519F);color:#fff;display:grid;place-items:center;font-weight:800;font-size:18px">${esc(p.level)}<span style="font-size:12px;font-weight:600">${esc(p.label.split('·')[1] || '')}</span></div><div style="font-size:12.5px;font-weight:700;margin-top:8px">${esc(p.label)}</div><div style="font-size:11.5px;color:#4A5873">muqova · ${fmt(price)} so'm</div></div>`).join('')}</div>`;
    const body = v === 'muqova' ? covers + info : v === 'malumot' ? info : `<section class="g" style="border-radius:20px;padding:14px">${parts.map((p, i) => kvr(`${i + 1}-qism`, esc(p.label))).join('')}</section>`;
    return { html: `<div class="sh"><div class="t"><div class="e">Ingliz tili · ${parts.length} qism · ${fmt(price)} so'm</div><h1 class="h">Darslik</h1></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>${tabs}${body}`,
      mount(el) { el.querySelectorAll('[data-tv]').forEach(b => b.onclick = () => go('/acad/textbook?v=' + b.dataset.tv, true)); } };
  }
  return { html: `${backhead('Darslik')}${tabs}${chips(LANGS.slice(0, 3).concat([['pmt', 'PMT']]), lang, 'lg')}${chips(TB, sec, 'sec')}
    ${card(sect(`${TB.find(x => x[0] === sec)[1]} (${docs.length} ta)`) + (docs.map(d => `<a class="row" href="${esc(d.fileUrl)}" target="_blank" rel="noopener">${yt(d.fileUrl) ? `<img src="https://img.youtube.com/vi/${yt(d.fileUrl)}/mqdefault.jpg" alt="" style="width:64px;height:40px;object-fit:cover;border-radius:8px">` : tile('file', C.brand, T.brand, 38)}<div class="m"><div class="tt">${esc(d.title)}</div><div class="ss">${esc([d.description, d.createdAt].filter(Boolean).join(' · '))}</div></div>${ro ? chev() : `<button type="button" class="ib g" style="width:34px;height:34px" data-del="${esc(d.id)}" aria-label="O'chirish">${svg('x', 16)}</button>`}</a>`).join('') || `<div style="font-size:13px;color:${C.muted}">${TB.find(x => x[0] === sec)[1]} uchun hali material qo'shilmagan</div>`), 'tight')}
    ${ro ? '' : `<div class="grid2">${btn('Havola / YouTube', 'globe', 's', 'data-link')}${btn('Fayl yuklash', 'file', 'p', 'data-file')}</div>`}`,
    mount(el) {
      const nav = p => go('/acad/textbook?' + new URLSearchParams({ v: 'kurs', lang, sec, ...p }), true);
      el.querySelectorAll('[data-tv]').forEach(b => b.onclick = () => go('/acad/textbook?v=' + b.dataset.tv, true));
      el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => nav({ lang: b.dataset.lg }));
      el.querySelectorAll('[data-sec]').forEach(b => b.onclick = () => nav({ sec: b.dataset.sec }));
      const save = async docsNext => { const next = { ...(store.state.mobileContent || {}), documents: docsNext }; await api('/api/state', { method: 'PATCH', body: { mobileContent: next } }); store.state.mobileContent = next; };
      el.querySelectorAll('[data-del]').forEach(b => b.onclick = async e => { e.preventDefault(); if (!confirm("Material o'chirilsinmi?")) return; try { await save((mc.documents || []).filter(d => d.id !== b.dataset.del)); toast("O'chirildi"); dispatchEvent(new HashChangeEvent('hashchange')); } catch (err) { toast(err.message, true); } });
      const add = file => sheet(`<h3>${file ? 'Fayl yuklash' : 'Havola / YouTube'}</h3>${field('Sarlavha', 'id="tt"')}${file ? `<label class="opt" style="cursor:pointer;justify-content:center;border:1.5px dashed ${C.brand}">${svg('file', 18)}<span data-fn>Faylni tanlang · 50 MB gacha</span><input type="file" id="fl" accept=".pdf,.doc,.docx,.ppt,.pptx,.epub,.mp4,.mp3,.zip" hidden></label>` : field('Havola', 'id="ur" type="url" placeholder="https://"')}${area('Tavsif (ixtiyoriy)', 'id="ds" rows="2"')}<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, {
        onMount: (s, close) => {
          let f = null; s.querySelector('#fl') && (s.querySelector('#fl').onchange = ev => { f = ev.target.files[0]; if (f) s.querySelector('[data-fn]').textContent = f.name; });
          s.querySelector('[data-x]').onclick = close;
          s.querySelector('[data-ok]').onclick = async ev => {
            const title = s.querySelector('#tt').value.trim(); if (!title) return toast('Sarlavha kiritilishi shart', true);
            const b = ev.currentTarget; b.disabled = true;
            try {
              let url = s.querySelector('#ur')?.value.trim() || '', size = 0, name = title;
              if (file) { if (!f) throw new Error('Faylni tanlang'); if (f.size > 50 * 1024 * 1024) throw new Error('Fayl 50 MB dan katta'); const fd = new FormData(); fd.append('file', f);
                const r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + (localStorage.getItem('mv_token') || '') }, body: fd }); const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'Fayl yuklanmadi'); url = j.url; size = f.size; name = f.name; }
              else if (!url) throw new Error('Havola kiritilishi shart');
              await save([...((store.state.mobileContent || {}).documents || []), { id: 'd' + Date.now(), title, fileUrl: url, fileName: name, fileSize: size, type: 'textbook', tbSection: sec, lang, description: s.querySelector('#ds').value.trim(), createdAt: iso() }]);
              close(); toast("Qo'shildi"); dispatchEvent(new HashChangeEvent('hashchange'));
            } catch (err) { toast(err.message, true); b.disabled = false; }
          };
        }
      });
      el.querySelector('[data-link]') && (el.querySelector('[data-link]').onclick = () => add(false));
      el.querySelector('[data-file]') && (el.querySelector('[data-file]').onclick = () => add(true));
    } };
});

// ── J-AcadBoard: elektron doska ────────────────────────────────────────────
route('/acad/board', async () => ({ html: `${backhead('Elektron doska', `<button type="button" class="btn p sm" data-png>${svg('check', 16)}Saqlash (PNG)</button>`)}
  <div style="font-size:12.5px;color:${C.muted}">Darsda yozish uchun</div>
  <div class="chips" style="flex:none">${['#16233B', '#27519F', '#DC2626', '#15803D'].map((c, i) => `<button type="button" class="chip ${i ? '' : 'on'}" data-col="${c}" aria-label="Rang"><i style="width:16px;height:16px;border-radius:8px;background:${c};display:inline-block"></i></button>`).join('')}<button type="button" class="chip" data-er>O'chirg'ich</button><button type="button" class="chip" data-clr>Tozalash</button></div>
  <canvas id="bd" style="width:100%;height:62vh;background:#fff;border-radius:18px;touch-action:none;box-shadow:0 2px 12px rgba(22,35,59,.08)"></canvas>`,
  mount(el) {
    const cv = el.querySelector('#bd'); const r = cv.getBoundingClientRect(); const dpr = devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr;
    const x = cv.getContext('2d'); x.scale(dpr, dpr); x.lineCap = x.lineJoin = 'round'; x.fillStyle = '#fff'; x.fillRect(0, 0, r.width, r.height);
    let col = '#16233B', w = 3, down = false;
    const pt = e => { const b = cv.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
    cv.onpointerdown = e => { down = true; cv.setPointerCapture(e.pointerId); x.beginPath(); x.moveTo(...pt(e)); };
    cv.onpointermove = e => { if (!down) return; x.strokeStyle = col; x.lineWidth = w; x.lineTo(...pt(e)); x.stroke(); };
    cv.onpointerup = cv.onpointercancel = () => { down = false; };
    el.querySelectorAll('[data-col]').forEach(b => b.onclick = () => { col = b.dataset.col; w = 3; el.querySelectorAll('[data-col],[data-er]').forEach(z => z.classList.toggle('on', z === b)); });
    el.querySelector('[data-er]').onclick = e => { col = '#fff'; w = 22; el.querySelectorAll('[data-col],[data-er]').forEach(z => z.classList.toggle('on', z === e.currentTarget)); };
    el.querySelector('[data-clr]').onclick = () => { x.fillStyle = '#fff'; x.fillRect(0, 0, r.width, r.height); };
    el.querySelector('[data-png]').onclick = () => { const a = document.createElement('a'); a.href = cv.toDataURL('image/png'); a.download = `doska-${iso()}.png`; a.click(); };
  } }));

export { monthName };
