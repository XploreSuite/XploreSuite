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
