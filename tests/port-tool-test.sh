#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Self-contained test of tools/port-upstream.sh and tools/upstream-map.py: path mapping, apply,
# dry run, merge-by-hand files and rollback.
#
#   tests/port-tool-test.sh
#
# Builds a synthetic world under build/port-tool-test/<timestamp>/ (never touches the real repo,
# the real mirrors or the network):
#   up/bulwark   a fake upstream mirror with tags v1 (base), v2 (clean change, one of them in a
#                sub-folder that lives elsewhere in XploreSuite, one in a merge-by-hand file),
#                v3 (a change to the line XploreSuite patched locally) and v4 (adds a file and
#                conflicts)
#   xs/          a fake XploreSuite repo: tools/port-upstream.sh, tools/upstream-map.py and
#                tests/license-check.sh from this checkout, and an upstream-map.toml mapping
#                bulwark "" -> web/, "lib/" -> web/src/lib/, "package.json" -> merge into
#                package.json at the root; web/ = v1 (mapped) plus one local patch, committed
# Then checks:
#   0. the real upstream-map.toml is valid and maps the known prefixes as documented
#   1. --dry-run v1->v2 reports "would apply cleanly" and changes nothing
#   2. v1->v2 applies cleanly (exit 0): the upstream change lands at the mapped paths
#      (web/README.md, web/src/lib/util.txt), our patch is kept, the merge-by-hand file is listed
#      and its hunk saved to *.manual.patch, not applied
#   3. --dry-run v2->v3 reports conflicts and changes nothing
#   4. v2->v3 conflicts: exit 1, conflict report names our path, the tree is byte-identical to
#      HEAD afterwards, the conflicted state is in a stash and a *.conflicts.diff
#   5. v2->v4 (new file + conflict): exit 1, the new file is not left behind
# Prints one PASS/FAIL line per check and `port-tool-test: N passed, M failed`.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BASE="$ROOT/build/port-tool-test/$(date +%Y%m%d-%H%M%S)-$$"
UP="$BASE/up"; XS="$BASE/xs"
mkdir -p "$UP/bulwark" "$XS/tools" "$XS/tests"
LOG="$BASE/test.log"
pass=0; fail=0
ok()  { echo "PASS  $1"; pass=$((pass+1)); }
bad() { echo "FAIL  $1"; fail=$((fail+1)); }
g() { git -c user.name=port-test -c user.email=port-test@localhost -c init.defaultBranch=main -c commit.gpgsign=false "$@"; }

# --- 0. the real map ------------------------------------------------------------------------
M=(python3 -I "$ROOT/tools/upstream-map.py")
got="$("${M[@]}" ours stalwart crates/main/Cargo.toml Cargo.toml Cargo.lock .cargo/config.toml 2>&1 | tr '\n' '|')"
want="server/crates/main/Cargo.toml|merge:Cargo.toml|skip:one Cargo.lock for the whole workspace (root); regenerate with cargo after a port|.cargo/config.toml|"
if "${M[@]}" check >/dev/null && [ "$got" = "$want" ] \
   && [ "$("${M[@]}" ours bulwark 'app/(main)/layout.tsx')" = 'web/app/(main)/layout.tsx' ] \
   && [ "$("${M[@]}" upstream stalwart server/crates/main/src/main.rs)" = crates/main/src/main.rs ]; then
    ok "upstream-map.toml valid; stalwart/bulwark paths map both ways"
else
    bad "upstream-map.toml mapping (got: $got)"
fi

# --- fake upstream ------------------------------------------------------------------------
cd "$UP/bulwark"
g init -q .
mkdir -p lib
printf 'line 1\nline 2 upstream\nline 3\n' > app.txt
printf 'readme v1\n' > README.md
printf 'util v1\n' > lib/util.txt
printf '{"name":"up","version":"1"}\n' > package.json
g add -A && g commit -q -m v1 && g tag v1
printf 'readme v2 (clean upstream change)\n' > README.md
printf 'util v2 (moved folder)\n' > lib/util.txt
printf '{"name":"up","version":"2"}\n' > package.json
g commit -q -am v2 && g tag v2
printf 'line 1\nline 2 CHANGED UPSTREAM in v3\nline 3\n' > app.txt
g commit -q -am v3 && g tag v3
g checkout -q v2 2>/dev/null
printf 'line 1\nline 2 CHANGED UPSTREAM in v4\nline 3\n' > app.txt
printf 'new upstream file\n' > added.txt
g add -A && g commit -q -m v4 && g tag v4
g checkout -q main 2>/dev/null

# --- fake XploreSuite repo -----------------------------------------------------------------
cp "$ROOT/tools/port-upstream.sh" "$ROOT/tools/upstream-map.py" "$XS/tools/"
cp "$ROOT/tests/license-check.sh" "$XS/tests/"
cd "$XS"
g init -q .
printf '/build/\n' > .gitignore
cat > upstream-map.toml <<'TOML'
[bulwark]
tag = "v1"

[[bulwark.path]]
upstream = ""
ours = "web/"

[[bulwark.path]]
upstream = "lib/"
ours = "web/src/lib/"

[[bulwark.path]]
upstream = "package.json"
merge = "package.json"
TOML
mkdir -p web/src/lib
g -C "$UP/bulwark" archive v1 -- . ':!lib' ':!package.json' | tar -x -C web
g -C "$UP/bulwark" archive v1 -- lib | tar -x -C web/src
printf '{"name":"xploresuite","workspaces-merged-by-hand":true}\n' > package.json
g add -A && g commit -q -m "import bulwark v1 (mapped)"
printf 'line 1\nline 2 XPLORESUITE PATCH\nline 3\n' > web/app.txt
g commit -q -am "our patch to app.txt"

port() { XPLORESUITE_UPSTREAM="$UP" ./tools/port-upstream.sh "$@" >>"$LOG" 2>&1; }
clean_tree() { [ -z "$(git status --porcelain --untracked-files=all -- web package.json)" ]; }

# 1. dry run, clean
port --dry-run bulwark v1 v2; rc=$?
if [ $rc -eq 0 ] && tail -30 "$LOG" | grep -q "would apply cleanly" && clean_tree; then ok "dry run v1->v2 reports clean, changes nothing"; else bad "dry run v1->v2 (rc=$rc)"; fi

# 2. clean apply keeps our patch, lands at mapped paths, leaves the merge-by-hand file alone
port bulwark v1 v2; rc=$?
if [ $rc -eq 0 ] && grep -q 'clean upstream change' web/README.md && grep -q 'XPLORESUITE PATCH' web/app.txt \
   && grep -q 'util v2 (moved folder)' web/src/lib/util.txt && [ ! -e web/lib/util.txt ] \
   && grep -q 'workspaces-merged-by-hand' package.json && [ ! -e web/package.json ] \
   && tail -30 "$LOG" | grep -q 'merge by hand package.json -> package.json' \
   && grep -q '"version":"2"' build/port/*v1..v2*.manual.patch; then
    ok "apply v1->v2 cleanly at mapped paths, our patch kept, merge-by-hand hunk saved not applied"
else
    bad "apply v1->v2 (rc=$rc)"
fi
g add -A web && g commit -q -m "upstream(bulwark): v1 -> v2"

# 3. dry run, conflict
port --dry-run bulwark v2 v3; rc=$?
if [ $rc -ne 0 ] && tail -30 "$LOG" | grep -q -E "WITH CONFLICTS|would NOT apply" && clean_tree; then ok "dry run v2->v3 reports conflict, changes nothing"; else bad "dry run v2->v3 (rc=$rc)"; fi

# 4. conflicted apply rolls back
stashes_before=$(git stash list | wc -l)
port bulwark v2 v3; rc=$?
stashes_after=$(git stash list | wc -l)
if [ $rc -ne 0 ] && clean_tree && grep -q 'XPLORESUITE PATCH' web/app.txt \
   && tail -40 "$LOG" | grep -q 'conflict: web/app.txt' \
   && [ "$stashes_after" -gt "$stashes_before" ] && git stash show -p stash@{0} | grep -q 'CHANGED UPSTREAM in v3' \
   && ls build/port/*.conflicts.diff >/dev/null 2>&1; then
    ok "conflicted apply v2->v3 rolled back; conflict reported; state kept in stash + .conflicts.diff"
else
    bad "conflicted apply v2->v3 rollback (rc=$rc, stashes $stashes_before->$stashes_after)"
fi

# 5. conflict plus a new file: nothing left behind
port bulwark v2 v4; rc=$?
if [ $rc -ne 0 ] && clean_tree && [ ! -e web/added.txt ] && git stash show --include-untracked --name-only stash@{0} 2>/dev/null | grep -q 'added.txt'; then
    ok "conflicted apply v2->v4 with a new file rolled back completely"
else
    bad "conflicted apply v2->v4 rollback (rc=$rc)"
fi

echo "port-tool-test: log $LOG"
echo "port-tool-test: $pass passed, $fail failed"
[ "$fail" -eq 0 ]
