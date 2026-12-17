// vercel.json 의 CSP Report-Only 값이 lib/csp.js 와 같은지(Vercel 은 vercel.json, 로컬은 server.js 가 붙인다)
const test = require('node:test');
const assert = require('node:assert');
const { CSP_REPORT_ONLY, CSP_REPORT_ONLY_EMBED } = require('../lib/csp');
const vercel = require('../vercel.json');
test('vercel.json CSP 값이 lib/csp.js 와 같다', () => {
    const vals = vercel.headers.flatMap(h => h.headers).filter(h => h.key === 'Content-Security-Policy-Report-Only').map(h => h.value);
    assert.deepStrictEqual(vals.sort(), [CSP_REPORT_ONLY, CSP_REPORT_ONLY_EMBED].sort());
});
test('경로별로 CSP 항목이 겹치지 않는다', () => {
    const srcs = vercel.headers.filter(h => h.headers.some(x => x.key === 'Content-Security-Policy-Report-Only')).map(h => new RegExp('^' + h.source + '$'));
    for (const p of ['/', '/index.html', '/vibecoding.html', '/vibe-v2/', '/vibe-v2/app.js', '/calandar', '/zzoom/', '/sign/abc', '/api/health', '/연습소/x']) {
        const n = srcs.filter(r => r.test(p)).length;
        assert.ok(n <= 1, p + ' 에 CSP 항목 ' + n + '개');
        if (p.startsWith('/api/') || p.startsWith('/연습소')) assert.strictEqual(n, 0, p);
        else assert.strictEqual(n, 1, p);
    }
});
