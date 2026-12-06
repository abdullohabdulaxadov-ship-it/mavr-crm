// Marketing, SMS, analitika, mobil ilova, Telegram bot sozlamasi, yo'riqnomalar, arxiv,
// akademik, muloqot, qabulxona (tashrif, yordamchi ustoz), "tez orada" sahifalari
import { route, store, api, esc, toast, sheet, go, fmt, money, dateLabel, phoneMask, iso, monthKey, monthName, debounce, cached, confirmSheet, loadState, tk } from '../core.js';
import { subhead, tophead, backhead, card, sect, row, pill, kpi, grid, chips, seg, search, empty, avatar, tile, svg, C, T, btn, field, area, select, kv, chev, iconbtn, bar, soon, STU_G, IMG, statBox, wirehead, wrow, wsec } from '../ui.js';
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

// ── Analitika — YAGONA server hisobi (/api/analytics), Desktop D-N1 bilan bir xil raqamlar ─────────
// Kanvas J-Analytics / J-AnSales / J-AnAcad / J-AnStaff / J-AnFin. Qo'lda ko'rsatkich kiritish olib tashlangan (J-ManualMetric):
// manbasi yo'q ko'rsatkich «—» (Hisobotlar) yoki «Kiritilmagan» (Akademik) / «Ma'lumot yo'q» (Moliya).
const PER = [['day', 'Kunlik'], ['week', 'Haftalik'], ['month', 'Oylik']];
const som = v => esc(fmt(v)) + " so'm";
const pct = (v, d = 1) => Number(v).toFixed(d) + '%';
const NA = "Ma'lumot yo'q";
const box = (label, value, color) => statBox(label, value, color);
// Hisobotlar (kanvas J-Analytics): bitta ustunli ikonkali qatorlar
const RIC = [['summa|tushum|budjet|refund|prognoz|reja|plan|fakt', 'coin', C.warn, T.warn], ["qo'ng'iroq", 'phone', C.warn, T.warn], ['daqiqa|vaqt', 'clock', C.warn, T.warn]];
const ricOf = l => RIC.find(([re]) => new RegExp(re, 'i').test(l)) || ['', 'flag', C.warn, T.warn];
const rbox = (label, value) => { const [, ic, c, t] = ricOf(label); return `<div style="background:rgba(255,255,255,.75);border-radius:16px;padding:11px 12px;display:flex;align-items:center;gap:10px">${tile(ic, c, t, 34)}<div style="min-width:0"><div style="font-size:12px;color:${C.muted}">${esc(label)}</div><div style="font-size:15px;font-weight:800">${value}</div></div></div>`; };
const boxes = arr => `<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">${arr.join('')}</div>`;
const bars = (rows, emptyTxt, color = C.brand) => rows.length ? rows.map(r => `<div style="display:flex;align-items:center;gap:10px;font-size:13px"><span style="flex:0 0 38%;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600">${esc(r[0])}</span><div style="flex:1">${bar(r[1], r[3] || color, 8)}</div><b style="white-space:nowrap;font-size:12px">${esc(r[2])}</b></div>`).join('') : `<div style="font-size:13px;color:${C.muted}">${esc(emptyTxt)}</div>`;
// Server ko'rsatkichi → matn (null → «—»)
const mval = m => { const v = m.value; if (v == null) return '—';
  return { som: som(v), pct: esc(pct(v)), pct0: esc(pct(v, 0)), min: esc(fmt(v) + ' daq'), usd: esc('$' + v), t: esc(v) }[m.kind] ?? esc(String(v)); };
const HB_ROLES = [['sotuv-menejeri', 'Sotuv menejerlari'], ['rop', 'ROP'], ['marketolog', 'Marketolog'], ['oqituvchi', 'Ustozlar'], ['yordamchi', 'Kuratorlar'], ['akademik-rahbar', 'Akademik rahbar'], ['bosh-nazoratchi', 'Bosh nazoratchi'], ['hr-menejer', 'HR menejer'], ['boshqaruvchi', 'Boshqaruvchi'], ['qabulxona', 'Qabulxona'], ['tozalovchi', 'Tozalovchi']];
function hbBody(d) {
  const it = d.items || [];
  let h = it.length ? `<div style="display:grid;gap:10px">${it.map(m => rbox(m.label, mval(m))).join('')}</div>` : (d.leaderboard ? '' : `<div style="font-size:13px;color:${C.muted};padding:0 4px">${NA}</div>`);
  if (d.leaderboard) { const mx = Math.max(1, ...d.leaderboard.map(x => x.value)); h = `${card(sect('Menejerlar Liderboard') + bars(d.leaderboard.map((m, i) => [`${i + 1}. ${m.name}`, m.value / mx * 100, m.value + ' ta']), NA), '', 'gap:8px')}${h}`; }
  if (d.roles) h += card(sect('Shtat jadvali') + (d.roles.length ? d.roles.map(x => kv(x.name, x.count + ' ta')).join('') : `<div style="font-size:13px;color:${C.muted}">Xodimlar topilmadi</div>`), '', 'gap:8px');
  return h;
}
route('/analytics', async ({ q }) => {
  const tab = ['rep', 'sales', 'acad', 'staff', 'fin'].includes(q.t) ? q.t : 'rep';
  const p = PER.some(x => x[0] === q.p) ? q.p : (tab === 'rep' ? 'day' : 'month'), role = HB_ROLES.some(x => x[0] === q.r) ? q.r : 'sotuv-menejeri';
  const url = tab === 'rep' ? '/api/analytics/reports?' + new URLSearchParams({ role, period: p }) : '/api/analytics/summary?' + new URLSearchParams({ tab, period: p });
  let d = null, er = null;
  try { d = await api(url); } catch (e) { if (e.status === 403) return { html: `${tophead('Analitika')}${empty(e.message || "Ruxsat yo'q", 'lock')}` }; er = e; }
  let body = '', title = 'Analitika', sub = 'Hisobotlar';
  const fail = er ? `<div style="font-size:13px;color:${C.bad}">${esc(er.message)}</div>` : '';
  if (tab === 'rep') body = `${chips(HB_ROLES, role, 'hr')}${seg(PER, p, 'p')}${fail || hbBody(d)}`;
  else if (tab === 'sales') {
    title = 'Sotuv va Marketing'; sub = 'Lidlar, konversiya, menejerlar';
    const th = `display:grid;grid-template-columns:1.6fr .6fr .6fr .8fr;gap:6px;font-size:12.5px;padding:8px 2px`;
    const mp = (d?.managers || []);
    body = fail ? `${seg(PER, p, 'p')}${fail}` : `${seg(PER, p, 'p')}${boxes([box('Jami lidlar', esc(d.total)), box('Konversiya', esc(pct(d.conversion ?? 0))), box('Yopilgan savdo', som(d.closedSum)), box('Aloqaga chiqish', d.firstContactMin == null ? '—' : esc(fmt(d.firstContactMin) + ' daq'))])}
      ${card(sect("Kanal bo'yicha konversiya") + bars(d.sources.map(s => [s.source, s.conversion, `${s.conversion}% (${s.won}/${s.count})`]), "Bu davrda lid yo'q"), '', 'gap:8px')}
      ${card(sect('Bekor sabablari') + bars(d.reasons.map(r => [r.reason, r.count / d.reasons[0].count * 100, r.count + ' ta', C.bad]), "Bu davrda bekor qilingan lid yo'q"), '', 'gap:8px')}
      ${card(sect('Menejerlar samaradorligi') + `<div style="${th};font-weight:700;color:${C.muted};text-transform:uppercase;font-size:11px"><span>Menejer</span><span>Lid</span><span>Yop.</span><span>O'quvchi</span></div>` + (mp.length ? mp.map(m => `<div style="${th};border-top:1px solid rgba(22,35,59,.07)"><b style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}</b><span>${m.leads}</span><span>${m.closed}</span><span>${m.won}</span></div>`).join('') : `<div style="${th};border-top:1px solid rgba(22,35,59,.07);color:${C.muted}"><span>—</span><span>—</span><span>—</span><span>—</span></div>`), '', 'gap:2px')}`;
  } else if (tab === 'acad') {
    title = 'Akademik analitika'; sub = 'Student Success';
    body = fail ? `${seg(PER, p, 'p')}${fail}` : `${seg(PER, p, 'p')}${boxes([box('Vazifa topshirish', 'Kiritilmagan'), box('Jonli dars davomati', d.attendance.rate == null ? '—' : esc(pct(d.attendance.rate))), box('Video retention', 'Kiritilmagan'), box('Churn rate', d.churn.rate == null ? '—' : esc(pct(d.churn.rate))), box('Level up foizi', 'Kiritilmagan')])}
      ${card(sect('Surunkali dars qoldirayotganlar') + bars(d.atRisk.map(s => [s.name, Math.max(4, s.rate), `${s.rate}% (${s.present}/${s.total})`, C.bad]), "Hozircha xavf ostidagi o'quvchi yo'q"), '', 'gap:8px')}
      ${card(sect('Churn — qaysi haftada tashlab ketishmoqda') + (d.churnWeeks.some(w => w.count) ? bars(d.churnWeeks.map(w => [w.label, w.count / Math.max(1, ...d.churnWeeks.map(x => x.count)) * 100, w.count + ' ta']), '') : `<div style="font-size:13px;color:${C.muted}">Muzlatilgan o'quvchi yo'q</div>`), '', 'gap:8px')}`;
  } else if (tab === 'staff') {
    title = 'Xodimlar analitikasi'; sub = "KPI, ish sifati, qo'nimlilik";
    body = fail ? `${seg(PER, p, 'p')}${fail}` : `${seg(PER, p, 'p')}${boxes([box('Turnover', esc(pct(d.turnover ?? 0))), box("O'rtacha ish staji", d.tenureMonths == null ? NA : esc(d.tenureMonths.toFixed(1) + ' oy'))])}
      ${card(sect("Turnover — bo'limlar") + bars(d.departments.map(x => [x.name, Math.max(2, x.rate || 0), `${(x.rate || 0).toFixed(0)}% (${x.inactive}/${x.total})`, C.bad]), 'Xodim topilmadi'), '', 'gap:8px')}
      ${card(sect('Teacher Retention Rate') + bars(d.teachers.map(t => [t.name, t.rate || 0, `${(t.rate || 0).toFixed(0)}% (${t.active}/${t.total})`]), "Biriktirilgan o'quvchisi bor ustoz topilmadi"), '', 'gap:8px')}`;
  } else if (tab === 'fin') {
    title = "Moliyaviy ko'rsatkichlar"; sub = "Eski to'lov va Cash Flow yozuvlari asosida";
    body = fail ? `${seg(PER, p, 'p')}${fail}` : `${seg(PER, p, 'p')}${boxes([box('LTV (eski)', som(d.ltv)), box('CAC', d.cac == null ? NA : esc('$' + d.cac)), box('ROMI', d.romi == null ? NA : esc((d.romi >= 0 ? '+' : '') + Math.round(d.romi) + '%'), d.romi != null && d.romi < 0 ? C.bad : ''), box('Qaytarim nisbati', d.refundRate == null ? NA : esc(pct(d.refundRate)))])}
      ${card(sect('Birinchi vs takroriy xarid') + kv('Birinchi xarid', fmt(d.firstPurchase) + " so'm") + kv('Takroriy (Up-sell)', fmt(d.repeatPurchase) + " so'm"), '', 'gap:8px')}
      ${card(sect('Pul qaytarish (Refund)') + kv('Operatsiyalar', d.refund.count + ' ta') + kv('Summa', fmt(d.refund.sum) + " so'm", d.refund.sum ? C.bad : ''), '', 'gap:8px')}`;
  }
  const bell = iconbtn('bell', 'Bildirishnomalar', '#/notif');
  const html = `${tab === 'rep' ? `<style>.scr{gap:12px}</style>${wirehead(title, sub, bell)}` : tophead(title, sub, bell)}${chips([['rep', 'Hisobotlar'], ['sales', 'Sotuv va Marketing'], ['acad', 'Akademik'], ['staff', 'Xodimlar analitikasi'], ['fin', "Moliyaviy ko'rsatkichlar"]], tab, 't')}${body}`;
  const nav = o => go('/analytics?' + new URLSearchParams({ t: tab, p, r: role, ...o }), true);
  return { html, mount(el) {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/analytics?t=' + b.dataset.t, true));
    el.querySelectorAll('[data-p]').forEach(b => b.onclick = () => nav({ p: b.dataset.p }));
    el.querySelectorAll('[data-hr]').forEach(b => b.onclick = () => nav({ r: b.dataset.hr }));
  } };
});

// J-ManualMetric: ko'rsatkichlar manbasi — qo'lda kiritish olib tashlangan, hammasi avtomatik
route('/analytics/sources', async () => ({ html: `${subhead("Analitika · qo'lda kiritish yo'q", "Ko'rsatkichlar manbasi", iconbtn('bell', 'Bildirishnomalar', '#/notif'))}
  <style>.srcs > div:last-child{border-bottom:none!important}</style><section class="g srcs" style="border-radius:20px;padding:14px">${[["Qo'ng'iroqlar soni", 'telefoniya'], ['Gaplashilgan daqiqalar', 'telefoniya'], ['Yopilgan sotuv', 'CRM'], ['Davomat', 'Face ID']].map(([l, v]) => wrow(esc(l), 'avtomatik', esc(v))).join('')}</section>
  <div style="font-size:12px;color:#33415C;line-height:1.45">Qo'lda ko'rsatkich kiritish olib tashlangan.</div>` }));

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
