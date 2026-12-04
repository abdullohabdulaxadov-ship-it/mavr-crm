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

const norm = s => String(s || '').toLowerCase().replace(/[ʻʼ'`‘’]/g, "'").trim();

// 'f' | 'm' | '' — HR kartadagi jins birinchi; bo'lmasa ism/familiyadan.
function guessGender(name, genderField = '') {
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

module.exports = { isTeamAvatar, isRealAvatar, guessGender, pickTeamAvatar, ensureTeamAvatars, TEAM_RE };
