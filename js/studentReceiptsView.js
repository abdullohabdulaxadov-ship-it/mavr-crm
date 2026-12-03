(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentReceiptsView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = value => Number.isSafeInteger(value) ? value.toLocaleString('en-US').replace(/,/g, ' ') + ' so‘m' : 'Noma’lum';
    const methods = { cash: 'Naqd pul', card: 'Plastik karta', bank: 'Bank hisobi', payme: 'Payme', click: 'Click', uzum: 'Uzum', humo: 'Humo', yonda: 'Yonda (2+6)' };
    const delivery = {
        pending: 'Ota-onaga yuborish navbatda; hali Telegramga topshirilmagan.',
        held: 'Ota-onaga yuborish to‘xtatilgan; admin tekshiruvi kerak.',
        sending: 'Telegramga yuborish boshlangan; yakuniy holat hozircha noma’lum.',
        accepted: 'Telegram xabarni qabul qilgan; o‘qilgani tasdiqlanmagan.',
        unknown: 'Telegram natijasi noma’lum; avtomatik qayta yuborilmaydi.',
        rejected: 'Telegram xabarni rad etgan; admin tekshiruvi kerak.'
    };
    const deliveryReasons = {
        'not-configured': 'Telegram sozlanmagan', disabled: 'Yuborish o‘chirilgan',
        'receipt-missing': 'Chek topilmadi', voided: 'To‘lov bekor qilingan',
        'provider-uncertain': 'Provayder javobi noaniq',
        'parent-unverified': 'Ota-ona ulanishi tasdiqlanmagan',
        'provider-rejected': 'Provayder rad etdi',
        'preflight-failed': 'Yuborishdan oldingi tekshiruv o‘tmadi',
        'state-conflict': 'Holatni tekshirish kerak', unknown: 'Sabab aniqlanmadi'
    };
    const auditDate = value => {
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(value) || !Number.isFinite(Date.parse(value))) return 'Noma’lum';
        return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', day: '2-digit',
            month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
            .format(new Date(value)).replaceAll('/', '.');
    };
    function deliveryAudit(data) {
        if (!data || !delivery[data.state]) return '';
        const attempt = data.attempted ? 'Urinish qayd etilgan' : 'Provayderga urinish qayd etilmagan';
        const reason = data.reason ? deliveryReasons[data.reason] || deliveryReasons.unknown : null;
        return `<section class="src-delivery-audit" aria-label="Chek yuborish auditi"><h3>Yuborish auditi</h3>
            <p>${esc(attempt)} · Yaratildi: ${esc(auditDate(data.createdAt))} · Holat yangilandi: ${esc(auditDate(data.updatedAt))}</p>
            ${data.acceptedAt ? `<p>Provayder qabul qildi: ${esc(auditDate(data.acceptedAt))}. Bu o‘qilganini tasdiqlamaydi.</p>` : ''}
            ${reason ? `<p>Sabab: ${esc(reason)}</p>` : ''}</section>`;
    }
    function body(receipt) {
        const s = receipt.snapshot || {};
        return `<article class="src-sheet"><h2>${esc(s.issuerName || 'Mavriyat')}</h2>
            <p class="src-disclaimer">O‘quv markazining ichki to‘lov cheki — fiskal chek emas, bank to‘lovi tasdig‘i emas.</p>
            ${receipt.voided ? '<p class="src-void" role="status">To‘lov bekor qilingan. Bu chek tarixiy nusxa, amaldagi to‘lovni tasdiqlamaydi.</p>' : ''}
            <dl><div><dt>Talaba</dt><dd>${esc(s.studentName || 'Noma’lum')}</dd></div>
            <div><dt>Kurs / guruh</dt><dd>${esc(s.courseName || 'Noma’lum')} / ${esc(s.groupName || 'Noma’lum')}</dd></div>
            <div><dt>To‘lov sanasi</dt><dd>${esc(s.paidDate || 'Noma’lum')}</dd></div>
            <div><dt>Usul</dt><dd>${esc(methods[s.method] || 'Noma’lum')}</dd></div>
            <div><dt>Kassir</dt><dd>${esc(s.cashierName || 'Noma’lum')}</dd></div>
            <div class="src-total"><dt>Qabul qilingan summa</dt><dd>${esc(money(s.amount))}</dd></div></dl>
            <p class="src-ids">Tranzaksiya: ${esc(receipt.transactionId)}<br>Chek: ${esc(receipt.id)}</p></article>`;
    }
    function details(receipt) {
        const deliveryStatus = receipt.deliveryState == null
            ? 'Ota-onaga yuborish so‘ralmagan.'
            : delivery[receipt.deliveryState] || 'Yuborish holati aniqlanmadi; admin tekshiruvi kerak.';
        const review = receipt.deliveryReview;
        const needsReview = ['held', 'unknown', 'rejected', 'sending'].includes(receipt.deliveryState) && !review;
        return `${body(receipt)}<p class="src-delivery" role="status">${esc(deliveryStatus)}</p>
            ${deliveryAudit(receipt.deliveryAudit)}
            ${review ? `<section class="src-delivery-audit" aria-label="Qo‘lda tekshirish qaydi"><h3>Qo‘lda tekshirildi</h3>
                <p>${esc(review.note || '')}</p><small>${esc(review.reviewer || 'Xodim noma’lum')} · ${esc(auditDate(review.reviewedAt))}</small>
                <p>Bu qayd xabarning yetkazilganini tasdiqlamaydi va qayta yubormaydi.</p></section>` : ''}
            ${needsReview ? `<div class="src-review"><button type="button" class="sp-member-action" data-src-review>Yuborishni qo‘lda tekshirish</button>
                <form data-src-review-form hidden><label for="src-review-note">Tekshiruv izohi</label>
                <textarea id="src-review-note" name="reviewNote" minlength="10" maxlength="500" required></textarea>
                <p class="sp-muted">Bu faqat audit qaydi. Telegramga qayta xabar yuborilmaydi.</p>
                <button type="submit" class="sp-primary" data-src-review-submit>Tekshiruvni qayd etish</button>
                <button type="button" class="sp-member-action" data-src-review-cancel>Bekor qilish</button></form>
                <p data-src-review-status role="status"></p></div>` : ''}
            <div class="src-actions"><button type="button" class="sp-primary" data-src-download>PDF yuklab olish</button>
            <button type="button" class="sp-member-action" data-src-print>Chop etish</button>
            <button type="button" class="sp-member-action" data-src-back>Cheklar ro‘yxatiga qaytish</button></div>
            <p data-src-download-status role="status" aria-live="polite"></p>`;
    }
    function list(data) {
        const rows = (data.items || []).map(item => `<button type="button" class="src-row" data-src-receipt="${esc(item.id)}">
            <span>${esc(item.snapshot?.paidDate || 'Sana noma’lum')} · ${esc(item.snapshot?.groupName || 'Guruh noma’lum')}</span>
            <strong>${esc(money(item.snapshot?.amount))}</strong>${item.voided ? '<small>Bekor qilingan</small>' : ''}</button>`).join('');
        return `<div class="src-list">${rows || '<p role="status">Hozircha tasdiqlangan kassa cheki yo‘q.</p>'}
            ${data.nextBefore ? `<button type="button" class="sp-member-action" data-src-more="${esc(data.nextBefore)}">Oldingi cheklar →</button>` : ''}</div>`;
    }
    function printDocument(receipt) {
        return `<!doctype html><html lang="uz"><head><meta charset="utf-8"><title>Mavriyat — ichki to‘lov cheki</title>
            <style>html{font:14px/1.5 Arial,sans-serif;color:#111}body{max-width:80mm;margin:0 auto;padding:6mm;box-sizing:border-box}
            h2{font-size:20px;margin:0 0 4mm;text-align:center}.src-disclaimer{font-size:11px;text-align:center}
            .src-void{border:2px solid #111;padding:3mm;font-weight:bold}dl{margin:6mm 0}dl div{display:flex;justify-content:space-between;gap:3mm;padding:2mm 0;border-bottom:1px dashed #888}
            dt{flex:0 0 38%;min-width:0;color:#555}dd{flex:1 1 0;min-width:0;margin:0;text-align:right;overflow-wrap:anywhere}.src-total{font-size:16px;font-weight:bold;border-top:2px solid #111}
            .src-ids{font-size:10px;overflow-wrap:anywhere}@media print{@page{size:80mm 180mm;margin:0}body{padding:4mm;max-width:none}}</style></head>
            <body>${body(receipt)}</body></html>`;
    }
    return { esc, money, list, details, printDocument };
});
