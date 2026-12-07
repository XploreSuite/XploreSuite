// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite office editor inside Files. The page under the XploreSuite bar holds the one document
 * header (back to Files, the name, the save state, the editor's controls, share, download:
 * xs-office-header.tsx) and the editor (/office/index.html?host=1, same origin), which is the page's
 * one warm editor lent to this document (xs-office-frame-pool.ts): it is laid over the region below
 * the header and loads the document with handle.load. The editor edits, this page keeps the file.
 * Bytes come from and go to Files over JMAP with the user's own session (xs-office-jmap.ts); a save
 * never overwrites a newer version (conflict -> save as a copy or reload); edits survive a lost
 * connection or an ended session (xs-office-drafts.ts).
 *
 * A new file is made from the engine's blank document (/office/templates/blank.<ext>) in one JMAP
 * request while the editor gets ready: its row shows in Files at once ("Creating…"), the editor
 * region at once shows that it is being made.
 */

import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { AlertTriangle, Download, Loader2, LogIn, RefreshCw } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { Dialog } from "@/components/ui/dialog";
import { ShareCollectionDialog } from "@/components/settings/share-collection-dialog";
import { useStrictestDevices } from "@/hooks/use-device-policy";
import { registerComposeFlush } from "@/lib/compose-flush-registry";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { FileNodeRights } from "@/lib/jmap/types";
import { useAccountStore } from "@/stores/account-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useLocaleStore } from "@/stores/locale-store";
import { resolvePaperSize } from "@/lib/paper-size";
import { redirectToLogin, saveRedirectAfterLogin } from "@/stores/auth-store";
import {
  KIND_OF_EXT, MAX_OPEN_BYTES, UNTITLED, checkOfficeName, extOf, isEditableName, isOfficeName, kindLabel, mimeOf, nextRequestId, useXsOfficeStore, xsShell,
  type OfficeExt, type OfficeTarget,
} from "./xs-office";
import {
  OfficeFileError, classify, createOfficeFile, downloadOfficeBytes, getOfficeNode, getOfficeShareWith, renameOfficeFile, saveOfficeBytes, settleTargetKey, targetKey,
  type OfficeFailureReason, type OfficeNodeInfo,
} from "./xs-office-jmap";
import { deleteDraft, getDraft, putDraft, type OfficeDraft } from "./xs-office-drafts";
import {
  acquireEditor, blankFromEngine, buildEditorOptions, type ChromeState, type HostFailure, type XsOfficeEvent, type Lease, type SessionHost,
} from "./xs-office-frame-pool";
import { blankTemplate } from "./xs-office-templates";
import { officeAvailable } from "./xs-office-availability";
import { XsOfficeHeader, type SaveState } from "./xs-office-header";

const READ_ONLY_SHARED = "This file is shared with you read-only. You can download a copy.";
/** A server without the office bundle (xs-office-availability.ts). */
export const UNAVAILABLE = "Office editing isn't available on this server.";
const UNAVAILABLE_NEW = `${UNAVAILABLE} New documents can't be made here.`;
const READ_ONLY_ODF = "OpenDocument files open read-only here. Download the file to keep a copy.";
/** Unsaved edits are copied into this browser this often (and on every failed save). */
const DRAFT_EVERY_MS = 60_000;
/** A Save started from this page's buttons must reach the editor's Save within this time. */
const SAVE_KEY_WAIT_MS = 2_000;

type Phase =
  | { kind: "starting"; step: "creating" | "opening"; loaded?: number; total?: number }
  | { kind: "ready" }
  | { kind: "failed"; reason: OfficeFailureReason | "tooBig" | "unsupported" | "editor" | "unavailable"; message: string };

type Ask =
  | { kind: "conflict"; bytes: ArrayBuffer }
  | { kind: "restore"; draft: OfficeDraft; sameBase: boolean }
  | { kind: "leave" }
  | { kind: "session" }
  | null;

function mb(n: number): string {
  return `${(n / 1048576).toFixed(n < 10 * 1048576 ? 1 : 0)} MB`;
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
/** Marks for the timing test and the browser's performance panel (xs-office:<what>). */
function mark(what: string): void {
  try {
    performance.mark(`xs-office:${what}`);
  } catch {
    /* no performance API */
  }
}
function isAbort(e: unknown): boolean {
  return e instanceof DOMException && e.name === "AbortError";
}

/** A new Document starts on US Letter (blank-letter.docx), not A4: Settings > Paper size, Auto = the locale's region. */
export function newDocumentIsLetter(): boolean {
  return resolvePaperSize(useSettingsStore.getState().paperSize, useLocaleStore.getState().locale) === "letter";
}

/**
 * The editor's options of this page (who works, what the device policy allows): the warm editor is started
 * with them, and a document's editor asking with other options replaces it (a cold engine start). Nothing
 * that arrives late may be in them: the shared bar's source link (tokens.sourceUrl) was, read once when
 * Files opened (no bar yet) and again at New (bar there), so every first New replaced the warm editor. The
 * editor has that link built in from the same brand.json (xploresuite::SOURCE_URL), so it is not passed.
 */
export function useXsOfficeEditorOptions(): Record<string, unknown> {
  const downloadsOff = useStrictestDevices().noDownloads;
  const userName = useAccountStore((s) => {
    const a = s.accounts.find((x) => x.id === s.activeAccountId);
    return a?.label || a?.username || "";
  });
  return useMemo(() => buildEditorOptions({ userName, downloadsOff }), [userName, downloadsOff]);
}

export interface XsOfficeShareProps {
  ownAccountId: string;
  share(storeId: string, principalId: string, rights: FileNodeRights | null): Promise<void>;
  /** Someone new can see it: Files offers to tell them. */
  shared?(storeId: string, name: string, principalId: string): void;
}

export interface XsOfficeEditorProps {
  target: OfficeTarget;
  client: IJMAPClient;
  /** The editor bound to a node (opened, or made by "new"): the page's address names it. */
  onBound(info: OfficeNodeInfo): void;
  /** Files should list again (a save, a new file, a copy, a rename). */
  onChanged(): void;
  onClose(): void;
  /** Sharing from the header (Files' own share dialog); absent: no Share button. */
  share?: XsOfficeShareProps;
}

export function XsOfficeEditor({ target, client, onBound, onChanged, onClose, share }: XsOfficeEditorProps) {
  const titleId = useId();
  const slotRef = useRef<HTMLDivElement>(null);
  const leaseRef = useRef<Lease | null>(null);
  const infoRef = useRef<OfficeNodeInfo | null>(null);
  const versionRef = useRef<string>("");
  const dirtyRef = useRef(false);
  /** What the editor itself last said about unsaved changes (a released editor with some is not reused). */
  const engineDirtyRef = useRef(false);
  const readOnlyRef = useRef(false);
  const saveCalledRef = useRef(0);
  const [attempt, setAttempt] = useState(0);
  const [phase, setPhase] = useState<Phase>({ kind: "starting", step: target.mode === "new" ? "creating" : "opening" });
  const [save, setSave] = useState<SaveState>({ kind: "clean" });
  const [info, setInfo] = useState<OfficeNodeInfo | null>(null);
  const [readOnly, setReadOnly] = useState(false);
  const [ask, setAsk] = useState<Ask>(null);
  const [busy, setBusy] = useState(false);
  const [chrome, setChrome] = useState<ChromeState | null>(null);
  const [canCommand, setCanCommand] = useState(false);
  const [shareWith, setShareWith] = useState<Record<string, FileNodeRights> | null | undefined>(undefined);
  const downloadsOff = useStrictestDevices().noDownloads;
  const editorOptions = useXsOfficeEditorOptions();

  const name = info?.name ?? (target.mode === "open" ? target.name : target.name) ?? "";
  const kind = KIND_OF_EXT[extOf(name)];
  const creating = target.mode === "new" && !info && phase.kind === "starting";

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
    const handle = leaseRef.current?.handle;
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
          setSave({ kind: "conflict", message: "Not saved: someone else changed this file." });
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
          leaseRef.current?.handle.setReadOnly(true, err.message);
          setSave({ kind: "error", message: err.message });
          break;
        default:
          void keepDraft(bytes);
          setSave({ kind: "error", message: err.message });
      }
      // The page shows these itself (dialog, status, read-only bar): the editor stays quiet (`silent`).
      return { ok: false, reason: err.reason === "exists" ? "other" : err.reason, message: err.message, offerSaveAs: false, silent: true };
    }
  }, [client, keepDraft, onChanged]);

  /** Save from this page: the snapshot of the document, through saveBytes. */
  const saveSnapshot = useCallback(async (): Promise<boolean> => {
    const handle = leaseRef.current?.handle;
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
    const frame = leaseRef.current?.iframe;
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

  // ---- names: the header's inline rename and the editor's File > Rename, one function ----
  const checkName = useCallback((input: string) => {
    const current = infoRef.current;
    const ext = extOf(current?.name ?? name);
    const rules = client.getFileNameRules?.(current?.accountId) ?? null;
    return checkOfficeName(input, ext, { rules, current: current?.name });
  }, [client, name]);

  const rename = useCallback(async (requested: string): Promise<string> => {
    const current = infoRef.current;
    if (!current) throw new OfficeFileError("other", "The document is not tied to a file yet.");
    const check = checkName(requested);
    if (!check.ok) throw new OfficeFileError("other", check.message);
    if (check.name === current.name) return current.name;
    const stored = await renameOfficeFile(client, current.storeId, check.name);
    const next = { ...(infoRef.current ?? current), name: stored };
    infoRef.current = next;
    setInfo(next);
    leaseRef.current?.handle.setName?.(stored);
    onChanged();
    return stored;
  }, [checkName, client, onChanged]);

  const renameFromHeader = useCallback(async (requested: string) => {
    try {
      await rename(requested);
    } catch (e) {
      throw new Error(classify(e).message);
    }
  }, [rename]);

  // ---- start: the warm editor, the file (made or fetched), the document handed over ----
  useEffect(() => {
    let cancelled = false;
    const abort = new AbortController();
    const isNew = target.mode === "new" && !infoRef.current;
    setPhase({ kind: "starting", step: isNew ? "creating" : "opening" });
    setSave({ kind: "clean" });
    setChrome(null);
    dirtyRef.current = false;
    engineDirtyRef.current = false;

    const host: SessionHost = {
      saveFile: async (req) => {
        saveCalledRef.current += 1;
        return saveBytes(req.bytes);
      },
      saveFileAs: async (req) => {
        const parent = infoRef.current?.parentStoreId ?? (target.mode === "new" ? target.parentStoreId : null);
        // One key per Save-as / export target: trying the same one again after a lost answer
        // finds the copy made and writes the current document into it.
        const slot = `${req.kind}:${parent ?? ""}:${req.name}`;
        try {
          const made = await createOfficeFile(client, parent, req.name, mimeOf(req.name), req.bytes, { key: targetKey(slot, nextRequestId), ifFound: "overwrite" });
          settleTargetKey(slot);
          onChanged();
          if (req.kind === "saveAs" && isEditableName(made.name)) bind(made);
          return { ok: true, file: { id: made.storeId, name: made.name }, version: made.blobId };
        } catch (e) {
          settleTargetKey(slot, e);
          const err = classify(e);
          return { ok: false, reason: err.reason, message: err.message };
        }
      },
      renameFile: async (req) => {
        try {
          const current = infoRef.current;
          // The editor may send the stem only: the extension never changes.
          const ext = extOf(current?.name ?? "");
          const wanted = ext && extOf(req.name) !== ext ? `${req.name}.${ext}` : req.name;
          const stored = await rename(wanted);
          return { ok: true, name: stored, version: versionRef.current };
        } catch (e) {
          const err = classify(e);
          return { ok: false, reason: err.reason, message: err.message };
        }
      },
      openUrl: async (req) => {
        if (!/^(https?:|mailto:)/i.test(req.url)) return { ok: false, reason: "other", message: "This link cannot be opened." };
        window.open(req.url, "_blank", "noopener,noreferrer");
        return { ok: true };
      },
    };
    const onEvent = (event: XsOfficeEvent) => {
      if (cancelled) return;
      if (event.type === "dirty") {
        engineDirtyRef.current = event.dirty;
        dirtyRef.current = event.dirty;
        // The editor took the first change (a typed character): the timing test's "editable", apart from React's commit.
        if (event.dirty) mark("dirty");
        if (event.dirty) setSave((s) => (s.kind === "offline" || s.kind === "error" || s.kind === "conflict" ? s : { kind: "dirty" }));
      } else if (event.type === "chrome") {
        setChrome(event.state);
      } else if (event.type === "download" && !downloadsOff) {
        saveBlob(event.name, event.bytes);
      } else if (event.type === "error") {
        setPhase((p) => (p.kind === "ready" && event.message !== "The editor stopped unexpectedly." ? p : { kind: "failed", reason: "editor", message: event.message || "The editor could not open this file." }));
        if (event.message === "The editor stopped unexpectedly.") leaseRef.current?.release({ discard: true });
      }
    };

    // The editor gets ready while the file is made or fetched, on a server that has it
    // (xs-office-availability.ts); elsewhere it is never asked for.
    const available = officeAvailable(client);
    const leaseP = available.then((ok) => (ok && !abort.signal.aborted
      ? acquireEditor(editorOptions, { host, onEvent }, abort.signal)
      : Promise.reject(new DOMException("no editor", "AbortError"))));
    leaseP.then((lease) => {
      if (cancelled) lease.release({ discard: engineDirtyRef.current });
      else mark("editor-ready");
    }, () => undefined);

    /** Hand the document to the editor and lay it over the region. */
    const showDocument = async (doc: { name: string; bytes: ArrayBuffer; version: string; readOnly?: boolean; readOnlyMessage?: string }) => {
      const lease = await leaseP;
      if (cancelled) return false;
      leaseRef.current = lease;
      setCanCommand(lease.capabilities.command);
      await lease.handle.load(doc);
      if (cancelled) return false;
      engineDirtyRef.current = false;
      if (slotRef.current) lease.show(slotRef.current);
      // The header turns ready in the same moment the document shows. Left to the scheduler, the commit
      // waited behind the editor's first frames (0.5 to 1.4 s cold under software GL), so a document
      // that already took keys showed "not ready" controls.
      flushSync(() => setPhase({ kind: "ready" }));
      mark("loaded");
      lease.focus();
      return true;
    };

    (async () => {
      const store = useXsOfficeStore.getState();
      const requestId = target.mode === "new" ? target.requestId ?? `r${Date.now()}` : "";
      try {
        if (isNew && target.mode === "new") {
          const fileName = target.name || UNTITLED[target.ext];
          if (!(await available)) {
            if (cancelled) return;
            finishCreating(requestId);
            setPhase({ kind: "failed", reason: "unavailable", message: UNAVAILABLE_NEW });
            return;
          }
          store.addPending({ requestId, name: fileName, ext: target.ext, parentStoreId: target.parentStoreId, startedAt: Date.now() });
          mark("row");
          // Made even when the page closed meanwhile (the click asked for a file, and Files lists
          // it); one create per click, however often this effect runs.
          const { made, blank } = await createOnce(requestId, async () => {
            let bytes = await blankTemplate(target.ext, fetch, newDocumentIsLetter());
            // An office bundle without blank templates: the engine makes the empty document.
            bytes ??= await blankFromEngine(target.ext as OfficeExt, editorOptions);
            // The click's key goes with the file; a second try of the same click looks for it first.
            const node = await createOfficeFile(client, target.parentStoreId, fileName, mimeOf(fileName), bytes.slice(0), { key: requestId });
            mark("created");
            useXsOfficeStore.getState().resolvePending(requestId, { storeId: node.storeId, name: node.name, size: node.size, blobId: node.blobId, modified: node.modified });
            finishCreating(requestId);
            onChanged();
            return { made: node, blank: bytes };
          });
          if (cancelled) return;
          bind(made);
          readOnlyRef.current = false;
          setReadOnly(false);
          await showDocument({ name: made.name, bytes: blank.slice(0), version: made.blobId });
          return;
        }

        const storeId = target.mode === "open" ? target.storeId : infoRef.current!.storeId;
        if (target.mode === "open" && target.name && !isOfficeName(target.name)) {
          throw Object.assign(new OfficeFileError("other", "This kind of file does not open in the editor."), { unsupported: true });
        }
        const node = await getOfficeNode(client, storeId);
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
        if (!(await available)) {
          if (cancelled) return;
          infoRef.current = node;
          setInfo(node);
          setPhase({ kind: "failed", reason: "unavailable", message: `${UNAVAILABLE} Download ${node.name} to open it on your device.` });
          return;
        }
        bind(node);
        const viewOnly = !isEditableName(node.name);
        readOnlyRef.current = viewOnly || !node.canWrite;
        setReadOnly(readOnlyRef.current);
        setPhase({ kind: "starting", step: "opening", loaded: 0, total: node.size });
        const bytes = await downloadOfficeBytes(client, node, (loaded, total) => {
          if (!cancelled) setPhase({ kind: "starting", step: "opening", loaded, total });
        }, abort.signal);
        if (cancelled) return;
        const shown = await showDocument({
          name: node.name, bytes, version: node.blobId,
          readOnly: readOnlyRef.current,
          readOnlyMessage: viewOnly ? READ_ONLY_ODF : !node.canWrite ? READ_ONLY_SHARED : undefined,
        });
        if (!shown || readOnlyRef.current) return;
        const draft = await getDraft(node.storeId);
        if (draft && !cancelled) setAsk({ kind: "restore", draft, sameBase: draft.baseVersion === node.blobId });
      } catch (e) {
        if (requestId && !infoRef.current) {
          useXsOfficeStore.getState().removePending(requestId);
          finishCreating(requestId);
        }
        if (cancelled || isAbort(e)) return;
        leaseRef.current?.hide();
        const unsupported = (e as { unsupported?: boolean })?.unsupported;
        const reason = (e as { reason?: string })?.reason;
        const editorFailed = !(e instanceof OfficeFileError) && (
          (typeof reason === "string" && ["originMismatch", "loaderTimeout", "helloTimeout", "connectTimeout", "protocolMismatch", "refused"].includes(reason))
          || /editor/i.test(e instanceof Error ? e.message : ""));
        if (editorFailed) {
          // Not reusable: the next try starts a fresh editor.
          leaseRef.current?.release({ discard: true });
          leaseRef.current = null;
          setPhase({ kind: "failed", reason: "editor", message: e instanceof Error && e.message ? e.message : "The editor did not start. Check your connection and try again." });
          return;
        }
        const err = classify(e);
        setPhase({ kind: "failed", reason: unsupported ? "unsupported" : err.reason, message: err.message });
      }
    })();

    return () => {
      cancelled = true;
      abort.abort();
      const lease = leaseRef.current;
      leaseRef.current = null;
      // Hidden and kept warm for the next document; not when it holds changes nobody saved.
      lease?.release({ discard: engineDirtyRef.current });
    };
    // `attempt` restarts everything (Try again); the target is fixed for the life of this editor.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attempt]);

  // ---- an ending session saves first (the webmail's own sign-out flush), then keeps a copy ----
  useEffect(() => registerComposeFlush(async () => {
    const handle = leaseRef.current?.handle;
    if (!dirtyRef.current || readOnlyRef.current || !handle || !infoRef.current) return;
    const { bytes } = await handle.snapshot();
    await putDraft({ key: infoRef.current.storeId, name: infoRef.current.name, baseVersion: versionRef.current, bytes, savedAt: Date.now() });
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
    // One key per copy of this file (the dialog's button, however often it is tried).
    const slot = `copy:${current.storeId}:${suffix}`;
    try {
      const made = await createOfficeFile(client, current.parentStoreId, copyName(current.name, suffix), current.type || mimeOf(current.name), bytes.slice(0), { key: targetKey(slot, nextRequestId), ifFound: "overwrite" });
      settleTargetKey(slot);
      void deleteDraft(current.storeId);
      bind(made);
      readOnlyRef.current = false;
      setReadOnly(false);
      await leaseRef.current?.handle.load({ name: made.name, bytes, version: made.blobId });
      dirtyRef.current = false;
      engineDirtyRef.current = false;
      setSave({ kind: "saved", at: new Date() });
      onChanged();
      setAsk(null);
    } catch (e) {
      settleTargetKey(slot, e);
      const err = classify(e);
      // The copy an earlier try made was changed by someone else since: shown as a conflict; the
      // next try makes a new copy (the key was let go), never silently.
      if (err.reason === "conflict") setSave({ kind: "conflict", message: "The copy was not saved: someone else changed it meanwhile. Try again for a new copy." });
      else setSave({ kind: "error", message: `The copy was not saved: ${err.message}` });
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
      await leaseRef.current?.handle.load({ name: node.name, bytes, version: node.blobId, readOnly: readOnlyRef.current });
      dirtyRef.current = false;
      engineDirtyRef.current = false;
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
      await leaseRef.current?.handle.load({ name: infoRef.current?.name ?? draft.name, bytes: draft.bytes.slice(0), version: versionRef.current });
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
      const handle = leaseRef.current?.handle;
      if (handle && phase.kind === "ready") {
        const snap = await handle.snapshot();
        saveBlob(current.name, snap.bytes);
      } else {
        await client.downloadBlob(current.blobId, current.name, current.type, current.accountId, { kind: "file" } as never);
      }
    } catch (e) {
      setSave({ kind: "error", message: `Download failed: ${classify(e).message}` });
    }
  }, [client, downloadsOff, phase.kind]);

  const openShare = useCallback(async () => {
    const current = infoRef.current;
    if (!current) return;
    try {
      setShareWith((await getOfficeShareWith(client, current.storeId)) ?? null);
    } catch {
      setShareWith(null);
    }
  }, [client]);

  const command = useCallback((id: string) => {
    leaseRef.current?.handle.command?.(id);
  }, []);

  const own = !!info && info.accountId === (client.getFilesAccountId?.() ?? info.accountId);
  const failedReason = phase.kind === "failed" ? phase.reason : null;

  return (
    <div
      role="region"
      aria-labelledby={titleId}
      aria-busy={phase.kind === "starting" ? true : undefined}
      data-testid="xs-office-editor"
      data-phase={phase.kind}
      data-step={phase.kind === "starting" ? phase.step : undefined}
      data-save={save.kind}
      data-readonly={readOnly ? "1" : "0"}
      className="fixed inset-x-0 bottom-0 top-[var(--xs-bar-h,0px)] z-[55] flex flex-col bg-(--xs-c-bg)"
    >
      <XsOfficeHeader
        titleId={titleId}
        name={name || (target.mode === "new" ? UNTITLED[target.ext] : "")}
        bound={!!info && phase.kind !== "failed"}
        creating={creating}
        readOnly={readOnly}
        canRename={!!info && info.canWrite && isEditableName(info.name)}
        save={save}
        chrome={phase.kind === "ready" ? chrome : null}
        canCommand={canCommand}
        onCommand={command}
        onBack={leave}
        checkName={checkName}
        onRename={renameFromHeader}
        showRetry={(save.kind === "offline" || save.kind === "error") && !readOnly && phase.kind === "ready"}
        onRetry={() => void requestSave()}
        showSave={!readOnly && phase.kind === "ready" && save.kind === "dirty"}
        onSave={() => void requestSave()}
        canShare={!!share && own && phase.kind === "ready"}
        onShare={() => void openShare()}
        canDownload={!downloadsOff && !!info}
        onDownload={() => void download()}
      />

      <div ref={slotRef} className="relative min-h-0 flex-1" data-testid="xs-office-slot">
        {phase.kind !== "ready" && (
          <div className="absolute inset-0 flex items-center justify-center bg-(--xs-c-bg) p-6">
            {phase.kind === "starting" ? (
              <div role="status" className="flex w-80 max-w-full flex-col items-center gap-3 text-sm text-(--xs-c-muted)">
                <Loader2 className="h-6 w-6 animate-spin text-(--xs-c-primary)" aria-hidden="true" />
                <p>{phase.step === "creating" ? `Creating ${name || "a new file"}…` : `Opening ${name || "the file"}…`}</p>
                {phase.total ? (
                  <>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-(--xs-c-surface2)" role="progressbar" aria-label="Download" aria-valuemin={0} aria-valuemax={phase.total} aria-valuenow={phase.loaded ?? 0}>
                      <div className="h-full bg-(--xs-c-primary) transition-all" style={{ width: `${Math.min(100, ((phase.loaded ?? 0) / phase.total) * 100)}%` }} />
                    </div>
                    <p className="text-xs tabular-nums">{mb(phase.loaded ?? 0)} / {mb(phase.total)}</p>
                  </>
                ) : null}
              </div>
            ) : (
              <div role="alert" className="flex max-w-md flex-col items-center gap-3 text-center" data-testid="xs-office-failed" data-reason={phase.reason}>
                <AlertTriangle className="h-8 w-8 text-(--xs-c-warn-fg)" aria-hidden="true" />
                <p className="text-sm text-(--xs-c-text)">
                  {target.mode === "new" && !info ? `${name || "The new file"} was not created. ` : ""}{phase.message}
                </p>
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={onClose}>Back to Files</Button>
                  {!downloadsOff && info && (
                    <Button variant="outline" size="sm" onClick={() => void download()}>
                      <Download aria-hidden="true" /> Download
                    </Button>
                  )}
                  {failedReason === "unauthorized" ? (
                    <Button variant="default" size="sm" onClick={() => { saveRedirectAfterLogin(); redirectToLogin(); }} data-testid="xs-office-signin">
                      <LogIn aria-hidden="true" /> Sign in again
                    </Button>
                  ) : failedReason !== "unsupported" && failedReason !== "tooBig" && failedReason !== "notFound" && failedReason !== "unavailable" && (
                    <Button variant="default" size="sm" onClick={() => setAttempt((n) => n + 1)} data-testid="xs-office-try-again">
                      <RefreshCw aria-hidden="true" /> Try again
                    </Button>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {shareWith !== undefined && share && info && (
        <ShareCollectionDialog
          client={client}
          kind="file"
          collectionName={info.name}
          shareWith={shareWith}
          ownAccountId={share.ownAccountId}
          onShare={async (principalId, rights) => {
            const added = !!rights && !shareWith?.[principalId];
            await share.share(info.storeId, principalId, rights as FileNodeRights | null);
            if (added) share.shared?.(info.storeId, info.name, principalId);
            setShareWith((await getOfficeShareWith(client, info.storeId).catch(() => shareWith)) ?? null);
          }}
          onClose={() => setShareWith(undefined)}
        />
      )}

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
        <p className="text-sm text-(--xs-c-muted)">&quot;Save as copy&quot; keeps your version next to theirs as a new file and goes on editing it.</p>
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
          <p className="text-sm text-(--xs-c-muted)">The file has been changed since, so they are saved next to it as a copy.</p>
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
              if (ok) { dirtyRef.current = false; setAsk(null); onClose(); } else setAsk((a) => (a?.kind === "leave" ? null : a));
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

const creates = new Map<string, Promise<{ made: OfficeNodeInfo; blank: ArrayBuffer }>>();
/** The one create of a click: a second run of the starting effect (React's strict mode, a remount) waits for the first. A failed one may be tried again. */
function createOnce(requestId: string, run: () => Promise<{ made: OfficeNodeInfo; blank: ArrayBuffer }>): Promise<{ made: OfficeNodeInfo; blank: ArrayBuffer }> {
  let p = creates.get(requestId);
  if (!p) {
    p = run();
    creates.set(requestId, p);
    p.catch(() => creates.delete(requestId));
  }
  return p;
}

/** The create of `requestId` is over: a New click is taken again (unless a later New already runs). */
function finishCreating(requestId: string): void {
  const s = useXsOfficeStore.getState();
  if (!s.creating) return;
  if (s.target === null || (s.target.mode === "new" && s.target.requestId === requestId) || s.target.mode === "open") s.setCreating(false);
}
