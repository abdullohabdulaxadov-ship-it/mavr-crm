// Lid bosqichlari v4 — kompyuter (kanvas D-DarsgaYozish, D-VaqtinchalikOquvchi; 2026-12-15).
// Telefon (js/jamoa/screens/enrollV4.js) bilan bir xil mantiq va server: /api/students/enroll, /enroll/confirm, /enroll/activate.
// window.MavrEnroll = { open(lead, onDone), activate(lead, onDone), confirm(lead, onDone), block(lead), mount(el, lead, onDone) }
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, body) => window.apiFetch(p, body ? { method: 'POST', body: JSON.stringify(body) } : {});
    const toast = m => (window.showMiniToast || alert)(m);
    const today = () => { const t = new Date(Date.now() + 5 * 3600e3); return t.toISOString().slice(0, 10); };
    const MON = ['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const dm = d => { if (!d) return ''; const [, m, dd] = String(d).split('-'); return `${Number(dd)}-${MON[Number(m)]}`; };
    const WD = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
    const days = g => g.days === 'toq' ? 'Toq' : g.days === 'juft' ? 'Juft' : (g.weekdays || []).map(d => WD[d]).join('-');
    const CAT = [['2+6', '2+6'], ['kk', 'Kelajak kasblari'], ['naqd', 'Naqd']];
    const twoSixLike = en => en && en.category && en.category !== 'naqd';
    const staff = id => { try { return ((typeof getItem === 'function' && typeof STORAGE_KEYS !== 'undefined' ? getItem(STORAGE_KEYS.hrEmployees, []) : []) || []).find(e => e.id === id)?.name?.split(' ')[0] || ''; } catch { return ''; } };
    const chip = (on, attrs, t) => `<button type="button" ${attrs} style="flex:1;min-height:38px;padding:6px;border-radius:11px;font:700 13px Inter,system-ui,sans-serif;cursor:pointer;border:${on ? '0' : '1px solid #C7D3EA'};background:${on ? '#16233B' : '#fff'};color:${on ? '#fff' : '#16233B'}">${t}</button>`;
    const lbl = t => `<div style="font-size:11px;font-weight:700;letter-spacing:.06em;color:#6B7A95">${t}</div>`;

    const WDN = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'];
    const daysTxt = g => g.days === 'toq' || (g.weekdays || []).join() === '1,3,5' ? 'Toq · Du-Chor-Ju' : g.days === 'juft' || (g.weekdays || []).join() === '2,4,6' ? 'Juft · Se-Pay-Sha' : (g.weekdays || []).map(d => WDN[d]).join('-');
    const avaSrc = a => a && /^\/?images\//.test(a) ? (a.startsWith('/') ? a : '/' + a) : '';
    // Guruh kartasi (Darsga yozish / O'tkazish): vaqt, xona, ustoz, boshlanish yoki o'tilgan darslar, o'quvchilar ro'yxati (menejeri bilan)
    function richCard(g, { on = false, cur = false, open = false } = {}) {
      const up = g.status === 'upcoming';
      const meta = [daysTxt(g), g.timeStart ? `${g.timeStart}–${g.timeEnd}` : '', g.room].filter(Boolean).join(' · ');
      const info = up ? (g.startDate ? `Boshlanish: <b>${dm(g.startDate)}</b>${g.daysToStart != null ? ` · ${g.daysToStart} kun qoldi` : ''}` : 'Boshlanish sanasi belgilanmagan')
        : `<b>${g.lessonsDone}</b> dars o'tildi · ${g.months ? g.months + ' oy' : '1 oydan kam'}${g.startDate ? ` · ${dm(g.startDate)} dan` : ''}`;
      const av = avaSrc(g.teacherAvatar);
      return `<div style="border-radius:15px;${cur ? 'opacity:.55;' : ''}${on ? 'border:2px solid #27519F;background:#E6EEFB' : 'border:1px solid rgba(22,35,59,.1);background:#fff'}">
        <button type="button" ${cur ? 'disabled' : `data-g="${esc(g.id)}"`} style="display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;border:0;background:none;padding:11px 12px 6px;font-family:inherit;color:#16233B">
          <span style="width:20px;height:20px;margin-top:2px;border-radius:50%;box-sizing:border-box;flex-shrink:0;border:${on ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span>
          <span style="flex:1;min-width:0;display:flex;flex-direction:column;gap:3px">
            <span style="display:flex;align-items:center;gap:6px"><b style="font-size:15px">${esc(g.name)}</b>${g.level ? `<span style="font-size:11px;font-weight:700;padding:2px 7px;border-radius:7px;color:#5B21B6;background:#EDE9FE">${esc(g.level)}</span>` : ''}${cur ? '<span style="font-size:10px;font-weight:800;color:#4A5873">HOZIRGI</span>' : ''}<span style="flex:1"></span><span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:8px;white-space:nowrap;${up ? 'color:#B54708;background:#FEF0C7' : 'color:#15803D;background:#DCF5E5'}">${g.count}${g.capacity ? '/' + g.capacity : ''} kishi</span></span>
            <span style="font-size:12px;color:#33415C;font-weight:600">${esc(meta)}</span>
            ${g.teacher ? `<span style="display:flex;align-items:center;gap:6px;font-size:12px;color:#33415C">${av ? `<img src="${esc(av)}" alt="" style="width:20px;height:20px;border-radius:50%;object-fit:cover">` : ''}${esc(g.teacher)}</span>` : ''}
            <span style="font-size:12px;color:#4A5873">${info}${g.tempCount ? ` · <span style="color:#B54708">${g.tempCount} vaqtinchalik</span>` : ''}</span>
          </span></button>
        ${g.members?.length ? `<button type="button" data-mem="${esc(g.id)}" style="border:0;background:none;padding:0 12px 9px 42px;font:700 12px Inter,system-ui,sans-serif;color:#27519F">O'quvchilar (${g.members.length}) ${open ? '▴' : '▾'}</button>
          ${open ? `<div style="padding:0 12px 10px 42px;display:flex;flex-direction:column;gap:3px">${g.members.map(m => `<div style="display:flex;gap:8px;font-size:12px;color:#16233B"><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(m.name)}${m.temporary ? ' <span style="color:#B54708;font-weight:700">· vaqt.</span>' : ''}</span><span style="color:#4A5873;white-space:nowrap">${esc(m.manager || '—')}</span></div>`).join('')}</div>` : ''}` : ''}</div>`;
    }
    
    function modal(width, html, bind) {
        document.getElementById('mvEnrollBg')?.remove();
        const bg = document.createElement('div'); bg.id = 'mvEnrollBg';
        bg.style.cssText = 'position:fixed;inset:0;z-index:2000;background:rgba(22,35,59,.38);display:flex;align-items:center;justify-content:center;padding:20px';
        bg.innerHTML = `<div role="dialog" aria-modal="true" style="width:${width}px;max-width:100%;max-height:calc(100vh - 40px);overflow:auto;border-radius:24px;background:#F6F9FE;box-shadow:0 30px 80px rgba(22,35,59,.35);padding:22px 24px;display:flex;flex-direction:column;gap:10px;font-family:Inter,system-ui,sans-serif;color:#16233B"></div>`;
        document.body.appendChild(bg);
        const box = bg.firstElementChild;
        const close = () => bg.remove();
        bg.addEventListener('click', e => { if (e.target === bg) close(); });
        const paint = () => { const y = box.scrollTop; box.innerHTML = html(); box.scrollTop = y; box.querySelectorAll('[data-x]').forEach(b => b.onclick = close); bind(box, close, paint); };
        paint();
        return close;
    }
    const head = (t, s) => `<div style="display:flex;align-items:flex-start;gap:10px"><div style="flex:1"><b style="font-size:20px">${esc(t)}</b><div style="font-size:12.5px;color:#4A5873">${esc(s)}</div></div><button type="button" data-x aria-label="Yopish" style="width:34px;height:34px;border:0;border-radius:12px;background:rgba(22,35,59,.06);font-size:18px;cursor:pointer">×</button></div>`;
    const foot = ok => `<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:6px"><button type="button" data-x style="height:44px;padding:0 22px;border:0;border-radius:13px;background:#fff;font-weight:700;cursor:pointer">Bekor qilish</button><button type="button" data-ok style="height:44px;padding:0 26px;border:0;border-radius:13px;background:#27519F;color:#fff;font-weight:700;cursor:pointer">${ok}</button></div>`;

    const LVLS = ["Boshlang'ich", 'A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
    const isOdd = g => g.days === 'toq' || (g.weekdays || []).join() === '1,3,5';
    const isEven = g => g.days === 'juft' || (g.weekdays || []).join() === '2,4,6';
    const nameLang = n => /^PMT/i.test(n) ? 'pmt' : /^D\s*\d/i.test(n) ? 'german' : /^K\s*\d/i.test(n) ? 'korean' : /^A\s*-?\d/i.test(n) ? 'english' : '';
    // 2-qadam: guruh tanlash — oyna balandligi doim bir xil, tepa va past qotib turadi, ro'yxat aylanadi
    async function picker(l, { title, sub, curId = '', okLabel, extraFoot = () => '', bindExtra = () => {}, onOk }) {
        let gl; try { gl = await api('/api/students/enroll/groups'); } catch (e) { return toast(e.message); }
        const lang = l.language || 'english';
        const ok = g => { const s = g.salesLang || nameLang(String(g.name || '').trim()); return !s ? lang !== 'pmt' : s === lang; };
        const all = (gl.groups || []).filter(g => g.status !== 'finished' && ok(g));
        const st = { tab: all.some(g => g.status === 'upcoming') ? 'o' : 'm', days: '', lvl: '', gid: '', open: '' };
        const byTab = () => all.filter(g => st.tab === 'o' ? g.status === 'upcoming' : st.tab === 'm' ? g.status === 'active' : true);
        const list = () => byTab().filter(g => (!st.days || (st.days === 'toq' ? isOdd(g) : isEven(g))) && (!st.lvl || (g.level || '') === st.lvl));
        const lvls = () => LVLS.filter(x => byTab().some(g => g.level === x)).concat([...new Set(byTab().map(g => g.level).filter(x => x && !LVLS.includes(x)))]);
        const cnt = k => all.filter(g => k === 'o' ? g.status === 'upcoming' : k === 'm' ? g.status === 'active' : true).length;
        const fchip = (on, attrs, t) => `<button type="button" ${attrs} style="flex:none;height:32px;padding:0 12px;border-radius:16px;cursor:pointer;font:600 12.5px Inter,system-ui,sans-serif;border:${on ? '0' : '1px solid #C7D3EA'};background:${on ? '#27519F' : '#fff'};color:${on ? '#fff' : '#33415C'}">${t}</button>`;
        const html = () => `<div style="flex:none;display:flex;flex-direction:column;gap:10px;padding-bottom:10px">${head(title, sub)}
            <div style="display:flex;padding:4px;border-radius:13px;background:rgba(22,35,59,.06);gap:4px">${[['o', `Ochilayotgan · ${cnt('o')}`], ['m', `Mavjud · ${cnt('m')}`], ['h', 'Hammasi']].map(([k, t]) => `<button type="button" data-tab="${k}" style="flex:1;height:34px;border:0;border-radius:9px;cursor:pointer;font:600 13px Inter,system-ui,sans-serif;background:${st.tab === k ? '#16233B' : 'transparent'};color:${st.tab === k ? '#fff' : '#4A5873'}">${t}</button>`).join('')}</div>
            <div style="display:flex;gap:6px;flex-wrap:wrap">${fchip(!st.days, 'data-dy=""', 'Barcha kunlar')}${fchip(st.days === 'toq', 'data-dy="toq"', 'Toq')}${fchip(st.days === 'juft', 'data-dy="juft"', 'Juft')}${lvls().length ? '<span style="width:1px;background:#C7D3EA;margin:4px 2px"></span>' + fchip(!st.lvl, 'data-lv=""', 'Barcha darajalar') + lvls().map(x => fchip(st.lvl === x, `data-lv="${esc(x)}"`, esc(x))).join('') : ''}</div></div>
            <div data-mid style="flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:1fr 1fr;gap:8px;align-content:start;padding:2px 2px 10px">${list().map(g => richCard(g, { on: st.gid === g.id, cur: g.id === curId, open: st.open === g.id })).join('') || '<div style="grid-column:1/-1;font-size:13px;color:#4A5873;padding:24px 0;text-align:center">Mos guruh yo\'q — filtrni o\'zgartiring</div>'}</div>
            <div style="flex:none;display:flex;align-items:center;gap:10px;padding-top:10px;border-top:1px solid rgba(22,35,59,.08)"><div style="flex:1;display:flex;align-items:center;gap:10px">${extraFoot()}</div>${foot(okLabel).replace('margin-top:6px', 'margin-top:0')}</div>`;
        modal(980, html, (box, close, paint) => {
            box.style.height = 'min(820px, calc(100vh - 40px))'; box.style.overflow = 'hidden'; box.style.gap = '0';
            const keep = fn => () => { const m = box.querySelector('[data-mid]'); const y = m ? m.scrollTop : 0; fn(); paint(); const m2 = box.querySelector('[data-mid]'); if (m2) m2.scrollTop = y; };
            box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.lvl = ''; paint(); });
            box.querySelectorAll('[data-dy]').forEach(b => b.onclick = () => { st.days = b.dataset.dy; paint(); });
            box.querySelectorAll('[data-lv]').forEach(b => b.onclick = () => { st.lvl = b.dataset.lv; paint(); });
            box.querySelectorAll('[data-g]').forEach(b => b.onclick = keep(() => { st.gid = b.dataset.g; }));
            box.querySelectorAll('[data-mem]').forEach(b => b.onclick = keep(() => { st.open = st.open === b.dataset.mem ? '' : b.dataset.mem; }));
            bindExtra(box, close);
            box.querySelector('[data-ok]').onclick = async ev => {
                if (!st.gid) return toast('Guruhni tanlang');
                const b = ev.currentTarget; b.disabled = true; const t = b.textContent; b.textContent = 'Saqlanmoqda…';
                try { await onOk(st, close); } catch (e) { toast(e.message); b.disabled = false; b.textContent = t; }
            };
        });
    }
    // 1-qadam: toifa, 2-qadam: guruh
    function open(l, onDone) {
        const lang = l.language || 'english';
        const st = { cat: /2\+6/.test(l.twoSixCategory || '') ? '2+6' : '', reg: null, regAt: today(), sms: true };
        const opt = (k, t, s2) => `<button type="button" data-cat="${k}" style="display:flex;align-items:center;gap:12px;width:100%;text-align:left;cursor:pointer;min-height:58px;padding:10px 14px;border-radius:14px;font-family:inherit;color:#16233B;${st.cat === k ? 'border:2px solid #27519F;background:#E6EEFB' : 'border:1px solid rgba(22,35,59,.1);background:#fff'}"><span style="width:18px;height:18px;border-radius:50%;box-sizing:border-box;flex-shrink:0;border:${st.cat === k ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span><span style="flex:1"><b style="font-size:15px">${t}</b><div style="font-size:12px;color:#4A5873">${s2}</div></span></button>`;
        modal(520, () => `${head('Darsga yozish · 1/2', `${l.name || ''} · ${({ english: 'Ingliz tili', german: 'Nemis tili', korean: 'Koreys tili', pmt: 'PMT' })[lang] || lang}`)}
            ${lbl("O'QUVCHI TOIFASI")}${opt('2+6', '2+6', 'tasdiqlanmaguncha qarz yozilmaydi')}${opt('kk', 'Kelajak kasblari', 'tasdiqlanmaguncha qarz yozilmaydi')}${opt('naqd', 'Naqd', 'guruh boshlangan kundan hisob yoziladi')}
            ${st.cat && st.cat !== 'naqd' ? `${lbl("RO'YXATDAN O'TDIMI?")}<div style="display:flex;gap:6px">${chip(st.reg === true, 'data-reg="1"', 'Ha')}${chip(st.reg === false, 'data-reg="0"', "Yo'q")}</div>
            ${st.reg ? `<label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:11px;padding:6px 12px;font-size:13.5px"><span style="color:#4A5873">Ro'yxatdan o'tgan sana</span><input type="date" data-regat value="${esc(st.regAt)}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent"></label>` : ''}` : ''}
            <label style="display:flex;gap:8px;align-items:center;font-size:13px;font-weight:600;cursor:pointer"><input type="checkbox" data-sms ${st.sms ? 'checked' : ''}>Student App login-parolini SMS qilish</label>
            ${foot('Keyingi: guruh tanlash →')}`, (box, close, paint) => {
            box.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { st.cat = b.dataset.cat; paint(); });
            box.querySelectorAll('[data-reg]').forEach(b => b.onclick = () => { st.reg = b.dataset.reg === '1'; paint(); });
            const ra = box.querySelector('[data-regat]'); if (ra) ra.onchange = () => { st.regAt = ra.value; };
            const sm = box.querySelector('[data-sms]'); if (sm) sm.onchange = () => { st.sms = sm.checked; };
            box.querySelector('[data-ok]').onclick = () => {
                if (!st.cat) return toast('Toifani tanlang');
                if (st.cat !== 'naqd' && st.reg === null) return toast("Ro'yxatdan o'tganini belgilang");
                close();
                picker(l, { title: 'Darsga yozish · 2/2', sub: `${l.name || ''} · ${({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[st.cat]}`, okLabel: 'Darsga yozish',
                    extraFoot: () => `<button type="button" data-back1 style="border:0;background:none;padding:0;cursor:pointer;font:700 13px Inter,system-ui,sans-serif;color:#27519F">← Toifani o'zgartirish</button>`,
                    bindExtra: (bx, c2) => { const b = bx.querySelector('[data-back1]'); if (b) b.onclick = () => { c2(); open({ ...l, twoSixCategory: st.cat === '2+6' ? '2+6' : l.twoSixCategory }, onDone); }; },
                    onOk: async (ps, c2) => {
                        const r = await api('/api/students/enroll', { leadId: l.id, groupId: ps.gid, category: st.cat, registered: !!st.reg, registeredAt: st.reg ? st.regAt : undefined, sms: st.sms, expectedLeadUpdatedAt: l.updatedAt });
                        c2(); toast(`${r.groupName}: darsga yozildi · guruhda ${r.count} kishi`); onDone?.();
                    } });
            };
        });
    }
    function transfer(l, onDone) {
        const en = l.enroll || {};
        let date = today();
        picker(l, { title: "Boshqa guruhga o'tkazish", sub: `${l.name || ''} · hozir ${en.groupName || ''} · vaqtinchalik`, curId: en.groupId, okLabel: "O'tkazish",
            extraFoot: () => `<label style="display:flex;align-items:center;gap:10px;background:#fff;border:1px solid #C7D3EA;border-radius:11px;padding:6px 12px;font-size:13.5px"><span style="color:#4A5873">Qaysi kundan</span><input type="date" data-d value="${esc(date)}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent"></label>`,
            bindExtra: bx => { const d = bx.querySelector('[data-d]'); if (d) d.onchange = () => { date = d.value; }; },
            onOk: async (ps, c2) => {
                const r = await api('/api/students/enroll/transfer', { leadId: l.id, toGroupId: ps.gid, date });
                c2(); toast(`«${r.groupName}» guruhiga o'tkazildi`); onDone?.();
            } });
    }
    function confirm(l, onDone, thenActivate = false) {
        const en = l.enroll || {};
        modal(440, () => `${head(`${en.category === 'kk' ? 'Kelajak kasblari' : '2+6'} tasdiqlandi`, 'Tasdiqlangan kundan hisob va ustoz oyligi yoziladi')}
            <label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:11px;padding:8px 12px;font-size:13.5px"><span style="color:#4A5873">Tasdiqlangan sana</span><input type="date" data-d value="${today()}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent"></label>
            ${foot(thenActivate ? 'Tasdiqlash va faollashtirish' : 'Saqlash')}`, (box, close) => {
            box.querySelector('[data-ok]').onclick = async ev => {
                const d = box.querySelector('[data-d]').value; if (!d) return toast('Sanani kiriting');
                ev.currentTarget.disabled = true;
                try {
                    await api('/api/students/enroll/confirm', { leadId: l.id, date: d });
                    if (thenActivate) await api('/api/students/enroll/activate', { leadId: l.id, date: d });
                    close(); toast(thenActivate ? 'Faollashtirildi' : `Tasdiqlandi: ${dm(d)} dan hisob`); onDone?.();
                } catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
            };
        });
    }
    function activate(l, onDone) {
        const en = l.enroll || {};
        if (!en.studentId) return toast('Avval «Darsga yozildi» orqali guruhga yozing');
        if (twoSixLike(en) && !en.confirmedAt) return confirm(l, onDone, true);
        modal(440, () => `${head('Faollashtirish', `${l.name || ''} · ${en.groupName || ''}`)}<div style="font-size:14px;line-height:1.5;color:#33415C">O'quvchi faol bo'ladi, lid «Faollashtirish · to'lov» bosqichiga o'tadi. To'lovni o'quvchi kassasida kiriting.</div>${foot('Faollashtirish')}`, (box, close) => {
            box.querySelector('[data-ok]').onclick = async ev => {
                ev.currentTarget.disabled = true;
                try { await api('/api/students/enroll/activate', { leadId: l.id }); close(); toast('Faollashtirildi'); onDone?.(); }
                catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
            };
        });
    }
    function block(l) {
        const en = l?.enroll; if (!en?.studentId) return '';
        const active = !!en.activatedAt || !!l.activeStudentId;
        const tag = active ? ['Faol', '#15803D', '#DCF5E5'] : twoSixLike(en) && !en.confirmedAt ? [`Vaqtinchalik · ${en.category === 'kk' ? 'KK' : '2+6'} tasdiqlanmagan`, '#B54708', '#FEF0C7'] : ['Vaqtinchalik', '#B54708', '#FEF0C7'];
        return `<div style="border-radius:16px;background:#fff;padding:12px 14px;display:flex;flex-direction:column;gap:8px;border:1px solid rgba(22,35,59,.08);margin:8px 0">
            <div style="display:flex;align-items:center;gap:8px"><b style="font-size:15px">${esc(en.groupName || 'Guruh')}</b><span style="font-size:12.5px;color:#4A5873">${esc([({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[en.category] || '', en.startDate ? 'boshlanish ' + dm(en.startDate) : '', en.confirmedAt ? 'tasdiqlandi ' + dm(en.confirmedAt) : ''].filter(Boolean).join(' · '))}</span><span style="flex:1"></span><span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:8px;color:${tag[1]};background:${tag[2]}">${tag[0]}</span></div>
            <div style="display:flex;align-items:center;gap:12px"><div data-enatt style="flex:1;font-size:12px;color:#4A5873"></div>${active ? '' : '<button type="button" data-entr style="border:0;background:none;cursor:pointer;font:700 13px Inter,system-ui,sans-serif;color:#27519F;white-space:nowrap">↪ Guruhni almashtirish</button>'}</div>
            ${active ? '' : `<div style="display:flex;gap:10px">${twoSixLike(en) && !en.confirmedAt ? `<button type="button" data-enconf style="flex:1;height:42px;border:0;border-radius:13px;background:#E6EEFB;color:#1D3E7D;font-weight:700;cursor:pointer">${en.category === 'kk' ? 'KK' : '2+6'} tasdiqlandi</button>` : ''}<button type="button" data-enact style="flex:1;height:42px;border:0;border-radius:13px;background:#15803D;color:#fff;font-weight:700;cursor:pointer">Faollashtirish</button></div>`}</div>`;
    }
    function mount(el, l, onDone) {
        const en = l?.enroll; if (!en?.studentId) return;
        el.querySelector('[data-enconf]')?.addEventListener('click', () => confirm(l, onDone));
        el.querySelector('[data-enact]')?.addEventListener('click', () => activate(l, onDone));
        el.querySelector('[data-entr]')?.addEventListener('click', () => transfer(l, onDone));
        const box = el.querySelector('[data-enatt]'); if (!box || !en.groupId) return;
        api(`/api/groups/${encodeURIComponent(en.groupId)}/attendance?month=${today().slice(0, 7)}`).then(r => {
            const marks = (r.marks || []).filter(m => m.studentId === en.studentId).sort((a, b) => String(a.date).localeCompare(String(b.date)));
            if (!marks.length) { box.textContent = 'Davomat hali yo‘q'; return; }
            const okN = marks.filter(m => ['present', 'late'].includes(m.status)).length;
            box.innerHTML = `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b style="font-size:11px;letter-spacing:.05em;color:#6B7A95;margin-right:4px">DAVOMAT ${okN}/${marks.length}</b>${marks.slice(-12).map(m => { const y = ['present', 'late'].includes(m.status); return `<span title="${esc(m.date)}" style="width:26px;height:26px;border-radius:8px;display:inline-flex;align-items:center;justify-content:center;font-size:12px;font-weight:800;${y ? 'background:#DCF5E5;color:#15803D' : 'background:#FDE8E7;color:#B42318'}">${y ? '✓' : '✕'}</span>`; }).join('')}</div>`;
        }).catch(() => { box.textContent = ''; });
    }
    window.MavrEnroll = { open, activate, confirm, block, mount, transfer };
})();
