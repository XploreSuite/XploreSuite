#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Build the XploreSuite web app (Bulwark Lite, Stalwart target: mail, calendar, contacts, files,
# settings, the admin / account console and the setup wizard from web/admin) and package it as
# ONE Stalwart Application bundle, mounted at /webmail, /admin and /account:
#   build/web/xploresuite-web.zip   (xploresuite-app.json manifest at the root)
#
# 1. python3 -I tools/apply-brand.py bulwark webui (theme, shell, config/policy extras, overlay;
#    the console's theme and messages)
# 2. sync web into build/bulwark-brand-src, leaving out what the Lite export
#    removes (scripts/lite/prepare.mjs --dry-run) so nothing has to be deleted there
# 3. overlay the XploreSuite assets over Bulwark's logo/icon files and rename the product
#    in the build copy's catalogs (web itself keeps the upstream files)
# 4. node scripts/lite/build.mjs --target=stalwart --skip-prepare
# 5. copy the zip to build/web/ (max 100 MiB, Stalwart's MAX_APP_SIZE) and add LICENSE,
#    NOTICE and THIRD_PARTY_LICENSES (tools/add-notices-to-bundle.sh)
#
# Node: Homebrew's (/opt/homebrew/bin/node, npm 11) on the Mac, the one fixed path the firewall knows;
# elsewhere (the Linux build server) the node on PATH (XS_NODE_BIN overrides the folder).
# node_modules are a copy-on-write clone of web/node_modules (see below), `npm ci` only without it. Nothing is deleted by this script (stale bundle files are
# moved to build/brand-stale/).
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
VENDOR="$ROOT/web"
SRC="$ROOT/build/bulwark-brand-src"
SEED="$ROOT/build/bulwark-lite-src3"
OUT="$ROOT/build/web"
LOGS="$ROOT/build/logs"
NODE_BIN=${XS_NODE_BIN:-/opt/homebrew/bin}
[ -x "$NODE_BIN/node" ] || NODE_BIN=$(dirname "$(command -v node)")
export PATH="$NODE_BIN:/usr/bin:/bin:/usr/sbin:/sbin"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export NEXT_TELEMETRY_DISABLED=1

mkdir -p "$SRC" "$OUT" "$LOGS"

# Stale-file guards. rsync never removes anything, so a file deleted from git but still on disk (in
# web/, or in the reused build copy $SRC) would otherwise be built and shipped.
#   Source tree (after apply-brand, before any node work), in a git work tree: files in web/ or brand/
#   that are not tracked at HEAD (ignored ones included; BUILD_OUTPUTS and WEB_LOCAL below are
#   allowed) stop the build under XS_RELEASE=1; uncommitted changes to tracked files there stop it
#   under XS_RELEASE=1 unless XS_ALLOW_DIRTY=1. Without XS_RELEASE=1 both are listed as warnings
#   (dev copies made by sync.sh carry uncommitted work and leftovers on purpose). Not a git work tree: a `git archive` export with
#   .xs-export-commit (the full commit hash) at its root is accepted; anything else is a warning, or
#   an error under XS_RELEASE=1.
#   Build copy (after the sync and the overlay, before node_modules and the build): files in $SRC
#   that came neither from web/ (minus the Lite excludes) nor from the overlay are moved aside to
#   build/brand-stale/webmail-src-<timestamp>/ with their paths kept.
# Paths relative to web/ and $SRC. BUILD_OUTPUTS: what this build writes in $SRC (and a build in web/
# writes there), never taken from web/ or rewritten by the build. WEB_LOCAL: what dev runs and tests
# leave in web/ that never reaches the bundle: test output, the Lite image, the local store's engine
# (pruned by the Lite excludes), runtime data (RUNTIME_DATA, kept out of $SRC by the sync).
BUILD_OUTPUTS="node_modules .next out sourcemaps bulwark-lite-stalwart.zip next-env.d.ts public/pst-worker.js"
RUNTIME_DATA="/data /local-data /repos"
WEB_LOCAL="build lite-image coverage e2e/test-results e2e/playwright-report public/store-worker.js
public/sqlite3mc data local-data repos"
EXPORT_COMMIT=
# path_filter GENERATED-LIST [RSYNC-EXCLUDES-FILE] < paths: drops the paths that are, or are under,
# a listed path (and *.tsbuildinfo, __pycache__ folders and .DS_Store); prints the rest.
path_filter() {
  awk -v gen="$(printf '%s' "$1" | tr '\n' ' ')" -v exfile="${2:-}" '
    BEGIN {
      n = split(gen, g, / +/); for (i = 1; i <= n; i++) if (g[i] != "") G[g[i]] = 1
      if (exfile != "") while ((getline l < exfile) > 0) {
        sub(/^\//, "", l); gsub(/\\/, "", l); if (l != "") X[l] = 1
      }
    }
    {
      p = $0; sub(/\/$/, "", p); m = split(p, c, "/"); pre = ""; drop = 0
      for (i = 1; i <= m; i++) {
        pre = (i == 1) ? c[i] : pre "/" c[i]
        if ((pre in G) || (pre in X) || c[i] == "__pycache__") { drop = 1; break }
      }
      if (c[m] ~ /\.tsbuildinfo$/ || c[m] == ".DS_Store") drop = 1
      if (!drop) print
    }'
}

source_guard() {
  TOP=$(git -C "$ROOT" rev-parse --show-toplevel 2>/dev/null || true)
  if [ -n "$TOP" ] && [ "$(cd "$TOP" && pwd -P)" = "$(cd "$ROOT" && pwd -P)" ]; then
    # --directory: a wholly untracked folder is one entry (web/lib/desktop/), node_modules too
    UNTRACKED=$(git -C "$ROOT" ls-files --others --directory -- web \
      | sed 's|^web/||' | path_filter "$BUILD_OUTPUTS $WEB_LOCAL" | sed 's|^|web/|')
    UNTRACKED_BRAND=$(git -C "$ROOT" ls-files --others --directory -- brand | path_filter "")
    UNTRACKED=$(printf '%s\n%s\n' "$UNTRACKED" "$UNTRACKED_BRAND" | sed '/^$/d')
    if [ -n "$UNTRACKED" ]; then
      N=$(printf '%s\n' "$UNTRACKED" | wc -l | tr -d ' ')
      if [ "${XS_RELEASE:-0}" = 1 ]; then
        echo "ERROR: XS_RELEASE=1 and $N path(s) in web/ or brand/ are not tracked at HEAD:" >&2
        printf '%s\n' "$UNTRACKED" | sed 's/^/  /' >&2
        echo "They would be copied into the build. Move them out of the tree (or commit them) and run again." >&2
        exit 1
      fi
      echo "== source guard: WARNING: $N path(s) in web/ or brand/ are not tracked at HEAD and may be built (an error under XS_RELEASE=1):"
      printf '%s\n' "$UNTRACKED" | sed 's/^/  /'
    fi
    DIRTY=$(git -C "$ROOT" status --porcelain --untracked-files=no -- web brand)
    if [ -n "$DIRTY" ]; then
      N=$(printf '%s\n' "$DIRTY" | wc -l | tr -d ' ')
      if [ "${XS_RELEASE:-0}" = 1 ] && [ "${XS_ALLOW_DIRTY:-0}" != 1 ]; then
        echo "ERROR: XS_RELEASE=1 and $N tracked file(s) in web/ or brand/ differ from HEAD:" >&2
        printf '%s\n' "$DIRTY" | sed 's/^/  /' >&2
        echo "Commit them, or set XS_ALLOW_DIRTY=1 for a build that is not a release." >&2
        exit 1
      fi
      echo "== source guard: WARNING: $N tracked file(s) in web/ or brand/ differ from HEAD (built as they are on disk)"
      printf '%s\n' "$DIRTY" | head -20 | sed 's/^/  /'
    else
      echo "== source guard: web/ and brand/ match HEAD $(git -C "$ROOT" rev-parse --short HEAD)"
    fi
  elif [ -f "$ROOT/.xs-export-commit" ]; then
    EXPORT_COMMIT=$(tr -d ' \t\r\n' <"$ROOT/.xs-export-commit")
    if ! printf '%s\n' "$EXPORT_COMMIT" | grep -Eqx '[0-9a-f]{40}|[0-9a-f]{64}'; then
      echo "ERROR: $ROOT/.xs-export-commit does not hold a full commit hash" >&2; exit 1
    fi
    echo "== source guard: not a git work tree; export of commit $EXPORT_COMMIT (.xs-export-commit)"
  elif [ "${XS_RELEASE:-0}" = 1 ]; then
    echo "ERROR: XS_RELEASE=1 but $ROOT is neither a git work tree nor an export with .xs-export-commit" >&2
    exit 1
  else
    echo "== source guard: WARNING: $ROOT is not a git work tree and has no .xs-export-commit; files on disk are not checked"
  fi
}

# list_files DIR: every file and symlink under DIR, relative, without the build-output folders.
list_files() {
  (cd "$1" && find . \( -path ./node_modules -o -path ./.next -o -path ./out -o -path ./sourcemaps \) -prune \
    -o ! -type d -print) | sed 's|^\./||'
}

staging_guard() {
  # The excludes are literal paths (prepare.mjs prints paths, not patterns); with a wildcard in
  # them, prefix matching would no longer agree with rsync, so stop rather than guess.
  if grep -q '[*?]' "$EXCLUDES"; then
    echo "ERROR: $EXCLUDES has wildcard patterns; the staging guard matches literal paths only" >&2; exit 1
  fi
  G="$LOGS/webmail-src-guard"
  list_files "$VENDOR" | path_filter "$BUILD_OUTPUTS" "$EXCLUDES" >"$G-vendor.txt"
  list_files "$VENDOR/xploresuite/overlay" >"$G-overlay.txt"
  list_files "$SRC" | path_filter "$BUILD_OUTPUTS" >"$G-src.txt"
  awk 'FILENAME != ARGV[3] { keep[$0] = 1; next } !($0 in keep)' \
    "$G-vendor.txt" "$G-overlay.txt" "$G-src.txt" >"$G-stale.txt"
  N=$(wc -l <"$G-stale.txt" | tr -d ' ')
  if [ "$N" -gt 0 ]; then
    while IFS= read -r f; do
      [ ! -e "$STALE/$f" ] && [ ! -L "$STALE/$f" ] || { echo "ERROR: $STALE/$f exists; not overwriting it" >&2; exit 1; }
      mkdir -p "$(dirname "$STALE/$f")"
      mv "$SRC/$f" "$STALE/$f"
    done <"$G-stale.txt"
    echo "== staging guard: moved $N file(s) not in web/ or the overlay from $SRC to $STALE (list: $G-stale.txt)"
  else
    echo "== staging guard: $SRC holds only files from web/ and the overlay"
  fi
}

echo "== apply-brand bulwark webui"
python3 -I "$ROOT/tools/apply-brand.py" bulwark webui
source_guard

echo "== sync web -> $SRC"
EXCLUDES="$LOGS/webmail-brand-exclude.txt"
# Anchored rsync patterns; [ and ] are wildcard classes to rsync, so escape them.
"$NODE_BIN/node" "$VENDOR/scripts/lite/prepare.mjs" --dry-run \
  | sed -n 's/^  - //p' | sed -e 's/\[/\\[/g' -e 's/\]/\\]/g' -e 's|^|/|' >"$EXCLUDES"
printf '%s\n' /node_modules /.next /out /bulwark-lite-stalwart.zip /sourcemaps /xploresuite/overlay-src $RUNTIME_DATA >>"$EXCLUDES"
rsync -a --exclude-from="$EXCLUDES" "$VENDOR/" "$SRC/"
# The generated bundle is mirrored exactly: files it no longer has (and stale copies in an
# earlier export) are moved aside to build/brand-stale/, never deleted. (macOS openrsync
# ignores --delete with --backup-dir, hence the loop.)
STALE="$ROOT/build/brand-stale/webmail-src-$(date +%Y%m%d%H%M%S)"
for TREE in public out; do
  [ -d "$SRC/$TREE/branding/xploresuite" ] || continue
  (cd "$SRC/$TREE/branding/xploresuite" && find . -type f) | while IFS= read -r f; do
    if [ ! -e "$VENDOR/public/branding/xploresuite/$f" ]; then
      mkdir -p "$(dirname "$STALE/$TREE/$f")"
      mv "$SRC/$TREE/branding/xploresuite/$f" "$STALE/$TREE/$f"
    fi
  done
done

echo "== XploreSuite overlay and product name"
rsync -a "$VENDOR/xploresuite/overlay/" "$SRC/"
python3 -I "$ROOT/tools/brand_targets/bulwark.py" rename "$SRC"
staging_guard

# node_modules: a copy-on-write clone of web/node_modules (no extra disk until files change), made
# for the lock it was cloned with (stamp .xs-package-lock.json). A build copy made for another lock
# is moved aside to build/node_modules-stale/ (never deleted). npm ci only without web/node_modules.
STAMP="$SRC/node_modules/.xs-package-lock.json"
if [ -d "$SRC/node_modules" ] && ! cmp -s "$STAMP" "$VENDOR/package-lock.json"; then
  ASIDE="$ROOT/build/node_modules-stale/$(date +%Y%m%d%H%M%S)"
  echo "== node_modules: lock changed, moving the old copy to $ASIDE"
  mkdir -p "$(dirname "$ASIDE")"
  mv "$SRC/node_modules" "$ASIDE"
fi
if [ ! -d "$SRC/node_modules" ]; then
  if [ -d "$VENDOR/node_modules" ]; then
    echo "== node_modules: copy-on-write clone of $VENDOR/node_modules"
    if [ "$(uname)" = Darwin ]; then cp -c -R "$VENDOR/node_modules" "$SRC/node_modules"
    else cp -R --reflink=auto "$VENDOR/node_modules" "$SRC/node_modules"; fi
  else
    echo "== node_modules: npm ci (no $VENDOR/node_modules to clone)"
    (cd "$SRC" && "$NODE_BIN/npm" ci --no-audit --no-fund) >"$LOGS/webmail-npm-ci.log" 2>&1
  fi
  cp "$VENDOR/package-lock.json" "$STAMP"
fi

echo "== build (log: build/logs/webmail-brand-build.log)"
COMMIT=$(git -C "$ROOT" rev-parse --short HEAD 2>/dev/null || echo local)
# an export has no .git: its commit (abbreviated as rev-parse --short does on the build server)
[ -z "$EXPORT_COMMIT" ] || COMMIT=$(printf '%.10s' "$EXPORT_COMMIT")
(
  cd "$SRC"
  LITE_TARGET=stalwart \
  LITE_APP_NAME="XploreSuite Mail" \
  NEXT_PUBLIC_APP_NAME="XploreSuite Mail" \
  LITE_NO_THIRD_PARTY_TRAFFIC=true \
  LITE_CONFIG_EXTRA="$SRC/xploresuite/lite-config.json" \
  LITE_POLICY_EXTRA="$SRC/xploresuite/lite-policy.json" \
  NEXT_PUBLIC_XS_DIRECT_SIGN_IN=1 \
  NEXT_PUBLIC_XS_OFFICE_URL=/office/ \
  GIT_COMMIT="$COMMIT" \
  "$NODE_BIN/node" scripts/lite/build.mjs --target=stalwart --skip-prepare
) >"$LOGS/webmail-brand-build.log" 2>&1 || { tail -40 "$LOGS/webmail-brand-build.log"; echo "build failed"; exit 1; }
tail -3 "$LOGS/webmail-brand-build.log"

ZIP="$SRC/bulwark-lite-stalwart.zip"
[ -f "$ZIP" ] || { echo "no zip at $ZIP"; exit 1; }
unzip -p "$ZIP" xploresuite-app.json >/dev/null || { echo "zip has no xploresuite-app.json"; exit 1; }
# Brotli copies (.br) beside every compressible file of at least 1 KiB (pages, RSC payloads, scripts,
# styles), sent with Content-Encoding: br to browsers that accept it (tools/bundle-finish.mjs). Brotli
# only: gzip copies too would bring the zip near the 100 MiB limit. Staged in a fresh folder.
[ ! -e "$OUT/xploresuite-web.zip.new" ] || { echo "$OUT/xploresuite-web.zip.new exists from an earlier run; move it away first"; exit 1; }
WSTAGE="$OUT/web-stage/$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$WSTAGE"
unzip -q "$ZIP" -d "$WSTAGE"
"$NODE_BIN/node" "$ROOT/tools/bundle-finish.mjs" "$WSTAGE" --precompress --codings br --br-only-over 1048576 --report "$OUT/web-bundle-finish.json"
(cd "$WSTAGE" && zip -q -9 -r -n .br:.png:.jpg:.woff2:.mp3:.pdf:.xlsx "$OUT/xploresuite-web.zip.new" .)
"$ROOT/tools/add-notices-to-bundle.sh" "$OUT/xploresuite-web.zip.new"
mv -f "$OUT/xploresuite-web.zip.new" "$OUT/xploresuite-web.zip"

SIZE=$(wc -c <"$OUT/xploresuite-web.zip" | tr -d ' ')
echo "wrote $OUT/xploresuite-web.zip ($SIZE bytes; manifest $(unzip -p "$OUT/xploresuite-web.zip" xploresuite-app.json | tr -d ' \n'))"
[ "$SIZE" -le 104857600 ] || { echo "ERROR: over Stalwart's 100 MiB MAX_APP_SIZE"; exit 1; }
