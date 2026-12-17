// 시안 C 공문서 전용 동작
//  1) 메뉴 막대: core.js 가 만든 묶음(.tp-group)을 '묶음 단추 + 펼침 목록'(.tp6-menu)으로 바꾼다.
//     - 누르면 열림(마우스만 올려서는 안 열림). Esc·바깥 누름·메뉴 고름으로 닫힘. ↓↑ 로 항목 이동.
//     - 현재 탭이 든 묶음은 단추에 '묶음 › 탭 이름'으로 표시.
//     - 관리 모드는 core.js 처럼 묶지 않는다(저장 순서 그대로, ◀▶ 순서 바꾸기).
//  2) 대표 장치 — 메타 한 줄(.tp6-meta): 목록·표 위에 '담당 · 마감 · 등록 · (그 밖)' 순서, 날짜는 '2026. 10. 30.' 한 형식.
//     화면에 이미 있는 값만 옮겨 적는다. 없는 칸은 빼고, 원본 글은 고치지 않고 CSS 로만 숨긴다.
//  3) core.js 가 지우지 못한 이모지(섹션 아이콘·제목·단추) 정리.
(function(){
  if(document.documentElement.getAttribute('data-tp') !== '6') return;
  var EMO = /^[\s‍️←-⯿⌀-⏿☀-➿\u{1F000}-\u{1FAFF}]+/u;
  var EMO_ALL = /[‍️☀-➿⬀-⯿\u{1F000}-\u{1FAFF}]/gu;
  var CARET = '<svg class="tp6-caret" viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  function admin(){ return document.body && document.body.classList.contains('admin-mode'); }
  function esc(s){ return String(s).replace(/[&<>"]/g, function(c){ return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }

  // ───────── 1. 메뉴 묶음 + 펼침 ─────────
  var seq = 0;
  function makeMenu(label){
    var id = 'tp6p' + (++seq);
    var m = document.createElement('div'); m.className = 'tp6-menu';
    m.innerHTML = '<button type="button" class="tp6-menu-btn" aria-haspopup="true" aria-expanded="false" aria-controls="' + id + '">' +
      '<span class="tp6-menu-label">' + esc(label) + '</span><span class="tp6-menu-cur"></span>' + CARET + '</button>' +
      '<div class="tp6-panel" id="' + id + '" aria-label="' + esc(label) + '"></div>';
    return m;
  }
  function nest(){
    var box = document.getElementById('mainTabs'); if(!box || admin()) return;
    if(!box.querySelector(':scope > .tp-group')) return; // 아직 안 묶였거나 이미 펼침 구조
    var cur = null;
    [].slice.call(box.children).forEach(function(k){
      if(k.classList.contains('tp-group')){ cur = makeMenu(k.textContent.trim()); box.insertBefore(cur, k); k.remove(); }
      else if(k.classList.contains('main-tab-wrap') && cur) cur.querySelector('.tp6-panel').appendChild(k);
    });
    sync();
  }
  function menus(){ return [].slice.call(document.querySelectorAll('#mainTabs .tp6-menu')); }
  function closeAll(except){
    menus().forEach(function(m){ if(m === except) return; m.classList.remove('open'); var b = m.querySelector('.tp6-menu-btn'); if(b) b.setAttribute('aria-expanded', 'false'); });
  }
  function open(m, focusFirst){
    closeAll(m); m.classList.add('open'); m.querySelector('.tp6-menu-btn').setAttribute('aria-expanded', 'true');
    if(focusFirst){ var t = m.querySelector('.tp6-panel .main-tab.active') || m.querySelector('.tp6-panel .main-tab'); if(t) t.focus(); }
  }
  function sync(){
    menus().forEach(function(m){
      var a = m.querySelector('.main-tab.active');
      m.classList.toggle('is-cur', !!a);
      var c = m.querySelector('.tp6-menu-cur'), name = a ? a.textContent.replace(/↗/g, '').trim() : '';
      if(c && c.textContent !== name) c.textContent = name;
    });
  }
  document.addEventListener('click', function(ev){
    var btn = ev.target.closest && ev.target.closest('.tp6-menu-btn');
    if(btn){ var m = btn.parentNode; if(m.classList.contains('open')) closeAll(); else open(m, false); return; }
    if(ev.target.closest && ev.target.closest('.tp6-panel .main-tab')){ closeAll(); setTimeout(sync, 0); return; }
    if(!(ev.target.closest && ev.target.closest('.tp6-menu'))) closeAll();
  });
  // 하나가 열려 있으면 이웃 묶음에 마우스를 옮길 때 그 묶음으로 바꿔 연다(일반 메뉴 막대 동작)
  document.addEventListener('mouseover', function(ev){
    var btn = ev.target.closest && ev.target.closest('.tp6-menu-btn'); if(!btn) return;
    if(menus().some(function(m){ return m.classList.contains('open'); }) && !btn.parentNode.classList.contains('open')) open(btn.parentNode, false);
  });
  document.addEventListener('keydown', function(ev){
    var m = ev.target.closest && ev.target.closest('.tp6-menu'); if(!m) return;
    var items = [].slice.call(m.querySelectorAll('.tp6-panel .main-tab'));
    var onBtn = ev.target.classList.contains('tp6-menu-btn'), i = items.indexOf(ev.target);
    if(ev.key === 'Escape'){ closeAll(); m.querySelector('.tp6-menu-btn').focus(); ev.preventDefault(); }
    else if(ev.key === 'ArrowDown'){ ev.preventDefault(); if(onBtn) open(m, true); else if(items[i + 1]) items[i + 1].focus(); }
    else if(ev.key === 'ArrowUp'){ ev.preventDefault(); if(i > 0) items[i - 1].focus(); else if(i === 0) m.querySelector('.tp6-menu-btn').focus(); }
    else if(ev.key === 'ArrowRight' || ev.key === 'ArrowLeft'){
      var all = menus(), k = all.indexOf(m) + (ev.key === 'ArrowRight' ? 1 : -1);
      if(all[k]){ ev.preventDefault(); var wasOpen = m.classList.contains('open'); closeAll(); all[k].querySelector('.tp6-menu-btn').focus(); if(wasOpen) open(all[k], !onBtn); }
    }
  });
  document.addEventListener('focusin', function(ev){ if(!(ev.target.closest && ev.target.closest('.tp6-menu'))) closeAll(); });

  function hook(){
    if(typeof window.renderTabs === 'function' && !window.renderTabs.__tp6){
      var rt = window.renderTabs;
      var f = function(){ var r = rt.apply(this, arguments); try{ nest(); }catch(e){ console.warn('[tp6]', e); } return r; };
      f.__tp = true; f.__tp6 = true; window.renderTabs = f; // __tp: core.js 가 다시 감싸지 않게
    }
    if(typeof window.switchPage === 'function' && !window.switchPage.__tp6){
      var sp = window.switchPage;
      var g = function(){ var r = sp.apply(this, arguments); closeAll(); sync(); try{ metaAll(); }catch(e){} return r; };
      g.__tp6 = true; window.switchPage = g;
    }
  }

  // ───────── 2. 메타 한 줄 ─────────
  var NOW = new Date();
  function pad(n){ return n < 10 ? '0' + n : '' + n; }
  function fmt(y, m, d){ return y + '. ' + pad(m) + '. ' + pad(d) + '.'; }
  // '2026-10-30' · '2026. 10. 26.' · '2026년 10월 30일' · '10월 26일'(연도 없으면 오늘 기준으로 지난 날짜) → {y,m,d}
  function parseDate(s){
    s = String(s || ''); var r;
    if((r = s.match(/(\d{4})\s*[-.년]\s*(\d{1,2})\s*[-.월]\s*(\d{1,2})/))) return {y:+r[1], m:+r[2], d:+r[3]};
    if((r = s.match(/(\d{1,2})\s*월\s*(\d{1,2})\s*일/))){ var y = NOW.getFullYear(); if(+r[1] > NOW.getMonth() + 1) y--; return {y:y, m:+r[1], d:+r[2]}; }
    return null;
  }
  function dstr(s){ var p = parseDate(s); return p ? fmt(p.y, p.m, p.d) : ''; }
  // 마감 상태: 3일 안이면 'D-n'(빨강), 지났으면 '종료'(회색). 의미 있을 때만 색을 쓴다.
  function dueNote(s){
    var p = parseDate(s); if(!p) return '';
    var due = new Date(p.y, p.m - 1, p.d), t = new Date(NOW.getFullYear(), NOW.getMonth(), NOW.getDate());
    var diff = Math.round((due - t) / 864e5);
    if(diff < 0) return '<span class="tp6-due-over">종료</span>';
    if(diff <= 3) return '<span class="tp6-due-soon">' + (diff === 0 ? '오늘 마감' : 'D-' + diff) + '</span>';
    return '';
  }
  // pairs: [[이름, 값(글자), 덧붙일 HTML]] — 순서는 부르는 쪽이 '담당 → 마감 → 등록 → 그 밖'으로 넘긴다
  function metaHtml(pairs){
    var h = pairs.filter(function(p){ return p[1]; }).map(function(p){ return '<span><em>' + p[0] + '</em>' + esc(p[1]) + (p[2] || '') + '</span>'; }).join('');
    return h ? '<div class="tp6-meta">' + h + '</div>' : '';
  }
  function clean(s){ return String(s || '').replace(EMO_ALL, '').replace(/\s+/g, ' ').trim(); }

  // 확인대장: '마감: 2026-10-30 · 등록: 2026. 10. 26.' → 마감 · 등록
  function metaChecklist(){
    document.querySelectorAll('#checklistList .cl-card:not([data-tp6])').forEach(function(card){
      var src = card.querySelector('.cl-meta'); if(!src) return;
      var t = src.textContent, mDue = t.match(/마감\s*[:：]?\s*([^·]+)/), mReg = t.match(/등록\s*[:：]?\s*([^·]+)/);
      var due = mDue ? dstr(mDue[1]) : '', reg = mReg ? dstr(mReg[1]) : '';
      var h = metaHtml([['마감', due, due ? dueNote(mDue[1]) : ''], ['등록', reg]]);
      card.setAttribute('data-tp6', '1');
      if(h) src.insertAdjacentHTML('afterend', h); else card.removeAttribute('data-tp6');
    });
  }
  // 학교 소식: '📅 2026년 10월 30일 ✍️ 표서연 📷 1장' / '10월 26일 · 한지민 · 📷1장' → 담당 · 등록 · 사진
  function metaNews(){
    document.querySelectorAll('#newsContainer .news-post:not([data-tp6])').forEach(function(p){
      var src = p.querySelector('.news-post-meta'), title = p.querySelector('.news-post-title'); if(!src || !title) return;
      var date = '', who = '', pics = '';
      [].forEach.call(src.children, function(s){
        var raw = s.textContent, v = clean(raw);
        if(/📅/.test(raw) || parseDate(v)) date = dstr(v);
        else if(/✍/.test(raw)) who = v;
        else if(/📷|장$/.test(raw)) pics = v.replace(/\s+/g, '');
      });
      p.setAttribute('data-tp6', '1');
      title.insertAdjacentHTML('afterend', metaHtml([['담당', who], ['등록', date], ['사진', pics]]));
    });
    document.querySelectorAll('#newsContainer .news-post-compact:not([data-tp6])').forEach(function(p){
      var src = p.querySelector('.news-compact-meta'); if(!src) return;
      var parts = src.textContent.split('·').map(clean), date = '', who = '', pics = '';
      parts.forEach(function(v){ if(!v) return; if(parseDate(v)) date = dstr(v); else if(/^\d+\s*장$/.test(v)) pics = v.replace(/\s+/g, ''); else if(!who) who = v; });
      p.setAttribute('data-tp6', '1');
      src.insertAdjacentHTML('afterend', metaHtml([['담당', who], ['등록', date], ['사진', pics]]));
    });
  }
  // 홈·부서 묶음(섹션): 담당(사람 칸의 이름) · 항목 수
  function metaSections(){
    document.querySelectorAll('.section-block').forEach(function(sec){
      var body = sec.querySelector(':scope > .section-body'); if(!body) return;
      var names = [];
      body.querySelectorAll('.person-box-name').forEach(function(n){ var v = clean(n.textContent); if(v && names.indexOf(v) < 0) names.push(v); });
      var n = body.querySelectorAll(':scope > .section-item').length;
      var h = metaHtml([['담당', names.join(', ')], ['항목', n ? n + '건' : '']]);
      var bar = body.querySelector(':scope > .tp6-meta-bar');
      if(!h){ if(bar) bar.remove(); return; }
      if(bar){ if(bar.innerHTML !== h) bar.innerHTML = h; }
      else body.insertAdjacentHTML('afterbegin', '<div class="tp6-meta-bar">' + h + '</div>');
    });
  }
  // 학교 일정: 기준 월 · 일정 건수 · 담당자 수(일정의 담당자 칸) · 평일 공휴일
  function metaSchedule(){
    var nav = document.querySelector('#page-schedule .schedule-nav'); if(!nav) return;
    var box = document.getElementById('tp6SchedMeta');
    var h = '';
    try{
      var d = new Date(scheduleDate), y = d.getFullYear(), mo = d.getMonth(), last = new Date(y, mo + 1, 0).getDate();
      var cnt = 0, hol = 0, depts = {};
      for(var i = 1; i <= last; i++){
        var ds = y + '-' + pad(mo + 1) + '-' + pad(i), items = getScheduleItems(ds) || [], wd = new Date(y, mo, i).getDay();
        cnt += items.length; items.forEach(function(it){ if(it && it.manager) depts[it.manager] = 1; });
        if(wd > 0 && wd < 6 && getHolidayName(ds)) hol++;
      }
      var nd = Object.keys(depts).length;
      h = metaHtml([['기준', y + '. ' + pad(mo + 1) + '.'], ['일정', cnt + '건'], ['담당자', nd ? nd + '명' : ''], ['평일 공휴일', hol ? hol + '일' : '']]);
    }catch(e){ h = ''; }
    if(!h){ if(box) box.remove(); return; }
    if(!box){ box = document.createElement('div'); box.id = 'tp6SchedMeta'; box.className = 'tp6-meta-bar'; nav.after(box); }
    if(box.innerHTML !== h) box.innerHTML = h;
  }
  function metaAll(){ metaChecklist(); metaNews(); metaSections(); metaSchedule(); }

  // ───────── 3. 이모지 정리 ─────────
  var ACT = {'수정':'수정','삭제':'삭제','다른 탭으로 이동':'이동','위로':'▲','아래로':'▼'};
  function stripLead(el){
    for(var n = el.firstChild; n; n = n.nextSibling){
      if(n.nodeType === 3){ if(!n.textContent.trim()) continue; var t = n.textContent.replace(EMO, ''); if(t !== n.textContent) n.textContent = t; }
      break;
    }
  }
  function emoji(){
    document.querySelectorAll('.page h2, .page h3, .news-add-btn, .page .btn, .person-box-name, .cl-actions button, .list-view-school-days, #scheduleContent .col-event > span[style], #scheduleContent div[style*="c62828"], #checklistList span[style*="min-width:80px"]').forEach(stripLead);
    document.querySelectorAll('.item-action-btn').forEach(function(b){
      var tt = b.getAttribute('title') || ''; if(!ACT[tt] || b.textContent === ACT[tt]) return;
      if(EMO.test(b.textContent) || !b.textContent.trim()) b.textContent = ACT[tt];
    });
  }

  function run(){ try{ hook(); nest(); sync(); metaAll(); emoji(); }catch(e){ console.warn('[tp6]', e); } }
  var t = null;
  new MutationObserver(function(){ clearTimeout(t); t = setTimeout(run, 90); }).observe(document.documentElement, {childList:true, subtree:true});
  document.addEventListener('DOMContentLoaded', function(){ run(); setTimeout(run, 500); });
  run();
})();
