// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the one light/dark preference. Resolution of the two keys, the migration from
// the five old copies, stamps (newest pick wins), and 'system' following the OS live.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { __resetThemeRuntimeForTests } from '@/components/ui/theme/theme-runtime';
import { UNKNOWN_AGE } from '@/lib/settings-metadata-sync';
import {
  __resetColorModeForTests,
  adoptColorMode,
  adoptColorModeStamp,
  chooseColorMode,
  DEFAULT_COLOR_MODE,
  ensureColorModeMigrated,
  migrateColorMode,
  MODE_KEY,
  MODE_STAMP_KEY,
  noteColorModeStampSeen,
  parseModeStamp,
  readColorMode,
  reconcileColorMode,
  setDefaultColorMode,
  startColorMode,
  subscribeColorMode,
  type ColorMode,
  type ColorModeSource,
} from '../color-mode';

const T = Date.parse('2026-12-04T08:00:00Z');
const NOW = Date.parse('2026-12-04T09:00:00Z');
const html = () => document.documentElement;

// prefers-color-scheme, switchable at run time
let osDark = false;
const mqlListeners = new Set<() => void>();
function setOsDark(dark: boolean) {
  osDark = dark;
  for (const cb of [...mqlListeners]) cb();
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  localStorage.clear();
  osDark = false;
  mqlListeners.clear();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return query.includes('dark') ? osDark : !osDark;
    },
    media: query,
    addEventListener: (_: string, cb: () => void) => mqlListeners.add(cb),
    removeEventListener: (_: string, cb: () => void) => mqlListeners.delete(cb),
  })) as unknown as typeof window.matchMedia;
  __resetThemeRuntimeForTests();
  __resetColorModeForTests();
  html().classList.remove('dark', 'light');
  html().removeAttribute('data-xs-mode');
});

afterEach(() => {
  __resetColorModeForTests();
  vi.useRealTimers();
});

describe('parseModeStamp', () => {
  it('reads a stamp and refuses anything else', () => {
    expect(parseModeStamp('{"v":"dark","at":5,"chosen":true}')).toEqual({ pref: 'dark', at: 5, chosen: true, seen: 0 });
    expect(parseModeStamp('{"v":"system","at":0}')).toEqual({ pref: 'system', at: 0, chosen: false, seen: 0 });
    for (const bad of [null, '', 'dark', '{"v":"blue","at":1}', '{"v":"dark","at":-1}', '{"v":"dark"}', '[]', 'null']) {
      expect(parseModeStamp(bad)).toBeNull();
    }
  });
});

describe('reconcileColorMode', () => {
  const stamp: ColorMode = { pref: 'light', at: T, chosen: true, seen: 0 };

  it('needs the migration when there is no stamp', () => {
    expect(reconcileColorMode('dark', null, NOW)).toBeNull();
  });

  it('takes the stamp when it is for the stored value', () => {
    expect(reconcileColorMode('light', stamp, NOW)).toEqual({ mode: stamp, writeStamp: false, writeValue: false, foreign: false });
  });

  it('stamps a value changed without a stamp (the bar on another page) as a pick made now', () => {
    const r = reconcileColorMode('system', stamp, NOW)!;
    expect(r.foreign).toBe(true);
    expect(r.writeStamp).toBe(true);
    expect(r.mode).toEqual({ pref: 'system', at: NOW, chosen: true, seen: 0 });
  });

  it('stamps it after the newest stamp seen, even one from a clock ahead of this one', () => {
    const ahead = { ...stamp, seen: NOW + 3600_000 };
    expect(reconcileColorMode('dark', ahead, NOW)!.mode.at).toBe(NOW + 3600_000 + 1);
  });

  it('puts back a value that went missing or is garbled', () => {
    for (const value of [null, 'purple']) {
      const r = reconcileColorMode(value, stamp, NOW)!;
      expect(r).toEqual({ mode: stamp, writeStamp: false, writeValue: true, foreign: false });
    }
  });
});

describe('migrateColorMode (the five old copies)', () => {
  it('a browser with nothing stored: the default, never picked', () => {
    expect(migrateColorMode(null, {})).toEqual(DEFAULT_COLOR_MODE);
  });

  it('the account copy as last synced gives the stamp when it is the value shown', () => {
    expect(migrateColorMode('dark', { held: { value: 'dark', at: T, chosen: true } })).toEqual({ pref: 'dark', at: T, chosen: true, seen: 0 });
  });

  it('a value shown that differs from the synced copy was picked after it: stamped just after', () => {
    // The reported case: the bar's "follow system" was never stamped; the synced "dark" won.
    expect(migrateColorMode('system', { held: { value: 'dark', at: T, chosen: true }, themeStorage: { theme: 'system', themeChosen: false } }))
      .toEqual({ pref: 'system', at: T + 1, chosen: true, seen: 0 });
  });

  it('a synced reset ("system", nobody\'s pick) stays unpicked', () => {
    expect(migrateColorMode('system', { held: { value: null, at: T, chosen: false } })).toEqual({ pref: 'system', at: T, chosen: false, seen: 0 });
  });

  it('the upstream store\'s change stamp counts when it is newer and for the value shown', () => {
    expect(migrateColorMode('dark', {
      held: { value: 'dark', at: T, chosen: true },
      themeStorage: { theme: 'dark', themeChosen: true },
      settingsStamp: T + 50,
    })).toEqual({ pref: 'dark', at: T + 50, chosen: true, seen: 0 });
    // not for another value
    expect(migrateColorMode('light', { themeStorage: { theme: 'dark', themeChosen: true }, settingsStamp: T + 50 }))
      .toEqual({ pref: 'light', at: UNKNOWN_AGE, chosen: true, seen: 0 });
  });

  it('a value written before the app ever ran here (the sign-in page\'s bar) is a pick made now', () => {
    expect(migrateColorMode('light', {}, NOW)).toEqual({ pref: 'light', at: NOW, chosen: true, seen: 0 });
    expect(migrateColorMode('system', {}, NOW)).toEqual({ pref: 'system', at: NOW, chosen: true, seen: 0 });
  });

  it('only the upstream store: its mode, a pick of unknown age (fills a gap in the account only)', () => {
    expect(migrateColorMode(null, { themeStorage: { theme: 'dark', themeChosen: true } })).toEqual({ pref: 'dark', at: UNKNOWN_AGE, chosen: true, seen: 0 });
    expect(migrateColorMode(null, { themeStorage: { theme: 'system', themeChosen: false } })).toEqual(DEFAULT_COLOR_MODE);
    expect(migrateColorMode(null, { themeStorage: { theme: 'system', themeChosen: true } })).toEqual({ pref: 'system', at: UNKNOWN_AGE, chosen: true, seen: 0 });
  });

  it('ignores broken copies', () => {
    expect(migrateColorMode('dark', { held: { value: 'dark', at: 'x' }, themeStorage: { theme: 7 }, settingsStamp: NaN }))
      .toEqual({ pref: 'dark', at: UNKNOWN_AGE, chosen: true, seen: 0 });
  });
});

describe('the one-time migration in the browser', () => {
  it('writes the stamp, keeps the value, removes the old copies and leaves the rest of those keys', () => {
    localStorage.setItem(MODE_KEY, 'dark');
    localStorage.setItem('theme-applied', 'dark');
    localStorage.setItem('theme-storage', JSON.stringify({ state: { theme: 'dark', themeChosen: true, activeThemeId: 'x' }, version: 2 }));
    localStorage.setItem('xs-theme-sync', JSON.stringify({ theme: { value: 'dark', at: T, chosen: true }, xsTheme: { value: 'paper-ink', at: 3, chosen: true } }));
    localStorage.setItem('settings-sync-stamps', JSON.stringify({ stamps: { theme: 2, themeChosen: 2, locale: 9 }, dirty: { theme: 2, locale: 9 } }));
    ensureColorModeMigrated();
    expect(JSON.parse(localStorage.getItem(MODE_STAMP_KEY)!)).toEqual({ v: 'dark', at: T, chosen: true });
    expect(localStorage.getItem(MODE_KEY)).toBe('dark');
    expect(localStorage.getItem('theme-applied')).toBeNull();
    expect(JSON.parse(localStorage.getItem('xs-theme-sync')!)).toEqual({ xsTheme: { value: 'paper-ink', at: 3, chosen: true } });
    expect(JSON.parse(localStorage.getItem('settings-sync-stamps')!)).toEqual({ stamps: { locale: 9 }, dirty: { locale: 9 } });
  });

  it('runs once: later old copies (an older build in another tab) are ignored', () => {
    ensureColorModeMigrated();
    localStorage.setItem('xs-theme-sync', JSON.stringify({ theme: { value: 'dark', at: NOW + 5, chosen: true } }));
    __resetColorModeForTests();
    ensureColorModeMigrated();
    expect(readColorMode()).toEqual(DEFAULT_COLOR_MODE);
  });

  it('writes the value from the upstream store when the bar never stored one, and shows it', () => {
    localStorage.setItem('theme-storage', JSON.stringify({ state: { theme: 'dark', themeChosen: true }, version: 2 }));
    ensureColorModeMigrated();
    expect(localStorage.getItem(MODE_KEY)).toBe('dark');
    expect(html().classList.contains('dark')).toBe(true);
  });
});

describe('picks and the account', () => {
  it('a pick is stamped now, stored for the pre-paint script and put on <html>', () => {
    ensureColorModeMigrated();
    const events: string[] = [];
    window.addEventListener('xs-themechange', (e) => events.push((e as CustomEvent).detail.preference), { once: true });
    expect(chooseColorMode('dark')).toEqual({ pref: 'dark', at: NOW, chosen: true, seen: 0 });
    expect(localStorage.getItem(MODE_KEY)).toBe('dark');
    expect(JSON.parse(localStorage.getItem(MODE_STAMP_KEY)!)).toEqual({ v: 'dark', at: NOW, chosen: true });
    expect(html().classList.contains('dark')).toBe(true);
    expect(html().getAttribute('data-xs-mode')).toBe('dark');
    expect(events).toEqual(['dark']);
  });

  it('a pick of "system" is a pick like any other', () => {
    chooseColorMode('dark');
    expect(chooseColorMode('system', { now: NOW + 10 })).toEqual({ pref: 'system', at: NOW + 10, chosen: true, seen: 0 });
  });

  it('a second pick in the same millisecond is still newer', () => {
    chooseColorMode('dark');
    expect(chooseColorMode('light').at).toBe(NOW + 1);
  });

  it('a pick is stamped after an account stamp this browser saw but could not take', () => {
    noteColorModeStampSeen(NOW + 60_000);
    expect(chooseColorMode('light').at).toBe(NOW + 60_001);
  });

  it('the account\'s newer copy is taken; an older one never replaces a newer pick', () => {
    chooseColorMode('light');
    expect(adoptColorMode('dark', NOW - 1).pref).toBe('light');
    expect(readColorMode().pref).toBe('light');
    expect(adoptColorMode('dark', NOW + 5)).toEqual({ pref: 'dark', at: NOW + 5, chosen: true, seen: 0 });
    expect(localStorage.getItem(MODE_KEY)).toBe('dark');
    expect(adoptColorMode(null, NOW + 6)).toEqual({ pref: 'system', at: NOW + 6, chosen: false, seen: 0 });
  });

  it('takes the account\'s stamp for the same value, never an older one over a pick', () => {
    chooseColorMode('light');
    adoptColorModeStamp(NOW + 9);
    expect(readColorMode().at).toBe(NOW + 9);
    adoptColorModeStamp(NOW);
    expect(readColorMode().at).toBe(NOW + 9);
  });

  it('a default nobody picked (the organisation\'s mode) keeps the stamp and stays unpicked', () => {
    chooseColorMode('light');
    expect(setDefaultColorMode('dark')).toEqual({ pref: 'dark', at: NOW, chosen: false, seen: 0 });
  });
});

describe('listening', () => {
  function record() {
    const seen: Array<[string, ColorModeSource]> = [];
    const stop = subscribeColorMode((mode, source) => seen.push([mode.pref, source]));
    return { seen, stop };
  }

  it('the shared bar\'s toggle on this page is stamped as a pick', () => {
    chooseColorMode('dark', { now: T });
    startColorMode();
    const { seen, stop } = record();
    localStorage.setItem(MODE_KEY, 'system');
    window.dispatchEvent(new CustomEvent('xs-themechange', { detail: { preference: 'system', source: 'shell' } }));
    expect(readColorMode()).toEqual({ pref: 'system', at: NOW, chosen: true, seen: 0 });
    expect(seen).toContainEqual(['system', 'pick']);
    stop();
  });

  it('another tab\'s pick arrives without a new stamp of its own', () => {
    chooseColorMode('dark', { now: T });
    startColorMode();
    const { seen, stop } = record();
    const stamp = JSON.stringify({ v: 'light', at: T + 7, chosen: true });
    localStorage.setItem(MODE_KEY, 'light');
    localStorage.setItem(MODE_STAMP_KEY, stamp);
    window.dispatchEvent(new StorageEvent('storage', { key: MODE_STAMP_KEY, newValue: stamp }));
    expect(readColorMode()).toEqual({ pref: 'light', at: T + 7, chosen: true, seen: 0 });
    // a pick made in this browser: the account sync sends it on (harmless when that tab did)
    expect(seen).toEqual([['light', 'pick']]);
    stop();
  });

  it('the shared bar\'s own stamped pick (xs-shell.js) is a pick, stamp kept', () => {
    chooseColorMode('dark', { now: T });
    startColorMode();
    const { seen, stop } = record();
    localStorage.setItem(MODE_KEY, 'light');
    localStorage.setItem(MODE_STAMP_KEY, JSON.stringify({ v: 'light', at: T + 3, chosen: true }));
    window.dispatchEvent(new CustomEvent('xs-themechange', { detail: { preference: 'light', source: 'shell' } }));
    expect(readColorMode()).toEqual({ pref: 'light', at: T + 3, chosen: true, seen: 0 });
    expect(seen).toEqual([['light', 'pick']]);
    stop();
  });

  it('a change that is not a pick (the OS mode, a theme switch) is not sent as one', () => {
    chooseColorMode('system', { now: T });
    startColorMode();
    const { seen, stop } = record();
    setOsDark(true);
    expect(seen).toEqual([['system', 'external']]);
    stop();
  });

  it('"system" follows the OS switching light/dark, live', () => {
    chooseColorMode('system');
    startColorMode();
    const { seen, stop } = record();
    expect(html().classList.contains('light')).toBe(true);
    setOsDark(true);
    expect(html().classList.contains('dark')).toBe(true);
    expect(html().getAttribute('data-xs-mode')).toBe('dark');
    setOsDark(false);
    expect(html().classList.contains('light')).toBe(true);
    expect(seen.length).toBe(2);
    // a fixed mode does not follow it
    chooseColorMode('dark');
    setOsDark(false);
    expect(html().classList.contains('dark')).toBe(true);
    stop();
  });

  it('keeps working without storage (the choice lasts for the page)', () => {
    const spy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('quota');
    });
    try {
      expect(chooseColorMode('dark').pref).toBe('dark');
      expect(html().classList.contains('dark')).toBe(true);
    } finally {
      spy.mockRestore();
    }
  });
});
