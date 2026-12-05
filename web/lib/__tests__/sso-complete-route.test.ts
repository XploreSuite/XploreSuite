// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// POST /api/auth/sso/complete: the browser's own sign-in, with the refresh
// token in the slot's cookie. There is no mobile or desktop app hand-off: a
// pending record still carrying one of the old fields signs in this browser
// and hands nothing on.

vi.mock('@/lib/auth/session-secret', () => ({
  getSessionSecret: () => 's'.repeat(64),
  hasSessionSecret: () => true,
}));
vi.mock('@/lib/logger', () => ({
  logger: { warn: () => {}, error: () => {}, info: () => {}, debug: () => {} },
}));

const jar = new Map<string, string>();
const cookieStore = {
  get: (name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined),
  set: (name: string, value: string) => { jar.set(name, value); },
  delete: (arg: string | { name: string }) => { jar.delete(typeof arg === 'string' ? arg : arg.name); },
  getAll: () => [...jar].map(([name, value]) => ({ name, value })),
};
vi.mock('next/headers', () => ({ cookies: async () => cookieStore }));

const exchangeCodeForTokens = vi.fn();
let tokenEndpoint = 'https://idp.example.net/token';
vi.mock('@/lib/oauth/token-exchange', () => ({
  exchangeCodeForTokens: (...args: unknown[]) => exchangeCodeForTokens(...args),
  getTokenEndpoint: async () => tokenEndpoint,
  getRequiredConfig: () => ({ clientId: 'webmail', serverUrl: 'https://mail.example.org', discoveryUrl: 'https://idp.example.net' }),
}));

import { encryptPayload } from '@/lib/auth/crypto';
import { POST } from '@/app/api/auth/sso/complete/route';

function pending(extra: Record<string, unknown> = {}) {
  jar.set('sso_pending', encryptPayload({
    state: 'state-1',
    code_verifier: 'verifier-1',
    redirect_uri: 'https://webmail.example/en/auth/callback',
    created_at: Date.now(),
    ...extra,
  }, 'sso-pending'));
}

async function complete(extra: Record<string, unknown> = {}) {
  const res = await POST(new NextRequest('https://webmail.example/api/auth/sso/complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'sec-fetch-site': 'same-origin' },
    body: JSON.stringify({ code: 'code-1', state: 'state-1', ...extra }),
  }));
  return { status: res.status, body: await res.json() };
}

beforeEach(() => {
  jar.clear();
  tokenEndpoint = 'https://idp.example.net/token';
  exchangeCodeForTokens.mockReset().mockResolvedValue({ access_token: 'at', refresh_token: 'rt', expires_in: 3600 });
});

describe('/api/auth/sso/complete', () => {
  it('refuses a pending record that names a purpose (the old pairing re-auth) and spends nothing', async () => {
    pending({ purpose: 'reauth', slot: 0 });
    const res = await complete();
    expect(res.status).toBe(400);
    expect(exchangeCodeForTokens).not.toHaveBeenCalled();
    expect(jar.has('jmap_rt')).toBe(false);
    expect(jar.has('sso_pending')).toBe(false);
  });

  it('still completes an ordinary login', async () => {
    pending();
    const res = await complete();
    expect(res.status).toBe(200);
    expect(exchangeCodeForTokens).toHaveBeenCalledOnce();
    expect(jar.get('jmap_rt')).toBe('rt');
  });

  it('writes a sixth account to its own slot, not over the first account', async () => {
    jar.set('jmap_rt', 'first-account-rt');
    pending();
    const res = await complete({ slot: 5 });
    expect(res.status).toBe(200);
    expect(jar.get('jmap_rt_5')).toBe('rt');
    expect(jar.get('jmap_rt')).toBe('first-account-rt');
  });

  it('falls back to slot 0 for a slot outside the account range', async () => {
    pending();
    await complete({ slot: 50 });
    expect(jar.get('jmap_rt')).toBe('rt');
    expect(jar.has('jmap_rt_50')).toBe(false);
  });
});

describe('/api/auth/sso/complete without app hand-offs', () => {
  it('signs this browser in and hands no code on, whatever old hand-off fields the record holds', async () => {
    pending({
      mobile_redirect_uri: 'com.example.app:/auth/callback',
      mobile_state: 'm-1',
      mobile_code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    });
    const res = await complete();
    expect(res.status).toBe(200);
    expect(jar.get('jmap_rt')).toBe('rt');
    expect(res.body).not.toHaveProperty('mobile_handoff_code');
    expect(res.body).not.toHaveProperty('mobile_redirect_uri');
    expect(res.body).not.toHaveProperty('token_endpoint');
    expect(JSON.stringify(res.body)).not.toContain('"rt"');
  });
});
