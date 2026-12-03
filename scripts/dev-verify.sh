#!/bin/sh
# Check the running local XploreSuite stack. The checks live in dev-verify.py so that
# no password ever appears on a command line (curl -u would show it in `ps`).
exec python3 -I "$(cd "$(dirname "$0")" && pwd)/dev-verify.py" "$@"
