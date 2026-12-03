// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite theme runtime: which of the five themes (and light/dark) the product shows, applied to
// <html> so every token (--xs-*, xs-tokens.css) and every mapped variable of the web app, the admin
// console and the office editor switches at once, without a reload. The contract (attributes, storage
// keys, event, CSS variables) is in the header of ./themes.generated.ts.
//
//   applyTheme("crisp-grid", "dark")   choose both and persist them
//   setThemeId("paper-ink")            choose the theme, keep the mode preference
//   setModePreference("system")        choose light/dark/system, keep the theme
//   getThemeState()                    what is chosen and shown now
//   subscribeTheme(cb)                 called on every change (this tab, another tab, the OS mode)
//
// The shared bar (xs-shell.js) reads and writes the same keys; its toggle changes the mode only and
// it follows this runtime's event without firing again. XS_THEME_BOOT_SCRIPT (themes.generated.ts)
// is the pre-paint copy of applyDocument() for <head>.
import {
  XS_DEFAULT_THEME,
  XS_LAYOUT_ATTRS,
  XS_STORAGE_KEYS,
  XS_THEME_EVENT,
  XS_THEMES,
  type XsMode,
  type XsModePreference,
  type XsThemeId,
  type XsThemeInfo,
} from "./themes.generated";

export type { XsMode, XsModePreference, XsThemeId, XsThemeInfo };

export interface XsThemeState {
  /** The chosen theme (always a known id). */
  themeId: XsThemeId;
  /** The light/dark preference ('system' follows the OS). */
  preference: XsModePreference;
  /** The mode shown now. */
  mode: XsMode;
}

/** detail of the window 'xs-themechange' event. `theme` is the resolved mode (older listeners read it). */
export interface XsThemeChangeDetail {
  theme: XsMode;
  mode: XsMode;
  preference: XsModePreference;
  themeId: XsThemeId;
  source?: string;
}

const SOURCE = "runtime";

export function isThemeId(v: unknown): v is XsThemeId {
  return typeof v === "string" && XS_THEMES.some((t) => t.id === v);
}

export function isModePreference(v: unknown): v is XsModePreference {
  return v === "light" || v === "dark" || v === "system";
}

export function getThemeInfo(id: XsThemeId): XsThemeInfo {
  return XS_THEMES.find((t) => t.id === id) ?? XS_THEMES.find((t) => t.id === XS_DEFAULT_THEME)!;
}

function readStorage(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null; // storage disabled (privacy mode, sandboxed frame): fall back to the defaults
  }
}

/** Returns false when the value could not be stored (the choice then lasts for this page only). */
function writeStorage(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

function systemDark(): boolean {
  try {
    return typeof window.matchMedia === "function" && window.matchMedia("(prefers-color-scheme: dark)").matches;
  } catch {
    return false;
  }
}

// What this page chose when storage cannot keep it.
let memory: { themeId?: XsThemeId; preference?: XsModePreference } = {};

export function getThemeId(): XsThemeId {
  const v = readStorage(XS_STORAGE_KEYS.theme);
  if (isThemeId(v)) return v;
  return memory.themeId ?? XS_DEFAULT_THEME;
}

export function getModePreference(): XsModePreference {
  const v = readStorage(XS_STORAGE_KEYS.mode);
  if (isModePreference(v)) return v;
  return memory.preference ?? "system";
}

export function resolveMode(preference: XsModePreference): XsMode {
  if (preference === "system") return systemDark() ? "dark" : "light";
  return preference;
}

export function getThemeState(): XsThemeState {
  const preference = getModePreference();
  return { themeId: getThemeId(), preference, mode: resolveMode(preference) };
}

/** Puts a state on <html>: data-xs-theme, data-xs-mode, the theme's layout flags, .dark/.light, color-scheme. */
export function applyDocument(state: XsThemeState, root: HTMLElement = document.documentElement): void {
  const info = getThemeInfo(state.themeId);
  root.setAttribute("data-xs-theme", info.id);
  root.setAttribute("data-xs-mode", state.mode);
  for (const attr of XS_LAYOUT_ATTRS) {
    const v = info.attrs[attr];
    if (v === undefined) root.removeAttribute(attr);
    else root.setAttribute(attr, v);
  }
  root.classList.toggle("dark", state.mode === "dark");
  root.classList.toggle("light", state.mode === "light");
  root.style.colorScheme = state.mode;
}

let lastFired = "";

function fire(state: XsThemeState): void {
  const key = `${state.themeId}|${state.mode}|${state.preference}`;
  if (key === lastFired) return;
  lastFired = key;
  const detail: XsThemeChangeDetail = {
    theme: state.mode,
    mode: state.mode,
    preference: state.preference,
    themeId: state.themeId,
    source: SOURCE,
  };
  window.dispatchEvent(new CustomEvent<XsThemeChangeDetail>(XS_THEME_EVENT, { detail }));
}

export interface ApplyResult extends XsThemeState {
  /** false when localStorage refused the choice (it still applies to this page). */
  persisted: boolean;
}

/**
 * Chooses a theme and/or a mode preference (undefined keeps the current one), persists them, applies
 * them to <html> and fires 'xs-themechange'. An unknown theme id falls back to the default theme;
 * an unknown mode preference keeps the current one.
 */
export function applyTheme(themeId?: string | null, preference?: string | null): ApplyResult {
  let persisted = true;
  if (themeId !== undefined && themeId !== null) {
    const id = isThemeId(themeId) ? themeId : XS_DEFAULT_THEME;
    memory = { ...memory, themeId: id };
    persisted = writeStorage(XS_STORAGE_KEYS.theme, id) && persisted;
  }
  if (preference !== undefined && preference !== null && isModePreference(preference)) {
    memory = { ...memory, preference };
    persisted = writeStorage(XS_STORAGE_KEYS.mode, preference) && persisted;
  }
  const state = getThemeState();
  // storage refused or holds something else: what was chosen here wins for this page
  if (memory.themeId && !persisted) state.themeId = memory.themeId;
  if (memory.preference && !persisted) {
    state.preference = memory.preference;
    state.mode = resolveMode(memory.preference);
  }
  applyDocument(state);
  fire(state);
  return { ...state, persisted };
}

export const setThemeId = (id: string): ApplyResult => applyTheme(id, undefined);
export const setModePreference = (p: XsModePreference): ApplyResult => applyTheme(undefined, p);

/** Re-reads storage and the OS mode and applies them (no write). */
export function syncTheme(): XsThemeState {
  const state = getThemeState();
  applyDocument(state);
  fire(state);
  return state;
}

/**
 * Calls `cb` with the new state on every change: this runtime, the shell, another tab (storage), the
 * OS switching light/dark while the preference is 'system'. Keeps <html> in step for the last two.
 * Returns the unsubscribe function.
 */
export function subscribeTheme(cb: (state: XsThemeState) => void): () => void {
  const onEvent = () => cb(getThemeState());
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || e.key === XS_STORAGE_KEYS.theme || e.key === XS_STORAGE_KEYS.mode) syncTheme();
  };
  let mql: MediaQueryList | null = null;
  const onMedia = () => {
    if (getModePreference() === "system") syncTheme();
  };
  window.addEventListener(XS_THEME_EVENT, onEvent);
  window.addEventListener("storage", onStorage);
  try {
    mql = typeof window.matchMedia === "function" ? window.matchMedia("(prefers-color-scheme: dark)") : null;
    mql?.addEventListener?.("change", onMedia);
  } catch {
    mql = null;
  }
  return () => {
    window.removeEventListener(XS_THEME_EVENT, onEvent);
    window.removeEventListener("storage", onStorage);
    mql?.removeEventListener?.("change", onMedia);
  };
}

/** For tests: forget what this module remembered. */
export function __resetThemeRuntimeForTests(): void {
  memory = {};
  lastFired = "";
}
