#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Translate upstream paths to XploreSuite paths through upstream-map.toml.

    tools/upstream-map.py ours <component> <upstream-path>...   our path for each upstream path
                                                               ("merge:<file>" / "skip:<reason>")
    tools/upstream-map.py upstream <component> <our-path>...    the reverse (for review/diffs)
    tools/upstream-map.py targets <component>                  our path prefixes for <component>
    tools/upstream-map.py info <component>                     repository / tag / commit
    tools/upstream-map.py rewrite <component> <in.patch> <out.patch> <manual.patch>
        Rewrite every path of a `git diff` patch (as written by tools/port-upstream.sh) to ours.
        Sections of `merge` files go to <manual.patch> (with their upstream paths, plus a
        header naming our file); `skip` sections are dropped. Prints one summary line per kind.
    tools/upstream-map.py check                                 validate the map (CI)

Options: --map <file> (default: upstream-map.toml at the repository root).
Python 3.11+ standard library only.
"""
import os
import re
import sys
import tomllib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class MapError(Exception):
    pass


def load(path):
    with open(path, "rb") as f:
        data = tomllib.load(f)
    comps = {}
    for name, sec in data.items():
        rules = []
        for r in sec.get("path", []):
            up = r.get("upstream")
            kinds = [k for k in ("ours", "merge", "skip") if k in r]
            if up is None or len(kinds) != 1:
                raise MapError(f"{name}: each [[{name}.path]] needs `upstream` and exactly one of ours/merge/skip: {r}")
            rules.append((up, kinds[0], r[kinds[0]]))
        if not rules:
            raise MapError(f"{name}: no [[{name}.path]] rules")
        rules.sort(key=lambda r: -len(r[0]))
        comps[name] = {"meta": {k: v for k, v in sec.items() if k != "path"}, "rules": rules}
    return comps


def matches(prefix, path):
    if prefix == "":
        return True
    if prefix.endswith("/"):
        return path.startswith(prefix)
    return path == prefix


def ours(comp, path):
    for up, kind, val in comp["rules"]:
        if matches(up, path):
            if kind == "ours":
                return ("ours", val + path[len(up):] if up.endswith("/") or up == "" else val)
            return (kind, val)
    raise MapError(f"no rule for upstream path {path}")


def upstream(comp, path):
    best = None
    for up, kind, val in comp["rules"]:
        if kind != "ours":
            continue
        if (val.endswith("/") and path.startswith(val)) or path == val:
            cand = up + path[len(val):] if val.endswith("/") else up
            # the reverse must round-trip through the forward map
            if ours(comp, cand) == ("ours", path) and (best is None or len(val) > best[0]):
                best = (len(val), cand)
    return best[1] if best else None


def targets(comp):
    out = []
    for up, kind, val in comp["rules"]:
        if kind == "ours" and val not in out:
            out.append(val)
        elif kind == "merge" and val not in out:
            out.append(val)
    return sorted(out)


# ---- patch rewriting ----------------------------------------------------------------------

def unquote(p):
    """git's C-style quoted path ("a/x\\303\\244") -> str."""
    if not (p.startswith('"') and p.endswith('"')):
        return p
    body = p[1:-1]
    out = bytearray()
    i = 0
    esc = {"n": 10, "t": 9, '"': 34, "\\": 92, "a": 7, "b": 8, "f": 12, "r": 13, "v": 11}
    while i < len(body):
        c = body[i]
        if c == "\\":
            n = body[i + 1]
            if n in esc:
                out.append(esc[n]); i += 2
            else:
                out.append(int(body[i + 1:i + 4], 8)); i += 4
        else:
            out.extend(c.encode("utf-8")); i += 1
    return out.decode("utf-8", errors="surrogateescape")


def quote(p):
    if re.search(r'[\x00-\x1f"\\]', p):
        return '"' + p.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n").replace("\t", "\\t") + '"'
    return p


HDR = re.compile(r'^diff --git (".*?(?<!\\)"|\S+) (".*?(?<!\\)"|\S+)$')


def split_sections(text):
    lines = text.splitlines(keepends=True)
    pre, secs, cur = [], [], None
    for ln in lines:
        if ln.startswith("diff --git "):
            cur = [ln]
            secs.append(cur)
        elif cur is None:
            pre.append(ln)
        else:
            cur.append(ln)
    return pre, secs


def strip_side(p):
    p = unquote(p)
    if p == "/dev/null":
        return None
    if p[:2] in ("a/", "b/"):
        return p[2:]
    raise MapError(f"unexpected path in patch: {p}")


def rewrite_section(sec, comp):
    m = HDR.match(sec[0].rstrip("\n"))
    if not m:
        raise MapError(f"cannot parse: {sec[0].strip()}")
    a, b = strip_side(m.group(1)), strip_side(m.group(2))
    if a != b:
        raise MapError(f"renames are not supported (diff with --no-renames): {a} -> {b}")
    kind, val = ours(comp, a)
    if kind != "ours":
        return kind, val, a, sec
    new = val

    def sub_path(line, prefix):
        rest = line[len(prefix):].rstrip("\n")
        if rest == "/dev/null":
            return line
        side = rest[:2] if not rest.startswith('"') else unquote(rest)[:2]
        return prefix + quote(side + new) + "\n"

    out = [f"diff --git {quote('a/' + new)} {quote('b/' + new)}\n"]
    in_hunk = False
    for ln in sec[1:]:
        if ln.startswith("@@"):
            in_hunk = True
        if not in_hunk:
            if ln.startswith("--- "):
                ln = sub_path(ln, "--- ")
            elif ln.startswith("+++ "):
                ln = sub_path(ln, "+++ ")
            elif ln.startswith("Binary files "):
                ln = ln.replace(f"a/{a}", f"a/{new}").replace(f"b/{a}", f"b/{new}")
        out.append(ln)
    return "ours", new, a, out


def rewrite(comp, src, dst, manual):
    with open(src, encoding="utf-8", errors="surrogateescape") as f:
        text = f.read()
    pre, secs = split_sections(text)
    out, man, counts, merged, skipped = list(pre), [], {"ours": 0, "merge": 0, "skip": 0}, [], []
    for sec in secs:
        kind, val, up, lines = rewrite_section(sec, comp)
        counts[kind] += 1
        if kind == "ours":
            out.extend(lines)
        elif kind == "merge":
            man.append(f"# upstream {up} -> merge by hand into {val}\n")
            man.extend(lines)
            merged.append(f"{up} -> {val}")
        else:
            skipped.append(f"{up} ({val})")
    with open(dst, "w", encoding="utf-8", errors="surrogateescape") as f:
        f.write("".join(out))
    with open(manual, "w", encoding="utf-8", errors="surrogateescape") as f:
        f.write("".join(man))
    print(f"mapped {counts['ours']} file(s)")
    for m in merged:
        print(f"merge-by-hand {m}")
    for s in skipped:
        print(f"skipped {s}")


def main(argv):
    mp = os.path.join(ROOT, "upstream-map.toml")
    if len(argv) > 2 and argv[1] == "--map":
        mp = argv[2]
        argv = argv[:1] + argv[3:]
    if len(argv) < 2:
        print(__doc__, file=sys.stderr)
        return 2
    comps = load(mp)
    cmd = argv[1]
    if cmd == "check":
        for name, c in comps.items():
            if not any(up == "" for up, _, _ in c["rules"]):
                raise MapError(f"{name}: no catch-all rule (upstream = \"\")")
        print(f"upstream-map: {len(comps)} components, {sum(len(c['rules']) for c in comps.values())} rules: ok")
        return 0
    if len(argv) < 3 or argv[2] not in comps:
        raise MapError(f"unknown component {argv[2] if len(argv) > 2 else ''!r}; known: {', '.join(sorted(comps))}")
    comp = comps[argv[2]]
    if cmd == "ours":
        for p in argv[3:]:
            kind, val = ours(comp, p)
            print(val if kind == "ours" else f"{kind}:{val}")
    elif cmd == "upstream":
        for p in argv[3:]:
            print(upstream(comp, p) or "")
    elif cmd == "targets":
        print("\n".join(targets(comp)))
    elif cmd == "info":
        for k, v in sorted(comp["meta"].items()):
            print(f"{k}={v}")
    elif cmd == "rewrite":
        rewrite(comp, argv[3], argv[4], argv[5])
    else:
        raise MapError(f"unknown command {cmd}")
    return 0


if __name__ == "__main__":
    try:
        sys.exit(main(sys.argv))
    except MapError as e:
        print(f"upstream-map: {e}", file=sys.stderr)
        sys.exit(1)
