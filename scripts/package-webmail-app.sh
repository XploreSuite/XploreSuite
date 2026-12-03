#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
# Build the XploreSuite webmail (Bulwark Lite, Stalwart target) and package it as a
# Stalwart Application bundle:
#   build/apps/xploresuite-webmail.zip   (stalwart-app.json manifest at the root)
#
# 1. python3 -I tools/apply-brand.py bulwark      (theme, shell, config/policy extras, overlay)
# 2. sync vendor/bulwark into build/bulwark-brand-src, leaving out what the Lite export
#    removes (scripts/lite/prepare.mjs --dry-run) so nothing has to be deleted there
# 3. overlay the XploreSuite assets over Bulwark's logo/icon files and rename the product
#    in the build copy's catalogs (vendor/bulwark itself keeps the upstream files)
# 4. node scripts/lite/build.mjs --target=stalwart --skip-prepare
# 5. copy the zip to build/apps/ (max 100 MiB, Stalwart's MAX_APP_SIZE) and add LICENSE,
#    NOTICE and THIRD_PARTY_LICENSES (tools/add-notices-to-bundle.sh)
#
# Node: Homebrew's (/opt/homebrew/bin/node, npm 11), the one fixed path the firewall knows.
# node_modules are cloned from build/bulwark-lite-src3 when its package-lock.json matches,
# otherwise installed with `npm ci`. Nothing is deleted by this script (stale bundle files are
# moved to build/brand-stale/).
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
VENDOR="$ROOT/vendor/bulwark"
SRC="$ROOT/build/bulwark-brand-src"
SEED="$ROOT/build/bulwark-lite-src3"
OUT="$ROOT/build/apps"
LOGS="$ROOT/build/logs"
NODE_BIN=/opt/homebrew/bin
export PATH="$NODE_BIN:/usr/bin:/bin:/usr/sbin:/sbin"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export NEXT_TELEMETRY_DISABLED=1

mkdir -p "$SRC" "$OUT" "$LOGS"

echo "== apply-brand bulwark"
python3 -I "$ROOT/tools/apply-brand.py" bulwark

echo "== sync vendor/bulwark -> $SRC"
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

if [ ! -d "$SRC/node_modules" ]; then
  if [ -d "$SEED/node_modules" ] && cmp -s "$SEED/package-lock.json" "$SRC/package-lock.json"; then
    echo "== node_modules: clone from $SEED"
    cp -Rc "$SEED/node_modules" "$SRC/node_modules"
  else
    echo "== node_modules: npm ci"
    (cd "$SRC" && "$NODE_BIN/npm" ci --no-audit --no-fund) >"$LOGS/webmail-npm-ci.log" 2>&1
  fi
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
unzip -p "$ZIP" stalwart-app.json >/dev/null || { echo "zip has no stalwart-app.json"; exit 1; }
cp "$ZIP" "$OUT/xploresuite-webmail.zip.new"
"$ROOT/tools/add-notices-to-bundle.sh" "$OUT/xploresuite-webmail.zip.new"
mv -f "$OUT/xploresuite-webmail.zip.new" "$OUT/xploresuite-webmail.zip"

SIZE=$(wc -c <"$OUT/xploresuite-webmail.zip" | tr -d ' ')
echo "wrote $OUT/xploresuite-webmail.zip ($SIZE bytes; manifest $(unzip -p "$OUT/xploresuite-webmail.zip" stalwart-app.json | tr -d ' \n'))"
[ "$SIZE" -le 104857600 ] || { echo "ERROR: over Stalwart's 100 MiB MAX_APP_SIZE"; exit 1; }
