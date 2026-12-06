#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Generate every component's theme files from the one brand source, brand/brand.json.

    python3 -I tools/apply-brand.py                 # all targets
    python3 -I tools/apply-brand.py webui stalwart  # only these targets
    python3 -I tools/apply-brand.py --check         # exit 1 if any generated file is stale

Step 1 builds brand/dist/xploresuite/ (the shared shell bundle):
    xs-shell.js     header bar + app switcher + About & licences + the theme runtime for pages
                    without one of their own (brand/shell/xs-shell.js; tokens, theme table, CSS
                    and mark inlined)
    xs-tokens.css   the theme tokens: --xs-* CSS variables for every theme (tokens.themes) x
                    light/dark, reduced motion, @font-face for Sora and every UI typeface
                    (tokens.typefaces; only the active theme's family is downloaded), live-text
                    wordmark classes, layout offset for the bar. The contract is in its header
                    (tools/brand_targets/_themes.py CONTRACT).
    xs-theme-boot.js  the pre-paint script: theme id + mode from storage onto <html>
    fonts/          the referenced woff2 faces + their OFL licences
    mark.svg mark-dark.svg favicon.svg   copies of the assets referenced in tokens.logo
    lockup-light.svg lockup-dark.svg logo.svg   generated mark + wordmark lockups
    favicon.ico favicon-16/32/48.png icon-24/256.png apple-touch-icon.png icon-192/512.png icon-maskable-192/512.png
Step 2 runs each target in tools/brand_targets/<name>.py (function apply(ctx)), which copies
the bundle into its component and writes that component's own theme mapping. Every file a
target writes is listed in UPSTREAM.md ("Our patches").
"""
import base64
import hashlib
import importlib.util
import json
import os
import re
import shutil
import subprocess
import sys
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(ROOT, "brand")
DIST = os.path.join(BRAND, "dist", "xploresuite")
TARGETS_DIR = os.path.join(ROOT, "tools", "brand_targets")


class Ctx:
    def __init__(self, check):
        self.root = ROOT
        self.brand = BRAND
        self.dist = DIST
        self.check = check
        self.stale = []
        self.written = []
        self.dist_outputs = set()  # files of brand/dist/xploresuite/ produced by this run
        self.run_stamp = time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())
        with open(os.path.join(BRAND, "brand.json"), encoding="utf-8") as f:
            self.tokens = json.load(f)
        # The theme layer (tools/brand_targets/_themes.py). The older keys colors.light / colors.dark /
        # colors.bar, radii and fonts.ui are derived from the default theme for the generators that
        # still read them; brand.json itself no longer carries them (one source).
        spec = importlib.util.spec_from_file_location("brand_themes", os.path.join(TARGETS_DIR, "_themes.py"))
        self.themes_mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(self.themes_mod)
        self.th = self.themes_mod.Themes(self.tokens)
        legacy, radii, ui_face = self.th.legacy()
        self.tokens["colors"].update(legacy)
        self.tokens["radii"] = radii
        self.tokens["fonts"]["ui"] = ui_face

    # -- file helpers (write only when content changes; in --check mode only record staleness)
    def write(self, path, data):
        path = path if os.path.isabs(path) else os.path.join(ROOT, path)
        if path.startswith(DIST + os.sep) and not os.path.basename(path).startswith("."):
            self.dist_outputs.add(os.path.relpath(path, DIST))
        if isinstance(data, str):
            data = data.encode("utf-8")
        old = None
        if os.path.exists(path):
            with open(path, "rb") as f:
                old = f.read()
        if old == data:
            return False
        rel = os.path.relpath(path, ROOT)
        if self.check:
            self.stale.append(rel)
            return False
        os.makedirs(os.path.dirname(path), exist_ok=True)
        with open(path, "wb") as f:
            f.write(data)
        self.written.append(rel)
        return True

    def copy(self, src, dst):
        with open(src, "rb") as f:
            return self.write(dst, f.read())

    def copy_bundle(self, dest_dir, keep=()):
        """Copy this run's brand/dist/xploresuite/ outputs into dest_dir (the component's copy).
        Only files produced from the current manifest are copied, never stale or hidden files.
        `keep` names extra files (relative to dest_dir) the target itself writes there."""
        for rel in sorted(self.dist_outputs):
            self.copy(os.path.join(self.dist, rel), os.path.join(dest_dir, rel))
        # anything else in the component's copy is left over from an older manifest: move it
        # aside (never deleted) to build/brand-stale/<timestamp>/<component path>/
        dest_abs = dest_dir if os.path.isabs(dest_dir) else os.path.join(ROOT, dest_dir)
        if not os.path.isdir(dest_abs):
            return
        for dirpath, _dirs, files in os.walk(dest_abs):
            for name in files:
                full = os.path.join(dirpath, name)
                rel = os.path.relpath(full, dest_abs)
                if rel in self.dist_outputs or rel in keep:
                    continue
                if self.check:
                    self.stale.append(os.path.relpath(full, ROOT) + " (left over; would be moved aside)")
                    continue
                aside = os.path.join(ROOT, "build", "brand-stale", self.run_stamp, os.path.relpath(full, ROOT))
                os.makedirs(os.path.dirname(aside), exist_ok=True)
                shutil.move(full, aside)
                self.written.append(os.path.relpath(full, ROOT) + " (moved aside: " + os.path.relpath(aside, ROOT) + ")")

    def read(self, path):
        path = path if os.path.isabs(path) else os.path.join(ROOT, path)
        with open(path, encoding="utf-8") as f:
            return f.read()

    # -- brand asset helpers (assets are referenced by path in brand.json)
    def asset(self, key="mark"):
        """Absolute path of a logo asset referenced in tokens.logo (mark / markDark)."""
        return os.path.join(self.brand, self.tokens["logo"][key])

    def mark_svg(self, key="mark", decorative=True):
        """The mark as inline SVG markup (comments/whitespace collapsed)."""
        svg = self.read(self.asset(key))
        svg = re.sub(r"<\?xml.*?\?>|<!--.*?-->", "", svg, flags=re.S)
        svg = re.sub(r"\s+", " ", svg).replace("> <", "><").strip()
        svg = re.sub(r'\s(width|height)="[^"]*"', "", svg, count=2)
        svg = re.sub(r'\srole="img"|\saria-label="[^"]*"', "", svg)
        attr = ' aria-hidden="true" focusable="false"' if decorative else f' role="img" aria-label="{self.tokens["name"]}"'
        return svg.replace("<svg", "<svg" + attr, 1)

    def wordmark_html(self, cls="xs-wm"):
        """Live-text wordmark: <span class=cls><span class=cls-1>Xplore</span><span class=cls-2>Suite</span></span>."""
        a, b = self.tokens["wordmark"]["split"]
        return f'<span class="{cls}"><span class="{cls}-1">{a}</span><span class="{cls}-2">{b}</span></span>'

    # -- token helpers
    def css_vars(self, mapping, mode):
        """mapping: {css-var-name: token-key or literal}; returns 'name: value;' lines."""
        c = self.tokens["colors"][mode]
        out = []
        for name, key in mapping.items():
            val = c.get(key, key)
            out.append(f"  {name}: {val};")
        return "\n".join(out)

    def font_stack(self, which):
        which = {"text": "ui"}.get(which, which)  # "text" is the old name of the UI font
        f = self.tokens["fonts"][which]
        fam = f["family"]
        fam = fam if fam.startswith("ui-") else f"'{fam}'"
        return f"{fam}, {f['fallback']}"


def kebab(s):
    return re.sub(r"([A-Z])", lambda m: "-" + m.group(1).lower(), s)


def build_dist(ctx):
    t = ctx.tokens
    th = ctx.th

    # fonts: Sora + every UI typeface, copied with their licences. Every family gets @font-face
    # rules; a browser downloads a face only when text uses it, i.e. only the active theme's.
    faces = []
    for f in th.font_faces():
        for face in f["faces"]:
            ctx.copy(os.path.join(BRAND, face["file"]), os.path.join(DIST, face["file"]))
            fmt = "woff2" if face["file"].endswith(".woff2") else "truetype"
            faces.append(
                "@font-face {\n"
                f"  font-family: '{f['family']}';\n"
                f"  src: url('{face['file']}') format('{fmt}');\n"
                f"  font-style: {face['style']};\n  font-weight: {face['weight']};\n  font-display: swap;\n"
                + (f"  unicode-range: {face['unicodeRange']};\n" if face.get("unicodeRange") else "") + "}")
        if f.get("license"):
            ctx.copy(os.path.join(BRAND, f["license"]), os.path.join(DIST, f["license"]))
    accents = "\n".join(f"  --xs-accent-{k}: {v['color']};\n  --xs-accent-{k}-fg: {v['fg']};"
                         for k, v in t["colors"].get("accents", {}).items() if not k.startswith("$"))
    wm = t["wordmark"]
    contract = "\n".join(" * " + line if line else " *" for line in th.themes_contract().splitlines())
    tokens_css = f"""/* SPDX-License-Identifier: AGPL-3.0-only
 * GENERATED by tools/apply-brand.py from brand/brand.json. Do not edit; edit the tokens.
 *
{contract}
 */
{chr(10).join(faces)}
:root {{
  --xs-font-wordmark: {ctx.font_stack(wm['font'])};
  --xs-wordmark-w1: {wm['weights']['primary']};
  --xs-wordmark-w2: {wm['weights']['secondary']};
{accents}
}}
{th.css()}/* live-text wordmark (font and weights from tokens.wordmark) */
.xs-wm {{ font-family: var(--xs-font-wordmark); letter-spacing: -0.01em; white-space: nowrap; }}
.xs-wm-1 {{ font-weight: var(--xs-wordmark-w1); }}
.xs-wm-2 {{ font-weight: var(--xs-wordmark-w2); }}
/* The bar is position:fixed at the top; the page starts below it. */
html.xs-has-bar body {{ padding-top: var(--xs-bar-h) !important; box-sizing: border-box; }}
html.xs-has-bar .h-screen, html.xs-has-bar .h-dvh, html.xs-has-bar .h-svh {{ height: calc(100dvh - var(--xs-bar-h)) !important; }}
html.xs-has-bar .min-h-screen, html.xs-has-bar .min-h-dvh, html.xs-has-bar .min-h-svh {{ min-height: calc(100dvh - var(--xs-bar-h)) !important; }}
xs-bar:not(:defined) {{ display: block; position: fixed; inset: 0 0 auto 0; height: var(--xs-bar-h); background: var(--xs-bar-bg); z-index: 2147483000; }}
"""
    ctx.write(os.path.join(DIST, "xs-tokens.css"), tokens_css)
    ctx.write(os.path.join(DIST, "xs-theme-boot.js"),
              "/* SPDX-License-Identifier: AGPL-3.0-only\n * GENERATED by tools/apply-brand.py from brand/brand.json. Do not edit.\n"
              " * XploreSuite theme boot: include it as a classic (not deferred) script in <head>, before the\n"
              " * page paints. Sets data-xs-theme / data-xs-mode / layout flags and .dark/.light on <html>\n"
              " * from localStorage ('xs-style' theme id, 'xs-theme' mode). */\n" + th.boot_js() + "\n")

    # shell JS with tokens, CSS, mark and wordmark inlined
    shell_css = ctx.read(os.path.join(BRAND, "shell", "xs-shell.css"))
    shell_css = re.sub(r"/\*.*?\*/", "", shell_css, flags=re.S)
    shell_css = re.sub(r"\s+", " ", shell_css).strip()
    public_tokens = {k: t[k] for k in ("name", "version", "titlePattern", "sourceUrl", "products", "apps", "credits", "wordmark")}
    public_tokens["accents"] = {k: v for k, v in t["colors"].get("accents", {}).items() if not k.startswith("$")}
    themes_rt = {"default": th.default_id, "modeKey": ctx.themes_mod.MODE_KEY, "themeKey": ctx.themes_mod.THEME_KEY,
                 "themes": {r["id"]: {"name": r["name"], "attrs": r["attrs"]} for r in th.table()}}
    js = ctx.read(os.path.join(BRAND, "shell", "xs-shell.js"))
    for a, b in (("/*__XS_TOKENS__*/ null", json.dumps(public_tokens, ensure_ascii=False)),
                 ("/*__XS_CSS__*/ ''", json.dumps(shell_css)),
                 ("/*__XS_MARK__*/ ''", json.dumps(ctx.mark_svg("markDark"))),
                 ("/*__XS_THEMES__*/ null", json.dumps(themes_rt, ensure_ascii=False))):
        if a not in js:
            raise SystemExit(f"apply-brand: placeholder {a} missing in brand/shell/xs-shell.js")
        js = js.replace(a, b)
    js = js.replace("/* SPDX-License-Identifier: AGPL-3.0-only\n",
                    "/* SPDX-License-Identifier: AGPL-3.0-only\n * GENERATED by tools/apply-brand.py; source brand/shell/xs-shell.js\n", 1)
    ctx.write(os.path.join(DIST, "xs-shell.js"), js)

    # marks (by reference) + generated lockups
    ctx.copy(ctx.asset("mark"), os.path.join(DIST, "mark.svg"))
    ctx.copy(ctx.asset("markDark"), os.path.join(DIST, "mark-dark.svg"))
    ctx.copy(ctx.asset("mark"), os.path.join(DIST, "favicon.svg"))
    for mode, key in (("light", "mark"), ("dark", "markDark")):
        ctx.write(os.path.join(DIST, f"lockup-{mode}.svg"), lockup_svg(ctx, mode, key))
    # logo.svg kept as an alias of the light lockup (older references)
    ctx.write(os.path.join(DIST, "logo.svg"), lockup_svg(ctx, "light", "mark"))

    # raster icons from the mark; rebuilt only when the mark or the icon spec changes
    icon_bg = t["colors"]["accents"]["navy"]["color"]  # fixed brand navy behind the mark (not themed)
    spec = json.dumps({"mark": hashlib.sha256(open(ctx.asset("mark"), "rb").read()).hexdigest(),
                       "bg": icon_bg, "v": 3})
    stamp = os.path.join(DIST, ".icons-stamp")
    have = open(stamp).read().strip() if os.path.exists(stamp) else ""
    if have != spec:
        if ctx.check:
            ctx.stale.append(os.path.relpath(stamp, ROOT))
        else:
            render_icons(ctx, icon_bg)
            ctx.write(stamp, spec + "\n")
    for name in ICON_FILES:
        ctx.dist_outputs.add(name)


ICON_FILES = ("favicon-16.png", "favicon-32.png", "favicon-48.png", "icon-24.png", "icon-256.png", "icon-192.png", "icon-512.png",
              "favicon.ico", "apple-touch-icon.png", "icon-maskable-192.png", "icon-maskable-512.png")


def lockup_svg(ctx, mode, key):
    """Horizontal lockup (mark + wordmark) for places that need an image (email, PWA, docs).
    The wordmark is text in the manifest's font; the display font is embedded (woff2 data URI),
    so the file renders the same anywhere that supports SVG web fonts."""
    t = ctx.tokens
    wm = t["wordmark"]
    fam = t["fonts"][wm["font"] if wm["font"] != "text" else "ui"]
    latin = [f for f in fam["faces"] if f.get("unicodeRange", "").startswith("U+0000")] or fam["faces"]
    font_b64 = base64.b64encode(open(os.path.join(BRAND, latin[0]["file"]), "rb").read()).decode()
    ink = t["colors"]["light"]["ink"] if mode == "light" else "#ffffff"
    second = t["colors"]["light"]["primary"] if mode == "light" else t["colors"]["dark"]["primary"]
    mark = re.sub(r"<\?xml.*?\?>|<!--.*?-->", "", ctx.read(ctx.asset(key)), flags=re.S)
    vb = re.search(r'viewBox="([^"]+)"', mark).group(1)
    inner = re.search(r"<svg[^>]*>(.*)</svg>", mark, flags=re.S).group(1)
    a, b = wm["split"]
    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 330 64" role="img" aria-label="{t['name']}">
  <!-- GENERATED by tools/apply-brand.py from brand/brand.json ({mode} lockup). SPDX-License-Identifier: AGPL-3.0-only
       Wordmark font: {fam['family']} (SIL OFL 1.1, embedded). -->
  <style>@font-face{{font-family:'XS Wordmark';src:url(data:font/woff2;base64,{font_b64}) format('woff2');font-weight:100 900}}
  .w{{font-family:'XS Wordmark','{fam['family']}',{fam['fallback']};font-size:31px;letter-spacing:-0.3px}}</style>
  <svg x="0" y="0" width="64" height="64" viewBox="{vb}">{inner}</svg>
  <text class="w" x="76" y="43" fill="{ink}"><tspan font-weight="{wm['weights']['primary']}">{a}</tspan><tspan font-weight="{wm['weights']['secondary']}" fill="{second}">{b}</tspan></text>
</svg>
"""


def render_icons(ctx, bg):
    """favicon 16/32/48 (+ .ico), desktop 24/256 (the office editor's Linux packages, with 16/32/48), apple-touch 180,
    PWA 192/512, maskable 192/512 (mark at 70% on
    the bar colour, inside the maskable safe zone)."""
    src = ctx.asset("mark")
    out = DIST
    os.makedirs(out, exist_ok=True)
    def run(*a):
        subprocess.run(list(a), check=True)
    for size, name in ((16, "favicon-16.png"), (32, "favicon-32.png"), (48, "favicon-48.png"),
                       (24, "icon-24.png"), (256, "icon-256.png"), (192, "icon-192.png"), (512, "icon-512.png")):
        run("rsvg-convert", "-w", str(size), "-h", str(size), src, "-o", os.path.join(out, name))
    run("magick", *(os.path.join(out, f"favicon-{n}.png") for n in (16, 32, 48)), os.path.join(out, "favicon.ico"))
    names = ["favicon-16.png", "favicon-32.png", "favicon-48.png", "icon-24.png", "icon-256.png", "icon-192.png", "icon-512.png", "favicon.ico"]
    for size, name, frac in ((180, "apple-touch-icon.png", 0.78), (192, "icon-maskable-192.png", 0.70),
                             (512, "icon-maskable-512.png", 0.70)):
        inner = int(round(size * frac))
        tmp = os.path.join(out, f".{name}.mark.png")
        run("rsvg-convert", "-w", str(inner), "-h", str(inner), src, "-o", tmp)
        run("magick", "-size", f"{size}x{size}", f"xc:{bg}", tmp, "-gravity", "center", "-composite",
            os.path.join(out, name))
        names.append(name)
    return names


def load_targets(names):
    found = sorted(n[:-3] for n in os.listdir(TARGETS_DIR) if n.endswith(".py") and not n.startswith("_"))
    unknown = [n for n in names if n not in found]
    if unknown:
        sys.exit(f"apply-brand: unknown target(s) {unknown}; have {found}")
    mods = []
    for name in names or found:
        spec = importlib.util.spec_from_file_location(f"brand_target_{name}", os.path.join(TARGETS_DIR, name + ".py"))
        mod = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(mod)
        mods.append((name, mod))
    return mods


def main(argv):
    check = "--check" in argv
    names = [a for a in argv if not a.startswith("-")]
    ctx = Ctx(check)
    build_dist(ctx)
    for name, mod in load_targets(names):
        mod.apply(ctx)
    if check:
        if ctx.stale:
            print("apply-brand: stale generated files (run tools/apply-brand.py):")
            for p in ctx.stale:
                print("  " + p)
            return 1
        print("apply-brand: all generated files are up to date")
        return 0
    for p in ctx.written:
        print("wrote " + p)
    print(f"apply-brand: {len(ctx.written)} file(s) written")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
