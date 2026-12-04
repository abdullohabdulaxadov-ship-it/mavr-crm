(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentCashView') : root.StudentCashView,
        typeof module === 'object' && module.exports ? require('./studentCashIntent') : root.StudentCashIntent);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        const pageVersion = () => {
            const meta = root.document.querySelector('meta[name="crm-client-version"]');
            return meta ? meta.content || '' : typeof root.crmClientVersion === 'function' ? root.crmClientVersion() : '';
        };
        root.StudentCash = api.createController({ document: root.document, version: pageVersion,
            storage: { getItem: key => root.sessionStorage.getItem(key), setItem: (key, value) => root.sessionStorage.setItem(key, value), removeItem: key => root.sessionStorage.removeItem(key) },
            request: (url, options) => apiFetch(url, options), onSaved: (id, result) => {
                if (typeof root.CustomEvent === 'function') root.dispatchEvent?.(new root.CustomEvent('student-cash-saved',
                    { detail: { studentId: id, leadTransition: result?.leadTransition || null } }));
                if (root.location.pathname === `/students/${encodeURIComponent(id)}`) return root.StudentProfiles.loadProfile(id, new URLSearchParams(root.location.search).get('month') || '');
            } });
        root.addEventListener('pagehide', () => root.StudentCash.clear());
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view, intents) {
    'use strict';
    function createController({ document, version, storage, newKey, request, onSaved = () => {} }) {
        let dialog, studentId, opener, sequence = 0, saving = false, blocked = false, options, store, pending,
            operation = 'payment', pinnedVersion = '';
        const isDebit = () => operation === 'debit';
        const saveLabel = () => isDebit() ? 'Qarzdorlikni saqlash' : 'To‘lovni saqlash';
        const find = selector => dialog.querySelector(selector);
        function close() { if (!saving) dialog.close(); }
        function ensure() {
            if (dialog) return;
            dialog = document.createElement('dialog'); dialog.className = 'sp-quick sr-dialog sc-dialog';
            dialog.setAttribute('aria-labelledby', 'sc-title');
            dialog.innerHTML = '<div class="sp-dialog-head"><h2 id="sc-title">To‘lov qo‘shish</h2><button type="button" class="sp-close" data-sc-close aria-label="To‘lov oynasini yopish">✕</button></div><div data-sc-body></div>';
            document.body.appendChild(dialog); find('[data-sc-close]').onclick = close;
            dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
            dialog.addEventListener('close', () => {
                ++sequence; options = null; pending = null; store = null; find('[data-sc-body]').innerHTML = '';
                const target = opener?.isConnected ? opener : document.querySelector?.('[data-sp-payment]') || document.querySelector?.('[data-sp-heading]');
                target?.focus();
            });
        }
        function showBalance() {
            const selected = options.memberships.find(m => m.memberId === find('[name="memberId"]').value);
            find('[data-sc-balance]').textContent = selected ? view.money(selected.balance.amount) : 'Noma’lum';
        }
        function fields(body) {
            for (const key of ['memberId', 'amount', 'date', isDebit() ? 'reason' : 'note']) find(`[name="${key}"]`).value = String(body[key]);
            if (!isDebit()) { const radio = find(`[name="method"][value="${body.method}"]`); if (radio) radio.checked = true; }
            const ts = find('[name="twoSixActivatedAt"]'); if (ts && body.twoSixActivatedAt) ts.value = body.twoSixActivatedAt;
        }
        function busy(value) {
            find('[data-sc-fields]').disabled = value || !!pending;
            find('[data-sc-submit]').disabled = value || blocked;
            find('[data-sc-close]').disabled = value;
            find('[data-sc-form]').setAttribute('aria-busy', String(value));
        }
        function restorePending() {
            if (!pending) return;
            fields(pending.body); find('[data-sc-fields]').disabled = true;
            find('[data-sc-submit]').textContent = 'Oldingi so‘rovni tekshirish';
            find('[data-sc-status]').textContent = 'Natijasi tasdiqlanmagan so‘rov saqlandi. Qayta urinish ayni kalit bilan tekshiradi; yangi yozuv yaratilmaydi.';
        }
        async function open(id, trigger = document.activeElement, mode = 'payment') {
            if (!view.validId(id) || saving || !['payment', 'debit'].includes(mode)) return;
            ensure(); operation = mode; studentId = id; opener = trigger; options = null; store = null; pending = null; blocked = false;
            find('#sc-title').textContent = isDebit() ? 'Qarzdorlikka kiritish' : 'To‘lov qo‘shish';
            find('[data-sc-close]').setAttribute('aria-label', 'Kassa oynasini yopish');
            find('[data-sc-close]').disabled = false;
            const seq = ++sequence;
            find('[data-sc-body]').innerHTML = '<p role="status" class="sp-loading">To‘lov ma’lumotlari yuklanmoqda…</p>';
            if (!dialog.open) dialog.showModal(); find('[data-sc-close]').focus();
            try { pinnedVersion = typeof version === 'function' ? version() : version; }
            catch { pinnedVersion = ''; }
            if (!/^[a-f0-9]{8}$/.test(pinnedVersion)) { find('[data-sc-body]').innerHTML = '<p role="alert">Sahifa versiyasi aniqlanmadi. Sahifani yangilang; to‘lov yuborilmadi.</p>'; return; }
            try {
                const data = await request(`/api/students/${encodeURIComponent(id)}/payment-options`);
                if (seq !== sequence || !dialog.open) return;
                if (!view.valid(data, id)) throw Error('To‘lov ma’lumotlari mos kelmadi.');
                options = data; store = intents.createStore({ storage, actorId: data.actorId, studentId: id, operation, ...(newKey ? { newKey } : {}) }); pending = store.load();
                const eligible = m => isDebit() ? m.canDebit === true : m.canPay;
                if (!data.memberships.some(eligible) && !pending) { find('[data-sc-body]').innerHTML = '<p role="status">Ushbu amal uchun mos a’zolik topilmadi.</p>'; return; }
                find('[data-sc-body]').innerHTML = view.form(data, pending, operation);
                const first = data.memberships.find(eligible);
                find('[name="memberId"]').value = pending?.body.memberId || first?.memberId || '';
                find('[name="date"]').value = data.today; find(isDebit() ? '[name="reason"]' : '[name="note"]').value = '';
                restorePending(); showBalance();
                find('[name="memberId"]').onchange = showBalance;
                find('[data-sc-form]').onsubmit = event => { event.preventDefault(); submit(); };
                find(pending ? '[data-sc-submit]' : '[name="amount"]').focus();
            } catch (err) {
                if (seq !== sequence || !dialog.open) return;
                find('[data-sc-body]').innerHTML = `<p role="alert">${view.esc(err.message || 'Yuklash bajarilmadi.')}</p>${[401,403].includes(err.status) ? '' : '<button type="button" class="sp-primary" data-sc-reload>Qayta yuklash</button>'}`;
                const reload = find('[data-sc-reload]'); if (reload) reload.onclick = () => open(id, opener, mode);
            }
        }
        // 2+6: "qaysi sanadan faollashdi?" — majburiy, kelajak emas
        function twoSixField() {
            const el = find('[name="twoSixActivatedAt"]');
            if (!el) return {};
            const v = el.value;
            if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw Error('2+6 loyihasida qaysi sanadan faollashdi? Sanani kiriting.');
            if (v > options.today) throw Error('2+6 faollashish sanasi kelajakda boʻlishi mumkin emas.');
            return { twoSixActivatedAt: v };
        }
        async function submit() {
            if (!options || saving || blocked || !store || !dialog.open) return;
            const seq = sequence, id = studentId;
            try {
                if (!pending) {
                    const member = options.memberships.find(m => m.memberId === find('[name="memberId"]').value);
                    const raw = find('[name="amount"]').value.replace(/[ \u00a0\u202f]/g, '');
                    if (!(isDebit() ? member?.canDebit === true : member?.canPay) || !/^[1-9]\d*$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > (isDebit() ? 100000000 : member.maxPaymentAmount)) throw Error('A’zolik va summani tekshiring.');
                    pending = store.begin({ groupId: member.groupId, memberId: member.memberId, amount: Number(raw),
                        date: find('[name="date"]').value, ...(isDebit() ? { reason: find('[name="reason"]').value } : { method: find('[name="method"]:checked')?.value, note: find('[name="note"]').value, ...twoSixField() }) });
                }
            } catch (err) { const alert = find('[data-sc-error]'); alert.hidden = false; alert.textContent = err.message; alert.focus(); return; }
            saving = true; busy(true); find('[data-sc-error]').hidden = true; find('[data-sc-status]').textContent = 'To‘lov tekshirilmoqda…';
            try {
                const response = await request(`/api/students/${encodeURIComponent(id)}/${isDebit() ? 'debits' : 'payments'}`, { method: 'POST',
                    headers: { 'X-Client-Version': pinnedVersion, 'X-Cash-Actor-Id': options.actorId, 'Idempotency-Key': pending.intentKey }, body: JSON.stringify(pending.body) });
                if (seq !== sequence || !dialog.open) return;
                const confirmed = store.complete(response); pending = null; saving = false; find('[data-sc-close]').disabled = false;
                find('[data-sc-body]').innerHTML = `<div role="status"><h3>${isDebit() ? 'Qarzdorlik qayd etildi' : 'To‘lov qayd etildi'}</h3><p>Tranzaksiya: ${view.esc(confirmed.transaction.id)}</p><p>Summa: ${view.esc(view.money(confirmed.transaction.amount))}</p>${isDebit() ? '<p class="sp-muted">Bu yozuv pul tushumi emas.</p>' : `<p class="sp-muted">Chek ID: ${view.esc(confirmed.receiptId)}. Bu markazning nofiskal qaydi.</p>`}<p data-sc-refresh></p></div>`;
                find('[data-sc-close]').focus();
                Promise.resolve().then(() => onSaved(id, confirmed)).catch(() => {
                    if (seq === sequence && dialog.open) find('[data-sc-refresh]').textContent = 'To‘lov saqlandi. Profilni qayta yuklang; to‘lovni takrorlamang.';
                });
            } catch (err) {
                if (seq !== sequence || !dialog.open) return;
                if (err.status === 400) { try { store.releaseInvalid(pending.intentKey, 400); pending = null; } catch {} }
                blocked = [401,403].includes(err.status) || ['CLIENT_OUTDATED','CASH_ACTOR_CHANGED'].includes(err.code);
                const alert = find('[data-sc-error]'); alert.hidden = false; alert.textContent = err.message || 'Natija noma’lum; ayni so‘rovni tekshiring.'; alert.focus();
                restorePending(); busy(false);
                if (!pending) { find('[data-sc-status]').textContent = 'So‘rov rad etildi. Qoralamani tuzating; yozuv saqlanmadi.'; find('[data-sc-submit]').textContent = saveLabel(); }
            } finally { if (seq === sequence) { saving = false; find('[data-sc-close]').disabled = false; } }
        }
        function clear() { ++sequence; saving = false; options = null; pending = null; store = null; if (dialog?.open) dialog.close(); }
        return { open, clear };
    }
    return { createController };
});
