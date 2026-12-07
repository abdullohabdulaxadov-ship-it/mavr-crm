// D-H2d: HR → Davomat → «Face ID jurnali». Har bir urinish (Keldim / Tushlikka chiqdim / Ketdim) rasmi bilan.
// Faqat rahbariyat (server canManage: admin, boshliq, boshqaruvchi, HR) — 403 bo'lsa bo'lim ko'rinmaydi.
// API: GET /api/face-attendance/attempts?date=&employeeId= ; rasm: /photos/:id (token bilan fetch → blob, ko'ringanda).
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const tzToday = () => new Date(Date.now() + 5 * 3600e3).toISOString().slice(0, 10);
    const shift = (d, n) => { const x = new Date(d + 'T00:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
    const label = d => { const t = tzToday(); const [, m, dd] = d.split('-'); const s = `${Number(dd)}-${MONTHS[Number(m) - 1]}`; return d === t ? `Bugun · ${s}` : d === shift(t, -1) ? `Kecha · ${s}` : s; };
    const PILL = (t, c, bg) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${bg}; color: ${c}; white-space: nowrap">${esc(t)}</span>`;
    const CHEV = d => `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`;
    const G = 'background:rgba(255,255,255,0.62);border:1px solid rgba(255,255,255,0.85);box-shadow:inset 0 1px 0 rgba(255,255,255,0.95),0 10px 30px rgba(22,35,59,0.08)';
    const S = { date: '', emp: '', res: 'all', names: new Map() };
    const blobs = new Map();
    function photo(url) {
        if (!url) return Promise.resolve('');
        if (!blobs.has(url)) blobs.set(url, window.apiFetch(url, { responseType: 'blob' }).then(b => URL.createObjectURL(b)).catch(() => { blobs.delete(url); return ''; }));
        return blobs.get(url);
    }
    function source(a) {
        if (a.selfReported) return PILL(`Qo‘lda kiritilgan · Face ID ${a.verifiedTime || ''}`.trim(), '#33415C', 'rgba(22,35,59,0.07)');
        if (a.source === 'trip') return PILL('Ish safari', '#7C3AED', 'rgba(124,58,237,0.12)');
        if (a.source === 'manual') return PILL('Admin belgisi', '#33415C', 'rgba(22,35,59,0.07)');
        return PILL('Face ID', '#27519F', 'rgba(39,81,159,0.12)');
    }
    const result = a => a.ok ? PILL('✓ Muvaffaqiyatli', '#15803D', 'rgba(21,128,61,0.12)')
        : `${PILL('✕ Rad etildi', '#DC2626', 'rgba(220,38,38,0.10)')}${a.reasonText ? `<div style="font-size: 12px; color: #4A5873; margin-top: 4px; max-width: 250px">${esc(a.reasonText)}</div>` : ''}`;
    const stat = (l, v, c) => `<div style="display: flex; align-items: baseline; gap: 8px; padding: 10px 14px; border-radius: 13px; background: rgba(22,35,59,0.04)"><span style="font: 700 22px 'Space Grotesk',Inter,sans-serif; color: ${c}">${v}</span><span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${l}</span></div>`;
    const tab = (k, t) => `<button type="button" role="tab" data-res="${k}" aria-selected="${S.res === k}" style="height: 36px; padding: 0 14px; border-radius: 12px; border: 0; font-size: 13.5px; font-weight: ${S.res === k ? 700 : 500}; ${S.res === k ? 'background: #16233B; color: #FFFFFF' : 'background: transparent; color: #33415C'}">${t}</button>`;

    let io = null;
    function lazy(box) {
        io?.disconnect();
        const load = async b => { io?.unobserve(b); const u = await photo(b.dataset.src); if (u) b.style.background = `center / cover no-repeat url("${u}")`; };
        if (!('IntersectionObserver' in window)) { box.querySelectorAll('[data-src]').forEach(load); return; }
        io = new IntersectionObserver(es => es.forEach(e => e.isIntersecting && load(e.target)), { rootMargin: '200px' });
        box.querySelectorAll('[data-src]').forEach(b => io.observe(b));
    }
    function lightbox(list, i) {
        document.getElementById('faceJournalLb')?.remove();
        const ov = document.createElement('div'); ov.id = 'faceJournalLb';
        ov.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(22,35,59,0.78);display:flex;align-items:center;justify-content:center;font-family:Inter,system-ui,sans-serif;color:#16233B';
        const close = () => { ov.remove(); document.removeEventListener('keydown', key); };
        const key = e => { if (e.key === 'Escape') close(); else if (e.key === 'ArrowLeft') show(i - 1); else if (e.key === 'ArrowRight') show(i + 1); };
        async function show(n) {
            if (n < 0 || n >= list.length) return; i = n; const a = list[i];
            ov.innerHTML = `<div role="dialog" aria-modal="true" aria-label="Face ID rasmi" style="width:min(620px,94vw);border-radius:24px;padding:18px;display:flex;flex-direction:column;gap:14px;background:rgba(255,255,255,0.92);border:1px solid rgba(255,255,255,0.85)">
              <div style="display:flex;align-items:center;gap:12px"><div style="flex:1;min-width:0"><b style="font-size:16px">${esc(a.name)}</b><div style="font-size:12.5px;color:#4A5873">${esc(label(S.date))} · ${esc(a.time)} · ${esc(a.label || a.status)}</div></div>
              <button type="button" data-x aria-label="Yopish" style="width:44px;height:44px;border-radius:14px;border:0;background:rgba(22,35,59,0.07);color:#16233B;cursor:pointer;font-size:18px">✕</button></div>
              <div style="position:relative"><div data-big role="img" aria-label="Urinish rasmi" style="height:min(460px,60vh);border-radius:22px;background:rgba(22,35,59,0.07) center/contain no-repeat;display:flex;align-items:center;justify-content:center;color:#4A5873;font-size:13px">Yuklanmoqda…</div>
              ${i > 0 ? `<button type="button" data-p aria-label="Oldingi rasm" style="position:absolute;left:12px;top:calc(50% - 22px);width:44px;height:44px;border-radius:22px;border:0;background:rgba(255,255,255,0.85);color:#16233B;cursor:pointer;display:flex;align-items:center;justify-content:center">${CHEV('M15 6l-6 6 6 6')}</button>` : ''}
              ${i < list.length - 1 ? `<button type="button" data-n aria-label="Keyingi rasm" style="position:absolute;right:12px;top:calc(50% - 22px);width:44px;height:44px;border-radius:22px;border:0;background:rgba(255,255,255,0.85);color:#16233B;cursor:pointer;display:flex;align-items:center;justify-content:center">${CHEV('M9 6l6 6-6 6')}</button>` : ''}</div>
              <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">${a.ok ? PILL('✓ Muvaffaqiyatli', '#15803D', 'rgba(21,128,61,0.12)') : PILL('✕ Rad etildi', '#DC2626', 'rgba(220,38,38,0.10)')}${!a.ok && a.reasonText ? `<span style="font-size:13px;color:#33415C">${esc(a.reasonText)}</span>` : ''}
              <span style="margin-left:auto;font-size:13px;color:#4A5873;font-variant-numeric:tabular-nums">${a.distance != null ? `${esc(a.distance)} m · ` : ''}${a.faceScore != null ? `yuz mosligi ${esc(a.faceScore)}%` : ''}</span></div></div>`;
            ov.querySelector('[data-x]').onclick = close;
            ov.querySelector('[data-p]')?.addEventListener('click', () => show(i - 1));
            ov.querySelector('[data-n]')?.addEventListener('click', () => show(i + 1));
            const u = await photo(a.photoUrl); const big = ov.querySelector('[data-big]');
            if (big && list[i] === a) { if (u) { big.textContent = ''; big.style.backgroundImage = `url("${u}")`; } else big.textContent = 'Rasm topilmadi (90 kundan eski bo‘lishi mumkin)'; }
        }
        ov.onclick = e => { if (e.target === ov) close(); };
        document.addEventListener('keydown', key);
        document.body.appendChild(ov); show(i);
    }
    async function render(host, date) {
        if (!S.date) S.date = date || tzToday();
        let box = host.querySelector('#faceJournal');
        if (!box) { box = document.createElement('section'); box.id = 'faceJournal'; box.setAttribute('aria-label', 'Face ID jurnali'); box.style.cssText = `margin-top:16px;border-radius:24px;padding:18px 20px;display:flex;flex-direction:column;gap:12px;font-family:Inter,system-ui,sans-serif;color:#16233B;${G}`; host.appendChild(box); }
        const want = `${S.date}|${S.emp}`; box.dataset.want = want;
        let all;
        try { all = (await window.apiFetch(`/api/face-attendance/attempts?date=${encodeURIComponent(S.date)}${S.emp ? `&employeeId=${encodeURIComponent(S.emp)}` : ''}`)).attempts || []; }
        catch (e) { if (e.status === 403) { box.remove(); return; } all = null; }
        if (box.dataset.want !== want) return;
        if (all && !S.emp) all.forEach(a => S.names.set(a.employeeId, a.name));
        const list = (all || []).filter(a => S.res === 'all' || (S.res === 'ok' ? a.ok : !a.ok));
        const okN = (all || []).filter(a => a.ok).length, today = tzToday();
        const opts = [...S.names].sort((a, b) => String(a[1]).localeCompare(String(b[1])));
        const gbtn = 'border-radius: 13px; color: #16233B; display: flex; align-items: center; justify-content: center; cursor: pointer; ' + G;
        box.innerHTML = `<div style="display: flex; align-items: flex-end; justify-content: space-between; gap: 12px; flex-wrap: wrap"><div><h2 style="margin: 0; font: 700 18px 'Space Grotesk',Inter,sans-serif">Face ID jurnali</h2><div style="font-size: 12.5px; color: #4A5873; margin-top: 2px">Har bir urinish rasmi bilan · Keldim / Tushlikka chiqdim / Ketdim · rasmlar 90 kun saqlanadi · faqat rahbariyat</div></div>
          <div style="display: flex; gap: 8px; flex-wrap: wrap">${stat('Urinishlar', all ? all.length : '—', '#16233B')}${stat('Muvaffaqiyatli', all ? okN : '—', '#15803D')}${stat('Rad etilgan', all ? all.length - okN : '—', '#DC2626')}</div></div>
          <div style="display: flex; gap: 8px; align-items: center; flex-wrap: wrap">
            <button type="button" data-d="-1" aria-label="Oldingi kun" style="width: 40px; height: 40px; ${gbtn}">${CHEV('M15 6l-6 6 6 6')}</button>
            <label style="position: relative; height: 40px; padding: 0 14px; font-size: 13.5px; font-weight: 600; gap: 8px; ${gbtn}">${esc(label(S.date))}<input type="date" data-date aria-label="Sana" value="${esc(S.date)}" max="${today}" style="position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer"></label>
            <button type="button" data-d="1" aria-label="Keyingi kun" ${S.date >= today ? 'disabled' : ''} style="width: 40px; height: 40px; ${gbtn}${S.date >= today ? '; color: #C7D3EA; cursor: default' : ''}">${CHEV('M9 6l6 6-6 6')}</button>
            <label style="position: relative; height: 40px; padding: 0 14px; font-size: 13.5px; font-weight: 600; gap: 6px; ${gbtn}">${esc(S.emp ? S.names.get(S.emp) || 'Xodim' : 'Barcha xodimlar')}${CHEV('M6 9l6 6 6-6')}<select data-emp aria-label="Xodim" style="position: absolute; inset: 0; opacity: 0; width: 100%; cursor: pointer"><option value="">Barcha xodimlar</option>${opts.map(([id, n]) => `<option value="${esc(id)}" ${id === S.emp ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
            <div role="tablist" aria-label="Natija" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; margin-left: auto; ${G}">${tab('all', 'Hammasi')}${tab('ok', 'Muvaffaqiyatli')}${tab('fail', 'Rad etilgan')}</div></div>
          ${all === null ? '<div style="padding: 12px 0; color: #B42318; font-size: 13px">Jurnalni yuklab bo‘lmadi. Qayta urinib ko‘ring.</div>'
            : list.length ? `<div style="overflow-x: auto"><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="text-align: left; color: #4A5873; font-size: 12px; text-transform: uppercase"><th style="padding: 8px 12px; width: 64px">Rasm</th><th>Xodim</th><th>Vaqt</th><th>Belgi</th><th>Natija</th><th>Masofa</th><th>Yuz mosligi</th><th>Manba</th></tr></thead><tbody>${list.map((a, i) => `<tr style="border-top: 1px solid rgba(22,35,59,0.07)">
              <td style="padding: 8px 12px">${a.photoUrl ? `<button type="button" data-i="${i}" data-src="${esc(a.photoUrl)}" aria-label="Rasmni kattalashtirish — ${esc(a.name)}, ${esc(a.time)}" style="width: 52px; height: 52px; border-radius: 12px; border: 0; padding: 0; background: rgba(22,35,59,0.07); cursor: zoom-in"></button>` : '<div style="width: 52px; height: 52px; border-radius: 12px; background: rgba(22,35,59,0.04); display: flex; align-items: center; justify-content: center; color: #4A5873; font-size: 11px">—</div>'}</td>
              <td><b style="font-size: 13.5px">${esc(a.name)}</b></td><td style="font-variant-numeric: tabular-nums; font-weight: 600">${esc(a.time)}</td><td>${esc(a.label || a.status)}</td><td>${result(a)}</td>
              <td style="font-variant-numeric: tabular-nums">${a.distance != null ? `${esc(a.distance)} m` : '—'}</td><td style="font-variant-numeric: tabular-nums">${a.faceScore != null ? `${esc(a.faceScore)}%` : '—'}</td><td>${source(a)}</td></tr>`).join('')}</tbody></table></div>
              <div style="font-size: 12px; color: #4A5873">Rasm ustiga bosing — katta ko‘rinish. Rasmlar faqat ekranda ko‘ringanda yuklanadi.</div>`
            : '<div style="padding: 12px 0; color: #4A5873; font-size: 13px">Bu kunda Face ID urinishi yo‘q</div>'}`;
        const again = () => render(host, S.date);
        box.querySelectorAll('[data-d]').forEach(b => b.onclick = () => { const n = shift(S.date, Number(b.dataset.d)); if (n <= today) { S.date = n; again(); } });
        box.querySelector('[data-date]').onchange = e => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) { S.date = e.target.value; again(); } };
        box.querySelector('[data-emp]').onchange = e => { S.emp = e.target.value; again(); };
        box.querySelectorAll('[data-res]').forEach(b => b.onclick = () => { S.res = b.dataset.res; again(); });
        box.querySelectorAll('[data-i]').forEach(b => b.onclick = () => { const withPhoto = list.filter(a => a.photoUrl); lightbox(withPhoto, withPhoto.indexOf(list[Number(b.dataset.i)])); });
        lazy(box);
    }
    window.MavrFaceJournal = { render };
})();
