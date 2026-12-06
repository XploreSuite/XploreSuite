// A Lite sign-in counts only once its tokens are stored: a full page load
// straight after it (a reload, a link opened with a full navigation) must
// find the session, not the sign-in form. Sealing a token is slow work on
// IndexedDB and WebCrypto; under load it took longer than the page took to
// show the mail and navigate away. Token values here are made up.
import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/lite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lite')>()),
  IS_LITE: true,
}));

import { JMAPClient } from '@/lib/jmap/client';
import * as browserNavigation from '@/lib/browser-navigation';
import { useAuthStore } from '../auth-store';
import { useAccountStore } from '../account-store';
import { forgetLiteTokenMemory, liteRefreshTokens, readLiteAccessToken, readLiteRefreshToken, replaceLiteRefreshToken, saveLiteAccessToken, saveLiteRefreshToken, settleLiteTokenStorage } from '@/lib/auth/lite-tokens';
import { saveLiteOAuthFlow } from '@/lib/auth/lite-oauth';

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

const SERVER = 'https://mail.example.com';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Stalwart's login and token endpoints; `calls` lists the mail-server requests. */
function stalwartFetch() {
  const calls: string[] = [];
  vi.stubGlobal('fetch', vi.fn(async (input: FetchInput, init?: FetchInit) => {
    const url = String(input);
    if (url === '/config.json') return jsonResponse({ jmapServerUrl: SERVER });
    if (url === '/policy.json') return jsonResponse({});
    if (url.startsWith('/')) throw new Error(`Lite must not call its own origin: ${url}`);
    if (url.startsWith(`${SERVER}/.well-known/`)) return new Response('not found', { status: 404 });
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    if (url === `${SERVER}/api/auth`) return jsonResponse({ type: 'authenticated', client_code: 'CODE' });
    if (url === `${SERVER}/auth/token`) {
      const grant = new URLSearchParams(String(init?.body)).get('grant_type');
      return grant === 'refresh_token'
        ? jsonResponse({ access_token: 'made-up-access-renewed', expires_in: 3600, refresh_token: 'made-up-refresh-renewed' })
        : jsonResponse({ access_token: 'made-up-access-1', expires_in: 3600, refresh_token: 'made-up-refresh-1' });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));
  return calls;
}

/**
 * Holds every WebCrypto seal (AES-GCM encrypt) until `release`, as a slow
 * machine does; the key database work around it runs as usual.
 */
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

/** The sealed token web storage holds for the slot, as the next page load reads it. */
function sealedOnDisk(kind: 'refresh' | 'access', slot = 0): unknown {
  const raw = localStorage.getItem(`xploresuite-lite:${kind}:${slot}`) ?? sessionStorage.getItem(`xploresuite-lite:${kind}:${slot}`);
  return raw ? (JSON.parse(raw) as { sealed?: unknown }).sealed : undefined;
}

function liteStorageKeys(): string[] {
  return [...Object.keys(localStorage), ...Object.keys(sessionStorage)].filter((k) => k.startsWith('xploresuite-lite:'));
}

function signedOutState() {
  useAuthStore.setState({
    isAuthenticated: false,
    isLoading: false,
    error: null,
    serverUrl: null,
    username: null,
    client: null,
    identities: [],
    primaryIdentity: null,
    authMode: 'basic',
    rememberMe: false,
    accessToken: null,
    tokenExpiresAt: null,
    connectionLost: false,
    activeAccountId: null,
    isDemoMode: false,
  });
}

/** A new page load: nothing in memory, only what web storage and IndexedDB hold. */
function reload() {
  forgetLiteTokenMemory();
  signedOutState();
}

/**
 * The refresh token another page load gets back from storage (it also
 * resumes with the stored access token, so this sends nothing).
 */
async function storedRefreshToken(): Promise<string | null> {
  forgetLiteTokenMemory();
  return (await liteRefreshTokens(0)).refreshToken;
}

/** Whether `promise` is still pending after the seal had time to finish, were it not held. */
async function stillPending(promise: Promise<unknown>): Promise<boolean> {
  let settled = false;
  void promise.then(() => { settled = true; }, () => { settled = true; });
  await new Promise((resolve) => setTimeout(resolve, 100));
  return !settled;
}

describe('a Lite sign-in resolves only once the session is stored', () => {
  let seals: ReturnType<typeof holdSeals> | null = null;

  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    forgetLiteTokenMemory();
    window.history.pushState({}, '', '/en/login');
    useAccountStore.setState({ accounts: [], activeAccountId: null, defaultAccountId: null });
    signedOutState();
    vi.spyOn(JMAPClient.prototype, 'connect').mockResolvedValue(undefined);
    vi.spyOn(JMAPClient.prototype, 'getIdentities').mockResolvedValue([]);
    vi.spyOn(JMAPClient.prototype, 'getSessionUsername').mockReturnValue('alice@example.com');
    vi.spyOn(JMAPClient.prototype, 'getUsername').mockReturnValue('alice@example.com');
    vi.spyOn(browserNavigation, 'replaceWindowLocation').mockImplementation(() => {});
  });

  afterEach(async () => {
    seals?.release();
    seals = null;
    await settleLiteTokenStorage();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    await useAuthStore.getState().logoutAll();
    vi.unstubAllGlobals();
  });

  for (const rememberMe of [true, false]) {
    it(`password sign-in waits for both sealed tokens, and a reload right after finds the session (${rememberMe ? 'remembered' : 'this tab only'})`, async () => {
      const calls = stalwartFetch();
      seals = holdSeals();

      const login = useAuthStore.getState().login(SERVER, 'alice', 'made-up-password', undefined, rememberMe);
      await vi.waitFor(() => expect(seals!.waiting).toBeGreaterThan(0));

      expect(await stillPending(login)).toBe(true);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);

      seals.release();
      expect(await login).toBe(true);
      // At the moment sign-in resolves, both tokens are on disk, sealed.
      expect(sealedOnDisk('refresh')).toEqual(expect.any(String));
      expect(sealedOnDisk('access')).toEqual(expect.any(String));

      reload();
      calls.length = 0;
      await useAuthStore.getState().checkAuth();

      // The reload resumes with the stored access token: no renewal, no sign-in form.
      expect(calls).toEqual([]);
      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(useAuthStore.getState().client?.getAuthHeader()).toBe('Bearer made-up-access-1');
      expect(await storedRefreshToken()).toBe('made-up-refresh-1');
      expect(calls).toEqual([]);
    });
  }

  it('OAuth code sign-in waits for both sealed tokens, and a reload right after finds the session', async () => {
    const calls = stalwartFetch();
    const redirect = `${SERVER}/webmail/oauth/callback`;
    saveLiteOAuthFlow({ tokenEndpoint: `${SERVER}/auth/token`, clientId: 'xploresuite-web', redirectUri: redirect, persistent: true });
    sessionStorage.setItem('oauth_cookie_slot', '0');
    seals = holdSeals();

    const login = useAuthStore.getState().loginWithOAuth(SERVER, 'CODE', 'VERIFIER', redirect);
    await vi.waitFor(() => expect(seals!.waiting).toBeGreaterThan(0));

    expect(await stillPending(login)).toBe(true);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);

    seals.release();
    expect(await login).toBe(true);
    expect(sealedOnDisk('refresh')).toEqual(expect.any(String));
    expect(sealedOnDisk('access')).toEqual(expect.any(String));

    reload();
    calls.length = 0;
    await useAuthStore.getState().checkAuth();

    expect(calls).toEqual([]);
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().client?.getAuthHeader()).toBe('Bearer made-up-access-1');
    expect(await storedRefreshToken()).toBe('made-up-refresh-1');
    expect(calls).toEqual([]);
    expect(JSON.parse(localStorage.getItem('xploresuite-lite:refresh:0')!).username).toBe('alice@example.com');
  });

  it('a browser that cannot store the tokens still signs in, keeps the session in the page, and logs it', async () => {
    stalwartFetch();
    vi.spyOn(crypto.subtle, 'encrypt').mockRejectedValue(new DOMException('The operation failed', 'OperationError'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});

    expect(await useAuthStore.getState().login(SERVER, 'alice', 'made-up-password', undefined, true)).toBe(true);

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().client?.getAuthHeader()).toBe('Bearer made-up-access-1');
    // Nothing half-written is left for the next page load (after the one retry, which fails too), and nothing in clear.
    await settleLiteTokenStorage();
    await vi.waitFor(() => expect(liteStorageKeys()).toEqual([]));
    expect(readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-1');
    expect(readLiteAccessToken(0)?.accessToken).toBe('made-up-access-1');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[auth] Could not store the session of slot 0'));
    expect(JSON.stringify(warn.mock.calls)).not.toContain('made-up-');
  });
});

/** Web Locks with one holder at a time and waiters in order, like the browser's (one lock manager for every "tab"). */
function fakeLocks() {
  const queues = new Map<string, Promise<unknown>>();
  const held = new Set<string>();
  return {
    request(name: string, options: { signal?: AbortSignal; ifAvailable?: boolean }, callback: (lock: unknown) => unknown) {
      if (options.ifAvailable && held.has(name)) return Promise.resolve(callback(null));
      const previous = queues.get(name) ?? Promise.resolve();
      const run = new Promise((resolve, reject) => {
        let aborted = false;
        options.signal?.addEventListener('abort', () => {
          aborted = true;
          reject(Object.assign(new Error('aborted'), { name: 'AbortError' }));
        });
        void previous.catch(() => {}).then(() => {
          if (aborted) return;
          held.add(name);
          Promise.resolve(callback({})).then(resolve, reject).finally(() => held.delete(name));
        });
      });
      queues.set(name, run.catch(() => {}));
      return run;
    },
  };
}

function stubLocks(locks: unknown) {
  Object.defineProperty(navigator, 'locks', { value: locks, configurable: true });
}

/**
 * An account signed in on an earlier visit, with "remember me": listed, and
 * its tokens stored sealed. This page has nothing in memory yet.
 */
async function signedInEarlier(): Promise<void> {
  const accountStore = useAccountStore.getState();
  accountStore.addAccount({
    label: 'alice@example.com',
    serverUrl: SERVER,
    username: 'alice@example.com',
    authMode: 'oauth',
    rememberMe: true,
    displayName: 'alice@example.com',
    email: 'alice@example.com',
    lastLoginAt: Date.now(),
    isConnected: false,
    hasError: false,
    isDefault: true,
  });
  expect(useAccountStore.getState().accounts[0].cookieSlot).toBe(0);
  expect(await saveLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice@example.com', refreshToken: 'made-up-refresh-1' }, true)).toBe(true);
  expect(await saveLiteAccessToken(0, 'made-up-access-1', 3600, true)).toBe(true);
  reload();
}

describe('a Lite page load and a sign-in another tab has not finished storing', () => {
  let seals: ReturnType<typeof holdSeals> | null = null;

  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    forgetLiteTokenMemory();
    window.history.pushState({}, '', '/en/login');
    useAccountStore.setState({ accounts: [], activeAccountId: null, defaultAccountId: null });
    signedOutState();
    vi.spyOn(JMAPClient.prototype, 'connect').mockResolvedValue(undefined);
    vi.spyOn(JMAPClient.prototype, 'getIdentities').mockResolvedValue([]);
    vi.spyOn(JMAPClient.prototype, 'getSessionUsername').mockReturnValue('alice@example.com');
    vi.spyOn(JMAPClient.prototype, 'getUsername').mockReturnValue('alice@example.com');
    vi.spyOn(browserNavigation, 'replaceWindowLocation').mockImplementation(() => {});
  });

  afterEach(async () => {
    seals?.release();
    seals = null;
    await settleLiteTokenStorage();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    await useAuthStore.getState().logoutAll();
    vi.unstubAllGlobals();
    stubLocks(undefined);
  });

  for (const withLocks of [true, false]) {
    it(`a record a closed tab left half-stored is cleared at once: no pause, the signed-out state (${withLocks ? 'Web Locks' : 'no Web Locks'})`, async () => {
      stalwartFetch();
      if (withLocks) stubLocks(fakeLocks());
      await signedInEarlier();

      // The account signed in again in a tab that was closed a second later,
      // before its tokens were sealed: the records it started are all that is left.
      for (const kind of ['refresh', 'access'] as const) {
        const key = `xploresuite-lite:${kind}:0`;
        const record = JSON.parse(localStorage.getItem(key)!) as Record<string, unknown>;
        localStorage.setItem(key, JSON.stringify({ ...record, id: `closed-tab-${kind}`, sealed: null, sealingSince: Date.now() - 60_000 }));
      }

      reload();
      const started = performance.now();
      await useAuthStore.getState().checkAuth();
      const took = performance.now() - started;

      // Before: every page load waited 2 s on the record, then signed out.
      expect(took).toBeLessThan(1000);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
      expect(useAuthStore.getState().client).toBeNull();
      expect(liteStorageKeys()).toEqual([]);

      // And the next page load has nothing to wait on.
      reload();
      const again = performance.now();
      await useAuthStore.getState().checkAuth();
      expect(performance.now() - again).toBeLessThan(1000);
      expect(useAuthStore.getState().isAuthenticated).toBe(false);
    });
  }

  it('a page load while another tab is still sealing its new sign-in waits for it, past 2 s, and resumes with it', async () => {
    const calls = stalwartFetch();
    stubLocks(fakeLocks());
    await signedInEarlier();

    // Tab A signs the account in again, on a busy machine: its seal takes 3 s.
    seals = holdSeals();
    const tabA = Promise.all([
      replaceLiteRefreshToken(0, { serverUrl: SERVER, username: 'alice@example.com', refreshToken: 'made-up-refresh-A' }, true, false),
      saveLiteAccessToken(0, 'made-up-access-A', 3600, true),
    ]);
    await vi.waitFor(() => expect(seals!.waiting).toBeGreaterThan(0));

    // Tab B loads meanwhile.
    reload();
    calls.length = 0;
    let restored = false;
    const restore = useAuthStore.getState().checkAuth().then(() => { restored = true; });
    await new Promise((resolve) => setTimeout(resolve, 3000));

    // Tab B neither gave up nor cleared the slot tab A is writing.
    expect(restored).toBe(false);
    expect(sealedOnDisk('refresh')).toBeNull();
    expect(sealedOnDisk('access')).toBeNull();
    expect(useAccountStore.getState().accounts).toHaveLength(1);

    seals.release();
    expect((await tabA)[0].stored).toBe(true);
    await restore;

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().client?.getAuthHeader()).toBe('Bearer made-up-access-A');
    expect(await storedRefreshToken()).toBe('made-up-refresh-A');
    // Resumed with tab A's tokens: no renewal of its own.
    expect(calls).toEqual([]);
  }, 15_000);
});
