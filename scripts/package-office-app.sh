#!/bin/sh
# Package the ibis-office web build (vendor/ibis-office/www, made by
# scripts/build-ibis-web.sh) as a Stalwart Application bundle:
#   build/apps/xploresuite-office.zip
# Only runtime files go in (no .ts/.d.ts sources, tests or tsconfig).
# Before zipping, tools/stage-office-resources.py stages the sounds and fonts the
# app fetches on demand into www/assets/resources/ (no third-party fetch); after,
# tools/add-notices-to-bundle.sh adds LICENSE, NOTICE and THIRD_PARTY_LICENSES.
# Stalwart's limit is 100 MiB for the fetched (compressed) zip.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
WWW="$ROOT/vendor/ibis-office/www"
OUT="$ROOT/build/apps"
META="$OUT/office-meta"
VERSION=$(sed -n "s/^export const APP_VERSION = '\(.*\)';$/\1/p" "$WWW/build-info.js")
[ -n "$VERSION" ] || { echo "cannot read APP_VERSION from $WWW/build-info.js"; exit 1; }

python3 -I "$ROOT/tools/stage-office-resources.py"

mkdir -p "$META"
printf '{"id":"xploresuite-office","version":"%s"}\n' "$VERSION" >"$META/stalwart-app.json"
# Stalwart answers any unknown path under an app prefix with index.html and
# HTTP 200. The ibis loader treats a missing loader-manifest.json (404) as
# "fetch the wasm as one file" but rejects a non-JSON one, so ship a manifest
# that lists no parts and no font subsets: same behaviour as a 404.
printf '{"schema":1,"app":"%s","files":[],"subsets":{"schema":0,"note":"No parts and no font subsets in this bundle: the loader fetches pkg/ibis_office_app_bg.wasm as one file. Present because Stalwart answers unknown paths under an app prefix with index.html (200), which the loader would reject as a non-JSON manifest."}}\n' "$VERSION" >"$META/loader-manifest.json"

NEW="$OUT/xploresuite-office.zip.new"
[ ! -e "$NEW" ] || { echo "$NEW exists from an earlier run; move it away first"; exit 1; }
(cd "$WWW" && zip -q -9 -r "$NEW" index.html license.md boot.js build-info.js chunked-fetch.js \
  host-loader.js ibisoffice-host.js main.js subset-fetch.js pkg assets xploresuite -x '*.d.ts' -x '*.DS_Store' -x '*.mark-sha256')
zip -q -j "$NEW" "$META/stalwart-app.json" "$META/loader-manifest.json"
"$ROOT/tools/add-notices-to-bundle.sh" "$NEW"
mv -f "$NEW" "$OUT/xploresuite-office.zip"

SIZE=$(wc -c <"$OUT/xploresuite-office.zip" | tr -d ' ')
echo "wrote $OUT/xploresuite-office.zip ($SIZE bytes, version $VERSION)"
[ "$SIZE" -le 104857600 ] || { echo "WARNING: over Stalwart's 100 MiB MAX_APP_SIZE"; exit 1; }
