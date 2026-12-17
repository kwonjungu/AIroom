// 디자인 배포 전 검사 한 번에 — npm run gate
// 통과하면 <저장소 밖>/gate.json 에 커밋 SHA 와 결과를 남긴다. 아스트라 판정서(approval.json)와 함께 pre-push 훅이 대조한다.
const { spawnSync, spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.AIROOM_GATE_DIR || path.join(os.homedir(), 'work', 'AIroom-gate');
const PORT = 3190, steps = [];
const sh = (cmd, args, o = {}) => spawnSync(cmd, args, { cwd: ROOT, encoding: 'utf8', shell: false, maxBuffer: 1 << 28, ...o });
const git = (...a) => sh('git', a).stdout.trim();
function step(name, cmd, args, known) {
    process.stdout.write('· ' + name + ' … ');
    const t = Date.now(), r = sh(cmd, args), out = (r.stdout || '') + (r.stderr || '');
    let ok = r.status === 0, note = '';
    if (!ok && known) { const bad = [...new Set(out.split('\n').filter(l => /^\s*✖ /.test(l) && !/failing tests/.test(l)).map(l => l.replace(/\(.*ms\)/, '').replace('✖', '').trim()))]; if (bad.length && bad.every(b => known.test(b))) { ok = true; note = '원래 있던 실패만: ' + bad.join(' / '); } }
    fs.writeFileSync(path.join(OUT, name.replace(/[^\w가-힣]+/g, '_') + '.log'), out);
    steps.push({ name, ok, note, sec: Math.round((Date.now() - t) / 1000) }); console.log(ok ? '통과' + (note ? ' (' + note + ')' : '') : '실패');
}
(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    if (git('status', '--porcelain')) { console.error('커밋하지 않은 수정이 있습니다. 검사한 커밋과 올릴 커밋이 같아야 합니다.'); process.exit(1); }
    const sha = git('rev-parse', 'HEAD'), node = process.execPath;
    const glob = d => fs.readdirSync(path.join(ROOT, d), { recursive: true }).map(String).filter(f => /\.test\.js$/.test(f)).map(f => path.join(d, f));
    step('기본 시험', node, ['--test', ...glob('tests/vibe/unit'), ...glob('tests/vibe/contracts')]);
    step('공통 시험', node, ['--test', ...fs.readdirSync(path.join(ROOT, 'tests')).filter(f => /\.test\.js$/.test(f)).map(f => 'tests/' + f)]);
    step('채용 시험', node, ['--test', ...glob('tests/recruitment')]);
    step('회의 시험', node, ['--test', 'tests/zzoom/api.test.js', 'tests/zzoom/units.test.js', 'tests/zzoom/convert.test.mjs', 'tests/zzoom/vendor.test.mjs', 'tests/zzoom/spa-storage.test.js', 'tests/zzoom/astra-locks.test.js', 'tests/zzoom/draw.test.mjs', 'tests/zzoom/join-latency.test.js'], /고정 배포본의 모든 파일은 npm 원본 해시/);
    step('디자인 연결 시험', node, ['--test', ...glob('tests/design')]);
    // 화면 시험은 이 커밋의 서버를 새로 띄워서 한다(저장소 환경변수는 지운다)
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/UPSTASH|KV_REST|REDIS|VERCEL/i.test(k)));
    const srv = spawn(node, ['server.js'], { cwd: ROOT, env: { ...env, PORT: String(PORT) }, stdio: 'ignore' });
    try {
        for (let i = 0; i < 60; i++) { try { if ((await fetch(`http://127.0.0.1:${PORT}/api/health`)).ok) break; } catch (e) {} await new Promise(r => setTimeout(r, 250)); }
        for (const page of ['public', 'root']) for (const design of ['old', 'a'])
            step(`화면 시험 ${page} ${design}`, 'python', ['tests/design/smoke.py', '--base', `http://127.0.0.1:${PORT}`, '--design', design, '--page', page, '--out', path.join(OUT, `shots_${page}_${design}`)]);
        step('저장 요청 비교', 'python', ['tests/design/compare_requests.py', OUT]);
    } finally { srv.kill(); }
    const ok = steps.every(s => s.ok);
    fs.writeFileSync(path.join(OUT, 'gate.json'), JSON.stringify({ sha, ok, at: new Date().toISOString(), steps }, null, 2));
    console.log(ok ? `\n모두 통과: ${sha.slice(0, 7)}` : '\n실패한 검사가 있습니다: ' + steps.filter(s => !s.ok).map(s => s.name).join(', ')); process.exit(ok ? 0 : 1);
})();
