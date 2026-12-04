'use strict';
// ROP maosh presetlari (js/salaryRules.js ROP_PRESETS) — bazaga bog'liq emas, pool tashqaridan beriladi
const R = require('../../js/salaryRules');
async function json(pool, key, fallback) {
    const { rows } = await pool.query('SELECT data FROM json_data WHERE key = $1', [key]);
    return rows[0] ? rows[0].data : fallback;
}
// ROP_PRESETS → json_data.ropSalaryRules: xodim ism bo'yicha topiladi, qoidasi yo'q bo'lsagina yoziladi
// (idempotent; admin keyin /salary/rop-rule orqali o'zgartirsa — ustidan yozilmaydi).
async function migrateRopPresets(pool) {
    const words = s => String(s || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').split(/\s+/).filter(Boolean);
    const { rows } = await pool.query(`SELECT id, name FROM hr_employees WHERE COALESCE(status,'active') <> 'fired'`);
    const rules = await json(pool, 'ropSalaryRules', {});
    let added = 0;
    for (const [key, p] of Object.entries(R.ROP_PRESETS)) {
        // to'liq ism yoki o'ziga xos kalit so'z (sayyidislom / rizayev) bo'yicha — "Abdulloh" yolg'iz mos kelmaydi
        // Ism variantlari: «Abdulloh Rizayev», «Rizayev Abdulloh», «Abdulloh R.» (familiya bosh harfi bilan)
        const want = words(p.name);
        const hit = (x, y) => y === x || (/^[a-zа-я]{1,2}\.?$/.test(y) && x.startsWith(y.replace('.', '')));
        const same = e => { const w = words(e.name); return want.every(x => w.some(y => hit(x, y))) && w.length >= 2; };
        const emp = rows.find(same) || rows.find(e => words(e.name).includes(key));
        if (!emp || rules[emp.id]) continue;
        rules[emp.id] = { fix: p.fix, perStudent: p.perStudent, fromMonth: p.fromMonth, maxMissed: p.maxMissed, preset: true };
        added++;
    }
    if (added) await pool.query(`INSERT INTO json_data (key, data) VALUES ('ropSalaryRules', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(rules)]);
    return added;
}

module.exports = { migrateRopPresets };
