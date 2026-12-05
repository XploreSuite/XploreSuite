# Protocol end-to-end tests (Stalwart)

Stalwart 1.2.2 ships no tests, so these are XploreSuite's own (review item
M2(c)). Each run starts a throwaway server from a fixed binary path, sets it up
through the JMAP management API, exercises the mail, groupware and OAuth
protocols over real sockets on 127.0.0.1, and stops the server again.

Python 3 standard library only (`python3 -I`); no packages, no network access.

## Run

    tests/e2e/run.sh                                  # server binary at bin/xploresuite
    XS_TEST_BIN="$PWD/path/to/xploresuite" tests/e2e/run.sh   # any other binary

Run only some tests by naming them (provisioning always runs):

    tests/e2e/run.sh caldav_put_get_event carddav_put_get_vcard

Every test prints one `PASS name`, `FAIL name: reason` or `SKIP name: reason`
line, and the last line is always

    e2e: <N> passed, <M> failed, <K> skipped

The exit code is 0 only when nothing failed (130 when interrupted). A full run
takes about 20 seconds; 10 of them are the server's deliberate delay after a
wrong SMTP password.

## Environment

| Variable | Default | Meaning |
| --- | --- | --- |
| `XS_TEST_BIN` | `$ROOT/bin/xploresuite` | Server binary. Always the same fixed path: the LuLu firewall approves programs by path. Copy new builds over it in place. |
| `XS_E2E_PORT_BASE` | `31400` | First port. The run uses base+0 (HTTP), +1 (SMTP submission, implicit TLS), +2 (submission, STARTTLS), +3 (IMAP, implicit TLS), +4 (SMTP MX), +8 (mock Web Push service) and +9 (outbound sink). All on 127.0.0.1; the run stops early if any is taken. |

`$ROOT` is the repository root (two levels above this folder).

## What it covers

| Test | Checks |
| --- | --- |
| `provision_bootstrap_listeners_users_oauth_client` | Bootstrap, listeners, domain, two users, OAuth client (see below) |
| `smtp_submission_auth_plain` | AUTH PLAIN on implicit-TLS submission, alice sends to bob |
| `smtp_submission_starttls_auth_login` | STARTTLS, then AUTH LOGIN, alice sends to bob |
| `smtp_delivery_to_inbox` | Both messages reach bob's Inbox (JMAP poll, up to 60 s) |
| `imap_login_select_fetch` | IMAPS LOGIN, SELECT INBOX, SEARCH SUBJECT, FETCH RFC822 (subject and body marker) |
| `jmap_session_email_query_get` | `/jmap/session` (Basic auth): capabilities incl. calendars, contacts, filenode; Email/query + Email/get |
| `jmap_capability_renamed_old_name_accepted` | the session lists `urn:xploresuite:jmap` in `primaryAccounts` and `accountCapabilities`, and its old name `urn:stalwart:jmap` with the same value (alias for one release); `x:Domain/query` succeeds with either name in `using`; an unknown capability is refused |
| `caldav_put_get_event` | Discovery (`/.well-known/caldav`, principal, calendar-home-set, Depth 1), PUT a VEVENT, GET it back, compare |
| `carddav_put_get_vcard` | Same for CardDAV and a vCard 4.0 |
| `jmap_filenode_upload_download` | Upload a blob, FileNode/set a File, FileNode/get, download, byte-for-byte compare |
| `oauth_authcode_pkce_xploresuite_web` | `/api/auth` authCode with PKCE S256 for client `xploresuite-web` (as `scripts/dev-verify.py` and the web app do), `/auth/token`, refresh token present, code replay refused, bearer token on `/jmap/session` |
| `oauth_pkce_wrong_verifier_rejected` | Token exchange with the wrong `code_verifier` is refused |
| `server_sockets_loopback_only` | `lsof` snapshot of the server process: every socket endpoint is 127.0.0.1 |
| `ops_api_auth_and_catalogue` | `/api/xs/*`: 401 without credentials, 403 for a user, 404 unknown route; admin gets the 27-metric catalogue, node list and the VAPID key that the JMAP session advertises |
| `ops_metrics_follow_traffic` | Sending a message and a failed login raise `mail.submitted`, `mail.delivered.local`, `auth.success`, `auth.failed` within 45 s; memory, disk, queue and connection gauges are present; storage.used turns non-zero within 60 s of the mail being stored |
| `ops_series_ranges_and_nodes` | Series shapes for 1h / 24h / 7d (60 / 288 / 336 points), `node=all`, an unknown node, bad parameters give 400 |
| `ops_tracing_live_stream_and_filters` | SSE live stream (`type=auth.*`): `hello`, then the failed login as a `trace` event, with the password absent; `recent` with type and ip filters; bad level 400; another node 409 |
| `ops_tracing_session_limit` | 8 live sessions allowed, the 9th gets 429 (with Retry-After), slots are released when clients leave |
| `webpush_vapid_encrypted_flow` | PushSubscription to a mock push service on 127.0.0.1: VAPID JWT verified (ES256, `k` = session key, `aud` = push origin, `exp`), PushVerification decrypted (RFC 8291 aes128gcm, independent Python receiver `webpush_crypto.py`), verification code accepted, new mail arrives as an encrypted `EmailPush` with from and subject, wrong code refused, destroy |
| `webpush_url_policy` | The test switch opens loopback only: private and plain-http public push URLs are still refused |
| `ops_history_survives_restart` | After the per-minute store write, a server restart keeps the counted traffic in the 1h series |
| `neg_jmap_wrong_password`, `neg_imap_wrong_password`, `neg_smtp_wrong_password` | Wrong passwords are refused (run last, so a fail2ban-style block cannot affect other tests) |

The normal-mode server runs with `XPLORESUITE_TEST_PUSH_LOOPBACK=1`, a test-only switch that lets
PushSubscription URLs point at 127.0.0.1 (see `docs/web-push.md`); nothing else changes.

TLS uses the server's built-in self-signed certificate; the client does not
verify it (localhost test only).

## How the server is set up

1. **Bootstrap mode** (no `config.json` yet). `STALWART_RECOVERY_ADMIN` pins a
   generated temporary admin, so no password is printed.
   `STALWART_RECOVERY_MODE_BIND=127.0.0.1` and `STALWART_RECOVERY_MODE_PORT`
   put the setup listener on the HTTP port. `x:Bootstrap/get` then
   `x:Bootstrap/set` (POST `/jmap/`, capability `urn:xploresuite:jmap`) sets the
   RocksDB data store and log folder inside the run folder, the hostname
   `mail.e2e.xploresuite.test`, the domain `e2e.xploresuite.test`, no ACME
   and no DKIM. The response holds the permanent `admin@e2e.xploresuite.test`
   password. The server writes `config.json` and is stopped.
2. **Recovery mode** (`STALWART_RECOVERY_MODE=1`). Only the setup listener
   runs, and default listeners have not been created yet (they are created on
   the first normal start, and only when none exist). `x:NetworkListener/set`
   creates our five listeners on 127.0.0.1 with `socketReuseAddress`. The same
   request points `x:DnsResolver` at the sink, empties the `x:Asn` lists and
   clears `x:SpamSettings.spamFilterRulesUrl`. `x:Application/set` disables
   the admin web UI application, so its bundle is not fetched again.
3. **Normal mode.** As `admin@…`: `x:Domain/query` + `x:Domain/get` find the
   domain, then `x:Account/set` creates `alice` and `bob` (password
   credentials, role User) and `x:OAuthClient/set` registers `xploresuite-web`
   (redirect URIs `http://127.0.0.1:<port>/webmail/oauth/callback` and
   `/webmail/`; scopes mail, contacts, calendars, files), the same shape as the
   dev stack's client.

`STALWART_PUBLIC_URL` is `http://127.0.0.1:<http port>`, so every URL in the
JMAP session and OAuth responses points back at the test listener; the client
refuses to follow any other host.

## Outbound traffic

The server gets `HTTP(S)_PROXY`/`ALL_PROXY` pointing at a small sink on
127.0.0.1 (base+9) that records each request and answers 403; its DNS
resolver points at the same port over UDP, where queries are recorded and
answered REFUSED. The run prints what the sink caught. Expected:

    CONNECT github.com:443 (x2)

That is the admin web UI bundle
(`https://github.com/stalwartlabs/webui/releases/download/v2/webui.zip`),
which Stalwart inserts and fetches on every start while no Application object
exists: once in bootstrap mode and once in recovery mode, before the test can
disable it. Nothing leaves the machine, and no test depends on it. With
everything routed to 127.0.0.1, no LuLu alert is expected for these runs.

## Where things go

Each run makes a new folder (old runs are never deleted):

    run/test/<YYYYmmdd-HHMMSS>/
      config.json        data store pointer written by bootstrap
      credentials.env    generated passwords (mode 600, never printed)
      data/              RocksDB
      logs/              Stalwart's own log (stalwart.log.<date>, UTC)
      server.out         server stdout/stderr, one section per start
      tmp/               TMPDIR for the server

`run/` is gitignored.
