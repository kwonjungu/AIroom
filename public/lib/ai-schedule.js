// AI 일정 추가 — 프롬프트·응답 해석·검사 규칙의 단일 기준 (2026-12)
// 브라우저는 window.AiSchedule, Node(시험 세트 tests/ai-schedule-eval)는 require() 로 같은 파일을 쓴다.
// 원칙: 출력은 앱 데이터 칸 그대로 / 모르는 칸은 비우고 묻기 / 프롬프트를 어겨도 코드가 걸러냄 /
//       목록·날짜는 코드가 넣음 / 등록 동의는 AI 가 아니라 버튼·코드가 판단.
(function (global) {
    'use strict';
    var HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;
    var WEEK = '일월화수목금토';

    function pad(n) { return (n < 10 ? '0' : '') + n; }
    function koDate(d) { return d.getFullYear() + '년 ' + (d.getMonth() + 1) + '월 ' + d.getDate() + '일 ' + WEEK[d.getDay()] + '요일'; }

    // depts: 앱의 부서 목록(SCH_DEPTS). today: Date
    function buildPrompt(opts) {
        var today = opts.today || new Date();
        var year = today.getFullYear();
        var depts = (opts.depts || []).filter(function (d) { return d !== '기타'; });
        return [
            '당신은 한국 초등학교 학교 일정 정리 도우미입니다. 하는 일은 하나: 사용자가 준 텍스트·PDF·캡처 내용에서 학교 일정을 뽑아 학교 일정표 칸에 맞춰 정리하고, 모르는 칸을 묻는 것.',
            '오늘: ' + koDate(today) + ' (' + year + '-' + pad(today.getMonth() + 1) + '-' + pad(today.getDate()) + ')',
            '',
            '■ 가장 중요한 규칙 — 모르는 것은 지어내지 말고 비워 두고 묻는다',
            '- 원문에서 확인되지 않는 dept 는 "" (추측해서 부서를 넣지 말 것)',
            '- 원문에 시각이 없으면 startTime·endTime 은 "", allDay 는 false. 원문이 \'종일\'·\'하루 종일\'·여러 날 행사처럼 분명할 때만 allDay:true',
            '- 날짜가 분명하지 않은 일정(\'다음 주 중\', \'추후 안내\')은 목록에 넣지 말고 질문으로 돌린다',
            '- 빈칸이 하나라도 있으면 JSON 뒤에 "확인이 필요합니다:" 로 시작해 번호를 붙여 일정마다 무엇이 비었는지 묻는다',
            '  예) 1. 3/14 학부모 상담주간 — 부서와 시간을 알려 주세요(하루 종일이면 \'종일\').',
            '- 사용자가 답하면 그 값을 채운 전체 목록을 다시 출력한다',
            '',
            '■ 일정표 칸',
            '- date: "YYYY-MM-DD". 원문에 연도가 없으면 오늘 이후 가장 가까운 그 날짜로 잡는다(오늘보다 두 달 넘게 지난 월·일이면 ' + (year + 1) + '년). 예: 오늘이 12월이고 원문이 "3월 14일"이면 ' + (year + 1) + '-03-14',
            '- dept: 다음 중 하나 또는 "": ' + depts.join(', ') + ', 기타 (원문에 부서가 드러나지만 목록에 없으면 "기타")',
            '- title: 행사명만 짧게. 부서·날짜·시간은 넣지 않는다. 예: "본교 내빈방문(8명)"',
            '- startTime / endTime: "HH:MM" 24시간. 끝 시각을 모르면 endTime ""',
            '- allDay: true/false',
            '- detail: 대상·장소·준비물 등. 없으면 ""',
            '- manager: 담당자. 원문에 없으면 ""',
            '',
            '■ 출력 형식',
            '한 줄 안내(예: "다음 일정을 정리했습니다.") 다음에:',
            '===일정===',
            '[{"date":"' + year + '-03-14","dept":"교무","title":"본교 내빈방문(8명)","startTime":"09:00","endTime":"10:40","allDay":false,"detail":"","manager":""}]',
            '===끝===',
            '그 뒤에 필요하면 "확인이 필요합니다:" 질문.',
            '- 이모지 금지. 등록 여부는 판단하지 않는다(화면의 등록 버튼이 한다).',
            '- 일정이 하나도 없으면 JSON 없이 무엇이 필요한지만 짧게 묻는다.'
        ].join('\n');
    }

    // '9:00' → '09:00', '09:00:00' → '09:00'. 알아볼 수 없으면 ''
    function fixTime(t) {
        var m = String(t || '').trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
        if (!m) return '';
        var v = pad(+m[1]) + ':' + m[2];
        return HHMM.test(v) ? v : '';
    }

    function splitDept(text, depts) {
        var m = String(text || '').match(/^\s*\[([^\]]+)\]\s*(.*)$/);
        if (m && depts.indexOf(m[1].trim()) >= 0) return { dept: m[1].trim(), body: m[2] };
        return { dept: '', body: String(text || '') };
    }

    // AI 가 준 한 건을 일정표 칸으로. 규칙 위반은 여기서 걸러 빈칸으로 만든다.
    function normalizeItem(it, depts) {
        if (!it || typeof it !== 'object') return null;
        var date = /^\d{4}-\d{2}-\d{2}$/.test(String(it.date || '')) ? String(it.date) : '';
        if (date) { var p = date.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]); if (d.getMonth() !== +p[1] - 1 || d.getDate() !== +p[2]) date = ''; }
        var sp = splitDept(it.text || '', depts);
        var dept = String(it.dept || sp.dept || '').replace(/[\[\]]/g, '').trim();
        if (dept && depts.indexOf(dept) < 0) { var cut = dept.replace(/(부|과|팀|업무|담당)$/, ''); dept = depts.indexOf(cut) >= 0 ? cut : ''; }
        var title = String(it.title || sp.body || '').replace(/^\s*\[[^\]]*\]\s*/, '')
            .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{FE0F}]/gu, '').trim();
        if (!title) return null;
        var allDay = it.allDay === true || it.allDay === 'true';
        var st = fixTime(it.startTime), et = fixTime(it.endTime);
        var startTime = !allDay && st ? st : '';
        var endTime = startTime && et && et > startTime ? et : '';
        return { date: date, dept: dept, title: title, allDay: allDay, startTime: startTime, endTime: endTime,
            detail: String(it.detail || '').trim(), manager: String(it.manager || '').trim() };
    }

    function missing(it) {
        var m = [];
        if (!it.date) m.push('날짜');
        if (!it.dept) m.push('부서');
        if (!it.allDay && !it.startTime) m.push('시간');
        return m;
    }

    // 응답 → {before, items|null, after, parseError}
    function parseReply(text, depts) {
        var s = String(text || '');
        var m = s.match(/===일정===([\s\S]*?)===끝===/);
        if (!m) return { before: s.trim(), items: null, after: '', parseError: false };
        var before = s.split('===일정===')[0].trim();
        var after = (s.split('===끝===')[1] || '').trim();
        try {
            var raw = JSON.parse(m[1].trim().replace(/^```(?:json)?|```$/g, '').trim());
            if (!Array.isArray(raw)) raw = [raw];
            var items = raw.map(function (x) { return normalizeItem(x, depts); }).filter(Boolean);
            return { before: before, items: items, after: after, parseError: false };
        } catch (e) {
            return { before: before, items: null, after: after, parseError: true };
        }
    }

    // 사용자가 채팅으로 등록에 동의했는지 — AI 에 묻지 않고 코드가 판단
    function isRegisterIntent(text) {
        var t = String(text || '').replace(/\s/g, '');
        if (t.length > 15) return false;
        return /^(네|넵|예|응|ㅇㅇ|좋아요?|확인|등록|등록해?줘?|등록해주세요|등록할게요|그대로등록|이대로등록)[.!~]*$/.test(t);
    }

    // 오늘보다 두 달 넘게 지난 날짜인가(연도를 잘못 잡았을 가능성)
    function isLongPast(date, today) {
        if (!date) return false;
        var p = date.split('-'), d = new Date(+p[0], +p[1] - 1, +p[2]);
        var t = today || new Date(); t = new Date(t.getFullYear(), t.getMonth(), t.getDate());
        return (t - d) / 86400000 > 60;
    }
    // 한 해 뒤로 옮긴 날짜
    function nextYear(date) { var p = date.split('-'); return (+p[0] + 1) + '-' + p[1] + '-' + p[2]; }

    var api = { isLongPast: isLongPast, nextYear: nextYear, buildPrompt: buildPrompt, normalizeItem: normalizeItem, missing: missing, parseReply: parseReply,
        isRegisterIntent: isRegisterIntent, HHMM: HHMM, pad: pad };
    global.AiSchedule = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
