// Davomat ma'lumotini bazadan o'qish va kun bo'yicha yig'ish.
//
// Ilgari bu funksiyalar server/routes/attendance.js ichida edi; Telegram bot ham xuddi shu
// hisobni (grafik, ta'til, kechikish, «ma'lumot yo'q») ko'rsatishi kerak bo'lgani uchun alohida
// xizmatga ko'chirildi — mantiq bitta joyda tursin, ikkalasi bir xil natija bersin.

const { pool, getHrEmployeesData } = require('./../db');
const clockster = require('./clockster');
const calc = require('./attendanceCalc');

const deptLabel = key => (calc.ATTENDANCE_DEPARTMENTS.find(d => d.key === key) || {}).label || key;

// CRM xodimlari (faol), ularning bo'limi, grafigi, ta'tillari va Clockster bog'lanishi
async function loadContext() {
    const [settings, employees, cusers, trackingSince] = await Promise.all([
        clockster.getSettings(),
        getHrEmployeesData(),
        clockster.getClocksterUsers(),
        clockster.getTrackingSince(),
    ]);
    const byClockster = new Map(cusers.users.map(u => [Number(u.id), u]));
    const staff = (Array.isArray(employees) ? employees : [])
        .filter(e => e && e.id && e.status !== 'inactive')
        .map(e => {
            const deptKey = calc.departmentOfRole(e.role);
            const cid = settings.links[e.id] || null;
            const cu = cid ? byClockster.get(cid) : null;
            return {
                id: String(e.id),
                name: String(e.name || [e.firstName, e.lastName].filter(Boolean).join(' ') || e.id),
                role: String(e.role || ''),
                avatar: String(e.avatar || cu?.photo || ''),
                deptKey,
                deptLabel: deptLabel(deptKey),
                clocksterUserId: cid,
                clocksterName: cu?.name || '',
                clocksterPhoto: cu?.photo || '',
                position: cu?.position || '',
                schedule: calc.resolveSchedule(settings, deptKey, e.id),
                leaves: settings.leaves[e.id] || [],
            };
        });
    // Sinxron hali bo'lmagan bo'lsa — faqat bugundan boshlab hisoblanadi (o'tgan kunlar «ma'lumot yo'q»)
    const dataSince = trackingSince || clockster.localNow().date;
    return { settings, staff, cusers, byClockster, dataSince };
}

async function loadMarks(from, to, clocksterIds = null) {
    const params = [from, to];
    let filter = '';
    if (Array.isArray(clocksterIds)) {
        if (!clocksterIds.length) return [];
        params.push(clocksterIds);
        filter = 'AND clockster_user_id = ANY($3::bigint[])';
    }
    const { rows } = await pool.query(`
        SELECT id, clockster_user_id, to_char(local_date, 'YYYY-MM-DD') AS local_date, datetime, status, source,
               location_title, photo_url, user_name
        FROM attendance_marks
        WHERE local_date BETWEEN $1 AND $2 ${filter}
        ORDER BY local_date, datetime, id
    `, params);
    return rows.map(r => ({
        id: Number(r.id),
        user_id: Number(r.clockster_user_id),
        date: r.local_date,
        datetime: r.datetime,
        status: r.status,
        source: r.source || '',
        location: { title: r.location_title || '' },
        photoUrl: r.photo_url || '',
        userName: r.user_name || '',
    }));
}

function groupMarks(marks) {
    const map = new Map();
    for (const m of marks) {
        const key = `${m.user_id}|${m.date}`;
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(m);
    }
    return map;
}

function publicEmployee(s) {
    return {
        id: s.id, name: s.name, role: s.role, avatar: s.avatar, deptKey: s.deptKey, deptLabel: s.deptLabel,
        clocksterUserId: s.clocksterUserId, clocksterName: s.clocksterName, position: s.position,
    };
}

function scheduleText(schedule) {
    return `${schedule.start}–${schedule.end}`;
}

// Bitta xodimning bir kuni
function daySummary(s, grouped, date, now, dedupeSeconds, dataSince) {
    const marks = s.clocksterUserId ? (grouped.get(`${s.clocksterUserId}|${date}`) || []) : [];
    return calc.summarizeDay({
        date,
        marks,
        schedule: s.schedule,
        leaves: s.leaves,
        today: now.date,
        nowMinutes: date === now.date ? now.minutes : null,
        dedupeSeconds,
        dataSince,
    });
}

// Bitta xodimning bir kunlik yakuni — bot uchun qulay qisqa yo'l
async function employeeDay(employeeId, date) {
    const { settings, staff, dataSince } = await loadContext();
    const s = staff.find(x => x.id === String(employeeId));
    if (!s) return null;
    const now = clockster.localNow();
    const grouped = groupMarks(await loadMarks(date, date, s.clocksterUserId ? [s.clocksterUserId] : []));
    return { employee: s, summary: daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince), dataSince, today: now.date };
}

// Xodimning sana oralig'idagi kunlari (oylik yakun uchun)
async function employeeRange(employeeId, from, to) {
    const { settings, staff, dataSince } = await loadContext();
    const s = staff.find(x => x.id === String(employeeId));
    if (!s) return null;
    const now = clockster.localNow();
    const grouped = groupMarks(await loadMarks(from, to, s.clocksterUserId ? [s.clocksterUserId] : []));
    const days = [];
    for (let date = from; date <= to; date = calc.addDays(date, 1)) {
        const { marks, schedule, ...rest } = daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince);
        days.push({ date, ...rest });
    }
    return { employee: s, days, dataSince, today: now.date };
}

module.exports = {
    deptLabel,
    loadContext,
    loadMarks,
    groupMarks,
    publicEmployee,
    scheduleText,
    daySummary,
    employeeDay,
    employeeRange,
};
