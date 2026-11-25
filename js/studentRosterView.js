(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentRosterView = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    const money = amount => Number.isSafeInteger(amount) ? `${amount.toLocaleString('en-US').replace(/,/g, ' ')} so‘m` : '—';
    const statusNames = { trial: 'Sinov darsida', active: 'Faol', frozen: 'Muzlatilgan', left: 'Tark etgan',
        graduated: 'Tamomlagan', unassigned: 'Guruhsiz' };
    function balanceLabel(balance) {
        if (balance?.state === 'not-applicable') return { text: 'Sinov — hisob yuritilmaydi', tone: 'neutral' };
        if (balance?.state === 'unknown' || !Number.isSafeInteger(balance?.amount)) return { text: 'Balans aniqlanmagan', tone: 'neutral' };
        if (balance.amount < 0) return { text: `${money(balance.amount)} · Qarzdor`, tone: 'debt' };
        if (balance.amount > 0) return { text: `+${money(balance.amount)} · Avans`, tone: 'credit' };
        return { text: '0 so‘m · Hozircha qarz yo‘q', tone: 'zero' };
    }
    function rowHtml(row, index, courses, selected = false, canManage = false) {
        const group = row.groups?.find(item => item.status === 'active') || row.groups?.find(item => item.status === 'frozen')
            || row.groups?.find(item => item.status === 'trial') || row.groups?.[0];
        const course = courses.find(item => item.id === group?.courseId);
        const balance = balanceLabel(row.balance);
        const id = esc(row.id);
        const phoneDigits = String(row.phone || '').replace(/\D/g, '');
        const dial = /^998\d{9}$/.test(phoneDigits) ? phoneDigits : /^\d{9}$/.test(phoneDigits) ? `998${phoneDigits}` : '';
        const canCash = canManage && row.lifecycle !== 'trial' && row.groups?.some(item => item.status === 'active' || item.status === 'frozen');
        return `<tr data-roster-id="${id}">
            <td><input type="checkbox" data-roster-select="${id}" aria-label="${esc(row.name)}ni tanlash" ${selected ? 'checked' : ''}></td>
            <td>${index}</td>
            <td><a href="/students/${encodeURIComponent(row.id)}" class="sr-name">${esc(row.name)}</a>
                <small>ID: ${esc(row.serialCode || row.id)} · ${esc(statusNames[row.lifecycle] || 'Noma’lum')}</small></td>
            <td>${esc(row.phone || '—')}${dial ? ` <a href="tel:+${dial}" aria-label="${esc(row.name)} raqamiga telefon qilish">☎</a>` : ''}</td>
            <td>${group ? `<span class="sr-group">${esc(group.name || group.id)}</span> ${esc(course?.name || 'Kurs aniqlanmagan')}
                <small>${esc(group.status === 'trial' ? `Sinov: ${group.trialDate || ''} ${group.time || ''}` : group.time || '')}</small>` : 'Guruh biriktirilmagan'}</td>
            <td>${esc(group?.teacherName || '—')}<small>Sotuv: ${esc(row.managerName || '—')}</small></td>
            <td>${canCash
                ? `<button type="button" class="sr-balance sr-balance--${balance.tone} sr-balance--action"
                    data-roster-action="cash" data-id="${id}" aria-label="${esc(row.name)}: ${esc(balance.text)}. To‘lov oynasini ochish">${esc(balance.text)}</button>`
                : `<span class="sr-balance sr-balance--${balance.tone}">${esc(balance.text)}</span>`}</td>
            <td>${row.latestNote ? `${esc(row.latestNote.text)}<small>${esc(row.latestNote.author || '')}</small>` : '—'}</td>
            <td>${canManage
                ? `<button type="button" class="sr-more" data-roster-action="menu" data-id="${id}" aria-label="${esc(row.name)} amallari">⋮</button>`
                : `<button type="button" class="sr-more" data-roster-action="profile" data-id="${id}" aria-label="${esc(row.name)} profilini ochish">Profil →</button>`}</td>
        </tr>`;
    }
    const safeSheetText = value => /^[\s\u0000-\u001f]*[=+\-@]/.test(String(value ?? '')) ? `'${value}` : String(value ?? '');
    function exportRows(rows, courses, excelSafe = true) {
        const cell = value => excelSafe ? safeSheetText(value) : String(value ?? '');
        return [['ID', 'O‘quvchi', 'Telefon', 'Guruh', 'Kurs', 'O‘qituvchi', 'Balans (so‘m)', 'Holat', 'Sotuv menejeri', 'So‘nggi izoh'],
            ...rows.map(row => {
                const group = row.groups?.find(item => item.status === 'active') || row.groups?.find(item => item.status === 'frozen')
                    || row.groups?.find(item => item.status === 'trial') || row.groups?.[0];
                const course = courses.find(item => item.id === group?.courseId);
                return [cell(row.serialCode || row.id), cell(row.name), cell(row.phone), cell(group?.name || ''),
                    cell(course?.name || ''), cell(group?.teacherName || ''),
                    Number.isSafeInteger(row.balance?.amount) ? row.balance.amount : 'Aniqlanmagan',
                    cell(statusNames[row.lifecycle] || ''), cell(row.managerName || ''), cell(row.latestNote?.text || '')];
            })];
    }
    function bulkTransferMembers(rows) {
        if (!Array.isArray(rows) || rows.length < 1 || rows.length > 50) return null;
        const members = [];
        for (const row of rows) {
            const live = row.groups?.filter(group => ['active', 'frozen'].includes(group.status)) || [];
            if (live.length !== 1 || !/^[A-Za-z0-9_-]{1,100}$/.test(row.id || '')
                || !/^[A-Za-z0-9_-]{1,100}$/.test(live[0].id || '')
                || !/^[A-Za-z0-9_-]{1,100}$/.test(live[0].memberId || '')) return null;
            members.push({ studentId: row.id, groupId: live[0].id, memberId: live[0].memberId });
        }
        return members;
    }
    return { esc, money, statusNames, balanceLabel, rowHtml, exportRows, bulkTransferMembers };
});
