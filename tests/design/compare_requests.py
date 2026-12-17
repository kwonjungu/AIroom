#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""old 대비 a 에서 늘어난 쓰기(/api, GET·csp-report 제외) 요청이 있는지 비교한다."""

import argparse
import json
import sys
from collections import Counter
from pathlib import Path

PAIRS = (
    ("public", "shots_public_old", "shots_public_a"),
    ("root", "shots_root_old", "shots_root_a"),
)

CSP_PATHS = {"/api/csp-report", "/api/copy/csp-report"}


def load_writes(req_file: Path) -> list[dict]:
    data = json.loads(req_file.read_text(encoding="utf-8"))
    items = data.get("requests", data if isinstance(data, list) else [])
    writes = []
    for r in items:
        method = str(r.get("method", "")).upper()
        path = str(r.get("path", ""))
        base_path = path.split("?", 1)[0]
        if not method or method == "GET":
            continue
        if base_path in CSP_PATHS:
            continue
        writes.append(
            {
                "method": method,
                "path": path,
                "body_hash": str(r.get("body_hash", "")),
            }
        )
    return writes


def compare_folder(base_dir: Path) -> int:
    failed = False
    report = {}

    for label, old_sub, a_sub in PAIRS:
        old_file = base_dir / old_sub / "requests.json"
        a_file = base_dir / a_sub / "requests.json"
        if not old_file.is_file() or not a_file.is_file():
            missing = [str(p) for p in (old_file, a_file) if not p.is_file()]
            print(f"[FAIL] {label}: requests.json 파일 없음 -> {', '.join(missing)}")
            report[label] = {"status": "fail", "missing": missing}
            failed = True
            continue

        old_writes = load_writes(old_file)
        a_writes = load_writes(a_file)

        old_mp = Counter((r["method"], r["path"]) for r in old_writes)
        a_mp = Counter((r["method"], r["path"]) for r in a_writes)
        added_mp = a_mp - old_mp

        old_full = Counter((r["method"], r["path"], r["body_hash"]) for r in old_writes)
        a_full = Counter((r["method"], r["path"], r["body_hash"]) for r in a_writes)
        changed_body = [
            {"method": m, "path": p, "body_hash": h, "count": cnt}
            for (m, p, h), cnt in (a_full - old_full).items()
            if (m, p) not in added_mp
        ]

        extra_list = [
            {"method": m, "path": p, "extra_count": cnt}
            for (m, p), cnt in sorted(added_mp.items())
        ]
        total_increased = len(a_writes) > len(old_writes)
        has_increase = bool(extra_list) or total_increased

        if has_increase:
            failed = True
            print(
                f"[FAIL] {label}: 쓰기 요청 증가 (old={len(old_writes)}건 -> a={len(a_writes)}건) "
                f"추가된 요청={extra_list}"
            )
        else:
            print(
                f"[PASS] {label}: 쓰기 요청 증가 없음 (old={len(old_writes)}건, a={len(a_writes)}건)"
            )

        report[label] = {
            "status": "fail" if has_increase else "pass",
            "old_count": len(old_writes),
            "a_count": len(a_writes),
            "added_requests": extra_list,
            "changed_body_hashes": changed_body,
        }

    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser(
        description="old 대비 a 에서 늘어난 쓰기 요청 비교"
    )
    parser.add_argument("folder", help="shots_*_old / shots_*_a 가 들어 있는 상위 폴더")
    args = parser.parse_args()
    base_dir = Path(args.folder).resolve()
    if not base_dir.is_dir():
        print(f"[FAIL] 폴더가 없습니다: {base_dir}", file=sys.stderr)
        return 1
    return compare_folder(base_dir)


if __name__ == "__main__":
    sys.exit(main())
