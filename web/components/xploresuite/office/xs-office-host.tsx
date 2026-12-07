// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * XploreSuite office in Files: the editor of the page (one at a time), its address (?edit=<node>),
 * the office start view (?office=docs|sheets|slides: recent office files and New buttons) and the
 * New document / spreadsheet / presentation buttons of the folder view.
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { FilePlus, FileSpreadsheet, FileText, Loader2, Presentation, RefreshCw } from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { IJMAPClient } from "@/lib/jmap/client-interface";
import { cn, formatFileSize } from "@/lib/utils";
import {
  EXT_OF_KIND, KIND_OF_EXT, bootEditParam, NEW_LABEL, UNTITLED, extOf, isOfficeName, kindLabel, readOfficeParams, useXsOfficeStore,
  writeOfficeParams, xsShell, type OfficeExt, type OfficeHomeKind,
} from "./xs-office";
import { initialLinkSearch } from "@/hooks/use-lite-link-segments";
import { listRecentOfficeFiles, type OfficeNodeInfo, type RecentOfficeFile } from "./xs-office-jmap";
import { XsOfficeEditor, newDocumentIsLetter, useXsOfficeEditorOptions, type XsOfficeShareProps } from "./xs-office-editor";
import { prewarmEditor } from "./xs-office-frame-pool";
import { prefetchBlankTemplates } from "./xs-office-templates";
import { officeAvailable } from "./xs-office-availability";

/** What, under the pointer or the focus, means an office document is about to open: New, an office file's row. */
function aboutToOpen(el: Element | null): boolean {
  const hit = el?.closest?.("[data-testid^='xs-office-new-'], [data-testid^='xs-office-home-new-'], [data-xs-office-file], [data-resource]");
  if (!hit) return false;
  const resource = hit.getAttribute("data-resource");
  return resource === null || isOfficeName(resource);
}

/**
 * The page's editor started ahead of the first click: in idle time once Files is open, and at once
 * when the pointer or the focus reaches New or an office file (the pool skips it on Save-Data, 2G
 * or a small device: there it starts on demand). The blank documents are fetched alongside. Only on a
 * server that has the editor (xs-office-availability.ts): elsewhere nothing is asked for.
 */
function usePrewarm(client: IJMAPClient | null): void {
  const options = useXsOfficeEditorOptions();
  useEffect(() => {
    if (!client) return;
    let done = false;
    let gone = false;
    const warm = () => {
      if (done) return;
      void officeAvailable(client).then((ok) => {
        if (!ok || done || gone) return;
        if (prewarmEditor(options)) {
          done = true;
          prefetchBlankTemplates(fetch, newDocumentIsLetter());
        }
      });
    };
    type IdleWindow = Window & { requestIdleCallback?(cb: () => void, o?: { timeout: number }): number; cancelIdleCallback?(id: number): void };
    const w = window as IdleWindow;
    const viaIdle = typeof w.requestIdleCallback === "function";
    const idle = viaIdle ? w.requestIdleCallback(warm, { timeout: 4000 }) : window.setTimeout(warm, 1500);
    const onIntent = (e: Event) => {
      if (!done && aboutToOpen(e.target as Element | null)) warm();
    };
    document.addEventListener("pointerover", onIntent, { passive: true });
    document.addEventListener("focusin", onIntent);
    return () => {
      gone = true;
      if (viaIdle) w.cancelIdleCallback(idle);
      else window.clearTimeout(idle);
      document.removeEventListener("pointerover", onIntent);
      document.removeEventListener("focusin", onIntent);
    };
  }, [client, options]);
}

/** The editor of the Files page, and the ?edit= address that reopens it (a reload, a link, a sign-in again). */
export function XsOfficeHost({ client, onChanged, share }: { client: IJMAPClient | null; onChanged(): void; share?: XsOfficeShareProps }) {
  usePrewarm(client);
  const target = useXsOfficeStore((s) => s.target);
  const open = useXsOfficeStore((s) => s.open);
  const close = useXsOfficeStore((s) => s.close);
  const pushedRef = useRef(false);
  // Read at the first render: Files tidies its address (deep links) in its own effects, after this.
  const initialEditRef = useRef<string | null | undefined>(undefined);
  // In the static build a deep link's query may be parked until the surface restores it.
  if (initialEditRef.current === undefined) {
    initialEditRef.current = typeof window === "undefined" ? null : new URLSearchParams(initialLinkSearch("files")).get("edit") ?? readOfficeParams().edit ?? bootEditParam();
  }

  // An address that names a file opens it once the client is there.
  useEffect(() => {
    if (!client) return;
    const edit = initialEditRef.current;
    initialEditRef.current = null;
    if (edit && !useXsOfficeStore.getState().target) {
      pushedRef.current = true; // the address already has it
      open({ mode: "open", storeId: edit });
    }
  }, [client, open]);

  const onBound = useCallback((info: OfficeNodeInfo) => {
    writeOfficeParams({ edit: info.storeId, new: null, office: null }, !pushedRef.current);
    pushedRef.current = true;
  }, []);

  const onClose = useCallback(() => {
    pushedRef.current = false;
    writeOfficeParams({ edit: null, new: null });
    close();
    onChanged();
  }, [close, onChanged]);

  if (!target || !client) return null;
  const key = target.mode === "open" ? `open:${target.storeId}` : `new:${target.ext}:${target.requestId ?? target.name}`;
  return <XsOfficeEditor key={key} target={target} client={client} onBound={onBound} onChanged={onChanged} onClose={onClose} share={share} />;
}

const KIND_ICON = { docx: FileText, xlsx: FileSpreadsheet, pptx: Presentation } as const;
// The brand's app accents (xs-tokens.css --xs-accent-<name> and its -fg pair).
const KIND_TONE = {
  docx: "bg-[color:var(--xs-accent-indigo)] text-[color:var(--xs-accent-indigo-fg)]",
  xlsx: "bg-[color:var(--xs-accent-green)] text-[color:var(--xs-accent-green-fg)]",
  pptx: "bg-[color:var(--xs-accent-saffron)] text-[color:var(--xs-accent-saffron-fg)]",
} as const;

/** New document / spreadsheet / presentation in the folder in view. */
export function XsOfficeNewBar({ parentStoreId, className }: { parentStoreId: string | null; className?: string }) {
  const open = useXsOfficeStore((s) => s.open);
  return (
    <div className={cn("flex flex-wrap items-center gap-2 px-4 py-2 border-b border-border", className)} data-testid="xs-office-newbar">
      <span className="text-xs font-medium text-muted-foreground me-1">New</span>
      {(["docx", "xlsx", "pptx"] as OfficeExt[]).map((ext) => {
        const Icon = KIND_ICON[ext];
        return (
          <Button
            key={ext}
            variant="outline"
            size="xs"
            data-testid={`xs-office-new-${ext}`}
            onClick={() => open({ mode: "new", ext, name: UNTITLED[ext], parentStoreId })}
          >
            <span className={cn("inline-flex h-5 w-5 items-center justify-center rounded", KIND_TONE[ext])}><Icon className="h-3.5 w-3.5" aria-hidden="true" /></span>
            {NEW_LABEL[ext]}
          </Button>
        );
      })}
    </div>
  );
}

/** ?office=<kind> of the Files address, followed through back/forward. */
export function useXsOfficeHome(): [OfficeHomeKind | "home" | null, (kind: OfficeHomeKind | "home" | null) => void] {
  const [kind, setKind] = useState<OfficeHomeKind | "home" | null>(null);
  useEffect(() => {
    const read = () => setKind(readOfficeParams().office);
    read();
    window.addEventListener("popstate", read);
    return () => window.removeEventListener("popstate", read);
  }, []);
  const set = useCallback((next: OfficeHomeKind | "home" | null) => {
    writeOfficeParams({ office: next, new: null }, true);
    setKind(next);
  }, []);
  return [kind, set];
}

/**
 * The office start view (Docs, Sheets, Slides in the app switcher): New buttons and the user's
 * recent office files from Files. ?new=<ext> (the old /office/?new= links) starts a new file at once.
 */
export function XsOfficeHome({ kind, client, parentStoreId, onBrowse, refreshKey }: {
  kind: OfficeHomeKind | "home";
  client: IJMAPClient | null;
  parentStoreId: string | null;
  onBrowse(): void;
  refreshKey: number;
}) {
  const open = useXsOfficeStore((s) => s.open);
  const [recent, setRecent] = useState<RecentOfficeFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<OfficeHomeKind | "all">(kind === "home" ? "all" : kind);
  const [tries, setTries] = useState(0);
  const startedNew = useRef(false);

  useEffect(() => setFilter(kind === "home" ? "all" : kind), [kind]);

  useEffect(() => {
    const shell = xsShell();
    shell?.setSection?.(kind === "home" ? "Office" : kindLabel(kind));
    return () => shell?.setSection?.("");
  }, [kind]);

  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    setError(null);
    listRecentOfficeFiles(client, isOfficeName, 40)
      .then((r) => { if (!cancelled) setRecent(r); })
      .catch((e) => { if (!cancelled) setError(e instanceof Error ? e.message : String(e)); });
    return () => { cancelled = true; };
  }, [client, tries, refreshKey]);

  useEffect(() => {
    const { newExt } = readOfficeParams();
    if (newExt && !startedNew.current) {
      startedNew.current = true;
      writeOfficeParams({ new: null });
      open({ mode: "new", ext: newExt, name: UNTITLED[newExt], parentStoreId });
    }
  }, [open, parentStoreId]);

  const shown = (recent ?? []).filter((f) => filter === "all" || KIND_OF_EXT[extOf(f.name)] === filter).slice(0, 12);
  const order: OfficeExt[] = filter === "all" ? ["docx", "xlsx", "pptx"] : [EXT_OF_KIND[filter], ...(["docx", "xlsx", "pptx"] as OfficeExt[]).filter((e) => e !== EXT_OF_KIND[filter])];

  return (
    <main className="flex-1 min-h-0 overflow-y-auto bg-background" data-testid="xs-office-home">
      <div className="mx-auto max-w-4xl px-6 py-8 space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold text-foreground">{kind === "home" ? "Office" : kindLabel(kind)}</h1>
            <p className="text-sm text-muted-foreground">Documents, spreadsheets and presentations, kept in your Files.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={onBrowse}>Browse all files</Button>
        </header>

        <section aria-labelledby="xs-office-new">
          <h2 id="xs-office-new" className="mb-3 text-sm font-medium text-foreground">Start a new file</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {order.map((ext) => {
              const Icon = KIND_ICON[ext];
              return (
                <button
                  key={ext}
                  type="button"
                  data-testid={`xs-office-home-new-${ext}`}
                  onClick={() => open({ mode: "new", ext, name: UNTITLED[ext], parentStoreId })}
                  className="flex items-center gap-3 rounded-lg border border-border bg-card p-4 text-start transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <span className={cn("inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-md", KIND_TONE[ext])}><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span>
                    <span className="block text-sm font-medium text-foreground">{NEW_LABEL[ext]}</span>
                    <span className="block text-xs text-muted-foreground">.{ext}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <section aria-labelledby="xs-office-recent">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 id="xs-office-recent" className="text-sm font-medium text-foreground">Recent files</h2>
            <div role="tablist" aria-label="Show" className="flex gap-1 rounded-md bg-muted p-0.5">
              {(["all", "docs", "sheets", "slides"] as const).map((f) => (
                <button
                  key={f}
                  role="tab"
                  type="button"
                  aria-selected={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn("rounded px-2.5 py-1 text-xs", filter === f ? "bg-background text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}
                >
                  {f === "all" ? "All" : kindLabel(f)}
                </button>
              ))}
            </div>
          </div>
          {error ? (
            <div role="alert" className="flex items-center gap-3 rounded-md border border-border p-4 text-sm">
              <span className="text-muted-foreground">Recent files could not be loaded: {error}</span>
              <Button variant="outline" size="xs" onClick={() => setTries((n) => n + 1)}><RefreshCw aria-hidden="true" /> Retry</Button>
            </div>
          ) : recent === null ? (
            <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> Loading…</p>
          ) : shown.length === 0 ? (
            <p className="flex items-center gap-2 rounded-md border border-dashed border-border p-6 text-sm text-muted-foreground">
              <FilePlus className="h-4 w-4" aria-hidden="true" /> No office files yet. Start one above, or upload one in Files.
            </p>
          ) : (
            <ul className="divide-y divide-border rounded-lg border border-border" data-testid="xs-office-recent-list">
              {shown.map((f) => {
                const ext = extOf(f.name) as OfficeExt;
                const Icon = KIND_ICON[ext as keyof typeof KIND_ICON] ?? FileText;
                return (
                  <li key={f.storeId}>
                    <button
                      type="button"
                      data-xs-office-file=""
                      onClick={() => open({ mode: "open", storeId: f.storeId, name: f.name })}
                      className="flex w-full items-center gap-3 px-4 py-2.5 text-start hover:bg-muted focus-visible:outline-2 focus-visible:outline-primary"
                    >
                      <span className={cn("inline-flex h-7 w-7 shrink-0 items-center justify-center rounded", KIND_TONE[ext as keyof typeof KIND_TONE] ?? "bg-muted")}><Icon className="h-4 w-4" aria-hidden="true" /></span>
                      <span className="min-w-0 flex-1 truncate text-sm text-foreground">{f.name}</span>
                      <span className="hidden text-xs text-muted-foreground sm:inline tabular-nums">{formatFileSize(f.size)}</span>
                      <span className="w-36 text-end text-xs text-muted-foreground tabular-nums">{f.modified ? new Date(f.modified).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : ""}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
