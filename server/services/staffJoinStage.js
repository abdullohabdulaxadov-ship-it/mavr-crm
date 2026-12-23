// Xodimdan guruhlarga BO'LIB a'zo bo'lishni so'rash (Abdulloh, 2026-12-23): 20 ta guruh birdan so'ralganda Telegram
// «keyinroq urining» deb to'xtatdi va xodim CRM'ga kira olmay qoldi. Endi bir safar 3 ta; bajarilgach CRM ochiladi,
// keyingi 3 tasi 1 soatdan so'ng so'raladi. Holat json_data.staffJoinStage: { [telegramId]: { keys, nextAt } }.
const { pool } = require('../db');
const SIZE = 3;
const GAP_MS = 60 * 60 * 1000;
// Birinchi navbat shu vaqtdan: bugun Telegram cheklagan akkauntlar tiklanib olsin
const START_AT = Date.parse('2026-12-24T10:00:00+05:00');
let state = null, loading = null, saving = Promise.resolve();
async function load() {
    if (state) return state;
    if (!loading) loading = pool.query("SELECT data FROM json_data WHERE key = 'staffJoinStage'")
        .then(({ rows }) => (state = rows[0]?.data || {})).finally(() => { loading = null; });
    return loading;
}
function save() {
    saving = saving.then(() => pool.query(`INSERT INTO json_data (key, data) VALUES ('staffJoinStage', $1)
        ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`, [JSON.stringify(state)])).catch(e => console.warn('[join-stage]', e.message));
    return saving;
}
// missing — hali a'zo bo'lmagan guruhlar (tartibda) → hozir so'raladiganlari (0–3 ta)
async function pick(telegramId, missing, now = Date.now()) {
    if (now < START_AT) return [];
    const all = await load(); const id = String(telegramId);
    const cur = all[id] || { keys: [], nextAt: 0 };
    const open = missing.filter(c => cur.keys.includes(c.key));
    if (open.length) return open;
    if (cur.keys.length) { all[id] = { keys: [], nextAt: now + GAP_MS }; save(); return []; } // navbat bajarildi — tanaffus
    if (!missing.length || now < cur.nextAt) return [];
    const next = missing.slice(0, SIZE);
    all[id] = { keys: next.map(c => c.key), nextAt: 0 }; save();
    return next;
}
module.exports = { pick, SIZE, GAP_MS, START_AT, _flush: () => saving };
