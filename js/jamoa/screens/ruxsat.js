// Ruxsat so'rash (kanvas: J-RuxsatTur, J-RuxsatKunlar, J-RuxsatSabab, J-RuxsatKech, J-RuxsatYuborildi, J-RuxsatTasdiq).
//   /ruxsat            — tur tanlovi + oldingi so'rovlar (+ admin/boshqaruvchiga «Ruxsat arizalari»)
//   /ruxsat/kelmaslik  — kelgusi 7 kun (ertangi qulf), 1–3 kun → sabab (majburiy) → yuborildi
//   /ruxsat/kech       — bugun / keyingi ish kuni, vaqt + sabab; «juda kech» holatlari
//   /ruxsat/admin      — admin/boshqaruvchi: [Tasdiqlash] / [Rad etish]
import { route, api, esc, toast, go, monthName } from '../core.js';
import { backhead, card, row, pill, tile, C, T, btn, chev } from '../ui.js';

const WDN = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
const dl = v => { const x = new Date(v + 'T00:00:00'); return isNaN(x) ? v : `${x.getDate()}-${monthName(x.getMonth())}`; };
const dlw = v => { const x = new Date(v + 'T00:00:00'); return isNaN(x) ? v : `${x.getDate()}-${monthName(x.getMonth())}, ${WDN[x.getDay()]}`; };
const ST = { pending: ['Kutilmoqda', C.warn, T.warn], approved: ['Tasdiqlandi', C.ok, T.ok], rejected: ['Rad etildi', C.bad, T.bad], expired: ['Vaqtida tasdiqlanmadi', C.bad, T.bad] };
const what = p => p.kind === 'late' ? `${dl(p.dates[0])} · ${p.until} gacha kech` : `${p.dates.map(dl).join(', ')} · kelmaslik`;
const LOCK = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2"></rect><path d="M8 11V7a4 4 0 0 1 8 0v4"></path></svg>';
const CHECK = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg>';
const fixed = inner => `<div style="height:80px"></div><div style="position:fixed;left:50%;transform:translateX(-50%);width:min(100%,520px);box-sizing:border-box;padding:0 16px;bottom:calc(var(--safe-b) + 26px);z-index:5">${inner}</div>`;
const optBtn = (href, ic, title, sub, primary) => primary
  ? `<a href="${href}" style="display:flex;align-items:center;gap:12px;min-height:64px;padding:10px 14px;border-radius:18px;background:#27519F;color:#fff;text-decoration:none;box-sizing:border-box"><span aria-hidden="true" style="width:38px;height:38px;border-radius:13px;background:rgba(255,255,255,.16);display:flex;align-items:center;justify-content:center;flex-shrink:0">${ic}</span><span style="flex:1"><b style="font-size:15.5px">${esc(title)}</b><br><span style="font-size:12.5px;color:rgba(255,255,255,.8)">${esc(sub)}</span></span></a>`
  : `<a href="${href}" style="display:flex;align-items:center;gap:12px;min-height:64px;padding:10px 14px;border-radius:18px;background:rgba(255,255,255,.85);border:1px solid rgba(22,35,59,.07);color:#16233B;text-decoration:none;box-sizing:border-box"><span aria-hidden="true" style="width:38px;height:38px;border-radius:13px;background:${T.warn};color:${C.warn};display:flex;align-items:center;justify-content:center;flex-shrink:0">${ic}</span><span style="flex:1"><b style="font-size:15.5px">${esc(title)}</b><br><span style="font-size:12.5px;color:${C.muted}">${esc(sub)}</span></span></a>`;
const area = (ph, id = 'rs') => `<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Sabab (majburiy)<textarea id="${id}" maxlength="500" placeholder="${esc(ph)}" style="height:96px;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.8);border:1px solid rgba(22,35,59,.10);font-size:15px;color:#16233B;resize:none;font-weight:400;font-family:inherit"></textarea></label>`;
const ICAL = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 11h18"></path></svg>';
const ICLK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"></circle><path d="M12 7v5l3 2"></path></svg>';

// J-RuxsatTur
route('/ruxsat', async () => {
  const me = await api('/api/ruxsat/me');
  const hist = (me.permits || []).slice(0, 8).map(p => row(tile(p.kind === 'late' ? 'clock' : 'cal', (ST[p.status] || ST.pending)[1], (ST[p.status] || ST.pending)[2], 36), esc(what(p)), esc(p.decidedBy || (p.status === 'pending' ? 'ko‘rib chiqilmoqda' : '')), pill(...(ST[p.status] || [p.status, C.muted, T.grey])))).join('');
  const notes = (me.notices || []).filter(n => n.status === 'expired').map(n => card(`${pill('Vaqtida tasdiqlanmadi', C.bad, T.bad)}<div style="font-size:13.5px;line-height:1.5;color:#33415C">${esc(n.text)}</div>`)).join('');
  const html = `${backhead("Ruxsat so'rash")}
    ${card(`<div style="font-size:14px;line-height:1.5;color:#33415C">Ruxsatni faqat admin yoki boshqaruvchi tasdiqlaydi. Tasdiqlanmagan ruxsat — ruxsat berilmagan hisoblanadi.</div>`)}
    ${notes}
    ${optBtn('#/ruxsat/kelmaslik', ICAL, 'Ishga kelmaslik', 'Kelgusi 7 kun ichida 1–3 kun · kamida 1 kun oldin', true)}
    ${optBtn('#/ruxsat/kech', ICLK, 'Ishga kech qolish', 'Bugun yoki keyingi ish kuni · ish boshlanishidan 1 soat oldin')}
    ${me.canApprove ? card(row(tile('check', C.brand, T.brand, 36), 'Ruxsat arizalari', 'Tasdiqlash / rad etish', chev(), '#/ruxsat/admin'), 'tight') : ''}
    <div class="lbl">Oldingi so‘rovlar</div>
    ${card(hist || `<div style="font-size:13px;color:${C.muted};padding:6px 0">Hali so'rov yo'q</div>`, 'tight')}`;
  return { nobar: true, html };
});

// J-RuxsatKunlar → J-RuxsatSabab → J-RuxsatYuborildi
route('/ruxsat/kelmaslik', async () => {
  const me = await api('/api/ruxsat/me');
  const opts = (me.absentOptions || []).filter(o => !o.off);
  const dayBtn = o => o.locked
    ? `<button type="button" disabled style="display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 14px;border-radius:16px;background:rgba(22,35,59,.04);border:1px dashed rgba(22,35,59,.15);color:${C.muted};text-align:left;font-family:inherit"><span>${LOCK}</span><span style="flex:1"><b style="font-size:15px">${esc(dlw(o.date))}</b><br><span style="font-size:12.5px">Bu kun uchun ruxsat so‘rashga juda kech</span></span></button>`
    : `<button type="button" data-d="${esc(o.date)}" aria-pressed="false" style="display:flex;align-items:center;gap:12px;min-height:56px;padding:8px 14px;border-radius:16px;background:rgba(255,255,255,.85);border:1px solid rgba(22,35,59,.07);color:#16233B;text-align:left;font-family:inherit"><span data-box style="width:24px;height:24px;border-radius:8px;display:flex;align-items:center;justify-content:center;background:rgba(22,35,59,.06)"></span><b style="flex:1;font-size:15px">${esc(dlw(o.date))}</b></button>`;
  const html = `${backhead('Ishga kelmaslik')}<div id="st1" style="display:flex;flex-direction:column;gap:12px">
    <div style="font-size:13.5px;line-height:1.5;color:#33415C">1 tadan 3 tagacha kun tanlang. Ertangi kun uchun so‘rab bo‘lmaydi — eng kechi bir kun oldin 23:59 gacha.</div>
    <div style="display:flex;flex-direction:column;gap:8px">${opts.map(dayBtn).join('')}</div>
    <div id="cnt" style="font-size:12.5px;color:${C.muted}">Dam olish kunlari ko‘rsatilmaydi · tanlandi: 0 / 3</div>
    ${fixed(btn('Tasdiqlash', '', 'p', 'data-next disabled'))}</div>
    <div id="st2" style="display:none;flex-direction:column;gap:12px">
    ${card(`<span id="sel"></span><div style="font-size:13.5px;line-height:1.5;color:#33415C">Ariza admin va boshqaruvchiga yuboriladi. Ular tasdiqlasa — bu kunlar ruxsat (ta’til kabi), jarima yozilmaydi.</div>`)}
    ${area('Masalan: oilaviy marosim, shifokor qabuli')}
    <div style="font-size:12.5px;color:${C.muted}">Kamida 3 ta belgi · 500 tagacha</div>
    ${fixed(btn('Yuborish', 'send', 'p', 'data-send'))}</div>`;
  return { nobar: true, html, mount(el) {
    const sel = new Set();
    const nx = el.querySelector('[data-next]');
    el.querySelectorAll('[data-d]').forEach(b => b.onclick = () => {
      const d = b.dataset.d;
      if (sel.has(d)) sel.delete(d); else { if (sel.size >= 3) return toast('Ko‘pi bilan 3 kun', true); sel.add(d); }
      const on = sel.has(d);
      b.setAttribute('aria-pressed', on); b.style.background = on ? '#27519F' : 'rgba(255,255,255,.85)'; b.style.color = on ? '#fff' : '#16233B';
      b.querySelector('[data-box]').innerHTML = on ? CHECK : ''; b.querySelector('[data-box]').style.background = on ? 'rgba(255,255,255,.2)' : 'rgba(22,35,59,.06)';
      el.querySelector('#cnt').textContent = `Dam olish kunlari ko‘rsatilmaydi · tanlandi: ${sel.size} / 3`;
      nx.disabled = !sel.size; nx.textContent = sel.size ? `Tasdiqlash · ${sel.size} kun` : 'Tasdiqlash';
    });
    nx.onclick = () => {
      if (!sel.size) return;
      el.querySelector('#st1').style.display = 'none'; el.querySelector('#st2').style.display = 'flex';
      el.querySelector('#sel').innerHTML = pill(`${[...sel].sort().map(dl).join(', ')} · ${sel.size} kun`, C.brand, T.brand);
      el.querySelector('#rs').focus();
    };
    el.querySelector('[data-send]').onclick = async e => {
      const reason = el.querySelector('#rs').value.trim();
      if (reason.length < 3) return toast('Sababni yozing', true);
      e.currentTarget.disabled = true;
      try { await api('/api/ruxsat/me/absent', { method: 'POST', body: { dates: [...sel], reason } }); go('/ruxsat/ok', true); }
      catch (x) { e.currentTarget.disabled = false; toast(x.message, true); }
    };
  } };
});

// J-RuxsatKech (+ «juda kech» holatlari)
route('/ruxsat/kech', async () => {
  const me = await api('/api/ruxsat/me');
  const days = (me.lateDates || []).filter(d => !d.off);
  const LBL = (d, i) => `${i === 0 && d.date === me.today ? 'Bugun' : 'Keyingi ish kuni'} · ${dl(d.date)}`;
  const html = `${backhead('Ishga kech qolish')}
    <div style="display:flex;gap:8px">${days.map((d, i) => `<button type="button" data-k="${esc(d.date)}" style="flex:1;height:44px;border-radius:14px;border:0;font-weight:700;font-size:14px;font-family:inherit;background:rgba(22,35,59,.06);color:#16233B">${esc(LBL(d, i))}</button>`).join('')}</div>
    <div id="kb" style="display:flex;flex-direction:column;gap:12px"></div>`;
  return { nobar: true, html, mount(el) {
    const show = date => {
      const d = days.find(x => x.date === date); if (!d) return;
      el.querySelectorAll('[data-k]').forEach(b => { const on = b.dataset.k === date; b.style.background = on ? '#27519F' : 'rgba(22,35,59,.06)'; b.style.color = on ? '#fff' : '#16233B'; b.setAttribute('aria-pressed', on); });
      const kb = el.querySelector('#kb');
      if (d.state === 'started') { kb.innerHTML = card(`${pill(`Ish boshlandi · ${d.start}`, C.bad, T.bad)}<h2 class="h" style="margin:0;font-size:18px">Siz allaqachon kechga qoldingiz</h2><div style="font-size:13.5px;line-height:1.5;color:#33415C">Ruxsat so‘rashga juda kech. Sizga kechikish jarimasi qo‘llanildi.</div>`); return; }
      if (d.state === 'too_late') { kb.innerHTML = card(`${pill('1 soatdan kam qoldi', C.warn, T.warn)}<div style="font-size:13.5px;line-height:1.5;color:#33415C">Ish boshlanishiga (${esc(d.start)}) 1 soatdan kam qoldi — bu kun uchun kech qolish ruxsatini so‘rab bo‘lmaydi. Keyingi ish kuni uchun so‘rashingiz mumkin.</div>`); return; }
      kb.innerHTML = `<label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Qachongacha kelasiz?<span style="display:flex;align-items:center;gap:10px;height:50px;padding:0 14px;border-radius:16px;background:rgba(255,255,255,.8);border:1px solid rgba(22,35,59,.10)"><input id="un" type="time" step="300" style="flex:1;border:0;outline:0;background:transparent;font-size:15px;font-weight:600;color:#16233B;font-family:inherit"><span style="font-size:12.5px;color:${C.muted}">grafik ${esc(d.start)}</span></span></label>
        ${area('Masalan: farzandimni bog‘chaga olib boraman')}
        ${card(`${pill('Muhim', C.warn, T.warn)}<div style="font-size:13px;line-height:1.5;color:#33415C">Ariza ish boshlanishidan kamida 1 soat oldin yuboriladi. Ish boshlanguncha tasdiqlanmasa — ruxsat berilmagan hisoblanadi va kechikish jarimasi odatdagidek qo‘llanadi.</div>`)}
        ${fixed(btn('Yuborish', 'send', 'p', 'data-send'))}`;
      kb.querySelector('[data-send]').onclick = async e => {
        const until = kb.querySelector('#un').value, reason = kb.querySelector('#rs').value.trim();
        if (!until) return toast('Qachongacha kelishingizni kiriting', true);
        if (reason.length < 3) return toast('Sababni yozing', true);
        e.currentTarget.disabled = true;
        try { await api('/api/ruxsat/me/late', { method: 'POST', body: { date, until, reason } }); go('/ruxsat/ok', true); }
        catch (x) { e.currentTarget.disabled = false; toast(x.message, true); }
      };
    };
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => show(b.dataset.k));
    if (days[0]) show(days[0].date);
  } };
});

// J-RuxsatYuborildi
route('/ruxsat/ok', async () => ({ nobar: true, html: `${backhead("Ruxsat so'rash")}
  <div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center;min-height:420px">
  <div aria-hidden="true" style="width:96px;height:96px;border-radius:48px;background:${T.ok};color:${C.ok};display:flex;align-items:center;justify-content:center"><svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"></path></svg></div>
  <h2 class="h" style="margin:0;font-size:22px">Ariza yuborildi</h2><div style="font-size:14px;line-height:1.5;color:#33415C;max-width:300px">Admin yoki boshqaruvchi ko‘rib chiqadi. Javob shu yerda va bosh sahifada ko‘rinadi.</div></div>
  ${fixed(`<a class="btn p" href="#/">Bosh sahifaga</a>`)}` }));

// J-RuxsatTasdiq
route('/ruxsat/admin', async () => {
  const a = await api('/api/ruxsat/admin');
  const reqCard = p => card(`<div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><div><div style="font-size:15.5px;font-weight:700">${esc(p.name)}</div><div style="font-size:12.5px;color:${C.muted}">${esc(what(p))}</div></div>${p.kind === 'late' ? pill('Kech qolish', C.warn, T.warn) : pill('Kelmaslik', C.brand, T.brand)}</div>
    <div style="font-size:13.5px;line-height:1.5;color:#33415C">«${esc(p.reason)}»</div>
    <div style="display:flex;gap:8px"><button type="button" data-ok="${esc(p.id)}" style="flex:1;height:44px;border-radius:14px;border:0;background:#27519F;color:#fff;font-weight:700;font-size:14px;font-family:inherit">Tasdiqlash</button><button type="button" data-no="${esc(p.id)}" style="flex:1;height:44px;border-radius:14px;border:0;background:${T.bad};color:${C.bad};font-weight:700;font-size:14px;font-family:inherit">Rad etish</button></div>`);
  const html = `${backhead('Ruxsat arizalari')}
    <div style="display:flex;gap:8px;flex-wrap:wrap">${pill(`Kutilmoqda · ${a.pending.length}`, C.warn, T.warn)}${a.dayEnd.length ? pill(`Javob kutilayotgan kelmaganlar · ${a.dayEnd.length}`, C.bad, T.bad) : ''}</div>
    ${a.pending.map(reqCard).join('') || card(`<div style="font-size:13.5px;color:${C.muted}">Kutilayotgan ariza yo‘q</div>`)}
    <div class="lbl">Kelmagan kunlar — izohlar</div>
    ${card(a.absences.filter(x => x.state !== 'pending').slice(0, 20).map(x => row(tile('alert', x.state === 'excused' ? C.ok : C.bad, x.state === 'excused' ? T.ok : T.bad, 36), `${esc(x.name)} · ${esc(dl(x.date))}`, esc(x.state === 'excused' ? 'ruxsat bergan' : (x.explanation ? `«${x.explanation}»` : 'izoh kutilmoqda')), x.amount ? esc(String(x.amount)) : '—')).join('') || `<div style="font-size:13px;color:${C.muted}">Hali yo‘q</div>`, 'tight')}`;
  return { nobar: true, html, mount(el) {
    el.querySelectorAll('[data-ok],[data-no]').forEach(b => b.onclick = async () => {
      b.disabled = true;
      try { await api(`/api/ruxsat/permits/${encodeURIComponent(b.dataset.ok || b.dataset.no)}/decide`, { method: 'POST', body: { action: b.dataset.ok ? 'approve' : 'reject' } }); toast(b.dataset.ok ? 'Tasdiqlandi' : 'Rad etildi'); dispatchEvent(new HashChangeEvent('hashchange')); }
      catch (x) { b.disabled = false; toast(x.message, true); }
    });
  } };
});
