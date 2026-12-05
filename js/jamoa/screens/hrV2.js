// Mavr Jamoa — 7-bosqich: J2-HRPenaltyRules, J2-MyPenalties, J2-HRStaff, J2-Salaries, J2-SalesSalary (+ J-Salary),
// J2-Rooms, J2-Institutions va muassasa profili. Desktop bilan bir xil API (/api/v2/*) va qoidalar. Markup kanvasdan.
import { route, store, api, esc, toast, sheet, go, iso } from '../core.js';
import { svg, btn, field, area, select } from '../ui.js';

const MENU = window.MAVR_ROLE_MENU;
const roleKey = () => MENU.roleKeyOf(store.user);
const isHr = () => ['admin', 'hr'].includes(roleKey());
const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const d5 = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}.${m[2]}` : '—'; };
const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const mName = ym => MONTHS[Number(String(ym).slice(5, 7)) - 1] || '';
const payDay = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}da` : '—'; };
const refresh = () => dispatchEvent(new HashChangeEvent('hashchange'));

// ── Kanvas J2 bloklari ──────────────────────────────────────────────────────
const RB = 'box-sizing:content-box;width:44px;height:44px;border-radius:22px;color:#16233B;display:flex;align-items:center;justify-content:center;text-decoration:none;flex-shrink:0';
const bell = `<a href="#/notif" class="g" aria-label="Bildirishnomalar" style="${RB}"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 8a6 6 0 0112 0c0 7 3 9 3 9H3s3-2 3-9"></path><path d="M10.3 21a1.94 1.94 0 003.4 0"></path></svg></a>`;
const backA = `<button type="button" data-back class="g" aria-label="Orqaga" style="${RB};padding:0"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"></path></svg></button>`;
const head = (sub, title, back = false) => `<div style="display:flex;align-items:center;gap:12px">${back ? backA : ''}<div style="flex:1;min-width:0"><div style="font-size:13px;color:#4B5870;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(sub)}</div><div style="font-size:19px;font-weight:700">${esc(title)}</div></div>${bell}</div>`;
const sec = (inner, title = '', st = '') => `<section class="g j2s" style="border-radius:20px;padding:14px;${st}">${title ? `<b class="h" style="font-size:15px">${esc(title)}</b>` : ''}${inner}</section>`;
const row = (l, sub, r, attrs = '') => `<div ${attrs} style="${attrs ? 'cursor:pointer;' : ''}display:flex;justify-content:space-between;align-items:center;gap:10px;min-height:30px;box-sizing:content-box;padding:9px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span>${l}${sub ? `<div style="font-size:11.5px;color:#4A5873">${sub}</div>` : ''}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums">${r}</b></div>`;
const chipsBar = (items, on, key) => `<div style="display:flex;gap:6px;overflow-x:auto;-webkit-mask-image:linear-gradient(90deg,#000 85%,transparent);mask-image:linear-gradient(90deg,#000 85%,transparent)">${items.map(([v, l]) => `<button type="button" data-${key}="${esc(v)}" style="border:0;white-space:nowrap;min-height:40px;padding:7px 12px;border-radius:12px;font-size:12px;font-weight:700;${v === on ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${esc(l)}</button>`).join('')}</div>`;
const tile = (l, v, s) => `<div class="g" style="border-radius:18px;padding:12px"><div style="font-size:11px;font-weight:700;color:#33415C;text-transform:uppercase">${esc(l)}</div><div class="h" style="font-size:20px;font-weight:700">${v}</div><div style="font-size:11.5px;color:#27519F;font-weight:600">${esc(s)}</div></div>`;
const bigBtn = (t, attrs, primary = true) => `<button type="button" ${attrs} style="display:block;width:100%;text-align:center;padding:12px;border:0;border-radius:14px;${primary ? 'background:#27519F;color:#FFFFFF' : 'background:rgba(39,81,159,.1);color:#16233B'};font-weight:700;font-size:13.5px">${esc(t)}</button>`;
const note = t => `<div style="font-size:12px;color:#33415C">${t}</div>`;
const lock = '<span style="font-size:11px;font-weight:700;padding:3px 7px;border-radius:7px;background:rgba(22,35,59,.07);color:#33415C">🔒 faqat admin</span>';
const STYLE = '<style>section.j2s > div:last-child,section.j2s > button:last-child,section.j2s > a:last-child{border-bottom:none!important} .scr{gap:12px}</style>';
const mount = fn => el => { el.querySelector('[data-back]') && (el.querySelector('[data-back]').onclick = () => history.back()); fn && fn(el); };

const ruleSub = r => r.kind === 'late'
  ? (r.id === 'late-first' ? `ish boshidan +5 daq · hamma · ${r.enabled ? 'doim avto' : 'yoqilmagan — rahbar yoqadi'}` : `har biri · hamma · ${r.enabled ? 'doim avto' : 'yoqilmagan — rahbar yoqadi'}`)
  : `${r.mode === 'auto' ? 'Avto' : 'Qoʻlda · sabab + dalil'} · ${esc(r.rolesLabel)}${r.effectiveFrom ? ' · ' + esc(r.effectiveFrom) + 'dan' : ''}`;
const ruleTitle = r => r.id === 'late-first' ? 'Kechikish · oyda 1-chi' : r.id === 'late-next' ? 'Kechikish · keyingilari' : esc(r.title);

// ── J2-HRPenaltyRules ───────────────────────────────────────────────────────
route('/hr/penalty-rules', async () => {
  const [d, disp] = await Promise.all([api('/api/v2/penalty-rules'), isHr() ? api('/api/v2/penalty-disputes').catch(() => ({ items: [] })) : { items: [] }]);
  const html = `${STYLE}${head('Kimga, qancha, nima uchun', 'Jarima qoidalari')}
    ${sec(d.rules.map(r => row(ruleTitle(r), ruleSub(r), r.nextAmount ? `${fmt(r.amount)} / ${fmt(r.nextAmount)}` : fmt(r.amount))).join('') + (d.rules.some(r => r.mode === 'manual') ? '' : row('Boshqa sabab', 'Qoʻlda · sabab + dalil', '—')))}
    ${isHr() ? bigBtn('Yangi qoida', 'data-new') : ''}
    ${disp.items.length ? sec(disp.items.map(x => row(`${esc(x.employeeName || '—')} · ${d5(x.date)}`, esc(x.text), `<button type="button" data-dec="${esc(x.id)}" style="border:0;background:transparent;color:#27519F;font-weight:700">Qaror ›</button>`)).join(''), 'Eʼtirozlar') : ''}
    ${note('Avto jarimani bekor qilish — xodim kartasida, faqat HR/admin, sabab bilan. Uydan ishlash (ruxsat bilan) kechikish hisoblanmaydi.')}`;
  return { html, mount: mount(el => {
    el.querySelector('[data-new]') && (el.querySelector('[data-new]').onclick = () => sheet(`<h3>Yangi qoida</h3>${field('Nomi va sababi', 'id="rt" maxlength="120"')}${field('Qachon qoʻllanadi', 'id="rw" maxlength="300"')}${select('Kimga', [['all', 'Hamma xodimlar'], ...d.roles.map(r => [r.id, r.label])], 'all', 'id="rr"')}<div class="grid2">${field('Summa (birinchi)', 'id="ra" inputmode="numeric"')}${field('Keyingi takror', 'id="rn" inputmode="numeric"')}</div>${select('Turi', [['manual', 'Qoʻlda (sabab + dalil)'], ['auto', 'Avto']], 'manual', 'id="rm"')}${field('Kuchga kirish sanasi', 'id="rf" type="date"')}<div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Saqlash', 'check', 'p', 'data-ok')}</div>`, { onMount: (s, close) => {
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-ok]').onclick = async () => { try { await api('/api/v2/penalty-rules', { method: 'POST', body: { title: s.querySelector('#rt').value, when: s.querySelector('#rw').value, roles: [s.querySelector('#rr').value], firstAmount: s.querySelector('#ra').value.replace(/\D/g, ''), nextAmount: s.querySelector('#rn').value.replace(/\D/g, ''), mode: s.querySelector('#rm').value, effectiveFrom: s.querySelector('#rf').value } }); close(); toast('Qoida qoʻshildi'); refresh(); } catch (e) { toast(e.message, true); } };
    } }));
    el.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => sheet(`<h3>Eʼtiroz bo'yicha qaror</h3>${area('Qaror sababi (majburiy)', 'id="dn" rows="3"')}<div class="grid2">${btn('Rad etish', '', 's', 'data-v="reject"')}${btn('Qabul (bekor)', 'check', 'p', 'data-v="accept"')}</div>`, { onMount: (s, close) => s.querySelectorAll('[data-v]').forEach(v => v.onclick = async () => {
      try { await api(`/api/v2/penalty-disputes/${encodeURIComponent(b.dataset.dec)}/decide`, { method: 'POST', body: { decision: v.dataset.v, note: s.querySelector('#dn').value } }); close(); toast('Qaror saqlandi'); refresh(); } catch (e) { toast(e.message, true); }
    }) }));
  }) };
});

// ── J2-MyPenalties ──────────────────────────────────────────────────────────
route('/my-penalties', async () => {
  const d = await api('/api/v2/my-penalties');
  const list = d.penalties.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
  const open = new Set(d.disputes.filter(x => x.status === 'pending').map(x => x.penaltyId));
  const can = list.filter(p => p.status === 'active' && !open.has(p.id));
  const dsub = p => { const x = d.disputes.find(z => z.penaltyId === p.id); return x ? `eʼtiroz: ${x.status === 'pending' ? 'koʻrib chiqilmoqda' : x.status === 'accepted' ? 'qabul qilindi' : 'rad etildi'}` : (p.status === 'cancelled' ? 'bekor qilingan' : ''); };
  const html = `${STYLE}${head(`Bu oy: ${fmt(d.total)} · ${payDay(d.payDate)} maoshdan`, 'Jarimalarim')}
    ${sec(d.rules.map(r => row(ruleTitle(r), r.kind === 'late' ? `${r.id === 'late-first' ? 'ish boshidan +5 daq keyin' : 'har biri'} · hamma xodimlar · ${r.enabled ? 'Doim avto' : 'Yoqilmagan — rahbar yoqadi'}` : ruleSub(r), fmt(r.amount))).join(''), 'Qoidalar')}
    ${sec(list.map(p => row(`${d5(p.date)} · ${p.kind === 'late' ? 'kechikish' : esc(p.reason || 'jarima')}`, dsub(p), p.status === 'cancelled' ? `<s style="color:#4A5873">${fmt(p.amount)}</s>` : fmt(p.amount), `data-hist="${esc(p.id)}"`)).join('') || row('—', '', ''), 'Mening jarimalarim')}
    ${sec(`<div style="font-size:12.5px;line-height:1.5"><b>@mavriy_bot</b><br>08:50 — «10 daqiqadan keyin ish boshlanadi»<br>Kechiksangiz — «Bu oydagi N-kechikish — summa jarima yozildi»</div>`)}
    ${bigBtn('Eʼtiroz bildirish', 'data-dis', false)}`;
  return { nobar: false, html, mount: mount(el => {
    el.querySelector('[data-dis]') && (el.querySelector('[data-dis]').onclick = () => !can.length ? toast(list.length ? 'Barcha jarimalarga eʼtiroz bildirilgan' : 'Eʼtiroz bildiradigan jarima yoʻq', true) : sheet(`<h3>Eʼtiroz bildirish</h3>${select('Jarima', can.map(p => [p.id, `${d5(p.date)} · ${p.kind === 'late' ? 'kechikish' : p.reason} · ${fmt(p.amount)}`]), can[0].id, 'id="dp"')}${area('Sabab', 'id="dt" rows="4" maxlength="1000"')}<div style="font-size:12px;color:#4A5873">HR yoki admin koʻradi va qaror qiladi</div><div class="grid2">${btn('Bekor qilish', '', 's', 'data-x')}${btn('Yuborish', 'send', 'p', 'data-ok')}</div>`, { onMount: (s, close) => {
      s.querySelector('[data-x]').onclick = close;
      s.querySelector('[data-ok]').onclick = async () => { try { await api(`/api/v2/penalties/${encodeURIComponent(s.querySelector('#dp').value)}/dispute`, { method: 'POST', body: { text: s.querySelector('#dt').value } }); close(); toast('Eʼtiroz yuborildi'); refresh(); } catch (e) { toast(e.message, true); } };
    } }));
    el.querySelectorAll('[data-hist]').forEach(r => r.onclick = () => history_(r.dataset.hist));
  }) };
});
const ACT = { created: 'Yozildi', dispute: 'Eʼtiroz', 'dispute-accepted': 'Eʼtiroz qabul qilindi', 'dispute-rejected': 'Eʼtiroz rad etildi', cancelled: 'Bekor qilindi' };
async function history_(id) {
  try { const d = await api(`/api/v2/penalties/${encodeURIComponent(id)}/history`);
    sheet(`<h3>Jarima tarixi</h3>${d.items.map(x => row(`${esc(ACT[x.action] || x.action)} · ${esc(String(x.at).slice(0, 16).replace('T', ' '))}`, esc(x.note || ''), esc(x.actor || '—'))).join('')}`);
  } catch (e) { toast(e.message, true); }
}

// ── J2-HRStaff ──────────────────────────────────────────────────────────────
const hm = m => m == null ? '—' : `${Math.floor(m / 60)} s ${m % 60} d`;
const ROLE_L = { rop: 'ROP', 'sotuv-menejeri': 'Sotuv menejeri', oqituvchi: 'Oʻqituvchi', 'ingliz-oqituvchi': 'Ingliz tili oʻqituvchisi', yordamchi: 'Yordamchi ustoz', boshqaruvchi: 'Boshqaruvchi', administrator: 'Qabulxona', hr: 'HR menejer', tozalovchi: 'Tozalovchi' };
const RULE_L = { sotuv: 'Sotuv: fix + oʻquvchi + nazorat', ustoz: 'stavka × kelgan/darslar', rop: 'fix + oʻquvchi', rahbar: 'belgilangan', boshqaruvchi: 'belgilangan', qabulxona: 'belgilangan', yordamchi: 'belgilangan', tozalovchi: 'belgilangan' };
route('/hr/staff/:id', async ({ id }) => {
  if (!isHr()) return '/hr/emp/' + id;
  const d = await api('/api/v2/hr/staff/' + encodeURIComponent(id));
  const e = d.employee, t = d.crmTime;
  const adminRow = (l, sub, val, attrs) => row(l, sub, d.can.reveal || d.can.impersonate || d.can.manualFace ? val : lock, attrs);
  const html = `${STYLE}${head(`${ROLE_L[e.role] || e.role || '—'} · ${e.department || '—'}`, e.name, true)}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${tile('CRM vaqti', t ? hm(t.week.desktop + t.week.mobile) : '—', t ? `kompyuter ${hm(t.week.desktop)} / telefon ${hm(t.week.mobile)}` : 'kompyuter / telefon')}${tile('Jarimalar', fmt(d.penalties.total), 'bu oy')}</div>
    ${sec(row('Qoida', '', esc(d.salary ? RULE_L[d.salary.kind] || '—' : '—')) + row('Hisob (shu kungacha)', d.salary?.penalties ? `jarima −${fmt(d.salary.penalties)}` : '', fmt(d.salary?.net)), 'Maosh')}
    ${sec(row('Pasport · karta', 'har ochish tarixga yoziladi', d.can.reveal ? `<span data-sv>${esc([d.sensitive.passport, d.sensitive.card].filter(Boolean).join(' · ') || '—')}</span> <button type="button" data-eye style="border:0;background:transparent;padding:0">👁</button>` : `•••• ${lock}`)
      + row('Kabinetiga kirish', '', d.can.impersonate ? `<button type="button" data-imp style="border:0;background:transparent;color:#27519F;font-weight:700">Kirish ›</button>` : lock)
      + row('Jinsi', 'onlayn ofis odamchasi', d.can.gender ? `<select data-gender aria-label="Jinsi" style="border:0;background:transparent;font:inherit;font-weight:700;color:#27519F"><option value="">kiritilmagan</option><option value="erkak"${e.gender === 'erkak' ? ' selected' : ''}>Erkak</option><option value="ayol"${e.gender === 'ayol' ? ' selected' : ''}>Ayol</option></select>` : esc({ erkak: 'Erkak', ayol: 'Ayol' }[e.gender] || '—'))
      + row('Face ID belgisini qoʻlda qoʻyish', '', d.can.manualFace ? `<button type="button" data-face style="border:0;background:transparent;color:#27519F;font-weight:700">Qoʻyish ›</button>` : lock), 'Faqat admin')}
    ${sec(row('Sessiyalar', `${d.sessions.filter(s => s.mobile).length ? 'telefon' : ''}${d.sessions.some(s => s.mobile) && d.sessions.some(s => !s.mobile) ? ' · ' : ''}${d.sessions.some(s => !s.mobile) ? 'kompyuter' : ''}${d.can?.endSession === false ? '' : ' · tugatish'}`, `${d.sessions.length} ›`, 'data-sess')
      + row('Jarimalar', 'bekor qilish — sabab bilan', `${fmt(d.penalties.total)} ›`, 'data-pens')
      + row('Davomat', d.attendance ? `kechikdi ${d.attendance.late} marta` : '', d.attendance ? `${d.attendance.came}/${d.attendance.workDays} kun` : '—'))}`;
  return { nobar: false, html, mount: mount(el => {
    el.querySelector('[data-eye]') && (el.querySelector('[data-eye]').onclick = async ev => { try {
      const [p, c] = await Promise.all(['passport', 'card'].map(f => api(`/api/v2/hr/staff/${encodeURIComponent(id)}/reveal`, { method: 'POST', body: { field: f } })));
      el.querySelector('[data-sv]').textContent = [p.value, c.value].filter(Boolean).join(' · ') || '—'; ev.currentTarget.remove(); } catch (er) { toast(er.message, true); } });
    el.querySelector('[data-gender]') && (el.querySelector('[data-gender]').onchange = async ev => { try { await api(`/api/v2/hr/staff/${encodeURIComponent(id)}/gender`, { method: 'PUT', body: { gender: ev.target.value } }); toast('Jinsi saqlandi'); } catch (er) { toast(er.message, true); } });
    el.querySelector('[data-imp]') && (el.querySelector('[data-imp]').onclick = async () => (await import('./hrflow.js')).impersonate({ ...e, login: e.login }));
    el.querySelector('[data-face]') && (el.querySelector('[data-face]').onclick = () => sheet(`<h3>Face ID qoʻlda</h3><div class="grid2">${field('Sana', `id="fd" type="date" value="${iso()}"`)}${field('Vaqt', 'id="ft" type="time" value="09:00"')}</div>${select('Turi', [['in', 'Keldi'], ['out', 'Ketdi']], 'in', 'id="fk"')}${field('Sabab (majburiy)', 'id="fn"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, { onMount: (s, close) => { s.querySelector('[data-ok]').onclick = async () => { try { await api('/api/face-attendance/manual', { method: 'POST', body: { employeeId: e.id, date: s.querySelector('#fd').value, time: s.querySelector('#ft').value, kind: s.querySelector('#fk').value, note: s.querySelector('#fn').value } }); close(); toast('Belgi qoʻyildi'); refresh(); } catch (er) { toast(er.message, true); } }; } }));
    el.querySelector('[data-sess]').onclick = () => sheet(`<h3>Sessiyalar</h3>${d.sessions.map(s => row(`${s.mobile ? 'Telefon' : 'Kompyuter'} · ${esc((s.userAgent || '').slice(0, 40))}`, esc(String(s.lastSeen).slice(0, 16).replace('T', ' ')), (d.can?.endSession === false ? '' : `<button type="button" data-end="${esc(s.id)}" style="border:0;background:transparent;color:#B42318;font-weight:700">Tugatish</button>`))).join('') || row('—', '', '')}`, { onMount: (s, close) => s.querySelectorAll('[data-end]').forEach(b => b.onclick = async () => { try { await api(`/api/v2/hr/staff/${encodeURIComponent(id)}/sessions/${encodeURIComponent(b.dataset.end)}`, { method: 'DELETE' }); close(); toast('Sessiya tugatildi'); refresh(); } catch (er) { toast(er.message, true); } }) });
    el.querySelector('[data-pens]').onclick = () => sheet(`<h3>Jarimalar</h3>${d.penalties.items.map(p => row(`${d5(p.date)} · ${p.kind === 'late' ? 'kechikish' : esc(p.reason)}`, p.status === 'cancelled' ? 'bekor qilingan' : '', p.status === 'active' ? `${fmt(p.amount)} <button type="button" data-c="${esc(p.id)}" style="border:0;background:transparent;color:#B42318;font-weight:700">bekor</button>` : `<s>${fmt(p.amount)}</s>`)).join('') || row('—', '', '')}<div id="cx"></div>`, { onMount: (s, close) => s.querySelectorAll('[data-c]').forEach(b => b.onclick = () => {
      s.querySelector('#cx').innerHTML = `${field('Bekor qilish sababi (majburiy)', 'id="cr"')}${btn('Bekor qilish', '', 'p', 'data-ok')}`;
      s.querySelector('#cx [data-ok]').onclick = async () => { try { await api(`/api/penalties/${encodeURIComponent(b.dataset.c)}/cancel`, { method: 'POST', body: { reason: s.querySelector('#cr').value } }); close(); toast('Bekor qilindi'); refresh(); } catch (er) { toast(er.message, true); } };
    }) });
  }) };
});

// ── J2-Salaries / J2-SalesSalary / J-Salary ─────────────────────────────────
const KIND_L = { rahbar: 'Rahbar', boshqaruvchi: 'Boshqaruvchi', qabulxona: 'Qabulxona', yordamchi: 'Yordamchi', tozalovchi: 'Tozalovchi', ustoz: 'Oʻqituvchi', sotuv: 'Sotuv menejeri', rop: 'ROP', '': '—' };
const KIND_CHIP = [['all', 'Hammasi'], ['rop', 'ROP'], ['sotuv', 'Sotuv'], ['ustoz', 'Oʻqituvchi'], ['yordamchi', 'Yordamchi'], ['qabulxona', 'Qabulxona'], ['rahbariyat', 'Rahbariyat'], ['tozalovchi', 'Tozalovchi']];
const cur = () => new Date().toISOString().slice(0, 7);
// ── Maoshlar (desktop D-F3 bilan YAGONA manba: GET /api/v2/salary — serverda hisob, 60 s kesh) ──
const AVG = 'linear-gradient(135deg,#3568C4,#5EC8F2)';
const av = (r, size = 40) => `<div class="av" aria-hidden="true" style="width:${size}px;height:${size}px;flex-shrink:0;border-radius:50%;display:grid;place-items:center;overflow:hidden;color:#fff;font-weight:700;font-size:${Math.floor(size / 3)}px;background:${AVG}">${r.avatar ? `<img src="${esc(r.avatar)}" alt="" loading="lazy" style="width:100%;height:100%;object-fit:cover" data-i="${esc(String(r.name || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase())}" onerror="this.replaceWith(this.dataset.i)">` : esc(String(r.name || '?').split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase())}</div>`;
const money = n => n == null ? '' : fmt(n);
// Kanvas (D-F3 / J2-Salaries) tartibi va yorliqlari — faqat koʻrinish; summalar serverdan oʻzgarishsiz
export const SAL_ORDER = ['rop', 'sotuv', 'ustoz', 'yordamchi', 'qabulxona', 'tozalovchi', 'boshqaruvchi', 'rahbar'];
export const salSort = rows => rows.map((r, i) => [r, i]).sort((a, b) => ((SAL_ORDER.indexOf(a[0].kind) + 1 || 99) - (SAL_ORDER.indexOf(b[0].kind) + 1 || 99)) || a[1] - b[1]).map(x => x[0]);
const KIND_CV = { rahbar: 'Rahbar (admin)', qabulxona: 'Qabulxona administratori' };
export const salKind = r => KIND_CV[r.kind] || r.kindLabel || KIND_L[r.kind] || r.role;
export const salRule = r => String(r.rule || '').replace(/^([\d ]+) fiks$/, '$1 standart');
export async function salaryList(q, base = '/salaries', { finance = false } = {}) {
  const k = q.k || 'all';
  const d = await api('/api/v2/salary?month=' + cur()).catch(e => ({ error: e.message }));
  const ts26 = d.scope === 'all' ? await api('/api/twosix/activation/missing').catch(() => null) : null;
  if (d.error) return { html: `${STYLE}${head('Maoshlar', 'Maoshlar')}${sec(row(esc(d.error), '', ''))}`, mount: mount() };
  const rows = salSort(d.rows.filter(r => k === 'all' || r.kind === k || (k === 'rahbariyat' && ['rahbar', 'boshqaruvchi'].includes(r.kind))));
  const T = d.totals || {};
  const line = r => `<button type="button" data-emp="${esc(r.id)}" style="all:unset;box-sizing:content-box;cursor:pointer;display:flex;align-items:center;gap:10px;width:100%;min-height:56px;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07)">${av(r)}
    <span style="flex:1;min-width:0"><b style="display:block;font-size:14px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.name)}</b><span style="display:block;font-size:11.5px;color:#4A5873;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(salKind(r))} · ${esc(salRule(r))}</span>${r.missing?.length ? `<span style="display:block;font-size:11.5px;color:#9A3412;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(r.missing[0])}</span>` : ''}</span>
    <span style="text-align:right;white-space:nowrap"><b style="font-size:14px;font-variant-numeric:tabular-nums">${r.hidden ? '<span style="color:#4A5873;font-size:12px">Tez orada</span>' : r.net == null ? '<span style="color:#9A3412;font-size:12px">hisoblanmadi</span>' : money(r.net)}</b>${r.forecast != null && r.forecast !== r.net ? `<span style="display:block;font-size:11px;color:#27519F">prognoz ${money(r.forecast)}</span>` : ''}</span></button>`;
  const scopeL = { all: 'Hamma xodim', team: 'Siz va jamoangiz', self: 'Faqat siz' }[d.scope] || '';
  const Mon = (m => m ? m[0].toUpperCase() + m.slice(1) : '')(mName(d.month));
  const fChip = (v, l, on, key) => `<button type="button" class="fzc" data-${key}="${esc(v)}" role="tab" aria-selected="${on}" style="white-space:nowrap;padding:8px 12px;border-radius:12px;font-size:12.5px;font-weight:700;${on ? 'background:#16233B;color:#FFFFFF' : 'background:rgba(255,255,255,.7);color:#33415C'}">${esc(l)}</button>`;
  const fChips = (items, on, key) => `<div role="tablist" style="display:flex;gap:6px;flex-wrap:wrap">${items.map(([v, l]) => fChip(v, l, v === on, key)).join('')}</div>`;
  const sub = `${scopeL} · beriladi ${payDay(d.payDate).replace(/da$/, '')}`;
  const top = finance ? `${head(sub, 'Moliya')}${fChips([['sum', 'Umumiy'], ['exp', 'Xarajatlar'], ['sal', 'Maoshlar'], ['kpi', 'KPI']], 'sal', 't')}` : head(sub, 'Maoshlar');
  const mini = (v, l) => `<div style="padding:8px 10px;border-radius:12px;background:rgba(255,255,255,.10)"><b style="display:block;font-size:14px;white-space:nowrap">${v}</b><span style="font-size:11px;opacity:.85">${esc(l)}</span></div>`;
  const html = `${STYLE}<style>.fzc{position:relative;border:0;cursor:pointer;font-family:inherit}.fzc::after{content:"";position:absolute;inset:-6px 0}</style>${top}
    <div class="gd rise" style="border-radius:22px;padding:16px 16px 14px;color:#FFFFFF"><span style="font-size:12px;opacity:.85">${esc(Mon)} · maosh fondi (shu daqiqada)</span><div class="h" style="font-size:30px;font-weight:700;margin-top:2px">${fmt(T.fund)} <span style="font-size:15px;opacity:.8">soʻm</span></div><div style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:12px">${mini(fmt(T.forecast), 'oy oxiri prognozi')}${mini(T.count || 0, 'xodim')}${mini(T.missing || 0, 'hisoblanmagan')}</div></div>
    ${d.unlinked ? sec(row(esc(d.unlinked), '', '')) : ''}
    ${d.scope === 'all' ? fChips(KIND_CHIP, k, 'k') : ''}
    ${sec(rows.map(line).join('') || row('—', 'Bu boʻlimda xodim yoʻq', ''), '', 'padding:12px 14px')}
    ${ts26?.count ? `<a href="#/twosix-dates" class="g" style="display:flex;align-items:center;gap:10px;border-radius:16px;padding:12px 14px;background:rgba(180,83,9,.08);color:#9A3412;font-weight:600;font-size:13px"><span style="flex:1">${ts26.count} ta 2+6 oʻquvchida faollashish sanasi yoʻq</span><b style="color:#27519F">Kiritish ›</b></a>` : ''}
    ${(d.notes || []).map(n => `<div style="font-size:12px;color:#9A3412">${esc(n)}</div>`).join('')}
    <div style="font-size:12px;color:#4A5873;line-height:1.45">Qatorni bosing — batafsil hisob. Hammasi oy oxirida hisoblanadi, ${esc(payDay(d.payDate))} beriladi.${d.lateEnabled ? ' Kechikish jarimasi yoqilgan — ayriladi.' : ''} Desktop D-F3-Salaries bilan bitta manba.</div>`;
  return { html, mount: mount(el => {
    el.querySelectorAll('[data-k]').forEach(b => b.onclick = () => go(`${base}${base.includes('?') ? '&' : '?'}k=${b.dataset.k}`, true));
    el.querySelectorAll('[data-emp]').forEach(b => b.onclick = () => go('/salaries/' + encodeURIComponent(b.dataset.emp)));
  }) };
}
route('/salaries', ({ q }) => salaryList(q));
route('/salaries/:id', async ({ id }) => {
  const d = await api('/api/v2/salary?month=' + cur()).catch(e => ({ error: e.message }));
  const r = (d.rows || []).find(x => String(x.id) === String(id));
  if (!r) return { nobar: true, html: `${STYLE}${head('Maosh', 'Xodim', true)}${sec(row(esc(d.error || 'Xodim topilmadi yoki koʻrishga ruxsat yoʻq'), '', ''))}`, mount: mount() };
  const adm = roleKey() === 'admin';
  // Kanvas J2-SalaryDetail: bo'lim 12px 14px, qator 30px, nol summa — kulrang, manfiy — qizil
  const fsec = (title, inner) => `<section class="g j2s" style="border-radius:20px;padding:12px 14px"><div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px"><b class="h" style="font-size:15px">${esc(title)}</b></div>${inner}</section>`;
  const fr = (l, sub, v, color = '#16233B') => `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;box-sizing:content-box;min-height:30px;padding:8px 0;border-bottom:1px solid rgba(22,35,59,.07);font-size:13px"><span style="min-width:0">${l}${sub ? `<div style="font-size:11.5px;color:#4A5873">${sub}</div>` : ''}</span><b style="text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums;color:${color}">${v}</b></div>`;
  const amtColor = v => v == null ? '#16233B' : v < 0 ? '#B42318' : v === 0 ? '#4A5873' : '#16233B';
  const items = (r.items || []).map(i => fr(esc(i.label), '', `${i.amount < 0 ? '−' : ''}${fmt(Math.abs(i.amount))}`, amtColor(i.amount))).join('');
  const stu = (r.students || []).map(s => fr(esc(s.name || s.studentId), esc([s.type, s.group, s.note].filter(Boolean).join(' · ')), s.amount == null ? '—' : fmt(s.amount), s.amount === 0 ? '#4A5873' : '#16233B')).join('');
  const stuTitle = r.kind === 'sotuv' ? 'Oʻquvchilar (80 000 / 2+6 ulushi)' : r.kind === 'rop' ? 'Jamoa oʻquvchilari' : 'Oʻquvchilar × davomat';
  const pay = payDay(d.payDate).replace(/da$/, '');
  const html = `${STYLE}${head(`${salKind(r)} · ${mName(d.month)}`, r.name, true).replace(bell, '')}
    <div class="gd rise" style="border-radius:22px;padding:16px;color:#FFFFFF;display:flex;gap:12px;align-items:center">${av(r, 52).replace('border-radius:50%;', 'border-radius:50%;box-shadow:0 0 0 2px #FFFFFF;')}<div style="flex:1;min-width:0"><span style="font-size:12px;opacity:.85">Shu daqiqada</span><div class="h" style="font-size:28px;font-weight:700">${r.hidden ? 'Tez orada' : r.net == null ? '—' : fmt(r.net)} <span style="font-size:14px;opacity:.8">soʻm</span></div>${r.forecast != null ? `<div style="font-size:12.5px;opacity:.9">Oy oxiri prognozi: <b>${fmt(r.forecast)}</b> · beriladi ${esc(pay)}</div>` : ''}</div></div>
    ${fsec('Qoida', fr('Qoida', esc(salRule(r) || '—'), '') + (r.team?.length ? fr('Jamoa', esc(r.team.join(', ')), r.team.length) : ''))}
    ${r.missing?.length ? fsec('Yetishmayotgan maʼlumot', r.missing.map(m => `<div style="padding:8px 10px;margin-top:6px;border-radius:12px;background:rgba(180,83,9,.08);color:#9A3412;font-size:13px;line-height:1.4">${esc(m)}</div>`).join('')) : ''}
    ${items ? fsec('Tarkibi', items + `<div style="display:flex;justify-content:space-between;padding:9px 0 0;font-size:13.5px;font-weight:700"><span>Jami</span><b>${r.net == null ? '—' : fmt(r.net)}</b></div>`) : ''}
    ${stu ? fsec(stuTitle, stu) : ''}
    ${adm && r.kind === 'ustoz' ? btn(r.breakdown?.rate ? `Stavka: ${fmt(r.breakdown.rate)} — oʻzgartirish` : 'Stavka belgilash', 'coin', 's', 'data-rate') : ''}
    ${adm && r.kind === 'rop' ? btn('ROP qoidasini oʻzgartirish', 'coin', 's', 'data-rop') : ''}`;
  return { nobar: true, html, mount: mount(el => {
    const num = v => Number(String(v || '').replace(/\D/g, ''));
    el.querySelector('[data-rate]') && (el.querySelector('[data-rate]').onclick = () => sheet(`<h3>Stavka · ${esc(r.name)}</h3><div style="font-size:13px;color:#4A5873;margin-bottom:6px">Bir oʻquvchi uchun oyiga (soʻm)</div>${field('Stavka', `id="rt" inputmode="numeric" value="${r.breakdown?.rate || ''}"`)}${btn('Saqlash', 'check', 'p', 'data-ok')}`, { onMount: (s2, close) => {
      s2.querySelector('[data-ok]').onclick = async () => { try { await api('/api/v2/salary/teacher-rate', { method: 'PUT', body: { employeeId: r.id, rate: num(s2.querySelector('#rt').value) } }); close(); toast('Stavka saqlandi'); refresh(); } catch (e) { toast(e.message, true); } };
    } }));
    el.querySelector('[data-rop]') && (el.querySelector('[data-rop]').onclick = () => { const ru = r.breakdown?.rule || {};
      sheet(`<h3>ROP qoidasi · ${esc(r.name)}</h3>${field('Fiks (soʻm)', `id="rf" inputmode="numeric" value="${ru.fix ?? ''}"`)}${field('Har oʻquvchi uchun (soʻm)', `id="rp" inputmode="numeric" value="${ru.perStudent ?? ''}"`)}${field('Necha qoldirishgacha toʻliq', `id="rm" inputmode="numeric" value="${ru.maxMissed ?? 0}"`)}${btn('Saqlash', 'check', 'p', 'data-ok')}`, { onMount: (s2, close) => {
        s2.querySelector('[data-ok]').onclick = async () => { try { await api('/api/v2/salary/rop-rule', { method: 'PUT', body: { employeeId: r.id, rule: { fix: num(s2.querySelector('#rf').value), perStudent: num(s2.querySelector('#rp').value), fromMonth: 1, maxMissed: num(s2.querySelector('#rm').value) } } }); close(); toast('Qoida saqlandi'); refresh(); } catch (e) { toast(e.message, true); } };
      } }); });
  }) };
});
route('/salary', async () => {
  if (isHr()) return '/salaries';
  const d = await api('/api/v2/salary?month=' + cur());
  const r = d.rows.find(x => x.id === d.me) || d.rows[0];
  const b = r?.breakdown || {};
  const sales = r?.kind === 'sotuv';
  const penL = row('Jarimalar', '', r?.penalties ? `−${fmt(r.penalties)}` : '0');
  const total = `<div style="display:flex;justify-content:space-between;padding:9px 0;font-size:13px;font-weight:700"><span>Jami</span><b>${fmt(r?.net)}</b></div>`;
  const body = !r ? row('Hisob', esc(d.unlinked || 'akkauntingiz HR xodimiga biriktirilmagan'), '—')
    : sales ? row('Fix', '', `${fmt(b.fix)}`) + row('Yangi oʻquvchilar', '', fmt(b.perStudent)) + row('2+6 ushlab qolish', '2-oy 50 000 · 3–8-oy 20 000/oy · Face ID darslariga qarab; oyda 7 darsdan kam — 0', fmt(b.retention)) + row('Yigʻilgan eski qarzlar', 'yigʻilgan oyga', fmt(b.oldDebt)) + row('Top bonus', '≥30 sotuv ichida eng katta aylanma', fmt(b.top)) + penL + total
    : r.kind === 'ustoz' ? row('Stavka', 'stavka × oʻquvchi × kelgan / oydagi darslar', b.rate ? fmt(b.rate) : '—') + row('Hisoblangan', '', fmt(r.gross)) + penL + total
    : r.kind === 'rop' ? row('Fix', '', fmt(b.fix)) + row('Oʻquvchilar', b.counted != null ? `${b.counted} ta` : '', fmt(b.perStudent)) + penL + total
    : row('Belgilangan oylik', '', fmt(r.gross)) + penL + total;
  // Toʻlovlar tarixi — oldingi 2 oy hisobi (keyingi oyning 1-sanasida beriladi)
  const prevM = k => { const [y, m] = d.month.split('-').map(Number); const t = new Date(Date.UTC(y, m - 1 - k, 1)); return t.toISOString().slice(0, 7); };
  const hist = (await Promise.all([1, 2].map(k => api('/api/v2/salary?month=' + prevM(k)).catch(() => null)))).map(x => x && { ...x, rows: [x.rows.find(y => y.id === x.me) || x.rows[0]].filter(Boolean) }).filter(x => x?.rows?.[0]?.net != null);
  const histHtml = hist.map(x => row(`${mName(x.month)[0]?.toUpperCase()}${mName(x.month).slice(1)} maoshi`, payDay(x.payDate), fmt(x.rows[0].net))).join('') || row('—', 'hali toʻlov yoʻq', '');
  const html = `${STYLE}${head(`${mName(d.month)[0]?.toUpperCase()}${mName(d.month).slice(1)} · ${payDay(d.payDate)} beriladi`, 'Maoshim')}
    ${sales ? `<div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${tile('Aylanma', fmt(b.turnover), '≥ 6 mln → fix 1 mln')}${tile('Yangi oʻquvchi', b.newStudents ?? '—', '× 80 000')}</div>` : ''}
    ${sec(body, 'Hisob')}
    ${r ? `<a href="#/salaries/${encodeURIComponent(r.id)}" style="display:flex;align-items:center;justify-content:center;min-height:44px;border-radius:14px;font-weight:700;font-size:13.5px" class="g">Batafsil hisob ›</a>` : ''}
    ${sec(histHtml, 'Toʻlovlar tarixi')}`;
  return { html, mount: mount() };
});

// ── J2-Rooms ────────────────────────────────────────────────────────────────
route('/rooms', async ({ q }) => {
  const d = await api('/api/v2/rooms');
  const wd = Number(q.d) || ((new Date().getDay() + 6) % 7 + 1);
  const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  const busy = (room, slot) => d.groups.filter(g => g.roomId && (g.roomId === room.id || `room-${g.roomId}` === room.id) && g.timeStart && g.weekdays.includes(wd) && toMin(g.timeStart) < toMin(slot) + 90 && toMin(slot) < toMin(g.timeStart) + g.duration);
  const cell = (r, s) => { const gs = busy(r, s); const st = gs.length > 1 ? 'background:rgba(180,35,24,.14);color:#B42318' : gs.length ? 'background:#27519F;color:#FFFFFF' : 'background:rgba(21,128,61,.12);color:#15803D';
    return `<span title="${esc(gs.map(g => g.name + (g.telegramLink ? ' ✈️' : '')).join(', ') || 'boʻsh')}" style="flex:1;text-align:center;padding:6px 0;border-radius:9px;font-size:10.5px;font-weight:700;${st}">${s}</span>`; };
  const html = `<div style="display:grid;grid-template-columns:minmax(0,1fr);gap:12px;align-content:start">${head(`${wd === ((new Date().getDay() + 6) % 7 + 1) ? 'Bugun' : ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'][wd]} · ${d.slots.length} slot × ${d.rooms.length} sinf xonasi`, 'Xonalar', true)}
    <div style="display:flex;gap:14px;font-size:12px;color:#33415C"><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:#27519F"></i> band</span><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:rgba(21,128,61,.35)"></i> boʻsh</span></div>
    <section class="g" style="border-radius:20px;padding:8px 14px">${d.rooms.map((r, i) => `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;${i < d.rooms.length - 1 ? 'border-bottom:1px solid rgba(22,35,59,.07)' : ''}"><b style="width:52px;flex-shrink:0;font-size:13px">${esc(r.name)}</b><div style="flex:1;display:flex;gap:4px">${d.slots.map(s => cell(r, s)).join('')}</div></div>`).join('')}</section>
    ${d.conflicts.length ? `<div style="font-size:12px;color:#B42318">⚠ Toʻqnashuv: ${[...new Map(d.conflicts.map(c => [[c.a, c.b].sort().join('|'), c])).values()].map(c => esc(`${c.a} ↔ ${c.b}`)).join(', ')}</div>` : ''}
    <div style="font-size:12px;color:#33415C">Bron va guruh faqat sinf xonalariga · 17 — Domwork · 3, 6, 13, 14 — ofislar</div></div>
`;
  // Hafta kuni — sarlavhadagi kichik matn bosilganda tanlanadi (kanvasda ekranda alohida qator yo'q)
  return { nobar: false, html, mount: mount(el => { const sub = el.querySelector('.scr div[style*="font-size:13px"]') || el.querySelector('.scr'); if (!sub) return; sub.style.cursor = 'pointer'; sub.setAttribute('role', 'button'); sub.title = 'Hafta kunini tanlash';
    sub.onclick = () => sheet(`<h3>Hafta kuni</h3>${[[1, 'Dushanba'], [2, 'Seshanba'], [3, 'Chorshanba'], [4, 'Payshanba'], [5, 'Juma'], [6, 'Shanba']].map(([v, l]) => `<button type="button" class="opt ${v === wd ? 'on' : ''}" data-d="${v}">${l}</button>`).join('')}`, { onMount: (s2, c) => s2.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { c(); go('/rooms?d=' + b.dataset.d, true); }) }); }) };
});

// ── J2-Institutions va profil ───────────────────────────────────────────────
route('/institutions', async ({ q }) => {
  const t = q.t || 'all';
  const d = await api('/api/v2/institutions');
  const items = d.items.filter(i => t === 'all' || i.type === t);
  const range = ty => { const x = d.types.find(z => z.id === ty); return x ? `${x.label} · ${x.min}–${x.max}-${x.unit}` : ty; };
  const showSchool = t === 'all' || t === 'maktab';
  const html = `${STYLE}${head(`${d.types.length} turdagi muassasa`, 'Muassasalar', true)}${chipsBar([['all', 'Hammasi'], ...d.types.map(x => [x.id, x.label])], t, 't')}
    ${items.map(i => sec(row(esc(i.name), range(i.type), `${i.leads || '—'} lid <span style='color:#9AA6BD'>›</span>`, `data-i="${esc(i.id)}"`))).join('')}
    ${showSchool ? sec(row('Maktablar katalogi', range('maktab'), `${d.schoolsInCatalog || '—'} <span style='color:#9AA6BD'>›</span>`, 'data-cat')) : ''}
    ${!items.length && !showSchool ? sec(row('—', '', '')) : ''}
    ${['admin', 'rop', 'sotuv'].includes(roleKey()) ? bigBtn('Muassasa qoʻshish', 'data-add', false) : ''}`;
  return { html, mount: mount(el => {
    el.querySelectorAll('[data-t]').forEach(b => b.onclick = () => go('/institutions?t=' + b.dataset.t, true));
    el.querySelectorAll('[data-i]').forEach(r => r.onclick = () => go('/institutions/' + encodeURIComponent(r.dataset.i)));
    el.querySelector('[data-cat]') && (el.querySelector('[data-cat]').onclick = () => go('/schools'));
    el.querySelector('[data-add]') && (el.querySelector('[data-add]').onclick = () => sheet(`<h3>Muassasa qoʻshish</h3>${select('Turi', d.types.filter(x => x.id !== 'maktab').map(x => [x.id, x.label]), 'texnikum', 'id="it"')}${field('Nomi', 'id="in"')}${btn('Saqlash', 'check', 'p', 'data-ok')}`, { onMount: (s, close) => { s.querySelector('[data-ok]').onclick = async () => { try { await api('/api/v2/institutions', { method: 'POST', body: { type: s.querySelector('#it').value, name: s.querySelector('#in').value } }); close(); toast('Qoʻshildi'); refresh(); } catch (e) { toast(e.message, true); } }; } }));
  }) };
});
route('/institutions/:id', async ({ id }) => {
  const d = await api('/api/v2/institutions/' + encodeURIComponent(id));
  const html = `${STYLE}${head(`${d.typeLabel} · ${d.grades}`, d.name, true)}
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${tile('Lidlar', d.counts.leads || '—', '2+6 jadvalidan')}${tile('Toʻlov qildi', d.counts.tolov || '—', d.counts.leads ? Math.round(d.counts.tolov / d.counts.leads * 100) + '%' : '—')}</div>
    ${sec(d.leads.map(l => row(esc(l.name), `${esc(l.stageLabel)} · ${esc(l.manager)}`, esc(l.group))).join('') || row('—', '', ''), 'Oʻquvchilar')}
    ${sec(row('Direktor', '', esc(d.note || '—')) + row('Masʼul shaxs', '', esc(d.contact || '—')) + row('Telefon', '', esc(d.phone || '—')), 'Aloqa')}`;
  return { nobar: true, html, mount: mount() };
});

// ── J2-FaceId26 ───────────────────────────────────────────────────────────
route('/twosix/face', async () => {
  const d = await api('/api/twosix/faceid/students');
  const lessons = d.items.find(x => x.monthLessons != null)?.monthLessons;
  const html = `${STYLE}${head(`${mName(d.month).replace(/^./, c => c.toUpperCase())} · ${lessons ?? '—'} dars (kalendardan) · 2+6 platforma`, 'Face ID · 2+6', true)}
    ${sec(d.items.map(x => row(esc(x.name), `subsidiya ${fmt(x.subsidy)} · 70% belgisi${x.risk ? ' · <span style="color:#B42318">xavf</span>' : ''}`, `${x.faceLessons ?? '—'}/${x.monthLessons ?? '—'} (kalendardan) · ${x.faceLessons != null && x.monthLessons ? Math.round(x.faceLessons / x.monthLessons * 100) + '%' : '—'}`)).join('') || row('—', '', ''), 'Mening oʻquvchilarim')}
    ${d.canMark ? bigBtn('Platformadan belgilash', 'data-plat') : ''}
    ${sec('<div style="font-size:12.5px;color:#33415C">Face ID darslari lc.2plus6.uz platformasidan olinadi (API yoʻq): platformada koʻrib shu yerda belgilang yoki jadvalni yopishtiring — manba «2+6 platforma», kim va qachon tarixga yoziladi. Subsidiya = narx × Face ID darslar / oydagi darslar. 1–2-oy davomati 70% dan past boʻlsa 3-oydan subsidiya toʻxtaydi.</div>')}`;
  return { html, mount: mount(el => { el.querySelector('[data-plat]') && (el.querySelector('[data-plat]').onclick = () => platformSheet(d.items)); }) };
});

// ── J2-FaceId26: «Platformadan belgilash» (lc.2plus6.uz — API yo'q) ─────────
export function platformSheet(students = []) {
  sheet(`<h3>Platformadan belgilash</h3><div style="font-size:12.5px;color:#4A5873">lc.2plus6.uz da koʻrgan dars kunlaringizni belgilang. Manba «2+6 platforma», kim va qachon — tarixga yoziladi.</div>
    <div class="seg" role="tablist"><button type="button" class="on" data-m="one">Bitta oʻquvchi</button><button type="button" data-m="bulk">Jadval (import)</button></div>
    <div data-one>${students.length ? select('Oʻquvchi', students.map(s => [s.studentId, s.name]), students[0].studentId, 'id="ps"') : field('Oʻquvchi ID', 'id="ps"')}${field('Sanalar (vergul bilan: 2026-12-01, 03.12.2026)', 'id="pd"')}</div>
    <div data-bulk style="display:none">${area('Platformadan nusxalangan jadval (ism, sana)', 'id="pt" rows="6" placeholder="Haydarov Nasibillo, 01.12.2026"')}</div>
    <div id="pr" style="font-size:12.5px"></div>
    <div class="grid2">${btn('Tekshirish', '', 's', 'data-dry')}${btn('Yozish', 'check', 'p', 'data-ok')}</div>`, { onMount: (s, close) => {
    let mode = 'one';
    s.querySelectorAll('[data-m]').forEach(b => b.onclick = () => { mode = b.dataset.m; s.querySelectorAll('[data-m]').forEach(x => x.classList.toggle('on', x === b)); s.querySelector('[data-one]').style.display = mode === 'one' ? '' : 'none'; s.querySelector('[data-bulk]').style.display = mode === 'bulk' ? '' : 'none'; s.querySelector('[data-dry]').style.display = mode === 'bulk' ? '' : 'none'; });
    s.querySelector('[data-dry]').style.display = 'none';
    const run = async dryRun => { try {
      if (mode === 'one') { const r = await api('/api/twosix/faceid/platform', { method: 'POST', body: { studentId: s.querySelector('#ps').value, dates: s.querySelector('#pd').value.split(/[,\s]+/).filter(Boolean) } }); toast(`Yozildi: ${r.added}${r.existed ? ` · oldin bor: ${r.existed}` : ''}`); close(); refresh(); return; }
      const r = await api('/api/twosix/faceid/platform-import', { method: 'POST', body: { text: s.querySelector('#pt').value, dryRun } });
      s.querySelector('#pr').innerHTML = `Mos: <b>${r.matched}</b>${dryRun ? '' : ` · yozildi ${r.added} · oldin bor ${r.existed}`}${r.unmatched.length ? `<div style="color:#B42318;margin-top:4px">Mos kelmadi (${r.unmatched.length}):<br>${r.unmatched.slice(0, 30).map(u => esc(`${u.line} — ${u.reason}`)).join('<br>')}</div>` : ''}`;
      if (!dryRun) { toast(`Yozildi: ${r.added} · mos: ${r.matched}${r.unmatched.length ? ` · mos kelmadi: ${r.unmatched.length}` : ''}`, r.unmatched.length > 0); if (!r.unmatched.length) refresh(); }
    } catch (e) { toast(e.message, true); } };
    s.querySelector('[data-dry]').onclick = () => run(true);
    s.querySelector('[data-ok]').onclick = () => run(false);
  } });
}
window.MAVR_PLATFORM_SHEET = platformSheet;
void svg;
