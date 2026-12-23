// 2026-12-23 (Abdulloh): «Kelmadi» belgilanganda sababi so'raladi — tayyor variant yoki qo'lda yozilgan izoh.
// Kompyuter va Jamoa uchun bitta oyna. Davomat so'rovini (PUT /api/groups/:id/attendance) ushlab, sababni `note` ga qo'shadi;
// sabab bot xabarlarida va dars yakuni ro'yxatida chiqadi. Ustozga so'ralmaydi (bir bosishda belgilaydi).
(function () {
    const REASONS = [['Kasal', 'excused'], ['Oilaviy sabab', 'excused'], ['Maktabda / darsi bor'], ['Ishda'], ['Esidan chiqibdi'], ["Vaqti to'g'ri kelmadi"],
        ['Uzoqda / shahardan tashqarida'], ['Telefonni olmadi'], ['Sababsiz']];
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const F = 'Inter,"Plus Jakarta Sans",system-ui,sans-serif';
    let openNow = null, last = null;
    // reasons bo'sh bo'lsa — faqat matn maydoni. Natija: {note, status} yoki null (bekor)
    function open({ title, text, reasons, placeholder }) {
        if (openNow) return openNow;
        openNow = new Promise(resolve => {
            let pick = '';
            const el = document.createElement('div');
            el.setAttribute('data-att-reason', '1');
            el.style.cssText = `position:fixed;inset:0;z-index:2147483150;background:rgba(22,35,59,.42);display:flex;align-items:center;justify-content:center;padding:16px;font-family:${F}`;
            el.innerHTML = `<form role="dialog" aria-modal="true" aria-label="${esc(title)}" style="width:440px;max-width:100%;max-height:92vh;overflow:auto;box-sizing:border-box;background:#fff;border-radius:24px;padding:20px;display:grid;gap:14px;color:#16233B;box-shadow:0 24px 60px rgba(22,35,59,.3)">
                <div><b style="font-size:19px">${esc(title)}</b><div style="font-size:13.5px;color:#4A5873;margin-top:4px;line-height:1.45">${esc(text)}</div></div>
                ${reasons.length ? `<div style="display:flex;flex-wrap:wrap;gap:7px">${reasons.map(([t]) => `<button type="button" data-r="${esc(t)}" aria-pressed="false" style="min-height:42px;padding:0 13px;border-radius:12px;border:1px solid #C7D3EA;background:#F6F9FE;font:600 14px ${esc(F)};color:#16233B;cursor:pointer">${esc(t)}</button>`).join('')}</div>` : ''}
                <textarea data-t rows="2" maxlength="200" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}" style="width:100%;box-sizing:border-box;border:1.5px solid #C7D3EA;border-radius:14px;padding:11px 13px;font:500 16px ${esc(F)};color:#16233B;resize:vertical;outline:0"></textarea>
                <div data-e role="alert" style="color:#B42318;font-size:13px;font-weight:600;min-height:16px;margin:-6px 0"></div>
                <div style="display:flex;gap:8px"><button type="button" data-c style="flex:1;height:48px;border-radius:14px;border:1px solid #C7D3EA;background:#fff;font:700 14.5px ${esc(F)};color:#16233B;cursor:pointer">Bekor qilish</button><button type="submit" style="flex:1.4;height:48px;border-radius:14px;border:0;background:#27519F;color:#fff;font:700 14.5px ${esc(F)};cursor:pointer">Saqlash</button></div></form>`;
            const ta = el.querySelector('[data-t]');
            const done = v => { el.remove(); document.removeEventListener('keydown', onKey, true); openNow = null; resolve(v); };
            const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
            el.querySelectorAll('[data-r]').forEach(b => { b.onclick = () => { pick = pick === b.dataset.r ? '' : b.dataset.r;
                el.querySelectorAll('[data-r]').forEach(x => { const on = x.dataset.r === pick; x.style.background = on ? '#16233B' : '#F6F9FE'; x.style.color = on ? '#fff' : '#16233B'; x.setAttribute('aria-pressed', on); }); el.querySelector('[data-e]').textContent = ''; }; });
            el.querySelector('[data-c]').onclick = () => done(null);
            // Tashqi oynalar «tashqariga bosildi» deb yopilib ketmasin
            for (const ev of ['mousedown', 'pointerdown', 'click', 'touchstart']) el.addEventListener(ev, e => e.stopPropagation());
            el.querySelector('form').onsubmit = e => {
                e.preventDefault(); e.stopPropagation();
                const t = ta.value.replace(/\s+/g, ' ').trim();
                if (!pick && t.length < 3) { el.querySelector('[data-e]').textContent = reasons.length ? "Sababni tanlang yoki o'zingiz yozing" : 'Sababni yozing'; return; }
                done({ note: [pick, t].filter(Boolean).join(' — '), status: (reasons.find(r => r[0] === pick) || [])[1] || 'absent' });
            };
            document.addEventListener('keydown', onKey, true);
            ([...document.querySelectorAll('dialog[open]')].pop() || document.body).appendChild(el);
            if (!reasons.length) setTimeout(() => ta.focus(), 50);
        });
        return openNow;
    }
    const ask = () => open({ title: 'Nega kelmadi?', text: "Sababni tanlang. Ro'yxatda bo'lmasa — pastga o'zingiz yozing.", reasons: REASONS, placeholder: "Boshqa sabab yoki izoh…" });
    // «O'qimaydigan bo'ldi» oynasidagi «Boshqa» — qo'lda yozish. Natija: «Boshqa: …» yoki ''
    const other = async () => { const r = await open({ title: 'Boshqa sabab', text: "Nega o'qimaydigan bo'ldi? Qisqa yozing.", reasons: [], placeholder: 'Masalan: boshqa shaharga ko‘chib ketdi' }); return r ? `Boshqa: ${r.note}`.slice(0, 80) : ''; };
    // Lid izohiga: « (Kasal)» — hozirgina yozilgan sabab
    const tail = () => (last && Date.now() - last.at < 10 * 60000 ? ` (${last.note})` : '');
    function isTeacher() {
        try { const t = (localStorage.getItem('mv_token') || '').replace(/^"|"$/g, '').split('.')[1]; return JSON.parse(atob(t.replace(/-/g, '+').replace(/_/g, '/'))).role === 'teacher'; } catch { return false; }
    }
    const ATT = /^\/api\/groups\/[^/]+\/attendance$/;
    async function wrap(fn, path, opts = {}) {
        if (String(opts.method || 'GET').toUpperCase() !== 'PUT' || !ATT.test(String(path).split('?')[0])) return fn(opts);
        const str = typeof opts.body === 'string';
        let body; try { body = str ? JSON.parse(opts.body) : (opts.body || {}); } catch { return fn(opts); }
        if (!['absent', 'excused'].includes(body.status)) { last = null; return fn(opts); }
        if (body.note !== undefined || isTeacher()) return fn(opts);
        const r = await ask();
        if (!r) throw Object.assign(new Error('Sabab tanlanmadi — saqlanmadi'), { code: 'ATT_REASON_CANCELLED' });
        const next = { ...body, note: r.note, status: body.status === 'excused' ? 'excused' : r.status };
        const res = await fn({ ...opts, body: str ? JSON.stringify(next) : next });
        last = { note: r.note, at: Date.now() };
        return res;
    }
    window.MavrAttReason = { ask, other, wrap, tail, REASONS };
    if (typeof window.apiFetch === 'function') {
        const base = window.apiFetch;
        window.apiFetch = function (path, options) { return wrap(o => base(path, o), path, options || {}); };
    }
})();
