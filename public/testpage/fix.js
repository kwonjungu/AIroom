// 시안 4·5·6 공통 수정 — Claude 담당
//  - 학교 연락처 접기 단추, 확인대장 본인 칸 맨 앞, 휴대폰 아래 탭 4개 + '전체' 메뉴 시트
(function(){
  var IC = window.TP_ICONS || {};
  if(!IC.menu) IC.menu = '<path d="M4 6h16"/><path d="M4 12h16"/><path d="M4 18h16"/>'; // Lucide menu
  function svg(n){ var b = IC[n]; return b ? '<span class="tp-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg></span>' : ''; }
  function myName(){ try{ return (localStorage.getItem('airoom_ws_name') || '').trim(); }catch(e){ return ''; } }

  // 연락처 접기
  function infoToggle(){
    var inner = document.querySelector('.school-info-inner'); if(!inner || inner.querySelector('.tp-info-toggle')) return;
    var b = document.createElement('button'); b.type = 'button'; b.className = 'tp-info-toggle';
    function label(){ b.textContent = document.body.classList.contains('tp-info-open') ? '연락처 접기' : '학교 연락처'; }
    b.onclick = function(){ document.body.classList.toggle('tp-info-open'); label(); };
    label(); inner.appendChild(b);
  }

  // 확인대장 본인 칸
  function markMe(){
    var me = myName(); if(!me) return;
    document.querySelectorAll('#page-checklist .cl-entry').forEach(function(e){
      var n = e.querySelector('.cl-entry-name'); var hit = n && n.textContent.trim() === me;
      if(hit !== e.classList.contains('tp-me')) e.classList.toggle('tp-me', hit);
    });
  }

  // 이모지 걷어내기(진단: 이모지·선 아이콘 혼용) — 아이콘만 든 요소는 숨기고, 제목·단추 앞 이모지는 뗀다
  var ONLY = /^[\s\u200d\ufe0f]*(?:\p{Extended_Pictographic}[\s\u200d\ufe0f\u{1F3FB}-\u{1F3FF}]*)+$/u;
  var LEAD = /^\s*(?:\p{Extended_Pictographic}[\u200d\ufe0f\u{1F3FB}-\u{1F3FF}]*)+\s*/u;
  function emoji(){
    var root = document.querySelector('.page.active') || document.body;
    root.querySelectorAll('span,i,em,div').forEach(function(e){
      if(e.children.length || e.classList.contains('tp-emo')) return;
      var t = e.textContent; if(t && t.length < 9 && ONLY.test(t)) e.classList.add('tp-emo');
    });
    root.querySelectorAll('h1,h2,h3,h4,button,label,a,b,strong,.cl-card-head div,.section-item div').forEach(function(e){
      var n = e.firstChild; while(n && n.nodeType === 3 && !n.textContent.trim()) n = n.nextSibling;
      if(n && n.nodeType === 3 && LEAD.test(n.textContent)){ var r = n.textContent.replace(LEAD, ''); if(r.trim()) n.textContent = r; }
    });
  }

  // 휴대폰 아래 탭
  var BOTTOM = [['schedule','학교 일정','calendar-days','일정'],['home','교무실 홈','layout-dashboard','홈'],['checklist','확인대장','list-checks','확인'],['__menu','전체','menu','전체']];
  function tabBtn(id){ return document.querySelector('.main-tab[onclick*="switchPage(\'' + id + '\'"]'); }
  function bottom(){
    if(document.getElementById('tpBottom')) return;
    var nav = document.createElement('nav'); nav.id = 'tpBottom'; nav.setAttribute('aria-label', '자주 쓰는 메뉴');
    nav.innerHTML = BOTTOM.map(function(b){ return '<button type="button" data-go="' + b[0] + '" aria-label="' + b[1] + '">' + (svg(b[2]) || '') + '<span>' + b[3] + '</span></button>'; }).join('');
    nav.addEventListener('click', function(ev){
      var btn = ev.target.closest('button'); if(!btn) return;
      var go = btn.dataset.go;
      if(go === '__menu'){ document.body.classList.toggle('tp-menu-open'); setHead(); sync(); return; }
      document.body.classList.remove('tp-menu-open');
      var t = tabBtn(go); if(t) t.click(); window.scrollTo(0, 0); sync();
    });
    document.body.appendChild(nav);
  }
  // 시연본 위 띠(#copyBar, 화면 위에 붙음) 높이만큼 머리를 내려 겹치지 않게
  function setTop(){ var c = document.getElementById('copyBar'); document.documentElement.style.setProperty('--tp-top', (c ? c.getBoundingClientRect().height : 0) + 'px'); }
  window.addEventListener('resize', setTop);
  function setHead(){ var h = document.querySelector('.header'); if(h) document.documentElement.style.setProperty('--tp-head', h.getBoundingClientRect().bottom + 'px'); }
  function current(){ var a = document.querySelector('.main-tab.active'); var m = a && (a.getAttribute('onclick') || '').match(/switchPage\('([^']+)'/); return m ? m[1] : ''; }
  function sync(){
    var nav = document.getElementById('tpBottom'); if(!nav) return;
    var open = document.body.classList.contains('tp-menu-open'), cur = current();
    nav.querySelectorAll('button').forEach(function(b){ b.classList.toggle('on', open ? b.dataset.go === '__menu' : b.dataset.go === cur); });
  }
  // 메뉴 시트에서 탭을 고르면 시트를 닫는다
  document.addEventListener('click', function(ev){
    if(ev.target.closest('.main-tab') && document.body.classList.contains('tp-menu-open')){ document.body.classList.remove('tp-menu-open'); setTimeout(sync, 50); }
    else if(ev.target.closest('.main-tab')) setTimeout(sync, 50);
  }, true);

  function run(){ try{ setTop(); infoToggle(); markMe(); emoji(); bottom(); sync(); }catch(e){ console.warn('[testpage fix]', e); } }
  var t = null;
  new MutationObserver(function(){ clearTimeout(t); t = setTimeout(run, 80); }).observe(document.documentElement, {childList:true, subtree:true});
  document.addEventListener('DOMContentLoaded', function(){ run(); setTimeout(run, 500); });
  run();
})();

/* 주소에 ?login 이 있으면 로그인 화면을 미리보기로 띄움(시안 확인용) */
(function(){
  if(!/[?&]login\b/.test(location.search)) return;
  function show(){ var o=document.getElementById('authOverlay'); if(!o) return; o.classList.remove('hidden'); o.style.display=''; o.style.opacity='1'; }
  window.addEventListener('load', function(){ show(); setTimeout(show, 800); });
})();
