// Ustoz darsligi: qaysi guruhga qaysi kitob va guruh nechanchi darsda (server/services/textbooks.js)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const dbId = require.resolve('../server/db'); require.cache[dbId] = { id: dbId, filename: dbId, loaded: true, exports: { pool: { query: async () => ({ rows: [] }) } } };
const { langOf, bookOf, lessonNo } = require('../server/services/textbooks');
const C = [{ id: 'c-english', lang: 'english' }, { id: 'c-german', lang: 'german' }];

test('fan: guruh nomidagi D/K inglizcha kursdan ustun, PMT — darsliksiz', () => {
    assert.equal(langOf({ name: 'A3', courseId: 'c-english' }, C), 'en');
    assert.equal(langOf({ name: 'D2', courseId: 'c-english' }, C), 'de');
    assert.equal(langOf({ name: 'Tonggi', courseId: 'c-german' }, C), 'de');
    assert.equal(langOf({ name: 'K1' }, C), 'ko');
    assert.equal(langOf({ name: 'PMT 1', courseId: 'c-english' }, C), 'pmt');
    assert.equal(bookOf({}, 'pmt', ''), null);
});
test('ingliz: oldin boshlangan guruh eski kitobda, yangisi yangi kitobda', () => {
    assert.equal(bookOf({ startDate: '2026-11-10' }, 'en', '2026-12-01'), 'en1');
    assert.equal(bookOf({ startDate: '2026-11-10' }, 'en', ''), 'en1');
    assert.equal(bookOf({ startDate: '2026-12-28' }, 'en', ''), 'en2');
    assert.equal(bookOf({ startDate: '2026-12-20', opening: true }, 'en', ''), 'en2');
    assert.equal(bookOf({}, 'en', '2027-01-05'), 'en2');
});
test("dars raqami: 1-dekabrdan o'tgan dars kunlari + siljish, dars kuni bo'lmagan belgi sanalmaydi", () => {
    const g = { startDate: '2026-11-10', weekdays: [2, 4, 6] };
    const held = ['2026-11-26', '2026-12-01', '2026-12-03', '2026-12-04', '2026-12-05'];
    assert.equal(lessonNo(g, held, null), 3);
    assert.equal(lessonNo(g, held, { from: '2026-12-01', offset: 4, last: 2 }), 7);
    assert.equal(lessonNo(g, [], { offset: 4 }), 0);
});
