import { describe, expect, it } from 'vitest';
import { totpIssuer } from '../totp-issuer';

describe('totpIssuer', () => {
  it('uses the configured app name', () => {
    expect(totpIssuer('Acme Mail')).toBe('Acme Mail');
  });

  it('keeps Stalwart on a stock install', () => {
    expect(totpIssuer('Webmail')).toBe('XploreSuite');
    expect(totpIssuer('')).toBe('XploreSuite');
    expect(totpIssuer('  ')).toBe('XploreSuite');
    expect(totpIssuer(undefined)).toBe('XploreSuite');
  });
});
