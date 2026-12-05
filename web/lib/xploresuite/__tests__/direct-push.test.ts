// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { IJMAPClient } from '@/lib/jmap/client-interface';
import type { EmailPushConfig, Mailbox, PushSubscription as JmapPushSubscription } from '@/lib/jmap/types';
import { jmapSetError } from '@/lib/jmap/jmap-error';
import type { WebPushStepError } from '@/lib/web-push-errors';
import { FakeCaches } from '@/lib/__tests__/sw-harness';

// This build carries direct push (what NEXT_PUBLIC_LITE_TARGET=stalwart gives).
vi.mock('@/lib/xploresuite/direct-push-flag', () => ({
  XS_DIRECT_PUSH: true,
  XS_SERVICE_WORKER_FILE: 'xs-sw.js',
  xsLiteMount: () => '',
}));

const ACCOUNT_ID = 'acc-1';
const ORIGIN = window.location.origin;
const VAPID_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i === 0 ? 4 : i));
const RELAY_VAPID_BYTES = Uint8Array.from({ length: 65 }, (_, i) => (i === 0 ? 4 : 200 - i));
const toB64Url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const VAPID = toB64Url(VAPID_BYTES);
const P256DH = new Uint8Array([1, 2, 3]);
const AUTH = new Uint8Array([9, 8, 7]);

// ------------------------------------------------------------------ browser fakes

class FakeBrowserSubscription {
  unsubscribe = vi.fn(async () => { browser.subscription = null; return true; });
  options: { applicationServerKey: ArrayBuffer };
  constructor(public endpoint: string, key: Uint8Array) {
    this.options = { applicationServerKey: key.slice().buffer };
  }
  getKey(name: string) {
    return (name === 'p256dh' ? P256DH : AUTH).slice().buffer;
  }
}

const browser = {
  subscription: null as FakeBrowserSubscription | null,
  endpointCounter: 0,
  listeners: new Set<(event: MessageEvent) => void>(),
  subscribe: vi.fn(),
  register: vi.fn(),
};

function post(data: unknown) {
  for (const fn of browser.listeners) fn({ data } as MessageEvent);
}

const registration = {
  active: { state: 'activated' },
  installing: null,
  waiting: null,
  pushManager: {
    getSubscription: async () => browser.subscription,
    subscribe: (options: { applicationServerKey: Uint8Array }) => browser.subscribe(options),
  },
};

function installBrowser(permission: NotificationPermission = 'granted') {
  browser.subscription = null;
  browser.endpointCounter = 0;
  browser.listeners.clear();
  browser.subscribe = vi.fn(async (options: { applicationServerKey: Uint8Array }) => {
    browser.endpointCounter++;
    browser.subscription = new FakeBrowserSubscription(`https://push.example.net/ep-${browser.endpointCounter}`, new Uint8Array(options.applicationServerKey));
    return browser.subscription;
  });
  browser.register = vi.fn(async () => registration);
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {
      register: browser.register,
      getRegistration: async () => registration,
      ready: Promise.resolve(registration),
      addEventListener: (_type: string, fn: (event: MessageEvent) => void) => browser.listeners.add(fn),
      removeEventListener: (_type: string, fn: (event: MessageEvent) => void) => browser.listeners.delete(fn),
      startMessages: () => {},
    },
  });
  Object.defineProperty(window, 'PushManager', { configurable: true, value: function PushManager() {} });
  const NotificationStub = { permission, requestPermission: vi.fn(async () => permission) };
  Object.defineProperty(window, 'Notification', { configurable: true, value: NotificationStub });
  Object.defineProperty(globalThis, 'Notification', { configurable: true, value: NotificationStub });
}

// ------------------------------------------------------------------ JMAP fake

interface ServerSub extends JmapPushSubscription {
  verified: boolean;
  keysSent?: unknown;
}

interface FakeServer {
  subs: ServerSub[];
  nextId: number;
  created: Array<Record<string, unknown>>;
  updates: Array<{ id: string; patch: Record<string, unknown> }>;
  verified: Array<{ id: string; code: string }>;
  destroyed: string[];
  /** What happens when a subscription is created: by default the worker posts the code at once. */
  onCreate: (id: string) => void;
}

const server: FakeServer = {
  subs: [], nextId: 1, created: [], updates: [], verified: [], destroyed: [], onCreate: () => {},
};

function makeClient(overrides: { vapid?: string | null; emailPush?: boolean } = {}): IJMAPClient {
  const capabilities: Record<string, unknown> = { 'urn:ietf:params:jmap:core': {}, 'urn:ietf:params:jmap:mail': {} };
  if (overrides.vapid !== null) capabilities['urn:ietf:params:jmap:webpush-vapid'] = { applicationServerKey: overrides.vapid ?? VAPID };
  if (overrides.emailPush !== false) capabilities['urn:ietf:params:jmap:emailpush'] = {};
  const mailboxes = [
    { id: 'mb-inbox', role: 'inbox', accountId: ACCOUNT_ID },
    { id: 'mb-junk', role: 'junk', accountId: ACCOUNT_ID },
  ] as unknown as Mailbox[];
  return {
    getAccountId: () => ACCOUNT_ID,
    getCapabilities: () => capabilities,
    hasAccountCapability: () => false,
    getAccountInfo: () => null,
    getIdentities: async () => [],
    getAllMailboxes: async () => mailboxes,
    listPushSubscriptions: vi.fn(async () => server.subs.map((s) => ({ ...s }))),
    createPushSubscription: vi.fn(async (params: Record<string, unknown>) => {
      server.created.push(params);
      const id = String(server.nextId++);
      server.subs.push({
        id,
        deviceClientId: params.deviceClientId as string,
        url: params.url as string,
        keys: null,
        keysSent: params.keys,
        expires: params.expires as string,
        types: params.types as string[],
        emailPush: (params.emailPush as Record<string, EmailPushConfig>) ?? null,
        verified: false,
      });
      server.onCreate(id);
      return id;
    }),
    verifyPushSubscription: vi.fn(async (id: string, code: string) => {
      server.verified.push({ id, code });
      const sub = server.subs.find((s) => s.id === id);
      if (sub) sub.verified = true;
    }),
    updatePushSubscription: vi.fn(async (id: string, patch: Record<string, unknown>) => {
      server.updates.push({ id, patch });
      const sub = server.subs.find((s) => s.id === id);
      if (!sub) throw jmapSetError('PushSubscription/set update failed', { type: 'notFound' });
      Object.assign(sub, patch);
    }),
    destroyPushSubscription: vi.fn(async (id: string) => {
      server.destroyed.push(id);
      server.subs = server.subs.filter((s) => s.id !== id);
    }),
  } as unknown as IJMAPClient;
}

// The worker's answer to a PushVerification: a message to the open tabs (and a copy in the cache).
function verifyByMessage(code = 'code') {
  server.onCreate = (id) => post({ type: 'xs-push-verification', pushSubscriptionId: id, verificationCode: `${code}-${id}` });
}

let fakeCaches: FakeCaches;

async function storedJson(path: string) {
  const cache = await fakeCaches.open('xs-direct-push-v1');
  const hit = await cache.match(`${ORIGIN}/__xs-push/${path}`);
  return hit ? hit.json() : null;
}

async function storeJson(path: string, value: unknown) {
  const cache = await fakeCaches.open('xs-direct-push-v1');
  await cache.put(`${ORIGIN}/__xs-push/${path}`, new Response(JSON.stringify(value)));
}

type Direct = typeof import('@/lib/xploresuite/direct-push');
type WebPush = typeof import('@/lib/web-push');
let direct: Direct;
let webPush: WebPush;

beforeEach(async () => {
  localStorage.clear();
  fakeCaches = new FakeCaches();
  vi.stubGlobal('caches', fakeCaches);
  installBrowser();
  Object.assign(server, { subs: [], nextId: 1, created: [], updates: [], verified: [], destroyed: [], onCreate: () => {} });
  verifyByMessage();
  vi.resetModules();
  direct = await import('@/lib/xploresuite/direct-push');
  webPush = await import('@/lib/web-push');
  const mode = await import('@/lib/third-party-mode');
  mode.setNoThirdPartyTraffic(true);
  direct.setDirectPushTimingsForTests({ pollMs: 10, resendAfterMs: 200, timeoutMs: 400, workerReadyMs: 200, setupLimitMs: 5_000 });
  direct.resetDirectPushState();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const enable = (client: IJMAPClient, extra: Record<string, unknown> = {}) =>
  webPush.enableWebPush({ client, relayBaseUrl: '', accountLabel: 'alice@example.org', inboxOnly: false, ...extra });

// ------------------------------------------------------------------ tests

describe('detection', () => {
  it('reads the VAPID key from the session capability', () => {
    expect(direct.serverVapidKey(makeClient())).toBe(VAPID);
    expect(direct.serverVapidKey(makeClient({ vapid: null }))).toBeNull();
    expect(direct.serverVapidKey(makeClient({ vapid: 'not a key!' }))).toBeNull();
    // Not an uncompressed P-256 point.
    expect(direct.serverVapidKey(makeClient({ vapid: toB64Url(new Uint8Array(32)) }))).toBeNull();
    expect(direct.serverVapidKey({ getCapabilities: () => { throw new Error('no session'); } } as unknown as IJMAPClient)).toBeNull();
  });

  it('applies with a server key and no relay in use, and falls back to the relay otherwise', () => {
    const client = makeClient();
    expect(direct.directPushApplies(client, '')).toBe(true);
    // No relay named: there is no built-in one (lib/push-relays.ts), so none is in use.
    expect(direct.directPushApplies(client, undefined)).toBe(true);
    // An admin-configured relay wins.
    expect(direct.directPushApplies(client, 'https://relay.corp.example')).toBe(false);
    // A server without the capability keeps upstream's relay flow.
    expect(direct.directPushApplies(makeClient({ vapid: null }), '')).toBe(false);
  });

  it('pushes directly when the caller names no relay, even with third-party traffic allowed: there is no built-in relay', async () => {
    const mode = await import('@/lib/third-party-mode');
    mode.setNoThirdPartyTraffic(false);
    expect(direct.directPushApplies(makeClient(), undefined)).toBe(true);
    expect(direct.directPushApplies(makeClient(), '')).toBe(true);
  });
});

describe('enable', () => {
  it('subscribes with the server key and registers the browser endpoint itself, with its keys', async () => {
    const client = makeClient();
    const result = await enable(client);
    expect(browser.subscribe).toHaveBeenCalledTimes(1);
    expect(Array.from(browser.subscribe.mock.calls[0][0].applicationServerKey)).toEqual(Array.from(VAPID_BYTES));
    expect(browser.subscribe.mock.calls[0][0].userVisibleOnly).toBe(true);
    expect(browser.register).toHaveBeenCalledWith('/xs-sw.js', { scope: '/', updateViaCache: 'none' });

    expect(server.created).toHaveLength(1);
    const created = server.created[0];
    expect(created.url).toBe('https://push.example.net/ep-1');
    expect(created.keys).toEqual({ p256dh: toB64Url(P256DH), auth: toB64Url(AUTH) });
    expect(created.deviceClientId).toBe(localStorage.getItem(`xploresuite.push.deviceClientId.v1.${ACCOUNT_ID}`));
    expect(created.types).toEqual([]);
    const emailPush = created.emailPush as Record<string, EmailPushConfig>;
    expect(emailPush[ACCOUNT_ID].properties).toEqual(['id', 'threadId', 'from', 'subject', 'receivedAt']);
    // Upstream's delivery filter: Junk stays silent.
    expect(JSON.stringify(emailPush[ACCOUNT_ID].filter)).toContain('mb-junk');
    expect(new Date(created.expires as string).getTime()).toBeGreaterThan(Date.now() + 80 * 86_400_000);

    expect(server.verified).toEqual([{ id: '1', code: 'code-1' }]);
    expect(result).toEqual({ subscriptionId: '1' });
    expect(await webPush.isWebPushEnabled(ACCOUNT_ID)).toBe(true);
    expect(await storedJson(`account/${ACCOUNT_ID}`)).toMatchObject({ label: 'alice@example.org', showPreviews: true, notify: true });
    expect(localStorage.getItem(`xs.push.directPending.v1.${ACCOUNT_ID}`)).toBeNull();
  });

  it('contacts no relay and no outside host', async () => {
    const fetchSpy = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);
    await enable(makeClient());
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('asks only for ids when the user hides previews', async () => {
    direct.setDirectPushPreviewsWanted(ACCOUNT_ID, false);
    await enable(makeClient());
    const emailPush = server.created[0].emailPush as Record<string, EmailPushConfig>;
    expect(emailPush[ACCOUNT_ID].properties).toEqual(['id', 'threadId']);
    expect(await storedJson(`account/${ACCOUNT_ID}`)).toMatchObject({ showPreviews: false });
  });

  it('asks only for ids when the organisation keeps sender and subject out', async () => {
    direct.setDirectPushContentPolicy(async () => true);
    try {
      await enable(makeClient());
    } finally {
      direct.setDirectPushContentPolicy(null);
    }
    expect((server.created[0].emailPush as Record<string, EmailPushConfig>)[ACCOUNT_ID].properties).toEqual(['id', 'threadId']);
  });

  it('subscribes to EmailDelivery without the emailpush capability', async () => {
    await enable(makeClient({ emailPush: false }));
    expect(server.created[0].types).toEqual(['EmailDelivery']);
    expect(server.created[0].emailPush).toBeUndefined();
  });

  it('reuses a browser subscription made with the same key', async () => {
    browser.subscription = new FakeBrowserSubscription('https://push.example.net/existing', VAPID_BYTES);
    await enable(makeClient());
    expect(browser.subscribe).not.toHaveBeenCalled();
    expect(server.created[0].url).toBe('https://push.example.net/existing');
  });

  it('replaces a browser subscription made with another key (a relay\'s)', async () => {
    const old = new FakeBrowserSubscription('https://push.example.net/relay-made', RELAY_VAPID_BYTES);
    browser.subscription = old;
    await enable(makeClient());
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(browser.subscribe).toHaveBeenCalledTimes(1);
    expect(server.created[0].url).toBe('https://push.example.net/ep-1');
  });

  it('only refreshes a registration that is still good, and updates the properties when previews change', async () => {
    const client = makeClient();
    await enable(client);
    await enable(client);
    expect(server.created).toHaveLength(1);

    direct.setDirectPushPreviewsWanted(ACCOUNT_ID, false);
    await enable(client);
    expect(server.created).toHaveLength(1);
    const update = server.updates.at(-1)!;
    expect(update.id).toBe('1');
    expect((update.patch.emailPush as Record<string, EmailPushConfig>)[ACCOUNT_ID].properties).toEqual(['id', 'threadId']);
    expect(await storedJson(`account/${ACCOUNT_ID}`)).toMatchObject({ showPreviews: false });
  });

  it('creates a new registration when the browser endpoint changed, and drops the dead one', async () => {
    const client = makeClient();
    await enable(client);
    // The push service replaced the subscription.
    browser.subscription = new FakeBrowserSubscription('https://push.example.net/rotated', VAPID_BYTES);
    await enable(client);
    expect(server.created.map((c) => c.url)).toEqual(['https://push.example.net/ep-1', 'https://push.example.net/rotated']);
    expect(server.destroyed).toEqual(['1']);
    expect(server.subs.map((s) => s.id)).toEqual(['2']);
  });

  it('forbidden map: falls back to the primary account and still gets EmailDelivery for the rest', async () => {
    const client = makeClient();
    (client as unknown as { hasAccountCapability: () => boolean }).hasAccountCapability = () => true;
    (client as unknown as { getAllMailboxes: () => Promise<Mailbox[]> }).getAllMailboxes = async () => [
      { id: 'mb-inbox', role: 'inbox', accountId: ACCOUNT_ID },
      { id: 'g-inbox', role: 'inbox', accountId: 'acc-group' },
    ] as unknown as Mailbox[];
    const create = client.createPushSubscription as ReturnType<typeof vi.fn>;
    const real = create.getMockImplementation()!;
    create.mockImplementationOnce(async () => { throw jmapSetError('refused', { type: 'forbidden' }); });
    create.mockImplementation(real);
    await enable(client);
    const accepted = server.created[0];
    expect(Object.keys(accepted.emailPush as object)).toEqual([ACCOUNT_ID]);
    expect(accepted.types).toEqual(['EmailDelivery']);
  });
});

describe('verification handshake', () => {
  it('takes a code that arrives before the create call has even answered', async () => {
    // The worker posts during PushSubscription/set, before its response.
    server.onCreate = (id) => post({ type: 'xs-push-verification', pushSubscriptionId: id, verificationCode: 'early' });
    await enable(makeClient());
    expect(server.verified).toEqual([{ id: '1', code: 'early' }]);
  });

  it('takes the code the worker kept when no message reached this page', async () => {
    server.onCreate = (id) => { void storeJson(`verification/${id}`, { code: 'kept', at: Date.now() }); };
    await enable(makeClient());
    expect(server.verified).toEqual([{ id: '1', code: 'kept' }]);
    // Used once, then gone.
    expect(await storedJson('verification/1')).toBeNull();
  });

  it('ignores a kept code from before (Stalwart reuses subscription ids)', async () => {
    await storeJson('verification/1', { code: 'stale', at: Date.now() - 60_000 });
    server.onCreate = () => {};
    await expect(enable(makeClient())).rejects.toMatchObject({ name: 'WebPushStepError', step: 'verification-timeout' });
    expect(server.verified).toEqual([]);
  });

  it('times out with a clear error, asks the server again once, and leaves nothing unverified behind', async () => {
    server.onCreate = () => {};
    const client = makeClient();
    const error = await enable(client).catch((err: unknown) => err);
    // A fresh module graph per test: compared by name, not by class.
    expect(error).toMatchObject({ name: 'WebPushStepError', step: 'verification-timeout' });
    // The resend: any change after Stalwart's one-a-minute window makes it send another.
    expect(server.updates.filter((u) => u.id === '1' && 'expires' in u.patch)).toHaveLength(1);
    expect(server.destroyed).toEqual(['1']);
    expect(server.subs).toEqual([]);
    expect(direct.hasDirectRegistration(ACCOUNT_ID)).toBe(false);
    expect(await webPush.isWebPushEnabled(ACCOUNT_ID)).toBe(false);

    // Retry works once the server answers.
    verifyByMessage('retry');
    await enable(client);
    expect(server.verified).toEqual([{ id: '2', code: 'retry-2' }]);
  });

  it('a code that comes after the resend is still taken', async () => {
    server.onCreate = (id) => { setTimeout(() => post({ type: 'xs-push-verification', pushSubscriptionId: id, verificationCode: 'late' }), 250); };
    await enable(makeClient());
    expect(server.verified).toEqual([{ id: '1', code: 'late' }]);
  });

  it('finishes a registration whose page was closed before the code came', async () => {
    const client = makeClient();
    // First page: created, the code never reached it, and it went away (simulated by a timeout
    // that leaves the pending record as a closed page would).
    server.onCreate = () => {};
    const deviceClientId = 'dddddddddddddddddddddddddddddddd';
    localStorage.setItem(`xploresuite.push.deviceClientId.v1.${ACCOUNT_ID}`, deviceClientId);
    browser.subscription = new FakeBrowserSubscription('https://push.example.net/kept', VAPID_BYTES);
    server.subs.push({ id: '5', deviceClientId, url: 'https://push.example.net/kept', keys: null, expires: new Date(Date.now() + 90 * 86_400_000).toISOString(), types: [], emailPush: null, verified: false });
    const createdAt = Date.now() - 5_000;
    localStorage.setItem(`xs.push.directPending.v1.${ACCOUNT_ID}`, JSON.stringify({ subscriptionId: '5', createdAt, endpoint: 'https://push.example.net/kept', applicationServerKey: VAPID }));
    // The worker kept the code meanwhile.
    await storeJson('verification/5', { code: 'while-closed', at: createdAt + 1_000 });

    expect(await webPush.resyncWebPush({ client, relayBaseUrl: '', inboxOnly: false })).toBe(true);
    expect(server.verified).toEqual([{ id: '5', code: 'while-closed' }]);
    expect(server.created).toEqual([]);
    expect(await webPush.isWebPushEnabled(ACCOUNT_ID)).toBe(true);
  });
});

describe('disable and sign-out', () => {
  it('disable destroys every registration of this device, forgets the state and drops the browser subscription', async () => {
    const client = makeClient();
    await enable(client);
    // A leftover of this device the server still holds.
    const deviceClientId = localStorage.getItem(`xploresuite.push.deviceClientId.v1.${ACCOUNT_ID}`)!;
    server.subs.push({ id: '9', deviceClientId, url: 'x', keys: null, expires: null, types: [], verified: false });
    // Another device's stays.
    server.subs.push({ id: '10', deviceClientId: 'other', url: 'y', keys: null, expires: null, types: [], verified: true });
    const sub = browser.subscription!;
    await webPush.disableWebPush({ client, relayBaseUrl: '' });
    expect(server.destroyed.sort()).toEqual(['1', '9']);
    expect(server.subs.map((s) => s.id)).toEqual(['10']);
    expect(sub.unsubscribe).toHaveBeenCalled();
    expect(direct.hasDirectRegistration(ACCOUNT_ID)).toBe(false);
    expect(await storedJson(`account/${ACCOUNT_ID}`)).toBeNull();
    expect(await webPush.isWebPushEnabled(ACCOUNT_ID)).toBe(false);
  });

  it('keeps the browser subscription while another login still uses it', async () => {
    await enable(makeClient());
    localStorage.setItem('xs.push.direct.v1.acc-2', JSON.stringify({ subscriptionId: '3', endpoint: browser.subscription!.endpoint }));
    const sub = browser.subscription!;
    await webPush.disableWebPush({ client: makeClient(), relayBaseUrl: '' });
    expect(sub.unsubscribe).not.toHaveBeenCalled();
  });

  it('reports a server it could not reach, after turning push off here all the same', async () => {
    const client = makeClient();
    await enable(client);
    (client.destroyPushSubscription as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
    const error = await webPush.disableWebPush({ client, relayBaseUrl: '' }).catch((err: unknown) => err);
    expect((error as WebPushStepError).step).toBe('teardown');
    expect(direct.hasDirectRegistration(ACCOUNT_ID)).toBe(false);
  });

  it('sign-out of one login ends its registration quietly', async () => {
    const client = makeClient();
    await enable(client);
    (client.destroyPushSubscription as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error('down'));
    await expect(webPush.endWebPushForSignOut(client)).resolves.toBeUndefined();
    expect(direct.hasDirectRegistration(ACCOUNT_ID)).toBe(false);
  });

  it('a full sign-out drops everything left, the worker\'s store included', async () => {
    await enable(makeClient());
    const sub = browser.subscription!;
    await webPush.dropAllWebPushRegistrations();
    expect(direct.hasDirectRegistration(ACCOUNT_ID)).toBe(false);
    expect(await fakeCaches.has('xs-direct-push-v1')).toBe(false);
    expect(sub.unsubscribe).toHaveBeenCalled();
  });
});

describe('re-sync', () => {
  const resync = (client: IJMAPClient, extra: Record<string, unknown> = {}) =>
    webPush.resyncWebPush({ client, relayBaseUrl: '', accountLabel: 'alice@example.org', inboxOnly: false, ...extra });

  it('does nothing for a login that never turned push on', async () => {
    expect(await resync(makeClient())).toBe(false);
    expect(browser.register).not.toHaveBeenCalled();
    expect(server.created).toEqual([]);
  });

  it('re-registers when the browser lost its subscription', async () => {
    const client = makeClient();
    await enable(client);
    browser.subscription = null;
    expect(await resync(client)).toBe(true);
    expect(server.created).toHaveLength(2);
    expect(server.subs.map((s) => s.id)).toEqual(['2']);
  });

  it('runs at most daily when nothing drifted, at once when forced', async () => {
    const client = makeClient();
    await enable(client);
    expect(await resync(client)).toBe(true);
    expect(await resync(client)).toBe(false);
    expect(await resync(client, { force: true })).toBe(true);
    expect(server.created).toHaveLength(1);
  });

  it('moves a login from the relay to direct push', async () => {
    localStorage.setItem(`xploresuite.push.subscriptionId.v1.${ACCOUNT_ID}`, '7');
    localStorage.setItem(`xploresuite.push.relayBase.v1.${ACCOUNT_ID}`, 'https://notifications.relay.bulwarkmail.org');
    const deviceClientId = 'eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee';
    localStorage.setItem(`xploresuite.push.deviceClientId.v1.${ACCOUNT_ID}`, deviceClientId);
    server.subs.push({ id: '7', deviceClientId, url: 'https://notifications.relay.bulwarkmail.org/api/push/jmap/x', keys: null, expires: null, types: ['EmailDelivery'], verified: true });
    const old = new FakeBrowserSubscription('https://push.example.net/relay-made', RELAY_VAPID_BYTES);
    browser.subscription = old;
    const fetchSpy = vi.fn(async () => new Response('{}'));
    vi.stubGlobal('fetch', fetchSpy);

    expect(await resync(makeClient())).toBe(true);
    expect(old.unsubscribe).toHaveBeenCalled();
    expect(server.destroyed).toContain('7');
    expect(server.created[0].url).toBe('https://push.example.net/ep-1');
    expect(localStorage.getItem(`xploresuite.push.subscriptionId.v1.${ACCOUNT_ID}`)).toBeNull();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('takes direct push down when a relay is to be used now', async () => {
    const client = makeClient();
    await enable(client);
    expect(await webPush.resyncWebPush({ client, relayBaseUrl: 'https://relay.corp.example', inboxOnly: false })).toBe(false);
    expect(direct.hasDirectRegistration(ACCOUNT_ID)).toBe(false);
    expect(server.subs).toEqual([]);
  });

  it('keeps the worker\'s copy of the notification settings in step', async () => {
    await enable(makeClient());
    await direct.syncDirectPushWorkerAccount(ACCOUNT_ID, { notify: false, sound: false, locale: 'de-DE' });
    expect(await storedJson(`account/${ACCOUNT_ID}`)).toMatchObject({
      notify: false, sound: false, label: 'alice@example.org', strings: { newMessage: 'Neue Nachricht' },
    });
    // Not for a login without direct push.
    await direct.syncDirectPushWorkerAccount('acc-none', { notify: true, sound: true });
    expect(await storedJson('account/acc-none')).toBeNull();
  });
});

describe('permission', () => {
  it('stops with a readable error when notifications are blocked', async () => {
    installBrowser('denied');
    const error = await enable(makeClient()).catch((err: unknown) => err);
    expect((error as WebPushStepError).step).toBe('blocked');
    expect(server.created).toEqual([]);
  });

  it('says so when the server offers no key in the Lite build', async () => {
    await expect(direct.enableDirectPush({ client: makeClient({ vapid: null }), inboxOnly: false })).rejects.toThrow(/does not offer/);
  });
});
