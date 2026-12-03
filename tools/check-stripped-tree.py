#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""SEL gate: prove a Stalwart tree contains no Stalwart Enterprise (SEL-only licensed) code.

  tools/check-stripped-tree.py <dir>                 check a directory (e.g. vendor/stalwart)
  tools/check-stripped-tree.py --commit <repo> <rev> check a commit without checking it out

Fails (exit 1) on any SEL token, in ANY file type (Rust, TOML, JSON, JS/TS, YAML, shell,
Dockerfiles, docs):
  sel-spdx      an SPDX-License-Identifier whose expression is the SEL identifier alone
  sel-snippet   an SPDX-SnippetBegin..SnippetEnd block licensed under the SEL identifier alone
  ent-cfg       a `feature = "enterprise"` conditional in source code
  ent-cargo     a Cargo.toml that defines or enables an `enterprise` feature (comments ignored)
  ent-features  `--features "... enterprise ..."` in a build file (Dockerfile, CI, scripts)
  sel-text      an SEL licence file (<SEL identifier>.txt)
Warns (does not fail) about prose that still mentions the SEL identifier outside a dual
AGPL expression (`AGPL-3.0[-only|-or-later] OR <id>`, either order; the same rule as
tests/license-check.sh check (a), which FAILS on such prose): those are listed so a human can
patch the wording. As in tests/license-check.sh, the SEL identifier is assembled at run time
(SEL_ID below) so that this file never contains it literally.
"""
import os
import re
import subprocess
import sys

SEL_ID = "LicenseRef" + "-SEL"   # never written literally (tests/license-check.sh check (a))

SEL_SPDX = re.compile(
    r'^[ \t]*(?://+|#+|/?\*+|<!--|--|;+)?[ \t]*SPDX-License-Identifier:[ \t]*\(?[ \t]*' + SEL_ID + r'[ \t]*\)?[ \t]*(?:\*/|-->)?[ \t]*$',
    re.M)
SNIPPET = re.compile(r'SPDX-SnippetBegin(.*?)SPDX-SnippetEnd', re.S)
ENT_CFG = re.compile(r'feature\s*=\s*"enterprise"')
ENT_CARGO = re.compile(r'(^[ \t]*"?enterprise"?[ \t]*=)|("([A-Za-z0-9_-]+\??/)?enterprise")', re.M)
FEATURES = re.compile(r'--features[ =]+"([^"]*)"|--features[ =]+([^\s"]+)')
DUAL = re.compile(r'AGPL-3\.0(?:-only|-or-later)?\s+OR\s+' + SEL_ID + r'|' + SEL_ID + r'\s+OR\s+AGPL-3\.0(?:-only|-or-later)?', re.I)
CANDIDATE = re.compile(SEL_ID.encode() + rb'|SPDX-Snippet|enterprise')
SKIP_DIRS = {".git", "target", "node_modules"}


def iter_dir(root):
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = sorted(d for d in dirnames if d not in SKIP_DIRS)
        for name in sorted(filenames):
            path = os.path.join(dirpath, name)
            rel = os.path.relpath(path, root)
            if os.path.islink(path):
                continue
            with open(path, "rb") as f:
                data = f.read()
            yield rel, data


def iter_commit(repo, rev):
    names = subprocess.run(["git", "-C", repo, "ls-tree", "-r", "-z", "--name-only", rev],
                           capture_output=True, check=True).stdout.split(b"\0")
    for n in names:
        if n.decode().endswith(SEL_ID + ".txt"):
            yield n.decode(), SEL_ID.encode()
    # only files that can hold a token are read
    hits = subprocess.run(["git", "-C", repo, "grep", "-l", "-I", "-z", "-E",
                           SEL_ID + "|SPDX-Snippet|enterprise", rev, "--"],
                          capture_output=True).stdout.split(b"\0")
    paths = [h.decode().split(":", 1)[1] for h in hits if h]
    if not paths:
        return
    proc = subprocess.Popen(["git", "-C", repo, "cat-file", "--batch"],
                            stdin=subprocess.PIPE, stdout=subprocess.PIPE)
    for p in paths:
        proc.stdin.write(("%s:%s\n" % (rev, p)).encode())
        proc.stdin.flush()
        header = proc.stdout.readline().split()
        size = int(header[2])
        data = proc.stdout.read(size)
        proc.stdout.read(1)
        yield p, data
    proc.stdin.close()
    proc.wait()


def line_of(text, idx):
    return text.count("\n", 0, idx) + 1


def check(files):
    fails, warns = [], []
    for rel, data in files:
        base = os.path.basename(rel)
        if base == SEL_ID + ".txt":
            fails.append(("sel-text", rel, 0, "SEL licence text"))
            continue
        if b"\0" in data[:8192] or not CANDIDATE.search(data):
            continue
        text = data.decode("utf-8", "replace")
        snippet_spans = []
        for m in SNIPPET.finditer(text):
            if SEL_SPDX.search(m.group(1)):
                fails.append(("sel-snippet", rel, line_of(text, m.start()), "SEL-only snippet"))
                snippet_spans.append((m.start(), m.end()))
        for m in SEL_SPDX.finditer(text):
            if any(a <= m.start() < b for a, b in snippet_spans):
                continue
            fails.append(("sel-spdx", rel, line_of(text, m.start()), m.group(0).strip()))
        if base == "Cargo.toml":
            for i, line in enumerate(text.split("\n"), 1):
                code = line.split("#", 1)[0]
                if ENT_CARGO.search(code):
                    fails.append(("ent-cargo", rel, i, line.strip()))
        elif not rel.endswith(".md"):
            for i, line in enumerate(text.split("\n"), 1):
                if ENT_CFG.search(line):
                    fails.append(("ent-cfg", rel, i, line.strip()))
                for fm in FEATURES.finditer(line):
                    words = re.split(r"[ ,]+", fm.group(1) or fm.group(2) or "")
                    if any(re.fullmatch(r"(?:[A-Za-z0-9_-]+\??/)?enterprise", w) for w in words):
                        fails.append(("ent-features", rel, i, line.strip()))
        for i, line in enumerate(text.split("\n"), 1):
            if SEL_ID in DUAL.sub("", line) and not SEL_SPDX.search(line):
                warns.append(("sel-mention", rel, i, line.strip()[:120]))
    return fails, warns


def main():
    args = sys.argv[1:]
    if len(args) == 1 and os.path.isdir(args[0]):
        label, files = args[0], iter_dir(args[0])
    elif len(args) == 3 and args[0] == "--commit":
        label, files = "%s@%s" % (args[1], args[2]), iter_commit(args[1], args[2])
    else:
        sys.stderr.write(__doc__)
        return 2
    fails, warns = check(files)
    for kind, rel, line, what in warns:
        print("warn (%s) %s:%d: %s" % (kind, rel, line, what))
    for kind, rel, line, what in fails:
        print("FAIL (%s) %s:%d: %s" % (kind, rel, line, what))
    if fails:
        print("check-stripped-tree: %s: FAILED, %d SEL token(s), %d warning(s)" % (label, len(fails), len(warns)))
        return 1
    print("check-stripped-tree: %s: no SEL tokens (%d warning(s))" % (label, len(warns)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
