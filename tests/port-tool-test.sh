#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Self-contained test of tools/port-upstream.sh: apply, dry run and rollback.
#
#   tests/port-tool-test.sh
#
# Builds a synthetic world under build/port-tool-test/<timestamp>/ (never touches the real repo,
# the real mirrors or the network):
#   up/bulwark   a fake upstream mirror with tags v1 (base), v2 (clean change), v3 (a change to
#                the line XploreSuite patched locally) and v4 (adds a file and conflicts)
#   xs/          a fake XploreSuite repo: tools/port-upstream.sh and tests/license-check.sh from
#                this checkout, vendor/bulwark = v1 plus one local XploreSuite patch, committed
# Then checks:
#   1. --dry-run v1->v2 reports "would apply cleanly" and changes nothing
#   2. v1->v2 applies cleanly (exit 0), vendor/ has the upstream change and keeps our patch
#   3. --dry-run v2->v3 reports conflicts and changes nothing
#   4. v2->v3 conflicts: exit 1, conflict report names the file, vendor/ is byte-identical to
#      HEAD afterwards, the conflicted state is in a stash and a *.conflicts.diff
#   5. v2->v4 (new file + conflict): exit 1, the new file is not left behind in vendor/
# Prints one PASS/FAIL line per check and `port-tool-test: N passed, M failed`.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="$ROOT/build/port-tool-test/$(date +%Y%m%d-%H%M%S)-$$"
UP="$BASE/up"; XS="$BASE/xs"
mkdir -p "$UP/bulwark" "$XS/tools" "$XS/tests" "$XS/vendor"
LOG="$BASE/test.log"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
g() { git -c user.name=port-test -c user.email=port-test@localhost -c init.defaultBranch=main -c commit.gpgsign=false "$@"; }

# --- fake upstream ------------------------------------------------------------------------
cd "$UP/bulwark"
g init -q .
printf 'line 1\nline 2 upstream\nline 3\n' > app.txt
printf 'readme v1\n' > README.md
g add -A && g commit -q -m v1 && g tag v1
printf 'readme v2 (clean upstream change)\n' > README.md
g commit -q -am v2 && g tag v2
printf 'line 1\nline 2 CHANGED UPSTREAM in v3\nline 3\n' > app.txt
g commit -q -am v3 && g tag v3
g checkout -q v2 2>/dev/null
printf 'line 1\nline 2 CHANGED UPSTREAM in v4\nline 3\n' > app.txt
printf 'new upstream file\n' > added.txt
g add -A && g commit -q -m v4 && g tag v4
g checkout -q main 2>/dev/null

# --- fake XploreSuite repo -----------------------------------------------------------------
cp "$ROOT/tools/port-upstream.sh" "$XS/tools/"
cp "$ROOT/tests/license-check.sh" "$XS/tests/"
cd "$XS"
g init -q .
printf '/build/\n' > .gitignore
mkdir -p vendor/bulwark
g -C "$UP/bulwark" archive v1 | tar -x -C vendor/bulwark
g add -A && g commit -q -m "import bulwark v1"
printf 'line 1\nline 2 XPLORESUITE PATCH\nline 3\n' > vendor/bulwark/app.txt
g commit -q -am "our patch to app.txt"

port() { XPLORESUITE_UPSTREAM="$UP" ./tools/port-upstream.sh "$@" >>"$LOG" 2>&1; }
clean_vendor() { [ -z "$(git status --porcelain --untracked-files=all -- vendor/bulwark)" ]; }

# 1. dry run, clean
port --dry-run bulwark v1 v2; rc=$?
if [ $rc -eq 0 ] && tail -20 "$LOG" | grep -q "would apply cleanly" && clean_vendor; then ok "dry run v1->v2 reports clean, changes nothing"; else bad "dry run v1->v2 (rc=$rc)"; fi

# 2. clean apply keeps our patch
port bulwark v1 v2; rc=$?
if [ $rc -eq 0 ] && grep -q 'clean upstream change' vendor/bulwark/README.md && grep -q 'XPLORESUITE PATCH' vendor/bulwark/app.txt; then
    ok "apply v1->v2 cleanly, our patch kept"
else
    bad "apply v1->v2 (rc=$rc)"
fi
g add -A vendor && g commit -q -m "vendor(bulwark): v1 -> v2"

# 3. dry run, conflict
port --dry-run bulwark v2 v3; rc=$?
if [ $rc -ne 0 ] && tail -20 "$LOG" | grep -q -E "WITH CONFLICTS|would NOT apply" && clean_vendor; then ok "dry run v2->v3 reports conflict, changes nothing"; else bad "dry run v2->v3 (rc=$rc)"; fi

# 4. conflicted apply rolls back
stashes_before=$(git stash list | wc -l)
port bulwark v2 v3; rc=$?
stashes_after=$(git stash list | wc -l)
if [ $rc -ne 0 ] && clean_vendor && grep -q 'XPLORESUITE PATCH' vendor/bulwark/app.txt \
   && tail -40 "$LOG" | grep -q 'conflict: vendor/bulwark/app.txt' \
   && [ "$stashes_after" -gt "$stashes_before" ] && git stash show -p stash@{0} | grep -q 'CHANGED UPSTREAM in v3' \
   && ls build/port/*.conflicts.diff >/dev/null 2>&1; then
    ok "conflicted apply v2->v3 rolled back; conflict reported; state kept in stash + .conflicts.diff"
else
    bad "conflicted apply v2->v3 rollback (rc=$rc, stashes $stashes_before->$stashes_after)"
fi

# 5. conflict plus a new file: nothing left behind
port bulwark v2 v4; rc=$?
if [ $rc -ne 0 ] && clean_vendor && [ ! -e vendor/bulwark/added.txt ] && git stash show --include-untracked --name-only stash@{0} 2>/dev/null | grep -q 'added.txt'; then
    ok "conflicted apply v2->v4 with a new file rolled back completely"
else
    bad "conflicted apply v2->v4 rollback (rc=$rc)"
fi

echo "port-tool-test: log $LOG"
echo "port-tool-test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
