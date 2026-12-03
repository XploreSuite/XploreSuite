// SPDX-License-Identifier: AGPL-3.0-only
/**
 * XploreSuite office: the Files (JMAP FileNode) side of the editor. Reads a file's bytes, saves new
 * bytes back with optimistic concurrency, and makes new files, with the signed-in user's own JMAP
 * client (no second sign-in, no WOPI).
 *
 * A file's version is its blobId (Stalwart's blobs are content-addressed). A save:
 *   1. uploads the new bytes (a blob, nothing changes yet);
 *   2. reads the node and its state; if its blobId is no longer the version the editor started from,
 *      somebody else saved first: "conflict", nothing is written;
 *   3. replaces the blob with FileNode/set { ifInState } so a save that lands between 2 and 3 is
 *      refused by the server (stateMismatch) and the check runs again. Never a silent overwrite.
 *
 * Ids are in the Files store's form: a node of the user's own files account is its plain id; a node
 * of another account (a share) is "<accountId>:<id>" (see stores/file-store.ts resourceServerRef).
 */

import type { IJMAPClient } from "@/lib/jmap/client-interface";
import type { FileNodeRights } from "@/lib/jmap/types";
import { findTrashFolder, trashSubtreeIds } from "@/lib/files-trash";

export type OfficeFailureReason = "conflict" | "readOnly" | "noPermission" | "notFound" | "tooLarge" | "unauthorized" | "network" | "other";

export class OfficeFileError extends Error {
  constructor(readonly reason: OfficeFailureReason, message: string) {
    super(message);
    this.name = "OfficeFileError";
  }
}

export interface OfficeNodeInfo {
  /** Store-form id ("<accountId>:<id>" for another account's node). */
  storeId: string;
  accountId: string;
  id: string;
  name: string;
  blobId: string;
  size: number;
  type: string;
  /** Store-form id of the folder it is in (null: the top of the account's files). */
  parentStoreId: string | null;
  canWrite: boolean;
  modified?: string;
}

type MethodCall = [string, Record<string, unknown>, string];
type MethodResponse = [string, Record<string, unknown> & { type?: string; description?: string }, string];
interface Requester {
  request(calls: MethodCall[], using?: string[]): Promise<{ methodResponses?: MethodResponse[] }>;
}

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:filenode"];
const NODE_PROPERTIES = ["id", "name", "blobId", "size", "type", "parentId", "myRights", "modified"];
/** How many times a save re-checks when another change to the account's files raced it. */
const STATE_RETRIES = 6;

/** The client's request (it renews the session and retries, as every other part of the webmail). */
function requester(client: IJMAPClient): Requester {
  const r = client as unknown as Partial<Requester>;
  if (typeof r.request !== "function") throw new OfficeFileError("other", "This version of the webmail cannot save office files.");
  return { request: r.request.bind(client) };
}

/** Own files account. */
export function ownAccountId(client: IJMAPClient): string {
  return client.getFilesAccountId?.() ?? client.getAccountId();
}

/** "<accountId>:<id>" or a plain id -> { accountId, id }. */
export function splitStoreId(client: IJMAPClient, storeId: string): { accountId: string; id: string } {
  const own = ownAccountId(client);
  const sep = storeId.indexOf(":");
  if (sep > 0) {
    const accountId = storeId.slice(0, sep);
    if (accountId !== own) return { accountId, id: storeId.slice(sep + 1) };
  }
  return { accountId: own, id: storeId };
}

export function toStoreId(client: IJMAPClient, accountId: string, id: string): string {
  return accountId === ownAccountId(client) ? id : `${accountId}:${id}`;
}

function isOffline(): boolean {
  return typeof navigator !== "undefined" && navigator.onLine === false;
}

/** Any thrown error -> a reason the editor and the user understand. */
export function classify(error: unknown): OfficeFileError {
  if (error instanceof OfficeFileError) return error;
  const message = error instanceof Error ? error.message : String(error);
  const name = error instanceof Error ? error.name : "";
  if (isOffline() || name === "OfflineUnavailableError" || error instanceof TypeError || /network|failed to fetch|load failed/i.test(message)) {
    return new OfficeFileError("network", "No connection to the server.");
  }
  if (/\b401\b|unauthori[sz]ed|session (has )?expired|not authenticated/i.test(message)) {
    return new OfficeFileError("unauthorized", "Your session has ended. Sign in again to save.");
  }
  if (/\b403\b|forbidden|not ?permitted|permission/i.test(message)) {
    return new OfficeFileError("noPermission", "You may not change this file.");
  }
  if (/\b413\b|too ?large|overquota|over quota/i.test(message)) {
    return new OfficeFileError("tooLarge", "The file is larger than the server accepts.");
  }
  return new OfficeFileError("other", message || "Something went wrong.");
}

function canWrite(rights: FileNodeRights | undefined): boolean {
  // Stalwart sends myRights only on request; an own node always has every right.
  return rights ? rights.mayModifyContent !== false : true;
}

/**
 * The rights on a file of another account. Stalwart reports myRights on directories only (they are
 * what is shared), so a file takes the rights of the nearest folder above it that has them; with
 * none found (a whole-drive share), a foreign file is treated as read-only rather than risk a save
 * the server will refuse.
 */
async function inheritedRights(client: IJMAPClient, accountId: string, parentId: string | null): Promise<FileNodeRights> {
  const readOnly = { mayRead: true, mayModifyContent: false } as FileNodeRights;
  let next = parentId;
  for (let depth = 0; next && depth < 32; depth++) {
    const res = await requester(client).request([["FileNode/get", { accountId, ids: [next], properties: ["id", "parentId", "myRights"] }, "p0"]], USING);
    const dir = (res.methodResponses?.[0]?.[1]?.list as Record<string, unknown>[] | undefined)?.[0];
    if (!dir) break;
    if (dir.myRights) return dir.myRights as FileNodeRights;
    next = typeof dir.parentId === "string" ? dir.parentId : null;
  }
  return readOnly;
}

async function getNodeWithState(client: IJMAPClient, storeId: string): Promise<{ info: OfficeNodeInfo | null; state: string | null }> {
  const { accountId, id } = splitStoreId(client, storeId);
  const res = await requester(client).request([["FileNode/get", { accountId, ids: [id], properties: NODE_PROPERTIES }, "g0"]], USING);
  const r = res.methodResponses?.[0];
  if (!r || r[0] === "error") throw new OfficeFileError(r?.[1]?.type === "accountNotFound" ? "notFound" : "other", String(r?.[1]?.description ?? r?.[1]?.type ?? "FileNode/get failed"));
  const list = (r[1].list as Record<string, unknown>[] | undefined) ?? [];
  const node = list[0];
  if (!node || typeof node.blobId !== "string") return { info: null, state: typeof r[1].state === "string" ? r[1].state : null };
  const parentId = typeof node.parentId === "string" ? node.parentId : null;
  let rights = node.myRights as FileNodeRights | undefined;
  if (!rights && accountId !== ownAccountId(client)) rights = await inheritedRights(client, accountId, parentId);
  return {
    state: typeof r[1].state === "string" ? r[1].state : null,
    info: {
      storeId,
      accountId,
      id,
      name: String(node.name ?? ""),
      blobId: node.blobId,
      size: typeof node.size === "number" ? node.size : 0,
      type: String(node.type ?? node.mediaType ?? "application/octet-stream"),
      parentStoreId: parentId === null ? null : toStoreId(client, accountId, parentId),
      canWrite: canWrite(rights),
      modified: typeof node.modified === "string" ? node.modified : undefined,
    },
  };
}

/** The node as the server has it now; throws "notFound" when it is gone. */
export async function getOfficeNode(client: IJMAPClient, storeId: string): Promise<OfficeNodeInfo> {
  try {
    const { info } = await getNodeWithState(client, storeId);
    if (!info) throw new OfficeFileError("notFound", "This file no longer exists. It may have been moved or deleted.");
    return info;
  } catch (e) {
    throw classify(e);
  }
}

/**
 * The file's bytes, with progress (`onProgress(loaded, total)`). The download goes with the
 * session's own credentials; a refused one (an access token that just ran out) goes again through
 * the client, which renews the session first.
 */
export async function downloadOfficeBytes(
  client: IJMAPClient,
  info: OfficeNodeInfo,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  try {
    const url = client.getBlobDownloadUrl(info.blobId, info.name, info.type, info.accountId);
    const res = await fetch(url, { headers: { Authorization: client.getAuthHeader() }, signal, credentials: "omit", cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      return await client.fetchBlobArrayBuffer(info.blobId, info.name, info.type, info.accountId);
    }
    if (res.status === 404) throw new OfficeFileError("notFound", "The file's contents are no longer on the server.");
    if (!res.ok) throw new OfficeFileError("other", `Download failed (HTTP ${res.status}).`);
    const total = Number(res.headers.get("Content-Length")) || info.size || 0;
    if (!res.body) return await res.arrayBuffer();
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let loaded = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(loaded, total);
    }
    const out = new Uint8Array(loaded);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.byteLength;
    }
    return out.buffer;
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    throw classify(e);
  }
}

async function uploadBytes(client: IJMAPClient, accountId: string, name: string, type: string, bytes: ArrayBuffer): Promise<string> {
  const max = client.getMaxSizeUpload?.() ?? 0;
  if (max > 0 && bytes.byteLength > max) {
    throw new OfficeFileError("tooLarge", `The file is ${(bytes.byteLength / 1048576).toFixed(1)} MB; the server accepts at most ${(max / 1048576).toFixed(0)} MB.`);
  }
  const { blobId } = await client.uploadBlob(new File([bytes], name, { type }), { accountId, noHold: true });
  return blobId;
}

/**
 * Save `bytes` over the file, only if it is still at `baseVersion`. Returns the new version.
 * Throws OfficeFileError("conflict") when someone else saved first.
 */
export async function saveOfficeBytes(
  client: IJMAPClient,
  storeId: string,
  bytes: ArrayBuffer,
  baseVersion: string,
  name: string,
  type: string,
): Promise<string> {
  try {
    const { accountId, id } = splitStoreId(client, storeId);
    const blobId = await uploadBytes(client, accountId, name, type, bytes);
    for (let attempt = 0; attempt < STATE_RETRIES; attempt++) {
      const { info, state } = await getNodeWithState(client, storeId);
      if (!info) throw new OfficeFileError("notFound", "This file no longer exists. Save your changes as a copy.");
      if (!info.canWrite) throw new OfficeFileError("readOnly", "This file is shared with you read-only.");
      if (info.blobId !== baseVersion) throw new OfficeFileError("conflict", "Someone else changed this file since you opened it.");
      const args: Record<string, unknown> = { accountId, update: { [id]: { blobId, modified: null } } };
      if (state) args.ifInState = state;
      // The stored node names its blob differently from the upload (Stalwart re-labels the blob id when
      // it links it), so the new version is read back in the same request.
      const res = await requester(client).request([
        ["FileNode/set", args, "s0"],
        ["FileNode/get", { accountId, ids: [id], properties: ["blobId"] }, "g1"],
      ], USING);
      const r = res.methodResponses?.[0];
      if (!r) throw new OfficeFileError("other", "The server gave no answer to the save.");
      if (r[0] === "error") {
        if (r[1]?.type === "stateMismatch") continue; // another change landed; look again
        throw classify(new Error(String(r[1]?.description ?? r[1]?.type ?? "FileNode/set failed")));
      }
      const refused = (r[1].notUpdated as Record<string, { type?: string; description?: string }> | undefined)?.[id];
      if (refused) {
        if (refused.type === "forbidden") throw new OfficeFileError("noPermission", refused.description || "You may not change this file.");
        if (refused.type === "notFound") throw new OfficeFileError("notFound", "This file no longer exists. Save your changes as a copy.");
        if (refused.type === "overQuota" || refused.type === "tooLarge") throw new OfficeFileError("tooLarge", refused.description || "There is no room for this file.");
        throw new OfficeFileError("other", refused.description || refused.type || "The server refused the save.");
      }
      const stored = (res.methodResponses?.[1]?.[1]?.list as { blobId?: string }[] | undefined)?.[0]?.blobId;
      return typeof stored === "string" ? stored : blobId;
    }
    throw new OfficeFileError("other", "The files kept changing while saving. Try again.");
  } catch (e) {
    throw classify(e);
  }
}

/** A new file `name` in `parentStoreId` (renamed "name (2)" on a clash). Returns the new node. */
export async function createOfficeFile(
  client: IJMAPClient,
  parentStoreId: string | null,
  name: string,
  type: string,
  bytes: ArrayBuffer,
): Promise<OfficeNodeInfo> {
  try {
    const accountId = parentStoreId ? splitStoreId(client, parentStoreId).accountId : ownAccountId(client);
    const blobId = await uploadBytes(client, accountId, name, type, bytes);
    const node = await client.createFileNode(name, blobId, type, bytes.byteLength, parentStoreId);
    // createFileNode answers in the store's id form already.
    return await getOfficeNode(client, node.id);
  } catch (e) {
    throw classify(e);
  }
}

export interface RecentOfficeFile {
  storeId: string;
  name: string;
  size: number;
  modified: string;
}

/** The user's office files, newest first (the start view's "Recent"). */
export async function listRecentOfficeFiles(client: IJMAPClient, isOffice: (name: string) => boolean, limit = 12): Promise<RecentOfficeFile[]> {
  const nodes = await client.listAllFileNodes();
  const trashed = trashSubtreeIds(nodes, findTrashFolder(nodes)?.id);
  return nodes
    .filter((n) => n.blobId && isOffice(n.name) && !n.discoverableOnly && !trashed.has(n.id))
    .map((n) => ({ storeId: n.id, name: n.name, size: n.size, modified: n.modified || n.created }))
    .sort((a, b) => (a.modified < b.modified ? 1 : a.modified > b.modified ? -1 : 0))
    .slice(0, limit);
}
