// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// What the catch-all of a sign-in or session route logs:
// the error's message, except a JSON parser's. A parser quotes the text it
// read, here a request body with a password in it or a stored record with
// tokens, so the log gets a fixed message instead.

const SECRET = 'TOKEN-SECRET';
const hoisted = vi.hoisted(() => ({
  logged: [] as unknown[][],
  /** A parser's error over a record that holds a token. */
  garbled: () => new SyntaxError('Unexpected token \'T\', "{"t":TOKEN-SECRET}" is not valid JSON'),
  /** Reading these cookies fails like a garbled record. */
  explode: false,
  /** Settings a case turns on. */
  config: {} as Record<string, unknown>,
}));

vi.mock('@/lib/logger', () => {
  const record = (...args: unknown[]) => { hoisted.logged.push(args); };
  return { logger: { warn: record, error: record, debug: record, info: record } };
});
vi.mock('@/lib/auth/session-secret', () => ({ getSessionSecret: () => 's'.repeat(64), hasSessionSecret: () => true }));
vi.mock('@/lib/admin/config-manager', () => ({
  configManager: {
    ensureLoaded: async () => {},
    get: (key: string, fallback?: unknown) => (key in hoisted.config ? hoisted.config[key] : key === 'jmapServerUrl' ? 'https://mail.example' : fallback),
    getPolicy: () => ({}),
  },
}));
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: () => { if (hoisted.explode) throw hoisted.garbled(); return undefined; },
    set: () => {},
    delete: () => {},
    getAll: () => [],
  }),
}));
vi.mock('@/lib/security/url-guard', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/security/url-guard')>()),
  fetchPublicUrl: async () => { throw hoisted.garbled(); },
}));

const SAME_ORIGIN = { 'sec-fetch-site': 'same-origin', 'sec-fetch-mode': 'cors', 'sec-fetch-dest': 'empty', 'content-type': 'application/json', origin: 'https://webmail.example' };
/** Short enough for the parser to quote it whole. */
const GARBLED_BODY = `{"p":${SECRET}}`;

const post = (path: string, body: unknown, headers: Record<string, string> = SAME_ORIGIN) => new NextRequest(`https://webmail.example${path}`, {
  method: 'POST',
  headers,
  body: typeof body === 'string' ? body : JSON.stringify(body),
});
const get = (path: string, method = 'GET') => new NextRequest(`https://webmail.example${path}`, { method, headers: SAME_ORIGIN });

const cases: Array<[string, () => Promise<Response>]> = [
  ['password sign-in, a body that is not JSON', async () => (await import('@/app/api/auth/session/route')).POST(post('/api/auth/session', GARBLED_BODY))],
  ['two-factor sign-in, a body that is not JSON', async () => (await import('@/app/api/auth/totp-token-exchange/route')).POST(post('/api/auth/totp-token-exchange', GARBLED_BODY))],
  ['session restore', async () => { hoisted.explode = true; return (await import('@/app/api/auth/session/route')).GET(get('/api/auth/session')); }],
  ['session credentials', async () => { hoisted.explode = true; return (await import('@/app/api/auth/session/route')).PUT(get('/api/auth/session', 'PUT')); }],
  ['sign-out', async () => { hoisted.explode = true; return (await import('@/app/api/auth/session/route')).DELETE(get('/api/auth/session', 'DELETE')); }],
  ['auth context, a body that is not JSON (it carries the Authorization value)', async () => (await import('@/app/api/auth/xploresuite-context/route')).POST(post('/api/auth/xploresuite-context', GARBLED_BODY))],
  ['SSO start, a body that is not JSON', async () => (await import('@/app/api/auth/sso/start/route')).POST(post('/api/auth/sso/start', GARBLED_BODY))],
];

/** Routes that answer without a 5xx and still log the error. */
const answeringCases: Array<[string, () => Promise<Response>]> = [
  ['sign-in pre-check, the mail server answer garbled', async () => (await import('@/app/api/auth/verify/route')).POST(post('/api/auth/verify', { serverUrl: 'https://mail.example', username: 'u', password: 'p' }))],
  ['mail server lookup for an address, an answer garbled', async () => {
    hoisted.config = { allowCustomJmapEndpoint: true };
    return (await import('@/app/api/auth/discover-server/route')).POST(post('/api/auth/discover-server', { email: 'u@lookup.example' }));
  }],
];

// The mail server's answer to the pre-check, and the domain's to the lookup, come garbled.
vi.mock('@/lib/auth/verify-jmap-auth', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/auth/verify-jmap-auth')>()),
  verifyJmapAuth: async () => { throw hoisted.garbled(); },
}));
vi.mock('@/lib/auth/discover-mail-server', () => ({
  discoverMailServer: async () => { throw hoisted.garbled(); },
}));

// Every route is loaded once, on first use.
vi.setConfig({ testTimeout: 30_000 });

function expectFixedMessage() {
  const text = JSON.stringify(hoisted.logged);
  expect(hoisted.logged.length).toBeGreaterThan(0);
  expect(text).not.toContain(SECRET);
  expect(text).toContain('Not valid JSON');
}

describe('what a sign-in or session route logs of a garbled body or record', () => {
  beforeEach(() => {
    hoisted.logged.length = 0;
    hoisted.explode = false;
    hoisted.config = {};
  });

  it.each(cases)('%s: a fixed message, nothing of the text', async (_name, call) => {
    const res = await call();
    expect(res.status).toBeGreaterThanOrEqual(500);
    expectFixedMessage();
  });

  it.each(answeringCases)('%s: a fixed message, nothing of the text', async (_name, call) => {
    await call();
    expectFixedMessage();
  });
});
