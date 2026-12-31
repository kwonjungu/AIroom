// 백암이 교무수첩 디자인(A안) — 배치와 시스템 아이콘만 맡는다.
//  - 켜고 끄기는 두 SPA <head> 의 디자인 스위치(loader.inline.js)가 한다. 이 파일은 켜졌을 때만 받는다.
//  - 저장 요청을 보내지 않는다. 사용자가 쓴 글과 저장된 아이콘은 지우거나 바꾸지 않는다(정해진 자리의 시스템 글자만 바꿈).
//  - 화면이 다시 그려질 때는 SPA 함수 끝의 airDesign.tabs()/page()/admin() 이 불러 준다. 문서 전체 감시(MutationObserver)는 쓰지 않는다.
(function(){
  var BASE = '/design/', on = false;
  var $ = function(s, r){ return (r || document).querySelector(s); };
  function svg(name){ var b = (window.TP_ICONS || {})[name]; return b ? '<span class="tp-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg></span>' : ''; }

  // ── 탭 ── 아이콘: 탭 ID → 저장된 아이콘 순. 모르는 탭은 저장된 아이콘을 그대로 쓴다.
  var TAB = {'schedule':'calendar-days','home':'layout-dashboard','tab_gyomu':'clipboard-list','tab_insung':'heart-handshake','tab_curriculum':'book-open','tab_sujeong':'school',
    'training':'graduation-cap','news':'newspaper','links':'link-2','collection':'chart-column','pdftools':'file-cog','tdist':'send','ailab':'sparkles','winter-schedule':'sun-snow',
    'checklist':'list-checks','patrol':'moon-star','codocs':'table-2','doyak':'book-open','rental':'package','recruitment':'user-search','zzoom':'presentation'};
  var GROUPS = [
    ['일정·홈', ['schedule','home','news']],
    ['부서', ['tab_gyomu','tab_insung','tab_curriculum','tab_sujeong']],
    ['업무 도구', ['training','winter-schedule','checklist','patrol','doyak','codocs','collection','tdist']],
    ['문서·AI', ['pdftools','ailab','links']],
    ['다른 앱', ['rental','recruitment','zzoom']]
  ];
  function tabIcon(tab){ return (on && svg(TAB[tab.id])) || tab.icon; }
  function tabs(){
    if(!on) return;
    var box = $('#mainTabs'); if(!box) return;
    // 관리 모드에서는 저장된 순서 그대로 둔다(◀▶ 결과가 바로 보이게)
    if(!document.body.classList.contains('admin-mode') && !$(':scope > .tp-group', box)){
      var wraps = [].slice.call(box.querySelectorAll(':scope > .main-tab-wrap')), add = $(':scope > .tab-add-btn', box);
      var put = function(title, list){
        if(!list.length) return;
        var h = document.createElement('div'); h.className = 'tp-group'; h.textContent = title; box.appendChild(h);
        list.forEach(function(w){ box.appendChild(w); });
      };
      var used = [];
      GROUPS.forEach(function(g){ var l = wraps.filter(function(w){ return g[1].indexOf(w.dataset.tab) >= 0; }); used = used.concat(l); put(g[0], l); });
      put('내 탭', wraps.filter(function(w){ return used.indexOf(w) < 0; }));
      if(add) box.appendChild(add);
    }
    document.querySelectorAll('#tpBottom button[data-go]').forEach(function(b){ if(b.dataset.go !== '__menu') b.hidden = !tabBtn(b.dataset.go); });
    sync();
  }
  function tabBtn(id){ return $('#mainTabs .main-tab-wrap[data-tab="' + id + '"] .main-tab'); }

  // ── 배치(한 번만) ──
  function layout(){
    var need = {header:'.header', inner:'.header-inner', left:'.header-left', right:'.header-right', fs:'.font-size-selector', tabs:'.main-tabs-wrapper', info:'.school-info', search:'.global-search-wrap', date:'#currentDate'};
    var e = {}; Object.keys(need).forEach(function(k){ e[k] = $(need[k]); if(!e[k]) throw new Error('화면 요소 없음: ' + need[k]); });
    var side = document.createElement('aside'); side.className = 'tp-side'; side.setAttribute('aria-label', '메뉴');
    var foot = document.createElement('div'); foot.className = 'tp-side-foot';
    foot.append(e.fs, e.right); side.append(e.left, e.tabs, foot);
    var copyBar = $('#copyBar'); if(copyBar) copyBar.after(side); else document.body.prepend(side);
    var bar = document.createElement('div'); bar.className = 'tp-topbar'; bar.appendChild(e.date);
    document.querySelectorAll('.header-bg-btn').forEach(function(b){ bar.appendChild(b); });
    e.inner.append(bar, e.search); e.header.after(e.info);
  }

  // ── 시스템 아이콘 ── 정해진 자리의 글자가 정확히 그 이모지로 시작할 때만 선 아이콘으로 바꾼다
  function sys(el, emoji, icon){
    if(!el) return;
    for(var n = el.firstChild; n; n = n.nextSibling){
      if(n.nodeType !== 3 || !n.textContent.trim()) continue;
      var t = n.textContent.replace(/^\s+/, '');
      if(t.indexOf(emoji) === 0 && svg(icon)){ n.textContent = t.slice(emoji.length).replace(/^\ufe0f?\s*/, ''); el.insertAdjacentHTML('afterbegin', svg(icon)); }
      return;
    }
  }
  function chrome(){
    var logo = $('.school-icon'); if(logo) logo.innerHTML = '<img src="' + BASE + 'assets/baekam-emblem.svg" alt="백암초 교표">';
    document.querySelectorAll('.header-right button').forEach(function(b){ sys(b, '📊', 'chart-column'); sys(b, '🚪', 'log-out'); });
    sys($('.font-size-selector button'), '❓', 'circle-help');
    sys($('.header-bg-btn'), '📷', 'image');
    var info = document.querySelectorAll('.school-info-inner > span');
    sys(info[0], '📞', 'phone'); sys(info[1], '📍', 'map-pin'); sys(info[2], '🌐', 'globe');
    [['wxTemp','🌡️','thermometer'],['wxHum','💧','droplets'],['wxDust','😷','wind'],['wxPm25','🌫️','cloud-fog']].forEach(function(w){ var b = document.getElementById(w[0]); if(b) sys(b.parentElement, w[1], w[2]); });
    sys($('#wxPosterBtn'), '📢', 'siren'); sys($('.school-links a'), '📊', 'chart-column');
    var s = $('.global-search-bar .search-icon'); if(s) s.innerHTML = svg('search');
    sys($('.schedule-print-btn'), '🖨️', 'printer'); sys($('.schedule-undo-btn'), '↩️', 'undo-2'); sys($('.meal-title'), '🍚', 'utensils');
    var auth = $('.auth-box');
    if(auth) auth.insertAdjacentHTML('afterbegin', '<div class="tp-auth-art tp-auth-school"><img src="' + BASE + 'assets/baekam-emblem.svg" alt=""><b>백암초등학교</b><span>교직원 업무 공간</span></div>');
    var inner = $('.school-info-inner');
    if(inner){
      var t = document.createElement('button'); t.type = 'button'; t.className = 'tp-info-toggle'; t.textContent = '학교 연락처'; t.setAttribute('aria-expanded', 'false');
      t.onclick = function(){ var o = document.body.classList.toggle('tp-info-open'); t.textContent = o ? '연락처 접기' : '학교 연락처'; t.setAttribute('aria-expanded', o); };
      inner.appendChild(t);
    }
  }
  function admin(){ if(!on) return; var b = $('#btnAdmin'); if(!b) return; var a = document.body.classList.contains('admin-mode'); b.style.background = ''; b.innerHTML = svg('settings') + (a ? '관리 켜짐' : '관리'); b.setAttribute('aria-pressed', a); }

  // ── 휴대폰 아래 메뉴 ──
  var BOTTOM = [['schedule','학교 일정','calendar-days','일정'],['home','교무실 홈','layout-dashboard','홈'],['checklist','확인대장','list-checks','확인'],['__menu','전체 메뉴','menu','전체']];
  function menu(open){ document.body.classList.toggle('tp-menu-open', open); sync(); }
  function bottom(){
    var nav = document.createElement('nav'); nav.id = 'tpBottom'; nav.setAttribute('aria-label', '자주 쓰는 메뉴');
    nav.innerHTML = BOTTOM.map(function(b){ return '<button type="button" data-go="' + b[0] + '" aria-label="' + b[1] + '">' + svg(b[2]) + '<span>' + b[3] + '</span></button>'; }).join('');
    nav.addEventListener('click', function(ev){
      var b = ev.target.closest('button'); if(!b) return;
      if(b.dataset.go === '__menu'){ menu(!document.body.classList.contains('tp-menu-open')); return; }
      var t = tabBtn(b.dataset.go); menu(false); if(t){ t.click(); window.scrollTo(0, 0); }
    });
    document.body.appendChild(nav);
    document.addEventListener('keydown', function(ev){ if(ev.key === 'Escape' && document.body.classList.contains('tp-menu-open')) menu(false); });
  }
  function sync(){
    var nav = $('#tpBottom'); if(!nav) return;
    var open = document.body.classList.contains('tp-menu-open'), a = $('#mainTabs .main-tab.active'), w = a && a.closest('.main-tab-wrap'), cur = w ? w.dataset.tab : '';
    nav.querySelectorAll('button').forEach(function(b){ var hit = open ? b.dataset.go === '__menu' : b.dataset.go === cur; b.classList.toggle('on', hit); if(b.dataset.go === '__menu') b.setAttribute('aria-expanded', open); else if(hit) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
  }
  function page(){ if(!on) return; if(document.body.classList.contains('tp-menu-open')) menu(false); else sync(); }
  // 시연본 위 띠 높이만큼 붙박이 메뉴를 내린다
  function setTop(){ var c = $('#copyBar'); document.documentElement.style.setProperty('--tp-top', (c ? c.getBoundingClientRect().height : 0) + 'px'); }

  // ── 월중행사 인쇄: 화면과 같은 계산(공휴일 제외, 행사 1건 = 1행) ── 처리했으면 true
  function printMonth(d, getItems, getHoliday){
    if(!on || !window.MonthList) return false;
    var month = MonthList.buildMonth(d.getFullYear(), d.getMonth(), function(ds){ return getItems(ds) || []; }, function(ds){ return (getHoliday && getHoliday(ds)) || ''; });
    var w = window.open('', '_blank', 'width=900,height=1000');
    if(!w){ alert('팝업이 막혀 인쇄 창을 열지 못했습니다. 주소창 오른쪽에서 팝업을 허용해 주세요.'); return true; }
    w.document.write(MonthList.printDoc(month, window.IS_COPY ? '새봄초등학교 (시연 가상 데이터)' : '백암초등학교').replace('</body>',
      '<script>(document.fonts?document.fonts.ready:Promise.resolve()).then(function(){setTimeout(function(){print()},200)})<\/script></body>'));
    w.document.close(); return true;
  }

  window.airDesign = {
    tabIcon: tabIcon, tabs: tabs, page: page, admin: admin, printMonth: printMonth,
    start: function(base){
      if(on) return; BASE = base || BASE;
      // 본문 글꼴(Pretendard). 못 받아도 기본 글꼴로 보인다.
      var f = document.createElement('link'); f.rel = 'stylesheet'; f.href = 'https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css'; document.head.appendChild(f);
      layout(); on = true; // 요소가 없으면 layout 이 아무것도 옮기지 않고 던진다 → 예전 화면
      [chrome, bottom, admin, setTop].forEach(function(f){ try{ f(); }catch(e){ console.error('[design]', e); } }); // 꾸미기 하나가 실패해도 기능은 살린다
      window.addEventListener('resize', setTop);
      if(typeof renderTabs === 'function' && $('#mainTabs .main-tab-wrap')) renderTabs(); // 이미 그려졌으면 아이콘·묶음을 입혀 다시
    },
    stop: function(){ on = false; }
  };
})();
