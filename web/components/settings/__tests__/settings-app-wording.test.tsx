import { act, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';
import en from '@/locales/en/common.json';
import { usePolicyStore } from '@/stores/policy-store';
import { DEFAULT_POLICY } from '@/lib/admin/types';
import { useAccountStore } from '@/stores/account-store';

// settings-p3-2 (usability pass 3, 2026-11-04): in a browser the Notifications page
// named "the tray". The pages are rendered in English here, as people read them.

vi.unmock('next-intl');
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Bulwark', settingsSyncEnabled: false }) }));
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
const { AccessibilitySettings } = await import('../accessibility-settings');
const { AppearanceSettings } = await import('../appearance-settings');
const { AdvancedSettingsProvider } = await import('../settings-section');

async function textOf(page: React.ReactNode): Promise<string> {
  const { container, unmount } = render(
    <NextIntlClientProvider locale="en" messages={en} onError={() => {}}>
      <AdvancedSettingsProvider>{page}</AdvancedSettingsProvider>
    </NextIntlClientProvider>,
  );
  await act(async () => { await new Promise((r) => setTimeout(r, 20)); });
  // Each text node on its own, so words of neighbouring elements don't run together
  // ("webmailLight" has no word boundary). Select options count: "Browser default" was one.
  const parts: string[] = [];
  const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) parts.push(node.textContent ?? '');
  const text = parts.join(' ');
  unmount();
  return text;
}

beforeEach(() => {
  usePolicyStore.setState({ policy: { ...DEFAULT_POLICY }, loaded: true });
  // "Count unread mail in all accounts" shows only with a second account.
  useAccountStore.setState({ accounts: [{ id: 'a' }, { id: 'b' }] as never });
});

afterEach(() => {
  useAccountStore.setState({ accounts: [] });
});

describe('the same pages in a browser', () => {
  it('Notifications names the tab, and no tray a browser does not have', async () => {
    const text = await textOf(<NotificationSettings />);
    expect(text).toContain(en.ux_p3_words.badge_all_browser);
    expect(text).not.toMatch(/\btray\b/i);
  });

  it('Accessibility keeps the browser\'s own words where they are true', async () => {
    const text = await textOf(<AccessibilitySettings />);
    expect(text).toContain(en.settings.accessibility.text_size.description);
    expect(text).toContain(en.settings.accessibility.read_aloud_voice.default);
  });

  it('Appearance names the product', async () => {
    expect(await textOf(<AppearanceSettings />)).toContain('Change how Bulwark looks.');
  });
});
