import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { composeSnapshots, registerComposeFlush, registerComposeSnapshot, resetComposeFlushRegistry } from '@/lib/compose-flush-registry';
import { configureStore, getStore, setStoreBackend, type StorePageHooks } from '@/lib/store/client/api';
import { deleteKeyDatabase, getAccountRecord, openAccountKey } from '@/lib/store/client/keys';
import {
  appLockHold,
  changeAppLockPin,
  appLockKeyLayers,
  bootAppLock,
  disableAppLock,
  enableAppLock,
  getAppLockPhase,
  lockEverywhere,
  onStoreKeyMissing,
  resetAppLockForTests,
  setReloadForTests,
  startAppLock,
  STAY_RETRY_MS,
  unlockWithPin,
} from '../controller';
import { importLockKey, lockLayer } from '../crypto';
import { APP_LOCK_KEY, DEFAULT_TIMEOUT_MINUTES, appLockBootScript, isAppLockedNow, readAppLockFile, setLockedHere } from '../state';
import { createVault, deleteVault, openVaultWithPin, readVault, rotateVaultKey, sealDraft, VaultExistsError, WrongPinError } from '../vault';

const PIN = 'correct-pin';

// Setting a PIN and unlocking each run PBKDF2 at 600,000 rounds: over 5 s on a busy machine.
vi.setConfig({ testTimeout: 30_000 });

class FakeChannel {
  static open = new Set<FakeChannel>();
  onmessage: ((event: MessageEvent) => void) | null = null;
  constructor(readonly name: string) {
    FakeChannel.open.add(this);
  }
  postMessage(data: unknown): void {
    for (const channel of FakeChannel.open) {
      if (channel !== this && channel.name === this.name) channel.onmessage?.({ data } as MessageEvent);
    }
  }
  close(): void {
    FakeChannel.open.delete(this);
  }
}

class FakeWorker {
  static all: FakeWorker[] = [];
  onmessage: ((event: MessageEvent) => void) | null = null;
  posted: Array<Record<string, unknown>> = [];
  terminated = false;
  constructor() {
    FakeWorker.all.push(this);
    // As the real one does with no other tab around.
    queueMicrotask(() => this.onmessage?.({ data: { kind: 'owner' } } as MessageEvent));
  }
  postMessage(message: Record<string, unknown>): void {
    this.posted.push(message);
    if (message.kind === 'open' || message.kind === 'release' || message.kind === 'prune-files') {
      queueMicrotask(() => this.onmessage?.({ data: { kind: 'result', id: message.id, result: message.kind === 'open' ? { created: false } : undefined } } as MessageEvent));
    }
  }
  terminate(): void {
    this.terminated = true;
  }
}

const hooks: StorePageHooks = {
  inputs: () => ({ session: { apiUrl: 'x' } as never, auth: 'Bearer token', invertedKeywordSort: null }),
  refreshAuth: async () => null,
  onEvent: () => {},
  keyLayers: appLockKeyLayers,
};

let reloads = 0;
let stopTab: () => void = () => {};

beforeEach(async () => {
  FakeChannel.open.clear();
  FakeWorker.all = [];
  vi.stubGlobal('BroadcastChannel', FakeChannel);
  vi.stubGlobal('Worker', FakeWorker);
  vi.stubGlobal('FileSystemFileHandle', class {});
  vi.stubGlobal('fetch', vi.fn(async () => new Response(null, { status: 200 })));
  Object.defineProperty(window.navigator, 'storage', { configurable: true, value: { getDirectory: async () => ({}) } });
  Object.defineProperty(window.navigator, 'locks', {
    configurable: true,
    value: {
      request: vi.fn(async (_name: string, ...rest: unknown[]) => {
        const run = rest[rest.length - 1] as () => unknown;
        return run();
      }),
      query: vi.fn(async () => ({ held: [], pending: [] })),
    },
  });
  localStorage.clear();
  sessionStorage.clear();
  reloads = 0;
  setReloadForTests(() => { reloads += 1; });
  resetAppLockForTests();
  resetComposeFlushRegistry();
  setStoreBackend(null);
  configureStore(hooks);
  await deleteVault();
  deleteKeyDatabase();
});

afterEach(() => {
  stopTab();
  stopTab = () => {};
  vi.unstubAllGlobals();
  setReloadForTests(null);
  delete (window.navigator as { storage?: unknown }).storage;
  delete (window.navigator as { locks?: unknown }).locks;
  setStoreBackend(null);
  configureStore(null);
  setLockedHere(false);
});

/** A store open under the lock, as a running tab has it. */
async function runningLockedStore(account = 'acc') {
  await enableAppLock(PIN);
  await getStore().ensureOpen(account, { apiUrl: 'x' } as never);
  await vi.waitFor(() => expect(lastWorker().posted.some((m) => m.kind === 'open')).toBe(true));
  return lastWorker();
}

function lastWorker(): FakeWorker {
  return FakeWorker.all[FakeWorker.all.length - 1];
}

async function lockedAndReloaded(): Promise<void> {
  lockEverywhere();
  await vi.waitFor(() => expect(reloads).toBe(1));
}

/** The page a reload gives: new module state, the same storage. */
function asNewDocument(): void {
  resetAppLockForTests();
  bootAppLock();
}

describe('while locked', () => {
  it('the worker with the key is gone, the key with it, and reads fail until unlock', async () => {
    const worker = await runningLockedStore();
    const opened = worker.posted.find((m) => m.kind === 'open') as { params: { keyHex: string } };
    expect(opened.params.keyHex).toMatch(/^[0-9a-f]{64}$/);

    await lockedAndReloaded();

    expect(worker.posted.some((m) => m.kind === 'release')).toBe(true);
    expect(worker.terminated).toBe(true);
    const workers = FakeWorker.all.length;
    await expect(getStore().answer('acc', [])).rejects.toMatchObject({ name: 'StoreLockedError' });
    await expect(getStore().area('acc', 'x.y')).rejects.toMatchObject({ name: 'StoreLockedError' });
    expect(FakeWorker.all.length, 'no new worker while locked').toBe(workers);
    // In this tab's memory too: nothing gives the layer now.
    expect(() => appLockKeyLayers()).toThrow(expect.objectContaining({ name: 'StoreKeyLayerMissingError' }));
    await expect(openAccountKey('acc')).rejects.toMatchObject({ name: 'StoreKeyLayerMissingError' });

    await unlockWithPin(PIN);
    expect(isAppLockedNow()).toBe(false);
    await expect(openAccountKey('acc', appLockKeyLayers())).resolves.toMatchObject({ keyHex: opened.params.keyHex });
  });

  it('a stuck close doesn\'t keep the key: the worker is stopped after the wait', async () => {
    const worker = await runningLockedStore();
    worker.postMessage = function postMessage(message) { this.posted.push(message); };
    await getStore().lock?.(10);
    expect(worker.terminated).toBe(true);
  });

  it('a new start stays closed: the app is held back and nothing has the key', async () => {
    await enableAppLock(PIN);
    await lockedAndReloaded();
    asNewDocument();
    expect(getAppLockPhase()).toBe('locked');
    expect(appLockHold()).toBeInstanceOf(Promise);
    expect(isAppLockedNow()).toBe(true);
  });

  it('a running page isn\'t held back while it saves: composers stay mounted until the reload', async () => {
    await enableAppLock(PIN);
    let holdDuringSave: Promise<void> | null | undefined;
    registerComposeFlush(async () => { holdDuringSave = appLockHold(); });
    await lockedAndReloaded();
    expect(holdDuringSave).toBeNull();
  });

  it('a start that finds the app locked takes subjects out of storage too: a quit or a crash left them there', async () => {
    await enableAppLock(PIN);
    await lockedAndReloaded();
    localStorage.setItem('email-snapshot', '{"emails":[{"subject":"Secret"}]}');
    localStorage.setItem('contact-storage', '{"state":{"contacts":[{"name":"Secret Person"}]}}');
    localStorage.setItem('notification-center', '[{"title":"Secret notice"}]');
    asNewDocument();
    await vi.waitFor(() => expect(JSON.stringify({ ...localStorage })).not.toContain('Secret'));
  });

  it('so does a start after a crash while unlocked, once it finds nobody holds the key', async () => {
    await enableAppLock(PIN);
    resetAppLockForTests();
    localStorage.setItem('email-snapshot', '{"emails":[{"subject":"Secret"}]}');
    localStorage.setItem('notification-center', '[{"title":"Secret notice"}]');
    bootAppLock();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked'));
    await vi.waitFor(() => expect(JSON.stringify({ ...localStorage })).not.toContain('Secret'));
  });

  it('a start where another tab holds the key leaves storage alone', async () => {
    await enableAppLock(PIN);
    resetAppLockForTests();
    localStorage.setItem('email-snapshot', '{"emails":[{"subject":"Kept"}]}');
    (window.navigator.locks.query as ReturnType<typeof vi.fn>).mockResolvedValue({ held: [{ name: 'xploresuite-app-lock-holder' }], pending: [] });
    (window.navigator.locks.request as ReturnType<typeof vi.fn>).mockImplementation(() => new Promise(() => {}));
    bootAppLock();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('open'));
    expect(localStorage.getItem('email-snapshot')).toContain('Kept');
  });

  it('contacts and notifications come back at unlock, sealed while locked', async () => {
    await enableAppLock(PIN);
    localStorage.setItem('contact-storage', '{"state":{"contacts":[{"name":"Secret Person"}]},"version":0}');
    localStorage.setItem('notification-center', JSON.stringify([{ id: 'n', time: 1, level: 'info', title: 'Secret notice', body: '', read: false }]));
    await lockedAndReloaded();
    expect(JSON.stringify({ ...localStorage })).not.toContain('Secret');
    await unlockWithPin(PIN);
    expect(localStorage.getItem('contact-storage')).toContain('Secret Person');
    expect(localStorage.getItem('notification-center')).toContain('Secret notice');
    const { useNotificationCenterStore } = await import('@/stores/notification-center-store');
    expect(useNotificationCenterStore.getState().entries.map((entry) => entry.title)).toContain('Secret notice');
  });

  it('a newer copy replaces the sealed one instead of piling up', async () => {
    await enableAppLock(PIN);
    localStorage.setItem('notification-center', '[{"id":"n","title":"Old notice"}]');
    await lockedAndReloaded();
    localStorage.setItem('notification-center', '[{"id":"n","title":"New notice"}]');
    asNewDocument();
    await vi.waitFor(() => expect(localStorage.getItem('notification-center')).toBeNull());
    await unlockWithPin(PIN);
    expect(localStorage.getItem('notification-center')).toContain('New notice');
  });

  it('a browser closed without locking counts as locked: nobody holds the key', async () => {
    await enableAppLock(PIN);
    resetAppLockForTests();
    expect(readAppLockFile().locked).toBe(false);
    bootAppLock();
    expect(getAppLockPhase()).toBe('checking');
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked'));
    expect(readAppLockFile().locked).toBe(true);
  });

  it('another tab holding the key lets this one start without any key', async () => {
    await enableAppLock(PIN);
    resetAppLockForTests();
    (window.navigator.locks.query as ReturnType<typeof vi.fn>).mockResolvedValue({ held: [{ name: 'xploresuite-app-lock-holder' }], pending: [] });
    // Held elsewhere: a request for it waits.
    (window.navigator.locks.request as ReturnType<typeof vi.fn>).mockImplementation(() => new Promise(() => {}));
    bootAppLock();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('open'));
    expect(() => appLockKeyLayers()).toThrow(expect.objectContaining({ name: 'StoreKeyLayerMissingError' }));
  });
});

describe('locking', () => {
  it('saves what is being written before the store closes', async () => {
    const worker = await runningLockedStore();
    const order: string[] = [];
    registerComposeFlush(async () => { order.push(worker.terminated ? 'saved after close' : 'saved'); });
    await lockedAndReloaded();
    expect(order).toEqual(['saved']);
  });

  it('seals text the server didn\'t take, and it comes back only after unlock', async () => {
    await enableAppLock(PIN);
    registerComposeFlush(async () => { throw new Error('offline'); });
    registerComposeSnapshot({ ownWindow: false, state: () => ({ subject: 'Unsaved secret', unsaved: true }) as never, draft: () => null });
    await lockedAndReloaded();
    expect(JSON.stringify({ ...localStorage })).not.toContain('Unsaved secret');
    expect(JSON.stringify({ ...sessionStorage })).not.toContain('Unsaved secret');
    await unlockWithPin(PIN);
    await vi.waitFor(() => expect(sessionStorage.getItem('xploresuite-rescued-drafts')).toContain('Unsaved secret'));
  });

  it('takes subjects out of plain browser storage', async () => {
    await enableAppLock(PIN);
    localStorage.setItem('email-snapshot', '{"emails":[{"subject":"Secret"}]}');
    localStorage.setItem('pro-tabs', '{"tabs":[{"title":"Secret"}]}');
    sessionStorage.setItem('xploresuite-popout-compose:h1', '{"initialData":{"subject":"Secret"}}');
    await lockedAndReloaded();
    expect(localStorage.getItem('email-snapshot')).toBeNull();
    expect(localStorage.getItem('pro-tabs')).toBeNull();
    expect(sessionStorage.getItem('xploresuite-popout-compose:h1')).toBeNull();
  });

  it('points a composer window at its saved draft, so nothing of the text stays in its address or session', async () => {
    await enableAppLock(PIN);
    registerComposeSnapshot({ ownWindow: true, state: () => ({ subject: 'x' }) as never, draft: () => ({ draftId: 'd7', localAccountId: 'alice' }) });
    await lockedAndReloaded();
    expect(window.location.search).toContain('draft=d7');
    expect(sessionStorage.getItem('xploresuite-app-lock-drafts-saved')).toBe('1');
    expect(composeSnapshots()).toHaveLength(1);
    window.history.replaceState(null, '', '/');
  });

  it('reaches this tab from another, by the channel', async () => {
    await enableAppLock(PIN);
    stopTab = startAppLock();
    new FakeChannel('xploresuite:app-lock').postMessage({ type: 'lock' });
    await vi.waitFor(() => expect(reloads).toBe(1));
    expect(isAppLockedNow()).toBe(true);
  });

  it('when the server is out of reach it stays on the page, off the screen, and reloads when it can', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('offline'));
    await enableAppLock(PIN);
    lockEverywhere();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked-stay'));
    expect(reloads).toBe(0);
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(new Response(null, { status: 200 }));
    window.dispatchEvent(new Event('online'));
    await vi.waitFor(() => expect(reloads).toBe(1));
  });

  it('asks in a way the service worker can answer: a GET that it knows is this probe', async () => {
    await enableAppLock(PIN);
    await lockedAndReloaded();
    const [, init] = (fetch as ReturnType<typeof vi.fn>).mock.calls.at(-1) as [string, RequestInit];
    expect(init.method).toBe('GET');
    expect(new Headers(init.headers).get('x-xploresuite-reload-probe')).toBe('1');
  });

  it('a 5xx counts as out of reach: a reload would land on the error page', async () => {
    (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(new Response(null, { status: 503 }));
    await enableAppLock(PIN);
    lockEverywhere();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked-stay'));
    expect(reloads).toBe(0);
  });

  it('keeps trying on a timer: nothing says "online" when only the server was down', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    try {
      (fetch as ReturnType<typeof vi.fn>).mockRejectedValue(new Error('down'));
      await enableAppLock(PIN);
      lockEverywhere();
      await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked-stay'));
      vi.advanceTimersByTime(STAY_RETRY_MS);
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(reloads, 'still down').toBe(0);
      (fetch as ReturnType<typeof vi.fn>).mockResolvedValue(new Response(null, { status: 200 }));
      vi.advanceTimersByTime(STAY_RETRY_MS);
      await vi.waitFor(() => expect(reloads).toBe(1));
    } finally {
      vi.useRealTimers();
    }
  });

  it('a pop-out that unlocks with no main window leaves sealed drafts sealed, for the main window', async () => {
    await enableAppLock(PIN);
    await sealDraft({ subject: 'Sealed text' });
    await lockedAndReloaded();
    window.history.replaceState(null, '', '/popout/compose');
    try {
      asNewDocument();
      await unlockWithPin(PIN);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(sessionStorage.getItem('xploresuite-rescued-drafts')).toBeNull();
    } finally {
      window.history.replaceState(null, '', '/');
    }
    lockEverywhere();
    asNewDocument();
    await unlockWithPin(PIN);
    await vi.waitFor(() => expect(sessionStorage.getItem('xploresuite-rescued-drafts')).toContain('Sealed text'));
  });
});

describe('an unlock stays an unlock', () => {
  /** The page a lock reloads into: new module state, a new store, and offline mode not loaded yet. */
  async function lockedNewDocument(): Promise<void> {
    await runningLockedStore();
    await lockedAndReloaded();
    asNewDocument();
    setStoreBackend(null);
    configureStore(null);
    reloads = 0;
  }

  it('the store opens under the lock when the app asks before offline mode has loaded, and nothing locks again', async () => {
    await lockedNewDocument();
    await unlockWithPin(PIN);
    const opening = getStore().ensureOpen('acc', { apiUrl: 'x' } as never).catch(() => {});
    // Offline mode loads after the app starts, while the key is being read.
    configureStore({ ...hooks, onKeyLocked: onStoreKeyMissing });
    await opening;
    await vi.waitFor(() => expect(lastWorker().posted.some((m) => m.kind === 'open')).toBe(true));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(readAppLockFile().locked).toBe(false);
    expect(getAppLockPhase()).toBe('open');
    expect(reloads).toBe(0);
  });

  it('nothing automatic locks again before the timeout has run, and a lock that soon is an error', async () => {
    await lockedNewDocument();
    configureStore(hooks);
    await unlockWithPin(PIN);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      // The tab with the key told it had none: a bug, and it must not lock the user out.
      onStoreKeyMissing();
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(readAppLockFile().locked).toBe(false);
      expect(reloads).toBe(0);
      expect(errors).toHaveBeenCalledWith(expect.stringContaining('[app-lock]'));

      // The user's own lock goes through at once, and says it came quickly.
      errors.mockClear();
      lockEverywhere();
      await vi.waitFor(() => expect(reloads).toBe(1));
      expect(readAppLockFile().locked).toBe(true);
      expect(errors).toHaveBeenCalledWith(expect.stringContaining('[app-lock]'));
    } finally {
      errors.mockRestore();
    }
  });

  it('past the timeout the automatic locks work again', async () => {
    await lockedNewDocument();
    configureStore(hooks);
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    try {
      await unlockWithPin(PIN);
      clock.mockReturnValue(now + DEFAULT_TIMEOUT_MINUTES * 60_000 + 1);
      onStoreKeyMissing();
      await vi.waitFor(() => expect(reloads).toBe(1));
      expect(readAppLockFile().locked).toBe(true);
    } finally {
      clock.mockRestore();
    }
  });
});

describe('the store when a tab inherits it without the key', () => {
  it('asks for the lock instead of opening, or writing a key outside the layer', async () => {
    await enableAppLock(PIN);
    // This tab has no key: the one that had it went.
    resetAppLockForTests();
    (window.navigator.locks.query as ReturnType<typeof vi.fn>).mockResolvedValue({ held: [{ name: 'xploresuite-app-lock-holder' }], pending: [] });
    (window.navigator.locks.request as ReturnType<typeof vi.fn>).mockImplementation(() => new Promise(() => {}));
    bootAppLock();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('open'));
    // The lock answers for itself: offline mode's hooks aren't asked about the key.
    const onKeyLocked = vi.fn();
    configureStore({ ...hooks, onKeyLocked });
    await getStore().ensureOpen('new-account', { apiUrl: 'x' } as never).catch(() => {});
    await vi.waitFor(() => expect(readAppLockFile().locked).toBe(true));
    expect(onKeyLocked).not.toHaveBeenCalled();
    expect(await getAccountRecord('new-account')).toBeNull();
    expect(lastWorker().posted.some((m) => m.kind === 'open')).toBe(false);
  });

  it('a new account after unlock gets its key under the lock', async () => {
    await enableAppLock(PIN);
    await getStore().ensureOpen('new-account', { apiUrl: 'x' } as never);
    await vi.waitFor(async () => expect((await getAccountRecord('new-account'))?.layers).toEqual(['applock']));
  });
});

describe('changing the PIN', () => {
  it('makes a new lock key, so what an old copy of the PIN record opens opens nothing now', async () => {
    await openAccountKey('acc');
    await enableAppLock(PIN);
    const before = await readVault();
    const oldKey = await importLockKey(await openVaultWithPin(PIN));
    await changeAppLockPin(PIN, 'next-pin-5521');
    const record = await getAccountRecord('acc');
    expect(record?.layers).toEqual(['applock']);
    expect(record?.rekey).toBe(true);
    // Under the old lock key the record opens no more.
    await expect(lockLayer(oldKey).unwrap(record!.wrapped)).rejects.toBeDefined();
    expect((await readVault())?.pin.data).not.toEqual(before?.pin.data);
    expect((await readVault())?.previous).toBeUndefined();
    await expect(openVaultWithPin(PIN)).rejects.toBeInstanceOf(WrongPinError);
    // The store still opens, in this tab, with the key it holds now.
    await expect(openAccountKey('acc', appLockKeyLayers())).resolves.toMatchObject({ fresh: false });
  });

  it('survives a crash halfway: a record under the old key moves over at the next unlock', async () => {
    await openAccountKey('acc');
    await enableAppLock(PIN);
    const oldRaw = await openVaultWithPin(PIN);
    await rotateVaultKey('next-pin-5521', oldRaw);
    await lockedAndReloaded();
    await unlockWithPin('next-pin-5521');
    expect((await readVault())?.previous).toBeUndefined();
    await expect(openAccountKey('acc', appLockKeyLayers())).resolves.toMatchObject({ fresh: false });
    expect((await getAccountRecord('acc'))?.rekey).toBe(true);
  });

});

describe('a start with no lock file', () => {
  /** Runs the head script of app/(main)/layout.tsx and waits until its look has answered. */
  async function headScript(): Promise<void> {
    const databases = vi.spyOn(indexedDB, 'databases');
    new Function(appLockBootScript())();
    await databases.mock.results[0]?.value;
    await Promise.resolve();
    databases.mockRestore();
  }

  afterEach(() => {
    delete (window as unknown as Record<string, unknown>).__bulwarkNoAppLockVault;
  });

  it('holds nothing back once the head script found no vault: the app starts in the first render', async () => {
    await headScript();
    bootAppLock();
    expect(appLockHold()).toBeNull();
    expect(getAppLockPhase()).toBe('open');
    expect(isAppLockedNow()).toBe(false);
  });

  it('still waits for the look when the head script has no answer yet', async () => {
    bootAppLock();
    expect(appLockHold()).toBeInstanceOf(Promise);
    expect(getAppLockPhase()).toBe('checking');
    await vi.waitFor(() => expect(appLockHold()).toBeNull());
    expect(getAppLockPhase()).toBe('open');
  });

  it('a lost file with a vault still locks: the head script doesn\'t let that start through', async () => {
    await enableAppLock(PIN);
    localStorage.removeItem(APP_LOCK_KEY);
    resetAppLockForTests();
    await headScript();
    bootAppLock();
    expect(appLockHold()).toBeInstanceOf(Promise);
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked'));
    expect(readAppLockFile().on).toBe(true);
    expect(isAppLockedNow()).toBe(true);
  });

  it('a lock file on means no look at all: the first frame already knows', async () => {
    localStorage.setItem(APP_LOCK_KEY, JSON.stringify({ on: true, locked: true }));
    const databases = vi.spyOn(indexedDB, 'databases');
    new Function(appLockBootScript())();
    expect(databases).not.toHaveBeenCalled();
    expect(document.documentElement.hasAttribute('data-app-locked')).toBe(true);
    databases.mockRestore();
    document.documentElement.removeAttribute('data-app-locked');
  });

  it('a look that fails says nothing, and the start waits for its own', async () => {
    const databases = vi.spyOn(indexedDB, 'databases').mockRejectedValue(new Error('blocked'));
    new Function(appLockBootScript())();
    await databases.mock.results[0].value.catch(() => {});
    databases.mockRestore();
    bootAppLock();
    expect(appLockHold()).toBeInstanceOf(Promise);
    await vi.waitFor(() => expect(appLockHold()).toBeNull());
  });

});

describe('a lost lock file', () => {
  it('a vault means on: the file going doesn\'t turn the lock off', async () => {
    await enableAppLock(PIN);
    await lockedAndReloaded();
    localStorage.removeItem(APP_LOCK_KEY);
    asNewDocument();
    expect(appLockHold(), 'held back while it looks').toBeInstanceOf(Promise);
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked'));
    expect(readAppLockFile()).toMatchObject({ on: true, locked: true });
    await unlockWithPin(PIN);
    expect(isAppLockedNow()).toBe(false);
  });

  it('so does an unreadable one', async () => {
    await enableAppLock(PIN);
    await lockedAndReloaded();
    localStorage.setItem(APP_LOCK_KEY, '{broken');
    asNewDocument();
    await vi.waitFor(() => expect(getAppLockPhase()).toBe('locked'));
  });

  it('turning it on doesn\'t overwrite a vault that still holds a key', async () => {
    await openAccountKey('acc');
    await enableAppLock(PIN);
    localStorage.removeItem(APP_LOCK_KEY);
    const before = await readVault();
    resetAppLockForTests();
    await expect(enableAppLock('another-pin-82')).rejects.toBeInstanceOf(VaultExistsError);
    expect((await readVault())?.pin.data).toEqual(before?.pin.data);
    await expect(createVault('another-pin-82')).rejects.toBeInstanceOf(VaultExistsError);
  });
});

describe('a PIN anyone would guess', () => {
  it('is refused when set, and changing to one too', async () => {
    await expect(enableAppLock('123456')).rejects.toMatchObject({ name: 'ObviousPinError' });
    expect(await readVault()).toBeNull();
    await enableAppLock(PIN);
    await expect(changeAppLockPin(PIN, '000000')).rejects.toMatchObject({ name: 'ObviousPinError' });
    await unlockAfterChangeRefused();
  });

  async function unlockAfterChangeRefused(): Promise<void> {
    await lockedAndReloaded();
    await unlockWithPin(PIN);
    expect(isAppLockedNow()).toBe(false);
  }
});

describe('the PIN\'s length', () => {
  it('takes 5 characters and refuses 4', async () => {
    await expect(enableAppLock('4829')).rejects.toMatchObject({ name: 'ShortPinError' });
    expect(await readVault()).toBeNull();
    await enableAppLock('48291');
    await expect(changeAppLockPin('48291', '7302')).rejects.toMatchObject({ name: 'ShortPinError' });
    await lockedAndReloaded();
    await unlockWithPin('48291');
    expect(isAppLockedNow()).toBe(false);
  });

});

describe('off', () => {
  it('is the default: nothing is shown as locked and no layer is asked for', async () => {
    bootAppLock();
    await vi.waitFor(() => expect(appLockHold()).toBeNull());
    expect(getAppLockPhase()).toBe('open');
    expect(isAppLockedNow()).toBe(false);
    expect(appLockKeyLayers()).toEqual([]);
    expect(localStorage.getItem(APP_LOCK_KEY)).toBeNull();
  });

  it('turning it off takes the layer off again', async () => {
    await openAccountKey('acc');
    await enableAppLock(PIN);
    expect((await getAccountRecord('acc'))?.layers).toEqual(['applock']);
    await disableAppLock(PIN);
    expect((await getAccountRecord('acc'))?.layers).toEqual([]);
    expect(readAppLockFile().on).toBe(false);
  });

  it('a wrong PIN doesn\'t turn it off', async () => {
    await enableAppLock(PIN);
    await expect(disableAppLock('wrong-pin')).rejects.toMatchObject({ name: 'WrongPinError' });
    expect(readAppLockFile().on).toBe(true);
  });
});
