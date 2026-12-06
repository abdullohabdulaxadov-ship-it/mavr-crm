'use strict';
// 2+6 jadvali davomatidan guruh dars kunlari almashgan sanani aniqlash (sof funksiya, bazaga tegmaydi).
// Natija group-days `setScheduleHistory(groupId, entries, actor, { client, dryRun })` uchun yozuvlar: [{ from, weekdays }].
// Qoida: eski naqshga xos kun (yangisida yo'q) — «eski ✓», yangisiga xos kun — «yangi ✓». Almashish sanasi = oxirgi eski ✓ dan keyingi
// birinchi yangi naqsh dars kuni (birinchi yangi ✓ dan kech emas). Oxirgi eski ✓ dan oldin yangi ✓ bo'lsa — noaniq (ziddiyat, dalil bilan).
const { groupNameFor } = require('./twoSixNames');

const weekday = d => { const w = new Date(`${d}T00:00:00Z`).getUTCDay(); return w === 0 ? 7 : w; };
const nextDay = d => { const x = new Date(`${d}T00:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };

function ticksOf(attendance, groupName) {
    const byDate = new Map();
    for (const months of Object.values(attendance || {})) for (const [month, blocks] of Object.entries(months || {}))
        for (const b of Array.isArray(blocks) ? blocks : [blocks]) {
            if (groupNameFor(b?.group) !== groupName) continue;
            for (const d of b.d || []) { const k = `${month}-${String(d).padStart(2, '0')}`; byDate.set(k, (byDate.get(k) || 0) + 1); }
        }
    return [...byDate].sort(([a], [b]) => a.localeCompare(b)).map(([date, n]) => ({ date, n, wd: weekday(date) }));
}

function detectSwitch(attendance, groupName, oldWeekdays, newWeekdays) {
    const ticks = ticksOf(attendance, groupName);
    const oldOnly = oldWeekdays.filter(w => !newWeekdays.includes(w)), newOnly = newWeekdays.filter(w => !oldWeekdays.includes(w));
    const olds = ticks.filter(t => oldOnly.includes(t.wd)), news = ticks.filter(t => newOnly.includes(t.wd));
    const evidence = { group: groupName, oldWeekdays, newWeekdays, oldTicks: olds.map(t => `${t.date} (${t.n})`), newTicks: news.map(t => `${t.date} (${t.n})`) };
    if (!olds.length || !news.length) return { ...evidence, ok: false, reason: !olds.length ? "eski naqsh ✓ yo'q" : "yangi naqsh ✓ yo'q" };
    const lastOld = olds.at(-1).date, firstNew = news[0].date;
    const early = news.filter(t => t.date < lastOld);
    if (early.length) return { ...evidence, ok: false, lastOld, firstNew,
        reason: `noaniq: oxirgi eski naqsh ✓ ${lastOld}, lekin undan oldin yangi naqsh ✓ lar bor — ${early.map(t => `${t.date} (${t.n} ta)`).join(', ')}` };
    let d = nextDay(lastOld);
    while (!newWeekdays.includes(weekday(d)) && d < firstNew) d = nextDay(d);
    return { ...evidence, ok: true, lastOld, firstNew, switchDate: d };
}

// Ikki guruh (bir ustoz, bir vaqt) kunlarini almashtirgan: bir kunda ikkalasi bir vaqtda bo'lolmaydi — umumiy chegara =
// ikkala guruhning oxirgi eski naqsh ✓ laridan kechrog'i; har guruhning almashish sanasi = chegaradan keyingi birinchi yangi naqsh dars kuni.
// Biror guruh noaniq bo'lsa — ok=false (ziddiyat), lekin dalil va nomzod sanalar (noaniq ✓ lar hisobga olinmasa) qaytariladi.
function detectSwap(attendance, a, b) {
    const ra = detectSwitch(attendance, a.group, a.oldWeekdays, a.newWeekdays);
    const rb = detectSwitch(attendance, b.group, b.oldWeekdays, b.newWeekdays);
    const both = [ra, rb];
    const boundary = both.map(r => r.lastOld).filter(Boolean).sort().at(-1) || '';
    const firstAfter = (r, from) => { let d = nextDay(from); for (let i = 0; i < 14 && !r.newWeekdays.includes(weekday(d)); i++) d = nextDay(d); return d; };
    const candidate = boundary ? Object.fromEntries(both.map(r => [r.group, firstAfter(r, boundary)])) : null;
    const late = both.filter(r => r.ok && candidate && candidate[r.group] > r.firstNew);
    const ok = ra.ok && rb.ok && !late.length;
    const entries = r => [{ from: '', weekdays: r.oldWeekdays }, { from: candidate[r.group], weekdays: r.newWeekdays }];
    return { ok, boundary, candidate, groups: both,
        reason: ok ? '' : [...both.filter(r => !r.ok).map(r => `${r.group}: ${r.reason}`), ...late.map(r => `${r.group}: chegaradan keyingi kun ${candidate[r.group]} birinchi yangi ✓ ${r.firstNew} dan kech`)].join('; '),
        scheduleHistory: candidate ? { [a.group]: entries(ra), [b.group]: entries(rb) } : null };
}

module.exports = { detectSwitch, detectSwap, ticksOf };
