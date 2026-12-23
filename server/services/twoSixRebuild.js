'use strict';
// 2+6 moliyasini 2+6 saytidan (lc.2plus6.uz) qayta qurish — rahbar qarori 2026-12-18.
// Har o'quvchi uchun:
//  • ingliz guruhlaridagi barcha a'zoliklaridagi eski to'lov/kreditlar bekor qilinadi (storno, o'chirilmaydi);
//  • asosiy (joriy) a'zolikda hisob: 1- va 2-davr = 2+6 narxi (660 000 yoki eski 612 000), 3-davrdan 0 (subsidiya);
//    boshqa a'zoliklardagi hisoblar bekor + billFrom (qayta yozilmasin);
//  • saytdagi to'lovlar o'z sanasi va summasi bilan (bir kunda to'langan qismlar — bitta to'lov) «yonda» usulida yoziladi;
//  • mode 'zero' — saytda yo'q (tasdiqlanmagan / to'lov qilmagan): hisob 0, qarz yo'q, to'lovlarga tegilmaydi;
//  • twoSixActivatedAt — faollashgan sana (saytdagi birinchi dars kuni; noyabrgacha boshlaganlarda CRM'dagi noyabr birinchi darsi).
// Kassa jurnaliga bog'langan (chek / kassa operatsiyasi / qaytarish) yoki maoshi tasdiqlangan to'lov bo'lsa — o'quvchiga tegilmaydi.
// Admin-only; preview — butun ish tranzaksiyada bajarilib ROLLBACK qilinadi (natija aynan apply'dagidek).
const sg = require('./studyGroups');
const TSA = require('./twoSixActivation');
const receiptSnapshot = require('./receiptSnapshot');
const { randomUUID } = require('crypto');

const fail = (message, status = 400) => Object.assign(new Error(message), { status });
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));
const REASON = "2+6 moliyasi 2+6 saytidan qayta qurildi (2026-12-18)";
const PROGRAM_PERIODS = 2;
const d10 = v => (v instanceof Date
    ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
    : (v ? String(v).slice(0, 10) : ''));

async function journaled(client, id) {
    const { rows: [j] } = await client.query(`SELECT
        (to_regclass('study_cash_operations') IS NOT NULL AND EXISTS(SELECT 1 FROM study_cash_operations WHERE ledger_id = $1)) AS op,
        (to_regclass('study_receipts') IS NOT NULL AND EXISTS(SELECT 1 FROM study_receipts WHERE payment_ledger_id = $1)) AS receipt,
        (to_regclass('study_refund_requests') IS NOT NULL AND EXISTS(SELECT 1 FROM study_refund_requests WHERE original_payment_id = $1)) AS refund`, [id]);
    return j.op || j.receipt || j.refund;
}

async function one(client, it, actor, settings, actorId) {
    const { studentId, memberId, mode } = it;
    if (typeof studentId !== 'string' || typeof memberId !== 'string' || !['paid', 'zero'].includes(mode)) throw fail(`Noto'g'ri element: ${JSON.stringify(it).slice(0, 200)}`);
    const price = mode === 'zero' ? 0 : Math.round(Number(it.price));
    if (mode === 'paid' && ![660000, 612000].includes(price)) throw fail(`Narx noto'g'ri: ${it.price}`);
    const pays = Array.isArray(it.payments) ? it.payments : [];
    for (const p of pays) if (!isDay(p.date) || !(Number(p.amount) >= 1000)) throw fail(`To'lov noto'g'ri: ${JSON.stringify(p)}`);

    const { rows: mems } = await client.query(`SELECT m.*, s.name AS student_name, s.phone AS student_phone, s.extra_data AS student_extra,
            g.data AS group_data
        FROM study_group_members m JOIN students s ON s.id = m.student_id JOIN study_groups g ON g.id = m.group_id
        WHERE m.student_id = $1 FOR UPDATE OF m`, [studentId]);
    const target = mems.find(m => m.id === memberId);
    if (!target) return { studentId, memberId, skip: "a'zolik topilmadi" };
    const english = m => /^A/.test(String(m.group_data?.name || '')) ; // A1…A12, A-7
    const scope = mems.filter(m => m.id === memberId || english(m));
    const base = { studentId, memberId, name: target.student_name, group: target.group_data?.name || '', mode };

    const before = (await sg.balancesFor(client, [studentId])).get(studentId) || {};
    const { rows: live } = await client.query(`SELECT id::text, member_id, kind, amount::numeric AS amount, date, method, note FROM study_ledger
        WHERE student_id = $1 AND member_id = ANY($2) AND voided_at IS NULL ORDER BY date, id`, [studentId, scope.map(m => m.id)]);
    const oldPays = live.filter(e => e.kind === 'payment' || e.kind === 'credit');

    // Saytdagi to'lovlar bilan solishtirish: bir xil summa (±10 kun) bo'lgan amaldagi to'lov saqlanadi (kassa cheki buzilmaydi);
    // mos kelmagan oddiy to'lov bekor qilinadi; mos kelmagan kassa/maosh to'lovi saqlanadi va hisobotda ko'rsatiladi (qo'lda qaytarish).
    const dd = (x, y) => Math.abs(Date.parse(x) - Date.parse(y)) / 864e5;
    const amt = v => Math.round(Number(v));
    const keep = new Set(); const toInsert = []; const notes = [];
    const site = [...pays].sort((x, y) => x.date.localeCompare(y.date)).map(p => ({ ...p, amount: amt(p.amount), used: false }));
    const olds = oldPays.filter(e => e.kind === 'payment').map(e => ({ ...e, d: d10(e.date), a: amt(e.amount) }));
    const free = () => olds.filter(e => !keep.has(e.id));
    if (mode === 'paid') {
        // a) aniq summa ±10 kun
        for (const p of site) { const h = free().filter(e => e.a === p.amount && dd(e.d, p.date) <= 10).sort((x, y) => dd(x.d, p.date) - dd(y.d, p.date))[0]; if (h) { keep.add(h.id); p.used = true; } }
        // b) bitta CRM to'lovi = saytdagi 2–3 ketma-ket to'lov yig'indisi (±10 kun)
        for (const e of free()) {
            const near = site.filter(p => !p.used && dd(e.d, p.date) <= 10);
            for (let i = 0; i < near.length && !keep.has(e.id); i++) for (let k = 2; k <= 3 && i + k <= near.length; k++) {
                const part = near.slice(i, i + k); if (part.reduce((t, p) => t + p.amount, 0) === e.a) { keep.add(e.id); part.forEach(p => { p.used = true; }); break; }
            }
        }
        // c) yaqin summa (farq ≤ 5 000 yoki 1%) ±10 kun — CRM to'lovi saqlanadi, farq izohda
        for (const p of site.filter(x => !x.used)) {
            const h = free().filter(e => Math.abs(e.a - p.amount) <= Math.max(5000, p.amount * 0.01) && dd(e.d, p.date) <= 10).sort((x, y) => Math.abs(x.a - p.amount) - Math.abs(y.a - p.amount))[0];
            if (h) { keep.add(h.id); p.used = true; notes.push(`${p.date}: CRM ${h.a} / sayt ${p.amount} (farq ${p.amount - h.a})`); }
        }
        // d) kassadagi boshqa summa ±10 kun — CRM to'lovi saqlanadi, sayt ko'p bo'lsa farqi qo'shiladi
        for (const p of site.filter(x => !x.used)) {
            const h = free().filter(e => dd(e.d, p.date) <= 10).sort((x, y) => dd(x.d, p.date) - dd(y.d, p.date))[0];
            if (!h) continue;
            if (h.a > p.amount) { p.used = true; toInsert.push(p); notes.push(`${p.date}: CRM ${h.a} bekor, sayt ${p.amount} yozildi`); continue; }
            keep.add(h.id); p.used = true;
            if (p.amount - h.a >= 1000) { toInsert.push({ date: p.date, amount: p.amount - h.a, note: `${p.note || '2+6 sayti'} · CRM'dagi ${h.a} dan tashqari farq` }); notes.push(`${p.date}: CRM ${h.a} + farq ${p.amount - h.a} = sayt ${p.amount}`); }
            else notes.push(`${p.date}: CRM ${h.a} saytdagidan (${p.amount}) ${h.a - p.amount} ko'p — kassa orqali tekshirish`);
        }
        for (const p of site) if (!p.used) toInsert.push(p);
    }
    const stuck = []; const voidIds = [];
    if (mode === 'paid') for (const e of oldPays) {
        if (keep.has(e.id)) continue;
        // kassa chekli to'lov ham bekor qilinadi (rahbar ruxsati 2026-12-18); faqat qaytarish so'rovi yoki tasdiqlangan maosh bo'lsa — qoladi
        const { rows: [rq] } = await client.query(`SELECT to_regclass('study_refund_requests') IS NOT NULL AND EXISTS(SELECT 1 FROM study_refund_requests WHERE original_payment_id = $1) AS r`, [e.id]);
        let locked = Boolean(rq?.r);
        if (!locked && e.kind === 'payment') { try { await require('./salaryPaymentVoidGuard').assertCashVoidAllowed(client, e.id); } catch { locked = true; } }
        if (locked) stuck.push(`${d10(e.date)} ${Number(e.amount)} ${e.method || ''}`); else voidIds.push(e.id);
    }

    // 1) mos kelmagan oddiy to'lovlar bekor
    for (const id of voidIds)
        await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1 AND voided_at IS NULL`, [id, actor, REASON]);

    // 2) boshqa a'zoliklardagi hisoblar bekor + qayta yozilmasin
    for (const m of scope) {
        if (m.id === memberId) continue;
        await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL`, [m.id, actor, REASON]);
        await client.query(`UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1`, [m.id, JSON.stringify({ billFrom: '2999-12-31' })]);
    }

    // 3) asosiy a'zolik narxi: 1–2-davr = price, 3-davrdan 0
    const { rows: [grow] } = await client.query('SELECT * FROM study_groups WHERE id = $1', [target.group_id]);
    const group = sg.rowToGroup(grow);
    const member = { id: target.id, groupId: target.group_id, studentId, status: target.status, startDate: d10(target.start_date), endDate: d10(target.end_date), data: target.data || {} };
    const billingStart = settings.billing?.startDate || sg.todayTashkent();
    const { first } = sg.billingWindow(member, group, sg.todayTashkent(), billingStart);
    const sched = sg.chargeSchedule(member, first, sg.shiftDate(first, 400));
    const p3 = sched[PROGRAM_PERIODS]?.date || sg.shiftDate(first, 60);
    const at = new Date().toISOString();
    const discounts = mode === 'zero'
        ? [{ id: 'd_26z_' + Date.now().toString(36), price: 0, from: '2000-01-01', until: '', reason: '2+6 — saytda yo\'q (tasdiqlanmagan / to\'lov qilmagan): hisob yo\'q', by: actor, at }]
        : [{ id: 'd_26a_' + Date.now().toString(36), price, from: '2000-01-01', until: sg.shiftDate(p3, -1), reason: `2+6 — o'quvchi to'laydigan 2 oy (${price})`, by: actor, at },
            { id: 'd_26s_' + Date.now().toString(36), price: 0, from: p3, until: '', reason: '2+6 — 3-oydan subsidiya', by: actor, at }];
    const prevDiscounts = target.data?.discounts || [];
    await client.query(`UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1`,
        [memberId, JSON.stringify({ discounts, program: '2+6', twoSixRebuild: { at, by: actor, prevDiscounts } })]);
    // hisoblarni yetkazish va yangi narxga keltirish
    const { rows: [fresh] } = await client.query(`SELECT m.*, s.name AS student_name FROM study_group_members m JOIN students s ON s.id = m.student_id WHERE m.id = $1`, [memberId]);
    const accrMember = sg.rowToMember(fresh);
    await sg.accrueCharges(client, [accrMember], new Map([[group.id, group]]), settings);
    const { rows: charges } = await client.query(`SELECT id, amount, date FROM study_ledger WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL`, [memberId]);
    for (const c of charges) {
        const amount = sg.effectivePrice(accrMember, d10(c.date)) ?? 0;
        if (Number(c.amount) !== amount) await client.query(`UPDATE study_ledger SET amount = $2, note = COALESCE(note,'') || $3 WHERE id = $1`, [c.id, amount, ` · 2+6: ${amount}`]);
    }

    // 4) saytdagi to'lovlar
    if (mode === 'paid') for (const p of toInsert) {
        const amount = Math.round(Number(p.amount));
        const { rows: [entry] } = await client.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, date, method, note, created_by)
            VALUES ($1, $2, $3, 'payment', $4, $5::date, 'yonda', $6, $7) RETURNING id::text`,
        [studentId, target.group_id, memberId, amount, p.date, String(p.note || '2+6 sayti').slice(0, 300), actor]);
        const { rows: [cj] } = await client.query(`SELECT to_regclass('study_cash_operations') IS NOT NULL AS ops, to_regclass('study_receipts') IS NOT NULL AS rec`);
        if (cj.ops) await client.query('INSERT INTO study_cash_operations(ledger_id,kind,actor_id) VALUES($1,$2,$3)', [entry.id, 'payment', String(actorId)]);
        if (cj.rec) {
            const snapshot = { version: 1, fiscal: false, issuerName: 'Mavriyat', studentId, studentName: target.student_name,
                groupId: target.group_id, groupName: target.group_data?.name || '', courseName: 'Ingliz tili (2+6)', amount, method: 'yonda', paidDate: p.date,
                transactionId: entry.id, cashierId: String(actorId), cashierName: actor, capturedAt: new Date().toISOString() };
            await client.query('INSERT INTO study_receipts(id,payment_ledger_id,snapshot_version,snapshot,snapshot_hash) VALUES($1,$2,1,$3::jsonb,$4)',
                [randomUUID(), entry.id, receiptSnapshot.canonicalJson(snapshot), receiptSnapshot.digest(snapshot)]);
        }
    }

    // 5) faollashgan sana
    let activation = it.activation;
    if (activation === 'nov-first') {
        const { rows: [a] } = await client.query(`SELECT MIN(date)::text AS d FROM study_attendance WHERE student_id = $1 AND date >= '2026-11-01' AND status IN ('present','late')`, [studentId]);
        activation = a?.d || d10(target.start_date);
    }
    let activationSet = '';
    if (mode === 'paid' && isDay(activation)) { await TSA.save(client, studentId, activation, { name: actor }, '2+6 sayti (qayta qurish)'); activationSet = activation; }

    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'twosix-rebuild',$3,$4::jsonb,$5)`,
        [target.group_id, studentId, `${target.student_name}: 2+6 moliyasi saytdan qayta qurildi (${mode === 'zero' ? 'hisob 0' : `${pays.length} ta to'lov, narx ${price}`})`,
            JSON.stringify({ source: 'twosix-rebuild', voidedPayments: voidIds, keptPayments: [...keep], stuck, notes, pays, price, activation: activationSet }), actor]);

    const after = (await sg.balancesFor(client, [studentId])).get(studentId) || {};
    return { ...base, price, p3, activation: activationSet,
        voided: oldPays.filter(e => voidIds.includes(e.id)).map(e => `${d10(e.date)} ${Number(e.amount)} ${e.method || e.kind}`),
        kept: oldPays.filter(e => keep.has(e.id)).map(e => `${d10(e.date)} ${Number(e.amount)}`),
        added: toInsert.map(p => `${p.date} ${Math.round(Number(p.amount))}`), stuck, notes,
        keptPays: mode === 'zero' ? oldPays.map(e => `${d10(e.date)} ${Number(e.amount)}`) : [],
        before: { charged: before.charged, paid: before.paid, balance: before.balance },
        after: { charged: after.charged, paid: after.paid, balance: after.balance, dueDate: after.dueDate } };
}

async function run(pool, items, user, apply) {
    if (!Array.isArray(items) || !items.length || items.length > 200) throw fail("items ro'yxati noto'g'ri");
    const actor = String(user?.name || user?.email || 'admin').slice(0, 120);
    const actorId = String(user?.id || 'admin');
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
        const settings = await sg.getSettings(client);
        const results = [];
        for (const it of items) {
            await client.query('SAVEPOINT it');
            try { results.push(await one(client, it, actor, settings, actorId)); await client.query('RELEASE SAVEPOINT it'); }
            catch (err) { await client.query('ROLLBACK TO SAVEPOINT it'); results.push({ studentId: it?.studentId, error: err.message }); }
        }
        // kechiktirilgan kassa tekshiruvlari preview'da ham ishlasin
        await client.query('SET CONSTRAINTS ALL IMMEDIATE');
        await client.query(apply ? 'COMMIT' : 'ROLLBACK');
        return { applied: Boolean(apply), results };
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { run, REASON };
