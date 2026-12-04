// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: what the one sign-in (components/xploresuite/xs-sign-in.tsx)
// needs so the same session also works for the admin console.
//
// Scopes: the console asked Stalwart for `xploresuite_required_scopes` (from the
// account discovery document) plus any `<meta name="oauth-scopes">`. The web
// sign-in asks for its own scopes; when the server's metadata names required
// scopes, they are added, so one token serves mail and the console. (Stalwart
// grants first-party Application clients the full scope either way.)
//
// Returning after sign-in: the address the user wanted may be on another mount
// of the same bundle (/admin/en/principals while sign-in runs under /webmail);
// the Next router only navigates within its own mount, so such a target is
// loaded as a page instead.

import { getLiteMount } from '@/lib/lite';

/** Scopes named in a whitespace list or an array; anything else is ignored. */
function scopeList(value: unknown): string[] {
  if (typeof value === 'string') return value.split(/\s+/).filter(Boolean);
  if (Array.isArray(value)) return value.filter((s): s is string => typeof s === 'string' && s.trim() !== '').map((s) => s.trim());
  return [];
}

/**
 * The `scope` parameter: the sign-in's own scopes, then every scope the
 * server requires (`xploresuite_required_scopes`) and the page's meta scopes,
 * each once and in that order. An empty base (the provider has no `openid`)
 * stays without the extras only when nothing is required either.
 */
export function signInScope(base: string, requiredScopes: unknown, metaScopes: unknown = []): string {
  return [...new Set([...scopeList(base), ...scopeList(requiredScopes), ...scopeList(metaScopes)])].join(' ');
}

/** `<meta name="oauth-scopes" content="...">` of the page, if any. */
export function readMetaScopes(doc: Document | undefined = typeof document === 'undefined' ? undefined : document): string[] {
  const content = doc?.querySelector('meta[name="oauth-scopes"]')?.getAttribute('content') ?? '';
  return scopeList(content);
}

/** Whether `target` (a path) is outside the mount this page runs under. */
export function isOtherMount(target: string, mount: string | null): boolean {
  if (!target.startsWith('/') || target.startsWith('//')) return false;
  if (!mount) return false;
  const path = target.split(/[?#]/)[0];
  return !(path === mount || path.startsWith(`${mount}/`));
}

/**
 * Goes to the address saved before sign-in: with the app's router when it is
 * on this mount, as a page load when it is on another one.
 */
export function goToSavedTarget(target: string, routerReplace: (path: string) => void, mount: string | null = getLiteMount()): void {
  if (isOtherMount(target, mount)) {
    window.location.assign(target);
    return;
  }
  routerReplace(target);
}
