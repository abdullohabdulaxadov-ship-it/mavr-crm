// Face ID davomat: «o'z vaqtini qo'lda kiritish» istisnosi (Postgres bilan, soxta yuz tahlilchisi).
// Ishga tushirish: DATABASE_URL=... DATABASE_SSL=false node --test --test-force-exit scripts/face-selftime-postgres.test.cjs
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
const admin = { id: 'u-admin', email: 'admin', role: 'admin' };
const hr = { id: 'u-hr', email: 'hr', role: 'hr' };
const ali = { id: 'u-ali2', email: 'ali2', role: 'sales' };
const shok = { id: 'u-shok', email: 'shok', role: 'boshqaruvchi' };

test("O'z vaqtini qo'lda kiritish (selfReportTime)", async () => {
    const { pool } = require('../server/db');
    const davomat = require('../server/services/davomat');
    const q = require('../server/services/attendanceQuery');
    await service.initSchema(pool);
    await pool.query("DELETE FROM face_att_marks; DELETE FROM face_att_faces; DELETE FROM face_att_photos; DELETE FROM face_att_challenges;");
    await pool.query("DELETE FROM json_data WHERE key='attendanceSettings'");
    await pool.query("DELETE FROM hr_employees WHERE id IN ('e-ali2','e-shok')");
    await pool.query(`INSERT INTO hr_employees(id,name,role,login,status) VALUES
        ('e-ali2','Ali Flagsiz','sotuv-menejeri','ali2','active'),('e-shok','Shokirbek Sodikov','boshqaruvchi','shok','active')`);
    await service.enrollFor(pool, analyzer, admin, 'e-ali2', { frames: [frame(10), frame(10)] });
    await service.enrollFor(pool, analyzer, admin, 'e-shok', { frames: [frame(90), frame(90)] });

    const at = (d, h, m) => new Date(Date.UTC(2026, 11, d, h - 5, m));
    const go = async (user, kind, person, now, extra = {}) => {
        const c = await service.challenge(pool, user, now);
        const yaw = c.direction === 'left' ? 0.3 : -0.3;
        return service.check(pool, analyzer, user, { kind, challenge: c.id, frame: frame(person), turned: frame(person, yaw), location: MAVR, ...extra }, { now, ip: '1.2.3.4' });
    };

    // 1) Flagsiz xodim: vaqt yuborsa — rad (403), me() da selfReport yo'q
    await assert.rejects(go(ali, 'in', 10, at(4, 9, 40), { reportedTime: '09:00' }), { status: 403, code: 'self_report_forbidden' });
    await assert.rejects(go(ali, 'out', 10, at(4, 9, 40), { forDate: 'yesterday', reportedTime: '18:00' }), { status: 403 });
    assert.equal((await service.me(pool, ali, at(4, 9, 40))).selfReport, false);
    let r = await go(ali, 'in', 10, at(4, 9, 41));
    assert.equal(r.ok, true); assert.equal(r.clock, '09:41'); assert.equal(r.selfReported, false);

    // 2) Flagni faqat admin/boshqaruvchi qo'yadi: HR yuborsa e'tiborsiz qoladi
    await davomat.saveSettings({ selfReportTime: { 'e-shok': true } }, 'hr', hr);
    assert.deepEqual((await davomat.getSettings()).selfReportTime, {});
    await davomat.saveSettings({ selfReportTime: { 'e-shok': true } }, 'admin', admin);
    assert.deepEqual((await davomat.getSettings()).selfReportTime, { 'e-shok': true });
    // HR boshqa sozlamani saqlasa ham flag o'chmaydi
    await davomat.saveSettings({ dedupeSeconds: 60 }, 'hr', hr);
    assert.deepEqual((await davomat.getSettings()).selfReportTime, { 'e-shok': true });
    assert.equal((await service.me(pool, shok, at(4, 9, 40))).selfReport, true);

    // 3) Kelajak vaqt va noto'g'ri format — rad
    await assert.rejects(go(shok, 'in', 90, at(4, 9, 42), { reportedTime: '09:50' }), { status: 400 });
    await assert.rejects(go(shok, 'in', 90, at(4, 9, 42), { reportedTime: '9:5' }), { status: 400 });
    await assert.rejects(go(shok, 'in', 90, at(4, 9, 42), { forDate: 'tomorrow' }), { status: 400 });

    // 4) Keldim: kiritilgan 09:05, Face ID 09:42 — audit maydonlari
    r = await go(shok, 'in', 90, at(4, 9, 42), { reportedTime: '09:05' });
    assert.equal(r.ok, true); assert.equal(r.clock, '09:05'); assert.equal(r.selfReported, true); assert.equal(r.verifiedClock, '09:42');
    const row = (await pool.query("SELECT datetime,self_reported,reported_time,verified_at,source FROM face_att_marks WHERE employee_id='e-shok' AND ok")).rows[0];
    assert.equal(row.datetime, '2026-12-04T09:05:00+05:00');
    assert.equal(row.self_reported, true); assert.equal(row.reported_time, '09:05');
    assert.equal(row.verified_at, '2026-12-04T09:42:00+05:00'); assert.equal(row.source, 'faceid');
    let me = await service.me(pool, shok, at(4, 9, 43));
    assert.deepEqual(me.today.map(x => [x.time, x.selfReported, x.verifiedTime]), [['09:05', true, '09:42']]);

    // 5) Ketdim: oldingi belgidan (09:05) erta — rad; kechagi kun uchun «in» — rad
    await assert.rejects(go(shok, 'out', 90, at(4, 12, 0), { reportedTime: '09:00' }), { status: 400 });
    // Kecha (12-03) ochiq Keldim yo'q → forDate yesterday rad
    await assert.rejects(go(shok, 'out', 90, at(4, 12, 0), { forDate: 'yesterday', reportedTime: '18:00' }), { status: 409 });
    // Shokirbek 12-04 da Ketdim'ni unutdi.

    // 6) Ertasi kun: sahifa kechagi ketish vaqtini so'raydi
    me = await service.me(pool, shok, at(5, 8, 50));
    assert.deepEqual(me.yesterdayOpen, { date: '2026-12-04', status: 'in', time: '09:05' });
    assert.equal((await service.me(pool, ali, at(5, 8, 50))).yesterdayOpen, null); // flagsiz — so'ralmaydi
    await assert.rejects(go(shok, 'in', 90, at(5, 8, 50), { forDate: 'yesterday', reportedTime: '18:00' }), { status: 400 });
    await assert.rejects(go(shok, 'out', 90, at(5, 8, 50), { forDate: 'yesterday', reportedTime: '08:00' }), { status: 400 });
    await assert.rejects(go(shok, 'out', 90, at(5, 8, 50), { forDate: 'yesterday' }), { status: 400 });
    r = await go(shok, 'out', 90, at(5, 8, 51), { forDate: 'yesterday', reportedTime: '18:30' });
    assert.equal(r.ok, true); assert.equal(r.date, '2026-12-04'); assert.equal(r.clock, '18:30'); assert.equal(r.verifiedClock, '08:51');
    me = await service.me(pool, shok, at(5, 8, 52));
    assert.equal(me.yesterdayOpen, null);
    assert.deepEqual(me.today, []);            // bugungi kunga hech narsa yozilmadi
    assert.deepEqual(me.next, ['in']);

    // 7) HR hisobi kiritilgan vaqt bo'yicha; Face ID vaqti izohda
    const day = await q.employeeDay('e-shok', '2026-12-04');
    assert.equal(day.summary.firstIn, '09:05');
    assert.equal(day.summary.lastOut, '18:30');
    assert.equal(day.summary.lateMinutes, 0);
    assert.deepEqual(day.summary.marks.map(m => [m.time, m.selfReported, m.verifiedTime]), [['09:05', true, '09:42'], ['18:30', true, '08:51']]);
    const att = await service.attempts(pool, admin, '2026-12-04');
    assert.ok(att.some(a => a.employeeId === 'e-shok' && a.status === 'out' && a.selfReported && a.verifiedTime === '08:51'));

    // 8) Bugun: vaqt kiritmasa — oddiy (hozirgi) vaqt
    r = await go(shok, 'in', 90, at(5, 9, 1));
    assert.equal(r.ok, true); assert.equal(r.clock, '09:01'); assert.equal(r.selfReported, false);
    r = await go(shok, 'out', 90, at(5, 19, 0), { reportedTime: '18:15' });
    assert.equal(r.ok, true); assert.equal(r.clock, '18:15');

    // 9) Flag olib tashlansa — yana rad
    await davomat.saveSettings({ selfReportTime: {} }, 'admin', admin);
    await assert.rejects(go(shok, 'in', 90, at(6, 9, 0), { reportedTime: '08:55' }), { status: 403 });
    await pool.end();
});
