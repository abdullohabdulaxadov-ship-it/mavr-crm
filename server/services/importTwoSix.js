// 2+6 o'quvchilari Google Sheet'idan (Mavr — 2+6 o'quvchilar ro'yxati) CRM'ga bir martalik ko'chirish.
// dryRun=true — hammasi bitta tranzaksiyada bajariladi va oxirida ROLLBACK: jonli bazada aniq natija
// ko'rinadi, hech narsa saqlanmaydi. dryRun=false — COMMIT.
// Qoidalar (Abdulloh, 2026-12-03): N-guruh → AN (7-guruh → A-7), kurs «Ingliz tili» qoladi, 2+6 narxi
// o'quvchining o'zida (660 000, birinchi oy chala bo'lsa — to'lagan summasi), to'lovlar «Yonda» usuli bilan.
const { randomBytes } = require('crypto');
const { pool } = require('../db');
const db = require('../db');
const sg = require('./studyGroups');
const receiptSnapshot = require('./receiptSnapshot');
const { randomUUID } = require('crypto');

const PRICE = 660000;
const ACTOR = "2+6 jadvalidan import";
const STATUS_MAP = {
    "Tasdiqlandi": 'qaror-jarayonida',
    "Ro'yxatdan o'tdi": 'malumot-berildi',
    "Ro'yxatdan o'tish kk": 'boglanishga-urinilmoqda',
    "Atkaz qildi": 'muvaffaqiyatsiz-sotuv',
    "K-Kasblar": 'muvaffaqiyatsiz-sotuv',
};
const NEW_GROUPS = {
    8: { days: 'juft', timeStart: '14:00', teacher: 'fotima' },
    9: { days: 'toq', timeStart: '14:00', teacher: 'fotima' },
    10: { days: 'toq', timeStart: '14:00', teacher: 'ilyosbek' },
};
const id = p => `${p}${randomBytes(10).toString('hex')}`;
const p9 = s => String(s || '').replace(/\D/g, '').slice(-9);
const dmy = s => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s || '').trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
// Ism solishtirish: kichik harf, apostrof/belgi olib tashlanadi, x→h, «yo»→«yu» farqlari yumshatiladi
const norm = s => String(s || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').replace(/x/g, 'h').replace(/yu/g, 'yo')
    .replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}
const close = (x, y) => x.length >= 3 && y.length >= 3 && lev(x, y) <= Math.max(1, Math.floor(Math.max(x.length, y.length) / 5));
// Ikki xil so'z juftlashishi kerak (familiya va ism), har biri boshqa so'z bilan
function sameName(a, b) {
    const A = norm(a), B = norm(b);
    if (A.length < 2 || B.length < 2) return false;
    for (let i = 0; i < A.length; i++) for (let j = 0; j < A.length; j++) {
        if (i === j) continue;
        for (let k = 0; k < B.length; k++) for (let l = 0; l < B.length; l++) {
            if (k === l) continue;
            if (close(A[i], B[k]) && close(A[j], B[l])) return true;
        }
    }
    return false;
}
const groupNameFor = n => (Number(n) === 7 ? 'A-7' : `A${Number(n)}`);
const today = () => sg.todayTashkent();

async function run({ rows, attendance, dryRun = true }, actorName = ACTOR, actorId = 'import') {
    if (!Array.isArray(rows) || !rows.length || rows.length > 500) throw Object.assign(new Error("Qatorlar noto'g'ri"), { status: 400 });
    const T = today();
    const report = { dryRun, counts: {}, created: { leads: 0, students: 0, members: 0, groups: [], teachers: [] },
        updated: { leads: 0, members: 0 }, archived: [], payments: 0, attendance: 0, warnings: [], students: [] };
    const bump = k => { report.counts[k] = (report.counts[k] || 0) + 1; };
    await sg.ensureStudyTables();
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
        const settings = await sg.getSettings(client);

        // Menejerlar va ustozlar
        const { rows: hr } = await client.query('SELECT id, name, role, department, status FROM hr_employees');
        // Lidlardagi menejer — HR xodimi ID'si (ism bo'yicha, bitta mos kelsa)
        const managerId = name => {
            const k = norm(name)[0];
            const hit = k ? hr.filter(e => e.status !== 'fired' && norm(e.name).some(w => w === k || (k.length >= 4 && w.startsWith(k)))) : [];
            return hit.length === 1 ? hit[0].id : '';
        };
        const findHr = k => hr.find(e => norm(e.name).some(w => w.startsWith(k)));
        const teachers = { kozimxon: findHr('kozim'), ilyosbek: findHr('ilyos'), fotima: findHr('fotima') };
        if (!teachers.fotima) {
            const tpl = teachers.kozimxon || {};
            const fid = `hr${Date.now()}`;
            await client.query(`INSERT INTO hr_employees (id, name, first_name, last_name, role, login, phone, email, department,
                status, join_date, gender, birth_date, start_date, card_number, passport_series, pinfl, address, lang, trial_group_link, langs)
                VALUES ($1,$2,$3,$4,$5,'',$6,'',$7,'active','','female','','2026-11-01','','','','','english','','english')`,
            [fid, 'Fotimaxon Jurabayeva', 'Fotimaxon', 'Jurabayeva', tpl.role || 'teacher', '+998990880394', tpl.department || '']);
            teachers.fotima = { id: fid, name: 'Fotimaxon Jurabayeva' };
            report.created.teachers.push('Fotimaxon Jurabayeva');
        }

        // Guruhlar
        const { rows: gRows } = await client.query(`SELECT id, data FROM study_groups WHERE deleted_at IS NULL`);
        const groups = new Map(gRows.filter(r => !r.data?.archived).map(r => [String(r.data?.name || ''), { id: r.id, ...r.data }]));
        async function groupFor(n) {
            const name = groupNameFor(n);
            if (groups.has(name)) return groups.get(name);
            const spec = NEW_GROUPS[n];
            if (!spec) return null;
            const teacher = teachers[spec.teacher];
            const data = { name, courseId: 'c-english', teacherId: teacher?.id || '', secondTeacherId: '', days: spec.days,
                weekdays: spec.days === 'juft' ? [2, 4, 6] : [1, 3, 5], timeStart: spec.timeStart, duration: 90, roomId: '', tags: ['2+6'],
                startDate: '2026-11-01', endDate: '2027-11-01', archived: false, salesLang: '', salesNumber: null, migrated: false,
                imported: '2+6-jadval', pinnedBy: [], payrollTeacherIds: teacher ? [teacher.id] : [],
                createdAt: new Date().toISOString(), createdBy: actorName, updatedAt: new Date().toISOString(), updatedBy: actorName };
            const gid = id('g_');
            await client.query(`INSERT INTO study_groups (id, data, sales_lang, sales_number) VALUES ($1, $2, NULL, NULL)`, [gid, JSON.stringify(data)]);
            const g = { id: gid, ...data };
            groups.set(name, g);
            report.created.groups.push(`${name} (${teacher?.name || '?'})`);
            return g;
        }

        // Mavjud o'quvchilar, lidlar, a'zoliklar
        const { rows: students } = await client.query(`SELECT id, name, phone, extra_data FROM students`);
        const stByPhone = new Map();
        students.forEach(s => { const k = p9(s.phone); if (k.length === 9 && !stByPhone.has(k)) stByPhone.set(k, s); });
        const { rows: leads } = await client.query(`SELECT * FROM leads WHERE deleted_at IS NULL AND language = 'english'`);
        const leadByPhone = new Map();
        leads.forEach(l => [l.phone, l.phone2].forEach(ph => { const k = p9(ph); if (k.length === 9 && !leadByPhone.has(k)) leadByPhone.set(k, l); }));
        const { rows: members } = await client.query(`SELECT m.*, s.name AS student_name, s.phone AS student_phone
            FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.status <> 'archived'`);
        const usedStudents = new Set();

        for (const r of rows) {
            const phone9 = p9(r.p);
            const gNum = Number(String(r.g || '').replace(/\D/g, '')) || 0;
            const paid = (Number(r.nov) || 0) + (Number(r.dec) || 0);
            const out = { name: r.n, group: gNum ? groupNameFor(gNum) : '', actions: [] };
            report.students.push(out);
            // ---- Lid
            let lead = phone9 ? leadByPhone.get(phone9) : null;
            // To'lov bosqichlari faqat kanonik yo'l bilan (o'quvchi va a'zolik yaratilgach) qo'yiladi
            const status = gNum ? 'qaror-jarayonida' : (STATUS_MAP[r.st] || 'qaror-jarayonida');
            const PAYSTAGE = ['tolov-jarayonida', 'tolov-yopildi'];
            const mgr = managerId(r.mg);
            if (!mgr && r.mg) report.warnings.push(`${r.n}: menejer «${r.mg}» CRM'da topilmadi`);
            const extraTag = { program: '2+6', twoSixStatus: r.st, twoSixConfirmedAt: dmy(r.conf) || null };
            // ---- O'quvchi (faqat guruhdagilar)
            let student = null;
            if (gNum) {
                student = phone9 ? stByPhone.get(phone9) : null;
                if (!student) {
                    const g = groupNameFor(gNum);
                    const gid = groups.get(g)?.id;
                    const dup = members.find(m => (!gid || m.group_id === gid) && sameName(m.student_name, r.n) && !usedStudents.has(m.student_id));
                    if (dup) { student = students.find(s => s.id === dup.student_id) || null; if (student) out.actions.push(`mavjud o'quvchi bilan birlashtirildi: ${dup.student_name}`); }
                }
            }
            try {
                if (lead) {
                    const before = { id: lead.id, updatedAt: lead.updated_at };
                    const patch = { ...before, status: PAYSTAGE.includes(lead.status) ? lead.status : status,
                        managerId: lead.manager_id || mgr || '', ...extraTag };
                    await db.upsertLeadWithClient(client, patch, 'english', { actor: { name: actorName }, requireVersion: false, canonicalPromotion: true });
                    report.updated.leads++; out.actions.push('lid yangilandi');
                } else {
                    const lid = `l${Date.now()}${randomBytes(3).toString('hex')}`;
                    lead = await db.upsertLeadWithClient(client, { id: lid, name: r.n, phone: phone9 ? `+998${phone9}` : '', phone2: '', email: '',
                        managerId: mgr, source: r.src || '2+6', date: dmy(r.reg) || T, status, leadType: '', comments: [], attachments: [],
                        ...extraTag }, 'english', { actor: { name: actorName }, canonicalPromotion: true });
                    lead = { id: lead.id };
                    report.created.leads++; out.actions.push('lid yaratildi');
                }
            } catch (e) { report.warnings.push(`${r.n}: lid — ${e.message}`); }
            bump(`holat:${r.st}`);
            if (!gNum) continue;

            const group = await groupFor(gNum);
            if (!group) { report.warnings.push(`${r.n}: ${gNum}-guruh topilmadi`); continue; }
            const start = dmy(r.start) || group.startDate || '2026-11-01';
            if (!student) {
                const sid = id('s_');
                await client.query(`INSERT INTO students (id, name, phone, group_name, subject, teacher_id, lesson_time, extra_data)
                    VALUES ($1,$2,$3,$4,'english',$5,$6,$7::jsonb)`, [sid, r.n, phone9 ? `+998${phone9}` : '', group.name,
                    group.teacherId || null, group.timeStart || '', JSON.stringify({ leadRef: lead?.id ? { id: lead.id, lang: 'english' } : undefined,
                        status: 'active', serialCode: sid, program: '2+6', createdAt: new Date().toISOString(), source: '2+6-jadval' })]);
                student = { id: sid, name: r.n };
                report.created.students++; out.actions.push("o'quvchi yaratildi");
            } else {
                await client.query(`UPDATE students SET extra_data = extra_data || $2::jsonb WHERE id = $1`,
                    [student.id, JSON.stringify({ program: '2+6', ...(lead?.id && !student.extra_data?.leadRef ? { leadRef: { id: lead.id, lang: 'english' } } : {}) })]);
            }
            usedStudents.add(student.id);
            // ---- A'zolik
            const firstPrice = Number(r.nov) > 0 && Number(r.nov) < PRICE ? Number(r.nov) : PRICE;
            const discounts = [{ id: id('d_'), price: PRICE, from: start, until: '', reason: '2+6 tarifi', by: actorName, at: new Date().toISOString() }];
            if (firstPrice !== PRICE) discounts.push({ id: id('d_'), price: firstPrice, from: start, until: start, reason: "2+6 — birinchi oy (chala oy)", by: actorName, at: new Date().toISOString() });
            let member = members.find(m => m.student_id === student.id && m.group_id === group.id);
            const other = members.filter(m => m.student_id === student.id && m.group_id !== group.id);
            for (const o of other) {
                const oName = [...groups.values()].find(g => g.id === o.group_id)?.name || '';
                if (!/^A-?\d+$/.test(oName)) { report.warnings.push(`${r.n}: ${oName || 'boshqa'} guruhida ham bor — tegilmadi`); continue; }
                await client.query(`UPDATE study_group_members SET status = 'archived', end_date = $2::date,
                    data = data || $3::jsonb, updated_at = now() WHERE id = $1`, [o.id, T,
                    JSON.stringify({ removalReason: 'jadval-boyicha-boshqa-guruh', removedBy: actorName })]);
                o.status = 'archived';
                report.archived.push(`${r.n}: ${oName} dan chiqarildi (jadvalda ${group.name})`);
            }
            if (member) {
                const kept = (member.data?.discounts || []).filter(d => !/2\+6/.test(d.reason || ''));
                await client.query(`UPDATE study_group_members SET start_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1`,
                    [member.id, start, JSON.stringify({ discounts: [...kept, ...discounts], program: '2+6' })]);
                // eski narxdagi hisoblar bekor — quyida 2+6 narxida qayta yoziladi
                await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = '2+6 narxiga o''tkazildi'
                    WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL`, [member.id, actorName]);
                report.updated.members++; out.actions.push("a'zolik yangilandi");
            } else {
                const mid = id('m_');
                await client.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data)
                    VALUES ($1,$2,$3,'active',$4::date,$5::jsonb)`, [mid, group.id, student.id, start,
                    JSON.stringify({ addedBy: actorName, fromLeadId: lead?.id || null, program: '2+6', discounts })]);
                member = { id: mid, group_id: group.id, student_id: student.id };
                members.push({ ...member, status: 'active', student_name: r.n });
                report.created.members++; out.actions.push(`${group.name} guruhiga qo'shildi`);
            }
            await client.query(`UPDATE students SET group_name = $2, teacher_id = $3, lesson_time = $4 WHERE id = $1`,
                [student.id, group.name, group.teacherId || null, group.timeStart || '']);
            if (lead?.id) {
                try {
                    const cur = async () => (await client.query('SELECT status, updated_at, extra_data FROM leads WHERE id = $1', [lead.id])).rows[0];
                    let row = await cur();
                    const sel = { activeStudentId: student.id, activeSelection: { groupId: group.id, startDate: start } };
                    if (row.status !== 'tolov-yopildi') {
                        await db.upsertLeadWithClient(client, { id: lead.id, updatedAt: row.updated_at, status: 'tolov-jarayonida', ...sel },
                            'english', { actor: { name: actorName }, requireVersion: false, canonicalPromotion: true });
                        row = await cur();
                        if (paid > 0) await db.upsertLeadWithClient(client, { id: lead.id, updatedAt: row.updated_at, status: 'tolov-yopildi', ...sel },
                            'english', { actor: { name: actorName }, requireVersion: false, canonicalPromotion: true, canonicalCashClose: true });
                    }
                    out.actions.push(paid > 0 ? "lid: to'lov yopildi" : "lid: to'lov jarayonida");
                } catch (e) { report.warnings.push(`${r.n}: lid bosqichi — ${e.message}`); }
            }
            // ---- Hisoblar (2+6 narxida, startdan bugungacha)
            const memberObj = { id: member.id, studentId: student.id, groupId: group.id, status: 'active', startDate: start, data: { discounts } };
            for (const period of sg.chargeSchedule(memberObj, start, T)) {
                const amount = sg.effectivePrice(memberObj, PRICE, period.date);
                await client.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by)
                    VALUES ($1,$2,$3,'charge',$4,$5,$6::date,$7,$8) ON CONFLICT DO NOTHING`,
                [student.id, group.id, member.id, amount, period.periodIndex, period.date, `${group.name} — ${period.periodIndex + 1}-davr (2+6)`, 'Tizim']);
            }
            // ---- To'lovlar (Yonda)
            for (const [amt, d, label] of [[r.nov, r.novd, 'noyabr'], [r.dec, r.decd, 'dekabr']]) {
                const amount = Number(amt) || 0;
                if (amount <= 0) continue;
                const date = dmy(d) || start;
                const { rows: dupPay } = await client.query(`SELECT 1 FROM study_ledger WHERE student_id = $1 AND kind = 'payment'
                    AND voided_at IS NULL AND amount = $2 AND method = 'yonda'`, [student.id, amount]);
                if (dupPay.length) continue;
                const { rows: [entry] } = await client.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by)
                    VALUES ($1,$2,$3,'payment',$4,$5::date,'yonda',$6,$7) RETURNING id::text`,
                [student.id, group.id, member.id, amount, date, `2+6 — ${label} to'lovi (Yonda orqali)`, actorName]);
                // Kassa jurnali talabi: har to'lovga operatsiya va chek (ota-onaga yuborilmaydi — tarixiy to'lov)
                await client.query('INSERT INTO study_cash_operations(ledger_id,kind,actor_id) VALUES($1,$2,$3)', [entry.id, 'payment', String(actorId)]);
                const snapshot = { version: 1, fiscal: false, issuerName: 'Mavriyat', studentId: student.id, studentName: student.name || r.n,
                    groupId: group.id, groupName: group.name, courseName: 'Ingliz tili (2+6)', amount, method: 'yonda', paidDate: date,
                    transactionId: entry.id, cashierId: String(actorId), cashierName: actorName.slice(0, 120), capturedAt: new Date().toISOString() };
                await client.query(`INSERT INTO study_receipts(id,payment_ledger_id,snapshot_version,snapshot,snapshot_hash) VALUES($1,$2,1,$3::jsonb,$4)`,
                    [randomUUID(), entry.id, receiptSnapshot.canonicalJson(snapshot), receiptSnapshot.digest(snapshot)]);
                report.payments++;
            }
            // ---- Davomat
            const att = attendance?.[r.n] || {};
            for (const month of ['11', '12']) {
                const a = att[month];
                if (!a) continue;
                const present = new Set(a.d || []);
                for (const d of sg.lessonDates(group, `2026-${month}`)) {
                    if (d < start || d > T) continue;
                    const st = present.has(Number(d.slice(8, 10))) ? 'present' : 'absent';
                    const res = await client.query(`INSERT INTO study_attendance (group_id, student_id, date, status, marked_by, marked_at)
                        VALUES ($1,$2,$3::date,$4,$5,now()) ON CONFLICT (group_id, student_id, date) DO UPDATE SET status = EXCLUDED.status,
                        marked_by = EXCLUDED.marked_by, marked_at = now() WHERE $6`, [group.id, student.id, d, st, actorName, month === '11']);
                    report.attendance += res.rowCount;
                }
            }
        }

        // Arxiv: «Test» va birlashtirilgan dublikatlar (jadvaldagi o'quvchi boshqa yozuvda turibdi)
        for (const m of members) {
            if (!m.status || m.status === 'archived' || usedStudents.has(m.student_id)) continue;
            const isTest = /^test$/i.test(String(m.student_name || '').trim());
            const gName = [...groups.values()].find(g => g.id === m.group_id)?.name;
            const dupOf = rows.find(r => r.g && groupNameFor(Number(String(r.g).replace(/\D/g, ''))) === gName && sameName(m.student_name, r.n));
            if (!isTest && !dupOf) continue;
            await client.query(`UPDATE study_group_members SET status = 'archived', end_date = $2::date,
                data = data || $3::jsonb, updated_at = now() WHERE id = $1`, [m.id, T,
                JSON.stringify({ removalReason: isTest ? 'test-yozuv' : 'dublikat', removedBy: actorName })]);
            report.archived.push(`${m.student_name}${dupOf ? ` (dublikat: ${dupOf.n})` : ' (test)'}`);
        }

        await client.query('SET CONSTRAINTS ALL IMMEDIATE'); // kechiktirilgan tekshiruvlar sinovda ham ishlasin
        if (dryRun) await client.query('ROLLBACK'); else await client.query('COMMIT');
        return report;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { run, sameName };

// Import qilingan 2+6 lidlariga haqiqiy to'lov summasi va sanasini yozadi (bot xabarlari va hisobotlar uchun).
// Sana bugungi emas — bot «yangi to'lov» xabarini qayta yubormaydi.
async function fixLeadPayments() {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const { rows } = await client.query(`SELECT l.id, l.extra_data->>'activeStudentId' AS sid,
                (SELECT COALESCE(sum(amount),0) FROM study_ledger x WHERE x.student_id = l.extra_data->>'activeStudentId'
                    AND x.kind='payment' AND x.method='yonda' AND x.voided_at IS NULL) AS paid,
                (SELECT max(date)::text FROM study_ledger x WHERE x.student_id = l.extra_data->>'activeStudentId'
                    AND x.kind='payment' AND x.method='yonda' AND x.voided_at IS NULL) AS last
            FROM leads l WHERE l.deleted_at IS NULL AND l.extra_data->>'program' = '2+6' AND l.status = 'tolov-yopildi'`);
        let n = 0;
        for (const r of rows) {
            if (!Number(r.paid) || !r.last) continue;
            await client.query(`UPDATE leads SET extra_data = extra_data || $2::jsonb, updated_at = now() WHERE id = $1`, [r.id, JSON.stringify({
                paymentClosedSurvey: { actualAmount: Number(r.paid), totalAmount: Number(r.paid), closedDate: r.last, paymentMethod: 'yonda' },
                closedDate: r.last })]);
            n++;
        }
        await client.query('COMMIT');
        return { fixed: n, total: rows.length };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}
module.exports.fixLeadPayments = fixLeadPayments;
