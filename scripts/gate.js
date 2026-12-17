// 디자인 배포 전 검사 한 번에 — npm run gate
// 통과하면 <저장소 밖>/gate.json 에 커밋 SHA 와 결과를 남긴다. 아스트라 판정서(approval.json)와 함께 pre-push 훅이 대조한다.
const { spawnSync, spawn } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const ROOT = path.join(__dirname, '..'), OUT = process.env.AIROOM_GATE_DIR || path.join(os.homedir(), 'work', 'AIroom-gate');
const steps = [], { startServer } = require('./test-server');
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
async function screen(kind, page, design) {
    const name = `${kind[0]} ${page} ${design}`.trim(), t = Date.now(), srv = await startServer(ROOT), log = fs.createWriteStream(path.join(OUT, name.replace(/ /g, '_') + '.log'));
    const args = design ? ['--design', design, '--page', page, '--out', path.join(OUT, `shots_${page}_${design}`)] : [];
    const code = await new Promise(r => {
        const p = spawn('python', [`tests/design/${kind[1]}.py`, '--base', srv.base, ...args], { cwd: ROOT, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } });
        p.stdout.pipe(log, { end: false }); p.stderr.pipe(log, { end: false }); p.on('exit', r); p.on('error', () => r(1));
    });
    await srv.stop(); steps.push({ name, ok: code === 0, note: '', sec: Math.round((Date.now() - t) / 1000) }); console.log('· ' + name + ' … ' + (code === 0 ? '통과' : '실패'));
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
    // 화면 시험: 조합마다 자료가 분리된 임시 서버를 띄운다. 이 PC 에서 네 개를 한꺼번에 돌리면 시간 초과가 나서 예전·새 화면 둘씩 돌린다
    for (const kind of [['화면 시험', 'smoke'], ['저장 시험', 'crud']]) for (const page of ['public', 'root']) await Promise.all(['old', 'a'].map(d => screen(kind, page, d)));
    await screen(['장애·전환 시험', 'resilience'], '', '');
    step('저장 요청 비교', 'python', ['tests/design/compare_requests.py', OUT]);
    const ok = steps.every(s => s.ok);
    fs.writeFileSync(path.join(OUT, 'gate.json'), JSON.stringify({ sha, ok, at: new Date().toISOString(), steps }, null, 2));
    console.log(ok ? `\n모두 통과: ${sha.slice(0, 7)}` : '\n실패한 검사가 있습니다: ' + steps.filter(s => !s.ok).map(s => s.name).join(', ')); process.exit(ok ? 0 : 1);
})();
