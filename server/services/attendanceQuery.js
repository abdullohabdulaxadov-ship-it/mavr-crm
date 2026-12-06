// Davomat ma'lumotini bazadan o'qish va kun bo'yicha yig'ish.
//
// Ilgari bu funksiyalar server/routes/attendance.js ichida edi; Telegram bot ham xuddi shu
// hisobni (grafik, ta'til, kechikish, «ma'lumot yo'q») ko'rsatishi kerak bo'lgani uchun alohida
// xizmatga ko'chirildi — mantiq bitta joyda tursin, ikkalasi bir xil natija bersin.

const { pool, getHrEmployeesData } = require('./../db');
const davomat = require('./davomat');
const face = require('./faceAttendance');
const calc = require('./attendanceCalc');

const deptLabel = key => (calc.ATTENDANCE_DEPARTMENTS.find(d => d.key === key) || {}).label || key;

// CRM xodimlari (faol), ularning bo'limi, grafigi, ta'tillari va Face ID holati.
// trackId — belgilar shu kalit bilan bog'lanadi (Face ID'da bu xodimning o'z id si).
async function loadContext() {
    const [settings, employees, trackingSince, faceRows, faceLeaves, permitLeaves] = await Promise.all([
        davomat.getSettings(),
        getHrEmployeesData(),
        davomat.getTrackingSince(),
        pool.query('SELECT employee_id, state FROM face_att_faces').then(r => r.rows),
        // «Javob so'raganman» — rahbariyat tasdiqlagan kunlar ta'til kabi (jarima/kelmadi yo'q)
        require('./faceAttendance/realflow').approvedLeaveDays(pool),
        // Ruxsat so'rash: tasdiqlangan «kelmaslik» kunlari va «Ha, ruxsat bergandim» — ta'til kabi
        require('./ruxsat').approvedLeaveDays(pool),
    ]);
    const faceState = new Map(faceRows.map(r => [String(r.employee_id), r.state]));
    const staff = (Array.isArray(employees) ? employees : [])
        .filter(e => e && e.id && e.status !== 'inactive')
        .map(e => {
            const deptKey = calc.departmentOfRole(e.role);
            return {
                id: String(e.id),
                name: String(e.name || [e.firstName, e.lastName].filter(Boolean).join(' ') || e.id),
                role: String(e.role || ''),
                avatar: String(e.avatar || ''),
                deptKey,
                deptLabel: deptLabel(deptKey),
                trackId: String(e.id),
                faceState: faceState.get(String(e.id)) || 'none',
                position: '',
                schedule: calc.resolveSchedule(settings, deptKey, e.id),
                leaves: [...(settings.leaves[e.id] || []), ...(faceLeaves[String(e.id)] || []), ...(permitLeaves[String(e.id)] || [])],
            };
        });
    // Birorta belgi bo'lmasa — faqat bugundan boshlab hisoblanadi (o'tgan kunlar «ma'lumot yo'q»)
    const dataSince = trackingSince || davomat.localNow().date;
    return { settings, staff, dataSince };
}

// Face ID belgilari (faqat muvaffaqiyatlilari). trackIds — xodim id lari.
async function loadMarks(from, to, trackIds = null) {
    const rows = await face.loadMarks(pool, from, to, trackIds);
    return rows.map(r => ({
        id: r.id,
        user_id: r.employee_id,
        date: r.local_date,
        datetime: r.datetime,
        status: r.status,
        source: r.source || '',
        location: { title: r.source === 'manual' ? `Sabab: ${r.note}` : r.source === 'trip' ? `Ish safari: ${r.note}` : 'Mavr binosi' },
        photoUrl: r.photo_url || '',
        selfReported: r.self_reported === true,
        verifiedAt: r.verified_at || '',
        userName: '',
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
        trackId: s.trackId, faceState: s.faceState, position: s.position,
    };
}

function scheduleText(schedule) {
    return `${schedule.start}–${schedule.end}`;
}

// Bitta xodimning bir kuni
function daySummary(s, grouped, date, now, dedupeSeconds, dataSince) {
    const marks = grouped.get(`${s.trackId}|${date}`) || [];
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
    const now = davomat.localNow();
    const grouped = groupMarks(await loadMarks(date, date, [s.trackId]));
    return { employee: s, summary: daySummary(s, grouped, date, now, settings.dedupeSeconds, dataSince), dataSince, today: now.date };
}

// Xodimning sana oralig'idagi kunlari (oylik yakun uchun)
async function employeeRange(employeeId, from, to) {
    const { settings, staff, dataSince } = await loadContext();
    const s = staff.find(x => x.id === String(employeeId));
    if (!s) return null;
    const now = davomat.localNow();
    const grouped = groupMarks(await loadMarks(from, to, [s.trackId]));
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
