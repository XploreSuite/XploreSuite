"""XploreSuite protocol end-to-end tests (Stalwart server).

Brings up a throwaway Stalwart instance from the fixed binary path, provisions
it through the JMAP management API and checks SMTP submission, delivery, IMAP,
JMAP mail, CalDAV, CardDAV, JMAP FileNode and the OAuth authorization-code +
PKCE flow for the `xploresuite-web` client.

Python 3 standard library only. Run through tests/e2e/run.sh (python3 -I).
All traffic goes to 127.0.0.1. Secrets are written to the run directory's
credentials.env (mode 600) and never printed.
"""

import base64
import hashlib
import http.client
import imaplib
import json
import os
import re
import secrets
import signal
import smtplib
import socket
import ssl
import subprocess
import sys
import threading
import time
import traceback
import urllib.parse
import uuid
import xml.etree.ElementTree as ET

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ops_push_tests  # noqa: E402

HOST = "127.0.0.1"
DOMAIN = "e2e.xploresuite.test"
HOSTNAME = "mail.e2e.xploresuite.test"
OAUTH_CLIENT_ID = "xploresuite-web"
OAUTH_SCOPES = (
    "openid offline_access urn:ietf:params:oauth:scope:mail "
    "urn:ietf:params:oauth:scope:contacts urn:ietf:params:oauth:scope:calendars "
    "urn:ietf:params:oauth:scope:files"
)
USING_ADMIN = ["urn:ietf:params:jmap:core", "urn:xploresuite:jmap"]
# alias: remove after XploreSuite 0.2.0 -- the server's capability under its name before the rename
LEGACY_USING_ADMIN = ["urn:ietf:params:jmap:core", "urn:stalwart:jmap"]


class TestFailure(Exception):
    pass


class Skip(Exception):
    pass


class Interrupted(BaseException):
    pass


def check(cond, msg):
    if not cond:
        raise TestFailure(msg)


def log(msg):
    print(msg, flush=True)


# --------------------------------------------------------------------------
# Configuration


class Config:
    def __init__(self):
        self.root = os.environ.get("XS_E2E_ROOT") or os.path.dirname(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
        self.bin = os.environ.get("XS_TEST_BIN") or os.path.join(self.root, "bin", "xploresuite")
        base = int(os.environ.get("XS_E2E_PORT_BASE", "31400"))
        if not 1024 < base <= 65525:
            raise SystemExit("XS_E2E_PORT_BASE must be between 1025 and 65525")
        self.ports = {
            "http": base,
            "submissions": base + 1,  # SMTP submission, implicit TLS
            "submission": base + 2,  # SMTP submission, STARTTLS
            "imaps": base + 3,  # IMAP, implicit TLS
            "smtp": base + 4,  # SMTP (MX), plain
            "pushmock": base + 8,  # mock Web Push service (ops_push_tests.py)
            "proxy": base + 9,  # OutboundSink: dead-end HTTP proxy (TCP) + DNS (UDP)
        }
        stamp = time.strftime("%Y%m%d-%H%M%S")
        self.run_dir = os.path.join(self.root, "run", "test", stamp)
        n = 1
        while os.path.exists(self.run_dir):
            n += 1
            self.run_dir = os.path.join(self.root, "run", "test", "%s-%d" % (stamp, n))
        self.data_dir = os.path.join(self.run_dir, "data") + "/"
        self.log_dir = os.path.join(self.run_dir, "logs") + "/"
        self.tmp_dir = os.path.join(self.run_dir, "tmp") + "/"
        self.config_file = os.path.join(self.run_dir, "config.json")
        self.server_out = os.path.join(self.run_dir, "server.out")
        self.creds_file = os.path.join(self.run_dir, "credentials.env")
        self.base_url = "http://%s:%d" % (HOST, self.ports["http"])
        self.redirect_uri = self.base_url + "/webmail/oauth/callback"


# --------------------------------------------------------------------------
# HTTP helpers (127.0.0.1 only)


def basic(user, password):
    return "Basic " + base64.b64encode(("%s:%s" % (user, password)).encode()).decode()


def local_path(url_or_path, cfg):
    """Turn a server URL into a path on our 127.0.0.1 listener (never follow other hosts)."""
    if url_or_path.startswith("/"):
        return url_or_path
    u = urllib.parse.urlsplit(url_or_path)
    if u.hostname not in ("127.0.0.1", "localhost") or (u.port or 80) != cfg.ports["http"]:
        raise TestFailure("server pointed at a non-local URL: %s" % url_or_path)
    return u.path + ("?" + u.query if u.query else "")


def http_req(cfg, method, path, body=None, headers=None, timeout=30):
    conn = http.client.HTTPConnection(HOST, cfg.ports["http"], timeout=timeout)
    try:
        if isinstance(body, str):
            body = body.encode()
        conn.request(method, local_path(path, cfg), body=body, headers=headers or {})
        r = conn.getresponse()
        data = r.read()
        return r.status, {k.lower(): v for k, v in r.getheaders()}, data
    finally:
        conn.close()


def jmap(cfg, auth, using, calls, path="/jmap/"):
    st, _, data = http_req(
        cfg, "POST", path,
        json.dumps({"using": using, "methodCalls": calls}),
        {"Content-Type": "application/json", "Authorization": auth},
    )
    if st != 200:
        raise TestFailure("JMAP HTTP %d: %s" % (st, data[:300].decode(errors="replace")))
    resp = json.loads(data)
    for name, args, tag in resp["methodResponses"]:
        if name == "error":
            raise TestFailure("JMAP method error (%s): %s" % (tag, json.dumps(args)[:400]))
    return resp["methodResponses"]


def set_ok(resp):
    """Raise on any notCreated / notUpdated / notDestroyed in a /set response."""
    for name, args, tag in resp:
        for k in ("notCreated", "notUpdated", "notDestroyed"):
            if args.get(k):
                raise TestFailure("%s %s: %s" % (name, k, json.dumps(args[k])[:600]))


# --------------------------------------------------------------------------
# Server process


class Server:
    def __init__(self, cfg):
        self.cfg = cfg
        self.proc = None
        self.out = None

    def start(self, extra_env, wait_port):
        env = {
            "PATH": "/usr/bin:/bin:/usr/sbin:/sbin",
            "HOME": self.cfg.run_dir,
            "TMPDIR": self.cfg.tmp_dir,
            "STALWART_HOSTNAME": HOSTNAME,
            "STALWART_PUBLIC_URL": self.cfg.base_url,
            "STALWART_RECOVERY_MODE_BIND": HOST,
            "STALWART_RECOVERY_MODE_PORT": str(self.cfg.ports["http"]),
            # Outbound HTTP(S) fetches that honour proxy settings (web UI bundle,
            # ASN lists, spam rules) go to the local sink, which records and
            # refuses them, instead of the internet.
            "HTTP_PROXY": "http://%s:%d" % (HOST, self.cfg.ports["proxy"]),
            "HTTPS_PROXY": "http://%s:%d" % (HOST, self.cfg.ports["proxy"]),
            "ALL_PROXY": "http://%s:%d" % (HOST, self.cfg.ports["proxy"]),
            "http_proxy": "http://%s:%d" % (HOST, self.cfg.ports["proxy"]),
            "https_proxy": "http://%s:%d" % (HOST, self.cfg.ports["proxy"]),
            "all_proxy": "http://%s:%d" % (HOST, self.cfg.ports["proxy"]),
            "NO_PROXY": "127.0.0.1,localhost",
            "no_proxy": "127.0.0.1,localhost",
        }
        env.update(extra_env)
        self.out = open(self.cfg.server_out, "ab")
        self.out.write(("\n===== start %s (%s) =====\n" % (
            time.strftime("%H:%M:%S"),
            ",".join(sorted(k for k in extra_env if k != "STALWART_RECOVERY_ADMIN")) or "normal",
        )).encode())
        self.out.flush()
        self.proc = subprocess.Popen(
            [self.cfg.bin, "--config", self.cfg.config_file],
            cwd=self.cfg.run_dir, env=env,
            stdin=subprocess.DEVNULL, stdout=self.out, stderr=subprocess.STDOUT,
            start_new_session=True,
        )
        deadline = time.time() + 120
        while time.time() < deadline:
            if self.proc.poll() is not None:
                raise TestFailure("server exited during startup (code %s), see %s" % (
                    self.proc.returncode, self.cfg.server_out))
            try:
                socket.create_connection((HOST, wait_port), timeout=1).close()
                return
            except OSError:
                time.sleep(0.25)
        raise TestFailure("server did not open port %d within 120s" % wait_port)

    def stop(self):
        if self.proc is None:
            return
        if self.proc.poll() is None:
            try:
                self.proc.send_signal(signal.SIGTERM)
                self.proc.wait(timeout=30)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=10)
        self.proc = None
        if self.out:
            self.out.close()
            self.out = None

    def wait_port_closed(self, port, seconds=15):
        deadline = time.time() + seconds
        while time.time() < deadline:
            try:
                socket.create_connection((HOST, port), timeout=0.5).close()
                time.sleep(0.25)
            except OSError:
                return


class OutboundSink:
    """127.0.0.1 dead end for the server's outbound traffic.

    TCP: an HTTP proxy that records each request target (CONNECT host:port or
    absolute URL) and answers 403. UDP: a DNS server that records each query
    name and answers REFUSED. Nothing is forwarded anywhere.
    """

    def __init__(self, port):
        self.port = port
        self.http = {}  # target -> attempts
        self.dns = {}  # query -> attempts
        self.lock = threading.Lock()
        self.tcp = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        self.tcp.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        self.tcp.bind((HOST, port))
        self.tcp.listen(16)
        self.udp = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        self.udp.bind((HOST, port))
        for target in (self._tcp_loop, self._udp_loop):
            threading.Thread(target=target, daemon=True).start()

    def _record(self, bucket, item):
        with self.lock:
            bucket[item] = bucket.get(item, 0) + 1

    @staticmethod
    def summary(bucket):
        return "; ".join("%s (x%d)" % kv for kv in bucket.items()) or "none"

    def _tcp_loop(self):
        while True:
            try:
                conn, _ = self.tcp.accept()
            except OSError:
                return
            try:
                conn.settimeout(5)
                head = b""
                while b"\r\n" not in head and len(head) < 8192:
                    chunk = conn.recv(4096)
                    if not chunk:
                        break
                    head += chunk
                parts = head.split(b"\r\n", 1)[0].decode(errors="replace").split()
                if len(parts) >= 2:
                    self._record(self.http, "%s %s" % (parts[0], parts[1]))
                conn.sendall(b"HTTP/1.1 403 Forbidden\r\nContent-Length: 0\r\nConnection: close\r\n\r\n")
            except OSError:
                pass
            finally:
                conn.close()

    def _udp_loop(self):
        while True:
            try:
                data, addr = self.udp.recvfrom(4096)
            except OSError:
                return
            if len(data) < 12:
                continue
            labels, i = [], 12
            while i < len(data) and data[i]:
                n = data[i]
                labels.append(data[i + 1:i + 1 + n].decode(errors="replace"))
                i += 1 + n
            qtype = int.from_bytes(data[i + 1:i + 3], "big") if i + 3 <= len(data) else 0
            self._record(self.dns, "%s (type %d)" % (".".join(labels), qtype))
            # Same ID and question, QR=1, RCODE=5 (REFUSED).
            flags = (0x8000 | (data[2] & 0x01) << 8 | 0x0005).to_bytes(2, "big")
            try:
                self.udp.sendto(data[:2] + flags + data[4:6] + b"\0\0\0\0\0\0" + data[12:i + 5], addr)
            except OSError:
                pass

    def close(self):
        self.tcp.close()
        self.udp.close()


def port_free(port):
    """True if nothing listens on 127.0.0.1:port (TIME_WAIT leftovers are fine)."""
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        s.bind((HOST, port))
        return True
    except OSError:
        return False
    finally:
        s.close()


# --------------------------------------------------------------------------
# Provisioning


def new_secret():
    return secrets.token_urlsafe(18)


def write_creds(cfg, creds):
    fd = os.open(cfg.creds_file, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(fd, "w") as f:
        f.write("# XploreSuite e2e run credentials (generated, throwaway)\n")
        for k, v in creds.items():
            f.write("%s='%s'\n" % (k, v))
    os.chmod(cfg.creds_file, 0o600)


def provision(cfg, server, creds):
    p = cfg.ports
    # Phase 1: bootstrap mode (no config file yet). Pin the recovery admin so no
    # temporary password is printed, then complete the setup wizard via JMAP.
    rec = basic("admin", creds["RECOVERY_ADMIN_PASSWORD"])
    rec_env = {"STALWART_RECOVERY_ADMIN": "admin:" + creds["RECOVERY_ADMIN_PASSWORD"]}
    server.start(rec_env, p["http"])
    r = jmap(cfg, rec, USING_ADMIN, [["x:Bootstrap/get", {}, "g"]])
    boot_id = r[0][1]["list"][0]["id"]
    r = jmap(cfg, rec, USING_ADMIN, [["x:Bootstrap/set", {"update": {boot_id: {
        "dataStore": {"@type": "RocksDb", "path": cfg.data_dir},
        "tracer": {"@type": "Log", "path": cfg.log_dir, "prefix": "stalwart.log",
                   "ansi": False, "enable": True, "level": "info"},
        "defaultHostname": HOSTNAME,
        "defaultDomain": DOMAIN,
        "requestTlsCertificate": False,
        "generateDkimKeys": False,
    }}}, "s"]])
    set_ok(r)
    admin = r[0][1]["updated"][boot_id] or {}
    check(admin.get("username") and admin.get("secret"), "bootstrap returned no admin account")
    creds["ADMIN_EMAIL"] = admin["username"]
    creds["ADMIN_PASSWORD"] = admin["secret"]
    write_creds(cfg, creds)
    server.stop()
    server.wait_port_closed(p["http"])
    check(os.path.exists(cfg.config_file), "bootstrap did not write %s" % cfg.config_file)

    # Phase 2: recovery mode (only the HTTP recovery listener, which binds to
    # 127.0.0.1). Default listeners are only created on the first normal start
    # when none exist, so define ours here: everything on 127.0.0.1 high ports.
    server.start(dict(rec_env, STALWART_RECOVERY_MODE="1"), p["http"])

    def listener(name, proto, port, implicit_tls, use_tls=True):
        return {"name": name, "protocol": proto, "bind": {"%s:%d" % (HOST, port): True},
                "useTls": use_tls, "implicitTls": implicit_tls,
                # Rebinding right after a previous run must not fail on TIME_WAIT.
                "socketReuseAddress": True}

    r = jmap(cfg, rec, USING_ADMIN, [
        ["x:NetworkListener/set", {"create": {
            "http": listener("http", "http", p["http"], False, use_tls=False),
            "submissions": listener("submissions", "smtp", p["submissions"], True),
            "submission": listener("submission", "smtp", p["submission"], False),
            "imaps": listener("imaps", "imap", p["imaps"], True),
            "smtp": listener("smtp", "smtp", p["smtp"], False),
        }}, "l"],
        # DNS lookups go to a closed port on 127.0.0.1 (no external resolver).
        ["x:DnsResolver/set", {"update": {"singleton": {
            "@type": "Custom",
            "servers": {"0": {"protocol": "udp", "address": HOST, "port": p["proxy"]}},
            "attempts": 1, "timeout": 1000,
        }}}, "d"],
        # No ASN / GeoIP list downloads, no spam-rule downloads. ("Disabled" is
        # the stored default, so writing it here leaves no object behind and the
        # first normal start would insert the GitHub-backed defaults; an empty
        # Resource persists and fetches nothing.)
        ["x:Asn/set", {"update": {"singleton": {"@type": "Resource", "asnUrls": {}, "geoUrls": {}}}}, "a"],
        ["x:SpamSettings/set", {"update": {"singleton": {"spamFilterRulesUrl": None}}}, "sp"],
    ])
    set_ok(r)
    # The web bundles are embedded in the binary and registered by the server itself
    # (xploresuite_web.rs): nothing is fetched, so they stay enabled (t_web_bundles).
    server.stop()
    server.wait_port_closed(p["http"])

    # Phase 3: normal mode. Users and the OAuth client via the admin account.
    # Test-only hook: lets PushSubscription URLs point at the 127.0.0.1 mock push
    # service (loopback only; private and public plain-http URLs stay refused).
    server.start(ops_push_tests.PUSH_TEST_ENV, p["http"])
    for port in (p["submissions"], p["submission"], p["imaps"]):
        deadline = time.time() + 30
        while True:
            try:
                socket.create_connection((HOST, port), timeout=1).close()
                break
            except OSError:
                if time.time() > deadline:
                    raise TestFailure("listener on port %d did not come up" % port)
                time.sleep(0.25)
    adm = basic(creds["ADMIN_EMAIL"], creds["ADMIN_PASSWORD"])
    r = jmap(cfg, adm, USING_ADMIN, [["x:Domain/query", {"filter": {}}, "q"],
                                     ["x:Domain/get", {"#ids": {"resultOf": "q", "name": "x:Domain/query",
                                                                "path": "/ids"}, "properties": ["name"]}, "g"]])
    dom = [d["id"] for d in r[1][1]["list"] if d.get("name") == DOMAIN]
    check(dom, "default domain %s not found" % DOMAIN)
    domain_id = dom[0]

    def user(name):
        return {"@type": "User", "name": name, "domainId": domain_id, "description": "e2e " + name,
                "credentials": {"0": {"@type": "Password", "secret": creds[name.upper() + "_PASSWORD"]}},
                "roles": {"@type": "User"}}

    r = jmap(cfg, adm, USING_ADMIN, [
        ["x:Account/set", {"create": {"alice": user("alice"), "bob": user("bob")}}, "u"],
        ["x:OAuthClient/set", {"create": {"bw": {
            "clientId": OAUTH_CLIENT_ID, "description": "XploreSuite web (e2e)",
            "redirectUris": {cfg.redirect_uri: True, cfg.base_url + "/webmail/": True},
            "scopes": {"mail": True, "contacts": True, "calendars": True, "files": True},
        }}}, "o"],
    ])
    set_ok(r)


# --------------------------------------------------------------------------
# Tests


class Ctx:
    def __init__(self, cfg, creds):
        self.cfg = cfg
        self.creds = creds
        self.alice = "alice@" + DOMAIN
        self.bob = "bob@" + DOMAIN
        self.subject = "e2e %s" % uuid.uuid4().hex[:12]
        self.body_marker = "marker-%s" % uuid.uuid4().hex
        self.sent = []
        self.delivered = False

    def auth(self, who):
        return basic(getattr(self, who), self.creds[who.upper() + "_PASSWORD"])


def tls_ctx():
    c = ssl.create_default_context()
    c.check_hostname = False
    c.verify_mode = ssl.CERT_NONE  # server uses its built-in self-signed certificate
    return c


def message(ctx, extra=""):
    return (
        "From: Alice <%s>\r\nTo: Bob <%s>\r\nSubject: %s%s\r\nMessage-ID: <%s@%s>\r\n"
        "Date: %s\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n"
        "Hello Bob,\r\n\r\n%s\r\n" % (
            ctx.alice, ctx.bob, ctx.subject, extra, uuid.uuid4().hex, DOMAIN,
            time.strftime("%a, %d %b %Y %H:%M:%S +0000", time.gmtime()), ctx.body_marker)
    )


def t_smtp_submission_plain(ctx):
    """AUTH PLAIN over implicit TLS (submissions), alice -> bob."""
    s = smtplib.SMTP_SSL(HOST, ctx.cfg.ports["submissions"], context=tls_ctx(), timeout=30)
    try:
        s.ehlo("e2e.client")
        check("PLAIN" in s.esmtp_features.get("auth", ""), "AUTH PLAIN not offered: %r" % s.esmtp_features.get("auth"))
        s.user, s.password = ctx.alice, ctx.creds["ALICE_PASSWORD"]
        code, resp = s.auth("PLAIN", s.auth_plain)
        check(code == 235, "AUTH PLAIN failed: %s %r" % (code, resp))
        refused = s.sendmail(ctx.alice, [ctx.bob], message(ctx).encode())
        check(not refused, "recipients refused: %r" % refused)
        ctx.sent.append(ctx.subject)
    finally:
        try:
            s.quit()
        except Exception:
            pass


def t_smtp_submission_starttls_login(ctx):
    """AUTH LOGIN after STARTTLS on the submission port; message to bob."""
    s = smtplib.SMTP(HOST, ctx.cfg.ports["submission"], timeout=30)
    try:
        s.ehlo("e2e.client")
        check(s.has_extn("starttls"), "STARTTLS not offered")
        s.starttls(context=tls_ctx())
        s.ehlo("e2e.client")
        check("LOGIN" in s.esmtp_features.get("auth", ""), "AUTH LOGIN not offered: %r" % s.esmtp_features.get("auth"))
        s.user, s.password = ctx.alice, ctx.creds["ALICE_PASSWORD"]
        code, resp = s.auth("LOGIN", s.auth_login)
        check(code == 235, "AUTH LOGIN failed: %s %r" % (code, resp))
        refused = s.sendmail(ctx.alice, [ctx.bob], message(ctx, " (starttls)").encode())
        check(not refused, "recipients refused: %r" % refused)
        ctx.sent.append(ctx.subject + " (starttls)")
    finally:
        try:
            s.quit()
        except Exception:
            pass


def jmap_session(ctx, auth):
    st, _, data = http_req(ctx.cfg, "GET", "/jmap/session", headers={"Authorization": auth})
    check(st == 200, "GET /jmap/session -> %d" % st)
    return json.loads(data)


def bob_find_subject(ctx, subject, auth=None):
    auth = auth or ctx.auth("bob")
    sess = jmap_session(ctx, auth)
    acct = sess["primaryAccounts"]["urn:ietf:params:jmap:mail"]
    r = jmap(ctx.cfg, auth, ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"], [
        ["Mailbox/query", {"accountId": acct, "filter": {"role": "inbox"}}, "m"],
    ])
    inbox = r[0][1]["ids"]
    check(inbox, "bob has no inbox")
    r = jmap(ctx.cfg, auth, ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"], [
        ["Email/query", {"accountId": acct, "filter": {"inMailbox": inbox[0], "subject": subject}}, "q"],
        ["Email/get", {"accountId": acct, "#ids": {"resultOf": "q", "name": "Email/query", "path": "/ids"},
                       "properties": ["subject", "from", "to", "preview", "mailboxIds"]}, "g"],
    ])
    return [e for e in r[1][1]["list"] if e.get("subject") == subject]


def t_delivery(ctx):
    """Every submitted message is delivered to bob's Inbox (polled via JMAP, up to 60s)."""
    if not ctx.sent:
        raise Skip("no message was submitted")
    deadline = time.time() + 60
    pending = list(ctx.sent)
    while pending:
        for subject in list(pending):
            found = bob_find_subject(ctx, subject)
            if found:
                check(found[0]["from"][0]["email"] == ctx.alice, "unexpected From: %r" % found[0]["from"])
                pending.remove(subject)
                if subject == ctx.subject:
                    ctx.delivered = True
        if pending and time.time() > deadline:
            raise TestFailure("not in bob's Inbox after 60s: %s" % ", ".join(pending))
        if pending:
            time.sleep(0.5)


def t_imap(ctx):
    """IMAP (implicit TLS): LOGIN, SELECT INBOX, SEARCH + FETCH the delivered message."""
    if not ctx.delivered:
        raise Skip("message was not delivered")
    m = imaplib.IMAP4_SSL(HOST, ctx.cfg.ports["imaps"], ssl_context=tls_ctx(), timeout=30)
    try:
        typ, _ = m.login(ctx.bob, ctx.creds["BOB_PASSWORD"])
        check(typ == "OK", "LOGIN failed")
        typ, data = m.select("INBOX")
        check(typ == "OK" and int(data[0]) >= 1, "SELECT INBOX: %s %r" % (typ, data))
        typ, data = m.search(None, "SUBJECT", '"%s"' % ctx.subject)
        ids = data[0].split()
        check(typ == "OK" and ids, "SEARCH found nothing for the subject")
        typ, data = m.fetch(ids[0], "(RFC822)")
        check(typ == "OK", "FETCH failed")
        raw = b"".join(p[1] for p in data if isinstance(p, tuple))
        check(ctx.subject.encode() in raw, "fetched message lacks the subject")
        check(ctx.body_marker.encode() in raw, "fetched message lacks the body marker")
    finally:
        try:
            m.logout()
        except Exception:
            pass


def t_jmap_mail(ctx):
    """JMAP session discovery (Basic auth), Email/query + Email/get finds the message."""
    sess = jmap_session(ctx, ctx.auth("bob"))
    for cap in ("urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:submission",
                "urn:ietf:params:jmap:calendars", "urn:ietf:params:jmap:contacts",
                "urn:ietf:params:jmap:filenode"):
        check(cap in sess["capabilities"], "session lacks capability %s" % cap)
    check(sess.get("username") == ctx.bob, "session username %r" % sess.get("username"))
    local_path(sess["apiUrl"], ctx.cfg)
    if not ctx.delivered:
        raise Skip("message was not delivered (session discovery passed)")
    found = bob_find_subject(ctx, ctx.subject)
    check(len(found) >= 1, "Email/query did not find the message")
    check(ctx.body_marker[:20] in found[0].get("preview", ""), "preview lacks the body marker")


def t_jmap_capability_renamed(ctx):
    """The session lists the server's capability as urn:xploresuite:jmap and, as an alias for one
    release, under its old name urn:stalwart:jmap with the same value; requests naming either
    are accepted, an unknown capability is still refused."""
    adm = basic(ctx.creds["ADMIN_EMAIL"], ctx.creds["ADMIN_PASSWORD"])
    sess = jmap_session(ctx, adm)
    new, old = USING_ADMIN[1], LEGACY_USING_ADMIN[1]
    primary = sess.get("primaryAccounts", {})
    check(new in primary, "primaryAccounts lacks %s: %r" % (new, sorted(primary)))
    check(primary.get(old) == primary[new], "primaryAccounts: %s %r != %s %r" % (old, primary.get(old), new, primary[new]))
    caps = sess["accounts"][primary[new]]["accountCapabilities"]
    check(new in caps, "accountCapabilities lacks %s" % new)
    check(caps.get(old) == caps[new], "accountCapabilities: the alias %s differs from %s" % (old, new))
    for name in (new, old):
        check(sess["capabilities"].get(name) == sess["capabilities"].get(new),
              "session capabilities: %s and %s differ" % (name, new))
    for using in (USING_ADMIN, LEGACY_USING_ADMIN):
        r = jmap(ctx.cfg, adm, using, [["x:Domain/query", {"filter": {}}, "q"]])
        check(r[0][0] == "x:Domain/query", "x:Domain/query with using %r -> %r" % (using, r[0][0]))
    st, _, data = http_req(
        ctx.cfg, "POST", "/jmap/",
        json.dumps({"using": ["urn:ietf:params:jmap:core", "urn:xploresuite:jmap:unknown"],
                    "methodCalls": [["x:Domain/query", {"filter": {}}, "q"]]}),
        {"Content-Type": "application/json", "Authorization": adm},
    )
    check(st != 200 or b"unknownCapability" in data, "an unknown capability was accepted (HTTP %d)" % st)


# ---- DAV helpers

NS = {"d": "DAV:", "c": "urn:ietf:params:xml:ns:caldav", "a": "urn:ietf:params:xml:ns:carddav"}


def dav(ctx, who, method, path, body=None, extra=None):
    h = {"Authorization": ctx.auth(who)}
    if body is not None:
        h["Content-Type"] = "application/xml; charset=utf-8"
    h.update(extra or {})
    return http_req(ctx.cfg, method, path, body, h)


def propfind(ctx, who, path, props, depth="0"):
    body = ('<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" '
            'xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="urn:ietf:params:xml:ns:carddav">'
            '<d:prop>%s</d:prop></d:propfind>' % props)
    st, h, data = dav(ctx, who, "PROPFIND", path, body, {"Depth": depth})
    return st, h, data


def follow_well_known(ctx, who, path):
    for _ in range(5):
        st, h, data = propfind(ctx, who, path, "<d:current-user-principal/>")
        if st in (301, 302, 307, 308):
            path = local_path(h["location"], ctx.cfg)
            continue
        return st, path, data
    raise TestFailure("too many redirects from well-known")


def discover_home(ctx, who, kind):
    """RFC 6764/4791/6352 discovery: well-known -> principal -> home set -> collection."""
    wk = "/.well-known/caldav" if kind == "cal" else "/.well-known/carddav"
    st, path, data = follow_well_known(ctx, who, wk)
    check(st == 207, "PROPFIND %s -> %d" % (wk, st))
    href = ET.fromstring(data).find(".//d:current-user-principal/d:href", NS)
    check(href is not None and href.text, "no current-user-principal")
    principal = local_path(href.text, ctx.cfg)
    home_prop = "<c:calendar-home-set/>" if kind == "cal" else "<a:addressbook-home-set/>"
    st, _, data = propfind(ctx, who, principal, home_prop)
    check(st == 207, "PROPFIND principal -> %d" % st)
    q = ".//c:calendar-home-set/d:href" if kind == "cal" else ".//a:addressbook-home-set/d:href"
    href = ET.fromstring(data).find(q, NS)
    check(href is not None and href.text, "no home set")
    home = local_path(href.text, ctx.cfg)
    st, _, data = propfind(ctx, who, home, "<d:resourcetype/><d:displayname/>", depth="1")
    check(st == 207, "PROPFIND home -> %d" % st)
    want = "{urn:ietf:params:xml:ns:caldav}calendar" if kind == "cal" else "{urn:ietf:params:xml:ns:carddav}addressbook"
    cols = []
    for resp in ET.fromstring(data).findall("d:response", NS):
        rt = resp.find(".//d:resourcetype", NS)
        if rt is not None and any(c.tag == want for c in rt):
            cols.append(local_path(resp.find("d:href", NS).text, ctx.cfg))
    check(cols, "no %s collection under %s" % ("calendar" if kind == "cal" else "address book", home))
    return cols[0]


def normalize_lines(text):
    out = []
    for line in text.replace("\r\n", "\n").split("\n"):
        if line.startswith(" ") and out:
            out[-1] += line[1:]
        elif line:
            out.append(line)
    return out


def t_caldav(ctx):
    """CalDAV: discover the default calendar, PUT a VEVENT, GET it back, compare."""
    col = discover_home(ctx, "alice", "cal")
    uid = "e2e-%s@%s" % (uuid.uuid4().hex, DOMAIN)
    summary = "E2E planning %s" % uuid.uuid4().hex[:8]
    ics = ("BEGIN:VCALENDAR\r\nVERSION:2.0\r\nPRODID:-//XploreSuite//e2e//EN\r\nBEGIN:VEVENT\r\n"
           "UID:%s\r\nDTSTAMP:20261203T040000Z\r\nDTSTART:20261204T053000Z\r\nDTEND:20261204T063000Z\r\n"
           "SUMMARY:%s\r\nDESCRIPTION:End-to-end CalDAV check\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n" % (uid, summary))
    href = col.rstrip("/") + "/" + uid.split("@")[0] + ".ics"
    st, h, data = http_req(ctx.cfg, "PUT", href, ics, {"Authorization": ctx.auth("alice"),
                                                       "Content-Type": "text/calendar; charset=utf-8",
                                                       "If-None-Match": "*"})
    check(st in (201, 204), "PUT event -> %d %s" % (st, data[:200]))
    st, h, data = dav(ctx, "alice", "GET", href)
    check(st == 200, "GET event -> %d" % st)
    check("text/calendar" in h.get("content-type", ""), "content-type %r" % h.get("content-type"))
    got = normalize_lines(data.decode())
    for line in ("UID:" + uid, "SUMMARY:" + summary, "DTSTART:20261204T053000Z", "DTEND:20261204T063000Z",
                 "DESCRIPTION:End-to-end CalDAV check"):
        check(line in got, "GET body lacks %r" % line)


def t_carddav(ctx):
    """CardDAV: discover the default address book, PUT a vCard, GET it back, compare."""
    col = discover_home(ctx, "alice", "card")
    uid = "e2e-%s" % uuid.uuid4().hex
    fn = "Rahul E2E %s" % uuid.uuid4().hex[:6]
    vcf = ("BEGIN:VCARD\r\nVERSION:4.0\r\nUID:%s\r\nFN:%s\r\nN:E2E;Rahul;;;\r\n"
           "EMAIL;TYPE=work:rahul.e2e@%s\r\nORG:XploreSuite\r\nEND:VCARD\r\n" % (uid, fn, DOMAIN))
    href = col.rstrip("/") + "/" + uid + ".vcf"
    st, h, data = http_req(ctx.cfg, "PUT", href, vcf, {"Authorization": ctx.auth("alice"),
                                                       "Content-Type": "text/vcard; charset=utf-8",
                                                       "If-None-Match": "*"})
    check(st in (201, 204), "PUT vCard -> %d %s" % (st, data[:200]))
    st, h, data = dav(ctx, "alice", "GET", href)
    check(st == 200, "GET vCard -> %d" % st)
    check("text/vcard" in h.get("content-type", ""), "content-type %r" % h.get("content-type"))
    got = normalize_lines(data.decode())
    for line in ("UID:" + uid, "FN:" + fn, "ORG:XploreSuite"):
        check(line in got, "GET body lacks %r" % line)
    check(any(l.startswith("EMAIL") and l.endswith(":rahul.e2e@" + DOMAIN) for l in got), "GET body lacks EMAIL")


def t_jmap_filenode(ctx):
    """JMAP FileNode: upload a blob, create a File node, download it, compare bytes."""
    auth = ctx.auth("alice")
    sess = jmap_session(ctx, auth)
    check("urn:ietf:params:jmap:filenode" in sess["capabilities"], "no filenode capability")
    acct = sess["primaryAccounts"].get("urn:ietf:params:jmap:filenode")
    check(acct, "no primary account for filenode")
    payload = os.urandom(4096) + ("e2e %s\n" % uuid.uuid4()).encode()
    up = sess["uploadUrl"].replace("{accountId}", acct)
    st, _, data = http_req(ctx.cfg, "POST", up, payload, {"Authorization": auth,
                                                          "Content-Type": "application/octet-stream"})
    check(st in (200, 201), "upload -> %d %s" % (st, data[:200]))
    blob = json.loads(data)
    check(blob.get("size") == len(payload), "upload size %r != %d" % (blob.get("size"), len(payload)))
    name = "e2e-%s.bin" % uuid.uuid4().hex[:8]
    using = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:filenode"]
    r = jmap(ctx.cfg, auth, using, [
        ["FileNode/set", {"accountId": acct, "create": {"f": {
            "@type": "File", "name": name, "parentId": None, "blobId": blob["blobId"],
            "mediaType": "application/octet-stream"}}}, "s"],
    ])
    set_ok(r)
    node_id = r[0][1]["created"]["f"]["id"]
    r = jmap(ctx.cfg, auth, using, [["FileNode/get", {"accountId": acct, "ids": [node_id],
                                                      "properties": ["name", "size", "blobId", "mediaType"]}, "g"]])
    lst = r[0][1]["list"]
    check(lst and lst[0]["name"] == name, "FileNode/get: %r" % lst)
    check(lst[0].get("size") == len(payload), "node size %r" % lst[0].get("size"))
    check(lst[0].get("mediaType") == "application/octet-stream", "node mediaType %r" % lst[0].get("mediaType"))
    down = (sess["downloadUrl"].replace("{accountId}", acct).replace("{blobId}", lst[0]["blobId"])
            .replace("{name}", name).replace("{type}", urllib.parse.quote("application/octet-stream", safe="")))
    st, _, data = http_req(ctx.cfg, "GET", down, headers={"Authorization": auth})
    check(st == 200, "download -> %d" % st)
    check(data == payload, "downloaded bytes differ (%d vs %d bytes)" % (len(data), len(payload)))


def t_oauth_pkce(ctx):
    """OAuth authorization code + PKCE (S256) for xploresuite-web, token used on /jmap/session."""
    cfg = ctx.cfg
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    state = secrets.token_hex(8)
    query = urllib.parse.urlencode({
        "response_type": "code", "client_id": OAUTH_CLIENT_ID, "redirect_uri": cfg.redirect_uri,
        "scope": OAUTH_SCOPES, "state": state, "code_challenge": challenge, "code_challenge_method": "S256",
    }, quote_via=urllib.parse.quote)
    body = json.dumps({"type": "authCode", "accountName": ctx.alice,
                       "accountSecret": ctx.creds["ALICE_PASSWORD"], "query": query, "consent": True})
    st, _, data = http_req(cfg, "POST", "/api/auth", body, {"Content-Type": "application/json",
                                                           "Origin": cfg.base_url})
    check(st == 200, "/api/auth -> %d %s" % (st, data[:200]))
    d = json.loads(data)
    check(d.get("type") == "redirect" or "location" in d, "/api/auth type %r" % d.get("type"))
    loc = urllib.parse.urlsplit(d["location"])
    check(loc.scheme + "://" + loc.netloc + loc.path == cfg.redirect_uri, "redirect to unexpected URI")
    qs = urllib.parse.parse_qs(loc.query)
    check(qs.get("state") == [state], "state mismatch")
    code = (qs.get("code") or [""])[0]
    check(code, "no authorization code in redirect")

    form = {"grant_type": "authorization_code", "client_id": OAUTH_CLIENT_ID, "code": code,
            "redirect_uri": cfg.redirect_uri}
    st, _, data = http_req(cfg, "POST", "/auth/token",
                           urllib.parse.urlencode(dict(form, code_verifier=verifier)),
                           {"Content-Type": "application/x-www-form-urlencoded"})
    check(st == 200, "/auth/token -> %d %s" % (st, data[:200]))
    tok = json.loads(data)
    check(tok.get("access_token"), "no access_token")
    check(str(tok.get("token_type", "")).lower() == "bearer", "token_type %r" % tok.get("token_type"))
    check(tok.get("refresh_token"), "no refresh_token despite offline_access")
    # Code replay must fail.
    st, _, _ = http_req(cfg, "POST", "/auth/token",
                        urllib.parse.urlencode(dict(form, code_verifier=verifier)),
                        {"Content-Type": "application/x-www-form-urlencoded"})
    check(st >= 400, "authorization code replay was accepted (%d)" % st)
    sess = jmap_session(ctx, "Bearer " + tok["access_token"])
    check(sess.get("username") == ctx.alice, "bearer session username %r" % sess.get("username"))
    check("urn:ietf:params:jmap:mail" in sess["capabilities"], "bearer session lacks mail")


def t_oauth_pkce_wrong_verifier(ctx):
    """PKCE: token exchange with the wrong code_verifier is rejected."""
    cfg = ctx.cfg
    verifier = secrets.token_urlsafe(48)
    challenge = base64.urlsafe_b64encode(hashlib.sha256(verifier.encode()).digest()).decode().rstrip("=")
    query = urllib.parse.urlencode({
        "response_type": "code", "client_id": OAUTH_CLIENT_ID, "redirect_uri": cfg.redirect_uri,
        "scope": OAUTH_SCOPES, "state": "x", "code_challenge": challenge, "code_challenge_method": "S256",
    }, quote_via=urllib.parse.quote)
    body = json.dumps({"type": "authCode", "accountName": ctx.alice,
                       "accountSecret": ctx.creds["ALICE_PASSWORD"], "query": query, "consent": True})
    st, _, data = http_req(cfg, "POST", "/api/auth", body, {"Content-Type": "application/json",
                                                           "Origin": cfg.base_url})
    check(st == 200, "/api/auth -> %d" % st)
    code = urllib.parse.parse_qs(urllib.parse.urlsplit(json.loads(data)["location"]).query)["code"][0]
    st, _, data = http_req(cfg, "POST", "/auth/token", urllib.parse.urlencode({
        "grant_type": "authorization_code", "client_id": OAUTH_CLIENT_ID, "code": code,
        "redirect_uri": cfg.redirect_uri, "code_verifier": secrets.token_urlsafe(48)}),
        {"Content-Type": "application/x-www-form-urlencoded"})
    check(st >= 400 and b"access_token" not in data, "wrong PKCE verifier accepted (%d)" % st)


def t_neg_imap(ctx):
    """IMAP LOGIN with a wrong password is rejected."""
    m = imaplib.IMAP4_SSL(HOST, ctx.cfg.ports["imaps"], ssl_context=tls_ctx(), timeout=30)
    try:
        try:
            m.login(ctx.bob, "wrong-" + secrets.token_hex(6))
        except imaplib.IMAP4.error:
            return
        raise TestFailure("IMAP accepted a wrong password")
    finally:
        try:
            m.logout()
        except Exception:
            pass


def t_neg_smtp(ctx):
    """SMTP AUTH with a wrong password is rejected."""
    s = smtplib.SMTP_SSL(HOST, ctx.cfg.ports["submissions"], context=tls_ctx(), timeout=30)
    try:
        s.ehlo("e2e.client")
        try:
            s.login(ctx.alice, "wrong-" + secrets.token_hex(6))
        except smtplib.SMTPAuthenticationError:
            return
        raise TestFailure("SMTP accepted a wrong password")
    finally:
        try:
            s.quit()
        except Exception:
            pass


def t_neg_jmap(ctx):
    """JMAP session with a wrong password is rejected (401)."""
    st, _, _ = http_req(ctx.cfg, "GET", "/jmap/session",
                        headers={"Authorization": basic(ctx.bob, "wrong-" + secrets.token_hex(6))})
    check(st == 401, "expected 401, got %d" % st)


def t_sockets_local_only(ctx):
    """Snapshot (lsof) of the server's sockets: every endpoint is 127.0.0.1."""
    pid = ctx.server.proc.pid if ctx.server.proc else None
    if not pid:
        raise Skip("server not running")
    try:
        # /usr/sbin/lsof on macOS, /usr/bin/lsof on Debian/Ubuntu (the build server)
        lsof = next((p for p in ("/usr/sbin/lsof", "/usr/bin/lsof") if os.path.exists(p)), "/usr/sbin/lsof")
        out = subprocess.run([lsof, "-nP", "-a", "-p", str(pid), "-i"],
                             capture_output=True, text=True, timeout=30).stdout
    except (OSError, subprocess.TimeoutExpired) as e:
        raise Skip("lsof unavailable: %s" % e)
    lines = [l for l in out.splitlines()[1:] if l.strip()]
    check(lines, "lsof listed no sockets for pid %d" % pid)
    foreign = []
    for l in lines:
        name = l.split(None, 8)[-1]
        endpoints = re.findall(r"(\[[0-9a-fA-F:.]+\]|[0-9.]+|\*):(\d+|\*)", name)
        if any(host not in ("127.0.0.1", "[::1]") for host, _ in endpoints):
            foreign.append(name)
    check(not foreign, "non-loopback sockets: %s" % "; ".join(foreign))


def t_web_bundles(ctx):
    """The web app, admin console and office editor are served from the binary itself."""
    cfg = ctx.cfg
    served, missing = [], []
    for prefix in ("/webmail/", "/admin/", "/account/", "/office/"):
        status, headers, body = http_req(cfg, "GET", prefix)
        if status == 200 and headers.get("content-type", "").startswith("text/html") and b"<html" in body.lower():
            check(b"github.com/stalwartlabs/webui/releases" not in body, "%s references the prebuilt upstream UI" % prefix)
            served.append(prefix)
        else:
            missing.append("%s -> %s" % (prefix, status))
    if not served:
        raise Skip("this binary embeds no web bundle (built without ./build.sh web steps): %s" % ", ".join(missing))
    check(not missing, "not served: %s" % ", ".join(missing))


def t_web_bundle_caching(ctx):
    """Only content-addressed files are cached for good; the rest revalidates, so an upgrade is seen.

    Releases before this sent every bundle file as immutable for a year, and browsers kept the
    previous theme tokens (branding/xploresuite/xs-tokens.css) after an upgrade: the new
    stylesheets then pointed at tokens the cached file lacked and the app lost its theme.
    """
    cfg = ctx.cfg
    status, headers, page = http_req(cfg, "GET", "/webmail/")
    if status != 200:
        raise Skip("this binary embeds no web bundle: /webmail/ -> %s" % status)
    check("no-cache" in headers.get("cache-control", ""), "/webmail/ cache-control %r" % headers.get("cache-control"))
    check(headers.get("clear-site-data") == '"cache"', "a browser without the bundle cookie must clear its cache once: %r" % headers.get("clear-site-data"))
    cookie = headers.get("set-cookie", "")
    check(cookie.startswith("xs-bundle=") and "Path=/webmail/" in cookie, "bundle cookie %r" % cookie)
    jar = cookie.split(";", 1)[0]
    status, headers, _ = http_req(cfg, "GET", "/webmail/", headers={"Cookie": jar})
    check(status == 200 and "clear-site-data" not in headers, "the cache is cleared again for a browser that has this bundle")

    status, headers, tokens = http_req(cfg, "GET", "/webmail/branding/xploresuite/xs-tokens.css")
    check(status == 200 and b"--xs-c-surface" in tokens, "xs-tokens.css -> %s" % status)
    cc = headers.get("cache-control", "")
    check("immutable" not in cc and "no-cache" in cc, "xs-tokens.css must revalidate, cache-control %r" % cc)
    etag = headers.get("etag")
    check(etag, "xs-tokens.css has no ETag")
    status, headers, body = http_req(cfg, "GET", "/webmail/branding/xploresuite/xs-tokens.css", headers={"If-None-Match": etag})
    check(status == 304 and not body, "If-None-Match with the current ETag -> %s (want 304)" % status)

    # The Lite loader keeps its name across releases; the chunks it loads are named by their hash.
    status, headers, boot = http_req(cfg, "GET", "/webmail/_next/lite/boot.js")
    if status == 200:
        check("immutable" not in headers.get("cache-control", ""), "_next/lite/boot.js must revalidate")
    _, _, mail_page = http_req(cfg, "GET", "/webmail/en/mail/index.html")
    chunk = re.search(rb'(_next/static/[^"\'\s]+\.(?:css|js))', mail_page)
    check(chunk, "no _next/static file named in /webmail/en/mail/index.html")
    status, headers, _ = http_req(cfg, "GET", "/webmail/" + chunk.group(1).decode())
    check(status == 200 and "immutable" in headers.get("cache-control", ""), "%s -> %s %r" % (chunk.group(1), status, headers.get("cache-control")))



def t_office_bundle_delivery(ctx):
    """The office bundle: content-hashed scripts and WebAssembly are cached for good; the page and
    office-host.js revalidate; precompressed copies are sent to clients that accept them.

    Owner report (2026-12-04): a new document took ~10 s at 170 ms RTT, the 93 MB WASM came without
    Content-Encoding and two small scripts were fetched again on every open.
    """
    import gzip as _gzip
    cfg = ctx.cfg
    status, headers, page = http_req(cfg, "GET", "/office/index.html")
    if status != 200 or b"<html" not in page.lower():
        raise Skip("this binary embeds no office bundle: /office/index.html -> %s" % status)
    check("no-cache" in headers.get("cache-control", ""), "/office/index.html must revalidate: %r" % headers.get("cache-control"))
    main = re.search(rb'src="\./(main\.[0-9a-f]{16}\.js)"', page)
    check(main, "index.html loads no content-hashed main.<hash>.js")
    preloads = re.findall(rb'rel="modulepreload" href="\./([^"]+)"', page)
    check(len(preloads) >= 3, "index.html preloads the module graph: %r" % preloads)
    shell = re.search(rb'src="(xploresuite/xs-shell\.[0-9a-f]{16}\.js)"', page)
    check(shell, "index.html loads no content-hashed xs-shell.<hash>.js")

    for path in [main.group(1).decode(), shell.group(1).decode()]:
        status, headers, _ = http_req(cfg, "GET", "/office/" + path)
        cc = headers.get("cache-control", "")
        check(status == 200 and "immutable" in cc, "/office/%s -> %s %r (want immutable)" % (path, status, cc))
    status, headers, _ = http_req(cfg, "GET", "/office/office-host.js")
    check(status == 200 and "immutable" not in headers.get("cache-control", ""), "office-host.js keeps its name: must revalidate")

    _, _, main_js = http_req(cfg, "GET", "/office/" + main.group(1).decode())
    wasm = re.search(rb"(pkg/xs_office_bg\.[0-9a-f]{16}\.wasm)", main_js)
    check(wasm, "main.js names no content-hashed WebAssembly")
    url = "/office/" + wasm.group(1).decode()
    status, headers, raw = http_req(cfg, "GET", url, headers={"Accept-Encoding": "identity"})
    check(status == 200 and raw[:4] == b"\0asm", "identity %s -> %s" % (url, status))
    check("content-encoding" not in headers, "identity request got Content-Encoding %r" % headers.get("content-encoding"))
    check(headers.get("content-type") == "application/wasm", "WASM content-type %r" % headers.get("content-type"))
    check("immutable" in headers.get("cache-control", ""), "the hashed WASM must be immutable: %r" % headers.get("cache-control"))
    check("accept-encoding" in headers.get("vary", "").lower(), "Vary: Accept-Encoding missing: %r" % headers.get("vary"))
    status, headers, br = http_req(cfg, "GET", url, headers={"Accept-Encoding": "gzip, deflate, br, zstd"})
    check(status == 200 and headers.get("content-encoding") == "br", "br request -> %s %r" % (status, headers.get("content-encoding")))
    check(len(br) < len(raw) * 0.5, "brotli copy %d of %d bytes" % (len(br), len(raw)))
    br_etag = headers.get("etag")
    status, headers, gz = http_req(cfg, "GET", url, headers={"Accept-Encoding": "gzip"})
    check(status == 200 and headers.get("content-encoding") == "gzip", "gzip request -> %s %r" % (status, headers.get("content-encoding")))
    check(_gzip.decompress(gz) == raw, "the gzip copy decodes to the WASM")
    check(br_etag and headers.get("etag") and br_etag != headers.get("etag"), "each coding needs its own ETag: %r %r" % (br_etag, headers.get("etag")))
    status, headers, body = http_req(cfg, "GET", url, headers={"Accept-Encoding": "br", "If-None-Match": br_etag})
    check(status == 304 and not body, "If-None-Match with the brotli ETag -> %s (want 304)" % status)


APPEARANCE_PATH = "/api/xploresuite/appearance"
NO_APPEARANCE = {"defaultTheme": None, "lockTheme": False}


def appearance_set(ctx, auth, value):
    """x:XsAppearance/set update singleton; returns (updated?, notUpdated entry or method error)."""
    st, _, data = http_req(
        ctx.cfg, "POST", "/jmap/",
        json.dumps({"using": USING_ADMIN,
                    "methodCalls": [["x:XsAppearance/set", {"update": {"singleton": value}}, "s"]]}),
        {"Content-Type": "application/json", "Authorization": auth},
    )
    check(st == 200, "x:XsAppearance/set HTTP %d" % st)
    name, args, _ = json.loads(data)["methodResponses"][0]
    if name == "error":
        return False, args
    if (args.get("notUpdated") or {}).get("singleton"):
        return False, args["notUpdated"]["singleton"]
    return "singleton" in (args.get("updated") or {}), args


def appearance_get_public(ctx, headers=None):
    st, hdrs, body = http_req(ctx.cfg, "GET", APPEARANCE_PATH, headers=headers or {})
    check(st == 200, "GET %s without sign-in -> %d (want 200)" % (APPEARANCE_PATH, st))
    check(hdrs.get("content-type", "").startswith("application/json"), "content-type %r" % hdrs.get("content-type"))
    check("no-cache" in hdrs.get("cache-control", ""), "cache-control %r (want no-cache)" % hdrs.get("cache-control"))
    value = json.loads(body)
    check(isinstance(value, dict) and sorted(value) == ["defaultTheme", "lockTheme"],
          "the answer must hold exactly defaultTheme and lockTheme: %r" % value)
    return value


def t_xs_appearance(ctx):
    """GET /api/xploresuite/appearance needs no sign-in and holds only {defaultTheme, lockTheme};
    an admin sets it through x:XsAppearance (unknown themes refused), a user cannot."""
    adm = basic(ctx.creds["ADMIN_EMAIL"], ctx.creds["ADMIN_PASSWORD"])
    check(appearance_get_public(ctx) == NO_APPEARANCE, "a new install has no organisation appearance")
    # a sign-in header (even a wrong one) changes nothing: the endpoint never reads it
    check(appearance_get_public(ctx, {"Authorization": basic("nobody", "wrong")}) == NO_APPEARANCE,
          "an invalid Authorization header must not matter")
    st, hdrs, body = http_req(ctx.cfg, "HEAD", APPEARANCE_PATH)
    check(st == 200 and not body, "HEAD -> %d with %d body bytes" % (st, len(body)))
    for method in ("POST", "PUT", "DELETE"):
        st, hdrs, _ = http_req(ctx.cfg, method, APPEARANCE_PATH, "{}", {"Content-Type": "application/json"})
        check(st == 405 and hdrs.get("allow") == "GET, HEAD", "%s -> %d allow %r (want 405, GET, HEAD)" % (method, st, hdrs.get("allow")))
    st, _, _ = http_req(ctx.cfg, "GET", APPEARANCE_PATH + "/extra")
    check(st == 404, "a longer path -> %d (want 404)" % st)
    try:
        ok, res = appearance_set(ctx, adm, {"defaultTheme": "bold-navy", "lockTheme": True})
        check(ok, "admin x:XsAppearance/set: %r" % res)
        check(appearance_get_public(ctx) == {"defaultTheme": "bold-navy", "lockTheme": True},
              "the public answer follows the console at once")
        r = jmap(ctx.cfg, adm, USING_ADMIN, [["x:XsAppearance/get", {"ids": ["singleton"]}, "g"]])
        got = r[0][1]["list"][0]
        check(got.get("defaultTheme") == "bold-navy" and got.get("lockTheme") is True, "x:XsAppearance/get %r" % got)
        ok, res = appearance_set(ctx, adm, {"defaultTheme": "neon"})
        check(not ok and res.get("type") == "validationFailed"
              and any(e.get("property") == "defaultTheme" for e in res.get("validationErrors", [])),
              "an unknown theme was not refused on defaultTheme: %r" % res)
        check(appearance_get_public(ctx)["defaultTheme"] == "bold-navy", "a refused update changed the answer")
        ok, res = appearance_set(ctx, ctx.auth("alice"), {"defaultTheme": "paper-ink"})
        check(not ok, "a user without the SystemSettings permission set the organisation appearance: %r" % res)
        check(appearance_get_public(ctx)["defaultTheme"] == "bold-navy", "a user's refused update changed the answer")
        ok, res = appearance_set(ctx, adm, {"defaultTheme": None, "lockTheme": True})
        check(ok, "admin clears the default theme: %r" % res)
        check(appearance_get_public(ctx) == NO_APPEARANCE, "a lock without a default theme locks nothing")
    finally:
        appearance_set(ctx, adm, {"defaultTheme": None, "lockTheme": False})
    check(appearance_get_public(ctx) == NO_APPEARANCE, "restored")



def t_logo_no_custom_logo(ctx):
    """/logo (asked by the sign-in and calendar pages, ui.js loadLogo) answers "no custom logo":
    204, no redirect to /logo/ and no 404, with or without ?domain=; other methods 405."""
    for path in ("/logo", "/logo?domain=" + DOMAIN, "/logo/"):
        for method in ("GET", "HEAD"):
            st, hdrs, body = http_req(ctx.cfg, method, path)
            check(st == 204 and not body and "location" not in hdrs,
                  "%s %s -> %d location %r (want 204, no redirect)" % (method, path, st, hdrs.get("location")))
            check("no-cache" in hdrs.get("cache-control", ""), "%s %s cache-control %r" % (method, path, hdrs.get("cache-control")))
    st, hdrs, _ = http_req(ctx.cfg, "POST", "/logo", "{}", {"Content-Type": "application/json"})
    check(st == 405 and hdrs.get("allow") == "GET, HEAD", "POST /logo -> %d allow %r" % (st, hdrs.get("allow")))


OFFICE_CAPABILITY = "urn:xploresuite:office"


def office_app(ctx, adm):
    r = jmap(ctx.cfg, adm, USING_ADMIN, [
        ["x:Application/query", {}, "q"],
        ["x:Application/get", {"#ids": {"resultOf": "q", "name": "x:Application/query", "path": "/ids"},
                               "properties": ["resourceUrl", "enable", "urlPrefix"]}, "g"]])
    apps = [a for a in r[1][1]["list"] if a.get("resourceUrl") == "embedded://xploresuite-office"]
    return apps[0] if apps else None


def office_enable(ctx, adm, app_id, enable):
    r = jmap(ctx.cfg, adm, USING_ADMIN, [
        ["x:Application/set", {"update": {app_id: {"enable": enable}}}, "a"],
        ["x:Action/set", {"create": {"up": {"@type": "UpdateApps"}}}, "x"]])
    set_ok(r)


def t_jmap_office_capability(ctx):
    """The session lists urn:xploresuite:office ({"url": "/office/"}) exactly when the editor is
    served here: the binary embeds the office bundle and its Application is enabled."""
    adm = basic(ctx.creds["ADMIN_EMAIL"], ctx.creds["ADMIN_PASSWORD"])
    st, _, page = http_req(ctx.cfg, "GET", "/office/index.html")
    served = st == 200 and b"<html" in page.lower()
    caps = jmap_session(ctx, ctx.auth("alice"))["capabilities"]
    if not served:
        check(OFFICE_CAPABILITY not in caps, "no office bundle is served, yet the session lists %s" % OFFICE_CAPABILITY)
        raise Skip("this binary embeds no office bundle: absent case checked, present case not")
    check(caps.get(OFFICE_CAPABILITY) == {"url": "/office/"}, "session %s = %r" % (OFFICE_CAPABILITY, caps.get(OFFICE_CAPABILITY)))
    app = office_app(ctx, adm)
    check(app and app.get("enable") is True, "the embedded office Application: %r" % app)
    try:
        office_enable(ctx, adm, app["id"], False)
        st, _, _ = http_req(ctx.cfg, "GET", "/office/index.html")
        check(st != 200, "the disabled office Application is still served (%d)" % st)
        caps = jmap_session(ctx, ctx.auth("alice"))["capabilities"]
        check(OFFICE_CAPABILITY not in caps, "the office Application is disabled, yet the session lists %s" % OFFICE_CAPABILITY)
    finally:
        office_enable(ctx, adm, app["id"], True)
    deadline = time.time() + 30
    while True:
        st, _, _ = http_req(ctx.cfg, "GET", "/office/index.html")
        caps = jmap_session(ctx, ctx.auth("alice"))["capabilities"]
        if st == 200 and caps.get(OFFICE_CAPABILITY) == {"url": "/office/"}:
            break
        check(time.time() < deadline, "office not back after re-enabling: /office/ %d, capability %r" % (st, caps.get(OFFICE_CAPABILITY)))
        time.sleep(0.5)


TESTS = [
    ("smtp_submission_auth_plain", t_smtp_submission_plain),
    ("smtp_submission_starttls_auth_login", t_smtp_submission_starttls_login),
    ("smtp_delivery_to_inbox", t_delivery),
    ("imap_login_select_fetch", t_imap),
    ("jmap_session_email_query_get", t_jmap_mail),
    ("jmap_capability_renamed_old_name_accepted", t_jmap_capability_renamed),
    ("caldav_put_get_event", t_caldav),
    ("carddav_put_get_vcard", t_carddav),
    ("jmap_filenode_upload_download", t_jmap_filenode),
    ("oauth_authcode_pkce_xploresuite_web", t_oauth_pkce),
    ("oauth_pkce_wrong_verifier_rejected", t_oauth_pkce_wrong_verifier),
    ("server_sockets_loopback_only", t_sockets_local_only),
    ("web_bundles_embedded_and_served", t_web_bundles),
    ("web_bundles_cache_revalidate", t_web_bundle_caching),
    ("office_bundle_hashed_precompressed", t_office_bundle_delivery),
    ("xs_appearance_public_and_admin_only", t_xs_appearance),
    ("jmap_office_capability_present_and_absent", t_jmap_office_capability),
    ("logo_no_custom_logo", t_logo_no_custom_logo),
] + ops_push_tests.make_tests(sys.modules[__name__]) + [
    ("neg_jmap_wrong_password", t_neg_jmap),
    ("neg_imap_wrong_password", t_neg_imap),
    ("neg_smtp_wrong_password", t_neg_smtp),
]


# --------------------------------------------------------------------------


def scan_outbound(cfg):
    """Report outbound attempts the server logged (fetches, DNS)."""
    hits = []
    pat = re.compile(r"(https?://(?!127\.0\.0\.1|localhost)[^\s\"',)]+)")
    files = [cfg.server_out] + [os.path.join(cfg.log_dir, f) for f in sorted(os.listdir(cfg.log_dir))] \
        if os.path.isdir(cfg.log_dir) else [cfg.server_out]
    for path in files:
        try:
            with open(path, errors="replace") as f:
                for line in f:
                    for url in pat.findall(line):
                        if url not in hits:
                            hits.append(url)
        except OSError:
            pass
    return hits


def run_tests(cfg, server, creds, only, counts):
    t0 = time.time()
    try:
        provision(cfg, server, creds)
        write_creds(cfg, creds)
        log("PASS provision_bootstrap_listeners_users_oauth_client (%.1fs)" % (time.time() - t0))
        counts["passed"] += 1
    except Exception as e:
        log("FAIL provision_bootstrap_listeners_users_oauth_client: %s" % e)
        if not isinstance(e, TestFailure):
            traceback.print_exc()
        counts["failed"] += 1
        for name, _ in TESTS:
            if not only or name in only:
                log("SKIP %s: provisioning failed" % name)
                counts["skipped"] += 1
        return 1

    ctx = Ctx(cfg, creds)
    ctx.server = server
    for name, fn in TESTS:
        if only and name not in only:
            continue
        t0 = time.time()
        try:
            fn(ctx)
            log("PASS %s (%.1fs)" % (name, time.time() - t0))
            counts["passed"] += 1
        except Skip as e:
            log("SKIP %s: %s" % (name, e))
            counts["skipped"] += 1
        except TestFailure as e:
            log("FAIL %s: %s" % (name, e))
            counts["failed"] += 1
        except Exception as e:
            log("FAIL %s: %s: %s" % (name, type(e).__name__, e))
            traceback.print_exc()
            counts["failed"] += 1
    return 0 if counts["failed"] == 0 else 1


def main():
    cfg = Config()
    only = [a for a in sys.argv[1:] if not a.startswith("-")]
    unknown = [a for a in only if a not in dict(TESTS)]
    if unknown:
        log("e2e: unknown test(s): %s; available: %s" % (", ".join(unknown), ", ".join(n for n, _ in TESTS)))
        log("e2e: 0 passed, 1 failed, 0 skipped")
        return 1
    if not os.access(cfg.bin, os.X_OK):
        log("e2e: server binary not found or not executable: %s" % cfg.bin)
        log("e2e: 0 passed, 1 failed, 0 skipped")
        return 1
    busy = [n + ":" + str(p) for n, p in cfg.ports.items() if not port_free(p)]
    if busy:
        log("e2e: ports in use on %s: %s (set XS_E2E_PORT_BASE)" % (HOST, ", ".join(busy)))
        log("e2e: 0 passed, 1 failed, 0 skipped")
        return 1
    for d in (cfg.run_dir, cfg.data_dir, cfg.log_dir, cfg.tmp_dir):
        os.makedirs(d, exist_ok=True)
    log("e2e: run dir %s" % cfg.run_dir)
    log("e2e: binary %s, ports %s" % (cfg.bin, ", ".join("%s=%d" % kv for kv in cfg.ports.items())))

    creds = {"RECOVERY_ADMIN_PASSWORD": new_secret(), "ALICE_EMAIL": "alice@" + DOMAIN,
             "ALICE_PASSWORD": new_secret(), "BOB_EMAIL": "bob@" + DOMAIN, "BOB_PASSWORD": new_secret()}
    write_creds(cfg, creds)

    sink = OutboundSink(cfg.ports["proxy"])
    server = Server(cfg)

    def on_signal(signum, frame):
        raise Interrupted("signal %d" % signum)

    signal.signal(signal.SIGINT, on_signal)
    signal.signal(signal.SIGTERM, on_signal)
    signal.signal(signal.SIGHUP, on_signal)

    counts = {"passed": 0, "failed": 0, "skipped": 0}
    try:
        try:
            return run_tests(cfg, server, creds, only, counts)
        except Interrupted as e:
            log("FAIL interrupted: %s, stopping server" % e)
            counts["failed"] += 1
            return 130
    finally:
        signal.signal(signal.SIGINT, signal.SIG_IGN)
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        server.stop()
        sink.close()
        log("e2e: outbound HTTP attempts caught by the 127.0.0.1 sink (refused): %s"
            % sink.summary(sink.http))
        log("e2e: DNS queries caught by the 127.0.0.1 sink (refused): %s" % sink.summary(sink.dns))
        hits = [u for u in scan_outbound(cfg) if not any(u.split("://", 1)[-1].split("/")[0] in h
                                                         for h in sink.http)]
        if hits:
            log("e2e: other non-local URLs mentioned in server logs: %s" % ", ".join(hits))
        log("e2e: server log %s" % cfg.server_out)
        log("e2e: trace logs %s" % cfg.log_dir)
        log("e2e: %(passed)d passed, %(failed)d failed, %(skipped)d skipped" % counts)


if __name__ == "__main__":
    sys.exit(main())
