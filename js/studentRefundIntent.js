(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentRefundIntent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const fail = (message, code = 'REFUND_RECOVERY_UNAVAILABLE') => Object.assign(new Error(message), { code });
    const record = value => !!value && typeof value === 'object' && !Array.isArray(value);
    const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    const numericId = value => typeof value === 'string' && /^[1-9]\d*$/.test(value);
    const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
    const reason = value => typeof value === 'string' && !!value.trim() && value.length <= 500 && !/[\x00-\x1f\x7f]/.test(value);
    function normalized(body, operation) {
        if (!record(body) || !reason(body.reason)) throw fail('Qaytarish ma’lumotlarini tekshiring.', 'REFUND_INPUT_INVALID');
        if (operation === 'request') {
            if (Object.keys(body).some(k => !['originalPaymentId','amount','reason'].includes(k)) || !numericId(body.originalPaymentId)
                || !Number.isSafeInteger(body.amount) || body.amount < 1 || body.amount > 100000000)
                throw fail('Qaytarish summasi yoki asl to‘lov noto‘g‘ri.', 'REFUND_INPUT_INVALID');
            return { originalPaymentId:body.originalPaymentId,amount:body.amount,reason:body.reason.trim() };
        }
        if (Object.keys(body).some(k => !['requestId','decision','expectedRevision','method','reason'].includes(k))
            || !uuid(body.requestId) || !['approve','reject'].includes(body.decision)
            || !Number.isSafeInteger(body.expectedRevision) || body.expectedRevision < 1
            || (body.decision === 'approve' ? !['cash','card','bank','payme','click','uzum','humo'].includes(body.method) : body.method !== undefined))
            throw fail('Qaytarish qarori noto‘g‘ri.', 'REFUND_INPUT_INVALID');
        return { requestId:body.requestId,decision:body.decision,expectedRevision:body.expectedRevision,
            reason:body.reason.trim(),...(body.decision === 'approve' ? {method:body.method} : {}) };
    }
    function createStore({ storage, actorId, studentId, operation, newKey = () => globalThis.crypto.randomUUID() }) {
        if (!id(actorId) || !id(studentId) || !['request','decision'].includes(operation)) throw fail('Kassa akkaunti aniqlanmadi.');
        const storageKey = `mavriyat.refund.pending.v1:${actorId}:${studentId}:${operation}`;
        function load() {
            try {
                const raw = storage.getItem(storageKey);
                if (raw === null) return null;
                if (typeof raw !== 'string' || raw.length > 2000) throw Error('Saved request too long');
                const saved = JSON.parse(raw);
                if (!record(saved) || saved.version !== 1 || !uuid(saved.intentKey)
                    || Object.keys(saved).some(k => !['version','intentKey','body'].includes(k))) throw Error('Invalid saved request');
                return { version:1,intentKey:saved.intentKey,body:normalized(saved.body,operation) };
            } catch { throw fail('Oldingi qaytarish so‘rovi o‘qilmadi. Yangi so‘rov yubormang; admin bilan tekshiring.'); }
        }
        function begin(body) {
            const clean = normalized(body,operation), prior = load();
            if (prior) {
                if (JSON.stringify(prior.body) !== JSON.stringify(clean))
                    throw fail('Oldingi qaytarish natijasi aniqlanmagan. Avval shu so‘rovni tekshiring.', 'PENDING_REFUND_INTENT');
                return prior;
            }
            try {
                const saved = { version:1,intentKey:newKey(),body:clean };
                if (!uuid(saved.intentKey)) throw Error('UUID unavailable');
                storage.setItem(storageKey,JSON.stringify(saved));
                if (JSON.stringify(load()) !== JSON.stringify(saved)) throw Error('Storage did not persist');
                return saved;
            } catch { throw fail('Qaytarish so‘rovini saqlab bo‘lmadi. U yuborilmadi.'); }
        }
        function complete(response) {
            const prior = load(), body = prior?.body, transaction = response?.transaction;
            const matchRequest = operation === 'request' && uuid(response?.id) && response.state === 'pending'
                && response.originalPaymentId === body?.originalPaymentId && response.amount === body?.amount
                && response.reason === body?.reason && transaction === null;
            const matchDecision = operation === 'decision' && response?.id === body?.requestId
                && response.revision === body?.expectedRevision + 1
                && (body?.decision === 'reject' ? response.state === 'rejected' && transaction === null
                    : response.state === 'approved' && record(transaction) && numericId(transaction.id)
                        && numericId(transaction.originalPaymentId) && transaction.kind === 'refund'
                        && transaction.studentId === studentId && transaction.method === body.method
                        && Number.isSafeInteger(transaction.amount) && transaction.amount > 0);
            if (!prior || response?.intentKey !== prior.intentKey || !(matchRequest || matchDecision))
                throw fail('Qaytarish tasdig‘i mos kelmadi. Shu so‘rovni tekshiring.', 'REFUND_CONFIRMATION_UNKNOWN');
            try { storage.removeItem(storageKey); }
            catch { throw fail('Tasdiq olindi, lekin so‘rov xotirasi tozalanmadi. Shu kalit bilan tekshiring.'); }
            return response;
        }
        function releaseInvalid(key, status) {
            const prior = load();
            if (status !== 400 || !prior || prior.intentKey !== key) throw fail('Noaniq natijali qaytarish so‘rovini bekor qilib bo‘lmaydi.', 'PENDING_REFUND_INTENT');
            try { storage.removeItem(storageKey); }
            catch { throw fail('Qaytarish qoralamasi tozalanmadi.'); }
        }
        return { load,begin,complete,releaseInvalid };
    }
    return { createStore };
});
