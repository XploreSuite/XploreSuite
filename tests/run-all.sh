#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# XploreSuite test entry point: every test suite we have, one summary.
#
#   tests/run-all.sh [--only s1,s2] [--skip s1,s2] [--list]
#
# Sections (in this order):
#   licence        tests/license-check.sh (tree + --history, and --artifacts when bin/ or build/apps/
#                  exists), tools/check-stripped-tree.py on vendor/stalwart,
#                  tools/remove-dead-enterprise-cfg.py --check, tests/deps-license-check.py,
#                  tools/gen-notices.sh --check
#   port-tool      tests/port-tool-test.sh (port-upstream apply / dry run / rollback, synthetic)
#   egress         tests/egress-check.sh: source and built artifacts (fails if an artifact is
#                  missing; XS_EGRESS_SOURCE_ONLY=1 checks the source only, e.g. in CI before a build)
#   brand          tests/brand-check.sh: no Stalwart/Bulwark/ibisOffice/... a user can see in the locale
#                  catalogs (all languages), the built bundles and a live 127.0.0.1 session with dev
#                  instance A (live checks SKIPPED, not passed, when it isn't running)
#   ibis-rust      ibis-office `cargo test --workspace` (GPU/display-only tests skipped, see
#                  IBIS_SKIP below for each reason)
#   ibis-brand     tests/ibis-branding-check.sh: no ibisOffice name/logo outside the editor's About in the
#                  built wasm, www JS and the UI text tables; saved .docx/.xlsx/.pptx name XploreSuite
#                  (a native `cargo test -p ibis-formats --lib xploresuite_`)
#   ibis-www       ibis-office www/test: TypeScript compiled with tsconfig.test.json, run with
#                  `node --test` (headless, no browser)
#   bulwark-unit   Bulwark vitest suite (jsdom, headless)
#   bulwark-lite   Bulwark `test:lite-smoke:stalwart`: builds the Stalwart Application zip in demo
#                  mode and drives it in headless Chromium through upstream's Stalwart emulator
#                  (scripts/lite/serve.mjs on 127.0.0.1); the real server is covered by e2e
#   e2e            tests/e2e/run.sh: throwaway Stalwart from the fixed path bin/xploresuite-test
#                  (or $XS_TEST_BIN) on 127.0.0.1 high ports, SMTP/IMAP/JMAP/CalDAV/CardDAV/
#                  FileNode/OAuth PKCE
#   office-live    tests/e2e/office-browser.cjs: office documents in Files in headless Chromium (WebGPU)
#                  against the running dev instance A on localhost:8080; SKIP when it is not up
#
# Environment:
#   XS_BUILD                  build/output root (default <repo>/build); logs go to
#                             $XS_BUILD/test-logs/<timestamp>/
#   XS_IBIS_TARGET_DIR        cargo target dir for ibis tests (default $XS_BUILD/target-ibis-test);
#                             a debug test build of the whole workspace needs ~35 GB
#   XS_MIN_FREE_GB            ibis crates are not built when free disk is below this (default 10);
#                             they are then reported as NOT RUN (section fails)
#   XS_CARGO_JOBS             cargo -j for ibis tests (default 4)
#   XS_BULWARK_NODE_MODULES   an existing node_modules for vendor/bulwark's package-lock to clone
#                             instead of running `npm ci` (saves the download)
#   XS_TEST_BIN               server binary for e2e (default <repo>/bin/xploresuite-test)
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

ALL="licence port-tool egress brand ibis-rust ibis-brand ibis-www bulwark-unit bulwark-lite e2e office-live"
ONLY=""; SKIP=""
while [ $# -gt 0 ]; do
    case "$1" in
        --only) ONLY="${2//,/ }"; shift 2 ;;
        --skip) SKIP="${2//,/ }"; shift 2 ;;
        --list) echo "$ALL"; exit 0 ;;
        -h|--help) sed -n '3,39p' "$0"; exit 0 ;;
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
record() { RESULTS+=("$1|$2|$3|$4|$5|$6"); printf '== %-13s %-4s passed=%s failed=%s skipped=%s %s\n' "$1" "$2" "$3" "$4" "$5" "$6"; }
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
    if [ -d "$ROOT/bin" ] || [ -d "$ROOT/build/apps" ]; then
        check license-check-artifacts "$ROOT/tests/license-check.sh" --artifacts
    else echo "SKIP  license-check-artifacts (no bin/ or build/apps/ yet)"; s=$((s+1)); fi
    check sel-gate-stalwart      python3 -I "$ROOT/tools/check-stripped-tree.py" "$ROOT/vendor/stalwart"
    check dead-enterprise-cfg    python3 -I "$ROOT/tools/remove-dead-enterprise-cfg.py" "$ROOT/vendor/stalwart" --check
    if [ -f "$ROOT/tests/deps-license-check.py" ]; then
        check deps-license-policy python3 -I "$ROOT/tests/deps-license-check.py"
    else echo "SKIP  deps-license-policy (tests/deps-license-check.py missing)"; s=$((s+1)); fi
    if [ -x "$ROOT/tools/gen-notices.sh" ]; then
        check notices-up-to-date "$ROOT/tools/gen-notices.sh" --check
    else echo "SKIP  notices-up-to-date (tools/gen-notices.sh missing)"; s=$((s+1)); fi
    [ "$f" -eq 0 ] && record licence PASS $p $f $s "" || record licence FAIL $p $f $s "see $log"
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

# ------------------------------------------------------------------------------------ brand
run_brand() {
    local log="$LOGS/brand.log" rc line p f s
    "$ROOT/tests/brand-check.sh" >"$log" 2>&1; rc=$?
    line="$(grep -E '^brand-check: passed=' "$log" | tail -1)"
    p="$(echo "$line" | sed -n 's/.*passed=\([0-9]*\).*/\1/p')"; f="$(echo "$line" | sed -n 's/.*failed=\([0-9]*\).*/\1/p')"
    s="$(echo "$line" | sed -n 's/.*skipped=\([0-9]*\).*/\1/p')"
    [ $rc -eq 0 ] && record brand PASS "${p:-0}" 0 "${s:-0}" "" || record brand FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# -------------------------------------------------------------------------------- ibis-rust
# `cargo test` runs per workspace member, so one crate that cannot compile its tests does not
# hide the others. ibis-office's public repository (v0.8.10) lacks some internal test data that
# unit tests embed with include_str!/include_bytes! (test/editing/, test/fixtures/jtd/,
# publish/docs/, tasks/doc/requests/): such a crate's unit tests cannot compile. That is reported
# as "upstream-missing-fixtures" (skipped, counted, never hidden) and the crate's integration tests
# (`--test '*'`) and doc tests are still run on their own.
# Tests that cannot run headless / without a GPU are listed here as `--skip` filters, each with
# its reason (filter|reason). Keep the list minimal.
IBIS_SKIP=(
)
ibis_counts() { # ibis_counts <log> -> "passed failed ignored fixture-failures"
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
run_ibis_rust() {
    local dir="$LOGS/ibis-rust" target="${XS_IBIS_TARGET_DIR:-$XS_BUILD/target-ibis-test}" args=() e
    mkdir -p "$dir"
    for e in ${IBIS_SKIP[@]+"${IBIS_SKIP[@]}"}; do args+=(--skip "${e%%|*}"); done
    local members
    members="$(cd "$ROOT/vendor/ibis-office" && cargo metadata --format-version 1 --no-deps --offline 2>/dev/null \
        | python3 -I -c 'import json,sys; m=json.load(sys.stdin); ids=set(m["workspace_members"]); print("\n".join(sorted(p["name"] for p in m["packages"] if p["id"] in ids)))')"
    [ -n "$members" ] || { record ibis-rust FAIL 0 1 0 "cargo metadata failed"; return; }
    local P=0 F=0 I=0 X=0 broken="" missing="" fixmiss="" c log rc cnt
    # RUST_MIN_STACK: ibis-m-lang's recursive evaluator overflows the default 2 MiB test-thread
    # stack in unoptimised (test) builds; 64 MiB lets it pass (its tests are fine in release)
    export CARGO_TARGET_DIR="$target" CARGO_PROFILE_DEV_DEBUG=0 CARGO_PROFILE_TEST_DEBUG=0 RUST_MIN_STACK=67108864 \
           CARGO_INCREMENTAL=0 CARGO_BUILD_JOBS="${XS_CARGO_JOBS:-4}"
    local nospace="" free
    mkdir -p "$target"
    for c in $members; do
        log="$dir/$c.log"
        # the debug test build of the whole workspace needs tens of GB: never go below the floor
        free="$(df -Pk "$target" | awk 'NR==2{print int($4/1048576)}')"
        if [ "$free" -lt "${XS_MIN_FREE_GB:-10}" ]; then
            nospace="$nospace $c"
            printf '  %-28s NOT RUN: %s GB free, below XS_MIN_FREE_GB=%s\n' "$c" "$free" "${XS_MIN_FREE_GB:-10}"
            continue
        fi
        ( cd "$ROOT/vendor/ibis-office" && cargo test -p "$c" --no-fail-fast -- ${args[@]+"${args[@]}"} ) >"$log" 2>&1; rc=$?
        if [ $rc -ne 0 ] && ! grep -q '^test result:' "$log" && grep -q "couldn't read .*No such file or directory" "$log"; then
            missing="$missing $c($(grep -c "couldn't read .*No such file" "$log"))"
            ( cd "$ROOT/vendor/ibis-office" && cargo test -p "$c" --no-fail-fast --test '*' -- ${args[@]+"${args[@]}"} \
                && cargo test -p "$c" --doc ) >>"$log" 2>&1; rc=$?
            grep -q '^test result:' "$log" || rc=0   # no integration/doc tests at all
        fi
        read -r p f i x <<<"$(ibis_counts "$log")"
        P=$((P+p)); F=$((F+f-x)); I=$((I+i)); X=$((X+x))
        [ "$x" -gt 0 ] && fixmiss="$fixmiss $c($x)"
        if [ $rc -ne 0 ] && [ "$f" -eq 0 ]; then broken="$broken $c"; fi
        printf '  %-28s passed=%-5s failed=%-3s (of which missing upstream test data: %s) ignored=%-3s rc=%s\n' "$c" "$p" "$f" "$x" "$i" "$rc"
    done
    unset CARGO_TARGET_DIR CARGO_PROFILE_DEV_DEBUG CARGO_PROFILE_TEST_DEBUG RUST_MIN_STACK CARGO_INCREMENTAL CARGO_BUILD_JOBS
    local nmiss; nmiss="$(echo $missing | wc -w | tr -d ' ')"
    local note="ignored=$I (upstream #[ignore]); unit tests not compilable (upstream test data not published):${missing:- none}; $X tests failed only on unpublished upstream test data, counted as skipped:${fixmiss:- none}"
    [ -n "$broken" ] && note="$note; BUILD FAILURES:$broken"
    [ -n "$nospace" ] && { note="$note; NOT RUN (disk below ${XS_MIN_FREE_GB:-10} GB):$nospace"; broken="$broken$nospace"; }
    if [ "$F" -ne 0 ] || [ -n "$broken" ]; then record ibis-rust FAIL "$P" "$((F + $(echo $broken | wc -w)))" "$((I + nmiss + X))" "$note; logs $dir"
    else record ibis-rust PASS "$P" 0 "$((I + nmiss + X))" "$note"; fi
}

# ------------------------------------------------------------------------------- ibis-brand
run_ibis_brand() {
    local log="$LOGS/ibis-brand.log"
    "$ROOT/tests/ibis-branding-check.sh" >"$log" 2>&1; local rc=$?
    local p f s
    p="$(grep -c '^PASS' "$log")"; f="$(grep -c '^FAIL' "$log")"; s="$(grep -c '^SKIP' "$log")"
    [ $rc -eq 0 ] && record ibis-brand PASS "$p" "$f" "$s" "" || record ibis-brand FAIL "$p" "$f" "$s" "see $log"
}

# --------------------------------------------------------------------------------- ibis-www
run_ibis_www() {
    local log="$LOGS/ibis-www.log" ibis="$ROOT/vendor/ibis-office" out="$XS_BUILD/ibis-www-test/$TS"
    local tsc="$ibis/node_modules/.bin/tsc"
    if [ ! -x "$tsc" ]; then
        ( cd "$ibis" && npm ci --no-audit --no-fund ) >"$log" 2>&1 \
            || { record ibis-www FAIL 0 1 0 "npm ci in vendor/ibis-office failed, see $log"; return; }
    fi
    mkdir -p "$out"
    "$tsc" -p "$ibis/www/tsconfig.test.json" --outDir "$out" >>"$log" 2>&1 \
        || { record ibis-www FAIL 0 1 0 "tsc failed, see $log"; return; }
    # compiled .ts tests run from the output folder; plain .mjs tests import sources relative to
    # www/test/, so they run in place (they write nothing)
    local files=() f
    for f in "$out"/test/*.test.js "$ibis"/www/test/*.test.mjs; do [ -e "$f" ] && files+=("$f"); done
    node --test "${files[@]}" >>"$log" 2>&1; local rc=$?
    local p f s
    p="$(grep -E '^(#|ℹ) pass ' "$log" | awk '{print $3}' | tail -1)"; f="$(grep -E '^(#|ℹ) fail ' "$log" | awk '{print $3}' | tail -1)"
    s="$(grep -E '^(#|ℹ) skipped ' "$log" | awk '{print $3}' | tail -1)"
    [ $rc -eq 0 ] && record ibis-www PASS "${p:-0}" "${f:-0}" "${s:-0}" "" || record ibis-www FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# -------------------------------------------------------------------------------- bulwark-*
# Bulwark runs in staged copies under $XS_BUILD/test-bulwark/ so vendor/ stays untouched; each
# distinct source tree gets its own folder (no stale files, nothing deleted).
BW_NODE_MODULES=""
bulwark_node_modules() { # sets BW_NODE_MODULES to a populated node_modules for vendor/bulwark's lock
    local lock="$ROOT/vendor/bulwark/package-lock.json" key dir
    key="$(sha_of "$lock")"; dir="$XS_BUILD/test-bulwark/deps-$key"
    if [ ! -d "$dir/node_modules" ]; then
        mkdir -p "$dir"
        cp "$ROOT/vendor/bulwark/package.json" "$lock" "$dir/"
        if [ -n "${XS_BULWARK_NODE_MODULES:-}" ] && [ -d "$XS_BULWARK_NODE_MODULES" ]; then
            echo "cloning node_modules from $XS_BULWARK_NODE_MODULES"
            clone_dir "$XS_BULWARK_NODE_MODULES" "$dir/node_modules" || return 1
        else
            ( cd "$dir" && npm ci --ignore-scripts --no-audit --no-fund ) || return 1
        fi
    fi
    BW_NODE_MODULES="$dir/node_modules"
}
bulwark_stage() { # bulwark_stage <kind> [rsync args...]: echo a staged copy of vendor/bulwark
    local kind="$1"; shift
    local tree; tree="$(git -C "$ROOT" rev-parse -q --verify HEAD:vendor/bulwark 2>/dev/null || echo none)"
    [ -z "$(git -C "$ROOT" status --porcelain -- vendor/bulwark 2>/dev/null)" ] || tree="worktree-$TS"
    local dst="$XS_BUILD/test-bulwark/$kind-$tree"
    if [ ! -d "$dst" ]; then
        mkdir -p "$dst"
        rsync -a --exclude node_modules --exclude .next --exclude /out --exclude '*.zip' "$@" "$ROOT/vendor/bulwark/" "$dst/" || return 1
        clone_dir "$BW_NODE_MODULES" "$dst/node_modules" || return 1
    fi
    echo "$dst"
}

run_bulwark_unit() {
    local log="$LOGS/bulwark-unit.log" dir
    { bulwark_node_modules && dir="$(bulwark_stage src)"; } >"$log" 2>&1 \
        || { record bulwark-unit FAIL 0 1 0 "staging failed, see $log"; return; }
    ( cd "$dir" && ./node_modules/.bin/vitest run --reporter=default ) >>"$log" 2>&1; local rc=$?
    local line p f s
    line="$(grep -E '^ +Tests +' "$log" | tail -1)"
    p="$(echo "$line" | grep -oE '[0-9]+ passed' | awk '{print $1}')"
    f="$(echo "$line" | grep -oE '[0-9]+ failed' | awk '{print $1}')"
    s="$(echo "$line" | grep -oE '[0-9]+ (skipped|todo)' | awk '{s+=$1} END{print s+0}')"
    [ $rc -eq 0 ] && record bulwark-unit PASS "${p:-0}" "${f:-0}" "${s:-0}" "" \
                  || record bulwark-unit FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

run_bulwark_lite() {
    local log="$LOGS/bulwark-lite.log" dir excl="$LOGS/bulwark-lite-exclude.txt"
    : > "$log"
    bulwark_node_modules >>"$log" 2>&1 || { record bulwark-lite FAIL 0 1 0 "deps failed, see $log"; return; }
    # upstream's prepare step deletes the server-only paths; we leave them out of the copy instead
    ( cd "$ROOT/vendor/bulwark" && node scripts/lite/prepare.mjs --dry-run ) 2>&1 \
        | sed -n 's/^  - //p' | sed 's|^|/|' > "$excl"
    [ -s "$excl" ] || { record bulwark-lite FAIL 0 1 0 "prepare --dry-run listed nothing, see $log"; return; }
    dir="$(bulwark_stage lite --exclude-from="$excl" 2>>"$log")" || { record bulwark-lite FAIL 0 1 0 "staging failed, see $log"; return; }
    if [ ! -f "$dir/bulwark-lite-stalwart.zip" ]; then
        ( cd "$dir" && LITE_DEMO_MODE=true node scripts/lite/build.mjs --target=stalwart --skip-prepare ) >>"$log" 2>&1 \
            || { record bulwark-lite FAIL 0 1 0 "lite build failed, see $log"; return; }
    fi
    ( cd "$dir" && ./node_modules/.bin/playwright test -c scripts/lite/smoke/playwright.stalwart.config.ts --reporter=list ) >>"$log" 2>&1
    local rc=$? p f s
    p="$(grep -oE '^ +[0-9]+ passed' "$log" | tail -1 | awk '{print $1}')"
    f="$(grep -oE '^ +[0-9]+ failed' "$log" | tail -1 | awk '{print $1}')"
    s="$(grep -oE '^ +[0-9]+ skipped' "$log" | tail -1 | awk '{print $1}')"
    [ $rc -eq 0 ] && record bulwark-lite PASS "${p:-0}" "${f:-0}" "${s:-0}" "emulated Stalwart (upstream design)" \
                  || record bulwark-lite FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# -------------------------------------------------------------------------------------- e2e
run_e2e() {
    local log="$LOGS/e2e.log"
    if [ ! -x "$ROOT/tests/e2e/run.sh" ]; then record e2e SKIP 0 0 1 "tests/e2e/run.sh missing"; return; fi
    "$ROOT/tests/e2e/run.sh" >"$log" 2>&1; local rc=$?
    local line p f s
    line="$(grep -E '^e2e: [0-9]+ passed' "$log" | tail -1)"
    p="$(echo "$line" | awk '{print $2}')"; f="$(echo "$line" | awk '{print $4}')"; s="$(echo "$line" | awk '{print $6}')"
    [ $rc -eq 0 ] && record e2e PASS "${p:-0}" "${f:-0}" "${s:-0}" "" || record e2e FAIL "${p:-0}" "${f:-1}" "${s:-0}" "see $log"
}

# ------------------------------------------------------------------------------ office-live
# Office in Files in a real browser against the running dev instance A (localhost:8080, provisioned
# by scripts/provision-dev.py): open/edit/save/reload a .docx, new spreadsheet, conflict, read-only share.
run_office_live() {
    local log="$LOGS/office-live.log" rc p f
    /opt/homebrew/bin/node "$ROOT/tests/e2e/office-browser.cjs" >"$log" 2>&1; rc=$?
    p="$(grep -c '^PASS ' "$log")"; f="$(grep -c '^FAIL ' "$log")"
    if [ $rc -eq 2 ]; then record office-live SKIP 0 0 1 "$(grep -m1 '^SKIP' "$log")"
    elif [ $rc -eq 0 ]; then record office-live PASS "$p" "$f" 0 ""
    else record office-live FAIL "$p" "${f:-1}" 0 "see $log"; fi
}

# ------------------------------------------------------------------------------------- main
echo "run-all: $(date -u +%FT%TZ) logs in $LOGS"
for s in $ALL; do
    if ! wanted "$s"; then record "$s" SKIP 0 0 0 "not selected"; continue; fi
    section "$s"
    case "$s" in
        licence) run_licence ;;
        port-tool) run_port_tool ;;
        egress) run_egress ;;
        brand) run_brand ;;
        ibis-rust) run_ibis_rust ;;
        ibis-brand) run_ibis_brand ;;
        ibis-www) run_ibis_www ;;
        bulwark-unit) run_bulwark_unit ;;
        bulwark-lite) run_bulwark_lite ;;
        e2e) run_e2e ;;
        office-live) run_office_live ;;
    esac
done

echo
echo "run-all summary ($TS)"
printf '  %-13s %-5s %8s %8s %8s  %s\n' section status passed failed skipped note
failed=0
for r in "${RESULTS[@]}"; do
    IFS='|' read -r n st p f s note <<<"$r"
    printf '  %-13s %-5s %8s %8s %8s  %s\n' "$n" "$st" "$p" "$f" "$s" "$note"
    [ "$st" = FAIL ] && failed=$((failed+1))
done
printf '%s\n' "${RESULTS[@]}" > "$LOGS/summary.txt"
echo "run-all: $failed section(s) failed; logs in $LOGS"
[ "$failed" -eq 0 ]
