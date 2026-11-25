(function (root) {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;',
        '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
    const money = value => `${Math.round(Number(value) || 0).toLocaleString('uz-UZ')} so‘m`;
    const user = () => typeof root.getCurrentUser === 'function' ? root.getCurrentUser() : null;
    const admin = () => ['admin', 'boshliq'].includes(user()?.role) && user()?.realRole !== 'administrator';
    const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent', year: 'numeric',
        month: '2-digit', day: '2-digit' }).format(new Date());
    const defaults = () => ({ start: `${today().slice(0, 7)}-01`, end: today() });
    const labels = { fixed: 'Asosiy fiksa', 'new-kpi': 'Yangi o‘quvchi KPI',
        'old-kpi': 'Eski o‘quvchi KPI', teacher: 'Dars/o‘quvchi haqi', bonus: 'Bonus',
        penalty: 'Jarima', 'penalty-reversal': 'Jarima qaytimi', advance: 'Avans' };
    const statuses = { draft: 'Kutilmoqda', approved: 'Tasdiqlangan', paid: 'To‘langan' };
    const issueLabels = { 'settings-missing': 'Bu xodimga stavka hali belgilangan emas.',
        'settings-change-within-period': 'Tanlangan davr ichida stavka almashadi. Davrni bo‘ling.',
        'sales-manager-link-missing': 'Xodimning Sotuv menejeri ID bog‘lanishi yo‘q.',
        'sales-scope-invalid': 'Lavozim uchun sotuv qamrovi noto‘g‘ri.',
        'teacher-rate-role-invalid': 'Ustoz stavkasi boshqa lavozimga qo‘yilgan.',
        'fixed-plan-role-invalid': 'Fiksa rejasi bu lavozimga tegishli emas.',
        'sales-kpi-role-invalid': 'Sotuv KPI boshqa lavozimga qo‘yilgan.',
        'total-overflow': 'Hisob summasi chegaradan oshgan.',
        'duplicate-payroll-source': 'Bir maosh manbasi takrorlandi.',
        'refund-source-unclear': 'Qaytarimning asl to‘lovi aniqlanmadi.',
        'refund-charge-ambiguous': 'Qaytarilgan to‘lov bir nechta davrni qoplagan; taqsimotni tekshiring.',
        'refund-allocation-invalid': 'Qaytarimning saqlangan taqsimoti to‘lovga mos kelmadi.',
        'refund-or-invalid-ledger': 'Kassa yozuvida yaroqsiz summa bor.',
        'invalid-ledger-date-or-id': 'Kassa sanasi yoki ID raqami noto‘g‘ri.',
        'teacher-assignment-review': 'Ustoz tayinlanish tarixini tekshiring.',
        'teacher-payment-assignment-review': 'Ustoz almashuvidan keyin kelgan to‘lov ulushini qo‘lda tekshiring.',
        'sales-ledger-too-large': 'Kassa yozuvlari ko‘p; hisobni bo‘lib tekshiring.',
        'teacher-ledger-too-large': 'Ustoz kassa yozuvlari ko‘p; hisobni bo‘lib tekshiring.' };
    const detailText = item => {
        const detail = item.detail || {};
        if (detail.reason) return `${detail.reason}${detail.actor ? ` · ${detail.actor}` : ''}`;
        if (item.paymentId) return `To‘lov ulushi: ${money(detail.paidPortion || 0)}`
            + (detail.originalCashDate && detail.originalCashDate !== item.sourceDate
                ? ` · Kassa sanasi: ${detail.originalCashDate}` : '')
            + (detail.missed ? ` · ${detail.missed} dars qoldirilgan` : '');
        if (detail.reviewId) return `${detail.month} oyi qo‘lda tasdiqlangan: ${detail.coveredDays}/${detail.daysInMonth} kun`;
        if (detail.lessonStatus) return `Davomat: ${detail.lessonStatus}`;
        if (detail.targetNewStudents !== undefined)
            return `Reja: ${detail.newStudents}/${detail.targetNewStudents} yangi o‘quvchi · oylik stavka: ${money(detail.monthlyAmount)}`;
        if (detail.monthlyAmount !== undefined) return `Oylik stavka: ${money(detail.monthlyAmount)}`;
        return '—';
    };
    const request = (path, options) => root.apiFetch(path, options);
    const query = period => `start=${encodeURIComponent(period.start)}&end=${encodeURIComponent(period.end)}`;
    const feedback = (node, message, error = false) => { node.textContent = message; node.classList.toggle('salary-error', error); };

    function view(data, canManage) {
        if (!data?.employee) return '<p role="alert">Maosh javobi noto‘g‘ri.</p>';
        const t = data.totals;
        const issues = data.issues || [];
        const head = `<div class="salary-summary-head"><div><h2>${esc(data.employee.name)}</h2>
            <p>${esc(data.employee.role)} · ${esc(data.period.start)} — ${esc(data.period.end)}</p></div>
            <span class="salary-state salary-state-${esc(data.status)}">${statuses[data.status] || 'Tekshirilmoqda'}</span></div>`;
        const warnings = issues.length ? `<div class="salary-review" role="alert"><strong>Tasdiqdan oldin tekshiring</strong><ul>
            ${issues.map(issue => { const parts = issue.split(':');
                const refundId = parts[0] === 'refund-charge-ambiguous' ? parts.at(-1) : '';
                return `<li>${esc(issueLabels[parts[0]] || issue)}${parts.length > 1
                    ? ` (${esc(parts.slice(1).join(':'))})` : ''}${canManage && /^\d+$/.test(refundId)
                    ? ` <button type="button" data-salary-refund="${esc(refundId)}">Taqsimlash</button>` : ''}</li>`;
            }).join('')}</ul></div>` : '';
        if (!t) return `${head}${warnings}<p class="salary-muted">Stavka va dalillar kiritilgach hisob shu yerda ko‘rinadi.</p>`;
        const summary = `<div class="salary-total"><span>Qo‘lga tegadigani</span><strong>${money(t.total)}</strong></div>
            <div class="salary-breakdown">
            <div>Fiksa <strong>${money(t.fixed)}</strong></div><div>Yangi o‘quvchilar <strong>${money(t.newKpi)}</strong></div>
            <div>Eski o‘quvchilar <strong>${money(t.oldKpi)}</strong></div><div>Ustoz haqi <strong>${money(t.teacher)}</strong></div>
            <div>Bonuslar <strong>${money(t.bonus)}</strong></div><div>Jarimalar <strong>${t.penalty ? '−' : ''}${money(t.penalty)}</strong></div>
            <div>Jarima qaytimi <strong>${money(t.penaltyReversal || 0)}</strong></div>
            <div>Avanslar <strong>${t.advance ? '−' : ''}${money(t.advance)}</strong></div></div>`;
        const actions = canManage ? `<div class="salary-actions">
            ${data.status === 'draft' && !issues.length && data.basisHash
                ? '<button type="button" data-salary-action="approve">Hisobni tasdiqlash</button>' : ''}
            ${data.status === 'approved' ? '<button type="button" data-salary-action="paid">To‘lovni qayd etish</button>' : ''}
            </div>` : '';
        const rows = (data.items || []).map(item => `<tr><td>${esc(item.sourceDate)}</td>
            <td>${esc(labels[item.kind] || item.kind)}</td>
            <td>${item.studentId ? `<a href="/students/${encodeURIComponent(item.studentId)}">${esc(item.studentId)}</a>` : '—'}</td>
            <td>${item.paymentId ? `#${esc(item.paymentId)}` : '—'}</td>
            <td>${esc(detailText(item))}</td>
            <td class="${item.amount < 0 ? 'salary-minus' : 'salary-plus'}">${item.amount < 0 ? '−' : '+'}${money(Math.abs(item.amount))}</td></tr>`).join('');
        return `${head}${warnings}${summary}${actions}<details class="salary-items"><summary>Hisob dalillari (${(data.items || []).length})</summary>
            <div class="salary-table-wrap"><table><thead><tr><th>Sana</th><th>Manba</th><th>O‘quvchi</th><th>To‘lov ID</th><th>Asos</th><th>Summa</th></tr></thead>
            <tbody>${rows || '<tr><td colspan="6">Hozircha hisob satrlari yo‘q</td></tr>'}</tbody></table></div></details>`;
    }
    function modal(title, fields, onSubmit) {
        const dialog = document.createElement('dialog');
        dialog.className = 'salary-dialog';
        dialog.setAttribute('aria-label', title);
        dialog.innerHTML = `<form method="dialog"><div class="salary-dialog-head"><h2>${esc(title)}</h2>
            <button type="button" data-close aria-label="Yopish">✕</button></div>${fields}
            <p role="alert" class="salary-form-error" tabindex="-1"></p>
            <div class="salary-dialog-actions"><button type="button" data-close>Bekor qilish</button>
            <button type="submit">Saqlash</button></div></form>`;
        document.body.appendChild(dialog);
        const form = dialog.querySelector('form');
        let busy = false;
        dialog.querySelectorAll('[data-close]').forEach(button => button.onclick = () => { if (!busy) dialog.close(); });
        dialog.addEventListener('cancel', event => { if (busy) event.preventDefault(); });
        dialog.addEventListener('close', () => dialog.remove());
        form.onsubmit = async event => {
            event.preventDefault(); if (busy) return;
            busy = true; form.querySelector('button[type="submit"]').disabled = true;
            const error = form.querySelector('.salary-form-error'); error.textContent = '';
            try { await onSubmit(form); dialog.close(); }
            catch (e) { error.textContent = e.message || 'Amal bajarilmadi'; error.focus(); }
            finally { busy = false; if (dialog.open) form.querySelector('button[type="submit"]').disabled = false; }
        };
        dialog.showModal(); return dialog;
    }
    const actorHeaders = () => ({ 'X-Salary-Actor-Id': user()?.id || '' });
    function mountMine(rootNode) {
        if (!rootNode) return;
        const p = defaults();
        rootNode.innerHTML = `<section class="salary-workspace"><div class="salary-toolbar"><label>Boshlanish
            <input type="date" name="salaryStart" value="${p.start}"></label><label>Tugash
            <input type="date" name="salaryEnd" value="${p.end}"></label>
            <button type="button" data-salary-refresh>Yangilash</button></div>
            <p class="salary-notice" role="status" aria-live="polite"></p><div data-salary-detail>Maosh yuklanmoqda…</div></section>`;
        const detail = rootNode.querySelector('[data-salary-detail]');
        const notice = rootNode.querySelector('.salary-notice');
        let seq = 0;
        async function load() {
            const period = { start: rootNode.querySelector('[name=salaryStart]').value,
                end: rootNode.querySelector('[name=salaryEnd]').value };
            const mySeq = ++seq; detail.textContent = 'Hisob yangilanmoqda…'; feedback(notice, 'Hisob yangilanmoqda…');
            try {
                const data = await request(`/api/salaries/me?${query(period)}`);
                if (mySeq !== seq || !rootNode.isConnected) return;
                detail.innerHTML = view(data, false); feedback(notice, '');
            } catch (e) { if (mySeq === seq) feedback(notice, e.message || 'Maosh yuklanmadi', true); }
        }
        rootNode.querySelector('[data-salary-refresh]').onclick = load;
        rootNode.querySelectorAll('input[type=date]').forEach(el => el.onchange = load);
        load();
        const refreshTimer = setInterval(() => {
            if (!rootNode.isConnected) { clearInterval(refreshTimer); return; }
            if (!document.hidden && rootNode.offsetParent !== null) load();
        }, 45000);
    }
    async function mountFinance(rootNode) {
        if (!rootNode) return;
        if (!admin()) { rootNode.innerHTML = '<p class="salary-review">Maoshlarni faqat rahbar yoki vakolatli admin ko‘radi.</p>'; return; }
        const p = defaults();
        rootNode.innerHTML = `<section class="salary-workspace"><div class="salary-toolbar"><label>Xodim
            <select name="salaryEmployee"><option value="">Yuklanmoqda…</option></select></label>
            <label>Boshlanish<input type="date" name="salaryStart" value="${p.start}"></label>
            <label>Tugash<input type="date" name="salaryEnd" value="${p.end}"></label>
            <button type="button" data-salary-refresh>Yangilash</button>
            <button type="button" data-salary-settings>Stavka konstruktori</button>
            <button type="button" data-salary-adjust>Bonus / avans</button></div>
            <p class="salary-notice" role="status" aria-live="polite"></p>
            <div data-salary-detail>Maosh yuklanmoqda…</div></section>`;
        const select = rootNode.querySelector('[name=salaryEmployee]');
        const detail = rootNode.querySelector('[data-salary-detail]');
        const notice = rootNode.querySelector('.salary-notice');
        let options = null, current = null, seq = 0;
        const selectedEmployee = () => options?.employees.find(e => e.id === select.value);
        const period = () => ({ start: rootNode.querySelector('[name=salaryStart]').value,
            end: rootNode.querySelector('[name=salaryEnd]').value });
        async function load() {
            const employee = selectedEmployee(); if (!employee) return;
            const mySeq = ++seq; current = null; detail.textContent = 'Hisob yangilanmoqda…';
            feedback(notice, 'Hisob yangilanmoqda…');
            try {
                const data = await request(`/api/salaries/employees/${encodeURIComponent(employee.id)}?${query(period())}`);
                if (mySeq !== seq || !rootNode.isConnected) return;
                current = data; detail.innerHTML = view(data, true); feedback(notice, '');
            } catch (e) { if (mySeq === seq) feedback(notice, e.message || 'Maosh yuklanmadi', true); }
        }
        rootNode.querySelector('[data-salary-refresh]').onclick = load;
        select.onchange = load;
        rootNode.querySelectorAll('input[type=date]').forEach(el => el.onchange = load);
        rootNode.querySelector('[data-salary-settings]').onclick = () => openSettings();
        rootNode.querySelector('[data-salary-adjust]').onclick = () => openAdjustment();
        detail.onclick = event => {
            const refundId = event.target.closest('[data-salary-refund]')?.dataset.salaryRefund;
            if (refundId) { openRefundReview(refundId); return; }
            const action = event.target.closest('[data-salary-action]')?.dataset.salaryAction;
            if (action === 'approve') openApproval();
            if (action === 'paid') openPaid();
        };
        try {
            options = await request('/api/salaries/options');
            if (!rootNode.isConnected) return;
            select.innerHTML = options.employees.map(e => `<option value="${esc(e.id)}">${esc(e.name)} · ${esc(e.role)}</option>`).join('');
            if (!options.employees.length) { detail.textContent = 'HR bo‘limida xodim yo‘q.'; return; }
            await load();
            const refreshTimer = setInterval(() => {
                if (!rootNode.isConnected) { clearInterval(refreshTimer); return; }
                if (!document.hidden && rootNode.classList.contains('active')) load();
            }, 45000);
        } catch (e) { feedback(notice, e.message || 'Xodimlar yuklanmadi', true); }
        function openApproval() {
            if (!current || current.status !== 'draft' || current.issues?.length || !current.basisHash) return;
            const snapshot = current;
            modal('Maoshni tasdiqlash', `<p>${esc(snapshot.employee.name)} · ${esc(snapshot.period.start)} — ${esc(snapshot.period.end)}</p>
                <p><strong>${money(snapshot.totals.total)}</strong></p><p>Dalillar qayta hisoblanadi; tasdiqdan keyin vedomost qulflanadi.</p>
                <label>Tasdiqlash uchun TASDIQLAYMAN deb yozing<input name="confirmation" required autocomplete="off"></label>`,
            async form => {
                if (form.elements.confirmation.value !== 'TASDIQLAYMAN') throw Error('TASDIQLAYMAN deb yozing');
                await request('/api/salaries/approve', { method: 'POST', headers: actorHeaders(), body: JSON.stringify({
                    employeeId: snapshot.employee.id, start: snapshot.period.start,
                    end: snapshot.period.end, basisHash: snapshot.basisHash }) });
                await load();
            });
        }
        function openPaid() {
            if (!current?.payrollId || current.status !== 'approved') return;
            const snapshot = current;
            modal('Amalga oshirilgan to‘lovni qayd etish', `<p>${esc(snapshot.employee.name)}: <strong>${money(snapshot.totals.total)}</strong></p>
                <p>Bu amal bank yoki kassada allaqachon bajarilgan to‘lovni qayd etadi.</p>
                <label>To‘lov sanasi<input name="paidDate" type="date" value="${today()}" required></label>
                <label>Usuli<select name="method"><option value="bank">Bank</option><option value="cash">Naqd kassa</option></select></label>
                <label>Dalil/operatsiya raqami<input name="reference" minlength="5" maxlength="200" required></label>`,
            async form => {
                await request(`/api/salaries/${encodeURIComponent(snapshot.payrollId)}/paid`, {
                    method: 'POST', headers: actorHeaders(), body: JSON.stringify({
                        paidDate: form.elements.paidDate.value, method: form.elements.method.value,
                        reference: form.elements.reference.value, expectedVersion: snapshot.version }) });
                await load();
            });
        }
        function openAdjustment() {
            const employee = selectedEmployee(); if (!employee) return;
            modal('Bonus yoki avans', `<p>${esc(employee.name)}</p><label>Tur<select name="kind">
                <option value="bonus">Bonus</option><option value="advance">Avans</option></select></label>
                <label>Sana<input name="date" type="date" value="${today()}" required></label>
                <label>Summa, so‘m<input name="amount" type="number" min="1" max="1000000000" required></label>
                <label>Asos<input name="reason" minlength="5" maxlength="500" required></label>`,
            async form => {
                await request('/api/salaries/adjustments', { method: 'POST', headers: actorHeaders(),
                    body: JSON.stringify({ employeeId: employee.id, kind: form.elements.kind.value,
                        date: form.elements.date.value, amount: Number(form.elements.amount.value),
                        reason: form.elements.reason.value }) });
                await load();
            });
        }
        async function openRefundReview(refundId) {
            try {
                const review = await request(`/api/salaries/refund-reviews/${encodeURIComponent(refundId)}`);
                const existing = new Map((review.allocations || []).map(item => [String(item.chargeId),item.amount]));
                modal('Qaytarimni davrlarga taqsimlash',
                    `<p>O‘quvchi: ${esc(review.studentId)} · qaytarim #${esc(refundId)} · ${esc(review.date)}</p>
                    <p>Taqsimlanadigan summa: <strong>${money(review.remaining)}</strong>.</p>
                    ${(review.candidates || []).map(candidate => `<label>
                        Davr ${esc(candidate.periodIndex ?? '—')} · ${esc(candidate.chargeDate)} ·
                        to‘lov #${esc(candidate.chargeId)} (ko‘pi ${money(candidate.covered)})
                        <input data-refund-charge="${esc(candidate.chargeId)}" type="number" min="0"
                            max="${Number(candidate.covered)}" step="1"
                            value="${Number(existing.get(String(candidate.chargeId)) || 0)}" required>
                    </label>`).join('')}
                    <label>Qaror sababi<input name="reason" minlength="10" maxlength="500" required></label>`,
                async form => {
                    const allocations = [...form.querySelectorAll('[data-refund-charge]')]
                        .map(input => ({ chargeId: input.dataset.refundCharge, amount: Number(input.value) }))
                        .filter(item => item.amount > 0);
                    if (allocations.reduce((sum,item) => sum + item.amount,0) !== review.remaining)
                        throw Error(`Ulushlar yig‘indisi ${money(review.remaining)} bo‘lishi kerak`);
                    await request('/api/salaries/refund-reviews', { method: 'POST', headers: actorHeaders(),
                        body: JSON.stringify({ refundId, allocations, expectedRevision: review.revision,
                            reason: form.elements.reason.value }) });
                    await load();
                });
            } catch (error) { feedback(notice,error.message || 'Qaytarim ochilmadi',true); }
        }
        async function openSettings() {
            const employee = selectedEmployee(); if (!employee) return;
            const planEligible = ['rop', 'sotuv-menejeri', 'administrator'].includes(employee.role);
            const dialog = modal('Maosh stavkasi', `<p>${esc(employee.name)} uchun stavka. Foiz 1.5 = 1.5%.</p>
                <label>Daraja<select name="ownerKind"><option value="employee">Shu xodim</option><option value="role">Butun lavozim</option></select></label>
                <label>Amal qilish sanasi<input name="effectiveFrom" type="date" value="${today().slice(0, 7)}-01" required></label>
                <label>Oylik fiksa<input name="fixedAmount" type="number" min="0" max="1000000000" required></label>
                ${planEligible ? `<label>Fiksani reja bilan hisoblash<input name="fixedPlanEnabled" type="checkbox"></label>
                <fieldset data-fixed-plan-fields hidden><legend>Yangi o‘quvchilar rejasi</legend>
                    <label>Reja soni<input name="targetNewStudents" type="number" min="1" max="10000" value="1"></label>
                    <label>Reja bajarilsa<input name="metAmount" type="number" min="0" max="1000000000" value="0"></label>
                    <label>Reja bajarilmasa<input name="missedAmount" type="number" min="0" max="1000000000" value="0"></label>
                </fieldset>` : ''}
                <div class="salary-form-grid"><label>Yangi o‘quvchi KPI<select name="newMode"><option value="off">Yo‘q</option><option value="fixed">Fiks summa</option><option value="percent">Foiz</option></select></label>
                <label>Stavka<input name="newValue" type="number" min="0" step="0.01" value="0" required></label>
                <label>Eski o‘quvchi KPI<select name="oldMode"><option value="off">Yo‘q</option><option value="fixed">Fiks summa</option><option value="percent">Foiz</option></select></label>
                <label>Stavka<input name="oldValue" type="number" min="0" step="0.01" value="0" required></label>
                <label>Yarim to‘lov<select name="splitPolicy"><option value="proportional">Mutanosib</option><option value="full-first">Birinchi to‘lovda to‘liq</option></select></label>
                <label>Sotuv qamrovi<select name="scopeMode"><option value="own">O‘zi</option><option value="all">Barcha sotuvchilar</option>
                    <option value="selected">Tanlanganlar</option><option value="direct-reception">Qabulxona to‘g‘ridan-to‘g‘ri</option></select></label>
                <label>Tanlangan sotuvchilar<select name="managerIds" multiple size="4">${options.managers.map(m =>
                    `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join('')}</select></label>
                <label>Ustoz haqi<select name="teacherMode"><option value="off">Yo‘q</option><option value="student-fixed">O‘quvchibay</option>
                    <option value="student-percent">To‘lov foizi</option></select></label>
                <label>Ustoz stavkasi<input name="teacherValue" type="number" min="0" step="0.01" value="0" required></label>
                <label>Reja darslar<input name="expectedLessons" type="number" min="1" max="31" value="12" required></label>
                <label>Faqat qatnashgan darslar<input name="attendanceOnly" type="checkbox"></label>
                <label>3 tadan ortiq qoldirish filtri<input name="absenceThreshold" type="checkbox"></label></div>
                ${(['oqituvchi','ingliz-oqituvchi','rus-oqituvchi','yordamchi','head-of-teachers'].includes(employee.role)
                    && (options.courses || []).length) ? `<details class="salary-course-rates"><summary>Kurslar bo‘yicha alohida ustoz stavkalari</summary>
                    <p>«Umumiy stavka» tanlansa yuqoridagi stavka ishlatiladi. Foiz uchun 1.5 = 1.5%.</p>
                    ${(options.courses || []).map(course => `<div data-salary-course="${esc(course.id)}" class="salary-form-grid">
                        <label>${esc(course.name)}${course.archived ? ' (arxiv)' : ''}<select data-course-mode>
                            <option value="inherit">Umumiy stavka</option><option value="off">Yo‘q</option>
                            <option value="student-fixed">O‘quvchibay</option><option value="student-percent">To‘lov foizi</option>
                        </select></label><label>Stavka<input data-course-value type="number" min="0" step="0.01" value="0"></label>
                    </div>`).join('')}</details>` : ''}`,
            async form => {
                const ownerKind = form.elements.ownerKind.value;
                const ownerId = ownerKind === 'role' ? employee.role : employee.id;
                const configuration = await request(`/api/salaries/settings/${encodeURIComponent(ownerKind)}/${encodeURIComponent(ownerId)}`);
                const revision = configuration.versions.find(v => v.effective_from === form.elements.effectiveFrom.value)?.revision;
                const rate = prefix => { const mode = form.elements[`${prefix}Mode`].value;
                    return { mode, value: mode === 'percent'
                        ? Math.round(Number(form.elements[`${prefix}Value`].value) * 100)
                        : Math.round(Number(form.elements[`${prefix}Value`].value)) }; };
                const mode = form.elements.teacherMode.value;
                const courseRates = [...form.querySelectorAll('[data-salary-course]')].flatMap(row => {
                    const selectedMode = row.querySelector('[data-course-mode]').value;
                    if (selectedMode === 'inherit') return [];
                    const rawValue = Number(row.querySelector('[data-course-value]').value);
                    return [{ courseId: row.dataset.salaryCourse, mode: selectedMode,
                        value: selectedMode === 'off' ? 0 : selectedMode === 'student-percent'
                            ? Math.round(rawValue * 100) : Math.round(rawValue) }];
                });
                await request('/api/salaries/settings', { method: 'PUT', headers: actorHeaders(), body: JSON.stringify({
                    ownerKind, ownerId, effectiveFrom: form.elements.effectiveFrom.value,
                    ...(revision ? { expectedRevision: revision } : {}), rules: {
                        fixedAmount: Number(form.elements.fixedAmount.value), newKpi: rate('new'), oldKpi: rate('old'),
                        fixedPlan: form.elements.fixedPlanEnabled?.checked ? {
                            targetNewStudents: Number(form.elements.targetNewStudents.value),
                            metAmount: Number(form.elements.metAmount.value),
                            missedAmount: Number(form.elements.missedAmount.value),
                        } : null,
                        splitPolicy: form.elements.splitPolicy.value,
                        scope: { mode: form.elements.scopeMode.value,
                            managerIds: [...form.elements.managerIds.selectedOptions].map(option => option.value) },
                        teacher: { mode, value: mode === 'student-percent'
                            ? Math.round(Number(form.elements.teacherValue.value) * 100)
                            : Math.round(Number(form.elements.teacherValue.value)),
                        attendanceOnly: form.elements.attendanceOnly.checked,
                        expectedLessons: Number(form.elements.expectedLessons.value), courseRates },
                        absenceThreshold: form.elements.absenceThreshold.checked ? 3 : null,
                    },
                }) });
                await load();
            });
            const form = dialog.querySelector('form');
            if (planEligible) {
                const togglePlan = () => { form.querySelector('[data-fixed-plan-fields]').hidden
                    = !form.elements.fixedPlanEnabled.checked; };
                form.elements.fixedPlanEnabled.onchange = togglePlan;
                togglePlan();
            }
            let configSeq = 0;
            async function fill() {
                const mySeq = ++configSeq, kind = form.elements.ownerKind.value;
                const ownerId = kind === 'role' ? employee.role : employee.id;
                try {
                    const data = await request(`/api/salaries/settings/${encodeURIComponent(kind)}/${encodeURIComponent(ownerId)}`);
                    if (mySeq !== configSeq || !dialog.open) return;
                    const version = data.versions.find(v => v.effective_from <= form.elements.effectiveFrom.value);
                    const r = version?.rules; if (!r) return;
                    form.elements.fixedAmount.value = r.fixedAmount;
                    if (planEligible) {
                        form.elements.fixedPlanEnabled.checked = Boolean(r.fixedPlan);
                        form.elements.targetNewStudents.value = r.fixedPlan?.targetNewStudents ?? 1;
                        form.elements.metAmount.value = r.fixedPlan?.metAmount ?? 0;
                        form.elements.missedAmount.value = r.fixedPlan?.missedAmount ?? 0;
                        form.querySelector('[data-fixed-plan-fields]').hidden = !r.fixedPlan;
                    }
                    for (const prefix of ['new', 'old']) {
                        const value = r[`${prefix}Kpi`]; form.elements[`${prefix}Mode`].value = value.mode;
                        form.elements[`${prefix}Value`].value = value.mode === 'percent' ? value.value / 100 : value.value;
                    }
                    form.elements.splitPolicy.value = r.splitPolicy;
                    form.elements.scopeMode.value = r.scope.mode;
                    [...form.elements.managerIds.options].forEach(option => { option.selected = r.scope.managerIds.includes(option.value); });
                    form.elements.teacherMode.value = r.teacher.mode;
                    form.elements.teacherValue.value = r.teacher.mode === 'student-percent'
                        ? r.teacher.value / 100 : r.teacher.value;
                    form.elements.attendanceOnly.checked = r.teacher.attendanceOnly;
                    form.elements.expectedLessons.value = r.teacher.expectedLessons;
                    form.querySelectorAll('[data-salary-course]').forEach(row => {
                        const rate = (r.teacher.courseRates || []).find(value =>
                            value.courseId === row.dataset.salaryCourse);
                        row.querySelector('[data-course-mode]').value = rate?.mode || 'inherit';
                        row.querySelector('[data-course-value]').value = rate?.mode === 'student-percent'
                            ? rate.value / 100 : rate?.value ?? 0;
                    });
                    form.elements.absenceThreshold.checked = r.absenceThreshold === 3;
                } catch (e) { form.querySelector('.salary-form-error').textContent = e.message; }
            }
            form.elements.ownerKind.onchange = fill;
            form.elements.effectiveFrom.onchange = fill;
            fill();
        }
    }
    root.SalaryPayroll = { mountMine, mountFinance, view };
})(window);
