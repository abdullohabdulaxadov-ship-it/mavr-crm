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

module.exports = { isAppAvatarUrl, safeStudentAvatar };
