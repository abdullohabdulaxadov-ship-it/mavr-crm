// 2-vazifa, 6-bosqich: to'lov usuli (pul qaysi kanal orqali tushgani).
// Ro'yxat CRM klientidagi `LEAD_PAYMENT_METHODS` bilan bir xil bo'lishi shart — jarima/kassa
// hisobotlari shu kesimda ko'rsatiladi. «To'lov turi» (to'liq/qisman/qarzdor/nasiya) — boshqa maydon.

const PAYMENT_METHODS = [
    { id: 'naqd', label: 'Naqd pul' },
    { id: 'karta', label: 'Karta orqali' },
    { id: 'payme', label: 'Payme' },
    { id: 'click', label: 'Click' },
    { id: 'bank', label: "Bank o'tkazmasi" },
];
const PAYMENT_METHOD_IDS = PAYMENT_METHODS.map(m => m.id);
const UNKNOWN_LABEL = "Ko'rsatilmagan";

function methodLabel(id) {
    return PAYMENT_METHODS.find(m => m.id === id)?.label || '';
}

function normalizeMethod(value) {
    const id = String(value || '').trim();
    return PAYMENT_METHOD_IDS.includes(id) ? id : '';
}

// Lidning to'lov usuli: avval yopilgan to'lov, bo'lmasa qisman to'lov so'rovnomasidan
function leadPaymentMethod(lead) {
    return normalizeMethod(lead?.paymentClosedSurvey?.paymentMethod) || normalizeMethod(lead?.paymentSurvey?.paymentMethod);
}

// Usullar kesimi: [{ id, label, sum, count }] — summasi katta usul birinchi, «Ko'rsatilmagan» oxirida
function sumByMethod(entries) {
    const acc = new Map();
    for (const { lead, amount } of entries) {
        const value = Number(amount) || 0;
        if (!value) continue;
        const id = leadPaymentMethod(lead);
        const row = acc.get(id) || { id, label: id ? methodLabel(id) : UNKNOWN_LABEL, sum: 0, count: 0 };
        row.sum += value;
        row.count += 1;
        acc.set(id, row);
    }
    return [...acc.values()].sort((a, b) => {
        if (!a.id !== !b.id) return a.id ? -1 : 1;
        return b.sum - a.sum;
    });
}

module.exports = { PAYMENT_METHODS, PAYMENT_METHOD_IDS, UNKNOWN_LABEL, methodLabel, normalizeMethod, leadPaymentMethod, sumByMethod };
