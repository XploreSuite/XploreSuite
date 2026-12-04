#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""The office editor's UI fonts as TrueType (GPUI's text system reads TTF/OTF, not the brand's woff2).

For every UI typeface of brand/brand.json (typefaces.*, the families themes[].fonts.ui and office.documentFont name), the brand's woff2 faces
(Fontsource variable builds, latin + latin-ext, normal style) are turned into static TrueType instances at the weights the
editor's chrome uses (400, 500, 600, 700), the two subsets merged into one font per weight, named as the family, and written
with the family's OFL licence to

    office/asset/ui-fonts/<typeface id>/<Family-NoSpaces>-<weight>.ttf
    office/asset/ui-fonts/<typeface id>/OFL.txt
    office/asset/ui-fonts/manifest.json      sha256 of every source and output, the weights, this script's sha256

The outputs are committed (the build machines need no fontTools). tools/build-office-wasm.sh copies them into the bundle
(www/assets/ui-fonts/); the editor fetches only the chosen theme's family at run time (ibis-office-shell `ui_fonts.rs`).

    python3 tools/office-ui-fonts.py            regenerate (needs fontTools + brotli: a venv, e.g. on the build server)
    python3 tools/office-ui-fonts.py --check    the committed fonts match brand.json's sources and this script (no fontTools)
"""
import hashlib
import io
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BRAND = os.path.join(ROOT, "brand")
OUT = os.path.join(ROOT, "office", "asset", "ui-fonts")
WEIGHTS = (400, 500, 600, 700)
STYLE_NAMES = {400: "Regular", 500: "Medium", 600: "SemiBold", 700: "Bold"}


def sha256(path):
    with open(path, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def typefaces():
    brand = json.load(open(os.path.join(BRAND, "brand.json"), encoding="utf-8"))
    # The themes' UI fonts, and the document font of new files (office.documentFont), which the PDF embeds too.
    used = {t["fonts"]["ui"] for t in brand["themes"]} | {brand["office"]["documentFont"]}
    out = []
    for tid, tf in brand["typefaces"].items():
        if tid.startswith("$") or tid not in used:
            continue
        faces = [f["file"] for f in tf["faces"] if f["style"] == "normal"]
        out.append((tid, tf["family"], faces, tf["license"]))
    return out


def file_name(family, weight):
    return f"{family.replace(' ', '')}-{weight}.ttf"


def plan():
    """Every typeface's sources and outputs (paths relative to the repository)."""
    me = os.path.relpath(os.path.abspath(__file__), ROOT)
    entries = []
    for tid, family, faces, licence in typefaces():
        entries.append({
            "id": tid,
            "family": family,
            "sources": [os.path.join("brand", f) for f in faces],
            "license": os.path.join("brand", licence),
            "files": [os.path.join("office", "asset", "ui-fonts", tid, file_name(family, w)) for w in WEIGHTS],
        })
    return me, entries


def generate():
    from fontTools.ttLib import TTFont
    from fontTools.varLib import instancer
    from fontTools.merge import Merger

    me, entries = plan()
    manifest = {"script": me, "scriptSha256": sha256(os.path.join(ROOT, me)), "weights": list(WEIGHTS), "typefaces": []}
    for e in entries:
        os.makedirs(os.path.join(OUT, e["id"]), exist_ok=True)
        shutil.copyfile(os.path.join(ROOT, e["license"]), os.path.join(OUT, e["id"], "OFL.txt"))
        # latin first: its cmap wins where the subsets overlap
        sources = sorted(e["sources"], key=lambda p: 0 if "-latin-wght" in p else 1)
        for weight, rel in zip(WEIGHTS, e["files"]):
            parts = []
            for src in sources:
                font = TTFont(os.path.join(ROOT, src))
                if "fvar" in font:
                    font = instancer.instantiateVariableFont(font, {"wght": weight}, inplace=False, updateFontNames=False)
                # The merger reads files; give it the static instance as TTF bytes.
                font.flavor = None
                buf = io.BytesIO()
                font.save(buf)
                buf.seek(0)
                parts.append(buf)
            merged = Merger().merge(parts)
            style = STYLE_NAMES[weight]
            name = merged["name"]
            for rec in list(name.names):
                if rec.nameID in (1, 2, 3, 4, 6, 16, 17, 21, 22, 25):
                    name.removeNames(nameID=rec.nameID)
            ps = f"{e['family'].replace(' ', '')}-{style}"
            for nid, value in ((1, e["family"]), (2, style), (3, f"XploreSuite UI;{ps}"), (4, f"{e['family']} {style}"), (6, ps), (16, e["family"]), (17, style)):
                name.setName(value, nid, 3, 1, 0x409)
                name.setName(value, nid, 1, 0, 0)
            merged["OS/2"].usWeightClass = weight
            merged["OS/2"].fsSelection = (merged["OS/2"].fsSelection & ~0b1100001) | (0b100000 if weight >= 700 else 0b1000000)
            merged["head"].macStyle = 1 if weight >= 700 else 0
            # Reproducible output: no timestamps of this run.
            merged["head"].created = merged["head"].modified = 0x7C259DC0  # 2026-01-01
            merged.recalcTimestamp = False
            path = os.path.join(ROOT, rel)
            merged.save(path)
        manifest["typefaces"].append({
            "id": e["id"],
            "family": e["family"],
            "sources": {s: sha256(os.path.join(ROOT, s)) for s in e["sources"]},
            "files": {os.path.basename(f): sha256(os.path.join(ROOT, f)) for f in e["files"]},
        })
    with open(os.path.join(OUT, "manifest.json"), "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2, sort_keys=True)
        f.write("\n")
    print(f"office-ui-fonts: wrote {sum(len(e['files']) for e in entries)} fonts under {os.path.relpath(OUT, ROOT)}")


def check():
    me, entries = plan()
    problems = []
    try:
        manifest = json.load(open(os.path.join(OUT, "manifest.json"), encoding="utf-8"))
    except OSError:
        sys.exit("office-ui-fonts: office/asset/ui-fonts/manifest.json is missing; run tools/office-ui-fonts.py")
    if manifest.get("scriptSha256") != sha256(os.path.join(ROOT, me)):
        problems.append("the script changed since the fonts were made")
    if manifest.get("weights") != list(WEIGHTS):
        problems.append("the weights differ")
    have = {t["id"]: t for t in manifest.get("typefaces", [])}
    for e in entries:
        t = have.get(e["id"])
        if not t:
            problems.append(f"{e['id']}: not generated")
            continue
        if t.get("family") != e["family"]:
            problems.append(f"{e['id']}: family {t.get('family')!r} is not {e['family']!r}")
        for s in e["sources"]:
            if t["sources"].get(s) != sha256(os.path.join(ROOT, s)):
                problems.append(f"{e['id']}: source {s} changed")
        for f in e["files"]:
            p = os.path.join(ROOT, f)
            if not os.path.exists(p) or t["files"].get(os.path.basename(f)) != sha256(p):
                problems.append(f"{e['id']}: {f} missing or not the generated one")
        if not os.path.exists(os.path.join(OUT, e["id"], "OFL.txt")):
            problems.append(f"{e['id']}: OFL.txt missing")
    extra = set(have) - {e["id"] for e in entries}
    problems += [f"{x}: generated but no theme uses it" for x in sorted(extra)]
    if problems:
        sys.exit("office-ui-fonts --check:\n  " + "\n  ".join(problems) + "\nrun tools/office-ui-fonts.py (fontTools + brotli)")
    print(f"office-ui-fonts --check: {len(entries)} typefaces up to date")


if __name__ == "__main__":
    check() if "--check" in sys.argv[1:] else generate()
