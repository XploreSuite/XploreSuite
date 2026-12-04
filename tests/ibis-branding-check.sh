#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# XploreSuite: the office editor (office/, browser build) shows no ibisOffice branding outside its About screen.
#
#   tests/ibis-branding-check.sh [--no-cargo]
#
# Checks (each prints PASS/FAIL; exit 1 on any FAIL):
#   wasm      every printable string of www/pkg/xs_office_bg.wasm that names ibisOffice (ibisOffice, ibis office, ibisjp,
#             ibis inc, アイビス) matches ALLOW_WASM below. Skipped (and reported) when the wasm is not built.
#   www       the string literals and HTML text of www/*.js, www/*.html, www/xploresuite/*.js, www/pkg/*.js: the same, against
#             ALLOW_WWW (comments are not shown to anyone and are not checked).
#   i18n      the texts (not the keys, not the # comment lines) of crates/ibis-office-base/i18n/<every language>/*.tsv: no
#             "ibis" at all (the product name is written {app} there, filled in from brand/brand.json).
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
NAME = re.compile(r"ibis\s?office|ibisjp|ibis inc|アイビス", re.I)

# ---- Allow-lists. Each entry: (regex the text AROUND the match must contain at the match, why it may stay).
# Keep this explicit: a new entry needs a reason a user never sees it, or the licence requires it.
ABOUT = [
    (r"Powered by ibisOffice", "About screen credit required by ibisOffice's NOTICE (AGPL-3.0 section 7(b))"),
    (r"https://github\.com/ibisjp/ibis-office(?!/)", "the credit's link (About screen only; Help > Source Code opens brand.json sourceUrl)"),
    (r"Copyright \(c\) ibis inc\.", "About screen copyright notice (AGPL-3.0 appropriate legal notices)"),
]
INTERNAL_WASM = [
    (r"https://ibisoffice\.jp/ns/office/\d+", "XML namespace URI written inside files (an identifier, never displayed)"),
    (r"https://ibis\.ne\.jp/ibisoffice/queries", "XML namespace URI of saved queries (identifier)"),
    (r"ibisOffice(?=(?:autocorrect|backup-save-config|autorecover-config|error-check|docx-backup|recent-files|ChartTemplates|AutoRecover|fonts|settings|app)\b)", "app-data folder name (desktop file system; the browser keeps settings in localStorage)"),
    (r"ibisOffice\.(?!app\b|exe\b)", "localStorage key prefix ibisOffice.<key> (internal; the host API and saved settings depend on it)"),
    (r"ibis[Oo]ffice-(?:export|html|clips|test-user-data|instance|html-job|export-png|export-gif)", "temporary folder / thread names (desktop)"),
    (r"ibisOffice(?:Updater)?(?:\.exe|\.app)", "desktop executables the updater and the CLI look for (not compiled into a user-visible text)"),
    (r"ibisOffice-\{?version|ibisOffice-\d|\.ibisOffice-", "desktop release asset names of the updater"),
    (r"ibisOffice timing:|ibisOffice: ", "developer log lines (stderr/console)"),
    (r"https://github\.com/ibisjp/ibis-office/(?:releases|issues)|raw\.githubusercontent\.com/ibisjp/ibis-office", "desktop updater, font and resource lists (not reachable in the browser build: ?fd=1 only)"),
    (r"--mcp|ibisOffice --", "command-line help of the desktop/MCP binary"),
    (r"ibisoffice\b(?!\.)", "lower-case ids: postMessage source 'ibisoffice', the desktop app id"),
    (r"IbisOffice\w*", "JS/wasm-bindgen identifiers (window.IbisOffice, IbisOfficeOptions)"),
    (r"ibisOffice(?:Options|Handle|Host)\w*", "JS identifiers of the host API"),
    (r"ibisOffice(?=[A-Z_])", "an identifier glued to the next word"),
    (r'"ibisOffice"\s*,\s*"version"|name.{0,4}ibisOffice.{0,4}version', "MCP/doc-service server info (desktop CLI only)"),
    (r"by ibisOffice-Docx/target|Written by ibisOffice for the glyphs", "provenance comments of embedded data tables (never displayed)"),
    (r"ibisOffice\.(?:app|exe)", "desktop executable names"),
    (r"ibisOffice_svg_logo_for_light|ibisOffice_logo|ibisOffice_icon", "ids/file names inside an embedded (unused in the browser) logo asset"),
    (r"ibisOffice(?= is running| did not| quit| must keep| program)", "desktop single-instance / updater / doc-service messages"),
    (r"ibisOffice Updater", "Windows version resource of the updater (desktop)"),
]
# Per file: the shared XploreSuite bar's "About & licences" dialog (brand/shell/xs-shell.js) credits ibisOffice on purpose.
PER_FILE_WWW = {
    "www/xploresuite/xs-shell.js": [
        (r'"ibisOffice"', "component name in the About & licences credits list"),
        (r"github\.com/ibisjp/ibis-office", "the credit's link in About & licences"),
    ],
}
INTERNAL_WWW = [
    (r"IbisOffice\w*|ibisOffice\w+|ibisoffice[-\w]*", "JS identifiers (window.ibisOffice* functions the wasm calls, IbisOffice* types)"),
    (r"ibisOffice\.", "localStorage key prefix"),
    (r"\$\{IBISOFFICE_[A-Z_]+\}", "a JS constant interpolated into a template literal (the reader sees its value, a protocol number)"),
]

def allowed(text, start, end, rules):
    for rx, _why in rules:
        for m in re.finditer(rx, text):
            if m.start() <= start and end <= m.end():
                return True
            # an allow pattern that ends right before the match still covers lookahead-style rules
            if m.start() == start or (m.end() == start and rx.startswith("(?<=")):
                return True
    return False

ok = True

def report(label, bad):
    global ok
    if bad:
        ok = False
        print(f"FAIL  {label}: {len(bad)} user-visible ibisOffice occurrence(s)")
        for b in bad[:60]:
            print("      " + b)
    else:
        print(f"PASS  {label}")

# ---- wasm
wasm = os.path.join(ibis, "www/pkg/xs_office_bg.wasm")
# Source paths (panic locations, file!()) in the shipped module: tools/build-office-wasm.sh builds the release and fast
# modules with -Zlocation-detail=none and remaps every remaining path to a neutral one (o/m<N>, r, g, t), which is
# allowed. Paths of the prebuilt standard library (/rustc/<hash>/library/...) name no crate of ours and are allowed too.
# A source location always has a src/ folder (crate/src/file.rs) or names a crate folder (crates/<name>/); a bare file
# name, or a relative mention like shell/i18n.rs inside the embedded i18n comments, is text, not a location.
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
            # A remapped path (o/m<N>/..., r/<crate>-<version>/..., g/..., t/...) names no folder of ours; anything
            # else that looks like a source path (a crate folder, an absolute or home path, office/...) fails.
            remapped = re.match(r"^(?:o/m\d+|r|g|t)/", p) and "ibis" not in p.lower() and "crates/" not in p
            if not STD_PATH.match(p) and not remapped:
                paths.add(p)
    report("wasm source paths (" + os.path.relpath(wasm, ibis) + ")", sorted(paths))
    # The names a browser sees: no upstream crate names in pkg/ (xs_office.js, xs_office_bg.wasm, snippets/<name>-<hash>/).
    pkg_names = [os.path.relpath(os.path.join(dp, f), ibis) for dp, _, fs in os.walk(os.path.join(ibis, "www/pkg")) for f in fs]
    report("pkg file names", sorted(n for n in pkg_names if "ibis" in n.lower()))
    bad = []
    for run in re.finditer(rb"(?:[\x20-\x7e]|[\xc2-\xf4][\x80-\xbf]{1,3}){4,}", data):
        text = run.group().decode("utf-8", "replace")
        for m in NAME.finditer(text):
            if not allowed(text, m.start(), m.end(), ABOUT + INTERNAL_WASM):
                a = max(0, m.start() - 50)
                bad.append(repr(text[a:m.end() + 50]))
    report("wasm strings (" + os.path.relpath(wasm, ibis) + ")", sorted(set(bad)))
else:
    print("SKIP  wasm strings: www/pkg/xs_office_bg.wasm not built (tools/build-office-wasm.sh)")

# ---- www
files = []
for pat in ("www/*.js", "www/*.html", "www/xploresuite/*.js", "www/pkg/*.js"):
    files += glob.glob(os.path.join(ibis, pat))
bad = []
for f in sorted(files):
    src = open(f, encoding="utf-8", errors="replace").read()
    if f.endswith(".html"):
        src = re.sub(r"<!--.*?-->", " ", src, flags=re.S)
        chunks = [src]
    else:
        # string literals only (comments and code identifiers are not shown); naive but conservative
        src = re.sub(r"/\*.*?\*/", " ", src, flags=re.S)
        src = re.sub(r"(?m)^\s*//.*$", " ", src)
        chunks = [m.group(0) for m in re.finditer(r"'(?:[^'\\\n]|\\.)*'|\"(?:[^\"\\\n]|\\.)*\"|`(?:[^`\\]|\\.)*`", src)]
    for c in chunks:
        for m in NAME.finditer(c):
            if not allowed(c, m.start(), m.end(), ABOUT + INTERNAL_WWW + PER_FILE_WWW.get(os.path.relpath(f, ibis), [])):
                a = max(0, m.start() - 40)
                bad.append(f"{os.path.relpath(f, ibis)}: {c[a:m.end() + 40]!r}")
report("www JS/HTML strings", sorted(set(bad)))

# ---- i18n tables (every language folder ibis ships)
bad = []
for f in sorted(glob.glob(os.path.join(ibis, "crates/ibis-office-base/i18n/*/*.tsv"))):
    for n, line in enumerate(open(f, encoding="utf-8"), 1):
        if line.startswith("#") or "\t" not in line:
            continue
        value = line.split("\t", 1)[1]
        if re.search(r"ibis|アイビス", value, re.I):
            bad.append(f"{os.path.relpath(f, ibis)}:{n}: {value.strip()[:100]}")
report("i18n texts (" + ", ".join(sorted(os.path.basename(d) for d in glob.glob(os.path.join(ibis, "crates/ibis-office-base/i18n/*")))) + ")", bad)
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
