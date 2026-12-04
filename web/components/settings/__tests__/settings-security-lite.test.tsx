// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the shipped build (static, on Stalwart) lists Security fifth, after Notifications,
// and opens it through Stalwart's own account screens (it has no server passthrough).
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/lite', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/lite')>()),
  IS_LITE: true,
  IS_LITE_STALWART: true,
}));
vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useMessages: () => ({}),
  useLocale: () => 'en',
  useFormatter: () => ({ dateTime: String, relativeTime: String, number: String }),
}));
vi.mock('@/hooks/use-media-query', () => ({
  useIsDesktop: () => true,
  useIsMobile: () => false,
  useMediaQuery: () => false,
  useDeviceDetection: () => ({ isMobile: false, isTablet: false, isDesktop: true }),
}));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Mail', stalwartFeaturesEnabled: false }) }));
vi.mock('@/components/layout/navigation-rail', () => ({ NavigationRail: () => null }));
vi.mock('@/components/layout/sidebar-apps-modal', () => ({ SidebarAppsModal: () => null }));
vi.mock('@/components/plugins/app-top-banner-slot', () => ({ AppTopBannerSlot: () => null }));
vi.mock('@/components/settings/about-data-settings', () => ({
  AboutDataSettings: () => null,
  AboutFooter: () => <div data-testid="about-footer" />,
  AboutSettings: () => <div data-testid="about-footer" />,
}));
vi.mock('@/components/offline/offline-settings', () => ({
  OfflineSettings: () => (
    <div>
      <div data-settings-section="offline"><h3>Offline</h3></div>
      <div data-settings-section="outbox"><h3>Outbox</h3></div>
    </div>
  ),
}));
vi.mock('@/components/settings/privacy-settings', () => ({
  PrivacyLinkRow: () => null,
  PrivacySettings: () => (
    <div>
      <div data-settings-section="images"><h3>Images</h3></div>
      <div data-settings-section="receipts"><h3>Read receipts</h3></div>
    </div>
  ),
}));
vi.mock('@/components/settings/appearance-settings',() => ({ AppearanceSettings: () => <div>appearance pane</div> }));
vi.mock('@/components/settings/accessibility-settings', () => ({ AccessibilitySettings: () => <div>accessibility pane</div> }));
vi.mock('@/components/settings/organize-settings', () => ({
  OrganizeSettings: () => (
    <div>
      <div data-settings-section="folders"><h3>Folders</h3></div>
      <div data-settings-section="tags"><h3>Tags</h3></div>
    </div>
  ),
}));
vi.mock('@/components/settings/account-settings', () => ({
  AccountSettings: () => (
    <div>
      <div data-settings-section="profile"><h3>Profile</h3></div>
      <div data-settings-section="addresses"><h3>Email addresses</h3></div>
    </div>
  ),
}));

const { SettingsApp } = await import('../settings-app');
const { useAuthStore } = await import('@/stores/auth-store');
const { usePluginStore } = await import('@/stores/plugin-store');
const { useThemeStore } = await import('@/stores/theme-store');
const { useSettingsStore } = await import('@/stores/settings-store');


beforeEach(() => {
  Element.prototype.scrollIntoView = function () {};
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('Unexpected network request')));
  try { localStorage.setItem('settings-active-tab', 'appearance'); } catch { /* ignore */ }
  const client = new Proxy({}, {
    get: (_t, prop) => (prop === 'then' ? undefined : (prop === 'getAccountId' ? () => 'acc' : () => null)),
  });
  useAuthStore.setState({ isAuthenticated: true, isLoading: false, client: client as never });
  usePluginStore.setState({ initializePlugins: vi.fn().mockResolvedValue(undefined) });
  useThemeStore.setState({ syncServerThemes: vi.fn().mockResolvedValue(undefined) } as never);
  act(() => { useSettingsStore.setState({ showAdvancedSettings: false }); });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Security in the shipped build', () => {
  it('is listed after Notifications and opens the account screens', () => {
    render(<SettingsApp linkSegments={['security']} />);
    const ids = Array.from(document.querySelectorAll('[data-testid^="settings-tab-"]')).map((el) => el.getAttribute('data-testid'));
    expect(ids.slice(0, 5)).toEqual([
      'settings-tab-account', 'settings-tab-appearance', 'settings-tab-general', 'settings-tab-notifications', 'settings-tab-security',
    ]);
    // The static build reads the page from the address, not the prop: open it from the nav.
    act(() => { fireEvent.click(screen.getByTestId('settings-tab-security')); });
    expect(screen.getByTestId('settings-tab-security')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByTestId('settings-tab-security').textContent).toContain('settings.tabs.security');
    expect(screen.getByTestId('settings-security-password').getAttribute('href')).toMatch(/\/account\/Account\/x:AccountPassword$/);
  });
});
