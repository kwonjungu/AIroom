// 근무지외연수허가원 HTML 버전 (미리보기/프린트용)
// 레이아웃은 HWPX 달력 템플릿(permit-calendar-template.hwpx)과 동일:
// 41조 기간표 + 근무상황일람표 달력(반응형) + 합계표
const { buildFortyOnePeriods, buildCalendarWeeks, summarize, formatApplyDate } = require('./hwpx');

function escapeHtml(s){
    return String(s==null?'':s)
        .replace(/&/g,'&amp;')
        .replace(/</g,'&lt;')
        .replace(/>/g,'&gt;')
        .replace(/"/g,'&quot;')
        .replace(/'/g,'&#39;');
}

function toSummaryNumber(v){
    if (v == null || typeof v === 'object' || typeof v === 'boolean' || typeof v === 'symbol') return 0;
    const n = Number(v);
    return Number.isFinite(n) ? (n === 0 ? 0 : n) : 0;
}

function generatePermitHtml(data){
    data = data || {};
    const name = data.name || '';
    const school = data.school || '백암초등학교';
    const applyDate = data.applyDate || formatApplyDate(new Date());
    const position = data.position || '교사';
    // 서명(선택): PNG dataURL 만 받아 '(인)' 위에 겹쳐 그린다
    const sig = (typeof data.signature === 'string' && /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(data.signature)) ? data.signature : '';
    const inMark = sig
        ? `<span class="in-mark">(인)<img class="sign-img" src="${sig}" alt="서명"></span>`
        : '(인)';

    const fortyOnePeriods = Array.isArray(data.fortyOnePeriods) ? data.fortyOnePeriods : buildFortyOnePeriods(data.days);
    const summary = (data.summary && typeof data.summary === 'object') ? data.summary : summarize(data.days, data.config);
    const weeks = buildCalendarWeeks(data.days, data.config);

    const sum41 = fortyOnePeriods.reduce((s,p)=>s+toSummaryNumber(p && p.days),0);
    const totalRows = Math.max(1, fortyOnePeriods.length) + weeks.length * 2;
    const densityClass = totalRows >= 30 ? 'density-dense' : (totalRows >= 21 ? 'density-compact' : 'density-normal');

    const periodRow = (raw)=>{
        const p = raw || {};
        return `
        <tr>
            <td>${escapeHtml(p.range||'')}</td>
            <td>${p.days===''||p.days==null?'':escapeHtml(String(p.days))}</td>
            <td>${escapeHtml(p.content||'')}</td>
            <td>${escapeHtml(p.place||'')}</td>
            <td>${escapeHtml(p.note||'')}</td>
        </tr>`;
    };
    const fortyOneRows = (fortyOnePeriods.length?fortyOnePeriods:[{range:'',days:''}]).map(periodRow).join('');

    const calRows = weeks.map(w =>
        `<tr class="cal-date">${w.map(d=>`<td>${escapeHtml(d && d.dateLabel)}</td>`).join('')}</tr>`
        + `<tr class="cal-status">${w.map(d=>`<td>${escapeHtml(d && d.status)}</td>`).join('')}</tr>`
    ).join('');

    const fmtSummary = (v) => escapeHtml(toSummaryNumber(v));

    return `<!DOCTYPE html>
<html lang="ko"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>근무지 외 연수 허가원 - ${escapeHtml(name)}</title>
<style>
body{font-family:'맑은 고딕','Malgun Gothic',sans-serif;padding:30px;max-width:900px;margin:0 auto;color:#000;}
h1{text-align:center;font-size:28px;font-weight:800;margin-bottom:20px;letter-spacing:4px;}
h2{text-align:center;font-size:18px;margin-top:30px;}
.intro{line-height:1.8;margin:20px 0;}
table{width:100%;border-collapse:collapse;margin:16px 0;}
th,td{border:1px solid #333;padding:8px;text-align:center;font-size:13px;}
th{background:#d6d6d6;font-weight:700;}
.period-table{table-layout:fixed;word-break:keep-all;overflow-wrap:break-word;}
.subtotal td{background:#f0f0f0;font-weight:700;}
.summary th{background:#e0eed1;}
.summary th,.summary td{white-space:nowrap;}
.calendar{table-layout:fixed;}
.calendar th{background:#e8eaed;}
.calendar th:first-child,.calendar td:first-child,
.calendar th:last-child,.calendar td:last-child{background:#f3f3f3;}
.calendar th:first-child,.calendar th:last-child{background:#d6d6d6;}
.cal-date td{font-weight:700;padding:4px 2px;background:#fafafa;}
.cal-status td{height:34px;padding:4px 2px;font-size:12px;}
.signature{text-align:center;margin-top:40px;line-height:2;}
.signature .date{font-size:16px;}
.signature .name{font-size:16px;margin:8px 0;}
.signature .dest{font-size:18px;font-weight:700;margin-top:20px;}
.in-mark{position:relative;display:inline-block;}
.in-mark .sign-img{position:absolute;left:50%;top:50%;height:2.6em;max-width:6.5em;object-fit:contain;transform:translate(-50%,-50%);pointer-events:none;}
@media (max-width:600px){ body{padding:12px;} th,td{padding:4px 2px;font-size:11px;} .cal-status td{font-size:10px;} }
@page { size: A4 portrait; margin: 11mm 18mm; }
@media print {
 body { padding: 0; max-width: none; font-size: 10pt; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
 h1 { font-size: 20pt; margin: 0 0 8px; }
 h2 { font-size: 13pt; margin: 10px 0 5px; break-after: avoid; }
 .intro { line-height: 1.45; margin: 6px 0 8px; font-size: 10pt; }
 table { margin: 6px 0; }
 th,td { font-size: 9.5pt; padding: 3.5px 3px; line-height: 1.25; }
 tr { break-inside: avoid; }
 .cal-date td { padding: 2px 2px; font-size: 9pt; }
 .cal-status td { height: 20px; padding: 2px 2px; font-size: 9pt; }
 .signature { margin-top: 14px; line-height: 1.5; break-inside: avoid; }
 .signature .date,.signature .name { font-size: 11pt; margin: 4px 0; }
 .signature .dest { font-size: 13pt; margin-top: 8px; }
 .print-controls { display: none; }

 body.density-compact h1 { font-size: 19pt; margin: 0 0 6px; }
 body.density-compact .intro { line-height: 1.35; margin: 4px 0 6px; font-size: 9.5pt; }
 body.density-compact h2 { font-size: 12.5pt; margin: 6px 0 3px; }
 body.density-compact table { margin: 5px 0; }
 body.density-compact th, body.density-compact td { font-size: 9pt; padding: 2.5px 2px; line-height: 1.2; }
 body.density-compact .cal-date td { padding: 1px 2px; font-size: 9pt; }
 body.density-compact .cal-status td { height: 16px; padding: 1px 2px; font-size: 9pt; }
 body.density-compact .signature { margin-top: 8px; line-height: 1.35; }
 body.density-compact .signature .date, body.density-compact .signature .name { font-size: 10.5pt; margin: 3px 0; }
 body.density-compact .signature .dest { font-size: 12.5pt; margin-top: 6px; }

 body.density-dense h1 { font-size: 17pt; margin: 0 0 3px; }
 body.density-dense .intro { line-height: 1.25; margin: 2px 0 4px; font-size: 9pt; }
 body.density-dense h2 { font-size: 11.5pt; margin: 4px 0 2px; }
 body.density-dense table { margin: 3px 0; }
 body.density-dense th, body.density-dense td { font-size: 9pt; padding: 1px 2px; line-height: 1.15; }
 body.density-dense .cal-date td { padding: 0.5px 2px; font-size: 9pt; line-height: 1.1; }
 body.density-dense .cal-status td { height: 12.5px; padding: 0.5px 2px; font-size: 9pt; line-height: 1.1; }
 body.density-dense .signature { margin-top: 5px; line-height: 1.25; }
 body.density-dense .signature .date, body.density-dense .signature .name { font-size: 10pt; margin: 2px 0; }
 body.density-dense .signature .dest { font-size: 11.5pt; margin-top: 4px; }
}
</style></head><body class="${densityClass}">
<h1>근무지 외 연수 허가원</h1>
<div class="intro">교육공무원법 제41조 및 공무원 복무규정 등의 법규에 의거 다음과 같이 연수원을 제출하오니 허가하여 주시기 바랍니다.</div>
<table class="period-table">
<colgroup><col style="width:24%"><col style="width:8%"><col style="width:28%"><col style="width:21%"><col style="width:19%"></colgroup>
<thead><tr><th>연수기간 (41조연수)</th><th>일수</th><th>연수 내용</th><th>연수 장소</th><th>비고(연락처)</th></tr></thead>
<tbody>${fortyOneRows}<tr class="subtotal"><td>계</td><td>${escapeHtml(sum41)}</td><td colspan="3"></td></tr></tbody>
</table>

<h2>휴가중 교원 근무상황일람표</h2>
<table class="calendar">
<thead><tr><th>일</th><th>월</th><th>화</th><th>수</th><th>목</th><th>금</th><th>토</th></tr></thead>
<tbody>${calRows||'<tr><td colspan="7">방학 기간이 설정되지 않았습니다.</td></tr>'}</tbody>
</table>

<table class="summary">
<thead><tr><th>근무</th><th>출장</th><th>출장연수</th><th>41조연수</th><th>연가</th><th>기타</th><th>근무/41조</th><th>토·일·공휴일</th><th>합계</th></tr></thead>
<tbody><tr>
<td>(${fmtSummary(summary.work)})일</td>
<td>(${fmtSummary(summary.business)})일</td>
<td>(${fmtSummary(summary.businessTraining)})일</td>
<td>(${fmtSummary(summary.fortyOne)})일</td>
<td>(${fmtSummary(summary.leave)})일</td>
<td>(${fmtSummary(summary.other)})일</td>
<td>(${fmtSummary(summary.workForty)})일</td>
<td>(${fmtSummary(summary.weekendHoliday)})일</td>
<td>(${fmtSummary(summary.total)})일</td>
</tr></tbody>
</table>

<div class="signature">
    <div class="date">${escapeHtml(applyDate)}</div>
    <div class="name">직 ${escapeHtml(position)}  성명 ${escapeHtml(name)} ${inMark}</div>
    <div class="dest">${escapeHtml(school)}장 귀하</div>
</div>
<div class="print-controls" style="text-align:center;margin-top:20px;">
    <button onclick="window.print()" style="padding:10px 20px;font-size:14px;cursor:pointer;">🖨️ 인쇄</button>
</div>
</body></html>`;
}

module.exports = { generatePermitHtml };
