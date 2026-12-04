// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: Settings > Language & region > Number format. How numbers are written across the
// suite (file sizes in Files and Mail, the storage quota): the digit grouping and the decimal mark.
// 'auto' keeps what the app wrote before (the language's own way where an app formats with Intl,
// plain digits elsewhere), so nothing changes until someone picks a format.
//
// The preference lives in the settings store (synced with the account like the other settings);
// stores/settings-store.ts keeps this module's copy in step, so formatters outside React read it
// without importing the store (no import cycle with lib/utils).

/** The formats offered, each named by a locale whose grouping and decimal mark it uses. */
export const NUMBER_FORMATS = ['auto', 'en-IN', 'en-US', 'de-DE', 'fr-FR', 'de-CH'] as const;
export type NumberFormat = (typeof NUMBER_FORMATS)[number];

export function isNumberFormat(v: unknown): v is NumberFormat {
  return typeof v === 'string' && (NUMBER_FORMATS as readonly string[]).includes(v);
}

let current: NumberFormat = 'auto';

export function setNumberFormatPreference(v: unknown): void {
  current = isNumberFormat(v) ? v : 'auto';
}

export function getNumberFormatPreference(): NumberFormat {
  return current;
}

/** The locale numbers are written in: the chosen format's, or null for 'auto'. */
export function numberFormatLocale(pref: NumberFormat = current): string | null {
  return pref === 'auto' ? null : pref;
}

/**
 * Writes a number in the chosen format. With 'auto' it uses `fallbackLocale` (an app's own
 * language), or plain digits (String) when none is given, which is what the callers did before.
 */
export function formatNumber(
  value: number,
  options: Intl.NumberFormatOptions = {},
  fallbackLocale?: string,
  pref: NumberFormat = current,
): string {
  const locale = numberFormatLocale(pref) ?? fallbackLocale;
  if (!locale) return String(value);
  try {
    return new Intl.NumberFormat(locale, options).format(value);
  } catch {
    return String(value);
  }
}

/** The sample the setting shows next to each format (1234567.89 written that way). */
export function numberFormatSample(pref: NumberFormat, uiLocale: string): string {
  return formatNumber(1234567.89, { minimumFractionDigits: 2, maximumFractionDigits: 2 }, uiLocale, pref);
}
