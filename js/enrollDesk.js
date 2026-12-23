// Lid bosqichlari v4 — kompyuter (kanvas D-DarsgaYozish, D-VaqtinchalikOquvchi; 2026-12-15).
// Telefon (js/jamoa/screens/enrollV4.js) bilan bir xil mantiq va server: /api/students/enroll, /enroll/confirm, /enroll/activate.
// window.MavrEnroll = { open(lead, onDone), activate(lead, onDone), confirm(lead, onDone), block(lead), mount(el, lead, onDone) }
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, body) => window.apiFetch(p, body ? { method: 'POST', body: JSON.stringify(body) } : {});
    const toast = m => (window.showMiniToast || alert)(m);
    const today = () => { const t = new Date(Date.now() + 5 * 3600e3); return t.toISOString().slice(0, 10); };
    const tdy = () => { const t = new Date(Date.now() + 5 * 3600e3 + 864e5); return t.toISOString().slice(0, 10); };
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
    const ACOL = ['#3568C4', '#0E7490', '#7C3AED', '#B45309', '#15803D', '#BE185D'];
    const firstLast = n => { const p = String(n || '').trim().split(/\s+/); return p.length >= 2 && !/qizi|o'g'li|o‘g‘li/i.test(p[1]) ? `${p[1]} ${p[0]}` : p.slice(0, 2).reverse().join(' '); };
    const stuAva = (m, i, sz = 26, ring = true) => { const src = m.avatar && /^(\/|https:)/.test(m.avatar) ? m.avatar : '';
      return src ? `<img src="${esc(src)}" alt="" style="width:${sz}px;height:${sz}px;border-radius:50%;object-fit:cover;flex-shrink:0;${ring ? 'border:2px solid #fff;' : ''}">`
        : `<span aria-hidden="true" style="width:${sz}px;height:${sz}px;border-radius:50%;background:${ACOL[i % 6]};color:#fff;font-size:${Math.round(sz * .4)}px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;${ring ? 'border:2px solid #fff;' : ''}">${esc(String(firstLast(m.name) || '?')[0])}</span>`; };
    // Guruh kartasi (kanvas S4e): nom + daraja + son, kunlar/vaqt/xona yorliqlari, ustoz, o'quvchilar rasmlari → «O'quvchilar ›» oynasi
    function richCard(g, { on = false, cur = false } = {}) {
      const up = g.status === 'upcoming';
      const full = g.capacity && g.count >= g.capacity;
      const tag = t => `<span style="font-size:11.5px;font-weight:600;color:#33415C;background:#F1F4FA;border-radius:8px;padding:4px 8px;white-space:nowrap">${esc(t)}</span>`;
      const stat = up ? (g.startDate ? `${dm(g.startDate)} · ${g.daysToStart == null ? "ochilish kutilmoqda" : g.daysToStart + " kun qoldi"}` : 'sana belgilanmagan') : `${g.lessonsDone} dars · ${g.months ? g.months + ' oy' : '<1 oy'}`;
      const av = avaSrc(g.teacherAvatar);
      const ms = g.members || [];
      return `<div style="border-radius:18px;padding:12px 14px;display:flex;flex-direction:column;gap:8px;${cur ? 'opacity:.5;' : ''}${on ? 'border:2px solid #27519F;background:#EEF3FC' : 'border:1px solid rgba(22,35,59,.08);background:#fff'};box-shadow:0 4px 14px rgba(22,35,59,.05)">
        ${g.locked ? `<div style="padding:7px 10px;border-radius:11px;background:#FEE2E2;color:#B91C1C;font-size:12px;font-weight:700">🔒 Bu guruhga hozir o'quvchi qabul qilinmayapti — yetarli o'quvchi bor</div>` : ''}
        <button type="button" ${cur || g.locked ? 'disabled' : `data-g="${esc(g.id)}"`} style="${g.locked ? 'opacity:.55;cursor:not-allowed;' : ''}display:flex;flex-direction:column;gap:8px;border:0;background:none;padding:0;text-align:left;font-family:inherit;color:#16233B;width:100%">
          <span style="display:flex;align-items:center;gap:8px;width:100%"><span style="width:20px;height:20px;border-radius:50%;box-sizing:border-box;flex-shrink:0;border:${on ? '6px solid #27519F' : '2px solid #C7D3EA'}"></span><b style="font-size:16px">${esc(g.name)}</b>${g.level ? `<span style="font-size:10.5px;font-weight:700;padding:3px 8px;border-radius:8px;color:#5B21B6;background:#EDE9FE">${esc(g.level)}</span>` : ''}${cur ? '<span style="font-size:10px;font-weight:800;color:#4A5873">HOZIRGI</span>' : ''}<span style="flex:1"></span><span style="font-size:11.5px;font-weight:700;padding:3px 9px;border-radius:9px;${full ? 'color:#B42318;background:#FDE8E7' : up ? 'color:#B54708;background:#FEF0C7' : 'color:#15803D;background:#DCF5E5'}">${g.count}${g.capacity ? '/' + g.capacity : ''}</span></span>
          <span style="display:flex;gap:6px;flex-wrap:wrap;padding-left:28px">${tag(daysTxt(g))}${g.timeStart ? tag(`${g.timeStart}–${g.timeEnd}`) : ''}${g.room ? tag(g.room) : ''}</span>
          <span style="display:flex;align-items:center;gap:8px;padding-left:28px;width:100%;box-sizing:border-box">${av ? `<img src="${esc(av)}" alt="" style="width:24px;height:24px;border-radius:50%;object-fit:cover">` : ''}<span style="font-size:12.5px;font-weight:600">${esc(g.teacher || 'Ustoz belgilanmagan')}</span><span style="flex:1"></span><span style="font-size:11.5px;color:#4A5873">${stat}</span></span></button>
        ${ms.length ? `<button type="button" data-mem="${esc(g.id)}" style="display:flex;align-items:center;gap:8px;margin-left:28px;padding:8px 10px;border:0;border-radius:12px;background:#F6F9FE;font-family:inherit;cursor:pointer"><span style="display:flex">${ms.slice(0, 4).map((m, i) => `<span style="margin-left:${i ? -8 : 0}px;display:inline-flex">${stuAva(m, i)}</span>`).join('')}</span>${ms.length > 4 ? `<span style="font-size:12px;color:#4A5873">+${ms.length - 4}</span>` : ''}<span style="flex:1"></span><span style="font-size:12.5px;font-weight:700;color:#27519F">O'quvchilar ›</span></button>`
          : `<div style="margin-left:28px;font-size:12px;color:#4A5873">Hali o'quvchi yo'q</div>`}</div>`;
    }
    // O'quvchilar oynasi (kanvas S4f) — guruh tanlash oynasi ustida ochiladi
    function membersOverlay(g, onPick) {
      const ms = g.members || [];
      const byMgr = {}; ms.forEach(m => { const k = (m.manager || 'Noma\'lum').split(' ')[0]; byMgr[k] = (byMgr[k] || 0) + 1; });
      const ov = document.createElement('div');
      ov.innerHTML = `<div data-bg style="position:fixed;inset:0;background:rgba(22,35,59,.35);z-index:2147482000"></div>
        <div role="dialog" aria-label="O'quvchilar" style="position:fixed;left:0;right:0;bottom:0;max-width:560px;margin:0 auto;height:82vh;z-index:2147482001;background:#F6F9FE;border-radius:28px 28px 0 0;display:flex;flex-direction:column;box-shadow:0 -20px 50px rgba(22,35,59,.25);font-family:Inter,system-ui,sans-serif;color:#16233B">
          <div style="flex:none;padding:10px 16px;display:flex;flex-direction:column;gap:8px"><div style="width:40px;height:5px;border-radius:3px;background:#C7D3EA;align-self:center"></div>
            <div style="display:flex;align-items:center;gap:10px"><button type="button" data-x aria-label="Orqaga" style="width:36px;height:36px;border-radius:18px;border:0;background:rgba(22,35,59,.06);font-size:18px">‹</button><div style="flex:1;min-width:0"><b style="font-size:19px">${esc(g.name)} · ${ms.length} o'quvchi</b><div style="font-size:12.5px;color:#4A5873">${esc([daysTxt(g), g.timeStart ? g.timeStart + '–' + g.timeEnd : '', (g.teacher || '').split(' ')[0]].filter(Boolean).join(' · '))}</div></div></div>
            <div style="display:flex;gap:6px;overflow-x:auto;scrollbar-width:none">${Object.entries(byMgr).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<span style="flex:none;font-size:11.5px;font-weight:700;padding:5px 10px;border-radius:10px;background:#fff;border:1px solid #DCE3F0">${esc(k)} · ${n}</span>`).join('')}</div></div>
          <div style="flex:1;min-height:0;overflow-y:auto;padding:0 16px">${ms.map((m, i) => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid rgba(22,35,59,.06)">${stuAva(m, i, 40, false)}<div style="flex:1;min-width:0"><div style="font-size:14px;font-weight:600;display:flex;gap:6px;align-items:center;min-width:0"><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(firstLast(m.name))}</span>${m.temporary ? '<span style="flex:none;font-size:10px;font-weight:800;color:#B54708;background:#FEF0C7;padding:2px 6px;border-radius:6px">VAQTINCHALIK</span>' : ''}</div><div style="display:flex;align-items:center;gap:6px;margin-top:3px">${avaSrc(m.managerAvatar) ? `<img src="${esc(avaSrc(m.managerAvatar))}" alt="" style="width:18px;height:18px;border-radius:50%;object-fit:cover">` : ''}<span style="font-size:12px;color:#4A5873">${esc(m.manager || 'Menejer biriktirilmagan')}</span></div></div></div>`).join('')}</div>
          ${onPick ? `<div style="flex:none;padding:12px 16px calc(env(safe-area-inset-bottom) + 18px)"><button type="button" data-pick style="width:100%;height:48px;border:0;border-radius:15px;background:#27519F;color:#fff;font:700 15px Inter,system-ui,sans-serif">Shu guruhni tanlash</button></div>` : ''}</div>`;
      document.body.appendChild(ov);
      const close = () => ov.remove();
      ov.querySelector('[data-bg]').onclick = close; ov.querySelector('[data-x]').onclick = close;
      ov.querySelector('[data-pick]')?.addEventListener('click', () => { close(); onPick(); });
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
        const ddSel = (k, label, val, opts) => `<label style="position:relative;flex:1;min-width:0;height:40px;padding:0 12px;border-radius:13px;border:1px solid #DCE3F0;background:#fff;display:flex;align-items:center;gap:6px;cursor:pointer;font:600 12.5px Inter,system-ui,sans-serif;color:#4A5873">${label}:<b style="color:#16233B;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(opts.find(o => o[0] === val)?.[1] || 'Hammasi')}</b><span style="flex:1"></span><span aria-hidden="true" style="font-size:10px">▼</span><select data-${k} aria-label="${label}" style="position:absolute;inset:0;opacity:0;width:100%;height:100%;cursor:pointer">${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === val ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
        const fchip = (on, attrs, t) => `<button type="button" ${attrs} style="flex:none;height:32px;padding:0 12px;border-radius:16px;cursor:pointer;font:600 12.5px Inter,system-ui,sans-serif;border:${on ? '0' : '1px solid #C7D3EA'};background:${on ? '#27519F' : '#fff'};color:${on ? '#fff' : '#33415C'}">${t}</button>`;
        const html = () => `<div style="flex:none;display:flex;flex-direction:column;gap:10px;padding-bottom:10px">${head(title, sub)}
            <div style="display:flex;padding:4px;border-radius:13px;background:rgba(22,35,59,.06);gap:4px">${[['o', `Ochilayotgan · ${cnt('o')}`], ['m', `Mavjud · ${cnt('m')}`], ['h', 'Hammasi']].map(([k, t]) => `<button type="button" data-tab="${k}" style="flex:1;height:34px;border:0;border-radius:9px;cursor:pointer;font:600 13px Inter,system-ui,sans-serif;background:${st.tab === k ? '#16233B' : 'transparent'};color:${st.tab === k ? '#fff' : '#4A5873'}">${t}</button>`).join('')}</div>
            <div style="display:flex;gap:8px;width:100%">${ddSel('dy', 'Kunlar', st.days, [['', 'Hammasi'], ['toq', 'Toq · Du-Chor-Ju'], ['juft', 'Juft · Se-Pay-Sha']])}${ddSel('lv', 'Daraja', st.lvl, [['', 'Hammasi'], ...lvls().map(x => [x, x])])}</div></div>
            <div data-mid style="flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:1fr 1fr;gap:8px;align-content:start;padding:2px 2px 10px">${list().map(g => richCard(g, { on: st.gid === g.id, cur: g.id === curId })).join('') || '<div style="grid-column:1/-1;font-size:13px;color:#4A5873;padding:24px 0;text-align:center">Mos guruh yo\'q — filtrni o\'zgartiring</div>'}</div>
            <div style="flex:none;display:flex;align-items:center;gap:10px;padding-top:10px;border-top:1px solid rgba(22,35,59,.08)"><div style="flex:1;display:flex;align-items:center;gap:10px">${extraFoot(st, all)}<span style="flex:1"></span>${st.gid ? `<span style="font-size:13px;color:#4A5873">Tanlandi: <b style="color:#16233B">${esc(all.find(g => g.id === st.gid)?.name || '')}</b></span>` : ''}</div>${foot(okLabel).replace('margin-top:6px', 'margin-top:0')}</div>`;
        modal(980, html, (box, close, paint) => {
            box.style.height = 'min(820px, calc(100vh - 40px))'; box.style.overflow = 'hidden'; box.style.gap = '0';
            const keep = fn => () => { const m = box.querySelector('[data-mid]'); const y = m ? m.scrollTop : 0; fn(); paint(); const m2 = box.querySelector('[data-mid]'); if (m2) m2.scrollTop = y; };
            box.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => { st.tab = b.dataset.tab; st.lvl = ''; paint(); });
            const dy = box.querySelector('[data-dy]'); if (dy) dy.onchange = () => { st.days = dy.value; paint(); };
            const lv = box.querySelector('[data-lv]'); if (lv) lv.onchange = () => { st.lvl = lv.value; paint(); };
            box.querySelectorAll('[data-g]').forEach(b => b.onclick = keep(() => { st.gid = b.dataset.g; }));
            box.querySelectorAll('[data-mem]').forEach(b => b.onclick = () => { const g = all.find(x => x.id === b.dataset.mem); if (g) membersOverlay(g, g.id === curId || g.locked ? null : keep(() => { st.gid = g.id; })); });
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
                let sd = tdy();
                picker(l, { title: 'Guruh tanlash', sub: `${l.name || ''} · ${({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[st.cat]} · 2-qadam / 2`, okLabel: 'Darsga yozish',
                    extraFoot: (pst, pall) => { const g = (pall || []).find(x => x.id === pst?.gid); return `<button type="button" data-back1 style="border:0;background:none;padding:0;cursor:pointer;font:700 13px Inter,system-ui,sans-serif;color:#27519F">← Toifa</button>${g && g.status === 'active' ? `<label style="display:flex;align-items:center;gap:8px;margin-left:10px;background:#FFF7E6;border:1.5px solid #F5B94A;border-radius:11px;padding:5px 10px;font-size:13px;font-weight:600;color:#8A5A00">Qaysi sanadan keladi?<input type="date" data-sd value="${sd}" min="${tdy()}" style="border:0;background:transparent;font:700 13px Inter,system-ui,sans-serif;color:#16233B"></label>` : ''}`; },
                    bindExtra: (bx, c2) => { const di = bx.querySelector('[data-sd]'); if (di) di.onchange = () => { sd = di.value; }; const b = bx.querySelector('[data-back1]'); if (b) b.onclick = () => { c2(); open({ ...l, twoSixCategory: st.cat === '2+6' ? '2+6' : l.twoSixCategory }, onDone); }; },
                    onOk: async (ps, c2) => {
                        const r = await api('/api/students/enroll', { leadId: l.id, groupId: ps.gid, startDate: sd, category: st.cat, registered: !!st.reg, registeredAt: st.reg ? st.regAt : undefined, sms: st.sms, expectedLeadUpdatedAt: l.updatedAt });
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
    // ── 2026-12-21 (Abdulloh): 2+6 bosqichlar zinasi — Ro'yxatdan o'tishi kerak → Ro'yxatdan o'tdi → Tasdiqlandi → To'lov qildi.
    // Telefon (enrollV4.js) bilan bir xil. Sana bir marta kiritiladi; «To'lov qildi» — kassada to'lovda o'zi (faollashadi).
    const STAGES = {
        kk: ["Ro'yxatdan o'tishi kerak", "Ro'yx. kerak", '#B91C1C', '#FEE2E2'], reg: ["Ro'yxatdan o'tdi", "Ro'yx. o'tdi", '#8A5A00', '#FEF3C7'],
        tas: ['Tasdiqlandi', 'Tasdiq', '#B45309', '#FFEDD5'], pay: ["To'lov qildi", "To'lagan", '#1F8A5B', '#E3F5EA'],
        naqd: ["Naqd · to'lov kutilmoqda", 'Naqd', '#1D3E7D', '#E6EEFB'], bekor: ['Bekor qildi', 'Bekor', '#4A5873', '#E8ECF3'],
    };
    const LADDER = ['kk', 'reg', 'tas', 'pay'];
    const ddmm = d => (d ? `${String(d).slice(8, 10)}.${String(d).slice(5, 7)}` : '');
    const dot = (c, s = 7) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 10 10" style="flex-shrink:0"><circle cx="5" cy="5" r="5" fill="${c}"/></svg>`;
    function stageKey(en, temp, gone = false) {
        if (gone) return 'bekor';
        if (!en && !temp) return '';
        if (!temp) return 'pay';
        if (en?.category === 'naqd') return 'naqd';
        if (en?.confirmedAt) return 'tas';
        if (en?.registered) return 'reg';
        return 'kk';
    }
    const memberStage = m => stageKey(m?.data?.enroll ? { ...m.data.enroll, confirmedAt: m.data.enroll.confirmedAt || m.data.confirmedAt } : (m?.data?.confirmedAt ? { confirmedAt: m.data.confirmedAt } : null), !!m?.data?.temporary, m?.status === 'archived');
    function stagePill(k, { small = false, date = '' } = {}) {
        const x = STAGES[k]; if (!x) return '';
        return `<span title="${esc(x[0])}" style="display:inline-flex;align-self:flex-start;align-items:center;gap:4px;padding:${small ? '1px 7px' : '3px 9px'};border-radius:8px;background:${x[3]};color:${x[2]};font-size:${small ? 11 : 12}px;font-weight:700;white-space:nowrap">${dot(x[2], small ? 6 : 7)}${esc(small ? x[1] : x[0])}${date ? ' · ' + esc(ddmm(date)) : ''}</span>`;
    }
    function ladder(en) {
        const cur = en.confirmedAt ? 3 : en.registered ? 2 : 1;
        const dates = [String(en.at || en.startDate || '').slice(0, 10), en.registeredAt || '', en.confirmedAt || ''];
        return `<ol aria-label="2+6 bosqichlari" style="list-style:none;margin:0;padding:0;display:flex;gap:2px">${LADDER.map((k, i) => {
            const c = STAGES[k][2]; const done = i < cur; const now = i === cur;
            const circ = done ? `<span style="width:26px;height:26px;border-radius:13px;background:${c};color:#fff;display:flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>`
                : now ? `<span style="width:26px;height:26px;border-radius:13px;background:#fff;border:2.5px solid ${c};box-sizing:border-box;display:flex;align-items:center;justify-content:center">${dot(c, 8)}</span>`
                    : '<span style="width:26px;height:26px;border-radius:13px;background:#fff;border:1.5px dashed #C7D3EA;box-sizing:border-box"></span>';
            const sub = done ? `<span style="font-size:11px;font-weight:600;color:#4A5873">${esc(ddmm(dates[i]))}</span>` : now ? `<span style="font-size:11px;font-weight:700;color:${c}">hozir</span>` : '<span style="font-size:11px;color:#6B7A95">—</span>';
            const line = i < 3 ? `<span aria-hidden="true" style="position:absolute;top:12px;left:calc(50% + 15px);right:calc(-50% + 15px);height:2px;border-radius:1px;background:${i < cur ? c : '#C7D3EA'}"></span>` : '';
            return `<li style="position:relative;flex:1;display:flex;flex-direction:column;align-items:center;gap:4px;text-align:center">${line}${circ}<span style="font-size:11px;font-weight:${done || now ? 700 : 600};color:${done || now ? '#16233B' : '#6B7A95'};line-height:1.2">${STAGES[k][0]}</span>${sub}</li>`;
        }).join('')}</ol>`;
    }
    function step(l, stepKey, onDone) {
        const en = l.enroll || {};
        const kk = en.category === 'kk' ? 'Kelajak kasblari' : '2+6';
        const T = stepKey === 'reg' ? ["Ro'yxatdan o'tdi", "Ro'yxatdan o'tgan sana", '/api/students/enroll/register', 'Saqlangach bu qadam qotadi — sanani faqat admin, sababini yozib, tuzatadi.', "Ro'yxatdan o'tdi deb saqlash"]
            : ['Tasdiqlandi', 'Tasdiqlangan sana', '/api/students/enroll/confirm', `Shu kundan ${kk} hisobi va ustoz oyligi yoziladi. Saqlangach bu qadam qotadi — sanani faqat admin, sababini yozib, tuzatadi.`, 'Tasdiqlandi deb saqlash'];
        modal(460, () => `${head(T[0], `${l.name || ''} · ${en.groupName || ''} · ${kk}`)}${ladder(en)}
            <label style="display:flex;justify-content:space-between;align-items:center;background:#fff;border:1px solid #C7D3EA;border-radius:11px;padding:8px 12px;font-size:13.5px"><span style="color:#4A5873">${T[1]}</span><input type="date" data-d value="${today()}" max="${today()}" style="border:0;font:700 14px Inter,system-ui,sans-serif;background:transparent;color:#16233B"></label>
            <div style="border-radius:13px;background:${STAGES[stepKey][3]};color:#16233B;font-size:13px;line-height:1.45;padding:10px 12px">${esc(T[3])}</div>
            ${foot(T[4])}`, (box, close) => {
            box.querySelector('[data-ok]').onclick = async ev => {
                const d = box.querySelector('[data-d]').value; if (!d) return toast('Sanani kiriting');
                ev.currentTarget.disabled = true;
                try { await api(T[2], { leadId: l.id, date: d }); close(); toast(`${T[0]}: ${ddmm(d)}`); onDone?.(); }
                catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
            };
        });
    }
    function confirm(l, onDone) { return step(l, 'tas', onDone); }
    // Bir qadam orqaga (sotuvchi adashsa — istalgan vaqt)
    function back(l, onDone) {
        const en = l.enroll || {}; const active = !!en.activatedAt || !!l.activeStudentId;
        const cur = active ? 'pay' : en.confirmedAt ? 'tas' : en.registered ? 'reg' : '';
        if (!cur) return toast('Bu birinchi bosqich');
        const to = { pay: en.category === 'naqd' ? 'naqd' : en.confirmedAt ? 'tas' : en.registered ? 'reg' : 'kk', tas: en.registered ? 'reg' : 'kk', reg: 'kk' }[cur];
        modal(460, () => `${head('Bosqichni orqaga qaytarish', `${l.name || ''} · ${en.groupName || ''}`)}
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">${stagePill(cur)}<b style="color:#4A5873">→</b>${stagePill(to)}</div>
            ${cur === 'pay' ? `<div style="border-radius:13px;background:#FEF3C7;font-size:13px;line-height:1.45;padding:10px 12px">O'quvchi yana vaqtinchalik bo'ladi, lid «Darsga yozildi»ga qaytadi. Kiritilgan to'lov kassada saqlanib qoladi — kerak bo'lsa kassadan qaytarish qiling.</div>` : cur === 'tas' ? `<div style="border-radius:13px;background:#FEF3C7;font-size:13px;line-height:1.45;padding:10px 12px">Tasdiqlangan sanadan yozilgan hisob bekor bo'ladi, o'quvchi yana sinovga o'tadi.</div>` : ''}
            <label style="display:grid;gap:6px;font-size:13px;color:#4A5873">Sabab (ixtiyoriy)<input data-rs maxlength="200" placeholder="masalan: adashib bosilgan" style="height:42px;border:1px solid #C7D3EA;border-radius:11px;padding:0 12px;font:500 14px Inter,system-ui,sans-serif"></label>
            ${foot('Orqaga qaytarish')}`, (box, close) => {
            box.querySelector('[data-ok]').onclick = async ev => {
                ev.currentTarget.disabled = true;
                try { await api('/api/students/enroll/step-back', { leadId: l.id, reason: box.querySelector('[data-rs]').value.trim() }); close(); toast(`Qaytarildi: ${STAGES[to][0]}`); onDone?.(); }
                catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
            };
        });
    }
    // To'lov — o'quvchi profilidagi kassa oynasi; to'lov tushgach o'quvchi o'zi faol bo'ladi
    function pay(l, onDone) {
        const en = l.enroll || {};
        if (!en.studentId) return toast('Avval «Darsga yozildi» orqali guruhga yozing');
        if (window.V2Stu?.payFor) return window.V2Stu.payFor(en.studentId, onDone); // sotuvchi ham: lid kartasi ustida ochiladi
        if (window.V2Stu?.openStudent) { window.V2Stu.payNext = en.studentId; return window.V2Stu.openStudent(en.studentId); }
        toast("O'quvchi profilidan to'lov qabul qiling");
    }
    function activate(l, onDone) { return pay(l, onDone); }
    function dropModal(l, onDone) {
        let rsn = '';
        modal(460, () => `${head('Bekor qildi', `${l.name || ''} · ${l.enroll?.groupName || ''}`)}<div style="font-size:14px;line-height:1.5;color:#33415C">O'quvchi guruhdan chiqadi, lid «Muvaffaqiyatsiz»ga o'tadi. Sababni tanlang:</div>
            <div style="display:flex;flex-wrap:wrap;gap:6px">${DROPR.map(x => `<button type="button" data-rs="${esc(x)}" style="padding:8px 11px;border-radius:11px;border:1px solid ${rsn === x ? '#16233B' : '#C7D3EA'};background:${rsn === x ? '#16233B' : '#fff'};color:${rsn === x ? '#fff' : '#16233B'};font:600 13px Inter,system-ui,sans-serif;cursor:pointer">${esc(x)}</button>`).join('')}<button type="button" data-rs data-ro style="padding:8px 11px;border-radius:11px;border:1px solid ${/^Boshqa:/.test(rsn) ? '#16233B' : 'rgba(22,35,59,.14)'};background:${/^Boshqa:/.test(rsn) ? '#16233B' : '#fff'};color:${/^Boshqa:/.test(rsn) ? '#fff' : '#16233B'};font:600 13px Inter,system-ui,sans-serif;cursor:pointer">✍️ ${/^Boshqa:/.test(rsn) ? esc(rsn) : 'Boshqa (yozish)'}</button></div>${foot('Bekor qildi deb saqlash')}`, (box, close, paint) => {
            box.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { if (b.hasAttribute('data-ro')) { const v = await window.MavrAttReason?.other(); if (!v) return; rsn = v; } else rsn = b.dataset.rs; paint(); });
            box.querySelector('[data-ok]').onclick = async ev => {
                if (!rsn) return toast('Avval sababni tanlang');
                ev.currentTarget.disabled = true;
                try { await api('/api/students/enroll/drop', { leadId: l.id, reason: rsn }); close(); toast('Bekor qildi — saqlandi'); onDone?.(); }
                catch (e) { toast(e.message); ev.currentTarget.disabled = false; }
            };
        });
    }
    function block(l) {
        const en = l?.enroll; if (!en?.studentId) return '';
        const active = !!en.activatedAt || !!l.activeStudentId;
        const naqd = en.category === 'naqd';
        const k = active ? 'pay' : stageKey(en, true);
        const bBlue = 'height:42px;padding:0 16px;border:0;border-radius:13px;background:#27519F;color:#fff;font:700 14px Inter,system-ui,sans-serif;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:8px';
        const nextBtn = active ? '' : naqd || en.confirmedAt
            ? `<button type="button" data-enpay style="${bBlue};background:#15803D">To'lov qabul qilish</button>`
            : en.registered ? `<button type="button" data-enstep="tas" style="${bBlue}">${dot('#FFEDD5', 8)}Keyingi qadam: Tasdiqlandi</button>`
                : `<button type="button" data-enstep="reg" style="${bBlue}">${dot('#FEF3C7', 8)}Keyingi qadam: Ro'yxatdan o'tdi</button>`;
        return `<div style="border-radius:16px;background:#fff;padding:14px;display:flex;flex-direction:column;gap:10px;border:1px solid rgba(22,35,59,.08);margin:8px 0">
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:15px">${esc(en.groupName || 'Guruh')}</b><span style="font-size:12.5px;color:#4A5873">${esc([({ '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' })[en.category] || '', en.startDate ? 'boshlanish ' + dm(en.startDate) : ''].filter(Boolean).join(' · '))}</span><span style="flex:1"></span>${stagePill(k, { date: k === 'tas' ? en.confirmedAt : k === 'reg' ? en.registeredAt : '' })}</div>
            <div data-enatt style="font-size:12px;color:#4A5873"></div>
            ${twoSixLike(en) && !active ? `<div style="height:1px;background:rgba(22,35,59,.08)"></div><div style="font-size:11px;font-weight:700;letter-spacing:.06em;color:#6B7A95">${en.category === 'kk' ? 'KK' : '2+6'} BOSQICHI · ${en.confirmedAt ? 3 : en.registered ? 2 : 1} / 4</div>${ladder(en)}` : ''}
            ${nextBtn}
            ${active || en.registered || en.confirmedAt ? `<button type="button" data-enback style="align-self:flex-start;height:34px;padding:0 14px;border:0;border-radius:11px;background:rgba(22,35,59,.06);color:#33415C;font:600 13px Inter,system-ui,sans-serif;cursor:pointer">↩ Bir qadam orqaga</button>` : ''}
            ${active ? '' : `<div style="display:flex;gap:10px"><button type="button" data-entr style="flex:1;height:40px;border:1.5px solid #27519F;border-radius:12px;background:#fff;cursor:pointer;font:700 13.5px Inter,system-ui,sans-serif;color:#27519F">↪ Boshqa guruhga biriktirish</button><button type="button" data-endrop style="flex:1;height:40px;border:1.5px solid #C7D3EA;border-radius:12px;background:#fff;cursor:pointer;font:700 13.5px Inter,system-ui,sans-serif;color:#4A5873">Bekor qildi</button></div>`}</div>`;
    }
    function mount(el, l, onDone) {
        const en = l?.enroll; if (!en?.studentId) return;
        el.querySelectorAll('[data-enstep]').forEach(b => b.addEventListener('click', () => step(l, b.dataset.enstep, onDone)));
        el.querySelector('[data-enpay]')?.addEventListener('click', () => pay(l, onDone));
        el.querySelector('[data-endrop]')?.addEventListener('click', () => dropModal(l, onDone));
        el.querySelector('[data-enback]')?.addEventListener('click', () => back(l, onDone));
        el.querySelector('[data-entr]')?.addEventListener('click', () => askCame(l, onDone));
        const box = el.querySelector('[data-enatt]'); if (!box || !en.groupId) return;
        api(`/api/groups/${encodeURIComponent(en.groupId)}/attendance?month=${today().slice(0, 7)}`).then(r => {
            const marks = (r.marks || []).filter(m => m.studentId === en.studentId).sort((a, b) => String(a.date).localeCompare(String(b.date)));
            if (!marks.length) { box.textContent = 'Davomat hali yo‘q'; return; }
            const okN = marks.filter(m => ['present', 'late'].includes(m.status)).length;
            box.innerHTML = `<div style="display:flex;align-items:center;gap:5px;flex-wrap:wrap"><b style="font-size:11px;letter-spacing:.05em;color:#6B7A95;margin-right:4px">DAVOMAT ${okN}/${marks.length}</b>${marks.slice(-12).map(m => { const y = ['present', 'late'].includes(m.status); return `<span title="${esc(m.date)}" style="width:22px;height:22px;border-radius:7px;display:inline-flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;${y ? 'background:#DCF5E5;color:#15803D' : 'background:#FDE8E7;color:#B42318'}">${y ? '✓' : '✕'}</span>`; }).join('')}</div>`;
        }).catch(() => { box.textContent = ''; });
    }
    function status(en, temp) { const k = stageKey(en, temp); return k ? [STAGES[k][0], STAGES[k][2], STAGES[k][3], k] : null; }
    function pill(en, temp) { return stagePill(stageKey(en, temp)); }
    const put = (gid, sid, date, st) => window.apiFetch(`/api/groups/${encodeURIComponent(gid)}/attendance`, { method: 'PUT', body: JSON.stringify({ studentId: sid, date, status: st }) });
    async function askCame(l, onDone) {
        const en = l.enroll || {}; const t = today(); let need = '';
        try {
            const r = await api(`/api/groups/${encodeURIComponent(en.groupId)}/attendance?month=${t.slice(0, 7)}`);
            const det = await api(`/api/groups/${encodeURIComponent(en.groupId)}`).catch(() => null); const mm0 = (det?.members || []).find(x => x.studentId === en.studentId && x.status !== 'archived'); const mst = mm0?.startDate || en.startDate || ''; const marked = new Set((r.marks || []).filter(m => m.studentId === en.studentId).map(m => m.date));
            const past = (r.lessons || []).map(x => typeof x === 'string' ? x : x.date).filter(d => d && d <= t && (!mst || d >= mst)).sort();
            const last = past[past.length - 1]; if (last && !marked.has(last)) need = last;
        } catch { /* */ }
        if (!need) return transfer(l, onDone);
        modal(420, () => `${head('Darsga keldimi?', `${l.name || ''} · ${en.groupName || ''} · ${dm(need)}`)}<div style="display:flex;gap:10px"><button type="button" data-c="present" style="flex:1;height:48px;border:0;border-radius:14px;background:#DCF5E5;color:#15803D;font:700 15px Inter,system-ui,sans-serif;cursor:pointer">✓ Keldi</button><button type="button" data-c="absent" style="flex:1;height:48px;border:0;border-radius:14px;background:#FEE2E2;color:#B91C1C;font:700 15px Inter,system-ui,sans-serif;cursor:pointer">✕ Kelmadi</button></div>`, (box, close) => {
            box.querySelectorAll('[data-c]').forEach(b => b.onclick = async () => { try { await put(en.groupId, en.studentId, need, b.dataset.c); } catch { /* sana a'zolikdan oldin */ } close(); transfer(l, onDone); });
        });
    }
    const DROPR = ["Qimmat", "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi', 'Javob bermadi', 'Uzoq', 'Fikridan qaytdi', 'Qiziqmay qoldi', "Ota-onasi rozi bo'lmadi", "Darsni tushunmadi / qiyin bo'ldi", "O'qishga vaqti yo'q"];
    async function outcome(leadId, came, onDone, dropDate = '') {
        if (!leadId) return onDone?.();
        let l; try { const r = await api('/api/leads/item/' + encodeURIComponent(leadId)); l = r.lead || r; } catch { return onDone?.(); }
        const opts = came ? [['like', 'Yoqdi, qoladi', '😊'], ['think', "O'ylayapti", '🤔'], ['pay', "To'lovga tayyor", '💳'], ['nolike', 'Yoqmadi', '🙁']]
            : [['next', 'Keyingi darsga keladi', '📅'], ['move', "Guruhini o'zgartirish", '↪'], ['drop', "O'qimaydigan bo'ldi", '✕']];
        let reasons = null, pick = '';
        const note = text => api('/api/students/enroll/note', { leadId: l.id, text });
        const setSt = (st, reason) => window.apiFetch(`/api/leads/${encodeURIComponent(l.id)}/status`, { method: 'POST', body: JSON.stringify({ status: st, reason }) });
        const TXT = { like: 'Darsga keldi — yoqdi, qoladi', think: "Darsga keldi — o'ylayapti", pay: "Darsga keldi — to'lovga tayyor", nolike: 'Darsga keldi — yoqmadi', next: `Darsga kelmadi${came ? '' : window.MavrAttReason?.tail() || ''} — keyingi darsga keladi`, move: "Darsga kelmadi — boshqa guruhga o'tkaziladi", nocall: 'Darsga kelmadi — telefonni olmadi', lost: 'Darsga kelmadi — qiziqmay qoldi' };
        modal(440, () => `${head(came ? 'Keldi — natija?' : 'Kelmadi — natija?', `${l.name || ''} · lid bosqichi shunga qarab yangilanadi`)}
            ${opts.map(([k, t, i]) => `<button type="button" data-o="${k}" style="display:flex;align-items:center;gap:12px;padding:12px 14px;border-radius:14px;border:1px solid ${pick === k ? '#27519F' : 'rgba(22,35,59,.1)'};background:#fff;font:600 14.5px Inter,system-ui,sans-serif;color:#16233B;text-align:left;cursor:pointer"><span style="width:24px;text-align:center">${i}</span>${t}</button>`).join('')}
            ${reasons ? `<div style="font-size:12.5px;color:#4A5873">Sabab</div><div style="display:flex;flex-wrap:wrap;gap:6px">${reasons.map(x => `<button type="button" data-r="${esc(x)}" style="padding:8px 11px;border-radius:11px;border:1px solid rgba(22,35,59,.12);background:#fff;font:500 13px Inter,system-ui,sans-serif;cursor:pointer">${esc(x)}</button>`).join('')}</div>` : ''}
            <button type="button" data-x style="height:42px;border:0;border-radius:13px;background:rgba(22,35,59,.06);font-weight:600;color:#4A5873;cursor:pointer">Keyinroq</button>`, (box, close, paint) => {
            const fin = m => { close(); if (m) toast(m); onDone?.(); };
            box.querySelectorAll('[data-o]').forEach(b => b.onclick = async () => {
                const k = b.dataset.o;
                try {
                    if (k === 'drop') {
                        close();
                        return modal(460, () => `${head("O'quvchi guruhdan chiqarilishini tasdiqlaysizmi?", l.name || '')}<div style="font-size:14px;line-height:1.55;color:#33415C">O'quvchi «vaqtinchalik o'quvchi» holatidan chiqadi va lid <b>«Muvaffaqiyatsiz sotuv»</b>ga o'tadi. U guruh ro'yxatidan chiqadi, lid izohiga darsga kelmagani va shu sana yoziladi. Rozimisiz?</div><div style="font-size:12px;font-weight:700;color:#6B7A95;letter-spacing:.04em">SABABI</div><div style="display:flex;flex-wrap:wrap;gap:6px">${DROPR.map(x => `<button type="button" data-rs="${esc(x)}" style="padding:8px 11px;border-radius:11px;border:1px solid rgba(22,35,59,.14);background:#fff;font:600 13px Inter,system-ui,sans-serif;color:#16233B;cursor:pointer">${esc(x)}</button>`).join('')}<button type="button" data-rs data-ro style="padding:8px 11px;border-radius:11px;border:1px solid rgba(22,35,59,.14);background:#fff;font:600 13px Inter,system-ui,sans-serif;color:#16233B;cursor:pointer">✍️ Boshqa (yozish)</button></div><div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" data-x style="height:44px;padding:0 20px;border:0;border-radius:13px;background:#fff;font-weight:600;cursor:pointer">Yo'q</button><button type="button" data-yes style="height:44px;padding:0 20px;border:0;border-radius:13px;background:#B91C1C;color:#fff;font-weight:700;cursor:pointer">Ha, roziman</button></div>`, (b2, c2) => {
                            let rsn = ''; b2.querySelectorAll('[data-rs]').forEach(b => b.onclick = async () => { if (b.hasAttribute('data-ro')) { const v = await window.MavrAttReason?.other(); if (!v) return; b.dataset.rs = v; b.textContent = '✍️ ' + v; } rsn = b.dataset.rs; b2.querySelectorAll('[data-rs]').forEach(x => { const on = x === b; x.style.background = on ? '#16233B' : '#fff'; x.style.color = on ? '#fff' : '#16233B'; }); });
                            b2.querySelector('[data-yes]').onclick = async ev => { if (!rsn) return toast('Avval sababni tanlang'); ev.currentTarget.disabled = true; try { await api('/api/students/enroll/drop', { leadId: l.id, date: dropDate || undefined, reason: rsn }); c2(); toast("«Muvaffaqiyatsiz sotuv»ga o'tdi"); onDone?.(); } catch (e) { toast(e.message); ev.currentTarget.disabled = false; } };
                        });
                    }
                    if (k === 'nolike' || k === 'lost') { pick = k; reasons = await api('/api/leads/cancel-reasons').then(x => x.reasons || []).catch(() => []); return paint(); }
                    await note(TXT[k]);
                    if (k === 'think') { await setSt('qaror-jarayonida').catch(() => {}); return fin("«Qarorda · o'ylayapti»ga o'tdi"); }
                    if (k === 'pay') { close(); return activate(l, onDone); }
                    if (k === 'move') { close(); return transfer(l, onDone); }
                    fin('Saqlandi');
                } catch (e) { toast(e.message); }
            });
            box.querySelectorAll('[data-r]').forEach(b => b.onclick = async () => { try { await note(TXT[pick]); await setSt('muvaffaqiyatsiz-sotuv', b.dataset.r); fin("«Muvaffaqiyatsiz sotuv»ga o'tdi"); } catch (e) { toast(e.message); } });
        });
    }
    window.MavrEnroll = { open, activate, confirm, block, mount, transfer, status, pill, outcome, askCame, put, step, pay, back, stageKey, memberStage, stagePill, STAGES };
})();
