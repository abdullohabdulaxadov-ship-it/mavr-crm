'use strict';
// Face ID davomat qoidalari — sof funksiyalar (bazasiz). Domwork staffAttendance/rules.js dan olingan.

const DEFAULT_SETTINGS = Object.freeze({
    office: { name: 'Mavr o\'quv markazi, Andijon', lat: 40.789035, lng: 72.346787, radius: 150 },
    maxAccuracyMeters: 200,    // GPS aniqligi bundan yomon bo'lsa — rad
    officeIps: [],             // ofis internetining tashqi IP manzillari (kompyuterdan belgilash uchun)
    checkTurnDirection: true,  // bosh aynan ko'rsatilgan tomonga burilishi shart
    photoRetentionDays: 90,
});

function normalizeIps(raw) {
    const list = Array.isArray(raw) ? raw : String(raw || '').split(/[\s,;]+/);
    const v4 = v => /^(\d{1,3})(\.\d{1,3}){3}(\/([0-9]|[12]\d|3[0-2]))?$/.test(v) && v.split('/')[0].split('.').every(n => Number(n) <= 255);
    const v6 = v => /^[0-9a-f:]+$/i.test(v) && v.includes(':') && v.length <= 39 && (v.match(/::/g) || []).length <= 1;
    return [...new Set(list.map(v => String(v).trim()).filter(Boolean))].filter(v => v4(v) || v6(v)).slice(0, 20);
}

function num(value, fallback, min, max) {
    const n = Number(value);
    return Number.isFinite(n) && n >= min && n <= max ? n : fallback;
}

function normalizeSettings(raw) {
    const s = raw && typeof raw === 'object' ? raw : {};
    const o = s.office && typeof s.office === 'object' ? s.office : {};
    const d = DEFAULT_SETTINGS;
    return {
        office: {
            name: String(o.name || d.office.name).trim().slice(0, 120),
            lat: num(o.lat, d.office.lat, -90, 90),
            lng: num(o.lng, d.office.lng, -180, 180),
            radius: Math.round(num(o.radius, d.office.radius, 30, 2000)),
        },
        maxAccuracyMeters: Math.round(num(s.maxAccuracyMeters, d.maxAccuracyMeters, 20, 2000)),
        officeIps: normalizeIps(s.officeIps),
        checkTurnDirection: typeof s.checkTurnDirection === 'boolean' ? s.checkTurnDirection : d.checkTurnDirection,
        photoRetentionDays: Math.round(num(s.photoRetentionDays, d.photoRetentionDays, 7, 365)),
        updatedAt: String(s.updatedAt || ''),
        updatedBy: String(s.updatedBy || ''),
    };
}

function haversineMeters(a, b) {
    const R = 6371000, rad = x => (x * Math.PI) / 180;
    const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

// GPS tekshiruvi: { ok, distance, accuracy, reason }
function checkLocation(settings, loc) {
    const lat = Number(loc?.lat), lng = Number(loc?.lng), accuracy = Number(loc?.accuracy);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return { ok: false, reason: 'no_location' };
    }
    const acc = Number.isFinite(accuracy) && accuracy > 0 ? accuracy : 9999;
    const distance = Math.round(haversineMeters(settings.office, { lat, lng }));
    if (acc > settings.maxAccuracyMeters) return { ok: false, reason: 'low_accuracy', distance, accuracy: Math.round(acc) };
    if (distance > settings.office.radius + Math.min(acc, 50)) return { ok: false, reason: 'outside', distance, accuracy: Math.round(acc) };
    return { ok: true, distance, accuracy: Math.round(acc) };
}

// IP ro'yxatda bormi (aniq manzil yoki IPv4 CIDR)
function ipAllowed(ip, list) {
    const clean = String(ip || '').replace(/^::ffff:/, '').trim();
    if (!clean || !Array.isArray(list) || !list.length) return false;
    const toInt = v => v.split('.').reduce((acc, n) => (acc << 8) + Number(n), 0) >>> 0;
    return list.some(entry => {
        if (!entry.includes('/')) return entry === clean;
        if (clean.includes(':')) return false;
        const [base, bits] = entry.split('/');
        const mask = Number(bits) === 0 ? 0 : (~0 << (32 - Number(bits))) >>> 0;
        return (toInt(clean) & mask) === (toInt(base) & mask);
    });
}

// Tiriklik: ikkinchi kadrda bosh sezilarli burilgan va yuz o'lchami mos.
// direction: 'left' | 'right' — xodimning o'ziga nisbatan.
const MIN_YAW_DELTA = 0.12;
function checkLiveness(front, turned, direction = null) {
    if (!front || front.faces !== 1) return { ok: false, reason: front?.faces > 1 ? 'many_faces' : 'no_face' };
    if (!turned || turned.faces !== 1) return { ok: false, reason: turned?.faces > 1 ? 'many_faces' : 'no_face_turned' };
    const ratio = turned.box.width / front.box.width;
    if (!(ratio > 0.6 && ratio < 1.6)) return { ok: false, reason: 'liveness' };
    const signed = turned.yaw - front.yaw;
    const delta = Math.abs(signed);
    if (!(delta >= MIN_YAW_DELTA)) return { ok: false, reason: 'liveness', yawDelta: delta };
    if (direction && (direction === 'left' ? signed < 0 : signed > 0)) return { ok: false, reason: 'wrong_direction', yawDelta: delta };
    return { ok: true, yawDelta: delta };
}

// Belgilash tartibi: oxirgi muvaffaqiyatli belgiga qarab keyingisi
//   (yo'q | out) → in;  in → out | break;  break → in (tushlikdan qaytdi)
function nextAllowed(lastStatus) {
    if (lastStatus === 'in') return ['out', 'break'];
    if (lastStatus === 'break') return ['in'];
    return ['in'];
}

const REASONS = {
    no_location: 'Lokatsiya olinmadi. Telefon sozlamalarida joylashuvga ruxsat bering.',
    low_accuracy: 'GPS aniqligi past. Derazaga yaqinroq turib qayta urinib ko‘ring.',
    low_accuracy_phone: 'Joylashuv aniq emas. Kompyuterda GPS bo‘lmaydi — davomatni telefoningizdan belgilang.',
    outside: 'Siz Mavr binosi hududidan tashqaridasiz.',
    replay: 'Bu rasm avval yuborilgan rasmga juda o‘xshaydi. Biroz qimirlab, yangidan urinib ko‘ring.',
    wrong_direction: 'Boshingizni ko‘rsatilgan tomonga buring.',
    no_face: 'Rasmda yuz topilmadi. Yuzingiz ramka ichida va yorug‘ joyda bo‘lsin.',
    no_face_turned: 'Ikkinchi rasmda yuz topilmadi. Boshingizni sekin buring, yuz ramkadan chiqmasin.',
    many_faces: 'Kadrda faqat siz bo‘lishingiz kerak.',
    liveness: 'Bosh burilishi aniqlanmadi. Ko‘rsatmaga qarab boshingizni yonga buring.',
    mismatch: 'Yuz namunangizga mos kelmadi.',
    no_face_profile: 'Yuz namunangiz hali tasdiqlanmagan. Rahbariyat bilan bog‘laning.',
    wrong_order: 'Bu belgi hozir mumkin emas — sahifani yangilang.',
};
function reasonText(code) { return REASONS[code] || 'Belgilab bo‘lmadi. Qayta urinib ko‘ring.'; }

module.exports = { DEFAULT_SETTINGS, normalizeSettings, normalizeIps, haversineMeters, checkLocation, ipAllowed,
    checkLiveness, nextAllowed, reasonText, REASONS, MIN_YAW_DELTA };
