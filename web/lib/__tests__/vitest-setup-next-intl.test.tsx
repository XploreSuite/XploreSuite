// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: vitest.setup.ts mocks next-intl for the whole suite. Pins both
// halves of that mock: the web app's components still get keys for text, and
// the admin console's i18n shim (@admin/i18n) works under the mock without
// vi.unmock('next-intl') (real English from its catalog, with or without
// AdminIntlBridge above), so console component tests need no setup of their own.
import { describe, expect, it } from 'vitest';
import { render, renderHook, screen } from '@testing-library/react';
import { useTranslations } from 'next-intl';
import { AdminIntlBridge, useTranslation } from '@admin/i18n';

function ConsoleText() {
  const { t } = useTranslation();
  return <span>{t('userMenu', 'fallback')}</span>;
}

describe('the next-intl mock of vitest.setup.ts', () => {
  it('gives the web app keys, as before', () => {
    const { result } = renderHook(() => useTranslations('login'));
    expect(result.current('sign_in')).toBe('sign_in');
  });

  it("lets the console's useTranslation render its English catalog", () => {
    render(<ConsoleText />);
    expect(screen.getByText('User menu')).toBeInTheDocument();
  });

  it('works under AdminIntlBridge too', () => {
    render(
      <AdminIntlBridge>
        <ConsoleText />
      </AdminIntlBridge>,
    );
    expect(screen.getByText('User menu')).toBeInTheDocument();
  });

  it("falls back to the call's default for a key the catalog lacks", () => {
    const { result } = renderHook(() => useTranslation());
    expect(result.current.t('xs.e2eNoSuchKey', 'Default text')).toBe('Default text');
  });
});
