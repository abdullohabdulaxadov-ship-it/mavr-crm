// Mavr CRM V2 — Akademik bo'lim (desktop): D-A2 Ustozlar reytingi, D-A5 Dars kartasi, D-T2 Davomat umumiy ko'rinishi.
// Markup kanvasdan (.dc.html), ma'lumot — mavjud API va eski hisob (reyting formulasi app.js renderTpRating'da qoladi).
// API'si yo'q joylar (dars so'zlari, ilova statistikasi, guruhning joriy darsi) — kanvas tuzilmasi + «—».
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const ops = () => window.V2Ops;
    const IMG = 'images/v2/';
    const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const cap = s => s ? s[0].toUpperCase() + s.slice(1) : s;
    const ym = () => { const d = window.tkDate(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`; };
    const shiftYm = (m, k) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + k, 1)); return d.toISOString().slice(0, 7); };
    const role = () => String(window.getRealRole?.() || window.getCurrentUser?.()?.role || '').toLowerCase();
    const chev = '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';
    const TAB_ST = on => `height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; ${on ? 'font-weight: 700; background: #16233B; color: #FFFFFF' : 'font-weight: 500; color: #33415C'}`;
    const seg = (items, on, attr) => `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${items.map(([v, l]) => `<a href="#" role="tab" ${attr}="${esc(v)}" aria-selected="${v === on}" style="${TAB_ST(v === on)}">${esc(l)}</a>`).join('')}</div>`;
    const TABS = [['Sinov darslari', 'teachers-section', { teachersSection: 'trial' }], ["Yordamchi mashg'ulotlari", 'assistant-sessions', {}], ['Ustozlar reytingi', 'teachers-section', { teachersSection: 'rating' }], ['Darslik', 'teachers-section', { teachersSection: 'textbook' }]];
    const acadTabs = on => seg(TABS.map((t, i) => [String(i), t[0]]), String(on), 'data-acad');
    const bindAcad = el => el.querySelectorAll('[data-acad]').forEach(a => a.onclick = e => { e.preventDefault(); const t = TABS[a.dataset.acad]; window.switchTab(t[1], { ...t[2] }); });
    const th = (t, a = 'left') => `<th scope="col" style="padding: 12px 14px; text-align: ${a}; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
    const td = (v, a = 'left') => `<td style="padding: 8px 14px; text-align: ${a}">${v}</td>`;
    const sect = (t, body, extra = '') => `<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${t}</h2>${extra}</div>${body}</section>`;
    const kv = (l, v) => `<div style="display: flex; justify-content: space-between; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07); font-size: 13.5px"><span>${l}</span><b>${v}</b></div>`;
    const tag = (t, bg, c) => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; background: ${bg}; color: ${c}; white-space: nowrap">${esc(t)}</span>`;
    const root = () => ops()?.takeRoot('tab-teachers-section');
    let GROUPS = null;
    const groups = async () => { if (GROUPS && Date.now() - GROUPS.t < 60000) return GROUPS.v; const r = await api('/api/groups').catch(() => null); const v = (r?.groups || r || []).filter(g => !g.archived && g.status !== 'archived'); GROUPS = { t: Date.now(), v }; return v; };

    // ── D-A2: Ustozlar reytingi — hisob (davomat %, o'rtacha baho, ilovadagi baho, tartib) app.js'dan keladi ──
    async function rating(stats) {
        const el = root(); if (!el) return;
        shell().setTitle("Akademik bo'lim", "Ustozlar: o'quvchilar, davomat, baholar va ilovadagi bahosi");
        el.innerHTML = `${role() === 'teacher' ? '' : acadTabs(2)}<section class="g" style="border-radius: 24px; padding: 4px 6px; "><table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th('Ustoz')}${th('Guruhlar')}${th("O'quvchilar", 'right')}${th('Davomat', 'right')}${th("O'rt. baho", 'right')}${th('Ilovadagi baho', 'right')}</tr></thead><tbody><tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px"><td colspan="6" style="padding: 8px 14px; color: #4A5873">Yuklanmoqda…</td></tr></tbody></table></section>`;
        bindAcad(el);
        const gs = await groups(); if (!el.isConnected) return;
        // PMT 1, PMT 2, … → «PMT 1–5» (ketma-ket raqamlar qisqartiriladi)
        const glist = id => { const mine = gs.filter(g => g.teacherId === id || g.secondTeacherId === id).map(g => String(g.name || '')).filter(Boolean);
            const pmt = mine.map(n => /^PMT\s*(\d+)$/i.exec(n)).filter(Boolean).map(m => Number(m[1])).sort((a, b) => a - b);
            const rest = mine.filter(n => !/^PMT\s*\d+$/i.test(n)).sort((a, b) => a.localeCompare(b, 'uz', { numeric: true }));
            const runs = []; pmt.forEach(n => { const r = runs[runs.length - 1]; if (r && n === r[1] + 1) r[1] = n; else runs.push([n, n]); });
            return [...rest, ...runs.map(([a, b]) => a === b ? `PMT ${a}` : `PMT ${a}–${b}`)].join(', ') || '—'; };
        // O'quvchilar — guruhlardagi faol a'zolar (Jamoa J-AcadRating bilan bir manba)
        const stuN = id => { const mine = gs.filter(g => g.teacherId === id); return mine.length ? mine.reduce((a, g) => a + (g.counts?.active || 0), 0) : null; };
        const star = r => r == null ? '—' : tag(`${r.toFixed(1)} ★`, 'rgba(194,65,12,0.10)', '#9A3412');
        el.querySelector('tbody').innerHTML = stats.map(s => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${td(`<div style="display: flex; gap: 10px; align-items: center">${shell().avatar(s.t.name, 30, { id: s.t.id })}<b>${esc(s.t.name || '—')}</b></div>`)}${td(esc(glist(s.t.id)))}${td(stuN(s.t.id) ?? s.students, 'right')}${td(s.recorded ? `${s.attRate}%` : '—', 'right')}${td(Number(s.avgGrade) > 0 ? s.avgGrade : '—', 'right')}${td(star(s.studentRating), 'right')}</tr>`).join('')
            || `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px"><td colspan="6" style="padding: 8px 14px; color: #4A5873">O'qituvchilar yo'q</td></tr>`;
    }

    // ── D-A5: Dars kartasi (Darslik → dars bosilganda) ──
    async function lesson(id) {
        const el = root(); if (!el) return;
        let d; try { d = await api('/api/v2/textbook/en-part1'); } catch (e) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(e.message)}</div>`; return; }
        const L = d.lessons || []; const x = L.find(l => l.id === id) || L[0]; if (!x) return;
        shell().setTitle(`${x.id} · ${x.title}`, `${x.grammar || x.note || '—'} · ${d.minutes || 90} daqiqa · kitob va Student App`);
        const btnG = (t, attr = '') => `<button type="button" class="g" ${attr} style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">${t}</button>`;
        const words = (x.words && x.words.length ? x.words : Array.from({ length: 6 }, () => null)).map(w => `<tr><td style="padding: 8px; border-top: 1px solid rgba(22,35,59,0.07)">${esc(w?.en || '—')}</td><td style="padding: 8px; border-top: 1px solid rgba(22,35,59,0.07); color: #4A5873">${esc(w?.uz || '—')}</td></tr>`).join('');
        const EX = [['1-mashq · Vocabulary', 'kitob'], ['2-mashq · Grammar', 'appda tekshiriladi'], ['3-mashq · Listening · QR', 'audio'], ['4-mashq · Speaking', 'juftlikda'], ['5-mashq · Writing', 'kitob']];
        el.innerHTML = `<div style="display: flex; gap: 8px">${btnG('← Darslik', 'id="a5Back"')}<button type="button" class="g" style="position: relative; height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${esc(x.id)}${chev}<select id="a5Pick" aria-label="Dars" style="position: absolute; inset: 0; opacity: 0; cursor: pointer">${L.map(l => `<option value="${esc(l.id)}" ${l.id === x.id ? 'selected' : ''}>${esc(l.id)} · ${esc(l.title)}</option>`).join('')}</select></button><span style="flex: 1"></span>${btnG('Slayd (ustoz)', 'id="a5Slide"')}<button type="button" id="a5Cur" style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28)"><svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5L20 7"/></svg>Guruhga joriy dars qilish</button></div>
<div style="display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 14px">${sect('New words', `<table style="width: 100%; border-collapse: collapse; font-size: 13.5px">${words}</table>`, '<span style="font-size: 12px; color: #4A5873">EN / UZ · ilovada SRS</span>')}${sect('Mashqlar', EX.map(([a, b]) => kv(a, b)).join(''))}${sect('Student App', kv('Uy vazifasi', '—') + kv('Bajarganlar', '—') + kv('Oʻrtacha ball', '—') + kv('Oʻyinlar', '—'))}</div>
${sect('Shu darsdagi guruhlar', `<div style="display: flex; align-items: center; gap: 12px; padding: 10px 0; border-top: 1px solid rgba(22,35,59,0.07)"><b style="flex: 1">—</b><span style="font-size: 13px; color: #4A5873">Guruhning joriy darsi hali belgilanmagan</span></div>`)}`;
        el.querySelector('#a5Back').onclick = () => ops().textbook();
        el.querySelector('#a5Pick').onchange = e => lesson(e.target.value);
        const soon = () => window.showMiniToast?.("Guruhning joriy darsi hali CRM'da saqlanmaydi — tez orada", 3500);
        el.querySelector('#a5Cur').onclick = soon; el.querySelector('#a5Slide').onclick = () => window.showMiniToast?.('Slayd hali yuklanmagan', 3000);
    }

    // ── D-T2: Davomat · umumiy ko'rinish (rahbariyat, akademik bo'lim, ROP) ──
    const OV = { view: 'groups', month: '', teacher: '' };
    async function overview() {
        const el = root(); if (!el) return;
        shell().setTitle('Davomat', "Guruhlar × haftalar — rahbariyat, akademik bo'lim, ROP uchun");
        const cur = ym(); const prev = shiftYm(cur, -1); if (![prev, cur].includes(OV.month)) OV.month = cur;
        const d = await api('/api/v2/attendance-overview?month=' + OV.month).catch(e => ({ error: e.message }));
        if (!el.isConnected) return;
        if (d.error) { el.innerHTML = `<div class="g v2-placeholder"><b>—</b>${esc(d.error)}</div>`; return; }
        const arr = k => { try { const SK = typeof STORAGE_KEYS !== 'undefined' ? STORAGE_KEYS : window.STORAGE_KEYS; const v = window.getItem(SK[k], []); return Array.isArray(v) ? v : (v?.items || []); } catch { return []; } };
        const emps = [...arr('hrEmployees'), ...arr('teachers')];
        const tName = id => String(emps.find(e => e.id === id)?.name || '').split(' ')[0] || '—';
        const col = p => p == null ? 'rgba(22,35,59,0.05)' : p >= 90 ? '#15803D' : p >= 85 ? '#3E7BDB' : p >= 80 ? '#F59E0B' : '#DC2626';
        const cell = p => `<span style="height: 34px; border-radius: 10px; background: ${col(p)}; color: #FFFFFF; font-size: 12px; font-weight: 700; display: flex; align-items: center; justify-content: center">${p == null ? '' : p + '%'}</span>`;
        const GRID = 'display: grid; grid-template-columns: 170px repeat(6,1fr) 70px; gap: 6px';
        const pad6 = w => Array.from({ length: 6 }, (_, i) => w[i] ?? null);
        let rows = d.rows.filter(r => !OV.teacher || r.teacherId === OV.teacher);
        if (OV.view === 'teachers') {
            const by = new Map(); rows.forEach(r => { const k = r.teacherId || ''; (by.get(k) || by.set(k, []).get(k)).push(r); });
            rows = [...by].map(([tid, rs]) => { const mk = rs.reduce((a, r) => a + r.marked, 0);
                const wavg = i => { const xs = rs.filter(r => r.weeks[i] != null); return xs.length ? Math.round(xs.reduce((a, r) => a + r.weeks[i], 0) / xs.length) : null; };
                return { name: tName(tid), sub: `${rs.length} guruh`, weeks: Array.from({ length: d.weeks }, (_, i) => wavg(i)), avg: mk ? Math.round(rs.reduce((a, r) => a + (r.avg ?? 0) * r.marked, 0) / mk) : null }; });
        } else rows = rows.map(r => ({ name: r.name, sub: tName(r.teacherId), weeks: r.weeks, avg: r.avg }));
        const head = `<div style="${GRID}; font-size: 12px; color: #4A5873"><span></span>${[1, 2, 3, 4, 5, 6].map(i => `<span style="text-align: center">${i}-hafta</span>`).join('')}<span style="text-align: right">O'rt.</span></div>`;
        const line = r => `<div style="${GRID}; align-items: center"><div style="display: flex; gap: 8px; align-items: center; min-width: 0"><b>${esc(r.name)}</b><span style="font-size: 12px; color: #4A5873; white-space: nowrap; overflow: hidden; text-overflow: ellipsis">${esc(r.sub)}</span></div>${pad6(r.weeks).map(cell).join('')}<b style="text-align: right">${r.avg == null ? '—' : r.avg + '%'}</b></div>`;
        const risk = d.students.filter(s => s.pct < 80).sort((a, b) => a.pct - b.pct);
        const body = OV.view === 'risk'
            ? `<table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${th("O'quvchi")}${th('Davomat', 'right')}${th('Sababsiz', 'right')}</tr></thead><tbody>${risk.map(s => `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${td(`<b>${esc(s.name)}</b>`)}${td(`<b style="color: #B42318">${s.pct}%</b>`, 'right')}${td(s.unexcused, 'right')}</tr>`).join('') || `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px"><td colspan="3" style="padding: 8px 14px; color: #4A5873">Xavf ostida oʻquvchi yoʻq</td></tr>`}</tbody></table>`
            : `<div style="display: grid; gap: 8px">${head}${rows.map(line).join('') || `<div style="font-size: 13.5px; color: #4A5873">—</div>`}</div>`;
        const kp = (l, v, s, c, img, dl) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="${IMG}${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: -${dl}s">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${l}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${v}</span><span style="font-size: 12.5px; color: ${c}; font-weight: 600">${s}</span></div>`;
        const tIds = [...new Set(d.rows.map(r => r.teacherId).filter(Boolean))];
        el.innerHTML = `<div style="display: flex; gap: 8px">${seg([['groups', 'Guruhlar'], ['teachers', 'Ustozlar'], ['risk', "O'quvchilar (xavf)"]], OV.view, 'data-ov')}${seg([[prev, cap(MONTHS[Number(prev.slice(5)) - 1])], [cur, cap(MONTHS[Number(cur.slice(5)) - 1])]], OV.month, 'data-om')}<button type="button" class="g" style="position: relative; height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${esc(OV.teacher ? tName(OV.teacher) : 'Ustoz')}${chev}<select id="ovT" aria-label="Ustoz" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"><option value="">Ustoz: hammasi</option>${tIds.map(id => `<option value="${esc(id)}" ${id === OV.teacher ? 'selected' : ''}>${esc(emps.find(e => e.id === id)?.name || id)}</option>`).join('')}</select></button><span style="margin-left: auto"></span><button type="button" id="ovX" class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h9l4 4v14H6z"/><path d="M9 11l5 6M14 11l-5 6"/></svg>Excel</button></div>
<div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kp("O'rtacha davomat", d.avg == null ? '—' : d.avg + '%', 'barcha guruhlar', '#27519F', 'calendar.png', 1)}${kp('Belgilanmagan darslar', d.unmarked == null ? '—' : d.unmarked, 'bugun', '#9A3412', 'calendar.png', 2)}${kp('Xavf: &lt;80%', d.risk, "o'quvchi", '#B42318')}${kp("2+6 subsidiya ta'siri", '—', `sababsiz darslar: ${d.unexcused}`, '#27519F', 'coins.png', 4)}</div>
${sect(OV.view === 'risk' ? "O'quvchilar (xavf: &lt;80%)" : 'Haftalik davomat', body, OV.view === 'risk' ? '' : '<div style="display: flex; gap: 10px; font-size: 12px"><span style="color: #15803D">■ 90%+</span><span style="color: #3E7BDB">■ 85–89</span><span style="color: #B45309">■ 80–84</span><span style="color: #DC2626">■ &lt;80</span></div>')}
<a href="#" id="ovOld" style="font-size: 13px; font-weight: 600; align-self: flex-start">Eski ko'rinish (oylik davomat, namuna o'quvchi)</a>`;
        el.querySelectorAll('[data-ov]').forEach(a => a.onclick = e => { e.preventDefault(); OV.view = a.dataset.ov; overview(); });
        el.querySelectorAll('[data-om]').forEach(a => a.onclick = e => { e.preventDefault(); OV.month = a.dataset.om; overview(); });
        el.querySelector('#ovT').onchange = e => { OV.teacher = e.target.value; overview(); };
        el.querySelector('#ovX').onclick = () => {
            const head2 = ['Guruh', 'Ustoz', ...Array.from({ length: d.weeks }, (_, i) => `${i + 1}-hafta`), "O'rtacha"];
            const lines = d.rows.map(r => [r.name, emps.find(e => e.id === r.teacherId)?.name || '', ...r.weeks.map(w => w == null ? '' : w + '%'), r.avg == null ? '' : r.avg + '%']);
            const s = [head2.join(';'), ...lines.map(l => l.map(v => `"${String(v).replace(/"/g, '""')}"`).join(';'))].join('\n');
            const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + s], { type: 'text/csv' })); a.download = `davomat-${OV.month}.csv`; a.click();
        };
        el.querySelector('#ovOld').onclick = e => { e.preventDefault(); window.__v2attOld = true; try { window.switchTab('teachers-section', { teachersSection: 'attendance' }); } finally { window.__v2attOld = false; } };
    }

    window.V2Acad = { rating, lesson, overview };
})();
