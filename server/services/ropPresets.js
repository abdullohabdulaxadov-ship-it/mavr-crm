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
    const { rows } = await pool.query(`SELECT id, name FROM hr_employees WHERE COALESCE(status,'active') <> 'fired'`);
    const rules = await json(pool, 'ropSalaryRules', {});
    let added = 0;
    // Ism variantlari — js/salaryRules.js ropPresetFor (desktop/mobil maosh hisobi bilan bir xil)
    const seen = new Set();
    for (const e of rows) {
        const f = R.ropPresetFor(e.name);
        if (!f || seen.has(f.key) || rules[e.id]) continue;
        seen.add(f.key);
        const p = f.preset;
        rules[e.id] = { fix: p.fix, perStudent: p.perStudent, fromMonth: p.fromMonth, maxMissed: p.maxMissed, preset: true };
        added++;
    }
    if (added) await pool.query(`INSERT INTO json_data (key, data) VALUES ('ropSalaryRules', $1) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(rules)]);
    return added;
}

module.exports = { migrateRopPresets };
