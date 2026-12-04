(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentRosterView') : root.StudentRosterView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else {
        root.StudentRoster = api.createController({ document: root.document,
            request: (url, options) => apiFetch(url, options), cash: root.StudentCash,
            records: root.StudentRecords, membership: root.StudentMembership, archive: root.StudentArchive });
        root.addEventListener('student-cash-saved', () => root.StudentRoster.refresh());
        root.addEventListener('student-record-saved', () => root.StudentRoster.refresh());
        root.addEventListener('student-membership-saved', () => root.StudentRoster.refresh());
        root.addEventListener('student-archive-saved', () => root.StudentRoster.refresh());
    }
})(typeof globalThis !== 'undefined' ? globalThis : this, function (view) {
    'use strict';
    const lifecycleTabs = [
        ['active', 'Faol o‘quvchilar'], ['trial', 'Sinov darsidagilar'], ['frozen', 'Muzlatilganlar'],
        ['left', 'Tark etganlar'], ['graduated', 'Tamomlaganlar'], ['unassigned', 'Guruhsizlar']
    ];
    const validId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(id);
    function queryString(filters) {
        const params = new URLSearchParams({ page: String(filters.page), pageSize: '20' });
        for (const key of ['q', 'lifecycle', 'courseId', 'groupId', 'teacherId', 'managerId', 'balanceState'])
            if (filters[key]) params.set(key, filters[key]);
        return params.toString();
    }
    function createController({ document, request, cash, records, membership, archive }) {
        let mounted = false, seq = 0, timer = 0, courses = [], options = {}, rows = [], pagination = null;
        let createDialog = null, actionDialog = null, transferDialog = null, messageDialog = null;
        const selected = new Set();
        const filters = { page: 1, q: '', lifecycle: 'active', courseId: '', groupId: '', teacherId: '', managerId: '', balanceState: '' };
        const getRoot = () => document.getElementById('studentRosterRoot');
        const currentUser = () => {
            try { return typeof getCurrentUser === 'function' ? getCurrentUser()
                : JSON.parse(localStorage.getItem('mv_currentUser') || '{}'); }
            catch { return {}; }
        };
        const currentRole = () => {
            const role = currentUser()?.role;
            return ['administrator', 'boshqaruvchi'].includes(role) ? 'admin' : role || '';
        };
        function renderShell() {
            const element = getRoot();
            element.innerHTML = `<div class="sr-heading"><div><h1>O‘quvchilar</h1><p>Sinovdan faol ta’limgacha yagona ro‘yxat</p></div>
                <div class="sr-heading-actions">${['admin', 'rop', 'boshliq'].includes(currentRole())
                    ? '<button type="button" data-roster-create>+ O‘quvchi qo‘shish</button>' : ''}
                    <details class="sr-column-menu"><summary>Ustunlar</summary><div>
                        <label><input type="checkbox" data-roster-column="phone" checked> Telefon</label>
                        <label><input type="checkbox" data-roster-column="group" checked> Guruh va kurs</label>
                        <label><input type="checkbox" data-roster-column="teacher" checked> Ustoz / sotuv</label>
                        <label><input type="checkbox" data-roster-column="balance" checked> Balans</label>
                        <label><input type="checkbox" data-roster-column="note" checked> So‘nggi izoh</label>
                    </div></details>
                    <button type="button" class="sr-refresh" data-roster-refresh>Yangilash</button></div></div>
                <div class="sr-tabs" role="group" aria-label="O‘quvchi holati">${lifecycleTabs.map(([key, label]) =>
                    `<button type="button" data-roster-lifecycle="${key}" aria-pressed="${key === filters.lifecycle}">${label}</button>`).join('')}</div>
                <div class="sr-courses" data-roster-courses aria-label="Kurslar"></div>
                <div class="sr-toolbar"><label class="sr-search">Qidiruv<input type="search" name="studentRosterSearch" data-roster-search placeholder="Ism, telefon yoki ID" autocomplete="off"></label>
                    <label>Tarif / loyiha<select name="studentRosterCourse" data-roster-filter="courseId"><option value="">Barcha kurslar</option></select></label>
                    <label>Guruh<select name="studentRosterGroup" data-roster-filter="groupId"><option value="">Barcha guruhlar</option></select></label>
                    <label>Ustoz<select name="studentRosterTeacher" data-roster-filter="teacherId"><option value="">Barcha ustozlar</option></select></label>
                    <label>Sotuv menejeri<select name="studentRosterManager" data-roster-filter="managerId"><option value="">Barcha menejerlar</option></select></label>
                    <label>Balans<select name="studentRosterBalance" data-roster-balance><option value="">Barcha balanslar</option><option value="debt">Qarzdorlar</option>
                    <option value="zero">Qarzi yo‘qlar</option><option value="credit">Avansdagilar</option><option value="unknown">Aniqlanmagan</option></select></label>
                    <span class="sr-count" data-roster-count></span></div>
                <div class="sr-selection" data-roster-selection hidden></div>
                <p class="sr-status" role="status" aria-live="polite" data-roster-status></p>
                <div class="sr-table-wrap"><table class="sr-table"><thead><tr>
                    <th><input type="checkbox" data-roster-all aria-label="Sahifadagi barcha o‘quvchilarni tanlash"></th>
                    <th>№</th><th>O‘quvchi</th><th>Telefon</th><th>Guruh va kurs</th><th>Ustoz / sotuv</th>
                    <th>Balans</th><th>So‘nggi izoh</th><th>Amallar</th></tr></thead><tbody data-roster-body></tbody></table></div>
                <nav class="sr-pages" aria-label="Sahifalar"><button type="button" data-roster-prev>← Oldingi</button>
                    <span data-roster-page></span><button type="button" data-roster-next>Keyingi →</button></nav>`;
            element.closest('#tab-students')?.classList.add('student-roster-enabled');
            if (typeof document !== 'undefined' && document.body.classList.contains('v2')) setTimeout(() => globalThis.MavrShell?.setTitle?.('O‘quvchilar', 'Sinovdan faol ta’limgacha yagona ro‘yxat'), 0);
            bind(element);
        }
        function renderCourses() {
            const element = getRoot()?.querySelector('[data-roster-courses]');
            if (!element) return;
            element.innerHTML = `<button type="button" data-roster-course="" aria-pressed="${!filters.courseId}">Barcha kurslar</button>`
                + courses.filter(course => !course.archived).map(course => `<button type="button" data-roster-course="${view.esc(course.id)}"
                    aria-pressed="${course.id === filters.courseId}">${view.esc(course.name)}</button>`).join('');
            const dropdown = getRoot()?.querySelector('[data-roster-filter="courseId"]');
            if (dropdown) dropdown.value = filters.courseId;
        }
        function renderOptions() {
            const element = getRoot(); if (!element) return;
            const courseSelect = element.querySelector('[data-roster-filter="courseId"]');
            courseSelect.innerHTML = '<option value="">Barcha kurslar</option>' + courses.map(course =>
                `<option value="${view.esc(course.id)}">${view.esc(course.name)}</option>`).join('');
            courseSelect.value = filters.courseId;
            for (const [key, label, collection] of [['groupId', 'Barcha guruhlar', options.groups],
                ['teacherId', 'Barcha ustozlar', options.teachers], ['managerId', 'Barcha menejerlar', options.managers]]) {
                const select = element.querySelector(`[data-roster-filter="${key}"]`);
                const values = Array.isArray(collection) ? collection.filter(item => validId(item.id)) : [];
                select.innerHTML = `<option value="">${label}</option>` + values.map(item =>
                    `<option value="${view.esc(item.id)}">${view.esc(item.name || item.id)}</option>`).join('');
                select.value = filters[key];
            }
        }
        function renderData() {
            const element = getRoot(); if (!element) return;
            const body = element.querySelector('[data-roster-body]');
            body.innerHTML = rows.length ? rows.map((row, i) => view.rowHtml(row,
                (pagination.page - 1) * pagination.pageSize + i + 1, courses, selected.has(row.id),
                ['admin', 'rop', 'boshliq'].includes(currentRole()))).join('')
                : '<tr><td colspan="9" class="sr-empty">Bu filtrda o‘quvchi topilmadi.</td></tr>';
            element.querySelector('[data-roster-count]').textContent = `Jami: ${pagination.totalItems} ta`;
            element.querySelector('[data-roster-page]').textContent = `${pagination.page} / ${Math.max(1, pagination.totalPages)}`;
            element.querySelector('[data-roster-prev]').disabled = pagination.page <= 1;
            element.querySelector('[data-roster-next]').disabled = pagination.page >= pagination.totalPages;
            const all = element.querySelector('[data-roster-all]');
            all.checked = rows.length > 0 && rows.every(row => selected.has(row.id));
            all.indeterminate = !all.checked && rows.some(row => selected.has(row.id));
            const panel = element.querySelector('[data-roster-selection]');
            panel.hidden = selected.size === 0;
            panel.innerHTML = selected.size ? `<span>${selected.size} ta tanlandi (joriy sahifa).</span>
                ${['admin', 'rop', 'boshliq'].includes(currentRole())
                    ? `${selected.size >= 2 ? '<button type="button" data-roster-bulk-transfer>Guruhga ko‘chirish</button>' : ''}
                        <button type="button" data-roster-message="sms">SMS qoralama</button>
                        <button type="button" data-roster-message="telegram">Telegram qoralama</button>
                        <button type="button" data-roster-export="excel">Excel</button><button type="button" data-roster-export="print">PDF uchun chop etish</button>`
                    : ''}` : '';
        }
        function selectedOnPage() { return rows.filter(row => selected.has(row.id)); }
        async function exportSelected(kind) {
            if (!['admin', 'rop', 'boshliq'].includes(currentRole()) || !selected.size) return;
            const chosen = selectedOnPage();
            if (chosen.length !== selected.size || !chosen.length) {
                getRoot().querySelector('[data-roster-status]').textContent = 'Tanlangan qatorlar o‘zgargan. Qayta tanlang.';
                selected.clear(); renderData(); return;
            }
            const status = getRoot().querySelector('[data-roster-status]');
            if (kind === 'excel') {
                try {
                    if (typeof globalThis.loadXlsxLib !== 'function') throw Error('Excel kutubxonasi tayyor emas.');
                    const xlsx = await globalThis.loadXlsxLib();
                    const workbook = xlsx.utils.book_new();
                    xlsx.utils.book_append_sheet(workbook, xlsx.utils.aoa_to_sheet(view.exportRows(chosen, courses)), 'O‘quvchilar');
                    xlsx.writeFile(workbook, `mavriyat-oquvchilar-${new Date().toISOString().slice(0, 10)}.xlsx`);
                    status.textContent = `${chosen.length} ta qator Excelga chiqarildi.`;
                } catch (err) { status.textContent = err.message || 'Excel chiqarilmadi.'; }
            } else if (kind === 'print') {
                const popup = globalThis.open?.('', '_blank');
                if (!popup) { status.textContent = 'Chop etish oynasi bloklandi. Brauzerda pop-upga ruxsat bering.'; return; }
                popup.opener = null;
                const table = view.exportRows(chosen, courses, false);
                popup.document.write(`<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>O‘quvchilar — Mavriyat</title>
                    <style>body{font:12px Arial,sans-serif;padding:20px}h1{font-size:18px}table{border-collapse:collapse;width:100%}
                    th,td{border:1px solid #999;padding:5px;text-align:left;overflow-wrap:anywhere}@page{size:landscape;margin:10mm}</style></head>
                    <body><h1>Tanlangan o‘quvchilar</h1><table><thead><tr>${table[0].map(value => `<th>${view.esc(value)}</th>`).join('')}</tr></thead>
                    <tbody>${table.slice(1).map(line => `<tr>${line.map(value => `<td>${view.esc(value)}</td>`).join('')}</tr>`).join('')}</tbody></table></body></html>`);
                popup.document.close(); popup.focus(); popup.print();
                status.textContent = `${chosen.length} ta qator uchun chop etish oynasi ochildi; PDF sifatida saqlashni tanlang.`;
            }
        }
        async function refresh() {
            if (!mounted) return;
            const element = getRoot(), token = ++seq;
            element.querySelector('[data-roster-status]').textContent = 'O‘quvchilar yuklanmoqda…';
            element.setAttribute('aria-busy', 'true');
            try {
                const result = await request(`/api/students?${queryString(filters)}`);
                if (token !== seq) return;
                if (!Array.isArray(result.data) || !result.pagination) throw Error('Ro‘yxat javobi noto‘g‘ri.');
                rows = result.data; pagination = result.pagination;
                for (const id of selected) if (!rows.some(row => row.id === id)) selected.delete(id);
                element.querySelector('[data-roster-status]').textContent = '';
                renderData();
            } catch (error) {
                if (token !== seq) return;
                rows = []; pagination = { page: filters.page, pageSize: 20, totalItems: 0, totalPages: 0 };
                renderData();
                element.querySelector('[data-roster-status]').innerHTML = `<span role="alert">${view.esc(error.message || 'Ro‘yxat yuklanmadi.')}</span> <button type="button" data-roster-refresh>Qayta urinish</button>`;
            } finally { if (token === seq) element.setAttribute('aria-busy', 'false'); }
        }
        function changeFilter(name, value) {
            filters[name] = value; filters.page = 1; selected.clear();
            const element = getRoot();
            if (name === 'lifecycle') element.querySelectorAll('[data-roster-lifecycle]').forEach(button =>
                button.setAttribute('aria-pressed', String(button.dataset.rosterLifecycle === value)));
            if (name === 'courseId') renderCourses();
            refresh();
        }
        function openCreate() {
            if (!['admin', 'rop', 'boshliq'].includes(currentRole()) || !courses.length) {
                getRoot().querySelector('[data-roster-status]').textContent = 'Kurslar yuklanmaguncha o‘quvchi qo‘shib bo‘lmaydi.';
                return;
            }
            if (createDialog?.open) return;
            createDialog = document.createElement('dialog');
            createDialog.className = 'sr-create-dialog';
            createDialog.setAttribute('aria-labelledby', 'sr-create-title');
            createDialog.innerHTML = `<form method="dialog" class="sr-create-form">
                <div class="sr-create-head"><h2 id="sr-create-title">Yangi o‘quvchi</h2><button type="button" data-sr-create-close aria-label="Oynani yopish">✕</button></div>
                <p>Hozir guruhsiz profil yaratiladi. Guruhga biriktirilgach abonent hisobi boshlanadi.</p>
                <label>F.I.Sh.<input name="name" maxlength="120" required autocomplete="name"></label>
                <label>Telefon<input name="phone" type="tel" required inputmode="tel" autocomplete="tel" placeholder="+998 90 123 45 67"></label>
                <label>Kurs<select name="courseId" required>${courses.map(course =>
                    `<option value="${view.esc(course.id)}">${view.esc(course.name)}</option>`).join('')}</select></label>
                <div data-sr-create-matches></div><p role="alert" data-sr-create-error tabindex="-1"></p>
                <div class="sr-create-actions"><button type="button" data-sr-create-close>Bekor qilish</button>
                    <button type="submit" data-sr-create-save>Saqlash</button></div></form>`;
            document.body.appendChild(createDialog);
            const form = createDialog.querySelector('form');
            const error = createDialog.querySelector('[data-sr-create-error]');
            const matchesEl = createDialog.querySelector('[data-sr-create-matches]');
            const save = createDialog.querySelector('[data-sr-create-save]');
            const requestKey = globalThis.crypto?.randomUUID?.().replace(/-/g, '');
            let matches = [], busy = false;
            form.querySelectorAll('[data-sr-create-close]').forEach(button => button.onclick = () => {
                if (!busy) createDialog.close();
            });
            createDialog.addEventListener('close', () => { createDialog.remove(); createDialog = null; });
            form.addEventListener('input', () => {
                matches = []; matchesEl.innerHTML = ''; error.textContent = ''; save.textContent = 'Saqlash';
            });
            form.onsubmit = async event => {
                event.preventDefault();
                if (busy || !requestKey) return;
                busy = true; save.disabled = true; error.textContent = '';
                try {
                    const result = await request('/api/students', { method: 'POST', body: JSON.stringify({
                        name: form.elements.name.value, phone: form.elements.phone.value,
                        courseId: form.elements.courseId.value, requestKey,
                        acknowledgedStudentIds: matches.map(item => item.id),
                    }), timeout: 30000 });
                    if (!result.student?.id) throw Error('Yaratilgan o‘quvchi ID aniqlanmadi. Qayta tekshiring.');
                    createDialog.close();
                    filters.lifecycle = 'unassigned'; filters.page = 1; selected.clear();
                    getRoot().querySelectorAll('[data-roster-lifecycle]').forEach(button =>
                        button.setAttribute('aria-pressed', String(button.dataset.rosterLifecycle === 'unassigned')));
                    await refresh();
                    getRoot().querySelector('[data-roster-status]').textContent = `${result.student.name} yaratildi. Guruhga biriktirish uchun profiliga o‘ting.`;
                } catch (err) {
                    if (err.code === 'PHONE_MATCH_REVIEW' && Array.isArray(err.matches)) {
                        matches = err.matches.filter(item => validId(item.id));
                        matchesEl.innerHTML = `<p>Bu telefon quyidagi profillarda bor. Yangi shaxs ekanini tekshiring:</p><ul>${matches.map(item =>
                            `<li><a href="/students/${encodeURIComponent(item.id)}" target="_blank" rel="noopener">${view.esc(item.name || item.id)} · ${view.esc(item.phone || '')}</a></li>`).join('')}</ul>`;
                        save.textContent = 'Baribir yangi profil yaratish';
                    }
                    error.textContent = err.message || 'O‘quvchi yaratilmadi'; error.focus();
                } finally { busy = false; save.disabled = false; }
            };
            createDialog.showModal(); form.elements.name.focus();
        }
        function openBulkTransfer() {
            if (!['admin', 'rop', 'boshliq'].includes(currentRole()) || transferDialog?.open) return;
            const chosen = selectedOnPage(), memberships = view.bulkTransferMembers(chosen);
            if (chosen.length !== selected.size || !memberships || memberships.length < 2) {
                getRoot().querySelector('[data-roster-status]').textContent = 'Faqat bitta jonli guruh a’zoligi bor 2–50 nafar o‘quvchini tanlang.';
                return;
            }
            const sourceIds = new Set(memberships.map(item => item.groupId));
            const targets = (options.groups || []).filter(group => validId(group.id) && !group.archived
                && !sourceIds.has(group.id) && (!group.endDate || group.endDate >= new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' })));
            if (!targets.length) {
                getRoot().querySelector('[data-roster-status]').textContent = 'Mos boshqa faol guruh topilmadi.'; return;
            }
            transferDialog = document.createElement('dialog');
            transferDialog.className = 'sr-create-dialog';
            transferDialog.setAttribute('aria-labelledby', 'sr-transfer-title');
            const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Tashkent' });
            transferDialog.innerHTML = `<form class="sr-create-form" data-sr-transfer-form>
                <div class="sr-create-head"><h2 id="sr-transfer-title">Ommaviy guruhga ko‘chirish</h2>
                    <button type="button" data-sr-transfer-close aria-label="Oynani yopish">✕</button></div>
                <p>${memberships.length} nafar o‘quvchi. Eski guruhdagi foydalanilmagan kunlar krediti va yangi guruh narxi serverda hisoblanadi. Amal barcha o‘quvchilar uchun birgalikda bajariladi.</p>
                <label>Yangi guruh<select name="toGroupId" required>${targets.map(group => `<option value="${view.esc(group.id)}">${view.esc(group.name || group.id)}</option>`).join('')}</select></label>
                <label>Qaysi sanadan<input type="date" name="date" value="${today}" min="${today}" required></label>
                <p role="alert" tabindex="-1" data-sr-transfer-error></p>
                <div class="sr-create-actions"><button type="button" data-sr-transfer-close>Bekor qilish</button>
                    <button type="submit" data-sr-transfer-save>Ko‘chirishni tasdiqlash</button></div></form>`;
            document.body.appendChild(transferDialog);
            const dialog = transferDialog, form = dialog.querySelector('form');
            const key = globalThis.crypto?.randomUUID?.().replace(/-/g, '');
            let busy = false;
            dialog.addEventListener('close', () => { dialog.remove(); if (transferDialog === dialog) transferDialog = null; });
            dialog.querySelectorAll('[data-sr-transfer-close]').forEach(button => button.onclick = () => { if (!busy) dialog.close(); });
            dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
            form.onsubmit = async event => {
                event.preventDefault(); if (busy || !key) return;
                const toGroupId = form.elements.toGroupId.value, date = form.elements.date.value;
                const selectedTarget = targets.find(group => group.id === toGroupId);
                const error = dialog.querySelector('[data-sr-transfer-error]'); error.textContent = '';
                if (!selectedTarget || !/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today
                    || selectedTarget.startDate && date < selectedTarget.startDate
                    || selectedTarget.endDate && date > selectedTarget.endDate) {
                    error.textContent = 'Guruh va boshlanish sanasini tekshiring.'; error.focus(); return;
                }
                if (!globalThis.confirm(`${memberships.length} nafar o‘quvchi ${selectedTarget.name} guruhiga ${date} sanadan ko‘chiriladi. Davom etasizmi?`)) return;
                busy = true; form.querySelectorAll('button,input,select').forEach(item => { item.disabled = true; });
                try {
                    const result = await request('/api/groups/members/bulk-transfer', { method: 'POST', timeout: 45000,
                        body: JSON.stringify({ toGroupId, date, requestKey: key, memberships }) });
                    if (result?.ok !== true || result.transferred?.length !== memberships.length) throw Error('Tasdiq to‘liq kelmadi. Bazani tekshiring.');
                    dialog.close(); selected.clear(); await refresh();
                    getRoot().querySelector('[data-roster-status]').textContent = `${memberships.length} nafar o‘quvchi ko‘chirildi.`;
                } catch (err) {
                    error.textContent = err.message || 'Natija noma’lum. Qayta tekshiring; bir xil amal kaliti saqlanadi.';
                    error.focus();
                } finally { busy = false; form.querySelectorAll('button,input,select').forEach(item => { item.disabled = false; }); }
            };
            dialog.showModal(); form.elements.toGroupId.focus();
        }
        function openBulkMessage(channel) {
            if (!['admin', 'rop', 'boshliq'].includes(currentRole()) || !['sms', 'telegram'].includes(channel) || messageDialog?.open) return;
            const chosen = selectedOnPage();
            if (chosen.length !== selected.size || chosen.length < 1 || chosen.length > 20) {
                getRoot().querySelector('[data-roster-status]').textContent = 'Joriy sahifadan 1–20 nafar o‘quvchini tanlang.'; return;
            }
            messageDialog = document.createElement('dialog');
            messageDialog.className = 'sr-create-dialog';
            messageDialog.setAttribute('aria-labelledby', 'sr-message-title');
            messageDialog.innerHTML = `<form class="sr-create-form" data-sr-message-form>
                <div class="sr-create-head"><h2 id="sr-message-title">${channel === 'sms' ? 'SMS' : 'Telegram'} qoralamasi</h2>
                    <button type="button" data-sr-message-close aria-label="Oynani yopish">✕</button></div>
                <p>${chosen.length} nafar o‘quvchi tanlangan. Bu oynada faqat qoralama saqlanadi; hech qanday xabar yuborilmaydi.</p>
                ${channel === 'sms' ? '<label>Kimga<select name="audience"><option value="parent">Ota-onaga</option><option value="student">O‘quvchiga</option></select></label>'
                    : '<p>Telegram faqat alohida tasdiqlangan ota-ona ulanishi orqali keyin yuborilishi mumkin. Hozir barcha yozuvlar tekshiruvda qoladi.</p>'}
                <label>Xabar matni<textarea name="body" rows="5" maxlength="500" required></textarea></label>
                <p role="alert" tabindex="-1" data-sr-message-error></p>
                <div class="sr-create-actions"><button type="button" data-sr-message-close>Bekor qilish</button>
                    <button type="submit" data-sr-message-save>Qoralamani saqlash</button></div></form>`;
            document.body.appendChild(messageDialog);
            const dialog = messageDialog, form = dialog.querySelector('form');
            const key = globalThis.crypto?.randomUUID?.().replace(/-/g, '');
            let busy = false, frozenPayload = null;
            dialog.addEventListener('close', () => { dialog.remove(); if (messageDialog === dialog) messageDialog = null; });
            dialog.querySelectorAll('[data-sr-message-close]').forEach(button => button.onclick = () => { if (!busy) dialog.close(); });
            dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
            form.onsubmit = async event => {
                event.preventDefault(); if (busy || !key) return;
                const error = dialog.querySelector('[data-sr-message-error]'); error.textContent = '';
                if (!frozenPayload) frozenPayload = { studentIds: chosen.map(row => row.id), channel,
                    audience: channel === 'telegram' ? 'parent' : form.elements.audience.value,
                    body: form.elements.body.value.trim(), requestKey: key };
                if (!frozenPayload.body || frozenPayload.body.length > 500) {
                    error.textContent = 'Xabar matnini tekshiring (500 belgigacha).'; error.focus(); frozenPayload = null; return;
                }
                busy = true; form.querySelectorAll('textarea,select').forEach(item => { item.disabled = true; });
                dialog.querySelector('[data-sr-message-save]').disabled = true;
                try {
                    const result = await request('/api/students/bulk-message-drafts', { method: 'POST', timeout: 30000,
                        body: JSON.stringify(frozenPayload) });
                    if (result?.ok !== true || result.sent !== 0 || result.count !== chosen.length) throw Error('Qoralama tasdig‘i mos kelmadi. Qayta tekshiring.');
                    const review = await request(`/api/students/bulk-message-drafts/${key}`);
                    if (!dialog.open || review.requestKey !== key || review.state !== 'draft') throw Error('Qoralama holatini qayta tekshiring.');
                    if (!review.sendingEnabled || !review.workerEnabled || !review.providerReady
                        || !['admin', 'boshliq'].includes(currentRole())) {
                        dialog.close(); selected.clear(); renderData();
                        getRoot().querySelector('[data-roster-status]').textContent = `${result.count} ta xabar qoralamasi saqlandi; ${result.held} tasi tekshiruvda. Hech biri yuborilmadi.`;
                        return;
                    }
                    form.innerHTML = `<div class="sr-create-head"><h2 id="sr-message-title">Yuborishni tasdiqlash</h2>
                        <button type="button" data-sr-review-close aria-label="Oynani yopish">✕</button></div>
                        <p>${chosen.length} nafar o‘quvchi, ${channel === 'sms' ? 'SMS' : 'Telegram'}, ${review.audience === 'parent' ? 'ota-ona' : 'o‘quvchi'}.</p>
                        <p>Xabar matni:</p><blockquote>${view.esc(review.body)}</blockquote>
                        <p>Manzillar jo‘natishdan oldin yana tekshiriladi. Tasdiqlanganlar navbatga qo‘yiladi.</p>
                        <label>Tasdiqlash uchun YUBORISH deb yozing<input name="confirmation" autocomplete="off" required></label>
                        <p role="alert" tabindex="-1" data-sr-review-error></p>
                        <div class="sr-create-actions"><button type="button" data-sr-review-close>Bekor qilish</button>
                        <button type="submit">Navbatga qo‘yish</button></div>`;
                    form.querySelectorAll('[data-sr-review-close]').forEach(button => button.onclick = () => dialog.close());
                    form.onsubmit = async reviewEvent => {
                        reviewEvent.preventDefault();
                        if (busy || form.elements.confirmation.value !== 'YUBORISH') {
                            form.querySelector('[data-sr-review-error]').textContent = 'YUBORISH deb yozing.'; return;
                        }
                        const actorId = currentUser()?.id;
                        if (!validId(actorId)) { form.querySelector('[data-sr-review-error]').textContent = 'Akkauntni qayta tekshiring.'; return; }
                        busy = true; form.querySelector('button[type="submit"]').disabled = true;
                        try {
                            const approval = await request(`/api/students/bulk-message-drafts/${key}/approve`, {
                                method: 'POST', headers: { 'X-Bulk-Actor-Id': actorId },
                                body: JSON.stringify({ expectedCount: chosen.length, confirmation: 'YUBORISH' }) });
                            if (approval?.ok !== true || approval.requestKey !== key) throw Error('Yuborish holatini tekshiring.');
                            dialog.close(); selected.clear(); renderData();
                            getRoot().querySelector('[data-roster-status]').textContent = `${approval.queued} manzil navbatga qo‘yildi, ${approval.held} tasi tekshiruvda. Natijani qoralama ID orqali tekshiring: ${key}`;
                        } catch (approvalError) {
                            form.querySelector('[data-sr-review-error]').textContent = approvalError.message || 'Natijani shu qoralama ID bilan tekshiring.';
                        } finally { busy = false; if (dialog.open) form.querySelector('button[type="submit"]').disabled = false; }
                    };
                    busy = false; form.elements.confirmation.focus();
                } catch (err) {
                    error.textContent = err.message || 'Natija noma’lum. Ayni qoralama kaliti bilan qayta tekshiring.';
                    error.focus(); dialog.querySelector('[data-sr-message-save]').textContent = 'Ayni qoralamani qayta tekshirish';
                } finally { busy = false; const save = dialog.querySelector('[data-sr-message-save]'); if (save) save.disabled = false; }
            };
            dialog.showModal(); form.elements.body.focus();
        }
        function openActions(row, trigger) {
            if (!['admin', 'rop', 'boshliq'].includes(currentRole()) || actionDialog?.open) return;
            actionDialog = document.createElement('dialog');
            actionDialog.className = 'sr-action-dialog';
            actionDialog.setAttribute('aria-label', `${row.name} amallari`);
            actionDialog.innerHTML = `<div class="sr-action-head"><strong>${view.esc(row.name)}</strong>
                <button type="button" data-sr-action-close aria-label="Amallarni yopish">✕</button></div>
                <button type="button" data-sr-action="profile">👤 Profilga o‘tish</button>
                ${row.lifecycle !== 'trial' && row.groups?.some(group => ['active', 'frozen'].includes(group.status))
                    ? '<button type="button" data-sr-action="cash">💵 To‘lov qabul qilish</button>' : ''}
                <button type="button" data-sr-action="edit">✏️ Tahrirlash</button>
                <button type="button" data-sr-action="add">➕ Guruhga qo‘shish</button>
                ${row.groups?.some(group => ['active', 'frozen'].includes(group.status))
                    ? '<button type="button" data-sr-action="freeze">⏸️ Muzlatish / davom ettirish</button>' : ''}
                ${row.groups?.some(group => ['active', 'frozen'].includes(group.status))
                    ? '<button type="button" data-sr-action="archive">🗃️ Guruhdan chiqarish</button>' : ''}
                <p role="alert" tabindex="-1" data-sr-action-error hidden></p>`;
            document.body.appendChild(actionDialog);
            const dialog = actionDialog;
            dialog.addEventListener('close', () => { dialog.remove(); if (actionDialog === dialog) actionDialog = null;
                if (trigger.isConnected) trigger.focus(); });
            dialog.querySelector('[data-sr-action-close]').onclick = () => dialog.close();
            dialog.querySelectorAll('[data-sr-action]').forEach(button => button.onclick = async () => {
                const action = button.dataset.srAction;
                if (action === 'profile') { dialog.close(); location.assign(`/students/${encodeURIComponent(row.id)}`); return; }
                if (action === 'cash') { dialog.close(); cash?.open(row.id, trigger); return; }
                if (action === 'edit') { dialog.close(); records?.open(row.id, trigger); return; }
                const error = dialog.querySelector('[data-sr-action-error]');
                dialog.setAttribute('aria-busy', 'true');
                dialog.querySelectorAll('button').forEach(item => { item.disabled = true; });
                try {
                    const profile = await request(`/api/students/${encodeURIComponent(row.id)}`, { timeout: 15000 });
                    if (profile?.student?.id !== row.id || profile.permissions?.canManage !== true) throw Error('Bu amal uchun ruxsat yo‘q.');
                    const live = profile.groups?.flatMap(group => (group.memberships || [])
                        .filter(member => ['active', 'frozen'].includes(member.status)).map(member => ({ group, member }))) || [];
                    if (action === 'add') { dialog.close(); membership?.openAdd(row.id, profile, trigger); return; }
                    if (!live.length) throw Error('Faol guruh a’zoligi topilmadi. Ro‘yxatni yangilang.');
                    if (action === 'freeze') {
                        if (live.length !== 1) throw Error('Bir nechta a’zolik bor. Profil orqali kerakli guruhni tanlang.');
                        dialog.close(); membership?.open(row.id, profile, live[0].group.id, live[0].member.id, trigger);
                    } else if (action === 'archive') {
                        if (profile.permissions?.canArchive !== true) throw Error('Bu amal uchun ruxsat yo‘q.');
                        dialog.close(); archive?.open(row.id, profile, trigger);
                    }
                } catch (err) {
                    error.textContent = err.message || 'Amalni ochib bo‘lmadi.'; error.hidden = false;
                    dialog.querySelectorAll('button').forEach(item => { item.disabled = false; }); error.focus();
                } finally { dialog.setAttribute('aria-busy', 'false'); }
            });
            dialog.showModal(); dialog.querySelector('[data-sr-action="profile"]').focus();
        }
        function bind(element) {
            element.addEventListener('input', event => {
                if (!event.target.matches('[data-roster-search]')) return;
                clearTimeout(timer); timer = setTimeout(() => changeFilter('q', event.target.value.trim()), 250);
            });
            element.addEventListener('change', event => {
                if (event.target.matches('[data-roster-column]')) {
                    const column = event.target.dataset.rosterColumn;
                    if (['phone', 'group', 'teacher', 'balance', 'note'].includes(column))
                        element.classList.toggle(`sr-hide-${column}`, !event.target.checked);
                }
                if (event.target.matches('[data-roster-balance]')) changeFilter('balanceState', event.target.value);
                if (event.target.matches('[data-roster-filter]')) changeFilter(event.target.dataset.rosterFilter, event.target.value);
                if (event.target.matches('[data-roster-all]')) {
                    for (const row of rows) event.target.checked ? selected.add(row.id) : selected.delete(row.id);
                    renderData();
                }
                if (event.target.matches('[data-roster-select]')) {
                    const id = event.target.dataset.rosterSelect;
                    event.target.checked ? selected.add(id) : selected.delete(id);
                    renderData();
                }
            });
            element.addEventListener('click', event => {
                const button = event.target.closest('button'); if (!button) return;
                if (button.hasAttribute('data-roster-refresh')) return refresh();
                if (button.hasAttribute('data-roster-create')) return openCreate();
                if (button.hasAttribute('data-roster-bulk-transfer')) return openBulkTransfer();
                if (button.hasAttribute('data-roster-message')) return openBulkMessage(button.dataset.rosterMessage);
                if (button.hasAttribute('data-roster-export')) return exportSelected(button.dataset.rosterExport);
                if (button.hasAttribute('data-roster-lifecycle')) return changeFilter('lifecycle', button.dataset.rosterLifecycle);
                if (button.hasAttribute('data-roster-course')) return changeFilter('courseId', button.dataset.rosterCourse);
                if (button.hasAttribute('data-roster-prev') && filters.page > 1) { filters.page--; selected.clear(); return refresh(); }
                if (button.hasAttribute('data-roster-next') && pagination && filters.page < pagination.totalPages) { filters.page++; selected.clear(); return refresh(); }
                const id = button.dataset.id;
                if (!validId(id) || !rows.some(row => row.id === id)) return;
                if (button.dataset.rosterAction === 'profile') location.assign(`/students/${encodeURIComponent(id)}`);
                if (button.dataset.rosterAction === 'cash' && ['admin', 'rop', 'boshliq'].includes(currentRole())) cash?.open(id, button);
                if (button.dataset.rosterAction === 'menu') openActions(rows.find(row => row.id === id), button);
            });
        }
        async function loadOptions() {
            try {
                const result = await request('/api/students/options');
                options = result;
                if (Array.isArray(result.courses)) courses = result.courses.filter(course => validId(course.id));
                renderCourses();
                renderOptions();
                if (pagination) renderData();
            } catch { getRoot().querySelector('[data-roster-status]').textContent = 'Filtr variantlari yuklanmadi; ro‘yxatni ko‘rish mumkin.'; }
        }
        function mount() {
            if (!getRoot()) return false;
            if (!mounted) { mounted = true; renderShell(); renderCourses(); loadOptions(); refresh(); }
            return true;
        }
        return { mount, refresh, queryString };
    }
    return { createController, queryString };
});
