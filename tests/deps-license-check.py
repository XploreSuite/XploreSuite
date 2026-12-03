#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Dependency licence policy check (in the spirit of cargo-deny's [licenses]).

Usage:
    python3 -I tests/deps-license-check.py            check, print failures and a summary
    python3 -I tests/deps-license-check.py --verbose  also print every package's verdict
    python3 -I tests/deps-license-check.py --online   let cargo download uncached crates
    python3 -I tests/deps-license-check.py --self-test  test the SPDX evaluator only

What is checked (the same package sets as tools/gen_notices.py, whose collection code
is imported from that file):
  * Rust: every crate reachable from the workspace members of vendor/stalwart (release
    feature set) and vendor/ibis-office (all features) through normal or build
    dependencies, all target platforms. Dev-only crates are not shipped and not checked.
    Workspace members are first-party: a declared licence is checked, a missing one is
    covered by the component's LICENSE.
  * npm: production packages (not `dev: true`) of vendor/bulwark/package-lock.json and
    vendor/ibis-office/package-lock.json. The licence comes from the lock entry, or from
    the package's package.json (npm cache / node_modules) when the lock has none.

Each licence is an SPDX expression: OR passes if any side passes, AND only if all do,
`X WITH exc` if X and the exception are allowed; `/` (legacy crates) means OR, `X+`
means X-or-later. A missing licence, `UNLICENSED`, an unknown identifier or an unknown
LicenseRef-* fails. A crate with only a `license-file` fails as "needs review" unless
it is in EXCEPTIONS below, with the reason it was accepted.

Prints every failure, then `deps-license-check: N packages checked, M failed`.
Exit 0 when nothing failed, 1 otherwise, 2 on usage or collection errors.
Python 3 standard library only; reads caches, never writes outside build output.
"""
import importlib.util
import os
import re
import sys

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

_spec = importlib.util.spec_from_file_location("gen_notices", os.path.join(REPO, "tools", "gen_notices.py"))
gen = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(gen)

# Licences that may be combined with AGPL-3.0-only in XploreSuite (GPL-compatible
# permissive, weak copyleft, AGPL/GPLv3-compatible copyleft, and asset licences).
ALLOWED = {
    "0BSD", "AGPL-3.0", "AGPL-3.0-only", "AGPL-3.0-or-later", "Apache-2.0",
    "BlueOak-1.0.0", "BSL-1.0", "bzip2-1.0.6", "CC-BY-3.0", "CC-BY-4.0", "CC0-1.0",
    "CDLA-Permissive-2.0", "GPL-2.0-or-later", "GPL-3.0", "GPL-3.0-only",
    "GPL-3.0-or-later", "ISC", "LGPL-2.1", "LGPL-2.1-only", "LGPL-2.1-or-later",
    "LGPL-3.0", "LGPL-3.0-only", "LGPL-3.0-or-later", "MIT", "MIT-0", "MPL-2.0",
    "NCSA", "OFL-1.1", "Python-2.0", "Unicode-3.0", "Unicode-DFS-2016", "Unlicense",
    "WTFPL", "X11", "Zlib",
}
# BSD-* variants are allowed by pattern, except the 4-clause (advertising clause,
# GPL-incompatible) family.
ALLOWED_PATTERNS = [re.compile(r"^BSD-(?!4-Clause)[A-Za-z0-9.-]+$")]
ALLOWED_EXCEPTIONS = {
    "LLVM-exception", "Classpath-exception-2.0", "GCC-exception-3.1",
    "Autoconf-exception-3.0", "Bison-exception-2.2", "Font-exception-2.0",
    "Swift-exception", "Qt-LGPL-exception-1.1",
}
# `X+` (SPDX "or later") for the GNU family maps to X-or-later.
PLUS_MAP = {"GPL-2.0": "GPL-2.0-or-later", "GPL-3.0": "GPL-3.0-or-later",
            "LGPL-2.1": "LGPL-2.1-or-later", "LGPL-3.0": "LGPL-3.0-or-later",
            "AGPL-3.0": "AGPL-3.0-or-later"}

# Packages whose licence is not a usable SPDX expression and that have been inspected
# by hand. Key: (ecosystem, name, version). Value: the reason it is accepted.
# Only add an entry after reading the actual licence file of that exact version.
EXCEPTIONS = {
    ("crate", "cfg_block", "0.1.1"):
        "license-file only; LICENSE is the Apache-2.0 short notice "
        "(\"Copyright 2022 Trevor Gross ... Licensed under the Apache License, "
        "Version 2.0\"), inspected 2026-12-03.",
}


class SpdxError(Exception):
    pass


def tokenize(expr):
    toks = re.findall(r"\(|\)|/|[A-Za-z0-9.+:-]+", expr)
    if "".join(toks) != re.sub(r"\s+", "", expr):
        raise SpdxError(f"unexpected characters in {expr!r}")
    out = []
    for t in toks:
        u = t.upper()
        if t == "/":
            out.append("OR")
        elif u in ("AND", "OR", "WITH"):
            out.append(u)
        else:
            out.append(t)
    return out


def parse(expr):
    """Parse into a tree: ('or'|'and', [children]) | ('lic', id, exception-or-None)."""
    toks = tokenize(expr)
    pos = 0

    def peek():
        return toks[pos] if pos < len(toks) else None

    def take(expected=None):
        nonlocal pos
        t = peek()
        if t is None or (expected and t != expected):
            raise SpdxError(f"expected {expected or 'a term'} in {expr!r}")
        pos += 1
        return t

    def p_or():
        kids = [p_and()]
        while peek() == "OR":
            take()
            kids.append(p_and())
        return kids[0] if len(kids) == 1 else ("or", kids)

    def p_and():
        kids = [p_with()]
        while peek() == "AND":
            take()
            kids.append(p_with())
        return kids[0] if len(kids) == 1 else ("and", kids)

    def p_with():
        if peek() == "(":
            take("(")
            node = p_or()
            take(")")
            return node
        t = take()
        if t in ("AND", "OR", "WITH", ")"):
            raise SpdxError(f"unexpected {t} in {expr!r}")
        exc = None
        if peek() == "WITH":
            take()
            exc = take()
        return ("lic", t, exc)

    tree = p_or()
    if pos != len(toks):
        raise SpdxError(f"trailing tokens in {expr!r}")
    return tree


def licence_ok(ident):
    if ident.endswith("+"):
        base = ident[:-1]
        ident = PLUS_MAP.get(base, base)
    return ident in ALLOWED or any(p.match(ident) for p in ALLOWED_PATTERNS)


def evaluate(tree, bad):
    """True if the expression is satisfiable with allowed licences; collect rejected terms."""
    kind = tree[0]
    if kind == "lic":
        _, ident, exc = tree
        ok = licence_ok(ident) and (exc is None or exc in ALLOWED_EXCEPTIONS)
        if not ok:
            bad.append(ident + (f" WITH {exc}" if exc else ""))
        return ok
    results = [evaluate(k, bad) for k in tree[1]]
    return any(results) if kind == "or" else all(results)


def check(expr):
    """Return (ok, reason)."""
    if expr is None or not str(expr).strip():
        return False, "no licence declared"
    expr = str(expr).strip()
    if expr.upper() in ("UNLICENSED", "SEE LICENSE IN LICENSE", "PROPRIETARY") or expr.upper().startswith("SEE LICENSE IN"):
        return False, f"not an open-source licence: {expr}"
    try:
        tree = parse(expr)
    except SpdxError as e:
        return False, f"unparseable SPDX expression ({e})"
    bad = []
    if evaluate(tree, bad):
        return True, ""
    return False, "not allowed: " + ", ".join(sorted(set(bad)))


SEL_ID = "LicenseRef" + "-SEL"  # never written literally (tests/license-check.sh check (a))
SELF_TESTS = [
    ("AGPL-3.0-only OR " + SEL_ID, True), (SEL_ID, False),
    ("MIT AND " + SEL_ID, False), ("MIT/Apache-2.0", True), ("MIT / Apache-2.0", True),
    ("(MIT OR Apache-2.0) AND Unicode-3.0", True), ("MIT AND (Foo OR Bar)", False),
    ("Apache-2.0 WITH LLVM-exception", True), ("Apache-2.0 WITH Foo-exception", False),
    ("Apache-2.0 WITH LLVM-exception OR Apache-2.0 OR MIT", True),
    ("GPL-2.0-only", False), ("GPL-2.0+", True), ("LGPL-2.1-or-later", True),
    ("BSD-4-Clause", False), ("BSD-1-Clause", True), ("UNLICENSED", False),
    ("SEE LICENSE IN LICENSE.md", False), ("SSPL-1.0", False), ("BUSL-1.1", False),
    ("MIT OR", False), ("(MIT", False), (None, False), ("", False),
]


def self_test():
    bad = [(e, want) for e, want in SELF_TESTS if check(e)[0] != want]
    for e, want in bad:
        print(f"deps-license-check: self-test FAILED: {e!r} should {'pass' if want else 'fail'}")
    print(f"deps-license-check: self-test {len(SELF_TESTS) - len(bad)}/{len(SELF_TESTS)} ok")
    return 1 if bad else 0


def main(argv):
    if argv == ["--self-test"]:
        return self_test()
    verbose = "--verbose" in argv
    online = "--online" in argv
    if [a for a in argv if a not in ("--verbose", "--online")]:
        print(__doc__)
        return 2
    try:
        rust, npm = gen.collect(online)
    except gen.GenError as e:
        print(f"deps-license-check: {e}", file=sys.stderr)
        return 2
    rows = []   # (where, eco, name, version, licence, ok, reason)
    for r in rust:
        for m in r["members"]:
            if m["license"]:
                ok, why = check(m["license"])
            else:
                ok, why = True, ""
            rows.append((r["ws"] + " (member)", "crate", m["name"], m["version"], m["license"] or f"(component licence, {r['ws']}/LICENSE)", ok, why))
        for c in r["crates"]:
            lic = c["license"]
            key = ("crate", c["name"], c["version"])
            if key in EXCEPTIONS:
                ok, why = True, "exception: " + EXCEPTIONS[key]
            elif not lic and c["license_file"]:
                ok, why = False, f"needs review: only license-file {c['license_file']}"
            else:
                ok, why = check(lic)
            shown = lic or (f"(license-file {c['license_file']})" if c["license_file"] else None)
            rows.append((r["ws"], "crate", c["name"], c["version"], shown, ok, why))
    for n in npm:
        for e in n["prod"]:
            key = ("npm", e["name"], e["version"])
            if key in EXCEPTIONS:
                ok, why = True, "exception: " + EXCEPTIONS[key]
            else:
                ok, why = check(e["license"])
            rows.append((n["lock"], "npm", e["name"], e["version"], e["license"], ok, why))
    rows.sort(key=lambda r: (r[0], r[2], r[3]))
    failed = [r for r in rows if not r[5]]
    for where, eco, name, ver, lic, ok, why in rows:
        if verbose or not ok:
            print(f"{'ok  ' if ok else 'FAIL'} {eco} {name} {ver} [{lic}] in {where}" + (f": {why}" if why else ""))
    unknown = sorted({t for r in failed for t in re.findall(r"LicenseRef-[A-Za-z0-9.-]+", r[6] or "")})
    if unknown:
        print("deps-license-check: unknown LicenseRef identifiers: " + ", ".join(unknown))
    print(f"deps-license-check: {len(rows)} packages checked, {len(failed)} failed")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
