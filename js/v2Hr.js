// Mavr CRM V2 — desktop, 7-bosqich: HR · Jarima qoidalari (D-H3b), Jarimalarim (D-P3), Xodim kartochkasi (D-H8),
// Muassasa profili (D-S9b). Markup va uslublar kanvasdan to'g'ridan-to'g'ri ko'chirilgan. Real ma'lumot yo'q joyda «—».
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const toast = m => window.showMiniToast?.(m);
    const d5 = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${m[3]}.${m[2]}` : '—'; };
    const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const monthName = ym => MONTHS[Number(String(ym).slice(5, 7)) - 1] || '';
    const payDay = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}da` : '—'; };

    // ── Kanvas bloklari ──────────────────────────────────────────────────────
    const TAB_A = 'height:36px;padding:0 14px;border-radius:12px;display:flex;align-items:center;gap:6px;font-size:13.5px;';
    const tabs = (items, on) => `<div class="g" role="tablist" style="display:flex;gap:4px;padding:5px;border-radius:16px;align-self:flex-start;flex-wrap:wrap">${items.map(([id, l]) => `<a href="#" role="tab" data-v2tab="${id}" aria-selected="${id === on}" style="${TAB_A}${id === on ? 'font-weight:700;background:#16233B;color:#FFFFFF' : 'font-weight:500;color:#33415C'}">${esc(l)}</a>`).join('')}</div>`;
    const sect = (title, inner, right = '', st = '') => `<section class="g" style="border-radius:24px;padding:20px 22px;${st}"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:10px"><h2 class="h" style="margin:0;font-size:18px">${esc(title)}</h2>${right}</div>${inner}</section>`;
    const kv = (l, r) => `<div style="display:flex;justify-content:space-between;padding:9px 0;border-top:1px solid rgba(22,35,59,.07);font-size:13.5px"><span>${l}</span><b>${r}</b></div>`;
    const kv2 = (l, r) => `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid rgba(22,35,59,.07);font-size:13px"><span style="color:#4A5873">${l}</span><b style="text-align:right">${r}</b></div>`;
    const TAG = { green: 'background:rgba(21,128,61,0.10);color:#15803D', grey: 'background:rgba(22,35,59,0.06);color:#33415C', blue: 'background:rgba(39,81,159,0.10);color:#1D3E7D', red: 'background:rgba(180,35,24,0.10);color:#B42318', amber: 'background:rgba(180,83,9,0.10);color:#9A3412' };
    const tag = (t, c = 'grey') => `<span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;${TAG[c]};white-space:nowrap">${esc(t)}</span>`;
    const TH = 'padding:12px 14px;text-align:left;position:sticky;top:0;background:rgba(244,247,253,0.96)';
    const table = (heads, rows, pad = '4px 6px') => `<section class="g" style="border-radius:24px;padding:${pad}"><table style="width:100%;border-collapse:collapse;font-size:13.5px"><thead><tr style="font-size:11.5px;color:#4A5873;text-transform:uppercase;letter-spacing:.04em">${heads.map(h => `<th scope="col" style="${TH}">${h}</th>`).join('')}</tr></thead><tbody>${rows.join('') || `<tr style="border-top:1px solid rgba(22,35,59,0.07);height:48px"><td colspan="${heads.length}" style="padding:8px 14px;color:#4A5873">—</td></tr>`}</tbody></table></section>`;
    const tr = cells => `<tr style="border-top:1px solid rgba(22,35,59,0.07);height:48px">${cells.map(c => `<td style="padding:8px 14px;text-align:left">${c}</td>`).join('')}</tr>`;
    const kpi = (l, v, s, bad) => `<div class="g rise" style="position:relative;border-radius:22px;padding:18px 20px;display:flex;flex-direction:column;gap:6px;min-width:0;overflow:hidden"><span style="font-size:12px;font-weight:600;color:#4A5873;text-transform:uppercase;letter-spacing:.04em;padding-right:56px">${esc(l)}</span><span class="h" style="font-size:28px;font-weight:700;color:#16233B">${v}</span><span style="font-size:12.5px;color:${bad ? '#B42318' : '#27519F'};font-weight:600">${s}</span></div>`;
    const ddBtn = (l, attr) => `<button type="button" class="g" ${attr} style="height:40px;padding:0 14px;border-radius:13px;font-size:13.5px;font-weight:600;color:#16233B;display:flex;align-items:center;gap:6px">${esc(l)}<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg></button>`;
    const primary = (l, attr, plus = true) => `<button type="button" ${attr} style="height:44px;padding:0 18px;border-radius:14px;border:0;background:#27519F;color:#FFFFFF;font-weight:700;font-size:14px;display:flex;align-items:center;gap:8px;box-shadow:0 8px 18px rgba(39,81,159,0.28)">${plus ? '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>' : '<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>'}${esc(l)}</button>`;
    const ghost = (l, attr) => `<button type="button" class="g" ${attr} style="height:44px;padding:0 16px;border-radius:14px;font-weight:600;font-size:14px;color:#16233B;display:flex;align-items:center;gap:8px">${esc(l)}</button>`;

    // Oddiy modal (oyna) — forma uchun
    function modal(title, body, onOk, okLabel = 'Saqlash') {
        const bg = document.createElement('div');
        bg.style.cssText = 'position:fixed;inset:0;z-index:1300;background:rgba(22,35,59,.28);display:flex;align-items:center;justify-content:center';
        bg.innerHTML = `<div class="g" role="dialog" aria-label="${esc(title)}" style="width:460px;max-width:92vw;max-height:88vh;overflow:auto;border-radius:24px;padding:22px;background:rgba(255,255,255,.97)!important;display:flex;flex-direction:column;gap:12px">
            <h2 class="h" style="margin:0;font-size:19px">${esc(title)}</h2>${body}
            <div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="g" data-x style="height:40px;padding:0 16px;border-radius:13px;font-weight:600">Bekor qilish</button>${onOk ? `<button type="button" data-ok style="height:40px;padding:0 18px;border-radius:13px;border:0;background:#27519F;color:#fff;font-weight:700">${esc(okLabel)}</button>` : ''}</div></div>`;
        document.body.appendChild(bg);
        const close = () => bg.remove();
        bg.querySelector('[data-x]').onclick = close;
        bg.onclick = e => { if (e.target === bg) close(); };
        const ok = bg.querySelector('[data-ok]');
        if (ok) ok.onclick = async () => { ok.disabled = true; try { await onOk(bg, close); } catch (e) { toast(e.message); } finally { ok.disabled = false; } };
        return bg;
    }
    const inp = (label, attr) => `<label style="display:grid;gap:4px;font-size:12.5px;font-weight:600;color:#4A5873">${esc(label)}<input class="g v2-input" ${attr} style="min-width:0;width:100%;height:40px;box-sizing:border-box"></label>`;

    // ── D-H3b: HR · jarima qoidalari ─────────────────────────────────────────
    const S = { role: '', mode: '' };
    const HR_TABS = [['xodimlar', 'Xodimlar'], ['davomat', 'Davomat'], ['jarimalar', 'Jarimalar'], ['rules', 'Jarima qoidalari'], ['ruxsatlar', 'Taʼtillar']];
    const ROLE_LIST = 'sotuv, ROP, ustoz, yordamchi, qabulxona, boshqaruvchi, tozalovchi';
    async function penaltyRules(el) {
        shell().setTitle('HR · jarima qoidalari', 'Bitta roʻyxat: kimga, qancha, nima uchun · xodim kabinetida ham shu roʻyxat koʻrinadi');
        const [d, disputes] = await Promise.all([api('/api/v2/penalty-rules'), api('/api/v2/penalty-disputes').catch(() => ({ items: [] }))]);
        const rules = d.rules.filter(r => (!S.role || r.roles.includes('all') || r.roles.includes(S.role)) && (!S.mode || r.mode === S.mode));
        const who = r => r.roles.includes('all') ? `Hamma xodimlar (${ROLE_LIST})` : esc(r.rolesLabel);
        const amount = r => r.kind === 'custom' && r.nextAmount ? `${fmt(r.amount)} / ${fmt(r.nextAmount)}` : fmt(r.amount);
        const roleL = S.role ? (d.roles.find(x => x.id === S.role)?.label || S.role) : 'hammasi';
        el.innerHTML = `<div class="v2-page" style="display:flex;flex-direction:column;gap:14px">
            ${tabs(HR_TABS, 'rules')}
            <div style="display:flex;gap:8px">${ddBtn('Rol: ' + roleL, 'data-role')}${ddBtn('Turi: ' + (S.mode === 'auto' ? 'avto' : S.mode === 'manual' ? 'qoʻlda' : 'hammasi'), 'data-mode')}<span style="flex:1"></span>${primary('Yangi qoida', 'data-new')}</div>
            ${table(['Qoida', 'Qachon', 'Kimga', 'Summa', 'Turi'], rules.map(r => tr([`<b>${esc(r.title)}</b>${r.effectiveFrom ? `<div style="font-size:11.5px;color:#4A5873">kuchga kirish: ${esc(r.effectiveFrom)}</div>` : ''}`, esc(r.when), who(r), `<b>${amount(r)}</b>`, (r.kind === 'late' ? (r.enabled ? tag('Doim avto', 'green') : tag('Yoqilmagan — rahbar yoqadi', 'amber')) : tag(r.mode === 'auto' ? 'Avto' : 'Qoʻlda', r.mode === 'auto' ? 'green' : 'grey'))])))}
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
                ${sect('Qoida qoʻshish', kv('Nomi va sababi', 'majburiy') + kv('Kimga', 'rollar tanlanadi') + kv('Summa', 'birinchi / keyingi takror') + kv('Turi', 'Avto (tizim oʻzi) yoki Qoʻlda (sabab + dalil)') + kv('Kuchga kirish sanasi', 'xodimlarga bot orqali eʼlon'))}
                ${sect('Avto jarima qanday ishlaydi', `<div style="font-size:13.5px;line-height:1.7;color:#33415C">Inson omilisiz: Face ID vaqti ish jadvali bilan solishtiriladi → jarima oʻzi yoziladi → xodimga bot xabari va kabinetida yozuv → oy oxirida maoshdan ayriladi. Bekor qilish faqat HR/admin, sabab bilan, tarixga yoziladi.${d.lateEnabled ? '' : '<br><b style="color:#9A3412">Holat: Yoqilmagan — rahbar yoqadi. Oʻchiq paytda kechikish jarimasi yozilmaydi va maoshga kirmaydi.</b>'} Uydan ishlash (ruxsat bilan) kechikish hisoblanmaydi.</div>`)}
            </div>${disputes.items.length ? table(['Eʼtiroz', 'Jarima', 'Xodim matni', 'Qaror'], disputes.items.map(x => tr([`<b>${esc(x.employeeName || '—')}</b><div style="font-size:11.5px;color:#4A5873">${esc(String(x.createdAt).slice(0, 10))}</div>`, `${d5(x.date)} · ${x.kind === 'late' ? 'kechikish' : esc(x.reason)} · <b>${fmt(x.amount)}</b>`, esc(x.text), `<button type="button" data-dec="${esc(x.id)}" data-v="accept" style="border:0;background:transparent;color:#15803D;font-weight:700;cursor:pointer">Qabul</button> <button type="button" data-dec="${esc(x.id)}" data-v="reject" style="border:0;background:transparent;color:#B42318;font-weight:700;cursor:pointer">Rad</button>`]))) : ''}</div>`;
        el.querySelectorAll('[data-dec]').forEach(b => b.onclick = () => modal(b.dataset.v === 'accept' ? 'Eʼtirozni qabul qilish (jarima bekor qilinadi)' : 'Eʼtirozni rad etish', inp('Qaror sababi (majburiy)', 'id="dn" maxlength="300"'), async (m, close) => {
            await api(`/api/v2/penalty-disputes/${encodeURIComponent(b.dataset.dec)}/decide`, { method: 'POST', body: JSON.stringify({ decision: b.dataset.v, note: m.querySelector('#dn').value }) });
            close(); toast('Qaror saqlandi'); penaltyRules(el);
        }));
        el.querySelectorAll('[data-v2tab]').forEach(a => a.onclick = e => { e.preventDefault(); const t = a.dataset.v2tab; if (t !== 'rules') window.switchTab('hr', { hrSection: t }); });
        el.querySelector('[data-role]').onclick = () => { const ids = ['', ...d.roles.map(r => r.id)]; S.role = ids[(ids.indexOf(S.role) + 1) % ids.length]; penaltyRules(el); };
        el.querySelector('[data-mode]').onclick = () => { const ids = ['', 'auto', 'manual']; S.mode = ids[(ids.indexOf(S.mode) + 1) % 3]; penaltyRules(el); };
        el.querySelector('[data-new]').onclick = () => modal('Yangi qoida', `${inp('Nomi va sababi', 'id="rt" maxlength="120"')}${inp('Qachon qoʻllanadi', 'id="rw" maxlength="300"')}
            <div style="font-size:12.5px;font-weight:600;color:#4A5873">Kimga</div><div style="display:flex;flex-wrap:wrap;gap:6px"><label style="font-size:13px"><input type="checkbox" value="all" data-rr checked> Hamma</label>${d.roles.map(r => `<label style="font-size:13px"><input type="checkbox" value="${r.id}" data-rr> ${esc(r.label)}</label>`).join('')}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${inp('Summa (birinchi)', 'id="ra" inputmode="numeric"')}${inp('Keyingi takror (ixtiyoriy)', 'id="rn" inputmode="numeric"')}</div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><label style="display:grid;gap:4px;font-size:12.5px;font-weight:600;color:#4A5873">Turi<select class="g v2-input" id="rm" style="height:40px"><option value="manual">Qoʻlda (sabab + dalil)</option><option value="auto">Avto</option></select></label>${inp('Kuchga kirish sanasi', 'id="rf" type="date"')}</div>`, async (m, close) => {
            const roles = [...m.querySelectorAll('[data-rr]:checked')].map(x => x.value);
            await api('/api/v2/penalty-rules', { method: 'POST', body: JSON.stringify({ title: m.querySelector('#rt').value, when: m.querySelector('#rw').value, roles, firstAmount: m.querySelector('#ra').value.replace(/\D/g, ''), nextAmount: m.querySelector('#rn').value.replace(/\D/g, ''), mode: m.querySelector('#rm').value, effectiveFrom: m.querySelector('#rf').value }) });
            close(); toast('Qoida qoʻshildi'); penaltyRules(el);
        });
    }

    // ── D-P3: Jarimalarim ────────────────────────────────────────────────────
    async function myPenalties(el) {
        shell().setTitle('Jarimalarim', 'Qaysi holatda qancha jarima · oy oxirida maoshdan ayriladi');
        const d = await api('/api/v2/my-penalties');
        const open = new Set(d.disputes.filter(x => x.status === 'pending').map(x => x.penaltyId));
        const disp = p => { const x = d.disputes.find(z => z.penaltyId === p.id); return x ? `<div style="font-size:11.5px;color:${x.status === 'rejected' ? '#B42318' : x.status === 'accepted' ? '#15803D' : '#9A3412'}">eʼtiroz: ${x.status === 'pending' ? 'koʻrib chiqilmoqda' : x.status === 'accepted' ? 'qabul qilindi' : 'rad etildi'}${x.decisionNote ? ' · ' + esc(x.decisionNote) : ''}</div>` : ''; };
        const list = d.penalties.slice().sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const lateN = new Map(); list.filter(p => p.kind === 'late' && p.status === 'active').forEach((p, i) => lateN.set(p.id, i + 1));
        const reason = p => p.kind === 'late' ? `Kechikish${p.minutes ? ` ${p.minutes} daq` : ''}${lateN.get(p.id) ? ` · oyda ${lateN.get(p.id)}-chi` : ''}` : esc(p.reason || 'Jarima');
        const rows = list.map(p => `<tr style="border-top:1px solid rgba(22,35,59,0.07);height:48px"><td style="padding:8px 14px">${d5(p.date)}</td><td style="padding:8px 14px">${reason(p)}${p.status === 'cancelled' ? ' · <span style="color:#4A5873">bekor qilingan</span>' : ''}${disp(p)}</td><td style="padding:8px 14px;${p.status === 'cancelled' ? 'text-decoration:line-through;color:#4A5873' : ''}">${fmt(p.amount)}</td><td style="padding:8px 6px">${p.status === 'active' && !open.has(p.id) ? `<button type="button" data-dis="${esc(p.id)}" style="border:0;background:transparent;color:#27519F;font-weight:700;font-size:12.5px;cursor:pointer">Eʼtiroz</button>` : ''}</td></tr>`);
        el.innerHTML = `<div class="v2-page" style="display:flex;flex-direction:column;gap:14px">
            ${tabs([['profile', 'Profil'], ['davomat', 'Davomat'], ['salary', 'Maoshim'], ['pen', 'Jarimalarim']], 'pen')}
            <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">${kpi('Bu oy jarima', fmt(d.total), `${d.lateCount || 0} ta kechikish`)}${kpi('Keyingi kechikish', d.nextLate == null ? '—' : fmt(d.nextLate), d.nextLate == null ? 'Yoqilmagan — rahbar yoqadi' : 'oy oxirigacha')}${kpi('Maoshdan ayriladi', payDay(d.payDate), monthName(d.month) + ' jarimalari')}</div>
            <div style="display:grid;grid-template-columns:1.5fr 1.1fr;gap:14px;align-items:start">
                <section class="g" style="border-radius:24px;padding:16px 14px 20px"><h2 class="h" style="margin:0 0 12px;font-size:18px">Jarima qoidalari (sizga tegishli)</h2><table style="width:100%;border-collapse:collapse;font-size:13.5px"><thead><tr style="font-size:11.5px;color:#4A5873;text-transform:uppercase;letter-spacing:.04em"><th style="${TH}">Qoida</th><th style="${TH}">Summa</th><th style="${TH}">Turi</th></tr></thead><tbody>${d.rules.map(r => `<tr style="border-top:1px solid rgba(22,35,59,0.07);height:48px"><td style="padding:8px 14px"><b>${esc(r.title)}</b><div style="font-size:11.5px;color:#4A5873">${esc(r.when)}</div></td><td style="padding:8px 14px">${fmt(r.amount)}</td><td style="padding:8px 14px">${tag(r.mode === 'auto' ? 'Avto' : 'Qoʻlda', r.mode === 'auto' ? 'green' : 'grey')}</td></tr>`).join('')}</tbody></table></section>
                <div style="display:grid;gap:14px"><section class="g" style="border-radius:24px;padding:16px 14px"><h2 class="h" style="margin:0 0 12px;font-size:18px">Mening jarimalarim</h2><table style="width:100%;border-collapse:collapse;font-size:13.5px"><thead><tr style="font-size:11.5px;color:#4A5873;text-transform:uppercase;letter-spacing:.04em"><th style="${TH}">Sana</th><th style="${TH}">Sabab</th><th style="${TH}">Summa</th><th style="${TH};width:60px"></th></tr></thead><tbody>${rows.join('') || `<tr style="border-top:1px solid rgba(22,35,59,0.07);height:48px"><td colspan="4" style="padding:8px 14px;color:#4A5873">—</td></tr>`}</tbody></table></section>
                <section style="border-radius:24px;padding:16px 14px;background:#fff;box-shadow:0 10px 30px rgba(22,35,59,0.08);max-width:358px;font-size:13.5px;line-height:1.6"><b>@mavriy_bot</b><br>Kechiksangiz bot shu zahoti xabar beradi: «Bu oydagi N-kechikish — summa jarima yozildi».<div style="font-size:12px;color:#4A5873;margin-top:6px">08:50 da eslatma ham keladi: «10 daqiqadan keyin ish boshlanadi»</div></section></div>
            </div></div>`;
        el.querySelectorAll('[data-v2tab]').forEach(a => a.onclick = e => { e.preventDefault(); const t = a.dataset.v2tab; if (t === 'pen') return; if (t === 'salary') return window.switchTab('profile', { profileSection: 'salary' }); window.switchTab('profile'); });
        el.querySelectorAll('[data-dis]').forEach(b => b.onclick = () => disputeModal(b.dataset.dis, () => myPenalties(el)));
    }
    function disputeModal(id, done) {
        modal('Eʼtiroz bildirish', `<div style="font-size:13px;color:#4A5873">Eʼtirozni HR yoki admin koʻradi va qaror qiladi. Qabul qilinsa jarima bekor qilinadi.</div><label style="display:grid;gap:4px;font-size:12.5px;font-weight:600;color:#4A5873">Sabab<textarea id="dt" class="g v2-input" rows="4" maxlength="1000" style="min-width:0;width:100%;box-sizing:border-box;padding:10px"></textarea></label>`, async (m, close) => {
            await api(`/api/v2/penalties/${encodeURIComponent(id)}/dispute`, { method: 'POST', body: JSON.stringify({ text: m.querySelector('#dt').value }) });
            close(); toast('Eʼtiroz yuborildi'); done();
        }, 'Yuborish');
    }

    // ── D-H8: Xodim kartochkasi ──────────────────────────────────────────────
    const hm = min => min == null ? '—' : `${Math.floor(min / 60)} s ${min % 60} d`;
    const ROLE_L = { rop: 'ROP', 'sotuv-menejeri': 'Sotuv menejeri', oqituvchi: 'Oʻqituvchi', 'ingliz-oqituvchi': 'Ingliz tili oʻqituvchisi', 'rus-oqituvchi': 'Rus tili oʻqituvchisi', yordamchi: 'Yordamchi ustoz', boshqaruvchi: 'Boshqaruvchi', administrator: 'Qabulxona', hr: 'HR menejer', tozalovchi: 'Tozalovchi' };
    const browser = ua => /jamoa/i.test(ua) ? 'Jamoa App' : /edg\//i.test(ua) ? 'Edge' : /chrome|crios/i.test(ua) ? 'Chrome' : /firefox/i.test(ua) ? 'Firefox' : /safari/i.test(ua) ? 'Safari' : 'Brauzer';
    const os = ua => /iphone/i.test(ua) ? 'iPhone' : /android/i.test(ua) ? 'Android' : /windows/i.test(ua) ? 'Windows' : /mac os/i.test(ua) ? 'Mac' : /linux/i.test(ua) ? 'Linux' : 'Qurilma';
    function salaryLines(s) {
        if (!s) return kv2('Qoida', '—') + kv2('Hisob (shu kungacha)', '—');
        const b = s.breakdown || {};
        let lines = '';
        if (s.kind === 'sotuv') lines = kv2(`Fiks (oborot ${fmt(b.turnover)} / 6 mln)`, `${fmt(b.fix)} / 1 000 000`) + kv2(`Yangi oʻquvchilar · ${b.newStudents ?? 0} ta`, fmt(b.perStudent)) + kv2('Oʻquvchilar nazorati (2–8-oy)', fmt(b.retention)) + kv2('Bonus', b.top ? fmt(b.top) : '—');
        else if (s.kind === 'ustoz') lines = kv2('Stavka', b.rate ? `${fmt(b.rate)} × ${b.students} oʻquvchi` : 'belgilanmagan') + kv2('Kelgan/oydagi darslar', fmt(s.gross));
        else if (s.kind === 'rop') lines = b.rule ? kv2('Fiks', fmt(b.fix)) + kv2(`${b.counted} oʻquvchi × ${fmt(b.rule.perStudent)}`, fmt(b.perStudent)) : kv2('ROP qoidasi', 'Qoida kiritilmagan');
        else lines = kv2('Belgilangan oylik', fmt(b.fix ?? s.gross));
        return lines + kv2('Jarimalar', s.penalties ? `− ${fmt(s.penalties)}` : '—') + `<div style="display:flex;justify-content:space-between;padding:10px 0;border-top:2px solid #16233B;font-size:16px;font-weight:800"><span>Jami · ${payDay(s.payDate).replace(/da$/, 'da')}</span><span>${fmt(s.net)}</span></div>`;
    }
    async function staff(el, id) {
        shell().setTitle('Xodim kartochkasi', 'Kartochka bosilganda: maosh, vaqt, davomat, jarimalar, shaxsiy maʻlumotlar');
        const d = await api('/api/v2/hr/staff/' + encodeURIComponent(id));
        const e = d.employee, t = d.crmTime, a = d.attendance, mn = monthName(d.month);
        const max = t ? Math.max(1, ...t.days.map(x => x.desktop + x.mobile)) : 1;
        const bars = ['Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'].map((l, i) => { const x = t?.days[i] || { desktop: 0, mobile: 0 }; return `<div style="display:grid;gap:4px;justify-items:center;font-size:11px;color:#4A5873"><div style="display:flex;flex-direction:column-reverse;height:130px;width:26px;gap:2px"><div style="height:${Math.round(x.desktop / max * 126)}px;border-radius:6px;background:#27519F"></div><div style="height:${Math.round(x.mobile / max * 126)}px;border-radius:6px;background:#60A5FA"></div></div>${l}</div>`; }).join('');
        const live = d.sessions.filter(s => Date.now() - new Date(s.lastSeen).getTime() < 15 * 60000);
        const sens = (k, label) => kv2(label, d.sensitive[k] == null ? '—' : `<span data-sv="${k}">${esc(d.sensitive[k])}</span>${d.can.reveal ? ` <button type="button" data-eye="${k}" aria-label="Ochish" style="border:0;background:transparent;cursor:pointer;padding:0">👁</button>` : ''}`);
        const pen = d.penalties.items.slice(0, 8).map(p => `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid rgba(22,35,59,.07);font-size:13px"><span style="color:#4A5873">${d5(p.date)} · ${p.kind === 'late' ? `kechikish${p.minutes ? ' ' + p.minutes + ' daq' : ''}` : esc(p.reason)}${p.status === 'cancelled' ? ' · bekor' : ''}</span><span style="display:flex;gap:8px;align-items:center"><b style="${p.status === 'cancelled' ? 'text-decoration:line-through;color:#4A5873' : ''}">${fmt(p.amount)}</b><button type="button" data-hist="${esc(p.id)}" style="border:0;background:transparent;color:#27519F;font-size:12px;font-weight:700;cursor:pointer">tarix</button>${p.status === 'active' ? `<button type="button" data-cancel="${esc(p.id)}" style="border:0;background:transparent;color:#B42318;font-size:12px;font-weight:700;cursor:pointer">bekor</button>` : ''}</span></div>`).join('');
        el.innerHTML = `<div class="v2-page" style="display:flex;flex-direction:column;gap:14px">
            <section class="g" style="border-radius:26px;padding:22px;display:flex;gap:20px;align-items:center">
                <div style="position:relative">${(() => { const u = e.avatar || window.MavrShell?.avatarUrl?.(e.id) || window.MavrShell?.avatarUrl?.(e.name); return u ? `<img src="${esc(u)}" alt="" style="width:96px;height:96px;border-radius:48px;object-fit:cover;flex-shrink:0;box-shadow:0 0 0 2px #FFFFFF">` : `<div style="width:96px;height:96px;border-radius:48px;flex-shrink:0;box-shadow:0 0 0 2px #FFFFFF;background:linear-gradient(135deg,#3568C4,#27519F);color:#fff;display:flex;align-items:center;justify-content:center;font-size:30px;font-weight:700">${esc((e.name || '?').split(/\s+/).map(x => x[0]).slice(0, 2).join('').toUpperCase())}</div>`; })()}${live.length ? '<i style="position:absolute;right:4px;bottom:4px;width:18px;height:18px;border-radius:50%;background:#22C55E;border:3px solid #FFFFFF"></i>' : ''}</div>
                <div style="flex:1;display:grid;gap:6px"><h2 class="h" style="margin:0;font-size:26px">${esc(e.name)}</h2>
                    <div style="display:flex;gap:6px;flex-wrap:wrap">${tag(ROLE_L[e.role] || e.role || '—', 'blue')}${e.department ? tag(e.department) : ''}${live.length ? tag('● onlayn', 'green') : ''}${a?.avgIn ? tag('Face ID · ' + a.avgIn, 'green') : ''}</div>
                    <span style="font-size:13px;color:#4A5873">Ishga kirgan: ${esc(e.startDate || '—')} · ${esc(e.phone || '—')}${e.login ? ' · ' + esc(e.login) : ''}</span></div>
                <div style="display:grid;gap:8px">${primary('Maosh hisobi', 'data-sal', false)}${(() => { const emp = (window.getHrEmployees?.() || []).find(x => x.id === e.id); return emp && window.hrCanTouchEmployee?.(emp) && typeof window.openEditEmployeeModal === 'function' ? ghost('Tahrirlash', 'data-edit-emp') : ''; })()}${d.can.impersonate ? ghost('Kabinetiga kirish', 'data-imp') : ''}${d.can.manualFace ? ghost('Face ID qoʻlda', 'data-face') : ''}</div>
            </section>
            <div style="display:grid;grid-template-columns:repeat(5,1fr);gap:14px">${kpi('Maosh (jonli)', d.salary?.hidden ? 'Tez orada' : fmt(d.salary?.gross), mn)}${kpi('Jarimalar', fmt(d.penalties.total), `${d.penalties.count} ta · ${mn}`, d.penalties.total > 0)}${kpi('Keldi (Face ID)', a ? `${a.came}/${a.workDays}` : '—', 'kun')}${kpi('CRM vaqti · bugun', t ? hm(t.today.desktop + t.today.mobile) : '—', 'kompyuter / telefon')}${kpi('Sessiyalar', String(d.sessions.length), live.length ? `${live.length} ta faol` : 'faol yoʻq')}</div>
            <div style="display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:14px">
                ${sect('CRMʻda vaqt · hafta', `<div style="display:flex;gap:14px;align-items:end">${bars}</div>${kv2('Bugun', t ? `${hm(t.today.desktop + t.today.mobile)} · kompyuter ${hm(t.today.desktop)} · telefon ${hm(t.today.mobile)}` : '—')}${kv2('Faol sessiyalar', live.map(s => `${browser(s.userAgent)} · ${os(s.userAgent)}`).join(' · ') || '—')}${kv2('Hafta jami', t ? `kompyuter ${hm(t.week.desktop)} · telefon ${hm(t.week.mobile)}` : '—')}`, '<span style="font-size:12px;color:#4A5873"><b style="color:#27519F">■</b> kompyuter <b style="color:#60A5FA">■</b> telefon</span>')}
                ${sect(`Maosh · ${mn} (jonli)`, d.salary?.hidden ? '<div style="padding:10px 0;color:#4A5873;font-weight:600">Tez orada</div>' : salaryLines(d.salary))}
                ${sect(`Davomat · ${mn}`, kv2('Keldi (Face ID)', a ? `${a.came}/${a.workDays} kun` : '—') + kv2('Kechikdi', a ? `${a.late} marta · jami ${a.lateMinutes} daq` : '—') + kv2('Ruxsat / kasal', a ? `${a.leave} kun` : '—') + kv2('Oʻrtacha kelish · ketish', a ? `${a.avgIn || '—'} · ${a.avgOut || '—'}` : '—'))}
            </div>
            <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px">
                ${sect('Jarimalar va sessiyalar', (pen || kv2('Bu oy jarima', '—')) + `<div style="font-size:13px;font-weight:800;margin:12px 0 2px">Sessiyalar</div>` + (d.sessions.slice(0, 6).map(s => `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid rgba(22,35,59,.07);font-size:13px"><span style="color:#4A5873">${browser(s.userAgent)} · ${os(s.userAgent)} · ${esc(String(s.lastSeen).slice(0, 16).replace('T', ' '))}</span>${d.can?.endSession === false ? '' : `<button type="button" data-end="${esc(s.id)}" style="border:0;background:transparent;color:#B42318;font-size:12px;font-weight:700;cursor:pointer">tugatish</button>`}</div>`).join('') || kv2('Sessiya', '—')))}
                ${sect('Shaxsiy maʻlumotlar', kv2('Jinsi', d.can.gender ? `<select data-gender aria-label="Jinsi" class="v2-input" style="height:30px;border-radius:10px;border:1px solid rgba(22,35,59,.12);padding:0 8px;font:inherit;font-size:13px"><option value="">— kiritilmagan</option><option value="erkak"${e.gender === 'erkak' ? ' selected' : ''}>Erkak</option><option value="ayol"${e.gender === 'ayol' ? ' selected' : ''}>Ayol</option></select>` : esc({ erkak: 'Erkak', ayol: 'Ayol' }[e.gender] || '—')) + kv2('Tugʻilgan sana', esc(e.birthDate || '—')) + kv2('Manzil', esc(e.address || '—')) + sens('passport', 'Pasport') + sens('pinfl', 'JSHSHIR') + sens('card', 'Plastik karta (maosh uchun)') + `<div style="font-size:11.5px;color:#4A5873;margin-top:6px">👁 ochilsa tarixga yoziladi${d.can.reveal ? '' : ' · ochish faqat admin'}</div>` + (d.reveals.length ? `<div style="font-size:11.5px;color:#4A5873;margin-top:4px">${d.reveals.slice(0, 5).map(r => `${esc(r.actor)} · ${esc(r.field)} · ${esc(String(r.at).slice(0, 16).replace('T', ' '))}`).join('<br>')}</div>` : ''), '<span style="font-size:12px;color:#4A5873">faqat HR va rahbar</span>')}
            </div></div>`;
        const re = () => staff(el, id);
        el.querySelector('[data-sal]').onclick = () => window.switchTab('v2page', { v2page: 'salary' });
        el.querySelector('[data-edit-emp]') && (el.querySelector('[data-edit-emp]').onclick = () => window.openEditEmployeeModal(e.id));
        el.querySelector('[data-imp]') && (el.querySelector('[data-imp]').onclick = () => window.startImpersonation(e.login));
        el.querySelector('[data-face]') && (el.querySelector('[data-face]').onclick = () => modal('Face ID belgisini qoʻlda qoʻyish', `${inp('Sana', `id="fd" type="date" value="${window.tkIso()}"`)}${inp('Vaqt', 'id="ft" type="time" value="09:00"')}<label style="display:grid;gap:4px;font-size:12.5px;font-weight:600;color:#4A5873">Turi<select id="fk" class="g v2-input" style="height:40px"><option value="in">Keldi</option><option value="out">Ketdi</option></select></label>${inp('Sabab (majburiy)', 'id="fn"')}`, async (m, close) => {
            await api('/api/face-attendance/manual', { method: 'POST', body: JSON.stringify({ employeeId: e.id, date: m.querySelector('#fd').value, time: m.querySelector('#ft').value, kind: m.querySelector('#fk').value, note: m.querySelector('#fn').value }) });
            close(); toast('Belgi qoʻyildi'); re();
        }));
        el.querySelectorAll('[data-eye]').forEach(b => b.onclick = async () => {
            try { const r = await api(`/api/v2/hr/staff/${encodeURIComponent(e.id)}/reveal`, { method: 'POST', body: JSON.stringify({ field: b.dataset.eye }) }); el.querySelector(`[data-sv="${b.dataset.eye}"]`).textContent = r.value || '—'; b.remove(); }
            catch (err) { toast(err.message); }
        });
        el.querySelectorAll('[data-end]').forEach(b => b.onclick = async () => { try { await api(`/api/v2/hr/staff/${encodeURIComponent(e.id)}/sessions/${encodeURIComponent(b.dataset.end)}`, { method: 'DELETE' }); toast('Sessiya tugatildi'); re(); } catch (err) { toast(err.message); } });
        el.querySelector('[data-gender]') && (el.querySelector('[data-gender]').onchange = async ev => {
            try { await api(`/api/v2/hr/staff/${encodeURIComponent(e.id)}/gender`, { method: 'PUT', body: JSON.stringify({ gender: ev.target.value }) }); toast('Jinsi saqlandi'); } catch (err) { toast(err.message); }
        });
        el.querySelectorAll('[data-hist]').forEach(b => b.onclick = () => penaltyHistory(b.dataset.hist));
        el.querySelectorAll('[data-cancel]').forEach(b => b.onclick = () => modal('Jarimani bekor qilish', `<div style="font-size:13px;color:#4A5873">Avto jarimani faqat HR/admin bekor qiladi. Sabab tarixga yoziladi.</div>${inp('Sabab (majburiy)', 'id="cr" maxlength="300"')}`, async (m, close) => {
            await api(`/api/penalties/${encodeURIComponent(b.dataset.cancel)}/cancel`, { method: 'POST', body: JSON.stringify({ reason: m.querySelector('#cr').value }) });
            close(); toast('Bekor qilindi'); re();
        }, 'Bekor qilish'));
    }
    const ACT = { created: 'Yozildi', dispute: 'Eʼtiroz', 'dispute-accepted': 'Eʼtiroz qabul qilindi', 'dispute-rejected': 'Eʼtiroz rad etildi', cancelled: 'Bekor qilindi' };
    async function penaltyHistory(id) {
        const d = await api(`/api/v2/penalties/${encodeURIComponent(id)}/history`);
        modal('Jarima tarixi', d.items.map(x => kv2(`${esc(ACT[x.action] || x.action)} · ${esc(String(x.at).slice(0, 16).replace('T', ' '))}`, `${esc(x.actor || '—')}${x.note ? '<div style="font-weight:400;color:#4A5873">' + esc(x.note) + '</div>' : ''}`)).join(''));
    }

    // ── D-S9b: Muassasa profili ──────────────────────────────────────────────
    async function school(el, id) {
        const d = await api('/api/v2/institutions/' + encodeURIComponent(id));
        const unit = (d.gradeList[0] || '').split('-')[1] || '';
        shell().setTitle(d.name, [d.typeLabel, d.region, `${unit === 'kurs' ? 'kurslar' : 'sinflar'} ${d.grades.replace(/-(sinf|kurs)$/, '')}`].filter(Boolean).join(' · '));
        const stTag = l => tag(l.stageLabel, l.stage === 'tolov' ? 'green' : l.stage === 'bekor' ? 'red' : l.stage === 'tasdiqlandi' ? 'blue' : 'grey');
        const salesTabs = shell().salesTabs();
        const pct = d.counts.leads ? Math.round(d.counts.tolov / d.counts.leads * 100) + '%' : '—';
        el.innerHTML = `<div class="v2-page" style="display:flex;flex-direction:column;gap:14px">
            ${salesTabs.length > 1 ? tabs(salesTabs.map(x => [x, window.MAVR_ROLE_MENU.ITEMS[x].label]), 'schools') : ''}
            <div style="display:grid;grid-template-columns:repeat(4,1fr);gap:14px">${kpi('Lidlar', d.counts.leads || '—', '2+6 jadvalidan')}${kpi('Toʻlov qildi', d.counts.tolov || '—', pct)}${kpi('Tasdiqlandi', d.counts.tasdiqlandi || '—', 'toʻlov kutilmoqda')}${kpi('Bekor', d.counts.bekor || '—', 'sababi bilan', true)}</div>
            <div style="display:grid;grid-template-columns:1.6fr 1fr;gap:14px;align-items:start">
                ${table(['Oʻquvchi', 'Holat', 'Menejer', 'Guruh'], d.leads.map(l => tr([`<b>${esc(l.name)}</b>`, stTag(l), esc(l.manager), esc(l.group)])))}
                ${sect('Aloqa', kv('Direktor', esc(d.note || '—')) + kv('Masʼul shaxs', esc(d.contact || '—')) + kv('Telefon', esc(d.phone || '—')) + kv(d.typeLabel === 'Maktab' ? 'Sinflar' : 'Kurslar', esc(d.gradeList.map(g => g.replace(/-(sinf|kurs)$/, '')).join(', ') + (d.gradeList[0] ? '-' + d.gradeList[0].split('-')[1] : ''))) + `<button type="button" data-edit style="margin-top:8px;align-self:flex-start;height:36px;padding:0 14px;border-radius:12px;border:0;background:rgba(39,81,159,.1);font-weight:700;font-size:13px;color:#16233B;cursor:pointer">Tahrirlash</button>`, '', 'display:flex;flex-direction:column')}
            </div></div>`;
        el.querySelectorAll('[data-v2tab]').forEach(a => a.onclick = ev => { ev.preventDefault(); shell().go(a.dataset.v2tab); });
        el.querySelector('[data-edit]').onclick = () => modal('Aloqa', `${inp('Direktor', `id="sn" value="${esc(d.note)}"`)}${inp('Masʼul shaxs', `id="sc" value="${esc(d.contact)}"`)}${inp('Telefon', `id="sp" value="${esc(d.phone)}"`)}${inp('Hudud', `id="sr" value="${esc(d.region)}"`)}`, async (m, close) => {
            await api('/api/v2/institutions/' + encodeURIComponent(id), { method: 'PUT', body: JSON.stringify({ note: m.querySelector('#sn').value, contact: m.querySelector('#sc').value, phone: m.querySelector('#sp').value, region: m.querySelector('#sr').value }) });
            close(); school(el, id);
        });
    }

    window.V2HR = { penaltyRules, myPenalties, staff, school, penaltyHistory, disputeModal, modal };
})();
