#!/bin/sh
# XploreSuite protocol end-to-end tests against a throwaway Stalwart instance.
#
#   tests/e2e/run.sh                 # all tests
#   tests/e2e/run.sh imap_login_select_fetch caldav_put_get_event   # a subset
#
# Env: XS_TEST_BIN (server binary, default $ROOT/bin/xploresuite-test),
#      XS_E2E_PORT_BASE (first of 10 ports on 127.0.0.1, default 31400).
# See tests/e2e/README.md.
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
ROOT=$(cd "$HERE/../.." && pwd)
XS_E2E_ROOT=$ROOT
export XS_E2E_ROOT
exec python3 -I "$HERE/e2e.py" "$@"
