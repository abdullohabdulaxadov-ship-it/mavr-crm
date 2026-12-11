// Mavr CRM desktop — v3 (kanvas D3-Tashrif, D3-Jadval, 2026-12-12): Jamoa App bilan bir xil Tashrif va Jadval.
// Manba bir xil: /api/twosix/list (bosqichlar js/twoSix.js) va /api/groups.
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = p => window.apiFetch(p);
    const fmt = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const I3 = n => `/images/jamoa/v3/${n}.png`;
    const LANG_L = { english: 'Ingliz', german: 'Nemis', korean: 'Koreys', pmt: 'PMT', russian: 'Rus', math: 'Matematika' };
    const ST = [['kutilmoqda', 'pas', "Ro'yxatdan o'tish", '#B45309', 'Pasport va raqam yetishmaydi'], ['otdi', 'wait', 'Tasdiq kutmoqda', '#27519F', 'Qabulxona tekshiruvida'], ['tasdiqlandi', 'debt', 'Qarzdorlar', '#B91C1C', "To'lov olinmagan"], ['bekor', 'cancel', 'Bekor qilganlar', '#4A5873', 'Qaytarish mumkin']];
    const CSS = `<style>
    .v3d{display:grid;gap:16px;align-content:start}
    .v3d h1{margin:0;font-size:24px;color:#16233B}.v3d .s{font-size:13px;color:#4A5873}
    .v3d .chips{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
    .v3d .chip{height:34px;padding:0 14px;border-radius:17px;border:1px solid #C7D3EA;background:rgba(255,255,255,.72);color:#33415C;font:600 13px Inter,sans-serif;cursor:pointer}
    .v3d .chip.on{background:#27519F;border-color:#27519F;color:#fff}
    .v3d .lbl{font-size:12px;font-weight:600;letter-spacing:.6px;text-transform:uppercase;color:#4A5873;margin-right:4px}
    .v3d .stg{display:grid;grid-template-columns:repeat(4,1fr);gap:14px}
    .v3d .st{display:flex;align-items:center;gap:12px;padding:14px 16px;border-radius:18px;border:1px solid rgba(255,255,255,.85);background:rgba(255,255,255,.62);cursor:pointer;text-align:left;font:inherit;color:#16233B}
    .v3d .st.on{background:#fff;box-shadow:0 10px 24px rgba(22,35,59,.12)}
    .v3d .st b{display:block;font:700 26px "Space Grotesk",Inter,sans-serif;line-height:1}
    .v3d .kan{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:16px;align-items:start}
    .v3d .col{display:grid;gap:10px}
    .v3d .card{border-radius:18px;padding:12px;display:grid;gap:8px;background:rgba(255,255,255,.75);border:1px solid rgba(255,255,255,.9);box-shadow:0 6px 18px rgba(22,35,59,.06)}
    .v3d .card b{font-size:14px}.v3d .sub{font-size:12px;color:#4A5873}
    .v3d .act{display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:12px;font-size:12.5px;font-weight:600}
    .v3d .act span{flex:1}
    .v3d .btn{height:32px;padding:0 12px;border-radius:10px;border:0;background:#27519F;color:#fff;font:700 12.5px Inter,sans-serif;cursor:pointer;white-space:nowrap;text-decoration:none;display:inline-flex;align-items:center}
    .v3d .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:12px}
    .v3d input,.v3d select{height:40px;border-radius:12px;border:1px solid #C7D3EA;padding:0 12px;font:inherit;background:#fff}
    </style>`;

    async function tashrif(el) {
        const d = await api('/api/twosix/list');
        const TS = window.MAVR_TWOSIX;
        const S = { cat: '', lang: '', s: '' };
        const draw = () => {
            const t = S.s.trim().toLowerCase();
            const items = (d.items || []).filter(i => (!S.cat || i.category === S.cat) && (!S.lang || (i.language || 'english') === S.lang) && (!t || String(i.name).toLowerCase().includes(t)));
            const by = k => items.filter(i => i.stage === k);
            const langs = [...new Set((d.items || []).map(i => i.language || 'english'))];
            const need = by('kutilmoqda').length + by('tasdiqlandi').length;
            const card = (i, k) => {
                const debt = i.debt; const reg = i.registeredAt ? 'roʻyxat ' + i.registeredAt.slice(8, 10) + '.' + i.registeredAt.slice(5, 7) : '';
                const [txt, c, bg] = k === 'kutilmoqda' ? ['Pasport va raqam kiritilmagan', '#B45309', '#FEF3C7'] : k === 'otdi' ? ['Tasdiq kutilmoqda', '#27519F', '#E6EDF9'] : k === 'tasdiqlandi' ? [debt ? fmt(debt) + ' soʻm qarz' : "To'lov olinmagan", '#B91C1C', '#FEE2E2'] : [(i.cancelReason || i.lastComment) ? 'Sabab: ' + (i.cancelReason || i.lastComment) : 'Sabab yozilmagan', '#4A5873', '#EEF1F6'];
                const cat = (TS.CATEGORIES.find(x => x.id === i.category) || {}).label || '';
                return `<div class="card"><div><b>${esc(i.name)}</b><div class="sub">${esc([cat, LANG_L[i.language] || '', reg].filter(Boolean).join(' · '))}</div></div><div class="act" style="background:${bg};color:${c}"><span>${esc(txt)}</span><button type="button" class="btn" data-open>Ochish</button></div></div>`;
            };
            el.innerHTML = `${CSS}<div class="v3d"><div style="display:flex;align-items:flex-end;gap:16px"><div style="flex:1"><div class="s">Mening oʻquvchilarim</div><h1>Tashrif</h1></div><div style="text-align:right"><b style="font:700 24px 'Space Grotesk',Inter;color:#B91C1C">${need}</b><div class="s">harakat kerak</div></div></div>
              <div class="chips"><input type="search" data-s placeholder="Ism yoki telefon" value="${esc(S.s)}" style="width:260px"><span class="lbl" style="margin-left:8px">Loyiha</span><button class="chip ${!S.cat ? 'on' : ''}" data-c="">Hammasi</button>${TS.CATEGORIES.filter(c => c.id).map(c => `<button class="chip ${S.cat === c.id ? 'on' : ''}" data-c="${c.id}">${esc(c.label)}</button>`).join('')}
              <span class="lbl" style="margin-left:8px">Kurs</span><button class="chip ${!S.lang ? 'on' : ''}" data-l="">Hammasi</button>${langs.map(l => `<button class="chip ${S.lang === l ? 'on' : ''}" data-l="${l}">${esc(LANG_L[l] || l)}</button>`).join('')}</div>
              <div class="stg">${ST.map(([k, ic, l, c, sub]) => `<div class="st"><img src="${I3(ic)}" alt="" width="44" height="44"><div><b style="color:${c}">${by(k).length}</b><div style="font-size:13.5px;font-weight:600">${l}</div><div class="sub">${sub}</div></div></div>`).join('')}</div>
              <div class="kan">${ST.map(([k]) => `<div class="col">${by(k).map(i => card(i, k)).join('') || '<div class="v2-empty">Boʻsh</div>'}</div>`).join('')}</div></div>`;
            el.querySelectorAll('[data-c]').forEach(b => b.onclick = () => { S.cat = b.dataset.c; draw(); });
            el.querySelectorAll('[data-l]').forEach(b => b.onclick = () => { S.lang = b.dataset.l; draw(); });
            let tm; const inp = el.querySelector('[data-s]'); inp.oninput = () => { clearTimeout(tm); tm = setTimeout(() => { S.s = inp.value; draw(); el.querySelector('[data-s]').focus(); }, 350); };
            el.querySelectorAll('[data-open]').forEach(b => b.onclick = () => window.switchTab('twosix'));
        };
        draw();
    }

    const LANGS = [['english', 'Ingliz tili', /ingliz|english|^a-?\d/i], ['german', 'Nemis tili', /nemis|german|deutsch/i], ['korean', 'Koreys tili', /koreys|korean/i], ['pmt', 'PMT', /pmt/i], ['russian', 'Rus tili', /rus/i], ['robot', 'Robototexnika', /robot/i]];
    async function jadval(el) {
        const d = await api('/api/groups');
        const courses = d.settings?.courses || []; const rooms = d.settings?.rooms || [];
        const tName = id => { const s = window.appState || window.state || {}; return (s.hrEmployees || []).find(e => e.id === id)?.name || (s.teachers || []).find(t => t.id === id)?.name || ''; };
        const langOf = g => g.language || (LANGS.find(([, , re]) => re.test(`${g.courseName || ''} ${courses.find(c => c.id === g.courseId)?.name || ''} ${g.name || ''} ${g.level || ''}`)) || ['other'])[0];
        const all = (d.groups || []).filter(g => g.status !== 'finished');
        const S = { lg: '', st: 'all', tc: '' };
        const draw = () => {
            const byL = all.filter(g => !S.lg || langOf(g) === S.lg); const byT = byL.filter(g => !S.tc || g.teacherId === S.tc);
            const list = byT.filter(g => S.st === 'all' || g.status === S.st).sort((a, b) => (a.timeStart || '').localeCompare(b.timeStart || ''));
            const teachers = [...new Set(byL.map(g => g.teacherId).filter(Boolean))];
            const cnt = k => byT.filter(g => k === 'all' || g.status === k).length;
            el.innerHTML = `${CSS}<div class="v3d"><div><div class="s">Guruhlar va davomat</div><h1>Jadval</h1></div>
              <div class="chips"><button class="chip ${!S.lg ? 'on' : ''}" data-lg="">Hammasi</button>${LANGS.filter(([k]) => all.some(g => langOf(g) === k)).map(([k, l]) => `<button class="chip ${S.lg === k ? 'on' : ''}" data-lg="${k}">${l}</button>`).join('')}${all.some(g => langOf(g) === 'other') ? `<button class="chip ${S.lg === 'other' ? 'on' : ''}" data-lg="other">Boshqa</button>` : ''}</div>
              <div class="chips">${[['all', 'Hammasi'], ['active', 'Mavjud'], ['upcoming', 'Ochilayotgan']].map(([k, l]) => `<button class="chip ${S.st === k ? 'on' : ''}" data-st="${k}">${l} · ${cnt(k)}</button>`).join('')}<span class="lbl" style="margin-left:12px">Ustoz</span><select data-tc><option value="">Hamma ustozlar</option>${teachers.map(id => `<option value="${esc(id)}" ${id === S.tc ? 'selected' : ''}>${esc(tName(id) || '—')}</option>`).join('')}</select></div>
              <div class="grid">${list.map(g => { const r = rooms.find(x => x.id === g.roomId); const up = g.status === 'upcoming';
                return `<button type="button" class="card" data-g="${esc(g.id)}" style="text-align:left;cursor:pointer;font:inherit;color:#16233B"><div style="display:flex;justify-content:space-between;gap:8px"><b>${esc(g.name || '—')}</b><span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:8px;color:${up ? '#B45309' : '#15803D'};background:${up ? '#FEF3C7' : '#DCFCE7'}">${up ? 'Ochilmoqda' : 'Mavjud'}</span></div><div class="sub">${esc([g.courseName || courses.find(c => c.id === g.courseId)?.name, tName(g.teacherId)].filter(Boolean).join(' · '))}</div><div class="sub">${esc(g.timeStart || '')} · ${esc(r?.name || 'Xona —')} · <b>${g.counts?.active ?? 0}</b> oʻquvchi</div></button>`; }).join('') || '<div class="v2-empty">Bu filtr boʻyicha guruh yoʻq</div>'}</div></div>`;
            el.querySelectorAll('[data-lg]').forEach(b => b.onclick = () => { S.lg = b.dataset.lg; S.tc = ''; draw(); });
            el.querySelectorAll('[data-st]').forEach(b => b.onclick = () => { S.st = b.dataset.st; draw(); });
            el.querySelector('[data-tc]').onchange = e => { S.tc = e.target.value; draw(); };
            el.querySelectorAll('[data-g]').forEach(b => b.onclick = () => window.switchTab('guruhlar', { groupId: b.dataset.g }));
        };
        draw();
    }
    window.V2V3 = { tashrif, jadval };
})();
