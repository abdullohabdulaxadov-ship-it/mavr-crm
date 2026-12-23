// 2+6 jadvali («Mavr — 2+6 o'quvchilar ro'yxati») → CRM: takroriy, idempotent sinxron.
// importTwoSix (bir martalik ko'chirish) dan farqi:
//  • hech narsani o'chirmaydi va bekor qilmaydi (void yo'q, hisoblar qayta yozilmaydi, a'zolik chegirmalari tegilmaydi);
//  • CRM'da qo'lda kiritilgan ma'lumot ustidan yozmaydi — farq bo'lsa `conflicts` ga tushadi;
//  • ikki marta ishga tushirilsa ikkinchisi 0 o'zgarish beradi (moslashtirish summa/sana, davomat kaliti bo'yicha).
// dryRun=true (standart) — hammasi bitta tranzaksiyada bajariladi va ROLLBACK: aniq natija, hech narsa saqlanmaydi.
// Kirish: { rows, attendance, asOf, dryRun, options }
//   rows[i]: { n, p, src, mg, reg, conf, st, pays: [{ month:'2026-11', amount, date:'dd.mm.yyyy' }], start, g, face }
//   attendance: { [ism]: { '2026-11': [{ group:'7-guruh', d:[11,13,...] }], ... } }  — jadvaldagi ✓ kunlar
//   asOf: jadval holati sanasi (YYYY-MM-DD, standart — kecha) — undan keyingi va hali tugamagan darslarga belgi qo'yilmaydi
//   links: { [ism]: leadId | 'new' } — noaniq juftliklarni rahbar qo'lda hal qiladi
//   decisions (rahbar qarorlari, hammasi ixtiyoriy — berilmasa sinxron avvalgidek ishlaydi):
//     importDay: '2026-12-03' — eski bir martalik import kuni (Toshkent vaqti bo'yicha yozilgan sana)
//     voidImportDuplicates: { month: '2026-11', names: [ism, ...] } — ro'yxatdagi o'quvchilarning shu oydagi IMPORT yozgan
//         «Yonda» to'lovi (qo'lda kiritilgan to'lov ham bo'lsa) mavjud storno (sg.voidEntryInTx) bilan bekor qilinadi
//     transfers: [{ name, from: 'A1', to: 'A5', date? }] — CRM'dagi «Boshqa guruhga o'tkazish» (sg.transferMemberInTx);
//         date berilmasa — jadvalda yangi guruhdagi birinchi ✓ sanasi
//     lessonDateOverrides: [{ group: 'A8', month: '2026-11', dates: ['2026-11-04', ...] }] — shu guruh/oyning aniq dars sanalari
//         (jadvaldagi belgilangan kunlar); sg.setLessonDateOverrides orqali shu tranzaksiyada, davomatdan OLDIN yoziladi
const { randomBytes, randomUUID, createHash } = require('crypto');
const { pool } = require('../db');
const db = require('../db');
const sg = require('./studyGroups');
const receiptSnapshot = require('./receiptSnapshot');
const { norm, lev, sameNameStrict: sameName, sameNameStrict: sameNameStrictFn, nameRelated, nameCovers, p9, groupNameFor } = require('./twoSixNames');

const PRICE = 660000;
const ACTOR = '2+6 jadvalidan sinxron';
// Shu aktorlar yozgan yozuvlar «jadvalga tegishli» — jadval bo'yicha yangilanishi mumkin; boshqalari CRM'niki.
const SHEET_ACTORS = /^2\+6 (import|jadvalidan)/;
const STATUS_MAP = {
    "Tasdiqlandi": 'qaror-jarayonida', "Ro'yxatdan o'tdi": 'malumot-berildi', "Ro'yxatdan o'tish kk": 'boglanishga-urinilmoqda',
    "Atkaz qildi": 'muvaffaqiyatsiz-sotuv', "Bekor qildi": 'muvaffaqiyatsiz-sotuv', "K-Kasblar": 'muvaffaqiyatsiz-sotuv', "To'lov qildi": 'qaror-jarayonida',
};
const SHEET_STAGE = { "Ro'yxatdan o'tish kk": 'kutilmoqda', "Ro'yxatdan o'tdi": 'otdi', 'Tasdiqlandi': 'tasdiqlandi', "To'lov qildi": 'tolov', 'Atkaz qildi': 'bekor', 'Bekor qildi': 'bekor', 'K-Kasblar': 'bekor' };
const PAYSTAGE = ['tolov-jarayonida', 'tolov-yopildi'];
const LOST = ['muvaffaqiyatsiz-sotuv', 'sifatsiz-lidlar'];
const SHEET_LOST = ['Atkaz qildi', 'Bekor qildi', 'K-Kasblar'];
// CRM'da yopilgan lid: «muvaffaqiyatsiz» holati jadvaldan kelmagan (twoSixStatus «Atkaz» emas) yoki 2+6 bosqichi qo'lda «bekor»
const isClosed = l => l.twoSixStage === 'bekor' || (LOST.includes(l.status) && !SHEET_LOST.includes(l.twoSixStatus));
const AMOUNT_MAX = sg.PAYMENT_MAX || 100000000;
// 2026-12-03 dagi bir martalik import (importTwoSix.run): aktor «2+6 import (…)», to'lov izohi «2+6 — noyabr to'lovi (Yonda orqali)»
const IMPORT_ACTORS = /^2\+6 import\b/;
const IMPORT_DAY = '2026-12-03';
const DUP_REASON = '2+6 import takrori';
const MONTH_LABEL = { '01': 'yanvar', '02': 'fevral', '03': 'mart', '04': 'aprel', '05': 'may', '06': 'iyun', '07': 'iyul', '08': 'avgust', '09': 'sentabr', '10': 'oktabr', '11': 'noyabr', '12': 'dekabr' };
const ATT_LABEL = { present: 'bor edi', absent: 'darsga kelmadi', excused: 'sababli kelmadi', late: 'darsga kechikdi' };
const isGroupName = v => typeof v === 'string' && /^A-?\d+$/.test(v);

const id = p => `${p}${randomBytes(10).toString('hex')}`;
const bad = msg => Object.assign(new Error(msg), { status: 400 });
// dd.mm.yyyy → yyyy-mm-dd; bo'sh → ''; noto'g'ri (31.02.2026, 2026/12/01) → null
function dmy(s) {
    const t = String(s ?? '').trim();
    if (!t) return '';
    const m = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(t);
    if (!m) return null;
    const d = new Date(Date.UTC(+m[3], +m[2] - 1, +m[1]));
    return d.getUTCFullYear() === +m[3] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[1] ? `${m[3]}-${m[2]}-${m[1]}` : null;
}
// Jadval qatorining barqaror kaliti (ism + telefon) — sinxron yaratgan lid keyingi ishga shu bilan topiladi
const sheetKey = r => createHash('sha256').update(`${norm(r.n).join(' ')}|${p9(r.p)}`).digest('hex').slice(0, 24);
// Lidning kalit yozilgan paytdagi ism + telefon izi: CRM'da keyin o'zgarmagan bo'lsa, kalit o'zi yetarli (links shart emas)
const leadPrint = l => createHash('sha256').update(`${norm(l.name).join(' ')}|${p9(l.phone)}`).digest('hex').slice(0, 24);
const isDay = s => { if (!/^\d{4}-\d{2}-\d{2}$/.test(String(s))) return false; const d = new Date(`${s}T00:00:00Z`); return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s; };
// Egizak qatorlar: telefon (oxirgi 9) bir xil yoki bittasida bo'sh + to'liq ism mos (Munira/Munisa, Olimjon/Dolimjon).
// Bunday qatorlar noaniq — links bilan har biri alohida lidga bog'lanmaguncha tegilmaydi.
function twinRows(rows) {
    const out = new Map();
    const add = (i, j) => { out.set(i, [...(out.get(i) || []), j]); out.set(j, [...(out.get(j) || []), i]); };
    for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) {
        const a = p9(rows[i].p), b = p9(rows[j].p);
        const phone = (a.length === 9 && a === b) || a.length < 9 || b.length < 9;
        if (phone && sameNameStrictFn(rows[i].n, rows[j].n)) add(i, j);
    }
    return out;
}
const ymd = v => (v instanceof Date ? `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}` : (v ? String(v).slice(0, 10) : ''));
const fromSheet = by => SHEET_ACTORS.test(String(by || ''));
const is26 = l => l.program === '2+6' || Boolean(l.twoSixStatus) || Boolean(l.twoSixCategory);
const leadJson = r => { const ex = r.extra_data && typeof r.extra_data === 'object' ? r.extra_data : {}; return { ...ex, id: r.id, name: r.name, phone: r.phone, phone2: r.phone2, status: r.status, updatedAt: r.updated_at, managerId: r.manager_id }; };
const nowHmTashkent = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());

function validate(input) {
    const { rows, attendance, asOf, links } = input || {};
    if (!Array.isArray(rows) || !rows.length || rows.length > 1000) throw bad("Qatorlar noto'g'ri");
    if (asOf != null && asOf !== '' && !isDay(asOf)) throw bad("asOf sanasi noto'g'ri (YYYY-MM-DD)");
    if (links) for (const [k, v] of Object.entries(links)) {
        if (typeof v !== 'string' || !v.trim()) throw bad(`links: «${k}» — qiymat noto'g'ri`);
        if (!rows.some(r => String(r?.n || '').trim() === k)) throw bad(`links: «${k}» jadval qatorlarida yo'q`);
    }
    if (links != null && (typeof links !== 'object' || Array.isArray(links))) throw bad("links noto'g'ri");
    const sl = input.studentLinks;
    if (sl != null && (typeof sl !== 'object' || Array.isArray(sl))) throw bad("studentLinks noto'g'ri");
    if (sl) for (const [k, v] of Object.entries(sl)) {
        if (typeof v !== 'string' || !v.trim()) throw bad(`studentLinks: «${k}» — qiymat noto'g'ri`);
        if (!rows.some(r => String(r?.n || '').trim() === k)) throw bad(`studentLinks: «${k}» jadval qatorlarida yo'q`);
    }
    if (attendance != null && (typeof attendance !== 'object' || Array.isArray(attendance))) throw bad("Davomat noto'g'ri");
    rows.forEach((r, i) => {
        const at = `${i + 1}-qator`;
        if (!r || typeof r.n !== 'string' || !r.n.trim()) throw bad(`${at}: ism yo'q`);
        for (const k of ['reg', 'conf', 'start']) if (dmy(r[k]) === null) throw bad(`${at} (${r.n}): «${k}» sanasi noto'g'ri — ${r[k]}`);
        if (r.pays != null && !Array.isArray(r.pays)) throw bad(`${at}: to'lovlar noto'g'ri`);
        for (const p of r.pays || []) {
            const a = Number(p?.amount);
            if (!Number.isFinite(a) || a < 0 || a > AMOUNT_MAX || Math.round(a) !== a) throw bad(`${at} (${r.n}): to'lov summasi noto'g'ri — ${p?.amount}`);
            if (dmy(p.date) === null) throw bad(`${at} (${r.n}): to'lov sanasi noto'g'ri — ${p.date}`);
            if (p.month != null && !/^\d{4}-\d{2}$/.test(String(p.month))) throw bad(`${at} (${r.n}): oy noto'g'ri — ${p.month}`);
        }
    });
    const seen = new Map();
    rows.forEach((r, i) => { const k = sheetKey(r); seen.set(k, [...(seen.get(k) || []), `${i + 1}-qator (${String(r.n).trim()})`]); });
    const dups = [...seen.values()].filter(v => v.length > 1);
    if (dups.length) throw bad(`Takrorlangan qatorlar (ism + telefon bir xil): ${dups.map(v => v.join(' = ')).join('; ')}`);
    validateDecisions(input.decisions, rows);
    for (const [n, months] of Object.entries(attendance || {})) for (const [m, blocks] of Object.entries(months || {})) {
        if (!/^\d{4}-\d{2}$/.test(m)) throw bad(`Davomat: ${n} — oy noto'g'ri (${m})`);
        for (const b of Array.isArray(blocks) ? blocks : [blocks])
            if (!b || !Array.isArray(b.d) || b.d.some(d => !Number.isInteger(d) || d < 1 || d > 31)) throw bad(`Davomat: ${n} ${m} — kunlar noto'g'ri`);
    }
}

function validateDecisions(dec, rows) {
    if (dec == null) return;
    if (typeof dec !== 'object' || Array.isArray(dec)) throw bad("decisions noto'g'ri");
    const extra = Object.keys(dec).filter(k => !['importDay', 'voidImportDuplicates', 'transfers', 'lessonDateOverrides', 'memberStarts', 'reattachPayments', 'voidArchivedCharges', 'historyMemberships'].includes(k));
    if (extra.length) throw bad(`decisions: noma'lum kalit — ${extra.join(', ')}`);
    const names = new Set(rows.map(r => String(r?.n || '').trim()));
    const isMonth = v => typeof v === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);
    if (dec.importDay != null && !isDay(dec.importDay)) throw bad("decisions.importDay sanasi noto'g'ri (YYYY-MM-DD)");
    const v = dec.voidImportDuplicates;
    if (v != null) {
        if (typeof v !== 'object' || Array.isArray(v) || !isMonth(v.month) || !Array.isArray(v.names) || !v.names.length || v.names.length > 1000)
            throw bad("decisions.voidImportDuplicates: { month: 'YYYY-MM', names: [...] } kerak");
        if (v.allowJournaledIds != null) {
            if (!Array.isArray(v.allowJournaledIds) || v.allowJournaledIds.length > 200) throw bad("decisions.voidImportDuplicates.allowJournaledIds noto'g'ri");
            const ids = new Set();
            for (const a of v.allowJournaledIds) {
                if (!a || !/^\d{1,19}$/.test(String(a.id)) || typeof a.name !== 'string' || !names.has(a.name.trim()) || !Number.isInteger(a.amount) || a.amount <= 0 || !isDay(a.date))
                    throw bad(`decisions.voidImportDuplicates.allowJournaledIds: { id, name, amount, date } kerak — ${JSON.stringify(a)}`);
                if (ids.has(String(a.id))) throw bad(`decisions.voidImportDuplicates.allowJournaledIds: #${a.id} takrorlangan`);
                ids.add(String(a.id));
            }
        }
        const seen = new Set();
        for (const n of v.names) {
            if (typeof n !== 'string' || !names.has(n.trim())) throw bad(`decisions.voidImportDuplicates: «${n}» jadval qatorlarida yo'q`);
            if (seen.has(n.trim())) throw bad(`decisions.voidImportDuplicates: «${n}» takrorlangan`);
            seen.add(n.trim());
        }
    }
    if (dec.transfers != null) {
        if (!Array.isArray(dec.transfers) || dec.transfers.length > 100) throw bad("decisions.transfers noto'g'ri");
        const seen = new Set();
        for (const t of dec.transfers) {
            if (!t || typeof t !== 'object' || typeof t.name !== 'string' || !names.has(t.name.trim())) throw bad(`decisions.transfers: «${t?.name}» jadval qatorlarida yo'q`);
            if (!isGroupName(t.from) || !isGroupName(t.to) || t.from === t.to) throw bad(`decisions.transfers: «${t.name}» — from/to guruh noto'g'ri`);
            if (t.date != null && !isDay(t.date)) throw bad(`decisions.transfers: «${t.name}» — sana noto'g'ri`);
            if (seen.has(t.name.trim())) throw bad(`decisions.transfers: «${t.name}» takrorlangan`);
            seen.add(t.name.trim());
        }
    }
    if (dec.reattachPayments != null) {
        const ra = dec.reattachPayments;
        if (typeof ra !== 'object' || Array.isArray(ra) || Object.keys(ra).some(k => k !== 'names')) throw bad("decisions.reattachPayments: {} yoki { names: [...] } kerak");
        if (ra.names != null && (!Array.isArray(ra.names) || !ra.names.length || ra.names.some(n => typeof n !== 'string' || !names.has(n.trim()))))
            throw bad("decisions.reattachPayments.names: jadval qatorlaridagi ismlar kerak");
    }
    for (const key of ['voidArchivedCharges', 'historyMemberships']) {
        const v2 = dec[key];
        if (v2 == null) continue;
        if (typeof v2 !== 'object' || Array.isArray(v2) || Object.keys(v2).some(k => k !== 'names')) throw bad(`decisions.${key}: {} yoki { names: [...] } kerak`);
        if ((key === 'historyMemberships' && !Array.isArray(v2.names)) || (v2.names != null && (!Array.isArray(v2.names) || !v2.names.length || v2.names.some(n => typeof n !== 'string' || !names.has(n.trim())))))
            throw bad(`decisions.${key}.names: jadval qatorlaridagi ismlar kerak`);
    }
    if (dec.memberStarts != null) {
        if (!Array.isArray(dec.memberStarts) || dec.memberStarts.length > 200) throw bad("decisions.memberStarts noto'g'ri");
        const seen = new Set();
        for (const m of dec.memberStarts) {
            if (!m || typeof m.name !== 'string' || !names.has(m.name.trim()) || !isGroupName(m.group) || !isDay(m.date))
                throw bad(`decisions.memberStarts: «${m?.name}» — ism (jadval qatori), guruh (A..) va sana (YYYY-MM-DD) kerak`);
            if (seen.has(m.name.trim())) throw bad(`decisions.memberStarts: «${m.name}» takrorlangan`);
            if (rows.filter(r => String(r?.n || '').trim() === m.name.trim()).length !== 1) throw bad(`decisions.memberStarts: «${m.name}» jadvalda bir nechta qatorda — noaniq`);
            seen.add(m.name.trim());
        }
    }
    if (dec.lessonDateOverrides != null) {
        if (!Array.isArray(dec.lessonDateOverrides) || dec.lessonDateOverrides.length > 50) throw bad("decisions.lessonDateOverrides noto'g'ri");
        const seen = new Set();
        for (const o of dec.lessonDateOverrides) {
            if (!o || !isGroupName(o.group) || !isMonth(o.month) || !Array.isArray(o.dates) || !o.dates.length || o.dates.length > 31
                || o.dates.some(d => !isDay(d) || d.slice(0, 7) !== o.month) || new Set(o.dates).size !== o.dates.length)
                throw bad(`decisions.lessonDateOverrides: ${o?.group} ${o?.month} — guruh/oy/sanalar noto'g'ri`);
            if (o.month >= sg.todayTashkent().slice(0, 7)) throw bad(`decisions.lessonDateOverrides: ${o.group} ${o.month} — faqat tugagan oylar uchun aniq sanalar qo'yiladi`);
            if (seen.has(`${o.group}|${o.month}`)) throw bad(`decisions.lessonDateOverrides: ${o.group} ${o.month} takrorlangan`);
            seen.add(`${o.group}|${o.month}`);
        }
    }
}

async function run(input, actorName = ACTOR, actorId = 'sync26') {
    validate(input);
    const { rows, attendance = {}, dryRun = true } = input;
    const links = input.links || {};
    const studentLinks = input.studentLinks || {};
    const twins = twinRows(rows);
    const T = sg.todayTashkent();
    // Standart: kechagacha. Bugun berilsa — faqat tugagan darslar (boshlanish + davomiylik ≤ hozir)
    const asOf = input.asOf && input.asOf <= T ? input.asOf : sg.shiftDate(T, -1);
    const nowHm = nowHmTashkent();
    const lessonOver = (g, d) => d < T || (d === T && (!g.timeStart || (sg.addMinutes(g.timeStart, Number(g.duration) || 90) || '99:99') <= nowHm));
    const R = { dryRun, committed: false, asOf, actor: actorName,
        changes: { leadsCreated: 0, leadsUpdated: 0, studentsCreated: 0, studentsLinked: 0, membersCreated: 0, charges: 0, payments: 0, paymentSum: 0,
            leadStage: 0, attendanceAdded: 0, attendanceUpdated: 0, paymentsVoided: 0, voidedSum: 0, transfers: 0, attendanceRemoved: 0, paymentsMoved: 0, paymentsAttributed: 0, lessonDateOverrides: 0, archivedClosed: 0, chargesVoided: 0, chargesVoidedSum: 0, historyMembers: 0, startAligned: 0 },
        conflicts: [], ambiguous: [], skipped: [], warnings: [], errors: [], students: [],
        // jadval ✓ guruhning hozirgi dars kuni bo'lmagan sanada (tarix): CRM davomat oynasi, maosh va 2+6 hisoblari faqat dars kunlarini ko'radi
        offDayMarks: [], studentIds: {} };
    // ---- Rahbar qarorlari
    const dec = input.decisions || {};
    const importDay = dec.importDay || IMPORT_DAY;
    const voidMonth = dec.voidImportDuplicates?.month || '';
    const voidNames = new Set((dec.voidImportDuplicates?.names || []).map(n => n.trim()));
    // Rahbar (A): kassa jurnalidagi aniq import yozuvlari — id + o'quvchi + summa + sana hammasi mos bo'lsagina
    const allowJournaled = new Map((dec.voidImportDuplicates?.allowJournaledIds || []).map(a => [String(a.id), a]));
    const transferRules = new Map((dec.transfers || []).map(t => [t.name.trim(), t]));
    const D = R.decisions = {
        importDay,
        voidImportDuplicates: { month: voidMonth, requested: voidNames.size, voided: [], alreadyVoided: [], sumDiffers: [], skipped: [], remainingOverpaid: [], notInList: [], cashJournal: [], allowJournaledUnused: [] },
        transfers: { done: [], already: [], skipped: [] },
        lessonDateOverrides: { applied: [], unchanged: [], skipped: [] },
        reattachPayments: { requested: Boolean(dec.reattachPayments), moved: [], attributed: [], alreadyAttributed: [], skipped: [], archivedLedger: [] },
        // umumiy qoida (qarorsiz ham): jadvalda tasdig'i yo'q 3-dekabr import belgilari
        unconfirmedImportMarks: { removed: [], removedSync: [], manualKept: [] },
        // umumiy qoida: a'zolik boshi = jadval «boshlanish» yoki — o'quvchi shu davrda boshqa guruhda ✓ olgan bo'lsa — shu guruhdagi birinchi ✓
        startAlign: { newMembers: [], aligned: [], already: [], skipped: [], decisions: (dec.memberStarts || []).length },
        voidArchivedCharges: { requested: Boolean(dec.voidArchivedCharges), done: [], already: [], skipped: [] },
        historyMemberships: { requested: (dec.historyMemberships?.names || []).length, created: [], extended: [], already: [], skipped: [] },
    };
    const msTouched = new Set();
    const memberStarts = new Map((dec.memberStarts || []).map(m => [m.name.trim(), m]));
    const histNames = new Set((dec.historyMemberships?.names || []).map(n => n.trim()));
    const vacNames = dec.voidArchivedCharges?.names ? new Set(dec.voidArchivedCharges.names.map(n => n.trim())) : null;
    const reattachNames = dec.reattachPayments?.names ? new Set(dec.reattachPayments.names.map(n => n.trim())) : null;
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
        const anyGroupName = new Map(gRows.map(r => [r.id, String(r.data?.name || '')]));
        for (const t of transferRules.values()) for (const gname of [t.from, t.to]) if (!groups.has(gname)) throw bad(`decisions.transfers: ${gname} guruhi CRM'da yo'q`);
        for (const o of dec.lessonDateOverrides || []) if (!groups.has(o.group)) throw bad(`decisions.lessonDateOverrides: ${o.group} guruhi CRM'da yo'q`);
        let settingsCache = null;
        const settings = async () => (settingsCache ||= await sg.getSettings(client));
        const { rows: leadRows } = await client.query("SELECT * FROM leads WHERE deleted_at IS NULL AND language = 'english'");
        const leads = leadRows.map(leadJson);
        // O'quvchi egaligi uchun BARCHA tillardagi lidlar (rus, PMT va h.k.)
        const { rows: allLeadRows } = await client.query("SELECT id, name, language, status, extra_data FROM leads WHERE deleted_at IS NULL");
        const allLeads = allLeadRows.map(r => ({ ...(r.extra_data || {}), id: r.id, name: r.name, language: r.language, status: r.status }));
        const allLeadById = new Map(allLeads.map(l => [l.id, l]));
        const { rows: students } = await client.query('SELECT id, name, phone, extra_data FROM students');
        const { rows: memRows } = await client.query(`SELECT m.*, s.name AS student_name, s.phone AS student_phone
            FROM study_group_members m JOIN students s ON s.id = m.student_id`);
        const members = memRows.map(m => ({ ...m, start_date: ymd(m.start_date), end_date: ymd(m.end_date) }));
        // UI'da o'chirilgan davomat belgilari (audit: status → '') — qayta qo'shilmaydi
        // Faqat ustoz/CRM foydalanuvchisi o'chirgan belgi to'siq; sinxron/import o'zi qoldirgan «o'chirildi» izi — to'siq emas
        // (jadval keyin ✓ ni tasdiqlasa qayta yoziladi)
        const { rows: tomb } = await client.query(`SELECT group_id, student_id, data->>'date' AS date FROM study_group_events
            WHERE kind = 'attendance' AND COALESCE(data->>'status', '') = '' AND COALESCE(data->>'source', '') <> 'sync26' AND actor !~ '^2\\+6 (import|jadvalidan)'`);
        const tombstones = new Set(tomb.map(t => `${t.group_id}|${t.student_id}|${t.date}`));
        const usedLead = new Set(), usedStudent = new Set();

        // Lid: telefon (oxirgi 9 raqam) + sameName majburiy; telefon mos, ism boshqa — noaniq (aka-uka/ota-ona telefoni)
        // Lid moslash qator tartibiga bog'liq emas: avval har qator mustaqil moslanadi, keyin bitta lidni bir nechta qator
        // da'vo qilsa — hammasi noaniq. Ustuvorlik: links → sheetKey (sinxron yaratgan) → telefon + to'liq ism → ism.
        const matchLead = r => {
            const name = String(r.n).trim();
            const key = sheetKey(r);
            const k = p9(r.p);
            const keyed = leads.filter(l => l.twoSixSheetKey === key);
            if (keyed.length === 1) {
                const l = keyed[0];
                const phoneOk = k.length === 9 ? [l.phone, l.phone2].some(x => p9(x) === k) : !p9(l.phone);
                // telefon/ism CRM'da o'zgargan — rahbar links bilan aynan shu lidni ko'rsatsa, tasdiq sifatida qabul qilinadi
                const unchanged = l.twoSixSheetKeyPrint && l.twoSixSheetKeyPrint === leadPrint(l);
                if ((!phoneOk || !sameName(l.name, name)) && !unchanged && links[name] !== l.id) return { ambiguous: [`${l.name} (jadval kaliti mos, lekin telefon/ism CRM'da o'zgargan — tasdiqlash uchun links: ${l.id})`] };
                if (links[name] && links[name] !== 'new' && links[name] !== l.id) return { ambiguous: [`links ${links[name]} ↔ jadval kaliti ${l.id} — to'qnashuv`] };
                const fs = foreignStudent(l, r);
                if (fs) return { ambiguous: [`${l.name} (lidga boshqa o'quvchi biriktirilgan: ${fs.name})`] };
                // links aynan shu lidni ko'rsatsa — qayta tasdiq (lid izi yangilanadi)
                return { lead: l, via: links[name] === l.id ? "qo'lda bog'lash" : 'jadval kaliti' };
            }
            if (keyed.length > 1) return { ambiguous: keyed.map(l => `${l.name} (bir xil jadval kaliti)`) };
            if (links[name] === 'new') return { create: true };
            if (links[name]) return { lead: leads.find(x => x.id === links[name]), via: "qo'lda bog'lash" };
            if (twins.has(rows.indexOf(r))) return { ambiguous: [`egizak qator: ${twins.get(rows.indexOf(r)).map(j => rows[j].n).join(', ')} bilan telefon/ism bir xil — har birini links bilan bog'lang`] };
            const byPhone = k.length === 9 ? leads.filter(l => [l.phone, l.phone2].some(x => p9(x) === k)) : [];
            if (byPhone.length) {
                const ok = byPhone.filter(l => sameName(l.name, name));
                const ok26 = ok.filter(is26);
                const pick = ok26.length === 1 ? ok26[0] : ok.length === 1 ? ok[0] : null;
                if (pick) { const fs = foreignStudent(pick, r); return fs ? { ambiguous: [`${pick.name} (lidga boshqa o'quvchi biriktirilgan: ${fs.name})`] } : { lead: pick, via: 'telefon+ism' }; }
                return { ambiguous: byPhone.map(l => `${l.name}${sameName(l.name, name) ? '' : ' (telefon mos, ism boshqa)'}`) };
            }
            const byName = leads.filter(l => is26(l) && sameName(l.name, name));
            if (byName.length === 1) {
                const other = p9(byName[0].phone);
                if (k.length === 9 && other.length === 9 && other !== k) return { ambiguous: [`${byName[0].name} (telefon boshqa: …${other.slice(-4)})`] };
                const fs = foreignStudent(byName[0], r);
                return fs ? { ambiguous: [`${byName[0].name} (lidga boshqa o'quvchi biriktirilgan: ${fs.name})`] } : { lead: byName[0], via: 'ism' };
            }
            if (byName.length > 1) return { ambiguous: byName.map(l => l.name) };
            return {};
        };
        // Lidga biriktirilgan o'quvchi jadval qatoridagi odammi (to'liq ism yoki telefon)
        // to'liq ism mos, yoki telefon mos + ism yaqin va qisqa ismning har so'zi mos (aka-uka bitta telefonda — mos emas)
        // Telefon orqali moslashda bitta so'zli ism faqat jadvaldagi ISM (familiyadan keyingi so'z) bo'lsa qabul qilinadi:
        // «Abubakir» ↔ «Dostonjonov Abubakir» — ha; «Karimov» ↔ «Karimov Jasur» (har qanday aka-uka) — yo'q.
        const singleOk = (st, r) => { const A = norm(st.name); if (A.length !== 1) return true; const R2 = norm(r.n).slice(1);
            return R2.some(y => y.startsWith(A[0]) || A[0].startsWith(y) || (A[0].length >= 3 && y.length >= 3 && lev(A[0], y) <= Math.max(1, Math.floor(Math.max(A[0].length, y.length) / 5)))); };
        const studentFits = (st, r) => sameName(st.name, r.n) || (p9(r.p).length === 9 && p9(st.phone) === p9(r.p) && nameRelated(st.name, r.n) && nameCovers(st.name, r.n) && singleOk(st, r));
        const inactive = st => ['left', 'archived', 'deleted'].includes(String(st.extra_data?.status || ''));
        const linkedStudentsOf = l => students.filter(x => x.id === l.activeStudentId || x.extra_data?.leadRef?.id === l.id || x.extra_data?.twoSixLeadRef?.id === l.id);
        // O'quvchining egasi bo'lgan lidlar (barcha tillar): activeStudentId, leadRef, twoSixLeadRef
        const ownersOf = st => {
            const ids = new Set(allLeads.filter(l => l.activeStudentId === st.id).map(l => l.id));
            for (const ref of [st.extra_data?.leadRef?.id, st.extra_data?.twoSixLeadRef?.id]) if (ref && allLeadById.has(ref)) ids.add(ref);
            return [...ids].map(i => allLeadById.get(i));
        };
        const ownerLabel = l => `lid #${l.id}, «${l.name}» (${l.language}${is26(l) ? ', 2+6' : ''})`;
        const foreignStudent = (l, r) => linkedStudentsOf(l).find(st => !studentFits(st, r));
        // links tekshiruvi (400): lid bor, ingliz/2+6, telefon yoki ism mos, biriktirilgan o'quvchisi shu odam, bitta lid — bitta qator
        const linkErrors = [];
        const linkUse = new Map();
        for (const [nm, v] of Object.entries(links)) {
            if (v === 'new') continue;
            const r = rows.find(x => String(x.n).trim() === nm);
            const l = leads.find(x => x.id === v);
            if (!l) { linkErrors.push(`«${nm}» → ${v}: lid topilmadi (yoki ingliz tili lidi emas)`); continue; }
            if (!is26(l)) linkErrors.push(`«${nm}» → ${l.name}: 2+6 lidi emas`);
            const k = p9(r.p);
            const confirmsKey = l.twoSixSheetKey && l.twoSixSheetKey === sheetKey(r);
            if (!confirmsKey && !((k.length === 9 && [l.phone, l.phone2].some(x => p9(x) === k)) || sameName(l.name, nm))) linkErrors.push(`«${nm}» → ${l.name}: telefon mos emas va ism to'liq mos emas`);
            const keyed = leads.find(x => x.twoSixSheetKey === sheetKey(r));
            if (keyed && keyed.id !== v) linkErrors.push(`«${nm}» → ${v}: bu qator jadval kaliti bilan boshqa lidga (${keyed.id}) bog'langan`);
            if (l.twoSixSheetKey && !confirmsKey) linkErrors.push(`«${nm}» → ${l.name}: bu lid jadvalning boshqa qatoriga (kalit bilan) tegishli`);
            const foreign = foreignStudent(l, r);
            if (foreign) linkErrors.push(`«${nm}» → ${l.name}: lid boshqa o'quvchiga (${foreign.name}) biriktirilgan`);
            linkUse.set(v, [...(linkUse.get(v) || []), nm]);
        }
        for (const [v, names] of linkUse) if (names.length > 1) linkErrors.push(`${v}: bitta lid bir nechta qatorga — ${names.join(', ')}`);
        if (linkErrors.length) throw bad(`links noto'g'ri: ${linkErrors.join('; ')}`);
        const matches = new Map(rows.map(r => [r, matchLead(r)]));
        const claims = new Map();
        for (const [r, m] of matches) if (m.lead) claims.set(m.lead.id, [...(claims.get(m.lead.id) || []), String(r.n).trim()]);
        for (const [r, m] of matches) if (m.lead && claims.get(m.lead.id).length > 1 && m.via !== 'jadval kaliti' && m.via !== "qo'lda bog'lash")
            matches.set(r, { ambiguous: [`${m.lead.name} (bir nechta qator da'vo qiladi: ${claims.get(m.lead.id).join(', ')})`] });
        const findLead = r => matches.get(r);
        const claimedLeadIds = new Set([...matches.values()].filter(m => m.lead).map(m => m.lead.id));
        // O'quvchi faqat moslangan lidning o'z bog'lanishi orqali (activeStudentId / leadRef) yoki rahbar tasdig'i
        // (studentLinks) bilan topiladi. Telefon/guruh bo'yicha avtomatik qidiruv yo'q: lid bog'lanmagan, lekin mos
        // o'quvchi bo'lsa — noaniq (rahbar studentLinks bilan tasdiqlaydi), aks holda yangi o'quvchi yaratiladi.
        const findStudent = (r, lead, group) => {
            const nm = String(r.n).trim();
            if (studentLinks[nm]) return students.find(x => x.id === studentLinks[nm]);
            const linked = linkedStudentsOf(lead);
            const alien = linked.find(st => !studentFits(st, r));
            if (alien) { R.ambiguous.push({ name: nm, kind: "o'quvchi", candidates: [`lidga biriktirilgan: ${alien.name}`] }); return { ambiguous: true }; }
            if (linked.length) {
                const s = linked.find(x => x.id === lead.activeStudentId) || linked[0];
                if (usedStudent.has(s.id)) { R.ambiguous.push({ name: nm, kind: "o'quvchi", candidates: [`${s.name} (boshqa qatorda ishlatilgan)`] }); return { ambiguous: true }; }
                return s;
            }
            // Lidda o'quvchi yo'q: qatorga mos (studentFits) va telefoni mos yoki shu guruhda bo'lgan har qanday o'quvchi — noaniq.
            // Istisno: shu sinxronda boshqa qatorga moslangan 2+6 lidning o'quvchisi (egizak) — u boshqa odam.
            const k = p9(r.p);
            const inGroup = new Set(group ? members.filter(m => m.group_id === group.id).map(m => m.student_id) : []);
            const claimedByOther = st => ownersOf(st).some(o => is26(o) && claimedLeadIds.has(o.id) && o.id !== lead.id);
            const cands = students.filter(st => studentFits(st, r) && ((k.length === 9 && p9(st.phone) === k) || inGroup.has(st.id)) && !claimedByOther(st));
            if (cands.length) {
                R.ambiguous.push({ name: nm, kind: "o'quvchi", candidates: cands.map(c => {
                    const own = ownersOf(c);
                    const note = inactive(c) ? "ketgan (status: " + c.extra_data.status + ")" : own.length ? `boshqa lidga bog'langan: ${own.map(ownerLabel).join('; ')}` : "lidga bog'lanmagan";
                    return `${c.name} (${c.id}) — ${note}; tasdiqlash: studentLinks`;
                }) });
                return { ambiguous: true };
            }
            return null;
        };
        // studentLinks tekshiruvi (400): o'quvchi bor, boshqa lidga bog'lanmagan, ism to'liq yoki telefon + yaqin ism mos, bitta o'quvchi — bitta qator
        const slErrors = [], slUse = new Map();
        for (const [nm, v] of Object.entries(studentLinks)) {
            const r = rows.find(x => String(x.n).trim() === nm);
            const st = students.find(x => x.id === v);
            if (!st) { slErrors.push(`«${nm}» → ${v}: o'quvchi topilmadi`); continue; }
            if (!studentFits(st, r)) slErrors.push(`«${nm}» → ${st.name}: ism to'liq mos emas (yoki telefon + ism yaqin emas)`);
            if (inactive(st)) slErrors.push(`«${nm}» → ${st.name}: o'quvchi faol emas (status: ${st.extra_data.status})`);
            const mine = matches.get(r)?.lead;
            // boshqa 2+6 lidga bog'langan — yo'q; boshqa tildagi/2+6 bo'lmagan lidga bog'langan — ruxsat (eski bog'lanish saqlanadi)
            const own26 = ownersOf(st).filter(o => is26(o) && (!mine || o.id !== mine.id));
            if (own26.length) slErrors.push(`«${nm}» → ${st.name}: o'quvchi boshqa 2+6 lidga bog'langan — ${own26.map(ownerLabel).join('; ')}`);
            // B1: moslangan lidda allaqachon boshqa o'quvchi bor
            if (mine) { const already = linkedStudentsOf(mine).filter(x => x.id !== v);
                if (already.length) slErrors.push(`«${nm}» → ${st.name}: lidga allaqachon boshqa o'quvchi bog'langan — ${already.map(x => `${x.name} (${x.id})`).join(', ')}`); }
            slUse.set(v, [...(slUse.get(v) || []), nm]);
        }
        for (const [v, names] of slUse) if (names.length > 1) slErrors.push(`${v}: bitta o'quvchi bir nechta qatorga — ${names.join(', ')}`);
        if (slErrors.length) throw bad(`studentLinks noto'g'ri: ${slErrors.join('; ')}`);
        // Lid o'zgarishi SAVEPOINT ichida: xato bo'lsa errors ga tushadi va oxirida BUTUN sinxron ROLLBACK qilinadi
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
        const fail = (name, what, e) => R.errors.push(`${name}: ${what} — ${e.message}`);
        const fmt = n => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');

        // ---- Qaror 2: 3-dekabr importi yozgan takror «Yonda» to'lovini bekor qilish (storno, o'chirilmaydi)
        // Import yozuvi faqat aniq belgilar bilan aniqlanadi: kind=payment, method=yonda, created_by «2+6 import (…)»,
        // yaratilgan kun (Toshkent) = importDay, izoh aynan «2+6 — <oy> to'lovi (Yonda orqali)». Biror belgi mos kelmasa — tegilmaydi.
        const voidTouched = new Set();
        const voidDuplicates = async (r, student, name) => {
            const listed = voidNames.has(name);
            if (listed) voidTouched.add(name);
            const { rows: pays } = await client.query(`SELECT id::text, group_id, member_id, amount::numeric AS amount, date::text AS date, method,
                    COALESCE(note, '') AS note, created_by, (created_at AT TIME ZONE 'Asia/Tashkent')::date::text AS created_day,
                    voided_at IS NOT NULL AS voided, COALESCE(void_reason, '') AS void_reason
                FROM study_ledger WHERE student_id = $1 AND kind = 'payment' AND to_char(date, 'YYYY-MM') = $2 ORDER BY date, id`, [student.id, voidMonth]);
            const importNote = `2+6 — ${MONTH_LABEL[voidMonth.slice(5)]} to'lovi (Yonda orqali)`;
            const liveP = pays.filter(x => !x.voided);
            const importLike = liveP.filter(x => x.method === 'yonda' && IMPORT_ACTORS.test(String(x.created_by || '')));
            const exact = importLike.filter(x => x.created_day === importDay && x.note === importNote);
            const unclear = importLike.filter(x => !exact.includes(x));
            // qo'lda to'lov — faqat shu o'quvchining A-guruh / 2+6 a'zoliklaridagi (boshqa kurs to'lovi takror hisoblanmaydi)
            const m26 = new Set(members.filter(x => x.student_id === student.id && (isGroupName(anyGroupName.get(x.group_id)) || x.data?.program === '2+6')).map(x => x.id));
            const manual = liveP.filter(x => !fromSheet(x.created_by) && (x.member_id ? m26.has(x.member_id) : isGroupName(anyGroupName.get(x.group_id))));
            const done = pays.filter(x => x.voided && x.void_reason.startsWith(DUP_REASON));
            const P = x => ({ id: x.id, amount: Number(x.amount), date: x.date, method: x.method, by: x.created_by });
            const V = D.voidImportDuplicates;
            // Import takrori bekor qilingandan keyin ham kassada qo'lda kiritilganlar jadvaldan ko'p — ziddiyat (har ishga tushirishda ko'rinadi)
            const overpaid = () => {
                const sheetSum = (r.pays || []).filter(x => (x.month || dmy(x.date) || '').slice(0, 7) === voidMonth).reduce((a, x) => a + (Number(x.amount) || 0), 0);
                const manualSum = manual.reduce((a, x) => a + Number(x.amount), 0);
                if (manualSum <= sheetSum) return;
                V.remainingOverpaid.push({ name, sheet: sheetSum, manual: manual.map(P), ortiqcha: manualSum - sheetSum });
                conflict(name, "to'lov ortiqcha (qo'lda)", { sheet: sheetSum, crm: manualSum, ortiqcha: manualSum - sheetSum,
                    note: `Import takrori bekor qilingan, lekin kassada qo'lda kiritilganlar jadvaldan ko'p: ${manual.map(x => `${fmt(x.amount)} ${x.method} ${x.date}`).join('; ')} — kassir tekshiradi, tegilmadi` });
            };
            if (!listed) {
                if (exact.length && manual.length) V.notInList.push({ name, import: exact.map(P), manual: manual.map(P), note: "ro'yxatda yo'q — tegilmadi" });
                return;
            }
            for (const x of unclear) V.skipped.push({ name, entry: P(x), reason: `import aktori, lekin belgilar mos emas (yaratilgan kun ${x.created_day}, izoh «${x.note}») — aniqlab bo'lmadi, tegilmadi` });
            if (!exact.length) {
                if (done.length) { V.alreadyVoided.push({ name, entries: done.map(P) }); overpaid(); }
                else if (!unclear.length) V.skipped.push({ name, reason: `${voidMonth} oyida import belgili «Yonda» to'lovi topilmadi` });
                return;
            }
            if (exact.length > 1) { V.skipped.push({ name, entries: exact.map(P), reason: 'bir nechta import yozuvi — qaysi biri takrorligi aniq emas, tegilmadi' }); return; }
            if (!manual.length) { V.skipped.push({ name, entry: P(exact[0]), reason: `${voidMonth} oyida qo'lda kiritilgan to'lov yo'q — takror emas, tegilmadi` }); return; }
            const e = exact[0];
            if (!e.group_id) { V.skipped.push({ name, entry: P(e), reason: "yozuvda guruh yo'q — storno mexanizmi (guruh kassasi) bilan bekor qilib bo'lmaydi" }); return; }
            const { rows: [rt] } = await client.query(`SELECT to_regclass('study_refund_requests') IS NOT NULL AS t`);
            if (rt.t) {
                const { rows: refs } = await client.query('SELECT state FROM study_refund_requests WHERE original_payment_id = $1', [e.id]);
                if (refs.length) { V.skipped.push({ name, entry: P(e), reason: `bu to'lov bo'yicha qaytarish so'rovi bor (${refs.map(x => x.state).join(', ')}) — storno mumkin emas, kassada ko'rib chiqiladi` }); return; }
            }
            // Rahbar: faqat kassa jurnalidan TASHQARI import yozuvi (kassa operatsiyasi, cheki, qaytarish so'rovi yo'q) bekor qilinadi
            const { rows: [cjt] } = await client.query(`SELECT to_regclass('study_cash_operations') IS NOT NULL AS ops, to_regclass('study_receipts') IS NOT NULL AS rec`);
            const { rows: [cj] } = await client.query(`SELECT
                ${cjt.ops ? `(SELECT string_agg(kind, ',') FROM study_cash_operations WHERE ledger_id = $1)` : 'NULL::text'} AS ops,
                ${cjt.rec ? `(SELECT string_agg(id::text, ',') FROM study_receipts WHERE payment_ledger_id = $1)` : 'NULL::text'} AS receipts, $1::bigint AS _id`, [e.id]);
            const allow = allowJournaled.get(String(e.id));
            const allowOk = allow && allow.name.trim() === name && Number(allow.amount) === Number(e.amount) && allow.date === e.date;
            if ((cj.ops || cj.receipts) && allow && !allowOk) {
                V.skipped.push({ name, entry: P(e), reason: `allowJournaledIds #${e.id} mos emas (qarorda: ${allow.name}, ${allow.amount}, ${allow.date}; CRM'da: ${name}, ${Number(e.amount)}, ${e.date}) — tegilmadi` });
                return;
            }
            if ((cj.ops || cj.receipts) && !allowOk) {
                const info = { name, entry: P(e), cashOperation: cj.ops || '', receipt: cj.receipts || '' };
                V.cashJournal.push(info);
                V.skipped.push({ ...info, reason: `kassa jurnalida (operatsiya: ${cj.ops || "yo'q"}, chek: ${cj.receipts || "yo'q"}) — rahbar qarori bo'yicha faqat kassa jurnalidan tashqari import yozuvi bekor qilinadi, tegilmadi` });
                return;
            }
            const journaled = Boolean(cj.ops || cj.receipts);
            const reason = `${DUP_REASON} (${journaled ? `kassa jurnalidagi yozuv — rahbar ruxsati #${e.id}` : 'kassa jurnalidan tashqari yozuv'}) — qo'lda kiritilgan: ${manual.map(x => `#${x.id} ${fmt(x.amount)} ${x.method} ${x.date}`).join('; ')}`.slice(0, 300);
            try {
                await safe(() => sg.voidEntryInTx(client, e.group_id, e.id, reason, actorName,
                    { source: 'sync26', decision: DUP_REASON, importDay, manualIds: manual.map(x => x.id), outsideCashJournal: !journaled, journaledAllowed: journaled ? { cashOperation: cj.ops || '', receipt: cj.receipts || '' } : undefined },
                    { syncImportOnly: true, allowJournaled: journaled && allowOk }));
            } catch (err) {
                if ((err.status && err.status < 500) || err.code === '23514') { V.skipped.push({ name, entry: P(e), reason: `storno rad etildi: ${err.message}` }); return; }
                fail(name, "import takrorini bekor qilish", err); return;
            }
            const sumMatch = manual.some(x => Number(x.amount) === Number(e.amount));
            const item = { name, studentId: student.id, entry: P(e), createdDay: e.created_day, note: e.note, manual: manual.map(P), sumMatch, reason,
                journaled: journaled ? { cashOperation: cj.ops || '', receipt: cj.receipts || '' } : null };
            V.voided.push(item);
            if (!sumMatch) V.sumDiffers.push({ name, import: Number(e.amount), manual: manual.map(x => Number(x.amount)) });
            R.changes.paymentsVoided++; R.changes.voidedSum += Number(e.amount);
            overpaid();
            rowOut(name).actions.push(`import takrori bekor qilindi: #${e.id} ${fmt(e.amount)} (${e.date})`);
        };
        const outByName = new Map();
        const rowOut = name => outByName.get(name) || { actions: [] };

        // ---- Qaror 4 (va 3): davomatdagi IMPORT belgisi — marked_by «2+6 import (…)» va belgilangan kun (Toshkent) = importDay
        const fromImport = x => IMPORT_ACTORS.test(String(x.marked_by || '')) && x.marked_day === importDay;
        const removeImportMark = async (g, student, name, ex, why, sink) => {
            const res = await client.query(`DELETE FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date = $3::date AND marked_by = $4`,
                [g.id, student.id, ex.date, ex.marked_by]);
            if (!res.rowCount) return;
            // audit: UI o'chirishi bilan bir xil shakl (status → '') — sinxron bu belgini keyin qayta qo'ymaydi
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'attendance',$3,$4::jsonb,$5)`,
                [g.id, student.id, `${name}: ${ex.date} — ${ATT_LABEL[ex.status] || ex.status} → belgilanmagan (${why})`,
                    JSON.stringify({ date: ex.date, previousStatus: ex.status, previousNote: '', status: '', note: '', bulk: false, source: 'sync26', decision: why, removedMarkedBy: ex.marked_by }),
                    actorName.slice(0, 120)]);
            R.changes.attendanceRemoved++;
            sink.push({ name, group: g.name, date: ex.date, status: ex.status, by: ex.marked_by });
        };
        const monthMarks = async (g, student, month) => (await client.query(`SELECT date::text AS date, status, marked_by,
                (marked_at AT TIME ZONE 'Asia/Tashkent')::date::text AS marked_day FROM study_attendance
            WHERE group_id = $1 AND student_id = $2 AND date BETWEEN $3::date AND ($3::date + interval '1 month' - interval '1 day')`, [g.id, student.id, `${month}-01`])).rows;
        // Qaror 3: jadvalda yangi guruhdagi birinchi ✓ sanasi
        const firstMarkIn = (name, r, gname) => {
            let best = '';
            for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {}))
                for (const b of Array.isArray(blocks) ? blocks : [blocks]) {
                    if (groupNameFor(b.group || r.g) !== gname) continue;
                    for (const d of b.d || []) { const x = `${month}-${String(d).padStart(2, '0')}`; if (!best || x < best) best = x; }
                }
            return best;
        };
        const sheetDates = (name, r, gname) => {
            const out = new Set();
            for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {}))
                for (const b of Array.isArray(blocks) ? blocks : [blocks])
                    if (groupNameFor(b.group || r.g) === gname) for (const d of b.d || []) out.add(`${month}-${String(d).padStart(2, '0')}`);
            return out;
        };
        const transferTouched = new Set();
        // ---- Qaror (01:30): to'lov o'quvchi bilan yuradi — 3-dekabr importi «jadval-boyicha-boshqa-guruh» sababi bilan arxivlagan a'zolikdagi
        // jonli to'lov o'quvchining hozirgi faol a'zoligiga ko'chiriladi (yozuv o'chirilmaydi: group_id/member_id), faqat jadval bo'yicha
        // o'quvchi o'sha oyda hozirgi guruhda o'qigan bo'lsa. Kassa jurnali (chek/operatsiya), qaytarish so'rovi, tasdiqlangan maosh — skip.
        const REATTACH_REASON = "2+6: to'lov o'quvchi bilan — import arxivi";
        const ATTR_REASON = "2+6: to'lov o'quvchi bilan — import arxivi (kassa yozuvi o'zgarmaydi, atribut)";
        const reg = async t => (await client.query('SELECT to_regclass($1) IS NOT NULL AS t', [t])).rows[0].t;
        const has = { ops: await reg('study_cash_operations'), refunds: await reg('study_refund_requests'), payrollMonths: await reg('study_payroll_months') };
        const reattach = async (r, student, name, member, group) => {
            const R2 = D.reattachPayments;
            const arch = members.filter(x => x.student_id === student.id && x.status === 'archived' && x.id !== member.id
                && (x.data?.removalReason === 'jadval-boyicha-boshqa-guruh') && isGroupName(anyGroupName.get(x.group_id)));
            if (!arch.length) return;
            const { rows: kinds } = await client.query(`SELECT member_id, kind, count(*)::int AS n, COALESCE(sum(amount), 0)::numeric AS s FROM study_ledger
                WHERE member_id = ANY($1) AND voided_at IS NULL GROUP BY member_id, kind`, [arch.map(x => x.id)]);
            for (const a of arch) R2.archivedLedger.push({ name, group: anyGroupName.get(a.group_id), memberId: a.id, start: a.start_date, end: a.end_date,
                ledger: Object.fromEntries(kinds.filter(k => k.member_id === a.id).map(k => [k.kind, { n: k.n, sum: Number(k.s) }])) });
            const { rows: pays } = await client.query(`SELECT l.id::text, l.group_id, l.member_id, l.amount::numeric AS amount, l.date::text AS date, l.method, l.created_by
                    ${has.ops ? ', EXISTS(SELECT 1 FROM study_cash_operations o WHERE o.ledger_id = l.id) AS managed' : ', false AS managed'}
                    ${has.refunds ? ', EXISTS(SELECT 1 FROM study_refund_requests q WHERE q.original_payment_id = l.id) AS refund' : ', false AS refund'}
                    , pa.group_id AS attributed_to
                FROM study_ledger l LEFT JOIN study_payment_attribution pa ON pa.ledger_id = l.id
                WHERE l.member_id = ANY($1) AND l.kind = 'payment' AND l.voided_at IS NULL ORDER BY l.date, l.id`, [arch.map(x => x.id)]);
            for (const p of pays) {
                const from = anyGroupName.get(p.group_id) || p.group_id, month = p.date.slice(0, 7);
                const base = { name, id: p.id, amount: Number(p.amount), date: p.date, method: p.method, by: p.created_by, from, to: group.name };
                const skip = reason => R2.skipped.push({ ...base, reason });
                if (!reattachNames || reattachNames.has(name)) {
                    const here = [...sheetDates(name, r, group.name)].filter(d => d.startsWith(month));
                    if (!here.length) {
                        const elsewhere = Object.entries(attendance[name] || attendance[r.n] || {}).filter(([m]) => m === month).flatMap(([, bs]) => (Array.isArray(bs) ? bs : [bs]))
                            .filter(b => (b.d || []).length).map(b => `${groupNameFor(b.group)} (${b.d.length} ✓)`);
                        skip(`jadval bo'yicha ${month} da ${group.name} da ✓ yo'q${elsewhere.length ? ` — o'sha oy davomati: ${elsewhere.join(', ')}` : ''} — tegilmadi`); continue;
                    }
                    if (p.attributed_to) { R2.alreadyAttributed.push({ ...base, to: anyGroupName.get(p.attributed_to) || p.attributed_to }); continue; }
                    if (p.refund) { skip("qaytarish so'rovi bor — tegilmadi"); continue; }
                    if (has.payrollMonths) {
                        const { rows: lock } = await client.query(`SELECT group_id FROM study_payroll_months WHERE month = $1 AND group_id = ANY($2)`, [month, [p.group_id, group.id]]);
                        if (lock.length) { skip(`${month} maoshi tasdiqlangan (${lock.map(x => anyGroupName.get(x.group_id)).join(', ')}) — tegilmadi`); continue; }
                    }
                    try { await require('./salaryPaymentVoidGuard').assertCashVoidAllowed(client, p.id); }
                    catch (e) { if (e.status) { skip(`maosh qulfi: ${e.message}`); continue; } throw e; }
                    // Kassa jurnali himoyalagan to'lov (operatsiya/chek) — yozuvga tegilmaydi: hisobot/maosh uchun atribut (study_payment_attribution)
                    if (p.managed) {
                        try {
                            await safe(async () => {
                                const data = { source: 'sync26', decision: 'reattachPayments', reason: ATTR_REASON, ledgerId: p.id, amount: Number(p.amount), date: p.date,
                                    fromGroupId: p.group_id, fromGroup: from, fromMemberId: p.member_id, toGroupId: group.id, toGroup: group.name, toMemberId: member.id };
                                await client.query(`INSERT INTO study_payment_attribution (ledger_id, student_id, from_group_id, from_member_id, group_id, member_id, reason, created_by, data)
                                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb)`, [p.id, student.id, p.group_id, p.member_id, group.id, member.id, ATTR_REASON, actorName.slice(0, 120), JSON.stringify(data)]);
                                for (const gId of [p.group_id, group.id])
                                    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'payment-attributed',$3,$4::jsonb,$5)`,
                                        [gId, student.id, `${student.name}: ${fmt(p.amount)} so'm (${p.date}) to'lovi hisobot va maoshda «${group.name}» ga hisoblanadi (kassa yozuvi «${from}» da qoladi) — ${ATTR_REASON}`,
                                            JSON.stringify(data), actorName.slice(0, 120)]);
                            });
                        } catch (e) {
                            if ((e.status && e.status < 500) || e.code === '23514' || e.code === '23505') { skip(`atribut rad etildi: ${e.message}`); continue; }
                            throw e;
                        }
                        R.changes.paymentsAttributed++;
                        R2.attributed.push(base);
                        continue;
                    }
                    try {
                        await safe(async () => {
                            const res = await client.query(`UPDATE study_ledger SET group_id = $2, member_id = $3 WHERE id = $1 AND member_id = $4 AND voided_at IS NULL`, [p.id, group.id, member.id, p.member_id]);
                            if (res.rowCount !== 1) throw Object.assign(new Error("to'lov o'zgargan"), { status: 409 });
                            const data = { source: 'sync26', decision: 'reattachPayments', reason: REATTACH_REASON, ledgerId: p.id, amount: Number(p.amount), date: p.date,
                                fromGroupId: p.group_id, fromGroup: from, fromMemberId: p.member_id, toGroupId: group.id, toGroup: group.name, toMemberId: member.id };
                            for (const gId of [p.group_id, group.id])
                                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'payment-moved',$3,$4::jsonb,$5)`,
                                    [gId, student.id, `${student.name}: ${fmt(p.amount)} so'm (${p.date}) to'lovi «${from}» dan «${group.name}» ga ko'chirildi — ${REATTACH_REASON}`, JSON.stringify(data), actorName.slice(0, 120)]);
                        });
                    } catch (e) {
                        if ((e.status && e.status < 500) || e.code === '23514') { skip(`rad etildi: ${e.message}`); continue; }
                        throw e;
                    }
                    R.changes.paymentsMoved++;
                    R2.moved.push(base);
                }
            }
        };
        // ---- Qaror (01:45-1): import arxivlagan a'zolikdagi takror hisob (charge) — jadval bo'yicha hozirgi guruhda o'qigan davr.
        // CRM mantiqi: arxiv a'zolik «o'tkazish» kabi yopiladi (end_date = W, transferTo) — keyingi hisob yig'ish (accrueCharges) shu
        // davrni qayta yozmaydi; W dan boshlangan hisoblar bekor (storno, sabab bilan), qisman davr — transferCredit (ishlatilmagan kunlar krediti).
        // W = jadvalda hozirgi guruhdagi birinchi ✓ (arxiv a'zolik boshlanishidan oldin bo'lsa — boshlanish). Eski guruhda W dan keyin
        // davomat belgisi bo'lsa (tarix) yoki maosh tasdiqlangan bo'lsa — skip.
        const VAC_REASON = "2+6: import arxividagi takror hisob";
        const voidArchivedCharges = async (r, student, name, member, group) => {
            const VA = D.voidArchivedCharges;
            if (vacNames && !vacNames.has(name)) return;
            const arch = members.filter(x => x.student_id === student.id && x.status === 'archived' && x.id !== member.id
                && x.data?.removalReason === 'jadval-boyicha-boshqa-guruh' && isGroupName(anyGroupName.get(x.group_id)));
            for (const a of arch) {
                const from = anyGroupName.get(a.group_id), prevEnd = a.end_date || '';
                if (a.data?.retroTransfer) { VA.already.push({ name, from, to: group.name, date: a.end_date }); continue; }
                const skip = reason => VA.skipped.push({ name, memberId: a.id, from, to: group.name, reason });
                const cur = [...sheetDates(name, r, group.name)].sort(), oldT = [...sheetDates(name, r, from)].sort();
                if (!cur.length) { skip(`jadvalda ${group.name} da ✓ yo'q — o'quvchi shu davrda boshqa guruhda o'qigan bo'lishi mumkin, tegilmadi`); continue; }
                // W — eski a'zolik tugashi (hisob shu kundan yangi a'zolikda). Jadval eng to'g'ri:
                //  • jadvalda eski guruhda ✓ yo'q: jadval davri (SHEET_FROM) ichida boshlangan arxiv a'zolik butunlay takror → W = uning boshlanishi;
                //    undan oldin boshlangan bo'lsa (masalan oktabrdan) → W = min(yangi a'zolik boshlanishi, yangi guruhdagi birinchi ✓);
                //  • eski guruhda ✓ bor: W = eski guruhdagi oxirgi ✓ dan keyingi yangi guruhdagi birinchi ✓; yangi guruhda oxirgi eski ✓ dan oldin ham ✓ bo'lsa — aralash, tegilmaydi.
                let W, mode;
                if (!oldT.length) {
                    if (a.start_date && a.start_date >= SHEET_FROM) { W = a.start_date; mode = "jadvalda eski guruhda ✓ yo'q — arxiv a'zolik butunlay takror"; }
                    else { W = [member.start_date || cur[0], cur[0]].sort()[0]; mode = `jadvalda eski guruhda ✓ yo'q; arxiv a'zolik jadval davridan (${SHEET_FROM}) oldin boshlangan — ${W} gacha saqlanadi`; }
                } else {
                    const lastOld = oldT.at(-1);
                    const mixed = cur.filter(d => d < lastOld);
                    if (mixed.length) { skip(`jadvalda ${from} da oxirgi ✓ ${lastOld}, lekin ${group.name} da undan oldin ham ✓ bor (${mixed.join(', ')}) — davr aralash, tegilmadi`); continue; }
                    W = cur.find(d => d > lastOld);
                    mode = `jadvalda ${from} da ✓ ${oldT[0]}…${lastOld}, ${group.name} da birinchi ✓ ${W}`;
                }
                if (a.start_date && W < a.start_date) W = a.start_date;
                if (W > asOf) { skip(`o'tish sanasi ${W} asOf (${asOf}) dan keyin — tegilmadi`); continue; }
                // eski guruhda W dan keyingi belgi: jadval tasdiqlagan yoki qo'lda — tarix, tegilmaydi; tasdiqsiz import/sinxron belgisi shu ishning o'zida tozalanadi
                const { rows: later0 } = await client.query(`SELECT date::text AS date, status, marked_by, (marked_at AT TIME ZONE 'Asia/Tashkent')::date::text AS marked_day
                    FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date >= $3::date ORDER BY date`, [a.group_id, student.id, W]);
                const willClean = x => (fromImport(x) || /^2\+6 jadvalidan/.test(String(x.marked_by || ''))) && x.date <= asOf && hasMonthBlock(name, r, x.date.slice(0, 7)) && !oldT.includes(x.date);
                const later = later0.filter(x => !willClean(x));
                if (later.length) { skip(`${from} da ${W} dan keyin davomat belgilari bor (${later.map(x => `${x.date} ${x.status} ${x.marked_by}`).join('; ')}) — tarix, tegilmadi (rahbarga savol)`); continue; }
                // yangi (joriy) a'zolik W dan oldin boshlangan bo'lsa — o'sha davr eski a'zolikda hisoblanadi: joriy a'zolik boshi W ga
                const shiftCur = Boolean(oldT.length && member.start_date && member.start_date < W && W > (a.start_date || ''));
                if (shiftCur) {
                    const { rows: curMarks } = await client.query(`SELECT date::text AS date, status, marked_by, (marked_at AT TIME ZONE 'Asia/Tashkent')::date::text AS marked_day
                        FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date < $3::date ORDER BY date`, [group.id, student.id, W]);
                    const keep = curMarks.filter(x => !(fromImport(x) || /^2\+6 jadvalidan/.test(String(x.marked_by || ''))) || cur.includes(x.date));
                    if (keep.length) { skip(`${group.name} a'zoligi ${member.start_date} dan, W = ${W}; lekin ${group.name} da W dan oldin tasdiqli belgilar bor (${keep.map(x => `${x.date} ${x.status}`).join('; ')}) — tegilmadi`); continue; }
                    const sd = shiftDiscounts(member.data, member.start_date, W);
                    if (sd.problem.length) { skip(`${group.name} chegirmasini ${W} ga ko'chirib bo'lmaydi: ${sd.problem.join('; ')} — tegilmadi`);
                        conflict(name, "a'zolik boshlanishi", { group: group.name, crm: member.start_date, sheet: W, note: `chegirma ko'chmaydi: ${sd.problem.join('; ')}` }); continue; }
                }
                if (has.payrollMonths) {
                    const lockFrom = [W, shiftCur ? member.start_date : W].sort()[0].slice(0, 7);
                    const { rows: lock } = await client.query(`SELECT group_id, month FROM study_payroll_months WHERE group_id = ANY($1) AND month >= $2`, [[a.group_id, ...(shiftCur ? [group.id] : [])], lockFrom]);
                    if (lock.length) { skip(`maosh tasdiqlangan (${lock.map(x => `${anyGroupName.get(x.group_id)} ${x.month}`).join(', ')}) — tegilmadi`); continue; }
                }
                const { rows: charges } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date, period_index FROM study_ledger
                    WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL ORDER BY period_index`, [a.id]);
                const toVoid = charges.filter(c => c.date >= W);
                let credit = null;
                try {
                    credit = await safe(async () => {
                        for (const c of toVoid) await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1 AND voided_at IS NULL`,
                            [c.id, actorName.slice(0, 120), `${VAC_REASON} (${from} → ${group.name}, ${W} dan)`]);
                        const audit = { by: actorName, at: new Date().toISOString(), reason: VAC_REASON, previousEnd: a.end_date || '', newEnd: W, toGroupId: group.id, voidedChargeIds: toVoid.map(c => c.id) };
                        await client.query(`UPDATE study_group_members SET end_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1`,
                            [a.id, W, JSON.stringify({ transferTo: group.id, retroTransfer: audit })]);
                        const memberObj = { id: a.id, groupId: a.group_id, studentId: student.id, status: 'archived', startDate: a.start_date, endDate: W, data: { ...(a.data || {}), transferTo: group.id } };
                        const cr = await sg.transferCredit(client, memberObj, groupById.get(a.group_id) || { id: a.group_id, name: from }, await settings(), W, group.name, actorName.slice(0, 120));
                        await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'charges-voided',$3,$4::jsonb,$5)`,
                            [a.group_id, student.id, `${student.name}: «${from}» a'zoligi ${W} dan yopildi (jadval bo'yicha ${group.name} da) — ${toVoid.length} ta hisob bekor${cr ? `, ${fmt(cr.amount)} so'm kredit` : ''} — ${VAC_REASON}`,
                                JSON.stringify({ source: 'sync26', decision: 'voidArchivedCharges', ...audit, creditId: cr?.id || null, creditAmount: cr?.amount || 0 }), actorName.slice(0, 120)]);
                        const { rows: keptRows } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date FROM study_ledger WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL ORDER BY date`, [a.id]);
                        let shift = null;
                        if (shiftCur) {
                            const { rows: cc } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date, period_index FROM study_ledger
                                WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL AND date < $2::date ORDER BY date`, [member.id, W]);
                            for (const c of cc) await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1 AND voided_at IS NULL`,
                                [c.id, actorName.slice(0, 120), `${VAC_REASON} (${group.name} a'zoligi ${W} dan — undan oldingi davr ${from} da hisoblanadi)`]);
                            const sa = { by: actorName, at: new Date().toISOString(), reason: VAC_REASON, previousStart: member.start_date, newStart: W, fromGroup: from, voidedChargeIds: cc.map(c => c.id) };
                            const sd2 = shiftDiscounts(member.data, member.start_date, W);
                            sa.discountsMoved = sd2.moved;
                            await client.query(`UPDATE study_group_members SET start_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1`, [member.id, W, JSON.stringify({ retroStart: sa, discounts: sd2.discounts })]);
                            member.data = { ...(member.data || {}), discounts: sd2.discounts, retroStart: sa };
                            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'charges-voided',$3,$4::jsonb,$5)`,
                                [group.id, student.id, `${student.name}: «${group.name}» a'zoligi boshi ${member.start_date} → ${W} (jadval bo'yicha undan oldin ${from} da) — ${cc.length} ta hisob bekor — ${VAC_REASON}`,
                                    JSON.stringify({ source: 'sync26', decision: 'voidArchivedCharges', ...sa }), actorName.slice(0, 120)]);
                            shift = { from: member.start_date, to: W, voided: cc.map(c => ({ id: c.id, date: c.date, amount: Number(c.amount) })), discountsMoved: sd2.moved };
                        }
                        return { cr, keptRows, shift };
                    });
                } catch (e) {
                    if ((e.status && e.status < 500) || e.code === '23514') { skip(`rad etildi: ${e.message}`); continue; }
                    throw e;
                }
                Object.assign(a, { end_date: W, data: { ...(a.data || {}), transferTo: group.id, retroTransfer: true } });
                if (credit.shift) { member.start_date = W; R.changes.chargesVoided += credit.shift.voided.length; R.changes.chargesVoidedSum += credit.shift.voided.reduce((s2, c) => s2 + c.amount, 0); }
                R.changes.archivedClosed++;
                R.changes.chargesVoided += toVoid.length; R.changes.chargesVoidedSum += toVoid.reduce((s2, c) => s2 + Number(c.amount), 0);
                VA.done.push({ name, memberId: a.id, from, to: group.name, start: a.start_date, oldEnd: prevEnd, newEnd: W, why: mode, currentStartShift: credit.shift,
                    voided: toVoid.map(c => ({ id: c.id, period: c.period_index + 1, date: c.date, amount: Number(c.amount) })),
                    kept: credit.keptRows.map(c => ({ id: c.id, date: c.date, amount: Number(c.amount) })),
                    credit: credit.cr ? Number(credit.cr.amount) : 0, creditId: credit.cr?.id || null });
            }
        };
        // ---- Qaror (01:45-2): tarix a'zoligi — jadvalda ✓ bor, lekin CRM'da shu guruhda a'zolik yo'q (ro'yxatdagi ismlar).
        // Davri: shu guruh/oydagi birinchi–oxirgi ✓; arxivlangan, billFrom = tugashdan keyingi kun — hisob (charge) hech qachon yozilmaydi.
        const historyMembers = async (r, student, name) => {
            if (!histNames.has(name)) return;
            const H = D.historyMemberships;
            for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {}))
                for (const b of Array.isArray(blocks) ? blocks : [blocks]) {
                    const g = groups.get(groupNameFor(b.group || r.g));
                    const ticks = (b.d || []).map(d => `${month}-${String(d).padStart(2, '0')}`).filter(d => d <= asOf).sort();
                    if (!g || !ticks.length) continue;
                    const mem = members.filter(x => x.student_id === student.id && x.group_id === g.id);
                    // tarix a'zoligi bor, lekin jadvalga shu guruh/oyda yangi ✓ qo'shilgan — davri kengaytiriladi
                    const hist = mem.find(x => x.data?.historyOnly && (x.start_date || '').slice(0, 7) <= month && (x.end_date || '').slice(0, 7) >= month);
                    if (hist && !ticks.every(d => hist.start_date <= d && hist.end_date >= d)) {
                        const ns = [hist.start_date, ticks[0]].sort()[0], ne = [hist.end_date, ticks.at(-1)].sort().at(-1);
                        const others = mem.filter(x => x.id !== hist.id && x.start_date <= ne && (!x.end_date || x.end_date >= ns));
                        if (others.length) { H.skipped.push({ name, group: g.name, month, reason: `tarix a'zoligini ${ns}…${ne} gacha kengaytirib bo'lmaydi — boshqa a'zolik bilan ustma-ust` }); continue; }
                        await client.query(`UPDATE study_group_members SET start_date = $2::date, end_date = $3::date, data = data || $4::jsonb, updated_at = now() WHERE id = $1`,
                            [hist.id, ns, ne, JSON.stringify({ billFrom: sg.shiftDate(ne, 1) })]);
                        await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-history-extended',$3,$4::jsonb,$5)`,
                            [g.id, student.id, `${student.name}: tarix a'zoligi ${hist.start_date}…${hist.end_date} → ${ns}…${ne} (2+6 jadvali, hisobsiz)`,
                                JSON.stringify({ source: 'sync26', decision: 'historyMemberships', previous: [hist.start_date, hist.end_date], next: [ns, ne] }), actorName.slice(0, 120)]);
                        H.extended.push({ name, group: g.name, month, from: `${hist.start_date}…${hist.end_date}`, to: `${ns}…${ne}` });
                        Object.assign(hist, { start_date: ns, end_date: ne, data: { ...hist.data, billFrom: sg.shiftDate(ne, 1) } });
                        R.changes.historyMembers++;
                        continue;
                    }
                    const cover = mem.find(x => ticks.every(d => (!x.start_date || x.start_date <= d) && (!x.end_date || x.end_date >= d)));
                    if (cover) {
                        if (cover.status === 'archived') H.already.push({ name, group: g.name, month, member: `${cover.status} ${cover.start_date}…${cover.end_date || ''}`, note: cover.data?.historyOnly ? "tarix a'zoligi" : "mavjud a'zolik qamraydi — ochilmadi" });
                        continue;
                    }
                    if (mem.length) { H.skipped.push({ name, group: g.name, month, reason: `${g.name} da boshqa davrli a'zolik bor (${mem.map(x => `${x.status} ${x.start_date}…${x.end_date || ''}`).join('; ')}) — ustma-ust a'zolik ochilmadi` }); continue; }
                    const start = ticks[0], end = ticks.at(-1), mid = id('m_');
                    const data = { historyOnly: true, program: '2+6', addedBy: actorName, billFrom: sg.shiftDate(end, 1), fromLeadId: null,
                        removal: { reason: "Tarix (2+6 jadvali)", note: `jadvalda ${g.name} ${month}: ${ticks.length} ta ✓ — faqat davomat tarixi, hisob yozilmaydi`, by: actorName, at: new Date().toISOString() },
                        removalReason: 'tarix-2+6-jadval', removedBy: actorName };
                    await client.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, end_date, data) VALUES ($1,$2,$3,'archived',$4::date,$5::date,$6::jsonb)`,
                        [mid, g.id, student.id, start, end, JSON.stringify(data)]);
                    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-added',$3,$4::jsonb,$5)`,
                        [g.id, student.id, `${student.name}: tarix a'zoligi ${start}…${end} (2+6 jadvali bo'yicha, hisobsiz)`, JSON.stringify({ source: 'sync26', decision: 'historyMemberships' }), actorName.slice(0, 120)]);
                    members.push({ id: mid, group_id: g.id, student_id: student.id, status: 'archived', start_date: start, end_date: end, data, student_name: student.name });
                    R.changes.historyMembers++;
                    H.created.push({ name, group: g.name, month, start, end, ticks: ticks.length });
                }
        };
        // Boshlanish W ga surilganda chegirmalar: birinchi davr (chala oy) chegirmasi (from = until = eski boshlanish) W ga ko'chiriladi —
        // summa saqlanadi; ochiq (until bo'sh) yoki W ni qamraydigan chegirma o'z holicha qoladi; eski boshlanish va W orasida tugaydigan
        // boshqa chegirmani mantiqan ko'chirib bo'lmaydi → problem (skip + ziddiyat).
        const shiftDiscounts = (memberData, oldStart, W) => {
            const list = Array.isArray(memberData?.discounts) ? memberData.discounts : [];
            const now = new Date().toISOString();
            const moved = [], problem = [];
            const next = list.map(d => {
                if (!d || d.removedAt) return d;
                if (d.from === oldStart && d.until === oldStart) {
                    moved.push({ price: d.price, from: W, until: W, reason: d.reason || '' });
                    return { ...d, removedAt: now, removedBy: actorName, removedReason: `boshlanish ${oldStart} → ${W}` };
                }
                if (d.until && d.until < W && d.until >= oldStart) problem.push(`${d.price} (${d.from}…${d.until}${d.reason ? ` ${d.reason}` : ''})`);
                return d;
            });
            for (const m of moved) next.push({ id: id('d_'), price: m.price, from: W, until: W, reason: m.reason, by: actorName, at: now, movedFrom: oldStart });
            return { discounts: next, moved, problem };
        };
        // A'zolik boshlanishi (jadval bo'yicha): «boshlanish» ustuni; agar o'quvchi undan keyin, shu guruhdagi birinchi ✓ dan oldin boshqa
        // guruhda ✓ olgan bo'lsa (o'sha davrda u yerda o'qigan) — shu guruhdagi birinchi ✓ (ustma-ust a'zolik va ikki hisob bo'lmasin).
        const startFromSheet = (name, r, gname) => {
            const sheetStart = dmy(r.start) || '';
            const own = [...sheetDates(name, r, gname)].sort();
            const other = [];
            for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {}))
                for (const b of Array.isArray(blocks) ? blocks : [blocks]) if (groupNameFor(b.group || r.g) !== gname)
                    for (const d of b.d || []) other.push({ date: `${month}-${String(d).padStart(2, '0')}`, group: groupNameFor(b.group || r.g) });
            const elsewhere = other.filter(x => (!sheetStart || x.date >= sheetStart) && (!own[0] || x.date < own[0])).sort((a, b) => a.date.localeCompare(b.date));
            if (!elsewhere.length || !own[0]) return { start: sheetStart, sheetStart, firstOwn: own[0] || '', evidence: [] };
            return { start: own[0] > sheetStart ? own[0] : sheetStart, sheetStart, firstOwn: own[0], evidence: elsewhere.map(x => `${x.group} ${x.date}`) };
        };
        const alignStart = async (r, student, name, member, group) => {
            const A = D.startAlign;
            const ms = memberStarts.get(name);
            const trd = transferRules.get(name);
            // rahbar bergan o'tkazish sanasi — avtomatik qoida o'zgartirmaydi
            if (!(ms && ms.group === group.name) && trd?.date && trd.to === group.name) return;
            const cs = ms && ms.group === group.name ? { start: ms.date, sheetStart: dmy(r.start) || '', evidence: [`rahbar qarori (memberStarts): ${ms.date}`] } : startFromSheet(name, r, group.name);
            if (ms && ms.group === group.name) msTouched.add(name);
            if (ms && ms.group === group.name && member.start_date === ms.date) { A.already.push({ name, group: group.name, date: ms.date }); return; }
            if (ms && ms.group === group.name && member.start_date && member.start_date > ms.date) {
                A.skipped.push({ name, group: group.name, memberId: member.id, from: member.start_date, to: ms.date, reason: "qarordagi sana CRM'dagi boshlanishdan oldin — a'zolik orqaga cho'zilmaydi" }); return;
            }
            if (member.data?.startAligned && member.start_date === cs.start) { if (!ms) A.already.push({ name, group: group.name, date: member.start_date, auto: true }); return; }
            if (!cs.evidence.length || !member.start_date || member.start_date >= cs.start) return;
            const W = cs.start;
            const base = { name, group: group.name, memberId: member.id, from: member.start_date, to: W, sheetStart: cs.sheetStart, evidence: cs.evidence };
            if (W > asOf) { A.skipped.push({ ...base, reason: `yangi boshlanish ${W} asOf dan keyin` }); return; }
            const ticksBefore = [...sheetDates(name, r, group.name)].filter(d => d < W).sort();
            if (ticksBefore.length) {
                A.skipped.push({ ...base, reason: `jadvalda ${group.name} da ${W} dan oldin ✓ bor (${ticksBefore.join(', ')}) — boshlanish surilmadi (✓ a'zoliksiz qolardi)` });
                conflict(name, "a'zolik boshlanishi", { group: group.name, crm: member.start_date, sheet: W, note: `jadvalda ${W} dan oldin ✓: ${ticksBefore.join(', ')} — tegilmadi` });
                return;
            }
            const sdChk = shiftDiscounts(member.data, member.start_date, W);
            if (sdChk.problem.length) {
                A.skipped.push({ ...base, reason: `chegirmani ${W} ga ko'chirib bo'lmaydi: ${sdChk.problem.join('; ')}` });
                conflict(name, "a'zolik boshlanishi", { group: group.name, crm: member.start_date, sheet: W, note: `chegirma ko'chmaydi: ${sdChk.problem.join('; ')}` });
                return;
            }
            const { rows: before } = await client.query(`SELECT date::text AS date, status, marked_by, (marked_at AT TIME ZONE 'Asia/Tashkent')::date::text AS marked_day
                FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date < $3::date ORDER BY date`, [group.id, student.id, W]);
            const keep = before.filter(x => !(fromImport(x) || /^2\+6 jadvalidan/.test(String(x.marked_by || ''))));
            if (keep.length) {
                A.skipped.push({ ...base, reason: `${group.name} da ${W} dan oldin qo'lda belgilar bor (${keep.map(x => `${x.date} ${x.status} ${x.marked_by}`).join('; ')}) — tegilmadi` });
                conflict(name, "a'zolik boshlanishi", { group: group.name, crm: member.start_date, sheet: W, note: "jadval bo'yicha kechroq, lekin CRM'da qo'lda belgilar bor — tegilmadi" });
                return;
            }
            if (has.payrollMonths) {
                const { rows: lock } = await client.query(`SELECT month FROM study_payroll_months WHERE group_id = $1 AND month >= $2 AND month <= $3`, [group.id, member.start_date.slice(0, 7), W.slice(0, 7)]);
                if (lock.length) { A.skipped.push({ ...base, reason: `${group.name} maoshi tasdiqlangan (${lock.map(x => x.month).join(', ')}) — tegilmadi` }); return; }
            }
            const done = await safe(async () => {
                const { rows: cc } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date FROM study_ledger
                    WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NULL AND date < $2::date ORDER BY date`, [member.id, W]);
                for (const c of cc) await client.query(`UPDATE study_ledger SET voided_at = now(), voided_by = $2, void_reason = $3 WHERE id = $1 AND voided_at IS NULL`,
                    [c.id, actorName.slice(0, 120), `2+6: a'zolik boshi jadval bo'yicha ${W} (undan oldin boshqa guruhda o'qigan)`]);
                const audit = { by: actorName, at: new Date().toISOString(), reason: "2+6: a'zolik boshi jadval bo'yicha", previousStart: member.start_date, newStart: W, evidence: cs.evidence, voidedChargeIds: cc.map(c => c.id) };
                const sd = shiftDiscounts(member.data, member.start_date, W);
                audit.discountsMoved = sd.moved;
                await client.query(`UPDATE study_group_members SET start_date = $2::date, data = data || $3::jsonb, updated_at = now() WHERE id = $1`, [member.id, W, JSON.stringify({ startAligned: audit, discounts: sd.discounts })]);
                member.data = { ...(member.data || {}), discounts: sd.discounts, startAligned: audit };
                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-start-aligned',$3,$4::jsonb,$5)`,
                    [group.id, student.id, `${student.name}: «${group.name}» a'zoligi boshi ${member.start_date} → ${W} (jadval: shu davrda ${cs.evidence.join(', ')})${cc.length ? ` — ${cc.length} ta hisob bekor` : ''}`,
                        JSON.stringify({ source: 'sync26', ...audit }), actorName.slice(0, 120)]);
                return cc;
            });
            A.aligned.push({ ...base, voided: done.map(c => ({ id: c.id, date: c.date, amount: Number(c.amount) })), discountsMoved: member.data.startAligned.discountsMoved });
            R.changes.startAligned++; R.changes.chargesVoided += done.length; R.changes.chargesVoidedSum += done.reduce((a, c) => a + Number(c.amount), 0);
            member.start_date = W;
        };
        const hasMonthBlock = (name, r, month) => { const bs = (attendance[name] || attendance[r.n] || {})[month]; return Boolean(bs && (Array.isArray(bs) ? bs.length : true)); };
        const sheetMonths = new Set(Object.values(attendance || {}).flatMap(m => Object.keys(m || {})));
        const SHEET_FROM = sheetMonths.size ? `${[...sheetMonths].sort()[0]}-01` : '0000-00-00';

        // ---- 4-qaror: aniq dars sanalari (group-days `setLessonDateOverrides`) — davomat yozish/tozalashdan OLDIN, shu tranzaksiyada.
        // Rad etilsa (409 — tasdiqlangan maosh davri, 400) — faqat shu qism skip, qolgan sinxron davom etadi.
        for (const o of dec.lessonDateOverrides || []) {
            const g = groups.get(o.group);
            try {
                const res = await safe(() => sg.setLessonDateOverrides(g.id, o.month, o.dates, actorName.slice(0, 120), { client }));
                const dates = res.dates || [...o.dates].sort();
                g.lessonDateOverrides = { ...(g.lessonDateOverrides && typeof g.lessonDateOverrides === 'object' ? g.lessonDateOverrides : {}), [o.month]: dates };
                const item = { group: o.group, month: o.month, dates, previous: res.previous || [], crmWeekdays: g.weekdays || [] };
                if (res.changed) { D.lessonDateOverrides.applied.push(item); R.changes.lessonDateOverrides++; } else D.lessonDateOverrides.unchanged.push(item);
            } catch (e) {
                if (e.status && e.status < 500) { D.lessonDateOverrides.skipped.push({ group: o.group, month: o.month, reason: e.message, code: e.code || '' });
                    conflict(o.group, 'dars sanalari', { month: o.month, note: `aniq dars sanalari yozilmadi: ${e.message}` }); }
                else fail(o.group, 'dars sanalari', e);
            }
        }

        for (const r of rows) {
            const name = String(r.n).trim();
            const out = { name, actions: [] };
            outByName.set(name, out);
            R.students.push(out);
            const want = groupNameFor(r.g);
            // ---- Lid
            const m = findLead(r);
            if (m.ambiguous) { R.ambiguous.push({ name, kind: 'lid', candidates: m.ambiguous }); out.actions.push('noaniq — tegilmadi'); continue; }
            let lead = m.lead || null;
            if (m.create) out.actions.push("links: yangi lid (telefon boshqa lidda ham bor)");
            const conf = dmy(r.conf) || null;
            if (!lead) {
                const lid = `l${Date.now()}${randomBytes(3).toString('hex')}`;
                const k = p9(r.p);
                try {
                    const saved = await safe(() => db.upsertLeadWithClient(client, { id: lid, name, phone: k.length === 9 ? `+998${k}` : '', phone2: '', email: '',
                        managerId: managerId(r.mg), source: r.src || '2+6', date: dmy(r.reg) || T, status: STATUS_MAP[r.st] || 'qaror-jarayonida',
                        leadType: '', comments: [], attachments: [], program: '2+6', twoSixStatus: r.st || '', twoSixConfirmedAt: conf, twoSixSheetKey: sheetKey(r), twoSixSheetKeyPrint: leadPrint({ name, phone: k.length === 9 ? `+998${k}` : '' }) },
                    'english', { actor: { name: actorName }, canonicalPromotion: true, sheetKeyWriter: true }));
                    lead = { id: saved.id, name, phone: k ? `+998${k}` : '', program: '2+6', twoSixStatus: r.st, twoSixSheetKey: sheetKey(r), status: STATUS_MAP[r.st] || 'qaror-jarayonida' };
                } catch (e) { fail(name, 'lid yaratish', e); continue; }
                leads.push(lead);
                R.changes.leadsCreated++; out.actions.push('lid yaratildi');
            } else if (isClosed(lead)) {
                if (!SHEET_LOST.includes(r.st)) conflict(name, 'lid yopilgan', { sheet: r.st, crm: lead.twoSixStage === 'bekor' ? "2+6 bosqichi «bekor»" : lead.status, note: "CRM'da yopilgan — lid yangilanmadi" });
            } else {
                const patch = {};
                if ((lead.twoSixStatus || '') !== (r.st || '')) patch.twoSixStatus = r.st || '';
                if (conf && !lead.twoSixConfirmedAt) patch.twoSixConfirmedAt = conf;
                if (lead.program !== '2+6' && !lead.twoSixCategory) patch.program = '2+6';
                const sheetStage = SHEET_STAGE[r.st];
                if (lead.twoSixStage && sheetStage && lead.twoSixStage !== sheetStage)
                    conflict(name, 'bosqich', { sheet: r.st, crm: lead.twoSixStage, note: "CRM'da qo'lda qo'yilgan bosqich saqlandi" });
                if (Object.keys(patch).length) {
                    try { await updateLead(lead, patch); R.changes.leadsUpdated++; out.actions.push(`lid: ${Object.keys(patch).join(', ')}`); }
                    catch (e) { fail(name, 'lid', e); }
                }
            }
            usedLead.add(lead.id);
            // links bilan tasdiqlangan mavjud lidga jadval kaliti (keyingi sinxronlarda links kerak bo'lmaydi)
            if (m.via === "qo'lda bog'lash" && !isClosed(lead) && (!lead.twoSixSheetKey || lead.twoSixSheetKeyPrint !== leadPrint(lead))) {
                try { await updateLead(lead, { twoSixSheetKey: sheetKey(r), twoSixSheetKeyPrint: leadPrint(lead) }, { sheetKeyWriter: true }); R.changes.leadsUpdated++; out.actions.push('lid: jadval kaliti (links)'); }
                catch (e) { fail(name, 'lid kaliti', e); }
            }
            if (!want) {
                // Jadvalda guruh ustuni bo'sh, lekin «Darslar» varag'ida ✓ bor — a'zoliksiz yozib bo'lmaydi; jim tashlanmaydi
                for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {}))
                    for (const b of Array.isArray(blocks) ? blocks : [blocks]) if ((b.d || []).length)
                        R.skipped.push({ name, month, reason: `davomat: jadvalda guruh ko'rsatilmagan (holat «${r.st}»), lekin ${b.group} davomatida ${b.d.length} ta ✓ — a'zolik yo'q, yozilmadi (rahbarga savol)`,
                            dates: b.d.map(d => `${month}-${String(d).padStart(2, '0')}`) });
                const live = lead.activeStudentId && members.some(x => x.student_id === lead.activeStudentId && x.status !== 'archived');
                if (live) conflict(name, 'guruh', { sheet: '(guruhsiz)', crm: "CRM'da guruhda", note: 'tegilmadi' });
                continue;
            }
            if (['Atkaz qildi', 'Bekor qildi', 'K-Kasblar', "Ro'yxatdan o'tish kk"].includes(r.st))
                conflict(name, 'holat/guruh', { sheet: `${r.st}, ${want}`, crm: '', note: 'jadvalda holat va guruh bir-biriga zid' });
            const group = groups.get(want);
            if (!group) { R.skipped.push({ name, reason: `${want} guruhi CRM'da yo'q` }); continue; }

            // ---- O'quvchi
            let student = findStudent(r, lead, group);
            if (student?.ambiguous) { out.actions.push("o'quvchi noaniq — tegilmadi"); continue; }
            const linkedStudent = student && members.some(x => x.student_id === student.id && x.group_id === group.id);
            // Qo'lda «muvaffaqiyatsiz»ga o'tkazilgan lid qayta ochilmaydi (o'quvchi/a'zolik/to'lov yaratilmaydi)
            if (isClosed(lead) && !linkedStudent) {
                conflict(name, 'lid yopilgan', { sheet: `${r.st}, ${want}`, crm: lead.twoSixStage === 'bekor' ? "2+6 bosqichi «bekor»" : lead.status, note: "CRM'da yopilgan — o'quvchi/a'zolik yaratilmadi" });
                continue;
            }
            let ms0 = memberStarts.get(name);
            if (ms0 && ms0.group === group.name && !members.some(x => x.student_id === student?.id && x.group_id === group.id && x.status !== 'archived') && ms0.date > asOf) {
                D.startAlign.skipped.push({ name, group: group.name, to: ms0.date, reason: `qarordagi sana ${ms0.date} asOf (${asOf}) dan keyin — yangi a'zolik jadval bo'yicha` });
                msTouched.add(name); ms0 = null;
            }
            const cs0 = ms0 && ms0.group === group.name ? { start: ms0.date, sheetStart: dmy(r.start) || '', evidence: [`rahbar qarori (memberStarts): ${ms0.date}`] } : startFromSheet(name, r, group.name);
            const start = cs0.start || group.startDate || T;
            // ---- A'zolik: o'quvchi × guruh bo'yicha HAR QANDAY (arxiv ham) a'zolik bo'lsa — yangisi yaratilmaydi
            const mine = student ? members.filter(x => x.student_id === student.id) : [];
            let member = mine.find(x => x.group_id === group.id && x.status !== 'archived') || null;
            if (!member && mine.some(x => x.group_id === group.id && !x.data?.historyOnly)) {
                const a = mine.filter(x => x.group_id === group.id && !x.data?.historyOnly).map(x => `${x.start_date}…${x.end_date || ''} ${x.data?.removalReason || x.data?.removal?.reason || ''}`.trim());
                conflict(name, "a'zolik arxivda", { sheet: want, crm: a.join('; '), note: "CRM'da guruhdan chiqarilgan — qayta qo'shilmadi" });
                continue;
            }
            const isA = x => /^A-?\d+$/.test(groupById.get(x.group_id)?.name || '');
            if (!member && !mine.some(x => x.status !== 'archived' && isA(x))) {
                // Faol a'zolik yo'q, lekin boshqa A-guruhda qo'lda arxivlangan a'zolik bor — o'quvchi markazdan chiqarilgan bo'lishi mumkin
                const manualArch = mine.filter(x => x.status === 'archived' && !x.data?.historyOnly && /^A-?\d+$/.test(groupById.get(x.group_id)?.name || '')
                    && !fromSheet(x.data?.removedBy || x.data?.removal?.by || ''));
                if (manualArch.length) {
                    conflict(name, "a'zolik arxivda", { sheet: want, crm: manualArch.map(x => `${groupById.get(x.group_id)?.name} ${x.start_date}…${x.end_date || ''} ${x.data?.removalReason || x.data?.removal?.reason || ''}`.trim()).join('; '),
                        note: "boshqa guruhdan qo'lda chiqarilgan — yangi a'zolik yaratilmadi" });
                    continue;
                }
            }
            const tr = transferRules.get(name);
            if (tr) transferTouched.add(name);
            let transferCheck = null;
            if (member && tr) {
                const prev = mine.find(x => x.status === 'archived' && x.data?.transferTo === group.id && groupById.get(x.group_id)?.name === tr.from);
                if (want === tr.to && prev) {
                    D.transfers.already.push({ name, from: tr.from, to: tr.to, date: member.start_date, keptOldMarks: [] });
                    // qayta ishga ham eski guruhdagi a'zoliksiz belgilar ziddiyati ko'rinsin
                    transferCheck = { oldGroupId: prev.group_id, from: tr.from, date: prev.end_date || member.start_date, newSheet: sheetDates(name, r, want), item: D.transfers.already.at(-1) };
                }
                else {
                    const live = mine.filter(x => x.status !== 'archived' && x.group_id !== group.id && isGroupName(anyGroupName.get(x.group_id))).map(x => anyGroupName.get(x.group_id));
                    const why = want !== tr.to ? `jadvalda ${want}, qarorda ${tr.to}` : `${tr.to} guruhida allaqachon faol (o'tkazish izi yo'q)${live.length ? `, ${live.join(', ')} da ham faol` : ''} — tegilmadi`;
                    D.transfers.skipped.push({ name, from: tr.from, to: tr.to, reason: why });
                    conflict(name, 'guruh', { sheet: want, crm: [anyGroupName.get(member.group_id), ...live].join(', '), note: `rahbar qarori (o'tkazish) bajarilmadi: ${why}` });
                }
            }
            if (!member) {
                const otherLive = mine.filter(x => x.group_id !== group.id && x.status !== 'archived' && /^A-?\d+$/.test(groupById.get(x.group_id)?.name || ''));
                // ---- Qaror 3: rahbar tasdiqlagan guruh o'tkazish — CRM'dagi «Boshqa guruhga o'tkazish» (transferMemberInTx)
                if (otherLive.length && tr) {
                    const old = otherLive.length === 1 ? otherLive[0] : null;
                    const date = tr.date || firstMarkIn(name, r, want);
                    const why = !old ? `bir nechta faol A-guruh a'zoligi: ${otherLive.map(x => groupById.get(x.group_id)?.name).join(', ')}`
                        : groupById.get(old.group_id)?.name !== tr.from ? `CRM'da ${groupById.get(old.group_id)?.name}, qarorda ${tr.from}`
                        : want !== tr.to ? `jadvalda ${want}, qarorda ${tr.to}`
                        : !date ? `o'tkazish sanasi aniqlanmadi: jadvalda ${want} guruhida ✓ yo'q (CRM'dagi ${tr.from} a'zoligi ${old.start_date} dan) — rahbar sanani aytsin (decisions.transfers[].date)`
                        : date > T ? `o'tkazish sanasi kelajakda (${date})`
                        : old.start_date && date < old.start_date ? `o'tkazish sanasi (${date}) ${tr.from} a'zoligi boshlanishidan (${old.start_date}) oldin`
                        : '';
                    if (why) {
                        D.transfers.skipped.push({ name, from: tr.from, to: tr.to, reason: why });
                        conflict(name, 'guruh', { sheet: want, crm: otherLive.map(x => groupById.get(x.group_id)?.name).join(', '), note: `rahbar qarori bajarilmadi: ${why}` });
                        continue;
                    }
                    let moved;
                    try {
                        moved = await safe(async () => {
                            const res = await sg.transferMemberInTx(client, await settings(), old.group_id, old.id, { toGroupId: group.id, date, force: false }, actorName);
                            // 2+6 tarifi (chegirma) yangi a'zolikka ko'chiriladi — aks holda yangi guruh kurs narxida hisoblaydi
                            const carry = (Array.isArray(old.data?.discounts) ? old.data.discounts : []).filter(d => d && !d.removedAt && (!d.until || d.until >= date))
                                .map(d => ({ ...d, id: id('d_'), from: d.from > date ? d.from : date, by: actorName, at: new Date().toISOString(), carriedFrom: old.id }));
                            // 2+6 dasturi har doim yangi a'zolikda (chegirma bo'lmasa ham)
                            await client.query(`UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1`,
                                [res.member.id, JSON.stringify({ program: '2+6', fromLeadId: lead.id, ...(carry.length ? { discounts: carry } : {}) })]);
                            if (carry.length) {
                                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'discount',$3,$4::jsonb,$5)`,
                                    [group.id, student.id, `${student.name}: chegirmali narx ${carry.map(d => `${fmt(d.price)} so'm (${d.from} dan${d.until ? ` ${d.until} gacha` : ''}) — ${d.reason || ''}`).join('; ')} — o'tkazishda ${tr.from} dan ko'chirildi`,
                                        JSON.stringify({ source: 'sync26', decision: 'transfer', fromMemberId: old.id }), actorName.slice(0, 120)]);
                            }
                            const { rows: [cr] } = await client.query(`SELECT COALESCE(sum(amount), 0)::numeric AS s FROM study_ledger WHERE member_id = $1 AND kind = 'credit' AND voided_at IS NULL AND date = $2::date`, [old.id, date]);
                            const { rows: [vc] } = await client.query(`SELECT count(*)::int AS n FROM study_ledger WHERE member_id = $1 AND kind = 'charge' AND voided_at IS NOT NULL AND voided_by = 'Tizim' AND voided_at >= now()`, [old.id]);
                            return { res, carry, credit: Number(cr.s), voidedCharges: vc.n };
                        });
                    } catch (e) {
                        if (e.status && e.status < 500) {
                            D.transfers.skipped.push({ name, from: tr.from, to: tr.to, date, reason: `o'tkazish rad etildi: ${e.message}` });
                            conflict(name, 'guruh', { sheet: want, crm: tr.from, note: `rahbar qarori bajarilmadi: ${e.message}` });
                        } else fail(name, "guruh o'tkazish", e);
                        continue;
                    }
                    Object.assign(old, { status: 'archived', end_date: date, data: { ...(old.data || {}), transferTo: group.id } });
                    member = { id: moved.res.member.id, group_id: group.id, student_id: student.id, status: 'active', start_date: date, end_date: '',
                        data: { transferFrom: old.group_id, addedBy: actorName, discounts: moved.carry, program: '2+6' }, student_name: student.name };
                    members.push(member);
                    // eski guruhda o'tkazish kunidan keyingi IMPORT belgilari (o'quvchi u yerda bo'lmagan) — audit bilan olib tashlanadi
                    const oldG = groupById.get(old.group_id);
                    const removedOld = [];
                    const { rows: oldMarks } = await client.query(`SELECT date::text AS date, status, marked_by, (marked_at AT TIME ZONE 'Asia/Tashkent')::date::text AS marked_day
                        FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date >= $3::date ORDER BY date`, [old.group_id, student.id, date]);
                    // Faqat jadval INKOR qilgan import belgisi olinadi: jadvalda shu kuni eski guruhda ✓ yo'q va yangi guruhda ✓ bor.
                    // Qolgani (tarix) saqlanadi; o'tkazish sanasidan keyin bo'lgani uchun a'zoliksiz qoladi — ziddiyat + xavfsiz sana taklifi.
                    const oldSheet = sheetDates(name, r, tr.from), newSheet = sheetDates(name, r, want);
                    for (const ex of oldMarks) {
                        const denied = !oldSheet.has(ex.date) && newSheet.has(ex.date);
                        if (denied && fromImport(ex)) await removeImportMark(oldG, student, name, ex, `rahbar qarori: ${tr.from} → ${tr.to} o'tkazish (${date}); jadvalda shu kuni ${want} da ✓`, removedOld);
                    }
                    // qolgan eski guruh belgilari (a'zoliksiz) — davomat va «jadvalda tasdiqsiz» tozalashdan keyin tekshiriladi
                    transferCheck = { oldGroupId: old.group_id, from: tr.from, date, newSheet };
                    R.changes.transfers++;
                    D.transfers.done.push({ name, studentId: student.id, from: tr.from, to: tr.to, date, dateSource: tr.date ? 'qarorda berilgan' : `jadval: ${tr.to} dagi birinchi ✓`,
                        oldMemberId: old.id, oldStart: old.start_date, newMemberId: member.id, credit: moved.credit, voidedCharges: moved.voidedCharges,
                        discounts: moved.carry.map(d => ({ price: d.price, from: d.from, until: d.until || '', reason: d.reason || '' })), removedOldMarks: removedOld, keptOldMarks: [] });
                    transferCheck.item = D.transfers.done.at(-1);
                    out.actions.push(`${tr.from} → ${tr.to} o'tkazildi (${date})`);
                }
                if (tr && !otherLive.length) D.transfers.skipped.push({ name, from: tr.from, to: tr.to, reason: `${tr.from} da faol a'zolik yo'q — o'tkazilmadi (sinxron odatdagidek ishlaydi)` });
                if (!member && otherLive.length) {
                    // Guruh o'tkazish sinxronda qilinmaydi: UI o'tkazishi (transferMemberInTx) eski davr qoldig'ini qaytaradi,
                    // lekin 2+6 chegirmasini yangi a'zolikka ko'chirmaydi — rahbar qaroridan keyin UI orqali qilinadi.
                    conflict(name, 'guruh', { sheet: want, crm: otherLive.map(x => `${groupById.get(x.group_id)?.name} (${fromSheet(x.data?.addedBy) ? 'import' : "qo'lda"})`).join(', '),
                        note: "boshqa guruhda faol — o'tkazilmadi; kerak bo'lsa CRM'da «Boshqa guruhga o'tkazish» bilan" });
                    continue;
                }
            }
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
            R.studentIds[name] = student.id;
            if (member) {
                if (r.start && member.start_date !== dmy(r.start) && member.start_date !== cs0.start && !member.data?.startAligned && !member.data?.retroStart
                    && !(member.data?.transferFrom && transferRules.get(name)?.date === member.start_date))
                    R.warnings.push(`${name}: boshlanish sanasi jadvalda ${dmy(r.start)}, CRM'da ${member.start_date} — tegilmadi`);
            } else {
                if (ms0 && ms0.group === group.name) msTouched.add(name);
                if (cs0.evidence.length) D.startAlign.newMembers.push({ name, group: group.name, sheetStart: cs0.sheetStart, start: cs0.start, evidence: cs0.evidence });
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
                await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-added',$3,$4::jsonb,$5)`,
                    [group.id, student.id, `${name} 2+6 jadvalidan qo'shildi (${start})`, JSON.stringify({ source: 'sync26' }), actorName.slice(0, 120)]);
                R.changes.membersCreated++; out.actions.push(`${group.name} guruhiga qo'shildi`);
                const memberObj = { id: mid, studentId: student.id, groupId: group.id, status: 'active', startDate: start, data: { discounts } };
                for (const period of sg.chargeSchedule(memberObj, start, T)) {
                    const res = await client.query(`INSERT INTO study_ledger (student_id, group_id, member_id, kind, amount, period_index, date, note, created_by)
                        VALUES ($1,$2,$3,'charge',$4,$5,$6::date,$7,'Tizim') ON CONFLICT DO NOTHING`,
                    [student.id, group.id, mid, (sg.effectivePrice(memberObj, period.date) ?? PRICE), period.periodIndex, period.date, `${group.name} — ${period.periodIndex + 1}-davr (2+6)`]);
                    R.changes.charges += res.rowCount;
                }
            }

            // ---- studentLinks: barcha tekshiruv va ziddiyatlardan keyin, haqiqatan qo'llanadigan qatorda o'quvchi lidga bog'lanadi
            if (studentLinks[name] && !linkedStudentsOf(lead).some(x => x.id === student.id)) {
                const ref = student.extra_data?.leadRef?.id;
                // leadRef bo'sh yoki shu lidniki bo'lsa — leadRef; boshqa (2+6 bo'lmagan) lidga bog'langan bo'lsa — eski bog'lanish saqlanib, twoSixLeadRef
                const field = !ref || ref === lead.id || !allLeadById.has(ref) ? 'leadRef' : 'twoSixLeadRef';
                const val = { id: lead.id, lang: 'english' };
                await client.query(`UPDATE students SET extra_data = extra_data || $2::jsonb WHERE id = $1`, [student.id, JSON.stringify({ [field]: val, program: '2+6' })]);
                student.extra_data = { ...(student.extra_data || {}), [field]: val };
                await client.query(`INSERT INTO lead_audit (lead_id, action, actor_id, actor_name, snapshot) VALUES ($1,'update',$2,$3,$4)`,
                    [lead.id, String(actorId), actorName, JSON.stringify({ source: 'sync26', field: `student.${field}`, studentId: student.id, studentName: student.name, before: ref || null, after: lead.id })]);
                R.changes.studentsLinked++; out.actions.push(`o'quvchi lidga bog'landi (studentLinks, ${field})`);
            }

            // ---- Qaror 2: import takrori (to'lov moslashtirishdan OLDIN — shu ishga tushirishda ham, qayta ishga tushirishda ham natija bir xil)
            if (voidMonth) {
                try { await voidDuplicates(r, student, name); } catch (e) { fail(name, 'import takrori', e); }
            }
            if (dec.reattachPayments && member && member.status !== 'archived') {
                try { await reattach(r, student, name, member, group); } catch (e) { fail(name, "to'lovni ko'chirish", e); }
            }
            if (dec.voidArchivedCharges && member && member.status !== 'archived') {
                try { await voidArchivedCharges(r, student, name, member, group); } catch (e) { fail(name, 'arxiv hisoblari', e); }
            }
            if (histNames.size) { try { await historyMembers(r, student, name); } catch (e) { fail(name, "tarix a'zoligi", e); } }
            if (member && member.status !== 'archived') { try { await alignStart(r, student, name, member, group); } catch (e) { fail(name, "a'zolik boshlanishi", e); } }
            // ---- To'lovlar: jadvaldagi har oy summasi CRM'dagi biror jonli to'lov (istalgan usul) bilan moslashsa — tegilmaydi
            const { rows: live } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date, method, created_by, member_id FROM study_ledger
                WHERE student_id = $1 AND kind = 'payment' AND voided_at IS NULL ORDER BY date, id`, [student.id]);
            const used = new Set();
            // Rahbar qarori bilan bekor qilingan import takrorlari — jadval summasi shu yozuvga to'g'ri kelsa, qayta yozilmaydi
            const { rows: dupVoided } = await client.query(`SELECT id::text, amount::numeric AS amount, date::text AS date FROM study_ledger
                WHERE student_id = $1 AND kind = 'payment' AND voided_at IS NOT NULL AND void_reason LIKE $2`, [student.id, `${DUP_REASON}%`]);
            const usedV = new Set();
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
                const dv = dupVoided.find(x => !usedV.has(x.id) && Number(x.amount) === amount && x.date.slice(0, 7) === month);
                if (dv) { usedV.add(dv.id); R.warnings.push(`${name}: ${month} to'lovi (${amount}) — import takrori #${dv.id} rahbar qarori bilan bekor qilingan, kassadagi qo'lda kiritilgani hisoblanadi (qayta yozilmadi)`); continue; }
                const sameMonth = live.filter(x => !used.has(x.id) && x.date.slice(0, 7) === date.slice(0, 7));
                if (sameMonth.length) {
                    conflict(name, "to'lov summasi", { sheet: `${amount} @ ${date}`, crm: sameMonth.map(x => `${Number(x.amount)} @ ${x.date} (${x.method})`).join('; '), note: 'summa farqli — yozilmadi' });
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
            // CRM jami jadvaldagidan ko'p va ham qo'lda, ham import/sinxron (Yonda) to'lovi bor — ehtimoliy ikkilanish
            const manual = live.filter(x => !fromSheet(x.created_by)), sheetPaid = live.filter(x => fromSheet(x.created_by));
            const sheetSum = (r.pays || []).reduce((a, x) => a + (Number(x.amount) || 0), 0), crmSum = live.reduce((a, x) => a + Number(x.amount), 0);
            if (manual.length && sheetPaid.length && crmSum > sheetSum) {
                const f = xs => xs.map(x => `${Number(x.amount)} ${x.method} ${x.date}`).join('; ');
                conflict(name, "to'lov ikkilangan (ehtimol)", { sheet: sheetSum, crm: crmSum, ortiqcha: crmSum - sheetSum,
                    note: `Jadvalda jami ${sheetSum}, CRM'da jami ${crmSum} (ortiqcha ${crmSum - sheetSum}). Kassada qo'lda kiritilgan: ${f(manual)}; import/sinxron yozgan (Yonda): ${f(sheetPaid)}. Hech biri bekor qilinmadi — qaysi biri ortiqchaligini kassir tekshiradi.` });
            }

            // ---- Lid bosqichi: faqat shu sinxron biriktirgan (yoki hali biriktirilmagan) lid oldinga suriladi
            try {
                const cur = (await client.query('SELECT status, extra_data FROM leads WHERE id = $1', [lead.id])).rows[0];
                // O'quvchi boshqa (2+6 bo'lmagan / boshqa tildagi) lid bilan umumiy bo'lsa — faqat 2+6 a'zoligi/sinxron yozgan
                // to'lovlar hisoblanadi; eski lidning to'lovi 2+6 lidni «to'lov yopildi» qilmaydi va paymentClosedSurvey ga yozilmaydi
                const shared = ownersOf(student).some(o => o.id !== lead.id && !is26(o));
                const m26 = new Set(members.filter(x => x.student_id === student.id && (x.data?.program === '2+6' || fromSheet(x.data?.addedBy))).map(x => x.id));
                const counted = shared ? live.filter(x => fromSheet(x.created_by) || (x.member_id && m26.has(x.member_id))) : live;
                const paid = counted.reduce((a, x) => a + Number(x.amount), 0);
                const linkedTo = cur.extra_data?.activeStudentId || '';
                const sel = { activeStudentId: student.id, activeSelection: { groupId: group.id, startDate: member.start_date || start } };
                if (linkedTo && linkedTo !== student.id) conflict(name, 'lid', { note: "lid boshqa o'quvchiga biriktirilgan — tegilmadi" });
                else if (shared && !paid) conflict(name, 'lid bosqichi', { note: "o'quvchi boshqa lid bilan umumiy, 2+6 a'zoligida to'lov yo'q — lid bosqichi o'zgartirilmadi" });
                else if (LOST.includes(cur.status)) conflict(name, 'lid yopilgan', { crm: cur.status, note: "lid bosqichi o'zgartirilmadi" });
                else if (linkedTo && cur.status !== 'tolov-yopildi' && paid > 0 && !addedPay)
                    R.warnings.push(`${name}: lid «${cur.status}», to'lov bor — CRM'da qo'lda yopilishi kerak (tegilmadi)`);
                else if (cur.status !== 'tolov-yopildi' && (!linkedTo || addedPay)) {
                    if (!linkedTo || cur.status !== 'tolov-jarayonida') await updateLead(lead, { status: 'tolov-jarayonida', ...sel });
                    if (paid > 0) {
                        const last = counted.map(x => x.date).sort().slice(-1)[0];
                        await updateLead(lead, { status: 'tolov-yopildi', ...sel }, { canonicalCashClose: true });
                        // haqiqiy summa/sana (importTwoSix.fixLeadPayments kabi) + lead_audit izi
                        const survey = { actualAmount: paid, totalAmount: paid, closedDate: last, paymentMethod: 'yonda' };
                        const { rows: [prev] } = await client.query(`SELECT extra_data->'paymentClosedSurvey' AS s FROM leads WHERE id = $1`, [lead.id]);
                        await client.query(`UPDATE leads SET extra_data = extra_data || $2::jsonb, updated_at = now() WHERE id = $1`, [lead.id, JSON.stringify({ paymentClosedSurvey: survey, closedDate: last })]);
                        await client.query(`INSERT INTO lead_audit (lead_id, action, actor_id, actor_name, snapshot) VALUES ($1,'update',$2,$3,$4)`,
                            [lead.id, String(actorId), actorName, JSON.stringify({ source: 'sync26', field: 'paymentClosedSurvey', before: { paymentClosedSurvey: prev?.s || null }, after: { paymentClosedSurvey: survey, closedDate: last } })]);
                    }
                    // v4: «Darsga yozildi» vaqtinchalik o'quvchi — jadvalda to'lov bor → avtomatik faollashtirish
                    if (paid > 0) {
                        const { rows: [mm] } = await client.query(`SELECT id, data FROM study_group_members WHERE id = $1`, [member.id]);
                        if (mm?.data?.temporary) {
                            const firstPay = counted.map(x => x.date).sort()[0] || T;
                            const hist = Array.isArray(mm.data.trialHistory) ? mm.data.trialHistory : [];
                            const open = hist.length && !hist[hist.length - 1].endedAt;
                            const endAt = cur.extra_data?.enroll?.confirmedAt || firstPay;
                            const next = open ? hist.map((f, i) => i === hist.length - 1 ? { ...f, endedAt: endAt < f.from ? f.from : endAt, endedBy: actorName } : f) : hist;
                            await client.query(`UPDATE study_group_members SET data = (data - 'temporary') || $2::jsonb, updated_at = now() WHERE id = $1`,
                                [mm.id, JSON.stringify({ trialHistory: next, trial: null, activatedAt: new Date().toISOString(), activatedBy: actorName })]);
                            await client.query(`UPDATE students SET extra_data = (COALESCE(extra_data,'{}'::jsonb) - 'temporary') || '{"status":"active"}'::jsonb WHERE id = $1`, [student.id]);
                            await client.query(`UPDATE leads SET extra_data = jsonb_set(extra_data, '{enroll,activatedAt}', to_jsonb($2::text), true) WHERE id = $1 AND extra_data ? 'enroll'`, [lead.id, new Date().toISOString()]);
                            out.actions.push("vaqtinchalik o'quvchi faollashtirildi (2+6 to'lov)");
                        }
                    }
                    R.changes.leadStage++; out.actions.push(paid > 0 ? "lid: to'lov yopildi" : "lid: to'lov jarayonida");
                }
            } catch (e) { fail(name, 'lid bosqichi', e); }

            // ---- Davomat: jadvaldagi har oy bloki o'sha oydagi guruhga (o'quvchi shu guruhda a'zo bo'lgan bo'lsa)
            const confirmed = new Set(); // jadval bo'yicha sinxron shu (guruh, kun) uchun belgi aytadi (✓ yoki dars kunidagi ✗)
            for (const [month, blocks] of Object.entries(attendance[name] || attendance[r.n] || {})) {
                for (const b of Array.isArray(blocks) ? blocks : [blocks]) {
                    const g = groups.get(groupNameFor(b.group || r.g));
                    const present = new Set((b.d || []).map(d => `${month}-${String(d).padStart(2, '0')}`));
                    if (!g) { if (present.size) R.skipped.push({ name, reason: `davomat: ${b.group} guruhi yo'q`, month }); continue; }
                    const mem = members.filter(x => x.student_id === student.id && x.group_id === g.id);
                    if (!mem.length) { if (present.size) R.skipped.push({ name, reason: `davomat: ${g.name} a'zoligi yo'q`, month, dates: [...present].sort() }); continue; }
                    // dars sanalari: aniq ro'yxat (lessonDateOverrides) → dars kunlari tarixi → hozirgi kunlar (sg.lessonDates)
                    const lessons = sg.lessonDates(g, month);
                    // Jadval belgisi dars kuni tekshiruvidan qat'i nazar yoziladi (tarix); «kelmadi» faqat dars kunlariga
                    const offDays = [...present].filter(d => !lessons.includes(d));
                    const covering = d => mem.find(x => (!x.start_date || x.start_date <= d) && (!x.end_date || x.end_date >= d));
                    const sheetStart = dmy(r.start) || '';
                    const cur = await monthMarks(g, student, month);
                    const have = new Map(cur.map(x => [x.date, x]));
                    for (const d of [...lessons, ...offDays].sort()) {
                        if (d > asOf || !lessonOver(g, d)) continue;
                        const off = !lessons.includes(d);
                        const isP = present.has(d);
                        const cm = covering(d);
                        if (!cm) { if (isP) R.skipped.push({ name, reason: `davomat: ${d} a'zolik boshlanishidan oldin (${g.name})`, month }); continue; }
                        if (sg.isFrozenOn(cm, d)) { if (isP) R.skipped.push({ name, reason: `davomat: ${d} muzlatilgan kun (${g.name})`, month }); continue; }
                        if (!isP && sheetStart && d < sheetStart) continue;
                        confirmed.add(`${g.id}|${d}`);
                        const st = isP ? 'present' : 'absent';
                        const ex = have.get(d);
                        if (!ex) {
                            if (tombstones.has(`${g.id}|${student.id}|${d}`)) { R.skipped.push({ name, reason: `davomat: ${d} belgisi CRM'da o'chirilgan — qayta qo'yilmadi (${g.name})`, month }); continue; }
                            const res = await client.query(`INSERT INTO study_attendance (group_id, student_id, date, status, marked_by, marked_at)
                                VALUES ($1,$2,$3::date,$4,$5,now()) ON CONFLICT DO NOTHING`, [g.id, student.id, d, st, actorName]);
                            R.changes.attendanceAdded += res.rowCount;
                            if (off) R.offDayMarks.push({ name, group: g.name, date: d, action: 'yozildi' });
                            continue;
                        }
                        const same = ex.status === st || (st === 'present' && ex.status === 'late') || (st === 'absent' && ex.status === 'excused');
                        if (same) { if (off) R.offDayMarks.push({ name, group: g.name, date: d, action: 'bor edi' }); continue; }
                        if (off) R.offDayMarks.push({ name, group: g.name, date: d, action: fromSheet(ex.marked_by) ? 'yangilandi' : 'ziddiyat' });
                        if (!fromSheet(ex.marked_by)) { conflict(name, 'davomat', { group: g.name, date: d, sheet: st, crm: ex.status, by: ex.marked_by, note: "CRM'da belgilangan — saqlandi" }); continue; }
                        const res = await client.query(`UPDATE study_attendance SET status = $4, marked_by = $5, marked_at = now()
                            WHERE group_id = $1 AND student_id = $2 AND date = $3::date AND marked_by = $6`, [g.id, student.id, d, st, actorName, ex.marked_by]);
                        R.changes.attendanceUpdated += res.rowCount;
                    }
                }
            }
            // Rahbar qoidasi: «faqat jadval to'g'ri». A-guruhdagi 3-dekabr IMPORT belgisi jadvalda tasdig'i bo'lmasa (shu kuni shu guruhda ✓ yo'q
            // va sinxron shu kunga «kelmadi» ham yozmaydi — dars kuni emas / jadval boshlanishidan oldin / a'zoliksiz / blok yo'q) — audit bilan olinadi.
            // Qo'lda (CRM) belgisi — tegilmaydi, ziddiyat.
            {
                const { rows: mine2 } = await client.query(`SELECT group_id, date::text AS date, status, marked_by, (marked_at AT TIME ZONE 'Asia/Tashkent')::date::text AS marked_day
                    FROM study_attendance WHERE student_id = $1 AND date <= $2::date ORDER BY date`, [student.id, asOf]);
                for (const ex of mine2) {
                    const gname = anyGroupName.get(ex.group_id) || '';
                    if (!isGroupName(gname) || !sheetMonths.has(ex.date.slice(0, 7))) continue;
                    // o'quvchining shu oyda jadvalda birorta bloki bo'lmasa (yoki ismi topilmasa) — jadval bu oy haqida jim: tozalanmaydi
                    if (!hasMonthBlock(name, r, ex.date.slice(0, 7))) continue;
                    if (confirmed.has(`${ex.group_id}|${ex.date}`) || sheetDates(name, r, gname).has(ex.date)) continue;
                    if (fromImport(ex)) await removeImportMark({ id: ex.group_id, name: gname }, student, name, ex, "jadvalda tasdig'i yo'q (rahbar: faqat jadval to'g'ri)", D.unconfirmedImportMarks.removed);
                    // sinxronning o'zi avval jadval bo'yicha yozgan, endi jadvalda yo'q (✓ olib tashlangan) — jadval eng to'g'ri
                    else if (/^2\+6 jadvalidan/.test(String(ex.marked_by || ''))) await removeImportMark({ id: ex.group_id, name: gname }, student, name, ex, "jadvalda endi yo'q (sinxron avval yozgan)", D.unconfirmedImportMarks.removedSync);
                    else if (!fromSheet(ex.marked_by)) {
                        D.unconfirmedImportMarks.manualKept.push({ name, group: gname, date: ex.date, status: ex.status, by: ex.marked_by });
                        conflict(name, 'davomat (jadvalda tasdiqsiz)', { group: gname, date: ex.date, crm: ex.status, by: ex.marked_by, note: "jadvalda bu kuni bu guruhda belgi yo'q, CRM'da qo'lda qo'yilgan — tegilmadi" });
                    }
                }
            }
            if (transferCheck) {
                const { rows: rest } = await client.query(`SELECT date::text AS date, status, marked_by FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date >= $3::date ORDER BY date`,
                    [transferCheck.oldGroupId, student.id, transferCheck.date]);
                const it = transferCheck.item;
                it.keptOldMarks = rest.map(x => ({ date: x.date, status: x.status, by: x.marked_by }));
                for (const x of rest) conflict(name, "davomat (o'tkazishdan keyin eski guruhda)", { group: transferCheck.from, date: x.date, crm: x.status, by: x.marked_by,
                    note: `saqlandi (jadval yoki CRM tasdig'i bor); eski a'zolik ${transferCheck.date} da yopilgani uchun a'zoliksiz — davomat oynasi va ustoz maoshida (groupLessonFacts) hisobga olinmaydi` });
                if (rest.length) {
                    const safe = sg.shiftDate(rest.map(x => x.date).sort().at(-1), 1);
                    const before = [...transferCheck.newSheet].filter(d => d < safe).sort();
                    Object.assign(it, { safeDateSuggestion: safe, newGroupMarksBeforeSafeDate: before,
                        safeNote: `eski guruh belgilari a'zolik ichida qolishi uchun sana ${safe} bo'lishi kerak edi, lekin unda ${want} dagi ${before.join(', ') || '—'} a'zolikdan oldin qoladi — tanlangan sana standart qoldirildi` });
                }
            }
        }

        // Qarorda bor, lekin qatori shu bosqichga yetmagan (noaniq, guruh yo'q, ziddiyat) — alohida ro'yxat
        for (const n of voidNames) if (!voidTouched.has(n)) D.voidImportDuplicates.skipped.push({ name: n, reason: "qator qo'llanmadi (lid/o'quvchi noaniq, guruh yo'q yoki ziddiyat) — tegilmadi" });
        for (const [aid, a] of allowJournaled) if (!D.voidImportDuplicates.voided.some(x => x.entry.id === aid) && !D.voidImportDuplicates.alreadyVoided.some(x => (x.entries || []).some(y => y.id === aid)))
            D.voidImportDuplicates.allowJournaledUnused.push({ ...a, reason: "ruxsat berilgan, lekin bu ishda bekor qilinmadi (mos import yozuvi topilmadi yoki skip — skipped ga qarang)" });
        for (const [n, m] of memberStarts) if (!msTouched.has(n)) D.startAlign.skipped.push({ name: n, group: m.group, to: m.date, reason: `qaror qo'llanmadi — jadvalda/CRM'da ${m.group} a'zoligi topilmadi (yoki qator noaniq)` });
        for (const n of transferRules.keys()) if (!transferTouched.has(n)) D.transfers.skipped.push({ name: n, reason: "qator qo'llanmadi (lid/o'quvchi noaniq, guruh yo'q yoki ziddiyat) — tegilmadi" });
        const total = Object.entries(R.changes).filter(([k]) => !['paymentSum', 'voidedSum', 'chargesVoidedSum'].includes(k)).reduce((a, [, v]) => a + v, 0);
        R.totalChanges = total;
        // Audit: har haqiqiy ishga tushirish json_data'da iz qoldiradi (sinovda ROLLBACK bilan yo'qoladi)
        if (total) {
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES (NULL, NULL, 'sync26', $1, $2::jsonb, $3)`,
                [`2+6 jadvalidan sinxron: ${total} o'zgarish`, JSON.stringify({ asOf, changes: R.changes, conflicts: R.conflicts.length }), actorName.slice(0, 120)]);
        }
        await client.query('SET CONSTRAINTS ALL IMMEDIATE');
        // Birorta xato bo'lsa (masalan, SAVEPOINT'da ushlangan lid xatosi) — qisman yozilmasin: butun sinxron ROLLBACK
        if (dryRun || R.errors.length) await client.query('ROLLBACK'); else { await client.query('COMMIT'); R.committed = true; }
        if (R.errors.length && !dryRun) {
            R.aborted = "Xatolar bor — hech narsa saqlanmadi";
            R.rolledBackChanges = R.changes;
            R.changes = Object.fromEntries(Object.keys(R.changes).map(k => [k, 0]));
            R.totalChanges = 0;
            R.decisions.rolledBack = true;
        }
        R.students = R.students.filter(s => s.actions.length);
        // Darslar varag'idagi, lekin ro'yxatda yo'q ismlar — jim tashlanmaydi (avtomatik bog'lanmaydi, faqat taklif)
        const rowNames = rows.map(r => String(r.n).trim());
        R.attendanceUnmatched = Object.entries(attendance).filter(([n]) => !rowNames.includes(n)).map(([n, months]) => ({
            name: n, marks: Object.values(months || {}).flat().reduce((a, b) => a + ((b && b.d) || []).length, 0),
            suggestions: rowNames.filter(x => sameName(x, n)) }));
        for (const u of R.attendanceUnmatched)
            R.warnings.push(`Davomatdagi «${u.name}» ro'yxatda topilmadi (${u.marks} ta ✓)${u.suggestions.length ? ` — ehtimol: ${u.suggestions.join(', ')}` : ''}`);
        return R;
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        throw err;
    } finally { client.release(); }
}

module.exports = { run, ACTOR, SHEET_ACTORS, groupNameFor };
