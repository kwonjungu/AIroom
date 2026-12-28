// 방학중 근무 반반(오전/오후) 값 집계·표기
const test = require('node:test');
const assert = require('node:assert');
const hwpx = require('../lib/hwpx');

test('반반: 기존 조합은 근무/41조 칸, 나머지는 0.5일씩', () => {
    const s = hwpx.summarize({
        '2027-01-04': '오전근무/오후41조',
        '2027-01-05': '오전출장/오후41조',
        '2027-01-06': '오전출장/오후근무',
        '2027-01-07': '오전41조/오후연가',
    });
    assert.strictEqual(s.workForty, 2);
    assert.strictEqual(s.business, 0.5);
    assert.strictEqual(s.work, 0.5);
    assert.strictEqual(s.fortyOne, 0.5);
    assert.strictEqual(s.leave, 0.5);
    assert.strictEqual(s.total, 4);
});

test('반반: 허가원 달력 표기', () => {
    const w = hwpx.buildCalendarWeeks({ '2027-01-05': '오전출장연수/오후근무', '2027-01-06': '오전근무/오후41조' }, null);
    const labels = w.flat().map(c => c.status).filter(Boolean);
    assert.deepStrictEqual(labels, ['출연/근무', '근무/41조']);
});

test('근무·출장과 41조 혼합은 오전·오후 순서와 표기 길이에 관계없이 전용 칸', () => {
    for (const work of ['근무', '출장']) {
        for (const training of ['41조', '41조연수']) {
            for (const [am, pm] of [[work, training], [training, work]]) {
                const s = hwpx.summarize({ '2027-01-04': `오전${am}/오후${pm}` });
                assert.strictEqual(s.workForty, 1);
                assert.strictEqual(s.fortyOne, 0);
                assert.strictEqual(s.work + s.business, 0);
                assert.strictEqual(s.total, 1);
            }
        }
    }
});

test('서명: PNG를 넣으면 BinData·content.hpf·본문 그림이 함께 들어가고, 잘못된 값은 무시', async () => {
    const JSZip = require('jszip');
    // 1x1 투명 PNG
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const base = { name: '가상교사', position: '교사', days: { '2027-01-04': '근무' }, config: { startDate: '2027-01-04', endDate: '2027-01-08', holidays: [] } };
    const z = await JSZip.loadAsync(await hwpx.generatePermit({ ...base, signature: png }));
    assert.ok(z.file('BinData/sign1.png'));
    assert.match(await z.file('Contents/content.hpf').async('string'), /<opf:item id="sign1" href="BinData\/sign1.png"[^>]*isEmbeded="1"/);
    assert.match(await z.file('Contents/section0.xml').async('string'), /<hc:img binaryItemIDRef="sign1"/);
    const z2 = await JSZip.loadAsync(await hwpx.generatePermit({ ...base, signature: 'data:text/html;base64,PHNjcmlwdD4=' }));
    assert.ok(!z2.file('BinData/sign1.png'));
    assert.doesNotMatch(await z2.file('Contents/section0.xml').async('string'), /hp:pic/);
});

test('허가원 HTML/DOCX: 합계 숫자 정규화 및 동적 값 HTML 이스케이프', async () => {
    const JSZip = require('jszip');
    const { generatePermitHtml } = require('../lib/html-permit');
    const { generatePermitDocx } = require('../lib/docx-permit');

    const html = generatePermitHtml({
        name: '<b>홍길동</b>',
        school: '<script>백암초</script>',
        position: '<i>교사</i>',
        applyDate: '2027년 1월 4일<br>',
        days: { '2027-01-04': '<img src=x onerror=alert(2)>' },
        config: { startDate: '2027-01-04', endDate: '2027-01-05', holidays: [] },
        summary: {
            work: '<b>x</b>',
            business: '<img src=x onerror=alert(1)>',
            leave: 2.5,
            fortyOne: '0.5',
            other: { bad: 1 },
            total: Infinity,
        },
        fortyOnePeriods: [{
            range: '1.4 ~ 1.5<hr>',
            days: '2<b>',
            content: '<script>1</script>',
            place: '<svg onload=alert(1)>',
            note: '"연락처" & <tag>',
        }],
    });

    assert.ok(!html.includes('<b>x</b>'));
    assert.ok(!html.includes('<img src=x'));
    assert.ok(!html.includes('<script>1'));
    assert.ok(!html.includes('<svg onload='));
    assert.ok(!html.includes('<b>홍길동</b>'));
    assert.ok(!html.includes('<script>백암초</script>'));
    assert.ok(html.includes('&lt;script&gt;1&lt;/script&gt;'));
    assert.ok(html.includes('<td>(2.5)일</td>'));
    assert.ok(html.includes('<td>(0.5)일</td>'));
    assert.ok(html.includes('<td>(0)일</td>'));

    const docxBuf = await generatePermitDocx({
        name: '홍길동',
        days: { '2027-01-04': '근무' },
        config: { startDate: '2027-01-04', endDate: '2027-01-05', holidays: [] },
        summary: {
            work: '<b>x</b>',
            business: NaN,
            other: { bad: 1 },
            leave: 2.5,
            total: Infinity,
        },
    });
    const docxZip = await JSZip.loadAsync(docxBuf);
    const docXml = await docxZip.file('word/document.xml').async('string');
    assert.ok(docXml.includes('(2.5)일'));
    assert.ok(!docXml.includes('NaN'));
    assert.ok(!docXml.includes('[object Object]'));
    assert.ok(!docXml.includes('Infinity'));
    assert.ok(!docXml.includes('<b>x</b>'));
});

test('41조 기간표: 반나절 41조도 0.5일 행으로 들어가 계가 합계표 41조연수와 같다', () => {
    const days = {
        '2027-01-04': '41조연수', '2027-01-05': '41조연수',
        '2027-01-06': '오전41조/오후연가',   // 기간표 1.6(오전) 0.5
        '2027-01-07': '오전출장/오후41조',   // 근무/41조 칸 — 기간표에 넣지 않음
        '2027-01-08': '오전기타/오후41조',   // 기간표 1.8(오후) 0.5
    };
    const rows = hwpx.buildFortyOnePeriods(days);
    assert.deepStrictEqual(rows.map(r => `${r.range}:${r.days}`), ['1.4 ~ 1.5:2', '1.6(오전):0.5', '1.8(오후):0.5']);
    const sum = rows.reduce((s, r) => s + r.days, 0);
    assert.strictEqual(sum, hwpx.summarize(days).fortyOne);
});

test('41조 기간표: 연달아 같은 반나절은 한 줄로 묶는다', () => {
    const days = { '2027-01-04': '오전41조/오후연가', '2027-01-05': '오전41조/오후기타', '2027-01-06': '오전연가/오후41조' };
    assert.deepStrictEqual(hwpx.buildFortyOnePeriods(days).map(r => `${r.range}:${r.days}`), ['1.4 ~ 1.5(오전):1', '1.6(오후):0.5']);
});

test('#3-1 오전·오후가 같은 반반 값은 합계·기간표·달력 모두 종일 값과 똑같이 취급', () => {
    assert.strictEqual(hwpx.normalizeDayValue('오전41조/오후41조'), '41조연수');
    assert.strictEqual(hwpx.normalizeDayValue('오전41조연수/오후41조'), '41조연수');
    assert.strictEqual(hwpx.normalizeDayValue('오전41조/오후41조연수'), '41조연수');
    assert.strictEqual(hwpx.normalizeDayValue('오전41조연수/오후41조연수'), '41조연수');
    assert.strictEqual(hwpx.normalizeDayValue('오전근무/오후근무'), '근무');
    assert.strictEqual(hwpx.normalizeDayValue('오전출장연수/오후출장연수'), '출장연수');

    const cfg = { startDate: '2027-01-04', endDate: '2027-01-08', holidays: [] };
    const halfSameDays = {
        '2027-01-04': '오전41조/오후41조',
        '2027-01-05': '오전41조연수/오후41조',
        '2027-01-06': '41조연수',
        '2027-01-07': '오전근무/오후근무',
        '2027-01-08': '근무',
    };
    const fullDays = {
        '2027-01-04': '41조연수',
        '2027-01-05': '41조연수',
        '2027-01-06': '41조연수',
        '2027-01-07': '근무',
        '2027-01-08': '근무',
    };

    assert.deepStrictEqual(hwpx.summarize(halfSameDays, cfg), hwpx.summarize(fullDays, cfg));
    assert.deepStrictEqual(hwpx.buildFortyOnePeriods(halfSameDays), hwpx.buildFortyOnePeriods(fullDays));
    assert.deepStrictEqual(hwpx.buildFortyOnePeriods(halfSameDays).map(r => `${r.range}:${r.days}`), ['1.4 ~ 1.6:3']);
    assert.deepStrictEqual(hwpx.buildPeriods(halfSameDays, '근무'), hwpx.buildPeriods(fullDays, '근무'));
    assert.deepStrictEqual(hwpx.buildCalendarWeeks(halfSameDays, cfg), hwpx.buildCalendarWeeks(fullDays, cfg));
});

test('#3-2 Object.prototype 키 문자열(toString·constructor 등)이 들어와도 합계·달력이 오염되지 않음', () => {
    const cfg = { startDate: '2027-01-04', endDate: '2027-01-08', holidays: [] };
    const protoDays = {
        '2027-01-04': 'toString',
        '2027-01-05': 'constructor',
        '2027-01-06': 'valueOf',
        '2027-01-07': '오전toString/오후constructor',
        '2027-01-08': '오전hasOwnProperty/오후hasOwnProperty',
    };

    const s = hwpx.summarize(protoDays, cfg);
    assert.deepStrictEqual(Object.keys(s), [
        'work', 'business', 'businessTraining', 'fortyOne',
        'leave', 'other', 'workForty', 'weekendHoliday', 'total',
    ]);
    assert.strictEqual(s.total, 0);
    for (const v of Object.values(s)) assert.strictEqual(v, 0);

    const cells = hwpx.buildCalendarWeeks(protoDays, cfg).flat().filter(c => c.iso >= '2027-01-04' && c.iso <= '2027-01-08');
    assert.deepStrictEqual(cells.map(c => c.status), [
        'toString',
        'constructor',
        'valueOf',
        'toString/constructor',
        'hasOwnProperty',
    ]);
    for (const c of cells) assert.doesNotMatch(c.status, /function|\[native code\]/);
    assert.deepStrictEqual(hwpx.buildFortyOnePeriods(protoDays), []);
});

test('#3-3 xmlEscape가 XML 1.0 비허용 제어문자를 제거하고 서명 배치 속성은 유지됨', async () => {
    const JSZip = require('jszip');
    const raw = '가\x00나\x08다\x0B라\x0C마\x0E바\x1F사\t아\n자\r차&<>"';
    assert.strictEqual(hwpx.xmlEscape(raw), '가나다라마바사\t아\n자\r차&amp;&lt;&gt;&quot;');

    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
    const buf = await hwpx.generatePermit({
        name: '홍\x00길\x07동',
        school: '백암\x0B초등\x1F학교',
        position: '교사',
        applyDate: '2027년  1월  4일\x0C',
        days: { '2027-01-04': '근\x01무', '2027-01-05': '\x00\x1F' },
        config: { startDate: '2027-01-04', endDate: '2027-01-05', holidays: [] },
        signature: png,
    });
    const z = await JSZip.loadAsync(buf);
    const sectionXml = await z.file('Contents/section0.xml').async('string');
    assert.doesNotMatch(sectionXml, /[\x00-\x08\x0B\x0C\x0E-\x1F]/);
    assert.match(sectionXml, /성명  홍길동/);
    assert.match(sectionXml, /백암초등학교/);
    assert.match(sectionXml, /<hp:pos [^>]*vertAlign="CENTER" horzAlign="LEFT" vertOffset="0" horzOffset="\d+"\/>/);
});

test('병가·장기재직휴가는 기타, 국외여행(41조)는 41조연수로 집계', () => {
    const days = {
        '2027-01-04': '병가', '2027-01-05': '장기재직휴가',
        '2027-01-06': '41조연수', '2027-01-07': '국외여행(41조)', '2027-01-08': '국외여행(41조)',
        '2027-01-11': '오전근무/오후국외여행(41조)',
        '2027-01-12': '오전41조/오후국외여행(41조)',
        '2027-01-13': '오전병가/오후장기재직휴가',
        '2027-01-14': '오전국외여행(41조)/오후연가',
    };
    const s = hwpx.summarize(days);
    assert.deepStrictEqual([s.other, s.fortyOne, s.workForty, s.leave, s.work, s.total], [3, 4.5, 1, 0.5, 0, 9]);
    const rows = hwpx.buildFortyOnePeriods(days);
    assert.deepStrictEqual(rows.map(r => `${r.range}:${r.days}`),
        ['1.6:1', '1.7 ~ 1.8:2', '1.12(오전):0.5', '1.12(오후):0.5', '1.14(오전):0.5']);
    assert.strictEqual(rows.reduce((a, r) => a + r.days, 0), s.fortyOne);
    const labels = hwpx.buildCalendarWeeks(days, null).flat().map(c => c.status).filter(Boolean);
    assert.deepStrictEqual(labels, ['병가', '장기재직', '제41조', '국외(41조)', '국외(41조)', '근무/국외', '41조/국외', '병가/장기', '국외/연가']);
});

test('공가·특별휴가는 기타로 집계', () => {
    const days = {
        '2027-01-04': '공가', '2027-01-05': '특별휴가',
        '2027-01-06': '오전공가/오후특별휴가', '2027-01-07': '오전근무/오후공가',
        '2027-01-08': '오전특별휴가/오후41조',
    };
    const s = hwpx.summarize(days);
    assert.deepStrictEqual([s.other, s.work, s.fortyOne, s.total], [4, 0.5, 0.5, 5]);
    const labels = hwpx.buildCalendarWeeks(days, null).flat().map(c => c.status).filter(Boolean);
    assert.deepStrictEqual(labels, ['공가', '특별휴가', '공가/특휴', '근무/공가', '특휴/41조']);
});
