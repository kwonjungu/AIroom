// 방학중 근무 반반(오전/오후) 값 집계·표기
const test = require('node:test');
const assert = require('node:assert');
const hwpx = require('../lib/hwpx');

test('반반: 기존 조합은 근무/41조 칸, 나머지는 0.5일씩', () => {
    const s = hwpx.summarize({
        '2027-01-04': '오전근무/오후41조',
        '2027-01-05': '오전출장/오후41조',
        '2027-01-06': '오전출장/오후근무',
        '2027-01-07': '오전41조/오후연가',
    });
    assert.strictEqual(s.workForty, 2);
    assert.strictEqual(s.business, 0.5);
    assert.strictEqual(s.work, 0.5);
    assert.strictEqual(s.fortyOne, 0.5);
    assert.strictEqual(s.leave, 0.5);
    assert.strictEqual(s.total, 4);
});

test('반반: 허가원 달력 표기', () => {
    const w = hwpx.buildCalendarWeeks({ '2027-01-05': '오전출장연수/오후근무', '2027-01-06': '오전근무/오후41조' }, null);
    const labels = w.flat().map(c => c.status).filter(Boolean);
    assert.deepStrictEqual(labels, ['출연/근무', '근무/41조']);
});
