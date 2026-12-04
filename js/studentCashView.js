(function (root, factory) {
    const api = factory(typeof module === 'object' && module.exports ? require('./studentProfileView') : root.StudentProfileView);
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentCashView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (profile) {
    'use strict';
    const { esc, money } = profile;
    const methods = ['cash', 'card', 'bank', 'payme', 'click', 'uzum', 'humo'];
    const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    function valid(data, studentId) {
        return data?.student?.id === studentId && typeof data.student.name === 'string' && validId(data.actorId)
            && /^\d{4}-\d{2}-\d{2}$/.test(data.today || '') && data.minPaymentAmount === 1000
            && Array.isArray(data.methods) && data.methods.length === 7 && new Set(data.methods.map(m => m.id)).size === 7
            && data.methods.every(m => methods.includes(m.id) && typeof m.label === 'string' && m.label.length < 100)
            && Array.isArray(data.memberships) && data.memberships.length <= 500 && new Set(data.memberships.map(m => m.memberId)).size === data.memberships.length
            && data.memberships.every(m => validId(m.memberId) && validId(m.groupId) && typeof m.canPay === 'boolean'
                && (m.balance?.amount === null || Number.isSafeInteger(m.balance?.amount))
                && (!m.canPay || Number.isSafeInteger(m.maxPaymentAmount) && m.maxPaymentAmount >= 1000 && m.maxPaymentAmount <= 100000000));
    }
    function form(data, pending, operation = 'payment') {
        const debit = operation === 'debit';
        return `<form data-sc-form><fieldset data-sc-fields><label>Talaba<input value="${esc(data.student.name)}" readonly></label>
            <label>Guruh<select name="memberId" required>${data.memberships.map(m => `<option value="${esc(m.memberId)}"${!(debit ? m.canDebit : m.canPay) && m.memberId !== pending?.body.memberId ? ' disabled' : ''}>${esc(m.groupName || m.groupId)}${m.status === 'archived' ? ' · Arxivdagi qarz' : m.status === 'frozen' ? ' · Muzlatilgan' : ''}</option>`).join('')}</select></label>
            <p class="sp-muted">Bazaga yozilgan a’zolik balansi (abonent qarzi prognozidan farq qilishi mumkin):</p><p class="sp-balance" data-sc-balance></p>
            ${debit ? '<p class="sp-muted">Bu amal qarzdorlikni oshiradi. Kassaga pul tushumi yoki to‘lov cheki yaratilmaydi.</p>' : `<fieldset class="sc-methods"><legend>To‘lov usuli — qo‘lda qayd etish</legend>${data.methods.map(m => `<label><input type="radio" name="method" value="${esc(m.id)}"${m.id === 'cash' ? ' checked' : ''}> ${esc(m.label)}</label>`).join('')}</fieldset>`}
            <label>Miqdor (so‘m)<input name="amount" type="text" inputmode="numeric" autocomplete="off" required aria-describedby="sc-amount-help"></label>
            <p class="sp-muted" id="sc-amount-help">${debit ? '1–100 000 000 so‘m. Sabab majburiy; arxivlangan a’zolikka qarz qo‘shilmaydi.' : '1 000–100 000 000 so‘m. Arxivlangan a’zolik uchun faqat aniq qolgan qarz.'}</p>
            <label>Sana<input name="date" type="date" value="${esc(data.today)}" max="${esc(data.today)}" required></label>
            ${!debit && data.twoSix?.required ? `<label class="sc-twosix">${esc(data.twoSix.question || '2+6 loyihasida qaysi sanadan faollashdi?')} <b style="color:#c0392b">*</b><input name="twoSixActivatedAt" type="date" max="${esc(data.today)}" required></label>
            <p class="sp-muted">2+6 platforma sanasi (orqa sana mumkin, kelajak emas). Oʻqituvchi maoshi shu sanadan keyingi darslardan hisoblanadi.</p>` : !debit && data.twoSix?.activatedAt ? `<p class="sp-muted">2+6 faollashgan: <b>${esc(data.twoSix.activatedAt)}</b></p>` : ''}
            ${debit ? '<label>Qarzdorlik sababi<textarea name="reason" maxlength="500" rows="3" required></textarea></label>' : '<label>Izoh<textarea name="note" maxlength="300" rows="3"></textarea></label>'}</fieldset>
            <p role="alert" data-sc-error tabindex="-1" hidden></p><p role="status" data-sc-status></p>
            <button type="submit" class="sp-primary" data-sc-submit>${debit ? 'Qarzdorlikni saqlash' : 'To‘lovni saqlash'}</button></form>`;
    }
    return { form, valid, validId, esc, money };
});
