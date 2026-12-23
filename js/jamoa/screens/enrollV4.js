// Lid bosqichlari v4 (kanvas M-DarsgaYozish, M-VaqtinchalikOquvchi; 2026-12-15):
//   «Darsga yozildi» → guruh tanlash (avval Ochilayotgan) → vaqtinchalik o'quvchi (POST /api/students/enroll)
//   «2+6 tasdiqlandi» (POST /api/students/enroll/confirm) · «Faollashtirish» (POST /api/students/enroll/activate)
//   Lid kartasidagi guruh bloki: enrollBlock(l) + mountEnrollBlock(el, l)
import { api, esc, toast, sheet, iso, store } from '../core.js';
import { groupsList, daysLabel, staffName } from './teach.js';

const CAT = [['2+6', '2+6'], ['kk', 'Kelajak kasblari'], ['naqd', 'Naqd']];
const tdy = () => { const t = new Date(Date.now() + 5 * 3600e3 + 864e5); return t.toISOString().slice(0, 10); };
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
const ACOL = ['#3568C4', '#0E7490', '#7C3AED', '#B45309', '#15803D', '#BE185D'];
const firstLast = n => { const p = String(n || '').trim().split(/\s+/); return p.length >= 2 && !/qizi|o'g'li|o‘g‘li/i.test(p[1]) ? `${p[1]} ${p[0]}` : p.slice(0, 2).reverse().join(' '); };
export const stuAva = (m, i, sz = 26, ring = true) => { const src = m.avatar && /^(\/|https:)/.test(m.avatar) ? m.avatar : '';
  return src ? `<img src="${esc(src)}" alt="" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;flex-shrink:0;${ring ? 'border:2px solid #fff;' : ''}">`
    : `<span aria-hidden="true" style="width:${sz}px;height:${sz}px;border-radius:50%;background:${ACOL[i % 6]};color:#fff;font-size:${Math.round(sz * .4)}px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;${ring ? 'border:2px solid #fff;' : ''}">${esc(String(firstLast(m.name) || '?')[0])}</span>`; };
// Guruh kartasi (kanvas S4e): nom + daraja + son, kunlar/vaqt/xona yorliqlari, ustoz, o'quvchilar rasmlari → «O'quvchilar ›» oynasi
export function richCard(g, { on = false, cur = false } = {}) {
  const up = g.status === 'upcoming';
  const full = g.capacity && g.count >= g.capacity;
  const tag = t => `<span style="font-size:11.5px;font-weight:600;color:#33415C;background:#F1F4FA;border-radius:8px;padding:4px 8px;white-space:nowrap">${esc(t)}</span>`;
  const stat = up ? (g.startDate ? `${dm(g.startDate)} · ${g.daysToStart == null ? "ochilish kutilmoqda" : g.daysToStart + " kun qoldi"}` : 'sana belgilanmagan') : `${g.lessonsDone} dars · ${g.months ? g.months + ' oy' : '<1 oy'}`;
  const av = avaSrc(g.teacherAvatar);
  const ms = g.members || [];
  return `<div style="border-radius:18px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;${cur ? 'opacity:.5;' : ''}${on ? 'border:2px solid #27519F;background:#EEF3FC' : 'border:1px solid rgba(22,35,59,.08);background:#fff'};box-shadow:0 4px 14px rgba(22,35,59,.05)">
    ${g.locked ? `<div style="display:flex;align-items:center;gap:6px;padding:7px 10px;border-radius:11px;background:#FEE2E2;color:#B91C1C;font-size:12px;font-weight:700">🔒 Bu guruhga hozir o'quvchi qabul qilinmayapti — yetarli o'quvchi bor</div>` : ''}
    <button type="button" ${cur || g.locked ? 'disabled' : `data-g="${esc(g.id)}"`} style="display:flex;flex-direction:column;gap:8px;border:0;background:none;padding:0;text-align:left;font-family:inherit;color:#16233B;width:100%;${g.locked ? 'opacity:.55' : ''}">
      <span style="display:flex;align-items:center;gap:8px;width:100%"><span style="width:20px;height:20px;border-radius:50%;box-sizing:border-box;flex-shrink:0;border:${on ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span><b style="font-size:16px">${esc(g.name)}</b>${g.level ? `<span style="font-size:10.5px;font-weight:700;padding:3px 8px;border-radius:8px;color:#5B21B6;background:#EDE9FE">${esc(g.level)}</span>` : ''}${cur ? '<span style="font-size:10px;font-weight:800;color:#4A5873">HOZIRGI</span>' : ''}<span style="flex:1"></span><span style="font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:9px;${full ? 'color:#B42318;background:#FDE8E7' : up ? 'color:#B54708;background:#FEF0C7' : 'color:#15803D;background:#DCF5E5'}">${g.count}${g.capacity ? '/' + g.capacity : ''}</span></span>
      <span style="display:flex;gap:6px;flex-wrap:wrap;padding-left:28px">${tag(daysTxt(g))}${g.timeStart ? tag(`${g.timeStart}–${g.timeEnd}`) : ''}${g.room ? tag(g.room) : ''}</span>
      <span style="display:flex;align-items:center;gap:8px;padding-left:28px;width:100%;box-sizing:border-box">${av ? `<img src="${esc(av)}" alt="" style="width:24px;height:24px;border-radius:50%;object-fit:cover">` : ''}<span style="font-size:12.5px;font-weight:600">${esc(g.teacher || 'Ustoz belgilanmagan')}</span><span style="flex:1"></span><span style="font-size:11.5px;color:#4A5873">${stat}</span></span></button>
    ${ms.length ? `<button type="button" data-mem="${esc(g.id)}" style="display:flex;align-items:center;gap:8px;margin-left:28px;padding:8px 10px;border:0;border-radius:12px;background:#F6F9FE;font-family:inherit;cursor:pointer"><span style="display:flex">${ms.slice(0, 4).map((m, i) => `<span style="margin-left:${i ? -8 : 0}px;display:inline-flex">${stuAva(m, i)}</span>`).join('')}</span>${ms.length > 4 ? `<span style="font-size:12px;color:#4A5873">+${ms.length - 4}</span>` : ''}<span style="flex:1"></span><span style="font-size:12.5px;font-weight:700;color:#27519F">O'quvchilar ›</span></button>`
      : `<div style="margin-left:28px;font-size:12px;color:#4A5873">Hali o'quvchi yo'q</div>`}</div>`;
}
// O'quvchilar oynasi (kanvas S4f) — guruh tanlash oynasi ustida ochiladi
export function membersOverlay(g, onPick) {
  const ms = g.members || [];
  const byMgr = {}; ms.forEach(m => { const k = (m.manager || 'Noma\'lum').split(' ')[0]; byMgr[k] = (byMgr[k] || 0) + 1; });
  const ov = document.createElement('div');
  ov.innerHTML = `<div data-bg style="position:fixed;inset:0;background:rgba(22,35,59,.35);z-index:2147482000"></div>
    <div role="dialog" aria-label="O'quvchilar" style="position:fixed;left:0;right:0;bottom:0;max-width:520px;margin:0 auto;height:82vh;z-index:2147482001;background:#F6F9FE;border-radius:28px 28px 0 0;display:flex;flex-direction:column;box-shadow:0 -20px 50px rgba(22,35,59,.25);font-family:Inter,system-ui,sans-serif;color:#16233B">
      <div style="flex:none;padding:10px 16px;display:flex;flex-direction:column;gap:8px"><div style="width:40px;height:5px;border-radius:3px;background:#C7D3EA;align-self:center"></div>
        <div style="display:flex;align-items:center;gap:10px"><button type="button" data-x aria-label="Orqaga" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.06);font-size:18px">‹</button><div style="flex:1;min-width:0"><b style="font-size:19px">${esc(g.name)} · ${ms.length} o'quvchi</b><div style="font-size:12.5px;color:#4A5873">${esc([daysTxt(g), g.timeStart ? g.timeStart + '–' + g.timeEnd : '', (g.teacher || '').split(' ')[0]].filter(Boolean).join(' · '))}</div></div></div>
        <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none">${Object.entries(byMgr).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span style="flex:none;font-size:11.5px;font-weight:700;padding:5px 10px;border-radius:10px;background:#fff;border:1px solid #DCE3F0">${esc(k)} · ${n}</span>`).join('')}</div></div>
      <div style="flex:1;min-height:0;overflow-y:auto;padding:0 16px">${ms.map((m, i) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.06)">${stuAva(m, i, 40, false)}<div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:600;display:flex;gap:6px;align-items:center;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(firstLast(m.name))}</span>${m.temporary ? '<span style="flex:none;font-size:10px;font-weight:800;color:#B54708;background:#FEF0C7;padding:2px 6px;border-radius:6px">VAQTINCHALIK</span>' : ''}</div><div style="display:flex;align-items:center;gap:6px;margin-top:3px">${avaSrc(m.managerAvatar) ? `<img src="${esc(avaSrc(m.managerAvatar))}" alt="" style="width:18px;height:18px;border-radius:50%;object-fit:cover">` : ''}<span style="font-size:12px;color:#4A5873">${esc(m.manager || 'Menejer biriktirilmagan')}</span></div></div></div>`).join('')}</div>
      ${onPick ? `<div style="flex:none;padding:12px 16px calc(env(safe-area-inset-bottom) + 18px)"><button type="button" data-pick style="width:100%;height:48px;border:0;border-radius:15px;background:#27519F;color:#fff;font:700 15px Inter,system-ui,sans-serif">Shu guruhni tanlash</button></div>` : ''}</div>`;
  document.body.appendChild(ov);
  const close = () => ov.remove();
  ov.querySelector('[data-bg]').onclick = close; ov.querySelector('[data-x]').onclick = close;
  ov.querySelector('[data-pick]')?.addEventListener('click', () => { close(); onPick(); });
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
  const ddSel = (k, label, val, opts) => `<label style="position:relative;flex:1;min-width:0;height:40px;padding:0 12px;border-radius:13px;border:1px solid #DCE3F0;background:#fff;display:flex;align-items:center;gap:6px;font:600 12.5px Inter,system-ui,sans-serif;color:#4A5873">${label}:<b style="color:#16233B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(opts.find(o => o[0] === val)?.[1] || 'Hammasi')}</b><span style="flex:1"></span><span aria-hidden="true" style="font-size:10px">▼</span><select data-${k} aria-label="${label}" style="position:absolute;inset:0;opacity:0;width:100%;height:100%">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  const cnt = k => all.filter(g => k === 'o' ? g.status === 'upcoming' : k === 'm' ? g.status === 'active' : true).length;
  const top = () => `${head(title, sub)}
    <div style="display:flex;padding:4px;border-radius:14px;background:rgba(22,35,59,.06);gap:4px">${[['o', `Ochilayotgan · ${cnt('o')}`], ['m', `Mavjud · ${cnt('m')}`], ['h', 'Hammasi']].map(([k, t]) => `<button type="button" data-tab="${k}" style="${segS(st.tab === k)}">${t}</button>`).join('')}</div>
    <div style="display:flex;gap:8px">${ddSel('dy', 'Kunlar', st.days, [['', 'Hammasi'], ['toq', 'Toq · Du-Chor-Ju'], ['juft', 'Juft · Se-Pay-Sha']])}${ddSel('lv', 'Daraja', st.lvl, [['', 'Hammasi'], ...lvls().map(x => [x, x])])}</div>`;
  const mid = () => list().map(g => richCard(g, { on: st.gid === g.id, cur: g.id === curId })).join('') || `<div style="font-size:13px;color:#4A5873;padding:24px 0;text-align:center">Mos guruh yo'q — filtrni o'zgartiring</div>`;
  const body = () => `<div style="flex:none;display:flex;flex-direction:column;gap:10px;padding-bottom:10px">${top()}</div>
    <div data-mid style="flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:8px;margin:0 -16px;padding:2px 16px 10px">${mid()}</div>
    <div style="flex:none;display:flex;flex-direction:column;gap:8px;padding-top:10px;border-top:1px solid rgba(22,35,59,.08)"><div style="display:flex;align-items:center;gap:8px;font-size:12.5px">${extraFoot(st, all)}<span style="flex:1"></span>${st.gid ? `<span style="color:#4A5873">Tanlandi: <b style="color:#16233B">${esc(all.find(g => g.id === st.gid)?.name || '')}</b></span>` : ''}</div>${foot(okLabel)}</div>`;
  sheet(body(), { onMount: (s, close) => {
    s.classList.add('cs');
    s.style.cssText += ';height:88vh;max-height:88vh;overflow:hidden;display:flex;flex-direction:column;gap:0';
    const paint = (keepScroll = true) => { const m = s.querySelector('[data-mid]'); const y = keepScroll && m ? m.scrollTop : 0; s.innerHTML = `<div class="grab" style="flex:none;margin-bottom:8px"></div>${body()}`; const m2 = s.querySelector('[data-mid]'); if (m2) m2.scrollTop = y; bind(); };
    const bind = () => {
      s.querySelector('[data-x]').onclick = close;
      s.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.lvl = ''; paint(false); });
      const dy = s.querySelector('[data-dy]'); if (dy) dy.onchange = () => { st.days = dy.value; paint(false); };
      const lv = s.querySelector('[data-lv]'); if (lv) lv.onchange = () => { st.lvl = lv.value; paint(false); };
      s.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { st.gid = b.dataset.g; paint(); });
      s.querySelectorAll('[data-mem]').forEach(b => b.onclick = () => { const g = all.find(x => x.id === b.dataset.mem); if (g) membersOverlay(g, g.id === curId || g.locked ? null : () => { st.gid = g.id; paint(); }); });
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
        let sd = tdy();
        pickerSheet(l, { title: 'Guruh tanlash', sub: `${l.name || ''} · ${({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[st.cat]} · 2-qadam / 2`, okLabel: 'Darsga yozish',
          extraFoot: (pst, pall) => { const g = (pall || []).find(x => x.id === pst?.gid); return `<button type="button" data-back1 style="border:0;background:none;padding:0;cursor:pointer;font:700 13px Inter,system-ui,sans-serif;color:#27519F">← Toifa</button>${g && g.status === 'active' ? `<label style="display:flex;align-items:center;gap:8px;margin-left:10px;background:#FFF7E6;border:1.5px solid #F5B94A;border-radius:11px;padding:5px 10px;font-size:13px;font-weight:600;color:#8A5A00">Qaysi sanadan keladi?<input type="date" data-sd value="${sd}" min="${tdy()}" style="border:0;background:transparent;font:700 13px Inter,system-ui,sans-serif;color:#16233B"></label>` : ''}`; },
          bindExtra: (s2) => { const di = s2.querySelector('[data-sd]'); if (di) di.onchange = () => { sd = di.value; }; const b = s2.querySelector('[data-back1]'); if (b) b.onclick = () => enrollSheet({ ...l, twoSixCategory: st.cat === '2+6' ? '2+6' : l.twoSixCategory }); },
          onOk: async (ps, close2) => {
            const r = await api('/api/students/enroll', { method: 'POST', body: { leadId: l.id, groupId: ps.gid, startDate: sd, category: st.cat, registered: !!st.reg, registeredAt: st.reg ? st.regAt : undefined, sms: st.sms, expectedLeadUpdatedAt: l.updatedAt } });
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

// ── 2026-12-21 (Abdulloh): 2+6 bosqichlar zinasi — Ro'yxatdan o'tishi kerak → Ro'yxatdan o'tdi → Tasdiqlandi → To'lov qildi ──
// Har qadam sanasi bir marta kiritiladi (server qayta belgilashni rad etadi, faqat admin sabab bilan tuzatadi).
// «To'lov qildi» — kassada to'lov kiritilganda o'zi qo'yiladi (o'quvchi faol bo'ladi); alohida «Faollashtirish» tugmasi yo'q.
export const STAGES = {
  kk: ["Ro'yxatdan o'tishi kerak", "Ro'yx. kerak", '#B91C1C', '#FEE2E2'],
  reg: ["Ro'yxatdan o'tdi", "Ro'yx. o'tdi", '#8A5A00', '#FEF3C7'],
  tas: ['Tasdiqlandi', 'Tasdiq', '#B45309', '#FFEDD5'],
  pay: ["To'lov qildi", "To'lagan", '#1F8A5B', '#E3F5EA'],
  naqd: ["Naqd · to'lov kutilmoqda", 'Naqd', '#1D3E7D', '#E6EEFB'],
  bekor: ['Bekor qildi', 'Bekor', '#4A5873', '#E8ECF3'],
};
const LADDER = ['kk', 'reg', 'tas', 'pay'];
const ddmm = d => (d ? `${String(d).slice(8, 10)}.${String(d).slice(5, 7)}` : '');
const dotSvg = (c, s = 7) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 10 10" style="flex-shrink:0"><circle cx="5" cy="5" r="5" fill="${c}"/></svg>`;
// en = enroll {category, registered, registeredAt, confirmedAt}; temp = vaqtinchalik; gone = guruhdan chiqqan
export function stageKey(en, temp, gone = false) {
  if (gone) return 'bekor';
  if (!en && !temp) return '';
  if (!temp) return 'pay';
  if (en?.category === 'naqd') return 'naqd';
  if (en?.confirmedAt) return 'tas';
  if (en?.registered) return 'reg';
  return 'kk';
}
export const memberStage = m => stageKey(m?.data?.enroll ? { ...m.data.enroll, confirmedAt: m.data.enroll.confirmedAt || m.data.confirmedAt } : (m?.data?.confirmedAt ? { confirmedAt: m.data.confirmedAt } : null), !!m?.data?.temporary, m?.status === 'archived');
export function enrollStatus(en, temp) { const k = stageKey(en, temp); return k ? [STAGES[k][0], STAGES[k][2], STAGES[k][3], k] : null; }
export const stagePill = (k, { small = false, date = '' } = {}) => { const s = STAGES[k]; if (!s) return ''; const t = small ? s[1] : s[0];
  return `<span title="${esc(s[0])}" style="display:inline-flex;align-self:flex-start;align-items:center;gap:3px;max-width:100%;padding:${small ? '1px 5px' : '2px 8px'};border-radius:7px;background:${s[3]};color:${s[2]};font-size:${small ? 10 : 11}px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${dotSvg(s[2], small ? 6 : 7)}${esc(t)}${date ? ' · ' + esc(ddmm(date)) : ''}</span>`; };
export const statusPill = (en, temp, small = false) => stagePill(stageKey(en, temp), { small });

function ladder(en) {
  const cur = en.confirmedAt ? 3 : en.registered ? 2 : 1;
  const dates = [String(en.at || en.startDate || '').slice(0, 10), en.registeredAt || '', en.confirmedAt || ''];
  return `<ol aria-label="2+6 bosqichlari" style="list-style:none;margin:0;padding:0;display:flex;gap:2px">${LADDER.map((k, i) => {
    const c = STAGES[k][2]; const done = i < cur; const now = i === cur;
    const circ = done ? `<span style="width:26px;height:26px;border-radius:13px;background:${c};color:#fff;display:flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>`
      : now ? `<span style="width:26px;height:26px;border-radius:13px;background:#fff;border:2.5px solid ${c};box-sizing:border-box;display:flex;align-items:center;justify-content:center">${dotSvg(c, 8)}</span>`
        : '<span style="width:26px;height:26px;border-radius:13px;background:#fff;border:1.5px dashed #C7D3EA;box-sizing:border-box"></span>';
    const sub = done ? `<span style="font-size:10.5px;font-weight:600;color:#4A5873">${esc(ddmm(dates[i]))}</span>` : now ? `<span style="font-size:10.5px;font-weight:700;color:${c}">hozir</span>` : '<span style="font-size:10.5px;color:#6B7A95">—</span>';
    const line = i < 3 ? `<span aria-hidden="true" style="position:absolute;top:12px;left:calc(50% + 15px);right:calc(-50% + 15px);height:2px;border-radius:1px;background:${i < cur ? c : '#C7D3EA'}"></span>` : '';
    return `<li style="position:relative;flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center">${line}${circ}<span style="font-size:10.5px;font-weight:${done || now ? 700 : 600};color:${done || now ? '#16233B' : '#6B7A95'};line-height:1.2">${STAGES[k][0]}</span>${sub}</li>`;
  }).join('')}</ol>`;
}

// Qadamni belgilash oynasi: 'reg' — Ro'yxatdan o'tdi, 'tas' — Tasdiqlandi
export function stepSheet(l, step) {
  const en = l.enroll || {};
  const kk = en.category === 'kk' ? 'Kelajak kasblari' : '2+6';
  const T = step === 'reg' ? ["Ro'yxatdan o'tdi", "Ro'yxatdan o'tgan sana", '/api/students/enroll/register', 'Saqlangach bu qadam qotadi — sanani faqat admin, sababini yozib, tuzatadi.', "Ro'yxatdan o'tdi deb saqlash"]
    : ['Tasdiqlandi', 'Tasdiqlangan sana', '/api/students/enroll/confirm', `Shu kundan ${kk} hisobi va ustoz oyligi yoziladi. Saqlangach bu qadam qotadi — sanani faqat admin, sababini yozib, tuzatadi.`, 'Tasdiqlandi deb saqlash'];
  sheet(`${head(T[0], `${l.name || ''} · ${en.groupName || ''} · ${kk}`)}${ladder(en)}
    <label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:12px;padding:10px 12px;font-size:13.5px"><span style="color:#4A5873">${T[1]}</span><input type="date" data-d value="${esc(iso(new Date()))}" max="${esc(iso(new Date()))}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent;color:#16233B"></label>
    <div style="border-radius:14px;background:${STAGES[step][3]};color:#16233B;font-size:12.5px;line-height:1.45;padding:10px 12px">${esc(T[3])}</div>
    ${foot(T[4])}`, { onMount: (s, close) => {
    s.classList.add('cs');
    s.querySelector('[data-x]').onclick = close;
    s.querySelector('[data-ok]').onclick = async ev => {
      const d = s.querySelector('[data-d]').value; if (!d) return toast('Sanani kiriting', true);
      ev.currentTarget.disabled = true;
      try { await api(T[2], { method: 'POST', body: { leadId: l.id, date: d } }); close(); toast(`${T[0]}: ${ddmm(d)}`); refresh(); }
      catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; }
    };
  } });
}
export function confirmSheet(l) { return stepSheet(l, 'tas'); }

// Bir qadam orqaga (sotuvchi adashsa — istalgan vaqt): To'lov qildi → Tasdiqlandi → Ro'yxatdan o'tdi → Ro'yxatdan o'tishi kerak
export function backSheet(l) {
  const en = l.enroll || {}; const active = !!en.activatedAt || !!l.activeStudentId;
  const cur = active ? 'pay' : en.confirmedAt ? 'tas' : en.registered ? 'reg' : '';
  if (!cur) return toast('Bu birinchi bosqich', true);
  const to = { pay: en.category === 'naqd' ? 'naqd' : en.confirmedAt ? 'tas' : en.registered ? 'reg' : 'kk', tas: en.registered ? 'reg' : 'kk', reg: 'kk' }[cur];
  sheet(`${head('Bosqichni orqaga qaytarish', `${l.name || ''} · ${en.groupName || ''}`)}
    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${stagePill(cur)}<span style="font-weight:700;color:#4A5873">→</span>${stagePill(to)}</div>
    ${cur === 'pay' ? `<div style="border-radius:14px;background:#FEF3C7;color:#16233B;font-size:12.5px;line-height:1.45;padding:10px 12px">O'quvchi yana vaqtinchalik bo'ladi, lid «Darsga yozildi»ga qaytadi. Kiritilgan to'lov kassada saqlanib qoladi — kerak bo'lsa kassadan qaytarish qiling.</div>` : cur === 'tas' ? `<div style="border-radius:14px;background:#FEF3C7;color:#16233B;font-size:12.5px;line-height:1.45;padding:10px 12px">Tasdiqlangan sanadan yozilgan hisob bekor bo'ladi, o'quvchi yana sinovga o'tadi.</div>` : ''}
    <label style="display:grid;gap:6px;font-size:13px;color:#4A5873">Sabab (ixtiyoriy)<input data-rs maxlength="200" placeholder="masalan: adashib bosilgan" style="height:44px;border:1px solid #C7D3EA;border-radius:12px;padding:0 12px;font:500 14px Inter,system-ui,sans-serif;color:#16233B;background:#fff"></label>
    ${foot('Orqaga qaytarish')}`, { onMount: (s, close) => {
    s.classList.add('cs');
    s.querySelector('[data-x]').onclick = close;
    s.querySelector('[data-ok]').onclick = async ev => {
      ev.currentTarget.disabled = true;
      try { await api('/api/students/enroll/step-back', { method: 'POST', body: { leadId: l.id, reason: s.querySelector('[data-rs]').value.trim() } }); close(); toast(`Qaytarildi: ${STAGES[to][0]}`); refresh(); }
      catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; }
    };
  } });
}

// «Bekor qildi» — o'qimaydigan bo'ldi (sabab bilan): vaqtinchalik a'zolik yopiladi, lid «Muvaffaqiyatsiz»ga o'tadi
const DROPR = ['Qimmat', "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi', 'Javob bermadi', 'Uzoq', 'Fikridan qaytdi', 'Qiziqmay qoldi', "Ota-onasi rozi bo'lmadi", "Darsni tushunmadi / qiyin bo'ldi", "O'qishga vaqti yo'q"];
export function dropSheet(l) {
  let rsn = '';
  sheet(`${head('Bekor qildi', `${l.name || ''} · ${l.enroll?.groupName || ''}`)}
    <div style="font-size:13.5px;line-height:1.5;color:#33415C">O'quvchi guruhdan chiqadi, lid «Muvaffaqiyatsiz»ga o'tadi. Sababni tanlang:</div>
    <div style="display:flex;flex-wrap:wrap;gap:6px">${DROPR.map(x => `<button type="button" data-r="${esc(x)}" style="padding:9px 12px;border-radius:12px;border:1px solid #C7D3EA;background:#fff;font:600 13px Inter,system-ui,sans-serif;color:#16233B">${esc(x)}</button>`).join('')}</div>
    ${foot('Bekor qildi deb saqlash')}`, { onMount: (s, close) => {
    s.classList.add('cs');
    s.querySelector('[data-x]').onclick = close;
    s.querySelectorAll('[data-r]').forEach(b => b.onclick = () => { rsn = b.dataset.r; s.querySelectorAll('[data-r]').forEach(x => { const on = x === b; x.style.background = on ? '#16233B' : '#fff'; x.style.color = on ? '#fff' : '#16233B'; }); });
    s.querySelector('[data-ok]').onclick = async ev => {
      if (!rsn) return toast('Avval sababni tanlang', true);
      ev.currentTarget.disabled = true;
      try { await api('/api/students/enroll/drop', { method: 'POST', body: { leadId: l.id, reason: rsn } }); close(); toast('Bekor qildi — saqlandi'); refresh(); }
      catch (e) { toast(e.message, true); ev.currentTarget.disabled = false; }
    };
  } });
}

// To'lov — kassa oynasi (o'quvchi profilidagi to'lov oqimi); to'lov tushgach o'quvchi o'zi faol bo'ladi
async function payNow(l) {
  const en = l.enroll || {}; if (!en.studentId) return toast("Avval «Darsga yozildi» orqali guruhga yozing", true);
  const S = await import('./students.js'); return S.payFlow(en.studentId);
}

export function activateSheet(l) {
  const en = l.enroll || {};
  if (!en.studentId) return toast("Avval «Darsga yozildi» orqali guruhga yozing", true);
  return payNow(l);
}

// Lid kartasidagi guruh bloki (kanvas S5a): bosqichlar zinasi + bitta «Keyingi qadam» tugmasi
export function enrollBlock(l) {
  const en = l.enroll; if (!en?.studentId) return '';
  const active = !!en.activatedAt || !!l.activeStudentId;
  const naqd = en.category === 'naqd';
  const k = active ? 'pay' : stageKey(en, true);
  const nextBtn = active ? '' : naqd || en.confirmedAt
    ? `<button type="button" data-enpay style="height:50px;border:0;border-radius:15px;background:#15803D;color:#fff;font:700 15px Inter,system-ui,sans-serif">To'lov qabul qilish</button>`
    : en.registered ? `<button type="button" data-enstep="tas" style="height:50px;border:0;border-radius:15px;background:#27519F;color:#fff;font:700 15px Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:8px">${dotSvg('#FFEDD5', 8)}Keyingi qadam: Tasdiqlandi</button>`
      : `<button type="button" data-enstep="reg" style="height:50px;border:0;border-radius:15px;background:#27519F;color:#fff;font:700 15px Inter,system-ui,sans-serif;display:flex;align-items:center;justify-content:center;gap:8px">${dotSvg('#FEF3C7', 8)}Keyingi qadam: Ro'yxatdan o'tdi</button>`;
  return `<div class="g" style="border-radius:18px;padding:12px 14px;display:flex;flex-direction:column;gap:10px">
    <div style="display:flex;align-items:center;gap:8px"><b style="font-size:16px">${esc(en.groupName || 'Guruh')}</b><span style="flex:1"></span>${stagePill(k, { date: k === 'tas' ? en.confirmedAt : k === 'reg' ? en.registeredAt : '' })}</div>
    <div style="font-size:12.5px;color:#4A5873">${esc([({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[en.category] || '', en.startDate ? 'boshlanish ' + dm(en.startDate) : ''].filter(Boolean).join(' · '))}</div>
    <div data-enatt style="font-size:12px;color:#4A5873"></div>
    ${isTwoSixLike(en) && !active ? `<div style="height:1px;background:rgba(22,35,59,.08)"></div><div style="font-size:10.5px;font-weight:700;letter-spacing:.06em;color:#6B7A95">${en.category === 'kk' ? 'KK' : '2+6'} BOSQICHI · ${en.confirmedAt ? 3 : en.registered ? 2 : 1} / 4</div>${ladder(en)}` : ''}
    ${nextBtn}
    ${active || en.registered || en.confirmedAt ? `<button type="button" data-enback style="align-self:center;height:36px;padding:0 14px;border:0;border-radius:12px;background:rgba(22,35,59,.06);color:#33415C;font:600 13px Inter,system-ui,sans-serif">↩ Bir qadam orqaga</button>` : ''}
    ${active ? '' : `<div style="display:flex;gap:8px"><button type="button" data-entr style="flex:1;height:44px;border:1.5px solid #27519F;border-radius:13px;background:#fff;font:700 13.5px Inter,system-ui,sans-serif;color:#27519F">↪ Boshqa guruhga</button><button type="button" data-endrop style="flex:1;height:44px;border:1.5px solid #C7D3EA;border-radius:13px;background:#fff;font:700 13.5px Inter,system-ui,sans-serif;color:#4A5873">Bekor qildi</button></div>`}</div>`;
}
export function mountEnrollBlock(el, l) {
  const en = l.enroll; if (!en?.studentId) return;
  el.querySelectorAll('[data-enstep]').forEach(b => b.addEventListener('click', () => stepSheet(l, b.dataset.enstep)));
  el.querySelector('[data-enpay]')?.addEventListener('click', () => payNow(l));
  el.querySelector('[data-endrop]')?.addEventListener('click', () => dropSheet(l));
  el.querySelector('[data-enback]')?.addEventListener('click', () => backSheet(l));
  el.querySelector('[data-entr]')?.addEventListener('click', () => askCameThenTransfer(l));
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


// ── Sotuvchi davomatidan keyingi savol: Keldi / Kelmadi → natija ──
export async function outcomeSheet(leadId, came, onDone = () => {}) {
  if (!leadId) return onDone();
  let r; try { r = await api('/api/leads/item/' + encodeURIComponent(leadId)); } catch { return onDone(); }
  const l = { ...(r.lead || r), language: (r.lead || r).language || r.language };
  const opts = came
    ? [['like', 'Yoqdi, qoladi', '😊'], ['think', "O'ylayapti", '🤔'], ['pay', "To'lovga tayyor", '💳'], ['nolike', 'Yoqmadi', '🙁']]
    : [['next', 'Keyingi darsga keladi', '📅'], ['move', "Boshqa guruhga o'tkazish", '↪'], ['nocall', 'Telefonni olmadi', '📵'], ['lost', 'Qiziqmay qoldi', '✕']];
  const h = `<div style="display:flex;flex-direction:column;gap:10px"><div><b class="h" style="font-size:18px">${came ? 'Keldi' : 'Kelmadi'} — natija?</b><div style="font-size:12.5px;color:#4A5873">${esc(l.name || '')} · lid bosqichi shunga qarab yangilanadi</div></div>
    ${opts.map(([k, t, i]) => `<button type="button" data-o="${k}" style="display:flex;align-items:center;gap:12px;padding:13px 14px;border-radius:14px;border:1px solid rgba(22,35,59,.1);background:#fff;font:inherit;font-size:14.5px;font-weight:600;color:#16233B;text-align:left"><span style="font-size:18px;width:24px;text-align:center">${i}</span>${t}</button>`).join('')}
    <div data-rs></div><button type="button" data-skip style="height:44px;border:0;border-radius:14px;background:rgba(22,35,59,.06);font:inherit;font-weight:600;color:#4A5873">Keyinroq</button></div>`;
  const note = text => api('/api/students/enroll/note', { method: 'POST', body: { leadId: l.id, text } });
  const setSt = (status, reason) => api(`/api/leads/${encodeURIComponent(l.id)}/status`, { method: 'POST', body: { status, reason } });
  sheet(h, { onMount(el, close) {
    const fin = (msg) => { close(); if (msg) toast(msg); onDone(); };
    el.querySelector('[data-skip]').onclick = () => fin();
    el.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
      const k = b.dataset.o;
      try {
        if (k === 'like') { await note("Darsga keldi — yoqdi, qoladi"); return fin('Saqlandi'); }
        if (k === 'think') { await note("Darsga keldi — o'ylayapti"); await setSt('qaror-jarayonida').catch(() => {}); return fin("«Qarorda · o'ylayapti»ga o'tdi"); }
        if (k === 'pay') { await note("Darsga keldi — to'lovga tayyor"); fin(); return activateSheet({ ...l }); }
        if (k === 'next') { await note(`Darsga kelmadi${window.MavrAttReason?.tail() || ''} — keyingi darsga keladi`); return fin('Saqlandi'); }
        if (k === 'nocall') { await note('Darsga kelmadi — telefonni olmadi'); return fin('Saqlandi'); }
        if (k === 'move') { await note("Darsga kelmadi — boshqa guruhga o'tkaziladi"); fin(); return transferSheet({ ...l }); }
        // Yoqmadi / Qiziqmay qoldi → Muvaffaqiyatsiz sotuv (sabab ro'yxatdan)
        const reasons = await api('/api/leads/cancel-reasons').then(x => x.reasons || x || []).catch(() => []);
        el.querySelector('[data-rs]').innerHTML = `<div style="font-size:12.5px;color:#4A5873;margin:4px 2px">Sabab</div><div style="display:flex;flex-wrap:wrap;gap:6px">${reasons.map(x => `<button type="button" data-r="${esc(x)}" style="padding:8px 11px;border-radius:11px;border:1px solid rgba(22,35,59,.12);background:#fff;font:inherit;font-size:13px">${esc(x)}</button>`).join('')}</div>`;
        el.querySelectorAll('[data-r]').forEach(x => x.onclick = async () => { try { await note(k === 'nolike' ? 'Darsga keldi — yoqmadi' : 'Darsga kelmadi — qiziqmay qoldi'); await setSt('muvaffaqiyatsiz-sotuv', x.dataset.r); fin("«Muvaffaqiyatsiz sotuv»ga o'tdi"); } catch (e) { toast(e.message || 'Saqlanmadi', true); } });
      } catch (e) { close(); transferSheet(l); }
    });
  } });
}

// Dars vaqti o'tgan va belgi yo'q bo'lsa — avval «Darsga keldimi?», javob davomatga yoziladi, keyin guruh tanlash
export async function askCameThenTransfer(l) {
  const en = l.enroll || {}; const today = iso(new Date());
  let need = '';
  try {
    const r = await api(`/api/groups/${encodeURIComponent(en.groupId)}/attendance?month=${today.slice(0, 7)}`);
    const det = await api(`/api/groups/${encodeURIComponent(en.groupId)}`).catch(() => null); const mm0 = (det?.members || []).find(x => x.studentId === en.studentId && x.status !== 'archived'); const mst = mm0?.startDate || en.startDate || ''; const marked = new Set((r.marks || []).filter(m => m.studentId === en.studentId).map(m => m.date));
    const past = (r.lessons || []).map(x => typeof x === 'string' ? x : x.date).filter(d => d && d <= today && (!mst || d >= mst)).sort();
    const last = past[past.length - 1];
    if (last && !marked.has(last)) need = last;
  } catch {}
  if (!need) return transferSheet(l);
  sheet(`<div style="display:flex;flex-direction:column;gap:10px"><b class="h" style="font-size:18px">Darsga keldimi?</b><div style="font-size:12.5px;color:#4A5873">${esc(l.name || '')} · ${esc(en.groupName || '')} · ${dm(need)}</div>
    <div style="display:flex;gap:8px"><button type="button" data-c="present" style="flex:1;height:48px;border:0;border-radius:14px;background:#DCF5E5;color:#15803D;font:700 15px inherit">✓ Keldi</button><button type="button" data-c="absent" style="flex:1;height:48px;border:0;border-radius:14px;background:#FEE2E2;color:#B91C1C;font:700 15px inherit">✕ Kelmadi</button></div></div>`, { onMount(el, close) {
    el.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => {
      try { await api(`/api/groups/${encodeURIComponent(en.groupId)}/attendance`, { method: 'PUT', body: { studentId: en.studentId, date: need, status: b.dataset.c } }); close(); transferSheet(l); }
      catch (e) { toast(e.message || 'Saqlanmadi', true); }
    });
  } });
}
