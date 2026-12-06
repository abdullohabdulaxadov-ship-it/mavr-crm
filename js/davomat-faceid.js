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
    // J-HomeFaceCard holati (/davomat sahifasida ham): Keldim / kechikdi / kelmagan / safarda / dam kuni / yakunlandi
    const TONE = { ok: '#15803D', warn: '#B45309', bad: '#DC2626', vio: '#7C3AED', brand: '#27519F', muted: '#4B5870' };
    async function dayCard() {
        const box = document.getElementById('dayCard'); if (!box) return;
        try {
            const st = await api('/me/status');
            if (!st.linked) { box.innerHTML = ''; return; }
            const c = TONE[st.card.tone] || TONE.muted;
            box.innerHTML = `<div class="card" style="border-left:4px solid ${c};margin-bottom:12px"><div style="font-size:12px;font-weight:700;color:${c};text-transform:uppercase">Face ID davomat</div><div style="font-size:16px;font-weight:700;margin-top:2px">${esc(st.card.title)}</div>${st.card.sub ? `<div class="muted" style="font-size:12.5px;margin-top:2px">${esc(st.card.sub)}</div>` : ''}</div>`;
        } catch { box.innerHTML = ''; }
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
        dayCard();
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
        if (me.selfReport && me.yesterdayOpen) return renderYesterday(me);
        const timeline = me.today.length
            ? `<ul class="timeline">${me.today.map(m => `<li><span>${esc(m.label)}${m.source === 'manual' ? ' <span class="pill idle">qo‘lda</span>' : ''}${m.selfReported ? `<small>qo‘lda kiritilgan · Face ID ${esc(m.verifiedTime)}</small>` : ''}</span><b>${esc(m.time)}</b></li>`).join('')}</ul>`
            : '<p class="muted">Bugun hali belgi yo‘q.</p>';
        const buttons = me.next.map(k => `<button class="btn ${KIND[k][1]}" data-kind="${k}">${KIND[k][0]}</button>`).join('');
        app.innerHTML = `<div class="card center"><div class="muted">Hozir (Toshkent)</div><div class="clock">${now}</div>
                <span class="pill ok">Yuz namunasi tasdiqlangan</span></div>
            <div class="card"><b>Bugun</b>${timeline}</div>
            <div class="card">${buttons}
                <p class="muted center" style="margin:12px 0 0">${esc(me.office.name)} — ${me.office.radius} m radiusda bo‘lishingiz kerak</p></div>`;
        const lastTime = me.today.length ? me.today[me.today.length - 1].time : '';
        app.querySelectorAll('[data-kind]').forEach(b => {
            const k = b.dataset.kind;
            b.onclick = () => (me.selfReport && k !== 'break' ? renderSelfTime(k, lastTime) : checkFlow(k));
        });
    }

    // ── O'z vaqtini qo'lda kiritish (faqat ruxsat berilgan xodimlar; Face ID baribir majburiy) ──
    const ICON_CLOCK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>';
    const nowClock = () => new Date(Date.now() + 5 * 3600000).toISOString().slice(11, 16);
    function selfTimeCard({ title, note, label, hint, value, required, button }) {
        return `<div class="card"><h2>${esc(title)}</h2><div class="selftime-note"><span class="ic">${ICON_CLOCK}</span><span>${note}</span></div></div>
            <div class="card"><label for="selfTime"><b>${esc(label)}</b></label>
                <div class="selftime-field"><input type="time" id="selfTime" value="${esc(value || '')}"${required ? ' required' : ''}>
                <button type="button" class="btn now" id="selfNow">Hozir</button></div>
                <p class="muted" style="margin:8px 0 0">${esc(hint)}</p><p class="selftime-err" id="selfErr" role="alert"></p>
                <button class="btn" id="selfGo">${esc(button)}</button>
                <button class="btn quiet" id="selfBack">Orqaga</button>
                <p class="muted center" style="margin:8px 0 0">Face ID baribir majburiy: kamera, bosh burish va joylashuv tekshiriladi</p></div>`;
    }
    function renderSelfTime(kind, lastTime) {
        const isIn = kind === 'in';
        app.innerHTML = selfTimeCard({
            title: KIND[kind][0],
            note: isIn ? 'Agar Face ID’dan o‘tayotgan vaqtingiz ishga kelgan vaqtingizdan kechroq bo‘lsa, <b>aslida kelgan vaqtingizni</b> kiriting.'
                : 'Agar ishdan aslida avvalroq ketgan bo‘lsangiz, <b>aslida ketgan vaqtingizni</b> kiriting.',
            label: isIn ? 'Aslida kelgan vaqtingiz (ixtiyoriy)' : 'Aslida ketgan vaqtingiz (ixtiyoriy)',
            hint: `Bo‘sh qoldirsangiz — hozirgi vaqt (${nowClock()}) yoziladi.${lastTime ? ` Oldingi belgidan (${lastTime}) erta bo‘lmasin.` : ''}`,
            button: 'Face ID’dan o‘tish',
        });
        const input = app.querySelector('#selfTime'), err = app.querySelector('#selfErr');
        app.querySelector('#selfNow').onclick = () => { input.value = ''; err.textContent = ''; };
        app.querySelector('#selfBack').onclick = load;
        app.querySelector('#selfGo').onclick = () => {
            const v = input.value;
            if (v && v > nowClock()) { err.textContent = 'Vaqt hozirgi vaqtdan kech bo‘lmasin'; return; }
            if (v && lastTime && v < lastTime) { err.textContent = `Vaqt oldingi belgidan (${lastTime}) erta bo‘lmasin`; return; }
            checkFlow(kind, v ? { reportedTime: v } : {});
        };
    }
    function renderYesterday(me) {
        const y = me.yesterdayOpen;
        app.innerHTML = selfTimeCard({
            title: 'Kecha — Ketdim',
            note: 'Kecha <b>Ketdim</b> belgilanmagan. Kecha soat nechida ishni yakunlagansiz?',
            label: 'Kecha ishni yakunlagan vaqtingiz',
            hint: `Kechagi oxirgi belgi (${y.time}) dan keyin, 23:59 gacha. Face ID tasdig‘idan so‘ng kechagi kunga Ketdim yoziladi.`,
            required: true,
            button: 'Tasdiqlash · Face ID',
        });
        app.querySelector('#selfNow').hidden = true;
        app.querySelector('#selfBack').hidden = true;
        const input = app.querySelector('#selfTime'), err = app.querySelector('#selfErr');
        app.querySelector('#selfGo').onclick = () => {
            const v = input.value;
            if (!v) { err.textContent = 'Ketgan vaqtingizni kiriting'; return; }
            if (v < y.time) { err.textContent = `Vaqt kechagi oxirgi belgidan (${y.time}) erta bo‘lmasin`; return; }
            checkFlow('out', { reportedTime: v, forDate: 'yesterday' });
        };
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
    async function checkFlow(kind, extra = {}) {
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
            const payload = { kind, challenge: ch.id, frame: front, turned, location: location.error ? null : location, ...extra };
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
                app.innerHTML = `<div class="card center"><div class="big ok">✓</div><h2>${esc(extra.forDate === 'yesterday' ? 'Kechagi ketish belgilandi' : DONE[kind])}</h2>
                    <div class="clock">${esc(res.clock)}</div>${res.selfReported ? `<p class="muted">qo‘lda kiritilgan · Face ID ${esc(res.verifiedClock)}</p>` : ''}
                    <button class="btn quiet" id="back">Yopish</button></div>`;
                app.querySelector('#back').onclick = load;
            } else {
                const more = res.reason === 'outside' && res.distance ? ` Binogacha taxminan ${res.distance} m.`
                    : res.reason === 'no_location' && location.error ? ' ' + location.error : '';
                fail(res.message + more, () => checkFlow(kind, extra));
            }
        } catch (e) {
            st.cam?.stop();
            if (e.cancelled) return;
            if (e.code === 'wrong_order') return load();
            fail(e.message, () => checkFlow(kind, extra));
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
