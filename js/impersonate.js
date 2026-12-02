// Admin → xodim kabinetiga kirish (tekshirish uchun) va adminga qaytish.
// Admin tokeni localStorage'da 'mv_imp_return' ostida saqlanadi; xodim
// kabinetida tepada doim "Adminga qaytish" paneli turadi. Xodim tokeni
// 4 soatlik — tugasa (yoki login sahifasiga tushib qolsa) admin avtomatik qaytadi.
(function () {
    const KEY = 'mv_imp_return';
    const read = () => { try { return JSON.parse(localStorage.getItem(KEY) || 'null'); } catch { return null; } };

    function restoreAdmin() {
        const saved = read();
        if (!saved?.token) return false;
        localStorage.setItem('mv_token', saved.token);
        localStorage.setItem('mv_currentUser', JSON.stringify(saved.user || {}));
        localStorage.removeItem(KEY);
        return true;
    }

    async function startImpersonation(login) {
        if (read()) { alert('Avval hozirgi xodim kabinetidan adminga qayting'); return; }
        try {
            const res = await apiFetch('/api/auth/impersonate', { method: 'POST', body: JSON.stringify({ login }) });
            localStorage.setItem(KEY, JSON.stringify({
                token: localStorage.getItem('mv_token'),
                user: JSON.parse(localStorage.getItem('mv_currentUser') || '{}'),
                targetName: res.user?.name || login,
            }));
            setSession(res.token, res.user);
            // Admin oxirgi ochgan bo'lim xodimga o'tmasin
            try { localStorage.removeItem('mv_last_tab_v1'); } catch { /* */ }
            location.href = 'index.html';
        } catch (err) {
            alert(err.message);
        }
    }

    async function backToAdmin() {
        try { await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('mv_token')}` } }); } catch { /* */ }
        restoreAdmin();
        location.href = 'index.html';
    }

    function banner() {
        const saved = read();
        if (!saved || document.getElementById('impBanner')) return;
        const bar = document.createElement('div');
        bar.id = 'impBanner';
        bar.style.cssText = 'position:fixed;top:0;left:0;right:0;z-index:99999;background:#16233B;color:#fff;'
            + 'display:flex;align-items:center;justify-content:center;gap:14px;padding:8px 12px;font-size:13px;font-weight:600;'
            + 'box-shadow:0 2px 10px rgba(0,0,0,.2)';
        const name = String(saved.targetName || 'xodim').replace(/[<>&"]/g, '');
        bar.innerHTML = `<span>👁 Siz <b>${name}</b> kabinetidasiz (admin tekshiruvi)</span>`
            + '<button type="button" style="background:#fff;color:#16233B;border:0;border-radius:8px;padding:6px 12px;font-weight:700;cursor:pointer">Adminga qaytish</button>';
        bar.querySelector('button').addEventListener('click', backToAdmin);
        document.body.appendChild(bar);
        document.body.style.paddingTop = '40px';
    }

    // Login sahifasida qolib ketgan bo'lsa (xodim tokeni tugagan) — adminga qaytaramiz
    const onLogin = /login(\.html)?$/.test(location.pathname) || location.pathname === '/' || !!document.getElementById('loginForm');
    if (onLogin && read()) {
        if (restoreAdmin()) location.replace('index.html');
        return;
    }
    if (read() && !localStorage.getItem('mv_token')) { restoreAdmin(); location.reload(); return; }

    window.startImpersonation = startImpersonation;
    window.backToAdmin = backToAdmin;
    if (onLogin) return;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', banner);
    else banner();
})();
