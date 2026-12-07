// SPDX-License-Identifier: AGPL-3.0-only
/**
 * XploreSuite office: Files opens office documents in the XploreSuite editor (ibisOffice, served by
 * the same server under NEXT_PUBLIC_XS_OFFICE_URL, e.g. /office/) inside the webmail itself.
 * This module holds what the Files page and the editor share: which files the editor takes, the
 * editor's place, and the one editor target of the page (a tiny store).
 */

import { create } from "zustand";
import type { WopiStatus } from "@/hooks/use-wopi-status";

/** Where the office app is served (set by tools/build-web.sh); empty: no editor. */
export const XS_OFFICE_URL = process.env.NEXT_PUBLIC_XS_OFFICE_URL || "";

/**
 * The document header's height (its min-height, border included: xs-office-header.tsx), as a CSS
 * expression. The editor's region starts this far below the XploreSuite bar; the warm editor waits
 * there at that size, so showing it moves nothing and the editor lays out once.
 */
export const XS_OFFICE_HEADER_H = "var(--xs-ui-btn-h, 36px) + 12px";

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

/**
 * The status Files reads for its "Edit" action and its "New file" formats: ours when the editor is
 * there (`enabled`: the build has it and the server was not found without it, use-office-available.ts).
 */
export function useXsOfficeStatus(upstream: WopiStatus | null, enabled = isXsOfficeEnabled()): WopiStatus | null {
  if (!enabled) return upstream;
  return { enabled: true, editExtensions: [...EDIT_EXTENSIONS], viewExtensions: [...VIEW_EXTENSIONS], newExtensions: [...EDIT_EXTENSIONS] };
}

export type OfficeTarget =
  | { mode: "open"; storeId: string; name?: string }
  | { mode: "new"; ext: OfficeExt; name: string; parentStoreId: string | null; requestId?: string };

/**
 * A new file on its way (one per click on New): shown in its folder's list at once, "Creating…",
 * until the server has it ("created", then the real row takes over) or it failed (removed).
 */
export interface PendingCreate {
  requestId: string;
  name: string;
  ext: OfficeExt;
  parentStoreId: string | null;
  startedAt: number;
  /** Set when the server made it: the real node's store id and name (a clash gives "name (2)"). */
  created?: { storeId: string; name: string; size: number; blobId: string; modified?: string };
}

/** The id a pending row carries in Files' list (never a server id: those have no colon prefix like this). */
export const PENDING_ID_PREFIX = "xs-pending:";
export function isXsPendingId(id: string | null | undefined): boolean {
  return typeof id === "string" && id.startsWith(PENDING_ID_PREFIX);
}

interface OfficeState {
  target: OfficeTarget | null;
  /** Bumped when the editor saved or made a file, so Files lists again. */
  changes: number;
  /** A new file is being made (from the click until the server answered): a second New waits. */
  creating: boolean;
  pending: PendingCreate[];
  open(target: OfficeTarget): void;
  close(): void;
  changed(): void;
  setCreating(creating: boolean): void;
  addPending(p: PendingCreate): void;
  resolvePending(requestId: string, created: NonNullable<PendingCreate["created"]>): void;
  removePending(requestId: string): void;
}

let requestSeq = 0;
/**
 * The key of one New click: a random UUID, kept with the pending row and stored with the new file
 * (see createOfficeFile), so "Try again" after a lost answer finds the file instead of making a
 * second one. Every click gets a new key.
 */
export function nextRequestId(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (typeof c?.randomUUID === "function") return c.randomUUID();
  requestSeq += 1;
  const bytes = new Uint8Array(16);
  if (typeof c?.getRandomValues === "function") c.getRandomValues(bytes);
  return `${Date.now().toString(36)}-${requestSeq}-${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

export const useXsOfficeStore = create<OfficeState>((set, get) => ({
  target: null,
  changes: 0,
  creating: false,
  pending: [],
  open: (target) => {
    // A double click on New, or New again while the first is still being made: one file only.
    if (target.mode === "new" && get().creating) return;
    if (target.mode === "open" && isXsPendingId(target.storeId)) return;
    if (target.mode === "new") {
      set({ target: { ...target, requestId: target.requestId ?? nextRequestId() }, creating: true });
    } else {
      set({ target, creating: false });
    }
  },
  close: () => set({ target: null, creating: false }),
  changed: () => set((s) => ({ changes: s.changes + 1 })),
  setCreating: (creating) => set({ creating }),
  addPending: (p) => set((s) => ({ pending: [...s.pending.filter((x) => x.requestId !== p.requestId), p] })),
  resolvePending: (requestId, created) =>
    set((s) => ({ pending: s.pending.map((x) => (x.requestId === requestId ? { ...x, created } : x)) })),
  removePending: (requestId) => set((s) => ({ pending: s.pending.filter((x) => x.requestId !== requestId) })),
}));

/** Open a Files node in the editor. */
export function openInXsOffice(storeId: string, name?: string): void {
  useXsOfficeStore.getState().open({ mode: "open", storeId, name });
}

// ---- file names: the header's inline rename and the editor's File > Rename ----

/** Characters no file name may hold here, whatever the server publishes (a path, a shell, Windows). */
const ALWAYS_FORBIDDEN = new Set(["/", "\\"]);
const PORTABLE_FORBIDDEN = new Set([":", "*", "?", "\"", "<", ">", "|"]);

export type NameCheck = { ok: true; name: string } | { ok: false; message: string };

/**
 * The full name for `input` (what the user typed, with or without the extension) of a file with
 * extension `ext`: trimmed, the extension kept (typing another one does not change the format),
 * refused when empty, "." / "..", with a forbidden or control character, too long, reserved by the
 * server (`rules`), or the name of another file of the folder (`siblings`, case-insensitive).
 */
export function checkOfficeName(
  input: string,
  ext: string,
  options: { rules?: { forbiddenChars: string; forbiddenNames: string[]; maxNameBytes: number } | null; siblings?: string[]; current?: string } = {},
): NameCheck {
  let stem = input.replace(/\s+/g, " ").trim();
  const suffix = ext ? `.${ext}` : "";
  if (suffix && stem.toLowerCase().endsWith(suffix.toLowerCase())) stem = stem.slice(0, -suffix.length).trimEnd();
  if (!stem) return { ok: false, message: "Enter a name." };
  if (stem === "." || stem === "..") return { ok: false, message: "This name cannot be used." };
  if (stem.endsWith(".")) return { ok: false, message: "A name cannot end with a dot." };
  const name = stem + suffix;
  const chars = [...name];
  if (chars.some((c) => { const n = c.codePointAt(0) ?? 0; return n < 0x20 || (n >= 0x7f && n <= 0x9f); })) {
    return { ok: false, message: "The name has a character that cannot be used." };
  }
  const serverForbidden = options.rules?.forbiddenChars ?? "";
  const bad = [...new Set(chars.filter((c) => ALWAYS_FORBIDDEN.has(c) || PORTABLE_FORBIDDEN.has(c) || serverForbidden.includes(c)))];
  if (bad.length) return { ok: false, message: `A name cannot contain ${bad.join(" ")}` };
  const maxBytes = options.rules?.maxNameBytes ?? 255;
  if (new TextEncoder().encode(name).length > maxBytes) return { ok: false, message: "The name is too long." };
  const reserved = options.rules?.forbiddenNames ?? [];
  const lowerStem = stem.split(".")[0].toLowerCase();
  if (reserved.some((r) => r.toLowerCase() === name.toLowerCase() || r.toLowerCase() === lowerStem)) {
    return { ok: false, message: "This name is reserved. Choose another." };
  }
  const current = options.current?.toLowerCase();
  if (options.siblings?.some((s) => s.toLowerCase() === name.toLowerCase() && s.toLowerCase() !== current)) {
    return { ok: false, message: `There is already a file named ${name} here.` };
  }
  return { ok: true, name };
}

/** The name without its extension (what the header lets the user edit). */
export function stemOf(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(0, dot) : name;
}

/**
 * "New file" of an office format: the editor makes the empty document and it is saved into
 * `parentStoreId` as `name`. False for any other name (Files makes it as before).
 */
export function createInXsOffice(name: string, parentStoreId: string | null, enabled = isXsOfficeEnabled()): boolean {
  if (!enabled) return false;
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
