#!/usr/bin/env node
// 7-bosqich: mavjud A1–A11 guruhlariga Telegram havolalarini yozish (deploydan keyin jonli bazada BIR MARTA).
// Faqat havolasi BO'SH guruhlarga yoziladi — qayta ishga tushirish xavfsiz (idempotent).
// Guruh nomi «A1», «A-1», «A 1» bo'lsa ham mos keladi. Ishlatish:
//   DATABASE_URL=... node scripts/telegram-links.cjs            # yozadi
//   DATABASE_URL=... node scripts/telegram-links.cjs --dry-run  # faqat ko'rsatadi
'use strict';
const LINKS = Object.freeze({
    A1: 'https://t.me/+8bTU3tqyZAc0MGEy',
    A2: 'https://t.me/+Dxoz14an8dw3MTAy',
    A3: 'https://t.me/+3phAPS9k0osxZTRi',
    A4: 'https://t.me/+kypg65XwpIRhYzY6',
    A5: 'https://t.me/+SdVqv5PvYFphYzM6',
    A6: 'https://t.me/+WJJPFMYpXS5hYTIy',
    A7: 'https://t.me/+tEgVwseHmiwzNTU6',
    A8: 'https://t.me/+fEM-uyE2q-JlZmFi',
    A9: 'https://t.me/+aReLUJ-G85gwNDQ6',
    A10: 'https://t.me/+6OG2ju54V6Q5Y2I6',
    A11: 'https://t.me/+5s69MkyY3pQ2ZGUy',
});
module.exports = { LINKS };
if (require.main === module) {
    if (!process.env.DATABASE_URL) { console.error('DATABASE_URL kerak'); process.exit(2); }
    const sg = require('../server/services/studyGroups');
    const { pool } = require('../server/db');
    const dryRun = process.argv.includes('--dry-run');
    sg.setTelegramLinksReport(LINKS, pool, { dryRun })
        .then(r => {
            console.log(`${dryRun ? '[sinov] yoziladi' : 'Yozildi'}: ${r.updated.length}`);
            r.updated.forEach(g => console.log(`  + ${g.name} → ${g.link}`));
            if (r.skipped.length) console.log(`O'tkazildi (havolasi bor): ${r.skipped.map(g => g.name).join(', ')}`);
            if (r.missing.length) console.log(`Bazada topilmadi: ${r.missing.join(', ')}`);
            process.exit(0);
        })
        .catch(err => { console.error('Xato:', err.message); process.exit(1); });
}
