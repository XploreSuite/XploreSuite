// SPDX-License-Identifier: AGPL-3.0-only
/**
 * The editor's blank documents (/office/templates/blank.<ext>, blank-letter.docx; made by the engine at build time),
 * so a new file is made without starting the editor first. Fetched once per page and kept; every
 * caller gets its own copy (a load into the editor or an upload may take the buffer over).
 * null: the office bundle has none (an older one): the caller falls back to the engine's snapshot.
 */

import { XS_OFFICE_URL, type OfficeExt } from "./xs-office";

const cache = new Map<string, Promise<ArrayBuffer | null>>();

/** Regions whose paper is US Letter: a new Document there starts from blank-letter.docx. */
const LETTER_REGIONS = new Set(["US", "CA", "MX", "PH", "CL", "CO", "VE", "PR", "GT", "PA", "CR", "DO", "SV", "NI", "BZ"]);

/** The user's region from the browser's language ("en" -> US, "fr-CA" -> CA), or null. */
export function userRegion(language: string | undefined = typeof navigator === "undefined" ? undefined : navigator.language): string | null {
  if (!language) return null;
  try {
    return new Intl.Locale(language).maximize().region ?? null;
  } catch {
    return null;
  }
}

/**
 * The region whose paper a new Document uses: the user's own choice in Settings (Language & Region,
 * date order Month/Day/Year = US, Day/Month/Year = GB) first, then the browser's language.
 */
export function paperRegion(dateLocale?: string, language?: string): string | null {
  if (dateLocale === "en-US") return "US";
  if (dateLocale === "en-GB") return "GB";
  return userRegion(language);
}

export function usesLetterPaper(region: string | null = userRegion()): boolean {
  return !!region && LETTER_REGIONS.has(region.toUpperCase());
}

/** The smallest a real OOXML zip can be; anything less is an error page, not a template. */
const MIN_TEMPLATE_BYTES = 200;

function fetchTemplate(file: string, fetcher: typeof fetch): Promise<ArrayBuffer | null> {
  return fetcher(`${XS_OFFICE_URL}templates/${file}`, { credentials: "same-origin" })
    .then(async (res) => {
      if (res.status === 404 || res.status === 410) return null;
      if (!res.ok) throw new Error(`template ${file}: HTTP ${res.status}`);
      const bytes = await res.arrayBuffer();
      // A zip starts with "PK"; a server that answers every path with its index page is not a template.
      const head = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength));
      if (bytes.byteLength < MIN_TEMPLATE_BYTES || head[0] !== 0x50 || head[1] !== 0x4b) return null;
      return bytes;
    });
}

function cached(file: string, fetcher: typeof fetch): Promise<ArrayBuffer | null> {
  let p = cache.get(file);
  if (!p) {
    p = fetchTemplate(file, fetcher);
    cache.set(file, p);
    p.catch(() => cache.delete(file));
  }
  return p;
}

/**
 * The blank document of `ext` (a copy), or null when there is none. A new Document in a Letter-paper
 * region starts from blank-letter.docx (blank.docx when the bundle has none). A failed fetch
 * (offline) is not remembered: the next call tries again.
 */
export async function blankTemplate(ext: OfficeExt, fetcher: typeof fetch = fetch, letter = usesLetterPaper()): Promise<ArrayBuffer | null> {
  const bytes = (ext === "docx" && letter ? await cached("blank-letter.docx", fetcher) : null) ?? (await cached(`blank.${ext}`, fetcher));
  return bytes ? bytes.slice(0) : null;
}

/** Fetch the three blanks in the background (idle time, a hover on New). Never throws. */
export function prefetchBlankTemplates(fetcher: typeof fetch = fetch, letter = usesLetterPaper()): void {
  for (const ext of ["docx", "xlsx", "pptx"] as OfficeExt[]) {
    void blankTemplate(ext, fetcher, letter).catch(() => undefined);
  }
}

/** Tests: forget what was fetched. */
export function resetBlankTemplatesForTest(): void {
  cache.clear();
}
