// A browser whose IndexedDB accepts the request to open the key database and
// then never answers it (no success, no error): from inside the page that
// looks the same as a device so busy the answer comes seconds late, so the
// save keeps waiting (a late answer counts), the session stays in the page,
// and a renewal still comes back. A page load that can't unseal keeps waiting
// too (the page says so after 10 s and can ask again), never a sign-out. A real error (blocked, aborted, quota) is
// a failure at once, and the next save tries again. Token values are made up.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const SERVER = 'https://mail.example.org';

/** An IndexedDB whose open() hands back a request nobody ever answers. */
function silentIndexedDb(): IDBFactory {
  const request = () => ({ result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null });
  return { open: request, deleteDatabase: request, databases: async () => [], cmp: () => 0 } as unknown as IDBFactory;
}

describe('Lite tokens when the key database never answers', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    window.localStorage.clear();
    window.sessionStorage.clear();
    vi.stubGlobal('indexedDB', silentIndexedDb());
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('still finishes a renewal', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice@example.org', refreshToken: 'made-up-refresh-token-0001', clientId: 'xploresuite-web' }, true);
    tokens.saveLiteAccessToken(0, 'made-up-access-token-0001', 3600, true);
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'made-up-access-token-0002', expires_in: 3600 }), { status: 200 })));

    let outcome: unknown = 'still waiting';
    void tokens.liteRefreshTokens(0).then((value) => { outcome = value; }, (error) => { outcome = error; });
    // Far longer than any wait a renewal may spend on storage.
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    expect(outcome).not.toBe('still waiting');
    expect(outcome).toMatchObject({ accessToken: 'made-up-access-token-0002' });
  });

  it('keeps the session in the page while the save waits, with no token in clear in storage', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice@example.org', refreshToken: 'made-up-refresh-token-0003', clientId: 'xploresuite-web' }, true);
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);

    // The page still has its token.
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-token-0003');
    // The save still waits: its record is there, unsealed, holding nothing in clear.
    const stored = window.localStorage.getItem('xploresuite-lite:refresh:0');
    expect(stored && JSON.parse(stored).sealed).toBeNull();
    expect(storedLiteText()).not.toContain('made-up-refresh-token-0003');
  });
  it('a sign-out clears the stored session at once and still revokes the token this page holds', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice@example.org', refreshToken: 'made-up-refresh-token-0005', revocationEndpoint: `${SERVER}/auth/revoke` }, true);
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const retired = tokens.retireLiteRefreshToken(0, true);
    expect(storedLiteText()).toBe('');
    await vi.advanceTimersByTimeAsync(1000);
    await retired;
    expect(fetchMock).toHaveBeenCalledWith(`${SERVER}/auth/revoke`, expect.objectContaining({ method: 'POST' }));
  });
});

function storedLiteText(): string {
  const parts: string[] = [];
  for (const store of [window.localStorage, window.sessionStorage]) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i)!;
      if (key.startsWith('xploresuite-lite:')) parts.push(key, store.getItem(key) ?? '');
    }
  }
  return parts.join('\n');
}

type Failure = 'blocked' | 'commit-aborts' | 'quota-on-put';

/**
 * An IndexedDB that opens and reads but fails its writes, or whose open is
 * blocked (another tab holds the database for a version change) and never
 * goes on.
 */
function failingIndexedDb(failure: Failure): IDBFactory {
  const later = (fn: () => void) => setTimeout(fn, 0);
  type Handlers = { onsuccess?: () => void; onerror?: () => void; onblocked?: () => void; result?: unknown; error?: unknown };
  const open = (_name: string, version?: number) => {
    const request: Handlers & { onupgradeneeded?: (event: { oldVersion: number }) => void; transaction?: { abort: () => void } } = {};
    // An open without a version (lib/idb-rename.ts looking for the old database's name): it isn't there.
    if (version === undefined) {
      later(() => {
        request.transaction = { abort: () => {} };
        request.onupgradeneeded?.({ oldVersion: 0 });
        (request.onerror as ((event: { preventDefault: () => void }) => void) | undefined)?.({ preventDefault: () => {} });
      });
      return request;
    }
    if (failure === 'blocked') {
      later(() => request.onblocked?.());
      return request;
    }
    const db = {
      objectStoreNames: { contains: () => true },
      close: () => {},
      onversionchange: null,
      transaction: () => {
        const tx: { error?: unknown; oncomplete?: () => void; onabort?: () => void; onerror?: () => void; objectStore?: () => unknown } = {};
        tx.objectStore = () => ({
          get: () => {
            const r: Handlers = {};
            later(() => { r.result = undefined; r.onsuccess?.(); });
            return r;
          },
          put: () => {
            const r: Handlers = {};
            const quota = new DOMException('The quota has been exceeded.', 'QuotaExceededError');
            later(() => {
              if (failure === 'quota-on-put') {
                r.error = quota;
                r.onerror?.();
              } else {
                // The request goes through; committing the transaction does not.
                r.onsuccess?.();
              }
              tx.error = quota;
              later(() => tx.onabort?.());
            });
            return r;
          },
        });
        return tx;
      },
    };
    later(() => { request.result = db; request.onsuccess?.(); });
    return request;
  };
  const deleteDatabase = () => {
    const r: Handlers = {};
    later(() => r.onsuccess?.());
    return r;
  };
  return { open, deleteDatabase, databases: async () => [], cmp: () => 0 } as unknown as IDBFactory;
}

describe('Lite tokens when the key database fails', () => {
  beforeEach(() => {
    vi.resetModules();
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('counts an open another tab blocks as a failure at once, keeps the session in the page, and tries again next time', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', failingIndexedDb('blocked'));
    const tokens = await import('@/lib/auth/lite-tokens');
    tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-token-0101' }, true);
    tokens.saveLiteAccessToken(0, 'made-up-access-token-0101', 3600, true);
    await vi.advanceTimersByTimeAsync(60 * 1000);
    expect(storedLiteText()).toBe('');
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-token-0101');
    expect(tokens.readLiteAccessToken(0)?.accessToken).toBe('made-up-access-token-0101');
    // A failure is not remembered: the next save tries the database again (and fails again here).
    const again = tokens.saveLiteRefreshToken(1, { serverUrl: SERVER, username: 'bob', refreshToken: 'made-up-refresh-token-0102' }, true);
    expect(window.localStorage.getItem('xploresuite-lite:refresh:1')).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1000);
    expect(await again).toBe(false);
    expect(storedLiteText()).toBe('');
  });

  for (const failure of ['commit-aborts', 'quota-on-put'] as const) {
    it(`falls back at once, writing nothing in clear, when a write fails (${failure})`, async () => {
      vi.stubGlobal('indexedDB', failingIndexedDb(failure));
      const tokens = await import('@/lib/auth/lite-tokens');
      const started = Date.now();
      tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-token-0201' }, true);
      await vi.waitFor(() => expect(window.localStorage.getItem('xploresuite-lite:refresh:0')).toBeNull(), { timeout: 2000 });
      // Well inside the time limit: the failure was heard, not waited out.
      expect(Date.now() - started).toBeLessThan(4000);
      await tokens.settleLiteTokenStorage();
      expect(storedLiteText()).not.toContain('made-up-refresh-token-0201');
      expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-token-0201');
    });
  }

  it('keeps the session in the page when web storage is full', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    // On the prototype: a property set on a Storage object is a stored item.
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
    });
    expect(() => tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-token-0301' }, true)).not.toThrow();
    await tokens.settleLiteTokenStorage();
    expect(storedLiteText()).toBe('');
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-token-0301');
  });

  it('a reload whose key database does not answer keeps waiting, never a sign-out: slow after 10 s of page time, sending nothing', async () => {
    // A session sealed while the database worked.
    const before = await import('@/lib/auth/lite-tokens');
    before.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-token-0401' }, true);
    before.saveLiteAccessToken(0, 'made-up-access-token-0401', 3600, true);
    await before.settleLiteTokenStorage();
    expect(JSON.parse(window.localStorage.getItem('xploresuite-lite:refresh:0')!).sealed).toEqual(expect.any(String));

    // The next page load: the database takes the request and never answers.
    vi.resetModules();
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', silentIndexedDb());
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const after = await import('@/lib/auth/lite-tokens');
    const slow: boolean[] = [];
    after.onLiteTokenLoadSlow((value) => slow.push(value));
    let outcome: unknown = 'still waiting';
    void after.liteRefreshTokens(0).then((value) => { outcome = value; }, (error) => { outcome = error; });
    await vi.advanceTimersByTimeAsync(9 * 1000);
    expect(slow).toEqual([]);
    await vi.advanceTimersByTimeAsync(2 * 1000);
    expect(slow).toEqual([true]);
    // Long after: still waiting, no rejection (the old 5 s limit made this a 401 and the sign-in form).
    await vi.advanceTimersByTimeAsync(5 * 60 * 1000);
    expect(outcome).toBe('still waiting');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(storedLiteText()).not.toContain('made-up-refresh-token-0401');
    expect(storedLiteText()).not.toContain('made-up-access-token-0401');
  });

  it('a sign-out after a reload whose key database does not answer still clears the session at once; the token it cannot read is not revoked', async () => {
    const before = await import('@/lib/auth/lite-tokens');
    before.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-token-0501', revocationEndpoint: `${SERVER}/auth/revoke` }, true);
    await before.settleLiteTokenStorage();

    vi.resetModules();
    vi.useFakeTimers();
    vi.stubGlobal('indexedDB', silentIndexedDb());
    const fetchMock = vi.fn(async () => new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const after = await import('@/lib/auth/lite-tokens');
    let done = false;
    void after.retireLiteRefreshToken(0, true).then(() => { done = true; });
    // Cleared at once: the next page load finds no session.
    expect(storedLiteText()).toBe('');
    // Past 10 s of page time the sign-out stops waiting for the token: a known limit, nothing to revoke with.
    await vi.advanceTimersByTimeAsync(11 * 1000);
    expect(done).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
