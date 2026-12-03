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
  m.resetXsThemeStoreForTests();
  html().removeAttribute('data-xs-theme');
  useThemeStore.setState({ theme: 'system', themeChosen: false });
});

afterEach(() => {
  vi.useRealTimers();
});

async function start() {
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

  it('syncs the light/dark mode while the general settings sync is off', async () => {
    await start();
    act(() => useThemeStore.getState().setTheme('dark', { chosen: true }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2100);
    });
    expect((entries[shardKey(shardOf('theme'))] as Record<string, { v?: string }>).theme.v).toBe('dark');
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
