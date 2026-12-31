// 시험용 서버: 저장소를 건드리지 않게 임시 폴더에 코드를 복사해 파일 모드로 띄운다(Redis·Vercel 환경변수 제거).
const fs = require('fs'), path = require('path'), os = require('os'), net = require('net'), { spawn } = require('child_process');
const freePort = () => new Promise((ok, no) => { const s = net.createServer(); s.on('error', no); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => ok(p)); }); });
async function startServer(root, port) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'airoom-test-'));
    for (const f of ['server.js', 'package.json', 'index.html']) fs.copyFileSync(path.join(root, f), path.join(dir, f));
    for (const f of ['lib', 'defaults', 'defaults-copy', 'defaults-posting', 'templates']) fs.cpSync(path.join(root, f), path.join(dir, f), { recursive: true });
    for (const f of ['public', 'node_modules']) fs.symlinkSync(fs.realpathSync(path.join(root, f)), path.join(dir, f), 'junction');
    const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/UPSTASH|KV_REST|REDIS|VERCEL|GROQ|FIREBASE/i.test(k)));
    port = port || await freePort();
    const proc = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...env, PORT: String(port) }, stdio: 'ignore' }), base = 'http://127.0.0.1:' + port;
    const stop = async () => {
        if (proc.exitCode === null) { const gone = new Promise(r => proc.once('exit', r)); proc.kill(); await gone; }
        for (const f of ['public', 'node_modules']) try { fs.unlinkSync(path.join(dir, f)); } catch (e) {} // 연결만 끊는다(원본 보존)
        if (!fs.existsSync(path.join(dir, 'public')) && !fs.existsSync(path.join(dir, 'node_modules'))) fs.rmSync(dir, { recursive: true, force: true });
    };
    for (let i = 0; i < 80; i++) { try { if ((await fetch(base + '/api/health')).ok) return { base, dir, stop }; } catch (e) {} await new Promise(r => setTimeout(r, 250)); }
    await stop(); throw new Error('시험 서버가 뜨지 않음');
}
module.exports = { startServer };
// node scripts/temp-server.js <포트> [저장소] — 손으로 띄울 때
if (require.main === module) startServer(path.resolve(process.argv[3] || path.join(__dirname, '..')), +process.argv[2]).then(s => { console.log(s.base); process.on('SIGINT', () => s.stop().then(() => process.exit())); });
