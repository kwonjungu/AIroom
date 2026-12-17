const test = require('node:test'), assert = require('node:assert/strict'); const { check } = require('../../scripts/check-push.js');
const A = 'a'.repeat(40), B = 'b'.repeat(40), to = (s, r) => [`refs/heads/x ${s} refs/heads/${r} ${B}`], ok = { sha: A, passes: 2 }, g = { sha: A, ok: true };
test('허가·검사 SHA 가 모두 같을 때만 운영 브랜치로 나간다', () => {
    assert.equal(check(to(A, 'main'), ok, g).length, 0);
    for (const [s, a, gt] of [[B, ok, g], [A, null, g], [A, ok, null], [A, { ...ok, passes: 1 }, g], [A, ok, { sha: B, ok: true }], [A, ok, { sha: A, ok: false }], ['0'.repeat(40), ok, g]]) assert.ok(check(to(s, 'main'), a, gt).length);
});
test('여러 브랜치를 한 번에 밀 때 하나라도 다르면 막고, 작업 브랜치는 막지 않는다', () => {
    assert.ok(check([...to(A, 'main'), ...to(B, 'claude/school-admin-portal-APgza')], ok, g).length);
    assert.equal(check(to(B, 'design/a-rollout'), null, null).length, 0);
});
test('긴급 예외는 사유와 같은 SHA 가 있어야 한다', () => {
    assert.equal(check(to(A, 'main'), { sha: A, emergency: true, reason: '로그인 불능' }, null).length, 0);
    assert.ok(check(to(A, 'main'), { sha: A, emergency: true }, null).length); assert.ok(check(to(B, 'main'), { sha: A, emergency: true, reason: 'x' }, null).length);
});

test('허가서: 같은 커밋을 통과시킨 서로 다른 감사 두 개와 gate 통과가 모두 있어야 한다', () => {
    const { judge } = require('../../scripts/approve.js'), sha = 'a'.repeat(40), ok = n => `# 감사 ${n}\n커밋: ${sha}\n판정: 통과\n`, gate = { sha, ok: true };
    assert.deepEqual(judge([ok(1), ok(2)], sha, gate), []);
    assert.equal(judge([ok(1), ok(1)], sha, gate).length, 1);
    assert.equal(judge([ok(1)], sha, gate).length, 1);
    assert.equal(judge([ok(1), ok(2).replace('통과', '보류')], sha, gate).length, 1);
    assert.equal(judge([ok(1), ok(2) + '판정: 보류\n'], sha, gate).length, 1);
    assert.equal(judge([ok(1), ok(2).replace(sha, 'b'.repeat(40))], sha, gate).length, 1);
    assert.equal(judge([ok(1), ok(2)], sha, { sha, ok: false }).length, 1);
});
