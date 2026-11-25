(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentProfileView') : root.StudentProfileView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentRefundView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (profile) {
    'use strict';
    const { esc, money } = profile;
    const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    const numericId = value => typeof value === 'string' && /^[1-9]\d*$/.test(value);
    const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
    const methods = ['cash','card','bank','payme','click','uzum','humo'];
    function valid(data, studentId) {
        return data?.student?.id === studentId && typeof data.student.name === 'string' && id(data.actorId)
            && /^\d{4}-\d{2}-\d{2}$/.test(data.today || '') && typeof data.canApprove === 'boolean'
            && Array.isArray(data.methods) && data.methods.length === 7
            && new Set(data.methods.map(m=>m.id)).size === 7
            && data.methods.every(m=>methods.includes(m.id) && typeof m.label === 'string' && m.label.length < 100)
            && Array.isArray(data.payments) && data.payments.length <= 100
            && new Set(data.payments.map(p=>p.id)).size === data.payments.length
            && data.payments.every(p=>numericId(p.id) && p.studentId === studentId && id(p.groupId) && id(p.memberId)
                && Number.isSafeInteger(p.amount) && p.amount > 0 && Number.isSafeInteger(p.remaining)
                && p.remaining >= 0 && p.remaining <= p.amount && uuid(p.receiptId)
                && (p.groupName === null || typeof p.groupName === 'string') && /^\d{4}-\d{2}-\d{2}$/.test(p.date))
            && Array.isArray(data.requests) && data.requests.length <= 100
            && new Set(data.requests.map(r=>r.id)).size === data.requests.length
            && data.requests.every(r=>uuid(r.id) && numericId(r.originalPaymentId) && Number.isSafeInteger(r.amount)
                && r.amount > 0 && ['pending','approved','rejected'].includes(r.state)
                && Number.isSafeInteger(r.revision) && r.revision > 0 && typeof r.reason === 'string' && r.reason.length <= 500)
            && Number.isSafeInteger(data.page) && data.page >= 1 && Number.isSafeInteger(data.requestPage)
            && data.requestPage >= 1 && Number.isSafeInteger(data.pageSize) && data.pageSize >= 1 && data.pageSize <= 100
            && typeof data.hasMorePayments === 'boolean' && typeof data.hasMoreRequests === 'boolean';
    }
    function render(data, { selectedRequest = null, decision = 'approve', pendingRequest = null, pendingDecision = null } = {}) {
        const selected = data.requests.find(r=>r.id===selectedRequest) || null;
        const paymentOptions = data.payments.map(p => `<option value="${esc(p.id)}"${p.remaining < 1 && p.id !== pendingRequest?.body.originalPaymentId ? ' disabled' : ''}>
            #${esc(p.id)} · ${esc(p.groupName || p.groupId)} · ${esc(p.date)} · ${esc(money(p.remaining))} qoldiq</option>`).join('');
        return `<div class="rf-content"><p role="status" data-rf-notice></p><p class="sp-muted">Qaytarish asl to‘lovga ulanadi. So‘rovning o‘zi pul chiqarib yubormaydi.</p>
            <form data-rf-request-form><fieldset data-rf-request-fields>
                <label>Talaba<input value="${esc(data.student.name)}" readonly></label>
                <label>Asl to‘lov<select name="originalPaymentId" required>${paymentOptions}</select></label>
                <label>Qaytarish summasi (so‘m)<input name="amount" inputmode="numeric" autocomplete="off" required></label>
                <label>Qaytarish sababi<textarea name="reason" maxlength="500" rows="3" required></textarea></label>
                </fieldset><p role="alert" data-rf-request-error tabindex="-1" hidden></p>
                <p role="status" data-rf-request-status></p>
                <button class="sp-primary" type="submit" data-rf-request-submit>Qaytarish so‘rovini yuborish</button>
            </form>
            <section aria-labelledby="rf-list-title"><h3 id="rf-list-title">Qaytarish so‘rovlari</h3>
                ${data.requests.length ? `<div class="rf-list">${data.requests.map(r=>`<article class="rf-item">
                    <p><strong>#${esc(r.originalPaymentId)} · ${esc(money(r.amount))}</strong> <span class="rf-status">${r.state==='pending'?'Kutilmoqda':r.state==='approved'?'Tasdiqlandi':'Rad etildi'}</span></p>
                    <p>${esc(r.reason)}</p><p class="sp-muted">${esc(r.requestedAt || '')}</p>
                    ${data.canApprove && r.state === 'pending' ? `<button type="button" data-rf-select="${esc(r.id)}" data-rf-action="approve">Tasdiqlash</button>
                    <button type="button" data-rf-select="${esc(r.id)}" data-rf-action="reject">Rad etish</button>` : ''}
                    </article>`).join('')}</div>` : '<p role="status">Qaytarish so‘rovi yo‘q.</p>'}
                <nav aria-label="Qaytarish so‘rovlari sahifalari"><button type="button" data-rf-requests-page="prev"${data.requestPage===1?' disabled':''}>Oldingi</button>
                    <span>${data.requestPage}</span><button type="button" data-rf-requests-page="next"${!data.hasMoreRequests?' disabled':''}>Keyingi</button></nav>
            </section>
            <nav aria-label="To‘lovlar sahifalari"><button type="button" data-rf-payments-page="prev"${data.page===1?' disabled':''}>Oldingi to‘lovlar</button>
                <span>${data.page}</span><button type="button" data-rf-payments-page="next"${!data.hasMorePayments?' disabled':''}>Keyingi to‘lovlar</button></nav>
            ${data.canApprove && selected?.state === 'pending' ? `<form data-rf-decision-form><fieldset data-rf-decision-fields>
                <legend>Asl to‘lov #${esc(selected.originalPaymentId)} · ${decision==='approve'?'Tasdiqlash':'Rad etish'}</legend>
                ${decision==='approve' ? `<fieldset class="sc-methods"><legend>Pul qaytarish usuli — qo‘lda qayd etish</legend>
                    ${data.methods.map(m=>`<label><input type="radio" name="method" value="${esc(m.id)}"${m.id==='cash'?' checked':''}> ${esc(m.label)}</label>`).join('')}</fieldset>` : ''}
                <label>Qaror sababi<textarea name="decisionReason" maxlength="500" rows="3" required></textarea></label>
                ${decision==='approve' ? '<label><input type="checkbox" name="confirmed" required> Asl to‘lov va qaytariladigan summani tekshirdim</label>' : ''}
                </fieldset><p role="alert" data-rf-decision-error tabindex="-1" hidden></p>
                <p role="status" data-rf-decision-status></p><button type="submit" class="sp-primary" data-rf-decision-submit>${decision==='approve'?'Qaytarishni tasdiqlash':'So‘rovni rad etish'}</button>
                </form>` : ''}
            ${pendingRequest || pendingDecision ? '<p class="sp-muted">Natijasi noma’lum so‘rov ayni kalit bilan tekshiriladi.</p>' : ''}
            </div>`;
    }
    return { valid,render,esc,money,uuid,numericId };
});
