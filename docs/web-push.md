# Web Push from our own mail server (XploreSuite, AGPL-3.0-only)

The XploreSuite webmail (Bulwark Lite, Stalwart target) gets mail notifications straight from
the user's own Stalwart server, through the browser vendor's push service, with no relay in
between. Upstream Bulwark sends notifications through a relay (by default
`bulwarkmail.org`); in direct mode no relay is contacted at all and `noThirdPartyTraffic`, the
outgoing-hosts list and the CSP stay exactly as they are.

This document covers the webmail half. The server half (VAPID key, the
`urn:ietf:params:jmap:webpush-vapid` session capability, RFC 8291 encryption) lives in
`vendor/stalwart`.

## When direct mode is used

Direct mode applies to a login when all three hold:

1. The build carries it: `NEXT_PUBLIC_XS_DIRECT_PUSH=1`, or a Lite build for the Stalwart
   target (`NEXT_PUBLIC_BULWARK_LITE=1` and `NEXT_PUBLIC_LITE_TARGET=stalwart`) unless
   `NEXT_PUBLIC_XS_DIRECT_PUSH=0` (`lib/xploresuite/direct-push-flag.ts`).
2. The JMAP session advertises `urn:ietf:params:jmap:webpush-vapid` with an
   `applicationServerKey` that is a valid uncompressed P-256 point (65 bytes, first byte 0x04).
3. No relay is in use: in Lite never; otherwise the admin or the user chose none (with
   third-party traffic allowed and nothing chosen, upstream's built-in relay still wins).

Otherwise everything falls back to upstream's relay flow, unchanged. A server without the
capability behaves exactly as before; in Lite (which upstream never let use push) that means
push stays unavailable. Re-sync takes direct registrations down when direct mode stops
applying, and moves relay registrations to direct when it starts to.

## Flow

```
 Settings / prompt                  Browser               Stalwart              Push service
 -----------------                  -------               --------              ------------
 enableWebPush()
   permission prompt
   register xs-sw.js (scope = mount, updateViaCache none)
   pushManager.subscribe(server VAPID key) ------------------------------------> endpoint
   (an old subscription with another key is unsubscribed first)
   PushSubscription/set create
     url = endpoint, keys = p256dh/auth,
     deviceClientId, types, emailPush, expires --------> stores it
                                                         PushVerification --> (encrypted)
                                                                                 |
                                    xs-sw.js  <-------------------------------- push
                                      stores code in Cache Storage
                                      posts {xs-push-verification} to open tabs
   waits for the code (message or cache poll; asks again at 62 s; gives up at 80 s)
   PushSubscription/set update verificationCode ------> verified
 ...
                                                         new mail: EmailPush (id, threadId,
                                                         [from, subject, receivedAt])
                                    xs-sw.js  <-------------------------------- push
                                      "Sender" / "Subject"  (tag bulwark-mail:<account>)
                                      click -> <mount>/mail/message/<id>?owner=<account>
```

Details:

- The verification code is stored by the worker under `pushSubscriptionId`, so a code that
  arrives before the page starts waiting, or while no tab is open, is still found. Stored codes
  older than the wait are ignored, because Stalwart reuses subscription ids.
- A page closed mid-verification leaves a pending record; the next page finishes it with the
  stored code instead of creating another subscription.
- Stalwart sends one PushVerification per account a minute; the page asks once more (an
  `expires` update) at 62 s and fails at 80 s with a clear error and the usual retry. A failed
  attempt destroys its unverified subscription.
- At the 15-subscription cap (`overQuota`) the device's own replaced subscription is destroyed
  and the create retried.
- If the server refuses the `emailPush` map (`forbidden`, e.g. it names an ACL-shared
  account), the map is narrowed to the primary account and `EmailDelivery` StateChange covers
  the rest.
- Notifications are deduplicated by email id. A `StateChange` with `EmailDelivery` shows a
  generic "New mail" only when no EmailPush for that account arrived in the last two minutes.
  A StateChange for an account without direct push is left to upstream's `sw.js`.
- Relay payloads have no `@type` and pass straight through to upstream's handler.

## Settings

Settings > Notifications, in direct mode:

- The relay chooser is replaced by "Notifications are sent by your mail server".
- **Show sender and subject in notifications** (per login, default on;
  `localStorage` `xs.push.directPreviews.v1.<accountId>`). Off, the server is asked only for
  `id` and `threadId`, so sender and subject never leave it, and the notification reads
  "New message" (or "N new messages") with the account's label. The organisation's
  "push without content" device policy forces it off and locks the switch. The relay mode's
  `EMAIL_PUSH_PROPERTIES` are unchanged.
- The existing settings still apply: notifications on/off and do not disturb (no
  notification), sound and quiet hours (silent notification), inbox only and mutes (the
  `emailPush` filter, built by upstream's `buildEmailPushConfig`).
- Turning push off, signing out of a login, and signing out of everything destroy the JMAP
  subscriptions of this device (by `deviceClientId`) and drop the browser subscription once no
  other login uses it. Sign-out also deletes the worker's cache `xs-direct-push-v1`.

## Privacy

- Endpoints are whatever the browser's push service returns (FCM, Mozilla autopush, Apple);
  no push host is written in the code. The webmail itself only talks to its own server.
- Payloads are encrypted end to end (RFC 8291) between Stalwart and the browser; the push
  service sees only ciphertext and the VAPID identity.
- With previews off the server never puts sender or subject into a push.
- The worker keeps per login: label, preview choice, notify/sound flags, words in the page's
  language, the last 200 notified email ids, and (briefly) a verification code. All in Cache
  Storage of the webmail's origin, deleted at sign-out.

## Server half (Stalwart, already AGPL upstream)

Verified in `vendor/stalwart` (no new server code was needed for real pushes):

- **VAPID key**: generated on first start (`crates/common/src/manager/defaults.rs`, P-256 PKCS#8)
  and stored in the `Jmap` settings object (`webPushKey`). Its public key is advertised in the JMAP
  session as `urn:ietf:params:jmap:webpush-vapid` → `applicationServerKey`, and shown to admins on
  the Dashboard (Web Push card, from `/api/xs/ops/info`).
- **Signing**: `crates/common/src/network/webpush.rs`: ES256 JWT (`aud` = push service origin,
  `exp` ≤ 24 h, `sub`), header `Authorization: vapid t=<jwt>, k=<key>` (RFC 8292).
- **Encryption**: `crates/services/src/state_manager/ece.rs`: RFC 8291 `aes128gcm` (RFC 8188
  record size 4096), sent with `TTL` and `Urgency` (`crates/services/src/state_manager/http.rs`).
- **Payloads**: `PushVerification` (`pushSubscriptionId`, `verificationCode`), `StateChange`,
  `EmailPush` (draft-ietf-jmap-emailpush: `accountId`, `emails` with the requested properties such
  as `from` and `subject`, `state`) and `CalendarAlert`.
- **URL policy**: PushSubscription URLs must be public `https` hosts (`OutboundPolicy::PublicOnly`).
  The only XploreSuite change is a test switch, `XPLORESUITE_TEST_PUSH_LOOPBACK=1`, which also
  accepts `127.0.0.1` / `[::1]` URLs so the e2e test can run a mock push service; never set it in
  production.

Server-side test (`tests/e2e/ops_push_tests.py`, `webpush_vapid_encrypted_flow`): a mock push
service on 127.0.0.1 receives the server's real messages; the test verifies the VAPID JWT and
decrypts the payload with an independent pure-Python receiver (`tests/e2e/webpush_crypto.py`,
itself checked against RFC 8291 Appendix A), completes the verification code flow, then delivers
mail and decrypts the `EmailPush` with sender and subject. `webpush_url_policy` checks that the
switch opens loopback only.

## Files

| File | What |
|---|---|
| `vendor/bulwark/lib/xploresuite/direct-push-flag.ts` | Build flag, worker file name, Lite mount (no imports) |
| `vendor/bulwark/lib/xploresuite/direct-push.ts` | Detection, enable/verify/disable/sign-out/re-sync |
| `vendor/bulwark/lib/xploresuite/direct-push-text.ts` | Words (en, de, fr, es) |
| `vendor/bulwark/public/xs-sw.js` | Service worker: handles direct payloads, then loads upstream `sw.js` |
| `vendor/bulwark/public/xs-push-logic.js` | Pure payload-to-notification functions |
| `vendor/bulwark/components/xploresuite/xs-direct-push-settings.tsx` | Settings rows |
| `vendor/bulwark/components/xploresuite/use-direct-push-sync.ts` | Keeps the worker's copy of the settings current |
| Hooks in `lib/web-push.ts`, `lib/app-update.ts`, `lib/sign-out-cleanup.ts`, `lib/jmap/client*.ts`, `components/settings/notification-settings.tsx`, `components/push-notification-prompt.tsx` | One-line entry points, marked `XploreSuite` |
| `vendor/bulwark/lib/xploresuite/__tests__/`, `components/xploresuite/__tests__/` | Vitest |
| `vendor/bulwark/scripts/lite/smoke/xs-push.spec.ts` (+ `playwright.xs-push.config.ts`) | Real-browser worker test with CDP-delivered pushes |

## Tests

```
# unit (from a copy of vendor/bulwark with node_modules)
npx vitest run lib/xploresuite components/xploresuite
# real Chromium, from the directory holding bulwark-lite-stalwart.zip
npx playwright test -c scripts/lite/smoke/playwright.xs-push.config.ts
```

## Manual test

Prerequisites: Stalwart with the Web Push server half, the webmail application installed, HTTPS
(push needs a secure context; `localhost` also counts), a second mailbox to send from.

### Chrome / Edge (desktop and Android)

1. Sign in to the webmail. Settings > Notifications should say "Notifications are sent by
   your mail server" and show no relay chooser.
2. Turn on push notifications; allow the browser prompt. Within a few seconds the switch
   stays on and "This device" shows as registered. (DevTools > Application > Service workers
   shows `xs-sw.js` under the mount.)
3. Send yourself a mail. A notification shows the sender as title and the subject as body.
   Click it: the webmail opens (or focuses) at that message.
4. Turn "Show sender and subject" off, send another mail: "New message" plus your address.
5. Close all webmail tabs and send a mail: the notification still comes.
6. Turn push off: DevTools > Application > Push Messaging shows the subscription gone; the
   server no longer lists the device's PushSubscription.
7. DevTools > Network during all of this: no request to any host but the mail server.

### Firefox (desktop)

Same steps. Firefox shows the permission prompt only after a click, which the switch is.
Notifications come through Mozilla's push service. Check `about:serviceworkers` for `xs-sw.js`.

### Safari (macOS 13+, iOS/iPadOS 16.4+)

- iOS/iPadOS: push works only for a web app added to the Home Screen (Share > Add to Home
  Screen); open it from there, then steps 1 to 6.
- macOS Safari: steps 1 to 6 in a normal window.
- Safari revokes push for a worker that receives pushes without showing a notification; the
  worker therefore always shows one (and closes silent ones at once). Do a verification and a
  few mails in a row and check push stays on afterwards.
- A second mail replaces the first notification of that login, with "+1 more message".

### Expected failure handling

- Block notifications in the browser, then turn push on: a clear "blocked" message.
- Stop Stalwart's outgoing push (or the network) during setup: after about 80 seconds,
  "verification timed out" and the switch goes back to off; turning it on again retries.
