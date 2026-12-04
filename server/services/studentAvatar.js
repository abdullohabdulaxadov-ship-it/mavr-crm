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

// Lug'atlar lotin yozuvida; kirill yozuvi avval lotinga o'giriladi (Мадина → madina, Каримова → karimova).
// QA (2026-12-05): o'g'il (Eliboy, Tojiboy, Hamza, Mirza, Musa ...) va qiz (Zaynab, Maryam, Mehrangiz ...) ismlari kengaytirildi.
const FEMALE_NAMES = new Set(('madina malika mahliyo mohinur mohira muxlisa mubina mubinabonu munisa marjona maftuna marhabo mavluda mehribon '
    + 'maryam mariyam mehrangiz mehrinoz mohlaroyim mohichehra muattar munira mushtariy muqaddas mohigul mashxura mastura '
    + 'nilufar nigora nodira nozima nasiba nafisa nargiza navbahor nazokat nilufarxon nigina nozanin nurxon nazira nodirabegim '
    + 'dilnoza dilfuza dildora dilrabo dilshoda diyora durdona dinora dilorom dilbar dilafruz '
    + 'gulnoza gulruh gulshan gulnora guli gulchehra gulbahor gulasal gulsanam gulzoda '
    + 'zarina zebo zuhra zilola ziyoda zarnigor zulfiya zahro zahroxon zinnura zaynab zaynabxon zeboxon zulayho zulxumor '
    + 'shahnoza shaxnoza shahzoda shohista shohsanam sevara sevinch sabina sabrina sitora sarvinoz sarvara sanobar saida sayyora shirin '
    + 'samira sadoqat sohiba solixa soliha shahlo shaxlo shoira sarviniso sabohat '
    + 'feruza fotima fotimaxon farangiz farida firuza fazilat fotimabonu '
    + 'kamola kumush komila kibriyo kamila '
    + 'laylo lola lobar latofat lazizaxon laziza layli '
    + 'yulduz yasmina yoqut yorqinoy '
    + 'xadicha xurshida xosiyat xilola xumora xonzoda xadija '
    + 'oysha oyisha oydin ominaxon omina ozoda odina oygul oysuluv oyjamol '
    + 'aziza asal asila anora aqida barno bonu bonuxon bahora ayesha aisha amina asmo '
    + 'robiya rayhona ruxsora rushana rano rohila ruqiya ruxshona '
    + 'umida ugiloy charos hilola hulkar husnora hadicha halima hafiza iroda irodaxon ezoza elmira ezozaxon '
    + 'jasmina jamila jannat '
    + 'parizoda parvina sugdiyona tamanno toxtaxon tursunoy '
    + 'anna anastasiya darya dariya yelena elena olga irina natalya svetlana tatyana yekaterina ekaterina viktoriya '
    + 'kseniya alina polina sofiya sofya mariya marina valeriya veronika diana alisa milana yana ulyana arina').split(/\s+/).filter(Boolean));
const MALE_NAMES = new Set(('abdulloh abdulla abdumajid abbos abbosbek abdurahmon abdulaziz akmal alisher azizbek asadbek asilbek '
    + 'bekzod bobur bunyod behruz botir davron diyorbek doniyor dostonbek elbek eldor elyor farrux firdavs fazliddin '
    + 'gayrat hasan husan humoyun ibrohim ilyos ilyosbek islom islombek izzat jahongir jasur javohir javlon jamshid '
    + 'kamron kozim kozimxon lazizbek mansur muhammad muhammadali muhammadyusuf murod mirjalol nodir nurbek odil otabek '
    + 'oybek ozodbek rustam ravshan ruslan samandar sanjar sardor sarvar sherzod shahzod shohruh shoxrux sodiq temur '
    + 'umid ulugbek xasan xojiakbar yusuf yahyo zafar ziyovuddin zohid shokirbek ali vali nurmuhammad '
    + 'mirzo muhammadamin abubakr umar usmon ahmad mahmud ismoil yoqub '
    + 'eliboy tojiboy hamza xamza mirza musa muso iso isa mustafo mustafa toha taha yahya zakariyo zakariyo ota '
    + 'luqmon sulaymon dovud nuh odam xolid xalil bilol anas idris ilyas solih hamid majid rashid said '
    + 'aziz anvar baxtiyor bahodir dilshod dilmurod eldorbek ergash farhod g\'ulom gulom hikmat ikrom jaloliddin '
    + 'kamol komil lochin mirjon nodirbek oybek orif qodir rahim rasul ravshanbek saidakbar shavkat shuhrat tohir '
    + 'ulmas vohid xurshid zokir zuhriddin amir amirxon amirbek damir timur tolib xojimurod '
    + 'aleksandr aleksey andrey anton artyom artur boris vladimir dmitriy denis yevgeniy igor ivan ilya kirill konstantin '
    + 'maksim mixail nikita oleg pavel roman sergey stanislav yuriy yaroslav').split(/\s+/).filter(Boolean));

// Kirill → lotin (o'zbek va rus kirilli)
const CYR = { а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'yo', ж: 'j', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
    н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u', ф: 'f', х: 'x', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sh', ъ: '', ы: 'i',
    ь: '', э: 'e', ю: 'yu', я: 'ya', ў: 'o', қ: 'q', ғ: 'g', ҳ: 'h' };

function normToken(t) {
    return String(t || '').toLowerCase().replace(/[а-яёўқғҳ]/g, ch => CYR[ch] ?? '')
        .replace(/[ʻʼ‘’`´']/g, '').replace(/[^a-z]/g, '');
}

const isMaleName = t => MALE_NAMES.has(t);
const isFemaleName = t => FEMALE_NAMES.has(t);
// Ism shakli (lug'atda yo'q bo'lsa): o'g'il — -boy, -bek, -jon, -ulloh, -iddin/-uddin, -xo'ja, -murod, -mirzo;
// qiz — -oy (lekin -boy emas), -gul / gul-, -niso/-nisa, -bonu, -xonim, -oyim, -a
function shapeGender(t) {
    if (!t || t.length < 3) return '';
    if (/(boy|bek|jon|ulloh|ullo|iddin|uddin|xoja|murod|mirzo|qul|ali)$/.test(t)) return 'm';
    if (/(oy|gul|niso|nisa|bonu|xonim|oyim|begim|ra|na|da|za|la|ya|ma|sa|ta|ga|xa|ha)$/.test(t) || /^gul/.test(t)) return 'f';
    return '';
}
// -xon: kontekstga qarab (Kozimxon — o'g'il, Nilufarxon/Zaynabxon — qiz): asos bo'yicha hal qilinadi
function tokenGender(t) {
    if (isFemaleName(t)) return 'f';
    if (isMaleName(t)) return 'm';
    const base = t.replace(/(xon|jon|bonu)$/, '');
    if (base !== t && base.length >= 3) {
        if (isFemaleName(base)) return 'f';
        if (isMaleName(base)) return 'm';
        if (t.endsWith('jon')) return 'm';
        const sb = shapeGender(base);
        if (sb) return sb;
    }
    return '';
}

const SURNAME_F = /(ova|eva|yeva|ayeva|iyeva|ovna|evna|skaya|tskaya)$/;
const SURNAME_M = /(ov|ev|yev|iyev|ovich|evich|skiy|skiy|tskiy)$/;

// Jins va manba: { g: 'f'|'m', src: 'field'|'name'|'default' }. Tartib: CRM jins maydoni → «qizi»/«o'g'li» →
// familiya qo'shimchasi → ismlar lug'ati (-xon/-jon konteksti bilan) → ism shakli → 'm' (noaniq, src = 'default').
function genderInfo(name, gender) {
    const g = String(gender || '').trim().toLowerCase();
    if (/^(f|female|ayol|qiz|женский|ж)/.test(g)) return { g: 'f', src: 'field' };
    if (/^(m|male|erkak|o'g'il|o‘g‘il|og'il|мужской|м)/.test(g)) return { g: 'm', src: 'field' };
    const tokens = String(name || '').split(/[\s.,\-]+/).map(normToken).filter(Boolean);
    if (tokens.some(t => t === 'qizi' || t === 'kizi')) return { g: 'f', src: 'name' };
    if (tokens.some(t => t === 'ogli' || t === 'ugli' || t === 'ogly')) return { g: 'm', src: 'name' };
    for (const t of tokens) {
        if (isFemaleName(t) || isMaleName(t)) continue;
        if (SURNAME_F.test(t)) return { g: 'f', src: 'name' };
        if (SURNAME_M.test(t)) return { g: 'm', src: 'name' };
    }
    for (const t of tokens) { const x = tokenGender(t); if (x) return { g: x, src: 'name' }; }
    for (const t of tokens) { const x = shapeGender(t); if (x) return { g: x, src: 'name' }; }
    return { g: 'm', src: 'default' };
}
const guessStudentGender = (name, gender) => genderInfo(name, gender).g;

function seedIndex(id) {
    let h = 2166136261;
    for (const ch of String(id || '')) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; }
    return (h % AUTO_AVATAR_COUNT) + 1;
}

// Avtomatik avatar algoritmi versiyasi: oshirilsa startup'da avatarAuto qayta hisoblanadi (o'zi tanlamaganlar uchun)
const AUTO_AVATAR_VERSION = 2;

// Avtomatik avatar kaliti: 'b1'..'b32' yoki 'g1'..'g32'
function autoAvatarKey(id, name, gender) {
    return `${guessStudentGender(name, gender) === 'f' ? 'g' : 'b'}${seedIndex(id)}`;
}
const autoAvatarPath = key => (AUTO_AVATAR_RE.test(String(key || '')) ? `/images/students/${key}.webp` : '');

// Saqlangan avatarAuto ishlatiladimi: kalit yaroqli va CRM jins maydoni (bo'lsa) unga zid emas
function autoKeyFor(extra, id, name) {
    const e = extra && typeof extra === 'object' ? extra : {};
    const stored = AUTO_AVATAR_RE.test(String(e.avatarAuto || '')) ? e.avatarAuto : '';
    const info = genderInfo(name, e.gender);
    if (stored && (info.src !== 'field' || stored[0] === (info.g === 'f' ? 'g' : 'b'))) return stored;
    return `${info.g === 'f' ? 'g' : 'b'}${seedIndex(id)}`;
}

// Ko'rsatiladigan avatar: o'quvchining o'zi tanlagani/yuklagani, bo'lmasa avtomatik
function effectiveStudentAvatar(extra, id, name) {
    const e = extra && typeof extra === 'object' ? extra : {};
    const own = safeStudentAvatar(e.avatarUrl);
    if (own) return own;
    return autoAvatarPath(autoKeyFor(e, id, name));
}

// Startup migratsiya (idempotent). avatarAuto bilan birga avatarAutoGender ('f'|'m'), avatarAutoSrc
// ('field'|'name'|'default') va avatarAutoV (versiya) yoziladi. Qayta hisoblanadi: avatarAuto yo'q, versiya eski yoki
// CRM jins maydoni avatarAutoGender'dan farq qiladi. O'quvchi o'zi tanlagan/yuklagan (avatarUrl) bo'lsa — tegilmaydi.
async function ensureStudentAutoAvatars(pool) {
    const { rows } = await pool.query(`SELECT id, name, extra_data->>'gender' AS gender, extra_data->>'avatarAuto' AS auto,
            extra_data->>'avatarAutoGender' AS auto_gender, extra_data->>'avatarAutoV' AS auto_v FROM students
        WHERE COALESCE(extra_data->>'avatarUrl', '') = ''`);
    const todo = [];
    for (const r of rows) {
        const info = genderInfo(r.name, r.gender);
        const key = `${info.g === 'f' ? 'g' : 'b'}${seedIndex(r.id)}`;
        const fresh = AUTO_AVATAR_RE.test(String(r.auto || '')) && Number(r.auto_v) >= AUTO_AVATAR_VERSION
            && r.auto_gender === info.g && r.auto === key;
        if (!fresh) todo.push({ id: r.id, key, g: info.g, src: info.src });
    }
    if (!todo.length) return 0;
    const res = await pool.query(`UPDATE students s SET extra_data = COALESCE(s.extra_data, '{}'::jsonb)
            || jsonb_build_object('avatarAuto', v.key, 'avatarAutoGender', v.g, 'avatarAutoSrc', v.src, 'avatarAutoV', $5::int)
        FROM unnest($1::text[], $2::text[], $3::text[], $4::text[]) AS v(id, key, g, src)
        WHERE s.id = v.id AND COALESCE(s.extra_data->>'avatarUrl', '') = ''`,
    [todo.map(t => t.id), todo.map(t => t.key), todo.map(t => t.g), todo.map(t => t.src), AUTO_AVATAR_VERSION]);
    return res.rowCount;
}

module.exports = { isAppAvatarUrl, safeStudentAvatar, guessStudentGender, genderInfo, autoAvatarKey, autoAvatarPath, autoKeyFor,
    effectiveStudentAvatar, ensureStudentAutoAvatars, AUTO_AVATAR_RE, AUTO_AVATAR_PATH_RE, AUTO_AVATAR_VERSION };

