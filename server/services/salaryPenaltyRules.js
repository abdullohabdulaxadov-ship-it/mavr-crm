'use strict';

const REASONS = Object.freeze([
    'Kechikish', 'Sababsiz kelmadi', "Dars o'tkazmadi", 'Davomat belgilanmadi',
    'Ish tartibini buzdi', 'Mijoz bilan muomala', 'Kunlik hisobotni topshirmadi',
    'CRM ma’lumotini noto‘g‘ri yuritdi', 'Lidga kech javob berdi',
    'Menejerlarni lidsiz qoldirdi', 'Test/nazorat ishini tekshirmadi',
    'Darsga tayyorlanmadi', 'Belgilangan topshiriqni kechiktirdi', 'Boshqa',
]);

function lateAmount(rule, lateMinutes, priorLateCount = 0) {
    if (!rule?.lateEnabled) return 0;
    const over = Math.max(0, Number(lateMinutes || 0) - Number(rule.graceMinutes || 0));
    if (!over) return 0;
    if (rule.mode === 'monthly-tier') return priorLateCount > 0
        ? Number(rule.nextAmount || 0) : Number(rule.firstAmount || 0);
    const sum = over * Number(rule.perMinute || 0) + Number(rule.fixed || 0);
    return rule.maxPerDay > 0 ? Math.min(sum, Number(rule.maxPerDay)) : sum;
}

module.exports = { REASONS, lateAmount };
