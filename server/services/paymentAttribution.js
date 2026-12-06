'use strict';
// To'lov atributi (study_payment_attribution, 2+6 sinxroni yozadi): kassa jurnali himoyalagan to'lov yozuviga tegmasdan,
// hisobot/kassa/maoshda samarali guruh va a'zolik. Jadval bo'lmasa (eski baza) — xom ustunlar, natija avvalgidek.
// Foydalanish: const A = await attribution(client);  `SELECT ${A.group('l')} AS group_id, ${A.member('l')} AS member_id ... FROM study_ledger l ${A.join('l')}`
async function attribution(client) {
    const { rows: [r] } = await client.query("SELECT to_regclass('study_payment_attribution') IS NOT NULL AS t");
    const on = Boolean(r?.t);
    return {
        on,
        join: (l = 'l', a = 'pa_') => (on ? ` LEFT JOIN study_payment_attribution ${a} ON ${a}.ledger_id = ${l}.id` : ''),
        group: (l = 'l', a = 'pa_') => (on ? `COALESCE(${a}.group_id, ${l}.group_id)` : `${l}.group_id`),
        member: (l = 'l', a = 'pa_') => (on ? `COALESCE(${a}.member_id, ${l}.member_id)` : `${l}.member_id`),
        attributed: (l = 'l', a = 'pa_') => (on ? `(${a}.ledger_id IS NOT NULL)` : 'false'),
    };
}
module.exports = { attribution };
