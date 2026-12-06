// 2+6 jadvali davomatidan dars kunlari almashish sanasini aniqlash (sof funksiya)
const test = require('node:test');
const assert = require('node:assert');
const { detectSwitch, detectSwap } = require('../server/services/sync26Schedule');
const att = blocks => ({ X: Object.fromEntries(Object.entries(blocks).map(([m, gs]) => [m, gs.map(([group, d]) => ({ group, d }))])) });

test('aniq almashish: oxirgi eski ✓ dan keyingi birinchi yangi dars kuni; ikki guruh bir chegarada', () => {
    const a = att({ '2026-11': [['8-guruh', [23, 25, 27]], ['9-guruh', [24, 26, 28, 30]]], '2026-12': [['8-guruh', [1, 3]], ['9-guruh', [2]]] });
    const r8 = detectSwitch(a, 'A8', [1, 3, 5], [2, 4, 6]);
    assert.deepStrictEqual([r8.ok, r8.lastOld, r8.firstNew, r8.switchDate], [true, '2026-11-27', '2026-12-01', '2026-11-28']);
    const s = detectSwap(a, { group: 'A8', oldWeekdays: [1, 3, 5], newWeekdays: [2, 4, 6] }, { group: 'A9', oldWeekdays: [2, 4, 6], newWeekdays: [1, 3, 5] });
    assert.strictEqual(s.ok, true, s.reason);
    assert.strictEqual(s.boundary, '2026-11-28');
    assert.deepStrictEqual(s.candidate, { A8: '2026-12-01', A9: '2026-11-30' });
    assert.deepStrictEqual(s.scheduleHistory.A8, [{ from: '', weekdays: [1, 3, 5] }, { from: '2026-12-01', weekdays: [2, 4, 6] }]);
});
test("noaniq: oxirgi eski ✓ dan oldin yangi naqsh ✓ — ziddiyat, dalil bilan", () => {
    const a = att({ '2026-11': [['9-guruh', [20, 24, 26, 28, 30]]] });
    const r = detectSwitch(a, 'A9', [2, 4, 6], [1, 3, 5]);
    assert.strictEqual(r.ok, false); assert.match(r.reason, /2026-11-20/);
    const s = detectSwap(a, { group: 'A8', oldWeekdays: [1, 3, 5], newWeekdays: [2, 4, 6] }, { group: 'A9', oldWeekdays: [2, 4, 6], newWeekdays: [1, 3, 5] });
    assert.strictEqual(s.ok, false);
});
