#!/usr/bin/env node
// Yuklama sinovi uchun realistik test ma'lumoti (FAQAT lokal/test bazada!).
// Jonli bazaga o'xshash hajm: ~2.4 KB/lid (izohlar tarixi, so'rovnomalar), PMT lidlar,
// arxiv (o'chirilgan) lidlar, 300+ o'quvchi (guruh a'zoligi, to'lovlar, izohlar).
// Ishga tushirish: DATABASE_URL=... node scripts/gen-load-data.cjs [--pmt 857] [--students 320] [--archived 300]
// Qayta ishga tushirsa takrorlamaydi (gen_ prefiksi va extra_data._gen belgisi).
'use strict';
const { Pool } = require('pg');

const arg = (name, def) => { const i = process.argv.indexOf(`--${name}`); return i > 0 ? Number(process.argv[i + 1]) : def; };
const PMT = arg('pmt', 857), STUDENTS = arg('students', 320), ARCHIVED = arg('archived', 300);
if (!process.env.DATABASE_URL) { console.error('DATABASE_URL kerak'); process.exit(1); }
if (/railway|rlwy|amazonaws|render\.com/i.test(process.env.DATABASE_URL) && !process.argv.includes('--i-know')) {
    console.error("Bu jonli bazaga o'xshaydi — to'xtatildi"); process.exit(1);
}

let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const pick = a => a[Math.floor(rnd() * a.length)];
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const FIRST = ['Aziza', 'Bekzod', 'Dilnoza', 'Jasur', 'Madina', 'Nodir', 'Ozoda', 'Rustam', 'Sevara', 'Temur', 'Umida', 'Xurshid', 'Zarina', 'Shohruh', 'Gulnora', 'Islom', 'Kamola', 'Laziz', 'Malika', 'Otabek'];
const LAST = ['Karimov', 'Aliyev', 'Qodirov', 'Nazarov', 'Rahimov', 'Tursunov', 'Yusupov', 'Ergashev', 'Sobirov', 'Hamidov', 'Mirzayev', 'Abdullayev'];
const name = () => { const l = pick(LAST); const f = pick(FIRST); return `${/a$/.test(f) ? l + 'a' : l} ${f}`; };
const phone = () => `+99890${String(int(1000000, 9999999))}`;
const TEXTS = ["Qo'ng'iroq qilindi, ota-onasi bilan maslahatlashadi", 'Telefonni olmadi, qayta qo\'ng\'iroq qilinadi', "Narxni so'radi, 2+6 shartlari tushuntirildi",
    'Level testga yozildi, shanba 10:00', 'Sinov darsiga keldi, darsi yoqdi', "Ertaga 16:00 da qayta qo'ng'iroq", "Telegram orqali ma'lumot yuborildi",
    'Maktab: 1-son Texnikum, 2-kurs', "To'lov havolasi yuborildi", 'Onasi bilan gaplashildi, keyingi haftadan boshlamoqchi'];
const AUTH = ['Abdumajid', 'Bonu', 'Asadbek', 'Dilnoza', 'Tizim'];

function comments(n, endMs) {
    const out = [];
    for (let i = 0; i < n; i++) {
        const t = new Date(endMs - (n - i) * int(3, 40) * 3600e3).toISOString();
        out.push(i % 3 === 0
            ? { id: `gc${i}_${int(1e5, 9e5)}`, text: `Holat o'zgardi: ${pick(['Yangi', 'Urinilmoqda', "Ma'lumot berildi", 'Qaror jarayonida'])} → ${pick(['Urinilmoqda', 'Level test', 'Sinov darsi', 'Qaror jarayonida'])}`, author: pick(AUTH), type: 'system', createdAt: t }
            : { id: `gc${i}_${int(1e5, 9e5)}`, text: pick(TEXTS), author: pick(AUTH), type: 'manual', createdAt: t });
    }
    return out;
}
function heavyExtra(lang) {
    const hist = Array.from({ length: int(3, 6) }, (_, i) => ({ status: pick(['yangi-lidlar', 'boglanishga-urinilmoqda', 'malumot-berildi', 'qaror-jarayonida']), at: new Date(Date.now() - i * 864e5).toISOString(), by: pick(AUTH) }));
    const base = { _gen: 1, statusHistory: hist, schoolInfo: { type: pick(['Maktab', 'Texnikum', 'Universitet']), name: pick(['1-son Texnikum', '12-maktab', 'ADU', 'UNIEP']), grade: `${int(1, 11)}-sinf` },
        callLog: Array.from({ length: int(1, 4) }, () => ({ at: new Date(Date.now() - int(1, 30) * 864e5).toISOString(), dur: int(10, 400), result: pick(['answered', 'no-answer', 'busy']) })) };
    if (lang === 'pmt') return { ...base, pmtSurvey: { parent: name(), goal: "Prezident maktabiga kirish", grade: int(4, 9), region: 'Andijon' }, pmtInfo: { school: `${int(1, 60)}-maktab`, grade: int(4, 9) } };
    return { ...base, englishSurvey: { level: pick(['A1', 'A2', 'B1']), goal: pick(['IELTS', 'Maktab', 'Chet elda o\'qish']), time: pick(['ertalab', 'tushdan keyin', 'kechqurun']), parent: name() } };
}

(async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, ssl: false });
    const c = await pool.connect();
    try {
        await c.query('BEGIN');
        const mgrs = (await c.query("SELECT id FROM sales_managers")).rows.map(r => r.id);
        // 1) Mavjud lidlarni "og'irlashtirish" (eski izohlar oldiga, so'rovnomalar). updated_at o'zgarmaydi.
        const { rows: light } = await c.query("SELECT id, language, comments, extra_data, created_at FROM leads WHERE NOT (extra_data ? '_gen')");
        for (const r of light) {
            const old = JSON.parse(r.comments || '[]');
            const add = comments(int(5, 10), new Date(r.created_at).getTime());
            await c.query('UPDATE leads SET comments = $2, extra_data = extra_data || $3::jsonb, updated_at = updated_at WHERE id = $1',
                [r.id, JSON.stringify([...add, ...old]), JSON.stringify(heavyExtra(r.language))]);
        }
        // 2) PMT lidlari + arxiv (o'chirilgan) lidlar
        const STAT = [['yangi-lidlar', 'yangi'], ['boglanishga-urinilmoqda', 'urinilmoqda'], ['malumot-berildi', 'urinilmoqda'], ['qaror-jarayonida', 'tashrif'], ['muvaffaqiyatsiz-sotuv', 'bekor']];
        const have = Number((await c.query("SELECT count(*) FROM leads WHERE id LIKE 'gen_pmt_%'")).rows[0].count);
        for (let i = have; i < PMT; i++) {
            const created = new Date(Date.now() - int(0, 120 * 24) * 3600e3);
            const [status] = pick(STAT);
            await c.query(`INSERT INTO leads (id, name, phone, manager_id, source, language, date, status, lead_type, comments, created_at, updated_at, extra_data)
                VALUES ($1,$2,$3,$4,$5,'pmt',$6,$7,$8,$9,$10,$10,$11)`,
            [`gen_pmt_${i}`, name(), phone(), pick(mgrs), pick(['Instagram', 'Telegram', 'Tavsiya', 'Organik', 'Target (reklama)']), created.toISOString().slice(0, 10), status, pick(['organic', 'target']),
                JSON.stringify(comments(int(6, 12), created.getTime())), created, JSON.stringify(heavyExtra('pmt'))]);
        }
        const haveArc = Number((await c.query("SELECT count(*) FROM leads WHERE id LIKE 'gen_arc_%'")).rows[0].count);
        for (let i = haveArc; i < ARCHIVED; i++) {
            const created = new Date(Date.now() - int(30, 300) * 864e5);
            await c.query(`INSERT INTO leads (id, name, phone, manager_id, source, language, date, status, comments, created_at, updated_at, deleted_at, deleted_by, extra_data)
                VALUES ($1,$2,$3,$4,'Instagram',$5,$6,'sifatsiz-lidlar',$7,$8,$8,$8,'admin',$9)`,
            [`gen_arc_${i}`, name(), phone(), pick(mgrs), pick(['english', 'pmt']), created.toISOString().slice(0, 10), JSON.stringify(comments(int(3, 8), created.getTime())), created, JSON.stringify(heavyExtra('english'))]);
        }
        // 3) O'quvchilar: guruh a'zoligi, to'lovlar (ledger), izoh
        await c.query("SET LOCAL session_replication_role = replica"); // ledger/kassa triggerlari test ma'lumoti uchun o'chiq
        const groups = (await c.query("SELECT id FROM study_groups WHERE deleted_at IS NULL AND COALESCE(data->>'archived','false') <> 'true' AND id <> 't26_grp'")).rows.map(r => r.id);
        const haveSt = Number((await c.query("SELECT count(*) FROM students WHERE id LIKE 'gen_s_%'")).rows[0].count);
        const leadPool = (await c.query("SELECT id, language FROM leads WHERE deleted_at IS NULL AND language='english' ORDER BY id LIMIT $1", [STUDENTS])).rows;
        for (let i = haveSt; i < STUDENTS; i++) {
            const id = `gen_s_${i}`; const g = pick(groups); const lead = leadPool[i];
            const st = rnd() < 0.85 ? 'active' : pick(['frozen', 'archived']);
            await c.query(`INSERT INTO students (id, name, phone, group_name, subject, teacher_id, extra_data) VALUES ($1,$2,$3,'','english','',$4)`,
                [id, name(), phone(), JSON.stringify({ serialCode: `MV-${1000 + i}`, status: st === 'archived' ? 'left' : 'active', ...(lead ? { leadRef: { id: lead.id, lang: lead.language } } : {}),
                    ...(i % 3 === 0 ? { appLinked: true, appLastSeen: new Date(Date.now() - int(0, 9) * 864e5).toISOString(), coins: int(0, 900) } : {}), bookGiven: rnd() < 0.6 })]);
            const mid = `gen_m_${i}`;
            await c.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,$4,$5,$6)`,
                [mid, g, id, st, new Date(Date.now() - int(20, 200) * 864e5).toISOString().slice(0, 10), JSON.stringify({ addedBy: 'gen' })]);
            for (let k = 0; k < int(1, 4); k++) {
                await c.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by) VALUES ($1,$2,$3,'payment',$4,$5,$6,'test tolov','gen')`,
                    [id, g, mid, pick([440000, 660000, 220000]), new Date(Date.now() - int(0, 90) * 864e5).toISOString().slice(0, 10), pick(['naqd', 'karta', 'yonda'])]);
            }
            await c.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, actor) VALUES ($1,$2,'note',$3,'gen')`, [g, id, pick(TEXTS)]);
        }
        await c.query('COMMIT');
        const s = (await c.query("SELECT count(*) FILTER (WHERE deleted_at IS NULL) alive, count(*) total, sum(length(comments)+length(extra_data::text)) bytes FROM leads")).rows[0];
        const n = (await c.query('SELECT count(*) FROM students')).rows[0].count;
        console.log(`lidlar: ${s.alive} faol / ${s.total} jami, ~${Math.round(s.bytes / s.total)} B/lid; o'quvchilar: ${n}`);
    } catch (e) { await c.query('ROLLBACK').catch(() => {}); console.error(e); process.exitCode = 1; }
    finally { c.release(); await pool.end(); }
})();
