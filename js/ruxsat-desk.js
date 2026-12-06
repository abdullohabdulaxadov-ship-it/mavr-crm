// D-RuxsatArizalar: HR → Davomat → «Ruxsat arizalari» (admin/boshqaruvchi: Tasdiqlash / Rad etish) va
// «Kelmagan kunlar — jarima va izohlar». Har bir xodimga — «Ruxsat so'rash» (Jamoa App oqimi: kelmaslik / kech qolish).
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const dl = d => { const [, m, x] = String(d).split('-').map(Number); return m ? `${x}-${MON[m - 1]}` : d; };
    const sum = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const pill = (t, c, bg) => `<span style="display:inline-block;font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;background:${bg};color:${c}">${esc(t)}</span>`;
    const ST = { approved: ['Tasdiqlandi', '#15803D', 'rgba(21,128,61,0.10)'], rejected: ['Rad etildi', '#DC2626', 'rgba(220,38,38,0.10)'], expired: ['Vaqtida tasdiqlanmadi', '#DC2626', 'rgba(220,38,38,0.10)'] };
    const AB = { pending: ['Javob kutilmoqda', '#9A3412', 'rgba(194,65,12,0.10)'], excused: ['Ruxsat bergan', '#15803D', 'rgba(21,128,61,0.10)'], penalized: ['Javob so‘ramagan', '#DC2626', 'rgba(220,38,38,0.10)'], auto_penalized: ['Avto · 08:00 gacha javob yo‘q', '#9A3412', 'rgba(194,65,12,0.10)'] };
    const when = p => p.kind === 'late' ? `${dl(p.dates[0])} · ${p.until} gacha` : `${p.dates.map(dl).join(', ')} · ${p.dates.length} kun`;
    const kindPill = p => p.kind === 'late' ? pill('Kech qolish', '#9A3412', 'rgba(194,65,12,0.10)') : pill('Kelmaslik', '#1D3E7D', 'rgba(39,81,159,0.10)');
    const TH = 'padding:6px 10px;text-align:left;color:#4B5870;font-size:12.5px;font-weight:600';
    const TD = 'padding:12px 10px;border-top:1px solid rgba(22,35,59,0.07)';
    const BTN = (a, id, t, c, bg) => `<button type="button" data-${a}="${esc(id)}" style="height:36px;padding:0 12px;border-radius:12px;border:0;font-weight:700;font-size:13px;background:${bg};color:${c};cursor:pointer">${t}</button>`;
    const absPill = x => { const v = AB[x.state] || [x.state, '#4B5870', 'rgba(22,35,59,0.07)']; return pill(v[0] + (x.state === 'penalized' && x.decidedBy ? ` · ${x.decidedBy}` : ''), v[1], v[2]); };
    async function render(host) {
        let box = host.querySelector('#ruxsatDesk');
        if (!box) { box = document.createElement('section'); box.id = 'ruxsatDesk'; box.style.cssText = 'margin-top:16px;display:flex;flex-direction:column;gap:16px;font-family:Inter,system-ui,sans-serif;color:#16233B'; host.appendChild(box); }
        let me, a = null;
        try { me = await window.apiFetch('/api/ruxsat/me'); } catch { box.remove(); return; }
        if (me.canApprove) { try { a = await window.apiFetch('/api/ruxsat/admin'); } catch { a = null; } }
        const card = inner => `<div style="background:#fff;border-radius:22px;padding:20px 22px">${inner}</div>`;
        const ask = me.linked ? card(`<div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap"><div style="flex:1;min-width:240px"><h2 style="margin:0;font:700 18px 'Space Grotesk',Inter,sans-serif">Ruxsat so‘rash</h2><div style="font-size:13px;color:#4B5870">Ishga kelmaslik (kamida 1 kun oldin, 1–3 kun) yoki kech qolish (ish boshlanishidan 1 soat oldin). Faqat admin yoki boshqaruvchi tasdiqlaydi.</div></div><a href="/jamoa#/ruxsat" target="_blank" rel="noopener" style="height:42px;padding:0 16px;border-radius:14px;background:#27519F;color:#fff;font-weight:700;font-size:14px;display:inline-flex;align-items:center;text-decoration:none">Ruxsat so‘rash</a></div>`) : '';
        let adm = '';
        if (a) {
            const rows = [...a.pending, ...a.recent.slice(0, 15)].map(p => `<tr><td style="${TD};font-weight:700">${esc(p.name)}</td><td style="${TD}">${kindPill(p)}</td><td style="${TD}">${esc(when(p))}</td><td style="${TD};color:#33415C">${esc(p.reason)}</td><td style="${TD};text-align:right;white-space:nowrap">${p.status === 'pending' ? BTN('ok', p.id, 'Tasdiqlash', '#fff', '#27519F') + ' ' + BTN('no', p.id, 'Rad etish', '#DC2626', 'rgba(220,38,38,0.10)') : pill(...(ST[p.status] || [p.status, '#4B5870', 'rgba(22,35,59,0.07)']))}</td></tr>`).join('');
            const abs = a.absences.map(x => `<tr><td style="${TD};font-weight:700">${esc(x.name)}</td><td style="${TD}">${esc(dl(x.date))}</td><td style="${TD}">${absPill(x)}</td><td style="${TD};font-weight:700">${x.amount && x.penaltyActive ? sum(x.amount) : '—'}</td><td style="${TD};color:${x.explanation ? '#33415C' : '#4B5870'}">${x.explanation ? `«${esc(x.explanation)}»` : (x.state === 'excused' ? 'so‘ralmaydi' : x.state === 'pending' ? '—' : 'Izoh kutilmoqda')}</td></tr>`).join('');
            adm = card(`<div style="display:flex;align-items:center;gap:12px;margin-bottom:10px"><h2 style="margin:0;font:700 18px 'Space Grotesk',Inter,sans-serif">Ruxsat arizalari</h2>${pill(`Kutilayotgan arizalar · ${a.pending.length}`, '#9A3412', 'rgba(194,65,12,0.10)')}</div>
              ${rows ? `<table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr><th style="${TH}">Xodim</th><th style="${TH}">Tur</th><th style="${TH}">Sana / vaqt</th><th style="${TH}">Sabab</th><th style="${TH};text-align:right">Amal</th></tr></thead><tbody>${rows}</tbody></table>` : '<div style="font-size:13.5px;color:#4B5870">Arizalar yo‘q</div>'}`)
              + card(`<h2 style="margin:0 0 10px;font:700 18px 'Space Grotesk',Inter,sans-serif">Kelmagan kunlar — jarima va izohlar</h2>
              ${abs ? `<table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr><th style="${TH}">Xodim</th><th style="${TH}">Sana</th><th style="${TH}">Qaror</th><th style="${TH}">Jarima</th><th style="${TH}">Xodim izohi</th></tr></thead><tbody>${abs}</tbody></table>` : '<div style="font-size:13.5px;color:#4B5870">Bu oyda yozuv yo‘q</div>'}`);
        }
        box.innerHTML = ask + adm;
        box.querySelectorAll('[data-ok],[data-no]').forEach(b => b.onclick = async () => {
            b.disabled = true;
            try { await window.apiFetch(`/api/ruxsat/permits/${encodeURIComponent(b.dataset.ok || b.dataset.no)}/decide`, { method: 'POST', body: JSON.stringify({ action: b.dataset.ok ? 'approve' : 'reject' }) }); render(host); }
            catch (e) { b.disabled = false; alert(e.message || 'Xatolik'); }
        });
    }
    window.MavrRuxsatDesk = { render };
})();
