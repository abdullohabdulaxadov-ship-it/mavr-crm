(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentHistoryView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[char]));
    const labels = {
        'member-added': 'Guruhga qo‘shildi', 'member-removed': 'Guruhdan chiqarildi',
        'member-frozen': 'O‘qish muzlatildi', 'member-unfrozen': 'O‘qish tiklandi',
        'member-transferred': 'Boshqa guruhga o‘tkazildi', attendance: 'Davomat',
        grade: 'Baholash', exam: 'Imtihon', 'profile-note': 'Eslatma',
        'profile-note-state': 'Eslatma holati', 'student-archive': 'Arxivlash',
        payment: 'To‘lov', 'payment-voided': 'To‘lov bekor qilindi',
        refund: 'Qaytarish', discount: 'Chegirma', adjust: 'Balans tuzatishi',
        'profile-edit': 'Talaba ma’lumotlari yangilandi', 'student-payment': 'To‘lov qabul qilindi',
        'student-debit': 'Qarzdorlik kiritildi', 'student-refund-request': 'To‘lovni qaytarish so‘raldi',
        'student-refund-approve': 'Qaytarish tasdiqlandi', 'student-refund-reject': 'Qaytarish rad etildi',
    };
    function when(value) {
        const date = new Date(value);
        return value && Number.isFinite(date.getTime())
            ? new Intl.DateTimeFormat('uz-UZ', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(date) : 'Sana noma’lum';
    }
    function auditList({ items = [], nextBefore = null }) {
        if (!items.length) return '<p class="sp-card" role="status">Tarix yozuvlari topilmadi.</p>';
        return `<ol class="sp-audit-list">${items.map(item => `<li class="sp-card"><strong>${esc(labels[item.kind] || 'Amal')}</strong>
            <span class="sp-muted">${esc(item.groupName || item.groupId || 'Talaba profili')} · ${esc(when(item.createdAt))}</span>
            ${item.text ? `<p>${esc(item.text)}</p>` : ''}<small>${esc(item.actor || 'Xodim noma’lum')}</small></li>`).join('')}</ol>
            ${nextBefore ? `<button type="button" class="sp-primary" data-sh-more="${esc(nextBefore)}">Yana ko‘rsatish</button>` : ''}`;
    }
    const money = value => Number.isSafeInteger(value)
        ? (value < 0 ? '−' : '') + Math.abs(value).toLocaleString('en-US').replace(/,/g, ' ') + ' so‘m' : 'Summa noma’lum';
    const ledgerLabels = { charge: 'O‘qish haqi hisoblandi', payment: 'To‘lov qabul qilindi',
        credit: 'Kredit kiritildi', adjust: 'Balans tuzatildi', debit: 'Qarzdorlik kiritildi', refund: 'Qaytarildi' };
    function monthlyCards(monthly) {
        if (!monthly) return '';
        if (monthly.loading) return '<section aria-label="Oylik balans"><h3>Oylik balans</h3><p role="status">Oylik balans yuklanmoqda…</p></section>';
        if (monthly.error) return `<section aria-label="Oylik balans"><h3>Oylik balans</h3><p role="alert">${esc(monthly.error)}</p><button type="button" class="sp-member-action" data-sh-monthly-retry>Qayta urinish</button></section>`;
        return `<section aria-label="Oylik balans"><h3>Oylik balans</h3>
            <p class="sp-muted">Oy oxiridagi qoldiq faqat bazaga yozilgan guruh jurnali bo‘yicha. Hisoblangan, lekin yozilmagan o‘qish haqi va boshqa eski manbalar qo‘shilmagan.</p>
            ${monthly.legacyOpeningUnresolved ? '<p class="sp-warning">Eski boshlang‘ich qarz qaydi alohida tekshirilishi kerak; bu to‘liq joriy qarz emas.</p>' : ''}
            ${monthly.items?.length ? `<ol class="sp-audit-list">${monthly.items.map(row => `<li class="sp-card"><strong>${esc(row.month)} · ${esc(money(row.closing))}</strong>
                <span class="sp-muted">Shu oyda yozilgan o‘zgarish: ${esc(money(row.delta))}</span></li>`).join('')}</ol>`
                : '<p class="sp-card" role="status">Jurnal bo‘yicha oylik yozuv yo‘q.</p>'}
            ${monthly.moreError ? '<p role="alert">Oldingi oylar yuklanmadi. Qayta urinib ko‘ring.</p><button type="button" class="sp-member-action" data-sh-monthly-retry>Qayta urinish</button>'
                : monthly.nextBefore ? `<button type="button" class="sp-member-action" data-sh-monthly-more="${esc(monthly.nextBefore)}">Oldingi oylar →</button>` : ''}</section>`;
    }
    function ledgerList({ items = [], nextBefore = null, monthly = null }) {
        return `${monthlyCards(monthly)}<p class="sp-muted">Faqat bazaga yozilgan guruh jurnali ko‘rsatilmoqda; eski manbalar va hisoblangan, ammo yozilmagan qarzlar bu ro‘yxatga kirmaydi. Bu markazning jami kassasi emas.</p>
            ${items.length ? `<ol class="sp-audit-list">${items.map(item => `<li class="sp-card"><strong>${esc(ledgerLabels[item.kind] || 'Moliyaviy yozuv')} · ${esc(money(item.amount))}</strong>
                <span class="sp-muted">${esc(item.groupName || item.groupId || 'Guruh noma’lum')} · ${esc(item.date || 'Sana noma’lum')}</span>
                ${item.voided ? '<span class="sp-warning">Bekor qilingan — amaldagi balansga kirmaydi</span>' : ''}
                <small>Jurnal #${esc(item.id)}</small></li>`).join('')}</ol>` : '<p class="sp-card" role="status">Bazaga yozilgan moliyaviy harakatlar topilmadi.</p>'}
            ${nextBefore ? `<button type="button" class="sp-primary" data-sh-ledger-more="${esc(nextBefore)}">Oldingi yozuvlar →</button>` : ''}`;
    }
    const leadActions = { created: 'Yaratildi', updated: 'Yangilandi', deleted: 'O‘chirildi', restored: 'Tiklandi' };
    const leadStates = { 'not-linked': 'Bu talaba aniq lidga bog‘lanmagan. Ism yoki telefon orqali qidirilmadi.',
        'invalid-link': 'Lidga bog‘lanish ma’lumoti noto‘g‘ri. Ism yoki telefon orqali qidirilmadi.',
        'missing-lead': 'Bog‘langan lid bazada topilmadi. Ism yoki telefon orqali qidirilmadi.',
        'language-mismatch': 'Lid va talaba yo‘nalishlari mos emas. Tarix yashirildi; bog‘lanishni tekshiring.' };
    function leadList(data = {}) {
        if (data.relation !== 'exact') return `<p class="sp-card" role="status">${esc(leadStates[data.relation] || 'Lid bog‘lanishi tasdiqlanmagan.')}</p>`;
        const items = data.items || [];
        return `<p class="sp-muted">Faqat talabadagi aniq leadRef bo‘yicha bog‘langan lid. Ism/telefon orqali taxminiy birlashtirish yo‘q.</p>
            <p class="sp-card"><strong>Lid ID: ${esc(data.leadId)}</strong><br>${esc(data.language || 'Yo‘nalish noma’lum')} · ${esc(data.status || 'Holat noma’lum')}${data.deleted ? ' · Arxivlangan' : ''}</p>
            ${items.length ? `<ol class="sp-audit-list">${items.map(item => `<li class="sp-card"><strong>${esc(leadActions[item.action] || 'Lid amali')}</strong>
                <span class="sp-muted">${esc(when(item.createdAt))}</span><small>${esc(item.actor || 'Xodim noma’lum')}</small></li>`).join('')}</ol>`
            : '<p class="sp-card" role="status">Ushbu lidning audit yozuvlari topilmadi.</p>'}
            ${data.nextBefore ? `<button type="button" class="sp-primary" data-sh-lead-more="${esc(data.nextBefore)}">Oldingi lid yozuvlari →</button>` : ''}`;
    }
    function callList(data = {}) {
        if (data.relation !== 'exact') return `<p class="sp-card" role="status">${esc(leadStates[data.relation] || 'Qo‘ng‘iroqlar uchun lid bog‘lanishi tasdiqlanmagan.')}</p>`;
        const items = data.items || [];
        return `<p class="sp-muted">Faqat aniq bog‘langan lidga qo‘lda yuklangan yozuvlar. Beeline avtomatik integratsiyasi ulanmagan. Audio faqat ruxsat tekshirilgandan keyin ochiladi.</p>
            ${items.length ? `<ol class="sp-audit-list">${items.map(item => `<li class="sp-card"><strong>${esc(item.fileName || 'Fayl nomi noma’lum')}</strong>
                <span class="sp-muted">${esc(when(item.createdAt))}${Number.isSafeInteger(item.durationSeconds) ? ` · ${esc(item.durationSeconds)} soniya` : ''}</span>
                <small>${esc(item.uploadedBy || 'Yuklagan xodim noma’lum')} · Qo‘lda yuklangan</small>
                ${item.audioAvailable && /^rec-[A-Za-z0-9_-]{1,100}$/.test(item.recordingId || '')
                    ? `<button type="button" class="sp-primary" data-sh-call-audio="${esc(item.recordingId)}">Eshitish</button>`
                    : '<small>Audio yopiq saqlashga ko‘chirilmagan yoki mavjud emas.</small>'}</li>`).join('')}</ol>`
            : '<p class="sp-card" role="status">Bu lidga qo‘ng‘iroq yozuvi biriktirilmagan.</p>'}
            ${data.nextBefore ? `<button type="button" class="sp-primary" data-sh-calls-more="${esc(data.nextBefore)}">Oldingi yozuvlar →</button>` : ''}`;
    }
    const smsStates = { pending: 'Yuborish navbatda', accepted: 'Provayder qabul qildi; telefonga yetkazilgani tasdiqlanmagan',
        unknown: 'Natija noma’lum — qayta yuborishdan oldin tekshiring', failed: 'Provayder rad etdi',
        cancelled: 'Yuborish bekor qilindi', suppressed: 'Yuborish to‘xtatildi' };
    function smsList({ items = [], nextBefore = null } = {}) {
        return `<p class="sp-muted">Faqat talabaning guruh xabarnomalari jurnali. Bu to‘liq SMS tarixi emas: qo‘lda yuborilgan eski xabarlar o‘quvchiga ishonchli bog‘lanmagan. Provayder qabul qilgani telefonga yetkazilganini bildirmaydi.</p>
            ${items.length ? `<ol class="sp-audit-list">${items.map(item => `<li class="sp-card"><strong>${esc(smsStates[item.status] || smsStates.unknown)}</strong>
                <span class="sp-muted">${esc(item.groupName || item.groupId || 'Guruh noma’lum')} · ${esc(when(item.createdAt))}</span>
                <small>SMS hodisasi #${esc(item.id)}</small></li>`).join('')}</ol>`
            : '<p class="sp-card" role="status">Ushbu talabaga aniq bog‘langan guruh SMS hodisasi topilmadi.</p>'}
            ${nextBefore ? `<button type="button" class="sp-primary" data-sh-sms-more="${esc(nextBefore)}">Oldingi SMS hodisalari →</button>` : ''}`;
    }
    return { auditList, ledgerList, leadList, callList, smsList, esc };
});
