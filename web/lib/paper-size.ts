// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: Settings > Language & region > Paper size. The page size a new Document starts with
// (Docs: /office/templates/blank-letter.docx for Letter, blank.docx for A4). 'auto' follows the
// region of the user's locale. The preference lives in the settings store and syncs with the account.

export const PAPER_SIZES = ['auto', 'a4', 'letter'] as const;
export type PaperSize = (typeof PAPER_SIZES)[number];
export type ResolvedPaperSize = Exclude<PaperSize, 'auto'>;

export function isPaperSize(v: unknown): v is PaperSize {
  return typeof v === 'string' && (PAPER_SIZES as readonly string[]).includes(v);
}

/**
 * Territories whose paper is US Letter: CLDR common/supplemental/supplementalData.xml,
 * <paperSize type="US-Letter" territories="BZ CA CL CO CR GT MX NI PA PH PR SV US VE"/>.
 * Every other territory is A4 (CLDR's default, territory 001).
 */
export const LETTER_REGIONS: ReadonlySet<string> = new Set([
  'US', 'PR', 'CA', 'MX', 'PH', 'CL', 'CO', 'CR', 'GT', 'PA', 'SV', 'VE', 'BZ', 'NI',
]);

function browserLocale(): string | undefined {
  return typeof navigator === 'undefined' ? undefined : navigator.language;
}

function explicitRegion(tag: string | null | undefined): string | null {
  if (!tag) return null;
  try {
    return new Intl.Locale(tag).region ?? null;
  } catch {
    return null;
  }
}

function likelyRegion(tag: string | null | undefined): string | null {
  if (!tag) return null;
  try {
    return new Intl.Locale(tag).maximize().region ?? null;
  } catch {
    return null;
  }
}

/**
 * The region of the user's locale: the app's language setting when it names a region ("pt-BR"),
 * else the browser's language, filled in by Intl.Locale.maximize() so a bare "en" still resolves
 * (to US); else the app's language, likewise.
 */
export function localeRegion(appLocale: string | null | undefined, browserLanguage: string | null | undefined = browserLocale()): string | null {
  return explicitRegion(appLocale) ?? likelyRegion(browserLanguage) ?? likelyRegion(appLocale);
}

/** A4 or Letter: the setting when it names one, else the paper of the locale's region. */
export function resolvePaperSize(
  pref: unknown,
  appLocale: string | null | undefined,
  browserLanguage: string | null | undefined = browserLocale(),
): ResolvedPaperSize {
  if (pref === 'a4' || pref === 'letter') return pref;
  const region = localeRegion(appLocale, browserLanguage);
  return region && LETTER_REGIONS.has(region.toUpperCase()) ? 'letter' : 'a4';
}
