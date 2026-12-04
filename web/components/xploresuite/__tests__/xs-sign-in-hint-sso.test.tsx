// SPDX-License-Identifier: AGPL-3.0-only
import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The one sign-in (XsSignIn) with ?login_hint=: the Lite login's #1860
// behaviour. An account whose domain signs in at an outside provider goes
// straight to that provider; any other account to the server's own page.

vi.stubEnv('NEXT_PUBLIC_BULWARK_LITE', '1');
vi.stubEnv('NEXT_PUBLIC_LITE_TARGET', 'stalwart');

const hint = { value: '' };

vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(hint.value ? { login_hint: hint.value } : {}),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/login',
}));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/login',
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
vi.mock('@/hooks/use-config', () => ({
  useConfig: () => ({ jmapServerUrl: 'https://mail.example.com', rememberMeEnabled: true, isLoading: false }),
}));

const { XsSignIn } = await import('../xs-sign-in');

const SERVER = 'https://mail.example.com';
/** What Stalwart relays for a domain whose directory is an outside OpenID provider. */
const PROVIDER = {
  issuer: 'https://id.example.org',
  authorization_endpoint: 'https://id.example.org/authorize',
  token_endpoint: 'https://id.example.org/token',
  scopes_supported: ['openid', 'offline_access'],
  xploresuite_required_scopes: ['urn:ietf:params:oauth:scope:mail'],
};
/** Stalwart's own metadata, for a domain it signs in itself. */
const OWN = {
  issuer: SERVER,
  authorization_endpoint: `${SERVER}/login`,
  token_endpoint: `${SERVER}/auth/token`,
  scopes_supported: ['openid', 'offline_access'],
};

let discovered: string[];
// Discovery answers are cached per address for the page's lifetime, so each
// test uses a different one.
let next = 0;
const address = () => `user${++next}@example.com`;

function serve(forAccount: object) {
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    const json = (body: object) => new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
    if (url.includes('/api/discover/')) {
      discovered.push(url);
      return json(forAccount);
    }
    if (url.startsWith(`${SERVER}/.well-known/`)) return json(OWN);
    return new Response('not found', { status: 404 });
  }));
}

/** Where the started sign-in redeems its code: the provider's token endpoint or the server's. */
function tokenEndpoint(): string | null {
  const raw = sessionStorage.getItem('oauth_lite_flow');
  return raw ? (JSON.parse(raw) as { tokenEndpoint: string }).tokenEndpoint : null;
}
const started = () => sessionStorage.getItem('oauth_state') !== null;

beforeEach(() => {
  discovered = [];
  hint.value = address();
  sessionStorage.clear();
  vi.spyOn(console, 'error').mockImplementation(() => {}); // jsdom: navigation not implemented
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

afterAll(() => {
  vi.unstubAllEnvs();
});

describe('XsSignIn with a login_hint', () => {
  it('goes straight to the outside provider that signs the account in', async () => {
    serve(PROVIDER);
    render(<XsSignIn />);
    await vi.waitFor(() => expect(started()).toBe(true), { timeout: 10000 });
    expect(discovered[0]).toBe(`${SERVER}/api/discover/${encodeURIComponent(hint.value)}`);
    expect(tokenEndpoint()).toBe(PROVIDER.token_endpoint);
    expect(sessionStorage.getItem('oauth_server_url')).toBe(SERVER);
  });

  it('goes to the server\'s own page for an account it signs in itself', async () => {
    serve(OWN);
    render(<XsSignIn />);
    await vi.waitFor(() => expect(started()).toBe(true), { timeout: 10000 });
    expect(discovered).toHaveLength(1);
    expect(tokenEndpoint()).toBe(OWN.token_endpoint);
  });

  it('asks nobody about an account when none was handed over', async () => {
    hint.value = '';
    serve(PROVIDER);
    render(<XsSignIn />);
    await vi.waitFor(() => expect(started()).toBe(true), { timeout: 10000 });
    expect(discovered).toEqual([]);
    expect(tokenEndpoint()).toBe(OWN.token_endpoint);
  });

  it('waits for a click after a sign-out on purpose, then goes to the provider', async () => {
    sessionStorage.setItem('signed_out', String(Date.now() - 5_000));
    serve(PROVIDER);
    render(<XsSignIn />);
    const button = await screen.findByRole('button', { name: 'sign_in' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(started()).toBe(false);
    fireEvent.click(button);
    await vi.waitFor(() => expect(started()).toBe(true), { timeout: 10000 });
    expect(tokenEndpoint()).toBe(PROVIDER.token_endpoint);
  });

  it('waits for a click right after the last attempt, so a failed one cannot loop', async () => {
    sessionStorage.setItem('sso_attempted', String(Date.now() - 1_000));
    serve(PROVIDER);
    render(<XsSignIn />);
    await screen.findByRole('button', { name: 'sign_in' });
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(started()).toBe(false);
  });
});
