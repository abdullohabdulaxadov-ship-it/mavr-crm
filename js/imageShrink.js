// Telefon rasmlari (3–10 MB, HEIC ham) serverga sig'maydi: yuklashdan oldin 1600 px gacha kichraytirib,
// JPEG (sifat 0.82) data URL qiladi — odatda 200–600 KB. Brauzer o'qiy olmasa xato beradi.
(function () {
    'use strict';
    const readUrl = file => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(new Error("Rasmni o'qib bo'lmadi")); r.readAsDataURL(file); });
    async function decode(file) {
        if (window.createImageBitmap) { try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* pastdagi yo'l */ } }
        const url = await readUrl(file);
        return await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("Bu rasm formatini o'qib bo'lmadi — JPG yoki PNG tanlang (yoki skrinshot)")); im.src = url; });
    }
    window.mvShrinkImage = async function (file, max = 1600, quality = 0.82) {
        if (!file) throw new Error('Rasm tanlanmagan');
        const img = await decode(file);
        const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
        if (!w0 || !h0) throw new Error("Rasmni o'qib bo'lmadi");
        const k = Math.min(1, max / Math.max(w0, h0));
        const c = document.createElement('canvas');
        c.width = Math.round(w0 * k); c.height = Math.round(h0 * k);
        const ctx = c.getContext('2d');
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        try { img.close?.(); } catch { /* ignore */ }
        let out = c.toDataURL('image/jpeg', quality);
        if (out.length > 2_800_000) out = c.toDataURL('image/jpeg', 0.6);
        return out;
    };
})();
