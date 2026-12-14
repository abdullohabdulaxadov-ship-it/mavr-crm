// Lid bosqichlari v4 (kanvas M-DarsgaYozish, M-VaqtinchalikOquvchi; 2026-12-15):
//   «Darsga yozildi» → guruh tanlash (avval Ochilayotgan) → vaqtinchalik o'quvchi (POST /api/students/enroll)
//   «2+6 tasdiqlandi» (POST /api/students/enroll/confirm) · «Faollashtirish» (POST /api/students/enroll/activate)
//   Lid kartasidagi guruh bloki: enrollBlock(l) + mountEnrollBlock(el, l)
import { api, esc, toast, sheet, iso, store } from '../core.js';
import { groupsList, daysLabel, staffName } from './teach.js';

const CAT = [['2+6', '2+6'], ['kk', 'Kelajak kasblari'], ['naqd', 'Naqd']];
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const dm = d => { if (!d) return ''; const [y, m, dd] = String(d).split('-'); return `${Number(dd)}-${['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'][Number(m)]}`; };
const chipS = on => `flex:1;min-height:40px;padding:6px 4px;border-radius:12px;font:700 13px Inter,system-ui,sans-serif;border:${on ? '0' : '1px solid #C7D3EA'};background:${on ? '#16233B' : '#fff'};color:${on ? '#fff' : '#16233B'}`;
const segS = on => `flex:1;height:36px;border:0;border-radius:10px;font:600 13px Inter,system-ui,sans-serif;background:${on ? '#16233B' : 'transparent'};color:${on ? '#fff' : '#4A5873'}`;
const lbl = t => `<div style="font-size:11px;font-weight:700;letter-spacing:.06em;color:#6B7A95">${t}</div>`;
const head = (t, s) => `<div><h3 style="margin:0;font-size:21px">${esc(t)}</h3><div style="font-size:12.5px;color:#4A5873">${esc(s)}</div></div>`;
const foot = ok => `<div style="display:flex;gap:10px"><button type="button" data-x style="flex:1;height:48px;border:0;border-radius:15px;background:#fff;font-weight:700;font-size:14px;color:#16233B">Bekor qilish</button><button type="button" data-ok style="flex:1.4;height:48px;border:0;border-radius:15px;background:#27519F;color:#fff;font-weight:700;font-size:14px">${ok}</button></div>`;

const nameLang = n => /^PMT/i.test(n) ? 'pmt' : /^D\s*\d/i.test(n) ? 'german' : /^K\s*\d/i.test(n) ? 'korean' : /^A\s*-?\d/i.test(n) ? 'english' : '';
const WDN = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'];
const daysTxt = g => g.days === 'toq' || (g.weekdays || []).join() === '1,3,5' ? 'Toq · Du-Chor-Ju' : g.days === 'juft' || (g.weekdays || []).join() === '2,4,6' ? 'Juft · Se-Pay-Sha' : (g.weekdays || []).map(d => WDN[d]).join('-');
const avaSrc = a => a && /^\/?images\//.test(a) ? (a.startsWith('/') ? a : '/' + a) : '';
// Guruh kartasi (Darsga yozish / O'tkazish): vaqt, xona, ustoz, boshlanish yoki o'tilgan darslar, o'quvchilar ro'yxati (menejeri bilan)
export function richCard(g, { on = false, cur = false, open = false } = {}) {
  const up = g.status === 'upcoming';
  const meta = [daysTxt(g), g.timeStart ? `${g.timeStart}–${g.timeEnd}` : '', g.room].filter(Boolean).join(' · ');
  const info = up ? (g.startDate ? `Boshlanish: <b>${dm(g.startDate)}</b>${g.daysToStart != null ? ` · ${g.daysToStart} kun qoldi` : ''}` : 'Boshlanish sanasi belgilanmagan')
    : `<b>${g.lessonsDone}</b> dars o'tildi · ${g.months ? g.months + ' oy' : '1 oydan kam'}${g.startDate ? ` · ${dm(g.startDate)} dan` : ''}`;
  const av = avaSrc(g.teacherAvatar);
  return `<div style="border-radius:15px;${cur ? 'opacity:.55;' : ''}${on ? 'border:2px solid #27519F;background:#E6EEFB' : 'border:1px solid rgba(22,35,59,.1);background:#fff'}">
    <button type="button" ${cur ? 'disabled' : `data-g="${esc(g.id)}"`} style="display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;border:0;background:none;padding:11px 12px 6px;font-family:inherit;color:#16233B">
      <span style="width:20px;height:20px;margin-top:2px;border-radius:50%;box-sizing:border-box;flex-shrink:0;border:${on ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span>
      <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
        <span style="display:flex;align-items:center;gap:6px"><b style="font-size:15px">${esc(g.name)}</b>${g.level ? `<span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:7px;color:#5B21B6;background:#EDE9FE">${esc(g.level)}</span>` : ''}${cur ? '<span style="font-size:10px;font-weight:800;color:#4A5873">HOZIRGI</span>' : ''}<span style="flex:1"></span><span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:8px;white-space:nowrap;${up ? 'color:#B54708;background:#FEF0C7' : 'color:#15803D;background:#DCF5E5'}">${g.count}${g.capacity ? '/' + g.capacity : ''} kishi</span></span>
        <span style="font-size:12px;color:#33415C;font-weight:600">${esc(meta)}</span>
        ${g.teacher ? `<span style="display:flex;align-items:center;gap:6px;font-size:12px;color:#33415C">${av ? `<img src="${esc(av)}" alt="" style="width:20px;height:20px;border-radius:50%;object-fit:cover">` : ''}${esc(g.teacher)}</span>` : ''}
        <span style="font-size:12px;color:#4A5873">${info}${g.tempCount ? ` · <span style="color:#B54708">${g.tempCount} vaqtinchalik</span>` : ''}</span>
      </span></button>
    ${g.members?.length ? `<button type="button" data-mem="${esc(g.id)}" style="border:0;background:none;padding:0 12px 9px 42px;font:700 12px Inter,system-ui,sans-serif;color:#27519F">O'quvchilar (${g.members.length}) ${open ? '▴' : '▾'}</button>
      ${open ? `<div style="padding:0 12px 10px 42px;display:flex;flex-direction:column;gap:3px">${g.members.map(m => `<div style="display:flex;gap:8px;font-size:12px;color:#16233B"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}${m.temporary ? ' <span style="color:#B54708;font-weight:700">· vaqt.</span>' : ''}</span><span style="color:#4A5873;white-space:nowrap">${esc(m.manager || '—')}</span></div>`).join('')}</div>` : ''}` : ''}</div>`;
}
async function groupData() { return api('/api/students/enroll/groups'); }

function langOk(g, lang) { const s = g.salesLang || nameLang(String(g.name || '').trim()); return !s ? lang !== 'pmt' : s === lang; }

// Guruh tanlash oynasi (2-qadam): balandligi doim bir xil, tepa (filtrlar) va past (tugma) qotib turadi, faqat ro'yxat aylanadi
const LVLS = ["Boshlang'ich", 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
const isOdd = g => g.days === 'toq' || (g.weekdays || []).join() === '1,3,5';
const isEven = g => g.days === 'juft' || (g.weekdays || []).join() === '2,4,6';
async function pickerSheet(l, { title, sub, curId = '', okLabel, extraFoot = () => '', bindExtra = () => {}, onOk }) {
  let gl; try { gl = await groupData(); } catch (e) { return toast(e.message, true); }
  const lang = l.language || 'english';
  const all = (gl.groups || []).filter(g => g.status !== 'finished' && langOk(g, lang));
  const st = { tab: all.some(g => g.status === 'upcoming') ? 'o' : 'm', days: '', lvl: '', gid: '', open: '' };
  const byTab = () => all.filter(g => st.tab === 'o' ? g.status === 'upcoming' : st.tab === 'm' ? g.status === 'active' : true);
  const list = () => byTab().filter(g => (!st.days || (st.days === 'toq' ? isOdd(g) : isEven(g))) && (!st.lvl || (g.level || '') === st.lvl));
  const lvls = () => LVLS.filter(x => byTab().some(g => g.level === x)).concat([...new Set(byTab().map(g => g.level).filter(x => x && !LVLS.includes(x)))]);
  const chip = (on, attrs, t) => `<button type="button" ${attrs} style="flex:none;height:32px;padding:0 12px;border-radius:16px;font:600 12.5px Inter,system-ui,sans-serif;border:${on ? '0' : '1px solid #C7D3EA'};background:${on ? '#27519F' : '#fff'};color:${on ? '#fff' : '#33415C'}">${t}</button>`;
  const cnt = k => all.filter(g => k === 'o' ? g.status === 'upcoming' : k === 'm' ? g.status === 'active' : true).length;
  const top = () => `${head(title, sub)}
    <div style="display:flex;padding:4px;border-radius:14px;background:rgba(22,35,59,.06);gap:4px">${[['o', `Ochilayotgan · ${cnt('o')}`], ['m', `Mavjud · ${cnt('m')}`], ['h', 'Hammasi']].map(([k, t]) => `<button type="button" data-tab="${k}" style="${segS(st.tab === k)}">${t}</button>`).join('')}</div>
    <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;margin:0 -16px;padding:0 16px">${chip(!st.days, 'data-dy=""', 'Barcha kunlar')}${chip(st.days === 'toq', 'data-dy="toq"', 'Toq')}${chip(st.days === 'juft', 'data-dy="juft"', 'Juft')}${lvls().length ? '<span style="flex:none;width:1px;background:#C7D3EA;margin:4px 2px"></span>' + chip(!st.lvl, 'data-lv=""', 'Barcha darajalar') + lvls().map(x => chip(st.lvl === x, `data-lv="${esc(x)}"`, esc(x))).join('') : ''}</div>`;
  const mid = () => list().map(g => richCard(g, { on: st.gid === g.id, cur: g.id === curId, open: st.open === g.id })).join('') || `<div style="font-size:13px;color:#4A5873;padding:24px 0;text-align:center">Mos guruh yo'q — filtrni o'zgartiring</div>`;
  const body = () => `<div style="flex:none;display:flex;flex-direction:column;gap:10px;padding-bottom:10px">${top()}</div>
    <div data-mid style="flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px;margin:0 -16px;padding:2px 16px 10px">${mid()}</div>
    <div style="flex:none;display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid rgba(22,35,59,.08)">${extraFoot()}${foot(okLabel)}</div>`;
  sheet(body(), { onMount: (s, close) => {
    s.classList.add('cs');
    s.style.cssText += ';height:88vh;max-height:88vh;overflow:hidden;display:flex;flex-direction:column;gap:0';
    const paint = (keepScroll = true) => { const m = s.querySelector('[data-mid]'); const y = keepScroll && m ? m.scrollTop : 0; s.innerHTML = `<div class="grab" style="flex:none;margin-bottom:8px"></div>${body()}`; const m2 = s.querySelector('[data-mid]'); if (m2) m2.scrollTop = y; bind(); };
    const bind = () => {
      s.querySelector('[data-x]').onclick = close;
      s.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.lvl = ''; paint(false); });
      s.querySelectorAll('[data-dy]').forEach(b => b.onclick = () => { st.days = b.dataset.dy; paint(false); });
      s.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { st.lvl = b.dataset.lv; paint(false); });
      s.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { st.gid = b.dataset.g; paint(); });
      s.querySelectorAll('[data-mem]').forEach(b => b.onclick = () => { st.open = st.open === b.dataset.mem ? '' : b.dataset.mem; paint(); });
      bindExtra(s, st);
      s.querySelector('[data-ok]').onclick = async ev => {
        if (!st.gid) return toast('Guruhni tanlang', true);
        const b = ev.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = 'Saqlanmoqda…';
        try { await onOk(st, close); } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = t; }
      };
    };
    bind();
  } });
}

// 1-qadam: toifa (va 2+6 / KK uchun ro'yxatdan o'tish), 2-qadam: guruh
export async function enrollSheet(l) {
  const lang = l.language || 'english';
  const st = { cat: /2\+6/.test(l.twoSixCategory || '') ? '2+6' : '', reg: null, regAt: iso(new Date()), sms: true };
  const opt = (k, t, sub) => `<button type="button" data-cat="${k}" style="display:flex;align-items:center;gap:12px;width:100%;text-align:left;min-height:62px;padding:10px 14px;border-radius:16px;font-family:inherit;color:#16233B;${st.cat === k ? 'border:2px solid #27519F;background:#E6EEFB' : 'border:1px solid rgba(22,35,59,.1);background:#fff'}"><span style="width:20px;height:20px;border-radius:50%;box-sizing:border-box;flex-shrink:0;border:${st.cat === k ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span><span style="flex:1"><b style="font-size:15px">${t}</b><div style="font-size:12px;color:#4A5873">${sub}</div></span></button>`;
  const body = () => `${head('Darsga yozish · 1/2', `${l.name || ''} · ${({ english: 'Ingliz tili', german: 'Nemis tili', korean: 'Koreys tili', pmt: 'PMT' })[lang] || lang}`)}
    ${lbl("O'QUVCHI TOIFASI")}
    ${opt('2+6', '2+6', "tasdiqlanmaguncha qarz yozilmaydi")}${opt('kk', 'Kelajak kasblari', "tasdiqlanmaguncha qarz yozilmaydi")}${opt('naqd', 'Naqd', "guruh boshlangan kundan hisob yoziladi")}
    ${st.cat && st.cat !== 'naqd' ? `${lbl(st.cat === '2+6' ? "2+6 PLATFORMASIDA RO'YXATDAN O'TDIMI?" : "RO'YXATDAN O'TDIMI?")}<div style="display:flex;gap:6px"><button type="button" data-reg="1" style="${chipS(st.reg === true)}">Ha</button><button type="button" data-reg="0" style="${chipS(st.reg === false)}">Yo'q</button></div>
      ${st.reg ? `<label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:12px;padding:6px 12px;font-size:13.5px"><span style="color:#4A5873">Ro'yxatdan o'tgan sana</span><input type="date" data-regat value="${esc(st.regAt)}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent;color:#16233B"></label>` : ''}` : ''}
    <label style="display:flex;gap:10px;align-items:center;font-size:13.5px;font-weight:600"><input type="checkbox" data-sms ${st.sms ? 'checked' : ''} style="width:20px;height:20px">Student App login-parolini SMS qilib yuborish</label>
    ${foot('Keyingi: guruh tanlash →')}`;
  sheet(body(), { onMount: (s, close) => {
    s.classList.add('cs');
    const paint = () => { s.innerHTML = `<div class="grab"></div>${body()}`; bind(); };
    const bind = () => {
      s.querySelector('[data-x]').onclick = close;
      s.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { st.cat = b.dataset.cat; paint(); });
      s.querySelectorAll('[data-reg]').forEach(b => b.onclick = () => { st.reg = b.dataset.reg === '1'; paint(); });
      const ra = s.querySelector('[data-regat]'); if (ra) ra.onchange = () => { st.regAt = ra.value; };
      const sm = s.querySelector('[data-sms]'); if (sm) sm.onchange = () => { st.sms = sm.checked; };
      s.querySelector('[data-ok]').onclick = () => {
        if (!st.cat) return toast('Toifani tanlang', true);
        if (st.cat !== 'naqd' && st.reg === null) return toast("Ro'yxatdan o'tganini belgilang", true);
        close();
        pickerSheet(l, { title: 'Darsga yozish · 2/2', sub: `${l.name || ''} · ${({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[st.cat]}`, okLabel: 'Darsga yozish',
          extraFoot: () => `<button type="button" data-back1 style="align-self:flex-start;border:0;background:none;padding:0;font:700 13px Inter,system-ui,sans-serif;color:#27519F">← Toifani o'zgartirish</button>`,
          bindExtra: (s2) => { const b = s2.querySelector('[data-back1]'); if (b) b.onclick = () => enrollSheet({ ...l, twoSixCategory: st.cat === '2+6' ? '2+6' : l.twoSixCategory }); },
          onOk: async (ps, close2) => {
            const r = await api('/api/students/enroll', { method: 'POST', body: { leadId: l.id, groupId: ps.gid, category: st.cat, registered: !!st.reg, registeredAt: st.reg ? st.regAt : undefined, sms: st.sms, expectedLeadUpdatedAt: l.updatedAt } });
            close2(); toast(`${r.groupName}: darsga yozildi · guruhda ${r.count} kishi${r.appLogin?.login ? ' · login ' + r.appLogin.login : ''}`); refresh();
          } });
      };
    };
    bind();
  } });
}

export async function transferSheet(l) {
  const en = l.enroll || {};
  let date = iso(new Date());
  pickerSheet(l, { title: "Boshqa guruhga o'tkazish", sub: `${l.name || ''} · hozir ${en.groupName || ''} · vaqtinchalik`, curId: en.groupId, okLabel: "O'tkazish",
    extraFoot: () => `<label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:12px;padding:6px 12px;font-size:13.5px"><span style="color:#4A5873">Qaysi kundan</span><input type="date" data-d value="${esc(date)}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent;color:#16233B"></label>`,
    bindExtra: s => { const d = s.querySelector('[data-d]'); if (d) d.onchange = () => { date = d.value; }; },
    onOk: async (ps, close) => {
      const r = await api('/api/students/enroll/transfer', { method: 'POST', body: { leadId: l.id, toGroupId: ps.gid, date } });
      close(); toast(`«${r.groupName}» guruhiga o'tkazildi`); refresh();
    } });
}

const isTwoSixLike = en => en && en.category && en.category !== 'naqd';

export function confirmSheet(l, thenActivate = false) {
  const en = l.enroll || {};
  sheet(`${head(`${en.category === 'kk' ? 'Kelajak kasblari' : '2+6'} tasdiqlandi`, `Tasdiqlangan kundan hisob va ustoz oyligi yoziladi`)}
    <label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:12px;padding:8px 12px;font-size:13.5px"><span style="color:#4A5873">Tasdiqlangan sana</span><input type="date" data-d value="${esc(iso(new Date()))}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent;color:#16233B"></label>
    ${foot(thenActivate ? 'Tasdiqlash va faollashtirish' : 'Saqlash')}`, { onMount: (s, close) => {
    s.classList.add('cs');
    s.querySelector('[data-x]').onclick = close;
    s.querySelector('[data-ok]').onclick = async ev => {
      const d = s.querySelector('[data-d]').value; if (!d) return toast('Sanani kiriting', true);
      ev.currentTarget.disabled = true;
      try {
        await api('/api/students/enroll/confirm', { method: 'POST', body: { leadId: l.id, date: d } });
        if (thenActivate) await api('/api/students/enroll/activate', { method: 'POST', body: { leadId: l.id, date: d } });
        close(); toast(thenActivate ? 'Faollashtirildi' : `Tasdiqlandi: ${dm(d)} dan hisob`); refresh();
      } catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; }
    };
  } });
}

export function activateSheet(l) {
  const en = l.enroll || {};
  if (!en.studentId) return toast("Avval «Darsga yozildi» orqali guruhga yozing", true);
  if (isTwoSixLike(en) && !en.confirmedAt) return confirmSheet(l, true);
  sheet(`${head('Faollashtirish', `${l.name || ''} · ${en.groupName || ''}`)}
    <div style="font-size:14px;line-height:1.5;color:#33415C">O'quvchi faol bo'ladi, lid «Faollashtirish · to'lov» bosqichiga o'tadi. To'lovni o'quvchi kassasida kiriting.</div>
    ${foot('Faollashtirish')}`, { onMount: (s, close) => {
    s.classList.add('cs');
    s.querySelector('[data-x]').onclick = close;
    s.querySelector('[data-ok]').onclick = async ev => {
      ev.currentTarget.disabled = true;
      try { await api('/api/students/enroll/activate', { method: 'POST', body: { leadId: l.id } }); close(); toast('Faollashtirildi'); refresh(); }
      catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; }
    };
  } });
}

// Lid kartasidagi guruh bloki (kanvas M-VaqtinchalikOquvchi)
export function enrollBlock(l) {
  const en = l.enroll; if (!en?.studentId) return '';
  const active = !!en.activatedAt || !!l.activeStudentId;
  const tag = active ? ['Faol', '#15803D', '#DCF5E5'] : isTwoSixLike(en) && !en.confirmedAt ? [`Vaqtinchalik · ${en.category === 'kk' ? 'KK' : '2+6'} tasdiqlanmagan`, '#B54708', '#FEF0C7'] : ['Vaqtinchalik', '#B54708', '#FEF0C7'];
  return `<div class="g" style="border-radius:18px;padding:12px 14px;display:flex;flex-direction:column;gap:8px">
    <div style="display:flex;align-items:center;gap:8px"><b style="font-size:16px">${esc(en.groupName || 'Guruh')}</b><span style="flex:1"></span><span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:8px;color:${tag[1]};background:${tag[2]}">${tag[0]}</span></div>
    <div style="font-size:12.5px;color:#4A5873">${esc([({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[en.category] || '', en.startDate ? 'boshlanish ' + dm(en.startDate) : '', en.confirmedAt ? 'tasdiqlandi ' + dm(en.confirmedAt) : ''].filter(Boolean).join(' · '))}</div>
    <div data-enatt style="font-size:12px;color:#4A5873"></div>
    ${active ? '' : `<button type="button" data-entr style="align-self:flex-start;border:0;background:none;padding:2px 0;font:700 13px Inter,system-ui,sans-serif;color:#27519F">↪ Guruhni almashtirish</button>`}
    ${active ? '' : `<div style="display:flex;gap:8px">${isTwoSixLike(en) && !en.confirmedAt ? `<button type="button" data-enconf style="flex:1;height:44px;border:0;border-radius:13px;background:#E6EEFB;color:#1D3E7D;font-weight:700;font-family:inherit">${en.category === 'kk' ? 'KK' : '2+6'} tasdiqlandi</button>` : ''}<button type="button" data-enact style="flex:1;height:44px;border:0;border-radius:13px;background:#15803D;color:#fff;font-weight:700;font-family:inherit">Faollashtirish</button></div>`}</div>`;
}
export function mountEnrollBlock(el, l) {
  const en = l.enroll; if (!en?.studentId) return;
  el.querySelector('[data-enconf]')?.addEventListener('click', () => confirmSheet(l));
  el.querySelector('[data-enact]')?.addEventListener('click', () => activateSheet(l));
  el.querySelector('[data-entr]')?.addEventListener('click', () => transferSheet(l));
  // Davomat (guruh jurnalidan): ✓ / ✕ kataklar
  const box = el.querySelector('[data-enatt]'); if (!box || !en.groupId) return;
  const month = iso(new Date()).slice(0, 7);
  api(`/api/groups/${encodeURIComponent(en.groupId)}/attendance?month=${month}`).then(r => {
    const marks = (r.marks || r.attendance || []).filter(m => m.studentId === en.studentId).sort((a, b) => String(a.date).localeCompare(String(b.date)));
    if (!marks.length) { box.textContent = 'Davomat hali yo‘q'; return; }
    const ok = marks.filter(m => ['present', 'late'].includes(m.status)).length;
    box.innerHTML = `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b style="font-size:11px;letter-spacing:.05em;color:#6B7A95;margin-right:4px">DAVOMAT ${ok}/${marks.length}</b>${marks.slice(-10).map(m => { const y = ['present', 'late'].includes(m.status); return `<span title="${esc(m.date)}" style="width:24px;height:24px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;${y ? 'background:#DCF5E5;color:#15803D' : 'background:#FDE8E7;color:#B42318'}">${y ? '✓' : '✕'}</span>`; }).join('')}</div>`;
  }).catch(() => { box.textContent = ''; });
}
void store;
