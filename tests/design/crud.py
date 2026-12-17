"""저장 기능이 디자인과 관계없이 살아 있는지 실제 클릭으로 확인한다(추가 → 새로고침 → 수정 → 새로고침 → 삭제 → 새로고침).
python tests/design/crud.py --base <임시 서버> --design old|a --page public|root --out <폴더> [--mobile]"""
import argparse, json, re, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright
ROOT = Path(__file__).resolve().parents[2]; sys.stdout.reconfigure(encoding='utf-8')
ap = argparse.ArgumentParser(); [ap.add_argument(x, required=True) for x in ('--base', '--design', '--page', '--out')]; ap.add_argument('--mobile', action='store_true'); ap.add_argument('--only'); A = ap.parse_args()
EMO = '📌🎉 '; TAG = '시험' + str(int(time.time()))[-5:]; results = []
class T:
    def __init__(s, b):
        s.ctx = b.new_context(viewport={'width': 390, 'height': 844} if A.mobile else {'width': 1280, 'height': 860}); s.errs = []
        s.ctx.route(re.compile(r'https://(a-iroom\.vercel\.app|firestore|firebasestorage)'), lambda r: r.abort())
        if A.page == 'root': s.ctx.route(re.compile(re.escape(A.base) + r'/copy(\?.*)?$'), lambda r: r.fulfill(body=(ROOT / 'index.html').read_text(encoding='utf-8'), content_type='text/html; charset=utf-8'))
        s.pg = s.ctx.new_page(); s.pg.set_default_timeout(12000); s.pg.on('pageerror', lambda e: s.errs.append(str(e)[:200]) if "'INTERNAL'" not in str(e) else print('    (firebase CDN 끊김)')); s.pg.on('dialog', lambda d: d.accept()); s.load()
    def load(s):
        s.pg.goto(f'{A.base}/copy?design={A.design}', timeout=30000); s.pg.wait_for_selector('#mainTabs .main-tab', state='attached', timeout=15000); s.pg.wait_for_function("typeof schedules!=='undefined'&&schedules.length>0&&sections.length>0", timeout=15000); s.pg.wait_for_timeout(500)
        assert s.pg.evaluate("document.documentElement.dataset.design||'old'") == A.design
    def menu(s, want):
        if A.mobile and A.design == 'a' and s.pg.evaluate("document.body.classList.contains('tp-menu-open')") != want: s.pg.click('#tpBottom [data-go=__menu]')
    def tab(s, t): s.menu(True); s.pg.locator(f"#mainTabs .main-tab[onclick*=\"switchPage('{t}'\"]").click(); s.pg.wait_for_timeout(250); assert s.pg.evaluate('activeTabId') == t
    def admin(s, on=True):
        if s.pg.evaluate('isAdmin') != on: s.menu(True); s.pg.click('#btnAdmin'); s.pg.wait_for_timeout(200)
        s.menu(False)
    def again(s, t, admin=True): s.load(); s.admin(admin); s.tab(t)
    def shown(s, text, page):
        l = s.pg.locator(f'#page-{page}').get_by_text(text).first; l.wait_for(state='visible'); l.scroll_into_view_if_needed(); return l
    def gone(s, text, page): s.pg.wait_for_timeout(300); assert s.pg.locator(f'#page-{page}').get_by_text(text).count() == 0, '남아 있음: ' + text
    def saved(s, f): 
        with s.pg.expect_response(lambda r: '/api/' in r.url and r.request.method in ('POST', 'PATCH', 'DELETE') and 'csp' not in r.url) as q: f()
        assert q.value.ok, f'{q.value.status} {q.value.url}'; s.pg.wait_for_timeout(250)
    def confirm(s): s.saved(lambda: s.pg.click('#confirmModal .btn-danger'))
def schedule(t):
    p = t.pg; t.admin(False); t.tab('schedule'); day = p.evaluate("fmtDate(new Date())"); name = EMO + TAG + ' 일정'
    for v in range(4): p.locator('.schedule-view-tab').nth(v).click(); assert p.inner_text('#scheduleContent').strip()
    p.locator('.schedule-view-tab').nth(2).click(); ti = p.inner_text('#scheduleTitle'); p.locator("[onclick='scheduleNav(1)']").first.click(); assert p.inner_text('#scheduleTitle') != ti; p.locator("[onclick='scheduleNav(-1)']").first.click(); assert p.inner_text('#scheduleTitle') == ti
    cell = p.locator('td.today').first; cell.scroll_into_view_if_needed(); cell.hover(); cell.locator('.schedule-add-btn').first.click(); p.wait_for_selector('#scheduleAddModal.active')
    p.select_option('#scheduleAddDept', index=1); p.check('#scheduleAddAllDay'); p.fill('#scheduleAddText', name); p.fill('#scheduleAddDetail', '세부'); p.fill('#scheduleAddManager', '홍길동'); t.saved(lambda: p.click("[onclick='submitScheduleAdd()']"))
    t.load(); t.tab('schedule'); t.shown(TAG + ' 일정', 'schedule'); it = p.evaluate("n=>schedules.find(s=>s.text.includes(n)).id", TAG); assert EMO.strip() in p.evaluate("i=>schedules.find(s=>s.id===i).text", it)
    t.admin(); t.tab('schedule'); t.shown(TAG + ' 일정', 'schedule').click(); p.wait_for_timeout(300)
    if not p.query_selector('#scheduleEditModal.active'): p.evaluate("i=>openScheduleEdit(i)", it)
    p.wait_for_selector('#scheduleEditModal.active'); p.fill('#scheduleEditText', name + ' 고침'); t.saved(lambda: p.click("[onclick='submitScheduleEdit()']")); t.again('schedule'); t.shown(TAG + ' 일정 고침', 'schedule')
    p.evaluate("i=>openScheduleEdit(i)", it); p.wait_for_selector('#scheduleEditModal.active'); t.saved(lambda: p.click("[onclick='deleteFromEditModal()']")); t.gone(TAG, 'schedule'); t.saved(lambda: p.click('#undoBtn')); t.shown(TAG, 'schedule')
    p.evaluate("n=>openScheduleEdit(schedules.find(s=>s.text.includes(n)).id)", TAG); p.wait_for_selector('#scheduleEditModal.active'); t.saved(lambda: p.click("[onclick='deleteFromEditModal()']")); t.again('schedule'); t.gone(TAG, 'schedule')
def items(tab):
    def f(t):
        p = t.pg; t.admin(); t.tab(tab); pg = f'#page-{tab}'; name = EMO + TAG + ' 항목'; p.locator(pg).get_by_text('항목 추가').first.click(); p.wait_for_selector('#itemModal.active')
        p.fill('#itemText', name); p.locator("[onclick='toggleItemEmojiPicker()']").click(); p.locator('#itemEmojiGrid button').nth(3).click(); ic = p.input_value('#itemIcon'); assert ic; t.saved(lambda: p.click('#itemModal .modal-footer .btn-primary')); t.again(tab); l = t.shown(TAG + ' 항목', tab); assert EMO.strip() in l.inner_text()
        row = p.locator(f'{pg} .section-item', has_text=TAG); assert ic in row.inner_text(); row.locator('[title="수정"]').click(); p.wait_for_selector('#itemModal.active'); assert p.input_value('#itemIcon') == ic; p.fill('#itemText', name + ' 고침'); t.saved(lambda: p.click('#itemModal .modal-footer .btn-primary')); t.again(tab); t.shown(TAG + ' 항목 고침', tab)
        p.locator(f'{pg} .section-item', has_text=TAG).locator('[title="삭제"]').click(); t.confirm(); t.again(tab); t.gone(TAG, tab)
    f.__name__ = 'items_' + tab; return f
def links(t):
    p = t.pg; t.admin(); t.tab('links'); p.locator("#page-links [onclick='openAddLink()']").first.click(); p.wait_for_selector('#linkModal.active'); p.fill('#linkName', EMO + TAG + ' 링크'); p.fill('#linkUrl', 'https://example.com/'); t.saved(lambda: p.click('#linkModal .modal-footer .btn-primary'))
    t.again('links'); t.shown(TAG + ' 링크', 'links'); i = p.evaluate("n=>links.find(l=>l.name.includes(n)).id", TAG); p.locator(f"#page-links [onclick*=\"editLink('{i}')\"]").first.click(); p.wait_for_selector('#linkModal.active'); p.fill('#linkName', EMO + TAG + ' 링크 고침'); t.saved(lambda: p.click('#linkModal .modal-footer .btn-primary')); t.again('links'); t.shown(TAG + ' 링크 고침', 'links')
    p.locator(f"#page-links .delete[onclick*='{i}'], #page-links [onclick*=\"DeleteLink('{i}')\"], #page-links [onclick*=\"deleteLink('{i}')\"]").first.click(); t.confirm(); t.again('links'); t.gone(TAG, 'links')
def news(t):
    p = t.pg; t.admin(); t.tab('news'); n = p.evaluate("schoolNews?.length" if p.evaluate("typeof schoolNews!=='undefined'") else "0"); i = p.locator("#page-news [onclick^='openNewsEditor(\\'']").first; i.scroll_into_view_if_needed(); i.click(); p.wait_for_selector('#newsModal.active'); p.fill('#newsTitle', EMO + TAG + ' 소식'); t.saved(lambda: p.click("[onclick='saveNews()']")); t.again('news'); t.shown(TAG + ' 소식', 'news')
    p.locator("#page-news [onclick='openNewsEditor()']").first.click(); p.wait_for_selector('#newsModal.active'); p.click('#newsModal .btn-close')
    d = p.locator("#page-news [onclick^='deleteNews(']").first; k = re.search(r"'([^']+)'", d.get_attribute('onclick')).group(1); t.saved(lambda: (d.click(), p.wait_for_timeout(300), p.locator('#confirmModal.active .btn-danger').click() if p.query_selector('#confirmModal.active') else None)); t.again('news'); assert p.locator(f"#page-news [onclick*='{k}']").count() == 0
def checklist(t):
    p = t.pg; t.admin(); t.tab('checklist'); p.locator("[onclick='clOpenCreate()']").first.click(); p.fill('#clTitle', EMO + TAG + ' 대장'); t.saved(lambda: p.locator("[onclick='clSubmitCreate()']").click()); t.again('checklist', False); t.shown(TAG + ' 대장', 'checklist')
    me = p.evaluate("clAllStaff()[2].name"); p.fill('#clNameInput', me); p.locator("[onclick='clSaveIdentity()']").click(); card = p.locator('.cl-card', has_text=TAG); box = card.locator('.cl-entry.mine input'); assert card.locator('.cl-entry.mine .cl-entry-name').inner_text().startswith(me)
    for want in (True, False): t.saved(lambda: box.click()); t.load(); t.tab('checklist'); assert box.is_checked() == want
    others = card.locator('.cl-entry:not(.mine) input').first; assert others.is_disabled()
    t.admin(); t.saved(lambda: card.locator("[onclick^='clDeletePost']").click()); t.again('checklist'); t.gone(TAG, 'checklist')
def training(t):
    p = t.pg; t.tab('training'); p.wait_for_selector('#page-training .tt-e'); k = p.locator('#page-training .tt-e').first.get_attribute('onclick'); cell = p.locator(f'#page-training [onclick="{k}"]')
    cell.scroll_into_view_if_needed(); cell.click(); p.wait_for_selector('#ttInfoModal.active'); p.fill('#ttCellCert', TAG); p.fill('#ttCellDate', '2026. 12. 01.'); t.saved(lambda: p.locator("#ttInfoModal [onclick^='ttSaveCell']").click())
    t.load(); t.tab('training'); p.wait_for_selector('#page-training .tt-c'); assert TAG in (cell.get_attribute('title') or ''); cell.scroll_into_view_if_needed(); cell.click(); t.saved(lambda: p.locator("#ttInfoModal [onclick^='ttDeleteCell']").click())
    t.load(); t.tab('training'); p.wait_for_selector('#page-training .tt-c'); assert 'tt-e' in cell.get_attribute('class')
    for n in (1, 2, 0): p.locator('#page-training .training-sub-tab').nth(n).click(); p.wait_for_timeout(200); assert p.locator('#page-training .training-sub-tab').nth(n).evaluate("e=>e.classList.contains('active')") and len(p.inner_text('#page-training')) > 120
def winter(t):
    p = t.pg; t.tab('winter-schedule'); p.wait_for_selector('#wsGridBody tr'); me = p.evaluate("wsRoster()[3].name"); p.fill('#wsNameInput', me); p.locator("[onclick='wsSaveIdentity()']").click(); sel = p.locator('#wsGridBody select').first; sel.wait_for(); sel.scroll_into_view_if_needed(); cur = sel.input_value(); v = sel.evaluate("(s,c)=>[...s.options].map(o=>o.value).find(x=>x&&x!==c)", cur); t.saved(lambda: sel.select_option(v)); p.wait_for_timeout(1200); t.load(); t.tab('winter-schedule'); p.locator('#wsGridBody select').first.wait_for(); assert p.locator('#wsGridBody select').first.input_value() == v
def patrol(t):
    p = t.pg; t.tab('patrol'); p.fill('#plNameInput', p.evaluate("clAllStaff()[2].name")); p.locator("[onclick='plSaveIdentity()']").click(); p.wait_for_timeout(300); assert not p.is_visible('#plNameInput') and len(p.inner_text('#page-patrol')) > 50
def collection(t):
    p = t.pg; t.tab('collection'); p.locator("[onclick='openCollectionCreateModal()']").first.click(); p.fill('#colName', EMO + TAG + ' 집계'); p.fill('#colManager', '홍길동'); d = p.evaluate("fmtDate(new Date())"); p.fill('#colStartDate', d); p.fill('#colEndDate', d); p.fill('#colTarget', '담임'); p.fill('#colPassword', '1234'); t.saved(lambda: p.locator('.modal-overlay.active .btn-primary').click()); t.load(); t.tab('collection'); t.shown(TAG + ' 집계', 'collection')
    i = p.evaluate("n=>collections.find(c=>c.name.includes(n)).id", TAG); p.evaluate("i=>openCollectionDelete(i)", i); p.fill('#colDeletePassword', '1234'); t.saved(lambda: p.locator('#collectionDeleteModal.active [onclick="submitCollectionDelete()"]').click()); p.wait_for_timeout(700); t.load(); t.tab('collection'); t.gone(TAG, 'collection')
def tdist(t):
    p = t.pg
    if not p.query_selector('#page-tdist'): assert A.page == 'root'; return  # 루트 화면에는 이 페이지가 원래 없다
    t.tab('tdist'); p.locator("#page-tdist [onclick='openTdistCreate()']").first.click(); p.wait_for_timeout(500); assert not t.errs
def tools(t):
    p = t.pg; n = 0
    for tab in ('pdftools', 'ailab'):
        t.tab(tab); cards = p.locator(f"#page-{tab} .pdf-tool-card, #page-{tab} .ai-tool-card"); calls = [c for c in cards.evaluate_all("a=>a.map(x=>x.getAttribute('onclick')||'')")]
        for k, c in enumerate(calls):
            if 'window.open' in c or 'location' in c or 'otOpen' in c or not c: continue
            t.load(); t.tab(tab); x = p.locator(f"#page-{tab} .pdf-tool-card, #page-{tab} .ai-tool-card").nth(k)
            if not x.is_visible(): continue
            x.click(); p.wait_for_timeout(200); n += 1; assert p.locator('.modal-overlay.active').count() or p.locator(f'#page-{tab}').inner_text().strip(), c
    assert n >= 8, n
C = [schedule, items('home'), items('tab_gyomu'), links, news, checklist, training, winter, patrol, collection, tdist, tools]
out = Path(A.out); out.mkdir(parents=True, exist_ok=True)
with sync_playwright() as pw:
    b = pw.chromium.launch()
    for c in C:
        if A.only and c.__name__ not in A.only.split(','): continue
        t0 = time.time(); t = None
        try: t = T(b); c(t); assert not t.errs, '예외 ' + ' / '.join(t.errs); ok, why = True, ''
        except Exception as e:
            ok, why = False, f'{type(e).__name__}: {str(e)[:420]} @줄 ' + ','.join(str(x) for x in (lambda tb: [tb.tb_lineno] + ([tb.tb_next.tb_lineno] if tb.tb_next else []))(e.__traceback__))
            try: t and t.pg.screenshot(path=str(out / f'crud_{c.__name__}.png'))
            except Exception: pass
        results.append({'name': c.__name__, 'ok': ok, 'why': why}); print('[%s] %-16s %.1fs %s' % ('PASS' if ok else 'FAIL', c.__name__, time.time() - t0, why), flush=True)
        if t: t.ctx.close()
    b.close()
(out / 'crud.json').write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8'); sys.exit(0 if all(r['ok'] for r in results) else 1)
