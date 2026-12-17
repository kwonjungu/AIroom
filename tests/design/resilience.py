"""디자인 스위치 장애·전환·Pages 경로·인쇄 시험.  python tests/design/resilience.py --base http://127.0.0.1:포트
실서버에는 접속하지 않는다(a-iroom.vercel.app 요청은 로컬 서버로 돌린다). 서버는 scripts/temp-server.js 로 띄운 임시 서버여야 한다."""
import argparse, json, mimetypes, re, sys, time, urllib.request
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[2]
sys.stdout.reconfigure(encoding='utf-8')
ap = argparse.ArgumentParser(); ap.add_argument('--base', required=True); ap.add_argument('--out'); ap.add_argument('--only'); A = ap.parse_args()
src = (ROOT / 'server.js').read_text(encoding='utf-8')
code = lambda n: re.search(r"const " + n + r"\s*=\s*(?:process\.env\.\w+\s*\|\|\s*)?'([^']+)'", src).group(1)
USER, ADMIN = code('DEFAULT_ACCESS_CODE'), code('DEFAULT_ADMIN_CODE')
results = []
def guard(ctx):
    ctx.route(re.compile(r'https://(a-iroom\.vercel\.app|firestore|firebasestorage|[^/]*firebaseio)'), lambda r: r.abort())
def design(pg): return pg.evaluate("document.documentElement.dataset.design||'old'")
def visible(pg): return pg.evaluate("getComputedStyle(document.documentElement).visibility") == 'visible'
def opened(pg, url, wait=True):
    pg.goto(url, wait_until='commit'); pg.wait_for_function("!document.documentElement.classList.contains('dz-wait')", timeout=9000)
def login(pg, c):
    pg.wait_for_selector('#authCodeInput', state='visible'); pg.fill('#authCodeInput', c); pg.click('#authBtn')
    pg.wait_for_function("getComputedStyle(document.getElementById('authOverlay')).display==='none'"); pg.wait_for_selector('#mainTabs .main-tab-wrap', state='attached')
def tab(pg, t): pg.evaluate("t=>document.querySelector(`[data-tab=\"${t}\"] .main-tab`).click()", t)
def case(f):
    def run(b):
        ctx = b.new_context(viewport={'width': 1280, 'height': 800}); guard(ctx); pg = ctx.new_page(); errs = []; pg.on('pageerror', lambda e: errs.append(str(e)[:200]) if not ('AiSchedule' in str(e) and '/AIroom/public/' in pg.url or "'INTERNAL'" in str(e)) else None); t = time.time()
        try: f(ctx, pg); assert not errs, '예외 ' + ' / '.join(errs); ok, why = True, ''
        except Exception as e: ok, why = False, type(e).__name__ + ': ' + str(e)[:500]
        results.append({'name': f.__doc__, 'ok': ok, 'why': why}); print('[%s] %s (%.1fs) %s' % ('PASS' if ok else 'FAIL', f.__doc__, time.time() - t, why)); ctx.close()
    return run
def broken(pattern, kind, expect_fast=None):
    def f(ctx, pg):
        def h(r):
            if kind == 'hang': return None
            r.abort() if kind == 'abort' else r.fulfill(status=500, body='x')
        ctx.route(pattern, h); t = time.time(); opened(pg, A.base + '/copy' + ('' if 'api' in str(pattern.pattern) else '?design=a')); el = time.time() - t
        assert visible(pg) and design(pg) == 'old', design(pg); assert not pg.query_selector('.tp-side'); pg.wait_for_selector('#mainTabs .main-tab-wrap', state='visible')
        tab(pg, 'home'); assert pg.evaluate("document.getElementById('page-home').classList.contains('active')"); assert not pg.query_selector('#mainTabs .tp-ic'); assert el < 8, el
    f.__doc__ = f'장애 {pattern.pattern} {kind} → 예전 화면으로 정상 동작'; return case(f)
@case
def switch(ctx, pg):
    "관리자가 서버 현황 창에서 a 로 바꾸고 되돌리기, 일반 교직원에게는 단추 없음"
    pg.on('dialog', lambda d: d.accept()); opened(pg, A.base + '/'); assert design(pg) == 'old'; login(pg, USER)
    pg.evaluate("showServerStatus()"); pg.wait_for_timeout(1200); assert not pg.query_selector('text=교무수첩으로 바꾸기')
    pg.evaluate("localStorage.clear();sessionStorage.clear()"); opened(pg, A.base + '/'); login(pg, ADMIN)
    for want, label in (('a', '교무수첩으로 바꾸기'), ('old', '예전 화면으로 되돌리기'), ('a', '교무수첩으로 바꾸기')):
        pg.evaluate("showServerStatus()"); pg.wait_for_selector('text=' + label)
        with pg.expect_navigation(): pg.click('text=' + label)
        pg.wait_for_function("!document.documentElement.classList.contains('dz-wait')"); assert design(pg) == want, want
        pg.wait_for_function("getComputedStyle(document.getElementById('authOverlay')).display==='none'")
    p2 = ctx.browser.new_context(); guard(p2); q = p2.new_page(); opened(q, A.base + '/'); assert design(q) == 'a'; assert q.is_visible('.tp-auth-school'); login(q, USER); assert q.is_visible('.tp-side')
    q.route('**/api/design', lambda r: r.abort()); opened(q, A.base + '/'); assert design(q) == 'a', '서버 장애 때 마지막 값'; p2.close()
@case
def relogin(ctx, pg):
    "로그인 뒤 401 이면 로그인 창이 다시 보이고 다시 들어갈 수 있다(public, root)"
    for root in (False, True):
        if root: ctx.route(A.base + '/', lambda r: r.fulfill(body=(ROOT / 'index.html').read_text(encoding='utf-8'), content_type='text/html; charset=utf-8'))
        pg.evaluate("1"); opened(pg, A.base + '/'); pg.evaluate("localStorage.removeItem('airoom_auth_token')"); opened(pg, A.base + '/'); login(pg, USER); pg.wait_for_timeout(700)
        pg.route('**/api/settings', lambda r: r.fulfill(status=401, json={'error': 'x'})); pg.evaluate("api('GET','/api/settings')"); pg.wait_for_selector('#authCodeInput', state='visible', timeout=4000); pg.unroute('**/api/settings'); login(pg, USER)
@case
def pages(ctx, pg):
    "GitHub Pages 하위 경로(/AIroom/)에서 자산·글꼴이 모두 열리고 A안이 켜진다"
    miss = []
    def disk(r):
        u = r.request.url.split('?')[0].split('kwonjungu.github.io')[1]; f = ROOT / u.replace('/AIroom/', '', 1).lstrip('/') if u.startswith('/AIroom/') else None
        if f and f.is_dir(): f = f / 'index.html'
        if f and f.is_file(): r.fulfill(body=f.read_bytes(), content_type=mimetypes.guess_type(f.name)[0] or 'application/octet-stream')
        else: miss.append(u); r.fulfill(status=404, body='')
    def back(r):
        if r.request.url.endswith('/api/design'): return r.fulfill(json={'design': 'a'}, headers={'Access-Control-Allow-Origin': '*'})
        r.fulfill(status=401, json={}, headers={'Access-Control-Allow-Origin': '*'})
    ctx.route(re.compile(r'https://kwonjungu\.github\.io'), disk); ctx.route(re.compile(r'https://a-iroom\.vercel\.app'), back)
    for path in ('/AIroom/', '/AIroom/public/index.html'):
        miss.clear(); opened(pg, 'https://kwonjungu.github.io' + path); assert design(pg) == 'a', path; pg.wait_for_timeout(800)
        assert pg.evaluate("[...document.querySelectorAll('.school-icon img,.tp-auth-school img')].every(i=>i.naturalWidth>0)"); assert not [m for m in miss if 'design' in m], miss
@case
def printing(ctx, pg):
    "월중행사 인쇄: 행사 1건 1행, 공휴일 뺀 수업일수가 화면과 같다(public, root). 화면 인쇄 때 메뉴 숨김"
    for root in (False, True):
        if root: ctx.route(re.compile(re.escape(A.base) + r'/copy(\?.*)?$'), lambda r: r.fulfill(body=(ROOT / 'index.html').read_text(encoding='utf-8'), content_type='text/html; charset=utf-8'))
        opened(pg, A.base + '/copy?design=a'); assert design(pg) == 'a'; pg.wait_for_function("typeof schedules!=='undefined'&&Array.isArray(schedules)&&schedules.length>0"); pg.evaluate("scheduleDate=new Date(2026,9,1);renderSchedule()"); pg.wait_for_timeout(1500)
        n = pg.evaluate("(()=>{let n=0;for(let d=1;d<=31;d++)n+=getScheduleItems('2026-10-'+String(d).padStart(2,'0')).length;return n})()")
        with pg.expect_popup() as pop: pg.evaluate("printSchedule('list')")
        w = pop.value; w.wait_for_selector('table'); txt = w.inner_text('body'); assert '2026' in txt and '10월' in txt
        names = pg.evaluate("(()=>{let a=[];for(let d=1;d<=31;d++)getScheduleItems('2026-10-'+String(d).padStart(2,'0')).forEach(x=>a.push(x.text));return a})()")
        assert n == len(names) > 0; flat = re.sub(r'\s+', '', txt); lost = [x for x in names if re.sub(r'\s+', '', re.sub(r'^\[[^\]]*\]', '', x)) not in flat]; assert not lost, lost; days = re.search(r'수업일수\D*(\d+)', txt); assert days, txt[:200]
        if not root:
            pg.evaluate("setScheduleView('list',document.querySelectorAll('.schedule-view-tab')[3])"); pg.wait_for_timeout(500); scr = re.search(r'수업일수\D*(\d+)', pg.inner_text('#page-schedule')); assert scr and scr.group(1) == days.group(1), (scr and scr.group(1), days.group(1))
        print('   ', 'root' if root else 'public', '행사', n, '수업일수', days.group(1)); w.close()
        for m in ('day', 'week', 'month'):
            with pg.expect_popup() as pop: pg.evaluate("m=>printSchedule(m)", m)
            assert pop.value.query_selector('table'); pop.value.close()
        pg.emulate_media(media='print'); assert not pg.is_visible('.tp-side') and not pg.is_visible('#tpBottom'); pg.emulate_media(media='screen')
@case
def banner(ctx, pg):
    "관리자가 넣은 머리 배경 그림이 보이고 배경 변경 단추가 검색창을 덮지 않는다"
    opened(pg, A.base + '/copy?design=a'); pg.wait_for_selector('.tp-group'); pg.click('#btnAdmin')
    pg.evaluate("document.querySelector('.header').style.backgroundImage='url(/design/assets/baekam-campus.webp)'"); assert 'campus' in pg.evaluate("getComputedStyle(document.querySelector('.header')).backgroundImage")
    r = pg.evaluate("(()=>{const i=document.querySelector('.header-bg-btn input').getBoundingClientRect(),b=document.querySelector('.header-bg-btn').getBoundingClientRect();return i.right<=b.right+1&&i.bottom<=b.bottom+1&&i.left>=b.left-1})()"); assert r; pg.click('#globalSearchInput', timeout=3000)
@case
def mobile(ctx, pg):
    "휴대폰: 아래 메뉴·전체 메뉴·Esc·관리 모드 탭 이동 단추"
    pg.set_viewport_size({'width': 390, 'height': 844}); opened(pg, A.base + '/copy?design=a'); pg.wait_for_selector('#tpBottom', state='visible')
    for t in ('home', 'checklist', 'schedule'): pg.click(f'#tpBottom [data-go={t}]'); assert pg.evaluate("t=>activeTabId===t", t)
    pg.click('#tpBottom [data-go=__menu]'); assert pg.is_visible('#mainTabs'); pg.keyboard.press('Escape'); assert not pg.is_visible('#mainTabs')
    pg.click('#tpBottom [data-go=__menu]'); pg.click('[data-tab=training] .main-tab'); assert not pg.is_visible('#mainTabs') and pg.evaluate("activeTabId") == 'training'
    pg.click('#tpBottom [data-go=__menu]'); pg.click('#btnAdmin'); assert pg.locator('.tab-move-btn').first.is_visible()
# 창 한가운데를 실제로 누를 수 있는지(다른 것에 가려지지 않았는지)
TOP = "(()=>{const m=[...document.querySelectorAll('.modal-overlay.active .modal,.modal-overlay.active>div')][0];if(!m)return '창 없음';const r=m.getBoundingClientRect();for(const [x,y] of [[.5,.1],[.5,.5],[.5,.95]]){const e=document.elementFromPoint(r.left+r.width*x,Math.min(r.top+r.height*y,innerHeight-4));if(!e||!e.closest('.modal-overlay,.toast-container'))return '가려짐: '+(e&&(e.className||e.id||e.tagName));}return ''})()"
@case
def mobile_modals(ctx, pg):
    "휴대폰: 전체 메뉴를 연 채 서버현황·탭 추가·탭 삭제를 눌러도 창이 맨 위에 뜬다(public, root)"
    pg.set_viewport_size({'width': 390, 'height': 844})
    for root in (False, True):
        if root: ctx.route(re.compile(re.escape(A.base) + r'/copy(\?.*)?$'), lambda r: r.fulfill(body=(ROOT / 'index.html').read_text(encoding='utf-8'), content_type='text/html; charset=utf-8'))
        opened(pg, A.base + '/copy?design=a'); pg.wait_for_selector('#mainTabs .main-tab-wrap', state='attached'); pg.wait_for_timeout(1500); pg.click('#tpBottom [data-go=__menu]'); pg.click('#btnAdmin')
        for sel in ('.btn-server-status', "[onclick^='openAddTab']", "[onclick*='confirmDeleteTab']"):
            if not pg.evaluate("document.body.classList.contains('tp-menu-open')"): pg.click('#tpBottom [data-go=__menu]')
            b = pg.locator(sel).first; b.scroll_into_view_if_needed(); b.click(); pg.wait_for_selector('.modal-overlay.active', timeout=8000); pg.wait_for_timeout(400); why = pg.evaluate(TOP); assert not why, f"{'root' if root else 'public'} {sel} {why}"
            pg.locator('.modal-overlay.active .btn-close').last.click(); pg.wait_for_function("!document.querySelector('.modal-overlay.active')")
@case
def rescue(ctx, pg):
    "서버 값이 a 인데 디자인 파일이 끊겨도 관리자가 서버현황에서 예전 화면으로 되돌린다"
    pg.on('dialog', lambda d: d.accept()); get = lambda: pg.evaluate("fetch('/api/design').then(r=>r.json()).then(d=>d.design)")
    opened(pg, A.base + '/'); login(pg, ADMIN); pg.evaluate("fetch('/api/admin/design',{method:'POST',headers:{'Content-Type':'application/json','X-Auth-Token':localStorage.getItem('airoom_auth_token')},body:JSON.stringify({design:'a'})}).then(r=>r.json())"); assert get() == 'a'
    ctx.route('**/design/design.css', lambda r: r.abort()); opened(pg, A.base + '/'); assert design(pg) == 'old'; pg.wait_for_selector('#authOverlay', state='attached'); pg.wait_for_function("getComputedStyle(document.getElementById('authOverlay')).display==='none'")
    pg.evaluate("showServerStatus()"); pg.wait_for_selector('text=예전 화면으로 되돌리기')
    with pg.expect_navigation(): pg.click('text=예전 화면으로 되돌리기')
    pg.wait_for_function("!document.documentElement.classList.contains('dz-wait')"); assert get() == 'old'
@case
def half(ctx, pg):
    "화면을 옮긴 뒤 오류가 나면 반쯤 바뀐 채 남지 않고 예전 화면으로 다시 열린다"
    js = (ROOT / 'public/design/design.js').read_text(encoding='utf-8') + "\n;(function(){var s=airDesign.start;airDesign.start=function(b){s(b);throw new Error('시험용 오류');};})();"
    ctx.route('**/design/design.js', lambda r: r.fulfill(body=js, content_type='text/javascript; charset=utf-8')); pg.goto(A.base + '/copy?design=a', wait_until='commit'); pg.wait_for_timeout(5000)
    assert visible(pg) and design(pg) == 'old' and not pg.query_selector('.tp-side') and not pg.query_selector('#tpBottom'); pg.wait_for_selector('#mainTabs .main-tab-wrap', state='visible'); tab(pg, 'home')
@case
def banner_delete(ctx, pg):
    "배경 지우기: 관리 모드에서 배경이 있을 때만 단추가 보이고, 지우면 다른 설정은 남고 사본을 가진 브라우저에서도 사라진다(public·root, old·a)"
    pg.on('dialog', lambda d: d.accept()); IMG = '/design/assets/baekam-campus.webp'
    call = lambda q, m, u, b=None: q.evaluate("([m,u,b])=>fetch(u,{method:m,headers:{'Content-Type':'application/json','X-Auth-Token':localStorage.getItem('airoom_auth_token')},body:b?JSON.stringify(b):undefined}).then(r=>r.json())", [m, u, b])
    has = lambda q: q.evaluate("document.querySelector('.header').classList.contains('has-bg-image')")
    def enter(q): q.wait_for_selector('#mainTabs .main-tab-wrap', state='attached'); q.wait_for_timeout(1500)
    opened(pg, A.base + '/'); login(pg, ADMIN)
    for root in (False, True):
        if root: ctx.route(A.base + '/', lambda r: r.fulfill(body=(ROOT / 'index.html').read_text(encoding='utf-8'), content_type='text/html; charset=utf-8'))
        for d in ('old', 'a'):
            call(pg, 'POST', '/api/admin/design', {'design': d}); call(pg, 'POST', '/api/settings', {'banner': {'url': IMG, 'path': ''}, 'keep': [1]})
            opened(pg, A.base + '/'); enter(pg); assert design(pg) == d and has(pg) and not pg.is_visible('.header-bg-del')
            pg.click('#btnAdmin'); assert pg.is_visible('.header-bg-del'); x, y = (pg.locator(s).first.bounding_box() for s in ('.header-bg-btn', '.header-bg-del')); assert x['x'] >= y['x'] + y['width'] or y['x'] >= x['x'] + x['width'], '단추가 겹침'
            # 읽기에 실패하면 배경도 설정도 그대로
            pg.route('**/api/settings', lambda r: r.fulfill(status=400, json={})); pg.click('.header-bg-del'); pg.wait_for_timeout(800); pg.unroute('**/api/settings'); assert has(pg) and call(pg, 'GET', '/api/settings')['banner']['url'] == IMG
            pg.click('.header-bg-del'); pg.wait_for_function("!document.querySelector('.header').classList.contains('has-bg-image')"); assert not pg.is_visible('.header-bg-del') and pg.is_visible('.header-bg-btn')
            s = call(pg, 'GET', '/api/settings'); assert not s['banner'].get('url') and s['keep'] == [1], s
            pg.evaluate("u=>localStorage.setItem('bannerData',JSON.stringify({url:u,path:''}))", IMG); opened(pg, A.base + '/'); enter(pg); assert not has(pg) and pg.evaluate("localStorage.getItem('bannerData')") is None, '사본이 남음'
            pg.evaluate("u=>localStorage.setItem('bannerData',JSON.stringify({url:u,path:''}))", IMG); pg.route('**/api/settings', lambda r: r.fulfill(status=400, json={})); opened(pg, A.base + '/'); enter(pg); assert has(pg), '읽기 실패인데 사본을 지움'; pg.unroute('**/api/settings')
    call(pg, 'POST', '/api/admin/design', {'design': 'old'}); call(pg, 'POST', '/api/settings', {'banner': {}})
P = re.compile
CASES = [banner_delete, switch, rescue, half, mobile_modals, relogin, pages, printing, banner, mobile, broken(P(r'.*/api/(copy/)?design$'), '500'), broken(P(r'.*/api/(copy/)?design$'), 'hang'), broken(P(r'.*/design/design\.css'), 'abort'), broken(P(r'.*/design/design\.js'), 'abort'), broken(P(r'.*/design/icons\.js'), 'abort'), broken(P(r'.*/design/design\.js'), 'hang')]
with sync_playwright() as p:
    b = p.chromium.launch(); [c(b) for c in (CASES if not A.only else [globals()[n] for n in A.only.split(',')])]; b.close()
if A.out: Path(A.out).write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8')
sys.exit(0 if all(r['ok'] for r in results) else 1)
