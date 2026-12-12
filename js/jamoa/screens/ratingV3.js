// Reyting v3 — sof render (ma'lumot → HTML). sales.js /rating shu funksiyani chaqiradi.
// d = { rows:[{id,name,avatar,deals,goal,leads}], me, per, by, month, daysLeft, teams:[[name, n]] }
// 3 jamoa (Abdulloh, 2026-12-12): Janubiy — Nilufar; G'arbiy — Abdumajid, Bonu, Asadbek; qolganlar — Sharqiy
export const TEAMS = [['janubiy', 'Janubiy', '🧭', /^nilufar/i], ['garbiy', "G'arbiy", '🌅', /^(abdumajid|bonu|asadbek)/i], ['sharqiy', 'Sharqiy', '🌄', null]];
export const teamOf = name => (TEAMS.find(t => t[3] && t[3].test(String(name || '').trim())) || TEAMS[2])[0];
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const short = n => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[1][0]}.` : p[0] || 'Menejer'; };
const ini = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase();
const HUES = ['#5B8DEF', '#F59E0B', '#10B981', '#EC4899', '#8B5CF6', '#06B6D4', '#F97316', '#84CC16'];
const TEAM_HUE = { janubiy: '#10B981', garbiy: '#EC4899', sharqiy: '#3B82F6' };
const hue = s => TEAM_HUE[teamOf(s)] || HUES[[...String(s)].reduce((a, c) => a + c.charCodeAt(0), 0) % HUES.length];
const av = (m, sz, ring = '') => m.avatar
  ? `<img src="${esc(m.avatar)}" alt="" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;flex:none;${ring}">`
  : `<span aria-hidden="true" style="width:${sz}px;height:${sz}px;border-radius:50%;flex:none;display:grid;place-items:center;font-weight:800;font-size:${Math.round(sz * .36)}px;color:#fff;background:linear-gradient(135deg,${hue(m.name)},${hue(m.name)}99);${ring}">${esc(ini(m.name))}</span>`;
const lvl = p => p >= 75 ? { g: 'linear-gradient(90deg,#F59E0B,#FDE68A)', t: '#FDE68A' } : p >= 50 ? { g: 'linear-gradient(90deg,#3B82F6,#7DD3FC)', t: '#7DD3FC' } : p > 0 ? { g: 'linear-gradient(90deg,#27519F,#4F7FD6)', t: '#A9C4F0' } : { g: 'none', t: '#C9D3E8' };
const pct = m => m.goal ? Math.round(m.deals / m.goal * 100) : 0;

export const RATING_CSS = `<style>
.rv{position:relative;z-index:1;--gold:#F5C451;--gold2:#FDE68A;--cy:#7DD3FC;--ok:#34D399;color:#fff;display:flex;flex-direction:column;gap:12px;font-variant-numeric:tabular-nums}
.rv-bg{position:fixed;inset:0;z-index:0;background:#0E1A33}
.rv-bg:before{content:"";position:absolute;left:0;right:0;top:0;height:min(190vw,820px);background:url('/images/jamoa/v3/rating-bg.jpg') center top/100% auto no-repeat;opacity:.5}
.rv-bg:after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(14,26,51,.5) 0,rgba(14,26,51,.15) 30%,rgba(14,26,51,.45) 62%,#0E1A33 92%)}
.rv-top{display:flex;align-items:center;gap:12px}
.rv-ib{width:44px;height:44px;border-radius:22px;border:1px solid rgba(255,255,255,.22);background:rgba(255,255,255,.12);color:#fff;display:grid;place-items:center;backdrop-filter:blur(16px);-webkit-backdrop-filter:blur(16px);flex:none}
.rv-e{font-size:12px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;color:#8FB4E8}
.rv-h{margin:0;font-size:26px;font-weight:800;letter-spacing:-.4px;line-height:1.1}
.rv-glass{background:rgba(13,24,46,.58);border:1px solid rgba(255,255,255,.14);backdrop-filter:blur(22px) saturate(160%);-webkit-backdrop-filter:blur(22px) saturate(160%);background-image:linear-gradient(0deg,rgba(255,255,255,.06),rgba(255,255,255,0) 60%);box-shadow:inset 0 1px 0 rgba(255,255,255,.18),0 16px 40px rgba(0,0,0,.28);border-radius:24px}
.rv-seg{display:flex;height:44px;box-sizing:border-box;padding:4px;gap:2px;border-radius:16px;flex:1}
.rv-seg button{flex:1;height:36px;border:0;border-radius:12px;background:none;color:rgba(255,255,255,.72);font:700 13px Inter,sans-serif;cursor:pointer}
.rv-seg button[aria-pressed="true"]{background:#fff;color:#16233B;box-shadow:0 4px 12px rgba(0,0,0,.2)}
.rv-sort{height:44px;box-sizing:border-box;padding:0 14px;border-radius:16px;color:#fff;font:700 13px Inter,sans-serif;display:flex;align-items:center;gap:6px;cursor:pointer}
.rv-pod{display:grid;grid-template-columns:1fr 1.12fr 1fr;align-items:end;gap:8px;padding:6px 2px 0}
.rv-pc{display:flex;flex-direction:column;align-items:center;gap:6px;min-width:0}.rv-nm{height:18px}
.rv-st{transform-origin:bottom;animation:grow-y .5s cubic-bezier(.2,1.3,.4,1) backwards}@keyframes grow-y{from{transform:scaleY(.2);opacity:0}}
.rv-gl{position:absolute;left:50%;top:-30px;width:240px;height:240px;transform:translateX(-50%);background:radial-gradient(circle,rgba(245,196,81,.32),rgba(245,196,81,0) 65%);pointer-events:none}
.rv-nm{font-size:13px;font-weight:700;max-width:100%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.rv-st{width:100%;border-radius:16px 16px 8px 8px;position:relative;overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:10px;gap:2px;border:1px solid rgba(255,255,255,.28);box-shadow:inset 0 1px 0 rgba(255,255,255,.45),0 18px 34px rgba(0,0,0,.3)}
.rv-st b{font-size:24px;font-weight:800;line-height:1}
.rv-st small{font-size:11.5px;font-weight:700;opacity:.85}
.rv-row{display:flex;align-items:center;gap:11px;padding:11px 12px;border-radius:18px}
.rv-row+.rv-row{margin-top:2px}
.rv-rk{width:24px;height:24px;line-height:24px;border-radius:12px;text-align:center;font-weight:800;font-size:13px;color:#fff;background:rgba(255,255,255,.2);box-shadow:inset 0 0 0 1px rgba(255,255,255,.25);flex:none}
.rv-bar{position:relative;height:7px;border-radius:4px;background:rgba(255,255,255,.12);margin-top:7px}
.rv-bar i{position:absolute;left:0;top:0;bottom:0;border-radius:4px}
.rv-tag{font-size:11px;font-weight:800;padding:2px 7px;border-radius:8px;background:#fff;color:#16233B;margin-left:6px}
@media (prefers-reduced-motion:no-preference){.rv-st,.rv-row,.rv-hero{animation:rise .35s ease backwards}}
.rv-st:after{content:"";position:absolute;left:0;right:0;top:0;height:45%;background:linear-gradient(180deg,rgba(255,255,255,.35),rgba(255,255,255,0));pointer-events:none}
</style>`;

export function ratingHtml(d) {
  const all = d.rows; const tm = d.team || 'all';
  const rows = (tm === 'all' ? all : all.filter(m => teamOf(m.name) === tm)).slice().sort((a, b) => d.by === 'sum' ? (b.sum - a.sum || b.deals - a.deals) : (b.deals - a.deals || pct(b) - pct(a)));
  const inTeam = rows.some(m => m.id === d.me);
  const ctx = inTeam ? rows : all.slice().sort((a, b) => b.deals - a.deals || pct(b) - pct(a));
  const me = ctx.find(m => m.id === d.me);
  const place = me ? ctx.indexOf(me) + 1 : 0;
  const any = rows.some(m => m.deals > 0);
  const per = { d: 'Bugun', w: 'Shu hafta', m: d.month }[d.per] || d.month;

  const tsum = TEAMS.map(([v]) => { const ms = all.filter(m => teamOf(m.name) === v); const g = ms.reduce((a, m) => a + (m.goal || 0), 0); return [v, g ? ms.reduce((a, m) => a + m.deals, 0) / g : 0]; }).sort((a, b) => b[1] - a[1]);
  const tplace = tsum.findIndex(x => x[0] === tm) + 1;
  const myM = all.find(m => m.id === d.me); const myT = myM ? teamOf(myM.name) : ''; const myTp = tsum.findIndex(x => x[0] === myT) + 1;
  // ── Mening natijam
  let hero = '';
  if (me && tm !== 'all' && !inTeam) {
    hero = `<div class="rv-glass" style="display:flex;align-items:center;gap:10px;padding:10px 14px;border-radius:18px">${av(me, 34)}<span style="flex:1;min-width:0"><b style="display:block;font-size:14px">Siz: ${me.deals} / ${me.goal || '—'} · ${pct(me)}%</b><span style="font-size:12.5px;color:#C9D3E8">Umumiy: ${place}‑o'rin${place > 1 ? ` · ${place - 1}‑o'ringacha +${ctx[place - 2].deals - me.deals + 1} sotuv` : ''}</span></span></div>`;
  } else if (me) {
    const p = pct(me), left = Math.max(0, me.goal - me.deals);
    const ahead = place > 1 ? ctx[place - 2] : null;
    const gap = ahead ? ahead.deals - me.deals + 1 : 0;
    const pace = d.per === 'm' && left && d.daysLeft ? Math.ceil(left / d.daysLeft) : 0;
    const msg = !me.goal ? 'Reja hali belgilanmagan' : !left ? 'Reja bajarildi — endi rekord sari!' : p >= 70 ? `Marraga ${left} ta — oxirgi zarb!` : `Rejagacha ${left} ta qoldi`;
    const R = 40, C = 2 * Math.PI * R, f = Math.min(100, p) / 100;
    hero = `<section class="rv-glass rv-hero" style="padding:16px;display:grid;gap:14px">
      <div style="display:flex;align-items:center;gap:14px">
        <svg width="96" height="96" viewBox="0 0 96 96" style="flex:none" role="img" aria-label="Reja ${p}% bajarildi"><defs><linearGradient id="rvg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#A5F3FC"/><stop offset="1" stop-color="#3B82F6"/></linearGradient></defs>
          <circle cx="48" cy="48" r="${R}" fill="none" stroke="rgba(255,255,255,.13)" stroke-width="8"/>
          <circle cx="48" cy="48" r="${R}" fill="none" stroke="${TEAM_HUE[myT] || '#3B82F6'}" stroke-width="8" stroke-linecap="round" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - f)).toFixed(1)}" transform="rotate(-90 48 48)"/>
          <text x="48" y="52" text-anchor="middle" font-size="24" font-weight="800" fill="#fff" font-family="Inter">${p}%</text><text x="48" y="68" text-anchor="middle" font-size="11" font-weight="700" fill="#C9D3E8" font-family="Inter">reja</text></svg>
        <div style="min-width:0;flex:1">
          <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap"><span class="rv-e">Mening natijam</span>${myT && myTp === 1 ? `<span style="font-size:11px;font-weight:800;padding:2px 7px;border-radius:8px;background:${TEAM_HUE[myT]};color:#fff">Jamoang 1‑o'rinda</span>` : ''}</div>
          <div style="font-size:20px;font-weight:800;line-height:1.2;margin-top:3px">${me.deals} <span style="font-weight:700;color:#C9D3E8">/ ${me.goal || '—'} sotuv</span>${me.today ? `<span style="font-size:12px;font-weight:800;color:#34D399;margin-left:6px">+${me.today} bugun</span>` : ''}</div>
          <div style="font-size:15px;font-weight:700;color:#fff;margin-top:6px;line-height:1.3">${esc(msg)}</div>
        </div>
      </div>
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px">
        ${[[place && any ? `${tm !== 'all' && rows.length === 1 ? all.slice().sort((a, b) => b.deals - a.deals).findIndex(m => m.id === d.me) + 1 : place}‑o'rin` : '—', tm === 'all' || rows.length === 1 ? 'umumiy reytingda' : inTeam ? 'jamoada' : 'barcha ichida'], ahead && gap > 0 ? [`+${gap} sotuv`, `${place - 1}‑o'ringa`] : tm !== 'all' && inTeam ? (tplace === 1 && tsum[1] ? [`+${Math.round((tsum[0][1] - tsum[1][1]) * 100)} punkt`, `jamoangiz ${esc(TEAMS.find(x => x[0] === tsum[1][0])[1])}dan oldinda`] : [`${tplace}‑o'rin`, 'jamoalar ichida']) : [place === 1 && any ? '👑' : '—', place === 1 && any ? 'siz yetakchisiz' : 'hali sotuv yo\'q'], [pace ? `${pace} ta/kun` : !me.goal ? '—' : left ? '—' : '✓', pace ? `${d.daysLeft} kun qoldi` : !me.goal ? 'reja yo\'q' : 'reja bajarildi']].map(([v, l]) =>
          `<div style="border-radius:14px;background:rgba(255,255,255,.08);border:1px solid rgba(255,255,255,.1);padding:9px 8px;text-align:center;min-width:0"><b style="display:block;font-size:17px;white-space:nowrap">${v}</b><span style="display:block;font-size:11.5px;color:#C9D3E8;line-height:1.25">${l}</span></div>`).join('')}
      </div></section>`;
  }

  // ── Podium (TOP-3)
  const t = rows.slice(0, 3);
  const POD = [{ h: 96, bg: 'linear-gradient(180deg,#FCD34D,#B7791F)', md: '🥇' }, { h: 80, bg: 'linear-gradient(180deg,#CBD5E1,#7C8BA3)', md: '🥈' }, { h: 68, bg: 'linear-gradient(180deg,#F3C29B,#B86B3A)', md: '🥉' }];
  const podCol = i => { const m = t[i]; if (!m) return '<div></div>'; const P = POD[i];
    return `<div class="rv-pc">${i === 0 ? '<svg aria-hidden="true" width="30" height="22" viewBox="0 0 30 22"><path d="M2 6l7 6 6-10 6 10 7-6-3 15H5z" fill="#FCD34D" stroke="#B7791F" stroke-width="1.2" stroke-linejoin="round"/><circle cx="15" cy="2.5" r="2" fill="#FDE68A"/></svg>' : ''}
      <span style="position:relative">${av(m, i === 0 ? 58 : 46, `border:3px solid ${m.id === d.me ? '#7DD3FC' : i === 0 ? '#FCD34D' : i === 1 ? '#E2E8F0' : '#FDBA74'};box-shadow:0 8px 22px rgba(0,0,0,.35)`)}<i aria-hidden="true" style="position:absolute;right:0;bottom:2px;width:13px;height:13px;border-radius:7px;border:2px solid #0E1A33;background:${TEAM_HUE[teamOf(m.name)]}"></i></span>
      <span class="rv-nm">${esc(short(m.name))}${m.id === d.me ? ' · siz' : ''}</span>
      <div class="rv-st" style="height:${P.h}px;background:${P.bg};color:${i === 0 ? '#3D2800' : i === 1 ? '#16233B' : '#2A1203'};${i === 0 ? 'box-shadow:inset 0 1px 0 rgba(255,255,255,.6),0 0 34px rgba(245,196,81,.45),0 18px 34px rgba(0,0,0,.3);' : ''}justify-content:center;padding-top:0"><span style="font-size:12px;font-weight:800;opacity:.85">${i + 1}‑o'rin</span><b>${m.deals}</b><small style="opacity:1;font-weight:800">sotuv · ${pct(m)}%</small></div></div>`; };
  const podium = any && t.length === 1 && t[0].id !== d.me ? `<section class="rv-glass" style="padding:14px;display:flex;align-items:center;gap:12px">${av(t[0], 52, 'border:3px solid #FCD34D')}<div style="flex:1;min-width:0"><div class="rv-e">Jamoa yetakchisi</div><b style="font-size:17px">${esc(short(t[0].name))}</b><div style="font-size:13px;color:#C9D3E8">${t[0].deals} sotuv · ${pct(t[0])}%</div></div><span style="font-size:30px">👑</span></section>` : any && t.length >= 2 ? `<div style="position:relative"><div class="rv-gl" aria-hidden="true"></div><div class="rv-pod" style="position:relative" role="list" aria-label="Eng yaxshi uchlik">${podCol(1)}${podCol(0)}${podCol(2)}</div></div>` : '';

  // ── To'liq ro'yxat
  const list = rows.map((m, i) => { const p = pct(m), mine = m.id === d.me, done = p >= 100;
    const bd = '';
    return `<div class="rv-row" role="listitem" aria-label="${i + 1}‑o'rin, ${esc(m.name)}, ${m.deals} dan ${m.goal || 0}, ${p} foiz" style="${bd}${mine ? 'background:rgba(125,211,252,.14);border:1px solid rgba(125,211,252,.45)' : 'background:none;border:1px solid transparent;border-radius:0;box-shadow:0 -1px 0 rgba(255,255,255,.08)'}">
      <span class="rv-rk" style="${i < 3 && m.deals ? `width:24px;height:24px;line-height:24px;border-radius:12px;font-size:13px;color:#16233B;background:${['#F5C451', '#CBD5E1', '#E0A07A'][i]}` : ''}">${i + 1}</span><span style="position:relative;flex:none;margin-right:4px">${av(m, 38)}<i title="${esc(TEAMS.find(x => x[0] === teamOf(m.name))[1])} jamoa" style="position:absolute;right:-9px;bottom:-7px;width:14px;height:14px;border-radius:5px;border:2px solid #0E1A33;box-sizing:content-box;font:800 8.5px/14px Inter,sans-serif;font-style:normal;text-align:center;color:#fff;background:${TEAM_HUE[teamOf(m.name)]}">${TEAMS.find(x => x[0] === teamOf(m.name))[1][0]}</i></span>
      <div style="flex:1;min-width:0"><div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
        <span style="display:flex;align-items:center;min-width:0;gap:6px"><span style="font-weight:700;font-size:14px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0">${esc(short(m.name))}</span>${mine ? '<span class="rv-tag" style="margin:0;flex:none">Siz</span>' : ''}</span>
        <span style="font-size:14px;font-weight:800;white-space:nowrap;flex:none">${m.today ? `` : ''}${m.deals}<span style="color:#C9D3E8;font-weight:700"> / ${m.goal || '—'}</span><span style="display:inline-block;min-width:44px;text-align:right;color:${done ? '#6EE7B7' : '#fff'}">${done ? '✓ ' : ''}${p}%</span></span></div>
        <div class="rv-bar"><i style="width:${Math.min(100, p)}%;background:${TEAM_HUE[teamOf(m.name)]}"></i></div>${m.today || !m.deals || (i > 0 && !mine) ? `<div style="display:flex;justify-content:space-between;font-size:12.5px;font-weight:600;margin-top:5px;color:rgba(255,255,255,.78)">${m.today ? `<span style="color:#4ADE80;font-weight:800;font-size:13px">↑ ${m.today} ta bugun</span>` : '<span></span>'}${!m.deals ? '<span>Birinchi sotuv — 1 ta</span>' : i > 0 && !mine ? `<span>${i}‑o'rinni olish: +${rows[i - 1].deals - m.deals + 1}</span>` : ''}</div>` : ''}</div></div>`; }).join('');

  const tot = rows.reduce((a, m) => a + m.deals, 0), tg = rows.reduce((a, m) => a + (m.goal || 0), 0), tp = tg ? Math.round(tot / tg * 100) : 0;
  const team = tg && tm === 'all' ? `<div style="display:flex;align-items:center;gap:12px;padding:9px 14px;border-radius:18px" class="rv-glass">
      <div style="flex:1;min-width:0"><div style="display:flex;justify-content:space-between;font-size:13px;font-weight:700"><span>${tm === 'all' ? 'Umumiy reja' : esc(TEAMS.find(x => x[0] === tm)[1] + ' jamoa')} · ${esc(per)}</span><span>${tot} / ${tg} · ${tp}%</span></div>
      <div class="rv-bar" style="height:8px"><i style="width:${Math.min(100, tp)}%;background:${tm === 'all' ? 'linear-gradient(90deg,#38BDF8,#A5F3FC)' : TEAM_HUE[tm]}"></i></div></div>
</div>` : '';

  const tstat = TEAMS.map(([v, l, ic]) => { const ms = all.filter(m => teamOf(m.name) === v); const dl = ms.reduce((a, m) => a + m.deals, 0), g = ms.reduce((a, m) => a + (m.goal || 0), 0); return { v, l, ic, n: ms.length, dl, g, p: g ? Math.round(dl / g * 100) : 0, avg: ms.length ? dl / ms.length : 0 }; }).sort((a, b) => b.p - a.p || b.avg - a.avg);
  const battle = `<section class="rv-glass" style="padding:14px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:15px">Jamoalar bellashuvi</b><span style="font-size:12px;color:#C9D3E8">reja bajarilishi %</span></div>${tm === 'all' && tg ? `<div style="font-size:13px;font-weight:700;margin:-4px 0 8px">Umumiy: ${tot} / ${tg} · ${tp}%<div class="rv-bar" style="height:6px"><i style="width:${Math.min(100, tp)}%;background:linear-gradient(90deg,#38BDF8,#A5F3FC)"></i></div></div>` : ''}
    ${tstat.map((x, i) => `<button type="button" data-team="${x.v}" aria-label="${x.l} jamoasi: ${x.p} foiz" style="all:unset;box-sizing:border-box;display:flex;align-items:center;gap:11px;width:100%;padding:9px 8px;margin:0 -8px;width:calc(100% + 16px);border-radius:14px;cursor:pointer;${tm === x.v ? `background:${TEAM_HUE[x.v]}24;box-shadow:inset 0 0 0 1px ${TEAM_HUE[x.v]}88` : ''}">
      <b style="width:24px;height:24px;line-height:24px;border-radius:12px;text-align:center;font-size:13px;flex:none;color:#16233B;background:${['#F5C451', '#CBD5E1', '#E0A07A'][i]}">${i + 1}</b><span aria-hidden="true" style="width:38px;height:38px;border-radius:13px;display:grid;place-items:center;font-size:15px;font-weight:800;color:#fff;background:${TEAM_HUE[x.v]};box-shadow:inset 0 1px 0 rgba(255,255,255,.35)">${x.l[0]}</span>
      <span style="flex:1;min-width:0"><span style="display:flex;justify-content:space-between;font-size:14px;font-weight:700"><span>${x.l} <span style="font-weight:600;color:#C9D3E8;font-size:12px">· ${x.n} kishi</span></span><span style="padding-left:10px">${x.p}%</span></span>
        <span class="rv-bar" style="display:block"><i style="width:${Math.min(100, x.p)}%;background:${TEAM_HUE[x.v]}"></i></span><span style="display:block;font-size:11.5px;color:#C9D3E8;margin-top:5px">${x.dl}/${x.g || '—'} ${x.n > 1 ? ` · o'rtacha ${Math.round(x.avg)}` : ''}${i ? (tstat[i - 1].p - x.p ? ` · −${tstat[i - 1].p - x.p} punkt` : '') : !x.dl ? '' : ' · yetakchi'}</span></span></button>`).join('')}</section>`;
  const empty = `<div style="text-align:center;padding:20px 10px 8px"><div style="font-size:34px">🏁</div><b style="display:block;font-size:16px;margin-top:6px">Poyga endi boshlandi</b><div style="font-size:13px;color:rgba(255,255,255,.72);margin-top:4px;line-height:1.45">${esc(per)} hali sotuv yo'q. Birinchi sotuvni qilgan menejer shohsupaning tepasiga chiqadi.</div></div>`;

  return `${RATING_CSS}<div class="rv-bg" aria-hidden="true"></div><div class="rv">
    <div class="rv-top"><button type="button" class="rv-ib" data-back aria-label="Orqaga"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg></button>
      <div style="min-width:0;flex:1"><div class="rv-e">Sotuv bo'limi · ${esc(d.month)}</div><h1 class="rv-h">Reyting</h1></div>
      <button type="button" class="rv-ib" data-by aria-label="Saralash: ${d.by === 'sum' ? 'aylanma' : 'sotuvlar soni'}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M8 4v16M8 20l-4-4M8 20l4-4M16 20V4M16 4l-4 4M16 4l4 4"/></svg></button></div>
    <div style="display:flex;gap:8px"><div class="rv-glass rv-seg" role="group" aria-label="Davr">${[['d', 'Kunlik'], ['w', 'Haftalik'], ['m', 'Oylik']].map(([v, l]) => `<button type="button" data-p="${v}" aria-pressed="${d.per === v}">${l}</button>`).join('')}</div>
</div>
    <div style="display:flex;gap:6px;margin-top:-4px" role="group" aria-label="Jamoa">${[['all', 'Umumiy', '🏆'], ...TEAMS].map(([v, l, ic]) => `<button type="button" data-team="${v}" aria-pressed="${tm === v}" style="flex:1;height:44px;padding:0 4px;border-radius:22px;font:700 12.5px Inter,sans-serif;white-space:nowrap;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:5px;${tm === v ? `background:${v === 'all' ? '#27519F' : TEAM_HUE[v]};color:#fff;border:1px solid ${v === 'all' ? '#7DA2E8' : 'transparent'}` : 'background:none;color:#C9D3E8;border:1px solid rgba(255,255,255,.16)'}">${tm === v ? '✓ ' : v !== 'all' ? `<i style="width:7px;height:7px;border-radius:4px;background:${TEAM_HUE[v]}"></i>` : ''}${l}</button>`).join('')}</div>
    ${podium}
    ${hero}
    ${battle}
    ${`<section class="rv-glass" style="padding:10px"><div style="display:flex;justify-content:space-between;align-items:center;padding:4px 6px 10px"><b style="font-size:15px">${tm === 'all' ? 'Barcha menejerlar' : esc(TEAMS.find(x => x[0] === tm)[1]) + ' jamoasi'}</b><span style="font-size:12px;color:#C9D3E8">${d.by === 'sum' ? 'aylanma bo\'yicha' : 'sotuvlar soni bo\'yicha'}</span></div>${any || tg ? list : empty}</section>`}
  </div>`;
}
