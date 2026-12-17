// 시안 B 교실 칠판 전용 동작 (v5.js)
//  1) 대표 장치: 본문 맨 위 '오늘 띠' 한 줄 (오늘 날짜 · 오늘 일정 · 오늘 급식 · 마감이 남은 확인대장 수, 없는 항목은 조용히 숨김)
//  2) core.js / fix.js 가 건드리지 않은 인라인 이모지(관리 아이콘 단추, 소식 메타 '📷N장', 담당자 상자 등) 정리
(function () {
  if (document.documentElement.getAttribute('data-tp') !== '5') return;

  var IC = window.TP_ICONS || {};
  if (!IC['pencil']) {
    IC['pencil'] = '<path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/>';
  }
  if (!IC['trash-2']) {
    IC['trash-2'] = '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/><line x1="10" x2="10" y1="11" y2="17"/><line x1="14" x2="14" y1="11" y2="17"/>';
  }

  function svg(name) {
    var b = IC[name];
    return b ? '<span class="tp-ic"><svg viewBox="0 0 24 24" aria-hidden="true">' + b + '</svg></span>' : '';
  }

  var WD = ['일', '월', '화', '수', '목', '금', '토'];

  function isoToday() {
    if (typeof todayStr === 'function') {
      try { return todayStr(); } catch (e) {}
    }
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  function korTodayLabel(d) {
    return d.getFullYear() + '. ' + (d.getMonth() + 1) + '. ' + d.getDate() + '. (' + WD[d.getDay()] + ')';
  }

  function cleanItemTitle(raw) {
    if (!raw) return '';
    return String(raw).replace(/^\[([^\]]+)\]\s*/, '[$1] ').trim();
  }

  function goTab(tabId, afterFn) {
    var btn = document.querySelector('.main-tab[onclick*="switchPage(\'' + tabId + '\'"]');
    if (btn) btn.click();
    else if (typeof switchPage === 'function') switchPage(tabId);
    if (typeof afterFn === 'function') {
      try { afterFn(); } catch (e) {}
    }
  }

  // ── 대표 장치: 본문 맨 위 '오늘 띠' 생성 및 갱신 ──
  function ensureTodayStrip() {
    var wrap = document.getElementById('tpTodayWrap');
    if (wrap) return wrap;

    var anchor = document.querySelector('.page');
    if (!anchor || !anchor.parentNode) return null;

    wrap = document.createElement('section');
    wrap.id = 'tpTodayWrap';
    wrap.className = 'tp-today-wrap';
    wrap.setAttribute('aria-label', '오늘 요약');
    wrap.innerHTML =
      '<div class="tp-today-bar">' +
        '<span class="tp-today-tag">오늘</span>' +
        '<span class="tp-today-date" id="tpTodayDate"></span>' +
        '<span class="tp-today-holiday" id="tpTodayHoliday" hidden></span>' +
        '<span class="tp-today-sep" id="tpSepSch" hidden></span>' +
        '<span class="tp-today-seg" id="tpSegSch" hidden>' +
          '<button type="button" class="tp-today-btn" id="tpBtnSch" title="학교 일정 오늘 보기로 이동">' +
            '<span class="tp-today-k">오늘 일정</span>' +
            '<span class="tp-today-count" id="tpSchCount"></span>' +
            '<span class="tp-today-v tp-today-link" id="tpSchList"></span>' +
          '</button>' +
        '</span>' +
        '<span class="tp-today-sep" id="tpSepMeal" hidden></span>' +
        '<span class="tp-today-seg" id="tpSegMeal" hidden>' +
          '<span class="tp-today-k">급식</span>' +
          '<span class="tp-today-v" id="tpMealList"></span>' +
        '</span>' +
        '<span class="tp-today-sep" id="tpSepCl" hidden></span>' +
        '<span class="tp-today-seg" id="tpSegCl" hidden>' +
          '<button type="button" class="tp-today-btn" id="tpBtnCl" title="확인대장으로 이동">' +
            '<span class="tp-today-k">확인대장</span>' +
            '<span class="tp-today-count tp-today-link" id="tpClCount"></span>' +
            '<span class="tp-today-v" id="tpClDetail"></span>' +
          '</button>' +
        '</span>' +
      '</div>';

    // .school-info 바로 뒤(= 첫 번째 .page 바로 위)에 배치
    var info = document.querySelector('.school-info');
    if (info && info.parentNode === anchor.parentNode && info.nextSibling) {
      info.after(wrap);
    } else {
      anchor.parentNode.insertBefore(wrap, anchor);
    }

    document.getElementById('tpBtnSch').addEventListener('click', function () {
      goTab('schedule', function () {
        if (typeof scheduleToday === 'function') scheduleToday();
      });
    });

    document.getElementById('tpBtnCl').addEventListener('click', function () {
      goTab('checklist');
    });

    return wrap;
  }

  function readTodaySchedules(iso) {
    if (typeof getScheduleItems === 'function') {
      try {
        var res = getScheduleItems(iso);
        if (Array.isArray(res)) return res;
      } catch (e) {}
    }
    if (typeof schedules !== 'undefined' && Array.isArray(schedules)) {
      return schedules.filter(function (s) { return s && s.date === iso; });
    }
    return [];
  }

  function readTodayMeal() {
    var card = document.getElementById('mealCard');
    if (!card || getComputedStyle(card).display === 'none') return [];
    var md = document.getElementById('mealDate');
    if (md && md.textContent && md.textContent.indexOf('오늘') < 0) return [];
    var nodes = card.querySelectorAll('#mealBody .meal-dish');
    if (!nodes.length) return [];
    var list = [];
    nodes.forEach(function (n) {
      var clone = n.cloneNode(true);
      var sm = clone.querySelector('small');
      if (sm) sm.remove();
      var txt = (clone.textContent || '').trim();
      if (txt) list.push(txt);
    });
    return list;
  }

  function readRemainingChecklists(iso) {
    var posts = (typeof checklistPosts !== 'undefined' && Array.isArray(checklistPosts)) ? checklistPosts : [];
    return posts.filter(function (p) {
      if (!p || !p.deadline) return false;
      var dl = String(p.deadline).trim().slice(0, 10);
      if (!dl || dl < iso) return false;
      var entries = Array.isArray(p.entries) ? p.entries : [];
      if (entries.length > 0 && entries.every(function (e) { return !!e.checked; })) return false;
      return true;
    });
  }

  function updateTodayStrip() {
    var wrap = ensureTodayStrip();
    if (!wrap) return;

    var now = new Date();
    var iso = isoToday();

    // 1. 오늘 날짜 & 공휴일
    var dateEl = document.getElementById('tpTodayDate');
    if (dateEl) dateEl.textContent = korTodayLabel(now);

    var holEl = document.getElementById('tpTodayHoliday');
    var holName = (typeof getHolidayName === 'function') ? (getHolidayName(iso) || '') : '';
    if (holEl) {
      if (holName) {
        holEl.textContent = holName;
        holEl.hidden = false;
      } else {
        holEl.textContent = '';
        holEl.hidden = true;
      }
    }

    // 2. 오늘 일정 (없으면 조용히 숨김)
    var schItems = readTodaySchedules(iso);
    var segSch = document.getElementById('tpSegSch');
    var sepSch = document.getElementById('tpSepSch');
    if (schItems.length > 0) {
      document.getElementById('tpSchCount').textContent = schItems.length + '건';
      var preview = schItems.slice(0, 2).map(function (it) {
        var t = (typeof schTimeLabel === 'function') ? schTimeLabel(it) : (it.startTime || '');
        var name = cleanItemTitle(it.text);
        return (t && t !== '종일' ? t + ' ' : '') + name;
      }).join(' · ');
      if (schItems.length > 2) preview += ' 외 ' + (schItems.length - 2) + '건';
      document.getElementById('tpSchList').textContent = preview;
      segSch.hidden = false;
      sepSch.hidden = false;
    } else {
      segSch.hidden = true;
      sepSch.hidden = true;
    }

    // 3. 오늘 급식 (화면에 그려져 있을 때만, 없으면 조용히 숨김)
    var dishes = readTodayMeal();
    var segMeal = document.getElementById('tpSegMeal');
    var sepMeal = document.getElementById('tpSepMeal');
    if (dishes.length > 0) {
      var mealTxt = dishes.slice(0, 4).join(' · ') + (dishes.length > 4 ? ' 외' : '');
      document.getElementById('tpMealList').textContent = mealTxt;
      segMeal.hidden = false;
      sepMeal.hidden = false;
    } else {
      segMeal.hidden = true;
      sepMeal.hidden = true;
    }

    // 4. 마감이 남은 확인대장 수 (없으면 조용히 숨김)
    var remCl = readRemainingChecklists(iso);
    var segCl = document.getElementById('tpSegCl');
    var sepCl = document.getElementById('tpSepCl');
    if (remCl.length > 0) {
      document.getElementById('tpClCount').textContent = '마감 전 ' + remCl.length + '건';
      var sortedDl = remCl.map(function (p) { return String(p.deadline).slice(0, 10); }).sort();
      var near = sortedDl[0];
      var mmdd = near ? (parseInt(near.slice(5, 7), 10) + '/' + parseInt(near.slice(8, 10), 10)) : '';
      var myId = (typeof clMyStaffId === 'function') ? clMyStaffId() : null;
      var detail = '';
      if (myId) {
        var myLeft = remCl.filter(function (p) {
          var hit = (p.entries || []).find(function (e) { return e.staffId === myId; });
          return hit && !hit.checked;
        }).length;
        if (myLeft > 0) detail = '내 미확인 ' + myLeft + '건';
      }
      if (!detail && mmdd) detail = (near === iso ? '오늘 마감 포함' : '최근 마감 ' + mmdd);
      document.getElementById('tpClDetail').textContent = detail;
      segCl.hidden = false;
      sepCl.hidden = false;
    } else {
      segCl.hidden = true;
      sepCl.hidden = true;
    }
  }

  // ── 인라인 이모지 보완 정리 (fix.js 가 비워 두지 않은 관리 아이콘 단추·소식 메타 등) ──
  var LEAD_EMO = /^\s*(?:[\u2600-\u27BF]|[\uD83C-\uDBFF][\uDC00-\uDFFF]|[\uFE0F\u200D])+\s*/;

  function cleanRemainingEmojis() {
    // 1) 관리용 아이콘 전용 단추(✏️, 🗑️, ↗️) → Lucide 선 아이콘으로 치환
    document.querySelectorAll('.item-action-btn').forEach(function (btn) {
      if (btn.dataset.tpV5Icon) return;
      var t = (btn.textContent || '').trim();
      if (/✏/.test(t)) {
        btn.innerHTML = svg('pencil');
        if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', '수정');
        btn.dataset.tpV5Icon = '1';
      } else if (/🗑/.test(t)) {
        btn.innerHTML = svg('trash-2');
        if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', '삭제');
        btn.dataset.tpV5Icon = '1';
      } else if (/↗/.test(t)) {
        btn.innerHTML = svg('arrow-up-right');
        if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', '이동');
        btn.dataset.tpV5Icon = '1';
      }
    });

    // 2) 소식 메타의 '📷 1장' / '📷1장' → '사진 1장', 앞쪽 📅·✍️ 제거
    document.querySelectorAll('.news-post-meta span, .news-compact-meta').forEach(function (el) {
      if (el.children.length) return;
      var orig = el.textContent || '';
      var next = orig
        .replace(/📷\s*(\d+\s*장)/g, '사진 $1')
        .replace(LEAD_EMO, '');
      if (next !== orig) el.textContent = next;
    });

    // 3) 담당자 상자(👤 이름), 확인대장 하단 추가 막대(➕ 명부에서, ✏️ 직접 입력), 본인 표시, 토스트 알림
    document.querySelectorAll('.person-box-name, .cl-add-bar span, #clWhoami, #plWhoami, .toast').forEach(function (el) {
      var n = el.firstChild;
      if (n && n.nodeType === 3 && LEAD_EMO.test(n.nodeValue)) {
        var r = n.nodeValue.replace(LEAD_EMO, '');
        if (r.trim()) n.nodeValue = r;
      }
    });
  }

  function syncCopyBarOffset() {
    var cb = document.getElementById('copyBar');
    var h = cb ? cb.offsetHeight : 0;
    document.documentElement.style.setProperty('--tp-copybar-h', h + 'px');
  }

  function hookRenderers() {
    ['renderSchedule', 'renderChecklist'].forEach(function (fnName) {
      var fn = window[fnName];
      if (typeof fn === 'function' && !fn.__tpV5) {
        window[fnName] = function () {
          var r = fn.apply(this, arguments);
          try { updateTodayStrip(); cleanRemainingEmojis(); } catch (e) {}
          return r;
        };
        window[fnName].__tpV5 = true;
      }
    });
  }

  function run() {
    try {
      hookRenderers();
      syncCopyBarOffset();
      updateTodayStrip();
      cleanRemainingEmojis();
    } catch (e) {
      console.warn('[testpage v5]', e);
    }
  }

  var timer = null;
  new MutationObserver(function () {
    clearTimeout(timer);
    timer = setTimeout(run, 90);
  }).observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener('DOMContentLoaded', function () {
    run();
    setTimeout(run, 450);
    setTimeout(run, 1200);
  });
  window.addEventListener('load', run);
  window.addEventListener('resize', syncCopyBarOffset);
  run();
})();
