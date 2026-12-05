#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# XploreSuite: the office editor (office/, browser build) shows no ibisOffice branding outside its About screen.
#
#   tests/ibis-branding-check.sh [--no-cargo]
#
# Checks (each prints PASS/FAIL; exit 1 on any FAIL). "Upstream name" is any "ibis" in any case (and アイビス); the only ones
# allowed are the exact strings of ABOUT (the About credit the licence requires) and PER_FILE_WWW, each with its reason:
#   wasm      every printable run of www/pkg/xs_office_bg.wasm, and its source paths (remapped, no crate folder names).
#             Skipped (and reported) when the wasm is not built.
#   names     the file names under www/pkg, assets, xploresuite, templates and the page's *.js/*.html.
#   www       the whole text (identifiers, strings, comments) of www/*.js, www/*.html, www/office-host.d.ts,
#             www/xploresuite/*.js, www/pkg/*.js.
#   i18n      every line (keys, texts, # comments) of crates/ibis-office-base/i18n/<every language>/*.tsv (compiled into
#             the wasm; the product name is written {app} there, filled in from brand/brand.json).
#   metadata  (cargo, natively; --no-cargo skips it) the ibis-formats unit tests `xploresuite_` save a new .docx, .xlsx and
#             .pptx after an edit and check docProps/app.xml <Application> is the product name; they also check the ODF and XLS writers
#             (source guard). Target dir: build/target-ibis-native (no network at run time).
# Nothing is written outside build/; nothing is deleted.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
IBIS="$ROOT/office"
CARGO=1
[ "${1:-}" = "--no-cargo" ] && CARGO=0
FAILS=0

python3 -I - "$IBIS" <<'PY' || FAILS=$((FAILS+1))
import glob, os, re, sys

ibis = sys.argv[1]
# Any "ibis", in any case, is an upstream name. The shipped engine (wasm, page JS/HTML, file names) carries none except the
# exact strings below, each with its reason. Keep this list explicit and short: a new entry needs the licence to require it.
NAME = re.compile(r"ibis|アイビス", re.I)
ABOUT = [
    ("Powered by ibisOffice", "About screen credit required by ibisOffice's NOTICE (AGPL-3.0 section 7(b))"),
    ("https://github.com/ibisjp/ibis-office", "the credit's link (About screen; Help > Source Code opens brand.json sourceUrl)"),
    ("Copyright (c) ibis inc.", "About screen copyright notice (AGPL-3.0 appropriate legal notices)"),
]
# Per file: the shared XploreSuite bar's "About & licences" dialog (brand/shell/xs-shell.js) credits ibisOffice on purpose.
PER_FILE_WWW = {
    "www/xploresuite/xs-shell.js": [
        ('"name": "ibisOffice"', "component name in the About & licences credits list"),
        ("github.com/ibisjp/ibis-office", "the credit's link text in About & licences"),
    ],
}

def allowed(text, start, end, rules):
    """The match text[start:end] lies inside an occurrence of one of the exact allowed strings."""
    for exact, _why in rules:
        i = text.find(exact, max(0, start - len(exact)))
        while i != -1 and i <= start:
            if i + len(exact) >= end:
                return True
            i = text.find(exact, i + 1)
    return False

ok = True

def report(label, bad):
    global ok
    if bad:
        ok = False
        print(f"FAIL  {label}: {len(bad)} upstream name occurrence(s)")
        for b in bad[:80]:
            print("      " + b)
    else:
        print(f"PASS  {label}")

# ---- wasm
wasm = os.path.join(ibis, "www/pkg/xs_office_bg.wasm")
# Source paths (panic locations, file!()) in the shipped module: tools/build-office-wasm.sh builds the release and fast
# modules with -Zlocation-detail=none and remaps every remaining path to a neutral one (o/m<N>, r, g, t), which is
# allowed. A source location always has a src/ folder (crate/src/file.rs) or names a crate folder (crates/<name>/); a bare
# file name, or a relative mention like shell/i18n.rs inside the embedded i18n comments, is text, not a location.
SOURCE_PATH = re.compile(r"[\w.\-/]*(?:crates/[\w.\-]+/|(?:^|/)src/(?=\w))[\w.\-/]*")
# The prebuilt standard library's own paths (/rustc/<hash>/library/..., and its dependencies built by Rust's CI under
# /cargo/registry/<hash>/: dlmalloc, hashbrown, rustc-demangle) name no crate of ours.
STD_PATH = re.compile(r"^(?:/rustc/[0-9a-f]+/)?library/[a-z_]+/src/|^/rustc/|^/cargo/registry/[0-9a-f]+/")
if os.path.exists(wasm):
    data = open(wasm, "rb").read()
    paths = set()
    for run in re.finditer(rb"[\x20-\x7e]{6,}", data):
        for m in SOURCE_PATH.finditer(run.group().decode("ascii")):
            p = m.group()
            remapped = re.match(r"^(?:o/m\d+|r|g|t)/", p) and "ibis" not in p.lower() and "crates/" not in p
            if not STD_PATH.match(p) and not remapped:
                paths.add(p)
    report("wasm source paths (" + os.path.relpath(wasm, ibis) + ")", sorted(paths))
    bad = []
    # Every printable run (ASCII and UTF-8), of any length: a short one ("ibis", "ibis:") is a name too.
    for run in re.finditer(rb"(?:[\x20-\x7e]|[\xc2-\xf4][\x80-\xbf]{1,3})+", data):
        text = run.group().decode("utf-8", "replace")
        for m in NAME.finditer(text):
            if not allowed(text, m.start(), m.end(), ABOUT):
                a = max(0, m.start() - 50)
                bad.append(repr(text[a:m.end() + 50]))
    report("wasm strings (" + os.path.relpath(wasm, ibis) + ")", sorted(set(bad)))
else:
    print("SKIP  wasm strings: www/pkg/xs_office_bg.wasm not built (tools/build-office-wasm.sh)")

# ---- file names of everything the bundle takes from www/ (tools/package-office.sh: index.html, pkg, assets, xploresuite,
# templates) and the page's own scripts
names = []
for top in ("pkg", "assets", "xploresuite", "templates"):
    for dp, _, fs in os.walk(os.path.join(ibis, "www", top)):
        names += [os.path.relpath(os.path.join(dp, f), ibis) for f in fs]
names += [os.path.relpath(f, ibis) for f in glob.glob(os.path.join(ibis, "www/*.js")) + glob.glob(os.path.join(ibis, "www/*.html"))]
report("shipped file names (www/)", sorted(n for n in names if NAME.search(n)))

# ---- www: the whole text of the page's JS, HTML and the host API's declarations (office-host.d.ts ships beside office-host.js):
# code identifiers, strings and comments alike
files = []
for pat in ("www/*.js", "www/*.html", "www/office-host.d.ts", "www/xploresuite/*.js", "www/pkg/*.js"):
    files += glob.glob(os.path.join(ibis, pat))
bad = []
for f in sorted(set(files)):
    rel = os.path.relpath(f, ibis)
    src = open(f, encoding="utf-8", errors="replace").read()
    for n, line in enumerate(src.splitlines(), 1):
        for m in NAME.finditer(line):
            if not allowed(line, m.start(), m.end(), ABOUT + PER_FILE_WWW.get(rel, [])):
                a = max(0, m.start() - 40)
                bad.append(f"{rel}:{n}: {line[a:m.end() + 40]!r}")
# The crates' own browser helpers (pkg/snippets/<crate>/js/*.js, copied by wasm-bindgen) keep their source comments in www/;
# tools/package-office.sh ships them without comments, so their code and strings are checked here, not their comments.
for f in sorted(glob.glob(os.path.join(ibis, "www/pkg/snippets/**/*.js"), recursive=True)):
    rel = os.path.relpath(f, ibis)
    src = open(f, encoding="utf-8", errors="replace").read()
    src = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group().count("\n"), src, flags=re.S)
    for n, line in enumerate(src.splitlines(), 1):
        line = re.sub(r"(?:^|\s)//.*$", "", line)
        for m in NAME.finditer(line):
            if not allowed(line, m.start(), m.end(), ABOUT):
                bad.append(f"{rel}:{n}: {line.strip()[:100]!r}")
report("www JS/HTML (whole text; snippets without comments)", sorted(set(bad)))

# ---- i18n tables (every language folder): keys and texts (they are compiled into the wasm); # comment lines too
bad = []
for f in sorted(glob.glob(os.path.join(ibis, "crates/ibis-office-base/i18n/*/*.tsv"))):
    for n, line in enumerate(open(f, encoding="utf-8"), 1):
        if NAME.search(line):
            bad.append(f"{os.path.relpath(f, ibis)}:{n}: {line.strip()[:100]}")
report("i18n keys and texts (" + ", ".join(sorted(os.path.basename(d) for d in glob.glob(os.path.join(ibis, "crates/ibis-office-base/i18n/*")))) + ")", bad)
sys.exit(0 if ok else 1)
PY

# The office editor's UI and document fonts (office/asset/ui-fonts, TTF made from brand/fonts by tools/office-ui-fonts.py)
# match brand.json's typefaces and their sources.
if out="$(python3 -I "$ROOT/tools/office-ui-fonts.py" --check 2>&1)"; then
    echo "PASS  office UI fonts: $out"
else
    echo "FAIL  office UI fonts: $out"; FAILS=$((FAILS+1))
fi

if [ "$CARGO" = 1 ]; then
    if command -v cargo >/dev/null; then
        log="$ROOT/build/test-logs/ibis-branding-metadata.log"
        mkdir -p "$(dirname "$log")"
        if ( cd "$IBIS" && CARGO_TARGET_DIR="$ROOT/build/target-ibis-native" CARGO_INCREMENTAL=0 \
                cargo test -p ibis-formats --lib xploresuite_ ) >"$log" 2>&1 && grep -qE '^test result: ok\. [1-9]' "$log"; then
            echo "PASS  saved-file metadata (docx/xlsx/pptx app.xml Application; cargo test -p ibis-formats --lib xploresuite_)"
        else
            echo "FAIL  saved-file metadata: see $log"; FAILS=$((FAILS+1))
        fi
    else
        echo "SKIP  saved-file metadata: cargo not found"
    fi
else
    echo "SKIP  saved-file metadata (--no-cargo)"
fi

if [ "$FAILS" -eq 0 ]; then echo "ibis-branding-check: OK"; else echo "ibis-branding-check: $FAILS check group(s) failed"; fi
[ "$FAILS" -eq 0 ]
