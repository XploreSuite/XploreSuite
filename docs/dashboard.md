# Admin dashboard and live tracing (XploreSuite, AGPL-3.0-only)

XploreSuite's own server metrics dashboard and live event tracing for administrators. Upstream
Stalwart ships these only as Stalwart Enterprise (proprietary) code, which XploreSuite removed
(see `webui-enterprise-removal.md`). Everything here is new code written for XploreSuite from the
AGPL parts of Stalwart and public standards; see "Clean-room statement" at the end.

## Pieces

| Piece | Where |
|---|---|
| Pure logic: metric catalogue, sample encoding, ring buffers, bucketing and node aggregation, trace filters, secret redaction (no dependencies, unit tested) | `crates/xs-telemetry` |
| Server: sampler, event subscriber, recent-event buffer, persistence | `vendor/stalwart/crates/common/src/telemetry/xs_ops/` |
| Server: HTTP routes `/api/xs/...` | `vendor/stalwart/crates/http/src/api/xs_ops.rs` |
| Admin UI: Dashboard and Live tracing pages | `vendor/webui/src/features/xsDashboard/`, `vendor/webui/src/features/xsTracing/` |
| Tests | `cargo test` in `crates/xs-telemetry`; `tests/e2e/e2e.py` (`ops_*` tests) |

## HTTP API

All routes live under `/api/xs/`, next to Stalwart's own `/api/...` management routes, and take
the same credentials (`Authorization: Bearer <OAuth access token>` as the admin UI sends, or
`Basic`). Every route is admin-only:

| Route | Permission |
|---|---|
| `GET /api/xs/ops/info` | `sysMetricsGet` |
| `GET /api/xs/metrics/series` | `sysMetricsGet` |
| `GET /api/xs/metrics/latest` | `sysMetricsGet` |
| `GET /api/xs/tracing/recent` | `sysTracerGet` |
| `GET /api/xs/tracing/live` | `sysTracerGet` |

Errors use Stalwart's usual `application/problem+json` body (401 without credentials, 403
without the permission, 404 unknown route, 400 bad parameter, 429 too many live sessions).
Timestamps are Unix seconds (UTC). All numbers are JSON numbers; a missing value is `null`.

### `GET /api/xs/ops/info`

```json
{
  "node": { "id": 1, "hostname": "mail.example.org", "version": "1.2.2",
            "startedAt": 1764750000, "uptime": 3600 },
  "nodes": [ { "id": 1, "hostname": "mail.example.org", "lastSeen": 1764753600, "self": true } ],
  "sampleInterval": 10,
  "persistInterval": 60,
  "retentionDays": 7,
  "ranges": ["1h", "24h", "7d"],
  "webPush": { "enabled": true, "vapidPublicKey": "BNc...base64url..." },
  "tracing": { "maxSessions": 8, "maxSessionSeconds": 3600, "bufferSize": 2000 },
  "metrics": [
    { "id": "mail.received", "kind": "counter", "unit": "count", "group": "mail",
      "label": "Messages received", "aggregate": "sum" }
  ]
}
```

`nodes` lists every node that stored a sample in the last 10 minutes (from the shared data
store), so in a cluster the UI can offer a node picker. `kind` is `counter` (events per step) or
`gauge` (a level). `unit` is `count`, `bytes`, `percent` or `ratio`. `aggregate` says how nodes
are combined for "all nodes": `sum`, `max` (cluster-wide values every node reports alike, such as
the shared queue) or `avg`.

### Metric catalogue

| id | kind | unit | group | what |
|---|---|---|---|---|
| `mail.received` | counter | count | mail | messages accepted from other servers over SMTP |
| `mail.submitted` | counter | count | mail | messages sent by signed-in users (submission) |
| `mail.delivered.local` | counter | count | mail | messages stored in local mailboxes |
| `mail.delivered.remote` | counter | count | mail | successful deliveries to remote servers |
| `mail.deferred` | counter | count | mail | temporary delivery failures (will retry) |
| `mail.bounced` | counter | count | mail | permanent delivery failures |
| `mail.rejected` | counter | count | mail | messages/recipients refused during the SMTP session |
| `spam.rejected` | counter | count | security | messages refused or discarded by the spam filter |
| `spam.junk` | counter | count | security | messages delivered to Junk |
| `auth.success` | counter | count | security | successful sign-ins (all protocols) |
| `auth.failed` | counter | count | security | failed sign-ins |
| `security.banned` | counter | count | security | IP addresses banned (auth, abuse, scan, loiter) |
| `security.blocked` | counter | count | security | connections refused from blocked IPs |
| `queue.size` | gauge | count | queue | messages in the outbound queue (cluster-wide) |
| `conn.smtp` `conn.imap` `conn.pop3` `conn.http` `conn.sieve` | gauge | count | connections | open inbound connections per protocol |
| `conn.smtp_out` | gauge | count | connections | open outbound SMTP connections |
| `sys.cpu` | gauge | percent | health | server process CPU (100 = one core) |
| `sys.load1` | gauge | ratio | health | 1-minute load average of the host |
| `sys.mem.rss` | gauge | bytes | health | server process resident memory |
| `sys.mem.total` | gauge | bytes | health | host memory |
| `sys.disk.total` `sys.disk.free` | gauge | bytes | health | file system of the data directory |
| `storage.used` | gauge | bytes | health | mailbox storage used by all accounts (quota usage, cluster-wide) |

### `GET /api/xs/metrics/series?range=1h|24h|7d&node=self|all|<id>`

`range` default `1h`; `node` default `self` (the node answering). Steps: 1h = 60 s (60 points),
24h = 300 s (288 points), 7d = 1800 s (336 points).

```json
{
  "range": "1h", "step": 60, "from": 1764750000, "to": 1764753600,
  "node": "self", "nodes": [1],
  "timestamps": [1764750000, 1764750060],
  "series": { "mail.received": [0, 2], "queue.size": [1, null] },
  "summary": { "mail.received": { "current": 12, "previous": 8 },
               "queue.size": { "current": 1, "previous": 0 } }
}
```

`timestamps[i]` is the start of bucket `i`. Counter values are the number of events in the
bucket; gauge values are the average in the bucket. `summary.current` is the total over the range
(counters) or the latest value (gauges); `previous` is the same for the range before (counters) or
the value at the start of the range (gauges), `null` when there is no data, so the UI can show a
change.

### `GET /api/xs/metrics/latest`

The newest 10-second sample of the answering node: `{ "node": 1, "ts": 1764753600,
"values": { "conn.imap": 3, ... } }`. Counter values here are events in the last 10 s.

### Live tracing

Events are the server's own trace events (the same ones its log tracer writes): every event of
level `info` and above, plus the lower-level events that feed a dashboard counter (for example
`spam.classify`), after secret redaction. Each event:

```json
{
  "id": 1042, "ts": 1764753600, "node": 1, "level": "info",
  "type": "auth.failed", "text": "Authentication failed",
  "keys": { "accountName": "alice", "remoteIp": "127.0.0.1", "details": "..." },
  "span": { "type": "imap.connection-start", "keys": { "remoteIp": "127.0.0.1" } }
}
```

Filters (query parameters, all optional, combined with AND):

| Parameter | Meaning |
|---|---|
| `type` | comma list of event types; an entry ending in `*` is a prefix (`smtp.*`, `auth.*`) |
| `level` | minimum level: `debug`, `info`, `warn`, `error` |
| `account` | account name or id, exact, case-insensitive (event or span keys) |
| `ip` | IP address or prefix (`192.168.`, `2001:db8:`) of `remoteIp` / `ip` (event or span keys) |
| `q` | case-insensitive text anywhere in the event |

Redaction: values of keys that can carry secrets or raw protocol data (`contents`, `key`,
`headers`, `script`, `value`, and URL query strings in `url`, `path`, `query`) are replaced with
`"[redacted]"`; any value that contains an authorisation credential (`Bearer ...`, `Basic ...`,
`AUTH PLAIN ...`, `password=...`, `token=...`, `code=...`, `secret`) has that part replaced.

- `GET /api/xs/tracing/recent?limit=200&<filters>`: the newest matching events from the node's
  in-memory buffer (2,000 events), oldest first: `{ "node": 1, "events": [...], "dropped": 0 }`.
- `GET /api/xs/tracing/live?backfill=50&<filters>`: `text/event-stream` (Server-Sent Events).
  Read it with `fetch()` and a stream reader (it needs the `Authorization` header, which
  `EventSource` cannot send). Messages:
  - `event: hello` / `data: {"node": 1, "maxSeconds": 3600}` first, so the client knows which
    node it is connected to (preceded by `retry: 5000`)
  - then up to `backfill` buffered events, then live ones, each `event: trace` /
    `data: <event JSON>`
  - `event: lagged` / `data: {"dropped": n}` when the client was too slow and events were skipped
  - `event: end` / `data: {"reason": "max-duration"}` before the server closes the stream after
    one hour; reconnect to continue
  - a `: keepalive` comment every 15 s
  At most 8 live sessions per node; the 9th gets 429.

Cluster: each node traces its own events and keeps its own buffer. `node=<id>` on the tracing
routes is answered only by that node (another node answers 409 with
`{"servingNode": <id>}`), so the UI shows which node it is connected to.

## Storage and retention

- In memory, per node: 10-second samples for the last hour (360) and 60-second samples for 7 days
  (10,080); recent events 2,000. Fixed sizes, allocated once.
- In the data store: one 60-second sample per node (about 0.3 KB), under the `TelemetryMetric`
  subspace with the key prefix `xs` + 0x01 (node id and time in the key), kept 7 days and purged hourly.
  On start a node reloads its own last 7 days, so a restart keeps the charts. `node=all` and other
  nodes' series are read from the store, so they work in a cluster with a shared data store.

## Clean-room statement

The upstream Stalwart Enterprise dashboard, tracing and metrics-store code (SEL-licensed) was
**not** read, copied, ported or translated. Nobody working on this feature opened anything under
`quarantine/`, anything in `/Users/mithun/Projects/xploresuite-upstream/` (no SEL-headed files,
no `*.sel.*` files, no enterprise folders, in neither `stalwart` nor `webui`), or the upstream git
history of those files. No web search was used for the design. The upstream routes
`/api/token/{tracing,metrics}` and `/api/live/{tracing,metrics}` were seen only as the
"Enterprise feature" stubs in the AGPL `http/src/api/mod.rs`; our API lives in its own `/api/xs/`
namespace, with its own shapes (this document) and its own storage format.

What was read, all AGPL or MIT/Apache code already in this repository, or public standards:

- Server (`vendor/stalwart`, AGPL-3.0, after the enterprise strip): `crates/trc` (collector,
  subscriber builder, event/key/level types, metric types), `crates/common/src/telemetry/**`
  (tracer setup, log/OTel/Prometheus/webhook tracers, metrics), `crates/store` (key-value API,
  subspaces, batches, iteration, counters), `crates/http/src/api/mod.rs` and the auth helpers,
  `crates/http-proto` (responses, streaming bodies), `crates/services` (background services,
  push state manager, RFC 8291 encryption), `crates/jmap/src/push/*`, `crates/common/src/network/webpush.rs`,
  `crates/common/src/manager/defaults.rs`, `crates/utils` (URL params, outbound policy),
  `crates/smtp` and `crates/common` queue helpers, `crates/registry` (permission enum), the admin
  schema `resources/schema/schema_oss.json.gz` (layout names and links only).
- Admin UI (`vendor/webui`, AGPL-3.0): `src/**` (page registry, navigation, session, `apiFetch`,
  SSE helper, formatting, components), `package.json`, `eslint.config.js`, `tsconfig.app.json`,
  `vite.config.ts`, `.prettierrc`; type definitions of `recharts` and `lucide-react` (MIT/ISC).
- Webmail (`vendor/bulwark`, AGPL-3.0): its own Web Push code and settings, service worker, JMAP
  client (see `docs/web-push.md`).
- This repository's docs and scripts (`README.md`, `UPSTREAM.md`, `tests/**`, `tools/build-*.sh`,
  `docs/*`), and the `libc` crate source in the local cargo registry (for `getrusage`,
  `getloadavg`, `statvfs`, `proc_pidinfo`).
- Standards: Server-Sent Events (WHATWG HTML), RFC 8030 (Web Push), RFC 8291 (message encryption,
  including its Appendix A test vector), RFC 8292 (VAPID), RFC 8188, RFC 5869 (HKDF), RFC 7515/7518
  (JWS, ES256), FIPS 197 (AES), NIST SP 800-38D (GCM), SEC 1 / FIPS 186 (P-256, ECDSA), RFC 8620
  and draft-ietf-jmap-emailpush (PushSubscription, PushVerification).
