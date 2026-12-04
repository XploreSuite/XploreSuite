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

echo "== apply-brand bulwark webui"
python3 -I "$ROOT/tools/apply-brand.py" bulwark webui

echo "== sync web -> $SRC"
EXCLUDES="$LOGS/webmail-brand-exclude.txt"
# Anchored rsync patterns; [ and ] are wildcard classes to rsync, so escape them.
"$NODE_BIN/node" "$VENDOR/scripts/lite/prepare.mjs" --dry-run \
  | sed -n 's/^  - //p' | sed -e 's/\[/\\[/g' -e 's/\]/\\]/g' -e 's|^|/|' >"$EXCLUDES"
printf '%s\n' /node_modules /.next /out /bulwark-lite-stalwart.zip /sourcemaps /xploresuite/overlay-src >>"$EXCLUDES"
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
