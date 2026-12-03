# SPDX-License-Identifier: AGPL-3.0-only
"""The theme layer of brand/brand.json, shared by tools/apply-brand.py and every brand target.

Not a target itself (the leading underscore keeps tools/apply-brand.py from running it); the
generator loads it once and hangs it on the context as `ctx.th`.

brand.json keys used here:
  defaultTheme   id of the theme used when none is chosen (or the stored one is unknown)
  themes[]       {id, name, description, fonts:{ui, display?, mono?}, layout:{...}, colors:{light, dark},
                  metrics, radii, shadows, typeScale[{size, name}], spacing[], motion, preview[]}
  typefaces      {<id>: {family, fallback, license, url, faces[]}}: every UI face a theme can name
  fonts.display / fonts.mono   fixed brand faces (Sora headings + wordmark; system mono)
  motion         the older shared motion block (integrate-office): fallbacks in var() only

THE CONTRACT (CSS custom properties, <html> attributes, storage, event) is written out in
CONTRACT below and copied into the header of every generated file that carries it.
"""
import json
import re

# ---------------------------------------------------------------------------------------------
CONTRACT = """\
XploreSuite theme contract (generated from brand/brand.json by tools/apply-brand.py)

<html> attributes (set before first paint by the boot script, then by the runtime):
  data-xs-theme="<theme id>"         calm-indigo | crisp-grid | friendly-rounded | bold-navy | paper-ink
  data-xs-mode="light|dark"          the resolved mode; class "dark" / "light" and color-scheme kept in step
  data-xs-rail="icons|labelled"      app rail: icon-only, or icon + label
  data-xs-app-tiles="plain|colour"   app tiles: neutral, or each app in its own colour (--xs-c-app-*)
  data-xs-bar="plain|inverse|brand"  top bar: surface-coloured, black, or brand navy (colours: --xs-c-top-*)
  data-xs-buttons="rounded|pill|square"
  data-xs-shadows="on|off"           off: tone-on-tone layers, no drop shadows
  data-xs-density="compact|comfortable|spacious"
  data-xs-rail-bar="on|off"          a bar marks the active app in the rail
  data-xs-selection="none|bar"       a bar marks the selected row
  data-xs-numbers="tabular|proportional"
Storage (localStorage): 'xs-theme' = mode preference 'system' | 'light' | 'dark' (unchanged key);
  'xs-style' = theme id (missing or unknown: the default theme).
Event: window 'xs-themechange', detail {theme: resolved mode, mode: resolved mode,
  preference: mode preference, themeId: theme id}. 'theme' stays the resolved mode for older
  listeners (admin themeSync, office glue).
CSS custom properties (all on :root, all switch at runtime with the attributes):
  --xs-c-<kebab colour key>           every key of themes[].colors.<mode>, e.g. --xs-c-bg, --xs-c-surface,
                                      --xs-c-surface2, --xs-c-text, --xs-c-muted, --xs-c-border, --xs-c-ctrl,
                                      --xs-c-primary, --xs-c-on-primary, --xs-c-link, --xs-c-sel, --xs-c-hover,
                                      --xs-c-focus, --xs-c-rail-*, --xs-c-top-*, --xs-c-search-*, --xs-c-ok-bg/-fg,
                                      --xs-c-warn-*, --xs-c-bad-*, --xs-c-toast-*, --xs-c-avatar-*, --xs-c-input-bg,
                                      --xs-c-frame, --xs-c-skel, --xs-c-skel-hi, --xs-c-scrim, --xs-c-app-* (colour tiles)
  --xs-font-ui / --xs-font-display / --xs-font-mono   full font stacks
  --xs-text-1..n                      type scale (px), smallest first; names in themes.generated.ts
  --xs-space-1..n                     spacing scale (px)
  --xs-r-control, --xs-r-frame, --xs-r-btn, --xs-r-input, --xs-r-card, --xs-r-dialog, --xs-r-badge,
  --xs-r-row, --xs-r-check, --xs-r-search
  --xs-fs, --xs-top-h, --xs-rail-w, --xs-rail-wc (collapsed), --xs-rail-pad, --xs-rail-pad-c, --xs-pad,
  --xs-pad-lg, --xs-row-py, --xs-list-inset, --xs-cell-py, --xs-btn-px, --xs-btn-weight, --xs-h-weight,
  --xs-stroke (icon stroke), --xs-th-fs, --xs-th-case, --xs-th-track, --xs-press-row, --xs-rail-bar-on
  --xs-shadow-pop, --xs-shadow-dlg
  --xs-dur-fast / --xs-dur-base / --xs-dur-slow, --xs-ease-standard / --xs-ease-enter / --xs-ease-exit,
  --xs-press-scale, --xs-lift, --xs-motion-menu / --xs-motion-toast / --xs-motion-dialog / --xs-motion-view
                                      (start transforms); prefers-reduced-motion: durations -> the fast one,
                                      easings linear, transforms none, press 1, lift 0px
  --xs-bar-h                          height of the shared bar (= the theme's --xs-top-h)
Older names kept as aliases (do not use in new code): --xs-primary, --xs-ink, --xs-border, --xs-surface-raised,
  --xs-muted-fg, --xs-radius-sm/md/lg/xl/pill, --xs-bar-bg/-fg/-muted/-border/-hover/-accent, --xs-font-text,
  --xs-motion-fast/base/slow, ...
"""

ATTRS = (  # layout key -> (attribute, value mapper)
    ("rail", "data-xs-rail", str),
    ("appTiles", "data-xs-app-tiles", str),
    ("bar", "data-xs-bar", str),
    ("buttonShape", "data-xs-buttons", str),
    ("shadows", "data-xs-shadows", lambda v: "on" if v else "off"),
    ("density", "data-xs-density", str),
    ("railActiveBar", "data-xs-rail-bar", lambda v: "on" if v else "off"),
    ("selectionMark", "data-xs-selection", str),
    ("tabularNumbers", "data-xs-numbers", lambda v: "tabular" if v else "proportional"),
)
MODE_KEY = "xs-theme"
THEME_KEY = "xs-style"
EVENT = "xs-themechange"

# Older colour names (brand.json colors.light / colors.dark before themes) -> theme colour key.
LEGACY_COLORS = {
    "primary": "primary", "primaryHover": "primaryHover", "primaryForeground": "onPrimary", "primarySoft": "sel",
    "ink": "text", "ground": "surface", "surface": "bg", "surfaceRaised": "surface", "muted": "surface2",
    "mutedForeground": "muted", "border": "border", "input": "ctrl", "ring": "focus",
    "danger": "badFg", "dangerSoft": "badBg", "warning": "warnFg", "warningSoft": "warnBg",
    "success": "okFg", "successSoft": "okBg", "info": "link", "infoSoft": "sel",
}
LEGACY_BAR = {"background": "topBg", "foreground": "topFg", "mutedForeground": "searchFg", "border": "topBorder",
              "hover": "topHover", "accent": "focusTop"}
LEGACY_RADII = {"sm": "badge", "md": "input", "lg": "dialog", "xl": "frame"}


def kebab(s):
    return re.sub(r"([A-Z])", lambda m: "-" + m.group(1).lower(), s)


class Themes:
    def __init__(self, tokens):
        self.tokens = tokens
        self.list = tokens["themes"]
        self.ids = [t["id"] for t in self.list]
        self.default_id = tokens["defaultTheme"]
        if self.default_id not in self.ids:
            raise SystemExit(f"apply-brand: defaultTheme {self.default_id!r} is not in themes")
        if len(set(self.ids)) != len(self.ids):
            raise SystemExit("apply-brand: duplicate theme ids")
        for t in self.list:
            if not re.fullmatch(r"[a-z][a-z0-9-]*", t["id"]):
                raise SystemExit(f"apply-brand: theme id {t['id']!r} must be lower-case kebab")
            if t["fonts"]["ui"] not in tokens["typefaces"]:
                raise SystemExit(f"apply-brand: theme {t['id']}: unknown typeface {t['fonts']['ui']!r}")
            if set(t["colors"]["light"]) != set(t["colors"]["dark"]):
                raise SystemExit(f"apply-brand: theme {t['id']}: light and dark colour keys differ")
        self.default = self.by_id(self.default_id)

    @staticmethod
    def themes_contract():
        return CONTRACT

    def by_id(self, tid):
        return next(t for t in self.list if t["id"] == tid)

    # -- colours, with the optional keys filled in
    def colors(self, theme, mode):
        c = dict(theme["colors"][mode])
        c.setdefault("railFocus", c["focus"])
        return c

    def attrs(self, theme):
        lay = theme["layout"]
        return {attr: fn(lay[key]) for key, attr, fn in ATTRS}

    # -- fonts
    def stack(self, face):
        fam = face["family"]
        fam = fam if fam.startswith("ui-") else f"'{fam}'"
        return f"{fam}, {face['fallback']}"

    def ui_face(self, theme):
        return self.tokens["typefaces"][theme["fonts"]["ui"]]

    def font_stacks(self, theme):
        f = theme["fonts"]
        tf, fonts = self.tokens["typefaces"], self.tokens["fonts"]
        display = tf[f["display"]] if f.get("display") in tf else fonts["display"]
        mono = tf[f["mono"]] if f.get("mono") in tf else fonts["mono"]
        return {"ui": self.stack(self.ui_face(theme)), "display": self.stack(display), "mono": self.stack(mono)}

    # -- legacy keys for generators that still read colors.light/dark/bar, radii, fonts.ui
    def legacy(self):
        t = self.default
        out = {}
        for mode in ("light", "dark"):
            c = self.colors(t, mode)
            out[mode] = {old: c[new] for old, new in LEGACY_COLORS.items()}
        light = self.colors(t, "light")
        out["bar"] = {old: light[new] for old, new in LEGACY_BAR.items()}
        radii = {old: t["radii"][new] for old, new in LEGACY_RADII.items()}
        radii["pill"] = "999px"
        return out, radii, self.ui_face(t)

    # -- CSS ----------------------------------------------------------------------------------
    def selector(self, tid):
        if tid == self.default_id:
            others = "".join(f':not([data-xs-theme="{o}"])' for o in self.ids if o != tid)
            return f":root{others}"
        return f':root[data-xs-theme="{tid}"]'

    def dark_selector(self, tid):
        s = self.selector(tid)
        return f'{s}.dark, {s}[data-xs-mode="dark"]'

    @staticmethod
    def bez(a):
        return "cubic-bezier(" + ", ".join(f"{x:g}" for x in a) + ")"

    def theme_vars(self, theme):
        st = self.font_stacks(theme)
        v = {"--xs-font-ui": st["ui"], "--xs-font-display": st["display"], "--xs-font-mono": st["mono"]}
        for i, ts in enumerate(theme["typeScale"], 1):
            v[f"--xs-text-{i}"] = f"{ts['size']}px"
        for i, sp in enumerate(theme["spacing"], 1):
            v[f"--xs-space-{i}"] = f"{sp}px"
        for k, val in theme["radii"].items():
            v[f"--xs-r-{k}"] = val
        for k, val in theme["metrics"].items():
            v[f"--xs-{k}"] = val
        for k, val in theme["shadows"].items():
            v[f"--xs-shadow-{k}"] = val
        m = theme["motion"]
        for k, val in m["durations"].items():
            v[f"--xs-dur-{k}"] = f"{val}ms"
        for k, val in m["easing"].items():
            v[f"--xs-ease-{k}"] = self.bez(val)
        v["--xs-press-scale"] = f"{m['press']:g}"
        v["--xs-lift"] = m["lift"]
        for k, val in m["transforms"].items():
            v[f"--xs-motion-{k}"] = val
        lay = theme["layout"]
        v["--xs-shadows-on"] = "1" if lay["shadows"] else "0"
        v["--xs-rail-labelled"] = "1" if lay["rail"] == "labelled" else "0"
        v["--xs-app-tiles-colour"] = "1" if lay["appTiles"] == "colour" else "0"
        v["--xs-bar-h"] = theme["metrics"]["top-h"]
        return v

    def reduced_vars(self, theme):
        fast = f"{theme['motion']['durations']['fast']}ms"
        v = {"--xs-dur-base": fast, "--xs-dur-slow": fast, "--xs-ease-enter": "linear", "--xs-ease-exit": "linear",
             "--xs-press-scale": "1", "--xs-lift": "0px", "--xs-press-row": "1"}
        for k in theme["motion"]["transforms"]:
            v[f"--xs-motion-{k}"] = "none"
        return v

    def color_vars(self, theme, mode):
        v = {f"--xs-c-{kebab(k)}": val for k, val in self.colors(theme, mode).items()}
        v["color-scheme"] = mode
        return v

    @staticmethod
    def block(sel, mapping, indent=""):
        body = "\n".join(f"{indent}  {k}: {val};" for k, val in mapping.items())
        return f"{indent}{sel} {{\n{body}\n{indent}}}"

    def alias_vars(self):
        """Older --xs-* names (shell CSS, office page, sign-in page) as aliases of the theme tokens."""
        v = {f"--xs-{kebab(old)}": f"var(--xs-c-{kebab(new)})" for old, new in LEGACY_COLORS.items()}
        v["--xs-primary-fg"] = "var(--xs-c-on-primary)"
        v["--xs-muted-fg"] = "var(--xs-c-muted)"
        for old, new in LEGACY_RADII.items():
            v[f"--xs-radius-{old}"] = f"var(--xs-r-{new})"
        v["--xs-radius-pill"] = "999px"
        for old, new in LEGACY_BAR.items():
            name = {"background": "bg", "foreground": "fg", "mutedForeground": "muted"}.get(old, kebab(old))
            v[f"--xs-bar-{name}"] = f"var(--xs-c-{kebab(new)})"
        v["--xs-font-text"] = "var(--xs-font-ui)"
        mo = self.tokens.get("motion", {}).get("durations", {})
        for k in ("fast", "base", "slow"):
            fb = f", {mo[k]}ms" if k in mo else ""
            v[f"--xs-motion-{k}"] = f"var(--xs-dur-{k}{fb})"
        return v

    def css(self):
        """Every theme x mode, the reduced-motion overrides and the aliases (part of xs-tokens.css)."""
        out = ["/* ---- themes: tokens per theme (fonts, scales, radii, metrics, motion) and per theme x mode (colours).",
               f" * Default theme {self.default_id}: also used when <html> has no (or an unknown) data-xs-theme. */"]
        for t in self.list:
            out.append(self.block(self.selector(t["id"]), self.theme_vars(t)))
            out.append(self.block(self.selector(t["id"]), self.color_vars(t, "light")))
            out.append(self.block(self.dark_selector(t["id"]), self.color_vars(t, "dark")))
        d = self.default
        out.append("/* before the boot script has run (no data-xs-mode, no .light/.dark): follow the system */")
        out.append("@media (prefers-color-scheme: dark) {\n"
                   + self.block(f'{self.selector(d["id"])}:not([data-xs-mode]):not(.light):not(.dark)',
                                self.color_vars(d, "dark"), "  ") + "\n}")
        out.append("/* less motion: no movement or scaling; everything becomes a short linear fade */")
        out.append("@media (prefers-reduced-motion: reduce) {\n"
                   + "\n".join(self.block(self.selector(t["id"]), self.reduced_vars(t), "  ") for t in self.list) + "\n}")
        out.append("/* older names, kept as aliases of the theme tokens (do not use in new code) */")
        out.append(self.block(":root", self.alias_vars()))
        return "\n".join(out) + "\n"

    def font_faces(self):
        """(typeface dicts) every face to get an @font-face rule: display + every typeface."""
        seen, out = set(), []
        for face in [self.tokens["fonts"]["display"]] + [v for k, v in self.tokens["typefaces"].items() if not k.startswith("$")]:
            if face["family"] in seen or not face.get("faces"):
                continue
            seen.add(face["family"])
            out.append(face)
        return out

    # -- the table every runtime reads --------------------------------------------------------
    def table(self):
        rows = []
        for t in self.list:
            st = self.font_stacks(t)
            L, D = self.colors(t, "light"), self.colors(t, "dark")
            rows.append({
                "id": t["id"], "name": t["name"], "description": t["description"],
                "fonts": {"ui": self.ui_face(t)["family"], "uiStack": st["ui"], "displayStack": st["display"], "monoStack": st["mono"]},
                "layout": t["layout"], "attrs": self.attrs(t),
                "typeScale": t["typeScale"], "spacing": t["spacing"],
                "preview": [{"label": p["label"], "key": p["color"], "light": L[p["color"]], "dark": D[p["color"]]} for p in t["preview"]],
            })
        return rows

    def boot_js(self):
        """The pre-paint script (classic script, no dependencies): theme id + mode from storage onto <html>."""
        flags = json.dumps({t["id"]: self.attrs(t) for t in self.list}, separators=(",", ":"))
        return ("(function(){try{var d=document.documentElement,F=" + flags + ",D=" + json.dumps(self.default_id)
                + ",s=null,m=null;try{s=localStorage.getItem(" + json.dumps(THEME_KEY) + ");m=localStorage.getItem("
                + json.dumps(MODE_KEY) + ")}catch(e){}"
                "if(!s||!Object.prototype.hasOwnProperty.call(F,s))s=D;"
                "if(m!=='light'&&m!=='dark')m='system';"
                "var k=m==='dark'||(m==='system'&&!!window.matchMedia&&window.matchMedia('(prefers-color-scheme: dark)').matches);"
                "var r=k?'dark':'light';d.setAttribute('data-xs-theme',s);d.setAttribute('data-xs-mode',r);"
                "d.classList.remove('light','dark');d.classList.add(r);d.style.colorScheme=r;"
                "var f=F[s];for(var a in f)d.setAttribute(a,f[a])}catch(e){}})();")
