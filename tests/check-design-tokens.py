#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""No hard-coded design values in the web app: colours, fonts and motion come from the theme tokens.

    python3 -I tests/check-design-tokens.py            # from the repository root
    python3 -I tests/check-design-tokens.py --summary  # also print the counts per area
    python3 -I tests/check-design-tokens.py PATH...    # only these files or folders (still under web/)

Exit 0 = no violations, 1 = violations (or a broken allowlist). One line per violation,
`path:line: what`, then the last line `design-tokens: N violations, M allowlisted`.

Scanned: web/**/*.{ts,tsx,css} except
  - web/components/ui/** (the component library: it defines how tokens are used),
  - generated files (*.generated.ts, web/app/xploresuite.css, web/public/**, anything whose first
    lines say GENERATED), dependencies and build output (node_modules, .next, out),
  - tests (*.test.*, *.spec.*, __tests__/, test-utils, vitest setup): they assert values, they do
    not style anything,
  - tooling that never reaches a page: web/scripts/**, web/integration/**, web/repos/**,
    web/examples/**, web/vendor/**.
Flagged:
  colour      hex colours (#rgb #rgba #rrggbb #rrggbbaa) in CSS and in style/class/attribute
              strings; rgb()/rgba()/hsl()/hsla()/hwb()/lab()/lch()/oklab()/oklch() with literal
              values; color-mix() with a literal colour; named colours in CSS colour properties,
              style objects and fill/stroke/color attributes; Tailwind palette colour classes
              (bg-red-500, text-white, ...) and arbitrary colour classes (bg-[#fff], text-[rgb(..)])
  font        font-family / fontFamily values other than var(--xs-font-*) (or the mapped aliases
              var(--font-sans|--font-heading|--font-mono)), inherit and the generic keywords;
              Tailwind font-[...] arbitrary families
  motion      ms/s literals in transition / animation (CSS and style objects), cubic-bezier()
              literals, the ease / ease-in / ease-out / ease-in-out keywords, Tailwind
              duration-[..], ease-[..], delay-[..] and duration-N classes that the generated
              mapping (tools/brand_targets/bulwark.py TW_DURATIONS) does not remap onto tokens
Allowlist: tests/design-tokens-allowlist.txt, one entry per line
  path              # reason      every violation in the file
  path:LINE         # reason      violations on that line
  path:/REGEX/      # reason      violations on lines matching REGEX
path may be a glob (fnmatch: web/components/calendar/*.tsx).
The reason is required. Entries for web/admin/**, web/components/xploresuite/** and
web/xploresuite/** are refused (our own code and the console get converted, not excused), and
an entry that no longer matches anything is reported, so the list only shrinks.
"""
import fnmatch
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
WEB = "web"
ALLOWLIST = os.path.join("tests", "design-tokens-allowlist.txt")
NO_ALLOW = ("web/admin/", "web/components/xploresuite/", "web/xploresuite/")

SKIP_DIRS = {"node_modules", ".next", "out", "__tests__", "__mocks__", "coverage"}
SKIP_PREFIXES = ("web/components/ui/", "web/public/", "web/scripts/", "web/integration/", "web/repos/",
                 "web/examples/", "web/vendor/", "web/test/", "web/tests/", "web/e2e/")
SKIP_FILES = {"web/app/xploresuite.css", "web/vitest.setup.ts", "web/vitest.config.ts", "web/next.config.ts",
              "web/playwright.config.ts"}
EXTS = (".ts", ".tsx", ".css")

# Tailwind duration-N classes remapped onto the motion tokens by the generated web/app/xploresuite.css.
TW_DURATIONS_OK = {"75", "100", "150", "200", "250", "300", "500", "700", "1000"}

NAMED = ("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown "
         "burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan "
         "darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid "
         "darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet "
         "deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro "
         "ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki "
         "lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow "
         "lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray "
         "lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine "
         "mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen "
         "mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace "
         "olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred "
         "papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue "
         "saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey "
         "snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow "
         "yellowgreen").split()
NAMED_RE = r"(?:" + "|".join(sorted(NAMED, key=len, reverse=True)) + r")"
TW_PALETTE = ("slate gray zinc neutral stone red orange amber yellow lime green emerald teal cyan sky blue indigo "
              "violet purple fuchsia pink rose").split()
TW_PREFIX = r"(?:bg|text|border(?:-[trblxyse])?|ring(?:-offset)?|fill|stroke|from|via|to|outline|decoration|divide|placeholder|accent|caret|shadow)"

HEX = r"#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![0-9A-Za-z_-])"
RE_HEX = re.compile(r"(?<![\w&/#$.%-])" + HEX)
RE_TRANSPARENT = re.compile(r"rgba\(\s*0\s*,\s*0\s*,\s*0\s*,\s*0\s*\)")
RE_COLOR_FN = re.compile(r"\b(rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(\s*[-+.\d]")
RE_COLOR_MIX = re.compile(r"\bcolor-mix\(([^;{}]*)\)")
RE_TW_PALETTE = re.compile(r"(?<![\w-])(?:[a-z0-9-]+:)*" + TW_PREFIX + r"-(?:(?:" + "|".join(TW_PALETTE)
                           + r")-(?:50|[1-9]00|950)|white|black)(?:/\d+)?(?![\w-])")
RE_TW_ARB_COLOR = re.compile(r"(?<![\w-])(?:[a-z0-9-]+:)*" + TW_PREFIX + r"-\[(?:#|rgb|hsl|oklch|oklab|color-mix)[^\]]*\]")
RE_TW_FONT = re.compile(r"(?<![\w-])font-\[(?!var\(--xs-font)[^\]]*\]")
RE_TW_MOTION = re.compile(r"(?<![\w-])(?:[a-z0-9-]+:)*(?:duration-(\d+)|duration-\[[^\]]*\]|delay-\[[^\]]*\]|ease-\[[^\]]*\])(?![\w-])")
RE_BEZIER = re.compile(r"\bcubic-bezier\(\s*[-.\d]")
RE_CSS_DECL = re.compile(r"(?<![\w-])(-?[a-z][a-z-]*)\s*:\s*([^;{}]*)")
RE_STYLE_PROP = re.compile(r"(?<![\w$])([a-zA-Z]+)\s*:\s*(\"[^\"\n]*\"|'[^'\n]*'|`[^`\n]*`)")
RE_JSX_ATTR = re.compile(r"(?<![\w-])(fill|stroke|color|stopColor|stop-color|floodColor|lightingColor)=(\"[^\"]*\"|'[^']*'|\{\s*\"[^\"]*\"\s*\}|\{\s*'[^']*'\s*\})")
RE_TIME = re.compile(r"(?<![\w.-])(\d*\.?\d+)(ms|s)(?![\w-])")
RE_EASE_KW = re.compile(r"(?<![\w-])(ease|ease-in|ease-out|ease-in-out)(?![\w-])")
RE_NAMED = re.compile(r"(?<![\w-])" + NAMED_RE + r"(?![\w-])", re.I)

COLOR_PROPS = {"color", "background", "background-color", "background-image", "border", "border-color", "border-top",
               "border-right", "border-bottom", "border-left", "border-top-color", "border-right-color",
               "border-bottom-color", "border-left-color", "border-block", "border-inline", "border-block-color",
               "border-inline-color", "outline", "outline-color", "fill", "stroke", "box-shadow", "text-shadow",
               "caret-color", "accent-color", "text-decoration-color", "text-decoration", "column-rule",
               "column-rule-color", "stop-color", "flood-color", "lighting-color", "scrollbar-color", "filter"}
MOTION_PROPS = {"transition", "transition-duration", "transition-delay", "transition-timing-function", "animation",
                "animation-duration", "animation-delay", "animation-timing-function"}
STYLE_COLOR_KEYS = {"color", "background", "backgroundColor", "backgroundImage", "border", "borderColor", "borderTop",
                    "borderBottom", "borderLeft", "borderRight", "borderTopColor", "borderBottomColor",
                    "borderLeftColor", "borderRightColor", "outline", "outlineColor", "fill", "stroke", "boxShadow",
                    "textShadow", "caretColor", "accentColor", "textDecorationColor", "stopColor", "floodColor"}
STYLE_MOTION_KEYS = {"transition", "transitionDuration", "transitionDelay", "transitionTimingFunction", "animation",
                     "animationDuration", "animationDelay", "animationTimingFunction"}
FONT_OK = re.compile(r"^\s*(?:var\(--xs-font-[a-z]+\)|var\(--font-(?:sans|heading|mono)\)|inherit|initial|unset|"
                     r"monospace|sans-serif|serif|system-ui|ui-monospace|ui-sans-serif)\s*(?:!important)?\s*$")


def rel(p):
    return os.path.relpath(p, ROOT).replace(os.sep, "/")


def strip_comments(text, css):
    """Blank out comments (keeping newlines and columns) so commented-out values are not flagged."""
    out, i, n = [], 0, len(text)
    quote = None
    while i < n:
        c = text[i]
        if quote:
            out.append(c)
            if c == "\\" and i + 1 < n:
                out.append(text[i + 1])
                i += 2
                continue
            if c == quote or (c == "\n" and quote != "`"):
                quote = None
            i += 1
            continue
        if text.startswith("/*", i):
            j = text.find("*/", i + 2)
            j = n if j < 0 else j + 2
            out.append(re.sub(r"[^\n]", " ", text[i:j]))
            i = j
            continue
        if not css and text.startswith("//", i) and (i == 0 or text[i - 1] != ":"):
            j = text.find("\n", i)
            j = n if j < 0 else j
            out.append(" " * (j - i))
            i = j
            continue
        if c in "\"'" or (c == "`" and not css):
            quote = c
        out.append(c)
        i += 1
    return "".join(out)


def is_generated(text):
    head = text[:600]
    return "GENERATED by" in head or "@generated" in head


def is_instant(num, unit):
    """0 and sub-millisecond durations (0.01ms: 'off' in reduced-motion blocks) are not motion."""
    v = float(num) * (1000 if unit == "s" else 1)
    return v < 1


def literal_colours(value):
    """Literal colours inside a CSS value or style string (hex, numeric colour functions, named)."""
    found = [m.group(0) for m in RE_HEX.finditer(value)]
    found += [m.group(0) + "..." for m in RE_COLOR_FN.finditer(value)]
    v = re.sub(r"var\([^()]*\)|url\([^()]*\)", "", value)
    found += [m.group(0) for m in RE_NAMED.finditer(v)]
    return found


def scan_text(path, text):
    """[(line, message)] for one file's text."""
    css = path.endswith(".css")
    clean = strip_comments(text, css)
    out = []
    all_lines = clean.split("\n")
    for no, line in enumerate(all_lines, 1):
        if not line.strip():
            continue
        hits = []
        # ---- colour
        for m in RE_HEX.finditer(line):
            h = m.group(0)
            if re.fullmatch(r"#\d{3,4}", h):  # "#123": an issue/PR number unless clearly a colour
                before = line[:m.start()].rstrip()
                if not (css or before.endswith(("[", ":", "=", "(", ","))):
                    continue
            if not css:
                # TS/TSX: only inside a string, template or JSX attribute (not identifiers / private fields)
                before = line[:m.start()]
                if before.count('"') % 2 == 0 and before.count("'") % 2 == 0 and before.count("`") % 2 == 0:
                    continue
            hits.append(f"colour literal {h}")
        for m in RE_COLOR_FN.finditer(line):
            if RE_TRANSPARENT.match(line, m.start()):
                continue  # rgba(0, 0, 0, 0): 'transparent' as getComputedStyle reports it
            hits.append(f"colour literal {m.group(1)}(...)")
        for m in RE_COLOR_MIX.finditer(line):
            inner = re.sub(r"var\([^()]*\)", "", m.group(1))
            if RE_HEX.search(inner) or RE_COLOR_FN.search(inner) or RE_NAMED.search(re.sub(r"\bin\s+\w+", "", inner)):
                hits.append("colour literal in color-mix()")
        if css:
            for m in RE_CSS_DECL.finditer(line):
                prop, value = m.group(1).lower(), m.group(2)
                if prop.startswith("--"):
                    continue
                if (prop == "font-family" or prop in MOTION_PROPS) and not line[m.end():].lstrip().startswith(";"):
                    # a value that goes on over the next lines (up to the ';')
                    k = no
                    while k < len(all_lines) and k < no + 12 and not re.search(r"[;{}]", value):
                        value += " " + all_lines[k]
                        k += 1
                    value = re.split(r"[;{}]", value)[0]
                if prop in COLOR_PROPS:
                    for c in literal_colours(value):
                        if not c.startswith("#") and not c.endswith("..."):
                            hits.append(f"named colour {c} in {prop}")
                if prop == "font-family" and not FONT_OK.match(value):
                    hits.append(f"font-family {value.strip()}")
                if prop in MOTION_PROPS:
                    v = re.sub(r"var\([^()]*\)", "", value)
                    for t in RE_TIME.finditer(v):
                        if not is_instant(t.group(1), t.group(2)):
                            hits.append(f"duration literal {t.group(0)} in {prop}")
                    for e in RE_EASE_KW.finditer(v):
                        hits.append(f"easing keyword {e.group(0)} in {prop}")
        else:
            for m in RE_STYLE_PROP.finditer(line):
                key, value = m.group(1), m.group(2)[1:-1]
                if key in STYLE_COLOR_KEYS:
                    for c in literal_colours(value):
                        if not c.startswith("#") and not c.endswith("..."):
                            hits.append(f"named colour {c} in style {key}")
                if key == "fontFamily" and value.strip() and not value.strip().startswith("--") and not FONT_OK.match(value):
                    hits.append(f"fontFamily {value.strip()}")
                if key in STYLE_MOTION_KEYS:
                    v = re.sub(r"var\([^()]*\)", "", value)
                    for t in RE_TIME.finditer(v):
                        if not is_instant(t.group(1), t.group(2)):
                            hits.append(f"duration literal {t.group(0)} in style {key}")
                    for e in RE_EASE_KW.finditer(v):
                        hits.append(f"easing keyword {e.group(0)} in style {key}")
            for m in RE_JSX_ATTR.finditer(line):
                value = m.group(2).strip("{} \"'")
                if RE_NAMED.fullmatch(value.strip()):
                    hits.append(f"named colour {value.strip()} in {m.group(1)}=")
            for m in RE_TW_PALETTE.finditer(line):
                hits.append(f"palette colour class {m.group(0)}")
            for m in RE_TW_ARB_COLOR.finditer(line):
                hits.append(f"arbitrary colour class {m.group(0)}")
            for m in RE_TW_FONT.finditer(line):
                hits.append(f"arbitrary font class {m.group(0)}")
            for m in RE_TW_MOTION.finditer(line):
                if m.group(1) is not None and m.group(1) in TW_DURATIONS_OK:
                    continue
                hits.append(f"motion class {m.group(0)}")
        if css:
            for m in RE_TW_ARB_COLOR.finditer(line):
                hits.append(f"arbitrary colour class {m.group(0)}")
        for m in RE_BEZIER.finditer(line):
            hits.append("cubic-bezier() literal")
        # de-duplicate (a hex inside color-mix is one problem, reported once per kind)
        seen = []
        for h in hits:
            if h not in seen:
                seen.append(h)
        out += [(no, h) for h in seen]
    return out


def wanted(path):
    r = rel(path)
    if not r.startswith(WEB + "/") or not r.endswith(EXTS):
        return False
    if r in SKIP_FILES or r.startswith(SKIP_PREFIXES):
        return False
    parts = r.split("/")
    if any(p in SKIP_DIRS for p in parts):
        return False
    base = parts[-1]
    if re.search(r"\.(test|spec)\.[cm]?[jt]sx?$", base) or base.endswith(".generated.ts") or base.startswith("test-utils"):
        return False
    return True


def walk(targets):
    for t in targets:
        t = os.path.join(ROOT, t) if not os.path.isabs(t) else t
        if os.path.isfile(t):
            if wanted(t):
                yield t
            continue
        for dirpath, dirs, files in os.walk(t):
            dirs[:] = sorted(d for d in dirs if d not in SKIP_DIRS)
            for f in sorted(files):
                p = os.path.join(dirpath, f)
                if wanted(p):
                    yield p


class Allow:
    def __init__(self, path, lines=None):
        """Reads the allowlist at `path`, or `lines` when given (path is then only used in messages)."""
        self.entries, self.errors = [], []
        if lines is None:
            if not os.path.exists(path):
                return
            with open(path, encoding="utf-8") as f:
                lines = f.read().split("\n")
        for no, raw in enumerate(lines, 1):
            line = raw.rstrip("\n")
            if not line.strip() or line.lstrip().startswith("#"):
                continue
            spec, sep, reason = line.partition(" #")
            spec = spec.strip()
            if not sep or not reason.strip():
                self.errors.append(f"{rel(path)}:{no}: allowlist entry without a '# reason'")
                continue
            m = re.fullmatch(r"([^:]+)(?::(\d+)|:/(.*)/)?", spec)
            if not m:
                self.errors.append(f"{rel(path)}:{no}: cannot read allowlist entry {spec!r}")
                continue
            p, ln, rx = m.group(1), m.group(2), m.group(3)
            fixed = p.split("*")[0]  # a glob may not reach into a protected folder either
            if p.startswith(NO_ALLOW) or ("*" in p and any(n.startswith(fixed) for n in NO_ALLOW)):
                self.errors.append(f"{rel(path)}:{no}: {p} may not be allowlisted (convert it to tokens)")
                continue
            try:
                rx_c = re.compile(rx) if rx is not None else None
            except re.error as e:
                self.errors.append(f"{rel(path)}:{no}: bad pattern: {e}")
                continue
            self.entries.append({"no": no, "path": p, "line": int(ln) if ln else None, "rx": rx_c, "used": 0})

    def match(self, path, line_no, line_text):
        for e in self.entries:
            if e["path"] != path and not ("*" in e["path"] and fnmatch.fnmatchcase(path, e["path"])):
                continue
            if e["line"] is not None and e["line"] != line_no:
                continue
            if e["rx"] is not None and not e["rx"].search(line_text):
                continue
            e["used"] += 1
            return True
        return False


def area(path):
    return "web/admin" if path.startswith("web/admin/") else "web (outside admin)"


def main(argv):
    summary = "--summary" in argv
    targets = [a for a in argv if not a.startswith("--")] or [WEB]
    allow = Allow(os.path.join(ROOT, ALLOWLIST))
    violations, allowed = [], 0
    counts = {}
    full_scan = targets == [WEB]
    for p in walk(targets):
        r = rel(p)
        try:
            with open(p, encoding="utf-8") as f:
                text = f.read()
        except (UnicodeDecodeError, OSError) as e:
            violations.append(f"{r}:1: cannot read: {e}")
            continue
        if is_generated(text):
            continue
        lines = text.split("\n")
        for no, msg in scan_text(r, text):
            if allow.match(r, no, lines[no - 1] if no - 1 < len(lines) else ""):
                allowed += 1
                continue
            violations.append(f"{r}:{no}: {msg}")
            counts[area(r)] = counts.get(area(r), 0) + 1
    problems = list(allow.errors)
    if full_scan:
        problems += [f"{ALLOWLIST}:{e['no']}: unused allowlist entry {e['path']} (remove it)" for e in allow.entries if not e["used"]]
    for v in violations + problems:
        print(v)
    if summary:
        for k in ("web (outside admin)", "web/admin"):
            print(f"design-tokens: {k}: {counts.get(k, 0)} violations")
        print(f"design-tokens: allowlist entries: {len(allow.entries)}")
    total = len(violations) + len(problems)
    print(f"design-tokens: {total} violations, {allowed} allowlisted")
    return 1 if total else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
