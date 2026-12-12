(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentProfileView') : root.StudentProfileView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        root.StudentProfiles = api.createController({ document: root.document, location: root.location, history: root.history,
            request: url => apiFetch(url, { timeout: 15000 }), records: root.StudentRecords, cash: root.StudentCash,
            refunds: root.StudentRefunds, notes: root.StudentNotes, archive: root.StudentArchive,
            membership:root.StudentMembership, receipts:root.StudentReceipts, audit:root.StudentHistory });
        root.addEventListener('DOMContentLoaded', () => root.StudentProfiles.restore());
        root.addEventListener('pagehide', () => root.StudentProfiles.clear());
        root.addEventListener('pageshow', event => { if (event.persisted) root.StudentProfiles.restore(); });
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view) {
    'use strict';
    const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
    const loading = '<p class="sp-loading" role="status" aria-live="polite">Ma’lumotlar yuklanmoqda…</p>';
    const errorHtml = error => `<div class="sp-card"><p role="alert">${view.esc(error.message || 'Ma’lumotlarni yuklab bo‘lmadi.')}</p>${error.status === 401 ? '<a href="/login.html" class="sp-primary">Qayta kirish</a>' : '<button class="sp-primary" type="button" data-sp-retry>Qayta urinish</button>'}</div>`;
    function createController({ document, location, history, request, records, cash, refunds, notes, archive, membership, receipts, audit }) {
        let dialog, opener, quickSeq = 0, fullSeq = 0, selectedTab = 'groups', currentStudent = null;
        function ensureDialog() {
            if (dialog) return;
            dialog = document.createElement('dialog');
            dialog.className = 'sp-quick';
            dialog.setAttribute('aria-labelledby', 'sp-quick-title');
            dialog.innerHTML = '<div class="sp-dialog-head"><h2 id="sp-quick-title">Talaba mini-profili</h2><button type="button" class="sp-close" data-sp-close aria-label="Mini-profilni yopish">✕</button></div><div data-sp-quick-body aria-live="polite"></div>';
            document.body.appendChild(dialog);
            dialog.querySelector('[data-sp-close]').onclick = () => dialog.close();
            dialog.addEventListener('close', () => {
                ++quickSeq;
                dialog.querySelector('[data-sp-quick-body]').innerHTML = '';
                if (opener?.isConnected) opener.focus();
            });
        }
        async function openQuick(studentId, groupId, trigger = document.activeElement) {
            if (!validId(studentId) || !validId(groupId)) return;
            ensureDialog();
            const seq = ++quickSeq, body = dialog.querySelector('[data-sp-quick-body]');
            opener = trigger;
            body.innerHTML = loading;
            if (!dialog.open) dialog.showModal();
            dialog.querySelector('[data-sp-close]').focus();
            try {
                const data = await request(`/api/students/${encodeURIComponent(studentId)}/quick?groupId=${encodeURIComponent(groupId)}`);
                if (seq !== quickSeq || !dialog.open) return;
                if (data.student?.id !== studentId || data.membership?.groupId !== groupId) throw Error('Profil ma’lumotlari mos kelmadi. Qayta urinib ko‘ring.');
                body.innerHTML = view.quick(data);
            } catch (error) {
                if (seq !== quickSeq || !dialog.open) return;
                body.innerHTML = errorHtml(error);
                const retry = body.querySelector('[data-sp-retry]');
                if (retry) retry.onclick = () => openQuick(studentId, groupId, opener);
            }
        }
        function selectTab(root, selected, focus = false) {
            const buttons = [...root.querySelectorAll('[data-sp-tab]')];
            if (!buttons.some(button => button.dataset.spTab === selected)) selected = 'groups';
            selectedTab = selected;
            if (selected !== 'calls') audit?.deactivateCalls?.();
            buttons.forEach(button => {
                const active = button.dataset.spTab === selected;
                button.setAttribute('aria-selected', String(active));
                button.tabIndex = active ? 0 : -1;
                if (active && focus) button.focus();
                if (active) button.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
            });
            root.querySelector('#sp-groups').hidden = selected !== 'groups';
            const notesPanel = root.querySelector('#sp-notes');
            if (notesPanel) notesPanel.hidden = selected !== 'notes';
            root.querySelector('#sp-attendance').hidden = selected !== 'attendance';
            const ledgerPanel = root.querySelector('#sp-ledger');
            if (ledgerPanel) ledgerPanel.hidden = selected !== 'ledger';
            const leadPanel = root.querySelector('#sp-lead');
            if (leadPanel) leadPanel.hidden = selected !== 'lead';
            const callsPanel = root.querySelector('#sp-calls');
            if (callsPanel) callsPanel.hidden = selected !== 'calls';
            const smsPanel = root.querySelector('#sp-sms');
            if (smsPanel) smsPanel.hidden = selected !== 'sms';
            root.querySelector('#sp-audit').hidden = selected !== 'audit';
            if (selected === 'ledger' && audit && ledgerPanel) audit.activateLedger(ledgerPanel, currentStudent);
            if (selected === 'lead' && audit && leadPanel) audit.activateLead(leadPanel, currentStudent);
            if (selected === 'calls' && audit && callsPanel) audit.activateCalls(callsPanel, currentStudent);
            if (selected === 'sms' && audit && smsPanel) audit.activateSms(smsPanel, currentStudent);
            if (selected === 'audit' && audit) audit.activate(root.querySelector('#sp-audit'), currentStudent);
        }
        function bindProfile(root, studentId, data) {
            const edit = root.querySelector('[data-sp-edit]');
            if (edit && records) edit.onclick = () => records.open(studentId, edit);
            const add = root.querySelector('[data-sp-add]');
            if (add && membership) add.onclick = () => membership.openAdd(studentId,data,add);
            const payment = root.querySelector('[data-sp-payment]');
            if (payment && cash) payment.onclick = () => cash.open(studentId, payment);
            const debit = root.querySelector('[data-sp-debit]');
            if (debit && cash) debit.onclick = () => cash.open(studentId, debit, 'debit');
            const refund = root.querySelector('[data-sp-refund]');
            if (refund && refunds) refund.onclick = () => refunds.open(studentId, refund);
            const receiptButton = root.querySelector('[data-sp-receipts]');
            if (receiptButton && receipts) receiptButton.onclick = () => receipts.open(studentId, receiptButton);
            const tsForm = root.querySelector('[data-sp-ts]');
            if (tsForm) tsForm.onsubmit = async event => {
                event.preventDefault();
                const msg = tsForm.querySelector('[data-sp-ts-msg]'); const v = tsForm.querySelector('[name="ts"]').value;
                if (!v || v > data.today) { msg.textContent = 'Sana notoʻgʻri yoki kelajakda'; return; }
                try {
                    await globalThis.apiFetch(`/api/twosix/activation/${encodeURIComponent(studentId)}`, { method: 'PUT', body: JSON.stringify({ date: v }) });
                    msg.textContent = 'Saqlandi ✓';
                    globalThis.StudentProfiles?.loadProfile?.(studentId, data.month);
                } catch (err) { msg.textContent = err.message || 'Saqlanmadi'; }
            };
            const noteButton = root.querySelector('[data-sp-notes]');
            if (noteButton && notes) noteButton.onclick = () => notes.open(studentId, data.groups,
                data.permissions?.canManage === true, noteButton);
            const noteTabButton = root.querySelector('[data-sp-notes-tab]');
            if (noteTabButton && notes) noteTabButton.onclick = () => notes.open(studentId, data.groups,
                data.permissions?.canManage === true, noteTabButton);
            const archiveButton = root.querySelector('[data-sp-archive]');
            if (archiveButton && archive) archiveButton.onclick = () => archive.open(studentId,data,archiveButton);
            // Admin: o'quvchini butunlay o'chirish (dublikat/xato yozuv). Pul yoki guruh a'zoligi bo'lsa server rad etadi.
            try {
                const me = typeof globalThis.getCurrentUser === 'function' ? globalThis.getCurrentUser() : null;
                const host = root.querySelector('[data-sp-archive],[data-sp-add],[data-sp-notes]')?.parentElement;
                if (me?.role === 'admin' && me?.realRole !== 'administrator' && host && !host.querySelector('[data-sp-delete]')
                    && typeof globalThis.apiFetch === 'function') {
                    const del = document.createElement('button');
                    del.type = 'button'; del.className = 'sp-primary'; del.dataset.spDelete = '';
                    del.style.background = '#c62828'; del.textContent = 'O‘quvchini o‘chirish';
                    del.onclick = async () => {
                        const base = `/api/admin/migrations/student-delete/${encodeURIComponent(studentId)}`;
                        try {
                            const info = await globalThis.apiFetch(`${base}/check`);
                            if (!info.canDelete) { globalThis.alert(info.reason || 'O‘chirib bo‘lmaydi'); return; }
                            const typed = globalThis.prompt(`«${info.name}» butunlay o‘chiriladi (arxivga nusxa qoladi). Tasdiqlash uchun ismini aynan yozing:`);
                            if (typed === null) return;
                            await globalThis.apiFetch(`${base}/apply`, { method: 'POST', body: JSON.stringify({ confirmName: typed }) });
                            globalThis.alert('O‘quvchi o‘chirildi');
                            if (location.pathname.startsWith('/students/')) location.href = '/index.html'; else globalThis.location.reload();
                        } catch (err) { globalThis.alert(err.message || 'O‘chirilmadi'); }
                    };
                    host.appendChild(del);
                }
            } catch (_) { /* tugma ixtiyoriy */ }
            if(archive)root.querySelectorAll('[data-sp-remove]').forEach(button=>{
                button.onclick=()=>archive.open(studentId,data,button,{groupId:button.dataset.groupId,memberId:button.dataset.memberId});
            });
            if(membership)root.querySelectorAll('[data-sp-freeze]').forEach(button=>{
                button.onclick=()=>membership.open(studentId,data,button.dataset.groupId,button.dataset.memberId,button);
            });
            root.querySelectorAll('[data-sp-tab]').forEach(button => {
                button.onclick = () => selectTab(root, button.dataset.spTab);
                button.onkeydown = event => {
                    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
                    event.preventDefault();
                    const tabs = [...root.querySelectorAll('[data-sp-tab]')].map(tab => tab.dataset.spTab);
                    const index = tabs.indexOf(button.dataset.spTab);
                    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
                        : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
                    selectTab(root, tabs[next], true);
                };
            });
            root.querySelector('[data-sp-month]').onchange = event => {
                if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(event.target.value)) return;
                history?.replaceState(null, '', `/students/${encodeURIComponent(studentId)}?month=${encodeURIComponent(event.target.value)}`);
                loadProfile(studentId, event.target.value, 'month');
            };
        }
        async function loadProfile(studentId, month = '', focusTarget = 'heading') {
            const root = document.querySelector('#studentProfileRoot');
            if (!root || !validId(studentId)) return;
            if (currentStudent !== studentId) selectedTab = 'groups';
            currentStudent = studentId;
            const seq = ++fullSeq;
            audit?.clear();
            root.innerHTML = loading;
            root.setAttribute('aria-busy', 'true');
            try {
                const data = await request(`/api/students/${encodeURIComponent(studentId)}` + (month ? `?month=${encodeURIComponent(month)}` : ''));
                if (seq !== fullSeq) return;
                if (data.student?.id !== studentId || month && data.month !== month) throw Error('Profil ma’lumotlari mos kelmadi.');
                root.innerHTML = view.full(data);
                bindProfile(root, studentId, data);
                selectTab(root, selectedTab);
                root.querySelector(focusTarget === 'month' ? '[data-sp-month]' : '[data-sp-heading]')?.focus();
            } catch (error) {
                if (seq !== fullSeq) return;
                root.innerHTML = errorHtml(error);
                const retry = root.querySelector('[data-sp-retry]');
                if (retry) retry.onclick = () => loadProfile(studentId, month, focusTarget);
            } finally { if (seq === fullSeq) root.setAttribute('aria-busy', 'false'); }
        }
        function restore() {
            const match = /^\/students\/([A-Za-z0-9_-]{1,100})\/?$/.exec(location.pathname);
            if (match) loadProfile(match[1], new URLSearchParams(location.search).get('month') || '');
        }
        function clear() {
            ++quickSeq; ++fullSeq;
            audit?.clear();
            if (dialog?.open) dialog.close();
            const root = document.querySelector('#studentProfileRoot');
            if (root) root.innerHTML = '';
        }
        return { openQuick, loadProfile, restore, clear };
    }
    return { createController };
});
