// Oy sotuvi — desktop (D-R1) va Jamoa mobil bir xil manba va formuladan: salesLeadStats (yoki leads),
// «tolov-yopildi» bo'lib shu oyda yopilganlar soni va summasi.
(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.MAVR_SALES_MONTH = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';
    const closedAmount = l => Number(l.paymentClosedSurvey?.actualAmount ?? l.paymentClosedSurvey?.totalAmount ?? l.paymentSurvey?.paidAmount ?? 0) || 0;
    const closedDate = l => l.paymentClosedSurvey?.closedDate || l.closedDate || l.updatedAt;
    const ym = v => { if (!v) return ''; const d = new Date(v); if (isNaN(d)) return String(v).slice(0, 7); const t = new Date(d.getTime() + 5 * 3600000); return t.toISOString().slice(0, 7); };
    function monthSales(src, managerId, month) {
        let deals = 0, sum = 0, leads = 0;
        for (const l of src || []) {
            if (managerId && l.managerId !== managerId) continue;
            if (ym(l.createdAt || l.date) === month) leads++;
            if (l.status === 'tolov-yopildi' && ym(closedDate(l)) === month) { deals++; sum += closedAmount(l); }
        }
        return { deals, sum, leads };
    }
    return { monthSales, closedAmount, closedDate };
});
