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
import { forgetLiteTokenMemory, liteRefreshTokens, readLiteAccessToken, readLiteRefreshToken, settleLiteTokenStorage } from '@/lib/auth/lite-tokens';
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
    // Nothing half-written is left for the next page load, and nothing in clear.
    expect(liteStorageKeys()).toEqual([]);
    expect(readLiteRefreshToken(0)?.refreshToken).toBe('made-up-refresh-1');
    expect(readLiteAccessToken(0)?.accessToken).toBe('made-up-access-1');
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('[auth] Could not store the session of slot 0'));
    expect(JSON.stringify(warn.mock.calls)).not.toContain('made-up-');
  });
});
