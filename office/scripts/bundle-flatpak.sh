#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Copyright (c) ibis inc.
# Additional terms under AGPL-3.0 section 7(b): see NOTICE.
# Build the Linux version as a single-file Flatpak bundle,
# target/dist/xploresuite-office-<version>-Linux-<arch>.flatpak, with its SHA-256
# beside it (.sha256).
#
#   scripts/bundle-flatpak.sh            debug build
#   scripts/bundle-flatpak.sh --release  release build
#
# Like scripts/bundle-linux.sh, only the xploresuite-office binary, icons, desktop/metainfo
# files, ECMA-376 art borders data, and third-party license notices are placed in
# /app. No external shared libraries (.so) are bundled inside the Flatpak.
set -euo pipefail
cd "$(dirname "$0")/.."
# The distribution keeps the release defaults (no incremental, default LTO); Cargo.toml's release profile is for development.
source scripts/dist-profile.sh

PROFILE=debug
FLAGS=()
if [[ "${1:-}" == "--release" ]]; then PROFILE=release; FLAGS=(--release); fi

ARCH=$(uname -m)
case "$ARCH" in
  x86_64|aarch64) ;;
  arm64) ARCH=aarch64 ;;
  *) echo "unsupported architecture for Flatpak: $ARCH" >&2; exit 1 ;;
esac

REMAP="--remap-path-prefix=$HOME/.cargo/registry/src=crates.io --remap-path-prefix=$HOME/.cargo/git/checkouts=git --remap-path-prefix=$HOME/.rustup=rustup --remap-path-prefix=$(pwd)=."
RUSTFLAGS="$REMAP" CARGO_TARGET_DIR=target/dist cargo build ${FLAGS[@]+"${FLAGS[@]}"} --locked -p ibis-office-app

VERSION=$(awk -F'\t' '$1 == "Linux" { sub(/\r$/, "", $2); print $2 }' crates/build-version.txt)
[[ -n $VERSION ]] || { echo "build-version.txt has no Linux line" >&2; exit 1; }

WORK=target/dist/flatpak
STAGE="$WORK/staged"
rm -rf "$WORK"
mkdir -p \
  "$STAGE/bin" \
  "$STAGE/share/applications" \
  "$STAGE/share/metainfo" \
  "$STAGE/share/xploresuite-office/artborders" \
  "$STAGE/share/doc/xploresuite-office"

# The cargo binary is ibisOffice; the package calls it xploresuite-office.
strip -o "$STAGE/bin/xploresuite-office" "target/dist/$PROFILE/ibisOffice"

# Desktop entry with Icon and StartupWMClass matching the Flatpak application ID (io.github.XploreSuite.Office; the app takes
# its window class from FLATPAK_ID).
sed -e 's/^Icon=xploresuite-office$/Icon=io.github.XploreSuite.Office/' \
  -e 's/^StartupWMClass=xploresuite-office$/StartupWMClass=io.github.XploreSuite.Office/' \
  crates/ibis-office-app/linux/ibisoffice.desktop \
  > "$STAGE/share/applications/io.github.XploreSuite.Office.desktop"

cp crates/ibis-office-app/linux/jp.ne.ibis.ibisOffice.metainfo.xml \
  "$STAGE/share/metainfo/io.github.XploreSuite.Office.metainfo.xml"

# The product's mark, made from brand/brand.json by tools/apply-brand.py (favicon-16/32/48, icon-24/256).
ICONS=../brand/dist/xploresuite
icon_png() { case $1 in 16|32|48) echo "$ICONS/favicon-$1.png" ;; *) echo "$ICONS/icon-$1.png" ;; esac; }
for size in 16 24 32 48 256; do
  mkdir -p "$STAGE/share/icons/hicolor/${size}x${size}/apps"
  cp "$(icon_png "$size")" \
    "$STAGE/share/icons/hicolor/${size}x${size}/apps/io.github.XploreSuite.Office.png"
done

cp crates/ibis-formats/data/artborders/OfficeOpenXML-WordprocessingMLArtBorders.zip \
  crates/ibis-formats/data/artborders/ECMA-NOTICE.txt \
  "$STAGE/share/xploresuite-office/artborders/"

python3 scripts/gen-web-licenses.py linux
DOC="$STAGE/share/doc/xploresuite-office"
# The licence files are in publish/ here, at the top in the public repository (GitHub).
LIC=publish; [[ -f $LIC/LICENSE ]] || LIC=.
cp "$LIC/LICENSE" "$DOC/LICENSE"
cp "$LIC/COMMERCIAL-LICENSE.md" "$DOC/COMMERCIAL-LICENSE.md"
[[ -f $LIC/NOTICE ]] && cp "$LIC/NOTICE" "$DOC/NOTICE"
cp crates/ibis-office-app/linux/license.md "$DOC/third-party-licenses.md"
cp crates/ibis-office-render/fonts/carlito/OFL.txt "$DOC/Carlito-OFL.txt"

cp crates/ibis-office-app/linux/jp.ne.ibis.ibisOffice.yml "$WORK/io.github.XploreSuite.Office.yml"

(
  cd "$WORK"
  flatpak-builder --force-clean --repo=repo build-dir io.github.XploreSuite.Office.yml
)

# Verify that no shared libraries (.so) were bundled into /app.
so_files=$(find "$WORK/build-dir/files" -name '*.so' -o -name '*.so.*' || true)
if [[ -n "$so_files" ]]; then
  echo "STOP: unexpected shared libraries found in Flatpak /app:" >&2
  echo "$so_files" >&2
  exit 1
fi

OUT="target/dist/xploresuite-office-$VERSION-Linux-$ARCH.flatpak"
rm -f "$OUT"
flatpak build-bundle "$WORK/repo" "$OUT" io.github.XploreSuite.Office \
  --runtime-repo=https://dl.flathub.org/repo/flathub.flatpakrepo

(cd target/dist && sha256sum "$(basename "$OUT")" > "$(basename "$OUT").sha256")
ls -l "$OUT"
cat "$OUT.sha256"
