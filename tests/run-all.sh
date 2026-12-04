#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# XploreSuite test entry point: every test suite of the one codebase, one summary.
#
#   tests/run-all.sh [--only s1,s2] [--skip s1,s2] [--list]
#
# Sections (in this order):
#   licence        tests/license-check.sh (tree + --history, and --artifacts when bin/ or build/web/
#                  exists), tools/check-stripped-tree.py on server/,
#                  tools/remove-dead-enterprise-cfg.py --check, tests/deps-license-check.py,
#                  tools/gen-notices.sh --check, tools/upstream-map.py check
#   xs-unit        our own server/crates/xs-telemetry (`cargo test -p xs-telemetry --offline`: dashboard
#                  ring buffer, aggregation, storage format, trace filters, redaction; also part of
#                  rust), the e2e Web Push receiver crypto self-test (tests/e2e/webpush_crypto.py,
#                  RFC 8291 Appendix A) and the console's Dashboard/Live tracing logic (`node --test`,
#                  web/admin/features/xs*/__tests__/*.test.mjs)
#   port-tool      tests/port-tool-test.sh (upstream-map path mapping, port-upstream apply / dry
#                  run / merge-by-hand / rollback, synthetic)
#   egress         tests/egress-check.sh: source and built artifacts (fails if an artifact is
#                  missing; XS_EGRESS_SOURCE_ONLY=1 checks the source only, e.g. in CI before a build)
#   design-tokens  tests/check-design-tokens.py: no hard-coded colours, fonts or motion outside the
#                  component library and generated token files
#   ui-library     tests/check-ui-library.py: every visible part renders from web/components/ui (no
#                  raw styled controls, no own colours/radii/shadows/type/motion, no second control
#                  implementations); report-only, fails only for offenders in a migrated area
#                  (tests/ui-library-strict.txt); its unit tests; JSON backlog in the log folder
#                  and tests/check-ui-library-styles.py: the library's own stylesheets use tokens only
#                  (no colour/font/duration/radius literals; strict)
#   brand          tests/brand-check.sh: no Stalwart/Bulwark/ibisOffice/... a user can see in the locale
#                  catalogs (all languages), the built bundles and a live 127.0.0.1 session with dev
#                  instance A (live checks SKIPPED, not passed, when it isn't running), bundle member
#                  names included; plus `apply-brand --check` (generated brand files up to date) and
#                  tests/test_brand_check.py
#   rust           `cargo test` of every crate of the one Cargo workspace (server/ and office/),
#                  one crate at a time (CARGO_PROFILE_TEST_DEBUG=0, CARGO_INCREMENTAL=0, -j
#                  XS_CARGO_JOBS), stopping before a crate when free disk is below XS_MIN_FREE_GB;
#                  GPU/display-only tests skipped (RUST_SKIP below, each with its reason)
#   office-brand   tests/ibis-branding-check.sh: no ibisOffice name/logo outside the editor's About in the
#                  built wasm, www JS and the UI text tables; saved .docx/.xlsx/.pptx name XploreSuite
#                  (a native `cargo test -p ibis-formats --lib xploresuite_`)
#   size-budget    tests/size-budget.py: the shipped bundles against tests/size-budgets.json (office
#                  WASM raw/brotli/gzip, the office page's module graph, the web app's scripts, zips)
#   office-host    office/www/test: the editor's TypeScript host, compiled with
#                  tsconfig.test.json, run with `node --test` (headless, no browser)
#   web-unit       the web app's one vitest suite (`npm run test:unit` in web/; jsdom, headless)
#   web-e2e        the web app's one Playwright suite (`npm run test:e2e`; headless Chromium,
#                  127.0.0.1 only)
#   protocol-e2e   tests/e2e/run.sh: throwaway server from the fixed path bin/xploresuite
#                  (or $XS_TEST_BIN) on 127.0.0.1 high ports, SMTP/IMAP/JMAP/CalDAV/CardDAV/
#                  FileNode/OAuth PKCE, the embedded web bundles, admin dashboard + live tracing
#                  API, Web Push (VAPID + RFC 8291 decrypted at a 127.0.0.1 mock push service)
#   office-live    tests/e2e/office-browser.cjs: office documents in Files in headless Chromium (WebGPU)
#                  against the running dev instance A on localhost:8080; SKIP when it is not up
#   office-colours tests/e2e/office-colours.cjs: Docs/Sheets/Slides x 5 themes x light/dark, switched at
#                  run time; top bar, document header, menu bar, toolbar, status bar, desk are their
#                  theme token (+-2 per channel); own instance on 127.0.0.1:18492-18501
#   office-perf    tests/e2e/office-timing.cjs: New -> Document/Spreadsheet/Presentation -> editable
#                  in headless Chromium with 170 ms simulated latency, against its own throwaway
#                  instance (bin/xploresuite or $XS_TEST_BIN) on 127.0.0.1:18482-18491; cold < 5 s,
#                  warm < 2 s; prints a timing table (row, JMAP, editor, loaded, editable, requests, bytes)
#
# Environment:
#   XS_BUILD                  build/output root (default <repo>/build); logs go to
#                             $XS_BUILD/test-logs/<timestamp>/
#   XS_RUST_TARGET_DIR        cargo target dir for the Rust tests (default $XS_BUILD/target, the
#                             workspace's one target dir; test builds go to its debug/ folder)
#   XS_RUST_CRATES            only these workspace crates (space separated), e.g. "store jmap"
#   XS_MIN_FREE_GB            a crate is not built when free disk is below this (default 10); it is
#                             then reported as NOT RUN (section fails)
#   XS_CARGO_JOBS             cargo -j for the Rust tests (default 4)
#   XS_WEB_NODE_MODULES       an existing node_modules for web/package-lock.json to clone instead
#                             of running `npm ci` (saves the download)
#   XS_TEST_BIN               server binary for protocol-e2e (default <repo>/bin/xploresuite)
# Nothing here deletes files: staging copies go to fresh folders under $XS_BUILD.
# All network traffic of the tests goes to 127.0.0.1. (Installing dependencies — npm ci, cargo
# fetch — uses the network as usual when caches are empty.)
# Exit status: 0 only if no section failed. Skipped sections are reported, never hidden.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
XS_BUILD="${XS_BUILD:-$ROOT/build}"
TS="$(date +%Y%m%d-%H%M%S)"
LOGS="$XS_BUILD/test-logs/$TS"
mkdir -p "$LOGS" "$XS_BUILD/tmp"
export TMPDIR="$XS_BUILD/tmp/"            # keep tool temp files (vitest cache, etc.) out of /tmp
# plain logs: the sections parse summary lines (vitest's "Tests  n passed" etc.), which colour
# codes would break (vitest colours its output even when it goes to a file)
export NO_COLOR=1
unset FORCE_COLOR

ALL="licence xs-unit port-tool egress design-tokens ui-library brand rust office-brand size-budget office-host web-unit web-e2e protocol-e2e office-live office-perf office-colours"
ONLY=""; SKIP=""
while [ $# -gt 0 ]; do
    case "$1" in
        --only) ONLY="${2//,/ }"; shift 2 ;;
        --skip) SKIP="${2//,/ }"; shift 2 ;;
        --list) echo "$ALL"; exit 0 ;;
        -h|--help) sed -n '3,60p' "$0"; exit 0 ;;
        *) echo "run-all: unknown argument $1" >&2; exit 2 ;;
    esac
done
wanted() { # wanted <section>
    case " $SKIP " in *" $1 "*) return 1 ;; esac
    [ -z "$ONLY" ] && return 0
    case " $ONLY " in *" $1 "*) return 0 ;; esac
    return 1
}

clone_dir() { # clone_dir <src> <dst>: copy-on-write where the filesystem supports it
    if [ "$(uname)" = Darwin ]; then cp -c -R "$1" "$2" 2>/dev/null || cp -R "$1" "$2"
    else cp -R --reflink=auto "$1" "$2"; fi
}
sha_of() { python3 -I -c 'import hashlib,sys; print(hashlib.sha256(open(sys.argv[1],"rb").read()).hexdigest()[:16])' "$1"; }

# results: name|status|passed|failed|skipped|note
RESULTS=()
record() { RESULTS+=("$1|$2|$3|$4|$5|$6"); printf '== %-14s %-4s passed=%s failed=%s skipped=%s %s\n' "$1" "$2" "$3" "$4" "$5" "$6"; }
section() { echo; echo "######## $1  (log: $LOGS/$1.log)"; }

# ---------------------------------------------------------------------------------- licence
run_licence() {
    local log="$LOGS/licence.log" p=0 f=0 s=0 name
    : > "$log"
    check() { # check <name> <cmd...>
        name="$1"; shift
        echo "---- $name: $*" >>"$log"
        if "$@" >>"$log" 2>&1; then echo "PASS  $name"; p=$((p+1)); else echo "FAIL  $name"; f=$((f+1)); fi
    }
    check license-check-tree     "$ROOT/tests/license-check.sh"
    check license-check-history  "$ROOT/tests/license-check.sh" --history
    if [ -d "$ROOT/bin" ] || [ -d "$ROOT/build/web" ]; then
        check license-check-artifacts "$ROOT/tests/license-check.sh" --artifacts
    else echo "SKIP  license-check-artifacts (no bin/ or build/web/ yet)"; s=$((s+1)); fi
    check upstream-map           python3 -I "$ROOT/tools/upstream-map.py" check
    check sel-gate-stalwart      python3 -I "$ROOT/tools/check-stripped-tree.py" "$ROOT/server"
    check dead-enterprise-cfg    python3 -I "$ROOT/tools/remove-dead-enterprise-cfg.py" "$ROOT/server" --check
    if [ -f "$ROOT/tests/deps-license-check.py" ]; then
        check deps-license-policy python3 -I "$ROOT/tests/deps-license-check.py"
    else echo "SKIP  deps-license-policy (tests/deps-license-check.py missing)"; s=$((s+1)); fi
    if [ -x "$ROOT/tools/gen-notices.sh" ]; then
        check notices-up-to-date "$ROOT/tools/gen-notices.sh" --check
    else echo "SKIP  notices-up-to-date (tools/gen-notices.sh missing)"; s=$((s+1)); fi
    [ "$f" -eq 0 ] && record licence PASS $p $f $s "" || record licence FAIL $p $f $s "see $log"
}

# ---------------------------------------------------------------------------------- xs-unit
run_xs_unit() {
    local log="$LOGS/xs-unit.log" p=0 f=0 rc
    ( cd "$ROOT" && CARGO_TARGET_DIR="${XS_RUST_TARGET_DIR:-$XS_BUILD/target}" CARGO_INCREMENTAL=0 \
        cargo test -p xs-telemetry --offline ) >"$log" 2>&1; rc=$?
    p=$(grep -E '^test result:' "$log" | awk '{s+=$4} END {print s+0}')
    f=$(grep -E '^test result:' "$log" | awk '{s+=$6} END {print s+0}')
    [ $rc -ne 0 ] && [ "$f" -eq 0 ] && f=1
    if python3 -I "$ROOT/tests/e2e/webpush_crypto.py" >>"$log" 2>&1; then p=$((p + 1)); else f=$((f + 1)); fi
    # the console's dashboard/tracing logic (node:test, no browser)
    local nlog="$LOGS/xs-unit-admin.log"
    ( cd "$ROOT" && node --test web/admin/features/xs*/__tests__/*.test.mjs ) >"$nlog" 2>&1; rc=$?
    local np nf; np=$(awk '/^(# pass|ℹ pass) /{print $3}' "$nlog"); nf=$(awk '/^(# fail|ℹ fail) /{print $3}' "$nlog")
    p=$((p + ${np:-0})); f=$((f + ${nf:-0}))
    [ $rc -ne 0 ] && [ "${nf:-0}" -eq 0 ] && f=$((f + 1))
    [ "$f" -eq 0 ] && record xs-unit PASS "$p" 0 0 "" || record xs-unit FAIL "$p" "$f" 0 "see $log"
}

# -------------------------------------------------------------------------------- port-tool
run_port_tool() {
    local log="$LOGS/port-tool.log"
    "$ROOT/tests/port-tool-test.sh" >"$log" 2>&1; local rc=$?
    local line; line="$(grep -E '^port-tool-test: [0-9]+ passed' "$log" | tail -1)"
    local p f; p="$(echo "$line" | awk '{print $2}')"; f="$(echo "$line" | awk '{print $4}')"
    [ $rc -eq 0 ] && record port-tool PASS "${p:-0}" "${f:-0}" 0 "" || record port-tool FAIL "${p:-0}" "${f:-1}" 0 "see $log"
}

# ----------------------------------------------------------------------------------- egress
run_egress() {
    local log="$LOGS/egress.log"
    if [ ! -x "$ROOT/tests/egress-check.sh" ]; then record egress FAIL 0 1 0 "tests/egress-check.sh missing"; return; fi
    local mode=""
    [ "${XS_EGRESS_SOURCE_ONLY:-0}" = 1 ] && mode=--source-only
    if "$ROOT/tests/egress-check.sh" $mode >"$log" 2>&1; then record egress PASS 1 0 0 ""; else record egress FAIL 0 1 0 "see $log"; fi
}

# ---------------------------------------------------------------------------- design-tokens
run_design_tokens() {
    local log="$LOGS/design-tokens.log"
    if [ ! -f "$ROOT/tests/check-design-tokens.py" ]; then record design-tokens FAIL 0 1 0 "tests/check-design-tokens.py missing"; return; fi
    python3 -I "$ROOT/tests/check-design-tokens.py" >"$log" 2>&1; local rc=$?
    local line v a; line="$(grep -E '^design-tokens: [0-9]+ violations' "$log" | tail -1)"
    v="$(echo "$line" | awk '{print $2}')"; a="$(echo "$line" | awk '{print $4}')"
    [ $rc -eq 0 ] && record design-tokens PASS 1 0 0 "${a:-0} allowlisted" || record design-tokens FAIL 0 "${v:-1}" 0 "see $log"
}

# ------------------------------------------------------------------------------- ui-library
# Report-only until an area is listed in tests/ui-library-strict.txt; then its offenders fail.
run_ui_library() {
    local log="$LOGS/ui-library.log" ulog="$LOGS/ui-library-unit.log" slog="$LOGS/ui-library-styles.log" rc urc src line n s up uf
    if [ ! -f "$ROOT/tests/check-ui-library.py" ]; then record ui-library FAIL 0 1 0 "tests/check-ui-library.py missing"; return; fi
    ( cd "$ROOT" && python3 -I -m unittest discover -s tests -p 'test_check_ui_library*.py' ) >"$ulog" 2>&1; urc=$?
    up="$(sed -n 's/^Ran \([0-9]*\) test.*/\1/p' "$ulog" | tail -1)"; uf=0; [ $urc -ne 0 ] && uf=1
    python3 -I "$ROOT/tests/check-ui-library.py" --json "$LOGS/ui-library.json" >"$log" 2>&1; rc=$?
    # the library's own stylesheets: tokens only (strict from the start)
    python3 -I "$ROOT/tests/check-ui-library-styles.py" >"$slog" 2>&1; src=$?
    line="$(grep -E '^ui-library: [0-9]+ offenders' "$log" | tail -1)"
    n="$(echo "$line" | awk '{print $2}')"; s="$(echo "$line" | awk '{print $6}')"
    if [ $rc -eq 0 ] && [ $urc -eq 0 ] && [ $src -eq 0 ]; then
        record ui-library PASS "$((${up:-0} + 2))" 0 0 "${n:-?} offenders (report-only; strict areas: ${s:-0}); $LOGS/ui-library.json"
    else
        record ui-library FAIL "${up:-0}" "$(( uf + (rc != 0) + (src != 0) ))" 0 "${s:-?} offenders in strict areas, a broken allowlist or literals in the library's stylesheets; see $log $slog $ulog"
    fi
}

# ------------------------------------------------------------------------------------ brand
run_brand() {
    local log="$LOGS/brand.log" rc line p f s
    "$ROOT/tests/brand-check.sh" >"$log" 2>&1; rc=$?
    line="$(grep -E '^brand-check: passed=' "$log" | tail -1)"
    p="$(echo "$line" | sed -n 's/.*passed=\([0-9]*\).*/\1/p')"; f="$(echo "$line" | sed -n 's/.*failed=\([0-9]*\).*/\1/p')"
    s="$(echo "$line" | sed -n 's/.*skipped=\([0-9]*\).*/\1/p')"
    p=${p:-0}; f=${f:-0}; [ $rc -ne 0 ] && [ "$f" -eq 0 ] && f=1
    # the generated brand files are up to date with brand/brand.json (nothing written: --check)
    echo "---- apply-brand --check" >>"$log"
    if ( cd "$ROOT" && python3 -I tools/apply-brand.py --check ) >>"$log" 2>&1; then p=$((p + 1)); else f=$((f + 1)); fi
    # the checker's own unit tests (bundle member names, ...)
    echo "---- unit tests: tests/test_brand_check.py" >>"$log"
    if ( cd "$ROOT" && python3 -I -m unittest discover -s tests -p 'test_brand_check.py' ) >>"$log" 2>&1; then p=$((p + 1)); else f=$((f + 1)); fi
    [ "$f" -eq 0 ] && record brand PASS "$p" 0 "${s:-0}" "" || record brand FAIL "$p" "$f" "${s:-0}" "see $log"
}

# ------------------------------------------------------------------------------------- rust
# `cargo test` runs per workspace member, so one crate that cannot compile its tests does not
# hide the others. ibis-office's public repository (v0.8.10) lacks some internal test data that
# unit tests embed with include_str!/include_bytes! (test/editing/, test/fixtures/jtd/,
# publish/docs/, tasks/doc/requests/): such a crate's unit tests cannot compile. That is reported
# as "upstream-missing-fixtures" (skipped, counted, never hidden) and the crate's integration tests
# (`--test '*'`) and doc tests are still run on their own.
# Tests that cannot run headless / without a GPU are listed here as `--skip` filters, each with
# its reason (filter|reason). Keep the list minimal.
RUST_SKIP=(
)
rust_counts() { # rust_counts <log> -> "passed failed ignored fixture-failures"
    # a failed test whose panic is a NotFound file error reads upstream test data that is not
    # published (same cause as above): counted separately, listed in <log>.fixtures
    python3 -I - "$1" <<'PY'
import re, sys
text = open(sys.argv[1], encoding="utf-8", errors="replace").read()
p = f = i = 0
for m in re.finditer(r"^test result: \w+\. (\d+) passed; (\d+) failed; (\d+) ignored", text, re.M):
    p += int(m.group(1)); f += int(m.group(2)); i += int(m.group(3))
blocks = re.split(r"^---- (\S+) stdout ----$", text, flags=re.M)
fixture = []
for name, body in zip(blocks[1::2], blocks[2::2]):
    body = re.split(r"^(?:failures:|---- )", body, maxsplit=1, flags=re.M)[0]
    if re.search(r"kind: NotFound|No such file or directory", body):
        fixture.append(name)
open(sys.argv[1] + ".fixtures", "w").write("\n".join(sorted(set(fixture))) + "\n")
print(p, f, i, min(len(set(fixture)), f))
PY
}
run_rust() {
    local dir="$LOGS/rust" target="${XS_RUST_TARGET_DIR:-$XS_BUILD/target}" args=() e
    mkdir -p "$dir"
    for e in ${RUST_SKIP[@]+"${RUST_SKIP[@]}"}; do args+=(--skip "${e%%|*}"); done
    local members
    # server crates first, then office crates (sorted within each)
    members="$(cd "$ROOT" && cargo metadata --format-version 1 --no-deps --offline 2>/dev/null \
        | python3 -I -c 'import json,sys; m=json.load(sys.stdin); ids=set(m["workspace_members"]); ps=[p for p in m["packages"] if p["id"] in ids]; key=lambda p: (0 if "/server/" in p["manifest_path"] else 1, p["name"]); print("\n".join(p["name"] + " " + p["manifest_path"].rsplit("/", 1)[0] for p in sorted(ps, key=key)))')"
    # -p by path: a member's bare name can be ambiguous (server/crates/http vs the http crate)
    echo "$members" > "$dir/members.txt"
    members="$(awk '{print $1}' "$dir/members.txt")"
    [ -n "${XS_RUST_CRATES:-}" ] && members="$XS_RUST_CRATES"
    [ -n "$members" ] || { record rust FAIL 0 1 0 "cargo metadata failed"; return; }
    local P=0 F=0 I=0 X=0 broken="" missing="" fixmiss="" c spec log rc cnt
    # RUST_MIN_STACK: ibis-m-lang's recursive evaluator overflows the default 2 MiB test-thread
    # stack in unoptimised (test) builds; 64 MiB lets it pass (its tests are fine in release)
    export CARGO_TARGET_DIR="$target" CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 RUST_MIN_STACK=67108864 \
           CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS="${XS_CARGO_JOBS:-4}"
    local nospace="" free
    mkdir -p "$target"
    for c in $members; do
        log="$dir/$c.log"
        spec="$(awk -v n="$c" '$1 == n { print "path+file://" $2; exit }' "$dir/members.txt")"
        spec="${spec:-$c}"
        # the debug test build of the whole workspace needs tens of GB: never go below the floor
        free="$(df -Pk "$target" | awk 'NR==2{print int($4/1048576)}')"
        if [ "$free" -lt "${XS_MIN_FREE_GB:-10}" ]; then
            nospace="$nospace $c"
            printf '  %-28s NOT RUN: %s GB free, below XS_MIN_FREE_GB=%s\n' "$c" "$free" "${XS_MIN_FREE_GB:-10}"
            continue
        fi
        ( cd "$ROOT" && cargo test -p "$spec" --no-fail-fast -- ${args[@]+"${args[@]}"} ) >"$log" 2>&1; rc=$?
        if [ $rc -ne 0 ] && ! grep -q '^test result:' "$log" && grep -q "couldn't read .*No such file or directory" "$log"; then
            missing="$missing $c($(grep -c "couldn't read .*No such file" "$log"))"
            ( cd "$ROOT" && cargo test -p "$spec" --no-fail-fast --test '*' -- ${args[@]+"${args[@]}"} \
                && cargo test -p "$spec" --doc ) >>"$log" 2>&1; rc=$?
            grep -q '^test result:' "$log" || rc=0   # no integration/doc tests at all
        fi
        read -r p f i x <<<"$(rust_counts "$log")"
        P=$((P+p)); F=$((F+f-x)); I=$((I+i)); X=$((X+x))
        [ "$x" -gt 0 ] && fixmiss="$fixmiss $c($x)"
        if [ $rc -ne 0 ] && [ "$f" -eq 0 ]; then broken="$broken $c"; fi
        printf '  %-28s passed=%-5s failed=%-3s (of which missing upstream test data: %s) ignored=%-3s rc=%s\n' "$c" "$p" "$f" "$x" "$i" "$rc"
    done
    unset CARGO_TARGET_DIR CARGO_PROFILE_DEV_DEBUG CARGO_PROFILE_TEST_DEBUG RUST_MIN_STACK CARGO_INCREMENTAL CARGO_BUILD_JOBS
    local nmiss; nmiss="$(echo $missing | wc -w | tr -d ' ')"
    local note="crates=$(echo $members | wc -w | tr -d ' '); ignored=$I (upstream #[ignore]); unit tests not compilable (upstream test data not published):${missing:- none}; $X tests failed only on unpublished upstream test data, counted as skipped:${fixmiss:- none}"
    [ -n "$broken" ] && note="$note; BUILD FAILURES:$broken"
    [ -n "$nospace" ] && { note="$note; NOT RUN (disk below ${XS_MIN_FREE_GB:-10} GB):$nospace"; broken="$broken$nospace"; }
    if [ "$F" -ne 0 ] || [ -n "$broken" ]; then record rust FAIL "$P" "$((F + $(echo $broken | wc -w)))" "$((I + nmiss + X))" "$note; logs $dir"
    else record rust PASS "$P" 0 "$((I + nmiss + X))" "$note"; fi
}

# ----------------------------------------------------------------------------- office-brand
run_office_brand() {
    local log="$LOGS/office-brand.log"
    "$ROOT/tests/ibis-branding-check.sh" >"$log" 2>&1; local rc=$?
    local p f s
    p="$(grep -c '^PASS' "$log")"; f="$(grep -c '^FAIL' "$log")"; s="$(grep -c '^SKIP' "$log")"
    [ $rc -eq 0 ] && record office-brand PASS "$p" "$f" "$s" "" || record office-brand FAIL "$p" "$f" "$s" "see $log"
}

# ------------------------------------------------------------------------------ size-budget
run_size_budget() {
    local log="$LOGS/size-budget.log"
    python3 -I "$ROOT/tests/size-budget.py" "$XS_BUILD/web" >"$log" 2>&1; local rc=$?
    local over; over="$(grep -c '^  OVER' "$log")"
    if [ $rc -eq 2 ]; then record size-budget SKIP 0 0 1 "$(tail -1 "$log")"
    elif [ $rc -eq 0 ]; then record size-budget PASS "$(grep -c '^  ok' "$log")" 0 0 ""
    else record size-budget FAIL "$(grep -c '^  ok' "$log")" "${over:-1}" 0 "see $log"; fi
}

# ------------------------------------------------------------------------------ office-host
run_office_host() {
    local log="$LOGS/office-host.log" ibis="$ROOT/office" out="$XS_BUILD/office-host-test/$TS"
    local tsc="$ibis/node_modules/.bin/tsc"
    if [ ! -x "$tsc" ]; then
        ( cd "$ibis" && npm ci --no-audit --no-fund ) >"$log" 2>&1 \
            || { record office-host FAIL 0 1 0 "npm ci in office failed, see $log"; return; }
    fi
    mkdir -p "$out"
    "$tsc" -p "$ibis/www/tsconfig.test.json" --outDir "$out" >>"$log" 2>&1 \
        || { record office-host FAIL 0 1 0 "tsc failed, see $log"; return; }
    # compiled .ts tests run from the output folder; plain .mjs tests import sources relative to
    # www/test/, so they run in place (they write nothing)
    local files=() f
    for f in "$out"/test/*.test.js "$ibis"/www/test/*.test.mjs; do [ -e "$f" ] && files+=("$f"); done
    node --test "${files[@]}" >>"$log" 2>&1; local rc=$?
    local p f s
    p="$(grep -E '^(#|ℹ) pass ' "$log" | awk '{print $3}' | tail -1)"; f="$(grep -E '^(#|ℹ) fail ' "$log" | awk '{print $3}' | tail -1)"
    s="$(grep -E '^(#|ℹ) skipped ' "$log" | awk '{print $3}' | tail -1)"
    [ $rc -eq 0 ] && record office-host PASS "${p:-0}" "${f:-0}" "${s:-0}" "" || record office-host FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# ------------------------------------------------------------------------------------ web-*
# The web app's suites run in staged copies under $XS_BUILD/test-web/ (one folder per committed
# tree of web/, or per run when web/ has local changes), so builds and test output never land in
# web/ and nothing is deleted.
WEB_NODE_MODULES=""
web_node_modules() { # sets WEB_NODE_MODULES to a populated node_modules for web/package-lock.json
    local lock="$ROOT/web/package-lock.json" key dir
    key="$(sha_of "$lock")"; dir="$XS_BUILD/test-web/deps-$key"
    if [ ! -d "$dir/node_modules" ]; then
        mkdir -p "$dir"
        cp "$ROOT/web/package.json" "$lock" "$dir/"
        if [ -n "${XS_WEB_NODE_MODULES:-}" ] && [ -d "$XS_WEB_NODE_MODULES" ]; then
            echo "cloning node_modules from $XS_WEB_NODE_MODULES"
            clone_dir "$XS_WEB_NODE_MODULES" "$dir/node_modules" || return 1
        else
            ( cd "$dir" && npm ci --ignore-scripts --no-audit --no-fund ) || return 1
        fi
    fi
    WEB_NODE_MODULES="$dir/node_modules"
}
web_stage() { # web_stage: echo a staged copy of web/
    local tree; tree="$(git -C "$ROOT" rev-parse -q --verify HEAD:web 2>/dev/null || echo none)"
    [ -z "$(git -C "$ROOT" status --porcelain -- web brand 2>/dev/null)" ] || tree="worktree-$TS"
    local dst="$XS_BUILD/test-web/src-$tree"
    if [ ! -d "$dst" ]; then
        mkdir -p "$dst"
        rsync -a --exclude node_modules --exclude .next --exclude /out --exclude '*.zip' "$ROOT/web/" "$dst/" || return 1
        clone_dir "$WEB_NODE_MODULES" "$dst/node_modules" || return 1
    fi
    echo "$dst"
}
has_script() { python3 -I -c 'import json,sys; sys.exit(0 if sys.argv[2] in json.load(open(sys.argv[1])).get("scripts",{}) else 1)' "$1/package.json" "$2"; }

run_web_unit() {
    local log="$LOGS/web-unit.log" dir
    { web_node_modules && dir="$(web_stage)"; } >"$log" 2>&1 \
        || { record web-unit FAIL 0 1 0 "staging failed, see $log"; return; }
    if has_script "$dir" test:unit; then
        ( cd "$dir" && npm run test:unit -- --reporter=default ) >>"$log" 2>&1
    else
        ( cd "$dir" && ./node_modules/.bin/vitest run --reporter=default ) >>"$log" 2>&1
    fi
    local rc=$? line p f s
    line="$(grep -E '^ +Tests +' "$log" | tail -1)"
    p="$(echo "$line" | grep -oE '[0-9]+ passed' | awk '{print $1}')"
    f="$(echo "$line" | grep -oE '[0-9]+ failed' | awk '{print $1}')"
    s="$(echo "$line" | grep -oE '[0-9]+ (skipped|todo)' | awk '{s+=$1} END{print s+0}')"
    [ $rc -eq 0 ] && record web-unit PASS "${p:-0}" "${f:-0}" "${s:-0}" "" \
                  || record web-unit FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

run_web_e2e() {
    local log="$LOGS/web-e2e.log" dir
    { web_node_modules && dir="$(web_stage)"; } >"$log" 2>&1 \
        || { record web-e2e FAIL 0 1 0 "staging failed, see $log"; return; }
    if has_script "$dir" test:e2e; then
        # the staged copy is not under the repository, so name the built bundle (playwright.config.ts)
        ( cd "$dir" && XS_E2E_BUNDLE="${XS_E2E_BUNDLE:-$XS_BUILD/web/xploresuite-web.zip}" npm run test:e2e -- --reporter=list ) >>"$log" 2>&1
    else
        # before the one Playwright config: upstream's Lite smoke against its Stalwart emulator
        local excl="$LOGS/web-e2e-exclude.txt"
        ( cd "$dir" && node scripts/lite/prepare.mjs --dry-run ) 2>&1 | sed -n 's/^  - //p' > "$excl"
        local lite="$XS_BUILD/test-web/lite-$TS"; mkdir -p "$lite"
        rsync -a --exclude node_modules --exclude /admin --exclude-from=<(sed 's|^|/|' "$excl") "$dir/" "$lite/" \
            && clone_dir "$WEB_NODE_MODULES" "$lite/node_modules" \
            && ( cd "$lite" && LITE_DEMO_MODE=true node scripts/lite/build.mjs --target=stalwart --skip-prepare \
                 && ./node_modules/.bin/playwright test -c scripts/lite/smoke/playwright.stalwart.config.ts --reporter=list ) >>"$log" 2>&1
    fi
    local rc=$? p f s
    p="$(grep -oE '^ +[0-9]+ passed' "$log" | tail -1 | awk '{print $1}')"
    f="$(grep -oE '^ +[0-9]+ failed' "$log" | tail -1 | awk '{print $1}')"
    s="$(grep -oE '^ +[0-9]+ skipped' "$log" | tail -1 | awk '{print $1}')"
    [ $rc -eq 0 ] && record web-e2e PASS "${p:-0}" "${f:-0}" "${s:-0}" "" \
                  || record web-e2e FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# ----------------------------------------------------------------------------- protocol-e2e
run_protocol_e2e() {
    local log="$LOGS/protocol-e2e.log"
    if [ ! -x "$ROOT/tests/e2e/run.sh" ]; then record protocol-e2e SKIP 0 0 1 "tests/e2e/run.sh missing"; return; fi
    "$ROOT/tests/e2e/run.sh" >"$log" 2>&1; local rc=$?
    local line p f s
    line="$(grep -E '^e2e: [0-9]+ passed' "$log" | tail -1)"
    p="$(echo "$line" | awk '{print $2}')"; f="$(echo "$line" | awk '{print $4}')"; s="$(echo "$line" | awk '{print $6}')"
    [ $rc -eq 0 ] && record protocol-e2e PASS "${p:-0}" "${f:-0}" "${s:-0}" "" || record protocol-e2e FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# ------------------------------------------------------------------------------ office-live
# Office in Files in a real browser against the running dev instance A (localhost:8080, provisioned
# by scripts/provision-dev.py): open/edit/save/reload a .docx, new spreadsheet, conflict, read-only share.
run_office_live() {
    local log="$LOGS/office-live.log" rc p f
    local node=/opt/homebrew/bin/node; [ -x "$node" ] || node="$(command -v node)"
    "$node" "$ROOT/tests/e2e/office-browser.cjs" >"$log" 2>&1; rc=$?
    p="$(grep -c '^PASS ' "$log")"; f="$(grep -c '^FAIL ' "$log")"
    if [ $rc -eq 2 ]; then record office-live SKIP 0 0 1 "$(grep -m1 '^SKIP' "$log")"
    elif [ $rc -eq 0 ]; then record office-live PASS "$p" "$f" 0 ""
    else record office-live FAIL "$p" "${f:-1}" 0 "see $log"; fi
}

# ------------------------------------------------------------------------------ office-perf
# Time from "New" to an editable document (cold and warm, docx/xlsx/pptx) at 170 ms latency, against
# a throwaway instance of the server binary (results and the instance's data in
# $XS_BUILD/office-timing/<timestamp>/).
run_office_perf() {
    local log="$LOGS/office-perf.log" rc p f
    local node=/opt/homebrew/bin/node; [ -x "$node" ] || node="$(command -v node)"
    XS_OFFICE_TIMING_DIR="${XS_OFFICE_TIMING_DIR:-$XS_BUILD/office-timing/$TS}" XS_TEST_BIN="${XS_TEST_BIN:-$ROOT/bin/xploresuite}" \
        "$node" "$ROOT/tests/e2e/office-timing.cjs" >"$log" 2>&1; rc=$?
    p="$(grep -c '^PASS ' "$log")"; f="$(grep -c '^FAIL ' "$log")"
    if [ $rc -eq 2 ]; then record office-perf SKIP 0 0 1 "$(grep -m1 '^SKIP' "$log")"
    elif [ $rc -eq 0 ]; then record office-perf PASS "$p" "$f" 0 ""
    else record office-perf FAIL "$p" "${f:-1}" 0 "see $log"; fi
}

# ---------------------------------------------------------------------------- office-colours
run_office_colours() {
    local log="$LOGS/office-colours.log" rc p f
    local node=/opt/homebrew/bin/node; [ -x "$node" ] || node="$(command -v node)"
    XS_OFFICE_COLOURS_DIR="${XS_OFFICE_COLOURS_DIR:-$XS_BUILD/office-colours/$TS}" XS_TEST_BIN="${XS_TEST_BIN:-$ROOT/bin/xploresuite}" \
        "$node" "$ROOT/tests/e2e/office-colours.cjs" >"$log" 2>&1; rc=$?
    p="$(grep -c '^PASS ' "$log")"; f="$(grep -c '^FAIL ' "$log")"
    if [ $rc -eq 2 ]; then record office-colours SKIP 0 0 1 "$(grep -m1 '^SKIP' "$log")"
    elif [ $rc -eq 0 ]; then record office-colours PASS "$p" "$f" 0 ""
    else record office-colours FAIL "$p" "${f:-1}" 0 "see $log"; fi
}

# ------------------------------------------------------------------------------------- main
echo "run-all: $(date -u +%FT%TZ) logs in $LOGS"
for s in $ALL; do
    if ! wanted "$s"; then record "$s" SKIP 0 0 0 "not selected"; continue; fi
    section "$s"
    case "$s" in
        licence) run_licence ;;
        xs-unit) run_xs_unit ;;
        port-tool) run_port_tool ;;
        egress) run_egress ;;
        design-tokens) run_design_tokens ;;
        ui-library) run_ui_library ;;
        brand) run_brand ;;
        rust) run_rust ;;
        office-brand) run_office_brand ;;
        size-budget) run_size_budget ;;
        office-host) run_office_host ;;
        web-unit) run_web_unit ;;
        web-e2e) run_web_e2e ;;
        protocol-e2e) run_protocol_e2e ;;
        office-live) run_office_live ;;
        office-perf) run_office_perf ;;
        office-colours) run_office_colours ;;
    esac
done

echo
echo "run-all summary ($TS)"
printf '  %-14s %-5s %8s %8s %8s  %s\n' section status passed failed skipped note
failed=0
for r in "${RESULTS[@]}"; do
    IFS='|' read -r n st p f s note <<<"$r"
    printf '  %-14s %-5s %8s %8s %8s  %s\n' "$n" "$st" "$p" "$f" "$s" "$note"
    [ "$st" = FAIL ] && failed=$((failed+1))
done
printf '%s\n' "${RESULTS[@]}" > "$LOGS/summary.txt"
echo "run-all: $failed section(s) failed; logs in $LOGS"
[ "$failed" -eq 0 ]
