// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite office editor inside Files. The page under the XploreSuite bar holds a slim file bar
 * (back to Files, name, save state) and the editor (ibisOffice, /office/index.html?host=1 in an
 * iframe of this same origin) connected with ibisOffice's host interface (attachIframe): the editor
 * edits, this page keeps the file. Bytes come from and go to Files over JMAP with the user's own
 * session (xs-office-jmap.ts); a save never overwrites a newer version (conflict -> save as a copy or
 * reload); edits survive a lost connection or an ended session (xs-office-drafts.ts).
 */

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle, ArrowLeft, Check, CloudOff, Download, Loader2, Lock, RefreshCw } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { useStrictestDevices } from "@/hooks/use-device-policy";
import { registerComposeFlush } from "@/lib/compose-flush-registry";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import { useAccountStore } from "@/stores/account-store";
import { redirectToLogin, saveRedirectAfterLogin } from "@/stores/auth-store";
import {
  KIND_OF_EXT, MAX_OPEN_BYTES, UNTITLED, XS_OFFICE_URL, extOf, isEditableName, isOfficeName, kindLabel, mimeOf, xsShell,
  type OfficeTarget,
} from "./xs-office";
import {
  OfficeFileError, classify, createOfficeFile, downloadOfficeBytes, getOfficeNode, saveOfficeBytes,
  type OfficeFailureReason, type OfficeNodeInfo,
} from "./xs-office-jmap";
import { deleteDraft, getDraft, putDraft, type OfficeDraft } from "./xs-office-drafts";

// ---- the editor's host interface (vendor/ibis-office/www/ibisoffice-host.d.ts), the part used here ----
interface HostFailure { ok: false; reason: OfficeFailureReason | "locked" | "exists"; message?: string; offerSaveAs?: boolean; silent?: boolean }
type IbisEvent =
  | { type: "ready" }
  | { type: "loaded"; name: string; kind: "docx" | "xlsx" | "pptx" }
  | { type: "dirty"; dirty: boolean }
  | { type: "documentChanged"; source: "local" | "host" | "new" }
  | { type: "saved"; trigger: string }
  | { type: "closeRequested" }
  | { type: "download"; name: string; bytes: ArrayBuffer }
  | { type: "error"; message: string };
interface IbisHandle {
  load(doc: { name: string; bytes: ArrayBuffer; version: string; readOnly?: boolean; readOnlyMessage?: string; bound?: boolean }): Promise<void>;
  setReadOnly(readOnly: boolean, message?: string): void;
  notify(notice: { level: "info" | "warn" | "error"; message: string; id?: string } | null): void;
  snapshot(): Promise<{ name: string; bytes: ArrayBuffer }>;
  destroy(): void;
}
interface HostModule {
  attachIframe(iframe: HTMLIFrameElement, init: Record<string, unknown>): Promise<IbisHandle>;
}

let hostModule: Promise<HostModule> | null = null;
function loadHostModule(): Promise<HostModule> {
  hostModule ??= (import(/* webpackIgnore: true */ /* turbopackIgnore: true */ `${XS_OFFICE_URL}ibisoffice-host.js`) as Promise<HostModule>)
    .catch((e) => {
      hostModule = null;
      throw e;
    });
  return hostModule;
}

const READ_ONLY_SHARED = "This file is shared with you read-only. You can download a copy.";
const READ_ONLY_ODF = "OpenDocument files open read-only here. Download the file to keep a copy.";
/** Unsaved edits are copied into this browser this often (and on every failed save). */
const DRAFT_EVERY_MS = 60_000;
/** A Save started from this page's buttons must reach the editor's Save within this time. */
const SAVE_KEY_WAIT_MS = 2_000;

type Phase =
  | { kind: "starting"; loaded?: number; total?: number }
  | { kind: "ready" }
  | { kind: "failed"; reason: OfficeFailureReason | "tooBig" | "unsupported" | "editor"; message: string };

type SaveState =
  | { kind: "clean" }
  | { kind: "dirty" }
  | { kind: "saving" }
  | { kind: "saved"; at: Date }
  | { kind: "offline"; message: string }
  | { kind: "error"; message: string };

type Ask =
  | { kind: "conflict"; bytes: ArrayBuffer }
  | { kind: "restore"; draft: OfficeDraft; sameBase: boolean }
  | { kind: "leave" }
  | { kind: "session" }
  | null;

function mb(n: number): string {
  return `${(n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0)} MB`;
}
function time(d: Date): string {
  return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}
function copyName(name: string, suffix: string): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} (${suffix})${name.slice(dot)}` : `${name} (${suffix})`;
}
function saveBlob(name: string, bytes: ArrayBuffer): void {
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeOf(name) }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export interface XsOfficeEditorProps {
  target: OfficeTarget;
  client: IJMAPClient;
  /** The editor bound to a node (opened, or made by "new"): the page's address names it. */
  onBound(info: OfficeNodeInfo): void;
  /** Files should list again (a save, a new file, a copy). */
  onChanged(): void;
  onClose(): void;
}

export function XsOfficeEditor({ target, client, onBound, onChanged, onClose }: XsOfficeEditorProps) {
  const titleId = useId();
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const handleRef = useRef<IbisHandle | null>(null);
  const infoRef = useRef<OfficeNodeInfo | null>(null);
  const versionRef = useRef<string>("");
  const dirtyRef = useRef(false);
  const readOnlyRef = useRef(false);
  const saveCalledRef = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "starting" });
  const [save, setSave] = useState<SaveState>({ kind: "clean" });
  const [info, setInfo] = useState<OfficeNodeInfo | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  const downloadsOff = useStrictestDevices().noDownloads;
  const userName = useAccountStore((s) => {
    const a = s.accounts.find((x) => x.id === s.activeAccountId);
    return a?.label || a?.username || "";
  });

  const name = info?.name ?? (target.mode === "open" ? target.name : target.name) ?? "";
  const kind = KIND_OF_EXT[extOf(name)];

  const bind = useCallback((next: OfficeNodeInfo) => {
    infoRef.current = next;
    versionRef.current = next.blobId;
    setInfo(next);
    onBound(next);
  }, [onBound]);

  // ---- the bar's section and the tab title follow the open document ----
  useEffect(() => {
    const shell = xsShell();
    if (!shell) return;
    if (kind) shell.setSection?.(kindLabel(kind));
    if (name) shell.setTitleDetail?.(name);
    return () => {
      shell.setSection?.("");
      shell.setTitleDetail?.(null);
    };
  }, [kind, name]);

  // ---- keep unsaved edits in this browser ----
  const keepDraft = useCallback(async (bytes?: ArrayBuffer): Promise<boolean> => {
    const current = infoRef.current;
    const handle = handleRef.current;
    if (!current || readOnlyRef.current) return false;
    try {
      const data = bytes ?? (handle ? (await handle.snapshot()).bytes : null);
      if (!data) return false;
      return await putDraft({ key: current.storeId, name: current.name, baseVersion: versionRef.current, bytes: data, savedAt: Date.now() });
    } catch {
      return false;
    }
  }, []);

  /** Save `bytes` to Files (every save goes through here: the editor's Save and this page's). */
  const saveBytes = useCallback(async (bytes: ArrayBuffer): Promise<{ ok: true; version: string } | HostFailure> => {
    const current = infoRef.current;
    if (!current) return { ok: false, reason: "other", message: "The document is not tied to a file yet." };
    if (readOnlyRef.current) return { ok: false, reason: "readOnly", message: READ_ONLY_SHARED, offerSaveAs: false };
    setSave({ kind: "saving" });
    try {
      const version = await saveOfficeBytes(client, current.storeId, bytes, versionRef.current, current.name, current.type || mimeOf(current.name));
      versionRef.current = version;
      infoRef.current = { ...current, blobId: version, size: bytes.byteLength };
      setInfo(infoRef.current);
      void deleteDraft(current.storeId);
      setSave({ kind: "saved", at: new Date() });
      onChanged();
      return { ok: true, version };
    } catch (e) {
      const err = classify(e);
      switch (err.reason) {
        case "conflict":
          void keepDraft(bytes);
          setSave({ kind: "error", message: "Not saved: someone else changed this file." });
          setAsk({ kind: "conflict", bytes });
          break;
        case "network":
          void keepDraft(bytes);
          setSave({ kind: "offline", message: "Offline. Your changes are kept in this browser." });
          break;
        case "unauthorized":
          void keepDraft(bytes);
          setSave({ kind: "error", message: "Not saved: your session has ended." });
          setAsk({ kind: "session" });
          break;
        case "readOnly":
        case "noPermission":
          readOnlyRef.current = true;
          setReadOnly(true);
          handleRef.current?.setReadOnly(true, err.message);
          setSave({ kind: "error", message: err.message });
          break;
        default:
          void keepDraft(bytes);
          setSave({ kind: "error", message: err.message });
      }
      // The page shows these itself (dialog, status, read-only bar): the editor stays quiet (`silent`).
      return { ok: false, reason: err.reason, message: err.message, offerSaveAs: false, silent: true };
    }
  }, [client, keepDraft, onChanged]);

  /** Save from this page: the snapshot of the document, through saveBytes. */
  const saveSnapshot = useCallback(async (): Promise<boolean> => {
    const handle = handleRef.current;
    if (!handle) return false;
    try {
      const { bytes } = await handle.snapshot();
      const r = await saveBytes(bytes);
      return r.ok;
    } catch (e) {
      setSave({ kind: "error", message: classify(e).message });
      return false;
    }
  }, [saveBytes]);

  /**
   * Save as the user's own Save does, so the editor knows the document is saved: the editor's
   * Save shortcut, pressed into it. When the editor does not take it, this page saves itself.
   */
  const requestSave = useCallback(async () => {
    const frame = iframeRef.current;
    const before = saveCalledRef.current;
    try {
      const doc = frame?.contentDocument;
      const win = frame?.contentWindow as (Window & typeof globalThis) | null | undefined;
      if (doc && win) {
        const mac = /Mac|iPhone|iPad/.test(navigator.platform);
        const targetEl = (doc.activeElement && doc.activeElement !== doc.body ? doc.activeElement : doc.querySelector("textarea, input")) ?? doc.body;
        const init = { key: "s", code: "KeyS", keyCode: 83, which: 83, bubbles: true, cancelable: true, metaKey: mac, ctrlKey: !mac } as KeyboardEventInit;
        targetEl.dispatchEvent(new win.KeyboardEvent("keydown", init));
        targetEl.dispatchEvent(new win.KeyboardEvent("keyup", init));
      }
    } catch {
      /* fall back below */
    }
    await new Promise((r) => setTimeout(r, SAVE_KEY_WAIT_MS));
    if (saveCalledRef.current === before) await saveSnapshot();
  }, [saveSnapshot]);

  // ---- start: connect the editor, fetch the file, hand it over ----
  useEffect(() => {
    let cancelled = false;
    const frame = iframeRef.current;
    if (!frame) return;
    setPhase({ kind: "starting" });
    setSave({ kind: "clean" });
    dirtyRef.current = false;

    const host = {
      saveFile: async (req: { bytes: ArrayBuffer; baseVersion: string; trigger: string }) => {
        saveCalledRef.current += 1;
        return saveBytes(req.bytes);
      },
      saveFileAs: async (req: { kind: "saveAs" | "export" | "copy"; folderId?: string; name: string; bytes: ArrayBuffer }) => {
        try {
          const parent = infoRef.current?.parentStoreId ?? (target.mode === "new" ? target.parentStoreId : null);
          const made = await createOfficeFile(client, parent, req.name, mimeOf(req.name), req.bytes);
          onChanged();
          if (req.kind === "saveAs" && isEditableName(made.name)) bind(made);
          return { ok: true, file: { id: made.storeId, name: made.name }, version: made.blobId };
        } catch (e) {
          const err = classify(e);
          return { ok: false, reason: err.reason, message: err.message };
        }
      },
      openUrl: async (req: { url: string }) => {
        if (!/^(https?:|mailto:)/i.test(req.url)) return { ok: false, reason: "other", message: "This link cannot be opened." };
        window.open(req.url, "_blank", "noopener,noreferrer");
        return { ok: true };
      },
    };
    const onEvent = (event: IbisEvent) => {
      if (cancelled) return;
      if (event.type === "dirty") {
        dirtyRef.current = event.dirty;
        if (event.dirty) setSave((s) => (s.kind === "offline" || s.kind === "error" ? s : { kind: "dirty" }));
      } else if (event.type === "download" && !downloadsOff) {
        saveBlob(event.name, event.bytes);
      } else if (event.type === "error") {
        setPhase((p) => (p.kind === "ready" ? p : { kind: "failed", reason: "editor", message: event.message || "The editor could not open this file." }));
      }
    };

    const connect = (async () => {
      const mod = await loadHostModule();
      return mod.attachIframe(frame, {
        connectTimeoutSeconds: 180,
        options: {
          locale: "en",
          user: userName ? { name: userName } : undefined,
          sourceUrl: xsShell()?.tokens?.sourceUrl,
          ui: { startWindow: false, closeButton: false, downloadButton: !downloadsOff, fontSetupPrompt: false },
          features: { localFiles: false, fontDownload: false, print: !downloadsOff, export: downloadsOff ? false : ["pdf"] },
        },
        host,
        onEvent,
      });
    })();

    (async () => {
      try {
        if (target.mode === "open") {
          if (target.name && !isOfficeName(target.name)) {
            throw Object.assign(new OfficeFileError("other", "This kind of file does not open in the editor."), { unsupported: true });
          }
          const node = await getOfficeNode(client, target.storeId);
          if (cancelled) return;
          if (!isOfficeName(node.name)) {
            infoRef.current = node;
            setInfo(node);
            setPhase({ kind: "failed", reason: "unsupported", message: `${node.name} does not open in the editor. Download it instead.` });
            return;
          }
          if (node.size > MAX_OPEN_BYTES) {
            infoRef.current = node;
            setInfo(node);
            setPhase({ kind: "failed", reason: "tooBig", message: `${node.name} is ${mb(node.size)}, too large to edit in the browser (up to ${mb(MAX_OPEN_BYTES)}). Download it instead.` });
            return;
          }
          bind(node);
          const viewOnly = !isEditableName(node.name);
          readOnlyRef.current = viewOnly || !node.canWrite;
          setReadOnly(readOnlyRef.current);
          setPhase({ kind: "starting", loaded: 0, total: node.size });
          const bytes = await downloadOfficeBytes(client, node, (loaded, total) => {
            if (!cancelled) setPhase({ kind: "starting", loaded, total });
          });
          const handle = await connect;
          if (cancelled) return handle.destroy();
          handleRef.current = handle;
          await handle.load({
            name: node.name, bytes, version: node.blobId,
            readOnly: readOnlyRef.current,
            readOnlyMessage: viewOnly ? READ_ONLY_ODF : !node.canWrite ? READ_ONLY_SHARED : undefined,
          });
          if (cancelled) return;
          setPhase({ kind: "ready" });
          if (!readOnlyRef.current) {
            const draft = await getDraft(node.storeId);
            if (draft && !cancelled) setAsk({ kind: "restore", draft, sameBase: draft.baseVersion === node.blobId });
          }
        } else {
          // A new file: the editor makes the empty document (its own blank, the app's defaults),
          // which is saved into the folder at once and then edited as any file.
          const handle = await connect;
          if (cancelled) return handle.destroy();
          handleRef.current = handle;
          let blank: ArrayBuffer | null = null;
          for (let i = 0; i < 100 && !blank && !cancelled; i++) {
            try {
              blank = (await handle.snapshot()).bytes;
            } catch {
              await new Promise((r) => setTimeout(r, 300));
            }
          }
          if (cancelled) return;
          if (!blank) throw new OfficeFileError("other", "The editor did not start a new document.");
          const made = await createOfficeFile(client, target.parentStoreId, target.name || UNTITLED[target.ext], mimeOf(target.name || UNTITLED[target.ext]), blank);
          if (cancelled) return;
          bind(made);
          onChanged();
          await handle.load({ name: made.name, bytes: blank, version: made.blobId });
          if (cancelled) return;
          setPhase({ kind: "ready" });
        }
      } catch (e) {
        if (cancelled) return;
        const unsupported = (e as { unsupported?: boolean })?.unsupported;
        const reason = (e as { reason?: string })?.reason;
        if (typeof reason === "string" && ["originMismatch", "loaderTimeout", "helloTimeout", "connectTimeout", "protocolMismatch", "refused"].includes(reason)) {
          setPhase({ kind: "failed", reason: "editor", message: "The editor did not start. Check your connection and try again." });
          return;
        }
        const err = classify(e);
        setPhase({ kind: "failed", reason: unsupported ? "unsupported" : err.reason, message: err.message });
      }
    })();

    return () => {
      cancelled = true;
      void connect.then((h) => h.destroy()).catch(() => undefined);
      handleRef.current = null;
    };
    // `attempt` restarts everything (Try again); the target is fixed for the life of this editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // ---- an ending session saves first (the webmail's own sign-out flush), then keeps a copy ----
  useEffect(() => registerComposeFlush(async () => {
    if (!dirtyRef.current || readOnlyRef.current || !handleRef.current) return;
    const { bytes } = await handleRef.current.snapshot();
    await putDraft({ key: infoRef.current!.storeId, name: infoRef.current!.name, baseVersion: versionRef.current, bytes, savedAt: Date.now() });
    const r = await saveBytes(bytes);
    if (!r.ok) throw new Error(r.message || "not saved");
  }), [saveBytes]);

  // ---- a copy of unsaved edits every minute; leaving with unsaved edits asks first ----
  useEffect(() => {
    const timer = setInterval(() => {
      if (dirtyRef.current && save.kind !== "saving") void keepDraft();
    }, DRAFT_EVERY_MS);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirtyRef.current) return;
      void keepDraft();
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      clearInterval(timer);
      window.removeEventListener("beforeunload", beforeUnload);
    };
  }, [keepDraft, save.kind]);

  // ---- back online: save what waited ----
  useEffect(() => {
    if (save.kind !== "offline") return;
    const online = () => void requestSave();
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [save.kind, requestSave]);

  const leave = useCallback(() => {
    if (dirtyRef.current && !readOnlyRef.current && phase.kind === "ready") setAsk({ kind: "leave" });
    else onClose();
  }, [onClose, phase.kind]);

  // The browser's Back closes the editor (the address got ?edit= when it opened).
  useEffect(() => {
    const onPop = () => {
      if (new URLSearchParams(window.location.search).has("edit")) return;
      if (dirtyRef.current && !readOnlyRef.current) {
        const url = new URL(window.location.href);
        if (infoRef.current) url.searchParams.set("edit", infoRef.current.storeId);
        window.history.pushState(window.history.state, "", url.pathname + url.search + url.hash);
        setAsk({ kind: "leave" });
      } else {
        onClose();
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [onClose]);

  // ---- answers to the questions ----
  const saveAsCopy = useCallback(async (bytes: ArrayBuffer, suffix: string) => {
    const current = infoRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const made = await createOfficeFile(client, current.parentStoreId, copyName(current.name, suffix), current.type || mimeOf(current.name), bytes);
      void deleteDraft(current.storeId);
      bind(made);
      readOnlyRef.current = false;
      setReadOnly(false);
      await handleRef.current?.load({ name: made.name, bytes, version: made.blobId });
      dirtyRef.current = false;
      setSave({ kind: "saved", at: new Date() });
      onChanged();
      setAsk(null);
    } catch (e) {
      setSave({ kind: "error", message: `The copy was not saved: ${classify(e).message}` });
    } finally {
      setBusy(false);
    }
  }, [bind, client, onChanged]);

  const reloadLatest = useCallback(async () => {
    const current = infoRef.current;
    if (!current) return;
    setBusy(true);
    try {
      const node = await getOfficeNode(client, current.storeId);
      const bytes = await downloadOfficeBytes(client, node);
      bind(node);
      void deleteDraft(node.storeId);
      await handleRef.current?.load({ name: node.name, bytes, version: node.blobId, readOnly: readOnlyRef.current });
      dirtyRef.current = false;
      setSave({ kind: "clean" });
      setAsk(null);
    } catch (e) {
      setSave({ kind: "error", message: classify(e).message });
    } finally {
      setBusy(false);
    }
  }, [bind, client]);

  const restoreDraft = useCallback(async (draft: OfficeDraft) => {
    setBusy(true);
    try {
      await handleRef.current?.load({ name: infoRef.current?.name ?? draft.name, bytes: draft.bytes, version: versionRef.current });
      const r = await saveBytes(draft.bytes);
      if (r.ok) setAsk(null);
    } finally {
      setBusy(false);
    }
  }, [saveBytes]);

  const download = useCallback(async () => {
    const current = infoRef.current;
    if (!current || downloadsOff) return;
    try {
      if (handleRef.current && phase.kind === "ready") {
        const snap = await handleRef.current.snapshot();
        saveBlob(current.name, snap.bytes);
      } else {
        await client.downloadBlob(current.blobId, current.name, current.type, current.accountId, { kind: "file" } as never);
      }
    } catch (e) {
      setSave({ kind: "error", message: `Download failed: ${classify(e).message}` });
    }
  }, [client, downloadsOff, phase.kind]);

  const iframeSrc = `${XS_OFFICE_URL}index.html?host=1&fd=0${target.mode === "new" ? `&new=${target.ext}` : ""}`;

  return (
    <div
      role="region"
      aria-labelledby={titleId}
      data-testid="xs-office-editor"
      data-phase={phase.kind}
      data-save={save.kind}
      data-readonly={readOnly ? "1" : "0"}
      className="fixed inset-x-0 bottom-0 top-[var(--xs-bar-h,0px)] z-[55] flex flex-col bg-background"
    >
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-border bg-secondary px-2">
        <Button variant="ghost" size="xs" onClick={leave} aria-label="Back to Files" data-testid="xs-office-back">
          <ArrowLeft aria-hidden="true" />
          <span className="hidden sm:inline">Files</span>
        </Button>
        <span className="h-5 w-px bg-border" aria-hidden="true" />
        <h2 id={titleId} className="min-w-0 truncate text-sm font-medium text-foreground" title={name}>{name || "Document"}</h2>
        {readOnly && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground" data-testid="xs-office-readonly">
            <Lock className="h-3 w-3" aria-hidden="true" /> Read-only
          </span>
        )}
        <div className="ms-auto flex items-center gap-2">
          <SaveStatus save={save} readOnly={readOnly} />
          {(save.kind === "offline" || save.kind === "error") && !readOnly && phase.kind === "ready" && (
            <Button variant="outline" size="xs" onClick={() => void requestSave()} data-testid="xs-office-retry">
              <RefreshCw aria-hidden="true" /> Retry
            </Button>
          )}
          {!readOnly && phase.kind === "ready" && (save.kind === "dirty") && (
            <Button variant="default" size="xs" onClick={() => void requestSave()} data-testid="xs-office-save">Save</Button>
          )}
          {!downloadsOff && info && (
            <Button variant="ghost" size="icon-sm" onClick={() => void download()} aria-label="Download" title="Download">
              <Download aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>

      <div className="relative min-h-0 flex-1">
        <iframe
          ref={iframeRef}
          key={attempt}
          src={iframeSrc}
          title={name ? `Editor: ${name}` : "Editor"}
          className="h-full w-full border-0"
          allow="clipboard-read; clipboard-write"
          data-testid="xs-office-frame"
        />
        {phase.kind !== "ready" && (
          <div className="absolute inset-0 flex items-center justify-center bg-background p-6">
            {phase.kind === "starting" ? (
              <div role="status" className="flex w-80 max-w-full flex-col items-center gap-3 text-sm text-muted-foreground">
                <Loader2 className="h-6 w-6 animate-spin text-primary" aria-hidden="true" />
                <p>{target.mode === "new" ? "Creating a new file…" : `Opening ${name || "the file"}…`}</p>
                {phase.total ? (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={phase.total} aria-valuenow={phase.loaded ?? 0}>
                      <div className="h-full bg-primary transition-all" style={{ width: `${Math.min(100, ((phase.loaded ?? 0) / phase.total) * 100)}%` }} />
                    </div>
                    <p className="text-xs tabular-nums">{mb(phase.loaded ?? 0)} / {mb(phase.total)}</p>
                  </>
                ) : null}
              </div>
            ) : (
              <div role="alert" className="flex max-w-md flex-col items-center gap-3 text-center" data-testid="xs-office-failed">
                <AlertTriangle className="h-8 w-8 text-warning" aria-hidden="true" />
                <p className="text-sm text-foreground">{phase.message}</p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={onClose}>Back to Files</Button>
                  {!downloadsOff && info && (
                    <Button variant="outline" size="sm" onClick={() => void download()}>
                      <Download aria-hidden="true" /> Download
                    </Button>
                  )}
                  {phase.reason !== "unsupported" && phase.reason !== "tooBig" && phase.reason !== "notFound" && (
                    <Button variant="default" size="sm" onClick={() => setAttempt((n) => n + 1)}>
                      <RefreshCw aria-hidden="true" /> Try again
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      <Dialog
        isOpen={ask?.kind === "conflict"}
        onClose={() => setAsk(null)}
        role="alertdialog"
        title="This file was changed by someone else"
        description={`A newer version of ${name} was saved while you were editing. Your changes were not saved over it.`}
        preventOutsideClose
        footer={
          <>
            <Button variant="outline" onClick={() => setAsk(null)} disabled={busy}>Cancel</Button>
            <Button variant="outline" onClick={() => void reloadLatest()} disabled={busy} data-testid="xs-office-conflict-reload">Discard mine and reload</Button>
            <Button variant="default" onClick={() => ask?.kind === "conflict" && void saveAsCopy(ask.bytes, "copy")} disabled={busy} data-testid="xs-office-conflict-copy">
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null} Save as copy
            </Button>
          </>
        }
      >
        <p className="text-sm text-muted-foreground">&quot;Save as copy&quot; keeps your version next to theirs as a new file and goes on editing it.</p>
      </Dialog>

      <Dialog
        isOpen={ask?.kind === "restore"}
        onClose={() => setAsk(null)}
        role="alertdialog"
        title="Unsaved changes found"
        description={ask?.kind === "restore"
          ? `Changes to ${name} from ${new Date(ask.draft.savedAt).toLocaleString()} were kept in this browser but never saved.`
          : undefined}
        preventOutsideClose
        footer={ask?.kind === "restore" ? (
          <>
            <Button variant="outline" disabled={busy} onClick={() => { void deleteDraft(ask.draft.key); setAsk(null); }}>Discard them</Button>
            {ask.sameBase ? (
              <Button variant="default" disabled={busy} onClick={() => void restoreDraft(ask.draft)} data-testid="xs-office-restore">Restore and save</Button>
            ) : (
              <Button variant="default" disabled={busy} onClick={() => void (async () => { await saveAsCopy(ask.draft.bytes, "my changes"); })()}>Save them as a copy</Button>
            )}
          </>
        ) : null}
      >
        {ask?.kind === "restore" && !ask.sameBase && (
          <p className="text-sm text-muted-foreground">The file has been changed since, so they are saved next to it as a copy.</p>
        )}
      </Dialog>

      <Dialog
        isOpen={ask?.kind === "leave"}
        onClose={() => setAsk(null)}
        role="alertdialog"
        title={`Save changes to ${name}?`}
        description="Your changes are not saved yet."
        footer={
          <>
            <Button variant="outline" onClick={() => setAsk(null)} disabled={busy}>Keep editing</Button>
            <Button variant="outline" disabled={busy} onClick={() => { if (infoRef.current) void deleteDraft(infoRef.current.storeId); dirtyRef.current = false; setAsk(null); onClose(); }}>Don&apos;t save</Button>
            <Button variant="default" disabled={busy} data-testid="xs-office-leave-save" onClick={() => void (async () => {
              setBusy(true);
              const ok = await saveSnapshot();
              setBusy(false);
              if (ok) { dirtyRef.current = false; setAsk(null); onClose(); } else if (ask?.kind === "leave") setAsk((a) => (a?.kind === "leave" ? null : a));
            })()}>
              {busy ? <Loader2 className="animate-spin" aria-hidden="true" /> : null} Save
            </Button>
          </>
        }
      />

      <Dialog
        isOpen={ask?.kind === "session"}
        onClose={() => setAsk(null)}
        role="alertdialog"
        title="Your session has ended"
        description="Your changes are kept in this browser. Sign in again to save them; the file opens again with them."
        footer={
          <>
            <Button variant="outline" onClick={() => setAsk(null)}>Not now</Button>
            <Button variant="default" onClick={() => void (async () => { await keepDraft(); saveRedirectAfterLogin(); redirectToLogin(); })()}>Sign in again</Button>
          </>
        }
      />
    </div>
  );
}

function SaveStatus({ save, readOnly }: { save: SaveState; readOnly: boolean }) {
  if (readOnly) return null;
  let body: React.ReactNode = null;
  switch (save.kind) {
    case "dirty":
      body = <span className="text-muted-foreground">Unsaved changes</span>;
      break;
    case "saving":
      body = <><Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> Saving…</>;
      break;
    case "saved":
      body = <><Check className="h-3.5 w-3.5 text-success" aria-hidden="true" /> Saved {time(save.at)}</>;
      break;
    case "offline":
      body = <><CloudOff className="h-3.5 w-3.5 text-warning" aria-hidden="true" /> {save.message}</>;
      break;
    case "error":
      body = <><AlertTriangle className="h-3.5 w-3.5 text-destructive" aria-hidden="true" /> {save.message}</>;
      break;
    default:
      body = null;
  }
  return (
    <span role="status" aria-live="polite" data-testid="xs-office-status" className="inline-flex max-w-[40vw] items-center gap-1.5 truncate text-xs text-muted-foreground">
      {body}
    </span>
  );
}
