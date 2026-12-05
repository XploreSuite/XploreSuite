// Saving a Lite token resolves once the token is stored sealed, so a caller
// (the sign-in) can wait until a page load would find it; and it resolves,
// with `false`, when this browser can't store it. Token values are made up.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SERVER = 'https://mail.example.org';

/** Holds every AES-GCM seal until `release`, as a slow machine does. */
function holdSeals() {
  const subtle = crypto.subtle;
  const encrypt = subtle.encrypt.bind(subtle);
  let open = false;
  const waiting: Array<() => void> = [];
  vi.spyOn(subtle, 'encrypt').mockImplementation(async (...args: Parameters<SubtleCrypto['encrypt']>) => {
    if (!open) await new Promise<void>((resolve) => waiting.push(resolve));
    return encrypt(...args);
  });
  return {
    get waiting() { return waiting.length; },
    release() { open = true; waiting.splice(0).forEach((resolve) => resolve()); },
  };
}

/** An IndexedDB whose open() hands back a request nobody ever answers. */
function silentIndexedDb(): IDBFactory {
  const request = () => ({ result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null });
  return { open: request, deleteDatabase: request, databases: async () => [], cmp: () => 0 } as unknown as IDBFactory;
}

function track<T>(promise: Promise<T>): { readonly done: boolean; readonly value: T | undefined } {
  const state = { done: false, value: undefined as T | undefined };
  void promise.then((value) => { state.done = true; state.value = value; });
  return state;
}

function sealedOnDisk(kind: 'refresh' | 'access', slot = 0): unknown {
  const raw = localStorage.getItem(`xploresuite-lite:${kind}:${slot}`) ?? sessionStorage.getItem(`xploresuite-lite:${kind}:${slot}`);
  return raw ? (JSON.parse(raw) as { sealed?: unknown }).sealed : undefined;
}

describe('Lite token saves resolve once the token is stored', () => {
  beforeEach(() => {
    vi.resetModules();
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('waits for a slow seal, then a new page load finds both tokens', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    const seals = holdSeals();

    const refresh = track(tokens.replaceLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0001' }, true, true));
    const access = track(tokens.saveLiteAccessToken(0, 'made-up-access-0001', 3600, true));
    await vi.waitFor(() => expect(seals.waiting).toBeGreaterThan(0));
    await new Promise((resolve) => setTimeout(resolve, 100));

    // Not stored yet: a page load now would find a record with no token in it.
    expect(refresh.done).toBe(false);
    expect(access.done).toBe(false);
    expect(sealedOnDisk('refresh')).toBeNull();

    seals.release();
    await vi.waitFor(() => expect(refresh.done && access.done).toBe(true));
    expect(refresh.value?.stored).toBe(true);
    expect(access.value).toBe(true);
    expect(sealedOnDisk('refresh')).toEqual(expect.any(String));
    expect(sealedOnDisk('access')).toEqual(expect.any(String));

    // The next page load: nothing in memory. It resumes with the stored access token.
    tokens.forgetLiteTokenMemory();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await tokens.liteRefreshTokens(0)).toEqual({ accessToken: 'made-up-access-0001', expiresIn: expect.any(Number), refreshToken: 'made-up-refresh-0001' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('resolves false, without hanging, when the key database never answers', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', silentIndexedDb());
    const tokens = await import('@/lib/auth/lite-tokens');

    const refresh = track(tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0002' }, true));
    const access = track(tokens.saveLiteAccessToken(0, 'made-up-access-0002', 3600, true));
    // The key database's time limit, and no more.
    await vi.advanceTimersByTimeAsync(5000);

    expect(refresh).toMatchObject({ done: true, value: false });
    expect(access).toMatchObject({ done: true, value: false });
    // The page still has the session; storage holds no half-written record.
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-0002');
    expect(tokens.readLiteAccessToken(0)?.accessToken).toBe('made-up-access-0002');
    expect(sealedOnDisk('refresh')).toBeUndefined();
    expect(sealedOnDisk('access')).toBeUndefined();
  });

  it('resolves false when sealing fails', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    vi.spyOn(crypto.subtle, 'encrypt').mockRejectedValue(new DOMException('The operation failed', 'OperationError'));

    expect(await tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0003' }, false)).toBe(false);
    expect(await tokens.saveLiteAccessToken(0, 'made-up-access-0003', 3600, false)).toBe(false);
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-0003');
    expect(sealedOnDisk('refresh')).toBeUndefined();
  });

  it('a newer save of the slot does not count as a failure of the older one', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    const first = tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0004' }, true);
    const second = tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0005' }, true);
    expect(await Promise.all([first, second])).toEqual([true, true]);
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-0005');
  });
});
