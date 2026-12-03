# Ops dashboard, live tracing and Web Push: changes to upstream files

Branch `ops-dashboard-push`. All new logic lives in **new files** (our own AGPL-3.0-only code);
upstream files only get the hook lines listed here, each marked with an `XploreSuite` comment so
`tools/port-upstream` conflicts are easy to resolve. Design and API: `docs/dashboard.md`,
`docs/web-push.md`.

## New files (ours)

| Path | What |
|---|---|
| `crates/xs-telemetry/` | Dependency-free crate: metric catalogue, ring buffer, sample storage format, series aggregation (1h/24h/7d, multi-node), trace event model, filters, secret redaction. 27 unit tests. |
| `vendor/stalwart/crates/common/src/telemetry/xs_ops/{mod,events,sysstat}.rs` | Telemetry subscriber, 10 s sampler, per-minute persistence in the data store (7-day retention), event-to-metric mapping, host/process stats. |
| `vendor/stalwart/crates/http/src/api/xs_ops.rs` | `/api/xs/ops/info`, `/api/xs/metrics/{series,latest}`, `/api/xs/tracing/{recent,live}` (SSE). |
| `vendor/stalwart/crates/utils/src/xs_push.rs` | Test-only switch `XPLORESUITE_TEST_PUSH_LOOPBACK=1`: allows loopback PushSubscription URLs (e2e mock push service). |
| `vendor/webui/src/features/xsDashboard/`, `vendor/webui/src/features/xsTracing/` | Admin pages Dashboard and Live tracing. |
| `vendor/bulwark/lib/xploresuite/`, `vendor/bulwark/components/xploresuite/` | Direct (relay-free) Web Push module, texts, settings rows, tests. |
| `vendor/bulwark/public/xs-sw.js`, `vendor/bulwark/public/xs-push-logic.js` | Service worker for direct push and its pure logic. |
| `vendor/bulwark/scripts/lite/smoke/xs-push.spec.ts`, `playwright.xs-push.config.ts` | Playwright test (real Chromium, pushes delivered over CDP). |
| `tests/e2e/ops_push_tests.py`, `tests/e2e/webpush_crypto.py` | e2e tests and the independent RFC 8291 / VAPID receiver. |

## Hook lines in upstream files

### vendor/stalwart (also recorded in `vendor/stalwart/MODIFICATIONS.md`)

| File | Change |
|---|---|
| `crates/common/Cargo.toml`, `crates/http/Cargo.toml` | dependency `xs-telemetry = { path = "../../../../crates/xs-telemetry" }` |
| `Cargo.lock` | the `xs-telemetry` package entry |
| `crates/common/src/telemetry/mod.rs` | `pub mod xs_ops;`; `Collector::union_interests(xs_ops::interests())` after both `set_interests` calls; the reload loop keeps the `xs-ops` subscriber |
| `crates/services/src/lib.rs` | `common::telemetry::xs_ops::spawn(inner.clone());` next to the other background services |
| `crates/http/src/api/mod.rs` | `pub mod xs_ops;`, the `XsOpsApi` import and the `"xs" =>` route arm |
| `crates/utils/src/lib.rs` | `pub mod xs_push;` |
| `crates/jmap/src/push/set.rs` | `validate_push_url`: loopback URLs accepted only when the test switch is set |
| `crates/services/src/state_manager/http.rs` | `build_push_client`: `OutboundPolicy::Trusted` only when the test switch is set, else unchanged `PublicOnly` |

The test switch never changes behaviour unless the environment variable is exactly `1`; release
packaging and the systemd/launchd units do not set it. With it set, only `127.0.0.1`/`[::1]` URLs
are added to what PushSubscription accepts (`webpush_url_policy` e2e test).

### vendor/webui

| File | Change |
|---|---|
| `src/extensions/pages.ts` | registers the two pages |
| `src/data/session.ts` | `setSchema(withXsNavigation(schema))`: navigation entries for Dashboard and Live tracing |

### vendor/bulwark

| File | Change |
|---|---|
| `lib/web-push.ts` | entry points into `lib/xploresuite/direct-push.ts` (enable, disable, sign-out, drop-all, status, re-sync) when direct mode applies; `IS_LITE` guard relaxed for direct builds |
| `lib/app-update.ts` | Lite mount read at runtime; service worker URL `xs-sw.js` in direct builds (it loads upstream `sw.js`) |
| `lib/sign-out-cleanup.ts` | also clears the `xs-direct-push-v1` cache |
| `lib/jmap/client.ts`, `lib/jmap/client-interface.ts` | optional `keys` (RFC 8291 p256dh/auth) on PushSubscription create |
| `components/settings/notification-settings.tsx` | direct-mode rows (server push, preview switch) instead of the relay chooser |
| `components/push-notification-prompt.tsx` | prompt also offered in direct mode; settings sync hook |

### tests

| File | Change |
|---|---|
| `tests/e2e/e2e.py` | loads `ops_push_tests.py`; starts the normal-mode server with the test push switch; reserves port base+8 for the mock push service |
| `tests/run-all.sh` | new `xs-unit` section |
