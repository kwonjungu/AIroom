// 학습도약 계절학기 운영 기록부(출석·수업 내용) HWPX — 학교 운영계획서 붙임1 양식을 그대로 쓴다.
// 하루 1쪽: 4교시 × 학생 수만큼 행을 만들고, 차시·일자·시간·수업 내용·지도교사 칸은 교시마다 세로로 합친다.
// 표 전체 높이를 고정하고 학생 수에 맞춰 행 높이와 글자 크기를 정하므로 학생이 늘어도 쪽이 넘치지 않는다.
const crypto = require('crypto');
const { substituteHwpx, loadTemplate, xmlEscape, decodeSignaturePng, signaturePicXml, approxTextWidth } = require('./hwpx');

const TEMPLATE = 'doyak-record-template.hwpx';
const BODY_H = 61600;                       // 머리행을 뺀 본문 높이(4교시 합). A4 본문 70012 에서 제목·머리행을 뺀 값보다 조금 작게
const COL_W = [2274, 4255, 3689, 4538, 4821, 4821, 16707, 6519];
const SIZES = [[1000, 125], [900, 126], [800, 127], [700, 128], [600, 129]]; // 글자 크기 → 템플릿 header 의 charPr id
const P_CENTER = 109, P_LEFT = 110;         // 줄 간격 110% 가운데 / 130% 왼쪽
const WD = '일월화수목금토';
const STATUS = { o: '○', absent: '결석', late: '지각', early: '조퇴', special: '특강', camp: '캠프' };

const charId = size => (SIZES.find(([s]) => s <= size) || SIZES[SIZES.length - 1])[1];
function para(text, cp, pp, extra = '') {
    const t = String(text == null ? '' : text);
    const run = t || extra ? `<hp:run charPrIDRef="${cp}">${t ? `<hp:t>${xmlEscape(t)}</hp:t>` : ''}${extra}</hp:run>` : `<hp:run charPrIDRef="${cp}"/>`;
    return `<hp:p id="2147483648" paraPrIDRef="${pp}" styleIDRef="0" pageBreak="0" columnBreak="0" merged="0">${run}</hp:p>`;
}
function cell({ col, row, span = 1, h, bf, body, tight }) {
    const m = tight ? 0 : 141;
    return `<hp:tc name="" header="0" hasMargin="${tight ? 1 : 0}" protect="0" editable="0" dirty="0" borderFillIDRef="${bf}">`
        + `<hp:subList id="" textDirection="HORIZONTAL" lineWrap="BREAK" vertAlign="CENTER" linkListIDRef="0" linkListNextIDRef="0" textWidth="0" textHeight="0" hasTextRef="0" hasNumRef="0">${body}</hp:subList>`
        + `<hp:cellAddr colAddr="${col}" rowAddr="${row}"/><hp:cellSpan colSpan="1" rowSpan="${span}"/><hp:cellSz width="${COL_W[col]}" height="${h}"/>`
        + `<hp:cellMargin left="${tight ? 141 : 510}" right="${tight ? 141 : 510}" top="${m}" bottom="${m}"/></hp:tc>`;
}

// 수업 내용이 칸 안에 들어가는 가장 큰 글자 크기를 고른다. 600 으로도 넘치면 끝을 줄이고 '…' 을 붙인다.
function fitContent(lines, width, height) {
    const count = size => lines.reduce((n, l) => n + Math.max(1, Math.ceil(approxTextWidth(l, size) * 1.08 / width)), 0);
    for (const [size] of SIZES) if (count(size) * size * 1.3 <= height) return { size, lines };
    const size = 600, max = Math.floor(height / (size * 1.3)), out = [];
    let used = 0;
    for (const l of lines) {
        const need = Math.max(1, Math.ceil(approxTextWidth(l, size) * 1.08 / width));
        if (used + need > max - 1) { out.push('…'); break; }
        out.push(l); used += need;
    }
    return { size, lines: out };
}
function dateLabel(iso) {
    const [y, m, d] = iso.split('-').map(Number);
    return `${y}. ${m}. ${d}. (${WD[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]})`;
}

// page: { date, startNo, title, times:[[s,e]×4], students:[{grade,name}], teacher, periods:[{content,att:{이름:상태},notes:{이름:글}}×4], signId? }
function bodyRows(page, sign) {
    const st = page.students, n = Math.max(2, st.length), rowH = Math.floor(BODY_H / (4 * n)), spanH = rowH * n;
    const nameSize = Math.min(1000, Math.floor((rowH - 60) / 100) * 100), tight = rowH < 2000;
    const out = [];
    for (let p = 0; p < 4; p++) {
        const rec = page.periods[p] || {}, att = rec.att || {}, notes = rec.notes || {};
        const [L, M, R] = p === 0 ? [60, 61, 62] : p === 3 ? [74, 27, 75] : [69, 5, 70];
        const raw = String(rec.content || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
        st.forEach(s => { if (notes[s.name]) raw.push(`${s.name}: ${String(notes[s.name]).replace(/\s+/g, ' ').trim()}`); });
        const fit = fitContent(raw, COL_W[6] - 1020, spanH - 400);
        for (let i = 0; i < n; i++) {
            const row = 2 + p * n + i, s = st[i], big = { row, span: n, h: spanH }, c = charId(1000);
            const [a, b, d] = i === n - 1 ? (p === 3 ? [76, 77, 78] : [66, 67, 68]) : p === 0 && i === 0 ? [63, 64, 65] : [71, 72, 73];
            const small = (col, bf, text) => cell({ col, row, h: rowH, bf, tight, body: para(text, charId(nameSize), P_CENTER) });
            let tr = '';
            if (i === 0) {
                tr += cell({ ...big, col: 0, bf: L, body: para(page.startNo + p, c, P_CENTER) });
                tr += cell({ ...big, col: 1, bf: M, body: para(dateLabel(page.date), c, P_CENTER) });
                tr += cell({ ...big, col: 2, bf: R, body: [page.times[p][0], '-', page.times[p][1]].map(t => para(t, c, P_CENTER)).join('') });
            }
            tr += small(3, a, s && s.grade) + small(4, b, s && s.name) + small(5, d, s && STATUS[att[s.name]]);
            if (i === 0) {
                tr += cell({ ...big, col: 6, bf: L, body: (fit.lines.length ? fit.lines : ['']).map(t => para(t, charId(fit.size), P_LEFT)).join('') });
                const pic = sign ? para('', c, P_CENTER, sign(p)) : '';
                tr += cell({ ...big, col: 7, bf: R, body: para(page.teacher || '', c, P_CENTER) + pic });
            }
            out.push(`<hp:tr>${tr}</hp:tr>`);
        }
    }
    return { xml: out.join(''), rowCnt: 2 + 4 * n, height: 4044 + spanH * 4 };
}

async function generateRecords(pages) {
    if (!pages.length) throw new Error('만들 기록이 없습니다.');
    const signs = new Map(); // 같은 그림은 한 번만 넣는다
    pages.forEach(pg => {
        const buf = decodeSignaturePng(pg.sign);
        if (!buf) return;
        const md5 = crypto.createHash('md5').update(buf).digest('base64');
        if (!signs.has(md5)) signs.set(md5, { id: 'sign' + (signs.size + 1), buf, md5 });
        pg.signRef = signs.get(md5);
    });
    let picNo = 1700000000;
    const transform = xml => {
        const at = xml.indexOf('<hp:p '), end = xml.lastIndexOf('</hs:sec>');
        const cut = xml.indexOf('<hp:p id="0"', at + 10);
        const tightP = s => s.replace('paraPrIDRef="76"', `paraPrIDRef="${P_CENTER}"`); // 양식의 200% 줄 간격이면 표가 다음 쪽으로 밀린다
        const first = tightP(xml.slice(at, cut)), second = tightP(xml.slice(cut, end));
        const rows = second.split(/(?=<hp:tr>)/), headRows = rows.slice(1, 3).join(''), open = rows[0], close = second.slice(second.lastIndexOf('</hp:tr>') + 8);
        return xml.slice(0, at) + pages.map((pg, i) => {
            const tid = 1500000000 + i * 10;
            let t = first.replace(/<hp:t>[^<]*운영 기록부[^<]*<\/hp:t>/, () => `<hp:t>${xmlEscape(pg.title)}</hp:t>`)
                .replace(/<hp:linesegarray>[\s\S]*?<\/hp:linesegarray>/g, '').replace(/<hp:tbl id="\d+"/, `<hp:tbl id="${tid}"`);
            if (i) t = t.replace(/<hp:run charPrIDRef="24"><hp:secPr[\s\S]*?<\/hp:run>/, '').replace('pageBreak="0"', 'pageBreak="1"');
            const sign = pg.signRef ? () => signaturePicXml(pg.signRef.id, pg.signRef.buf, { prefix: '', paraWidth: 0, fontSize: 1000 })
                .replace(/<hp:pic id="\d+"/, () => `<hp:pic id="${picNo++}"`).replace(/instid="\d+"/, () => `instid="${picNo++}"`)
                .replace('textWrap="IN_FRONT_OF_TEXT"', 'textWrap="TOP_AND_BOTTOM"').replace('treatAsChar="0"', 'treatAsChar="1"')
                .replace(/horzOffset="\d+"/, 'horzOffset="0"').replace('vertAlign="CENTER"', 'vertAlign="TOP"').replace('allowOverlap="1"', 'allowOverlap="0"') : null;
            const b = bodyRows(pg, sign);
            const o = open.replace(/<hp:tbl id="\d+"/, `<hp:tbl id="${tid + 1}"`).replace(/rowCnt="\d+"/, `rowCnt="${b.rowCnt}"`).replace(/(<hp:sz [^>]*height=")\d+/, `$1${b.height}`);
            return t + o + headRows + b.xml + close;
        }).join('') + '</hs:sec>';
    };
    return substituteHwpx(loadTemplate(TEMPLATE), null, transform, {
        addFiles: [...signs.values()].map(s => ({ name: `BinData/${s.id}.png`, data: s.buf })),
        hpfTransform: h => h.replace('</opf:manifest>', () => [...signs.values()].map(s => `<opf:item id="${s.id}" href="BinData/${s.id}.png" media-type="image/png" isEmbeded="1" hashkey="${s.md5}"/>`).join('') + '</opf:manifest>'),
    });
}

module.exports = { generateRecords, fitContent, dateLabel, STATUS };
