// HWPX 문서 생성 엔진 (근무지외연수허가원용)
// 핵심: ZIP-level XML 치환 + <hp:tr> 행 복제/삭제 + mimetype STORED 보존
// 템플릿: AIroom/templates/permit-calendar-template.hwpx (조성균 교감 샘플 기반)
//   구조: 41조 기간표(4x5) + 근무상황일람표 달력(9x7) + 합계표(2x9) + 서명(2x1)
// 구 템플릿(permit-template.hwpx, 기간표만)은 fillMainTable과 함께 남겨둠 (레거시)

const JSZip = require('jszip');
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const TEMPLATES_DIR = path.join(__dirname, '..', 'templates');
const _cache = new Map();

function loadTemplate(name) {
    if (!_cache.has(name)) {
        _cache.set(name, fs.readFileSync(path.join(TEMPLATES_DIR, name)));
    }
    return _cache.get(name);
}

function hasOwn(obj, key) {
    return obj != null && Object.prototype.hasOwnProperty.call(obj, key);
}

function xmlEscape(text) {
    return String(text == null ? '' : text)
        .replace(/[\x00-\x08\x0B\x0C\x0E-\x1F]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;');
}

// XML 문자열 안에서 N번째 <hp:t>...</hp:t>의 내부 텍스트를 교체
function rewriteNthText(xml, n, newValue) {
    let i = 0;
    return xml.replace(/<hp:t>([^<]*)<\/hp:t>/g, (match) => {
        if (i++ === n) return `<hp:t>${xmlEscape(newValue)}</hp:t>`;
        return match;
    });
}

// XML 내 <hp:tr>...</hp:tr> 블록 모두 추출 (순서대로 반환)
function extractRowBlocks(tableInner) {
    const rows = [];
    let idx = 0;
    while (true) {
        const s = tableInner.indexOf('<hp:tr>', idx);
        if (s === -1) break;
        const e = tableInner.indexOf('</hp:tr>', s) + '</hp:tr>'.length;
        rows.push(tableInner.slice(s, e));
        idx = e;
    }
    return rows;
}

// 테이블 블록 내부 구조를 보존하면서 행만 교체.
// <hp:tbl OPEN><preamble(hp:sz/hp:pos/hp:outMargin/hp:inMargin)><hp:tr>...</hp:tr>...<hp:tr>...</hp:tr></hp:tbl>
// preamble을 떼어내고, 행만 교체한 뒤 preamble + 새 rows 재조립.
function splitTableParts(sectionXml, tblOpenRe) {
    const openMatch = sectionXml.match(tblOpenRe);
    if (!openMatch) return null;
    const tblStart = openMatch.index;
    const tblOpenEnd = tblStart + openMatch[0].length;
    const tblCloseIdx = sectionXml.indexOf('</hp:tbl>', tblOpenEnd);
    if (tblCloseIdx === -1) return null;
    const tblEnd = tblCloseIdx + '</hp:tbl>'.length;
    const tableInner = sectionXml.slice(tblOpenEnd, tblCloseIdx);
    const firstTrIdx = tableInner.indexOf('<hp:tr>');
    if (firstTrIdx === -1) return null;
    const preamble = tableInner.slice(0, firstTrIdx);
    const rowsBlock = tableInner.slice(firstTrIdx);
    const rows = extractRowBlocks(rowsBlock);
    return {
        before: sectionXml.slice(0, tblStart),
        openTag: openMatch[0],
        preamble,
        rows,
        afterClose: sectionXml.slice(tblEnd),
    };
}

// 행 XML에 대해 모든 <hp:cellAddr ... rowAddr="N"/>의 rowAddr를 newRowIdx로 재지정
// HWPX 레이아웃 엔진은 cellAddr의 (colAddr, rowAddr) 쌍이 테이블 내 유일해야 정상 동작.
// 같은 row template을 복제해서 삽입할 때 rowAddr 중복이 발생하므로 반드시 갱신.
function setRowAddr(rowXml, newRowIdx) {
    return rowXml.replace(/rowAddr="\d+"/g, `rowAddr="${newRowIdx}"`);
}

// 메인 기간표 동적 재구성: 41조·근무 기간 수에 맞게 행 추가/제거
// 템플릿 기본 구조(rowCnt=12): H1(0) / 41조 data(1..4) / 소계1(5) / H2(6) / 근무 data(7..10) / 소계2(11)
const MAX_41JO_PERIODS = 60; // 달력 상한 12주 = 평일 최대 60일 — 반나절이 날마다 바뀌어도 한 줄씩이면 넘지 않음
const MAX_WORK_PERIODS = 30;

function fillMainTable(sectionXml, fortyOnePeriods, workPeriods) {
    const parts = splitTableParts(sectionXml, /<hp:tbl\b[^>]*?rowCnt="12"[^>]*?>/);
    if (!parts || parts.rows.length !== 12) return sectionXml;

    if (fortyOnePeriods.length > MAX_41JO_PERIODS || workPeriods.length > MAX_WORK_PERIODS) {
        throw new Error('기간 수가 지나치게 많습니다.');
    }

    const header1 = parts.rows[0];
    const data41Template = parts.rows[1];
    const subtotal1Template = parts.rows[5];
    const header2 = parts.rows[6];
    const dataWorkTemplate = parts.rows[7];
    const subtotal2Template = parts.rows[11];

    const sum41 = fortyOnePeriods.reduce((s, p) => s + (Number(p.days) || 0), 0);
    const sumWork = workPeriods.reduce((s, p) => s + (Number(p.days) || 0), 0);

    const makeDataRow = (tmpl, range, days, idx) => {
        let r = rewriteNthText(tmpl, 0, range == null ? '' : String(range));
        r = rewriteNthText(r, 1, days === '' || days == null ? '' : String(days));
        return setRowAddr(r, idx);
    };
    const makeSubtotal = (tmpl, total, idx) => {
        const r = rewriteNthText(tmpl, 1, String(total));
        return setRowAddr(r, idx);
    };

    const out = [];
    let idx = 0;
    out.push(setRowAddr(header1, idx++));

    // 41조 섹션: 기간이 0개라도 빈 행 1개는 유지 (레이아웃 보존)
    const count41 = Math.max(fortyOnePeriods.length, 1);
    for (let i = 0; i < count41; i++) {
        const p = fortyOnePeriods[i];
        out.push(makeDataRow(data41Template, p ? p.range : '', p ? p.days : '', idx++));
    }
    out.push(makeSubtotal(subtotal1Template, sum41, idx++));

    out.push(setRowAddr(header2, idx++));
    const countWork = Math.max(workPeriods.length, 1);
    for (let i = 0; i < countWork; i++) {
        const p = workPeriods[i];
        out.push(makeDataRow(dataWorkTemplate, p ? p.range : '', p ? p.days : '', idx++));
    }
    out.push(makeSubtotal(subtotal2Template, sumWork, idx++));

    const newRowCnt = out.length;
    const newOpenTag = parts.openTag.replace(/rowCnt="\d+"/, `rowCnt="${newRowCnt}"`);

    return parts.before + newOpenTag + parts.preamble + out.join('') + '</hp:tbl>' + parts.afterClose;
}

// ---- 달력(근무상황일람표) ----

// 행 XML을 <hp:tc> 셀 블록 배열로 분해 (앞뒤 여백 포함 재조립용)
function extractCellBlocks(rowXml) {
    const cells = [];
    let idx = 0;
    while (true) {
        const s = rowXml.indexOf('<hp:tc', idx);
        if (s === -1) break;
        const e = rowXml.indexOf('</hp:tc>', s) + '</hp:tc>'.length;
        cells.push({ start: s, end: e, xml: rowXml.slice(s, e) });
        idx = e;
    }
    return cells;
}

// 셀(tc) XML의 첫 번째 <hp:run>의 텍스트를 교체.
// 템플릿 셀은 <hp:run charPrIDRef="N"/> (빈 셀) 또는 <hp:run ...><hp:t>..</hp:t></hp:run> 형태.
// charPrOverride 지정 시 글자모양(색)도 교체.
//
// ⚠️ 텍스트를 실제로 바꿀 때는 문단의 <hp:linesegarray>를 lineseg 1개로 정규화해야 한다.
// 템플릿에 두 줄짜리 셀(lineseg 2개)이 있는데 텍스트만 비우거나 바꾸면 본문과 줄 배치
// 정보가 어긋나고, 한글 2024가 이를 "문서가 손상되었거나 변조되었을 가능성"으로 판정해
// [문서 보안 설정]을 낮음으로 바꿔야만 열리는 문서가 된다 (실제 겪은 버그).
function setTcText(tcXml, value, charPrOverride) {
    const re = /<hp:run charPrIDRef="(\d+)"(?:\/>|>[\s\S]*?<\/hp:run>)/;
    const cur = tcXml.match(/<hp:t>([^<]*)<\/hp:t>/);
    const curText = cur ? cur[1] : '';
    const newText = value == null ? '' : String(value);
    const changed = (curText !== newText) || (charPrOverride != null);

    let out = tcXml.replace(re, (m, cp) => {
        const cpr = charPrOverride || cp;
        const escaped = xmlEscape(newText);
        if (escaped === '') return `<hp:run charPrIDRef="${cpr}"/>`;
        return `<hp:run charPrIDRef="${cpr}"><hp:t>${escaped}</hp:t></hp:run>`;
    });

    if (changed && curText !== newText) {
        out = out.replace(/<hp:linesegarray>([\s\S]*?)<\/hp:linesegarray>/, (m, inner) => {
            const first = inner.match(/<hp:lineseg\b[^>]*\/>/);
            return first ? `<hp:linesegarray>${first[0]}</hp:linesegarray>` : m;
        });
    }
    return out;
}

// 행 템플릿의 셀 텍스트를 values로 채우고 rowAddr 재지정.
// opts.charPr[i]: 셀별 글자모양 override (null이면 템플릿 유지)
// opts.names[i]: 셀 name 속성 override — 행 복제 시 원본(파일 b)의 고유 명명 규칙 유지용
function fillRowCells(rowTemplate, values, rowIdx, opts) {
    const charPr = (opts && opts.charPr) || [];
    const names = (opts && opts.names) || [];
    const cells = extractCellBlocks(rowTemplate);
    let out = '';
    let cursor = 0;
    for (let i = 0; i < cells.length; i++) {
        out += rowTemplate.slice(cursor, cells[i].start);
        let tc = setTcText(cells[i].xml, values[i], charPr[i] || null);
        if (names[i] != null) tc = tc.replace(/^<hp:tc name="[^"]*"/, `<hp:tc name="${names[i]}"`);
        out += tc;
        cursor = cells[i].end;
    }
    out += rowTemplate.slice(cursor);
    return setRowAddr(out, rowIdx);
}

function prevIsoDay(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() - 1);
    return dt.toISOString().slice(0, 10);
}
function isoWeekday(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0=일 ~ 6=토
}
function addIsoDays(iso, n) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + n);
    return dt.toISOString().slice(0, 10);
}

// 달력 셀 표시용 상태 라벨
const CAL_STATUS_LABELS = {
    '41조연수': '제41조',
    '국외여행(41조)': '국외(41조)', // 칸이 좁아 줄여 쓴다(두 줄이 되면 한 장을 넘길 수 있음)
    '장기재직휴가': '장기재직',
    '오전근무/오후41조': '근무/41조',
    '오전출장/오후41조': '출장/41조',
    '토·일·공휴일': '',
    '토일공휴일': '',
    '주말공휴일': '',
};

function halfLong(x) {
    return x === '41조' ? '41조연수' : x;
}
function halfShort(x) {
    return x === '41조연수' ? '41조' : x;
}

// 반반 값 '오전{A}/오후{B}' 분해 (41조연수는 '41조'로 저장됨)
function splitHalfDay(v) {
    if (typeof v !== 'string') return null;
    const m = v.match(/^오전(.+)\/오후(.+)$/);
    if (!m) return null;
    return {
        am: halfLong(m[1]),
        pm: halfLong(m[2]),
        amShort: halfShort(m[1]),
        pmShort: halfShort(m[2]),
    };
}

// 일별 상태값 정규화: 오전·오후가 같은 반반 값('오전41조/오후41조', '오전근무/오후근무' 등)과
// 단독 '41조' 표기를 종일 표준값('41조연수', '근무' 등)으로 통일한다.
function normalizeDayValue(v) {
    if (typeof v !== 'string' || !v) return '';
    const h = splitHalfDay(v);
    if (h) {
        if (h.am === h.pm) return h.am;
        return `오전${h.amShort}/오후${h.pmShort}`;
    }
    return halfLong(v);
}

function calLabel(v) {
    const nv = normalizeDayValue(v);
    if (hasOwn(CAL_STATUS_LABELS, nv)) return CAL_STATUS_LABELS[nv];
    const h = splitHalfDay(nv);
    if (h) {
        const short = { '출장연수': '출연', '국외여행(41조)': '국외', '장기재직휴가': '장기', '특별휴가': '특휴' };
        const s = x => (hasOwn(short, x) ? short[x] : x);
        return `${s(h.amShort)}/${s(h.pmShort)}`;
    }
    return nv;
}

// 방학 기간 + 일별 상태 → 주(일~토) 단위 달력 데이터.
// 반환: [ [ {iso, dateLabel, status} x7 ] x N주 ]
// - 달력 범위: (시작일-1)=방학식 ~ (종료일+1)=개학식. config 없으면 days의 min~max.
// - 주말은 상태 빈칸, 평일 공휴일은 '휴일', 방학식/개학식은 평일일 때만 라벨.
function buildCalendarWeeks(days, config) {
    days = days || {};
    let calStart, calEnd, banghakIso = null, gaehakIso = null;
    if (config && config.startDate && config.endDate) {
        banghakIso = prevIsoDay(config.startDate);
        gaehakIso = nextIsoDay(config.endDate);
        calStart = banghakIso;
        calEnd = gaehakIso;
    } else {
        const keys = Object.keys(days).sort();
        if (!keys.length) return [];
        calStart = keys[0];
        calEnd = keys[keys.length - 1];
    }

    const holidays = new Set(((config && config.holidays) || []).map(h => (h && h.date) || h));
    const gridStart = addIsoDays(calStart, -isoWeekday(calStart)); // 해당 주 일요일
    const gridEnd = addIsoDays(calEnd, 6 - isoWeekday(calEnd));    // 해당 주 토요일

    const weeks = [];
    let cur = gridStart;
    let week = [];
    while (cur <= gridEnd) {
        const wd = isoWeekday(cur);
        const inRange = (cur >= calStart && cur <= calEnd);
        const p = isoParts(cur);
        let status = '';
        let kind = 'normal'; // normal | ceremony(방학식·개학식, 파랑) | holiday(평일 공휴일, 빨강)
        if (inRange) {
            const isWeekend = (wd === 0 || wd === 6);
            if (cur === banghakIso) {
                status = isWeekend ? '' : '방학식';
                if (!isWeekend) kind = 'ceremony';
            } else if (cur === gaehakIso) {
                status = isWeekend ? '' : '개학식';
                if (!isWeekend) kind = 'ceremony';
            } else if (isWeekend) {
                status = '';
            } else if (holidays.has(cur)) {
                status = '휴일';
                kind = 'holiday';
            } else {
                const v = hasOwn(days, cur) ? days[cur] : '';
                status = calLabel(v);
            }
        }
        week.push({
            iso: cur,
            dateLabel: inRange ? `${p.m}.${p.d}` : '',
            status,
            kind,
            trailing: cur > calEnd, // 개학식 이후 범위 밖 (원본 문서는 이 날짜 셀을 검정 스타일로 둠)
        });
        if (wd === 6) { weeks.push(week); week = []; }
        cur = nextIsoDay(cur);
    }
    if (week.length) weeks.push(week);
    return weeks;
}

const MAX_CALENDAR_WEEKS = 12;

// 달력 테이블(rowCnt=9, colCnt=7) 재구성.
// 템플릿 행: 0=요일헤더 / 1,2=첫 주(위쪽 굵은 테두리) / 3,4=중간 주 / 7,8=마지막 주(아래 굵은 테두리)
function fillCalendarTable(sectionXml, weeks, opts = {}) {
    const parts = splitTableParts(sectionXml, /<hp:tbl\b[^>]*?rowCnt="9"[^>]*?colCnt="7"[^>]*?>/);
    if (!parts || parts.rows.length !== 9) return sectionXml;
    if (!weeks || !weeks.length) return sectionXml; // 범위 불명 시 템플릿 그대로 두지 않도록 호출부에서 보장
    if (weeks.length > MAX_CALENDAR_WEEKS) throw new Error('달력 주 수가 지나치게 많습니다.');

    // 긴 방학은 날짜 글꼴을 유지하고 상태행의 여백만 줄인다(내용이 많으면 opts.statusHeight로 더 줄임).
    const statusH = opts.statusHeight || 1800;
    const compactRow = row => weeks.length > 6
        ? row.replace(/(<hp:cellSz\b[^>]*\bheight=")\d+("[^>]*\/?>)/g, `$1${statusH}$2`)
        : row;
    const headerRow = compactRow(parts.rows[0]);
    const firstDateTmpl = parts.rows[1];
    const firstStatusTmpl = parts.rows[2];
    const midDateTmpl = parts.rows[3];
    const midStatusTmpl = parts.rows[4];
    const lastStatusTmpl = parts.rows[8];

    const out = [];
    let idx = 0;
    out.push(setRowAddr(headerRow, idx++));
    for (let w = 0; w < weeks.length; w++) {
        const week = weeks[w];
        const dates = week.map(d => d.dateLabel);
        const statuses = week.map(d => d.status);
        // 평일 열(1~5)은 글자색 명시 지정 (템플릿 행의 잔여 색 제거):
        //   공휴일 날짜/휴일=빨강(36/37), 방학식·개학식=파랑(32/34), 일반=검정(20/21).
        // 주말 열(0,6)은 템플릿 열 스타일 유지.
        const dateCp = week.map((d, c) => (c === 0 || c === 6) ? (d.trailing ? '20' : null)
            : d.kind === 'holiday' ? '36' : d.kind === 'ceremony' ? '32' : '20');
        const statusCp = week.map((d, c) => (c === 0 || c === 6) ? null
            : d.kind === 'holiday' ? '37' : d.kind === 'ceremony' ? '34' : '21');
        // 셀 name: 원본 명명 규칙(날짜행 aN / 상태행 bN, N=주*7+열+1) 유지 — 복제로 인한 중복 방지
        const dateNames = week.map((_, c) => `a${w * 7 + c + 1}`);
        const statusNames = week.map((_, c) => `b${w * 7 + c + 1}`);
        const dateTmpl = (w === 0) ? firstDateTmpl : midDateTmpl;
        const statusTmpl = (w === weeks.length - 1) ? lastStatusTmpl
            : (w === 0) ? firstStatusTmpl : midStatusTmpl;
        out.push(fillRowCells(dateTmpl, dates, idx++, { charPr: dateCp, names: dateNames }));
        out.push(fillRowCells(compactRow(statusTmpl), statuses, idx++, { charPr: statusCp, names: statusNames }));
    }

    const newOpenTag = parts.openTag.replace(/rowCnt="\d+"/, `rowCnt="${out.length}"`);
    return parts.before + newOpenTag + parts.preamble + out.join('') + '</hp:tbl>' + parts.afterClose;
}

// 41조 기간표(rowCnt=4, colCnt=5) 재구성.
// 템플릿 행: 0=헤더 / 1,2=데이터(연수기간·일수·내용·장소·비고) / 3=계
function fill41Table(sectionXml, fortyOnePeriods) {
    const parts = splitTableParts(sectionXml, /<hp:tbl\b[^>]*?rowCnt="4"[^>]*?colCnt="5"[^>]*?>/);
    if (!parts || parts.rows.length !== 4) return sectionXml;
    if (fortyOnePeriods.length > MAX_41JO_PERIODS) throw new Error('기간 수가 지나치게 많습니다.');

    const header = parts.rows[0];
    const dataTmpl = parts.rows[1];
    const subtotalTmpl = parts.rows[3];
    const sum41 = fortyOnePeriods.reduce((s, p) => s + (Number(p.days) || 0), 0);

    const out = [];
    let idx = 0;
    out.push(setRowAddr(header, idx++));
    const count = Math.max(fortyOnePeriods.length, 1);
    for (let i = 0; i < count; i++) {
        const p = fortyOnePeriods[i];
        const values = p
            ? [p.range || '', p.days == null ? '' : String(p.days), p.content || '', p.place || '', p.note || '']
            : ['', '', '', '', ''];
        out.push(fillRowCells(dataTmpl, values, idx++));
    }
    // 계 행: 셀 3개 (계 / 합계일수 / 병합 빈칸)
    out.push(fillRowCells(subtotalTmpl, ['계', String(sum41), ''], idx++));

    const newOpenTag = parts.openTag.replace(/rowCnt="\d+"/, `rowCnt="${out.length}"`);
    return parts.before + newOpenTag + parts.preamble + out.join('') + '</hp:tbl>' + parts.afterClose;
}

// Table 3 (rowCnt="2", colCnt="9") 합계 숫자 9개 치환
// summary: { work, business, businessTraining, fortyOne, leave, other, workForty, weekendHoliday, total }
function rewriteSummary(sectionXml, summary) {
    if (!summary) return sectionXml;
    const parts = splitTableParts(sectionXml, /<hp:tbl\b[^>]*?rowCnt="2"[^>]*?colCnt="9"[^>]*?>/);
    if (!parts || parts.rows.length !== 2) return sectionXml;

    const values = [
        summary.work,
        summary.business,
        summary.businessTraining,
        summary.fortyOne,
        summary.leave,
        summary.other,
        summary.workForty,
        summary.weekendHoliday,
        summary.total,
    ];
    let newRow1 = parts.rows[1];
    for (let i = 0; i < 9; i++) {
        const v = Number(values[i] || 0);
        newRow1 = rewriteNthText(newRow1, i, `(${v})일`);
    }

    // preamble + 원본 헤더 행(row 0) + 새 값 행(row 1) + </hp:tbl>
    return parts.before + parts.openTag + parts.preamble + parts.rows[0] + newRow1 + '</hp:tbl>' + parts.afterClose;
}

// HWPX 스펙: 아래 파일들은 STORED(비압축) 유지 필수/권장
//   mimetype: 필수
//   version.xml: 원본 관례상 stored
//   Preview/PrvImage.png: PNG은 이미 압축되어 stored 사용
const STORED_FILES = new Set(['mimetype', 'version.xml', 'Preview/PrvImage.png']);

// ---- ZIP 라이터 (한글 컨테이너 재현) ----
// JSZip generateAsync는 한글이 쓰는 것과 다른 컨테이너 메타데이터(version 2.0/1.0,
// flag 0x0000, 현재 시각 타임스탬프)를 기록한다. 한글의 문서 검사에 걸리지 않도록
// 원본 hwpx와 동일한 값(madeby 11/23, need 2.0, deflate flag 0x0004,
// 고정 타임스탬프 1980-01-01, extattr 0x81800020)으로 직접 기록한다.

const CRC_TABLE = (() => {
    const t = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
        let c = n;
        for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
        t[n] = c;
    }
    return t;
})();
function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}

const ZIP_VERSION_MADEBY = (11 << 8) | 23; // 한글 원본과 동일
const ZIP_VERSION_NEEDED = 20;
const ZIP_DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01 (한글은 고정 타임스탬프 사용)
const ZIP_DOS_TIME = 0;
const ZIP_EXT_ATTR = 0x81800020;

// entries: [{ name, data: Buffer, store: bool }] — 배열 순서대로 기록
function buildHwpxZip(entries) {
    const localParts = [];
    const centralParts = [];
    let offset = 0;
    for (const e of entries) {
        const nameBuf = Buffer.from(e.name, 'ascii');
        const crc = crc32(e.data);
        const comp = e.store ? e.data : zlib.deflateRawSync(e.data, { level: 6 });
        const method = e.store ? 0 : 8;
        const flags = e.store ? 0x0000 : 0x0004; // 한글: deflate 엔트리에 fast hint 플래그

        const lh = Buffer.alloc(30);
        lh.writeUInt32LE(0x04034b50, 0);
        lh.writeUInt16LE(ZIP_VERSION_NEEDED, 4);
        lh.writeUInt16LE(flags, 6);
        lh.writeUInt16LE(method, 8);
        lh.writeUInt16LE(ZIP_DOS_TIME, 10);
        lh.writeUInt16LE(ZIP_DOS_DATE, 12);
        lh.writeUInt32LE(crc, 14);
        lh.writeUInt32LE(comp.length, 18);
        lh.writeUInt32LE(e.data.length, 22);
        lh.writeUInt16LE(nameBuf.length, 26);
        lh.writeUInt16LE(0, 28);
        localParts.push(lh, nameBuf, comp);

        const ch = Buffer.alloc(46);
        ch.writeUInt32LE(0x02014b50, 0);
        ch.writeUInt16LE(ZIP_VERSION_MADEBY, 4);
        ch.writeUInt16LE(ZIP_VERSION_NEEDED, 6);
        ch.writeUInt16LE(flags, 8);
        ch.writeUInt16LE(method, 10);
        ch.writeUInt16LE(ZIP_DOS_TIME, 12);
        ch.writeUInt16LE(ZIP_DOS_DATE, 14);
        ch.writeUInt32LE(crc, 16);
        ch.writeUInt32LE(comp.length, 20);
        ch.writeUInt32LE(e.data.length, 24);
        ch.writeUInt16LE(nameBuf.length, 28);
        // extra/comment/disk/internal attr = 0
        ch.writeUInt32LE(ZIP_EXT_ATTR, 38);
        ch.writeUInt32LE(offset, 42);
        centralParts.push(ch, nameBuf);
        offset += 30 + nameBuf.length + comp.length;
    }
    const central = Buffer.concat(centralParts);
    const eocd = Buffer.alloc(22);
    eocd.writeUInt32LE(0x06054b50, 0);
    eocd.writeUInt16LE(entries.length, 8);
    eocd.writeUInt16LE(entries.length, 10);
    eocd.writeUInt32LE(central.length, 12);
    eocd.writeUInt32LE(offset, 16);
    return Buffer.concat([...localParts, central, eocd]);
}

// Contents/*.xml 파일들에 치환 적용 + 원본 엔트리 순서/압축 방식 보존
async function substituteHwpx(templateBuffer, replacements, xmlTransform, opts = {}) {
    const zip = await JSZip.loadAsync(templateBuffer);

    const entries = [];
    for (const filename of Object.keys(zip.files)) {
        const f = zip.files[filename];
        if (f.dir) continue;
        const isXml = filename.startsWith('Contents/') && filename.endsWith('.xml');
        let data;
        if (isXml) {
            let text = await f.async('string');
            for (const [pattern, value] of (replacements || [])) {
                if (pattern instanceof RegExp) {
                    text = text.replace(pattern, value);
                } else {
                    text = text.split(pattern).join(value);
                }
            }
            if (xmlTransform && filename === 'Contents/section0.xml') {
                text = xmlTransform(text);
            }
            data = Buffer.from(text, 'utf8');
        } else if (filename === 'Contents/content.hpf' && opts.hpfTransform) {
            data = Buffer.from(opts.hpfTransform(await f.async('string')), 'utf8');
        } else {
            data = Buffer.from(await f.async('uint8array'));
        }
        entries.push({ name: filename, data, store: STORED_FILES.has(filename) });
    }
    for (const extra of (opts.addFiles || [])) entries.push({ name: extra.name, data: extra.data, store: false });
    return buildHwpxZip(entries);
}

// ---- 도메인 헬퍼 ----

function formatApplyDate(date) {
    // 템플릿 원본 형식 "YYYY년  M월  D일" (이중 공백 유지)
    const y = date.getFullYear();
    const m = date.getMonth() + 1;
    const d = date.getDate();
    return `${y}년  ${m}월  ${d}일`;
}

// ISO 날짜 문자열을 순수 문자열 연산으로 다룬다 (Date 객체/timezone 회피)
function nextIsoDay(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    const dt = new Date(Date.UTC(y, m - 1, d));
    dt.setUTCDate(dt.getUTCDate() + 1);
    const yy = dt.getUTCFullYear();
    const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
    const dd = String(dt.getUTCDate()).padStart(2, '0');
    return `${yy}-${mm}-${dd}`;
}
function isoParts(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return { y, m, d };
}

// 하루 단위 상태(스케줄) → 연속 구간(periods) 변환
// days: { "YYYY-MM-DD": "41조연수"|"근무"|... }
// 대상 상태 하나에 대해 연속 구간 배열 반환
// 반환: [{ range: "1.5 ~ 1.9", days: 5, startIso, endIso }, ...]
function buildPeriods(days, targetStatus) {
    const normalizedTarget = normalizeDayValue(targetStatus);
    const entries = Object.entries(days || {})
        .filter(([, v]) => normalizeDayValue(v) === normalizedTarget)
        .map(([k]) => k)
        .sort();

    const periods = [];
    let cur = null;
    for (const iso of entries) {
        if (!cur) {
            cur = { startIso: iso, endIso: iso, count: 1 };
        } else if (nextIsoDay(cur.endIso) === iso) {
            cur.endIso = iso;
            cur.count++;
        } else {
            periods.push(cur);
            cur = { startIso: iso, endIso: iso, count: 1 };
        }
    }
    if (cur) periods.push(cur);

    return periods.map(p => {
        const s = isoParts(p.startIso);
        const e = isoParts(p.endIso);
        const sameDay = p.startIso === p.endIso;
        return {
            range: sameDay ? `${s.m}.${s.d}` : `${s.m}.${s.d} ~ ${e.m}.${e.d}`,
            days: p.count,
            startIso: p.startIso,
            endIso: p.endIso,
        };
    });
}

// 근무·출장과 41조를 반씩 섞은 날 — 합계표 '근무/41조' 칸(1일)으로 따로 센다
// 국외여행(41조)도 41조 연수라서 41조와 똑같이 센다(2026-12-23)
const FORTY_ONE_KINDS = ['41조연수', '국외여행(41조)'];
function isFortyOne(v) { return FORTY_ONE_KINDS.includes(v); }
function isWorkFortyMix(h) {
    return (isFortyOne(h.am) && ['근무', '출장'].includes(h.pm))
        || (isFortyOne(h.pm) && ['근무', '출장'].includes(h.am));
}

// 41조 기간표 행: 종일 41조 연속 구간 + 반나절 41조(합계표 41조연수에 0.5일로 들어가는 날)를 날짜순으로.
// 반나절 행은 'M.D(오전)' / 'M.D(오후)', 일수 0.5 — 기간표 '계'와 합계표 41조연수가 같아진다.
function buildFortyOnePeriods(days) {
    // 국외여행은 연수 내용·장소가 다르므로 41조연수와 줄을 나눈다
    const rows = FORTY_ONE_KINDS.flatMap(kind => buildPeriods(days, kind));
    const halves = [];
    for (const [iso, raw] of Object.entries(days || {})) {
        const v = normalizeDayValue(raw);
        const h = splitHalfDay(v);
        if (!h || isWorkFortyMix(h)) continue;
        if (isFortyOne(h.am)) halves.push({ iso, half: '오전', kind: h.am });
        if (isFortyOne(h.pm)) halves.push({ iso, half: '오후', kind: h.pm });
    }
    halves.sort((a, b) => (a.iso < b.iso ? -1 : a.iso > b.iso ? 1 : 0)); // 같은 날은 오전·오후 순서 유지
    // 연달아 같은 반나절이면 한 줄로 묶는다 (예: 1.4 ~ 1.6(오전) 1.5일)
    let cur = null;
    const flush = () => {
        if (!cur) return;
        const s = isoParts(cur.startIso), e = isoParts(cur.endIso);
        const range = cur.startIso === cur.endIso ? `${s.m}.${s.d}` : `${s.m}.${s.d} ~ ${e.m}.${e.d}`;
        rows.push({ range: `${range}(${cur.half})`, days: cur.count * 0.5, startIso: cur.startIso, endIso: cur.endIso, half: cur.half });
    };
    for (const x of halves) {
        if (cur && cur.half === x.half && cur.kind === x.kind && nextIsoDay(cur.endIso) === x.iso) { cur.endIso = x.iso; cur.count++; continue; }
        flush();
        cur = { startIso: x.iso, endIso: x.iso, half: x.half, kind: x.kind, count: 1 };
    }
    flush();
    return rows.sort((a, b) => (a.startIso < b.startIso ? -1 : a.startIso > b.startIso ? 1 : 0));
}

// 스케줄 days 객체 → 9개 합계 집계.
// config.startDate/endDate/holidays가 주어지면 주말·법정공휴일은 자동으로 집계
// (사용자 드롭다운에서 토·일·공휴일은 선택 불가 → days에 없으므로 여기서 보강)
function summarize(days, config) {
    const s = {
        work: 0, business: 0, businessTraining: 0, fortyOne: 0,
        leave: 0, other: 0, workForty: 0, weekendHoliday: 0, total: 0,
    };
    const map = {
        '근무': 'work',
        '출장': 'business',
        '출장연수': 'businessTraining',
        '41조연수': 'fortyOne',
        '연가': 'leave',
        '기타': 'other',
        '재택근무': 'other', // 허가원 합계표에 재택근무 칸이 없어 '기타'에 함께 집계(2026-12-15)
        '병가': 'other', // 병가·장기재직휴가도 합계표에 칸이 없어 '기타'에 집계(2026-12-23)
        '장기재직휴가': 'other',
        '국외여행(41조)': 'fortyOne',
        '공가': 'other', // 공가·특별휴가도 합계표에 칸이 없어 '기타'에 집계(2026-12-28)
        '특별휴가': 'other',
        '오전근무/오후41조': 'workForty',
        '오전출장/오후41조': 'workForty', // 허가원 합계표에 별도 칸이 없어 반일 41조(근무/41조) 칸에 함께 집계
        '토·일·공휴일': 'weekendHoliday',
        '토일공휴일': 'weekendHoliday',
        '주말공휴일': 'weekendHoliday',
    };
    for (const raw of Object.values(days || {})) {
        const v = normalizeDayValue(raw);
        if (hasOwn(map, v)) { s[map[v]]++; continue; }
        // 그 밖의 반반 조합은 오전·오후 각 0.5일씩
        const h = splitHalfDay(v);
        if (h) {
            if (isWorkFortyMix(h)) {
                s.workForty++;
                continue;
            }
            if (hasOwn(map, h.am)) s[map[h.am]] += 0.5;
            if (hasOwn(map, h.pm)) s[map[h.pm]] += 0.5;
        }
    }

    // 방학 기간 범위 내에서 주말/공휴일 자동 집계 (days에 명시 없어도)
    if (config && config.startDate && config.endDate) {
        const holidays = new Set((config.holidays || []).map(h => (h && h.date) || h));
        const [ys, ms, ds] = config.startDate.split('-').map(Number);
        const [ye, me, de] = config.endDate.split('-').map(Number);
        const cur = new Date(Date.UTC(ys, ms - 1, ds));
        const end = new Date(Date.UTC(ye, me - 1, de));
        while (cur.getTime() <= end.getTime()) {
            const y = cur.getUTCFullYear();
            const m = String(cur.getUTCMonth() + 1).padStart(2, '0');
            const d = String(cur.getUTCDate()).padStart(2, '0');
            const iso = `${y}-${m}-${d}`;
            const wd = cur.getUTCDay();
            const isWeekend = (wd === 0 || wd === 6);
            const isHoliday = holidays.has(iso);
            // 사용자 입력값이 없는 주말/공휴일만 자동 카운트
            if ((isWeekend || isHoliday) && !(days && hasOwn(days, iso) && days[iso])) {
                s.weekendHoliday++;
            }
            cur.setUTCDate(cur.getUTCDate() + 1);
        }
    }

    s.total = s.work + s.business + s.businessTraining + s.fortyOne
        + s.leave + s.other + s.workForty + s.weekendHoliday;
    return s;
}

// 직위 표기 정규화 — 허가원 서명부에는 교장/교감/교사만 사용
// (staff.json의 '교무부장', '3-친절' 같은 담당 표기는 전부 '교사'로)
function normalizePosition(pos) {
    const p = String(pos || '');
    if (p.includes('교장')) return '교장';
    if (p.includes('교감')) return '교감';
    return '교사';
}

// "휴가중 교원 근무상황일람표" 제목과 달력 표 사이 빈 줄 1개.
// 사용자가 한글에서 수정한 샘플(권준구 (4).hwpx)의 빈 문단 XML을 그대로 사용.
const CALENDAR_TITLE_GAP_PARA =
    '<hp:p id="0" paraPrIDRef="21" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">'
    + '<hp:run charPrIDRef="26"/>'
    + '<hp:linesegarray><hp:lineseg textpos="0" vertpos="20252" vertsize="1600" textheight="1600" baseline="1360" spacing="-80" horzpos="0" horzsize="51024" flags="393216"/></hp:linesegarray>'
    + '</hp:p>';
// 달력 표를 담는 문단의 시작 (tbl id로 유일하게 식별)
const CALENDAR_TABLE_PARA_OPEN =
    '<hp:p id="2147483648" paraPrIDRef="21" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0"><hp:run charPrIDRef="27"><hp:tbl id="1135405105"';

// 메인: 허가원 HWPX 생성 (달력 템플릿 기반)
// 연수내용/장소/비고 칸은 비워 두고 사용자가 한글에서 직접 입력한다
// (fortyOnePeriods override에 content/place/note가 있으면 그대로 채움).
// data: {
//   name: "권준구",
//   school: "백암초등학교",
//   position: "교사" (optional),
//   applyDate: "2026년  1월  5일" (optional, default=오늘),
//   days: { "2026-01-05": "41조연수", ... },
//   config: { startDate, endDate, holidays },   // 달력 범위 + 주말·공휴일 자동 집계용
//   fortyOnePeriods, summary                    // 직접 지정 시 자동계산 우선 override
// }
// ---- 서명 그림 ----
// 그림은 BinData/<id>.png + content.hpf 의 <opf:item isEmbeded="1" hashkey="md5 base64">
// + 본문 <hc:img binaryItemIDRef="<id>"> 세 곳이 맞아야 붙는다 (lib/recruitment/hwpx.js 와 같은 방식).
const SIGN_PX_TO_HWPUNIT = 75; // 96dpi: 1px = 7200/96
function decodeSignaturePng(image) {
    const m = /^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(typeof image === 'string' ? image.trim() : '');
    if (!m) return null;
    const buf = Buffer.from(m[1], 'base64');
    if (buf.length < 24 || buf.length > 2 * 1024 * 1024 || buf.toString('latin1', 1, 4) !== 'PNG') return null;
    return buf;
}
function pngPixelSize(buf) {
    if (buf.toString('latin1', 12, 16) === 'IHDR') {
        const width = buf.readUInt32BE(16), height = buf.readUInt32BE(20);
        if (width > 0 && height > 0 && width <= 4000 && height <= 4000) return { width, height };
    }
    return { width: 360, height: 135 };
}
// 서명 줄 글자 폭 어림(HWPUNIT): 한글 = 글자 크기, 공백·괄호·영숫자 = 절반
function approxTextWidth(text, size) {
    let w = 0;
    for (const ch of text) w += /[\u3131-\uD79D\u4E00-\u9FFF]/.test(ch) ? size : size / 2;
    return w;
}
// '(인)' 위에 겹쳐 놓는 서명(글 앞으로). 문단(가운데 정렬) 기준 위치를 글자 폭으로 계산한다.
function signaturePicXml(id, buf, { prefix, paraWidth, fontSize }) {
    const { width, height } = pngPixelSize(buf);
    const orgW = width * SIGN_PX_TO_HWPUNIT, orgH = height * SIGN_PX_TO_HWPUNIT;
    // 높이 약 8mm, 아주 가로로 긴 서명은 너비 약 20mm에서 멈춘다
    let curH = 2300;
    let curW = Math.max(1, Math.round(curH * orgW / orgH));
    if (curW > 5600) { curW = 5600; curH = Math.max(1, Math.round(curW * orgH / orgW)); }
    const scale = (curW / orgW).toFixed(6);
    const line = prefix + '(인)';
    const lineW = approxTextWidth(line, fontSize);
    const inCenter = (paraWidth - lineW) / 2 + approxTextWidth(prefix, fontSize) + approxTextWidth('(인)', fontSize) / 2;
    const horzOffset = Math.max(0, Math.round(inCenter - curW / 2));
    const pid = 1990000000 + (parseInt(crypto.createHash('md5').update(buf).digest('hex').slice(0, 6), 16) % 9000000);
    return `<hp:pic id="${pid}" zOrder="10" numberingType="PICTURE" textWrap="IN_FRONT_OF_TEXT" textFlow="BOTH_SIDES" lock="0" dropcapstyle="None" href="" groupLevel="0" instid="${pid + 1}" reverse="0">`
        + '<hp:offset x="0" y="0"/>'
        + `<hp:orgSz width="${orgW}" height="${orgH}"/><hp:curSz width="${curW}" height="${curH}"/>`
        + '<hp:flip horizontal="0" vertical="0"/>'
        + `<hp:rotationInfo angle="0" centerX="${Math.round(curW / 2)}" centerY="${Math.round(curH / 2)}" rotateimage="1"/>`
        + `<hp:renderingInfo><hc:transMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/><hc:scaMatrix e1="${scale}" e2="0" e3="0" e4="0" e5="${scale}" e6="0"/><hc:rotMatrix e1="1" e2="0" e3="0" e4="0" e5="1" e6="0"/></hp:renderingInfo>`
        + `<hc:img binaryItemIDRef="${id}" bright="0" contrast="0" effect="REAL_PIC" alpha="0"/>`
        + `<hp:imgRect><hc:pt0 x="0" y="0"/><hc:pt1 x="${orgW}" y="0"/><hc:pt2 x="${orgW}" y="${orgH}"/><hc:pt3 x="0" y="${orgH}"/></hp:imgRect>`
        + `<hp:imgClip left="0" right="${orgW}" top="0" bottom="${orgH}"/>`
        + '<hp:inMargin left="0" right="0" top="0" bottom="0"/>'
        + `<hp:imgDim dimwidth="${orgW}" dimheight="${orgH}"/><hp:effects/>`
        + `<hp:sz width="${curW}" widthRelTo="ABSOLUTE" height="${curH}" heightRelTo="ABSOLUTE" protect="0"/>`
        + `<hp:pos treatAsChar="0" affectLSpacing="0" flowWithText="1" allowOverlap="1" holdAnchorAndSO="0" vertRelTo="PARA" horzRelTo="PARA" vertAlign="CENTER" horzAlign="LEFT" vertOffset="0" horzOffset="${horzOffset}"/>`
        + '<hp:outMargin left="0" right="0" top="0" bottom="0"/></hp:pic>';
}

// 41조 기간표(문서의 첫 표) 데이터 행 높이 축소 — 머리행·계 행(템플릿 높이가 다름)은 그대로
function compactFortyOneRows(sectionXml, height) {
    const start = sectionXml.indexOf('<hp:tbl');
    const end = sectionXml.indexOf('</hp:tbl>', start);
    if (start < 0 || end < 0) return sectionXml;
    const tbl = sectionXml.slice(start, end).replace(/(<hp:cellSz\b[^>]*\bheight=")1663(")/g, `$1${height}$2`);
    return sectionXml.slice(0, start) + tbl + sectionXml.slice(end);
}

async function generatePermit(data) {
    const template = loadTemplate('permit-calendar-template.hwpx');

    const name = data.name || '';
    const school = data.school || '백암초등학교';
    // keepPosition: 교원이 아닌 분(행정실장·주무관 등)은 직위를 그대로 쓴다(서버가 정함, 2026-12-15)
    const position = data.keepPosition ? String(data.position || '') : normalizePosition(data.position);
    const applyDate = data.applyDate || formatApplyDate(new Date());

    const fortyOnePeriods = data.fortyOnePeriods || buildFortyOnePeriods(data.days);
    const summary = data.summary || summarize(data.days, data.config);
    const weeks = buildCalendarWeeks(data.days, data.config);

    // 템플릿(조성균 교감 샘플 기반) 샘플값 → 사용자값 치환 (hp:t 단위로 안전하게)
    // 서명(선택): data.signature = PNG dataURL → '(인)' 위에 겹쳐 넣는다
    const sigBuf = decodeSignaturePng(data.signature);
    const signPrefix = `직  ${position}  성명  ${name}  `;
    const sigPic = sigBuf ? signaturePicXml('sign1', sigBuf, { prefix: signPrefix, paraWidth: 30728, fontSize: 1200 }) : '';
    const replacements = [
        ['<hp:t>직  교감  성명  조성균  (인)</hp:t>',
            `<hp:t>${xmlEscape(signPrefix)}(인)</hp:t>${sigPic}`],
        ['<hp:t>2026년  7월  20일</hp:t>', `<hp:t>${xmlEscape(applyDate)}</hp:t>`],
        ['<hp:t>백암초등학교</hp:t>', `<hp:t>${xmlEscape(school)}</hp:t>`],
        // 제목과 달력 표 사이 빈 줄 1개 삽입
        [CALENDAR_TABLE_PARA_OPEN, CALENDAR_TITLE_GAP_PARA + CALENDAR_TABLE_PARA_OPEN],
    ];

    // 한 장 맞추기: 달력이 6주를 넘으면 1단계, 41조 기간 줄까지 많으면 2단계로 더 줄인다.
    // (글자 크기는 그대로, 행 높이·위아래 여백만. 2단계 행 높이 1450은 글자 1100 + 셀 여백 282를 넘는 최소치)
    const longCal = weeks.length > 6;
    const dense = longCal && fortyOnePeriods.length > 7;
    const xmlTransform = (xml) => {
        let out = fill41Table(xml, fortyOnePeriods);
        if (dense) out = compactFortyOneRows(out, 1450);
        out = fillCalendarTable(out, weeks, { statusHeight: dense ? 1450 : 1800 });
        out = rewriteSummary(out, summary);
        if (longCal) {
            const m = dense ? 2268 : 2835; // 8mm / 10mm
            out = out.replace(/(<hp:margin\b[^>]*\btop=")\d+("[^>]*\bbottom=")\d+("[^>]*\/?>)/,
                `$1${m}$2${m}$3`); // 좌우 15mm는 유지
        }
        return out;
    };

    const opts = sigBuf ? {
        addFiles: [{ name: 'BinData/sign1.png', data: sigBuf }],
        hpfTransform: hpf => hpf.replace('</opf:manifest>',
            `<opf:item id="sign1" href="BinData/sign1.png" media-type="image/png" isEmbeded="1" hashkey="${crypto.createHash('md5').update(sigBuf).digest('base64')}"/></opf:manifest>`),
    } : {};
    return await substituteHwpx(template, replacements, xmlTransform, opts);
}

module.exports = {
    substituteHwpx,
    generatePermit,
    loadTemplate,
    xmlEscape,
    decodeSignaturePng,
    signaturePicXml,
    approxTextWidth,
    formatApplyDate,
    buildPeriods,
    buildFortyOnePeriods,
    buildCalendarWeeks,
    normalizePosition,
    normalizeDayValue,
    summarize,
    splitHalfDay,
    rewriteNthText,
    fillMainTable,
    fill41Table,
    fillCalendarTable,
    rewriteSummary,
    MAX_41JO_PERIODS,
    MAX_WORK_PERIODS,
    MAX_CALENDAR_WEEKS,
};
