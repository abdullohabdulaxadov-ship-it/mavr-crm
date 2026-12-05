'use strict';
// Xodimlarning tayyor avatarlari: yangi to'plam images/team/v2/ (eski m01..f15 faqat qabul qilinadi).
// Rahbar qarori (2026-12-04): avatari bo'sh xodimga jinsiga mos tayyor avatar tasodifiy
// beriladi; tasodif deterministik (seed = id), shuning uchun qayta ishga tushganda o'zgarmaydi.
// Yuklangan haqiqiy rasm yoki xodim o'zi tanlagan avatar hech qachon almashtirilmaydi.

const fs = require('fs');
const path = require('path');
// ESKI to'plam (m/f 01..15) — eski URL'lar sinmasin deb qabul qilinadi, lekin endi berilmaydi.
const TEAM_RE = /^\/images\/team\/[mf](0[1-9]|1[0-5])\.webp$/;
// YANGI to'plam (2026-12-04): images/team/v2/[mf]NN.webp — soni papkadagi fayllardan o'qiladi.
const V2_RE = /^\/images\/team\/v2\/([mf])(\d\d)\.webp$/;
const V2_DIR = path.join(__dirname, '..', '..', 'images', 'team', 'v2');
function loadV2() {
    let files = [];
    try { files = fs.readdirSync(V2_DIR); } catch (_) { /* papka yo'q */ }
    const ids = files.map(f => (f.match(/^([mf]\d\d)\.webp$/) || [])[1]).filter(Boolean).sort();
    return { m: ids.filter(i => i[0] === 'm'), f: ids.filter(i => i[0] === 'f') };
}
const TEAM_V2 = loadV2();
const v2Url = id => `/images/team/v2/${id}.webp`;
const isV2Avatar = v => { if (typeof v !== 'string') return false; const m = v.match(V2_RE); return !!m && TEAM_V2[m[1]].includes(m[1] + m[2]); };
const isOldTeamAvatar = v => TEAM_RE.test(String(v || ''));
const isTeamAvatar = v => isOldTeamAvatar(v) || isV2Avatar(v);

// "Haqiqiy" avatar: yuklangan rasm (data:image / uploads / https) yoki jamoa avatari.
// Qolgani (bo'sh, bitta-ikki harf, "default" kabi standart qiymat) — bo'sh hisoblanadi.
function isRealAvatar(v) {
    const s = String(v || '').trim();
    return /^data:image\//.test(s) || /^\/(uploads|images|api)\//.test(s) || /^https:\/\//.test(s);
}

const FEMALE_NAMES = new Set(`
dilnoza dilfuza dildora dilorom dilbar dilshoda dilafruz dilrabo nilufar nigora nodira nozima nafisa nasiba
madina malika mohira mohinur muxlisa mubina munisa mutabar maftuna marjona mavluda maryam mehriniso mehribon
gulnora gulchehra gulbahor gulnoza gulshan guli gulya feruza farida fotima fotimaxon zuhra zulfiya zilola zarina
zebiniso zamira sevara sabina sarvinoz sarvara saodat sayyora shahnoza shaxnoza shoira shahlo shohista sitora
sohiba sevinch kamola komila kumush laylo lola lobar lazokat lutfiya oydin oysha oyjamol ozoda odina iroda
hilola xilola hulkar hurshida xurshida hadicha xadicha xosiyat yulduz yorqinoy umida ugiloy o'g'iloy durdona
dinara diyora barno bonu baxtigul bahora asal aziza anora aniqa adolat aida dina elmira e'zoza ezoza gavhar
jamila jasmina kamila charos rayhona robiya ruxsora ruxshona rano shirin shaxzoda shahzoda sadoqat sanobar
tamara tozagul vazira xurshida yasmina zuxra mahliyo mahbuba mahfuza muattar nargiza nazokat oliya oygul
`.split(/\s+/).filter(Boolean));

// Rahbar ro'yxati (2026-12-04): aniq jinsi ma'lum ismlar. "-xon" ham erkak, ham ayolda bor — ro'yxat ustun.
const MALE_LIST = new Set('kozimxon kozim ilyosbek shokirbek sayyidislom abdumajid asadbek islombek xursandbek javohir ozodbek abdulloh'.split(' '));
const FEMALE_LIST = new Set('fotimaxon zilolaxon nilufar bonu mahliyo maxliyo mavluda madina xojigul nafisa marjona'.split(' '));
['fotimaxon', 'zilolaxon', 'xojigul', 'maxliyo'].forEach(n => FEMALE_NAMES.add(n));

const norm = s => String(s || '').toLowerCase().replace(/[ʻʼ'`‘’]/g, "'").trim();

// 'f' | 'm' | '' — HR kartadagi jins birinchi; bo'lmasa ism/familiyadan.
function guessGender(name, genderField = '') {
    const listed = norm(name).replace(/'/g, '').split(/\s+/).filter(Boolean);
    if (listed.some(w => MALE_LIST.has(w))) return 'm';
    if (listed.some(w => FEMALE_LIST.has(w))) return 'f';
    const g = norm(genderField);
    if (/^(f|ayol|female|woman|a$|q)/.test(g)) return 'f';
    if (/^(m|erkak|male|man|e$)/.test(g)) return 'm';
    const words = norm(name).split(/\s+/).filter(Boolean);
    if (!words.length) return '';
    if (words.includes('opa')) return 'f';
    if (words.includes('aka') || words.some(w => /o'g'li$|ugli$/.test(w))) return 'm';
    if (words.some(w => /qizi$/.test(w))) return 'f';
    if (words.some(w => FEMALE_NAMES.has(w.replace(/'/g, '')) || FEMALE_NAMES.has(w))) return 'f';
    // Familiya qo'shimchasi: -ova/-eva/-yeva (ayol), -ov/-ev/-yev (erkak). "-xon" yolg'iz belgi emas.
    if (words.some(w => w.length > 4 && /(ova|eva|yeva|ovna|evna)$/.test(w))) return 'f';
    if (words.some(w => w.length > 3 && /(ov|ev|yev|ovich|evich)$/.test(w))) return 'm';
    return '';
}

// Deterministik xesh (FNV-1a) — seed = id
function hash(s) {
    let h = 0x811c9dc5;
    for (const ch of String(s)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; }
    return h >>> 0;
}

// Jinsi aniqlanmasa — erkak to'plamidan (rahbar qarori 2026-12-04)
function pickTeamAvatar(id, gender) {
    const h = hash(id);
    let sex = gender === 'f' ? 'f' : 'm';
    if (!TEAM_V2[sex].length) sex = sex === 'f' ? 'm' : 'f';
    const list = TEAM_V2[sex];
    if (!list.length) return '';
    return v2Url(list[h % list.length]);
}

// Login 'admin' / ism 'Admin' — rahbar Abdulloh (erkak)
const isAdminAcc = (name, login) => norm(login) === 'admin' || norm(name) === 'admin';
const genderOf = (name, gField, login) => isAdminAcc(name, login) ? 'm' : guessGender(name, gField);

// Bir martalik migratsiya teamAvatarV2_v1: ESKI jamoa avatari turgan har xodim → yangi v2 (jinsga mos).
// Yuklangan rasmlar va allaqachon v2 tanlanganlar tegilmaydi.
const V2_KEY = 'teamAvatarV2_v1';
async function migrateTeamAvatarV2(pool, { force = false } = {}) {
    if (!TEAM_V2.m.length && !TEAM_V2.f.length) return { skipped: 'v2 yo\'q' };
    if (!force) {
        const { rows } = await pool.query('SELECT 1 FROM json_data WHERE key = $1', [V2_KEY]);
        if (rows.length) return { skipped: true };
    }
    const { rows: emps } = await pool.query('SELECT id, name, login, gender, avatar FROM hr_employees');
    const { rows: users } = await pool.query("SELECT id, name, email, avatar FROM users WHERE COALESCE(role, '') <> 'student'");
    const empByLogin = new Map(emps.filter(e => e.login).map(e => [norm(e.login), e]));
    const changed = [], neutral = [];
    for (const e of emps) {
        if (!isOldTeamAvatar(e.avatar)) continue;
        const g = genderOf(e.name, e.gender, e.login);
        if (!g) neutral.push({ table: 'hr_employees', id: e.id, name: e.name });
        const pic = pickTeamAvatar(e.id, g);
        await pool.query('UPDATE hr_employees SET avatar = $1 WHERE id = $2 AND avatar = $3', [pic, e.id, e.avatar]);
        changed.push({ table: 'hr_employees', id: e.id, name: e.name, from: e.avatar, to: pic });
    }
    for (const u of users) {
        if (!isOldTeamAvatar(u.avatar)) continue;
        const e = empByLogin.get(norm(u.email));
        const g = genderOf(e?.name || u.name, e?.gender, u.email);
        if (!g) neutral.push({ table: 'users', id: u.id, name: e?.name || u.name, login: u.email });
        const pic = pickTeamAvatar(e?.id || u.id, g);
        await pool.query('UPDATE users SET avatar = $1 WHERE id = $2 AND avatar = $3', [pic, u.id, u.avatar]);
        changed.push({ table: 'users', id: u.id, name: e?.name || u.name, from: u.avatar, to: pic });
    }
    await pool.query(`INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [V2_KEY, JSON.stringify({ at: new Date().toISOString(), changed, neutral })]);
    return { changed: changed.length, neutral };
}

// Startup migratsiya: idempotent. users (o'quvchi emas) va hr_employees.
async function ensureTeamAvatars(pool) {
    await pool.query(`ALTER TABLE hr_employees ADD COLUMN IF NOT EXISTS avatar TEXT DEFAULT ''`);
    const { rows: emps } = await pool.query('SELECT id, name, login, gender, avatar FROM hr_employees');
    const { rows: users } = await pool.query("SELECT id, name, email, role, avatar FROM users WHERE COALESCE(role, '') <> 'student'");
    const empByLogin = new Map(emps.filter(e => e.login).map(e => [norm(e.login), e]));
    const userByLogin = new Map(users.filter(u => u.email).map(u => [norm(u.email), u]));
    let nu = 0, ne = 0;
    for (const u of users) {
        if (isRealAvatar(u.avatar)) continue;
        const e = empByLogin.get(norm(u.email));
        const pic = e && isRealAvatar(e.avatar) ? e.avatar : pickTeamAvatar(e?.id || u.id, guessGender(e?.name || u.name, e?.gender));
        u.avatar = pic;
        nu += (await pool.query('UPDATE users SET avatar = $1 WHERE id = $2 AND NOT (COALESCE(avatar, \'\') ~ \'^(data:image/|/uploads/|/images/|/api/|https://)\')', [pic, u.id])).rowCount;
    }
    for (const e of emps) {
        if (isRealAvatar(e.avatar)) continue;
        const u = e.login ? userByLogin.get(norm(e.login)) : null;
        const pic = u && isRealAvatar(u.avatar) ? u.avatar : pickTeamAvatar(e.id, guessGender(e.name, e.gender));
        // Yuklangan katta data: URL'ni ikki marta saqlamaymiz — hr_employees'da faqat qisqa yo'l
        const val = /^data:/.test(pic) ? pickTeamAvatar(e.id, guessGender(e.name, e.gender)) : pic;
        ne += (await pool.query('UPDATE hr_employees SET avatar = $1 WHERE id = $2 AND NOT (COALESCE(avatar, \'\') ~ \'^(data:image/|/uploads/|/images/|/api/|https://)\')', [val, e.id])).rowCount;
    }
    return { users: nu, employees: ne };
}

// Bir martalik tuzatish (rahbar 2026-12-04: "o'g'il bolalarga o'g'il bolaniki"): tayyor jamoa avatari
// xodim jinsiga mos kelmasa — mos jinsdagi deterministik avatarga almashtiriladi. Yuklangan rasmlarga tegilmaydi.
// Belgi json_data 'teamAvatarGenderFix_v1' — keyin xodim o'zi tanlagan avatar qayta almashtirilmaydi.
const FIX_KEY = 'teamAvatarGenderFix_v1';
async function fixTeamAvatarGender(pool, { force = false } = {}) {
    if (!force) {
        const { rows } = await pool.query('SELECT 1 FROM json_data WHERE key = $1', [FIX_KEY]);
        if (rows.length) return { skipped: true };
    }
    const { rows: emps } = await pool.query('SELECT id, name, login, gender, avatar FROM hr_employees');
    const { rows: users } = await pool.query("SELECT id, name, email, avatar FROM users WHERE COALESCE(role, '') <> 'student'");
    const empByLogin = new Map(emps.filter(e => e.login).map(e => [norm(e.login), e]));
    const sexOf = v => (String(v).match(/\/team\/(?:v2\/)?([mf])/) || [])[1];
    const changed = [];
    for (const e of emps) {
        const g = guessGender(e.name, e.gender);
        if (g && isTeamAvatar(e.avatar) && sexOf(e.avatar) !== g) {
            const pic = pickTeamAvatar(e.id, g);
            await pool.query('UPDATE hr_employees SET avatar = $1 WHERE id = $2 AND avatar = $3', [pic, e.id, e.avatar]);
            changed.push({ table: 'hr_employees', id: e.id, name: e.name, from: e.avatar, to: pic });
        }
    }
    for (const u of users) {
        const e = empByLogin.get(norm(u.email));
        const g = guessGender(e?.name || u.name, e?.gender);
        if (g && isTeamAvatar(u.avatar) && sexOf(u.avatar) !== g) {
            const pic = pickTeamAvatar(e?.id || u.id, g);
            await pool.query('UPDATE users SET avatar = $1 WHERE id = $2 AND avatar = $3', [pic, u.id, u.avatar]);
            changed.push({ table: 'users', id: u.id, name: e?.name || u.name, from: u.avatar, to: pic });
        }
    }
    await pool.query(`INSERT INTO json_data (key, data) VALUES ($1, $2) ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data`,
        [FIX_KEY, JSON.stringify({ at: new Date().toISOString(), changed })]);
    return { changed: changed.length };
}

module.exports = { migrateTeamAvatarV2, V2_KEY, TEAM_V2, V2_RE, isV2Avatar, isOldTeamAvatar, genderOf, fixTeamAvatarGender, FIX_KEY, isTeamAvatar, isRealAvatar, guessGender, pickTeamAvatar, ensureTeamAvatars, TEAM_RE };
