// SPDX-License-Identifier: AGPL-3.0-only
import { describe, expect, it } from 'vitest';
import { LETTER_REGIONS, PAPER_SIZES, isPaperSize, localeRegion, resolvePaperSize } from '../paper-size';

describe('paper size', () => {
  it('Auto: a US locale gets Letter', () => {
    expect(resolvePaperSize('auto', '', 'en-US')).toBe('letter');
    expect(resolvePaperSize('auto', 'en-US', 'de-DE')).toBe('letter');
  });

  it('Auto: a non-US locale gets A4', () => {
    expect(resolvePaperSize('auto', '', 'en-GB')).toBe('a4');
    expect(resolvePaperSize('auto', '', 'de-DE')).toBe('a4');
    expect(resolvePaperSize('auto', '', 'en-IN')).toBe('a4');
  });

  it('Auto: a bare "en" resolves through Intl.Locale.maximize (to US, Letter)', () => {
    expect(localeRegion('', 'en')).toBe('US');
    expect(resolvePaperSize('auto', '', 'en')).toBe('letter');
    // no browser language: the app's own language, maximized
    expect(resolvePaperSize('auto', 'en', null)).toBe('letter');
    expect(resolvePaperSize('auto', 'de', null)).toBe('a4');
  });

  it("Auto: the app's language decides when it names a region, else the browser's", () => {
    expect(resolvePaperSize('auto', 'pt-BR', 'en-US')).toBe('a4');
    expect(resolvePaperSize('auto', 'es-MX', 'en-GB')).toBe('letter');
    // the app language without a region ("en") leaves it to the browser (British: A4)
    expect(resolvePaperSize('auto', 'en', 'en-GB')).toBe('a4');
  });

  it('A4 and Letter chosen in Settings override the locale both ways', () => {
    expect(resolvePaperSize('a4', 'en-US', 'en-US')).toBe('a4');
    expect(resolvePaperSize('letter', 'de-DE', 'en-GB')).toBe('letter');
  });

  it('an unknown value or a broken locale falls back to Auto and to A4', () => {
    expect(resolvePaperSize('legal', '', 'en-US')).toBe('letter');
    expect(resolvePaperSize('auto', 'not a locale!', 'also bad!')).toBe('a4');
    expect(resolvePaperSize('auto', null, null)).toBe('a4');
  });

  it("follows CLDR's US-Letter territories", () => {
    expect([...LETTER_REGIONS].sort()).toEqual(['BZ', 'CA', 'CL', 'CO', 'CR', 'GT', 'MX', 'NI', 'PA', 'PH', 'PR', 'SV', 'US', 'VE']);
    expect(resolvePaperSize('auto', '', 'fr-CA')).toBe('letter');
    expect(resolvePaperSize('auto', '', 'es-ES')).toBe('a4');
  });

  it('knows its values', () => {
    expect(PAPER_SIZES).toEqual(['auto', 'a4', 'letter']);
    expect(isPaperSize('letter')).toBe(true);
    expect(isPaperSize('legal')).toBe(false);
    expect(isPaperSize(4)).toBe(false);
  });
});
