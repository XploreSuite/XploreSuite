#!/usr/bin/env python3
# SPDX-License-Identifier: AGPL-3.0-only
"""Check the running local XploreSuite stack (instance A on http://127.0.0.1:8080).

Checks, in order: app routes and MIME types; the XploreSuite brand on every page the
owner sees (title, shared shell, tokens); that no listener answers on a non-loopback
address; the Bulwark OAuth sign-in (authCode + consent + PKCE S256); the JMAP session;
and the sample data made by scripts/provision-dev.py.

Credentials come from run/credentials.env and are only sent in HTTP headers/bodies,
never on a command line, and never printed. Exit status 1 if any check fails.
Run: python3 -I scripts/dev-verify.py
"""
import base64
import hashlib
import json
import os
import secrets
import socket
import sys
import urllib.error
import urllib.parse as up
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BASE = "http://127.0.0.1:8080"
FAILS = []


class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *a, **k):
        return None


OPENER = urllib.request.build_opener(NoRedirect)


def creds():
    out = {}
    with open(os.path.join(ROOT, "run", "credentials.env"), encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                k, v = line.split("=", 1)
                out[k] = v.strip().strip("'\"")
    return out


def req(path, data=None, headers=None, method=None):
    r = urllib.request.Request(BASE + path, data=data, headers=headers or {}, method=method)
    try:
        with OPENER.open(r, timeout=30) as resp:
            return resp.status, resp.headers, resp.read()
    except urllib.error.HTTPError as e:
        return e.code, e.headers, e.read()


def check(ok, label):
    print(("  ok    " if ok else "  FAIL  ") + label)
    if not ok:
        FAILS.append(label)


def basic(user, pw):
    return "Basic " + base64.b64encode(f"{user}:{pw}".encode()).decode()


def main():
    c = creds()

    print("== App routes")
    for p, mime in [("/webmail/", "text/html"), ("/office/", "text/html"), ("/office/main.js", "javascript"),
                    ("/office/pkg/ibis_office_app_bg.wasm", "application/wasm"), ("/admin/", "text/html"),
                    ("/account/", "text/html")]:
        st, h, _ = req(p)
        check(st == 200 and mime in (h.get("Content-Type") or ""), f"{p} {st} {h.get('Content-Type')}")

    print("== Brand on every page (shared shell, tokens, no upstream product name in the title)")
    # /webmail/ itself is Bulwark's boot loader; the signed-out page is /webmail/en/login/.
    pages = {"/admin/": "xploresuite/xs-shell.js", "/account/": "xploresuite/xs-shell.js",
             "/webmail/en/login/index.html": "xploresuite/xs-shell.js", "/office/": "xploresuite/xs-shell.js"}
    for p, shell in pages.items():
        _, _, body = req(p)
        html = body.decode("utf-8", "replace")
        title = html.split("<title>", 1)[1].split("</title>", 1)[0] if "<title>" in html else ""
        check(shell in html, f"{p} loads the shared shell")
        check("XploreSuite" in title and "Stalwart" not in title and "Bulwark" not in title
              and "ibis" not in title.lower(), f"{p} title {title!r}")
    # the server's sign-in page takes its fonts, mark and favicon from the web app's branding
    # folder (tools/brand_targets/stalwart.py FONT_BASE); an unknown path under an app mount is
    # answered with index.html (200 text/html), so the content type is what proves it is there
    for p, mime in (("/webmail/branding/xploresuite/mark.svg", "image/svg+xml"),
                    ("/webmail/branding/xploresuite/favicon.svg", "image/svg+xml"),
                    # Stalwart's fixed MIME map has no woff2 (octet-stream; browsers load it)
                    ("/webmail/branding/xploresuite/fonts/inter/inter-latin-wght-normal.woff2", "application/octet-stream")):
        st, h, _ = req(p)
        check(st == 200 and mime in (h.get("Content-Type") or ""), f"{p} {st} {h.get('Content-Type')} (sign-in page assets)")

    print("== Listeners are loopback-only")
    lan = None
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("192.0.2.1", 9))  # no packet is sent; picks the outward interface address
        lan = s.getsockname()[0]
        s.close()
    except OSError:
        pass
    if lan and not lan.startswith("127."):
        for port in (8080, 18080, 4190, 10025, 10465, 10993, 10995, 10443):
            try:
                socket.create_connection((lan, port), timeout=2).close()
                check(False, f"port {port} answers on {lan}")
            except OSError:
                check(True, f"port {port} closed on {lan}")
    else:
        print("  skip  no non-loopback IPv4 address")

    print("== OAuth sign-in for anita via client xploresuite-web (authCode, consent, PKCE S256)")
    ver = secrets.token_urlsafe(48)
    ch = base64.urlsafe_b64encode(hashlib.sha256(ver.encode()).digest()).decode().rstrip("=")
    redir = BASE.replace("127.0.0.1", "localhost") + "/webmail/oauth/callback"
    q = up.urlencode({"response_type": "code", "client_id": "xploresuite-web", "redirect_uri": redir,
                      "scope": "openid offline_access urn:ietf:params:oauth:scope:mail "
                               "urn:ietf:params:oauth:scope:contacts urn:ietf:params:oauth:scope:calendars "
                               "urn:ietf:params:oauth:scope:files",
                      "state": "verify", "code_challenge": ch, "code_challenge_method": "S256"}, quote_via=up.quote)
    body = json.dumps({"type": "authCode", "accountName": c["ANITA_EMAIL"], "accountSecret": c["ANITA_PASSWORD"],
                       "query": q, "consent": True}).encode()
    st, _, out = req("/api/auth", body, {"Content-Type": "application/json", "Origin": BASE})
    login = json.loads(out or b"{}")
    code = up.parse_qs(up.urlparse(login.get("location", "")).query).get("code", [""])[0]
    check(bool(code), f"/api/auth -> {login.get('type')}")
    form = up.urlencode({"grant_type": "authorization_code", "client_id": "xploresuite-web", "code": code,
                         "redirect_uri": redir, "code_verifier": ver}).encode()
    st, _, out = req("/auth/token", form, {"Content-Type": "application/x-www-form-urlencoded"})
    tok = json.loads(out or b"{}")
    at = tok.get("access_token", "")
    check(bool(at) and bool(tok.get("refresh_token")),
          f"/auth/token -> token_type={tok.get('token_type')} refresh_token={'yes' if tok.get('refresh_token') else 'no'}")

    print("== JMAP session (bearer token)")
    st, _, out = req("/jmap/session", headers={"Authorization": "Bearer " + at})
    sess = json.loads(out or b"{}")
    caps = sess.get("capabilities", {})
    for k in ["mail", "submission", "calendars", "contacts", "filenode"]:
        check("urn:ietf:params:jmap:" + k in caps, "urn:ietf:params:jmap:" + k)

    def jmap(email, pw, using, calls):
        auth = basic(email, pw)
        _, _, s = req("/jmap/session", headers={"Authorization": auth})
        acct = json.loads(s)["primaryAccounts"]["urn:ietf:params:jmap:mail"]
        calls = json.loads(json.dumps(calls).replace('"@ACCT"', json.dumps(acct)))
        _, _, r = req("/jmap/", json.dumps({"using": using, "methodCalls": calls}).encode(),
                      {"Authorization": auth, "Content-Type": "application/json"})
        return json.loads(r)["methodResponses"]

    print("== Rahul's Inbox")
    r = jmap(c["RAHUL_EMAIL"], c["RAHUL_PASSWORD"], ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail"], [
        ["Mailbox/query", {"accountId": "@ACCT", "filter": {"role": "inbox"}}, "m"],
        ["Email/query", {"accountId": "@ACCT", "#filter": {"resultOf": "m", "name": "Mailbox/query", "path": "/ids/0"}}, "q"],
        ["Email/get", {"accountId": "@ACCT", "#ids": {"resultOf": "q", "name": "Email/query", "path": "/ids"},
                       "properties": ["subject", "from"]}, "e"]])
    mails = r[2][1].get("list", [])
    check(any("XploreSuite" in (e.get("subject") or "") for e in mails), f"emails in inbox: {len(mails)}")

    print("== Anita's calendar, contacts, files")
    r = jmap(c["ANITA_EMAIL"], c["ANITA_PASSWORD"],
             ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:calendars", "urn:ietf:params:jmap:contacts",
              "urn:ietf:params:jmap:filenode"], [
        ["CalendarEvent/get", {"accountId": "@ACCT", "properties": ["title", "start", "timeZone"]}, "e"],
        ["ContactCard/get", {"accountId": "@ACCT", "properties": ["name"]}, "k"],
        ["FileNode/query", {"accountId": "@ACCT"}, "q"],
        ["FileNode/get", {"accountId": "@ACCT", "#ids": {"resultOf": "q", "name": "FileNode/query", "path": "/ids"},
                          "properties": ["name", "size"]}, "f"]])
    ev, ct, fs = r[0][1].get("list", []), r[1][1].get("list", []), r[3][1].get("list", [])
    check(len(ev) >= 1, "events: " + ", ".join(e["title"] + " @ " + e["start"] + " " + str(e.get("timeZone")) for e in ev))
    check(len(ct) >= 1, "contacts: " + ", ".join(str(x.get("name", {}).get("full")) for x in ct))
    check(sum(1 for f in fs if "size" in f) >= 2, "file nodes: " + ", ".join(f["name"] for f in fs))

    print()
    if FAILS:
        print(f"dev-verify: {len(FAILS)} check(s) failed")
        return 1
    print("dev-verify: all checks passed")
    return 0


if __name__ == "__main__":
    sys.exit(main())
