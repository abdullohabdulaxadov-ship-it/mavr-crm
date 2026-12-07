// Face ID davomat: Postgres bilan to'liq oqim (soxta yuz tahlilchisi bilan — haqiqiy model face.js da alohida).
// Ishga tushirish: DATABASE_URL=... DATABASE_SSL=false node --test scripts/face-attendance-postgres.test.cjs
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

const MAVR = { lat: 40.789035, lng: 72.346787, accuracy: 20 };
const HOME = { lat: 40.80, lng: 72.36, accuracy: 20 };
const admin = { id: 'u-admin', email: 'admin', role: 'admin' };
const ali = { id: 'u-ali', email: 'ali', role: 'sales' };
const vali = { id: 'u-vali', email: 'vali', role: 'sales' };

test('Face ID davomat oqimi', async () => {
    const { pool } = require('../server/db');
    await service.initSchema(pool);
    await pool.query("DELETE FROM face_att_marks; DELETE FROM face_att_faces; DELETE FROM face_att_photos; DELETE FROM face_att_challenges;");
    await pool.query("DELETE FROM hr_employees WHERE id IN ('e-ali','e-vali')");
    await pool.query(`INSERT INTO hr_employees(id,name,role,login,status) VALUES
        ('e-ali','Ali Valiyev','sotuv-menejeri','ali','active'),('e-vali','Vali Aliyev','sotuv-menejeri','vali','active')`);

    // 1) Yuz namunasi yo'q — belgilab bo'lmaydi
    let me = await service.me(pool, ali);
    assert.equal(me.face, 'none'); assert.deepEqual(me.next, ['in']);
    let ch = await service.challenge(pool, ali);
    await assert.rejects(service.check(pool, analyzer, ali, { kind: 'in', challenge: ch.id, frame: frame(40), turned: frame(40, 0.3), location: MAVR }), { code: 'no_face_profile' });

    // 2) Xodim yuz yuboradi → kutilmoqda; mos kelmagan rasmlar rad
    await assert.rejects(service.submitOwnFace(pool, analyzer, ali, { frames: [frame(10), frame(60)] }), { status: 422 });
    assert.equal((await service.submitOwnFace(pool, analyzer, ali, { frames: [frame(40), frame(40)] })).state, 'pending');
    await assert.rejects(service.reviewFace(pool, ali, 'e-ali', 'approve'), { status: 403 });
    assert.equal((await service.reviewFace(pool, admin, 'e-ali', 'approve')).state, 'approved');
    // Boshqa xodim shu yuz bilan ro'yxatdan o'ta olmaydi
    await assert.rejects(service.submitOwnFace(pool, analyzer, vali, { frames: [frame(40), frame(40)] }), e => e.status === 409 && !/Ali/.test(e.message));
    await assert.rejects(service.enrollFor(pool, analyzer, admin, 'e-vali', { frames: [frame(40), frame(40)] }), /Ali Valiyev/);
    assert.equal((await service.enrollFor(pool, analyzer, admin, 'e-vali', { frames: [frame(95), frame(95)] })).state, 'approved');

    const at = (h, m) => new Date(Date.UTC(2026, 11, 3, h - 5, m));
    const go = async (user, kind, person, loc, now, turnedYaw = 0.3) => {
        const c = await service.challenge(pool, user, now);
        const yaw = c.direction === 'left' ? turnedYaw : -turnedYaw;
        return service.check(pool, analyzer, user, { kind, challenge: c.id, frame: frame(person), turned: frame(person, yaw), location: loc }, { now, ip: '1.2.3.4' });
    };

    // 3) Uydan — rad (bino tashqarisi), koordinata saqlanmaydi
    let r = await go(ali, 'in', 40, HOME, at(8, 50));
    assert.equal(r.ok, false); assert.equal(r.reason, 'outside');
    // Boshqa odam yuzi — rad
    r = await go(ali, 'in', 95, MAVR, at(8, 52));
    assert.equal(r.reason, 'mismatch');
    // Bosh burilmadi — rad
    r = await go(ali, 'in', 40, MAVR, at(8, 53), 0.01);
    assert.equal(r.reason, 'liveness');
    // To'g'ri: binoda, o'z yuzi, burildi
    r = await go(ali, 'in', 40, MAVR, at(9, 12));
    assert.equal(r.ok, true); assert.equal(r.clock, '09:12');
    // Tartib: yana "keldim" — mumkin emas
    await assert.rejects(go(ali, 'in', 40, MAVR, at(9, 20)), { code: 'wrong_order' });
    r = await go(ali, 'break', 40, MAVR, at(13, 0)); assert.equal(r.ok, true);
    r = await go(ali, 'in', 40, MAVR, at(13, 55)); assert.equal(r.ok, true);
    r = await go(ali, 'out', 40, MAVR, at(18, 5)); assert.equal(r.ok, true);
    me = await service.me(pool, ali, at(18, 6));
    assert.deepEqual(me.today.map(x => `${x.status}@${x.time}`), ['in@09:12', 'break@13:00', 'in@13:55', 'out@18:05']);

    // Ishlatilgan challenge qayta ishlatilmaydi
    const c = await service.challenge(pool, vali, at(9, 0));
    await service.check(pool, analyzer, vali, { kind: 'in', challenge: c.id, frame: frame(95), turned: frame(95, c.direction === 'left' ? 0.3 : -0.3), location: MAVR }, { now: at(9, 0) });
    await assert.rejects(service.check(pool, analyzer, vali, { kind: 'out', challenge: c.id, frame: frame(95), turned: frame(95, 0.3), location: MAVR }, { now: at(9, 1) }), { code: 'challenge' });

    // 4) HR doskasi / bot hisobi shu belgilarni o'qiydi
    const q = require('../server/services/attendanceQuery');
    const day = await q.employeeDay('e-ali', '2026-12-03');
    assert.equal(day.summary.firstIn, '09:12');
    assert.equal(day.summary.lastOut, '18:05');
    assert.equal(day.summary.lateMinutes > 0, true); // 09:00 + 10 daqiqa imtiyoz → 09:12 kechikish
    assert.equal(day.employee.faceState, 'approved');

    // 5) Rahbariyat qo'lda belgi qo'yadi va bekor qiladi
    await assert.rejects(service.manualMark(pool, admin, { employeeId: 'e-vali', date: '2026-12-03', time: '18:00', kind: 'out' }), { status: 400 });
    const m = await service.manualMark(pool, admin, { employeeId: 'e-vali', date: '2026-12-03', time: '18:00', kind: 'out', note: 'Telefoni o‘chib qolgan' });
    const valiDay = await q.employeeDay('e-vali', '2026-12-03');
    assert.equal(valiDay.summary.lastOut, '18:00');
    await service.deleteMark(pool, admin, m.id);
    assert.ok(!(await q.employeeDay('e-vali', '2026-12-03')).summary.lastOut);

    // 6) Urinishlar jurnali va rasm ruxsati
    const att = await service.attempts(pool, admin, '2026-12-03');
    assert.ok(att.some(a => a.reason === 'outside' && a.photoUrl === ''));
    const withPhoto = att.find(a => a.ok && a.photoUrl);
    const photoId = withPhoto.photoUrl.split('/').pop();
    assert.equal((await service.photo(pool, ali, photoId)).mime, 'image/png');
    await assert.rejects(service.photo(pool, vali, photoId), { status: 403 });

    // 7) Face ID jurnali filtrlari: sana, xodim, rollar
    const aliOnly = await service.attempts(pool, admin, '2026-12-03', { employeeId: 'e-ali' });
    assert.ok(aliOnly.length > 0 && aliOnly.every(a => a.employeeId === 'e-ali'));
    assert.ok(att.some(a => a.employeeId !== 'e-ali'));
    assert.deepEqual(await service.attempts(pool, admin, '2026-11-01'), []);
    assert.deepEqual(await service.attempts(pool, admin, '2026-12-03', { employeeId: 'e-yoq' }), []);
    await assert.rejects(service.attempts(pool, admin, '03.12.2026'), { status: 400 });
    await assert.rejects(service.attempts(pool, ali, '2026-12-03'), { status: 403 });
    await assert.rejects(service.attempts(pool, ali, '2026-12-03', { employeeId: 'e-ali' }), { status: 403 });
    await pool.end();
});
