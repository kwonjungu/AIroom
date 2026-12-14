// 근무지 외 연수 허가원 DOCX 생성 (HWPX 실패 시 폴백)
// 레이아웃은 HWPX 템플릿과 논리적으로 동일하지만 워드 네이티브로 재작성

const {
    Document, Packer, Paragraph, TextRun, AlignmentType,
    Table, TableRow, TableCell, WidthType, BorderStyle, HeightRule,
    PageOrientation, convertMillimetersToTwip
} = require('docx');
const { buildFortyOnePeriods, buildCalendarWeeks, summarize, formatApplyDate } = require('./hwpx');

function toSummaryNumber(v) {
    if (v == null || typeof v === 'object' || typeof v === 'boolean' || typeof v === 'symbol') return 0;
    const n = Number(v);
    return Number.isFinite(n) ? (n === 0 ? 0 : n) : 0;
}

function p(text, opts = {}) {
    return new Paragraph({
        spacing: {
            before: opts.before || 0,
            after: opts.after || 0,
            line: opts.line || 240,
        },
        keepNext: !!opts.keepNext,
        alignment: opts.align || AlignmentType.LEFT,
        children: [
            new TextRun({
                text: String(text == null ? '' : text),
                bold: !!opts.bold,
                size: opts.size || (text === '' ? 6 : 22),
                font: 'Batang',
            })
        ]
    });
}

function cell(text, opts = {}) {
    const align = opts.align || AlignmentType.CENTER;
    const vPad = opts.vPad != null ? opts.vPad : 20;
    const hPad = opts.hPad != null ? opts.hPad : 45;
    return new TableCell({
        width: opts.widthTwip ? { size: opts.widthTwip, type: WidthType.DXA } : undefined,
        shading: opts.fill ? { type: 'clear', color: 'auto', fill: opts.fill } : undefined,
        margins: { top: vPad, bottom: vPad, left: hPad, right: hPad },
        verticalAlign: 'center',
        children: [p(text, {
            align,
            bold: opts.bold,
            size: opts.size || 18,
            line: opts.line || 220,
        })]
    });
}

// 주어진 값 배열 + 열 너비 배열로 TableRow 생성
function rowOf(texts, widths, rowOpts = {}) {
    return new TableRow({
        cantSplit: true,
        height: rowOpts.heightTwip ? { value: rowOpts.heightTwip, rule: HeightRule.ATLEAST } : undefined,
        children: texts.map((t, i) => cell(typeof t === 'string' ? t : t.text, {
            widthTwip: widths[i],
            bold: rowOpts.bold || (typeof t === 'object' && t.bold),
            fill: rowOpts.fill || (typeof t === 'object' && t.fill),
            size: rowOpts.size || (typeof t === 'object' && t.size),
            line: rowOpts.line,
            vPad: rowOpts.vPad,
            hPad: rowOpts.hPad,
        }))
    });
}

const TABLE_BORDERS = {
    top: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    bottom: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    left: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    right: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    insideHorizontal: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
    insideVertical: { style: BorderStyle.SINGLE, size: 6, color: '000000' },
};

// A4 세로 여백 20mm × 2 = 170mm 본문폭 = 9639 twip. 컬럼 비율로 분할.
// 연수기간(41조연수):24% | 일수:8% | 연수내용:28% | 연수장소:21% | 비고:19%
const PERIOD_COL_WIDTHS = [2313, 771, 2699, 2024, 1832]; // 합 9639

// 합계표 9열: 글자 수에 비례해 배분하여 '토·일·공휴일' 등이 한 줄에 여유 있게 들어가도록 함 (합 9639)
const SUMMARY_COL_WIDTHS = [940, 940, 1120, 1120, 940, 940, 1160, 1539, 940];

// 기간 행 수 + 달력 행 수에 따라 A4 1쪽에 맞도록 행 높이·간격 결정 (표 글씨는 최소 9pt = 18 half-pt 유지)
function pickLayoutProfile(periodCount, weekCount) {
    const totalRows = Math.max(1, periodCount) + weekCount * 2;
    if (totalRows >= 30) {
        return {
            marginTopMm: 10,
            marginBottomMm: 10,
            titleSize: 34,
            titleAfter: 40,
            introSize: 19,
            introLine: 220,
            introAfter: 50,
            periodFontSize: 18, // 9pt
            periodRowH: 215,
            sectionTitleSize: 22,
            sectionBefore: 60,
            sectionAfter: 40,
            calHeaderH: 210,
            calDateH: 190,
            calStatusH: 215,
            calFontSize: 18, // 9pt
            summaryGap: 60,
            summaryRowH: 225,
            summaryFontSize: 18, // 9pt
            cellLine: 195,
            vPad: 8,
            hPad: 36,
            sigBefore: 80,
            sigGap: 30,
            sigSize: 20,
            destBefore: 60,
            destSize: 23,
        };
    }
    if (totalRows >= 21) {
        return {
            marginTopMm: 13,
            marginBottomMm: 13,
            titleSize: 38,
            titleAfter: 80,
            introSize: 20,
            introLine: 240,
            introAfter: 80,
            periodFontSize: 18, // 9pt
            periodRowH: 270,
            sectionTitleSize: 24,
            sectionBefore: 100,
            sectionAfter: 60,
            calHeaderH: 250,
            calDateH: 215,
            calStatusH: 270,
            calFontSize: 18, // 9pt
            summaryGap: 90,
            summaryRowH: 270,
            summaryFontSize: 18, // 9pt
            cellLine: 210,
            vPad: 14,
            hPad: 40,
            sigBefore: 130,
            sigGap: 50,
            sigSize: 22,
            destBefore: 100,
            destSize: 25,
        };
    }
    return {
        marginTopMm: 15,
        marginBottomMm: 15,
        titleSize: 40,
        titleAfter: 120,
        introSize: 22,
        introLine: 250,
        introAfter: 120,
        periodFontSize: 19, // 9.5pt
        periodRowH: 330,
        sectionTitleSize: 26,
        sectionBefore: 150,
        sectionAfter: 80,
        calHeaderH: 290,
        calDateH: 240,
        calStatusH: 330,
        calFontSize: 18, // 9pt
        summaryGap: 120,
        summaryRowH: 310,
        summaryFontSize: 18, // 9pt
        cellLine: 220,
        vPad: 20,
        hPad: 45,
        sigBefore: 200,
        sigGap: 70,
        sigSize: 24,
        destBefore: 140,
        destSize: 26,
    };
}

function buildPeriodTable(fortyOnePeriods, sum41, prof) {
    const rows = [];
    const W = PERIOD_COL_WIDTHS;
    const common = {
        heightTwip: prof.periodRowH,
        size: prof.periodFontSize,
        line: prof.cellLine,
        vPad: prof.vPad,
        hPad: prof.hPad,
    };

    rows.push(rowOf(
        ['연수기간 (41조연수)', '일수', '연  수   내  용', '연 수 장 소', '비고(연락처)'],
        W, { ...common, bold: true, fill: 'D6D6D6' }
    ));
    const periodsForOutput41 = fortyOnePeriods.length > 0 ? fortyOnePeriods : [{ range: '', days: '' }];
    for (const raw of periodsForOutput41) {
        const pr = raw || {};
        rows.push(rowOf(
            [pr.range || '', pr.days === '' || pr.days == null ? '' : String(pr.days), pr.content || '', pr.place || '', pr.note || ''],
            W, common
        ));
    }
    rows.push(rowOf(
        ['계', String(sum41), '', '', ''],
        W, { ...common, bold: true, fill: 'F0F0F0' }
    ));

    return new Table({
        width: { size: 9639, type: WidthType.DXA },
        columnWidths: W,
        borders: TABLE_BORDERS,
        rows
    });
}

// 근무상황일람표 달력 (7열 균등, 주마다 날짜행 + 상태행)
function buildCalendarTable(weeks, prof) {
    const perCol = Math.floor(9639 / 7);
    const W = Array(7).fill(perCol);
    W[6] = 9639 - perCol * 6;
    const cellBase = { size: prof.calFontSize, line: prof.cellLine, vPad: prof.vPad, hPad: prof.hPad };

    const rows = [
        rowOf(['일', '월', '화', '수', '목', '금', '토'], W,
            { ...cellBase, bold: true, fill: 'D6D6D6', heightTwip: prof.calHeaderH }),
    ];
    for (const week of weeks) {
        rows.push(rowOf(week.map(d => ({ text: d.dateLabel, bold: true })), W,
            { ...cellBase, heightTwip: prof.calDateH, fill: 'FAFAFA' }));
        rows.push(rowOf(week.map(d => d.status), W,
            { ...cellBase, heightTwip: prof.calStatusH }));
    }
    return new Table({
        width: { size: 9639, type: WidthType.DXA },
        columnWidths: W,
        borders: TABLE_BORDERS,
        rows
    });
}

function buildSummaryTable(summary, prof) {
    const labels = ['근무', '출장', '출장연수', '41조연수', '연가', '기타', '근무/41조', '토·일·공휴일', '합계'];
    const values = [
        summary.work, summary.business, summary.businessTraining, summary.fortyOne,
        summary.leave, summary.other, summary.workForty, summary.weekendHoliday, summary.total
    ];
    const W = SUMMARY_COL_WIDTHS;
    const cellBase = {
        heightTwip: prof.summaryRowH,
        size: prof.summaryFontSize,
        line: prof.cellLine,
        vPad: prof.vPad,
        hPad: prof.hPad,
    };
    return new Table({
        width: { size: 9639, type: WidthType.DXA },
        columnWidths: W,
        borders: TABLE_BORDERS,
        rows: [
            rowOf(labels.map(l => ({ text: l })), W, { ...cellBase, bold: true, fill: 'E0EED1' }),
            rowOf(values.map(v => `(${toSummaryNumber(v)})일`), W, cellBase),
        ]
    });
}

async function generatePermitDocx(data) {
    data = data || {};
    const name = data.name || '';
    const school = data.school || '백암초등학교';
    const applyDate = data.applyDate || formatApplyDate(new Date());
    const position = data.position || '교사';

    const fortyOnePeriods = Array.isArray(data.fortyOnePeriods) ? data.fortyOnePeriods : buildFortyOnePeriods(data.days);
    const summary = (data.summary && typeof data.summary === 'object') ? data.summary : summarize(data.days, data.config);
    const weeks = buildCalendarWeeks(data.days, data.config);

    const sum41 = fortyOnePeriods.reduce((s, x) => s + toSummaryNumber(x && x.days), 0);
    const prof = pickLayoutProfile(fortyOnePeriods.length, weeks.length);

    const doc = new Document({
        creator: 'AIroom',
        title: `근무지 외 연수 허가원 - ${name}`,
        styles: {
            default: {
                document: { run: { font: 'Batang', size: 22 } }
            }
        },
        sections: [{
            properties: {
                page: {
                    size: {
                        orientation: PageOrientation.PORTRAIT,
                        width: convertMillimetersToTwip(210),
                        height: convertMillimetersToTwip(297),
                    },
                    margin: {
                        top: convertMillimetersToTwip(prof.marginTopMm),
                        bottom: convertMillimetersToTwip(prof.marginBottomMm),
                        left: convertMillimetersToTwip(20),
                        right: convertMillimetersToTwip(20),
                    }
                }
            },
            children: [
                p('근무지 외 연수 허가원', {
                    align: AlignmentType.CENTER,
                    bold: true,
                    size: prof.titleSize,
                    after: prof.titleAfter,
                }),
                p('교육공무원법 제41조 및 공무원 복무규정 등의 법규에 의거 다음과 같이 연수원을 제출하오니 허가하여 주시기 바랍니다.', {
                    size: prof.introSize,
                    line: prof.introLine,
                    after: prof.introAfter,
                }),
                buildPeriodTable(fortyOnePeriods, sum41, prof),
                p('휴가중 교원 근무상황일람표', {
                    align: AlignmentType.CENTER,
                    bold: true,
                    size: prof.sectionTitleSize,
                    before: prof.sectionBefore,
                    after: prof.sectionAfter,
                    keepNext: true,
                }),
                buildCalendarTable(weeks, prof),
                p('', { size: 4, line: prof.summaryGap }),
                buildSummaryTable(summary, prof),
                p(applyDate, {
                    align: AlignmentType.CENTER,
                    size: prof.sigSize,
                    before: prof.sigBefore,
                    keepNext: true,
                }),
                p(`직  ${position}    성명  ${name}  (인)`, {
                    align: AlignmentType.CENTER,
                    size: prof.sigSize,
                    before: prof.sigGap,
                    keepNext: true,
                }),
                p(`${school}장 귀하`, {
                    align: AlignmentType.CENTER,
                    bold: true,
                    size: prof.destSize,
                    before: prof.destBefore,
                }),
            ]
        }]
    });

    return await Packer.toBuffer(doc);
}

module.exports = {
    generatePermitDocx,
};
