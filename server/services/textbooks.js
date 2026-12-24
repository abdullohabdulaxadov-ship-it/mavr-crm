// Ustoz darsligi (2026-12-25, Abdulloh): har ustoz faqat o'z fanining kitobini ko'radi.
// Kitob mazmuni yopiq mavr-app'da (x-crm-key), bu yerda — kimga nima ko'rinishi va guruh qaysi darsga kelgani.
'use strict';
const { pool } = require('../db');
const sg = require('./studyGroups');
const { effectiveStudentAvatar: photo } = require('./studentAvatar');

// Shu kundan boshlab yangi ochilgan ingliz guruhlari — yangi kitobda, oldin boshlanganlari eski kitobni tugatadi
const NEW_BOOK_FROM = '2026-12-25';
const APP_FROM = '2026-12-01'; // ilova darslarni shu kundan sanaydi (mavr-app DEFAULT_FROM)
const BOOK_IDS = ['en1', 'en2', 'de', 'ko'];
const err = (m, status) => Object.assign(new Error(m), { status });

function langOf(g, courses = []) {
    const c = courses.find(x => x.id === g.courseId);
    const s = String(c?.lang || g.salesLang || g.courseId || '').toLowerCase();
    const n = String(g.name || '').trim();
    if (/pmt|math|matem/.test(s) || /^pmt/i.test(n)) return 'pmt';
    // CRM kurs tili bo'sh bo'lsa ham «english» qaytadi — guruh nomidagi D/K ustun
    if (/germ|nemis/.test(s) || /^d\s*-?\s*\d/i.test(n)) return 'de';
    if (/kor/.test(s) || /^k\s*-?\s*\d/i.test(n)) return 'ko';
    if (/rus/.test(s)) return 'other';
    return 'en';
}
function bookOf(g, lang, firstHeld) {
    if (lang === 'de' || lang === 'ko') return lang;
    if (lang !== 'en') return null;
    if (firstHeld) return firstHeld < NEW_BOOK_FROM ? 'en1' : 'en2';
    return g.startDate && g.startDate < NEW_BOOK_FROM && !g.opening ? 'en1' : 'en2';
}
// Guruh nechanchi darsda: ilovadagi sanash bilan bir xil (o'tgan dars kunlari + siljish)
function lessonNo(g, held, app) {
    const from = app?.from || (g.startDate && g.startDate > APP_FROM ? g.startDate : APP_FROM);
    const days = [...new Set(held)].filter(d => d >= from && sg.isLessonDate(g, d));
    const n = days.length ? days.length + (Number(app?.offset) || 0) : 0;
    return Math.max(n, Number(app?.last) || 0);
}

async function callApp(path, body) {
    const base = String(process.env.STUDENT_APP_URL || '').replace(/\/+$/, ''); const key = String(process.env.CRM_STATS_KEY || '');
    if (!base || !key) throw err("Darslik hozircha ulanmagan", 503);
    let r;
    try {
        r = await fetch(`${base}/api/crm-stats${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-crm-key': key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(8000) });
    } catch { throw err('Darslik serveri javob bermadi, qayta urinib ko‘ring', 502); }
    if (r.status === 404) throw err('Bu dars topilmadi', 404);
    if (!r.ok) throw err('Darslik serveri javob bermadi, qayta urinib ko‘ring', 502);
    return r.json();
}
const memo = new Map(); // kitob mazmuni deploy'gacha o'zgarmaydi — 10 daqiqa xotirada
async function cachedApp(path) {
    const c = memo.get(path); if (c && Date.now() - c.at < 6e5) return c.v;
    const v = await callApp(path); memo.set(path, { at: Date.now(), v }); return v;
}

// Foydalanuvchining guruhlari: kitobi va o'rni bilan
async function placed(user) {
    if (!['teacher', 'admin'].includes(user?.role)) throw err("Ruxsat yo'q", 403);
    const all = [...(await sg.groupsForUser(pool, user)).values()].filter(g => !g.archived && g.status !== 'finished');
    if (!all.length) return [];
    const ids = all.map(g => g.id);
    const [{ rows }, app, settings] = await Promise.all([
        pool.query(`SELECT group_id, to_char(date,'YYYY-MM-DD') AS date FROM study_attendance WHERE group_id = ANY($1) GROUP BY group_id, date ORDER BY date`, [ids]),
        callApp('/groups-lessons', { ids }).catch(() => ({ groups: [] })),
        sg.getSettings(pool).catch(() => ({})),
    ]);
    const held = {}; rows.forEach(r => { (held[r.group_id] = held[r.group_id] || []).push(r.date); });
    const apps = new Map((app.groups || []).map(x => [x.id, x]));
    return all.map(g => {
        const lang = langOf(g, settings?.courses || []); const h = (held[g.id] || []).filter(d => sg.isLessonDate(g, d));
        return { id: g.id, name: g.name || '', lang, book: bookOf(g, lang, h[0]), n: lessonNo(g, h, apps.get(g.id)), start: g.startDate || '' };
    });
}
const allowed = (user, groups) => (user.role === 'admin' ? BOOK_IDS : BOOK_IDS.filter(b => groups.some(g => g.book === b)));

async function mine(user) {
    const groups = await placed(user); const ids = allowed(user, groups);
    const books = await Promise.all(ids.map(b => cachedApp('/books/' + b)));
    return {
        books: books.map(b => ({ ...b, edition: b.id === 'en1' ? 'Eski kitob' : b.id === 'en2' ? 'Yangi kitob' : '', groups: groups.filter(g => g.book === b.id).map(({ id, name, n }) => ({ id, name, n: Math.min(n, b.total) })) })),
        others: groups.filter(g => !g.book).map(g => g.name),
    };
}
async function check(user, book) {
    if (!BOOK_IDS.includes(book)) throw err('Topilmadi', 404);
    const groups = await placed(user);
    if (!allowed(user, groups).includes(book)) throw err('Bu kitob sizning faningizniki emas', 403);
    return groups.filter(g => g.book === book);
}
const num = n => { if (!/^\d{1,3}$/.test(String(n))) throw err('Topilmadi', 404); return Number(n); };
async function lesson(user, book, n) { await check(user, book); return cachedApp(`/books/${book}/${num(n)}`); }

// Uy vazifa: ilovada kim nechta topshiriqni topshirgan
async function homework(user, book, n, groupId) {
    const groups = await check(user, book); const no = num(n);
    const g = groups.find(x => x.id === String(groupId || '')); if (!g) throw err('Guruh topilmadi', 404);
    if (book === 'en2') return { group: g.name, linked: false, reason: 'book', tasks: [], students: [] };
    if (g.n < no) return { group: g.name, linked: false, reason: 'ahead', tasks: [], students: [] };
    const { rows } = await pool.query(`SELECT m.student_id AS id, COALESCE(NULLIF(s.name,''), '—') AS name, s.extra_data AS extra
        FROM study_group_members m LEFT JOIN students s ON s.id = m.student_id WHERE m.group_id=$1 AND m.status='active' ORDER BY s.name`, [g.id]);
    const d = await callApp('/homework', { ids: rows.map(r => r.id), course: book === 'en1' ? 'en' : book, n: no });
    const by = new Map((d.students || []).map(s => [s.id, s.done || []]));
    const students = rows.map(r => ({ id: r.id, name: r.name, avatar: photo(r.extra || {}, r.id, r.name) || '', app: by.has(r.id), done: (by.get(r.id) || []).length }));
    return { group: g.name, linked: true, tasks: d.tasks.map(t => ({ title: t.title, done: [...by.values()].filter(x => x.includes(t.id)).length })), students };
}
module.exports = { mine, lesson, homework, langOf, bookOf, lessonNo, NEW_BOOK_FROM };
