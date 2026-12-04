// SPDX-License-Identifier: AGPL-3.0-only
"use client";

/**
 * New office documents in Files before the server has them: a row "Creating…" in the folder the
 * user is in, from the click on New until the server's own listing has the file (or the create
 * failed: the row goes). Files merges these into its list (withPendingRows) and draws them with
 * XsPendingFileRow / XsPendingFileTile: no actions, nothing to select or open yet.
 */

import type { ReactNode } from "react";
import { Loader2 } from "@/components/icons";
import { cn } from "@/lib/cn";
import type { FileResource } from "@/stores/file-store";
import { MIME, PENDING_ID_PREFIX, type PendingCreate } from "./xs-office";

/** How long a made file's row stays without the server's listing showing it (a refresh that never came). */
const CREATED_ROW_GRACE_MS = 60_000;

function numberedName(name: string, n: number): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
}

/**
 * `resources` with the rows of the new files of folder `parentId`: "Creating…" rows, and made files
 * the listing does not have yet as ordinary rows. Unchanged (same array) when there are none.
 */
export function withPendingRows(resources: FileResource[], pending: PendingCreate[], parentId: string | null, now = Date.now()): FileResource[] {
  if (pending.length === 0) return resources;
  const ids = new Set(resources.map((r) => r.id));
  const names = new Set(resources.map((r) => r.name.toLowerCase()));
  const extra: FileResource[] = [];
  for (const p of pending) {
    if ((p.parentStoreId ?? null) !== (parentId ?? null)) continue;
    if (p.created) {
      if (ids.has(p.created.storeId)) continue;
      extra.push({
        id: p.created.storeId,
        name: p.created.name,
        serverName: p.created.name,
        isDirectory: false,
        contentType: MIME[p.ext],
        contentLength: p.created.size,
        lastModified: p.created.modified ?? new Date(now).toISOString(),
        blobId: p.created.blobId,
        parentId,
      });
      names.add(p.created.name.toLowerCase());
      continue;
    }
    // The server renames a clash "name (2)": show the name it will most likely get (and keep row names unique).
    let name = p.name;
    for (let n = 2; names.has(name.toLowerCase()) && n < 1000; n++) name = numberedName(p.name, n);
    names.add(name.toLowerCase());
    extra.push({
      id: `${PENDING_ID_PREFIX}${p.requestId}`,
      name,
      serverName: name,
      isDirectory: false,
      contentType: MIME[p.ext],
      contentLength: 0,
      lastModified: new Date(p.startedAt).toISOString(),
      blobId: null,
      parentId,
    });
  }
  return extra.length ? [...resources, ...extra] : resources;
}

/** The new files whose rows are no longer needed: the listing has them, or they were made long ago. */
export function settledPending(resources: FileResource[], pending: PendingCreate[], now = Date.now()): string[] {
  if (pending.length === 0) return [];
  const ids = new Set(resources.map((r) => r.id));
  return pending
    .filter((p) => p.created && (ids.has(p.created.storeId) || now - p.startedAt > CREATED_ROW_GRACE_MS))
    .map((p) => p.requestId);
}

const CREATING = "Creating…";

export function XsPendingFileRow({ resource, icon, className, touch }: { resource: FileResource; icon: ReactNode; className: string; touch: boolean }) {
  return (
    <div
      role="row"
      aria-busy="true"
      aria-disabled="true"
      data-resource={resource.name}
      data-xs-pending=""
      data-testid="xs-office-pending-row"
      className={cn(className, "px-4 border-b border-(--xs-c-row-line) select-none text-(--xs-c-muted)", touch ? "min-h-[52px] py-1.5" : "h-10")}
    >
      <div role="gridcell" className={cn(touch && "hidden")} />
      <div role="gridcell" className={cn("flex items-center gap-3 min-w-0", touch && "col-span-2")}>
        {icon}
        <span className="truncate text-(--xs-c-text)">{resource.name}</span>
      </div>
      <div role="gridcell" className="hidden md:flex items-center gap-1.5 text-xs">
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> {CREATING}
      </div>
      <div role="gridcell" className="hidden sm:block" />
      <div role="gridcell" className="w-[4.75rem]">
        <span className="md:hidden inline-flex items-center"><Loader2 className="h-3.5 w-3.5 animate-spin" aria-label={CREATING} /></span>
      </div>
    </div>
  );
}

export function XsPendingFileTile({ resource, icon }: { resource: FileResource; icon: ReactNode }) {
  return (
    <div
      role="gridcell"
      aria-busy="true"
      aria-disabled="true"
      data-resource={resource.name}
      data-xs-pending=""
      data-testid="xs-office-pending-row"
      className="relative flex flex-col rounded-lg border border-(--xs-c-border) overflow-hidden select-none opacity-80"
    >
      <div className="aspect-[4/3] flex items-center justify-center border-b border-(--xs-c-border)">{icon}</div>
      <div className="ps-2.5 pe-1 py-1.5 min-w-0">
        <div className="truncate text-sm text-(--xs-c-text)">{resource.name}</div>
        <div className="flex items-center gap-1 text-xs text-(--xs-c-muted)">
          <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> {CREATING}
        </div>
      </div>
    </div>
  );
}
