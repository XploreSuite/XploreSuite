#!/bin/sh
# Package the office web build (office/www, made by
# tools/build-office-wasm.sh) as an application bundle of the server (content-hashed and precompressed by
# tools/bundle-finish.mjs):
#   build/web/xploresuite-office.zip
# Only runtime files go in (no .ts/.d.ts sources, tests or tsconfig), and no comments in the JavaScript.
# Before zipping, tools/stage-office-resources.py stages the sounds and fonts the
# app fetches on demand into www/assets/resources/ (no third-party fetch); after,
# tools/add-notices-to-bundle.sh adds LICENSE, NOTICE and THIRD_PARTY_LICENSES.
# Size: tests/size-budgets.json (office_zip) is the gate. The server's 100 MiB MAX_APP_SIZE applies only to a
# bundle installed from a URL; the bundles embedded in the binary are not fetched and have no such limit.
set -eu

ROOT=$(cd "$(dirname "$0")/.." && pwd)
WWW="$ROOT/office/www"
OUT="$ROOT/build/web"
META="$OUT/office-meta"
VERSION=$(sed -n "s/^export const APP_VERSION = '\(.*\)';$/\1/p" "$WWW/build-info.js")
[ -n "$VERSION" ] || { echo "cannot read APP_VERSION from $WWW/build-info.js"; exit 1; }
# The bundle's version (its manifest) is the product's: brand/brand.json "version". VERSION above, the editor's own, stays
# in loader-manifest.json, which the loader compares with the editor it runs.
PRODUCT_VERSION=$(python3 -I -c 'import json, sys; print(json.load(open(sys.argv[1], encoding="utf-8"))["version"])' "$ROOT/brand/brand.json")
[ -n "$PRODUCT_VERSION" ] || { echo "cannot read version from brand/brand.json"; exit 1; }

python3 -I "$ROOT/tools/stage-office-resources.py"

mkdir -p "$META"
printf '{"id":"xploresuite-office","version":"%s"}\n' "$PRODUCT_VERSION" >"$META/xploresuite-app.json"
# The server answers any unknown path under an app prefix with index.html and
# HTTP 200. The loader treats a missing loader-manifest.json (404) as "fetch
# the wasm as one file" but rejects a non-JSON one, so ship a manifest that
# lists no parts and no font subsets: same behaviour as a 404.
printf '{"schema":1,"app":"%s","files":[],"subsets":{"schema":0,"note":"No parts and no font subsets in this bundle: the loader fetches pkg/ibis_office_app_bg.wasm as one file. Present because the server answers unknown paths under an app prefix with index.html (200), which the loader would reject as a non-JSON manifest."}}\n' "$VERSION" >"$META/loader-manifest.json"

# Every JavaScript file of the bundle, without comments (licence banners included: the licences ship as LICENSE, NOTICE
# and THIRD_PARTY_LICENSES at the zip root). tsc reads each file and writes it back without comments; it runs on copies in
# a folder of their own, so that an import of ./x.js is not resolved to the x.ts beside it in www/. tsc puts "use strict"
# at the top of a classic script (boot.js, xploresuite/*.js), which would change what it means: that line is taken away
# again unless the file had it.
TSC="$ROOT/office/node_modules/.bin/tsc"
[ -x "$TSC" ] || { echo "TypeScript is not installed; run: npm ci (in office)"; exit 1; }
JS_IN="$OUT/office-js-in"
JS_OUT="$OUT/office-js"
JS_LIST="$META/js-files.txt"
(cd "$WWW" && { ls boot.js build-info.js chunked-fetch.js host-loader.js office-host.js main.js storage-migrate.js subset-fetch.js; \
  find pkg assets xploresuite -type f -name '*.js'; } | LC_ALL=C sort) >"$JS_LIST"
mkdir -p "$JS_IN" "$JS_OUT"
while IFS= read -r f; do
  mkdir -p "$JS_IN/$(dirname "$f")"
  cp "$WWW/$f" "$JS_IN/$f"
done <"$JS_LIST"
(cd "$JS_IN" && xargs "$TSC" --allowJs --removeComments --noCheck --skipLibCheck --strict false --target esnext \
  --module preserve --rootDir . --outDir "$JS_OUT" <"$JS_LIST")
python3 -I - "$JS_IN" "$JS_OUT" "$JS_LIST" <<'PY'
import os, re, sys
src, out, listing = sys.argv[1:4]
STRICT = re.compile(r"""\A\s*['"]use strict['"];?[ \t]*\r?\n?""")
bad = []
for f in open(listing, encoding="utf-8").read().split():
    a, b = os.path.join(src, f), os.path.join(out, f)
    text = open(b, encoding="utf-8").read()
    if STRICT.match(text) and not STRICT.match(open(a, encoding="utf-8").read()):
        text = STRICT.sub("", text, count=1)
        with open(b + ".new", "w", encoding="utf-8") as w:
            w.write(text)
        os.replace(b + ".new", b)
    if re.search(r"/\*!|@license|@preserve", text):
        bad.append(f)
    if os.path.getsize(b) == 0 and os.path.getsize(a) > 0:
        bad.append(f + " (empty)")
if bad:
    sys.exit("package-office: comments left in " + ", ".join(bad))
PY

# The bundle's files, staged in a fresh folder (nothing is deleted; old stages stay under office-stage/):
# the runtime files of www/, the JavaScript without comments over them, and the two manifests.
STAGE="$OUT/office-stage/$(date -u +%Y%m%dT%H%M%SZ)-$$"
mkdir -p "$STAGE"
TOPS="index.html license.md pkg assets xploresuite"
[ -d "$WWW/templates" ] && TOPS="$TOPS templates"
# shellcheck disable=SC2086
(cd "$WWW" && find $TOPS -type f ! -name '*.js' ! -name '*.d.ts' ! -name '.DS_Store' ! -name '*.mark-sha256' -print0 \
  | xargs -0 -I{} sh -c 'mkdir -p "$1/$(dirname "$2")" && cp -p "$2" "$1/$2"' _ "$STAGE" {})
(cd "$JS_OUT" && while IFS= read -r f; do mkdir -p "$STAGE/$(dirname "$f")"; cp -p "$f" "$STAGE/$f"; done <"$JS_LIST")
cp -p "$META/xploresuite-app.json" "$META/loader-manifest.json" "$STAGE/"
# Content-hashed names for the scripts, styles and the WebAssembly (kept a year by browsers; the page is
# revalidated), module preloads in the page, and .br/.gz beside every compressible file (sent with
# Content-Encoding). office-host.js keeps its name: the web app imports it by that name. Files over 1 MiB (the
# WebAssembly, the CJK fonts) ship as .br only; the server restores the plain file and a gzip copy when it unpacks.
node "$ROOT/tools/bundle-finish.mjs" "$STAGE" --hash --keep office-host.js --preload index.html --precompress \
  --br-only-over 1048576 --report "$META/bundle-finish.json"

NEW="$OUT/xploresuite-office.zip.new"
[ ! -e "$NEW" ] || { echo "$NEW exists from an earlier run; move it away first"; exit 1; }
# Already compressed members (.br, .gz, the precompressed copies) are stored, not deflated again.
(cd "$STAGE" && zip -q -9 -r -n .br:.gz:.png:.ogg:.woff2:.jpg "$NEW" .)
"$ROOT/tools/add-notices-to-bundle.sh" "$NEW"
mv -f "$NEW" "$OUT/xploresuite-office.zip"

SIZE=$(wc -c <"$OUT/xploresuite-office.zip" | tr -d ' ')
echo "wrote $OUT/xploresuite-office.zip ($SIZE bytes, version $PRODUCT_VERSION, editor $VERSION)"
# Over 100 MiB it can still be embedded, but no longer installed from a URL: say so (the size budget is the gate).
[ "$SIZE" -le 104857600 ] || echo "note: over 100 MiB, so it can be embedded in the binary but not installed from a URL (MAX_APP_SIZE)"
