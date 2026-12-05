# Outbound connections (egress)

**Rule:** a fresh XploreSuite install makes no outbound connection to a third-party service on its
own, except what running a mail server inherently needs: DNS, SMTP delivery (with MTA-STS, DANE and
the mail-protocol reports that go with it), ACME certificate issuance when the operator turns it on,
and the browsers' own Web Push endpoints. Everything else is bundled (with a verified licence, see
`docs/third-party-data.md`), served from the XploreSuite server itself, or off until an operator
points it at a URL they choose.

`tests/egress-check.sh` enforces this (fail-closed): it collects every http(s)/ws(s) host in upstream-derived
runtime code and in the built artifacts, and fails on any host not classified in
`tests/egress-allowlist.txt`, on any removed upstream download address that reappears in an artifact,
and on a Bulwark bundle whose defaults allow third-party traffic.

## Endpoint register

Decision: **bundled** (data shipped in our artifact), **own server** (served by XploreSuite itself),
**off** (code present, disabled by default, operator may enable with a URL of their choosing),
**opt-in** (upstream already off by default; operator feature), **necessary** (inherent to a mail
server), **not shipped** (code not in any artifact we ship).

| # | Endpoint | Where | Purpose | Upstream behaviour | Decision | Evidence |
|---|---|---|---|---|---|---|
| 1 | `github.com/stalwartlabs/spam-filter/releases/latest/download/spam-filter-rules.json.gz` | Stalwart `SpamSettings.spamFilterRulesUrl` default (`registry/src/schema/structs_impl.rs`), schema `resources/schema/schema_oss.json.gz` | Spam rules, DNSBL list, tags, lookup keys | Fetched by a task at first normal start (no rules yet) | **bundled**: `builtin:spam-filter-rules` (stalwartlabs/spam-filter v3.0.5, MIT OR Apache-2.0, embedded gzip 22 KB). Operator may set an own URL. | default changed; `egress-check` denies the address in the binary |
| 2 | `openphish.com/feed.txt`, `data.phishtank.com/data/online-valid.csv.gz`, `disposable.github.io/.../domains_mx.txt`, `gist.githubusercontent.com/okutbay/...` | HttpLookup objects inside the spam rules package (`data/spam-filter/lists/http_lists.toml`) | Phishing URL feeds, free/disposable mail domains | Downloaded every 6 h to 30 days once the rules are installed | **off**: `enable = false` in the bundled rules; URLs kept so an operator can enable or repoint them. Rules using them never fire while off. | `data/spam-filter/XPLORESUITE.md` |
| 3 | `github.com/sapics/ip-location-db/releases/download/latest/{origin-asn,user-country}-ipv{4,6}.csv` | Stalwart `defaults.rs` ASN/Geo defaults | IP to ASN and country for spam scoring and logs | Fetched on first lookup and every 24 h | **bundled**: `builtin:asn` (IPtoASN, PDDL v1.0, 9.0 MB gz) and `builtin:geo` (DB-IP Lite Country, CC BY 4.0, 4.5 MB gz), embedded; the 24 h refresh re-reads the embedded copy. Operator may list own URLs. | `data/ipdata/README.md`; `egress-check` denies the address |
| 4 | URL-shortener hosts in received mail (bit.ly etc., list `url-redirectors`) | Stalwart spam filter `maxRedirectUrls` (default 10) | Resolves shortened links in incoming mail with HTTP requests | Up to 10 requests per message to the shorteners named in the mail | **off**: default `maxRedirectUrls` 0 (registry default and admin schema). Operator may raise it. | `structs_impl.rs`, `schema_oss.json.gz` |
| 5 | DNSBL zones: `zen.spamhaus.org`, `dbl.spamhaus.org`, `bl.spamcop.net`, `b.barracudacentral.org`, `multi.surbl.org`, `hashbl.surbl.org`, `multi.uribl.com`, `bl.score.senderscore.com`, `rep.mailspike.net`, `list.dnswl.org`, `dwl.dnswl.org`, `bl.blocklist.de`, `bip.virusfree.cz`, `*.spameatingmonkey.net`, `ebl.msbl.org` | Spam rules package (`rules/dnsbl.toml`) | Reputation of sending IPs, domains and URLs in inbound mail | DNS queries while scoring inbound mail | **necessary (DNS)**, kept on. These are DNS lookups through the configured resolver, not HTTP. Note for operators: some lists (Spamhaus, URIBL, SURBL) limit free use and refuse queries from public resolvers; each can be disabled in Settings > Spam filter > DNSBL. | flagged for a later decision, see "Open points" |
| 6 | `github.com/stalwartlabs/webui/releases/download/v2/webui.zip` | Stalwart `defaults.rs` default `Application` | Admin web UI bundle | Downloaded at first start | **own build, embedded**: `embedded://xploresuite-web` (the console is part of the web app; stored upstream and `embedded://xploresuite-admin` URLs are served it) | `DENY` in `tests/egress-check.sh` holds `github.com/stalwartlabs/webui/releases`; the web app zip is scanned too |
| 7 | `github.com/stalwartlabs/stalwart/releases/latest/download` | upstream `install.sh` (was `server/install.sh`) | Installs the upstream (enterprise) binary | Operator runs it | **not shipped, not in the tree**: removed by `tools/strip-stalwart-enterprise.sh` (step 3c) on every port; the old copy is kept outside git in `quarantine/stalwart-upstream-unused/` (2026-12-03) | strip step 3c; `server/MODIFICATIONS.md` |
| 8 | `public.pyzor.org:24441` | Stalwart `SpamPyzor` default | Pyzor digests | Off by default upstream | **opt-in** (unchanged) | `structs_impl.rs` `enable: false` |
| 9 | `keys.openpgp.org` and operator HKP servers, WKD at recipient domains | Stalwart encryption gateway key discovery | Finds recipients' OpenPGP keys | `gatewayEnable: false` by default | **opt-in** (unchanged) | `structs_impl.rs` `gateway_enable: false` |
| 10 | `acme-v02.api.letsencrypt.org` | ACME provider default; setup wizard "request TLS certificate" | Certificates | When the operator enables ACME | **necessary** | |
| 11 | Remote domains' MTA-STS policy hosts (`mta-sts.<domain>`), TLS-RPT/DMARC report addresses, MX hosts | Stalwart SMTP outbound | Mail delivery and its reports | On delivery | **necessary** | |
| 12 | OAuth client metadata documents (CIMD), OIDC providers, webhooks, MTA hooks, Milter, OpenTelemetry, S3/Azure/Elastic/Meili stores, HTTP lookups the operator adds | Stalwart | Operator integrations | Only when configured | **opt-in** | |
| 13 | Browser push services (FCM, Mozilla autopush, Apple Web Push) | Stalwart JMAP PushSubscription delivery (`services/src/state_manager/http.rs`, RFC 8291 encryption in `ece.rs`, VAPID when a key is set) | Push to devices of clients that register one | Only for clients that create a PushSubscription | **necessary** (the only external hop of Web Push) | see "Push" |
| 14 | `notifications.relay.bulwarkmail.org` | Bulwark `lib/push-relays.ts` | Bulwark's hosted Web Push relay | No longer a default anywhere: reached only if a build sets `NEXT_PUBLIC_PUSH_RELAY_URL` to it. **Lite: never used**, Lite has no service worker and `isWebPushSupported()` is false | **off** (dead in Lite; `noThirdPartyTraffic: true` also refuses it) | `lib/web-push.ts:499-503` |
| 15 | `telemetry.bulwarkmail.org`, `version.telemetry.bulwarkmail.org` | Bulwark `lib/telemetry`, `lib/version-check` | Usage heartbeat, version check | Server-side routes (`app/api/admin/telemetry`, `app/api/system/update-status`); no default endpoint, reached only if an operator sets one | **not shipped** (server routes are removed from Lite) and **off** (`noThirdPartyTraffic`) | Lite `prepare.mjs` removes server trees |
| 16 | `extensions.bulwarkmail.org`, `connector.bulwarkmail.org` | Bulwark admin marketplace, connector | Extension directory | Server admin pages; no default directory (`EXTENSION_DIRECTORY_URL` unset = marketplace off) | **not shipped** in Lite; **off** | as above |
| 17 | `api.mymemory.translated.net` | Bulwark `app/api/translate` | Translate a message | Server route | **not shipped** in Lite; **off** | as above |
| 18 | `icons.duckduckgo.com` | Bulwark `app/api/favicon` | Sender favicons | Server route | **not shipped** in Lite; **off** (`senderFaviconsAllowed()` false) | as above |
| 19 | `openpgpkey.<recipient domain>` (WKD), contact photo URLs, plugin avatars (Gravatar...), remote images in mail | Bulwark client | Key lookup, avatars, external content | Allowed unless `noThirdPartyTraffic` | **off**: `noThirdPartyTraffic: true` in the Lite `config.json` (read-only in the bundle) **and** a page CSP: `connect-src 'self'`, `img-src 'self' data: blob:`, `font-src 'self' data:` | `egress-check` asserts both |
| 20 | `www.google.com/maps`, docs links, `randomuser.me`/`img.freepik.com` (mock data), `redirector.gvt1.com` (desktop spell dictionaries) | Bulwark | Links the user clicks; demo/desktop only | Never fetched by Lite | **link / not shipped** | allowlist |
| 21 | `raw.githubusercontent.com/ibisjp/ibis-office/main/docs/resource-list.txt` | ibis `ibis-office-shell/src/resource_list.rs` | List of slide transition sounds | Browser build fetched it on demand | **own server**: browser build reads `assets/resources/resource-list.txt` beside the page; the 18 sounds (CC0 / AGPL) are in the office zip | `egress-check` denies the address in the wasm and office zip |
| 22 | `raw.githubusercontent.com/.../docs/font-list.txt` and `ibisjp.github.io/ibis-office/fonts/...` | ibis `font_setup.rs`; PDF export fallback font | Fonts for Setup and the PDF fallback (BIZ UD Gothic/Mincho) | Fetched on demand | **own server**: `assets/resources/font-list.txt` plus BIZ UDGothic, BIZ UDMincho, Add Character_GJMincho (SIL OFL 1.1) in the office zip. IPAmj Mincho not bundled (size, see `data/office-resources/README.md`). | as above |
| 23 | `raw.githubusercontent.com/ibisjp/ibis-office/main/version.txt`, GitHub releases | ibis `update.rs` | Desktop auto-update | Desktop apps only | **not shipped**: `#[cfg(not(target_family = "wasm"))]`, absent from the web build | `egress-check` (wasm strings) |
| 24 | `www.eci.org`, `github.com/ibisjp/ibis-office`, `www.digital.go.jp` | ibis about / CMYK / machine-readability panels | Links opened by the user | Never fetched | **link** | allowlist |
| 25 | `sievepad.com` | Admin UI (`web/admin`, `src/lib/sievepad.ts`, Sieve script editor) | Debug a Sieve script in a third-party web tool | Only when an administrator clicks "Debug" and confirms the warning dialog; the script is handed to a new sievepad.com tab | **link / user action** (no automatic traffic). Candidate for hiding in a later branding pass if scripts must never leave the server. | `egress-check` (web app zip) |
| 26 | `license.stalw.art/trial` (and the `stalw.art/compare` link beside it) | Admin UI (`web/admin` `components/common/EnterpriseUpsell.tsx`, opened from `Sidebar.tsx` / `DynamicList.tsx`) | Upstream enterprise trial link | The dialog opens only from enterprise-locked items; never fetched | **removed** (2026-12-03): `tools/strip-webui-enterprise.sh` (step 3b) replaces the dialog with a component that renders nothing and stops if any `license.stalw.art` link is left; the host is no longer in `tests/egress-allowlist.txt` | `egress-check` (source and web app zip: the host now fails) |

## Push

What exists:

- **Stalwart** implements JMAP push (RFC 8620 PushSubscription) and delivers each push itself to
  the subscription URL, encrypted per RFC 8291 when the client gives `keys`, and signed with VAPID
  (RFC 8292) when an operator sets a Web Push key (`Jmap.webPushKey`); it then advertises
  `urn:ietf:params:jmap:webpush-vapid` with the public key. So server-side, direct Web Push to the
  browser's push service needs no relay; the browser push service is the only external hop.
- **Bulwark Lite** does not do Web Push at all: Lite registers no service worker
  (`components/service-worker-registration.tsx`) and `isWebPushSupported()` returns false when
  `IS_LITE` (`lib/web-push.ts:499-503`). The bulwarkmail.org relay is therefore never contacted from
  our bundle. Live updates while the webmail is open use JMAP EventSource on our own server
  (`lib/jmap/client.ts` `getEventSourceUrl`), which keeps working.
- **Bulwark (server build)** pushes through a relay that holds the VAPID key, answers the
  PushVerification and forwards to the browser. It does not use Stalwart's `webpush-vapid` capability.

Background notifications with the tab closed therefore need new client work, not configuration:
register a service worker in Lite; subscribe with Stalwart's VAPID public key from the session;
create the PushSubscription with the browser endpoint and `keys`; receive the encrypted
PushVerification in the worker and hand the code to the page; handle raw `StateChange` /
`EmailPush` payloads in the worker; and replace the notification previews, which in Bulwark come from
the server route `/api/push/preview` that Lite does not have. On the server, a VAPID key has to be
generated at first start. That is a feature of its own and is tracked as a follow-up (see "Open
points"); nothing in this change sends push traffic to a third party.

## Patched upstream files

| Component | File | Change |
|---|---|---|
| stalwart | `crates/common/src/manager/mod.rs` | `builtin:<name>` resources (`asn`, `geo`, `spam-filter-rules`) embedded with `include_bytes!` and served by `fetch_resource` without network |
| stalwart | `crates/common/src/manager/defaults.rs` (ASN/Geo constants and the `Asn` default only) | default ASN/Geo URLs are `builtin:asn` / `builtin:geo` |
| stalwart | `crates/registry/src/schema/structs_impl.rs` (`SpamSettings`, generated file) | default `spamFilterRulesUrl` = `builtin:spam-filter-rules`; default `maxRedirectUrls` = 0 |
| stalwart | `resources/schema/schema_oss.json.gz`, `schema_oss.json.sha256` | the same two defaults in the schema the admin UI reads; hash recomputed (base64url SHA-256 of the gzip) |
| stalwart | `install.sh` | removed from `server` (first moved to `.upstream-unused/`, then out of the tree on 2026-12-03, copy in `quarantine/stalwart-upstream-unused/`); strip step 3c removes it on ports |
| webui | `components/common/EnterpriseUpsell.tsx` | the enterprise upsell dialog renders nothing (no `license.stalw.art` trial link); strip step 3b |
| bulwark | `scripts/lite/lib.mjs` | `noThirdPartyTraffic` defaults to true in the Lite `config.json`; the Stalwart-target entry page gets the no-third-party CSP fence (own origin, or the pinned JMAP origin) |
| ibis-office | `crates/ibis-office-shell/src/resource_list.rs`, `font_setup.rs` | in the browser build the default list addresses are `assets/resources/{resource,font}-list.txt` beside the page; the GitHub address is only compiled into desktop builds |
| spam-filter (new vendor) | `lists/http_lists.toml` | all four HTTP lists `enable = false` |

New in-tree data and tools: `data/spam-filter/` (snapshot, `XPLORESUITE.md`), `data/ipdata/`,
`data/office-resources/`, `tools/build-ipdata.py`, `tools/stage-office-resources.py`,
`tests/egress-check.sh`, `tests/egress-allowlist.txt`, `docs/third-party-data.md`.

## Build steps that matter for egress

1. Server: nothing extra; the data is embedded at compile time.
2. Bulwark Lite: build as before; `noThirdPartyTraffic` is now on unless `LITE_NO_THIRD_PARTY_TRAFFIC=false`.
3. Office: after `tools/build-office-wasm.sh --release`, run `tools/stage-office-resources.py`, then
   `tools/package-office.sh` (it already zips `www/assets/`).
4. `tests/egress-check.sh` with the artifact paths (see its header). The default zips are the
   packaged ones: `build/web/xploresuite-web.zip` (with the admin console) and
   `build/web/xploresuite-office.zip`; set `EGRESS_BULWARK_ZIP` / `EGRESS_OFFICE_ZIP` to check
   other files (`EGRESS_ADMIN_ZIP` is scanned only if such a file exists, for earlier builds).

## Refreshing bundled data

- IP data: `data/ipdata/README.md` (monthly DB-IP release; IPtoASN is updated hourly).
- Spam rules: `data/spam-filter/XPLORESUITE.md`.
- Fonts: `data/office-resources/README.md`.

## Verification (2026-12-03)

- Sizes: server binary 95.2 MB to 108.9 MB (+13.6 MB: IP tables 13.5 MB, spam rules 22 KB);
  office zip 41.9 MB to 51.9 MB (+10.0 MB: fonts and sounds, 16.8 MB uncompressed), under the
  100 MiB application limit; Bulwark Lite zip 29.1 MB (unchanged size).
- `tests/egress-check.sh` passes on the source and on all four artifacts (265 hosts, all classified);
  the pre-change binary, wasm and zips fail it (sapics and spam-filter release addresses, the GitHub
  list address in the wasm, `noThirdPartyTraffic` false, no CSP fence, no local lists).
- Runtime: a fresh data dir taken through the setup wizard API, a recovery-mode start (listeners on
  127.0.0.1:28080/28025 only) and 2 minutes of normal operation, sampled with `lsof` every 2 s.
  The only outbound TCP was `github.com:443` for the admin web UI zip (#6, replaced by the branding
  work) at each start. Apart from that, only UDP sockets of the system DNS resolver. The log shows
  `builtin:asn` and `builtin:geo` loaded (88 ms / 67 ms) and the spam rules installed from
  `builtin:spam-filter-rules` (68 rules, 18 DNSBLs, 433 tags, 4 HTTP lists, all disabled).

## Open points

- **Admin web UI download** (#6): done on the integration branch (2026-12-03). The admin UI is part of
  the embedded web app (`web/admin` inside `web/`); `DENY` in `tests/egress-check.sh` holds
  `github.com/stalwartlabs/webui/releases` (the download path; the binary keeps only the prefix
  `https://github.com/stalwartlabs/webui/` to recognise and replace old stored URLs).
- **Web Push for the webmail** with the tab closed: tracked follow-up feature (decided 2026-12-03:
  to be built later), as described under "Push" (Lite service worker, Stalwart VAPID key generated
  at first start).
- **DNSBLs** (#5): decided 2026-12-03: kept on by default; `docs/deployment.md` ("DNS resolver")
  tells operators to run a local recursive resolver and how to turn single lists off.
- **IPAmj Mincho**: decided 2026-12-03: not bundled (size); available to operators through their own
  font list.
- **DB-IP attribution in the admin UI**: any page that shows a country must carry
  "IP Geolocation by DB-IP" linking to https://db-ip.com.
