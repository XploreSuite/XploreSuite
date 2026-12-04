#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Build the browser (wasm + WebGPU) edition of office (snapshot of ibis-office v0.8.10, unmodified).
#
# Mirrors office/scripts/build-web.sh (v0.8.10) step by step, with three differences:
#   1. upstream's script calls scripts/check-web-sources.py and scripts/test-web.sh, which are NOT in the
#      public repository at v0.8.10, so it fails at its first step; those lint/test steps are skipped here.
#   2. Cargo's target dir is build/target (the workspace's one target dir), not upstream's target/dist.
#   3. No `rm -rf`: assets are synced in place with rsync.
# Output goes where upstream puts it: office/www/ (pkg/, assets/, *.js; gitignored; www/build-info.ts is gitignored by our root .gitignore).
#
#   tools/build-office-wasm.sh [--release|--fast]
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT/office"
source scripts/dist-profile.sh

WEB_TOOLCHAIN=nightly-2026-09-17   # keep in step with upstream scripts/build-web.sh
export RUSTUP_TOOLCHAIN="${RUSTUP_TOOLCHAIN:-$WEB_TOOLCHAIN}"
export CARGO_PROFILE_RELEASE_DEBUG="${CARGO_PROFILE_RELEASE_DEBUG:-0}" CARGO_INCREMENTAL="${CARGO_INCREMENTAL:-0}"
TARGET_DIR="$ROOT/build/target"
# The workspace's release profile is the server's; the WebAssembly has its own profiles (root Cargo.toml):
#   --release  office-web: what is shipped (opt-level "s" with opt-level 3 for the hot crates, whole-program
#              LTO, one codegen unit, panic=abort), then wasm-opt -Oz.
#   --fast     office-web-fast: the same without whole-program LTO (16 codegen units, incremental), for
#              day-to-day builds; no wasm-opt.
#   (none)     the dev profile.
PROFILE=debug
FLAGS=()
case "${1:-}" in
  --release) PROFILE=office-web; FLAGS=(--profile office-web) ;;
  --fast) PROFILE=office-web-fast; FLAGS=(--profile office-web-fast) ;;
  "") ;;
  *) echo "usage: tools/build-office-wasm.sh [--release|--fast]" >&2; exit 2 ;;
esac
# dist-profile.sh exports CARGO_PROFILE_RELEASE_*, which these profiles do not inherit through the
# environment (only the release profile reads them), so they keep their own settings.

REMAP="--remap-path-prefix=$HOME/.cargo/registry/src=crates.io --remap-path-prefix=$HOME/.cargo/git/checkouts=git --remap-path-prefix=$HOME/.rustup=rustup --remap-path-prefix=$ROOT=.. --remap-path-prefix=$ROOT/office=."   # last match wins
RUSTFLAGS="$REMAP" CARGO_TARGET_DIR="$TARGET_DIR" cargo rustc -p ibis-office-app --lib --crate-type cdylib --target wasm32-unknown-unknown ${FLAGS[@]+"${FLAGS[@]}"} -- \
  -C link-arg=-zstack-size=8388608

WASM="$TARGET_DIR/wasm32-unknown-unknown/$PROFILE/ibis_office_app.wasm"
# XploreSuite: no function-name or producers section in the shipped wasm (debug sections are dropped by default: no --keep-debug).
wasm-bindgen "$WASM" --out-dir www/pkg --target web --remove-name-section --remove-producers-section

if [[ "$PROFILE" == office-web ]]; then
  # binaryen's wasm-opt: on PATH, or the fixed install of ops/build-server/setup-toolchain.sh. The shipped
  # module must be optimised: no silent skip.
  WASM_OPT="$(command -v wasm-opt || true)"
  [[ -n "$WASM_OPT" ]] || for c in "$HOME"/.local/opt/binaryen-version_*/bin/wasm-opt; do [[ -x "$c" ]] && WASM_OPT="$c"; done
  [[ -n "$WASM_OPT" ]] || { echo "wasm-opt (binaryen) is not installed: ops/build-server/setup-toolchain.sh" >&2; exit 1; }
  before=$(wc -c < www/pkg/ibis_office_app_bg.wasm | tr -d " ")
  "$WASM_OPT" -Oz --strip-debug --strip-producers --enable-bulk-memory --enable-nontrapping-float-to-int \
    --enable-sign-ext --enable-mutable-globals \
    www/pkg/ibis_office_app_bg.wasm -o www/pkg/ibis_office_app_bg.wasm.opt
  mv -f www/pkg/ibis_office_app_bg.wasm.opt www/pkg/ibis_office_app_bg.wasm
  echo "wasm-opt -Oz: $before -> $(wc -c < www/pkg/ibis_office_app_bg.wasm | tr -d " ") bytes"
fi

# portable byte count (BSD `stat -f %z` and GNU `stat -c %s` differ)
wc -c < www/pkg/ibis_office_app_bg.wasm | tr -d " " > www/pkg/ibis_office_app_bg.wasm.size

[[ -x node_modules/.bin/tsc ]] || { echo "TypeScript is not installed; run: npm ci (in office)" >&2; exit 1; }
printf "export const APP_VERSION = '%s';\n" "$(awk -F'\t' '$1 == "wasm" { sub(/\r$/, "", $2); print $2 }' crates/build-version.txt)" > www/build-info.ts
node_modules/.bin/tsc -p www
{ head -n 3 www/office-host.ts; echo; grep -v '^// \(SPDX-License-Identifier\|Copyright (c)\|Additional terms\)' www/office-host.d.ts; } > www/office-host.d.ts.new
mv www/office-host.d.ts.new www/office-host.d.ts

ASSETS_DIR=$(CARGO_TARGET_DIR="$TARGET_DIR" cargo metadata --format-version 1 | python3 -c '
import json, os, sys
meta = json.load(sys.stdin)
pkg = next(p for p in meta["packages"] if p["name"] == "gpui-kit-assets")
print(os.path.join(os.path.dirname(pkg["manifest_path"]), "assets"))')
mkdir -p www/assets/icons www/assets/artborders
rsync -a "$ASSETS_DIR/icons/" www/assets/icons/
unzip -q -o crates/ibis-formats/data/artborders/OfficeOpenXML-WordprocessingMLArtBorders.zip -d www/assets/artborders
cp crates/ibis-formats/data/artborders/ECMA-NOTICE.txt www/assets/artborders/
# XploreSuite: the theme UI fonts as TTF (tools/office-ui-fonts.py; the editor fetches only the chosen theme's,
# <base>/assets/ui-fonts/<id>/<Family>-<weight>.ttf) and the engine's blank documents (/office/templates/blank.*;
# a native test checks they equal the engine's output), both committed under office/asset/.
if [ -d asset/ui-fonts ]; then mkdir -p www/assets/ui-fonts && rsync -a asset/ui-fonts/ www/assets/ui-fonts/; fi
if [ -d asset/templates ]; then mkdir -p www/templates && rsync -a asset/templates/ www/templates/; fi

echo "Built office/www/ ($PROFILE)."
