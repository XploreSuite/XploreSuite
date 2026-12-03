#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Stage the files the ibis-office web build fetches on demand into its own bundle.

Upstream's browser build reads two lists from raw.githubusercontent.com and fetches the files they
name from ibisjp.github.io. XploreSuite serves them from the office app itself instead:

  vendor/ibis-office/www/assets/resources/resource-list.txt   transition sounds (18)
  vendor/ibis-office/www/assets/resources/font-list.txt       fonts for Setup and the PDF fallback
  vendor/ibis-office/www/assets/resources/sounds/<id>/<file> + LICENSE (+ README.md)
  vendor/ibis-office/www/assets/resources/fonts/<id>/<file>  + LICENSE (+ README files)

The web build's default list addresses point here (crates/ibis-office-shell/src/resource_list.rs and
font_setup.rs, `assets/resources/...` beside the page). www/assets/ is already zipped by
scripts/package-office-app.sh, so the files reach /office/assets/resources/ in Stalwart.

The lists are derived from upstream's docs/resource-list.txt and docs/font-list.txt: same entries and
metadata, addresses made relative (resolved beside the list by the app), and only entries whose file is
bundled here. Each bundled file is checked against the size and SHA-256 upstream lists; a mismatch
fails the run. Files are copied over in place; nothing is deleted.

Run after scripts/build-ibis-web.sh and before scripts/package-office-app.sh:
  tools/stage-office-resources.py
"""
import hashlib
import json
import os
import shutil
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IBIS = os.path.join(ROOT, "vendor", "ibis-office")
SOUNDS = os.path.join(IBIS, "crates", "ibis-formats", "sounds")
FONTS = os.path.join(ROOT, "vendor", "ibis-office-resources", "fonts")
OUT = os.path.join(IBIS, "www", "assets", "resources")


def entries(path):
    items = []
    with open(path, encoding="utf-8") as f:
        for line in f:
            s = line.strip()
            if not s or s.startswith("#"):
                continue
            items.append(json.loads(s))
    return items


def sha256(path):
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def copy(src, dst):
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    shutil.copyfile(src, dst + ".new")
    os.replace(dst + ".new", dst)


def check(entry, path, problems):
    size = os.path.getsize(path)
    if entry.get("size") and entry["size"] != size:
        problems.append(f"{path}: size {size}, list says {entry['size']}")
    if entry.get("sha256") and entry["sha256"].lower() != sha256(path):
        problems.append(f"{path}: SHA-256 differs from the list")
    return size


def sound_dir(file):
    for d in sorted(os.listdir(SOUNDS)):
        if os.path.isfile(os.path.join(SOUNDS, d, file)):
            return os.path.join(SOUNDS, d)
    return None


def main():
    problems, sounds, fonts = [], [], []
    os.makedirs(OUT, exist_ok=True)

    for e in entries(os.path.join(IBIS, "docs", "resource-list.txt")):
        src = sound_dir(e["file"])
        if src is None:
            problems.append(f"sound {e['id']}: {e['file']} not found under {SOUNDS}")
            continue
        e["size"] = check(e, os.path.join(src, e["file"]), problems)
        e.setdefault("sha256", sha256(os.path.join(src, e["file"])))
        base = f"sounds/{e['id']}/"
        copy(os.path.join(src, e["file"]), os.path.join(OUT, base + e["file"]))
        copy(os.path.join(src, "LICENSE"), os.path.join(OUT, base + "LICENSE"))
        if os.path.isfile(os.path.join(src, "README.md")):
            copy(os.path.join(src, "README.md"), os.path.join(OUT, base + "README.md"))
        e["url"], e["license_url"] = base + e["file"], base + "LICENSE"
        sounds.append(e)

    for e in entries(os.path.join(IBIS, "docs", "font-list.txt")):
        src = os.path.join(FONTS, e["id"])
        if not os.path.isfile(os.path.join(src, e["file"])):
            print(f"font {e['id']}: not bundled, left out of the local list")
            continue
        check(e, os.path.join(src, e["file"]), problems)
        base = f"fonts/{e['id']}/"
        for name in sorted(os.listdir(src)):
            copy(os.path.join(src, name), os.path.join(OUT, base + name))
        e["url"], e["license_url"] = base + e["file"], base + "LICENSE"
        fonts.append(e)

    if problems:
        sys.exit("stage-office-resources: " + "; ".join(problems))

    note = ("# XploreSuite: served from this office bundle (tools/stage-office-resources.py). Addresses are relative to this file.\n"
            "# Derived from ibis-office docs/{name}; JSON Lines, one entry a line.\n")
    for name, items in (("resource-list.txt", sounds), ("font-list.txt", fonts)):
        text = note.format(name=name) + "".join(json.dumps(e, ensure_ascii=False, separators=(",", ":")) + "\n" for e in items)
        with open(os.path.join(OUT, name + ".new"), "w", encoding="utf-8") as f:
            f.write(text)
        os.replace(os.path.join(OUT, name + ".new"), os.path.join(OUT, name))
        print(f"{name}: {len(items)} entries")


if __name__ == "__main__":
    main()
