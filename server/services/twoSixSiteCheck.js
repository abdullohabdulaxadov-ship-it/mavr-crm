'use strict';
// 2+6 Face ID avtomat tekshiruvi (Abdulloh, 2026-12-19).
// Har dars boshlanganidan va tugaganidan 3 daqiqa keyin brauzer (Chrome, lc.2plus6.uz sessiyasi) bugungi
// «Tashrif» ro'yxatini shu endpointga yuboradi:
//  1) Face IDdan o'tganlar → CRM'da twosix_faceid (2+6 platforma) + guruh davomatida «keldi» (ikki ✓);
//  2) shu dars vaqtidagi o'tmaganlar → ogohlantirish: Sotuv bo'limi guruhi (menejer belgilanib),
//     Boshqaruv guruhi, menejerning o'ziga, ustozga va o'quvchining guruh chatiga.
// «Kelmadi» (absent) belgisi YOZILMAYDI — ota-onaga avtomat xabar ketmasin; faqat ogohlantirish.
// Xabarlar `notify.twoSixFaceAlerts` yoqilganda yuboriladi; dryRun — faqat hisobot.

const { pool } = require('../db');
const sg = require('./studyGroups');
const twoSix = require('./twoSix');
const tg = require('./telegramApi');
const ident = require('./botIdentity');
const rc = require('./botRequiredChats');
const { getBotSettings } = require('./botSettings');

const httpError = (status, message) => Object.assign(new Error(message), { status });
const esc = s => String(s ?? '').replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
const CAME = new Set(['success', 'no_checkout', 'checked_in']);
const NO_OUT = new Set(['checked_in', 'no_checkout']);
const SYSTEM_USER = { id: 'system-2plus6', role: 'admin', name: '2+6 Face ID (avto)' };
const ACTOR = '2+6 Face ID (avto)';

let schemaReady = null;
function initSchema() {
    if (!schemaReady) schemaReady = pool.query(`
        CREATE TABLE IF NOT EXISTS twosix_site_names (
            site_key TEXT PRIMARY KEY,
            site_name TEXT NOT NULL,
            student_id TEXT NOT NULL,
            source TEXT NOT NULL DEFAULT 'auto',
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS twosix_site_checks (
            id BIGSERIAL PRIMARY KEY,
            date DATE NOT NULL,
            slot TEXT NOT NULL,
            phase TEXT NOT NULL,
            dry_run BOOLEAN NOT NULL DEFAULT false,
            result JSONB NOT NULL DEFAULT '{}',
            created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );`).catch(err => { schemaReady = null; throw err; });
    return schemaReady;
}

// Ism kaliti: kichik harf, apostroflarsiz, x→h, q→k, dj→j, ikki qavat harflar bittaga; faqat familiya + ism
function looseKey(name) {
    const w = String(name || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').replace(/[^a-zа-яё0-9 ]/gi, ' ')
        .split(/\s+/).filter(Boolean).slice(0, 2)
        .map(x => x.replace(/dj/g, 'j').replace(/kh/g, 'h').replace(/x/g, 'h').replace(/q/g, 'k').replace(/yu/g, 'u').replace(/(.)\1+/g, '$1'));
    return w.join(' ');
}
const siteKey = name => String(name || '').toUpperCase().replace(/[ʻʼ'‘’`]/g, '').split(/\s+/).filter(Boolean).slice(0, 2).join(' ');
// Telegram'da bosib qo'ng'iroq qilsa bo'ladigan ko'rinish: +998XXXXXXXXX
const telOf = p => { const d = String(p || '').replace(/\D/g, ''); const n = d.length >= 12 && d.startsWith('998') ? d.slice(-12) : d.length >= 9 ? '998' + d.slice(-9) : ''; return n ? `+${n}` : ''; };
const hm = v => { const m = /^(\d{1,2}):(\d{2})/.exec(String(v || '')); return m ? `${m[1].padStart(2, '0')}:${m[2]}` : ''; };

// Faol ingliz/2+6 guruh a'zolari: o'quvchi → guruh(lar), menejer
async function loadPeople(date) {
    const { rows: groups } = await pool.query(`SELECT * FROM study_groups WHERE deleted_at IS NULL`);
    const gmap = new Map(groups.map(r => [r.id, sg.rowToGroup(r)]));
    const { rows: mem } = await pool.query(`SELECT m.group_id, m.student_id, s.name AS student_name, s.phone AS student_phone
        FROM study_group_members m JOIN students s ON s.id = m.student_id
        WHERE m.status = 'active' AND (m.start_date IS NULL OR m.start_date <= $1::date)`, [date]);
    const people = new Map();
    for (const m of mem) {
        const g = gmap.get(m.group_id);
        if (!g || g.status === 'archived') continue;
        const p = people.get(m.student_id) || { studentId: m.student_id, name: m.student_name || '', phone: m.student_phone || '', groups: [], managerId: '' };
        p.groups.push(g);
        people.set(m.student_id, p);
    }
    for (const x of await twoSix.faceStudents(pool, null).then(r => r.items).catch(() => [])) {
        const p = people.get(x.studentId);
        if (p && x.managerId) p.managerId = x.managerId;
    }
    // menejer: lid → students.extra_data.managerId
    const ids = [...people.keys()];
    if (ids.length) {
        const { rows } = await pool.query(`SELECT s.id, COALESCE(NULLIF(s.extra_data->>'managerId',''), NULLIF(l.manager_id,'')) AS mid
            FROM students s LEFT JOIN leads l ON l.id = s.extra_data->'leadRef'->>'id' WHERE s.id = ANY($1)`, [ids]);
        for (const r of rows) { const p = people.get(r.id); if (p && !p.managerId && r.mid) p.managerId = r.mid; }
    }
    return people;
}

async function resolveNames(siteRows, people) {
    await initSchema();
    const { rows: saved } = await pool.query('SELECT site_key, student_id FROM twosix_site_names');
    const savedMap = new Map(saved.map(r => [r.site_key, r.student_id]));
    const byLoose = new Map();
    for (const p of people.values()) {
        const k = looseKey(p.name);
        byLoose.set(k, byLoose.has(k) && byLoose.get(k) !== p.studentId ? null : p.studentId);
    }
    const out = new Map(), unmatched = [];
    for (const r of siteRows) {
        const key = siteKey(r.name);
        if (out.has(key)) continue;
        let sid = savedMap.get(key);
        if (!sid) {
            const hit = byLoose.get(looseKey(r.name));
            if (hit) {
                sid = hit;
                await pool.query(`INSERT INTO twosix_site_names (site_key, site_name, student_id, source) VALUES ($1,$2,$3,'auto')
                    ON CONFLICT (site_key) DO NOTHING`, [key, String(r.name).slice(0, 200), sid]);
            }
        }
        if (sid) out.set(key, sid); else unmatched.push(String(r.name));
    }
    return { map: out, unmatched };
}

// Qo'lda bog'lash: { map: { "SAYT ISMI": studentId } }
async function setNames(body = {}) {
    await initSchema();
    const map = body.map && typeof body.map === 'object' ? body.map : {};
    let n = 0;
    for (const [name, sid] of Object.entries(map).slice(0, 1000)) {
        if (!name || !sid) continue;
        await pool.query(`INSERT INTO twosix_site_names (site_key, site_name, student_id, source, updated_at) VALUES ($1,$2,$3,'manual',now())
            ON CONFLICT (site_key) DO UPDATE SET student_id = EXCLUDED.student_id, source = 'manual', updated_at = now()`,
        [siteKey(name), String(name).slice(0, 200), String(sid)]);
        n++;
    }
    return { ok: true, saved: n };
}

function groupFor(person, date, time) {
    const list = person.groups.filter(g => sg.isLessonDate(g, date));
    return list.find(g => hm(g.timeStart) === time) || list[0] || person.groups.find(g => hm(g.timeStart) === time) || person.groups[0] || null;
}

async function employeeNames(ids) {
    if (!ids.length) return new Map();
    const { rows } = await pool.query('SELECT id, name FROM hr_employees WHERE id = ANY($1)', [ids]).catch(() => ({ rows: [] }));
    return new Map(rows.map(r => [r.id, r.name || '']));
}

function mention(rcp, fallback) {
    return rcp?.telegram_id ? `<a href="tg://user?id=${Number(rcp.telegram_id)}">${esc(rcp.name || fallback)}</a>` : esc(fallback || '—');
}

async function check(user, body = {}) {
    const date = twoSix.parseDay(body.date) || sg.todayTashkent();
    const slot = hm(body.slot);
    const phase = body.phase === 'end' ? 'end' : 'start';
    if (!slot) throw httpError(400, "slot (dars vaqti, masalan 14:00) kerak");
    const dryRun = Boolean(body.dryRun);
    const rows = (Array.isArray(body.rows) ? body.rows : []).slice(0, 2000)
        .map(r => ({ name: String(r?.name || '').trim(), time: hm(r?.time), status: String(r?.status || '').trim(), checkIn: String(r?.checkIn || '') }))
        .filter(r => r.name);
    if (!rows.length && require('./holidays').isHoliday(date)) return { ok: true, holiday: true, dryRun, date, slot, phase, siteRows: 0, matched: 0, unmatched: [], came: 0, faceAdded: 0, presentAdded: 0, markErrors: [], missing: [], sent: 0 };
    if (!rows.length) throw httpError(400, "rows bo'sh");

    const people = await loadPeople(date);
    const { map, unmatched } = await resolveNames(rows, people);

    // 1) O'tganlar → Face ID + «keldi»
    const came = rows.filter(r => CAME.has(r.status));
    let faceAdded = 0, presentAdded = 0; const markErrors = [];
    for (const r of came) {
        const sid = map.get(siteKey(r.name)); if (!sid) continue;
        const person = people.get(sid); if (!person) continue;
        if (dryRun) continue;
        const res = await pool.query(`INSERT INTO twosix_faceid (student_id, date, source, reason, actor) VALUES ($1,$2::date,'platform','2+6 platforma',$3)
            ON CONFLICT (student_id, date) WHERE revoked_at IS NULL DO NOTHING`, [sid, date, ACTOR]);
        faceAdded += res.rowCount;
        const g = groupFor(person, date, r.time);
        if (!g || !sg.isLessonDate(g, date)) { markErrors.push({ name: person.name, reason: 'bugun guruhida dars kuni emas' }); continue; }
        const { rows: [prev] } = await pool.query('SELECT status FROM study_attendance WHERE group_id = $1 AND student_id = $2 AND date = $3', [g.id, sid, date]);
        if (prev?.status === 'present') continue;
        try { await sg.markAttendance(g.id, { studentId: sid, date, status: 'present' }, SYSTEM_USER, ACTOR); presentAdded++; }
        catch (err) { markErrors.push({ name: person.name, reason: err.message }); }
    }

    // 2) Shu dars vaqtidagi o'tmaganlar
    const inSlot = rows.filter(r => r.time === slot);
    const missing = [];
    const holiday = require('./holidays').isHoliday(date); // dam olish kuni — «o'tmadi» ogohlantirishlari yo'q
    for (const r of holiday ? [] : inSlot) {
        const sid = map.get(siteKey(r.name));
        const person = sid ? people.get(sid) : null;
        let kind = null;
        if (phase === 'start' && !CAME.has(r.status) && r.status !== 'absent_excused') kind = 'kirish';
        if (phase === 'end') kind = NO_OUT.has(r.status) ? 'chiqish' : (!CAME.has(r.status) && r.status !== 'absent_excused' ? 'kelmadi' : null);
        if (!kind) continue;
        const g = person ? groupFor(person, date, slot) : null;
        missing.push({ siteName: r.name, studentId: sid || '', name: person?.name || r.name, phone: person?.phone || '', kind, status: r.status,
            groupId: g?.id || '', groupName: g?.name || '', teacherId: g?.teacherId || '', chatId: g?.telegramChatId || '', managerId: person?.managerId || '' });
    }

    const result = { ok: true, dryRun, date, slot, phase, siteRows: rows.length, matched: map.size, unmatched,
        came: came.length, faceAdded, presentAdded, markErrors, missing: missing.map(m => ({ name: m.name, group: m.groupName, kind: m.kind, status: m.status })) };

    // 3) Ogohlantirishlar
    const settings = await getBotSettings();
    const enabled = Boolean(settings.notify?.twoSixFaceAlerts);
    result.alertsEnabled = enabled;
    const messages = missing.length ? await buildMessages(missing, { date, slot, phase, settings }) : [];
    result.preview = messages.map(m => ({ to: m.to, text: m.text }));
    if (!dryRun && enabled && messages.length) {
        const dedupe = `${date}:${slot}:${phase}`;
        let sent = 0, failed = 0;
        for (const m of messages) {
            if (!m.chatId) continue;
            if (!(await ident.rememberSent('2p6-face', `${dedupe}:${m.key}`, m.chatId))) continue;
            try { await tg.sendMessage(m.chatId, m.text); sent++; } catch (err) { failed++; console.error('[2+6 face] send', m.to, err.message); }
        }
        result.sent = sent; result.failed = failed;
    }
    if (!dryRun) await pool.query('INSERT INTO twosix_site_checks (date, slot, phase, dry_run, result) VALUES ($1,$2,$3,$4,$5)',
        [date, slot, phase, dryRun, JSON.stringify({ ...result, preview: undefined })]).catch(() => {});
    delete result.preview;
    result.preview = dryRun ? messages.map(m => ({ to: m.to, text: m.text })) : undefined;
    return result;
}

async function buildMessages(missing, { date, slot, phase, settings }) {
    const dd = `${date.slice(8, 10)}.${date.slice(5, 7)}`;
    const head = { kirish: '⚠️ Darsga KIRISHDA Face IDdan o\'tmadi', chiqish: '⚠️ Darsdan CHIQISHDA Face IDdan o\'tmadi', kelmadi: '❌ Darsga kelmadi (Face ID yo\'q)' };
    const tail = phase === 'start'
        ? 'Face ID dars boshlanganidan 10 daqiqa ichida qabul qilinadi — hoziroq bog\'laning.'
        : 'Chiqishda ham Face ID shart — aks holda dars 2+6 platformasida hisobga olinmaydi.';
    const kinds = phase === 'start' ? ['kirish'] : ['chiqish', 'kelmadi'];
    const ids = [...new Set(missing.flatMap(m => [m.managerId, m.teacherId]).filter(Boolean))];
    const names = await employeeNames(ids);
    const rcp = new Map();
    for (const id of ids) rcp.set(id, await ident.recipientByEmployeeId(id));
    const chats = await rc.resolvedChats().catch(() => []);
    const salesChat = settings.salesGroupChatId || (chats.find(c => c.key === 'sotuv') || {}).chatId;
    const bossChat = (chats.find(c => c.key === 'boshqaruv') || {}).chatId;
    // Xodimlarga: ism — guruh, tagida telefon (bosib qo'ng'iroq qilish uchun). Guruh chatiga telefon yozilmaydi.
    const line = m => `• ${esc(m.name)}${m.groupName ? ` — ${esc(m.groupName)}` : ''}${telOf(m.phone) ? `\n   📞 ${telOf(m.phone)}` : ''}`;
    const section = (list, by) => kinds.map(k => {
        const xs = list.filter(m => m.kind === k); if (!xs.length) return '';
        return `<b>${head[k]}</b> (${xs.length}):\n` + (by ? by(xs) : xs.map(line).join('\n'));
    }).filter(Boolean).join('\n\n');
    const byManager = xs => {
        const g = new Map();
        for (const m of xs) { const k = m.managerId || ''; if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
        return [...g.entries()].map(([mid, l]) => `${mid ? mention(rcp.get(mid), names.get(mid) || 'Menejer') : 'Menejeri aniqlanmagan'}:\n${l.map(line).join('\n')}`).join('\n');
    };
    const title = `📸 <b>2+6 Face ID — ${dd}, ${slot} darsi</b> (${phase === 'start' ? 'kirish' : 'chiqish'} tekshiruvi)`;
    const out = [];
    if (salesChat) out.push({ to: "Sotuv bo'limi", key: 'sotuv', chatId: salesChat, text: `${title}\n\n${section(missing, byManager)}\n\n${tail}` });
    if (bossChat) out.push({ to: 'Boshqaruv', key: 'boshqaruv', chatId: bossChat, text: `${title}\n\n${section(missing, byManager)}` });
    const group = (field, label) => {
        const g = new Map();
        for (const m of missing) { const k = m[field]; if (!k) continue; if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
        return g;
    };
    for (const [mid, list] of group('managerId')) {
        const r = rcp.get(mid);
        out.push({ to: `Menejer: ${names.get(mid) || mid}`, key: `m:${mid}`, chatId: r?.chat_id || '', text: `${title}\n\nSizning o'quvchilaringiz:\n\n${section(list)}\n\n${tail}` });
    }
    for (const [tid, list] of group('teacherId')) {
        const r = rcp.get(tid);
        out.push({ to: `Ustoz: ${names.get(tid) || tid}`, key: `t:${tid}`, chatId: r?.chat_id || '', text: `${title}\n\nGuruhingizdagi o'quvchilar:\n\n${section(list)}\n\nIltimos, o'quvchilarga Face IDdan o'tishni eslating.` });
    }
    for (const [gid, all] of group('groupId')) {
        // Guruh chatiga: boshida — kirmaganlar; oxirida — faqat chiqishda o'tmaganlar (kelmaganlar guruhga yozilmaydi)
        const list = all.filter(m => (phase === 'start' ? m.kind === 'kirish' : m.kind === 'chiqish'));
        if (!list.length) continue;
        const chatId = list[0].chatId ? rc.canonChatId(list[0].chatId) : '';
        const who = list.map(m => `• ${esc(m.name)}`).join('\n');
        const txt = phase === 'start'
            ? `📸 <b>Face ID eslatma — ${slot} darsi</b>\n\nQuyidagi o'quvchilar hali Face IDdan o'tmadi:\n${who}\n\nDarsga kirishda Face IDdan o'ting — 10 daqiqadan keyin qabul qilinmaydi va dars hisobga olinmaydi.`
            : `📸 <b>Face ID eslatma — ${slot} darsi</b>\n\nQuyidagi o'quvchilar darsdan chiqishda Face IDdan o'tmadi:\n${who}\n\nChiqishda ham Face IDdan o'tish shart — 10 daqiqa ichida o'ting.`;
        out.push({ to: `Guruh chati: ${list[0].groupName}`, key: `g:${gid}`, chatId, text: txt });
    }
    // O'quvchining o'ziga (botga ulangan bo'lsa)
    for (const m of missing) {
        if (!m.studentId) continue;
        if (phase === 'end' && m.kind !== 'chiqish') continue;
        const r = await ident.recipientByStudentId(m.studentId);
        if (!r?.chat_id) continue;
        const first = String(m.name || '').split(/\s+/)[1] || m.name;
        const txt = phase === 'start'
            ? `📸 <b>${esc(first)}, Face ID eslatma!</b>\n\nBugungi ${slot} darsiga kirishda hali Face IDdan o'tmadingiz. Face ID dars boshlanganidan 10 daqiqa ichida qabul qilinadi — hoziroq o'ting, aks holda dars 2+6 platformasida hisobga olinmaydi.`
            : `📸 <b>${esc(first)}, Face ID eslatma!</b>\n\n${slot} darsidan chiqishda Face IDdan o'tmadingiz. Chiqishda ham Face ID shart — 10 daqiqa ichida o'ting, aks holda dars hisobga olinmaydi.`;
        out.push({ to: `O'quvchi: ${m.name}`, key: `s:${m.studentId}`, chatId: r.chat_id, text: txt });
    }
    return out;
}

async function recent(limit = 20) {
    await initSchema();
    const { rows } = await pool.query(`SELECT id, date::text AS date, slot, phase, dry_run, result, created_at FROM twosix_site_checks ORDER BY id DESC LIMIT $1`, [Math.min(100, Math.max(1, Number(limit) || 20))]);
    return { items: rows.map(r => ({ id: r.id, date: r.date, slot: r.slot, phase: r.phase, at: r.created_at, matched: r.result?.matched, unmatched: r.result?.unmatched, faceAdded: r.result?.faceAdded, presentAdded: r.result?.presentAdded, missing: (r.result?.missing || []).length, sent: r.result?.sent })) };
}

module.exports = { check, setNames, recent, looseKey, siteKey, initSchema };
