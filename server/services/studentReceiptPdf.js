'use strict';

const fs = require('node:fs');
const PDFDocument = require('pdfkit');

const mm = value => value * 72 / 25.4;
const METHODS = Object.freeze({ cash: 'Naqd pul', card: 'Plastik karta', bank: 'Bank hisobi',
    payme: 'Payme', click: 'Click', uzum: 'Uzum', humo: 'Humo', yonda: 'Yonda (2+6)' });
const money = value => value.toLocaleString('en-US').replace(/,/g, ' ') + ' so‘m';
const systemFont = () => process.platform === 'win32' ? 'C:/Windows/Fonts/arial.ttf'
    : '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf';

async function render(receipt, { fontPath = systemFont() } = {}) {
    const s = receipt?.snapshot;
    if (!s || s.fiscal !== false || !Number.isSafeInteger(s.amount) || s.amount < 1000
        || typeof s.studentName !== 'string' || !s.studentName.trim() || s.studentName.length > 200
        || s.groupName != null && (typeof s.groupName !== 'string' || s.groupName.length > 200)
        || s.courseName != null && (typeof s.courseName !== 'string' || s.courseName.length > 200)
        || typeof s.cashierName !== 'string' || s.cashierName.length > 120
        || !Object.hasOwn(METHODS, s.method) || typeof receipt.id !== 'string')
        throw new Error('Only a checked non-fiscal payment receipt can be rendered');
    if (typeof fontPath !== 'string' || !fs.existsSync(fontPath))
        throw new Error('Unicode font is unavailable for receipt PDF');

    const options = height => ({ size: [mm(80), height], margins: { top: mm(6),
        bottom: mm(6), left: mm(5), right: mm(5) }, autoFirstPage: true,
        info: { Title: 'Mavriyat - ichki to‘lov cheki', Author: 'Mavriyat CRM' } });
    const draw = doc => {
        doc.font(fontPath);
        const width = mm(70);
        const line = (label, value) => {
            doc.fontSize(8).text(`${label}: ${String(value ?? 'Noma’lum')}`, { width });
            doc.moveDown(0.35);
        };
        doc.fontSize(14).text(String(s.issuerName || 'Mavriyat'), { width, align: 'center' });
        doc.moveDown(0.5);
        doc.fontSize(8).text('O‘quv markazining ichki to‘lov cheki. Fiskal chek emas.',
            { width, align: 'center' });
        doc.moveDown(0.7);
        if (receipt.voided) {
            doc.fontSize(9).text('TO‘LOV BEKOR QILINGAN - TARIXIY NUSXA', { width, align: 'center' });
            doc.moveDown(0.5);
        }
        line('Talaba', s.studentName);
        line('Kurs', s.courseName || 'Noma’lum');
        line('Guruh', s.groupName || 'Noma’lum');
        line('To‘lov sanasi', s.paidDate || 'Noma’lum');
        line('Usul', METHODS[s.method]);
        line('Kassir', s.cashierName || 'Noma’lum');
        doc.moveDown(0.4);
        doc.fontSize(11).text(`Qabul qilingan summa: ${money(s.amount)}`, { width });
        doc.moveDown(0.7);
        line('Tranzaksiya', receipt.transactionId);
        line('Chek ID', receipt.id);
    };
    // Measure using the very same PDFKit layout and Unicode font. A fixed
    // 100 mm page silently spilled legitimate long names onto page two.
    const probe = new PDFDocument(options(mm(300)));
    probe.on('data', () => {});
    probe.on('error', () => {});
    draw(probe);
    const requiredHeight = probe.y + mm(6) + 4;
    probe.end();
    if (requiredHeight > mm(300)) throw new Error('Receipt text exceeds the supported page length');
    const height = Math.max(mm(100), requiredHeight);
    return new Promise((resolve, reject) => {
        const doc = new PDFDocument(options(height));
        const chunks = [];
        doc.on('data', part => chunks.push(part));
        doc.on('error', reject);
        doc.on('end', () => resolve(Buffer.concat(chunks)));
        try {
            draw(doc);
            doc.end();
        } catch (error) { doc.destroy(error); reject(error); }
    });
}

module.exports = { render };
