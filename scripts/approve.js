// 아스트라 감사 2회 결과로 푸시 허가서를 만든다 — node scripts/approve.js <감사1.md> <감사2.md>
// 감사문에는 "커밋: <전체 SHA>" 와 "판정: 통과" 줄이 있어야 한다. 하나라도 다르면 만들지 않는다.
const fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto'), { spawnSync } = require('child_process');
const DIR = process.env.AIROOM_GATE_DIR || path.join(os.homedir(), 'work', 'AIroom-gate');
function judge(texts, sha, gate) {
    const bad = [];
    if (texts.length !== 2) bad.push('감사 결과는 두 개여야 합니다.');
    if (new Set(texts.map(t => crypto.createHash('sha256').update(t).digest('hex'))).size !== texts.length) bad.push('두 감사 결과가 같은 글입니다.');
    texts.forEach((t, i) => {
        const field = n => [...t.matchAll(new RegExp('^[ \\t*#>-]*' + n + '[ \\t*]*:[ \\t*`]*([^\\s*`]+)[ \\t*`.]*$', 'gm'))].map(m => m[1]), c = field('커밋'), v = field('판정');
        if (c.length !== 1 || c[0] !== sha) bad.push(`감사 ${i + 1}: 커밋이 다릅니다.`);
        if (v.length !== 1 || v[0] !== '통과') bad.push(`감사 ${i + 1}: 통과 판정이 아닙니다.`);
    });
    if (!gate || gate.sha !== sha || gate.ok !== true) bad.push('이 커밋의 npm run gate 통과 기록이 없습니다.');
    return bad;
}
module.exports = { judge };
if (require.main === module) {
    const sha = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: path.join(__dirname, '..'), encoding: 'utf8' }).stdout.trim(), files = process.argv.slice(2);
    let gate = null; try { gate = JSON.parse(fs.readFileSync(path.join(DIR, 'gate.json'), 'utf8')); } catch (e) {}
    const bad = judge(files.map(f => fs.readFileSync(f, 'utf8')), sha, gate);
    if (bad.length) { console.error('허가서를 만들지 않았습니다.\n- ' + bad.join('\n- ')); process.exit(1); }
    fs.writeFileSync(path.join(DIR, 'approval.json'), JSON.stringify({ sha, passes: 2, by: 'gpt-6.3-astra', audits: files.map(f => path.resolve(f)), at: new Date().toISOString() }, null, 2));
    console.log('허가서 작성: ' + sha.slice(0, 7));
}
