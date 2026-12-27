// Mavr CRM V2 — 8-bosqich (desktop): Moliya → Kommunal (D-F7), Boshqaruvchi kabineti (D-R7), Tozalovchi kabineti (D-R8),
// Onlayn ofis (D-K9, D-K9b, X2), jonli tostlar va oy oxiri qulfi. Ma'lumot yo'q joyda «—».
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    // 2026-12-16: bosh sahifa bir vaqtda 3 marta chizilib, bir xil GET 3 martadan ketardi — bir vaqtdagi bir xil GET'lar bitta so'rovga birlashtiriladi
    const _inflight = new Map();
    const api = (p, o) => {
        if (o && o.method && o.method !== 'GET') return window.apiFetch(p, o);
        if (_inflight.has(p)) return _inflight.get(p);
        const pr = window.apiFetch(p, o).finally(() => setTimeout(() => _inflight.delete(p), 1500));
        _inflight.set(p, pr); return pr;
    };
    const shell = () => window.MavrShell;
    const fmt = n => n == null ? '—' : String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const fmt2 = n => n == null ? '—' : Number(n).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const fmtU = n => n == null ? '[n]' : (Number.isInteger(Number(n)) ? fmt(n) : fmt2(n));
    const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const mName = ym => MONTHS[Number(String(ym).slice(5, 7)) - 1] || '';
    const hm = iso => { if (!iso) return ''; const d = new Date(iso); return d.toLocaleTimeString('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' }); };
    const realRole = () => String(window.getRealRole?.() || window.getCurrentUser?.()?.role || '').toLowerCase();
    const IMG = 'images/v2/';
    const S = { month: '' };

    const kpi = (l, v, s, sCls = '', img = '') => `<div class="g v2-kpi rise">${img ? `<img src="${IMG}${img}" alt="" class="v2-kpi-img">` : ''}<span class="l" style="padding-right:56px">${l}</span><span class="v">${v}</span><span class="s ${sCls}">${s}</span></div>`;
    const pill = (ok, okT, badT) => `<span class="v2o-pill ${ok ? 'ok' : 'bad'}">${ok ? okT : badT}</span>`;
    const check = on => `<span class="v2o-check ${on ? 'on' : ''}">${on ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M20 6L9 17l-5-5"/></svg>' : ''}</span>`;

    // Moliya tablari (D-F*): Umumiy, Kassa, Tushumlar, Xarajatlar, Maoshlar, 2+6 subsidiya, Kommunal, Hisobot
    const FIN_TABS = [
        ['Umumiy', { tab: 'finance', ctx: { financeSection: 'kpi' } }], ['Kassa', { tab: 'finance', ctx: { financeSection: 'tolovlar' } }],
        ['Tushumlar', { tab: 'finance', ctx: { financeSection: 'cashflow' } }], ['Xarajatlar', { tab: 'finance', ctx: { financeSection: 'xarajatlar' } }],
        ['Maoshlar', { tab: 'v2page', ctx: { v2page: 'salary' } }], ['2+6 subsidiya', { tab: 'twosix', ctx: { twosixView: 'subsidy' } }],
        ['Kommunal', { tab: 'v2page', ctx: { v2page: 'kommunal' } }], ['Hisobot', { tab: 'finance', ctx: { financeSection: 'moliyaviy-reja' } }],
    ];
    const finTabs = on => `<div class="g v2-tabs">${FIN_TABS.map(([l], i) => `<a href="#" data-fin="${i}" class="${l === on ? 'on' : ''}">${l}</a>`).join('')}</div>`;
    const bindFin = el => el.querySelectorAll('[data-fin]').forEach(a => a.onclick = e => { e.preventDefault(); const t = FIN_TABS[a.dataset.fin][1]; window.switchTab(t.tab, { ...t.ctx }); });

    async function upload(file) {
        const fd = new FormData(); fd.append('file', file);
        const r = await fetch('/api/upload', { method: 'POST', headers: { Authorization: 'Bearer ' + (window.getToken?.() || '') }, body: fd });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || 'Rasm yuklanmadi');
        return j.url;
    }

    // ── D-F7: Moliya · kommunal ─────────────────────────────────────────────
    async function kommunal(el) {
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const d = await api('/api/v2/kommunal' + (S.month ? '?month=' + S.month : ''));
        S.month = d.month;
        shell().setTitle('Moliya · kommunal', `Hisoblagichlar (2 ta svet + suv) · doimiy oylik xarajatlar · kirituvchi: ${d.managerName || '—'}`);
        const [mo, mn, mw] = d.meters;
        const meterCard = m => `<div class="g v2o-meter" data-meter="${m.id}">
            <div class="hd"><b>${m.emoji} ${esc(m.label)}</b>${pill(!!m.photoUrl, 'rasm ✓', 'rasm kerak')}</div>
            <div class="two"><div><span>Oy boshi</span><div class="h">${fmt2(m.start)}</div></div><div><span>Oy oxiri</span>${d.canEdit ? `<input class="h" inputmode="decimal" data-val value="${m.end == null ? '' : fmt2(m.end).replace(/\s/g, '')}" placeholder="[n]" aria-label="${esc(m.label)} — oy oxiri">` : `<div class="h">${m.end == null ? '[n]' : fmt2(m.end)}</div>`}</div></div>
            <div class="sarf"><span>Sarf</span><b>${m.usage == null ? '[n]' : fmtU(m.usage)} ${m.unit}</b></div>
            <label class="v2o-photo ${m.photoUrl ? 'has' : ''}" ${m.photoUrl ? `style="background-image:url('${esc(m.photoUrl)}')"` : ''}>${d.canEdit ? '<input type="file" accept="image/*" capture="environment" data-file hidden>' : ''}<span>📷 Hisoblagich rasmi</span></label>
            ${m.by ? `<small class="v2o-by">${esc(m.by)} · ${hm(m.at)}</small>` : ''}</div>`;
        const lockCard = `<section class="v2o-lock"><span class="k">${esc((d.managerName || 'Boshqaruvchi').toUpperCase())} KABINETI · ${esc(d.deadline.toUpperCase())}</span><b class="h">🔒 Hisoblagichlarni rasmga oling</b><span class="t">Oy yopilishi uchun 3 ta hisoblagich (svet eski taraf, svet yangi taraf, suv) rasmini yuklang — shundan keyin kabinet ochiladi.</span>
            <div class="three"><span>💡 Eski${mo.photoUrl ? ' ✓' : ''}</span><span>💡 Yangi${mn.photoUrl ? ' ✓' : ''}</span><span>🚰 Suv${mw.photoUrl ? ' ✓' : ''}</span></div></section>`;
        const bot = `<div class="v2o-bot"><div><svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#2AABEE"/><path d="M5.5 11.8l11-4.3c.5-.2 1 .1.8.9l-1.9 8.8c-.1.6-.5.8-1 .5l-2.8-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-2.9 5.3-4.8c.2-.2 0-.3-.3-.1l-6.6 4.1-2.8-.9c-.6-.2-.6-.6.1-.8z" fill="#FFFFFF"/></svg><b>@mavriy_bot · ${d.deadline.split('-')[0] - 2 > 0 ? (Number(d.deadline.split('-')[0]) - 2) + '-' + mName(d.month) : '—'}</b></div><div class="msg">📸 Oy oxiri yaqin! Ehtiyot shart hisoblagichlarni bugun ham rasmga olib qoʻying. ${esc(d.deadline.replace(' 12:00', ''))} esdan chiqsa — shu rasmlar ishlatiladi (sugʻurta).</div></div>`;
        el.innerHTML = `<div class="v2-page">${finTabs('Kommunal')}
            <div class="v2-kpis">${kpi('Doimiy xarajat (oy)', '≈ ' + fmt(d.fixedTotal), 'ijara, paynet, kanstovar', '', 'coins.png')}${kpi('Svet', d.svet == null ? '[soʻm]' : fmt(d.svet), `${mo.usage == null || mn.usage == null ? '[n]' : fmtU(mo.usage + mn.usage)} kVt·s × ${fmt(d.tariffs.svet)}`)}${kpi('Suv', d.suv == null ? '[soʻm]' : fmt(d.suv), `${mw.usage == null ? '[n]' : fmtU(mw.usage)} m³ × ${fmt(d.tariffs.suv)}`)}${kpi('Oy yopilishi', esc(d.deadline), 'rasmlar majburiy', 'warn')}</div>
            <div class="v2o-grid4">${d.meters.map(meterCard).join('')}
                <section class="g v2o-sec"><h2 class="h">Hisob</h2><div class="v2o-lines">
                    <div><span>Eski taraf sarfi</span><b>${fmtU(mo.usage)} kVt·s</b></div><div><span>Yangi taraf sarfi</span><b>${fmtU(mn.usage)} kVt·s</b></div>
                    <div><span>Jami × ${fmt(d.tariffs.svet)} soʻm</span><b><span style="color:#27519F">${d.svet == null ? '[soʻm]' : fmt(d.svet)}</span></b></div>
                    <div><span>Suv: sarf × ${fmt(d.tariffs.suv)} soʻm</span><b>${d.suv == null ? '[soʻm]' : fmt(d.suv)}</b></div>
                    <div class="tot"><span>Kommunal (${mName(d.month)})</span><span>${d.kommunal == null ? '[soʻm]' : fmt(d.kommunal)}</span></div></div></section></div>
            <div class="v2o-grid3"><section class="g v2o-sec"><div class="hrow"><h2 class="h">Doimiy oylik xarajatlar</h2><span>Xarajatlar boʻlimiga avtomatik tushadi</span></div>
                ${d.fixed.slice(0, 1).map(f => fixedRow(f, d.canEdit)).join('')}
                <div class="v2o-fx"><span class="e">💡</span><span class="n">Kommunal (svet + suv)</span><b>${d.kommunal == null ? '[hisoblanadi]' : fmt(d.kommunal)}</b><span class="note">hisoblagichdan</span></div>
                ${d.fixed.slice(1).map(f => fixedRow(f, d.canEdit)).join('')}
                <div class="v2o-fx"><span class="e">👥</span><span class="n">Maoshlar</span><b>[fond]</b><span class="note"><a href="#" data-fin="4">Moliya → Maoshlar</a></span></div></section>
                ${lockCard}${bot}</div>
            <div class="v2-row"><input type="month" class="g v2-input" id="v2KomMonth" value="${d.month}" style="min-width:0;width:180px" aria-label="Oy"></div></div>`;
        bindFin(el);
        el.querySelector('#v2KomMonth').onchange = e => { S.month = e.target.value; kommunal(el); };
        el.querySelectorAll('[data-meter]').forEach(card => {
            const id = card.dataset.meter, m = d.meters.find(x => x.id === id);
            const save = async photoUrl => {
                const value = card.querySelector('[data-val]')?.value.trim();
                if (!value) { window.showMiniToast?.('Avval «Oy oxiri» koʻrsatkichini yozing'); return; }
                if (!photoUrl) { window.showMiniToast?.('Hisoblagich rasmi majburiy'); return; }
                try { await api('/api/v2/kommunal/reading', { method: 'PUT', body: JSON.stringify({ month: d.month, meter: id, value, photoUrl }) }); window.showMiniToast?.('Saqlandi'); checkLock(); kommunal(el); }
                catch (e) { window.showMiniToast?.(e.message, 3500); }
            };
            card.querySelector('[data-file]')?.addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; try { await save(await upload(f)); } catch (er) { window.showMiniToast?.(er.message, 3500); } });
            card.querySelector('[data-val]')?.addEventListener('change', () => { if (m.photoUrl) save(m.photoUrl); });
        });
        el.querySelectorAll('[data-fixed]').forEach(inp => inp.onchange = async () => {
            try { await api('/api/v2/kommunal/settings', { method: 'PUT', body: JSON.stringify({ fixed: [{ id: inp.dataset.fixed, amount: Number(inp.value.replace(/\D/g, '')) }] }) }); kommunal(el); }
            catch (e) { window.showMiniToast?.(e.message); }
        });
    }
    const fixedRow = (f, edit) => `<div class="v2o-fx"><span class="e">${f.emoji}</span><span class="n">${esc(f.label)}</span>${edit && f.id === 'kanstovar' ? `<b>≈ <input data-fixed="${f.id}" value="${fmt(f.amount)}" aria-label="Kanstovar summasi"></b>` : `<b>${f.approx ? '≈ ' : ''}${fmt(f.amount)}</b>`}<span class="note">${esc(f.note)}</span></div>`;

    // ── «Mening kunim» ──────────────────────────────────────────────────────
    const myDay = d => `<section class="g v2o-sec"><h2 class="h">Mening kunim</h2><div class="v2o-day">
        <div><span>Keldim</span><b class="h">${esc(d?.in || '—')}</b></div><div><span>Ketish</span><b class="h">${esc(d?.out || '—')}</b></div>
        <div><span>Jarima</span><b class="h">${d?.penalty == null ? '—' : fmt(d.penalty) + ' soʻm'}</b></div><div><span>Maoshim (oy)</span><b class="h">${fmt(d?.salary)}</b></div></div></section>`;

    // ── D-R7: Boshqaruvchi kabineti ─────────────────────────────────────────
    async function managerHome(el, user) {
        const first = String(user?.name || '').split(' ')[0];
        const h = window.tkDate().getHours(); const g = h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech';
        shell().setTitle(`${g}, ${first}`, 'Boshqaruvchi · 6-xona · kassa, kommunal, oyni yopish');
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const [k, day, cl] = await Promise.all([api('/api/v2/kommunal'), api('/api/v2/my-day').catch(() => null), api('/api/v2/cleaning').catch(() => null)]);
        const [mo, mn, mw] = k.meters;
        const item = (on, t, r) => `<div class="v2o-li">${check(on)}<span class="n">${t}</span><span class="r">${r}</span></div>`;
        const photos = k.photos;
        el.innerHTML = `<div class="v2-page">
            <div class="v2-kpis">${kpi('Kassadagi naqd', '—', 'smena ochiq', '', 'wallet.png')}${kpi('Bugungi xarajat', '—', 'kassadan', '', 'coins.png')}${kpi(`Kommunal (${mName(k.month)})`, k.kommunal == null ? '—' : fmt(k.kommunal), 'hisoblagichdan')}${kpi('Maoshim', fmt(day?.salary), day?.payDate ? payDay(day.payDate) : '—', '', 'calendar.png')}</div>
            ${myDay(day)}
            <div class="v2o-grid2"><section class="g v2o-sec"><div class="hrow"><h2 class="h">Oyni yopish · ${mName(k.month)}</h2><span>${esc(k.deadline.replace(' 12:00', ''))}</span></div>
                ${item(!!mo.photoUrl, 'Svet · eski taraf rasmi', mo.photoUrl ? `${hm(mo.at)} ✓` : 'kutilmoqda')}${item(!!mn.photoUrl, 'Svet · yangi taraf rasmi', mn.photoUrl ? `${hm(mn.at)} ✓` : 'kutilmoqda')}${item(!!mw.photoUrl, 'Suv hisoblagichi rasmi', mw.photoUrl ? `${hm(mw.at)} ✓` : 'kutilmoqda')}
                ${item(false, 'Kassa smenasi yopildi', 'har kuni')}${item(true, 'Doimiy xarajatlar tasdiqlandi', 'ijara, Paynet, kanstovar')}${item(false, 'Maosh fondi qotirildi', '1-' + MONTHS[(Number(k.month.slice(5)) % 12)])}
                <div><button type="button" class="v2o-btn ${photos === 3 ? 'on' : ''}" id="v2Close">${photos === 3 ? 'Kommunalni ochish' : `Oyni yopish (${3 - photos} ta rasm kerak)`}</button></div></section>
                <section class="g v2o-sec v2o-tint"><h2 class="h">Bugungi vazifalar</h2><div class="v2o-lines">
                    <div><span>Hisoblagich rasmlari (ehtiyot)</span><b>${Number(k.deadline.split('-')[0]) - 2}-${mName(k.month)}</b></div>
                    <div><span>Inkassatsiya · qabulxonadan</span><b>18:00</b></div><div><span>Kanstovar xaridi</span><b>— soʻm</b></div>
                    ${cl ? cl.items.filter(i => i.done).map(i => `<div><span>🧹 ${esc(i.label)}</span><b>${hm(i.at)} ✓</b></div>`).join('') : ''}</div></section></div></div>`;
        el.querySelector('#v2Close').onclick = () => window.switchTab('v2page', { v2page: 'kommunal' });
    }
    const payDay = d => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(d || '')); return m ? `${Number(m[3])}-${MONTHS[Number(m[2]) - 1]}da` : '—'; };

    // ── D-R8: Tozalovchi kabineti ───────────────────────────────────────────
    async function cleanerHome(el) {
        const h = window.tkDate().getHours(); const g = h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech';
        shell().setTitle(g, 'Tozalovchi · xonalar roʻyxati · telefonda (Jamoa App)');
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const [day, cl] = await Promise.all([api('/api/v2/my-day').catch(() => null), api('/api/v2/cleaning')]);
        el.innerHTML = `<div class="v2-page">${myDay(day)}
            <div class="v2o-grid2 c"><section class="g v2o-sec"><div class="hrow"><h2 class="h">Bugungi tozalash</h2><span>belgilansa rahbariyat koʻradi</span></div>
                ${cl.items.map(i => `<button type="button" class="v2o-li" data-room="${i.id}" data-done="${i.done ? 1 : 0}" aria-pressed="${i.done}">${check(i.done)}<span class="n">${esc(i.label)}</span><span class="r">${i.done ? `${hm(i.at)} ✓` : i.busy.length ? `<span style="color:#B42318">dars: ${i.busy.join(', ')}-xona</span>` : esc(i.note)}</span></button>`).join('')}</section>
                <section class="g v2o-sec v2o-tint"><h2 class="h">Qoidalar</h2><p class="v2o-p">Dars boʻlayotgan xonaga kirilmaydi — boʻsh vaqtlar dars jadvalidan avtomatik. Ish boshi va oxiri Face ID bilan. Maosh oy oxirida, 1-sanada beriladi.</p>
                ${cl.lessons.length ? `<div class="v2o-lines">${cl.lessons.map(l => `<div><span>${esc(l.room)}-xona · ${esc(l.name)}</span><b>darsda</b></div>`).join('')}</div>` : ''}</section></div></div>`;
        el.querySelectorAll('[data-room]').forEach(b => b.onclick = async () => {
            try { await api('/api/v2/cleaning/' + b.dataset.room, { method: 'PUT', body: JSON.stringify({ done: b.dataset.done !== '1' }) }); cleanerHome(el); }
            catch (e) { window.showMiniToast?.(e.message); }
        });
    }


    // ── D-R1…R6: rol kabinetlari — kanvas markupi (4 KPI · Mening kunim · Vazifalarim · Eslatma) ──
    const ROLE_CAB = {
        sales_manager: { role: 'Sotuv menejeri', kpis: [['Bugungi qoʻngʻiroqlar', 'reja —'], ['Yangi lidlar', 'menga biriktirilgan', 'funnel.png', 2], ['Oy sotuvi', 'reja —', 'funnel.png', 3], ['Bonusim', 'oy oxirida', 'coins.png', 4]],
            tasks: [['— — qayta qoʻngʻiroq', '10:30'], ['— — sinov darsiga yozish', '12:00'], ['— — toʻlov eslatmasi', '16:00']], note: 'Jamoam: — · reytingda #—' },
        teacher: { role: "O'qituvchi", kpis: [['Bugungi darslar', '—', 'calendar.png', 0], ["O'quvchilarim", '— guruh', 'cap.png', 1], ['Davomat (oy)', 'guruhlarim', 'calendar.png', 2], ['Maoshim (oy)', 'stavka × kelgan darslar', 'coins.png', 3]],
            tasks: [['— · L— · 14:00', 'davomat'], ['— · L— · 16:00', 'davomat'], ['Uy vazifasini tekshirish', '— ta']], note: 'Darslik: guruh joriy darsini belgilang' },
        yordamchi: { role: 'Yordamchi ustoz', kpis: [["Bugungi mashg'ulot", 'oʻquvchi yozilgan'], ["Bo'sh vaqt", 'hafta'], ["O'tdi", 'oy'], ['Kelmadi', 'oy', 'face.png', 2]],
            tasks: [['16:00 · —', 'Oʻtdi / Kelmadi'], ['17:00 · —', 'kutilmoqda']], note: 'Oʻquvchilar Student App orqali yoziladi' },
        administrator: { role: 'Qabulxona administratori', kpis: [['Kassadagi naqd', 'smena ochiq', 'wallet.png', 3], ['Bugungi tushum', '— toʻlov', 'coins.png', 4], ['Tashriflar', 'bugun'], ['Kitob berildi', '40 000 soʻm']],
            tasks: [['Smenani yopish', '18:00'], ['Inkassatsiya', 'rahbariyatga'], ['— — kitob', 'berish']], note: 'Sotuv jarayoni (lidlar, 2+6 holatlari), guruhlar, oʻquvchilar roʻyxati va dars jadvali koʻrinadi · davomatni belgilaydi' },
        targetolog: { role: 'Targetolog', kpis: [['Bugungi lidlar', 'reklamadan', 'funnel.png', 2], ['Lid narxi', 'oʻrtacha', 'funnel.png', 3], ['Budjet (oy)', 'sarflandi —', 'chart.png', 4], ['Sifatli lid', 'menejer bahosi', 'funnel.png', 0]],
            tasks: [['Kampaniya —', 'tekshirish'], ['Kreativ yangilash', 'ChatGPT']], note: 'Lid manbalari boʻyicha hisobot' },
        hr: { role: 'HR menejer', kpis: [['Ishda', 'hozir', 'face.png', 1], ['Kechikdi', 'bugun', 'face.png', 2], ['Ruxsatda', 'bugun'], ['Vakansiyalar', 'ochiq']],
            tasks: [['Ruxsat soʻrovi · —', 'koʻrib chiqish'], ['Suhbat · —', '15:00']], note: 'Jarimalar: oyning 1-kechikishi 30 000, keyingi har biri 50 000' },
    };
    async function roleHome(el, user, r) {
        const c = ROLE_CAB[r];
        const name = String(user?.name || '—'); const first = name.split(' ')[0];
        const h = window.tkDate().getHours(); const g = h < 5 ? 'Xayrli tun' : h < 12 ? 'Xayrli tong' : h < 18 ? 'Xayrli kun' : 'Xayrli kech';
        shell().setTitle(`${g}, ${first}`, `${c.role} kabineti · faqat oʻz boʻlimlari koʻrinadi`);
        const day = await api('/api/v2/my-day').catch(() => null);
        const ini = name.split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
        const av = user?.avatar || user?.photoUrl;
        const sal = day?.salary == null ? '—' : `${fmt(day.salary)} soʻm`;
        let ms = null;
        if (r === 'sales_manager' && window.MAVR_SALES_MONTH) { try { const src = getItem(STORAGE_KEYS.salesLeadStats, null) || Object.values(getItem(STORAGE_KEYS.leads, {}) || {}).flat(); const mid = user?.linkedManagerId || ''; const now = new Date(Date.now() + 5 * 3600000); ms = window.MAVR_SALES_MONTH.monthSales(src, mid, now.toISOString().slice(0, 7)); } catch { ms = null; } }
        let vals = c.kpis.map(k => /Maoshim/.test(k[0]) ? sal : (k[0] === 'Oy sotuvi' && ms) ? `${ms.deals} ta` : (k[0] === 'Yangi lidlar' && ms) ? String(ms.leads) : '—');
        let subs = c.kpis.map(k => k[1]); let tasks = c.tasks;
        const d0 = window.tkDate(); const pad = x => String(x).padStart(2, '0'); const today = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`;
        const nowHm = `${pad(d0.getHours())}:${pad(d0.getMinutes())}`;
        // D-R2: o'qituvchi — o'z guruhlari (server faqat o'zinikini beradi), bugungi darslar, oy davomati
        if (r === 'teacher') {
            const [gr, ov] = await Promise.all([api('/api/groups').catch(() => null), api('/api/v2/attendance-overview').catch(() => null)]);
            const gs = (gr?.groups || gr || []).filter(g => g.status === 'active' && !g.archived);
            const wd = today >= '2026-12-31' && today <= '2027-01-03' ? 0 : d0.getDay() === 0 ? 7 : d0.getDay(); // dam olish kunlari — server/services/holidays.js
            const td = gs.filter(g => (g.weekdays || []).map(Number).includes(wd) && g.timeStart).sort((a, b) => String(a.timeStart).localeCompare(String(b.timeStart)));
            if (gr) {
                vals = [String(td.length), String(gs.reduce((a, g) => a + (g.counts?.active || 0), 0)), ov?.avg == null ? '—' : `${ov.avg}%`, sal];
                subs = [[...new Set(td.map(g => g.timeStart))].join(', ') || 'bugun dars yoʻq', `${gs.length} guruh`, subs[2], subs[3]];
                tasks = [...td.map(g => [`${g.name} · L— · ${g.timeStart}`, 'davomat']), ['Uy vazifasini tekshirish', '— ta']];
            }
        }
        // D-R3: yordamchi ustoz — Student App bronlari va bo'sh vaqtlar (assistant-sessions API)
        if (r === 'yordamchi') {
            const [bk, av] = await Promise.all([api(`/api/assistant-sessions/bookings?from=${today.slice(0, 8)}01&to=${today}`).catch(() => null), api('/api/assistant-sessions/availability').catch(() => null)]);
            if (bk) {
                const all = (bk.bookings || []).filter(b => b.status !== 'cancelled'); const mon = all.filter(b => String(b.date).slice(0, 7) === today.slice(0, 7));
                const tdy = all.filter(b => b.date === today).sort((a, b) => String(a.start).localeCompare(String(b.start)));
                const toM = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
                const slots = (av?.windows || []).reduce((a, w) => a + Math.max(0, Math.floor((toM(w.end) - toM(w.start)) / 30)), 0);
                vals = [String(tdy.length), av ? String(slots) : '—', String(mon.filter(b => b.status === 'done').length), String(mon.filter(b => b.status === 'missed').length)];
                const st = b => b.status === 'done' ? 'Oʻtdi' : b.status === 'missed' ? 'Kelmadi' : String(b.end || b.start) <= nowHm ? 'Oʻtdi / Kelmadi' : 'kutilmoqda';
                tasks = tdy.length ? tdy.map(b => [`${b.start} · ${b.studentName || 'oʻquvchi'}`, st(b)]) : [['Bugun mashgʻulot yoʻq', '—']];
            }
        }
        const kp = (k, v) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${k[2] ? `<img src="${IMG}${k[2]}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -${k[3]}s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${esc(k[0])}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${esc(k[1])}</span></div>`;
        const cell = (l, v) => `<div style="flex: 1; padding: 12px; border-radius: 16px; background: rgba(39,81,159,0.06)"><span style="font-size: 12px; color: #4A5873">${l}</span><div class="h" style="font-size: 18px; font-weight: 700">${esc(v)}</div></div>`;
        const sect = (t, body) => `<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2></div>${body}</section>`;
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">
<div class="g" style="border-radius: 18px; padding: 10px 14px; display: flex; gap: 10px; align-items: center; width: fit-content">${av ? `<img src="${esc(av)}" alt="" style="width: 36px; height: 36px; border-radius: 18px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">` : `<span style="width: 36px; height: 36px; border-radius: 18px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFFFFF; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0">${esc(ini)}</span>`}<div><span style="font-size: 11px; font-weight: 700; color: #27519F; text-transform: uppercase">${esc(c.role)}</span><div style="font-weight: 700; font-size: 14px">${esc(name)}</div></div><span style="margin-left: 10px"><span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(21,128,61,0.10); color: #15803D; white-space: nowrap">Bot ${user?.telegramChatId || user?.botLinked ? '✓' : '—'} · kanallar ✓</span></span></div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${c.kpis.map((k, i) => kp([k[0], subs[i], k[2], k[3]], vals[i])).join('')}</div>
${sect('Mening kunim', `<div style="display: flex; gap: 10px">${cell('Keldim', day?.in || '—')}${cell('Tushlik', '—')}${cell('Ketish', day?.out || '—')}${cell('Jarima', day?.penalty == null ? '—' : `${fmt(day.penalty)} soʻm`)}${cell('Maoshim (oy)', sal)}</div>`)}
<div style="display: grid; grid-template-columns: 1.3fr 1fr; gap: 14px">${sect('Vazifalarim', tasks.map(([a, b]) => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${esc(a)}</span><b>${esc(b)}</b></div>`).join(''))}${sect('Eslatma', `<p style="margin: 0; font-size: 14px; color: #33415C">${esc(c.note)}</p>`)}</div></div>`;
    }


    // ── D-S13: ROP ko'rinishi — jamoa kabineti (kanvas markupi) ──
    async function ropHome(el, user) {
        const name = String(user?.name || '—');
        shell().setTitle(`${name} jamoasi`, "ROP ko'rinishi — faqat o'z menejerlari");
        const t = await api('/api/leads/teams').catch(() => null);
        const members = Object.values(t?.teams || {}).flat().map(m => typeof m === 'string' ? m : (m?.name || m?.id || '')).filter(Boolean);
        const TABS = [['Lidlar', 'leads2', {}], ['Statistika', 'leads2', { leadsView: 'stats' }], ['Reyting', 'sales', { salesSection: 'rating' }], ['Kitoblar', 'books2', {}], ['Muassasalar', 'v2page', { v2page: 'institutions' }], ['Sotuv rejasi', 'sales', { salesSection: 'sales-plan' }], ['Jamoalar', 'leads2', { leadsView: 'teams' }]];
        const tab = (x, i) => `<a href="#" role="tab" data-i="${i}" aria-selected="${i === 2}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${i === 2 ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${x[0]}</a>`;
        const kp = (img, d, l, sub) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><img src="${IMG}${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -${d}s"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">—</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${sub}</span></div>`;
        const row = (i, n) => `<div style="display: flex; align-items: center; gap: 12px; padding: 12px 0; border-top: 1px solid rgba(22,35,59,0.07)"><b class="h" style="width: 26px; font-size: 18px; color: #27519F">${i}</b><span style="width: 40px; height: 40px; border-radius: 20px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFFFFF; font-size: 13px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">${esc(String(n).split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase() || '—')}</span><b style="flex: 1">${esc(n)}</b><span style="font-size: 13px">— sotuv · —</span></div>`;
        el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">
<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${TABS.map(tab).join('')}</div>
<div style="display: flex; gap: 8px"><span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(39,81,159,0.10); color: #1D3E7D; white-space: nowrap">Siz koʻrayotgan jamoa: ${esc(name)}</span></div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp('funnel.png', 0, 'Jamoa lidlari', 'bugun +—')}${kp('funnel.png', 1, 'Jamoa sotuvi', 'reja —')}${kp('chart.png', 2, 'Konversiya', 'jamoa')}${kp('coins.png', 3, 'Bonus fondi', 'oy oxirida')}</div>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Jamoa ichidagi reyting</h2></div>${(members.length ? members : ['—']).map((n, i) => row(i + 1, n)).join('')}</section></div>`;
        el.querySelectorAll('[data-i]').forEach(a => a.onclick = e => { e.preventDefault(); const x = TABS[a.dataset.i]; window.switchTab(x[1], x[2]); });
    }


    // ── Sotuv bo'limi tab paneli (D-S4, D-S13 kanvasidagi) ──
    const SALES_TABS = [['Lidlar', 'leads2', {}], ['Statistika', 'leads2', { leadsView: 'stats' }], ['Reyting', 'sales', { salesSection: 'rating' }], ['Kitoblar', 'books2', {}], ['Muassasalar', 'v2page', { v2page: 'institutions' }], ['Sotuv rejasi', 'sales', { salesSection: 'sales-plan' }], ['Jamoalar', 'leads2', { leadsView: 'teams' }]];
    const seg = (items, on, attr) => `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${items.map(([v, l]) => `<a href="#" role="tab" ${attr}="${v}" aria-selected="${v === on}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${v === on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`).join('')}</div>`;
    const salesTabs = on => seg(SALES_TABS.map((x, i) => [String(i), x[0]]), String(on), 'data-st');
    const bindSalesTabs = el => el.querySelectorAll('[data-st]').forEach(a => a.onclick = e => { e.preventDefault(); const x = SALES_TABS[a.dataset.st]; window.switchTab(x[1], x[2]); });
    function salesLeave() {
        const sec = document.getElementById('tab-sales'); const root = document.getElementById('v2SalesRoot');
        if (!sec || !root) return;
        root.remove(); [...sec.children].forEach(c => { c.style.display = c.dataset.v2hid === '1' ? '' : c.style.display; delete c.dataset.v2hid; });
    }
    rating.root = () => {
        const sec = document.getElementById('tab-sales'); if (!sec) return null;
        let root = document.getElementById('v2SalesRoot');
        if (!root) { [...sec.children].forEach(c => { if (c.style.display !== 'none') { c.dataset.v2hid = '1'; c.style.display = 'none'; } }); sec.insertAdjacentHTML('afterbegin', '<div id="v2SalesRoot" style="display:flex;flex-direction:column;gap:14px"></div>'); root = document.getElementById('v2SalesRoot'); }
        return root;
    };
    function rating({ period, rows, setPeriod, setSection }) {
        const root = rating.root(); if (!root) return;
        shell().setTitle('Sotuv boʻlimi', `Menejerlar reytingi · ${MONTHS[window.tkDate().getMonth()]}`);
        const so = n => `${fmt(n)} so'm`;
        const ava = (r, sz) => r.avatar ? `<img src="${esc(r.avatar)}" alt="" style="width: ${sz}px; height: ${sz}px; border-radius: ${sz / 2}px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">` : `<span style="width: ${sz}px; height: ${sz}px; border-radius: ${sz / 2}px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFFFFF; font-size: ${Math.round(sz / 3)}px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">${esc(initials(r.name))}</span>`;
        const pod = (r, i) => `<div class="${i ? 'g' : 'gd'}" style="border-radius: 24px; padding: 20px; display: grid; gap: 8px; justify-items: center; ${i ? '' : 'color: #FFFFFF; transform: translateY(-10px)'}">${ava(r, 56)}<span style="font-size: 13px; font-weight: 700; opacity: .8">${i + 1}-o'rin</span><span class="h" style="font-size: 18px; font-weight: 700">${esc(r.name)}</span><span style="font-size: 13px">${r.deals} ta to'lov · ${r.leads} lid</span><span class="h" style="font-size: 22px; font-weight: 700">${so(r.sales)}</span></div>`;
        const th = (t, a = 'right') => `<th scope="col" style="padding: 12px 14px; text-align: ${a}; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const td = (v, a = 'right') => `<td style="padding: 8px 14px; text-align: ${a}">${v}</td>`;
        const tr = r => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${td(`<div style="display: flex; gap: 10px; align-items: center">${ava(r, 30)}<b>${esc(r.name)}</b></div>`, 'left')}${td(r.leads)}${td(r.deals)}${td(r.leads ? Math.round(r.deals / r.leads * 100) + '%' : '—')}${td(so(r.sales))}${td(r.target ? Math.round(r.sales / r.target * 100) + '%' : '—')}</tr>`;
        root.innerHTML = `${salesTabs(2)}<div style="display: flex; gap: 8px">${seg([['kunlik', 'Kunlik'], ['haftalik', 'Haftalik'], ['oylik', 'Oylik']], period, 'data-per')}${seg([['leaderboard', 'Leaderboard'], ['bonuslar', 'Bonuslar'], ['bonus-history', 'Bonus olganlar']], 'leaderboard', 'data-sec')}</div>
<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px; align-items: end">${rows.slice(0, 3).map(pod).join('')}</div>
<section class="g" style="border-radius: 24px; padding: 6px 8px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Menejer', 'left')}${th('Lidlar')}${th("To'lovlar")}${th('Konversiya')}${th('Tushum')}${th('Rejaga yetish')}</tr></thead><tbody>${rows.map(tr).join('') || `<tr><td colspan="6" style="padding: 14px; color: #4A5873">—</td></tr>`}</tbody></table></section>`;
        bindSalesTabs(root);
        root.querySelectorAll('[data-per]').forEach(a => a.onclick = e => { e.preventDefault(); setPeriod(a.dataset.per); });
        root.querySelectorAll('[data-sec]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.sec !== 'leaderboard') setSection(a.dataset.sec); });
    }


    // ── Umumiy: bo'lim ichida V2 ildizi (eski bolalar yashiriladi, chiqishda tiklanadi) ──
    function takeRoot(secId) {
        const sec = document.getElementById(secId); if (!sec) return null;
        const rid = 'v2Root-' + secId; let root = document.getElementById(rid);
        if (!root) { [...sec.children].forEach(c => { if (c.style.display !== 'none') { c.dataset.v2hid = '1'; c.style.display = 'none'; } }); sec.insertAdjacentHTML('afterbegin', `<div id="${rid}" style="display:flex;flex-direction:column;gap:14px"></div>`); root = document.getElementById(rid); }
        return root;
    }
    function leaveRoot(secId) {
        const sec = document.getElementById(secId); const root = document.getElementById('v2Root-' + secId);
        if (!sec || !root) return;
        root.remove(); [...sec.children].forEach(c => { if (c.dataset.v2hid === '1') c.style.display = ''; delete c.dataset.v2hid; });
    }

    // ── D-T1: Ustoz davomati — joriy/oxirgi dars, o'quvchi kartochkalari ──
    const TA = { gid: null };
    async function teacherAttendance() {
        const el = takeRoot('tab-teachers-section'); if (!el) return;
        el.innerHTML = '<div class="v2-empty">Yuklanmoqda…</div>';
        const pad = n => String(n).padStart(2, '0');
        const d0 = window.tkDate(); const today = `${d0.getFullYear()}-${pad(d0.getMonth() + 1)}-${pad(d0.getDate())}`;
        let groups;
        try { const r = await api('/api/groups'); groups = (r.groups || r || []).filter(g => !g.archived && g.status !== 'archived'); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        // Ustoz — o'z guruhlari; qabulxona (administrator) — bugun darsi bor guruhlar (har guruhga so'rov ko'p bo'lmasin)
        const isTeacher = window.getCurrentUser?.()?.role === 'teacher';
        const subT = isTeacher ? 'Ustoz kabineti — bir bosishda belgilash' : 'Qabulxona — bugungi darslar davomati';
        if (!groups.length) { shell().setTitle('Davomat', subT); el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${isTeacher ? 'Sizga biriktirilgan guruh yoʻq' : 'Faol guruh yoʻq'}</div>`; return; }
        const wdT = d0.getDay() || 7;
        const cands = isTeacher ? groups : (() => { const t = groups.filter(g => (g.weekdays || []).map(Number).includes(wdT) || g.id === TA.gid); return t.length ? t : groups; })();
        // har guruhning bugungi yoki oxirgi dars sanasi; eng yaqinini tanlaymiz
        const months = [today.slice(0, 7), (() => { const d = new Date(d0); d.setDate(0); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; })()];
        const info = await Promise.all(cands.map(async g => {
            let best = null, att = null;
            for (const m of months) {
                const a = await api(`/api/groups/${encodeURIComponent(g.id)}/attendance?month=${m}`).catch(() => null);
                const ls = (a?.lessons || []).filter(x => x <= today); if (ls.length) { best = ls[ls.length - 1]; att = a; break; }
            }
            const n = (await api(`/api/groups/${encodeURIComponent(g.id)}`).catch(() => ({ members: [] }))).members?.filter(m => m.status === 'active').length || 0;
            return { g, date: best, att, n };
        }));
        const pick = info.find(x => x.g.id === TA.gid && x.date) || info.filter(x => x.date).sort((a, b) => (b.n >= 2) - (a.n >= 2) || b.date.localeCompare(a.date) || String(a.g.timeStart).localeCompare(String(b.g.timeStart)))[0];
        if (!pick) { el.innerHTML = '<div class="g v2-placeholder"><b>—</b>Dars sanasi topilmadi</div>'; return; }
        TA.gid = pick.g.id;
        const det = await api(`/api/groups/${encodeURIComponent(pick.g.id)}`).catch(() => ({ members: [] }));
        const all = (det.members || []).filter(m => m.status === 'active');
        // 2+6 (guruh tegi yoki o'quvchi 2+6 — server /attendance javobidagi twoSix.studentIds, yagona manba)
        const ts = pick.att?.twoSix || {}; const ts26 = new Set(ts.studentIds || []);
        const members = all.filter(m => !ts26.has(m.studentId)); const members26 = all.filter(m => ts26.has(m.studentId));
        const face = new Map((ts.face || []).filter(f => f.date === pick.date).map(f => [f.studentId, f.source]));
        const marks = new Map((pick.att?.marks || []).filter(m => m.date === pick.date).map(m => [m.studentId, m.status]));
        const g = pick.g; const end = toMinT(g.timeStart) + (Number(g.duration) || 90);
        const WD2 = ['Ya', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha'];
        const lessonNo = (pick.att?.lessons || []).indexOf(pick.date) + 1;
        shell().setTitle(`Davomat · ${g.name}`, subT);
        const ST = [['present', 'Keldi', '#15803D', 'rgba(21,128,61,0.12)', '#15803D'], ['late', 'Kechikdi', '#9A3412', 'rgba(194,65,12,0.12)', '#9A3412'], ['excused', 'Sababli', '#1D3E7D', 'rgba(39,81,159,0.12)', '#1D3E7D'], ['absent', "Yo'q", '#B42318', 'rgba(180,35,24,0.12)', '#B42318']];
        // 2+6: Keldi/Yo'q/Sababli — oddiydek (ustoz belgilaydi); Face ID (twosix_faceid) — alohida belgi, faqat ko'rish
        const face26 = m => `<span style="display: flex; flex-wrap: wrap; column-gap: 6px; row-gap: 2px; align-items: center; margin-top: 2px; font-size: 12px; color: #4A5873; white-space: nowrap">${face.has(m.studentId) ? '<span style="padding: 3px 8px; border-radius: 8px; background: rgba(21,128,61,0.1); color: #15803D; font-weight: 700">Face ID ✓</span>' : '<span style="padding: 3px 8px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #4A5873; font-weight: 700">Face ID kutilmoqda</span>'}faqat koʻrish</span>`;
        const card = (m, is26) => { const s = marks.get(m.studentId); const o = ST.find(x => x[0] === s);
            return `<article class="g" style="border-radius: 22px; padding: 16px; display: grid; gap: 12px; ${o ? `outline: 2px solid ${o[2]}` : ''}"><div style="display: flex; gap: 12px; align-items: center">${shell().avatar(m.name, 48, { src: m.avatarUrl || '' })}<div style="flex: 1; min-width: 0"><b style="font-size: 14px; display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(m.name)}</b>${is26 ? face26(m) : '<span style="font-size: 12px; color: #4A5873">Ilovada · — · seriya —</span>'}</div></div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 6px">${ST.map(x => `<button type="button" data-sid="${esc(m.studentId)}" data-st="${x[0]}" aria-pressed="${s === x[0]}" style="height: 40px; border-radius: 12px; border: 0; font-size: 12px; font-weight: 700; ${s === x[0] ? `background: ${x[2]}; color: #FFFFFF` : `background: ${x[3]}; color: ${x[4]}`}">${x[1]}</button>`).join('')}</div></article>`; };
        const sec26 = members26.length ? `<h2 class="h" style="margin: 4px 0 0; font-size: 17px">2+6 oʻquvchilar</h2><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${members26.map(m => card(m, true)).join('')}</div>` : '';
        const sw = info.filter(x => x.date && x.n >= 2).length > 1 ? `<select id="taGroup" class="g" style="height:36px;border-radius:12px;padding:0 10px;align-self:flex-start">${info.filter(x => x.date).map(x => `<option value="${esc(x.g.id)}" ${x.g.id === g.id ? 'selected' : ''}>${esc(x.g.name)} · ${esc(x.date)}</option>`).join('')}</select>` : '';
        el.innerHTML = `<div style="display: flex; gap: 16px; align-items: center"><section class="gd" style="flex: 1; border-radius: 24px; padding: 18px 22px; color: #FFFFFF; display: flex; gap: 24px; align-items: center"><div><span style="font-size: 12px; color: #D5E1F7; font-weight: 700; text-transform: uppercase">${pick.date === today ? 'Hozirgi dars' : `Oxirgi dars · ${esc(pick.date)}`}</span><div class="h" style="font-size: 24px; font-weight: 700">${esc(g.name)} · ${esc(g.timeStart || '—')}–${hmT(end)}</div><span style="font-size: 13px; color: #E6EDF9">${(g.weekdays || []).map(w => WD2[w % 7]).join('-')} · ${esc(String(g.roomId || '—').replace(/^room-/, ''))}-xona · ${lessonNo || '—'}-dars</span></div><div style="margin-left: auto; text-align: right"><div class="h" style="font-size: 34px; font-weight: 700">${all.filter(m => marks.has(m.studentId)).length}/${all.length}</div><span style="font-size: 12.5px; color: #D5E1F7">belgilandi${members26.length ? ` · 2+6 Face ID: ${members26.filter(m => face.has(m.studentId)).length}/${members26.length}` : ''}</span></div></section>
<div style="display: grid; gap: 8px"><button type="button" id="taAll" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28)"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>Hammasi keldi</button><button type="button" id="taSave" class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/></svg>Saqlash va ilovada ${lessonNo || '—'}-darsni ochish</button></div></div>
${sw}<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${members.map(m => card(m, false)).join('') || (members26.length ? '' : '<div class="g v2-placeholder"><b>—</b>Guruhda oʻquvchi yoʻq</div>')}</div>${sec26}
<p style="margin: 0; font-size: 13px; color: #4A5873">Saqlangach: kelganlarga ilovada dars ochiladi, kelmaganlarning ota-onasiga bot xabar yuboradi, 2+6 o'quvchilarining subsidiya hisobi yangilanadi.</p>`;
        const gp = `/api/groups/${encodeURIComponent(g.id)}/attendance`;
        el.querySelectorAll('[data-st]').forEach(b => b.onclick = async () => {
            const cur = marks.get(b.dataset.sid);
            try { await api(gp, { method: 'PUT', body: JSON.stringify({ studentId: b.dataset.sid, date: pick.date, status: cur === b.dataset.st ? '' : b.dataset.st }) }); teacherAttendance(); } catch (e) { window.showMiniToast?.(e.message, 3500); }
        });
        el.querySelector('#taAll').onclick = async () => { try { await api(gp + '/all-present', { method: 'POST', body: JSON.stringify({ date: pick.date }) }); teacherAttendance(); } catch (e) { window.showMiniToast?.(e.message, 3500); } };
        el.querySelector('#taSave').onclick = () => window.showMiniToast?.('Davomat saqlandi', 2500);
        el.querySelector('#taGroup')?.addEventListener('change', e => { TA.gid = e.target.value; teacherAttendance(); });
    }
    const toMinT = t => Number(String(t || '0:0').split(':')[0]) * 60 + Number(String(t || '0:0').split(':')[1] || 0);
    const hmT = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;


    // ── D-S7: Sotuv rejasi · Jamoaviy · Plan — kanvas markupi ──
    function salesPlan({ get, save, metrics, periods, setMain, setView }) {
        const root = rating.root(); if (!root) return;
        shell().setTitle('Sotuv boʻlimi', 'Prognoz kalkulyatori: lid, konversiya va budjet');
        const p = get();
        const inp = (l, k, v) => `<label style="display: grid; gap: 6px; font-size: 12.5px; color: #4A5873">${l}<input data-k="${k}" type="number" min="0" step="any" value="${esc(v)}" style="height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.12); background: rgba(255,255,255,0.8); padding: 0 12px; font-size: 15px; font-weight: 600; color: #16233B; box-sizing: content-box"></label>`;
        const row = (l, v) => `<div style="display: flex; justify-content: space-between; padding: 12px 0; border-top: 1px solid rgba(255,255,255,0.12)"><span style="color: #D5E1F7">${l}</span><b>${v}</b></div>`;
        const res = () => { const pl = get(); const m = metrics(pl, pl.duration).davr; const segs = periods(pl.duration).filter(x => x.key !== 'full');
            return `<h2 class="h" style="margin: 0 0 8px; font-size: 18px">Natija · ${MONTHS[window.tkDate().getMonth()]}</h2>${row('Kerakli lidlar', fmt(m.lidSoni))}${row("Kutilgan to'lovlar", fmt(m.sotuvSoni))}${row('Tushum', `${fmt(m.sotuvSumma)} so'm`)}${row('Reklama budjeti', `${fmt(m.budjet)} so'm`)}${row(segs.map(x => x.label).join(' / '), segs.map(x => fmt(metrics(pl, x.days).davr.sotuvSoni)).join(' / '))}`; };
        root.innerHTML = `${salesTabs(5)}<div style="display: flex; gap: 8px">${seg([['jamoaviy', 'Jamoaviy'], ['individual', 'Individual']], 'jamoaviy', 'data-main')}${seg([['plan', 'Plan'], ['fakt', 'Fakt']], 'plan', 'data-view')}</div>
<div style="display: grid; grid-template-columns: 1.4fr 1fr; gap: 16px"><section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Parametrlar</h2></div><div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px">${inp('Menejerlar soni', 'managers', p.managers)}${inp('Kunlik lid (1 menejerga)', 'leadsPerDay', p.leadsPerDay)}${inp('Muddat (kun)', 'duration', p.duration)}${inp('Lid narxi', 'leadCost', p.leadCost)}${inp("O'rtacha chek", 'avgCheck', p.avgCheck)}${inp('Konversiya', 'conv', p.conversions.mid)}</div></section><section class="gd" id="v2SpRes" style="border-radius: 24px; padding: 22px; color: #FFFFFF">${res()}</section></div>`;
        bindSalesTabs(root);
        root.querySelectorAll('[data-main]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.main !== 'jamoaviy') setMain(a.dataset.main); });
        root.querySelectorAll('[data-view]').forEach(a => a.onclick = e => { e.preventDefault(); if (a.dataset.view !== 'plan') setView(a.dataset.view); });
        root.querySelectorAll('[data-k]').forEach(i => i.addEventListener('input', () => { const v = Number(i.value) || 0; save(i.dataset.k === 'conv' ? { conversions: { mid: v } } : { [i.dataset.k]: v }); root.querySelector('#v2SpRes').innerHTML = res(); }));
    }


    // ── D-J1: Dars jadvali · Hafta — guruhlar, ustoz ranglari ──
    const TT = { t: '', c: '' };
// ── D-J3e (kanvas 1:1): tepada xonalar, chapda toq/juft juftliklar; guruh bosilsa qisqa ma'lumot (D-J3p) ──
    const RG_FLAGS = {"english": "<svg aria-label=\"Ingliz tili\" role=\"img\" width=\"26\" height=\"18\" viewBox=\"0 0 38 20\" preserveAspectRatio=\"none\" style=\"display:block;border-radius:4px\"><rect width=\"38\" height=\"20\" fill=\"#fff\"/><rect y=\"0.00\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"3.08\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"6.15\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"9.23\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"12.31\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"15.38\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect y=\"18.46\" width=\"38\" height=\"1.54\" fill=\"#B22234\"/><rect width=\"15.2\" height=\"10.77\" fill=\"#3C3B6E\"/><circle cx=\"1.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"4.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"7.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"10.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"13.6\" cy=\"1.4\" r=\".55\" fill=\"#fff\"/><circle cx=\"3.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"6.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"9.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"12.1\" cy=\"3.5\" r=\".55\" fill=\"#fff\"/><circle cx=\"1.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"4.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"7.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"10.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"13.6\" cy=\"5.7\" r=\".55\" fill=\"#fff\"/><circle cx=\"3.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"6.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"9.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"12.1\" cy=\"7.8\" r=\".55\" fill=\"#fff\"/><circle cx=\"1.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"4.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"7.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"10.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/><circle cx=\"13.6\" cy=\"10.0\" r=\".55\" fill=\"#fff\"/></svg>", "german": "<svg aria-label=\"Nemis tili\" role=\"img\" width=\"26\" height=\"18\" preserveAspectRatio=\"none\" viewBox=\"0 0 5 3\" style=\"display:block;border-radius:4px\"><path d=\"M0 0h5v3H0z\" fill=\"#FFCE00\"/><path d=\"M0 0h5v2H0z\" fill=\"#DD0000\"/><path d=\"M0 0h5v1H0z\" fill=\"#000\"/></svg>", "korean": "<svg aria-label=\"Koreys tili\" role=\"img\" width=\"26\" height=\"18\" preserveAspectRatio=\"none\" viewBox=\"0 0 36 24\" style=\"display:block;border-radius:4px\"><path d=\"M0 0h36v24H0z\" fill=\"#fff\"/><g transform=\"translate(18 12) rotate(33.7)\"><path d=\"M-6 0a6 6 0 0 1 12 0z\" fill=\"#CD2E3A\"/><path d=\"M-6 0a6 6 0 0 0 12 0z\" fill=\"#0047A0\"/><circle cx=\"-3\" r=\"3\" fill=\"#CD2E3A\"/><circle cx=\"3\" r=\"3\" fill=\"#0047A0\"/></g><g fill=\"#000\"><path d=\"M4 4.5l4-2.7.6.9-4 2.7zM4.8 5.7l4-2.7.6.9-4 2.7zM5.6 6.9l4-2.7.6.9-4 2.7z\"/><path d=\"M27.4 19.5l4-2.7.6.9-4 2.7zM26.6 18.3l4-2.7.6.9-4 2.7zM25.8 17.1l4-2.7.6.9-4 2.7z\"/><path d=\"M26 4.2l.6-.9 4 2.7-.6.9zM27.6 6.6l.6-.9 4 2.7-.6.9zM24.8 6l.6-.9 4 2.7-.6.9z\"/><path d=\"M4 19.5l.6-.9 4 2.7-.6.9zM5.6 17.1l.6-.9 4 2.7-.6.9zM4.8 18.3l.6-.9 4 2.7-.6.9z\"/></g></svg>"};
    const RG = { st: 'all', lang: '', t: '' };
    const RG_SLOTS = [['09:00', '10:30', 0], ['10:30', '12:00', 81], ['14:00', '15:30', 196], ['15:30', '17:00', 277], ['17:00', '18:30', 358], ['18:30', '20:00', 439]];
    const rgMin = t => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };
    const RG_BTN = 'height:34px;border-radius:12px;background:#fff;border:1px solid rgba(22,35,59,.08);box-shadow:0 2px 8px rgba(22,35,59,.06)';
    const RG_MON = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
    async function roomGrid() {
        const el = takeRoot('tab-timetable'); if (!el) return;
        shell().setTitle('Dars jadvali', '');
        let d;
        try { d = await api('/api/groups'); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        if (!el.isConnected) return;
        const rooms = (d.settings?.rooms || []).filter(r => /^\d+-xona$/.test(r.name) || /^room-\d+$/.test(r.id)).sort((a, b) => parseInt(a.name) - parseInt(b.name));
        const courses = d.settings?.courses || [];
        const today = d.today || new Date().toISOString().slice(0, 10);
        const langOf = g => { const c = courses.find(x => x.id === g.courseId); return c?.lang || g.salesLang || ''; };
        const stOf = g => g.archived || (g.endDate && g.endDate < today) ? 'finished' : g.opening || (g.startDate && g.startDate > today) ? 'upcoming' : 'active';
        const staff = (() => { try { const v = window.getItem?.(window.STORAGE_KEYS.hrEmployees, []); return Array.isArray(v) ? v : (v?.items || []); } catch { return []; } })();
        const tName = id => staff.find(e => e.id === id)?.name || '';
        const all = (d.groups || []).filter(g => stOf(g) !== 'finished' && g.timeStart);
        // Xonasi hali belgilanmagan guruhlar ham ko'rinsin — alohida «Xonasiz» ustunida (Abdulloh, 2026-12-23)
        const noRoom = g => !rooms.some(r => r.id === g.roomId); const NRW = all.some(noRoom) ? 124 : 0;
        const teachers = [...new Set(all.map(g => g.teacherId).filter(Boolean))];
        const draw = () => {
            const list = all.filter(g => (RG.st === 'all' || stOf(g) === RG.st) && (!RG.lang || langOf(g) === RG.lang) && (!RG.t || g.teacherId === RG.t || g.secondTeacherId === RG.t));
            const chip = id => { const n = tName(id); if (!n) return ''; const url = shell()?.avatarUrl?.(id) || ''; return `<span style="display:flex;align-items:center;gap:5px;min-width:0">${url ? `<img src="${esc(url)}" alt="" style="width:18px;height:18px;border-radius:50%;object-fit:cover;flex-shrink:0;box-shadow:0 0 0 1.5px #fff,0 1px 3px rgba(22,35,59,.25)">` : ''}<span style="font-size:11.5px;font-weight:600;color:#16233B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(n.split(' ')[0])}</span></span>`; };
            const flag = l => RG_FLAGS[l] ? `<span style="width:16px;height:16px;border-radius:50%;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 0 0 1.5px #fff,0 1px 3px rgba(22,35,59,.25);flex-shrink:0"><span style="display:block;transform:scale(1.15)">${RG_FLAGS[l].replace('width="26" height="18"', 'width="18" height="12"')}</span></span>` : '';
            const block = (dayKey, label, sub) => {
                const inDay = list.filter(g => dayKey === 'toq' ? (g.days === 'toq' || (g.weekdays || []).some(w => [1, 3, 5].includes(w))) : (g.days === 'juft' || (g.weekdays || []).some(w => [2, 4, 6].includes(w))));
                const col = r => {
                    const gs = inDay.filter(g => g.roomId === r.id);
                    const used = new Set(); const cards = gs.map(g => {
                        const st = rgMin(g.timeStart); const dur = Number(g.duration) || 90;
                        let i = RG_SLOTS.findIndex(([a, b]) => st < rgMin(b) && st + dur > rgMin(a)); if (i < 0) i = st < 600 ? 0 : RG_SLOTS.length - 1;
                        let span = 1; while (i + span < RG_SLOTS.length && rgMin(RG_SLOTS[i + span][0]) < st + dur && RG_SLOTS[i + span][2] - RG_SLOTS[i + span - 1][2] === 81) span++;
                        for (let k = 0; k < span; k++) used.add(i + k);
                        const top = RG_SLOTS[i][2] + 4; const h = RG_SLOTS[i + span - 1][2] + 77 - top;
                        const up = stOf(g) === 'upcoming'; const n = g.counts?.active || 0;
                        const bg = up ? 'background:#E9F7EF;border:1px solid rgba(31,157,85,.25)' : 'background:linear-gradient(180deg,#FFFFFF,#F5F8FE);border:1px solid rgba(39,81,159,.14);box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 4px 12px rgba(22,35,59,.07)';
                        const sd = g.startDate ? `${Number(g.startDate.slice(8, 10))}-${RG_MON[Number(g.startDate.slice(5, 7)) - 1]}` : '';
                        return `<button type="button" data-rg="${esc(g.id)}" style="position:absolute;left:0;right:0;top:${top}px;height:${h}px;box-sizing:border-box;border-radius:12px;${bg};overflow:hidden;padding:10px 8px 6px 12px;display:flex;flex-direction:column;gap:${span > 1 ? 12 : 8}px;text-align:left;cursor:pointer;font:inherit">
<div style="display:flex;align-items:center;justify-content:space-between;gap:4px"><b class="h" style="font-size:14px;color:${up ? '#16233B' : '#1D3E7D'};white-space:nowrap">${esc(g.name)}</b><span style="display:inline-flex;align-items:center;gap:3px;font-size:11px;font-weight:700;color:#4A5873"><svg aria-hidden="true" width="11" height="11" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="7.5" r="4.5"/><path d="M3.5 21c0-4.7 3.8-8 8.5-8s8.5 3.3 8.5 8z"/></svg>${n}</span>${flag(langOf(g))}</div>${chip(g.teacherId)}${g.secondTeacherId && span > 1 ? `<div style="border-top:1px solid rgba(43,91,215,.15);padding-top:10px;margin-top:auto">${chip(g.secondTeacherId)}</div>` : ''}${up && sd ? `<span style="align-self:flex-start;font-size:10px;font-weight:700;color:#fff;background:#1F9D55;padding:2px 7px;border-radius:20px">Ochiladi ${sd}</span>` : ''}</button>`;
                    }).join('');
                    const free = RG_SLOTS.map(([a], k) => used.has(k) ? '' : `<button type="button" data-rg-free="${esc(r.id)}|${a}|${dayKey}" aria-label="${esc(r.name)} ${a} bo'sh, guruh ochish" style="position:absolute;left:0;right:0;top:${RG_SLOTS[k][2] + 4}px;height:73px;border:0;background:rgba(255,255,255,.35);border-radius:12px;color:rgba(39,81,159,.3);font-size:18px;cursor:pointer">+</button>`).join('');
                    return `<div style="position:relative;width:102px;height:520px;flex-shrink:0">${free}${cards}</div>`;
                };
                const loose = !NRW ? '' : `<div style="position:relative;width:${NRW}px;height:520px;flex-shrink:0">${RG_SLOTS.map(([a, b, t], i) => {
                    const gs = inDay.filter(noRoom).filter(g => { const m = rgMin(g.timeStart); let k = RG_SLOTS.findIndex(x => m < rgMin(x[1])); if (k < 0) k = RG_SLOTS.length - 1; return k === i; });
                    if (!gs.length) return '';
                    const one = gs.length === 1;
                    return `<div style="position:absolute;left:0;right:0;top:${t + 4}px;height:73px;display:flex;flex-direction:column;gap:3px;overflow:auto">${gs.map(g => `<button type="button" data-rg="${esc(g.id)}" title="${esc(g.name)} · ${esc(g.timeStart)} · xona belgilanmagan" style="flex:1 0 22px;min-width:0;box-sizing:border-box;border-radius:${one ? 12 : 8}px;background:#FFF8E6;border:1px dashed #E0A83A;padding:${one ? '8px 8px 6px 10px' : '0 7px 0 9px'};display:flex;flex-direction:column;justify-content:center;gap:8px;text-align:left;cursor:pointer;font:inherit"><span style="display:flex;align-items:center;justify-content:space-between;gap:4px;width:100%"><b class="h" style="font-size:${one ? 14 : 12.5}px;color:#16233B;white-space:nowrap">${esc(g.name)}</b><span style="font-size:11px;font-weight:700;color:#4A5873;white-space:nowrap">${g.counts?.active || 0} ta</span>${flag(langOf(g))}</span>${one ? chip(g.teacherId) : ''}</button>`).join('')}</div>`;
                }).join('')}</div>`;
                const lines = RG_SLOTS.map(([, , t]) => `<div style="position:absolute;left:100px;right:0;top:${t}px;border-top:1px solid rgba(22,35,59,.05)"></div>`).join('');
                const times = RG_SLOTS.map(([a, b, t]) => `<div style="position:absolute;top:${t}px;height:81px;display:flex;align-items:center;gap:5px;font-size:12.5px;font-variant-numeric:tabular-nums;white-space:nowrap"><b style="color:#16233B">${a}</b><span style="color:#8A97AE">–</span><b style="color:#64748B;font-weight:600">${b}</b></div>`).join('');
                return `<div style="display:flex;align-items:center;gap:10px;margin:18px 0 10px"><span class="h" style="font-size:15px;font-weight:700;color:#16233B">${label}</span><span style="font-size:12px;font-weight:600;color:#3568C4;background:#E6EEFB;padding:3px 10px;border-radius:20px">${sub}</span><span style="flex:1;height:1px;background:rgba(22,35,59,.08)"></span></div><div style="position:relative;display:flex;gap:6px">${lines}<div style="position:absolute;left:0;right:0;top:165px;height:28px;border-radius:10px;background:repeating-linear-gradient(135deg,rgba(39,81,159,.06) 0 7px,transparent 7px 14px);display:flex;align-items:center;justify-content:center;gap:8px;font-size:11.5px;font-weight:700;color:#5B6B88;letter-spacing:.04em;pointer-events:none">TUSHLIK <span style="font-weight:500;letter-spacing:0">12:00 – 14:00</span></div><div style="position:relative;width:100px;height:520px;flex-shrink:0">${times}</div>${loose}${rooms.map(col).join('')}</div>`;
            };
            const roomHead = `<div style="display:flex;gap:6px;align-items:center;position:sticky;top:-18px;z-index:5;padding:18px 18px 8px;margin:-18px -18px 0;border-radius:24px 24px 0 0;background:#F6F9FE"><div style="width:100px;flex-shrink:0;font-size:11px;font-weight:700;color:#8A97AE;letter-spacing:.08em">VAQT</div>${NRW ? `<div style="width:${NRW}px;box-sizing:border-box;flex-shrink:0;height:40px;display:flex;align-items:center;justify-content:center;border-radius:12px;background:#FFF8E6;border:1px dashed #E0A83A;font-size:13px;font-weight:700;color:#8A5A00">Xonasiz</div>` : ''}${rooms.map(r => `<div style="width:102px;flex-shrink:0;height:40px;display:flex;align-items:center;justify-content:center;gap:6px;border-radius:12px;background:#fff;border:1px solid rgba(22,35,59,.08);box-shadow:0 2px 8px rgba(22,35,59,.06)"><span class="h" style="font-size:16px;font-weight:700;color:#1D3E7D">${esc(String(parseInt(r.name) || r.name))}</span><span style="font-size:12px;font-weight:600;color:#6B7A95">xona</span></div>`).join('')}</div>`;
            const tab = (k, l) => `<button type="button" role="tab" data-rg-st="${k}" aria-selected="${RG.st === k}" style="height:34px;padding:0 14px;border-radius:10px;border:0;font-size:13px;cursor:pointer;${RG.st === k ? 'font-weight:700;background:#16233B;color:#fff' : 'font-weight:500;background:transparent;color:#33415C'}">${l}</button>`;
            const lb = l => `<button type="button" data-rg-lang="${l}" aria-pressed="${RG.lang === l}" style="${RG_BTN};display:inline-flex;align-items:center;padding:0 5px;cursor:pointer;${RG.lang === l ? 'background:#16233B' : ''}"><span style="display:block;padding:2px;border-radius:7px;background:#F3F6FC"><span style="display:block;border-radius:4px;overflow:hidden">${RG_FLAGS[l]}</span></span></button>`;
            const tsel = `<label style="${RG_BTN};position:relative;padding:0 12px 0 10px;font-size:13px;font-weight:700;color:#1D3E7D;display:inline-flex;align-items:center;gap:7px;cursor:pointer"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="9" cy="8" r="3.2"/><path d="M3 20c0-3.3 2.7-5.5 6-5.5s6 2.2 6 5.5"/><circle cx="17" cy="9" r="2.4"/><path d="M16 14.6c2.8.2 5 2 5 4.9"/></svg>${RG.t ? esc(tName(RG.t).split(' ')[0]) : 'Ustozlar'}<svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 9l6 6 6-6"/></svg><select data-rg-t aria-label="Ustoz" style="position:absolute;inset:0;opacity:0;cursor:pointer"><option value="">Hamma ustozlar</option>${teachers.map(id => `<option value="${esc(id)}"${RG.t === id ? ' selected' : ''}>${esc(tName(id) || id)}</option>`).join('')}</select></label>`;
            el.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px;height:calc(100vh - 145px);min-height:420px"><div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;flex:none"><div class="g" role="tablist" style="display:flex;gap:4px;padding:4px;border-radius:14px">${tab('all', 'Hammasi')}${tab('upcoming', 'Ochilayotgan')}${tab('active', 'Mavjud')}</div><div style="margin-left:auto;display:flex;gap:6px">${tsel}<button type="button" data-rg-lang="pmt" style="${RG_BTN};padding:0 14px;font-size:13px;font-weight:800;letter-spacing:.03em;cursor:pointer;${RG.lang === 'pmt' ? 'background:#16233B;color:#fff' : 'color:#1D3E7D'}">PMT</button>${lb('english')}${lb('german')}${lb('korean')}</div></div><section class="g" style="border-radius:24px;padding:18px 18px 22px;overflow:auto;flex:1;min-height:0;overscroll-behavior:contain">${roomHead}${block('toq', 'Toq kunlar', 'Du · Chor · Ju')}${block('juft', 'Juft kunlar', 'Se · Pay · Sha')}</section></div>`;
            el.querySelectorAll('[data-rg-st]').forEach(b => b.onclick = () => { RG.st = b.dataset.rgSt; draw(); });
            el.querySelectorAll('[data-rg-lang]').forEach(b => b.onclick = () => { RG.lang = RG.lang === b.dataset.rgLang ? '' : b.dataset.rgLang; draw(); });
            el.querySelector('[data-rg-t]').onchange = e => { RG.t = e.target.value; draw(); };
            el.querySelectorAll('[data-rg-free]').forEach(b => b.onclick = () => { window.switchTab('guruhlar'); setTimeout(() => window.openStudyGroupForm?.(null), 400); });
            el.querySelectorAll('[data-rg]').forEach(b => b.onclick = () => rgPopover(b, all.find(g => g.id === b.dataset.rg), { tName, langOf, stOf, rooms }));
        };
        draw();
    }
    function rgPopover(anchor, g, { tName, langOf, stOf, rooms }) {
        document.querySelectorAll('.rg-pop').forEach(x => x.remove()); if (!g) return;
        const LN = { english: 'Ingliz tili', german: 'Nemis tili', korean: 'Koreys tili', pmt: 'PMT' };
        const r = rooms.find(x => x.id === g.roomId); const n = g.counts?.active || 0; const cap = g.target || r?.capacity || '';
        const end = (() => { const m = rgMin(g.timeStart) + (Number(g.duration) || 90); return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; })();
        const row = (k, v) => `<div style="display:flex;justify-content:space-between;padding:7px 0;border-top:1px solid rgba(22,35,59,.06);font-size:13px"><span style="color:#4A5873">${k}</span><span style="color:#16233B;font-weight:600">${v}</span></div>`;
        const tn = tName(g.teacherId); const url = shell()?.avatarUrl?.(g.teacherId) || '';
        const up = stOf(g) === 'upcoming';
        const pop = document.createElement('div'); pop.className = 'rg-pop';
        pop.style.cssText = 'position:fixed;width:320px;padding:18px;background:#fff;border:1px solid rgba(22,35,59,.08);border-radius:20px;box-shadow:0 24px 60px rgba(22,35,59,.22);z-index:1200;font-family:Inter,sans-serif';
        pop.innerHTML = `<div style="display:flex;align-items:center;gap:8px"><span style="padding:3px 10px;border-radius:999px;background:#16233B;color:#fff;font-size:12px;font-weight:700">${esc(g.name)}</span><b style="font-size:15px;color:#16233B">${esc(LN[langOf(g)] || '')}</b>${g.level ? `<span style="color:#4A5873;font-size:13px">· ${esc(g.level)}</span>` : ''}<span style="flex:1"></span><button type="button" data-x aria-label="Yopish" style="border:0;background:transparent;font-size:18px;color:#8A94A8;cursor:pointer">×</button></div>
<div style="display:flex;align-items:center;gap:10px;margin:14px 0 10px">${url ? `<img src="${esc(url)}" alt="" style="width:36px;height:36px;border-radius:18px;object-fit:cover">` : ''}<div><div style="font-size:14px;font-weight:600;color:#16233B">${esc(tn || '—')}</div><div style="font-size:12px;color:#4A5873">Ustoz</div></div></div>
${row('Kunlar', `${g.days === 'toq' ? 'Toq' : g.days === 'juft' ? 'Juft' : ''} · ${esc(g.timeStart)}–${end}`)}${row('Xona', esc(r?.name || '—'))}${row(up ? 'Yozilganlar' : "O‘quvchilar", `${n}${cap ? ' / ' + cap : ''}`)}${up && g.startDate ? row('Ochilish', esc(g.startDate)) : ''}
<button type="button" data-open style="margin-top:14px;width:100%;height:40px;border-radius:12px;border:0;background:#16233B;color:#fff;font-size:13.5px;font-weight:700;cursor:pointer">Guruhni to‘liq ko‘rish ›</button>`;
        document.body.appendChild(pop);
        const b = anchor.getBoundingClientRect();
        let left = b.right + 12; if (left + 330 > innerWidth) left = b.left - 332;
        pop.style.left = `${Math.max(8, left)}px`; pop.style.top = `${Math.max(8, Math.min(innerHeight - pop.offsetHeight - 8, b.top - 10))}px`;
        const close = () => { pop.remove(); document.removeEventListener('mousedown', out, true); };
        const out = e => { if (!pop.contains(e.target)) close(); };
        setTimeout(() => document.addEventListener('mousedown', out, true), 0);
        pop.querySelector('[data-x]').onclick = close;
        pop.querySelector('[data-open]').onclick = () => { close(); window.switchTab('guruhlar', { groupId: g.id }); };
    }

    async function timetableWeek() {
        if (!window.__v2ttOld) return roomGrid();
        const el = takeRoot('tab-timetable'); if (!el) return;
        shell().setTitle('Dars jadvali', "Ingliz tili · hafta koʻrinishi · ustozlar ranglarda");
        let groups = [];
        let courses = [];
        try { const [r, o] = await Promise.all([api('/api/groups'), api('/api/students/options').catch(() => null)]); groups = (r.groups || r || []).filter(g => !g.archived && g.status !== 'archived' && g.timeStart); courses = o?.courses || []; } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        const emps = (() => { try { const v = getItem(STORAGE_KEYS.hrEmployees, []); return Array.isArray(v) ? v : (v?.items || []); } catch { return []; } })();
        const tName = id => String(emps.find(e => e.id === id)?.name || '—').split(' ')[0];
        const COL = ['#27519F', '#7C3AED', '#0E7490', '#B45309', '#15803D', '#BE185D'];
        const tIds = [...new Set(groups.map(g => g.teacherId || ''))]; // ranglar filtrdan oldin — ustoz rangi o'zgarmaydi
        const tOpts = tIds.filter(Boolean).map(id => [id, String(emps.find(e => e.id === id)?.name || id)]);
        const cOpts = [...new Set(groups.map(g => g.courseId).filter(Boolean))].map(id => [id, courses.find(c => c.id === id)?.name || id]);
        if (TT.t && !tIds.includes(TT.t)) TT.t = ''; if (TT.c && !cOpts.some(o => o[0] === TT.c)) TT.c = '';
        groups = groups.filter(g => (!TT.t || g.teacherId === TT.t || g.secondTeacherId === TT.t) && (!TT.c || g.courseId === TT.c));
        // Standart dars vaqtlari (qaror: 09:00/10:30/14:00/15:30/17:00). Jadvalga to'g'ri kelmaydigan guruh (masalan 17:30)
        // eng yaqin qatorda o'z vaqti bilan ko'rsatiladi — qatorlar soni kanvasdagidek 5 ta qoladi
        const times = ['09:00', '10:30', '14:00', '15:30', '17:00'];
        const toM = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
        const slotOf = t => times.reduce((b, x) => Math.abs(toM(x) - toM(t)) < Math.abs(toM(b) - toM(t)) ? x : b, times[0]);
        const chip = g => `<div style="border-radius: 10px; padding: 6px 8px; background: ${COL[tIds.indexOf(g.teacherId || '') % COL.length]}; color: #FFFFFF; font-size: 12px"><b>${esc(g.name)}</b> · ${esc(tName(g.teacherId))}${times.includes(g.timeStart) ? '' : ` · ${esc(g.timeStart)}`}</div>`;
        const cell = (t, wd) => `<div class="g" style="border-radius: 14px; min-height: 92px; padding: 6px; display: grid; gap: 5px; align-content: start; box-sizing: content-box">${groups.filter(g => slotOf(g.timeStart) === t && (g.weekdays || []).includes(wd)).map(chip).join('')}</div>`;
        const tab = (v, l) => `<a href="#" role="tab" data-ttv="${v}" aria-selected="${v === 'week'}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${v === 'week' ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`;
        const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        el.innerHTML = `<div style="display: flex; gap: 8px; align-items: center"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${tab('week', 'Hafta')}${tab('month', 'Oy')}${tab('teacher', "Ustoz bo'yicha")}${tab('rooms', 'Xonalar')}</div><button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px" data-ttf="c">${esc(cOpts.find(o => o[0] === TT.c)?.[1] || (cOpts.length === 1 ? cOpts[0][1] : 'Ingliz tili'))}${chev}</button><button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px" data-ttf="t">${esc(tOpts.find(o => o[0] === TT.t)?.[1].split(' ')[0] || 'Barcha ustozlar')}${chev}</button><span style="margin-left: auto"></span><button type="button" class="g" data-ttv="month" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>Sinov darsiga joy</button></div>
<section class="g" style="border-radius: 24px; padding: 16px; flex: 1; overflow: auto; min-height: calc(100vh - 177px); box-sizing: border-box"><div style="display: grid; grid-template-columns: 70px repeat(6,1fr); gap: 8px"><span></span>${['Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha'].map(d => `<b style="text-align: center; font-size: 13px">${d}</b>`).join('')}${times.map(t => `<b style="font-size: 13px; padding-top: 10px">${esc(t)}</b>${[1, 2, 3, 4, 5, 6].map(wd => cell(t, wd)).join('')}`).join('') || '<span></span><div style="grid-column: span 6; padding: 14px; color: #4A5873">—</div>'}</div></section>`;
        el.querySelectorAll('[data-ttv]').forEach(a => a.onclick = e => { e.preventDefault(); const v = a.dataset.ttv; if (v === 'week') return; if (v === 'rooms') { window.switchTab('v2page', { v2page: 'rooms' }); return; } window.__v2ttView = 'month'; window.switchTab('timetable'); window.__v2ttView = 'week'; });
        // Filtrlar: kurs va ustoz (ustoz rolida server faqat o'z guruhlarini beradi)
        const sel = (b, label, opts, val, set) => { if (!b) return; b.style.position = 'relative'; const s = document.createElement('select'); s.setAttribute('aria-label', label); s.style.cssText = 'position: absolute; inset: 0; opacity: 0; cursor: pointer';
            s.innerHTML = `<option value="">${esc(label)}: hammasi</option>${opts.map(([v, l]) => `<option value="${esc(v)}"${v === val ? ' selected' : ''}>${esc(l)}</option>`).join('')}`; s.onchange = () => { set(s.value); timetableWeek(); }; b.appendChild(s); };
        sel(el.querySelector('[data-ttf="c"]'), 'Kurs', cOpts, TT.c, v => { TT.c = v; });
        sel(el.querySelector('[data-ttf="t"]'), 'Ustoz', tOpts, TT.t, v => { TT.t = v; });
        const trialBtn = [...el.querySelectorAll('button')].find(b => b.textContent.trim() === 'Sinov darsiga joy');
        if (trialBtn) { if (window.getCurrentUser?.()?.role === 'teacher') trialBtn.style.visibility = 'hidden'; else trialBtn.onclick = () => window.switchTab('teachers-section', { teachersSection: 'trial' }); }
    }


    // ── D-P1: Mening kabinetim — kunim, maosh, jarimalar, ruxsat, vazifalar, bot ──
    const MC = { kind: 'day' };
    async function myCabinet() {
        const el = takeRoot('tab-profile'); if (!el) return;
        const u = window.getCurrentUser?.() || {};
        const ROLE_L = { admin: 'Rahbar', boshliq: 'Rahbar', sales_manager: 'Sotuv menejeri', rop: 'ROP', teacher: "O'qituvchi", yordamchi: 'Yordamchi ustoz', administrator: 'Qabulxona administratori', targetolog: 'Targetolog', hr: 'HR menejer', boshqaruvchi: 'Boshqaruvchi', tozalovchi: 'Tozalovchi' };
        shell().setTitle('Mening kabinetim', `${u.name || '—'} · ${ROLE_L[u.role] || u.role || '—'} — Jamoa App'dagi hammasi kompyuterda ham`);
        const [day, pen] = await Promise.all([api('/api/v2/my-day').catch(() => null), api('/api/penalties/me').catch(() => null)]);
        const pens = (pen?.penalties || []).filter(p => p.status === 'active');
        const penSum = pens.reduce((a, p) => a + (Number(p.amount) || 0), 0);
        const kv = (l, v, c = '#16233B') => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${l}</span><b style="color: ${c}">${v}</b></div>`;
        const sect = (t, body, extra = '') => `<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2>${extra}</div>${body}</section>`;
        const badge = (t, ok = true) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${ok ? 'rgba(21,128,61,0.10); color: #15803D' : 'rgba(22,35,59,0.06); color: #4A5873'}; white-space: nowrap">${t}</span>`;
        const cell = (l, v) => `<div style="padding: 12px; border-radius: 14px; background: rgba(255,255,255,0.10)"><span style="font-size: 12px; color: #D5E1F7">${l}</span><div class="h" style="font-size: 22px; font-weight: 700">${esc(v || '—')}</div></div>`;
        const inWork = day?.in && !day?.out;
        const p0 = pens[0];
        const pad = n => String(n).padStart(2, '0'); const t = window.tkDate(); t.setDate(t.getDate() + 1);
        const tomorrow = `${t.getFullYear()}-${pad(t.getMonth() + 1)}-${pad(t.getDate())}`;
        const inpS = 'height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; box-sizing: content-box';
        const segA = (v, l) => `<a href="#" role="tab" data-lk="${v}" aria-selected="${MC.kind === v}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${MC.kind === v ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`;
        el.innerHTML = `<div style="display: grid; grid-template-columns: 1.1fr 1fr 1fr; gap: 14px">
<section class="gd" style="border-radius: 24px; padding: 22px; color: #FFFFFF; display: grid; gap: 14px"><div style="display: flex; justify-content: space-between"><b class="h" style="font-size: 18px">Mening kunim</b>${badge(inWork ? 'Ishda' : day?.out ? 'Ketgan' : 'Kelmagan', inWork)}</div>
<div style="display: grid; grid-template-columns: repeat(3,1fr); gap: 10px">${cell('Keldim', day?.in)}${cell('Tushlik', '')}${cell('Ketdim', day?.out)}</div>
<span style="font-size: 13px; color: #E6EDF9">Belgilash telefonda: Face ID + bino joylashuvi. Kompyuterdan — QR orqali telefonni ochish.</span><button type="button" id="mcQr" style="height: 46px; border-radius: 14px; border: 0; background: #FFFFFF; color: #16233B; font-weight: 700">${inWork ? 'Ketdim' : 'Keldim'} — QR ko'rsatish</button></section>
${sect(`Mening maoshim · ${MONTHS[window.tkDate().getMonth()]}`, kv('Stavka', '—') + kv('Bonus (2+6 to\'lovlari)', '—', '#15803D') + kv('Jarimalar', penSum ? `−${fmt(penSum)}` : '0', '#B42318') + kv('Avans', '—') + kv("Qo'lga", day?.salary == null ? '—' : fmt(day.salary), '#27519F'))}
${sect('Jarimalarim', (p0 ? `<div style="display: flex; gap: 10px; align-items: center; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07)"><span style="width: 30px; height: 30px; border-radius: 10px; background: rgba(180,35,24,0.12); color: #B42318; display: flex; align-items: center; justify-content: center"><svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="#B42318" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></span><div style="flex: 1; font-size: 13px"><b>${esc(p0.reason || 'Jarima')}${p0.minutes ? ` ${p0.minutes} daq` : ''}</b><div style="color: #4A5873; font-size: 12px">${esc(p0.date)} · ${p0.source === 'bot' ? 'avtomatik' : esc(p0.createdBy || '—')}</div></div><b>${fmt(p0.amount)}</b></div>` : '<div style="padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13px; color: #4A5873">Jarima yoʻq</div>') + `<p style="font-size: 12.5px; color: #4A5873; margin: 10px 0 0">E'tiroz bo'lsa — «Sabab yozish», rahbar ko'rib chiqadi.</p>`, '<a href="#" id="mcPenAll" style="font-size: 13px; font-weight: 600">Hammasi</a>')}</div>
<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px">${sect("Ruxsat so'rash", `<form id="mcLeave" style="display: grid; gap: 10px"><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${segA('day', '1 kun')}${segA('days', 'Bir necha kun')}${segA('tatil', "Ta'til")}</div><input type="date" id="mcFrom" aria-label="Sana" value="${tomorrow}" required style="${inpS}">${MC.kind === 'day' ? '' : `<input type="date" id="mcTo" aria-label="Gacha" value="${tomorrow}" required style="${inpS}">`}<input id="mcReason" aria-label="Sabab" placeholder="Sabab" style="${inpS}"><button type="submit" style="height: 44px; border-radius: 13px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700">Yuborish</button></form>`)}
${sect('Bugungi vazifalarim', '<div style="padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px; color: #4A5873">—</div>')}
${sect('Bot va kanallar', [['@mavriy_bot', u.telegramChatId || u.botLinked ? 'Ulangan' : 'Ulanmagan', !!(u.telegramChatId || u.botLinked)], ['Mavr Updates', '—', false], ["Sotuv bo'limi", '—', false], ['Face ID yuzi', '—', false]].map(([a, b, ok]) => `<div style="display: flex; justify-content: space-between; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${a}</span>${badge(b, ok)}</div>`).join(''))}</div>
<div style="text-align: right"><a href="#" id="mcSettings" style="font-size: 13px; font-weight: 600">Profil sozlamalari · avatar tanlash →</a></div>`;
        el.querySelectorAll('[data-lk]').forEach(a => a.onclick = e => { e.preventDefault(); MC.kind = a.dataset.lk; myCabinet(); });
        el.querySelector('#mcLeave').onsubmit = async e => {
            e.preventDefault();
            const from = el.querySelector('#mcFrom').value; const to = el.querySelector('#mcTo')?.value || from;
            try { await api('/api/leaves/me', { method: 'POST', body: JSON.stringify({ kind: MC.kind === 'tatil' ? 'tatil' : 'shaxsiy', from, to, reason: el.querySelector('#mcReason').value }) }); window.showMiniToast?.("So'rov yuborildi", 2500); el.querySelector('#mcReason').value = ''; }
            catch (x) { window.showMiniToast?.(x.message, 3500); }
        };
        el.querySelector('#mcQr').onclick = () => { window.location.href = 'davomat.html'; };
        el.querySelector('#mcPenAll').onclick = e => { e.preventDefault(); window.switchTab('v2page', { v2page: 'myPenalties' }); };
        el.querySelector('#mcSettings').onclick = e => { e.preventDefault(); window.switchTab('v2page', { v2page: 'profile' }); };
    }


    // ── HR tablari (D-H*) va Xodimlar (D-H1) ──
    // Kanvasdagidek 6 ta pill tab (Yoʻriqnomalar — Tuzilma ichida, Jarima qoidalari — Jarimalar sahifasidan)
    const HR_TABS = [['xodimlar', 'Xodimlar'], ['davomat', 'Davomat (Face ID)'], ['jarimalar', 'Jarimalar'], ['ruxsatlar', 'Ruxsatlar'], ['vakansiya', 'Vakansiyalar'], ['org-struktura', 'Tuzilma']];
    const hrTabs = on => `<div style="display: flex; gap: 8px; align-items: center">${seg(HR_TABS, on, 'data-hrs')}</div>`;
    const bindHrTabs = el => {
        el.querySelectorAll('[data-hrs]').forEach(a => a.onclick = e => { e.preventDefault(); window.switchTab('hr', { hrSection: a.dataset.hrs }); });
    };
    // ── D-H3: Jarimalar — kanvas markupi (4 KPI, Xodim/Tur filtri, jadval) ──
    const HP = { emp: '', kind: '' };
    async function hrPenalties() {
        const el = takeRoot('tab-hr'); if (!el) return;
        const d = await api('/api/penalties').catch(() => null);
        const rule = d?.rule || {};
        shell().setTitle('HR boʻlimi', `Jarimalar — kechikish avtomatik: oyning 1-kechikishi ${fmt(rule.firstAmount ?? 30000)}, keyingi har biri ${fmt(rule.nextAmount ?? 50000)} · qoʻlda`);
        const emps = typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : [];
        const nm = id => emps.find(e => String(e.id) === String(id))?.name || '—';
        const all = d?.penalties || [];
        const act = all.filter(p => p.status === 'active');
        const list = all.filter(p => (!HP.emp || p.employeeId === HP.emp) && (!HP.kind || p.kind === HP.kind));
        const mon = MONTHS[Number(String(d?.month || '').slice(5, 7)) - 1] || '';
        const kp = (l, v, sub, img) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${sub}</span></div>`;
        const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        const fsel = (id, label, opts, val) => `<label class="g" style="position: relative; height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px; cursor: pointer">${esc(val ? opts.find(o => o[0] === val)?.[1] || label : label)}${chev}<select id="${id}" aria-label="${esc(label)}" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"><option value="">${esc(label)}: hammasi</option>${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
        const th = (t, a = 'left') => `<th scope="col" style="padding: 12px 14px; text-align: ${a}; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const td = (v, a = 'left') => `<td style="padding: 8px 14px; text-align: ${a}">${v}</td>`;
        const tag = p => p.status === 'active' ? '<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(180,35,24,0.10); color: #B42318; white-space: nowrap">Faol</span>' : '<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06); color: #33415C; white-space: nowrap">Bekor qilingan</span>';
        const why = p => p.kind === 'late' ? (p.amount === rule.firstAmount ? '1-kechikish · oyda (avtomatik)' : '2-kechikish va keyingilar (avtomatik)') : `Qoʻlda: ${p.reason || '—'}`;
        const d5 = s => { const x = String(s || ''); return x ? `${x.slice(8, 10)}.${x.slice(5, 7)}` : '—'; };
        const empOpts = [...new Set(all.map(p => p.employeeId))].map(id => [id, nm(id)]);
        el.innerHTML = `${hrTabs('jarimalar')}<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp(`Jami · ${mon}`, fmt(act.reduce((a, p) => a + p.amount, 0)) + ' soʻm', 'faol jarimalar')}<a href="#" id="v2PenRules" style="color: inherit">${kp('Kechikish', String(act.filter(p => p.kind === 'late').length), rule.lateEnabled ? 'Doim avto' : 'Yoqilmagan — rahbar yoqadi', 'face.png')}</a>${kp('Qoʻlda', String(act.filter(p => p.kind === 'manual').length), 'sabab bilan')}${kp('Bekor qilingan', String(all.filter(p => p.status === 'cancelled').length), 'tarixda saqlanadi')}</div>
<div style="display: flex; gap: 8px">${fsel('v2PenEmp', 'Xodim', empOpts, HP.emp)}${fsel('v2PenKind', 'Tur', [['late', 'Kechikish'], ['manual', 'Qoʻlda']], HP.kind)}<span style="margin-left: auto"></span><button type="button" id="v2PenAdd" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>Jarima qoʻshish</button></div>
<section class="g" style="border-radius: 24px; padding: 4px 6px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Xodim')}${th('Sana')}${th('Sabab')}${th('Summa', 'right')}${th('Holat')}</tr></thead><tbody>${list.map(p => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${td(`<b>${esc(nm(p.employeeId))}</b>`)}${td(d5(p.date))}${td(esc(why(p)))}${td(`<b>${fmt(p.amount)}</b>`, 'right')}${td(tag(p))}</tr>`).join('') || '<tr><td colspan="5" style="padding: 14px; color: #4A5873">Bu oyda jarima yoʻq</td></tr>'}</tbody></table></section>`;
        bindHrTabs(el);
        el.querySelector('#v2PenEmp').onchange = e => { HP.emp = e.target.value; hrPenalties(); };
        el.querySelector('#v2PenKind').onchange = e => { HP.kind = e.target.value; hrPenalties(); };
        el.querySelector('#v2PenRules').onclick = e => { e.preventDefault(); window.switchTab('v2page', { v2page: 'penaltyRules' }); };
        el.querySelector('#v2PenAdd').onclick = () => { if (typeof window.openPenaltyModal === 'function') window.openPenaltyModal(); else { window.__v2hrOld = true; window.switchTab('hr', { hrSection: 'jarimalar' }); window.__v2hrOld = false; } };
    }
    const HS = { f: 'all' };
    async function hrStaff() {
        const el = takeRoot('tab-hr'); if (!el) return;
        shell().setTitle('HR boʻlimi', 'Xodimlar — bot, kanal va Face ID holati bilan');
        const emps = (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : []).filter(e => e.status !== 'inactive');
        const faces = new Map(((await api('/api/face-attendance/faces').catch(() => null))?.faces || []).map(f => [f.id, f.state]));
        const ROLE = r => r === 'admin' ? 'Rahbar' : /boshqaruv/.test(r) ? 'Boshqaruvchi' : /rop/.test(r) ? 'ROP' : /sotuv|sales/.test(r) ? 'Sotuv menejeri' : /yordam/.test(r) ? 'Yordamchi' : /oqituvchi|teacher|ustoz/.test(r) ? 'Ustoz' : /admin|qabul/.test(r) ? 'Qabulxona' : r || '—';
        const KEY = r => ({ ROP: 'rop', 'Sotuv menejeri': 'sotuv', Ustoz: 'ustoz', Yordamchi: 'yordamchi', Qabulxona: 'qabul' })[ROLE(r)] || 'other';
        const list = emps.filter(e => HS.f === 'all' || KEY(e.role) === HS.f).sort((a, b) => String(a.name).localeCompare(String(b.name)));
        const badge = (t, k) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${k === 'ok' ? 'rgba(21,128,61,0.10); color: #15803D' : k === 'warn' ? 'rgba(194,65,12,0.10); color: #9A3412' : k === 'blue' ? 'rgba(39,81,159,0.10); color: #1D3E7D' : 'rgba(22,35,59,0.06); color: #33415C'}; white-space: nowrap">${t}</span>`;
        const card = e => { const f = faces.get(e.id); const bot = e.telegramId || e.telegram_id || e.botLinked;
            return `<section class="g" data-emp="${esc(e.id)}" style="border-radius: 24px; padding: 16px; cursor: pointer"><div style="display: flex; gap: 12px; align-items: center">${shell().avatar(e.name, 46, { id: e.id, src: e.avatar })}<div style="flex: 1"><b>${esc(e.name)}</b><div style="font-size: 12.5px; color: #4A5873">${esc(ROLE(e.role))}</div></div><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/></svg></div><div style="display: flex; gap: 6px; margin-top: 12px; flex-wrap: wrap">${badge('Faol', 'ok')}${bot ? badge('Bot ✓', 'blue') : badge('Bot ulanmagan', 'warn')}${f === 'approved' ? badge('Face ID ✓', 'blue') : badge(f === 'pending' ? 'Yuz tekshiruvda' : "Yuz yo'q")}</div></section>`; };
        el.innerHTML = `${hrTabs('xodimlar')}<div style="display: flex; gap: 8px; align-items: center">${seg([['all', 'Barchasi'], ['rop', 'ROP'], ['sotuv', 'Sotuv'], ['ustoz', 'Ustozlar'], ['yordamchi', 'Yordamchi'], ['qabul', 'Qabulxona']], HS.f, 'data-hf')}<span style="margin-left: auto"></span><button type="button" id="v2HrAdd" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28)"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>Xodim qo'shish</button></div><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${list.map(card).join('') || '<div class="g v2-placeholder"><b>—</b>Xodim yoʻq</div>'}</div>`;
        bindHrTabs(el);
        el.querySelectorAll('[data-hf]').forEach(a => a.onclick = e => { e.preventDefault(); HS.f = a.dataset.hf; hrStaff(); });
        el.querySelectorAll('[data-emp]').forEach(c => c.onclick = () => window.switchTab('v2page', { v2page: 'staff', v2id: c.dataset.emp }));
        // Rahbar qarori: xodim qo'shish faqat admin, boshqaruvchi va HR'da (ROP — faqat ko'radi)
        const add = el.querySelector('#v2HrAdd');
        if (window.canEditHrRoster && !window.canEditHrRoster()) add.style.visibility = 'hidden';
        else add.onclick = () => document.getElementById('btnOpenAddEmployee')?.click();
    }


    // ── D-F0: Moliya · Umumiy ──
    async function financeHome() {
        const el = takeRoot('tab-finance'); if (!el) return;
        const now = window.tkDate(); const mon = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        // Kunlik grafikdagi chiqim — xarajatlar jadvali (/api/v2/expenses, qo'lda kiritilganlar; doimiy oylik to'lovlar oy yakunida)
        const exps = ((await api(`/api/v2/expenses?month=${mon}`).catch(() => null))?.items || []).filter(x => !x.auto);
        shell().setTitle('Moliya', `${MONTHS[now.getMonth()][0].toUpperCase()}${MONTHS[now.getMonth()].slice(1)} · pul qayerdan keldi, qayerga ketdi, qancha qoldi`);
        // Tushum/xarajat/sof foyda — yagona manba (/api/v2/finance/summary + /finance/ledger → services/revenue.js)
        const [sm, led, shf] = await Promise.all([api(`/api/v2/finance/summary?month=${mon}`).catch(() => null), api(`/api/v2/finance/ledger?month=${mon}`).catch(() => null), api(`/api/v2/cash/shifts?month=${mon}`).catch(() => null)]);
        const pd = p => String(p.date || '').slice(0, 10);
        const mp = led?.items || [];
        const sum = xs => xs.reduce((a, p) => a + (Number(p.amount) || 0), 0);
        const so = n => (n == null || !Number.isFinite(Number(n))) ? '—' : `${fmt(Math.round(Number(n)))} so'm`;
        const fm = sm ? { ...sm.methods } : null;
        const meth = k => fm ? fm[k] : null;
        const ex = sm?.expenses || null;
        const kp = (img, d, l, v, sub, c) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><img src="${IMG}${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -${d}s"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="position: relative; z-index: 1; font-size: ${String(v).length > 11 ? 22 : 28}px; font-weight: 700; color: #16233B; white-space: nowrap; ${String(v).length > 11 ? 'margin-top: 6px; ' : ''}">${esc(v)}</span><span style="font-size: 12.5px; color: ${c}; font-weight: 600">${sub}</span></div>`;
        const kv = (a, b, c = '#16233B') => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${a}</span><b style="color: ${c}">${b}</b></div>`;
        const sect = (t, body, extra = '') => `<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2>${extra}</div>${body}</section>`;
        const dayOf = d => Number(String(d || '').slice(8, 10));
        const lastDay = Math.max(1, ...mp.map(p => dayOf(pd(p))), ...exps.map(x => dayOf(x.date)));
        const days = Math.min(now.getDate(), lastDay); const byDay = Array.from({ length: days }, (_, i) => sum(mp.filter(p => dayOf(pd(p)) === i + 1)));
        const outDay = Array.from({ length: days }, (_, i) => sum(exps.filter(x => dayOf(x.date) === i + 1)));
        const mx = Math.max(1, ...byDay, ...outDay);
        const bars = byDay.map((v, i) => `<div style="flex: 1; display: grid; gap: 3px; align-items: end"><div style="height: ${Math.round(v / mx * 160)}px; border-radius: 6px 6px 0 0; background: #15803D"></div><div style="height: ${Math.round(outDay[i] / mx * 160)}px; border-radius: 0 0 6px 6px; background: #DC2626; opacity: .8"></div><span style="font-size: 11px; color: #4A5873; text-align: center">${i + 1}</span></div>`).join('');
        el.innerHTML = `${finTabsSeg('Umumiy')}<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp('coins.png', 1, 'Tushum', so(sm ? sm.income : null), 'oy boshidan', '#15803D')}${kp('wallet.png', 2, 'Xarajat', so(ex ? ex.total : null), 'maosh + rasxod', '#B42318')}${kp('chart.png', 3, 'Sof foyda', so(sm ? sm.profit : null), 'tushum − xarajat', '#27519F')}${kp('wallet.png', 4, 'Kassadagi pul', so(shf ? shf.drawer : null), shf?.todayShift ? `smena yopildi · ${new Date(shf.todayShift.closedAt).toLocaleTimeString('uz', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Tashkent' })}` : 'naqd qoldiq · hozir', '#27519F')}</div>
<div style="display: grid; grid-template-columns: 1.5fr 1fr; gap: 14px">${sect(`Kunlik oqim · ${MONTHS[now.getMonth()]}`, `<div style="display: flex; align-items: flex-end; gap: 8px; height: 220px">${bars}${days < 12 ? `<div style="flex: ${12 - days}; align-self: center; text-align: center; color: #4A5873; font-size: 13px">oy davomida toʻladi</div>` : ''}</div>`, '<span style="font-size: 12px; color: #4A5873"><span style="color: #15803D">■</span> kirim <span style="color: #B42318">■</span> chiqim</span>')}
${sect('Kirim usullari', kv('Naqd', so(meth('naqd'))) + kv('Karta', so(meth('karta'))) + kv('Click / Payme / Uzum', so(meth('online'))) + kv('Yonda (2+6)', so(meth('yonda'))) + kv('Davlat subsidiyasi', so(meth('subsidy'))))}</div>
<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px">${sect('Xarajatlar · top', kv('Maoshlar', so(ex?.salary)) + kv('Ijara', so(ex?.ijara)) + kv('Reklama (target)', so(ex?.reklama)) + kv('Kitoblar chop', so(ex?.kitob)))}${sect('Qarzdorlik', kv("Faol o'quvchilar qarzi", so(led?.debt), '#B42318') + kv("Muddati o'tgan", '—', '#B42318') + kv('Avanslar', '—', '#15803D'))}${sect('Kutilmoqda', kv('Smena topshirilishi', shf ? (shf.pendingDays ? `${so(shf.pending)} · ${shf.pendingDays} kun` : "0 so'm") : '—', shf?.pendingDays ? '#B42318' : '#16233B') + kv('Yonda qaytarishi', '—') + kv('Subsidiya (3–8-oy)', '—') + kv("Maosh to'lovi", `1-${MONTHS[(Number(mon.slice(5, 7)) % 12)]}`))}</div>`;
        el.querySelectorAll('[data-fin]').forEach(a => a.onclick = e => { e.preventDefault(); const t = FIN_TABS[a.dataset.fin][1]; window.switchTab(t.tab, { ...t.ctx }); });
    }
    const finTabsSeg = on => `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${FIN_TABS.map(([l], i) => `<a href="#" role="tab" data-fin="${i}" aria-selected="${l === on}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${l === on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${l}</a>`).join('')}</div>`;


    // ── D-H6: Tuzilma va yo'riqnomalar ──
    async function hrStructure() {
        const el = takeRoot('tab-hr'); if (!el) return;
        shell().setTitle('HR boʻlimi', "Tashkiliy tuzilma va yoʻriqnomalar");
        const emps = (typeof window.getHrEmployees === 'function' ? window.getHrEmployees() : []).filter(e => e.status !== 'inactive');
        const teams = (await api('/api/leads/teams').catch(() => null))?.teams || {};
        const nm = id => emps.find(e => String(e.id) === String(id))?.name || '—';
        const first = n => String(n || '—').split(' ')[0];
        let guides = []; try { const v = getItem(STORAGE_KEYS.guides, []); guides = Array.isArray(v) ? v : (v?.items || []); } catch { /* yo'q */ }
        const boss = emps.find(e => e.role === 'admin' || /direktor|boshliq/.test(e.role || ''));
        const node = (n, sub) => `<div class="g" style="border-radius: 16px; padding: 10px 12px; display: flex; gap: 8px; align-items: center; justify-content: center"><span style="width: 28px; height: 28px; border-radius: 14px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFFFFF; font-size: 10px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0">${esc(initials(n))}</span><div><b style="font-size: 13px">${esc(n)}</b><div style="font-size: 11px; color: #4A5873">${esc(sub)}</div></div></div>`;
        const col = (n, sub, kids) => `<div style="display: grid; gap: 8px; justify-items: center; align-content: start">${node(n, sub)}${kids.map(k => `<span style="font-size: 12px; color: #33415C">${esc(first(k))}</span>`).join('')}</div>`;
        const cols = [...Object.entries(teams).map(([rop, ids]) => col(nm(rop), 'ROP', ids.map(nm))),
            col('Akademik', 'Ustozlar', emps.filter(e => /oqituvchi|teacher|ustoz|yordam/.test(e.role || '')).map(e => e.name)),
            col(emps.find(e => e.role === 'hr')?.name || '—', 'HR', emps.filter(e => /administrator|qabul/.test(e.role || '')).map(e => e.name))];
        const btn = (t, id) => `<button type="button" class="g" id="${id}" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>${t}</button>`;
        el.innerHTML = `${hrTabs('org-struktura')}<div style="display: grid; grid-template-columns: 1.6fr 1fr; gap: 14px"><section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Tuzilma</h2>${btn("Pozitsiya qoʻshish", 'v2HsAdd')}</div><div style="display: grid; gap: 18px; justify-items: center"><div class="gd" style="border-radius: 18px; padding: 12px 18px; color: #FFFFFF; display: flex; gap: 10px; align-items: center"><span style="width: 34px; height: 34px; border-radius: 17px; background: linear-gradient(135deg,#3568C4,#5EC8F2); display: inline-block"></span><b class="h" style="font-size: 16px">${esc(boss?.name || 'Direktor')}</b></div><div style="display: grid; grid-template-columns: repeat(${cols.length},1fr); gap: 14px; width: 100%">${cols.join('')}</div></div></section>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Yoʻriqnomalar</h2>${btn("Qoʻshish", 'v2HgAdd')}</div>${guides.slice(0, 8).map(g => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${esc(g.title || g.name || '—')}</span><b>${esc(String(g.type || g.fileType || 'PDF').toUpperCase())}</b></div>`).join('') || '<div style="padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px; color: #4A5873">—</div>'}</section></div>`;
        bindHrTabs(el);
        const old = sec => { window.__v2hrOld = true; window.switchTab('hr', { hrSection: sec }); window.__v2hrOld = false; };
        if (window.canEditHrRoster && !window.canEditHrRoster()) { el.querySelector('#v2HsAdd').style.visibility = 'hidden'; el.querySelector('#v2HgAdd').style.visibility = 'hidden'; }
        el.querySelector('#v2HsAdd').onclick = () => old('org-struktura');
        el.querySelector('#v2HgAdd').onclick = () => old('yoriqnomalar');
    }


    // ── D-A4: Darslik (Mavr English 1-qism) — data/textbook/en-part1.json ──
    async function textbook() {
        const el = takeRoot('tab-teachers-section'); if (!el) return;
        // Ustoz: faqat o'z fanining darsligi (kanvas D3-Darslik)
        if (realRole() === 'teacher' && window.Darslik) { shell().setTitle('Darslik', "Darslar ketma-ketligi va guruhlaringiz o'rni"); return window.Darslik.desktop(el, api); }
        shell().setTitle('Akademik boʻlim', "Mavr English — kitob, kurs rejasi, Student App bilan bogʻliq");
        let d; try { d = await api('/api/v2/textbook/en-part1'); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        const n = v => v == null ? '—' : esc(v);
        const TABS = [['Sinov darslari', 'teachers-section', {}], ["Yordamchi mashg'ulotlari", 'assistant-sessions', {}], ['Ustozlar reytingi', 'teachers-section', { teachersSection: 'rating' }], ['Darslik', 'teachers-section', { teachersSection: 'textbook' }]];
        const tab = (t, i) => `<a href="#" role="tab" data-tb="${i}" aria-selected="${i === 3}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${i === 3 ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${t[0]}</a>`;
        const gbtn = (t, id) => `<button type="button" class="g" id="${id}" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">${t}</button>`;
        const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
        const fb = t => `<button type="button" class="g" style="height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${t}${chev}</button>`;
        const th = t => `<th scope="col" style="padding: 12px 14px; text-align: left; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const td = v => `<td style="padding: 8px 14px; text-align: left">${v}</td>`;
        const badge = mix => mix ? '<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(194,65,12,0.10); color: #9A3412; white-space: nowrap">Mix</span>' : '<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(21,128,61,0.10); color: #15803D; white-space: nowrap">Tayyor</span>';
        const L = d.lessons; const mixN = L.filter(x => x.mix).length;
        // Grammatika — Student App darslaridan (rule); izoh «+ …» bo'lsa qo'shiladi
        const gram = x => x.grammar ? x.grammar + (/^\+/.test(x.note || '') ? ' ' + x.note : '') : x.note;
        const stat = (v, l) => `<div><b class="h" style="font-size: 20px">${v}</b><div style="color: #4A5873">${l}</div></div>`;
        el.innerHTML = `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${TABS.map(tab).join('')}</div>
<section class="g rise" style="border-radius: 26px; padding: 22px; display: grid; grid-template-columns: 170px 1fr auto; gap: 24px; align-items: center"><div class="fl" style="width: 150px; height: 206px; border-radius: 6px 14px 14px 6px; background: linear-gradient(160deg,#27519F,#16233B); box-shadow: 0 18px 40px rgba(22,35,59,.35), inset 6px 0 0 rgba(255,255,255,.12); position: relative; overflow: hidden; color: #FFFFFF; padding: 16px; display: grid; align-content: space-between; box-sizing: content-box"><img src="${IMG}book-en1.jpg" alt="" style="position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; opacity: .35"><b class="h" style="position: relative; font-size: 18px; letter-spacing: .08em">MAVR</b><div style="position: relative"><span style="display: inline-block; background: #FFFFFF; color: #16233B; border-radius: 14px; padding: 4px 10px; font-weight: 700; font-size: 15px">English</span><div style="font-size: 11px; margin-top: 6px; color: #D5E1F7">Let's talk! · ${esc(d.level)} · ${d.part}-qism</div></div></div>
<div style="display: grid; gap: 8px"><span style="font-size: 12px; font-weight: 700; color: #27519F; text-transform: uppercase; letter-spacing: .05em">Student's Book · ${esc(d.level)}</span><h2 class="h" style="margin: 0; font-size: 26px; color: #16233B">${esc(d.course)} — ${d.part}-qism</h2><div style="font-size: 13.5px; color: #33415C">${L.length} dars${d.minutes ? ` × ${d.minutes} daqiqa` : ''} · ${n(d.pages)} bet · audio QR orqali · uy vazifasi Student App'da</div><div style="display: flex; gap: 24px; margin-top: 6px; font-size: 13px">${stat(`${L.length}/${L.length}`, 'dars tayyor')}${stat('—', 'ilovaga ulangan')}${stat('—', 'audio tayyor')}${stat(mixN, 'Mix dars')}</div></div>
<div style="display: grid; gap: 8px"><button type="button" id="tbOld" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28)"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>PDF yuklash</button>${gbtn('Muqova (PNG)', 'tbOld2')}${gbtn('Word list', 'tbOld3')}${gbtn('Yangi qism yuklash', 'tbOld4')}</div></section>
<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Kurs rejasi — 8 oy, 4 qism</h2></div><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${d.plan.map(p => `<div class="g" style="border-radius: 20px; padding: 16px"><span style="font-size: 12px; color: #4A5873">${esc(p.months)}-oy</span><h3 class="h" style="margin: 4px 0; font-size: 16px">${p.part}-qism${p.range ? ` · ${esc(p.range)}` : ''}</h3><div style="font-size: 12.5px; color: #33415C">${esc(p.state)}${p.part === d.part ? ` · ${n(d.pages)} bet` : ''}</div></div>`).join('')}</div>
<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${d.part}-qism darslari</h2><div style="display: flex; gap: 8px">${fb('Hammasi')}${fb('Mix')}${fb('Guruh joriy darsi')}</div></div>
<section class="g" style="border-radius: 24px; padding: 4px 6px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Dars')}${th('Mavzu · grammatika')}${th('Student App')}${th('Audio')}${th('Bet')}${th('Holat')}</tr></thead><tbody>${L.map(x => `<tr data-lesson="${esc(x.id)}" tabindex="0" style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px; cursor: pointer">${td(`<b>${esc(x.id)}</b>`)}${td(`<b>${esc(x.title)}</b><div style="font-size: 12px; color: #4A5873">${esc(gram(x) || '—')}</div>`)}${td("so'zlar · mashqlar · uy vazifasi")}${td(n(x.audio))}${td(n(x.page))}${td(badge(x.mix))}</tr>`).join('')}</tbody></table></section>
<p style="margin: 0; font-size: 13px; color: #4A5873">Dars bosilsa: so'zlar (EN/UZ), mashqlar va javob kaliti, audio QR, ilovadagi uy vazifasi va qaysi guruh shu darsda ekani ochiladi. Ustoz guruhining joriy darsini belgilaydi — Student App shu darsni ochadi.</p>`;
        el.querySelectorAll('[data-tb]').forEach(a => a.onclick = e => { e.preventDefault(); const t = TABS[a.dataset.tb]; window.switchTab(t[1], t[2]); });
        // D-A5: dars bosilganda — dars kartasi
        el.querySelectorAll('[data-lesson]').forEach(tr => { const go = () => window.V2Acad?.lesson(tr.dataset.lesson); tr.onclick = go; tr.onkeydown = e => { if (e.key === 'Enter') go(); }; });
        el.querySelectorAll('[id^="tbOld"]').forEach(b => b.onclick = () => { window.__v2tbOld = true; window.switchTab('teachers-section', { teachersSection: 'textbook' }); window.__v2tbOld = false; });
    }


    // ── D-F5: Xarajatlar — /api/v2/expenses (qo'lda + kommunal/doimiy avtomatik qatorlar) ──
    const EXP_CATS = [['ijara', 'Ijara', '<path d="M3 11l9-7 9 7v9H3z"/>'], ['kommunal', 'Kommunal', '<path d="M12 3v18M5 8h14"/>'], ['reklama', 'Reklama', '<path d="M3 11v2l13 5V6z"/>'], ['kitob', 'Kitob chop', '<path d="M5 4h11v16H5z"/>'], ['ofis', 'Ofis', '<path d="M4 7h16v12H4z"/>'], ['boshqa', 'Boshqa', '<circle cx="6" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="18" cy="12" r="1"/>']];
    async function expenses() {
        const el = takeRoot('tab-finance'); if (!el) return;
        shell().setTitle('Moliya', 'Xarajatlar — kategoriya, kim, qayerdan (kassa yoki bank)');
        const now = window.tkDate(); const mon = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        let d; try { d = await api('/api/v2/expenses?month=' + mon); } catch (e) { el.innerHTML = `${finTabsSeg('Xarajatlar')}<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; bindFin(el); return; }
        const mine = d.items.map(x => ({ ...x, cat: x.category, src: x.source }));
        const sumC = c => d.totals[c] || 0;
        const ico = d => `<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
        const inp = 'height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; font-size: 13.5px; background: #FFFFFF';
        const lab = (l, h) => `<label style="display: grid; gap: 5px; font-size: 12.5px; font-weight: 600">${l}${h}</label>`;
        const th = t => `<th scope="col" style="padding: 10px; text-align: left; font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${t}</th>`;
        const td = v => `<td style="padding: 8px 10px; border-top: 1px solid rgba(22,35,59,0.07)">${v}</td>`;
        el.innerHTML = `${finTabsSeg('Xarajatlar')}<div style="display: grid; grid-template-columns: repeat(6,1fr); gap: 12px">${EXP_CATS.map(([k, l, d]) => `<div class="g" style="border-radius: 18px; padding: 12px 14px; display: grid; gap: 4px"><span style="font-size: 12.5px; font-weight: 600; display: flex; gap: 6px; align-items: center">${ico(d)}${l}</span><b class="h" style="font-size: 20px">${sumC(k) ? fmt(sumC(k)) : '—'}</b></div>`).join('')}</div>
<div style="display: grid; grid-template-columns: 1.5fr 1fr; gap: 14px"><section class="g" style="border-radius: 24px; padding: 20px 18px"><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Xarajatlar roʻyxati</h2><button type="button" class="g" id="expXls" style="height: 40px; padding: 0 14px; border-radius: 13px; font-weight: 600; font-size: 13.5px">Excel</button></div><table style="width: 100%; border-collapse: collapse; font-size: 13px"><tr>${th('Sana')}${th('Nima')}${th('Kategoriya')}${th('Qayerdan')}${th('Summa')}${th('Kim')}</tr>${mine.map(x => `<tr>${td(esc(x.date.slice(8, 10) + '-' + MONTHS[now.getMonth()].slice(0, 3)))}${td(`<b>${esc(x.note || '—')}</b>`)}${td(`<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: rgba(22,35,59,0.06)">${esc(EXP_CATS.find(c => c[0] === x.cat)?.[1] || '—')}</span>`)}${td(esc(x.src || '—'))}${td(`<b style="color: #B42318">−${fmt(x.amount)}</b>`)}${td(`<span title="${esc(x.by)}" style="width: 26px; height: 26px; border-radius: 13px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFF; font-size: 10px; font-weight: 700; display: inline-flex; align-items: center; justify-content: center">${x.auto ? '⚙' : esc(initials(x.by))}</span>${x.auto ? '' : ` <button type="button" data-expdel="${esc(x.id)}" aria-label="Oʻchirish" style="border: 0; background: none; color: #B42318; cursor: pointer">✕</button>`}`)}</tr>`).join('') || `<tr>${td('—')}</tr>`}</table></section>
<form id="expForm" class="g" style="border-radius: 24px; padding: 20px 22px; display: grid; gap: 10px; align-content: start"><h2 class="h" style="margin: 0; font-size: 18px">Xarajat qoʻshish</h2>${lab('Summa', `<input id="expSum" type="number" min="1" required placeholder="0 soʻm" style="${inp}">`)}${lab('Kategoriya', `<select id="expCat" required style="${inp}"><option value="">Tanlang</option>${EXP_CATS.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select>`)}${lab('Qayerdan', `<select id="expSrc" style="${inp}"><option>Kassa (naqd)</option><option>Bank</option><option>Karta</option></select>`)}${lab('Izoh', `<input id="expNote" placeholder="Nima uchun" style="${inp}">`)}${lab('Chek rasmi', `<span style="position: relative; height: 42px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; display: flex; align-items: center; background: #FFFFFF; color: #4A5873; font-weight: 500" id="expPhL">Yuklash<input id="expPh" type="file" accept="image/*" aria-label="Chek rasmi" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"></span>`)}<button type="submit" style="height: 44px; border-radius: 13px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700">Saqlash</button></form></div>`;
        el.querySelectorAll('[data-fin]').forEach(a => a.onclick = e => { e.preventDefault(); const t = FIN_TABS[a.dataset.fin][1]; window.switchTab(t.tab, { ...t.ctx }); });
        const today = `${mon}-${String(now.getDate()).padStart(2, '0')}`;
        // D-F5: «Chek rasmi» — kanvasdagi «Yuklash» maydoni; rasm /api/upload ga, URL xarajat bilan saqlanadi
        let receiptUrl = '';
        el.querySelector('#expPh').onchange = async ev => { const f = ev.target.files[0]; if (!f) return; const L = el.querySelector('#expPhL'); L.firstChild.nodeValue = 'Yuklanmoqda…'; try { receiptUrl = await upload(f); L.firstChild.nodeValue = `✓ ${f.name.slice(0, 28)}`; L.style.color = '#15803D'; } catch (x) { L.firstChild.nodeValue = 'Yuklash'; window.showMiniToast?.(x.message, 3500); } };
        el.querySelector('#expForm').onsubmit = async e => { e.preventDefault(); try { await api('/api/v2/expenses', { method: 'POST', body: JSON.stringify({ date: today, amount: Number(el.querySelector('#expSum').value), category: el.querySelector('#expCat').value, source: el.querySelector('#expSrc').value, note: el.querySelector('#expNote').value, receiptUrl }) }); window.showMiniToast?.('Saqlandi'); expenses(); } catch (x) { window.showMiniToast?.(x.message, 3500); } };
        el.querySelectorAll('[data-expdel]').forEach(b => b.onclick = async () => { if (!confirm('Xarajat oʻchirilsinmi?')) return; try { await api('/api/v2/expenses/' + b.dataset.expdel, { method: 'DELETE' }); expenses(); } catch (x) { window.showMiniToast?.(x.message, 3500); } });
        el.querySelector('#expXls').onclick = () => { const csv = ['Sana;Nima;Kategoriya;Qayerdan;Summa;Kim', ...mine.map(x => [x.date, x.note, x.cat, x.src, x.amount, x.by].map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(';'))].join('\n'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `xarajatlar-${mon}.csv`; a.click(); };
    }

    // Bosh sahifa: Boshqaruvchi va Tozalovchi o'z kabinetini ko'radi (app.js → renderDashboard)

    // ── Admin bosh sahifa tanasi (D-B1) — kanvas markupi, real ma'lumot bilan ──
    function adminHome(root) {
        const gi = (k, f) => { try { const v = getItem(STORAGE_KEYS[k], f); return Array.isArray(v) ? v : (v && Array.isArray(v.items) ? v.items : f); } catch { return f; } };
        const students = gi('students', []).filter(s => !s.isStaffDemo && !s.archived && s.status !== 'archived');
        // «Faol oʻquvchilar» va «2+6 loyihasida» — Jamoa J-AdminHome bilan bir manba (server: lifecycle=active, /api/twosix/summary)
        const ST = adminHome.st;
        const emps = gi('hrEmployees', []);
        // Lidlar, tushum va sotuv — serverdan (/api/v2/home-summary): avval brauzerdagi lidlar obyekti
        // massiv deb o'qilib, «Bugungi lidlar 0», «Bugun tushum 0» chiqardi; tushum esa eski kassa jadvalidan edi.
        const HS = adminHome.sum && adminHome.sum.data;
        const now = window.tkDate(); const today = window.tkIso(); const mon = today.slice(0, 7);
        const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
        const fmtS = n => `${(adminHome.nf ||= new Intl.NumberFormat('ru-RU')).format(Math.round(n || 0)).replace(/,/g, ' ')} soʻm`;
        const twoSix = students.filter(s => /2\+6|twosix|2-6/i.test(`${s.program || ''} ${s.course || ''} ${s.category || ''}`)).length;
        const wait = '…';
        const todayLeadsN = HS ? HS.leads.today : wait;
        const mgrs = HS ? HS.leads.managers : wait;
        const noApp = students.filter(s => !s.appLinked && !s.appLastSeen && !s.studentAppLogin).length;
        const stale = HS ? HS.leads.stale : wait;
        const debt = HS && HS.debtors != null ? HS.debtors : students.filter(s => Number(s.balance) < 0).length;
        const top = (HS?.topManagers || []).map(x => [x.name, x.n]);
        const kpi = (img, l, v, sub, d, warn) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><img src="${IMG}${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -${d}s"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: ${warn ? '#9A3412' : '#27519F'}; font-weight: 600">${esc(sub)}</span></div>`;
        const sect = (t, body, extra = '') => `<section class="g" style="border-radius: 24px; padding: 20px 22px; ${extra}"><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2></div>${body}</section>`;
        const ic = { clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', card: '<rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18"/>', check: '<path d="M5 12l5 5 9-10"/>', user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6"/>', cap: '<path d="M2 9l10-5 10 5-10 5z"/><path d="M6 11v5c3 2 9 2 12 0v-5"/>' };
        const att = (i, bg, col, t, v, tab) => `<a href="#" data-go="${tab}" style="display: flex; gap: 12px; align-items: center; padding: 11px 0; border-top: 1px solid rgba(22,35,59,0.07); color: #16233B"><span style="width: 32px; height: 32px; border-radius: 10px; background: ${bg}; display: flex; align-items: center; justify-content: center"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="${col}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ic[i]}</svg></span><span style="flex: 1; font-size: 13.5px">${t}</span><b style="color: #27519F">${esc(v)}</b></a>`;
        const kv = (a, b) => `<div style="display: flex; justify-content: space-between; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${esc(a)}</span><b>${esc(b)}</b></div>`;
        const linked = students.length - noApp;
        root.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">
<section class="shine" style="position: relative; height: 88px; flex-shrink: 0; border-radius: 26px; overflow: hidden; background: #16233B"><img src="${IMG}hero.jpg" alt="" style="position: absolute; right: 0; top: -60px; width: 62%; opacity: .95"><div style="position: absolute; inset: 0; background: linear-gradient(90deg,#16233B 38%,rgba(22,35,59,0) 75%)"></div><div style="position: relative; padding: 26px 30px; color: #FFFFFF; display: grid; gap: 6px"><span style="font-size: 12px; font-weight: 700; color: #9FB5DA; text-transform: uppercase; letter-spacing: .06em">Bugun · ${now.getDate()}-${MON[now.getMonth()]}</span><b class="h" style="font-size: 26px">Butun ish CRMʼda</b><span style="font-size: 13.5px; color: #D5E1F7">${stale + debt} ta vazifa kutmoqda</span></div></section>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 16px">${kpi('cap.png', 'Faol oʻquvchilar', String(ST?.active ?? students.length), `2+6 loyihasida ${ST?.twoSix ?? twoSix} ta`, 1)}${kpi('funnel.png', 'Bugungi lidlar', String(todayLeadsN), `${mgrs} ta menejer`, 2)}${kpi('coins.png', 'Bugun tushum', HS ? (HS.income ? fmtS(HS.income.total) : '—') : wait, HS?.income ? `${HS.income.count} ta toʻlov · kassa jurnali` : 'kassa jurnali', 3)}${kpi('phone.png', 'Ilovaga ulanmagan', String(noApp), 'oʻquvchilar · Student App', 4, true)}</div>
<div style="display: grid; grid-template-columns: 1.3fr 1fr; gap: 16px">${sect('Eʼtibor talab qiladi', att('clock', 'rgba(194,65,12,0.12)', '#C2410C', 'Qoʻngʻiroq qilinmagan yangi lidlar (24 soat+)', String(stale), 'leads2') + att('card', 'rgba(180,35,24,0.12)', '#B42318', 'Muddati oʻtgan qarzlar', String(debt), 'students') + att('check', 'rgba(39,81,159,0.12)', '#27519F', 'Bugun belgilanmagan davomat', `${HS?.attendance ? HS.attendance.unmarkedGroups : wait} guruh`, 'teachers-section') + att('user', 'rgba(39,81,159,0.12)', '#27519F', 'Botga ulanmagan xodimlar', `—/${emps.length}`, 'hr') + att('cap', 'rgba(194,65,12,0.12)', '#C2410C', '2+6: davomati 70% dan past', '—', 'twosix'))}
${sect('Bugun darslar', (HS?.attendance?.lessons || []).slice(0, 4).map(l => `<div style="display: flex; gap: 12px; align-items: center; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07)"><b style="width: 50px">${esc(l.time)}</b><span style="flex: 1; font-size: 13.5px">${esc(l.name)} · ${l.members} oʻquvchi</span><span style="font-size: 12.5px; color: #4A5873">${esc(l.teacher)}</span></div>`).join('') || '<div style="padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px; color: #4A5873">Bugun dars yoʻq</div>')}</div>
<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 16px">${sect(`Sotuv · ${MON[now.getMonth()]}`, top.map(([n, c]) => kv(n, `${c} toʻlov`)).join('') || kv('—', '0 toʻlov'))}${sect('Student App', kv('Ulangan oʻquvchilar', `${linked}/${students.length}`) + kv('Bugun faol', String(students.filter(s => String(s.appLastSeen || '').slice(0, 10) === today).length)) + kv('Haftaning yulduzi', '—'))}<section class="gd" style="background: rgba(22,35,59,0.80); border: 1px solid rgba(255,255,255,0.14); box-shadow: inset 0 1px 0 rgba(255,255,255,0.22),0 14px 34px rgba(22,35,59,0.28); border-radius: 24px; padding: 20px 22px; color: #FFFFFF; display: grid; gap: 10px"><span style="font-size: 12px; font-weight: 700; color: #D5E1F7; text-transform: uppercase; letter-spacing: .05em">Kassa · ${MON[now.getMonth()]}</span><b class="h" style="font-size: 30px">${HS ? (HS.income ? fmtS(HS.income.month) : '—') : wait}</b><span style="font-size: 13px; color: #E6EDF9">Naqd · karta · Click/Payme · Yonda</span><button type="button" data-go="finance" style="height: 44px; border-radius: 14px; border: 0; background: #FFFFFF; color: #16233B; font-weight: 700">Toʻlov qabul qilish</button></section></div></div>`;
        root.querySelectorAll('[data-go]').forEach(a => a.onclick = e => { e.preventDefault(); window.switchTab(a.dataset.go); });
        if (!adminHome.sum || Date.now() - adminHome.sum.at > 30000) {
            if (!adminHome.loading) {
                adminHome.loading = Promise.all([api('/api/v2/home-summary'), api('/api/students?pageSize=1&lifecycle=active').catch(() => null), api('/api/twosix/summary').catch(() => null)])
                    .then(([d, stu, ts]) => { adminHome.sum = { at: Date.now(), data: d }; adminHome.st = { active: stu?.pagination?.totalItems ?? null, twoSix: ts?.total ?? null }; }).catch(() => { adminHome.sum = { at: Date.now() - 20000, data: adminHome.sum?.data || null }; })
                    .finally(() => { adminHome.loading = null; if (root.isConnected && adminHome.sum?.data) adminHome(root); });
            }
        }
        return Promise.resolve();
    }

    function renderHome(user) {
        const sec = document.getElementById('tab-dashboard');
        if (!sec) return false;
        const r = realRole();
        const kind = r === 'boshqaruvchi' ? 'manager' : (r === 'tozalovchi' || r === 'employee') ? 'cleaner' : ['admin', 'boshliq'].includes(r) ? 'admin' : ROLE_CAB[r] ? 'role' : r === 'rop' ? 'rop' : '';
        let root = document.getElementById('v2HomeRoot');
        document.body.classList.toggle('v2-home-admin', ['admin', 'role', 'rop', 'cleaner', 'manager'].includes(kind)); // D-B1/D-R7: o'ng panel (kalendar, O'sish, Vazifalar) yo'q
        if (!kind) { if (root) { root.remove(); [...sec.children].forEach(c => { c.style.display = ''; }); } return false; }
        if (!root) { [...sec.children].forEach(c => { c.style.display = 'none'; }); sec.insertAdjacentHTML('afterbegin', '<div id="v2HomeRoot"></div>'); root = document.getElementById('v2HomeRoot'); }
        (kind === 'manager' ? managerHome(root, user) : kind === 'role' ? roleHome(root, user, r) : kind === 'rop' ? ropHome(root, user) : kind === 'admin' ? adminHome(root) : cleanerHome(root)).catch(e => { root.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; });
        return true;
    }

    // ── Oy oxiri qulfi (faqat boshqaruvchi) ─────────────────────────────────
    let lockState = { locked: false };
    async function checkLock() {
        if (realRole() !== 'boshqaruvchi') return;
        try { lockState = await api('/api/v2/kommunal/lock'); } catch { return; }
        document.body.classList.toggle('v2-locked', !!lockState.locked);
        let ov = document.getElementById('v2LockOv');
        if (!lockState.locked) { ov?.remove(); return; }
        if (!ov) {
            document.body.insertAdjacentHTML('beforeend', `<div id="v2LockOv" role="alertdialog" aria-modal="true" aria-labelledby="v2LockT"><section class="v2o-lock"><span class="k">KABINET QULFLANGAN · ${esc(mName(lockState.month).toUpperCase())}</span><b class="h" id="v2LockT">🔒 Hisoblagichlarni rasmga oling</b><span class="t">Oy yopilishi uchun 3 ta hisoblagich (svet eski taraf, svet yangi taraf, suv) rasmini yuklang — shundan keyin kabinet ochiladi.</span><button type="button" class="v2o-btn on" id="v2LockGo">📷 Kommunalga oʻtish</button></section></div>`);
            ov = document.getElementById('v2LockOv');
            ov.querySelector('#v2LockGo').onclick = () => { S.month = lockState.month; window.switchTab('v2page', { v2page: 'kommunal' }); };
        }
        syncLock();
    }
    const syncLock = () => { const ov = document.getElementById('v2LockOv'); if (ov) ov.hidden = document.querySelector('#tab-v2page.active') && window.__v2page === 'kommunal'; };
    const isLocked = () => !!lockState.locked;

    // ── Onlayn ofis ─────────────────────────────────────────────────────────
    const reduce = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const OF = { filter: 'all', timer: null, data: null, sel: null, sound: localStorage.getItem('v2OfSnd') === '1' };
    const FILTERS = [['all', 'Hammasi'], ['sotuv', 'Sotuv'], ['talim', 'Taʻlim'], ['ofis', 'Ofis']];
    const WD = ['Yakshanba', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba'];
    const initials = n => String(n || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase();
    const personHtml = (p, i) => `<button type="button" class="pp" data-pid="${i}" style="animation-delay:-${(i % 5) * 0.7}s" aria-label="${esc(p.name)} — ${p.status === 'ofis' ? 'ofisda' : 'uyda'}"><span class="im"><img src="${IMG}sp${p.sprite}.png" alt="" loading="lazy"><i class="${p.status}"></i></span><span class="nm">${esc(p.short || p.name.split(' ')[0])}</span><span class="bub">${esc(p.bubble)}</span></button>`;
    const BUB = { sotuv: '📞 sotuvda', rop: '📊 reyting', admin: '👀 onlayn ofis', boshqaruvchi: '💰 kassa', ustoz: '☕ darsi yoʻq', yordamchi: '🧪 test', qabulxona: '💰 kitob puli', hr: '🗂 HR', target: '📈 target', tozalovchi: '🧹 tozalash' };

    function officeHtml(d) {
        const people = d.people.filter(p => OF.filter === 'all' || p.dept === OF.filter).map(p => ({ ...p, bubble: p.status === 'uy' ? '🏠 uydan' : (p.late ? `⏰ kechikdi ${p.since}` : BUB[p.roleKey] || '') }));
        const byRoom = new Map(); people.forEach((p, i) => { p._i = i; if (!byRoom.has(p.room)) byRoom.set(p.room, []); byRoom.get(p.room).push(p); });
        OF.list = people;
        const lessons = new Map((d.lessons || []).map(l => [l.room, l]));
        const rooms = d.rooms.map(r => {
            const ps = byRoom.get(r.id) || [], les = lessons.get(r.id);
            const cap = r.cap ? ` · ${ps.length}/${r.cap}` : '';
            const busy = ps.length || les;
            return `<div class="rm" style="left:${r.x}%;top:${r.y}%;width:${r.w}%;height:${r.h}%"><div class="rh"><b>${esc(r.label)}${cap}</b>${busy ? '<i class="dot"></i>' : ''}</div>
                <div class="rb">${les ? `<span class="les">${esc(les.name)}${les.students ? ` · ${les.students}` : ''}</span>` : ''}${ps.slice(0, 2).map(p => personHtml(p, p._i)).join('')}${ps.length > 2 ? `<span class="more">+${ps.length - 2}</span>` : ''}${!ps.length && !les && r.kind === 'dars' ? '<span class="free">boʻsh</span>' : ''}</div></div>`;
        }).join('');
        const empty = !d.people.length ? '<div class="v2o-emptyof"><b>Hozir ofisda hech kim yoʻq</b><span>Face ID belgisi yoki faol sessiya paydo boʻlganda odamchalar shu yerda koʻrinadi.</span></div>' : '';
        const feed = d.events.length ? d.events.map(e => `<div class="fe"><span class="av">${esc(initials(e.name))}</span><span class="tx"><b>${esc(String(e.name).split(' ')[0])}</b> <span style="opacity:.85">${esc(e.text)}</span></span><span class="tm">${esc(e.time)}</span></div>`).join('') : '<div class="fe-empty">—</div>';
        const top = d.people.filter(p => p.status === 'ofis').slice(0, 5);
        return `<div class="v2o-of-plan">
            <div class="map"><img src="${IMG}office3.jpg" alt="Mavr ofisi qavat rejasi" class="plan">${rooms}${empty}</div>
            <aside class="feed"><div class="fh"><h2 class="h">Jonli lenta</h2><span class="live"><i></i>LIVE</span></div><div class="fl">${feed}</div>
                <h3 class="h">Bugun CRMʻda vaqt</h3><div class="bars">${top.map(p => `<div class="bar"><span class="av">${esc(initials(p.name))}</span><span class="tr"><i style="width:${Math.min(100, Math.max(8, ((d.minutes - toMin(p.since || '09:00')) / 540) * 100))}%"></i></span><span class="v">${p.since ? dur(d.minutes - toMin(p.since)) : '—'}</span></div>`).join('') || '<div class="fe-empty">—</div>'}</div>
                <div class="cnt"><div><b class="h">${d.counts.ofis}</b><span>ofisda</span></div><div><b class="h">${d.counts.uy}</b><span>onlayn</span></div><div><b class="h">${(d.lessons || []).length} guruh</b><span>darsda</span></div></div></aside></div>`;
    }
    const dur = m => m > 0 ? `${Math.floor(m / 60)} s ${String(m % 60).padStart(2, '0')} d` : '—';
    const toMin = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5)) || 0;

    function renderOffice() {
        const ov = document.getElementById('v2Office'); if (!ov || !OF.data) return;
        const d = OF.data, now = window.tkDate();
        ov.querySelector('.v2o-of-live').textContent = `LIVE · ${WD[now.getDay()]} ${d.time}`;
        ov.querySelector('.v2o-of-body').innerHTML = officeHtml(d);
        ov.querySelectorAll('[data-pid]').forEach(b => b.onclick = e => { e.stopPropagation(); showPerson(OF.list[b.dataset.pid], b); });
    }
    function showPerson(p, anchor) {
        const ov = document.getElementById('v2Office'); ov.querySelector('.v2o-pop')?.remove();
        if (!p) return;
        const map = ov.querySelector('.map').getBoundingClientRect(), a = anchor.getBoundingClientRect();
        const st = p.status === 'ofis' ? (p.late ? `⏰ kechikdi · ${p.since}` : `🟢 ofisda · ${p.since || '—'} dan`) : '🏠 uydan (CRM sessiyasi faol)';
        ov.querySelector('.map').insertAdjacentHTML('beforeend', `<div class="v2o-pop" role="dialog" aria-label="${esc(p.name)}" style="left:${Math.min(a.left - map.left, map.width - 300)}px;top:${a.bottom - map.top + 6}px">${p.avatar ? `<img src="${esc(p.avatar)}" alt="">` : `<img src="${IMG}sp${p.sprite}.png" alt="">`}<div><b>${esc(p.name)}</b><span>${esc(p.role)} · ${esc(p.room)}-xona</span><em>${esc(st)}</em></div></div>`);
    }
    async function loadOffice() {
        if (document.hidden) return;
        try { OF.data = await api('/api/v2/office'); renderOffice(); } catch (e) { const b = document.querySelector('#v2Office .v2o-of-body'); if (b && !OF.data) b.innerHTML = `<div class="v2-empty">${esc(e.message)}</div>`; }
    }
    function openOffice() {
        if (document.getElementById('v2Office')) return;
        document.body.insertAdjacentHTML('beforeend', `<div id="v2Office" class="${reduce() ? 'calm' : ''}" role="dialog" aria-modal="true" aria-label="Onlayn ofis">
            <header><span class="v2-logo"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10l4-4 4 4 4-4 4 4M4 17l4-4 4 4 4-4 4 4"/></svg></span><span class="br">Mavriyat</span><h1 class="h">Onlayn ofis</h1><span class="v2o-of-live">LIVE</span><span style="flex:1"></span>
            <div class="g v2-tabs">${FILTERS.map(([v, l]) => `<button type="button" data-of="${v}" class="${OF.filter === v ? 'on' : ''}">${l}</button>`).join('')}</div>
            <button type="button" class="g v2o-hb" disabled title="Musiqa fayli yoʻq">🎵 Fon musiqasi</button>
            <button type="button" class="g v2o-hb" id="v2OfSnd" aria-pressed="${OF.sound}" title="${OF.sound ? 'Ovozlar yoqilgan' : 'Ovozlar oʻchiq'}" style="${OF.sound ? '' : 'opacity:.6'}">🔔 Ovozlar</button>
            <button type="button" class="v2o-hb dark" id="v2OfClose">✕ CRMʻga qaytish</button></header><div class="v2o-of-body"><div class="v2-empty">Yuklanmoqda…</div></div></div>`);
        const ov = document.getElementById('v2Office');
        ov.querySelectorAll('[data-of]').forEach(b => b.onclick = () => { OF.filter = b.dataset.of; ov.querySelectorAll('[data-of]').forEach(x => x.classList.toggle('on', x === b)); renderOffice(); });
        ov.querySelector('#v2OfSnd').onclick = e => { OF.sound = !OF.sound; localStorage.setItem('v2OfSnd', OF.sound ? '1' : ''); e.currentTarget.style.opacity = OF.sound ? '' : '.6'; e.currentTarget.title = OF.sound ? 'Ovozlar yoqilgan' : 'Ovozlar oʻchiq'; e.currentTarget.setAttribute('aria-pressed', OF.sound); };
        ov.querySelector('#v2OfClose').onclick = closeOffice;
        ov.addEventListener('click', e => { if (!e.target.closest('.pp, .v2o-pop')) ov.querySelector('.v2o-pop')?.remove(); });
        document.addEventListener('keydown', escClose);
        loadOffice();
        OF.timer = setInterval(loadOffice, 30000);
    }
    const escClose = e => { if (e.key === 'Escape') closeOffice(); };
    function closeOffice() { clearInterval(OF.timer); document.getElementById('v2Office')?.remove(); document.removeEventListener('keydown', escClose); }

    // ── Jonli tostlar (tepa panel) — faqat tegishli odamga (server filtrlaydi) ──
    const seen = new Set(JSON.parse(sessionStorage.getItem('v2OfSeen') || '[]'));
    let primed = seen.size > 0;
    async function pollToasts() {
        if (document.hidden || document.getElementById('v2Office')) return;
        let d; try { d = await api('/api/v2/office'); } catch { return; }
        const cnt = document.getElementById('v2OfCnt'); if (cnt) cnt.textContent = d.counts?.ofis ? ` · ${d.counts.ofis}` : '';
        const fresh = d.events.filter(e => !seen.has(e.id));
        fresh.forEach(e => seen.add(e.id));
        sessionStorage.setItem('v2OfSeen', JSON.stringify([...seen].slice(-300)));
        if (!primed) { primed = true; return; }
        fresh.slice(0, 3).forEach((e, i) => setTimeout(() => toast(e), i * 900));
    }
    function toast(e) {
        let box = document.getElementById('v2Toasts');
        if (!box) { document.body.insertAdjacentHTML('beforeend', '<div id="v2Toasts" aria-live="polite"></div>'); box = document.getElementById('v2Toasts'); }
        const ic = e.kind === 'sotuv' ? '🎉' : e.kind === 'kechikdi' ? '⏰' : '👋';
        box.insertAdjacentHTML('afterbegin', `<button type="button" class="g v2o-toast ${e.kind}"><span class="ic">${ic}</span><span><b>${esc(e.name)}</b> ${esc(e.text)}</span><span class="tm">${esc(e.time)}</span></button>`);
        if (OF.sound) chime();
        const t = box.firstElementChild; t.onclick = () => { t.remove(); openOffice(); };
        setTimeout(() => t.remove(), 6000);
    }

    function chime() {
        try { const a = new (window.AudioContext || window.webkitAudioContext)(); const o = a.createOscillator(), g = a.createGain(); o.frequency.value = 880; g.gain.setValueAtTime(0.06, a.currentTime); g.gain.exponentialRampToValueAtTime(0.0001, a.currentTime + 0.35); o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + 0.36); } catch { /* ovoz yo'q */ }
    }
    function init() {
        const head = document.querySelector('.top-header');
        if (head && !document.getElementById('v2OfficeBtn')) {
            (head.querySelector('.header-actions') || head).insertAdjacentHTML('afterbegin', '<button type="button" class="v2o-ofbtn" id="v2OfficeBtn" aria-label="Onlayn ofis"><i></i>Onlayn ofis<span id="v2OfCnt"></span></button>');
            document.getElementById('v2OfficeBtn').onclick = openOffice;
        }
        checkLock(); setInterval(checkLock, 5 * 60000);
        pollToasts(); setInterval(pollToasts, 30000);
    }

    window.V2Ops = { expenses, textbook, hrStructure, financeHome, hrStaff, hrPenalties, myCabinet, timetableWeek, salesPlan, teacherAttendance, takeRoot, leaveRoot, rating, salesLeave, kommunal, managerHome, cleanerHome, renderHome, openOffice, closeOffice, checkLock, syncLock, isLocked, init, _officeHtml: officeHtml };
})();
