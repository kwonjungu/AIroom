const test=require('node:test'),assert=require('node:assert/strict');
const ML=require('../../public/design/month-list.js');
const none=()=>'';const noItems=()=>[];
const cnt=(h,re)=>(h.match(re)||[]).length;

test('수업일수: 평일에서 공휴일 제외', () => {
  assert.equal(ML.buildMonth(2026,11,noItems,none).schoolDays,23);
  const hol=ds=>ds==='2026-12-25'?'성탄절':ds==='2026-12-26'?'토요일공휴':'';
  assert.equal(ML.buildMonth(2026,11,noItems,hol).schoolDays,22);
});
test('2월: 평년 28일, 윤년 29일', () => {
  const a=ML.buildMonth(2027,1,noItems,none),b=ML.buildMonth(2028,1,noItems,none);
  assert.equal(a.days.length,28);assert.equal(b.days.length,29);
  assert.equal(a.schoolDays,20);assert.equal(b.schoolDays,21);
  assert.equal(b.days[28].ds,'2028-02-29');
  assert.equal(ML.buildMonth(2100,1,noItems,none).days.length,28);
});
test('같은 날 행사 여러 건은 각각 한 줄', () => {
  const items=ds=>ds==='2026-12-03'?[{text:'[교무] 가'},{text:'나',startTime:'09:00',endTime:'10:00'},{text:'다',allDay:true}]:[];
  const m=ML.buildMonth(2026,11,items,none);
  const d=m.days[2];assert.equal(d.rows.length,3);
  const html=ML.renderTable(m);
  assert.equal(cnt(html,/<td class="ev">/g),3);
  assert.ok(html.includes('rowspan="3"'));
  assert.ok(html.includes('09:00~10:00'));assert.ok(html.includes('종일'));
});
test('빈 날짜는 빈 한 줄', () => {
  const m=ML.buildMonth(2026,11,noItems,none);
  assert.equal(m.days[0].rows.length,0);
  const html=ML.renderTable(m);
  assert.equal(cnt(html,/<tbody class="day[^"]*is-empty/g),31);
  assert.equal(cnt(html,/<tbody/g),31);
  assert.equal(cnt(html,/<tr>/g),32); // 머리글 1 + 날마다 1
});
test('공휴일은 한 줄로 표시', () => {
  const m=ML.buildMonth(2026,11,ds=>ds==='2026-12-25'?[{text:'행사'}]:[],ds=>ds==='2026-12-25'?'성탄절':'');
  assert.equal(m.days[24].rows.length,2);
  assert.ok(ML.renderTable(m).includes('colspan="3">성탄절'));
});
test('인쇄 문서의 사용자 글은 이스케이프', () => {
  const evil='<img src=x onerror=alert(1)>"\'&';
  const items=ds=>ds==='2026-12-01'?[{text:'[<b>부</b>] '+evil,detail:evil,manager:evil,startTime:'<i>',endTime:'x'}]:[];
  const m=ML.buildMonth(2026,11,items,ds=>ds==='2026-12-02'?evil:'');
  const doc=ML.printDoc(m,'<script>alert(2)</script>');
  assert.ok(!doc.includes('<img'));assert.ok(!doc.includes('<b>부'));
  assert.ok(!doc.includes('<script'));assert.ok(!doc.includes('<i>'));
  assert.ok(doc.includes('&lt;img src=x onerror=alert(1)&gt;&quot;&#39;&amp;'));
  assert.ok(doc.includes('&lt;script&gt;alert(2)&lt;/script&gt;'));
});