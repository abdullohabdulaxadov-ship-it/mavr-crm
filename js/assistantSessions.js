// Yordamchi ustoz mashg'ulotlari — CRM sahifasi (tab: assistant-sessions).
//   Yordamchi ustoz: haftalik bo'sh vaqtlarini belgilaydi, o'ziga yozilgan
//   o'quvchilarni ko'radi va mashg'ulotni "o'tdi / kelmadi" deb belgilaydi.
//   Rahbariyat / qabulxona: hamma yordamchilarning vaqti va yozilishlari.
// Server: server/routes/assistantSessions.js
(function () {
    const WEEKDAYS = ['', 'Dushanba', 'Seshanba', 'Chorshanba', 'Payshanba', 'Juma', 'Shanba', 'Yakshanba'];
    const STATUS = {
        booked: ['Yozilgan', '#27519F'], done: ["O'tdi", '#1a8a4a'],
        missed: ['Kelmadi', '#c0392b'], cancelled: ['Bekor qilingan', '#8a8f98'],
    };
    const esc = s => (typeof escapeHtml === 'function' ? escapeHtml(String(s ?? '')) : String(s ?? ''));
    const toast = m => (typeof showMiniToast === 'function' ? showMiniToast(m, 2600) : alert(m));
    const state = { config: null, assistantId: '', windows: [], bookings: [] };

    function fmtDate(d) {
        const [y, m, day] = d.split('-').map(Number);
        const wd = new Date(Date.UTC(y, m - 1, day)).getUTCDay() || 7;
        return `${String(day).padStart(2, '0')}.${String(m).padStart(2, '0')} · ${WEEKDAYS[wd].slice(0, 2)}`;
    }

    async function load() {
        const root = document.getElementById('assistantSessionsRoot');
        if (!root) return;
        root.innerHTML = '<div class="card" style="padding:24px;color:var(--text-muted)">Yuklanmoqda…</div>';
        try {
            state.config = await apiFetch('/api/assistant-sessions/config');
            if (!state.config.canManage) state.assistantId = state.config.myAssistantId;
            else if (state.assistantId === null) { /* «Hamma yordamchilar» */ }
            else if (!state.config.assistants.some(a => a.id === state.assistantId)) state.assistantId = state.config.assistants[0]?.id || '';
            const q = state.assistantId ? `?assistantId=${encodeURIComponent(state.assistantId)}` : '';
            const [av, bk] = await Promise.all([
                state.assistantId ? apiFetch(`/api/assistant-sessions/availability${q}`) : Promise.resolve({ windows: [] }),
                apiFetch(`/api/assistant-sessions/bookings${q}`),
            ]);
            state.windows = av.windows || [];
            state.bookings = bk.bookings || [];
            render();
        } catch (err) {
            root.innerHTML = `<div class="card" style="padding:24px">${esc(err.message)}</div>`;
        }
    }

    function windowsHtml() {
        if (!state.assistantId) {
            return `<div style="color:var(--text-muted);font-size:13px">Bo'sh vaqtlarni ko'rish va o'zgartirish uchun yordamchi ustozni tanlang.</div>`;
        }
        const rows = state.windows.map((w, i) => `
            <div class="as-row" data-i="${i}" style="display:flex;gap:8px;align-items:center;margin-bottom:8px;flex-wrap:wrap">
                <select class="form-control as-wd" style="width:150px">${WEEKDAYS.slice(1).map((n, k) =>
                    `<option value="${k + 1}" ${w.weekday === k + 1 ? 'selected' : ''}>${n}</option>`).join('')}</select>
                <input type="time" class="form-control as-start" value="${esc(w.start)}" step="1800" style="width:120px">
                <span>—</span>
                <input type="time" class="form-control as-end" value="${esc(w.end)}" step="1800" style="width:120px">
                <button type="button" class="btn-ghost as-del" title="O'chirish">✕</button>
            </div>`).join('');
        return `${rows || `<div style="color:var(--text-muted);font-size:13px;margin-bottom:8px">Hali bo'sh vaqt kiritilmagan — o'quvchilar sizga yozila olmaydi.</div>`}
            <div style="display:flex;gap:8px;margin-top:6px">
                <button type="button" class="btn-ghost" id="asAddWindow">+ Vaqt qo'shish</button>
                <button type="button" class="btn-primary-sm" id="asSaveWindows">Saqlash</button>
            </div>
            <div style="font-size:12px;color:var(--text-muted);margin-top:8px">
                Har bir oyna ${state.config.sessionMinutes} daqiqalik mashg'ulotlarga bo'linadi. O'quvchi haftasiga
                ko'pi bilan ${state.config.weeklyLimit} marta yoziladi, ${state.config.bookAheadDays} kun oldinga.
            </div>`;
    }

    function bookingsHtml() {
        if (!state.bookings.length) return `<div style="color:var(--text-muted);font-size:13px">Hozircha yozilgan o'quvchi yo'q.</div>`;
        const showAssistant = state.config.canManage && !state.assistantId;
        return `<div class="table-responsive"><table class="table"><thead><tr>
                <th>Sana</th><th>Vaqt</th>${showAssistant ? '<th>Yordamchi</th>' : ''}<th>O'quvchi</th><th>Holat</th><th></th>
            </tr></thead><tbody>${state.bookings.map(b => {
                const [label, color] = STATUS[b.status] || [b.status, '#555'];
                const actions = b.status === 'booked' ? `
                    <button type="button" class="btn-ghost as-st" data-id="${b.id}" data-st="done">O'tdi</button>
                    <button type="button" class="btn-ghost as-st" data-id="${b.id}" data-st="missed">Kelmadi</button>
                    <button type="button" class="btn-ghost as-st" data-id="${b.id}" data-st="cancelled">Bekor</button>` : '';
                return `<tr>
                    <td>${esc(fmtDate(b.date))}</td><td>${esc(b.start)}–${esc(b.end)}</td>
                    ${showAssistant ? `<td>${esc(b.assistantName)}</td>` : ''}
                    <td>${esc(b.studentName || b.studentId)}${b.topic ? `<div style="font-size:11px;color:var(--text-muted)">Mavzu: ${esc(b.topic)}</div>` : ''}${b.studentPhone ? `<div style="font-size:11px;color:var(--text-muted)">${esc(b.studentPhone)}</div>` : ''}</td>
                    <td><span style="color:${color};font-weight:600">${esc(label)}</span>${b.note ? `<div style="font-size:11px;color:var(--text-muted)">${esc(b.note)}</div>` : ''}</td>
                    <td style="white-space:nowrap">${actions}</td></tr>`;
            }).join('')}</tbody></table></div>`;
    }

    // V2 (D-A3): kanvas markupi — Akademik tablari, haftalik jadval va bugungi yozilganlar;
    // boshqarish (bo'sh vaqt tahriri, holat belgilash) pastdagi yig'ma blokda.
    const toMin = t => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
    const hm = m => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
    function v2Html() {
        const c = state.config;
        const TABS = [['Sinov darslari', 'teachers-section', {}], ["Yordamchi mashg'ulotlari", 'assistant-sessions', {}], ['Ustozlar reytingi', 'teachers-section', { teachersSection: 'rating' }], ['Darslik', 'teachers-section', { teachersSection: 'textbook' }]];
        const tabs = `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${TABS.map((t, i) => `<a href="#" role="tab" data-at="${i}" aria-selected="${i === 1}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${i === 1 ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}">${t[0]}</a>`).join('')}</div>`;
        const now = new Date(); const wd0 = (now.getDay() + 6) % 7; const mon = new Date(now); mon.setDate(now.getDate() - wd0);
        const dates = [0, 1, 2, 3, 4].map(i => { const d = new Date(mon); d.setDate(mon.getDate() + i); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
        const ws = state.windows.filter(w => w.weekday <= 5);
        let from = 16 * 60, to = 18 * 60;
        if (ws.length) { from = Math.min(...ws.map(w => toMin(w.start))); to = Math.min(from + 240, Math.max(...ws.map(w => toMin(w.end)))); }
        const times = []; for (let m = from; m < to; m += c.sessionMinutes || 30) times.push(m);
        const act = state.bookings.filter(b => b.status !== 'cancelled');
        const cell = (k, t) => {
            const busy = act.some(b => b.date === dates[k] && b.start === hm(t));
            const free = ws.some(w => w.weekday === k + 1 && toMin(w.start) <= t && t < toMin(w.end));
            const st = busy ? 'background: #27519F; color: #FFFFFF' : free ? 'background: rgba(21,128,61,0.12); color: #15803D' : 'background: rgba(22,35,59,0.04); color: #15803D';
            return `<span style="height: 34px; border-radius: 10px; font-size: 11.5px; display: flex; align-items: center; justify-content: center; ${st}">${busy ? 'band' : free ? "bo'sh" : ''}</span>`;
        };
        const row = `display: grid; grid-template-columns: 70px repeat(5,1fr); gap: 6px`;
        const name = c.assistants.find(a => a.id === state.assistantId)?.name || (state.assistantId ? '—' : 'hamma yordamchilar');
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        const LBL = { booked: 'Kutilmoqda', done: "O'tdi", missed: 'Kelmadi', cancelled: 'Bekor qilingan' };
        const todays = state.bookings.filter(b => b.date === today);
        return `${tabs}<div style="display: grid; grid-template-columns: 1.3fr 1fr; gap: 14px"><section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Hafta · ${esc(name)}</h2><span style="font-size: 12px; color: #4A5873">o'quvchi ilovadan yoziladi · haftasiga ${c.weeklyLimit} tagacha · ${c.sessionMinutes} daq</span></div><div style="display: grid; gap: 6px"><div style="${row}; font-size: 12px; color: #4A5873"><span></span><span>Du</span><span>Se</span><span>Chor</span><span>Pay</span><span>Ju</span></div>${times.map(t => `<div style="${row}"><b style="font-size: 12.5px; padding-top: 8px">${hm(t)}</b>${[0, 1, 2, 3, 4].map(k => cell(k, t)).join('')}</div>`).join('')}</div></section>
<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">Bugun yozilganlar</h2></div>${todays.map(b => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${esc(b.start)} · ${esc(b.studentName || b.studentId)}${b.topic ? ` · ${esc(String(b.topic).split(' · ').pop())}` : ''}</span><b>${LBL[b.status] || esc(b.status)}</b></div>`).join('') || `<div style="padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px; color: #4A5873">—</div>`}</section></div>`;
    }


    // V2 (D-R3b): yordamchi ustozning o'z kabineti — bronlar, test/sertifikat, oy hisobi (kanvas markupi)
    // D-R3b: «Bo'sh vaqtlarim» menyu bandi — bo'sh vaqtlar va yozilganlar (kabinet sahifasida alohida havola yo'q)
    function v2Slots(root) {
        window.MavrShell?.setTitle("Bo'sh vaqtlarim", "Har haftalik bo'sh vaqtlar va yozilgan o'quvchilar");
        root.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px"><div class="card" style="padding:24px"><h3 style="font-size:15px;font-weight:700;margin:0 0 14px">Bo'sh vaqtlar (har hafta)</h3>${windowsHtml()}</div><div class="card" style="padding:24px"><h3 style="font-size:15px;font-weight:700;margin:0 0 14px">Yozilgan o'quvchilar</h3>${bookingsHtml()}</div></div>`;
        bind(root);
    }
    async function v2Cabinet(root) {
        if (window.__v2AsView === 'slots') { v2Slots(root); return; }
        const u = (typeof getCurrentUser === 'function' ? getCurrentUser() : null) || {};
        window.MavrShell?.setTitle(u.name || '—', 'Yordamchi ustoz · bronlar (Student App) va sertifikat testlari');
        const c = await apiFetch('/api/twosix/certs').catch(() => null);
        const me = (c?.items || []).filter(i => i.addedById === String(u.id || ''));
        const pad = n => String(n).padStart(2, '0'); const now = new Date();
        const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; const mon = today.slice(0, 7);
        const MONS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
        const d10 = x => String(x || '').slice(0, 10);
        const todayC = me.filter(i => d10(i.createdAt) === today); const stock = me.filter(i => i.state === 'zaxira');
        const lv = xs => { const m = {}; xs.forEach(i => { m[i.level] = (m[i.level] || 0) + 1; }); return Object.entries(m).map(([l, n]) => `${l} ×${n}`).join(', ') || '—'; };
        const booked = state.bookings.filter(b => b.status === 'booked');
        const monthB = state.bookings.filter(b => String(b.date).startsWith(mon));
        const kpi = (l, v, sub) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden"><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${esc(sub)}</span></div>`;
        const sect = (t, body, extra = '') => `<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2>${extra}</div>${body}</section>`;
        const row = inner => `<div style="display: flex; align-items: center; gap: 10px; padding: 9px 0; border-top: 1px solid rgba(22,35,59,.07); font-size: 13px">${inner}</div>`;
        const btn = (t, attrs, dark) => `<button type="button" ${attrs} style="padding: 7px 12px; border-radius: 10px; border: 0; background: ${dark ? '#27519F; color: #FFFFFF' : 'rgba(22,35,59,.06); color: #16233B'}; font-weight: 700; font-size: 12.5px">${t}</button>`;
        const badge = (t, blue) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${blue ? 'rgba(39,81,159,0.10); color: #1D3E7D' : 'rgba(21,128,61,0.10); color: #15803D'}; white-space: nowrap">${t}</span>`;
        const av = (n, src) => src ? `<img src="${esc(src)}" alt="" style="width: 32px; height: 32px; border-radius: 16px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">` : avTxt(n);
        const avTxt = n => `<span style="width: 32px; height: 32px; border-radius: 16px; background: linear-gradient(135deg,#3568C4,#5EC8F2); color: #FFFFFF; font-size: 11px; font-weight: 700; display: flex; align-items: center; justify-content: center; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">${esc(String(n || '?').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase())}</span>`;
        const when = b => b.date === today ? 'bugun' : esc(fmtDate(b.date));
        const list = [...booked, ...state.bookings.filter(b => b.status === 'done' && b.date >= today)].slice(0, 3);
        const days = {}; me.forEach(i => { (days[d10(i.createdAt)] ||= []).push(i); });
        const fieldS = 'height: 42px; border-radius: 11px; border: 1px solid rgba(22,35,59,.14); padding: 0 10px; font-weight: 500; background: #FFFFFF; box-sizing: border-box; font-size: 12px';
        // D-R3b: V2 maydon komponenti — kanvasdagi «B2 ▾» / «03.12.2026» ko'rinishi, ustida shaffof native select/date (klaviatura va mobil ishlaydi)
        const v2Box = 'position: relative; height: 40px; border-radius: 11px; border: 1px solid rgba(22,35,59,.14); padding: 0 10px; display: flex; align-items: center; font-weight: 500; background: #FFFFFF; font-size: 13px';
        const v2Over = 'position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; font-size: 16px';
        const dmy = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? `${v.slice(8, 10)}.${v.slice(5, 7)}.${v.slice(0, 4)}` : '—';
        const v2Sel = (id, opts, sel) => `<span style="${v2Box}"><span data-v2txt>${esc((opts.find(o => o[0] === sel) || opts[0] || ['', ''])[1])} ▾</span><select id="${id}" data-v2sel style="${v2Over}">${opts.map(([v, l]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></span>`;
        const v2Date = (id, val) => `<span style="${v2Box}"><span data-v2txt>${dmy(val)}</span><input type="date" id="${id}" data-v2date value="${esc(val)}" style="${v2Over}"></span>`;
        const step = (n, bg, t, d) => `<div style="display: grid; gap: 6px; justify-items: center; text-align: center; font-size: 12px"><span style="width: 42px; height: 42px; border-radius: 50%; display: grid; place-items: center; background: ${bg}; color: #FFFFFF; font-weight: 800">${n}</span><b style="font-size: 12.5px">${t}</b><span style="color: #4A5873">${d}</span></div>`;
        const phone = inner => `<div style="box-sizing: content-box; width: 250px; border-radius: 34px; padding: 34px 14px 18px; background: #0F172A; box-shadow: 0 0 0 7px #16233B, 0 20px 40px rgba(22,35,59,.3); display: grid; gap: 10px"><div style="border-radius: 18px; padding: 12px; background: rgba(255,255,255,.08); color: #FFFFFF; font-size: 12.5px; line-height: 1.45">${inner}</div></div>`;
        const b0 = booked[0];
        root.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px"><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kpi('Tasdiq kutayotgan bron', String(booked.length), 'Student Appʻdan')}${kpi('Bugun yechilgan test', String(todayC.length), lv(todayC))}${kpi('Mening zaxiram', `${stock.length} sertifikat`, 'ishlatilmagan')}${kpi('Oy: test / sertifikat', `${me.filter(i => d10(i.createdAt).startsWith(mon)).length} / ${me.filter(i => i.state !== 'zaxira' && d10(i.usedAt).startsWith(mon)).length}`, MONS[now.getMonth()])}</div>
<div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px">${sect('Bronlar', list.map(b => row(`${av(b.studentName, b.studentAvatar)}<span style="flex: 1"><b>${esc(b.studentName || b.studentId)}</b> · ${when(b)} ${esc(b.start)} · <span style="color: #4A5873">${esc(String(b.topic || '—').split(' · ').pop())}</span></span>${b.status === 'booked' && !b.confirmed ? `${btn('Tasdiqlash', `class="as-cf" data-id="${b.id}"`, true)} ${btn('Rad', `class="as-st" data-id="${b.id}" data-st="cancelled"`)}` : b.status === 'booked' ? `${btn("O'tdi", `class="as-st" data-id="${b.id}" data-st="done"`, true)} ${btn('Rad', `class="as-st" data-id="${b.id}" data-st="cancelled"`)}` : badge("O'tdi")}`)).join('') || row('<span style="color: #4A5873">—</span>'), '<span style="font-size: 12px; color: #4A5873">oʻquvchi Student Appʻda bron qiladi → sizga CRM + Telegram xabari</span>')}<div style="border-radius: 18px; padding: 14px; background: #E7F3FB; display: grid; gap: 8px; font-size: 13px"><div style="display: flex; gap: 8px; align-items: center"><svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><circle cx="12" cy="12" r="12" fill="#229ED9"/><path d="M5.4 11.7l11.5-4.4c.5-.2 1 .1.8.9l-2 9.3c-.1.6-.5.8-1 .5l-2.9-2.1-1.4 1.3c-.2.2-.3.3-.6.3l.2-3 5.4-4.9c.2-.2 0-.3-.3-.1l-6.7 4.2-2.9-.9c-.6-.2-.6-.6.1-.9z" fill="#FFFFFF"/></svg><b>@mavriy_bot</b></div><div style="background: #FFFFFF; border-radius: 14px; padding: 10px 12px; line-height: 1.5">📅 Yangi bron: <b>${esc(b0?.studentName || '—')}</b><br>${b0 ? `${when(b0)} ${esc(b0.start)} · ${esc(String(b0.topic || '—').split(' · ').pop())} · ${state.config.sessionMinutes} daq` : '—'}</div><div style="display: flex; gap: 6px"><span style="padding: 7px 12px; border-radius: 10px; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 12.5px">✅ Tasdiqlash</span><span style="padding: 7px 12px; border-radius: 10px; background: #FFFFFF; color: #B42318; font-weight: 700; font-size: 12.5px">❌ Rad etish</span></div></div></div>
<div style="display: grid; grid-template-columns: 1fr 1.2fr; gap: 14px">${sect('+ Test yechdim', `<form id="asCert" style="display: grid; gap: 10px"><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 8px"><label style="display: grid; gap: 4px; font-size: 12px; font-weight: 600">Platforma${v2Sel('asPlat', [['Ibrat farzandlari', 'Ibrat farzandlari']], 'Ibrat farzandlari')}</label><label style="display: grid; gap: 4px; font-size: 12px; font-weight: 600">Sana${v2Date('asDate', today)}</label><label style="display: grid; gap: 4px; font-size: 12px; font-weight: 600">Daraja${v2Sel('asLv', (c?.levels || ['B1', 'B2', 'C1']).map(l => [l, l]), 'B2')}</label><label style="display: grid; gap: 4px; font-size: 12px; font-weight: 600">Olingan sertifikat${v2Sel('asCnt', [1, 2, 3, 4, 5].map(n => [String(n), `${n} ta`]), '1')}</label></div><label style="display: grid; gap: 4px; font-size: 12px; font-weight: 600">Sertifikat ID / skrinshot<input id="asNo" required placeholder="ID (bir nechta boʻlsa vergul bilan)" style="${fieldS}"><span style="height: 43px; border-radius: 11px; border: 1.5px dashed rgba(39,81,159,.4); display: flex; align-items: center; padding: 0 10px; color: #27519F; font-weight: 700; position: relative" id="asPhL">+ rasm yuklash (majburiy)<input id="asPh" type="file" accept="image/png,image/jpeg,image/webp" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"></span></label><button type="submit" style="padding: 7px 12px; border-radius: 10px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 12.5px; text-align: left">Saqlash · zaxiraga +1</button></form>`)}${sect('Mening testlarim', Object.entries(days).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3).map(([d, xs]) => { const used = xs.filter(i => i.state !== 'zaxira'); return row(`<b style="width: 70px">${esc(d.slice(8, 10))}.${esc(d.slice(5, 7))}</b><span style="flex: 1">${xs.length} ta test · ${lv(xs)}</span>${used.length ? badge(used.length === 1 && used[0].leadName ? `ishlatildi → ${esc(used[0].leadName)}` : `${used.length} ishlatildi`) : badge(`zaxirada ${xs.length}`, true)}`); }).join('') || row('<span style="color: #4A5873">—</span>'))}</div>
${sect('Mashgʻulot qanday hisobga olinadi', `<div style="display: grid; grid-template-columns: repeat(6,1fr); gap: 8px">${step(1, '#7C3AED', 'Bron', 'oʻquvchi Student Appʻda')}${step(2, '#27519F', 'Tasdiq', 'ustoz CRM yoki botda')}${step(3, '#0E7490', 'Xabar', 'oʻquvchiga: «tasdiqlandi»')}${step(4, '#B45309', 'Mashgʻulot', 'belgilangan vaqtda')}${step(5, '#E0457B', 'Soʻrov', 'oʻquvchidan: «shugʻullandimi?»')}${step(6, '#15803D', 'Hisob', '«Ha» → statistikaga')}</div>`)}
<div style="display: grid; grid-template-columns: 1fr 260px 260px; gap: 18px; align-items: start">${sect(`Mening oyim · ${MONS[now.getMonth()]}`, row(`<b style="width: 150px">Oʻquvchilar (oy)</b><span style="flex: 1">${new Set(monthB.map(b => b.studentId)).size} ta oʻquvchi</span>${badge('tasdiqlangan')}`) + row(`<b style="width: 150px">Mashgʻulotlar</b><span style="flex: 1">${monthB.filter(b => b.status === 'done').length} boʻldi · ${monthB.filter(b => b.status === 'missed').length} kelmadi · ${monthB.filter(b => b.status === 'booked').length} kutilmoqda</span>`) + row(`<b style="width: 150px">Testlar / sertifikatlar</b><span style="flex: 1">${me.filter(i => d10(i.createdAt).startsWith(mon)).length} / ${me.length}</span>`) + row(`<b style="width: 150px">Maosh (${MONS[now.getMonth()]})</b><span style="flex: 1"><b>—</b></span>${badge('oy oxirida', true)}`))}${phone(`✅ <b>Bron tasdiqlandi</b><br>${esc(u.name || '—')} · ${b0 ? `${when(b0)} ${esc(b0.start)}` : '—'}`)}${phone(`🤔 <b>Mashgʻulot boʻldimi?</b><br>${esc(u.name || '—')} siz bilan shugʻullandimi?<div style="display: flex; gap: 6px; margin-top: 10px"><span style="flex: 1; text-align: center; padding: 9px; border-radius: 12px; background: #15803D; color: #FFFFFF; font-weight: 800; font-size: 12.5px">Ha, boʻldi</span><span style="flex: 1; text-align: center; padding: 9px; border-radius: 12px; background: #B42318; color: #FFFFFF; font-weight: 800; font-size: 12.5px">Yoʻq</span></div>`)}</div>
</div>`;
        root.querySelectorAll('[data-v2sel]').forEach(x => x.addEventListener('change', () => { x.parentElement.querySelector('[data-v2txt]').textContent = `${x.selectedOptions[0]?.textContent || ''} ▾`; }));
        root.querySelector('#asCnt')?.addEventListener('change', e => { const b = root.querySelector('#asCert button[type=submit]'); if (b) b.textContent = `Saqlash · zaxiraga +${e.target.value}`; });
        root.querySelectorAll('[data-v2date]').forEach(x => x.addEventListener('change', () => { x.parentElement.querySelector('[data-v2txt]').textContent = dmy(x.value); }));
        root.querySelector('#asPh').addEventListener('change', e => { const f = e.target.files[0]; if (f) root.querySelector('#asPhL').firstChild.textContent = f.name; });
        root.querySelector('#asCert').onsubmit = async e => {
            e.preventDefault();
            const file = root.querySelector('#asPh').files[0];
            if (!file) { toast('Rasm majburiy'); return; }
            const photo = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(file); });
            // «Olingan sertifikat»: N ta — har biri alohida zaxira yozuvi (ID'lar vergul bilan, yetmasa -1, -2 …)
            const n = Number(root.querySelector('#asCnt').value) || 1;
            const ids = root.querySelector('#asNo').value.split(',').map(x => x.trim()).filter(Boolean);
            const nos = Array.from({ length: n }, (_, i) => ids[i] || (n > 1 ? `${ids[0]}-${i + 1}` : ids[0]));
            try { for (const certNo of nos) await apiFetch('/api/twosix/certs', { method: 'POST', body: JSON.stringify({ level: root.querySelector('#asLv').value, certNo, photo }) }); toast(`Zaxiraga +${n}`); load(); } catch (x) { toast(x.message); }
        };
        bind(root);
    }

    function render() {
        const root = document.getElementById('assistantSessionsRoot');
        const c = state.config;
        if (document.body.classList.contains('v2')) {
            const sec = document.getElementById('tab-assistant-sessions'); const bar = sec?.querySelector('.page-title-bar'); if (bar) bar.style.display = 'none';
            if (!c.canManage) { v2Cabinet(root); return; }
            window.MavrShell?.setTitle('Akademik boʻlim', "Yordamchi ustoz: bo'sh vaqtlar, yozilganlar, O'tdi/Kelmadi");
            const picker = c.canManage ? `<select class="form-control" id="asAssistantPick" style="max-width:280px;margin-bottom:12px"><option value="">Hamma yordamchilar</option>${c.assistants.map(a => `<option value="${esc(a.id)}" ${a.id === state.assistantId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}</select>` : '';
            root.innerHTML = `<div style="display:flex;flex-direction:column;gap:14px">${v2Html()}<details class="as-manage"><summary style="cursor:pointer;font-size:13px;color:#4A5873">Boshqarish: bo'sh vaqtlar va barcha yozilishlar</summary><div style="margin-top:12px">${picker}
                <div class="card" style="padding:24px;margin-bottom:16px"><h3 style="font-size:15px;font-weight:700;margin:0 0 14px">Bo'sh vaqtlar (har hafta)</h3>${windowsHtml()}</div>
                <div class="card" style="padding:24px"><h3 style="font-size:15px;font-weight:700;margin:0 0 14px">Yozilgan o'quvchilar</h3>${bookingsHtml()}</div></div></details></div>`;
            root.querySelectorAll('[data-at]').forEach(a => a.onclick = e => { e.preventDefault(); const t = [['teachers-section', {}], ['assistant-sessions', {}], ['teachers-section', { teachersSection: 'rating' }], ['teachers-section', { teachersSection: 'textbook' }]][a.dataset.at]; window.switchTab(t[0], t[1]); });
            if (state.manageOpen) root.querySelector('.as-manage').open = true;
            root.querySelector('.as-manage').addEventListener('toggle', e => { state.manageOpen = e.target.open; });
            bind(root);
            return;
        }
        const picker = c.canManage ? `
            <select class="form-control" id="asAssistantPick" style="max-width:280px">
                <option value="">Hamma yordamchilar</option>
                ${c.assistants.map(a => `<option value="${esc(a.id)}" ${a.id === state.assistantId ? 'selected' : ''}>${esc(a.name)}</option>`).join('')}
            </select>` : '';
        root.innerHTML = `
            ${picker ? `<div style="margin-bottom:16px">${picker}</div>` : ''}
            ${c.canManage && !c.assistants.length ? `<div class="card" style="padding:16px;margin-bottom:16px">HR'da "Yordamchi o'qituvchi" lavozimidagi faol xodim yo'q.</div>` : ''}
            <div class="card" style="padding:24px;margin-bottom:16px">
                <h3 style="font-size:15px;font-weight:700;margin:0 0 14px">Bo'sh vaqtlar (har hafta)</h3>
                ${windowsHtml()}
            </div>
            <div class="card" style="padding:24px">
                <h3 style="font-size:15px;font-weight:700;margin:0 0 14px">Yozilgan o'quvchilar</h3>
                ${bookingsHtml()}
            </div>`;
        bind(root);
    }

    function readWindows(root) {
        return [...root.querySelectorAll('.as-row')].map(r => ({
            weekday: Number(r.querySelector('.as-wd').value),
            start: r.querySelector('.as-start').value,
            end: r.querySelector('.as-end').value,
        }));
    }

    function bind(root) {
        root.querySelector('#asAssistantPick')?.addEventListener('change', e => { state.assistantId = e.target.value || null; load(); });
        root.querySelector('#asAddWindow')?.addEventListener('click', () => {
            state.windows = readWindows(root);
            const last = state.windows[state.windows.length - 1];
            state.windows.push({ weekday: last ? Math.min(last.weekday + 1, 7) : 1, start: '14:00', end: '16:00' });
            render();
        });
        root.querySelectorAll('.as-del').forEach(btn => btn.addEventListener('click', () => {
            state.windows = readWindows(root);
            state.windows.splice(Number(btn.closest('.as-row').dataset.i), 1);
            render();
        }));
        root.querySelector('#asSaveWindows')?.addEventListener('click', async () => {
            try {
                const body = { windows: readWindows(root) };
                if (state.config.canManage) body.assistantId = state.assistantId;
                const res = await apiFetch('/api/assistant-sessions/availability', { method: 'PUT', body: JSON.stringify(body) });
                state.windows = res.windows;
                toast("Bo'sh vaqtlar saqlandi");
                render();
            } catch (err) { toast(err.message); }
        });
        // D-R3b: Student App'dan kelgan, hali tasdiqlanmagan bron — «Tasdiqlash»
        root.querySelectorAll('.as-cf').forEach(btn => btn.addEventListener('click', async () => {
            try { await apiFetch(`/api/assistant-sessions/bookings/${btn.dataset.id}/confirm`, { method: 'POST', body: JSON.stringify({ assistantId: state.assistantId || undefined }) }); toast('Bron tasdiqlandi'); load(); } catch (err) { toast(err.message); }
        }));
        root.querySelectorAll('.as-st').forEach(btn => btn.addEventListener('click', async () => {
            const status = btn.dataset.st;
            let note;
            if (status === 'done') note = prompt("Mashg'ulotda nima qilindi? (ixtiyoriy)", '') ?? undefined;
            if (status === 'cancelled' && !confirm("Mashg'ulot bekor qilinsinmi?")) return;
            try {
                await apiFetch(`/api/assistant-sessions/bookings/${btn.dataset.id}`, {
                    method: 'PATCH', body: JSON.stringify({ status, ...(note ? { note } : {}), assistantId: state.assistantId || undefined }),
                });
                load();
            } catch (err) { toast(err.message); }
        }));
    }

    window.renderAssistantSessions = load;
})();
