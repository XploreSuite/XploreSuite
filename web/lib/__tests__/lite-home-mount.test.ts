// SPDX-License-Identifier: AGPL-3.0-only
// XploreSuite: the app under a section mount (/admin, /account) of the Stalwart bundle.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const g = window as unknown as Record<string, unknown>;

async function load() {
  vi.resetModules();
  vi.stubEnv('NEXT_PUBLIC_BULWARK_LITE', '1');
  vi.stubEnv('NEXT_PUBLIC_LITE_TARGET', 'stalwart');
  vi.stubEnv('NEXT_PUBLIC_BASE_PATH', '');
  const lite = await import('@/lib/lite');
  const nav = await import('@/lib/browser-navigation');
  const oauth = await import('@/lib/auth/lite-oauth');
  return { lite, nav, oauth };
}

beforeEach(() => {
  delete g.__XPLORESUITE_LITE_MOUNT__;
  delete g.__XPLORESUITE_LITE_HOME__;
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete g.__XPLORESUITE_LITE_MOUNT__;
  delete g.__XPLORESUITE_LITE_HOME__;
});

describe('home mount', () => {
  it('names the section of a mount', async () => {
    const { lite } = await load();
    expect(lite.liteSectionOfMount('/admin')).toBe('admin');
    expect(lite.liteSectionOfMount('/account')).toBe('account');
    expect(lite.liteSectionOfMount('/webmail')).toBeNull();
    expect(lite.liteSectionOfMount('')).toBeNull();
    expect(lite.liteSectionOfMount(null)).toBeNull();
  });

  it('is the mount itself outside a section mount', async () => {
    const { lite, nav } = await load();
    g.__XPLORESUITE_LITE_MOUNT__ = '/webmail';
    g.__XPLORESUITE_LITE_HOME__ = '/webmail';
    expect(lite.getLiteHomeMount()).toBe('/webmail');
    expect(nav.getPathPrefix()).toBe('/webmail');
  });

  it('is the entry-named home under /admin, so links and sign-in go there', async () => {
    const { lite, nav, oauth } = await load();
    g.__XPLORESUITE_LITE_MOUNT__ = '/admin';
    g.__XPLORESUITE_LITE_HOME__ = '/webmail';
    expect(lite.getLiteMount()).toBe('/admin');
    expect(lite.getLiteHomeMount()).toBe('/webmail');
    expect(nav.getPathPrefix()).toBe('/webmail');
    expect(nav.withBasePath('/branding/x.svg')).toBe('/webmail/branding/x.svg');
    expect(oauth.getLiteOAuthRedirectUri()).toBe(`${window.location.origin}/webmail/oauth/callback`);
  });

  it('falls back to the mount when the home is missing or not usable', async () => {
    const { lite } = await load();
    g.__XPLORESUITE_LITE_MOUNT__ = '/account';
    expect(lite.getLiteHomeMount()).toBe('/account');
    g.__XPLORESUITE_LITE_HOME__ = '/a/b';
    expect(lite.getLiteHomeMount()).toBe('/account');
    g.__XPLORESUITE_LITE_HOME__ = '/admin';
    expect(lite.getLiteHomeMount()).toBe('/account');
  });
});
