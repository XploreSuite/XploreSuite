// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  bindAdminToWebSession,
  getWebAccessToken,
  isWebTokenExpiringSoon,
  refreshWebAccessToken,
  setWebSessionSource,
  signOutOfWeb,
  type WebSessionSnapshot,
  type WebSessionSource,
} from '@/lib/admin-bridge/web-session';

function fakeSource(initial: Partial<WebSessionSnapshot> = {}) {
  let state: WebSessionSnapshot = { accessToken: 'tok', tokenExpiresAt: null, isAuthenticated: true, activeAccountId: 'a1', ...initial };
  const listeners = new Set<(n: WebSessionSnapshot, p: WebSessionSnapshot) => void>();
  const source: WebSessionSource & { set(next: Partial<WebSessionSnapshot>): void } = {
    read: () => state,
    refresh: vi.fn(async () => 'fresh'),
    logout: vi.fn(async () => {
      source.set({ accessToken: null, isAuthenticated: false, activeAccountId: null });
    }),
    subscribe: (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    set(next) {
      const prev = state;
      state = { ...state, ...next };
      listeners.forEach((l) => l(state, prev));
    },
  };
  return source;
}

let restore: (() => void) | null = null;
afterEach(() => {
  restore?.();
  restore = null;
});

describe('web session bridge', () => {
  it('hands out the web token', () => {
    restore = setWebSessionSource(fakeSource());
    expect(getWebAccessToken()).toBe('tok');
  });

  it('knows when the token runs out', () => {
    const src = fakeSource({ tokenExpiresAt: 1_000_000 });
    restore = setWebSessionSource(src);
    expect(isWebTokenExpiringSoon(1_000_000 - 120_000)).toBe(false);
    expect(isWebTokenExpiringSoon(1_000_000 - 30_000)).toBe(true);
    src.set({ tokenExpiresAt: null });
    expect(isWebTokenExpiringSoon(0)).toBe(false);
    src.set({ accessToken: null, tokenExpiresAt: 5 });
    expect(isWebTokenExpiringSoon(0)).toBe(false);
  });

  it('delegates refresh to the web store, one request for concurrent callers', async () => {
    const src = fakeSource();
    let resolve!: (v: string) => void;
    src.refresh = vi.fn(() => new Promise<string | null>((r) => (resolve = r)));
    restore = setWebSessionSource(src);
    const a = refreshWebAccessToken();
    const b = refreshWebAccessToken();
    expect(a).toBe(b);
    resolve('new');
    await expect(a).resolves.toBe('new');
    expect(src.refresh).toHaveBeenCalledTimes(1);
    // A later refresh is a new request.
    src.refresh = vi.fn(async () => 'newer');
    await expect(refreshWebAccessToken()).resolves.toBe('newer');
  });

  it('turns a failed or throwing refresh into null', async () => {
    const src = fakeSource();
    src.refresh = vi.fn(async () => null);
    restore = setWebSessionSource(src);
    await expect(refreshWebAccessToken()).resolves.toBeNull();
    src.refresh = vi.fn(async () => {
      throw new Error('offline');
    });
    await expect(refreshWebAccessToken()).resolves.toBeNull();
  });

  it('signs out through the web store', async () => {
    const src = fakeSource();
    restore = setWebSessionSource(src);
    await signOutOfWeb({ endProviderSession: false });
    expect(src.logout).toHaveBeenCalledWith({ endProviderSession: false });
  });

  it('resets the console when the web session ends or switches account', () => {
    const src = fakeSource();
    restore = setWebSessionSource(src);
    const resetAdminSession = vi.fn();
    const clearAdminCache = vi.fn();
    const unbind = bindAdminToWebSession({ resetAdminSession, clearAdminCache });
    src.set({ accessToken: 'tok2' }); // a renewal is no reset
    expect(resetAdminSession).not.toHaveBeenCalled();
    src.set({ activeAccountId: 'a2', accessToken: 'tok3' });
    expect(resetAdminSession).toHaveBeenCalledTimes(1);
    expect(clearAdminCache).toHaveBeenCalledTimes(1);
    src.set({ accessToken: null, isAuthenticated: false });
    expect(resetAdminSession).toHaveBeenCalledTimes(2);
    unbind();
    src.set({ accessToken: 'x', isAuthenticated: true, activeAccountId: 'a3' });
    src.set({ accessToken: null, isAuthenticated: false });
    expect(resetAdminSession).toHaveBeenCalledTimes(2);
  });
});
