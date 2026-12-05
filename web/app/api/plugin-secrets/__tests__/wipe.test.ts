/**
 * @vitest-environment node
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// Deleting everything of one user by name: on an instance that request would be a
// way to delete someone else's connected accounts, so the route has no such path.

const deleted = vi.hoisted(() => [] as unknown[]);
const session = vi.hoisted(() => ({ signedIn: false }));
vi.mock('@/lib/stalwart/credentials', () => ({
  getStalwartCredentials: async () => (session.signedIn ? { accountName: 'me@example.org', serverUrl: 'https://mail.example.org', authHeader: 'x' } : null),
}));
vi.mock('@/lib/admin/config-manager', () => ({
  configManager: { ensureLoaded: async () => {}, get: () => undefined, getPolicy: () => ({ features: { pluginsEnabled: true } }) },
}));
vi.mock('@/lib/plugin-secrets/known-plugins', () => ({
  declaredUserCredential: async () => ({ inject: { type: 'bearer' } }),
}));
vi.mock('@/lib/plugin-secrets/proxy', () => ({
  adminCredentialOrigins: async () => [],
  adminCredentialStatus: async () => [],
}));
vi.mock('@/lib/plugin-secrets/vault', () => ({
  VaultFullError: class extends Error {},
  userKey: (user: { username: string; serverUrl: string }) => `${Buffer.from(`${user.username}:${user.serverUrl}`).toString('hex')}0000000000000000`.slice(0, 64),
  deleteAllUserCredentials: vi.fn(async (user: unknown) => { deleted.push(user); }),
  deleteUserCredentials: vi.fn(async () => {}),
  listUserCredentials: vi.fn(async () => []),
  putUserCredential: vi.fn(async () => {}),
}));

async function remove(query: string, headers: Record<string, string> = { 'sec-fetch-site': 'same-origin' }): Promise<Response> {
  vi.resetModules();
  const { DELETE } = await import('../route');
  return DELETE(new NextRequest(`https://app.local/api/plugin-secrets?${query}`, { method: 'DELETE', headers }));
}

const EVICTED = 'all=true&username=alice&server=https%3A%2F%2Fmail.example.org';

beforeEach(() => {
  deleted.length = 0;
  session.signedIn = false;
  vi.stubEnv('SESSION_SECRET', 'wipe-test-session-secret-wipe-test-session-secret');
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('DELETE /api/plugin-secrets?all=true', () => {
  it('deletes nobody\'s, signed in or not', async () => {
    expect((await remove(EVICTED)).status).toBe(401);
    session.signedIn = true;
    expect((await remove(EVICTED)).status).toBe(400);
    expect((await remove('all=true')).status).toBe(400);
    expect(deleted).toEqual([]);
  });
});
