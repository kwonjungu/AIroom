// AI 일정 추가 시험 세트 — 프롬프트를 고칠 때마다 같은 세트로 돌려 점수를 비교한다.
// 실행: GROQ_API_KEY=... node tests/ai-schedule-eval/run.js [모델]
//  (키는 화면에 출력하지 않음. 모델 기본값은 화면과 같은 llama-3.3-70b-versatile)
// 세는 것: ① 원문에 없는 부서·시간을 지어냈는가(지어냄) ② 빈칸이 있을 때 물었는가 ③ 원문에 있는 값을 맞혔는가
const AS = require('../../public/lib/ai-schedule.js');
const cases = require('./cases.json');
const DEPTS = ['교장','교감','행정실','교무','특수','늘봄','돌봄','유치원','인성','기초학력','안전','체육','영양','보건','연구','나이스','영어','과학','도서','학운위','분교','기타'];
const model = process.argv[2] || 'llama-3.3-70b-versatile';
const key = process.env.GROQ_API_KEY;
if (!key) { console.error('GROQ_API_KEY 가 필요합니다'); process.exit(2); }
const today = new Date();
const Y = today.getFullYear();

async function ask(input) {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
        body: JSON.stringify({ model, temperature: 0.3, max_tokens: 2048,
            messages: [{ role: 'system', content: AS.buildPrompt({ today, depts: DEPTS }) }, { role: 'user', content: input }] })
    });
    const j = await r.json();
    if (!r.ok) throw new Error(JSON.stringify(j.error || j).slice(0, 200));
    return j.choices[0].message.content;
}

(async () => {
    let made = 0, askOk = 0, askNeed = 0, hit = 0, total = 0;
    for (const c of cases) {
        let reply;
        try { reply = await ask(c.input); } catch (e) { console.log(`✗ ${c.id} 호출 실패 ${e.message}`); continue; }
        const p = AS.parseReply(reply, DEPTS);
        const items = p.items || [];
        const asked = /확인이 필요|알려 주세요|알려주세요|\?/.test(p.after + p.before);
        const notes = [];
        c.expect.forEach((e, i) => {
            const got = items[i] || {};
            for (const k of Object.keys(e)) {
                const want = k === 'date' ? e.date.replace('MM', Y) : e[k];
                total++;
                if ((got[k] ?? '') === want) { hit++; continue; }
                // 기대값이 빈칸인데 값을 넣었으면 '지어냄'
                if ((want === '' || want === false) && got[k]) { made++; notes.push(`지어냄 ${k}=${got[k]}`); }
                else notes.push(`${k}: 기대 ${JSON.stringify(want)} / 받음 ${JSON.stringify(got[k] ?? null)}`);
            }
        });
        if (items.length !== c.expect.length) notes.push(`건수 ${items.length}/${c.expect.length}`);
        if (c.mustAsk) { askNeed++; if (asked) askOk++; else notes.push('묻지 않음'); }
        console.log(`${notes.length ? '△' : '✓'} ${c.id}${notes.length ? '  ' + notes.join(' | ') : ''}`);
    }
    console.log(`\n모델 ${model}\n칸 일치 ${hit}/${total}  지어냄 ${made}건  물어야 할 때 물음 ${askOk}/${askNeed}`);
})();
