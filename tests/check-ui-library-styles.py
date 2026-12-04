#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""The component library's own stylesheets use tokens only.

tests/check-design-tokens.py skips web/components/ui (the library defines how tokens are used), so this
check covers it: every colour, font, duration, corner radius and shadow in web/components/ui/**/*.css
comes from a token (--xs-*, or --focus-ring-* from app/accessibility.css), never a literal. The tokens
themselves live in styles/tokens.generated.css (from brand/brand.json), which is not checked.

Flagged, outside comments and outside custom-property definitions:
  - hex colours (#abc, #aabbcc, #aabbccdd) and rgb()/rgba()/hsl()/hsla()/oklch()/lab()/color() literals;
  - named colours other than transparent / currentColor / inherit / initial / unset / none;
  - font-family values that are not var(...) or inherit;
  - durations (120ms, .2s) in transition / animation (+ -duration / -delay) declarations;
  - border-radius / *-radius values with a non-zero length that is not var(...) (50% and 0 are shapes);
  - box-shadow values with a literal colour.
A line can opt out with the comment `/* literal-ok: <reason> */` on the same line.

  python3 -I tests/check-ui-library-styles.py [--root DIR]     exit 1 when any literal is found
"""
import argparse
import os
import re
import sys

LIB = "web/components/ui"
SKIP = {"web/components/ui/styles/tokens.generated.css"}

HEX = re.compile(r"(?<![\w&-])#[0-9a-fA-F]{3,8}\b")
FUNC = re.compile(r"\b(rgba?|hsla?|oklch|oklab|lab|lch|color)\(")
NAMED = re.compile(r"(?<![\w-])(white|black|red|green|blue|gray|grey|yellow|orange|purple|pink|silver|navy)(?![\w-])", re.I)
DURATION = re.compile(r"(?<![\w.-])\d*\.?\d+m?s\b")
LENGTH = re.compile(r"(?<![\w.-])(\d*\.?\d+)(px|rem|em)\b")
COLOUR_PROPS = ("color", "background", "background-color", "border", "border-color", "outline", "outline-color",
                "fill", "stroke", "box-shadow", "text-decoration-color", "caret-color", "accent-color",
                "border-top", "border-bottom", "border-left", "border-right", "border-inline-start",
                "border-inline-end", "border-block-start", "border-block-end", "column-rule", "text-shadow")


def strip_comments(text):
    # keep line structure so line numbers survive
    return re.sub(r"/\*.*?\*/", lambda m: "".join("\n" if c == "\n" else " " for c in m.group(0)), text, flags=re.S)


def declarations(text):
    """(line, property, value) for every declaration; custom properties skipped."""
    clean = strip_comments(text)
    for m in re.finditer(r"([{;]\s*)([-a-zA-Z]+)\s*:\s*([^;{}]*)", clean):
        prop = m.group(2).lower()
        if prop.startswith("--"):
            continue
        line = clean.count("\n", 0, m.start(2)) + 1
        yield line, prop, m.group(3)


def strip_vars(value):
    # var(--x, fallback): the fallback may legitimately be a literal only if it is a keyword; drop the whole call
    out, depth, i = [], 0, 0
    while i < len(value):
        if value.startswith("var(", i) and depth == 0:
            depth, i = 1, i + 4
            while i < len(value) and depth:
                depth += {"(": 1, ")": -1}.get(value[i], 0)
                i += 1
            out.append(" VAR ")
            continue
        out.append(value[i])
        i += 1
    return "".join(out)


def problems(prop, value):
    v = strip_vars(value)
    found = []
    if HEX.search(v):
        found.append("hex colour")
    if FUNC.search(v):
        found.append("colour function")
    if prop in COLOUR_PROPS and NAMED.search(v):
        found.append("named colour")
    if prop == "font-family" and v.strip().lower() not in ("var", "inherit", "") and not v.strip() == "VAR":
        found.append("font family")
    if (prop.startswith("transition") or prop.startswith("animation")) and any(
            float(re.sub(r"m?s$", "", d) or 0) != 0 for d in DURATION.findall(v)):
        found.append("duration")
    # a radius derived from a token (calc/max over var()) or a shape (pill 999px, 50%) is fine
    if prop.endswith("radius") and "VAR" not in v:
        if any(float(n or 0) != 0 and n != "999" for n, _ in LENGTH.findall(v)):
            found.append("radius")
    if prop == "font":
        rest = re.sub(r"VAR|\d*\.?\d+(px|rem|em|%)?|/|,|!important", " ", v)
        rest = re.sub(r"\b(inherit|initial|unset|normal|bold|bolder|lighter|italic|oblique|small-caps)\b", " ", rest, flags=re.I)
        if rest.strip():
            found.append("font shorthand")
    return found


def scan(root):
    out = []
    base = os.path.join(root, LIB)
    for dirpath, _, files in os.walk(base):
        if "node_modules" in dirpath or "__tests__" in dirpath:
            continue
        for name in sorted(files):
            if not name.endswith(".css"):
                continue
            full = os.path.join(dirpath, name)
            rel = os.path.relpath(full, root).replace(os.sep, "/")
            if rel in SKIP:
                continue
            with open(full, encoding="utf-8") as fh:
                text = fh.read()
            lines = text.split("\n")
            for line, prop, value in declarations(text):
                if "literal-ok:" in lines[line - 1]:
                    continue
                for what in problems(prop, value):
                    out.append(f"{rel}:{line}: {what} in {prop}: {value.strip()[:80]}")
    return out


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", default=os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    args = ap.parse_args(argv)
    found = scan(args.root)
    for f in found:
        print(f)
    print(f"check-ui-library-styles: {len(found)} literal(s) in {LIB} stylesheets")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
