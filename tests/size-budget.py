#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Size budgets of the shipped bundles (tests/size-budgets.json); fails when a budget is exceeded.

    python3 -I tests/size-budget.py [build/web]

What a browser downloads is what counts: the office WebAssembly as raw, brotli and gzip copies
(tools/bundle-finish.mjs; a large file ships as brotli only and the server restores the others), the office page's module graph (its modulepreload links, brotli), and the
web app's scripts (brotli). Reads the bundle zips only; no server. Exit 2 when a bundle is missing
(not built is not a pass).

Owner report 2026-12-04: the office WASM was 97 MB served without compression; opening a document
downloaded ~93 MB.
"""
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = sys.argv[1] if len(sys.argv) > 1 else os.path.join(ROOT, "build", "web")
# bundle-finish's report of the office bundle (tools/package-office.sh writes it beside the zip).
REPORT = os.path.join(WEB, "office-meta", "bundle-finish.json")
BUDGETS = json.load(open(os.path.join(ROOT, "tests", "size-budgets.json"), encoding="utf-8"))

failures, lines = [], []


def measure(name, value, budget_key):
    budget = BUDGETS[budget_key]
    ok = value <= budget
    lines.append(f"  {'ok  ' if ok else 'OVER'} {name:<52} {value:>12,} / {budget:>12,} bytes ({100 * value / budget:5.1f}%)")
    if not ok:
        failures.append(f"{name}: {value:,} > {budget:,} ({budget_key})")


def size(z, name):
    return z.getinfo(name).file_size


def main():
    office = os.path.join(WEB, "xploresuite-office.zip")
    web = os.path.join(WEB, "xploresuite-web.zip")
    for p in (office, web):
        if not os.path.exists(p):
            print(f"size-budget: {p} not built (./build.sh)")
            sys.exit(2)

    report = json.load(open(REPORT, encoding="utf-8")) if os.path.exists(REPORT) else {}
    with zipfile.ZipFile(office) as z:
        names = set(z.namelist())
        # The module's name: the plain file, or only its .br when it ships brotli only.
        wasm = sorted({m.group(1) for n in names if (m := re.fullmatch(r"(pkg/xs_office_bg\.[0-9a-f]{16}\.wasm)(?:\.br)?", n))})
        if len(wasm) != 1:
            failures.append(f"office: expected one content-hashed WASM, found {wasm or 'none'}")
        else:
            w = wasm[0]
            # A large file ships as .br only (bundle-finish --br-only-over); the server restores the
            # plain file and its gzip copy at unpack. Their sizes then come from bundle-finish's report.
            entry = next((e for e in report.get("compressed", []) if e.get("file") == w), {})
            raw = size(z, w) if w in names else entry.get("raw")
            gz = size(z, w + ".gz") if w + ".gz" in names else entry.get("gzServed")
            if raw is None or gz is None:
                failures.append(f"office: {w} ships brotli only, but {REPORT} has no raw/gzServed size for it")
            else:
                measure("office WASM (raw" + (", restored by the server)" if w not in names else ")"), raw, "office_wasm_raw")
                measure("office WASM (gzip" + (", made by the server)" if w + ".gz" not in names else ")"), gz, "office_wasm_gz")
            if w + ".br" in names:
                measure("office WASM (br)", size(z, w + ".br"), "office_wasm_br")
            else:
                failures.append(f"office: no precompressed {w}.br")
        page = z.read("index.html").decode("utf-8")
        graph = re.findall(r'rel="modulepreload" href="\./([^"]+)"', page)
        if not graph:
            failures.append("office: index.html has no modulepreload links")
        total = sum(size(z, g + ".br") if g + ".br" in names else size(z, g) for g in graph)
        measure(f"office page scripts ({len(graph)} modules, brotli)", total, "office_scripts_br")
        measure("office bundle zip", os.path.getsize(office), "office_zip")

    with zipfile.ZipFile(web) as z:
        names = set(z.namelist())
        js = [n for n in names if n.startswith("_next/") and n.endswith(".js")]
        br = {n: size(z, n + ".br") if n + ".br" in names else size(z, n) for n in js}
        missing = [n for n in js if n + ".br" not in names and size(z, n) >= 4096]
        if missing:
            failures.append(f"web: {len(missing)} scripts of 4 KiB or more have no .br copy, e.g. {missing[0]}")
        measure(f"web scripts, all ({len(js)}, brotli)", sum(br.values()), "web_scripts_br_total")
        biggest = max(br, key=br.get) if br else ""
        measure(f"web largest script (brotli) {biggest[-30:]}", br.get(biggest, 0), "web_script_br_max")
        measure("web bundle zip", os.path.getsize(web), "web_zip")

    print("size-budget:")
    print("\n".join(lines))
    if failures:
        print("FAIL:\n  " + "\n  ".join(failures))
        sys.exit(1)
    print("PASS")


if __name__ == "__main__":
    main()
