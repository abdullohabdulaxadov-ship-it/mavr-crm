(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentCashIntent = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const fail = (message, code = 'CASH_RECOVERY_UNAVAILABLE') => Object.assign(new Error(message), { code });
    const object = value => !!value && typeof value === 'object' && !Array.isArray(value);
    const id = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    const uuid = value => typeof value === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);
    function payload(body, operation) {
        const debit = operation === 'debit';
        if (!object(body) || Object.keys(body).some(k => !(debit ? ['groupId', 'memberId', 'amount', 'date', 'reason'] : ['groupId', 'memberId', 'amount', 'method', 'date', 'note', 'twoSixActivatedAt']).includes(k))
            || !id(body.groupId) || !id(body.memberId) || !Number.isSafeInteger(body.amount) || body.amount < (debit ? 1 : 1000) || body.amount > 100000000
            || !debit && !['cash', 'card', 'bank', 'payme', 'click', 'uzum', 'humo'].includes(body.method)
            || typeof body.date !== 'string' || !/^(?!0000)\d{4}-\d{2}-\d{2}$/.test(body.date)
            || !Number.isFinite(new Date(body.date + 'T00:00:00Z').getTime()) || new Date(body.date + 'T00:00:00Z').toISOString().slice(0, 10) !== body.date
            || debit && (typeof body.reason !== 'string' || !body.reason.trim() || body.reason.length > 500 || /[\x00-\x1f\x7f]/.test(body.reason))
            || !debit && body.twoSixActivatedAt !== undefined && (typeof body.twoSixActivatedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(body.twoSixActivatedAt))
            || !debit && body.note !== undefined && (typeof body.note !== 'string' || body.note.length > 300 || /[\x00-\x1f\x7f]/.test(body.note))) {
            throw fail('To‘lov ma’lumotlarini tekshiring.', 'PAYMENT_INPUT_INVALID');
        }
        if (debit) return { groupId: body.groupId, memberId: body.memberId, amount: body.amount, date: body.date, reason: body.reason.trim() };
        return { groupId: body.groupId, memberId: body.memberId, amount: body.amount, method: body.method,
            date: body.date, note: (body.note || '').trim(), ...(body.twoSixActivatedAt ? { twoSixActivatedAt: body.twoSixActivatedAt } : {}) };
    }
    function createStore({ storage, actorId, studentId, operation = 'payment', newKey = () => globalThis.crypto.randomUUID() }) {
        if (!id(actorId) || !id(studentId) || !['payment', 'debit'].includes(operation)) throw fail('Kassa akkaunti aniqlanmadi.');
        // Same-tab session persistence only; never read/store an auth token, name or phone.
        const storageKey = `mavriyat.cash.pending.v1:${actorId}:${studentId}${operation === 'debit' ? ':debit' : ''}`;
        function load() {
            try {
                const raw = storage.getItem(storageKey);
                if (raw === null) return null;
                if (typeof raw !== 'string' || raw.length > 2000) throw Error('Invalid saved intent');
                const saved = JSON.parse(raw);
                if (!object(saved) || saved.version !== 1 || !uuid(saved.intentKey)
                    || Object.keys(saved).some(k => !['version', 'intentKey', 'body'].includes(k))) throw Error('Invalid saved intent');
                return { version: 1, intentKey: saved.intentKey, body: payload(saved.body, operation) };
            } catch { throw fail('Oldingi to‘lov so‘rovi o‘qilmadi. Yangi to‘lov yubormang; admin bilan tekshiring.'); }
        }
        function begin(body) {
            const normalized = payload(body, operation), previous = load();
            if (previous) {
                if (JSON.stringify(previous.body) !== JSON.stringify(normalized)) throw fail('Oldingi to‘lov natijasi hali tasdiqlanmagan. Avval o‘sha so‘rovni tekshiring.', 'PENDING_CASH_INTENT');
                return previous;
            }
            try {
                const intent = { version: 1, intentKey: newKey(), body: normalized };
                if (!uuid(intent.intentKey)) throw Error('UUID unavailable');
                storage.setItem(storageKey, JSON.stringify(intent));
                if (JSON.stringify(load()) !== JSON.stringify(intent)) throw Error('Recovery write did not persist');
                return intent;
            } catch { throw fail('To‘lovni xavfsiz qayta tekshirish xotirasi ishlamadi. So‘rov yuborilmadi.'); }
        }
        function complete(response) {
            const pending = load(), transaction = response?.transaction;
            if (!pending || response?.intentKey !== pending.intentKey || !object(transaction) || transaction.studentId !== studentId
                || typeof transaction.id !== 'string' || !/^[1-9]\d*$/.test(transaction.id)
                || (operation === 'debit' ? transaction.kind !== 'debit' || response.receiptId !== null : !uuid(response.receiptId))
                || typeof response.auditId !== 'string' || !/^[1-9]\d*$/.test(response.auditId)
                || Object.keys(pending.body).some(k => transaction[k] !== pending.body[k])) {
                throw fail('To‘lov tasdig‘i mos kelmadi. Shu so‘rovni qayta tekshiring; yangi to‘lov yaratmang.', 'PAYMENT_CONFIRMATION_UNKNOWN');
            }
            try { storage.removeItem(storageKey); }
            catch { throw fail('To‘lov tasdiqlandi, lekin so‘rov xotirasi tozalanmadi. Shu kalit bilan qayta tekshiring.'); }
            return response;
        }
        function releaseInvalid(intentKey, status) {
            const pending = load();
            if (status !== 400 || !pending || pending.intentKey !== intentKey) throw fail('Noaniq natijali to‘lov so‘rovini bekor qilib bo‘lmaydi.', 'PENDING_CASH_INTENT');
            try { storage.removeItem(storageKey); }
            catch { throw fail('To‘lov qoralamasini qayta ochib bo‘lmadi.'); }
        }
        return { load, begin, complete, releaseInvalid };
    }
    return { createStore };
});
