// SPDX-License-Identifier: AGPL-3.0-only
//
// XploreSuite: the organisation's appearance, set by an admin in the console
// (Organisation > Appearance): a default theme for everyone who has not picked one, and an
// optional lock that makes it everyone's theme.
//
// SERVER CONTRACT (provided by server/, see UPSTREAM.md "XploreSuite appearance"):
//   1. Registry singleton `x:XsAppearance` (JMAP management API, the console's own client:
//      x:XsAppearance/get ids ["singleton"], x:XsAppearance/set update { singleton: {...} }),
//      permission: the same as SystemSettings. Properties:
//        defaultTheme: string | null   one of the theme ids in brand/brand.json themes[]
//                                      (calm-indigo, crisp-grid, friendly-rounded, bold-navy,
//                                      paper-ink); null = the product default
//        lockTheme:    boolean         true = users can't pick another theme
//      An unknown theme id is refused by the server (invalidProperties).
//   2. GET /api/xploresuite/appearance (no authentication: it holds no secret and the sign-in
//      page may use it), Cache-Control: no-cache, application/json:
//        { "defaultTheme": string | null, "lockTheme": boolean }
//      404 = this server has no organisation appearance (everything stays per user).
// Until the server provides them the console shows "not available on this server" and the
// web app behaves as if no organisation default were set.
import { XS_THEME_IDS, type XsThemeId } from "@/components/ui/theme/themes.generated";

export interface OrgAppearance {
  defaultTheme: XsThemeId | null;
  lockTheme: boolean;
}

export const NO_ORG_APPEARANCE: OrgAppearance = Object.freeze({ defaultTheme: null, lockTheme: false });

export const ORG_APPEARANCE_PATH = "/api/xploresuite/appearance";
export const ORG_APPEARANCE_OBJECT = "x:XsAppearance";
/** localStorage copy of the last answer, so a reload offline keeps the organisation's theme. */
export const ORG_APPEARANCE_CACHE_KEY = "xs-org-appearance";

const isThemeId = (v: unknown): v is XsThemeId => typeof v === "string" && (XS_THEME_IDS as readonly string[]).includes(v);

/**
 * The organisation appearance in any input (the endpoint, the registry object, the cache):
 * known keys with the right type only. A lock without a known default theme locks nothing.
 */
export function parseOrgAppearance(raw: unknown): OrgAppearance {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return NO_ORG_APPEARANCE;
  const r = raw as Record<string, unknown>;
  const defaultTheme = isThemeId(r.defaultTheme) ? r.defaultTheme : null;
  return { defaultTheme, lockTheme: defaultTheme !== null && r.lockTheme === true };
}

export type OrgAppearanceResult =
  | { status: "ok"; appearance: OrgAppearance }
  | { status: "unsupported" }
  | { status: "error"; error: string };

/** Reads the organisation appearance from the server at `origin` (the JMAP server's origin). */
export async function fetchOrgAppearance(origin: string, fetchImpl: typeof fetch = fetch, signal?: AbortSignal): Promise<OrgAppearanceResult> {
  let response: Response;
  try {
    response = await fetchImpl(new URL(ORG_APPEARANCE_PATH, origin).toString(), {
      cache: "no-cache",
      credentials: "omit",
      headers: { Accept: "application/json" },
      signal,
    });
  } catch (error) {
    return { status: "error", error: error instanceof Error ? error.message : String(error) };
  }
  if (response.status === 404 || response.status === 405) return { status: "unsupported" };
  if (!response.ok) return { status: "error", error: `HTTP ${response.status}` };
  try {
    return { status: "ok", appearance: parseOrgAppearance(await response.json()) };
  } catch {
    return { status: "error", error: "invalid JSON" };
  }
}

export function readCachedOrgAppearance(): OrgAppearance | null {
  try {
    const raw = window.localStorage.getItem(ORG_APPEARANCE_CACHE_KEY);
    return raw ? parseOrgAppearance(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

export function writeCachedOrgAppearance(value: OrgAppearance): void {
  try {
    window.localStorage.setItem(ORG_APPEARANCE_CACHE_KEY, JSON.stringify(value));
  } catch {
    /* storage unavailable: the next load asks the server again */
  }
}
