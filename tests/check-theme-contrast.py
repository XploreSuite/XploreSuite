#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""WCAG AA contrast of every theme x mode in brand/brand.json.

    python3 -I tests/check-theme-contrast.py          # from the repository root
    python3 -I tests/check-theme-contrast.py -v       # also list every pair checked

Exit 0 when every pair passes, 1 otherwise (one line per failure:
`<theme> <mode>: <fg> <hex> on <bg> <hex> = <ratio> < <min> (<why>)`).

The pairs are the ones brand/style-options/src/build.mjs checks (text 4.5:1, large text and UI
parts 3:1), plus the pairs the component library's stylesheets create (LIBRARY_PAIRS), plus the pairs our variable mappings create: tools/brand_targets/bulwark.py,
webui.py and the shell CSS put some colours on backgrounds the style sheet itself never pairs
them with (status colours as text on the content surface, the bar's secondary text on the bar).
A pair is skipped when the theme does not define both colours (app tile colours exist only in
themes with layout.appTiles "colour"); railFocus defaults to focus, as in the generators.
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

# [fg, bg, min, why]; mirrors build.mjs `pairs` (app colours renamed: cSaf -> appSaffron, ...)
STYLE_PAIRS = [
    ("text", "bg", 4.5), ("text", "surface", 4.5), ("text", "surface2", 4.5), ("text", "sel", 4.5), ("text", "hover", 4.5),
    ("text", "inputBg", 4.5),
    ("muted", "bg", 4.5), ("muted", "surface", 4.5), ("muted", "surface2", 4.5), ("muted", "sel", 4.5), ("muted", "hover", 4.5),
    ("link", "surface", 4.5), ("link", "surface2", 4.5), ("link", "hover", 4.5),
    ("onPrimary", "primary", 4.5), ("onPrimary", "primaryHover", 4.5), ("secText", "secBg", 4.5), ("secText", "hover", 4.5),
    ("onOn", "on", 3), ("on", "surface", 3), ("on", "surface2", 3),
    ("ctrl", "surface", 3), ("ctrl", "surface2", 3), ("ctrl", "inputBg", 3), ("focus", "surface", 3), ("focus", "surface2", 3),
    ("unread", "surface", 3), ("unread", "sel", 3),
    ("railFg", "railBg", 4.5), ("railFg", "railHover", 4.5), ("railActFg", "railActBg", 4.5),
    ("topFg", "topBg", 4.5), ("topFg", "topHover", 3), ("searchFg", "searchBg", 4.5), ("topFg", "searchBg", 4.5),
    ("focusTop", "topBg", 3), ("railFocus", "railBg", 3), ("toastLink", "toastBg", 3),
    ("okFg", "okBg", 4.5), ("warnFg", "warnBg", 4.5), ("badFg", "badBg", 4.5),
    ("toastFg", "toastBg", 4.5), ("toastLink", "toastBg", 4.5), ("avatarFg", "avatarBg", 4.5), ("sheetIc", "surface", 3),
    ("appSaffron", "railBg", 3), ("appGreen", "railBg", 3), ("appIndigo", "railBg", 3), ("appRed", "railBg", 3), ("appAdmin", "railBg", 3),
    ("appSaffron", "appSaffronTint", 3), ("appGreen", "appGreenTint", 3), ("appIndigo", "appIndigoTint", 3),
    ("appRed", "appRedTint", 3), ("appAdmin", "appAdminTint", 3),
    ("appOn", "appSaffron", 3), ("appOn", "appGreen", 3), ("appOn", "appIndigo", 3), ("appOn", "appRed", 3), ("appOn", "appAdmin", 3),
]
STYLE_PAIRS = [p + ("style sheet pair",) for p in STYLE_PAIRS]

# Pairs created by our mappings (see the generators); same thresholds.
MAPPING_PAIRS = [
    # webmail / admin: status colours as text on the content surface, and the surface as text on them
    ("okFg", "surface", 4.5, "success text on content (bulwark.py --color-success)"),
    ("warnFg", "surface", 4.5, "warning text on content (bulwark.py --color-warning)"),
    ("badFg", "surface", 4.5, "danger text on content (bulwark.py --color-destructive)"),
    ("link", "bg", 4.5, "info/link text on the ground (admin --info on --background)"),
    ("muted", "inputBg", 4.5, "placeholder text in a field"),
    ("text", "secBg", 4.5, "text on a secondary button"),
    ("unread", "bg", 3, "unread dot on the ground (sidebar)"),
    ("text", "warnBg", 4.5, "note text (bulwark.py --color-note)"),
    # the shared bar (xs-shell.css): section label and icons in --xs-bar-muted
    ("searchFg", "topBg", 4.5, "bar secondary text (xs-shell.css --xs-bar-muted)"),
    ("searchFg", "topHover", 3, "bar icon on hover"),
    # app switcher menu and About dialog: accent text uses link / on, never primary (a fill colour that
    # can be a light saffron); the current app's label is link on sel
    ("link", "sel", 4.5, "current app label on its selection (xs-shell.css); info text on --color-info-soft"),
]

# Pairs the component library (web/components/ui/styles/*.css) creates; same thresholds. Keep in step
# with the stylesheets: a new colour-on-colour pairing there gets a line here.
LIBRARY_PAIRS = [
    ("badBg", "badFg", 4.5, "danger button on hover: its fill and text swap (actions.css)"),
    ("badFg", "surface2", 4.5, "field error text in a side panel (inputs.css .xs-error)"),
    ("badFg", "bg", 4.5, "field error text on the ground"),
    ("badFg", "inputBg", 3, "invalid field border (inputs.css)"),
    ("muted", "surface2", 4.5, "disabled button and field text (actions.css, inputs.css)"),
    ("link", "hover", 4.5, "ghost button label on hover (actions.css)"),
    ("text", "sel", 4.5, "count pill, pressed toolbar button, drag-over file drop"),
    ("ctrl", "inputBg", 3, "checkbox, radio and switch track border at rest"),
    ("onOn", "on", 3, "checkbox tick, radio dot and switch knob when on"),
    ("on", "inputBg", 3, "checked control fill against the field background"),
    ("topFg", "topBg", 4.5, "inverse buttons and top-bar text"),
    ("text", "surface2", 4.5, "table header and side panel text"),
    ("unread", "sel", 4.5, "unread count text on the current sidebar item (shell.css .xs-sidenav-count)"),
    ("unread", "hover", 4.5, "unread count text on a hovered sidebar item"),
    ("unread", "surface", 4.5, "unread count text in a sidebar on the surface"),
    ("unread", "surface2", 4.5, "unread count text in a sidebar on the side panel"),
    ("unread", "bg", 4.5, "unread count text in a sidebar on the ground"),
]


def lum(hex_):
    h = hex_.lstrip("#")
    if len(h) == 3:
        h = "".join(c * 2 for c in h)
    if len(h) != 6:
        raise ValueError(f"not an opaque #rrggbb colour: {hex_}")
    out = 0.0
    for i, w in enumerate((0.2126, 0.7152, 0.0722)):
        v = int(h[2 * i:2 * i + 2], 16) / 255
        v = v / 12.92 if v <= 0.03928 else ((v + 0.055) / 1.055) ** 2.4
        out += v * w
    return out


def ratio(a, b):
    x, y = sorted((lum(a), lum(b)), reverse=True)
    return (x + 0.05) / (y + 0.05)


def check(tokens, verbose=False):
    failures, checked = [], 0
    for theme in tokens["themes"]:
        for mode in ("light", "dark"):
            c = dict(theme["colors"][mode])
            c.setdefault("railFocus", c.get("focus"))
            for fg, bg, minimum, why in STYLE_PAIRS + MAPPING_PAIRS + LIBRARY_PAIRS:
                if fg not in c or bg not in c or not c[fg] or not c[bg]:
                    continue
                r = ratio(c[fg], c[bg])
                checked += 1
                line = f"{theme['id']} {mode}: {fg} {c[fg]} on {bg} {c[bg]} = {r:.2f}"
                if r + 1e-9 < minimum:
                    failures.append(f"{line} < {minimum} ({why})")
                elif verbose:
                    print(f"ok   {line} >= {minimum}")
    return checked, failures


def main(argv):
    path = os.path.join(ROOT, "brand", "brand.json")
    with open(path, encoding="utf-8") as f:
        tokens = json.load(f)
    if not tokens.get("themes"):
        print("theme-contrast: brand/brand.json has no themes")
        return 1
    checked, failures = check(tokens, "-v" in argv)
    for line in failures:
        print(line)
    print(f"theme-contrast: {checked} pairs checked in {len(tokens['themes'])} themes x 2 modes, {len(failures)} failures")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
