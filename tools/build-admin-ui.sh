#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Build the XploreSuite admin / account console from our own source (vendor/webui: Stalwart
# WebUI with enterprise code removed + XploreSuite brand) into a Stalwart Application bundle:
#
#   build/apps/xploresuite-admin.zip      (stalwart-app.json manifest, id "webui", at the root)
#
# The Stalwart binary embeds this zip (crates/common/src/manager/xploresuite_admin.rs), so run
# this BEFORE `cargo build -p stalwart`. Nothing is downloaded at runtime.
#
# Steps: tools/apply-brand.py webui -> copy vendor/webui to build/webui-src (rsync, never inside
# vendor/) -> npm ci (Homebrew node/npm) -> typecheck -> vite build -> zip dist/ -> licence notices
# (LICENSE, NOTICE, THIRD_PARTY_LICENSES at the zip root, tools/add-notices-to-bundle.sh, as the
# webmail and office packagers do) -> licence gate.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/vendor/webui"
WORK="$ROOT/build/webui-src"
OUT="$ROOT/build/apps"
ZIP="$OUT/xploresuite-admin.zip"
export PATH="/opt/homebrew/bin:$PATH"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0 NEXT_TELEMETRY_DISABLED=1
log() { echo "build-admin-ui: $*" >&2; }

python3 -I "$ROOT/tools/apply-brand.py" webui >&2

mkdir -p "$WORK" "$OUT"
# Files no longer in the source are MOVED to build/webui-src-replaced/<ts>/ (never deleted);
# node_modules and dist are left alone. Then the source is copied over.
python3 -I - "$SRC" "$WORK" "$ROOT/build/webui-src-replaced/$(date -u +%Y%m%dT%H%M%SZ)" <<'PY2'
import os, shutil, sys
src, work, aside = sys.argv[1:4]
for d, dirs, files in os.walk(work):
    rel_d = os.path.relpath(d, work)
    if rel_d.split(os.sep)[0] in ("node_modules", "dist"):
        dirs[:] = []
        continue
    for f in files:
        rel = os.path.normpath(os.path.join(rel_d, f))
        if not os.path.exists(os.path.join(src, rel)):
            os.makedirs(os.path.dirname(os.path.join(aside, rel)), exist_ok=True)
            shutil.move(os.path.join(work, rel), os.path.join(aside, rel))
            print("moved aside (no longer in source): " + rel, file=sys.stderr)
PY2
rsync -a --exclude node_modules --exclude dist "$SRC/" "$WORK/"
cd "$WORK"
if [ ! -d node_modules ] || ! cmp -s package-lock.json node_modules/.package-lock.json.xs 2>/dev/null; then
    log "npm ci"
    npm ci --no-audit --no-fund >&2
    cp package-lock.json node_modules/.package-lock.json.xs
fi
log "typecheck"
npm run typecheck >&2
log "vite build"
# vite empties dist/ before building: move the previous output aside instead (never deleted)
[ ! -d dist ] || mv dist "$ROOT/build/webui-src-replaced/dist-$(date -u +%Y%m%dT%H%M%SZ)"
npm run build >&2

[ -f dist/stalwart-app.json ] || { log "dist/stalwart-app.json missing"; exit 1; }
[ -f dist/index.html ] || { log "dist/index.html missing"; exit 1; }
grep -q 'xploresuite/xs-shell.js' dist/index.html || { log "shell not included in dist/index.html"; exit 1; }

NEW="$ZIP.new"
[ ! -e "$NEW" ] || mv "$NEW" "$NEW.old-$(date +%Y%m%d-%H%M%S)"
(cd dist && zip -q -9 -r -X "$NEW" . -x '*.DS_Store')
"$ROOT/tools/add-notices-to-bundle.sh" "$NEW" >&2
mv -f "$NEW" "$ZIP"

# licence gate on the bundle contents: no SEL-only modules may have survived
"$ROOT/tests/license-check.sh" "$WORK" >&2 || { log "license-check FAILED on $WORK"; exit 1; }
log "manifest: $(unzip -p "$ZIP" stalwart-app.json)"
log "wrote $ZIP ($(wc -c < "$ZIP" | tr -d ' ') bytes)"
