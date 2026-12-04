// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the one light/dark preference of the whole product ('system' | 'light' | 'dark').
// Every part reads and writes it here: the shared bar's toggle (xs-shell.js), Settings >
// Appearance, the sign-in page, the admin console, the command palette, the sync with the
// account (stores/xs-theme-store) and the upstream theme store (stores/theme-store), which only
// mirrors it.
//
// Storage (localStorage), two keys:
//   'xs-theme'        the preference itself. The pre-paint boot script (xs-theme-boot.js), the
//                     shared bar and the office glue read it synchronously, so it stays a plain
//                     string (the contract of components/ui/theme/themes.generated.ts).
//   'xs-theme-stamp'  {"v": <the preference the stamp is for>, "at": <ms>, "chosen": <bool>,
//                     "seen": <ms>}: when the preference was last picked (or the stamp of the
//                     account's copy it was taken from) and whether anybody picked it at all
//                     (false: a default; an organisation's default mode may still apply).
//                     "seen": the newest stamp of the account this browser saw but could not take
//                     (a mode the organisation locks); a pick made later is stamped after it.
// The newest stamp wins, here and against the account (lib/settings-metadata-sync).
//
// A change of 'xs-theme' that does not match "v" was made by something that does not stamp (the
// shared bar on a page without this app, such as the server's sign-in page or the office editor,
// or an older build in another tab): it is a pick the user made after the stamp, and is stamped
// when this module sees it.
//
// Before this module the preference lived in five places ('theme-storage', 'xs-theme',
// 'theme-applied', the mode member of 'xs-theme-sync', the theme stamps of 'settings-sync-stamps'),
// and a stored copy that was older than the user's pick could win. The first run reads them once
// (migrateColorMode), writes the stamp and removes the old copies.
import {
  applyTheme as applyRuntimeTheme,
  isModePreference,
  resolveMode,
  subscribeTheme,
  syncTheme,
} from "@/components/ui/theme/theme-runtime";
import { XS_STORAGE_KEYS, type XsMode, type XsModePreference } from "@/components/ui/theme/themes.generated";
import { nextStamp, UNKNOWN_AGE } from "@/lib/settings-metadata-sync";

export type { XsMode, XsModePreference };

export const MODE_KEY = XS_STORAGE_KEYS.mode;
export const MODE_STAMP_KEY = "xs-theme-stamp";

/** The keys the preference was kept in before this module (read once, then removed). */
export const LEGACY_THEME_STORAGE_KEY = "theme-storage";
export const LEGACY_THEME_APPLIED_KEY = "theme-applied";
export const LEGACY_XS_THEME_SYNC_KEY = "xs-theme-sync";
export const LEGACY_SETTINGS_STAMPS_KEY = "settings-sync-stamps";
const LEGACY_MODE_MEMBER = "theme";
const LEGACY_STAMP_NAMES = ["theme", "themeChosen"];

export interface ColorMode {
  pref: XsModePreference;
  /** When it was picked here, or the account's stamp it was taken with; 0: never. */
  at: number;
  /** Somebody picked it (here or on another device); false: the default. */
  chosen: boolean;
  /** Newest stamp of the account seen but not taken; 0: none. */
  seen: number;
}

export const DEFAULT_COLOR_MODE: ColorMode = { pref: "system", at: 0, chosen: false, seen: 0 };

/** Why the preference changed, for listeners: a pick here, the account's copy, another tab or page. */
export type ColorModeSource = "pick" | "sync" | "default" | "external";

const validStamp = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v) && v >= 0;

/** The stamp key's value, or null when there is none (or it can't be read). */
export function parseModeStamp(raw: string | null): ColorMode | null {
  if (!raw) return null;
  try {
    const s = JSON.parse(raw) as Record<string, unknown> | null;
    if (!s || typeof s !== "object" || !isModePreference(s.v) || !validStamp(s.at)) return null;
    return { pref: s.v, at: s.at, chosen: s.chosen === true, seen: validStamp(s.seen) ? s.seen : 0 };
  } catch {
    return null;
  }
}

export function formatModeStamp(mode: ColorMode): string {
  return JSON.stringify({ v: mode.pref, at: mode.at, chosen: mode.chosen, ...(mode.seen ? { seen: mode.seen } : {}) });
}

/** What the old copies held, as read from storage (any of them may be missing or broken). */
export interface LegacyColorMode {
  /** 'theme-storage' state: the upstream theme store's mode and whether it was picked. */
  themeStorage?: { theme?: unknown; themeChosen?: unknown } | null;
  /** The mode member of 'xs-theme-sync': the account's last copy as this browser synced it. */
  held?: { value?: unknown; at?: unknown; chosen?: unknown } | null;
  /** 'settings-sync-stamps' stamps.theme: when the upstream store's mode last changed here. */
  settingsStamp?: unknown;
}

/**
 * The preference and its stamp from the copies kept before this module. `value` is 'xs-theme',
 * the one the page showed (the bridge kept the upstream store following it).
 *
 * - The account's copy as last synced ('xs-theme-sync') gives the stamp when it is the value
 *   shown. A shown value that differs from it was picked after that sync but never stamped (the
 *   bar's "follow system" was not counted as a pick): it gets the stamp just after the synced one,
 *   newer than what this browser knew of the account and older than any later change elsewhere.
 * - The upstream store's change stamp counts when its mode is the value shown.
 * - Without either, a light or dark value is a pick of unknown age (lib/settings-metadata-sync
 *   UNKNOWN_AGE: it only fills a gap in the account), 'system' the default.
 * - None of the app's copies at all (the app never ran in this browser) but a value: a page that
 *   does not stamp wrote it, the server's sign-in page whose bar was clicked a moment ago before
 *   its copy of the bar stamped picks: a pick made `now`.
 */
export function migrateColorMode(value: string | null, legacy: LegacyColorMode, now = Date.now()): ColorMode {
  const ts = legacy.themeStorage && typeof legacy.themeStorage === "object" ? legacy.themeStorage : null;
  if (!ts && !legacy.held && legacy.settingsStamp === undefined && isModePreference(value)) {
    return { pref: value, at: now, chosen: true, seen: 0 };
  }
  const tsTheme = isModePreference(ts?.theme) ? ts.theme : null;
  const pref: XsModePreference = isModePreference(value) ? value : (tsTheme ?? "system");

  const held = legacy.held && typeof legacy.held === "object" ? legacy.held : null;
  const heldAt = held && validStamp(held.at) && held.at > 0 ? held.at : 0;
  const heldPref: XsModePreference | null = !heldAt
    ? null
    : isModePreference(held!.value) ? held!.value : held!.value === null || held!.value === undefined ? "system" : null;
  const heldChosen = heldAt > 0 && held!.chosen === true && isModePreference(held!.value);

  let at = 0;
  let chosen = false;
  if (heldPref === pref) {
    at = heldAt;
    chosen = heldChosen;
  } else if (heldAt) {
    at = heldAt + 1;
    chosen = true;
  }
  const settingsAt = validStamp(legacy.settingsStamp) ? legacy.settingsStamp : 0;
  if (tsTheme === pref && settingsAt > at && (heldPref === pref || !heldAt)) {
    at = settingsAt;
    chosen = chosen || ts?.themeChosen === true || (ts?.themeChosen === undefined && pref !== "system");
  }
  if (!at) {
    chosen = pref !== "system" || (tsTheme === pref && ts?.themeChosen === true);
    at = chosen ? UNKNOWN_AGE : 0;
  }
  return { pref, at, chosen, seen: 0 };
}

export interface Reconciled {
  mode: ColorMode;
  /** The stamp key needs (re)writing. */
  writeStamp: boolean;
  /** 'xs-theme' needs (re)writing. */
  writeValue: boolean;
  /** 'xs-theme' was changed by something that does not stamp: a pick made here. */
  foreign: boolean;
}

/**
 * The preference from the two keys. Null when there is no stamp yet (migrateColorMode applies).
 * `now` stamps a change of 'xs-theme' made without a stamp.
 */
export function reconcileColorMode(value: string | null, stamp: ColorMode | null, now: number): Reconciled | null {
  if (!stamp) return null;
  if (!isModePreference(value)) {
    // 'xs-theme' was removed or garbled: the stamped preference is put back.
    return { mode: stamp, writeStamp: false, writeValue: true, foreign: false };
  }
  if (value === stamp.pref) return { mode: stamp, writeStamp: false, writeValue: false, foreign: false };
  return {
    mode: { pref: value, at: nextStamp(Math.max(stamp.at, stamp.seen), now), chosen: true, seen: 0 },
    writeStamp: true,
    writeValue: false,
    foreign: true,
  };
}

// ---- storage ------------------------------------------------------------------------------

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null;
  }
}

function getItem(key: string): string | null {
  try {
    return storage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

function setItem(key: string, value: string): boolean {
  const s = storage();
  if (!s) return false;
  try {
    s.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function removeItem(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    /* storage unavailable */
  }
}

function readJson(key: string): unknown {
  try {
    return JSON.parse(getItem(key) ?? "null");
  } catch {
    return null;
  }
}

function readLegacy(): LegacyColorMode {
  const ts = readJson(LEGACY_THEME_STORAGE_KEY) as { state?: { theme?: unknown; themeChosen?: unknown } } | null;
  const sync = readJson(LEGACY_XS_THEME_SYNC_KEY) as Record<string, unknown> | null;
  const stamps = readJson(LEGACY_SETTINGS_STAMPS_KEY) as { stamps?: Record<string, unknown> } | null;
  return {
    themeStorage: ts && typeof ts === "object" && ts.state && typeof ts.state === "object" ? ts.state : null,
    held: sync && typeof sync === "object" ? (sync[LEGACY_MODE_MEMBER] as LegacyColorMode["held"]) ?? null : null,
    settingsStamp: stamps && typeof stamps === "object" && stamps.stamps ? stamps.stamps.theme : undefined,
  };
}

/** Removes the old copies of the preference; what else those keys hold stays. */
function dropLegacyCopies(): void {
  removeItem(LEGACY_THEME_APPLIED_KEY);
  const sync = readJson(LEGACY_XS_THEME_SYNC_KEY) as Record<string, unknown> | null;
  if (sync && typeof sync === "object" && LEGACY_MODE_MEMBER in sync) {
    delete sync[LEGACY_MODE_MEMBER];
    setItem(LEGACY_XS_THEME_SYNC_KEY, JSON.stringify(sync));
  }
  const stamps = readJson(LEGACY_SETTINGS_STAMPS_KEY) as { stamps?: Record<string, unknown>; dirty?: Record<string, unknown> } | null;
  if (stamps && typeof stamps === "object") {
    let changed = false;
    for (const part of [stamps.stamps, stamps.dirty]) {
      if (!part || typeof part !== "object") continue;
      for (const name of LEGACY_STAMP_NAMES) {
        if (name in part) {
          delete part[name];
          changed = true;
        }
      }
    }
    if (changed) setItem(LEGACY_SETTINGS_STAMPS_KEY, JSON.stringify(stamps));
  }
  // 'theme-storage' keeps the custom themes: stores/theme-store drops its mode fields (persist v3).
}

// What this page holds when storage refuses it (privacy mode, a sandboxed frame).
let memory: ColorMode | null = null;

/**
 * The preference now. With `persist`, also writes what reading found missing or changed: the
 * stamp of a migration or of a change made without one, an 'xs-theme' that went missing.
 */
function load(persist: boolean, now = Date.now()): { mode: ColorMode; foreign: boolean } {
  const value = getItem(MODE_KEY);
  const stamp = parseModeStamp(getItem(MODE_STAMP_KEY));
  const reconciled = reconcileColorMode(value, stamp, now);
  if (!reconciled) {
    if (!storage()) return { mode: memory ?? DEFAULT_COLOR_MODE, foreign: false };
    const mode = migrateColorMode(value, readLegacy(), now);
    if (persist) {
      setItem(MODE_STAMP_KEY, formatModeStamp(mode));
      if (value !== mode.pref) setItem(MODE_KEY, mode.pref);
      dropLegacyCopies();
    }
    return { mode, foreign: false };
  }
  if (persist) {
    if (reconciled.writeStamp) setItem(MODE_STAMP_KEY, formatModeStamp(reconciled.mode));
    if (reconciled.writeValue) setItem(MODE_KEY, reconciled.mode.pref);
  }
  return { mode: reconciled.mode, foreign: reconciled.foreign };
}

let migrated = false;

/**
 * Runs the one-time migration from the old copies (and stamps a change made without a stamp).
 * stores/theme-store calls it before its persisted state is read, which rewrites 'theme-storage'.
 */
export function ensureColorModeMigrated(): void {
  if (migrated || typeof window === "undefined") return;
  migrated = true;
  const before = getItem(MODE_KEY);
  const { mode } = load(true);
  // The boot script showed what 'xs-theme' held before; a migration that changed it shows the result.
  if (before !== mode.pref && typeof document !== "undefined") syncTheme();
}

/** The preference now (no writes). */
export function readColorMode(): ColorMode {
  return load(false).mode;
}

export function resolveColorMode(mode: ColorMode = readColorMode()): XsMode {
  return resolveMode(mode.pref);
}

// ---- changes ------------------------------------------------------------------------------

type Listener = (mode: ColorMode, source: ColorModeSource) => void;
const listeners = new Set<Listener>();
let lastNotified = "";

function notify(mode: ColorMode, source: ColorModeSource): void {
  const key = `${formatModeStamp(mode)}|${resolveMode(mode.pref)}`;
  if (key === lastNotified && source !== "pick") return;
  lastNotified = key;
  for (const cb of [...listeners]) {
    try {
      cb(mode, source);
    } catch (error) {
      console.warn("[XS_COLOR_MODE] A listener failed:", error);
    }
  }
}

/** Called with the preference after every change, here or in another tab, and when the OS mode flips under 'system'. */
export function subscribeColorMode(cb: Listener): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

function write(mode: ColorMode, source: ColorModeSource): ColorMode {
  let stored: boolean;
  applying++;
  try {
    // 'xs-theme' first (applyTheme writes it, puts the mode on <html> and tells the shared bar
    // through 'xs-themechange'), then its stamp. Another tab that sees the new value before the
    // new stamp takes it for an unstamped pick of the same value: the value never goes back.
    applyRuntimeTheme(undefined, mode.pref);
    stored = setItem(MODE_STAMP_KEY, formatModeStamp(mode));
  } finally {
    applying--;
  }
  memory = stored ? null : mode;
  lastSeenAt = Math.max(lastSeenAt, mode.at);
  notify(mode, source);
  return mode;
}

/**
 * The user picks a preference here: stamped now (after every stamp this browser has seen).
 * `chosen: false` puts it back to the default (a settings file that says so), stamped all the same.
 */
export function chooseColorMode(pref: XsModePreference, opts?: { chosen?: boolean; now?: number }): ColorMode {
  const before = currentMode();
  const at = nextStamp(Math.max(before.at, before.seen), opts?.now ?? Date.now());
  return write({ pref, at, chosen: opts?.chosen ?? true, seen: 0 }, "pick");
}

/** A preference nobody picked (the organisation's default or locked mode): the stamp stays. */
export function setDefaultColorMode(pref: XsModePreference): ColorMode {
  const before = currentMode();
  if (before.pref === pref && !before.chosen) return before;
  return write({ ...before, pref, chosen: false }, "default");
}

/**
 * The account's copy, newer than this browser's (the caller compared the stamps): `pref` null is
 * "put back to the default".
 */
export function adoptColorMode(pref: XsModePreference | null, at: number): ColorMode {
  const before = currentMode();
  // Never an older copy over a newer pick (a round that overlapped a pick made here).
  if (at < before.at) return before;
  const mode: ColorMode = { pref: pref ?? "system", at, chosen: pref !== null, seen: before.seen > at ? before.seen : 0 };
  if (formatModeStamp(mode) === formatModeStamp(before)) return before;
  return write(mode, "sync");
}

/** The account holds the same preference with another stamp: take the stamp. */
export function adoptColorModeStamp(at: number): ColorMode {
  const before = currentMode();
  if (before.at === at || (at < before.at && before.chosen)) return before;
  const mode = { ...before, at, seen: before.seen > at ? before.seen : 0 };
  setItem(MODE_STAMP_KEY, formatModeStamp(mode));
  if (memory) memory = mode;
  lastSeenAt = Math.max(lastSeenAt, at);
  return mode;
}

/** A newer stamp of the account this browser could not take: a later pick here is stamped after it. */
export function noteColorModeStampSeen(at: number): void {
  const before = currentMode();
  if (at <= Math.max(before.at, before.seen)) return;
  const mode = { ...before, seen: at };
  setItem(MODE_STAMP_KEY, formatModeStamp(mode));
  if (memory) memory = mode;
}

function currentMode(): ColorMode {
  ensureColorModeMigrated();
  return memory ?? readColorMode();
}

// ---- listening ----------------------------------------------------------------------------

let applying = 0;
let stop: (() => void) | null = null;

let lastSeenAt = -1;

/**
 * Re-reads storage: stamps a change made without a stamp, then tells the listeners. A newer
 * stamp than the last one seen here is a pick made in this browser (the shared bar stamps its
 * own; another tab), which the account sync sends on.
 */
function refresh(): void {
  if (applying > 0) return;
  const { mode, foreign } = load(true);
  const current = memory ?? mode;
  const newer = lastSeenAt >= 0 && current.chosen && current.at > lastSeenAt;
  lastSeenAt = Math.max(lastSeenAt, current.at);
  notify(current, foreign || newer ? "pick" : "external");
}

/**
 * Listens for changes made elsewhere: the shared bar's toggle on this page ('xs-themechange'),
 * other tabs ('storage'), the OS switching light/dark while the preference is 'system'. Puts the
 * preference on <html> once. Idempotent; returns the stop.
 */
export function startColorMode(): () => void {
  if (stop || typeof window === "undefined") return stop ?? (() => {});
  ensureColorModeMigrated();
  lastSeenAt = Math.max(lastSeenAt, readColorMode().at);
  const unsubscribe = subscribeTheme(() => refresh());
  const onStorage = (e: StorageEvent) => {
    if (e.key === MODE_STAMP_KEY) refresh();
  };
  window.addEventListener("storage", onStorage);
  syncTheme();
  refresh();
  stop = () => {
    unsubscribe();
    window.removeEventListener("storage", onStorage);
    stop = null;
  };
  return stop;
}

/** For tests: forget what this module remembered. */
export function __resetColorModeForTests(): void {
  stop?.();
  stop = null;
  memory = null;
  migrated = false;
  applying = 0;
  lastNotified = "";
  lastSeenAt = -1;
}
