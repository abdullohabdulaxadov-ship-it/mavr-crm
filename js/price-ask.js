// 2026-12-23 (Abdulloh): kurs/guruhga narx BOG'LANMAYDI. Oylik narx har o'quvchini kiritayotganda so'raladi;
// narx yozilmagan o'quvchiga hisob ham, qarz ham yozilmaydi. Kompyuter va Jamoa uchun bitta oyna.
(function () {
    const fmt = n => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
    const esc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const QUICK = [[660000, '2+6'], [440000, ''], [400000, ''], [750000, 'PMT'], [0, 'Bepul']];
    let openNow = null;
    function ask({ title = 'Oylik narx', text = "Bu o'quvchi oyiga qancha to'laydi?", ok = 'Saqlash' } = {}) {
        if (openNow) return openNow;
        openNow = new Promise(resolve => {
            const el = document.createElement('div');
            el.style.cssText = 'position:fixed;inset:0;z-index:2147483100;background:rgba(22,35,59,.42);display:flex;align-items:center;justify-content:center;padding:16px;font-family:Inter,"Plus Jakarta Sans",system-ui,sans-serif';
            el.innerHTML = `<form role="dialog" aria-modal="true" aria-label="${esc(title)}" style="width:420px;max-width:100%;box-sizing:border-box;background:#fff;border-radius:24px;padding:22px;display:grid;gap:14px;color:#16233B;box-shadow:0 24px 60px rgba(22,35,59,.3)">
                <div><b style="font-size:19px">${esc(title)}</b><div style="font-size:13.5px;color:#4A5873;margin-top:4px;line-height:1.45">${esc(text)}</div></div>
                <label style="display:flex;align-items:center;gap:8px;border:1.5px solid #C7D3EA;border-radius:14px;padding:0 14px;height:54px"><input data-p inputmode="numeric" autocomplete="off" placeholder="Summani yozing" aria-label="Oylik narx, so'm" style="flex:1;min-width:0;border:0;outline:0;font:700 21px Inter,system-ui,sans-serif;color:#16233B;background:transparent"><span style="color:#4A5873;font-size:14px">so'm / oy</span></label>
                <div style="display:flex;gap:6px;flex-wrap:wrap">${QUICK.map(([v, t]) => `<button type="button" data-q="${v}" style="height:36px;padding:0 12px;border-radius:11px;border:1px solid #C7D3EA;background:#F6F9FE;font:600 13px Inter,system-ui,sans-serif;color:#16233B;cursor:pointer">${v ? fmt(v) : t}${v && t ? ` · ${t}` : ''}</button>`).join('')}</div>
                <div data-e role="alert" style="color:#B42318;font-size:13px;font-weight:600;min-height:16px"></div>
                <div style="display:flex;gap:8px"><button type="button" data-c style="flex:1;height:48px;border-radius:14px;border:1px solid #C7D3EA;background:#fff;font:700 14.5px Inter,system-ui,sans-serif;color:#16233B;cursor:pointer">Bekor qilish</button><button type="submit" style="flex:1.4;height:48px;border-radius:14px;border:0;background:#27519F;color:#fff;font:700 14.5px Inter,system-ui,sans-serif;cursor:pointer">${esc(ok)}</button></div></form>`;
            const inp = el.querySelector('[data-p]');
            const done = v => { el.remove(); document.removeEventListener('keydown', onKey, true); openNow = null; resolve(v); };
            const onKey = e => { if (e.key === 'Escape') { e.stopPropagation(); done(null); } };
            inp.oninput = () => { const d = inp.value.replace(/\D/g, '').slice(0, 9); inp.value = d ? fmt(Number(d)) : ''; };
            el.querySelectorAll('[data-q]').forEach(b => { b.onclick = () => { inp.value = fmt(Number(b.dataset.q)); inp.focus(); }; });
            el.querySelector('[data-c]').onclick = () => done(null);
            el.querySelector('form').onsubmit = e => {
                e.preventDefault(); e.stopPropagation();
                const d = inp.value.replace(/\D/g, ''); const n = Number(d);
                if (d === '') { el.querySelector('[data-e]').textContent = "Narxni yozing (bepul bo'lsa 0)"; return; }
                if (n !== 0 && n < 1000) { el.querySelector('[data-e]').textContent = 'Narx juda kichik — tekshiring'; return; }
                done(n);
            };
            document.addEventListener('keydown', onKey, true);
            ([...document.querySelectorAll('dialog[open]')].pop() || document.body).appendChild(el); setTimeout(() => inp.focus(), 50);
        });
        return openNow;
    }
    // Guruhga o'quvchi kiritadigan har qanday so'rov: narx berilmagan bo'lsa — avval so'raladi (monthlyPrice: null — «keyin»)
    const ADD = /^\/api\/(groups\/[^/]+\/members|students\/(enroll|promotions))$/;
    const PAY = /^\/api\/students\/[^/]+\/payments$/;
    const cancelled = () => Object.assign(new Error('Narx kiritilmadi — saqlanmadi'), { code: 'PRICE_CANCELLED' });
    async function wrap(fn, path, opts = {}) {
        const p = String(path).split('?')[0];
        if (String(opts.method || 'GET').toUpperCase() !== 'POST' || !(ADD.test(p) || PAY.test(p))) return fn(opts);
        const str = typeof opts.body === 'string';
        let body; try { body = str ? JSON.parse(opts.body) : (opts.body || {}); } catch { return fn(opts); }
        const withPrice = v => ({ ...opts, body: str ? JSON.stringify({ ...body, monthlyPrice: v }) : { ...body, monthlyPrice: v } });
        if (ADD.test(p)) {
            if (body.monthlyPrice !== undefined) return fn(opts);
            const v = await ask({ text: "Bu o'quvchi oyiga qancha to'laydi? Hisob shu narxda yoziladi." });
            if (v === null) throw cancelled();
            return fn(withPrice(v));
        }
        try { return await fn(opts); } catch (e) {
            if ((e.code || e.data?.code) !== 'PRICE_REQUIRED') throw e;
            const v = await ask({ title: 'Avval oylik narx', text: "Bu o'quvchiga hali narx yozilmagan. Oyiga qancha to'laydi? (To'lov summasi emas — oylik narx)", ok: "Saqlash va to'lovni qabul qilish" });
            if (v === null) throw cancelled();
            return fn(withPrice(v));
        }
    }
    window.MavrPrice = { ask, wrap };
    if (typeof window.apiFetch === 'function') {
        const base = window.apiFetch;
        window.apiFetch = function (path, options) { return wrap(o => base(path, o), path, options || {}); };
    }
})();
