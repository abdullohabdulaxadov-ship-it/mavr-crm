// Mavr Jamoa — 8-bosqich: J2-Kommunal, J2-ManagerHome, J2-CleanerHome, Onlayn ofis (D-K9m/D-K9f, to'liq ekran
// landshaft va portret). Desktop bilan bir xil API (/api/v2/*) va qoidalar.
import { route, store, api, esc, toast, go, tk } from '../core.js';

const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const fmt2 = n => n == null ? '[n]' : Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const mName = ym => MONTHS[Number(String(ym).slice(5, 7)) - 1] || '';
const hm = iso => { if (!iso) return ''; const d = tk(iso); return isNaN(d) ? '' : `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));
const RB = 'box-sizing:content-box;width:44px;height:44px;border-radius:22px;color:#16233B;display:flex;align-items:center;justify-content:center;text-decoration:none;flex-shrink:0';
const bell = `<a href="#/notif" class="g" aria-label="Bildirishnomalar" style="${RB}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9"></path><path d="M10.3 21a1.94 1.94 0 003.4 0"></path></svg></a>`;
const head = (sub, title) => `<div style="display:flex;align-items:center;gap:12px"><div style="flex:1;min-width:0"><div style="font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div><div style="font-size:19px;font-weight:700">${esc(title)}</div></div>${bell}</div>`;
const sec = (inner, title = '', st = '') => `<section class="g j2s" style="border-radius:20px;padding:14px;${st}">${title ? `<b class="h" style="font-size:15px">${esc(title)}</b>` : ''}${inner}</section>`;
const row = (l, sub, r, attrs = '') => `<div ${attrs} style="${attrs ? 'cursor:pointer;' : ''}display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span>${l}${sub ? `<div style="font-size:11.5px;color:#4A5873">${sub}</div>` : ''}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${r}</b></div>`;
const STYLE = '<style>section.j2s > div:last-child{border-bottom:none!important} .scr{gap:12px}</style>';

async function upload(file) {
  const fd = new FormData(); fd.append('file', file);
  const r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + (localStorage.getItem('mv_token') || '').replace(/"/g, '') }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || 'Rasm yuklanmadi');
  return j.url;
}

// ── J2-Kommunal ─────────────────────────────────────────────────────────────
route('/kommunal', async () => {
  const d = await api('/api/v2/kommunal');
  const card = m => sec(`${row('Rasm', m.photoUrl ? `${esc(m.by)} · ${hm(m.at)}` : '', `<label style="cursor:pointer">${m.photoUrl ? 'Yuklandi ✓' : 'Yuklash'}${d.canEdit ? `<input type="file" accept="image/*" capture="environment" data-file="${m.id}" hidden>` : ''}</label>`)}
    ${row('Koʻrsatkich', `oldingi: ${fmt2(m.start)} ${esc(m.unit || '')} · tarif: ${fmt(m.tariff)} soʻm`, d.canEdit ? `<input data-val="${m.id}" inputmode="decimal" placeholder="[n]" value="${m.end == null ? '' : String(m.end).replace('.', ',')}" aria-label="${esc(m.label)} koʻrsatkichi" style="width:84px;text-align:right;border:0;border-bottom:1px dashed rgba(39,81,159,.45);background:transparent;font:inherit;font-weight:700">` : fmt2(m.end))}`, m.label);
  const html = `${STYLE}${head('Hisoblagich rasmlari', 'Kommunal')}${d.meters.map(card).join('')}
    ${sec(row('Jami', d.kommunal == null ? '' : `svet ${fmt(d.svet)} · suv ${fmt(d.suv)}`, d.kommunal == null ? '[soʻm]' : fmt(d.kommunal)))}
    ${d.canEdit ? '<button type="button" id="kSave" style="display:block;width:100%;padding:12px;border:0;border-radius:14px;background:#27519F;color:#FFFFFF;font-weight:700;font-size:13.5px">Tasdiqlash</button>' : ''}`;
  return { html, mount: el => {
    const photos = Object.fromEntries(d.meters.map(m => [m.id, m.photoUrl]));
    el.querySelectorAll('[data-file]').forEach(inp => inp.onchange = async () => {
      const f = inp.files[0]; if (!f) return;
      try { photos[inp.dataset.file] = await upload(f); inp.parentElement.firstChild.textContent = 'Yuklandi ✓'; } catch (e) { toast(e.message); }
    });
    el.querySelector('#kSave')?.addEventListener('click', async () => {
      try {
        for (const m of d.meters) {
          const v = el.querySelector(`[data-val="${m.id}"]`).value.trim();
          if (!v && !photos[m.id]) continue;
          if (!photos[m.id]) throw new Error(`${m.label}: rasm majburiy`);
          await api('/api/v2/kommunal/reading', { method: 'PUT', body: { month: d.month, meter: m.id, value: v, photoUrl: photos[m.id] } });
        }
        toast('Saqlandi'); refresh();
      } catch (e) { toast(e.message); }
    });
  } };
});

// ── J2-ManagerHome ──────────────────────────────────────────────────────────
// Kanvas: «ijara 10 mln · Paynet 100k · kanstovar ~2 mln»
const short = n => { n = Number(n) || 0; return n >= 1e6 ? `${String(Math.round(n / 1e5) / 10).replace('.', ',')} mln` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : fmt(n); };
export async function managerHome() {
  const [k, lock] = await Promise.all([api('/api/v2/kommunal'), api('/api/v2/kommunal/lock').catch(() => ({}))]);
  const [mo, mn, mw] = k.meters;
  const st = m => m.photoUrl ? '✓' : 'kutilmoqda';
  const daysLeft = Number(k.deadline.split('-')[0]) - new Date().getDate();
  const html = `${STYLE}${head(`${String(store.user?.name || '').split(' ')[0]} · oyni yopish`, 'Bugun')}
    ${lock.locked ? sec(`<div style="font-size:13px;color:#FFFFFF;line-height:1.5">Oy yopilishi uchun 3 ta hisoblagich rasmini yuklang — shundan keyin kabinet ochiladi.</div><a href="#/kommunal" style="display:block;text-align:center;margin-top:10px;padding:10px;border-radius:12px;background:#FFFFFF;color:#16233B;font-weight:700">📷 Kommunalga oʻtish</a>`, '🔒 Kabinet qulflangan', 'background:linear-gradient(150deg,#16233B,#27519F);color:#FFFFFF') : ''}
    ${sec(`${row('Svet · eski taraf', '', st(mo), 'data-go="/kommunal"')}${row('Svet · yangi taraf', '', st(mn), 'data-go="/kommunal"')}${row('Suv', '', st(mw), 'data-go="/kommunal"')}${row('Doimiy xarajatlar', k.fixed.map(f => `${/^paynet$/i.test(f.label) ? f.label : f.label.toLowerCase()} ${f.approx ? '~' : ''}${short(f.amount)}`).join(' · '), '✓')}`, `Oyni yopish · ${mName(k.month)}`)}
    ${k.photos < 3 ? sec(`<b style="font-size:13px;color:#B42318">⚠ ${esc(k.deadline)} dan 3 ta rasm yuklanmaguncha kabinet qulflanadi · qoldi: ${daysLeft >= 0 ? daysLeft : '—'} kun</b>`, '', 'background:rgba(214,240,252,.7)') : ''}
    ${sec(`${row('Inkassatsiya · qabulxonadan', '', '18:00')}${row('Kanstovar xaridi', '', '— soʻm')}`, 'Bugungi vazifalar')}`;
  return { html, mount: el => el.querySelectorAll('[data-go]').forEach(r => r.onclick = () => go(r.dataset.go)) };
}

// ── J2-CleanerHome ──────────────────────────────────────────────────────────
export async function cleanerHome() {
  const c = await api('/api/v2/cleaning');
  const html = `${STYLE}${head('Tozalovchi · bugungi xonalar', 'Bugun')}
    ${sec(c.items.map(i => row(`${i.done ? '☑' : '☐'} ${esc(i.label)}`, i.busy.length ? `<span style="color:#B42318">hozir dars: ${i.busy.join(', ')}-xona</span>` : '', i.done ? hm(i.at) : esc(i.note), `data-room="${i.id}" data-done="${i.done ? 1 : 0}" role="button" tabindex="0" aria-pressed="${i.done}"`)).join('') + '<div style="font-size:11.5px;color:#4A5873;padding-top:8px">Bosib belgilanadi · vaqti boshqaruvchiga koʻrinadi</div>', 'Tozalash')}
    ${sec('<div style="font-size:13px">Dars boʻlayotgan xonaga kirilmaydi — boʻsh vaqtlar jadvaldan.</div>')}`;
  return { html, mount: el => el.querySelectorAll('[data-room]').forEach(r => r.onclick = async () => {
    try { await api('/api/v2/cleaning/' + r.dataset.room, { method: 'PUT', body: { done: r.dataset.done !== '1' } }); refresh(); } catch (e) { toast(e.message); }
  }) };
}

// ── Onlayn ofis: to'liq ekran (landshaft va portret) ────────────────────────
const BUB = { sotuv: '📞 sotuvda', rop: '📊 reyting', admin: '👀 onlayn ofis', boshqaruvchi: '💰 kassa', ustoz: '☕ darsi yoʻq', yordamchi: '🧪 test', qabulxona: '💰 kitob puli', hr: '🗂 HR', target: '📈 target', tozalovchi: '🧹 tozalash' };
let ofTimer = null;
route('/office', async () => {
  const html = `<style>
    #jOf{position:fixed;inset:0;z-index:50;background:#0F1A2E;color:#FFFFFF;display:flex;flex-direction:column}
    #jOf header{display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top) + 8px) 12px 8px}
    #jOf header b{font-size:17px;flex:1} #jOf .live{font-size:11px;font-weight:800;color:#FCA5A5}
    #jOf .x{border:0;border-radius:12px;background:#FFFFFF;color:#16233B;font-weight:700;padding:8px 12px}
    #jOf .sc{flex:1;overflow:auto;-webkit-overflow-scrolling:touch}
    #jOf .map{position:relative;aspect-ratio:1156/649;width:max(100vw,calc((100dvh - 120px)*1.78));background:url(images/v2/office3.jpg) center/100% 100% no-repeat}
    @media (orientation:landscape){#jOf .map{width:min(100vw,calc((100dvh - 60px)*1.78));margin:0 auto}}
    #jOf .lbar,#jOf .rm>.sl,#jOf .rm>.cnt{display:none}
    #jOf .lbar{position:absolute;left:14px;right:14px;top:calc(env(safe-area-inset-top) + 12px);align-items:center;gap:8px;z-index:5}
    #jOf .lbar>*{padding:6px 10px;border-radius:12px;font-size:12px;font-weight:800;border:0}
    @media (orientation:landscape) and (max-height:540px){
      #jOf{background:#0B1220} #jOf header,#jOf div.ft{display:none} #jOf .lbar{display:flex}
      #jOf .sc{display:grid;place-items:center;overflow:hidden}
      #jOf .map{height:100dvh;width:auto;max-width:100vw;margin:0}
      #jOf div.rm{display:grid;align-content:space-between;justify-items:center;padding:4px 0}
      #jOf .rm>.ln,#jOf .rm>button.pp,#jOf .rm>.more{display:none}
      #jOf .rm>.sl{display:inline;font-size:10px;font-weight:800;color:#FFFFFF;background:rgba(22,35,59,.8);padding:1px 5px;border-radius:6px}
      #jOf .rm>.cnt{display:inline;font-size:10px;font-weight:800;color:#FFFFFF;background:#15803D;padding:2px 6px;border-radius:8px;box-shadow:0 0 0 2px rgba(255,255,255,.8)}
    }
    #jOf .rm{position:absolute;display:flex;flex-direction:column;align-items:center;gap:2px;padding:3px}
    #jOf .rm>b{font-size:9.5px;background:rgba(22,35,59,.82);padding:1px 5px;border-radius:6px;align-self:flex-start}
    #jOf .pp{border:0;background:transparent;padding:0;display:grid;justify-items:center;animation:jbob 2.6s ease-in-out infinite}
    #jOf .pp img{height:30px;filter:drop-shadow(0 2px 2px rgba(0,0,0,.35))}
    #jOf .pp span{font-size:9px;font-weight:800;color:#16233B;background:rgba(255,255,255,.92);padding:0 4px;border-radius:4px}
    #jOf .ft{display:flex;gap:8px;padding:8px 12px calc(env(safe-area-inset-bottom) + 8px);overflow-x:auto;font-size:12px}
    #jOf .ft>div{flex-shrink:0;background:rgba(255,255,255,.08);border-radius:12px;padding:6px 10px}
    #jOf .pop{position:fixed;left:12px;right:12px;bottom:70px;background:#FFFFFF;color:#16233B;border-radius:16px;padding:12px;display:flex;gap:10px;align-items:center}
    #jOf .pop img{width:44px;height:44px;border-radius:22px;object-fit:cover;background:#EEF4FC}
    @keyframes jbob{0%,100%{transform:none}50%{transform:translateY(-2px)}}
    @media (prefers-reduced-motion:reduce){#jOf *{animation:none!important}}
  </style><div id="jOf" role="dialog" aria-label="Onlayn ofis"><header><b class="h">Onlayn ofis</b><span class="live" id="jOfLive">● LIVE</span><button type="button" class="x" id="jOfX">✕</button></header><div class="lbar"><button type="button" id="jOfB" style="background:rgba(22,35,59,.85);color:#FFFFFF">← Onlayn ofis</button><span style="background:rgba(239,68,68,.9);color:#FFFFFF;font-size:11px;padding:5px 9px">● LIVE</span><span style="flex:1;padding:0"></span><span id="jOfN" style="background:rgba(255,255,255,.9);color:#16233B">— 👥</span></div><div class="sc"><div class="map" id="jOfMap"></div></div><div class="ft" id="jOfFeed"></div></div>`;
  return { html, mount: el => {
    let list = [];
    const draw = d => {
      const by = {}; list = d.people.map(p => ({ ...p, bubble: p.status === 'uy' ? '🏠 uydan' : BUB[p.roleKey] || '' }));
      list.forEach((p, i) => { (by[p.room] = by[p.room] || []).push(i); });
      el.querySelector('#jOfLive').textContent = `● LIVE · ${d.time}`; el.querySelector('#jOfN').textContent = `${d.people.length} 👥`;
      el.querySelector('#jOfMap').innerHTML = d.rooms.map(r => `<div class="rm" style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%"><b class="ln">${esc(r.label)}</b><b class="sl">${esc(String(r.label).split(' · ')[0].replace(/-xona$/, '').replace(/^Qabulxona$/, 'Qabul').replace(/^Hojatxona.*$/, 'WC'))}</b>${(by[r.id] || []).slice(0, 2).map(i => `<button type="button" class="pp" data-i="${i}" aria-label="${esc(list[i].name)}"><img src="images/v2/sp${list[i].sprite}.png" alt=""><span>${esc(list[i].name.split(' ')[0])}</span></button>`).join('')}${(by[r.id] || []).length > 2 ? `<span class="more" style="font-size:9px;font-weight:800">+${by[r.id].length - 2}</span>` : ''}${(by[r.id] || []).length ? `<span class="cnt">${by[r.id].length}</span>` : ''}</div>`).join('')
        + (d.people.length ? '' : '<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(255,255,255,.92);color:#16233B;padding:10px 14px;border-radius:12px;font-size:13px;font-weight:700">Hozir ofisda hech kim yoʻq</div>');
      el.querySelector('#jOfFeed').innerHTML = `<div><b>${d.counts.ofis}</b> ofisda</div><div><b>${d.counts.uy}</b> onlayn</div>` + d.events.slice(0, 6).map(e => `<div><b>${esc(e.name)}</b> ${esc(e.text)} · ${esc(e.time)}</div>`).join('');
      el.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const p = list[b.dataset.i]; el.querySelector('.pop')?.remove();
        el.querySelector('#jOf').insertAdjacentHTML('beforeend', `<div class="pop" role="dialog"><img src="${p.avatar ? esc(p.avatar) : `images/v2/sp${p.sprite}.png`}" alt=""><div><b>${esc(p.name)}</b><div style="font-size:11px;color:#4A5873">${esc(p.role)} · ${esc(p.room)}-xona</div><div style="font-size:11.5px;font-weight:700;color:#15803D">${p.status === 'ofis' ? `🟢 ofisda · ${esc(p.since || '—')}` : '🏠 uydan'}</div></div></div>`);
        el.querySelector('.pop').onclick = e => e.currentTarget.remove(); });
    };
    const load = () => { if (!document.hidden) api('/api/v2/office').then(draw).catch(e => toast(e.message)); };
    clearInterval(ofTimer); load(); ofTimer = setInterval(() => { if (!document.getElementById('jOf')) return clearInterval(ofTimer); load(); }, 30000);
    el.querySelector('#jOfX').onclick = el.querySelector('#jOfB').onclick = () => { clearInterval(ofTimer); history.back(); };
  } };
});
