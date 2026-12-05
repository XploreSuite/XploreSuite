#!/usr/bin/env bash
# SPDX-License-Identifier: AGPL-3.0-only
# Egress gate: XploreSuite must not reach third-party internet services on its own.
#
# Collects every http(s)/ws(s) host named in
#   1. upstream-derived runtime code (server/, office/, web/, data/) (Rust, TS/JS, HTML, JSON, TOML; not tests, docs, examples or comment lines), and
#   2. the built artifacts: the server binary, the ibis-office wasm, the webmail (Bulwark Lite) zip,
#      the office zip (all embedded in the binary, compressed, so scanned separately; the admin console
#      is part of the web app zip),
# and fails when a host is not listed in tests/egress-allowlist.txt. It also fails when an upstream
# auto-fetch address we removed comes back in a built artifact, or when a shipped default turns
# third-party traffic back on. Fail-closed: a missing artifact or tool is an error, not a skip.
#
#   tests/egress-check.sh                # source + all artifacts
#   tests/egress-check.sh --source-only  # source only (no build needed)
#
# Artifact paths (defaults under build/ of this checkout; override with these variables):
#   EGRESS_STALWART_BIN  build/target/release/xploresuite
#   EGRESS_IBIS_WASM     office/www/pkg/xs_office_bg.wasm
#   EGRESS_BULWARK_ZIP   build/web/xploresuite-web.zip   (tools/build-web.sh)
#   EGRESS_OFFICE_ZIP    build/web/xploresuite-office.zip    (tools/package-office.sh)
#   EGRESS_ADMIN_ZIP     build/web/xploresuite-admin.zip     (earlier builds only; scanned if present)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
MODE=all
case "${1:-}" in
  "") ;;
  --source-only) MODE=source ;;
  *) echo "usage: $0 [--source-only]" >&2; exit 2 ;;
esac

command -v python3 >/dev/null || { echo "egress-check: python3 is required" >&2; exit 1; }
if [[ "$MODE" == all ]]; then
  command -v strings >/dev/null || { echo "egress-check: strings is required" >&2; exit 1; }
fi

export EGRESS_ROOT="$ROOT" EGRESS_MODE="$MODE"
export EGRESS_STALWART_BIN="${EGRESS_STALWART_BIN:-$ROOT/build/target/release/xploresuite}"
export EGRESS_IBIS_WASM="${EGRESS_IBIS_WASM:-$ROOT/office/www/pkg/xs_office_bg.wasm}"
export EGRESS_BULWARK_ZIP="${EGRESS_BULWARK_ZIP:-$ROOT/build/web/xploresuite-web.zip}"
export EGRESS_OFFICE_ZIP="${EGRESS_OFFICE_ZIP:-$ROOT/build/web/xploresuite-office.zip}"
export EGRESS_ADMIN_ZIP="${EGRESS_ADMIN_ZIP:-$ROOT/build/web/xploresuite-admin.zip}"

exec python3 -I - <<'PY'
import fnmatch, ipaddress, json, os, re, subprocess, sys, zipfile

ROOT = os.environ["EGRESS_ROOT"]
MODE = os.environ["EGRESS_MODE"]
URL = re.compile(r"(?:https?|wss?)://(\[[0-9A-Fa-f:.]+\]|[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)*\.?)")
RESERVED_TLDS = {"example", "test", "invalid", "localhost", "local", "internal", "lan", "home", "arpa"}
problems = []

# ---- allowlist --------------------------------------------------------------
CLASSES = {"necessary", "opt-in", "off", "link", "namespace", "example", "library"}
allow = []  # (pattern, class)
with open(os.path.join(ROOT, "tests", "egress-allowlist.txt"), encoding="utf-8") as f:
    for n, line in enumerate(f, 1):
        s = line.split("#", 1)[0].strip()
        if not s:
            continue
        parts = s.split()
        if len(parts) < 2 or parts[1] not in CLASSES:
            problems.append(f"egress-allowlist.txt:{n}: want '<host-pattern> <class> <reason>' with class in {sorted(CLASSES)}")
            continue
        allow.append((parts[0].lower(), parts[1]))

def allowed(host):
    h = host.lower().rstrip(".").strip("[]")
    try:
        ip = ipaddress.ip_address(h)
        return ip.is_loopback or ip.is_private or ip.is_unspecified or ip.is_link_local or ip.is_reserved or ip.is_multicast or str(ip).startswith(("192.0.2.", "198.51.100.", "203.0.113.", "2001:db8:"))
    except ValueError:
        pass
    if "." not in h or h.rsplit(".", 1)[-1] in RESERVED_TLDS:
        return True  # single labels (localhost, template stems like "autoconfig") and reserved names
    if h.endswith((".example.com", ".example.org", ".example.net")) or h in ("example.com", "example.org", "example.net"):
        return True
    return any(fnmatch.fnmatchcase(h, p) for p, _ in allow)

found = {}  # host -> set(where)

def note(host, where):
    found.setdefault(host.lower().rstrip("."), set()).add(where)

# ---- 1. runtime source code ------------------------------------------------------
SKIP_DIRS = {"tests", "test", "__tests__", "benches", "examples", "node_modules", "target", "docs", "integration",
             "screenshots", "fixtures", "e2e", "smoke", "pkg", "out", ".next"}
SOURCES = [
    ("server/crates", (".rs",)),
    ("server/resources/html-templates", (".html", ".json")),
    ("office/crates", (".rs",)),
    ("office/forks", (".rs",)),
    ("office/www", (".ts", ".html")),
    ("data/spam-filter/rules", (".toml",)),
    ("data/spam-filter/lists", (".toml",)),
] + [(f"web/{d}", (".ts", ".tsx", ".js", ".mjs", ".json")) for d in
     ("app", "components", "contexts", "hooks", "lib", "stores", "public", "i18n")]

COMMENT = ("//", "/*", "*", "#", "<!--")
for rel, exts in SOURCES:
    base = os.path.join(ROOT, rel)
    if not os.path.isdir(base):
        problems.append(f"source folder missing: {rel}")
        continue
    for d, ds, fs in os.walk(base):
        ds[:] = [x for x in ds if x not in SKIP_DIRS and not x.startswith(".")]
        for name in fs:
            if not name.endswith(exts) or name.endswith((".d.ts", "_test.rs", ".test.ts", ".test.tsx", ".spec.ts")) or ".test." in name:
                continue
            path = os.path.join(d, name)
            with open(path, encoding="utf-8", errors="replace") as fh:
                for line in fh:
                    stripped = line.lstrip()
                    if stripped.startswith(COMMENT) and not stripped.startswith("#["):
                        continue
                    for m in URL.finditer(line):
                        note(m.group(1), os.path.relpath(path, ROOT))

# ---- 2. built artifacts --------------------------------------------------------
# Addresses upstream fetched on its own that must never come back in what we ship.
DENY = [
    ("github.com/sapics/ip-location-db", "ASN/Geo CSV download (now builtin:asn / builtin:geo)"),
    ("github.com/stalwartlabs/spam-filter/releases", "spam rules download (now builtin:spam-filter-rules)"),
    ("raw.githubusercontent.com/ibisjp/ibis-office", "ibis resource/font lists from GitHub (now in the office bundle)"),
    ("ibisjp.github.io", "ibis fonts/sounds from GitHub Pages (now in the office bundle)"),
    ("github.com/stalwartlabs/stalwart/releases", "upstream (enterprise) binary download"),
    # The binary keeps the prefix https://github.com/stalwartlabs/webui/ only to recognise old stored
    # URLs and replace them with embedded://xploresuite-web (xploresuite_web.rs), so the deny
    # entry is the download path itself.
    ("github.com/stalwartlabs/webui/releases", "prebuilt upstream admin UI download (now embedded://xploresuite-web)"),
]

def scan_text(text, where, deny=True):
    for m in URL.finditer(text):
        note(m.group(1), where)
    if deny:
        for needle, why in DENY:
            if needle in text:
                problems.append(f"{where}: contains {needle} ({why})")

def strings_of(path):
    out = subprocess.run(["strings", "-a", "-n", "8", path], check=True, capture_output=True).stdout
    return out.decode("utf-8", errors="replace")

# Binary data the server embeds that is not code: Stalwart's zstd compression dictionaries are
# trained on scrambled sample mail and contain made-up URLs. A host found ONLY there is data.
EMBEDDED_DATA = [os.path.join(ROOT, "server/resources/zstd", f)
                 for f in sorted(os.listdir(os.path.join(ROOT, "server/resources/zstd")))]
data_hosts = set()
for path in EMBEDDED_DATA:
    data_hosts |= {m.group(1).lower().rstrip(".") for m in URL.finditer(strings_of(path))}

def scan_binary(path, label):
    """Strings of a binary run together (Rust strings have no terminator), so a host can carry the
    next string's first letters ("api.example.comhttps"), or be cut short ("www.w3.or"). Such a
    host counts as its longest prefix that is a listed host (or the IP address it starts with), a
    cut-short one as the listed host it begins; hosts that come only from EMBEDDED_DATA are skipped."""
    text = strings_of(path)
    exact = sorted((p for p, _ in allow if "*" not in p), key=len, reverse=True)
    for m in URL.finditer(text):
        host = m.group(1).lower().rstrip(".")
        if host in data_hosts:
            continue
        if not allowed(host):
            prefix = next((p for p in exact if host.startswith(p) and host[len(p):len(p) + 1].isalpha()), None)
            # an IP address run into the next string ("127.0.0.1updatedproperties") is that address
            ip = re.match(r"\d{1,3}(?:\.\d{1,3}){3}(?=[a-z])", host)
            if prefix:
                host = prefix
            elif ip:
                host = ip.group(0)
            elif re.fullmatch(r"[\d.]+", host) and "127.0.0.1".startswith(host):
                host = "127.0.0.1"  # a loopback address cut short at a string boundary ("127.0.0")
            else:
                # a listed host cut short at a string boundary ("www.w3.or", "ns.adobe")
                host = next((p for p in exact if p.startswith(host) and len(host) >= 6), host)
        note(host, label)
    for needle, why in DENY:
        if needle in text:
            problems.append(f"{label}: contains {needle} ({why})")

def need(path, what):
    if not os.path.isfile(path):
        problems.append(f"missing {what}: {path} (build it, or run with --source-only)")
        return False
    return True

TEXT_EXT = (".js", ".mjs", ".css", ".html", ".json", ".txt", ".webmanifest", ".md", ".xml", ".svg", ".map")

def scan_zip(path, label):
    with zipfile.ZipFile(path) as z:
        for info in z.infolist():
            if info.is_dir():
                continue
            # Licence, notice and readme texts name their authors' sites; nothing fetches them.
            if re.search(r"(^|/)(LICEN[CS]E|Licence|README|Readme|NOTICE|COPYING|license)[^/]*$", info.filename):
                continue
            data = z.read(info)
            if info.filename.endswith(TEXT_EXT):
                text = data.decode("utf-8", errors="replace")
            elif info.filename.endswith(".wasm"):
                continue  # the same file as EGRESS_IBIS_WASM, scanned with scan_binary
            else:
                continue
            scan_text(text, f"{label}:{info.filename}")

if MODE == "all":
    sb = os.environ["EGRESS_STALWART_BIN"]
    if need(sb, "server binary"):
        scan_binary(sb, "stalwart-binary")
    wasm = os.environ["EGRESS_IBIS_WASM"]
    if need(wasm, "ibis-office wasm"):
        scan_binary(wasm, "ibis-wasm")
    bz = os.environ["EGRESS_BULWARK_ZIP"]
    if need(bz, "Bulwark Lite zip"):
        scan_zip(bz, "bulwark-zip")
        with zipfile.ZipFile(bz) as z:
            try:
                cfg = json.loads(z.read("config.json"))
            except KeyError:
                cfg = {}
                problems.append("bulwark-zip: no config.json")
            if cfg.get("noThirdPartyTraffic") is not True:
                problems.append("bulwark-zip: config.json must set noThirdPartyTraffic: true")
            index = z.read("index.html").decode("utf-8", errors="replace") if "index.html" in z.namelist() else ""
            csp = re.search(r'Content-Security-Policy" content="([^"]*)"', index)
            if not csp or "connect-src 'self' 'self'" not in csp.group(1) or "img-src 'self' data: blob: 'self'" not in csp.group(1):
                problems.append("bulwark-zip: index.html must carry the no-third-party CSP (connect-src and img-src 'self')")
    # the admin console is part of the web app zip; a separate admin zip (earlier builds) is
    # scanned only if one is still there
    az = os.environ["EGRESS_ADMIN_ZIP"]
    if os.path.isfile(az):
        scan_zip(az, "admin-zip")
    oz = os.environ["EGRESS_OFFICE_ZIP"]
    if need(oz, "office zip"):
        scan_zip(oz, "office-zip")
        with zipfile.ZipFile(oz) as z:
            names = set(z.namelist())
            import hashlib
            # The zip names the module by its content (pkg/xs_office_bg.<first 16 hex of its SHA-256>.wasm,
            # tools/bundle-finish.mjs) and may carry only its .br copy, so the name is the check.
            with open(os.environ["EGRESS_IBIS_WASM"], "rb") as fh:
                scanned = hashlib.sha256(fh.read()).hexdigest()[:16]
            shipped = f"pkg/xs_office_bg.{scanned}.wasm"
            if shipped not in names and shipped + ".br" not in names:
                problems.append(f"office-zip: {shipped} (the module scanned, EGRESS_IBIS_WASM) is not in the zip")
            for lst in ("assets/resources/resource-list.txt", "assets/resources/font-list.txt"):
                if lst not in names:
                    problems.append(f"office-zip: {lst} missing (run tools/stage-office-resources.py before packaging)")
                    continue
                for line in z.read(lst).decode("utf-8").splitlines():
                    if line.strip() and not line.startswith("#"):
                        entry = json.loads(line)
                        for key in ("url", "license_url"):
                            # like the wasm, a resource may ship as its .br copy only (the server
                            # serves the plain name from it); the bundle must hold one of the two
                            target = "assets/resources/" + entry.get(key, "")
                            if "://" in entry.get(key, "") or (target not in names and target + ".br" not in names):
                                problems.append(f"office-zip: {lst}: {entry.get('id')} {key} is not a file in the bundle: {entry.get(key)}")

# ---- verdict ------------------------------------------------------------------
unlisted = {h: w for h, w in found.items() if not allowed(h)}
for host in sorted(unlisted):
    where = sorted(unlisted[host])
    problems.append(f"host not in tests/egress-allowlist.txt: {host}  ({', '.join(where[:3])}{' ...' if len(where) > 3 else ''})")

if problems:
    print(f"egress-check: FAIL ({len(problems)} problems)")
    for p in problems:
        print("  - " + p)
    sys.exit(1)
print(f"egress-check: OK ({MODE}; {len(found)} distinct hosts, all accounted for in tests/egress-allowlist.txt)")
PY
