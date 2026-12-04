// Mavr CRM V2 — desktop: Maoshlar (D-F3, 5-bosqich), Xonalar (D-J2-Rooms) va Muassasalar (D-S9, 6-bosqich).
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const S = { month: (window.tkIso ? window.tkIso() : new Date().toISOString()).slice(0, 7) };

    function detail(r) {
        const b = r.breakdown || {};
        if (r.kind === 'ustoz') return b.rate ? `${fmt(b.rate)} × ${b.students} oʻquvchi × kelgan/oydagi darslar` : 'stavka belgilanmagan';
        if (r.kind === 'sotuv') return `fix ${fmt(b.fix)} (aylanma ${fmt(b.turnover)}) · yangi ${b.newStudents} → ${fmt(b.perStudent)}${b.lateRemainders ? ` · qoldiq ${b.lateRemainders}` : ''} · ushlab qolish ${fmt(b.retention)}${b.top ? ' · top-bonus ' + fmt(b.top) : ''}`;
        if (r.kind === 'rop') return b.rule ? `fix ${fmt(b.fix)} + ${b.counted} × ${fmt(b.rule.perStudent)}` : 'Qoida kiritilmagan';
        return b.fix ? 'belgilangan oylik' : '—';
    }

    // D-F3: Moliya · maoshlar — kanvas markupi (Moliya tablari, 4 KPI, rol filtrlari, Qoidalar, avatarlar)
    const MON_L = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const ROLE_L = { rop: 'ROP', sotuv: 'Sotuv menejeri', ustoz: 'Oʻqituvchi', yordamchi: 'Yordamchi ustoz', qabulxona: 'Qabulxona administratori', tozalovchi: 'Tozalovchi', boshqaruvchi: 'Boshqaruvchi', rahbar: 'Rahbar (admin)' };
    const ORDER = ['rop', 'sotuv', 'ustoz', 'yordamchi', 'qabulxona', 'tozalovchi', 'boshqaruvchi', 'rahbar'];
    const FILTERS = [['all', 'Hammasi'], ['rop', 'ROP'], ['sotuv', 'Sotuv'], ['ustoz', 'Oʻqituvchi'], ['yordamchi', 'Yordamchi'], ['qabulxona', 'Qabulxona'], ['lead', 'Rahbariyat'], ['tozalovchi', 'Tozalovchi']];
    const FIN_TABS = [['Umumiy', 'finance', { financeSection: 'kpi' }], ['Kassa', 'finance', { financeSection: 'tolovlar' }], ['Tushumlar', 'finance', { financeSection: 'cashflow' }], ['Xarajatlar', 'finance', { financeSection: 'xarajatlar' }], ['Maoshlar', 'v2page', { v2page: 'salary' }], ['2+6 subsidiya', 'twosix', { twosixView: 'subsidy' }], ['Kommunal', 'v2page', { v2page: 'kommunal' }], ['Hisobot', 'finance', { financeSection: 'moliyaviy-reja' }]];
    const STD_KINDS = ['rahbar', 'boshqaruvchi', 'qabulxona', 'yordamchi', 'tozalovchi'];
    const mln = n => String(Math.round(n / 100000) / 10).replace('.', ',');
    function ruleText(r, firstSales) {
        const b = r.breakdown || {};
        if (r.kind === 'rop') return b.rule ? `${fmt(b.rule.fix)} + ${fmt(b.rule.perStudent)} / oʻquvchi (${b.rule.maxMissed ? `${b.rule.maxMissed} tagacha qoldirish ruxsat` : 'davomat boʻyicha'}${b.rule.fromMonth > 1 ? `, ${b.rule.fromMonth}-oydan` : ''})` : 'Qoida kiritilmagan';
        if (r.kind === 'sotuv') return firstSales ? 'fiks 500 000 / 1 000 000 (6 mln) + 80 000 / yangi oʻquvchi + bonus' : 'fiks + 80 000/yangi + 2+6 ulushi (50 000 / 20 000, Face ID) + bonus';
        if (r.kind === 'ustoz') return b.rate ? `${fmt(b.rate)} × oʻquvchi × kelgan / oydagi darslar` : 'stavka belgilanmagan';
        return b.fix ? `${fmt(b.fix)} standart` : '—';
    }
    async function salary(el) {
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const d = await api('/api/v2/salary?month=' + S.month);
        const [y, m] = d.month.split('-').map(Number);
        const monL = MON_L[m - 1]; const MonL = monL[0].toUpperCase() + monL.slice(1);
        const pay = `${Number(d.payDate.slice(8))}-${MON_L[Number(d.payDate.slice(5, 7)) - 1]}`;
        shell().setTitle('Moliya · maoshlar', `Hamma xodim · shu daqiqadagi hisob · ${monL} maoshi ${pay}da beriladi`);
        const rows = d.rows.filter(r => ORDER.includes(r.kind)).sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind));
        const std = rows.filter(r => STD_KINDS.includes(r.kind)).reduce((a, r) => a + (r.gross || 0), 0);
        const by = k => rows.filter(r => r.kind === k).reduce((a, r) => a + (r.gross || 0), 0);
        const kpiPart = rows.filter(r => !STD_KINDS.includes(r.kind)).reduce((a, r) => a + (r.net ?? r.gross ?? 0), 0);
        const fund = std + kpiPart; // kanvas: fond = standart (oʻzgarmas) + KPI qismi
        const kp = (l, v, sub, img) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -1s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${sub}</span></div>`;
        const tab = (l, on, attr) => `<a href="#" role="tab" ${attr} aria-selected="${on}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`;
        const th = t => `<th scope="col" style="padding: 12px 14px; text-align: left; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const td = v => `<td style="padding: 8px 14px; text-align: left">${v}</td>`;
        const f = S.filter || 'all';
        const vis = rows.filter(r => f === 'all' || (f === 'lead' ? ['rahbar', 'boshqaruvchi'].includes(r.kind) : r.kind === f));
        let firstSales = true;
        const tr = r => { const fs = r.kind === 'sotuv' && firstSales; if (fs) firstSales = false;
            return `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${td(`<div style="display: flex; gap: 10px; align-items: center">${shell().avatar(r.name, 32, { id: r.id })}<div><b>${esc(r.name)}</b><div style="font-size: 12px; color: #4A5873">${esc(ROLE_L[r.kind] || r.role)}</div></div></div>`)}${td(`<span style="font-size: 12.5px; color: #33415C">${esc(ruleText(r, fs))}</span>`)}${td(`<b style="font-size: 14px">${fmt(r.net ?? r.gross)}</b>`)}${td(`<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap">${pay}</span>`)}${td(`<a href="#" data-calc="${esc(r.id)}" style="font-weight: 700">Hisob</a>`)}</tr>`; };
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">
<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${FIN_TABS.map((t, i) => tab(t[0], i === 4, `data-ft="${i}"`)).join('')}</div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp(`${MonL} maosh fondi`, fmt(fund), 'shu daqiqada', 'coins.png')}${kp('Standart (oʻzgarmas)', fmt(std), `rahbar ${mln(by('rahbar'))} · boshqaruvchi ${mln(by('boshqaruvchi'))} · yordamchilar ${mln(by('yordamchi'))} · qabulxona ${mln(by('qabulxona'))} · tozalovchi ${mln(by('tozalovchi'))} mln`)}${kp('KPI qismi', fmt(kpiPart), 'sotuv, ROP, ustozlar')}${kp('Toʻlash sanasi', pay, 'oy oxirgi darsidan keyin yopiladi')}</div>
<div style="display: flex; gap: 8px"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${FILTERS.map(([k, l]) => tab(l, k === f, `data-sf="${k}"`)).join('')}</div><span style="flex: 1"></span><button type="button" class="g" id="v2SalRules" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">Qoidalar</button></div>
<section class="g" style="border-radius: 24px; padding: 4px 6px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Xodim')}${th('Qoida')}${th(`Hozircha (${monL})`)}${th('Beriladi')}${th('')}</tr></thead><tbody>${vis.map(tr).join('') || '<tr><td colspan="5" style="padding: 14px">—</td></tr>'}</tbody></table></section>
<p style="margin: 0; font-size: 13px; color: #4A5873">Summalar har toʻlov va davomatdan keyin avtomatik yangilanadi · har xodim oʻz kabinetida faqat oʻzinikini koʻradi · oy yopilgach summa qotadi, keyin kassadan beriladi.</p></div>`;
        el.querySelectorAll('[data-ft]').forEach(a => a.onclick = e => { e.preventDefault(); const t = FIN_TABS[a.dataset.ft]; window.switchTab(t[1], { ...t[2] }); });
        el.querySelectorAll('[data-sf]').forEach(a => a.onclick = e => { e.preventDefault(); S.filter = a.dataset.sf; salary(el); });
        const sheet = (title, body) => { const ov = document.createElement('div'); ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(22,35,59,.35);display:flex;align-items:center;justify-content:center'; ov.innerHTML = `<div class="g" role="dialog" aria-modal="true" aria-label="${esc(title)}" style="background:#fff;border-radius:22px;padding:22px;max-width:560px;width:92%;display:flex;flex-direction:column;gap:10px"><h2 class="h" style="margin:0;font-size:18px">${esc(title)}</h2><div style="font-size:13.5px;line-height:1.7;color:#33415C">${body}</div><button type="button" data-x class="g" style="align-self:flex-end;height:40px;padding:0 16px;border-radius:13px;font-weight:600">Yopish</button></div>`; ov.onclick = e => { if (e.target === ov || e.target.closest('[data-x]')) ov.remove(); }; document.body.appendChild(ov); ov.querySelector('[data-x]').focus(); };
        el.querySelector('#v2SalRules').onclick = () => sheet('Maosh qoidalari', 'Standart: rahbar 30 mln, boshqaruvchi 20 mln, qabulxona 3 mln, yordamchi va tozalovchi 1,5 mln.<br>Ustoz = stavka × oʻquvchi × kelgan / oydagi darslar.<br>Sotuv: aylanma ≥ 6 mln → fiks 1 mln, aks holda 500 000; yangi oʻquvchi 80 000 (1-oy qisman — 40 000, qolgani undirilgan oyda yana 40 000); 2+6 ushlab qolish 2-oy 50 000, 3–8-oy 20 000 (Face ID darslariga proporsional, oyda 7 darsdan kam — 0); top-bonus 1 mln (≥30 sotuv ichida eng katta aylanma).<br>ROP: fiks + oʻquvchi boshiga (xodim qoidasi; HR’da oʻzgartiriladi).<br>Jarimalar maoshdan ayriladi; toʻlov keyingi oyning 1-sanasida.');
        // D-F3: ROP rolidagi xodimga qoida yo'q bo'lsa — «Qoida kiritilmagan» + admin uchun «Qoida qo'shish»
        const isAdmin = ['admin', 'boshliq'].includes(String(window.getRealRole?.() || window.getCurrentUser?.()?.role || '')) || window.MAVR_ROLE_MENU?.roleKeyOf?.(window.getCurrentUser?.()) === 'admin';
        rows.filter(r => r.kind === 'rop' && !r.breakdown?.rule).forEach(r => {
            const cell = [...(el.querySelector(`[data-calc="${CSS.escape(r.id)}"]`)?.closest('tr')?.cells || [])].find(c => /Qoida kiritilmagan/.test(c.textContent));
            if (!cell || !isAdmin) return;
            cell.insertAdjacentHTML('beforeend', ` <button type="button" data-roprule="${esc(r.id)}" style="margin-left: 6px; height: 28px; padding: 0 10px; border-radius: 9px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 12px">Qoida qoʻshish</button>`);
        });
        el.querySelectorAll('[data-roprule]').forEach(b => b.onclick = async () => {
            const ask = (q, d) => { const v = prompt(q, d); return v === null ? null : Number(String(v).replace(/\s/g, '')); };
            const fix = ask('Fiks (soʻm)', '2000000'); if (fix == null) return;
            const perStudent = ask('Har oʻquvchi uchun (soʻm)', '50000'); if (perStudent == null) return;
            const fromMonth = ask('Nechanchi oydan hisoblanadi', '1'); if (fromMonth == null) return;
            const maxMissed = ask('Ruxsat etilgan qoldirishlar soni', '0'); if (maxMissed == null) return;
            try { await api('/api/v2/salary/rop-rule', { method: 'PUT', body: JSON.stringify({ employeeId: b.dataset.roprule, rule: { fix, perStudent, fromMonth, maxMissed } }) }); window.showMiniToast?.('Qoida saqlandi'); salary(el); } catch (x) { window.showMiniToast?.(x.message, 3500); }
        });
        el.querySelectorAll('[data-calc]').forEach(a => a.onclick = e => { e.preventDefault(); const r = rows.find(x => x.id === a.dataset.calc); if (!r) return;
            sheet(`${r.name} — hisob`, `${esc(detail(r))}<br>Hisoblangan: <b>${fmt(r.gross)}</b><br>Jarima: <b>${r.penalties ? fmt(r.penalties) : '—'}</b><br>Toʻlanadi: <b>${fmt(r.net)}</b> · ${esc(pay)}`); });
    }

    // D-J2: Xonalar bandligi — kanvas markupi (stullar, 2 kun turi jadvali, tekshirish)
    async function rooms(el) {
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const [d, gl] = await Promise.all([api('/api/v2/rooms'), api('/api/groups').catch(() => ({ groups: [] }))]);
        const cnt = new Map((gl.groups || gl || []).map(g => [g.id, g.counts?.active || 0]));
        const emps = (() => { try { const v = getItem(STORAGE_KEYS.hrEmployees, []); return Array.isArray(v) ? v : (v?.items || []); } catch { return []; } })();
        const tOf = new Map((gl.groups || gl || []).map(g => [g.id, String(emps.find(e => e.id === g.teacherId)?.name || '—').split(' ')[0]]));
        const toMin = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
        const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const inRoom = (g, r) => g.roomId && (g.roomId === r.id || `room-${g.roomId}` === r.id);
        const at = (r, slot, days) => d.groups.filter(g => inRoom(g, r) && g.timeStart && g.weekdays.some(w => days.includes(w)) && toMin(g.timeStart) < toMin(slot) + 90 && toMin(slot) < toMin(g.timeStart) + (g.duration || 90));
        const total = d.rooms.reduce((a, r) => a + (r.capacity || 0), 0);
        const used = d.rooms.reduce((a, r) => a + d.slots.reduce((b, sl) => b + (at(r, sl, [1, 3, 5]).length ? 1 : 0) + (at(r, sl, [2, 4, 6]).length ? 1 : 0), 0), 0);
        const now = window.tkDate(); const wd = now.getDay(); const nm = now.getHours() * 60 + now.getMinutes();
        const nowG = r => d.groups.find(g => inRoom(g, r) && g.weekdays.includes(wd) && toMin(g.timeStart) <= nm && nm < toMin(g.timeStart) + (g.duration || 90)) || d.groups.find(g => inRoom(g, r) && g.weekdays.includes(wd));
        const todayN = r => d.slots.filter(sl => at(r, sl, [wd]).length).length;
        const seat = (on, i) => `<span style="animation: seat .5s cubic-bezier(.2,.9,.3,1.4) ${(i * 0.03).toFixed(2)}s both"><svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M7 3h10v9H7z" fill="${on ? '#27519F' : 'rgba(22,35,59,.15)'}" rx="2"/><path d="M5 12h14v3H5zM7 15v6M17 15v6" stroke="${on ? '#27519F' : 'rgba(22,35,59,.15)'}" stroke-width="2.2" stroke-linecap="round" fill="${on ? '#27519F' : 'rgba(22,35,59,.15)'}"/></svg></span>`;
        const badge = (t, blue) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${blue ? 'rgba(39,81,159,0.10); color: #1D3E7D' : 'rgba(21,128,61,0.10); color: #15803D'}; white-space: nowrap">${t}</span>`;
        const card = r => { const g = nowG(r); const n = g ? Math.min(r.capacity || 16, cnt.get(g.id) || 0) : 0; const cap = r.capacity || 16;
            return `<section class="g rise" style="border-radius: 22px; padding: 14px; display: grid; gap: 10px"><div style="display: flex; justify-content: space-between; align-items: center"><b class="h" style="font-size: 17px">${esc(r.name)}</b>${g ? badge(`${esc(g.name)} · ${esc(g.timeStart)}`, true) : badge("boʻsh")}</div><div style="height: 8px; border-radius: 4px; background: linear-gradient(90deg,#16233B,#27519F); margin: 0 8px"></div><div style="display: grid; grid-template-columns: repeat(8,1fr); gap: 4px; justify-items: center">${Array.from({ length: cap }, (_, i) => seat(i < n, i)).join('')}</div><div style="display: flex; justify-content: space-between; font-size: 12px; color: #4A5873"><span><b style="color: #16233B">${n}</b>/${cap} band</span><span>bugun ${todayN(r)}/${d.slots.length} vaqt</span></div></section>`; };
        const kpi = (l, v, sub) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${sub}</span></div>`;
        const free = '<div style="border-radius: 12px; padding: 8px 10px; border: 1.5px dashed rgba(21,128,61,.35); color: #15803D; font-size: 12px; font-weight: 700; text-align: center">boʻsh</div>';
        const table = (title, days) => `<section class="g" style="border-radius: 24px; padding: 16px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${title}</h2><span style="font-size: 12px; color: #4A5873">${d.rooms.length} xona × ${d.slots.length} vaqt = ${d.rooms.length * d.slots.length} oʻrin</span></div><table style="width: 100%; border-collapse: collapse"><tr><th style="padding: 10px; text-align: left; font-size: 12px; color: #4A5873">Xona</th>${d.slots.map(sl => `<th style="padding: 10px; font-size: 12px; color: #4A5873">${sl}–${hm(toMin(sl) + 90)}</th>`).join('')}<th style="padding: 10px; font-size: 12px; color: #4A5873">Bandlik</th></tr>${d.rooms.map(r => { let k = 0; const tds = d.slots.map(sl => { const gs = at(r, sl, days); if (gs.length) k++; return `<td style="padding: 4px">${gs.length ? gs.map(g => `<div style="border-radius: 12px; padding: 8px 10px; background: ${gs.length > 1 ? '#B42318' : '#27519F'}; color: #FFFFFF; font-size: 12px"><b>${esc(g.name)}</b> · ${esc(tOf.get(g.id) || '—')}<div style="opacity: .85">${cnt.get(g.id) || 0}/${r.capacity || '—'} oʻquvchi</div></div>`).join('') : free}</td>`; }).join(''); return `<tr style="border-top: 1px solid rgba(22,35,59,.07)"><td style="padding: 8px 10px; font-weight: 800; white-space: nowrap">${esc(r.name)}</td>${tds}<td style="padding: 8px; font-size: 12.5px; font-weight: 700; text-align: center">${k}/${d.slots.length}</td></tr>`; }).join('')}</table></section>`;
        const WDL = { 1: 'Du', 2: 'Se', 3: 'Chor', 4: 'Pay', 5: 'Ju', 6: 'Sha' };
        const issues = [...d.conflicts.map(c => `Toʻqnashuv: ${esc(c.a)} ↔ ${esc(c.b)}`),
            ...d.groups.filter(g => g.roomId && !d.rooms.some(r => inRoom(g, r))).map(g => `${esc(g.name)} (${esc(tOf.get(g.id) || '—')}, ${g.weekdays.map(w => WDL[w]).join('-')} ${esc(g.timeStart)}) — «${esc(g.roomId)}» roʻyxatda yoʻq, xona tanlang`),
            ...d.groups.filter(g => g.timeStart && !d.slots.includes(g.timeStart)).map(g => `${esc(g.name)} (${esc(tOf.get(g.id) || '—')}, ${g.weekdays.map(w => WDL[w]).join('-')} ${esc(g.timeStart)}) — vaqt yangi jadvalga toʻgʻri kelmaydi`)];
        const noRoom = d.groups.filter(g => !g.roomId).map(g => g.name);
        if (noRoom.length) issues.push(`${noRoom.map(esc).join(', ')} — xona biriktirilmagan`);
        const tab = (l, on, go) => `<a href="#" role="tab" data-go="${go}" aria-selected="${on}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`;
        shell().setTitle('Xonalar bandligi', `${d.rooms.length} ta sinf xonasi · dars vaqtlari ${d.slots[0] || '—'}–${d.slots.length ? hm(toMin(d.slots[d.slots.length - 1]) + 90) : '—'} (1,5 soatdan)`);
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${tab('Jadval', false, 'timetable')}${tab('Xonalar bandligi', true, '')}${tab('Ustozlar bandligi', false, 'teachers')}</div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kpi('Sinf xonalari', d.rooms.length, `${d.rooms.map(r => esc(r.name.replace('-xona', ''))).join(', ')} · ${d.rooms[0]?.capacity || '—'} parta`)}${kpi('Band oʻrinlar', `${used}/${d.rooms.length * d.slots.length * 2}`, `2 kun turi × ${d.rooms.length * d.slots.length}`)}${kpi('Boʻsh oʻrinlar', d.rooms.length * d.slots.length * 2 - used, 'yangi guruh uchun')}${kpi('Oʻquvchi sigʻimi', `${d.groups.reduce((a, g) => a + (g.roomId ? cnt.get(g.id) || 0 : 0), 0)}/${total}`, 'band / jami joy')}</div>
<style>@keyframes seat{0%{transform:scale(0);opacity:0}100%{transform:scale(1);opacity:1}}@media (prefers-reduced-motion:reduce){[style*="seat"]{animation:none!important}}</style><div style="display: grid; grid-template-columns: repeat(5,1fr); gap: 14px">${d.rooms.map(card).join('')}</div><div style="font-size: 12px; color: #4A5873">Hozir (jonli): har xonada stullar — band oʻrinlar koʻk, boʻshlari kulrang · xona bosilsa haftalik jadvali ochiladi</div>
<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px">${table('Du · Chor · Ju', [1, 3, 5])}${table('Se · Pay · Sha', [2, 4, 6])}</div>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Tekshirish kerak</h2></div><div style="display: grid; grid-template-columns: repeat(3,1fr); gap: 8px">${issues.map(t => `<div style="padding: 10px 12px; border-radius: 12px; background: rgba(180,83,9,.08); color: #9A3412; font-size: 13px">${t}</div>`).join('') || '<div style="font-size: 13px; color: #4A5873">—</div>'}</div></section>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Sozlamalar · xonalar</h2></div><div style="font-size: 13px; color: #33415C">Xona nomi («1-xona»), sigʻimi (oʻquvchi), turi · Dars vaqtlari: ${d.slots.map(sl => `${sl}–${hm(toMin(sl) + 90)}`).join(', ')} — sozlamadan oʻzgaradi · guruh ochishda faqat boʻsh xona/vaqt taklif qilinadi.</div></section></div>`;
        el.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.go === 'timetable') window.switchTab('timetable'); else if (a.dataset.go === 'teachers') window.switchTab('hr'); });
    }

    // D-S9: Muassasalar — kanvas markupi (KPI, turi filtri, jadval, qo'shish formasi)
    const IS = { type: 'all', addType: 'universitet' };
    async function institutions(el) {
        shell().setTitle('Sotuv boʻlimi', 'Tuman → muassasa (maktab, texnikum, universitet) → sinf / kurs kesimida');
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const d = await api('/api/v2/institutions');
        const ORD = ['maktab', 'litsey', 'texnikum', 'kollej', 'universitet'];
        d.types = [...d.types].sort((a, b) => ORD.indexOf(a.id) - ORD.indexOf(b.id));
        const tabs = shell().salesTabs();
        const seg = (items, on, attr) => `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${items.map(([v, l]) => `<a href="#" role="tab" ${attr}="${v}" aria-selected="${v === on}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${v === on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`).join('')}</div>`;
        const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        const kp = (l, v, sub, img, col = '#27519F') => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -2s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: ${col}; font-weight: 600">${sub}</span></div>`;
        const TC = { texnikum: ['rgba(194,65,12,0.10)', '#9A3412'], universitet: ['rgba(21,128,61,0.10)', '#15803D'], maktab: ['rgba(39,81,159,0.10)', '#1D3E7D'] };
        const items = d.items.filter(i => IS.type === 'all' || i.type === IS.type);
        const leadsSum = d.items.reduce((a, i) => a + (Number(i.leads) || 0), 0);
        const td = (v, a = 'left') => `<td style="padding: 8px 14px; text-align: ${a}">${v}</td>`;
        const th = (t, a = 'left') => `<th scope="col" style="padding: 12px 14px; text-align: ${a}; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const at = d.types.find(t => t.id === IS.addType) || d.types[0];
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">${tabs.length > 1 ? seg(tabs.map(id => [id, esc(window.MAVR_ROLE_MENU.ITEMS[id].label)]), 'schools', 'data-v2-go') : ''}
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp('Muassasalar', d.items.length + (d.schoolsInCatalog || 0), 'maktab · texnikum · OTM')}${kp('Lidlar', leadsSum || '—', 'filtrda', 'funnel.png')}${kp('Oʻquvchiga aylangan', '—', '—', 'cap.png', '#15803D')}${kp('Bekor', '—', '—', '', '#B42318')}</div>
<div style="display: flex; gap: 8px">${seg([['all', 'Hammasi'], ['maktab', 'Maktab'], ['litsey', 'Litsey'], ['texnikum', 'Texnikum'], ['kollej', 'Kollej'], ['universitet', 'Universitet']], IS.type, 'data-it')}<button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px; white-space: nowrap">Tuman${chev}</button><button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px; white-space: nowrap">Sinf / kurs${chev}</button><span style="margin-left: auto"></span><button type="button" class="g" id="inImport" title="Maktablar katalogi va Excel import" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px; white-space: nowrap"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11l5 6M14 11l-5 6"/></svg>Excel import</button><button type="button" id="inFocus" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28); white-space: nowrap"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>Muassasa qo'shish</button></div>
<div style="display: grid; grid-template-columns: 1fr 360px; gap: 14px"><section class="g" style="border-radius: 24px; padding: 6px 8px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Muassasa')}${th('Turi')}${th('Sinf / kurs')}${th('Lidlar', 'right')}${th("O'quvchi", 'right')}${th('Konversiya', 'right')}${th('', 'right')}</tr></thead><tbody>${items.map(i => { const t = d.types.find(x => x.id === i.type); const c = TC[i.type] || ['rgba(39,81,159,0.10)', '#1D3E7D']; return `<tr data-inst="${esc(i.id)}" style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px; cursor: pointer">${td(`<b>${esc(i.name)}</b><div style="font-size: 12px; color: #4A5873">${esc(i.region || '—')}</div>`)}${td(`<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${c[0]}; color: ${c[1]}; white-space: nowrap">${esc(t?.label || i.type)}</span>`)}${td(`<span style="font-size: 12.5px; color: #33415C">${t ? (t.grades.length > 3 ? `${esc(t.grades[0])} … ${esc(t.grades[t.grades.length - 1])}` : t.grades.map(esc).join(' · ')) : '—'}</span>`)}${td(i.leads || '—', 'right')}${td('—', 'right')}${td('—', 'right')}${td('<a href="#" style="font-weight: 600">Ichiga</a>', 'right')}</tr>`; }).join('') || `<tr><td colspan="7" style="padding: 14px; color: #4A5873">—</td></tr>`}</tbody></table></section>
<form id="inForm" class="g" style="border-radius: 24px; padding: 20px; display: grid; gap: 12px; align-content: start"><h2 class="h" style="margin: 0; font-size: 18px">Muassasa qoʻshish</h2><div style="display: grid; gap: 6px"><b style="font-size: 12.5px">Turi</b><div style="display: flex; gap: 6px; flex-wrap: wrap">${d.types.map(t => `<button type="button" data-at="${t.id}" style="padding: 8px 12px; border-radius: 11px; border: 0; font-size: 13px; font-weight: 700; ${t.id === at.id ? 'background: #27519F; color: #FFFFFF' : 'background: rgba(22,35,59,0.05); color: #16233B'}">${esc(t.label)}</button>`).join('')}</div></div><label style="display: grid; gap: 5px; font-size: 12.5px; font-weight: 600">Nomi<input id="inName" required style="height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; box-sizing: content-box"></label><label style="display: grid; gap: 5px; font-size: 12.5px; font-weight: 600">Tuman / shahar<input id="inRegion" value="Andijon sh." style="height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; box-sizing: content-box"></label><div style="display: grid; gap: 6px"><b style="font-size: 12.5px">${at.unit === 'sinf' ? 'Sinflar' : 'Kurslar'} (${esc(at.label.toLowerCase())})</b><div style="display: flex; gap: 6px; flex-wrap: wrap">${Array.from({ length: at.unit === 'sinf' ? 11 : 6 }, (_, k) => `<span style="width: 44px; height: 38px; border-radius: 11px; display: grid; place-items: center; font-weight: 800; ${k + 1 >= at.min && k + 1 <= at.max ? 'background: rgba(39,81,159,.12); color: #27519F' : 'background: rgba(22,35,59,0.04); color: #4A5873'}">${k + 1}</span>`).join('')}</div><span style="font-size: 12px; color: #4A5873">Maktab → 1–11-sinf · Litsey/Kollej/Texnikum → 1–3-kurs · Universitet → 1–4 (6)-kurs</span></div><button type="submit" style="height: 44px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700">Saqlash</button></form></div></div>`;
        el.querySelectorAll('[data-v2-go]').forEach(b => b.onclick = e => { e.preventDefault(); shell().go(b.dataset.v2Go); });
        el.querySelectorAll('[data-it]').forEach(a => a.onclick = e => { e.preventDefault(); IS.type = a.dataset.it; institutions(el); });
        el.querySelectorAll('[data-at]').forEach(b => b.onclick = () => { IS.addType = b.dataset.at; institutions(el); });
        el.querySelectorAll('[data-inst]').forEach(r => r.onclick = () => window.switchTab('v2page', { v2page: 'school', v2id: r.dataset.inst }));
        el.querySelector('#inImport').onclick = () => window.switchTab('sales', { salesSection: 'schools' });
        el.querySelector('#inFocus').onclick = () => el.querySelector('#inName').focus();
        el.querySelector('#inForm').onsubmit = async e => {
            e.preventDefault();
            if (IS.addType === 'maktab') { window.switchTab('sales', { salesSection: 'schools' }); return; }
            try { await api('/api/v2/institutions', { method: 'POST', body: JSON.stringify({ type: IS.addType, name: el.querySelector('#inName').value, region: el.querySelector('#inRegion').value }) }); window.showMiniToast?.("Qoʻshildi"); institutions(el); }
            catch (x) { window.showMiniToast?.(x.message); }
        };
    }

    async function render(ctx = {}) {
        const el = document.getElementById('v2PageRoot');
        window.__v2page = ctx.v2page;
        window.V2Ops?.syncLock();
        try {
            if (ctx.v2page === 'kommunal') { el.innerHTML = ''; return await window.V2Ops.kommunal(el); }
            const hr = window.V2HR;
            if (hr && hr[ctx.v2page]) return await hr[ctx.v2page](el, ctx.v2id);
            await ({ salary, rooms, institutions }[ctx.v2page] || salary)(el);
        }
        catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; }
    }
    window.V2Pages = { render };
})();
