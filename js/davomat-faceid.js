// Xodim davomati — telefonda: yuz (Face ID) + Mavr binosi lokatsiyasi. Sahifa: /davomat
// Server: /api/face-attendance (server/routes/faceAttendance.js). Kamera va GPS oqimi Domwork jamoa ilovasidan.
(function () {
    'use strict';
    const API = '/api/face-attendance';
    const W = 360, H = 480;
    const app = document.getElementById('app');
    const who = document.getElementById('who');
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const wait = ms => new Promise(r => setTimeout(r, ms));
    const token = () => { try { return (localStorage.getItem('mv_token') || '').replace(/"/g, ''); } catch { return ''; } };
    const KIND = { in: ['Keldim', ''], break: ['Tushlikka chiqdim', 'break'], out: ['Ketdim', 'out'] };
    const DONE = { in: 'Kelish belgilandi', break: 'Tushlikka chiqish belgilandi', out: 'Ketish belgilandi' };

    async function api(path, body, method) {
        const res = await fetch(API + path, {
            method: method || (body ? 'POST' : 'GET'),
            headers: { Authorization: 'Bearer ' + token(), ...(body ? { 'Content-Type': 'application/json' } : {}) },
            body: body ? JSON.stringify(body) : undefined,
        });
        if (res.status === 401) { goLogin(); throw Object.assign(new Error('Qayta kiring'), { status: 401 }); }
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw Object.assign(new Error(data.error || 'Xatolik'), { status: res.status, code: data.code });
        return data;
    }
    function goLogin() { location.href = '/login.html?next=/davomat'; }

    // ── Kamera va joylashuv ──────────────────────────────────────────────────
    function stageHtml(note) {
        return `<div class="card"><div class="stage">
            <video playsinline muted autoplay></video>
            <svg viewBox="0 0 300 400" aria-hidden="true"><defs><mask id="m"><rect width="300" height="400" fill="#fff"/>
            <ellipse cx="150" cy="185" rx="104" ry="138" fill="#000"/></mask></defs>
            <rect width="300" height="400" fill="rgba(12,20,36,.55)" mask="url(#m)"/>
            <ellipse class="oval" cx="150" cy="185" rx="104" ry="138" fill="none" stroke-width="3"/></svg>
            <div class="count" aria-live="assertive"></div><div class="turn" hidden></div>
        </div><p class="prompt" aria-live="polite">${esc(note)}</p>
        <button type="button" class="btn quiet" id="cancel">Bekor qilish</button></div>`;
    }
    async function startCamera() {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Bu brauzer kamerani qo‘llab-quvvatlamaydi. Chrome yoki Safari’ning yangi versiyasidan foydalaning.');
        let stream;
        try {
            stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 720 }, height: { ideal: 960 } } });
        } catch (e) {
            if (e && (e.name === 'NotAllowedError' || e.name === 'SecurityError')) throw new Error('Kameraga ruxsat berilmagan. Manzil satridagi qulf belgisidan kameraga ruxsat bering.');
            if (e && e.name === 'NotFoundError') throw new Error('Qurilmada kamera topilmadi.');
            throw new Error('Kamerani ochib bo‘lmadi. Boshqa ilova kamerani band qilmaganini tekshiring.');
        }
        const video = app.querySelector('video');
        video.srcObject = stream;
        await new Promise(resolve => { if (video.readyState >= 2) resolve(); else video.onloadeddata = resolve; setTimeout(resolve, 3000); });
        await video.play().catch(() => {});
        return { video, stop: () => stream.getTracks().forEach(t => t.stop()) };
    }
    function grab(video) {
        const c = document.createElement('canvas');
        c.width = W; c.height = H;
        const vw = video.videoWidth || 640, vh = video.videoHeight || 480, ratio = W / H;
        let sw = vw, sh = vh, sx = 0, sy = 0;
        if (vw / vh > ratio) { sw = vh * ratio; sx = (vw - sw) / 2; } else { sh = vw / ratio; sy = (vh - sh) / 2; }
        c.getContext('2d').drawImage(video, sx, sy, sw, sh, 0, 0, W, H);
        return c.toDataURL('image/png');
    }
    async function countdown(seconds, prompt) {
        const count = app.querySelector('.count'), p = app.querySelector('.prompt');
        if (prompt) p.textContent = prompt;
        for (let s = seconds; s > 0; s--) { count.textContent = s; await wait(1000); }
        count.textContent = '';
        const stage = app.querySelector('.stage');
        stage.classList.add('flash'); setTimeout(() => stage?.classList.remove('flash'), 250);
    }
    function locate() {
        return new Promise(resolve => {
            if (!navigator.geolocation) return resolve({ error: 'Brauzer joylashuvni aniqlay olmaydi.' });
            navigator.geolocation.getCurrentPosition(
                p => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
                e => resolve({ error: e.code === 1 ? 'Joylashuvga ruxsat berilmagan. Brauzer sozlamalarida bu saytga joylashuv ruxsatini yoqing.' : 'Joylashuvni aniqlab bo‘lmadi. GPS yoqilganini tekshiring.' }),
                { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 });
        });
    }
    function session() {
        const st = { cancelled: false, cam: null };
        st.alive = () => { if (st.cancelled) { st.cam?.stop(); throw Object.assign(new Error('cancelled'), { cancelled: true }); } };
        const btn = app.querySelector('#cancel');
        if (btn) btn.onclick = () => { st.cancelled = true; st.cam?.stop(); load(); };
        return st;
    }
    const loading = text => { app.innerHTML = `<div class="card loading"><span class="spinner"></span>${esc(text)}</div>`; };

    // ── Bosh ko'rinish ───────────────────────────────────────────────────────
    async function load() {
        if (!token()) return goLogin();
        loading('Yuklanmoqda…');
        let me;
        try { me = await api('/me'); }
        catch (e) {
            if (e.status === 401) return;
            who.textContent = '';
            app.innerHTML = `<div class="card center"><div class="big bad">!</div><h2>Ochib bo‘lmadi</h2><p>${esc(e.message)}</p>
                <button class="btn quiet" onclick="location.reload()">Qayta urinish</button></div>`;
            return;
        }
        if (me.linked === false) { who.textContent = ''; app.innerHTML = `<div class="card center"><div class="big">i</div><h2>Akkaunt biriktirilmagan</h2><p>${esc(me.message || '')}</p></div>`; return; }
        who.textContent = me.employee.name;
        if (me.face === 'none' || me.face === 'rejected') return renderEnroll(me);
        if (me.face === 'pending') {
            app.innerHTML = `<div class="card center"><div class="big" style="background:var(--warn)">⏳</div><h2>Yuz namunangiz tekshirilmoqda</h2>
                <p class="muted">Rahbariyat tasdiqlagach shu sahifada “Keldim” tugmasi chiqadi.</p>
                <button class="btn quiet" onclick="location.reload()">Yangilash</button></div>`;
            return;
        }
        const now = new Date(Date.now() + 5 * 3600000).toISOString().slice(11, 16);
        const timeline = me.today.length
            ? `<ul class="timeline">${me.today.map(m => `<li><span>${esc(m.label)}${m.source === 'manual' ? ' <span class="pill idle">qo‘lda</span>' : ''}</span><b>${esc(m.time)}</b></li>`).join('')}</ul>`
            : '<p class="muted">Bugun hali belgi yo‘q.</p>';
        const buttons = me.next.map(k => `<button class="btn ${KIND[k][1]}" data-kind="${k}">${KIND[k][0]}</button>`).join('');
        app.innerHTML = `<div class="card center"><div class="muted">Hozir (Toshkent)</div><div class="clock">${now}</div>
                <span class="pill ok">Yuz namunasi tasdiqlangan</span></div>
            <div class="card"><b>Bugun</b>${timeline}</div>
            <div class="card">${buttons}
                <p class="muted center" style="margin:12px 0 0">${esc(me.office.name)} — ${me.office.radius} m radiusda bo‘lishingiz kerak</p></div>`;
        app.querySelectorAll('[data-kind]').forEach(b => { b.onclick = () => checkFlow(b.dataset.kind); });
    }

    // ── Yuz namunasini yuborish (birinchi marta) ─────────────────────────────
    function renderEnroll(me) {
        app.innerHTML = `<div class="card"><h2>${me.face === 'rejected' ? 'Yuz namunasi qayta kerak' : 'Avval yuzingizni ro‘yxatdan o‘tkazing'}</h2>
            ${me.face === 'rejected' ? '<p><span class="pill bad">Oldingi rasm rad etilgan</span></p>' : ''}
            <ol class="steps"><li>Yorug‘ joyda turing, ko‘zoynak va kepkani yeching.</li><li>Kameraga to‘g‘ri qarang — 2 ta rasm olinadi.</li>
            <li>Rahbariyat tasdiqlagach, har kuni “Keldim / Ketdim” shu sahifada belgilanadi.</li></ol>
            <button class="btn" id="enroll">Yuzimni ro‘yxatdan o‘tkazish</button></div>`;
        app.querySelector('#enroll').onclick = enrollFlow;
    }
    async function enrollFlow() {
        app.innerHTML = stageHtml('Yuzingizni ramka ichiga joylang');
        const st = session();
        try {
            st.cam = await startCamera();
            st.alive();
            await countdown(3, 'Kameraga to‘g‘ri qarang');
            st.alive();
            const a = grab(st.cam.video);
            await countdown(2, 'Yana bir marta — to‘g‘ri qarang');
            st.alive();
            const b = grab(st.cam.video);
            st.cam.stop(); st.cam = null;
            loading('Rasm tekshirilmoqda — 10–20 soniya…');
            await api('/me/face', { frames: [a, b] });
            load();
        } catch (e) {
            st.cam?.stop();
            if (e.cancelled) return;
            fail(e.message, enrollFlow);
        }
    }

    // ── Belgilash ────────────────────────────────────────────────────────────
    async function checkFlow(kind) {
        app.innerHTML = stageHtml('Yuzingizni ramka ichiga joylang');
        const st = session();
        try {
            const geo = locate();
            st.cam = await startCamera();
            st.alive();
            const ch = await api('/me/challenge', {});
            st.alive();
            await countdown(3, 'Kameraga to‘g‘ri qarang');
            st.alive();
            const front = grab(st.cam.video);
            // Ekran ko'zgudek: xodimning chap tomoni ekranning chap tomonida.
            const turn = app.querySelector('.turn');
            turn.hidden = false; turn.dataset.dir = ch.direction; turn.textContent = ch.direction === 'left' ? '⟵' : '⟶';
            await countdown(2, ch.direction === 'left' ? 'Endi boshingizni sekin CHAPGA buring' : 'Endi boshingizni sekin O‘NGGA buring');
            st.alive();
            const turned = grab(st.cam.video);
            st.cam.stop(); st.cam = null;
            loading('Joylashuv aniqlanmoqda…');
            const location = await geo;
            loading('Yuz tekshirilmoqda — 10–20 soniya…');
            const payload = { kind, challenge: ch.id, frame: front, turned, location: location.error ? null : location };
            let res;
            for (let tryNo = 0; ; tryNo++) {
                try { res = await api('/me/check', payload); break; }
                catch (e) {
                    if (e.status !== 503 || tryNo >= 4) throw e;
                    loading('Hozir navbat band — bir necha soniyada qayta tekshiriladi…');
                    await wait(5000 + tryNo * 3000);
                }
            }
            if (res.ok) {
                app.innerHTML = `<div class="card center"><div class="big ok">✓</div><h2>${esc(DONE[kind])}</h2>
                    <div class="clock">${esc(res.clock)}</div>
                    <button class="btn quiet" id="back">Yopish</button></div>`;
                app.querySelector('#back').onclick = load;
            } else {
                const extra = res.reason === 'outside' && res.distance ? ` Binogacha taxminan ${res.distance} m.`
                    : res.reason === 'no_location' && location.error ? ' ' + location.error : '';
                fail(res.message + extra, () => checkFlow(kind));
            }
        } catch (e) {
            st.cam?.stop();
            if (e.cancelled) return;
            if (e.code === 'wrong_order') return load();
            fail(e.message, () => checkFlow(kind));
        }
    }
    function fail(message, retry) {
        app.innerHTML = `<div class="card center"><div class="big bad">!</div><h2>Belgilanmadi</h2><p>${esc(message)}</p>
            <button class="btn" id="retry">Qayta urinish</button><button class="btn quiet" id="back">Orqaga</button></div>`;
        app.querySelector('#retry').onclick = retry;
        app.querySelector('#back').onclick = load;
    }

    load();
})();
