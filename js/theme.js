// Tezlik: Intl.DateTimeFormat har chaqiruvda qayta yaratilmaydi (sana formatlash minglab lidda sekinlashtirardi).
// Natija o'zgarmaydi — bir xil sozlamali formatlovchi keshdan olinadi.
(function () {
    if (window.__intlCache || typeof Intl === 'undefined') return;
    const Orig = Intl.DateTimeFormat; const cache = new Map();
    const get = (loc, opt) => { let k; try { k = JSON.stringify([loc ?? null, opt ?? null]); } catch { return new Orig(loc, opt); } let f = cache.get(k); if (!f) { f = new Orig(loc, opt); if (cache.size > 300) cache.clear(); cache.set(k, f); } return f; };
    window.__intlCache = get;
    try { Intl.DateTimeFormat = new Proxy(Orig, { construct: (t, a) => get(a[0], a[1]), apply: (t, th, a) => get(a[0], a[1]) }); } catch { /* eski brauzer */ }
    const P = Date.prototype;
    const wrap = (name, defaults) => { const o = P[name]; P[name] = function (loc, opt) { if (isNaN(this)) return o.call(this, loc, opt); try { const op = opt ? { ...opt } : undefined; const need = !op || !Object.keys(op).some(k => defaults.includes(k)); return get(loc, need ? { ...(op || {}), ...DEF[name] } : op).format(this); } catch { return o.call(this, loc, opt); } }; };
    const DEF = { toLocaleDateString: { year: 'numeric', month: 'numeric', day: 'numeric' }, toLocaleTimeString: { hour: 'numeric', minute: 'numeric', second: 'numeric' }, toLocaleString: { year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' } };
    const DK = ['weekday', 'era', 'year', 'month', 'day', 'dateStyle'], TK = ['hour', 'minute', 'second', 'dayPeriod', 'timeStyle', 'fractionalSecondDigits'];
    wrap('toLocaleDateString', DK); wrap('toLocaleTimeString', TK); wrap('toLocaleString', [...DK, ...TK]);
})();
// Mavriyat.uz — tungi / kunduzgi rejim (barcha sahifalar)

(function applyThemeEarly() {
    if (localStorage.getItem('mv_theme') === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
    }
})();

function getTheme() {
    return localStorage.getItem('mv_theme') || 'light';
}

function setTheme(theme) {
    localStorage.setItem('mv_theme', theme);
    if (theme === 'dark') {
        document.documentElement.setAttribute('data-theme', 'dark');
    } else {
        document.documentElement.removeAttribute('data-theme');
    }
    updateThemeButton();
}

function toggleTheme() {
    setTheme(getTheme() === 'dark' ? 'light' : 'dark');
}

function updateThemeButton() {
    const btn = document.getElementById('themeToggle');
    if (!btn) return;
    const isDark = getTheme() === 'dark';
    btn.title = isDark ? 'Kunduzgi rejim' : 'Tungi rejim';
    btn.innerHTML = isDark
        ? `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>`
        : `<svg viewBox="0 0 24 24"><path d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/></svg>`;
    btn.classList.toggle('theme-active', isDark);
}

function initTheme() {
    updateThemeButton();
    const btn = document.getElementById('themeToggle');
    if (btn) btn.addEventListener('click', toggleTheme);
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initTheme);
} else {
    initTheme();
}
