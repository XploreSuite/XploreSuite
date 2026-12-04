// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';
import { FakeCaches } from '@/lib/__tests__/sw-harness';

// public/xs-sw.js and public/xs-push-logic.js are served raw, never bundled: run them (and the
// real public/sw.js they load) in a VM with a stand-in ServiceWorkerGlobalScope whose events
// keep every listener and honour stopImmediatePropagation, as a browser's do.
const PUBLIC = join(process.cwd(), 'public');
const ORIGIN = 'https://mail.example.com';

interface Shown { title: string; options: Record<string, unknown>; closed: boolean }

function loadWorker(opts: {
  caches?: FakeCaches;
  clients?: Array<Record<string, unknown>>;
  fetch?: (input: unknown) => Promise<Response>;
  location?: string;
} = {}) {
  const caches = opts.caches ?? new FakeCaches();
  const listeners = new Map<string, Array<(event: unknown) => void>>();
  const shown: Shown[] = [];
  const imported: string[] = [];
  const clients = opts.clients ?? [];
  const openWindow = vi.fn(async (_url: string) => null);
  const self: Record<string, unknown> = {
    // A WorkerLocation has what a URL has.
    location: new URL(opts.location ?? `${ORIGIN}/webmail/xs-sw.js?v=b1`),
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), fn]);
    },
    skipWaiting: () => {},
    clients: { claim: async () => {}, matchAll: async () => clients, openWindow },
    registration: {
      showNotification: async (title: string, options: Record<string, unknown>) => {
        // Like a browser: a new notification with the same tag replaces the old one.
        for (const n of shown) if (!n.closed && n.options.tag === options.tag) n.closed = true;
        shown.push({ title, options, closed: false });
      },
      getNotifications: async (filter?: { tag?: string }) => shown
        .filter((n) => !n.closed && (!filter?.tag || n.options.tag === filter.tag))
        .map((n) => ({ title: n.title, body: n.options.body, tag: n.options.tag, data: n.options.data, close: () => { n.closed = true; } })),
    },
  };
  const context = vm.createContext({
    self,
    caches,
    fetch: opts.fetch ?? (async () => { throw new TypeError('offline'); }),
    URL, URLSearchParams, Request, Response, Headers, Date, console, AbortController, setTimeout, clearTimeout,
    crypto: globalThis.crypto, TextEncoder, btoa, atob, navigator: {},
    importScripts: (...urls: string[]) => {
      for (const url of urls) {
        imported.push(url);
        const file = new URL(url, String((self.location as { href: string }).href)).pathname.split('/').pop()!;
        vm.runInContext(readFileSync(join(PUBLIC, file), 'utf8'), context);
      }
    },
  });
  vm.runInContext(readFileSync(join(PUBLIC, 'xs-sw.js'), 'utf8'), context);

  async function dispatch(type: string, event: Record<string, unknown>) {
    const waits: Promise<unknown>[] = [];
    let stopped = false;
    const full = {
      ...event,
      waitUntil: (p: Promise<unknown>) => waits.push(p),
      stopImmediatePropagation: () => { stopped = true; },
    };
    for (const fn of listeners.get(type) ?? []) {
      fn(full);
      if (stopped) break;
    }
    await Promise.all(waits);
  }
  const push = (payload: unknown) => dispatch('push', { data: { json: () => payload } });
  return { dispatch, push, shown, caches, imported, openWindow, listeners };
}

async function putJson(caches: FakeCaches, path: string, value: unknown) {
  const cache = await caches.open('xs-direct-push-v1');
  await cache.put(`${ORIGIN}/__xs-push/${path}`, new Response(JSON.stringify(value)));
}

async function getJson(caches: FakeCaches, path: string) {
  const cache = await caches.open('xs-direct-push-v1');
  const hit = await cache.match(`${ORIGIN}/__xs-push/${path}`);
  return hit ? hit.json() : null;
}

const ACCOUNT = { label: 'alice@example.org', showPreviews: true, notify: true, sound: true, honorAppLock: false, strings: {} };

function visible(shown: Shown[]) {
  return shown.filter((n) => !n.closed);
}

describe('xs-sw.js loading', () => {
  it('loads the logic, then the upstream worker, both with its own build id', () => {
    const worker = loadWorker();
    expect(worker.imported).toEqual(['xs-push-logic.js?v=b1', 'sw.js?v=b1']);
    // Its listeners come first, then sw.js's.
    expect(worker.listeners.get('push')!.length).toBe(2);
    expect(worker.listeners.get('notificationclick')!.length).toBe(2);
  });
});

describe('PushVerification', () => {
  it('keeps the code, posts it to every open tab and ends the push in a notification that goes at once', async () => {
    const tab = { id: 't1', url: `${ORIGIN}/webmail/en/settings`, postMessage: vi.fn() };
    const worker = loadWorker({ clients: [tab] });
    const before = Date.now();
    await worker.push({ '@type': 'PushVerification', pushSubscriptionId: 'ps-7', verificationCode: 'c0de' });
    expect(tab.postMessage).toHaveBeenCalledWith({ type: 'xs-push-verification', pushSubscriptionId: 'ps-7', verificationCode: 'c0de' });
    const stored = await getJson(worker.caches, 'verification/ps-7');
    expect(stored.code).toBe('c0de');
    expect(stored.at).toBeGreaterThanOrEqual(before);
    expect(worker.shown).toHaveLength(1);
    expect(worker.shown[0].options.silent).toBe(true);
    expect(visible(worker.shown)).toEqual([]);
  });

  it('keeps the code with no tab open (the page picks it up later)', async () => {
    const worker = loadWorker();
    await worker.push({ '@type': 'PushVerification', pushSubscriptionId: 'ps 1/2', verificationCode: 'x' });
    expect((await getJson(worker.caches, 'verification/ps%201%2F2')).code).toBe('x');
  });
});

describe('EmailPush', () => {
  const email = { id: 'e1', threadId: 't1', from: [{ name: 'Bob Builder', email: 'bob@example.org' }], subject: 'Quarterly numbers' };

  it('shows sender and subject, under the account tag, linked to the message', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email], state: 's1' });
    const [n] = visible(worker.shown);
    expect(n.title).toBe('Bob Builder');
    expect(n.options.body).toBe('Quarterly numbers');
    expect(n.options.tag).toBe('xploresuite-mail:acc-1');
    expect(n.options.icon).toBe('/webmail/icon-192x192.png');
    expect(n.options.silent).toBe(false);
    expect(n.options.data).toMatchObject({ xs: 1, kind: 'email', emailId: 'e1', accountId: 'acc-1' });
  });

  it('falls back to the address, and says "(no subject)" for an empty one', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [{ id: 'e2', from: [{ email: 'carol@example.org' }], subject: '' }] });
    expect(visible(worker.shown)[0]).toMatchObject({ title: 'carol@example.org', options: { body: '(no subject)' } });
  });

  it('with previews off says only "New message" and the account, even if the payload had more', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', { ...ACCOUNT, showPreviews: false });
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    const [n] = visible(worker.shown);
    expect(n.title).toBe('New message');
    expect(n.options.body).toBe('alice@example.org');
    expect(JSON.stringify(n)).not.toMatch(/Bob|Quarterly/);
  });

  it('shows nothing from the message for a login it knows nothing about', async () => {
    const worker = loadWorker();
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-x', emails: [email] });
    expect(visible(worker.shown)[0].title).toBe('New message');
  });

  it('uses the words the page left', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', { ...ACCOUNT, showPreviews: false, strings: { newMessage: 'Neue Nachricht' } });
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    expect(visible(worker.shown)[0].title).toBe('Neue Nachricht');
  });

  it('never announces a message twice (a redelivered push ends silently)', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    expect(worker.shown).toHaveLength(2);
    expect(worker.shown[1].options.silent).toBe(true);
    expect(worker.shown[1].closed).toBe(true);
    expect(visible(worker.shown)).toHaveLength(1);
    expect((await getJson(worker.caches, 'notified/acc-1')).ids).toEqual(['e1']);
  });

  it('groups a second new message into the account notification with a count', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [{ id: 'e3', from: [{ name: 'Dee' }], subject: 'Lunch?' }] });
    const now = visible(worker.shown);
    expect(now).toHaveLength(1);
    expect(now[0].title).toBe('Dee');
    expect(now[0].options.body).toBe('Lunch?\n+1 more message');
    expect(now[0].options.data).toMatchObject({ kind: 'mail-list', ids: ['e1', 'e3'] });
  });

  it('stays silent but still ends in a notification when the login turned email notifications off', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', { ...ACCOUNT, notify: false });
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    expect(worker.shown).toHaveLength(1);
    expect(visible(worker.shown)).toEqual([]);
    // And it isn't announced later either.
    expect((await getJson(worker.caches, 'notified/acc-1')).ids).toEqual(['e1']);
  });

  it('shows it without a sound when the sound setting is off', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', { ...ACCOUNT, sound: false });
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [email] });
    expect(visible(worker.shown)[0].options).toMatchObject({ silent: true, renotify: false });
  });
});

describe('StateChange', () => {
  it('shows a generic "New mail" for a delivery no EmailPush announced', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'StateChange', changed: { 'acc-1': { EmailDelivery: 's2', Email: 's3' } } });
    const [n] = visible(worker.shown);
    expect(n.title).toBe('New mail');
    expect(n.options.body).toBe('alice@example.org');
    expect(n.options.data).toMatchObject({ xs: 1, kind: 'mail-list', accountId: 'acc-1' });
  });

  it('adds nothing after an EmailPush for the same account', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'EmailPush', accountId: 'acc-1', emails: [{ id: 'e1', subject: 'Hi', from: [{ name: 'Bob' }] }] });
    await worker.push({ '@type': 'StateChange', changed: { 'acc-1': { EmailDelivery: 's2' } } });
    expect(visible(worker.shown).map((n) => n.title)).toEqual(['Bob']);
    expect(worker.shown).toHaveLength(2);
  });

  it('ends silently for a change that is not a delivery', async () => {
    const worker = loadWorker();
    await putJson(worker.caches, 'account/acc-1', ACCOUNT);
    await worker.push({ '@type': 'StateChange', changed: { 'acc-1': { Email: 's3' } } });
    expect(worker.shown).toHaveLength(1);
    expect(visible(worker.shown)).toEqual([]);
  });

  it('leaves a state change for an account without direct push to the upstream worker', async () => {
    const fetchMock = vi.fn(async () => { throw new TypeError('offline'); });
    const worker = loadWorker({ fetch: fetchMock });
    await worker.push({ '@type': 'StateChange', changed: { 'acc-relay': { EmailDelivery: 's2' } } });
    // sw.js asked its preview route, then showed its own generic notification.
    expect(fetchMock).toHaveBeenCalled();
    expect(String((fetchMock.mock.calls[0] as unknown[])[0])).toContain('/webmail/api/push/preview');
  });
});

describe('relay pushes', () => {
  it('are not touched: no "@type", so sw.js handles them', async () => {
    const fetchMock = vi.fn(async () => { throw new TypeError('offline'); });
    const worker = loadWorker({ fetch: fetchMock });
    await worker.push({ accountId: 'acc-1', emailIds: ['e1'], accountLabel: 'alice@example.org' });
    expect(fetchMock).toHaveBeenCalled();
    expect(await getJson(worker.caches, 'notified/acc-1')).toBeNull();
  });
});

describe('CalendarAlert', () => {
  it('shows a reminder that opens the calendar', async () => {
    const worker = loadWorker();
    await worker.push({ '@type': 'CalendarAlert', accountId: 'acc-1', calendarEventId: 'ev1' });
    const [n] = visible(worker.shown);
    expect(n.title).toBe('Calendar reminder');
    expect(n.options.data).toMatchObject({ xs: 1, kind: 'calendar' });
  });
});

describe('notification clicks', () => {
  async function click(worker: ReturnType<typeof loadWorker>, data: unknown) {
    const notification = { data, tag: 'xploresuite-mail:acc-1', close: vi.fn() };
    await worker.dispatch('notificationclick', { notification });
    return notification;
  }

  it('focuses an open tab and takes it to the message', async () => {
    const navigate = vi.fn(async () => null);
    const tab = { id: 't', url: `${ORIGIN}/webmail/en/mail/folder/inbox`, focused: false, visibilityState: 'visible', postMessage: vi.fn(), focus: vi.fn(async () => ({ navigate })) };
    const worker = loadWorker({ clients: [tab] });
    const n = await click(worker, { xs: 1, kind: 'email', emailId: 'e/1', accountId: 'acc-1' });
    expect(n.close).toHaveBeenCalled();
    expect(tab.focus).toHaveBeenCalled();
    expect(navigate).toHaveBeenCalledWith('/webmail/mail/message/e%2F1?owner=acc-1');
    // Not passed on to sw.js, which would tell the tab about a click of its own.
    expect(tab.postMessage).not.toHaveBeenCalled();
  });

  it('opens a window at the inbox with none open', async () => {
    const worker = loadWorker();
    await click(worker, { xs: 1, kind: 'mail-list', accountId: 'acc-1', ids: ['a', 'b'] });
    expect(worker.openWindow).toHaveBeenCalledWith('/webmail/mail/folder/inbox?owner=acc-1');
  });

  it('leaves upstream notifications to sw.js', async () => {
    const tab = { id: 't', url: `${ORIGIN}/webmail/en/mail`, postMessage: vi.fn(), focus: vi.fn(async () => null) };
    const worker = loadWorker({ clients: [tab] });
    await click(worker, { kind: 'email', emailId: 'e1' });
    expect(tab.postMessage).toHaveBeenCalledWith(expect.objectContaining({ kind: 'notificationclick' }));
  });
});

describe('xs-push-logic.js (pure)', () => {
  const context = vm.createContext({ self: {}, URL, JSON, Date });
  vm.runInContext(readFileSync(join(PUBLIC, 'xs-push-logic.js'), 'utf8'), context);
  const L = (context.self as { XsPushLogic: Record<string, (...args: unknown[]) => unknown> }).XsPushLogic;

  it('recognises only the mail server\'s own payloads', () => {
    expect(L.isDirectPayload({ '@type': 'EmailPush' })).toBe(true);
    expect(L.isDirectPayload({ '@type': 'Something' })).toBe(false);
    expect(L.isDirectPayload({ changed: {} })).toBe(false);
    expect(L.parsePayload({ json: () => { throw new Error('bad'); } })).toBeNull();
    expect(L.parsePayload(null)).toBeNull();
  });

  it('rejects a verification without id or code', () => {
    expect(L.verificationOf({ '@type': 'PushVerification', pushSubscriptionId: 'a' })).toBeNull();
    expect(L.verificationOf({ '@type': 'PushVerification', pushSubscriptionId: 'a', verificationCode: 'b' })).toEqual({ pushSubscriptionId: 'a', verificationCode: 'b' });
  });

  it('headlines the latest received message of a batch and counts the rest', () => {
    const out = L.emailNotification({
      accountId: 'a',
      fresh: [
        { id: '2', from: [{ name: 'Later' }], subject: 'L', receivedAt: '2026-12-03T10:00:00Z' },
        { id: '1', from: [{ name: 'Earlier' }], subject: 'E', receivedAt: '2026-12-03T09:00:00Z' },
        { id: '3', from: [{ name: 'Middle' }], subject: 'M', receivedAt: '2026-12-03T09:30:00Z' },
      ],
      onScreen: [],
      account: { showPreviews: true },
      audible: true,
    }) as { title: string; options: { body: string } };
    expect(out.title).toBe('Later');
    expect(out.options.body).toBe('L\n+2 more messages');
  });

  it('counts messages when previews are hidden', () => {
    const out = L.emailNotification({ accountId: 'a', fresh: [{ id: '1' }, { id: '2' }], onScreen: ['0'], account: { showPreviews: false, label: 'me' }, audible: false }) as { title: string; options: { body: string; silent: boolean } };
    expect(out.title).toBe('3 new messages');
    expect(out.options.body).toBe('me');
    expect(out.options.silent).toBe(true);
  });

  it('hides previews while the app lock hides content', () => {
    const out = L.emailNotification({ accountId: 'a', fresh: [{ id: '1', from: [{ name: 'X' }], subject: 'S' }], account: { showPreviews: true }, hidden: true }) as { title: string };
    expect(out.title).toBe('New message');
  });

  it('builds click targets under the worker\'s prefix only', () => {
    expect(L.clickUrl({ xs: 1, kind: 'email', emailId: 'm1', accountId: 'a b' }, '')).toBe('/mail/message/m1?owner=a%20b');
    expect(L.clickUrl({ xs: 1, kind: 'calendar' }, '/webmail')).toBe('/webmail/calendar');
    expect(L.clickUrl({ xs: 1, kind: 'none' }, '/webmail')).toBe('/webmail/');
    expect(L.basePathOf('https://h.example/webmail/xs-sw.js?v=1')).toBe('/webmail');
    expect(L.basePathOf('https://h.example/xs-sw.js')).toBe('');
  });
});
