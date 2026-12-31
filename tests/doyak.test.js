// 학습도약 계절학기 저장·한글 파일 시험. 이름은 모두 지어낸 것이다.
const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), path = require('path'), JSZip = require('jszip');
const { startServer } = require('../scripts/temp-server'), { parseSetup, formatSetup } = require('../lib/doyak');
const SETUP = `제목: 시험 운영 기록부
날짜: 2027-01-04, 2027-01-05
시간: 09:00-09:40, 09:40-10:20, 10:30-11:10, 11:10-11:50
과목: 국어, 국어, 수학, 수학
[A반] 1~3학년 | 3학년 교실
1 가나다
2 라마바 | 메모
교사 이선생: 2027-01-04, 2027-01-05
특강 가나다: 2027-01-05 | 3, 4교시
캠프 라마바: 2027-01-05 | 1, 2, 3, 4교시
[B반] 4~6학년 | 상담실
4-친절 사아자`;
const code = k => new RegExp(`const\\s+${k}\\s*=\\s*(?:process\\.env\\.\\w+\\s*\\|\\|\\s*)?'([^']+)'`).exec(fs.readFileSync(path.join(__dirname, '../server.js'), 'utf8'));
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const periods = (c = '', att = {}) => [0, 1, 2, 3].map(() => ({ content: c, att, notes: {} }));

test('명단 글을 읽고 되돌려 쓴다', () => {
    const c = parseSetup(SETUP);
    assert.deepEqual(parseSetup(formatSetup(c)), c);
    assert.equal(c.classes.A.teachers['2027-01-05'], '이선생');
    assert.deepEqual(c.classes.A.special, [{ name: '가나다', date: '2027-01-05', periods: [3, 4], kind: 'special' }, { name: '라마바', date: '2027-01-05', periods: [1, 2, 3, 4], kind: 'camp' }]);
    for (const [a, b, m] of [['1 가나다', '1 라마바', /두 번/], ['2027-01-05\n', '2027-02-30\n', /날짜 형식/], ['09:00-09:40, ', '', /네 교시/], ['특강 가나다', '특강 없는이', /명단에 없/], ['4-친절 사아자', '', /학생이 없/]])
        assert.throws(() => parseSetup(SETUP.replace(a, b)), m);
});

test('저장·충돌·권한·한글 파일', async t => {
    const s = await startServer(path.join(__dirname, '..')); t.after(() => s.stop());
    const login = async c => (await (await fetch(s.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: c }) })).json()).token;
    const user = await login(code('DEFAULT_ACCESS_CODE')?.[1] || '1234'), admin = await login(code('DEFAULT_ADMIN_CODE')?.[1] || 'admin1234');
    assert.ok(user && admin, '시험 로그인');
    const call = async (m, p, b, tk = user) => { const r = await fetch(s.base + '/api/doyak' + p, { method: m, headers: { 'Content-Type': 'application/json', ...(tk ? { 'X-Auth-Token': tk } : {}) }, body: b && JSON.stringify(b) }); return { s: r.status, r, j: /json/.test(r.headers.get('content-type')) ? await r.json() : null }; };
    const A = '/records/A/2027-01-04';
    for (const p of ['', '/setup', '/hwpx?cls=A']) assert.equal((await call('GET', p, null, null)).s, 401);
    assert.equal((await call('POST', '/setup', { text: SETUP })).s, 403);
    assert.equal((await call('PATCH', A, { rev: 0, teacher: '', periods: periods() })).s, 409, '명단 설정 전');
    assert.equal((await call('POST', '/setup', { text: SETUP }, admin)).s, 200);

    const first = await call('PATCH', A, { rev: 0, teacher: '이선생', periods: periods('받침 읽기 & <글>', { 가나다: 'o', 라마바: 'absent', x: 'zzz' }), sign: PNG });
    assert.equal(first.s, 200); assert.equal(first.j.rev, 1); assert.equal(first.j.hasSign, true); assert.ok(!('sign' in first.j)); assert.ok(!('x' in first.j.periods[0].att));
    const clash = await call('PATCH', A, { rev: 0, teacher: '이선생', periods: periods('덮기') });
    assert.equal(clash.s, 409); assert.equal(clash.j.current.rev, 1); assert.ok(!('sign' in clash.j.current));
    // 서로 다른 날·반을 동시에 저장해도 모두 남는다
    const many = await Promise.all([['A', '2027-01-05'], ['B', '2027-01-04'], ['B', '2027-01-05']].map(([c, d]) => call('PATCH', `/records/${c}/${d}`, { rev: 0, teacher: '박선생', periods: periods(c + d) })));
    assert.deepEqual(many.map(x => x.s), [200, 200, 200]);
    assert.equal((await call('POST', '/setup', { text: SETUP + '\n4 차카타' }, admin)).s, 200);
    const all = (await call('GET', '')).j;
    assert.equal(Object.keys(all.records).length, 4); assert.equal(all.config.classes.B.students.length, 2); assert.ok(!JSON.stringify(all).includes('base64'));
    assert.equal((await call('PATCH', A, { rev: 1, teacher: '김선생', periods: periods('x') })).j.hasSign, false, '교사가 바뀌면 서명을 지운다');
    for (const [p, b, w] of [['/records/C/2027-01-04', { rev: 0, periods: periods() }, 404], ['/records/__proto__/2027-01-04', { rev: 0, periods: periods() }, 404], ['/records/A/2027-01-09', { rev: 0, periods: periods() }, 404], [A, { rev: 2, periods: [] }, 400], [A, { rev: 2, periods: periods(), sign: 'data:text/html,x' }, 400]]) assert.equal((await call('PATCH', p, b)).s, w, p);

    await call('PATCH', A, { rev: 2, teacher: '이선생', periods: periods('받침 읽기 & <글>', { 가나다: 'o', 라마바: 'absent' }), sign: PNG });
    for (const [q, pages] of [['cls=A&date=2027-01-04', 1], ['cls=A', 2]]) {
        const r = await call('GET', '/hwpx?' + q); assert.equal(r.s, 200);
        const z = await JSZip.loadAsync(Buffer.from(await r.r.arrayBuffer())), x = await z.file('Contents/section0.xml').async('string');
        assert.equal((x.match(/운영 기록부 \(A반\)/g) || []).length, pages); assert.ok(x.includes('받침 읽기 &amp; &lt;글&gt;') && x.includes('결석') && x.includes('○') && x.includes('라마바'));
        assert.ok(z.file('BinData/sign1.png'));
    }
    assert.equal((await call('GET', '/hwpx?cls=Z')).s, 404);
    // 시연 공간과 공유용 데모에는 실제 기록이 보이지 않는다
    assert.ok(!JSON.stringify(await (await fetch(s.base + '/api/copy/doyak')).json()).includes('라마바'));
    const demo = await fetch(s.base + '/api/posting/doyak'); assert.equal(demo.status, 200); assert.ok(!(await demo.text()).includes('라마바'));
});
