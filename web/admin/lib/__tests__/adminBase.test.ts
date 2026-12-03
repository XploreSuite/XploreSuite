// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { adminConsoleHref, resolveAdminBase, sectionLabelFor } from '@admin/lib/adminBase';
import { decideSetup } from '@admin/lib/setupRoute';

describe('resolveAdminBase', () => {
  it('uses the route segment under the home mount', () => {
    expect(resolveAdminBase('/webmail/en/admin/Management/x', { mount: '/webmail', prefix: '/webmail', locale: 'en', mode: 'admin' })).toBe('/webmail/en/admin');
    expect(resolveAdminBase('/webmail/de/account/', { mount: '/webmail', prefix: '/webmail', locale: 'de', mode: 'account' })).toBe('/webmail/de/account');
    expect(resolveAdminBase('/webmail/en/setup', { mount: '/webmail', prefix: '/webmail', locale: 'en', mode: 'setup' })).toBe('/webmail/en/setup');
  });

  it('uses the clean URLs of a section mount', () => {
    expect(resolveAdminBase('/admin/en/Management/principals', { mount: '/admin', prefix: '/webmail', locale: 'en', mode: 'admin' })).toBe('/admin/en');
    expect(resolveAdminBase('/account/fr/', { mount: '/account', prefix: '/webmail', locale: 'fr', mode: 'account' })).toBe('/account/fr');
    expect(resolveAdminBase('/admin/en/setup', { mount: '/admin', prefix: '/webmail', locale: 'en', mode: 'setup' })).toBe('/admin/en/setup');
  });

  it('works without any mount (static hosts, dev server)', () => {
    expect(resolveAdminBase('/en/admin/Settings', { mount: null, prefix: '', locale: 'en', mode: 'admin' })).toBe('/en/admin');
    expect(resolveAdminBase('/proxy/en/admin', { mount: null, prefix: '/proxy', locale: 'en', mode: 'admin' })).toBe('/proxy/en/admin');
  });

  it('falls back to prefix/locale/mode when the address does not show the route', () => {
    expect(resolveAdminBase('/somewhere/else', { mount: null, prefix: '/webmail', locale: 'en', mode: 'admin' })).toBe('/webmail/en/admin');
    expect(resolveAdminBase('/', { mount: null, prefix: '/', locale: 'en', mode: 'account' })).toBe('/en/account');
  });

  it('knows where the console starts and what the bar calls it', () => {
    expect(adminConsoleHref({ mount: '/admin', prefix: '/webmail', locale: 'en' })).toBe('/admin/en/');
    expect(adminConsoleHref({ mount: '/webmail', prefix: '/webmail', locale: 'de' })).toBe('/webmail/de/admin/');
    expect(adminConsoleHref({ mount: null, prefix: '', locale: 'en' })).toBe('/en/admin/');
    expect(sectionLabelFor('admin')).toBe('Admin');
    expect(sectionLabelFor('account')).toBe('Account');
    expect(sectionLabelFor('setup')).toBe('Setup');
  });
});

describe('decideSetup', () => {
  it('waits for the schema', () => {
    expect(decideSetup({ schemaLoaded: false, canViewBootstrap: true, visibleLayoutCount: 0 })).toBe('loading');
  });
  it('shows the wizard on a server waiting to be set up', () => {
    expect(decideSetup({ schemaLoaded: true, canViewBootstrap: true, visibleLayoutCount: 0 })).toBe('wizard');
  });
  it('goes to the console once set up, or for an account that may not run setup', () => {
    expect(decideSetup({ schemaLoaded: true, canViewBootstrap: true, visibleLayoutCount: 3 })).toBe('console');
    expect(decideSetup({ schemaLoaded: true, canViewBootstrap: false, visibleLayoutCount: 0 })).toBe('console');
  });
});
