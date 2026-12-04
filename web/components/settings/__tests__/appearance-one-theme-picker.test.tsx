// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: Settings > Appearance has one theme picker (the library ThemePicker with the suite's
// five themes). Upstream's own Themes grid (ThemesSettings) is not drawn there, even with its
// feature gate (themesEnabled) on, and the search index has no row for it.
import React from 'react';
import { render } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
}));
vi.mock('@/components/tour/tour-provider', () => ({
  useTour: () => ({ startTour: vi.fn(), resetTourCompletion: vi.fn() }),
}));
vi.mock('../message-list-order-settings', () => ({ MessageListOrderSettings: () => null }));

const { AppearanceSettings } = await import('../appearance-settings');
const { usePolicyStore } = await import('@/stores/policy-store');
const { DEFAULT_POLICY } = await import('@/lib/admin/types');
const { tabSearchEntries } = await import('@/lib/settings-search');

beforeEach(() => {
  usePolicyStore.setState({ policy: { ...DEFAULT_POLICY, features: { ...DEFAULT_POLICY.features, themesEnabled: true } } });
});

describe('Appearance: one theme picker', () => {
  it('draws the suite theme picker and not upstream\'s Themes grid, with themesEnabled on', () => {
    expect(usePolicyStore.getState().isFeatureEnabled('themesEnabled')).toBe(true);
    const { getByTestId, queryByText, queryByTestId } = render(<AppearanceSettings />);
    const picker = getByTestId('xs-theme-picker');
    expect(picker.querySelectorAll('[role="radio"]')).toHaveLength(5);
    expect(queryByText('settings.themes.title')).toBeNull();
    expect(queryByTestId('themes-show-all')).toBeNull();
    expect(document.querySelectorAll('[role="radiogroup"]')).toHaveLength(1);
  });

  it('has no search row for upstream\'s Themes grid on the page', () => {
    expect(tabSearchEntries.appearance.map((e) => e.label)).not.toContain('settings.themes.title');
  });
});

describe('Appearance: the page is named once', () => {
  it('names its first section "Theme", not "Appearance" again under the page heading', () => {
    const { container } = render(<AppearanceSettings />);
    const first = container.querySelector('[data-settings-section]')!;
    expect(first.getAttribute('data-settings-section')).toBe('theme');
    expect(first.querySelector('h3')?.textContent).toBe('xs_settings.appearance.theme_title');
    expect([...container.querySelectorAll('h3')].map((h) => h.textContent)).not.toContain('settings.appearance.title');
  });
});
