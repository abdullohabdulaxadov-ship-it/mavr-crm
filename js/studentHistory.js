(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentHistoryView') : root.StudentHistoryView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentHistory = api.createController({ request: url => apiFetch(url, { timeout: 15000 }),
        requestBlob: url => apiFetch(url, { responseType: 'blob', timeout: 30000 }) });
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view) {
    'use strict';
    const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    const cursor = value => typeof value === 'string' && /^[1-9]\d{0,18}$/.test(value);
    const monthCursor = value => typeof value === 'string' && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
    function createTimeline({ request, requestBlob, path, renderer, moreAttribute, label }) {
        let sequence = 0, monthSequence = 0, panel = null, studentId = '', items = [], nextBefore = null, loaded = false, meta = {};
        const audioUrls = new Set();
        function releaseAudio() { for (const url of audioUrls) URL.revokeObjectURL(url); audioUrls.clear(); }
        function stopAudio() {
            if (path !== 'calls' || !panel) return;
            (panel.querySelectorAll?.('audio') || []).forEach(audio => {
                audio.pause(); audio.removeAttribute('src'); audio.load();
            });
        }
        function render() {
            stopAudio();
            releaseAudio();
            panel.innerHTML = renderer({ ...meta, items, nextBefore });
            const more = panel.querySelector(`[${moreAttribute}]`);
            if (more) more.onclick = () => load(nextBefore, true);
            if (path === 'ledger') {
                const moreMonths = panel.querySelector('[data-sh-monthly-more]');
                if (moreMonths) moreMonths.onclick = () => loadMonthly(meta.monthly?.nextBefore);
                const retryMonths = panel.querySelector('[data-sh-monthly-retry]');
                if (retryMonths) retryMonths.onclick = () => loadMonthly(meta.monthly?.moreError ? meta.monthly?.nextBefore : null);
            }
            if (path === 'calls' && requestBlob) {
                panel.querySelectorAll('[data-sh-call-audio]').forEach(button => {
                    button.onclick = async () => {
                        const recordingId = button.dataset.shCallAudio;
                        if (!/^rec-[A-Za-z0-9_-]{1,100}$/.test(recordingId || '')) return;
                        const seq = sequence, id = studentId, target = panel;
                        button.disabled = true;
                        try {
                            const blob = await requestBlob(`/api/state/call-recordings/${encodeURIComponent(recordingId)}/audio?studentId=${encodeURIComponent(id)}`);
                            if (seq !== sequence || target !== panel || id !== studentId) return;
                            if (!(blob instanceof Blob) || blob.size < 1 || blob.size > 50 * 1024 * 1024 || !/^audio\//.test(blob.type))
                                throw Error('Audio fayl yaroqsiz.');
                            const url = URL.createObjectURL(blob); audioUrls.add(url);
                            const audio = target.ownerDocument.createElement('audio');
                            audio.controls = true; audio.preload = 'none'; audio.src = url;
                            audio.style.maxWidth = '100%'; audio.setAttribute('aria-label', 'Qo‘ng‘iroq yozuvi');
                            button.replaceWith(audio); audio.focus();
                        } catch (error) {
                            if (seq !== sequence || target !== panel || id !== studentId) return;
                            button.disabled = false;
                            const status = target.ownerDocument.createElement('span');
                            status.setAttribute('role', 'alert'); status.textContent = error.message || 'Audioni ochib bo‘lmadi.';
                            button.after(status);
                        }
                    };
                });
            }
        }
        async function loadMonthly(before = null) {
            const seq = ++monthSequence, target = panel, id = studentId;
            const previous = meta.monthly;
            if (before) {
                const more = target.querySelector('[data-sh-monthly-more]'); if (more) more.disabled = true;
            } else { meta.monthly = { loading: true }; render(); }
            try {
                const result = await request(`/api/students/${encodeURIComponent(id)}/monthly-balances?limit=12`
                    + (before ? `&before=${encodeURIComponent(before)}` : ''));
                if (seq !== monthSequence || target !== panel || id !== studentId) return;
                if (result.studentId !== id || result.basis !== 'posted-study-ledger-only'
                    || typeof result.legacyOpeningUnresolved !== 'boolean' || !Array.isArray(result.items)
                    || result.items.length > 12 || result.items.some(row => !monthCursor(row.month)
                        || !Number.isSafeInteger(row.delta) || !Number.isSafeInteger(row.closing))
                    || result.items.some((row, index) => index && row.month >= result.items[index - 1].month)
                    || before && result.items.some(row => row.month >= before)
                    || result.nextBefore !== null && (!monthCursor(result.nextBefore)
                        || result.items.at(-1)?.month !== result.nextBefore)
                    || before && previous?.legacyOpeningUnresolved !== result.legacyOpeningUnresolved)
                    throw Error('Oylik balans ma’lumotlari mos kelmadi. Qayta urinib ko‘ring.');
                meta.monthly = { ...result, items: before ? [...(previous?.items || []), ...result.items] : result.items };
                render();
            } catch (error) {
                if (seq !== monthSequence || target !== panel || id !== studentId) return;
                meta.monthly = before ? { ...previous, moreError: true } : { error: error.message || 'Oylik balansni yuklab bo‘lmadi.' };
                render();
            }
        }
        async function load(before = null, append = false) {
            const seq = ++sequence, target = panel, id = studentId;
            if (!append) target.innerHTML = `<p role="status">${label} yuklanmoqda…</p>`;
            else {
                const more = target.querySelector(`[${moreAttribute}]`);
                if (more) more.disabled = true;
            }
            try {
                const result = await request(`/api/students/${encodeURIComponent(id)}/${path}?limit=20`
                    + (before ? `&before=${encodeURIComponent(before)}` : ''));
                if (seq !== sequence || target !== panel || id !== studentId) return;
                if (result.studentId !== id || path === 'ledger' && result.basis !== 'posted-study-ledger-only'
                    || path === 'sms' && result.basis !== 'study-group-notify-only'
                    || path === 'calls' && (result.integration !== 'manual-only' || typeof result.audioAvailable !== 'boolean'
                        || !['exact', 'not-linked', 'invalid-link', 'missing-lead', 'language-mismatch'].includes(result.relation))
                    || path === 'lead-history' && (!['exact', 'not-linked', 'invalid-link', 'missing-lead', 'language-mismatch'].includes(result.relation)
                        || result.relation === 'exact' && !validId(result.leadId))
                    || !Array.isArray(result.items)
                    || result.items.some(item => !cursor(item.id))
                    || result.items.some((item, index) => index && BigInt(item.id) >= BigInt(result.items[index - 1].id))
                    || before && result.items.some(item => BigInt(item.id) >= BigInt(before))
                    || result.nextBefore !== null && (!cursor(result.nextBefore)
                        || result.items.at(-1)?.id !== result.nextBefore))
                    throw Error(`${label} ma’lumotlari mos kelmadi. Qayta urinib ko‘ring.`);
                items = append ? [...items, ...result.items] : result.items;
                nextBefore = result.nextBefore;
                if (path === 'calls') meta = { relation: result.relation, leadId: result.leadId };
                if (path === 'lead-history') meta = { relation: result.relation, leadId: result.leadId,
                    language: result.language, status: result.status, deleted: result.deleted };
                loaded = true;
                render();
                if (path === 'ledger' && !append) void loadMonthly();
            } catch (error) {
                if (seq !== sequence || target !== panel || id !== studentId) return;
                if (append) render();
                else target.innerHTML = '';
                const retry = target.ownerDocument?.createElement?.('div');
                if (retry) {
                    retry.innerHTML = `<p role="alert">${view.esc(error.message || `${label}ni yuklab bo‘lmadi.`)}</p><button type="button" class="sp-primary">Qayta urinish</button>`;
                    retry.querySelector('button').onclick = () => load(before, append);
                    target.appendChild(retry);
                } else target.innerHTML += `<p role="alert">${view.esc(error.message || `${label}ni yuklab bo‘lmadi.`)}</p>`;
            }
        }
        function activate(target, id) {
            if (!target || !validId(id)) return Promise.resolve();
            if (panel === target && studentId === id && loaded) return Promise.resolve();
            ++sequence; ++monthSequence; panel = target; studentId = id; items = []; nextBefore = null; loaded = false; meta = {};
            return load();
        }
        function deactivate() {
            if (path !== 'calls' || !panel) return;
            ++sequence;
            stopAudio();
            releaseAudio();
            if (loaded) render();
        }
        function clear() { ++sequence; ++monthSequence; stopAudio(); releaseAudio(); panel = null; studentId = ''; items = []; nextBefore = null; loaded = false; meta = {}; }
        return { activate, deactivate, clear };
    }
    function createController({ request, requestBlob }) {
        const audit = createTimeline({ request, path: 'audit', renderer: view.auditList,
            moreAttribute: 'data-sh-more', label: 'Tarix' });
        const ledger = createTimeline({ request, path: 'ledger', renderer: view.ledgerList,
            moreAttribute: 'data-sh-ledger-more', label: 'Moliyaviy tarix' });
        const lead = createTimeline({ request, path: 'lead-history', renderer: view.leadList,
            moreAttribute: 'data-sh-lead-more', label: 'Lid tarixi' });
        const calls = createTimeline({ request, requestBlob, path: 'calls', renderer: view.callList,
            moreAttribute: 'data-sh-calls-more', label: 'Qo‘ng‘iroqlar' });
        const sms = createTimeline({ request, path: 'sms', renderer: view.smsList,
            moreAttribute: 'data-sh-sms-more', label: 'SMS tarixi' });
        return { activate: audit.activate, activateLedger: ledger.activate, activateLead: lead.activate,
            activateCalls: calls.activate, activateSms: sms.activate,
            deactivateCalls: calls.deactivate,
            clear() { audit.clear(); ledger.clear(); lead.clear(); calls.clear(); sms.clear(); } };
    }
    return { createController };
});
