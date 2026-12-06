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

  it('waits, without giving up on time, while the key database does not answer: the page keeps the session meanwhile', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.stubGlobal('indexedDB', silentIndexedDb());
    const tokens = await import('@/lib/auth/lite-tokens');

    const refresh = track(tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0002' }, true));
    const access = track(tokens.saveLiteAccessToken(0, 'made-up-access-0002', 3600, true));
    // Far past the old 5 s limit: a slow database is not a failed one.
    await vi.advanceTimersByTimeAsync(60_000);

    expect(refresh.done).toBe(false);
    expect(access.done).toBe(false);
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-0002');
    expect(tokens.readLiteAccessToken(0)?.accessToken).toBe('made-up-access-0002');
    // A reload starts afresh: the step nobody answered stays with the old page.
    tokens.forgetLiteTokenMemory();
  });

  it('a seal the starved page answers after the old 5 s limit still stores the session: a late success wins', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const tokens = await import('@/lib/auth/lite-tokens');
    const seals = holdSeals();

    const refresh = track(tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0006' }, true));
    const access = track(tokens.saveLiteAccessToken(0, 'made-up-access-0006', 3600, true));
    await vi.waitFor(() => expect(seals.waiting).toBeGreaterThan(0));
    // The page gets no CPU for 4.8 s (run 14 probe, context 5), then the seal answers: 5.1 s after it started.
    vi.setSystemTime(Date.now() + 4800);
    await vi.advanceTimersByTimeAsync(5100);
    expect(refresh.done).toBe(false);
    expect(access.done).toBe(false);

    seals.release();
    await vi.waitFor(() => expect(refresh.done && access.done).toBe(true));
    expect(refresh.value).toBe(true);
    expect(access.value).toBe(true);
    expect(sealedOnDisk('refresh')).toEqual(expect.any(String));
    expect(sealedOnDisk('access')).toEqual(expect.any(String));
  });

  it('the next page load after a late seal is still signed in', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const tokens = await import('@/lib/auth/lite-tokens');
    const seals = holdSeals();

    const saves = Promise.all([
      tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0007' }, true),
      tokens.saveLiteAccessToken(0, 'made-up-access-0007', 3600, true),
    ]);
    await vi.waitFor(() => expect(seals.waiting).toBeGreaterThan(0));
    vi.setSystemTime(Date.now() + 4800);
    await vi.advanceTimersByTimeAsync(5100);
    seals.release();
    await saves;
    vi.useRealTimers();

    // A new page load: nothing in memory. It resumes with the stored tokens, no renewal.
    tokens.forgetLiteTokenMemory();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await tokens.liteRefreshTokens(0)).toEqual({ accessToken: 'made-up-access-0007', expiresIn: expect.any(Number), refreshToken: 'made-up-refresh-0007' });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('a renewal that rotates the refresh token goes on after 10 s of page time while its seal is pending, and storage never offers the used token', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    await tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0010' }, true);
    const before = JSON.parse(localStorage.getItem('xploresuite-lite:refresh:0')!) as { id: string; sealed: unknown };
    expect(before.sealed).toEqual(expect.any(String));
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'made-up-access-0010', expires_in: 3600, refresh_token: 'made-up-refresh-0011' }), { status: 200 })));
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const seals = holdSeals();

    const renewal = track(tokens.liteRefreshTokens(0));
    await vi.waitFor(() => expect(seals.waiting).toBeGreaterThan(0));
    await vi.advanceTimersByTimeAsync(9_000);
    expect(renewal.done).toBe(false);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(renewal.value).toMatchObject({ accessToken: 'made-up-access-0010', refreshToken: 'made-up-refresh-0011' });
    // The page goes on with the new tokens; the pre-rotation sealed record went when the new one was written,
    // so a reader finds only the new record, unsealed and under its writer's seal lock: it waits, or reports busy (503).
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-0011');
    const pending = JSON.parse(localStorage.getItem('xploresuite-lite:refresh:0')!) as { id: string; sealed: unknown };
    expect(pending.id).not.toBe(before.id);
    expect(pending.sealed).toBeNull();
    expect(Object.keys(localStorage).map((key) => localStorage.getItem(key)).join('\n')).not.toContain('made-up-refresh-001');

    seals.release();
    await vi.waitFor(() => expect(sealedOnDisk('refresh')).toEqual(expect.any(String)));
    vi.useRealTimers();
    tokens.forgetLiteTokenMemory();
    expect((await tokens.liteRefreshTokens(0)).refreshToken).toBe('made-up-refresh-0011');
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

/** A record a tab started and never finished: the token was never sealed into it. */
function halfStored(kind: 'refresh' | 'access', extra: Record<string, unknown>, slot = 0): void {
  const fields = kind === 'refresh' ? { serverUrl: SERVER, username: 'alice' } : { expiresAt: Math.floor(Date.now() / 1000) + 3600 };
  localStorage.setItem(`xploresuite-lite:${kind}:${slot}`, JSON.stringify({ ...fields, id: `half-${kind}`, sealed: null, ...extra }));
}

describe('a page load and a token record that is not sealed yet', () => {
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

  it('clears a record whose writer is long gone, at once', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    halfStored('refresh', { sealingSince: Date.now() - 60_000 });

    const started = performance.now();
    await expect(tokens.liteRefreshTokens(0)).rejects.toMatchObject({ code: 'refresh_rejected' });
    expect(performance.now() - started).toBeLessThan(500);
    expect(localStorage.getItem('xploresuite-lite:refresh:0')).toBeNull();
  });

  it('gives a record from before writers were stamped the old 2 s, then clears it', async () => {
    vi.useFakeTimers();
    const tokens = await import('@/lib/auth/lite-tokens');
    halfStored('refresh', {});

    let settled = false;
    const load = tokens.liteRefreshTokens(0).catch((error: unknown) => { settled = true; return error; });
    await vi.advanceTimersByTimeAsync(1500);
    expect(settled).toBe(false);
    await vi.advanceTimersByTimeAsync(600);
    expect(await load).toMatchObject({ code: 'refresh_rejected' });
    expect(localStorage.getItem('xploresuite-lite:refresh:0')).toBeNull();
  });

  it('without Web Locks, never clears a record a live tab may still be sealing: an outage, then the session', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    const seals = holdSeals();
    const save = tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0006' }, true);
    await vi.waitFor(() => expect(seals.waiting).toBeGreaterThan(0));
    tokens.forgetLiteTokenMemory();

    // An outage (the caller keeps the account), not a sign-out.
    const error = await tokens.liteRefreshTokens(0).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(tokens.LiteLoginError);
    expect(error).toMatchObject({ code: 'token_exchange_failed', status: 503 });
    expect(sealedOnDisk('refresh')).toBeNull();

    seals.release();
    expect(await save).toBe(true);
    tokens.forgetLiteTokenMemory();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ access_token: 'made-up-access-0006', expires_in: 3600 }), { status: 200 })));
    expect((await tokens.liteRefreshTokens(0)).refreshToken).toBe('made-up-refresh-0006');
  }, 10_000);

  it('a seal stuck behind a key database that stopped answering keeps waiting: the record stays, the page keeps the token', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    for (const slot of [1, 2, 3, 4, 5]) await tokens.saveLiteRefreshToken(slot, { serverUrl: SERVER, username: `user${slot}`, refreshToken: `made-up-refresh-01${slot}` }, true);
    tokens.forgetLiteTokenMemory();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    // Five sign-outs queue an unseal each on a database that no longer answers.
    vi.stubGlobal('indexedDB', silentIndexedDb());
    for (const slot of [1, 2, 3, 4, 5]) void tokens.retireLiteRefreshToken(slot, false);
    const save = track(tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0009' }, true));

    // Past every old limit: a writer gives up only on a real error, never on time.
    await vi.advanceTimersByTimeAsync(60_000);
    expect(save.done).toBe(false);
    expect(sealedOnDisk('refresh')).toBeNull();
    expect(tokens.readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-0009');
    tokens.forgetLiteTokenMemory();
  });

  it('a sealed record keeps none of the sealing stamp', async () => {
    const tokens = await import('@/lib/auth/lite-tokens');
    await tokens.saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice', refreshToken: 'made-up-refresh-0008' }, true);
    expect(Object.keys(JSON.parse(localStorage.getItem('xploresuite-lite:refresh:0')!)).sort()).toEqual(['id', 'sealed', 'serverUrl', 'username']);
  });
});
