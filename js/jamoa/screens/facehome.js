// J-HomeFaceCard (bosh sahifa · hamma xodimlar) + so'rovlar: J-AskEarly/J-EarlyPraise, J-AskStart, J-NotAtWork, J-TripCheck, J-AskAfterHours.
// Holat va so'rash chastotasi serverda: GET /api/face-attendance/me/status (so'rovlar faqat FACE_LOCK_ENABLED=1 bo'lsa).
import { api, esc, go, toast } from '../core.js';
import { C, T } from '../ui.js';

const FACE = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"></path><path d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0"></path></svg>';
const PILL = { early: 'background:rgba(21,128,61,0.10);color:#15803D', in: 'background:rgba(194,65,12,0.10);color:#9A3412', out: 'background:rgba(39,81,159,0.10);color:#1D3E7D' };
const tile = (c, b, ch, s = 40) => `<div aria-hidden="true" style="width:${s}px;height:${s}px;border-radius:13px;background:${b};color:${c};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;flex-shrink:0">${ch}</div>`;
const flow = body => api('/api/face-attendance/me/flow', { method: 'POST', body, timeout: 90000 });

// ── J-HomeFace-C «Ixcham»: 44px ikonka + sarlavha + holat yorlig'i · Keldim/Ishda/Ketdim + grafik chizig'i · 48px tugma
const ic = d => `<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const I = {
  check: ic('<path d="M5 12.5l4.5 4.5L19 7.5"></path>'),
  clock: ic('<circle cx="12" cy="12" r="8.5"></circle><path d="M12 7.5V12l3 2"></path>'),
  watch: ic('<circle cx="12" cy="13" r="7.5"></circle><path d="M12 9.5V13M9.5 2.5h5"></path>'),
  pin: ic('<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"></path><circle cx="12" cy="10" r="2.3"></circle>'),
  moon: ic('<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"></path>'),
  cup: ic('<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5V9z"></path><path d="M16 10h1.5a2.5 2.5 0 0 1 0 5H16M8 3.5v2M11.5 3.5v2"></path>'),
  doc: ic('<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 7 20V3.5z"></path><path d="M10 12.5l2 2 3.5-4"></path>'),
  x: ic('<path d="M7 7l10 10M17 7L7 17"></path>'),
};
const GREEN = 'linear-gradient(135deg,#22C55E,#15803D)';
const mins = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const clock = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const dur = m => `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;

// Holat → [kalit, rang, fon, ikonka, yorliq, sarlavha, izoh, tugma: green|io|light]
function face(st) {
  if (!st) return ['load', C.muted, T.grey, I.clock, '…', 'Face ID davomat', 'Holat yuklanmoqda…', 'io'];
  const s = st.schedule, g = s ? `${s.start}–${s.end}` : '';
  const done = Boolean(st.out) && st.card?.tone === 'muted';
  if (done) return ['done', C.brand, T.brand, I.moon, 'Yakunlandi', 'Ish kuni yakunlandi', g ? `Bugungi grafik ${g} · yaxshi dam oling` : 'Yaxshi dam oling', 'light'];
  if (st.trip) return ['trip', C.vio, T.vio, I.pin, 'Safarda', 'Ish safarida', st.trip.note || `Safar ${st.trip.at || ''}`, 'io'];
  if (st.in && st.lunch) return ['lunch', C.warn, T.warn, I.cup, 'Tushlikda', 'Tushlikdasiz', g ? `Grafik ${g} · tushlikdan keyin «Keldim»` : 'Tushlikdan keyin «Keldim»', 'io'];
  if (st.in && st.lateMinutes > 0) return ['late', C.warn, T.warn, I.watch, 'Kechikkan', `Kechikdingiz · ${st.lateMinutes} daq`, `${s ? `Grafik ${s.start} · ` : ''}keldim ${st.in}`, 'io'];
  if (st.in) return ['in', C.ok, T.ok, I.check, 'Ishda', 'Ishdasiz', g ? `Grafik ${g} · hammasi joyida` : 'Hammasi joyida', 'io'];
  if (st.phase === 'off') return ['off', C.muted, T.grey, I.moon, 'Dam olish', st.card?.title || 'Bugun dam olish kuni', st.card?.sub || 'Yaxshi dam oling', 'light'];
  if (st.claim?.kind === 'leave_claimed') return ['leave', C.brand, T.brand, I.doc, 'Javob', st.claim.state === 'approved' ? 'Bugun javob olingan' : 'Javob so‘ragansiz', st.claim.state === 'approved' ? `Qayd ${st.claim.at || ''}` : 'Rahbariyat ko‘rib chiqadi', 'light'];
  if (st.claim) return ['absent', C.bad, T.bad, I.x, 'Ruxsatsiz', 'Bugun ishda emassiz', `Qayd ${st.claim.at || ''}`, 'light'];
  if (st.phase === 'before') return ['before', C.muted, T.grey, I.clock, 'Erta', s ? `Ish ${s.start} da boshlanadi` : 'Ish hali boshlanmadi', `Hozir ${st.now || ''}`, 'green'];
  return ['absent', C.bad, T.bad, I.clock, 'Kelmagan', 'Hali kelmagansiz', s ? `Ish vaqti ${s.start} da boshlandi` : 'Face ID’dan o‘ting', 'green'];
}

const stat = (k, v) => `<div><div style="font-size:11px;font-weight:700;color:${C.muted};text-transform:uppercase">${esc(k)}</div><div class="h" style="font-size:18px;font-weight:700;font-variant-numeric:tabular-nums">${esc(v)}</div></div>`;

// Ingichka grafik: o'q = (start − 1 soat) … end; yashil/rangli bo'lak = Keldim → hozir (yakunlanganda → Ketdim)
function timeline(st, key, col) {
  const s = st?.schedule; const a = mins(s?.start), b = mins(s?.end);
  if (a == null || b == null || b <= a) return '';
  const lo = a - 60, hi = b, pc = m => Math.max(0, Math.min(100, ((m - lo) / (hi - lo)) * 100)).toFixed(1);
  const now = mins(st.now), inn = mins(st.in), out = mins(st.out);
  const tail = key === 'done' ? out : now;
  const seg = inn != null && tail != null && tail > inn ? `<span style="position:absolute;top:0;bottom:0;left:${pc(inn)}%;width:${(pc(tail) - pc(inn)).toFixed(1)}%;border-radius:3px;background:${col}"></span>` : '';
  const tick = `<span style="position:absolute;top:-3px;bottom:-3px;left:${pc(a)}%;width:2px;border-radius:1px;background:${C.muted};opacity:.55"></span>`;
  const knob = key !== 'done' && key !== 'off' && now != null ? `<span style="position:absolute;top:-5px;left:calc(${pc(now)}% - 6px);width:12px;height:16px;border-radius:6px;background:#FFFFFF;border:2px solid ${col};box-sizing:border-box"></span>` : '';
  const mid = key === 'done' && out != null ? out : now;
  const labels = [clock(lo), s.start, mid != null ? clock(mid) : '', s.end];
  return `<div><div style="position:relative;height:6px;border-radius:3px;background:rgba(22,35,59,0.08)">${seg}${tick}${knob}</div><div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;font-weight:600;color:${C.muted};font-variant-numeric:tabular-nums">${labels.map(l => `<span>${esc(l)}</span>`).join('')}</div></div>`;
}

export function cardHtml(st, { button = true } = {}) {
  const [key, col, tint, icon, label, title, sub, kind] = face(st);
  const inn = mins(st?.in), now = mins(st?.now), out = mins(st?.out);
  // «Ishda» = hozir − Keldim (tushlik ayirilmaydi); yakunlanganda «Jami» = Ketdim − Keldim
  const done = key === 'done';
  const span = inn == null ? null : done ? (out != null && out >= inn ? out - inn : null) : (now != null && now >= inn ? now - inn : null);
  const nums = `<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px">${stat('Keldim', st?.in || '—')}${stat(done ? 'Jami' : 'Ishda', span == null ? '—' : dur(span))}${stat('Ketdim', done ? (st.out || '—') : '—')}</div>`;
  const btnHtml = !button ? '' : kind === 'light'
    ? `<a href="#/myday" style="height:48px;border-radius:16px;background:${T.brand};color:${C.brand};font-size:15px;font-weight:700;display:flex;align-items:center;justify-content:center;gap:8px;text-decoration:none">Bugungi belgilar ›</a>`
    : `<a href="#/myday" style="height:48px;border-radius:16px;background:${kind === 'green' ? GREEN : C.brand};color:#FFFFFF;font-size:16px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:10px;text-decoration:none">${FACE}${kind === 'green' ? 'Keldim' : 'Kirish / Chiqish'}</a>`;
  return `<section class="g rise" data-facecard data-state="${key}" aria-label="Face ID davomat" style="border-radius:22px;padding:14px;display:flex;flex-direction:column;gap:12px">
    <div style="display:flex;gap:12px;align-items:center"><div aria-hidden="true" style="width:44px;height:44px;border-radius:13px;background:${tint};color:${col};display:flex;align-items:center;justify-content:center;flex-shrink:0">${icon}</div><div style="flex:1;min-width:0"><div style="font-size:16px;font-weight:700;line-height:1.3;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(title)}</div><div style="font-size:12.5px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div></div><span style="display:inline-flex;align-items:center;gap:6px;height:24px;padding:0 10px;border-radius:12px;background:${tint};color:${col};font-size:12px;font-weight:600;white-space:nowrap"><span style="width:7px;height:7px;border-radius:4px;background:${col}"></span>${esc(label)}</span></div>
    <div style="padding:12px;border-radius:18px;background:rgba(255,255,255,0.55);display:flex;flex-direction:column;gap:12px">${nums}${st ? timeline(st, key, col) : ''}</div>
    ${btnHtml}
  </section>`;
}

// Bosh sahifaga: karta + kerak bo'lsa so'rov (pastdan chiqadigan oyna)
export async function mountHomeFace(slot, { button = true, asks = true } = {}) {
  if (!slot) return;
  let st;
  try { st = await api('/api/face-attendance/me/status'); } catch { slot.innerHTML = ''; return; }
  if (!slot.isConnected) return;
  if (st.linked === false) { slot.innerHTML = ''; return; }
  slot.innerHTML = cardHtml(st, { button });
  if (asks && st.ask) ask(st, () => mountHomeFace(slot, { button, asks }));
}

const opt = (k, col, tint, ch, t, s, primary) => `<button type="button" data-o="${k}" style="display:flex;align-items:center;gap:12px;width:100%;min-height:64px;padding:10px 14px;border-radius:18px;text-align:left;cursor:pointer;box-sizing:border-box;${primary ? `background:${C.brand};color:#fff;border:0` : `background:rgba(255,255,255,0.85);border:1px solid rgba(22,35,59,0.07);color:${C.navy}`}">${tile(col, tint, ch, 38)}<span style="flex:1"><span style="display:block;font-size:15.5px;font-weight:700">${esc(t)}</span><span style="display:block;font-size:12.5px;margin-top:2px;color:${primary ? 'rgba(255,255,255,.8)' : C.muted}">${esc(s)}</span></span></button>`;

function sheet({ pill, pillCss, title, text, opts, closable }, on) {
  document.getElementById('faceAsk')?.remove();
  const el = document.createElement('div'); el.id = 'faceAsk';
  el.style.cssText = 'position:fixed;inset:0;z-index:9000;display:flex;flex-direction:column;justify-content:flex-end;background:rgba(22,35,59,0.42);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px)';
  const render = (o) => { el.innerHTML = `<div role="dialog" aria-modal="true" aria-labelledby="faT" class="rise" style="background:rgba(255,255,255,0.97);border-radius:26px 26px 0 0;padding:22px 18px calc(28px + env(safe-area-inset-bottom));box-shadow:0 24px 60px rgba(22,35,59,.22);display:flex;flex-direction:column;gap:10px;max-width:520px;width:100%;margin:0 auto;box-sizing:border-box;color:${C.navy}">
    <div style="width:40px;height:5px;border-radius:3px;background:rgba(22,35,59,0.15);margin:-8px auto 4px"></div>
    ${o.pill ? `<span style="align-self:flex-start;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${o.pillCss}">${esc(o.pill)}</span>` : ''}
    <h2 id="faT" class="h" style="margin:2px 0 0;font-size:20px;font-weight:700">${esc(o.title)}</h2>
    ${o.text ? `<p style="margin:0 0 6px;font-size:13.5px;line-height:1.5;color:#33415C">${o.text}</p>` : ''}
    ${o.opts}</div>`;
    el.querySelectorAll('[data-o]').forEach(b => b.onclick = () => on(b.dataset.o, el, render));
  };
  render({ pill, pillCss, title, text, opts });
  if (closable) el.onclick = e => { if (e.target === el) el.remove(); };
  document.body.appendChild(el);
  return el;
}
function praiseView(el, text, title = 'Barakalla!') {
  el.innerHTML = `<div role="dialog" aria-modal="true" class="rise" style="margin:auto 16px;background:rgba(255,255,255,0.97);border-radius:26px;padding:28px 20px;text-align:center;display:flex;flex-direction:column;gap:12px;align-items:center;box-shadow:0 24px 60px rgba(22,35,59,.22);color:${C.navy}">
    <div style="width:84px;height:84px;border-radius:42px;background:linear-gradient(135deg,#22C55E,#15803D);color:#fff;display:flex;align-items:center;justify-content:center;font-size:40px">★</div>
    <h2 class="h" style="margin:0;font-size:21px">${esc(title)}</h2><p style="margin:0;font-size:14.5px;line-height:1.5">${esc(text)}</p>
    <button type="button" data-ok class="btn p" style="width:100%">Davom etish</button></div>`;
  el.style.justifyContent = 'center';
  el.querySelector('[data-ok]').onclick = () => el.remove();
}
const locate = () => new Promise(r => { if (!navigator.geolocation) return r(null); navigator.geolocation.getCurrentPosition(p => r({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }), () => r(null), { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 }); });

function ask(st, refresh) {
  const done = () => { document.getElementById('faceAsk')?.remove(); refresh(); };
  const post = async (action, el, okFn) => { try { const r = await flow({ action }); okFn ? okFn(r) : (toast(r.message || 'Qayd etildi'), done()); } catch (e) { toast(e.message, true); } };
  if (st.ask === 'early' || st.ask === 'early_again') {
    sheet({ pill: `Erta kirildi · ${st.now}`, pillCss: PILL.early, title: st.ask === 'early' ? 'Ertaroq keldingizmi — ofisdamisiz?' : 'Hali ham tashqaridamisiz yoki ofisdamisiz?', text: 'Qisqa savol: javobingiz davomatda ko‘rinadi.', closable: false,
      opts: opt('office', C.ok, T.ok, '✓', 'Ofisdaman', 'Face ID — Keldim', true) + opt('out', C.brand, T.brand, '⌂', st.ask === 'early' ? 'Yo‘q, bormasdan turib kiryapman' : 'Hali tashqaridaman', 'Ish vaqtidan oldin qarab chiqyapman') },
    (o, el) => o === 'office' ? (el.remove(), go('/myday')) : post('early_outside', el, r => praiseView(el, r.praise)));
  } else if (st.ask === 'start') {
    const main = () => ({ pill: `Ish boshlandi · ${st.schedule?.start || ''}`, pillCss: PILL.in, title: 'Hozir qayerdasiz?', text: '«Keldim» belgisi hali yo‘q. Bittasini tanlang — keyin ilova ochiladi.',
      opts: opt('office', C.ok, T.ok, '✓', 'Ofisdaman', 'Face ID — Keldim (bino)', true) + (st.canTrip ? opt('trip', C.vio, T.vio, '➜', 'Ish safaridaman', 'Face ID + izoh + atrof rasmi + GPS') : '') + opt('not', C.muted, T.grey, '✕', 'Ishda emasman', st.permitToday ? 'javob so‘raganman yoki ruxsatsiz' : 'ruxsatsiz kelmadim') });
    sheet(main(), (o, el, render) => {
      if (o === 'office') { el.remove(); go('/myday'); } else if (o === 'trip') { el.remove(); go('/trip'); } else if (o === 'leave') { el.remove(); go('/trip?mode=leave'); } else if (o === 'back') render(main());
      else if (o === 'unexcused') post('absent_unexcused', el, r => praiseView(el, r.message, 'Qayd etildi'));
      // Rahbar qarori: «Javob so'raganman» faqat bugunga OLDINDAN tasdiqlangan ruxsat bo'lsa ko'rinadi
      else if (o === 'not') render(st.permitToday ? { pill: 'Ishda emasman', pillCss: PILL.in, title: 'Bugun nima sababdan ishda emassiz?', text: 'Bugunga ruxsatingiz tasdiqlangan. «Javob so‘raganman» — Face ID va joylashuv olinadi.',
        opts: opt('leave', C.brand, T.brand, '✓', 'Javob so‘raganman', 'ruxsat tasdiqlangan · Face ID + GPS', true) + opt('unexcused', C.muted, T.grey, '✕', 'Ruxsatsiz kelmadim', 'kun oxirida rahbariyat ko‘radi · jarima 100 000 so‘m') + opt('back', C.muted, T.grey, '‹', 'Orqaga', '') }
        : { pill: 'Ishda emasman', pillCss: PILL.in, title: 'Bugun nima sababdan ishda emassiz?', text: 'Bugunga oldindan tasdiqlangan ruxsat yo‘q. Ruxsatni kamida bir kun oldin «Ruxsat so‘rash» orqali oling.',
        opts: opt('unexcused', C.bad, T.bad, '✕', 'Ruxsatsiz kelmadim', 'kun oxirida rahbariyat ko‘radi · jarima 100 000 so‘m', true) + opt('back', C.muted, T.grey, '‹', 'Orqaga', '') });
    });
  } else if (st.ask === 'trip_check') {
    sheet({ pill: `Ish safari · ${st.now}`, pillCss: PILL.out, title: 'Ofisga qaytdingizmi yoki hali safardamisiz?', text: '«Hali safardaman» — joylashuv tekshiriladi: oldingi nuqtadan 300 m ichida bo‘lsangiz, rasm so‘ralmaydi.',
      opts: opt('still', C.vio, T.vio, '➜', 'Hali safardaman', 'joylashuv tekshiriladi', true) + opt('back', C.ok, T.ok, '✓', 'Ofisga qaytdim', 'Face ID — bino ichida') },
    async (o, el) => {
      if (o === 'back') { el.remove(); return go('/trip?mode=return'); }
      const loc = await locate();
      if (!loc) return toast('Joylashuvni aniqlab bo‘lmadi. GPS yoqilganini tekshiring.', true);
      try { const r = await api('/api/face-attendance/me/flow', { method: 'POST', body: { action: 'trip_still', location: loc } });
        if (r.same) praiseView(el, r.message, 'Yaxshi, tushunarli'); else { el.remove(); toast(r.message); go('/trip?mode=moved'); } } catch (e) { toast(e.message, true); }
    });
  } else if (st.ask === 'after' || st.ask === 'after_again') {
    const again = st.ask === 'after_again';
    sheet({ pill: `Ish tugadi · ${st.schedule?.end || ''}`, pillCss: PILL.out, title: again ? 'Hali ham ofisdamisiz?' : 'Ish vaqti tugadi. Ketyapsizmi?', text: '«Hali ishdaman» desangiz, 30 daqiqadan keyin yana so‘raymiz.', closable: false,
      opts: opt('leave', C.brand, T.brand, '←', again ? 'Yo‘q, ketyapman' : 'Ketyapman', 'Face ID — Ketdim', true) + opt('stay', C.ok, T.ok, '✓', again ? 'Ha, ofisdaman' : 'Men hali ishdaman', '30 daqiqadan keyin yana so‘raladi') },
    (o, el) => o === 'leave' ? (el.remove(), go('/myday')) : post('after_working', el));
  }
}
