// 월중행사 표 — 화면과 인쇄가 함께 쓸 단일 기준 시안.
// 하루 = <tbody class="day"> 하나. 날짜·요일만 rowspan, 행사 한 건 = 한 행(행사·주요활동·담당자 짝 유지).
// 인쇄 시 하루가 쪽 경계에서 쪼개지지 않게 tbody 에 break-inside:avoid, 머리글은 thead 로 쪽마다 반복.
(function(){
  const DOW=['일','월','화','수','목','금','토'];
  const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const pad=n=>String(n).padStart(2,'0');
  const fmt=(y,m,d)=>`${y}-${pad(m+1)}-${pad(d)}`;
  function split(text){const m=String(text||'').match(/^\s*\[([^\]]+)\]\s*(.*)$/);return m?{dept:m[1],body:m[2]}:{dept:'',body:String(text||'')};}
  function timeLabel(it){if(it.allDay)return '종일';if(it.startTime&&it.endTime)return it.startTime+'~'+it.endTime;return it.startTime||'';}

  // 데이터만 만든다(DOM 없음). 화면·인쇄·시험이 모두 이 결과를 쓴다.
  function buildMonth(y,m,getItems,getHoliday){
    const last=new Date(y,m+1,0).getDate();const days=[];let schoolDays=0;
    for(let d=1;d<=last;d++){
      const ds=fmt(y,m,d),dow=new Date(y,m,d).getDay(),holiday=getHoliday(ds)||'';
      if(dow!==0&&dow!==6&&!holiday)schoolDays++;
      const rows=[];
      if(holiday)rows.push({kind:'holiday',name:holiday});
      for(const it of getItems(ds)){const s=split(it.text);rows.push({kind:'event',dept:s.dept,body:s.body,time:timeLabel(it),detail:it.detail||'',manager:it.manager||''});}
      days.push({ds,d,dow,holiday,rows});
    }
    return {y,m,days,schoolDays};
  }

  function renderTable(month,opt={}){
    const compactEmpty=opt.compactEmpty!==false;
    let h=`<table class="ml"><colgroup><col class="c-date"><col class="c-dow"><col class="c-ev"><col class="c-det"><col class="c-mgr"></colgroup>`;
    h+=`<thead><tr><th>날짜</th><th>요일</th><th>행사</th><th>주요활동</th><th>담당자</th></tr></thead>`;
    for(const day of month.days){
      const we=day.dow===0||day.dow===6, red=day.dow===0||day.holiday, blue=day.dow===6&&!day.holiday;
      const cls=['day',we?'is-weekend':'',day.holiday?'is-holiday':'',day.rows.length?'':'is-empty'].filter(Boolean).join(' ');
      const n=Math.max(1,day.rows.length);
      const dateCells=`<td class="date" rowspan="${n}">${month.m+1}.${pad(day.d)}</td><td class="dow ${red?'red':blue?'blue':''}" rowspan="${n}">${DOW[day.dow]}</td>`;
      h+=`<tbody class="${cls}">`;
      if(!day.rows.length){h+=`<tr>${dateCells}<td></td><td></td><td></td></tr>`;}
      day.rows.forEach((r,i)=>{
        h+='<tr>'+(i===0?dateCells:'');
        if(r.kind==='holiday')h+=`<td class="ev holiday" colspan="3">${esc(r.name)}</td>`;
        else h+=`<td class="ev">${r.dept?`<span class="dept">${esc(r.dept)}</span>`:''}<span class="body">${esc(r.body)}</span>${r.time?`<span class="time">${esc(r.time)}</span>`:''}</td><td class="det">${r.detail?esc(r.detail):'<span class="nil">–</span>'}</td><td class="mgr">${esc(r.manager)}</td>`;
        h+='</tr>';
      });
      h+='</tbody>';
    }
    return h+'</table>';
  }

  const PRINT_CSS=`
  @page{size:A4 portrait;margin:11mm 10mm 13mm;@bottom-center{content:counter(page) ' / ' counter(pages);font-family:'Pretendard Variable',Pretendard,sans-serif;font-size:9.5pt;color:#555558}}
  *{box-sizing:border-box}
  body{margin:0;font-family:'Pretendard Variable',Pretendard,system-ui,sans-serif;color:#1d1d1f;font-feature-settings:'tnum';-webkit-print-color-adjust:exact;print-color-adjust:exact}
  .doc-head{display:flex;align-items:flex-end;justify-content:space-between;border-bottom:2px solid #1d1d1f;padding-bottom:8px;margin-bottom:10px}
  .doc-head h1{font-size:20px;font-weight:700;letter-spacing:-.3px;margin:0}
  .doc-head .org{font-size:9.5pt;color:#555558;margin-top:2px}
  .doc-head .meta{font-size:9.5pt;color:#3a3a3c;text-align:right;line-height:1.6}
  .doc-head .meta b{font-size:11pt}
  table.ml{width:100%;border-collapse:collapse;font-size:9.5pt;table-layout:fixed}
  .ml col.c-date{width:14mm}.ml col.c-dow{width:9mm}.ml col.c-ev{width:37%}.ml col.c-mgr{width:18mm}
  .ml thead{display:table-header-group}
  .ml th{background:#f2f2f4;border:1px solid #c7c7cc;border-bottom:1.5px solid #1d1d1f;padding:5px 4px;font-weight:600}
  .ml td{border:1px solid #d1d1d6;padding:3px 6px;vertical-align:top;line-height:1.45;word-break:keep-all;overflow-wrap:anywhere}
  .ml tbody.day{break-inside:avoid;page-break-inside:avoid}
  .ml tbody.day tr:last-child td,.ml tbody.day td[rowspan]{border-bottom:1.3px solid #8e8e93}
  
  .ml th{font-size:9.5pt}
  .ml td.date,.ml td.dow{text-align:center;vertical-align:middle;font-weight:600}
  .ml td.red{color:#d70015}.ml td.blue{color:#0040dd}
  .ml tbody.is-weekend td{background:#f7f7f9}
  .ml tbody.is-empty td{padding-top:1px;padding-bottom:1px;color:#6e6e73}
  .ml tbody.is-empty td.red{color:#d70015}.ml tbody.is-empty td.blue{color:#0040dd}
  .ml .dept{color:#6e6e73;font-weight:600;margin-right:4px}.ml .dept::before{content:'['}.ml .dept::after{content:']'}
  .ml .body{font-weight:600}
  .ml .time{display:inline-block;margin-left:6px;color:#0066cc;font-weight:600;white-space:nowrap}
  .ml td.holiday{color:#d70015;font-weight:600}
  .ml td.mgr{text-align:center}
  .ml .nil{color:#aeaeb2}
  .foot{margin-top:6px;font-size:10px;color:#8e8e93;text-align:right}`;

  function printDoc(month,school){
    return `<!DOCTYPE html><html lang="ko"><head><meta charset="UTF-8"><title>${month.y}년 ${month.m+1}월 월중행사</title>
<link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
<style>${PRINT_CSS}</style></head><body>
<div class="doc-head"><div><h1>${month.y}년 ${month.m+1}월 월중행사</h1><div class="org">${esc(school)}</div></div>
<div class="meta">수업일수 <b>${month.schoolDays}일</b><br>출력 ${new Date().toLocaleDateString('ko-KR')}</div></div>
${renderTable(month)}

</body></html>`;
  }
  const api={buildMonth,renderTable,printDoc,PRINT_CSS,esc};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(typeof window!=='undefined')window.MonthList=api;
})();
