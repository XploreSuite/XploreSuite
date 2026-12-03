#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Produce an AGPL-only tree of an upstream Stalwart WebUI ref: remove every Stalwart Enterprise
# (LicenseRef-SEL only) file, every SEL snippet in dual-licensed files and the SEL licence text,
# then prove the result still type-checks and builds.
#
#   tools/strip-webui-enterprise.sh <ref>          e.g. v2.1.2
#   XPLORESUITE_SKIP_BUILD=1 tools/strip-webui-enterprise.sh <ref>   (skip npm ci + build)
#
# Works ONLY in the local mirror (default /Users/mithun/Projects/xploresuite-upstream/webui,
# override with XPLORESUITE_UPSTREAM=<dir containing webui/>), in a fresh git worktree under
# <upstream>/worktrees/. It never touches the XploreSuite repo. The result is committed on the
# mirror branch `xploresuite-stripped/<ref>` (one commit on top of <ref>); if that branch already
# exists and sits on <ref>, it is reused. The last line of stdout is the stripped commit SHA.
#
# How upstream marks SEL code (REUSE / SPDX, checked for v2.1.2):
#   - SEL-only files carry `SPDX-License-Identifier: LicenseRef-SEL` as their file header
#     (src/features/dashboard/**, src/features/tracing/**, src/extensions/pages.sel.ts).
#   - Dual files (`AGPL-3.0-only OR LicenseRef-SEL`) wrap SEL-only lines in
#     `// SPDX-SnippetBegin` ... `// SPDX-License-Identifier: LicenseRef-SEL` ... `// SPDX-SnippetEnd`.
#   - LICENSES/LicenseRef-SEL.txt holds the licence text.
#   There is no build-time switch; the SEL pages are wired in through those snippets only.
#
# Steps:
#   1. remove SEL snippets (SnippetBegin..SnippetEnd blocks whose identifier is SEL-only)
#   2. remove files whose first SPDX identifier is SEL-only
#   3. remove LICENSES/LicenseRef-SEL.txt
#   4. stop if any import still points at a removed file
#   5. npm ci + npm run typecheck + npm run build in the worktree (unless XPLORESUITE_SKIP_BUILD=1)
#   6. tests/license-check.sh on the result; must pass
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UPSTREAM="${XPLORESUITE_UPSTREAM:-$(cd "$ROOT/.." && pwd)/xploresuite-upstream}"
MIRROR="$UPSTREAM/webui"
log() { echo "strip-webui: $*" >&2; }

[ $# -eq 1 ] || { sed -n '3,15p' "$0" >&2; exit 2; }
REF="$1"
[ -d "$MIRROR/.git" ] || { log "no WebUI mirror at $MIRROR"; exit 2; }
case "$(cd "$MIRROR" && pwd)/" in "$ROOT"/*) log "mirror must be outside the XploreSuite repo"; exit 2;; esac

if ! COMMIT="$(git -C "$MIRROR" rev-parse -q --verify "$REF^{commit}")"; then
    log "$REF not in mirror; fetching tags from origin"
    git -C "$MIRROR" fetch -q origin --tags
    COMMIT="$(git -C "$MIRROR" rev-parse --verify "$REF^{commit}")"
fi
SAFE="$(printf '%s' "$REF" | tr -c 'A-Za-z0-9._-' '_')"
BRANCH="xploresuite-stripped/$SAFE"

if existing="$(git -C "$MIRROR" rev-parse -q --verify "refs/heads/$BRANCH")"; then
    if [ "$(git -C "$MIRROR" rev-parse "$existing^")" = "$COMMIT" ]; then
        log "reusing $BRANCH ($existing) for $REF ($COMMIT)"
        echo "$existing"; exit 0
    fi
    log "branch $BRANCH exists but is not based on $REF ($COMMIT); rename it (git branch -m) and re-run"
    exit 1
fi

mkdir -p "$UPSTREAM/worktrees"
WT="$UPSTREAM/worktrees/webui-strip-$SAFE-$(date +%Y%m%d-%H%M%S)"
log "worktree $WT at $REF ($COMMIT)"
git -C "$MIRROR" worktree add -q --detach "$WT" "$COMMIT"
cd "$WT"

SEL_RE='^[[:space:]]*(//+|#+|/?\*+)?[[:space:]]*SPDX-License-Identifier:[[:space:]]*LicenseRef-SEL[[:space:]]*(\*/)?[[:space:]]*$'
before="$( (git ls-files -z | xargs -0 grep -I -c -E "$SEL_RE" -- 2>/dev/null || true) | awk -F: '{s+=$NF} END{print s+0}')"
log "SEL-only SPDX lines before strip: $before"

# 1. SEL snippets in dual-licensed files. A snippet is cut only if its identifier is SEL-only;
#    an unterminated snippet or an SEL identifier outside a snippet in a dual file stops the run.
python3 -I - <<'PY' >&2
import re, subprocess
SEL = re.compile(r'^\s*(//+|#+|/?\*+)?\s*SPDX-License-Identifier:\s*LicenseRef-SEL\s*(\*/)?\s*$')
ANY_ID = re.compile(r'SPDX-License-Identifier:\s*(.*?)\s*(\*/)?\s*$')
files = subprocess.run(["git", "ls-files", "-z"], capture_output=True, check=True).stdout.decode().split("\0")
total = 0
for f in files:
    if not f: continue
    try:
        lines = open(f, encoding="utf-8").read().split("\n")
    except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError):
        continue
    if not any("SPDX-SnippetBegin" in l for l in lines):
        continue
    first = next((ANY_ID.search(l).group(1) for l in lines if ANY_ID.search(l)), "")
    if SEL.match("// SPDX-License-Identifier: " + first):
        continue  # SEL-only file, removed whole in step 2
    out, i, cut = [], 0, 0
    while i < len(lines):
        if "SPDX-SnippetBegin" in lines[i]:
            j = i
            while j < len(lines) and "SPDX-SnippetEnd" not in lines[j]:
                j += 1
            if j == len(lines):
                raise SystemExit(f"{f}:{i+1}: SPDX-SnippetBegin without SnippetEnd; strip by hand")
            block = lines[i:j+1]
            if any(SEL.match(l) for l in block):
                cut += 1
                i = j + 1
                continue
        out.append(lines[i]); i += 1
    if any(SEL.match(l) for l in out):
        raise SystemExit(f"{f}: SEL identifier outside a snippet in a dual-licensed file; strip by hand")
    if cut:
        open(f, "w", encoding="utf-8").write("\n".join(out))
        print(f"  {f}: {cut} SEL snippet(s) removed")
        total += cut
print(f"  {total} SEL snippets removed")
PY

# 2. SEL-only files
REMOVED=()
while IFS= read -r f; do
    [ -n "$f" ] || continue
    first="$(grep -m1 -E 'SPDX-License-Identifier:' "$f")"
    if printf '%s\n' "$first" | grep -q -E "$SEL_RE"; then
        log "removing SEL-only file $f"
        git rm -q -- "$f"
        REMOVED+=("$f")
    else
        log "SEL identifier left in dual file $f after snippet removal (strip it by hand, then re-run)"
        exit 1
    fi
done < <(git ls-files -z | xargs -0 grep -I -l -E "$SEL_RE" -- 2>/dev/null || true)

# 3. SEL licence text
while IFS= read -r f; do git rm -q -- "$f"; done < <(git ls-files | grep -E '(^|/)LicenseRef-SEL\.txt$' || true)

# 4. dangling imports of removed modules (by '@/...' alias path without extension)
dangling=""
for f in "${REMOVED[@]}"; do
    mod="@/${f#src/}"; mod="${mod%.*}"
    hits="$(git grep -n -F "'$mod'" -- 'src' 2>/dev/null || true)"
    [ -n "$hits" ] && dangling+="$hits"$'\n'
done
if [ -n "$(printf '%s' "$dangling" | grep -v '^$' || true)" ]; then
    log "imports still point at removed SEL files:"; printf '%s' "$dangling" >&2; exit 1
fi

git add -A
git -c user.name="XploreSuite strip" -c user.email="xploresuite@localhost" commit -q \
    -m "xploresuite: remove Stalwart Enterprise (SEL) code from webui $REF" \
    -m "Generated by tools/strip-webui-enterprise.sh from $REF ($COMMIT): SEL snippets cut from dual-licensed files, SEL-only files and LicenseRef-SEL.txt removed."
STRIPPED="$(git rev-parse HEAD)"

# 5. the stripped tree must still type-check and build
if [ "${XPLORESUITE_SKIP_BUILD:-0}" != "1" ]; then
    log "npm ci / typecheck / build in $WT"
    export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
    npm ci --no-audit --no-fund >&2
    npm run typecheck >&2
    npm run build >&2
    git status --porcelain | grep -v '^??' >&2 && { log "build changed tracked files"; exit 1; } || true
fi

git -C "$MIRROR" branch "$BRANCH" "$STRIPPED"
log "stripped $REF -> $STRIPPED (branch $BRANCH)"

# 6. licence gate on the result
"$ROOT/tests/license-check.sh" "$WT" >&2 || { log "license-check FAILED on $WT"; exit 1; }
echo "$STRIPPED"
