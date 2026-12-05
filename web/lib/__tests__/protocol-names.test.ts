import { describe, expect, it } from 'vitest';
import {
  LEGACY_XS_JMAP_CAPABILITY,
  LEGACY_XS_SCOPE_PREFIX,
  XS_JMAP_CAPABILITY,
  XS_SCOPE_PREFIX,
  canonicalXsScope,
  hasXsJmapCapability,
  isXsJmapCapability,
  xsJmapCapabilityIn,
  xsJmapCapabilityOf,
  xsJmapUsing,
  xsJmapValueIn,
  xsScopeAlias,
} from '@/lib/protocol-names';
import { getManagementCapability } from '@/lib/stalwart/management-capability';
import { STALWART_SCOPE_FULL, stalwartScopesIn, withProviderDataScopes, withStalwartScopes } from '@/lib/oauth/scopes';
import { oauthSetupSuccessMessage } from '@/lib/admin/oauth-setup-message';

// The names a server from before the rename and upstream Stalwart use; accepted permanently on
// the web side (written out here: tests are not shipped).
const OLD_CAPABILITY = 'urn:stalwart:jmap';
const OLD_FULL = 'urn:stalwart:oauth:scope:full';
const NEW_FULL = 'urn:xploresuite:oauth:scope:full';

const client = (listed: string[]) => ({
  hasAccountCapability: (capability: string, _accountId?: string) => listed.includes(capability),
});

describe('server capability names', () => {
  it('spells the new and the old name', () => {
    expect(XS_JMAP_CAPABILITY).toBe('urn:xploresuite:jmap');
    expect(LEGACY_XS_JMAP_CAPABILITY).toBe(OLD_CAPABILITY);
    expect(XS_SCOPE_PREFIX).toBe('urn:xploresuite:oauth:scope:');
    expect(LEGACY_XS_SCOPE_PREFIX).toBe('urn:stalwart:oauth:scope:');
  });

  it.each([
    ['a renamed server', XS_JMAP_CAPABILITY],
    ['a server from before the rename', OLD_CAPABILITY],
  ])('finds the capability on %s', (_server, name) => {
    expect(isXsJmapCapability(name)).toBe(true);
    expect(xsJmapCapabilityIn({ 'urn:ietf:params:jmap:core': {}, [name]: {} })).toBe(name);
    expect(xsJmapValueIn({ [name]: 'acc-1' })).toBe('acc-1');
    expect(hasXsJmapCapability(client([name]))).toBe(true);
    expect(xsJmapCapabilityOf(client([name]))).toBe(name);
    expect(xsJmapUsing(xsJmapCapabilityOf(client([name])))).toEqual(['urn:ietf:params:jmap:core', name]);
    expect(getManagementCapability({ getAccountId: () => 'a', hasAccountCapability: client([name]).hasAccountCapability }))
      .toBe(name);
  });

  it('prefers the new name when a session lists both', () => {
    expect(xsJmapCapabilityIn({ [OLD_CAPABILITY]: {}, [XS_JMAP_CAPABILITY]: {} })).toBe(XS_JMAP_CAPABILITY);
    expect(xsJmapCapabilityOf(client([OLD_CAPABILITY, XS_JMAP_CAPABILITY]))).toBe(XS_JMAP_CAPABILITY);
  });

  it('finds nothing on another server', () => {
    expect(isXsJmapCapability('urn:ietf:params:jmap:mail')).toBe(false);
    expect(xsJmapCapabilityIn({ 'urn:ietf:params:jmap:mail': {} })).toBeNull();
    expect(xsJmapCapabilityIn(undefined)).toBeNull();
    expect(xsJmapValueIn(null)).toBeUndefined();
    expect(hasXsJmapCapability(client(['urn:inbuxa:jmap:registry']))).toBe(false);
    expect(hasXsJmapCapability({})).toBe(false);
  });

  it('asks for the new name when the server lists neither', () => {
    expect(xsJmapUsing()).toEqual(['urn:ietf:params:jmap:core', XS_JMAP_CAPABILITY]);
    expect(xsJmapUsing(null)).toEqual(['urn:ietf:params:jmap:core', XS_JMAP_CAPABILITY]);
  });
});

describe('server scope names', () => {
  it('maps each name to the other and the old one to the new', () => {
    expect(xsScopeAlias(NEW_FULL)).toBe(OLD_FULL);
    expect(xsScopeAlias(OLD_FULL)).toBe(NEW_FULL);
    expect(xsScopeAlias('urn:ietf:params:oauth:scope:mail')).toBeNull();
    expect(canonicalXsScope(OLD_FULL)).toBe(NEW_FULL);
    expect(canonicalXsScope(NEW_FULL)).toBe(NEW_FULL);
    expect(canonicalXsScope('openid')).toBe('openid');
  });

  it('asks for the new names by default', () => {
    expect(STALWART_SCOPE_FULL).toBe(NEW_FULL);
  });

  it('recognises either name in a configured list', () => {
    expect(stalwartScopesIn(`openid ${OLD_FULL} ${NEW_FULL}`)).toEqual([OLD_FULL, NEW_FULL]);
    expect(withStalwartScopes(`openid ${OLD_FULL}`, [NEW_FULL])).toBe(`openid ${NEW_FULL}`);
  });

  it('sends a configured scope under the name the provider lists', () => {
    const dataScopes = ['urn:ietf:params:oauth:scope:mail'];
    // old configuration, renamed server
    expect(withProviderDataScopes(`openid ${OLD_FULL}`, ['openid', NEW_FULL, ...dataScopes]))
      .toBe(`openid ${NEW_FULL} ${dataScopes[0]}`);
    // new configuration, server from before the rename
    expect(withProviderDataScopes(`openid ${NEW_FULL}`, ['openid', OLD_FULL, ...dataScopes]))
      .toBe(`openid ${OLD_FULL} ${dataScopes[0]}`);
    // a provider that lists neither gets neither
    expect(withProviderDataScopes(`openid ${NEW_FULL}`, ['openid', ...dataScopes]))
      .toBe(`openid ${dataScopes[0]}`);
  });

  it('tells full access from limited access under either name', () => {
    const base = { action: 'created', issuerUrl: 'https://mail.example.org', origin: 'https://webmail.example.org', redirectUriCount: 1 };
    for (const full of [NEW_FULL, OLD_FULL]) {
      expect(oauthSetupSuccessMessage({ ...base, stalwartScopes: [full] })).not.toContain('Only a Stalwart superuser');
    }
    expect(oauthSetupSuccessMessage({ ...base, stalwartScopes: [`${XS_SCOPE_PREFIX}security`] }))
      .toContain('Only a Stalwart superuser');
  });
});
