const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('fs'),vm=require('vm'),path=require('path');
const root=path.join(__dirname,'../..');
const read=f=>fs.readFileSync(path.join(root,f),'utf8');
function load(files,tp){const sb={window:{},document:{documentElement:{getAttribute:()=>tp}}};vm.createContext(sb);for(const f of files)vm.runInContext(read(f),sb);return sb.window.TP_ICONS;}
const merged=load(['public/design/icons.js'],'4');

test('원래 두 파일을 차례로 실행한 결과와 같다(키·값·개수)', () => {
  const orig=load(['public/testpage/icons.js','public/testpage/assets/baekam-icons/baekam-icons.js'],'4');
  assert.deepEqual(Object.keys(merged).sort(),Object.keys(orig).sort());
  for(const k of Object.keys(orig))assert.equal(merged[k],orig[k],k);
});
test('menu 아이콘이 있고 백암 고유 아이콘이다', () => {
  assert.ok(merged.menu&&merged.menu.includes('<path'));
});
test('<script 와 on* 속성이 없다', () => {
  const src=read('public/design/icons.js');
  assert.ok(!/<script/i.test(src));
  for(const [k,v] of Object.entries(merged)){
    assert.ok(!/<script/i.test(v),k);
    assert.ok(!/\son[a-z]+\s*=/i.test(v),k);
    assert.ok(!/javascript:/i.test(v),k);
  }
});
test('값은 도형 태그 문자열이다', () => {
  for(const [k,v] of Object.entries(merged))assert.match(v,/^<(path|rect|circle|line|polyline)/,k);
});
test('assets 가 원본과 바이트 동일', () => {
  for(const f of ['baekam-emblem.svg','baekam-campus.webp'])
    assert.ok(fs.readFileSync(path.join(root,'public/design/assets',f)).equals(fs.readFileSync(path.join(root,'public/testpage/assets',f))),f);
});