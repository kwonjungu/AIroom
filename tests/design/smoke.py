#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""백암이 디자인 변경 기능 보존 스모크 시험 (Playwright sync, Chromium, headless)."""

import argparse
import base64
import hashlib
import json
import os
import re
import sys
import time
import traceback
from pathlib import Path
from urllib.parse import urlparse

from playwright.sync_api import Browser, BrowserContext, Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parents[2]

# 1x1 투명 PNG (소식 사진 첨부 등 로컬 파일 입력용)
TINY_PNG = base64.b64decode(
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="
)

# 반드시 차단할 외부 목적지
FORBIDDEN_HOST_PATTERNS = (
    "a-iroom.vercel.app",
    ".vercel.app",
    "firestore.googleapis.com",
    "firebasestorage.googleapis.com",
    ".firebasestorage.app",
    "identitytoolkit.googleapis.com",
    "securetoken.googleapis.com",
    "firebaseinstallations.googleapis.com",
)

# 허용할 외부 글꼴·CDN 호스트
ALLOWED_FONT_CDN_HOSTS = {
    "fonts.googleapis.com",
    "fonts.gstatic.com",
    "cdn.jsdelivr.net",
    "cdnjs.cloudflare.com",
    "unpkg.com",
}


def read_server_codes(server_js: Path) -> tuple[str, str]:
    src = server_js.read_text(encoding="utf-8")
    m_acc = re.search(
        r"const\s+DEFAULT_ACCESS_CODE\s*=\s*(?:process\.env\.\w+\s*\|\|\s*)?'([^']+)'",
        src,
    )
    m_adm = re.search(
        r"const\s+DEFAULT_ADMIN_CODE\s*=\s*(?:process\.env\.\w+\s*\|\|\s*)?'([^']+)'",
        src,
    )
    return (
        m_acc.group(1) if m_acc else "1234",
        m_adm.group(1) if m_adm else "admin1234",
    )


def is_forbidden_external(host: str, full_url: str) -> bool:
    h = host.lower()
    u = full_url.lower()
    for pat in FORBIDDEN_HOST_PATTERNS:
        if pat.startswith("."):
            if h.endswith(pat) or h == pat[1:]:
                return True
        elif h == pat:
            return True
    if "firestore" in h or "firebasestorage" in h:
        return True
    if "a-iroom.vercel.app" in u:
        return True
    return False


def is_allowed_external(host: str, path: str) -> bool:
    h = host.lower()
    if h in ALLOWED_FONT_CDN_HOSTS:
        return True
    # Firebase 정적 JS SDK 로드만 허용 (실제 Firestore/Storage API 호출은 차단됨)
    if h == "www.gstatic.com" and path.startswith("/firebasejs/"):
        return True
    return False


class SmokeEnv:
    def __init__(
        self,
        browser: Browser,
        base: str,
        design: str,
        page_kind: str,
        out_dir: Path,
        root_html_path: Path,
    ):
        self.browser = browser
        self.base = base.rstrip("/")
        self.base_netloc = urlparse(self.base).netloc.lower()
        self.design = design
        self.page_kind = page_kind
        self.out_dir = out_dir
        self.shots_dir = out_dir / "shots"
        self.shots_dir.mkdir(parents=True, exist_ok=True)
        self.root_html_path = root_html_path
        self.root_html_bytes = (
            root_html_path.read_bytes() if page_kind == "root" else b""
        )
        self.access_code, self.admin_code = read_server_codes(REPO_ROOT / "server.js")
        self.forbidden_hits: list[str] = []
        self.shared_ctx: BrowserContext | None = None

    @property
    def copy_url(self) -> str:
        return f"{self.base}/copy?design={self.design}"

    def install_routes(
        self, ctx: BrowserContext, *, force_root_design_api: bool = False
    ) -> None:
        def handler(route):
            req = route.request
            url = req.url
            parsed = urlparse(url)
            scheme = (parsed.scheme or "").lower()
            if scheme in ("data", "blob", "about"):
                route.continue_()
                return
            host = (parsed.hostname or "").lower()
            netloc = (parsed.netloc or "").lower()

            # 로컬 대상 서버 요청
            if netloc == self.base_netloc:
                if (
                    force_root_design_api
                    and req.method == "GET"
                    and parsed.path == "/api/design"
                ):
                    route.fulfill(
                        status=200,
                        content_type="application/json; charset=utf-8",
                        headers={"Cache-Control": "no-store"},
                        body=json.dumps({"design": self.design}).encode("utf-8"),
                    )
                    return
                if (
                    self.page_kind == "root"
                    and req.resource_type == "document"
                    and parsed.path in ("/copy", "/")
                ):
                    resp = route.fetch()
                    headers = dict(resp.headers)
                    headers.pop("content-length", None)
                    headers["content-type"] = "text/html; charset=utf-8"
                    route.fulfill(
                        status=resp.status,
                        headers=headers,
                        body=self.root_html_bytes,
                    )
                    return
                route.continue_()
                return

            # 외부 요청 검사
            if is_forbidden_external(host, url):
                self.forbidden_hits.append(f"{req.method} {url}")
                route.abort()
                return

            if is_allowed_external(host, parsed.path or ""):
                route.continue_()
                return

            # 그 밖의 외부 요청(유튜브·루커스튜디오 임베드 등)은 네트워크 송신 없이 빈 응답으로 차단
            if req.resource_type in ("document", "iframe", "sub_frame"):
                route.fulfill(
                    status=200,
                    content_type="text/html; charset=utf-8",
                    body=b"<!doctype html><title>blocked</title>",
                )
            else:
                route.fulfill(status=204, body=b"")

        ctx.route("**/*", handler)

    def get_context(self) -> BrowserContext:
        if self.shared_ctx is None:
            self.shared_ctx = self.browser.new_context(
                viewport={"width": 1440, "height": 900}
            )
            self.shared_ctx.set_default_timeout(12000)
            self.install_routes(self.shared_ctx)
        return self.shared_ctx

    def new_fresh_context(
        self, *, force_root_design_api: bool = False
    ) -> BrowserContext:
        ctx = self.browser.new_context(viewport={"width": 1440, "height": 900})
        ctx.set_default_timeout(12000)
        self.install_routes(ctx, force_root_design_api=force_root_design_api)
        return ctx

    def attach_error_listeners(self, page: Page) -> tuple[list[str], list[str]]:
        console_errors: list[str] = []
        page_errors: list[str] = []

        def on_console(msg):
            # 시험 서버에는 날씨 키가 없어 503 이 난다(디자인과 무관, 기준 화면도 같음)
            # 루트 화면의 Looker Studio 틀은 CSP 관찰(report-only) 기록을 남긴다(기준 화면도 같음). 다른 CSP 기록은 그대로 실패로 본다
            known = "/weather" in str((msg.location or {}).get("url")) or msg.text.startswith("Framing 'https://lookerstudio.google.com/' violates the following report-only")
            if msg.type == "error" and not known:
                console_errors.append(msg.text)

        def on_pageerror(err):
            page_errors.append(str(err))

        page.on("console", on_console)
        page.on("pageerror", on_pageerror)
        return console_errors, page_errors

    def wait_copy_ready(self, page: Page) -> None:
        page.wait_for_function(
            """() => {
                const h = document.documentElement;
                if (h.classList.contains('dz-wait')) return false;
                const tabs = document.querySelectorAll('#mainTabs .main-tab-wrap');
                if (!tabs.length) return false;
                const sc = document.getElementById('scheduleContent');
                if (!sc || !sc.innerHTML.trim()) return false;
                const ao = document.getElementById('authOverlay');
                if (!ao) return false;
                const st = getComputedStyle(ao);
                const hidden = ao.classList.contains('hidden') || st.display === 'none' || st.pointerEvents === 'none';
                return hidden;
            }""",
            timeout=15000,
        )
        if self.design == "a":
            page.wait_for_function(
                "() => document.documentElement.getAttribute('data-design') === 'a' && !!document.querySelector('aside.tp-side')",
                timeout=10000,
            )

    def open_copy_page(
        self, *, clear_storage: bool = False
    ) -> tuple[Page, list[str], list[str]]:
        ctx = self.get_context()
        page = ctx.new_page()
        page.set_viewport_size({"width": 1440, "height": 900})
        console_errors, page_errors = self.attach_error_listeners(page)
        page.goto(self.copy_url, wait_until="domcontentloaded")
        self.wait_copy_ready(page)
        if clear_storage:
            page.evaluate(
                """() => {
                    localStorage.clear();
                    sessionStorage.clear();
                }"""
            )
            page.reload(wait_until="domcontentloaded")
            self.wait_copy_ready(page)
        return page, console_errors, page_errors

    def reset_copy_data(self) -> None:
        ctx = self.get_context()
        page = ctx.new_page()
        try:
            page.goto(self.copy_url, wait_until="domcontentloaded")
            page.wait_for_function("() => !!window.IS_COPY", timeout=10000)
            res = page.evaluate(
                """async () => {
                    // X 헤더 없이 /copy 화면의 fetch 로 시연 데이터 초기화
                    const r = await fetch('/api/copy-reset', { method: 'POST' });
                    const d = await r.json().catch(() => null);
                    localStorage.clear();
                    sessionStorage.clear();
                    return { status: r.status, ok: r.ok, body: d };
                }"""
            )
            if not res.get("ok") or not (res.get("body") or {}).get("success"):
                raise RuntimeError(f"copy-reset 실패: {res}")
        finally:
            page.close()

    def shot(self, page: Page, name: str) -> str:
        path = self.shots_dir / f"{name}.png"
        try:
            page.screenshot(path=str(path), full_page=False)
            return f"shots/{name}.png"
        except Exception:
            return ""


# ── 공통 UI 조작 헬퍼 ──────────────────────────────────────────────

def ensure_mobile_menu(page: Page, want_open: bool) -> None:
    btn = page.locator('#tpBottom button[data-go="__menu"]')
    if btn.count() == 0 or not btn.is_visible():
        return
    is_open = page.evaluate("() => document.body.classList.contains('tp-menu-open')")
    if bool(is_open) != want_open:
        btn.click()
        page.wait_for_function(
            "want => document.body.classList.contains('tp-menu-open') === want",
            arg=want_open,
            timeout=5000,
        )


EXTRACT_TAB_ID_JS = """w => {
    if (w.dataset && w.dataset.tab) return w.dataset.tab;
    const btn = w.querySelector('.main-tab');
    const oc1 = (btn && btn.getAttribute('onclick')) || '';
    const m1 = oc1.match(/switchPage\\('([^']+)'/);
    if (m1) return m1[1];
    const mv = w.querySelector('.tab-move-btn');
    const oc2 = (mv && mv.getAttribute('onclick')) || '';
    const m2 = oc2.match(/moveTab\\('([^']+)'/);
    if (m2) return m2[1];
    return '';
}"""


def click_tab(page: Page, tab_id: str) -> None:
    sel = f"#mainTabs .main-tab[onclick*=\"switchPage('{tab_id}'\"]"
    loc = page.locator(sel).first
    if not loc.is_visible():
        ensure_mobile_menu(page, True)
    loc.scroll_into_view_if_needed()
    loc.click()
    ensure_mobile_menu(page, False)


def wait_tab_rendered(page: Page, tab_id: str) -> None:
    page.wait_for_function(
        """tid => {
            const p = document.getElementById('page-' + tid);
            if (!p || !p.classList.contains('active')) return false;
            const st = getComputedStyle(p);
            if (st.display === 'none' || st.visibility === 'hidden') return false;
            return p.innerText.trim().length > 0;
        }""",
        arg=tab_id,
        timeout=10000,
    )


def set_admin_mode(page: Page, want: bool) -> None:
    cur = page.evaluate("() => document.body.classList.contains('admin-mode')")
    if bool(cur) == want:
        return
    btn = page.locator("#btnAdmin")
    if not btn.is_visible():
        ensure_mobile_menu(page, True)
    btn.click()
    page.wait_for_function(
        "w => document.body.classList.contains('admin-mode') === w",
        arg=want,
        timeout=5000,
    )
    ensure_mobile_menu(page, False)


def set_font_size_by_index(page: Page, idx: int) -> None:
    btns = page.locator(".font-size-selector .font-size-btn")
    target = btns.nth(idx)
    if not target.is_visible():
        ensure_mobile_menu(page, True)
    target.click()
    expected_cls = {0: "", 1: "zoom-12x", 2: "zoom-14x", 3: "zoom-16x"}[idx]
    page.wait_for_function(
        """cls => {
            const b = document.body;
            if (!cls) return !b.classList.contains('zoom-12x') && !b.classList.contains('zoom-14x') && !b.classList.contains('zoom-16x');
            return b.classList.contains(cls);
        }""",
        arg=expected_cls,
        timeout=5000,
    )
    ensure_mobile_menu(page, False)


class KnownDefect(Exception):
    """예전 화면(old)부터 원래 있던 결함을 표시하기 위한 예외."""


# ── Wave 1 시험 항목 ───────────────────────────────────────────────

def test_boot(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page(clear_storage=True)
    try:
        state = page.evaluate(
            """() => {
                const ao = document.getElementById('authOverlay');
                const st = getComputedStyle(ao);
                return {
                    isCopy: !!window.IS_COPY,
                    authHiddenClass: ao.classList.contains('hidden'),
                    authHiddenStyle: st.display === 'none' || st.pointerEvents === 'none' || parseFloat(st.opacity) === 0,
                    tabCount: document.querySelectorAll('#mainTabs .main-tab-wrap').length,
                    activePages: [...document.querySelectorAll('.page.active')].map(el => el.id),
                    dataDesign: document.documentElement.getAttribute('data-design') || 'old',
                };
            }"""
        )
        shot = env.shot(page, "boot")
        if not state["isCopy"]:
            raise AssertionError("window.IS_COPY 가 활성화되지 않음")
        if not (state["authHiddenClass"] and state["authHiddenStyle"]):
            raise AssertionError(f"로그인 창이 가려지지 않음: {state}")
        if state["tabCount"] < 5:
            raise AssertionError(f"탭이 정상 렌더링되지 않음: {state['tabCount']}")
        if state["activePages"] != ["page-schedule"]:
            raise AssertionError(f"초기 활성 페이지 이상: {state['activePages']}")
        if env.design == "a" and state["dataDesign"] != "a":
            raise AssertionError(f"data-design='a' 미적용: {state['dataDesign']}")
        if env.design == "old" and state["dataDesign"] != "old":
            raise AssertionError(f"예전 화면에 data-design 속성이 켜짐: {state['dataDesign']}")
        if c_err or p_err:
            raise AssertionError(
                f"콘솔 오류 {len(c_err)}건, 미처리 예외 {len(p_err)}건: {(c_err + p_err)[:6]}"
            )
        return {
            "reason": f"첫 화면 정상 로드 (탭 {state['tabCount']}개, 로그인 창 숨김, 오류 0)",
            "shot": shot,
            "console_errors": c_err + p_err,
        }
    finally:
        page.close()


def test_tabs(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page()
    try:
        tabs_meta = page.evaluate(
            f"""() => {{
                const getTabId = {EXTRACT_TAB_ID_JS};
                const cfgMap = Object.fromEntries((typeof tabsConfig !== 'undefined' ? tabsConfig : []).map(t => [t.id, t]));
                return [...document.querySelectorAll('#mainTabs .main-tab-wrap')].map(w => {{
                    const id = getTabId(w);
                    const el = w.querySelector('.main-tab');
                    const cfg = cfgMap[id] || {{}};
                    return {{
                        id,
                        tag: el ? el.tagName.toLowerCase() : '',
                        hrefAttr: el ? (el.getAttribute('href') || '') : '',
                        cfgType: cfg.type || '',
                        cfgHref: cfg.href || '',
                        hasPageEl: !!document.getElementById('page-' + id),
                    }};
                }});
            }}"""
        )
        if not tabs_meta:
            raise AssertionError("#mainTabs 안에 탭이 없음")

        checked_pages = []
        checked_links = []
        known_notes = []

        for t in tabs_meta:
            tid = t["id"]
            is_link = t["tag"] == "a" or t["cfgType"] == "link"
            if is_link:
                href = t["hrefAttr"] or t["cfgHref"]
                if not href or href == "#":
                    raise AssertionError(f"링크 탭 {tid} 의 href 가 비어 있음")
                if t["tag"] != "a" and env.page_kind == "root":
                    known_notes.append(
                        f"루트 index.html 은 링크 탭({tid})을 <a href> 대신 switchPage 버튼으로 그림(href={href})"
                    )
                elif "a-iroom.vercel.app" in href:
                    raise AssertionError(f"시연 화면 링크 탭 {tid} 이 실서버를 가리킴: {href}")
                checked_links.append(f"{tid}->{href}")
                continue

            if not t["hasPageEl"]:
                if env.page_kind == "root" and tid in ("tdist", "ailab"):
                    known_notes.append(
                        f"루트 index.html 에는 DEFAULT_TABS/시연 탭에 '{tid}' 가 있으나 #page-{tid} DOM 이 원래 없음"
                    )
                    continue
                raise AssertionError(f"탭 '{tid}' 에 대응하는 #page-{tid} 요소가 없음")

            click_tab(page, tid)
            wait_tab_rendered(page, tid)
            info = page.evaluate(
                """tid => {
                    const actives = [...document.querySelectorAll('.page.active')].map(p => p.id);
                    const p = document.getElementById('page-' + tid);
                    const r = p.getBoundingClientRect();
                    return {
                        actives,
                        textLen: p.innerText.trim().length,
                        height: r.height,
                    };
                }""",
                tid,
            )
            if info["actives"] != [f"page-{tid}"]:
                raise AssertionError(
                    f"탭 '{tid}' 클릭 후 활성 .page 불일치: {info['actives']}"
                )
            if info["textLen"] == 0 or info["height"] <= 10:
                raise AssertionError(f"탭 '{tid}' 본문이 비어 있음: {info}")
            checked_pages.append(tid)

        shot = env.shot(page, "tabs")
        if known_notes:
            return {
                "status": "known",
                "reason": (
                    f"페이지 탭 {len(checked_pages)}개·링크 탭 {len(checked_links)}개 확인 완료; "
                    + "; ".join(known_notes)
                ),
                "shot": shot,
                "console_errors": c_err + p_err,
            }
        return {
            "reason": f"모든 탭({len(checked_pages)}개 페이지 + {len(checked_links)}개 링크) 전환 및 본문 확인",
            "shot": shot,
            "console_errors": c_err + p_err,
        }
    finally:
        page.close()


def test_admin(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page()
    try:
        set_admin_mode(page, False)
        set_admin_mode(page, True)

        # 1) 탭 순서 이동 후 원복
        before_order = page.evaluate(
            f"() => [...document.querySelectorAll('#mainTabs .main-tab-wrap')].map({EXTRACT_TAB_ID_JS})"
        )
        if len(before_order) < 2:
            raise AssertionError("순서 이동할 탭이 2개 미만")
        first_id, second_id = before_order[0], before_order[1]
        page.locator(
            f"#mainTabs .tab-move-btn[onclick*=\"moveTab('{first_id}',1)\"]"
        ).click()
        page.wait_for_function(
            f"""([a, b]) => {{
                const cur = [...document.querySelectorAll('#mainTabs .main-tab-wrap')].map({EXTRACT_TAB_ID_JS});
                return cur[0] === b && cur[1] === a;
            }}""",
            arg=[first_id, second_id],
            timeout=5000,
        )
        # 원복
        page.locator(
            f"#mainTabs .tab-move-btn[onclick*=\"moveTab('{first_id}',-1)\"]"
        ).click()
        page.wait_for_function(
            f"""([a, b]) => {{
                const cur = [...document.querySelectorAll('#mainTabs .main-tab-wrap')].map({EXTRACT_TAB_ID_JS});
                return cur[0] === a && cur[1] === b;
            }}""",
            arg=[first_id, second_id],
            timeout=5000,
        )

        # 2) 탭 추가·삭제
        tmp_title = "스모크임시탭"
        add_btn = page.locator("#mainTabs .tab-add-btn")
        add_btn.scroll_into_view_if_needed()
        add_btn.click()
        page.locator("#tabModal.active").wait_for(state="visible", timeout=5000)
        page.locator("#tabName").fill(tmp_title)
        page.locator("#tabModal .btn-primary").click()
        page.wait_for_function(
            "!document.getElementById('tabModal').classList.contains('active')",
            timeout=5000,
        )
        new_tab_id = page.evaluate(
            f"""title => {{
                const getTabId = {EXTRACT_TAB_ID_JS};
                const w = [...document.querySelectorAll('#mainTabs .main-tab-wrap')].find(el => el.innerText.includes(title));
                return w ? getTabId(w) : '';
            }}""",
            tmp_title,
        )
        if not new_tab_id:
            raise AssertionError("추가한 커스텀 탭이 #mainTabs 에 나타나지 않음")
        if not page.locator(f"#page-{new_tab_id}.active").is_visible():
            raise AssertionError(f"추가한 커스텀 탭 페이지(#page-{new_tab_id})가 활성화되지 않음")

        del_btn = page.locator(
            f"#mainTabs .tab-delete-btn[onclick*=\"confirmDeleteTab('{new_tab_id}')\"]"
        )
        del_btn.scroll_into_view_if_needed()
        del_btn.click()
        page.locator("#confirmModal.active").wait_for(state="visible", timeout=5000)
        page.locator("#confirmDeleteBtn").click()
        page.wait_for_function(
            """tid => !document.getElementById('confirmModal').classList.contains('active')
                      && !document.querySelector(`#mainTabs .tab-delete-btn[onclick*="confirmDeleteTab('${tid}')"]`)""",
            arg=new_tab_id,
            timeout=5000,
        )

        # 3) 서버 현황 창 열기·닫기
        srv_btn = page.locator(".btn-server-status")
        if not srv_btn.is_visible():
            ensure_mobile_menu(page, True)
        srv_btn.click()
        srv_modal = page.locator(".modal-overlay.active", has_text="서버 현황")
        srv_modal.wait_for(state="visible", timeout=10000)
        shot = env.shot(page, "admin")
        srv_modal.locator(".btn-close").click()
        srv_modal.wait_for(state="detached", timeout=5000)

        # 4) 관리 모드 끄기
        set_admin_mode(page, False)
        return {
            "reason": "관리 모드 ON/OFF, 탭 순서 이동·원복, 커스텀 탭 추가·삭제, 서버 현황 창 확인",
            "shot": shot,
            "console_errors": c_err + p_err,
        }
    finally:
        page.close()


def test_search(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page()
    try:
        click_tab(page, "schedule")
        wait_tab_rendered(page, "schedule")

        # 실제 로드된 데이터에서 일정 외 탭으로 이동할 검색어를 고른다
        keyword = page.evaluate(
            """() => {
                for (const sec of (typeof sections !== 'undefined' ? sections : [])) {
                    for (const it of (sec.items || [])) {
                        const t = (it.text || '').trim();
                        if (t.length >= 2) return t.slice(0, 3);
                    }
                }
                return '교무';
            }"""
        )
        inp = page.locator("#globalSearchInput")
        inp.click()
        inp.fill(keyword)
        results = page.locator("#globalSearchResults.show .gsr-item")
        results.first.wait_for(state="visible", timeout=5000)

        # 첫 결과의 대상 탭 ID 확인 후 클릭
        target_tab = page.evaluate(
            """() => {
                const item = document.querySelector('#globalSearchResults.show .gsr-item[onclick*="navigateToResult"]');
                if (!item) return '';
                const m = (item.getAttribute('onclick') || '').match(/navigateToResult\\('([^']+)'/);
                return m ? m[1] : '';
            }"""
        )
        if not target_tab:
            raise AssertionError("검색 결과 항목에서 navigateToResult 대상 탭을 찾지 못함")

        page.locator(
            '#globalSearchResults.show .gsr-item[onclick*="navigateToResult"]'
        ).first.click()
        page.wait_for_function(
            """tid => !document.getElementById('globalSearchResults').classList.contains('show')
                      && document.getElementById('page-' + tid)?.classList.contains('active')""",
            arg=target_tab,
            timeout=5000,
        )
        shot = env.shot(page, "search")
        page.locator("#globalSearchClear").click()
        return {
            "reason": f"통합 검색('{keyword}') 결과 표시 및 클릭 시 '{target_tab}' 탭 이동 확인",
            "shot": shot,
            "console_errors": c_err + p_err,
        }
    finally:
        page.close()


def test_modals(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page()
    try:
        # 애니메이션 지연 없이 정확한 위치·크기를 재기 위해 transition/animation 0s 적용
        page.add_style_tag(
            content="*, *::before, *::after { animation-duration: 0s !important; transition-duration: 0s !important; }"
        )
        modal_ids = page.evaluate(
            """() => [...document.querySelectorAll('.modal-overlay[id$="Modal"]')].map(m => m.id)"""
        )
        if not modal_ids:
            raise AssertionError("id 가 Modal 로 끝나는 .modal-overlay 를 찾지 못함")

        for mid in modal_ids:
            check = page.evaluate(
                """mid => {
                    openModal(mid);
                    const overlay = document.getElementById(mid);
                    const active = overlay.classList.contains('active') && getComputedStyle(overlay).display !== 'none';
                    const box = overlay.querySelector('.modal') || overlay.firstElementChild;
                    const vw = window.innerWidth, vh = window.innerHeight;
                    const r1 = box.getBoundingClientRect();
                    const inViewport = (
                        r1.width > 40 && r1.height > 40 &&
                        r1.left >= -1 && r1.top >= -1 &&
                        r1.right <= vw + 1 && r1.bottom <= vh + 1
                    );

                    // 긴 내용을 넣어 화면 밖으로 넘치지 않고 스크롤되는지 확인
                    const body = overlay.querySelector('.modal-body') || box;
                    const spacer = document.createElement('div');
                    spacer.setAttribute('data-smoke-spacer', '1');
                    spacer.style.height = '2200px';
                    spacer.textContent = '스크롤 확인';
                    body.appendChild(spacer);

                    const r2 = box.getBoundingClientRect();
                    const tallFitsViewport = (r2.top >= -1 && r2.bottom <= vh + 1);

                    let scrolled = false;
                    for (const cand of [body, box, overlay]) {
                        if (cand && cand.scrollHeight > cand.clientHeight + 5) {
                            const prev = cand.scrollTop;
                            cand.scrollTop = 120;
                            if (cand.scrollTop > prev) {
                                scrolled = true;
                                cand.scrollTop = prev;
                                break;
                            }
                        }
                    }
                    spacer.remove();
                    return { active, inViewport, tallFitsViewport, scrolled, rect: { left: r1.left, top: r1.top, right: r1.right, bottom: r1.bottom, vw, vh } };
                }""",
                mid,
            )
            if not check["active"]:
                raise AssertionError(f"{mid}: openModal 후 활성화되지 않음")
            if not check["inViewport"]:
                raise AssertionError(f"{mid}: 화면 밖으로 벗어남 {check['rect']}")
            if not check["tallFitsViewport"]:
                raise AssertionError(f"{mid}: 내용이 길 때 화면 높이를 벗어남")
            if not check["scrolled"]:
                raise AssertionError(f"{mid}: 내용이 길 때 스크롤되지 않음")

            # 닫기 확인 (닫기 단추 또는 closeModal)
            close_btn = page.locator(f"#{mid} .btn-close").first
            if close_btn.count() > 0 and close_btn.is_visible():
                close_btn.click()
            else:
                page.keyboard.press("Escape")
            still_open = page.evaluate(
                "mid => document.getElementById(mid).classList.contains('active')",
                mid,
            )
            if still_open:
                page.evaluate("mid => closeModal(mid)", mid)
                raise AssertionError(f"{mid}: 닫기 단추/Escape 로 닫히지 않음")

        shot = env.shot(page, "modals")
        return {
            "reason": f".modal-overlay[id$='Modal'] {len(modal_ids)}개 모두 열림·화면 내 배치·긴 내용 스크롤·닫힘 확인",
            "shot": shot,
            "console_errors": c_err + p_err,
        }
    finally:
        page.close()


def test_login(env: SmokeEnv) -> dict:
    ctx = env.new_fresh_context(force_root_design_api=(env.design == "a"))
    page = ctx.new_page()
    c_err, p_err = env.attach_error_listeners(page)
    try:
        page.goto(f"{env.base}/", wait_until="domcontentloaded")
        page.wait_for_function(
            """() => {
                const h = document.documentElement;
                if (h.classList.contains('dz-wait')) return false;
                const ao = document.getElementById('authOverlay');
                return ao && !ao.classList.contains('hidden') && getComputedStyle(ao).display !== 'none';
            }""",
            timeout=10000,
        )
        # 로그인 창이 덮인 상태에서 캡처 (실데이터 비노출)
        shot = env.shot(page, "login")

        # 1) 틀린 코드
        page.locator("#authCodeInput").fill("wrong_smoke_code_999")
        page.locator("#authBtn").click()
        page.wait_for_function(
            """() => {
                const err = document.getElementById('authError');
                const ao = document.getElementById('authOverlay');
                return err && err.textContent.trim().length > 0 && !ao.classList.contains('hidden');
            }""",
            timeout=5000,
        )

        # 2) 맞는 일반 코드(DEFAULT_ACCESS_CODE) 로그인
        page.locator("#authCodeInput").fill(env.access_code)
        page.locator("#authBtn").click()
        page.wait_for_function(
            """() => {
                const ao = document.getElementById('authOverlay');
                return ao && ao.classList.contains('hidden') && document.querySelectorAll('#mainTabs .main-tab-wrap').length > 0;
            }""",
            timeout=15000,
        )

        # 3) 로그아웃
        page.once("dialog", lambda d: d.accept())
        logout_btn = page.locator('button[onclick*="logout()"]').first
        if not logout_btn.is_visible():
            ensure_mobile_menu(page, True)
        logout_btn.click()
        page.wait_for_function(
            """() => {
                const ao = document.getElementById('authOverlay');
                return ao && !ao.classList.contains('hidden') && getComputedStyle(ao).display !== 'none'
                       && !localStorage.getItem('airoom_auth_token');
            }""",
            timeout=10000,
        )

        # 4) 맞는 관리자 코드(DEFAULT_ADMIN_CODE) 로그인 뒤 서버 401 응답 시 로그인 창 재노출
        page.locator("#authCodeInput").fill(env.admin_code)
        page.locator("#authBtn").click()
        page.wait_for_function(
            """() => {
                const ao = document.getElementById('authOverlay');
                return ao && ao.classList.contains('hidden') && document.querySelectorAll('#mainTabs .main-tab-wrap').length > 0;
            }""",
            timeout=15000,
        )

        def force_401(route):
            route.fulfill(
                status=401,
                content_type="application/json; charset=utf-8",
                body=b'{"error":"session expired"}',
            )

        page.wait_for_function("getComputedStyle(document.getElementById('authOverlay')).display === 'none'", timeout=5000)
        set_admin_mode(page, True)  # 서버현황 단추는 관리 모드에서만 보인다
        page.route("**/api/health*", force_401)
        srv_btn = page.locator(".btn-server-status").first
        if not srv_btn.is_visible():
            ensure_mobile_menu(page, True)
        srv_btn.click()
        page.wait_for_function(
            """() => {
                const ao = document.getElementById('authOverlay');
                return ao && !ao.classList.contains('hidden') && getComputedStyle(ao).display !== 'none';
            }""",
            timeout=5000,
        )
        page.unroute("**/api/health*", force_401)

        # 401 status 로 인한 브라우저 리소스 오류 로그 1건은 제외하고 검사
        real_c_err = [
            e for e in c_err if "401" not in e and "Unauthorized" not in e
        ]
        return {
            "reason": "틀린 코드 거부, 기본/관리자 코드 로그인, 로그아웃, 401 응답 시 로그인 창 재표시 확인",
            "shot": shot,
            "console_errors": real_c_err + p_err,
        }
    finally:
        ctx.close()


def test_user_text(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page()
    long_title = "📌🎉 아주 긴 제목 — 디자인을 바꾸어도 이모지와 긴 사용자 제목이 잘리거나 가려지지 않고 그대로 보여야 합니다 98765"
    try:
        # 1) 일정 추가
        click_tab(page, "schedule")
        wait_tab_rendered(page, "schedule")
        # 월간 보기 보장
        month_btn = page.locator('.schedule-view-tab[onclick*="\'month\'"]')
        if not page.evaluate("el => el.classList.contains('active')", month_btn.element_handle()):
            month_btn.click()
        cell = page.locator("#scheduleContent td:not(.other-month)").nth(10)
        cell.scroll_into_view_if_needed()
        cell.hover()
        cell.locator(".schedule-add-btn").click()
        page.locator("#scheduleAddModal.active").wait_for(state="visible", timeout=5000)
        page.evaluate(
            """() => {
                const sel = document.getElementById('scheduleAddDept');
                if (sel && sel.options.length > 1) sel.selectedIndex = 1;
                else if (sel && sel.options.length > 0) sel.selectedIndex = 0;
            }"""
        )
        all_day = page.locator("#scheduleAddAllDay")
        if not all_day.is_checked():
            all_day.check()
        page.locator("#scheduleAddText").fill(long_title)
        page.locator("#scheduleAddDetail").fill("이모지 보존 시험 세부내용")
        page.locator("#scheduleAddManager").fill("이서준")
        page.locator("#scheduleAddModal .btn-primary").click()
        page.wait_for_function(
            "!document.getElementById('scheduleAddModal').classList.contains('active')",
            timeout=5000,
        )

        sch_check = page.evaluate(
            """expected => {
                const item = [...document.querySelectorAll('#scheduleContent .schedule-item')].find(el => el.innerText.includes('📌🎉'));
                if (!item) return { found: false };
                const r = item.getBoundingClientRect();
                const st = getComputedStyle(item);
                return {
                    found: true,
                    hasEmoji: item.innerText.includes('📌🎉'),
                    hasLong: item.innerText.includes('아주 긴 제목'),
                    fullMatch: item.innerText.includes(expected),
                    visible: st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0,
                    text: item.innerText,
                };
            }""",
            long_title,
        )
        if not (sch_check.get("found") and sch_check.get("fullMatch") and sch_check.get("visible")):
            raise AssertionError(f"일정에서 이모지/긴 제목 표시 실패: {sch_check}")

        # 2) 소식 추가
        click_tab(page, "news")
        wait_tab_rendered(page, "news")
        set_admin_mode(page, True)  # 새 소식 작성 단추는 관리 모드에서만 보인다
        page.locator(".news-add-btn").click()
        page.locator("#newsModal.active").wait_for(state="visible", timeout=5000)
        page.locator("#newsTitle").fill(long_title)
        page.locator("#newsContent").fill("소식 본문 내용입니다.")
        page.locator("#newsAuthor").fill("이서준")
        page.locator('#newsModal input[type="file"]').set_input_files(
            {"name": "smoke.png", "mimeType": "image/png", "buffer": TINY_PNG}
        )
        page.wait_for_function(
            "() => typeof newsImageQueue !== 'undefined' && newsImageQueue.length > 0",
            timeout=5000,
        )
        page.locator("#newsModal .btn-primary").click()
        page.wait_for_function(
            "!document.getElementById('newsModal').classList.contains('active')",
            timeout=8000,
        )
        news_check = page.evaluate(
            """expected => {
                const el = [...document.querySelectorAll('#newsContainer .news-post-title, #newsContainer .news-compact-title')]
                    .find(x => x.innerText.includes('📌🎉'));
                if (!el) return { found: false };
                const r = el.getBoundingClientRect();
                const st = getComputedStyle(el);
                return {
                    found: true,
                    fullMatch: el.innerText.includes(expected),
                    visible: st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0,
                };
            }""",
            long_title,
        )
        if not (news_check.get("found") and news_check.get("fullMatch") and news_check.get("visible")):
            raise AssertionError(f"학교 소식에서 이모지/긴 제목 표시 실패: {news_check}")

        # 3) 확인대장 추가
        set_admin_mode(page, True)
        click_tab(page, "checklist")
        wait_tab_rendered(page, "checklist")
        page.locator('button[onclick*="clOpenCreate"]').click()
        page.locator("#clCreateModal.active").wait_for(state="visible", timeout=5000)
        page.locator("#clTitle").fill(long_title)
        page.locator("#clCreateModal .btn-primary").click()
        page.wait_for_function(
            "!document.getElementById('clCreateModal').classList.contains('active')",
            timeout=5000,
        )
        cl_check = page.evaluate(
            """expected => {
                const el = [...document.querySelectorAll('#checklistList .cl-title')].find(x => x.innerText.includes('📌🎉'));
                if (!el) return { found: false };
                const r = el.getBoundingClientRect();
                const st = getComputedStyle(el);
                return {
                    found: true,
                    fullMatch: el.innerText.includes(expected),
                    visible: st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0,
                };
            }""",
            long_title,
        )
        if not (cl_check.get("found") and cl_check.get("fullMatch") and cl_check.get("visible")):
            raise AssertionError(f"확인대장에서 이모지/긴 제목 표시 실패: {cl_check}")

        # 4) 링크 추가
        click_tab(page, "links")
        wait_tab_rendered(page, "links")
        add_card = page.locator("#linksGrid .add-card")
        add_card.scroll_into_view_if_needed()
        add_card.click()
        page.locator("#linkModal.active").wait_for(state="visible", timeout=5000)
        page.locator("#linkName").fill(long_title)
        page.locator("#linkUrl").fill("https://example.com/emoji-long-title")
        page.locator("#linkDesc").fill("이모지 링크 설명")
        page.locator("#linkModal .btn-primary").click()
        page.wait_for_function(
            "!document.getElementById('linkModal').classList.contains('active')",
            timeout=5000,
        )
        link_check = page.evaluate(
            """expected => {
                const el = [...document.querySelectorAll('#linksGrid .link-card h3')].find(x => x.innerText.includes('📌🎉'));
                if (!el) return { found: false };
                const r = el.getBoundingClientRect();
                const st = getComputedStyle(el);
                return {
                    found: true,
                    fullMatch: el.innerText.includes(expected),
                    visible: st.display !== 'none' && st.visibility !== 'hidden' && r.width > 0 && r.height > 0,
                };
            }""",
            long_title,
        )
        if not (link_check.get("found") and link_check.get("fullMatch") and link_check.get("visible")):
            raise AssertionError(f"링크 모음에서 이모지/긴 제목 표시 실패: {link_check}")

        shot = env.shot(page, "user_text")
        return {
            "reason": "일정·소식·확인대장·링크 모두 이모지('📌🎉')와 긴 제목 innerText 및 화면 가시성 확인",
            "shot": shot,
            "console_errors": c_err + p_err,
        }
    finally:
        page.close()


def test_layout(env: SmokeEnv) -> dict:
    page, c_err, p_err = env.open_copy_page()
    viewports = [(1440, 900), (900, 800), (899, 800), (390, 844)]
    core_tabs = ["schedule", "home", "checklist", "training"]
    font_labels = ["normal", "12x", "14x", "16x"]
    try:
        tab_ids = page.evaluate(
            f"""() => {{
                const getTabId = {EXTRACT_TAB_ID_JS};
                const cfgMap = Object.fromEntries((typeof tabsConfig !== 'undefined' ? tabsConfig : []).map(t => [t.id, t]));
                return [...document.querySelectorAll('#mainTabs .main-tab-wrap')]
                    .map(w => {{ const id = getTabId(w); return {{ id, el: w.querySelector('.main-tab'), cfg: cfgMap[id] || {{}} }}; }})
                    .filter(x => x.id && x.el && x.el.tagName.toLowerCase() !== 'a' && x.cfg.type !== 'link' && !!document.getElementById('page-' + x.id))
                    .map(x => x.id);
            }}"""
        )
        records = []
        overflows = []

        for vw, vh in viewports:
            page.set_viewport_size({"width": vw, "height": vh})
            ensure_mobile_menu(page, False)
            set_font_size_by_index(page, 0)

            for tid in tab_ids:
                click_tab(page, tid)
                wait_tab_rendered(page, tid)
                m = page.evaluate(
                    """() => ({
                        scrollWidth: document.documentElement.scrollWidth,
                        innerWidth: window.innerWidth,
                        overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                    })"""
                )
                rec = {
                    "viewport": f"{vw}x{vh}",
                    "tab": tid,
                    "font": "normal",
                    **m,
                }
                records.append(rec)
                if m["overflow"]:
                    overflows.append(
                        f"{vw}x{vh} {tid}(normal): {m['scrollWidth']}>{m['innerWidth']}"
                    )

            # 핵심 4개 탭은 글씨 4단계(normal 은 위에서 측정했으므로 12x, 14x, 16x 추가 측정 + normal 포함 4단계 모두 기록)
            for tid in core_tabs:
                if tid not in tab_ids:
                    continue
                click_tab(page, tid)
                wait_tab_rendered(page, tid)
                for f_idx in (1, 2, 3):
                    set_font_size_by_index(page, f_idx)
                    m = page.evaluate(
                        """() => ({
                            scrollWidth: document.documentElement.scrollWidth,
                            innerWidth: window.innerWidth,
                            overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
                        })"""
                    )
                    rec = {
                        "viewport": f"{vw}x{vh}",
                        "tab": tid,
                        "font": font_labels[f_idx],
                        **m,
                    }
                    records.append(rec)
                    if m["overflow"]:
                        overflows.append(
                            f"{vw}x{vh} {tid}({font_labels[f_idx]}): {m['scrollWidth']}>{m['innerWidth']}"
                        )
                set_font_size_by_index(page, 0)

        shot = env.shot(page, "layout")
        if overflows:
            # 예전 화면(old)에서 이미 발생하는 가로 넘침인지 여부는 결과에 상세 기록
            if env.design == "old":
                return {
                    "status": "known",
                    "reason": f"예전 화면 기존 가로 넘침 {len(overflows)}건 기록: " + ", ".join(overflows[:10]),
                    "shot": shot,
                    "console_errors": c_err + p_err,
                    "overflow_count": len(overflows),
                    "overflows": overflows,
                    "checked_count": len(records),
                }
            raise AssertionError(
                f"가로 넘침 {len(overflows)}건 발생: " + ", ".join(overflows[:12])
            )
        return {
            "reason": f"4개 해상도 × 전 탭 + 핵심 4탭 글씨 4단계(총 {len(records)}건) 가로 넘침 0건",
            "shot": shot,
            "console_errors": c_err + p_err,
            "overflow_count": 0,
            "overflows": [],
            "checked_count": len(records),
        }
    finally:
        page.close()


def test_requests(env: SmokeEnv) -> dict:
    # 항상 동일한 초기 상태에서 첫 화면 + 전 탭 순회 쓰기 요청을 재기 위해 먼저 초기화한다(이 초기화 요청 자체는 기록 제외)
    env.reset_copy_data()
    ctx = env.new_fresh_context()
    page = ctx.new_page()
    c_err, p_err = env.attach_error_listeners(page)
    recorded: list[dict] = []
    csp_reports: list[dict] = []

    def on_request(req):
        parsed = urlparse(req.url)
        if (parsed.netloc or "").lower() != env.base_netloc:
            return
        path = parsed.path or ""
        if not path.startswith("/api/"):
            return
        if req.method.upper() == "GET":
            return
        raw = req.post_data_buffer or b""
        b_hash = hashlib.sha256(raw).hexdigest()
        full_path = path + (f"?{parsed.query}" if parsed.query else "")
        entry = {
            "method": req.method.upper(),
            "path": full_path,
            "body_hash": b_hash,
        }
        if path in ("/api/csp-report", "/api/copy/csp-report"):
            csp_reports.append(entry)
        else:
            recorded.append(entry)

    page.on("request", on_request)
    try:
        page.goto(env.copy_url, wait_until="domcontentloaded")
        env.wait_copy_ready(page)

        tab_ids = page.evaluate(
            f"""() => {{
                const getTabId = {EXTRACT_TAB_ID_JS};
                const cfgMap = Object.fromEntries((typeof tabsConfig !== 'undefined' ? tabsConfig : []).map(t => [t.id, t]));
                return [...document.querySelectorAll('#mainTabs .main-tab-wrap')]
                    .map(w => {{ const id = getTabId(w); return {{ id, el: w.querySelector('.main-tab'), cfg: cfgMap[id] || {{}} }}; }})
                    .filter(x => x.id && x.el && x.el.tagName.toLowerCase() !== 'a' && x.cfg.type !== 'link' && !!document.getElementById('page-' + x.id))
                    .map(x => x.id);
            }}"""
        )
        for tid in tab_ids:
            click_tab(page, tid)
            wait_tab_rendered(page, tid)

        req_payload = {
            "base": env.base,
            "design": env.design,
            "page": env.page_kind,
            "write_count": len(recorded),
            "requests": recorded,
            "csp_report_count": len(csp_reports),
            "csp_reports": csp_reports,
        }
        (env.out_dir / "requests.json").write_text(
            json.dumps(req_payload, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        shot = env.shot(page, "requests")
        return {
            "reason": f"첫 화면+탭 순회 GET 외 /api 요청 {len(recorded)}건(csp-report {len(csp_reports)}건 별도) requests.json 기록",
            "shot": shot,
            "console_errors": c_err + p_err,
            "write_count": len(recorded),
            "csp_report_count": len(csp_reports),
        }
    finally:
        ctx.close()


TESTS: list[tuple[str, callable]] = [
    ("boot", test_boot),
    ("tabs", test_tabs),
    ("admin", test_admin),
    ("search", test_search),
    ("modals", test_modals),
    ("login", test_login),
    ("user_text", test_user_text),
    ("layout", test_layout),
    ("requests", test_requests),
]


def run_suite(args) -> int:
    out_dir = Path(args.out).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    root_html = Path(args.root_html).resolve()
    if args.page == "root" and not root_html.is_file():
        print(f"[오류] --root-html 파일이 없습니다: {root_html}", file=sys.stderr)
        return 2

    only_set: set[str] | None = None
    if args.only:
        only_set = set()
        for item in args.only:
            for part in item.split(","):
                p = part.strip()
                if p:
                    only_set.add(p)

    selected = [
        (name, fn) for name, fn in TESTS if only_set is None or name in only_set
    ]
    if not selected:
        print(
            f"[오류] --only 에 해당하는 시험이 없습니다: {only_set} (가능: {[n for n, _ in TESTS]})",
            file=sys.stderr,
        )
        return 2

    started_at = time.time()
    results = []

    with sync_playwright() as pw:
        browser = pw.chromium.launch(headless=True)
        env = SmokeEnv(
            browser=browser,
            base=args.base,
            design=args.design,
            page_kind=args.page,
            out_dir=out_dir,
            root_html_path=root_html,
        )
        try:
            # 시험 시작 때 /copy 화면의 fetch 로 시연 데이터 초기화
            env.reset_copy_data()

            for name, fn in selected:
                t0 = time.time()
                before_forbidden = len(env.forbidden_hits)
                try:
                    info = fn(env) or {}
                    status = info.pop("status", "pass")
                    c_errs = info.pop("console_errors", [])
                    new_forbidden = env.forbidden_hits[before_forbidden:]
                    if new_forbidden:
                        status = "fail"
                        info["reason"] = (
                            f"차단 대상 외부 요청 발생: {new_forbidden}; "
                            + info.get("reason", "")
                        )
                    entry = {
                        "name": name,
                        "status": status,
                        "duration_sec": round(time.time() - t0, 2),
                        "reason": info.pop("reason", "통과"),
                        "console_errors": c_errs,
                        **info,
                    }
                except KnownDefect as kd:
                    entry = {
                        "name": name,
                        "status": "known",
                        "duration_sec": round(time.time() - t0, 2),
                        "reason": str(kd),
                        "console_errors": [],
                    }
                except Exception as exc:
                    entry = {
                        "name": name,
                        "status": "fail",
                        "duration_sec": round(time.time() - t0, 2),
                        "reason": f"{type(exc).__name__}: {exc}",
                        "traceback": traceback.format_exc(limit=4),
                        "console_errors": [],
                    }
                results.append(entry)
                print(
                    f"[{entry['status'].upper():5s}] {name:14s} ({entry['duration_sec']:5.2f}s) - {entry['reason']}",
                    flush=True,
                )
        finally:
            if env.shared_ctx is not None:
                env.shared_ctx.close()
            browser.close()

    fail_count = sum(1 for r in results if r["status"] == "fail")
    known_count = sum(1 for r in results if r["status"] == "known")
    pass_count = sum(1 for r in results if r["status"] == "pass")

    summary = {
        "base": args.base,
        "design": args.design,
        "page": args.page,
        "root_html": str(root_html) if args.page == "root" else None,
        "total_duration_sec": round(time.time() - started_at, 2),
        "counts": {
            "total": len(results),
            "pass": pass_count,
            "known": known_count,
            "fail": fail_count,
        },
        "forbidden_external_hits": env.forbidden_hits,
        "results": results,
    }
    (out_dir / "result.json").write_text(
        json.dumps(summary, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )
    return 1 if fail_count > 0 else 0


def main() -> int:
    parser = argparse.ArgumentParser(description="백암이 디자인 변경 기능 보존 시험")
    parser.add_argument("--base", required=True, help="예: http://127.0.0.1:3181")
    parser.add_argument("--design", choices=["old", "a"], required=True)
    parser.add_argument("--page", choices=["public", "root"], required=True)
    parser.add_argument("--out", required=True, help="결과 저장 폴더")
    parser.add_argument("--only", action="append", help="실행할 시험 이름(쉼표 구분 가능)")
    parser.add_argument(
        "--root-html",
        default=str(REPO_ROOT / "index.html"),
        help="root 시험에 쓸 index.html 경로",
    )
    args = parser.parse_args()
    return run_suite(args)


if __name__ == "__main__":
    sys.exit(main())
