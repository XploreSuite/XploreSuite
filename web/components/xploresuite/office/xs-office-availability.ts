// SPDX-License-Identifier: AGPL-3.0-only
/**
 * Whether this server has the office editor (ibisOffice, the /office/ bundle). The build always names
 * a place for it (NEXT_PUBLIC_XS_OFFICE_URL), but a server built without the office bundle, or one
 * whose admin removed it, has none there: Files must then neither warm the editor nor fetch its blank
 * documents (six 404s per visit), nor offer New document and the Docs, Sheets and Slides apps.
 *
 * The answer, in this order:
 * 1. the session's "urn:xploresuite:office" capability (the server says the bundle is installed; its
 *    `url`, when given, is where the editor is served);
 * 2. no place in the build: absent;
 * 3. the answer kept for this browser session and build (sessionStorage), so a page knows it at first
 *    paint and only the first check of a session can change what shows;
 * 4. one HEAD of the editor's host module (the file a warm-up loads first): 2xx present, 404/410
 *    absent. A network error or another status is not kept and counts as present, so a bad moment
 *    never hides the editor for the session.
 * One check per page at most: every caller shares it.
 */

import { create } from "zustand";
import { currentBuildId } from "@/lib/app-update";
import { XS_OFFICE_URL, isXsOfficeEnabled } from "./xs-office";

export const OFFICE_CAPABILITY = "urn:xploresuite:office";

export type OfficeAvailability = "present" | "absent" | "unknown";

export interface CapabilitySource {
  getCapabilities(): Record<string, unknown>;
}

const STORAGE_PREFIX = "xs-office-available:";

function storageKey(): string {
  return STORAGE_PREFIX + (currentBuildId() || "dev");
}

interface Kept {
  state: "present" | "absent";
  url?: string;
}

function readKept(): Kept | null {
  try {
    const raw = typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(storageKey());
    if (!raw) return null;
    const kept = JSON.parse(raw) as Kept;
    return kept.state === "present" || kept.state === "absent" ? kept : null;
  } catch {
    return null;
  }
}

function keep(kept: Kept): void {
  try {
    sessionStorage.setItem(storageKey(), JSON.stringify(kept));
  } catch { /* storage off: the page asks again next time */ }
}

/** A mount URL with its closing slash ("/office" -> "/office/"); empty for anything not a string. */
function asBaseUrl(url: unknown): string {
  if (typeof url !== "string" || !url.trim()) return "";
  const u = url.trim();
  return u.endsWith("/") ? u : `${u}/`;
}

/** The capability's data when the session has it. */
function capabilityOf(source: CapabilitySource | null | undefined): Record<string, unknown> | null {
  if (!source) return null;
  try {
    const cap = source.getCapabilities()[OFFICE_CAPABILITY];
    return cap && typeof cap === "object" ? (cap as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

interface AvailabilityState {
  state: OfficeAvailability;
  /** Where the editor is served: the capability's url, else the build's. */
  url: string;
}

function initialState(): AvailabilityState {
  if (!isXsOfficeEnabled()) return { state: "absent", url: "" };
  const kept = readKept();
  return kept ? { state: kept.state, url: asBaseUrl(kept.url) || XS_OFFICE_URL } : { state: "unknown", url: XS_OFFICE_URL };
}

export const useOfficeAvailabilityStore = create<AvailabilityState>(() => initialState());

let checking: Promise<boolean> | null = null;

/**
 * Whether the editor is there (true while it can't be told: see the header). One check per page;
 * `source` is the signed-in client, whose session may carry the capability.
 */
export function officeAvailable(source: CapabilitySource | null | undefined, fetcher: typeof fetch = fetch): Promise<boolean> {
  const cap = capabilityOf(source);
  if (cap) {
    const url = asBaseUrl(cap.url) || XS_OFFICE_URL;
    if (url) {
      const known = useOfficeAvailabilityStore.getState();
      if (known.state !== "present" || known.url !== url) {
        useOfficeAvailabilityStore.setState({ state: "present", url });
        keep({ state: "present", url });
      }
      return Promise.resolve(true);
    }
  }
  const { state, url } = useOfficeAvailabilityStore.getState();
  if (state === "absent") return Promise.resolve(false);
  if (state === "present") return Promise.resolve(true);
  if (!url) return Promise.resolve(false);
  checking ??= fetcher(`${url}office-host.js`, { method: "HEAD", credentials: "same-origin" })
    .then((res) => {
      if (res.ok) {
        useOfficeAvailabilityStore.setState({ state: "present" });
        keep({ state: "present" });
        return true;
      }
      if (res.status === 404 || res.status === 410) {
        useOfficeAvailabilityStore.setState({ state: "absent" });
        keep({ state: "absent" });
        return false;
      }
      checking = null; // not an answer: ask again next time
      return true;
    }, () => {
      checking = null;
      return true;
    });
  return checking;
}

/** Where the editor is served now (the capability's url once known, else the build's). */
export function officeBaseUrl(): string {
  return useOfficeAvailabilityStore.getState().url;
}

/** Tests: forget the page's check and its kept answer. */
export function resetOfficeAvailabilityForTest(): void {
  checking = null;
  try {
    for (let i = sessionStorage.length - 1; i >= 0; i--) {
      const k = sessionStorage.key(i);
      if (k?.startsWith(STORAGE_PREFIX)) sessionStorage.removeItem(k);
    }
  } catch { /* none */ }
  useOfficeAvailabilityStore.setState(initialState());
}
