// Mavr CRM V2 — desktop O'quvchilar bo'limi: D-O2 profil (Umumiy/To'lovlar/Davomat/Ilova/Izohlar/Tarix), D-O3 to'lov,
// D-O5 ilova faolligi, D-O6 toifalar, D-R1b sotuv menejeri «Men olib kelgan o'quvchilar».
// Markup kanvasdan (D-O*.dc.html) — uslublar aynan; ma'lumot /api/students va /api/groups API'laridan. Real ma'lumot yo'q joyda «—».
// To'lov: yangi kassa (TASK9) o'chiq muhitda — guruh a'zoligi to'lovi (/api/groups/:id/members/:mid/payments, jonlidagidek);
// kassa yoqilgan bo'lsa — /api/students/:id/payments (payment-options bilan).
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const api = (p, o) => window.apiFetch(p, o);
    const shell = () => window.MavrShell;
    const toast = (m, t) => window.showMiniToast?.(m, t);
    const fmt = n => n == null || !Number.isFinite(Number(n)) ? '—' : String(Math.round(Number(n))).replace(/-/, '−').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const signed = n => (Number(n) > 0 ? '+' : Number(n) < 0 ? '−' : '') + fmt(Math.abs(Number(n) || 0));
    const MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const MON3 = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
    const tz = d => new Date(d).toLocaleString('sv-SE', { timeZone: 'Asia/Tashkent' }).replace(' ', 'T');
    const today = () => tz(Date.now()).slice(0, 10);
    const dS = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${Number(m[3])}-${MON3[Number(m[2]) - 1]}` : '—'; };
    const dDot = s => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? `${m[3]}.${m[2]}.${m[1]}` : '—'; };
    const ago = iso => { if (!iso) return '—'; const d = tz(iso); const t = today(); return d.slice(0, 10) === t ? `bugun ${d.slice(11, 16)}` : `${dS(d)} ${d.slice(11, 16)}`; };
    const shiftMonth = (ym, k) => { const [y, m] = ym.split('-').map(Number); const d = new Date(Date.UTC(y, m - 1 + k, 1)); return d.toISOString().slice(0, 7); };
    const phoneFmt = p => { const d = String(p || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('998') ? `+${d.slice(0, 3)} ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}` : String(p || ''); };
    const gi = k => { try { const v = window.getItem(window.STORAGE_KEYS[k], []); return Array.isArray(v) ? v : []; } catch { return []; } };
    const roleKey = () => window.MAVR_ROLE_MENU?.roleKeyOf?.(window.getCurrentUser?.()) || '';
    // Rahbar qarori: Student App loginini sotuv menejeri (o'z o'quvchisi), ROP, admin, qabulxona beradi (server tekshiradi)
    // Ilovaga ulanganlik — avtomatik: o'quvchi Student App'ga birinchi kirganda server appConnectedAt/appDevice yozadi
    const dm = iso => { const d = iso ? String(tz(iso)).slice(0, 10) : ''; return d ? `${d.slice(8, 10)}.${d.slice(5, 7)}` : ''; };
    const appOn = ls => !!(ls.appConnectedAt || ls.appLinked || ls.appLastSeen);
    // Server Student App login maydonlarini faqat loginni boshqara oladiganlarga yuboradi; qolganlarda appHidden —
    // «Ulanmagan»/«Login —» deyilmaydi, ilova holati umuman ko'rsatilmaydi (neytral)
    const appHid = ls => !!ls?.appHidden;
    const appLabel = ls => appOn(ls) ? ['Ulangan', dm(ls.appConnectedAt || ls.appLastSeen), ls.appDevice].filter(Boolean).join(' · ') : 'Ulanmagan';
    const appLast = ls => [ls.appLastLoginAt, ls.appLastSeen].filter(Boolean).sort().pop() || '';
    const canAppLogin = () => ['admin', 'boshqaruvchi', 'rop', 'sotuv', 'qabulxona'].includes(roleKey());
    const TAG = { green: 'background: rgba(21,128,61,0.10); color: #15803D', grey: 'background: rgba(22,35,59,0.06); color: #33415C', blue: 'background: rgba(39,81,159,0.10); color: #1D3E7D', red: 'background: rgba(180,35,24,0.10); color: #B42318', amber: 'background: rgba(180,83,9,0.10); color: #9A3412' };
    // To'q (.gd) kartalar uchun teglar — och fon teglari (TAG) u yerda deyarli ko'rinmaydi (2.9:1). WCAG AA: ≥ 4.9:1 (eng och holatda ham).
    const TAG_DARK = { green: 'background: rgba(74,222,128,0.20); color: #BBF7D0; border: 1px solid rgba(187,247,208,0.35)', grey: 'background: rgba(255,255,255,0.16); color: #FFFFFF; border: 1px solid rgba(255,255,255,0.28)' };
    const tagDark = (t, c = 'grey') => `<span data-o2-apptag="${c}" style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; ${TAG_DARK[c] || TAG_DARK.grey}; white-space: nowrap">${esc(t)}</span>`;
    const tag = (t, c = 'grey') => `<span style="font-size: 12px; font-weight: 700; padding: 4px 9px; border-radius: 8px; ${TAG[c]}; white-space: nowrap">${esc(t)}</span>`;
    const SVG = (d, size = 17, stroke = 'currentColor') => `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
    const IC = {
        edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
        coin: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M9.5 10h4a1.5 1.5 0 0 1 0 3h-3a1.5 1.5 0 0 0 0 3h4"/>',
        file: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h5"/>',
        fire: '<path d="M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-3 2-4 2-7 1 1 2 2 3 2 0-2 0-3 0-5z"/>',
        book: '<path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z"/><path d="M4 19V5"/>',
        cup: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5v2a3 3 0 0 0 3 3M16 6h3v2a3 3 0 0 1-3 3M10 17h4M12 13v4M8 21h8"/>',
        check: '<path d="M5 12l5 5L20 7"/>',
        x: '<path d="M6 6l12 12M18 6L6 18"/>',
        phone: '<rect x="7" y="2" width="10" height="20" rx="3"/><path d="M11 18h2"/>',
        bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
        down: '<path d="M6 9l6 6 6-6"/>',
    };
    const SECT = (title, body, right = '', extra = '') => `<section class="g" style="border-radius: 24px; padding: 20px 22px; ${extra}"><div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${esc(title)}</h2>${right}</div>${body}</section>`;
    const LINE = 'border-top: 1px solid rgba(22,35,59,0.07)';
    const avatar = (name, src, size) => shell()?.studentAvatar ? shell().studentAvatar(name, src || '', size) : '';
    const LIFE = { active: ['Faol', 'green'], trial: ['Sinovda', 'blue'], frozen: ['Muzlatilgan', 'blue'], left: ['Tark etgan', 'red'], graduated: ['Tamomlagan', 'grey'], unassigned: ['Guruhsiz', 'grey'] };
    const WD = ['', 'Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'];
    const PM = { cash: 'Naqd', card: 'Karta', bank: "O'tkazma", payme: 'Payme', click: 'Click', uzum: 'Uzum', humo: 'Humo', yonda: 'Yonda (2+6)' };
    const CAT = { '2+6': '2+6 dasturi', kasblar: 'Kelajak kasblari', 'ilm-fan': 'Ilm-fan', naqd: "Naqd to'lovchi" };

    // ── Umumiy: ma'lumot yig'ish ───────────────────────────────────────────
    const ST = { tab: 'main', id: null, cache: null };
    async function load(id) {
        const mk = today().slice(0, 7);
        const local = gi('students').find(s => s.id === id) || {};
        const [d, prev, rows, book, appSt] = await Promise.all([api(`/api/students/${encodeURIComponent(id)}`),
            api(`/api/students/${encodeURIComponent(id)}?month=${shiftMonth(mk, -1)}`).catch(() => null),
            api(`/api/students?${new URLSearchParams({ q: id, pageSize: '5' })}`).catch(() => null),
            // Kitob: yagona manba — Kitoblar oqimi (server/services/books.js forStudent); eski mahalliy belgi server javobida (legacy)
            api(`/api/books/student/${encodeURIComponent(id)}`).catch(() => null),
            api(`/api/students/${encodeURIComponent(id)}/app-stats`).catch(() => null)]);
        const mems = (d.groups || []).flatMap(g => (g.memberships || []).map(m => ({ g, m })));
        const ledgers = await Promise.all(mems.map(({ g, m }) => api(`/api/groups/${encodeURIComponent(g.id)}/members/${encodeURIComponent(m.id)}/ledger`).then(r => ({ g, m, r })).catch(() => ({ g, m, r: null }))));
        const loc = withApp(id, local, d.app, d.permissions);
        // Student App'dan kelgan statistika (coin, seriya, reyting, darslar) — ruxsati borlarga
        if (appSt && appSt.connected && !loc.appHidden) Object.assign(loc, { coins: appSt.coins, coinsWeek: appSt.coinsWeek, streak: appSt.streak, streakBest: appSt.streakBest, roadmapDone: appSt.roadmapDone, lastLessonTitle: appSt.lastLessonTitle, groupRank: appSt.groupRank, centerRank: appSt.centerRank, homeworkPct: appSt.homeworkPct, wordsLearned: appSt.wordsLearned, lessonStats: appSt.lessonStats, appGames: appSt.games, appLastActivityAt: appSt.lastActivityAt });
        return { d, prev, ledgers, row: rows?.data?.find(x => x.id === id) || null, local: loc, book };
    }
    // Student App holati — server profilidagi (bazadagi) qiymat lokal keshdan ustun: aylantirishdan yoki o'quvchi birinchi
    // kirganidan keyin profil sahifa yangilanmasdan darhol «Login berildi ✓» / «Ulangan · sana · qurilma» ko'rsatadi.
    // Lokal kesh ham yangilanadi (ro'yxat/boshqa ekranlar ham eskirmasin).
    function withApp(id, local, app, perms) {
        if (perms && perms.canAppLogin === false) {
            const { login: _l, hasAppPassword: _h, appConnectedAt: _c, appLastLoginAt: _a, appDevice: _d, appLoginNotice: _n, appLastSeen: _s, appLinked: _k, studentAppLogin: _o, ...rest } = local;
            return { ...rest, appHidden: true };
        }
        if (!app || typeof app !== 'object') return local;
        const merged = { ...local, login: app.login || '', hasAppPassword: !!app.hasAppPassword, appConnectedAt: app.appConnectedAt || null,
            appLastLoginAt: app.appLastLoginAt || null, appDevice: app.appDevice || '', appLoginNotice: app.appLoginNotice || null };
        try {
            const list = gi('students');
            if (list.some(z => z.id === id)) window.setCachedItem?.(window.STORAGE_KEYS.students, list.map(z => z.id === id ? { ...z, login: merged.login, hasAppPassword: merged.hasAppPassword,
                appConnectedAt: merged.appConnectedAt, appLastLoginAt: merged.appLastLoginAt, appDevice: merged.appDevice, appLoginNotice: merged.appLoginNotice } : z));
        } catch { /* kesh ixtiyoriy */ }
        return merged;
    }
    // Kitob holati (profil): oqim bo'lsa oqimdan, bo'lmasa (server javob bermasa) eski mahalliy belgi
    const BOOK_STATE = { menejerda: 'puli menejerda', topshirildi: 'puli qabulxonaga topshirildi', qabul: 'puli qabul qilindi — berish kutilmoqda' };
    const BOOK_SHORT = { menejerda: 'Pul menejerda', topshirildi: 'Qabulxonaga topshirildi', qabul: 'Berishga tayyor' };
    function bookInfo(x) {
        const b = x.book, ls = x.local || {};
        if (!b) return { given: !!ls.bookGiven, label: ls.bookGiven ? 'Berilgan' : '—', when: '', canGive: false };
        const lg = b.lastGiven;
        const when = lg?.givenAt ? dS(String(lg.givenAt).slice(0, 10)) : '';
        if (b.given) return { given: true, label: lg ? `Berilgan · ${lg.label.split(' ').slice(-2).join(' ')}` : 'Berilgan (eski belgi)', when: lg ? when : 'eski belgi', canGive: b.canGive, giveOrderId: b.giveOrderId, open: b.open };
        return { given: false, label: b.open ? BOOK_SHORT[b.open.state] || b.open.state : '—', when: '', canGive: b.canGive, giveOrderId: b.giveOrderId, open: b.open };
    }
    const entTitle = e => ['charge', 'debit'].includes(e.kind) ? (e.note || `${e.groupName || ''} — hisob`) : e.kind === 'payment' ? [PM[e.method] || e.method || "To'lov", (e.note || '').replace(/\s*\(.*\)$/, '').replace(/^2\+6 — /, '')].filter(Boolean).join(' · ') : (e.note || ({ refund: 'Qaytarish', adjust: "Boshlang'ich balans", credit: 'Kredit' }[e.kind] || e.kind));
    const plus = e => ['payment', 'credit'].includes(e.kind) || (e.kind === 'adjust' && e.amount > 0);
    function entries(x) {
        return x.ledgers.flatMap(({ g, r }) => (r?.entries || []).map(e => ({ ...e, groupName: g.name }))).filter(e => !e.voided && Number(e.amount))
            .sort((a, b) => String(b.date).localeCompare(String(a.date)) || Number(b.id) - Number(a.id));
    }
    const entRow = e => { const p = plus(e); return `<div style="display: flex; align-items: center; gap: 12px; padding: 11px 0; ${LINE}"><span style="width: 30px; height: 30px; border-radius: 10px; ${p ? 'background: rgba(21,128,61,0.12); color: #15803D' : 'background: rgba(22,35,59,0.06); color: #33415C'}; display: flex; align-items: center; justify-content: center">${SVG(p ? IC.coin : IC.file, 15)}</span><div style="flex: 1"><div style="font-weight: 600; font-size: 13.5px">${esc(entTitle(e))}</div><div style="font-size: 12px; color: #4A5873">${esc(dS(e.date))}</div></div><b style="color: ${p ? '#15803D' : '#16233B'}">${p ? '+' : '−'}${fmt(Math.abs(e.amount))}</b></div>`; };
    function attLessons(x) {
        const all = [...(x.prev?.groups || []), ...(x.d.groups || [])].flatMap(g => (g.attendance?.lessons || []).filter(l => l.status !== 'future' && l.status !== 'unmarked'));
        const seen = new Set(); return all.filter(l => !seen.has(l.date) && seen.add(l.date)).sort((a, b) => a.date.localeCompare(b.date));
    }
    const attChip = l => { const st = { present: 'background: #27519F; color: #FFFFFF', late: 'background: rgba(180,83,9,0.14); color: #9A3412', absent: 'background: rgba(180,35,24,0.12); color: #B42318', excused: 'background: rgba(22,35,59,0.08); color: #33415C' }[l.status] || 'background: rgba(22,35,59,0.06); color: #33415C'; const n = Number(l.date.slice(8, 10)); return `<span title="${esc(l.date)}" style="width: 30px; height: 30px; border-radius: 9px; display: flex; align-items: center; justify-content: center; font-size: 12px; font-weight: 700; ${st}">${n}</span>`; };

    function header(x) {
        const d = x.d, s = d.student || {}, row = x.row || {};
        const g = (d.groups || []).find(z => (z.memberships || []).some(m => m.status !== 'archived')) || d.groups?.[0];
        const life = LIFE[row.lifecycle] || LIFE[g ? 'active' : 'unassigned'];
        const is26 = !!d.twoSix;
        const school = x.local.school || x.local.schoolName || '';
        const bal = d.balance?.amount;
        const balHtml = bal == null ? `<b>—</b><div style="font-size: 11.5px; color: #4A5873">Aniqlanmagan</div>` : bal < 0 ? `<b style="color: #B42318">−${fmt(Math.abs(bal))} so'm</b><div style="font-size: 11.5px; color: #4A5873">Qarzdor</div>` : bal > 0 ? `<b style="color: #15803D">+${fmt(bal)} so'm</b><div style="font-size: 11.5px; color: #4A5873">Avans</div>` : `<b>0 so'm</b><div style="font-size: 11.5px; color: #4A5873">To'langan</div>`;
        const line2 = g ? [g.name, g.teacher, [(g.weekdays || []).map(w => WD[w]).join('-'), g.time].filter(Boolean).join(' '), row.managerName ? `menejer ${row.managerName}` : ''].filter(Boolean).join(' · ') : 'Guruhga biriktirilmagan';
        const canPay = ['admin', 'rop', 'qabulxona'].includes(roleKey()) && (d.groups || []).some(z => (z.memberships || []).some(m => m.status !== 'archived'));
        const canEdit = ['admin', 'rop'].includes(roleKey());
        return `<section class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="display: flex; gap: 18px; align-items: center">${avatar(s.name, s.avatarUrl, 84)}<div style="flex: 1"><div style="display: flex; gap: 8px; align-items: center"><h2 class="h" style="margin: 0; font-size: 24px">${esc(s.name)}</h2>${is26 ? tag('2+6', 'blue') : ''}${tag(life[0], life[1])}</div><div style="font-size: 13.5px; color: #33415C; margin-top: 6px">${esc(['ID ' + String(row.serialCode || s.id || '').replace(/^(s_\w{4})\w+$/, '$1…'), phoneFmt(s.phone), school].filter(x => x && x !== 'ID ').join(' · '))}</div><div style="font-size: 13.5px; color: #33415C; margin-top: 3px">${esc(line2)}</div></div><div style="text-align: right">${balHtml}<div style="display: flex; gap: 8px; margin-top: 10px">${canEdit ? `<button type="button" data-o2-edit class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">${SVG(IC.edit)}Tahrirlash</button>` : ''}${canPay ? `<button type="button" data-o2-pay style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28)">${SVG(IC.coin, 18, '#FFFFFF')}To'lov qabul qilish</button>` : ''}</div></div></div></section>`;
    }
    const TABS = [['main', 'Umumiy'], ['pay', "To'lovlar"], ['att', 'Davomat'], ['app', 'Ilova'], ['notes', 'Izohlar'], ['hist', 'Tarix']];
    const tabs = cur => `<div class="g" role="tablist" style="display: flex; gap: 4px; padding: 5px; border-radius: 16px; align-self: flex-start; flex-wrap: wrap">${TABS.map(([k, l]) => `<a href="#" role="tab" data-o2-tab="${k}" aria-selected="${k === cur}" style="height: 36px; padding: 0 14px; border-radius: 12px; display: flex; align-items: center; gap: 6px; font-size: 13.5px; font-weight: ${k === cur ? 700 : 500}; ${k === cur ? 'background: #16233B; color: #FFFFFF' : 'color: #33415C'}">${l}${k === 'app' && cur === 'app' ? '<span style="font-size: 11.5px; opacity: .75">yangi</span>' : ''}</a>`).join('')}</div>`;

    function aside(x) {
        const d = x.d, s = d.student || {}, ls = x.local;
        const app = appOn(ls), hid = appHid(ls);
        const login = ls.login || ls.studentAppLogin || '';
        const g = (d.groups || [])[0];
        const m0 = (g?.memberships || [])[0];
        const bk = bookInfo(x);
        const kpi = (ic, label, v) => `<div style="display: grid; gap: 4px; padding: 14px; border-radius: 16px; background: rgba(255,255,255,0.12)"><span style="display: flex; gap: 6px; align-items: center; font-size: 12px; color: #D5E1F7">${SVG(ic, 14, '#D5E1F7')}${label}</span><b class="h" style="font-size: 22px">${esc(v)}</b></div>`;
        const appCard = `<section class="gd" style="border-radius: 24px; padding: 20px; color: #FFFFFF; display: grid; gap: 12px"><div style="display: flex; justify-content: space-between; align-items: center"><b class="h" style="font-size: 17px">Student App</b>${hid ? '' : app ? tagDark(appLabel(ls), 'green') : tagDark('Ulanmagan', 'grey')}</div><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px">${kpi(IC.coin, 'Coin', ls.coins != null ? fmt(ls.coins) : '—')}${kpi(IC.fire, 'Seriya', ls.streak != null ? `${ls.streak} kun` : '—')}${kpi(IC.book, "Yo'l xaritasi", `${ls.roadmapDone ?? '—'}/48`)}${kpi(IC.cup, 'Guruhda', ls.groupRank ? '#' + ls.groupRank : '#—')}</div>${hid ? '' : `<span style="font-size: 12.5px; color: #D5E1F7">Oxirgi kirish: ${esc(appLast(ls) ? ago(appLast(ls)) : '—')} · login: ${esc(login || '—')}</span>`}${!hid && ls.appLoginNotice?.text ? `<span data-o2-notice style="font-size: 12.5px; padding: 8px 10px; border-radius: 12px; background: rgba(255,255,255,0.16); color: #FFFFFF">⚠ ${esc(ls.appLoginNotice.text)}</span>` : ''}${canAppLogin() && !hid ? `<button type="button" data-o2-login style="height: 40px; border-radius: 12px; border: 0; background: #FFFFFF; color: #1D3E7D; font-weight: 700; font-size: 13.5px">${login ? 'Login berildi ✓ · parolni yangilash' : 'Ilovaga login berish'}</button>` : ''}</section>`;
        const steps0 = [['Guruhga qo\'shildi', m0?.startDate ? dS(m0.startDate) : '', !!m0], ['Login berildi', login ? '' : '', !!login], ["Ilova o'rnatildi va kirdi", app ? appLabel(ls).replace(/^Ulangan · /, '') : '', app], [`Kitob berildi${g?.course ? '' : ''} (1-qism · 40 000)`, bk.when, bk.given], ['Ota-ona botga ulandi', '', !!ls.parentBotLinked]];
        // Ilova-login qadamlari faqat ruxsati borlarga (aks holda «bajarilmagan» bo'lib noto'g'ri ko'rinardi)
        const steps = hid ? steps0.filter(st0 => !['Login berildi', "Ilova o'rnatildi va kirdi"].includes(st0[0])) : steps0;
        const done = steps.filter(x2 => x2[2]).length;
        const stepRow = ([t, when, ok]) => `<div style="display: flex; gap: 10px; align-items: center; padding: 9px 0; ${LINE}; font-size: 13.5px"><span style="width: 24px; height: 24px; border-radius: 12px; background: ${ok ? '#15803D' : 'rgba(22,35,59,0.08)'}; display: flex; align-items: center; justify-content: center">${ok ? SVG(IC.check, 14, '#FFFFFF') : ''}</span><span style="flex: 1">${esc(t)}</span><span style="font-size: 12px; color: #4A5873">${esc(ok ? (when || '✓') : '—')}</span></div>`;
        const startCard = SECT('Boshlash holati', steps.map(stepRow).join('') + (bk.canGive ? `<button type="button" data-o2-book="${esc(bk.giveOrderId)}" style="margin-top: 10px; width: 100%; height: 40px; border-radius: 12px; border: 0; background: rgba(39,81,159,0.10); color: #1D3E7D; font-weight: 700">Kitob berildi</button>` : !bk.given && bk.open ? `<div style="margin-top: 10px; font-size: 12.5px; color: #4A5873">Kitob ${esc(BOOK_STATE[bk.open.state] || bk.open.state)} · <a href="#" data-o2-books style="font-weight: 600">Kitoblar</a></div>` : ''), `<b style="font-size: 13px; color: ${done === steps.length ? '#15803D' : '#9A3412'}">${done}/${steps.length}</b>`);
        const ts = d.twoSix;
        const link = (k, v, attr = '') => `<a href="#" ${attr} style="display: flex; justify-content: space-between; padding: 10px 0; ${LINE}; font-size: 13.5px; color: #16233B"><span>${esc(k)}</span><span style="color: #27519F; font-weight: 600">${esc(v)}</span></a>`;
        const tsRow = ts ? `<div style="display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 10px 0; ${LINE}; font-size: 13.5px"><span>2+6 faollashgan sana${ts.activatedAt && ts.by ? `<div style="font-size: 12px; color: #4A5873">${esc(ts.by)} · ${esc(dDot(String(ts.at || '').slice(0, 10)))}</div>` : ''}</span><span style="display: flex; align-items: center; gap: 8px">${ts.activatedAt ? `<b>${esc(dDot(ts.activatedAt))}</b>` : `<b style="color: #B42318; font-size: 12.5px">Kiritilmagan — oʻqituvchiga hisoblanmaydi</b>`}${ts.canEdit ? `<button type="button" data-o2-ts style="height: 32px; padding: 0 10px; border-radius: 10px; border: 1px solid rgba(22,35,59,0.12); background: #FFFFFF; font-size: 12.5px; font-weight: 600; color: #16233B">${ts.activatedAt ? 'Oʻzgartirish' : 'Kiritish'}</button>` : ''}</span></div>` : '';
        const asst = ls.assistantTeacherId ? (gi('teachers').find(t => t.id === ls.assistantTeacherId)?.name || '—') : '—';
        const rel = SECT("Bog'liq", tsRow + link('Lid', x.row?.leadRef ? 'Sotuv kartasi' : '—', 'data-o2-lead') + (g ? link('Guruh', g.name, `data-o2-grp="${esc(g.id)}"`) : link('Guruh', '—')) + link('Kitob', bk.label, 'data-o2-books') + link('Ota-ona', phoneFmt(x.local.parentPhone || '') || '—') + link('Yordamchi ustoz', asst));
        return `<aside style="width: 330px; display: flex; flex-direction: column; gap: 14px">${appCard}${startCard}${rel}</aside>`;
    }

    function mainBody(x) {
        const e = entries(x).slice(0, 4);
        const ledger = SECT('Hisob-kitob (kassa jurnali)', e.map(entRow).join('') || `<div style="padding: 11px 0; ${LINE}; font-size: 13px; color: #4A5873">Hali yozuv yo'q</div>`, `<a href="#" data-o2-tab="pay" style="font-size: 13px; font-weight: 600">Hammasi</a>`);
        const ls = attLessons(x); const pres = ls.filter(l => l.status === 'present' || l.status === 'late').length;
        const mk = today().slice(0, 7); const pm = shiftMonth(mk, -1);
        const att = SECT(`Davomat · ${MON[Number(pm.slice(5)) - 1]}–${MON[Number(mk.slice(5)) - 1]}`, `<div style="display: flex; flex-wrap: wrap; gap: 6px">${ls.map(attChip).join('') || '<span style="font-size: 13px; color: #4A5873">Belgilangan dars yo\'q</span>'}</div>${x.d.twoSix ? '<p style="font-size: 12.5px; color: #4A5873; margin: 12px 0 0">2+6 subsidiyasi kelgan darslar soniga qarab hisoblanadi (3–8-oy).</p>' : ''}`, `<b style="font-size: 13px">${pres}/${ls.length}</b>`);
        return `<div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px">${ledger}${att}</div>`;
    }
    function payBody(x) {
        const all = entries(x);
        return `<div style="display: grid; grid-template-columns: 1.2fr 1fr; gap: 14px">${SECT("To'lovlar va hisob", all.map(entRow).join('') || `<div style="padding: 11px 0; ${LINE}; font-size: 13px; color: #4A5873">Hali yozuv yo'q</div>`)}${SECT('Guruhlar balansi', (x.d.groups || []).map(g => `<div style="display: flex; justify-content: space-between; align-items: center; padding: 10px 0; ${LINE}; font-size: 13.5px"><span><b>${esc(g.name)}</b><div style="font-size: 12px; color: #4A5873">Oylik narx ${fmt(g.price?.effective ?? g.price)}</div></span><b style="color: ${(g.balance?.amount ?? 0) < 0 ? '#B42318' : (g.balance?.amount ?? 0) > 0 ? '#15803D' : '#16233B'}">${signed(g.balance?.amount ?? 0)} so'm</b></div>`).join('') || `<div style="font-size: 13px; color: #4A5873">Guruhga biriktirilmagan</div>`)}</div>`;
    }
// D-O2h: To'lovlar — 6 ko'rsatkich va oylar jadvali (Oy · Summa · Chegirma · Holat · To'landi · Kech. · Qabul qildi · Menejer · Qoldiq)
    function payBody2(x) {
        const MONU = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
        const all = x.ledgers.flatMap(({ g, r }) => (r?.entries || []).map(e => ({ ...e, groupName: g.name }))).filter(e => !e.voided && Number(e.amount));
        const charges = all.filter(e => e.kind === 'charge').sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const credits = all.filter(e => e.kind !== 'charge' && plus(e)).sort((a, b) => String(a.date).localeCompare(String(b.date)));
        const discounts = all.filter(e => /discount/i.test(e.kind));
        let pool = credits.map(c => ({ ...c, left: Math.abs(Number(c.amount)) }));
        const t0 = today();
        const rowsData = charges.map(c => {
            const amt = Math.abs(Number(c.amount)); let need = amt; const by = [];
            for (const p0 of pool) { if (!need) break; if (p0.left <= 0) continue; const take = Math.min(need, p0.left); p0.left -= take; need -= take; by.push(p0); }
            const paid = amt - need; const last = by[by.length - 1];
            const late = need > 0 ? Math.max(0, Math.round((new Date(t0) - new Date(c.date)) / 864e5)) : 0;
            return { c, amt, paid, rest: need, last, late };
        }).reverse();
        const totalPaid = credits.reduce((a, c) => a + Math.abs(Number(c.amount)), 0);
        const debt = rowsData.reduce((a, r0) => a + r0.rest, 0);
        const g0 = x.d.groups?.[0]; const price = g0?.price || x.ledgers[0]?.r?.price?.effective || x.ledgers[0]?.r?.price?.course || 0;
        const lessonsM = (g0?.attendance?.lessons || []).length || 12;
        const m0 = (g0?.memberships || [])[0];
        const kpi = (k, v, sub, bg = 'rgba(255,255,255,.6)', col = '#16233B') => `<div style="flex:1;border-radius:14px;padding:10px 12px;background:${bg}"><div style="font-size:10.5px;font-weight:700;color:#8A97AE">${k}</div><b style="font-size:15px;font-weight:600;white-space:nowrap;color:${col}">${v}</b>${sub ? `<div style="font-size:10.5px;color:#8A97AE">${sub}</div>` : ''}</div>`;
        const dLong = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])}-${MONU[Number(m[2]) - 1].toLowerCase()} ${m[1]}` : '—'; };
        const bal = (x.d.balance?.amount ?? -debt);
        const kpis = `<div style="display:flex;gap:10px">${kpi('BOSHLAGAN SANA', dLong(m0?.startDate))}${kpi('OYLIK NARX', fmt(price))}${kpi('1 DARS NARXI', price ? fmt(Math.round(price / lessonsM)) : '—', `${MONU[Number(t0.slice(5, 7)) - 1].toLowerCase()} · ${lessonsM} dars`)}${kpi('TO‘LANGAN', fmt(totalPaid), 'shu kungacha', '#E3F5EA', '#1F8A5B')}${kpi('UMUMIY QARZ', debt ? '−' + fmt(debt) : '0', '', '#FCE7E7', '#D64545')}${kpi('BALANS', bal > 0 ? '+' + fmt(bal) : bal < 0 ? '0' : '0', bal < 0 ? 'qarzdor' : bal > 0 ? 'avans' : '', '#E6EEFB', '#3568C4')}</div>`;
        const COLS = 'grid-template-columns:112px 58px 60px 74px 60px 52px 76px 76px 1fr';
        const head = `<div style="display:grid;${COLS};gap:8px;justify-items:center;font-size:10.5px;font-weight:600;color:#6B7A95;letter-spacing:.02em;padding:0 12px"><span style="justify-self:start">OY</span><span>SUMMA</span><span>CHEGIRMA</span><span>HOLAT</span><span>TO‘LANDI</span><span>KECH.</span><span>QABUL QILDI</span><span>MENEJER</span><span>QOLDIQ</span></div>`;
        const dash = '<span style="color:#C5CEDD">—</span>';
        const mgr = x.row?.managerName;
        const row = (r0, i) => {
            const m = Number(String(r0.c.date).slice(5, 7)); const day = Number(String(r0.c.date).slice(8, 10));
            const disc = discounts.find(d0 => String(d0.date).slice(0, 7) === String(r0.c.date).slice(0, 7));
            const st = r0.rest === 0 ? ['#1F9D55', "To'langan"] : r0.paid > 0 ? ['#E0A400', 'Qisman'] : ['#D64545', 'Qarzdor'];
            const first = i === rowsData.length - 1;
            return `<div style="display:grid;${COLS};gap:8px;align-items:center;justify-items:center;text-align:center;padding:9px 12px;border-radius:12px;background:rgba(255,255,255,.55);font-size:12.5px"><span style="justify-self:start;text-align:left;display:flex;flex-direction:column;gap:1px"><span style="font-size:13.5px;font-weight:600;color:#16233B">${MONU[m - 1]}</span><span style="font-size:11px;color:#8A97AE">${day}-${MONU[m - 1].toLowerCase()}dan · ${esc(r0.c.groupName || '')}</span></span><span style="font-weight:600;color:#33415C;font-variant-numeric:tabular-nums">${fmt(r0.amt)}</span>${disc ? `<span style="color:#33415C;font-variant-numeric:tabular-nums">−${fmt(Math.abs(disc.amount))}</span>` : dash}<span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:#33415C"><span style="width:6px;height:6px;border-radius:50%;background:${st[0]}"></span>${st[1]}</span>${r0.paid ? `<span style="font-variant-numeric:tabular-nums;color:#1F8A5B;font-weight:600">${fmt(r0.paid)}</span>` : dash}${r0.late ? `<span style="color:#8A97AE;font-variant-numeric:tabular-nums">${r0.late} kun</span>` : dash}${r0.last ? `<span style="font-size:11.5px;color:#16233B;font-weight:600">${esc(String(r0.last.createdBy || '').split(' ')[0] || '—')}</span>` : dash}${first && mgr ? `<span style="font-size:11.5px;font-weight:600;color:#16233B">${esc(String(mgr).split(' ')[0])}</span>` : dash}<span style="white-space:nowrap;font-weight:600;color:${r0.rest ? '#C24141' : '#1F8A5B'};font-variant-numeric:tabular-nums">${r0.rest ? '−' + fmt(r0.rest) : '0'}</span></div>`;
        };
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:16px">To‘lovlar</b></div>${kpis}${head}${rowsData.map(row).join('') || '<div style="padding:12px;color:#4A5873;font-size:13px">Hali hisob yozilmagan</div>'}</section>`;
    }

// D-O2i: Davomat — 8 oy tugmalari, kurs progressi, kalendar, sabab
    function attBody2(x) {
        const MONU = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
        const g0 = x.d.groups?.[0]; const m0 = (g0?.memberships || [])[0];
        const cur = today().slice(0, 7);
        const start = String(m0?.startDate || g0?.startDate || cur).slice(0, 7);
        const months = Array.from({ length: 8 }, (_, i) => shiftMonth(start, i));
        const sel = ST.attM && months.includes(ST.attM) ? ST.attM : (months.includes(cur) ? cur : months[months.length - 1]);
        const src = sel === cur ? x.d : (x.attD && x.attD.__m === sel ? x.attD : null);
        const lessons = src ? (src.groups || []).flatMap(g => (g.attendance?.lessons || []).map(l => ({ ...l, gname: g.name }))) : [];
        const curIdx = months.indexOf(cur);
        const came = lessons.filter(l => ['present', 'late'].includes(l.status)).length;
        const miss = lessons.filter(l => ['absent', 'excused'].includes(l.status)).length;
        const left = lessons.filter(l => l.status === 'future' || (l.date > today())).length;
        const pct = came + miss ? Math.round(came / (came + miss) * 100) : null;
        const prog = months.map((_, i) => `<span style="width:18px;height:5px;border-radius:3px;background:${i <= curIdx ? '#16233B' : 'rgba(22,35,59,.12)'}"></span>`).join('');
        const mBtn = (mk, i) => { const on = mk === sel; const fut = mk > cur; const nm = MONU[Number(mk.slice(5)) - 1];
            return fut ? `<button type="button" disabled style="flex:1;height:52px;border-radius:12px;border:0;background:transparent;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px"><span style="font-size:13px;color:#B3BDCE">${nm}</span><span style="width:4px;height:4px;border-radius:50%;background:#D5DCE7"></span></button>`
                : `<button type="button" data-o2-attm="${mk}" style="flex:1;height:52px;border-radius:12px;border:0;cursor:pointer;${on ? 'background:#fff;box-shadow:0 2px 8px rgba(22,35,59,.10)' : 'background:transparent'};display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px"><b style="font-size:13px;${on ? 'color:#16233B' : 'font-weight:600;color:#33415C'}">${nm}</b><span style="font-size:10.5px;${on ? 'color:#3568C4;font-weight:600' : 'color:#8A97AE'}">${on ? `${came} / ${came + miss}` : ''}</span></button>`; };
        const stat = (dot, l, v, col = '#16233B') => `<div style="flex:1;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.06)">${dot ? `<span style="width:8px;height:8px;border-radius:50%;background:${dot}"></span>` : ''}<span style="font-size:12.5px;color:#6B7A95;flex:1">${l}</span><b class="h" style="font-size:20px;color:${col}">${v}</b></div>`;
        const [y, m] = sel.split('-').map(Number); const days = new Date(y, m, 0).getDate(); const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
        const byDate = new Map(lessons.map(l => [l.date, l]));
        const REASON = { sick: 'Kasal', family: 'Oilaviy', none: 'Sababsiz' };
        const cells = Array.from({ length: first }, () => '<div></div>').join('') + Array.from({ length: days }, (_, i) => {
            const dt = `${sel}-${String(i + 1).padStart(2, '0')}`; const l = byDate.get(dt);
            if (!l) return `<div style="height:62px;border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;justify-content:space-between"><div><span style="font-size:13px;font-weight:500;color:#B3BDCE">${i + 1}</span></div></div>`;
            const ok = ['present', 'late'].includes(l.status), no = ['absent', 'excused'].includes(l.status);
            const ic = ok ? '<span style="width:18px;height:18px;border-radius:50%;background:#E6F4EC;color:#2E9E6A;font-size:11px;display:flex;align-items:center;justify-content:center">✓</span>' : no ? '<span style="width:18px;height:18px;border-radius:50%;background:#FBEAEA;color:#D64545;font-size:11px;display:flex;align-items:center;justify-content:center">✕</span>' : '';
            const why = no ? (REASON[l.reason] || l.note || 'Sababsiz') : '';
            return `<div title="${esc([l.gname, why, l.markedBy].filter(Boolean).join(' · '))}" style="height:62px;border-radius:12px;padding:8px 10px;display:flex;flex-direction:column;justify-content:space-between;background:#fff;border:1px solid rgba(22,35,59,.06)"><div style="display:flex;justify-content:space-between;align-items:center"><span style="font-size:13px;font-weight:600;color:#16233B">${i + 1}</span>${ic}</div><span style="font-size:10.5px;color:#8A97AE;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc([l.gname, why].filter(Boolean).join(' · '))}</span></div>`;
        }).join('');
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:17px;color:#16233B">Davomat</b><div style="display:flex;align-items:center;gap:10px"><span style="font-size:12px;color:#8A97AE">Kurs</span><div style="display:flex;gap:3px">${prog}</div><b style="font-size:12.5px;color:#16233B">${Math.max(1, curIdx + 1)}-oy <span style="color:#8A97AE;font-weight:500">/ 8</span></b></div></div><div role="tablist" aria-label="Kurs oylari" style="display:flex;gap:2px;padding:4px;border-radius:16px;background:rgba(22,35,59,.045)">${months.map(mBtn).join('')}</div>${src ? `<div style="display:flex;gap:10px">${stat('#2E9E6A', 'Keldi', came)}${stat('#D64545', 'Kelmadi', miss)}${stat('#B3BDCE', 'Qoldi', left)}${stat('', 'Davomat', pct == null ? '—' : pct + '%', '#1D3E7D')}</div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${['Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'].map(w => `<span style="text-align:center;font-size:11px;font-weight:600;color:#8A97AE">${w}</span>`).join('')}${cells}</div>` : '<div style="padding:14px;color:#4A5873;font-size:13px">Yuklanmoqda…</div>'}</section>`;
    }

// D-O2k: Kitob — qismlar, berilgan sana, to'lov, kim berdi, ⋮
    function bookBody2(x) {
        const b = x.book || {}; const parts = b.parts || [];
        const ST_L = { tolanmagan: ["To'lanmagan", '#D64545'], menejerda: ['Puli menejerda', '#E0A400'], topshirildi: ['Qabulxonada', '#E0A400'], qabul: ["To'langan", '#1F9D55'], berildi: ['Berildi', '#1F9D55'] };
        const got = parts.filter(p0 => p0.givenAt || p0.state === 'berildi').length;
        const paid = parts.filter(p0 => ['qabul', 'berildi'].includes(p0.state)).length;
        const owe = parts.filter(p0 => ['menejerda', 'topshirildi'].includes(p0.state)).length;
        const next = parts.find(p0 => !(p0.givenAt || p0.state === 'berildi'));
        const stat = (dot, l, v, fs = 20) => `<div style="flex:1;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.06)"><span style="width:8px;height:8px;border-radius:50%;background:${dot}"></span><span style="font-size:12.5px;color:#6B7A95;flex:1">${l}</span><b class="h" style="font-size:${fs}px;white-space:nowrap;color:#16233B">${v}</b></div>`;
        const COLS = 'grid-template-columns:minmax(0,1.5fr) 100px 110px 120px 1fr 28px';
        const dash = '<span style="color:#C5CEDD">—</span>';
        const row = (p0, i) => { const st = ST_L[p0.givenAt ? 'berildi' : p0.state] || [p0.state, '#8A97AE'];
            return `<div style="display:grid;${COLS};gap:8px;align-items:center;justify-items:center;padding:10px 12px;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.06);font-size:12.5px;color:#33415C"><span style="justify-self:start;display:flex;align-items:center;gap:12px"><span style="width:40px;height:50px;border-radius:8px;background:#fff;border:1px solid rgba(22,35,59,.10);display:flex;align-items:center;justify-content:center;flex-shrink:0"><img src="images/v2/${(p0.givenAt || p0.state === 'berildi') ? 'book-given' : p0 === next ? 'book-next' : 'book-later'}.png" alt="" style="width:34px;height:34px;object-fit:contain"></span><span style="display:flex;flex-direction:column"><b style="font-size:13px;color:#16233B">${i + 1}-qism</b><span style="font-size:11px;color:#8A97AE">${esc(p0.label || '')}</span></span></span>${p0.givenAt ? `<span>${esc(dS(String(p0.givenAt).slice(0, 10)))}</span>` : dash}<span style="display:inline-flex;align-items:center;gap:6px"><span style="width:6px;height:6px;border-radius:50%;background:${st[1]}"></span>${esc(st[0])}</span>${dash}${p0.givenBy ? `<span>${esc(String(p0.givenBy).split(' ')[0])}</span>` : dash}<button type="button" data-o2-bookmenu="${esc(p0.orderId || '')}" aria-label="Amallar" style="border:0;background:transparent;color:#4A5873;cursor:pointer;font-size:16px">⋮</button></div>`; };
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:17px;color:#16233B">Darslik</b><span style="font-size:12px;color:#8A97AE">${parts.length} qism · har biri 2 oyga</span></div><div style="display:flex;gap:10px">${stat('#16233B', 'Olingan', got)}${stat('#2E9E6A', 'To‘langan', fmt(paid * 40000))}${stat('#D64545', 'Qarz', owe ? fmt(owe * 40000) : 0)}${stat('#B3BDCE', 'Keyingisi', next ? `${parts.indexOf(next) + 1}-qism` : '—', 16)}</div><div style="display:grid;${COLS};gap:8px;justify-items:center;padding:0 12px;font-size:10.5px;font-weight:600;color:#6B7A95;letter-spacing:.02em"><span style="justify-self:start">DARSLIK</span><span>BERILGAN</span><span>TO‘LOV</span><span>QABUL QILDI</span><span>BERDI</span><span></span></div>${parts.map(row).join('') || '<div style="padding:12px;color:#4A5873">Kitob ma\'lumoti yo\'q</div>'}</section>`;
    }
    // D-O2m: Tarix — eskidan yangiga, filtr (Hammasi/Lid/O'quvchi/To'lov/Guruh)
    async function histBody2(id) {
        const h = await api(`/api/students/${encodeURIComponent(id)}/audit?limit=99`).catch(e => ({ error: e.message }));
        if (h.error) return SECT('Tarix', `<div style="font-size:13px;color:#B42318">${esc(h.error)}</div>`);
        const KIND = it => /lead/.test(it.kind) ? 'lid' : /pay|ledger|charge|cash|refund/.test(it.kind) ? 'tolov' : /group|member|transfer|freeze|attendance/.test(it.kind) ? 'guruh' : 'oquvchi';
        const f = ST.histF || 'all';
        const items = (h.items || []).filter(it => f === 'all' || KIND(it) === f).sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        const MON3 = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'];
        const seg = (k, l) => `<button type="button" data-o2-hf="${k}" style="padding:0 12px;height:30px;border-radius:9px;border:0;display:flex;align-items:center;font-size:12.5px;cursor:pointer;white-space:nowrap;${f === k ? 'font-weight:600;background:#fff;color:#16233B;box-shadow:0 1px 4px rgba(22,35,59,.12)' : 'font-weight:500;background:transparent;color:#16233B'}">${l}</button>`;
        const row = (it, i) => { const dt = new Date(it.createdAt); const ok = !Number.isNaN(dt.getTime());
            return `<div style="position:relative;display:grid;grid-template-columns:12px 92px 1fr auto;gap:14px;align-items:start;padding-bottom:12px">${i < items.length - 1 ? '<span style="position:absolute;left:5px;top:16px;bottom:-14px;width:2px;background:rgba(22,35,59,.08)"></span>' : ''}<span style="width:12px;height:12px;margin-top:3px;border-radius:50%;background:#16233B;border:2.5px solid #16233B;position:relative;z-index:1"></span><span style="display:flex;flex-direction:column;font-size:12px"><b style="color:#16233B;font-weight:600">${ok ? `${dt.getDate()}-${MON3[dt.getMonth()]}` : ''}</b><span style="color:#8A97AE;font-size:11px">${ok ? `${String(dt.getHours()).padStart(2, '0')}:${String(dt.getMinutes()).padStart(2, '0')}` : ''}</span></span><span style="display:flex;flex-direction:column;gap:4px;min-width:0"><b style="font-size:13px;color:#16233B;font-weight:600">${esc(it.text || it.kind)}</b>${it.groupName ? `<span style="font-size:12px;color:#6B7A95">${esc(it.groupName)}</span>` : ''}</span><span style="font-size:11.5px;color:#6B7A95;white-space:nowrap">${esc(String(it.actor || '').split(' ')[0])}</span></div>`; };
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:17px;color:#16233B">Tarix</b><div style="display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(22,35,59,.05)">${seg('all', 'Hammasi')}${seg('lid', 'Lid')}${seg('oquvchi', 'O‘quvchi')}${seg('tolov', 'To‘lov')}${seg('guruh', 'Guruh')}</div></div><div>${items.map(row).join('') || '<div style="padding:10px 0;color:#4A5873;font-size:13px">Yozuv yo\'q</div>'}</div></section>`;
    }

// D-O2l: Izohlar va xabarlar — filtrlar, ichki izoh yozish, kunlar bo'yicha guruhlangan lenta
    async function notesBody2(id) {
        const [n, mg] = await Promise.all([api(`/api/students/${encodeURIComponent(id)}/notes`).catch(e => ({ error: e.message })), api(`/api/students/${encodeURIComponent(id)}/messages`).catch(() => ({ items: [] }))]);
        const notes = (n.notes || n.items || []).map(x => ({ type: 'izoh', text: x.text || x.body || '', who: x.authorName || x.author || x.actor || '', at: x.createdAt || x.created_at || '' }));
        const msgs = (mg.items || []).map(x => ({ type: x.channel === 'sms' ? 'sms' : x.actor && x.actor !== 'Bot' ? 'telegram' : 'bot', text: x.body, who: x.actor || 'Bot', at: x.createdAt, to: x.recipient === 'parent' ? 'Ota-onaga' : "O'quvchiga", status: x.status }));
        const all = [...notes, ...msgs].sort((a, b) => String(b.at).localeCompare(String(a.at)));
        const f = ST.noteF || 'all';
        const T = { bot: ['Bot', '#1D3E7D'], telegram: ['Telegram', '#2A9FD8'], sms: ['SMS', '#B7791F'], izoh: ['Izoh', '#6B7A95'] };
        const cnt = k => k === 'all' ? all.length : all.filter(x => x.type === k).length;
        const seg = (k, l) => `<button type="button" data-o2-nf="${k}" style="padding:0 12px;height:30px;border-radius:9px;border:0;font-size:12.5px;cursor:pointer;white-space:nowrap;${f === k ? 'font-weight:600;background:#fff;color:#16233B;box-shadow:0 1px 4px rgba(22,35,59,.12)' : 'font-weight:500;background:transparent;color:#16233B'}">${l} ${cnt(k)}</button>`;
        const list = all.filter(x => f === 'all' || x.type === f);
        const dayLbl = at => { const d0 = String(at).slice(0, 10); const t0 = today(); if (d0 === t0) return 'BUGUN'; const y = new Date(t0); y.setDate(y.getDate() - 1); if (d0 === y.toISOString().slice(0, 10)) return 'KECHA'; return dS(d0).toUpperCase(); };
        let last = ''; const rows = list.map(x => { const dl = dayLbl(x.at); const head = dl !== last ? `<span style="font-size:11px;font-weight:600;color:#A3AEC2;letter-spacing:.05em">${esc(dl)}</span>` : ''; last = dl; const [l, c] = T[x.type]; const tm = String(x.at).slice(11, 16);
            return `${head}<div style="display:flex;gap:12px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.06)"><span style="width:34px;height:34px;flex-shrink:0;border-radius:11px;background:${c}14;color:${c};display:flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h16v11H8l-4 4z"/></svg></span><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px"><div style="display:flex;align-items:center;gap:8px;font-size:11.5px;color:#8A97AE"><b style="color:#16233B;font-size:12.5px;font-weight:600">${l}</b>${x.to ? `<span>→ ${esc(x.to)}</span>` : ''}<span style="margin-left:auto">${esc(tm)}</span></div><div style="font-size:12.5px;color:#33415C;line-height:1.45">${esc(x.text)}</div><div style="display:flex;align-items:center;gap:10px;font-size:11px;color:#8A97AE"><span>${esc(String(x.who).split(' ')[0])}</span>${x.status ? `<span style="margin-left:auto;display:inline-flex;align-items:center;gap:5px"><span style="width:6px;height:6px;border-radius:50%;background:${x.status === 'sent' ? '#2E9E6A' : '#D64545'}"></span>${x.status === 'sent' ? 'Yuborildi' : 'Yetmadi'}</span>` : ''}</div></div></div>`; }).join('');
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:17px;color:#16233B">Izohlar va xabarlar</b><div style="display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(22,35,59,.05)">${seg('all', 'Hammasi')}${seg('bot', 'Bot')}${seg('telegram', 'Telegram')}${seg('sms', 'SMS')}${seg('izoh', 'Izoh')}</div></div><div style="display:flex;gap:8px;align-items:center;padding:6px 6px 6px 14px;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.08)"><input data-o2-note placeholder="Ichki izoh yozing…" aria-label="Ichki izoh" style="flex:1;border:0;outline:none;font-size:12.5px;font-family:inherit;background:transparent"><button type="button" data-o2-addnote style="height:32px;padding:0 14px;border-radius:10px;border:0;background:#16233B;color:#fff;font-size:12px;font-weight:600;cursor:pointer">Saqlash</button></div>${n.error ? `<div style="color:#B42318;font-size:13px">${esc(n.error)}</div>` : rows || '<div style="padding:8px 2px;color:#8A97AE;font-size:12.5px">Hozircha yozuv yo‘q</div>'}</section>`;
    }

// D-O2j: Ilova — Student App ko'rsatkichlari, yo'l xaritasi (8 oy), o'yinlar va faollik
    function appBody2(x) {
        const ls = x.local || {}; const hid = appHid(ls); const app = appOn(ls);
        const login = ls.login || ls.studentAppLogin || '';
        if (hid) return SECT('Student App', '<div style="font-size:13px;color:#4A5873">Bu ma’lumotni ko‘rish uchun ruxsat yo‘q</div>');
        const g = x.d.groups?.[0];
        const card = (img, k, v, sub) => `<div style="flex:1;min-width:0;background:#fff;border:1px solid rgba(22,35,59,.06);border-radius:16px;padding:12px 14px;display:flex;align-items:center;gap:10px"><img src="images/v2/${img}" alt="" style="width:36px;height:36px;object-fit:contain" onerror="this.style.display='none'"><div style="display:flex;flex-direction:column;gap:1px;min-width:0"><span style="font-size:11px;color:#6B7A95">${k}</span><b class="h" style="font-size:20px;color:#16233B;line-height:1.1;white-space:nowrap">${v}</b><span style="font-size:10.5px;color:#8A97AE;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${sub}</span></div></div>`;
        const done = Number(ls.roadmapDone) || 0; const monthNow = Math.min(8, Math.floor(done / 12) + 1); const inMonth = done % 12;
        const road = Array.from({ length: 8 }, (_, i) => { const n = i + 1; const bg = n < monthNow ? '#16233B' : n === monthNow && done ? `linear-gradient(90deg,#3568C4 ${Math.round(inMonth / 12 * 100)}%,rgba(22,35,59,.08) ${Math.round(inMonth / 12 * 100)}%)` : 'rgba(22,35,59,.08)'; return `<div style="flex:1;display:flex;flex-direction:column;gap:5px"><div style="height:8px;border-radius:4px;background:${bg}"></div><span style="font-size:10.5px;color:${n <= monthNow && done ? '#16233B' : '#8A97AE'};font-weight:${n === monthNow ? 600 : 500};text-align:center">${n}-oy</span></div>`; }).join('');
        const box = (title, right, inner) => `<div style="background:#fff;border:1px solid rgba(22,35,59,.06);border-radius:16px;padding:12px 16px;display:flex;flex-direction:column;gap:8px"><div style="display:flex;align-items:center;justify-content:space-between"><b style="font-size:14px;color:#16233B;white-space:nowrap">${title}</b>${right}</div>${inner}</div>`;
        const none = t => `<div style="font-size:12.5px;color:#8A97AE;padding:4px 0">${t}</div>`;
        const status = app ? `<span style="font-size:12px;color:#1F8A5B;font-weight:600">● Ulangan${ls.appLastLoginAt ? ' · ' + esc(dS(String(ls.appLastLoginAt).slice(0, 10))) : ''}</span>` : '<span style="font-size:12px;color:#8A97AE">○ Ilovaga ulanmagan</span>';
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:17px;color:#16233B">Student App</b><span style="display:flex;gap:12px;align-items:center">${status}<span style="font-size:12px;color:#8A97AE">Login: ${esc(login || '—')}</span>${['admin', 'rop', 'sotuv', 'qabulxona'].includes(roleKey()) ? `<button type="button" data-o2-login style="height:30px;padding:0 12px;border-radius:10px;border:1px solid rgba(22,35,59,.1);background:#fff;font-size:12px;font-weight:600;color:#1D3E7D;cursor:pointer">${login ? 'Parolni yangilash' : 'Login berish'}</button>` : ''}</span></div>
<div style="display:flex;gap:10px">${card('coins.png', 'Coin', ls.coins != null ? fmt(ls.coins) : '—', ls.coinsWeek != null ? `+${fmt(ls.coinsWeek)} shu hafta` : '&nbsp;')}${card('calendar.png', 'Seriya', ls.streak != null ? `${ls.streak} kun` : '—', ls.streakBest ? `rekord ${ls.streakBest} kun` : '&nbsp;')}${card('phone.png', 'Yo‘l xaritasi', `${done} / 100`, done ? `${monthNow}-oy · ${inMonth || 12}-dars` : '&nbsp;')}${card('people.png', `Guruhda · ${esc(g?.name || '')}`, ls.groupRank ? `#${ls.groupRank}` : '#—', ls.centerRank ? `markazda #${ls.centerRank}` : '&nbsp;')}</div>
<div style="display:flex;gap:12px;align-items:flex-start"><div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:12px">${box('Yo‘l xaritasi', ls.lastLessonTitle ? `<span style="font-size:11.5px;color:#8A97AE">Oxirgi ochilgan: <b style="color:#16233B">${esc(ls.lastLessonTitle)}</b></span>` : '', `<div style="display:flex;gap:4px">${road}</div>`)}${box('Uy vazifasi', '<a href="#" data-o2-applessons style="font-size:12px;font-weight:600;color:#3568C4;text-decoration:none">Batafsil ›</a>', ls.homeworkPct != null ? `<b style="font-size:18px;color:#16233B">${ls.homeworkPct}%</b>` : none("Topshirilgan vazifa ma'lumoti hali yo'q"))}${box('Lug‘at', '', ls.wordsLearned != null ? `<b style="font-size:18px;color:#16233B">${fmt(ls.wordsLearned)} so‘z</b>` : none("Lug'at ma'lumoti hali yo'q"))}</div>
<div style="width:300px;flex-shrink:0;display:flex;flex-direction:column;gap:12px">${box("O‘yinlar", '', (ls.appGames && ls.appGames.length ? ls.appGames : []).map(g0 => `<div style="display:flex;justify-content:space-between;font-size:12.5px;padding:4px 0;border-top:1px solid rgba(22,35,59,.05)"><span style="color:#33415C">${esc(g0.title)}</span><b style="color:#16233B">${g0.times} marta · eng yaxshi ${g0.best}</b></div>`).join('') || none("Hali o'yin o'ynamagan"))}${box('Faollik', '', `<div style="font-size:12.5px;color:#33415C;line-height:1.7">Birinchi kirgan: <b>${ls.appConnectedAt ? esc(dS(String(ls.appConnectedAt).slice(0, 10))) : '—'}</b><br>Oxirgi faollik: <b>${ls.appLastActivityAt || ls.appLastLoginAt ? esc(dS(String(ls.appLastActivityAt || ls.appLastLoginAt).slice(0, 10))) : '—'}</b>${ls.appDevice ? `<br>Qurilma: <b>${esc(ls.appDevice)}</b>` : ''}</div>`)}</div></div></section>`;
    }

// D-O2c Umumiy: shu oy hisob-kitobi, boshlash holati (5 qadam), oylik davomat kalendari
    function o2Range(g) { const t = String(g?.time || ''); if (!/^\d\d:\d\d/.test(t)) return t; const [h, m] = t.split(':').map(Number); const e = h * 60 + m + (Number(g.duration) || 90); return `${t.slice(0, 5)} – ${String(Math.floor(e / 60) % 24).padStart(2, '0')}:${String(e % 60).padStart(2, '0')}`; }
    function mainBody2(x) {
        const MONU = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
        const t0 = today(); const mk0 = t0.slice(0, 7); const mName0 = MONU[Number(mk0.slice(5)) - 1];
        const off = ST.mOff || 0; const dm = new Date(Number(mk0.slice(0, 4)), Number(mk0.slice(5)) - 1 + off, 1); const mkA = `${dm.getFullYear()}-${String(dm.getMonth() + 1).padStart(2, '0')}`;
        const mk = mk0; const mName = mName0;
        const ent = x.ledgers.flatMap(({ g, r }) => (r?.entries || []).map(e => ({ ...e, groupName: g.name }))).filter(e => !e.voided && Number(e.amount) && String(e.date).slice(0, 7) === mk);
        const paidM = ent.some(e => e.kind !== 'charge' && plus(e));
        const er = e => { const p0 = plus(e); return `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-top:1px solid rgba(22,35,59,.06)"><span style="width:36px;height:36px;border-radius:11px;background:${p0 ? '#E3F5EA' : '#FCE7E7'};color:${p0 ? '#1F9D55' : '#D64545'};display:flex;align-items:center;justify-content:center;flex-shrink:0">${SVG(p0 ? IC.coin : IC.file, 16)}</span><div style="flex:1"><div style="font-size:13px;font-weight:600">${esc(e.kind === 'charge' ? `${e.groupName} · ${(e.periodIndex ?? 0) + 1}-davr hisoblandi` : `${e.groupName} · to'lov`)}</div><div style="font-size:11.5px;color:#8A97AE">${esc(dS(e.date))}</div></div><b style="font-size:13.5px;color:${p0 ? '#1F9D55' : '#D64545'};font-variant-numeric:tabular-nums">${p0 ? '+' : '−'}${fmt(Math.abs(e.amount))}</b></div>`; };
        const ledger = `<section class="g" style="border-radius:22px;padding:16px 18px;display:flex;flex-direction:column;gap:2px;flex:1;min-width:0"><div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px"><b class="h" style="font-size:15px">${mName} hisob-kitobi</b><span style="font-size:12px;font-weight:600;color:#8A97AE">${ent.length} ta yozuv</span></div>${ent.map(er).join('')}${paidM ? '' : `<div style="display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:12px;background:rgba(22,35,59,.035);font-size:12.5px;color:#6B7A95;margin-top:4px">${mName.toLowerCase().replace(/^./, c => c.toUpperCase())}da hali to‘lov tushmagan</div>`}</section>`;
        const ls = x.local || {}; const g = x.d.groups?.[0]; const m0 = (g?.memberships || [])[0]; const bk = bookInfo(x);
        const steps = [["Guruhga qo'shildi", !!m0], ['Login berildi', !!(ls.login || ls.studentAppLogin)], ['Ilovaga kirdi', appOn(ls)], ['Kitob berildi', !!bk.given], ['Ota-ona botda', !!ls.parentBotLinked]];
        const done = steps.filter(z => z[1]).length;
        const stepper = steps.map(([t, ok], i) => `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;position:relative">${i ? `<span style="position:absolute;top:13px;right:50%;width:100%;height:3px;background:${ok ? '#1F9D55' : 'rgba(22,35,59,.08)'};z-index:0"></span>` : ''}<span style="position:relative;z-index:1;width:28px;height:28px;border-radius:50%;display:flex;align-items:center;justify-content:center;${ok ? 'background:#1F9D55;border:2px solid #1F9D55;color:#fff' : 'background:#fff;border:2px solid rgba(22,35,59,.12);color:#A3AEC2'};font-size:12px;font-weight:800">${ok ? '✓' : i + 1}</span><span style="font-size:11px;line-height:1.25;max-width:70px;font-weight:${ok ? 600 : 500};color:${ok ? '#16233B' : '#8A97AE'};text-align:center">${t}</span></div>`).join('');
        const start = `<section class="g" style="border-radius:22px;padding:16px 18px;display:flex;flex-direction:column;gap:14px;flex:1;min-width:0"><div style="display:flex;align-items:center;justify-content:space-between"><b class="h" style="font-size:15px">Boshlash holati</b><span style="font-size:12.5px;font-weight:700;color:#1D3E7D">${done} / 5</span></div><div style="display:flex;align-items:flex-start">${stepper}</div>${bk.canGive ? `<button type="button" data-o2-book="${esc(bk.giveOrderId)}" style="align-self:flex-start;height:32px;padding:0 12px;border-radius:10px;border:1px solid rgba(22,35,59,.08);background:#fff;font-size:12.5px;font-weight:600;color:#1D3E7D;cursor:pointer">Kitob berildi deb belgilash</button>` : ''}</section>`;
        const lessons = (x.d.groups || []).flatMap((gr, gi) => (gr.attendance?.lessons || []).map(l => ({ ...l, gname: gr.name, gtime: String(gr.time || '').slice(0, 5), other: gi > 0 })));
        const by = new Map(lessons.map(l => [l.date, l]));
        const [y, m] = mkA.split('-').map(Number); const mNameA = MONU[m - 1]; const days = new Date(y, m, 0).getDate(); const first = (new Date(y, m - 1, 1).getDay() + 6) % 7;
        const cells = Array.from({ length: first }, () => '<div></div>').join('') + Array.from({ length: days }, (_, i) => { const dt = `${mkA}-${String(i + 1).padStart(2, '0')}`; const l = by.get(dt); const isT = dt === t0; const num = isT ? `<span style="font-size:11.5px;font-weight:800;color:#fff;background:#2F6FE4;border-radius:7px;padding:1px 6px">${i + 1}</span>` : null;
            if (!l) return `<div style="height:48px;border-radius:11px;padding:5px 8px;box-sizing:border-box;background:rgba(22,35,59,.03)">${num || `<span style="font-size:12px;color:#8A97AE;font-weight:600">${i + 1}</span>`}</div>`;
            const ok = ['present', 'late'].includes(l.status), no = ['absent', 'excused'].includes(l.status), fut = dt > t0 || l.status === 'future';
            const bg = l.other && ok ? 'background:#FFF6DA' : ok ? 'background:#E3F5EA' : no ? 'background:#FCE7E7' : fut ? 'background:#fff;border:1.5px dashed #9DB5E3' : 'background:#F1F4F9';
            const mark = ok ? '<b style="color:#1F9D55;font-size:13px">✓</b>' : no ? '<b style="color:#D64545;font-size:13px">✕</b>' : '';
            return `<div style="height:48px;border-radius:11px;padding:5px 8px;box-sizing:border-box;display:flex;flex-direction:column;justify-content:space-between;${bg}"><span style="display:flex;justify-content:space-between;align-items:center">${num || `<span style="font-size:12px;font-weight:600;color:#16233B">${i + 1}</span>`}${mark}</span><span style="font-size:10px;font-weight:700;color:${l.other ? '#B7791F' : '#3568C4'}">${esc(l.gname || '')}${fut && l.gtime ? ' · ' + esc(l.gtime) : ''}</span></div>`; }).join('');
        const leg = (c, t, extra = '') => `<span style="display:inline-flex;align-items:center;gap:5px"><span style="width:11px;height:11px;border-radius:3px;background:${c};${extra}"></span>${t}</span>`;
        const att = `<section class="g" style="border-radius:22px;padding:16px 18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><b class="h" style="font-size:15px">Davomat</b><div style="display:flex;gap:12px;font-size:11.5px;font-weight:600;color:#4A5873;flex-wrap:wrap">${leg('#BFE8CF', 'Keldi')}${leg('#F6C6C6', 'Kelmadi')}${leg('#fff', 'Rejadagi dars', 'border:1.5px dashed #9DB5E3;box-sizing:border-box')}${leg('#FBE7A6', 'Boshqa guruhda')}</div><div style="display:flex;align-items:center;gap:8px"><button type="button" data-o2-mon="-1" aria-label="Oldingi oy" style="width:30px;height:30px;border-radius:10px;border:1px solid rgba(22,35,59,.08);background:#fff;color:#1D3E7D;cursor:pointer">‹</button><b style="font-size:13px;min-width:96px;text-align:center">${mNameA} ${y}</b><button type="button" data-o2-mon="1" aria-label="Keyingi oy" style="width:30px;height:30px;border-radius:10px;border:1px solid rgba(22,35,59,.08);background:#fff;color:#1D3E7D;cursor:pointer">›</button></div></div><div style="display:grid;grid-template-columns:repeat(7,1fr);gap:6px">${['Du', 'Se', 'Chor', 'Pay', 'Ju', 'Sha', 'Ya'].map(w => `<span style="font-size:11px;font-weight:700;color:#8A97AE;text-align:center;padding-bottom:2px">${w}</span>`).join('')}${cells}</div></section>`;
        const lm = lessons.filter(l => String(l.date).slice(0, 7) === mk0);
        const cK = lm.filter(l => ['present', 'late'].includes(l.status)).length, cN = lm.filter(l => ['absent', 'excused'].includes(l.status)).length, cQ = lm.filter(l => l.date > t0 || l.status === 'future').length;
        const balA = Number(x.d.balance?.amount ?? 0); const debtP = x.ledgers.reduce((n, { g, r }) => { const b0 = Number(g.balance?.amount ?? 0), pr = Number(r?.price?.effective || r?.price?.course || 0); return n + (b0 < 0 && pr ? Math.ceil(-b0 / pr) : 0); }, 0);
        const box = (c, bgc, n, l) => `<span style="width:44px;height:44px;border-radius:12px;background:${bgc};display:flex;flex-direction:column;align-items:center;justify-content:center"><b class="h" style="font-size:18px;color:${c};line-height:1">${n}</b><span style="font-size:8.5px;font-weight:800;color:${c};letter-spacing:.04em">${l}</span></span>`;
        const K = t => `<span style="font-size:10.5px;font-weight:700;color:#8A97AE;letter-spacing:.06em">${t}</span>`;
        const card = inner => `<section class="g" style="border-radius:22px;padding:14px 18px;display:flex;flex-direction:column;gap:8px;flex:1;min-width:0">${inner}</section>`;
        const on = appOn(ls); const lg = !!(ls.login || ls.studentAppLogin);
        const chip = (ok, ic) => `<span style="width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:${ok ? '#E3F5EA' : 'rgba(22,35,59,.05)'};color:${ok ? '#1F9D55' : '#A3AEC2'}">${ic}</span>`;
        const stats = `<div style="display:flex;gap:12px">${card(`${K('BALANS')}<span><b class="h" style="font-size:24px;color:${balA < 0 ? '#D64545' : balA > 0 ? '#1F9D55' : '#16233B'}">${balA < 0 ? '−' : ''}${fmt(Math.abs(balA))}</b> <span style="font-size:12px;color:#8A97AE">so'm</span></span><span style="font-size:12px;color:#6B7A95">${debtP ? `${debtP} ta to'lanmagan davr` : "Qarz yo'q"}</span>`)}${card(`${K('DAVOMAT · ' + mName0.toUpperCase())}<div style="display:flex;gap:6px">${box('#1F9D55', '#E3F5EA', cK, 'KELDI')}${box('#D64545', '#FCE7E7', cN, "YO'Q")}${box('#1D3E7D', '#E6EEFB', cQ, 'QOLDI')}</div>`)}${card(`${K('STUDENT APP')}<span style="display:flex;align-items:center;gap:6px"><img src="images/v2/mavr-coin.png" alt="" style="width:22px;height:22px" onerror="this.remove()"><b class="h" style="font-size:20px">${fmt(Number(ls.coins) || 0)}</b><span style="font-size:11px;color:#8A97AE">coin</span></span><span style="display:flex;align-items:center;gap:6px">${chip(on, '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="7" y="2" width="10" height="20" rx="2"/><path d="M11 18h2"/></svg>')}${chip(lg, '<svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/></svg>')}<span style="font-size:11px;font-weight:700;padding:3px 8px;border-radius:8px;${on ? 'background:#E3F5EA;color:#1F9D55">Ulangan' : 'background:#FFF1CC;color:#B7791F">Ulanmagan'}</span></span>`)}</div>`;
        return `${stats}<div style="display:flex;gap:12px">${ledger}${start}</div>${att}`;
    }

// D-O2o: Ilova › Darslar bo'yicha (uy vazifa / natija / so'zlar) — ma'lumot Student App'dan keladi
    function appLessonsBody(x) {
        const ls = x.local || {}; const rows = Array.isArray(ls.lessonStats) ? ls.lessonStats : [];
        const f = ST.lesF || 'all';
        const seg = (k, l) => `<button type="button" data-o2-lf="${k}" style="padding:0 12px;height:30px;border-radius:9px;border:0;font-size:12.5px;cursor:pointer;white-space:nowrap;${f === k ? 'font-weight:600;background:#fff;color:#16233B;box-shadow:0 1px 4px rgba(22,35,59,.12)' : 'font-weight:500;background:transparent;color:#16233B'}">${l}</button>`;
        const stat = (dot, l, v) => `<div style="flex:1;display:flex;align-items:center;gap:10px;padding:12px 14px;border-radius:14px;background:#fff;border:1px solid rgba(22,35,59,.06)"><span style="width:8px;height:8px;border-radius:50%;background:${dot}"></span><span style="font-size:12.5px;color:#6B7A95;flex:1">${l}</span><b class="h" style="font-size:20px;white-space:nowrap;color:#16233B">${v}</b></div>`;
        const hwDone = rows.filter(r => r.homeworkDone).length; const avg = rows.length ? Math.round(rows.reduce((a, r) => a + (Number(r.score) || 0), 0) / rows.length) : null;
        const COLS = 'grid-template-columns:170px 72px 1fr 1fr 1fr 58px 58px 100px';
        const list = rows.filter(r => f === 'all' || (f === 'miss' && !r.homeworkDone) || (f === 'low' && Number(r.score) < 60));
        const body = list.map(r => `<div style="display:grid;${COLS};gap:8px;align-items:center;justify-items:center;padding:9px 12px;border-radius:12px;background:#fff;border:1px solid rgba(22,35,59,.06);font-size:12.5px"><b style="justify-self:start">${esc(r.title || `${r.n}-dars`)}</b><span>${esc(r.date || '')}</span><span>${r.homeworkDone ? '✓' : '—'}</span><span>${r.score != null ? r.score + '%' : '—'}</span><span>${r.words != null ? r.words : '—'}</span><span>${r.coins != null ? r.coins : '—'}</span><span>${r.time || '—'}</span><span>${esc(r.status || '')}</span></div>`).join('');
        return `<section class="g" style="border-radius:22px;padding:18px;display:flex;flex-direction:column;gap:12px"><div style="display:flex;align-items:center;justify-content:space-between"><span style="display:flex;align-items:center;gap:10px"><button type="button" data-o2-tab="app" style="height:30px;padding:0 12px;border-radius:10px;background:#fff;border:1px solid rgba(22,35,59,.08);font-size:12.5px;color:#1D3E7D;font-weight:600;cursor:pointer">‹ Ilova</button><b class="h" style="font-size:17px;color:#16233B">Darslar bo‘yicha</b></span><div style="display:flex;gap:4px;padding:4px;border-radius:12px;background:rgba(22,35,59,.05)">${seg('all', 'Hammasi')}${seg('miss', 'Bajarilmagan')}${seg('low', 'Past natija')}</div></div><div style="display:flex;gap:10px">${stat('#16233B', 'Uy vazifa', rows.length ? `${hwDone} / ${rows.length}` : '—')}${stat('#2E9E6A', 'O‘rtacha natija', avg != null ? avg + '%' : '—')}${stat('#3568C4', 'So‘zlar', ls.wordsLearned != null ? fmt(ls.wordsLearned) : '—')}${stat('#D64545', 'Bajarilmagan', rows.length ? rows.length - hwDone : '—')}</div><div style="display:grid;${COLS};gap:8px;justify-items:center;padding:0 12px;font-size:10.5px;font-weight:600;color:#6B7A95"><span style="justify-self:start">DARS</span><span>SANA</span><span>UY VAZIFA</span><span>NATIJA</span><span>SO‘ZLAR</span><span>COIN</span><span>VAQT</span><span>HOLAT</span></div>${body || '<div style="padding:12px;color:#8A97AE;font-size:12.5px">Darslar bo‘yicha natijalar Student App’dan hali kelmayapti.</div>'}</section>`;
    }

    function attBody(x) {
        const months = [[x.prev, shiftMonth(today().slice(0, 7), -1)], [x.d, today().slice(0, 7)]];
        return `<div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px">${months.map(([p, mk]) => { const ls = (p?.groups || []).flatMap(g => (g.attendance?.lessons || []).filter(l => l.status !== 'future')); const c = ls.filter(l => ['present', 'late'].includes(l.status)).length;
            return SECT(`Davomat · ${MON[Number(mk.slice(5)) - 1]}`, `<div style="display: flex; flex-wrap: wrap; gap: 6px">${ls.map(attChip).join('') || '<span style="font-size: 13px; color: #4A5873">Dars yo\'q</span>'}</div><div style="display: flex; gap: 14px; margin-top: 12px; font-size: 12.5px; color: #4A5873"><span><b style="color: #27519F">■</b> keldi</span><span><b style="color: #9A3412">■</b> kechikdi</span><span><b style="color: #B42318">■</b> kelmadi</span></div>`, `<b style="font-size: 13px">${c}/${ls.length}</b>`); }).join('')}</div>`;
    }
    async function notesBody(id) {
        const n = await api(`/api/students/${encodeURIComponent(id)}/notes`).catch(e => ({ error: e.message }));
        const list = n.notes || n.items || [];
        return SECT('Izohlar', (n.error ? `<div style="font-size: 13px; color: #B42318">${esc(n.error)}</div>` : list.map(x => `<div style="padding: 10px 0; ${LINE}; font-size: 13.5px"><div>${esc(x.text || x.body || '')}</div><div style="font-size: 12px; color: #4A5873; margin-top: 3px">${esc([x.authorName || x.author, dS(String(x.createdAt || '').slice(0, 10))].filter(Boolean).join(' · '))}</div></div>`).join('') || `<div style="padding: 10px 0; ${LINE}; font-size: 13px; color: #4A5873">Izoh yo'q</div>`)
            + `<div style="display: flex; gap: 8px; margin-top: 10px"><input data-o2-note placeholder="Yangi izoh" aria-label="Yangi izoh" style="flex: 1; height: 40px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; font: inherit"><button type="button" data-o2-addnote style="height: 40px; padding: 0 16px; border-radius: 12px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700">Qo'shish</button></div>`);
    }
    async function histBody(id) {
        const h = await api(`/api/students/${encodeURIComponent(id)}/audit?limit=40`).catch(e => ({ error: e.message }));
        return SECT('Tarix', h.error ? `<div style="font-size: 13px; color: #B42318">${esc(h.error)}</div>` : (h.items || []).map(e => `<div style="display: flex; align-items: center; gap: 12px; padding: 11px 0; ${LINE}"><span style="width: 30px; height: 30px; border-radius: 10px; background: rgba(22,35,59,0.06); color: #33415C; display: flex; align-items: center; justify-content: center">${SVG(IC.file, 15)}</span><div style="flex: 1"><div style="font-weight: 600; font-size: 13.5px">${esc(e.text || e.kind || 'Hodisa')}</div><div style="font-size: 12px; color: #4A5873">${esc([ago(e.createdAt), e.groupName, e.actor].filter(Boolean).join(' · '))}</div></div></div>`).join('') || `<div style="padding: 11px 0; ${LINE}; font-size: 13px; color: #4A5873">Tarix bo'sh</div>`);
    }

    // ── D-O5: Ilova tabi ───────────────────────────────────────────────────
    function appView(x) {
        const d = x.d, s = d.student || {}, ls = x.local;
        const app = appOn(ls), hid = appHid(ls);
        const g = (d.groups || [])[0];
        const login = ls.login || ls.studentAppLogin || '';
        const head = `<div style="display: flex; gap: 16px; align-items: center">${avatar(s.name, s.avatarUrl, 64)}<div style="flex: 1"><div style="display: flex; gap: 8px; align-items: center"><h2 class="h" style="margin: 0; font-size: 22px; white-space: nowrap">${esc(s.name)}</h2>${hid ? '' : app ? tag(appLabel(ls), 'green') : tag('Ilovaga ulanmagan', 'grey')}${g ? tag([g.name, d.twoSix ? '2+6' : ''].filter(Boolean).join(' · '), 'blue') : ''}</div>${hid ? '' : `<div style="font-size: 13px; color: #4A5873; margin-top: 4px">Login: ${esc(login || '—')} · oxirgi kirish ${esc(appLast(ls) ? ago(appLast(ls)) : '—')}</div>`}</div><button type="button" data-o5-soon class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">${SVG(IC.phone)}Ilovani uning ko'zi bilan ochish</button><button type="button" data-o5-soon class="g" style="height: 44px; padding: 0 16px; border-radius: 14px; font-weight: 600; font-size: 14px; color: #16233B; display: flex; align-items: center; gap: 8px">${SVG(IC.coin)}Coin berish</button><button type="button" data-o5-soon style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 14px; display: flex; align-items: center; gap: 8px; box-shadow: 0 8px 18px rgba(39,81,159,0.28)">${SVG(IC.bell, 17, '#FFFFFF')}Push yuborish</button></div>`;
        const kc = (label, v, sub, img, delay) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: ${delay}">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${esc(label)}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${esc(sub)}</span></div>`;
        const done = Number(ls.roadmapDone) || 0;
        const kpis = `<div style="display: grid; grid-template-columns: repeat(5,1fr); gap: 12px">${kc('Coin', ls.coins != null ? fmt(ls.coins) : '—', 'balans', 'phone.png', '-1s')}${kc('Seriya', ls.streak != null ? String(ls.streak) : '—', 'ketma-ket kun')}${kc('Darslar', `${done || '—'}/48`, "yo'l xaritasi", 'calendar.png', '-3s')}${kc('Guruhda', ls.groupRank ? '#' + ls.groupRank : '#—', `${g?.name || ''} reytingi`.trim(), 'people.png', '-4s')}${kc('Uy vazifasi', ls.homeworkPct != null ? ls.homeworkPct + '%' : '—', 'bajarilgan')}</div>`;
        const cell = i => { const st = i <= done ? 'background: #27519F; color: #FFFFFF' : i === done + 1 && done ? 'background: rgba(39,81,159,0.35); color: #FFFFFF' : 'background: rgba(22,35,59,0.05); color: #9AA6BC'; return `<span title="${i}-dars" style="width: 30px; height: 30px; border-radius: 10px; display: flex; align-items: center; justify-content: center; font-size: 11.5px; font-weight: 700; ${st}">${i}</span>`; };
        const days = Array.from({ length: 30 }, () => `<span style="width: 18px; height: 18px; border-radius: 5px; background: rgba(22,35,59,0.05)"></span>`).join('');
        const road = SECT("Yo'l xaritasi · 1-kitob", `<div style="display: grid; grid-template-columns: repeat(16,1fr); gap: 6px">${Array.from({ length: 48 }, (_, i) => cell(i + 1)).join('')}</div><div style="font-size: 13px; font-weight: 700; margin: 16px 0 8px">Faollik · 30 kun</div><div style="display: flex; flex-wrap: wrap; gap: 4px">${days}</div>`, `<span style="font-size: 12.5px; color: #4A5873">■ tugatgan · ▣ ochiq · □ yopiq</span>`);
        const feed = SECT('Faollik lentasi', `<div style="padding: 11px 0; ${LINE}; font-size: 13px; color: #4A5873">${app || hid ? "Ilovadagi harakatlar hali CRM'ga uzatilmayapti" : 'Ilovaga ulanmagan'}</div>`);
        const TH = t => `<th scope="col" style="padding: 12px 14px; text-align: ${/Marta|Eng yaxshi|Coin/.test(t) ? 'right' : 'left'}; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
        const tbl = (heads, rows) => `<table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${heads.map(TH).join('')}</tr></thead><tbody>${rows}</tbody></table>`;
        const td = (v, r) => `<td style="padding: 8px 14px; text-align: ${r ? 'right' : 'left'}">${v}</td>`;
        const games = SECT("O'yinlar", tbl(["O'yin", 'Marta', 'Eng yaxshi', 'Oxirgi'], ["So'z jangi", 'Tinglab tanla', 'Gap tuz'].map(n => `<tr style="${LINE}; height: 48px">${td(esc(n))}${td('—', 1)}${td('—', 1)}${td('—')}</tr>`).join('')), '', 'padding: 20px 22px');
        const hw = SECT('Uy vazifalari', tbl(['Dars', 'Vazifa', 'Holat', 'Coin'], `<tr style="${LINE}; height: 48px">${td('<span style="color: #4A5873">—</span>')}${td('<span style="color: #4A5873">Topshirilgan vazifa yo\'q</span>')}${td('')}${td('—', 1)}</tr>`));
        return `${head}${tabs('app')}${kpis}<div style="display: grid; grid-template-columns: 1.3fr 1fr; gap: 14px">${road}${feed}</div><div style="display: grid; grid-template-columns: 1fr 1fr; gap: 14px">${games}${hw}</div>`;
    }

    // ── D-O2: sahifa ───────────────────────────────────────────────────────
    // D-O2c (kanvas 1:1): chapda ma'lumot paneli, o'ngda 7 tab; sarlavhada «‹ O'quvchilar» va «To'lov qabul qilish»
    const O2_TABS = [['main', 'Umumiy'], ['pay', "To'lovlar"], ['att', 'Davomat'], ['app', 'Ilova'], ['book', 'Kitob'], ['notes', 'Izohlar'], ['hist', 'Tarix']];
    const O2_BTN = 'border-radius:12px;background:#fff;border:1px solid rgba(22,35,59,.08);box-shadow:0 2px 8px rgba(22,35,59,.06)';
    const o2FL = n => { const p = String(n || '').trim().split(/\s+/); if (p.length < 2) return p.join(' '); const sur = /(ov|ova|ev|eva|yev|yeva|iy|aya)$/i; return sur.test(p[0]) && !sur.test(p[1]) ? `${p[1]} ${p[0]}` : `${p[0]} ${p[1]}`; };
    const o2Phone = p => { const d0 = String(p || '').replace(/\D/g, ''); const d1 = d0.length === 9 ? '998' + d0 : d0; return d1.length === 12 ? `+${d1.slice(0, 3)} ${d1.slice(3, 5)} ${d1.slice(5, 8)} ${d1.slice(8, 10)} ${d1.slice(10)}` : ''; };
    const O2_MON = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
    const o2Date = v => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v || '')); return m ? `${Number(m[3])}-${O2_MON[Number(m[2]) - 1]}` : ''; };
    function o2Staff(name, unk) {
        if (!name) return unk ? '<span style="display:flex;align-items:center;gap:5px"><span style="width:18px;height:18px;border-radius:50%;background:rgba(22,35,59,.08);color:#8A97AE;display:inline-flex;align-items:center;justify-content:center"><svg aria-hidden="true" width="12" height="12" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="8" r="4.2"/><path d="M3.8 21c0-4.6 3.7-7.6 8.2-7.6s8.2 3 8.2 7.6z"/></svg></span><span style="font-size:11.5px;font-weight:600;color:#8A97AE">Noma\'lum</span></span>' : '<span style="color:#A3AEC2">—</span>';
        const url = shell()?.avatarUrl?.(name) || '';
        return `<span style="display:flex;align-items:center;gap:5px;min-width:0">${url ? `<img src="${esc(url)}" alt="" style="width:18px;height:18px;border-radius:50%;object-fit:cover;flex-shrink:0;box-shadow:0 0 0 1.5px #fff,0 1px 3px rgba(22,35,59,.25)">` : ''}<span style="font-size:11.5px;font-weight:600;color:#16233B;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(String(name).split(' ')[0])}</span></span>`;
    }
    function o2Aside(x) {
        const d = x.d, s = d.student || {}, row = x.row || {}, ls = x.local || {};
        const g = (d.groups || []).find(z => (z.memberships || []).some(m => m.status !== 'archived')) || d.groups?.[0];
        const m0 = (g?.memberships || []).find(m => m.status !== 'archived') || g?.memberships?.[0];
        const life = LIFE[row.lifecycle] || LIFE[g ? 'active' : 'unassigned'];
        const lifeCol = { green: '#1F8A5B', blue: '#1D3E7D', red: '#C24141', grey: '#6B7A95' }[life[1]] || '#16233B';
        const CAT = { '2+6': '2+6 dasturi', naqd: "Naqd to'lovchi", 'ilm-fan': 'Ilm-fan', kasblar: 'Kelajak kasblari' };
        const cat = d.twoSix ? '2+6' : (row.category || 'naqd');
        const R = (k, v) => `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:9px 0;border-top:1px solid rgba(22,35,59,.06);font-size:12.5px"><span style="color:#8A97AE;font-weight:600">${k}</span><span style="font-weight:600;color:#16233B;text-align:right">${v}</span></div>`;
        const dash = '<span style="color:#A3AEC2">—</span>';
        const lang = /pmt/.test(g?.courseId || s.subject || '') ? 'PMT' : /german/.test(g?.courseId || s.subject || '') ? 'Nemis tili' : /korean/.test(g?.courseId || s.subject || '') ? 'Koreys tili' : 'Ingliz tili';
        const days = g ? ({ '1,3,5': 'Toq', '2,4,6': 'Juft' }[(g.weekdays || []).slice().sort().join(',')] || (g.weekdays || []).map(w => WD[w]).join('-')) : '';
        const app = appOn(ls);
        const PAR = Array.isArray(s.parents) && s.parents.length ? s.parents : Array.isArray(ls.parents) ? ls.parents : []; const pPhone = s.parentPhone || ls.parentPhone;
        const parents = PAR.length ? PAR.map(p0 => `<span style="color:#8A97AE;font-weight:500">${esc(p0.role || p0.label || '')}</span> ${esc(p0.name || '')} <span style="font-variant-numeric:tabular-nums">${esc(o2Phone(p0.phone) || p0.phone || '')}</span>`).join('<br>') : (pPhone ? esc(o2Phone(pPhone) || pPhone) : dash);
        return `<aside class="g" style="width:300px;flex-shrink:0;border-radius:24px;padding:20px 14px 16px 20px;display:flex;flex-direction:column;gap:4px;align-self:flex-start;max-height:100%;box-sizing:border-box;min-height:0">
<div style="display:flex;align-items:flex-start;gap:14px;padding-bottom:14px"><button type="button" data-o2-avatar style="position:relative;flex-shrink:0;border:0;background:transparent;padding:0;cursor:zoom-in">${avatar(s.name, s.avatarUrl, 68)}${app ? '<span style="position:absolute;right:0;bottom:2px;width:14px;height:14px;border-radius:50%;background:#1F9D55;border:3px solid #fff"></span>' : ''}</button>
<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:5px"><h1 class="h" style="margin:0;font-size:17px;line-height:1.2">${esc(o2FL(s.name))}</h1><div style="font-size:12px;color:#6B7A95">Holat: <b style="color:${lifeCol}">${esc(life[0])}</b></div><div style="font-size:12px;color:#6B7A95">Toifa: <b style="color:#1D3E7D">${esc(CAT[cat] || cat)}</b></div><div style="font-size:11px;color:#A3AEC2">ID ${esc(String(row.serialCode || s.id || '').slice(0, 6))}…</div></div></div>
<div class="o2-aside-scroll" style="overflow-y:auto;min-height:0;flex:1;padding-right:6px;overscroll-behavior:contain">${R('Telefon', s.phone ? `<span style="font-variant-numeric:tabular-nums">${esc(o2Phone(s.phone) || s.phone)}</span>` : dash)}${R('2-telefon', s.phone2 || ls.phone2 ? esc(o2Phone(s.phone2 || ls.phone2) || s.phone2 || ls.phone2) : dash)}
${R('Guruh', g ? `<span style="display:inline-flex;align-items:center;gap:7px"><a href="#" data-o2-grp="${esc(g.id)}" style="color:#1D3E7D;text-decoration:none"><b class="h">${esc(g.name)}</b></a>${window.grpFlagDot ? window.grpFlagDot(lang === 'PMT' ? 'pmt' : lang === 'Nemis tili' ? 'german' : lang === 'Koreys tili' ? 'korean' : 'english') : ''}</span>` : dash)}${R('Kurs · daraja', esc([lang, g?.level].filter(Boolean).join(' · ')))}${R('Dars vaqti', g ? esc(`${days} · ${o2Range(g)}`) : dash)}${R('Xona', g?.room ? esc(g.room) : dash)}
${R('Ustoz', o2Staff(g?.teacher))}${R('Menejer', o2Staff(row.managerName || ((window.getItem?.(window.STORAGE_KEYS?.salesManagers, []) || []).find(m => m.id === row.managerId)?.name) || '', true))}${R('Manzil', (s.address || ls.address) ? esc(s.address || ls.address) : dash)}${R('O‘qish joyi', ls.school || ls.schoolName ? esc(ls.school || ls.schoolName) : dash)}${R('Sinf / kurs', ls.grade || ls.schoolGrade ? esc(ls.grade || ls.schoolGrade) : dash)}${R("Guruhga qo'shilgan", m0?.startDate ? esc(o2Date(m0.startDate)) : dash)}${R('Chegirma', '<span style="color:#A3AEC2">Yo‘q</span>')}
<div style="font-size:11px;font-weight:700;color:#8A97AE;letter-spacing:.05em;margin-top:12px">BOG‘LIQ</div>${R('Ota-ona', parents)}</div></aside>`;
    }
    async function student(el, id) {
        if (ST.id !== id) { ST.id = id; ST.tab = 'main'; ST.mOff = 0; }
        if (!O2_TABS.some(t0 => t0[0] === ST.tab)) ST.tab = 'main';
        if (!id) { shell()?.setTitle("O'quvchi profili", ''); el.innerHTML = '<div class="g v2-placeholder"><b>—</b>O\'quvchi tanlanmagan</div>'; return; }
        const x = await load(id);
        if (!el.isConnected) return;
        ST.cache = x;
        const d = x.d;
        const canPay = ['admin', 'rop', 'qabulxona'].includes(roleKey()) && (d.groups || []).some(z => (z.memberships || []).some(m => m.status !== 'archived'));
        const canEdit = ['admin', 'rop'].includes(roleKey());
        const back = `<button type="button" data-o2-back aria-label="O'quvchilarga qaytish" style="order:-1;${O2_BTN};height:36px;padding:0 12px 0 8px;font-size:13px;font-weight:600;color:#1D3E7D;display:inline-flex;align-items:center;gap:4px;cursor:pointer;flex:none"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M15 6l-6 6 6 6"/></svg>O'quvchilar</button>${canPay ? `<button type="button" data-o2-pay style="margin-left:auto;height:44px;padding:0 18px;border-radius:14px;border:0;background:#16233B;color:#fff;font-size:13.5px;font-weight:700;white-space:nowrap;display:inline-flex;align-items:center;gap:8px;cursor:pointer;flex:none"><svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><rect x="3" y="6" width="18" height="13" rx="2"/><path d="M3 10h18"/></svg>To'lov qabul qilish</button>` : ''}`;
        shell()?.setTitle("O'quvchi profili", '', back);
        let body;
        if (ST.tab === 'main') body = mainBody2(x);
        else if (ST.tab === 'pay') body = payBody2(x);
        else if (ST.tab === 'att') {
            if (ST.attM && ST.attM !== today().slice(0, 7) && !(x.attD && x.attD.__m === ST.attM)) { const r0 = await api(`/api/students/${encodeURIComponent(id)}?month=${ST.attM}`).catch(() => null); if (r0) { r0.__m = ST.attM; x.attD = r0; } }
            body = attBody2(x);
        }
        else if (ST.tab === 'app') body = ST.appSub === 'lessons' ? appLessonsBody(x) : appBody2(x);
        else if (ST.tab === 'book') body = bookBody2(x);
        else if (ST.tab === 'notes') body = await notesBody2(id);
        else body = await histBody2(id);
        const tabBtn = ([k, l]) => `<button type="button" role="tab" data-o2-tab="${k}" aria-selected="${k === ST.tab}" style="height:36px;padding:0 15px;border-radius:11px;border:0;font-size:13px;cursor:pointer;${k === ST.tab ? 'font-weight:700;background:#16233B;color:#fff' : 'font-weight:500;background:transparent;color:#33415C'}">${l}</button>`;
        const ib = (attr, label, path, col = '#1D3E7D') => `<button type="button" ${attr} aria-label="${label}" title="${label}" style="${O2_BTN};width:40px;height:40px;color:${col};display:flex;align-items:center;justify-content:center;cursor:pointer"><svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg></button>`;
        const tools = `<div style="margin-left:auto;display:flex;gap:8px;position:relative">${ib('data-o2-msg', 'Xabar yuborish', '<path d="M4 5h16v11H8l-4 4z"/>')}${canEdit ? ib('data-o2-edit', 'Tahrirlash', '<path d="M4 20h4L19 9l-4-4L4 16z"/>') : ''}${ib('data-o2-more', 'Amallar', '<circle cx="12" cy="5" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="12" cy="19" r="1.2"/>', '#4A5873')}</div>`;
        el.innerHTML = `<div class="v2-page" style="display:flex;flex-direction:row;gap:14px;align-items:stretch;height:calc(100vh - 118px);min-height:420px">${o2Aside(x)}<div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:12px;min-height:0"><div style="flex:none;display:flex;align-items:center;gap:8px"><div class="g" role="tablist" style="display:flex;gap:2px;padding:4px;border-radius:14px;align-self:flex-start">${O2_TABS.map(tabBtn).join('')}</div>${tools}</div><div class="o2-body-scroll" style="flex:1;min-height:0;overflow-y:auto;overscroll-behavior:contain;display:flex;flex-direction:column;gap:12px;padding:0 4px 8px 0">${body}</div></div></div>`;
        bind(el, id, x);
        document.querySelector('[data-o2-back]')?.addEventListener('click', () => window.switchTab('students'));
        el.querySelector('[data-o2-applessons]')?.addEventListener('click', e => { e.preventDefault(); ST.appSub = 'lessons'; student(el, id); });
        el.querySelectorAll('[data-o2-mon]').forEach(b => b.onclick = () => { ST.mOff = (ST.mOff || 0) + Number(b.dataset.o2Mon); student(el, id); });
        el.querySelectorAll('[data-o2-lf]').forEach(b => b.onclick = () => { ST.lesF = b.dataset.o2Lf; student(el, id); });
        el.querySelectorAll('[data-o2-nf]').forEach(b => b.onclick = () => { ST.noteF = b.dataset.o2Nf; student(el, id); });
        el.querySelectorAll('[data-o2-hf]').forEach(b => b.onclick = () => { ST.histF = b.dataset.o2Hf; student(el, id); });
        el.querySelectorAll('[data-o2-bookmenu]').forEach(b => b.onclick = () => window.switchTab('books2'));
        el.querySelectorAll('[data-o2-attm]').forEach(b => b.onclick = () => { ST.attM = b.dataset.o2Attm; student(el, id); });
        document.querySelector('[data-o2-pay]')?.addEventListener('click', () => payModal(id, x, () => student(el, id)));
        el.querySelector('[data-o2-msg]')?.addEventListener('click', () => { if (typeof window.openStudentMessage === 'function') window.openStudentMessage(id); else toast('Xabar yuborish: Telegram bot orqali'); });
        el.querySelector('[data-o2-more]')?.addEventListener('click', () => { const rb = document.querySelector(`#studentRosterRoot [data-roster-action][data-id="${CSS.escape(id)}"]`); if (rb) rb.click(); else toast("Amallar ro'yxati yuklanmadi"); });
        el.querySelector('[data-o2-avatar]')?.addEventListener('click', () => { const src = d.student?.avatarUrl; if (!src) return; const bg = document.createElement('div'); bg.style.cssText = 'position:fixed;inset:0;z-index:1400;background:rgba(10,18,32,.72);display:flex;align-items:center;justify-content:center;cursor:zoom-out'; bg.innerHTML = `<img src="${esc(src)}" alt="" style="max-width:80vw;max-height:84vh;border-radius:18px;box-shadow:0 30px 80px rgba(0,0,0,.4)">`; bg.onclick = () => bg.remove(); document.body.appendChild(bg); });
    }
    function bind(el, id, x) {
        const re = () => student(el, id);
        el.querySelectorAll('[data-o2-tab]').forEach(a => a.onclick = e => { e.preventDefault(); ST.tab = a.dataset.o2Tab; ST.appSub = ''; re(); });
        el.querySelector('[data-o2-pay]')?.addEventListener('click', () => payModal(id, x, re));
        // Lid → o'quvchi (D-O4) dan keyin: to'lov oynasi darhol
        if (window.V2Stu?.payNext === id) { window.V2Stu.payNext = null; if (document.querySelector('[data-o2-pay]')) payModal(id, x, re); }
        el.querySelector('[data-o2-edit]')?.addEventListener('click', () => editModal(id, x, re));
        el.querySelector('[data-o2-ts]')?.addEventListener('click', () => tsModal(id, x, re));
        el.querySelector('[data-o2-login]')?.addEventListener('click', () => loginModal(id, x, re));
        el.querySelector('[data-o2-grp]')?.addEventListener('click', e => { e.preventDefault(); window.switchTab('guruhlar', { groupId: e.currentTarget.dataset.o2Grp }); });
        el.querySelector('[data-o2-lead]')?.addEventListener('click', e => { e.preventDefault(); const r = x.row?.leadRef; if (r && typeof window.openLeadDetails === 'function') window.openLeadDetails(r.lang, r.id); else if (r) window.switchTab('leads2'); });
        el.querySelectorAll('[data-o5-soon]').forEach(b => b.onclick = () => toast("Student App bilan bog'lanish hali ulanmagan"));
        // «Kitob berildi» — Kitoblar oqimidagi amal (POST /api/books/:id/give; ruxsat: admin, qabulxona, boshqaruvchi)
        el.querySelector('[data-o2-book]')?.addEventListener('click', async e => {
            const b = e.currentTarget; b.disabled = true;
            try { await api(`/api/books/${encodeURIComponent(b.dataset.o2Book)}/give`, { method: 'POST' }); toast('Kitob berildi'); re(); }
            catch (err) { toast(err.message); b.disabled = false; }
        });
        el.querySelectorAll('[data-o2-books]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); window.switchTab('books2'); }));
        el.querySelector('[data-o2-addnote]')?.addEventListener('click', async e => {
            const text = el.querySelector('[data-o2-note]').value.trim(); if (!text) return;
            e.currentTarget.disabled = true;
            try { await api(`/api/students/${encodeURIComponent(id)}/notes`, { method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ text }) }); toast('Saqlandi'); re(); }
            catch (err) { toast(err.message); e.currentTarget.disabled = false; }
        });
    }

    // ── Modal (kanvas D-O3 dialogi uslubida) ───────────────────────────────
    function dialog(title, body, width = 520) {
        const bg = document.createElement('div');
        bg.style.cssText = 'position:fixed;inset:0;z-index:1300;background:rgba(22,35,59,0.32);display:flex;align-items:center;justify-content:center';
        bg.innerHTML = `<div role="dialog" aria-label="${esc(title)}" class="g" style="width: ${width}px; max-width: 94vw; max-height: 94vh; overflow: auto; border-radius: 28px; padding: 26px; display: grid; gap: 16px; background: rgba(255,255,255,0.94)">
            <div style="display: flex; justify-content: space-between; align-items: center"><h2 class="h" style="margin: 0; font-size: 21px">${esc(title)}</h2><button type="button" data-x aria-label="Yopish" style="width: 36px; height: 36px; border: 0; border-radius: 12px; background: rgba(22,35,59,0.06); display: flex; align-items: center; justify-content: center">${SVG(IC.x, 18)}</button></div>${body}</div>`;
        document.body.appendChild(bg);
        const sub = document.getElementById('v2PageSub'); const sub0 = sub?.textContent;
        if (sub && /To'lov/.test(title)) sub.textContent = title;
        const close = () => { bg.remove(); if (sub && sub.textContent === title) sub.textContent = sub0; };
        bg.querySelector('[data-x]').onclick = close;
        bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
        return { bg, close };
    }
    const LBL = 'display: grid; gap: 6px; font-size: 13px; font-weight: 600';
    const INP = 'height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; font: inherit; font-weight: 400; background: #FFFFFF; box-sizing: border-box; min-width: 0';

    // Student App login/parol — PUT /api/students/:id/app-login. Parol faqat saqlangandan keyin bir marta ko'rsatiladi.
    async function loginModal(id, x, done) {
        const s = x.d.student || {}, ls = x.local || {};
        const st = await api(`/api/students/${encodeURIComponent(id)}/app-login`).catch(e => ({ error: e.message }));
        if (st.error) return toast(st.error);
        const digits = String(s.phone || ls.phone || '').replace(/\D/g, '');
        const has = !!st.login;
        const body = `<div style="font-size: 13.5px; color: #33415C">${esc(s.name || '')}${has ? ` · <b style="color: #15803D">Login berildi ✓</b> (${esc(st.login)})` : ''}</div>
            <label style="${LBL}">Login<input id="alLg" autocomplete="off" autocapitalize="none" value="${esc(st.login || st.suggestion?.login || '')}" placeholder="+998XXXXXXXXX" style="${INP}"></label>
            <label style="${LBL}">Parol<input id="alPw" autocomplete="off" value="${has ? '' : esc(digits.slice(-4))}" placeholder="${has ? "bo'sh qoldirsangiz o'zgarmaydi" : 'kamida 4 belgi'}" style="${INP}"><span style="font-size: 12px; font-weight: 400; color: #4A5873">Standart: login — telefon, parol — telefonning oxirgi 4 raqami.</span></label>
            <div data-al-res></div>
            <div style="display: flex; gap: 10px; justify-content: flex-end; flex-wrap: wrap">${has ? `<button type="button" data-al-reset style="height: 44px; padding: 0 16px; border-radius: 14px; border: 1px solid rgba(39,81,159,0.35); background: #FFFFFF; color: #27519F; font-weight: 700; margin-right: auto">🔑 Parolni tiklash</button>` : ''}<button type="button" data-al-cancel style="height: 44px; padding: 0 16px; border-radius: 14px; border: 1px solid rgba(22,35,59,0.12); background: #FFFFFF; font-weight: 600">Bekor qilish</button><button type="button" data-al-ok style="height: 44px; padding: 0 18px; border-radius: 14px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700">Saqlash</button></div>`;
        const { bg, close } = dialog('Ilovaga login berish', body, 460);
        bg.querySelector('[data-al-cancel]').onclick = close;
        // Bir bosishda: login — telefon, parol — oxirgi 4 raqam; o'quvchi botga ulangan bo'lsa unga ham boradi
        const rb = bg.querySelector('[data-al-reset]');
        if (rb) rb.onclick = async () => {
            rb.disabled = true;
            try {
                const r = await api(`/api/students/${encodeURIComponent(id)}/app-login/reset`, { method: 'POST', body: '{}' });
                bg.querySelector('[data-al-res]').innerHTML = `<div style="padding: 12px 14px; border-radius: 14px; background: rgba(21,128,61,0.10); color: #15803D; font-size: 14px; line-height: 1.6"><b>Parol tiklandi ✓</b><br>Login: <b>${esc(r.login)}</b><br>Parol: <b>telefonning oxirgi 4 raqami${digits.length >= 4 ? ` (${esc(digits.slice(-4))})` : ''}</b>${r.bot === 'sent' ? "<br><span style=\"font-size: 12px; color: #4A5873\">O'quvchiga botda ham yuborildi.</span>" : ''}</div>`;
                toast('Parol tiklandi');
            } catch (err) { toast(err.message); }
            rb.disabled = false;
        };
        bg.querySelector('[data-al-ok]').onclick = async e => {
            const login = bg.querySelector('#alLg').value.trim(), password = bg.querySelector('#alPw').value.trim();
            if (!login) return toast('Login kiriting');
            if ((password || !st.hasAppPassword) && password.length < 4) return toast("Parol kamida 4 ta belgi bo'lsin");
            const b = e.currentTarget; b.disabled = true;
            try {
                const r = await api(`/api/students/${encodeURIComponent(id)}/app-login`, { method: 'PUT', body: JSON.stringify({ login, ...(password ? { password } : {}) }) });
                // Ekrandagi holat — PATCH /api/state'siz (sotuv menejerida bulk saqlash huquqi yo'q)
                const list = gi('students');
                if (list.some(z => z.id === id)) window.setCachedItem?.(window.STORAGE_KEYS.students, list.map(z => z.id === id ? { ...z, login: r.login, hasAppPassword: r.hasAppPassword } : z));
                bg.querySelector('[data-al-res]').innerHTML = `<div style="padding: 12px 14px; border-radius: 14px; background: rgba(21,128,61,0.10); color: #15803D; font-size: 14px; line-height: 1.6"><b>Login berildi ✓</b><br>Login: <b>${esc(r.login)}</b>${password ? `<br>Parol: <b>${esc(password)}</b><br><span style="font-size: 12px; color: #4A5873">O'quvchiga hozir ayting — parol boshqa ko'rsatilmaydi.</span>` : ''}</div>`;
                bg.querySelector('#alPw').value = '';
                b.textContent = 'Yopish'; b.disabled = false; b.onclick = () => { close(); done(); };
                toast('Ilovaga kirish saqlandi');
            } catch (err) { toast(err.message); b.disabled = false; }
        };
    }

    // D-O3: To'lov qabul qilish
    async function payModal(id, x, done) {
        const d = x.d, s = d.student || {};
        const mems = (d.groups || []).flatMap(g => (g.memberships || []).filter(m => m.status !== 'archived').map(m => ({ g, m })));
        if (!mems.length) return toast("To'lov qabul qilinadigan guruh yo'q");
        // Yangi kassa yoqilganmi: payment-options faqat kassa yoqilganda mavjud
        const opts = await api(`/api/students/${encodeURIComponent(id)}/payment-options`).catch(() => null);
        const cashOn = !!opts?.memberships;
        const is26 = !!d.twoSix; const needTs = is26 && !d.twoSix.activatedAt;
        const cur = mems[0];
        const bal = Number(cur.g.balance?.amount ?? 0);
        const due = bal < 0 ? Math.abs(bal) : 0;
        const methods = [['cash', 'Naqd'], ['card', 'Karta'], ['bank', 'Bank']]; // 2026-12-13: Click/Payme = Karta; 2+6 = Bank
        const mbtn = ([k, l], on) => `<button type="button" data-mt="${k}" style="height: 44px; border-radius: 12px; ${on ? 'border: 2px solid #27519F; background: rgba(39,81,159,0.08)' : 'border: 1px solid rgba(22,35,59,0.12); background: #FFFFFF'}; font-weight: 600; font-size: 13px; color: #16233B">${esc(l)}</button>`;
        const subLine = m => [m.g.name, is26 ? '2+6' : m.g.course, Number(m.g.balance?.amount) < 0 ? `qarz −${fmt(Math.abs(m.g.balance.amount))} so'm` : ''].filter(Boolean).join(' · ');
        const body = `<div style="display: flex; gap: 12px; align-items: center; padding: 12px; border-radius: 16px; background: rgba(22,35,59,0.04)">${avatar(s.name, s.avatarUrl, 40)}<div style="flex: 1"><b>${esc(s.name)}</b><div data-sub style="font-size: 12.5px; color: #4A5873">${esc(subLine(cur))}</div></div></div>
            ${mems.length > 1 ? `<label style="${LBL}">Guruh<select id="o3m" style="${INP}">${mems.map(({ g, m }) => `<option value="${esc(m.id)}">${esc(g.name)} · ${signed(g.balance?.amount ?? 0)}</option>`).join('')}</select></label>` : ''}
            <label style="${LBL}">Summa<input id="o3a" inputmode="numeric" value="${due ? fmt(due) : ''}" placeholder="0" style="height: 52px; border-radius: 14px; border: 1px solid rgba(22,35,59,0.14); padding: 0 16px; font-size: 22px; font-weight: 700; font-family: inherit; box-sizing: border-box"></label>
            <div style="display: grid; gap: 6px"><span style="font-size: 13px; font-weight: 600">Usul</span><div style="display: grid; grid-template-columns: repeat(${methods.length},1fr); gap: 8px">${methods.map(m => mbtn(m, is26 ? m[0] === 'bank' : m[0] === 'cash')).join('')}</div><div data-cp style="display: none; gap: 8px"><button type="button" data-cpm="click" style="height: 34px; padding: 0 14px; border-radius: 10px; border: 2px solid #27519F; background: rgba(39,81,159,0.08); font-weight: 600; font-size: 12.5px">Click</button><button type="button" data-cpm="payme" style="height: 34px; padding: 0 14px; border-radius: 10px; border: 1px solid rgba(22,35,59,0.12); background: #FFFFFF; font-weight: 600; font-size: 12.5px">Payme</button></div></div>
            ${needTs ? `<label style="display: grid; gap: 6px; font-size: 13px; font-weight: 600; padding: 10px 12px; border-radius: 14px; background: rgba(39,81,159,0.06); border: 1px solid rgba(39,81,159,0.18)"><span>2+6 loyihasida qaysi sanadan faollashdi? <b style="color: #B42318">*</b></span><input id="o3ts" type="date" required max="${today()}" aria-required="true" style="height: 44px; border-radius: 12px; border: 1px solid rgba(22,35,59,0.14); padding: 0 12px; font-size: 14px; background: #FFFFFF; font-family: inherit"><span style="font-size: 12px; font-weight: 400; color: #4A5873">2+6 platforma sanasi (orqa sana mumkin, kelajak emas). Oʻqituvchi maoshi shu sanadan keyingi darslardan hisoblanadi.</span></label>` : ''}
            <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 10px"><label style="${LBL}">Sana<input id="o3d" type="date" value="${today()}" max="${today()}" style="${INP}"></label><label style="${LBL}">Izoh<input id="o3n" placeholder="ixtiyoriy" style="${INP}"></label></div>
            <label style="display: flex; gap: 10px; align-items: center; font-size: 13.5px${cashOn ? '' : '; color: #4A5873'}"><input id="o3r" type="checkbox" ${cashOn ? 'checked' : 'disabled'} style="width: 18px; height: 18px; accent-color: #27519F">Ota-onaga Telegram'da chek yuborish</label>
            <div data-split style="display:grid;gap:6px"></div>
            <div data-err style="color: #B42318; font-size: 13px; font-weight: 600; display: none"></div>
            <button type="button" data-ok style="height: 52px; border-radius: 15px; border: 0; background: #16233B; color: #FFFFFF; font-weight: 700; font-size: 15px">${cashOn ? 'Qabul qilish · chek yaratiladi' : 'Qabul qilish'}</button>
            <p style="margin: 0; font-size: 12px; color: #4A5873">To'lov kassa jurnaliga yoziladi va o'zgartirib bo'lmaydi — xato bo'lsa qaytarish so'rovi orqali.</p>`;
        const { bg, close } = dialog("To'lov qabul qilish", body);
        let method = bg.querySelector('[data-mt][style*="2px solid"]')?.dataset.mt || 'cash', cp = 'click';
        const pick = (sel, attr, v) => bg.querySelectorAll(sel).forEach(b => { const on = b.dataset[attr] === v; b.style.border = on ? '2px solid #27519F' : '1px solid rgba(22,35,59,0.12)'; b.style.background = on ? 'rgba(39,81,159,0.08)' : '#FFFFFF'; });
        bg.querySelectorAll('[data-mt]').forEach(b => b.onclick = () => { method = b.dataset.mt; pick('[data-mt]', 'mt', method); bg.querySelector('[data-cp]').style.display = method === 'clickpayme' ? 'flex' : 'none'; });
        bg.querySelectorAll('[data-cpm]').forEach(b => b.onclick = () => { cp = b.dataset.cpm; pick('[data-cpm]', 'cpm', cp); });
        const am = bg.querySelector('#o3a');
        // D-O2n: summa qaysi oylarga tushishi — eng eski qarzdan boshlab, ortig'i keyingi oy balansiga
        const MONU = ['Yanvar', 'Fevral', 'Mart', 'Aprel', 'May', 'Iyun', 'Iyul', 'Avgust', 'Sentabr', 'Oktabr', 'Noyabr', 'Dekabr'];
        const split = () => {
            const amount = Number(am.value.replace(/\D/g, '')) || 0; const box = bg.querySelector('[data-split]'); if (!amount) { box.innerHTML = ''; return; }
            const z = curMem(); const ld0 = x.ledgers.find(l => l.m.id === z.m.id)?.r; if (!ld0) { box.innerHTML = ''; return; } // tarix ko'rinmasa taxmin qilinmaydi
            const led = (ld0.entries || []).filter(e2 => !e2.voided);
            const charges = led.filter(e2 => e2.kind === 'charge').sort((a2, b2) => String(a2.date).localeCompare(String(b2.date)));
            let pool2 = led.filter(e2 => e2.kind !== 'charge' && plus(e2)).reduce((a2, e2) => a2 + Math.abs(Number(e2.amount)), 0);
            const open = charges.map(c => { const need = Math.abs(Number(c.amount)); const take = Math.min(need, pool2); pool2 -= take; return { c, rest: need - take }; }).filter(o => o.rest > 0);
            let left = amount; const lines = [];
            for (const o of open) { if (!left) break; const t = Math.min(left, o.rest); left -= t; lines.push([MONU[Number(String(o.c.date).slice(5, 7)) - 1], t, t < o.rest ? `qoldi ${fmt(o.rest - t)}` : "to'liq yopiladi"]); }
            if (left > 0) { const nx = new Date(); nx.setMonth(nx.getMonth() + 1); lines.push([MONU[nx.getMonth()], left, 'balansga (oldindan)']); }
            box.innerHTML = lines.map(([m2, v2, n2]) => `<div style="display:flex;justify-content:space-between;align-items:center;padding:10px 12px;border-radius:12px;background:rgba(22,35,59,.04);font-size:13px"><span><b style="color:#16233B">${esc(m2)}</b> <span style="color:#6B7A95">· ${esc(n2)}</span></span><b style="color:#16233B;font-variant-numeric:tabular-nums">${fmt(v2)}</b></div>`).join('');
        };
        am.oninput = () => { const v = am.value.replace(/\D/g, ''); am.value = v ? fmt(Number(v)) : ''; split(); };
        setTimeout(split, 0);
        const curMem = () => mems.find(z => z.m.id === (bg.querySelector('#o3m')?.value || mems[0].m.id));
        bg.querySelector('#o3m')?.addEventListener('change', () => { const z = curMem(); bg.querySelector('[data-sub]').textContent = subLine(z); const b2 = Number(z.g.balance?.amount ?? 0); am.value = b2 < 0 ? fmt(Math.abs(b2)) : ''; });
        const err = t => { const e = bg.querySelector('[data-err]'); e.textContent = t; e.style.display = t ? 'block' : 'none'; };
        bg.querySelector('[data-ok]').onclick = async e => {
            const z = curMem(); const amount = Number(am.value.replace(/\D/g, ''));
            if (!(amount >= 1000)) return err('Summani kiriting (kamida 1 000)');
            const real = method === 'clickpayme' ? cp : method;
            const ts = bg.querySelector('#o3ts')?.value || '';
            if (needTs && !ts) return err('2+6 loyihasida qaysi sanadan faollashdi? Sanani kiriting');
            if (ts && ts > today()) return err('2+6 sanasi kelajakda boʻlishi mumkin emas');
            const date = bg.querySelector('#o3d').value || today(); const note = bg.querySelector('#o3n').value.trim();
            const b = e.currentTarget; b.disabled = true; err('');
            try {
                if (cashOn) {
                    const om = (opts.memberships || []).find(m => m.memberId === z.m.id) || {};
                    await api(`/api/students/${encodeURIComponent(id)}/payments`, { method: 'POST', headers: { 'X-Cash-Actor-Id': opts.actorId || window.getCurrentUser?.()?.id || '', 'Idempotency-Key': crypto.randomUUID() },
                        body: JSON.stringify({ groupId: z.g.id, memberId: om.memberId || z.m.id, amount, method: real, date: opts.today || date, ...(note ? { note } : {}), ...(ts ? { twoSixActivatedAt: ts } : {}) }) });
                } else {

                    await api(`/api/groups/${encodeURIComponent(z.g.id)}/members/${encodeURIComponent(z.m.id)}/payments`, { method: 'POST', body: JSON.stringify({ amount, method: real, date, note, ...(ts ? { twoSixActivatedAt: ts } : {}) }) });
                }
                close(); toast(`${fmt(amount)} so'm qabul qilindi ✓`); done?.();
            } catch (x2) { err(x2.message); b.disabled = false; }
        };
    }
    // Tahrirlash: F.I.Sh., telefon, ota-ona telefoni (/records — revision bilan)
    // D-O2e: Tahrirlash — Ism, Familiya, Telefon majburiy; qolgani (2-telefon, manzil, ota-ona) ixtiyoriy
    async function editModal(id, x, done) {
        let r; try { r = await api(`/api/students/${encodeURIComponent(id)}/records`); } catch (e) { return toast(e.message); }
        const parts = String(r.name || '').trim().split(/\s+/); const sur = /(ov|ova|ev|eva|yev|yeva|iy|aya)$/i;
        const [fam, ism] = parts.length > 1 && sur.test(parts[0]) ? [parts[0], parts.slice(1).join(' ')] : [parts.slice(1).join(' '), parts[0] || ''];
        const F = 'height:42px;border-radius:12px;border:1px solid rgba(22,35,59,.12);background:#fff;padding:0 14px;font-size:14px;color:#16233B;width:100%;box-sizing:border-box;font-family:inherit';
        const L = (t, req) => `<div style="font-size:12px;font-weight:600;color:#4A5873;margin-bottom:6px">${t}${req ? ' <b style="color:#C24141">*</b>' : ''}</div>`;
        const par = r.parents && r.parents.length ? r.parents : [{ role: 'Otasi', name: '', phone: r.parentPhone || '' }, { role: 'Onasi', name: '', phone: '' }];
        const prow = (p0, i) => `<div data-par style="display:grid;grid-template-columns:110px 1fr 1fr;gap:8px;margin-top:8px"><select data-pr style="${F}">${['Otasi', 'Onasi', 'Boshqa'].map(o => `<option${o === p0.role ? ' selected' : ''}>${o}</option>`).join('')}</select><input data-pn placeholder="Ismi" value="${esc(p0.name || '')}" style="${F}"><input data-pp placeholder="+998" value="${esc(p0.phone || '')}" style="${F}"></div>`;
        const body = `<div style="display:grid;grid-template-columns:1fr 1fr;gap:14px"><label>${L('Ism', 1)}<input id="eI" value="${esc(ism)}" style="${F}"></label><label>${L('Familiya', 1)}<input id="eF" value="${esc(fam)}" style="${F}"></label><label>${L('Telefon', 1)}<input id="eP" value="${esc(r.phone || '')}" placeholder="+998" style="${F}"></label><label>${L('2-telefon')}<input id="eP2" value="${esc(r.phone2 || '')}" placeholder="+998" style="${F}"></label></div>
<label style="display:block">${L('Manzil')}<input id="eA" value="${esc(r.address || '')}" style="${F}"></label>
<div><div style="font-size:11px;font-weight:700;color:#8A97AE;letter-spacing:.05em">OTA-ONA</div><div data-parlist>${par.map(prow).join('')}</div><button type="button" data-paradd style="margin-top:8px;border:0;background:transparent;color:#3568C4;font-weight:700;font-size:13px;cursor:pointer;padding:0">+ Yana qo'shish</button></div>
<div data-err style="color:#C24141;font-size:13px"></div>
<div style="display:flex;gap:10px;justify-content:flex-end"><button type="button" data-cancel style="height:42px;padding:0 18px;border-radius:12px;border:1px solid rgba(22,35,59,.12);background:#fff;font-size:14px;font-weight:600;color:#16233B;cursor:pointer">Bekor qilish</button><button type="button" data-ok style="height:42px;padding:0 22px;border-radius:12px;border:0;background:#16233B;color:#fff;font-size:14px;font-weight:700;cursor:pointer">Saqlash</button></div>`;
        const { bg, close } = dialog("O'quvchini tahrirlash", body, 620);
        bg.querySelector('[data-cancel]').onclick = close;
        bg.querySelector('[data-paradd]').onclick = () => bg.querySelector('[data-parlist]').insertAdjacentHTML('beforeend', prow({ role: 'Boshqa' }));
        bg.querySelector('[data-ok]').onclick = async e => {
            const ismV = bg.querySelector('#eI').value.trim(), famV = bg.querySelector('#eF').value.trim(), phone = bg.querySelector('#eP').value.trim();
            if (!ismV || !famV || !phone) return (bg.querySelector('[data-err]').textContent = 'Ism, familiya va telefon majburiy');
            const parents = [...bg.querySelectorAll('[data-par]')].map(rw => ({ role: rw.querySelector('[data-pr]').value, name: rw.querySelector('[data-pn]').value.trim(), phone: rw.querySelector('[data-pp]').value.trim() })).filter(p0 => p0.name || p0.phone);
            const v = { name: `${famV} ${ismV}`, phone, phone2: bg.querySelector('#eP2').value.trim(), address: bg.querySelector('#eA').value.trim(), parents };
            const curP = JSON.stringify(r.parents || []);
            const fields = Object.fromEntries(Object.entries(v).filter(([k, val]) => k === 'parents' ? JSON.stringify(val) !== curP : val !== (r[k] || '')));
            if (fields.parents && !r.parents?.length && parents[0]?.phone && parents[0].phone !== (r.parentPhone || '')) fields.parentPhone = parents[0].phone;
            if (!Object.keys(fields).length) return close();
            e.currentTarget.disabled = true;
            try { await api(`/api/students/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ expectedRevision: r.recordRevision, fields }) }); close(); toast('Saqlandi'); done?.(); }
            catch (x2) { bg.querySelector('[data-err]').textContent = x2.message; e.currentTarget.disabled = false; }
        };
    }
    // 2+6 faollashish sanasi (admin)
    function tsModal(id, x, done) {
        const cur = x.d.twoSix?.activatedAt || '';
        const { bg, close } = dialog('2+6 faollashgan sana', `<label style="${LBL}"><span>2+6 loyihasida qaysi sanadan faollashdi? <b style="color: #B42318">*</b></span><input id="t1" type="date" value="${esc(cur)}" max="${today()}" style="${INP}"></label><span style="font-size: 12px; color: #4A5873">2+6 platforma sanasi (orqa sana mumkin, kelajak emas). Oʻqituvchi maoshi shu sanadan keyingi darslardan hisoblanadi.</span><div data-err style="color: #B42318; font-size: 13px; font-weight: 600"></div><button type="button" data-ok style="height: 52px; border-radius: 15px; border: 0; background: #27519F; color: #FFFFFF; font-weight: 700; font-size: 15px">Saqlash</button>`, 460);
        bg.querySelector('[data-ok]').onclick = async e => {
            const v = bg.querySelector('#t1').value; if (!v) return (bg.querySelector('[data-err]').textContent = 'Sanani tanlang');
            if (v > today()) return (bg.querySelector('[data-err]').textContent = 'Kelajak sana boʻlmaydi');
            e.currentTarget.disabled = true;
            try { await api(`/api/twosix/activation/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ date: v }) }); close(); toast('2+6 sanasi saqlandi ✓'); done?.(); }
            catch (x2) { bg.querySelector('[data-err]').textContent = x2.message; e.currentTarget.disabled = false; }
        };
    }

    // ── Ro'yxat qatorlari (D-O6, D-R1b) ─────────────────────────────────────
    const TD = v => `<td style="padding: 8px 14px; text-align: left">${v}</td>`;
    const TH2 = t => `<th scope="col" style="padding: 12px 14px; text-align: left; position: sticky; top: 0; background: rgba(244,247,253,0.96)">${t}</th>`;
    const table = (heads, rows, empty, ncol) => `<table style="width: 100%; border-collapse: collapse; font-size: 13.5px"><thead><tr style="font-size: 11.5px; color: #4A5873; text-transform: uppercase; letter-spacing: .04em">${heads.map(TH2).join('')}</tr></thead><tbody>${rows || `<tr style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px"><td colspan="${ncol}" style="padding: 8px 14px; color: #4A5873">${esc(empty)}</td></tr>`}</tbody></table>`;
    const balTxt = b => b?.amount == null ? '—' : b.amount < 0 ? `<b style="color: #B42318">−${fmt(Math.abs(b.amount))} so'm</b>` : b.amount > 0 ? `<b style="color: #15803D">+${fmt(b.amount)} so'm</b>` : '<b>0 so\'m</b>';
    const kpiCard = (label, v, sub, img, delay) => `<div class="g rise" style="position: relative; border-radius: 22px; padding: 18px 20px; display: flex; flex-direction: column; gap: 6px; min-width: 0; overflow: hidden">${img ? `<img src="images/v2/${img}" alt="" class="fl" style="position: absolute; right: 12px; top: 10px; width: 54px; height: 54px; animation-delay: ${delay}">` : ''}<span style="font-size: 12px; font-weight: 600; color: #4A5873; text-transform: uppercase; letter-spacing: .04em; padding-right: 56px">${esc(label)}</span><span class="h" style="font-size: 28px; font-weight: 700; color: #16233B">${esc(v)}</span><span style="font-size: 12.5px; color: #27519F; font-weight: 600">${esc(sub)}</span></div>`;
    const catTag = c => c === 'naqd' ? tag("Naqd toʻlovchi", 'green') : `${tag('2+6 oʻquvchisi', 'blue')}${c === 'kasblar' || c === 'ilm-fan' ? `<span style="font-size: 12px; color: #4A5873">· ${c === 'kasblar' ? 'Kelajak kasblari' : 'Ilm-fan'}</span>` : ''}`;
    const appMark = s => { const ls = gi('students').find(z => z.id === s.id) || {}; return `${s.bookGiven || ls.bookGiven ? '📘 ✓' : '📘 —'}${appHid(ls) ? '' : ` · ${appOn(ls) ? `📱 ${esc(appLabel(ls).replace(/^Ulangan · /, ''))}` : '📱 Ulanmagan'}`}`; };
    const stuName = (s, size = 34, sub = '') => `<div style="display: flex; gap: 10px; align-items: center">${avatar(s.name, s.avatarUrl, size)}${sub ? `<div><b>${esc(s.name)}</b><div style="font-size: 12px; color: #4A5873">${esc(sub)}</div></div>` : `<b>${esc(s.name)}</b>`}</div>`;
    const bindRows = el => el.querySelectorAll('[data-stu]').forEach(tr => { tr.style.cursor = 'pointer'; tr.onclick = () => window.switchTab('v2page', { v2page: 'student', v2id: tr.dataset.stu }); });

    // D-O6: toifalar
    const CS = { cat: '', groupId: '', teacherId: '' };
    async function categories(el) {
        shell()?.setTitle("O'quvchilar · toifa", "2+6 (Kelajak kasblari / Ilm-fan) va naqd to'lovchilar");
        const q = o => new URLSearchParams(Object.entries({ lifecycle: 'active', pageSize: '1', ...o }).filter(([, v]) => v)).toString();
        const base = { groupId: CS.groupId, teacherId: CS.teacherId };
        const [all, t26, kas, ilm, naqd, list, opts] = await Promise.all([q(base), q({ ...base, category: '2+6' }), q({ ...base, category: 'kasblar' }), q({ ...base, category: 'ilm-fan' }), q({ ...base, category: 'naqd' }),
            new URLSearchParams(Object.entries({ lifecycle: 'active', pageSize: '50', category: CS.cat, ...base }).filter(([, v]) => v)).toString(), '']
            .map((s, i) => i === 6 ? api('/api/students/options').catch(() => ({})) : api('/api/students?' + s).catch(() => null)));
        if (!el.isConnected) return;
        const n = r => r?.pagination?.totalItems ?? '—';
        const seg = [['', 'Hammasi'], ['2+6', '2+6'], ['kasblar', 'Kelajak kasblari'], ['ilm-fan', 'Ilm-fan'], ['naqd', 'Naqd']];
        const dd = (label, key, list2) => `<button type="button" class="g" data-dd="${key}" style="position: relative; height: 40px; padding: 0 14px; border-radius: 13px; font-size: 13.5px; font-weight: 600; color: #16233B; display: flex; align-items: center; gap: 6px">${esc(list2.find(x => x[0] === CS[key])?.[1] || label)}${SVG(IC.down, 14)}<select aria-label="${esc(label)}" style="position: absolute; inset: 0; opacity: 0; cursor: pointer"><option value="">${esc(label)}: hammasi</option>${list2.map(([v, l]) => `<option value="${esc(v)}"${v === CS[key] ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></button>`;
        const rows = (list?.data || []).map(s => `<tr data-stu="${esc(s.id)}" style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px">${TD(stuName(s))}${TD(catTag(s.category))}${TD(esc((s.groups || []).find(g => g.status !== 'archived')?.name || s.groupName || '—'))}${TD(balTxt(s.balance))}${TD(appMark(s))}</tr>`).join('');
        el.innerHTML = `<div class="v2-page" style="display: flex; flex-direction: column; gap: 14px"><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kpiCard('Jami oʻquvchi', n(all), 'faol')}${kpiCard('2+6 · Kelajak kasblari', n(kas), 'subsidiya bilan')}${kpiCard('2+6 · Ilm-fan', n(ilm), 'subsidiya bilan')}${kpiCard('Naqd toʻlovchi', n(naqd), 'oylik toʻlov')}</div>
            <div style="display: flex; gap: 8px"><div class="g" style="height: 40px; padding: 0 6px; border-radius: 13px; display: flex; align-items: center; gap: 4px; font-size: 13px; font-weight: 600">${seg.map(([k, l]) => `<span role="button" tabindex="0" data-cat="${k}" style="padding: 6px 12px; cursor: pointer${k === CS.cat ? '; border-radius: 10px; background: #27519F; color: #FFFFFF' : ''}">${l}${k === '2+6' && t26 ? '' : ''}</span>`).join('')}</div>${dd('Guruh', 'groupId', (opts.groups || []).filter(g => !g.archived).map(g => [g.id, g.name]))}${dd('Ustoz', 'teacherId', (opts.teachers || []).map(t => [t.id, t.name]))}</div>
            <section class="g" style="border-radius: 24px; padding: 4px 6px; ">${table(['Oʻquvchi', 'Toifa', 'Guruh', 'Balans', 'Kitob · ilova'], rows, "O'quvchi topilmadi", 5)}</section>
            <p style="margin: 0; font-size: 12.5px; color: #4A5873">Toifa oʻquvchi qoʻshilganda yoki lid → oʻquvchi oʻtkazilganda tanlanadi. 2+6 da Yonda (1–2-oy) va subsidiya (3–8-oy) avtomatik; naqd toʻlovchida oylik hisob kalendar oyi boʻyicha.</p></div>`;
        el.querySelectorAll('[data-cat]').forEach(b => b.onclick = () => { CS.cat = b.dataset.cat; categories(el); });
        el.querySelectorAll('[data-dd] select').forEach(s => s.onchange = () => { CS[s.parentElement.dataset.dd] = s.value; categories(el); });
        bindRows(el);
    }

    // D-R1b: sotuv menejeri — men olib kelgan o'quvchilar
    const RS = { sel: null };
    async function myStudents(el) {
        shell()?.setTitle('Men olib kelgan oʻquvchilar', 'Lid boʻlgan paytdan bugungacha — toʻlov, davomat, ilova, tarix');
        const q = o => api('/api/students?' + new URLSearchParams(o).toString()).catch(() => null);
        const [counts, list, debt] = await Promise.all([api('/api/students/counts').catch(() => null), q({ pageSize: '50', page: '1' }), q({ pageSize: '1', lifecycle: 'active', balanceState: 'debt' })]);
        if (!el.isConnected) return;
        const total = counts ? ['trial', 'active', 'frozen', 'left', 'graduated', 'unassigned'].reduce((a, k) => a + (counts[k] || 0), 0) : '—';
        const LS = { active: ['Faol', 'green'], frozen: ['Muzlatilgan', 'blue'], left: ['Chiqib ketdi', 'grey'], graduated: ['Tamomlagan', 'grey'], trial: ['Sinovda', 'blue'], unassigned: ['Guruhsiz', 'grey'] };
        const data = list?.data || [];
        const stat = s => s.balance?.state === 'debt' && s.lifecycle === 'active' ? ['Qarzdor', 'red'] : LS[s.lifecycle] || ['—', 'grey'];
        const catT = c => tag(c === 'naqd' ? 'Naqd' : c === 'kasblar' ? '2+6 · Kelajak kasblari' : c === 'ilm-fan' ? '2+6 · Ilm-fan' : '2+6', c === 'naqd' ? 'green' : 'blue');
        if (!RS.sel || !data.some(s => s.id === RS.sel)) RS.sel = data[0]?.id || null;
        const rows = data.map(s => { const g = (s.groups || []).find(x => x.status !== 'archived') || s.groups?.[0]; const st = stat(s);
            return `<tr data-r1="${esc(s.id)}" style="border-top: 1px solid rgba(22,35,59,0.07); height: 48px; cursor: pointer${s.id === RS.sel ? '; background: rgba(39,81,159,0.06)' : ''}">${TD(stuName(s, 34, `lid → oʻquvchi: ${s.leadRef ? '✓' : '—'}`))}${TD(catT(s.category))}${TD(esc([g?.name, (g?.teacherName || '').split(' ')[0]].filter(Boolean).join(' · ') || '—'))}${TD(tag(...st))}${TD('—')}${TD(appMark(s))}</tr>`; }).join('');
        el.innerHTML = `<div class="v2-page" style="display: flex; flex-direction: column; gap: 14px"><div style="display: grid; grid-template-columns: repeat(4,1fr); gap: 14px">${kpiCard('Olib kelgan oʻquvchilarim', String(total), 'hammasi')}${kpiCard('Faol', String(counts?.active ?? '—'), 'hozir oʻqiyapti')}${kpiCard('Qarzdor', String(debt?.pagination?.totalItems ?? '—'), 'eslatma yuboring', 'wallet.png', '-3s')}${kpiCard('Bonusim', '—', 'sotuvlardan', 'coins.png', '-4s')}</div>
            <div style="display: grid; grid-template-columns: 1.55fr 1fr; gap: 14px"><section class="g" style="border-radius: 24px; padding: 4px 6px; max-height: calc(100vh - 360px); overflow: auto">${table(['Oʻquvchi', 'Toifa', 'Guruh · ustoz', 'Holat', 'Davomat', 'Kitob · ilova'], rows, "Sizga biriktirilgan o'quvchi yo'q", 6)}</section><section data-r1-hist class="g" style="border-radius: 24px; padding: 20px 22px; "><div style="font-size: 13px; color: #4A5873">Yuklanmoqda…</div></section></div>
            <p style="margin: 0; font-size: 12.5px; color: #4A5873">Menejer faqat oʻzi olib kelgan oʻquvchilarni koʻradi (ROP — jamoasinikini, admin — hammasini). Tahrirlash yoʻq, faqat koʻrish; qarzdorga toʻlov eslatmasini yuborish mumkin. Jamoa Appʼda ham shu roʻyxat.</p></div>`;
        el.querySelectorAll('[data-r1]').forEach(tr => tr.onclick = () => { RS.sel = tr.dataset.r1; el.querySelectorAll('[data-r1]').forEach(x2 => { x2.style.background = x2 === tr ? 'rgba(39,81,159,0.06)' : ''; }); hist(); });
        const hist = async () => {
            const box = el.querySelector('[data-r1-hist]'); const s = data.find(x2 => x2.id === RS.sel);
            if (!s) { box.innerHTML = '<div style="font-size: 13px; color: #4A5873">Oʻquvchi tanlanmagan</div>'; return; }
            const p = await api(`/api/students/${encodeURIComponent(s.id)}`).catch(() => null);
            const mems = (p?.groups || []).flatMap(g => (g.memberships || []).map(m => ({ g, m })));
            const leds = await Promise.all(mems.map(({ g, m }) => api(`/api/groups/${encodeURIComponent(g.id)}/members/${encodeURIComponent(m.id)}/ledger`).then(r => (r.entries || []).map(e => ({ ...e, g }))).catch(() => [])));
            if (RS.sel !== s.id) return;
            const att = (p?.groups || []).find(g => g.attendance)?.attendance;
            // Hodisalar: to'lovlar (kassa), guruhga qo'shilish, lid (sotuv holati)
            let lead = null; try { const lr = s.leadRef; if (lr) lead = (window.getLeadBuckets?.()?.[lr.lang] || []).find(l => l.id === lr.id) || null; } catch { lead = null; }
            const ev = [...leds.flat().filter(e => e.kind === 'payment' && !e.voided).map(e => ({ c: '#15803D', t: `Toʻlov: ${fmt(e.amount)} · ${PM[e.method] || e.method || ''}`.replace(/ · $/, ''), d: e.date })),
                ...mems.map(({ g, m }) => ({ c: '#27519F', t: `Guruhga qoʻshildi: ${g.name}`, d: m.startDate })),
                ...(lead ? [{ c: '#B45309', t: `Lid keldi · ${lead.source || '—'}`, d: String(lead.createdAt || lead.date || '').slice(0, 10) }] : [])]
                .filter(e => e.d).sort((a2, b2) => String(b2.d).localeCompare(String(a2.d)));
            const dot = c => `<span style="width: 8px; height: 8px; border-radius: 4px; background: ${c}; flex-shrink: 0"></span>`;
            const items = ev.slice(0, 9).map(e => `<div style="display: flex; gap: 10px; align-items: center; padding: 9px 0; ${LINE}; font-size: 13px">${dot(e.c)}<span style="flex: 1">${esc(e.t)}</span><span style="font-size: 12px; color: #4A5873">${esc(dS(e.d))}</span></div>`).join('');
            box.innerHTML = `<div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px"><h2 class="h" style="margin: 0; font-size: 18px">${esc(s.name)} — toʻliq tarix</h2><span style="font-size: 12px; color: #4A5873">faqat koʻrish</span></div><div style="display: flex; gap: 6px; flex-wrap: wrap; margin-bottom: 8px">${tag(`Balans: ${s.balance?.amount == null ? '—' : signed(s.balance.amount) + " so'm"}`, 'green')}${tag(`Davomat ${att?.percentage != null ? Math.round(att.percentage) + '%' : '—'}`, 'blue')}${tag('Seriya — kun', 'amber')}</div>${items || `<div style="padding: 9px 0; ${LINE}; font-size: 13px; color: #4A5873">Lid tarixi yoʻq</div>`}`;
        };
        hist();
    }

    // Lid kartasidan (Darsga yozildi → To'lov qabul qilish): profilga o'tmasdan to'lov oynasi. Ruxsatni server tekshiradi (sotuvchi — faqat o'z lidi)
    async function payFor(id, done) {
        try { await payModal(id, await load(id), done); } catch (e) { toast(e.message || "To'lov oynasi ochilmadi"); }
    }
    window.V2Stu = { payFor, student, 'student-cats': categories, myStudents, openStudent: id => window.switchTab('v2page', { v2page: 'student', v2id: id }) };
})();
