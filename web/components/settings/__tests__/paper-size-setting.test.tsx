// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: Settings > Language & region > Paper size. A select of the settings rows (Auto names
// the size it resolves to), stored in the synced settings.
import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next-intl', () => ({
  useTranslations: (ns?: string) => (key: string) => (ns ? `${ns}.${key}` : key),
  useLocale: () => 'en',
}));

const { RegionSettings } = await import('../general-settings');
const { useSettingsStore } = await import('@/stores/settings-store');
const { useLocaleStore } = await import('@/stores/locale-store');

const P = 'xs_settings.region.paper_size';
const paperSelect = () => screen.getByRole('option', { name: `${P}.a4` }).closest('select') as HTMLSelectElement;

afterEach(() => {
  useSettingsStore.setState({ paperSize: 'auto' });
  useLocaleStore.setState({ locale: '' });
});

describe('the Paper size setting', () => {
  it('offers Auto (named after the size it resolves to), A4 and US Letter, and stores the choice', () => {
    useLocaleStore.setState({ locale: 'en-US' });
    render(<RegionSettings />);
    const select = paperSelect();
    expect([...select.options].map((o) => [o.value, o.text])).toEqual([
      ['auto', `${P}.auto (${P}.letter)`],
      ['a4', `${P}.a4`],
      ['letter', `${P}.letter`],
    ]);
    expect(select.value).toBe('auto');
    fireEvent.change(select, { target: { value: 'a4' } });
    expect(useSettingsStore.getState().paperSize).toBe('a4');
  });

  it("Auto names A4 for a language whose region uses A4", () => {
    useLocaleStore.setState({ locale: 'de-DE' });
    render(<RegionSettings />);
    expect(screen.getByRole('option', { name: `${P}.auto (${P}.a4)` })).toBeTruthy();
  });
});
