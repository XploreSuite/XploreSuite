import React from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Settings reorg 2026-11-05: every setting where people look first. Troubleshooting
// is listed only with advanced settings on, the app lock is on Privacy & security,
// and old links to the sections that moved land on their new page. There is no
// desktop app: no page or section of one is left.

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useMessages: () => ({}),
  useLocale: () => 'en',
  useFormatter: () => ({ dateTime: String, relativeTime: String, number: String }),
}));
vi.mock('@/hooks/use-media-query', async (importOriginal) => ({
  atLeast: (await importOriginal<typeof import('@/hooks/use-media-query')>()).atLeast,
  useIsDesktop: () => true,
  useIsMobile: () => false,
  useMediaQuery: () => false,
  useDeviceDetection: () => ({ isMobile: false, isTablet: false, isDesktop: true }),
}));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Mail', stalwartFeaturesEnabled: true, settingsSyncEnabled: true }) }));
vi.mock('@/components/layout/navigation-rail', () => ({ NavigationRail: () => null }));
vi.mock('@/components/layout/sidebar-apps-modal', () => ({ SidebarAppsModal: () => null }));
vi.mock('@/components/plugins/app-top-banner-slot', () => ({ AppTopBannerSlot: () => null }));
vi.mock('@/components/tour/tour-provider', () => ({
  useTour: () => ({ startTour: vi.fn(), resetTourCompletion: vi.fn() }),
}));
// The pages themselves are tested below; in the app only the nav and which page opens count.
vi.mock('@/components/settings/about-data-settings', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../about-data-settings')>()),
  AboutSettings: () => <div data-testid="page-about" />,
  AboutDataSettings: () => <div data-testid="page-backup" />,
}));

const { SettingsApp } = await import('../settings-app');
const { GeneralSettings } = await import('../general-settings');
const { PrivacySettings } = await import('../privacy-settings');
const aboutModule = await vi.importActual<typeof import('../about-data-settings')>('../about-data-settings');
const { AdvancedSettingsProvider } = await import('../settings-section');
const { useAuthStore } = await import('@/stores/auth-store');
const { usePluginStore } = await import('@/stores/plugin-store');
const { useThemeStore } = await import('@/stores/theme-store');
const { useSettingsStore } = await import('@/stores/settings-store');
const { SETTINGS_NAV } = await import('@/lib/settings-routes');
const { SETTINGS_TAB_IDS } = await import('@/lib/settings-tabs');
const { usePolicyStore } = await import('@/stores/policy-store');

/** A client that supports everything it is asked about. */
const fullClient = new Proxy({}, {
  get: (_t, prop) => {
    if (prop === 'then') return undefined;
    if (prop === 'getAccountId') return () => 'acc';
    if (typeof prop === 'string' && prop.startsWith('supports')) return () => true;
    if (prop === 'getShareTargets') return () => Promise.resolve([]);
    return () => null;
  },
});

async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

const navTabs = () => [...document.querySelectorAll('[data-testid^="settings-tab-"]')]
  .map((el) => el.getAttribute('data-testid')!.slice('settings-tab-'.length));
const openTab = () => document.querySelector('[data-testid^="settings-tab-"][aria-current="page"]')
  ?.getAttribute('data-testid')?.slice('settings-tab-'.length) ?? null;

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected network request')));
  localStorage.clear();
  localStorage.setItem('settings-active-tab', 'appearance');
  usePluginStore.setState({ initializePlugins: vi.fn().mockResolvedValue(undefined) });
  useThemeStore.setState({ syncServerThemes: vi.fn().mockResolvedValue(undefined) } as never);
  useAuthStore.setState({ isAuthenticated: true, isLoading: false, client: fullClient as never, checkAuth: vi.fn(async () => {}) } as never);
  useSettingsStore.setState({ showAdvancedSettings: false });
  usePolicyStore.setState({ isSettingLocked: () => false, isSettingHidden: () => false } as never);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('About', () => {
  it('is called "About"', () => {
    render(<SettingsApp linkSegments={[]} />);
    expect(screen.getByTestId('settings-tab-about').textContent).toBe('uxs_structure.tabs.about');
  });
});

describe('Troubleshooting', () => {
  it('has the reset, only with advanced settings on', async () => {
    useSettingsStore.setState({ showAdvancedSettings: true });
    const page = () => (
      <AdvancedSettingsProvider>
        <aboutModule.TroubleshootingSettings />
      </AdvancedSettingsProvider>
    );
    render(page());
    await settle();
    expect(screen.getByText('settings.advanced.reset_settings.label')).toBeTruthy();
    cleanup();

    useSettingsStore.setState({ showAdvancedSettings: false });
    render(page());
    await settle();
    expect(screen.queryByText('settings.advanced.reset_settings.label')).toBeNull();
  });

  it('is in the list only with advanced settings on', () => {
    render(<SettingsApp linkSegments={[]} />);
    expect(navTabs()).not.toContain('troubleshooting');
    cleanup();
    useSettingsStore.setState({ showAdvancedSettings: true });
    render(<SettingsApp linkSegments={[]} />);
    expect(navTabs()).toContain('troubleshooting');
  });
});

describe('Privacy & security', () => {
  it('has the app lock; General has not', async () => {
    render(<PrivacySettings />);
    await settle();
    expect(document.querySelector('[data-settings-section="app-lock"]')).not.toBeNull();
    cleanup();
    render(<GeneralSettings />);
    await settle();
    expect(document.querySelector('[data-settings-section="app-lock"]')).toBeNull();
  });
});

describe('no desktop app', () => {
  it('lists no Desktop app or Files on this computer page, with advanced settings on too', () => {
    useSettingsStore.setState({ showAdvancedSettings: true });
    render(<SettingsApp linkSegments={[]} />);
    expect(navTabs()).not.toContain('desktop');
    expect(navTabs()).not.toContain('files_sync');
    const listed: string[] = SETTINGS_NAV.flatMap((group) => [...group.entries]);
    expect(listed).not.toContain('desktop');
    expect(listed).not.toContain('files_sync');
    expect(SETTINGS_TAB_IDS as readonly string[]).not.toContain('desktop');
    expect(SETTINGS_TAB_IDS as readonly string[]).not.toContain('files_sync');
  });

  it('draws no desktop section on the pages that had one', async () => {
    useSettingsStore.setState({ showAdvancedSettings: true });
    for (const page of [<GeneralSettings key="g" />, <PrivacySettings key="p" />, <aboutModule.TroubleshootingSettings key="t" />]) {
      render(<AdvancedSettingsProvider>{page}</AdvancedSettingsProvider>);
      await settle();
      expect(document.querySelector('[data-testid^="desktop-"], [data-settings-section^="desktop"]')).toBeNull();
      expect(document.body.textContent).not.toMatch(/desktopOs\.|desktop_updates\.|desktopTelemetry\.|desktopKeystore\.|desktopDevTools\.toggle/);
      cleanup();
    }
  });
});

describe('old links', () => {
  it.each([
    [['general', 'app-lock'], 'privacy'],
    [['backup', 'debug'], 'troubleshooting'],
    [['backup', 'fix'], 'troubleshooting'],
    [['debug'], 'troubleshooting'],
  ])('/settings/%s opens %s', (segments, tab) => {
    render(<SettingsApp linkSegments={segments} />);
    expect(openTab()).toBe(tab);
  });

  it('a link to General itself stays on General', () => {
    render(<SettingsApp linkSegments={['general']} />);
    expect(openTab()).toBe('general');
  });
});
