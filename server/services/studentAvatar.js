// O'quvchi avatari Mavr English ilovasidan keladi (Abdulloh, 2026-12-03): ilovada tanlangan avatar
// CRM va Jamoa App'da ham xuddi o'zi ko'rinadi. Faqat ilovaning imzolangan ommaviy havolasi qabul qilinadi.
const APP_HOSTS = () => String(process.env.STUDENT_APP_HOSTS || 'mavr-app-production.up.railway.app')
    .split(',').map(s => s.trim().toLowerCase()).filter(Boolean);

function isAppAvatarUrl(value) {
    try {
        const u = new URL(String(value || ''));
        return u.protocol === 'https:' && APP_HOSTS().includes(u.host.toLowerCase())
            && /^\/api\/public\/avatar\/\d+\/[A-Za-z0-9_-]{10,40}$/.test(u.pathname) && String(value).length <= 300;
    } catch { return false; }
}

// CRM va Jamoa App'da ko'rsatish uchun yagona tekshiruv: ilova havolasi (?v=... bilan ham) yoki
// CRM'ning o'z yuklamasi (/uploads/x.png, /uploads/avatars/x.png). Boshqa har qanday qiymat — null.
function safeStudentAvatar(value) {
    const v = String(value || '').trim();
    if (!v || v.length > 400) return null;
    if (/^\/uploads\/(avatars\/)?[A-Za-z0-9_-]+\.(png|jpe?g|webp)$/i.test(v)) return v;
    const [base, qs] = v.split('?');
    if (isAppAvatarUrl(base) && (qs === undefined || /^v=[0-9a-f]{1,16}$/.test(qs))) return v;
    return null;
}

// ── Avtomatik avatar (Abdulloh, 2026-12-05) ──
// Student App'ga hali kirmagan o'quvchiga ham ilovadagi tayyor avatarlardan biri qo'yiladi
// (mavr-app web/public/img/av/b1..b32 — o'g'il, g1..g32 — qiz; CRM nusxasi: images/students/).
// Tanlov deterministik: jins (ism/familiya bo'yicha) + seed = o'quvchi id. O'quvchi ilovada o'zi
// tanlagan yoki yuklagan rasm (extra_data.avatarUrl) doim ustun; avtomatik kalit extra_data.avatarAuto'da.
const AUTO_AVATAR_COUNT = 32;
const AUTO_AVATAR_RE = /^[bg]([1-9]|[12]\d|3[0-2])$/;
const AUTO_AVATAR_PATH_RE = /^\/images\/students\/[bg]([1-9]|[12]\d|3[0-2])\.webp$/;

const FEMALE_NAMES = new Set(('madina malika mahliyo mohinur mohira muxlisa mubina mubinabonu munisa marjona maftuna marhabo mavluda mehribon '
    + 'nilufar nigora nodira nozima nasiba nafisa nargiza navbahor nazokat nilufarxon nigina nozanin nurxon '
    + 'dilnoza dilfuza dildora dilrabo dilshoda diyora durdona dinora '
    + 'gulnoza gulruh gulshan gulnora guli gulchehra gulbahor gulasal gulsanam gulzoda '
    + 'zarina zebo zuhra zilola ziyoda zarnigor zulfiya zahro zahroxon zinnura '
    + 'shahnoza shaxnoza shahzoda shohista shohsanam sevara sevinch sabina sabrina sitora sarvinoz sarvara sanobar saida sayyora shirin '
    + 'feruza fotima fotimaxon farangiz farida firuza fazilat '
    + 'kamola kumush komila kibriyo '
    + 'laylo lola lobar latofat lazizaxon laziza '
    + 'yulduz yasmina yoqut '
    + 'xadicha xurshida xosiyat xilola xumora '
    + 'oysha oyisha oydin ominaxon omina ozoda odina '
    + 'aziza asal asila anora aqida aziza barno bonu bonuxon bahora '
    + 'robiya rayhona ruxsora rushana rano rohila '
    + 'umida umida ugiloy charos hilola hulkar husnora iroda irodaxon ezoza elmira e\'zoza '
    + 'jasmina jamila '
    + 'parizoda parvina sadoqat solixa sug\'diyona sugdiyona tamanno toʻxtaxon').split(/\s+/).filter(Boolean));
const MALE_NAMES = new Set(('abdulloh abdulla abdumajid abbos abbosbek abdurahmon abdulaziz akmal alisher azizbek asadbek asilbek '
    + 'bekzod bobur bunyod behruz botir davron diyorbek doniyor dostonbek elbek eldor elyor farrux firdavs fazliddin '
    + 'g\'ayrat hasan husan humoyun ibrohim ilyos ilyosbek islom islombek izzat jahongir jasur javohir javlon jamshid '
    + 'kamron kozim kozimxon lazizbek mansur muhammad muhammadali muhammadyusuf murod mirjalol nodir nurbek odil otabek '
    + 'oybek ozodbek rustam ravshan ruslan samandar sanjar sardor sarvar sherzod shahzod shohruh shoxrux sodiq temur '
    + 'umid ulug\'bek ulugbek xasan xojiakbar yusuf yahyo zafar ziyovuddin zohid shokirbek ali vali nurmuhammad '
    + 'mirzo muhammadamin abubakr umar usmon ahmad mahmud ismoil yoqub').split(/\s+/).filter(Boolean));

function normToken(t) {
    return String(t || '').toLowerCase().replace(/[ʻʼ‘’`´]/g, "'").replace(/[^a-z'а-яё]/g, '');
}

// Jins: 'f' | 'm'. Tartib: CRM jins maydoni → «qizi»/«o'g'li» → familiya qo'shimchasi → ismlar lug'ati → oxiri.
function guessStudentGender(name, gender) {
    const g = String(gender || '').trim().toLowerCase();
    if (/^(f|female|ayol|qiz|женский|ж)/.test(g)) return 'f';
    if (/^(m|male|erkak|o'g'il|o‘g‘il|мужской|м)/.test(g)) return 'm';
    const tokens = String(name || '').split(/[\s.,]+/).map(normToken).filter(Boolean);
    if (tokens.some(t => t === 'qizi' || t === 'kizi')) return 'f';
    if (tokens.some(t => /^o'?g'?li$/.test(t) || t === 'ugli')) return 'm';
    for (const t of tokens) {
        if (/(ova|eva|yeva|ayeva|iyeva|ovna|evna|ская)$/.test(t)) return 'f';
        if (/(ov|ev|yev|iyev|ovich|evich|ский)$/.test(t)) return 'm';
    }
    for (const t of tokens) {
        const base = t.replace(/(xon|jon|oy|bonu)$/, '') || t;
        if (FEMALE_NAMES.has(t) || FEMALE_NAMES.has(base) && !MALE_NAMES.has(t)) return 'f';
        if (MALE_NAMES.has(t) || MALE_NAMES.has(base)) return 'm';
    }
    const first = tokens[0] || '';
    if (/(bek|jon|bboy|ullo|ulloh|iddin|xo'ja)$/.test(first)) return 'm';
    if (/(oy|gul|niso|nisa|bonu|a)$/.test(first)) return 'f';
    return 'm';
}

function seedIndex(id) {
    let h = 2166136261;
    for (const ch of String(id || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return (h % AUTO_AVATAR_COUNT) + 1;
}

// Avtomatik avatar kaliti: 'b1'..'b32' yoki 'g1'..'g32'
function autoAvatarKey(id, name, gender) {
    return `${guessStudentGender(name, gender) === 'f' ? 'g' : 'b'}${seedIndex(id)}`;
}
const autoAvatarPath = key => (AUTO_AVATAR_RE.test(String(key || '')) ? `/images/students/${key}.webp` : '');

// Ko'rsatiladigan avatar: o'quvchining o'zi tanlagani/yuklagani, bo'lmasa avtomatik
function effectiveStudentAvatar(extra, id, name) {
    const e = extra && typeof extra === 'object' ? extra : {};
    const own = safeStudentAvatar(e.avatarUrl);
    if (own) return own;
    const key = AUTO_AVATAR_RE.test(String(e.avatarAuto || '')) ? e.avatarAuto : autoAvatarKey(id, name, e.gender);
    return autoAvatarPath(key);
}

// Startup migratsiya (idempotent): avatari bo'sh va avatarAuto yo'q o'quvchilarga kalit yoziladi
async function ensureStudentAutoAvatars(pool) {
    const { rows } = await pool.query(`SELECT id, name, extra_data->>'gender' AS gender FROM students
        WHERE COALESCE(extra_data->>'avatarAuto', '') = '' AND COALESCE(extra_data->>'avatarUrl', '') = ''`);
    if (!rows.length) return 0;
    const ids = rows.map(r => r.id);
    const keys = rows.map(r => autoAvatarKey(r.id, r.name, r.gender));
    const res = await pool.query(`UPDATE students s SET extra_data = COALESCE(s.extra_data, '{}'::jsonb) || jsonb_build_object('avatarAuto', v.key)
        FROM unnest($1::text[], $2::text[]) AS v(id, key)
        WHERE s.id = v.id AND COALESCE(s.extra_data->>'avatarAuto', '') = ''`, [ids, keys]);
    return res.rowCount;
}

module.exports = { isAppAvatarUrl, safeStudentAvatar, guessStudentGender, autoAvatarKey, autoAvatarPath,
    effectiveStudentAvatar, ensureStudentAutoAvatars, AUTO_AVATAR_RE, AUTO_AVATAR_PATH_RE };

