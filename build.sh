#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Build XploreSuite: one command, one binary.
#
#   ./build.sh [--profile single|cluster] [--fast] [--skip-web] [--skip-office] [--skip-server] [--debug-office]
#
#   --fast   the server in Cargo profile "fast" (no cross-crate LTO, incremental: tests and
#            day-to-day work; see Cargo.toml); default: release (distribution)
#
# Steps (each logs to build/logs/build-<step>.log; times are printed at the end):
#   brand    tools/apply-brand.py (generated theme files for every part)
#   web      tools/build-web.sh          -> build/web/xploresuite-web.zip    (mail, calendar,
#                                           contacts, files, settings, admin/account console,
#                                           setup; Next.js static export)
#   office   tools/build-office-wasm.sh  -> office WebAssembly engine (build/target)
#            tools/package-office.sh     -> build/web/xploresuite-office.zip
#   server   tools/build-server.sh       -> build/target/release/xploresuite, which embeds every
#                                           build/web/*.zip (no app registration needed)
#   install  copies the binary to bin/xploresuite (the one fixed path the firewall knows)
#   dist     versioned copies for release: build/dist/xploresuite-<version>-<os>-<arch> and
#            build/dist/xploresuite-{web,office}-<version>.zip (<version>: brand/brand.json)
#
# --skip-*: reuse what an earlier run left in build/web/ (a missing bundle is embedded as empty
# and that UI is then absent from the binary; the build says so). Nothing is deleted.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"
PROFILE=single; FAST=0; SKIP_WEB=0; SKIP_OFFICE=0; SKIP_SERVER=0; OFFICE_FLAG=--release
while [ $# -gt 0 ]; do
    case "$1" in
        --profile) PROFILE="${2:?--profile needs single or cluster}"; shift 2 ;;
        --profile=*) PROFILE="${1#--profile=}"; shift ;;
        --fast) FAST=1; shift ;;
        --skip-web) SKIP_WEB=1; shift ;;
        --skip-office) SKIP_OFFICE=1; shift ;;
        --skip-server) SKIP_SERVER=1; shift ;;
        --debug-office) OFFICE_FLAG=""; shift ;;
        -h|--help) sed -n '3,24p' "$0"; exit 0 ;;
        *) echo "build.sh: unknown argument: $1" >&2; exit 2 ;;
    esac
done

LOGS="$ROOT/build/logs"; mkdir -p "$LOGS" "$ROOT/build/web" "$ROOT/bin"
# Cargo settings live in one place: tools/build-server.sh and the root Cargo.toml profiles (release:
# no debug info, not incremental). Nothing is exported here, so ./build.sh, tools/build-server.sh
# (docs/deployment.md, the container build) and release builds share one configuration and one cache.
VERSION="$(python3 -I -c 'import json,sys;print(json.load(open(sys.argv[1]))["version"])' "$ROOT/brand/brand.json")"
export PATH="/opt/homebrew/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1

free_gb() { df -Pk "$ROOT/build" | awk 'NR==2{print int($4/1048576)}'; }
TIMES=()
step() { # step <name> <cmd...>
    local name="$1"; shift
    local free; free="$(free_gb)"
    if [ "$free" -lt "${XS_MIN_FREE_GB:-10}" ]; then
        echo "build.sh: only $free GB free (XS_MIN_FREE_GB=${XS_MIN_FREE_GB:-10}); stopping before $name" >&2; exit 1
    fi
    local t0=$SECONDS log="$LOGS/build-$name.log"
    echo "== $name (log: $log)"
    if "$@" >"$log" 2>&1; then
        TIMES+=("$name $((SECONDS - t0))s")
    else
        echo "build.sh: $name FAILED; last lines of $log:" >&2; tail -30 "$log" >&2; exit 1
    fi
}

step brand python3 -I tools/apply-brand.py
[ "$SKIP_WEB" = 1 ] || step web tools/build-web.sh
if [ "$SKIP_OFFICE" = 0 ]; then
    [ -x office/node_modules/.bin/tsc ] || step office-deps sh -c 'cd office && npm ci --no-audit --no-fund'
    step office-wasm tools/build-office-wasm.sh $OFFICE_FLAG
    step office tools/package-office.sh
fi
if [ "$SKIP_SERVER" = 0 ]; then
    if [ "$FAST" = 1 ]; then step server tools/build-server.sh --profile "$PROFILE" --fast
    else step server tools/build-server.sh --profile "$PROFILE"; fi
    BIN="$(tail -1 "$LOGS/build-server.log")"
    # copied over the same file (never a new path), so the firewall rule for bin/xploresuite stays
    # valid; stop a server running from it first (scripts/dev-run.sh stop)
    cp "$BIN" "$ROOT/bin/xploresuite"
    TIMES+=("install bin/xploresuite")
    # versioned release artifacts (copies; bin/xploresuite stays the one path that is run)
    mkdir -p build/dist
    ARCH="$(uname -m)"; OS="$(uname -s | tr '[:upper:]' '[:lower:]')"
    cp "$BIN" "build/dist/xploresuite-$VERSION-$OS-$ARCH"
    for z in web office; do
        if [ -s "build/web/xploresuite-$z.zip" ]; then cp "build/web/xploresuite-$z.zip" "build/dist/xploresuite-$z-$VERSION.zip"; fi
    done
    TIMES+=("dist build/dist/*-$VERSION*")
fi

echo
echo "build.sh: done (XploreSuite $VERSION)"
for t in "${TIMES[@]}"; do echo "  $t"; done
for z in build/web/xploresuite-web.zip build/web/xploresuite-office.zip; do
    if [ -s "$z" ]; then echo "  embedded $z ($(wc -c <"$z" | tr -d ' ') bytes)"; else echo "  NOT embedded (not built): $z"; fi
done
[ "$SKIP_SERVER" = 1 ] || echo "  binary: $ROOT/bin/xploresuite ($(wc -c <"$ROOT/bin/xploresuite" | tr -d ' ') bytes)"
