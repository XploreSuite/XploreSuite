// Saving a Lite sign-in in the browser never ends in a silent sign-out: a save
// the browser refuses shows "couldn't save" with Try again, and a save that is
// merely slow (a starved device) shows "still saving" after 10 s of time the
// page ran, while the sign-in keeps waiting. A reload whose stored sign-in the
// browser is slow to hand back keeps loading (never the sign-in form), says
// "still loading" after 10 s of page time, and resumes when the answer comes.
// Token values are made up.
import 'fake-indexeddb/auto';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/lite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lite')>()),
  IS_LITE: true,
}));

import { JMAPClient } from '@/lib/jmap/client';
import * as browserNavigation from '@/lib/browser-navigation';
import { forgetClientsForTests, useAuthStore } from '@/stores/auth-store';
import { useAccountStore } from '@/stores/account-store';
import { afterActiveTime, resetSessionSaveForTests, useSessionSaveStore } from '@/stores/session-save-store';
import { forgetLiteTokenMemory, liteRefreshTokens, settleLiteTokenStorage } from '@/lib/auth/lite-tokens';
import { SessionSaveNotice } from '../session-save-notice';

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

const SERVER = 'https://mail.example.com';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Stalwart's login and token endpoints. */
function stalwartFetch() {
  vi.stubGlobal('fetch', vi.fn(async (input: FetchInput, init?: FetchInit) => {
    const url = String(input);
    if (url === '/config.json') return jsonResponse({ jmapServerUrl: SERVER });
    if (url === '/policy.json') return jsonResponse({});
    if (url.startsWith('/')) throw new Error(`Lite must not call its own origin: ${url}`);
    if (url.startsWith(`${SERVER}/.well-known/`)) return new Response('not found', { status: 404 });
    if (url === `${SERVER}/api/auth`) return jsonResponse({ type: 'authenticated', client_code: 'CODE' });
    if (url === `${SERVER}/auth/token`) {
      const grant = new URLSearchParams(String(init?.body)).get('grant_type');
      return grant === 'refresh_token'
        ? jsonResponse({ access_token: 'made-up-access-renewed', expires_in: 3600, refresh_token: 'made-up-refresh-renewed' })
        : jsonResponse({ access_token: 'made-up-access-1', expires_in: 3600, refresh_token: 'made-up-refresh-1' });
    }
    throw new Error(`unexpected fetch ${url}`);
  }));
}

/** An IndexedDB whose open() hands back a request nobody ever answers. */
function silentIndexedDb(): IDBFactory {
  const request = () => ({ result: undefined, error: null, onsuccess: null, onerror: null, onupgradeneeded: null, onblocked: null });
  return { open: request, deleteDatabase: request, databases: async () => [], cmp: () => 0 } as unknown as IDBFactory;
}

function track<T>(promise: Promise<T>): { readonly done: boolean } {
  const state = { done: false };
  void promise.then(() => { state.done = true; }, () => { state.done = true; });
  return state;
}

/** Steps fake time 100 ms at a time until `ready` holds (at most `max` ms); returns how long that took. */
async function advanceUntil(ready: () => boolean, max = 30_000): Promise<number> {
  let spent = 0;
  while (!ready() && spent < max) {
    await act(async () => { await vi.advanceTimersByTimeAsync(100); });
    spent += 100;
  }
  expect(ready()).toBe(true);
  return spent;
}

function signedOutState() {
  useAuthStore.setState({
    isAuthenticated: false, isLoading: false, error: null, serverUrl: null, username: null, client: null,
    identities: [], primaryIdentity: null, authMode: 'basic', rememberMe: false, accessToken: null,
    tokenExpiresAt: null, connectionLost: false, activeAccountId: null, isDemoMode: false,
  });
}

describe('the session-save notice', () => {
  let replace: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    forgetLiteTokenMemory();
    resetSessionSaveForTests();
    window.history.pushState({}, '', '/en/login');
    useAccountStore.setState({ accounts: [], activeAccountId: null, defaultAccountId: null });
    signedOutState();
    vi.spyOn(JMAPClient.prototype, 'connect').mockResolvedValue(undefined);
    vi.spyOn(JMAPClient.prototype, 'getIdentities').mockResolvedValue([]);
    vi.spyOn(JMAPClient.prototype, 'getSessionUsername').mockReturnValue('alice@example.com');
    vi.spyOn(JMAPClient.prototype, 'getUsername').mockReturnValue('alice@example.com');
    replace = vi.spyOn(browserNavigation, 'replaceWindowLocation').mockImplementation(() => {});
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    forgetLiteTokenMemory();
    await settleLiteTokenStorage();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    await useAuthStore.getState().logoutAll();
    vi.unstubAllGlobals();
    resetSessionSaveForTests();
  });

  it('a save the browser refuses: "couldn\'t save" with Try again, still signed in, no sign-in page; Try again stores it', async () => {
    stalwartFetch();
    const encrypt = vi.spyOn(crypto.subtle, 'encrypt').mockRejectedValue(new DOMException('The operation failed', 'OperationError'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(<SessionSaveNotice />);

    expect(await useAuthStore.getState().login(SERVER, 'alice', 'made-up-password', undefined, true)).toBe(true);
    await settleLiteTokenStorage();

    const notice = await screen.findByTestId('xs-session-save-notice');
    expect(notice).toHaveAttribute('data-state', 'failed');
    expect(notice).toHaveAttribute('role', 'alert');
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(replace).not.toHaveBeenCalledWith(expect.stringContaining('/login'));

    // The browser lets it store now: Try again saves it, the notice goes, and a reload finds the session.
    encrypt.mockRestore();
    fireEvent.click(screen.getByRole('button', { name: 'try_again' }));
    await vi.waitFor(() => expect(useSessionSaveStore.getState().state).toBe('saved'));
    expect(screen.queryByTestId('xs-session-save-notice')).toBeNull();
    forgetLiteTokenMemory();
    expect((await liteRefreshTokens(0)).refreshToken).toBe('made-up-refresh-1');
  });

  it('a key database that never answers: "still saving" after 10 s of page time, the sign-in keeps waiting, no sign-in page', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    stalwartFetch();
    vi.stubGlobal('indexedDB', silentIndexedDb());
    render(<SessionSaveNotice />);

    const login = track(useAuthStore.getState().login(SERVER, 'alice', 'made-up-password', undefined, true));
    // From the moment the tokens are being saved:
    await advanceUntil(() => useSessionSaveStore.getState().state === 'saving');
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    expect(screen.queryByTestId('xs-session-save-notice')).toBeNull();

    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(screen.getByTestId('xs-session-save-notice')).toHaveAttribute('data-state', 'slow');
    expect(screen.getByRole('button', { name: 'try_again' })).toBeInTheDocument();

    // Long after: still waiting, never dropped, never sent to the sign-in page.
    await act(async () => { await vi.advanceTimersByTimeAsync(120_000); });
    expect(login.done).toBe(false);
    expect(useSessionSaveStore.getState().state).toBe('slow');
    expect(replace).not.toHaveBeenCalledWith(expect.stringContaining('/login'));
  });
});

/** Holds every WebCrypto unseal (AES-GCM decrypt) until `release`: the key database's answer coming late. */
function holdUnseals() {
  const subtle = crypto.subtle;
  const decrypt = subtle.decrypt.bind(subtle);
  let open = false;
  const waiting: Array<() => void> = [];
  vi.spyOn(subtle, 'decrypt').mockImplementation(async (...args: Parameters<SubtleCrypto['decrypt']>) => {
    if (!open) await new Promise<void>((resolve) => waiting.push(resolve));
    return decrypt(...args);
  });
  return {
    get waiting() { return waiting.length; },
    release() { open = true; waiting.splice(0).forEach((resolve) => resolve()); },
  };
}

/** A new page load: nothing in memory, only what web storage and IndexedDB hold. */
function reload() {
  forgetLiteTokenMemory();
  forgetClientsForTests();
  signedOutState();
}

describe('a reload while the browser is slow to hand back the stored sign-in', () => {
  let replace: ReturnType<typeof vi.spyOn>;

  beforeEach(async () => {
    vi.restoreAllMocks();
    sessionStorage.clear();
    localStorage.clear();
    forgetLiteTokenMemory();
    resetSessionSaveForTests();
    window.history.pushState({}, '', '/en/login');
    useAccountStore.setState({ accounts: [], activeAccountId: null, defaultAccountId: null });
    signedOutState();
    vi.spyOn(JMAPClient.prototype, 'connect').mockResolvedValue(undefined);
    vi.spyOn(JMAPClient.prototype, 'getIdentities').mockResolvedValue([]);
    vi.spyOn(JMAPClient.prototype, 'getSessionUsername').mockReturnValue('alice@example.com');
    vi.spyOn(JMAPClient.prototype, 'getUsername').mockReturnValue('alice@example.com');
    replace = vi.spyOn(browserNavigation, 'replaceWindowLocation').mockImplementation(() => {});
    stalwartFetch();
    expect(await useAuthStore.getState().login(SERVER, 'alice', 'made-up-password', undefined, true)).toBe(true);
    window.history.pushState({}, '', '/en/mail');
    replace.mockClear();
  });

  afterEach(async () => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    forgetLiteTokenMemory();
    await settleLiteTokenStorage();
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 404 })));
    await useAuthStore.getState().logoutAll();
    vi.unstubAllGlobals();
    resetSessionSaveForTests();
  });

  it('keeps loading, says so after 10 s of page time with no sign-in page, and resumes when the late answer comes', async () => {
    const unseals = holdUnseals();
    reload();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    render(<SessionSaveNotice />);

    const check = track(useAuthStore.getState().checkAuth());
    // From the moment the page load asks for the stored sign-in:
    await advanceUntil(() => unseals.waiting > 0);
    await act(async () => { await vi.advanceTimersByTimeAsync(9_000); });
    expect(screen.queryByTestId('xs-session-save-notice')).toBeNull();
    await act(async () => { await vi.advanceTimersByTimeAsync(2_000); });
    expect(screen.getByTestId('xs-session-save-notice')).toHaveAttribute('data-state', 'loading');
    expect(screen.getByTestId('xs-session-save-notice')).toHaveAttribute('role', 'status');

    // Long after: still loading, never the sign-in form, nothing reported as an outage.
    await act(async () => { await vi.advanceTimersByTimeAsync(60_000); });
    expect(check.done).toBe(false);
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
    expect(useAuthStore.getState().error).toBeNull();
    expect(replace).not.toHaveBeenCalled();

    // The browser answers: signed in, the notice goes.
    unseals.release();
    await act(async () => { await vi.advanceTimersByTimeAsync(1_000); });
    await vi.waitFor(() => expect(check.done).toBe(true));
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    expect(useAuthStore.getState().client?.getAuthHeader()).toBe('Bearer made-up-access-1');
    expect(screen.queryByTestId('xs-session-save-notice')).toBeNull();
    expect(replace).not.toHaveBeenCalled();
  });

  it('Try again asks the browser again: a key database that never answered, then does, resumes the session', async () => {
    reload();
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const realIndexedDb = indexedDB;
    vi.stubGlobal('indexedDB', silentIndexedDb());
    render(<SessionSaveNotice />);

    const check = track(useAuthStore.getState().checkAuth());
    await advanceUntil(() => useSessionSaveStore.getState().loadSlow);
    expect(screen.getByTestId('xs-session-save-notice')).toHaveAttribute('data-state', 'loading');
    expect(replace).not.toHaveBeenCalled();

    vi.stubGlobal('indexedDB', realIndexedDb);
    vi.useRealTimers();
    fireEvent.click(screen.getByRole('button', { name: 'try_again' }));
    await vi.waitFor(() => expect(check.done).toBe(true));
    expect(useAuthStore.getState().isAuthenticated).toBe(true);
    await vi.waitFor(() => expect(screen.queryByTestId('xs-session-save-notice')).toBeNull());
    expect(replace).not.toHaveBeenCalled();
  });
});

describe('afterActiveTime', () => {
  afterEach(() => vi.useRealTimers());

  it('counts only time the page ran: a slice that fired late (no CPU) does not count', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const fn = vi.fn();
    afterActiveTime(10_000, fn);
    await vi.advanceTimersByTimeAsync(5_000);
    // The page gets no CPU for 4.8 s: the clock moves, the timer slice fires late.
    vi.setSystemTime(Date.now() + 4_800);
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fn).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(300);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it('can be cancelled', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    const fn = vi.fn();
    const cancel = afterActiveTime(1_000, fn);
    await vi.advanceTimersByTimeAsync(500);
    cancel();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(fn).not.toHaveBeenCalled();
  });
});
