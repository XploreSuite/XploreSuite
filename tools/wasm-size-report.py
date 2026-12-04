#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Where the bytes of a WebAssembly module go: section sizes, and code size per Rust crate.

    python3 -I tools/wasm-size-report.py <module.wasm> [--top N] [--json out.json]

Per-crate figures need the function names (the `name` section): run it on Cargo's output
(build/target/wasm32-unknown-unknown/office-web/ibis_office_app.wasm), not on the shipped module, which
has no names. Data segments are counted as one figure (they carry no names). No dependencies.
"""
import json
import re
import sys
from collections import defaultdict

SECTIONS = {0: "custom", 1: "type", 2: "import", 3: "function", 4: "table", 5: "memory", 6: "global",
            7: "export", 8: "start", 9: "element", 10: "code", 11: "data", 12: "datacount", 13: "tag"}


def leb(buf, pos):
    result = shift = 0
    while True:
        b = buf[pos]
        pos += 1
        result |= (b & 0x7F) << shift
        if b < 0x80:
            return result, pos
        shift += 7


def crate_of(name):
    """The crate a (legacy- or v0-mangled, or demangled) Rust symbol belongs to."""
    n = name
    m = re.match(r"_ZN(\d+)", n)
    if m:
        ln = int(m.group(1))
        start = m.end()
        return n[start:start + ln]
    if n.startswith("_R"):
        m = re.search(r"C(?:s[0-9a-zA-Z]*_)?(\d+)([A-Za-z_][A-Za-z0-9_]*)", n)
        if m:
            return m.group(2)[: int(m.group(1))]
    # demangled: "<crate::path as ...>::f" or "crate::path::f"
    n = n.lstrip("<&*")
    if n.startswith("impl "):
        n = n[5:]
    m = re.match(r"([A-Za-z_][A-Za-z0-9_]*)::", n)
    if m:
        return m.group(1)
    return "(other)" if n else "(unnamed)"


def main():
    args = sys.argv[1:]
    if not args:
        sys.exit(__doc__)
    path = args[0]
    top = int(args[args.index("--top") + 1]) if "--top" in args else 40
    out_json = args[args.index("--json") + 1] if "--json" in args else None
    buf = open(path, "rb").read()
    assert buf[:4] == b"\0asm", "not a wasm module"
    pos = 8
    sections = defaultdict(int)
    custom = defaultdict(int)
    imported_funcs = 0
    bodies = []
    names = {}
    while pos < len(buf):
        sid = buf[pos]
        size, p = leb(buf, pos + 1)
        end = p + size
        label = SECTIONS.get(sid, f"id{sid}")
        if sid == 0:
            nlen, q = leb(buf, p)
            cname = buf[q:q + nlen].decode("utf-8", "replace")
            custom[cname] += end - pos
            label = f"custom:{cname}"
            if cname == "name":
                r = q + nlen
                while r < end:
                    sub = buf[r]
                    sublen, r2 = leb(buf, r + 1)
                    if sub == 1:
                        count, s = leb(buf, r2)
                        for _ in range(count):
                            idx, s = leb(buf, s)
                            ln, s = leb(buf, s)
                            names[idx] = buf[s:s + ln].decode("utf-8", "replace")
                            s += ln
                    r = r2 + sublen
        elif sid == 2:
            count, q = leb(buf, p)
            for _ in range(count):
                for _ in range(2):
                    ln, q = leb(buf, q)
                    q += ln
                kind = buf[q]
                q += 1
                if kind == 0:
                    _, q = leb(buf, q)
                    imported_funcs += 1
                elif kind == 1:
                    q += 1
                    flags = buf[q]
                    q += 1
                    _, q = leb(buf, q)
                    if flags & 1:
                        _, q = leb(buf, q)
                elif kind == 2:
                    flags = buf[q]
                    q += 1
                    _, q = leb(buf, q)
                    if flags & 1:
                        _, q = leb(buf, q)
                elif kind == 3:
                    q += 2
                elif kind == 4:
                    q += 1
                    _, q = leb(buf, q)
        elif sid == 10:
            count, q = leb(buf, p)
            for i in range(count):
                blen, q2 = leb(buf, q)
                bodies.append((imported_funcs + i, q2 + blen - q))
                q = q2 + blen
        sections[label] += end - pos
        pos = end

    total = len(buf)
    print(f"{path}: {total:,} bytes")
    for label, size in sorted(sections.items(), key=lambda kv: -kv[1]):
        print(f"  {label:<32} {size:>12,}  {100 * size / total:5.1f}%")
    per_crate = defaultdict(int)
    per_fn = []
    for idx, size in bodies:
        name = names.get(idx, "")
        per_crate[crate_of(name) if name else "(no names)"] += size
        per_fn.append((size, name))
    code = sum(s for _, s in bodies)
    print(f"\ncode by crate ({len(bodies):,} functions, {code:,} bytes{'' if names else '; no name section: run on Cargo output'}):")
    for crate, size in sorted(per_crate.items(), key=lambda kv: -kv[1])[:top]:
        print(f"  {crate:<40} {size:>12,}  {100 * size / code:5.1f}%")
    print(f"\nlargest functions:")
    for size, name in sorted(per_fn, reverse=True)[:min(top, 25)]:
        print(f"  {size:>10,}  {name[:150]}")
    if out_json:
        with open(out_json, "w", encoding="utf-8") as f:
            json.dump({"total": total, "sections": sections, "crates": per_crate}, f, indent=1, sort_keys=True)


if __name__ == "__main__":
    main()
