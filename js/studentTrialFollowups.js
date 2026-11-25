(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentTrialFollowups = api.createController({ document: root.document,
        request: (url, options) => apiFetch(url, options), confirm: message => root.confirm(message) });
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    function taskHtml(task) {
        return `<li><div><b>${esc(task.leadName || 'Lid')}</b><span>${esc(task.phone || '')}</span>
            <p>${esc(task.text || '')}</p><small>Sinov: ${esc(task.trialDate || '—')}</small></div>
            <button type="button" data-stf-complete="${esc(task.leadId)}">Bajarildi</button></li>`;
    }
    function createController({ document, request, confirm }) {
        let mounted = false, loading = false, loadedAt = 0, tasks = [];
        const element = () => document.getElementById('studentTrialFollowupsRoot');
        function render() {
            const target = element(); if (!target) return;
            target.hidden = tasks.length === 0;
            target.innerHTML = tasks.length ? `<section class="stf-card"><div class="stf-head"><h2>Sinov darsi bo‘yicha vazifalar · ${tasks.length}</h2>
                <button type="button" data-stf-refresh>Yangilash</button></div><ul>${tasks.map(taskHtml).join('')}</ul></section>` : '';
        }
        async function refresh(force = false) {
            const target = element();
            if (!target || !target.closest('.tab-content')?.classList.contains('active')
                || loading || !force && Date.now() - loadedAt < 30000) return;
            loading = true;
            try {
                const result = await request('/api/students/trials/followups');
                tasks = Array.isArray(result.data) ? result.data : [];
                loadedAt = Date.now(); render();
            } catch (error) {
                target.hidden = false;
                target.innerHTML = `<p class="stf-error" role="alert">Vazifalar yuklanmadi: ${esc(error.message || 'Qayta urinib ko‘ring')}
                    <button type="button" data-stf-refresh>Qayta urinish</button></p>`;
            } finally { loading = false; }
        }
        function mount() {
            const target = element(); if (!target) return false;
            if (!mounted) {
                mounted = true; target.hidden = true;
                if (typeof window !== 'undefined') window.setInterval(() => refresh(true), 30000);
                target.addEventListener('click', async event => {
                    const button = event.target.closest('button'); if (!button) return;
                    if (button.hasAttribute('data-stf-refresh')) return refresh(true);
                    const leadId = button.dataset.stfComplete;
                    if (!/^[A-Za-z0-9_-]{1,100}$/.test(leadId || '') || !tasks.some(item => item.leadId === leadId)) return;
                    if (!confirm('Sinov darsi bo‘yicha qayta aloqa vazifasi bajarildimi?')) return;
                    button.disabled = true;
                    try {
                        const result = await request(`/api/students/trials/followups/${encodeURIComponent(leadId)}/complete`,
                            { method: 'POST', body: '{}' });
                        if (result.leadId !== leadId || result.done !== true) throw Error('Tasdiq mos kelmadi');
                        tasks = tasks.filter(item => item.leadId !== leadId); render();
                    } catch (error) {
                        button.disabled = false;
                        target.insertAdjacentHTML('afterbegin', `<p class="stf-error" role="alert">${esc(error.message || 'Natija noma’lum. Yangilang va tekshiring.')}</p>`);
                    }
                });
            }
            refresh(); return true;
        }
        return { mount, refresh };
    }
    return { taskHtml, createController };
});
