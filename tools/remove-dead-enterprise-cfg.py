#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Remove dead `feature = "enterprise"` conditionals from a stripped Stalwart tree.

After tools/strip-stalwart-enterprise.sh the `enterprise` Cargo feature no longer exists, so
every `cfg(feature = "enterprise")` is permanently false. This script rewrites the Rust sources
as if that feature were evaluated at compile time:

  #[cfg(not(feature = "enterprise"))]              line removed (the item always compiles)
  #[cfg_attr(not(... "enterprise" ...), X)]        becomes #[X]   (single or multi-line,
                                                   also not(all(feature = "enterprise", ...)))
  #[cfg(feature = "enterprise")]  /  #[cfg(all(feature = "enterprise", ...))]
                                                   attribute AND the item it guards removed
                                                   (one statement, field, match arm, use,
                                                   const or mod; brackets are balanced)
  `feature = "enterprise",` inside cfg(any(...))   that list entry removed

Anything else that mentions feature "enterprise" stops the script (exit 1) without writing,
so a new upstream pattern is never silently mis-handled.

  tools/remove-dead-enterprise-cfg.py <stalwart-tree> [--check]

--check: change nothing; exit 1 if the tree still contains enterprise conditionals.
Prints one line per changed file and a total. Idempotent.
"""
import os
import re
import sys

FEAT = r'feature\s*=\s*"enterprise"'
ANY_FEAT = re.compile(FEAT)

CFG_NOT_LINE = re.compile(r'^[ \t]*#\[cfg\(not\(' + FEAT + r'\)\)\][ \t]*\n', re.M)
CFG_ATTR_NOT = re.compile(
    r'#\[cfg_attr\(\s*not\((?:' + FEAT + r'|all\(' + FEAT + r'(?:\s*,\s*feature\s*=\s*"[\w-]+")+\s*\))\)\s*,\s*(.*?)\s*\)\]',
    re.S)
CFG_POS = re.compile(
    r'^[ \t]*#\[cfg\((?:' + FEAT + r'|all\(' + FEAT + r'\s*,[^\n]*\))\)\][ \t]*\n', re.M)
ANY_ENTRY = re.compile(r'^[ \t]*' + FEAT + r'\s*,[ \t]*\n', re.M)


def item_end(text, start):
    """Index just past the item that starts at `start` (one or more whole lines)."""
    depth = 0
    pos = start
    while pos < len(text):
        nl = text.find("\n", pos)
        line = text[pos:] if nl < 0 else text[pos:nl]
        code = line.split("//", 1)[0]
        for ch in code:
            if ch in "([{":
                depth += 1
            elif ch in ")]}":
                depth -= 1
        end = len(text) if nl < 0 else nl + 1
        if depth < 0:
            raise ValueError("guarded item closes an outer bracket")
        if depth == 0 and code.rstrip().endswith((";", ",", "}")):
            return end
        pos = end
    raise ValueError("end of guarded item not found")


def in_any_block(text, idx):
    """True if idx is inside a `#[cfg(any(` ... `))]` attribute."""
    open_at = text.rfind("#[cfg(any(", 0, idx)
    if open_at < 0:
        return False
    close_at = text.find("))]", open_at)
    return close_at > idx


def transform(text, path):
    n = 0
    # cfg_attr(not(enterprise...), X) -> #[X]
    text, k = CFG_ATTR_NOT.subn(lambda m: "#[" + m.group(1) + "]", text)
    n += k
    # cfg(not(enterprise)) -> always on
    text, k = CFG_NOT_LINE.subn("", text)
    n += k
    # cfg(enterprise) / cfg(all(enterprise, ...)) -> remove attribute and guarded item
    while True:
        m = CFG_POS.search(text)
        if not m:
            break
        end = item_end(text, m.end())
        text = text[:m.start()] + text[end:]
        n += 1
    # any(..., feature = "enterprise", ...) -> drop the entry
    out, last = [], 0
    for m in ANY_ENTRY.finditer(text):
        if not in_any_block(text, m.start()):
            continue
        out.append(text[last:m.start()])
        last = m.end()
        n += 1
    out.append(text[last:])
    text = "".join(out)
    leftover = [i + 1 for i, line in enumerate(text.split("\n")) if ANY_FEAT.search(line)]
    if leftover:
        raise ValueError("unhandled enterprise conditional at line(s) %s" % leftover)
    return text, n


def main():
    args = [a for a in sys.argv[1:] if a != "--check"]
    check = "--check" in sys.argv[1:]
    if len(args) != 1 or not os.path.isdir(args[0]):
        sys.stderr.write(__doc__)
        return 2
    root = args[0]
    changes, total, errors = [], 0, []
    for dirpath, dirnames, filenames in os.walk(root):
        dirnames[:] = [d for d in dirnames if d not in (".git", "target", "node_modules")]
        for name in filenames:
            if not name.endswith(".rs"):
                continue
            path = os.path.join(dirpath, name)
            with open(path, encoding="utf-8") as f:
                text = f.read()
            if not ANY_FEAT.search(text):
                continue
            rel = os.path.relpath(path, root)
            try:
                new, n = transform(text, rel)
            except ValueError as e:
                errors.append("%s: %s" % (rel, e))
                continue
            changes.append((path, rel, new, n))
            total += n
    if errors:
        for e in errors:
            print("remove-dead-enterprise-cfg: " + e, file=sys.stderr)
        return 1
    if check:
        for _, rel, _, n in sorted(changes, key=lambda c: c[1]):
            print("  %s: %d enterprise conditional(s)" % (rel, n))
        print("remove-dead-enterprise-cfg: %d conditional(s) in %d file(s)" % (total, len(changes)))
        return 1 if changes else 0
    for path, rel, new, n in sorted(changes, key=lambda c: c[1]):
        with open(path, "w", encoding="utf-8") as f:
            f.write(new)
        print("  %s: %d" % (rel, n))
    print("remove-dead-enterprise-cfg: removed %d conditional(s) in %d file(s)" % (total, len(changes)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
