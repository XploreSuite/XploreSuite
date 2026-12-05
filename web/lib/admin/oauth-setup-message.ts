import { STALWART_SCOPE_FULL } from '@/lib/oauth/scopes';
import { canonicalXsScope } from '@/lib/protocol-names';

/** The answer of a successful POST /api/admin/oauth/setup, as far as the page reads it. */
export interface OAuthSetupResult {
  action?: string;
  issuerUrl?: string;
  origin?: string;
  redirectUriCount?: number;
  stalwartScopes?: unknown;
  postLogoutRedirectUri?: string;
}

/** What the admin page says after "Set up with Stalwart" worked. */
export function oauthSetupSuccessMessage(data: OAuthSetupResult): string {
  const scopes: string[] = Array.isArray(data.stalwartScopes) ? data.stalwartScopes : [];
  const limited = scopes.length > 0 && !scopes.some((scope) => canonicalXsScope(scope) === STALWART_SCOPE_FULL)
    ? ' Only a Stalwart superuser can allow full access, so the client got security and settings access; the admin panel stays out of reach through SSO.'
    : '';
  const logout = data.postLogoutRedirectUri
    ? ` Signing out of SSO returns to ${data.postLogoutRedirectUri}.`
    : '';
  // Sessions from before hold tokens of the old client set-up (another
  // client, secret or scopes). Stalwart refuses to renew them with
  // invalid_grant, which otherwise looks like something broke (#1611).
  const signInAgain = ' Everyone who is signed in has to sign in again.';
  return `OAuth client ${data.action} on Stalwart (${data.issuerUrl}). ${data.redirectUriCount} redirect URI(s) registered for ${data.origin}.${limited}${logout}${signInAgain}`;
}
