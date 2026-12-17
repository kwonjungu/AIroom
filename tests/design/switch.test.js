// 디자인 스위치 API 와 두 SPA 연결부 시험. 임시 폴더의 파일 모드 서버로만 돈다(운영 저장소에 닿지 않음).
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('fs'), path = require('path'), os = require('os'), { spawn } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');
let proc, dir, base;
const j = async (u, o = {}) => { const r = await fetch(base + u, { ...o, headers: { 'Content-Type': 'application/json', ...(o.headers || {}) } }); return { status: r.status, headers: r.headers, body: await r.json().catch(() => null) }; };
const post = (u, body, token) => j(u, { method: 'POST', body: JSON.stringify(body), headers: token ? { 'X-Auth-Token': token } : {} });
const login = async code => (await post('/api/auth/login', { code })).body.token;
const code = n => read('server.js').match(new RegExp('const ' + n + "\\s*=\\s*(?:process\\.env\\.\\w+\\s*\\|\\|\\s*)?'([^']+)'"))[1];
test.before(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'airoom-design-'));
    for (const f of ['server.js', 'package.json']) fs.copyFileSync(path.join(ROOT, f), path.join(dir, f));
    for (const f of ['lib', 'defaults', 'defaults-copy']) fs.cpSync(path.join(ROOT, f), path.join(dir, f), { recursive: true });
    for (const f of ['public', 'node_modules']) fs.symlinkSync(path.join(ROOT, f), path.join(dir, f), 'junction');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/UPSTASH|KV_REST|REDIS|VERCEL/i.test(k)));
    const port = 3900 + Math.floor(Math.random() * 900); base = 'http://127.0.0.1:' + port;
    proc = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...env, PORT: String(port) }, stdio: 'ignore' });
    for (let i = 0; i < 60; i++) { try { if ((await fetch(base + '/api/health')).ok) return; } catch (e) {} await new Promise(r => setTimeout(r, 250)); }
    throw new Error('서버가 뜨지 않음');
});
test.after(async () => {
    if (proc) { const gone = new Promise(r => proc.once('exit', r)); proc.kill(); await gone; }
    for (const f of ['public', 'node_modules']) fs.unlinkSync(path.join(dir, f)); // 연결만 끊는다(원본 보존)
    fs.rmSync(dir, { recursive: true, force: true });
});
test('기본값은 예전 화면이고 값 하나만 캐시 없이 공개된다', async () => {
    const r = await j('/api/design'); assert.deepEqual(r.body, { design: 'old' }); assert.match(r.headers.get('cache-control'), /no-store/);
});
test('관리자만 바꿀 수 있고 이상한 값은 거절한다', async () => {
    assert.equal((await post('/api/admin/design', { design: 'a' })).status, 401);
    assert.equal((await post('/api/admin/design', { design: 'a' }, await login(code('DEFAULT_ACCESS_CODE')))).status, 403);
    const t = await login(code('DEFAULT_ADMIN_CODE'));
    for (const v of ['b', '', null, ['a'], { x: 1 }]) assert.equal((await post('/api/admin/design', { design: v }, t)).status, 400);
    assert.equal((await post('/api/copy/admin/design', { design: 'a' })).status, 403);
    assert.equal((await j('/api/design')).body.design, 'old');
});
test('바꾸기·되돌리기가 되고 배너 저장·가져오기·시연본이 값을 건드리지 못한다', async () => {
    const t = await login(code('DEFAULT_ADMIN_CODE'));
    assert.equal((await post('/api/admin/design', { design: 'a' }, t)).status, 200);
    assert.equal((await post('/api/settings', { banner: { url: 'x' }, design: 'old' }, t)).status, 200);
    assert.equal((await j('/api/design')).body.design, 'a');
    assert.equal((await post('/api/import', { settings: { banner: {}, design: 'old' } }, t)).status, 200);
    assert.equal((await j('/api/design')).body.design, 'a');
    await post('/api/copy/settings', { design: 'old' });
    assert.equal((await j('/api/copy/design')).body.design, 'a');
    assert.ok(await login(code('DEFAULT_ADMIN_CODE')), '설정 저장 뒤에도 로그인된다');
    assert.equal((await post('/api/admin/design', { design: 'old' }, t)).status, 200);
    assert.equal((await j('/api/design')).body.design, 'old');
});
test('두 SPA 의 스위치 코드는 원본과 같고 시연 분리 코드보다 뒤에 있다', () => {
    const src = read('public/design/loader.inline.js');
    for (const f of ['public/index.html', 'index.html']) {
        const h = read(f); assert.equal(h.split(src).length, 2, f);
        assert.ok(h.indexOf('window.IS_COPY=true') < h.indexOf(src));
        for (const hook of ['airDesign.tabIcon(t)', 'airDesign.tabs()', 'airDesign.page()', 'airDesign.admin()', 'airDesign.printMonth(', 'dzSwitchHtml(authRole)']) assert.equal(h.split(hook).length, 2, f + ' ' + hook);
    }
});
test('디자인 파일은 저장 요청·문서 전체 감시·시안 경로를 쓰지 않는다', () => {
    const d = path.join(ROOT, 'public/design');
    for (const f of fs.readdirSync(d).filter(f => /\.(js|css)$/.test(f))) {
        const s = read('public/design/' + f); assert.ok(!/\/testpage\//.test(s), f);
        if (f !== 'loader.inline.js') assert.ok(!/fetch\(|XMLHttpRequest|localStorage|new MutationObserver/.test(s), f);
    }
});
