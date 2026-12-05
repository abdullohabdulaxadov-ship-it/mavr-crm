// Mavr CRM V2 — desktop Sozlamalar ichki ekranlari (kanvas 1:1):
// D-Z2 Telegram bot · D-Z3 Rollar va ruxsatlar · D-P2 Profil va xavfsizlik · D-P2b Profil · avatar.
// Saqlash mavjud API'lar orqali: /api/bot/settings (PUT, faqat admin — server botAdminAccess),
// /api/auth/me (PATCH), /api/auth/change-password, /api/auth/sessions, /api/auth/avatar.
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const toast = (m, ms = 2500) => window.showMiniToast ? window.showMiniToast(m, ms) : null;
    const fmt = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const me = () => (window.getCurrentUser && window.getCurrentUser()) || {};
    const isAdmin = () => window.MAVR_ROLE_MENU?.can(window.MAVR_ROLE_MENU.roleKeyOf(me()), 'settings');
    const sect = (t, body, extra = '', st = '') => `<section class="g rise" style="border-radius: 24px; padding: 20px 22px; ${st}"><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2>${extra}</div>${body}</section>`;
    const badge = (t, kind) => { const c = { ok: ['rgba(21,128,61,0.10)', '#15803D'], warn: ['rgba(180,83,9,0.12)', '#B45309'], bad: ['rgba(180,35,24,0.10)', '#B42318'], mute: ['rgba(22,35,59,0.06)', '#4A5873'] }[kind] || ['rgba(22,35,59,0.06)', '#4A5873']; return `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${c[0]}; color: ${c[1]}; white-space: nowrap">${esc(t)}</span>`; };
    const back = (l = 'Sozlamalar') => `<a href="#" data-set-back style="font-size: 13px; font-weight: 600">← ${esc(l)}</a>`;
    const bindBack = (el, fn) => el.querySelectorAll('[data-set-back]').forEach(a => a.onclick = e => { e.preventDefault(); fn ? fn() : window.switchTab('settings'); });
    const avatarOf = name => { const e = (window.getHrEmployees?.() || []).find(x => String(x.name || '').trim() === String(name || '').trim()); return e?.avatar || ''; };
    const avImg = (src, s = 28) => src ? `<img src="${esc(src)}" alt="" loading="lazy" style="width: ${s}px; height: ${s}px; border-radius: ${s / 2}px; object-fit: cover; flex-shrink: 0; box-shadow: 0 0 0 2px #FFFFFF">` : `<span style="width: ${s}px; height: ${s}px; border-radius: ${s / 2}px; background: #DCE5F5; flex-shrink: 0"></span>`;
    const denied = el => { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>Bu boʻlim faqat admin uchun.</div>`; };

    // ── D-Z2: Sozlamalar · Telegram bot ───────────────────────────────────────
    // Kanvasdagi 6 qator mavjud bot sozlamalariga bog'langan (bot kodi o'zgarmaydi — faqat settings JSON).
    const BOT_ROWS = [
        ['Ish kuni boshi/oxiri', s => !!(s.notify.workdayStart && s.notify.workdayEnd), (s, v) => { s.notify.workdayStart = v; s.notify.workdayEnd = v; }, s => `${s.workdayStart} / ${s.workdayEnd}`],
        ['Dars eslatmasi', s => !!s.notify.lessonReminder, (s, v) => { s.notify.lessonReminder = v; }, s => `${s.lessonReminderMinutes} daq oldin`],
        ["To'lov xabarlari", s => !!s.notify.paymentCreated, (s, v) => { s.notify.paymentCreated = v; }, () => 'rahbariyatga'],
        ['Kunlik hisobot', s => !!s.notify.dailyReport, (s, v) => { s.notify.dailyReport = v; }, s => s.dailyReportAt],
        ['Kechikish jarimasi', s => !!s.penalties.lateEnabled, (s, v) => { s.penalties.lateEnabled = v; }, s => s.penalties.lateEnabled ? `${fmt(s.penalties.firstAmount)} / ${fmt(s.penalties.nextAmount)} so'm` : "o'chiq — Face ID kutilmoqda"],
        ['Ota-onaga: dars qoldirdi', s => !!s.notify.studentAbsence, (s, v) => { s.notify.studentAbsence = v; }, () => 'darhol'],
    ];
    const ST_L = { linked: ["To'liq", 'ok'], chats: ['Kanal yetishmaydi', 'warn'], none: ['Ulanmagan', 'bad'], blocked: ['Bloklagan', 'bad'], inactive: ['Faolsiz', 'mute'] };
    async function bot(el) {
        shell().setTitle('Sozlamalar · Telegram bot', '@mavriy_bot · avtomatik xabarlar va majburiy ulanish');
        if (!isAdmin()) return denied(el);
        const [st, rep] = await Promise.all([api('/api/bot/settings'), api('/api/bot/connection-report').catch(() => null)]);
        const s = st.settings;
        const chk = (on, attr) => `<input type="checkbox" ${attr}${on ? ' checked' : ''} style="width: 18px; height: 18px; accent-color: #27519F">`;
        const rows = BOT_ROWS.map(([l, get, , sub], i) => `<label style="display: flex; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px; cursor: pointer">${chk(get(s), `data-bot-row="${i}"`)}<span style="flex: 1">${esc(l)}</span><span style="font-size: 12px; color: #4A5873">${esc(sub(s))}</span></label>`).join('');
        const people = (rep?.people || []).slice().sort((a, b) => (a.status === 'linked') - (b.status === 'linked'));
        const pl = people.map(p => { const [t, k] = ST_L[p.status] || ['—', 'mute']; return `<div style="display: flex; gap: 10px; align-items: center; padding: 8px 0; border-top: 1px solid rgba(22,35,59,0.07)">${avImg(avatarOf(p.name))}<span style="flex: 1; font-size: 13.5px">${esc(p.name)}</span>${badge(t, k)}</div>`; }).join('') || '<div style="font-size: 13.5px; color: #4A5873">—</div>';
        el.innerHTML = `<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start">
${sect('Avtomatik xabarlar', rows, `<label style="display: flex; gap: 8px; align-items: center; font-size: 13px; cursor: pointer">${chk(s.enabled, 'data-bot-all')}Yoqilgan</label>`)}
${sect('Majburiy ulanish', `<div style="max-height: 560px; overflow: auto">${pl}</div>`, `<b style="font-size: 13px">${rep ? `${rep.linked}/${rep.total} to'liq` : '—'}</b>`)}</div>
<div style="display: flex; gap: 16px; justify-content: space-between">${back()}<a href="#" id="zBotMore" style="font-size: 13px; font-weight: 600">Webhook, guruhlar, kanallar — batafsil →</a></div>`;
        const save = async (mut, input) => {
            const cur = (await api('/api/bot/settings')).settings; mut(cur);
            input.disabled = true;
            try { await api('/api/bot/settings', { method: 'PUT', body: JSON.stringify({ settings: cur }) }); toast('Saqlandi'); await bot(el); }
            catch (x) { input.checked = !input.checked; input.disabled = false; toast(x.message, 3500); }
        };
        el.querySelector('[data-bot-all]').onchange = e => save(c => { c.enabled = e.target.checked; }, e.target);
        el.querySelectorAll('[data-bot-row]').forEach(inp => inp.onchange = () => save(c => BOT_ROWS[+inp.dataset.botRow][2](c, inp.checked), inp));
        el.querySelector('#zBotMore').onclick = e => { e.preventDefault(); window.V2Screens.old('settings', { settingsSection: 'bot' }); };
        bindBack(el);
    }

    // ── D-Z3: Rollar va ruxsatlar — yagona manba roleMenu.js PERMS (server ham shu bilan tekshiradi) ──
    const COLS = [['admin', 'Admin'], ['boshqaruvchi', 'Boshqaruvchi'], ['rop', 'ROP'], ['sotuv', 'Menejer'], ['ustoz', 'Oʻqituvchi'], ['yordamchi', 'Yordamchi'], ['qabulxona', 'Qabulxona'], ['target', 'Target'], ['hr', 'HR'], ['tozalovchi', 'Tozalovchi']];
    const VAL_L = { jamoa: 'jamoa', ozi: 'oʻzi', guruhi: 'guruhi', mashgulot: 'mashgʻulot', sorov: 'soʻrov yaratadi', hammasi: 'hammasi', 'ozi+jamoa': 'oʻzi + jamoa', kiritadi: '✓ kiritadi' };
    // Kanvas qatorlari; PERMS'da yo'q 2 tasi (Face ID belgisi, kitob pulini qabul) — kanvas matni, qoidasi boshqa modullarda.
    const ROWS = [
        ['leads.view', 'Lidlar — koʻrish'], ['leads.stage', 'Lid holatini oʻzgartirish'], ['leads.phone', 'Telefonni ochish'],
        ['payments.accept', 'Toʻlov qabul qilish'], ['payments.storno', 'Toʻlovni storno'], ['twosix.test', '2+6 test yechdi'],
        ['attendance', 'Davomat'], ['groups', 'Guruhlar, oʻquvchilar, jadval'], ['books.money', 'Kitob puli / kitob berish'],
        ['salary.view', 'Maosh koʻrish'], ['staff.penalties', 'Xodimlar / jarima'], ['settings', 'Sozlamalar'], ['kommunal', 'Kommunal hisoblagichlari'],
        [{ admin: 'qoʻlda, sabab bilan', rop: 'avto', sotuv: 'avto' }, 'Face ID oʻtdi belgisi (2+6)'],
        ['certs.pick', 'Sertifikat tanlash'], ['bookings.approve', 'Bron tasdiqlash'],
        [{ admin: true, boshqaruvchi: true, sotuv: 'topshiradi', qabulxona: 'tasdiqlaydi' }, 'Kitob pulini qabul qilish'],
    ];
    async function permissions(el) {
        shell().setTitle('Sozlamalar · rollar va ruxsatlar', 'Har rol nimani koʻradi va oʻzgartiradi · server ham tekshiradi');
        if (!isAdmin()) return denied(el);
        const RM = window.MAVR_ROLE_MENU; const P = RM.PERMS;
        const cell = v => v === true ? '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#15803D" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>'
            : v ? `<b style="color: #27519F">${esc(VAL_L[v] || v)}</b>` : '<span style="color: #9AA6BC">—</span>';
        const val = (row, r) => { const src = typeof row === 'string' ? P[row] || {} : row; return r === 'boshqaruvchi' && RM.BOSHQARUVCHI_AS === 'admin' && typeof row === 'string' ? src.admin : src[r]; };
        const th = 'padding: 12px 14px; text-align: left; position: sticky; top: 0; background: rgba(244,247,253,0.96); z-index: 1';
        el.innerHTML = `<section class="g rise" style="border-radius: 24px; padding: 6px 14px 14px; overflow: auto; max-height: calc(100vh - 170px)"><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em"><th scope="col" style="${th}">Amal</th>${COLS.map(([, l]) => `<th scope="col" style="${th}">${l}</th>`).join('')}</tr></thead><tbody>${ROWS.map(([k, l]) => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px"><td style="padding: 8px 14px; max-width: 130px">${esc(l)}</td>${COLS.map(([r]) => `<td style="padding: 8px 14px">${cell(val(k, r))}</td>`).join('')}</tr>`).join('')}</tbody></table>
<p style="margin: 12px 0 0; font-size: 12.5px; color: #4A5873">«avto» — belgi faqat Face ID terminalidan keladi, qoʻlda tuzatish faqat admin va tarix bilan (subsidiya shunga bogʻliq) · ruxsat yoʻq boʻlim menyuda koʻrinmaydi${RM.BOSHQARUVCHI_AS === 'admin' ? ' · Boshqaruvchi — admin huquqlari bilan (rahbar qarori)' : ''} · rolning majburiy Telegram kanallari: Sozlamalar → Majburiy kanal va guruhlar.</p></section>
<div>${back()}</div>`;
        bindBack(el);
    }

    // ── D-P2: Profil va xavfsizlik ────────────────────────────────────────────
    const inp = 'height: 44px; border-radius: 14px; border: 1px solid rgba(22,35,59,0.12); background: #FFFFFF; padding: 0 12px; font: inherit; font-size: 14px; width: 100%; box-sizing: border-box';
    const fld = (l, h) => `<label style="display: grid; gap: 6px; font-size: 12.5px; font-weight: 600; color: #16233B">${l}${h}</label>`;
    const ago = t => { const m = Math.round((Date.now() - new Date(t).getTime()) / 60000); return !t ? '—' : m < 2 ? 'hozir' : m < 60 ? `${m} daq oldin` : m < 1440 ? `${Math.round(m / 60)} soat oldin` : `${Math.round(m / 1440)} kun oldin`; };
    const ua = s => { const u = String(s || ''); const b = /MavrJamoa|jamoa/i.test(u) ? 'Mavr Jamoa' : /Edg\//.test(u) ? 'Edge' : /Chrome\//.test(u) ? 'Chrome' : /Firefox\//.test(u) ? 'Firefox' : /Safari\//.test(u) ? 'Safari' : 'Brauzer'; const o = /Android/.test(u) ? 'Android' : /iPhone|iPad/.test(u) ? 'iPhone' : /Windows/.test(u) ? 'Windows' : /Mac OS/.test(u) ? 'macOS' : /Linux/.test(u) ? 'Linux' : ''; return o ? `${b} · ${o}` : b; };
    async function profile(el) {
        shell().setTitle('Profil va xavfsizlik', "Shaxsiy ma'lumot, parol, sessiyalar");
        const u = me();
        const parts = String(u.name || '').trim().split(/\s+/); const first = parts[0] || ''; const last = parts.slice(1).join(' ');
        const emp = (window.getHrEmployees?.() || []).find(e => String(e.login || '').trim().toLowerCase() === String(u.email || '').trim().toLowerCase());
        el.innerHTML = `<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px; align-items: start">
${sect("Shaxsiy ma'lumotlar", `<form id="pfForm" style="display: grid; gap: 12px"><div style="display: flex; gap: 14px; align-items: center">${avImg(u.avatar, 72)}<button type="button" id="pfAv" class="g" style="height: 40px; padding: 0 16px; border-radius: 13px; font-size: 14px; color: #16233B; cursor: pointer">Avatarni almashtirish</button></div>
<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">${fld('Ism', `<input id="pfFirst" required maxlength="60" value="${esc(first)}" style="${inp}">`)}${fld('Familiya', `<input id="pfLast" maxlength="60" value="${esc(last)}" style="${inp}">`)}${fld('Telefon', `<input id="pfPhone" type="tel" maxlength="20" placeholder="+998" value="${esc(u.phone || '')}" style="${inp}">`)}${fld("Tug'ilgan sana", `<input type="date" value="${esc(emp?.birthDate || '')}" disabled title="HR kartasidan" style="${inp}; color: #4A5873">`)}</div>
<button type="submit" style="height: 44px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; cursor: pointer">Saqlash</button></form>`)}
${sect('Xavfsizlik', `<form id="pwForm" style="display: grid; gap: 10px">${fld('Joriy parol', `<input id="pwCur" type="password" required autocomplete="current-password" style="${inp}">`)}${fld('Yangi parol', `<input id="pwNew" type="password" required minlength="6" autocomplete="new-password" style="${inp}">`)}
<button type="submit" style="height: 44px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; cursor: pointer">Parolni almashtirish</button></form>
<h3 class="h" style="margin: 16px 0 6px; font-size: 15px">Sessiyalar</h3><div id="pfSess" style="font-size: 13.5px; color: #4A5873">Yuklanmoqda…</div><div style="display: flex; gap: 10px; margin-top: 14px; flex-wrap: wrap; align-items: center"><button type="button" id="pfLogout" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 1px solid rgba(180,35,24,0.25); background: rgba(180,35,24,0.08); color: #B42318; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; cursor: pointer"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#B42318" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>Tizimdan chiqish</button><span style="font-size: 12.5px; color: #4A5873">Shu qurilmadagi sessiya yopiladi · tasdiq soʻraladi</span></div>`)}</div>
<div style="display: flex; justify-content: space-between">${back('Mening kabinetim')}<a href="#" id="pfMore" style="font-size: 13px; font-weight: 600">Bildirishnomalar, qoʻllab-quvvatlash, bio →</a></div>`;
        bindBack(el, () => window.switchTab('profile'));
        el.querySelector('#pfMore').onclick = e => { e.preventDefault(); window.__v2profOld = true; try { window.switchTab('profile'); } finally { window.__v2profOld = false; } };
        el.querySelector('#pfAv').onclick = () => window.switchTab('v2page', { v2page: 'avatar' });
        el.querySelector('#pfForm').onsubmit = async e => {
            e.preventDefault();
            const name = `${el.querySelector('#pfFirst').value.trim()} ${el.querySelector('#pfLast').value.trim()}`.trim();
            try { const user = await window.apiUpdateProfile({ name, phone: el.querySelector('#pfPhone').value.trim() }); if (user) window.setCurrentUser?.(user); toast('Saqlandi'); profile(el); }
            catch (x) { toast(x.message, 3500); }
        };
        el.querySelector('#pwForm').onsubmit = async e => {
            e.preventDefault();
            const cur = el.querySelector('#pwCur'), nw = el.querySelector('#pwNew');
            try { await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ currentPassword: cur.value, newPassword: nw.value }) }); cur.value = ''; nw.value = ''; toast('Parol almashtirildi'); }
            catch (x) { toast(x.message, 3500); }
        };
        el.querySelector('#pfLogout')?.addEventListener('click', async () => {
            if (!window.confirm('Tizimdan chiqasizmi?')) return;
            try { await apiLogout(); } catch { /* sessiya baribir tozalanadi */ }
            try { localStorage.removeItem('mv_student_token'); localStorage.removeItem('mv_student_info'); } catch { /* */ }
            window.location.href = 'login.html';
        });
        const loadSess = async () => {
            const box = el.querySelector('#pfSess'); if (!box) return;
            try {
                const { sessions } = await api('/api/auth/sessions');
                const all = sessions.slice().sort((a, b) => b.isCurrent - a.isCurrent || new Date(b.lastSeen || b.createdAt) - new Date(a.lastSeen || a.createdAt)); const more = all.length - 5;
                box.innerHTML = all.slice(0, 5).map(s => `<div style="display: flex; justify-content: space-between; gap: 10px; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07); color: #16233B"><span>${esc(ua(s.userAgent))}${s.isCurrent ? ' · hozir' : ''}</span>${s.isCurrent ? '<b>Shu qurilma</b>' : `<b>${esc(ago(s.lastSeen || s.createdAt))} · <a href="#" data-sx="${esc(s.id)}">chiqarish</a></b>`}</div>`).join('') + (more > 0 ? `<div style="display: flex; justify-content: space-between; padding: 9px 0; border-top: 1px solid rgba(22,35,59,0.07)"><span>Yana ${more} ta sessiya</span><a href="#" id="pfSxAll" style="font-weight: 700">Boshqalarini chiqarish</a></div>` : '') || '—';
                box.querySelector('#pfSxAll')?.addEventListener('click', async ev => { ev.preventDefault(); try { await api('/api/auth/sessions/others', { method: 'DELETE' }); toast('Boshqa sessiyalar yopildi'); loadSess(); } catch (x) { toast(x.message, 3500); } });
                box.querySelectorAll('[data-sx]').forEach(a => a.onclick = async ev => { ev.preventDefault(); try { await api(`/api/auth/sessions/${encodeURIComponent(a.dataset.sx)}`, { method: 'DELETE' }); toast('Sessiya yopildi'); loadSess(); } catch (x) { toast(x.message, 3500); } });
            } catch (x) { box.textContent = x.message; }
        };
        loadSess();
    }

    // ── D-P2b: Profil · avatar — jamoa avatarlari (Yigitlar/Qizlar) yoki o'z rasmi; yo'l saqlanadi ──
    const AV = { list: null, sex: null, pick: null };
    async function avatar(el) {
        shell().setTitle('Profil · avatar', 'Profil rasmi: jamoa avatarlari (Yigitlar / Qizlar) yoki oʻz rasmingiz');
        if (!AV.list) AV.list = await fetch('/api/auth/team-avatars').then(r => r.json()).catch(() => ({ m: [], f: [] }));
        const u = me(); const cur = String(u.avatar || '');
        if (!AV.sex) { const m = cur.match(/\/team\/(?:v2\/)?([mf])/); const emp = (window.getHrEmployees?.() || []).find(e => String(e.login || '').trim().toLowerCase() === String(u.email || '').trim().toLowerCase()); AV.sex = m ? m[1] : /^(f|female|ayol|qiz)/i.test(emp?.gender || '') ? 'f' : 'm'; }
        const sel = AV.pick || cur;
        const tab = (v, l) => `<a href="#" role="tab" data-sex="${v}" aria-selected="${AV.sex === v}" style="height: 36px; padding: 0 22px; border-radius: 12px; display: flex; align-items: center; font-size: 13.5px; ${AV.sex === v ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 600; color: #33415C'}">${l} · ${(AV.list[v] || []).length}</a>`;
        const grid = (AV.list[AV.sex] || []).map(n => { const url = `/images/team/v2/${n}.webp`; const on = sel === url; return `<button type="button" data-av="${esc(url)}" aria-label="Avatar ${esc(n)}" aria-pressed="${on}" style="position: relative; width: 76px; height: 76px; padding: 0; border-radius: 38px; border: 0; background: none; cursor: pointer; ${on ? 'box-shadow: 0 0 0 3px #27519F' : ''}; transition: transform .15s"><img src="${esc(url)}" alt="" loading="lazy" style="width: 76px; height: 76px; border-radius: 38px; object-fit: cover">${on ? '<span style="position: absolute; right: -2px; bottom: -2px; width: 24px; height: 24px; border-radius: 12px; background: #27519F; border: 2px solid #FFFFFF; display: flex; align-items: center; justify-content: center"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg></span>' : ''}</button>`; }).join('');
        el.innerHTML = `<div style="display: grid; grid-template-columns: 420px 1fr; gap: 18px; align-items: start">
<section class="g rise" style="border-radius: 24px; padding: 22px 24px; display: grid; gap: 12px; justify-items: center; text-align: center"><div style="width: 136px; height: 136px; border-radius: 68px; box-shadow: 0 0 0 4px #FFFFFF, 0 10px 24px rgba(22,35,59,.14); overflow: hidden; background: #E8EEF8">${sel ? `<img src="${esc(sel)}" alt="" style="width: 100%; height: 100%; object-fit: cover">` : ''}</div><b class="h" style="font-size: 20px">Tanlangan avatar</b><span style="font-size: 13px; color: #33415C">CRM, Jamoa App va chatlarda shu rasm koʻrinadi</span>
<button type="button" id="avSave" ${AV.pick && AV.pick !== cur ? '' : 'disabled'} style="width: 100%; height: 48px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 15px; cursor: pointer; ${AV.pick && AV.pick !== cur ? '' : 'opacity: .55'}">✓ Saqlash</button>
<button type="button" id="avUp" style="width: 100%; height: 48px; border-radius: 14px; border: 1px dashed #9DB2D9; background: #FFFFFF; color: #16233B; font-weight: 700; cursor: pointer">⇪ Rasm yuklash</button><input type="file" id="avFile" accept="image/png,image/jpeg,image/webp" hidden>
<span style="font-size: 12px; color: #4A5873">Oʻz rasmingiz: kvadrat qilib kesiladi, 512 px gacha kichraytiriladi</span></section>
<section class="g rise" style="border-radius: 24px; padding: 20px 22px"><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px"><h2 class="h" style="margin: 0; font-size: 18px">Jamoa avatarlari</h2><div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px">${tab('m', 'Yigitlar')}${tab('f', 'Qizlar')}</div></div>
<div style="display: flex; flex-wrap: wrap; gap: 10px">${grid || '<span style="color: #4A5873">—</span>'}</div><p style="margin: 14px 0 0; font-size: 12.5px; color: #4A5873">Roʻyxat serverdan keladi (papkadagi fayllar soniga qarab) · tanlanganda rasm nusxasi emas, avatar yoʻli saqlanadi.</p></section></div>
<div>${back('Profil')}</div>`;
        bindBack(el, () => { AV.pick = null; window.switchTab('v2page', { v2page: 'profile' }); });
        el.querySelectorAll('[data-sex]').forEach(a => a.onclick = e => { e.preventDefault(); AV.sex = a.dataset.sex; avatar(el); });
        el.querySelectorAll('[data-av]').forEach(b => b.onclick = () => { AV.pick = b.dataset.av; avatar(el); });
        const done = user => { if (typeof window.applyMyAvatar === 'function') { try { window.applyMyAvatar(user); } catch { window.setCurrentUser?.(user); } } else window.setCurrentUser?.(user); AV.pick = null; toast('Avatar saqlandi'); avatar(el); };
        el.querySelector('#avSave').onclick = async () => { try { const r = await window.apiUploadAvatar(AV.pick); if (!r?.user) throw new Error('Avatar saqlanmadi'); done(r.user); } catch (x) { toast(x.message, 3500); } };
        el.querySelector('#avUp').onclick = () => el.querySelector('#avFile').click();
        el.querySelector('#avFile').onchange = async e => {
            const f = e.target.files?.[0]; if (!f) return;
            try { const d = await window.compressAvatarImage(f, 512); const r = await window.apiUploadAvatar(d); if (!r?.user) throw new Error('Rasm saqlanmadi'); done(r.user); } catch (x) { toast(x.message || 'Rasm saqlanmadi', 3500); }
        };
    }

    window.V2Set = { bot, permissions, profile, avatar };
})();
