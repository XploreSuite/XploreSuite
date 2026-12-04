// SPDX-FileCopyrightText: 2026 XploreSuite contributors
// SPDX-License-Identifier: AGPL-3.0-only

/**
 * XploreSuite: direct Web Push. The mail server sends new-mail notifications straight to the
 * browser's push service, with no push relay in between:
 *
 *   page                         mail server (Stalwart)              browser push service
 *    | PushManager.subscribe(applicationServerKey = the server's VAPID key, from the session
 *    |   capability urn:ietf:params:jmap:webpush-vapid)  ------------------------------> |
 *    | <------------------------------------------------ endpoint + p256dh/auth keys     |
 *    | PushSubscription/set create {url: endpoint, keys, emailPush, types, expires} --> |
 *    |                             | PushVerification (RFC 8291 encrypted, VAPID signed) ->|
 *    |  <- xs-sw.js: posts the code to open tabs and keeps it in Cache Storage <------- |
 *    | PushSubscription/set update {verificationCode} --> |
 *    |                             | EmailPush / StateChange, encrypted end to end -->   |
 *    |                                 xs-sw.js shows the notification (xs-push-logic.js)
 *
 * The only outside host is the browser vendor's push service, and the browser talks to it, not
 * this code: there is no relay URL, no hard-coded push host, and nothing goes to bulwarkmail.org.
 *
 * Used through hooks in lib/web-push.ts (enable, disable, re-sync, status, sign-out), which hand
 * over whenever direct mode applies: this build carries it (XS_DIRECT_PUSH), the session
 * advertises a VAPID key, and no relay is in use (none in the Lite build; otherwise the
 * admin-configured or built-in relay, the latter off with noThirdPartyTraffic). Everything else
 * stays upstream's relay flow.
 *
 * Kept in localStorage per JMAP account: the registration (xs.push.direct.v1.<id>), a
 * registration still waiting for its verification code (xs.push.directPending.v1.<id>) and
 * the "show sender and subject" choice (xs.push.directPreviews.v1.<id>). The deviceClientId is
 * upstream's own per-account id (xploresuite.push.deviceClientId.v1.<id>), so the device list in
 * Settings recognises this browser. What the service worker needs (label, previews, the
 * notification settings, the words) goes to Cache Storage `xs-direct-push-v1`.
 */

import type { IJMAPClient } from '@/lib/jmap/client-interface';
import type { EmailPushConfig, PushSubscription as JmapPushSubscription } from '@/lib/jmap/types';
import { isJmapSetError, jmapErrorType } from '@/lib/jmap/jmap-error';
import { WebPushStepError } from '@/lib/web-push-errors';
import {
  buildEmailPushConfig,
  serverSupportsEmailPush,
  WebPushUnsupportedError,
  type EnableWebPushParams,
  type ResyncWebPushParams,
} from '@/lib/web-push';
import { IS_LITE } from '@/lib/lite';
import { relayAllowed } from '@/lib/outgoing-hosts';
import { DEFAULT_RELAY_BASE_URL } from '@/lib/push-relays';
import { serviceWorkerUrl, SW_SCOPE } from '@/lib/app-update';
import { XS_DIRECT_PUSH } from './direct-push-flag';
import { directPushText, type DirectPushText } from './direct-push-text';

export const WEBPUSH_VAPID_CAPABILITY = 'urn:ietf:params:jmap:webpush-vapid';

/**
 * What the server puts into an EmailPush when previews are on, and when they are off. Off,
 * sender and subject are not even asked for, so they are never in a push at all. On, they are
 * in the payload, which RFC 8291 encrypts for this browser alone: the push service sees only
 * ciphertext. (Upstream's EMAIL_PUSH_PROPERTIES, ids only, stays the relay mode's list.)
 */
export const DIRECT_PUSH_PROPERTIES_WITH_PREVIEW: readonly string[] = ['id', 'threadId', 'from', 'subject', 'receivedAt'];
export const DIRECT_PUSH_PROPERTIES_WITHOUT_PREVIEW: readonly string[] = ['id', 'threadId'];

/** The message type xs-sw.js posts to open tabs with a PushVerification. */
export const VERIFICATION_MESSAGE = 'xs-push-verification';
/** Cache Storage shared with public/xs-sw.js. */
export const WORKER_CACHE = 'xs-direct-push-v1';

// Upstream's keys (lib/web-push.ts), read so both modes agree on the device and on who opted in.
const DEVICE_CLIENT_ID_PREFIX = 'xploresuite.push.deviceClientId.v1.';
const RELAY_SUBSCRIPTION_ID_PREFIX = 'xploresuite.push.subscriptionId.v1.';
const RELAY_KEYS = ['xploresuite.push.subscriptionId.v1.', 'xploresuite.push.relayBase.v1.', 'xploresuite.push.endpoint.v1.'];

const RECORD_PREFIX = 'xs.push.direct.v1.';
const PENDING_PREFIX = 'xs.push.directPending.v1.';
const PREVIEWS_PREFIX = 'xs.push.directPreviews.v1.';

// As upstream: the server may clamp the expiry (Stalwart to 7 days), so it is renewed when
// fewer than 7 days are left.
const SUBSCRIPTION_EXPIRES_DAYS = 90;
const SUBSCRIPTION_REFRESH_THRESHOLD_DAYS = 7;
const PUSH_TYPES = ['EmailDelivery'] as const;

const DEFAULT_TIMINGS = {
  // Stalwart sends one PushVerification per account a minute: a retry inside that minute
  // (off and on again) gets its code only once the subscription changes after it.
  resendAfterMs: 62_000,
  // How long a page waits for the code before it gives up, destroys the unverified
  // subscription and says so (WebPushStepError 'verification-timeout': "try again in a minute").
  timeoutMs: 80_000,
  pollMs: 500,
  // A worker that never starts or a subscribe() that never answers must not hold every tab.
  setupLimitMs: 120_000,
  workerReadyMs: 20_000,
};
let timings = { ...DEFAULT_TIMINGS };

/** Tests: shorter waits. */
export function setDirectPushTimingsForTests(next: Partial<typeof DEFAULT_TIMINGS> | null): void {
  timings = next ? { ...DEFAULT_TIMINGS, ...next } : { ...DEFAULT_TIMINGS };
}

const RESYNC_INTERVAL_MS = 24 * 60 * 60 * 1000;
const RESYNC_RETRY_MS = 15 * 60 * 1000;
const lastResync = new Map<string, { at: number; ok: boolean }>();

/** Tests: forget the re-sync times of this page load. */
export function resetDirectPushState(): void {
  lastResync.clear();
}

// ---------------------------------------------------------------------------- detection

function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const clean = value.replace(/=+$/, '');
  const padded = clean + '='.repeat((4 - (clean.length % 4)) % 4);
  const raw = atob(padded.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.byteLength; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * The server's VAPID public key (RFC 8292) from the session capability, base64url without
 * padding, or null when the server advertises none or something that is not an uncompressed
 * P-256 point (65 bytes, 0x04 first).
 */
export function serverVapidKey(client: IJMAPClient | null | undefined): string | null {
  if (!client) return null;
  try {
    const capability = (client.getCapabilities?.() ?? {})[WEBPUSH_VAPID_CAPABILITY] as { applicationServerKey?: unknown } | undefined;
    const key = typeof capability?.applicationServerKey === 'string' ? capability.applicationServerKey.trim() : '';
    if (!/^[A-Za-z0-9_-]+={0,2}$/.test(key)) return null;
    const bytes = base64UrlToBytes(key);
    if (bytes.length !== 65 || bytes[0] !== 4) return null;
    return key.replace(/=+$/, '');
  } catch {
    return null;
  }
}

/**
 * The relay push would go through: the Lite build has none (upstream turns relay push off
 * there); otherwise the caller's choice ('' = none may be used), or the built-in relay when the
 * caller names none and it may be used.
 */
function relayInUse(relayBaseUrl: string | undefined): string {
  if (IS_LITE) return '';
  if (relayBaseUrl === undefined) return relayAllowed(DEFAULT_RELAY_BASE_URL) ? DEFAULT_RELAY_BASE_URL : '';
  return relayBaseUrl.trim().replace(/\/+$/, '');
}

/** Whether push for this login goes directly from its mail server (see the module comment). */
export function directPushApplies(client: IJMAPClient | null | undefined, relayBaseUrl?: string): boolean {
  return XS_DIRECT_PUSH && !relayInUse(relayBaseUrl) && serverVapidKey(client) !== null;
}

/**
 * Whether direct mode has the say for this login: it applies, or a direct registration (or one
 * waiting for its code) exists here, which only direct mode can take down.
 */
export function directPushOwns(client: IJMAPClient | null | undefined, relayBaseUrl: string | undefined, accountId: string): boolean {
  if (!XS_DIRECT_PUSH || !accountId) return false;
  return hasDirectRegistration(accountId) || directPushApplies(client, relayBaseUrl);
}

// ---------------------------------------------------------------------------- local state

interface DirectRecord {
  subscriptionId: string;
  deviceClientId: string;
  endpoint: string;
  applicationServerKey: string;
  showPreviews: boolean;
  verifiedAt: number;
}

interface PendingRecord {
  subscriptionId: string;
  createdAt: number;
  endpoint: string;
  applicationServerKey: string;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

function readJson<T>(key: string): T | null {
  try {
    const raw = storage()?.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  storage()?.setItem(key, JSON.stringify(value));
}

function readRecord(accountId: string): DirectRecord | null {
  const record = readJson<DirectRecord>(RECORD_PREFIX + accountId);
  return record && typeof record.subscriptionId === 'string' && typeof record.endpoint === 'string' ? record : null;
}

function readPending(accountId: string): PendingRecord | null {
  const pending = readJson<PendingRecord>(PENDING_PREFIX + accountId);
  return pending && typeof pending.subscriptionId === 'string' ? pending : null;
}

/** A direct registration, or one waiting for its verification code, exists in this browser. */
export function hasDirectRegistration(accountId: string): boolean {
  if (!accountId) return false;
  return readRecord(accountId) !== null || readPending(accountId) !== null;
}

function getOrCreateDeviceClientId(accountId: string): string {
  const key = DEVICE_CLIENT_ID_PREFIX + accountId;
  const existing = storage()?.getItem(key);
  if (existing) return existing;
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const next = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  storage()?.setItem(key, next);
  return next;
}

/** The user's "Show sender and subject in notifications" for this login (default on). */
export function directPushPreviewsWanted(accountId: string): boolean {
  return storage()?.getItem(PREVIEWS_PREFIX + accountId) !== '0';
}

export function setDirectPushPreviewsWanted(accountId: string, on: boolean): void {
  if (on) storage()?.removeItem(PREVIEWS_PREFIX + accountId);
  else storage()?.setItem(PREVIEWS_PREFIX + accountId, '0');
}

/**
 * The organisation's "Push without sender and subject" (device policy pushWithoutContent).
 * Registered by components/xploresuite/use-direct-push-sync.ts, which has the stores; until
 * then nothing is held back by policy.
 */
type ContentPolicy = (client: IJMAPClient) => boolean | Promise<boolean>;
let contentPolicy: ContentPolicy = () => false;

export function setDirectPushContentPolicy(policy: ContentPolicy | null): void {
  contentPolicy = policy ?? (() => false);
}

/** Whether sender and subject go into this login's notifications: the user's choice, unless policy says no. */
export async function directPushShowsPreviews(client: IJMAPClient, accountId: string): Promise<boolean> {
  if (!directPushPreviewsWanted(accountId)) return false;
  try {
    return !(await contentPolicy(client));
  } catch {
    // Can't tell: the safe side.
    return false;
  }
}

function anyOtherPushAccount(accountId: string): boolean {
  const store = storage();
  if (!store) return false;
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i);
    if (!key) continue;
    for (const prefix of [RECORD_PREFIX, PENDING_PREFIX, RELAY_SUBSCRIPTION_ID_PREFIX]) {
      if (key.startsWith(prefix) && key.slice(prefix.length) !== accountId) return true;
    }
  }
  return false;
}

function forgetRelayKeys(accountId: string): void {
  for (const prefix of RELAY_KEYS) storage()?.removeItem(prefix + accountId);
}

// ---------------------------------------------------------------------------- worker state

/** What xs-sw.js needs for one login (Cache Storage, per account, so tabs never overwrite each other's). */
export interface WorkerAccount {
  label?: string;
  showPreviews: boolean;
  /** "Email notifications" on and do not disturb off: otherwise the worker shows nothing for this login's mail. */
  notify: boolean;
  /** Sound for new mail. */
  sound: boolean;
  /** The upstream app lock may hide content (never in Lite, which has no app lock). */
  honorAppLock: boolean;
  strings: Pick<DirectPushText, 'newMessage' | 'newMessages' | 'newMail' | 'noSubject' | 'moreOne' | 'moreMany' | 'calendarReminder' | 'pushOn'>;
}

function workerKey(path: string): string {
  return `${window.location.origin}/__xs-push/${path}`;
}

function accountKey(accountId: string): string {
  return workerKey(`account/${encodeURIComponent(accountId)}`);
}

function verificationKey(subscriptionId: string): string {
  return workerKey(`verification/${encodeURIComponent(subscriptionId)}`);
}

async function openWorkerCache(): Promise<Cache | null> {
  try {
    if (typeof caches === 'undefined' || typeof window === 'undefined') return null;
    return await caches.open(WORKER_CACHE);
  } catch {
    return null;
  }
}

async function readWorkerJson<T>(key: string): Promise<T | null> {
  const cache = await openWorkerCache();
  if (!cache) return null;
  try {
    const hit = await cache.match(key);
    return hit ? ((await hit.json()) as T) : null;
  } catch {
    return null;
  }
}

async function writeWorkerJson(key: string, value: unknown): Promise<void> {
  const cache = await openWorkerCache();
  if (!cache) return;
  try {
    await cache.put(key, new Response(JSON.stringify(value), { headers: { 'Content-Type': 'application/json' } }));
  } catch {
    // Without the store the worker shows generic notifications.
  }
}

async function deleteWorkerKey(key: string): Promise<void> {
  const cache = await openWorkerCache();
  try {
    await cache?.delete(key);
  } catch {
    // Nothing more to do.
  }
}

function documentLocale(): string {
  if (typeof document !== 'undefined' && document.documentElement?.lang) return document.documentElement.lang;
  return typeof navigator !== 'undefined' ? navigator.language : 'en';
}

function workerStrings(locale: string): WorkerAccount['strings'] {
  const text = directPushText(locale);
  return {
    newMessage: text.newMessage,
    newMessages: text.newMessages,
    newMail: text.newMail,
    noSubject: text.noSubject,
    moreOne: text.moreOne,
    moreMany: text.moreMany,
    calendarReminder: text.calendarReminder,
    pushOn: text.pushOn,
  };
}

async function writeWorkerAccount(accountId: string, patch: Partial<WorkerAccount>): Promise<void> {
  const before = await readWorkerJson<WorkerAccount>(accountKey(accountId));
  const next: WorkerAccount = {
    showPreviews: false,
    notify: true,
    sound: true,
    honorAppLock: !IS_LITE,
    strings: workerStrings(documentLocale()),
    ...(before ?? {}),
    ...patch,
  };
  await writeWorkerJson(accountKey(accountId), next);
}

/** The worker's view of a login, for tests and the settings page. */
export function readWorkerAccount(accountId: string): Promise<WorkerAccount | null> {
  return readWorkerJson<WorkerAccount>(accountKey(accountId));
}

/**
 * The page's settings that the worker applies without a page: whether this login's mail
 * notifies at all, with a sound, and in which language. Only for a login with a direct
 * registration here. Called by components/xploresuite/use-direct-push-sync.ts.
 */
export async function syncDirectPushWorkerAccount(
  accountId: string,
  settings: { notify: boolean; sound: boolean; locale?: string },
): Promise<void> {
  if (!accountId || !readRecord(accountId)) return;
  await writeWorkerAccount(accountId, {
    notify: settings.notify,
    sound: settings.sound,
    strings: workerStrings(settings.locale || documentLocale()),
  });
}

async function readStoredCode(subscriptionId: string, notBefore: number): Promise<string | null> {
  const stored = await readWorkerJson<{ code?: unknown; at?: unknown }>(verificationKey(subscriptionId));
  if (!stored || typeof stored.code !== 'string' || !stored.code) return null;
  // Stalwart reuses subscription ids: a code kept for an earlier subscription with the same id
  // is not this one's.
  if (typeof stored.at !== 'number' || stored.at < notBefore) return null;
  return stored.code;
}

// ---------------------------------------------------------------------------- browser side

function browserSupportsPush(): boolean {
  return typeof window !== 'undefined'
    && typeof navigator !== 'undefined'
    && 'serviceWorker' in navigator
    && 'PushManager' in window
    && 'Notification' in window;
}

async function ensurePermission(): Promise<void> {
  if (Notification.permission === 'granted') return;
  if (Notification.permission === 'denied') {
    throw new WebPushStepError('blocked', 'Notifications are blocked - allow them in browser settings to continue');
  }
  const result = await Notification.requestPermission();
  if (result !== 'granted') {
    throw new WebPushStepError(result === 'denied' ? 'blocked' : 'not-granted', 'Notification permission was not granted');
  }
}

/**
 * Registers public/xs-sw.js for this build (also on every re-sync: a new build's URL installs
 * its worker) and waits until it is active, which subscribe() needs. updateViaCache 'none':
 * Stalwart serves the bundle's files as immutable, and the worker's imports must not come
 * from an old build's cache entry.
 */
async function ensureWorker(): Promise<ServiceWorkerRegistration> {
  const registration = await navigator.serviceWorker.register(serviceWorkerUrl(), { scope: SW_SCOPE, updateViaCache: 'none' });
  if (registration.active) return registration;
  const worker = registration.installing ?? registration.waiting;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('The service worker did not start'));
    }, timings.workerReadyMs);
    const done = () => {
      clearTimeout(timer);
      resolve();
    };
    if (!worker) {
      void navigator.serviceWorker.ready.then(done, () => undefined);
      return;
    }
    worker.addEventListener('statechange', () => {
      if (worker.state === 'activated') done();
      if (worker.state === 'redundant') {
        clearTimeout(timer);
        reject(new Error('The service worker failed to install'));
      }
    });
  });
  return registration;
}

/** The registration that holds the push subscription, without registering anything. */
async function existingRegistration(): Promise<ServiceWorkerRegistration | undefined> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return undefined;
  return navigator.serviceWorker.getRegistration(SW_SCOPE).catch(() => undefined);
}

function sameKey(existing: ArrayBuffer | null | undefined, expected: Uint8Array): boolean {
  if (!existing) return false;
  const bytes = new Uint8Array(existing);
  return bytes.length === expected.length && bytes.every((byte, i) => byte === expected[i]);
}

function readPushKey(subscription: PushSubscription, name: 'p256dh' | 'auth'): string {
  const raw = subscription.getKey(name);
  if (!raw) throw new Error(`PushSubscription is missing the ${name} key`);
  return bytesToBase64Url(new Uint8Array(raw));
}

// ---------------------------------------------------------------------------- server side

function expiresFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function sameTypes(a: readonly string[] | null | undefined, b: readonly string[]): boolean {
  if (!a || a.length !== b.length) return false;
  const sortedA = [...a].sort();
  const sortedB = [...b].sort();
  return sortedA.every((t, i) => t === sortedB[i]);
}

function normalized(value: unknown): string {
  const sortKeys = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(sortKeys);
    if (v && typeof v === 'object') {
      return Object.keys(v as Record<string, unknown>).sort().reduce<Record<string, unknown>>((acc, k) => {
        acc[k] = sortKeys((v as Record<string, unknown>)[k]);
        return acc;
      }, {});
    }
    return v;
  };
  return JSON.stringify(sortKeys(value ?? null));
}

/** Upstream's delivery filter (Junk, inbox-only, mutes) with direct mode's own properties. */
export function directEmailPushConfig(
  base: Record<string, EmailPushConfig>,
  showPreviews: boolean,
): Record<string, EmailPushConfig> {
  const properties = showPreviews ? DIRECT_PUSH_PROPERTIES_WITH_PREVIEW : DIRECT_PUSH_PROPERTIES_WITHOUT_PREVIEW;
  return Object.fromEntries(Object.entries(base).map(([id, config]) => [id, { ...config, properties: [...properties] }]));
}

/** The map, then the primary account alone: Stalwart refuses a whole map that names an account it does not fan out to. */
function emailPushAttempts(client: IJMAPClient, emailPush: Record<string, EmailPushConfig> | null): (Record<string, EmailPushConfig> | null)[] {
  if (!emailPush) return [null];
  const primary = client.getAccountId();
  const primaryOnly = Object.fromEntries(Object.entries(emailPush).filter(([id]) => id === primary));
  return Object.keys(primaryOnly).length < Object.keys(emailPush).length ? [emailPush, primaryOnly] : [emailPush];
}

async function withEmailPushFallback<T>(
  client: IJMAPClient,
  emailPush: Record<string, EmailPushConfig> | null,
  write: (emailPush: Record<string, EmailPushConfig> | null) => Promise<T>,
): Promise<{ result: T; emailPush: Record<string, EmailPushConfig> | null }> {
  const attempts = emailPushAttempts(client, emailPush);
  for (let i = 0; ; i++) {
    try {
      return { result: await write(attempts[i]), emailPush: attempts[i] };
    } catch (err) {
      if (!emailPush || !isJmapSetError(err) || jmapErrorType(err) !== 'forbidden' || i === attempts.length - 1) throw err;
    }
  }
}

/**
 * Renews the expiry and brings types and the delivery filter (including the properties, which
 * the previews choice changes) up to date. False when the server refused the update with a
 * SetError (gone, or the map is refused): the caller creates a new subscription.
 */
async function refreshSubscription(
  client: IJMAPClient,
  current: JmapPushSubscription,
  emailPush: Record<string, EmailPushConfig> | null,
): Promise<boolean> {
  const desiredTypes = emailPush !== null && Array.isArray(current.types) && current.types.length === 0 ? [] : PUSH_TYPES;
  const typesNeedUpdate = !sameTypes(current.types, desiredTypes);
  const emailPushNeedsUpdate = emailPush !== null && normalized(current.emailPush) !== normalized(emailPush);
  if (!typesNeedUpdate && !emailPushNeedsUpdate && current.expires) {
    const remainingMs = new Date(current.expires).getTime() - Date.now();
    if (Number.isFinite(remainingMs) && remainingMs > SUBSCRIPTION_REFRESH_THRESHOLD_DAYS * 24 * 60 * 60 * 1000) return true;
  }
  const patch: { expires: string; types?: string[] } = { expires: expiresFromNow(SUBSCRIPTION_EXPIRES_DAYS) };
  if (typesNeedUpdate) patch.types = [...desiredTypes];
  try {
    await withEmailPushFallback(client, emailPushNeedsUpdate ? emailPush : null, (filter) =>
      client.updatePushSubscription(current.id, filter ? { ...patch, emailPush: filter } : patch));
    return true;
  } catch (err) {
    if (isJmapSetError(err)) return false;
    throw err;
  }
}

// Stalwart before 1.0.3 fills an empty `types` with every type on create: narrow it to the
// deliveries at once (as upstream does). Left for the next refresh should it fail.
async function narrowFilledInTypes(client: IJMAPClient, id: string): Promise<void> {
  try {
    const stored = (await client.listPushSubscriptions()).find((s) => s.id === id);
    if (stored && Array.isArray(stored.types) && stored.types.length > 0 && !sameTypes(stored.types, PUSH_TYPES)) {
      await client.updatePushSubscription(id, { types: [...PUSH_TYPES] });
    }
  } catch {
    // Next refresh.
  }
}

// ---------------------------------------------------------------------------- verification

interface VerificationWait {
  startedAt: number;
  codeFor(subscriptionId: string, askAgain: () => Promise<unknown>): Promise<string>;
  stop(): void;
}

/**
 * Starts listening before PushSubscription/set create is sent: the PushVerification can reach
 * the worker (and be posted here) before the create's answer does. Codes come two ways, both
 * kept until asked for: the worker's message to open tabs, and the copy it keeps in Cache
 * Storage (which also serves a page that was closed in between, see adoptPending).
 */
function startVerificationWait(): VerificationWait {
  const startedAt = Date.now();
  const seen = new Map<string, string>();
  let wake: (() => void) | null = null;
  const container = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined;
  const onMessage = (event: MessageEvent) => {
    const data = event.data as { type?: unknown; pushSubscriptionId?: unknown; verificationCode?: unknown } | null;
    if (!data || data.type !== VERIFICATION_MESSAGE) return;
    if (typeof data.pushSubscriptionId !== 'string' || typeof data.verificationCode !== 'string' || !data.verificationCode) return;
    seen.set(data.pushSubscriptionId, data.verificationCode);
    wake?.();
  };
  container?.addEventListener('message', onMessage);
  try {
    container?.startMessages?.();
  } catch {
    // Started already.
  }
  return {
    startedAt,
    async codeFor(subscriptionId, askAgain) {
      const begun = Date.now();
      let askedAgain = false;
      while (true) {
        const code = seen.get(subscriptionId) ?? await readStoredCode(subscriptionId, startedAt - 2_000);
        if (code) return code;
        const elapsed = Date.now() - begun;
        if (elapsed >= timings.timeoutMs) break;
        if (!askedAgain && elapsed >= timings.resendAfterMs) {
          askedAgain = true;
          await askAgain().catch(() => undefined);
        }
        await new Promise<void>((resolve) => {
          const timer = setTimeout(() => { wake = null; resolve(); }, Math.min(timings.pollMs, Math.max(0, timings.timeoutMs - elapsed)));
          wake = () => { clearTimeout(timer); wake = null; resolve(); };
        });
      }
      throw new WebPushStepError('verification-timeout', 'Timed out waiting for PushVerification from the mail server');
    },
    stop() {
      container?.removeEventListener('message', onMessage);
    },
  };
}

// ---------------------------------------------------------------------------- enable

function oneTabAtATime<T>(run: () => Promise<T>): Promise<T> {
  const limited = () => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const limit = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new WebPushStepError('verification-timeout', 'Push setup took too long')), timings.setupLimitMs);
    });
    return Promise.race([run(), limit]).finally(() => clearTimeout(timer));
  };
  // The same lock as upstream's relay flow: one browser subscription, one setup at a time.
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  return locks ? (locks.request('xploresuite-web-push', limited) as Promise<T>) : limited();
}

/** Turns direct push on for the client's account, or brings its registration up to date. */
export async function enableDirectPush(params: EnableWebPushParams): Promise<{ subscriptionId: string }> {
  if (!browserSupportsPush()) {
    throw new WebPushUnsupportedError('This browser does not support Web Push. On iOS the site needs to be installed to the home screen.');
  }
  const key = serverVapidKey(params.client);
  if (!key) throw new Error(directPushText('en').serverUnsupported);
  // Outside the lock: the browser's question must come with the user's click.
  await ensurePermission();
  const accountId = params.client.getAccountId();
  return oneTabAtATime(() => enableForThisTab(params, accountId, key));
}

async function enableForThisTab(params: EnableWebPushParams, accountId: string, key: string): Promise<{ subscriptionId: string }> {
  const { client } = params;
  const relayOptIn = !!storage()?.getItem(RELAY_SUBSCRIPTION_ID_PREFIX + accountId);
  if (params.onlyIfStillOn && !hasDirectRegistration(accountId) && !relayOptIn) return { subscriptionId: '' };

  const registration = await ensureWorker();
  const applicationServerKey = base64UrlToBytes(key);
  // One browser subscription serves every login of this origin. It is bound to the VAPID key
  // it was made with: one made with another key (a relay's, or before the server's key changed)
  // would be refused by the push service on every send.
  let subscription = await registration.pushManager.getSubscription().catch(() => null);
  if (subscription && !sameKey(subscription.options?.applicationServerKey, applicationServerKey)) {
    await subscription.unsubscribe().catch(() => undefined);
    subscription = null;
  }
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey });
  }
  const endpoint = subscription.endpoint;
  if (!endpoint) throw new Error('Browser returned an incomplete PushSubscription');
  const keys = { p256dh: readPushKey(subscription, 'p256dh'), auth: readPushKey(subscription, 'auth') };

  const showPreviews = await directPushShowsPreviews(client, accountId);
  await writeWorkerAccount(accountId, { showPreviews, ...(params.accountLabel ? { label: params.accountLabel } : {}) });

  const deviceClientId = getOrCreateDeviceClientId(accountId);
  // A failed listing ends the run: taken for "nothing there", it would replace a working registration.
  let existing = await client.listPushSubscriptions();
  const emailPush = serverSupportsEmailPush(client)
    ? directEmailPushConfig(await buildEmailPushConfig(client, params.inboxOnly, params.mutes), showPreviews)
    : null;

  let record = await adoptPending(client, accountId, existing, endpoint, key, showPreviews, deviceClientId);
  if (record) existing = await client.listPushSubscriptions().catch(() => existing);
  record = record ?? readRecord(accountId);

  const current = record ? existing.find((s) => s.id === record!.subscriptionId && s.deviceClientId === deviceClientId) : undefined;
  if (current && record && !params.forceRecreate && record.endpoint === endpoint && record.applicationServerKey === key) {
    if (await refreshSubscription(client, current, emailPush)) {
      writeJson(RECORD_PREFIX + accountId, { ...record, showPreviews });
      forgetRelayKeys(accountId);
      return { subscriptionId: current.id };
    }
  }

  // Kept until its replacement is verified, unless it points at an endpoint that is gone.
  let replacedId = current && record && record.endpoint === endpoint ? current.id : null;
  for (const s of existing) {
    if (s.deviceClientId !== deviceClientId || s.id === replacedId) continue;
    await client.destroyPushSubscription(s.id).catch(() => undefined);
  }

  // With the delivery filter, new mail comes as EmailPush and an empty `types` keeps plain
  // StateChanges away (Stalwart 1.0.3 and later, #1650); an account the server dropped from the
  // map gets its mail as an EmailDelivery state change instead.
  const typesFor = (filter: Record<string, EmailPushConfig> | null): string[] =>
    emailPush !== null && filter === emailPush ? [] : [...PUSH_TYPES];
  const waiter = startVerificationWait();
  let created: { result: string; emailPush: Record<string, EmailPushConfig> | null };
  const create = () => withEmailPushFallback(client, emailPush, (filter) =>
    client.createPushSubscription({
      deviceClientId,
      url: endpoint,
      keys,
      types: typesFor(filter),
      expires: expiresFromNow(SUBSCRIPTION_EXPIRES_DAYS),
      ...(filter ? { emailPush: filter } : {}),
    }));
  try {
    try {
      created = await create();
    } catch (err) {
      // At Stalwart's cap (15 per account) the one being replaced counts: free its place.
      if (!replacedId || jmapErrorType(err) !== 'overQuota') throw err;
      await client.destroyPushSubscription(replacedId);
      replacedId = null;
      created = await create();
    }
    const id = created.result;
    writeJson(PENDING_PREFIX + accountId, { subscriptionId: id, createdAt: waiter.startedAt, endpoint, applicationServerKey: key } satisfies PendingRecord);
    try {
      const code = await waiter.codeFor(id, () => client.updatePushSubscription(id, { expires: expiresFromNow(SUBSCRIPTION_EXPIRES_DAYS) }));
      await client.verifyPushSubscription(id, code);
    } catch (err) {
      // Unverified, it never delivers, takes one of the account's places and stands in the
      // way of the next verification.
      await client.destroyPushSubscription(id).catch(() => undefined);
      storage()?.removeItem(PENDING_PREFIX + accountId);
      throw err;
    }
    await deleteWorkerKey(verificationKey(id));
    if (typesFor(created.emailPush).length === 0) await narrowFilledInTypes(client, id);
    writeJson(RECORD_PREFIX + accountId, {
      subscriptionId: id,
      deviceClientId,
      endpoint,
      applicationServerKey: key,
      showPreviews,
      verifiedAt: Date.now(),
    } satisfies DirectRecord);
    storage()?.removeItem(PENDING_PREFIX + accountId);
    forgetRelayKeys(accountId);
    if (replacedId) await client.destroyPushSubscription(replacedId).catch(() => undefined);
    return { subscriptionId: id };
  } finally {
    waiter.stop();
  }
}

/**
 * A registration made by a page that was closed (or reloaded) before its code came: the worker
 * kept the code. Verified now when it still matches this browser's subscription; otherwise it
 * is left for the clean-up of this device's leftovers.
 */
async function adoptPending(
  client: IJMAPClient,
  accountId: string,
  existing: JmapPushSubscription[],
  endpoint: string,
  key: string,
  showPreviews: boolean,
  deviceClientId: string,
): Promise<DirectRecord | null> {
  const pending = readPending(accountId);
  if (!pending) return null;
  storage()?.removeItem(PENDING_PREFIX + accountId);
  const onServer = existing.some((s) => s.id === pending.subscriptionId && s.deviceClientId === deviceClientId);
  if (!onServer || pending.endpoint !== endpoint || pending.applicationServerKey !== key) return null;
  const code = await readStoredCode(pending.subscriptionId, pending.createdAt - 2_000);
  if (!code) return null;
  try {
    await client.verifyPushSubscription(pending.subscriptionId, code);
  } catch {
    return null;
  }
  await deleteWorkerKey(verificationKey(pending.subscriptionId));
  const record: DirectRecord = {
    subscriptionId: pending.subscriptionId,
    deviceClientId,
    endpoint,
    applicationServerKey: key,
    showPreviews,
    verifiedAt: Date.now(),
  };
  // Another subscription of this device recorded before is replaced by this one.
  const before = readRecord(accountId);
  writeJson(RECORD_PREFIX + accountId, record);
  if (before && before.subscriptionId !== record.subscriptionId) {
    await client.destroyPushSubscription(before.subscriptionId).catch(() => undefined);
  }
  return record;
}

// ---------------------------------------------------------------------------- disable

/**
 * Off for this login: every subscription the server holds for this device goes, then the local
 * state, then (when no other login here still uses it) the browser subscription. A step that
 * fails doesn't stop the others; the caller hears about it at the end (WebPushStepError 'teardown').
 */
export function disableDirectPush(client: IJMAPClient, accountId: string): Promise<void> {
  return oneTabAtATime(() => disableForThisTab(client, accountId));
}

async function disableForThisTab(client: IJMAPClient, accountId: string): Promise<void> {
  const failed: string[] = [];
  const record = readRecord(accountId);
  const pending = readPending(accountId);
  const deviceClientId = storage()?.getItem(DEVICE_CLIENT_ID_PREFIX + accountId) ?? null;
  const ids = new Set<string>();
  let listed: JmapPushSubscription[] | null = null;
  try {
    listed = await client.listPushSubscriptions();
  } catch {
    failed.push('listing the subscriptions');
  }
  if (listed) {
    for (const s of listed) if (deviceClientId && s.deviceClientId === deviceClientId) ids.add(s.id);
  } else {
    // Stalwart hands a destroyed id to the next subscription, maybe another device's: only
    // ours by record when the listing can't tell.
    if (record) ids.add(record.subscriptionId);
    if (pending) ids.add(pending.subscriptionId);
  }
  for (const id of ids) {
    await client.destroyPushSubscription(id).catch(() => {
      failed.push('destroying a subscription');
    });
  }
  storage()?.removeItem(RECORD_PREFIX + accountId);
  storage()?.removeItem(PENDING_PREFIX + accountId);
  forgetRelayKeys(accountId);
  await deleteWorkerKey(accountKey(accountId));
  lastResync.delete(accountId);

  if (!anyOtherPushAccount(accountId)) {
    const registration = await existingRegistration();
    const subscription = await registration?.pushManager.getSubscription().catch(() => null);
    if (subscription) await subscription.unsubscribe().catch(() => undefined);
  }
  if (failed.length > 0) {
    throw new WebPushStepError('teardown', `Push is off in this browser, but ${failed.join(' and ')} failed`);
  }
}

/** Sign-out of one login: its registration goes, quietly (the sign-out must not wait on an unreachable server). */
export async function endDirectPushForSignOut(client: IJMAPClient): Promise<void> {
  let accountId: string;
  try {
    accountId = client.getAccountId();
  } catch {
    return;
  }
  if (!accountId || !hasDirectRegistration(accountId)) return;
  await disableDirectPush(client, accountId).catch(() => undefined);
}

/** Nobody stays signed in: whatever is left goes, with the worker's store and the browser subscription. */
export async function dropAllDirectPushRegistrations(): Promise<void> {
  const store = storage();
  const doomed: string[] = [];
  if (store) {
    for (let i = 0; i < store.length; i++) {
      const key = store.key(i);
      if (key && (key.startsWith(RECORD_PREFIX) || key.startsWith(PENDING_PREFIX))) doomed.push(key);
    }
    for (const key of doomed) store.removeItem(key);
  }
  lastResync.clear();
  try {
    if (typeof caches !== 'undefined') await caches.delete(WORKER_CACHE);
  } catch {
    // No Cache API.
  }
  // The browser subscription is upstream's to drop when no direct registration used it.
  if (doomed.length === 0) return;
  const registration = await existingRegistration();
  const subscription = await registration?.pushManager.getSubscription().catch(() => null);
  await subscription?.unsubscribe().catch(() => undefined);
}

// ---------------------------------------------------------------------------- status, re-sync

/** On for this login in this browser: a verified registration and a live browser subscription. */
export async function isDirectPushEnabled(accountId: string): Promise<boolean> {
  if (!browserSupportsPush() || Notification.permission !== 'granted') return false;
  if (!readRecord(accountId)) return false;
  const registration = await existingRegistration();
  const subscription = await registration?.pushManager.getSubscription().catch(() => null);
  return !!subscription;
}

/**
 * The background touch-up (upstream's resyncWebPush hands over here): renew the expiry once a
 * day, and at once when something drifted - the browser's endpoint or the server's key changed,
 * the previews choice changed, a code is waiting from a closed page, or the login still has a
 * relay registration (moved to direct mode). Never prompts; failures are swallowed.
 */
export async function resyncDirectPush(params: ResyncWebPushParams, accountId: string): Promise<boolean> {
  try {
    if (!browserSupportsPush() || Notification.permission !== 'granted') return false;
    const record = readRecord(accountId);
    const pending = readPending(accountId);
    const relayOptIn = !!storage()?.getItem(RELAY_SUBSCRIPTION_ID_PREFIX + accountId);
    if (!record && !pending && !relayOptIn) return false;
    if (!directPushApplies(params.client, params.relayBaseUrl)) {
      // A relay is to be used now, or the server stopped offering its key: the direct
      // registration goes, and push reads as off until turned on again.
      if (record || pending) await disableDirectPush(params.client, accountId);
      return false;
    }
    const key = serverVapidKey(params.client)!;
    const registration = await ensureWorker();
    const subscription = await registration.pushManager.getSubscription().catch(() => null);
    const previews = await directPushShowsPreviews(params.client, accountId);
    const drift = !record || !!pending || !subscription
      || subscription.endpoint !== record.endpoint
      || record.applicationServerKey !== key
      || record.showPreviews !== previews;
    if (!drift && !params.force && !resyncDue(accountId)) return false;
    await enableDirectPush({
      client: params.client,
      accountLabel: params.accountLabel,
      inboxOnly: params.inboxOnly,
      mutes: params.mutes,
      onlyIfStillOn: true,
      forceRecreate: !record && relayOptIn,
    });
    lastResync.set(accountId, { at: Date.now(), ok: true });
    return true;
  } catch {
    lastResync.set(accountId, { at: Date.now(), ok: false });
    return false;
  }
}

function resyncDue(accountId: string): boolean {
  const last = lastResync.get(accountId);
  if (!last) return true;
  const elapsed = Date.now() - last.at;
  return last.ok ? elapsed >= RESYNC_INTERVAL_MS : elapsed >= RESYNC_RETRY_MS;
}
