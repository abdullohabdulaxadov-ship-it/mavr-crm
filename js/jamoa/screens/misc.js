// Marketing, SMS, analitika, mobil ilova, Telegram bot sozlamasi, yo'riqnomalar, arxiv,
// akademik, muloqot, qabulxona (tashrif, yordamchi ustoz), "tez orada" sahifalari
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, iso, monthKey, monthName, debounce, cached, confirmSheet, loadState, tk } from '../core.js';
import { tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, soon, STU_G, IMG, statBox, wirehead, wrow, wsec } from '../ui.js';
import { allLeads, closedAmount, inMonth, mgrStats, LANGS, saveLead, COLS, stLabel, managers } from './sales.js';
import { groupsList, staffName, todayWd, endTime, daysLabel } from './teach.js';
import { emps, roleL } from './staff.js';

// ── Marketing (Target monitoringi) ─────────────────────────────────────────
route('/marketing', async ({ q }) => {
  // Yagona hisob: /api/marketing/target (server SQL) — standart BARCHA kurslar (Desktop D-M1 / J-TargetHome bilan bir xil raqamlar);
  // kurs tanlansa lidlar shu yo'nalish bo'yicha, sarf esa kursga bo'linmagani uchun narxlar (CPL/CPQL) server tomonidan berilmaydi
  const mk = q.m || monthKey(); const lang = ['english', 'russian', 'pmt'].includes(q.l) ? q.l : '';
  const d = await api('/api/marketing/target?' + new URLSearchParams({ month: mk, ...(lang ? { course: lang } : {}) })).catch(e => ({ error: e.message }));
  if (d.error) return { html: `${tophead('Marketing', 'Target monitoringi')}${soon(d.error, '')}` };
  const plan = d.plan || {}, F = d.fact, month = Object.fromEntries((d.days || []).map(x => [x.date, x]));
  const usd = v => v ? '$' + Number(v).toFixed(Number(v) % 1 ? 2 : 0) : '—', n = v => v ? fmt(v) : '—', pc = v => v == null ? '—' : Math.round(v) + '%';
  const M = [['coin', 'Budget (USD)', usd(plan.budget), usd(F.spend)], ['file', 'Lid soni', n(plan.leads), n(F.leads)], ['cardw', 'Lid narxi', usd(plan.cpl), d.spendByCourse === false ? '—*' : usd(F.cpl)],
    ['check', 'Sifatli lid soni', n(plan.qualified), n(F.qualified)], ['flag', 'Sifatli lid narxi', usd(plan.cpql), d.spendByCourse === false ? '—*' : usd(F.cpql)], ['chart', 'Lid → Sifatli lid %', pc(plan.qualPct), pc(F.qualPct)]];
  const mOpts = Array.from({ length: 6 }, (_, i) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - i); const k = iso(d).slice(0, 7); const mn = monthName(d.getMonth()); return [k, `${mn[0].toUpperCase() + mn.slice(1)} ${d.getFullYear()}`]; });
  const days = Object.keys(month).sort().reverse();
  const canEdit = !!d.canEdit;
  const ddmm = d => d.slice(8, 10) + '.' + d.slice(5, 7);
  const html = `${tophead('Marketing', 'Target monitoringi', canEdit ? iconbtn('plus', "Qo'shish", '', false, 'data-plus') : '')}
    ${chips(MK_CH.filter(([k]) => k !== 'sms').map(([k, l]) => [{ kontent: 'k', raqobat: 'r', mstat: 's' }[k] || k, l]), 't', 'mk')}
    <div style="display:flex;gap:10px;align-items:flex-end"><div style="flex:1;min-width:0">${select('Oy', mOpts, mk, 'id="mo" style="padding:0 30px 0 12px;font-size:14px;background-position:right 10px center;text-overflow:ellipsis;white-space:nowrap"')}</div><div style="flex:1.15;min-width:0">${seg([['', 'Barcha'], ['english', 'Ingliz'], ['russian', 'Rus'], ['pmt', 'PMT']], lang, 'l').replace(/<button /g, '<button style="font-size:12px;padding:0 2px;min-width:0" ')}</div></div>
    ${d.spendByCourse === false ? `<div style="font-size:12px;color:${C.muted};margin-top:-4px">* ${esc(d.spendNote || "Sarf kursga bo'linmagan")}</div>` : ''}${d.salesError ? `<div style="font-size:12px;color:${C.bad}">Sotuv voronkasi: ${esc(d.salesError)}</div>` : ''}
    <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${M.map(([ic, t, p, f]) => `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px;display:flex;flex-direction:column;gap:6px">${tile(ic, C.brand, T.brand, 28)}<div style="font-size:12.5px;font-weight:700">${t}</div><div style="display:flex;gap:14px;font-size:11.5px;color:${C.muted}"><span>Plan <b style="color:${C.navy}">${p}</b></span><span>Fakt <b style="color:${C.navy}">${f}</b></span></div><div style="height:4px;border-radius:2px;background:rgba(39,81,159,.10);overflow:hidden"><i class="mkbar" style="display:block;height:100%;width:0;border-radius:2px;background:${C.brand};transition:width .6s cubic-bezier(.2,.8,.2,1)"></i></div></div>`).join('')}</div>
    ${card(`<div class="sect"><h2>Kunlik reklama ma'lumotlari</h2>${canEdit ? `<button type="button" data-add style="border:0;background:none;color:${C.brand};font-size:13px;font-weight:600">+ Kiritish</button>` : ''}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr 1fr;font-size:11.5px;font-weight:700;color:${C.muted};text-transform:uppercase;padding:0 4px"><span>Sana</span><span>Sarf ($)</span><span>Lidlar</span></div>
      ${(days.length ? days : [iso(), iso(new Date(Date.now() - 864e5))].filter(d => d.startsWith(mk))).map(d => `<div ${canEdit ? `data-day="${d}"` : ''} style="display:grid;grid-template-columns:1fr 1fr 1fr;font-size:14px;padding:10px 4px;border-top:1px solid rgba(22,35,59,.07)"><b>${ddmm(d)}</b><span>${month[d] ? '$' + Number(month[d].budget || 0).toFixed(2) : '—'}</span><span>${month[d] ? month[d].leadCount || 0 : '—'}</span></div>`).join('')}`, '', 'gap:6px')}`;
  const RT = [[F.spend, plan.budget], [F.leads, plan.leads], [plan.cpl, F.cpl], [F.qualified, plan.qualified], [plan.cpql, F.cpql], [F.qualPct, plan.qualPct]];
  return { html, mount(el) { el.querySelectorAll('.mkbar').forEach((b, i) => { const [x, y] = RT[i]; const v = x && y ? Math.min(100, Math.round(x / y * 100)) : 0; b.style.background = v >= 90 ? C.ok : v >= 60 ? C.brand : C.warn; requestAnimationFrame(() => requestAnimationFrame(() => { b.style.width = v + '%'; })); });
    el.querySelector('[data-tplan]') && (el.querySelector('[data-tplan]').onclick = async () => (await import('./extraflow.js')).targetPlan());
    el.querySelector('#mo').onchange = e => go('/marketing?' + new URLSearchParams({ m: e.target.value, ...(lang ? { l: lang } : {}) }), true); el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => go('/marketing?' + new URLSearchParams({ m: mk, ...(b.dataset.l ? { l: b.dataset.l } : {}) }), true));
    el.querySelectorAll('[data-mk]').forEach(b => b.onclick = () => go({ t: '/marketing', k: '/soon/kontent', r: '/soon/raqobat', s: '/soon/mstat', sms: '/sms' }[b.dataset.mk]));
    el.querySelector('[data-add]') && (el.querySelector('[data-add]').onclick = async () => (await import('./finalflow.js')).targetDaily());
    el.querySelector('[data-plus]') && (el.querySelector('[data-plus]').onclick = () => sheet(`<h3>Qo'shish</h3><button type="button" class="opt" data-pa="d">Kunlik reklama ma'lumoti</button><button type="button" class="opt" data-pa="p">Oylik reja (Plan)</button><button type="button" class="opt" data-pa="m">Ko'rsatkichni qo'lda kiritish</button>`, { onMount: (s2, c) => s2.querySelectorAll('[data-pa]').forEach(x => x.onclick = async () => { c(); x.dataset.pa === 'd' ? (await import('./finalflow.js')).targetDaily() : x.dataset.pa === 'p' ? (await import('./extraflow.js')).targetPlan() : (await import('./extraflow.js')).manualMetric(); }) }));
    el.querySelector('[data-man]') && (el.querySelector('[data-man]').onclick = async () => (await import('./extraflow.js')).manualMetric());
    el.querySelectorAll('[data-day]').forEach(b => b.onclick = async () => (await import('./finalflow.js')).targetDaily(b.dataset.day));
  } };
});

// ── SMS rassilka (CRM renderSms: auditoriya → tanlash → o'rin egallovchilar → /api/sms/send) ──
const SMS_PH = [['{ism}', 'Ism'], ['{ustoz}', 'Ustoz'], ['{sinov_guruh}', 'Sinov guruhi']];
const smsSel = new Set(); let smsAud = 'lidlar';
const teacherRec = id => { if (!id) return null; const h = (store.state.hrEmployees || []).find(e => e.id === id), t = (store.state.teachers || []).find(e => e.id === id); return h || t ? { ...(t || {}), ...(h || {}) } : null; };
function smsList(a) {
  const S = (store.state.students || []).filter(s => s.phone && !s.isStaffDemo);
  if (a === 'oquvchilar') return S.map(s => ({ id: s.id, type: 'student', name: s.name || '(ismsiz)', phone: s.phone, sub: s.group || '', teacherId: s.teacherId || '' }));
  if (a === 'qarzdorlar') return S.filter(s => Number(s.debtAmount || 0) > 0 || s.paymentDueDate).map(s => ({ id: s.id, type: 'debtor', name: s.name || '(ismsiz)', phone: s.phone, sub: Number(s.debtAmount || 0) > 0 ? `${fmt(s.debtAmount)} so'm qarz` : (s.paymentDueDate || ''), teacherId: s.teacherId || '' }));
  return allLeads().filter(l => l.phone).map(l => ({ id: l.id, type: 'lead', name: l.name || '(ismsiz)', phone: l.phone, sub: stLabel(l.status), teacherId: l.paymentOnboarding?.teacherId || '' }));
}
route('/sms', async ({ q }) => {
  const a = ['lidlar', 'oquvchilar', 'qarzdorlar'].includes(q.a) ? q.a : 'lidlar'; if (a !== smsAud) { smsSel.clear(); smsAud = a; }
  const qs = String(q.s || '').toLowerCase(); const all = smsList(a); const list = qs ? all.filter(r => r.name.toLowerCase().includes(qs) || String(r.phone).includes(qs)) : all;
  const key = r => `${r.type}:${r.id}`; const allOn = list.length && list.every(r => smsSel.has(key(r)));
  const SHOW = 300;
  const html = `<div style="display:flex;align-items:center;gap:12px"><a href="#/marketing" class="ib g" aria-label="Orqaga">${svg('back', 20)}</a><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">Marketing bo'limi</div><div style="font-size:19px;font-weight:700">SMS rassilka</div></div>${iconbtn('clock', 'Balans va tarix', '', false, 'data-hist')}</div>
    ${seg([['lidlar', 'Sotuv lidlari'], ['oquvchilar', "O'quvchilar"], ['qarzdorlar', 'Qarzdorlar']], a, 'aud')}
    ${search("Ism yoki telefon bo'yicha qidirish", q.s || '').replace('class="search g"', 'class="search g" style="height:44px"').replace('font-size', 'font-size')}
    <div class="g" style="border-radius:22px;padding:8px 14px;display:flex;flex-direction:column"><label style="display:flex;align-items:center;gap:10px;min-height:40px;cursor:pointer;font-size:13px;font-weight:700"><input type="checkbox" data-all ${allOn ? 'checked' : ''} style="width:18px;height:18px;margin:0">Hammasini tanlash (${list.length})</label>
      ${list.slice(0, SHOW).map(r => `<label class="row" style="cursor:pointer"><input type="checkbox" data-rc="${esc(key(r))}" ${smsSel.has(key(r)) ? 'checked' : ''} style="width:20px;height:20px;margin:0;flex:none"><div class="m"><div class="tt">${esc(r.name)}</div><div class="ss">${esc(r.sub || r.phone)}</div></div></label>`).join('') || `<div style="font-size:13px;color:${C.muted};padding:10px 0">Hech kim topilmadi</div>`}
      ${list.length > SHOW ? `<div style="font-size:12px;color:${C.muted};text-align:center;padding:8px 0">Yana ${list.length - SHOW} ta — qidiruv bilan toraytiring (Hammasini tanlash barchasini oladi)</div>` : ''}</div>
    <div style="height:150px"></div>
    <div class="g" data-bar style="position:fixed;left:50%;transform:translateX(-50%);width:calc(100% - 28px);max-width:492px;bottom:calc(var(--safe-b) + 14px);z-index:20;display:none;align-items:center;gap:10px;padding:8px 8px 8px 16px;border-radius:24px"><b data-n style="flex:1;font-size:14px">${smsSel.size} ta qabul qiluvchi</b>${btn('Xabar yozish', 'sms', 'p sm', 'data-open')}</div>
    <div data-cbg style="position:fixed;inset:0;background:rgba(22,35,59,.38);z-index:40"></div>
    <div role="dialog" aria-label="Xabar matni" data-comp style="position:fixed;left:50%;transform:translateX(-50%);width:100%;max-width:520px;bottom:0;min-height:324px;z-index:41;border-radius:30px 30px 0 0;background:rgba(248,250,254,.96);backdrop-filter:blur(30px) saturate(180%);-webkit-backdrop-filter:blur(30px) saturate(180%);box-shadow:0 -10px 40px rgba(22,35,59,.18),inset 0 1px 0 rgba(255,255,255,.95);padding:10px 18px calc(var(--safe-b) + 22px);display:flex;flex-direction:column;gap:14px">
      <div aria-hidden="true" style="width:40px;height:5px;border-radius:3px;background:rgba(22,35,59,.18);align-self:center"></div>
      <div style="display:flex;align-items:flex-start;gap:10px"><h2 class="h" style="flex:1;margin:0;font-size:21px;font-weight:700">Xabar matni</h2><button type="button" data-cx aria-label="Yopish" style="width:40px;height:40px;border-radius:20px;background:rgba(22,35,59,.07);display:flex;align-items:center;justify-content:center">${svg('x', 18)}</button></div>
      <label style="display:flex;flex-direction:column;gap:6px;font-size:13px;font-weight:600;color:${C.muted}">Matn<textarea id="tx" maxlength="480" aria-label="Matn" style="height:80px;padding:12px 14px;border-radius:16px;background:rgba(255,255,255,.85);border:1px solid rgba(22,35,59,.10);font-size:15px;color:${C.navy};resize:none;outline:none"></textarea></label>
      <div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">${SMS_PH.map(([k, l]) => `<button type="button" data-ph="${k}" title="${esc(l)}" style="height:40px;padding:0 12px;border-radius:9px;background:rgba(39,81,159,.10);color:${C.brand};font-size:12.5px;font-weight:700">${k}</button>`).join('')}<a href="#/sms/templates" style="margin-left:auto;min-height:40px;display:inline-flex;align-items:center;font-size:12.5px;font-weight:600">Shablonlar</a></div>
      <div data-cc style="font-size:12px;color:${C.muted};margin-top:-8px"></div>
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><span data-n2 style="font-size:13px;color:${C.muted}">${smsSel.size} ta qabul qiluvchi</span><button type="button" class="btn sm" data-send style="height:50px;border-radius:16px;font-size:15px;width:auto;padding:0 18px">${svg('send', 18)}Yuborish</button></div>
    </div>`;
  return { html, nobar: true, mount(el) {
    const nav = o => go('/sms?' + new URLSearchParams({ a, s: q.s || '', ...o }), true);
    const sb = el.querySelector('[data-send]');
    const upd = () => { const t = `${smsSel.size} ta qabul qiluvchi`; el.querySelector('[data-n]').textContent = t; el.querySelector('[data-n2]').textContent = t; const on = smsSel.size > 0;
      sb.style.background = on ? C.brand : 'rgba(22,35,59,.08)'; sb.style.color = on ? '#fff' : '#8A96AD'; sb.style.boxShadow = on ? '0 8px 20px rgba(39,81,159,.30)' : 'none'; };
    const comp = open => { el.querySelector('[data-comp]').style.display = open ? 'flex' : 'none'; el.querySelector('[data-cbg]').style.display = open ? 'block' : 'none'; el.querySelector('[data-bar]').style.display = open ? 'none' : 'flex'; };
    el.querySelector('[data-cx]').onclick = () => comp(false); el.querySelector('[data-cbg]').onclick = () => comp(false); el.querySelector('[data-open]').onclick = () => comp(true);
    comp(!q.s && !smsSel.size); upd();
    el.querySelectorAll('[data-aud]').forEach(b => b.onclick = () => nav({ a: b.dataset.aud, s: '' }));
    const si = el.querySelector('[data-search]'); if (si) si.onchange = () => nav({ s: si.value.trim() });
    el.querySelectorAll('[data-rc]').forEach(c => c.onchange = () => { c.checked ? smsSel.add(c.dataset.rc) : smsSel.delete(c.dataset.rc); upd(); });
    el.querySelector('[data-all]').onchange = e => { list.forEach(r => e.target.checked ? smsSel.add(key(r)) : smsSel.delete(key(r))); el.querySelectorAll('[data-rc]').forEach(c => c.checked = e.target.checked); upd(); };
    const tx = el.querySelector('#tx'); const cc = () => { const n = tx.value.length; el.querySelector('[data-cc]').textContent = n ? `${n} belgi · ${Math.ceil(n / 70)} SMS segment` : ''; }; tx.oninput = cc;
    el.querySelectorAll('[data-ph]').forEach(b => b.onclick = () => { const p = tx.selectionStart ?? tx.value.length; tx.value = tx.value.slice(0, p) + b.dataset.ph + tx.value.slice(tx.selectionEnd ?? p); tx.focus(); cc(); });
    el.querySelector('[data-hist]').onclick = async () => {
      const [bal, hist] = await Promise.all([api('/api/sms/balance').catch(e => ({ error: e.message })), api('/api/sms/history?limit=50').catch(() => ({}))]);
      const h = Array.isArray(hist) ? hist : (hist.history || hist.items || []); const b = bal.data?.balance ?? bal.balance;
      sheet(`<h3>SMS balans va tarix</h3>${card(`<div style="font-size:13px;color:${C.muted}">Balans (Eskiz.uz)</div><div style="font-size:20px;font-weight:800">${bal.error ? '—' : b != null ? esc(fmt(b)) + ' SMS' : '—'}</div>`)}
        ${h.length ? h.map(m => row(tile('sms', C.muted, T.grey, 34), m.name || m.phone || 'SMS', `${String(m.message || '').slice(0, 60)} · ${dateLabel(m.sentAt || m.createdAt)}`, m.status === 'sent' ? pill('Yuborildi', C.ok, T.ok) : pill('Xato', C.bad, T.bad))).join('') : `<div style="font-size:13px;color:${C.muted}">Hali SMS yuborilmagan</div>`}`);
    };
    el.querySelector('[data-send]').onclick = async ev => {
      const b = ev.currentTarget; // await'dan keyin currentTarget null bo'ladi — oldindan olinadi
      const message = tx.value.trim(); if (!message) return toast('Xabar matnini kiriting', true); if (!smsSel.size) return toast('Kamida bitta qabul qiluvchi tanlang', true);
      const look = new Map(); ['lidlar', 'oquvchilar', 'qarzdorlar'].forEach(x => smsList(x).forEach(r => look.set(key(r), r)));
      const recipients = [...smsSel].map(k => look.get(k)).filter(Boolean).map(r => { const t = teacherRec(r.teacherId); const ctx = { '{ism}': r.name || '', '{ustoz}': t?.name || '', '{sinov_guruh}': String(t?.trialGroupLink || '').trim() };
        return { id: r.id, type: r.type, name: r.name, phone: r.phone, message: SMS_PH.reduce((o, [p]) => o.split(p).join(ctx[p] || ''), message), _mg: message.includes('{sinov_guruh}') && !ctx['{sinov_guruh}'] }; });
      const miss = recipients.filter(r => r._mg);
      if (miss.length && !await confirmSheet('Sinov guruhi topilmadi', `${miss.length} ta qabul qiluvchining sinov darsi guruhi aniqlanmadi (${miss.slice(0, 5).map(r => r.name).join(', ')}${miss.length > 5 ? ' va boshqalar' : ''}). Ularga havolasiz SMS ketadi. Davom etilsinmi?`, 'Davom etish')) return;
      recipients.forEach(r => delete r._mg);
      // Server bir so'rovda 500 tagacha qabul qiladi: «Hammasini tanlash (3878)» — avval takror raqamlar bo'laklar orasida ham
      // olib tashlanadi, keyin 500 talik bo'laklarga bo'linib, ketma-ket yuboriladi (har bo'lak serverda yana tekshiriladi)
      const LIM = 500; const seenPh = new Set(); let dupAll = 0;
      const uniq = recipients.filter(r => { let d = String(r.phone || '').replace(/\D/g, ''); if (d.length === 9) d = '998' + d; if (d && seenPh.has(d)) { dupAll++; return false; } if (d) seenPh.add(d); return true; });
      const parts = []; for (let i = 0; i < uniq.length; i += LIM) parts.push(uniq.slice(i, i + LIM));
      // Server preview: kimga ketadi, noto'g'ri/takror raqamlar, segmentlar (ommaviy rassilka huquqi serverda tekshiriladi — 403)
      const pv = { valid: 0, invalid: 0, dup: dupAll, segments: 0, sample: null, dryRun: false };
      for (const part of parts) { let x; try { x = await api('/api/sms/preview', { method: 'POST', body: { recipients: part, message, audience: a } }); } catch (e) { return toast(e.message, true); }
        pv.valid += x.valid; pv.invalid += x.invalid.length; pv.dup += x.duplicates.length; pv.segments += x.segments; pv.sample = pv.sample || x.sample[0]?.message; pv.dryRun = x.dryRun; }
      if (!await confirmSheet('SMS yuborish', `${pv.valid} ta raqamga yuboriladi (${pv.segments} segment)${parts.length > 1 ? `, ${parts.length} ta bo'lakda (har biri ${LIM} tagacha)` : ''}.${pv.invalid ? ` Noto'g'ri raqam: ${pv.invalid} ta.` : ''}${pv.dup ? ` Takror: ${pv.dup} ta (bir marta yuboriladi).` : ''} Namuna: «${esc(pv.sample || message)}». ${pv.dryRun ? '(Sinov rejimi — SMS ketmaydi)' : 'SMS pullik.'}`, 'Yuborish')) return;
      b.disabled = true; let sent = 0, failed = 0, done = 0;
      try {
        for (const part of parts) {
          if (parts.length > 1) b.lastChild.textContent = `Yuborilmoqda ${done + 1}/${parts.length}`;
          const r = await api('/api/sms/send', { method: 'POST', body: { recipients: part, message, audience: a }, timeout: Math.min(900000, 15000 + part.length * 1500) });
          sent += r.sent ?? 0; failed += r.failed ?? 0; done++;
        }
        toast(`${sent} ta yuborildi${failed ? `, ${failed} ta xato` : ''}`, !!failed); smsSel.clear(); tx.value = ''; cc(); upd(); el.querySelectorAll('[data-rc],[data-all]').forEach(c => c.checked = false);
      } catch (e) { toast(done ? `${e.message} — ${done}/${parts.length} bo'lak yuborildi (${sent} ta SMS), qolganlari yuborilmadi` : e.message, true); } finally { b.disabled = false; if (parts.length > 1) b.lastChild.textContent = 'Yuborish'; }
    };
  } };
});

// ── Analitika (CRM renderAnalitika* mantiqi bilan bir xil) ──────────────────
const PER = [['kunlik', 'Kunlik'], ['haftalik', 'Haftalik'], ['oylik', 'Oylik']];
const inPer = (ds, p) => { if (!ds) return false; const d = new Date(ds); if (isNaN(d)) return false; const now = new Date();
  if (p === 'kunlik') return d.toDateString() === now.toDateString();
  if (p === 'haftalik') { const day = now.getDay() || 7; const ws = new Date(now); ws.setDate(now.getDate() - day + 1); ws.setHours(0, 0, 0, 0); return d >= ws && d <= now; }
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth(); };
const anRev = l => Number(l.paymentClosedSurvey?.actualAmount || l.paymentClosedSurvey?.totalAmount || 0);
const anLeads = p => allLeads().filter(l => l.date && inPer(l.date, p));
const closedIn = p => allLeads().filter(l => l.status === 'tolov-yopildi' && inPer(l.paymentClosedSurvey?.closedDate || l.closedDate || l.createdAt, p));
const salesMgrs = () => (store.state.hrEmployees || []).filter(e => ['Sotuv menejeri', 'sotuv-menejeri', 'sotuv_menejeri'].includes(e.role));
const TARGET = { kunlik: 1375000, haftalik: 1375000 * 5, oylik: 33000000 }; // CRM DAILY/WEEKLY/MONTHLY_TARGET
const cfTx = () => store.state.cashFlow || [];
const REFUND = 'Pul qaytarish (Refund)';
const mkSpend = p => cfTx().filter(t => t.type === 'chiqim' && t.purpose === 'Marketing' && inPer(t.date, p)).reduce((s, t) => s + (Number(t.amount) || 0), 0);
const som = v => esc(fmt(v)) + " so'm";
const pct = (v, d = 1) => Number(v).toFixed(d) + '%';
const NA = "Ma'lumot yo'q";
function mmAgg(roleKey, def, p, empId) {
  const e = (store.state.manualMetrics || []).filter(m => m.roleKey === roleKey && m.metricKey === def.key && m.date && inPer(m.date, p) && (empId === undefined || m.employeeId === empId));
  if (!e.length) return null; const s = e.reduce((a, x) => a + (Number(x.value) || 0), 0); return def.agg === 'avg' ? +(s / e.length).toFixed(1) : s;
}
const box = (label, value, color) => statBox(label, value, color);
const mbox = (roleKey, def, p) => { const a = mmAgg(roleKey, def, p); const canAdd = ['admin', 'rop'].includes(store.cab);
  return `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px;position:relative"><div style="font-size:11px;font-weight:700;letter-spacing:.4px;text-transform:uppercase;color:${C.muted};padding-right:${canAdd ? 26 : 0}px">${esc(def.label)}</div><div style="font-size:${a === null ? 15 : 19}px;font-weight:800;margin-top:3px;color:${a === null ? C.muted : C.navy}">${a === null ? 'Kiritilmagan' : esc(a + ' ' + def.unit)}</div>${canAdd ? `<button type="button" aria-label="Qo'lda kiritish" data-mm-add='${esc(JSON.stringify({ r: roleKey, ...def }))}' style="position:absolute;top:8px;right:8px;width:24px;height:24px;border-radius:12px;border:0;background:${T.brand};color:${C.brand};font-weight:800">+</button>` : ''}</div>`; };
// Hisobotlar (kanvas J-Analytics): bitta ustunli ikonkali qatorlar
const RIC = [['summa|tushum|budjet|refund|prognoz|reja|plan|fakt', 'coin', C.warn, T.warn], ["qo'ng'iroq", 'phone', C.warn, T.warn], ['daqiqa|tezlig|vaqt', 'clock', C.warn, T.warn]];
const ricOf = l => RIC.find(([re]) => new RegExp(re, 'i').test(l)) || ['', 'flag', C.warn, T.warn];
const rbox = (label, value) => { const [, ic, c, t] = ricOf(label); return `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px;display:flex;align-items:center;gap:10px">${tile(ic, c, t, 34)}<div style="min-width:0"><div style="font-size:12px;color:${C.muted}">${esc(label)}</div><div style="font-size:15px;font-weight:800">${value}</div></div></div>`; };
const rmbox = (roleKey, def, p) => { const a = mmAgg(roleKey, def, p); const canAdd = ['admin', 'rop'].includes(store.cab); const [, ic, c, t] = ricOf(def.label);
  return `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px;display:flex;align-items:center;gap:10px">${tile(ic, c, t, 34)}<div style="flex:1;min-width:0"><div style="font-size:12px;color:${C.muted}">${esc(def.label)}</div><div style="font-size:15px;font-weight:800">${a === null ? '—' : esc(a + ' ' + def.unit)}</div></div>${canAdd ? `<button type="button" aria-label="Qo'lda kiritish" data-mm-add='${esc(JSON.stringify({ r: roleKey, ...def }))}' style="width:24px;height:24px;border-radius:12px;background:${T.brand};color:${C.brand};font-weight:800">+</button>` : ''}</div>`; };
const boxes = arr => `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${arr.join('')}</div>`;
const bars = (rows, emptyTxt, color = C.brand) => rows.length ? rows.map(r => `<div style="display:flex;align-items:center;gap:10px;font-size:13px"><span style="flex:0 0 38%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">${esc(r[0])}</span><div style="flex:1">${bar(r[1], r[3] || color, 8)}</div><b style="white-space:nowrap;font-size:12px">${esc(r[2])}</b></div>`).join('') : `<div style="font-size:13px;color:${C.muted}">${esc(emptyTxt)}</div>`;
function attStats(p) {
  const now = new Date(); const mv = monthKey(); const all = { ...(store.state.mainAttendance || {}), ...(store.state.assistantAttendance || {}) };
  let days; if (p === 'kunlik') days = [now.getDate()]; else if (p === 'haftalik') { const dow = now.getDay() || 7; days = []; for (let i = 0; i < dow; i++) { const d = now.getDate() - i; if (d >= 1) days.push(d); } } else days = Array.from({ length: now.getDate() }, (_, i) => i + 1);
  let pr = 0, tot = 0; Object.entries(all).forEach(([k, st]) => { if (!k.startsWith(mv + '_')) return; Object.values(st || {}).forEach(ds => days.forEach(d => { if (ds?.[d] !== undefined) { tot++; if (ds[d]) pr++; } })); });
  return { pr, tot, rate: tot ? pr / tot * 100 : 0 };
}
const studs = () => (store.state.students || []).filter(s => !s.isStaffDemo);
const retention = () => { const s = studs(); return s.length ? s.filter(x => !x.frozen).length / s.length * 100 : 0; };
const turnover = () => { const e = store.state.hrEmployees || []; return e.length ? e.filter(x => x.status === 'inactive').length / e.length * 100 : 0; };
const MM = (key, label, unit, agg) => ({ key, label, unit, agg });
function hbRole(role, p) {
  const L = anLeads(p), cl = L.filter(l => l.status === 'tolov-yopildi'), rev = cl.reduce((s, l) => s + anRev(l), 0), mg = salesMgrs(), target = TARGET[p] * (mg.length || 1);
  const o = [];
  if (role === 'sotuv-menejeri') {
    if (p === 'kunlik') { const sp = L.filter(l => l.firstContactAt && l.date).map(l => (l.firstContactAt - new Date(l.date).getTime()) / 36e5).filter(h => h >= 0);
      o.push(rbox('Kunlik yopilgan sotuv summasi', som(rev)), rmbox(role, MM('calls', "Bajarilgan qo'ng'iroqlar soni", 'ta', 'sum'), p), rmbox(role, MM('call-minutes', 'Gaplashilgan daqiqalar', 'daqiqa', 'sum'), p), rbox("Yangi lidlar bilan bog'lanish tezligi", sp.length ? (sp.reduce((a, b) => a + b, 0) / sp.length).toFixed(1) + ' soat' : "To'planmoqda")); }
    else if (p === 'haftalik') o.push(rbox('Shaxsiy rejaning bajarilishi', pct(target ? rev / target * 100 : 0, 0)), rbox('Voronka konversiyasi', pct(L.length ? cl.length / L.length * 100 : 0)));
    else o.push(rbox('Jami olib kelingan sof tushum', som(rev)), rbox('Oylik shaxsiy KPI yakuni', pct(target ? rev / target * 100 : 0, 0)));
  } else if (role === 'rop') {
    if (p === 'kunlik') { const per = mg.map(m => L.filter(l => l.managerId === m.id).length); const rc = {}; L.filter(l => l.status === 'muvaffaqiyatsiz-sotuv' && l.failedSaleReason?.label).forEach(l => rc[l.failedSaleReason.label] = (rc[l.failedSaleReason.label] || 0) + 1); const top = Object.entries(rc).sort((a, b) => b[1] - a[1])[0];
      o.push(rbox('Jami sotuv summasi (Fakt)', som(rev)), rbox('Kunlik reja (Plan)', som(target)), rbox('Lidlar taqsimlanishi (max/min)', per.length ? `${Math.max(...per)} / ${Math.min(...per)}` : '0 / 0'), rbox("Eng ko'p uchragan rad sababi", top ? esc(`${top[0]} (${top[1]})`) : "Yo'q")); }
    else if (p === 'haftalik') { const perf = mg.map(m => ({ n: m.name, r: L.filter(l => l.managerId === m.id && l.status === 'tolov-yopildi').reduce((s, l) => s + anRev(l), 0) })).sort((a, b) => b.r - a.r); const mx = perf[0]?.r || 0;
      const st = COLS('english').map(([id, lb]) => ({ lb, c: L.filter(l => l.status === id).length })); const cum = []; let run = 0; for (let i = st.length - 1; i >= 0; i--) { run += st[i].c; cum[i] = run; } let bn = null, worst = 101; for (let i = 1; i < st.length; i++) if (cum[i - 1] > 0) { const r = cum[i] / cum[i - 1] * 100; if (r < worst) { worst = r; bn = st[i].lb; } }
      return `${card(sect('Menejerlar Liderboard') + bars(perf.map((m, i) => [`${i + 1}. ${m.n}`, mx ? m.r / mx * 100 : 0, fmt(m.r)]), "Ma'lumot yo'q"), '', 'gap:8px')}${boxes([rbox('Voronkadagi tiqilib qolgan bosqich', bn ? esc(`${bn} (${worst.toFixed(0)}%)`) : NA)])}`; }
    else { const ref = cfTx().filter(t => t.type === 'chiqim' && t.purpose === REFUND && inPer(t.date, p)).reduce((s, t) => s + (Number(t.amount) || 0), 0); const now = new Date(); const dim = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
      o.push(rbox('Oylik reja yakuni', pct(target ? rev / target * 100 : 0, 0)), rbox('Refund summasi', som(ref)), rbox('Kelgusi oy uchun prognoz', som(Math.round(rev / Math.max(1, now.getDate()) * dim)))); }
  } else if (role === 'marketolog') {
    const sp = mkSpend(p);
    if (p === 'kunlik') o.push(rbox('Sarflangan reklama budjeti', som(sp)), rbox('Jami lidlar soni', L.length), rbox('Bitta lidning tannarxi (CPL)', L.length ? som(Math.round(sp / L.length)) : NA));
    else if (p === 'haftalik') { const tl = L.filter(l => (l.source || 'Organik') === 'Target').length; o.push(rbox('Jami lidlar (davr fakti)', L.length), rbox('"Maqsadli" arizalar foizi', pct(L.length ? tl / L.length * 100 : 0))); }
    else { const nc = closedIn(p); const tr = nc.filter(l => (l.source || 'Organik') === 'Target').reduce((s, l) => s + anRev(l), 0); const romi = sp > 0 ? (tr - sp) / sp * 100 : null;
      o.push(rbox('CAC', nc.length ? som(Math.round(sp / nc.length)) : NA), rbox('ROMI', romi !== null ? (romi >= 0 ? '+' : '') + romi.toFixed(0) + '%' : NA)); }
  } else if (role === 'oqituvchi') {
    if (p === 'kunlik') { const s = attStats(p); o.push(rbox("O'tilgan (belgilangan) darslar soni", s.tot), rbox('Davomat (Attendance Rate)', pct(s.rate)), rmbox(role, MM('student-rating', "O'quvchilar bergan kunlik reyting", 'ball (1-5)', 'avg'), p)); }
    else if (p === 'haftalik') o.push(rbox('Umumiy faollik koeffitsiyenti', pct(attStats(p).rate)), rmbox(role, MM('syllabus-progress', "Syllabus bo'yicha ketish", '%', 'avg'), p), rmbox(role, MM('quiz-score', 'Oraliq nazorat (Quiz) natijasi', '%', 'avg'), p));
    else o.push(rbox("O'quvchilarni saqlab qolish (Retention)", pct(retention())), rbox("Maosh uchun o'tilgan darslar soni", attStats('oylik').tot));
  } else if (role === 'yordamchi') {
    const d = p === 'kunlik' ? [MM('hw-checked', 'Tekshirilgan uy vazifalari soni', 'ta', 'sum'), MM('hw-sla', 'Tekshirish tezligi (SLA)', 'soat', 'avg'), MM('chat-activity', 'Chatlardagi faollik', 'xabar', 'sum')]
      : p === 'haftalik' ? [MM('risky-students', '"Xavfli guruh" o\'quvchilari soni', 'ta', 'sum'), MM('hw-completion', 'Haftalik vazifa topshirish foizi', '%', 'avg')] : [MM('hw-completion-month', "Oylik o'rtacha topshirish koeffitsiyenti", '%', 'avg'), MM('csat', 'Kurator CSAT', 'ball (1-5)', 'avg')];
    d.forEach(x => o.push(rmbox(role, x, p)));
  } else if (role === 'akademik-rahbar') {
    if (p === 'kunlik') { const s = attStats(p); o.push(rbox('Umumiy davomat', pct(s.rate)), rbox('Qolib ketgan darslar', Math.max(0, s.tot - s.pr)), rmbox(role, MM('late-hw', 'Kechikayotgan uy vazifalari', 'ta', 'sum'), p)); }
    else if (p === 'haftalik') o.push(rbox('Umumiy faollik koeffitsiyenti', pct(attStats(p).rate)), rmbox(role, MM('problem-cases', 'Akademik muammoli keyslar', 'ta', 'sum'), p));
    else o.push(rbox('Churn Rate', pct(100 - retention())), rmbox(role, MM('level-up', 'Level Up qilgan talabalar', 'ta', 'sum'), p), rbox('Akademik tarkib KPI (davomat asosida)', pct(attStats('oylik').rate)));
  } else if (role === 'bosh-nazoratchi') {
    const d = p === 'kunlik' ? [MM('audio-reviewed', "Eshitilgan audio-qo'ng'iroqlar", 'ta', 'sum'), MM('feedback-quality', 'Kuratorlar fikrlarining sifati', 'ball (1-5)', 'avg'), MM('system-errors', 'Tizim xatolari', 'ta', 'sum')]
      : p === 'haftalik' ? [MM('violations', 'Qoidabuzarliklar', 'ta', 'sum'), MM('quality-score', 'Sifat Indeksi (Quality Score)', '%', 'avg')] : [MM('service-quality', "Xizmat ko'rsatish sifati", '%', 'avg'), MM('penalty-bonus', "Jarima/rag'batlantirish soni", 'ta', 'sum')];
    d.forEach(x => o.push(rmbox(role, x, p)));
  } else if (role === 'hr-menejer') {
    if (p === 'kunlik') o.push(rmbox(role, MM('resumes', "Ko'rib chiqilgan rezyumelar", 'ta', 'sum'), p), rmbox(role, MM('interviews', 'Suhbatlar soni', 'ta', 'sum'), p));
    else if (p === 'haftalik') o.push(rmbox(role, MM('open-vacancies', 'Ochiq vakansiyalar', 'ta', 'avg'), p), rmbox(role, MM('onboarding', 'Yangi xodimlar adaptatsiyasi', '%', 'avg'), p));
    else { const by = {}; (store.state.hrEmployees || []).filter(e => e.status !== 'inactive').forEach(e => { const k = roleL(e.role) || e.role || 'Boshqa'; by[k] = (by[k] || 0) + 1; });
      return `${boxes([rbox("Xodimlar qo'nimdorligi (Turnover)", pct(turnover())), rmbox(role, MM('recruiting-plan', 'Kelgusi oy rekruting rejasi', 'ta', 'sum'), p)])}${card(sect('Shtat jadvali') + (Object.keys(by).length ? Object.entries(by).map(([k, v]) => kv(k, v + ' ta')).join('') : `<div style="font-size:13px;color:${C.muted}">Xodimlar topilmadi</div>`), '', 'gap:8px')}`; }
  }
  return `<div style="display:grid;gap:10px">${o.join('')}</div>`;
}
const HB_ROLES = [['sotuv-menejeri', 'Sotuv menejerlari'], ['rop', 'ROP'], ['marketolog', 'Marketolog'], ['oqituvchi', 'Ustozlar'], ['yordamchi', 'Kuratorlar'], ['akademik-rahbar', 'Akademik rahbar'], ['bosh-nazoratchi', 'Bosh nazoratchi'], ['hr-menejer', 'HR menejer']];
route('/analytics', async ({ q }) => {
  const tab = q.t || 'rep', p = PER.some(x => x[0] === q.p) ? q.p : (tab === 'rep' ? 'kunlik' : 'oylik'), role = q.r || 'sotuv-menejeri';
  let body = '', title = 'Hisobotlar', sub = "Har bir xodim va rahbar uchun davr kesimidagi hisobot";
  if (tab === 'rep') body = `${chips(HB_ROLES, role, 'hr')}${seg(PER, p, 'p')}${hbRole(role, p)}`;
  else if (tab === 'sales') {
    title = 'Sotuv va Marketing'; sub = 'Lidlar, konversiya, menejerlar';
    const L = anLeads(p), cl = L.filter(l => l.status === 'tolov-yopildi'), rev = cl.reduce((s, l) => s + anRev(l), 0);
    const sp = L.filter(l => l.firstContactAt && l.date).map(l => (l.firstContactAt - new Date(l.date).getTime()) / 36e5).filter(h => h >= 0);
    const src = ['Organik', 'Target', 'Promo'].map(s => { const a = L.filter(l => (l.source || 'Organik') === s), c = a.filter(l => l.status === 'tolov-yopildi').length; return { s, t: a.length, c, r: a.length ? c / a.length * 100 : 0 }; });
    const rc = {}; L.filter(l => l.status === 'muvaffaqiyatsiz-sotuv' && l.failedSaleReason?.label).forEach(l => rc[l.failedSaleReason.label] = (rc[l.failedSaleReason.label] || 0) + 1); const rr = Object.entries(rc).sort((a, b) => b[1] - a[1]);
    const mp = salesMgrs().map(m => { const a = L.filter(l => l.managerId === m.id), c = a.filter(l => l.status === 'tolov-yopildi'); return { n: m.name, t: a.length, c: c.length, r: a.length ? c.length / a.length * 100 : 0, rev: c.reduce((s, l) => s + anRev(l), 0) }; }).filter(m => m.t > 0).sort((a, b) => b.rev - a.rev);
    const th = `display:grid;grid-template-columns:1.6fr .6fr .6fr .8fr;gap:6px;font-size:12.5px;padding:8px 2px`;
    body = `${seg(PER, p, 'p')}${boxes([box('Jami lidlar', L.length), box('Konversiya', pct(L.length ? cl.length / L.length * 100 : 0)), box('Yopilgan savdo', som(rev)), box('Aloqaga chiqish', sp.length ? (sp.reduce((a, b) => a + b, 0) / sp.length).toFixed(1) + ' soat' : "To'planmoqda")])}
      ${card(sect("Kanal bo'yicha konversiya") + (src.some(s => s.t) ? bars(src.map(s => [s.s, s.r, `${s.r.toFixed(1)}% (${s.c}/${s.t})`]), '') : `<div style="font-size:13px;color:${C.muted}">Bu davrda lid yo'q</div>`), '', 'gap:8px')}
      ${card(sect('Bekor sabablari') + bars(rr.map(([k, v]) => [k, v / rr[0][1] * 100, v + ' ta', C.bad]), "Bu davrda bekor qilingan lid yo'q"), '', 'gap:8px')}
      ${card(sect('Menejerlar samaradorligi') + `<div style="${th};font-weight:700;color:${C.muted};text-transform:uppercase;font-size:11px"><span>Menejer</span><span>Lid</span><span>Yop.</span><span>Close</span></div>` + (mp.length ? mp.map(m => `<div style="${th};border-top:1px solid rgba(22,35,59,.07)"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.n)}</b><span>${m.t}</span><span>${m.c}</span><span>${m.r.toFixed(1)}%</span></div>`).join('') : `<div style="${th};border-top:1px solid rgba(22,35,59,.07);color:${C.muted}"><span>—</span><span>—</span><span>—</span><span>—</span></div>`), '', 'gap:2px')}`;
  } else if (tab === 'acad') {
    title = 'Akademik analitika'; sub = 'Student Success'; const R = 'akademik-analitika';
    const now = new Date(), mv = monthKey(), all = { ...(store.state.mainAttendance || {}), ...(store.state.assistantAttendance || {}) }, byId = Object.fromEntries((store.state.students || []).map(s => [s.id, s])), per = {};
    Object.entries(all).forEach(([k, m]) => { if (!k.startsWith(mv + '_')) return; Object.entries(m || {}).forEach(([sid, ds]) => { const rec = Object.entries(ds || {}).map(([d, v]) => [Number(d), v]).sort((a, b) => b[0] - a[0]).slice(0, 3); per[sid] ||= { p: 0, t: 0 }; rec.forEach(([, v]) => { per[sid].t++; if (v) per[sid].p++; }); }); });
    const risk = Object.entries(per).filter(([, s]) => s.t >= 3 && s.p / s.t * 100 < 50).map(([id, s]) => ({ n: byId[id]?.name || "Noma'lum o'quvchi", r: s.p / s.t * 100 })).sort((a, b) => a.r - b.r);
    const wk = [['1-2 hafta', 0], ['3-4 hafta', 0], ['5-8 hafta', 0], ['9+ hafta', 0]];
    (store.state.students || []).filter(s => s.frozen && s.startDate).forEach(s => { const st = new Date(s.startDate); if (isNaN(st)) return; const w = Math.max(1, Math.ceil(((s.frozenAt ? new Date(s.frozenAt) : now) - st) / 6048e5)); wk[w <= 2 ? 0 : w <= 4 ? 1 : w <= 8 ? 2 : 3][1]++; });
    const mx = Math.max(1, ...wk.map(w => w[1]));
    body = `${seg(PER, p, 'p')}${boxes([mbox(R, MM('homework-completion', 'Vazifa topshirish', '%', 'avg'), p), box('Jonli dars davomati', pct(attStats(p).rate)), mbox(R, MM('video-retention', 'Video retention', '%', 'avg'), p), box('Churn rate', pct(100 - retention())), mbox(R, MM('level-up', 'Level up foizi', '%', 'avg'), p)])}
      ${card(sect('Surunkali dars qoldirayotganlar') + bars(risk.map(s => [s.n, Math.max(4, s.r), s.r.toFixed(0) + '%', C.bad]), "Hozircha xavf ostidagi o'quvchi yo'q"), '', 'gap:8px')}
      ${card(sect('Churn — qaysi haftada tashlab ketishmoqda') + (wk.some(w => w[1]) ? bars(wk.map(([l, c]) => [l, c / mx * 100, c + ' ta']), '') : `<div style="font-size:13px;color:${C.muted}">Muzlatilgan o'quvchi yo'q</div>`), '', 'gap:8px')}`;
  } else if (tab === 'staff') {
    title = 'Xodimlar analitikasi'; sub = "KPI, ish sifati, qo'nimlilik";
    const E = store.state.hrEmployees || [], dep = {}; E.forEach(e => { const d = e.department || 'Boshqa'; dep[d] ||= { t: 0, i: 0 }; dep[d].t++; if (e.status === 'inactive') dep[d].i++; });
    const dr = Object.entries(dep).map(([d, s]) => ({ d, ...s, r: s.t ? s.i / s.t * 100 : 0 })).sort((a, b) => b.r - a.r); const tt = dr.reduce((a, d) => a + d.t, 0), ti = dr.reduce((a, d) => a + d.i, 0);
    const act = E.filter(e => e.status !== 'inactive' && (e.joinDate || e.startDate)).map(e => new Date(e.joinDate || e.startDate)).filter(d => !isNaN(d)).map(d => (Date.now() - d) / 864e5).filter(v => v >= 0);
    const S = store.state.students || []; const tr = E.filter(e => ['oqituvchi', 'ingliz-oqituvchi', 'rus-oqituvchi'].includes(e.role)).map(t => { const as = S.filter(s => s.teacherId === t.id || (s.subject === 'pmt' && String(s.mathTeacherId || '') === String(t.id))); const a = as.filter(s => !s.frozen).length; return { n: t.name, t: as.length, a, r: as.length ? a / as.length * 100 : 0 }; }).filter(t => t.t).sort((a, b) => b.r - a.r); const mr = Math.max(0, ...tr.map(t => t.r));
    body = `${seg(PER, p, 'p')}${boxes([box('Turnover', pct(tt ? ti / tt * 100 : 0)), box("O'rtacha ish staji", act.length ? (act.reduce((a, b) => a + b, 0) / act.length / 30).toFixed(1) + ' oy' : NA)])}
      ${card(sect("Turnover — bo'limlar") + bars(dr.map(d => [d.d, Math.max(2, d.r), `${d.r.toFixed(0)}% (${d.i}/${d.t})`, C.bad]), 'Xodim topilmadi'), '', 'gap:8px')}
      ${card(sect('Teacher Retention Rate') + bars(tr.map(t => [t.n, mr ? t.r / mr * 100 : 0, `${t.r.toFixed(0)}% (${t.a}/${t.t})`]), "Biriktirilgan o'quvchisi bor ustoz topilmadi"), '', 'gap:8px')}`;
  } else if (tab === 'fin') {
    title = "Moliyaviy ko'rsatkichlar"; sub = "Eski to'lov va Cash Flow yozuvlari asosida";
    const by = {}; (store.state.payments || []).forEach(x => { if (x.studentId) (by[x.studentId] ||= []).push(x); });
    const tots = Object.values(by).map(l => l.reduce((s, x) => s + (Number(x.paid) || 0), 0)).filter(v => v > 0); const ltv = tots.length ? Math.round(tots.reduce((a, b) => a + b, 0) / tots.length) : 0;
    let first = 0, rep = 0; Object.values(by).forEach(l => l.slice().sort((a, b) => new Date(a.date) - new Date(b.date)).forEach((x, i) => { if (i) rep += Number(x.paid) || 0; else first += Number(x.paid) || 0; }));
    const sp = mkSpend(p), nc = closedIn(p), cac = nc.length ? Math.round(sp / nc.length) : null, trv = nc.filter(l => (l.source || 'Organik') === 'Target').reduce((s, l) => s + anRev(l), 0), romi = sp > 0 ? (trv - sp) / sp * 100 : null;
    const sc = cfTx().filter(t => t.type === 'kirim' && ['sotuv', 'ichki-sotuv'].includes(t.category) && inPer(t.date, p)).length, rf = cfTx().filter(t => t.type === 'chiqim' && t.purpose === REFUND && inPer(t.date, p)), ra = rf.reduce((s, t) => s + (Number(t.amount) || 0), 0), rr = sc ? rf.length / sc * 100 : null, up = first + rep;
    body = `${seg(PER, p, 'p')}${boxes([box('LTV (eski)', som(ltv)), box('CAC', cac !== null ? som(cac) : NA), box('ROMI', romi !== null ? (romi >= 0 ? '+' : '') + romi.toFixed(0) + '%' : NA, romi !== null && romi < 0 ? C.bad : ''), box('Qaytarim nisbati', rr !== null ? pct(rr) : NA)])}
      ${card(sect('Birinchi vs takroriy xarid') + bars([['Birinchi xarid', up ? first / up * 100 : 0, fmt(first) + " so'm"], ['Takroriy (Up-sell)', up ? rep / up * 100 : 0, fmt(rep) + " so'm", C.ok]], ''), '', 'gap:8px')}
      ${card(sect('Pul qaytarish (Refund)') + kv('Operatsiyalar', rf.length + ' ta') + kv('Summa', fmt(ra) + " so'm", ra ? C.bad : '') + kv('Sotuv yozuvlariga nisbatan', rr !== null ? pct(rr) : NA), '', 'gap:8px')}
      <div style="font-size:12px;color:${C.muted};line-height:1.45;padding:0 4px">Bu ko'rsatkichlar eski to'lov va Cash Flow yozuvlari hamda sotuv qaydlaridan olingan; yangi guruh kassasi kirmaydi.</div>`;
  }
  if (tab === 'rep') { title = 'Analitika'; sub = 'Hisobotlar'; }
  const html = `${tab === 'rep' ? `<style>.scr{gap:12px}</style>${wirehead(title, sub, iconbtn('bell', 'Bildirishnomalar', '#/notif'))}` : tophead(title, sub, ['admin', 'rop'].includes(store.cab) ? iconbtn('plus', "Ko'rsatkich kiritish", '', false, 'data-mm') : '')}${chips([['rep', 'Hisobotlar'], ['sales', 'Sotuv va Marketing'], ['acad', 'Akademik'], ['staff', 'Xodimlar analitikasi'], ['fin', "Moliyaviy ko'rsatkichlar"]], tab, 't')}${body}`;
  const nav = o => go('/analytics?' + new URLSearchParams({ t: tab, p, r: role, ...o }), true);
  return { html, mount(el) {
    el.querySelector('[data-mm]') && (el.querySelector('[data-mm]').onclick = async () => (await import('./extraflow.js')).manualMetric());
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/analytics?t=' + b.dataset.t, true));
    el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => nav({ p: b.dataset.p }));
    el.querySelectorAll('[data-hr]').forEach(b => b.onclick = () => nav({ r: b.dataset.hr }));
    el.querySelectorAll('[data-mm-add]').forEach(b => b.onclick = () => { const d = JSON.parse(b.dataset.mmAdd);
      sheet(`<h3>${esc(d.label)} — kiritish</h3>${field('Sana', `id="dt" type="date" value="${iso()}"`)}${field(`${d.label} (${d.unit})`, 'id="vl" type="number" step="any"')}${field('Izoh (ixtiyoriy)', 'id="nt"')}<div style="display:flex;gap:8px">${btn('Bekor qilish', '', 's', 'data-x style="flex:1"')}${btn('Saqlash', 'check', 'p', 'data-ok style="flex:1"')}</div>`, { onMount: (s, close) => {
        s.querySelector('[data-x]').onclick = close;
        s.querySelector('[data-ok]').onclick = async ev => { const raw = s.querySelector('#vl').value; if (raw === '') return toast('Qiymatni kiriting', true); const bt = ev.currentTarget; bt.disabled = true;
          const item = { id: 'mm_' + Date.now(), roleKey: d.r, metricKey: d.key, employeeId: null, date: s.querySelector('#dt').value || iso(), value: Number(raw), note: s.querySelector('#nt').value.trim(), createdAt: Date.now() };
          const next = [...(store.state.manualMetrics || []), item];
          try { const r = await api('/api/state', { method: 'PATCH', body: { manualMetrics: next } }); store.state.manualMetrics = r?.state?.manualMetrics || next; close(); toast('Saqlandi'); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); bt.disabled = false; } };
      } }); });
  } };
});

// ── Mobil ilova (Student App) boshqaruvi ───────────────────────────────────


// ── Sozlamalar hubi (CRM: Sozlamalar → Arxiv / Bildirishnomalar / Telegram bot) ──
const SET_TABS = [['archive', 'Arxiv'], ['notif', 'Bildirishnomalar'], ['bot', 'Telegram bot']];
const setChips = a => `<div class="seg" role="tablist">${SET_TABS.map(([v, l]) => `<button type="button" role="tab" class="${v === a ? 'on' : ''}" data-st="${v}">${esc(l)}</button>`).join('')}</div>`;
const setNav = el => el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => go({ archive: '/archive', notif: '/profile/notifs', bot: '/settings/bot' }[b.dataset.st]));
const BOT_AUD = { reception: 'qabulxona', student: "o'quvchi", staff: 'hamma xodim', admin: 'rahbariyat', rop: 'ROP', hr: 'HR', marketing: 'marketolog', sales: 'sotuv', teacher: 'ustoz', assistant: 'yordamchi' };
async function settingsBot() {
  const [st, rep, rc] = await Promise.all([api('/api/bot/status').catch(e => ({ error: e.message })), api('/api/bot/connection-report').catch(() => null), api('/api/bot/required-chats').catch(() => null)]);
  if (st.error) return { html: `${tophead('Telegram bot', 'Sozlamalar')}${setChips('bot')}${empty(st.error, 'lock')}`, mount: setNav };
  const s = st.settings || {}; const ok = st.configured && st.webhook?.url;
  const admins = Number(st.counts?.byRole?.admin || 0);
  const stateTxt = !st.configured ? 'Token sozlanmagan' : st.webhook?.url ? `Webhook ulangan · ${admins} admin ulangan` : "Webhook o'rnatilmagan";
  const chs = rc?.chats || []; const chk = chs.filter(c => c.chatId).length;
  const tg = (key, ic, title, on, txt = '') => `<label style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07);cursor:pointer">${tile(ic, C.navy, 'rgba(22,35,59,.06)', 34)}<span style="flex:1;font-size:15px;font-weight:600">${esc(title)}</span>${txt ? `<b style="color:${C.ok};font-size:13px">${esc(txt)}</b><input type="checkbox" data-bs="${key}" ${on ? 'checked' : ''} hidden>` : `<input type="checkbox" class="tgl" data-bs="${key}" ${on ? 'checked' : ''}>`}</label>`;
  const head2 = `<div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted}">Telegram bot</div><div style="font-size:19px;font-weight:700">Sozlamalar</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>`;
  const html = `${head2}${setChips('bot')}
    ${card(`<div style="display:flex;align-items:center;gap:12px">${tile('send', '#0088CC', 'rgba(0,136,204,0.12)', 44)}<div style="flex:1;min-width:0"><div style="font-size:16px;font-weight:800">@${esc(st.bot?.username || 'mavriy_bot')}</div><div style="font-size:12.5px;color:${C.muted}">${esc(stateTxt)}</div></div>${pill(ok ? 'Ishlayapti' : st.configured ? 'Webhook yo\'q' : "O'chiq", ok ? C.ok : C.warn, ok ? T.ok : T.warn)}</div>`)}
    ${card(row(tile('lock', C.bad, T.bad, 36), 'Botga majburiy ulanish', rep ? `${rep.linked} / ${rep.total} xodim to'liq ulangan · qulf ${rep.enabled ? 'yoqilgan' : "o'chiq"}` : '—', chev(), '#/settings/bot/links')
      + row(tile('users', C.brand, T.brand, 36), 'Majburiy kanal va guruhlar', rc ? `${chs.length} ta · ${chk === chs.length ? 'hammasi tekshirilmoqda' : `${chk} tasi tekshirilmoqda`}` : '—', chev(), '#/settings/chats'), 'tight')}
    <section class="g j2s2" style="border-radius:24px;padding:4px 14px">${tg('enabled', 'bell', 'Avtomatik xabarlar', s.enabled) + tg('penalties.lateEnabled', 'clock', 'Kechikish jarimasi · doim avto', s.penalties?.lateEnabled, s.penalties?.lateEnabled ? 'Doim avto' : 'Yoqilmagan — rahbar yoqadi')
      + tg('notify.dailyReport', 'chart', `Kunlik hisobot (${s.dailyReportAt || '—'})`, s.notify?.dailyReport) + tg('notify.groupMotivation', 'users', `Guruh motivatsiyasi (${s.groupMotivationAt || '—'})`, s.notify?.groupMotivation)}</section><style>.j2s2>:last-child{border-bottom:none!important}</style>`;
  return { html, mount(el) { setNav(el);
    el.querySelectorAll('[data-bs]').forEach(inp => inp.onchange = async () => {
      const next = JSON.parse(JSON.stringify(s)); const path = inp.dataset.bs.split('.'); let t = next;
      for (let i = 0; i < path.length - 1; i++) { if (!t[path[i]] || typeof t[path[i]] !== 'object') t[path[i]] = {}; t = t[path[i]]; }
      t[path[path.length - 1]] = inp.checked; inp.disabled = true;
      try { const r = await api('/api/bot/settings', { method: 'PUT', body: { settings: next } }); Object.assign(s, r.settings || next); toast('Bot sozlamalari saqlandi'); } catch (e) { inp.checked = !inp.checked; toast(e.message, true); } finally { inp.disabled = false; }
    }); } };
}
route('/settings', settingsBot);
route('/settings/bot', settingsBot);
route('/settings/bot/links', async ({ q }) => {
  const r = await api('/api/bot/connection-report');
  const people = r.people || [];
  const f = q.f || 'none';
  const ok = people.filter(p => p.status === 'linked').length;
  const list = people.filter(p => f === 'all' ? true : f === 'none' ? p.status !== 'linked' : p.status === f);
  const ST = { linked: ['ulangan', C.ok, T.ok], none: ['ulanmagan', C.bad, T.bad], blocked: ['bloklagan', C.bad, T.bad], inactive: ['nofaol', C.warn, T.warn], chats: ["chatga a'zo emas", C.warn, T.warn] };
  const kc = (l, v, c) => `<div class="g" style="border-radius:18px;padding:12px"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${l}</div><div class="h" style="font-size:20px;font-weight:700;color:${c}">${v}</div></div>`;
  const tg = (t, c, bg) => `<span style="font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:9px;background:${bg};color:${c};white-space:nowrap">${esc(t)}</span>`;
  const pillS = on => `flex:1;height:34px;border-radius:12px;font-size:13px;font-weight:600;${on ? 'background:#fff;color:#16233B;box-shadow:0 2px 8px rgba(22,35,59,.10)' : 'background:transparent;color:#4B5870'}`;
  const html = `<style>.scr{gap:12px} .j2b>:last-child{border-bottom:none!important}</style><div style="display:flex;align-items:center;gap:12px"><button type="button" class="ib g" data-back aria-label="Orqaga">${svg('back', 20)}</button><div style="flex:1;min-width:0"><div style="font-size:13px;color:${C.muted}">Sozlamalar</div><div style="font-size:19px;font-weight:700">Botga ulanish</div></div>${iconbtn('bell', 'Bildirishnomalar', '#/notif')}</div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${kc('Ulangan', `${ok} / ${people.length}`, C.ok)}${kc('Ulanmagan', people.length - ok, C.bad)}</div>
    <div class="g" style="border-radius:20px;padding:14px;font-size:13.5px;line-height:1.5">Ulanmagan xodim CRM yoki ilovaga kirganda qulf oynasi chiqadi: havola yoki QR Telegram'da Start ochiladi. Telefon raqam kerak emas.</div>
    <div style="display:flex;gap:2px;padding:3px;border-radius:15px;background:rgba(22,35,59,.07)"><button type="button" data-f="none" style="${pillS(f !== 'all')}">Ulanmaganlar (${people.length - ok})</button><button type="button" data-f="all" style="${pillS(f === 'all')}">Hammasi (${people.length})</button></div>
    ${list.length ? `<section class="g j2b" style="border-radius:24px;padding:4px 14px">${list.map(p => { const s = ST[p.status] || ST.none; return `<div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.07)"><div style="flex:1;min-width:0"><div style="font-size:15px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.name)}</div><div style="font-size:12.5px;color:${C.muted};white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([roleL(p.role) || p.role, p.status === 'blocked' ? 'botni bloklagan' : ''].filter(Boolean).join(' · '))}</div></div>${tg(s[0], s[1], s[2])}</div>`; }).join('')}</section>` : empty('Hamma ulangan 🎉', 'trophy')}
    <div style="font-size:12px;color:${C.muted};text-align:center">Faqat admin · rollar: rahbar, boshqaruvchi, ROP, sotuv, ustoz, yordamchi, qabulxona, tozalovchi</div>`;
  return { html, mount(el) { el.querySelectorAll('[data-f]').forEach(b => b.onclick = () => go('/settings/bot/links?f=' + b.dataset.f, true)); } };
});
route('/settings/chats', async () => {
  const r = await api('/api/bot/required-chats').catch(e => ({ error: e.message }));
  const chats = r.chats || [];
  return { nobar: true, html: `${backhead('Majburiy chatlar')}
    ${card(`<div style="font-size:13.5px;line-height:1.5">Botga ulangan odam o'ziga tegishli kanal/guruhlarga a'zo bo'lmaguncha CRM va ilova ochilmaydi. A'zolikni tekshirish uchun @mavriy_bot har birida <b>admin</b> bo'lishi kerak.</div>`)}
    ${r.error ? empty(r.error) : chats.length ? card(chats.map(c => row(tile('send', '#0088CC', 'rgba(0,136,204,0.12)', 36), c.title, [].concat(c.audience || []).map(a => BOT_AUD[a] || a).join(', '), c.chatId ? pill('tekshiriladi', C.ok, T.ok) : pill('bot admin emas', C.muted, T.grey))).join(''), 'tight') : empty("Majburiy chat yo'q")}` };
});

// ── Yo'riqnomalar ───────────────────────────────────────────────────────────
// CRM'da yo'riqnoma faqat brauzerda (mv_guides) saqlanadi — server /api/state 'guides' kalitini qabul qilmaydi,
// shuning uchun ilovada "qo'shish" tugmasi yo'q (saqlanmay qolardi).
const GUIDE_AUD = { sales_manager: 'Sotuv menejerlari', teacher_main: 'Asosiy ustozlar', teacher_assistant: "Yordamchi o'qituvchi", rop: 'ROP', hr: 'HR', marketolog: 'Marketolog', head_of_teachers: 'Head of Teachers' };
route('/guides', async () => {
  const g = store.state.guides || [];
  const hr = ['admin', 'hr'].includes(store.cab);
  const pr = await api('/api/v2/penalty-rules').catch(() => ({ rules: [] }));
  const short = r => String(r.title || '').replace(/\s+—\s+/, ' · ').replace(/oyda 2-chi va keyingilar/, 'keyingilari');
  const rsub = r => [r.kind === 'late' ? (/keyin|har/.test(r.when || '') && !/\+5/.test(r.when || '') ? 'har biri' : 'ish boshidan +5 daq') : (r.when || ''), (r.rolesLabel || '').replace('Hamma xodimlar', 'hamma rol'), r.mode === 'auto' ? 'avto' : "qo'lda"].filter(Boolean).join(' · ');
  const rules = (pr.rules || []).map(r => wrow(esc(short(r)), esc(rsub(r)), r.amount ? fmt(r.amount) : '—')).join('') + wrow('Boshqa sabab', "qo'lda · sabab + dalil", '—');
  const byRole = {}; g.forEach((x, i) => { const rs = (x.targetRoles || []).length ? x.targetRoles : ['all']; rs.forEach(r => (byRole[r] ||= []).push(i)); });
  const roles = Object.entries(byRole).map(([r, ix]) => wrow(esc(r === 'all' ? 'Hamma lavozimlar' : GUIDE_AUD[r] || r), '', `${ix.length} ta <span style="color:#9AA6BD">›</span>`, `data-gr="${ix[0]}" role="button" tabindex="0"`)).join('') || wrow('—', '', '0 ta');
  return { html: `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead("Yo'riqnomalar", "Lavozimlar bo'yicha qoidalar va jarimalar", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    ${wsec('Jarima qoidalari', rules)}${wsec("Lavozim yo'riqnomalari", roles)}
    ${hr ? `<button type="button" data-add style="display:block;text-align:center;padding:12px;border-radius:14px;background:${C.brand};color:#fff;font-weight:700;font-size:13.5px">Yo'riqnoma qo'shish</button>` : ''}</div>`,
    mount(el) { el.querySelectorAll('[data-gr]').forEach(b => b.onclick = () => go('/guides/' + b.dataset.gr));
      const a = el.querySelector('[data-add]'); if (a) a.onclick = () => toast("Yo'riqnoma CRM → HR bo'limi → Yo'riqnomalar orqali qo'shiladi"); } };
});
route('/guides/:i', async ({ i }) => {
  const x = (store.state.guides || [])[Number(i)]; if (!x) return '/guides';
  const txt = String(x.content || x.text || x.body || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h\d)>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  return { nobar: true, html: `${backhead(x.title || "Yo'riqnoma")}${card(`${x.subtitle ? `<div style="font-size:13px;color:${C.muted}">${esc(x.subtitle)}</div>` : ''}<div style="font-size:15px;line-height:1.6;white-space:pre-wrap">${esc(txt.trim())}</div>${x.url || x.link ? `<a class="btn s" href="${esc(x.url || x.link)}" target="_blank" rel="noopener">Faylni ochish</a>` : ''}`)}` };
});

// ── Arxiv (CRM renderSettingsArchivePanel) ──────────────────────────────────
const ARCH_LANG = { english: 'Ingliz tili', russian: 'Rus tili', pmt: 'PMT', german: 'Nemis tili', korean: 'Koreys tili', math: 'Matematika', native: 'Ona tili', homework: 'Homework', programming: 'Dasturlash' };
route('/archive', async () => {
  let recs = store.state.archive || [];
  const full = ['admin', 'rop'].includes(store.cab);
  if (full) { try { const sv = await api('/api/leads/deleted'); const known = new Set(recs.filter(r => r.type === 'lead').map(r => String(r.item?.id || '')));
    recs = [...(sv.leads || []).filter(l => l?.id && !known.has(String(l.id))).map(l => ({ id: `server-lead-${l.id}`, type: 'lead', item: l, meta: { lang: l.language }, deletedAt: l.deletedAt || '', deletedBy: l.deletedBy || 'Server' })), ...recs]; } catch { /* server arxivi olinmadi */ } }
  const det = r => { const it = r.item || {}; if (r.type === 'lead') return [stLabel(it.status), ARCH_LANG[r.meta?.lang || it.language] || '', r.deletedBy ? `${r.deletedBy} o'chirgan` : ''].filter(Boolean).join(' · ');
    if (r.type === 'student') return [it.phone, ARCH_LANG[it.subject] || '', r.deletedBy ? `${r.deletedBy} o'chirgan` : ''].filter(Boolean).join(' · ');
    return [roleL(it.role) || it.role, it.department, r.deletedBy ? `${r.deletedBy} o'chirgan` : ''].filter(Boolean).join(' · '); };
  const G = [['lead', 'Lidlar'], ['student', "O'quvchilar"], ['employee', 'Xodimlar']];
  const html = `${tophead('Arxiv', 'Sozlamalar')}${setChips('archive')}
    ${card(`<div style="font-size:15px;font-weight:700">O'chirib yuborilgan ma'lumotlar</div><div style="font-size:13px;color:${C.muted}">Kerakli yozuvni tanlab, istalgan payt qayta tiklashingiz mumkin</div>`, '', 'gap:2px')}
    ${full ? card(`<div style="display:flex;gap:12px;align-items:center">${tile('mega', C.vio, T.vio, 40)}<div style="flex:1"><div style="font-size:14.5px;font-weight:700">Meta Instant Forms tarixidan lidlarni tiklash</div><div style="font-size:12.5px;color:${C.muted}">Avval tekshiradi; mavjud lidlarga tegmaydi</div></div></div>${btn('Tekshirish va tiklash', 'check', 's', 'data-meta')}<div data-meta-st style="font-size:13px;color:${C.muted}"></div>`, '', 'gap:10px') : ''}
    ${G.map(([t, title]) => { const items = recs.filter(r => r.type === t); return card(sect(title, String(items.length)) + (items.length ? items.slice(0, 200).map(r => row(tile(t === 'lead' ? 'chat' : t === 'student' ? 'grad' : 'users', C.muted, T.grey, 34), r.item?.name || 'Nomsiz yozuv', det(r), full ? `<button class="btn p sm" data-rs="${esc(r.id)}">Tiklash</button>` : '')).join('') : `<div style="font-size:13px;color:${C.muted}">O'chirilgan yozuv yo'q</div>`), 'tight'); }).join('')}`;
  return { html, mount(el) { setNav(el);
    el.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => {
      const r = recs.find(x => x.id === b.dataset.rs); if (!r) return; const it = r.item || {}; b.disabled = true;
      try {
        if (r.type === 'lead') { const lang = it.language || r.meta?.lang || 'english'; let res;
          try { res = await api(`/api/leads/${encodeURIComponent(it.id)}/restore`, { method: 'POST', body: {} }); } catch (e) { if (e.status !== 404) throw e; res = { lead: await saveLead(lang, it) }; }
          const L = store.state.leads; const sv = res.lead || it; (L[lang] = (L[lang] || []).filter(x => x.id !== it.id)).push(sv);
        } else if (r.type === 'student') { const s = store.state.students || []; if (!s.some(x => x.id === it.id)) { const n = [...s, it]; const x = await api('/api/state', { method: 'PATCH', body: { students: n } }); store.state.students = x?.state?.students || n; } }
        else { const e = store.state.hrEmployees || []; if (!e.some(x => x.id === it.id)) { const n = [...e, it]; const x = await api('/api/state', { method: 'PATCH', body: { hrEmployees: n } }); store.state.hrEmployees = x?.state?.hrEmployees || n; } }
        const local = store.state.archive || []; if (local.some(x => x.id === r.id)) { const n = local.filter(x => x.id !== r.id); await api('/api/state', { method: 'PATCH', body: { archive: n } }); store.state.archive = n; }
        toast(`${it.name || 'Yozuv'} tiklandi`); dispatchEvent(new HashChangeEvent('hashchange'));
      } catch (e) { toast(e.message, true); b.disabled = false; }
    });
    const mb = el.querySelector('[data-meta]'); if (mb) mb.onclick = async () => {
      const stEl = el.querySelector('[data-meta-st]'); mb.disabled = true; stEl.textContent = 'Meta formalari tekshirilmoqda...';
      try {
        const pv = await api('/api/meta/recovery/preview', { timeout: 60000 }); const fe = pv.formErrors || [];
        const summary = `Meta'da ${pv.metaLeadCount} ta, CRM'da ${pv.currentLeadCount} ta; ${pv.missingCount} ta Meta ariza ID'si yetishmayapti.`;
        if (!pv.missingCount) { stEl.textContent = fe.length ? `Meta formalari to'liq tekshirilmadi: ${fe.map(x => `${x.formName || x.formId}: ${x.error}`).join('; ')}` : summary; return; }
        const forms = (pv.forms || []).filter(f => f.leadCount > 0); const tpm = forms.reduce((a, f) => a + Number(f.phoneMatchCount || 0), 0);
        const lopts = [['', "O'tkazib yuborish"], ...Object.entries(ARCH_LANG)];
        stEl.innerHTML = `<div style="display:flex;flex-direction:column;gap:10px"><div>${esc(summary)} Har bir formaning tilini tekshiring:</div>${fe.length ? `<div style="color:${C.bad}">${fe.length} ta forma o'qilmadi</div>` : ''}
          ${forms.map(f => select(`${f.name || 'Form ' + f.id} — ${f.leadCount} ta jami, ${f.missingCount} ta yetishmaydi${f.phoneMatchCount ? `; ${f.phoneMatchCount} tasining telefoni CRM'da bor` : ''}`, lopts, f.language || '', `data-mf="${esc(f.id)}" data-mc="${f.missingCount}" data-sc="${Math.max(0, f.missingCount - (f.phoneMatchCount || 0))}" data-pc="${f.phoneMatchCount || 0}"`)).join('')}
          ${tpm ? `<label class="opt" style="cursor:pointer"><span style="flex:1">CRM'da shu telefon bilan lid bor bo'lsa ham alohida tiklash<br><small style="font-weight:500;color:${C.muted}">Odatda belgilanmaydi (dublikat bo'lmasligi uchun)</small></span><input type="checkbox" class="tgl" id="mpm"></label>` : ''}
          ${btn('Tanlangan lidlarni tiklash', 'check', 'p', 'data-mapply')}</div>`;
        stEl.querySelector('[data-mapply]').onclick = async ev => {
          const inc = !!stEl.querySelector('#mpm')?.checked; const map = {}; let miss = 0, pm = 0;
          stEl.querySelectorAll('[data-mf]').forEach(s => { if (!s.value) return; map[s.dataset.mf] = s.value; miss += Number(inc ? s.dataset.mc : s.dataset.sc || 0); pm += Number(s.dataset.pc || 0); });
          if (!Object.keys(map).length) return toast('Kamida bitta forma uchun til tanlang', true);
          const warn = pm ? (inc ? `${pm} ta arizaning telefoni CRM'da bor — ular ham alohida lid bo'lib tiklanadi.` : `CRM'da telefoni mavjud ${pm} ta ariza dublikat bo'lmasligi uchun o'tkazib yuboriladi.`) : '';
          if (!await confirmSheet('Lidlarni tiklash', `${miss} ta yetishmayotgan lid tiklanadi. ${warn} Davom etasizmi?`, 'Tiklash')) return;
          const bt = ev.currentTarget; bt.disabled = true;
          try { const res = await api('/api/meta/recovery/apply', { method: 'POST', body: { formLanguages: map, includePhoneMatches: inc }, timeout: 120000 }); const n = Number(res.inserted || 0) + Number(res.restored || 0);
            stEl.textContent = `${n} ta lid tiklandi` + (res.failed ? `, ${res.failed} ta xato` : '') + '.'; await loadState(true).catch(() => {}); toast('Tiklash yakunlandi'); } catch (e) { toast(e.message, true); bt.disabled = false; }
        };
      } catch (e) { stEl.textContent = `Xatolik: ${e.message}`; } finally { mb.disabled = false; }
    };
  } };
});

// ── Akademik (rahbariyat ko'rinishi) ───────────────────────────────────────
route('/academic', async () => {
  const g = await groupsList().catch(() => ({ groups: [] }));
  const act = (g.groups || []).filter(x => x.status === 'active');
  const byT = {}; act.forEach(x => { const n = staffName(x.teacherId) || '—'; (byT[n] ||= { groups: 0, stu: 0, id: x.teacherId }); byT[n].groups++; byT[n].stu += x.counts?.active ?? 0; });
  const html = `${backhead('Akademik')}
    ${grid([kpi(act.length, 'Faol guruh', C.vio, 'users', T.vio, '#/groups'), kpi(Object.keys(byT).length, "O'qituvchi", C.brand, 'grad')])}
    ${card(sect("O'qituvchilar") + Object.entries(byT).sort((a, b) => b[1].stu - a[1].stu).map(([n, v]) => row(avatar(n, 38), n, `${v.groups} guruh · ${v.stu} o'quvchi`, chev(), v.id ? `#/acad/teacher/${encodeURIComponent(v.id)}` : '')).join(''), 'tight')}
    ${card(sect("Bo'limlar") + [['cal', 'Dars jadvali', '#/timetable', '#0E7490', 'rgba(14,116,144,0.12)'], ['users', 'Guruhlar', '#/groups', C.vio, T.vio], ['grid', "Yo'nalish guruhlari", '#/acad/groups', C.brand, T.brand], ['flag', 'PMT guruhlari', '#/acad/pmt', C.warn, T.warn], ['target', 'Sinov darsi', '#/acad/trial', C.ok, T.ok], ['trophy', "O'qituvchilar reytingi", '#/acad/rating', C.warn, T.warn], ['book', 'Darslik', '#/acad/textbook', C.brand, T.brand], ['check', 'Yordamchi ustoz davomati', '#/asst/attendance', C.ok, T.ok], ['cal', 'Oylik jadval', '#/timetable/month', '#0E7490', 'rgba(14,116,144,0.12)']].map(([ic, t, h, c, b]) => row(tile(ic, c, b, 34), t, '', chev(), h)).join(''), 'tight')}`;
  return { nobar: true, html };
});

// ── Muloqot (o'quvchilar xabarlari) ─────────────────────────────────────────
route('/chat', async () => {
  const sm = store.state.studentMessages || {};
  const threads = Object.entries(sm).map(([sid, arr]) => ({ sid, arr: Array.isArray(arr) ? arr : (arr?.messages || []) })).filter(t => t.arr.length)
    .map(t => ({ ...t, last: t.arr[t.arr.length - 1] })).sort((a, b) => new Date(b.last?.createdAt || b.last?.at || 0) - new Date(a.last?.createdAt || a.last?.at || 0));
  return { html: `${tophead('Muloqot', 'Maqsaddoshlar suhbati')}${threads.length ? card(threads.slice(0, 60).map(t => row(avatar(t.last?.studentName || t.sid, 42, { bg: STU_G }), t.last?.studentName || t.arr.find(m => m.studentName)?.studentName || "O'quvchi", String(t.last?.text || '').slice(0, 60), `<span style="font-size:12px;color:${C.muted}">${dateLabel(t.last?.createdAt || t.last?.at)}</span>`, `#/chat/${encodeURIComponent(t.sid)}`)).join(''), 'tight') : empty("Hozircha xabar yo'q", 'bell')}` };
});
route('/chat/:sid', async ({ sid }) => {
  const sm = store.state.studentMessages || {}; const raw = sm[sid]; const arr = Array.isArray(raw) ? raw : (raw?.messages || []);
  const name = arr.find(m => m.studentName)?.studentName || "O'quvchi";
  const canReply = ['admin', 'rop'].includes(store.cab);
  const html = `${backhead(name)}<div style="display:flex;flex-direction:column;gap:8px">${arr.slice(-80).map(m => { const mine = m.from === 'admin' || m.sender === 'staff' || m.fromStaff; return `<div style="align-self:${mine ? 'flex-end' : 'flex-start'};max-width:80%;padding:10px 13px;border-radius:18px;${mine ? `background:${C.brand};color:#fff;border-bottom-right-radius:6px` : 'background:rgba(255,255,255,.8);border-bottom-left-radius:6px'};font-size:14.5px;line-height:1.4">${esc(m.text || '')}<div style="font-size:11px;opacity:.7;margin-top:3px;text-align:right">${dateLabel(m.createdAt || m.at)}</div></div>`; }).join('') || empty("Xabar yo'q")}</div>
    ${canReply ? `<div class="g" style="position:sticky;bottom:calc(var(--safe-b) + 10px);display:flex;gap:8px;padding:6px;border-radius:24px"><input class="inp" id="tx" placeholder="Xabar yozing…" style="border:0;background:transparent"><button class="ib" style="background:${C.brand};color:#fff" data-send aria-label="Yuborish">${svg('send', 18)}</button></div>` : ''}`;
  return { nobar: true, html, mount(el) { el.querySelector('[data-send]') && (el.querySelector('[data-send]').onclick = async () => {
    const text = el.querySelector('#tx').value.trim(); if (!text) return;
    const msg = { id: 'm' + Date.now(), text, from: 'admin', fromStaff: true, staffName: store.user.name, createdAt: new Date().toISOString() };
    const next = { ...sm, [sid]: Array.isArray(raw) ? [...raw, msg] : { ...(raw || {}), messages: [...arr, msg] } };
    try { await api('/api/state', { method: 'PATCH', body: { studentMessages: next } }); store.state.studentMessages = next; dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); }
  }); } };
});

// ── Qabulxona: tashrif (yangi kelgan odamni lid qilib qayd etish) ──────────
const WK_SRC = ['Instagram', 'Tanish', 'Banner', 'Maktab', 'Telegram'];
const LT_SLOTS = ['10:00', '11:00', '12:00', '14:00', '15:00', '16:00', '17:30', '18:00']; // leadflow.js level test jadvali bilan bir xil
// J-RecWalkin: qabulxona — telefon bo'yicha lidni ko'rish va menejerga xabar berish
async function walkinLookup(q) {
  const ph = String(q.p || '').trim();
  const r = ph.replace(/\D/g, '').length >= 7 ? await api('/api/v2/walkin/lookup?phone=' + encodeURIComponent(ph)).catch(e => ({ error: e.message, leads: [] })) : { leads: [] };
  const l = (r.leads || [])[0];
  const MN = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
  const vd = v => { if (!v) return '—'; const d = new Date(v.date + 'T00:00:00'); return `${isNaN(d) ? v.date : `${d.getDate()}-${MN[d.getMonth()]}`}${v.time ? ' · ' + v.time : ''}`; };
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Tashrif', "Markazga kelgan mijoz · lidlar faqat ko'rish", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <section class="g" style="border-radius:20px;padding:14px"><div style="font-size:12px;font-weight:700;color:#4A5873;margin-bottom:6px">Telefon bo'yicha qidirish</div><input class="inp" data-ph inputmode="tel" placeholder="+998 90 123 45 67" value="${esc(ph)}" style="height:auto;padding:11px 12px;border-radius:12px;background:rgba(255,255,255,.8);font-size:13.5px;font-weight:400;border:1px solid rgba(22,35,59,.08)"></section>
    ${wsec('Lid', l ? wrow('Ism familiya', '', esc(l.name)) + wrow('Bosqich', '', esc(l.stageLabel)) + wrow('Menejer', '', esc(l.managerName || '—')) + wrow('Tashrif vaqti', '', esc(vd(l.visit)))
      : wrow('Ism familiya', '', r.error ? esc(r.error) : ph ? 'Topilmadi' : '—') + wrow('Bosqich', '', '—') + wrow('Menejer', '', '—') + wrow('Tashrif vaqti', '', '—'))}
    <div style="font-size:12px;color:#33415C;line-height:1.45">Lid yaratish va bosqichni o'zgartirish — sotuv menejeri. Qabulxona faqat ko'radi va menejerga xabar beradi.</div>
    <button type="button" data-ntf style="display:block;width:100%;text-align:center;padding:12px;border-radius:14px;background:${C.brand};color:#fff;font-weight:700;font-size:13.5px">Menejerga xabar berish</button></div>`;
  return { html, mount(el) {
    const i = el.querySelector('[data-ph]'); if (ph) { i.focus(); i.setSelectionRange(ph.length, ph.length); }
    i.oninput = debounce(e => go('/walkin?p=' + encodeURIComponent(e.target.value), true), 500);
    const b = el.querySelector('[data-ntf]'); b.onclick = !l ? () => { toast('Avval lidni telefon orqali toping', true); i.focus(); } : async () => { b.disabled = true; try { const x = await api('/api/v2/walkin/notify', { method: 'POST', body: { leadId: l.id } }); toast(x.sent ? `${x.managerName || 'Menejer'}ga xabar yuborildi` : "Izoh lidga yozildi (menejer botga ulanmagan)"); } catch (e) { toast(e.message, true); b.disabled = false; } };
  } };
}
route('/walkin', async ({ q }) => {
  if (['rec', 'manager'].includes(store.cab)) return walkinLookup(q);
  const today = allLeads().filter(l => String(l.createdAt || '').slice(0, 10) === iso() && /tashrif|qabulxona|walk/i.test(l.source || ''));
  const days = []; for (let i = 0; days.length < 6; i++) { const d = new Date(); d.setDate(d.getDate() + i); if (d.getDay() !== 0) days.push(iso(d)); }
  const taken = new Set(allLeads().filter(x => x.levelTest?.date).map(x => x.levelTest.date + ' ' + x.levelTest.time));
  const nowHM = tk().toTimeString().slice(0, 5);
  const free = d => LT_SLOTS.filter(t => !taken.has(d + ' ' + t) && (d !== iso() || t > nowHM));
  const mg = managers();
  const html = `${tophead('Yangi tashrif', "Markazga o'zi kelgan mijoz")}
    ${card(`${field('Ism familiya', 'id="nm"')}${field('Telefon', 'id="ph" inputmode="tel" placeholder="+998"')}
      <div class="fld"><label>Yo'nalish</label>${chips([['english', 'Ingliz'], ['russian', 'Rus'], ['pmt', 'PMT'], ['other', 'Boshqa']], 'english', 'lg')}</div>
      <div data-oth hidden>${select('Boshqa yo\'nalish', LANGS.filter(([k]) => !['english', 'russian', 'pmt'].includes(k)), 'german', 'id="lg2"')}</div>
      <div class="fld"><label>Qayerdan bildi</label>${chips(WK_SRC.map(x => [x, x]), '', 'src')}</div>
      <div class="fld"><label>Level testga yozish</label><div style="display:flex;gap:8px;overflow-x:auto">${['', ...days].map(d => `<button type="button" class="chip ${d === '' ? 'on' : ''}" data-ltd="${d}">${d ? (d === iso() ? 'Bugun' : esc(dateLabel(d))) : 'Yozilmasin'}</button>`).join('')}</div><div data-lts style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px"></div></div>
      ${select('Menejer', [['', "O'zim olib boraman (qabulxona KPI)"], ...mg.map(m => [m.id, m.name])], '', 'id="mg"')}
      ${area('Izoh', 'id="nt" rows="2" placeholder="Masalan: 9-sinf, ertalabki guruh so\'radi"')}`, '', 'gap:12px')}
    ${btn('Lidni saqlash', 'check', 'p', 'data-ok')}
    ${today.length ? card(sect('Bugun qayd etilgan') + today.map(l => row(avatar(l.name, 36, { bg: STU_G }), l.name, l.phone, chev(), `#/lead/${encodeURIComponent(l.id)}`)).join(''), 'tight') : ''}`;
  return { html, mount(el) {
    const st = { lang: 'english', src: '', day: '', time: '' };
    el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => { st.lang = b.dataset.lg; el.querySelectorAll('[data-lg]').forEach(x => x.classList.toggle('on', x === b)); el.querySelector('[data-oth]').hidden = st.lang !== 'other'; });
    el.querySelectorAll('[data-src]').forEach(b => b.onclick = () => { st.src = st.src === b.dataset.src ? '' : b.dataset.src; el.querySelectorAll('[data-src]').forEach(x => x.classList.toggle('on', x.dataset.src === st.src)); });
    const paint = () => { const box = el.querySelector('[data-lts]'); if (!st.day) { box.innerHTML = ''; return; } const f = free(st.day);
      box.innerHTML = f.length ? f.map(t => `<button type="button" class="chip ${st.time === t ? 'on' : ''}" data-ltt="${t}">${t}</button>`).join('') + `<span style="font-size:12px;color:${C.muted};align-self:center">· bo'sh joy bor</span>` : `<span style="font-size:13px;color:${C.muted}">Bu kunda bo'sh vaqt yo'q</span>`;
      box.querySelectorAll('[data-ltt]').forEach(b => b.onclick = () => { st.time = b.dataset.ltt; paint(); }); };
    el.querySelectorAll('[data-ltd]').forEach(b => b.onclick = () => { st.day = b.dataset.ltd; st.time = ''; el.querySelectorAll('[data-ltd]').forEach(x => x.classList.toggle('on', x === b)); paint(); });
    el.querySelector('[data-ok]').onclick = async ev => {
      const name = el.querySelector('#nm').value.trim(); if (!name) return toast('Ismni kiriting', true);
      const phone = el.querySelector('#ph').value.trim(); if (!phone) return toast('Telefonni kiriting', true);
      if (st.day && !st.time) return toast('Level test vaqtini tanlang', true);
      const lang = st.lang === 'other' ? el.querySelector('#lg2').value : st.lang;
      const now = new Date().toISOString(); const note = el.querySelector('#nt').value.trim(); const managerId = el.querySelector('#mg').value;
      const cm = []; if (note) cm.push({ id: 'c' + Date.now(), text: note, author: store.user.name, createdAt: now });
      if (st.src) cm.push({ id: 'c' + (Date.now() + 1), text: `Qayerdan bildi: ${st.src}`, author: store.user.name, createdAt: now });
      if (!managerId) cm.push({ id: 'c' + (Date.now() + 2), text: "Qabulxona o'zi olib boradi (qabulxona KPI)", author: store.user.name, createdAt: now });
      const lead = { id: 'l' + Date.now(), name, phone, phone2: '', managerId, source: 'Tashrif (qabulxona)' + (st.src ? ' · ' + st.src : ''), heardFrom: st.src || '', leadType: 'organic', status: 'yangi-lidlar',
        comments: cm, attachments: [], managerPhoto: null, createdAt: now, slaStageEnteredAt: now, date: new Date().toLocaleDateString('uz-UZ'),
        ...(managerId ? {} : { receptionOwnerId: store.user?.id || '', receptionOwnerName: store.user?.name || '' }) };
      if (st.day) { lead.status = lang === 'pmt' ? 'testga-yozildi' : 'level-testga-yozildi'; lead.levelTest = { date: st.day, time: st.time, smsReminder: false, bookedBy: store.user?.name || '', bookedAt: now };
        cm.push({ id: 'c' + (Date.now() + 3), type: 'level-test', text: `Level testga yozildi: ${dateLabel(st.day)} · ${st.time}`, author: store.user.name, createdAt: now }); }
      const b = ev.currentTarget; b.disabled = true;
      try { await saveLead(lang, lead); toast("Lid saqlandi — sotuv bo'limiga yuborildi"); dispatchEvent(new HashChangeEvent('hashchange')); } catch (e) { toast(e.message, true); b.disabled = false; }
    };
  } };
});

// ── Qabulxona: yordamchi ustozlar jadvali (bugun) ───────────────────────────
route('/rec/asst', async ({ q }) => {
  const [fr, bk, cf, rm] = await Promise.all([api('/api/assistant-sessions/free').catch(e => ({ error: e.message })), api('/api/assistant-sessions/bookings?' + new URLSearchParams({ from: iso(), to: iso() })).catch(() => ({})), api('/api/assistant-sessions/config').catch(() => ({})), api('/api/v2/rooms').catch(() => null)]);
  const roomNos = (rm?.rooms || []).map(r => String(r.name || r.id).replace('-xona', '').replace('room-', '')).join(', ');
  const slots = fr.slots || []; const td = iso();
  const book = (bk.bookings || []).filter(b => b.date === td && b.status !== 'cancelled');
  const fToday = slots.filter(s => s.date === td);
  const names = new Map((cf.assistants || []).map(a => [a.id, a.name])); [...fToday, ...book].forEach(x => x.assistantId && !names.has(x.assistantId) && names.set(x.assistantId, x.assistantName || '—'));
  const tab = ['band', 'bosh', 'off'].includes(q.v) ? q.v : 'band';
  const off = [...names].filter(([id]) => !fToday.some(x => x.assistantId === id) && !book.some(x => x.assistantId === id));
  const pillS = on => `white-space:nowrap;padding:7px 11px;border-radius:12px;font-size:12px;font-weight:700;background:${on ? C.navy : 'rgba(255,255,255,.7)'};color:${on ? '#fff' : '#33415C'}`;
  const tag = (t, c, bg) => `<span style="font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:9px;background:${bg};color:${c};white-space:nowrap">${t}</span>`;
  const it = (l, sub, right) => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:28px;box-sizing:content-box;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${l}<div style="font-size:11.5px;color:#4A5873">${sub}</div></span>${right}</div>`;
  const ST = { done: ["O'tdi", C.ok, T.ok], missed: ['Kelmadi', C.bad, T.bad] };
  const body = tab === 'band' ? book.map(b => it(`${esc(b.assistantName || '—')} · ${esc(b.start || '')}`, `${esc(b.studentName || "O'quvchi")} · ${esc(b.topic || '—')}`, tag(...(ST[b.status] ? ST[b.status] : ['Band', '#fff', C.brand])))).join('')
    : tab === 'bosh' ? slots.slice(0, 40).map(x => it(`${esc(x.assistantName || '—')} · ${esc(x.start)}`, esc(x.date === td ? 'Bugun' : dateLabel(x.date)), `<button type="button" data-slot='${esc(JSON.stringify({ a: x.assistantId, d: x.date, s: x.start }))}' style="font-size:11.5px;font-weight:700;padding:4px 9px;border-radius:9px;background:${C.ok};color:#fff">Yozish</button>`)).join('')
    : off.map(([, n]) => it(esc(n), "Bugun bo'sh vaqt belgilanmagan", tag('Ishlamaydi', C.muted, T.grey))).join('');
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${wirehead('Yordamchi ustozlar', "Qabulxona · bugun · faqat ko'rish", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
    <div style="display:flex;gap:6px">${[['band', 'Band'], ['bosh', "Bo'sh"], ['off', 'Ishlamaydi']].map(([k, l]) => `<button type="button" data-v="${k}" style="${pillS(k === tab)}">${l}</button>`).join('')}</div>
    ${fr.error ? empty(fr.error) : `<section class="g" style="border-radius:20px;padding:14px">${body || it('—', '—', '')}</section>`}
    <section class="g" style="border-radius:20px;padding:14px"><b class="h" style="font-size:15px">Qoida</b><div style="font-size:12.5px;color:#33415C">Haftasiga 3 marta, 30 daqiqa · faqat ingliz tili o'quvchilari · 1 soat oldin yoziladi · bron faqat sinf xonalariga${roomNos ? ` (${esc(roomNos)})` : ''}</div></section>
    <a href="#/asst/attendance" style="text-align:center;font-size:13px;font-weight:700">Oylik davomat ›</a></div>`;
  return { html, mount(el) { el.querySelectorAll('[data-v]').forEach(b => b.onclick = () => go('/rec/asst?v=' + b.dataset.v, true));
    el.querySelectorAll('[data-slot]').forEach(b => b.onclick = async () => {
    const sl = JSON.parse(b.dataset.slot); const src = slots.find(x => x.assistantId === sl.a && x.date === sl.d && x.start === sl.s) || {};
    (await import('./extraflow.js')).timetableEdit({ assistantId: sl.a, date: sl.d, time: sl.s, assistantName: src.assistantName, label: `${dateLabel(sl.d)} ${sl.s}` });
  }); } };
});

// ── CRM'da "tez orada" bo'limlar ───────────────────────────────────────────
const SOON = { ...(window.MAVR_ROLE_MENU?.PLACEHOLDERS || {}), kontent: 'Kontent reja', raqobat: 'Raqobatchilar tahlili', mstat: 'Statistika', shartnoma: 'Shartnomalar', academy: 'Academy', tolov: "To'lovlar", reja: 'Moliyaviy reja', xarajat: 'Xarajatlar', kpi: 'KPI' };
const MK_CH = [['t', 'Target monitoringi'], ['kontent', 'Kontent reja'], ['raqobat', 'Raqobatchilar tahlili'], ['mstat', 'Statistika'], ['sms', 'SMS rassilka']];
const HR_CH = [['emp', 'Xodimlar'], ['shartnoma', 'Shartnomalar'], ['org', 'Org Struktura'], ['guide', "Yo'riqnomalar"], ['vac', 'Vakansiya'], ['att', 'Davomat'], ['pen', 'Jarimalar'], ['leaves', 'Ruxsatlar'], ['academy', 'Academy']];
route('/soon/:k', async ({ k, q }) => {
  const t = SOON[k] || "Bo'lim";
  const mk = ['kontent', 'raqobat', 'mstat'].includes(k), hr = q.from === 'hr' || ['shartnoma', 'academy'].includes(k);
  const note = mk ? "CRM'da Kontent reja, Raqobatchilar tahlili va Statistika hozircha bo'sh — ilovada ham shunday turadi" : hr ? "CRM'da Shartnomalar va Academy hozircha bo'sh" : "CRM'da bu bo'lim hozircha bo'sh — tayyor bo'lgach shu yerda ochiladi";
  if (!mk && !hr) return { nobar: true, html: `${backhead(t)}${soon(t, note)}` };
  const html = `${tophead(t, mk ? 'Marketing' : "HR bo'limi")}${mk ? chips(MK_CH, k, 'sk') : chips(HR_CH, k, 'sk')}${soon("Bu bo'lim tez orada to'ldiriladi", note)}`;
  return { html, mount(el) { el.querySelectorAll('[data-sk]').forEach(b => b.onclick = () => go(mk
    ? { t: '/marketing', kontent: '/soon/kontent', raqobat: '/soon/raqobat', mstat: '/soon/mstat', sms: '/sms' }[b.dataset.sk]
    : { emp: '/hr', shartnoma: '/soon/shartnoma?from=hr', org: '/hr/org', guide: '/guides', vac: '/hr/vacancy', att: '/hr/attendance', pen: '/hr/penalties', leaves: '/hr/leaves', academy: '/soon/academy?from=hr' }[b.dataset.sk], true)); } };
});
