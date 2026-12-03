#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Brand gate: no upstream product name (Stalwart, Bulwark, bulwarkmail, ibisOffice, "ibis inc",
# stalw.art) where a user or an outside party can see it. The checks, the allow-list (each entry
# with its reason) and the live-session details are in tests/brand_check.py.
#
#   tests/brand-check.sh                    # locales + built bundles + live instance A + office hook
#   tests/brand-check.sh --only locales,bundles
#   tests/brand-check.sh --bundle-dir DIR   # zips other than build/apps/
#
# Environment:
#   XS_BRAND_PORTS     override instance A's 127.0.0.1 ports, e.g. "http=8080,smtp=10025,imap=10993"
#   XS_BRAND_MAX_SHOW  findings printed in full (default 40)
#
# The live part talks to 127.0.0.1 only and is reported SKIPPED (not passed) when the server isn't
# running or run/credentials.env is rejected; it makes one authentication attempt per run. It keeps
# one test event and one test contact (uid xs-brand-check-*) in anita's account and reuses them.
# Exit status: 0 = no finding, 1 = findings, 2 = usage.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
exec python3 -I "$ROOT/tests/brand_check.py" "$@"
