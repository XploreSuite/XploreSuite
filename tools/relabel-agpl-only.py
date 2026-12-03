#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Relabel upstream's dual-licence SPDX expressions to AGPL-3.0-only.

  tools/relabel-agpl-only.py [<dir>]          rewrite in place (default: the current directory)
  tools/relabel-agpl-only.py --check [<dir>]  change nothing; exit 1 if anything would be rewritten

Stalwart and Stalwart WebUI offer their code under "AGPL-3.0-only OR <SEL identifier>" (the
Stalwart Enterprise License, SEL). XploreSuite elects the AGPL option and distributes the code
under AGPL-3.0-only only, so every such dual expression is rewritten to the AGPL licence alone:

  AGPL-3.0-only OR <SEL id>      -> AGPL-3.0-only        (also -or-later / plain AGPL-3.0,
  <SEL id> OR AGPL-3.0-only      -> AGPL-3.0-only         any spacing, OR in any case)

wherever it occurs: SPDX file headers in any comment style, SPDX snippet tags, Cargo.toml and
package.json `license` values, openapi.yml, REUSE.toml / .reuse/dep5, prose. Nothing else in a
file changes (copyright lines, line endings, file mode). Files are read as bytes; files with NUL
bytes (binaries) are never edited.

Files: the tracked files under <dir> if <dir> is inside a git work tree (`git ls-files`),
otherwise every file under <dir> except .git/, node_modules/ and target/.

The election sentence of server/MODIFICATIONS.md and web/admin/MODIFICATIONS.md ("Upstream offers this code under ...;
XploreSuite elects ...") is left exactly as it is. Mentions of the SEL identifier that are NOT
part of a dual AGPL expression (an SEL-only header, a link to the SEL licence file, a string in a
script) are never touched; they are listed on stderr so a human can deal with them. Used by tools/strip-stalwart-enterprise.sh and
tools/strip-webui-enterprise.sh (as the last edit before the stripped commit), and run once on
vendor/stalwart and vendor/webui (2026-12-03, now server/ and web/admin/) so the tree equals the
pipeline output.

The SEL identifier is assembled at run time (SEL_ID below), so this file never contains it.
"""
import os
import re
import subprocess
import sys

SEL_ID = b"LicenseRef" + b"-SEL"
AGPL = rb"(AGPL-3\.0(?:-only|-or-later)?)"
DUAL = re.compile(AGPL + rb"[ \t]+[Oo][Rr][ \t]+" + re.escape(SEL_ID) + rb"(?![\w+-]|\.\w)", re.I)
DUAL_REV = re.compile(rb"(?<![\w.+-])" + re.escape(SEL_ID) + rb"[ \t]+[Oo][Rr][ \t]+" + AGPL, re.I)
ANY_ID = re.compile(re.escape(SEL_ID), re.I)
# Our own election statement (server/ and web/admin/MODIFICATIONS.md) names the dual offer on purpose; it is
# never rewritten, and it is the only mention tests/license-check.sh allows.
ELECTION = (b"Upstream offers this code under AGPL-3.0-only OR " + SEL_ID +
            b"; XploreSuite elects and distributes it under AGPL-3.0-only.")
KEEP = b"\0relabel-agpl-only-election\0"
SKIP_DIRS = {".git", "node_modules", "target"}


def list_files(top):
    try:
        out = subprocess.run(["git", "-C", top, "ls-files", "-z"], capture_output=True, check=True).stdout
        return [os.path.join(top, f) for f in out.decode("utf-8", "surrogateescape").split("\0") if f]
    except subprocess.CalledProcessError:
        files = []
        for d, dirs, names in os.walk(top):
            dirs[:] = sorted(x for x in dirs if x not in SKIP_DIRS)
            files += [os.path.join(d, n) for n in sorted(names)]
        return files


def main(argv):
    check = False
    if argv and argv[0] == "--check":
        check, argv = True, argv[1:]
    if len(argv) > 1 or (argv and argv[0].startswith("-")):
        print(__doc__.split("\n\n")[0], file=sys.stderr)
        return 2
    top = argv[0] if argv else "."
    if not os.path.isdir(top):
        print(f"relabel-agpl-only: no such directory: {top}", file=sys.stderr)
        return 2

    changed_files = expressions = 0
    leftovers = []
    for path in list_files(top):
        if os.path.islink(path) or not os.path.isfile(path):
            continue
        with open(path, "rb") as fh:
            data = fh.read()
        if not ANY_ID.search(data):
            continue
        rel = os.path.relpath(path, top)
        if b"\0" in data:
            leftovers.append(f"{rel}: binary file mentions the SEL identifier (not edited)")
            continue
        new, n1 = DUAL.subn(rb"\1", data.replace(ELECTION, KEEP))
        new, n2 = DUAL_REV.subn(rb"\1", new)
        new = new.replace(KEEP, ELECTION)
        if n1 + n2:
            changed_files += 1
            expressions += n1 + n2
            if not check:
                with open(path, "r+b") as fh:   # in place: keeps the file's mode and inode
                    fh.write(new)
                    fh.truncate()
        for ln, line in enumerate(new.split(b"\n"), 1):
            if ANY_ID.search(line.replace(ELECTION, b"")):
                leftovers.append(f"{rel}:{ln}: {line.strip().decode('utf-8', 'replace')[:160]}")

    for l in leftovers:
        print(f"relabel-agpl-only: left as is (not a dual AGPL expression): {l}", file=sys.stderr)
    verb = "would rewrite" if check else "rewrote"
    print(f"relabel-agpl-only: {verb} {expressions} dual expression(s) in {changed_files} file(s) under {top}; "
          f"{len(leftovers)} other mention(s) left", file=sys.stderr)
    return 1 if check and expressions else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
