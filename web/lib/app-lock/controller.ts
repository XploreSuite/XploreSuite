/**
 * App lock in one tab: when it locks, what locking does, what unlocking does.
 *
 * Locking saves what's being written, closes the store, drops the keys, then reloads
 * the page. The reload is how memory gets cleared: no list of stores to reset can
 * be as complete as a new document, and it takes the plugin frames, the client's
 * credentials and every module cache along. The new document stops at the lock screen
 * (components/app-lock/app-lock-gate.tsx), so nothing starts until someone unlocks.
 *
 * The lock key lives in the memory of the tab that unlocked, and in no other. It
 * never goes over a channel. That tab holds a Web Lock for as long as it lives. When it
 * goes, whichever tab inherits the store couldn't open it, so every tab locks.
 */

import { flushComposers, composeSnapshots } from '@/lib/compose-flush-registry';
import { IS_LITE } from '@/lib/lite';
import { markSignedOut } from '@/lib/auto-sso-guards';
import { useOfflineStore } from '@/lib/offline/state';
import { draftWindowUrl } from '@/lib/popout/open';
import { keepRescuedDraft } from '@/lib/popout/rescued-drafts';
import { closePopoutWindow, isPopoutWindow } from '@/lib/popout/window-role';
import { configureStoreKeys, getStore, type StoreBackend } from '@/lib/store/client/api';
import { forgetAccountKey, listAccountRecords, rewrapAccountKey, StoreKeyLayerMissingError, type AccountRecord, type WrapLayer } from '@/lib/store/client/keys';
import { purgeStoreFiles } from '@/lib/store/client/purge';
import { purgeSignedOutData } from '@/lib/sign-out-cleanup';
import { OWNER_LOCK } from '@/lib/store/worker/protocol';
import type { ComposerDraftData } from '@/components/email/email-composer';
import { importLockKey, LOCK_LAYER, lockLayer, MIN_PIN_LENGTH, ObviousPinError, pinIsObvious, pinLongEnough, randomBytes, ShortPinError } from './crypto';
import { watchIdle } from './idle';
import { createPasskey, passkeyPrf, PasskeyNoPrfError } from './passkey';
import { reloadSealedStores, restoreSealedStorage, scrubBrowserStorage } from './scrub';
import { clearPendingCookies, markCookiesToClear, requireFreshLogin } from './sign-out';
import {
  APP_LOCK_CHANNEL,
  APP_LOCK_HOLDER,
  APP_LOCK_KEY,
  DEFAULT_TIMEOUT_MINUTES,
  headScriptFoundNoVault,
  isAppLockedNow,
  postAppLockMessage,
  readAppLockFile,
  setLockedHere,
  writeAppLockFile,
  type AppLockFile,
  type AppLockMessage,
} from './state';
import {
  addVaultPrf,
  clearVaultPrevious,
  createVault,
  deleteVault,
  openSealedDrafts,
  openVaultPrevious,
  openVaultWithPin,
  openVaultWithPrf,
  readVault,
  removeVaultPrf,
  rotateVaultKey,
  sealDraft,
  vaultExists,
} from './vault';

export type AppLockPhase =
  /** Off, or on and unlocked. */
  | 'open'
  /** On, and this tab asks whether another tab holds the key. */
  | 'checking'
  /** On its way to the lock screen: saving, closing. */
  | 'locking'
  | 'locked'
  /** Locked, in a page that couldn't reload: the app is gone from the screen. */
  | 'locked-stay';

/** Long enough for a draft save, and for a send under way to end. The screen is covered by then. */
const LOCK_FLUSH_MS = 15_000;
const STORE_CLOSE_MS = 5_000;
const OWNER_WAIT_MS = 5_000;
const HOLDER_WAIT_MS = 1_500;
const RELOAD_PROBE_MS = 2_000;
/** How long a start without the lock file holds the page for the look at the vault. */
const VAULT_LOOK_MS = 1_500;
/** Locked on a page that couldn't reload: how often it tries again. Only the server may have been down. */
export const STAY_RETRY_MS = 30_000;
/** How long a forgotten PIN waits for the sign-out, on top of the cookies' own wait. Nothing depends on it by then. */
const FORGET_LOGOUT_MS = 5_000;
const DRAFTS_SAVED_KEY = 'xploresuite-app-lock-drafts-saved';

let booted = false;
let phase: AppLockPhase = 'open';
const listeners = new Set<() => void>();
let hold: { promise: Promise<void>; release: () => void } | null = null;

/** Only ever in this tab's memory. Can't be read back out. */
let heldKey: CryptoKey | null = null;
let releaseHolder: (() => void) | null = null;
let holderWatch: AbortController | null = null;
let stopIdle: (() => void) | null = null;
let stopStay: (() => void) | null = null;
/** Setting up right now: the vault this tab just wrote says nothing about a lost file. */
let enabling = false;

function setPhase(next: AppLockPhase): void {
  if (phase === next) return;
  phase = next;
  for (const listener of [...listeners]) listener();
}

export function getAppLockPhase(): AppLockPhase {
  return phase;
}

export function subscribeAppLockPhase(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function newHold(): { promise: Promise<void>; release: () => void } {
  let release = () => {};
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

/** While this is pending, the app under the gate doesn't hydrate. */
export function appLockHold(): Promise<void> | null {
  return hold?.promise ?? null;
}

function markDocument(locked: boolean): void {
  if (typeof document === 'undefined') return;
  if (locked) document.documentElement.setAttribute('data-app-locked', '');
  else document.documentElement.removeAttribute('data-app-locked');
}

/**
 * Decides this tab's start, synchronously, in the first client render. A tab that
 * finds the lock on doesn't start the app until it knows a tab holds the key.
 */
export function bootAppLock(): void {
  if (booted || typeof window === 'undefined' || IS_LITE) return;
  booted = true;
  // Before anything can open the store: the app may ask for it before offline mode has loaded.
  configureStoreKeys({ keyLayers: storeKeyLayers, onKeyLocked: onStoreKeyMissing });
  const file = readAppLockFile();
  if (file.on) {
    setLockedHere(true);
    hold = newHold();
    if (file.locked) {
      phase = 'locked';
      void scrubBrowserStorage();
    } else {
      phase = 'checking';
      void settleCheck();
    }
    return;
  }
  markDocument(false);
  // The look already came back empty: nothing to hold back for.
  if (headScriptFoundNoVault()) return;
  hold = newHold();
  setLockedHere(true);
  phase = 'checking';
  void settleNoFile();
}

function lockedFromNow(): void {
  writeAppLockFile({ ...readAppLockFile(), on: true, locked: true });
  setLockedHere(true);
  markDocument(true);
  hold ??= newHold();
  tellServiceWorker('locked');
  void scrubBrowserStorage();
  setPhase('locked');
}

/**
 * No file says the lock is on. Most often that's the truth, and this takes one look at
 * IndexedDB. But the file can go on its own (a cleared site setting, an extension, someone
 * at the keyboard), and the vault is what really decides: it holds the key the store's
 * keys depend on. A look that takes too long lets the page go on, and locks it if it ends in a vault.
 */
async function settleNoFile(): Promise<void> {
  const looking = vaultExists();
  let waited = false;
  const found = await Promise.race([
    looking,
    new Promise<boolean>((resolve) => setTimeout(() => {
      waited = true;
      resolve(false);
    }, VAULT_LOOK_MS)),
  ]);
  if (readAppLockFile().on) {
    // Another tab turned it on meanwhile.
    if (phase === 'checking') void settleCheck();
    return;
  }
  if (found && !enabling) {
    lockedFromNow();
    return;
  }
  if (phase === 'checking') {
    setLockedHere(false);
    setPhase('open');
    tellServiceWorker('off');
    hold?.release();
    hold = null;
  }
  if (waited) {
    void looking.then((late) => {
      if (late && !enabling && !readAppLockFile().on) void lockLate();
    });
  }
}

async function lockLate(): Promise<void> {
  writeAppLockFile({ ...readAppLockFile(), on: true, locked: true });
  postAppLockMessage({ type: 'lock' });
  await applyLockHere();
}

async function holderAlive(): Promise<boolean> {
  if (!navigator.locks?.query) return false;
  try {
    const { held } = await navigator.locks.query();
    return (held ?? []).some((lock) => lock.name === APP_LOCK_HOLDER);
  } catch {
    return false;
  }
}

async function settleCheck(): Promise<void> {
  if (phase !== 'checking') return;
  if (await holderAlive()) {
    openUp();
    return;
  }
  // Nobody holds the key: a crash, or the browser was closed without saying so.
  lockedFromNow();
}

/**
 * The service worker shows push notifications with no page around. Kept across its restarts.
 * Stamped with the time it's sent: a word that reaches the worker after a later one (through
 * `ready` while the page had no controller yet, say) doesn't count.
 */
function tellServiceWorker(state: 'locked' | 'unlocked' | 'off'): void {
  try {
    const message = { type: 'app-lock', state, at: Date.now() };
    const worker = navigator.serviceWorker;
    if (!worker) return;
    if (worker.controller) worker.controller.postMessage(message);
    else void worker.ready.then((registration) => registration.active?.postMessage(message));
  } catch {
    // No service worker, no push notifications.
  }
}

/**
 * What this tab knows of the lock now, for the service worker. "Off" too: the worker
 * takes a state it doesn't have for locked once the lock was on. A wipe tells it the
 * same way (lib/offline/device-wipe.ts).
 */
function tellServiceWorkerAppLock(): void {
  if (!readAppLockFile().on) tellServiceWorker('off');
  else tellServiceWorker(isAppLockedNow() ? 'locked' : 'unlocked');
}

function startIdle(): void {
  stopIdle?.();
  const file = readAppLockFile();
  if (!file.on) {
    stopIdle = null;
    return;
  }
  stopIdle = watchIdle({
    timeoutMs: timeoutMsNow,
    onIdle: () => lockOnItsOwn('idle'),
  });
}

/** Read on every check, so a change in settings reaches every window's watcher. */
function timeoutMsNow(): number {
  return (readAppLockFile().timeoutMinutes ?? DEFAULT_TIMEOUT_MINUTES) * 60_000;
}

/**
 * A tab with no key watches for the one that has it to go. The request waits as long
 * as the holder lives. Being granted means it's gone.
 */
function watchHolder(): void {
  holderWatch?.abort();
  holderWatch = null;
  if (!navigator.locks?.request || releaseHolder) return;
  const watch = new AbortController();
  holderWatch = watch;
  void navigator.locks.request(APP_LOCK_HOLDER, { signal: watch.signal }, () => {
    if (heldKey) return keepHolder();
    if (readAppLockFile().on && !readAppLockFile().locked) lockOnItsOwn('the tab with the key went');
    return undefined;
  }).catch(() => {});
}

function keepHolder(): Promise<void> {
  return new Promise<void>((resolve) => {
    releaseHolder = resolve;
  });
}

async function becomeHolder(): Promise<void> {
  holderWatch?.abort();
  holderWatch = null;
  if (releaseHolder || !navigator.locks?.request) return;
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, HOLDER_WAIT_MS);
    void navigator.locks.request(APP_LOCK_HOLDER, () => {
      clearTimeout(timer);
      resolve();
      return keepHolder();
    }).catch(() => resolve());
  });
}

function dropKey(): void {
  heldKey = null;
  releaseHolder?.();
  releaseHolder = null;
}

/** The app starts, or goes on, in this tab. */
function openUp(): void {
  stopStay?.();
  setLockedHere(false);
  markDocument(false);
  setPhase('open');
  startIdle();
  if (readAppLockFile().on) {
    if (!heldKey) watchHolder();
    // The worker counts the app as unlocked only while a tab that said so is open.
    tellServiceWorker('unlocked');
  }
  hold?.release();
  hold = null;
}

// ---- Locking ----

/** When this tab last saw an unlock, its own or another window's. 0: none since it started. */
let unlockedAt = 0;
/** A lock this soon after an unlock is a bug somewhere, whoever asked for it. */
const RELOCK_ERROR_MS = 1_000;

function noteUnlocked(): void {
  unlockedAt = Date.now();
}

/**
 * A lock the app decides on by itself: the idle timeout, the tab with the key gone, a store key
 * this tab can't open. Within the timeout after an unlock none of them can be right: the user was
 * just here. A bug in one would lock again after every unlock, and nobody could get back in. So
 * they wait out the timeout; the user's own lock (the menu, the tray, settings, the screen
 * locking) always goes through.
 */
function lockOnItsOwn(cause: string): void {
  const since = Date.now() - unlockedAt;
  if (unlockedAt > 0 && since < timeoutMsNow()) {
    console.error(`[app-lock] Not locking again ${since} ms after an unlock: ${cause}`);
    return;
  }
  lockEverywhere();
}

/** Every window and tab. Safe to call at any time; it only ever makes things more locked. */
export function lockEverywhere(): void {
  const file = readAppLockFile();
  if (!file.on) return;
  writeAppLockFile({ ...file, locked: true });
  postAppLockMessage({ type: 'lock' });
  void applyLockHere();
}

async function saveComposers(): Promise<{ closing: boolean; saved: number }> {
  const snapshots = composeSnapshots();
  const flushed = await flushComposers(LOCK_FLUSH_MS);
  const after = composeSnapshots();
  let closing = false;
  let saved = 0;
  const trouble = flushed.failed > 0 || flushed.timedOut;
  for (const snapshot of after) {
    const state = snapshot.state();
    const draft = snapshot.draft();
    if (trouble && state) {
      // Not on the server. Sealed, it waits for the lock key.
      await sealDraft(state).catch(() => {});
      if (snapshot.ownWindow) closing = true;
      continue;
    }
    if (draft) saved += 1;
    if (!snapshot.ownWindow) continue;
    if (draft) {
      // This window's address names no text of its own after a reload: it opens this draft.
      window.history.replaceState(window.history.state, '', draftWindowUrl(draft));
    } else {
      closing = true;
    }
  }
  if (snapshots.length > 0 && saved > 0) {
    try {
      sessionStorage.setItem(DRAFTS_SAVED_KEY, '1');
    } catch {
      // Only the notice goes.
    }
  }
  return { closing, saved };
}

/** A flush under way stops at its next item (lib/offline/flush.ts). This waits for that item. */
async function outboxAtRest(): Promise<void> {
  if (!navigator.locks?.query) return;
  const until = Date.now() + LOCK_FLUSH_MS;
  while (Date.now() < until) {
    const { held } = await navigator.locks.query();
    if (!(held ?? []).some((lock) => lock.name?.startsWith('xploresuite-offline-flush:'))) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

let reloadSeam: (() => void) | null = null;

/** A new document: the old heap is unreachable from then on. */
function reloadPage(): void {
  if (reloadSeam) {
    reloadSeam();
    return;
  }
  window.location.reload();
}

/** Tests only: jsdom can't reload. */
export function setReloadForTests(run: (() => void) | null): void {
  reloadSeam = run;
}

/**
 * Whether a reload would land on a page. The service worker answers this as it would answer
 * the reload (public/sw.js), from its copy of the shell when offline, so a lock with no
 * network still clears memory. Only a page with neither stays where it is.
 */
async function pageReachable(): Promise<boolean> {
  try {
    const response = await fetch(window.location.href, {
      method: 'GET',
      cache: 'no-store',
      headers: { 'x-xploresuite-reload-probe': '1' },
      signal: AbortSignal.timeout(RELOAD_PROBE_MS),
    });
    void response.body?.cancel().catch(() => {});
    return response.status < 500;
  } catch {
    return false;
  }
}

/** Off the screen now, out of memory as soon as a reload can land somewhere. */
function stayUntilReachable(): void {
  setPhase('locked-stay');
  const tryNow = () => {
    void pageReachable().then((reachable) => {
      if (reachable && isAppLockedNow() && phase === 'locked-stay') {
        stopStay?.();
        reloadPage();
      }
    });
  };
  const timer = setInterval(tryNow, STAY_RETRY_MS);
  window.addEventListener('online', tryNow);
  stopStay = () => {
    clearInterval(timer);
    window.removeEventListener('online', tryNow);
    stopStay = null;
  };
}

async function applyLockHere(): Promise<void> {
  if (phase === 'locking' || phase === 'locked' || phase === 'locked-stay') return;
  const sinceUnlock = Date.now() - unlockedAt;
  if (unlockedAt > 0 && sinceUnlock < RELOCK_ERROR_MS) console.error(`[app-lock] Locked again ${sinceUnlock} ms after an unlock`);
  const wasRunning = phase === 'open';
  setLockedHere(true);
  markDocument(true);
  setPhase('locking');
  tellServiceWorker('locked');
  stopIdle?.();
  stopIdle = null;
  holderWatch?.abort();
  holderWatch = null;

  let closing = false;
  if (wasRunning) {
    try {
      ({ closing } = await saveComposers());
      await outboxAtRest();
    } catch {
      // The lock goes on: what's on screen is covered either way.
    }
    await scrubBrowserStorage();
  }
  await lockStore();
  dropKey();
  if (closing) closePopoutWindow();
  if (await pageReachable()) {
    reloadPage();
    return;
  }
  // The server is out of reach and there's no copy of the page: a reload would land on the
  // browser's error page, with no way to unlock.
  stayUntilReachable();
}

function storeBackend(): StoreBackend {
  return getStore();
}

async function lockStore(): Promise<void> {
  try {
    await storeBackend().lock?.(STORE_CLOSE_MS);
  } catch {
    // Its worker is stopped either way.
  }
}

// ---- Unlocking ----

async function holdAndOpen(raw: Uint8Array): Promise<void> {
  try {
    heldKey = await importLockKey(raw);
  } finally {
    raw.fill(0);
  }
  await becomeHolder();
  const key = heldKey!;
  await moveFromPreviousKey(key);
  await addLayerWhereMissing(key);
  await storeBackend().unlock?.(OWNER_WAIT_MS);
  // Before the app below starts, and before the others hear: they read it again when they do.
  if (!isPopoutWindow()) {
    await restoreSealedStorage(key);
    await reloadSealedStores();
  }
  writeAppLockFile({ ...readAppLockFile(), on: true, locked: false });
  noteUnlocked();
  postAppLockMessage({ type: 'unlocked' });
  openUp();
  await deliverSealedDrafts(key);
}

/** A pop-out is about to close and nothing listens for it with no main window: they wait for one. */
async function deliverSealedDrafts(key: CryptoKey): Promise<void> {
  if (isPopoutWindow()) return;
  try {
    for (const state of await openSealedDrafts(key)) keepRescuedDraft(state as ComposerDraftData);
  } catch {
    // They stay sealed for the next unlock.
  }
}

export async function unlockWithPin(pin: string): Promise<void> {
  await holdAndOpen(await openVaultWithPin(pin));
}

export async function unlockWithPasskey(): Promise<void> {
  const vault = await readVault();
  if (!vault?.prf) throw new PasskeyNoPrfError();
  const output = await passkeyPrf(vault.prf.credentialId, vault.prf.salt);
  if (!output) throw new PasskeyNoPrfError();
  await holdAndOpen(await openVaultWithPrf(output));
}

// ---- The account keys ----

/**
 * A store record made when the lock was off, or before a crash: it gets the layer now. Whatever
 * wraps it already has to come off to get at the key, and goes back on under the lock. One that
 * can't (a copied profile) doesn't keep the others shut, and the app says so.
 */
async function addLayerWhereMissing(key: CryptoKey): Promise<void> {
  const wanted = [lockLayer(key)];
  for (const record of await listAccountRecords().catch(() => [] as AccountRecord[])) {
    if (record.layers.join() === wanted.map((entry) => entry.name).join()) continue;
    await rewrapAccountKey(record.account, wanted, wanted).catch((error: unknown) => {
      console.warn('[app-lock] A record stays without the layer:', (error as Error)?.name);
      useOfflineStore.setState({ keyUnprotected: true });
    });
  }
}

/** Off again. */
async function removeLayerEverywhere(key: CryptoKey): Promise<void> {
  const layer = lockLayer(key);
  for (const record of await listAccountRecords().catch(() => [] as AccountRecord[])) {
    if (record.layers.includes(LOCK_LAYER)) await rewrapAccountKey(record.account, [layer], []);
  }
}

/** A changed PIN made a new lock key. Every store key moves over before the old one goes. */
async function moveFromPreviousKey(key: CryptoKey): Promise<void> {
  const old = await openVaultPrevious(key).catch(() => null);
  if (!old) return;
  const oldKey = await importLockKey(old);
  old.fill(0);
  const layers = (lock: CryptoKey) => [lockLayer(lock)];
  let allMoved = true;
  for (const record of await listAccountRecords().catch(() => [] as AccountRecord[])) {
    if (!record.layers.includes(LOCK_LAYER)) continue;
    try {
      await rewrapAccountKey(record.account, layers(oldKey), layers(key), { rekey: true });
    } catch {
      // Under the new key already, from a try that stopped halfway? Then this goes through.
      await rewrapAccountKey(record.account, layers(key), layers(key), { rekey: true }).catch(() => {
        allMoved = false;
      });
    }
  }
  if (allMoved) await clearVaultPrevious();
}

/** What the store's key handling uses. Throws while this tab has no key, so nothing opens or gets written unwrapped. */
export function appLockKeyLayers(): readonly WrapLayer[] {
  if (!readAppLockFile().on) return [];
  if (!heldKey) throw new StoreKeyLayerMissingError(LOCK_LAYER);
  return [lockLayer(heldKey)];
}

/** The same, as the store's key handling asks for it. */
export async function storeKeyLayers(): Promise<readonly WrapLayer[]> {
  return appLockKeyLayers();
}

/** This tab inherited the store and has no key for it. */
export function onStoreKeyMissing(): void {
  lockOnItsOwn(heldKey ? 'the store asked for the key this tab holds' : 'this tab has the store and no key');
}

async function ownerIsElsewhere(): Promise<boolean> {
  if (!navigator.locks?.query) return false;
  const { held } = await navigator.locks.query();
  return (held ?? []).some((lock) => lock.name === OWNER_LOCK) && !storeBackend().ownsStoreHere?.();
}

// ---- Settings ----

export async function enableAppLock(pin: string): Promise<void> {
  enabling = true;
  try {
    await enable(pin);
  } finally {
    enabling = false;
  }
}

async function enable(pin: string): Promise<void> {
  if (!pinLongEnough(pin, MIN_PIN_LENGTH)) throw new ShortPinError();
  const raw = await createVault(pin);
  const key = await importLockKey(raw);
  raw.fill(0);
  heldKey = key;
  await becomeHolder();
  await addLayerWhereMissing(key);
  const file: AppLockFile = { ...readAppLockFile(), on: true, locked: false };
  writeAppLockFile(file);
  try {
    localStorage.removeItem('email-snapshot');
  } catch {
    // Storage blocked: there's no snapshot either.
  }
  noteUnlocked();
  postAppLockMessage({ type: 'enabled' });
  openUp();
  // Another tab has the store open and no key for what comes next. Everyone starts over.
  if (await ownerIsElsewhere()) lockEverywhere();
  else void storeBackend().rekeyPending?.();
}

/** Off again. The PIN proves it's the owner of the lock, in this tab or any other. */
export async function disableAppLock(pin: string): Promise<void> {
  const raw = await openVaultWithPin(pin);
  let key: CryptoKey;
  try {
    key = await importLockKey(raw);
  } finally {
    raw.fill(0);
  }
  await removeLayerEverywhere(key);
  await deleteVault();
  writeAppLockFile({ on: false, locked: false });
  postAppLockMessage({ type: 'off' });
  tellServiceWorker('off');
  afterOff();
}

function afterOff(): void {
  stopStay?.();
  stopIdle?.();
  stopIdle = null;
  holderWatch?.abort();
  holderWatch = null;
  dropKey();
  setLockedHere(false);
  markDocument(false);
  setPhase('open');
  hold?.release();
  hold = null;
}

/**
 * A new PIN takes a new lock key and, in the background, new store keys: the old PIN's record can
 * stay in the browser's files, and must not open anything any more. `reenroll`: the passkey held
 * the old key, and has to be set up again.
 */
export async function changeAppLockPin(currentPin: string, newPin: string): Promise<{ reenroll: boolean }> {
  if (!pinLongEnough(newPin, MIN_PIN_LENGTH)) throw new ShortPinError();
  if (pinIsObvious(newPin)) throw new ObviousPinError();
  const before = await readVault();
  const hadOther = Boolean(before?.prf);
  const oldRaw = await openVaultWithPin(currentPin);
  const newRaw = randomBytes(32);
  try {
    const hadKey = heldKey !== null;
    await rotateVaultKey(newPin, oldRaw, newRaw);
    const key = await importLockKey(newRaw);
    await moveFromPreviousKey(key);
    if (!hadKey) {
      // Another tab holds the old key: everyone starts over with the new one.
      lockEverywhere();
      return { reenroll: hadOther };
    }
    heldKey = key;
    void storeBackend().rekeyPending?.();
    return { reenroll: hadOther };
  } finally {
    oldRaw.fill(0);
    newRaw.fill(0);
  }
}

/** Minutes without use. */
export function setAppLockTimeout(minutes: number): void {
  writeAppLockFile({ ...readAppLockFile(), timeoutMinutes: minutes });
}

export async function addPasskey(pin: string, appName: string): Promise<void> {
  const passkey = await createPasskey(appName);
  const raw = await openVaultWithPin(pin);
  try {
    await addVaultPrf(raw, passkey.credentialId, passkey.salt, passkey.prfOutput);
  } finally {
    raw.fill(0);
  }
}

export function removePasskey(): Promise<void> {
  return removeVaultPrf();
}

export async function hasPasskey(): Promise<boolean> {
  return Boolean((await readVault())?.prf);
}

let leaveSeam: (() => void) | null = null;

/** Tests only: jsdom can't navigate. */
export function setLeaveForTests(run: (() => void) | null): void {
  leaveSeam = run;
}

function leaveForLogin(): void {
  if (leaveSeam) leaveSeam();
  else window.location.replace(new URL(process.env.NEXT_PUBLIC_BASE_PATH || '/', window.location.origin).href);
}

/** The keys, for sure: with them gone the store's files can't be read, and no record is left wanting the vault. */
async function removeAccountKeys(): Promise<boolean> {
  await purgeStoreFiles().catch(() => {});
  const left = await listAccountRecords(true).catch(() => [] as AccountRecord[]);
  for (const record of left) await forgetAccountKey(record.account).catch(() => {});
  return left.length === 0 || (await listAccountRecords(true).catch(() => left)).length === 0;
}

/**
 * The way out when the PIN is gone: all local data, and every login on this device. The
 * server keeps everything except what waited in the outbox here.
 *
 * In an order that doesn't depend on the server. The registry and the keys go first, with
 * no network, and the lock stays up meanwhile, so wherever this stops nobody is signed in
 * without a PIN and no record wants a vault that's gone. The lock lifts last. Only then the
 * sign-out, which needs the server and may hang: nothing waits for it beyond its time.
 *
 * What it leaves: the HttpOnly cookies when the server is out of reach, under a mark the
 * start-up clears first (lib/app-lock/sign-out.ts). And the identity provider's session,
 * which stays open: the next login asks the provider for a real one.
 */
export async function forgetEverything(): Promise<boolean> {
  markCookiesToClear();
  requireFreshLogin();
  markSignedOut();
  const { forgetDeviceRows } = await import('@/lib/offline/device-wipe');
  await forgetDeviceRows().catch(() => {});
  const { useAccountStore } = await import('@/stores/account-store');
  useAccountStore.setState({ accounts: [], activeAccountId: null, defaultAccountId: null } as never);
  try {
    localStorage.removeItem('account-registry');
  } catch {
    // Storage blocked: nothing was kept there either.
  }
  if (!(await removeAccountKeys())) return false;
  purgeSignedOutData({ keepAppLock: true });

  await deleteVault();
  writeAppLockFile({ on: false, locked: false });
  postAppLockMessage({ type: 'off' });
  tellServiceWorker('off');

  const { useAuthStore } = await import('@/stores/auth-store');
  await Promise.race([
    Promise.resolve().then(() => useAuthStore.getState().logoutAll({ endProviderSession: false })).catch(() => {}),
    new Promise((resolve) => setTimeout(resolve, FORGET_LOGOUT_MS)),
  ]);
  await clearPendingCookies();
  // This tab stays behind its lock screen until the new page: nothing of the app starts here.
  leaveForLogin();
  return true;
}

/** A saved draft's notice, once, after the lock that saved it. */
export function takeDraftsSavedNotice(): boolean {
  try {
    if (sessionStorage.getItem(DRAFTS_SAVED_KEY) === null) return false;
    sessionStorage.removeItem(DRAFTS_SAVED_KEY);
    return true;
  } catch {
    return false;
  }
}

// ---- The tab's life ----

function onMessage(message: AppLockMessage): void {
  switch (message.type) {
    case 'lock':
      void applyLockHere();
      break;
    case 'unlocked':
      if (phase === 'locked' || phase === 'checking' || phase === 'locked-stay') {
        void reloadSealedStores().then(() => {
          noteUnlocked();
          openUp();
        });
      }
      break;
    case 'enabled':
      startIdle();
      if (!heldKey) watchHolder();
      break;
    case 'off':
      afterOff();
      break;
    case 'main-ping':
      if (!isPopoutWindow()) postAppLockMessage({ type: 'main-pong' });
      break;
    case 'focus-main':
      if (!isPopoutWindow()) window.focus();
      break;
  }
}

/** Runs for as long as the tab does, above the part of the page that the lock holds back. */
export function startAppLock(): () => void {
  if (IS_LITE || typeof window === 'undefined') return () => {};
  bootAppLock();
  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(APP_LOCK_CHANNEL);
    channel.onmessage = (event: MessageEvent<AppLockMessage>) => onMessage(event.data);
  }
  const onStorage = (event: StorageEvent) => {
    if (event.key !== APP_LOCK_KEY) return;
    const file = readAppLockFile();
    if (file.on && file.locked && phase === 'open') void applyLockHere();
  };
  window.addEventListener('storage', onStorage);
  if (phase === 'open' && readAppLockFile().on) {
    startIdle();
    if (!heldKey) watchHolder();
  }
  // A tab still asking whether the lock holds tells the worker once it knows (openUp, lockedFromNow, settleNoFile).
  if (phase !== 'checking') tellServiceWorkerAppLock();
  // A new worker that takes over has heard nothing from this tab yet.
  const onNewWorker = () => {
    if (phase !== 'checking') tellServiceWorkerAppLock();
  };
  const workers = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  workers?.addEventListener?.('controllerchange', onNewWorker);
  return () => {
    channel?.close();
    workers?.removeEventListener?.('controllerchange', onNewWorker);
    window.removeEventListener('storage', onStorage);
    stopIdle?.();
    stopIdle = null;
  };
}

/** Tests only. */
export function resetAppLockForTests(): void {
  booted = false;
  phase = 'open';
  hold = null;
  heldKey = null;
  releaseHolder = null;
  holderWatch = null;
  stopIdle?.();
  stopIdle = null;
  stopStay?.();
  configureStoreKeys(null);
  unlockedAt = 0;
  enabling = false;
  listeners.clear();
  setLockedHere(false);
}
