import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createTranslator, NextIntlClientProvider } from 'next-intl';
import en from '@/locales/en/common.json';

// item 7 took away the desktop app's `keystore` plugin permission. A plugin that
// requires it is refused with that reason, said plainly and translated, instead
// of a generic "not a plugin that can be installed".

vi.unmock('next-intl');
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ demoMode: false }) }));

import { PluginsSettings } from '../plugins-settings';
import { usePluginStore } from '@/stores/plugin-store';
import { usePolicyStore } from '@/stores/policy-store';

describe('installing a plugin that requires a permission no longer offered', () => {
  it('says which permission is no longer supported', async () => {
    usePolicyStore.setState({ loaded: true, isFeatureEnabled: () => true, isPluginForceEnabled: () => false } as never);
    const installPlugin = vi.fn(async () => ({
      success: false, reason: 'removed-permission' as const, permission: 'keystore', error: "permission 'keystore' is no longer supported",
    }));
    usePluginStore.setState({ plugins: [], initialized: true, initializePlugins: vi.fn(), installPlugin } as never);
    render(
      <NextIntlClientProvider locale="en" messages={en}>
        <PluginsSettings />
      </NextIntlClientProvider>,
    );

    fireEvent.change(screen.getByLabelText('Install plugin'), { target: { files: [new File(['x'], 'p.zip')] } });

    expect(await screen.findByRole('alert')).toHaveTextContent("This plugin can't be installed: permission 'keystore' is no longer supported.");
    expect(installPlugin).toHaveBeenCalledTimes(1);
  });

  it('is translated in every language, with the permission named', () => {
    const dir = join(process.cwd(), 'locales');
    for (const locale of readdirSync(dir)) {
      const messages = JSON.parse(readFileSync(join(dir, locale, 'common.json'), 'utf8'));
      const errors: unknown[] = [];
      const t = createTranslator({ locale, messages, namespace: 'plugins.settings', onError: (e) => errors.push(e) });
      const text = t('install_permission_removed' as never, { permission: 'keystore' } as never);
      expect(errors, locale).toEqual([]);
      expect(text, locale).toContain("'keystore'");
    }
  });
});
