// J-HomeFaceCard (bosh sahifa · hamma xodimlar) + so'rovlar: J-AskEarly/J-EarlyPraise, J-AskStart, J-NotAtWork, J-TripCheck, J-AskAfterHours.
// Holat va so'rash chastotasi serverda: GET /api/face-attendance/me/status (so'rovlar faqat FACE_LOCK_ENABLED=1 bo'lsa).
import { api, esc, go, toast } from '../core.js';
import { C, T } from '../ui.js';

const FACE = '<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2"></path><path d="M9 10h.01M15 10h.01M9.5 15a3.5 3.5 0 0 0 5 0"></path></svg>';
const TONE = { ok: [C.ok, T.ok, '✓'], warn: [C.warn, T.warn, '!'], bad: [C.bad, T.bad, '⏱'], vio: [C.vio, T.vio, '➜'], brand: [C.brand, T.brand, '☀'], muted: [C.muted, T.grey, '•'] };
const PILL = { early: 'background:rgba(21,128,61,0.10);color:#15803D', in: 'background:rgba(194,65,12,0.10);color:#9A3412', out: 'background:rgba(39,81,159,0.10);color:#1D3E7D' };
const tile = (c, b, ch, s = 40) => `<div aria-hidden="true" style="width:${s}px;height:${s}px;border-radius:13px;background:${b};color:${c};display:flex;align-items:center;justify-content:center;font-weight:800;font-size:18px;flex-shrink:0">${ch}</div>`;
const flow = body => api('/api/face-attendance/me/flow', { method: 'POST', body, timeout: 90000 });

export function cardHtml(st, { button = true } = {}) {
  const c = st?.card || { tone: 'muted', title: 'Face ID holati yuklanmoqda…', sub: '' };
  const [col, tint, ch] = TONE[c.tone] || TONE.muted;
  return `<div class="g rise" data-facecard style="border-radius:22px;padding:16px;display:flex;flex-direction:column;gap:12px;border-left:4px solid ${col}">
    <div style="display:flex;gap:12px;align-items:center">${tile(col, tint, ch)}<div style="flex:1;min-width:0"><div style="font-size:12px;font-weight:700;color:${col};text-transform:uppercase;letter-spacing:.02em">Face ID davomat</div><div style="font-size:16px;font-weight:700;line-height:1.3">${esc(c.title)}</div>${c.sub ? `<div style="font-size:12.5px;color:${C.muted};margin-top:2px">${esc(c.sub)}</div>` : ''}</div></div>
    ${button ? `<a href="#/myday" style="height:52px;border-radius:16px;background:${C.brand};color:#fff;font-size:16px;font-weight:800;display:flex;align-items:center;justify-content:center;gap:10px;text-decoration:none">${FACE}Kirish / Chiqish</a>` : ''}
  </div>`;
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
      opts: opt('office', C.ok, T.ok, '✓', 'Ofisdaman', 'Face ID — Keldim (bino)', true) + (st.canTrip ? opt('trip', C.vio, T.vio, '➜', 'Ish safaridaman', 'Face ID + izoh + atrof rasmi + GPS') : '') + opt('not', C.muted, T.grey, '✕', 'Ishda emasman', 'javob so‘raganman yoki ruxsatsiz') });
    sheet(main(), (o, el, render) => {
      if (o === 'office') { el.remove(); go('/myday'); } else if (o === 'trip') { el.remove(); go('/trip'); } else if (o === 'leave') { el.remove(); go('/trip?mode=leave'); } else if (o === 'back') render(main());
      else if (o === 'unexcused') post('absent_unexcused', el, r => praiseView(el, r.message, 'Qayd etildi'));
      else if (o === 'not') render({ pill: 'Ishda emasman', pillCss: PILL.in, title: 'Bugun nima sababdan ishda emassiz?', text: '«Javob so‘raganman» — Face ID va joylashuv olinadi. Rahbariyatni ogohlantiramiz. Ruxsat berilgan bo‘lsa, jarima yozilmaydi.',
        opts: opt('leave', C.brand, T.brand, '✓', 'Javob so‘raganman', 'Face ID + GPS · rahbariyat tasdiqlaydi', true) + opt('unexcused', C.muted, T.grey, '✕', 'Ruxsatsiz kelmadim', 'holat qayd etiladi, jarima odatdagidek') + opt('back', C.muted, T.grey, '‹', 'Orqaga', '') });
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
