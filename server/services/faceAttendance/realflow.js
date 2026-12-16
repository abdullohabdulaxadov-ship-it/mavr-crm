'use strict';
// Face ID davomat — real hayot holatlari (2026-12-07, direktor talabi).
//   Kunlik holat (bosh sahifa kartasi), so'rovlar (erta / ish boshlandi / safar har soat / ish tugadi),
//   ish safari (sotuv/ROP), «javob so'raganman», «ruxsatsiz kelmadim», «hali ishdaman», rahbariyat ro'yxati.
// So'rovlar faqat FACE_LOCK_ENABLED=1 bo'lsa beriladi; bosh sahifa holati (card) har doim ishlaydi.
// Saqlash: face_att_flows (har bir javob/holat) + face_att_flow_audit (rahbariyat amallari jurnali).

const { randomUUID } = require('crypto');
const fa = require('./index');
const rules = require('./rules');
const t = require('./time');

const KINDS = ['early_outside', 'trip', 'trip_check', 'trip_return', 'leave_claimed', 'absent_unexcused', 'after_hours_working'];
const ASK_EVERY = { early: 30, after: 30, trip: 60 };     // daqiqa — qayta so'rash chastotasi (server hisoblaydi)
const TRIP_RADIUS_M = 300;
const TRIP_ROLES = new Set(['rop', 'sotuv']);              // roleMenu.roleKeyOf: rop, sales_manager → sotuv
const LOCK_FREE = new Set(['admin', 'boshqaruvchi']);
const REVIEW_ROLES = new Set(['admin', 'boshqaruvchi', 'hr']);
const MAX_SCENE_BYTES = 2 * 1024 * 1024;
const PRAISE = [
    'Barakalla! Ish vaqtidan tashqari ham ishingiz haqida qayg‘urishingiz tahsinga loyiq. Bundan xursandmiz',
    'Rahmat! Ishga bo‘lgan mas’uliyatingiz bizni quvontiradi. Kuningiz xayrli o‘tsin',
    'Ajoyib! Erta tongdan ishni o‘ylashingiz — haqiqiy jamoa a’zosining belgisi',
    'Zo‘r! Siz kabi g‘amxo‘r xodimlar bilan Mavr yanada kuchli. Rahmat',
    'Qoyil! Ish vaqtidan oldin ham xabardor bo‘lib turishingiz tahsinga loyiq',
    'Barakalla! Bu e’tiboringiz o‘quvchilarimiz uchun ham katta yordam. Xursandmiz',
    'Rahmat sizga! Ishingizga bunday yondashuv har doim qadrlanadi',
];

const SCHEMA = `
ALTER TABLE face_att_photos DROP CONSTRAINT IF EXISTS face_att_photos_purpose_check;
ALTER TABLE face_att_photos ADD CONSTRAINT face_att_photos_purpose_check CHECK (purpose IN ('enroll','check','trip'));
CREATE TABLE IF NOT EXISTS face_att_flows (
 id TEXT PRIMARY KEY, employee_id TEXT NOT NULL, local_date DATE NOT NULL, kind TEXT NOT NULL,
 at TIMESTAMPTZ NOT NULL DEFAULT NOW(), clock TEXT NOT NULL DEFAULT '',
 lat DOUBLE PRECISION, lng DOUBLE PRECISION, accuracy INTEGER, distance_m INTEGER,
 photo_id TEXT, face_photo_id TEXT, note TEXT NOT NULL DEFAULT '', mark_id TEXT, praise INTEGER,
 review_state TEXT NOT NULL DEFAULT 'auto', reviewed_by TEXT NOT NULL DEFAULT '', reviewed_at TIMESTAMPTZ, review_note TEXT NOT NULL DEFAULT ''
);
CREATE INDEX IF NOT EXISTS face_att_flows_emp_date ON face_att_flows(employee_id, local_date, at);
CREATE INDEX IF NOT EXISTS face_att_flows_date ON face_att_flows(local_date, kind);
CREATE TABLE IF NOT EXISTS face_att_flow_audit (
 id TEXT PRIMARY KEY, flow_id TEXT NOT NULL, action TEXT NOT NULL, by_user TEXT NOT NULL DEFAULT '',
 detail JSONB NOT NULL DEFAULT '{}'::jsonb, at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS face_att_flow_audit_flow ON face_att_flow_audit(flow_id, at);
`;
let schemaReady = null;
function initSchema(pool) { if (!schemaReady) schemaReady = pool.query(SCHEMA).catch(e => { schemaReady = null; throw e; }); return schemaReady; }

const err = (status, msg, code) => fa.error(status, msg, code);
const roleKey = user => require('../../../js/roleMenu').roleKeyOf(user);
const enabled = () => process.env.FACE_LOCK_ENABLED === '1';
const canTrip = user => TRIP_ROLES.has(roleKey(user));
const canReview = user => REVIEW_ROLES.has(roleKey(user)) && user?.realRole !== 'administrator';

function cleanText(v, max) { return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max); }
function gps(loc) {
    const lat = Number(loc?.lat), lng = Number(loc?.lng), acc = Number(loc?.accuracy);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180 || (lat === 0 && lng === 0)) return null;
    return { lat, lng, accuracy: Number.isFinite(acc) && acc > 0 ? Math.round(Math.min(acc, 99999)) : null };
}
// Atrof rasmi: JPEG yoki PNG data URL, ≤2 MB, sehrli baytlar tekshiriladi
function scenePhoto(dataUrl) {
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(dataUrl || ''));
    if (!m) throw err(400, 'Atrof rasmini oling (orqa kamera)', 'scene_required');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length < 100 || buf.length > MAX_SCENE_BYTES) throw err(400, 'Rasm hajmi noto‘g‘ri');
    const jpeg = buf[0] === 0xff && buf[1] === 0xd8, isPng = buf.slice(1, 4).toString() === 'PNG';
    if (!(jpeg || isPng)) throw err(400, 'Rasm formati noto‘g‘ri');
    return { buf, mime: jpeg ? 'image/jpeg' : 'image/png' };
}

async function flowsOf(db, employeeId, date) {
    return (await db.query(`SELECT * FROM face_att_flows WHERE employee_id=$1 AND local_date=$2 ORDER BY at, id`, [employeeId, date])).rows;
}
async function addFlow(db, emp, kind, now, extra = {}) {
    if (!KINDS.includes(kind)) throw err(400, 'Noto‘g‘ri holat');
    const id = randomUUID();
    await db.query(`INSERT INTO face_att_flows(id,employee_id,local_date,kind,at,clock,lat,lng,accuracy,distance_m,photo_id,face_photo_id,note,mark_id,praise)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [id, emp.id, t.tashkentDate(now), kind, now, t.tashkentClock(now), extra.lat ?? null, extra.lng ?? null, extra.accuracy ?? null,
        extra.distance ?? null, extra.photoId || null, extra.facePhotoId || null, extra.note || '', extra.markId || null, extra.praise ?? null]);
    fa.bus.emit('event', { type: 'flow', employeeId: emp.id, kind });
    return id;
}
const minutesSince = (at, now) => (now.getTime() - new Date(at).getTime()) / 60000;
const lastOf = (flows, kinds) => [...flows].reverse().find(f => kinds.includes(f.kind)) || null;

// Kunning hisobi (grafik, smenalar, kechikish) — attendanceCalc.summarizeDay orqali, `now` bilan
async function daySummary(employeeId, now) {
    const aq = require('../attendanceQuery');
    const calc = require('../attendanceCalc');
    const { settings, staff, dataSince } = await aq.loadContext();
    const s = staff.find(x => x.id === String(employeeId));
    if (!s) return null;
    const date = t.tashkentDate(now);
    const marks = await aq.loadMarks(date, date, [s.trackId]);
    return calc.summarizeDay({ date, marks, schedule: s.schedule, leaves: s.leaves, today: date, nowMinutes: t.tashkentMinutes(now),
        dedupeSeconds: settings.dedupeSeconds, dataSince });
}

function tripState(flows, sm) {
    const trip = lastOf(flows, ['trip']);
    if (!trip) return null;
    const ret = lastOf(flows, ['trip_return']);
    if (ret && new Date(ret.at) >= new Date(trip.at)) return null;
    if (sm?.lastOut) return null;
    return trip;
}

// Holat: bosh sahifa kartasi + (yoqilgan bo'lsa) so'rov
async function status(pool, user, now = new Date()) {
    await initSchema(pool);
    const emp = await fa.employeeOf(pool, user);
    if (!emp) return { linked: false, card: { tone: 'muted', title: 'Akkaunt HR xodimiga biriktirilmagan', sub: 'Rahbariyat bilan bog‘laning' }, ask: null, lock: false };
    const [sm, flows] = await Promise.all([daySummary(emp.id, now), flowsOf(pool, emp.id, t.tashkentDate(now))]);
    const nowMin = t.tashkentMinutes(now);
    const sch = sm?.schedule || {};
    const st = t.parseClock(sch.start), en = t.parseClock(sch.end);
    const off = !sm || sm.isDayOff || sm.onLeave || st == null;
    const phase = off ? 'off' : nowMin < st ? 'before' : (en != null && nowMin >= en) ? 'after' : 'work';
    const trip = tripState(flows, sm);
    const claim = lastOf(flows, ['leave_claimed', 'absent_unexcused']);
    const lastMark = sm?.marks?.slice(-1)[0] || null;
    const inside = lastMark && lastMark.status !== 'out';
    const schedText = st != null ? `${sch.start}–${sch.end}` : '';
    // Rahbar qarori (2026-12-07): «Javob so'raganman» faqat bugunga OLDINDAN tasdiqlangan ruxsat bo'lsa
    const permitToday = await require('../ruxsat').hasApprovedAbsent(pool, emp.id, t.tashkentDate(now));

    let card;
    if (sm?.lastOut && !inside) card = { tone: 'muted', title: `Ish kuni yakunlandi (Ketdim ${sm.lastOut})`, sub: schedText ? `Grafik ${schedText}` : '' };
    else if (trip) card = { tone: 'vio', title: `Ish safarida · ${trip.note}`, sub: `Keldim ${sm?.firstIn || trip.clock} · safar` };
    else if (sm?.firstIn && sm.lateMinutes > 0) card = { tone: 'warn', title: `Bugun kechikdingiz (${sm.lateMinutes} daq)`, sub: `Keldim ${sm.firstIn}${schedText ? ` · grafik ${schedText}` : ''}` };
    else if (sm?.firstIn) card = { tone: 'ok', title: 'Siz hozir ishdasiz — hammasi joyida ✓', sub: `Keldim ${sm.firstIn}${schedText ? ` · grafik ${schedText}` : ''}` };
    else if (off) card = { tone: 'muted', title: sm?.onLeave ? (permitToday ? 'Bugun ruxsatdasiz' : 'Bugun ta’tildasiz') : 'Bugun dam olish kuni', sub: '' };
    else if (claim?.kind === 'leave_claimed') card = { tone: 'brand', title: claim.review_state === 'approved' ? 'Bugun javob olingan' : 'Javob so‘ragansiz — rahbariyat ko‘rib chiqadi', sub: `Qayd ${claim.clock}` };
    else if (claim) card = { tone: 'bad', title: 'Bugun ishda emassiz (ruxsatsiz)', sub: `Qayd ${claim.clock}` };
    else if (phase === 'before') card = { tone: 'brand', title: `Ish ${sch.start} da boshlanadi`, sub: `Hozir ${t.tashkentClock(now)}` };
    else card = { tone: 'bad', title: 'Siz hali ishda emassiz — Face ID’dan o‘ting', sub: `Ish vaqti ${sch.start} da boshlandi` };

    let ask = null;
    const exempt = LOCK_FREE.has(roleKey(user)) || require('../faceTempExempt').isTempExemptName(user?.name) || require('../faceTempExempt').isTempExemptName(emp?.name);
    if (enabled() && !exempt && !off) {
        const since = kinds => { const f = lastOf(flows, kinds); return f ? minutesSince(f.at, now) : Infinity; };
        if (!sm.firstIn && !claim) {
            if (phase === 'before') { if (since(['early_outside']) >= ASK_EVERY.early) ask = since(['early_outside']) === Infinity ? 'early' : 'early_again'; }
            else if (phase === 'work') ask = 'start';
            else if (phase === 'after') ask = null;
        } else if (trip && phase !== 'after') {
            if (since(['trip', 'trip_check']) >= ASK_EVERY.trip) ask = 'trip_check';
        } else if (phase === 'after' && inside) {
            if (since(['after_hours_working']) >= ASK_EVERY.after) ask = since(['after_hours_working']) === Infinity ? 'after' : 'after_again';
        }
    }
    return {
        linked: true, enabled: enabled(), exempt, phase, date: t.tashkentDate(now), now: t.tashkentClock(now),
        schedule: st != null ? { start: sch.start, end: sch.end } : null,
        in: sm?.firstIn || '', out: sm?.lastOut || '', lateMinutes: sm?.lateMinutes || 0,
        lunch: lastMark?.status === 'break',
        trip: trip ? { note: trip.note, at: trip.clock, lat: trip.lat, lng: trip.lng } : null,
        claim: claim ? { kind: claim.kind, state: claim.review_state, at: claim.clock } : null,
        card, ask, lock: ask === 'start', canTrip: canTrip(user), permitToday,
    };
}

// ── Xodim javoblari ─────────────────────────────────────────────────────────
async function notifyManagers(text) {
    const dry = process.env.FACE_FLOW_BOT_DRYRUN === '1' || process.env.STUDENT_APP_BOT_DRYRUN === '1' || !String(process.env.TELEGRAM_BOT_TOKEN || '').trim();
    if (dry) { notifyManagers.dryLog.push(text); if (notifyManagers.dryLog.length > 100) notifyManagers.dryLog.shift(); return { sent: 0, dry: true }; }
    try {
        const list = await require('../botIdentity').recipientsByRole(['admin', 'boshqaruvchi', 'hr']);
        const tg = require('../telegramApi');
        let sent = 0;
        for (const u of list) { if (u.chat_id || u.telegram_id) { await tg.sendMessage(u.chat_id || u.telegram_id, text).then(() => sent++, () => {}); } }
        return { sent };
    } catch (e) { console.error('[face-flow] bot:', e.message); return { sent: 0 }; }
}
notifyManagers.dryLog = [];
const escHtml = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mapUrl = (lat, lng) => (Number.isFinite(lat) && Number.isFinite(lng) ? `https://maps.google.com/?q=${lat.toFixed(6)},${lng.toFixed(6)}` : '');

async function faceOrFail(pool, analyzer, emp, body, now) {
    if (analyzer.hasCapacity && !analyzer.hasCapacity(2)) throw err(503, 'Hozir tekshiruv navbati band. Bir necha soniyadan keyin qayta urinib ko‘ring');
    const v = await fa.verifyFaceOnly(pool, analyzer, emp, body, now);
    if (v.reason) return { fail: { ok: false, reason: v.reason, message: rules.reasonText(v.reason) } };
    const png = require('./png');
    const facePhotoId = await fa.savePhoto(pool, emp.id, 'check', png.encodePng(png.halve(v.front.img)));
    return { v, facePhotoId };
}

async function action(pool, analyzer, user, body, meta = {}) {
    await initSchema(pool);
    const emp = await fa.requireEmployee(pool, user);
    const act = String(body?.action || '');
    if (!['early_outside', 'after_working', 'absent_unexcused', 'leave_claimed', 'trip', 'trip_still', 'trip_return'].includes(act)) throw err(400, 'Noto‘g‘ri amal');
    return fa.withLock('flow:' + emp.id, () => actionLocked(pool, analyzer, user, emp, act, body, meta));
}

async function actionLocked(pool, analyzer, user, emp, act, body, meta) {
    const now = meta.now || new Date();
    const date = t.tashkentDate(now);
    const st = await status(pool, user, now);
    const flows = await flowsOf(pool, emp.id, date);
    const count = flows.length;
    if (count >= 60) throw err(429, 'Bugungi javoblar soni tugadi. Rahbariyat bilan bog‘laning');
    if (st.phase === 'off' && act !== 'after_working' && !(act === 'leave_claimed' && st.permitToday)) throw err(409, 'Bugun dam olish kuni', 'day_off');

    if (act === 'early_outside') {
        if (st.in) throw err(409, 'Siz allaqachon «Keldim» belgilagansiz', 'wrong_order');
        const n = flows.filter(f => f.kind === 'early_outside').length;
        const prev = await pool.query(`SELECT COUNT(*)::int AS n FROM face_att_flows WHERE employee_id=$1 AND kind='early_outside'`, [emp.id]);
        const praise = (prev.rows[0].n + n) % PRAISE.length;
        await addFlow(pool, emp, 'early_outside', now, { praise });
        return { ok: true, praise: PRAISE[praise], again: ASK_EVERY.early };
    }
    if (act === 'after_working') {
        if (!st.in || st.out) throw err(409, 'Hozir bu javob kerak emas', 'wrong_order');
        await addFlow(pool, emp, 'after_hours_working', now);
        return { ok: true, message: 'Yaxshi! 30 daqiqadan keyin yana so‘raymiz.', again: ASK_EVERY.after };
    }
    if (act === 'absent_unexcused') {
        if (st.in) throw err(409, 'Siz allaqachon «Keldim» belgilagansiz', 'wrong_order');
        if (st.claim) throw err(409, 'Bugungi holat allaqachon qayd etilgan', 'already');
        const id = await addFlow(pool, emp, 'absent_unexcused', now);
        await notifyManagers(`⚠️ <b>${escHtml(emp.name)}</b> bugun ishda emas — ruxsatsiz (${t.tashkentClock(now)}).`);
        return { ok: true, id, message: 'Holat qayd etildi. Kun oxirida rahbariyat ko‘rib chiqadi — ruxsat bo‘lmasa 100 000 so‘m jarima.' };
    }
    if (act === 'leave_claimed') {
        if (st.in) throw err(409, 'Siz allaqachon «Keldim» belgilagansiz', 'wrong_order');
        if (st.claim) throw err(409, 'Bugungi holat allaqachon qayd etilgan', 'already');
        if (!st.permitToday) throw err(409, 'Bugunga oldindan tasdiqlangan ruxsat yo‘q — «Ruxsatsiz kelmadim» ni tanlang', 'no_permit');
        const loc = gps(body?.location);
        if (!loc) throw err(400, rules.reasonText('no_location'), 'no_location');
        const r = await faceOrFail(pool, analyzer, emp, body, now);
        if (r.fail) return r.fail;
        const note = cleanText(body?.note, 300);
        const id = await addFlow(pool, emp, 'leave_claimed', now, { ...loc, facePhotoId: r.facePhotoId, note });
        await notifyManagers(`📝 <b>${escHtml(emp.name)}</b> javob so‘raganini aytdi (${t.tashkentClock(now)}).${note ? `\nIzoh: ${escHtml(note)}` : ''}\nJoylashuv: ${mapUrl(loc.lat, loc.lng)}\nCRM → HR → Davomat → «Tashqarida» bo‘limida tasdiqlang yoki rad eting.`);
        return { ok: true, id, message: 'Yaxshi, rahbariyatni ogohlantiramiz. Ruxsat berilgan bo‘lsa, jarima yozilmaydi' };
    }
    // Safar amallari — faqat sotuv menejeri va ROP
    if (!canTrip(user)) throw err(403, 'Ish safari faqat sotuv menejeri va ROP uchun', 'trip_forbidden');
    const loc = gps(body?.location);
    if (!loc) throw err(400, rules.reasonText('no_location'), 'no_location');

    if (act === 'trip_still') {
        const trip = tripState(flows, { lastOut: st.out });
        if (!trip) throw err(409, 'Faol ish safari yo‘q', 'no_trip');
        const distance = Number.isFinite(trip.lat) ? Math.round(rules.haversineMeters(trip, loc)) : Infinity;
        if (distance <= TRIP_RADIUS_M) {
            await addFlow(pool, emp, 'trip_check', now, { ...loc, distance, note: trip.note });
            return { ok: true, same: true, distance, message: 'Yaxshi, tushunarli' };
        }
        return { ok: true, same: false, distance: Number.isFinite(distance) ? distance : null, message: 'Boshqa joyga bordingiz shekilli — yangi joy uchun Face ID, izoh va atrof rasmi kerak' };
    }
    if (act === 'trip_return') {
        const settings = await fa.getSettings(pool);
        const g = rules.checkLocation(settings, loc);
        if (!g.ok && !rules.ipAllowed(meta.ip, settings.officeIps)) return { ok: false, reason: g.reason, message: rules.reasonText(g.reason), distance: g.distance };
        const r = await faceOrFail(pool, analyzer, emp, body, now);
        if (r.fail) return r.fail;
        await addFlow(pool, emp, 'trip_return', now, { ...loc, distance: g.distance, facePhotoId: r.facePhotoId });
        return { ok: true, message: 'Ofisga xush kelibsiz!' };
    }
    // act === 'trip': Face (bino tekshiruvisiz) + izoh + atrof rasmi + GPS → avtomatik Keldim (source 'trip')
    const note = cleanText(body?.note, 300);
    if (note.length < 3) throw err(400, 'Izoh yozing: qaysi maktab/kollej/universitet, qayerdasiz?', 'note_required');
    const scene = scenePhoto(body?.scene);
    if (st.out) throw err(409, 'Bugungi ish kuni yakunlangan', 'wrong_order');
    const r = await faceOrFail(pool, analyzer, emp, body, now);
    if (r.fail) return r.fail;
    const photoId = randomUUID();
    await pool.query('INSERT INTO face_att_photos(id,employee_id,purpose,mime,data) VALUES($1,$2,$3,$4,$5)', [photoId, emp.id, 'trip', scene.mime, scene.buf]);
    let markId = null;
    const last = await fa.lastOkMark(pool, emp.id, date);
    if (!last || last.status === 'out') {
        markId = randomUUID();
        const v = r.v;
        await pool.query(`INSERT INTO face_att_marks(id,employee_id,local_date,datetime,status,ok,reason,lat,lng,accuracy,location_method,
            face_distance,yaw_delta,descriptor,frame_hash,photo_id,source,note,created_by,ip,user_agent,verified_at)
            VALUES($1,$2,$3,$4,'in',TRUE,'',$5,$6,$7,'gps',$8,$9,$10,$11,$12,'trip',$13,$14,$15,$16,$4)`,
        [markId, emp.id, date, fa.tashkentDatetime(now), loc.lat, loc.lng, loc.accuracy, v.faceDistance, v.yawDelta,
            v.descriptor ? JSON.stringify(v.descriptor) : null, v.frameHash, r.facePhotoId, note, String(user.id || ''),
            String(meta.ip || '').slice(0, 64), String(meta.userAgent || '').slice(0, 300)]);
        fa.bus.emit('event', { type: 'mark', employeeId: emp.id, kind: 'in', date });
    } else if (last.status === 'break') throw err(409, 'Avval tushlikdan qayting', 'wrong_order');
    const id = await addFlow(pool, emp, 'trip', now, { ...loc, photoId, facePhotoId: r.facePhotoId, note, markId });
    await notifyManagers(`🚗 <b>${escHtml(emp.name)}</b> ish safarida (${t.tashkentClock(now)}): ${escHtml(note)}\nJoylashuv: ${mapUrl(loc.lat, loc.lng)}`);
    return { ok: true, id, kind: 'in', label: 'Keldim', clock: t.tashkentClock(now), marked: Boolean(markId), message: markId ? 'Ish safarida — Keldim belgilandi' : 'Yangi joy qayd etildi' };
}

// ── Rahbariyat ──────────────────────────────────────────────────────────────
function requireReview(user) { if (!canReview(user)) throw err(403, 'Faqat admin, boshqaruvchi yoki HR'); }

async function outsideList(pool, user, date) {
    requireReview(user);
    await initSchema(pool);
    const day = t.isDate(date) ? date : t.tashkentDate(new Date());
    const rows = (await pool.query(`SELECT f.*, he.name, he.role, to_char(f.local_date,'YYYY-MM-DD') AS day,
        (SELECT datetime FROM face_att_marks m WHERE m.id=f.mark_id AND m.ok) AS mark_time
        FROM face_att_flows f LEFT JOIN hr_employees he ON he.id=f.employee_id
        WHERE f.local_date=$1 AND f.kind IN ('trip','trip_check','trip_return','leave_claimed','absent_unexcused') ORDER BY f.at`, [day])).rows;
    const audit = rows.length ? (await pool.query(`SELECT flow_id,action,by_user,detail,at FROM face_att_flow_audit WHERE flow_id = ANY($1::text[]) ORDER BY at`, [rows.map(r => r.id)])).rows : [];
    return rows.map(r => ({
        id: r.id, employeeId: r.employee_id, name: r.name || r.employee_id, role: r.role || '', kind: r.kind, date: r.day, time: r.clock,
        note: r.note, photoUrl: r.photo_id ? `/api/face-attendance/photos/${r.photo_id}` : '', faceUrl: r.face_photo_id ? `/api/face-attendance/photos/${r.face_photo_id}` : '',
        map: mapUrl(r.lat, r.lng), lat: r.lat, lng: r.lng, accuracy: r.accuracy, distance: r.distance_m,
        markId: r.mark_id, markTime: r.mark_time ? String(r.mark_time).slice(11, 16) : '',
        state: r.review_state, reviewedBy: r.reviewed_by, reviewNote: r.review_note,
        audit: audit.filter(a => a.flow_id === r.id).map(a => ({ action: a.action, by: a.by_user, at: a.at, detail: a.detail })),
    }));
}

// body: { action: approve|reject|penalty|retime, note, amount, time }
async function review(pool, user, id, body) {
    requireReview(user);
    await initSchema(pool);
    const act = String(body?.action || '');
    if (!['approve', 'reject', 'penalty', 'retime'].includes(act)) throw err(400, 'Noto‘g‘ri amal');
    const note = cleanText(body?.note, 300);
    const f = (await pool.query(`SELECT *, to_char(local_date,'YYYY-MM-DD') AS day FROM face_att_flows WHERE id=$1`, [String(id)])).rows[0];
    if (!f) throw err(404, 'Yozuv topilmadi');
    const by = String(user.email || user.id || '');
    const detail = { note };
    if (act === 'approve') {
        await pool.query(`UPDATE face_att_flows SET review_state='approved',reviewed_by=$2,reviewed_at=NOW(),review_note=$3 WHERE id=$1`, [f.id, by, note]);
    } else if (act === 'reject') {
        // Safar: Keldim belgisi o'chiriladi (kun «kelmadi»ga aylanadi); javob so'rash: rad — kelmadi
        if (f.mark_id) {
            await pool.query(`UPDATE face_att_marks SET ok=FALSE, reason=$2 WHERE id=$1 AND ok`, [f.mark_id, `bekor qilindi: ${by}${note ? ` — ${note}` : ''}`.slice(0, 300)]);
            fa.bus.emit('event', { type: 'mark', employeeId: f.employee_id, kind: 'in', date: f.day });
        }
        await pool.query(`UPDATE face_att_flows SET review_state='rejected',reviewed_by=$2,reviewed_at=NOW(),review_note=$3 WHERE id=$1`, [f.id, by, note]);
    } else if (act === 'penalty') {
        const amount = Math.round(Number(body?.amount));
        if (!Number.isFinite(amount) || amount < 1000 || amount > 10000000) throw err(400, 'Jarima summasi noto‘g‘ri');
        const p = await require('../penalties').addManualPenalty({ employeeId: f.employee_id, date: f.day, amount,
            reason: f.kind === 'trip' ? 'Ish tartibini buzdi' : 'Sababsiz kelmadi', note: note || `Face ID: ${f.kind}` }, by);
        detail.amount = amount; detail.penaltyId = p?.id;
        await pool.query(`UPDATE face_att_flows SET review_state='penalized',reviewed_by=$2,reviewed_at=NOW(),review_note=$3 WHERE id=$1`, [f.id, by, note]);
    } else {
        const minutes = t.parseClock(body?.time);
        if (minutes == null) throw err(400, 'Vaqt noto‘g‘ri (SS:DD)');
        if (!f.mark_id) throw err(409, 'Bu yozuvda «Keldim» belgisi yo‘q');
        const clk = t.clock(minutes);
        const r = await pool.query(`UPDATE face_att_marks SET datetime=$2, note=note || $3 WHERE id=$1 AND ok RETURNING id`,
            [f.mark_id, `${f.day}T${clk}:00+05:00`, ` · vaqt o‘zgartirildi: ${by}`]);
        if (!r.rowCount) throw err(409, 'Belgi bekor qilingan');
        detail.time = clk;
        fa.bus.emit('event', { type: 'mark', employeeId: f.employee_id, kind: 'in', date: f.day });
    }
    await pool.query(`INSERT INTO face_att_flow_audit(id,flow_id,action,by_user,detail) VALUES($1,$2,$3,$4,$5)`, [randomUUID(), f.id, act, by, JSON.stringify(detail)]);
    return { ok: true };
}

// Tasdiqlangan «javob so'raganman» kunlari — davomat hisobida ta'til kabi ko'rinadi
async function approvedLeaveDays(pool) {
    try {
        await initSchema(pool);
        const rows = (await pool.query(`SELECT employee_id, to_char(local_date,'YYYY-MM-DD') AS d FROM face_att_flows
            WHERE kind='leave_claimed' AND review_state='approved'`)).rows;
        const map = {};
        for (const r of rows) (map[r.employee_id] = map[r.employee_id] || []).push({ from: r.d, to: r.d, type: 'face-leave' });
        return map;
    } catch { return {}; }
}

module.exports = { initSchema, status, action, outsideList, review, approvedLeaveDays, notifyManagers, canTrip, canReview, PRAISE, ASK_EVERY, TRIP_RADIUS_M };
