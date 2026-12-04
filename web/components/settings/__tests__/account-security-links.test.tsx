// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: Settings > Security in the shipped (static) build opens Stalwart's own account
// screens for each credential: password and two-step sign-in, app passwords, API keys, passkeys
// and the apps signed in to the account. The page is called "Security" in the nav.
import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));

const { AccountSecurityLinks, accountConsolePath } = await import('../account-security-links');
const { settingsTabLabelKey } = await import('@/lib/settings-search');

describe('Security through the account screens', () => {
  it('links every credential to its account screen', () => {
    render(<AccountSecurityLinks />);
    const href = (id: string) => screen.getByTestId(id).getAttribute('href') ?? '';
    expect(href('settings-security-password')).toMatch(/\/account\/Account\/x:AccountPassword$/);
    expect(href('settings-security-totp')).toMatch(/\/account\/Account\/x:AccountPassword$/);
    expect(href('settings-security-app-passwords')).toMatch(/\/account\/Account\/x:AppPassword$/);
    expect(href('settings-security-api-keys')).toMatch(/\/account\/Account\/x:ApiKey$/);
    expect(href('settings-security-passkeys')).toMatch(/\/account\/Account\/x:Passkey$/);
    expect(href('settings-security-sessions')).toMatch(/\/account\/Account\/x:OAuthGrant$/);
    // Nothing on the page is a dead control.
    expect(document.querySelectorAll('button[disabled], a[aria-disabled="true"]')).toHaveLength(0);
  });

  it('builds the console account path', () => {
    expect(accountConsolePath('x:Passkey')).toBe('/account/Account/x:Passkey');
  });

  it('is called "Security" in the nav', () => {
    expect(settingsTabLabelKey('security')).toBe('settings.tabs.security');
  });
});
