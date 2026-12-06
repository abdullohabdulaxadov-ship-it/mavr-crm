// D-H2c: HR → Davomat → «Tashqarida / javob so'raganlar». Ish safari (sotuv/ROP), javob so'ragan, ruxsatsiz kelmagan.
// Avtomatik tasdiqlanadi; admin/boshqaruvchi/HR: tasdiqlash · bekor qilish · jarima · vaqtni o'zgartirish (server audit yozadi).
(function () {
    'use strict';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const KIND = { trip: ['Ish safari', '#7C3AED', 'rgba(124,58,237,0.12)'], trip_check: ['Safar · tekshiruv', '#7C3AED', 'rgba(124,58,237,0.12)'],
        trip_return: ['Ofisga qaytdi', '#15803D', 'rgba(21,128,61,0.12)'], leave_claimed: ['Javob so‘ragan', '#27519F', 'rgba(39,81,159,0.12)'],
        absent_unexcused: ['Ruxsatsiz kelmadi', '#DC2626', 'rgba(220,38,38,0.10)'] };
    const STATE = { auto: 'Avto-tasdiq', approved: 'Tasdiqlandi', rejected: 'Bekor qilindi', penalized: 'Jarima yozildi' };
    const B = (a, label, c, bg) => `<button type="button" data-a="${a}" style="height:32px;padding:0 10px;border-radius:10px;border:0;background:${bg};color:${c};font-weight:700;font-size:12.5px;cursor:pointer">${label}</button>`;
    const blobs = new Map();
    async function img(url) {
        if (!url) return '';
        if (blobs.has(url)) return blobs.get(url);
        try { const b = await window.apiFetch(url, { responseType: 'blob' }); const u = URL.createObjectURL(b); blobs.set(url, u); return u; } catch { return ''; }
    }
    async function render(host, date) {
        let box = host.querySelector('#faceOutside');
        if (!box) { box = document.createElement('section'); box.id = 'faceOutside'; box.style.cssText = 'margin-top:16px;border-radius:22px;padding:16px 18px;background:rgba(255,255,255,0.62);border:1px solid rgba(255,255,255,0.85);box-shadow:0 10px 30px rgba(22,35,59,0.08);font-family:Inter,system-ui,sans-serif;color:#16233B'; host.appendChild(box); }
        let items;
        try { items = (await window.apiFetch('/api/face-attendance/outside?date=' + encodeURIComponent(date))).items || []; }
        catch (e) { box.remove(); return; } // ruxsat yo'q (403) — bo'lim ko'rinmaydi
        const main = items.filter(x => x.kind !== 'trip_check');
        box.innerHTML = `<h2 style="margin:0 0 2px;font:700 18px 'Space Grotesk',Inter,sans-serif">Tashqarida / javob so‘raganlar</h2>
          <div style="font-size:13px;color:#4B5870;margin-bottom:8px">Avtomatik tasdiqlanadi · rahbariyat o‘zgartira oladi · har amal jurnalga yoziladi</div>
          ${main.length ? `<table style="width:100%;border-collapse:collapse;font-size:13.5px"><thead><tr style="text-align:left;color:#4B5870;font-size:11.5px;text-transform:uppercase"><th style="padding:8px">Xodim · rasm</th><th>Holat</th><th>Izoh</th><th>GPS</th><th>Vaqtlar</th><th>Qaror</th><th>Amallar</th></tr></thead><tbody>${main.map(x => {
            const k = KIND[x.kind] || [x.kind, '#4B5870', 'rgba(22,35,59,0.07)'];
            const checks = items.filter(c => c.kind === 'trip_check' && c.employeeId === x.employeeId).map(c => `${esc(c.time)}${c.distance != null ? ` (${esc(c.distance)} m)` : ''}`);
            const acts = x.state === 'rejected' ? '' : [B('approve', 'Tasdiqlash', '#15803D', 'rgba(21,128,61,0.12)'), B('reject', 'Bekor', '#DC2626', 'rgba(220,38,38,0.10)'), B('penalty', 'Jarima', '#B45309', 'rgba(180,83,9,0.12)'), x.markId ? B('retime', 'Vaqt', '#16233B', 'rgba(22,35,59,0.07)') : ''].join(' ');
            return `<tr data-id="${esc(x.id)}" style="border-top:1px solid rgba(22,35,59,0.07)"><td style="padding:10px 8px"><div style="display:flex;gap:10px;align-items:center"><img data-src="${esc(x.photoUrl || x.faceUrl)}" alt="" style="width:52px;height:52px;border-radius:12px;object-fit:cover;background:rgba(22,35,59,0.07);cursor:zoom-in"><div><b>${esc(x.name)}</b><div style="font-size:12px;color:#4B5870">${esc(x.role)}</div></div></div></td>
              <td><span style="font-size:12px;font-weight:700;padding:4px 9px;border-radius:8px;background:${k[2]};color:${k[1]}">${esc(k[0])}</span></td>
              <td style="max-width:240px">${esc(x.note || '—')}</td>
              <td>${x.map ? `<a href="${esc(x.map)}" target="_blank" rel="noopener">Xaritada ↗</a>${x.accuracy ? `<div style="font-size:11.5px;color:#4B5870">±${esc(x.accuracy)} m</div>` : ''}` : '—'}</td>
              <td style="font-variant-numeric:tabular-nums">${esc(x.time)}${x.markTime && x.markTime !== x.time ? ` · Keldim ${esc(x.markTime)}` : ''}${checks.length ? `<div style="font-size:11.5px;color:#4B5870">tekshiruv: ${checks.join(', ')}</div>` : ''}</td>
              <td>${esc(STATE[x.state] || x.state)}${x.reviewedBy ? `<div style="font-size:11.5px;color:#4B5870">${esc(x.reviewedBy)}${x.reviewNote ? ` · ${esc(x.reviewNote)}` : ''}</div>` : ''}</td>
              <td><div style="display:flex;gap:6px;flex-wrap:wrap">${acts}</div></td></tr>`;
        }).join('')}</tbody></table>` : '<div style="padding:12px 0;color:#4B5870;font-size:13px">Bu kunda tashqaridagi xodim yo‘q</div>'}`;
        box.querySelectorAll('img[data-src]').forEach(async im => { const u = await img(im.dataset.src); if (u) { im.src = u; im.onclick = () => window.open(u, '_blank'); } });
        box.querySelectorAll('button[data-a]').forEach(b => b.onclick = async () => {
            const id = b.closest('tr').dataset.id, a = b.dataset.a, body = { action: a };
            if (a === 'penalty') { const v = prompt('Jarima summasi (so‘m):', '50000'); if (!v) return; body.amount = Number(String(v).replace(/\D/g, '')); }
            if (a === 'retime') { const v = prompt('Keldim vaqti (SS:DD):', ''); if (!v) return; body.time = v.trim(); }
            if (a === 'reject' && !confirm('Bekor qilinsinmi? Safar bo‘lsa — Keldim belgisi o‘chadi, kun «kelmadi» bo‘ladi.')) return;
            const n = a === 'approve' ? '' : prompt('Izoh (ixtiyoriy):', '') || '';
            body.note = n;
            b.disabled = true;
            try { await window.apiFetch(`/api/face-attendance/outside/${encodeURIComponent(id)}/review`, { method: 'POST', body: JSON.stringify(body) }); render(host, date); }
            catch (e) { b.disabled = false; alert(e.message || 'Xatolik'); }
        });
    }
    window.MavrFaceOutside = { render };
})();
