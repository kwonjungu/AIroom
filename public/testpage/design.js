// 백암이 디자인 시험판(/testpage) — 화면 동작은 그대로 두고 겉모습만 바꾼다.
// 1) 이모지 → Lucide 선 아이콘  2) SVG 로고·같은 톤 그림  3) 월중행사 인쇄를 화면과 같은 행 규칙으로
(function(){
  var IC = window.TP_ICONS || {};
  function svg(name){ var b = IC[name]; return b ? '<span class="tp-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg></span>' : ''; }
  var LOGO = '<svg viewBox="0 0 32 32" aria-label="백암이"><rect width="32" height="32" rx="8" fill="#0066cc"/><path d="M8 14.5 16 8l8 6.5V24H8z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><circle cx="16" cy="17.5" r="2.6" fill="#fff"/></svg>';
  // 글 앞머리의 이모지(와 뒤 공백)를 떼어 낸다. 이모지가 아니면 그대로.
  var EMO = /^[\s‍️←-⯿⌀-⏿☀-➿\u{1F000}-\u{1FAFF}]+/u;
  function strip(el, icon){
    // 앱이 글자를 다시 쓰면 아이콘이 사라지므로, 아이콘이 붙어 있는지로 판단한다
    if(!el || el.querySelector(':scope > .tp-ic')) return;
    for(var n = el.firstChild; n; n = n.nextSibling){
      if(n.nodeType === 3){ if(!n.textContent.trim()) continue; n.textContent = n.textContent.replace(EMO, ''); }
      break;
    }
    if(icon && IC[icon]) el.insertAdjacentHTML('afterbegin', svg(icon));
  }

  // ── 탭 아이콘 ──
  var TAB = {'schedule':'calendar-days','home':'layout-dashboard','tab_gyomu':'clipboard-list','tab_insung':'heart-handshake','tab_curriculum':'book-open','tab_sujeong':'school',
    'training':'graduation-cap','news':'newspaper','links':'link-2','collection':'chart-column','pdftools':'file-cog','tdist':'send','ailab':'sparkles','winter-schedule':'sun-snow',
    'checklist':'list-checks','patrol':'moon-star','codocs':'table-2','rental':'package','recruitment':'user-search','zzoom':'presentation'};
  var TITLE = {'교구 대여소':'package','채용 관리 시스템':'user-search','채용 관리':'user-search','회의진행 앱':'presentation'};
  function decorateTabs(){
    document.querySelectorAll('#mainTabs .main-tab').forEach(function(b){
      var m = (b.getAttribute('onclick') || '').match(/switchPage\('([^']+)'/);
      var id = m && m[1];
      var name = (id && TAB[id]) || TITLE[(b.textContent || '').replace(EMO, '').replace('↗', '').trim()] || null;
      // 교사가 만든 탭은 이모지를 그대로 둔다(데이터이므로)
      if(name) strip(b, name);
    });
  }
  function hookTabs(){
    if(typeof window.renderTabs !== 'function' || window.renderTabs.__tp) return;
    var orig = window.renderTabs;
    window.renderTabs = function(){ var r = orig.apply(this, arguments); try{ decorateTabs(); }catch(e){} return r; };
    window.renderTabs.__tp = true;
  }

  // ── 머리·정보 줄 ──
  function decorateChrome(){
    var si = document.querySelector('.school-icon'); if(si && !si.dataset.tp){ si.innerHTML = LOGO; si.dataset.tp = 1; }
    document.querySelectorAll('.header-right .btn-admin, .header-right .btn-server-status').forEach(function(b){
      var t = b.textContent; strip(b, /로그아웃/.test(t) ? 'log-out' : /서버/.test(t) ? 'chart-column' : 'settings');
    });
    var help = document.querySelector('.font-size-selector button'); if(help && /사용법|도움|❓/.test(help.textContent)) strip(help, 'circle-help');
    var bg = document.querySelector('.header-bg-btn'); if(bg) strip(bg, 'image');
    var info = document.querySelectorAll('.school-info-inner > span');
    if(info[0]) strip(info[0], 'phone'); if(info[1]) strip(info[1], 'map-pin'); if(info[2]) strip(info[2], 'globe');
    var wx = {'wxTemp':'thermometer','wxHum':'droplets','wxDust':'wind','wxPm25':'cloud-fog'};
    Object.keys(wx).forEach(function(id){ var b = document.getElementById(id); if(b && b.parentElement) strip(b.parentElement, wx[id]); });
    var poster = document.getElementById('wxPosterBtn'); if(poster) strip(poster, 'siren');
    var link = document.querySelector('.school-links a'); if(link) strip(link, 'chart-column');
    var sIcon = document.querySelector('.global-search-bar .search-icon'); if(sIcon && !sIcon.dataset.tp){ sIcon.innerHTML = svg('search'); sIcon.dataset.tp = 1; }
    var pb = document.querySelector('.schedule-print-btn'); if(pb) strip(pb, 'printer');
    var ub = document.querySelector('.schedule-undo-btn'); if(ub) strip(ub, 'undo-2');
    var mt = document.querySelector('.meal-title'); if(mt) strip(mt, 'utensils');
    var mc = document.getElementById('mealCard');
    if(mc && !mc.querySelector('.tp-meal-art')) mc.insertAdjacentHTML('afterbegin', '<img class="tp-meal-art" src="/testpage/assets/06-meal.webp" alt="">');
    var ab = document.querySelector('.auth-box');
    if(ab && !ab.querySelector('.tp-auth-art')) ab.insertAdjacentHTML('afterbegin', '<div class="tp-auth-art" aria-hidden="true"></div>');
  }

  // ── 월중행사 인쇄: 화면과 같은 규칙(행사 1건 = 1행, 공휴일 줄, 수업일수 = 평일 − 평일 공휴일) ──
  function hookPrint(){
    if(typeof window.printSchedule !== 'function' || window.printSchedule.__tp || !window.MonthList) return;
    var orig = window.printSchedule;
    window.printSchedule = function(mode){
      if(mode !== 'list') return orig.apply(this, arguments);
      try{ if(typeof closePrintMenu === 'function') closePrintMenu(); }catch(e){}
      var d = new Date(scheduleDate);
      var month = MonthList.buildMonth(d.getFullYear(), d.getMonth(),
        function(ds){ return getScheduleItems(ds) || []; },
        function(ds){ return getHolidayName(ds) || ''; });
      var school = window.IS_COPY ? '새봄초등학교 (시연 가상 데이터)' : '백암초등학교';
      var w = window.open('', '_blank', 'width=900,height=1000');
      if(!w){ alert('팝업이 막혀 인쇄 창을 열지 못했습니다. 주소창 오른쪽에서 팝업을 허용해 주세요.'); return; }
      w.document.write(MonthList.printDoc(month, school).replace('</body>',
        '<script>(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){print()},200)})<\/script></body>'));
      w.document.close();
    };
    window.printSchedule.__tp = true;
  }

  function badge(){
    if(document.getElementById('tpBadge')) return;
    document.body.insertAdjacentHTML('beforeend', '<div id="tpBadge">' + svg('sparkles') + '디자인 시험판 · 시연 가상 데이터 · <a href="/">운영 화면</a><button title="닫기" onclick="this.parentNode.remove()">✕</button></div>');
  }

  function run(){ hookTabs(); hookPrint(); try{ decorateTabs(); decorateChrome(); }catch(e){ console.warn('[testpage]', e); } }
  // 화면이 다시 그려지면(탭 전환·관리 모드 등) 다시 꾸민다
  var t = null;
  new MutationObserver(function(){ clearTimeout(t); t = setTimeout(run, 60); }).observe(document.documentElement, {childList:true, subtree:true});
  document.addEventListener('DOMContentLoaded', function(){ run(); badge(); setTimeout(run, 400); });
  run();
})();
