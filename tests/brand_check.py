#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""XploreSuite brand check: no upstream product name where a user or an outside party can see it.

    python3 -I tests/brand_check.py [--only locales,config,bundles,live,office] [--bundle-dir DIR]

Run through tests/brand-check.sh (and tests/run-all.sh, section "brand"). Sections:

  locales   every string VALUE of the shipped locale catalogs, every language:
            web/locales/*/*.json (the one web app: mail, files, settings and the admin console's
            generated admin.json)
  config    configuration files of the source tree (web/**/*.config.*, web/**/.env*, deploy/, server
            config templates): no bulwarkmail.org or other *.bulwark* host (UPSTREAM_HOST). The same
            host rule covers the bundles' config members and the live section's response headers,
            and the strings and constants (not comments, not tests) of web/app and web/components.
  bundles   every text member of build/web/xploresuite-{web,office}.zip, read straight
            from the zip (nothing is unpacked), plus printable strings of .wasm members
  live      a session against dev instance A on 127.0.0.1 (ports below): SMTP banner + EHLO, the
            SMTP reply to an unknown local recipient, submission banner, IMAP/POP3/ManageSieve
            greetings, HTTP response headers and the bodies of unauthenticated pages (sign-in page,
            JMAP session, autoconfig/autodiscover, error page); with working credentials also the
            authenticated JMAP session, a delivery status notification (DSN) read back over IMAP,
            an .ics export (CalDAV GET) and a vCard export (CardDAV GET). SKIPPED (never passed)
            when the server isn't listening or the credentials are rejected.
  office    hook for saved-document metadata (.docx/.xlsx/.pptx docProps): runs
            tests/brand_check_office.py when the office agent provides it, else SKIPPED.

Forbidden (user-visible), in any letter case: Stalwart, Bulwark (bulwarkmail too), ibisOffice,
"ibis inc", stalw.art. Any case matters because a browser shows more than text on screen: storage
keys (localStorage, IndexedDB, Cache Storage), cookie names, DOM ids/classes/data attributes, CSS
custom properties, event and channel names, URL parameters, window globals and the manifest are all
visible in its developer tools. Allowed: only the entries of ALLOW below, each with its reason; a
camelCase code identifier (isStalwart, bulwarkDesktop, IbisOfficeHost) is allowed, a key-like
spelling (bulwark-theme-cache, stalwart_hint, __BULWARK_LITE_MOUNT__) is not. Licence files
(LICENSE, NOTICE, THIRD_PARTY_LICENSES, ...) are not scanned: upstream credits belong there.

Exit status: 0 when nothing failed (skips are listed, never counted as passes), 1 on findings,
2 on usage errors. Only 127.0.0.1 is contacted. Nothing is written except under build/.
"""
import base64
import imaplib
import json
import os
import re
import socket
import ssl
import sys
import time
import urllib.error
import urllib.request
import uuid
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HOST = "127.0.0.1"
PORTS = {  # dev instance A (run/README.md); override with XS_BRAND_PORTS="smtp=10025,http=8080,..."
    "http": 8080, "smtp": 10025, "submission": 10465, "imap": 10993, "pop3": 10995, "sieve": 4190,
}
for item in filter(None, os.environ.get("XS_BRAND_PORTS", "").split(",")):
    k, v = item.split("=", 1)
    PORTS[k.strip()] = int(v)

FORBIDDEN = re.compile(r"(?i)stalwart|bulwark|ibisoffice|ibis inc|stalw\.art")

# ---------------------------------------------------------------------------------------------
# The allow-list. A finding is allowed when one of these patterns matches the text around it
# (the pattern must cover the forbidden word itself). Keep every entry commented with its reason.
ALLOW = [
    # -- Code identifiers (not text anyone reads, and renamed by nobody's minifier only because
    #    they are property names): the word inside a camelCase identifier, e.g. isStalwart,
    #    BulwarkMetadata, installStalwartFetchShim, bulwarkDesktop, IbisOfficeConnectError. A capital
    #    letter or digit right after it, or a letter, digit or $ right before it. Underscores, hyphens,
    #    colons and dots do not count: stalwart_hint, __BULWARK_LITE_MOUNT__, bulwark-theme-cache
    #    and bulwark.moveRecent are keys a browser stores or shows, and are findings. (Inflected
    #    words like "Bulwarku" have a lower-case letter after and none before, so they are caught.)
    (r"[A-Za-z0-9$](?:Stalwart|Bulwark|ibisOffice)|(?:[Ss]talwart|[Bb]ulwark|[Ii]bisOffice)[A-Z0-9$]",
     "code identifier"),
    # ...but not the upstream logo/favicon files: a page that links them shows an upstream asset URL.
    # (handled in is_allowed: /branding/Bulwark_ is never allowed)

    # -- Upstream credits, which stay only in About & licences (brand.json "credits", rendered by
    #    brand/shell/xs-shell.js and web/components/xploresuite/xs-about.tsx).
    (r'"name": ?"(?:Stalwart|Stalwart WebUI|Bulwark Webmail|ibisOffice)"', "About & licences credit (brand.json credits)"),
    (r"name:\s?\"(?:Stalwart|Stalwart WebUI|Bulwark Webmail|ibisOffice)\"", "About & licences credit (minified)"),
    (r"Powered by ibisOffice", "About & licences: the ibisOffice credit the licence asks for"),
    (r"https://github\.com/(?:stalwartlabs|bulwarkmail)/[\w.-]+", "credit / source link in About & licences"),
    (r"jmap-webmail, © 2025 Matthieu Malvache", "MIT fork-lineage credit (About & licences)"),
    (r'"credit": ?"ibis inc\.?"', "asset attribution in a resource list (credit + licence of each bundled asset)"),

    # -- Protocol and storage identifiers kept for compatibility with data already on servers.
    (r"org\.bulwarkmail\.(?:desktop|mobile)\b[\w.-]*", "desktop-app bundle id (policy profiles) and the mobile app's redirect URI "
                                                      "scheme, registered by the separate apps (not ours to rename)"),
    (r"bulwarkmail://", "mobile-app pairing URL scheme inside a QR code"),
    (r"Software\\\\+Policies\\\\+Bulwark\\\\+Desktop", "Windows registry path of desktop-app policies"),
    (r"urn:stalwart:jmap", "alias: remove after XploreSuite 0.2.0. The JMAP session (live section) lists the server's "
                           "capability under its old name too, next to urn:xploresuite:jmap, for clients written "
                           "before the rename (server/crates/jmap-proto/src/request/capability.rs "
                           "LEGACY_XS_JMAP_CAPABILITY). No bundle carries it: web/lib/protocol-names.ts turns it at run time"),
    (r"bulwarkmobile://auth/callback", "redirect URI registered by the separate mobile app (not ours to rename)"),
    (r"/bulwark-desktop\\?/callback", "loopback redirect URI registered by the separate desktop app (not ours to rename)"),
    (r"\(\?:Stalwart\|", "regex: also recognises Received lines written by the upstream server before "
                         "the rebrand (web/lib/email-headers.ts)"),
    (r"\(\?:Stalwart \|", "regex: default collection names from before the rebrand "
                          "(web/lib/default-collection-name.ts)"),

    # -- Copyright notices: the licences require them to stay with the code (AGPL-3.0 section 4/5,
    #    7(b) attribution); they are credits, not product branding.
    (r"Copyright (?:\(c\) |\(C\) |© )?(?:[0-9]{4}(?:[-, ]+[0-9]{4})*,? )?(?:ibis inc\.?|Stalwart Labs[^\n]{0,20})",
     "copyright notice the licence requires to be kept"),
    (r"(?:telemetry|version\.telemetry|notifications\.relay|extensions|connector|icons)\.bulwarkmail\.org",
     "upstream service hosts, never contacted (noThirdPartyTraffic; tests/egress-check.sh)"),
]
ALLOW_RE = [(re.compile(p), why) for p, why in ALLOW]
NEVER = re.compile(r"/branding/Bulwark_")  # an upstream asset URL in a page is always a finding

LICENCE_FILE = re.compile(r"(?:^|/)(?:[^/]*(?:LICEN[CS]E|NOTICE|COPYING)[^/]*|THIRD[_-]PARTY[^/]*|"
                          r"licen[cs]es?/[^/]*|third_party_licenses[^/]*)$", re.I)
TEXT_EXT = (".js", ".mjs", ".cjs", ".html", ".htm", ".json", ".css", ".svg", ".txt", ".md", ".xml",
            ".webmanifest", ".map", ".ics", ".vcf", ".csv", ".yaml", ".yml", ".toml")

# ---------------------------------------------------------------------------------------------
# Upstream hosts: a rule of its own, stricter than FORBIDDEN/ALLOW. bulwarkmail.org or any other
# *.bulwark* host fails in configuration (source config files, the bundle's config members) and in
# HTTP response headers; the ALLOW entries above do not apply there, so a service host allowed in
# a code bundle is still a finding in a config file or a header. Allowed only: the upstream credit
# in About & licences (UPSTREAM_HOST_ALLOW) and licence files (LICENCE_FILE, never scanned).
UPSTREAM_HOST = re.compile(r"(?i)(?<![\w.-])(?:[a-z0-9-]+\.)*[a-z0-9-]*bulwark[a-z0-9-]*(?:\.[a-z0-9-]+)*"
                           r"\.(?:org|com|net|io|dev|app|cloud|email|eu|de|ch|li)(?![\w-])")
UPSTREAM_HOST_ALLOW = [(re.compile(p), why) for p, why in (
    (r'"name": ?"Bulwark Webmail"[^}]{0,400}', "About & licences credit entry (brand.json credits)"),
    (r'name:\s?"Bulwark Webmail"[^}]{0,400}', "About & licences credit entry (minified)"),
)]
# Configuration files: web config (*.config.*, .env*), deployment and server config templates,
# static-host header/redirect files, and the bundle's runtime config (config.json, policy.json, ...).
CONFIG_FILE = re.compile(r"(?:^|/)(?:\.env[^/]*|[^/]+\.env(?:\.[\w-]+)?|[^/]+\.config\.[\w.]+|_headers|_redirects|"
                         r"Caddyfile[^/]*|[^/]*nginx[^/]*\.conf[^/]*|config\.json|policy\.json|[^/]+-build\.json|"
                         r"(?:docker-)?compose[^/]*\.ya?ml)$|(?:^|/)deploy/(?:[^/]+/)*[^/]+\.(?:ya?ml|toml|env|conf|json)$")
CONFIG_ROOTS = ("web", "deploy", os.path.join("server", "resources"))
CONFIG_SKIP_DIRS = {"node_modules", ".next", "out", ".git", "coverage", "test-results", "playwright-report"}


def upstream_host_allowed(text, start, end):
    lo = max(0, start - 400)
    for rx, why in UPSTREAM_HOST_ALLOW:
        for m in rx.finditer(text, lo, end + 400):
            if m.start() <= start and m.end() >= end:
                return why
    return None


def scan_hosts(section, where, text, show_context=True):
    """Upstream-host findings in one config file or header block; returns the count. Without
    show_context only the host and line are reported (an .env file may hold secrets)."""
    bad = 0
    for m in UPSTREAM_HOST.finditer(text):
        if upstream_host_allowed(text, m.start(), m.end()):
            continue
        bad += 1
        line = text.count("\n", 0, m.start()) + 1
        snip = text[max(0, m.start() - 50):m.end() + 50] if show_context else m.group(0)
        FINDINGS.append((section, f"{where}:{line} (upstream host)", re.sub(r"\s+", " ", snip)))
    return bad

RESULTS = []      # (section, check, status, detail)
FINDINGS = []     # (section, where, snippet)
MAX_SHOW = int(os.environ.get("XS_BRAND_MAX_SHOW", "40"))


def record(section, check, status, detail=""):
    RESULTS.append((section, check, status, detail))
    print(f"  {status:7} {section}/{check}" + (f"  ({detail})" if detail else ""), flush=True)


def is_allowed(text, start, end):
    window = text[max(0, start - 160):end + 160]
    off = start - max(0, start - 160)
    if NEVER.search(text[max(0, start - 10):end + 1]):
        return None
    for rx, why in ALLOW_RE:
        for m in rx.finditer(window):
            if m.start() <= off and m.end() >= off + (end - start):
                return why
    return None


def scan_text(section, where, text, limit_snip=110):
    """Findings in one text; returns (n_findings, n_allowed)."""
    bad = allowed = 0
    for m in FORBIDDEN.finditer(text):
        if is_allowed(text, m.start(), m.end()):
            allowed += 1
            continue
        bad += 1
        snip = text[max(0, m.start() - limit_snip // 2):m.end() + limit_snip // 2]
        FINDINGS.append((section, where, re.sub(r"\s+", " ", snip)))
    return bad, allowed


# ---------------------------------------------------------------------------------------------
def flat_values(d, path=""):
    if isinstance(d, dict):
        for k, v in d.items():
            yield from flat_values(v, f"{path}.{k}" if path else k)
    elif isinstance(d, list):
        for i, v in enumerate(d):
            yield from flat_values(v, f"{path}[{i}]")
    elif isinstance(d, str):
        yield path, d


def locale_dirs():
    # one web app: its catalogs include the admin console's (web/locales/<lang>/admin.json)
    out = [os.path.join(ROOT, "web", "locales")]
    return [d for d in out if os.path.isdir(d)]


def check_locales():
    for d in locale_dirs():
        rel = os.path.relpath(d, ROOT)
        files = bad = langs = 0
        seen_langs = set()
        for dp, _dirs, fs in os.walk(d):
            for f in sorted(fs):
                if not f.endswith(".json"):
                    continue
                p = os.path.join(dp, f)
                files += 1
                seen_langs.add(os.path.relpath(p, d).split(os.sep)[0])
                try:
                    data = json.load(open(p, encoding="utf-8"))
                except ValueError as e:
                    FINDINGS.append(("locales", os.path.relpath(p, ROOT), f"invalid JSON: {e}"))
                    bad += 1
                    continue
                for key, val in flat_values(data):
                    n, _ = scan_text("locales", f"{os.path.relpath(p, ROOT)}:{key}", val)
                    bad += n
        langs = len(seen_langs)
        record("locales", rel, "FAIL" if bad else "PASS", f"{files} files, {langs} languages, {bad} finding(s)")


# ---------------------------------------------------------------------------------------------
def check_config(root=ROOT):
    """Upstream hosts in configuration files of the source tree (UPSTREAM_HOST)."""
    files = bad = 0
    for top in CONFIG_ROOTS:
        for dp, dirs, fs in os.walk(os.path.join(root, top)):
            dirs[:] = sorted(d for d in dirs if d not in CONFIG_SKIP_DIRS)
            for f in sorted(fs):
                rel = os.path.relpath(os.path.join(dp, f), root).replace(os.sep, "/")
                if not CONFIG_FILE.search(rel) or LICENCE_FILE.search(rel):
                    continue
                files += 1
                with open(os.path.join(dp, f), encoding="utf-8", errors="replace") as fh:
                    text = fh.read()
                # .env files other than examples may hold secrets: report host and line only
                env_secret = f.startswith(".env") and not f.endswith((".example", ".sample"))
                bad += scan_hosts("config", rel, text, show_context=not env_secret)
    record("config", "upstream hosts", "FAIL" if bad else "PASS", f"{files} config files, {bad} finding(s)")


UI_ROOTS = (os.path.join("web", "app"), os.path.join("web", "components"))
UI_SOURCE = re.compile(r"\.(?:ts|tsx|js|jsx|mjs)$")
UI_TEST = re.compile(r"(?:^|/)(?:__tests__|__mocks__)/|\.(?:test|spec)\.[\w.]+$")
JS_BLOCK_COMMENT = re.compile(r"/\*.*?\*/", re.S)
JS_LINE_COMMENT = re.compile(r"(?m)(?<![:\w\"'`\\])//.*$")


def strip_js_comments(text):
    """Comments blanked (newlines kept, so line numbers stay): they may name upstream hosts."""
    text = JS_BLOCK_COMMENT.sub(lambda m: re.sub(r"[^\n]", " ", m.group(0)), text)
    return JS_LINE_COMMENT.sub(lambda m: " " * len(m.group(0)), text)


def check_ui_sources(root=ROOT):
    """Upstream hosts in the strings and constants of the web UI sources (web/app, web/components),
    e.g. a docs link an admin page shows. Comments and tests are left out."""
    files = bad = 0
    for top in UI_ROOTS:
        for dp, dirs, fs in os.walk(os.path.join(root, top)):
            dirs[:] = sorted(d for d in dirs if d not in CONFIG_SKIP_DIRS)
            for f in sorted(fs):
                rel = os.path.relpath(os.path.join(dp, f), root).replace(os.sep, "/")
                if not UI_SOURCE.search(f) or UI_TEST.search(rel):
                    continue
                files += 1
                with open(os.path.join(dp, f), encoding="utf-8", errors="replace") as fh:
                    bad += scan_hosts("config", rel, strip_js_comments(fh.read()))
    record("config", "ui source strings", "FAIL" if bad else "PASS", f"{files} source files, {bad} finding(s)")


# ---------------------------------------------------------------------------------------------
WASM_STR = re.compile(rb"[\x20-\x7e]{6,}")


def check_bundles(bundle_dir):
    for name in ("web", "office"):
        z = os.path.join(bundle_dir, f"xploresuite-{name}.zip")
        if not os.path.exists(z):
            record("bundles", name, "SKIPPED", f"{os.path.relpath(z, ROOT)} not built")
            continue
        bad = allowed = members = 0
        with zipfile.ZipFile(z) as zf:
            names = set(zf.namelist())
            for info in zf.infolist():
                if LICENCE_FILE.search(info.filename):
                    continue
                # the member's own path: an upstream file shipped under its upstream name
                # (branding/Bulwark_Logo_Color.svg, its .br copy, a folder) is a finding even
                # when its content is ours
                n, a = scan_text("bundles", f"{name}:{info.filename} (member name)", info.filename)
                bad += n
                allowed += a
                if info.is_dir():
                    continue
                # an asset's provenance README next to its LICENSE (e.g. office transition sounds):
                # licence documentation, where the author's credit belongs
                d = info.filename.rsplit("/", 1)[0] + "/" if "/" in info.filename else ""
                if info.filename.lower().endswith("readme.md") and (d + "LICENSE") in names:
                    continue
                low = info.filename.lower()
                if CONFIG_FILE.search(info.filename):   # the bundle's config: no upstream host at all
                    bad += scan_hosts("bundles", f"{name}:{info.filename}",
                                      zf.read(info).decode("utf-8", errors="replace"))
                if low.endswith(TEXT_EXT):
                    text = zf.read(info).decode("utf-8", errors="replace")
                elif low.endswith(".wasm"):
                    text = "\n".join(s.decode() for s in WASM_STR.findall(zf.read(info)))
                else:
                    continue
                members += 1
                n, a = scan_text("bundles", f"{name}:{info.filename}", text)
                bad += n
                allowed += a
        record("bundles", name, "FAIL" if bad else "PASS",
               f"{members} members scanned, {bad} finding(s), {allowed} allowed")


# ---------------------------------------------------------------------------------------------
def port_open(port):
    try:
        with socket.create_connection((HOST, port), timeout=2):
            return True
    except OSError:
        return False


def tls_ctx():
    c = ssl.create_default_context()
    c.check_hostname = False
    c.verify_mode = ssl.CERT_NONE  # dev instance: self-signed certificate
    return c


class Lines:
    def __init__(self, sock):
        self.s, self.buf = sock, b""
        sock.settimeout(8)

    def line(self):
        while b"\n" not in self.buf:
            chunk = self.s.recv(4096)
            if not chunk:
                break
            self.buf += chunk
        line, _, self.buf = self.buf.partition(b"\n")
        return line.decode("utf-8", errors="replace").rstrip("\r")

    def smtp_reply(self):
        out = []
        while True:
            ln = self.line()
            out.append(ln)
            if len(ln) < 4 or ln[3] != "-":
                return "\n".join(out)

    def send(self, data):
        self.s.sendall(data.encode() if isinstance(data, str) else data)


def live_text(check, text):
    n, _ = scan_text("live", check, text)
    record("live", check, "FAIL" if n else "PASS", text.splitlines()[0][:90] if text else "")


def load_creds():
    p = os.path.join(ROOT, "run", "credentials.env")
    env = {}
    if os.path.exists(p):
        for ln in open(p, encoding="utf-8"):
            m = re.match(r"^([A-Z_]+)='?(.*?)'?$", ln.rstrip("\r\n"))   # values may be single-quoted
            if m:
                env[m.group(1)] = m.group(2)
    return env


def http(method, path, body=None, headers=None, auth=None):
    h = dict(headers or {})
    if auth:
        h["Authorization"] = auth
    req = urllib.request.Request(f"http://{HOST}:{PORTS['http']}{path}", data=body, method=method, headers=h)

    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self, *a, **k):
            return None
    opener = urllib.request.build_opener(NoRedirect)
    try:
        with opener.open(req, timeout=15) as r:
            return r.status, r.headers, r.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def headers_text(h):
    return "\n".join(f"{k}: {v}" for k, v in h.items())


def check_live():
    if not port_open(PORTS["http"]) or not port_open(PORTS["smtp"]):
        record("live", "server", "SKIPPED", f"instance A not listening on {HOST}:{PORTS['http']}/{PORTS['smtp']}")
        return
    env = load_creds()
    domain = (env.get("ANITA_EMAIL", "@xploresuite.local").split("@", 1)[1]) or "xploresuite.local"

    # SMTP (inbound): banner, EHLO, reply to an unknown local recipient (what a sender sees)
    try:
        s = Lines(socket.create_connection((HOST, PORTS["smtp"]), timeout=8))
        text = s.smtp_reply()
        s.send("EHLO brand-check.example\r\n")
        text += "\n" + s.smtp_reply()
        live_text("smtp-banner-ehlo", text)
        s.send("MAIL FROM:<brand-check@example.org>\r\n")
        rep = s.smtp_reply()
        if rep.startswith("250"):
            s.send(f"RCPT TO:<no-such-user-{uuid.uuid4().hex[:8]}@{domain}>\r\n")
            live_text("smtp-unknown-recipient-reply", s.smtp_reply())
        else:   # this listener wants authentication: the submission check below covers the reply
            scan_text("live", "smtp-mail-from-reply", rep)
            record("live", "smtp-unknown-recipient-reply", "SKIPPED",
                   f"inbound listener refused MAIL FROM ({rep[:40]}); covered on submission")
        s.send("QUIT\r\n")
        s.s.close()
    except OSError as e:
        record("live", "smtp", "FAIL", f"connection error {e}")

    for check, port, cmd in (("submission-banner", "submission", None), ("imap-greeting", "imap", "a1 LOGOUT\r\n"),
                             ("pop3-greeting", "pop3", "QUIT\r\n")):
        if not port_open(PORTS[port]):
            record("live", check, "SKIPPED", f"port {PORTS[port]} closed")
            continue
        try:
            raw = tls_ctx().wrap_socket(socket.create_connection((HOST, PORTS[port]), timeout=8))
            s = Lines(raw)
            text = s.smtp_reply() if port == "submission" else s.line()
            if port == "imap":
                s.send("a0 ID NIL\r\n")
                text += "\n" + s.line() + "\n" + s.line()
            live_text(check, text)
            if cmd:
                s.send(cmd)
            raw.close()
        except OSError as e:
            record("live", check, "FAIL", f"connection error {e}")

    if port_open(PORTS["sieve"]):
        s = Lines(socket.create_connection((HOST, PORTS["sieve"]), timeout=8))
        lines = []
        while True:
            ln = s.line()
            lines.append(ln)
            if ln.startswith(("OK", "NO", "BYE")) or not ln:
                break
        s.send("LOGOUT\r\n")
        s.s.close()
        live_text("managesieve-greeting", "\n".join(lines))
    else:
        record("live", "managesieve-greeting", "SKIPPED", f"port {PORTS['sieve']} closed")

    # HTTP: headers of every response, bodies of the unauthenticated pages
    autod = ('<?xml version="1.0"?><Autodiscover xmlns="http://schemas.microsoft.com/exchange/autodiscover/'
             'outlook/requestschema/2006"><Request><EMailAddress>brand-check@' + domain + '</EMailAddress>'
             '<AcceptableResponseSchema>http://schemas.microsoft.com/exchange/autodiscover/outlook/'
             'responseschema/2006a</AcceptableResponseSchema></Request></Autodiscover>').encode()
    pages = [
        ("GET", "/", None), ("GET", "/login", None), ("GET", "/jmap/session", None),
        ("GET", "/.well-known/jmap", None), ("GET", "/.well-known/caldav", None),
        ("GET", f"/.well-known/autoconfig/mail/config-v1.1.xml?emailaddress=brand-check@{domain}", None),
        ("GET", f"/mail/config-v1.1.xml?emailaddress=brand-check@{domain}", None),
        ("POST", "/autodiscover/autodiscover.xml", autod), ("GET", "/no-such-page-brand-check", None),
        ("GET", "/webmail/", None), ("GET", "/admin/", None), ("GET", "/account/", None),
        ("OPTIONS", "/dav/", None), ("GET", "/dav/", None),
    ]
    for method, path, body in pages:
        try:
            st, h, data = http(method, path, body, {"Content-Type": "text/xml"} if body else None)
        except OSError as e:
            record("live", f"http {method} {path}", "FAIL", f"error {e}")
            continue
        ctype = h.get("content-type", "")
        text = f"HTTP {st}\n" + headers_text(h)
        if not path.startswith(("/webmail/", "/admin/", "/account/")) and any(
                t in ctype for t in ("json", "xml", "html", "text")):
            text += "\n\n" + data.decode("utf-8", errors="replace")   # app bundles: covered by "bundles"
        n, _ = scan_text("live", f"http {method} {path}", text)
        n += scan_hosts("live", f"http {method} {path} headers", headers_text(h))   # e.g. X-Powered-By
        record("live", f"http {method} {path}", "FAIL" if n else "PASS", f"HTTP {st}")

    # Authenticated part: one attempt only (the server bans an address after repeated failures)
    user, pw = env.get("ANITA_EMAIL"), env.get("ANITA_PASSWORD")
    other = env.get("RAHUL_EMAIL")
    if not (user and pw and other):
        record("live", "authenticated", "SKIPPED", "run/credentials.env lacks ANITA_*/RAHUL_EMAIL")
        return
    auth = "Basic " + base64.b64encode(f"{user}:{pw}".encode()).decode()
    st, h, data = http("GET", "/jmap/session", auth=auth)
    if st != 200:
        record("live", "authenticated", "SKIPPED",
               f"credentials of run/credentials.env rejected (HTTP {st}): DSN, .ics, .vcf and the "
               "authenticated JMAP session were NOT checked")
        return
    live_text("jmap-session (authenticated)", data.decode("utf-8", errors="replace"))
    session = json.loads(data)
    check_dsn(user, pw, other, domain)
    check_dav_exports(session, auth)


def check_dsn(user, pw, other, domain):
    """Ask for success/failure DSNs on a local delivery and read the report back over IMAP."""
    if not port_open(PORTS["submission"]) or not port_open(PORTS["imap"]):
        record("live", "dsn", "SKIPPED", "submission or IMAP port closed")
        return
    tag = "brand-check-" + uuid.uuid4().hex[:10]
    try:
        raw = tls_ctx().wrap_socket(socket.create_connection((HOST, PORTS["submission"]), timeout=10))
        s = Lines(raw)
        s.smtp_reply()
        s.send("EHLO brand-check.example\r\n")
        s.smtp_reply()
        s.send("AUTH PLAIN " + base64.b64encode(f"\0{user}\0{pw}".encode()).decode() + "\r\n")
        rep = s.smtp_reply()
        if not rep.startswith("235"):
            record("live", "dsn", "SKIPPED", "submission AUTH refused")
            raw.close()
            return
        s.send(f"MAIL FROM:<{user}> RET=HDRS ENVID={tag}\r\n")
        s.smtp_reply()
        s.send(f"RCPT TO:<{other}> NOTIFY=SUCCESS,FAILURE\r\n")
        s.smtp_reply()
        s.send(f"RCPT TO:<no-such-user-{tag}@{domain}> NOTIFY=SUCCESS,FAILURE\r\n")
        live_text("submission-unknown-recipient-reply", s.smtp_reply())
        s.send("DATA\r\n")
        s.smtp_reply()
        s.send(f"From: <{user}>\r\nTo: <{other}>\r\nSubject: {tag}\r\nMessage-ID: <{tag}@{domain}>\r\n"
               f"Date: {time.strftime('%a, %d %b %Y %H:%M:%S +0000', time.gmtime())}\r\n\r\n"
               "XploreSuite brand check (delivery status notification).\r\n.\r\n")
        s.smtp_reply()
        s.send("QUIT\r\n")
        raw.close()
    except OSError as e:
        record("live", "dsn", "FAIL", f"submission error {e}")
        return
    found = None
    deadline = time.time() + 45
    while time.time() < deadline and not found:
        time.sleep(3)
        try:
            m = imaplib.IMAP4_SSL(HOST, PORTS["imap"], ssl_context=tls_ctx())
            m.login(user, pw)
            m.select("INBOX", readonly=True)
            typ, ids = m.search(None, "TEXT", tag)
            for i in (ids[0].split() if ids and ids[0] else []):
                typ, msg = m.fetch(i, "(BODY.PEEK[])")
                body = msg[0][1].decode("utf-8", errors="replace")
                if "delivery-status" in body.lower():
                    found = body
                    break
            m.logout()
        except (OSError, imaplib.IMAP4.error) as e:
            record("live", "dsn", "FAIL", f"IMAP error {e}")
            return
    if not found:
        record("live", "dsn", "FAIL", "no DSN arrived within 45 s")
        return
    n, _ = scan_text("live", "dsn message", found)
    record("live", "dsn message", "FAIL" if n else "PASS", "delivery status notification read over IMAP")


def check_dav_exports(session, auth):
    """Create (once, reused afterwards) a JMAP event and contact, then GET them over CalDAV/CardDAV:
    the server writes the PRODID of both exports."""
    api = session.get("apiUrl", "/jmap/")
    api = re.sub(r"^https?://[^/]+", "", api)
    acct = session.get("primaryAccounts", {})

    def jmap(calls, using):
        st, _h, data = http("POST", api, json.dumps({"using": using, "methodCalls": calls}).encode(),
                            {"Content-Type": "application/json"}, auth)
        return json.loads(data)["methodResponses"] if st == 200 else []

    def dav_items(kind):
        user = session.get("username", "")
        st, _h, data = http("PROPFIND", f"/dav/{kind}/{urllib.request.quote(user)}/", b"", {"Depth": "1"}, auth)
        cols = sorted(set(re.findall(r"<[A-Za-z]*:?href>([^<]+)</", data.decode("utf-8", "replace"))))
        items = []
        for col in cols:
            if col.rstrip("/").endswith(urllib.request.quote(user)) or col.rstrip("/").endswith(user):
                continue
            st, _h, data = http("PROPFIND", col, b"", {"Depth": "1"}, auth)
            items += [h for h in re.findall(r"<[A-Za-z]*:?href>([^<]+)</", data.decode("utf-8", "replace"))
                      if not h.endswith("/")]            # items (any name; collections end in /)
        return items

    for kind, cap, ext, uid, create in (
        ("cal", "urn:ietf:params:jmap:calendars", "ics", "xs-brand-check-event",
         lambda a, c: ["CalendarEvent/set", {"accountId": a, "create": {"e": {
             "calendarIds": {c: True}, "uid": "xs-brand-check-event", "title": "Brand check",
             "start": "2026-12-04T10:00:00", "timeZone": "Etc/UTC", "duration": "PT1H"}}}, "c"]),
        ("card", "urn:ietf:params:jmap:contacts", "vcf", "xs-brand-check-card",
         lambda a, c: ["ContactCard/set", {"accountId": a, "create": {"k": {
             "addressBookIds": {c: True}, "uid": "xs-brand-check-card", "name": {"full": "Brand Check"}}}}, "c"]),
    ):
        a = acct.get(cap)
        if not a:
            record("live", f"{ext} export", "SKIPPED", f"session has no {cap} account")
            continue
        get = "Calendar/get" if kind == "cal" else "AddressBook/get"
        qry = ("CalendarEvent/query" if kind == "cal" else "ContactCard/query")
        res = jmap([[get, {"accountId": a, "properties": ["id"]}, "g"],
                    [qry, {"accountId": a, "filter": {"uid": uid}}, "q"]],
                   ["urn:ietf:params:jmap:core", cap])
        cols = res[0][1].get("list", []) if res else []
        if not cols:
            record("live", f"{ext} export", "SKIPPED", "no calendar/address book")
            continue
        if not (len(res) > 1 and res[1][0] != "error" and res[1][1].get("ids")):
            jmap([create(a, cols[0]["id"])], ["urn:ietf:params:jmap:core", cap])
        body = None
        for href in dav_items(kind):
            st, _h, data = http("GET", href, auth=auth)
            text = data.decode("utf-8", errors="replace")
            if st == 200 and f"UID:{uid}" in text:
                body = text
                break
        if body is None:
            record("live", f"{ext} export", "FAIL", f"could not read the {uid} item back over DAV")
            continue
        prodid = next((ln for ln in body.splitlines() if ln.startswith("PRODID")), "PRODID missing")
        n, _ = scan_text("live", f"{ext} export", body)
        record("live", f"{ext} export", "FAIL" if n else "PASS", prodid[:80])


# ---------------------------------------------------------------------------------------------
def check_office_hook():
    hook = os.path.join(ROOT, "tests", "brand_check_office.py")
    if not os.path.exists(hook):
        record("office", "saved-document metadata", "SKIPPED", "hook tests/brand_check_office.py not provided yet")
        return
    import importlib.util
    spec = importlib.util.spec_from_file_location("brand_check_office", hook)
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    # contract: mod.check(scan_text, record, ROOT) -> None (records its own results)
    mod.check(scan_text, record, ROOT)


# ---------------------------------------------------------------------------------------------
def main(argv):
    only = None
    bundle_dir = os.path.join(ROOT, "build", "web")
    i = 0
    while i < len(argv):
        if argv[i] == "--only":
            only = set(argv[i + 1].split(","))
            i += 2
        elif argv[i] == "--bundle-dir":
            bundle_dir = os.path.abspath(argv[i + 1])
            i += 2
        else:
            print(__doc__)
            return 2
    sections = [("locales", check_locales), ("config", lambda: (check_config(), check_ui_sources())), ("bundles", lambda: check_bundles(bundle_dir)),
                ("live", check_live), ("office", check_office_hook)]
    for name, fn in sections:
        if only and name not in only:
            continue
        print(f"== {name}", flush=True)
        fn()
    if FINDINGS:
        print(f"\nFindings ({len(FINDINGS)}; first {min(len(FINDINGS), MAX_SHOW)} shown, "
              "XS_BRAND_MAX_SHOW=n for more):")
        by = {}
        for sec, where, snip in FINDINGS:
            by.setdefault(sec, []).append((where, snip))
        shown = 0
        for sec, items in by.items():
            for where, snip in items:
                if shown >= MAX_SHOW:
                    break
                print(f"  [{sec}] {where}\n      {snip}")
                shown += 1
        # a compact per-member summary for the bundles
        counts = {}
        for sec, where, _ in FINDINGS:
            if sec == "bundles":
                counts[where] = counts.get(where, 0) + 1
        if counts:
            print("\nBundle findings per member:")
            for where, n in sorted(counts.items(), key=lambda kv: -kv[1])[:60]:
                print(f"  {n:6}  {where}")
    passed = sum(1 for r in RESULTS if r[2] == "PASS")
    failed = sum(1 for r in RESULTS if r[2] == "FAIL")
    skipped = sum(1 for r in RESULTS if r[2] == "SKIPPED")
    print(f"\nbrand-check: passed={passed} failed={failed} skipped={skipped}")
    for r in RESULTS:
        if r[2] == "SKIPPED":
            print(f"  SKIPPED {r[0]}/{r[1]}: {r[3]}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
