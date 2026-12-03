#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Port upstream changes into XploreSuite (paths translated through upstream-map.toml).
#
#   tools/port-upstream.sh [--dry-run] <component> <from-ref> <to-ref>
#
#   <component>  stalwart | webui | ibis-office | bulwark
#   <from-ref>   upstream ref our copy is currently based on (upstream-map.toml, UPSTREAM.md)
#   <to-ref>     upstream ref to move to (a release tag, or a single fix commit)
#
# Works in the local mirrors (default ../xploresuite-upstream next to the repo root, override with
# XPLORESUITE_UPSTREAM). Upstream history never enters this repo: only a diff of file contents is
# applied. Every path of that diff is rewritten through upstream-map.toml (tools/upstream-map.py):
# stalwart -> server/, webui -> web/admin/, bulwark -> web/, ibis-office -> office/, with the
# exceptions listed there. Files merged by hand into one of ours (the two Cargo workspaces ->
# root Cargo.toml) are not applied: their hunks are saved to build/port/*.manual.patch and listed.
#   webui        both refs are first stripped with tools/strip-webui-enterprise.sh, then diffed;
#                afterwards run tools/apply-brand.py (generated brand files) and tools/build-admin-ui.sh
#   stalwart     both refs are first stripped of Stalwart Enterprise code with
#                tools/strip-stalwart-enterprise.sh (in a worktree of the mirror), then diffed
#   ibis-office  top-level diff plus, for each forks/gpui-* submodule whose pinned commit changed,
#                that fork's diff, re-rooted at forks/<name>/
#   bulwark      plain diff
# The upstream patch and the path-mapped patch are saved under build/port/; the mapped one is
# applied with `git apply --3way` (or `patch` if this is not a git work tree), then
# tests/license-check.sh runs. Nothing is committed.
#
# All or nothing: if the apply leaves conflicts (or fails), or license-check fails afterwards,
# every path <component> maps to is rolled back to its pre-port state (HEAD; the script refuses
# to start on uncommitted changes there). The conflicted result is kept for review, never deleted: its diff
# (with conflict markers) is saved next to the patch as *.conflicts.diff and the whole state is
# saved with `git stash push --include-untracked` (see `git stash list`). Outside a git work tree
# the patch is applied only if `patch --dry-run` succeeds.
#
# --dry-run: build and save the patch, check whether it applies (`git apply --3way --check` /
# `patch --dry-run`), print the report, change nothing.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UPSTREAM="${XPLORESUITE_UPSTREAM:-$(cd "$ROOT/.." && pwd)/xploresuite-upstream}"
EMPTY_TREE=4b825dc642cb6eb9a060e54bf8d69288fbee4904
log() { echo "port-upstream: $*" >&2; }

DRY=0
if [ "${1:-}" = "--dry-run" ]; then DRY=1; shift; fi
[ $# -eq 3 ] || { sed -n '3,31p' "$0" >&2; exit 2; }
COMP="$1"; FROM="$2"; TO="$3"
case "$COMP" in stalwart|webui|ibis-office|bulwark) ;; *) log "unknown component: $COMP"; exit 2;; esac
MAP=(python3 -I "$ROOT/tools/upstream-map.py" --map "$ROOT/upstream-map.toml")
MIRROR="$UPSTREAM/$COMP"
# every path of ours that <component> maps to (directories end in /): status checks and rollback
TARGETS=()
while IFS= read -r t; do [ -n "$t" ] && TARGETS+=("${t%/}"); done < <("${MAP[@]}" targets "$COMP")
[ ${#TARGETS[@]} -gt 0 ] || { log "upstream-map.toml has no paths for $COMP"; exit 2; }
MAIN="$("${MAP[@]}" ours "$COMP" "")"; MAIN="${MAIN%/}"   # where the upstream root lives
VENDOR="$MAIN"   # used in messages
[ -d "$MIRROR/.git" ] || { log "no mirror at $MIRROR (see $UPSTREAM/README.md)"; exit 2; }
case "$(cd "$MIRROR" && pwd)/" in "$ROOT"/*) log "mirror must be outside the XploreSuite repo"; exit 2;; esac
[ -d "$ROOT/$MAIN" ] || { log "no $MAIN in $ROOT"; exit 2; }
cd "$ROOT"

IN_GIT=0
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
    IN_GIT=1
    if [ -n "$(git status --porcelain -- "${TARGETS[@]}")" ]; then
        log "uncommitted changes under ${TARGETS[*]}; commit or stash them first so the port stays reviewable"
        exit 1
    fi
fi

resolve() { # resolve <repo> <ref>: commit SHA, fetching tags/the ref from origin if missing
    local repo="$1" ref="$2" sha
    if sha="$(git -C "$repo" rev-parse -q --verify "$ref^{commit}")"; then echo "$sha"; return; fi
    log "$ref not in $(basename "$repo") mirror; fetching from origin"
    git -C "$repo" fetch -q origin --tags
    sha="$(git -C "$repo" rev-parse -q --verify "$ref^{commit}")" || { git -C "$repo" fetch -q origin "$ref"; sha="$(git -C "$repo" rev-parse --verify FETCH_HEAD^{commit})"; }
    echo "$sha"
}

mkdir -p "$ROOT/build/port"
SAFE="$(printf '%s..%s' "$FROM" "$TO" | tr -c 'A-Za-z0-9._-' '_')"
PATCH="$ROOT/build/port/$COMP-$SAFE-$(date +%Y%m%d-%H%M%S).patch"
: > "$PATCH"

case "$COMP" in
stalwart)
    FROM_C="$(resolve "$MIRROR" "$FROM")"; TO_C="$(resolve "$MIRROR" "$TO")"
    FROM_S="$("$ROOT/tools/strip-stalwart-enterprise.sh" "$FROM" | tail -1)"
    if [ "$TO_C" = "$FROM_C" ]; then TO_S="$FROM_S"; else TO_S="$("$ROOT/tools/strip-stalwart-enterprise.sh" "$TO" | tail -1)"; fi
    log "stripped $FROM ($FROM_C) -> $FROM_S"
    log "stripped $TO ($TO_C) -> $TO_S"
    git -C "$MIRROR" -c core.quotepath=false diff --binary --no-renames "$FROM_S" "$TO_S" >> "$PATCH"
    BASE_TREE="$(git -C "$MIRROR" rev-parse "$FROM_S^{tree}")"
    ;;
webui)
    FROM_C="$(resolve "$MIRROR" "$FROM")"; TO_C="$(resolve "$MIRROR" "$TO")"
    FROM_S="$("$ROOT/tools/strip-webui-enterprise.sh" "$FROM" | tail -1)"
    if [ "$TO_C" = "$FROM_C" ]; then TO_S="$FROM_S"; else TO_S="$("$ROOT/tools/strip-webui-enterprise.sh" "$TO" | tail -1)"; fi
    log "stripped $FROM ($FROM_C) -> $FROM_S"
    log "stripped $TO ($TO_C) -> $TO_S"
    git -C "$MIRROR" -c core.quotepath=false diff --binary --no-renames "$FROM_S" "$TO_S" >> "$PATCH"
    BASE_TREE="$(git -C "$MIRROR" rev-parse "$FROM_S^{tree}")"
    ;;
bulwark)
    FROM_C="$(resolve "$MIRROR" "$FROM")"; TO_C="$(resolve "$MIRROR" "$TO")"
    git -C "$MIRROR" -c core.quotepath=false diff --binary --no-renames "$FROM_C" "$TO_C" >> "$PATCH"
    BASE_TREE="$(git -C "$MIRROR" rev-parse "$FROM_C^{tree}")"
    ;;
ibis-office)
    FROM_C="$(resolve "$MIRROR" "$FROM")"; TO_C="$(resolve "$MIRROR" "$TO")"
    git -C "$MIRROR" -c core.quotepath=false diff --binary --no-renames --ignore-submodules=all "$FROM_C" "$TO_C" >> "$PATCH"
    # nested GPUI forks: gitlinks in either ref
    subs="$( { git -C "$MIRROR" ls-tree -r "$FROM_C"; git -C "$MIRROR" ls-tree -r "$TO_C"; } | awk '$2=="commit"{print $4}' | sort -u)"
    for sub in $subs; do
        a="$(git -C "$MIRROR" ls-tree "$FROM_C" -- "$sub" | awk '$2=="commit"{print $3}')"
        b="$(git -C "$MIRROR" ls-tree "$TO_C" -- "$sub" | awk '$2=="commit"{print $3}')"
        [ "$a" = "$b" ] && continue
        SUBREPO="$MIRROR/$sub"
        if [ ! -e "$SUBREPO/.git" ]; then
            log "initialising nested submodule $sub in the mirror"
            git -C "$MIRROR" submodule update --init --filter=blob:none -- "$sub" >&2 || true
        fi
        [ -e "$SUBREPO/.git" ] || { log "cannot open nested repo $sub in the mirror"; exit 1; }
        for c in $a $b; do
            git -C "$SUBREPO" cat-file -e "$c^{commit}" 2>/dev/null || git -C "$SUBREPO" fetch -q origin "$c"
        done
        log "nested $sub: ${a:-<added>} -> ${b:-<removed>}"
        git -C "$SUBREPO" -c core.quotepath=false diff --binary --no-renames --src-prefix="a/$sub/" --dst-prefix="b/$sub/" \
            "${a:-$EMPTY_TREE}" "${b:-$EMPTY_TREE}" >> "$PATCH"
    done
    BASE_TREE=""   # office/ flattens the gitlinks, so tree ids are not comparable
    ;;
esac

# Translate every upstream path to ours (upstream-map.toml). $UPATCH keeps upstream's paths.
UPATCH="$PATCH"
PATCH="${UPATCH%.patch}.mapped.patch"
MANUAL="${UPATCH%.patch}.manual.patch"
MAPLOG="$("${MAP[@]}" rewrite "$COMP" "$UPATCH" "$PATCH" "$MANUAL")" || { log "path mapping failed"; exit 1; }
printf '%s\n' "$MAPLOG" | sed 's/^/port-upstream: map: /' >&2
MERGES="$(printf '%s\n' "$MAPLOG" | sed -n 's/^merge-by-hand //p')"

# Is our copy exactly the <from> snapshot? (tree ids equal <=> identical content; only meaningful
# while the whole upstream tree maps to one directory, so this is informational)
if [ "$IN_GIT" = 1 ] && [ -n "$BASE_TREE" ]; then
    OURS="$(git rev-parse -q --verify "HEAD:$VENDOR" 2>/dev/null || true)"
    if [ "$OURS" = "$BASE_TREE" ]; then
        log "$VENDOR at HEAD is identical to the $FROM snapshot"
    else
        log "note: $VENDOR at HEAD differs from the $FROM snapshot (our patches, moved or merged files, or a different <from-ref>); expect --3way merges"
    fi
fi

STAT="$(git apply --stat "$PATCH" 2>/dev/null | tail -1 || true)"
ROLLED_BACK=""
rollback() { # rollback <reason>: restore every target to HEAD, keep the attempted state in a stash
    local reason="$1" conflicts="${PATCH%.patch}.conflicts.diff" msg
    msg="port-upstream $COMP $FROM..$TO: $reason ($(basename "$PATCH"))"
    git diff -- "${TARGETS[@]}" > "$conflicts" 2>/dev/null || true
    git reset -q -- "${TARGETS[@]}"                # clear unmerged index entries, keep files
    if [ -n "$(git status --porcelain --untracked-files=all -- "${TARGETS[@]}")" ]; then
        git stash push -q --include-untracked -m "$msg" -- "${TARGETS[@]}"
        ROLLED_BACK="${TARGETS[*]} restored to HEAD; attempted state saved as $(git stash list -1 --format=%gd) (\"$msg\"), diff in $conflicts"
    else
        ROLLED_BACK="${TARGETS[*]} unchanged (nothing was applied)"
    fi
    [ -z "$(git status --porcelain --untracked-files=all -- "${TARGETS[@]}")" ] \
        || { log "rollback incomplete: ${TARGETS[*]} still differ from HEAD"; exit 1; }
    log "rolled back: $ROLLED_BACK"
}

if [ ! -s "$PATCH" ]; then
    if [ -s "$UPATCH" ]; then
        log "nothing to apply automatically: every changed file is merge-by-hand or skipped"
        APPLIED="nothing applied automatically (see merge-by-hand list)"
    else
        log "empty diff: $FROM and $TO have the same content; nothing to apply"
        APPLIED="nothing (empty diff)"
    fi
elif [ "$DRY" = 1 ]; then
    if [ "$IN_GIT" = 1 ]; then
        if git apply --3way --check "$PATCH" 2>"$PATCH.check.log"; then
            if grep -q -i 'conflict' "$PATCH.check.log"; then APPLIED="dry run: would apply WITH CONFLICTS"; else APPLIED="dry run: would apply cleanly"; fi
        else
            APPLIED="dry run: would NOT apply (see $PATCH.check.log)"
        fi
    else
        if patch --dry-run -p1 < "$PATCH" >"$PATCH.check.log" 2>&1; then APPLIED="dry run: would apply cleanly"; else APPLIED="dry run: would NOT apply (see $PATCH.check.log)"; fi
    fi
    log "$APPLIED"
elif [ "$IN_GIT" = 1 ]; then
    log "applying $PATCH to $VENDOR ($STAT)"
    if git apply --3way "$PATCH" 2>"$PATCH.apply.log"; then
        if [ -n "$(git diff --name-only --diff-filter=U -- "${TARGETS[@]}")" ]; then
            APPLIED="applied WITH CONFLICTS"
        else
            APPLIED="applied cleanly"
        fi
    elif [ -n "$(git diff --name-only --diff-filter=U -- "${TARGETS[@]}")" ]; then
        APPLIED="applied WITH CONFLICTS"
    else
        APPLIED="apply FAILED"
    fi
    cat "$PATCH.apply.log" >&2
    if [ "$APPLIED" != "applied cleanly" ]; then
        CONFLICTED="$(git diff --name-only --diff-filter=U -- "${TARGETS[@]}" || true)"
        log "conflict report ($APPLIED):"
        if [ -n "$CONFLICTED" ]; then
            printf '%s\n' "$CONFLICTED" | sed 's/^/  conflict: /' >&2
        fi
        grep -E '^(error|warning)' "$PATCH.apply.log" | sed 's/^/  /' >&2 || true
        rollback "$APPLIED"
    fi
else
    log "not a git work tree; checking with patch --dry-run"
    if patch --dry-run -p1 < "$PATCH" >"$PATCH.check.log" 2>&1; then
        patch -p1 < "$PATCH" >&2 && APPLIED="applied with patch" || APPLIED="patch FAILED after a clean dry run"
    else
        APPLIED="patch would not apply; nothing changed (see $PATCH.check.log)"
        sed 's/^/  /' "$PATCH.check.log" >&2
    fi
fi

if [ "$DRY" = 1 ]; then
    LIC="not run (dry run)"
else
    log "running tests/license-check.sh"
    if "$ROOT/tests/license-check.sh" >&2; then LIC="passed"; else LIC="FAILED"; fi
    if [ "$LIC" = FAILED ] && [ "$IN_GIT" = 1 ] && [ "$APPLIED" = "applied cleanly" ]; then
        rollback "license-check failed after apply"
        APPLIED="applied cleanly, then ROLLED BACK (license-check failed)"
    fi
fi

cat <<EOF

port-upstream summary
  component     $COMP
  from          $FROM ($FROM_C)
  to            $TO ($TO_C)
  patch         $UPATCH (upstream paths)
  mapped patch  $PATCH (our paths, upstream-map.toml)
  merge by hand ${MERGES:-none}${MERGES:+ (hunks in $MANUAL)}
  result        $APPLIED
  license-check $LIC
  rollback      ${ROLLED_BACK:-none}

Next steps (nothing was committed; if rolled back, our tree is unchanged and the attempted
state is in the stash named above: inspect with git stash show -p, resolve on a branch with
git stash branch <name>, or re-apply the saved patch after fixing the cause):
  1. Review: git status -- ${TARGETS[*]} ; git diff -- ${TARGETS[*]}
     Resolve any conflict markers, keeping XploreSuite patches listed in UPSTREAM.md.
     Apply the merge-by-hand hunks (if any) from $MANUAL.
  2. Build and test: ./build.sh && tests/run-all.sh (see README.md).
  3. tests/license-check.sh must pass (result: $LIC).
  4. Update upstream-map.toml ([$COMP] tag, commit) and UPSTREAM.md: tag, full commit, date (and
     for Stalwart the stripped-tree commit).
  5. Commit: git commit -m "upstream($COMP): $FROM -> $TO"
EOF
case "$APPLIED" in *CONFLICTS*|*FAILED*|*"NOT apply"*|*"not apply"*|*"ROLLED BACK"*) exit 1;; esac
[ "$DRY" = 1 ] || [ "$LIC" = passed ] || exit 1
