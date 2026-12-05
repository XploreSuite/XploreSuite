import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { startWindowSync } from '@/lib/popout/window-sync';
import { useLocaleStore } from '@/stores/locale-store';
import { useSettingsStore } from '@/stores/settings-store';
import { useThemeStore } from '@/stores/theme-store';

/** What another window of this browser writing the store looks like here. */
function writeFromAnotherWindow(key: string, state: Record<string, unknown>) {
  const current = JSON.parse(localStorage.getItem(key) ?? '{"state":{},"version":0}');
  const value = JSON.stringify({ ...current, state: { ...current.state, ...state } });
  localStorage.setItem(key, value);
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: value }));
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('state across windows', () => {
  let stop: () => void = () => {};

  beforeEach(() => {
    useThemeStore.setState({ theme: 'light' });
    useLocaleStore.setState({ locale: 'en' });
  });

  afterEach(() => {
    stop();
    stop = () => {};
    window.history.replaceState(null, '', '/');
    localStorage.clear();
    document.documentElement.classList.remove('dark', 'light');
  });

  function asPopout() {
    window.history.replaceState(null, '', '/en/popout/compose');
    stop = startWindowSync();
  }

  it('follows a light/dark change without a reload, down to the page', async () => {
    asPopout();
    useThemeStore.getState().initializeTheme();
    // Another window picks dark: the one preference and its stamp (lib/xploresuite/color-mode).
    const stamp = JSON.stringify({ v: 'dark', at: Date.now(), chosen: true });
    localStorage.setItem('xs-theme', 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: 'xs-theme', newValue: 'dark' }));
    localStorage.setItem('xs-theme-stamp', stamp);
    window.dispatchEvent(new StorageEvent('storage', { key: 'xs-theme-stamp', newValue: stamp }));
    await settle();
    expect(useThemeStore.getState().theme).toBe('dark');
    expect(useThemeStore.getState().resolvedTheme).toBe('dark');
    expect(document.documentElement.classList.contains('dark')).toBe(true);
    expect(JSON.parse(localStorage.getItem('xs-theme-stamp')!)).toMatchObject({ v: 'dark', chosen: true });
  });

  it('follows a theme pack change too, which rehydrating alone does not put on the page', async () => {
    asPopout();
    const pack = useThemeStore.getState().installedThemes.find((theme) => theme.css);
    expect(pack).toBeTruthy();
    writeFromAnotherWindow('theme-storage', { theme: 'light', activeThemeId: pack!.id });
    await settle();
    expect(document.querySelector('style[id*="theme"]')?.textContent).toContain(pack!.css);
  });

  it('follows a language change without a reload', async () => {
    asPopout();
    writeFromAnotherWindow('locale-storage', { locale: 'de' });
    await settle();
    expect(useLocaleStore.getState().locale).toBe('de');
  });

  it('follows a settings change without a reload', async () => {
    asPopout();
    const before = useSettingsStore.getState().plainTextMode;
    writeFromAnotherWindow('settings-storage', { plainTextMode: !before });
    await settle();
    expect(useSettingsStore.getState().plainTextMode).toBe(!before);
  });

  it('leaves a browser tab as it was', async () => {
    stop = startWindowSync();
    writeFromAnotherWindow('locale-storage', { locale: 'fr' });
    await settle();
    expect(useLocaleStore.getState().locale).toBe('en');
  });
});
