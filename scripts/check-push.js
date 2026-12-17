// pre-push: 표준입력 "<local ref> <local sha> <remote ref> <remote sha>" 를 읽어 보호 브랜치로 가는 SHA 를 허가서와 대조한다.
const fs = require('fs'), path = require('path'), os = require('os');
const DIR = process.env.AIROOM_GATE_DIR || path.join(os.homedir(), 'work', 'AIroom-gate');
const PROTECTED = ['refs/heads/main', 'refs/heads/claude/school-admin-portal-APgza'];
const load = f => { try { return JSON.parse(fs.readFileSync(path.join(DIR, f), 'utf8')); } catch (e) { return null; } };
function check(lines, approval, gate) {
    const bad = [];
    for (const l of lines) {
        const [, sha, ref] = l.trim().split(/\s+/); if (!PROTECTED.includes(ref)) continue;
        if (/^0+$/.test(sha)) { bad.push(ref + ' 삭제는 막습니다.'); continue; }
        if (!approval || approval.sha !== sha) { bad.push(`${ref} ← ${sha.slice(0, 7)} : 아스트라 허가가 없는 커밋입니다.`); continue; }
        if (approval.emergency === true && approval.reason) continue; // 로그인 불능·데이터 손상·보안 사고만, 사유 필수
        if (!approval.passes || approval.passes < 2) bad.push('독립 감사 2회 연속 통과 기록이 없습니다.');
        if (!gate || gate.sha !== sha || gate.ok !== true) bad.push('이 커밋의 검사(npm run gate) 통과 기록이 없습니다.');
    }
    return bad;
}
module.exports = { check };
if (require.main === module) {
    const bad = check(fs.readFileSync(0, 'utf8').split('\n').filter(Boolean), load('approval.json'), load('gate.json'));
    if (bad.length) { console.error('\n[푸시 막음]\n- ' + bad.join('\n- ') + '\n'); process.exit(1); }
}
