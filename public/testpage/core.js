// 백암이 디자인 시안(/testpage/1~6) 공통 코어. 4=A 교무수첩, 5=B 교실 칠판, 6=C 공문서.
// 화면 동작(운영 코드)은 그대로 두고, 요소를 옮겨 배치를 바꾸고 겉모습을 입힌다.
//  - <html data-tp="1|2|3"> 로 시안을 고른다. 1·3 = 왼쪽 사이드바, 2 = 위쪽 메뉴 막대.
//  - 탭은 묶음(일정·홈 / 부서 / 업무 도구 / 문서·AI / 다른 앱 / 내 탭)으로 나눠 보여 준다. 교사가 만든 탭은 '내 탭'.
//  - 월중행사 인쇄는 화면과 같은 규칙(행사 1건 = 1행, 공휴일 줄, 수업일수 = 평일 - 평일 공휴일).
(function(){
  var V = document.documentElement.getAttribute('data-tp') || '1';
  var SIDE = V === '1' || V === '3' || V === '4' || V === '5';
  var NEW = +V >= 4; // 시안 4·5·6: 그림 띠·급식 그림 없음, 로고는 교표(window.TP_LOGO 로 시안별 교체 가능)
  var IC = window.TP_ICONS || {};
  function svg(name){ var b = IC[name]; return b ? '<span class="tp-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg></span>' : ''; }
  var LOGO = '<svg viewBox="0 0 32 32" aria-label="백암이"><rect width="32" height="32" rx="8" fill="currentColor"/><path d="M8 14.5 16 8l8 6.5V24H8z" fill="none" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/><circle cx="16" cy="17.5" r="2.6" fill="#fff"/></svg>';
  var EMO = /^[\s‍️←-⯿⌀-⏿☀-➿\u{1F000}-\u{1FAFF}]+/u;
  function strip(el, icon){
    if(!el || el.querySelector(':scope > .tp-ic')) return;
    for(var n = el.firstChild; n; n = n.nextSibling){
      if(n.nodeType === 3){ if(!n.textContent.trim()) continue; n.textContent = n.textContent.replace(EMO, ''); }
      break;
    }
    if(icon && IC[icon]) el.insertAdjacentHTML('afterbegin', svg(icon));
  }

  // ── 탭 아이콘과 묶음 ──
  var TAB = {'schedule':'calendar-days','home':'layout-dashboard','tab_gyomu':'clipboard-list','tab_insung':'heart-handshake','tab_curriculum':'book-open','tab_sujeong':'school',
    'training':'graduation-cap','news':'newspaper','links':'link-2','collection':'chart-column','pdftools':'file-cog','tdist':'send','ailab':'sparkles','winter-schedule':'sun-snow',
    'checklist':'list-checks','patrol':'moon-star','codocs':'table-2','rental':'package','recruitment':'user-search','zzoom':'presentation'};
  var GROUPS = [
    ['일정·홈', ['schedule','home','news']],
    ['부서', ['tab_gyomu','tab_insung','tab_curriculum','tab_sujeong']],
    ['업무 도구', ['training','winter-schedule','checklist','patrol','codocs','collection','tdist']],
    ['문서·AI', ['pdftools','ailab','links']],
    ['다른 앱', ['rental','recruitment','zzoom']]
  ];
  function tabIdOf(wrap){
    var b = wrap.querySelector('.main-tab'); if(!b) return null;
    var m = (b.getAttribute('onclick') || '').match(/switchPage\('([^']+)'/); if(m) return m[1];
    var h = b.getAttribute('href') || '';
    if(/rental/.test(h)) return 'rental'; if(/recruit/.test(h)) return 'recruitment'; if(/zzoom/.test(h)) return 'zzoom';
    return 'link:' + h;
  }
  function decorateTabs(){
    var box = document.getElementById('mainTabs'); if(!box) return;
    var wraps = [].slice.call(box.querySelectorAll(':scope > .main-tab-wrap'));
    // 관리 모드에서는 묶지 않고 저장된 순서 그대로 보여 준다(◀▶ 순서 바꾸기가 바로 보이게).
    // renderTabs 가 innerHTML 을 새로 쓰면 묶음 제목이 사라진다 → 그때만 다시 묶는다.
    if(!wraps.length || box.querySelector(':scope > .tp-group') || document.body.classList.contains('admin-mode')) { iconsOnly(wraps); return; }
    // 묶음 안에서도 저장된 탭 순서(renderTabs 가 그린 순서)를 지킨다
    var buckets = GROUPS.map(function(){ return []; }), rest = [];
    wraps.forEach(function(w){ var id = tabIdOf(w); w.dataset.tab = id || ''; var gi = id && id.indexOf('link:') !== 0 ? findGroup(id) : -1; if(gi >= 0) buckets[gi].push(w); else rest.push(w); });
    var add = box.querySelector(':scope > .tab-add-btn');
    GROUPS.forEach(function(g, i){
      if(!buckets[i].length) return;
      box.insertAdjacentHTML('beforeend', '<div class="tp-group">' + g[0] + '</div>');
      buckets[i].forEach(function(w){ box.appendChild(w); });
    });
    if(rest.length){ box.insertAdjacentHTML('beforeend', '<div class="tp-group">내 탭</div>'); rest.forEach(function(w){ box.appendChild(w); }); }
    if(add) box.appendChild(add);
    iconsOnly(wraps);
  }
  function findGroup(id){ for(var i = 0; i < GROUPS.length; i++) if(GROUPS[i][1].indexOf(id) >= 0) return i; return -1; }
  function iconsOnly(wraps){
    wraps.forEach(function(w){ var id = w.dataset.tab || tabIdOf(w); var b = w.querySelector('.main-tab'); if(b && TAB[id]) strip(b, TAB[id]); });
  }
  function hookTabs(){
    if(typeof window.renderTabs !== 'function' || window.renderTabs.__tp) return;
    var orig = window.renderTabs;
    window.renderTabs = function(){ var r = orig.apply(this, arguments); try{ decorateTabs(); }catch(e){ console.warn('[testpage]', e); } return r; };
    window.renderTabs.__tp = true;
  }

  // ── 배치 바꾸기(한 번만) ──
  function layout(){
    if(document.body.dataset.tpLayout) return;
    var header = document.querySelector('.header'), left = document.querySelector('.header-left'), right = document.querySelector('.header-right'),
        fs = document.querySelector('.font-size-selector'), tabs = document.querySelector('.main-tabs-wrapper'), info = document.querySelector('.school-info'),
        search = document.querySelector('.global-search-wrap'), date = document.getElementById('currentDate');
    if(!header || !left || !right || !tabs || !info || !search) return;
    document.body.dataset.tpLayout = V;
    if(SIDE){
      // 왼쪽 사이드바: 로고 / 묶음 메뉴 / (글씨 크기·사용법·관리·서버현황·로그아웃)
      var side = document.createElement('aside'); side.className = 'tp-side';
      var foot = document.createElement('div'); foot.className = 'tp-side-foot';
      side.appendChild(left); side.appendChild(tabs); foot.appendChild(fs); foot.appendChild(right); side.appendChild(foot);
      document.body.insertBefore(side, document.body.firstChild);
      // 머리 막대(본문 위): 오늘 날짜 · 학교 정보·날씨 · 통합 검색
      var inner = header.querySelector('.header-inner');
      var bar = document.createElement('div'); bar.className = 'tp-topbar';
      if(date) bar.appendChild(date);
      var bgb = header.querySelector('.header-bg-btn'); if(bgb) bar.appendChild(bgb); // 관리 모드 '배경 변경'이 검색 칸을 덮지 않게
      inner.appendChild(bar); inner.appendChild(search); header.after(info);
    } else {
      // 위쪽 막대: [로고] [통합 검색] [날짜·관리·서버현황·로그아웃] / 메뉴 막대 / 학교 정보 줄(+글씨 크기)
      var inner2 = header.querySelector('.header-inner');
      inner2.insertBefore(search, right);
      header.after(tabs); tabs.after(info);
      // 글씨 크기·사용법은 머리 오른쪽 단추들 앞에, 오늘 날짜는 학교 정보 띠 맨 앞에
      if(fs) right.insertBefore(fs, right.firstChild);
      var bgb2 = header.querySelector('.header-bg-btn'); if(bgb2) right.appendChild(bgb2);
      // 주의: 시연본 스크립트가 '.school-info-inner > span' 순서로 실제 학교 정보를 가상 정보로 바꾼다.
      // 날짜(span)를 그 바로 아래에 넣으면 순서가 밀려 실제 주소가 남으므로 div 로 감싸 넣는다.
      var infoInner = info.querySelector('.school-info-inner');
      if(infoInner && date){ var box = document.createElement('div'); box.className = 'tp-datebox'; box.appendChild(date); infoInner.insertBefore(box, infoInner.firstChild); }
    }
  }

  // ── 머리·정보 줄 꾸미기 ──
  function decorateChrome(){
    var si = document.querySelector('.school-icon'); if(si && !si.dataset.tp){ si.innerHTML = window.TP_LOGO || (NEW ? '<img src="/testpage/assets/baekam-emblem.svg" alt="백암초 교표">' : LOGO); si.dataset.tp = 1; }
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
    if(!NEW && mc && !mc.querySelector('.tp-meal-art')) mc.insertAdjacentHTML('afterbegin', '<img class="tp-meal-art" src="/testpage/assets/06-meal.webp" alt="">');
    var ab = document.querySelector('.auth-box');
    if(ab && !ab.querySelector('.tp-auth-art')) ab.insertAdjacentHTML('afterbegin', NEW
      ? '<div class="tp-auth-art tp-auth-school"><img src="/testpage/assets/baekam-emblem.svg" alt=""><b>백암초등학교</b><span>교직원 업무 공간</span></div>'
      : '<div class="tp-auth-art" aria-hidden="true"></div>');
    // 교무실 홈 위에 같은 톤 그림 띠
    var home = document.getElementById('page-home');
    if(!NEW && home && !home.querySelector('.tp-hero')) home.insertAdjacentHTML('afterbegin',
      '<div class="tp-hero"><div><b>교무실 홈</b><span>부서 소식과 자주 쓰는 자료를 한곳에서 봅니다</span></div><img src="/testpage/assets/13-hub.webp" alt=""></div>');
  }

  // ── 월중행사 인쇄 ──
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
    var links = ['1','2','3','4','5','6'].map(function(k){ return '<a href="/testpage/' + k + '/"' + (k === V ? ' class="on"' : '') + '>' + (+k >= 4 ? '시안 ' + {4:'A',5:'B',6:'C'}[k] : '시안 ' + k) + '</a>'; }).join('');
    document.body.insertAdjacentHTML('beforeend', '<div id="tpBadge">' + svg('sparkles') + '<span>디자인 시안</span>' + links +
      '<a href="/testpage/">비교</a><button title="닫기" onclick="this.parentNode.remove()">✕</button></div>');
  }

  function run(){ hookTabs(); hookPrint(); try{ layout(); decorateTabs(); decorateChrome(); }catch(e){ console.warn('[testpage]', e); } }
  var t = null;
  new MutationObserver(function(){ clearTimeout(t); t = setTimeout(run, 60); }).observe(document.documentElement, {childList:true, subtree:true});
  document.addEventListener('DOMContentLoaded', function(){ run(); badge(); setTimeout(run, 400); });
  run();
})();
