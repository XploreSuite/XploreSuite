// SPDX-License-Identifier: AGPL-3.0-only
/**
 * One warm office editor for the whole page. The editor (/office/index.html?host=1, same origin) is
 * a ~90 MB WebAssembly program: starting it per file costs seconds, so one iframe is started once,
 * kept outside React's tree (appended to <body> once and never moved: moving an iframe reloads it)
 * and lent to one document at a time:
 *
 *   acquire(callbacks) -> a Lease: its handle loads the document (handle.load replaces the previous
 *   one), show(slot) lays the iframe over the editor region, release() hides it and keeps it warm.
 *
 * - One lease at a time. A new acquire ends the previous lease; the editor's events and host calls
 *   reach only the current lease (a late event of a previous document is dropped).
 * - Warmed ahead (prewarm) when Files opens, in idle time, and on a hover/focus of New or an office
 *   file; never on Save-Data, 2G or a device with < 4 GB memory (canPrewarm): there the editor
 *   starts on demand.
 * - A frame that failed to start, reloaded on its own (a crash) or was released with unsaved changes
 *   is discarded; the next acquire starts a fresh one.
 */

import { XS_OFFICE_HEADER_H, type OfficeExt } from "./xs-office";
import { officeBaseUrl } from "./xs-office-availability";
import type { OfficeFailureReason } from "./xs-office-jmap";

// ---- the editor's host interface (office/www/office-host.d.ts + build/office-perf/CONTRACT.md), the part used here ----

export interface ChromeControl {
  id: string;
  label: string;
  icon: string;
  enabled: boolean;
  on?: boolean;
  menu?: { id: string; label: string; enabled: boolean }[];
}
export interface ChromeState {
  kind: "docx" | "xlsx" | "pptx";
  primary: ChromeControl[];
  secondary: ChromeControl[];
}

export interface HostFailure { ok: false; reason: OfficeFailureReason | "locked"; message?: string; offerSaveAs?: boolean; silent?: boolean }
export type XsOfficeEvent =
  | { type: "ready" }
  | { type: "loaded"; name: string; kind: "docx" | "xlsx" | "pptx" }
  | { type: "dirty"; dirty: boolean }
  | { type: "documentChanged"; source: "local" | "host" | "new" }
  | { type: "saved"; trigger: string }
  | { type: "closeRequested" }
  | { type: "download"; name: string; bytes: ArrayBuffer }
  | { type: "chrome"; state: ChromeState }
  | { type: "error"; message: string };
export interface HostDoc { name: string; bytes: ArrayBuffer; version: string; readOnly?: boolean; readOnlyMessage?: string; bound?: boolean; folderId?: string }
export interface XsOfficeHandle {
  load(doc: HostDoc): Promise<void>;
  setReadOnly(readOnly: boolean, message?: string): void;
  notify(notice: { level: "info" | "warn" | "error"; message: string; id?: string } | null): void;
  snapshot(): Promise<{ name: string; bytes: ArrayBuffer }>;
  destroy(): void;
  /** CONTRACT: runs a control of the chrome state ('undo', 'slideshow:fromStart', 'pane:x' ...). Absent in an older editor. */
  command?(id: string): void;
  /** CONTRACT: the host renamed the file. Absent in an older editor. */
  setName?(name: string): void;
}
export interface SessionHost {
  saveFile(req: { bytes: ArrayBuffer; baseVersion: string; trigger: string }): Promise<{ ok: true; version: string } | HostFailure>;
  saveFileAs(req: { kind: "saveAs" | "export" | "copy"; folderId?: string; name: string; bytes: ArrayBuffer }): Promise<{ ok: true; file: { id: string; name: string }; version: string } | HostFailure>;
  renameFile(req: { name: string; baseVersion: string }): Promise<{ ok: true; name: string; version: string } | HostFailure>;
  openUrl(req: { url: string }): Promise<{ ok: true } | HostFailure>;
}
interface HostModule {
  attachIframe(iframe: HTMLIFrameElement, init: Record<string, unknown>): Promise<XsOfficeHandle>;
}

export interface EditorOptionsInput {
  userName?: string;
  downloadsOff: boolean;
}

/** The editor's options (the same for every document of the page; a change starts a new editor). */
export function buildEditorOptions({ userName, downloadsOff }: EditorOptionsInput): Record<string, unknown> {
  return {
    locale: "en",
    user: userName ? { name: userName } : undefined,
    // No sourceUrl: the editor has the source offer built in from the same brand.json, and the shared bar's
    // copy arrives after the page (it changed the options between the warm editor and the first New).
    // The header of the page has the name, the save state, undo/redo, the views, share and download:
    // the editor draws no title row of its own (CONTRACT ui.titleRow) and no download button.
    ui: { startWindow: false, closeButton: false, downloadButton: false, titleRow: false, fontSetupPrompt: false },
    features: { localFiles: false, fontDownload: false, print: !downloadsOff, export: downloadsOff ? false : ["pdf"] },
  };
}

// ---- the host module (office-host.js of the office bundle) ----

let hostModule: Promise<HostModule> | null = null;
let hostModuleOverridden = false;
let hostModuleLoader: () => Promise<HostModule> = () =>
  import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${officeBaseUrl()}office-host.js`) as Promise<HostModule>;

function loadHostModule(): Promise<HostModule> {
  hostModule ??= hostModuleLoader().catch((e) => {
    hostModule = null;
    throw e;
  });
  return hostModule;
}

// ---- when to start the editor ahead of a click ----

interface NetworkInformationLike { saveData?: boolean; effectiveType?: string }

/** False on Save-Data, a 2G connection or a device with less than 4 GB: the editor then starts on demand. */
export function canPrewarm(nav: (Navigator & { connection?: NetworkInformationLike; deviceMemory?: number }) | undefined =
  typeof navigator === "undefined" ? undefined : (navigator as Navigator & { connection?: NetworkInformationLike; deviceMemory?: number })): boolean {
  if (!nav) return false;
  const c = nav.connection;
  if (c?.saveData) return false;
  if (c?.effectiveType === "2g" || c?.effectiveType === "slow-2g") return false;
  if (typeof nav.deviceMemory === "number" && nav.deviceMemory < 4) return false;
  return true;
}

// ---- the pool ----

/** Seconds the editor may take to start (download + compile + the first frame) before it counts as failed. */
const START_TIMEOUT_MS = 180_000;
/** Above the editor region (z-55), below dialogs (z-60), tooltips (z-70) and the header's menus (z-58). */
const SHOWN_Z = "56";

export type FrameState = "booting" | "ready" | "broken";

export interface EditorCallbacks {
  host: SessionHost;
  onEvent(event: XsOfficeEvent): void;
}

export interface Lease {
  readonly iframe: HTMLIFrameElement;
  /** The handle for this lease only: after release it refuses (load) or does nothing. */
  readonly handle: XsOfficeHandle;
  readonly capabilities: { command: boolean; setName: boolean };
  readonly active: boolean;
  /** Lay the editor over `slot` (it follows the slot's size) and make it usable. */
  show(slot: HTMLElement): void;
  hide(): void;
  focus(): void;
  /** End this document's use: hide, keep warm. `discard`: the editor is not reusable (crashed, unsaved changes left). */
  release(opts?: { discard?: boolean }): void;
}

interface Entry {
  serial: number;
  iframe: HTMLIFrameElement;
  optionsKey: string;
  state: FrameState;
  ready: Promise<XsOfficeHandle>;
  handle: XsOfficeHandle | null;
  lease: LeaseImpl | null;
  dispose(): void;
}

let current: Entry | null = null;
let serial = 0;

function noDocument(): HostFailure {
  return { ok: false, reason: "other", message: "No document is open." };
}

function defaultOpenUrl(req: { url: string }): Promise<{ ok: true } | HostFailure> {
  if (!/^(https?:|mailto:)/i.test(req.url)) return Promise.resolve({ ok: false, reason: "other", message: "This link cannot be opened." });
  window.open(req.url, "_blank", "noopener,noreferrer");
  return Promise.resolve({ ok: true });
}

function setHidden(iframe: HTMLIFrameElement): void {
  // Not display:none or visibility:hidden: the browser stops drawing those, and the editor waits
  // for its first frame to become ready. Transparent, under the page, out of reach.
  iframe.style.opacity = "0";
  iframe.style.pointerEvents = "none";
  iframe.style.zIndex = "-1";
  iframe.setAttribute("aria-hidden", "true");
  iframe.setAttribute("tabindex", "-1");
  iframe.setAttribute("inert", "");
  iframe.dataset.shown = "0";
}

function setShown(iframe: HTMLIFrameElement): void {
  iframe.style.opacity = "1";
  iframe.style.pointerEvents = "auto";
  iframe.style.zIndex = SHOWN_Z;
  iframe.removeAttribute("aria-hidden");
  iframe.removeAttribute("tabindex");
  iframe.removeAttribute("inert");
  iframe.dataset.shown = "1";
}

/**
 * The editor's region (under the XploreSuite bar and the document header, the full width): the warm
 * editor lays out there at the size it will be shown at. A different size made the first show resize
 * the editor, which laid the new document out again (about 0.9 s of one frame, cold, software GL).
 */
export function placeDefault(iframe: HTMLIFrameElement): void {
  iframe.style.left = "0px";
  iframe.style.top = `calc(var(--xs-bar-h, 0px) + ${XS_OFFICE_HEADER_H})`;
  iframe.style.width = "100%";
  // The header's height is a sum: subtracted as one group, or its 12 px would be added (24 px too tall).
  iframe.style.height = `calc(100% - var(--xs-bar-h, 0px) - (${XS_OFFICE_HEADER_H}))`;
}

/** The editor frame's start and readiness, for the timing test and the performance panel (xs-office:frame-*). */
function poolMark(what: "frame-start" | "frame-ready" | "frame-replaced", detail?: unknown): void {
  try {
    performance.mark(`xs-office:${what}`, detail === undefined ? undefined : { detail });
  } catch {
    /* no performance API */
  }
}

function startFrame(options: Record<string, unknown>, optionsKey: string, extraQuery = "", testId = "xs-office-frame"): Entry {
  serial += 1;
  const iframe = document.createElement("iframe");
  iframe.src = `${officeBaseUrl()}index.html?host=1&fd=0${extraQuery}`;
  iframe.title = "Editor";
  iframe.allow = "clipboard-read; clipboard-write";
  iframe.dataset.testid = testId;
  iframe.dataset.xsFrame = String(serial);
  iframe.style.position = "fixed";
  iframe.style.border = "0";
  iframe.style.margin = "0";
  iframe.style.background = "transparent";
  placeDefault(iframe);
  setHidden(iframe);
  const timed = testId === "xs-office-frame";
  if (timed) poolMark("frame-start");

  let loads = 0;
  let resolveReady!: (h: XsOfficeHandle) => void;
  let rejectReady!: (e: Error) => void;
  const ready = new Promise<XsOfficeHandle>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  ready.catch(() => undefined);

  const entry: Entry = {
    serial,
    iframe,
    optionsKey,
    state: "booting",
    ready,
    handle: null,
    lease: null,
    dispose: () => undefined,
  };

  const fail = (message: string) => {
    if (entry.state === "broken") return;
    const wasReady = entry.state === "ready";
    entry.state = "broken";
    rejectReady(new Error(message));
    if (wasReady) entry.lease?.deliver({ type: "error", message });
  };

  let readyEvent = false;
  const maybeReady = () => {
    if (readyEvent && entry.handle && entry.state === "booting") {
      entry.state = "ready";
      if (timed) poolMark("frame-ready");
      resolveReady(entry.handle);
    }
  };

  const host = {
    saveFile: (req: Parameters<SessionHost["saveFile"]>[0]) => (entry.lease?.active ? entry.lease.callbacks.host.saveFile(req) : Promise.resolve(noDocument())),
    saveFileAs: (req: Parameters<SessionHost["saveFileAs"]>[0]) => (entry.lease?.active ? entry.lease.callbacks.host.saveFileAs(req) : Promise.resolve(noDocument())),
    renameFile: (req: Parameters<SessionHost["renameFile"]>[0]) => (entry.lease?.active ? entry.lease.callbacks.host.renameFile(req) : Promise.resolve(noDocument())),
    openUrl: (req: { url: string }) => (entry.lease?.active ? entry.lease.callbacks.host.openUrl(req) : defaultOpenUrl(req)),
  };
  const onEvent = (event: XsOfficeEvent) => {
    if (event.type === "ready") {
      readyEvent = true;
      maybeReady();
    } else if (event.type === "error" && entry.state === "booting") {
      fail(event.message || "The editor did not start.");
      return;
    }
    entry.lease?.deliver(event);
  };

  const onLoad = () => {
    loads += 1;
    // The first load is the editor's page; another one means it reloaded on its own (a crash).
    if (loads > 1) fail("The editor stopped unexpectedly.");
  };
  iframe.addEventListener("load", onLoad);
  const timer = setTimeout(() => {
    if (entry.state === "booting") fail("The editor did not start in time. Check your connection and try again.");
  }, START_TIMEOUT_MS);

  entry.dispose = () => {
    clearTimeout(timer);
    iframe.removeEventListener("load", onLoad);
    try {
      entry.handle?.destroy();
    } catch {
      /* already gone */
    }
    entry.handle = null;
    if (entry.state !== "broken") {
      entry.state = "broken";
      rejectReady(new Error("The editor was closed."));
    }
    iframe.remove();
  };

  document.body.appendChild(iframe);
  loadHostModule()
    .then((mod) => mod.attachIframe(iframe, { connectTimeoutSeconds: START_TIMEOUT_MS / 1000, options, host, onEvent }))
    .then((handle) => {
      if (entry.state === "broken") {
        try { handle.destroy(); } catch { /* gone */ }
        return;
      }
      entry.handle = handle;
      maybeReady();
    })
    .catch((e: unknown) => {
      const reason = (e as { reason?: string })?.reason;
      fail(reason ? "The editor did not start. Check your connection and try again." : e instanceof Error ? e.message : String(e));
    });
  return entry;
}

class LeaseImpl implements Lease {
  active = true;
  private slot: HTMLElement | null = null;
  private observer: ResizeObserver | null = null;
  private readonly onWindowResize = () => this.place();
  readonly handle: XsOfficeHandle;
  readonly capabilities: { command: boolean; setName: boolean };

  constructor(private readonly entry: Entry, readonly callbacks: EditorCallbacks, handle: XsOfficeHandle) {
    this.capabilities = { command: typeof handle.command === "function", setName: typeof handle.setName === "function" };
    const ended = () => new Error("office: this document's editor session has ended");
    this.handle = {
      load: (doc) => (this.active ? handle.load(doc) : Promise.reject(ended())),
      setReadOnly: (r, m) => { if (this.active) handle.setReadOnly(r, m); },
      notify: (n) => { if (this.active) handle.notify(n); },
      snapshot: () => (this.active ? handle.snapshot() : Promise.reject(ended())),
      destroy: () => this.release({ discard: true }),
      command: this.capabilities.command ? (id) => { if (this.active) handle.command!(id); } : undefined,
      setName: this.capabilities.setName ? (name) => { if (this.active) handle.setName!(name); } : undefined,
    };
  }

  get iframe(): HTMLIFrameElement {
    return this.entry.iframe;
  }

  deliver(event: XsOfficeEvent): void {
    if (!this.active) return;
    try {
      this.callbacks.onEvent(event);
    } catch (e) {
      console.error(e);
    }
  }

  private place(): void {
    const slot = this.slot;
    if (!slot || !this.active) return;
    const r = slot.getBoundingClientRect();
    const s = this.entry.iframe.style;
    s.left = `${r.left}px`;
    s.top = `${r.top}px`;
    s.width = `${r.width}px`;
    s.height = `${r.height}px`;
  }

  show(slot: HTMLElement): void {
    if (!this.active) return;
    this.detach();
    this.slot = slot;
    this.place();
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => this.place());
      this.observer.observe(slot);
    }
    window.addEventListener("resize", this.onWindowResize);
    setShown(this.entry.iframe);
  }

  private detach(): void {
    this.observer?.disconnect();
    this.observer = null;
    window.removeEventListener("resize", this.onWindowResize);
    this.slot = null;
  }

  hide(): void {
    this.detach();
    setHidden(this.entry.iframe);
  }

  focus(): void {
    if (!this.active) return;
    try {
      this.entry.iframe.focus();
      this.entry.iframe.contentWindow?.focus();
      // The editor takes keys through its one hidden <textarea> (gpui_web's IME mirror). A fresh
      // editor focuses it after its first document; a reused one lost it while it was hidden
      // (inert), and focusing the frame alone leaves keys on <body>: give it back.
      const doc = this.entry.iframe.contentDocument;
      const target = doc?.querySelector<HTMLTextAreaElement>("body > textarea") ?? doc?.querySelector<HTMLTextAreaElement>("textarea");
      if (target && doc?.activeElement !== target) target.focus({ preventScroll: true });
    } catch {
      /* not focusable yet, or not the same origin */
    }
  }

  release(opts: { discard?: boolean } = {}): void {
    if (!this.active) return;
    this.hide();
    this.active = false;
    if (this.entry.lease === this) this.entry.lease = null;
    if (opts.discard) discardEntry(this.entry);
  }
}

function discardEntry(entry: Entry): void {
  entry.lease?.release();
  if (current === entry) current = null;
  entry.dispose();
}

/** Documents waiting for the editor to start: a prewarm with newer options must not replace it under them. */
let acquiring = 0;

function ensure(options: Record<string, unknown>): Entry {
  const key = JSON.stringify(options);
  // It broke, or it started with other options (another user's name, downloads now off): a new one.
  if (current && (current.state === "broken" || current.optionsKey !== key)) {
    // Which options differ (names only), for the timing test: a replaced warm editor boots again.
    if (current.state !== "broken") poolMark("frame-replaced", changedOptions(current.optionsKey, key));
    discardEntry(current);
  }
  current ??= startFrame(options, key);
  return current;
}

/**
 * The warm editor for a document: waits until it has started (a fresh one, if none is warm or the
 * warm one broke). Ends any previous lease. Rejects when the editor cannot start (try again: a new
 * one starts) or `signal` aborts.
 */
export async function acquireEditor(options: Record<string, unknown>, callbacks: EditorCallbacks, signal?: AbortSignal): Promise<Lease> {
  const entry = ensure(options);
  entry.lease?.release();
  acquiring += 1;
  const handle = await new Promise<XsOfficeHandle>((resolve, reject) => {
    const onAbort = () => reject(new DOMException("aborted", "AbortError"));
    if (signal?.aborted) return onAbort();
    signal?.addEventListener("abort", onAbort, { once: true });
    entry.ready.then(resolve, reject).finally(() => signal?.removeEventListener("abort", onAbort));
  }).finally(() => {
    acquiring -= 1;
  });
  if (signal?.aborted) throw new DOMException("aborted", "AbortError");
  if (entry.state !== "ready" || current !== entry) throw new Error("The editor stopped unexpectedly.");
  // Another acquire may have come in while this one waited: the last one wins.
  entry.lease?.release();
  const lease = new LeaseImpl(entry, callbacks, handle);
  entry.lease = lease;
  return lease;
}

function changedOptions(fromKey: string, toKey: string): string[] {
  const a = JSON.parse(fromKey) as Record<string, unknown>;
  const b = JSON.parse(toKey) as Record<string, unknown>;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]));
}

/**
 * Start the editor ahead of use (no-op on a constrained device / connection). When the options changed
 * since it was warmed (the name or the policies arrived after Files opened), it warms again now, in
 * idle time, not on the click; an editor showing a document is left alone.
 */
export function prewarmEditor(options: Record<string, unknown>, nav?: Parameters<typeof canPrewarm>[0]): boolean {
  if (typeof document === "undefined" || (!officeBaseUrl() && !hostModuleOverridden)) return false;
  if (!canPrewarm(nav)) return false;
  if (current && current.state !== "broken" && (acquiring > 0 || current.lease?.active || current.optionsKey === JSON.stringify(options))) return true;
  ensure(options);
  return true;
}

/** The warm editor's state (null: none). For the timing test and diagnostics. */
export function editorFrameState(): FrameState | null {
  return current?.state ?? null;
}

/** Drop the warm editor (sign-out, tests). */
export function discardEditor(): void {
  if (current) discardEntry(current);
}

/**
 * An older office bundle has no blank templates: the engine makes the empty document, in an editor
 * of its own started with ?new=<ext> (not the warm one, which has no document to snapshot).
 */
export async function blankFromEngine(ext: OfficeExt, options: Record<string, unknown>, signal?: AbortSignal): Promise<ArrayBuffer> {
  const entry = startFrame(options, "engine-blank", `&new=${ext}`, "xs-office-blank-frame");
  try {
    const handle = await entry.ready;
    for (let i = 0; i < 100; i++) {
      if (signal?.aborted) throw new DOMException("aborted", "AbortError");
      try {
        return (await handle.snapshot()).bytes;
      } catch {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
    throw new Error("The editor did not start a new document.");
  } finally {
    entry.dispose();
  }
}

// ---- tests ----

/** Tests: the office-host module stand-in (attachIframe). */
export function setHostModuleLoaderForTest(loader: (() => Promise<HostModule>) | null): void {
  discardEditor();
  hostModule = null;
  hostModuleOverridden = !!loader;
  hostModuleLoader = loader ?? (() => import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${officeBaseUrl()}office-host.js`) as Promise<HostModule>);
}
