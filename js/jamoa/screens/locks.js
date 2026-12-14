// Qulflangan xodimlar (Jamoa App) — Admin, Boshqaruvchi va ROP (2026-12-09, Abdulloh).
//   Tepada qulf belgisi + son (qulflangan xodim bo'lsa) → #/locks: har xodim kartasi — sabab, lidlar soni,
//   «5 daq / 15 daq / 30 daq», «bugun 1/3», ochiq bo'lsa qolgan vaqt. Server: GET /api/locks/locked, POST /api/locks/unlock.
import { route, api, esc, toast, store } from '../core.js';
import { backhead, card, row, pill, avatar, C, T, btn } from '../ui.js';

const ROLE_L = { sales_manager: 'Sotuv menejeri', rop: 'ROP', teacher: 'Oʻqituvchi', yordamchi: 'Yordamchi ustoz', administrator: 'Qabulxona', hr: 'HR', targetolog: 'Targetolog', tozalovchi: 'Tozalovchi', employee: 'Xodim' };
const LOCK = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
const left = until => { const s = Math.max(0, Math.round((new Date(until) - Date.now()) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const allowed = () => ['admin', 'rop'].includes(store.cab) && String(store.user?.role || '') !== 'administrator';
let timer = null, off = false, clock = null;

// Tepadagi kichik qulf belgisi (Ruxsat arizalari belgisi bilan bir qatorda, uning ostida)
function badge(n) {
  let b = document.getElementById('lockAdminBadge');
  if (!n || location.hash.startsWith('#/locks')) { if (b) b.remove(); return; }
  if (!b) { b = document.createElement('a'); b.id = 'lockAdminBadge'; b.href = '#/locks'; document.body.appendChild(b); }
  const rx = document.getElementById('ruxsatBadge');
  b.style.cssText = `position:fixed;top:calc(env(safe-area-inset-top) + ${rx ? 52 : 8}px);right:12px;z-index:2147481000;display:inline-flex;align-items:center;gap:6px;height:36px;padding:0 12px;border-radius:12px;background:#B42318;color:#fff;font:700 13px Inter,system-ui,sans-serif;text-decoration:none;box-shadow:0 10px 30px rgba(22,35,59,.18)`;
  b.setAttribute('aria-label', `Qulflangan xodimlar: ${n}`);
  b.innerHTML = `${LOCK}<span>${n}</span>`;
}
async function tick() {
  clearTimeout(timer);
  if (off) return;
  if (!store.user || !store.cab) { timer = setTimeout(tick, 10e3); return; }
  if (!allowed()) { badge(0); timer = setTimeout(tick, 60e3); return; }
  try { const d = await api('/api/locks/locked'); badge(d.count || 0); }
  catch (e) { if (e.status === 403) { off = true; badge(0); return; } }
  timer = setTimeout(tick, 60e3);
}
addEventListener('hashchange', () => { if (location.hash.startsWith('#/locks')) badge(0); else setTimeout(tick, 400); });
setTimeout(tick, 4000);

function lockBlock(p, l) {
  const open = l.unlock && new Date(l.unlock.until) > Date.now();
  const tint = l.type === 'lead' ? [C.bad, T.bad] : [C.warn, T.warn];
  return `<div style="display:flex;flex-direction:column;gap:8px;padding:10px 0;border-top:1px solid rgba(22,35,59,.07)">
    <div style="display:flex;gap:6px;flex-wrap:wrap">${pill(l.label, ...tint)}${open ? `<span class="pill" data-left="${esc(l.unlock.until)}" style="color:${C.ok};background:${T.ok}">Ochiq · ${left(l.unlock.until)} qoldi${l.unlock.by ? ` · ${esc(l.unlock.by)}` : ''}</span>` : ''}</div>
    <div style="font-size:13.5px;line-height:1.45;color:#33415C">${esc(l.reason)}</div>
    <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:6px">${[5, 15, 30, 'day'].map(m => btn(m === 'day' ? 'Bugun to‘liq' : `${m} daq`, '', open ? 's sm' : 'p sm', `data-unlock="${esc(p.userId)}|${l.type}|${m}" ${p.leftToday ? '' : 'disabled'} style="width:100%;padding-left:4px;padding-right:4px;white-space:nowrap"`)).join('')}</div></div>`;
}
function personCard(p, limit) {
  const lead = p.locks.find(l => l.type === 'lead');
  return card(`${row(avatar(p.name, 44, { src: p.avatar && /^\/?images\//.test(p.avatar) ? (p.avatar.startsWith('/') ? p.avatar : '/' + p.avatar) : '' }), p.name, `${ROLE_L[p.role] || p.role || 'Xodim'}${lead ? ` · ${lead.count} ta lid` : ''}`,
    pill(`bugun ${p.usedToday}/${limit}`, p.leftToday ? C.brand : C.bad, p.leftToday ? T.brand : T.bad))}
    ${p.locks.map(l => lockBlock(p, l)).join('')}`, '', 'gap:2px');
}

route('/locks', async () => {
  if (!allowed()) return { nobar: true, html: `${backhead('Qulflangan xodimlar')}${card('<div style="font-size:14px;color:#33415C">Bu sahifa faqat admin, boshqaruvchi va ROP uchun.</div>')}` };
  const d = await api('/api/locks/locked');
  const items = d.items || [];
  const html = `${backhead('Qulflangan xodimlar')}
    ${card(`<div style="font-size:13.5px;line-height:1.5;color:#33415C">${d.scope === 'team' ? 'Sizning jamoangiz' : 'Hamma xodimlar'} · har xodimga kuniga ${d.limit} marta: 5 / 15 / 30 daqiqaga yoki bugun kun oxirigacha. Qulf o‘zi o‘chmaydi — muddat tugagach qaytadi. Face ID qulf ochiq turganda ham ishlaydi.</div>`)}
    ${items.length ? items.map(p => personCard(p, d.limit)).join('') : card(`<div style="font-size:14px;color:${C.muted};text-align:center;padding:10px 0">Hozir qulflangan xodim yo‘q</div>`)}`;
  const reload = () => { if (window.MavrRerender) window.MavrRerender(); else window.dispatchEvent(new HashChangeEvent('hashchange')); };
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-unlock]').forEach(b => b.onclick = async () => {
      const [userId, type, minutes] = b.dataset.unlock.split('|');
      const box = b.closest('.card') || b.parentElement.parentElement;
      const mine = box.querySelectorAll('[data-unlock]');
      const label = b.textContent;
      mine.forEach(x => { x.disabled = true; });
      b.textContent = '…';
      try {
        const r = await api('/api/locks/unlock', { method: 'POST', body: { userId, type, minutes: minutes === 'day' ? 'day' : Number(minutes) } });
        toast(`${r.user?.name || 'Xodim'}: qulf ${minutes === 'day' ? 'bugun kun oxirigacha' : minutes + ' daqiqaga'} ochildi · bugun ${r.usedToday}/${r.limit}`);
        // Darhol shu kartani yangilash (serverdan qayta yuklashni kutmasdan)
        const blk = b.parentElement.parentElement;
        const pills = blk.firstElementChild;
        pills.querySelector('[data-left]')?.remove();
        const until = r.unlock?.until;
        if (until) pills.insertAdjacentHTML('beforeend', `<span class="pill" data-left="${esc(until)}" style="color:${C.ok};background:${T.ok}">Ochiq · ${left(until)} qoldi</span>`);
        const cnt = [...box.querySelectorAll('.pill')].find(x => /^bugun \d+\/\d+$/.test(x.textContent.trim()));
        if (cnt) cnt.textContent = `bugun ${r.usedToday}/${r.limit}`;
        b.textContent = label;
        mine.forEach(x => { x.disabled = !r.leftToday; x.className = x.className.replace(/\bp\b/, 's'); });
      } catch (e) { toast(e.message || 'Ochib bo‘lmadi', true); b.textContent = label; mine.forEach(x => { x.disabled = false; }); }
    });
    clearInterval(clock);
    clock = setInterval(() => {
      if (!document.body.contains(el) || !location.hash.startsWith('#/locks')) { clearInterval(clock); return; }
      el.querySelectorAll('[data-left]').forEach(s => {
        if (new Date(s.dataset.left) <= Date.now()) { clearInterval(clock); reload(); return; }
        s.textContent = s.textContent.replace(/\d+:\d{2} qoldi/, `${left(s.dataset.left)} qoldi`);
      });
    }, 1000);
  } };
}, { nobar: true });
