'use strict';
// Student App 2-QA (B1): asl IP imzosi — faqat to'g'ri, yangi imzo qabul qilinadi
const test = require('node:test');
const assert = require('node:assert');
const L = require('../server/services/studentLoginLimit');

test('imzolangan asl IP: to\'g\'ri imzo qabul, soxta/eskirgan/sirsiz rad', () => {
    const now = Date.now();
    const s = L.signClientIp('9.9.9.9', 'k1', now);
    const req = h => ({ headers: h, ip: '10.0.0.1' });
    assert.equal(L.verifiedClientIp(req({ [L.IP_HEADER]: s.ip, [L.SIG_HEADER]: s.sig }), 'k1', now), '9.9.9.9');
    assert.equal(L.verifiedClientIp(req({ [L.IP_HEADER]: '5.5.5.5', [L.SIG_HEADER]: s.sig }), 'k1', now), null);
    assert.equal(L.verifiedClientIp(req({ [L.IP_HEADER]: s.ip, [L.SIG_HEADER]: s.sig }), 'k2', now), null);
    assert.equal(L.verifiedClientIp(req({ [L.IP_HEADER]: s.ip, [L.SIG_HEADER]: s.sig }), 'k1', now + 5 * 60 * 1000), null);
    assert.equal(L.verifiedClientIp(req({ [L.IP_HEADER]: s.ip, [L.SIG_HEADER]: s.sig }), '', now), null);
    assert.equal(L.signClientIp('1.1.1.1', ''), null);
});
