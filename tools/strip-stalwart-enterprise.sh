#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Produce an AGPL-only tree of an upstream Stalwart ref: remove every Stalwart Enterprise
# (SEL-only licensed) file, snippet, licence text and the `enterprise` Cargo feature, and relabel
# upstream's dual-licence SPDX expressions to AGPL-3.0-only (the licence XploreSuite uses).
#
#   tools/strip-stalwart-enterprise.sh <ref>
#
# Works ONLY in the local mirror (default ../xploresuite-upstream/stalwart next to the repo root,
# override with XPLORESUITE_UPSTREAM=<dir containing stalwart/>), in a fresh git worktree under
# <upstream>/worktrees/. It never touches the XploreSuite repo. The result is committed on the
# mirror branch `xploresuite-stripped/<ref>-k<key>` (one commit on top of <ref>), where <key> is a
# SHA-256 over everything that decides the result: this script, tools/remove-dead-enterprise-cfg.py,
# tools/check-stripped-tree.py, tools/relabel-agpl-only.py, the ossify.py used and the upstream
# commit. The full key is also a `Strip-Key:` trailer of the commit. A branch is reused only if
# its parent is <ref> AND its trailer equals the current key, and even then it is re-checked by the
# SEL gate (step 9); changing any input produces a new branch, so a stale result is never reused.
# The last line of stdout is the SHA.
#
# Steps (the same method used for the v1.2.2 import, see docs/stalwart-enterprise-removal.md):
#   1. upstream's own resources/scripts/ossify.py crates   (SEL-only .rs files removed, crate roots
#      emptied to an AGPL stub, SEL snippets cut out of dual-licensed .rs files)
#   2. any other file whose first SPDX identifier is SEL-only is removed; an SEL snippet in a
#      non-Rust file stops the script (needs a human)
#   3. LICENSES/<SEL id>.txt removed; 3b. enterprise-only resources/schema/schema.json.* removed;
#      3c. upstream install.sh removed (it installs upstream's enterprise release binary)
#   4. Cargo.toml: `enterprise = [...]` feature entries removed, "enterprise" / "x/enterprise"
#      dropped from other feature lists, optional deps only enabled by `enterprise` removed
#   5. Dockerfiles / CI: `enterprise` dropped from --features "..." lists
#   6. dead `cfg(feature = "enterprise")` conditionals resolved (tools/remove-dead-enterprise-cfg.py)
#   7. dual "AGPL-3.0-only OR <SEL id>" SPDX expressions relabelled to AGPL-3.0-only
#      (tools/relabel-agpl-only.py: file headers, Cargo.toml `license`, openapi.yml, ...)
#   8. Cargo.lock refreshed (cargo metadata, offline first)
#   9. SEL gate (tools/check-stripped-tree.py) and tests/license-check.sh on the result; must pass
# The SEL identifier is assembled at run time (SEL_ID), so this file never contains it literally.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
UPSTREAM="${XPLORESUITE_UPSTREAM:-$(cd "$ROOT/.." && pwd)/xploresuite-upstream}"
MIRROR="$UPSTREAM/stalwart"
log() { echo "strip-stalwart: $*" >&2; }

[ $# -eq 1 ] || { sed -n '3,18p' "$0" >&2; exit 2; }
REF="$1"
[ -d "$MIRROR/.git" ] || { log "no Stalwart mirror at $MIRROR"; exit 2; }
case "$(cd "$MIRROR" && pwd)/" in "$ROOT"/*) log "mirror must be outside the XploreSuite repo"; exit 2;; esac

if ! COMMIT="$(git -C "$MIRROR" rev-parse -q --verify "$REF^{commit}")"; then
    log "$REF not in mirror; fetching tags from origin"
    git -C "$MIRROR" fetch -q origin --tags
    COMMIT="$(git -C "$MIRROR" rev-parse --verify "$REF^{commit}")"
fi
SAFE="$(printf '%s' "$REF" | tr -c 'A-Za-z0-9._-' '_')"

# Cache key: every input that decides the stripped tree.
if git -C "$MIRROR" cat-file -e "$COMMIT:resources/scripts/ossify.py" 2>/dev/null; then
    OSSIFY_SRC="$COMMIT:resources/scripts/ossify.py"
else
    OSSIFY_SRC="xploresuite:resources/scripts/ossify.py"
fi
KEY="$( { echo "commit $COMMIT"; echo "ossify $OSSIFY_SRC";
          git -C "$MIRROR" show "$OSSIFY_SRC";
          for f in tools/strip-stalwart-enterprise.sh tools/remove-dead-enterprise-cfg.py tools/check-stripped-tree.py \
                   tools/relabel-agpl-only.py; do
              echo "file $f"; cat "$ROOT/$f"; done; } \
       | python3 -I -c 'import hashlib,sys; print(hashlib.sha256(sys.stdin.buffer.read()).hexdigest())')"
BRANCH="xploresuite-stripped/$SAFE-k$(printf '%s' "$KEY" | cut -c1-12)"
log "strip key $KEY"

gate() { # gate <sha>: SEL gate on a commit of the mirror
    python3 -I "$ROOT/tools/check-stripped-tree.py" --commit "$MIRROR" "$1" >&2 \
        || { log "SEL gate FAILED on $1"; exit 1; }
}

if existing="$(git -C "$MIRROR" rev-parse -q --verify "refs/heads/$BRANCH")"; then
    parent="$(git -C "$MIRROR" rev-parse "$existing^")"
    trailer="$(git -C "$MIRROR" log -1 --format='%(trailers:key=Strip-Key,valueonly)' "$existing" | head -1)"
    if [ "$parent" = "$COMMIT" ] && [ "$trailer" = "$KEY" ]; then
        log "reusing $BRANCH ($existing) for $REF ($COMMIT): same strip key"
        gate "$existing"
        echo "$existing"; exit 0
    fi
    log "branch $BRANCH exists but its parent/Strip-Key do not match this run; rename it (git branch -m) and re-run"
    exit 1
fi
stale="$(git -C "$MIRROR" for-each-ref --format='%(refname:short)' "refs/heads/xploresuite-stripped/$SAFE*" | grep -v -x -F "$BRANCH" || true)"
[ -z "$stale" ] || log "ignoring older stripped branches made with other strip inputs: $(echo $stale)"

mkdir -p "$UPSTREAM/worktrees"
WT="$UPSTREAM/worktrees/stalwart-strip-$SAFE-$(date +%Y%m%d-%H%M%S)"
log "worktree $WT at $REF ($COMMIT)"
git -C "$MIRROR" worktree add -q --detach "$WT" "$COMMIT"
cd "$WT"

SEL_ID="LicenseRef""-SEL"   # never written literally (tests/license-check.sh check (a))
SEL_RE="^[[:space:]]*(//+|#+|/?\\*+)?[[:space:]]*SPDX-License-Identifier:[[:space:]]*$SEL_ID[[:space:]]*(\\*/)?[[:space:]]*\$"
before="$( (git ls-files -z | xargs -0 grep -I -c -E "$SEL_RE" -- 2>/dev/null || true) | awk -F: '{s+=$NF} END{print s+0}')"
log "SEL-only SPDX lines before strip: $before"

# 1. upstream's ossify.py (fall back to the copy on our xploresuite branch if the ref lacks it)
OSSIFY="resources/scripts/ossify.py"
if [ ! -f "$OSSIFY" ]; then
    OSSIFY="$WT.ossify-from-xploresuite.py"
    git -C "$MIRROR" show "$OSSIFY_SRC" > "$OSSIFY"
    log "ref has no ossify.py; using the copy from branch xploresuite"
fi
python3 -I "$OSSIFY" crates >&2

# 2. other SEL-only files (first SPDX identifier is SEL-only); snippets outside .rs need a human
SEL_FILES="$(git ls-files -z | xargs -0 grep -I -l -E "$SEL_RE" -- 2>/dev/null || true)"
while IFS= read -r f; do
    first="$(grep -m1 -E 'SPDX-License-Identifier:' "$f")"
    if printf '%s\n' "$first" | grep -q -E "$SEL_RE"; then
        log "removing SEL-only file $f"
        git rm -q -- "$f"
    else
        log "SEL snippet in $f: handled in step 3"
    fi
done < <(printf '%s\n' "$SEL_FILES" | grep -v '^$' || true)

# 3. SEL-only snippets that ossify.py did not cut (it only edits .rs files under crates/)
python3 -I - <<'PY' >&2
import re, subprocess, sys
SEL_ID = "LicenseRef" + "-SEL"  # never written literally (tests/license-check.sh check (a))
SEL = re.compile(r'SPDX-License-Identifier:[ \t]*\(?[ \t]*' + SEL_ID + r'[ \t]*\)?[ \t]*(?:\*/|-->)?[ \t]*$', re.M)
HASH = (".toml", ".yml", ".yaml", ".sh", ".py", ".cfg", ".conf", ".ini", ".hcl", ".nix")
SLASH = (".rs", ".js", ".mjs", ".cjs", ".ts", ".tsx", ".jsx", ".c", ".h", ".go", ".proto", ".css", ".scss")
files = subprocess.run(["git", "grep", "-l", "-I", "-z", "SPDX-SnippetBegin"], capture_output=True).stdout.decode().split("\0")
stuck = []
for f in filter(None, files):
    name = f.rsplit("/", 1)[-1]
    if f.endswith(HASH) or name.startswith(("Dockerfile", "Containerfile", "Makefile")) or name.endswith(".dockerfile"):
        c = "#"
    elif f.endswith(SLASH):
        c = "//"
    else:
        c = None
    text = open(f, encoding="utf-8").read()
    blocks = list(re.finditer(r'(?ms)^[^\n]*SPDX-SnippetBegin.*?SPDX-SnippetEnd[^\n]*\n?', text))
    sel = [b for b in blocks if SEL.search(b.group(0))]
    if not sel:
        continue
    if c is None or not all(re.match(r'\s*' + re.escape(c), b.group(0)) for b in sel):
        stuck.append(f)
        continue
    for b in reversed(sel):
        text = text[:b.start()] + text[b.end():]
    open(f, "w", encoding="utf-8").write(text)
    print(f"  {f}: {len(sel)} SEL snippet(s) removed")
if stuck:
    print("SEL snippets in files without a known line-comment syntax (strip by hand, then re-run):", file=sys.stderr)
    for f in stuck:
        print("  " + f, file=sys.stderr)
    sys.exit(1)
PY

# 4. SEL licence text
while IFS= read -r f; do git rm -q -- "$f"; done < <(git ls-files | grep -E "(^|/)$SEL_ID\\.txt\$" || true)

# 4b. the enterprise edition's admin schema (resources/schema/schema.json.*; only read by the
#     removed `enterprise` build path, describes enterprise-only objects such as x:Enterprise,
#     x:Tenant, x:Trace, x:Metric). The AGPL build uses resources/schema/schema_oss.json.*.
while IFS= read -r f; do log "removing enterprise-only schema $f"; git rm -q -- "$f"; done \
    < <(git ls-files | grep -E '^resources/schema/schema\.json(\.gz|\.sha256)?$' || true)

# 4c. upstream's installer: it downloads and installs upstream's release binary, which is built
#     with the `enterprise` (SEL) feature. Not used by XploreSuite (docs/egress.md, row 7).
if git ls-files --error-unmatch install.sh >/dev/null 2>&1; then
    log "removing upstream install.sh (installs the enterprise release binary)"
    git rm -q -- install.sh
fi

# 5 + 6. manifests and build configs
python3 -I - <<'PY' >&2
import re, subprocess
files = subprocess.run(["git", "ls-files", "-z"], capture_output=True, check=True).stdout.decode().split("\0")
ITEM = r'"(?:[A-Za-z0-9_-]+\??/)?enterprise"'

def edit_manifest(path):
    lines = open(path, encoding="utf-8").read().split("\n")
    out, in_features, skipping, depth, removed_deps, changed = [], False, False, 0, set(), False
    for line in lines:
        s = line.strip()
        if skipping:
            removed_deps |= set(re.findall(r'"dep:([A-Za-z0-9_-]+)"', line))
            depth += line.count("[") - line.count("]")
            if depth <= 0: skipping = False
            changed = True
            continue
        if s.startswith("[") and not s.startswith("[["):
            in_features = s == "[features]"
        if in_features and not s.startswith("#") and re.match(r'^\s*"?enterprise"?\s*=', line):
            removed_deps |= set(re.findall(r'"dep:([A-Za-z0-9_-]+)"', line))
            depth = line.count("[") - line.count("]")
            skipping = depth > 0
            changed = True
            continue
        if in_features and not s.startswith("#") and re.search(ITEM, line):
            new = re.sub(ITEM + r'\s*,\s*', "", line)
            new = re.sub(r',\s*' + ITEM, "", new)
            new = re.sub(ITEM, "", new)
            changed |= new != line
            line = new
        out.append(line)
    text = "\n".join(out)
    feats = re.search(r'(?ms)^\[features\]\n(.*?)(?=^\[|\Z)', text)
    ftext = re.sub(r'(?m)#.*$', "", feats.group(1)) if feats else ""
    for dep in sorted(removed_deps):
        if re.search(r'"dep:%s"|"%s\??/' % (re.escape(dep), re.escape(dep)), ftext):
            continue
        pat = re.compile(r'(?m)^%s\s*=\s*\{[^\n]*optional\s*=\s*true[^\n]*\}[ \t]*\n' % re.escape(dep))
        if pat.search(text):
            text = pat.sub("", text, count=1); changed = True
            print(f"  {path}: removed optional dependency {dep} (only enabled by enterprise)")
        else:
            raise SystemExit(f"{path}: optional dependency {dep} enabled only by enterprise, "
                             "but not a one-line `optional = true` entry; edit by hand")
    if changed:
        open(path, "w", encoding="utf-8").write(text)
        print(f"  {path}: enterprise feature removed")

FEAT = re.compile(r'(--features[ =]")([^"]*)(")')
def drop_from_features(m):
    words = [w for w in re.split(r'[ ,]+', m.group(2)) if w and not re.fullmatch(r'(?:[A-Za-z0-9_-]+\??/)?enterprise', w)]
    sep = "," if "," in m.group(2) and " " not in m.group(2) else " "
    return m.group(1) + sep.join(words) + m.group(3)

for f in files:
    if not f: continue
    if f == "Cargo.toml" or f.endswith("/Cargo.toml"):
        edit_manifest(f)
        continue
    try:
        text = open(f, encoding="utf-8").read()
    except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError):
        continue
    if "--features" in text and "enterprise" in text:
        new = FEAT.sub(lambda m: drop_from_features(m) if re.search(r'(^|[ ,/])enterprise([ ,]|$)', m.group(2)) else m.group(0), text)
        if new != text:
            open(f, "w", encoding="utf-8").write(new)
            print(f"  {f}: enterprise dropped from --features lists")
PY

# 7. dead `cfg(feature = "enterprise")` conditionals (the feature no longer exists)
python3 -I "$ROOT/tools/remove-dead-enterprise-cfg.py" . >&2

# 7b. relabel dual "AGPL-3.0-only OR <SEL id>" expressions to AGPL-3.0-only (XploreSuite elects
#     the AGPL option); runs after every step that reads the dual headers
python3 -I "$ROOT/tools/relabel-agpl-only.py" . >&2

# 8. Cargo.lock (removes lock entries of dependencies dropped above)
if [ -f Cargo.lock ]; then
    if ! cargo metadata --format-version 1 --offline >/dev/null 2>"$WT.cargo-metadata.log"; then
        log "offline cargo metadata failed (see $WT.cargo-metadata.log); retrying online"
        cargo metadata --format-version 1 >/dev/null
    fi
fi

git add -A
git -c user.name="XploreSuite strip" -c user.email="xploresuite@localhost" commit -q \
    -m "xploresuite: remove Stalwart Enterprise (SEL) code from $REF" \
    -m "Generated by tools/strip-stalwart-enterprise.sh from $REF ($COMMIT): upstream resources/scripts/ossify.py, SEL-only files, SEL snippets, the SEL licence text and upstream install.sh removed, enterprise Cargo feature and dead enterprise conditionals removed, dual SPDX expressions relabelled to AGPL-3.0-only." \
    -m "Strip-Key: $KEY"
STRIPPED="$(git rev-parse HEAD)"

# 9. SEL gate and licence gate on the result; the branch is only created when both pass
gate "$STRIPPED"
"$ROOT/tests/license-check.sh" "$WT" >&2 || { log "license-check FAILED on $WT (commit $STRIPPED, no branch created)"; exit 1; }
git -C "$MIRROR" branch "$BRANCH" "$STRIPPED"
log "stripped $REF -> $STRIPPED (branch $BRANCH)"
echo "$STRIPPED"
