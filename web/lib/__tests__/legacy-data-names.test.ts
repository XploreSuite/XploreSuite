import { describe, expect, it } from 'vitest';
import {
  HEADER_PREFIX, LEGACY_BOOKING_UID_DOMAIN, LEGACY_BOOKING_UID_PREFIX, LEGACY_HEADER_PREFIX, LEGACY_KEYWORDS_CAPABILITY,
  LEGACY_KEYWORD_PREFIX, LEGACY_METADATA_NAMESPACE, LEGACY_OOO_KEYWORD, LEGACY_OOO_UID_PREFIX, LEGACY_PLUGIN_UID_SUFFIX,
  legacyHeaderName, ownHeader,
} from '../legacy-data-names';

// The names written into server data before the rename, spelled backwards in
// the module so the bundle doesn't carry them: they must come out exactly as
// the data on servers has them.

describe('the old names of server data', () => {
  it('turn round into what servers hold', () => {
    expect(LEGACY_METADATA_NAMESPACE).toBe('org.bulwarkmail');
    expect(LEGACY_KEYWORDS_CAPABILITY).toBe('https://bulwarkmail.com/ns/jmap/keywords');
    expect(LEGACY_KEYWORD_PREFIX).toBe('$bulwark-');
    expect(LEGACY_OOO_UID_PREFIX).toBe('bulwark-ooo-');
    expect(LEGACY_OOO_KEYWORD).toBe('bulwark-out-of-office');
    expect(LEGACY_BOOKING_UID_PREFIX).toBe('bulwark-sm-');
    expect(LEGACY_BOOKING_UID_DOMAIN).toBe('structured.bulwark');
    expect(LEGACY_PLUGIN_UID_SUFFIX).toBe('.plugin.bulwark');
    expect(LEGACY_HEADER_PREFIX).toBe('X-Bulwark-');
    expect(HEADER_PREFIX).toBe('X-XploreSuite-');
  });

  it('give a header its old name in the same letter case', () => {
    expect(legacyHeaderName('X-XploreSuite-Label')).toBe('X-Bulwark-Label');
    expect(legacyHeaderName('x-xploresuite-reload-probe')).toBe('x-bulwark-reload-probe');
    expect(() => legacyHeaderName('X-Other')).toThrow();
  });

  it('read one of our headers under the current name first, else the old one', () => {
    expect(ownHeader(new Headers({ 'x-xploresuite-proxy-error': 'new', 'x-bulwark-proxy-error': 'old' }), 'x-xploresuite-proxy-error')).toBe('new');
    expect(ownHeader(new Headers({ 'X-Bulwark-Proxy-Error': 'old' }), 'x-xploresuite-proxy-error')).toBe('old');
    expect(ownHeader(new Headers(), 'x-xploresuite-proxy-error')).toBeNull();
  });
});
