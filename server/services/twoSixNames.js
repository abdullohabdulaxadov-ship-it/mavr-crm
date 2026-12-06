// 2+6 jadvali ↔ CRM ism/telefon moslashtirish (importTwoSix va sync26 uchun umumiy, DB'siz)
// Ism solishtirish: kichik harf, apostrof/belgi olib tashlanadi, x→h, «yo»→«yu» farqlari yumshatiladi
const norm = s => String(s || '').toLowerCase().replace(/[ʻʼ'‘’`]/g, '').replace(/x/g, 'h').replace(/yu/g, 'yo')
    .replace(/[^a-z\s]/g, ' ').split(/\s+/).filter(Boolean);
function lev(a, b) {
    const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
    for (let j = 1; j <= b.length; j++) d[0][j] = j;
    for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++)
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    return d[a.length][b.length];
}
const close = (x, y) => x.length >= 3 && y.length >= 3 && lev(x, y) <= Math.max(1, Math.floor(Math.max(x.length, y.length) / 5));
// Ikki xil so'z juftlashishi kerak (familiya va ism), har biri boshqa so'z bilan
function sameName(a, b) {
    const A = norm(a), B = norm(b);
    if (A.length < 2 || B.length < 2) return false;
    for (let i = 0; i < A.length; i++) for (let j = 0; j < A.length; j++) {
        if (i === j) continue;
        for (let k = 0; k < B.length; k++) for (let l = 0; l < B.length; l++) {
            if (k === l) continue;
            if (close(A[i], B[k]) && close(A[j], B[l])) return true;
        }
    }
    return false;
}
const p9 = s => String(s || '').replace(/\D/g, '').slice(-9);

// Qat'iy: sameName yoki normallashgan ism aynan teng (bir so'zli ismlar uchun: «Muzayyana» = «Muzayyana»)
const sameNameStrict = (a, b) => sameName(a, b) || (norm(a).join(' ') !== '' && norm(a).join(' ') === norm(b).join(' '));

// Telefon mos kelganda ism tekshiruvi (yumshoq — faqat hisobot uchun, sinxron ishlatmaydi): kamida bitta so'z mos — biri ikkinchisining boshi (Robiya/Robiyaxon,
// Ibrohim/Ibrohimjon) yoki yaqin (Mamasiddikova/Mamasidiqova). Aka-uka/opa-singil bitta telefonda bo'lsa — ushlab qoladi.
function nameRelated(a, b) {
    if (sameName(a, b)) return true;
    const A = norm(a).filter(w => w.length >= 4), Bw = norm(b).filter(w => w.length >= 4);
    return A.some(x => Bw.some(y => x.startsWith(y) || y.startsWith(x) || close(x, y)));
}

// Telefon mos o'quvchi uchun: qisqaroq ismning HAR bir so'zi ikkinchisidagi biror so'zga yaqin (boshi yoki lev).
// «Abubakir» ↔ «Dostonjonov Abubakir» — ha; «Karimov Sardor» ↔ «Karimov Jasur» (aka-uka) — yo'q.
function nameCovers(a, b) {
    const A = norm(a).filter(w => w.length >= 3), Bw = norm(b).filter(w => w.length >= 3);
    if (!A.length || !Bw.length) return false;
    const [S, L] = A.length <= Bw.length ? [A, Bw] : [Bw, A];
    return S.every(x => L.some(y => x.startsWith(y) || y.startsWith(x) || close(x, y)));
}

// Jadvaldagi «N-guruh» → CRM guruh nomi: AN, 7-guruh esa «A-7» (2026-12-03 qarori)
const groupNameFor = g => { const n = Number(String(g || '').replace(/\D/g, '')); return n ? (n === 7 ? 'A-7' : `A${n}`) : ''; };

module.exports = { norm, lev, close, sameName, sameNameStrict, nameRelated, nameCovers, p9, groupNameFor };
