/* Pure, escaped presentation for the read-only school finance module. */
(function (root) {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = value => Number(value || 0).toLocaleString('uz-UZ').replace(/[\u00a0\u202f,]/g, ' ') + " so'm";
    const issues = {
        'cross-source-overlap': "Turli manbalarda bir xil summa/sana bor; aniqlashtirilmaguncha tushumga qo'shilmadi.",
        'initial-payment-conflict': "Boshlang'ich to'lov nusxalari mos emas.",
        'unsupported-cumulative-payment': "Jami summa bor, alohida to'lov summasi yoki sanasi aniq emas.",
        'cumulative-payment-conflict': 'Jami summa va alohida qismlar mos emas.',
        'payment-date-missing': "To'lov sanasi aniq emas.", 'future-payment': "Kelajak sanasidagi to'lov hisobga olinmadi.",
        'unconfirmed-payment': "Pul tushgani tasdiqlanmagan.", 'source-record-conflict': "Bog'langan to'lovlar mos emas.",
        'closing-payment-conflict': "Yakuniy to‘lov summalari yoki sanalari mos emas.",
        'debt-date-missing': 'Qarz muddati ko‘rsatilmagan.',
        'debt-allocation-unresolved': "Sotuv to‘lovini bir nechta profil orasida taqsimlab bo‘lmaydi; profillar qarzi alohida ko‘rsatildi.",
        'multiple-student-profiles': "Bir lidga bir nechta profil bog'langan; lid bir marta sanaldi.",
    };
    const source = { lead: 'Sotuv', ledger: 'Kassa', legacy: 'Eski to‘lovlar', refund: 'Qaytarish' };
    function payment(p) {
        return `<div class="sf-payment"><div><b>${esc(money(p.amount))}</b><small>${esc(p.date || 'Sana ko‘rsatilmagan')} · ${esc(source[p.source] || p.source)} · ${esc(p.method || 'Usul ko‘rsatilmagan')}</small></div>${/^\/uploads\/[a-zA-Z0-9_-]+\.(?:png|jpe?g|webp|pdf)$/i.test(p.receiptUrl || '') ? `<a href="${esc(p.receiptUrl)}" target="_blank" rel="noopener noreferrer">Chekni ochish ↗</a>` : '<span class="sf-note">Chek biriktirilmagan</span>'}</div>`;
    }
    function summary(data) {
        const s = data.summary;
        const known=value=>Number.isSafeInteger(value)?money(value):'Noma’lum';
        return `<div class="sf-stats">${[['Jami o‘quvchilar', s.students + ' nafar'], ['Bugungi sof tushum', known(s.todayNet)],
            [s.isComplete === false ? 'Aniq yozuvlar bo‘yicha sof tushum' : 'Jami sof tushum (LTV)', known(s.netReceived)], ['Joriy qarz', known(s.debt)]].map(([label, value]) => `<div><span>${label}</span><strong>${esc(value)}</strong></div>`).join('')}</div>
            <p class="sf-note">Bugun qabul qilingan: ${esc(known(s.todayReceived))} · Bugun qaytarilgan: ${esc(known(s.todayRefunded))}.
            Jami qabul qilingan: ${esc(known(s.totalReceived))} · Jami qaytarilgan: ${esc(known(s.refunded))}.
            ${data.period ? `Tanlangan davr: qabul ${esc(known(s.periodReceived))}, qaytarilgan ${esc(known(s.periodRefunded))}, sof ${esc(known(s.periodNet))}.` : ''}</p>
            <p class="sf-note">Hisob joriy maktab, sinf va mas’ul menejerga tegishli. Qarz barcha kurslar bo‘yicha joriy balans;
            ${data.debtBasis === 'read-only-projection' ? 'davrlar bazani o‘zgartirmasdan hisoblandi.' : 'to‘liq hisoblash uchun ma’lumot yetarli emas — mavjud hisoblar ko‘rsatildi.'}</p>
            ${s.isComplete === false ? '<p class="sf-warning">Tekshirish kerak: ayrim manbalar noaniq yoki to‘liq emas. Tasdiqlanmagan eski yozuvlar summaga kiritilmadi; ko‘rsatilgan tushum to‘liq tarixiy jami emas. O‘quvchilar ro‘yxatidagi izohlarni ko‘ring.</p>' : ''}
            ${(data.warnings || []).length ? '<p class="sf-warning">Qarz hisoblash sanalari to‘liq emas. Natijani mavjud kassa yozuvlari bilan solishtiring.</p>' : ''}
            <div class="sf-courses">${data.courses.map(c => `<div><b>${esc(c.name)}</b><span>${c.students} o‘quvchi · qabul ${esc(known(c.totalReceived))} · qaytarilgan ${esc(known(c.refunded))} · sof ${esc(known(c.netReceived))}</span><small>Oylik tarif: ${esc(money(c.price))} — tushum o‘rnida hisoblanmaydi</small></div>`).join('')}</div>`;
    }
    function students(rows, key) {
        if (!rows.length) return '<p class="sf-empty" role="status">Bu filtrlarga mos o‘quvchi yo‘q. Faqat lidga aniq bog‘langan haqiqiy o‘quvchilar ko‘rsatiladi.</p>';
        return rows.map(row => `<article class="sf-student" data-sf-lead="${esc(row.leadId)}" data-sf-version="${esc(row.financeVersion)}"><header><div><h3>${esc(row.name)}</h3><p>${esc(row.phone)} · ${esc(row.classKey || '')}</p></div><strong>${esc(money(row.totalReceived))}</strong></header>
            <p>${row.courses.map(c => esc(c.name)).join(' · ')}${row.groups.length ? ' / ' + row.groups.map(esc).join(', ') : ''}</p>
            <p class="sf-note">Joriy qarz: <b>${esc(money(row.debt))}</b>${row.dueDate ? ' · ' + esc(row.dueDate) : ''} · Barcha kurslar bo‘yicha${row.debtBasis === 'legacy' ? ' · Eski qarz yozuvi' : row.debtBasis === 'per-profile' ? ' · Har bir profil alohida' : ''}</p>
            ${row.issues.length ? `<details class="sf-warning"><summary>Tekshirish kerak (${row.issues.length})</summary><ul>${row.issues.map(code => `<li>${esc(issues[code] || 'Manba ma’lumotini tekshiring.')}</li>`).join('')}</ul></details>` : ''}
            <nav aria-label="O‘quvchi profillari">${row.studentIds.map((id, i) => `<a class="sf-profile" data-sf-student="${esc(id)}" href="#schoolStudent=${encodeURIComponent(id)}&schoolKey=${encodeURIComponent(key)}">O‘quvchi profili${row.studentIds.length > 1 ? ' ' + (i + 1) : ''} →</a>`).join('')}</nav>
            <details class="sf-payments"><summary>To‘lovlar va cheklar (${row.paymentCount ?? row.payments.length}${row.unresolvedCount ? ' · ' + row.unresolvedCount + ' tasdiqlanmagan' : ''})</summary>
                ${row.payments.map(payment).join('') || '<p class="sf-note">Tasdiqlangan tushum topilmadi.</p>'}
                ${(row.unresolved || []).length ? `<h4>Tasdiqlanmagan — jami tushumga kiritilmagan</h4>${row.unresolved.map(payment).join('')}` : ''}
                ${row.evidencePage > 1 ? `<button type="button" class="btn-ghost" data-sf-more="${esc(row.leadId)}" data-page="${row.evidencePage - 1}">← Oldingi to‘lov yozuvlari</button>` : ''}
                ${row.hasMoreEvidence ? `<button type="button" class="btn-ghost" data-sf-more="${esc(row.leadId)}" data-page="${(row.evidencePage || 1) + 1}">Keyingi to‘lov yozuvlari →</button>` : ''}
            </details></article>`).join('');
    }
    const api = { esc, money, summary, students };
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    else root.SchoolFinanceView = api;
})(typeof window === 'undefined' ? globalThis : window);
