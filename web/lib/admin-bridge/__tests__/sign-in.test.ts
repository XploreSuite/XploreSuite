// SPDX-License-Identifier: AGPL-3.0-only
import { afterEach, describe, expect, it, vi } from 'vitest';
import { goToSavedTarget, isOtherMount, readMetaScopes, signInScope } from '@/lib/admin-bridge/sign-in';

describe('signInScope', () => {
  it('adds the scopes the server requires, once each, after the own ones', () => {
    expect(signInScope('openid email profile offline_access', ['urn:stalwart:oauth:scope:full', 'openid'])).toBe(
      'openid email profile offline_access urn:stalwart:oauth:scope:full',
    );
  });
  it('accepts a space separated list and meta scopes', () => {
    expect(signInScope('openid', 'a  b', ['c', 'a'])).toBe('openid a b c');
  });
  it('ignores what is not a scope list', () => {
    expect(signInScope('openid email', undefined)).toBe('openid email');
    expect(signInScope('openid email', { x: 1 })).toBe('openid email');
    expect(signInScope('openid', [1, null, '', ' full '])).toBe('openid full');
  });
  it('keeps an empty scope empty when nothing is required', () => {
    expect(signInScope('', [])).toBe('');
    expect(signInScope('', ['full'])).toBe('full');
  });
});

describe('readMetaScopes', () => {
  afterEach(() => {
    document.head.innerHTML = '';
  });
  it('reads <meta name="oauth-scopes">', () => {
    document.head.innerHTML = '<meta name="oauth-scopes" content=" a b ">';
    expect(readMetaScopes()).toEqual(['a', 'b']);
  });
  it('is empty without the tag', () => {
    expect(readMetaScopes()).toEqual([]);
  });
});

describe('returning after sign-in', () => {
  it('tells other mounts apart', () => {
    expect(isOtherMount('/admin/en/principals', '/webmail')).toBe(true);
    expect(isOtherMount('/webmail/en/admin/x', '/webmail')).toBe(false);
    expect(isOtherMount('/webmail?x=1', '/webmail')).toBe(false);
    expect(isOtherMount('/webmailer/x', '/webmail')).toBe(true);
    expect(isOtherMount('/en/mail', null)).toBe(false);
    expect(isOtherMount('//evil.example/x', '/webmail')).toBe(false);
    expect(isOtherMount('https://evil.example/x', '/webmail')).toBe(false);
  });

  it('loads another mount as a page and uses the router otherwise', () => {
    const assign = vi.fn();
    const original = window.location;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...original, assign } });
    try {
      const router = vi.fn();
      goToSavedTarget('/admin/en/principals', router, '/webmail');
      expect(assign).toHaveBeenCalledWith('/admin/en/principals');
      expect(router).not.toHaveBeenCalled();
      goToSavedTarget('/webmail/en/calendar', router, '/webmail');
      expect(router).toHaveBeenCalledWith('/webmail/en/calendar');
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});
