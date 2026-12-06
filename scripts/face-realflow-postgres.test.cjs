// Face ID — real hayot oqimi (realflow.js): erta / ish boshlandi / safar / javob / ruxsatsiz / ish tugadi, rahbariyat.
// Ishga tushirish: DATABASE_URL=... DATABASE_SSL=false node --test --test-force-exit scripts/face-realflow-postgres.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const png = require('../server/services/faceAttendance/png');
const service = require('../server/services/faceAttendance');

// Kadr ichiga "kim", "burilish", "yuzlar soni" va shovqin kodlanadi; soxta tahlilchi shuni o'qiydi.
let noise = 0;
function frame(person, yaw = 0, faces = 1) {
    const w = 360, h = 480, rgb = new Uint8Array(w * h * 3);
    noise++;
    rgb.set([person, Math.round(yaw * 100) + 100, faces, noise % 250]);
    for (let i = 4; i < rgb.length; i++) rgb[i] = ((i * 31 + noise * 977) ^ (i >> 7) * noise) & 255;
    return 'data:image/png;base64,' + png.encodePng({ width: w, height: h, rgb }).toString('base64');
}
const analyzer = {
    MATCH_THRESHOLD: 0.5,
    async analyze(buf) {
        const img = png.decodePng(buf);
        const [person, yawCode, faces, jitter] = img.rgb;
        if (!faces) return { faces: 0 };
        const descriptor = Array.from({ length: 128 }, (_, i) => (i === 0 ? person / 100 : 0) + (i === 1 ? (jitter % 9) * 0.025 - 0.1 : 0) + (i === 2 ? ((jitter * 5) % 9) * 0.025 - 0.1 : 0));
        return { faces, yaw: (yawCode - 100) / 100, box: { width: 150 }, descriptor };
    },
    distance(a, b) { let s = 0; for (let i = 0; i < a.length; i++) s += (a[i] - b[i]) ** 2; return Math.sqrt(s); },
    bestDistance(d, refs) { return Math.min(...refs.map(r => this.distance(d, r))); },
};


const flow = require('../server/services/faceAttendance/realflow');
const MAVR = { lat: 40.789035, lng: 72.346787, accuracy: 20 };
const SCHOOL = { lat: 40.7821, lng: 72.3390, accuracy: 15 };          // binodan ~1 km
const NEAR = { lat: 40.7835, lng: 72.3392, accuracy: 15 };            // SCHOOL dan ~156 m
const FAR = { lat: 40.7700, lng: 72.3200, accuracy: 15 };             // SCHOOL dan >2 km
const JPEG = 'data:image/jpeg;base64,' + Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(400, 7)]).toString('base64');
const admin = { id: 'u-admin', email: 'admin', role: 'admin' };
const hr = { id: 'u-hr', email: 'hr', role: 'hr' };
const sales = { id: 'u-rf-s', email: 'rfs', role: 'sales_manager' };
const teacher = { id: 'u-rf-t', email: 'rft', role: 'teacher' };
const rec = { id: 'u-rf-r', email: 'rfr', role: 'administrator' };
const boss = { id: 'u-rf-b', email: 'rfb', role: 'boshqaruvchi' };
const at = (d, h, m) => new Date(Date.UTC(2026, 11, d, h - 5, m));

test('Face ID real oqim', async () => {
    const { pool } = require('../server/db');
    await service.initSchema(pool); await flow.initSchema(pool);
    await pool.query("DELETE FROM face_att_marks; DELETE FROM face_att_faces; DELETE FROM face_att_photos; DELETE FROM face_att_challenges; DELETE FROM face_att_flows; DELETE FROM face_att_flow_audit;");
    await pool.query("DELETE FROM hr_employees WHERE id LIKE 'e-rf-%'");
    await pool.query(`INSERT INTO hr_employees(id,name,role,login,status) VALUES ('e-rf-s','Aziza <b>Sotuv</b>','sotuv-menejeri','rfs','active'),
        ('e-rf-t','Malika Ustoz','teacher','rft','active'),('e-rf-r','Bekzod Qabul','administrator','rfr','active'),('e-rf-b','Shokir Boshq','boshqaruvchi','rfb','active')`);
    for (const [id, p] of [['e-rf-s', 10], ['e-rf-t', 70], ['e-rf-r', 130], ['e-rf-b', 190]]) await service.enrollFor(pool, analyzer, admin, id, { frames: [frame(p), frame(p)] });
    const faceBody = async (user, person, now) => { const c = await service.challenge(pool, user, now); return { challenge: c.id, frame: frame(person), turned: frame(person, c.direction === 'left' ? 0.3 : -0.3) }; };
    const act = async (user, person, now, body) => flow.action(pool, analyzer, user, { ...(person ? await faceBody(user, person, now) : {}), ...body }, { now, ip: '9.9.9.9' });
    const old = process.env.FACE_LOCK_ENABLED, oldDry = process.env.FACE_FLOW_BOT_DRYRUN;
    process.env.FACE_FLOW_BOT_DRYRUN = '1';
    try {
        // H) env o'chiq: so'rov yo'q, karta bor
        delete process.env.FACE_LOCK_ENABLED;
        let s = await flow.status(pool, teacher, at(1, 9, 30));
        assert.equal(s.ask, null); assert.equal(s.lock, false); assert.match(s.card.title, /hali ishda emassiz/);
        process.env.FACE_LOCK_ENABLED = '1';

        // B) erta: so'rov → maqtov → 30 daqiqa ichida so'ramaydi → keyin «early_again», maqtov boshqacha
        s = await flow.status(pool, teacher, at(1, 8, 0)); assert.equal(s.phase, 'before'); assert.equal(s.ask, 'early'); assert.equal(s.lock, false);
        const p1 = await act(teacher, 0, at(1, 8, 1), { action: 'early_outside' });
        assert.ok(p1.praise.length > 10);
        assert.equal((await flow.status(pool, teacher, at(1, 8, 20))).ask, null);
        assert.equal((await flow.status(pool, teacher, at(1, 8, 32))).ask, 'early_again');
        const p2 = await act(teacher, 0, at(1, 8, 33), { action: 'early_outside' });
        assert.notEqual(p1.praise, p2.praise);
        assert.ok(flow.PRAISE.length >= 6);

        // A/C) ish boshlandi, Keldim yo'q → qulf, «start»; admin/boshqaruvchi — qulfsiz
        s = await flow.status(pool, teacher, at(1, 9, 5)); assert.equal(s.ask, 'start'); assert.equal(s.lock, true); assert.equal(s.canTrip, false);
        assert.equal((await flow.status(pool, boss, at(1, 9, 5))).lock, false);

        // C2) safar — faqat sotuv/ROP (server), izoh va rasm majburiy
        await assert.rejects(act(teacher, 70, at(1, 9, 6), { action: 'trip', note: 'Maktab', scene: JPEG, location: SCHOOL }), { status: 403 });
        await assert.rejects(act(rec, 130, at(1, 9, 6), { action: 'trip', note: 'Maktab', scene: JPEG, location: SCHOOL }), { status: 403 });
        await assert.rejects(act(sales, 10, at(1, 9, 6), { action: 'trip', note: '', scene: JPEG, location: SCHOOL }), { status: 400, code: 'note_required' });
        await assert.rejects(act(sales, 10, at(1, 9, 6), { action: 'trip', note: '21-maktab', scene: 'data:image/jpeg;base64,AAAA', location: SCHOOL }), { status: 400 });
        await assert.rejects(act(sales, 10, at(1, 9, 6), { action: 'trip', note: '21-maktab', scene: JPEG, location: null }), { status: 400, code: 'no_location' });
        const wrong = await act(sales, 70, at(1, 9, 7), { action: 'trip', note: '21-maktab', scene: JPEG, location: SCHOOL });
        assert.equal(wrong.ok, false); assert.equal(wrong.reason, 'mismatch');
        const tr = await act(sales, 10, at(1, 9, 20), { action: 'trip', note: '21-maktab, Bobur ko‘chasi', scene: JPEG, location: SCHOOL });
        assert.equal(tr.ok, true); assert.equal(tr.marked, true);
        s = await flow.status(pool, sales, at(1, 9, 30));
        assert.equal(s.in, '09:20'); assert.equal(s.lateMinutes, 20); assert.match(s.card.title, /Ish safarida · 21-maktab/); assert.equal(s.ask, null);
        // har soat: 60 daqiqadan keyin trip_check
        assert.equal((await flow.status(pool, sales, at(1, 10, 21))).ask, 'trip_check');
        const near = await act(sales, 0, at(1, 10, 22), { action: 'trip_still', location: NEAR });
        assert.equal(near.same, true); assert.ok(near.distance <= 300); assert.equal(near.message, 'Yaxshi, tushunarli');
        assert.equal((await flow.status(pool, sales, at(1, 10, 40))).ask, null);
        const far = await act(sales, 0, at(1, 10, 30), { action: 'trip_still', location: FAR });
        assert.equal(far.same, false); assert.ok(far.distance > 300);
        const tr2 = await act(sales, 10, at(1, 10, 31), { action: 'trip', note: 'Kollej №3', scene: JPEG, location: FAR });
        assert.equal(tr2.ok, true); assert.equal(tr2.marked, false);
        // ofisga qaytdi: binodan tashqarida — rad, binoda — ok
        const ro = await act(sales, 10, at(1, 12, 0), { action: 'trip_return', location: FAR });
        assert.equal(ro.ok, false); assert.equal(ro.reason, 'outside');
        assert.equal((await act(sales, 10, at(1, 12, 5), { action: 'trip_return', location: MAVR })).ok, true);
        assert.equal((await flow.status(pool, sales, at(1, 12, 10))).trip, null);

        // C3) javob so'raganman: Face + GPS; jarima yo'q, rahbariyat tasdiqlasa — ta'til kabi
        // Rahbar qarori: oldindan tasdiqlangan ruxsat bo'lmasa — «Javob so'raganman» yo'q
        await assert.rejects(act(teacher, 70, at(1, 9, 39), { action: 'leave_claimed', location: SCHOOL }), { code: 'no_permit' });
        await require('../server/services/ruxsat').initSchema(pool);
        await pool.query("DELETE FROM staff_permits WHERE employee_id='e-rf-t'");
        await pool.query("INSERT INTO staff_permits(id,employee_id,kind,dates,reason,status) VALUES('rf-perm','e-rf-t','absent',ARRAY['2026-12-01']::date[],'Kasal','approved')");
        await assert.rejects(act(teacher, 70, at(1, 9, 40), { action: 'leave_claimed', location: null }), { code: 'no_location' });
        const lc = await act(teacher, 70, at(1, 9, 41), { action: 'leave_claimed', location: SCHOOL, note: 'Kasalman' });
        assert.equal(lc.ok, true); assert.match(lc.message, /jarima yozilmaydi/);
        s = await flow.status(pool, teacher, at(1, 9, 50)); assert.equal(s.ask, null); assert.equal(s.lock, false); assert.equal(s.claim.kind, 'leave_claimed');
        await assert.rejects(act(teacher, 0, at(1, 9, 51), { action: 'absent_unexcused' }), { status: 409 });
        // ruxsatsiz
        const au = await act(rec, 0, at(1, 9, 45), { action: 'absent_unexcused' });
        assert.equal(au.ok, true); assert.equal((await flow.status(pool, rec, at(1, 9, 50))).lock, false);

        // D) rahbariyat: ro'yxat, rol cheklovi, tasdiqlash / rad / jarima / vaqt, audit
        await assert.rejects(flow.outsideList(pool, sales, '2026-12-01'), { status: 403 });
        await assert.rejects(flow.outsideList(pool, rec, '2026-12-01'), { status: 403 });
        const list = await flow.outsideList(pool, hr, '2026-12-01');
        assert.ok(list.some(x => x.kind === 'trip' && x.photoUrl && x.map.startsWith('https://maps.google.com/?q=')));
        assert.ok(list.some(x => x.kind === 'leave_claimed'));
        const leave = list.find(x => x.kind === 'leave_claimed'), trip = list.find(x => x.kind === 'trip' && x.markId);
        await assert.rejects(flow.review(pool, sales, leave.id, { action: 'approve' }), { status: 403 });
        await assert.rejects(flow.review(pool, hr, leave.id, { action: 'nuke' }), { status: 400 });
        await flow.review(pool, hr, leave.id, { action: 'approve', note: 'Ruxsat bor' });
        const q = require('../server/services/attendanceQuery');
        const ctx = await q.loadContext();
        assert.ok(ctx.staff.find(x => x.id === 'e-rf-t').leaves.some(l => l.from === '2026-12-01'));
        await assert.rejects(flow.review(pool, admin, trip.id, { action: 'retime', time: '25:00' }), { status: 400 });
        await flow.review(pool, admin, trip.id, { action: 'retime', time: '09:05' });
        assert.equal((await flow.status(pool, sales, at(1, 12, 30))).in, '09:05');
        const before = (await pool.query("SELECT COUNT(*)::int n FROM staff_penalties WHERE employee_id='e-rf-r'").catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n;
        const abs = list.find(x => x.kind === 'absent_unexcused');
        await assert.rejects(flow.review(pool, boss, abs.id, { action: 'penalty', amount: 5 }), { status: 400 });
        await flow.review(pool, boss, abs.id, { action: 'penalty', amount: 50000, note: 'Sababsiz' });
        assert.equal((await pool.query("SELECT COUNT(*)::int n FROM staff_penalties WHERE employee_id='e-rf-r' AND kind='manual'")).rows[0].n, before + 1);
        await flow.review(pool, admin, trip.id, { action: 'reject', note: 'Safar tasdiqlanmadi' });
        assert.equal((await flow.status(pool, sales, at(1, 12, 40))).in, '');
        const after = await flow.outsideList(pool, admin, '2026-12-01');
        assert.deepEqual(after.find(x => x.id === trip.id).audit.map(a => a.action), ['retime', 'reject']);
        assert.equal(after.find(x => x.id === abs.id).state, 'penalized');

        // E) ish tugadi: Keldim bor, Ketdim yo'q → «after», hali ishdaman → 30 daq
        await pool.query("DELETE FROM face_att_flows WHERE employee_id='e-rf-b'");
        const c = await service.challenge(pool, teacher, at(2, 8, 55));
        const ok = await service.check(pool, analyzer, teacher, { kind: 'in', challenge: c.id, frame: frame(70), turned: frame(70, c.direction === 'left' ? 0.3 : -0.3), location: MAVR }, { now: at(2, 8, 55), ip: '1.1.1.1' });
        assert.equal(ok.ok, true);
        s = await flow.status(pool, teacher, at(2, 10, 0)); assert.match(s.card.title, /hammasi joyida/); assert.equal(s.ask, null);
        s = await flow.status(pool, teacher, at(2, 18, 5)); assert.equal(s.ask, 'after'); assert.equal(s.lock, false);
        await act(teacher, 0, at(2, 18, 6), { action: 'after_working' });
        assert.equal((await flow.status(pool, teacher, at(2, 18, 30))).ask, null);
        assert.equal((await flow.status(pool, teacher, at(2, 18, 37))).ask, 'after_again');
        const c2 = await service.challenge(pool, teacher, at(2, 18, 40));
        await service.check(pool, analyzer, teacher, { kind: 'out', challenge: c2.id, frame: frame(70), turned: frame(70, c2.direction === 'left' ? 0.3 : -0.3), location: MAVR }, { now: at(2, 18, 40), ip: '1.1.1.1' });
        s = await flow.status(pool, teacher, at(2, 18, 45)); assert.equal(s.ask, null); assert.match(s.card.title, /Ish kuni yakunlandi \(Ketdim 18:40\)/);

        // DRYRUN: bot xabarlari yuborilmadi, lekin matn tayyor (HTML ekranlangan)
        assert.ok(flow.notifyManagers.dryLog.some(m => m.includes('Aziza &lt;b&gt;Sotuv')));
    } finally {
        if (old === undefined) delete process.env.FACE_LOCK_ENABLED; else process.env.FACE_LOCK_ENABLED = old;
        if (oldDry === undefined) delete process.env.FACE_FLOW_BOT_DRYRUN; else process.env.FACE_FLOW_BOT_DRYRUN = oldDry;
    }
});
