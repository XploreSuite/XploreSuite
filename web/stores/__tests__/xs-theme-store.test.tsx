// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite theme choice: applies at once, persists, syncs through the account's private
// metadata (newest wins), and honours the organisation's default and lock. Includes the picker.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { shardKey, shardOf } from '@/lib/settings-metadata-sync';

const ACCOUNT = 'a1';
let entries: Record<string, unknown>;
let supportsPrivate = true;

const client = {
  getAccountId: () => ACCOUNT,
  advertisesPrivateBulwarkMetadata: () => supportsPrivate,
  getBulwarkMetadata: vi.fn(async () => structuredClone(entries)),
  updateBulwarkMetadata: vi.fn(async (_id: string, changes: Array<{ key: string; member?: string; value: unknown }>) => {
    for (const { key, member, value } of changes) {
      if (member === undefined) entries[key] = structuredClone(value);
      else (entries[key] as Record<string, unknown>)[member] = structuredClone(value);
    }
    return { newState: 's1' };
  }),
};

vi.mock('../auth-store', async () => {
  const { create } = await import('zustand');
  return { useAuthStore: create(() => ({ client, serverUrl: 'https://mail.example.org', activeAccountId: 'acc' })) };
});
vi.mock('../policy-store', async () => {
  const { create } = await import('zustand');
  return { usePolicyStore: create(() => ({ policy: {}, getColorModePolicy: () => ({ mode: null, locked: false }) })) };
});
vi.mock('../settings-store', () => ({ settingsSyncTarget: () => null }));
vi.mock('../theme-store', async () => {
  const { create } = await import('zustand');
  const store = create<{ theme: 'light' | 'dark' | 'system'; themeChosen: boolean; setTheme: (t: 'light' | 'dark' | 'system', o?: { chosen?: boolean }) => void }>((set) => ({
    theme: 'system',
    themeChosen: false,
    setTheme: (theme, o) => set({ theme, themeChosen: o?.chosen ?? true }),
  }));
  return { useThemeStore: store };
});
vi.mock('@/lib/push-events', () => ({ subscribePushStateChanges: () => () => {} }));

const fetchMock = vi.fn();

const m = await import('../xs-theme-store');
const { XsThemePicker } = await import('@/components/settings/xs-theme-picker');
const { __resetThemeRuntimeForTests } = await import('@/components/ui/theme/theme-runtime');
const colorMode = await import('@/lib/xploresuite/color-mode');
const { useThemeStore } = await import('../theme-store');

const shardOfTheme = shardKey(shardOf('xsTheme'));
const html = () => document.documentElement;

function remoteTheme(value: string | null, at: number) {
  entries[shardOfTheme] = { ...(entries[shardOfTheme] as object), xsTheme: value === null ? { at } : { v: value, at } };
}

function org(body: unknown, status = 200) {
  fetchMock.mockResolvedValue(new Response(body === undefined ? null : JSON.stringify(body), { status }));
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
  vi.setSystemTime(new Date('2026-12-03T10:00:00Z'));
  localStorage.clear();
  entries = {};
  supportsPrivate = true;
  client.getBulwarkMetadata.mockClear();
  client.updateBulwarkMetadata.mockClear();
  globalThis.fetch = fetchMock as unknown as typeof fetch;
  org(undefined, 404);
  __resetThemeRuntimeForTests();
  colorMode.__resetColorModeForTests();
  m.resetXsThemeStoreForTests();
  html().removeAttribute('data-xs-theme');
  useThemeStore.setState({ theme: 'system', themeChosen: false });
});

afterEach(() => {
  vi.useRealTimers();
});

async function start() {
  colorMode.startColorMode();
  m.startXsThemeSync();
  await act(async () => {
    await vi.runOnlyPendingTimersAsync();
  });
}

describe('choosing a theme', () => {
  it('applies at once and persists for the pre-paint script', async () => {
    await start();
    act(() => {
      expect(m.useXsThemeStore.getState().chooseTheme('crisp-grid')).toBe(true);
    });
    expect(html().getAttribute('data-xs-theme')).toBe('crisp-grid');
    expect(html().getAttribute('data-xs-bar')).toBe('inverse');
    expect(localStorage.getItem('xs-style')).toBe('crisp-grid');
    const held = JSON.parse(localStorage.getItem(m.XS_THEME_SYNC_KEY)!);
    expect(held.xsTheme).toMatchObject({ value: 'crisp-grid', chosen: true });
  });

  it('sends the pick to the account 2 s later', async () => {
    await start();
    act(() => void m.useXsThemeStore.getState().chooseTheme('paper-ink'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    const member = (entries[shardOfTheme] as Record<string, { v?: string; at: number }>).xsTheme;
    expect(member.v).toBe('paper-ink');
    expect(member.at).toBe(Date.parse('2026-12-03T10:00:00Z'));
  });

  it('takes a newer pick from another device and shows it', async () => {
    remoteTheme('bold-navy', Date.parse('2026-12-03T09:00:00Z'));
    await start();
    expect(m.useXsThemeStore.getState().userThemeId).toBe('bold-navy');
    expect(html().getAttribute('data-xs-theme')).toBe('bold-navy');
    expect(client.updateBulwarkMetadata).not.toHaveBeenCalled();
  });

  it('keeps the newer local pick over an older one in the account', async () => {
    localStorage.setItem(m.XS_THEME_SYNC_KEY, JSON.stringify({ xsTheme: { value: 'paper-ink', at: Date.parse('2026-12-03T09:30:00Z'), chosen: true } }));
    remoteTheme('bold-navy', Date.parse('2026-12-03T09:00:00Z'));
    await start();
    expect(html().getAttribute('data-xs-theme')).toBe('paper-ink');
    expect((entries[shardOfTheme] as Record<string, { v?: string }>).xsTheme.v).toBe('paper-ink');
  });

  it('stays local on a server without private metadata', async () => {
    supportsPrivate = false;
    await start();
    act(() => void m.useXsThemeStore.getState().chooseTheme('friendly-rounded'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect(m.useXsThemeStore.getState().syncStatus).toBe('unsupported');
    expect(client.updateBulwarkMetadata).not.toHaveBeenCalled();
    expect(html().getAttribute('data-xs-theme')).toBe('friendly-rounded');
  });

  it('retries later when the account cannot be reached', async () => {
    client.getBulwarkMetadata.mockRejectedValueOnce(new Error('offline'));
    await start();
    expect(m.useXsThemeStore.getState().syncStatus).toBe('unreachable');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10 * 60_000 + 10);
    });
    expect(m.useXsThemeStore.getState().syncStatus).toBe('synced');
  });

  it('syncs the light/dark mode', async () => {
    await start();
    act(() => void colorMode.chooseColorMode('dark'));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect((entries[shardKey(shardOf('theme'))] as Record<string, { v?: string }>).theme.v).toBe('dark');
  });
});

// The reported bug: light picked, the app went back to dark. The account held "dark" from
// earlier; the bar's "follow system" was not counted as a pick, so the next round took the
// account's older "dark" again.
describe('the light/dark mode and the account', () => {
  const T = Date.parse('2026-12-03T09:00:00Z');
  const modeShard = () => shardKey(shardOf('theme'));
  function remoteMode(value: string | null, at: number) {
    entries[modeShard()] = { ...(entries[modeShard()] as object), theme: value === null ? { at } : { v: value, at } };
  }
  const remoteModeMember = () => (entries[modeShard()] as Record<string, { v?: string; at: number }>).theme;
  const settle = () => act(async () => {
    await vi.advanceTimersByTimeAsync(2100);
  });

  it('a browser that never picked takes the account\'s mode', async () => {
    remoteMode('dark', T);
    await start();
    expect(colorMode.readColorMode()).toMatchObject({ pref: 'dark', at: T, chosen: true });
    expect(localStorage.getItem('xs-theme')).toBe('dark');
    expect(html().classList.contains('dark')).toBe(true);
    expect(client.updateBulwarkMetadata).not.toHaveBeenCalled();
  });

  it.each(['light', 'system'] as const)('a pick of %s made after the account\'s copy stays, and goes to the account', async (pick) => {
    remoteMode('dark', T);
    await start();
    act(() => void colorMode.chooseColorMode(pick));
    await settle();
    expect(remoteModeMember()).toEqual({ v: pick, at: Date.parse('2026-12-03T10:00:00Z') });
    // Later rounds (new mail, the page shown again) keep it.
    await act(async () => {
      await m.runXsThemeRoundForTests();
    });
    expect(colorMode.readColorMode().pref).toBe(pick);
    expect(localStorage.getItem('xs-theme')).toBe(pick);
    expect(html().classList.contains('dark')).toBe(false);
  });

  it('the shared bar\'s toggle (which does not stamp) counts as a pick, "follow system" included', async () => {
    remoteMode('dark', T);
    await start();
    // xs-shell.js: writes 'xs-theme' and fires its event, nothing else.
    act(() => {
      localStorage.setItem('xs-theme', 'system');
      window.dispatchEvent(new CustomEvent('xs-themechange', { detail: { preference: 'system', source: 'shell' } }));
    });
    expect(colorMode.readColorMode()).toMatchObject({ pref: 'system', chosen: true });
    await settle();
    expect(remoteModeMember().v).toBe('system');
    await act(async () => {
      await m.runXsThemeRoundForTests();
    });
    expect(localStorage.getItem('xs-theme')).toBe('system');
  });

  it('an older copy in the account never replaces a newer pick here', async () => {
    localStorage.setItem('xs-theme', 'light');
    localStorage.setItem('xs-theme-stamp', JSON.stringify({ v: 'light', at: T + 60_000, chosen: true }));
    remoteMode('dark', T);
    await start();
    expect(localStorage.getItem('xs-theme')).toBe('light');
    expect(remoteModeMember()).toEqual({ v: 'light', at: T + 60_000 });
  });

  it('a newer pick on another device wins over an older one here', async () => {
    localStorage.setItem('xs-theme', 'light');
    localStorage.setItem('xs-theme-stamp', JSON.stringify({ v: 'light', at: T, chosen: true }));
    remoteMode('dark', T + 60_000);
    await start();
    expect(colorMode.readColorMode()).toMatchObject({ pref: 'dark', at: T + 60_000 });
    expect(html().classList.contains('dark')).toBe(true);
  });

  it('another device putting it back to the default ("system", nobody\'s pick) applies here', async () => {
    localStorage.setItem('xs-theme', 'dark');
    localStorage.setItem('xs-theme-stamp', JSON.stringify({ v: 'dark', at: T, chosen: true }));
    remoteMode(null, T + 60_000);
    await start();
    expect(colorMode.readColorMode()).toMatchObject({ pref: 'system', at: T + 60_000, chosen: false });
  });

  it('the reported browser: five copies of "dark" become one, and a pick of light wins from then on', async () => {
    // localStorage as found in the report (fresh browser, signed in as a user the e2e runs set to dark).
    localStorage.setItem('theme-storage', JSON.stringify({ state: { theme: 'dark', themeChosen: true, activeThemeId: null, themeChoiceMade: false, installedThemes: [] }, version: 2 }));
    localStorage.setItem('xs-theme', 'dark');
    localStorage.setItem('theme-applied', 'dark');
    localStorage.setItem(m.XS_THEME_SYNC_KEY, JSON.stringify({ theme: { value: 'dark', at: T, chosen: true }, xsTheme: { value: null, at: 1, chosen: false } }));
    localStorage.setItem('settings-sync-stamps', JSON.stringify({ stamps: { theme: T + 5, themeChosen: T + 5, fontSize: 7 }, dirty: { theme: T + 5, themeChosen: T + 5 } }));
    remoteMode('dark', T);
    await start();
    expect(colorMode.readColorMode()).toMatchObject({ pref: 'dark', at: T + 5, chosen: true });
    expect(localStorage.getItem('theme-applied')).toBeNull();
    expect(JSON.parse(localStorage.getItem(m.XS_THEME_SYNC_KEY)!)).toEqual({ xsTheme: { value: null, at: 1, chosen: false } });
    expect(JSON.parse(localStorage.getItem('settings-sync-stamps')!)).toEqual({ stamps: { fontSize: 7 }, dirty: {} });

    act(() => void colorMode.chooseColorMode('light'));
    await settle();
    await act(async () => {
      await m.runXsThemeRoundForTests();
    });
    expect(localStorage.getItem('xs-theme')).toBe('light');
    expect(remoteModeMember().v).toBe('light');
    expect(JSON.parse(localStorage.getItem(m.XS_THEME_SYNC_KEY)!).theme).toBeUndefined();
  });

  it('a mode the organisation locks is not synced, and a later pick is stamped after the account\'s', async () => {
    remoteMode('dark', T + 10 * 3600_000); // ahead of this browser's clock
    const policy = (await import('../policy-store')).usePolicyStore;
    policy.setState({ getColorModePolicy: () => ({ mode: 'light', locked: true }) } as never);
    try {
      await start();
      expect(colorMode.readColorMode().seen).toBe(T + 10 * 3600_000);
    } finally {
      policy.setState({ getColorModePolicy: () => ({ mode: null, locked: false }) } as never);
    }
    act(() => void colorMode.chooseColorMode('light'));
    expect(colorMode.readColorMode().at).toBe(T + 10 * 3600_000 + 1);
  });
});

describe('the organisation appearance', () => {
  it('applies the organisation default to a user who never picked', async () => {
    org({ defaultTheme: 'bold-navy', lockTheme: false });
    await start();
    expect(m.useXsThemeStore.getState().themeId).toBe('bold-navy');
    expect(m.useXsThemeStore.getState().locked).toBe(false);
  });

  it('a lock wins over the user pick, the pick is kept for later, and nothing is synced for it', async () => {
    localStorage.setItem(m.XS_THEME_SYNC_KEY, JSON.stringify({ xsTheme: { value: 'paper-ink', at: 5, chosen: true } }));
    org({ defaultTheme: 'crisp-grid', lockTheme: true });
    await start();
    const s = m.useXsThemeStore.getState();
    expect(s.locked).toBe(true);
    expect(s.themeId).toBe('crisp-grid');
    expect(s.userThemeId).toBe('paper-ink');
    expect(s.chooseTheme('friendly-rounded')).toBe(false);
    expect(html().getAttribute('data-xs-theme')).toBe('crisp-grid');
    expect(entries[shardOfTheme]).toBeUndefined();
  });

  it('keeps the cached organisation answer when the server cannot be reached', async () => {
    localStorage.setItem('xs-org-appearance', JSON.stringify({ defaultTheme: 'paper-ink', lockTheme: true }));
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
    await start();
    expect(m.useXsThemeStore.getState().orgStatus).toBe('error');
    expect(m.useXsThemeStore.getState().themeId).toBe('paper-ink');
    expect(m.useXsThemeStore.getState().locked).toBe(true);
  });
});

describe('XsThemePicker', () => {
  it('lists the five themes as radios and picks one by click and by arrow key', async () => {
    await start();
    render(<XsThemePicker />);
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(5);
    expect(screen.getByRole('radiogroup', { name: 'picker_label' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: /Bold Navy/ }));
    expect(html().getAttribute('data-xs-theme')).toBe('bold-navy');
    expect(screen.getByRole('radio', { name: /Bold Navy/ })).toHaveAttribute('aria-checked', 'true');
    fireEvent.keyDown(screen.getByRole('radio', { name: /Bold Navy/ }), { key: 'ArrowRight' });
    expect(html().getAttribute('data-xs-theme')).toBe('paper-ink');
    expect(screen.getByRole('radio', { name: /Paper/ })).toHaveFocus();
  });

  it('explains the lock and does not change the theme', async () => {
    org({ defaultTheme: 'crisp-grid', lockTheme: true });
    await start();
    render(<XsThemePicker />);
    expect(screen.getByRole('note')).toHaveTextContent('locked_note');
    fireEvent.click(screen.getByRole('radio', { name: /Paper/ }));
    expect(html().getAttribute('data-xs-theme')).toBe('crisp-grid');
    expect(screen.getByRole('radio', { name: /Paper/ })).toHaveAttribute('aria-disabled', 'true');
  });
});
