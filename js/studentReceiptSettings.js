(function (root, factory) {
    const api = factory();
    if (typeof module === 'object' && module.exports) module.exports = api;
    else root.StudentReceiptSettings = api.createController({
        request: (url, options) => root.apiFetch(url, options),
        confirm: text => root.confirm(text),
        version: () => root.crmClientVersion?.() || '',
    });
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
    'use strict';
    const esc = value => String(value ?? '').replace(/[&<>"']/g, char =>
        ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
    const validId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,100}$/.test(value);
    function view(state) {
        const on = state?.enabled === true;
        const ready = state?.operatorReady === true && state?.providerReady === true;
        return `<section class="bot-card" aria-labelledby="receipt-channel-title">
            <div class="bot-card-title" id="receipt-channel-title">Ota-onaga chek yuborish</div>
            <p>Holat: <strong>${on ? 'Yoqilgan' : 'O‘chiq'}</strong>. Faqat alohida tasdiqlangan ota-ona Telegramiga yuboriladi; o‘quvchi yoki xodimga zaxira yuborish yo‘q.</p>
            <p>Server xodimi: ${state?.operatorReady ? 'tayyor' : 'yoqilmagan'} · Telegram bot: ${state?.providerReady ? 'tayyor' : 'ulanmagan'}.</p>
            <p>Yoqilganda avvaldan navbatda qolgan, hali yuborilmagan cheklar ham tekshirilishi mumkin. Noma’lum natijalar avtomatik qayta yuborilmaydi.</p>
            ${on
                ? '<button type="button" class="btn-ghost" data-receipt-channel-disable>Yuborishni o‘chirish</button>'
                : `<button type="button" class="btn-primary-sm" data-receipt-channel-enable${ready ? '' : ' disabled'}>Chek yuborishni yoqish</button>`}
            <p class="bot-sub">${state?.updatedAt ? `Oxirgi o‘zgarish: ${esc(state.updatedAt)} · ${esc(state.updatedBy || '—')}` : 'Hali yoqilmagan'}</p>
            <p role="status" data-receipt-channel-status></p>
        </section>`;
    }
    function createController({ request, confirm, version }) {
        let sequence = 0, busy = false, host = null, state = null;
        async function mount(nextHost) {
            host = nextHost; state = null; busy = false;
            const seq = ++sequence;
            host.textContent = 'Chek kanali sozlamasi yuklanmoqda…';
            try {
                const loaded = await request('/api/receipt-delivery/settings');
                if (seq !== sequence || !host.isConnected) return;
                if (typeof loaded.enabled !== 'boolean' || !Number.isSafeInteger(loaded.revision)
                    || loaded.revision < 0 || !validId(loaded.actorId))
                    throw Error('Chek kanali javobi noto‘g‘ri');
                state = loaded; host.innerHTML = view(state);
                const button = host.querySelector(onSelector(state.enabled));
                if (button) button.addEventListener('click', () => { void toggle(!state.enabled); });
            } catch (error) {
                if (seq !== sequence || !host.isConnected) return;
                host.textContent = `Chek kanali sozlamasi ochilmadi: ${error.message || 'xatolik'}`;
            }
        }
        const onSelector = enabled => enabled ? '[data-receipt-channel-disable]' : '[data-receipt-channel-enable]';
        async function toggle(enabled) {
            if (!host?.isConnected || !state || busy) return;
            const clientVersion = version();
            if (!/^[a-f0-9]{8}$/.test(clientVersion)) {
                host.querySelector('[data-receipt-channel-status]').textContent = 'Sahifa versiyasi noma’lum. Yangilang.';
                return;
            }
            const question = enabled
                ? 'Faqat tasdiqlangan ota-onalarga haqiqiy Telegram xabarlari yuboriladi. Navbatdagi eski cheklar ham yuborilishi mumkin. Yoqilsinmi?'
                : 'Yangi chek xabarlari to‘xtatilsinmi?';
            if (!confirm(question)) return;
            busy = true;
            const seq = sequence, current = state;
            const button = host.querySelector(onSelector(current.enabled));
            const status = host.querySelector('[data-receipt-channel-status]');
            if (button) button.disabled = true;
            status.textContent = 'Sozlama saqlanmoqda…';
            try {
                const saved = await request('/api/receipt-delivery/settings', {
                    method: 'PUT', headers: { 'X-Cash-Actor-Id': current.actorId },
                    body: JSON.stringify({ enabled, expectedRevision: current.revision,
                        ...(enabled ? { confirmation: 'CHEKLARNI YUBORISH' } : {}) }),
                });
                if (seq !== sequence || !host.isConnected) return;
                if (saved.enabled !== enabled || saved.revision !== current.revision + 1)
                    throw Error('Sozlama javobi mos kelmadi. Holatni yangidan tekshiring.');
                await mount(host);
            } catch (error) {
                if (seq !== sequence || !host.isConnected) return;
                status.textContent = `${error.message || 'Natija noma’lum'}. Holatni yangidan tekshiring; takror bosmang.`;
                // A timeout might have committed the setting. Do not re-enable
                // a second action until a fresh server read establishes state.
            } finally { busy = false; }
        }
        return { mount };
    }
    return { view, createController };
});
