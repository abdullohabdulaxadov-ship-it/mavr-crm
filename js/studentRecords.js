(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentProfileView') : root.StudentProfileView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        // Pin once at page load, never fetch a newer version to bless old JS.
        const version = root.document.querySelector('meta[name="crm-client-version"]')?.content || '';
        root.StudentRecords = api.createController({ document: root.document, version,
            request: (url, options) => apiFetch(url, options), confirmDiscard: message => root.confirm(message),
            onSaved: id => {
                root.dispatchEvent(new CustomEvent('student-record-saved', { detail: { studentId: id } }));
                if (root.location.pathname === `/students/${encodeURIComponent(id)}`)
                    root.StudentProfiles.loadProfile(id, new URLSearchParams(root.location.search).get('month') || '');
            } });
        root.addEventListener('pagehide', () => root.StudentRecords.clear());
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view) {
    'use strict';
    const keys = ['name', 'phone', 'parentPhone'];
    function form(data) {
        return `<form data-sr-form><p class="sp-muted">Talaba ID: ${view.esc(data.id)}</p>
            <label>F.I.Sh.<input name="name" value="${view.esc(data.name)}" maxlength="200" required autocomplete="off"></label>
            <label>Talaba telefoni<input type="tel" name="phone" value="${view.esc(data.phone)}" maxlength="200" autocomplete="off"></label>
            <label>Ota-ona telefoni<input type="tel" name="parentPhone" value="${view.esc(data.parentPhone)}" maxlength="200" autocomplete="off" aria-describedby="sr-parent-help"></label>
            <p id="sr-parent-help" class="sp-warning">Ota-ona raqami o‘zgarsa, eski Telegram ulanishi va taklif havolalari bekor qilinadi. Yangi xabar avtomatik yuborilmaydi.</p>
            <p data-sr-error role="alert" tabindex="-1" hidden></p><p data-sr-status role="status"></p>
            <div class="sr-actions"><button class="sp-primary" type="submit" data-sr-save>Saqlash</button>
            <button class="sp-close" type="button" data-sr-reload>Ma’lumotlarni qayta yuklash</button></div></form>`;
    }
    function createController({ document, version, request, onSaved = () => {}, confirmDiscard = () => false }) {
        let dialog, latest, studentId, opener, sequence = 0, saving = false, blocked = false;
        const find = selector => dialog.querySelector(selector);
        const dirty = () => !!latest && keys.some(key => find(`[name="${key}"]`).value !== latest[key]);
        function close() {
            if (saving || dirty() && !confirmDiscard('Saqlanmagan tahrirlar bor. Bekor qilinsinmi?')) return;
            dialog.close();
        }
        function ensureDialog() {
            if (dialog) return;
            dialog = document.createElement('dialog'); dialog.className = 'sp-quick sr-dialog';
            dialog.setAttribute('aria-labelledby', 'sr-title');
            dialog.innerHTML = '<div class="sp-dialog-head"><h2 id="sr-title">Talabani tahrirlash</h2><button type="button" class="sp-close" data-sr-close aria-label="Tahrirlashni yopish">✕</button></div><div data-sr-body></div>';
            document.body.appendChild(dialog);
            find('[data-sr-close]').onclick = close;
            dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
            dialog.addEventListener('close', () => {
                ++sequence; latest = null; find('[data-sr-body]').innerHTML = '';
                if (opener?.isConnected) opener.focus();
            });
        }
        const valid = data => data?.id === studentId && /^sr1_[a-f0-9]{64}$/.test(data.recordRevision || '') && keys.every(key => typeof data[key] === 'string');
        async function load() {
            const seq = ++sequence; latest = null; blocked = false;
            find('[data-sr-body]').innerHTML = '<p class="sp-loading" role="status">Ma’lumotlar yuklanmoqda…</p>';
            try {
                const data = await request(`/api/students/${encodeURIComponent(studentId)}/records`);
                if (seq !== sequence || !dialog.open) return;
                if (!valid(data)) throw Error('Tahrirlash ma’lumotlari mos kelmadi.');
                latest = data; find('[data-sr-body]').innerHTML = form(data);
                for (const key of keys) find(`[name="${key}"]`).value = data[key];
                find('[data-sr-form]').onsubmit = event => { event.preventDefault(); save(); };
                find('[data-sr-reload]').onclick = () => { if (!saving && (!dirty() || confirmDiscard('Qoralamani bekor qilib, bazadagi ma’lumotlar olinsinmi?'))) load(); };
                find('[name="name"]').focus();
            } catch (err) {
                if (seq !== sequence || !dialog.open) return;
                find('[data-sr-body]').innerHTML = `<p role="alert">${view.esc(err.message)}</p>${err.status === 401 ? '<a href="/login.html">Qayta kirish</a>' : '<button type="button" class="sp-primary" data-sr-retry>Qayta urinish</button>'}`;
                const retry = find('[data-sr-retry]'); if (retry) retry.onclick = load;
            }
        }
        async function save() {
            if (!latest || saving || blocked || !dialog.open) return;
            const fields = {};
            for (const key of keys) if (find(`[name="${key}"]`).value !== latest[key]) fields[key] = find(`[name="${key}"]`).value;
            if (!Object.keys(fields).length) { find('[data-sr-status]').textContent = 'O‘zgarish yo‘q.'; return; }
            saving = true;
            const seq = sequence, id = studentId;
            const busy = value => {
                find('[data-sr-save]').disabled = value || blocked;
                find('[data-sr-reload]').disabled = value;
                find('[data-sr-close]').disabled = value;
                for (const key of keys) find(`[name="${key}"]`).disabled = value;
                find('[data-sr-form]').setAttribute('aria-busy', String(value));
            };
            busy(true); find('[data-sr-error]').hidden = true;
            find('[data-sr-status]').textContent = 'Saqlanmoqda…';
            try {
                const result = await request(`/api/students/${encodeURIComponent(id)}`, { method: 'PATCH',
                    headers: { 'X-Client-Version': version }, body: JSON.stringify({ expectedRevision: latest.recordRevision, fields }) });
                if (seq !== sequence || !dialog.open) return;
                if (!valid(result)) throw Error('Saqlash javobi mos kelmadi. Natijani qayta yuklab tekshiring.');
                saving = false; busy(false); latest = null; dialog.close(); onSaved(id);
            } catch (err) {
                if (seq !== sequence || !dialog.open) return;
                blocked = err.status === 409 || err.status === 401 || err.status === 403;
                const alert = find('[data-sr-error]'); alert.textContent = err.message || 'Saqlash bajarilmadi. Qoralama saqlandi.';
                alert.hidden = false; alert.focus(); find('[data-sr-status]').textContent = 'Qoralama o‘zgartirilmagan; avtomatik qayta saqlanmaydi.';
                busy(false);
                if (err.code === 'CLIENT_OUTDATED') find('[data-sr-reload]').disabled = true;
            } finally { if (seq === sequence) saving = false; }
        }
        function open(id, trigger = document.activeElement) {
            if (!/^[A-Za-z0-9_-]{1,100}$/.test(id) || saving || dirty() && !confirmDiscard('Saqlanmagan tahrirlar bekor qilinsinmi?')) return;
            ensureDialog(); studentId = id; opener = trigger; latest = null;
            if (!dialog.open) dialog.showModal(); find('[data-sr-close]').disabled = false; find('[data-sr-close]').focus();
            if (!/^[a-f0-9]{8}$/.test(version)) {
                ++sequence; find('[data-sr-body]').innerHTML = '<p role="alert">Sahifa versiyasi aniqlanmadi. Tahrirlash uchun sahifani yangilang.</p>'; return;
            }
            load();
        }
        function clear() { ++sequence; saving = false; latest = null; if (dialog?.open) dialog.close(); }
        return { open, clear };
    }
    return { form, createController };
});
