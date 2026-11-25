(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentReceiptsView') : root.StudentReceiptsView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentReceipts = api.createController({ document: root.document,
        version: root.document.querySelector('meta[name="crm-client-version"]')?.content || '',
        request: (url, options = {}) => apiFetch(url, { timeout: 15000, ...options }) });
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view) {
    'use strict';
    const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
    const receiptIdOK = id => typeof id === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id);
    function createController({ document, request, version = '', newKey = () => globalThis.crypto.randomUUID(),
        savePdf = (blob, filename) => {
        const browserURL = document.defaultView?.URL || URL;
        const objectURL = browserURL.createObjectURL(blob);
        try {
            const link = document.createElement('a');
            link.href = objectURL; link.download = filename;
            document.body.appendChild(link); link.click(); link.remove();
        } finally { setTimeout(() => browserURL.revokeObjectURL(objectURL), 60000); }
    } }) {
        let dialog, opener, studentId = '', sequence = 0, items = [], nextBefore = null, pendingReview = null;
        const body = () => dialog.querySelector('[data-src-body]');
        function ensure() {
            if (dialog) return;
            dialog = document.createElement('dialog'); dialog.className = 'sp-quick sr-dialog src-dialog';
            dialog.setAttribute('aria-labelledby', 'src-title');
            dialog.innerHTML = '<div class="sp-dialog-head"><h2 id="src-title">Talaba cheklari</h2><button type="button" class="sp-close" data-src-close aria-label="Chek oynasini yopish">✕</button></div><div data-src-body aria-live="polite"></div>';
            document.body.appendChild(dialog);
            dialog.querySelector('[data-src-close]').onclick = () => dialog.close();
            dialog.addEventListener('close', () => { ++sequence; body().innerHTML = ''; items = []; nextBefore = null;
                if (opener?.isConnected) opener.focus(); });
        }
        function renderList() {
            body().innerHTML = view.list({ items, nextBefore });
            body().querySelectorAll('[data-src-receipt]').forEach(button => button.onclick = () => openReceipt(button.dataset.srcReceipt));
            const more = body().querySelector('[data-src-more]');
            if (more) more.onclick = () => loadList(more.dataset.srcMore, true);
        }
        async function loadList(before = '', append = false) {
            const seq = ++sequence;
            if (!append) body().innerHTML = '<p role="status">Cheklar yuklanmoqda…</p>';
            else {
                const more = body().querySelector('[data-src-more]'); if (more) more.disabled = true;
            }
            try {
                const url = `/api/students/${encodeURIComponent(studentId)}/receipts?limit=20` + (before ? `&before=${encodeURIComponent(before)}` : '');
                const result = await request(url);
                if (seq !== sequence || !dialog.open) return;
                if (!Array.isArray(result.items) || result.items.some(item => !receiptIdOK(item.id) || item.snapshot?.studentId !== studentId))
                    throw Error('Chek ma’lumotlari mos kelmadi. Qayta urinib ko‘ring.');
                items = append ? [...items, ...result.items] : result.items;
                nextBefore = result.nextBefore || null;
                renderList();
            } catch (error) {
                if (seq !== sequence || !dialog.open) return;
                body().innerHTML = `<p role="alert">${view.esc(error.message || 'Cheklarni yuklab bo‘lmadi.')}</p><button type="button" class="sp-primary" data-src-retry>Qayta urinish</button>`;
                body().querySelector('[data-src-retry]').onclick = () => loadList(before, append);
            }
        }
        async function openReceipt(receiptId) {
            if (!receiptIdOK(receiptId)) return;
            const seq = ++sequence;
            body().innerHTML = '<p role="status">Chek yuklanmoqda…</p>';
            try {
                const receipt = await request(`/api/students/${encodeURIComponent(studentId)}/receipts/${encodeURIComponent(receiptId)}`);
                if (seq !== sequence || !dialog.open) return;
                if (receipt.id !== receiptId || receipt.snapshot?.studentId !== studentId) throw Error('Chek ma’lumotlari mos kelmadi.');
                body().innerHTML = view.details(receipt);
                body().querySelector('[data-src-back]').onclick = renderList;
                body().querySelector('[data-src-print]').onclick = () => print(receipt);
                body().querySelector('[data-src-download]').onclick = () => download(receiptId);
                bindReview(receipt);
            } catch (error) {
                if (seq !== sequence || !dialog.open) return;
                body().innerHTML = `<p role="alert">${view.esc(error.message || 'Chekni ochib bo‘lmadi.')}</p><button type="button" class="sp-primary" data-src-back>Cheklarga qaytish</button>`;
                body().querySelector('[data-src-back]').onclick = renderList;
            }
        }
        function bindReview(receipt) {
            const reveal = body().querySelector('[data-src-review]');
            if (!reveal) return;
            const form = body().querySelector('[data-src-review-form]');
            const note = form.querySelector('[name="reviewNote"]');
            const status = body().querySelector('[data-src-review-status]');
            const pending = pendingReview?.studentId === studentId && pendingReview?.receiptId === receipt.id
                && pendingReview?.actorId === receipt.actorId ? pendingReview : null;
            if (pending) {
                reveal.hidden = true; form.hidden = false; note.value = pending.body.note;
                note.disabled = true; status.textContent = 'Oldingi tekshiruv natijasi noma’lum. Ayni so‘rov bilan qayta tekshiring.';
            }
            reveal.onclick = () => { reveal.hidden = true; form.hidden = false; note.focus(); };
            form.querySelector('[data-src-review-cancel]').onclick = () => {
                if (pendingReview?.studentId === studentId && pendingReview?.receiptId === receipt.id) return;
                form.hidden = true; reveal.hidden = false; reveal.focus();
            };
            form.onsubmit = event => { event.preventDefault(); void submitReview(receipt, form, status); };
        }
        async function submitReview(receipt, form, status) {
            const seq = sequence, actorId = receipt.actorId;
            if (!receiptIdOK(receipt.id) || receipt.snapshot?.studentId !== studentId
                || typeof actorId !== 'string' || !validId(actorId)
                || !/^[a-f0-9]{8}$/.test(version)) {
                status.textContent = 'Sahifa yoki akkaunt versiyasi aniqlanmadi. Sahifani yangilang.'; return;
            }
            const field = form.querySelector('[name="reviewNote"]');
            const note = field.value.trim();
            if (!pendingReview || pendingReview.studentId !== studentId || pendingReview.receiptId !== receipt.id
                || pendingReview.actorId !== actorId) {
                if (note.length < 10 || note.length > 500 || /[\u0000-\u001f\u007f]/.test(note)) {
                    status.textContent = 'Izoh 10–500 belgidan iborat bo‘lishi kerak.'; return;
                }
                pendingReview = { studentId, receiptId: receipt.id, actorId,
                    key: newKey(), body: { expectedState: receipt.deliveryState, note } };
            }
            field.disabled = true;
            const submit = form.querySelector('[data-src-review-submit]');
            submit.disabled = true; status.textContent = 'Tekshiruv qayd etilmoqda…';
            try {
                const saved = await request(`/api/students/${encodeURIComponent(studentId)}/receipts/${encodeURIComponent(receipt.id)}/delivery-review`, {
                    method: 'POST', headers: { 'X-Client-Version': version, 'X-Cash-Actor-Id': actorId,
                        'Idempotency-Key': pendingReview.key }, body: JSON.stringify(pendingReview.body) });
                if (seq !== sequence || !dialog.open) return;
                if (saved.receiptId !== receipt.id || saved.state !== receipt.deliveryState
                    || saved.note !== pendingReview.body.note || !/^[1-9]\d*$/.test(saved.auditId || ''))
                    throw Error('Tekshiruv javobi mos kelmadi. Ayni so‘rovni qayta tekshiring.');
                pendingReview = null;
                await openReceipt(receipt.id);
            } catch (error) {
                if (seq !== sequence || !dialog.open) return;
                status.textContent = error.message || 'Tekshiruv natijasi noma’lum. Ayni so‘rovni qayta tekshiring.';
                if (error.status === 400) { pendingReview = null; field.disabled = false; }
            } finally {
                if (seq === sequence && dialog.open) submit.disabled = false;
            }
        }
        async function download(receiptId) {
            const seq = sequence;
            const button = body().querySelector('[data-src-download]');
            const status = body().querySelector('[data-src-download-status]');
            if (!button || button.disabled) return;
            button.disabled = true; status.textContent = 'PDF tayyorlanmoqda…';
            try {
                const blob = await request(`/api/students/${encodeURIComponent(studentId)}/receipts/${encodeURIComponent(receiptId)}/pdf`, { responseType: 'blob' });
                if (seq !== sequence || !dialog.open) return;
                if (!(blob instanceof Blob) || blob.type !== 'application/pdf' || blob.size < 10 || blob.size > 2000000)
                    throw Error('PDF javobi noto‘g‘ri. Qayta urinib ko‘ring.');
                await savePdf(blob, `mavriyat-chek-${receiptId}.pdf`);
                if (seq === sequence && dialog.open) status.textContent = 'PDF yuklab olish boshlandi.';
            } catch (error) {
                if (seq === sequence && dialog.open) status.textContent = error.message || 'PDFni yuklab bo‘lmadi.';
            } finally {
                if (seq === sequence && dialog.open) button.disabled = false;
            }
        }
        function print(receipt) {
            const frame = document.createElement('iframe');
            frame.setAttribute('title', 'Chekni chop etish yoki PDF saqlash');
            frame.style.cssText = 'position:fixed;left:-10000px;top:0;width:80mm;height:200mm;border:0';
            frame.srcdoc = view.printDocument(receipt);
            frame.onload = () => { frame.contentWindow.onafterprint = () => frame.remove(); frame.contentWindow.print(); };
            document.body.appendChild(frame);
            setTimeout(() => frame.remove(), 60000);
        }
        function open(id, trigger = document.activeElement) {
            if (!validId(id)) return;
            ensure(); studentId = id; opener = trigger; items = []; nextBefore = null;
            if (!dialog.open) dialog.showModal();
            dialog.querySelector('[data-src-close]').focus();
            loadList();
        }
        function clear() { ++sequence; if (dialog?.open) dialog.close(); }
        return { open, clear };
    }
    return { createController };
});
