(function () {
    'use strict';
    const view = window.SchoolFinanceView;
    const allowed = () => ['admin', 'administrator', 'boshqaruvchi', 'rop', 'boshliq', 'sales_manager'].includes(getCurrentUser()?.role);
    let widget = null, widgetSeq = 0, dialog = null, opener = null, state = null, requestSeq = 0, searchTimer;
    const request = filter => apiFetch('/api/schools/finance?' + new URLSearchParams(filter), { timeout: 15000 });
    const errorHtml = message => `<p class="sf-warning" role="alert">${view.esc(message)}</p><button type="button" class="btn-ghost" data-sf-retry>Qayta urinish</button>`;
    async function refreshWidget() {
        if (!widget?.isConnected || !allowed()) return;
        const target = widget, seq = ++widgetSeq;
        try {
            const result = await request({ key: target.dataset.key, classKey: target.dataset.class || '', pageSize: '1' });
            if (seq !== widgetSeq || !target.isConnected) return;
            target.querySelector('[data-sf-body]').innerHTML = view.summary(result);
            target.querySelector('[data-sf-open]').textContent = `O‘quvchilar va to‘lovlar (${result.summary.students}) →`;
        } catch (err) {
            if (seq === widgetSeq && target.isConnected) {
                const body = target.querySelector('[data-sf-body]'); body.innerHTML = errorHtml(err.message || 'Yuklashda xatolik');
                body.querySelector('[data-sf-retry]').onclick = refreshWidget;
            }
        }
    }
    function mount(container) {
        widgetSeq++;
        widget = container.querySelector('[data-school-finance]');
        if (!widget || !allowed()) { if (widget) widget.remove(); widget = null; return; }
        widget.innerHTML = `<header class="sf-head"><h3>Moliya va kurslar${widget.dataset.class ? ' · ' + view.esc(widget.dataset.class) : ''}</h3><button type="button" class="btn-ghost" data-sf-open>O‘quvchilar va to‘lovlar →</button></header><div data-sf-body role="status"><p class="sf-empty">Moliyaviy ma’lumotlar yuklanmoqda…</p></div>`;
        widget.querySelector('[data-sf-open]').onclick = () => open(widget.dataset.key, widget.dataset.class || '');
        refreshWidget();
    }
    function ensureDialog() {
        if (dialog) return;
        dialog = document.createElement('dialog'); dialog.className = 'sf-drawer'; dialog.setAttribute('aria-labelledby', 'sf-title');
        dialog.innerHTML = `<header class="sf-head"><div><h2 id="sf-title">O‘quvchilar va to‘lovlar</h2><p class="sf-note" data-sf-scope></p></div><button type="button" class="btn-ghost" data-sf-close aria-label="Oynani yopish">Yopish ✕</button></header>
            <form class="sf-filters"><label>Ism yoki telefon<input class="form-control" name="q" type="search" maxlength="100" autocomplete="off"></label>
            <label>Kurs<select class="form-select" name="courseId"><option value="">Barcha kurslar</option></select></label>
            <label>To‘lov sanasidan<input class="form-control" type="date" name="dateFrom"></label><label>To‘lov sanasigacha<input class="form-control" type="date" name="dateTo"></label>
            <label>Qarzdorlik<select class="form-select" name="debt"><option value="all">Barchasi</option><option value="due">Qarzdorlar</option><option value="clear">Qarzi yo‘qlar</option></select></label>
            <button type="reset" class="btn-ghost">Filtrlarni tozalash</button></form>
            <div data-sf-message role="status" aria-live="polite"></div><div data-sf-totals></div><div data-sf-list></div>
            <footer class="sf-pagination"><button type="button" class="btn-ghost" data-sf-prev>← Oldingi</button><span data-sf-page></span><button type="button" class="btn-ghost" data-sf-next>Keyingi →</button></footer>`;
        document.body.appendChild(dialog);
        dialog.querySelector('[data-sf-close]').onclick = () => dialog.close();
        dialog.addEventListener('close', () => { ++requestSeq; clearTimeout(searchTimer); state = null; opener?.focus(); });
        dialog.querySelector('form').addEventListener('submit', event => event.preventDefault());
        dialog.querySelector('form').addEventListener('reset', () => setTimeout(() => { if (state) { state.page = 1; load(); } }, 0));
        dialog.querySelector('form').addEventListener('input', event => {
            if (event.target.name !== 'q') return;
            clearTimeout(searchTimer); searchTimer = setTimeout(() => { if (state) { state.page = 1; load(); } }, 250);
        });
        dialog.querySelector('form').addEventListener('change', event => {
            if (event.target.name === 'q' || !state) return;
            clearTimeout(searchTimer); state.page = 1; load();
        });
        dialog.querySelector('[data-sf-prev]').onclick = () => { if (state && state.page > 1) { state.page--; load(); } };
        dialog.querySelector('[data-sf-next]').onclick = () => { if (state) { state.page++; load(); } };
        dialog.addEventListener('click', event => {
            const more = event.target.closest('[data-sf-more]');
            if (more) { loadMoreEvidence(more); return; }
            const link = event.target.closest('[data-sf-student]');
            if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
            event.preventDefault();
            if (typeof openStudentDetail !== 'function') return;
            const id = link.dataset.sfStudent;
            history.replaceState(null, '', link.getAttribute('href'));
            dialog.close(); openStudentDetail(id);
        });
    }
    async function loadMoreEvidence(button) {
        if (!state) return;
        const scope = state, seq = requestSeq;
        button.disabled = true;
        try {
            const values = Object.fromEntries(new FormData(dialog.querySelector('form')));
            const data = await request({ ...values, key: scope.key, classKey: scope.classKey, leadId: button.dataset.sfMore,
                paymentPage: button.dataset.page, pageSize: '1' });
            if (state !== scope || requestSeq !== seq || !button.isConnected) return;
            const row = data.data[0];
            if (!row) return load();
            const old = button.closest('.sf-student');
            if (row.financeVersion !== old.dataset.sfVersion) { state.renderKey = ''; state.page = 1; return load(); }
            old.outerHTML = view.students([row], scope.key);
            const updated = [...dialog.querySelectorAll('.sf-student')].find(el => el.dataset.sfLead === row.leadId);
            updated.querySelector('.sf-payments').open = true;
            const focus = updated.querySelector('[data-sf-more]') || updated.querySelector('.sf-payments summary'); focus.focus();
        } catch (err) { button.disabled = false; button.textContent = 'Qayta urinish — ' + (err.message || 'Xatolik'); }
    }
    async function load() {
        if (!state || !dialog.open) return;
        const seq = ++requestSeq, form = dialog.querySelector('form'), values = Object.fromEntries(new FormData(form));
        const message = dialog.querySelector('[data-sf-message]'), list = dialog.querySelector('[data-sf-list]');
        message.textContent = 'Yuklanmoqda…'; list.setAttribute('aria-busy', 'true');
        dialog.querySelectorAll('.sf-pagination button').forEach(b => b.disabled = true);
        try {
            const data = await request({ ...values, key: state.key, classKey: state.classKey, page: String(state.page), pageSize: '25' });
            if (seq !== requestSeq || !state) return;
            if (state.page > 1 && state.version && data.snapshotVersion !== state.version) {
                state.page = 1; state.version = data.snapshotVersion; return load();
            }
            state.version = data.snapshotVersion;
            const renderKey = JSON.stringify({ ...values, page: state.page, version: data.snapshotVersion });
            if (state.renderKey === renderKey) {
                message.textContent = `${data.pagination.totalItems} ta o‘quvchi. ${data.today} holatiga.`;
                dialog.querySelector('[data-sf-prev]').disabled = state.page <= 1;
                dialog.querySelector('[data-sf-next]').disabled = state.page >= data.pagination.totalPages;
                return;
            }
            state.renderKey = renderKey;
            const selectedCourse = form.elements.courseId.value;
            const optionsKey = JSON.stringify(data.courseOptions);
            if (form.elements.courseId.dataset.optionsKey !== optionsKey) {
                form.elements.courseId.innerHTML = '<option value="">Barcha kurslar</option>' + data.courseOptions.map(c => `<option value="${view.esc(c.id)}">${view.esc(c.name)}</option>`).join('');
                form.elements.courseId.dataset.optionsKey = optionsKey;
            }
            if (selectedCourse && !data.courseOptions.some(c => c.id === selectedCourse)) { state.page = 1; return load(); }
            form.elements.courseId.value = selectedCourse;
            dialog.querySelector('[data-sf-totals]').innerHTML = view.summary({ ...data, period: !!(values.dateFrom || values.dateTo) });
            list.innerHTML = view.students(data.data, state.key);
            message.textContent = `${data.pagination.totalItems} ta o‘quvchi. ${data.today} holatiga.`;
            dialog.querySelector('[data-sf-page]').textContent = `${state.page} / ${Math.max(1, data.pagination.totalPages)}`;
            dialog.querySelector('[data-sf-prev]').disabled = state.page <= 1;
            dialog.querySelector('[data-sf-next]').disabled = state.page >= data.pagination.totalPages;
        } catch (err) {
            if (seq !== requestSeq) return;
            if (state) state.renderKey = '';
            dialog.querySelector('[data-sf-totals]').innerHTML = ''; list.innerHTML = '';
            message.innerHTML = errorHtml(err.message || 'Yuklashda xatolik'); message.querySelector('[data-sf-retry]').onclick = load;
        } finally { if (seq === requestSeq) list.removeAttribute('aria-busy'); }
    }
    function open(key, classKey = '') {
        if (!allowed()) return;
        ensureDialog(); opener = document.activeElement;
        state = { key, classKey, page: 1, version: '' };
        dialog.querySelector('form').reset();
        dialog.querySelector('[name="courseId"]').innerHTML = '<option value="">Barcha kurslar</option>';
        delete dialog.querySelector('[name="courseId"]').dataset.optionsKey;
        dialog.querySelector('[data-sf-totals]').innerHTML = '';
        dialog.querySelector('[data-sf-list]').innerHTML = '';
        dialog.querySelector('[data-sf-message]').textContent = 'Yuklanmoqda…';
        dialog.querySelector('[data-sf-scope]').textContent = key.replace('|', ' · ') + (classKey ? ' · ' + classKey : ' · Barcha sinflar');
        if (!dialog.open) dialog.showModal(); load();
    }
    async function restoreStudentLink() {
        const params = new URLSearchParams(location.hash.slice(1));
        const id = params.get('schoolStudent'), key = params.get('schoolKey');
        if (!id || !key || !allowed() || typeof openStudentDetail !== 'function') return;
        try {
            const result = await request({ key, studentId: id, pageSize: '1' });
            if (result.data.some(row => row.studentIds.includes(id))) openStudentDetail(id);
            else showMiniToast('Bu o‘quvchi profiliga ruxsat yoki maktab bog‘lanishi topilmadi.', 4000);
        } catch { showMiniToast('O‘quvchi havolasini tekshirib bo‘lmadi.', 4000); }
    }
    function refresh() { refreshWidget(); if (dialog?.open && state) load(); }
    window.addEventListener('mavriyat:payment-changed', refresh);
    window.addEventListener('hashchange', restoreStudentLink);
    window.SchoolFinance = { mount, open, refresh, restoreStudentLink };
})();
