#!/bin/sh
# SPDX-License-Identifier: AGPL-3.0-only
#
# Regenerate NOTICE and THIRD_PARTY_LICENSES at the repository root.
#
# Usage:
#   tools/gen-notices.sh            write NOTICE and THIRD_PARTY_LICENSES
#   tools/gen-notices.sh --check    exit 1 if either file is out of date (CI)
#   tools/gen-notices.sh --online   allow cargo to download crates missing from ~/.cargo
#
# Works offline from the cargo registry/git cache and the npm cache (~/.npm/_cacache).
# Output is deterministic (sorted, no timestamps), so re-running gives no diff.
# Run it after any change to Cargo.lock, web/package-lock.json, office/package-lock.json, UPSTREAM.md
# or the vendored NOTICE files, and commit both files. Details: tools/gen_notices.py.
set -eu
here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
exec python3 -I "$here/gen_notices.py" "$@"
