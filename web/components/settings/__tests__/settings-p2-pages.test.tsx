import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { useAuthStore } from '@/stores/auth-store';
import { usePolicyStore } from '@/stores/policy-store';
import { useSettingsStore } from '@/stores/settings-store';

// Usability pass 2, 2026-11-04: Notifications, Privacy, Backup & reset and
// Troubleshooting in a browser (settings-p2-4, -9, -18). Labels are keys here
// (next-intl mock).

const config = vi.hoisted(() => ({ settingsSyncEnabled: true }));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Bulwark', settingsSyncEnabled: config.settingsSyncEnabled }) }));
vi.mock('@/components/mail-transfer/mail-backup-settings', () => ({ MailBackupSettings: () => null }));
vi.mock('../debug-settings', () => ({ DebugSettings: () => null }));
vi.mock('@/lib/web-push', () => ({
  WebPushUnsupportedError: class WebPushUnsupportedError extends Error {},
  isWebPushSupported: () => false,
  isWebPushEnabled: vi.fn(async () => false),
  enableWebPush: vi.fn(),
  enableWebPushForAccounts: vi.fn(),
  disableWebPush: vi.fn(),
  listPushDevices: vi.fn(async () => []),
  mailAccountsWithoutPush: vi.fn(() => []),
  revokePushDevice: vi.fn(),
  serverSupportsEmailPush: vi.fn(() => false),
}));

const { NotificationSettings } = await import('../notification-settings');
const { PrivacySettings } = await import('../privacy-settings');
const { TroubleshootingSettings } = await import('../about-data-settings');

async function settle() {
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
}

const realUserAgent = navigator.userAgent;
function setUserAgent(ua: string) {
  Object.defineProperty(navigator, 'userAgent', { value: ua, configurable: true });
}

beforeEach(() => {
  usePolicyStore.setState({
    ...usePolicyStore.getState(),
    policy: {},
    isSettingLocked: () => false,
    isSettingHidden: () => false,
    isFeatureEnabled: () => true,
  } as never);
  useAuthStore.setState({ client: null, username: null } as never);
  useSettingsStore.setState({ showAdvancedSettings: false, settingsSyncDisabled: false });
  config.settingsSyncEnabled = true;
});

afterEach(() => {
  cleanup();
  setUserAgent(realUserAgent);
});

describe('Notifications when the app is closed', () => {
  it('in a browser that can\'t: one sentence, without the iPhone hint off iOS', async () => {
    setUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Firefox/140.0');
    render(<NotificationSettings />);
    await settle();
    expect(screen.getByText('push_unsupported')).toBeTruthy();
    expect(screen.queryByText(/push\.ios_hint/)).toBeNull();
    expect(screen.queryByText(/status_unsupported/)).toBeNull();
  });

  it('on an iPhone: the home screen hint after it, as its own sentence', async () => {
    setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1');
    render(<NotificationSettings />);
    await settle();
    expect(screen.getByText('push_unsupported push.ios_hint')).toBeTruthy();
  });
});

describe('Privacy', () => {
  it('links to the push relay', async () => {
    render(<PrivacySettings />);
    await settle();
    expect(screen.getByText('push_title')).toBeTruthy();
  });
});

describe('Backup & reset', () => {
  // Reset moved to Troubleshooting in the settings reorg (2026-11-05).
  it('says what a reset keeps, and whether other devices change', async () => {
    render(<TroubleshootingSettings />);
    await settle();
    fireEvent.click(screen.getByText('reset_settings.button'));
    expect(screen.getByText('reset.message reset.sync_on')).toBeTruthy();
    cleanup();

    useSettingsStore.setState({ settingsSyncDisabled: true });
    render(<TroubleshootingSettings />);
    await settle();
    fireEvent.click(screen.getByText('reset_settings.button'));
    expect(screen.getByText('reset.message reset.sync_off')).toBeTruthy();
  });

  it('keeps the choice to sync settings through a reset', () => {
    useSettingsStore.setState({ settingsSyncDisabled: true, showAdvancedSettings: true });
    useSettingsStore.getState().resetToDefaults();
    expect(useSettingsStore.getState().settingsSyncDisabled).toBe(true);
    expect(useSettingsStore.getState().showAdvancedSettings).toBe(false);
  });
});
