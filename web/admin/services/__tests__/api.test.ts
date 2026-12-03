// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the console's API layer on the web app's session.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiFetch, ApiError, refreshAccessToken } from '@admin/services/api';
import { useAuthStore } from '@admin/stores/authStore';
import { setWebSessionSource, type WebSessionSnapshot, type WebSessionSource } from '@/lib/admin-bridge/web-session';

let state: WebSessionSnapshot;
let source: WebSessionSource;
let restore: () => void;
const fetchMock = vi.fn();

function respond(status: number, body: unknown = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

beforeEach(() => {
  state = { accessToken: 'old', tokenExpiresAt: null, isAuthenticated: true, activeAccountId: 'a' };
  source = {
    read: () => state,
    refresh: vi.fn(async () => {
      state = { ...state, accessToken: 'new' };
      return 'new';
    }),
    logout: vi.fn(async () => {}),
    subscribe: () => () => {},
  };
  restore = setWebSessionSource(source);
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  useAuthStore.getState().logout();
});
afterEach(() => {
  restore();
  vi.unstubAllGlobals();
});

const authOf = (call: unknown[]) => new Headers((call[1] as RequestInit).headers).get('Authorization');

describe('admin apiFetch', () => {
  it('sends the web session token', async () => {
    fetchMock.mockResolvedValueOnce(respond(200));
    await apiFetch('/api/schema');
    expect(authOf(fetchMock.mock.calls[0])).toBe('Bearer old');
    expect(source.refresh).not.toHaveBeenCalled();
  });

  it('on 401 lets the web store renew and retries once', async () => {
    fetchMock.mockResolvedValueOnce(respond(401)).mockResolvedValueOnce(respond(200));
    const response = await apiFetch('/api/schema');
    expect(response.status).toBe(200);
    expect(source.refresh).toHaveBeenCalledTimes(1);
    expect(authOf(fetchMock.mock.calls[1])).toBe('Bearer new');
  });

  it('concurrent 401s renew once', async () => {
    let release!: () => void;
    source.refresh = vi.fn(
      () =>
        new Promise<string | null>((r) => {
          release = () => {
            state = { ...state, accessToken: 'new' };
            r('new');
          };
        }),
    );
    fetchMock.mockImplementation(async (_url: string, init: RequestInit) =>
      new Headers(init.headers).get('Authorization') === 'Bearer new' ? respond(200) : respond(401),
    );
    const a = apiFetch('/api/schema');
    const b = apiFetch('/api/account');
    await vi.waitFor(() => expect(source.refresh).toHaveBeenCalled());
    release();
    await expect(Promise.all([a, b])).resolves.toHaveLength(2);
    expect(source.refresh).toHaveBeenCalledTimes(1);
  });

  it('a session that cannot be renewed expires the console', async () => {
    source.refresh = vi.fn(async () => null);
    fetchMock.mockResolvedValueOnce(respond(401));
    await expect(apiFetch('/api/schema')).rejects.toMatchObject({ status: 401 });
    expect(useAuthStore.getState().sessionExpired).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('a renewed token still refused expires the console', async () => {
    fetchMock.mockResolvedValue(respond(401));
    await expect(apiFetch('/api/schema')).rejects.toBeInstanceOf(ApiError);
    expect(useAuthStore.getState().sessionExpired).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('no token at all expires the console without a request to renew', async () => {
    state = { ...state, accessToken: null };
    fetchMock.mockResolvedValueOnce(respond(401));
    await expect(apiFetch('/api/schema')).rejects.toMatchObject({ status: 401 });
    expect(source.refresh).not.toHaveBeenCalled();
  });

  it('403 is reported as is (no admin rights), without renewing', async () => {
    fetchMock.mockResolvedValueOnce(respond(403, { detail: 'Forbidden' }));
    await expect(apiFetch('/api/schema')).rejects.toMatchObject({ status: 403 });
    expect(source.refresh).not.toHaveBeenCalled();
    expect(useAuthStore.getState().sessionExpired).toBe(false);
  });

  it('renews ahead of expiry, and carries on with the old token when that fails', async () => {
    state = { ...state, tokenExpiresAt: Date.now() + 10_000 };
    source.refresh = vi.fn(async () => null);
    fetchMock.mockResolvedValueOnce(respond(200));
    await apiFetch('/api/schema');
    expect(source.refresh).toHaveBeenCalledTimes(1);
    expect(authOf(fetchMock.mock.calls[0])).toBe('Bearer old');
  });

  it('network failures stay network errors (retryable)', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(apiFetch('/api/schema')).rejects.toMatchObject({ name: 'NetworkError' });
  });

  it('refreshAccessToken delegates and expires on failure', async () => {
    await refreshAccessToken();
    expect(source.refresh).toHaveBeenCalledTimes(1);
    source.refresh = vi.fn(async () => null);
    await expect(refreshAccessToken()).rejects.toBeInstanceOf(ApiError);
    expect(useAuthStore.getState().sessionExpired).toBe(true);
  });
});

describe('admin session store', () => {
  it('keeps no tokens and drops the WebUI\'s stored ones', () => {
    const state = useAuthStore.getState() as unknown as Record<string, unknown>;
    expect(state.accessToken).toBeUndefined();
    expect(state.refreshToken).toBeUndefined();
    useAuthStore.getState().setSession({ a: { name: 'A', isPersonal: true, hasManagement: true } }, 'a', '/jmap');
    expect(sessionStorage.getItem('xs-admin-session') ?? '').not.toMatch(/token/i);
  });
});
