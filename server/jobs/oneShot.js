// Bir martalik serverdagi vazifalar (deploydan keyin bir marta ishlaydi; one_shot_jobs jadvalida belgilanadi).
// Har vazifa natijasi logga "[one-shot] <id> NATIJA ..." bo'lib yoziladi.
const { pool } = require('../db');
const tg = require('../services/telegramApi');

const esc = s => String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// 2026-12-18 (Abdulloh): kechagi Student App e'lonidan keyin — ulanganlarni maqtash, ulanmaganlarga motivatsiya
async function studentAppNudge() {
    const SINCE = '2026-12-17T21:15:00.000Z'; // e'lon yuborilgan vaqt (Toshkent 18.12 02:15)
    const GROUPS = ['A1', 'A3', 'A5', 'A6', 'A-7', 'A8', 'A9', 'A10'];
    const report = [];
    for (const name of GROUPS) {
        const { rows: [g] } = await pool.query(`SELECT id, data->>'telegramChatId' AS chat FROM study_groups WHERE deleted_at IS NULL AND data->>'name' = $1`, [name]);
        if (!g) { report.push({ name, error: 'topilmadi' }); continue; }
        const { rows: st } = await pool.query(`SELECT s.name, s.extra_data->>'appConnectedAt' AS conn, s.extra_data->>'appDevice' AS dev
            FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.group_id = $1 AND m.status = 'active' ORDER BY s.name`, [g.id]);
        const on = st.filter(x => x.conn), off = st.filter(x => !x.conn);
        const fresh = on.filter(x => x.conn >= SINCE);
        const item = { name, total: st.length, connected: on.length, newSince: fresh.length, newNames: fresh.map(x => x.name), devices: fresh.map(x => x.dev || '—') };
        const lines = [`📲 <b>${esc(name)} — Mavr ilovasi</b> · ulangan: <b>${on.length} / ${st.length}</b>`, ''];
        if (on.length) {
            lines.push('🎉 <b>Ilovaga ulanganlar — barakalla, malades!</b>');
            on.forEach(x => lines.push(`✅ ${esc(x.name)}${x.conn >= SINCE ? ' 🆕' : ''}`));
            lines.push('', "Siz endi darsdan bir qadam oldindasiz 👏 Shu ruhda davom eting!", '');
        }
        if (off.length) {
            lines.push('⏳ <b>Hali ulanmaganlar:</b>');
            off.forEach((x, i) => lines.push(`${i + 1}. ${esc(x.name)}`));
            lines.push('', "Hurmatli o'quvchilar! Mavr ilovasi <b>aynan siz uchun</b> tayyorlangan: har darsning so'zlari va mashqlari, uy vazifalari, o'yinlar, coinlar va reyting — barchasi telefoningizda. Bu tayyor imkoniyatni ko'z yumib o'tkazib yubormang 💪 Bugunoq ulaning!",
                '', '👉 <b>mavriyat.uz/student</b>', 'Login — telefon raqamingiz · Parol — uning oxirgi 4 ta raqami',
                "Muammo bo'lsa — ma'muriyatga murojaat qiling yoki @mavriy_bot → «🔑 Ilova paroli».");
        } else lines.push("🏆 Guruhdagi <b>hamma</b> ilovaga ulangan — zo'r natija!");
        if (g.chat && st.length) {
            try { await tg.sendMessage(g.chat, lines.join('\n')); item.sent = true; }
            catch (e) { item.error = String(e.message || e); }
        } else item.error = g.chat ? "o'quvchi yo'q" : 'chat yoq';
        report.push(item);
    }
    const { rows: [all] } = await pool.query(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE COALESCE(extra_data->>'appConnectedAt','') <> '')::int AS conn,
        count(*) FILTER (WHERE extra_data->>'appConnectedAt' >= $1)::int AS fresh,
        count(*) FILTER (WHERE extra_data->>'appLastLoginAt' >= $1)::int AS active
        FROM students WHERE COALESCE(extra_data->>'isStaffDemo','') <> 'true'
        AND COALESCE(extra_data->>'status','active') NOT IN ('archived','inactive','graduated','deleted')`, [SINCE]);
    const { rows: dev } = await pool.query(`SELECT COALESCE(extra_data->>'appDevice','—') AS d, count(*)::int AS n FROM students
        WHERE extra_data->>'appConnectedAt' >= $1 GROUP BY 1 ORDER BY 2 DESC`, [SINCE]);
    return { groups: report, overall: all, newDevices: dev };
}

// 2026-12-20 (Abdulloh, yakshanba): ulanmaganlarga dam olish kuni eslatmasi + 18.12 hisobotidan beri statistika
async function studentAppSunday() {
    const SINCE = '2026-12-18T12:16:43.000Z', FIRST = '2026-12-17T21:15:00.000Z';
    const GROUPS = ['A1', 'A3', 'A5', 'A6', 'A-7', 'A8', 'A9', 'A10'];
    const report = [];
    for (const name of GROUPS) {
        const { rows: [g] } = await pool.query(`SELECT id, data->>'telegramChatId' AS chat FROM study_groups WHERE deleted_at IS NULL AND data->>'name' = $1`, [name]);
        if (!g) { report.push({ name, error: 'topilmadi' }); continue; }
        const { rows: st } = await pool.query(`SELECT s.name, s.extra_data->>'appConnectedAt' AS conn, s.extra_data->>'appDevice' AS dev
            FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.group_id = $1 AND m.status = 'active' ORDER BY s.name`, [g.id]);
        const on = st.filter(x => x.conn), off = st.filter(x => !x.conn), fresh = on.filter(x => x.conn >= SINCE);
        const item = { name, total: st.length, connected: on.length, newSince: fresh.length, sinceFirst: on.filter(x => x.conn >= FIRST).length, newNames: fresh.map(x => x.name), devices: fresh.map(x => x.dev || '—') };
        if (g.chat && off.length) {
            const lines = [`📲 <b>Hurmatli ulanmagan o'quvchilar!</b>`, '',
                "Bugun dam olish kuni ☀️ Agar Mavr ilovasini o'rnatishga hali ulgurmagan bo'lsangiz yoki vaqtingiz bo'lmagan bo'lsa — aynan bugun, bo'sh vaqtingizda ulanib oling. Bor-yo'g'i 1 daqiqa!", '',
                `⏳ <b>${esc(name)} — hali ulanmaganlar:</b>`, ...off.map((x, i) => `${i + 1}. ${esc(x.name)}`), '',
                `✅ Guruhingizdan <b>${on.length} kishi</b> allaqachon ilovada${fresh.length ? ` (so'nggi 2 kunda +${fresh.length})` : ''} — siz ham qo'shiling!`, '',
                "Ilovada sizni darsning so'zlari va mashqlari, uy vazifalari, o'yinlar, coinlar va reyting kutmoqda 💪", '',
                '👉 <b>mavriyat.uz/student</b>', 'Login — telefon raqamingiz · Parol — uning oxirgi 4 ta raqami',
                "Muammo bo'lsa — ma'muriyatga murojaat qiling yoki @mavriy_bot → «🔑 Ilova paroli»."];
            try { await tg.sendMessage(g.chat, lines.join('\n')); item.sent = true; } catch (e) { item.error = String(e.message || e); }
        } else item.skipped = off.length ? 'chat yoq' : 'hamma ulangan';
        report.push(item);
    }
    const { rows: [all] } = await pool.query(`SELECT count(*)::int AS total,
        count(*) FILTER (WHERE COALESCE(extra_data->>'appConnectedAt','') <> '')::int AS conn,
        count(*) FILTER (WHERE extra_data->>'appConnectedAt' >= $1)::int AS fresh,
        count(*) FILTER (WHERE extra_data->>'appLastLoginAt' >= $1)::int AS active
        FROM students WHERE COALESCE(extra_data->>'isStaffDemo','') <> 'true'
        AND COALESCE(extra_data->>'status','active') NOT IN ('archived','inactive','graduated','deleted')`, [SINCE]);
    const { rows: dev } = await pool.query(`SELECT COALESCE(extra_data->>'appDevice','—') AS d, count(*)::int AS n FROM students
        WHERE extra_data->>'appConnectedAt' >= $1 GROUP BY 1 ORDER BY 2 DESC`, [SINCE]);
    return { groups: report, overall: all, newDevices: dev };
}

const JOBS = [{ id: 'student-app-nudge-2026-12-18', run: studentAppNudge }, { id: 'student-app-sunday-2026-12-20', run: studentAppSunday }];

async function runAll() {
    if (!tg.isConfigured()) return;
    await pool.query(`CREATE TABLE IF NOT EXISTS one_shot_jobs (id TEXT PRIMARY KEY, done_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), result JSONB)`);
    for (const j of JOBS) {
        const { rowCount } = await pool.query('INSERT INTO one_shot_jobs (id) VALUES ($1) ON CONFLICT DO NOTHING', [j.id]);
        if (!rowCount) continue; // allaqachon bajarilgan (yoki boshqa nusxa bajaryapti)
        try {
            const r = await j.run();
            await pool.query('UPDATE one_shot_jobs SET result = $2 WHERE id = $1', [j.id, JSON.stringify(r)]);
            console.log(`[one-shot] ${j.id} NATIJA ${JSON.stringify(r)}`);
        } catch (e) { console.error(`[one-shot] ${j.id} XATO`, e.message); }
    }
}
module.exports = { runAll };
