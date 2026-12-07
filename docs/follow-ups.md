# Follow-ups

Known gaps that were found while doing other work and are tracked here until they are fixed. Each one names where it
came from, what goes wrong, and the planned fix.

## Lite: revoke a token whose sign-out could not read it

- From: the Lite sign-in storage fix (no sign-out on time alone), December 2026.
- What goes wrong: a sign-out after a reload, while the browser's key database never answers, clears the local session
  at once but cannot unseal the refresh token. After 10 s of page time it gives up, and the token is not revoked on the
  server, so it stays valid until it expires. A page that still holds the token in memory is not affected: it revokes
  as usual.
- Planned fix: on such a sign-out, move the sealed record (encrypted, never the token in clear) to a pending-revoke
  record instead of dropping it. When the key database next answers, in any tab or on a later page load, unseal it,
  send the revoke, then clear the record. A failed revoke keeps the record for the next try; a token that is gone or
  cannot be unsealed clears it. The key database must not be deleted while a pending-revoke record exists
  (forgetKeyIfUnused). Test: sign out with a silent key database (nothing revoked, the record kept), then a later
  load with a working one sends the revoke and clears the record.
- Why not in the fix itself: it keeps an encrypted token and the key past sign-out and changes all three sign-out
  paths (retireLiteRefreshToken, retireLiteSlot, revokeAllLiteSessions); that needs its own review.

## Lite: a reload while a rotated refresh token is still being sealed asks for a sign-in

- From: the Lite sign-in storage fix, December 2026 (the window existed before it too).
- What goes wrong: when a renewal rotates the refresh token, the old sealed record is replaced at once by the new
  record, unsealed until its seal lands. A renewal waits up to 10 s of page time for that; on a starved device the
  seal can take longer, and the page goes on with the tokens in memory. If the page is reloaded before the seal lands,
  the old page's seal lock is gone, the reader finds an unsealed record with no live writer, clears it as abandoned,
  and the user lands on the sign-in page with no message. The used token is never offered, so the server never sees
  it (no 401); the session is simply lost.
- Possible fix: keep the new record's sealed copy from being needed at reload time, for example keep the
  pre-rotation record under a side key until the new seal lands and, on a reload that finds the new record abandoned,
  show "Still loading your sign-in" and renew once with what is left rather than clearing it; or have the reader keep
  an abandoned unsealed record whose id matches a recent renewal (stamped in the record) and show the notice instead
  of clearing it, so Try again or a sign-in decides. Test: rotate with the seal held, reload, expect the notice and
  no sign-in page.

## Lite: does 6d34f4fe help trigger the sign-in bounce?

- From: the RC2/RC3 sign-in probes, 7 December 2026.
- Observation: on the same probe flow (fresh context, sign-in, then a full navigation to Files held 15 s, system busy
  loops), RC2, which lacks 6d34f4fe (the seal limit and the reader's abandoned-record handling), showed 0 bounces in
  11 loaded contexts at a 1-minute load of 7-16 and up to 44 s heartbeat lateness. Run 14, which has 6d34f4fe but not
  the sign-in storage fix (e805ff3c), bounced in 4 of 9 loaded contexts before and in 1 of 5 on 7 December at
  4 busy loops (heartbeat 5.2 s late, then "Could not store the session"). RC3 (6d34f4fe plus e805ff3c) showed 0 of 10
  under the same conditions, with heartbeats up to 5.9 s late.
- Open question: does 6d34f4fe make the bounce more likely, e.g. its 20 s seal limit or the page load's handling of a
  record another tab is still sealing, or did the server's background load differ between those runs?
- Check: run 14 with 6d34f4fe reverted (and nothing else changed), probed at 4 busy loops with the same 10 contexts,
  odd ones loaded, next to run 14 as it is.

## Sign-in page: the form shows, hides and shows again on a slow device

- From: the RC3 reload-after-sign-in gate, 7 December 2026 (a harness race it exposed; the harness is fixed).
- What happens: `server/resources/html-templates/login.html` renders the login form visible; on DOMContentLoaded
  `ui.js` `startAuthorization()` hides it (`el.hidden`) while it looks up the OAuth client (`GET /api/auth/client`,
  subtitle "Loading..."), then shows it again (`showLoginForm()`). On a slow or CPU-starved device the form is
  visible long enough to start typing, then disappears and comes back. Typed values are kept (nothing is lost or
  sent), but it flashes and can confuse.
- Planned fix: render the form hidden (or with a loading state and the inputs and Sign in button disabled) until
  the client lookup completes, so it never shows before it can be used; keep a no-script fallback message.
- Test: a browser test with CPU throttling that records the form's visibility from first paint to the end of the
  lookup and asserts it is never shown and then hidden again.

## Release builds: install web dependencies from the lockfile, per candidate

- From: RC4 of 0.1.0-alpha.1, 7 December 2026. The web build stages `web/` into `build/bulwark-brand-src/` and
  builds there; that folder's `node_modules` was carried over from one release candidate's export to the next (moved
  RC2 to RC3, copied RC3 to RC4) instead of being installed. A symlink in its place fails the build (Turbopack does not
  resolve packages outside its workspace root), so a carried-over folder is the only thing that works today.
- Risk: the dependencies of a release are whatever an earlier candidate's folder held, not what the release commit's
  lockfile says, and the provenance cannot show which they were.
- Planned fix: the release build runs `npm ci` from the release commit's `web/package-lock.json` into the export's own
  staging folder (offline from a pinned npm cache, so the build stays without outside calls), and stops reusing
  `node_modules` across candidates. The provenance records the lockfile's sha256 and the installed tree's hash
  (for example a sorted listing of `node_modules/**/package.json` name@version, hashed).
- Test: the release build fails if the staging folder's `node_modules` exists before `npm ci` or is a symlink, and
  the provenance line with the lockfile hash is checked by the release checklist.

## Office cold create: the create POST waits behind the prewarm's main-thread work

- From: the office timing passes on run15 and RC4 of 0.1.0-alpha.1, 7 December 2026 (`tools/perf/office-timing-pass.sh`).
- What happens: when "New" is clicked while the prewarmed editor is still loading, the create request (`POST /jmap/`)
  takes far longer than the server does. RC4 pptx cold: 854 ms total against 171 ms on the server (prewarm ready
  870 ms after the click; editable 2024 ms). run15 docx cold: 885 ms against 171. The request stalled only 1 ms, so
  the time is not spent on the network: the request waits behind the prewarm's main-thread work. When the prewarm is
  ready before the click, the same request takes 154–165 ms (RC4 docx and xlsx cold: editable in 820 and 983 ms).
- Planned fix: send the create request before the prewarm starts its heavy work, or have the prewarm yield to the
  main thread between steps, so a click during the prewarm is not queued behind it.
- Test: a timing row where the prewarm is still loading at the click shows the create POST within about 250 ms of its
  server time.
