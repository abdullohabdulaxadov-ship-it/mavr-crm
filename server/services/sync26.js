// 2+6 jadvali («Mavr — 2+6 o'quvchilar ro'yxati») → CRM: takroriy, idempotent sinxron.
// importTwoSix (bir martalik ko'chirish) dan farqi:
//  • hech narsani o'chirmaydi va bekor qilmaydi (void yo'q, hisoblar qayta yozilmaydi, a'zolik chegirmalari tegilmaydi);
//  • CRM'da qo'lda kiritilgan ma'lumot ustidan yozmaydi — farq bo'lsa `conflicts` ga tushadi;
//  • ikki marta ishga tushirilsa ikkinchisi 0 o'zgarish beradi (moslashtirish summa/sana, davomat kaliti bo'yicha).
// dryRun=true (standart) — hammasi bitta tranzaksiyada bajariladi va ROLLBACK: aniq natija, hech narsa saqlanmaydi.
// Kirish: { rows, attendance, asOf, dryRun, options }
//   rows[i]: { n, p, src, mg, reg, conf, st, pays: [{ month:'2026-11', amount, date:'dd.mm.yyyy' }], start, g, face }
//   attendance: { [ism]: { '2026-11': [{ group:'7-guruh', d:[11,13,...] }], ... } }  — jadvaldagi ✓ kunlar
//   asOf: jadval holati sanasi (YYYY-MM-DD) — undan keyingi darslarga «yo'q» qo'yilmaydi
const { randomBytes, randomUUID } = require('crypto');
const { pool } = require('../db');
const db = require('../db');
const sg = require('./studyGroups');
const receiptSnapshot = require('./receiptSnapshot');
const { norm, sameName, nameRelated, p9, groupNameFor } = require('./twoSixNames');

const PRICE = 660000;
const ACTOR = '2+6 jadvalidan sinxron';
// Shu aktorlar yozgan yozuvlar «jadvalga tegishli» — jadval bo'yicha yangilanishi mumkin; boshqalari CRM'niki.
const SHEET_ACTORS = /^2\+6 (import|jadvalidan)/;
const STATUS_MAP = {
    "Tasdiqlandi": 'qaror-jarayonida', "Ro'yxatdan o'tdi": 'malumot-berildi', "Ro'yxatdan o'tish kk": 'boglanishga-urinilmoqda',
    "Atkaz qildi": 'muvaffaqiyatsiz-sotuv', "K-Kasblar": 'muvaffaqiyatsiz-sotuv', "To'lov qildi": 'qaror-jarayonida',
};
const SHEET_STAGE = { "Ro'yxatdan o'tish kk": 'kutilmoqda', "Ro'yxatdan o'tdi": 'otdi', 'Tasdiqlandi': 'tasdiqlandi', "To'lov qildi": 'tolov', 'Atkaz qildi': 'bekor', 'K-Kasblar': 'bekor' };
const PAYSTAGE = ['tolov-jarayonida', 'tolov-yopildi'];

const id = p => `${p}${randomBytes(10).toString('hex')}`;
const dmy = s => { const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(String(s || '').trim()); return m ? `${m[3]}-${m[2]}-${m[1]}` : ''; };
const ymd = v => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : (v ? String(v).slice(0, 10) : ''));
const fromSheet = by => SHEET_ACTORS.test(String(by || ''));
const leadJson = r => { const ex = r.extra_data && typeof r.extra_data === 'object' ? r.extra_data : {}; return { ...ex, id: r.id, name: r.name, phone: r.phone, phone2: r.phone2, status: r.status, updatedAt: r.updated_at, managerId: r.manager_id }; };

function validate(input) {
    const { rows } = input || {};
    if (!Array.isArray(rows) || !rows.length || rows.length > 1000) throw Object.assign(new Error("Qatorlar noto'g'ri"), { status: 400 });
    for (const r of rows) if (!r || typeof r.n !== 'string' || !r.n.trim()) throw Object.assign(new Error("Qatorda ism yo'q"), { status: 400 });
}

async function run(input, actorName = ACTOR, actorId = 'sync26') {
    validate(input);
    const { rows, attendance = {}, dryRun = true } = input;
    const T = sg.todayTashkent();
    const asOf = /^\d{4}-\d{2}-\d{2}$/.test(input.asOf || '') && input.asOf <= T ? input.asOf : T;
    const R = { dryRun, asOf, actor: actorName,
        changes: { leadsCreated: 0, leadsUpdated: 0, studentsCreated: 0, membersCreated: 0, membersTransferred: 0, charges: 0, payments: 0, paymentSum: 0,
            leadStage: 0, attendanceAdded: 0, attendanceUpdated: 0 },
        conflicts: [], ambiguous: [], skipped: [], warnings: [], students: [] };
    const conflict = (name, kind, detail) => R.conflicts.push({ name, kind, ...detail });
    await sg.ensureStudyTables();
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);

        // ---- Holat: HR, guruhlar, lidlar, o'quvchilar, a'zoliklar
        const { rows: hr } = await client.query("SELECT id, name, status FROM hr_employees");
        const managerId = name => {
            const k = norm(name)[0];
            const hit = k ? hr.filter(e => e.status !== 'fired' && norm(e.name).some(w => w === k || (k.length >= 4 && w.startsWith(k)))) : [];
            return hit.length === 1 ? hit[0].id : '';
        };
        const { rows: gRows } = await client.query('SELECT id, data FROM study_groups WHERE deleted_at IS NULL');
        const groups = new Map(gRows.filter(r => !r.data?.archived).map(r => [String(r.data?.name || ''), { id: r.id, ...r.data }]));
        const groupById = new Map([...groups.values()].map(g => [g.id, g]));
        const { rows: leadRows } = await client.query("SELECT * FROM leads WHERE deleted_at IS NULL AND language = 'english'");
        const leads = leadRows.map(leadJson);
        const { rows: students } = await client.query('SELECT id, name, phone, extra_data FROM students');
        const { rows: memRows } = await client.query(`SELECT m.*, s.name AS student_name, s.phone AS student_phone
            FROM study_group_members m JOIN students s ON s.id = m.student_id`);
        const members = memRows.map(m => ({ ...m, start_date: ymd(m.start_date), end_date: ymd(m.end_date) }));
        const usedLead = new Set(), usedStudent = new Set();

        const findLead = r => {
            const k = p9(r.p);
            let byPhone = k.length === 9 ? leads.filter(l => !usedLead.has(l.id) && [l.phone, l.phone2].some(x => p9(x) === k)) : [];
            if (byPhone.length > 1) byPhone = byPhone.filter(l => l.program === '2+6' || l.twoSixStatus) .slice(0, 2);
            if (byPhone.length === 1 && !nameRelated(byPhone[0].name, r.n))
                return { ambiguous: [`${byPhone[0].name} (telefon mos, ism boshqa)`] };
            if (byPhone.length === 1) return { lead: byPhone[0] };
            if (byPhone.length > 1) return { ambiguous: byPhone.map(l => l.name) };
            const byName = leads.filter(l => !usedLead.has(l.id) && (l.program === '2+6' || l.twoSixStatus) && sameName(l.name, r.n));
            if (byName.length === 1) {
                const other = p9(byName[0].phone);
                if (k.length === 9 && other.length === 9 && other !== k) return { ambiguous: [`${byName[0].name} (telefon boshqa: …${other.slice(-4)})`] };
                return { lead: byName[0] };
            }
            if (byName.length > 1) return { ambiguous: byName.map(l => l.name) };
            return {};
        };
        const findStudent = (r, lead, group) => {
            const ok = s => s && !usedStudent.has(s.id);
            if (lead?.activeStudentId) { const s = students.find(x => x.id === lead.activeStudentId); if (ok(s)) return s; }
            if (lead) { const s = students.find(x => x.extra_data?.leadRef?.id === lead.id); if (ok(s)) return s; }
            const k = p9(r.p);
            if (k.length === 9) {
                const live = new Set(members.filter(m => m.status !== 'archived').map(m => m.student_id));
                const hits = students.filter(s => p9(s.phone) === k && ok(s) && nameRelated(s.name, r.n));
                const s = hits.find(x => live.has(x.id)) || (hits.length === 1 ? hits[0] : null);
                if (s) return s;
            }
            if (group) {
                const hits = members.filter(m => m.group_id === group.id && m.status !== 'archived' && sameName(m.student_name, r.n) && !usedStudent.has(m.student_id));
                if (hits.length === 1) return students.find(s => s.id === hits[0].student_id) || null;
                if (hits.length > 1) R.ambiguous.push({ name: r.n, kind: "o'quvchi", candidates: hits.map(h => h.student_name) });
            }
            return null;
        };
        // Xato bo'lsa butun tranzaksiya buzilmasin — har lid o'zgarishi alohida SAVEPOINT ichida
        const safe = async fn => {
            await client.query('SAVEPOINT s26');
            try { const v = await fn(); await client.query('RELEASE SAVEPOINT s26'); return v; }
            catch (e) { await client.query('ROLLBACK TO SAVEPOINT s26'); throw e; }
        };
        const updateLead = (lead, patch, extra = {}) => safe(async () => {
            const cur = (await client.query('SELECT updated_at FROM leads WHERE id = $1', [lead.id])).rows[0];
            await db.upsertLeadWithClient(client, { id: lead.id, updatedAt: cur.updated_at, ...patch }, 'english',
                { actor: { name: actorName }, requireVersion: false, canonicalPromotion: true, ...extra });
            Object.assign(lead, patch);
        });

        for (const r of rows) {
            const name = String(r.n).trim();
            const out = { name, actions: [] };
            R.students.push(out);
            const want = groupNameFor(r.g);
            // ---- Lid
            const m = findLead(r);
            if (m.ambiguous) { R.ambiguous.push({ name, kind: 'lid', candidates: m.ambiguous }); out.actions.push('noaniq — tegilmadi'); continue; }
            let lead = m.lead || null;
            const conf = dmy(r.conf) || null;
            if (!lead) {
                const lid = `l${Date.now()}${randomBytes(3).toString('hex')}`;
                const k = p9(r.p);
                const saved = await db.upsertLeadWithClient(client, { id: lid, name, phone: k.length === 9 ? `+998${k}` : '', phone2: '', email: '',
                    managerId: managerId(r.mg), source: r.src || '2+6', date: dmy(r.reg) || T, status: STATUS_MAP[r.st] || 'qaror-jarayonida',
                    leadType: '', comments: [], attachments: [], program: '2+6', twoSixStatus: r.st || '', twoSixConfirmedAt: conf },
                'english', { actor: { name: actorName }, canonicalPromotion: true });
                lead = { id: saved.id, name, phone: k ? `+998${k}` : '', program: '2+6', twoSixStatus: r.st, status: STATUS_MAP[r.st] || 'qaror-jarayonida' };
                leads.push(lead);
                R.changes.leadsCreated++; out.actions.push('lid yaratildi');
            } else {
                const patch = {};
                if ((lead.twoSixStatus || '') !== (r.st || '')) patch.twoSixStatus = r.st || '';
                if (conf && !lead.twoSixConfirmedAt) patch.twoSixConfirmedAt = conf;
                if (lead.program !== '2+6' && !lead.twoSixCategory) patch.program = '2+6';
                // CRM'da qo'lda qo'yilgan bosqich (twoSixStage) jadvalnikidan farq qilsa — tegilmaydi, hisobotga
                const sheetStage = SHEET_STAGE[r.st];
                if (lead.twoSixStage && sheetStage && lead.twoSixStage !== sheetStage)
                    conflict(name, 'bosqich', { sheet: r.st, crm: lead.twoSixStage, note: "CRM'da qo'lda qo'yilgan bosqich saqlandi" });
                if (Object.keys(patch).length) {
                    try { await updateLead(lead, patch); R.changes.leadsUpdated++; out.actions.push(`lid: ${Object.keys(patch).join(', ')}`); }
                    catch (e) { R.warnings.push(`${name}: lid — ${e.message}`); }
                }
            }
            usedLead.add(lead.id);
            if (!want) {
                const live = lead.activeStudentId && members.some(x => x.student_id === lead.activeStudentId && x.status !== 'archived');
                if (live) conflict(name, 'guruh', { sheet: '(guruhsiz)', crm: "CRM'da guruhda", note: 'tegilmadi' });
                continue;
            }
            if (['Atkaz qildi', 'K-Kasblar', "Ro'yxatdan o'tish kk"].includes(r.st))
                conflict(name, 'holat/guruh', { sheet: `${r.st}, ${want}`, crm: '', note: 'jadvalda holat va guruh bir-biriga zid' });
            const group = groups.get(want);
            if (!group) { R.skipped.push({ name, reason: `${want} guruhi CRM'da yo'q` }); continue; }

            // ---- O'quvchi
            let student = findStudent(r, lead, group);
            const start = dmy(r.start) || group.startDate || T;
            if (!student) {
                const sid = id('s_');
                const k = p9(r.p);
                await client.query(`INSERT INTO students (id, name, phone, group_name, subject, teacher_id, lesson_time, extra_data)
                    VALUES ($1,$2,$3,$4,'english',$5,$6,$7::jsonb)`, [sid, name, k.length === 9 ? `+998${k}` : '', group.name, group.teacherId || null,
                    group.timeStart || '', JSON.stringify({ leadRef: { id: lead.id, lang: 'english' }, status: 'active', serialCode: sid, program: '2+6',
                        createdAt: new Date().toISOString(), source: '2+6-jadval-sinxron' })]);
                student = { id: sid, name, phone: k, extra_data: { leadRef: { id: lead.id } } };
                students.push(student);
                R.changes.studentsCreated++; out.actions.push("o'quvchi yaratildi");
            }
            usedStudent.add(student.id);

            // ---- A'zolik
            let member = members.find(x => x.student_id === student.id && x.group_id === group.id && x.status !== 'archived');
            const otherLive = members.filter(x => x.student_id === student.id && x.group_id !== group.id && x.status !== 'archived'
                && /^A-?\d+$/.test(groupById.get(x.group_id)?.name || ''));
            if (!member && otherLive.length) {
                const manual = otherLive.filter(x => !fromSheet(x.data?.addedBy));
                if (manual.length) {
                    conflict(name, 'guruh', { sheet: want, crm: manual.map(x => groupById.get(x.group_id)?.name).join(', '),
                        note: "CRM'da qo'lda qo'shilgan a'zolik — ko'chirilmadi" });
                    continue;
                }
                for (const o of otherLive) {
                    await client.query(`UPDATE study_group_members SET status = 'archived', end_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1`,
                        [o.id, T, JSON.stringify({ removalReason: 'jadval-boyicha-boshqa-guruh', removedBy: actorName, transferTo: group.id })]);
                    o.status = 'archived'; o.end_date = T;
                    out.actions.push(`${groupById.get(o.group_id)?.name} → ${group.name}`);
                }
                R.changes.membersTransferred++;
            }
            if (member) {
                if (r.start && member.start_date !== dmy(r.start))
                    R.warnings.push(`${name}: boshlanish sanasi jadvalda ${dmy(r.start)}, CRM'da ${member.start_date} — tegilmadi`);
            } else {
                const firstPay = (r.pays || [])[0];
                const firstPrice = firstPay && firstPay.amount > 0 && firstPay.amount < PRICE ? Number(firstPay.amount) : PRICE;
                const discounts = [{ id: id('d_'), price: PRICE, from: start, until: '', reason: '2+6 tarifi', by: actorName, at: new Date().toISOString() }];
                if (firstPrice !== PRICE) discounts.push({ id: id('d_'), price: firstPrice, from: start, until: start, reason: '2+6 — birinchi oy (chala oy)', by: actorName, at: new Date().toISOString() });
                const mid = id('m_');
                await client.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data) VALUES ($1,$2,$3,'active',$4::date,$5::jsonb)`,
                    [mid, group.id, student.id, start, JSON.stringify({ addedBy: actorName, fromLeadId: lead.id, program: '2+6', discounts })]);
                member = { id: mid, group_id: group.id, student_id: student.id, status: 'active', start_date: start, end_date: '', data: { addedBy: actorName, discounts }, student_name: name };
                members.push(member);
                await client.query(`UPDATE students SET group_name = $2, teacher_id = $3, lesson_time = $4, extra_data = extra_data || $5::jsonb WHERE id = $1`,
                    [student.id, group.name, group.teacherId || null, group.timeStart || '', JSON.stringify({ program: '2+6',
                        ...(student.extra_data?.leadRef ? {} : { leadRef: { id: lead.id, lang: 'english' } }) })]);
                R.changes.membersCreated++; out.actions.push(`${group.name} guruhiga qo'shildi`);
                const memberObj = { id: mid, studentId: student.id, groupId: group.id, status: 'active', startDate: start, data: { discounts } };
                for (const period of sg.chargeSchedule(memberObj, start, T)) {
                    const res = await client.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by)
                        VALUES ($1,$2,$3,'charge',$4,$5,$6::date,$7,'Tizim') ON CONFLICT DO NOTHING`,
                    [student.id, group.id, mid, sg.effectivePrice(memberObj, PRICE, period.date), period.periodIndex, period.date, `${group.name} — ${period.periodIndex + 1}-davr (2+6)`]);
                    R.changes.charges += res.rowCount;
                }
            }

            // ---- To'lovlar: jadvaldagi har oy summasi CRM'dagi biror jonli to'lov bilan moslashsa — tegilmaydi
            const { rows: live } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date, method, created_by FROM study_ledger
                WHERE student_id = $1 AND kind = 'payment' AND voided_at IS NULL ORDER BY date, id`, [student.id]);
            const used = new Set();
            let addedPay = 0;
            for (const sp of r.pays || []) {
                const amount = Math.round(Number(sp.amount) || 0);
                if (amount <= 0) continue;
                const date = dmy(sp.date) || start;
                const month = (sp.month || date).slice(0, 7);
                const pick = f => live.find(x => !used.has(x.id) && f(x));
                const hit = pick(x => Number(x.amount) === amount && x.date === date) || pick(x => Number(x.amount) === amount && x.date.slice(0, 7) === month)
                    || pick(x => Number(x.amount) === amount);
                if (hit) { used.add(hit.id); if (hit.date !== date) R.warnings.push(`${name}: ${month} to'lovi sanasi jadvalda ${date}, CRM'da ${hit.date}`); continue; }
                const sameMonth = live.filter(x => !used.has(x.id) && x.date.slice(0, 7) === date.slice(0, 7));
                if (sameMonth.length) {
                    conflict(name, "to'lov", { sheet: `${amount} @ ${date}`, crm: sameMonth.map(x => `${Number(x.amount)} @ ${x.date} (${x.method})`).join('; '), note: 'summa farqli — yozilmadi' });
                    continue;
                }
                if (date > T) { R.warnings.push(`${name}: kelajak sanali to'lov (${date}) — o'tkazib yuborildi`); continue; }
                const label = { '11': 'noyabr', '12': 'dekabr', '01': 'yanvar', '02': 'fevral', '03': 'mart', '04': 'aprel' }[month.slice(5)] || month;
                const { rows: [entry] } = await client.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by)
                    VALUES ($1,$2,$3,'payment',$4,$5::date,'yonda',$6,$7) RETURNING id::text`,
                [student.id, group.id, member.id, amount, date, `2+6 — ${label} to'lovi (Yonda orqali, jadvaldan)`, actorName]);
                await client.query('INSERT INTO study_cash_operations(ledger_id,kind,actor_id) VALUES($1,$2,$3)', [entry.id, 'payment', String(actorId)]);
                const snapshot = { version: 1, fiscal: false, issuerName: 'Mavriyat', studentId: student.id, studentName: student.name || name,
                    groupId: group.id, groupName: group.name, courseName: 'Ingliz tili (2+6)', amount, method: 'yonda', paidDate: date,
                    transactionId: entry.id, cashierId: String(actorId), cashierName: actorName.slice(0, 120), capturedAt: new Date().toISOString() };
                await client.query('INSERT INTO study_receipts(id,payment_ledger_id,snapshot_version,snapshot,snapshot_hash) VALUES($1,$2,1,$3::jsonb,$4)',
                    [randomUUID(), entry.id, receiptSnapshot.canonicalJson(snapshot), receiptSnapshot.digest(snapshot)]);
                live.push({ id: entry.id, amount, date, method: 'yonda', created_by: actorName }); used.add(entry.id);
                R.changes.payments++; R.changes.paymentSum += amount; addedPay++; out.actions.push(`to'lov ${amount} (${date})`);
            }
            const manual = live.filter(x => !fromSheet(x.created_by)), sheetPaid = live.filter(x => fromSheet(x.created_by));
            const sheetSum = (r.pays || []).reduce((a, x) => a + (Number(x.amount) || 0), 0), crmSum = live.reduce((a, x) => a + Number(x.amount), 0);
            if (manual.length && sheetPaid.length && crmSum > sheetSum)
                conflict(name, "to'lov ikkilangan", { sheet: sheetSum, crm: crmSum, note: `qo'lda: ${manual.map(x => `${Number(x.amount)} ${x.method} ${x.date}`).join('; ')} + Yonda: ${sheetPaid.map(x => `${Number(x.amount)} ${x.date}`).join('; ')}` });

            // ---- Lid bosqichi: faqat shu sinxron biriktirgan (yoki hali biriktirilmagan) lid oldinga suriladi
            try {
                const cur = (await client.query('SELECT status, extra_data FROM leads WHERE id = $1', [lead.id])).rows[0];
                const paid = live.reduce((a, x) => a + Number(x.amount), 0);
                const linkedTo = cur.extra_data?.activeStudentId || '';
                const sel = { activeStudentId: student.id, activeSelection: { groupId: group.id, startDate: member.start_date || start } };
                if (linkedTo && linkedTo !== student.id) conflict(name, 'lid', { note: "lid boshqa o'quvchiga biriktirilgan — tegilmadi" });
                else if (linkedTo && cur.status !== 'tolov-yopildi' && paid > 0 && !addedPay)
                    R.warnings.push(`${name}: lid «${cur.status}», to'lov bor — CRM'da qo'lda yopilishi kerak (tegilmadi)`);
                else if (cur.status !== 'tolov-yopildi' && (!linkedTo || addedPay)) {
                    if (!linkedTo || cur.status !== 'tolov-jarayonida') await updateLead(lead, { status: 'tolov-jarayonida', ...sel });
                    if (paid > 0) {
                        const last = live.map(x => x.date).sort().slice(-1)[0];
                        await updateLead(lead, { status: 'tolov-yopildi', ...sel }, { canonicalCashClose: true });
                        // haqiqiy summa/sana (importTwoSix.fixLeadPayments kabi) — bot va hisobotlar 1 500 000 ko'rsatmasin
                        await client.query(`UPDATE leads SET extra_data = extra_data || $2::jsonb, updated_at = now() WHERE id = $1`, [lead.id, JSON.stringify({
                            paymentClosedSurvey: { actualAmount: paid, totalAmount: paid, closedDate: last, paymentMethod: 'yonda' }, closedDate: last })]);
                    }
                    R.changes.leadStage++; out.actions.push(paid > 0 ? "lid: to'lov yopildi" : "lid: to'lov jarayonida");
                }
            } catch (e) { R.warnings.push(`${name}: lid bosqichi — ${e.message}`); }

            // ---- Davomat: jadvaldagi har oy bloki o'sha oydagi guruhga (o'quvchi shu guruhda a'zo bo'lgan bo'lsa)
            for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {})) {
                if (!/^\d{4}-\d{2}$/.test(month)) continue;
                for (const b of Array.isArray(blocks) ? blocks : [blocks]) {
                    const g = groups.get(groupNameFor(b.group || r.g));
                    const present = new Set((b.d || []).map(d => `${month}-${String(d).padStart(2, '0')}`));
                    if (!g) { if (present.size) R.skipped.push({ name, reason: `davomat: ${b.group} guruhi yo'q`, month }); continue; }
                    const mem = members.filter(x => x.student_id === student.id && x.group_id === g.id);
                    if (!mem.length) { if (present.size) R.skipped.push({ name, reason: `davomat: ${g.name} a'zoligi yo'q`, month, dates: [...present].sort() }); continue; }
                    const lessons = sg.lessonDates(g, month);
                    for (const d of present) if (!lessons.includes(d)) R.skipped.push({ name, reason: `davomat: ${d} — ${g.name} uchun dars kuni emas`, month });
                    const covers = d => mem.some(x => (!x.start_date || x.start_date <= d) && (!x.end_date || x.end_date >= d));
                    const sheetStart = dmy(r.start) || '';
                    const { rows: cur } = await client.query(`SELECT date::text AS date, status, marked_by FROM study_attendance WHERE group_id = $1 AND student_id = $2
                        AND date BETWEEN $3::date AND ($3::date + interval '1 month' - interval '1 day')`, [g.id, student.id, `${month}-01`]);
                    const have = new Map(cur.map(x => [x.date, x]));
                    for (const d of lessons) {
                        if (d > asOf) continue;
                        const isP = present.has(d);
                        if (!covers(d)) { if (isP) R.skipped.push({ name, reason: `davomat: ${d} a'zolik boshlanishidan oldin (${g.name})`, month }); continue; }
                        if (!isP && sheetStart && d < sheetStart) continue;
                        const st = isP ? 'present' : 'absent';
                        const ex = have.get(d);
                        if (!ex) {
                            const res = await client.query(`INSERT INTO study_attendance (group_id, student_id, date, status, marked_by, marked_at)
                                VALUES ($1,$2,$3::date,$4,$5,now()) ON CONFLICT DO NOTHING`, [g.id, student.id, d, st, actorName]);
                            R.changes.attendanceAdded += res.rowCount;
                            continue;
                        }
                        const same = ex.status === st || (st === 'present' && ex.status === 'late') || (st === 'absent' && ex.status === 'excused');
                        if (same) continue;
                        if (!fromSheet(ex.marked_by)) { conflict(name, 'davomat', { group: g.name, date: d, sheet: st, crm: ex.status, by: ex.marked_by, note: "CRM'da belgilangan — saqlandi" }); continue; }
                        const res = await client.query(`UPDATE study_attendance SET status = $4, marked_by = $5, marked_at = now()
                            WHERE group_id = $1 AND student_id = $2 AND date = $3::date AND marked_by = $6`, [g.id, student.id, d, st, actorName, ex.marked_by]);
                        R.changes.attendanceUpdated += res.rowCount;
                    }
                }
            }
        }

        const total = Object.entries(R.changes).filter(([k]) => k !== 'paymentSum').reduce((a, [, v]) => a + v, 0);
        R.totalChanges = total;
        // Audit: har haqiqiy ishga tushirish json_data'da iz qoldiradi (sinovda ROLLBACK bilan yo'qoladi)
        if (total) {
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES (NULL, NULL, 'sync26', $1, $2::jsonb, $3)`,
                [`2+6 jadvalidan sinxron: ${total} o'zgarish`, JSON.stringify({ asOf, changes: R.changes, conflicts: R.conflicts.length }), actorName.slice(0, 120)]);
        }
        await client.query('SET CONSTRAINTS ALL IMMEDIATE');
        if (dryRun) await client.query('ROLLBACK'); else await client.query('COMMIT');
        R.students = R.students.filter(s => s.actions.length);
        return R;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { run, ACTOR, SHEET_ACTORS, groupNameFor };
