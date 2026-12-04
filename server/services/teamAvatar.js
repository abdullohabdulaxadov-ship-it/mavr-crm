'use strict';
// Xodimlarning tayyor avatarlari (images/team/m01..m15, f01..f15).
// Rahbar qarori (2026-12-04): avatari bo'sh xodimga jinsiga mos tayyor avatar tasodifiy
// beriladi; tasodif deterministik (seed = id), shuning uchun qayta ishga tushganda o'zgarmaydi.
// Yuklangan haqiqiy rasm yoki xodim o'zi tanlagan avatar hech qachon almashtirilmaydi.

const TEAM_RE = /^\/images\/team\/[mf](0[1-9]|1[0-5])\.webp$/;
const isTeamAvatar = v => TEAM_RE.test(String(v || ''));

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

function pickTeamAvatar(id, gender) {
    const h = hash(id);
    const sex = gender === 'f' || gender === 'm' ? gender : (h % 2 ? 'f' : 'm');
    const n = Math.floor(h / 2) % 15 + 1;
    return `/images/team/${sex}${String(n).padStart(2, '0')}.webp`;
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
    const sexOf = v => (String(v).match(/\/team\/([mf])/) || [])[1];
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

module.exports = { fixTeamAvatarGender, FIX_KEY, isTeamAvatar, isRealAvatar, guessGender, pickTeamAvatar, ensureTeamAvatars, TEAM_RE };
