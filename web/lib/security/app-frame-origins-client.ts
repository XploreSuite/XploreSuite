/**
 * Browser side of the Sidebar Apps CSP handshake. See
 * `lib/security/app-frame-origins.ts` for why the cookie exists.
 */

import { getPathPrefix } from '@/lib/browser-navigation';
import {
  APP_FRAME_ORIGINS_COOKIE,
  APP_FRAME_ORIGINS_SECURE_COOKIE,
  LEGACY_APP_FRAME_ORIGINS_COOKIE,
  LEGACY_APP_FRAME_ORIGINS_SECURE_COOKIE,
  parseAppFrameOrigins,
  serializeAppFrameOrigins,
} from './app-frame-origins';

/** `__Host-` over HTTPS, see APP_FRAME_ORIGINS_SECURE_COOKIE. */
function cookieName(): string {
  return typeof window !== 'undefined' && window.location.protocol === 'https:'
    ? APP_FRAME_ORIGINS_SECURE_COOKIE
    : APP_FRAME_ORIGINS_COOKIE;
}

function readRawCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  for (const part of document.cookie.split(';')) {
    const eq = part.indexOf('=');
    if (eq === -1) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    return part.slice(eq + 1).trim();
  }
  return null;
}

/** The name versions before the rename used for cookieName(). */
function legacyCookieName(): string {
  return cookieName() === APP_FRAME_ORIGINS_SECURE_COOKIE ? LEGACY_APP_FRAME_ORIGINS_SECURE_COOKIE : LEGACY_APP_FRAME_ORIGINS_COOKIE;
}

/** Origins currently advertised to the proxy, validated. A cookie under the old name moves to the new one. */
export function readAppFrameOrigins(): string[] {
  const current = readRawCookie(cookieName());
  if (current !== null) return parseAppFrameOrigins(current);
  const old = readRawCookie(legacyCookieName());
  if (old === null) return [];
  const origins = parseAppFrameOrigins(old);
  if (writeAppFrameOrigins(origins)) expireCookie(legacyCookieName());
  return origins;
}

function expireCookie(name: string): void {
  const secure = name.startsWith('__Host-');
  const attrs = [`${name}=`, `path=${secure ? '/' : getPathPrefix() || '/'}`, 'max-age=0', 'samesite=lax'];
  if (secure) attrs.push('secure');
  document.cookie = attrs.join('; ');
}

/**
 * Publishes the origins for the proxy to merge into `frame-src`. Returns
 * whether the write actually landed - if cookies are blocked it returns false
 * and callers must not wait for a CSP that will never widen.
 */
export function writeAppFrameOrigins(origins: ReadonlyArray<string>): boolean {
  if (typeof document === 'undefined') return false;
  const value = serializeAppFrameOrigins(origins);
  const name = cookieName();
  const secure = name === APP_FRAME_ORIGINS_SECURE_COOKIE;
  const attrs = [
    `${name}=${value}`,
    // A __Host- cookie must be on Path=/.
    `path=${secure ? '/' : getPathPrefix() || '/'}`,
    'max-age=31536000',
    'samesite=lax',
  ];
  if (secure) attrs.push('secure');
  document.cookie = attrs.join('; ');
  return readRawCookie(name) === value;
}
