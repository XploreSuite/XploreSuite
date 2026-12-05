/**
 * Bulwark's own data in JMAP metadata (urn:ietf:params:jmap:metadata) of an
 * account's Inbox: shared tag definitions and team templates in a group
 * account, personal templates in the user's own account.
 *
 * What Stalwart v1.0.0 does (local-data/org-features-facts.md):
 * - vendor namespaces need a dot ("org.xploresuite" works, "xploresuite" is
 *   refused); each namespace holds at most 8 KB, one mailbox at most 64 KB
 *   of shared and 16 KB of private metadata;
 * - `metadata/<namespace>` patches one namespace and leaves the others;
 * - every member of a group account sees its shared metadata; private
 *   metadata is per user.
 *
 * So every item gets a namespace of its own, `org.xploresuite.<key>`. 0.16
 * has no metadata, and a pre-release 1.0 build advertises it but drops the
 * connection on Mailbox/get with `metadata`; the calls go in a request of
 * their own and any failure means "not supported" for that account.
 *
 * Entries written before the rename are under the old namespace
 * (LEGACY_METADATA_NAMESPACE): they are read where the new name has no entry
 * of the same key, and moved to the new name (legacyMetadataMove).
 */

import { XS_PRODUCT } from "@/components/xploresuite/xs-brand.generated";
import { LEGACY_METADATA_NAMESPACE } from "@/lib/legacy-data-names";
export const METADATA_CAPABILITY = 'urn:ietf:params:jmap:metadata';
export const BULWARK_NAMESPACE = 'org.xploresuite';
/** Largest value Stalwart's default config takes in one namespace. */
export const MAX_METADATA_ENTRY_BYTES = 8192;

const KEY_RE = /^[a-z0-9][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*)*$/;

export class MetadataTooLargeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetadataTooLargeError';
  }
}

/** The server refused a metadata change; `type` is its SetError type (`forbidden`, `invalidProperties`, ...). */
export class MetadataRefusedError extends Error {
  constructor(readonly type: string, message: string) {
    super(message);
    this.name = 'MetadataRefusedError';
  }
}

export class MetadataUnsupportedError extends Error {
  constructor(message = `This server keeps no metadata for ${XS_PRODUCT}`) {
    super(message);
    this.name = 'MetadataUnsupportedError';
  }
}

/** A patch inside an entry whose parent value doesn't exist (yet, or any more). */
export class MetadataPatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetadataPatchError';
  }
}

/**
 * One segment of a patch path inside a metadata entry, escaped the JSON
 * Pointer way (`~` as `~0`, `/` as `~1`), which Stalwart v1.0.0 decodes:
 * a tag id `work/clients` is the segment `work~1clients`.
 */
export function escapeMetadataPathSegment(segment: string): string {
  return segment.replace(/~/g, '~0').replace(/\//g, '~1');
}

/** `tags`, `template.<id>`: lowercase, digits, dashes, dot-separated. */
export function isValidMetadataKey(key: string): boolean {
  return key.length <= 120 && KEY_RE.test(key);
}

export function namespaceFor(key: string): string {
  if (!isValidMetadataKey(key)) throw new Error(`Invalid metadata key: ${key}`);
  return `${BULWARK_NAMESPACE}.${key}`;
}

/**
 * Whether the account's capabilities offer vendor-namespaced metadata on
 * mailboxes. Says nothing about whether the server really implements it.
 */
export function advertisesMailboxMetadata(accountCapabilities: Record<string, unknown> | undefined): boolean {
  const cap = accountCapabilities?.[METADATA_CAPABILITY] as
    | { dataTypes?: Record<string, { supportsVendorNamespaces?: boolean; supportsPrivate?: boolean }> }
    | undefined;
  return cap?.dataTypes?.Mailbox?.supportsVendorNamespaces === true;
}

/** Whether the account also offers the user's own (private) metadata on mailboxes. */
export function advertisesPrivateMailboxMetadata(accountCapabilities: Record<string, unknown> | undefined): boolean {
  const cap = accountCapabilities?.[METADATA_CAPABILITY] as
    | { dataTypes?: Record<string, { supportsVendorNamespaces?: boolean; supportsPrivate?: boolean }> }
    | undefined;
  const mailbox = cap?.dataTypes?.Mailbox;
  return mailbox?.supportsVendorNamespaces === true && mailbox.supportsPrivate === true;
}

/** One change of a metadata update: a whole entry, or one member of an entry that exists. */
export interface BulwarkMetadataChange {
  key: string;
  /** A member of the entry's object; the server refuses it when the entry doesn't exist. */
  member?: string;
  /** Null removes the entry or the member. */
  value: unknown;
}

/** The Mailbox/set patch path of a change, in `metadata` or `privateMetadata`. */
export function metadataChangePath(change: BulwarkMetadataChange, options?: { private?: boolean }): string {
  const entry = `${options?.private ? 'privateMetadata' : 'metadata'}/${namespaceFor(change.key)}`;
  return change.member === undefined ? entry : `${entry}/${escapeMetadataPathSegment(change.member)}`;
}

/** The entries of a `metadata` or `privateMetadata` object under the namespace `base`, by key. */
function entriesUnder(metadata: unknown, base: string): Record<string, unknown> {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) return {};
  const prefix = `${base}.`;
  const out: Record<string, unknown> = {};
  for (const [namespace, value] of Object.entries(metadata as Record<string, unknown>)) {
    if (namespace.startsWith(prefix)) out[namespace.slice(prefix.length)] = value;
  }
  return out;
}

/**
 * Our entries of a `metadata` or `privateMetadata` object, by key: those under
 * the namespace, and those written before the rename under the old one where
 * the new name has no entry of that key.
 */
export function bulwarkEntries(metadata: unknown): Record<string, unknown> {
  return { ...entriesUnder(metadata, LEGACY_METADATA_NAMESPACE), ...entriesUnder(metadata, BULWARK_NAMESPACE) };
}

/**
 * The Mailbox/set patch (paths in `metadata` or `privateMetadata`) that moves
 * the entries found only under the old namespace to the new one: each is
 * written under the new name and removed under the old in the same update,
 * so the mailbox's size doesn't grow (16 KB of private metadata in all) and
 * the next read finds it under the new name. Null when there is nothing to move.
 */
export function legacyMetadataMove(metadata: unknown, options?: { private?: boolean }): Record<string, unknown> | null {
  const current = entriesUnder(metadata, BULWARK_NAMESPACE);
  const property = options?.private ? 'privateMetadata' : 'metadata';
  const update: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(entriesUnder(metadata, LEGACY_METADATA_NAMESPACE))) {
    if (key in current || !isValidMetadataKey(key)) continue;
    update[`${property}/${namespaceFor(key)}`] = value;
    update[`${property}/${LEGACY_METADATA_NAMESPACE}.${key}`] = null;
  }
  return Object.keys(update).length > 0 ? update : null;
}

/** The size Stalwart counts for a value: its JSON in UTF-8. */
export function metadataValueBytes(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).length;
}

/*
 * XploreSuite: the creation key of a new office file (components/xploresuite/office), so a retry
 * after a lost answer finds the file the first try made instead of making a second one. The key
 * is stored in the node's metadata at FileNode/set create, in the user's private metadata when the
 * account keeps it (only they see it; no share right needed), else the shared one, and found
 * with FileNode/query. Sent only when the account advertises vendor metadata on FileNode (the
 * XploreSuite server, Stalwart 1.0 release); none of it otherwise.
 */
export const FILE_CREATE_KEY_NAMESPACE = 'org.xploresuite.create';

/** Where a file's creation key goes: "private" or "shared" metadata, or null (no FileNode metadata). */
export type FileCreateKeyScope = 'private' | 'shared';

export function fileCreateKeyScope(accountCapabilities: Record<string, unknown> | undefined): FileCreateKeyScope | null {
  const cap = accountCapabilities?.[METADATA_CAPABILITY] as
    | { dataTypes?: Record<string, { supportsVendorNamespaces?: boolean; supportsPrivate?: boolean }> }
    | undefined;
  const fileNode = cap?.dataTypes?.FileNode;
  if (!fileNode?.supportsVendorNamespaces) return null;
  return fileNode.supportsPrivate ? 'private' : 'shared';
}

/** The capability a request with a creation key adds to `using`. */
export function fileCreateKeyUsing(): string {
  return METADATA_CAPABILITY;
}

/** The properties a FileNode/set create adds to carry `key`. */
export function fileCreateKeyProperties(scope: FileCreateKeyScope, key: string): Record<string, unknown> {
  return { [scope === 'private' ? 'privateMetadata' : 'metadata']: { [FILE_CREATE_KEY_NAMESPACE]: { key } } };
}

/** The FileNode/query filter for the node made with `key`. */
export function fileCreateKeyFilter(scope: FileCreateKeyScope, key: string): Record<string, unknown> {
  return { [scope === 'private' ? 'privateMetadataTextEquals' : 'metadataTextEquals']: { path: `${FILE_CREATE_KEY_NAMESPACE}/key`, value: key } };
}

/** Whether a refused create was refused for its creation key alone (metadata off for this user). */
export function isFileCreateKeyRefusal(error: { description?: string; properties?: string[] } | undefined, scope: FileCreateKeyScope): boolean {
  if (!error) return false;
  const property = scope === 'private' ? 'privateMetadata' : 'metadata';
  return (error.properties ?? []).some((p) => p === property || p.startsWith(`${property}/`)) || /metadata/i.test(error.description ?? '');
}

/** How long a server that broke on a creation key gets none (the same pause as the client's metadata). */
export const FILE_CREATE_KEY_PAUSE_MS = 10 * 60_000;
const fileCreateKeyPausedAt = new Map<string, number>();

/**
 * A request with a creation key failed on the server (a method error, an HTTP 5xx): a server
 * that advertises metadata but breaks on it. The account's files get no key for a while.
 */
export function pauseFileCreateKey(accountId: string, now = Date.now()): void {
  fileCreateKeyPausedAt.set(accountId, now);
}

export function isFileCreateKeyPaused(accountId: string, now = Date.now()): boolean {
  const at = fileCreateKeyPausedAt.get(accountId);
  if (at === undefined) return false;
  if (now - at < FILE_CREATE_KEY_PAUSE_MS) return true;
  fileCreateKeyPausedAt.delete(accountId);
  return false;
}

/** Tests: no pauses. */
export function resetFileCreateKeyPauseForTest(): void {
  fileCreateKeyPausedAt.clear();
}
