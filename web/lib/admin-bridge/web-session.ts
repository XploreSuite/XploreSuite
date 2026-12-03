// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the admin console's view of the web app's session.
//
// There is one sign-in for the whole product: the web app's (the login page,
// OAuth code + PKCE, lib/auth/lite-oauth.ts, stores/auth-store.ts). The admin
// console (web/admin) keeps no tokens of its own. Its API layer
// (web/admin/services/api.ts) takes the bearer token from here and, when the
// server refuses it, asks the web store to renew it: the web store is the only
// code that ever spends the refresh token, so a rotating refresh token cannot
// be raced by two refreshers.
//
// Signing out works both ways: the console's "Sign out" signs out of the web
// app, and a web sign-out (or a switch to another account) resets the
// console's session data and its query cache (bindAdminToWebSession).

import { useAuthStore } from '@/stores/auth-store';

export interface WebSessionSnapshot {
  accessToken: string | null;
  tokenExpiresAt: number | null;
  isAuthenticated: boolean;
  activeAccountId: string | null;
}

/** The parts of the web auth store the bridge uses (an interface, so tests can stand in for it). */
export interface WebSessionSource {
  read(): WebSessionSnapshot;
  refresh(): Promise<string | null>;
  logout(options?: { endProviderSession?: boolean }): Promise<void>;
  subscribe(listener: (next: WebSessionSnapshot, prev: WebSessionSnapshot) => void): () => void;
}

function snapshotOf(state: ReturnType<typeof useAuthStore.getState>): WebSessionSnapshot {
  return {
    accessToken: state.accessToken ?? null,
    tokenExpiresAt: state.tokenExpiresAt ?? null,
    isAuthenticated: !!state.isAuthenticated,
    activeAccountId: state.activeAccountId ?? null,
  };
}

const storeSource: WebSessionSource = {
  read: () => snapshotOf(useAuthStore.getState()),
  refresh: () => useAuthStore.getState().refreshAccessToken(),
  logout: (options) => useAuthStore.getState().logout(options),
  subscribe: (listener) => useAuthStore.subscribe((state, prev) => listener(snapshotOf(state), snapshotOf(prev))),
};

let source: WebSessionSource = storeSource;

/** Points the bridge at another session source (tests). Returns a function that restores the previous one. */
export function setWebSessionSource(next: WebSessionSource): () => void {
  const previous = source;
  source = next;
  inflight = null;
  return () => {
    source = previous;
    inflight = null;
  };
}

export function readWebSession(): WebSessionSnapshot {
  return source.read();
}

/** The bearer token for the console's requests, or null when not signed in with a token. */
export function getWebAccessToken(): string | null {
  return source.read().accessToken;
}

/** Renew when less than this is left (or half the lifetime for short-lived tokens, see below). */
export const REFRESH_MARGIN_MS = 60_000;

/** Whether the token runs out within the refresh margin (unknown expiry: no). */
export function isWebTokenExpiringSoon(now: number = Date.now()): boolean {
  const { accessToken, tokenExpiresAt } = source.read();
  if (!accessToken || tokenExpiresAt === null) return false;
  return tokenExpiresAt - now < REFRESH_MARGIN_MS;
}

let inflight: Promise<string | null> | null = null;

/**
 * Asks the web store for a fresh access token. Concurrent callers share one
 * request (the web store also renews per account only once at a time).
 * Resolves to the new token, or null when the session could not be renewed:
 * the web store then decides whether that ends the session (a refused
 * refresh token signs out; an outage keeps the session and retries).
 */
export function refreshWebAccessToken(): Promise<string | null> {
  if (inflight) return inflight;
  const run = (async () => {
    try {
      return await source.refresh();
    } catch {
      return null;
    }
  })();
  inflight = run;
  void run.finally(() => {
    if (inflight === run) inflight = null;
  });
  return run;
}

/**
 * Signs out of the product (the console has no session of its own). By
 * default the identity provider's session ends too, as the web app's own
 * sign-out does; the pages' sign-in guards then go to the sign-in page.
 */
export function signOutOfWeb(options?: { endProviderSession?: boolean }): Promise<void> {
  return source.logout(options);
}

export interface AdminSessionHooks {
  /** Drop the console's session data (accounts, API URL, limits). */
  resetAdminSession(): void;
  /** Drop every cached admin query. */
  clearAdminCache(): void;
}

/**
 * Keeps the console in step with the web session: a sign-out, a lost token
 * or a switch to another account resets the console's session data and its
 * query cache, so nothing of the previous user stays on screen.
 */
export function bindAdminToWebSession(hooks: AdminSessionHooks): () => void {
  return source.subscribe((next, prev) => {
    const signedOut = (prev.isAuthenticated && !next.isAuthenticated) || (prev.accessToken !== null && next.accessToken === null);
    const switched = prev.activeAccountId !== null && next.activeAccountId !== prev.activeAccountId;
    if (signedOut || switched) {
      hooks.resetAdminSession();
      hooks.clearAdminCache();
    }
  });
}
