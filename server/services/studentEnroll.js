'use strict';
// Lid bosqichlari v4 (Abdulloh, 2026-12-15): «Darsga yozildi» — lid guruhga VAQTINCHALIK o'quvchi bo'lib yoziladi.
//   enroll   — o'quvchi + guruh a'zoligi (status 'active', data.temporary = true). 2+6 / Kelajak kasblari: a'zolik
//              «Sinovda» (trialHistory) — tasdiqlanmaguncha hisob ham, ustoz oyligi ham yozilmaydi. Naqd: sinovsiz —
//              guruh boshlangan kundan hisob yoziladi (oddiy hisoblash cron'i orqali). Lid → 'sinov-darsida' + extra.enroll.
//              Keyin: Student App login (+ menejerga bot, ixtiyoriy SMS), ustozga va guruh Telegramiga xabar.
//   confirm  — 2+6 / KK «Tasdiqlandi»: sinov shu sanada tugaydi → shu kundan hisob va ustoz oyligi.
//   activate — «Faollashtirish»: vaqtinchalik belgisi olinadi, lid kanonik ravishda «Faollashtirish · to'lov»
//              (tolov-jarayonida, activeStudentId) ga o'tadi. Lid bo'limidan ham, guruhdan ham chaqiriladi.
const { randomBytes } = require('node:crypto');

const fail = (message, status = 400, code) => Object.assign(new Error(message), { status, ...(code ? { code } : {}) });
const validId = v => typeof v === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(v);
const isDate = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
const CATS = { '2+6': '2+6', kk: 'Kelajak kasblari', naqd: 'Naqd' };
const ENROLL_ROLES = new Set(['admin', 'boshliq', 'boshqaruvchi', 'rop', 'sales_manager', 'administrator']);
// «O'qimaydigan bo'ldi» sabablari (Abdulloh, 2026-12-20): «Sifatsiz lid» yo'q — darsga yozilgan lid sifatli
const DROP_REASONS = ['Qimmat', "Vaqti to'g'ri kelmadi", 'Boshqa markazni tanladi', 'Javob bermadi', 'Uzoq', 'Fikridan qaytdi', 'Qiziqmay qoldi', "Ota-onasi rozi bo'lmadi", "Darsni tushunmadi / qiyin bo'ldi", "O'qishga vaqti yo'q"];
const addDays = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const hx = x => String(x ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const actorOf = u => String(u?.name || u?.email || u?.id || '').slice(0, 120);

function endTrialOf(m, date, user) {
    const hist = Array.isArray(m.data?.trialHistory) ? m.data.trialHistory : [];
    if (!hist.length || hist[hist.length - 1].endedAt) return null;
    const last = hist[hist.length - 1];
    const end = date < last.from ? last.from : date;
    return hist.map((f, i) => (i === hist.length - 1 ? { ...f, endedAt: end, endedBy: actorOf(user) } : f));
}
// Faollashtirish (vaqtinchalik → faol): lid «Darsga yozildi»dan, guruh ⋮ dan va KASSADA birinchi to'lov kiritilganda (2026-12-21).
// Tranzaksiya ichida chaqiriladi (study-group-writes va linked-lead-cash qulflari chaqiruvchida olingan bo'lishi kerak).
async function activateInTx(client, { lead, en, m, user, date, upsertLeadWithClient, via = '' }) {
    const nowIso = new Date().toISOString();
    const next = endTrialOf(m, date, user);
    const reg = en.category && en.category !== 'naqd'
        ? { registered: true, registeredAt: en.registeredAt || date, confirmedAt: en.confirmedAt || date } : {};
    await client.query(`UPDATE study_group_members SET data = (data - 'temporary') || $2::jsonb, updated_at = now() WHERE id = $1`,
        [m.id, JSON.stringify({ activatedAt: nowIso, activatedBy: actorOf(user), ...(next ? { trialHistory: next, trial: null } : {}),
            ...(reg.confirmedAt && !m.data?.confirmedAt ? { confirmedAt: reg.confirmedAt } : {}),
            ...(Object.keys(reg).length ? { enroll: { ...(m.data?.enroll || {}), ...reg } } : {}) })]);
    await client.query(`UPDATE students SET extra_data = (COALESCE(extra_data,'{}'::jsonb) - 'temporary') || $2::jsonb WHERE id = $1`,
        [en.studentId, JSON.stringify({ status: 'active', activatedAt: nowIso, ...(Object.keys(reg).length ? { enroll: { ...(en.category ? { category: en.category } : {}), ...reg } } : {}) })]);
    const startDate = m.start_date ? new Date(m.start_date).toISOString().slice(0, 10) : date;
    await upsertLeadWithClient(client, { id: lead.id, updatedAt: lead.updated_at,
        status: lead.status === 'tolov-yopildi' ? 'tolov-yopildi' : 'tolov-jarayonida',
        activeStudentId: en.studentId, activeSelection: { groupId: m.group_id, startDate },
        enroll: { ...en, ...reg, activatedAt: nowIso, activatedBy: actorOf(user) } }, lead.language, { actor: user, canonicalPromotion: true });
    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-activated',$3,$4::jsonb,$5)`,
        [m.group_id, en.studentId, `${lead.name}: ${via === 'kassa' ? "to'lov qildi — faol o'quvchi" : 'faollashtirildi'}`, JSON.stringify(via ? { via } : {}), actorOf(user)]);
    return { ok: true, studentId: en.studentId, groupId: m.group_id };
}

// 2026-12-21 (Abdulloh): bosqichni ORQAGA qaytarish — sotuvchi adashsa istalgan vaqt (to'lov ledgerda qoladi).
// Faol (To'lov qildi) → Tasdiqlandi: o'quvchi yana vaqtinchalik, lid «Darsga yozildi»ga qaytadi.
async function deactivateInTx(client, { lead, en, m, user, upsertLeadWithClient, toStatus = 'sinov-darsida', note = '' }) {
    const enroll = { ...en }; delete enroll.activatedAt; delete enroll.activatedBy;
    await client.query(`UPDATE study_group_members SET data = (data - 'activatedAt' - 'activatedBy') || '{"temporary":true}'::jsonb, updated_at = now() WHERE id = $1`, [m.id]);
    await client.query(`UPDATE students SET extra_data = (COALESCE(extra_data,'{}'::jsonb) - 'activatedAt') || '{"temporary":true}'::jsonb WHERE id = $1`, [en.studentId]);
    await upsertLeadWithClient(client, { id: lead.id, status: toStatus, activeStudentId: null, activeSelection: null, enroll },
        lead.language, { actor: user, requireVersion: false, canonicalDemotion: true });
    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'enroll-step',$3,$4::jsonb,$5)`,
        [m.group_id, en.studentId, `${lead.name}: «To'lov qildi» bekor — yana vaqtinchalik${note ? ` (${note})` : ''}`, JSON.stringify({ step: 'back-pay' }), actorOf(user)]);
}
// Vaqtinchalik a'zolikni jim yopish (lid boshqa bosqichga o'tkazilganda) — lid holatiga tegmaydi
async function closeTempMemberInTx(client, { m, studentId, user, note }) {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Tashkent' }).format(new Date());
    const end = m.start_date && new Date(m.start_date).toISOString().slice(0, 10) > today ? new Date(m.start_date).toISOString().slice(0, 10) : today;
    await client.query(`UPDATE study_group_members SET status = 'archived', end_date = $2, data = data || $3::jsonb, updated_at = now() WHERE id = $1`,
        [m.id, end, JSON.stringify({ removal: { reason: 'Boshqa', note: note.slice(0, 500), by: actorOf(user), at: new Date().toISOString() } })]);
    const { rows: others } = await client.query(`SELECT 1 FROM study_group_members WHERE student_id = $1 AND status <> 'archived' AND id <> $2 LIMIT 1`, [studentId, m.id]);
    if (!others.length) await client.query(`UPDATE students SET extra_data = COALESCE(extra_data,'{}'::jsonb) || '{"status":"inactive","studyGroupId":""}'::jsonb WHERE id = $1`, [studentId]);
    await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-removed',$3,'{}'::jsonb,$4)`,
        [m.group_id, studentId, note.slice(0, 300), actorOf(user)]);
}
// Lid bosqichi qo'lda o'zgartirilganda (POST /api/leads/:id/status): Darsga yozildi orqali bog'langan o'quvchini moslash.
// 1) Faol bo'lsa — vaqtinchalikka qaytariladi; 2) yangi bosqich «Darsga yozildi» emas — vaqtinchalik a'zolik yopiladi.
async function syncEnrollOnStatus(pool, upsertLeadWithClient, leadId, toStatus, user) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
        await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
        const { rows: [lead] } = await client.query('SELECT * FROM leads WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [leadId]);
        const en = lead?.extra_data?.enroll || {};
        const active = lead?.extra_data?.activeStudentId;
        if (!lead || !en.studentId || (active && active !== en.studentId)) { await client.query('ROLLBACK'); return { handled: false, converted: !!active }; }
        const { rows: [m] } = await client.query(`SELECT * FROM study_group_members WHERE student_id = $1 AND status <> 'archived' ORDER BY (group_id = $2) DESC LIMIT 1 FOR UPDATE`, [en.studentId, en.groupId || '']);
        if (!m) { await client.query('ROLLBACK'); return { handled: false, converted: !!active }; }
        if (active) await deactivateInTx(client, { lead, en, m, user, upsertLeadWithClient, toStatus: 'sinov-darsida', note: 'bosqich qo\'lda o\'zgartirildi' });
        if (toStatus !== 'sinov-darsida') {
            const { rows: [g] } = await client.query('SELECT data FROM study_groups WHERE id = $1', [m.group_id]);
            await closeTempMemberInTx(client, { m, studentId: en.studentId, user, note: `${lead.name}: lid «${toStatus}» bosqichiga o'tkazildi — «${g?.data?.name || ''}» guruhidagi vaqtinchalik o'rni yopildi` });
            const enroll = { ...en, removedAt: new Date().toISOString(), removedReason: `bosqich: ${toStatus}` };
            await upsertLeadWithClient(client, { id: lead.id, enroll }, lead.language, { actor: user, requireVersion: false });
        }
        await client.query('COMMIT');
        return { handled: true };
    } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
}

function createService({ pool, groups, upsertLeadWithClient, appLoginAuto = null, sendTelegram = null, logger = console }) {
    const tgSend = sendTelegram || (async (chatId, text) => {
        if (!String(process.env.TELEGRAM_BOT_TOKEN || '').trim()) return;
        return require('./telegramApi').sendMessage(chatId, text);
    });

    async function lockLead(client, leadId, user) {
        const { rows: [lead] } = await client.query('SELECT * FROM leads WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [leadId]);
        if (!lead) throw fail('Lid topilmadi', 404);
        if (user.role === 'sales_manager') {
            const { rows: [link] } = await client.query('SELECT manager_id FROM user_sales_manager_links WHERE user_id = $1', [user.id]);
            if (!link?.manager_id || link.manager_id !== lead.manager_id) throw fail('Bu lid boshqa menejerga tegishli', 403);
        }
        return lead;
    }
    const leadForUpsert = (lead, patch) => ({ id: lead.id, updatedAt: lead.updated_at, ...patch });

    async function enroll(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Darsga yozishga ruxsat yo‘q', 403);
        const { leadId, groupId, category, registered, registeredAt, sms } = body;
        if (!validId(leadId) || !validId(groupId)) throw fail('Lid va guruhni tanlang');
        if (!CATS[category]) throw fail('Toifani tanlang: 2+6, Kelajak kasblari yoki Naqd');
        const price = groups.parseMonthlyPrice(body.monthlyPrice); // null — narxsiz: hisob yozilmaydi, to'lovda so'raladi
        if (registered && registeredAt && !isDate(registeredAt)) throw fail('Ro‘yxatdan o‘tgan sana noto‘g‘ri');
        await groups.ensureStudyTables?.();
        const client = await pool.connect();
        let out;
        try {
            await client.query('BEGIN');
            await client.query("SET LOCAL statement_timeout = '10s'");
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const lead = await lockLead(client, leadId, user);
            const extra = lead.extra_data || {};
            if (body.expectedLeadUpdatedAt && new Date(lead.updated_at).getTime() !== new Date(body.expectedLeadUpdatedAt).getTime()) {
                throw fail('Lid boshqa oynada o‘zgargan. Sahifani yangilang.', 409, 'LEAD_VERSION_CONFLICT');
            }
            const { rows: [groupRow] } = await client.query('SELECT id, data FROM study_groups WHERE id = $1 AND deleted_at IS NULL FOR UPDATE', [groupId]);
            if (!groupRow || groupRow.data?.archived) throw fail('Guruh topilmadi', 404);
            const group = groupRow.data || {};
            if (group.enrollLocked && !['admin', 'boshqaruvchi', 'boshliq'].includes(user.role)) throw fail('Bu guruhga hozir o‘quvchi qabul qilinmayapti — yetarli o‘quvchi bor. Boshqa vaqtni tanlang.', 423, 'GROUP_LOCKED');
            const today = groups.todayTashkent();
            let startDate = isDate(group.startDate) && group.startDate > today ? group.startDate : today;
            // 2026-12-20 (Abdulloh): mavjud guruhga — sotuvchi «qaysi sanadan keladi»ni tanlaydi; davomat shu sanadan ochiladi
            if (isDate(body.startDate) && !group.opening && body.startDate >= startDate && body.startDate <= addDays(today, 60)) startDate = body.startDate;
            const { rows: linked } = await client.query(`SELECT id, extra_data FROM students WHERE extra_data->'leadRef'->>'id' = $1 FOR UPDATE`, [leadId]);
            if (linked.length > 1) throw fail('Bu lidga bir nechta o‘quvchi bog‘langan', 409, 'LEAD_STUDENT_CONFLICT');
            const studentId = linked[0]?.id || `s_${randomBytes(10).toString('hex')}`;
            // 2026-12-23: oldin faol bo'lgan, lekin hozir hech bir guruhda yo'q o'quvchi qayta yoziladi (guruhdan chiqarilganda lidda faol belgisi qoladi)
            const again = Boolean(extra.activeStudentId);
            if (again && extra.activeStudentId !== linked[0]?.id) throw fail('Bu lid boshqa o‘quvchiga aylantirilgan — admin tekshirsin', 409, 'LEAD_STUDENT_CONFLICT');
            if (linked.length) {
                const { rows: live } = await client.query(`SELECT group_id FROM study_group_members WHERE student_id = $1 AND status <> 'archived'`, [studentId]);
                if (live.some(m => m.group_id === groupId)) throw fail('O‘quvchi allaqachon shu guruhda', 409);
                if (live.length) {
                    const { rows: [lg] } = await client.query('SELECT data FROM study_groups WHERE id = $1', [live[0].group_id]);
                    throw fail(`O‘quvchi hozir «${lg?.data?.name || 'boshqa'}» guruhida o‘qiyapti — «Guruhini o‘zgartirish» orqali ko‘chiring`, 409);
                }
            }
            const trial = category !== 'naqd';
            const program = category === '2+6' ? { program: '2+6' } : {};
            const enrollInfo = { category, registered: !!registered, ...(registered && registeredAt ? { registeredAt } : {}) };
            const studentPatch = { leadRef: { id: leadId, lang: lead.language }, status: 'active', temporary: true, enroll: enrollInfo, ...program };
            if (!linked.length) {
                await client.query(`INSERT INTO students (id, name, phone, group_name, subject, teacher_id, lesson_time, extra_data)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8::jsonb)`, [studentId, lead.name, lead.phone || '', group.name || '', lead.language,
                    group.teacherId || null, group.timeStart || '', JSON.stringify({ ...studentPatch, serialCode: extra.serialCode || studentId, createdAt: new Date().toISOString() })]);
            } else {
                await client.query(`UPDATE students SET group_name = $2, subject = $3, teacher_id = $4, lesson_time = $5,
                    extra_data = COALESCE(extra_data, '{}'::jsonb) || $6::jsonb WHERE id = $1`,
                [studentId, group.name || '', lead.language, group.teacherId || null, group.timeStart || '', JSON.stringify(studentPatch)]);
            }
            const memberId = `m_${randomBytes(10).toString('hex')}`;
            const tr = trial ? { from: startDate, by: actorOf(user), at: new Date().toISOString(), reason: 'darsga-yozildi' } : null;
            await client.query(`INSERT INTO study_group_members (id, group_id, student_id, status, start_date, data)
                VALUES ($1,$2,$3,'active',$4::date,$5::jsonb)`, [memberId, groupId, studentId, startDate, JSON.stringify({
                addedBy: actorOf(user), fromLeadId: leadId, temporary: true, enroll: enrollInfo, ...program,
                ...(price === null ? {} : { discounts: [groups.priceRecord(price, startDate, actorOf(user))] }),
                ...(tr ? { trialHistory: [tr], trial: tr } : {}) })]);
            await upsertLeadWithClient(client, leadForUpsert(lead, { status: 'sinov-darsida', ...(again ? { activeStudentId: null, activeSelection: null } : {}),
                enroll: { studentId, memberId, groupId, groupName: group.name || '', startDate, ...enrollInfo, at: new Date().toISOString(), by: actorOf(user) } }),
            lead.language, { actor: user, ...(again ? { canonicalDemotion: true } : {}) });
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor)
                VALUES ($1,$2,'member-added',$3,$4::jsonb,$5)`, [groupId, studentId,
                `${lead.name}: darsga yozildi (vaqtinchalik · ${CATS[category]})`, JSON.stringify({ leadId, temporary: true }), actorOf(user)]);
            const { rows: [cnt] } = await client.query(`SELECT COUNT(*)::int AS n FROM study_group_members WHERE group_id = $1 AND status <> 'archived'`, [groupId]);
            await client.query('COMMIT');
            out = { studentId, memberId, groupId, groupName: group.name || '', startDate, category, count: cnt.n, teacherId: group.teacherId || '', chatId: group.telegramChatId || '', leadName: lead.name, language: lead.language };
        } catch (e) {
            await client.query('ROLLBACK').catch(() => {});
            throw e;
        } finally { client.release(); }
        // Tranzaksiyadan keyin: login va xabarlar (xato bo'lsa ham yozuv saqlanib qoladi)
        let appLogin;
        if (appLoginAuto) appLogin = await appLoginAuto.afterPromotion({ studentId: out.studentId, language: out.language, sms: !!sms }).catch(() => ({ status: 'error' }));
        const text = `🆕 ${out.groupName}: yangi o'quvchi darsga yozildi — ${out.leadName}. Guruhda jami ${out.count} ta o'quvchi.`;
        const notified = { teacher: false, group: false };
        try {
            if (out.teacherId) {
                const { rows } = await pool.query(`SELECT chat_id FROM bot_users WHERE active AND NOT blocked AND kind <> 'student' AND employee_id = $1
                    ORDER BY last_seen_at DESC LIMIT 1`, [out.teacherId]);
                if (rows[0]?.chat_id) { await tgSend(rows[0].chat_id, text); notified.teacher = true; }
            }
        } catch (e) { logger.warn('[enroll] teacher notify', e.code || e.message); }
        try { if (out.chatId) { await tgSend(out.chatId, `🎉 Guruhimizga yangi o'quvchi qo'shildi: ${out.leadName}. Xush kelibsiz!`); notified.group = true; } }
        catch (e) { logger.warn('[enroll] group notify', e.code || e.message); }
        const { chatId, teacherId, leadName, ...pub } = out; void chatId; void teacherId; void leadName;
        return { ...pub, temporary: true, appLogin, notified };
    }

    async function liveMember(client, lead) {
        const en = lead.extra_data?.enroll || {};
        const { rows: [m] } = await client.query(`SELECT * FROM study_group_members WHERE student_id = $1 AND status <> 'archived'
            ${en.groupId ? 'ORDER BY (group_id = $2) DESC' : ''} LIMIT 1 FOR UPDATE`, en.groupId ? [en.studentId, en.groupId] : [en.studentId]);
        if (!en.studentId || !m) throw fail('Lid guruhga yozilmagan', 409);
        return { en, m };
    }
    function endTrial(m, date, user) {
        const hist = Array.isArray(m.data?.trialHistory) ? m.data.trialHistory : [];
        if (!hist.length || hist[hist.length - 1].endedAt) return null;
        const last = hist[hist.length - 1];
        const end = date < last.from ? last.from : date;
        return hist.map((f, i) => (i === hist.length - 1 ? { ...f, endedAt: end, endedBy: actorOf(user) } : f));
    }

    // 2026-12-21 (Abdulloh): 2+6 bosqichlar zinasi — Ro'yxatdan o'tishi kerak → Ro'yxatdan o'tdi → Tasdiqlandi → To'lov qildi.
    // Har qadam sanasi BIR MARTA kiritiladi; qayta belgilash faqat admin/rahbar (force + sabab).
    const FIX_ROLES = new Set(['admin', 'boshliq', 'boshqaruvchi']);
    function fixGuard(already, body, user, label) {
        if (!already) return '';
        if (!body.force) throw fail(`${label} allaqachon belgilangan (${already}). Sanani faqat admin tuzatadi.`, 409, 'STEP_DONE');
        if (!FIX_ROLES.has(user.role)) throw fail('Sanani faqat admin yoki rahbar tuzatadi', 403);
        const why = typeof body.reason === 'string' ? body.reason.trim() : '';
        if (why.length < 3) throw fail('Tuzatish sababini yozing');
        return why.slice(0, 300);
    }

    async function register(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        const { leadId, date } = body;
        if (!validId(leadId) || !isDate(date)) throw fail('Ro‘yxatdan o‘tgan sanani kiriting');
        if (date > groups.todayTashkent()) throw fail('Kelajakdagi sana bo‘lmaydi');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            const lead = await lockLead(client, leadId, user);
            const { en, m } = await liveMember(client, lead);
            if (en.category === 'naqd') throw fail('Naqd o‘quvchida bu qadam yo‘q', 409);
            const why = fixGuard(en.registered ? (en.registeredAt || 'belgilangan') : '', body, user, 'Ro‘yxatdan o‘tgani');
            const patch = { registered: true, registeredAt: date };
            await client.query(`UPDATE study_group_members SET data = jsonb_set(data, '{enroll}', COALESCE(data->'enroll','{}'::jsonb) || $2::jsonb), updated_at = now() WHERE id = $1`,
                [m.id, JSON.stringify(patch)]);
            await client.query(`UPDATE students SET extra_data = jsonb_set(COALESCE(extra_data,'{}'::jsonb), '{enroll}', COALESCE(extra_data->'enroll','{}'::jsonb) || $2::jsonb) WHERE id = $1`,
                [en.studentId, JSON.stringify(patch)]);
            await upsertLeadWithClient(client, leadForUpsert(lead, { enroll: { ...en, ...patch, registeredBy: actorOf(user) } }), lead.language, { actor: user });
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'enroll-step',$3,$4::jsonb,$5)`,
                [m.group_id, en.studentId, `${lead.name}: ro'yxatdan o'tdi (${date})${why ? ` — tuzatildi: ${why}` : ''}`, JSON.stringify({ step: 'registered', date, ...(why ? { fix: why, prev: en.registeredAt || '' } : {}) }), actorOf(user)]);
            await client.query('COMMIT');
            return { ok: true, registeredAt: date };
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }

    async function confirm(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        const { leadId, date } = body;
        if (!validId(leadId) || !isDate(date)) throw fail('Tasdiqlangan sanani kiriting');
        if (date > groups.todayTashkent()) throw fail('Kelajakdagi sana bo‘lmaydi');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            const lead = await lockLead(client, leadId, user);
            const { en, m } = await liveMember(client, lead);
            const why = fixGuard(en.confirmedAt || '', body, user, 'Tasdiqlangani');
            // Tasdiqlangan — ro'yxatdan ham o'tgan: belgilanmagan bo'lsa shu sana bilan
            const reg = en.registered ? { registered: true, registeredAt: en.registeredAt || date } : { registered: true, registeredAt: date };
            const next = endTrial(m, date, user);
            await client.query(`UPDATE study_group_members SET data = data || $2::jsonb, updated_at = now() WHERE id = $1`,
                [m.id, JSON.stringify({ ...(next ? { trialHistory: next, trial: null } : {}), confirmedAt: date, enroll: { ...(m.data?.enroll || {}), ...reg, confirmedAt: date } })]);
            await client.query(`UPDATE students SET extra_data = COALESCE(extra_data,'{}'::jsonb) || $2::jsonb WHERE id = $1`,
                [en.studentId, JSON.stringify({ enroll: { ...(en.category ? { category: en.category } : {}), ...reg, confirmedAt: date } })]);
            await upsertLeadWithClient(client, leadForUpsert(lead, { enroll: { ...en, ...reg, confirmedAt: date, confirmedBy: actorOf(user) } }), lead.language, { actor: user });
            await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'member-trial-end',$3,$4::jsonb,$5)`,
                [m.group_id, en.studentId, `${lead.name}: ${en.category === 'kk' ? 'Kelajak kasblari' : '2+6'} tasdiqlandi (${date} dan hisob)${why ? ` — tuzatildi: ${why}` : ''}`,
                    JSON.stringify(why ? { fix: why, prev: en.confirmedAt } : {}), actorOf(user)]);
            await client.query('COMMIT');
            return { ok: true, confirmedAt: date };
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }


    // Bir qadam orqaga: To'lov qildi → Tasdiqlandi → Ro'yxatdan o'tdi → Ro'yxatdan o'tishi kerak (sotuvchi ham qila oladi)
    async function stepBack(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        const { leadId } = body;
        if (!validId(leadId)) throw fail('Lid noto‘g‘ri');
        const why = String(body.reason || '').trim().slice(0, 200);
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const lead = await lockLead(client, leadId, user);
            const { en, m } = await liveMember(client, lead);
            const active = !!lead.extra_data?.activeStudentId || !!en.activatedAt || !m.data?.temporary;
            let to;
            if (active) {
                await deactivateInTx(client, { lead, en, m, user, upsertLeadWithClient, note: why });
                to = en.category === 'naqd' ? 'naqd' : en.confirmedAt ? 'tas' : en.registered ? 'reg' : 'kk';
            } else if (en.confirmedAt) {
                const hist = Array.isArray(m.data?.trialHistory) ? m.data.trialHistory : [];
                const last = hist[hist.length - 1];
                const nextHist = last && last.endedAt ? hist.map((f, i) => { if (i !== hist.length - 1) return f; const { endedAt, endedBy, ...rest } = f; void endedAt; void endedBy; return rest; })
                    : last ? hist : [{ from: en.confirmedAt, by: actorOf(user), at: new Date().toISOString(), reason: 'qaytarildi' }];
                const memEnroll = { ...(m.data?.enroll || {}) }; delete memEnroll.confirmedAt;
                await client.query(`UPDATE study_group_members SET data = (data - 'confirmedAt') || $2::jsonb, updated_at = now() WHERE id = $1`,
                    [m.id, JSON.stringify({ trialHistory: nextHist, trial: nextHist[nextHist.length - 1] || null, enroll: memEnroll })]);
                await client.query(`UPDATE students SET extra_data = jsonb_set(COALESCE(extra_data,'{}'::jsonb), '{enroll}', (COALESCE(extra_data->'enroll','{}'::jsonb) - 'confirmedAt')) WHERE id = $1`, [en.studentId]);
                const enroll = { ...en }; delete enroll.confirmedAt; delete enroll.confirmedBy;
                await upsertLeadWithClient(client, { id: lead.id, enroll }, lead.language, { actor: user, requireVersion: false });
                to = en.registered ? 'reg' : 'kk';
            } else if (en.registered) {
                await client.query(`UPDATE study_group_members SET data = jsonb_set(data, '{enroll}', (COALESCE(data->'enroll','{}'::jsonb) - 'registeredAt') || '{"registered":false}'::jsonb), updated_at = now() WHERE id = $1`, [m.id]);
                await client.query(`UPDATE students SET extra_data = jsonb_set(COALESCE(extra_data,'{}'::jsonb), '{enroll}', (COALESCE(extra_data->'enroll','{}'::jsonb) - 'registeredAt') || '{"registered":false}'::jsonb) WHERE id = $1`, [en.studentId]);
                const enroll = { ...en, registered: false }; delete enroll.registeredAt; delete enroll.registeredBy;
                await upsertLeadWithClient(client, { id: lead.id, enroll }, lead.language, { actor: user, requireVersion: false });
                to = 'kk';
            } else throw fail('Bu birinchi bosqich — orqaga qaytadigan joy yo‘q', 409);
            const LBL = { tas: 'Tasdiqlandi', reg: "Ro'yxatdan o'tdi", kk: "Ro'yxatdan o'tishi kerak", naqd: "Naqd · to'lov kutilmoqda" };
            if (!active) await client.query(`INSERT INTO study_group_events (group_id, student_id, kind, text, data, actor) VALUES ($1,$2,'enroll-step',$3,$4::jsonb,$5)`,
                [m.group_id, en.studentId, `${lead.name}: bosqich orqaga — «${LBL[to]}»${why ? ` (${why})` : ''}`, JSON.stringify({ step: 'back', to }), actorOf(user)]);
            await client.query('COMMIT');
            return { ok: true, stage: to };
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }

    async function activate(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Faollashtirishga ruxsat yo‘q', 403);
        const { leadId } = body;
        const date = isDate(body.date) ? body.date : groups.todayTashkent();
        if (!validId(leadId)) throw fail('Lid noto‘g‘ri');
        const client = await pool.connect();
        try {
            await client.query('BEGIN');
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['study-group-writes']);
            await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', ['linked-lead-cash']);
            const lead = await lockLead(client, leadId, user);
            const { en, m } = await liveMember(client, lead);
            const out = await activateInTx(client, { lead, en, m, user, date, upsertLeadWithClient });
            await client.query('COMMIT');
            return out;
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
    }

    // Guruhdan (⋮ → Faollashtirish): a'zolik bo'yicha lidni topib activate
    async function activateMember(memberId, user) {
        const { rows: [m] } = await pool.query(`SELECT data FROM study_group_members WHERE id = $1`, [memberId]);
        if (!m?.data?.fromLeadId) throw fail('Bu o‘quvchi lid orqali yozilmagan', 409);
        return activate({ leadId: m.data.fromLeadId }, user);
    }

    // Boshqa guruhga o'tkazish (kanvas S4d): mavjud o'tkazish amali + ustozlar va yangi guruh chatiga xabar
    async function transfer(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        const { leadId, toGroupId } = body;
        const date = isDate(body.date) ? body.date : groups.todayTashkent();
        if (!validId(leadId) || !validId(toGroupId)) throw fail('Guruhni tanlang');
        const client = await pool.connect();
        let en, m, lead;
        try {
            await client.query('BEGIN');
            lead = await lockLead(client, leadId, user);
            ({ en, m } = await liveMember(client, lead));
            await client.query('COMMIT');
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
        if (m.group_id === toGroupId) throw fail('O‘quvchi shu guruhda', 409);
        { const { rows: [tg] } = await pool.query('SELECT data FROM study_groups WHERE id = $1', [toGroupId]);
          if (tg?.data?.enrollLocked && !['admin', 'boshqaruvchi', 'boshliq'].includes(user.role)) throw fail('Bu guruhga hozir o‘quvchi qabul qilinmayapti — yetarli o‘quvchi bor. Boshqa vaqtni tanlang.', 423, 'GROUP_LOCKED'); }
        const { rows: [from] } = await pool.query('SELECT data FROM study_groups WHERE id = $1', [m.group_id]);
        const r = await groups.transferMember(m.group_id, m.id, { toGroupId, date, force: true }, actorOf(user));
        const { rows: [to] } = await pool.query('SELECT data FROM study_groups WHERE id = $1', [toGroupId]);
        const fromName = from?.data?.name || '', toName = to?.data?.name || '';
        const text = `↪ ${lead.name}: «${fromName}» → «${toName}» guruhiga o'tkazildi (${date}).`;
        salesCard(user, lead, en.studentId, `👤 ${hx(lead.name)} · 🏫 ${hx(fromName)}`, `↪ Guruh almashtirildi: «${hx(fromName)}» → «<b>${hx(toName)}</b>» (${date}dan)`);
        for (const tid of [...new Set([from?.data?.teacherId, to?.data?.teacherId].filter(Boolean))]) {
            try { const { rows } = await pool.query(`SELECT chat_id FROM bot_users WHERE active AND NOT blocked AND kind <> 'student' AND employee_id = $1 ORDER BY last_seen_at DESC LIMIT 1`, [tid]);
                if (rows[0]?.chat_id) await tgSend(rows[0].chat_id, text); } catch (e) { logger.warn('[enroll] transfer notify', e.code || e.message); }
        }
        try { if (to?.data?.telegramChatId) await tgSend(to.data.telegramChatId, `🎉 Guruhimizga yangi o'quvchi qo'shildi: ${lead.name}. Xush kelibsiz!`); } catch { /* */ }
        void en;
        return { ok: true, groupId: toGroupId, groupName: toName, memberId: r?.member?.id };
    }

    // Darsga yozish oynasi uchun guruhlar (batafsil): vaqt, xona, ustoz, o'tilgan darslar, oy, o'quvchilar va ularning menejerlari
    async function groupOptions(query = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        await groups.ensureStudyTables?.();
        const today = groups.todayTashkent();
        const [{ rows: gs }, settings, { rows: emps }] = await Promise.all([
            pool.query(`SELECT * FROM study_groups WHERE deleted_at IS NULL`),
            groups.getSettings ? groups.getSettings() : Promise.resolve({ rooms: [] }),
            pool.query(`SELECT id, name, avatar FROM hr_employees`).catch(() => ({ rows: [] })),
        ]);
        const empName = id => emps.find(e => e.id === id)?.name || '';
        const empAva = id => emps.find(e => e.id === id)?.avatar || '';
        const { rows: mem } = await pool.query(`SELECT m.group_id, m.data->>'temporary' AS temp, s.id, s.name, s.extra_data,
                COALESCE(sm.name, hm.name, '') AS manager, COALESCE(hm.avatar, '') AS manager_avatar
            FROM study_group_members m JOIN students s ON s.id = m.student_id
            LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' AND l.deleted_at IS NULL
            LEFT JOIN sales_managers sm ON sm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
            LEFT JOIN hr_employees hm ON hm.id = COALESCE(l.manager_id, NULLIF(s.extra_data->>'managerId', ''))
            WHERE m.status <> 'archived'`).catch(() => ({ rows: [] }));
        const toMin = t => Number(String(t).slice(0, 2)) * 60 + Number(String(t).slice(3, 5));
        const hhmm = m => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
        const out = [];
        for (const r of gs) {
            const g = groups.rowToGroup ? groups.rowToGroup(r) : { ...(r.data || {}), id: r.id };
            if (g.status === 'finished' || g.archived) continue;
            const room = (settings.rooms || []).find(x => x.id === g.roomId);
            const dur = Number(g.duration) || 90;
            let lessonsDone = 0;
            if (g.startDate && g.startDate <= today) {
                for (let mth = g.startDate.slice(0, 7); mth <= today.slice(0, 7);) {
                    lessonsDone += groups.lessonDates(g, mth).filter(d => d <= today).length;
                    const [y, mo] = mth.split('-').map(Number); mth = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
                }
            }
            const months = g.startDate && g.startDate <= today ? Math.max(0, Math.floor((Date.parse(today) - Date.parse(g.startDate)) / (30.44 * 864e5))) : 0;
            const ms = mem.filter(x => x.group_id === g.id);
            out.push({ id: g.id, name: g.name || '', level: g.level || '', status: g.status, salesLang: g.salesLang || '', days: g.days || '', weekdays: g.weekdays || [],
                timeStart: g.timeStart || '', timeEnd: g.timeStart ? hhmm(toMin(g.timeStart) + dur) : '', room: room?.name || '', capacity: room?.capacity || null,
                teacher: empName(g.teacherId), teacherAvatar: empAva(g.teacherId), startDate: g.startDate || '', locked: Boolean(g.enrollLocked),
                daysToStart: g.startDate && g.startDate > today ? Math.round((Date.parse(g.startDate) - Date.parse(today)) / 864e5) : null,
                lessonsDone, months, count: ms.length, tempCount: ms.filter(x => x.temp === 'true').length,
                members: ms.map(x => ({ name: x.name, manager: x.manager, managerAvatar: x.manager_avatar || '', avatar: (() => { try { return require('./studentAvatar').effectiveStudentAvatar(x.extra_data || {}, x.id, x.name) || ''; } catch { return ''; } })(), temporary: x.temp === 'true' })).sort((a, b) => String(a.name).localeCompare(String(b.name))) });
        }
        return { groups: out, today };
    }

    // 2026-12-20 (Abdulloh): sotuvchi davomatida «Kelmadi → O'qimaydigan bo'ldi»: vaqtinchalik o'quvchi guruhdan chiqadi,
    // lid «Muvaffaqiyatsiz sotuv»ga o'tadi (removeMemberInTx), izohga dars sanasi va sabab yoziladi.
    async function drop(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        const { leadId } = body;
        const date = isDate(body.date) ? body.date : groups.todayTashkent();
        if (!validId(leadId)) throw fail('Lid noto‘g‘ri');
        const reason = String(body.reason || '').trim().slice(0, 80);
        if (!DROP_REASONS.includes(reason) && !/^Boshqa: .{3,}/.test(reason)) throw fail('Sababni tanlang');
        const client = await pool.connect();
        let en, m, lead;
        try {
            await client.query('BEGIN');
            lead = await lockLead(client, leadId, user);
            ({ en, m } = await liveMember(client, lead));
            await client.query('COMMIT');
        } catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
        if (!m.data?.temporary || lead.extra_data?.activeStudentId) throw fail('Bu o‘quvchi faollashtirilgan — guruhdan chiqarishni admin qiladi', 409);
        const { rows: [g] } = await pool.query('SELECT data FROM study_groups WHERE id = $1', [m.group_id]);
        const gName = g?.data?.name || '';
        const MON = ['', 'yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
        const dm = d => `${Number(d.slice(8))}-${MON[Number(d.slice(5, 7))]}`;
        const start = m.start_date ? new Date(m.start_date).toISOString().slice(0, 10) : '';
        const note = `«${gName}» guruhiga darsga chaqirilgan${start ? ` (${dm(start)}dan)` : ''}, ${dm(date)} darsiga kelmadi — o'qimaydigan bo'ldi. Sabab: ${reason}`;
        await groups.removeMember(m.group_id, m.id, { reason: 'Boshqa', note, date }, actorOf(user));
        try {
            const { rows: [fresh] } = await pool.query('SELECT * FROM leads WHERE id = $1', [leadId]);
            let comments = []; try { comments = typeof fresh?.comments === 'string' ? JSON.parse(fresh.comments || '[]') : (fresh?.comments || []); } catch { comments = []; }
            await upsertLeadWithClient(pool, { id: leadId, cancelReason: reason, failedSaleReason: reason, comments: [...comments, { id: 'c' + Date.now(), type: 'failed-sale', text: `Muvaffaqiyatsiz sotuv (${dm(date)}): ${note}`, reason: note, author: (await require('./botLiveFeed').whoName(user?.id)) || actorOf(user), createdAt: new Date().toISOString() }] },
                fresh.language, { actor: user, requireVersion: false });
        } catch (e) { logger.warn('[enroll] drop comment', e.code || e.message); }
        salesCard(user, lead, en.studentId, `👤 ${hx(lead.name)} · 🏫 ${hx(gName)}`, `✕ O'qimaydigan bo'ldi · Sabab: <b>${hx(reason)}</b>\n➡️ Lid → Muvaffaqiyatsiz sotuv`);
        return { ok: true, groupName: gName };
    }

    // Sotuvchi natija belgisi (Keldi/Kelmadi → yoqdi, o'ylayapti, keyingi darsga keladi…): lid izohiga + botga
    async function note(body = {}, user) {
        if (!user) throw fail('Avtorizatsiya talab qilinadi', 401);
        if (!ENROLL_ROLES.has(user.role)) throw fail('Ruxsat yo‘q', 403);
        const { leadId } = body; const text = String(body.text || '').trim().slice(0, 300);
        if (!validId(leadId) || !text) throw fail('Ma’lumot to‘liq emas');
        const client = await pool.connect(); let lead;
        try { await client.query('BEGIN'); lead = await lockLead(client, leadId, user); await client.query('COMMIT'); }
        catch (e) { await client.query('ROLLBACK').catch(() => {}); throw e; } finally { client.release(); }
        let comments = []; try { comments = typeof lead.comments === 'string' ? JSON.parse(lead.comments || '[]') : (lead.comments || []); } catch { comments = []; }
        await upsertLeadWithClient(pool, { id: leadId, comments: [...comments, { id: 'c' + Date.now(), type: 'comment', text, author: (await require('./botLiveFeed').whoName(user?.id)) || actorOf(user), createdAt: new Date().toISOString() }] }, lead.language, { actor: user, requireVersion: false });
        const en = lead.extra_data?.enroll || {};
        salesCard(user, lead, en.studentId || leadId, `👤 ${hx(lead.name)}${en.groupName ? ` · 🏫 ${hx(en.groupName)}` : ''}`, `📝 ${hx(text)}`);
        return { ok: true };
    }
    function salesCard(user, lead, card, title, line) {
        try { require('./botLiveFeed').salesCard({ card: card || lead.id, managerId: lead.manager_id || '', actorUserId: user?.id || '', leadId: lead.id, title, line }); } catch (e) { logger.warn('[enroll] card', e.message); }
    }
    async function salesNotify(user, managerId, text, key) {
        try { await require('./botLiveFeed').salesAction(managerId || '', text, key, user?.id || ''); } catch (e) { logger.warn('[enroll] notify', e.code || e.message); }
    }

    return { enroll, register, confirm, stepBack, activate, activateMember, transfer, groupOptions, drop, note, DROP_REASONS };
}

module.exports = { createService, CATS, activateInTx, deactivateInTx, syncEnrollOnStatus };
