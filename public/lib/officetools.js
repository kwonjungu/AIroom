// 문서 도구(PDF 도구 탭) — 이음오피스의 PDF 기능과 문서 변환기를 브라우저 안에서만 돌린다. 파일은 서버로 가지 않는다.
//   open('edit')    PDF 글자 고치기: 쪽 위의 글자를 눌러 고치고, 글자를 넣고, 가린다.
//   open('pages')   쪽 관리: 여러 PDF·그림의 쪽을 끌어서 순서 바꾸기, 돌리기, 지우기, 빈 쪽 넣기, 골라 저장.
//   open('toword')  PDF → 워드(.docx): 글을 문단으로 묶고 큰 글자는 제목으로. 글자 없는 쪽은 그림으로.
//   open('toexcel') PDF → 엑셀(.xlsx): 글자 위치로 칸을 나눠 표로.
//   open('toppt')   PDF → 파워포인트(.pptx): 쪽을 그림으로, 또는 고칠 수 있는 글상자로.
//   open('convert') 문서 변환기: 한글(HWP·HWPX)·파워포인트·PDF·그림 → PDF 또는 그림. 회의진행 앱(쭘)의 변환 엔진을 그대로 쓴다.
// SPA 쪽에는 카드와 window.otOpen 로더만 있다(codocs 와 같은 방식, 두 SPA 공통 파일).

const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
const LIB = {
  jszip: 'https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js',
  pdflib: 'https://unpkg.com/pdf-lib@1.17.1/dist/pdf-lib.min.js',
  fontkit: 'https://unpkg.com/@pdf-lib/fontkit@1.1.1/dist/fontkit.umd.min.js',
  exceljs: 'https://cdnjs.cloudflare.com/ajax/libs/exceljs/4.4.0/exceljs.min.js',
  pptx: 'https://cdn.jsdelivr.net/npm/pptxgenjs@3.12.0/dist/pptxgen.bundle.js',
  // 나눔고딕(SIL OFL 1.1). PDF 에 글자를 새로 쓸 때 심는다.
  font: 'https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/nanumgothic/NanumGothic-Regular.ttf',
};
const ZZOOM_CONVERT = new URL('../zzoom/convert/index.js', import.meta.url).href;

// ───────────────────────── 공통 ─────────────────────────
const loaded = {};
function loadScript(url) {
  if (!loaded[url]) loaded[url] = new Promise((res, rej) => {
    const s = document.createElement('script'); s.src = url; s.onload = res;
    s.onerror = () => { delete loaded[url]; rej(new Error('불러오지 못함: ' + url)); };
    document.head.appendChild(s);
  });
  return loaded[url];
}
async function need(name) {
  if (name === 'jszip' && window.JSZip) return window.JSZip;
  if (name === 'pdflib' && window.PDFLib) return window.PDFLib;
  if (name === 'exceljs' && window.ExcelJS) return window.ExcelJS;
  if (name === 'pptx' && window.PptxGenJS) return window.PptxGenJS;
  if (name === 'fontkit' && window.fontkit) return window.fontkit;
  await loadScript(LIB[name]);
  return { jszip: window.JSZip, pdflib: window.PDFLib, exceljs: window.ExcelJS, pptx: window.PptxGenJS, fontkit: window.fontkit }[name];
}
// pdf.js 3.11 을 우리 것으로 붙잡아 둔다. 문서 변환기(쭘 엔진)가 pdf.js 6.5 를 불러오면 window.pdfjsLib 를 덮어쓰므로
// 전역을 그때그때 읽지 않고, 변환이 끝나면 전역도 3.11 로 되돌린다(기존 PDF 도구·연수 챙김이도 같은 전역을 쓴다).
let PJ = null;
async function pdfjs() {
  if (PJ) return PJ;
  const ok = l => l && /^3\./.test(l.version || '') && l.GlobalWorkerOptions;
  if (!ok(window.pdfjsLib)) {
    const keep = window.pdfjsLib;
    await new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = PDFJS + 'pdf.min.js'; sc.onload = res; sc.onerror = () => rej(new Error('불러오지 못함: pdf.js')); document.head.appendChild(sc); });
    if (!ok(window.pdfjsLib)) { window.pdfjsLib = keep; throw new Error('불러오지 못함: pdf.js'); }
  }
  PJ = window.pdfjsLib;
  if (!PJ.GlobalWorkerOptions.workerSrc) PJ.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
  return PJ;
}
// 문서 변환기를 한 번이라도 쓰면 그때부터 window.pdfjsLib 를 지킨다: 3.x 가 아닌 값(쭘 엔진의 pdf.js 6.5)이 써지면 무시한다.
// 변환 중에 도구를 닫아도 엔진이 늦게 전역을 바꾸므로, 변환하는 동안만 잠그면 모자란다(감사 I).
let guarded = false;
function lockPdfjsGlobal(on) {
  if (!on || guarded || !PJ) return;
  let cur = PJ;
  try {
    Object.defineProperty(window, 'pdfjsLib', { configurable: true, enumerable: true,
      get: () => cur, set: v => { if (v && /^3\./.test(v.version || '')) cur = v; } });
    guarded = true;
  } catch (e) {}
}
function restorePdfjsGlobal() { if (PJ && window.pdfjsLib !== PJ) window.pdfjsLib = PJ; }
async function openPdf(bytes) {
  const lib = await pdfjs();
  // pdf.js 는 넘긴 버퍼를 일꾼에게 넘겨 비우므로 늘 복사본을 준다
  return lib.getDocument({isEvalSupported:false,data: bytes.slice(0), cMapUrl: PDFJS + 'cmaps/', cMapPacked: true, standardFontDataUrl: PDFJS + 'standard_fonts/' }).promise;
}
let fontBytesP = null;
function fontBytes() {
  if (!fontBytesP) fontBytesP = fetch(LIB.font).then(r => { if (!r.ok) throw new Error('글꼴을 받지 못했습니다'); return r.arrayBuffer(); })
    .then(b => { try { const f = new FontFace('OT Nanum', b.slice(0)); f.load().then(x => document.fonts.add(x)); } catch (e) {} return b; })
    .catch(e => { fontBytesP = null; throw e; });
  return fontBytesP;
}
// 라이브러리 오류(영어)를 교사가 알아볼 말로
function korErr(e) {
  const m = String((e && (e.detail || e.message)) || e || '');
  if (/password/i.test(m)) return '암호가 걸린 PDF입니다. 암호를 푼 뒤 다시 올려 주세요.';
  if (/Invalid PDF|PDF header|xref|structure|Missing PDF|Failed to parse/i.test(m)) return 'PDF 파일이 아니거나 손상된 파일입니다.';
  if (/decod|image/i.test(m) && !/[가-힣]/.test(m)) return '그림 파일을 읽을 수 없습니다.';
  if (/fetch|network|불러오지 못함|Failed to load|import/i.test(m)) return '필요한 구성 요소를 받지 못했습니다. 인터넷 연결을 확인해 주세요.';
  if (/[가-힣]/.test(m)) return m;
  return '알 수 없는 문제가 생겼습니다(' + m.slice(0, 80) + ')';
}
// 도구를 닫거나 다른 도구로 바꿀 때 정리할 일(키 감시 해제, PDF 문서 해제)
let cleanups = [];
function onCleanup(fn) { cleanups.push(fn); }
function runCleanup() { const c = cleanups; cleanups = []; for (const fn of c) try { fn(); } catch (e) {} }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const xesc = s => String(s ?? '').replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
const baseName = n => String(n || '문서').replace(/\.[^.]+$/, '');
function save(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
const readBytes = f => f.arrayBuffer().then(b => new Uint8Array(b));
function canvasBlob(c, type = 'image/jpeg', q = 0.9) { return new Promise(r => c.toBlob(r, type, q)); }
async function renderPage(page, width, rotation) {
  const r = rotation == null ? page.rotate : rotation;
  const v1 = page.getViewport({ scale: 1, rotation: r });
  const vp = page.getViewport({ scale: width / v1.width, rotation: r });
  const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await page.render({ canvasContext: g, viewport: vp }).promise;
  return c;
}

// 글자 조각 → 줄 → (칸, 문단). 좌표는 scale 1 화면 좌표(위가 0), 단위는 pt.
// 글자가 가로로 읽히는 보기 방향(0/90/180/270). 쪽에 /Rotate 가 걸려 있어도 글이 눕지 않게 고른다.
async function textRotation(page) {
  const lib = await pdfjs();
  const vp0 = page.getViewport({ scale: 1, rotation: 0 });
  const cnt = {};
  for (const it of (await page.getTextContent()).items) {
    if (!it.str || !it.str.trim()) continue;
    const t = lib.Util.transform(vp0.transform, it.transform);
    const a = ((Math.round(Math.atan2(t[1], t[0]) / (Math.PI / 2)) % 4) + 4) % 4;
    const r = (360 - a * 90) % 360; cnt[r] = (cnt[r] || 0) + it.str.length;
  }
  const best = Object.entries(cnt).sort((x, y) => y[1] - x[1])[0];
  return best ? +best[0] : (page.rotate || 0);
}
async function pageLines(page, rotation) {
  const lib = await pdfjs();
  const rot = rotation == null ? await textRotation(page) : rotation;
  const vp = page.getViewport({ scale: 1, rotation: rot });
  const tc = await page.getTextContent();
  const items = [];
  for (const it of tc.items) {
    if (!it.str || !it.str.trim()) continue;
    const t = lib.Util.transform(vp.transform, it.transform);
    const fs = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]) || 10;
    const w = Math.max(it.width * vp.scale, fs * 0.3 * it.str.length);
    items.push({ str: it.str, x: t[4], base: t[5], fs, w: it.width ? it.width * vp.scale : w });
  }
  items.sort((a, b) => a.base - b.base || a.x - b.x);
  const lines = [];
  for (const it of items) {
    const ln = lines.find(l => Math.abs(l.base - it.base) < Math.min(l.fs, it.fs) * 0.45);
    if (ln) { ln.items.push(it); ln.fs = Math.max(ln.fs, it.fs); } else lines.push({ base: it.base, fs: it.fs, items: [it] });
  }
  for (const l of lines) {
    l.items.sort((a, b) => a.x - b.x);
    let text = '', cells = [], cur = null, prevEnd = null;
    for (const it of l.items) {
      const gap = prevEnd == null ? 0 : it.x - prevEnd;
      if (cur && gap > Math.max(l.fs * 1.2, 8)) { cells.push(cur); cur = null; }
      if (!cur) cur = { text: '', x: it.x, x2: it.x };
      const sp = prevEnd != null && gap > l.fs * 0.18 && !/\s$/.test(text) ? ' ' : '';
      text += sp + it.str;
      cur.text += (cur.text && gap > l.fs * 0.18 && !/\s$/.test(cur.text) ? ' ' : '') + it.str;
      prevEnd = it.x + it.w; cur.x2 = prevEnd;
    }
    if (cur) cells.push(cur);
    l.text = text.replace(/\s+/g, ' ').trim();
    l.cells = cells.map(c => ({ ...c, text: c.text.replace(/\s+/g, ' ').trim() }));
    l.x = l.items[0].x; l.x2 = prevEnd; l.y = l.base - l.fs * 0.88; l.h = l.fs * 1.12;
  }
  lines.sort((a, b) => a.y - b.y || a.x - b.x);
  return { lines, width: vp.width, height: vp.height, rotation: rot };
}
function median(a) { if (!a.length) return 10; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
function paragraphs(lines) {
  const out = [];
  for (const l of lines) {
    const p = out[out.length - 1];
    const last = p && p.lines[p.lines.length - 1];
    if (p && Math.abs(last.fs - l.fs) < 1.5 && l.y - (last.y + last.h) < l.fs * 0.7 && Math.abs(l.x - p.x) < l.fs * 3) {
      p.lines.push(l); p.text += (/-$/.test(p.text) ? '' : ' ') + l.text; p.x2 = Math.max(p.x2, l.x2); p.y2 = l.y + l.h;
    } else out.push({ lines: [l], text: l.text, fs: l.fs, x: l.x, x2: l.x2, y: l.y, y2: l.y + l.h });
  }
  return out;
}

// ───────────────────────── 화면 틀 ─────────────────────────
const CSS = `
.ot{background:#fff;border:1px solid var(--border,#e5e5ea);border-radius:14px;padding:20px 22px;font-size:14px;color:#1d1d1f}
.ot-head{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:6px}
.ot-head h2{font-size:20px;margin:0;font-weight:800;letter-spacing:-.3px}
.ot-back{border:1px solid #d1d1d6;background:#fff;border-radius:8px;padding:7px 12px;font-size:13px;cursor:pointer}
.ot-desc{color:#555558;font-size:13px;margin:0 0 14px;line-height:1.6}
.ot-drop{border:2px dashed #c7c7cc;border-radius:12px;padding:26px;text-align:center;color:#555558;cursor:pointer;background:#fafafa}
.ot-drop.on{border-color:#0066cc;background:#e8f1fb}
.ot-drop b{display:block;color:#1d1d1f;font-size:15px;margin-bottom:4px}
.ot-bar{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:12px 0}
.ot-btn{border:1px solid #d1d1d6;background:#fff;border-radius:8px;padding:8px 13px;font-size:13px;font-weight:600;cursor:pointer;color:#1d1d1f}
.ot-btn:hover{background:#f5f5f7}.ot-btn.on{background:#1d1d1f;color:#fff;border-color:#1d1d1f}
.ot-btn.pri{background:#0066cc;border-color:#0066cc;color:#fff}.ot-btn.pri:hover{background:#0052a3}
.ot-btn:disabled{opacity:.45;cursor:default}
.ot-sel{border:1px solid #d1d1d6;border-radius:8px;padding:7px 9px;font-size:13px;background:#fff}
.ot-msg{font-size:13px;color:#3a3a3c;min-height:20px}.ot-msg.err{color:#c4161c}
.ot-note{font-size:13px;color:#555558;background:#f5f5f7;border-radius:10px;padding:10px 12px;line-height:1.6;margin-top:10px}
.ot-stage{position:relative;margin:0 auto;box-shadow:0 2px 12px rgba(0,0,0,.12);background:#fff}
.ot-mode-add,.ot-mode-cover{touch-action:none}
.ot-stage canvas{display:block}
.ot-ov{position:absolute;inset:0}
.ot-line{position:absolute;border-radius:2px;cursor:text}
.ot-mode-fix .ot-line:hover{background:rgba(0,102,204,.12);outline:1px solid rgba(0,102,204,.5)}
.ot-ed{position:absolute;outline:1px dashed transparent}
.ot-ed.sel{outline-color:#0066cc}
.ot-ed .tx:empty::before{content:'여기에 입력';color:#a1a1a6}
.ot-ed .tx{outline:none;white-space:pre;line-height:1.25;font-family:'OT Nanum','NanumGothic','Malgun Gothic',sans-serif;min-width:8px}
.ot-ed .grip{touch-action:none;position:absolute;left:-14px;top:-14px;width:16px;height:16px;border-radius:50%;background:#0066cc;cursor:move;display:none}
.ot-ed.sel .grip{display:block}
.ot-cover{background:#fff}
.ot-mode-cover .ot-ov{cursor:crosshair}
.ot-mode-add .ot-ov{cursor:copy}
.ot-pages{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px;margin-top:10px}
.ot-pg{border:1px solid #e5e5ea;border-radius:10px;padding:8px;background:#fff;display:flex;flex-direction:column;gap:6px;cursor:grab}
.ot-pg.sel{border-color:#0066cc;box-shadow:0 0 0 2px #0066cc33}
.ot-pg.drag{opacity:.4}.ot-pg.over{border-color:#0066cc;border-style:dashed}
.ot-pg .im{height:170px;display:flex;align-items:center;justify-content:center;background:#f5f5f7;border-radius:6px;overflow:hidden}
.ot-pg img{max-width:100%;max-height:100%;transition:transform .2s;box-shadow:0 1px 3px rgba(0,0,0,.2)}
.ot-pg .lb{font-size:13px;color:#3a3a3c;display:flex;justify-content:space-between;align-items:center;gap:4px}
.ot-pg .lb span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ot-pg .bt{display:flex;gap:4px}
.ot-pg .bt button{flex:1;border:1px solid #d1d1d6;background:#fff;border-radius:6px;padding:4px 0;font-size:13px;cursor:pointer}
.ot-files{margin-top:10px;display:flex;flex-direction:column;gap:6px}
.ot-file{display:flex;align-items:center;gap:10px;border:1px solid #e5e5ea;border-radius:10px;padding:9px 12px;font-size:13px}
.ot-file .nm{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:600}
.ot-file .st{color:#555558}.ot-file .st.ok{color:#1a7f37}.ot-file .st.err{color:#c4161c}
.ot-prev{max-height:340px;overflow:auto;border:1px solid #e5e5ea;border-radius:10px;margin-top:10px}
.ot-prev table{border-collapse:collapse;font-size:13px;width:100%}
.ot-prev td{border:1px solid #e5e5ea;padding:4px 6px;white-space:nowrap}
.ot-prev tr:first-child td{background:#f5f5f7;font-weight:600}
.ot-pg{min-width:0}.ot-nav{display:inline-flex;align-items:center;gap:6px;white-space:nowrap}
.ot-ed .grip::after{content:'';position:absolute;inset:-10px}
@media(max-width:700px){.ot{padding:14px}.ot-pages{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.ot-pg .bt{flex-wrap:wrap}.ot-pg .bt button{flex:1 0 30%;min-height:34px;font-size:15px}.ot-btn{min-height:36px}}
`;
function frame(title, desc) {
  runCleanup();
  if (!document.getElementById('otCss')) { const s = document.createElement('style'); s.id = 'otCss'; s.textContent = CSS; document.head.appendChild(s); }
  const main = document.getElementById('pdfToolsMain'); if (main) main.style.display = 'none';
  const ws = document.getElementById('pdfToolsWorkspace');
  ws.innerHTML = `<div class="ot"><div class="ot-head"><button class="ot-back" data-back>← PDF 도구 목록</button><h2>${esc(title)}</h2></div>
    <p class="ot-desc">${desc}</p><div class="ot-body"></div></div>`;
  ws.querySelector('[data-back]').onclick = () => { runCleanup(); if (typeof window.closePdfTool === 'function') window.closePdfTool(); else { ws.innerHTML = ''; if (main) main.style.display = ''; } };
  ws.scrollIntoView({ block: 'start', behavior: 'smooth' });
  return ws.querySelector('.ot-body');
}
function dropZone(el, { accept, multiple, label, sub }, onFiles) {
  el.insertAdjacentHTML('beforeend', `<div class="ot-drop"><b>${esc(label)}</b>${esc(sub || '여기로 끌어 놓거나 눌러서 고르세요')}<input type="file" hidden ${multiple ? 'multiple' : ''} accept="${accept}"></div>`);
  const z = el.lastElementChild, inp = z.querySelector('input');
  z.onclick = () => inp.click();
  inp.onchange = () => { if (inp.files.length) onFiles([...inp.files]); inp.value = ''; };
  z.ondragover = e => { e.preventDefault(); z.classList.add('on'); };
  z.ondragleave = () => z.classList.remove('on');
  z.ondrop = e => { e.preventDefault(); z.classList.remove('on'); const f = [...e.dataTransfer.files]; if (f.length) onFiles(multiple ? f : [f[0]]); };
  return z;
}
function msgBox(el) {
  el.insertAdjacentHTML('beforeend', '<div class="ot-msg"></div>');
  const m = el.lastElementChild;
  return (t, err) => { m.textContent = t || ''; m.classList.toggle('err', !!err); };
}
const isPdf = f => /\.pdf$/i.test(f.name) || f.type === 'application/pdf';

// ───────────────────────── 1. PDF 글자 고치기 ─────────────────────────
async function toolEdit() {
  const body = frame('PDF 글자 고치기', '쪽 위의 글자를 눌러 바로 고치거나, 새 글자를 넣거나, 지울 곳을 흰색으로 가립니다. 고친 내용은 원래 PDF 위에 덧씌워 저장합니다(원본 파일은 그대로 둡니다).');
  const say = msgBox(body);
  dropZone(body, { accept: '.pdf,application/pdf', label: 'PDF 파일 하나를 고르세요' }, async ([f]) => {
    if (!isPdf(f)) return say('PDF 파일만 고칠 수 있습니다.', true);
    if (opening) return say('앞 파일을 여는 중입니다. 다 열린 뒤 다른 파일은 목록으로 돌아가 다시 고르세요.'); // 화면이 두 벌 생기던 문제
    if (S) return;
    opening = true; say('여는 중…');
    try { await start(f); } catch (e) { S = null; say('열지 못했습니다: ' + korErr(e), true); } finally { opening = false; }
  });
  fontBytes().catch(() => {});
  let S = null, opening = false, savingEd = false;
  async function start(f) {
    const bytes = await readBytes(f);
    const doc = await openPdf(bytes);
    S = { name: f.name, bytes, doc, n: doc.numPages, p: 1, mode: 'fix', edits: [], sel: null, lines: {}, rot: {} };
    body.querySelector('.ot-drop').style.display = 'none';
    body.insertAdjacentHTML('beforeend', `
      <div class="ot-bar">
        <button class="ot-btn on" data-m="fix">글자 고치기</button><button class="ot-btn" data-m="add">글자 넣기</button><button class="ot-btn" data-m="cover">가리기</button>
        <span style="width:10px"></span>
        <label style="font-size:13px">크기 <select class="ot-sel" data-size>${[8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32].map(s => `<option>${s}</option>`).join('')}</select></label>
        <label style="font-size:13px">색 <input type="color" data-color value="#000000" style="width:34px;height:30px;border:1px solid #d1d1d6;border-radius:6px;padding:1px"></label>
        <button class="ot-btn" data-del>고친 것 지우기</button>
        <span style="flex:1"></span>
        <span class="ot-nav"><button class="ot-btn" data-prev>◀</button><span data-pn style="font-size:13px;min-width:60px;text-align:center"></span><button class="ot-btn" data-next>▶</button></span>
        <button class="ot-btn pri" data-save>저장하기</button>
      </div>
      <div class="ot-note" data-hint></div>
      <div style="overflow:auto;padding:16px 4px;margin-top:8px;background:#f5f5f7;border-radius:12px"><div class="ot-stage ot-mode-fix"><canvas></canvas><div class="ot-ov"></div></div></div>`);
    const q = s => body.querySelector(s);
    body.querySelectorAll('[data-m]').forEach(b => b.onclick = () => setMode(b.dataset.m));
    q('[data-prev]').onclick = () => { if (S.p > 1) { S.p--; draw(); } };
    q('[data-next]').onclick = () => { if (S.p < S.n) { S.p++; draw(); } };
    q('[data-size]').value = '12';
    q('[data-size]').onchange = e => { if (S.sel) { S.sel.size = +e.target.value; draw(); } };
    q('[data-color]').oninput = e => { if (S.sel && S.sel.type !== 'cover') { S.sel.color = e.target.value; draw(); } };
    q('[data-del]').onclick = () => { if (S.sel) { S.edits = S.edits.filter(x => x !== S.sel); S.sel = null; draw(); } };
    q('[data-save]').onclick = saveEdits;
    document.addEventListener('keydown', onKey);
    onCleanup(() => { document.removeEventListener('keydown', onKey); try { doc.destroy(); } catch (e) {} });
    setMode('fix'); await draw();
  }
  function onKey(e) {
    if (!S || !document.body.contains(body)) return document.removeEventListener('keydown', onKey);
    if (body.offsetParent === null) return; // 다른 탭으로 옮겨 안 보일 때
    const tg = e.target, inTool = tg === document.body || body.contains(tg);
    if (e.key === 'Delete' && S.sel && inTool && !tg.isContentEditable && !/^(INPUT|TEXTAREA|SELECT)$/.test(tg.tagName)) { S.edits = S.edits.filter(x => x !== S.sel); S.sel = null; draw(); }
  }
  const HINT = {
    fix: '<b>글자 고치기</b>: 고칠 글줄을 누르면 그 줄이 흰색으로 덮이고, 같은 자리에 고칠 수 있는 글상자가 생깁니다. 글을 고친 뒤 빈 곳을 누르세요. <b>알아 둘 점</b>: 원래 글은 흰색 아래에 남아 있어 복사·검색하거나 워드·엑셀로 바꾸면 옛 글도 함께 나옵니다.',
    add: '<b>글자 넣기</b>: 글자를 넣을 곳을 누르고 바로 입력하세요. 파란 점을 끌면 옮겨집니다.',
    cover: '<b>가리기</b>: 지울 곳을 마우스로 끌어 네모를 그리면 흰색으로 가려집니다. <b>주의</b>: 가린 글자는 눈에만 안 보일 뿐 PDF 안에 남아 있어 복사하면 나옵니다. 개인정보를 지울 때는 쓰지 마세요.',
  };
  function setMode(m) {
    S.mode = m;
    body.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    const st = body.querySelector('.ot-stage'); st.className = 'ot-stage ot-mode-' + m;
    body.querySelector('[data-hint]').innerHTML = HINT[m] + ' 고친 것을 고르고 <b>Delete</b> 또는 <b>고친 것 지우기</b>를 누르면 없어집니다.';
    if (S.scale) paint(st.querySelector('.ot-ov'));
  }
  async function draw() {
    const page = await S.doc.getPage(S.p);
    if (S.rot[S.p] == null) S.rot[S.p] = await textRotation(page);
    const R = S.rot[S.p];
    const v1 = page.getViewport({ scale: 1, rotation: R });
    const wrapW = Math.min(body.clientWidth - 40, 1000);
    S.scale = Math.max(0.35, Math.min(2, wrapW / v1.width));
    const vp = page.getViewport({ scale: S.scale, rotation: R });
    const st = body.querySelector('.ot-stage'), cv = st.querySelector('canvas'), ov = st.querySelector('.ot-ov');
    const dpr = window.devicePixelRatio || 1;
    cv.width = Math.round(vp.width * dpr); cv.height = Math.round(vp.height * dpr);
    cv.style.width = vp.width + 'px'; cv.style.height = vp.height + 'px';
    st.style.width = vp.width + 'px'; st.style.height = vp.height + 'px';
    const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (S.renderTask) try { S.renderTask.cancel(); } catch (e) {}
    S.renderTask = page.render({ canvasContext: g, viewport: vp });
    try { await S.renderTask.promise; } catch (e) { if (e && e.name === 'RenderingCancelledException') return; throw e; }
    if (!S.lines[S.p]) S.lines[S.p] = (await pageLines(page, R)).lines;
    say(!S.lines[S.p].length ? '이 쪽에는 고칠 수 있는 글자가 없습니다(스캔본이거나 그림 쪽). 글자 넣기와 가리기는 쓸 수 있습니다.'
      : R !== (page.rotate || 0) ? '이 쪽은 글자가 바로 읽히는 방향으로 돌려서 보여 줍니다. 저장하면 원래 방향 그대로 고쳐집니다.' : '');
    body.querySelector('[data-pn]').textContent = `${S.p} / ${S.n}쪽`;
    paint(ov);
  }
  function paint(ov) {
    const k = S.scale; ov.innerHTML = '';
    const LS = S.lines[S.p] || [];
    // 옆 줄과 가로로 겹치는 줄 사이 거리 — 누르는 영역을 18px 까지 넓히되 옆 줄 영역을 넘지 않게
    const gapOf = l => { let g = Infinity; for (const o of LS) if (o !== l && o.x < l.x2 && l.x < o.x2) g = Math.min(g, Math.abs((o.y + o.h / 2) - (l.y + l.h / 2))); return g; };
    if (S.mode === 'fix') for (const l of LS) {
      const d = document.createElement('div'); d.className = 'ot-line';
      const hh = Math.max(l.h * k, Math.min(18, gapOf(l) * k)); Object.assign(d.style, { left: l.x * k + 'px', top: (l.y * k - (hh - l.h * k) / 2) + 'px', width: Math.max(4, (l.x2 - l.x)) * k + 'px', height: hh + 'px' });
      // 누르는 순간이 아니라 '클릭'(손가락을 떼고, 화면을 밀지 않았을 때)에만 고침을 만든다 — 휴대폰에서 화면을 밀다가 고침이 생기지 않게
      d.onpointerdown = e => e.stopPropagation();
      d.onclick = e => { e.stopPropagation(); if (S.mode === 'fix') fixLine(l); };
      ov.appendChild(d);
    }
    for (const ed of S.edits.filter(x => x.page === S.p)) {
      if (ed.cover) { const c = document.createElement('div'); c.className = 'ot-ed ot-cover' + (ed === S.sel && ed.type === 'cover' ? ' sel' : '');
        const r = ed.cover; Object.assign(c.style, { left: r.x * k + 'px', top: r.y * k + 'px', width: r.w * k + 'px', height: r.h * k + 'px' });
        if (ed.type === 'cover') c.onpointerdown = e => { e.stopPropagation(); select(ed); };
        ov.appendChild(c); }
      if (ed.type === 'cover') continue;
      const d = document.createElement('div'); d.className = 'ot-ed' + (ed === S.sel ? ' sel' : '');
      Object.assign(d.style, { left: ed.x * k + 'px', top: ed.y * k + 'px' });
      d.innerHTML = `<div class="grip" title="끌어서 옮기기"></div><div class="tx" contenteditable="true" spellcheck="false"></div>`;
      const tx = d.querySelector('.tx'); tx.textContent = ed.text;
      Object.assign(tx.style, { fontSize: ed.size * k + 'px', color: ed.color });
      tx.oninput = () => { ed.text = tx.innerText.replace(/\n$/, ''); };
      tx.onfocus = () => { if (S.sel !== ed) { S.sel = ed; d.classList.add('sel'); syncTools(); } };
      tx.onpointerdown = e => e.stopPropagation();
      dragGrip(d.querySelector('.grip'), ed);
      ov.appendChild(d);
      if (ed.focus) { delete ed.focus; tx.focus(); const r = document.createRange(); r.selectNodeContents(tx); const s = getSelection(); s.removeAllRanges(); s.addRange(r); }
    }
    ov.onclick = e => {
      if (S.mode !== 'add' || e.target !== ov) return;
      const rc = ov.getBoundingClientRect(), x = (e.clientX - rc.left) / k, y = (e.clientY - rc.top) / k;
      const size = +body.querySelector('[data-size]').value;
      const ed = { page: S.p, type: 'text', x, y: y - size * 0.6, text: '', size, color: body.querySelector('[data-color]').value, focus: true };
      S.edits.push(ed); S.sel = ed; paint(ov); syncTools();
    };
    ov.onpointerdown = e => {
      const rc = ov.getBoundingClientRect(), x = (e.clientX - rc.left) / k, y = (e.clientY - rc.top) / k;
      if (S.mode === 'add') {
        // 글상자는 click(손가락을 뗄 때)에서 만든다 — 휴대폰은 사용자 동작 안에서 바로 focus 해야 자판·커서가 그 칸으로 간다
        return;
      } else if (S.mode === 'cover') {
        const ed = { page: S.p, type: 'cover', cover: { x, y, w: 0, h: 0 } }; S.edits.push(ed); S.sel = ed;
        const mv = ev => { const x2 = (ev.clientX - rc.left) / k, y2 = (ev.clientY - rc.top) / k;
          ed.cover = { x: Math.min(x, x2), y: Math.min(y, y2), w: Math.abs(x2 - x), h: Math.abs(y2 - y) }; paint(ov); };
        const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up);
          if (ed.cover.w < 2 || ed.cover.h < 2) { S.edits = S.edits.filter(z => z !== ed); S.sel = null; } paint(ov); };
        addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
      } else { S.sel = null; paint(ov); }
    };
  }
  function syncTools() {
    if (S.sel && S.sel.size) body.querySelector('[data-size]').value = String(nearestSize(S.sel.size));
    if (S.sel && S.sel.color) body.querySelector('[data-color]').value = S.sel.color;
  }
  function nearestSize(s) { const L = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32]; return L.reduce((a, b) => Math.abs(b - s) < Math.abs(a - s) ? b : a); }
  function select(ed) { S.sel = ed; paint(body.querySelector('.ot-ov')); syncTools(); }
  function fixLine(l) {
    const pad = 1;
    const size = Math.round(l.fs * 2) / 2;
    const ed = { page: S.p, type: 'replace', cover: { x: l.x - pad, y: l.y - pad, w: (l.x2 - l.x) + pad * 2, h: l.h + pad * 2 },
      x: l.x, y: l.y, text: l.text, size, color: '#000000', focus: true };
    S.edits.push(ed); S.sel = ed; paint(body.querySelector('.ot-ov')); syncTools();
  }
  function dragGrip(grip, ed) {
    grip.onpointerdown = e => {
      e.stopPropagation(); e.preventDefault(); const k = S.scale, sx = e.clientX, sy = e.clientY, ox = ed.x, oy = ed.y;
      const mv = ev => { ed.x = ox + (ev.clientX - sx) / k; ed.y = oy + (ev.clientY - sy) / k; const d = grip.parentElement; d.style.left = ed.x * k + 'px'; d.style.top = ed.y * k + 'px'; };
      const up = () => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up); removeEventListener('pointercancel', up); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up); addEventListener('pointercancel', up);
    };
  }
  async function saveEdits() {
    if (savingEd) return; // 저장을 두 번 눌러도 한 번만
    savingEd = true; const sb = body.querySelector('[data-save]'); sb.disabled = true;
    try { await saveEdits2(); } finally { setTimeout(() => { savingEd = false; sb.disabled = false; }, 1500); } // 저장 직후 잇따라 누른 것도 막는다
  }
  async function saveEdits2() {
    if (!S.edits.length) return say('고친 것이 없습니다.', true);
    say('저장하는 중… (처음에는 글꼴을 받느라 조금 걸립니다)');
    try {
      const { PDFDocument, rgb, degrees } = await need('pdflib');
      const fk = await need('fontkit');
      const doc = await PDFDocument.load(S.bytes, { ignoreEncryption: true });
      doc.registerFontkit(fk);
      // subset:true 는 pdf-lib+fontkit 에서 한글 글자가 빠지는 문제가 있어 글꼴 전체를 심는다(파일이 약 2MB 커짐)
      const font = await doc.embedFont(await fontBytes(), { subset: false });
      const hex = c => { const n = parseInt(String(c || '#000000').slice(1), 16); return rgb((n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255); };
      for (const ed of S.edits) {
        const pg = await S.doc.getPage(ed.page), rot = S.rot[ed.page] ?? (pg.rotate || 0), vp = pg.getViewport({ scale: 1, rotation: rot });
        const page = doc.getPage(ed.page - 1);
        if (ed.cover && ed.cover.w > 0) {
          const r = ed.cover, a = vp.convertToPdfPoint(r.x, r.y), b = vp.convertToPdfPoint(r.x + r.w, r.y + r.h);
          page.drawRectangle({ x: Math.min(a[0], b[0]), y: Math.min(a[1], b[1]), width: Math.abs(b[0] - a[0]), height: Math.abs(b[1] - a[1]), color: rgb(1, 1, 1) });
        }
        if (ed.type === 'cover' || !ed.text.trim()) continue;
        String(ed.text).split('\n').forEach((line, i) => {
          const pt = vp.convertToPdfPoint(ed.x, ed.y + ed.size * (0.92 + i * 1.25));
          page.drawText(line, { x: pt[0], y: pt[1], size: ed.size, font, color: hex(ed.color), rotate: degrees(rot) });
        });
      }
      const out = await doc.save();
      save(new Blob([out], { type: 'application/pdf' }), baseName(S.name) + '_고침.pdf');
      say('저장했습니다. 내려받은 파일을 열어 확인해 주세요. 원래 글은 흰색 아래에 남아 있어 복사하면 함께 나옵니다.');
    } catch (e) { say('저장하지 못했습니다: ' + korErr(e), true); }
  }
}

// ───────────────────────── 2. 쪽 관리 ─────────────────────────
async function toolPages() {
  const body = frame('쪽 관리', 'PDF 여러 개와 그림을 한꺼번에 올려 쪽을 끌어서 순서를 바꾸고, 돌리고, 지우고, 빈 쪽을 넣습니다. 고른 쪽만 따로 저장할 수도 있습니다.');
  const say = msgBox(body);
  const S = { srcs: [], items: [] };
  dropZone(body, { accept: '.pdf,application/pdf,image/*', multiple: true, label: 'PDF 또는 그림 파일을 올리세요(여러 개 가능)' }, addFiles);
  body.insertAdjacentHTML('beforeend', `<div class="ot-bar" data-bar style="display:none">
    <button class="ot-btn" data-all>모두 고르기</button><button class="ot-btn" data-none>고르기 풀기</button>
    <button class="ot-btn" data-blank>빈 쪽 넣기</button><button class="ot-btn" data-delsel>고른 쪽 지우기</button>
    <span style="flex:1"></span><span data-count style="font-size:13px;color:#555558"></span>
    <button class="ot-btn" data-savesel>고른 쪽만 저장</button><button class="ot-btn pri" data-save>모두 저장</button></div>
    <div class="ot-pages"></div>`);
  const grid = body.querySelector('.ot-pages'), q = s => body.querySelector(s);
  q('[data-all]').onclick = () => { S.items.forEach(i => i.sel = true); paint(); };
  q('[data-none]').onclick = () => { S.items.forEach(i => i.sel = false); paint(); };
  q('[data-delsel]').onclick = () => { S.items = S.items.filter(i => !i.sel); paint(); };
  q('[data-blank]').onclick = () => {
    let at = S.items.map(i => i.sel).lastIndexOf(true); at = at < 0 ? S.items.length : at + 1;
    S.items.splice(at, 0, { blank: true, rot: 0, sel: false, id: Math.random() }); paint();
  };
  q('[data-save]').onclick = () => saveOut(S.items, '');
  q('[data-savesel]').onclick = () => { const it = S.items.filter(i => i.sel); if (!it.length) return say('먼저 저장할 쪽을 고르세요(쪽 아래 네모를 눌러 고릅니다).', true); saveOut(it, '_고른쪽'); };

  async function addFiles(files) {
    say('쪽을 읽는 중…');
    const bad = [];
    try {
      for (const f of files) {
        let bytes, doc;
        if (!isPdf(f) && !/^image\//.test(f.type)) { bad.push(`${f.name}(PDF나 그림이 아님)`); continue; }
        try { bytes = isPdf(f) ? await readBytes(f) : await imageToPdf(f); doc = await openPdf(bytes); }
        catch (e) { bad.push(`${f.name}(${/password/i.test(String(e && e.message)) ? "암호가 걸린 PDF" : "열 수 없는 파일"})`); continue; }
        const si = S.srcs.push({ name: f.name, bytes, doc }) - 1;
        onCleanup(() => { try { doc.destroy(); } catch (e) {} });
        for (let p = 1; p <= doc.numPages; p++) {
          const it = { s: si, p, rot: 0, sel: false, id: Math.random(), thumb: null };
          S.items.push(it);
        }
      }
      paint(); say(bad.length ? '올리지 못한 파일: ' + bad.join(', ') : '', !!bad.length);
      for (const it of S.items) if (!it.blank && !it.thumb) {
        const page = await S.srcs[it.s].doc.getPage(it.p);
        it.thumb = (await renderPage(page, 220)).toDataURL('image/jpeg', 0.8);
        const img = grid.querySelector(`[data-id="${it.id}"] img`); if (img) img.src = it.thumb;
      }
    } catch (e) { say('읽지 못했습니다: ' + korErr(e), true); }
  }
  let dragId = null;
  function paint() {
    q('[data-bar]').style.display = S.items.length ? '' : 'none';
    q('[data-count]').textContent = `${S.items.length}쪽 · 고른 쪽 ${S.items.filter(i => i.sel).length}`;
    grid.innerHTML = S.items.map((it, i) => `<div class="ot-pg${it.sel ? ' sel' : ''}" draggable="true" data-id="${it.id}">
      <div class="im">${it.blank ? '<div style="width:60%;aspect-ratio:1/1.414;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2)"></div>' : `<img src="${it.thumb || ''}" style="transform:rotate(${it.rot}deg)" alt="">`}</div>
      <div class="lb"><label style="display:flex;gap:4px;align-items:center;cursor:pointer"><input type="checkbox" data-sel ${it.sel ? 'checked' : ''}><b>${i + 1}</b></label>
        <span title="${esc(it.blank ? '빈 쪽' : S.srcs[it.s].name + ' ' + it.p + '쪽')}">${esc(it.blank ? '빈 쪽' : baseName(S.srcs[it.s].name) + ' ' + it.p + '쪽')}</span></div>
      <div class="bt"><button data-mb title="앞으로">◀</button><button data-mf title="뒤로">▶</button><button data-l title="왼쪽으로 돌리기">⟲</button><button data-r title="오른쪽으로 돌리기">⟳</button><button data-dup title="복제">⧉</button><button data-x title="지우기">✕</button></div></div>`).join('');
    grid.querySelectorAll('.ot-pg').forEach(el => {
      const it = S.items.find(x => String(x.id) === el.dataset.id);
      el.querySelector('[data-sel]').onchange = e => { it.sel = e.target.checked; paint(); };
      el.querySelector('[data-l]').onclick = () => { it.rot = (it.rot + 270) % 360; paint(); };
      el.querySelector('[data-r]').onclick = () => { it.rot = (it.rot + 90) % 360; paint(); };
      const mv = d => { const i = S.items.indexOf(it), j = i + d; if (j < 0 || j >= S.items.length) return; S.items.splice(i, 1); S.items.splice(j, 0, it); paint(); };
      el.querySelector('[data-mb]').onclick = () => mv(-1);
      el.querySelector('[data-mf]').onclick = () => mv(1);
      el.querySelector('[data-dup]').onclick = () => { S.items.splice(S.items.indexOf(it) + 1, 0, { ...it, id: Math.random(), sel: false }); paint(); };
      el.querySelector('[data-x]').onclick = () => { S.items.splice(S.items.indexOf(it), 1); paint(); };
      el.ondragstart = () => { dragId = it.id; el.classList.add('drag'); };
      el.ondragend = () => { dragId = null; el.classList.remove('drag'); };
      el.ondragover = e => { e.preventDefault(); el.classList.add('over'); };
      el.ondragleave = () => el.classList.remove('over');
      el.ondrop = e => { e.preventDefault(); el.classList.remove('over'); if (dragId == null || dragId === it.id) return;
        const from = S.items.findIndex(x => x.id === dragId), m = S.items.splice(from, 1)[0]; S.items.splice(S.items.indexOf(it) + (from < S.items.indexOf(it) + 1 ? 1 : 0), 0, m); paint(); };
    });
  }
  let saving = false;
  async function saveOut(items, suffix) {
    if (saving) return;
    if (!items.length) return say('저장할 쪽이 없습니다.', true);
    saving = true; body.querySelectorAll('[data-save],[data-savesel]').forEach(b => b.disabled = true);
    try { await saveOut2(items, suffix); } finally { saving = false; body.querySelectorAll('[data-save],[data-savesel]').forEach(b => b.disabled = false); }
  }
  async function saveOut2(items, suffix) {
    say('저장하는 중…');
    try {
      const { PDFDocument, degrees } = await need('pdflib');
      const out = await PDFDocument.create(), copied = {};
      // 원본마다 copyPages 를 한 번만 불러 글꼴·그림 같은 자원을 한 벌만 싣는다(같은 쪽을 여러 번 써도 파일이 불지 않게)
      for (const s of new Set(items.filter(i => !i.blank).map(i => i.s))) {
        const src = await PDFDocument.load(S.srcs[s].bytes, { ignoreEncryption: true });
        copied[s] = await out.copyPages(src, items.filter(i => !i.blank && i.s === s).map(i => i.p - 1));
      }
      for (const it of items) {
        if (it.blank) { const pg = out.addPage([595.28, 841.89]); if (it.rot) pg.setRotation(degrees(it.rot)); continue; }
        const cp = copied[it.s].shift();
        cp.setRotation(degrees(((cp.getRotation().angle || 0) + it.rot) % 360));
        out.addPage(cp);
      }
      save(new Blob([await out.save()], { type: 'application/pdf' }), baseName(S.srcs[0]?.name || '문서') + suffix + '_정리.pdf');
      say(`${items.length}쪽을 저장했습니다.`);
    } catch (e) { say('저장하지 못했습니다: ' + korErr(e), true); }
  }
}
async function imageToPdf(file) {
  const { PDFDocument } = await need('pdflib');
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
  const jpg = new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.92)).arrayBuffer());
  const doc = await PDFDocument.create(); const img = await doc.embedJpg(jpg);
  const W = bmp.width >= bmp.height ? 841.89 : 595.28, H = W * bmp.height / bmp.width;
  doc.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
  return doc.save();
}

// ───────────────────────── 3~5. PDF → 워드·엑셀·파워포인트 ─────────────────────────
function pdfOnePicker(body, say, onReady) {
  let gen = 0; // 앞 파일을 읽는 도중에 새 파일을 고르면 앞 결과는 버린다
  dropZone(body, { accept: '.pdf,application/pdf', label: 'PDF 파일 하나를 고르세요' }, async ([f]) => {
    if (!isPdf(f)) return say('PDF 파일만 바꿀 수 있습니다.', true);
    const my = ++gen;
    try { say('여는 중…'); const bytes = await readBytes(f); const doc = await openPdf(bytes); onCleanup(() => { try { doc.destroy(); } catch (e) {} });
      if (my !== gen) return; say(`${f.name} · ${doc.numPages}쪽`); onReady({ name: f.name, bytes, doc, isCurrent: () => my === gen }); }
    catch (e) { say('열지 못했습니다: ' + korErr(e), true); }
  });
}
async function forPages(doc, say, fn) {
  for (let p = 1; p <= doc.numPages; p++) { say(`${p} / ${doc.numPages}쪽 처리 중…`); await fn(await doc.getPage(p), p); }
}

async function toolWord() {
  const body = frame('PDF → 워드', 'PDF의 글을 문단으로 묶어 워드(.docx) 파일로 만듭니다. 글자가 큰 줄은 제목으로 굵게 둡니다. 글자가 없는 쪽(스캔본)은 쪽 그림으로 넣습니다. 표와 단 배치는 그대로 옮기지 못하니 쪽 그림을 함께 넣어 대조할 수 있습니다.');
  const say = msgBox(body);
  body.insertAdjacentHTML('beforeend', `<div class="ot-bar"><label><input type="checkbox" data-img> 쪽 그림도 함께 넣기</label>
    <label><input type="checkbox" data-br checked> 쪽마다 새 쪽에서 시작</label><span style="flex:1"></span><button class="ot-btn pri" data-go disabled>워드로 바꾸기</button></div>`);
  let src = null; const go = body.querySelector('[data-go]');
  pdfOnePicker(body, say, s => { src = s; if (!go.dataset.busy) go.disabled = false; });
  go.onclick = async () => {
    if (go.dataset.busy) return;
    go.disabled = true;
    go.dataset.busy = '1';
    const S0 = src, T0 = typeof tables === 'undefined' ? null : tables; // 바꾸는 동안 새 파일을 골라도 이 작업은 처음 파일로 끝낸다
    try {
      const withImg = body.querySelector('[data-img]').checked, br = body.querySelector('[data-br]').checked;
      const parts = [], media = [];
      await forPages(S0.doc, say, async (page, p) => {
        const { lines } = await pageLines(page);
        if (p > 1 && br) parts.push('<w:p><w:r><w:br w:type="page"/></w:r></w:p>');
        const bodyFs = median(lines.flatMap(l => Array(Math.min(20, Math.ceil(l.text.length / 10))).fill(l.fs)));
        if (withImg || !lines.length) {
          const c = await renderPage(page, 1400);
          media.push(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.85)).arrayBuffer()));
          parts.push(docxImage(media.length, c.width, c.height));
          if (!lines.length) parts.push(docxPara(`(${p}쪽은 글자가 없는 그림 쪽이라 그림으로 넣었습니다)`, { sz: 18, color: '6E6E73' }));
        }
        // 칸이 둘 이상인 줄이 2줄 넘게 이어지면 표로, 나머지는 문단으로
        const flush = ls => { for (const para of paragraphs(ls)) {
          const head = para.fs >= bodyFs * 1.25 && para.text.length < 80;
          const sz = Math.max(16, Math.min(56, Math.round(para.fs * 2)));
          parts.push(docxPara(para.text, { bold: head, sz: head ? sz : Math.max(18, Math.min(24, sz)), heading: head }));
        } };
        let plain = [], i = 0;
        while (i < lines.length) {
          let j = i; while (j < lines.length && lines[j].cells.length >= 2) j++;
          if (j - i >= 2) { flush(plain); plain = []; parts.push(docxTable(tableOf(lines.slice(i, j)))); i = j; }
          else { plain.push(lines[i]); i++; }
        }
        flush(plain);
      });
      say('파일을 만드는 중…');
      const blob = await buildDocx(parts.join(''), media);
      save(blob, baseName(S0.name) + '.docx'); say('워드 파일을 만들었습니다. 열어서 확인해 주세요.');
    } catch (e) { say('바꾸지 못했습니다: ' + korErr(e), true); }
    delete go.dataset.busy; go.disabled = !src;
  };
}
function docxPara(text, { bold, sz, color, heading } = {}) {
  const rpr = `<w:rPr>${bold ? '<w:b/>' : ''}${color ? `<w:color w:val="${color}"/>` : ''}${sz ? `<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>` : ''}</w:rPr>`;
  return `<w:p><w:pPr>${heading ? '<w:keepNext/><w:spacing w:before="240" w:after="120"/>' : '<w:spacing w:after="120" w:line="300" w:lineRule="auto"/>'}</w:pPr><w:r>${rpr}<w:t xml:space="preserve">${xesc(text)}</w:t></w:r></w:p>`;
}
function docxTable(rows) {
  const n = Math.max(...rows.map(r => r.length)), w = Math.floor(9638 / n);
  const b = '<w:top w:val="single" w:sz="4" w:color="A1A1A6"/><w:left w:val="single" w:sz="4" w:color="A1A1A6"/><w:bottom w:val="single" w:sz="4" w:color="A1A1A6"/><w:right w:val="single" w:sz="4" w:color="A1A1A6"/><w:insideH w:val="single" w:sz="4" w:color="A1A1A6"/><w:insideV w:val="single" w:sz="4" w:color="A1A1A6"/>';
  return `<w:tbl><w:tblPr><w:tblW w:w="${w * n}" w:type="dxa"/><w:tblBorders>${b}</w:tblBorders><w:tblLayout w:type="fixed"/></w:tblPr><w:tblGrid>${'<w:gridCol w:w="' + w + '"/>'.repeat(n)}</w:tblGrid>`
    + rows.map((r, ri) => `<w:tr>${Array.from({ length: n }, (_, i) => `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${ri === 0 ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : ''}</w:tcPr><w:p><w:pPr><w:spacing w:after="0"/></w:pPr><w:r>${ri === 0 ? '<w:rPr><w:b/></w:rPr>' : ''}<w:t xml:space="preserve">${xesc(r[i] ?? '')}</w:t></w:r></w:p></w:tc>`).join('')}</w:tr>`).join('')
    + '</w:tbl><w:p/>';
}
function docxImage(n, w, h) {
  const maxW = 6120130, maxH = 8900000; let cx = maxW, cy = Math.round(maxW * h / w);
  if (cy > maxH) { cx = Math.round(cx * maxH / cy); cy = maxH; }
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${n}" name="쪽 그림 ${n}"/>`
    + `<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">`
    + `<pic:nvPicPr><pic:cNvPr id="${n}" name="image${n}.jpeg"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdImg${n}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>`
    + `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`;
}
async function buildDocx(bodyXml, media) {
  const JSZip = await need('jszip'); const z = new JSZip();
  z.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="jpeg" ContentType="image/jpeg"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>`);
  z.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdStyles" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${media.map((m, i) => `<Relationship Id="rIdImg${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/image${i + 1}.jpeg"/>`).join('')}</Relationships>`);
  z.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Malgun Gothic" w:hAnsi="Malgun Gothic" w:eastAsia="맑은 고딕" w:cs="Malgun Gothic"/><w:sz w:val="21"/><w:szCs w:val="21"/><w:lang w:val="en-US" w:eastAsia="ko-KR"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style></w:styles>`);
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>${bodyXml}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  media.forEach((m, i) => z.file(`word/media/image${i + 1}.jpeg`, m));
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', compression: 'DEFLATE' });
}

function tableOf(lines) {
  const fs = median(lines.map(l => l.fs)), tol = Math.max(6, fs * 0.9);
  const xs = lines.flatMap(l => l.cells.map(c => c.x)).sort((a, b) => a - b);
  const anchors = [];
  for (const x of xs) { const a = anchors[anchors.length - 1]; if (a && x - a.x < tol) { a.sum += x; a.n++; a.x = a.sum / a.n; } else anchors.push({ x, sum: x, n: 1 }); }
  const near = x => anchors.reduce((bi, a, i) => Math.abs(a.x - x) < Math.abs(anchors[bi].x - x) ? i : bi, 0);
  return lines.map(l => { const row = []; for (const c of l.cells) { let k = near(c.x); while (row[k] !== undefined) k++; row[k] = c.text; } return row; });
}
function cellValue(t) {
  const s = String(t ?? '').trim();
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$|^-?\d+(\.\d+)?$/.test(s) && s.replace(/[-,.]/g, '').length < 15 && !/^0\d/.test(s)) return Number(s.replace(/,/g, ''));
  return s;
}
async function toolExcel() {
  const body = frame('PDF → 엑셀', 'PDF 글자의 위치를 보고 칸을 나눠 엑셀(.xlsx) 표로 만듭니다. 숫자는 숫자 칸으로 들어가 바로 계산할 수 있습니다. 스캔본(글자가 없는 PDF)은 바꿀 수 없습니다.');
  const say = msgBox(body);
  body.insertAdjacentHTML('beforeend', `<div class="ot-bar"><select class="ot-sel" data-mode><option value="each">쪽마다 시트 하나</option><option value="one">한 시트에 이어서</option></select>
    <span style="flex:1"></span><button class="ot-btn pri" data-go disabled>엑셀로 바꾸기</button></div><div data-prevwrap></div>`);
  let src = null, tables = null; const go = body.querySelector('[data-go]');
  pdfOnePicker(body, say, async s => {
    src = null; tables = null; go.disabled = true;
    const tb = [];
    await forPages(s.doc, say, async page => { if (s.isCurrent()) tb.push(tableOf((await pageLines(page)).lines)); });
    if (!s.isCurrent()) return;
    src = s; tables = tb;
    const t = tables.find(x => x.length) || [];
    body.querySelector('[data-prevwrap]').innerHTML = t.length ? `<div style="font-size:13px;color:#555558;margin-top:6px">미리 보기(첫 표 20줄)</div><div class="ot-prev"><table>${t.slice(0, 20).map(r => `<tr>${Array.from({ length: Math.max(...t.slice(0, 20).map(x => x.length)) }, (_, i) => `<td>${esc(r[i] ?? '')}</td>`).join('')}</tr>`).join('')}</table></div>` : '';
    say(t.length ? `${s.name} · ${s.doc.numPages}쪽, 표를 읽었습니다.` : '글자가 없는 PDF(스캔본)라 표로 바꿀 수 없습니다.', !t.length);
    if (!go.dataset.busy) go.disabled = !t.length;
  });
  go.onclick = async () => {
    if (go.dataset.busy) return;
    go.disabled = true;
    go.dataset.busy = '1';
    const S0 = src, T0 = typeof tables === 'undefined' ? null : tables; // 바꾸는 동안 새 파일을 골라도 이 작업은 처음 파일로 끝낸다
    try {
      const ExcelJS = await need('exceljs'); const wb = new ExcelJS.Workbook();
      const one = body.querySelector('[data-mode]').value === 'one';
      const put = (ws, rows) => { for (const r of rows) ws.addRow(Array.from({ length: r.length }, (_, i) => cellValue(r[i]))); };
      if (one) { const ws = wb.addWorksheet('PDF'); T0.forEach((t, i) => { if (i) ws.addRow([]); ws.addRow([`${i + 1}쪽`]).font = { bold: true, color: { argb: 'FF6E6E73' } }; put(ws, t); }); }
      else T0.forEach((t, i) => put(wb.addWorksheet(`${i + 1}쪽`), t));
      wb.eachSheet(ws => ws.columns.forEach(col => { let m = 6; col.eachCell({ includeEmpty: false }, c => { m = Math.max(m, Math.min(60, String(c.value ?? '').length * 1.7 + 2)); }); col.width = m; }));
      const buf = await wb.xlsx.writeBuffer();
      save(new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }), baseName(S0.name) + '.xlsx');
      say('엑셀 파일을 만들었습니다.');
    } catch (e) { say('바꾸지 못했습니다: ' + korErr(e), true); }
    delete go.dataset.busy; go.disabled = !src;
  };
}

async function toolPpt() {
  const body = frame('PDF → 파워포인트', 'PDF 쪽마다 슬라이드 한 장을 만듭니다. <b>모양 그대로</b>는 쪽을 그림으로 넣어 똑같이 보이고, <b>고칠 수 있게</b>는 글을 글상자로 옮깁니다. 두 방식 모두 쪽의 글을 발표자 메모에 넣습니다.');
  const say = msgBox(body);
  body.insertAdjacentHTML('beforeend', `<div class="ot-bar"><select class="ot-sel" data-mode><option value="img">모양 그대로(그림)</option><option value="text">고칠 수 있게(글상자)</option><option value="both">그림 위에 글상자</option></select>
    <span style="flex:1"></span><button class="ot-btn pri" data-go disabled>파워포인트로 바꾸기</button></div>`);
  let src = null; const go = body.querySelector('[data-go]');
  pdfOnePicker(body, say, s => { src = s; if (!go.dataset.busy) go.disabled = false; });
  go.onclick = async () => {
    if (go.dataset.busy) return;
    go.disabled = true;
    go.dataset.busy = '1';
    const S0 = src, T0 = typeof tables === 'undefined' ? null : tables; // 바꾸는 동안 새 파일을 골라도 이 작업은 처음 파일로 끝낸다
    try {
      const Pptx = await need('pptx'); const pres = new Pptx(); const mode = body.querySelector('[data-mode]').value;
      let anyText = false;
      const first = (await S0.doc.getPage(1)).getViewport({ scale: 1 });
      const LW = first.width / 72, LH = first.height / 72;
      pres.defineLayout({ name: 'PDF', width: LW, height: LH }); pres.layout = 'PDF';
      await forPages(S0.doc, say, async page => {
        const L = await pageLines(page), lines = L.lines, rotation = mode === 'img' ? (page.rotate || 0) : L.rotation;
        if (lines.length) anyText = true;
        const v = page.getViewport({ scale: 1, rotation }), k = Math.min(LW / (v.width / 72), LH / (v.height / 72));
        const ox = (LW - v.width / 72 * k) / 2, oy = (LH - v.height / 72 * k) / 2;
        const slide = pres.addSlide(); slide.background = { color: 'FFFFFF' };
        if (mode !== 'text' || !lines.length) {
          const c = await renderPage(page, 1600, rotation);
          slide.addImage({ data: c.toDataURL('image/jpeg', 0.88), x: ox, y: oy, w: v.width / 72 * k, h: v.height / 72 * k });
        }
        if (mode !== 'img') for (const p of paragraphs(lines)) {
          slide.addText(p.text, { x: ox + p.x / 72 * k, y: oy + p.y / 72 * k, w: Math.max(0.3, (p.x2 - p.x) / 72 * k + 0.1), h: Math.max(0.2, (p.y2 - p.y) / 72 * k),
            fontSize: Math.max(6, Math.round(p.fs * k)), fontFace: '맑은 고딕', color: '1D1D1F', margin: 0, valign: 'top', fit: 'none' });
        }
        const note = lines.map(l => l.text).join('\n'); if (note) slide.addNotes(note);
      });
      say('파일을 만드는 중…');
      const blob = await pres.write({ outputType: 'blob' });
      save(blob, baseName(S0.name) + '.pptx');
      say(!anyText && mode !== 'img' ? '글자가 없는 PDF(스캔본)라 글상자 대신 쪽 그림으로 넣었습니다.' : '파워포인트 파일을 만들었습니다.');
    } catch (e) { say('바꾸지 못했습니다: ' + korErr(e), true); }
    delete go.dataset.busy; go.disabled = !src;
  };
}

// ───────────────────────── 6. 문서 변환기 (쭘 변환 엔진) ─────────────────────────
async function toolConvert() {
  const body = frame('문서 변환기', '한글(HWP, HWPX), 파워포인트(PPTX), PDF, 그림 파일을 PDF나 그림으로 바꿉니다. 회의진행 앱이 자료를 올릴 때 쓰는 변환 엔진을 그대로 써서 내 컴퓨터 안에서만 처리합니다.');
  const say = msgBox(body);
  const files = [];
  dropZone(body, { accept: '.hwp,.hwpx,.pptx,.pdf,image/*', multiple: true, label: '바꿀 파일을 올리세요(여러 개 가능)', sub: '한글, 파워포인트, PDF, 그림 파일을 끌어 놓거나 눌러서 고르세요' }, fs => { for (const f of fs) files.push({ f, st: '대기', cls: '' }); paint(); });
  body.insertAdjacentHTML('beforeend', `<div class="ot-files"></div>
    <div class="ot-bar"><select class="ot-sel" data-out><option value="pdf-one">PDF 하나로 합치기</option><option value="pdf-each">파일마다 PDF</option><option value="png">그림(PNG)</option><option value="jpg">그림(JPG)</option></select>
    <button class="ot-btn" data-clear>목록 비우기</button><span style="flex:1"></span><button class="ot-btn pri" data-go>변환하기</button></div>
    <div class="ot-note">PDF로 바꾸면 쪽마다 그림으로 들어가므로 결과 PDF에서는 글자를 고르거나 워드·엑셀로 바꿀 수 없습니다. 처음 한글 파일을 바꿀 때는 변환 엔진(약 28MB)을 받느라 시간이 조금 걸립니다. 한 번 받으면 다음부터 빠릅니다. 한글 문서는 Noto 글꼴로 다시 그리므로 원본과 줄바꿈이 조금 다를 수 있습니다. 옛 형식 .ppt 는 파워포인트에서 .pptx 로 저장한 뒤 올려 주세요. 파일 하나는 50MB, 200쪽까지 바꿀 수 있습니다.</div>`);
  const list = body.querySelector('.ot-files');
  function paint() {
    // 변환하는 동안에는 빼기(✕)·목록 비우기를 막는다(돌고 있는 목록이 바뀌면 결과가 틀어진다)
    list.innerHTML = files.map((x, i) => `<div class="ot-file"><span class="nm">${esc(x.f.name)}</span><span class="st ${x.cls}">${esc(x.st)}</span>${running ? '' : `<button class="ot-btn" data-rm="${i}" style="padding:3px 9px;min-width:36px" title="빼기">✕</button>`}</div>`).join('');
    list.querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { if (running) return; files.splice(+b.dataset.rm, 1); paint(); });
    body.querySelector('[data-clear]').disabled = running;
  }
  let running = false;
  body.querySelector('[data-clear]').onclick = () => { if (running) return; files.length = 0; paint(); say(''); };
  const go = body.querySelector('[data-go]');
  go.onclick = async () => {
    if (!files.length) return say('먼저 바꿀 파일을 올리세요.', true);
    if (running) return;
    go.disabled = true; say(''); running = true;
    const batch = files.slice(); // 누른 순간의 목록만 바꾼다(그 뒤에 올린 파일은 다음 변환에서)
    try { await runBatch(batch); } finally { running = false; go.disabled = false; paint(); }
  };
  async function runBatch(files) {
    const out = body.querySelector('[data-out]').value;
    let conv;
    const ac = new AbortController(); onCleanup(() => ac.abort());
    await pdfjs().catch(() => {}); lockPdfjsGlobal(true); // 우리 pdf.js 를 먼저 붙잡고 전역을 지킨다
    try { conv = await import(ZZOOM_CONVERT); } catch (e) { return say('변환 엔진을 불러오지 못했습니다: ' + korErr(e), true); }
    const { PDFDocument } = await need('pdflib');
    const merged = out === 'pdf-one' ? await PDFDocument.create() : null;
    const zipFiles = []; let okCount = 0;
    for (const x of files) {
      x.st = '변환 중…'; x.cls = ''; paint();
      try {
        let r;
        lockPdfjsGlobal(true);
        try { r = await conv.convert(x.f, { signal: ac.signal, onProgress: p => { x.st = p.message || `${p.done}/${p.total}`; paint(); } }); }
        finally { lockPdfjsGlobal(false); restorePdfjsGlobal(); }
        if (out.startsWith('pdf')) {
          const doc = merged || await PDFDocument.create();
          for (const pg of r.pages) await addImagePage(doc, pg.blob);
          if (!merged) zipFiles.push({ name: baseName(x.f.name) + '.pdf', data: await doc.save() });
        } else {
          let i = 0;
          for (const pg of r.pages) {
            i++;
            const c = await blobToCanvas(pg.blob);
            const b = await canvasBlob(c, out === 'png' ? 'image/png' : 'image/jpeg', 0.92);
            zipFiles.push({ name: `${baseName(x.f.name)}_${String(i).padStart(2, '0')}.${out}`, data: new Uint8Array(await b.arrayBuffer()) });
          }
        }
        x.st = `완료, ${r.pages.length}쪽${r.warnings && r.warnings.length ? ' (알림: ' + r.warnings.join(' / ').slice(0, 120) + ')' : ''}`; x.cls = 'ok'; okCount++;
      } catch (e) { x.st = e && e.message ? e.message : '변환하지 못했습니다'; x.cls = 'err'; }
      paint();
      if (ac.signal.aborted) break;
    }
    restorePdfjsGlobal();
    if (ac.signal.aborted || !document.body.contains(body)) return; // 도구를 닫았으면 내려받지 않는다
    try {
      if (merged && merged.getPageCount()) save(new Blob([await merged.save()], { type: 'application/pdf' }), (files.length === 1 ? baseName(files[0].f.name) : '변환_합친_문서') + '.pdf');
      else if (zipFiles.length === 1) save(new Blob([zipFiles[0].data], { type: zipFiles[0].name.endsWith('.pdf') ? 'application/pdf' : 'image/' + (out === 'png' ? 'png' : 'jpeg') }), zipFiles[0].name);
      else if (zipFiles.length > 1) {
        const JSZip = await need('jszip'); const z = new JSZip(); zipFiles.forEach(f => z.file(f.name, f.data));
        save(await z.generateAsync({ type: 'blob' }), '변환_결과.zip');
      }
      say(okCount ? `${okCount}개 파일을 바꿨습니다.` : '바꾼 파일이 없습니다.', !okCount);
    } catch (e) { say('저장하지 못했습니다: ' + korErr(e), true); }
  }
}
async function blobToCanvas(blob) {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement('canvas'); c.width = bmp.width; c.height = bmp.height;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(bmp, 0, 0);
  return c;
}
async function addImagePage(doc, blob) {
  const c = await blobToCanvas(blob);
  const img = await doc.embedJpg(new Uint8Array(await (await canvasBlob(c, 'image/jpeg', 0.92)).arrayBuffer()));
  const W = c.width > c.height ? 841.89 : 595.28, H = W * c.height / c.width;
  doc.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
}

// ───────────────────────── 진입 ─────────────────────────
const TOOLS = { edit: toolEdit, pages: toolPages, toword: toolWord, toexcel: toolExcel, toppt: toolPpt, convert: toolConvert };
export function open(name) {
  const fn = TOOLS[name]; if (!fn) return;
  return fn().catch(e => { console.error('[officetools]', e); alert('도구를 열지 못했습니다: ' + korErr(e)); });
}
export const _test = { pageLines, paragraphs, tableOf, cellValue, buildDocx, docxPara, imageToPdf, addImagePage };
window.OfficeTools = { open, _test };
