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
import { acceptedFileName } from "@/lib/file-name-rules";
import {
  FILE_CREATE_KEY_NAMESPACE, fileCreateKeyFilter, fileCreateKeyProperties, fileCreateKeyScope, fileCreateKeyUsing, isFileCreateKeyPaused, isFileCreateKeyRefusal,
  pauseFileCreateKey,
  type FileCreateKeyScope,
} from "@/lib/jmap/bulwark-metadata";

export type OfficeFailureReason = "conflict" | "readOnly" | "noPermission" | "notFound" | "exists" | "tooLarge" | "unauthorized" | "network" | "other";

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
  request(calls: MethodCall[], using?: string[], opts?: { networkOnly?: boolean }): Promise<{ methodResponses?: MethodResponse[] }>;
}

const USING = ["urn:ietf:params:jmap:core", "urn:ietf:params:jmap:filenode"];
const BLOB_CAPABILITY = "urn:ietf:params:jmap:blob";
const FILENODE_CAPABILITY = "urn:ietf:params:jmap:filenode";
/** New files up to this size go inline (base64) in the one request that makes them; bigger ones are uploaded first. */
const INLINE_UPLOAD_MAX = 4 * 1024 * 1024;
/** Servers that ignore onExists refuse a clash: try "name (2)" ... up to this many. */
const NAME_ATTEMPTS = 20;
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

/** A FileNode/get entry -> OfficeNodeInfo (null: not a file). */
async function nodeInfo(client: IJMAPClient, accountId: string, node: Record<string, unknown> | undefined): Promise<OfficeNodeInfo | null> {
  if (!node || typeof node.blobId !== "string" || typeof node.id !== "string") return null;
  const parentId = typeof node.parentId === "string" ? node.parentId : null;
  let rights = node.myRights as FileNodeRights | undefined;
  if (!rights && accountId !== ownAccountId(client)) rights = await inheritedRights(client, accountId, parentId);
  return {
    storeId: toStoreId(client, accountId, node.id),
    accountId,
    id: node.id,
    name: String(node.name ?? ""),
    blobId: node.blobId,
    size: typeof node.size === "number" ? node.size : 0,
    type: String(node.type ?? node.mediaType ?? "application/octet-stream"),
    parentStoreId: parentId === null ? null : toStoreId(client, accountId, parentId),
    canWrite: canWrite(rights),
    modified: typeof node.modified === "string" ? node.modified : undefined,
  };
}

async function getNodeWithState(client: IJMAPClient, storeId: string): Promise<{ info: OfficeNodeInfo | null; state: string | null }> {
  const { accountId, id } = splitStoreId(client, storeId);
  const res = await requester(client).request([["FileNode/get", { accountId, ids: [id], properties: NODE_PROPERTIES }, "g0"]], USING);
  const r = res.methodResponses?.[0];
  if (!r || r[0] === "error") throw new OfficeFileError(r?.[1]?.type === "accountNotFound" ? "notFound" : "other", String(r?.[1]?.description ?? r?.[1]?.type ?? "FileNode/get failed"));
  const list = (r[1].list as Record<string, unknown>[] | undefined) ?? [];
  const info = await nodeInfo(client, accountId, list[0] ? { id, ...list[0] } : undefined);
  return { state: typeof r[1].state === "string" ? r[1].state : null, info: info ? { ...info, storeId } : null };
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

interface ClientCapabilities {
  hasCapability?(capability: string): boolean;
  getAccountCapability?(capability: string, accountId?: string): unknown;
}

/** The filenode capability that applies in `accountId` (a shared account may come without one: the own one stands in). */
function fileNodeLimits(client: IJMAPClient, accountId: string): Record<string, unknown> | undefined {
  const c = client as unknown as ClientCapabilities;
  const of = (id: string) => c.getAccountCapability?.(FILENODE_CAPABILITY, id) as Record<string, unknown> | undefined;
  return of(accountId) ?? of(ownAccountId(client));
}

/** Whether the server takes Blob/upload (RFC 9404) in a request, so a new file needs one round trip. */
export function supportsInlineUpload(client: IJMAPClient): boolean {
  const c = client as unknown as ClientCapabilities;
  return typeof c.hasCapability === "function" && c.hasCapability(BLOB_CAPABILITY) && typeof (client as unknown as Partial<Requester>).request === "function";
}

/** ArrayBuffer -> base64, in slices (a 4 MB file in one String.fromCharCode call overflows the stack). */
export function toBase64(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  let binary = "";
  for (let i = 0; i < view.length; i += 0x8000) {
    binary += String.fromCharCode(...view.subarray(i, i + 0x8000));
  }
  return btoa(binary);
}

function numbered(name: string, n: number): string {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} (${n})${name.slice(dot)}` : `${name} (${n})`;
}

/** A refused create/update entry -> OfficeFileError. */
function refusal(err: { type?: string; description?: string } | undefined, what: string): OfficeFileError {
  switch (err?.type) {
    case "forbidden":
      return new OfficeFileError("noPermission", err.description || "You may not add files to this folder.");
    case "overQuota":
    case "tooLarge":
      return new OfficeFileError("tooLarge", err.description || "There is no room for this file.");
    case "alreadyExists":
      return new OfficeFileError("exists", err.description || "A file of that name exists.");
    case "notFound":
      return new OfficeFileError("notFound", err.description || "The folder no longer exists.");
    default:
      return new OfficeFileError("other", err?.description || err?.type || `The server refused ${what}.`);
  }
}

class InlineUnsupported extends Error {}
class KeyRefused extends Error {}
/** A request with a creation key failed on the server (not the network): a server that breaks on metadata. */
class KeyServerFail extends Error {
  /** An HTTP 5xx: the create may have been applied (a method error means it was not). */
  constructor(readonly ambiguous: boolean) {
    super("the server failed on the creation key");
  }
}

/** An HTTP 5xx answer of the server itself (a gateway's 502/503/504 is "no connection"). */
function isServerFailure(e: unknown): boolean {
  return e instanceof Error && e.name !== "GatewayError" && /^Request failed: 5\d\d\b/.test(e.message);
}

/** Vendor metadata namespace of a new file's creation key (the metadata adapter writes it). */
export const CREATE_KEY_NAMESPACE = FILE_CREATE_KEY_NAMESPACE;

/** Where the creation key goes in `accountId` (the metadata adapter decides; null: nowhere). */
export function createKeyScope(client: IJMAPClient, accountId: string): FileCreateKeyScope | null {
  if (isFileCreateKeyPaused(accountId)) return null;
  const c = client as unknown as ClientCapabilities;
  const caps = (id: string) => ({ [fileCreateKeyUsing()]: c.getAccountCapability?.(fileCreateKeyUsing(), id) });
  return fileCreateKeyScope(caps(accountId)) ?? fileCreateKeyScope(caps(ownAccountId(client)));
}

/** The JMAP creation id of the node: the key's letters and digits (creation ids take [A-Za-z0-9_-]). */
export function creationIdOf(key: string | undefined): string {
  const short = (key ?? "").replace(/[^A-Za-z0-9]/g, "").slice(0, 32);
  return short ? `n${short}` : "n";
}

/**
 * The node made with creation key `key`, wherever it is now (renamed "(2)" on a clash, renamed or
 * moved since): FileNode/query on the key in the node's metadata + FileNode/get, one request.
 * null: none. Throws when the server cannot answer (offline, an error): the caller must not create.
 */
async function findByCreateKey(client: IJMAPClient, accountId: string, scope: FileCreateKeyScope, key: string): Promise<OfficeNodeInfo | null> {
  const filter = fileCreateKeyFilter(scope, key);
  const res = await requester(client).request([
    ["FileNode/query", { accountId, filter, limit: 2 }, "q"],
    ["FileNode/get", { accountId, "#ids": { resultOf: "q", name: "FileNode/query", path: "/ids" }, properties: NODE_PROPERTIES }, "g"],
  ], [...USING, fileCreateKeyUsing()], { networkOnly: true });
  const q = res.methodResponses?.find((r) => r[2] === "q");
  const g = res.methodResponses?.find((r) => r[2] === "g");
  if (!q || q[0] === "error" || !g || g[0] === "error") {
    const err = q?.[0] === "error" ? q[1] : g?.[1];
    throw new OfficeFileError("other", `Could not check whether the file was already made (${String(err?.description ?? err?.type ?? "no answer")}). Try again.`);
  }
  const node = ((g[1].list as Record<string, unknown>[] | undefined) ?? [])[0];
  return node ? await nodeInfo(client, accountId, node) : null;
}

/**
 * One request: Blob/upload with the bytes inline (RFC 9404), FileNode/set create of the node with
 * that blob ("#b"), FileNode/get of the new node (by its creation id). One round trip instead of
 * three. With `source.blobId` (bytes uploaded before: too large to send inline, or a server
 * without Blob/upload) the same create and read back, without the upload.
 */
async function createNode(
  client: IJMAPClient,
  accountId: string,
  parentId: string | null,
  name: string,
  type: string,
  source: { bytes: ArrayBuffer } | { blobId: string },
  key?: { scope: FileCreateKeyScope; value: string },
): Promise<OfficeNodeInfo> {
  const limits = fileNodeLimits(client, accountId);
  const rules = client.getFileNameRules?.(accountId) ?? null;
  const baseName = acceptedFileName(name, rules);
  // Stalwart 1.0 (File Storage draft 18, the one that lists supportedNodeTypes) wants @type and
  // mediaType; earlier drafts take type, at most 30 characters before 0.16.6.
  const draft18 = !!limits && "supportedNodeTypes" in limits;
  const legacy = !!limits && !("forbiddenNameChars" in limits);
  const essence = type.split(";")[0].trim().toLowerCase() || "application/octet-stream";
  const nodeType = legacy && essence.length > 30 ? "application/octet-stream" : essence;
  const data = "bytes" in source ? toBase64(source.bytes) : null;
  for (let attempt = 1; attempt <= NAME_ATTEMPTS; attempt++) {
    const fileName = attempt === 1 ? baseName : numbered(baseName, attempt);
    const props: Record<string, unknown> = draft18
      ? { "@type": "File", name: fileName, blobId: data === null ? (source as { blobId: string }).blobId : "#b", mediaType: nodeType }
      : { name: fileName, blobId: data === null ? (source as { blobId: string }).blobId : "#b", type: nodeType };
    if (parentId !== null) props.parentId = parentId;
    if (key) Object.assign(props, fileCreateKeyProperties(key.scope, key.value));
    const cid = creationIdOf(key?.value);
    const using = [...USING, ...(data !== null ? [BLOB_CAPABILITY] : []), ...(key ? [fileCreateKeyUsing()] : [])];
    let res: Awaited<ReturnType<Requester["request"]>>;
    try {
      res = await requester(client).request([
        ...(data !== null ? [["Blob/upload", { accountId, create: { b: { data: [{ "data:asBase64": data }], type: essence } } }, "u"] as [string, Record<string, unknown>, string]] : []),
        ["FileNode/set", { accountId, onExists: "rename", create: { [cid]: props } }, "c"],
        ["FileNode/get", { accountId, ids: [`#${cid}`], properties: NODE_PROPERTIES }, "g"],
      ], using, { networkOnly: true });
    } catch (e) {
      if (key && isServerFailure(e)) throw new KeyServerFail(true);
      throw e;
    }
    const byId = new Map((res.methodResponses ?? []).map((r) => [r[2], r] as const));
    if (data !== null) {
      const up = byId.get("u");
      if (!up) throw new OfficeFileError("other", "The server gave no answer to the new file.");
      if (up[0] === "error") {
        if (up[1]?.type === "unknownMethod" || up[1]?.type === "unknownCapability") throw new InlineUnsupported();
        throw classify(new Error(String(up[1]?.description ?? up[1]?.type ?? "Blob/upload failed")));
      }
      const upRefused = (up[1].notCreated as Record<string, { type?: string; description?: string }> | undefined)?.b;
      if (upRefused) throw refusal(upRefused, "the upload");
    }
    const made = byId.get("c");
    if (!made) throw new OfficeFileError("other", "The server gave no answer to the new file.");
    if (made[0] === "error" && key) throw new KeyServerFail(false);
    if (made[0] === "error") throw classify(new Error(String(made[1]?.description ?? made[1]?.type ?? "FileNode/set failed")));
    const createdId = (made[1].created as Record<string, { id?: string }> | undefined)?.[cid]?.id;
    if (!createdId) {
      const err = (made[1].notCreated as Record<string, { type?: string; description?: string; properties?: string[] }> | undefined)?.[cid];
      // Refused for the key alone (metadata off for this user): nothing was made, so make it without.
      if (key && isFileCreateKeyRefusal(err, key.scope)) throw new KeyRefused();
      // Servers before 0.16.6 ignore onExists and refuse the clash instead.
      if ((err?.type === "alreadyExists" || /already exists/i.test(err?.description ?? "")) && attempt < NAME_ATTEMPTS) continue;
      throw refusal(err, "the new file");
    }
    const got = byId.get("g");
    const listed = got && got[0] !== "error" ? ((got[1].list as Record<string, unknown>[] | undefined) ?? [])[0] : undefined;
    const info = await nodeInfo(client, accountId, listed ? { id: createdId, ...listed } : undefined);
    // An answer without the node (an older server's back-reference): read it on its own.
    return info ?? (await getOfficeNode(client, toStoreId(client, accountId, createdId)));
  }
  throw new OfficeFileError("exists", "Too many files of that name exist here.");
}

/**
 * A new file `name` in `parentStoreId` (renamed "name (2)" on a clash). Returns the new node.
 * One JMAP request (inline upload + create + read back) when the server takes Blob/upload; else the
 * upload, the create and the read back one after the other.
 */
export interface CreateOptions {
  /** The click's creation key (one per New click, the same for every retry of it). */
  key?: string;
  /**
   * A retry of `key`: an earlier try may have made the file even though its answer was lost.
   * Default: whether this page already sent `key` once.
   */
  retry?: boolean;
  /**
   * What a retry does with the file an earlier try made: "open" it as it is (a new blank file), or
   * "overwrite" it with `bytes` (a copy / Save-as: the user may have changed the document between
   * the tries), based on the version found, so a change by someone else meanwhile is a conflict.
   */
  ifFound?: "open" | "overwrite";
}

const targetKeys = new Map<string, string>();

/**
 * The creation key of a copy / Save-as to `target` (e.g. "saveAs:<folder>:<name>"): the same for
 * every try until one ends (settleTargetKey), so a retry after a lost answer finds the copy the
 * first try made.
 */
export function targetKey(target: string, make: () => string): string {
  let key = targetKeys.get(target);
  if (!key) {
    key = make();
    targetKeys.set(target, key);
  }
  return key;
}

/**
 * A try of `target` ended. Done, or refused for good (no permission, too large, a conflict shown
 * to the user...): the next try is a new copy with a new key. A lost connection or an unknown
 * outcome ("network", "other", "unauthorized"): the key stays for the retry.
 */
export function settleTargetKey(target: string, error?: unknown): void {
  const reason = error === undefined ? null : classify(error).reason;
  if (reason === null || !["network", "other", "unauthorized"].includes(reason)) targetKeys.delete(target);
}

/** Creation keys this page has sent: their next try checks for the file first. */
const sentKeys = new Set<string>();

/** Tests: forget the keys sent. */
export function resetCreateKeysForTest(): void {
  sentKeys.clear();
  targetKeys.clear();
}

export async function createOfficeFile(
  client: IJMAPClient,
  parentStoreId: string | null,
  name: string,
  type: string,
  bytes: ArrayBuffer,
  options: CreateOptions = {},
): Promise<OfficeNodeInfo> {
  try {
    const parent = parentStoreId ? splitStoreId(client, parentStoreId) : { accountId: ownAccountId(client), id: null as string | null };
    const max = client.getMaxSizeUpload?.() ?? 0;
    if (max > 0 && bytes.byteLength > max) {
      throw new OfficeFileError("tooLarge", `The file is ${(bytes.byteLength / 1048576).toFixed(1)} MB; the server accepts at most ${(max / 1048576).toFixed(0)} MB.`);
    }
    const scope = options.key ? createKeyScope(client, parent.accountId) : null;
    const key = scope && options.key ? { scope, value: options.key } : undefined;
    // A retry looks for the first try's file before it makes one; if it cannot look, it fails
    // (the caller shows the error and Try again), never creates blind.
    if (key && (options.retry ?? sentKeys.has(key.value))) {
      const found = await findByCreateKey(client, parent.accountId, key.scope, key.value);
      if (found && options.ifFound === "overwrite") {
        const version = await saveOfficeBytes(client, found.storeId, bytes, found.blobId, found.name, found.type);
        return { ...found, blobId: version, size: bytes.byteLength };
      }
      if (found) return found;
    }
    if (key) sentKeys.add(key.value);
    const make = async (source: { bytes: ArrayBuffer } | { blobId: string }) => {
      try {
        return await createNode(client, parent.accountId, parent.id, name, type, source, key);
      } catch (e) {
        if (e instanceof KeyServerFail) {
          // An HTTP 5xx may have come after the create was applied: look for it first, as a retry
          // does. Found: that is the file. Nothing, or the lookup fails on the server too (metadata
          // broken): fall through. The lookup without a connection: the error, no resend.
          if (e.ambiguous && key) {
            let found: OfficeNodeInfo | null = null;
            try {
              found = await findByCreateKey(client, parent.accountId, key.scope, key.value);
            } catch (lookupError) {
              const reason = classify(lookupError).reason;
              if (reason === "network" || reason === "unauthorized") throw lookupError;
            }
            if (found) return found;
          }
          // Metadata advertised but broken on this server: no key for a while; this create once more without.
          pauseFileCreateKey(parent.accountId);
        } else if (!(e instanceof KeyRefused)) {
          throw e;
        }
        return await createNode(client, parent.accountId, parent.id, name, type, source);
      }
    };
    if (supportsInlineUpload(client) && bytes.byteLength <= INLINE_UPLOAD_MAX) {
      try {
        return await make({ bytes });
      } catch (e) {
        if (!(e instanceof InlineUnsupported)) throw e;
      }
    }
    // Too large to send inline, or no Blob/upload: the bytes go up on their own, then the same
    // create (with the key) and read back in one request.
    const blobId = await uploadBytes(client, parent.accountId, name, type, bytes);
    return await make({ blobId });
  } catch (e) {
    throw classify(e);
  }
}

/**
 * Rename the file (the header's inline rename and the editor's File > Rename). A clash is refused
 * ("exists"), never renamed behind the user's back. Returns the name the server stored.
 */
export async function renameOfficeFile(client: IJMAPClient, storeId: string, name: string): Promise<string> {
  try {
    const { accountId, id } = splitStoreId(client, storeId);
    const res = await requester(client).request([
      ["FileNode/set", { accountId, update: { [id]: { name } } }, "r"],
      ["FileNode/get", { accountId, ids: [id], properties: ["id", "name"] }, "g"],
    ], USING, { networkOnly: true });
    const r = res.methodResponses?.[0];
    if (!r) throw new OfficeFileError("other", "The server gave no answer to the rename.");
    if (r[0] === "error") throw classify(new Error(String(r[1]?.description ?? r[1]?.type ?? "FileNode/set failed")));
    const refused = (r[1].notUpdated as Record<string, { type?: string; description?: string }> | undefined)?.[id];
    if (refused) {
      if (refused.type === "alreadyExists") throw new OfficeFileError("exists", `There is already a file named ${name} here.`);
      if (refused.type === "forbidden") throw new OfficeFileError("noPermission", refused.description || "You may not rename this file.");
      if (refused.type === "invalidProperties") throw new OfficeFileError("other", refused.description || "This name cannot be used.");
      throw refusal(refused, "the rename");
    }
    const stored = ((res.methodResponses?.[1]?.[1]?.list as { name?: string }[] | undefined) ?? [])[0]?.name;
    return typeof stored === "string" && stored ? stored : name;
  } catch (e) {
    throw classify(e);
  }
}

/** Who the file is shared with (the share dialog's list). */
export async function getOfficeShareWith(client: IJMAPClient, storeId: string): Promise<Record<string, FileNodeRights> | null> {
  try {
    const { accountId, id } = splitStoreId(client, storeId);
    const res = await requester(client).request([["FileNode/get", { accountId, ids: [id], properties: ["id", "shareWith"] }, "s"]], USING);
    const r = res.methodResponses?.[0];
    if (!r || r[0] === "error") return null;
    const node = ((r[1].list as Record<string, unknown>[] | undefined) ?? [])[0];
    return (node?.shareWith as Record<string, FileNodeRights> | null | undefined) ?? null;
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
