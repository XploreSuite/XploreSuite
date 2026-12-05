#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Generate NOTICE and THIRD_PARTY_LICENSES at the repository root.

Usage (run through the wrapper, which uses `python3 -I`):

    tools/gen-notices.sh            regenerate NOTICE and THIRD_PARTY_LICENSES
    tools/gen-notices.sh --check    exit 1 if either file would change (for CI)
    tools/gen-notices.sh --online   let cargo download crates that are not cached

Inputs, all read-only:
  * UPSTREAM.md                      upstream repository, tag and commit of each component
  * office/NOTICE, web/NOTICE, web/LICENSE
  * `cargo metadata --format-version 1 --offline --locked` of the root workspace, once for the
    server/ members (release feature set from server/Dockerfile) and once for the office/
    members (--all-features).
    Only crates reachable from the workspace members through normal or build
    dependencies are listed (all target platforms); dev-only crates are counted.
  * crate licence files from the cargo registry / git checkouts (~/.cargo).
  * web/package-lock.json, office/package-lock.json: production packages only (dev: true excluded, counted).
    Licence texts come from the package tarball in the local npm cache
    (~/.npm/_cacache, looked up by the lock's sha512 integrity) or from an installed
    node_modules (this tree's or the main checkout's), whichever exists.
  * vendored fonts, artwork, data and sounds (Part C).

Nothing is fetched from the network unless --online is given (and then only by cargo).
The output is deterministic: sorted, no timestamps, no absolute paths. A package whose
licence text cannot be found locally is listed as such; fill the cache
(`cargo fetch --locked` / `npm cache add <name>@<version>`) and re-run.

Python 3 standard library only.
"""
import base64
import gzip
import io
import json
import os
import re
import subprocess
import sys
import tarfile

REPO = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOME = os.path.expanduser("~")
# Main checkout (for node_modules when this is a worktree); read-only use.
MAIN_CHECKOUT = os.path.join(HOME, "Projects", "xploresuite")

STALWART_FEATURES = ["sqlite", "postgres", "mysql", "rocks", "foundationdb", "s3",
                     "redis", "keep", "azure", "nats", "exchange"]

# (component dir, extra cargo args, description of the feature set). There is one Cargo workspace
# at the repository root; each run lists the crates reachable from the members under <component dir>/.
CARGO_WORKSPACES = [
    ("server",
     ["--features", ",".join("xploresuite/" + f for f in STALWART_FEATURES)],
     "release feature set of server/Dockerfile: " + " ".join(STALWART_FEATURES)),
    ("office", ["--all-features"], "all features"),
]
# XploreSuite: the admin console builds inside the web bundle now (one lock: web/package-lock.json)
NPM_LOCKS = ["web/package-lock.json", "office/package-lock.json"]

LICENSE_FILE_RE = re.compile(r"^(licen[cs]e|copying|copyright|notice|unlicense|ofl)([-._].*)?$", re.I)
LICENSE_DIR_RE = re.compile(r"^licen[cs]es$", re.I)


class GenError(Exception):
    pass


# ---------------------------------------------------------------- helpers

def rel(path):
    return os.path.relpath(path, REPO)


def read_text(path):
    with open(path, "rb") as f:
        data = f.read()
    return normalise(data.decode("utf-8", errors="replace"))


def normalise(text):
    text = text.replace("\r\n", "\n").replace("\r", "\n").lstrip("﻿")
    lines = [l.rstrip() for l in text.split("\n")]
    while lines and not lines[0]:
        lines.pop(0)
    while lines and not lines[-1]:
        lines.pop()
    return "\n".join(lines)


def is_text(data):
    return b"\0" not in data[:4096]


def license_files_in(d):
    """Licence-like files at the top of directory d (and in a LICENSES/ subdir)."""
    out = []
    try:
        names = sorted(os.listdir(d))
    except OSError:
        return out
    for n in names:
        p = os.path.join(d, n)
        if os.path.isfile(p) and LICENSE_FILE_RE.match(n):
            out.append((n, p))
        elif os.path.isdir(p) and LICENSE_DIR_RE.match(n):
            for m in sorted(os.listdir(p)):
                q = os.path.join(p, m)
                if os.path.isfile(q):
                    out.append((n + "/" + m, q))
    return out


# ---------------------------------------------------------------- UPSTREAM.md

def parse_upstream():
    text = open(os.path.join(REPO, "UPSTREAM.md"), encoding="utf-8").read()
    comps = {}
    for sec in re.split(r"^## ", text, flags=re.M)[1:]:
        m = re.search(r"^\| Path \| `([^`]+)` \|", sec, re.M)
        if not m:
            continue
        info = {"path": m.group(1)}
        for key, label in (("repo", "Repository"), ("tag", "Upstream tag"), ("commit", "Upstream commit")):
            mm = re.search(r"^\| " + label + r" \| (.+?) \|\s*$", sec, re.M)
            if not mm:
                raise GenError(f"UPSTREAM.md: no '{label}' row in section for {info['path']}")
            info[key] = re.sub(r"\s*\((?!\d{4}-)[^)]*\)", "", mm.group(1).replace("`", "")).strip()
        info["forks"] = re.findall(r"^\| `(forks/[^`]+)` \| (\S+) \| `([0-9a-f]+)` \|", sec, re.M)
        comps[info["path"]] = info
    for need in ("server", "office", "web"):
        if need not in comps:
            raise GenError(f"UPSTREAM.md: no section for {need}")
    return comps


# ---------------------------------------------------------------- Rust

def cargo_metadata(ws, extra, online=False):
    cmd = ["cargo", "metadata", "--format-version", "1", "--locked"] + extra
    if not online:
        cmd.append("--offline")
    r = subprocess.run(cmd, cwd=REPO, capture_output=True, text=True)
    if r.returncode != 0:
        raise GenError(f"cargo metadata failed in {ws}:\n{r.stderr.strip()}\n"
                       "If a crate is not cached, run `cargo fetch --locked` there (or re-run with "
                       "--online) and try again.")
    return json.loads(r.stdout)


def git_checkout_root(d):
    """For a crate inside ~/.cargo/git/checkouts/<repo>/<rev>/..., return <rev> dir."""
    p = d
    while True:
        parent = os.path.dirname(p)
        if parent == p:
            return None
        if os.path.basename(os.path.dirname(parent)) == "checkouts":
            return p
        p = parent


def rust_packages(ws, meta):
    """Return (members, crates, dev_only_count) for one workspace."""
    pk = {p["id"]: p for p in meta["packages"]}
    members = {m for m in meta["workspace_members"]
               if rel(pk[m]["manifest_path"]).startswith(ws + os.sep)}
    nodes = {n["id"]: n for n in meta["resolve"]["nodes"]}
    seen, stack = set(), list(members)
    dev_seen = set()
    while stack:
        pid = stack.pop()
        if pid in seen:
            continue
        seen.add(pid)
        for d in nodes[pid]["deps"]:
            kinds = {k["kind"] for k in d["dep_kinds"]}
            if kinds & {None, "build"}:
                stack.append(d["pkg"])
            else:
                dev_seen.add(d["pkg"])
    # Crates reachable only through dev-dependencies (and their own deps).
    dev_closure, stack = set(), [p for p in dev_seen if p not in seen]
    while stack:
        pid = stack.pop()
        if pid in dev_closure or pid in seen:
            continue
        dev_closure.add(pid)
        stack.extend(d["pkg"] for d in nodes[pid]["deps"])

    out_members, crates = [], []
    for pid in seen:
        p = pk[pid]
        d = os.path.dirname(p["manifest_path"])
        src = p["source"]
        entry = {
            "eco": "crate", "name": p["name"], "version": p["version"],
            "license": p["license"], "license_file": p["license_file"],
        }
        if pid in members:
            entry["where"] = rel(d)
            out_members.append(entry)
            continue
        files = []
        if src is None:
            entry["origin"] = "vendored: " + rel(d)
            entry["repository"] = p["repository"] or ""
            files = license_files_in(d)
        elif src.startswith("git+"):
            url, _, rev = src[4:].partition("#")
            entry["origin"] = "git"
            entry["repository"] = url.split("?")[0] + " @ " + rev
            files = license_files_in(d)
            root = git_checkout_root(d)
            if not files and root:
                files = [("(repository root) " + n, q) for n, q in license_files_in(root)]
        else:
            entry["origin"] = "crates.io"
            entry["repository"] = p["repository"] or p["homepage"] or f"https://crates.io/crates/{p['name']}"
            files = license_files_in(d)
        if p["license_file"]:
            lf = os.path.normpath(os.path.join(d, p["license_file"]))
            if os.path.isfile(lf) and lf not in [q for _, q in files]:
                files.append((p["license_file"], lf))
        entry["texts"] = []
        for name, path in files:
            with open(path, "rb") as f:
                data = f.read()
            if is_text(data):
                entry["texts"].append((name, normalise(data.decode("utf-8", errors="replace"))))
        crates.append(entry)
    out_members.sort(key=lambda e: (e["name"], e["version"]))
    crates.sort(key=lambda e: (e["name"], e["version"], e["repository"]))
    return out_members, crates, len(dev_closure)


# ---------------------------------------------------------------- npm

def npm_lock_packages(lock_rel):
    """Return (root_info, prod_entries, dev_count) from a lockfileVersion 2/3 lock."""
    lock = json.load(open(os.path.join(REPO, lock_rel), encoding="utf-8"))
    pkgs = lock.get("packages")
    if pkgs is None:
        raise GenError(f"{lock_rel}: lockfileVersion {lock.get('lockfileVersion')} has no 'packages'")
    prod, dev = [], 0
    for key, v in pkgs.items():
        if key == "":
            continue
        if v.get("dev"):
            dev += 1
            continue
        if v.get("link"):
            continue
        name = v.get("name") or key.rsplit("node_modules/", 1)[-1]
        prod.append({
            "eco": "npm", "name": name, "version": v.get("version", ""), "key": key,
            "license": v.get("license"), "integrity": v.get("integrity", ""),
            "resolved": v.get("resolved", ""), "optional": bool(v.get("optional")),
        })
    prod.sort(key=lambda e: (e["name"], e["version"], e["key"]))
    return pkgs.get("", {}), prod, dev


def npm_cache_tarball(integrity):
    for tok in integrity.split():
        algo, _, b64 = tok.partition("-")
        try:
            h = base64.b64decode(b64).hex()
        except ValueError:
            continue
        p = os.path.join(HOME, ".npm", "_cacache", "content-v2", algo, h[:2], h[2:4], h[4:])
        if os.path.isfile(p):
            return p
    return None


def npm_package_files(lock_rel, e):
    """Return (package_json dict or None, [(name, text)], source) for one npm package."""
    comp_dir = os.path.dirname(lock_rel)
    for base in (os.path.join(REPO, comp_dir), os.path.join(MAIN_CHECKOUT, comp_dir)):
        d = os.path.join(base, e["key"])
        pj = os.path.join(d, "package.json")
        if os.path.isfile(pj):
            try:
                meta = json.load(open(pj, encoding="utf-8"))
            except ValueError:
                meta = None
            if meta and meta.get("version") == e["version"]:
                texts = []
                for n, p in license_files_in(d):
                    with open(p, "rb") as f:
                        data = f.read()
                    if is_text(data):
                        texts.append((n, normalise(data.decode("utf-8", errors="replace"))))
                return meta, texts, "node_modules"
    tb = npm_cache_tarball(e["integrity"])
    if not tb:
        return None, [], None
    meta, texts = None, []
    with open(tb, "rb") as f:
        raw = f.read()
    try:
        raw = gzip.decompress(raw)
    except OSError:
        pass
    with tarfile.open(fileobj=io.BytesIO(raw), mode="r:") as tf:
        for m in sorted(tf.getmembers(), key=lambda m: m.name):
            parts = m.name.lstrip("./").split("/")
            if not m.isfile() or len(parts) != 2:
                continue
            fn = parts[1]
            if fn == "package.json":
                try:
                    meta = json.loads(tf.extractfile(m).read().decode("utf-8", errors="replace"))
                except ValueError:
                    pass
            elif LICENSE_FILE_RE.match(fn):
                data = tf.extractfile(m).read()
                if is_text(data):
                    texts.append((fn, normalise(data.decode("utf-8", errors="replace"))))
    return meta, texts, "npm cache"


def license_from_package_json(meta):
    if not meta:
        return None
    lic = meta.get("license")
    if isinstance(lic, dict):
        lic = lic.get("type")
    if not lic and isinstance(meta.get("licenses"), list):
        types = [l.get("type") if isinstance(l, dict) else l for l in meta["licenses"]]
        types = [t for t in types if t]
        lic = " OR ".join(types) if types else None
    return lic


def npm_packages(lock_rel):
    root, prod, dev = npm_lock_packages(lock_rel)
    for e in prod:
        meta, texts, src = npm_package_files(lock_rel, e)
        e["texts"] = texts
        e["text_source"] = src
        if not e["license"]:
            e["license"] = license_from_package_json(meta)
        e["repository"] = ""
        if meta:
            r = meta.get("repository")
            if isinstance(r, dict):
                r = r.get("url")
            e["repository"] = (r or meta.get("homepage") or "") if isinstance(r or "", str) else ""
        if not e["repository"]:
            e["repository"] = "https://www.npmjs.com/package/" + e["name"]
    return root, prod, dev


# ---------------------------------------------------------------- assets (Part C)

def asset_entries():
    """Fonts, artwork, data and sounds shipped from the vendored trees.

    Each entry: (title, description lines, [(label, path)] of licence files to include).
    Descriptions restate what the upstream files say; the licence files are read verbatim.
    """
    _DIRS = {"ibis-office": "office", "bulwark": "web", "webui": os.path.join("web", "admin"), "stalwart": "server",
             "ipdata": os.path.join("data", "ipdata"), "spam-filter": os.path.join("data", "spam-filter"),
             "ibis-office-resources": os.path.join("data", "office-resources")}
    v = lambda c, *p: os.path.join(REPO, _DIRS[c], *p)
    b = lambda *p: os.path.join(REPO, "brand", "fonts", *p)
    return [
        ("XploreSuite: theme fonts (brand/fonts, *.woff2; served from every part's branding folder)", [
            "Variable woff2 files (latin and latin-ext subsets) from Fontsource",
            "(https://fontsource.org), each under the SIL Open Font License 1.1 (OFL-1.1):",
            "Sora, Copyright 2019 The Sora Project Authors (wordmark).",
            "Inter, Copyright 2016 The Inter Project Authors.",
            "IBM Plex Sans, Copyright 2019 IBM Corp.",
            "Plus Jakarta Sans, Copyright 2020 The Plus Jakarta Sans Project Authors.",
            "Albert Sans, Copyright 2021 The Albert Sans Project Authors.",
            "Source Sans 3, Copyright 2010-2024 Adobe, with Reserved Font Name 'Source'.",
        ], [(f"{d}/OFL.txt", b(d, "OFL.txt")) for d in
            ("sora", "inter", "ibm-plex-sans", "plus-jakarta-sans", "albert-sans", "source-sans-3")]),
        ("Bulwark: bundled web fonts (web/app/fonts, *.woff2)", [
            "Atkinson Hyperlegible Next, Copyright 2020 Braille Institute of America, Inc.,",
            "  SIL Open Font License 1.1 (OFL-1.1).",
            "Lexend, Copyright 2018 The Lexend Project Authors, OFL-1.1.",
            "OpenDyslexic, Copyright 2019-2020 Abbie Gonzalez, OFL-1.1.",
            "The woff2 files come from Fontsource (https://fontsource.org). Source of these",
            "statements: web/NOTICE. Bulwark ships no OFL text; the OFL-1.1 text",
            "is the one reproduced below for IBM Plex Sans and Carlito (identical licence).",
        ], []),
        ("ibis-office: IBM Plex Sans (office/crates/ibis-office-app/fonts)", [
            "IBMPlexSans-Regular.ttf, the web/desktop UI font. SIL Open Font License 1.1.",
        ], [("OFL.txt", v("ibis-office", "crates", "ibis-office-app", "fonts", "OFL.txt"))]),
        ("ibis-office: Carlito (office/crates/ibis-office-render/fonts/carlito)", [
            "Carlito 1.104 (https://github.com/googlefonts/carlito, commit",
            "3a810cab78ebd6e2e4eed42af9e8453c4f9b850a), unmodified; metric-compatible stand-in",
            "for Calibri. Copyright 2013 The Carlito Project Authors. Reserved Font Name",
            "\"Carlito\". SIL Open Font License 1.1.",
        ], [("OFL.txt", v("ibis-office", "crates", "ibis-office-render", "fonts", "carlito", "OFL.txt"))]),
        ("Test-only fonts (not shipped)", [
            "office/forks/gpui-pre-wgpu/tests/fonts/*.ttf and",
            "office/tools/ibis-font-subsetter/tests/fonts/*.{ttf,otf} are tiny test",
            "fonts generated by the Python scripts next to them; they are used only by tests",
            "and are not part of any XploreSuite bundle.",
        ], []),
        ("Twemoji (Bulwark flag icons, web/components/ui/flag-icons.tsx)", [
            "Flag graphics from Twemoji (https://github.com/jdecked/twemoji),",
            "Copyright 2019 Twitter, Inc and other contributors, licensed under CC-BY 4.0",
            "(https://creativecommons.org/licenses/by/4.0/).",
        ], []),
        ("Bulwark: airport time zone table (lib/structured-mail/data/airport-timezones.json)", [
            "Derived from mwgg/Airports (https://github.com/mwgg/Airports), Copyright (c) 2014",
            "mwgg, MIT License (text as in web/NOTICE, reproduced in NOTICE).",
        ], []),
        ("Bulwark: SQLite3 Multiple Ciphers WASM build (web/vendor/sqlite3mc)", [
            "sqlite3mc 2.6.1 (SQLite 3.54.0), served by the webmail as /sqlite3mc/. SQLite",
            "itself is in the public domain; SQLite3 Multiple Ciphers is MIT-licensed:",
        ], [("LICENSE", v("bulwark", "vendor", "sqlite3mc", "2.6.1-3.54.0", "LICENSE"))]),
        ("XploreSuite: notification sounds (web/public/notification/*.mp3)", [
            "cheerful.mp3, involved.mp3, swift.mp3, relax.mp3: XploreSuite's own work, synthesised",
            "from code by web/scripts/gen-notification-sounds.mjs (no recordings or samples);",
            "AGPL-3.0-only like the rest of XploreSuite. They replace the four sounds Bulwark",
            "1.22.1 shipped without a stated source or licence.",
        ], []),
        ("Bulwark: axe-core (web/scripts/a11y-guard/axe.min.js, not shipped)", [
            "axe-core 4.10.3, Copyright (c) 2015-2025 Deque Systems, Inc., MPL-2.0. Used only by",
            "Bulwark's accessibility check in CI; not part of the app.",
        ], []),
        ("ibis-office: ECMA-376 data (office/crates/ibis-formats/data)", [
            "presetShapeDefinitions.xml, presetTextWarpDefinitions.xml, presetTableStyles.xml,",
            "presetCellStyles.xml and OfficeOpenXML-WordprocessingMLArtBorders.zip, taken",
            "unmodified from ECMA-376 5th edition, used under the Ecma text copyright policy:",
        ], [("ECMA-NOTICE.txt", v("ibis-office", "crates", "ibis-formats", "data", "ECMA-NOTICE.txt"))]),
        ("ibis-office: Material Symbols icons (crates/ibis-office-shell/icons/material)", [
            "Material Symbols, Copyright Google LLC, Apache License 2.0 (text in Part D).",
        ], [("LICENSE", v("ibis-office", "crates", "ibis-office-shell", "icons", "material", "LICENSE"))]),
        ("ibis-office: Lucide icons (via the gpui-kit-assets crate)", [
            "Lucide icon set (https://lucide.dev), ISC licence; its LICENSE-LUCIDE text is",
            "included in Part D under the gpui-kit-assets crate.",
        ], []),
        ("ibis-office: presentation transition sounds (crates/ibis-formats/sounds)", [
            "kenney/ and opengameart/: sounds by Kenney Vleugels (https://www.kenney.nl) and by",
            "qubodup and Cassie-OrbitGames on OpenGameArt, CC0 1.0 Universal. ibis/: made by",
            "ibis inc., part of ibisOffice (AGPL-3.0-only).",
        ], [("kenney/LICENSE", v("ibis-office", "crates", "ibis-formats", "sounds", "kenney", "LICENSE")),
            ("opengameart/LICENSE", v("ibis-office", "crates", "ibis-formats", "sounds", "opengameart", "LICENSE")),
            ("ibis/LICENSE", v("ibis-office", "crates", "ibis-formats", "sounds", "ibis", "LICENSE"))]),
        ("Server: IP-to-country table (data/ipdata/geo.csv.gz, builtin:geo)", [
            "IP Geolocation by DB-IP (https://db-ip.com): DB-IP IP to Country Lite, December",
            "2026, embedded in the server binary. Creative Commons Attribution 4.0 International",
            "(CC BY 4.0). Converted to CSV by tools/build-ipdata.py; see data/ipdata/README.md.",
        ], [("LICENSE-CC-BY-4.0.txt", v("ipdata", "LICENSE-CC-BY-4.0.txt"))]),
        ("Server: IP-to-ASN table (data/ipdata/asn.csv.gz, builtin:asn)", [
            "IPtoASN by Frank Denis (https://iptoasn.com), embedded in the server binary.",
            "Open Data Commons Public Domain Dedication and License (PDDL) v1.0.",
        ], [("LICENSE-PDDL-1.0.txt", v("ipdata", "LICENSE-PDDL-1.0.txt"))]),
        ("Server: spam-filter rules (data/spam-filter, builtin:spam-filter-rules)", [
            "stalwartlabs/spam-filter v3.0.5, Copyright Stalwart Labs LLC, MIT OR Apache-2.0,",
            "embedded in the server binary (HTTP lists disabled, see data/spam-filter/XPLORESUITE.md).",
        ], [("LICENSE-MIT", v("spam-filter", "LICENSE-MIT")),
            ("LICENSE-APACHE", v("spam-filter", "LICENSE-APACHE"))]),
        ("Office app: BIZ UDGothic, BIZ UDMincho (data/office-resources/fonts)", [
            "BIZ UDGothic and BIZ UDMincho, Copyright Morisawa Inc., SIL Open Font License 1.1;",
            "served from the office app (assets/resources/fonts/).",
        ], [("BIZUDGothic/LICENSE", v("ibis-office-resources", "fonts", "BIZUDGothic", "LICENSE")),
            ("BIZUDMincho/LICENSE", v("ibis-office-resources", "fonts", "BIZUDMincho", "LICENSE"))]),
        ("Office app: Add Character_GJMincho (data/office-resources/fonts/ACGJMincho)", [
            "Add Character_GJMincho, Digital Agency, Government of Japan, SIL Open Font License",
            "1.1 (Reserved Font Names apply); served from the office app (assets/resources/fonts/).",
        ], [("ACGJMincho/LICENSE", v("ibis-office-resources", "fonts", "ACGJMincho", "LICENSE"))]),
    ]


# ---------------------------------------------------------------- output

def collect(online=False):
    rust = []
    for ws, extra, desc in CARGO_WORKSPACES:
        meta = cargo_metadata(ws, extra, online)
        members, crates, dev_only = rust_packages(ws, meta)
        rust.append({"ws": ws, "features": desc, "members": members, "crates": crates, "dev_only": dev_only})
    npm = []
    for lock in NPM_LOCKS:
        root, prod, dev = npm_packages(lock)
        npm.append({"lock": lock, "root": root, "prod": prod, "dev": dev})
    return rust, npm


def rule(ch="="):
    return ch * 78


def gen_third_party(rust, npm):
    L = []
    w = L.append
    w("THIRD-PARTY LICENCES FOR XPLORESUITE")
    w(rule())
    w("Generated by tools/gen-notices.sh from the lock files and the vendored trees.")
    w("Do not edit by hand; re-run the generator after any dependency change.")
    w("XploreSuite itself is AGPL-3.0-only (see LICENSE and NOTICE).")
    w("")
    w("Part A  Rust crates (cargo metadata; normal and build dependencies of the workspace")
    w("        members, all target platforms; dev-only crates are excluded and counted)")
    w("Part B  npm packages (package-lock.json; production packages only)")
    w("Part C  Fonts, artwork, data and sounds")
    w("Part D  Licence texts, deduplicated, with the packages each text belongs to")
    w("")
    pool = {}   # normalised-whitespace key -> {"variants": {text: [users]}}

    def add_text(user, text):
        key = " ".join(text.split())
        pool.setdefault(key, {}).setdefault(text, []).append(user)

    no_text = []
    w(rule())
    w("PART A. RUST CRATES")
    w(rule())
    for r in rust:
        w("")
        w(f"A. {r['ws']}  ({r['features']})")
        w(rule("-"))
        w(f"First-party / vendored workspace members ({len(r['members'])}); licence as declared in")
        w(f"Cargo.toml, the component licence is in {r['ws']}/LICENSE (see NOTICE):")
        for m in r["members"]:
            w(f"  {m['name']} {m['version']}  [{m['license'] or 'not declared; component licence applies'}]  {m['where']}")
        w("")
        w(f"Third-party crates ({len(r['crates'])}); dev-only crates not listed: {r['dev_only']}")
        for c in r["crates"]:
            lic = c["license"] or (f"(no SPDX expression; licence file {c['license_file']})" if c["license_file"] else "(not declared)")
            w(f"  {c['name']} {c['version']}  [{lic}]  {c['repository']}" + (f"  ({c['origin']})" if c["origin"] != "crates.io" else ""))
            if c["texts"]:
                for n, t in c["texts"]:
                    add_text(f"crate {c['name']} {c['version']} ({n})", t)
            else:
                no_text.append(f"crate {c['name']} {c['version']} [{lic}]")
    w("")
    w(rule())
    w("PART B. NPM PACKAGES")
    w(rule())
    for n in npm:
        w("")
        root = n["root"]
        w(f"B. {n['lock']}  (root package {root.get('name', '?')} {root.get('version', '')}, licence {root.get('license') or 'not declared'})")
        w(rule("-"))
        w(f"Production packages ({len(n['prod'])}); development-only packages not listed: {n['dev']}")
        for e in n["prod"]:
            opt = "  (optional, platform-specific)" if e["optional"] else ""
            w(f"  {e['name']} {e['version']}  [{e['license'] or '(not declared)'}]  {e['repository']}{opt}")
            if e["texts"]:
                for fn, t in e["texts"]:
                    add_text(f"npm {e['name']} {e['version']} ({fn})", t)
            else:
                why = "no licence file in the package" if e["text_source"] else "package not available locally"
                no_text.append(f"npm {e['name']} {e['version']} [{e['license'] or 'not declared'}] ({why})")
    w("")
    w(rule())
    w("PART C. FONTS, ARTWORK, DATA AND SOUNDS")
    w(rule())
    for title, desc, files in asset_entries():
        w("")
        w(title)
        w(rule("-"))
        L.extend("  " + d for d in desc)
        for label, path in files:
            if not os.path.isfile(path):
                raise GenError(f"missing asset licence file {rel(path)}")
            add_text(f"asset {rel(os.path.dirname(path))} ({os.path.basename(path)})", read_text(path))
            w(f"  Licence file: {rel(path)} (text in Part D)")
    w("")
    w(rule())
    w("PART D. LICENCE TEXTS")
    w(rule())
    w("Texts that differ only in whitespace are shown once. A package listed above with")
    w("no text here ships no licence file; its declared licence is the standard text of")
    w("that SPDX identifier. Those packages:")
    for x in sorted(set(no_text)):
        w("  " + x)
    groups = []
    for key, variants in pool.items():
        users = sorted(u for us in variants.values() for u in us)
        first = users[0]
        text = next(t for t, us in variants.items() if first in us)
        groups.append((first, users, text))
    groups.sort(key=lambda g: (g[0], g[2]))
    for i, (_, users, text) in enumerate(groups, 1):
        w("")
        w(rule())
        w(f"Text {i} of {len(groups)}, used by {len(users)}:")
        L.extend("  " + u for u in users)
        w(rule("-"))
        w(text)
    w("")
    return "\n".join(L) + "\n", len(groups), sorted(set(no_text))


def gen_notice(up, rust, npm):
    ibis_notice = read_text(os.path.join(REPO, "office", "NOTICE"))
    bulwark_notice = read_text(os.path.join(REPO, "web", "NOTICE"))
    bl = read_text(os.path.join(REPO, "web", "LICENSE"))
    # Bulwark's additional permission and reservation: everything before the AGPL text.
    cut = bl.find("GNU AFFERO GENERAL PUBLIC LICENSE")
    if cut < 0:
        raise GenError("web/LICENSE: AGPL text not found")
    bulwark_header = normalise(bl[:cut])
    st, ib, bw = up["server"], up["office"], up["web"]
    counts = {r["ws"]: len(r["crates"]) for r in rust}
    npm_counts = {n["lock"]: len(n["prod"]) for n in npm}
    L = []
    w = L.append
    w("XploreSuite")
    w("Copyright (C) the XploreSuite contributors, and the upstream authors named below.")
    w("")
    w("XploreSuite is free software: you can redistribute it and/or modify it under the")
    w("terms of the GNU Affero General Public License, version 3 only (AGPL-3.0-only),")
    w("as published by the Free Software Foundation. The full text is in LICENSE.")
    w("It is distributed WITHOUT ANY WARRANTY; see sections 15 and 16 of the licence.")
    w("")
    w("This file is generated by tools/gen-notices.sh; do not edit it by hand.")
    w("")
    w(rule())
    w("1. VENDORED COMPONENTS")
    w(rule())
    w("XploreSuite contains plain-file snapshots of the following projects (details,")
    w("including how they were imported and our patches, are in UPSTREAM.md).")
    w("")
    w(f"Stalwart (mail, calendar, contacts and files server)        {st['path']}")
    w(f"  Repository: {st['repo']}")
    w(f"  Version:    {st['tag']}, commit {st['commit']}")
    w("  Copyright (C) 2020, Stalwart Labs LLC.")
    w("  Licence:    upstream is dual-licensed (AGPL-3.0-only or the Stalwart Enterprise")
    w("              License, SEL); XploreSuite elects and distributes it under")
    w("              AGPL-3.0-only only. All code under the SEL was removed before import")
    w("              (docs/stalwart-enterprise-removal.md); the dual SPDX notices were")
    w("              relabelled to AGPL-3.0-only.")
    w("  Modified by XploreSuite: this is a modified version of Stalwart. The changes are")
    w("  listed, with dates, in server/MODIFICATIONS.md (AGPL-3.0 section 5(a)).")
    w("")
    w(f"ibisOffice (DOCX/XLSX/PPTX editor)                          {ib['path']}")
    w(f"  Repository: {ib['repo']}")
    w(f"  Version:    {ib['tag']}, commit {ib['commit']}")
    w("  Copyright (c) ibis inc.")
    w("  Licence:    AGPL-3.0-only, with additional terms under AGPL-3.0 section 7(b),")
    w("              reproduced verbatim in section 2 below.")
    w("  Nested GPUI crates, forked and modified by ibis inc. from their upstream authors")
    w("  (Apache-2.0; see office/forks/*/LICENSE-* and IBIS-FORK.md):")
    for path, repo, commit in ib["forks"]:
        w(f"    {ib['path']}/{path}  {repo}  {commit}")
    w("")
    w(f"Bulwark Webmail (mail/calendar/contacts/files web UI)       {bw['path']}")
    w(f"  Repository: {bw['repo']}")
    w(f"  Version:    {bw['tag']}, commit {bw['commit']}")
    w("  Copyright (C) 2025-2026 Bulwark Project Authors.")
    w("  Licence:    AGPL-3.0-only with an additional permission for app-store")
    w("              distribution (provisional), quoted in section 3 below. Bulwark")
    w("              derives from MIT-licensed work; its fork notice, including the MIT")
    w("              copyright and permission notice, is reproduced in section 3.")
    w("")
    wu = up.get("web/admin")
    if wu:
        w(f"Stalwart WebUI (admin and account console)                  {wu['path']}")
        w(f"  Repository: {wu['repo']}")
        w(f"  Version:    {wu['tag']}, commit {wu['commit']}")
        w("  Copyright (C) 2020, Stalwart Labs LLC.")
        w("  Licence:    upstream is dual-licensed (AGPL-3.0-only or the Stalwart Enterprise")
        w("              License, SEL); XploreSuite elects and distributes it under")
        w("              AGPL-3.0-only only. SEL-only code was removed before import")
        w("              (docs/webui-enterprise-removal.md); the dual SPDX notices were")
        w("              relabelled to AGPL-3.0-only. Modified by XploreSuite (changes and")
        w("              dates in web/admin/MODIFICATIONS.md). Embedded in the server binary.")
        w("")
    w("Bundled data (licence texts in THIRD_PARTY_LICENSES, Part C; docs/third-party-data.md)")
    w("  IP Geolocation by DB-IP (https://db-ip.com): DB-IP IP to Country Lite, CC BY 4.0,")
    w("    embedded in the server binary (data/ipdata/geo.csv.gz).")
    w("  IPtoASN (https://iptoasn.com), PDDL 1.0 (data/ipdata/asn.csv.gz).")
    w("  stalwartlabs/spam-filter v3.0.5 rules, MIT OR Apache-2.0 (data/spam-filter).")
    w("  BIZ UDGothic, BIZ UDMincho (Morisawa Inc.) and Add Character_GJMincho (Digital")
    w("    Agency, Government of Japan), SIL OFL 1.1, in the office app")
    w("    (data/office-resources/fonts).")
    w("")
    w(rule())
    w("2. IBISOFFICE NOTICE (verbatim copy of office/NOTICE)")
    w(rule())
    w("The additional terms below apply to XploreSuite as a work that includes ibisOffice.")
    w("Where the English and Japanese texts differ, the Japanese text prevails (as it says).")
    w("See also office/docs/TRADEMARK.md.")
    w(rule("-"))
    w(ibis_notice)
    w(rule("-"))
    w("")
    w(rule())
    w("3. BULWARK WEBMAIL NOTICES")
    w(rule())
    w("3.1 Licence header of web/LICENSE (verbatim, before the AGPL text)")
    w(rule("-"))
    w(bulwark_header)
    w(rule("-"))
    w("")
    w("3.2 web/NOTICE (verbatim): fork lineage, MIT notice, artwork, fonts, data")
    w(rule("-"))
    w(bulwark_notice)
    w(rule("-"))
    w("")
    w(rule())
    w("4. FONTS, ARTWORK, DATA AND SOUNDS SHIPPED IN XPLORESUITE BUNDLES")
    w(rule())
    w("Fonts (SIL Open Font License 1.1; texts in THIRD_PARTY_LICENSES, Part C/D):")
    w("  Atkinson Hyperlegible Next  Copyright 2020 Braille Institute of America, Inc.  (Bulwark)")
    w("  Lexend                      Copyright 2018 The Lexend Project Authors          (Bulwark)")
    w("  OpenDyslexic                Copyright 2019-2020 Abbie Gonzalez                 (Bulwark)")
    w("  IBM Plex Sans               Copyright 2017 IBM Corp., Reserved Font Name 'Plex' (ibisOffice)")
    w("  Carlito                     Copyright 2013 The Carlito Project Authors,        (ibisOffice)")
    w("                              Reserved Font Name \"Carlito\"")
    w("")
    w("Twemoji: flag graphics in Bulwark (components/ui/flag-icons.tsx) are from Twemoji")
    w("  (https://github.com/jdecked/twemoji), Copyright 2019 Twitter, Inc and other")
    w("  contributors, licensed under CC-BY 4.0 (https://creativecommons.org/licenses/by/4.0/).")
    w("")
    w("Other: ECMA-376 shape, style and art-border data (Ecma text copyright policy),")
    w("  Material Symbols icons (Apache-2.0, Google LLC), Lucide icons (ISC), transition")
    w("  sounds (CC0-1.0, Kenney and OpenGameArt authors), SQLite3 Multiple Ciphers (MIT,")
    w("  Ulrich Telle; SQLite is public domain), airport time zone data (MIT, mwgg).")
    w("  Details and full texts: THIRD_PARTY_LICENSES, Part C.")
    w("")
    w(rule())
    w("5. THIRD-PARTY LIBRARIES")
    w(rule())
    w("XploreSuite links third-party Rust crates and npm packages under permissive and")
    w("weak-copyleft licences compatible with AGPL-3.0. THIRD_PARTY_LICENSES lists every")
    w("one (name, version, licence, source) with the licence texts and copyright notices:")
    for ws in sorted(counts):
        w(f"  Rust crates, {ws}: {counts[ws]}")
    for lock in sorted(npm_counts):
        w(f"  npm production packages, {lock}: {npm_counts[lock]}")
    w("")
    return "\n".join(L) + "\n"


def main(argv):
    check = "--check" in argv
    online = "--online" in argv
    bad = [a for a in argv if a not in ("--check", "--online")]
    if bad:
        print(__doc__)
        return 2
    try:
        up = parse_upstream()
        rust, npm = collect(online)
        tpl, ngroups, no_text = gen_third_party(rust, npm)
        notice = gen_notice(up, rust, npm)
    except GenError as e:
        print(f"gen-notices: {e}", file=sys.stderr)
        return 1
    changed = []
    for name, content in (("NOTICE", notice), ("THIRD_PARTY_LICENSES", tpl)):
        path = os.path.join(REPO, name)
        old = open(path, encoding="utf-8").read() if os.path.exists(path) else None
        if old != content:
            changed.append(name)
            if not check:
                with open(path, "w", encoding="utf-8", newline="\n") as f:
                    f.write(content)
    for r in rust:
        print(f"gen-notices: {r['ws']}: {len(r['members'])} workspace members, {len(r['crates'])} crates, {r['dev_only']} dev-only skipped")
    for n in npm:
        print(f"gen-notices: {n['lock']}: {len(n['prod'])} production packages, {n['dev']} dev skipped")
    print(f"gen-notices: {ngroups} distinct licence texts; {len(no_text)} packages without a licence file")
    missing = [x for x in no_text if "not available locally" in x]
    for x in missing:
        print(f"gen-notices: WARNING: {x}", file=sys.stderr)
    if check:
        if changed:
            print("gen-notices: out of date: " + ", ".join(changed) + " (run tools/gen-notices.sh)", file=sys.stderr)
            return 1
        print("gen-notices: NOTICE and THIRD_PARTY_LICENSES are up to date")
    else:
        print("gen-notices: " + ("wrote " + ", ".join(changed) if changed else "no changes"))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
