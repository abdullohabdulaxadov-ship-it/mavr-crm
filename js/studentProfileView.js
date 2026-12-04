(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentProfileView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const money = value => value === null || !Number.isFinite(value) ? 'Noma’lum' : (value < 0 ? '−' : '') + Math.abs(value).toLocaleString('en-US').replace(/,/g, ' ') + ' UZS';
    const date = value => !value || !Number.isFinite(new Date(value).getTime()) ? 'Noma’lum' : new Intl.DateTimeFormat('uz-UZ', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(value));
    const dateTime = value => !value || !Number.isFinite(new Date(value).getTime()) ? 'Noma’lum' : new Intl.DateTimeFormat('uz-UZ', { timeZone: 'Asia/Tashkent', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date(value));
    const phone = value => /^\+?998\d{9}$/.test(value || '') ? String(value).replace(/^\+?998(\d{2})(\d{3})(\d{2})(\d{2})$/, '($1) $2-$3-$4') : value || 'Kiritilmagan';
    const state = amount => amount === null || !Number.isFinite(amount) ? 'unknown' : amount < 0 ? 'debt' : amount > 0 ? 'credit' : 'zero';
    const labels = { debt: 'Qarzdor', credit: 'Avans / to‘langan', zero: 'Qarz yo‘q (0)', unknown: 'Noma’lum' };
    const status = value => ({ active: 'Faol (o‘qishni to‘laydi)', frozen: 'Muzlatilgan', archived: 'Arxivlangan', trial: 'Sinov darsida (billing boshlanmagan)' }[value] || 'Holat noma’lum');
    const row = (label, value) => `<div><dt>${esc(label)}</dt><dd>${esc(value)}</dd></div>`;
    const badge = balance => balance?.basis === 'trial' || balance?.state === 'not-applicable'
        ? '<span class="sp-balance sp-balance--unknown">Sinov — hisob yuritilmaydi</span>'
        : `<span class="sp-balance sp-balance--${state(balance?.amount)}">${esc(money(balance?.amount))}</span><span class="sp-muted">${labels[state(balance?.amount)]}</span>`;
    function note(value) {
        return value ? `<aside class="sp-note"><h2>Muhim eslatma</h2><p>${esc(value.text)}</p><small>${esc(value.author || 'Muallif noma’lum')} · ${esc(dateTime(value.createdAt))}</small></aside>` : '';
    }
    function balanceBasis(balance) {
        const basis = { 'read-only-projection': 'Hisoblangan balans (bazaga yangi qarz yozilmadi)', 'posted-ledger': 'Bazadagi hisoblar bo‘yicha', 'partial-projection': 'Hisob ma’lumotlari to‘liq emas' };
        return `<p class="sp-muted">${esc(basis[balance?.basis] || 'Ko‘rinadigan guruhlar bo‘yicha balans')}</p>${balance?.issues?.length ? '<p class="sp-warning">Ayrim tarixiy yoki hisob ma’lumotlari yetishmaydi. Balansni tekshirish talab qilinadi.</p>' : ''}`;
    }
    function quick(data) {
        return `<header><h2>${esc(data.student.name)}</h2><p class="sp-muted">ID: ${esc(data.student.id)}</p></header>
            <p class="sp-status">${esc(status(data.membership.status))} · faqat tanlangan guruhda</p>
            <div class="sp-balance-line">${badge(data.balance)}</div>${balanceBasis(data.balance)}
            <dl class="sp-fields">${row('Telefon', phone(data.student.phone))}${row('Talaba qo‘shilgan sana', date(data.student.createdAt))}
            ${row('Guruhda boshlanish sanasi', date(data.membership.startDate))}${row('Faollashtirilgan sana', date(data.membership.activatedAt))}</dl>
            ${note(data.pinnedNote)}<a class="sp-primary" href="/students/${encodeURIComponent(data.student.id)}">Profilga o‘ting →</a>`;
    }
    function attendance(value) {
        const a = value || { counts: {} }, known = a.percentage !== null && Number.isFinite(a.percentage);
        const percent = known ? Math.max(0, Math.min(100, a.percentage)) : 0;
        return `<div class="sp-attendance"><div class="sp-donut" style="--sp-percent:${percent}%" role="img" aria-label="Davomat: ${known ? percent + '%' : 'noma’lum'}"><b>${known ? percent + '%' : '—'}</b></div>
            <dl class="sp-att-counts">${[['present', 'Bor edi'], ['late', 'Kechikdi'], ['absent', 'Yo‘q'], ['excused', 'Sababli'], ['unmarked', 'Belgilanmagan']].map(([key, label]) => row(label, a.counts?.[key] ?? 0)).join('')}</dl></div>
            <p class="sp-muted">${a.basis === 'unknown' ? 'Grafik yoki a’zolik sanasi yetishmaydi.' : `Hisob: (bor edi + kechikdi) / vaqti kelgan ${Number(a.denominator) || 0} ta rejalashtirilgan dars. Bugungi hali boshlanmagan dars ham foizga kiritilmaydi. Belgilanmagan va sababli darslar alohida ko‘rsatilgan.`}
            Kelgusi darslar: ${Number(a.future) || 0} — foizga kiritilmagan.</p>`;
    }
    function groupCard(group,canArchive=false,canManage=false) {
        const days = ['', 'Du', 'Se', 'Ch', 'Pa', 'Ju', 'Sh', 'Ya'];
        return `<article class="sp-card"><header class="sp-group-head"><div><h2>${esc(group.name || 'Guruh nomi noma’lum')}</h2><p>${esc(group.course || 'Kurs noma’lum')}</p></div><span class="sp-muted">${esc(group.teacher || 'Ustoz biriktirilmagan')}${group.secondTeacher ? ' · ' + esc(group.secondTeacher) : ''}</span></header>
            <dl class="sp-fields sp-fields--grid">${row('Dars vaqti', (group.weekdays || []).map(d => days[d] || '?').join(' · ') + ' / ' + (group.time || 'Noma’lum'))}
            ${row('Ushbu talaba uchun narx', money(group.price))}${row('Mashg‘ulotlar sanalari', date(group.startDate) + ' — ' + date(group.endDate))}</dl>
            <div class="sp-memberships">${group.memberships.map(m => `<p><span class="sp-status">${esc(status(m.status))}</span> · ${esc(date(m.startDate))}${m.endDate ? ' — ' + esc(date(m.endDate)) : ''}<br><small>Faollashtirilgan: ${esc(date(m.activatedAt))}</small>
                ${canManage&&['active','frozen'].includes(m.status) ? `<button type="button" class="sp-member-action sp-member-action--freeze" data-sp-freeze data-group-id="${esc(group.id)}" data-member-id="${esc(m.id)}">${m.status==='frozen'?'Muzlatishdan chiqarish':'Muzlatish'}</button>`:''}
                ${canArchive&&m.status!=='archived'&&m.revision ? `<button type="button" class="sp-member-action" data-sp-remove data-group-id="${esc(group.id)}" data-member-id="${esc(m.id)}">Guruhdan chiqarish</button>`:''}</p>`).join('')}</div>
            <div class="sp-balance-line">${badge(group.balance)}</div>${balanceBasis(group.balance)}${attendance(group.attendance)}</article>`;
    }
    function trialCard(trial) {
        const attendance = { present: 'Bor edi', absent: 'Kelmadi' }[trial.attendance] || 'Belgilanmagan';
        return `<article class="sp-card"><h2>Sinov darsi · ${esc(trial.groupName || trial.groupId)}</h2>
            <p>${esc(trial.course || 'Kurs aniqlanmagan')} · ${esc(trial.teacher || 'Ustoz aniqlanmagan')}</p>
            <dl class="sp-fields sp-fields--grid">${row('Sinov sanasi', trial.date || 'Noma’lum')}${row('Vaqt', trial.time || 'Noma’lum')}
            ${row('Davomat', attendance)}</dl><p class="sp-muted">Bu sinov darsi uchun abonent to‘lovi va qarz hisoblanmaydi.</p></article>`;
    }
    function calendar(group) {
        const names = { present: 'Bor edi', late: 'Kechikdi', absent: 'Yo‘q', excused: 'Sababli', unmarked: 'Belgilanmagan', future: 'Kelgusi dars' };
        return `<article class="sp-card"><h2>${esc(group.name || 'Guruh')}</h2>${attendance(group.attendance)}<div class="sp-calendar">
            ${(group.attendance?.lessons || []).map(l => `<div class="sp-day sp-day--${Object.hasOwn(names, l.status) ? l.status : 'unmarked'}"><time>${esc(date(l.date))}</time><span>${esc(names[l.status] || 'Belgilanmagan')}</span></div>`).join('') || '<p>Bu oy uchun darslar topilmadi.</p>'}</div></article>`;
    }
    function full(data) {
        // Server avatarUrl'ni allaqachon tekshirgan (studentAvatar.safeStudentAvatar); bo'lmasa — bosh harflar
        const ini = String(data.student.name || '?').trim().split(/\s+/).map(w => w[0] || '').slice(0, 2).join('').toUpperCase();
        const fb = `<span class="sp-avatar sp-avatar--empty" aria-hidden="true">${esc(ini)}</span>`;
        const avatar = /^(\/uploads\/|https:\/\/|\/images\/students\/)/.test(data.student.avatarUrl || '')
            ? `<img class="sp-avatar" src="${esc(data.student.avatarUrl)}" alt="Talaba surati" onerror="this.outerHTML=this.dataset.fb" data-fb="${esc(fb)}">` : fb;
        return `<section class="sp-card sp-passport"><div class="sp-person">${avatar}<div><h1 tabindex="-1" data-sp-heading>${esc(data.student.name)}</h1><p class="sp-muted">ID: ${esc(data.student.id)}</p></div></div>
            <div class="sp-balance-line">${badge(data.balance)}</div><p class="sp-muted">Faqat sizga ko‘rinadigan guruhlar bo‘yicha. Har bir guruhning hisoblash asosi quyida ko‘rsatilgan.</p>
            <dl class="sp-fields sp-fields--grid">${row('Telefon', phone(data.student.phone))}${row('Talaba qo‘shilgan sana', date(data.student.createdAt))}
            ${data.twoSix ? row('2+6 faollashgan sana', data.twoSix.activatedAt ? date(data.twoSix.activatedAt) + (data.twoSix.by ? ` · ${data.twoSix.by}` : '') : 'Kiritilmagan — oʻqituvchiga hisoblanmaydi') : ''}</dl>
            ${data.twoSix?.canEdit ? `<form class="sp-twosix" data-sp-ts style="display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin:6px 0"><label>2+6 loyihasida qaysi sanadan faollashdi?<input type="date" name="ts" value="${esc(data.twoSix.activatedAt || '')}" max="${esc(data.today)}" required></label><button type="submit" class="sp-primary">${data.twoSix.activatedAt ? 'Sanani oʻzgartirish' : 'Sanani saqlash'}</button><span role="status" data-sp-ts-msg class="sp-muted"></span></form>` : ''}
            <div class="sp-actions">${data.permissions?.canManage ? '<button type="button" class="sp-primary" data-sp-edit>Talabani tahrirlash</button>' : ''}
            ${data.permissions?.canManage ? '<button type="button" class="sp-primary" data-sp-add>Guruhga qo‘shish</button>' : ''}
            ${data.permissions?.canTakePayment === true ? '<button type="button" class="sp-primary" data-sp-payment>To‘lov qo‘shish</button>' : ''}
            ${data.permissions?.canManualDebit === true ? '<button type="button" class="sp-primary" data-sp-debit>Qarzdorlikka kiritish</button>' : ''}
            ${data.permissions?.canRequestRefund === true ? '<button type="button" class="sp-primary" data-sp-refund>To‘lovni qaytarish</button>' : ''}
            ${data.permissions?.canViewReceipts === true ? '<button type="button" class="sp-primary" data-sp-receipts>Cheklar va PDF</button>' : ''}
            ${data.permissions?.canWriteNotes === true ? '<button type="button" class="sp-primary" data-sp-notes>Eslatmalar</button>' : ''}
            ${data.permissions?.canArchive === true ? '<button type="button" class="sp-primary" data-sp-archive>Guruh a’zoligini arxivlash</button>' : ''}</div></section>
            ${note(data.pinnedNote)}<div class="sp-toolbar"><div role="tablist" aria-label="Talaba profili bo‘limlari">
            <button type="button" role="tab" id="sp-tab-groups" aria-controls="sp-groups" aria-selected="true" data-sp-tab="groups">Guruhlar</button>
            ${data.permissions?.canWriteNotes === true ? '<button type="button" role="tab" id="sp-tab-notes" aria-controls="sp-notes" aria-selected="false" tabindex="-1" data-sp-tab="notes">Izohlar</button>' : ''}
            <button type="button" role="tab" id="sp-tab-attendance" aria-controls="sp-attendance" aria-selected="false" tabindex="-1" data-sp-tab="attendance">Davomat</button>
            ${data.permissions?.canManage === true ? '<button type="button" role="tab" id="sp-tab-ledger" aria-controls="sp-ledger" aria-selected="false" tabindex="-1" data-sp-tab="ledger">To‘lovlar</button>' : ''}
            ${data.permissions?.canManage === true ? '<button type="button" role="tab" id="sp-tab-lead" aria-controls="sp-lead" aria-selected="false" tabindex="-1" data-sp-tab="lead">Lid tarixi</button>' : ''}
            ${data.permissions?.canManage === true ? '<button type="button" role="tab" id="sp-tab-calls" aria-controls="sp-calls" aria-selected="false" tabindex="-1" data-sp-tab="calls">Qo‘ng‘iroqlar</button>' : ''}
            ${data.permissions?.canManage === true ? '<button type="button" role="tab" id="sp-tab-sms" aria-controls="sp-sms" aria-selected="false" tabindex="-1" data-sp-tab="sms">SMS</button>' : ''}
            <button type="button" role="tab" id="sp-tab-audit" aria-controls="sp-audit" aria-selected="false" tabindex="-1" data-sp-tab="audit">Tarix</button></div>
            <label>Oy <input type="month" value="${esc(data.month)}" data-sp-month required></label></div>
            <section id="sp-groups" role="tabpanel" aria-labelledby="sp-tab-groups">${(data.trials || []).map(trialCard).join('')}${data.groups.map(group=>groupCard(group,data.permissions?.canArchive===true,data.permissions?.canManage===true)).join('') || (!data.trials?.length ? '<p class="sp-card">Hozircha guruh biriktirilmagan.</p>' : '')}</section>
            ${data.permissions?.canWriteNotes === true ? '<section id="sp-notes" role="tabpanel" aria-labelledby="sp-tab-notes" hidden><div class="sp-card"><p>Eslatmalar ro‘yxati guruh va xodim ruxsatiga qarab ochiladi.</p><button type="button" class="sp-primary" data-sp-notes-tab>Eslatmalarni ko‘rish va boshqarish</button></div></section>' : ''}
            <section id="sp-attendance" role="tabpanel" aria-labelledby="sp-tab-attendance" hidden>${data.groups.map(calendar).join('') || '<p class="sp-card">Davomat ma’lumotlari yo‘q.</p>'}</section>
            ${data.permissions?.canManage === true ? '<section id="sp-ledger" role="tabpanel" aria-labelledby="sp-tab-ledger" hidden></section>' : ''}
            ${data.permissions?.canManage === true ? '<section id="sp-lead" role="tabpanel" aria-labelledby="sp-tab-lead" hidden></section>' : ''}
            ${data.permissions?.canManage === true ? '<section id="sp-calls" role="tabpanel" aria-labelledby="sp-tab-calls" hidden></section>' : ''}
            ${data.permissions?.canManage === true ? '<section id="sp-sms" role="tabpanel" aria-labelledby="sp-tab-sms" hidden></section>' : ''}
            <section id="sp-audit" role="tabpanel" aria-labelledby="sp-tab-audit" hidden></section>`;
    }
    return { esc, quick, full, money, date, dateTime, phone };
});
