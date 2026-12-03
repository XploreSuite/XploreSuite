#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
#
# Add the licence notices to a release zip.
#
# Usage:
#   tools/add-notices-to-bundle.sh <bundle.zip>
#
# Puts the repository's LICENSE, NOTICE and THIRD_PARTY_LICENSES at the root of the zip
# (zip -j, so no directory part). Idempotent: an existing copy of any of the three at the
# zip root is replaced, so running it twice gives the same zip contents. Fails with a
# clear message if the zip, one of the three files, or the zip/unzip tools are missing.
# Regenerate NOTICE and THIRD_PARTY_LICENSES first (tools/gen-notices.sh --check).
# POSIX sh; works with the zip/unzip shipped on macOS and on Linux distributions.
set -eu

usage() { echo "usage: $0 <bundle.zip>" >&2; exit 2; }
die() { echo "add-notices-to-bundle: $*" >&2; exit 1; }

[ $# -eq 1 ] || usage
zipfile=$1
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
root=$(dirname -- "$here")

command -v zip >/dev/null 2>&1 || die "zip not found in PATH"
command -v unzip >/dev/null 2>&1 || die "unzip not found in PATH"
[ -f "$zipfile" ] || die "no such zip file: $zipfile"
unzip -tq "$zipfile" >/dev/null 2>&1 || die "not a valid zip archive: $zipfile"

for f in LICENSE NOTICE THIRD_PARTY_LICENSES; do
    [ -f "$root/$f" ] || die "missing $root/$f (run tools/gen-notices.sh)"
    [ -s "$root/$f" ] || die "empty $root/$f"
done

# zip -j replaces an entry with the same name at the archive root, so a re-run updates
# the files in place instead of adding duplicates. -X: no extra attributes (uid/gid).
zip -q -j -X "$zipfile" "$root/LICENSE" "$root/NOTICE" "$root/THIRD_PARTY_LICENSES" \
    || die "zip failed for $zipfile"

# Verify: each file is present exactly once at the root.
listing=$(unzip -Z1 "$zipfile") || die "cannot list $zipfile"
for f in LICENSE NOTICE THIRD_PARTY_LICENSES; do
    n=$(printf '%s\n' "$listing" | grep -cx "$f" || true)
    [ "$n" = 1 ] || die "$f appears $n times at the root of $zipfile"
done
echo "add-notices-to-bundle: added LICENSE, NOTICE, THIRD_PARTY_LICENSES to $zipfile"
