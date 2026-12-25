// Yengil rejim: lokatsiya kelmasa / yuz tanilmasa ham qabul; tashqarida — rad; oddiy xodimga ta'sir qilmaydi
const test = require('node:test'); const assert = require('node:assert/strict');
const png = require('../server/services/faceAttendance/png'); const S = require('../server/services/faceAttendance');
let n = 0; const frame = () => { const rgb = new Uint8Array(360 * 480 * 3); n++; for (let i = 0; i < rgb.length; i++) rgb[i] = ((i * 31 + n * 977) ^ (i >> 7) * n) & 255; return 'data:image/png;base64,' + png.encodePng({ width: 360, height: 480, rgb }).toString('base64'); };
const an = { MATCH_THRESHOLD: 0.5, analyze: async () => ({ faces: 0 }), distance: () => 1, bestDistance: () => 1 };
test('yengil rejim', async () => {
    const { pool } = require('../server/db'); await S.initSchema(pool);
    const E = 'hr1798115831179';
    await pool.query(`INSERT INTO hr_employees(id,name,role,login,status) VALUES ('${E}','Muhammad Abdullayev','sotuv-menejeri','muh','active'),('e-x','X Y','sotuv-menejeri','xx','active')`);
    await pool.query(`INSERT INTO face_att_faces(employee_id,descriptors,state) VALUES('${E}','[[1]]','approved'),('e-x','[[1]]','approved')`);
    const now = new Date('2026-12-26T04:00:00Z'); const go = async (u, kind, location, at = now) => { const ch = await S.challenge(pool, u); await pool.query("UPDATE face_att_challenges SET expires_at='2027-01-30' WHERE id=$1", [ch.id]); return S.check(pool, an, u, { kind, challenge: ch.id, frame: frame(), turned: frame(), location }, { now: at, userId: u.id }); };
    const m = { id: 'um', email: 'muh', role: 'sales' }, x = { id: 'ux', email: 'xx', role: 'sales' };
    for (let i = 0; i < 25; i++) await pool.query("INSERT INTO face_att_marks(id,employee_id,local_date,datetime,status,ok,reason) VALUES($1,$2,'2026-12-26','2026-12-26T08:00:00+05:00','in',false,'no_location')", ['t' + i, E]);
    assert.equal((await go(m, 'in', { lat: 40.80, lng: 72.36, accuracy: 20 })).reason, 'outside');
    assert.equal((await go(m, 'in', null)).ok, true);
    assert.equal((await go(m, 'out', { lat: 40.789192, lng: 72.346657, accuracy: 9 }, new Date('2026-12-26T14:00:00Z'))).ok, true);
    assert.equal((await go(x, 'in', null)).reason, 'no_location');
    const { rows } = await pool.query("SELECT status,note,photo_id FROM face_att_marks WHERE employee_id=$1 AND ok ORDER BY datetime", [E]);
    assert.match(rows[0].note, /Lokatsiya olinmadi/); assert.match(rows[1].note, /yuz topilmadi/); assert.ok(rows[0].photo_id);
    await pool.end();
});
