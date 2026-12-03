// SPDX-License-Identifier: AGPL-3.0-only
/**
 * XploreSuite office: Files opens office documents in the XploreSuite editor (ibisOffice, served by
 * the same server under NEXT_PUBLIC_XS_OFFICE_URL, e.g. /office/) inside the webmail itself.
 * This module holds what the Files page and the editor share: which files the editor takes, the
 * editor's place, and the one editor target of the page (a tiny store).
 */

import { create } from "zustand";
import type { WopiStatus } from "@/hooks/use-wopi-status";

/** Where the office app is served (set by scripts/package-webmail-app.sh); empty: no editor. */
export const XS_OFFICE_URL = process.env.NEXT_PUBLIC_XS_OFFICE_URL || "";

export function isXsOfficeEnabled(): boolean {
  return XS_OFFICE_URL !== "";
}

export type OfficeExt = "docx" | "xlsx" | "pptx";
export type OfficeHomeKind = "docs" | "sheets" | "slides";

/** Opened and saved in their own format. */
export const EDIT_EXTENSIONS: OfficeExt[] = ["docx", "xlsx", "pptx"];
/** Shown, not saved back (the editor writes OOXML, never OpenDocument). */
export const VIEW_EXTENSIONS = ["odt", "ods", "odp"];
/** The biggest file the editor takes in the browser (its memory); bigger ones are downloaded. */
export const MAX_OPEN_BYTES = 200 * 1024 * 1024;

export const MIME: Record<string, string> = {
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  odt: "application/vnd.oasis.opendocument.text",
  ods: "application/vnd.oasis.opendocument.spreadsheet",
  odp: "application/vnd.oasis.opendocument.presentation",
};

export const KIND_OF_EXT: Record<string, OfficeHomeKind> = {
  docx: "docs", odt: "docs", xlsx: "sheets", ods: "sheets", pptx: "slides", odp: "slides",
};
export const EXT_OF_KIND: Record<OfficeHomeKind, OfficeExt> = { docs: "docx", sheets: "xlsx", slides: "pptx" };
export const NEW_LABEL: Record<OfficeExt, string> = { docx: "Document", xlsx: "Spreadsheet", pptx: "Presentation" };
export const UNTITLED: Record<OfficeExt, string> = {
  docx: "Untitled document.docx",
  xlsx: "Untitled spreadsheet.xlsx",
  pptx: "Untitled presentation.pptx",
};

export function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}
export function isOfficeName(name: string): boolean {
  const ext = extOf(name);
  return (EDIT_EXTENSIONS as string[]).includes(ext) || VIEW_EXTENSIONS.includes(ext);
}
export function isEditableName(name: string): boolean {
  return (EDIT_EXTENSIONS as string[]).includes(extOf(name));
}
export function mimeOf(name: string): string {
  return MIME[extOf(name)] ?? "application/octet-stream";
}

/** The status Files reads for its "Edit" action and its "New file" formats: ours when the editor is there. */
export function useXsOfficeStatus(upstream: WopiStatus | null): WopiStatus | null {
  if (!isXsOfficeEnabled()) return upstream;
  return { enabled: true, editExtensions: [...EDIT_EXTENSIONS], viewExtensions: [...VIEW_EXTENSIONS], newExtensions: [...EDIT_EXTENSIONS] };
}

export type OfficeTarget =
  | { mode: "open"; storeId: string; name?: string }
  | { mode: "new"; ext: OfficeExt; name: string; parentStoreId: string | null };

interface OfficeState {
  target: OfficeTarget | null;
  /** Bumped when the editor saved or made a file, so Files lists again. */
  changes: number;
  open(target: OfficeTarget): void;
  close(): void;
  changed(): void;
}

export const useXsOfficeStore = create<OfficeState>((set) => ({
  target: null,
  changes: 0,
  open: (target) => set({ target }),
  close: () => set({ target: null }),
  changed: () => set((s) => ({ changes: s.changes + 1 })),
}));

/** Open a Files node in the editor. */
export function openInXsOffice(storeId: string, name?: string): void {
  useXsOfficeStore.getState().open({ mode: "open", storeId, name });
}

/**
 * "New file" of an office format: the editor makes the empty document and it is saved into
 * `parentStoreId` as `name`. False for any other name (Files makes it as before).
 */
export function createInXsOffice(name: string, parentStoreId: string | null): boolean {
  if (!isXsOfficeEnabled()) return false;
  const ext = extOf(name);
  if (!(EDIT_EXTENSIONS as string[]).includes(ext)) return false;
  useXsOfficeStore.getState().open({ mode: "new", ext: ext as OfficeExt, name, parentStoreId });
  return true;
}

// ---- the address: ?edit=<node> while a file is open, ?office=<kind> for the start view ----

// The address the page was loaded with: the router writes its canonical address (without the
// query) while hydrating, before Files mounts.
let bootSearch = typeof window === "undefined" ? "" : window.location.search;

/** ?edit= of the address the page was opened with (a reload, a link, a return from sign-in); once. */
export function bootEditParam(): string | null {
  const edit = new URLSearchParams(bootSearch).get("edit");
  bootSearch = "";
  return edit;
}

export function readOfficeParams(): { edit: string | null; office: OfficeHomeKind | "home" | null; newExt: OfficeExt | null } {
  if (typeof window === "undefined") return { edit: null, office: null, newExt: null };
  const p = new URLSearchParams(window.location.search);
  const office = p.get("office");
  const n = (p.get("new") || "").toLowerCase();
  return {
    edit: p.get("edit"),
    office: office === "docs" || office === "sheets" || office === "slides" || office === "home" ? office : null,
    newExt: (EDIT_EXTENSIONS as string[]).includes(n) ? (n as OfficeExt) : null,
  };
}

/** Set (or drop, with null) query parameters without a navigation. */
export function writeOfficeParams(changes: Record<string, string | null>, push = false): void {
  if (typeof window === "undefined") return;
  const url = new URL(window.location.href);
  for (const [k, v] of Object.entries(changes)) {
    if (v === null) url.searchParams.delete(k);
    else url.searchParams.set(k, v);
  }
  const next = url.pathname + (url.searchParams.toString() ? `?${url.searchParams}` : "") + url.hash;
  if (next === window.location.pathname + window.location.search + window.location.hash) return;
  if (push) window.history.pushState(window.history.state, "", next);
  else window.history.replaceState(window.history.state, "", next);
}

interface Shell {
  setSection?(label: string): void;
  setTitleDetail?(text: string | null): void;
  tokens?: { apps?: { id: string; label: string }[]; sourceUrl?: string };
}
export function xsShell(): Shell | undefined {
  return typeof window === "undefined" ? undefined : (window as { XploreSuiteShell?: Shell }).XploreSuiteShell;
}
/** The bar's label of an office kind (brand.json apps: Docs, Sheets, Slides). */
export function kindLabel(kind: OfficeHomeKind): string {
  return xsShell()?.tokens?.apps?.find((a) => a.id === kind)?.label ?? { docs: "Docs", sheets: "Sheets", slides: "Slides" }[kind];
}

/** `path` with the office parameters (edit, office, new) of the current address added. */
export function withOfficeParams<T extends string | null | undefined>(path: T): T {
  if (!path || typeof window === "undefined") return path;
  const here = new URLSearchParams(window.location.search);
  const url = new URL(path, window.location.origin);
  let changed = false;
  for (const k of ["edit", "office", "new"]) {
    const v = here.get(k);
    if (v !== null && !url.searchParams.has(k)) { url.searchParams.set(k, v); changed = true; }
  }
  return (changed ? url.pathname + "?" + url.searchParams.toString() + url.hash : path) as T;
}
