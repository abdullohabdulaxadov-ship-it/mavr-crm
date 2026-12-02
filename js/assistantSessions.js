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
            else if (!state.config.assistants.some(a => a.id === state.assistantId)) state.assistantId = '';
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

    function render() {
        const root = document.getElementById('assistantSessionsRoot');
        const c = state.config;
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
        root.querySelector('#asAssistantPick')?.addEventListener('change', e => { state.assistantId = e.target.value; load(); });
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
