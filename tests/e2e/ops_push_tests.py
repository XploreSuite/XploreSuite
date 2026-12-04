# SPDX-FileCopyrightText: 2026 XploreSuite contributors
# SPDX-License-Identifier: AGPL-3.0-only
"""XploreSuite e2e tests for the admin dashboard, live tracing and Web Push.

Loaded by e2e.py (`make_tests(e2e_module)`), which owns the server and the
helpers. Standard library only; all traffic is to 127.0.0.1. The Web Push
tests run a mock push service on 127.0.0.1 (the "pushmock" port, base+8) and check the server's
messages with an independent receiver implementation (webpush_crypto.py):
VAPID JWT signature (RFC 8292) and aes128gcm decryption (RFC 8291).
"""

import http.client
import http.server
import json
import queue
import secrets
import socket
import threading
import time
import uuid

import webpush_crypto as wp

METRIC_IDS = [
    "mail.received", "mail.submitted", "mail.delivered.local", "mail.delivered.remote",
    "mail.deferred", "mail.bounced", "mail.rejected", "spam.rejected", "spam.junk",
    "auth.success", "auth.failed", "security.banned", "security.blocked", "queue.size",
    "conn.smtp", "conn.imap", "conn.pop3", "conn.http", "conn.sieve", "conn.smtp_out",
    "sys.cpu", "sys.load1", "sys.mem.rss", "sys.mem.total", "sys.disk.total", "sys.disk.free",
    "storage.used",
]
PUSH_TEST_ENV = {"XPLORESUITE_TEST_PUSH_LOOPBACK": "1"}
USING_PUSH = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:mail", "urn:ietf:params:jmap:emailpush"]


def make_tests(m):
    check, TestFailure, Skip, http_req, jmap, set_ok, basic = (
        m.check, m.TestFailure, m.Skip, m.http_req, m.jmap, m.set_ok, m.basic)
    HOST = m.HOST

    def admin(ctx):
        return basic(ctx.creds["ADMIN_EMAIL"], ctx.creds["ADMIN_PASSWORD"])

    def api(ctx, path, auth, expect=200):
        st, hdrs, data = http_req(ctx.cfg, "GET", path, headers={"Authorization": auth} if auth else {})
        check(st == expect, "GET %s -> %d (expected %d): %s" % (path, st, expect, data[:200]))
        return json.loads(data) if st == 200 and data else None

    def summary(ctx, metric):
        s = api(ctx, "/api/xs/metrics/series?range=1h", admin(ctx))
        return s["summary"][metric]["current"] or 0

    def wait_metric(ctx, metric, above, seconds=45):
        deadline = time.time() + seconds
        while True:
            value = summary(ctx, metric)
            if value > above:
                return value
            if time.time() > deadline:
                raise TestFailure("%s stayed at %s (expected > %s) for %ds" % (metric, value, above, seconds))
            time.sleep(2)

    def wrong_jmap_login(ctx, user):
        st, _, _ = http_req(ctx.cfg, "GET", "/jmap/session",
                            headers={"Authorization": basic(user, "wrong-" + secrets.token_hex(8))})
        check(st == 401, "wrong password got %d" % st)

    def submit(ctx, subject):
        msg = ("From: <%s>\r\nTo: <%s>\r\nSubject: %s\r\nMessage-ID: <%s@x>\r\n\r\nhello\r\n"
               % (ctx.alice, ctx.bob, subject, uuid.uuid4().hex))
        s = m.smtplib.SMTP_SSL(HOST, ctx.cfg.ports["submissions"], context=m.tls_ctx(), timeout=30)
        try:
            s.login(ctx.alice, ctx.creds["ALICE_PASSWORD"])
            check(not s.sendmail(ctx.alice, [ctx.bob], msg.encode()), "recipient refused")
        finally:
            try:
                s.quit()
            except Exception:
                pass

    # ------------------------------------------------------------ SSE client

    class Sse:
        def __init__(self, ctx, query, auth):
            self.conn = http.client.HTTPConnection(HOST, ctx.cfg.ports["http"], timeout=20)
            self.conn.request("GET", "/api/xs/tracing/live?" + query,
                              headers={"Authorization": auth, "Accept": "text/event-stream"})
            self.resp = self.conn.getresponse()
            self.status = self.resp.status

        def next(self, seconds):
            """Next (event, data) or None on timeout. Comments are skipped."""
            self.conn.sock.settimeout(seconds)
            event, data = "message", []
            try:
                while True:
                    line = self.resp.fp.readline()
                    if not line:
                        return ("eof", "")
                    line = line.decode().rstrip("\r\n")
                    if line == "":
                        if data:
                            return (event, "\n".join(data))
                        event = "message"
                        continue
                    if line.startswith(":"):
                        continue
                    k, _, v = line.partition(":")
                    v = v[1:] if v.startswith(" ") else v
                    if k == "event":
                        event = v
                    elif k == "data":
                        data.append(v)
            except (socket.timeout, TimeoutError):
                return None

        def close(self):
            try:
                self.conn.close()
            except Exception:
                pass

    # ------------------------------------------------------------ dashboard

    def t_ops_api_auth(ctx):
        """/api/xs/*: 401 without credentials, 403 for a user, 200 + catalogue for the admin."""
        api(ctx, "/api/xs/ops/info", None, 401)
        api(ctx, "/api/xs/ops/info", ctx.auth("bob"), 403)
        api(ctx, "/api/xs/tracing/recent", ctx.auth("bob"), 403)
        api(ctx, "/api/xs/metrics/series", ctx.auth("bob"), 403)
        api(ctx, "/api/xs/nope", admin(ctx), 404)
        info = api(ctx, "/api/xs/ops/info", admin(ctx))
        check([x["id"] for x in info["metrics"]] == METRIC_IDS, "metric catalogue: %r" % info["metrics"])
        check(info["nodes"] and any(n["self"] for n in info["nodes"]), "nodes: %r" % info["nodes"])
        check(info["sampleInterval"] == 10 and info["retentionDays"] == 7, "intervals")
        sess = m.jmap_session(ctx, ctx.auth("bob"))
        key = sess["capabilities"].get("urn:ietf:params:jmap:webpush-vapid", {}).get("applicationServerKey")
        check(key, "session lacks webpush-vapid")
        check(info["webPush"] == {"enabled": True, "vapidPublicKey": key}, "webPush: %r" % info["webPush"])

    def t_ops_metrics_follow_traffic(ctx):
        """Sending mail and a failed login move mail.submitted/delivered.local/auth.failed; gauges present."""
        before = {k: summary(ctx, k) for k in ("mail.submitted", "mail.delivered.local", "auth.failed",
                                               "auth.success")}
        subject = "ops %s" % uuid.uuid4().hex[:8]
        submit(ctx, subject)
        wrong_jmap_login(ctx, "nobody-%s@%s" % (secrets.token_hex(3), m.DOMAIN))
        for k, v in before.items():
            wait_metric(ctx, k, v)
        latest = api(ctx, "/api/xs/metrics/latest", admin(ctx))
        vals = latest["values"]
        check(latest["ts"], "latest has no sample")
        for k in ("sys.mem.rss", "sys.mem.total", "sys.disk.total", "sys.disk.free"):
            check(isinstance(vals.get(k), (int, float)) and vals[k] > 0, "%s = %r" % (k, vals.get(k)))
        check(vals.get("queue.size") is not None and vals["queue.size"] >= 0, "queue.size %r" % vals.get("queue.size"))
        check(vals.get("conn.http") is not None, "conn.http missing")
        # storage is summed every 10 min and again within ~30 s of mail being stored
        deadline = time.time() + 60
        while not (vals.get("storage.used") or 0) > 0 and time.time() < deadline:
            time.sleep(5)
            vals = api(ctx, "/api/xs/metrics/latest", admin(ctx))["values"]
        check(vals.get("storage.used") is not None and vals["storage.used"] > 0,
              "storage.used %r 60 s after mail was stored" % vals.get("storage.used"))

    def t_ops_series_ranges_nodes(ctx):
        """Series shapes for 1h/24h/7d, node=all and an unknown node; bad parameters -> 400."""
        for rng, points, step in (("1h", 60, 60), ("24h", 288, 300), ("7d", 336, 1800)):
            s = api(ctx, "/api/xs/metrics/series?range=%s&node=all" % rng, admin(ctx))
            check(len(s["timestamps"]) == points and s["step"] == step, "%s: %d points" % (rng, len(s["timestamps"])))
            check(all(len(s["series"][k]) == points for k in METRIC_IDS), "%s: series lengths" % rng)
            check(s["to"] - s["from"] == points * step, "%s window" % rng)
        s = api(ctx, "/api/xs/metrics/series?range=1h&node=all", admin(ctx))
        check(s["summary"]["mail.submitted"]["current"], "node=all lost this node's data")
        s = api(ctx, "/api/xs/metrics/series?range=1h&node=987654", admin(ctx))
        check(s["nodes"] == [] and s["summary"]["mail.submitted"]["current"] is None, "unknown node has data")
        api(ctx, "/api/xs/metrics/series?range=2h", admin(ctx), 400)
        api(ctx, "/api/xs/metrics/series?node=bogus", admin(ctx), 400)

    def t_ops_tracing_live_stream(ctx):
        """Live SSE stream (type=auth.*) delivers a failed login, redacted; recent + filters work."""
        sse = Sse(ctx, "type=auth.*", admin(ctx))
        try:
            check(sse.status == 200, "live -> %d" % sse.status)
            check(sse.resp.getheader("content-type", "").startswith("text/event-stream"), "content type")
            ev = sse.next(10)
            check(ev and ev[0] == "hello", "no hello event: %r" % (ev,))
            user = "tracer-%s@%s" % (secrets.token_hex(3), m.DOMAIN)
            password = "pw-" + secrets.token_hex(10)
            st, _, _ = http_req(ctx.cfg, "GET", "/jmap/session", headers={"Authorization": basic(user, password)})
            check(st == 401, "wrong login got %d" % st)
            deadline, got = time.time() + 20, None
            while time.time() < deadline and not got:
                ev = sse.next(5)
                if ev and ev[0] == "trace":
                    e = json.loads(ev[1])
                    check(e["type"].startswith("auth."), "filter leaked %s" % e["type"])
                    check(password not in ev[1], "password in trace event")
                    if user in ev[1] and e["type"] == "auth.failed":
                        got = e
            check(got, "auth.failed for %s not streamed within 20s" % user)
            check(got["level"] in ("info", "warn", "error", "debug") and got["ts"] > 0 and got["node"] is not None,
                  "event shape %r" % got)
        finally:
            sse.close()
        r = api(ctx, "/api/xs/tracing/recent?type=auth.failed&limit=50", admin(ctx))
        check(r["events"] and all(e["type"] == "auth.failed" for e in r["events"]), "recent filter")
        check(any(user in json.dumps(e) for e in r["events"]), "recent lacks the failed login")
        r = api(ctx, "/api/xs/tracing/recent?type=auth.failed&ip=10.255.&limit=50", admin(ctx))
        check(r["events"] == [], "ip filter let events through")
        api(ctx, "/api/xs/tracing/recent?level=loud", admin(ctx), 400)
        st, _, data = http_req(ctx.cfg, "GET", "/api/xs/tracing/recent?node=4242",
                               headers={"Authorization": admin(ctx)})
        check(st == 409 and "servingNode" in json.loads(data), "other node -> %d" % st)

    def t_ops_tracing_session_limit(ctx):
        """At most 8 live tracing sessions per node: the 9th gets 429; closing frees a slot."""
        open_ = []
        try:
            for i in range(8):
                s = Sse(ctx, "type=queue.*", admin(ctx))
                open_.append(s)
                check(s.status == 200, "session %d -> %d" % (i + 1, s.status))
            extra = Sse(ctx, "", admin(ctx))
            st = extra.status
            extra.close()
            check(st == 429, "9th session -> %d" % st)
        finally:
            for s in open_:
                s.close()
        deadline = time.time() + 15
        while True:
            s = Sse(ctx, "", admin(ctx))
            st = s.status
            s.close()
            if st == 200:
                return
            check(time.time() < deadline, "slots not released after clients left (%d)" % st)
            time.sleep(1)

    def t_ops_history_survives_restart(ctx):
        """Samples are stored per minute in the data store: counts survive a server restart."""
        before = summary(ctx, "mail.submitted")
        check(before > 0, "no submissions counted yet")
        # wait for the next per-minute store write after the counted traffic
        wait = 60 - time.time() % 60 + 12
        time.sleep(wait)
        ctx.server.stop()
        ctx.server.wait_port_closed(ctx.cfg.ports["http"])
        ctx.server.start(PUSH_TEST_ENV, ctx.cfg.ports["http"])
        for port in (ctx.cfg.ports["submissions"], ctx.cfg.ports["imaps"]):
            deadline = time.time() + 30
            while True:
                try:
                    socket.create_connection((HOST, port), timeout=1).close()
                    break
                except OSError:
                    check(time.time() < deadline, "port %d not back" % port)
                    time.sleep(0.25)
        after = summary(ctx, "mail.submitted")
        check(after >= before, "mail.submitted %s before restart, %s after" % (before, after))
        info = api(ctx, "/api/xs/ops/info", admin(ctx))
        check(info["node"]["uptime"] < 60, "server did not restart")

    # ------------------------------------------------------------ Web Push

    class MockPushService:
        """Records POSTs on 127.0.0.1 like a browser vendor's push service (201 Created)."""

        def __init__(self, port):
            self.received = queue.Queue()
            outer = self

            class H(http.server.BaseHTTPRequestHandler):
                def do_POST(self):
                    n = int(self.headers.get("Content-Length") or 0)
                    body = self.rfile.read(n)
                    outer.received.put((self.path, {k.lower(): v for k, v in self.headers.items()}, body))
                    self.send_response(201)
                    self.send_header("Content-Length", "0")
                    self.end_headers()

                def log_message(self, *a):
                    pass

            self.httpd = http.server.ThreadingHTTPServer((HOST, port), H)
            threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
            self.origin = "http://%s:%d" % (HOST, port)

        def next(self, seconds):
            try:
                return self.received.get(timeout=seconds)
            except queue.Empty:
                return None

        def close(self):
            self.httpd.shutdown()
            self.httpd.server_close()

    def check_push(ctx, msg, sub, vapid_key, origin):
        """Headers, VAPID JWT and decryption of one push; returns the JSON payload."""
        path, headers, body = msg
        check(path == sub["path"], "pushed to %s, expected %s" % (path, sub["path"]))
        check(headers.get("content-encoding") == "aes128gcm", "Content-Encoding %r" % headers.get("content-encoding"))
        check(headers.get("ttl", "").isdigit(), "TTL header %r" % headers.get("ttl"))
        check(headers.get("urgency") in ("very-low", "low", "normal", "high"), "Urgency %r" % headers.get("urgency"))
        jwt, k = wp.parse_vapid_header(headers.get("authorization", ""))
        check(k == vapid_key, "VAPID k= differs from the session's applicationServerKey")
        head, claims = wp.verify_vapid_jwt(jwt, vapid_key)
        check(head.get("alg") == "ES256", "JWT alg %r" % head)
        check(claims.get("aud") == origin, "aud %r != %s" % (claims.get("aud"), origin))
        check(time.time() < claims["exp"] <= time.time() + 86400, "exp out of range: %r" % claims["exp"])
        plain = wp.webpush_decrypt(body, sub["d"], sub["pub"], sub["auth"])
        return json.loads(plain)

    def t_webpush_vapid_encrypted_flow(ctx):
        """PushSubscription -> mock push service on 127.0.0.1: VAPID-signed, RFC 8291 encrypted
        PushVerification; after verifying, new mail arrives as an encrypted EmailPush with from/subject."""
        sess = m.jmap_session(ctx, ctx.auth("bob"))
        vapid_key = sess["capabilities"]["urn:ietf:params:jmap:webpush-vapid"]["applicationServerKey"]
        check(len(wp.b64u_dec(vapid_key)) == 65, "VAPID key is not an uncompressed P-256 point")
        wp.decode_point(wp.b64u_dec(vapid_key))
        check("urn:ietf:params:jmap:emailpush" in sess["capabilities"], "no emailpush capability")
        acct = sess["primaryAccounts"]["urn:ietf:params:jmap:mail"]
        mock = MockPushService(ctx.cfg.ports["pushmock"])
        try:
            d, pub = wp.generate_keypair()
            auth = secrets.token_bytes(16)
            sub = {"d": d, "pub": pub, "auth": auth, "path": "/push/" + secrets.token_urlsafe(16)}
            r = jmap(ctx.cfg, ctx.auth("bob"), USING_PUSH, [["PushSubscription/set", {"create": {"p": {
                "deviceClientId": "e2e-" + uuid.uuid4().hex[:8],
                "url": mock.origin + sub["path"],
                "keys": {"p256dh": wp.b64u_enc(pub), "auth": wp.b64u_enc(auth)},
                "types": ["EmailDelivery"],
                "emailPush": {acct: {"properties": ["id", "threadId", "from", "subject"]}},
            }}}, "c"]])
            set_ok(r)
            sub_id = r[0][1]["created"]["p"]["id"]
            msg = mock.next(20)
            check(msg, "no PushVerification within 20s")
            payload = check_push(ctx, msg, sub, vapid_key, mock.origin)
            check(payload.get("@type") == "PushVerification" and payload.get("pushSubscriptionId") == sub_id,
                  "verification payload %r" % payload)
            set_ok(jmap(ctx.cfg, ctx.auth("bob"), USING_PUSH, [["PushSubscription/set", {"update": {
                sub_id: {"verificationCode": payload["verificationCode"]}}}, "u"]]))
            subject = "push %s" % uuid.uuid4().hex[:8]
            submit(ctx, subject)
            deadline, email_push = time.time() + 30, None
            while time.time() < deadline and not email_push:
                msg = mock.next(5)
                if not msg:
                    continue
                payload = check_push(ctx, msg, sub, vapid_key, mock.origin)
                if payload.get("@type") == "EmailPush":
                    email_push = payload
            check(email_push, "no EmailPush within 30s of delivering mail")
            check(email_push["accountId"] == acct, "accountId %r" % email_push.get("accountId"))
            emails = email_push["emails"]
            check(any(e.get("subject") == subject for e in emails), "subject not in EmailPush: %r" % emails)
            check(any(f.get("email") == ctx.alice for e in emails for f in e.get("from") or []), "from missing")
            # wrong code is refused; destroy removes the subscription
            r = jmap(ctx.cfg, ctx.auth("bob"), USING_PUSH, [["PushSubscription/set", {"update": {
                sub_id: {"verificationCode": "wrong"}}}, "w"]])
            check(r[0][1].get("notUpdated"), "wrong verification code accepted")
            set_ok(jmap(ctx.cfg, ctx.auth("bob"), USING_PUSH, [["PushSubscription/set", {"destroy": [sub_id]}, "d"]]))
        finally:
            mock.close()

    def t_webpush_url_policy(ctx):
        """Only loopback is opened by the test hook: private and plain-http public URLs are refused."""
        for url in ("http://10.1.2.3:8080/push/x", "http://push.example.com/x", "https://192.168.1.10/push"):
            r = jmap(ctx.cfg, ctx.auth("bob"), USING_PUSH, [["PushSubscription/set", {"create": {"p": {
                "deviceClientId": "e2e-neg", "url": url, "types": ["EmailDelivery"]}}}, "c"]])
            check(r[0][1].get("notCreated"), "push URL %s was accepted" % url)

    return [
        ("ops_api_auth_and_catalogue", t_ops_api_auth),
        ("ops_metrics_follow_traffic", t_ops_metrics_follow_traffic),
        ("ops_series_ranges_and_nodes", t_ops_series_ranges_nodes),
        ("ops_tracing_live_stream_and_filters", t_ops_tracing_live_stream),
        ("ops_tracing_session_limit", t_ops_tracing_session_limit),
        ("webpush_vapid_encrypted_flow", t_webpush_vapid_encrypted_flow),
        ("webpush_url_policy", t_webpush_url_policy),
        ("ops_history_survives_restart", t_ops_history_survives_restart),
    ]
