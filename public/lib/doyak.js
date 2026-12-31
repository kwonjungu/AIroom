// 학습도약 계절학기 — 일자별 출석·수업 내용 기록 화면 (두 SPA 공용 단일 사본)
//  서버: lib/doyak.js. 저장 한 단위는 '반 + 날짜'이고, 고치면 1초 뒤 저절로 저장한다.
//  한글 양식 미리보기는 회의 앱의 한글 변환기(/zzoom/convert, rhwp)를 그대로 쓴다 → 한/글이 없는 PC·휴대폰에서도 보고 인쇄한다.
const HOST = () => window.CODOCS_HOST || {};
const toast = (m, t) => HOST().toast ? HOST().toast(m, t) : console.log(m);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const STATUS = [['', '·'], ['o', '○ 출석'], ['absent', '결석'], ['late', '지각'], ['early', '조퇴'], ['special', '특강'], ['camp', '캠프']];
const WD = '일월화수목금토', P4 = [0, 1, 2, 3];
const API = location.hostname.endsWith('github.io') ? 'https://a-iroom.vercel.app' : '';
let root, data = null, cls = '', date = '', rec = null, rev = 0, timer = 0, chain = Promise.resolve(), dirty = false, newSign, state = '', conflict = null, loading = null;

const $ = s => root.querySelector(s);
const admin = () => { try { return HOST().isAdmin || localStorage.getItem('airoom_auth_role') === 'admin'; } catch (e) { return !!HOST().isAdmin; } };
const cfg = () => data && data.config;
const dayLabel = d => { const [y, m, x] = d.split('-').map(Number); return `${m}/${x}(${WD[new Date(y, m - 1, x).getDay()]})`; };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const clone = v => JSON.parse(JSON.stringify(v));

async function call(method, path, body) {
    const r = await fetch('/api/doyak' + path, { method, headers: { 'Content-Type': 'application/json', 'X-Auth-Token': HOST().authToken || '' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(r.status === 401 ? '로그인이 끝났습니다. 다시 로그인해 주세요.' : j.error || '서버에 연결하지 못했습니다.'), { status: r.status, current: j.current });
    return j;
}

/* ── 기록 한 장 ── */
function blank() {
    const c = cfg().classes[cls], p = P4.map(() => ({ content: '', att: {}, notes: {} }));
    c.special.filter(x => x.date === date).forEach(x => x.periods.forEach(n => { p[n - 1].att[x.name] = x.kind; }));
    return { teacher: c.teachers[date] || '', periods: p, hasSign: false };
}
function pick(c, d) {
    cls = c; date = d; dirty = false; newSign = undefined; conflict = null; state = '';
    const saved = data.records[`${c}|${d}`];
    rec = saved ? clone(saved) : blank(); rev = saved ? saved.rev : 0;
    try { localStorage.setItem('airoom_doyak_class', c); } catch (e) {}
}
// 그날 기록이 얼마나 찼는지: 0 안 씀, 1 쓰는 중, 2 다 씀(모든 학생 출결 + 네 교시 내용)
function progress(c, d) {
    const r = data.records[`${c}|${d}`]; if (!r) return 0;
    return r.periods.every(p => p.content.trim() && cfg().classes[c].students.every(s => p.att[s.name])) ? 2 : 1;
}
function changed() {
    dirty = true; conflict ? 0 : setState('저장 대기 중'); clearTimeout(timer);
    if (!conflict) timer = setTimeout(save, 1000);
}
function setState(t, bad) { state = t; const e = root && $('.dy-state'); if (e) { e.textContent = t; e.classList.toggle('bad', !!bad); } }
function save() { clearTimeout(timer); return (chain = chain.then(doSave, doSave)); }
async function doSave() {
    if (!dirty || conflict || !rec) return !dirty;
    const key = `${cls}|${date}`, at = [cls, date], sign = newSign, target = rec;
    dirty = false; setState('저장 중');
    try {
        const out = await call('PATCH', `/records/${encodeURIComponent(at[0])}/${at[1]}`, { rev, teacher: target.teacher, periods: target.periods, ...(sign !== undefined ? { sign } : {}) });
        data.records[key] = out;
        if (rec === target) { rev = out.rev; target.hasSign = out.hasSign; if (newSign === sign) newSign = undefined; setState(dirty ? '저장 대기 중' : `저장됨 ${new Date().toTimeString().slice(0, 5)}`); drawDays(); drawSign(); }
        return true;
    } catch (e) {
        if (rec !== target) { toast(e.message, 'error'); return false; }
        dirty = true;
        if (e.status === 409 && 'current' in e && e.current !== undefined) { conflict = { current: e.current }; setState('저장하지 못함', true); drawConflict(); }
        else { setState('저장하지 못함', true); toast(e.message + ' 내용은 화면에 남아 있습니다.', 'error'); }
        return false;
    }
}
// 다른 날·다른 반으로 옮기거나 파일을 만들기 전에 먼저 저장한다. 저장하지 못하면 옮기지 않는다.
async function settle() {
    if (!dirty) { await chain; if (!dirty) return true; }
    await save(); if (dirty && !conflict) await save();
    if (dirty) toast('저장하지 못한 내용이 있어 멈췄습니다. 먼저 저장해 주세요.', 'error');
    return !dirty;
}

/* ── 화면 ── */
function style() {
    if (document.getElementById('dyStyle')) return;
    const s = document.createElement('style'); s.id = 'dyStyle';
    s.textContent = `
#page-doyak{--dy-line:var(--border,#ddd)}
.dy h2{font-size:22px;margin:0;color:var(--text)}
.dy-top,.dy-bar{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:14px}
.dy-top .dy-sp,.dy-bar .dy-sp{flex:1}
.dy button,.dy-modal button{font:inherit;font-size:14px;min-height:40px;padding:6px 14px;border:1px solid var(--dy-line,#ddd);background:var(--card-bg,#fff);color:var(--text);border-radius:var(--radius,4px);cursor:pointer}
.dy button.on,.dy button.main,.dy-modal button.main{background:var(--primary);border-color:var(--primary);color:#fff;font-weight:700}
.dy button:disabled{opacity:.5;cursor:default}
.dy button:focus-visible,.dy select:focus-visible,.dy textarea:focus-visible,.dy input:focus-visible,.dy-modal :focus-visible{outline:2px solid var(--primary);outline-offset:1px}
.dy-days{display:flex;gap:6px;overflow-x:auto;padding-bottom:6px;margin-bottom:14px}
.dy-days button{flex:0 0 auto;display:flex;flex-direction:column;align-items:center;line-height:1.35;padding:6px 12px}
.dy-days small{font-size:12px;font-weight:400}
.dy-state{font-size:13px;color:var(--text-light)}.dy-state.bad{color:#b8322a;font-weight:700}
.dy-box{border:1px solid var(--dy-line);background:var(--card-bg,#fff);padding:14px;margin-bottom:16px;border-radius:var(--radius,4px)}
.dy-box h3{font-size:16px;margin:0 0 10px}
.dy-warn{border-color:#b8322a}
.dy-scroll{overflow-x:auto}
.dy table{border-collapse:collapse;width:100%;font-size:14px}
.dy th,.dy td{border:1px solid var(--dy-line);padding:4px 6px;text-align:center}
.dy thead th{background:var(--surface-soft,#f5f5f5);font-weight:700;white-space:nowrap}
.dy tbody th{position:sticky;left:0;z-index:1;background:var(--card-bg,#fff);white-space:nowrap;text-align:left;font-weight:600}
.dy tbody th small{display:block;font-weight:400;color:var(--text-light);white-space:normal;max-width:180px}
.dy select,.dy input,.dy textarea,.dy-modal textarea{font:inherit;font-size:14px;color:var(--text);background:var(--card-bg,#fff);border:1px solid var(--dy-line,#ddd);border-radius:3px;padding:7px 8px;box-sizing:border-box}
.dy td select{width:100%;min-width:82px;min-height:38px;padding:4px}
.dy td select.absent,.dy td select.late,.dy td select.early{color:#b8322a;font-weight:700}
.dy td select.special,.dy td select.camp{color:var(--primary);font-weight:700}
.dy-pers{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,420px),1fr));gap:14px}
.dy-pers label{display:block;font-weight:700;font-size:14px;margin-bottom:5px}
.dy-pers textarea{width:100%;min-height:110px;resize:vertical}
.dy details{margin-top:6px}.dy summary{cursor:pointer;font-size:13px;color:var(--text-light);padding:6px 0}
.dy details input{width:100%}.dy details div{display:grid;grid-template-columns:72px 1fr;gap:6px;align-items:center;margin-bottom:5px;font-size:13px}
.dy-pad{display:block;width:100%;max-width:420px;height:150px;border:1px dashed var(--text-light);background:#fff;touch-action:none;margin-bottom:8px}
.dy-modal{position:fixed;inset:0;z-index:10000;background:rgba(0,0,0,.55);display:flex;flex-direction:column}
.dy-modal header{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:10px 14px;background:var(--card-bg,#fff);color:var(--text)}
.dy-modal header b{flex:1;min-width:140px}
.dy-modal main{flex:1;overflow:auto;padding:14px;text-align:center;color:#fff}
.dy-modal main img{width:100%;max-width:820px;background:#fff;margin:0 auto 14px;display:block}
.dy-modal .dy-setup{max-width:820px;margin:0 auto;background:var(--card-bg,#fff);color:var(--text);padding:16px;text-align:left}
.dy-modal textarea{width:100%;height:52vh;font-family:Consolas,'D2Coding',monospace;line-height:1.6}
.dy-print{display:none}
@media print{body.dy-printing>*:not(.dy-print){display:none!important}body.dy-printing{background:#fff!important;margin:0!important;padding:0!important}body.dy-printing .dy-print{display:block}
.dy-print img{display:block;width:210mm;height:296.5mm;break-after:page}.dy-print img:last-child{break-after:auto}}`;
    document.head.appendChild(s);
}
function draw() {
    if (!cfg()) {
        root.innerHTML = `<div class="dy"><div class="dy-top"><h2>학습도약 계절학기</h2><span class="dy-sp"></span></div><div class="dy-box"><p>아직 명단이 없습니다. ${admin() ? '아래 버튼을 눌러 날짜와 학생 명단을 넣어 주세요.' : '관리자 코드로 로그인한 분이 명단을 먼저 넣어야 합니다.'}</p>${admin() ? '<button class="main" data-a="setup">명단 설정</button>' : ''}</div></div>`;
        return;
    }
    const c = cfg().classes[cls];
    root.innerHTML = `<div class="dy">
<div class="dy-top"><h2>학습도약 계절학기</h2><span class="dy-sp"></span>${Object.entries(cfg().classes).map(([k, v]) => `<button data-a="cls" data-v="${esc(k)}" class="${k === cls ? 'on' : ''}" aria-pressed="${k === cls}">${esc(v.label)}${v.grades ? ' ' + esc(v.grades) : ''}</button>`).join('')}${admin() ? '<button data-a="setup">명단 설정</button>' : ''}</div>
<div class="dy-days" role="group" aria-label="날짜"></div>
<div class="dy-conflict"></div>
<div class="dy-bar"><b>${esc(dayLabel(date))} ${esc(c.label)}${c.room ? ' · ' + esc(c.room) : ''}</b><span class="dy-state" role="status">${esc(state)}</span><span class="dy-sp"></span>
<button data-a="save">저장</button><button data-a="prev" class="main">한글 양식 보기·인쇄</button><button data-a="down">한글 파일 받기</button><button data-a="all">${esc(c.label)} 전체 날짜 받기</button></div>
<div class="dy-box"><div class="dy-bar" style="margin-bottom:10px"><h3 style="margin:0">출석</h3><span class="dy-sp"></span><button data-a="allo" class="main">빈칸 모두 출석</button></div>
<div class="dy-scroll"><table><thead><tr><th>학생</th>${P4.map(i => `<th>${i + 1}교시<br>${esc(cfg().subjects[i])}</th>`).join('')}<th>하루 전체</th></tr></thead><tbody>${c.students.map((s, n) => `<tr><th scope="row">${esc(s.grade)}${s.grade.length === 1 ? '학년' : ''} ${esc(s.name)}${s.memo ? `<small>${esc(s.memo)}</small>` : ''}</th>${P4.map(i => `<td>${sel(s.name, rec.periods[i].att[s.name] || '', `data-n="${n}" data-p="${i}"`, `${i + 1}교시`)}</td>`).join('')}<td>${sel(s.name, '', `data-n="${n}" data-p="all"`, '하루 전체', '선택')}</td></tr>`).join('')}</tbody></table></div></div>
<div class="dy-box"><h3>수업 내용</h3><div class="dy-pers">${P4.map(i => `<div><label for="dyC${i}">${i + 1}교시 ${esc(cfg().times[i].join('~'))} ${esc(cfg().subjects[i])}</label><textarea id="dyC${i}" data-c="${i}" maxlength="1000" placeholder="예: 받침 있는 낱말 읽기">${esc(rec.periods[i].content)}</textarea>
<details${Object.keys(rec.periods[i].notes).length ? ' open' : ''}><summary>학생별로 따로 쓰기</summary>${c.students.map((s, n) => `<div><span>${esc(s.name)}</span><input data-note="${i}" data-n="${n}" maxlength="200" aria-label="${i + 1}교시 ${esc(s.name)} 내용" value="${esc(rec.periods[i].notes[s.name] || '')}"></div>`).join('')}</details></div>`).join('')}</div></div>
<div class="dy-box"><h3>지도교사</h3><div class="dy-bar"><label for="dyT">이름</label><input id="dyT" data-t maxlength="30" value="${esc(rec.teacher)}"><span class="dy-signst"></span></div><canvas class="dy-pad" width="840" height="300" aria-label="서명 칸"></canvas><button data-a="sign">이 서명 넣기</button> <button data-a="signclr">지우기</button></div>
</div>`;
    drawDays(); drawConflict(); drawSign(); pad($('.dy-pad'));
}
const sel = (name, v, attr, label, first) => `<select ${attr} class="${v}" aria-label="${esc(name)} ${label}">${STATUS.map(([k, t]) => `<option value="${k}"${k === v ? ' selected' : ''}>${k === '' && first ? first : t}</option>`).join('')}</select>`;
function drawDays() {
    const e = $('.dy-days'); if (!e) return;
    e.innerHTML = cfg().days.map(d => `<button data-a="day" data-v="${d}" class="${d === date ? 'on' : ''}" aria-pressed="${d === date}">${dayLabel(d)}<small>${['미작성', '작성 중', '완료'][progress(cls, d)]}</small></button>`).join('');
    const on = e.querySelector('.on'); if (on) e.scrollLeft = on.offsetLeft - e.offsetLeft - 40;
}
function drawSign() { const e = $('.dy-signst'); if (e) e.textContent = newSign ? '서명 저장 중' : rec.hasSign ? '서명 있음' : '서명 없음'; }
function drawConflict() {
    const e = $('.dy-conflict'); if (!e) return;
    e.innerHTML = conflict ? `<div class="dy-box dy-warn" role="alert"><h3>다른 곳에서 먼저 저장한 내용이 있습니다</h3><p>어느 쪽을 남길지 골라 주세요.</p><button data-a="theirs">저장된 내용 불러오기</button> <button data-a="mine">지금 화면 내용으로 저장</button></div>` : '';
}

/* ── 서명 ── */
let drawn = false;
function pad(cv) {
    const g = cv.getContext('2d'); g.lineWidth = 6; g.lineCap = g.lineJoin = 'round'; g.strokeStyle = '#1b1f3b'; drawn = false;
    let on = false; const at = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * cv.width / r.width, (e.clientY - r.top) * cv.height / r.height]; };
    cv.onpointerdown = e => { e.preventDefault(); cv.setPointerCapture(e.pointerId); on = drawn = true; const [x, y] = at(e); g.beginPath(); g.moveTo(x, y); g.lineTo(x + .1, y); g.stroke(); };
    cv.onpointermove = e => { if (on) { g.lineTo(...at(e)); g.stroke(); } };
    cv.onpointerup = cv.onpointercancel = () => { on = false; };
}
function trimmed(cv) { // 쓴 부분만 잘라 높이 135px 이하로
    const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let a = cv.width, b = cv.height, x1 = -1, y1 = -1;
    for (let y = 0; y < cv.height; y++) for (let x = 0; x < cv.width; x++) if (d[(y * cv.width + x) * 4 + 3] > 20) { a = Math.min(a, x); x1 = Math.max(x1, x); b = Math.min(b, y); y1 = Math.max(y1, y); }
    if (x1 < 0) return null;
    a = Math.max(0, a - 8); b = Math.max(0, b - 8); const w = Math.min(cv.width, x1 + 9) - a, h = Math.min(cv.height, y1 + 9) - b, k = Math.min(1, 135 / h, 400 / w), o = document.createElement('canvas');
    o.width = Math.max(1, Math.round(w * k)); o.height = Math.max(1, Math.round(h * k)); o.getContext('2d').drawImage(cv, a, b, w, h, 0, 0, o.width, o.height);
    return o.toDataURL('image/png');
}

/* ── 한글 양식 ── */
async function file(d) {
    if (!(await settle())) return null;
    const r = await fetch(`/api/doyak/hwpx?cls=${encodeURIComponent(cls)}${d ? '&date=' + d : ''}`, { headers: { 'X-Auth-Token': HOST().authToken || '' } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || '한글 파일을 만들지 못했습니다.');
    return new File([await r.blob()], `학습도약 운영 기록부_${cfg().classes[cls].label}_${d || '전체'}.hwpx`, { type: 'application/hwp+zip' });
}
function download(f) { const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = f.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
function modal(title, buttons) {
    const m = document.createElement('div'), back = document.activeElement; m.className = 'dy-modal'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-modal', 'true'); m.setAttribute('aria-label', title);
    m.innerHTML = `<header><b>${esc(title)}</b>${buttons}<button data-m="close">닫기</button></header><main></main>`;
    const urls = [], esck = e => { if (e.key === 'Escape') close(); }, close = () => { m.remove(); urls.forEach(u => URL.revokeObjectURL(u)); document.removeEventListener('keydown', esck); if (back && back.isConnected) back.focus(); };
    document.addEventListener('keydown', esck); m.querySelector('[data-m=close]').onclick = close; document.body.appendChild(m); m.querySelector('[data-m=close]').focus();
    return { m, main: m.querySelector('main'), close, urls };
}
async function preview() {
    if (!(await settle())) return;
    const v = modal(`${dayLabel(date)} ${cfg().classes[cls].label} 운영 기록부`, '<button data-m="print" class="main" disabled>인쇄·PDF 저장</button><button data-m="down" disabled>한글 파일 받기</button>');
    const msg = t => { v.main.textContent = t; }, b = k => v.m.querySelector(`[data-m=${k}]`);
    msg('한글 양식을 만드는 중입니다.');
    try {
        const f = await file(date); if (!f) return v.close();
        b('down').disabled = false; b('down').onclick = () => download(f);
        const { convert } = await import(API + '/zzoom/convert/index.js');
        const out = await convert(f, { onProgress: p => { if (v.m.isConnected && p.message) msg(p.message); } });
        if (!v.m.isConnected) return;
        v.main.textContent = '';
        out.pages.forEach((p, i) => { const u = URL.createObjectURL(p.blob), im = new Image(); v.urls.push(u); im.src = u; im.alt = `${i + 1}쪽`; v.main.appendChild(im); });
        b('print').disabled = false; b('print').onclick = () => print([...v.main.querySelectorAll('img')]);
    } catch (e) { console.error(e); msg(`미리보기를 만들지 못했습니다. ${b('down').disabled ? e.message : '위의 한글 파일 받기로 받아 주세요.'}`); }
}
async function print(imgs) {
    const box = document.createElement('div'), st = document.createElement('style'); box.className = 'dy-print'; st.textContent = '@page{size:A4 portrait;margin:0}';
    imgs.forEach(i => box.appendChild(i.cloneNode())); document.head.appendChild(st); document.body.appendChild(box); document.body.classList.add('dy-printing');
    await Promise.all([...box.children].map(i => i.decode().catch(() => {})));
    window.addEventListener('afterprint', () => { box.remove(); st.remove(); document.body.classList.remove('dy-printing'); }, { once: true });
    window.print();
}

/* ── 명단 설정(관리자) ── */
const SAMPLE = `제목: 2026학년도 겨울 학습도약 계절학기 운영 기록부
날짜: 2027-01-04, 2027-01-05
시간: 09:00-09:40, 09:40-10:20, 10:30-11:10, 11:10-11:50
과목: 국어, 국어, 수학, 수학

[A반] 1~3학년 | 3학년 교실
1 홍길동
2 김하늘 | 화요일은 조금 늦게 옴
교사 이선생: 2027-01-04, 2027-01-05
특강 홍길동: 2027-01-05 | 3, 4교시
캠프 김하늘: 2027-01-05 | 1, 2, 3, 4교시`;
async function setup() {
    if (cfg() && !(await settle())) return;
    let text; try { text = (await call('GET', '/setup')).text; } catch (e) { return toast(e.status === 403 ? '관리자 코드로 로그인해야 합니다.' : e.message, 'error'); }
    const v = modal('명단 설정', '<button data-m="ok" class="main">저장</button>');
    v.main.innerHTML = '<div class="dy-setup"><p>아래 글을 고치거나 통째로 붙여 넣은 뒤 저장해 주세요. 학생은 "학년 이름" 한 줄씩 씁니다. 이미 쓴 출석과 수업 내용은 지워지지 않습니다.</p><textarea spellcheck="false" aria-label="명단 설정 글"></textarea><p role="alert" style="color:#b8322a;font-weight:700"></p></div>';
    const ta = v.main.querySelector('textarea'), err = v.main.querySelector('[role=alert]'), ok = v.m.querySelector('[data-m=ok]'); ta.value = text || SAMPLE; ta.focus();
    ok.onclick = async () => {
        ok.disabled = true; err.textContent = '';
        try { data = await call('POST', '/setup', { text: ta.value }); v.close(); start(); toast('명단을 저장했습니다.', 'success'); } catch (e) { err.textContent = e.message; ok.disabled = false; }
    };
}

/* ── 누르기·쓰기 ── */
const ACT = {
    cls: async v => { if (v !== cls && await settle()) { pick(v, date); draw(); } },
    day: async v => { if (v !== date && await settle()) { pick(cls, v); draw(); } },
    save: async () => { if (!dirty) return toast('이미 모두 저장되어 있습니다.', 'success'); if (await save()) toast('저장했습니다.', 'success'); },
    allo: () => { cfg().classes[cls].students.forEach(s => rec.periods.forEach(p => { if (!p.att[s.name]) p.att[s.name] = 'o'; })); changed(); draw(); },
    prev: preview,
    down: async () => { const f = await file(date); if (f) download(f); },
    all: async () => { const f = await file(''); if (f) download(f); },
    sign: () => { const png = drawn && trimmed($('.dy-pad')); if (!png) return toast('서명 칸에 먼저 서명해 주세요.', 'error'); if (!rec.teacher.trim()) return toast('지도교사 이름을 먼저 써 주세요.', 'error'); newSign = png; drawSign(); changed(); save(); },
    signclr: () => { const c = $('.dy-pad'); c.getContext('2d').clearRect(0, 0, c.width, c.height); drawn = false; if (rec.hasSign || newSign) { newSign = null; rec.hasSign = false; drawSign(); changed(); } },
    theirs: () => { const k = `${cls}|${date}`; if (conflict.current) data.records[k] = conflict.current; else delete data.records[k]; pick(cls, date); draw(); },
    mine: () => { rev = conflict.current ? conflict.current.rev : 0; conflict = null; drawConflict(); dirty = true; save(); },
    setup
};
function bind() {
    root.addEventListener('click', async e => {
        const b = e.target.closest('button[data-a]'); if (!b || b.disabled) return;
        b.disabled = true; try { await ACT[b.dataset.a](b.dataset.v); } catch (x) { console.error(x); toast(x.message, 'error'); } finally { b.disabled = false; }
    });
    root.addEventListener('change', e => {
        const t = e.target; if (t.tagName !== 'SELECT') return;
        const name = cfg().classes[cls].students[+t.dataset.n].name, set = i => { if (t.value) rec.periods[i].att[name] = t.value; else delete rec.periods[i].att[name]; };
        if (t.dataset.p === 'all') { if (!t.value) return; P4.forEach(i => { set(i); const s = root.querySelector(`select[data-n="${t.dataset.n}"][data-p="${i}"]`); s.value = s.className = t.value; }); t.value = ''; }
        else { set(+t.dataset.p); t.className = t.value; }
        changed();
    });
    root.addEventListener('input', e => {
        const t = e.target, d = t.dataset;
        if (d.c !== undefined) rec.periods[+d.c].content = t.value;
        else if (d.note !== undefined) { const n = cfg().classes[cls].students[+d.n].name, o = rec.periods[+d.note].notes; if (t.value.trim()) o[n] = t.value; else delete o[n]; }
        else if (d.t !== undefined) { rec.teacher = t.value; if (rec.hasSign) { rec.hasSign = false; newSign = null; drawSign(); toast('지도교사가 바뀌어 서명을 지웠습니다. 다시 서명해 주세요.'); } }
        else return;
        changed();
    });
    window.addEventListener('beforeunload', e => { if (dirty) { save(); e.preventDefault(); e.returnValue = ''; } });
    document.addEventListener('visibilitychange', () => { if (document.hidden && dirty) save(); });
}
function start() {
    if (cfg()) {
        const ids = Object.keys(cfg().classes), days = cfg().days, t = today(); let last = cls; try { last = last || localStorage.getItem('airoom_doyak_class'); } catch (e) {}
        pick(ids.includes(last) ? last : ids[0], days.includes(date) ? date : days.includes(t) ? t : days.find(d => d > t) || days[days.length - 1]);
    }
    draw();
}
export function open(el) {
    if (!root) { root = el; style(); bind(); }
    if (dirty || conflict) return Promise.resolve();   // 저장하지 못한 내용이 있으면 새로 읽어 덮지 않는다
    if (!data) root.innerHTML = '<div class="dy"><p>불러오는 중입니다.</p></div>';
    return loading ||= call('GET', '').then(d => { if (dirty || conflict) return; data = d; start(); })
        .catch(e => { if (!data) { root.innerHTML = `<div class="dy"><div class="dy-box"><p>${esc(e.message)}</p><button data-a="retry">다시 불러오기</button></div></div>`; ACT.retry = () => open(root); } else toast(e.message, 'error'); })
        .finally(() => { loading = null; });
}
