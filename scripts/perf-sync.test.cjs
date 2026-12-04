// Sekin internet / katta baza: gzip middleware, inkremental lid sinxroni (brauzer keshiga qo'llash),
// lid kursori. Bazasiz birlik sinovlari.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const zlib = require('node:zlib');
const express = require('express');
const { compress } = require('../server/middleware/compress');

function get(port, p, headers = {}) {
    return new Promise((resolve, reject) => {
        http.get({ port, path: p, headers }, res => {
            const chunks = [];
            res.on('data', c => chunks.push(c));
            res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }));
        }).on('error', reject);
    });
}

test('gzip: katta JSON siqiladi, kichigi va audio o\'zgarishsiz, 204 bo\'sh', async () => {
    const app = express();
    app.use(compress());
    const big = { leads: Array.from({ length: 2000 }, (_, i) => ({ id: 'l' + i, name: 'Aziza Karimova', comments: [{ text: "Qo'ng'iroq qilindi" }] })) };
    app.get('/big', (req, res) => res.json(big));
    app.get('/small', (req, res) => res.json({ ok: true }));
    app.get('/audio', (req, res) => { res.type('audio/mpeg'); res.send(Buffer.alloc(5000, 7)); });
    app.get('/none', (req, res) => res.status(204).end());
    const srv = app.listen(0);
    const port = srv.address().port;
    try {
        const g = await get(port, '/big', { 'Accept-Encoding': 'gzip' });
        assert.equal(g.headers['content-encoding'], 'gzip');
        assert.deepEqual(JSON.parse(zlib.gunzipSync(g.body)), big);
        assert.ok(g.body.length * 5 < Buffer.byteLength(JSON.stringify(big)), 'kamida 5 baravar kichik');
        const plain = await get(port, '/big');
        assert.equal(plain.headers['content-encoding'], undefined);
        assert.deepEqual(JSON.parse(plain.body), big);
        const s = await get(port, '/small', { 'Accept-Encoding': 'gzip' });
        assert.equal(s.headers['content-encoding'], undefined);
        assert.deepEqual(JSON.parse(s.body), { ok: true });
        const a = await get(port, '/audio', { 'Accept-Encoding': 'gzip' });
        assert.equal(a.headers['content-encoding'], undefined);
        assert.equal(a.body.length, 5000);
        const n = await get(port, '/none', { 'Accept-Encoding': 'gzip' });
        assert.equal(n.status, 204);
        assert.equal(n.body.length, 0);
    } finally { srv.close(); }
});

function storageSandbox() {
    const ctx = { console, window: {}, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, document: undefined, setTimeout, clearTimeout };
    vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../js/storage.js'), 'utf8') + '\n;globalThis.__t = { applyLeadDelta, emptyLeadBuckets, setCache: v => { _cache = v; }, getCache: () => _cache };', ctx);
    return ctx.__t;
}

test('applyLeadDelta: yangilash, qo\'shish, o\'chirish, til almashishi; o\'zgarishsiz — false', () => {
    const t = storageSandbox();
    const b = t.emptyLeadBuckets();
    b.english = [{ id: 'a', language: 'english', updatedAt: '1', status: 'x', managerId: 'm' }, { id: 'b', language: 'english', updatedAt: '1', status: 'x', managerId: 'm' }];
    b.pmt = [{ id: 'c', language: 'pmt', updatedAt: '1', status: 'x', managerId: 'm' }];
    t.setCache({ leads: b });
    // bir xil versiya — o'zgarish yo'q (ekran qayta chizilmaydi)
    assert.equal(t.applyLeadDelta([{ id: 'a', language: 'english', updatedAt: '1', status: 'x', managerId: 'm' }], []), false);
    // yangilash + yangi lid + o'chirish + PMT → ingliz
    assert.equal(t.applyLeadDelta([
        { id: 'a', language: 'english', updatedAt: '2', status: 'y', managerId: 'm' },
        { id: 'n', language: 'english', updatedAt: '2', status: 'x', managerId: 'm' },
        { id: 'c', language: 'english', updatedAt: '2', status: 'x', managerId: 'm' },
    ], ['b', 'yoq']), true);
    const L = t.getCache().leads;
    assert.deepEqual(L.english.map(l => l.id).sort(), ['a', 'c', 'n']);
    assert.equal(L.english.find(l => l.id === 'a').status, 'y');
    assert.deepEqual(L.pmt, []);
    // noma'lum id o'chirilsa — o'zgarish yo'q
    assert.equal(t.applyLeadDelta([], ['zzz']), false);
});

test('lidlar sinxroni: API va server marshrutlari mavjud', () => {
    const api = fs.readFileSync(path.join(__dirname, '../js/api.js'), 'utf8');
    assert.match(api, /\/api\/state\?lite=1/);
    assert.match(api, /sync: '1'/);
    const routes = fs.readFileSync(path.join(__dirname, '../server/routes/leads.js'), 'utf8');
    assert.match(routes, /req\.query\.sync === '1'/);
    assert.match(routes, /status\(204\)/);
    const app = fs.readFileSync(path.join(__dirname, '../js/app.js'), 'utf8');
    assert.doesNotMatch(app, /getLeadPollFingerprint/, "barcha lidlarni sort qiladigan fingerprint olib tashlangan");
    assert.match(app, /visibilitychange/);
});
