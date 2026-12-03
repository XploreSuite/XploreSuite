// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: which of the five themes this user sees, and its sync across their devices.
//
// Effective theme = the organisation's theme while it is locked, else the user's own pick,
// else the organisation default, else the product default (lib/xploresuite/org-appearance).
// It is applied through the theme runtime (components/ui/theme/theme-runtime), which writes
// 'xs-style' for the pre-paint boot script and switches <html> without a reload.
//
// Sync: the user's pick is the setting `xsTheme` in the account's private Inbox metadata, in
// the format of lib/settings-metadata-sync (shard member `{v, at}`, the newest stamp wins).
// It runs whenever the active account's server offers private metadata, also in the Lite
// build where the general settings sync (/api/settings and with it
// stores/settings-metadata-sync) is off. The light/dark mode (`theme`, the name the mobile
// app shares) is synced here too while that general sync is off; while it is on, it owns
// `theme` and this module leaves it alone.
import { create } from "zustand";
import { applyTheme, getThemeId, isThemeId, subscribeTheme } from "@/components/ui/theme/theme-runtime";
import { XS_DEFAULT_THEME, type XsThemeId } from "@/components/ui/theme/themes.generated";
import { MetadataPatchError } from "@/lib/jmap/bulwark-metadata";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import { subscribePushStateChanges } from "@/lib/push-events";
import {
  nextStamp, planSettingsSync, readRemoteSettings, settingsWrites, type LocalSetting,
} from "@/lib/settings-metadata-sync";
import {
  fetchOrgAppearance, NO_ORG_APPEARANCE, readCachedOrgAppearance, writeCachedOrgAppearance, type OrgAppearance,
} from "@/lib/xploresuite/org-appearance";
import { useAuthStore } from "./auth-store";
import { usePolicyStore } from "./policy-store";
import { settingsSyncTarget } from "./settings-store";
import { useThemeStore } from "./theme-store";

export const THEME_SETTING = "xsTheme";
export const MODE_SETTING = "theme";
/** localStorage: this browser's side of the synced settings: value, stamp, picked by the user. */
export const XS_THEME_SYNC_KEY = "xs-theme-sync";

const CHANGE_DELAY_MS = 2000;
const SERVER_CHANGE_GAP_MS = 30_000;
const RETRY_MS = 10 * 60_000;

type Mode = "light" | "dark" | "system";

interface Held {
  value: string | null;
  at: number;
  chosen: boolean;
}

type HeldMap = Partial<Record<typeof THEME_SETTING | typeof MODE_SETTING, Held>>;

export type XsThemeSyncStatus = "off" | "syncing" | "synced" | "unsupported" | "unreachable";
export type OrgAppearanceStatus = "unknown" | "ok" | "unsupported" | "error";

interface XsThemeState {
  /** The theme shown now. */
  themeId: XsThemeId;
  /** The user's own pick, or null when they never picked one (the organisation default applies). */
  userThemeId: XsThemeId | null;
  org: OrgAppearance;
  orgStatus: OrgAppearanceStatus;
  syncStatus: XsThemeSyncStatus;
  /** The organisation's theme is locked: the picker is read-only. */
  locked: boolean;
  /** The user picks a theme. Returns false when the organisation locks it. */
  chooseTheme: (id: XsThemeId) => boolean;
  /** Back to the organisation default (or the product default). */
  clearChoice: () => void;
  /** Ask the server for the organisation appearance (on start, and the picker's retry). */
  refreshOrgAppearance: () => Promise<void>;
}

function readHeld(): HeldMap {
  try {
    const raw = JSON.parse(window.localStorage.getItem(XS_THEME_SYNC_KEY) ?? "{}");
    const out: HeldMap = {};
    for (const name of [THEME_SETTING, MODE_SETTING] as const) {
      const h = raw?.[name];
      if (h && typeof h === "object" && typeof h.at === "number" && Number.isFinite(h.at) && h.at >= 0) {
        out[name] = { value: typeof h.value === "string" ? h.value : null, at: h.at, chosen: h.chosen === true };
      }
    }
    return out;
  } catch {
    return {};
  }
}

function writeHeld(held: HeldMap): void {
  try {
    window.localStorage.setItem(XS_THEME_SYNC_KEY, JSON.stringify(held));
  } catch {
    /* storage unavailable: this page keeps it in memory only */
  }
}

function heldUserTheme(): XsThemeId | null {
  const h = readHeld()[THEME_SETTING];
  if (h?.chosen && isThemeId(h.value)) return h.value;
  // A pick made before this store existed: the runtime's 'xs-style' alone.
  if (!h) {
    try {
      const stored = window.localStorage.getItem("xs-style");
      if (isThemeId(stored) && stored !== XS_DEFAULT_THEME) return stored;
    } catch {
      /* storage unavailable */
    }
  }
  return null;
}

/** The theme to show for a user pick and an organisation appearance. */
export function effectiveTheme(user: XsThemeId | null, org: OrgAppearance): XsThemeId {
  if (org.lockTheme && org.defaultTheme) return org.defaultTheme;
  return user ?? org.defaultTheme ?? XS_DEFAULT_THEME;
}

// Theme changes this module makes itself, so the runtime listener does not take them for picks.
let applying = 0;

function show(id: XsThemeId): void {
  if (getThemeId() === id && document.documentElement.getAttribute("data-xs-theme") === id) return;
  applying++;
  try {
    applyTheme(id, undefined);
  } finally {
    applying--;
  }
}

export const useXsThemeStore = create<XsThemeState>((set, get) => ({
  themeId: XS_DEFAULT_THEME,
  userThemeId: null,
  org: NO_ORG_APPEARANCE,
  orgStatus: "unknown",
  syncStatus: "off",
  locked: false,

  chooseTheme: (id) => {
    if (get().locked) return false;
    const held = readHeld();
    const before = held[THEME_SETTING];
    held[THEME_SETTING] = { value: id, at: nextStamp(before?.at, Date.now()), chosen: true };
    writeHeld(held);
    set({ userThemeId: id, themeId: effectiveTheme(id, get().org) });
    show(get().themeId);
    requestXsThemeSync(CHANGE_DELAY_MS);
    return true;
  },

  clearChoice: () => {
    if (get().locked) return;
    const held = readHeld();
    held[THEME_SETTING] = { value: null, at: nextStamp(held[THEME_SETTING]?.at, Date.now()), chosen: false };
    writeHeld(held);
    set({ userThemeId: null, themeId: effectiveTheme(null, get().org) });
    show(get().themeId);
    requestXsThemeSync(CHANGE_DELAY_MS);
  },

  refreshOrgAppearance: async () => {
    const origin = serverOrigin();
    if (!origin) return;
    const result = await fetchOrgAppearance(origin);
    if (result.status === "ok") {
      writeCachedOrgAppearance(result.appearance);
      applyOrg(result.appearance, "ok");
    } else if (result.status === "unsupported") {
      writeCachedOrgAppearance(NO_ORG_APPEARANCE);
      applyOrg(NO_ORG_APPEARANCE, "unsupported");
    } else {
      // keep the cached answer: a server that can't be reached right now did not change it
      set({ orgStatus: "error" });
    }
  },
}));

function applyOrg(org: OrgAppearance, status: OrgAppearanceStatus): void {
  const state = useXsThemeStore.getState();
  const themeId = effectiveTheme(state.userThemeId, org);
  useXsThemeStore.setState({ org, orgStatus: status, locked: org.lockTheme && !!org.defaultTheme, themeId });
  show(themeId);
}

function serverOrigin(): string | null {
  const url = useAuthStore.getState().serverUrl;
  try {
    return url ? new URL(url).origin : window.location.origin;
  } catch {
    return window.location.origin;
  }
}

// ---- sync rounds -------------------------------------------------------------------------

interface Target {
  client: IJMAPClient;
  accountId: string;
}

function currentTarget(): Target | null {
  const client = useAuthStore.getState().client;
  if (!client) return null;
  try {
    const accountId = client.getAccountId();
    return accountId ? { client, accountId } : null;
  } catch {
    return null;
  }
}

/** The mode is synced here only while the general settings sync is off. */
const syncsMode = () => settingsSyncTarget() === null;

function localSettings(): LocalSetting[] {
  const held = readHeld();
  const state = useXsThemeStore.getState();
  const theme = held[THEME_SETTING];
  const user = state.userThemeId;
  const out: LocalSetting[] = [
    {
      name: THEME_SETTING,
      value: user ?? XS_DEFAULT_THEME,
      defaultValue: XS_DEFAULT_THEME,
      at: theme?.at ?? 0,
      reset: !user,
      chosen: !!user,
      // A locked organisation theme: the user's own pick stays where it is, untouched.
      locked: state.locked,
      accept: (v) => (isThemeId(v) ? v : undefined),
    },
  ];
  if (syncsMode()) {
    const mode = held[MODE_SETTING];
    const ts = useThemeStore.getState();
    out.push({
      name: MODE_SETTING,
      value: ts.theme,
      defaultValue: "system",
      at: mode?.at ?? 0,
      reset: !ts.themeChosen,
      chosen: ts.themeChosen,
      locked: usePolicyStore.getState().getColorModePolicy().locked,
      accept: (v) => (v === "light" || v === "dark" || v === "system" ? v : undefined),
    });
  }
  return out;
}

let timer: ReturnType<typeof setTimeout> | null = null;
let running: Promise<void> | null = null;
let again = false;
let lastRoundAt = 0;
let retriedPatch = false;
const ownStates = new Set<string>();

export function requestXsThemeSync(delayMs = 0): void {
  if (typeof window === "undefined") return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => {
    timer = null;
    void runRound();
  }, delayMs);
}

function runRound(): Promise<void> {
  if (running) {
    again = true;
    return running;
  }
  running = round()
    .catch((error) => {
      console.warn("[XS_THEME_SYNC] The theme could not be synced:", error);
      useXsThemeStore.setState({ syncStatus: "unreachable" });
      if (!timer) requestXsThemeSync(RETRY_MS);
    })
    .finally(() => {
      running = null;
      if (again) {
        again = false;
        requestXsThemeSync(0);
      }
    });
  return running;
}

async function round(): Promise<void> {
  const store = useXsThemeStore;
  const target = currentTarget();
  if (!target) {
    store.setState({ syncStatus: "off" });
    return;
  }
  const { client, accountId } = target;
  if (!client.getBulwarkMetadata || !client.updateBulwarkMetadata || !client.advertisesPrivateBulwarkMetadata?.(accountId)) {
    store.setState({ syncStatus: "unsupported" });
    return;
  }
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    store.setState({ syncStatus: "unreachable" });
    return;
  }
  lastRoundAt = Date.now();
  store.setState({ syncStatus: "syncing" });
  const entries = await client.getBulwarkMetadata(accountId, { private: true });
  const now = currentTarget();
  if (!now || now.client !== client || now.accountId !== accountId) return;
  if (!entries) throw new Error("the account's metadata could not be read");

  const remote = readRemoteSettings(entries);
  const plan = planSettingsSync(localSettings(), remote);
  const held = readHeld();
  for (const name of [...Object.keys(plan.take), ...plan.reset]) {
    const at = plan.stamps[name];
    const reset = plan.reset.includes(name);
    const value = reset ? null : (plan.take[name] as string);
    if (name === THEME_SETTING) {
      held[THEME_SETTING] = { value, at, chosen: !reset };
      const user = reset ? null : (value as XsThemeId);
      store.setState({ userThemeId: user, themeId: effectiveTheme(user, store.getState().org) });
      show(store.getState().themeId);
    } else if (name === MODE_SETTING) {
      held[MODE_SETTING] = { value, at, chosen: !reset };
      lastMode = reset ? "system" : (value as Mode);
      applyingMode++;
      try {
        useThemeStore.getState().setTheme(lastMode, { chosen: !reset });
      } finally {
        applyingMode--;
      }
    }
  }
  for (const [name, at] of Object.entries(plan.stamps)) {
    const h = held[name as keyof HeldMap];
    if (h) h.at = at;
    else if (name === THEME_SETTING || name === MODE_SETTING) held[name] = { value: null, at, chosen: false };
  }
  writeHeld(held);

  const writes = settingsWrites(plan.push, remote.shards);
  if (writes.shards.length > 0) {
    try {
      const { newState } = await client.updateBulwarkMetadata(accountId, writes.shards, { private: true });
      if (newState) ownStates.add(newState);
    } catch (error) {
      if (error instanceof MetadataPatchError && !retriedPatch) {
        // a shard another device removed meanwhile: read again, once
        retriedPatch = true;
        requestXsThemeSync(CHANGE_DELAY_MS);
        return;
      }
      throw error;
    }
  }
  retriedPatch = false;
  store.setState({ syncStatus: "synced" });
}

// ---- start ------------------------------------------------------------------------------

let started = false;
let applyingMode = 0;
let lastMode: Mode | null = null;

/** Applies the effective theme and starts listening and syncing. Called once in the browser. */
export function startXsThemeSync(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  const cached = readCachedOrgAppearance() ?? NO_ORG_APPEARANCE;
  const user = heldUserTheme();
  useXsThemeStore.setState({
    userThemeId: user,
    org: cached,
    locked: cached.lockTheme && !!cached.defaultTheme,
    themeId: effectiveTheme(user, cached),
  });
  show(useXsThemeStore.getState().themeId);

  // A theme set elsewhere in this tab (another tab's pick arrives through storage) is a pick
  // made by the user unless this module made it, or the organisation locks it.
  subscribeTheme((state) => {
    if (applying > 0) return;
    const store = useXsThemeStore.getState();
    if (state.themeId === store.themeId) return;
    if (store.locked) {
      show(store.themeId);
      return;
    }
    const fromOtherTab = heldUserTheme();
    if (fromOtherTab === state.themeId) {
      useXsThemeStore.setState({ userThemeId: state.themeId, themeId: state.themeId });
      return;
    }
    store.chooseTheme(state.themeId);
  });

  // The mode: a change the user made here gets a stamp (only while this module syncs it).
  lastMode = useThemeStore.getState().theme;
  useThemeStore.subscribe((state) => {
    if (applyingMode > 0 || state.theme === lastMode) return;
    lastMode = state.theme;
    if (!state.themeChosen || !syncsMode()) return;
    const held = readHeld();
    held[MODE_SETTING] = { value: state.theme, at: nextStamp(held[MODE_SETTING]?.at, Date.now()), chosen: true };
    writeHeld(held);
    requestXsThemeSync(CHANGE_DELAY_MS);
  });

  useAuthStore.subscribe((state, prev) => {
    if (state.client !== prev.client || state.activeAccountId !== prev.activeAccountId) {
      requestXsThemeSync(0);
      void useXsThemeStore.getState().refreshOrgAppearance();
    }
  });
  usePolicyStore.subscribe((state, prev) => {
    if (state.policy !== prev.policy) requestXsThemeSync(0);
  });
  subscribePushStateChanges((change, client) => {
    const target = currentTarget();
    if (!target || client !== target.client) return;
    const state = change.changed[target.accountId]?.Mailbox;
    if (!state || ownStates.delete(state) || timer) return;
    requestXsThemeSync(Math.max(CHANGE_DELAY_MS, lastRoundAt + SERVER_CHANGE_GAP_MS - Date.now()));
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible" || timer) return;
    if (Date.now() - lastRoundAt >= SERVER_CHANGE_GAP_MS) {
      requestXsThemeSync(0);
      void useXsThemeStore.getState().refreshOrgAppearance();
    }
  });
  window.addEventListener("online", () => requestXsThemeSync(0));

  void useXsThemeStore.getState().refreshOrgAppearance();
  requestXsThemeSync(0);
}

/** Test hooks. */
export function resetXsThemeStoreForTests(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  running = null;
  again = false;
  lastRoundAt = 0;
  retriedPatch = false;
  ownStates.clear();
  started = false;
  applying = 0;
  applyingMode = 0;
  lastMode = null;
  useXsThemeStore.setState({
    themeId: XS_DEFAULT_THEME, userThemeId: null, org: NO_ORG_APPEARANCE, orgStatus: "unknown", syncStatus: "off", locked: false,
  });
}

export function runXsThemeRoundForTests(): Promise<void> {
  return runRound();
}
