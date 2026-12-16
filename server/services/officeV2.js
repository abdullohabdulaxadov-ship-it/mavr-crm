// 8-bosqich: Onlayn ofis (D-K9*, X2). Qavat rejasi ustida xonalar, xodimlar jinsiga qarab sprite odamchalar,
// holat Face ID (ofisda) / faol sessiya (uyda) / yo'q. Jonli lenta faqat tegishli odamga: admin — hammasi,
// ROP — sotuv jamoasi, HR — davomat, qolganlar — faqat o'zi. O'quvchilar faqat ilova geolokatsiyasi bo'lsa (hozircha yo'q).
'use strict';
const MENU = require('../../js/roleMenu');

// Kanvas D-K9 dagi joylashuv (foiz, office3 rasmiga nisbatan)
const ROOMS = [
    { id: '1', label: '1-xona', x: 3.46, y: 8.47, w: 9.08, h: 32.36, kind: 'dars' },
    { id: 'kirish', label: 'Kirish', x: 12.54, y: 8.47, w: 14.45, h: 32.36, kind: 'zal' },
    { id: '6', label: '6', x: 26.99, y: 8.47, w: 5.19, h: 32.36, kind: 'ofis' },
    { id: '5', label: '5-xona', x: 32.18, y: 8.47, w: 7.35, h: 32.36, kind: 'dars' },
    { id: '7', label: '7-xona', x: 39.53, y: 8.47, w: 7.61, h: 32.36, kind: 'dars' },
    { id: '8', label: '8-xona', x: 47.15, y: 8.47, w: 7.61, h: 32.36, kind: 'dars' },
    { id: '9', label: '9-xona', x: 54.76, y: 8.47, w: 7.53, h: 32.36, kind: 'dars' },
    { id: '10', label: '10-xona', x: 62.28, y: 8.47, w: 7.61, h: 32.36, kind: 'dars' },
    { id: '11', label: '11 · Ustozlar', x: 69.90, y: 8.47, w: 9.26, h: 32.36, kind: 'ofis' },
    { id: '12', label: '12 · Printer', x: 79.15, y: 8.47, w: 7.79, h: 32.36, kind: 'ofis' },
    { id: '13', label: '13 · Sotuv', x: 86.94, y: 8.47, w: 9.95, h: 32.36, kind: 'sotuv', cap: 5 },
    { id: '2', label: '2-xona', x: 2.16, y: 58.55, w: 9.52, h: 26.96, kind: 'dars' },
    { id: '3', label: '3 · Sotuv', x: 11.68, y: 58.55, w: 9.95, h: 26.96, kind: 'sotuv', cap: 6 },
    { id: 'qabulxona', label: 'Qabulxona', x: 21.63, y: 58.55, w: 10.38, h: 26.96, kind: 'ofis' },
    { id: '4', label: '4-xona', x: 32.01, y: 58.55, w: 9.52, h: 26.96, kind: 'dars' },
    { id: 'wc', label: 'Hojatxona yoʻli', x: 41.52, y: 58.55, w: 6.92, h: 26.96, kind: 'wc' },
    { id: '17', label: '17 · Domwork', x: 48.44, y: 58.55, w: 13.41, h: 26.96, kind: 'ofis' },
    { id: '16', label: '16-xona', x: 61.85, y: 58.55, w: 9.95, h: 26.96, kind: 'dars' },
    { id: '15', label: '15 · Rahbar', x: 71.80, y: 58.55, w: 14.71, h: 26.96, kind: 'ofis' },
    { id: '14', label: '14 · Yordamchi', x: 86.51, y: 58.55, w: 10.81, h: 26.96, kind: 'ofis', cap: 4 },
];
const ROLE_ROOM = { admin: '15', boshqaruvchi: '6', rop: '13', sotuv: '13', ustoz: '11', yordamchi: '14', qabulxona: 'qabulxona', hr: '15', target: '12', tozalovchi: '' }; // tozalovchining o'z joyi yo'q — xaritada emas, faqat ro'yxatda
// Sprite: juft — erkak, toq — ayol, 'n' — neytral (jins kiritilmagan) (sp0/1 stol, sp2/3 telefon, sp4/5 doska, sp10 qahva, sp11 qabulxona, sp8/9 yurish)
// Kanvas (D-K9): sotuv — telefonda (sp2/3), qolganlar stol ortida o'tirgan (sp0/1), ustoz — doska (sp4/5)
const ROLE_SPRITE = { sotuv: 2, rop: 0, admin: 0, boshqaruvchi: 0, ustoz: 4, yordamchi: 0, qabulxona: 0, hr: 0, target: 0, tozalovchi: 8 };
const BUBBLE = { sotuv: '📞 sotuvda', rop: '📊 reyting', admin: '👀 onlayn ofis', boshqaruvchi: '💰 kassa', ustoz: '☕ darsi yoʻq', yordamchi: '🧪 test', qabulxona: '💰 kitob puli', hr: '🗂 HR', target: '📈 target', tozalovchi: '🧹 tozalash' };

// Sotuv xonalari ROP jamoasi bo'yicha: 3-xona — Abdulloh Rizayev jamoasi, 13-xona — Sayyidislom jamoasi
const TEAM_ROOMS = [[/abdulloh\s*r/i, '3'], [/sayyidislom/i, '13']];
function teamRoomOf(empId, teams, empName) {
    if (!empId) return null;
    const ropId = teams[empId] ? empId : Object.keys(teams).find(r => (teams[r] || []).includes(empId));
    if (!ropId) return null;
    const name = empName.get(ropId) || '';
    return (TEAM_ROOMS.find(([re]) => re.test(name)) || [null, '13'])[1];
}

// ROP ismi bo'yicha jamoa xonasi (TEAM_ROOMS); mos kelmasa null (D-H7 «ROP jamoasi» varianti xonasiz)
function teamRoomByName(name) { return (TEAM_ROOMS.find(([re]) => re.test(String(name || ''))) || [null, null])[1]; }

function genderOf(e) {
    const g = String(e?.gender || '').toLowerCase();
    if (/^(f|ayol|female|woman|a)/.test(g)) return 'f';
    if (/^(m|erkak|male|man|e)/.test(g)) return 'm';
    // Jins HR kartasida to'ldirilmagan — ism bo'yicha taxmin qilinmaydi, neytral odamcha
    return '';
}
function spriteOf(roleKey, gender, roleRaw) {
    if (!gender) return 'n'; // images/v2/spn.png — neytral (jins kiritilmagan)
    let n = ROLE_SPRITE[roleKey] ?? 0;
    if (roleRaw === 'administrator' || roleKey === 'qabulxona') return 11;
    return n + (gender === 'f' ? 1 : 0);
}

// Kim nimani ko'radi (jonli lenta)
function canSeeEvent(viewer, ev) {
    if (viewer.key === 'admin') return true;
    if (ev.userId && ev.userId === viewer.id) return true;
    if (viewer.key === 'rop') return ev.dept === 'sotuv';
    if (viewer.key === 'hr') return ev.kind === 'keldi' || ev.kind === 'kechikdi';
    return false;
}

function statusOf(live, sessionActive) {
    if (['working', 'late', 'lunch'].includes(live)) return 'ofis';
    if (sessionActive) return 'uy';
    return 'yoq';
}

let cache = { at: 0, data: null };
// 2026-12-16: avatarlar base64 (har biri ~50 KB) holda yuborilardi — office javobi ~650 KB bo'lib, har so'rovda qayta kelardi.
// Endi base64 o'rniga keshlanadigan rasm havolasi (versiya — qisqa hash) yuboriladi.
const crypto = require('crypto');
function avatarRef(av, kind, id) {
    const a = String(av || '');
    if (!a.startsWith('data:image/') || !id) return a;
    const v = crypto.createHash('md5').update(a).digest('hex').slice(0, 10);
    return `/api/auth/${kind === 'emp' ? 'emp-avatar' : 'avatar'}/${encodeURIComponent(id)}?v=${v}`;
}
async function snapshot(pool, deps) {
    if (cache.data && Date.now() - cache.at < 10000) return cache.data;
    const { davomat, botData } = deps;
    const now = davomat.localNow();
    const [usersR, empsR, sessR, salesR, board] = await Promise.all([
        pool.query("SELECT id, name, email, role, avatar FROM users WHERE role <> 'student'"),
        pool.query('SELECT id, name, role, login, gender, department, avatar FROM hr_employees WHERE COALESCE(status, \'active\') <> \'inactive\''),
        pool.query("SELECT user_id, MAX(last_seen) AS seen FROM sessions WHERE last_seen > now() - interval '10 minutes' GROUP BY user_id"),
        pool.query(`SELECT id, manager_id, updated_at FROM leads WHERE deleted_at IS NULL AND status = 'tolov-yopildi' AND (updated_at AT TIME ZONE 'Asia/Tashkent')::date = $1::date ORDER BY updated_at DESC LIMIT 30`, [now.date]).catch(() => ({ rows: [] })),
        botData.attendanceToday().catch(() => ({ rows: [] })),
    ]);
    const teams = await require('./leadBoard').getTeams(pool).catch(() => ({}));
    const empName = new Map(empsR.rows.map(e => [e.id, e.name || '']));
    const roomOf = (key, empId) => (['sotuv', 'rop'].includes(key) && teamRoomOf(empId, teams, empName)) || (key in ROLE_ROOM ? ROLE_ROOM[key] : 'kirish');
    const active = new Set(sessR.rows.map(r => r.user_id));
    const byLogin = new Map(empsR.rows.filter(e => e.login).map(e => [String(e.login).toLowerCase(), e]));
    const live = new Map(board.rows.map(r => [r.employee.id, r.summary]));
    const people = [];
    const seenEmp = new Set();
    for (const u of usersR.rows) {
        const e = byLogin.get(String(u.email).toLowerCase()) || null;
        if (e) seenEmp.add(e.id);
        // boshqaruvchi ruxsatda admin sifatida ishlaydi, lekin ofisda o'z xonasi (6) bor
        const key = String(u.role).toLowerCase() === 'boshqaruvchi' ? 'boshqaruvchi' : MENU.roleKeyOf(u);
        const s = e ? live.get(e.id) : null;
        const gender = genderOf(e || u);
        people.push({ id: u.id, empId: e?.id || '', name: e?.name || u.name, role: MENU.ROLES[key] || key, roleKey: key, avatar: u.avatar ? avatarRef(u.avatar, 'user', u.id) : avatarRef(e?.avatar, 'emp', e?.id),
            gender, sprite: spriteOf(key, gender, u.role), room: roomOf(key, e?.id), status: statusOf(s?.liveStatus, active.has(u.id)),
            since: s?.firstIn || '', late: s?.lateMinutes || 0, dept: ['sotuv', 'rop'].includes(key) ? 'sotuv' : ['ustoz', 'yordamchi'].includes(key) ? 'talim' : 'ofis' });
    }
    // CRM login'i yo'q, lekin Face ID belgisi bor xodimlar (masalan sotuv menejerlari)
    for (const e of empsR.rows) {
        if (seenEmp.has(e.id)) continue;
        const s = live.get(e.id);
        if (!s || statusOf(s.liveStatus, false) !== 'ofis') continue;
        const key = /sotuv|sales/.test(e.role) ? 'sotuv' : /rop/.test(e.role) ? 'rop' : /yordam/.test(e.role) ? 'yordamchi' : /teacher|ustoz|oqituvchi|o'qituvchi/.test(e.role) ? 'ustoz' : 'tozalovchi';
        const gender = genderOf(e);
        people.push({ id: '', empId: e.id, name: e.name, role: MENU.ROLES[key], roleKey: key, avatar: avatarRef(e.avatar, 'emp', e.id), gender, sprite: spriteOf(key, gender), room: roomOf(key, e.id),
            status: 'ofis', since: s.firstIn || '', late: s.lateMinutes || 0, dept: ['sotuv', 'rop'].includes(key) ? 'sotuv' : ['ustoz', 'yordamchi'].includes(key) ? 'talim' : 'ofis' });
    }
    // Xaritadagi qisqa ism: ism; bir xil ismlilar bo'lsa «Ism F.» (Abdulloh A. / Abdulloh R.)
    const firstOf = n => String(n || '').trim().split(/\s+/)[0] || '—';
    const firstCount = people.reduce((m, p) => m.set(firstOf(p.name), (m.get(firstOf(p.name)) || 0) + 1), new Map());
    people.forEach(p => { const [f, l] = String(p.name || '').trim().split(/\s+/); p.short = firstCount.get(firstOf(p.name)) > 1 && l ? `${f} ${l[0]}.` : firstOf(p.name); });
    const userOfEmp = new Map(people.filter(p => p.empId).map(p => [p.empId, p]));
    const events = [];
    for (const r of board.rows) {
        const s = r.summary; if (!s.firstIn) continue;
        const p = userOfEmp.get(r.employee.id);
        events.push({ id: `in:${r.employee.id}:${now.date}`, kind: s.lateMinutes > 0 ? 'kechikdi' : 'keldi', name: r.employee.name, userId: p?.id || '', empId: r.employee.id,
            dept: p?.dept || 'ofis', time: s.firstIn, text: s.lateMinutes > 0 ? `kechikdi · ${s.firstIn}` : `ishga keldi · ${s.firstIn} ✓` });
    }
    for (const l of salesR.rows) {
        const p = userOfEmp.get(l.manager_id);
        const t = new Date(l.updated_at).toLocaleTimeString('en-GB', { timeZone: 'Asia/Tashkent', hour: '2-digit', minute: '2-digit' });
        events.push({ id: `sale:${l.id}`, kind: 'sotuv', name: p?.name || '—', userId: p?.id || '', empId: l.manager_id, dept: 'sotuv', time: t, text: 'sotuv qildi 🎉' });
    }
    events.sort((a, b) => b.time.localeCompare(a.time));
    cache = { at: Date.now(), data: { date: now.date, minutes: now.minutes, people, events } };
    return cache.data;
}

async function office(pool, user, deps) {
    const snap = await snapshot(pool, deps);
    const viewer = { id: user.id, key: MENU.roleKeyOf(user) };
    const people = snap.people.filter(p => p.status !== 'yoq');
    return {
        date: snap.date, time: `${String(Math.floor(snap.minutes / 60)).padStart(2, '0')}:${String(snap.minutes % 60).padStart(2, '0')}`,
        rooms: ROOMS, people,
        counts: { ofis: people.filter(p => p.status === 'ofis').length, uy: people.filter(p => p.status === 'uy').length, yoq: snap.people.length - people.length },
        events: snap.events.filter(e => canSeeEvent(viewer, e)).slice(0, 20),
        students: null, // ilova geolokatsiyasi yo'q — o'quvchilar ko'rsatilmaydi
        poll: 30,
    };
}

module.exports = { teamRoomOf, teamRoomByName, ROOMS, ROLE_ROOM, genderOf, spriteOf, canSeeEvent, statusOf, office, _reset: () => { cache = { at: 0, data: null }; } };
