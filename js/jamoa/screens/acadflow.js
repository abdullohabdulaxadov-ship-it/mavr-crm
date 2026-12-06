// Akademik bo'lim: J-AcadDirGroups, AcadGroupEdit, AcadPmtGroups, AcadTrial, AcadRating, AcadTeacherProfile, AcadTextbook, AcadBoard
import { route, store, api, esc, toast, sheet, go, back, loadState, fmt, dateLabel, iso, monthKey, monthName } from '../core.js';
import { tophead, backhead, subhead, wirehead, statBox, card, sect, row, pill, kpi, grid, chips, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn } from '../ui.js';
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
// Kanvas: «To'liq: n / 50» ustida, 19px sarlavha, qisqa yo'nalish chiplari (+ PMT), qator — [kunlar] · [soat] · [xona] · [ustoz]
const LCH = [['english', 'Ingliz'], ['german', 'Nemis'], ['korean', 'Koreys'], ['russian', 'Rus'], ['math', 'Matematika'], ['native', 'Ona tili'], ['homework', 'Vazifaga yordam'], ['programming', 'Dasturlash'], ['pmt', 'PMT']];
const CHIP = on => `height:36px;padding:0 14px;border-radius:18px;font-size:13px;font-weight:600;white-space:nowrap;flex-shrink:0;line-height:normal;${on ? 'background:#16233B;color:#FFFFFF;border:1px solid #16233B' : 'background:rgba(255,255,255,0.6);color:#16233B;border:1px solid rgba(255,255,255,0.9)'}`;
const ROOMS = { v: null };
const rooms = async () => ROOMS.v || (ROOMS.v = await api('/api/v2/rooms').catch(() => ({ slots: ['09:00', '10:30', '14:00', '15:30', '17:00'], rooms: [] })));
const roomName = (rm, id) => { const r = (rm.rooms || []).find(x => x.id === id || x.id === `room-${id}`); return r ? String(r.name).replace(/-xona$/, '') + '-xona' : ''; };
async function groupsScreen(lang) {
  const pmt = lang === 'pmt'; const list = listFor(lang); const by = Object.fromEntries(list.map(g => [Number(g.number), g]));
  const [rm, gl] = await Promise.all([rooms(), groupsList().catch(() => ({ groups: [] }))]);
  // «Bitta tizim»: sotuvdagi raqamli guruh study_groups'dagi guruhga bog'langan (salesLang/salesNumber) — xona o'sha yerda
  const linked = Object.fromEntries((gl.groups || []).filter(x => x.salesLang === lang && x.salesNumber).map(x => [Number(x.salesNumber), x]));
  const done = list.filter(g => complete(g, pmt)).length;
  const label = pmt ? n => `PMT ${n}` : n => `${PREFIX[lang] || 'A'}${n}`;
  const rows = Array.from({ length: 50 }, (_, i) => i + 1).map(n => { const g = by[n]; const ok = complete(g, pmt);
    const sub = g ? [DAYS[g.days], g.timeStart && g.timeEnd ? `${g.timeStart}–${g.timeEnd}` : '', pmt ? '' : roomName(rm, linked[n]?.roomId), pmt ? [g.englishTeacherId && 'ingliz: ' + short(ename(g.englishTeacherId)), g.mathTeacherId && 'matem: ' + short(ename(g.mathTeacherId))].filter(Boolean).join(' · ') : short(ename(g.teacherId))].filter(Boolean).join(' · ') : "Ma'lumot kiritilmagan";
    const tl = ok ? (pmt ? [C.vio, T.vio] : [C.brand, T.brand]) : [C.muted, T.grey];
    return `<${canEdit() ? `button type="button" data-ed="${n}"` : 'div'} style="display:flex;align-items:center;gap:12px;width:100%;padding:10px 0;border:0;border-bottom:1px solid rgba(22,35,59,0.07);background:none;text-align:left;font:inherit;color:#16233B"><div aria-hidden="true" style="width:36px;height:36px;border-radius:12px;background:${tl[1]};color:${tl[0]};display:flex;align-items:center;justify-content:center;flex-shrink:0">${svg(pmt ? 'grad' : 'users', 18)}</div><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;${pmt ? '' : 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis'}">${esc(label(n))}</div><div style="font-size:12.5px;color:${C.muted};margin-top:2px;${pmt ? '' : 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis'}">${esc(sub)}</div></div><span style="display:inline-flex;align-items:center;height:24px;padding:0 10px;border-radius:12px;background:${ok ? 'rgba(21,128,61,0.12)' : T.warn};color:${ok ? '#15803D' : C.warn};font-size:12px;font-weight:600;white-space:nowrap">${ok ? "To'liq" : "To'liq emas"}</span></${canEdit() ? 'button' : 'div'}>`; });
  return { html: `<style>.scr{gap:14px} .j2gl>:last-child{border-bottom:none!important}</style>${wirehead(pmt ? 'PMT guruhlari' : "Yo'nalish guruhlari", `To'liq: ${done} / 50`, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${pmt ? '' : `<div style="display:flex;gap:8px;overflow-x:auto;scrollbar-width:none">${LCH.map(([k, l]) => `<button type="button" data-lg="${k}" style="${CHIP(k === lang)}">${l}</button>`).join('')}</div>
    <div style="font-size:12.5px;color:${C.muted}">Lid «Tashrifga yozildi» bosqichida faqat shu yo'nalishning guruhlari tanlanadi · har xona ${(rm.rooms || [])[0]?.capacity || 16} o'rin</div>`}
    <div class="g j2gl" style="border-radius:22px;padding:6px 14px;display:flex;flex-direction:column">${rows.join('')}</div>`,
    mount(el) {
      el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => go(b.dataset.lg === 'pmt' ? '/acad/pmt' : '/acad/groups?lang=' + b.dataset.lg, b.dataset.lg !== 'pmt'));
      el.querySelectorAll('[data-ed]').forEach(b => b.onclick = () => go(`/acad/group/${lang}/${b.dataset.ed}`));
    } };
}
route('/acad/groups', async ({ q }) => groupsScreen(q.lang || 'english'));
route('/acad/pmt', async () => groupsScreen('pmt'));

// ── J-AcadGroupEdit: alohida sahifa (kanvas) — kunlar, soat (slot), xona, ustoz, Telegram guruh ──
// Manba: sotuvdagi raqamli yozuv + unga bog'langan o'quv guruhi (study_groups: xona, Telegram). Bog'langan guruh bo'lsa —
// PUT /api/groups/:id (server sotuv ro'yxatini o'zi yangilaydi, xona bandligini 409 bilan tekshiradi); bo'lmasa — sotuv ro'yxati.
const TG_RE = /^https:\/\/t\.me\/\S+$/i;
const WDS = { toq: [1, 3, 5], juft: [2, 4, 6] };
route('/acad/group/:lang/:n', async ({ lang, n }) => {
  n = Number(n); const pmt = lang === 'pmt'; const list = listFor(lang); const g = list.find(x => Number(x.number) === n) || { number: n };
  const label = pmt ? `PMT ${n}` : `${PREFIX[lang] || 'A'}${n}`;
  const [rm, gl] = await Promise.all([rooms(), groupsList(true).catch(() => ({ groups: [] }))]); const slots = rm.slots || [];
  const all = (gl.groups || []).filter(x => x.status !== 'finished' && !x.archived);
  const link = all.find(x => x.salesLang === lang && Number(x.salesNumber) === n) || null;
  const toM = t => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + (m || 0); };
  const plus90 = t => { const m = toM(t) + 90; return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; };
  const v = { days: link?.days || g.days || '', timeStart: link?.timeStart || g.timeStart || '', roomId: link?.roomId || '', t1: link ? link.teacherId || '' : (pmt ? g.englishTeacherId : g.teacherId) || '', t2: link ? link.secondTeacherId || '' : g.mathTeacherId || '', telegram: link?.telegramLink || '', ef: iso() };
  // Dars kunlari tarixi: bog'langan guruh kunlari o'zgarsa — «Qaysi sanadan?» (standart: bugun; o'tgan sana — ogohlantirish)
  const nw = l => (l || []).map(Number).sort((a, b) => a - b).join();
  const daysChanged = () => !!link && !!WDS[v.days] && nw(WDS[v.days]) !== nw(link.weekdays);
  const efPast = () => daysChanged() && v.ef && v.ef < iso();
  // Chegaralar: tasdiqlangan maosh (lockedUntil) va o'tgan sana huquqi — guruh ma'lumotidan (server baribir tekshiradi)
  const det = link ? await api(`/api/groups/${encodeURIComponent(link.id)}`).catch(() => null) : null;
  const lockedUntil = det?.schedule?.lockedUntil || ''; const canBack = det?.schedule ? !!det.schedule.canBackdate : ['admin', 'boshliq'].includes(store.cab);
  const efMin = !canBack ? iso() : lockedUntil ? (() => { const x = new Date(`${lockedUntil}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); })() : '';
  // To'qnashuv: boshqa faol guruh, hafta kunlari kesishadi va vaqt oralig'i ustma-ust tushadi
  const others = () => all.filter(x => x.id !== link?.id && x.timeStart && (x.weekdays || []).some(d => (WDS[v.days] || []).includes(Number(d))));
  const overlap = (x, t) => toM(x.timeStart) < toM(t) + 90 && toM(t) < toM(x.timeStart) + (Number(x.duration) || 90);
  const busyRoom = t => !!v.roomId && others().some(x => (x.roomId === v.roomId || `room-${x.roomId}` === v.roomId) && overlap(x, t));
  const tch = (l, cur) => [['', '—'], ...emp().filter(e => isTeacher(e, l) || e.id === cur).map(e => [e.id, e.name])];
  const OV = 'position:absolute;inset:0;opacity:0;cursor:pointer;width:100%';
  const pick = (attr, opts, val, shown) => `<b style="position:relative;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${esc(shown)} ▾<select ${attr} style="${OV}">${opts.map(([k, l, dis]) => `<option value="${esc(k)}" ${String(k) === String(val) ? 'selected' : ''} ${dis ? 'disabled' : ''}>${esc(l)}</option>`).join('')}</select></b>`;
  const R = (lab, sub, right) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${lab}${sub ? `<div style="font-size:11.5px;color:#4A5873">${sub}</div>` : ''}</span>${right}</div>`;
  const LN = LANGS.find(x => x[0] === lang)?.[1] || '';
  const body = () => {
    const tOpts = [['', '—'], ...slots.map(t => [t, `${t}${busyRoom(t) ? ' · band' : ''}`, busyRoom(t)]), ...(v.timeStart && !slots.includes(v.timeStart) ? [[v.timeStart, v.timeStart]] : [])];
    const rOpts = [['', '—'], ...(rm.rooms || []).map(r => [r.id, r.name])];
    return R('Dars kunlari', '', pick('data-f="days"', [['', '—'], ...Object.entries(DAYS)], v.days, DAYS[v.days] || '—'))
      + (daysChanged() ? R('Qaysi sanadan?', efPast() ? `<span style="color:#9A3412;font-weight:600">O'tgan sana: shu kundan davomat va ustoz maoshi yangi kunlar bo'yicha qayta hisoblanadi</span>` : `Shu sanagacha davomat va ustoz maoshi avvalgi kunlar bo'yicha saqlanadi${!canBack ? " · o'tgan sana — faqat admin/boshliq" : lockedUntil ? ` · ${dateLabel(lockedUntil)} gacha maosh tasdiqlangan` : ''}`,
        `<input data-f="ef" type="date" value="${esc(v.ef)}" max="${iso()}"${efMin ? ` min="${efMin}"` : ''}${canBack ? '' : ' readonly'} aria-label="Qaysi sanadan" style="border:0;background:transparent;text-align:right;font:inherit;font-weight:700;color:#16233B;outline:none;width:130px">`) : '')
      + R('Dars soati', `${slots.join(' · ')} (90 daq)`, pick('data-f="timeStart"', tOpts, v.timeStart, v.timeStart || '—'))
      + R('Xona', `${(rm.rooms || []).map(r => String(r.name).replace(/-xona$/, '')).join(', ')} · har biri ${(rm.rooms || [])[0]?.capacity || 16} o'rin`, pick('data-f="roomId"', rOpts, v.roomId, roomName(rm, v.roomId).replace(/-xona$/, '') || '—'))
      + (pmt ? R('Ingliz tili ustozi', '', pick('data-f="t1"', tch('english', v.t1), v.t1, short(ename(v.t1)) || '—')) + R('Matematika ustozi', '', pick('data-f="t2"', tch('math', v.t2), v.t2, short(ename(v.t2)) || '—'))
        : R(`${LN} ustozi`, '', pick('data-f="t1"', tch(lang, v.t1), v.t1, short(ename(v.t1)) || '—')))
      + R('Telegram guruh', '', `<input data-f="telegram" value="${esc(v.telegram)}" placeholder="https://t.me/+…" inputmode="url" aria-label="Telegram guruh havolasi" style="min-width:0;width:190px;border:0;background:transparent;text-align:right;font:inherit;font-weight:700;color:#16233B;outline:none">`);
  };
  return { nobar: true, html: `<style>.scr{gap:12px} .j2ge>:last-child{border-bottom:none!important}</style>${subhead(`${pmt ? 'PMT' : LN} · ${pmt ? 'PMT guruhlari' : "yo'nalish guruhlari"}`, `${label} — tahrirlash`, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <section class="g j2ge" style="border-radius:20px;padding:14px" data-body>${body()}</section>
    <section class="g" style="border-radius:20px;padding:14px;background:rgba(194,65,12,.08)"><div style="font-size:12px;color:#33415C;line-height:1.45">⚠ Band slotlar kulrang · xona, vaqt yoki ustoz to'qnashsa saqlab bo'lmaydi · Telegram havolasiz saqlanmaydi</div></section>
    <div style="display:flex;gap:10px"><button type="button" data-x style="flex:1;padding:12px;border:0;border-radius:14px;background:rgba(255,255,255,.8);color:#16233B;font-weight:700;font-size:13.5px">Bekor qilish</button><button type="button" data-ok style="flex:1;padding:12px;border:0;border-radius:14px;background:#27519F;color:#FFFFFF;font-weight:700;font-size:13.5px">Saqlash</button></div>`,
    mount(el) {
      const home = pmt ? '/acad/pmt' : '/acad/groups?lang=' + lang;
      if (!canEdit()) el.querySelector('[data-ok]').disabled = true;
      const box = el.querySelector('[data-body]');
      const wire = () => box.querySelectorAll('[data-f]').forEach(i => { i.onchange = () => { v[i.dataset.f] = i.value.trim(); if (i.tagName === 'SELECT' || i.dataset.f === 'ef') { box.innerHTML = body(); wire(); } }; if (i.tagName === 'INPUT' && i.dataset.f !== 'ef') i.oninput = i.onchange; });
      wire();
      el.querySelector('[data-x]').onclick = () => back(home);
      el.querySelector('[data-ok]').onclick = async e => {
        if (!canEdit()) return;
        if (!TG_RE.test(v.telegram)) return toast('Telegram guruh havolasini kiriting (https://t.me/…)', true);
        if (v.timeStart && v.roomId && busyRoom(v.timeStart)) return toast(`${roomName(rm, v.roomId)} shu vaqtda band`, true);
        const tIds = [v.t1, pmt ? v.t2 : ''].filter(Boolean);
        const tc = v.timeStart && others().find(x => overlap(x, v.timeStart) && [x.teacherId, x.secondTeacherId].some(t => t && tIds.includes(t)));
        if (tc) return toast(`Ustoz shu vaqtda «${tc.name}» guruhida`, true);
        if (daysChanged() && (!v.ef || v.ef > iso())) return toast("«Qaysi sanadan?» — bugun yoki o'tgan sanani tanlang", true);
        if (daysChanged() && efMin && v.ef < efMin) return toast(!canBack ? "O'tgan sanani faqat admin yoki boshliq tanlay oladi" : `${dateLabel(lockedUntil)} gacha maosh tasdiqlangan — eng erta ${dateLabel(efMin)}`, true);
        if (efPast() && !confirm(`Dars kunlari ${dateLabel(v.ef)} dan o'zgaradi (o'tgan sana). Shu kundan boshlab davomat va ustoz maoshi yangi kunlar bo'yicha qayta hisoblanadi. Davom etilsinmi?`)) return;
        const b = e.currentTarget; b.disabled = true;
        const put = grp => api(`/api/groups/${encodeURIComponent(grp.id)}`, { method: 'PUT', body: { ...(daysChanged() ? { effectiveFrom: v.ef } : {}), group: { name: grp.name, courseId: grp.courseId, teacherId: v.t1, secondTeacherId: pmt ? v.t2 : (grp.secondTeacherId || ''), days: v.days || grp.days, weekdays: WDS[v.days] || grp.weekdays, timeStart: v.timeStart || grp.timeStart, duration: grp.duration || 90, roomId: v.roomId, tags: grp.tags || [], startDate: grp.startDate, endDate: grp.endDate, telegramLink: v.telegram, archived: false } } });
        try {
          if (link) await put(link);
          else {
            // Bog'lanmagan raqam — sotuv ro'yxatiga yoziladi; ro'yxat ochilganda server uni guruhga aylantiradi, keyin xona va Telegram o'sha guruhga
            const next = { ...g, number: n, days: v.days, timeStart: v.timeStart, timeEnd: v.timeStart ? plus90(v.timeStart) : '', updatedAt: new Date().toISOString(), updatedBy: store.user?.name || '' };
            if (pmt) { next.englishTeacherId = v.t1; next.mathTeacherId = v.t2; } else next.teacherId = v.t1;
            await saveList(lang, [...list.filter(x => Number(x.number) !== n), next].sort((a, c) => a.number - c.number));
            const nl = (await groupsList(true).catch(() => ({ groups: [] }))).groups?.find(x => x.salesLang === lang && Number(x.salesNumber) === n);
            if (nl) await api(`/api/groups/${encodeURIComponent(nl.id)}/slot`, { method: 'PATCH', body: { roomId: v.roomId, telegramLink: v.telegram } });
          }
          await Promise.all([loadState(true).catch(() => {}), groupsList(true).catch(() => {})]);
          toast('Saqlandi'); back(home);
        } catch (err) { toast(err.message, true); b.disabled = false; }
      };
    } };
});

// ── J-AcadTrial: sinov darsidagi lidlar ─────────────────────────────────────
route('/acad/trial', async ({ q }) => {
  // Tashriflar: tashrif sanasi o'tgan lidlar — holat Keldi / Kelmadi (Lidlar V2 bosqich modeli)
  const LG = [['english', 'Ingliz'], ['german', 'Nemis'], ['korean', 'Koreys'], ['russian', 'Rus'], ['math', 'Matematika'], ['pmt', 'PMT']];
  const lang = q.lang || 'english';
  // Manba: /api/v2/trials (desktop «Sinov darslari» bilan bir xil; ustozga server faqat o'z guruhlarini beradi)
  const r = await api('/api/v2/trials').catch(() => ({ items: [] }));
  const today = iso();
  const list = (r.items || []).filter(x => (x.language || 'english') === lang && x.date && x.date < today).map(x => ({ l: x, v: { d: x.date, t: String(x.time || '').slice(0, 5), g: x.group, tn: short(x.teacher) } })).sort((x, y) => y.v.d.localeCompare(x.v.d));
  const dm = d => `${d.slice(8, 10)}.${d.slice(5, 7)}`;
  const R = 'display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px';
  const TG = { kelmadi: ['Kelmadi', 'background:rgba(180,35,24,.1);color:#B42318'], keldi: ['Keldi', 'background:rgba(21,128,61,.12);color:#15803D'], reja: ['Belgilanmagan', 'background:rgba(22,35,59,.07);color:#33415C'] };
  const tag = st => { const t = TG[st] || TG.reja; return `<span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:9px;${t[1]}">${t[0]}</span>`; };
  const pill = (k, l) => `<button type="button" data-lg="${k}" style="white-space:nowrap;flex-shrink:0;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;${k === lang ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`;
  const html = `<style>.scr{gap:12px} .j2v>:last-child{border-bottom:none!important}</style><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted}">Jami: ${list.length} ta · oʻtgan</div><div style="font-size:19px;font-weight:700">Tashriflar</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <div style="display:flex;gap:6px;overflow:hidden;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${LG.map(([k, l]) => pill(k, l)).join('')}</div>
    <section class="g j2v" style="border-radius:20px;padding:14px">${list.length ? list.slice(0, 40).map(({ l, v }) => `<a href="#/lead/${encodeURIComponent(l.id)}" style="${R};color:#16233B"><span>${esc(l.name || '—')}<div style="font-size:11.5px;color:#4A5873">${esc([v.g || '—', dm(v.d), v.t || '—', v.tn || '—'].join(' · '))}</div></span>${tag(l.state)}</a>`).join('') : `<div style="${R}"><span>Tashrif yoʻq</span><b>—</b></div>`}</section>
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
  const [y, m] = mk.split('-').map(Number); const prev = iso(new Date(y, m - 2, 1)).slice(0, 7);
  const G = 'display:grid;grid-template-columns:1.8fr .5fr .5fr .5fr;gap:6px';
  // Kanvas: oy — sarlavha ustida (bosilsa oldingi/joriy oy almashadi), tugmalarsiz
  return { html: `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;min-width:0"><button type="button" data-m="${mk === monthKey() ? prev : monthKey()}" aria-label="Oyni almashtirish" style="border:0;background:none;padding:0;font:inherit;font-size:13px;color:${C.muted};font-weight:500">${esc(mk)}</button><h1 class="h" style="margin:0;font-size:26px;font-weight:700;letter-spacing:-0.4px;color:#16233B">O'qituvchilar reytingi</h1></div></div>
    <div style="font-size:12.5px;color:${C.muted}">Reyting davomat % va o'quvchilarning «Siz ustozni baholang» bahosi o'rtachasi asosida</div>
    <div class="g" style="border-radius:22px;padding:14px;display:flex;flex-direction:column"><div style="${G};font-size:11px;font-weight:700;letter-spacing:.3px;text-transform:uppercase;color:${C.muted};padding-bottom:6px;border-bottom:1px solid rgba(22,35,59,0.10)"><span>Ustoz</span><span>O'q.</span><span>Dav.</span><span>Baho</span></div>${st.map(t => `<a href="#/acad/teacher/${encodeURIComponent(t.id)}" style="${G};font-size:13px;padding:8px 0;border-bottom:1px solid rgba(22,35,59,0.06);align-items:center;color:#16233B;text-decoration:none"><span style="font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(t.name)}</span><span>${t.stu}</span><span>${t.att}%</span><span>${t.rate == null ? '—' : t.rate.toFixed(1)}</span></a>`).join('') || `<div style="font-size:13px;padding:8px 0;color:${C.muted}">O'qituvchilar yo'q</div>`}</div>`,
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
  const G = 'border-radius:22px;padding:14px;display:flex;flex-direction:column;gap:12px';
  const H2 = t => `<div style="display:flex;justify-content:space-between;align-items:center"><h2 style="margin:0;font-size:16px;font-weight:700;color:#16233B">${esc(t)}</h2></div>`;
  const KV = (k, v) => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13.5px"><span style="color:${C.muted}">${esc(k)}</span><span style="font-weight:600;text-align:right">${esc(v)}</span></div>`;
  const muted = t => `<div style="font-size:13px;color:${C.muted}">${esc(t)}</div>`;
  const pickBtn = ['admin', 'rop'].includes(store.cab) ? `<button type="button" class="g" data-pick aria-label="Ustozni tanlash" style="width:44px;height:44px;border-radius:22px;color:#16233B;display:flex;align-items:center;justify-content:center;flex-shrink:0;padding:0">${svg('users', 20)}</button>` : '';
  return { html: `<div style="display:flex;align-items:center;gap:10px"><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted};font-weight:500">O'quvchini tekshirish</div><h1 class="h" style="margin:0;font-size:26px;font-weight:700;letter-spacing:-0.4px;color:#16233B">Ustoz profili</h1></div>${pickBtn}</div>
    <div class="g" style="${G};gap:8px">${KV('Ustoz', `${st.name} · ${e.branch || 'Asosiy'}`)}${KV("O'quvchilar", `${st.stu} ta`)}</div>
    <div style="display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px">${statBox('Oy rejasi', String(st.sch ?? 0))}${statBox("O'tilgan", String(st.held ?? 0))}${statBox('Bu oy maoshi', fmt(salary) + " so'm")}</div>
    <div class="g" style="${G}">${H2('Bugungi probniy darslar')}${trials.length ? trials.map(l => `<div style="display:flex;justify-content:space-between;gap:10px;font-size:13px"><span>${esc(l.name)}</span><span style="color:${C.muted}">${esc((l.englishTrialGroup || l.pmtTrialGroup)?.groupName || '')}</span></div>`).join('') : muted("Bugun probniy darslar yo'q")}</div>
    <div class="g" style="${G}">${H2("Mening o'quvchilarim")}${myGroups.length ? myGroups.map(g => `<a href="#/group/${encodeURIComponent(g.id)}" style="display:flex;justify-content:space-between;gap:10px;font-size:13px;color:#16233B"><span style="font-weight:600">${esc(g.name)}</span><span style="color:${C.muted}">${g.counts?.active || 0} o'quvchi · ${esc(g.timeStart || '')} ›</span></a>`).join('') : muted("O'quvchilar yo'q")}</div>`,
    mount(el) {
      el.querySelector('[data-pick]') && (el.querySelector('[data-pick]').onclick = async () => {
        const list = (await teacherStats(mk)).filter(t => t.id);
        sheet(`<h3>Ustozni tanlash</h3>${list.map(t => `<button type="button" class="row" data-t="${esc(t.id)}">${avatar(t.name, 36)}<div class="m"><div class="tt">${esc(t.name)}</div><div class="ss">${t.stu} o'quvchi</div></div></button>`).join('')}`, { onMount: (s2, close) => s2.querySelectorAll('[data-t]').forEach(b => b.onclick = () => { close(); go('/acad/teacher/' + encodeURIComponent(b.dataset.t), true); }) });
      });
    } };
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
  const tabs = `<div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none">${[['muqova', 'Muqova'], ['malumot', "Ma'lumot"], ['jadval', 'Jadval'], ['kurs', 'Kurs rejasi']].map(([k, l]) => `<button type="button" data-tv="${k}" style="border:0;font-family:inherit;line-height:normal;white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;${v === k ? 'background:#16233B;color:#fff' : 'background:rgba(255,255,255,.7);color:#33415C'}">${l}</button>`).join('')}</div>`;
  const kvr = (k, val, href = '') => `<${href ? `a href="${href}"` : 'div'} style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px;color:${C.navy}"><span style="min-width:0">${esc(k)}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${val}</b></${href ? 'a' : 'div'}>`;
  // Darslar soni — darslik ro'yxatidan (1-qism: en-part1.json, keyingilari: kurs rejasidagi oraliq «L25–48»)
  const tb = await api('/api/v2/textbook/en-part1').catch(() => null);
  const nLes = p => { const k = Number(String(p.id || '').replace(/\D/g, '')); if (tb && k === tb.part) return tb.lessons.length; const pl = (tb?.plan || []).find(x => x.part === k); const m = /L(\d+)\D+(\d+)/.exec(pl?.range || ''); return m ? Number(m[2]) - Number(m[1]) + 1 : '—'; };
  const n1 = tb ? tb.lessons.length : null;
  const info = `<style>.j2tb>:last-child{border-bottom:none!important}</style><section class="g j2tb" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Ma'lumot</b>${kvr('Daraja', esc(parts.length ? `${parts[0].level} ${parts[parts.length - 1].level}` : '—'))}${kvr('Narx', `${fmt(price)} so'm / qism`)}${kvr('Jadval', n1 ? `${n1} dars · ${Math.ceil(n1 / 3)} hafta` : '—')}${kvr('Kurs rejasi', `${n1 ?? '—'} mavzu <span style="color:#4A5873">›</span>`, '#/acad/textbook?v=kurs')}</section>`;
  if (v !== 'kurs') {
    const covers = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${parts.map(p => `<div class="g" style="border-radius:18px;padding:10px"><div class="h" style="height:92px;border-radius:12px;background:linear-gradient(160deg,#3568C4,#27519F);color:#fff;display:grid;place-items:center;font-weight:800;font-size:18px">${esc(p.level)}<span style="font-size:12px;font-weight:600">${esc(p.label.split('·')[1] || '')}</span></div><div style="font-size:12.5px;font-weight:700;margin-top:8px">${esc(p.label)}</div><div style="font-size:11.5px;color:#4A5873">muqova · ${nLes(p)} dars</div></div>`).join('')}</div>`;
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
