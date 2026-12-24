// Ustoz darsligi — CRM (kompyuter) va Jamoa App uchun bitta ko'rinish (kanvas U-Darslik, U-Dars*, D3-Darslik), 2026-12-25.
// Bu fayl faqat HTML quradi va audio/vazifa qismlarini jonlantiradi; so'rov va yo'nalishni har platforma o'zi beradi.
(function () {
    'use strict';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const plain = v => String(v ?? '').replace(/<[^>]+>/g, '').trim(); // kitob sarlavhalari (o'z serverimizdan, &amp; tayyor)
    const ic = (d, s = 18) => `<svg aria-hidden="true" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" style="flex:none">${d}</svg>`;
    const RT = '<path d="M9 6l6 6-6 6"/>', LT = '<path d="M15 6l-6 6 6 6"/>', PLAY = '<path d="M8 5l11 7-11 7z" fill="currentColor"/>', PAUSE = '<path d="M9 5v14M15 5v14" stroke-width="3.4"/>';
    const KI = { warm: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>', vocab: '<path d="M4 6h16M4 12h10M4 18h7"/>', read: '<path d="M3 5h7a2 2 0 012 2v13a2 2 0 00-2-2H3zM21 5h-7a2 2 0 00-2 2v13a2 2 0 012-2h7z"/>', gram: '<path d="M5 19l5-14 5 14M7 14h6M17 19h2"/>', listen: '<path d="M4 14v-2a8 8 0 0116 0v2"/><path d="M4 14h3v6H5a1 1 0 01-1-1zM20 14h-3v6h2a1 1 0 001-1z"/>', speak: '<path d="M4 5h16v11H9l-5 4z"/>', write: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>', home: '<path d="M4 11l8-7 8 7v9H4z"/><path d="M10 20v-6h4v6"/>', rev: '<path d="M5 12l5 5L20 7"/>' };
    const KN = { warm: 'Kirish', vocab: "So'zlar", read: "O'qish", gram: 'Grammatika', listen: 'Tinglash', speak: 'Gapirish', write: 'Yozish', home: 'Uyga', rev: 'Takrorlash' };
    const card = (x, st = '') => `<section class="g dl-c" style="${st}">${x}</section>`;
    const ttl = (t, r = '') => `<div class="dl-t"><h2 class="h">${t}</h2>${r ? `<span>${r}</span>` : ''}</div>`;
    const pill = (t, inv) => `<span class="dl-p${inv ? ' inv' : ''}">${esc(t)}</span>`;
    const pic = (b, l) => l.img || (b === 'en1' ? '' : `/images/darslik/${b === 'en2' ? 'en' : b}${String(l.n).padStart(2, '0')}.webp`);
    const img = (src, st) => src ? `<img src="${esc(src)}" alt="" loading="lazy" style="object-fit:contain;${st}">` : '';
    const PARTS = 4; // kurs 4 qism: 24 darsdan, qolgani oxirgi qismda
    const partOf = n => Math.min(PARTS, Math.ceil(n / 24));

    // ── Ro'yxat ──
    const readyN = b => b.lessons.filter(l => l.ready).length;
    function groups(b, href) {
        if (!b.groups.length) return '';
        const g = [...b.groups].sort((x, y) => x.n - y.n || x.name.localeCompare(y.name));
        return `<section class="dl-dark"><div class="dl-t"><h2 class="h">Guruhlarim qayerda</h2><span>${readyN(b)} / ${b.total} dars tayyor</span></div><div class="dl-gs">${g.map(x => {
            const l = b.lessons.find(y => y.n === (x.n || 1)); const over = x.n > b.lessons.length;
            return `<a href="${href(l ? l.n : b.lessons.length)}" data-n="${l ? l.n : b.lessons.length}"><span class="im">${img(l ? pic(b.id, l) : '', 'width:100%;height:56px')}</span><span class="nm"><b class="h">${esc(x.name)}</b><i>${x.n ? x.n + '-dars' : 'boshlanmagan'}</i></span><span class="tt">${over ? 'Bu dars hali tayyor emas' : esc(l?.t || '')}</span></a>`;
        }).join('')}</div></section>`;
    }
    function list(b, href, sel) {
        const parts = PARTS; let out = '';
        for (let p = 1; p <= parts; p++) {
            const L = b.lessons.filter(l => partOf(l.n) === p);
            if (!L.length) { out += `<div class="g dl-soon" id="dl-p${p}"><b class="h">${p}-qism</b><span>Tayyorlanmoqda</span></div>`; continue; }
            out += `<section class="g dl-list" id="dl-p${p}"><div class="dl-t"><h2 class="h">${p}-qism</h2><span>${L[0].n}–${L[L.length - 1].n}-darslar</span></div>${L.map(l => {
                const gs = b.groups.filter(g => g.n === l.n); const on = sel === l.n;
                return `<a href="${href(l.n)}" data-n="${l.n}" class="${gs.length ? 'at' : ''}${on ? ' on' : ''}"${on ? ' aria-current="true"' : ''}><i class="no">${l.n}</i><span class="bx"><span class="im">${img(pic(b.id, l), 'width:38px;height:38px')}</span><span class="tx"><b>${esc(l.t)}</b><small>${esc(l.g)}</small></span>${gs.length ? `<span class="gp">${gs.map(g => pill(g.name, on)).join('')}</span>` : `<span class="ar">${ic(RT, 16)}</span>`}</span></a>`;
            }).join('')}</section>`;
        }
        return out;
    }
    const seg = (items, on, attr) => `<div class="dl-seg" role="tablist">${items.map(([k, t, dis]) => `<button type="button" role="tab" ${attr}="${k}" aria-selected="${k === on}"${dis ? ' disabled' : ''}>${t}</button>`).join('')}</div>`;
    const partTabs = (b, on) => seg(Array.from({ length: PARTS }, (_, i) => [String(i + 1), `${i + 1}-qism`, !b.lessons.some(l => partOf(l.n) === i + 1)]), String(on || 1), 'data-part');
    const editions = (books, on) => { const e = books.filter(b => b.edition); return e.length > 1 ? seg(e.map(b => [b.id, `${b.edition}${b.groups.length ? ` · ${b.groups.map(g => esc(g.name)).join(', ')}` : ''}`]), on, 'data-book') : ''; };

    // ── Kalit: «1 a; 2 b» → katakcha / ro'yxat; «a) … b) …» → bo'laklar ──
    // «1 ✓; 2 Wash your hands. 3 …» — ketma-ket raqamlarni topadi (ajratgich ; . ? ! : ✓ yoki qavs)
    function numbered(s) {
        const at = (n, from) => { const m = new RegExp(`(?:^|[;.?!:✓)”"]\\s+)(${n}) (?=\\S)`).exec(s.slice(from)); return m ? from + m.index + m[0].length - String(n).length - 1 : -1; };
        const lead = /^(\d{1,2}) \S/.exec(s); let n = lead ? Number(lead[1]) : 1; let i = lead ? 0 : at(1, 0); if (i < 0) return {};
        const pre = s.slice(0, i).trim(); const it = [];
        for (;;) { const st = i + String(n).length + 1; const nx = at(n + 1, st - 1); it.push([n, s.slice(st, nx < 0 ? undefined : nx).trim().replace(/;$/, '')]); if (nx < 0) break; i = nx; n++; }
        return it.length > 1 ? { pre, it } : {};
    }
    function answer(raw) {
        const s = String(raw || '').trim();
        const sub = s.split(/(?<=^|[.;] )(?=[a-c]\d?\) )/).filter(Boolean);
        if (sub.length > 1 || /^[a-c]\d?\) /.test(s)) return sub.map(x => { const m = /^([a-c]\d?)\) ([\s\S]*)$/.exec(x.trim()); return m ? `<div class="dl-sub"><i>${m[1]}</i><div>${answer(m[2].replace(/[.;]\s*$/, ''))}</div></div>` : `<p>${esc(x)}</p>`; }).join('');
        const { pre, it: num } = numbered(s); let it = num;
        if (!it) {
            const parts = s.split(/;\s*/).filter(Boolean);
            if (parts.length < 3 || /: |—/.test(s) || parts.some(p => p.length > 44)) return `<p>${esc(s)}</p>`;
            it = parts.map((p, i) => [i + 1, p]);
        }
        const max = Math.max(...it.map(x => x[1].length));
        const cls = max <= 3 ? 'cells' : max <= 20 ? 'two' : 'one';
        return `${pre ? `<p>${esc(pre)}</p>` : ''}<div class="dl-${cls}">${it.map(([n, t]) => `<div><i>${n}</i><b>${esc(t)}</b></div>`).join('')}</div>`;
    }
    const label = k => `${/^[\d]/.test(k.n) ? k.n + (k.t ? ' · ' : '-mashq') : (k.t ? '' : esc(k.n))}${k.t || ''}`;
    function key(d) {
        if (d.key?.length) return card(ttl('Javoblar kaliti') + `<div class="dl-key">${d.key.map(k => `<div class="k"><h3 class="h">${label(k)}</h3>${answer(k.a)}</div>`).join('')}</div>`);
        if (d.quiz?.length) return d.quiz.map(q => card(ttl(esc(q.t)) + `<ol class="dl-q">${q.q.map(x => `<li><div><span>${esc(x.q)}</span>${x.text ? `<small class="ps">${esc(x.text)}</small>` : ''}<b>${esc(x.a)}</b>${x.why ? `<small>${esc(x.why)}</small>` : ''}</div></li>`).join('')}</ol>`)).join('');
        return empty('Bu darsning javoblari hali kiritilmagan');
    }
    const empty = t => `<div class="g dl-e">${t}</div>`;

    // ── Dars ──
    const keysFor = (d, n) => (d.key || []).filter(k => k.n === String(n) || (String(n) === k.n.replace(/[a-z+]+$/, '')));
    function materials(d, href) {
        if (!d.secs?.length) return '';
        return card(ttl('Materiallar', `${d.secs.length} bo'lim`) + `<div class="dl-m">${d.secs.map((s, i) => `<a href="${href(i)}" data-sec="${i}"><span class="ico">${ic(KI[s.k] || KI.vocab)}</span><span class="tx"><b>${KN[s.k] || 'Bo‘lim'}</b><small>${plain(s.t).replace(/^(Reading|Listening|Speaking|Writing|Grammar \d|Reading \d): /, '')}</small></span>${ic(RT, 16)}</a>`).join('')}</div>`);
    }
    function grammar(d) {
        const r = d.rule; if (r) return card(ttl('Grammatika') + `<div class="dl-gr"><b>${esc(r.rule)}</b><p>${esc(r.text)}</p></div>${r.examples.map(([a, b]) => `<div class="dl-ex"><b>${esc(a)}</b><small>${esc(b)}</small></div>`).join('')}${r.phrase ? `<div class="dl-ex ph"><small>Dars iborasi</small><b>${esc(r.phrase)}</b></div>` : ''}`);
        const rules = (d.secs || []).filter(s => s.k === 'gram').flatMap(s => s.b.filter(b => b.n === '!').map(b => ({ t: plain(s.t).replace(/^Grammar( \d)?: /, ''), i: b.i })));
        return rules.length ? card(ttl('Grammatika') + rules.map(x => `<div class="dl-gr"><b>${x.t}</b><p>${x.i || ''}</p></div>`).join('')) : '';
    }
    function words(d) {
        const w = d.words || []; if (!w.length) return '';
        const pics = w.filter(x => x.img).length >= w.length * 0.6;
        const tile = x => `<div class="${x.img ? '' : 'no'}">${img(x.img, 'width:100%;height:64px')}<b>${esc(x.w)}</b><small>${esc(x.uz)}</small></div>`;
        const row = x => `<div><b>${esc(x.w)}</b><span>${esc(x.uz)}</span></div>`;
        const cut = pics ? 6 : 8; const f = pics ? tile : row;
        return card(ttl("Yangi so'zlar", `${w.length} ta`) + `<div class="${pics ? 'dl-w' : 'dl-wl'}">${w.slice(0, cut).map(f).join('')}</div>${w.length > cut ? `<details class="dl-more"><summary>Hammasini ko'rish</summary><div class="${pics ? 'dl-w' : 'dl-wl'}">${w.slice(cut).map(f).join('')}</div></details>` : ''}`);
    }
    const body = (d, href) => (d.goal ? card(`<small class="dl-lab">Dars maqsadi</small><p class="dl-goal">${esc(d.goal)}</p>`) : '') + materials(d, href) + grammar(d) + words(d) || empty('Bu darsning materiallari tayyorlanmoqda');
    function section(d, i) {
        const s = d.secs?.[i]; if (!s) return empty("Bo'lim topilmadi");
        return s.b.map(b => { const ks = b.n && !['!', 'i', 'R'].includes(b.n) ? keysFor(d, b.n) : [];
            return card(`${b.t ? `<div class="dl-bh">${b.n && /^\d/.test(b.n) ? `<i>${b.n}</i>` : ''}<h2 class="h">${plain(b.t)}</h2><span>${[b.w === 'Uy' ? 'Uyga' : b.w === 'Sinf' ? 'Sinfda' : '', b.m ? `${b.m} daq` : ''].filter(Boolean).join(' · ')}</span></div>` : ''}${b.i ? `<p class="dl-i">${b.i}</p>` : ''}${b.h ? `<div class="dl-b">${b.h}</div>` : ''}${ks.length ? `<details class="dl-more key"><summary>Javobini ko'rish</summary>${ks.map(k => `<div class="k">${ks.length > 1 ? `<h3 class="h">${esc(k.n)}</h3>` : ''}${answer(k.a)}</div>`).join('')}</details>` : ''}`); }).join('');
    }
    // ── Audio ──
    const mmss = s => Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––';
    const aName = (a, i) => a.t && a.t !== a.id ? plain(a.t) : `${i + 1}-audio`;
    function audio(d) {
        const A = d.audio || [];
        if (!A.length) return card(ttl('Audio') + `<p class="dl-i">${d.audioPlan?.length ? `Bu darsda ${d.audioPlan.length} ta audio bo'ladi. Ovozlari hali yozilmagan.` : 'Bu darsning audiolari hali yozilmagan.'}</p>${d.audioPlan?.length ? `<div class="dl-al off">${d.audioPlan.map((a, i) => `<div><i>${i + 1}</i><b>${plain(a.t)}</b></div>`).join('')}</div>` : ''}`);
        return `<section class="dl-dark dl-pl" data-player><small data-no>1-audio</small><b class="h" data-nm>${esc(aName(A[0], 0))}</b><input type="range" min="0" max="1000" value="0" aria-label="Audio joyi"><div class="tm"><span data-cur>0:00</span><span data-dur>–:––</span></div><div class="bt"><button type="button" data-rate>1×</button><button type="button" data-skip="-5">−5 s</button><button type="button" class="pp" data-play aria-label="Eshitish">${ic(PLAY, 24)}</button><button type="button" data-skip="5">+5 s</button><button type="button" data-next aria-label="Keyingi audio">${ic(RT, 20)}</button></div></section>${card(`<div class="dl-al">${A.map((a, i) => `<button type="button" data-a="${i}"><span class="pb">${ic(PLAY, 14)}</span><i>${i + 1}</i><b>${esc(aName(a, i))}</b></button>`).join('')}</div>`)}`;
    }
    let live = null;
    const stop = () => { if (live) { live.pause(); live.removeAttribute('src'); live = null; } };
    window.addEventListener('hashchange', stop);
    function bindAudio(root, d) {
        const box = root.querySelector('[data-player]'); if (!box) return;
        stop(); const au = new Audio(); au.preload = 'none'; live = au; let cur = 0; const A = d.audio; const $ = s => box.querySelector(s); const rng = $('input');
        const paint = () => { const on = !au.paused; $('[data-play]').innerHTML = ic(on ? PAUSE : PLAY, 24); $('[data-play]').setAttribute('aria-label', on ? "To'xtatish" : 'Eshitish');
            root.querySelectorAll('[data-a]').forEach((b, i) => { b.classList.toggle('on', i === cur); b.querySelector('.pb').innerHTML = ic(on && i === cur ? PAUSE : PLAY, 14); }); };
        const rate = () => Number($('[data-rate]').dataset.v || 1);
        const set = (i, go) => { cur = (i + A.length) % A.length; au.src = A[cur].url; $('[data-no]').textContent = aName(A[cur], cur) === `${cur + 1}-audio` ? 'Kitob audiosi' : `${cur + 1}-audio`; $('[data-nm]').textContent = aName(A[cur], cur); rng.value = 0; $('[data-cur]').textContent = '0:00'; $('[data-dur]').textContent = '–:––'; if (go) play(); paint(); };
        const play = () => { au.playbackRate = rate(); au.play().catch(e => { if (e.name !== 'AbortError') $('[data-nm]').textContent = "Audio ochilmadi, internetni tekshiring"; }); };
        au.ontimeupdate = () => { if (!box.isConnected) return stop(); $('[data-cur]').textContent = mmss(au.currentTime); if (au.duration) rng.value = au.currentTime / au.duration * 1000; };
        au.onloadedmetadata = () => { $('[data-dur]').textContent = mmss(au.duration); au.playbackRate = rate(); };
        au.onplay = au.onpause = au.onended = paint;
        rng.oninput = () => { if (au.duration) au.currentTime = rng.value / 1000 * au.duration; };
        $('[data-play]').onclick = () => au.paused ? play() : au.pause();
        $('[data-next]').onclick = () => set(cur + 1, true);
        box.querySelectorAll('[data-skip]').forEach(b => b.onclick = () => { au.currentTime = Math.max(0, au.currentTime + Number(b.dataset.skip)); });
        $('[data-rate]').onclick = e => { const R = [1, 0.8, 0.6, 1.2]; const v = R[(R.indexOf(rate()) + 1) % R.length]; e.currentTarget.dataset.v = v; e.currentTarget.textContent = v + '×'; au.playbackRate = v; };
        root.querySelectorAll('[data-a]').forEach(b => b.onclick = () => { const i = Number(b.dataset.a); if (i === cur && au.src) { if (au.paused) play(); else au.pause(); } else set(i, true); });
        set(0, false);
    }
    // ── Vazifa ──
    function homeworkBox(b, n) {
        const gs = [...b.groups].sort((x, y) => (y.n >= n) - (x.n >= n) || x.name.localeCompare(y.name));
        if (!gs.length) return empty("Bu kitobda guruhingiz yo'q");
        return `<div data-hw>${gs.length > 1 ? `<div class="dl-ch">${gs.map((g, i) => `<button type="button" data-hg="${esc(g.id)}" aria-pressed="${i === 0}">${esc(g.name)}</button>`).join('')}</div>` : ''}<div data-hb>${empty('Yuklanmoqda…')}</div></div>`;
    }
    function hwHtml(d, name, n) {
        if (!d.linked) return empty(d.reason === 'book' ? "Yangi kitobning uy vazifalari Student App'ga hali ulanmagan" : `${esc(name)} hali ${n}-darsga yetmagan`);
        const T = d.tasks.length; if (!T) return empty("Bu darsda ilovadagi uy vazifa yo'q");
        const S = d.students; const all = S.filter(s => s.done >= T).length, some = S.filter(s => s.done > 0 && s.done < T).length, none = S.length - all - some;
        const C = 2 * Math.PI * 40; let off = 0; const arc = (v, c) => { if (!v) return ''; const len = v / S.length * C; const o = `<circle cx="50" cy="50" r="40" fill="none" stroke="${c}" stroke-width="13" stroke-dasharray="${Math.max(0, len - 1.5)} ${C}" stroke-dashoffset="${-off}" transform="rotate(-90 50 50)"/>`; off += len; return o; };
        const lg = (c, t, v) => `<div><i style="background:${c}"></i><span>${t}</span><b class="h">${v}</b></div>`;
        const left = S.filter(s => s.done < T).sort((a, b) => a.done - b.done || a.name.localeCompare(b.name));
        return card(`<div class="dl-ring"><svg width="112" height="112" viewBox="0 0 100 100" role="img" aria-label="${S.length} o'quvchidan ${all} tasi bajardi"><circle cx="50" cy="50" r="40" fill="none" stroke="rgba(22,35,59,.08)" stroke-width="13"/>${arc(all, '#1F8A5B')}${arc(some, '#E0A82E')}${arc(none, '#D64545')}<text x="50" y="51" text-anchor="middle" font-size="22" font-weight="700" fill="#16233B">${all}</text><text x="50" y="65" text-anchor="middle" font-size="10" fill="#4A5873">${S.length} dan</text></svg><div class="lg">${lg('#1F8A5B', 'Bajardi', all)}${lg('#E0A82E', 'Chala', some)}${lg('#D64545', 'Boshlamagan', none)}</div></div>`)
            + card(ttl('Topshiriqlar') + d.tasks.map(t => `<div class="dl-bar"><b>${esc(t.title)}</b><span><i style="width:${S.length ? Math.round(t.done / S.length * 100) : 0}%"></i></span><em>${t.done} / ${S.length}</em></div>`).join(''))
            + (left.length ? card(ttl('Tugatmaganlar', `${left.length} ta`) + left.map(s => `<div class="dl-st">${s.avatar ? `<img src="${esc(s.avatar)}" alt="" loading="lazy">` : `<span class="av">${esc(s.name.split(/\s+/).map(x => x[0]).slice(0, 2).join(''))}</span>`}<b>${esc(s.name)}${s.app ? '' : '<small>Ilovaga kirmagan</small>'}</b><em style="color:${s.done ? '#8A5A00' : '#B42318'}">${s.done} / ${T}</em></div>`).join('')) : '');
    }
    function bindHomework(root, api, b, n) {
        const box = root.querySelector('[data-hw]'); if (!box) return; const out = box.querySelector('[data-hb]'); let tok = 0;
        const load = async id => { const me = ++tok; const g = b.groups.find(x => x.id === id); out.innerHTML = empty('Yuklanmoqda…');
            try { const d = await api(`/api/v2/darslik/${b.id}/${n}/homework?group=${encodeURIComponent(id)}`); if (me === tok) out.innerHTML = hwHtml(d, g.name, n); }
            catch (e) { if (me === tok) out.innerHTML = empty(esc(e.message || 'Yuklanmadi')); } };
        const ch = [...box.querySelectorAll('[data-hg]')];
        ch.forEach(c => c.onclick = () => { ch.forEach(x => x.setAttribute('aria-pressed', x === c)); load(c.dataset.hg); });
        const first = ch[0]?.dataset.hg || b.groups[0]?.id; if (first) load(first);
    }
    const none = r => empty(r?.others?.length ? `${esc(r.others.join(', '))} uchun Mavr darsligi yo'q` : "Sizga guruh biriktirilgach, faningiz darsligi shu yerda chiqadi");

    const CSS = `<style>
.dl,.dl *{box-sizing:border-box}.dl{display:flex;flex-direction:column;gap:12px;color:#16233B;min-width:0}.dl a{color:inherit!important;text-decoration:none!important}.dl button{font-family:inherit;cursor:pointer}.dl h2,.dl h3,.dl p{margin:0}
.dl-c{border-radius:22px;padding:15px 14px;display:flex;flex-direction:column;gap:10px;min-width:0}.dl-t{display:flex;justify-content:space-between;align-items:baseline;gap:10px}.dl-t h2{font-size:17px}.dl-t span{font-size:12.5px;font-weight:600;color:#4A5873;white-space:nowrap}
.dl-dark{background:rgba(22,35,59,.88);color:#fff;border-radius:24px;padding:15px 14px;display:flex;flex-direction:column;gap:11px;box-shadow:0 14px 34px rgba(22,35,59,.2)}.dl-dark .dl-t span{color:#D5E0F3}
.dl-gs{display:grid;grid-auto-flow:column;grid-auto-columns:minmax(104px,1fr);gap:8px;overflow-x:auto;scrollbar-width:none}.dl-gs a{display:flex;flex-direction:column;gap:6px;background:rgba(255,255,255,.12);border-radius:16px;padding:6px 6px 9px;min-width:0}.dl-gs .im{background:#fff;border-radius:11px;padding:4px;display:block}.dl-gs .im img{display:block}.dl-gs .nm{display:flex;justify-content:space-between;align-items:baseline;gap:4px;padding:0 3px;flex-wrap:wrap}.dl-gs .nm b{font-size:16px}.dl-gs .nm i{font-style:normal;font-size:12px;font-weight:700;color:#9CD3FF}.dl-gs .tt{font-size:12px;line-height:1.3;padding:0 3px;color:#E6EDF9}
.dl-seg{display:flex;gap:3px;padding:4px;border-radius:16px;background:rgba(39,81,159,.12)}.dl-seg button{flex:1;min-width:0;min-height:44px;border:0;border-radius:13px;background:transparent;font-size:13.5px;font-weight:600;color:#33415C;padding:0 8px}.dl-seg button[aria-selected=true]{background:#fff;color:#16233B;font-weight:700;box-shadow:0 3px 10px rgba(22,35,59,.12)}.dl-seg button:disabled{color:#7684A0;cursor:default}
.dl-list{border-radius:24px;padding:15px 8px 10px 14px;display:block}.dl-list .dl-t{padding-right:10px;margin-bottom:5px}.dl-list>a{position:relative;display:flex;align-items:center;gap:11px;min-height:56px;padding:3px 0}.dl-list>a:before{content:"";position:absolute;left:14px;top:0;bottom:0;width:2px;background:#C7D3EA}.dl-list>a:nth-of-type(1):before{top:50%}.dl-list>a:last-child:before{bottom:50%}.dl-list .no{position:relative;font-style:normal;width:30px;height:30px;border-radius:15px;background:#fff;color:#27519F;box-shadow:inset 0 0 0 1.5px #B4C6E6;display:flex;align-items:center;justify-content:center;font-size:12.5px;font-weight:800;flex:none}.dl-list .bx{flex:1;min-width:0;display:flex;align-items:center;gap:11px;border-radius:17px;padding:4px 10px 4px 5px}.dl-list .im{width:44px;height:44px;border-radius:13px;background:#fff;display:flex;align-items:center;justify-content:center;flex:none}.dl .tx{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}.dl .tx b{font-size:14.5px;line-height:1.25}.dl .tx small{font-size:12.5px;color:#4A5873;line-height:1.3}.dl .ar{color:#8A97AE;display:flex}.dl-list .gp{display:flex;flex-direction:column;gap:3px}
.dl-list .at .no{background:#27519F;color:#fff;box-shadow:0 0 0 4px rgba(39,81,159,.18)}.dl-list .at .bx{background:#fff;box-shadow:0 5px 16px rgba(22,35,59,.1)}.dl-list .on .bx{background:#27519F;color:#fff}.dl-list .on .tx small,.dl-list .on .ar{color:#DCE7FA}.dl-list a:hover .bx{background:rgba(255,255,255,.8)}.dl-list .on:hover .bx{background:#27519F}
.dl-p{font-size:12.5px;font-weight:800;padding:4px 10px;border-radius:10px;background:#27519F;color:#fff;white-space:nowrap;text-align:center}.dl-p.inv{background:#fff;color:#16233B}
.dl-soon{border-radius:20px;padding:15px 16px;display:flex;justify-content:space-between;align-items:center}.dl-soon b{font-size:17px}.dl-soon span{font-size:12.5px;font-weight:600;color:#4A5873}.dl-e{border-radius:20px;padding:20px 16px;text-align:center;color:#33415C;font-size:14px;line-height:1.45}
.dl-m a{display:flex;align-items:center;gap:12px;min-height:56px;padding:6px 2px;border-top:1px solid rgba(22,35,59,.08)}.dl-m a:first-child{border:0}.dl-m .ico{width:38px;height:38px;border-radius:12px;background:#fff;color:#27519F;display:flex;align-items:center;justify-content:center;flex:none}.dl-m a>svg{color:#8A97AE}
.dl-lab{font-size:12px;font-weight:700;color:#27519F}.dl-goal{font-size:14.5px;line-height:1.5}.dl-gr,.dl-ex{background:rgba(255,255,255,.72);border-radius:15px;padding:11px 12px}.dl-gr>b{font-size:13.5px}.dl-gr p{font-size:14.5px;line-height:1.55;margin-top:4px;color:#33415C}.dl-gr p b{color:#27519F}.dl-ex{display:flex;flex-direction:column;gap:2px}.dl-ex b{font-size:14.5px}.dl-ex small{font-size:12.5px;color:#4A5873}.dl-ex.ph b{color:#27519F}
.dl-w{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.dl-w>div{background:rgba(255,255,255,.75);border-radius:16px;padding:8px 6px 10px;text-align:center;display:flex;flex-direction:column;gap:3px;justify-content:flex-end}.dl-w>div.no{justify-content:center}.dl-w b{font-size:13px;line-height:1.25;overflow-wrap:anywhere}.dl-w small{font-size:12px;color:#4A5873;line-height:1.25}.dl-wl>div{display:flex;justify-content:space-between;gap:12px;padding:9px 2px;border-top:1px solid rgba(22,35,59,.07);font-size:14px}.dl-wl>div:first-child{border:0}.dl-wl span{color:#4A5873;text-align:right}
.dl-more summary{min-height:44px;display:flex;align-items:center;justify-content:center;font-size:13.5px;font-weight:700;color:#27519F;cursor:pointer;list-style:none}.dl-more summary::-webkit-details-marker{display:none}.dl-more[open]:not(.key) summary{display:none}.dl-more.key{border-top:1px solid rgba(22,35,59,.08);margin-bottom:-8px}.dl-more.key summary{justify-content:flex-start}.dl-more.key[open]{padding-bottom:10px}
.dl-bh{display:flex;align-items:center;gap:10px}.dl-bh i{font-style:normal;min-width:30px;height:30px;padding:0 6px;border-radius:10px;background:#27519F;color:#fff;font-weight:800;font-size:13px;display:flex;align-items:center;justify-content:center;flex:none}.dl-bh h2{flex:1;font-size:16.5px;line-height:1.25}.dl-bh span{font-size:12px;font-weight:600;color:#4A5873;white-space:nowrap}.dl-i{font-size:14px;line-height:1.5;color:#33415C}
.dl-b{font-size:14.5px;line-height:1.6;overflow-x:auto;overflow-wrap:break-word}.dl-b p{margin:0 0 9px}.dl-b h4{margin:8px 0 4px;font-size:14px}.dl-b ol,.dl-b ul{margin:0;padding-left:24px}.dl-b li{padding:2.5px 0}.dl-b li::marker{color:#27519F;font-weight:700}.dl-b u{display:inline-block;min-width:54px;border-bottom:1.5px solid #8A97AE;text-decoration:none;height:1em}.dl-b u.l{display:block;width:100%;height:24px}.dl-b table{border-collapse:collapse;width:100%;font-size:13.5px}.dl-b td,.dl-b th{border:1px solid rgba(39,81,159,.18);padding:7px 8px;text-align:left;vertical-align:top}.dl-b th{background:rgba(39,81,159,.08)}
.dl-b .cnt{display:grid;grid-template-columns:repeat(auto-fill,minmax(130px,1fr));gap:6px}.dl-b .cnt>div{background:rgba(255,255,255,.75);border-radius:10px;padding:6px 9px;line-height:1.35;font-size:13.5px}.dl-b .cnt i{display:block;font-style:normal;color:#4A5873;font-size:12.5px}.dl-b .cnt b{margin-right:5px}.dl-b .bank{display:flex;flex-wrap:wrap;gap:6px;background:rgba(39,81,159,.08);border-radius:12px;padding:8px 10px;margin-bottom:8px;font-weight:600}.dl-b .tip,.dl-b .use,.dl-b .wb,.dl-b .check,.dl-b .role,.dl-b .form{border-radius:12px;padding:9px 11px;margin:7px 0 0;background:rgba(39,81,159,.07)}
.dl-key .k{padding:12px 0;border-top:1px solid rgba(22,35,59,.08)}.dl-key .k:first-child{border:0;padding-top:2px}.dl .k h3{font-size:14.5px;color:#27519F;margin-bottom:7px}.dl .k p,.dl .k li{font-size:14px;line-height:1.5}.dl .k p{white-space:pre-line}.dl .k ul{margin:0;padding-left:18px}.dl-two{columns:2;column-gap:14px}.dl-two>div{break-inside:avoid;padding-bottom:5px}.dl-one{display:flex;flex-direction:column;gap:6px}.dl-two>div,.dl-one>div{display:flex;gap:9px;font-size:14px;line-height:1.4}.dl-two i,.dl-one i,.dl-sub>i{font-style:normal;font-size:12px;color:#4A5873;min-width:15px;padding-top:2px;flex:none}.dl-two b,.dl-one b{font-weight:600}.dl-cells{display:grid;grid-template-columns:repeat(auto-fill,minmax(38px,1fr));gap:5px}.dl-cells>div{background:#fff;border-radius:11px;text-align:center;padding:5px 2px 7px;display:flex;flex-direction:column;gap:2px}.dl-cells i{font-style:normal;font-size:12px;color:#4A5873}.dl-cells b{font-size:14.5px;color:#27519F}.dl-sub{display:flex;gap:9px;margin-top:6px}.dl-sub>div{flex:1;min-width:0}.dl-sub>i{font-weight:800;color:#27519F}
.dl-q{margin:0;padding:0;list-style:none;counter-reset:q}.dl-q li{counter-increment:q;display:flex;gap:10px;padding:9px 0;border-top:1px solid rgba(22,35,59,.07);font-size:14px;line-height:1.4}.dl-q li:first-child{border:0}.dl-q li:before{content:counter(q);font-size:12px;color:#4A5873;min-width:18px;padding-top:2px}.dl-q li>div{display:flex;flex-direction:column;gap:3px;min-width:0}.dl-q b{color:#1F7A50}.dl-q small{font-size:12.5px;color:#4A5873}.dl-q .ps{background:rgba(255,255,255,.7);border-radius:10px;padding:8px 10px;white-space:pre-line;font-size:13.5px;color:#33415C}
.dl-pl small{color:#9CD3FF;font-weight:700;font-size:12.5px}.dl-pl>b{font-size:17px;margin-top:-6px}.dl-pl input{width:100%;height:28px;margin:0;accent-color:#7CC4FF;cursor:pointer}.dl-pl .tm{display:flex;justify-content:space-between;font-size:12.5px;margin-top:-10px}.dl-pl .bt{display:flex;align-items:center;gap:8px}.dl-pl .bt button{flex:1;height:46px;border:0;border-radius:15px;background:rgba(255,255,255,.16);color:#fff;font-size:13.5px;font-weight:700;display:flex;align-items:center;justify-content:center}.dl-pl .bt .pp{flex:none;width:60px;height:60px;border-radius:30px;background:#fff;color:#16233B}
.dl-al>*{width:100%;border:0;background:transparent;display:flex;align-items:center;gap:11px;min-height:52px;text-align:left;color:#16233B;border-top:1px solid rgba(22,35,59,.07);padding:4px 2px}.dl-al>*:first-child{border-top:0}.dl-al .pb{width:38px;height:38px;border-radius:19px;background:#fff;color:#27519F;display:flex;align-items:center;justify-content:center;flex:none}.dl-al i{font-style:normal;font-size:12.5px;color:#4A5873;min-width:16px}.dl-al b{font-size:14px;line-height:1.3}.dl-al .on .pb{background:#27519F;color:#fff}.dl-al .on b{color:#27519F}.dl-al.off>*{min-height:42px;color:#4A5873}.dl-al.off b{font-weight:600}
.dl [data-hw],.dl [data-hb]{display:flex;flex-direction:column;gap:12px}.dl-ch{display:flex;gap:7px;overflow-x:auto;scrollbar-width:none}.dl-ch button{min-height:44px;padding:0 18px;border-radius:22px;border:0;background:rgba(255,255,255,.75);font-weight:700;font-size:14px;color:#33415C;white-space:nowrap}.dl-ch button[aria-pressed=true]{background:#16233B;color:#fff}.dl-ring{display:flex;align-items:center;gap:18px}.dl-ring svg{flex:none}.dl-ring .lg{flex:1;display:flex;flex-direction:column;gap:9px}.dl-ring .lg div{display:flex;align-items:center;gap:8px;font-size:14px}.dl-ring .lg i{width:9px;height:9px;border-radius:5px}.dl-ring .lg span{flex:1}.dl-ring .lg b{font-size:17px}
.dl-bar{display:grid;grid-template-columns:1fr 78px 52px;align-items:center;gap:10px;min-height:34px;font-size:13.5px}.dl-bar b{line-height:1.3}.dl-bar span{height:7px;border-radius:4px;background:rgba(22,35,59,.1);overflow:hidden}.dl-bar span i{display:block;height:100%;background:#1F8A5B}.dl em{font-style:normal;font-weight:700;font-size:13px;text-align:right;white-space:nowrap}.dl-st{display:flex;align-items:center;gap:11px;min-height:50px;border-top:1px solid rgba(22,35,59,.07)}.dl-st:nth-child(2){border:0}.dl-st img,.dl-st .av{width:36px;height:36px;border-radius:18px;object-fit:cover;flex:none}.dl-st .av{background:#DCE7FA;color:#27519F;font-size:12px;font-weight:700;display:flex;align-items:center;justify-content:center}.dl-st b{flex:1;font-size:14px;min-width:0}.dl-st small{display:block;font-weight:500;font-size:12px;color:#4A5873}
.dl-pn{display:flex;gap:8px}.dl-pn a{flex:1;min-width:0;border-radius:18px;padding:8px;display:flex;align-items:center;gap:9px}.dl-pn a:last-child:not(:first-child),.dl-pn a.r{flex-direction:row-reverse;text-align:right}.dl-pn small{display:block;font-size:12px;color:#4A5873}.dl-pn b{font-size:13.5px;line-height:1.25;display:block}
.dl a:focus-visible,.dl button:focus-visible,.dl summary:focus-visible{outline:2px solid #27519F;outline-offset:2px}
.dl-dk{display:grid;grid-template-columns:minmax(300px,400px) minmax(0,1fr);gap:16px;align-items:start}.dl-dk .dl-gs{grid-auto-columns:minmax(140px,260px)}.dl-dk .left{position:sticky;top:12px;max-height:calc(100vh - 24px);overflow-y:auto;display:flex;flex-direction:column;gap:12px;padding:2px 4px 2px 2px;scrollbar-width:thin}.dl-dk .right{display:flex;flex-direction:column;gap:14px;min-width:0}.dl-dk .cols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:14px;align-items:start}.dl-dk .cols>div{display:flex;flex-direction:column;gap:14px;min-width:0}.dl-dk .hero{border-radius:26px;padding:16px 26px;display:flex;align-items:center;gap:16px}.dl-dk .hero h2{font-size:30px;margin-top:6px}.dl-dk .dl-key{columns:2;column-gap:36px}.dl-dk .dl-key .k{break-inside:avoid}.dl-dk .dl-key .k:first-child{padding-top:12px;border-top:1px solid rgba(22,35,59,.08)}
@media(max-width:1180px){.dl-dk .cols{grid-template-columns:minmax(0,1fr)}.dl-dk .dl-key{columns:1}}@media(max-width:900px){.dl-dk{grid-template-columns:minmax(0,1fr)}.dl-dk .dl-gs{grid-auto-columns:minmax(140px,260px)}.dl-dk .left{position:static;max-height:60vh}}
</style>`;
    function prevNext(b, n, href) { const f = (l, t, r) => l ? `<a class="g ${r ? 'r' : ''}" href="${href(l.n)}" data-n="${l.n}">${img(pic(b.id, l), 'width:46px;height:46px;flex:none')}<span style="flex:1;min-width:0"><small>${t}</small><b>${l.n}. ${esc(l.t)}</b></span></a>` : ''; return `<div class="dl-pn">${f(b.lessons.find(l => l.n === n - 1), 'Oldingi')}${f(b.lessons.find(l => l.n === n + 1), 'Keyingi', 1)}</div>`; }

    // ── Kompyuter (D3-Darslik) ──
    const st = { b: '', n: 0, sec: null };
    async function desktop(el, api) {
        let R; try { R = await api('/api/v2/darslik'); } catch (e) { el.innerHTML = `${CSS}<div class="dl">${empty(esc(e.message))}</div>`; return; }
        if (!R.books.length) { el.innerHTML = `${CSS}<div class="dl">${none(R)}</div>`; return; }
        const H = () => '#';
        const book = () => R.books.find(b => b.id === st.b) || R.books[0];
        const start = b => Math.min(b.lessons.length, Math.max(1, ...b.groups.map(g => g.n)));
        let tok = 0; const cache = {};
        const shell = () => { const b = book(); st.b = b.id; if (!b.lessons.some(l => l.n === st.n)) st.n = start(b);
            el.innerHTML = `${CSS}<div class="dl"><div class="dl-dk"><div class="left">${R.books.length > 1 && !R.books.every(x => x.edition) ? seg(R.books.map(x => [x.id, `${x.name.replace('Mavr ', '')}${x.edition ? ' · ' + x.edition.split(' ')[0].toLowerCase() : ''}`]), b.id, 'data-book') : editions(R.books, b.id)}${partTabs(b, partOf(st.n))}${list(b, H, st.n)}</div><div class="right">${groups(b, H)}<div data-les style="display:flex;flex-direction:column;gap:14px"></div></div></div></div>`;
            el.querySelectorAll('[data-book]').forEach(x => x.onclick = () => { st.b = x.dataset.book; st.n = 0; st.sec = null; shell(); });
            el.querySelectorAll('[data-part]').forEach(x => x.onclick = () => { el.querySelectorAll('[data-part]').forEach(y => y.setAttribute('aria-selected', y === x)); const L = el.querySelector('.left'), t = el.querySelector('#dl-p' + x.dataset.part); L.scrollTo({ top: t.offsetTop - L.offsetTop - 60, behavior: 'smooth' }); });
            pick(el); les(); const cur = el.querySelector('.left [aria-current]'); if (cur) { const L = el.querySelector('.left'); L.scrollTop = cur.offsetTop - L.offsetTop - 180; } };
        const pick = r => r.querySelectorAll('[data-n]').forEach(a => a.onclick = e => { e.preventDefault(); st.n = Number(a.dataset.n); st.sec = null;
            el.querySelectorAll('.dl-list a').forEach(x => { const on = Number(x.dataset.n) === st.n; x.classList.toggle('on', on); if (on) x.setAttribute('aria-current', 'true'); else x.removeAttribute('aria-current'); x.querySelectorAll('.dl-p').forEach(p => p.classList.toggle('inv', on)); }); les(); });
        const les = async () => { const b = book(), n = st.n, l = b.lessons.find(x => x.n === n); const box = el.querySelector('[data-les]'); const me = ++tok; stop();
            const hero = `<section class="g hero"><div style="flex:1"><div style="display:flex;gap:8px;align-items:center;font-size:13.5px;font-weight:700;color:#33415C">${n}-dars · ${partOf(n)}-qism ${b.groups.filter(g => g.n === n).map(g => pill(g.name)).join('')}</div><h2 class="h">${esc(l.t)}</h2></div>${img(pic(b.id, l), 'width:120px;height:104px')}</section>`;
            const k = b.id + n; if (!cache[k]) { box.innerHTML = hero + empty('Yuklanmoqda…'); try { cache[k] = await api(`/api/v2/darslik/${b.id}/${n}`); } catch (e) { if (me === tok) box.innerHTML = hero + empty(esc(e.message)); return; } }
            if (me !== tok || !el.isConnected) return; const d = cache[k];
            if (st.sec != null) { box.innerHTML = `<div style="display:flex;align-items:center;gap:12px"><button type="button" class="g" data-back style="height:44px;padding:0 16px;border-radius:14px;font-weight:700;font-size:14px;color:#16233B;display:flex;align-items:center;gap:8px">${ic(LT, 16)}${n}-dars</button><h2 class="h" style="font-size:22px">${plain(d.secs[st.sec].t)}</h2></div>${section(d, st.sec)}`; box.querySelector('[data-back]').onclick = () => { st.sec = null; les(); }; return; }
            const right = audio(d) + homeworkBox(b, n);
            const kk = d.key?.length || d.quiz?.length;
            box.innerHTML = l.ready ? `${hero}<div class="cols"><div>${body(d, H)}</div><div>${right}</div></div>${kk ? (d.quiz?.length && !d.key?.length ? `<div class="cols">${[0, 1].map(c => `<div>${d.quiz.filter((_, i) => i % 2 === c).map(q => key({ quiz: [q] })).join('')}</div>`).join('')}</div>` : key(d)) : key(d)}${prevNext(b, n, H)}` : `${hero}${empty('Bu darsning materiallari tayyorlanmoqda')}${prevNext(b, n, H)}`;
            box.querySelectorAll('[data-sec]').forEach(a => a.onclick = e => { e.preventDefault(); st.sec = Number(a.dataset.sec); les().then(() => box.scrollIntoView({ block: 'start' })); });
            pick(box); bindAudio(box, d); bindHomework(box, api, b, n); };
        shell();
    }
    window.Darslik = { CSS, groups, list, partTabs, editions, seg, body, section, key, audio, bindAudio, homeworkBox, bindHomework, prevNext, pic, pill, img, none, empty, partOf, readyN, plain, stop, desktop };
})();
