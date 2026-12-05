import { NextRequest, NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { logger } from '@/lib/logger';
import { decryptPayload } from '@/lib/auth/crypto';
import { exchangeCodeForTokens } from '@/lib/oauth/token-exchange';
import { refreshTokenCookieName, refreshTokenServerCookieName } from '@/lib/oauth/tokens';
import { getCookieOptions, getSignInCookieOptions } from '@/lib/oauth/cookie-config';
import { storeIdToken } from '@/lib/oauth/end-session';
import { rejectCrossOriginRequest } from '@/lib/security/same-origin';
import { rejectNonJsonBody } from '@/app/api/auth/json-request';
import { MAX_ACCOUNT_SLOTS } from '@/lib/account-utils';
import { writeSignInStamp } from '@/lib/auth/session-age';
import { callbackIssuerAccepted } from '@/lib/oauth/discovery';
import { loggableError } from '@/lib/oauth/answer-summary';

const SSO_PENDING_COOKIE = 'sso_pending';
const SSO_PENDING_MAX_AGE_MS = 5 * 60 * 1000; // 5 minutes

export async function POST(request: NextRequest) {
  // CSRF gate (GHSA-qvr9-m8cq-7wvg): cookies written here are SameSite=Lax,
  // so a cross-site top-level POST would otherwise reach this handler.
  const crossOrigin = rejectCrossOriginRequest(request);
  if (crossOrigin) return crossOrigin;
  const notJson = rejectNonJsonBody(request);
  if (notJson) return notJson;
  const cookieStore = await cookies();

  try {
    const { code, state, slot: bodySlot, iss } = await request.json();

    if (!code || !state) {
      return NextResponse.json({ error: 'Missing code or state' }, { status: 400 });
    }

    // Per-account refresh-token cookie slot. Without this the route hardcoded
    // slot 0, so the "+ Add Account" flow overwrote the first account's
    // refresh-token cookie. Default to 0 for back-compat with any caller that
    // omits slot. Mirrors the validation in /api/auth/token POST: slots run
    // up to MAX_ACCOUNT_SLOTS, so a sixth account must not land on slot 0.
    const slot = typeof bodySlot === 'number' && Number.isInteger(bodySlot)
      && bodySlot >= 0 && bodySlot < MAX_ACCOUNT_SLOTS ? bodySlot : 0;

    // Read and decrypt the pending SSO cookie
    const pendingCookie = cookieStore.get(SSO_PENDING_COOKIE)?.value;
    if (!pendingCookie) {
      logger.warn('SSO complete: no pending cookie found');
      return NextResponse.json({ error: 'No pending SSO session. Please start the login flow again.' }, { status: 400 });
    }

    const pending = decryptPayload(pendingCookie, 'sso-pending');
    // A record that names a purpose was started by the removed phone-pairing re-auth: never a login.
    if (!pending || pending.purpose !== undefined) {
      cookieStore.delete(SSO_PENDING_COOKIE);
      return NextResponse.json({ error: 'Invalid SSO session' }, { status: 400 });
    }

    // Validate state
    if (pending.state !== state) {
      logger.warn('SSO complete: state mismatch');
      cookieStore.delete(SSO_PENDING_COOKIE);
      return NextResponse.json({ error: 'State mismatch' }, { status: 400 });
    }

    // Validate TTL
    const createdAt = pending.created_at as number;
    if (!createdAt || Date.now() - createdAt > SSO_PENDING_MAX_AGE_MS) {
      logger.warn('SSO complete: pending session expired');
      cookieStore.delete(SSO_PENDING_COOKIE);
      return NextResponse.json({ error: 'SSO session expired. Please try again.' }, { status: 400 });
    }

    const codeVerifier = pending.code_verifier as string;
    const redirectUri = pending.redirect_uri as string;
    const pendingServerId = typeof pending.server_id === 'string' ? pending.server_id : null;
    const remember = pending.remember !== false;

    if (!codeVerifier || !redirectUri) {
      cookieStore.delete(SSO_PENDING_COOKIE);
      return NextResponse.json({ error: 'Invalid SSO session data' }, { status: 400 });
    }

    // RFC 9207: a code answered by another issuer than the one this sign-in
    // was sent to is refused before the code or the verifier goes anywhere.
    // The callback page passes `iss` on; a missing one is refused when the
    // provider says it always sends it. /start records the issuer of metadata
    // that passes the sign-in rule (signInIssuerRule), and the code goes only
    // to such metadata's token endpoint.
    if (!callbackIssuerAccepted(iss, pending.issuer, pending.iss_required === true)) {
      logger.warn('SSO complete: the answer came from another issuer than the one asked');
      cookieStore.delete(SSO_PENDING_COOKIE);
      return NextResponse.json({ error: 'Issuer mismatch' }, { status: 400 });
    }

    // Exchange code for tokens
    const tokens = await exchangeCodeForTokens(code, codeVerifier, redirectUri, pendingServerId);
    const signedInAt = Date.now();

    if (tokens.refresh_token) {
      const cookieName = refreshTokenCookieName(slot);
      // Without "Remember me" the sign-in ends with the browser session.
      const options = getSignInCookieOptions(remember);
      cookieStore.set(cookieName, tokens.refresh_token, options);
      // A sign-in: the maximum session length counts from here (lib/auth/session-age.ts),
      // and the token is renewed and revoked only at this server.
      writeSignInStamp(cookieStore, slot, { signedInAt, refreshToken: tokens.refresh_token, serverId: pendingServerId }, options);
    }
    const serverCookieName = refreshTokenServerCookieName(slot);
    if (pendingServerId) {
      cookieStore.set(serverCookieName, pendingServerId, getCookieOptions());
    } else {
      cookieStore.delete(serverCookieName);
    }
    storeIdToken(cookieStore, slot, tokens.id_token, request.nextUrl.basePath, [tokens.refresh_token, pendingServerId], remember);

    // Delete pending cookie
    cookieStore.delete(SSO_PENDING_COOKIE);

    return NextResponse.json({
      access_token: tokens.access_token,
      expires_in: tokens.expires_in,
      signed_in_at: signedInAt,
      remember,
    });
  } catch (error) {
    // Clean up pending cookie on any error
    cookieStore.delete(SSO_PENDING_COOKIE);
    logger.error('SSO complete error', { error: loggableError(error) });
    return NextResponse.json({ error: 'Token exchange failed' }, { status: 401 });
  }
}
